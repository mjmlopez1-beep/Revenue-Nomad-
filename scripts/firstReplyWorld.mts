/**
 * Home's made-up world (scripts/homeLoopWorld.mts) with its members on the trial, one in each state of Your first reply
 * (lib/firstReply.ts), and a few more members for the states Home's own world has nobody in. Every deal is made with the
 * pipeline's own functions (lib/pipeline.ts), so its dates and its due day are the ones the app would keep. Every company,
 * person and token is invented.
 *
 *   NEW    day 2, their companies opened: three notes to send
 *   TRIAL  day 2, nothing opened yet: the same plan, with every person still locked
 *   SENT   a note to Priya opened yesterday and never confirmed, and one that went out
 *   LONG   three notes out, two of them 5 and 6 days old, "Not yet" said to both
 *   CAL    three notes out, the oldest 4 days: did they reply?
 *   TALK   Omar replied today: do they want to talk?
 *   SEEN   Gmail connected, the note went to Omar, and Lena wrote back
 *   MADE   Dana made the introduction today, with two older notes nobody has asked about
 *   AWAY   Omar replied today and wants to talk
 *   DAY1   two days left, three conversations going
 *   WIN    two days left, and a client won
 *   PAID   two days left, and Pro chosen yesterday
 *   CALM   nothing fits and no deals: today's Home
 *   FREE   the trial ended a month ago
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as P from "../lib/pipeline";
import { markChanges } from "../lib/policy/changes";
import { ICP, ID, TOK, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
/** Some seconds ago, and always today: in a world made just after midnight, today's answers are after midnight too. */
const soon = (t0: number, s: number) => t0 - Math.min(s * 1000, Math.floor(((t0 % DAY) * s) / 240));
/** Home's words are a day's. Called before the world is made: with midnight (UTC) this near, the new day is waited for, so nothing turns over halfway. */
export async function oneDay(minutes = 3): Promise<void> {
  const left = DAY - (Date.now() % DAY);
  if (left > minutes * 60_000) return;
  console.log(`waiting ${Math.ceil(left / 1000)} s for the new day`);
  await new Promise((r) => setTimeout(r, left + 1000));
}
const MORE = ["SENT", "TALK", "SEEN", "MADE", "WIN", "PAID"] as const;
export type FrWho = Who | (typeof MORE)[number];
export const FR_TOK = { ...TOK, ...Object.fromEntries(MORE.map((k) => [k, `tok-first-${k.toLowerCase()}-0001`])) } as Record<FrWho, string>;
export const FR_ID = { ...ID, ...Object.fromEntries(MORE.map((k) => [k, `mem_first_${k.toLowerCase()}`])) } as Record<FrWho, string>;
/** What each member's trial opened, a day ago. */
export const OPENED = ["c_lpnorthwind", "c_lpbrightline", "c_lpfernhill", "c_lpcobaltrob", "c_lpquarryan", "c_lphalcyon", "c_lpalderssys", "c_lptidewater"];

/** A note that went out `ago` days back, and what came of it since. An answer today is a minute or two old. */
export function sent(log: P.PipelineLog, id: string, companyId: string, t0: number, ago: number, to: { name: string; role: string }, on: { replied?: number; meeting?: number; won?: number; channel?: P.Channel } = {}): P.PipelineEntry {
  const { entry } = P.openEntry(log, { id, companyId, channel: on.channel ?? "email", to, source: "crystal", via: "note", nowMs: t0 - ago * DAY });
  if (on.replied !== undefined) P.moveEntry(entry, "replied", soon(t0, 120) - on.replied * DAY);
  if (on.meeting !== undefined) P.moveEntry(entry, "meeting", soon(t0, 60) - on.meeting * DAY);
  if (on.won !== undefined) P.moveEntry(entry, "won", soon(t0, 30) - on.won * DAY);
  return entry;
}
export const OMAR = { name: "Omar Haddad", role: "CEO" };
const MARIS = { name: "Marisol Vega", role: "CEO" };
const JUNE = { name: "June Park", role: "COO" };
const ELI = { name: "Eli Novak", role: "CEO" };

