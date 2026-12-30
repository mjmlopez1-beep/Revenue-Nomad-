/**
 * Hiring now, as pure data both sides read (the page, app/post/hiring/HiringNow.tsx, and the server, lib/hiringNow.ts):
 * which open roles the list holds for a search, the functions picked, a sort and the quick filters, in which order, and
 * the words each row says. The server works the list out on the member's own records and sends 50 rows at a time; the
 * page draws them. scripts/test-hiring.mts checks both.
 *
 *   Which roles  today's open-role rules, unchanged (model.ts applyFilters on the "hiring" tab: an open role at a
 *                direct client or through a named intermediary, never closed, a full-time job or a fractional firm;
 *                lib/table.ts leaves out closed and off-bar roles before it), one row per opening (oneRolePerOpening).
 *   Sorts        the six of before: Fractional first then newest (it was Newest first until Dec 30, 2026), Best fit first, Function A to Z, Most people first, Highest revenue
 *                first, HQ A to Z.
 *   Quick        New this week (newThisWeek), Rate posted (a rate on file, open or not), Warm path (a warm path there
 *                by the count the row shows, lib/hiringNow.ts warmCount).
 *
 * A locked company is described by its free facts ("A fintech company"), never named, with no logo, and its role by its
 * function ("Fractional RevOps role"). Rates on Free read "Rates are on Pro".
 */
import { daysSince } from "@/lib/localDay";
import { roleLevel } from "@/lib/seniority";
import { fitCount, fitFor, fitSentence } from "../ui3/model";
import type { EngagementRec, Me, SavedViewRec } from "@/lib/tableTypes";
import { readRate } from "@/lib/rates";
import { FUNCTIONS } from "@/lib/tableFields";
import { hoursOf } from "@/lib/facts/words";
import { workOfRec, untitledRole, workRank, type RoleWork } from "@/lib/roleWork";
import { EMPTY_FILTERS, absolutePlace, criteriaOf, namedFn, newThisWeek, openSince, shown, sortRows, withIcpSpelled, type Filters, type Row } from "../model";
import { peopleThere } from "@/lib/paths/tieWords";

export type HireSort = "newest" | "best" | "fn" | "employees" | "revenue" | "hq";
export type HireChip = "fresh" | "rate" | "warm";

/** Rows one page carries. */
export const HIRE_PAGE = 50;

export const HIRE_SORTS: { key: HireSort; label: string }[] = [
  { key: "newest", label: "Fractional first, then newest" },
  { key: "best", label: "Best fit first" },
  { key: "fn", label: "Function, A to Z" },
  { key: "employees", label: "Most people first" },
  { key: "revenue", label: "Highest revenue first" },
  { key: "hq", label: "HQ, A to Z" },
];
export const HIRE_CHIPS: { key: HireChip; label: string }[] = [
  { key: "fresh", label: "New this week" },
  { key: "rate", label: "Rate posted" },
  { key: "warm", label: "Warm path" },
];
/** Every function on Merlin, in its order: the function sheet shows a button for each. */
export const HIRE_FUNCTIONS: readonly string[] = FUNCTIONS;

/** What the page asks for: the search, the functions picked, the sort and the quick filters. */
export interface HireAsk {
  q: string;
  fns: string[];
  sort: HireSort;
  chips: HireChip[];
}
export const NO_ASK: HireAsk = { q: "", fns: [], sort: "newest", chips: [] };

/** One ask in a canonical form: functions and quick filters in their own order, the search trimmed. */
export function cleanAsk(x: Partial<{ q: unknown; fns: unknown; sort: unknown; chips: unknown }>): HireAsk {
  const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []).map((s) => String(s).trim());
  const fnSet = new Set(list(x.fns));
  const chipSet = new Set(list(x.chips));
  return {
    q: typeof x.q === "string" ? x.q.replace(/\s+/g, " ").trim().slice(0, 120) : "",
    fns: HIRE_FUNCTIONS.filter((f) => fnSet.has(f)),
    sort: HIRE_SORTS.some((s) => s.key === x.sort) ? (x.sort as HireSort) : "newest",
    chips: HIRE_CHIPS.map((c) => c.key).filter((k) => chipSet.has(k)),
  };
}
/** The ask as one string: the page's cache key, and what an answer says it answers. */
export const askKey = (a: HireAsk) => JSON.stringify([a.q.toLowerCase(), a.fns, a.sort, a.chips]);
/** The ask as an address query (GET /api/hiring). */
export function askQuery(a: HireAsk): URLSearchParams {
  const q = new URLSearchParams();
  if (a.q) q.set("q", a.q);
  if (a.fns.length) q.set("fn", a.fns.join(","));
  if (a.sort !== "newest") q.set("sort", a.sort);
  if (a.chips.length) q.set("quick", a.chips.join(","));
  return q;
}
export const askOf = (sp: URLSearchParams): HireAsk => cleanAsk({ q: sp.get("q") ?? "", fns: sp.get("fn") ?? "", sort: sp.get("sort") ?? "newest", chips: sp.get("quick") ?? "" });

