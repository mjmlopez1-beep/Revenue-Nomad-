/**
 * The rules of the forward test (lib/past/lists.ts). Each Monday the companies they pick are written down, and later it is counted
 * how many of those asked for fractional help. No member sees a list and nothing is ranked by one.
 *
 * A RULE IS NEVER CHANGED. Another idea is another rule with a number of its own, beside this one: a list says which rule made it,
 * and scripts/test-past.mts fails when the words between the marks below change and the number does not.
 */
import { ANY_FUNCTION } from "../need";
import { noOpening, type Scored } from "../radar/match";
import { PAST_DAY as DAY } from "./types";
import type { PastLine } from "./facts";

export const RULES = [
  { id: "need-1", per: "function", say: "A dated sign of need in the function in the last 30 days, as Crystal Ball reads it for a member with no ideal client" },
  { id: "two-1", per: "company", say: "Two different kinds of change in the last 12 months and one fact that points to outside help" },
] as const;
export type RuleId = (typeof RULES)[number]["id"];

// RULE need-1 >>>
export const needPick = (x: Scored, fn: string, nowMs: number): boolean =>
  x.kind !== "role" && !x.ongoing && !x.onlyFor && !ANY_FUNCTION.has(x.kind) && !noOpening(x, fn) && nowMs - Date.parse(x.happened ?? x.at) <= 30 * DAY;
// <<< need-1

/** What Merlin's state holds beside the history, for the time before there was one. */
export interface Beside {
  /** Days a leader came or went, and days money was raised. */
  leaders: string[];
  raises: string[];
  /** A fractional or interim seat ever on file, and a leader on the website who works that way. */
  hired: boolean;
  partLeader: boolean;
  /** Its size on file. */
  employees: string | null;
}
export type Change = "leader" | "money" | "deal" | "owner" | "launch" | "cut" | "hiring";
export type Help = "asked" | "hired" | "part-leader" | "small" | "long-open";

// "owner" has little to fire on: a deal read on an investor's page is not in the history (lib/past/looks.ts), so only a company's own
// news that it was bought counts.
// RULE two-1 >>>
export function twoFacts(xs: readonly PastLine[], b: Beside, nowMs: number): { changes: Change[]; help: Help[]; pick: boolean } {
  const within = (d: string | undefined, days: number) => !!d && nowMs - Date.parse(d) <= days * DAY && Date.parse(d) <= nowMs + DAY;
  const ch = new Set<Change>();
  const help = new Set<Help>();
  if (b.leaders.some((d) => within(d, 365))) ch.add("leader");
  if (b.raises.some((d) => within(d, 365))) ch.add("money");
  const opened: number[] = [];
  for (const f of xs) {
    if (f.k === "seat" && ((!f.b && !f.same && within(f.f, 365)) || ((f.y === "gone" || f.y === "taken") && within(f.e, 365)))) ch.add("leader");
    if (f.k === "event") {
      const [what, side] = f.t.split(" ");
      if (what === "raise" && within(f.p, 365)) ch.add("money");
      if (what === "joined" && within(f.p, 365)) ch.add(side === "bought" ? "owner" : "deal");
      if (what === "stake" && within(f.p, 365)) ch.add("money");
      if (what === "owner" && within(f.p, 365)) ch.add("owner");
      if ((what === "launch" || what === "market" || what === "site") && within(f.p, 180)) ch.add("launch");
      if (what === "cut" && within(f.p, 365)) ch.add("cut");
    }
    if (f.k === "job") {
      if (!f.b && within(f.f, 365)) opened.push(Date.parse(f.f));
      if (f.w?.length && within(f.last, 365)) help.add("asked");
      const from = Math.min(Date.parse(f.f), Date.parse(f.p ?? f.f));
      if (f.lead && !f.w && within(f.last, 365) && (Date.parse(f.last) - from >= 60 * DAY || !!f.again)) help.add("long-open");
    }
  }
  opened.sort((x, y) => x - y);
  if (opened.some((d, i) => i >= 2 && d - opened[i - 2] <= 60 * DAY)) ch.add("hiring");
  if (b.hired) help.add("hired");
  if (b.partLeader) help.add("part-leader");
  if (b.employees === "1\u201310") help.add("small");
  return { changes: [...ch], help: [...help], pick: ch.size >= 2 && help.size > 0 };
}
// <<< two-1