export function writeFirstReplyWorld(dir: string, t0 = Date.now()): void {
  writeWorld(dir, t0);
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  // The members Home's world doesn't have: as NEW is, with their own name.
  for (const k of MORE) for (const at of ["profiles", "paths", "network"]) s[at][FR_ID[k]] = structuredClone(s[at][ID.NEW]);
  const trial = (from: number, ends: number, more: object = {}) => ({ trialStartedAt: iso(t0 - from * DAY), trialEndsAt: iso(t0 + ends * DAY), notices: { trialStartedSeen: iso(t0) }, ...more });
  const set = (k: FrWho, bill: object, fill: (log: P.PipelineLog) => void = () => {}) => {
    const id = FR_ID[k];
    const log = P.emptyPipeline();
    fill(log);
    s.billing.members[id] = bill;
    s.pipeline[id] = log;
    s.seen[id] = iso(t0 - DAY);
    // The notice on the steps Merlin records was closed: Home starts with the plan.
    markChanges(s, id, ["steps"], true, t0);
    s.profiles[id] = { ...s.profiles[id], function: "Sales", onboarded: true, icp: k === "CALM" ? s.profiles[id].icp : ICP };
    if (k !== "TRIAL" && k !== "CALM" && k !== "FREE") (s.planOpens ??= {})[id] = Object.fromEntries(OPENED.map((c) => [c, iso(t0 - DAY)]));
  };
  /** Said "Not yet" yesterday: the question waits for a newer note. */
  const notYet = (log: P.PipelineLog, ...es: P.PipelineEntry[]) => (log.off = { ...log.off, ...Object.fromEntries(es.map((e) => [`reply:${e.id}|${e.lastOut}`, iso(t0 - DAY)])) });
  set("NEW", trial(2, 12));
  set("TRIAL", trial(2, 12));
  set("CALM", trial(2, 12));
  set("SENT", trial(3, 11), (log) => {
    sent(log, "frs1", "c_lpquarryan", t0, 1, OMAR);
    P.noteOpened(log, { companyId: "c_lpnorthwind", to: { name: "Priya Raman", role: "Account Manager" }, channel: "intro", intro: true }, t0 - DAY);
  });
  set("LONG", trial(8, 6), (log) => {
    notYet(log, sent(log, "frl1", "c_lphalcyon", t0, 6, MARIS), sent(log, "frl2", "c_lpalderssys", t0, 5, JUNE));
    sent(log, "frl3", "c_lpquarryan", t0, 1, OMAR);
  });
  set("CAL", trial(8, 6), (log) => {
    sent(log, "frc1", "c_lpquarryan", t0, 4, OMAR);
    sent(log, "frc2", "c_lphalcyon", t0, 1, MARIS);
    sent(log, "frc3", "c_lpalderssys", t0, 1, JUNE);
  });
  set("TALK", trial(8, 6), (log) => {
    sent(log, "frt1", "c_lpquarryan", t0, 6, OMAR, { replied: 0 });
    notYet(log, sent(log, "frt2", "c_lphalcyon", t0, 5, MARIS));
    sent(log, "frt3", "c_lpalderssys", t0, 1, JUNE);
  });
  set("SEEN", trial(8, 6), (log) => {
    const e = sent(log, "fre1", "c_lpquarryan", t0, 3, OMAR);
    sent(log, "fre2", "c_lphalcyon", t0, 1, MARIS);
    const [out, back] = [iso(t0 - 3 * DAY), iso(soon(t0, 120))];
    const person = (name: string, more: object) => ({ key: `${name.split(" ")[0].toLowerCase()}@quarryanalytics.example`, email: `${name.split(" ")[0].toLowerCase()}@quarryanalytics.example`, name, first: out.slice(0, 10), last: back.slice(0, 10), src: ["gmail"], ...more });
    const c = { domain: "quarryanalytics.example", people: [person("Lena Foxmade", { received: 1 }), person(OMAR.name, { sent: 1 })], emails: 2, first: out.slice(0, 10), last: back.slice(0, 10), outAt: out, outFirstAt: out, inAt: back, inBy: "lena@quarryanalytics.example" };
    s.network[FR_ID.SEEN] = { ...s.network[FR_ID.SEEN], gmail: { token: "made-up", email: "first-seen@example.com", scopes: ["https://www.googleapis.com/auth/gmail.metadata"], connectedAt: iso(t0 - 7 * DAY), status: "ok" }, gm: { at: iso(soon(t0, 60)), companies: { c_lpquarryan: c }, unmatched: 0, real: 1 } };
    P.detectEntry(e, { outAt: out, outFirstAt: out, inAt: back }, soon(t0, 60), { gmail: true });
  });
  set("MADE", trial(8, 6), (log) => {
    sent(log, "frm2", "c_lpquarryan", t0, 7, OMAR);
    sent(log, "frm3", "c_lpalderssys", t0, 3, JUNE);
    const { intro, entry } = P.askIntro(log, { introId: "frmi1", entryId: "frm1", companyId: "c_lphalcyon", introducer: { memberId: "mem_loop_dana" }, source: "crystal", nowMs: t0 - 5 * DAY });
    P.markIntro(intro, "made", "introducer", soon(t0, 120));
    P.introAnswered(entry, "made", soon(t0, 120));
  });
  set("AWAY", trial(8, 6), (log) => {
    const e = sent(log, "fra1", "c_lpquarryan", t0, 6, OMAR, { replied: 0 });
    log.off = { [`talk:fra1|${e.dates.replied}`]: iso(soon(t0, 60)) };
    sent(log, "fra2", "c_lphalcyon", t0, 1, MARIS);
    sent(log, "fra3", "c_lpalderssys", t0, 1, JUNE);
    sent(log, "fra4", "c_lptidewater", t0, 1, ELI);
  });
  set("DAY1", trial(12, 2, { founding: { at: iso(t0 - 12 * DAY) } }), (log) => {
    sent(log, "frd1", "c_lpquarryan", t0, 9, OMAR, { replied: 6, meeting: 3 });
    sent(log, "frd2", "c_lphalcyon", t0, 8, MARIS, { replied: 4 });
    sent(log, "frd3", "c_lpalderssys", t0, 7, JUNE, { replied: 2 });
    sent(log, "frd4", "c_lptidewater", t0, 1, ELI);
  });
  set("WIN", trial(12, 2), (log) => {
    sent(log, "frw1", "c_lpquarryan", t0, 10, OMAR, { replied: 7, meeting: 5, won: 1 });
    sent(log, "frw2", "c_lphalcyon", t0, 8, MARIS, { replied: 4 });
    sent(log, "frw3", "c_lptidewater", t0, 1, ELI);
  });
  set("PAID", trial(12, 2, { proUntil: iso(t0 + 29 * DAY), paidSince: iso(t0 - DAY), subscriptionId: "sub_made_up_first", interval: "month", notices: { trialStartedSeen: iso(t0), proWelcomeSeen: iso(t0) } }), (log) => {
    notYet(log, sent(log, "frp1", "c_lpquarryan", t0, 9, OMAR));
    sent(log, "frp2", "c_lphalcyon", t0, 6, MARIS, { replied: 3 });
    sent(log, "frp3", "c_lpalderssys", t0, 1, JUNE);
  });
  writeFileSync(f, JSON.stringify(s));
  // Who decides at each pick, with an email on file: the plan's free emails. Fernhill's has none until a member adds it.
  const sf = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(sf, "utf8"));
  for (const k of MORE) seed.members.push({ id: FR_ID[k], name: `${{ SENT: "Blair", TALK: "Reese", SEEN: "Emery", MADE: "Harper", WIN: "Logan", PAID: "Marlow" }[k]} Firstmade`, email: `first-${k.toLowerCase()}@example.com`, title: "Fractional VP Sales", token: FR_TOK[k] });
  for (const c of seed.contacts) c.fields.email = `${c.fields.name.split(" ")[0].toLowerCase()}@madeup.example`;
  for (const [id, co, name] of [["p_cob", "c_lpcobaltrob", "Rae Lindqmade"], ["p_fern", "c_lpfernhill", "Uma Frostmade"], ["p_map", "c_lpmapleton", "Gil Haydenmade"]])
    seed.contacts.push({ id, companyId: co, fields: { name, title: "CEO", relationship: "Decision maker", ...(id === "p_fern" ? {} : { email: `${id}@madeup.example` }) } });
  // A fellow fractional is there now, so Brightline's own page says "Say hello to Owen". The plan's note is to its CEO all the same.
  seed.engagements.push({ id: "e_frowen", companyId: "c_lpbrightline", verified: true, fields: { source: "Member", operator: "Owen Blakemade", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" } });
  writeFileSync(sf, JSON.stringify(seed));
}
export const firstReplyEnv = (dir: string, base?: string): Record<string, string> => ({ ...worldEnv(dir, base), RN_FIRST_REPLY: "1" });

/** The twenty faults an outside reviewer found in the first version. Each has checks of its own, named by its number. */
export const FAULTS: Record<number, string> = {
  1: "a no is never celebrated and never ends the plan",
  2: "only a note from this trial, answered after it, counts",
  3: "\"They replied\" on everyone still waiting",
  4: "a note opened and not confirmed is asked about, never forgotten",
  5: "a free email says it is free at a company that was locked",
  6: "an introduction or an answer comes before a question, and a question hides nothing",
  7: "every answer can be undone, and a late one is refused",
  8: "a reply is never put down to someone who didn't write it",
  9: "a reply's lime button answers it",
  10: "the counts never run backward or past the end",
  11: "on a phone the note is the first thing in its sheet",
  12: "the last days have a button for each person, once",
  13: "the last days lead with the win and say what closes",
  14: "a company set aside is called that, and the last one keeps the card",
  15: "with nobody named, every line is still a sentence",
  16: "one follow-up day everywhere",
  17: "paying keeps the plan, without the pay card",
  18: "a locked day one says what Merlin knows, and one guide at a time",
  19: "an introduction is asked for by name, never to an empty seat",
  20: "the company on each row, the sheet's own type, no message over the address, one left edge",
};
/** The ones a page shows too (scripts/test-first-reply-page.mts). 5, 9 and 11 can be seen nowhere else. */
export const ON_PAGE = [1, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 17, 18, 19, 20] as const;
export const ONLY_ON_PAGE = [5, 9, 11] as const;
