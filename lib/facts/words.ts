/** How a fact read from a company's own page or its posting reads on the record (RN_SITE_FACTS=1). Pure: the browser reads these too. */
import { raiseAmount, raiseMonth } from "../funding/types";
import type { RaiseFact } from "./types";

/** "Raised $12M (Series A) · Nov 2024 · company website", in the words of the SEC lines beside it. */
export function saidRaiseLine(r: RaiseFact): string {
  const sum = raiseAmount(r.amount).replace("$", r.currency);
  const when = r.on ? ` · ${r.on.length > 4 ? raiseMonth(r.on) : r.on}` : "";
  return `Raised ${r.plus ? "over " : ""}${sum}${r.total ? " in all" : r.round ? ` (${r.round})` : ""}${when} · ${r.from === "posting" ? "job posting" : "company website"}`;
}
/** A raise the SEC filings already give: the same sum, a few percent apart. */
export const sameRaise = (r: Pick<RaiseFact, "amount" | "currency">, filed: readonly { sold: number | null }[]): boolean =>
  r.currency === "$" && filed.some((x) => !!x.sold && Math.abs(x.sold - r.amount) <= r.amount * 0.03);

/** How much of the list Merlin knows, for the start of the server's log and the admin page: counts only. */
export interface FactsKnown {
  companies: number;
  /** With a headquarters on file. */
  hq: number;
  /** With somebody named who can hire: the top of the company or the head of a function. */
  hire: number;
}
const whole = (n: number) => n.toLocaleString("en-US");
export const factsKnownLine = (k: FactsKnown): string => `Merlin knows the headquarters of ${whole(k.hq)} of ${whole(k.companies)} companies, someone who can hire at ${whole(k.hire)}.`;

/** Hours a week as the record holds them: "15", or a range a posting gave ("10–20"). Low and high, or null. */
export function hoursOf(v: unknown): { lo: number; hi: number } | null {
  const m = /^\s*(\d{1,2})(?:\s*[–-]\s*(\d{1,2}))?\s*$/.exec(String(v ?? ""));
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = Number(m[2] ?? m[1]);
  return lo >= 1 && hi <= 80 && lo <= hi ? { lo, hi } : null;
}
