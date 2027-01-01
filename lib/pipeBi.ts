/**
 * Deals in the look of Dec 28, 2026 (RN_BI): the strip of stages, the one table of open deals, and the tables of what was won,
 * lost and went quiet. What is due on a deal, and every sentence about it, are lib/pipeToday.ts's. Pure, safe in the browser.
 */
import { daysFrom, monthLong } from "./dealNext";
import { boardLine, closedOf, dealCard, dollars, todayCards, type Ctx, type DealCard } from "./pipeToday";
import { LOST_WORDS, OPEN_STAGES, STAGE_WORDS, isOpen, shortDay, type PipelineRec, type Stage } from "./pipeline";

export interface StageSum {
  stage: Stage;
  name: string;
  n: number;
  /** What its deals come to a month, those with a price. */
  monthly: number;
  words: string;
}
export const stagesOf = (deals: readonly PipelineRec[]): StageSum[] =>
  OPEN_STAGES.map((stage) => {
    const here = deals.filter((r) => r.stage === stage);
    const monthly = here.reduce((n, r) => n + (r.once ? 0 : (r.value ?? 0)), 0);
    const once = here.reduce((n, r) => n + (r.once ?? 0), 0);
    return { stage, name: STAGE_WORDS[stage], n: here.length, monthly, words: monthly ? dollars(monthly) : once ? `${dollars(once)} once` : here.length ? "No prices yet" : "" };
  });

export interface DealRow {
  rec: PipelineRec;
  /** How far it got, 1 to 5. */
  step: number;
  stage: string;
  /** What to do, and when it was or is due. */
  act: string;
  line: string;
  hot: boolean;
  card: DealCard;
}
/** The furthest of the five stages a deal has reached. */
export function reached(r: PipelineRec): number {
  const at = OPEN_STAGES.indexOf(r.stage);
  if (at >= 0) return at + 1;
  for (let k = OPEN_STAGES.length - 1; k > 0; k--) if (r.dates[OPEN_STAGES[k]]) return k + 1;
  return 1;
}
const first = (r: PipelineRec) => (r.other ? null : (r.to.name?.trim().split(/\s+/)[0] ?? null));
/** The next step as a few words: "Write back to Tom", "Check in with Marcus", "Call with Priya". */
function actOf(r: PipelineRec, card: DealCard): string {
  const who = first(r);
  const go = card.taps[0]?.go;
  const say = (verb: string, by: string) => (who ? `${verb} ${by} ${who}` : verb);
  if (go === "log") return "Log your call";
  if ((r.meet || r.booked) && r.stage === "meeting" && (go === "open" || card.did?.go === "call")) return say("Call", "with");
  if (r.stage === "reach" && go === "first") return "Write the first note";
  if (r.stage === "replied" && go === "write") return say("Write back", "to");
  if (r.stage === "proposal" && go === "write") return say("Check in", "with");
  if (r.stage === "sent" && go === "write") return "Follow up";
  return card.taps[0]?.t ?? "Open the deal";
}
/** Every deal that needs the member today first, then the rest from Proposal down to Target. A closed one is here on the day to check back. */
export function openRows(deals: readonly PipelineRec[], x: Ctx): { need: number; rows: DealRow[] } {
  const due = new Set(todayCards(deals, x).flatMap((c) => (c.step === "start" ? [] : [...(c.rec ? [c.rec.id] : []), ...(c.recs ?? []).map((r) => r.id)])));
  const rows = deals
    .filter((r) => isOpen(r.stage) || due.has(r.id))
    .map((rec) => {
      const card = dealCard(rec, x);
      if (!isOpen(rec.stage)) {
        const won = rec.stage === "won";
        return { rec, step: reached(rec), stage: STAGE_WORDS[rec.stage], act: won ? "Check in" : "Check back", line: "Today", hot: true, late: 0, card };
      }
      const b = boardLine(rec, x);
      return { rec, step: reached(rec), stage: STAGE_WORDS[rec.stage], act: actOf(rec, card), line: b.text.replace(/^(?:Follow up|Check in|Write back) (.)/, (_, c: string) => c.toUpperCase()), hot: b.hot || due.has(rec.id), late: b.late, card };
    });
  // Waiting on the member before what is only late, and a target with no note last.
  const rank = (v: (typeof rows)[number]) => (v.rec.stage === "reach" ? 2 : v.rec.stage === "replied" ? 0 : 1);
  const back = (v: (typeof rows)[number]) => -OPEN_STAGES.indexOf(v.rec.stage);
  const age = (r: PipelineRec) => r.dates.reach ?? r.createdAt;
  rows.sort(
    (a, b) =>
      Number(b.hot) - Number(a.hot) ||
      (a.hot ? rank(a) - rank(b) || b.late - a.late : back(a) - back(b)) ||
      (a.rec.stage === "reach" && b.rec.stage === "reach" ? age(a.rec).localeCompare(age(b.rec)) : (a.rec.due ?? "9999").localeCompare(b.rec.due ?? "9999")) ||
      a.rec.id.localeCompare(b.rec.id),
  );
  return { need: rows.filter((r) => r.hot).length, rows: rows.map(({ late: _, ...r }) => r) };
}
export const needHead = (n: number): string => (n === 0 ? "No deal needs you today." : n === 1 ? "1 deal needs you today." : `${n.toLocaleString("en-US")} deals need you today.`);

export interface LostRow {
  rec: PipelineRec;
  why: string;
  step: number;
  got: string;
  /** The day to try again, in words; "Never", or null when no day was picked. */
  again: string | null;
}
/** What was lost or put on hold: the one to try again soonest first, the ones with no day after, "Never" last. */
export function lostRows(deals: readonly PipelineRec[], x: Ctx): LostRow[] {
  const key = (r: PipelineRec) => (r.never ? "9999-99" : (r.backOn ?? "9999-00"));
  return closedOf(deals, x)
    .ended.sort((a, b) => key(a.rec).localeCompare(key(b.rec)))
    .map(({ rec }) => {
      const step = reached(rec);
      const why = rec.lostWhy === "cleared" ? "Cleared from targets" : rec.lostWhy ? LOST_WORDS[rec.lostWhy] : rec.stage === "lost" ? "Lost" : "Not now";
      return { rec, why, step, got: STAGE_WORDS[OPEN_STAGES[step - 1]], again: rec.never ? "Never" : rec.backOn ? (rec.backOn <= x.today ? "Today" : shortDay(rec.backOn)) : null };
    });
}
export function lostHead(rows: readonly LostRow[], x: Ctx, name: (r: PipelineRec) => string): string {
  const next = rows.find((r) => r.again && r.again !== "Never");
  if (next) return next.rec.backOn! <= x.today ? `Try ${name(next.rec)} again today.` : `Try ${name(next.rec)} again on ${monthLong(next.rec.backOn!.slice(0, 7), x.today)} ${Number(next.rec.backOn!.slice(8, 10))}.`;
  return rows.length === 0 ? "No deal was lost." : rows.length === 1 ? "1 deal ended." : `${rows.length.toLocaleString("en-US")} deals ended.`;
}
/** "Sep 22, 2026": the day a deal was won, with its year. */
export const wonOn = (r: PipelineRec, x: Ctx): string => ((d) => `${shortDay(d)}, ${d.slice(0, 4)}`)(x.day(r.dates.won ?? r.updatedAt));
/** "9 days ago" for a day gone by. */
export const agoWords = (day: string, today: string): string => ((n) => (n <= 0 ? "Today" : n === 1 ? "Yesterday" : `${n} days ago`))(daysFrom(day, today));
