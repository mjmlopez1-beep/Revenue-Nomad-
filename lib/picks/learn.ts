/**
 * What came of a pick a member acted on (RN_PICK_LEARN=1, off by default, and off until Privacy 1.18, which says so, is in lib/policy/core.ts): the rule it came
 * from, and note, reply, meeting, won or not now. Never which company, and nothing that could tell which: only a weekly total by rule and
 * outcome is kept, with no time, visit or member on it (lib/steps/store.ts countSuggestion, which says what is asked before one is added).
 *
 * It counts only a company that was a whole pick on a page this member was given, once an outcome. Which those were is held in memory
 * alone and goes with a restart, so what comes of a pick after one is not counted. Needs RN_EVENTS and RN_NEED. Web process only.
 * What a member did counts only when they told Merlin with a tap. Admins read the totals (lib/steps/read.ts suggestionCounts).
 */
import { needEnv } from "../need";
import { POLICY, atLeast } from "../policy/core";
import { stepsOn } from "../steps/env";
import { SUGGESTIONS_SINCE, countSuggestion, hasShown, maySuggest, rememberShown } from "../steps/store";
import { loadSeed, loadState, memberForToken, tableInternals as T, type State } from "../table";
import { inWorker } from "../worker/role";
import type { Came } from "./ids";

export const learnOn = (): boolean => process.env.RN_PICK_LEARN === "1" && atLeast(POLICY.version, SUGGESTIONS_SINCE) && !!needEnv() && stepsOn() && !inWorker();

const STAGE: Record<string, Came> = { sent: "note", replied: "reply", meeting: "meeting", won: "won", notnow: "notnow" };
/** What an action says of one company: the outcome, and how the action names the company. */
export function outcomeOf(action: unknown): { what: Came; pub?: string; deal?: string } | null {
  const a = (action ?? {}) as Record<string, unknown>;
  const at = (what: Came | undefined, by: "pub" | "deal", v: unknown) => (what && typeof v === "string" ? { what, [by]: v } : null);
  switch (a.type) {
    case "move": return at(a.op === "snooze" ? "notnow" : a.op === "sent" ? "note" : undefined, "pub", a.id);
    case "radarOut": return at(a.op === "out" ? "notnow" : undefined, "pub", a.companyId);
    case "pipeline.sent": return at("note", "pub", a.companyId);
    case "pipeline.move":
    case "pipeline.close": return at(STAGE[String(a.stage)], "deal", a.id);
    case "pipeline.won": return at("won", "deal", a.id);
    default: return null;
  }
}
/** After an action that worked. The company is used to find the rule, and goes no further. Returns at once. */
export function noteDid(member: string | null | undefined, action: unknown, nowMs = Date.now()): void {
  if (!member || !learnOn()) return;
  const o = outcomeOf(action);
  if (o) void did(member, o, nowMs).catch((e) => console.error("what came of a pick is not counted", e));
}
export async function did(member: string, o: NonNullable<ReturnType<typeof outcomeOf>>, nowMs: number): Promise<void> {
  if (!learnOn() || !hasShown(member)) return;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const id = o.pub ? T.companyOf(await T.graphSliced(seed, s), o.pub) : dealAt(s, member, o.deal!);
  if (id) await countSuggestion(member, id, o.what, nowMs);
}
const dealAt = (s: State, member: string, deal: string) => s.pipeline?.[member]?.entries.find((e) => e.id === deal)?.companyId ?? null;

/** Companies a page, or the connector, just gave this member (public ids). Returns at once: the whole picks among them are remembered. */
export function noteShown(token: string | null | undefined, pubs: readonly (string | null | undefined)[], nowMs = Date.now()): void {
  if (token && learnOn() && pubs.length) void shown(token, pubs, nowMs).catch((e) => console.error("the picks shown are not remembered", e));
}
export async function shown(token: string, pubs: readonly (string | null | undefined)[], nowMs: number): Promise<void> {
  const m = learnOn() ? await memberForToken(token) : null;
  if (!m || !(await maySuggest(m.id, nowMs))) return;
  const { picksFor } = await import("./engine");
  const whole = (await picksFor(token, nowMs))?.picks.whole ?? [];
  const on = new Set(pubs);
  const seen = whole.filter((r) => r.moment && on.has(T.pubId(r.companyId))).map((r) => ({ companyId: r.companyId, rule: r.moment!.row.id.toLowerCase() }));
  if (seen.length) rememberShown(m.id, seen);
}
