/**
 * The note Home's first card shows (RN_HOME4), written while the day is made, so the page asks for nothing more. It is the note the
 * button opens (app/post/ui3/NextStepSheet.tsx), from the same functions: the member's own version when they changed it, else
 * Merlin's draft in their voice. Null whenever there is no note to read yet: Home never says one is ready that isn't.
 */
import { deriveAll, type CoInfo } from "../app/post/model";
import { seatOfName } from "../app/post/ui3/coIntel";
import { cardOf } from "../app/post/ui3/personModel";
import { cardCo, holderDraft, knownHolder, noteOf, personNote, resolvePerson } from "../app/post/ui3/personNote";
import type { DayNote, DayWay } from "./dayTypes";
import { draftNote, noteFacts } from "./moveNote";
import { buildMove, type Move } from "./moves";
import { knownView, pathsOn } from "./paths";
import { catchUpRoute } from "./paths/ties";
import type { KnownView, RouteView } from "./paths/types";
import { firstOf } from "./partners";
import { personDraftKey, type PersonDraft } from "./personDrafts";
import type { RadarRow } from "./radar/types";
import type { CompanyRec, Me } from "./tableTypes";

export interface HomeNoteIn {
  entry: string;
  rec: CompanyRec;
  way: DayWay | null;
  me: Me;
  token: string;
  nowMs: number;
  /** The company's ways in, read only when the way in is one of them. */
  routes: () => readonly RouteView[];
  kept: Record<string, PersonDraft>;
}
type Draft = { m: Move; row: RadarRow };

export async function homeNote(x: HomeNoteIn): Promise<DayNote | null> {
  const { rec, way, me } = x;
  if (!way || rec.hidden || !(way.route || way.record)) return null;
  const i = deriveAll([rec])[0];
  const said = (name: string, role: string | null, d: { subject: string; body: string }): DayNote | null => {
    const key = personDraftKey(rec.id, name);
    const mine = key ? x.kept[key] : undefined;
    const { subject, body } = mine ?? d;
    return body.trim() ? { entry: x.entry, to: name, role, subject, body } : null;
  };
  const drafted = (name: string, role: string | null, n: Draft | null): DayNote | null => {
    const f = n && noteFacts(n.m, n.row, me, "", x.nowMs);
    const d = f ? draftNote(f, me.voice ?? null) : null;
    return d && !d.gate ? said(name, role, d) : null;
  };
  const known = async (): Promise<KnownView | null> => (pathsOn() ? await knownView(x.token, x.nowMs).then((v) => (v && "people" in v ? v : null), () => null) : null);

  if (way.record) {
    const seat = seatOfName(i, way.nodes.find((n) => n.role === "via")?.label);
    if (way.catchUp && seat?.name) return drafted(seat.name, seat.what, holderDraft(i, seat, "merlin", knownHolder(await known(), i, seat)));
    const row: RadarRow = { id: rec.id, kinds: [], lines: [] };
    const m = buildMove(rec, row, undefined, me, true);
    const w = m.way;
    if ((w.kind !== "holder" && w.kind !== "buyer") || !w.name || !way.button.endsWith(firstOf(w.name))) return null;
    return drafted(w.name, w.kind === "holder" ? seat?.what ?? w.role : w.title, { m, row });
  }
  const route = x.routes().find((r) => r.id === way.route);
  if (!route || route.wrote) return null;
  const via = route.between > 0 ? route.nodes[1] : null;
  const last = route.nodes[route.nodes.length - 1];
  const k = await known();
  if (via) {
    const seat = catchUpRoute(route) ? seatOfName(i, via.label) : null;
    if (seat?.name) return drafted(seat.name, seat.what, holderDraft(i, seat, "merlin", knownHolder(k, i, seat)));
    const who = via.locked || via.company ? null : resolvePerson({ companyId: null, label: via.label, named: true }, k, new Map<string, CoInfo>([[rec.id, i]])).k;
    const warm = who && !via.at?.startsWith("h") ? personNote(me, i, null, who, null, { intro: true, recent: k?.recent ?? null, signal: null }) : null;
    if (warm) return drafted(who!.name, who!.title, warm);
  } else if (!last.locked && !last.company) {
    const at = resolvePerson({ companyId: rec.id, label: last.label, named: true, sub: last.sub }, k, new Map([[rec.id, i]]));
    const card = cardOf({ me, co: cardCo(i), p: at.p, known: at.k, label: last.label, named: true, sub: last.sub });
    const n = noteOf(me, card, i, at.p, at.k);
    if (n) return drafted(card.label, card.title, n);
  }
  // The ask as the route itself words it.
  const step = route.steps.find((s) => s.note)?.note;
  return step && !/^(their|whoever)\b/i.test(step.to) ? said(step.to, via?.sub ?? last.sub ?? null, step) : null;
}
