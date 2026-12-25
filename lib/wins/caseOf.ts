/**
 * Picked wins as a case study's own parts (RN_PULSE_WINS). Pure, server side.
 *
 *   the line      one win, one line of the answers: "100 meetings in 90 days · Most came from phone calls". The case keeps
 *                 which line is which win (EvidenceCase.wins), so the page can show each one by itself. A line the member
 *                 changes afterwards is their own words from then on.
 *   the figure    only one the win starts with ("12 meetings booked"), or a plain from and to. Never worked out.
 *   the title     the newest win with a figure, else the newest win, word for word.
 *   the dates     the months of the first and the last win.
 */
import { parseOutcomes } from "../evidence/draft";
import { EVIDENCE_LIMITS as L, monthWords, datesOf, withUnit, type CaseWin, type EvidenceCase, type Outcome } from "../evidence/types";
import { newestFirst, type Win } from "./types";

const bare = (t: string) => t.trim().replace(/[.;,]+$/, "");
export const winLine = (w: Pick<Win, "what" | "detail">): string => [w.what, w.detail ?? ""].map(bare).filter(Boolean).join(" · ");

const FIGURE = /^((?:[$€£]\s?)?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|x\b|[KMB]\b|million\b|billion\b))?\+?)\s+(\p{L}.*)$/iu;
/** "90 day plan agreed", "2026 plan agreed", "1 on 1 with every rep": the number is part of a name, not a result. */
const NOT_A_RESULT = /^(?:minute|hour|day|week|month|quarter|year)s?\b|^on (?:1|one)\b/i;
const YEAR = /^(?:19|20)\d\d$/;
export function figureOf(what: string): { n: string; k: string } | { pair: Outcome } | null {
  const t = bare(what);
  const pair = parseOutcomes(t).outcomes[0];
  if (pair) return { pair };
  const m = FIGURE.exec(t);
  return m && !YEAR.test(m[1]) && !NOT_A_RESULT.test(m[2]) && m[2].length <= L.outcomeKey ? { n: m[1], k: m[2] } : null;
}

const linesOf = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
const has = (c: Pick<EvidenceCase, "answers">, w: CaseWin) => linesOf(c.answers.did).includes(w.line) || linesOf(c.answers.numbers).includes(w.line);
/** The case's wins still on it word for word. */
export const winsOn = (c: Pick<EvidenceCase, "wins" | "answers">): CaseWin[] => (c.wins ?? []).filter((w) => has(c, w));
const without = (t: string, wins: readonly CaseWin[]) => (wins.length ? linesOf(t).filter((x) => !wins.some((w) => w.line === x)).join("\n") : t);
/** The numbers as they are read for a before and an after: a win's detail is no part of its figure. */
export const plainNumbers = (c: Pick<EvidenceCase, "wins" | "answers">): string => {
  const on = winsOn(c);
  return on.length ? linesOf(c.answers.numbers).map((x) => on.find((w) => w.line === x)?.what ?? x).join("\n") : c.answers.numbers;
};
/** "Nov 2026" when all of it was one month. */
export const caseDates = (c: Pick<EvidenceCase, "start" | "end" | "wins">): string => (c.wins?.length && c.start && c.start === c.end ? monthWords(c.start) : datesOf(c.start, c.end));

export const sameOutcome = (a: Outcome, b: Outcome): boolean => a.k === b.k && a.before === b.before && a.after === b.after;

/** Puts picked wins on a case, in place. What is on it stays, and no line goes on twice. False when nothing fitted. */
export function putWins(c: EvidenceCase, picked: readonly Win[], where: string): boolean {
  const list = newestFirst(picked.filter((w) => !w.said)).reverse();
  let put = false;
  for (const w of list) {
    const x: CaseWin = { line: winLine(w), day: w.day, what: bare(w.what), ...(w.detail ? { detail: bare(w.detail) } : {}) };
    if (!x.line) continue;
    if (!has(c, x)) {
      const k = figureOf(x.what) ? "numbers" : "did";
      const next = c.answers[k] ? `${c.answers[k].trimEnd()}\n${x.line}` : x.line;
      if (next.length > L.answer) continue;
      c.answers[k] = next;
    }
    put = true;
    if (!c.wins?.some((y) => y.line === x.line)) (c.wins ??= []).push(x);
  }
  if (c.wins) c.wins = winsOn(c).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const said = newestFirst(picked.filter((w) => w.said && w.detail))[0];
  if (said && !c.quote?.text) {
    c.quote = { text: said.what, by: said.detail!, title: "", where };
    put = true;
  }
  return put;
}
/** The title: the newest win with a figure, else the newest. "" when none is short enough. */
export function titleFrom(wins: readonly CaseWin[]): string {
  const fit = [...wins].reverse().filter((w) => w.what.length <= L.title);
  const w = fit.find((x) => figureOf(x.what)) ?? fit[0];
  return w ? w.what.charAt(0).toUpperCase() + w.what.slice(1) : "";
}

export interface WinParts {
  /** The detail of the win the title is. */
  lead: string;
  big: { n: string; k: string; d?: string }[];
  /** The other wins, oldest first, one line each. */
  list: { what: string; detail: string }[];
  /** The member's other words, without the wins' lines. */
  did: string;
  words: string;
}
/** The page's parts for a case with wins on it. Null without any. */
export function winParts(c: EvidenceCase, most = 4): WinParts | null {
  const on = winsOn(c);
  if (!on.length) return null;
  const top = on.find((w) => w.what.toLowerCase() === c.title.toLowerCase());
  const big: WinParts["big"] = [];
  const list: WinParts["list"] = [];
  const pairOf = (o: Outcome) => ({ n: withUnit(o.before && o.after ? `${withUnit(o.before, o.unit)} to ${o.after}` : o.after || o.before, o.unit), k: o.k });
  // The member's own before and after first, then the wins, newest first.
  const own = without(c.answers.numbers, on);
  const pairs = on.flatMap((w) => figureOf(w.what) ?? []).flatMap((f) => ("pair" in f ? [f.pair] : []));
  const mine = c.outcomes.filter((o) => !pairs.some((x) => sameOutcome(x, o)));
  for (const o of mine) if (big.length < most) big.push(pairOf(o));
  const shown = new Set<CaseWin>();
  for (const w of [...on].reverse()) {
    const f = w === top ? null : figureOf(w.what);
    if (!f || big.length >= most) continue;
    big.push({ ...("pair" in f ? pairOf(f.pair) : f), ...(w.detail ? { d: w.detail } : {}) });
    shown.add(w);
  }
  for (const w of on) if (w !== top && !shown.has(w)) list.push({ what: w.what, detail: w.detail ?? "" });
  return { lead: top?.detail ?? "", big, list, did: without(c.answers.did, on), words: mine.length ? parseOutcomes(own).unread.join("\n") : own };
}
