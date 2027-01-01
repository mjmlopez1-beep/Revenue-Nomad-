/**
 * Home's Late card, its words and rows (HomeMoves.tsx draws it while the path leads Home). Pure, so the checks run it
 * (scripts/test-late-card.mts).
 */

/* ---------- Home's Late card (QA retest, Dec 17, 2026) ---------- */

const LATE_NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const lateNum = (n: number) => LATE_NUM[n] ?? n.toLocaleString("en-US");

/** "Three follow-ups are overdue." The count is Pipeline's late count (app/post/pipeline/model.ts lateDeals). */
export function lateHeadline(n: number): string {
  return n === 1 ? "One follow-up is overdue." : `${lateNum(n).replace(/^./, (x) => x.toUpperCase())} follow-ups are overdue.`;
}

/** The footer button, 2 to 4 words: "Review all three", or one deal's "Review in Pipeline". */
export function lateReviewLabel(n: number): string {
  return n === 1 ? "Review in Pipeline" : `Review all ${lateNum(n)}`;
}

/** "14 days overdue", the number the deal's card on Pipeline reads (nextOf). */
export const lateDays = (n: number) => `${n} ${n === 1 ? "day" : "days"} overdue`;

/** The rows the card names (the first `max`, most days late first) and how many more read "and N more". */
export function lateRows<T>(late: readonly T[], max: number): { shown: T[]; more: number } {
  const shown = late.slice(0, max);
  return { shown, more: late.length - shown.length };
}
