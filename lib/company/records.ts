/**
 * The company record on the server (lib/company/record.ts has the rules): one call, any page. It reads only what the member
 * can already see: their own record of the company with its locks (viewPatch), its ways in (lib/paths/ways.ts), their deal
 * and their intro asks. A locked company comes back with no name, no person and "Open the company".
 *
 *   companyRecords(token, publicIds)   Map of public id -> CompanyRecord, for the ones the member can see
 *   askAnswers(s, memberId, intros)    intro id -> when the one asked last wrote back on Merlin, since the ask
 */
import { buildMove } from "../moves";
import { pathsOn } from "../paths";
import { companyInternalOf, wayInOf } from "../paths/ways";
import { pipelineViewFor } from "../pipelineActions";
import type { IntroRec, PipelineRec, PipelineView } from "../pipeline";
import { radarView } from "../radar";
import type { RadarRow } from "../radar/types";
import { localDay, realZone } from "../localDay";
import { loadSeed, loadState, memberByToken, tableInternals as T, viewPatch, zoneOf, type Seed, type State } from "../table";
import { askOf, clientWay, companyRecord, type AskAnswer, type CompanyRecord, type RecordInput } from "./record";

const nameKey = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Who wrote back, from the member's own conversations only: the conversation the ask was logged in, else the one with the
 * member of that very name (an ask sent from a note carries the name alone). A message is an answer, never read as a yes.
 */
export function askAnswers(seed: Seed, s: State, memberId: string, intros: readonly IntroRec[]): Map<string, AskAnswer> {
  const out = new Map<string, AskAnswer>();
  const open = intros.filter((i) => i.side === "asked" && i.status === "asked");
  if (!open.length) return out;
  const idx = T.memberIndex(seed, s);
  const convs = (s.conversations ?? []).filter((c) => (c.a === memberId || c.b === memberId) && !(s.blocks?.[memberId] ?? []).includes(c.a === memberId ? c.b : c.a));
  for (const i of open) {
    let best: AskAnswer | null = null;
    for (const c of convs) {
      const other = c.a === memberId ? c.b : c.a;
      if (i.conversation ? c.id !== i.conversation : nameKey(idx.byId.get(other)?.name ?? "") !== nameKey(i.who)) continue;
      const said = c.messages.filter((m) => m.by === other && m.at > i.askedAt).pop();
      if (said && (!best || said.at > best.at)) best = { at: said.at, conversation: c.id, waiting: !c.messages.some((m) => m.by === memberId && m.at > said.at) };
    }
    if (best) out.set(i.id, best);
  }
  return out;
}

/** The deal at a company that counts for it now: the open one, else the latest. */
export const dealAt = (pipe: Pick<PipelineView, "entries">, pub: string): PipelineRec | null => {
  const all = pipe.entries.filter((e) => e.company === pub);
  return all.find((e) => !["won", "lost", "notnow", "quiet"].includes(e.stage)) ?? all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
};

export async function companyRecords(token: string | null, pubs: readonly string[], o: { tz?: string | null; nowMs?: number; pipe?: PipelineView; rows?: ReadonlyMap<string, RadarRow>; /** Home's plan: the way to the client itself too, where the way in is a fractional in their seat there. */ client?: boolean } = {}): Promise<Map<string, CompanyRecord>> {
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
  const recs = new Map((patch.companies ?? []).map((c) => [c.id, c] as const));
  const answers = askAnswers(seed, s, m.id, pipe.intros);
  for (const id of ids) {
    const rec = recs.get(id) ?? null;
    const deal = dealAt(pipe, id);
    if (!rec && !deal) continue;
    const name = rec ? (rec.hidden ? null : rec.name) : deal!.name;
    const inner = name && pathsOn() ? companyInternalOf(seed, s, id) : null;
    const row = rows.get(id) ?? null;
    const lastOut = (s.pipeline?.[m.id]?.entries ?? []).find((e) => e.id === deal?.id)?.lastOut ?? null;
    const x: RecordInput = { id, name, called: rec?.shownName ?? null, rec, row, ways: inner ? wayInOf(seed, s, m, inner, nowMs) : null, deal, ask: askOf(pipe.intros, id, deal?.id ?? null, answers), me: patch.me, today };
    const all = companyRecord(x, rec && row ? buildMove(rec, row, undefined, patch.me).open : null, lastOut);
    out.set(id, o.client && all.wayIn.catchUp ? { ...all, client: clientWay(x) } : all);
  }
  return out;
}
