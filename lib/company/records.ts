/**
 * The company record on the server (lib/company/record.ts has the rules): one call, any page. It reads only what the member
 * can already see: their own record of the company with its locks (viewPatch), its ways in (lib/paths/ways.ts), their deal
 * and their intro asks. A locked company comes back with no name, no person and "Open the company".
 *
 *   companyRecords(token, publicIds)   Map of public id -> CompanyRecord, for the ones the member can see
 *   askAnswers(s, memberId, intros)    intro id -> when the one asked last wrote back on Merlin, since the ask
 */
import { blurRow } from "../look5/blur";
import { buildMove } from "../moves";
import { pathsOn } from "../paths";
import { companyInternalOf, wayInOf } from "../paths/ways";
import { askAnswers, pipelineViewFor } from "../pipelineActions";
import type { PipelineRec, PipelineView } from "../pipeline";
import { radarView } from "../radar";
import type { RadarRow } from "../radar/types";
import { localDay, realZone } from "../localDay";
import type { CompanyRec } from "../tableTypes";
import { waitOff } from "../home3";
import type { WayInView } from "../paths/types";
import { home4For, look5For, loadSeed, loadState, memberByToken, viewPatch, zoneOf } from "../table";
import { askOf, clientWay, companyRecord, wayInTo, type CompanyRecord, type RecordInput } from "./record";

/** Who wrote back to the member's asks (lib/pipelineActions.ts, where the pipeline's own view reads it too). */
export { askAnswers } from "../pipelineActions";

/** The deal at a company that counts for it now: the open one, else the latest. */
export const dealAt = (pipe: Pick<PipelineView, "entries">, pub: string): PipelineRec | null => {
  const all = pipe.entries.filter((e) => e.company === pub);
  return all.find((e) => !["won", "lost", "notnow", "quiet"].includes(e.stage)) ?? all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
};

/** The ways to one person there: straight to them, else as the company's own record has them. On neither: every way, as ever. */
function waysTo(x: RecordInput, name: string): RecordInput {
  if (!x.ways) return x;
  const at = (routes: WayInView["routes"]): RecordInput => ({ ...x, ways: { ...x.ways!, routes } });
  const straight = x.ways.routes.filter((r) => r.between === 0 && r.nodes[r.nodes.length - 1].label === name);
  if (straight.length) return at(straight);
  return wayInTo(at([])).nodes.some((n) => n.label === name) ? at([]) : x;
}

export async function companyRecords(token: string | null, pubs: readonly string[], o: { tz?: string | null; nowMs?: number; pipe?: PipelineView; rows?: ReadonlyMap<string, RadarRow>; /** Home's plan: the way to the client itself too, where the way in is a fractional in their seat there. */ client?: boolean; /** Filled with each company as the member sees it: for a page's own server code, never sent. */ seen?: Map<string, CompanyRec> } = {}): Promise<Map<string, CompanyRecord>> {
  const out = new Map<string, CompanyRecord>();
  const nowMs = o.nowMs ?? Date.now();
  const ids = [...new Set(pubs)];
  if (!token || !ids.length) return out;
  const pipe = o.pipe ?? (await pipelineViewFor(token, nowMs));
  const patch = await viewPatch(token, ids, { max: ids.length });
  if (!pipe || !patch) return out;
  const rows = o.rows ?? new Map(((await radarView(token, null, new Date(nowMs).toISOString(), "auto"))?.rows ?? []).map((r) => [r.id, r] as const));
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) return out;
  const today = localDay(nowMs, realZone(o.tz) ?? zoneOf(s, m.id));
  // RN_LOOK5: what a locked company's record says is made from its signals as they leave the server, without what could name it.
  const look5 = look5For(seed, s, m);
  const recs = new Map((patch.companies ?? []).map((c) => [c.id, c] as const));
  const answers = askAnswers(seed, s, m.id, pipe.intros);
  // The new Home: whoever their first note is to stays the one person named there until it goes out or is put away.
  const to = home4For(seed, s, m) ? s.profiles[m.id]?.firstday?.to : undefined;
  const heldTo = (co: string | null, deal: PipelineRec | null): string | null =>
    to && co === to.co && (!deal || (deal.stage === "reach" && deal.intro?.status !== "asked" && !waitOff(s.pipeline?.[m.id]?.off, deal.id))) ? to.name : null;
  for (const id of ids) {
    const rec = recs.get(id) ?? null;
    if (rec) o.seen?.set(id, rec);
    const deal = dealAt(pipe, id);
    if (!rec && !deal) continue;
    const name = rec ? (rec.hidden ? null : rec.name) : deal!.name;
    const inner = name && pathsOn() ? companyInternalOf(seed, s, id) : null;
    const kept = rows.get(id) ?? null;
    const row = kept && look5 && rec?.hidden ? blurRow(kept.locked ? kept : { ...kept, locked: true }, today) : kept;
    const lastOut = (s.pipeline?.[m.id]?.entries ?? []).find((e) => e.id === deal?.id)?.lastOut ?? null;
    const one = heldTo(inner, deal);
    const every: RecordInput = { id, name, called: rec?.shownName ?? null, rec, row, ways: inner ? wayInOf(seed, s, m, inner, nowMs) : null, deal, ask: askOf(pipe.intros, id, deal?.id ?? null, answers), me: patch.me, today };
    const x = one ? waysTo(every, one) : every;
    const all = companyRecord(x, rec && row ? buildMove(rec, row, undefined, patch.me).open : null, lastOut);
    out.set(id, o.client && all.wayIn.catchUp ? { ...all, client: clientWay(x) } : all);
  }
  return out;
}
