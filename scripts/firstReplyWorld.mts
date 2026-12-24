/**
 * Home's made-up world (scripts/homeLoopWorld.mts) with its members on the trial, one in each state of Your first reply
 * (lib/firstReply.ts). Every company, person and token is invented.
 *
 *   NEW    day 2, three companies opened: three notes to send
 *   TRIAL  day 2, nothing opened yet: the same plan, with every person still locked
 *   LONG   three notes out, two of them 5 and 6 days old, "Not yet" said to both
 *   CAL    three notes out, the oldest 4 days: did they reply?
 *   AWAY   the first reply came today
 *   DAY1   two days left, three conversations going
 *   CALM   nothing fits and no deals: today's Home
 *   FREE   the trial ended a month ago
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ICP, ID, deal, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
type Entry = ReturnType<typeof deal>;
/** A note that went out `ago` days back, and what came of it since. */
export function sent(id: string, co: string, t0: number, ago: number, to: { name: string; role: string }, on: { replied?: number; meeting?: number } = {}): Entry {
  const stage = on.meeting !== undefined ? "meeting" : on.replied !== undefined ? "replied" : "sent";
  const last = on.meeting ?? on.replied ?? ago;
  const e = deal(id, co, stage, t0, { ago: last, to, out: ago });
  const dates: Record<string, string> = { sent: iso(t0 - ago * DAY) };
  if (on.replied !== undefined) dates.replied = iso(t0 - on.replied * DAY - 3_600_000);
  if (on.meeting !== undefined) dates.meeting = iso(t0 - on.meeting * DAY - 1_800_000);
  return { ...e, dates, via: Object.fromEntries(Object.keys(dates).map((k) => [k, "you"])), createdAt: iso(t0 - ago * DAY) } as Entry;
}
const OMAR = { name: "Omar Haddad", role: "CEO" };
const MARIS = { name: "Marisol Vega", role: "CEO" };
const JUNE = { name: "June Park", role: "COO" };
const ELI = { name: "Eli Novak", role: "CEO" };

export function writeFirstReplyWorld(dir: string, t0 = Date.now()): void {
  writeWorld(dir, t0);
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  const trial = (from: number, ends: number, more: object = {}) => ({ trialStartedAt: iso(t0 - from * DAY), trialEndsAt: iso(t0 + ends * DAY), notices: { trialStartedSeen: iso(t0) }, ...more });
  const set = (k: Who, b: object, entries: Entry[], off: string[] = []) => {
    s.billing.members[ID[k]] = b;
    s.pipeline[ID[k]] = { entries, intros: [], ...(off.length ? { off: Object.fromEntries(off.map((x) => [x, iso(t0)])) } : {}) };
    s.seen[ID[k]] = iso(t0 - DAY);
    s.profiles[ID[k]] = { ...s.profiles[ID[k]], function: "Sales", onboarded: true, icp: k === "CALM" ? s.profiles[ID[k]].icp : ICP };
  };
  set("NEW", trial(2, 12), []);
  set("TRIAL", trial(2, 12), []);
  set("CALM", trial(2, 12), []);
  const long = [sent("frl1", "c_lphalcyon", t0, 6, MARIS), sent("frl2", "c_lpalderssys", t0, 5, JUNE), sent("frl3", "c_lpquarryan", t0, 1, OMAR)];
  set("LONG", trial(8, 6), long, long.slice(0, 2).map((e) => `reply:${e.id}|${e.lastOut}`));
  set("CAL", trial(8, 6), [sent("frc1", "c_lpquarryan", t0, 4, OMAR), sent("frc2", "c_lphalcyon", t0, 1, MARIS), sent("frc3", "c_lpalderssys", t0, 1, JUNE)]);
  set("AWAY", trial(8, 6), [sent("fra1", "c_lpquarryan", t0, 6, OMAR, { replied: 0 }), sent("fra2", "c_lphalcyon", t0, 1, MARIS), sent("fra3", "c_lpalderssys", t0, 1, JUNE), sent("fra4", "c_lptidewater", t0, 1, ELI)]);
  set("DAY1", trial(12, 2, { founding: { at: iso(t0 - 12 * DAY) } }), [
    sent("frd1", "c_lpquarryan", t0, 9, OMAR, { replied: 6, meeting: 3 }),
    sent("frd2", "c_lphalcyon", t0, 8, MARIS, { replied: 4 }),
    sent("frd3", "c_lpalderssys", t0, 7, JUNE, { replied: 2 }),
    sent("frd4", "c_lptidewater", t0, 1, ELI),
  ]);
  s.planOpens = {
    ...(s.planOpens ?? {}),
    ...Object.fromEntries(
      (["NEW", "LONG", "CAL", "AWAY", "DAY1"] as Who[]).map((k) => [
        ID[k],
        Object.fromEntries(["c_lpnorthwind", "c_lpbrightline", "c_lpfernhill", "c_lpcobaltrob", "c_lpquarryan", "c_lphalcyon", "c_lpalderssys", "c_lptidewater"].map((c) => [c, iso(t0 - DAY)])),
      ]),
    ),
  };
  writeFileSync(f, JSON.stringify(s));
  // Who decides at each pick, with an email on file: the plan's free emails. Fernhill's has none until a member adds it.
  const sf = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  for (const c of seed.contacts) c.fields.email = `${c.fields.name.split(" ")[0].toLowerCase()}@madeup.example`;
  for (const [id, co, name] of [["p_cob", "c_lpcobaltrob", "Rae Lindqmade"], ["p_fern", "c_lpfernhill", "Uma Frostmade"], ["p_map", "c_lpmapleton", "Gil Haydenmade"]])
    seed.contacts.push({ id, companyId: co, fields: { name, title: "CEO", relationship: "Decision maker", ...(id === "p_fern" ? {} : { email: `${id}@madeup.example` }) } });
  writeFileSync(sf, JSON.stringify(seed));
}
export const firstReplyEnv = (dir: string, base?: string): Record<string, string> => ({ ...worldEnv(dir, base), RN_FIRST_REPLY: "1" });
