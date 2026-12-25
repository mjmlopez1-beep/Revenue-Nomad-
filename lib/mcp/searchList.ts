/**
 * search_companies over a member's whole table: the page asked for, in order, and the counts its answer says.
 *
 * searchWhole is how it was until Dec 24, 2026: the app's own filter with every chip of the Companies list counted (about
 * 40 passes over the table, for the one number the answer says) and every row put in order for a page of 10. It held the
 * server's one thread for about 0.6 s a call at 12,000 companies, and an assistant asks page after page.
 *
 * searchSteps gives the same answer in steps (lib/radar/steps.ts runSliced gives the thread back between them): one pass for
 * the rows and that number, and only the rows up to the end of the page put in order. scripts/test-mcp-fast.mts asks both.
 */
import { inPlace } from "../geo";
import { each, type Steps } from "../stepping";
import { applyFilters, filterSteps, fractionalLeadFns, friendlyCo, fullTimeLead, repeatHirer, revenueFirst, revenueFitOf, revenueRangeOf, shown, sortRows, sortRowsFirst, type Filters, type HireCtx, type Row, type SortKey, type Tab } from "@/app/post/model";
import type { Me } from "../tableTypes";

/** What was asked, read: the app's filters, and the rest search_companies takes. */
export interface ListAsk {
  f: Filters;
  tab: Tab;
  q: string;
  me: Me;
  place: { country: string | null; region: string | null } | null;
  hiringNow: boolean;
  friendly: boolean;
  repeat: boolean;
  following: boolean;
  unlocked: boolean;
  /** function_hired, and no_function_yet. */
  hired: string | null;
  notYet: string | null;
  sort: SortKey;
  hire: HireCtx | null;
  offset: number;
  limit: number;
}
export interface ListFound {
  total: number;
  page: Row[];
  /** With a revenue range as asked: companies whose band lies inside it, and those whose band only overlaps it. */
  matchN: number;
  possibleN: number;
  /** Companies every filter but the revenue one lets through that have no revenue on file. Asked for only when the answer says it. */
  revenueBlank: number;
}
/** no_revenue_on_file is said beside a revenue filter with no place named. */
const saysBlank = (x: ListAsk) => x.f.revenue.length > 0 && !x.place;

/** What search_companies asks of a company beyond the app's own filters. */
function moreTests(x: ListAsk): ((r: Row) => boolean)[] {
  const out: ((r: Row) => boolean)[] = [];
  const { place, hired, notYet } = x;
  if (place) out.push((r) => inPlace({ country: r.i.c.country ?? null, region: r.i.c.region ?? null }, place));
  // The tab covers one of these; the others are checked here. fractional_friendly keeps its old meaning (the app no longer has that tab).
  if (x.friendly) out.push(x.hiringNow ? (r) => r.i.c.friendly.fractional > 0 : (r) => friendlyCo(r.i));
  if (x.repeat && x.tab !== "repeat") out.push((r) => repeatHirer(r.i));
  if (x.following && x.tab !== "following") out.push((r) => !!r.i.c.following);
  if (x.unlocked && x.tab !== "unlocked") out.push((r) => r.i.unlockedByMe);
  if (hired) out.push((r) => r.i.fnState.hired.includes(hired));
  // "No Marketing yet": they hired fractionals in other functions and none in this one (the app's "No Marketing seat yet").
  // A fractional or interim leader on the company's website counts as a fractional hire in that function.
  if (notYet)
    out.push((r) => {
      const frac = fractionalLeadFns(r.i);
      return (r.i.fnState.hired.length > 0 || frac.length > 0) && !r.i.fnState.hired.includes(notYet) && !r.i.fnState.hiring.includes(notYet) && !frac.includes(notYet);
    });
  return out;
}

/** As it was (RN_CONN_FAST=off), in one go. */
export function searchWhole(all: Row[], x: ListAsk): ListFound {
  const filtered = applyFilters(all, x.f, x.tab, x.q, x.me);
  let rows = filtered.rows;
  for (const t of moreTests(x)) rows = rows.filter(t);
  rows = sortRows(rows, x.sort, false, x.q, { hire: x.hire });
  // "No Sales yet": a company whose website shows a full-time leader of that function has no opening there, so it comes after the ones with nobody on file.
  if (x.notYet) rows = [...rows.filter((r) => !fullTimeLead(r.i, x.notYet)), ...rows.filter((r) => !!fullTimeLead(r.i, x.notYet))];
  // A revenue range as asked: revenue is on file only as bands, so a band inside the range is a match and one that only
  // overlaps it is a possible match. Matches first, each company labelled, and the counts said plainly (never one false exact count).
  rows = revenueFirst(rows, x.f);
  let matchN = 0;
  let possibleN = 0;
  if (revenueRangeOf(x.f))
    for (const r of rows) {
      const fit = revenueFitOf(x.f, r.i.c);
      if (fit === "match") matchN++;
      else if (fit === "possible") possibleN++;
    }
  return { total: rows.length, page: rows.slice(x.offset, x.offset + x.limit), matchN, possibleN, revenueBlank: saysBlank(x) ? filtered.facets.revenueBlank : 0 };
}

/** The same answer in steps. */
export function* searchSteps(all: Row[], x: ListAsk): Steps<ListFound> {
  const { rows } = yield* filterSteps(all, x.f, x.tab, x.q, x.me, true);
  let revenueBlank = 0;
  // The rows every other filter lets through, and of them the ones with no revenue on file.
  if (saysBlank(x)) yield* each((yield* filterSteps(all, { ...x.f, revenue: [] }, x.tab, x.q, x.me, true)).rows, (r) => void (shown(r.i.c.cells.revenue) || revenueBlank++));
  // The list in the order it is read: revenue matches first, then possible ones; inside each, companies with a full-time
  // leader of the function asked about (no_function_yet) last. Every group keeps the order of the one before it.
  const tests = moreTests(x);
  const range = !!revenueRangeOf(x.f);
  const groups: Row[][] = [[], [], [], [], [], []];
  yield* each(rows, (r) => {
    for (const t of tests) if (!t(r)) return;
    const fit = range ? revenueFitOf(x.f, r.i.c) : "match";
    groups[(fit === "match" ? 0 : fit === "possible" ? 2 : 4) + (x.notYet && fullTimeLead(r.i, x.notYet) ? 1 : 0)].push(r);
  });
  const total = groups.reduce((n, g) => n + g.length, 0);
  const page: Row[] = [];
  let skip = x.offset;
  for (const g of groups) {
    const want = x.limit - page.length;
    if (want <= 0) break;
    if (skip >= g.length) {
      skip -= g.length;
      continue;
    }
    for (const r of (yield* sortRowsFirst(g, skip + want, x.sort, false, x.q, { hire: x.hire })).slice(skip)) page.push(r);
    skip = 0;
  }
  return { total, page, matchN: range ? groups[0].length + groups[1].length : 0, possibleN: range ? groups[2].length + groups[3].length : 0, revenueBlank };
}