/** The table's filters for an ask: the functions picked, nothing else (the ideal client is off: Hiring now lists every company). */
export const filtersOf = (a: Pick<HireAsk, "fns">): Filters => ({ ...EMPTY_FILTERS, fn: [...a.fns], icp: false });

/* ---------- a row's words ---------- */

/** Fractional, interim, contract or full-time: said on every row (lib/roleWork.ts). */
export const workOf = (e: EngagementRec): RoleWork | null => workOfRec(e);
const under = (e: EngagementRec) => Number(roleLevel(shown(e.cells.role), shown(e.cells.type)) === "support");
export const fnOf = (e: EngagementRec) => shown(e.cells.function);

/**
 * The posted rate as a row may show it:
 *   none   the posting gave no rate ("No rate posted"), never a guess;
 *   with   on file, and it opens with the company (the company is locked for the member);
 *   pro    on file, but rates are on Pro (Free): "Rates are on Pro";
 *   value  the member sees it.
 */
export type RateState = "none" | "with" | "pro" | "value";
export function rateOf(r: Row): RateState {
  const c = r.e?.cells.rate;
  if (!c || c.s === "empty") return "none";
  if (c.s !== "locked") return "value";
  if (c.pro) return "pro";
  return "with";
}

/** "$175 an hour", "$12,000 a month": a rate on file in words, else as it was written. */
export function rateWords(raw: string, pricing?: string | null): string {
  const r = readRate(raw, pricing);
  if (!r) return raw;
  return `$${r.amount.toLocaleString("en-US")} ${r.kind === "hourly" ? "an hour" : "a month"}`;
}
/** "20 hrs a week", or null when the posting gave no hours (or they open with the company). */
export function hoursWords(e: EngagementRec): string | null {
  const c = e.cells.hours;
  if (!c || c.s !== "value") return null;
  // A range the posting gives ("10–20") stays one.
  const r = hoursOf(c.v);
  if (r && r.hi > r.lo) return `${r.lo} to ${r.hi} hrs a week`;
  const n = Number(String(c.v).replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return String(c.v);
  return `${Math.round(n)} ${n === 1 ? "hr" : "hrs"} a week`;
}

/** When the role was posted (or first seen), as the row says it: "Today", "Yesterday", "Dec 18". */
export function postedWords(e: EngagementRec, now = Date.now(), tz?: string): string | null {
  const since = openSince(e);
  if (!since) return null;
  const day = Date.UTC(Number(since.slice(0, 4)), Number(since.slice(5, 7)) - 1, Number(since.slice(8, 10)));
  const days = daysSince(since.slice(0, 10), now, tz) ?? 0;
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const d = new Date(day);
  const md = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return d.getUTCFullYear() === new Date(now).getUTCFullYear() ? md : `${md}, ${d.getUTCFullYear()}`;
}

/** Words for an industry inside a sentence: "fintech", "SaaS", "health care". */
const industryWord = (ind: string) => ind.replace(/[A-Za-z][\w&'-]*/g, (w) => (/[A-Z]/.test(w.slice(1)) ? w : w.toLowerCase()));
/** A locked company, described by its free facts and never named: "A fintech company", "An insurance company", "This company". */
export function lockedName(industry: string | null | undefined): string {
  if (!industry) return "This company";
  const w = industryWord(industry);
  return `${/^[aeiou]/i.test(w) ? "An" : "A"} ${w} company`;
}
/** A role at a locked company, by its function: "Fractional RevOps role". */
export const lockedTitle = (fn: string | null | undefined, work?: RoleWork | null) => untitledRole(fn, work);

/** "3 people to ask", "3 connections there" (some never in touch), "No intro yet" (lib/paths/tieWords.ts). `ask`: of n, who may be asked. */
export const warmWords = (n: number, ask?: number) => (n > 0 ? peopleThere({ n, touch: ask }) : "No intro yet");
/** "412 open roles", "1 open role". */
export const rolesWords = (n: number) => `${n.toLocaleString("en-US")} open ${n === 1 ? "role" : "roles"}`;
/** "Showing 50 of 412". */
export const showingWords = (shown: number, of: number) => `Showing ${shown.toLocaleString("en-US")} of ${of.toLocaleString("en-US")}`;
/** The function button's value: "All", "Legal", "2 picked". */
export const fnPickWords = (fns: readonly string[]) => (!fns.length ? "All" : fns.length === 1 ? fns[0] : `${fns.length} picked`);
/** The empty list's headline: 'No Legal roles match "biotech"', 'No roles match "biotech"', "No Legal roles right now". */
export function emptyWords(a: Pick<HireAsk, "q" | "fns" | "chips">): string {
  const fn = a.fns.length === 1 ? `${a.fns[0]} roles` : "roles";
  if (a.q) return `No ${fn} match \u201c${a.q}\u201d`;
  if (a.chips.length) return `No ${fn} match these filters`;
  return a.fns.length ? `No ${fn} open right now` : "No open roles right now";
}

/* ---------- fit, for Best fit first ---------- */

export interface Fit {
  tier: 0 | 1 | 2 | 3;
  label: string;
  why: string;
  /** The one fit's order (fitFor), for sorting by fit. -1e9 for a role in another function. */
  order: number;
}
type FitMe = Pick<Me, "function" | "icp" | "clients">;

/**
 * How a role fits the member: another function is "Not your function"; then the company against their ideal client (ui3
 * model.ts fitFor), its band as the tier (Strong 3, Good 2, else 1). Without an ideal client, their function is Good.
 */
export function fitOf(r: Row, me: FitMe): Fit {
  const e = r.e;
  const mine = namedFn(me.function);
  const fn = e ? fnOf(e) : null;
  if (mine && fn && fn !== mine) return { tier: 0, label: "Not your function", why: `${fn}, not ${mine}`, order: -1e9 };
  const f = fitFor(r.i, me);
  if (!f.asked) return { tier: fn && mine && fn === mine ? 2 : 1, label: fitCount(f), why: fn && mine && fn === mine ? `${fn}, your function` : "Set your ideal client to see the fit", order: f.order };
  const tier: Fit["tier"] = f.client ? 1 : f.band === "Strong opportunity" ? 3 : f.band === "Good opportunity" ? 2 : 1;
  return { tier, label: fitCount(f), why: f.client ? f.client.words : fitSentence(f), order: f.order };
}

/** Newest by the day listed (posted, else first seen); Best fit by the fit, then Merlin's best fit; the rest as the table sorts them. */
export function sortRoles(rows: readonly Row[], sort: HireSort, me: FitMe): Row[] {
  const when = (r: Row) => (r.e?.closed ? (r.e.closedAt ?? r.e.closed) : (openSince(r.e!) ?? ""));
  const byKey = (a: Row, b: Row) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  // A leader's roles before an account executive's or a specialist's (lib/seniority.ts roleLevel), then fractional, interim and
  // full-time (lib/roleWork.ts), newest first in each.
  if (sort === "newest") return [...rows].sort((a, b) => under(a.e!) - under(b.e!) || workRank(workOf(a.e!)) - workRank(workOf(b.e!)) || when(b).localeCompare(when(a)) || byKey(a, b));
  const ctx = { me: me as Me };
  if (sort === "best") {
    const order = new Map(rows.map((r) => [r.key, fitOf(r, me).order]));
    const ranked = sortRows([...rows], "best", false, "", ctx);
    const at = new Map(ranked.map((r, n) => [r.key, n]));
    return [...rows].sort((a, b) => order.get(b.key)! - order.get(a.key)! || at.get(a.key)! - at.get(b.key)!);
  }
  return sortRows([...rows], sort, false, "", ctx);
}

/** A quick filter's test on one row. `warm`: the row's company's warm path count. */
export function chipTest(chip: HireChip, r: Row, warm: (companyPub: string) => number, now = Date.now()): boolean {
  if (chip === "fresh") return newThisWeek(r.e!, now);
  if (chip === "rate") return rateOf(r) !== "none";
  return warm(r.i.c.id) > 0;
}

/* ---------- what the server sends ---------- */

/** One row as the page draws it: nothing locked is in it. */
export interface HireRow {
  /** The role's public id (the row's key). */
  key: string;
  co: {
    /** The company's public id. */
    id: string;
    /** Its name, or null while it is locked for the member (then `said` describes it). */
    name: string | null;
    said: string;
    /** Its website's domain, for the logo: null while locked. */
    domain: string | null;
    locked: boolean;
    /** Free facts for the drawer's line: "Fintech", "51 to 200 people", "TX". */
    facts: string[];
  };
  title: string;
  fn: string | null;
  /** Fractional, interim, contract or full-time (lib/roleWork.ts). Null when nobody knows. */
  work: RoleWork | null;
  hours: string | null;
  rate: { k: "value"; text: string } | { k: "none" | "with" | "pro" };
  posted: string | null;
  /** The drawer's dates line, the one rule (lib/roleDates): "Posted Dec 18", else "Seen by Merlin Dec 18". */
  dated: string | null;
  fresh: boolean;
  warm: number;
  /** Of `warm`, everyone but a connection never in touch. */
  warmAsk?: number;
  /** The posting's link, when the member sees it. */
  posting: string | null;
  /** No link to show (lib/noLink.ts): the drawer says who to ask, in `ask`. */
  noLink?: true;
  ask?: string;
}

export interface HireAnswer {
  key: string;
  from: number;
  next: number | null;
  /** Roles the list holds with this ask: "Showing 50 of {total}". */
  total: number;
  /** Roles in each function with this search and these quick filters (the function sheet's numbers), and in all. */
  byFn: Record<string, number>;
  all: number;
  /** Every open role with nothing picked, searched or filtered: the page's headline ("412 open roles"). */
  every: number;
  rows: HireRow[];
  /** The member's plan, as the page says it: Free shows the Upgrade card. */
  free: boolean;
  /** Warm paths are on (the Warm path filter and the rows' line read them). */
  paths: boolean;
  version: string;
}

/* ---------- Save as alert (the "role posted" list alert, F5): the functions picked, every function when none ---------- */

/** What the alert waits for: "a Sales role is posted", "a Sales or RevOps role is posted", "any role is posted". */
export function alertWhat(fns: readonly string[]): string {
  if (fns.length === 1) return `a ${fns[0]} role is posted`;
  if (fns.length > 1) return `a ${fns.slice(0, -1).join(", ")} or ${fns[fns.length - 1]} role is posted`;
  return "any role is posted";
}
export const alertTitle = (fns: readonly string[]) => `Tell me when ${alertWhat(fns)}`;
/** The list's name before the member types one: "Sales roles", "All open roles". */
export const alertName = (fns: readonly string[]) => (fns.length ? `${fns.join(" or ")} roles` : "All open roles");
/** What the saved list keeps, as chips. */
export const alertKeeps = (fns: readonly string[]) => [fns.length ? `Function: ${fns.join(", ")}` : "Every function"];
/** Where the saved list opens: Hiring now with these functions (the table's address for it lands on this page). */
export const hirePlace = (a: Pick<HireAsk, "fns" | "sort">) =>
  absolutePlace({ t: "engagements", v: "hiring", s: a.sort !== "newest" && a.sort !== "hq" ? a.sort : null, f: filtersOf(a), q: "", all: true });
/** The save action's body: a list of roles with its alert on (the weekly email, and Slack when roles open). */
export function alertSaveBody(x: { ask: Pick<HireAsk, "fns" | "sort">; icp: Me["icp"]; name: string; slack: boolean }) {
  return {
    type: "savedView" as const,
    op: "save" as const,
    name: x.name,
    email: true,
    place: hirePlace(x.ask),
    criteria: criteriaOf(withIcpSpelled(filtersOf(x.ask), x.icp), null),
    list: { kind: "roles" as const, alert: { on: true, email: true, slack: x.slack } },
  };
}
/** The member's other saved lists of roles, for "Alerts on your other saved views". */
export function roleLists(views: readonly SavedViewRec[], here: string | null): SavedViewRec[] {
  return views.filter((v) => v.place !== here && (v.kind === "roles" || (!!v.place && new URLSearchParams(v.place).get("v") === "hiring")));
}
