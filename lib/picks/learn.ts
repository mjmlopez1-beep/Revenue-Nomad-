/**
 * What came of a pick a member acted on (RN_PICK_LEARN=1, off by default; Privacy 1.18, lib/policy/uses.ts COUNTED_118): the rule it came
 * from, and note, reply, meeting, won or not now. Never which company: a step has no field one could be put in.
 *
 * It is a step like the others ("suggestion", lib/steps/spec.ts), so lib/steps/store.ts alone decides and keeps it: only while recordsNow
 * holds for the member and once 1.18 does, 180 days, then weekly totals for up to 25 months, deleted when "Let Merlin record what I do"
 * goes off or the account closes. Needs RN_EVENTS and RN_NEED.
 * What a member did counts only when they told Merlin with a tap, while the rule still held. Web process only. Admins read counts
 * (lib/steps/read.ts suggestionCounts), none that fewer than 20 people make.
 */
import { needEnv } from "../need";
import { recordsNow } from "../policy/steps";
import { stepsOn } from "../steps/env";
import { countsSuggestions, noteStep } from "../steps/store";
import { loadSeed, loadState, tableInternals as T, type State } from "../table";
import { inWorker } from "../worker/role";
import type { Came } from "./ids";

export const learnOn = (): boolean => process.env.RN_PICK_LEARN === "1" && !!needEnv() && stepsOn() && !inWorker();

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
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!recordsNow(s, member, nowMs) || !countsSuggestions(s, member, nowMs)) return;
  const id = o.pub ? T.companyOf(await T.graphSliced(seed, s), o.pub) : dealAt(s, member, o.deal!);
  const m = T.memberIndex(seed, s).byId.get(member);
  if (!id || !m) return;
  const { picksOf } = await import("./engine");
  const row = (await picksOf(seed, s, m, nowMs, { ways: false }))?.parts(id).moment?.row.id;
  // Once a day for one rule and what came of it: told twice, it is one.
  if (row) noteStep(member, { name: "suggestion", data: { rule: row.toLowerCase(), result: o.what } }, { at: nowMs, once: Math.floor(nowMs / 86_400_000) * 86_400_000 });
}
const dealAt = (s: State, member: string, deal: string) => s.pipeline?.[member]?.entries.find((e) => e.id === deal)?.companyId ?? null;

