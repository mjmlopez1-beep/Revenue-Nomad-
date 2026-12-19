/**
 * Hiring now (HiringNow.dc.html, Signals / Hiring now in the new look), as pure data so
 * scripts/test-hiring.mts reads it with no browser: which open roles each view lists, what each
 * column says for a role, the fit and its why, the way in, the status (New, Seen, Pitched), the
 * sorts, the words under each heading, and the "role posted" list alert (F5) the page saves.
 *
 * Every word here comes from what Merlin holds and the member can see. A locked company is
 * described by its free facts and its id, never named. A rate shows only when the posting gave one
 * ("No rate posted" otherwise), and while it is locked it reads "On file", never a guess.
 *
 *   Views     mine (the member's function, the default when they have one), all (every function),
 *             pitched (roles at companies the member wrote to), closed (roles that came down in
 *             the last 30 days, the bottom tab).
 *   Fit       0 Not your function, 1 Possible, 2 Good, 3 Strong: the role's function against the
 *             member's, then the company against their ideal client (model.ts icpParts), with one
 *             short why. Words only, no score.
 *   Way in    the member's own ways in (Warm paths, lib/paths) when they are on, else what the
 *             company's seats say: a seat the member held there, or a fellow fractional who held
 *             one (free to name once the company is open), else "No path yet".
 *   Status    Pitched (the member wrote to the company: their pipeline at Sent or later), New
 *             (first seen since their last visit, and not opened here yet), else Seen.
 */
import { fitCount, fitFor, fitSentence } from "../ui3/model";
import { evidenceLine } from "@/lib/billing/rules";
import { roleAgoWords, roleDateWords } from "@/lib/roleDates";
import { closestOf } from "../workbench/closest";
import type { EngagementRec, Me, SavedViewRec } from "@/lib/tableTypes";
import { wayBandOf } from "@/lib/paths/rank";
import type { ColumnDef, Fill } from "../workbench/columns";
import {
  absolutePlace, criteriaOf, dayOf, icpMatch, isOpenRole, namedFn, newThisWeek, openSince, shown, sortRows, withIcpSpelled,
  type CoInfo, type Filters, type HireCounts, type Row, type SortKey,
} from "../model";
import { withCommas } from "@/lib/withCommas";
import { TRIAL_OPENS_SAY } from "@/lib/priceWords";
import { COMPANY_PRICE } from "@/lib/tableFields";
import { IN_PIPELINE } from "../ui3/coActs";

export type HireView = "mine" | "all" | "pitched" | "closed";
export type HireChip = "fresh" | "rate" | "path" | "icp";
export type HireSort = "newest" | "best" | "fn" | "employees" | "revenue" | "hq";

const DAY = 86_400_000;
const pct = (n: number, of: number) => (of ? Math.round((100 * n) / of) : 0);

/** The open role a row stands for (Hiring now lists seat rows). */
export const roleOf = (r: Row): EngagementRec => r.e!;
export const fnOf = (e: EngagementRec) => shown(e.cells.function);

/* ---------- which roles ---------- */

/** Roles that came down in the last `days` days, newest first: the "Closed in the last 30 days" tab. */
export function closedLately(rows: readonly Row[], now = Date.now(), days = 30): Row[] {
  const cut = now - days * DAY;
  return rows
    .filter((r) => {
      const e = r.e;
      if (!e || !e.closed || !e.opened) return false;
      const t = Date.parse(e.closedAt ?? `${e.closed}T00:00:00Z`);
      return Number.isFinite(t) && t >= cut;
    })
    .sort((a, b) => (b.e!.closedAt ?? b.e!.closed ?? "").localeCompare(a.e!.closedAt ?? a.e!.closed ?? ""));
}

/** The view's rows from the open roles in play (the filters applied): the member's function, every function, or the ones they pitched. */
export function inView(rows: readonly Row[], view: HireView, myFn: string | null, pitched: (r: Row) => boolean): Row[] {
  if (view === "mine" && myFn) return rows.filter((r) => r.e && fnOf(r.e) === myFn);
  if (view === "pitched") return rows.filter(pitched);
  return [...rows];
}

/* ---------- the columns' words ---------- */

/** When the role was listed, the way the row says it: "Nov 22", "Today", and whether it is new this week (the dot). */
export function listedOf(e: EngagementRec, now = Date.now()): { day: string; ago: string; fresh: boolean; words: string } {
  const fmt = (iso: string) => dayOf(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  if (e.closed) return { day: `Closed ${fmt(e.closed)}`, ago: e.opened ? `Listed from ${fmt(e.opened)}` : "", fresh: false, words: `Closed ${fmt(e.closed)}` };
  const since = openSince(e);
  if (!since) return { day: "Not dated", ago: "", fresh: false, words: "Not dated" };
  // "Posted 3 days ago" only from the posting's own day; a board that gave none reads "Seen by Merlin 3 days ago".
  const rel = roleAgoWords(e.posted, e.opened, now) ?? "";
  const ago = e.unseen ? "May be closed" : rel;
  return { day: fmt(since), ago, fresh: newThisWeek(e, now), words: roleDateWords(e.posted, e.opened, fmt) ?? fmt(since) };
}

/**
 * The posted rate, as the row may show it:
 *   none   the posting gave no rate ("No rate posted"), never a guess;
 *   with   on file, and it opens with the company (the company is locked);
 *   buy    on file, the company is open: the posting, its rate and hours are one purchase;
 *   pro    on file, but rates are on Pro (Free while billing is live): "Rates are on Pro", never a blank;
 *   value  the member sees it.
 */
export type RateState = "none" | "with" | "buy" | "pro" | "value";
export function rateOf(r: Row): RateState {
  const c = r.e?.cells.rate;
  if (!c || c.s === "empty") return "none";
  // A value the member reported reads as the table draws it (engCell), never as a lock.
  if (c.s !== "locked") return "value";
  if (c.pro) return "pro";
  return r.i.c.hidden ? "with" : "buy";
}
/** The posted hours: "Not posted", "On file" (locked), or the hours a week. */
export function hoursOf(r: Row): { text: string; sub: string; known: boolean } {
  const c = r.e?.cells.hours;
  if (!c || c.s === "empty") return { text: "Not posted", sub: "", known: false };
  if (c.s !== "value") return { text: "On file", sub: r.i.c.hidden ? "With the company" : "With the posting", known: true };
  return { text: c.v.replace(/\s*(hours?|hrs?)\s*(a|per|\/)?\s*(week|wk)?\s*$/i, ""), sub: "a week", known: true };
}

/** The company's past fractional hires, free: "2 hires: Sales, RevOps", "None on file". */
export function pastHires(i: CoInfo): string {
  const f = i.c.friendly;
  if (!f.fractional) return "None on file";
  const fns = f.functions.slice(0, 3);
  return `${f.fractional} ${f.fractional === 1 ? "hire" : "hires"}${fns.length ? `: ${fns.join(", ")}` : ""}`;
}
/** Size and HQ, both free: ["51–200 people", "Texas"]. */
export function sizeHq(i: CoInfo): { size: string; hq: string } {
  const emp = shown(i.c.cells.employees);
  return { size: emp ? `${emp} people` : "Size not on file", hq: shown(i.c.cells.hq) ?? "HQ not on file" };
}

/* ---------- fit to the member ---------- */

export const FIT_LABEL = ["Not your function", "Possible", "Good", "Strong"] as const;
export interface Fit {
  tier: 0 | 1 | 2 | 3;
  /** The one fit's count ("3 of 9 match", app/post/ui3/model.ts fitCount), or "Not your function". */
  label: string;
  why: string;
  /** The one fit's order (fitFor), for sorting by fit. -1 for a role in another function. */
  order: number;
}

/**
 * How a role fits the member: another function is "Not your function" (refer it to a peer); then the company against
 * their ideal client, the one fit every page shows (app/post/ui3/model.ts fitFor: criteria matched out of every one the
 * ideal client names), its band as the tier (Strong 3, Good 2, else 1). Without an ideal client, their function is Good.
 */
export function fitOf(r: Row, me: Pick<Me, "function" | "icp" | "clients">): Fit {
  const e = r.e;
  const mine = namedFn(me.function);
  const fn = e ? fnOf(e) : null;
  if (mine && fn && fn !== mine) return { tier: 0, label: FIT_LABEL[0], why: `${fn}, not ${mine}`, order: -1e9 };
  const f = fitFor(r.i, me);
  if (!f.asked) return { tier: fn && mine && fn === mine ? 2 : 1, label: fitCount(f), why: fn && mine && fn === mine ? `${fn}, your function` : "Set your ideal client to see the fit", order: f.order };
  const tier: Fit["tier"] = f.client ? 1 : f.band === "Strong opportunity" ? 3 : f.band === "Good opportunity" ? 2 : 1;
  const on = f.traits.filter((t) => t.on).map((t) => t.value).filter(Boolean);
  const off = f.traits.find((t) => !t.on && !t.unknown);
  const unknown = f.traits.filter((t) => t.unknown).map((t) => t.label.toLowerCase());
  const why = f.client
    ? f.client.words
    : off && tier === 1
      ? `${off.value}, outside your ${off.label.toLowerCase()}`
      : on.length
        ? on.slice(0, 2).join(", ") + (unknown.length ? `. Not on file: ${unknown.join(", ")}` : "")
        : unknown.length
          ? `Not on file: ${unknown.join(", ")}`
          : fitSentence(f);
  return { tier, label: fitCount(f), why, order: f.order };
}

/* ---------- the way in ---------- */

/** The member's ways in by company (Warm paths, GET /api/paths?map=1), when they are on. */
export type WayMap = ReadonlyMap<string, { via: string | null; best: number | null; locked: boolean; /** A warm path there by Warm Paths' own count (WarmView.warmAt), with no drawn route in this answer. */ warm?: true }>;

/**
 * The ways in Hiring now reads: the map's routes (GET ?map=1, its best companies only), and every other company with a
 * warm path by Warm Paths' own count (WarmView.warmAt), so a role's mark agrees with Warm Paths and Home.
 */
export function waysWith(rows: readonly { id: string; via: string | null; best: number | null; locked: boolean }[] | null, warmAt: readonly string[] | null | undefined): WayMap | null {
  if (!rows && !warmAt) return null;
  const m = new Map<string, { via: string | null; best: number | null; locked: boolean; warm?: true }>((rows ?? []).map((r) => [r.id, { via: r.via, best: r.best, locked: r.locked }]));
  for (const id of warmAt ?? []) {
    const had = m.get(id);
    if (!had) m.set(id, { via: null, best: null, locked: false, warm: true });
    else if (!had.via) m.set(id, { ...had, warm: true });
  }
  return m;
}
export interface WayIn {
  text: string;
  sub: string;
  has: boolean;
}

/**
 * The way in a row shows. Warm paths' best route when the member has one ("Through Casey Morgan,
 * then Rita Vance", with how warm it is in words: Warm intro, Good path or Long shot, never a percentage). Otherwise what the seats say: a seat the member
 * held there, or a fellow fractional who held one (named once the company is open, free), else
 * "No path yet". `first`: a first visit, when the next step is bringing in who you know.
 */
export function wayOf(r: Row, ways: WayMap | null, first = false): WayIn {
  const i = r.i;
  const w = ways?.get(i.c.id);
  if (w?.via && !i.c.hidden) return { text: w.via, sub: w.best != null ? wayBandOf(w.best) : "From Warm paths", has: true };
  if (i.engs.some((e) => e.yours)) return { text: "You held a seat here", sub: "Your own way in", has: true };
  if (w?.warm && !i.c.hidden) return { text: "Through someone you know", sub: "Warm path: see it in Warm Paths", has: true };
  const held = i.engs.filter((e) => !isOpenRole(e) && !e.yours && (e.cells.operator?.s === "value" || e.cells.operator?.s === "locked"));
  if (held.length) {
    if (i.c.hidden) return { text: "Through a fractional", sub: "Name shows when open", has: true };
    const named = held.find((e) => e.cells.operator?.s === "value");
    if (named && named.cells.operator?.s === "value") return { text: `Through ${named.cells.operator.v}`, sub: "Held a seat here", has: true };
    return { text: "Through a fractional", sub: "1 credit shows who held the seat", has: true };
  }
  if (w && w.best != null) return { text: "Through someone you know", sub: i.c.hidden ? "Name shows when open" : wayBandOf(w.best), has: true };
  return { text: "No path yet", sub: first ? "Connect your network" : "Find one in Warm paths", has: false };
}

/* ---------- status ---------- */

/** The member's pipeline as status reads it: each company's stage and when they wrote (Sent or later). */
export type PipeMap = ReadonlyMap<string, { stage: string; sent: string | null }>;
export interface StatusCtx {
  /** The member's previous visit (ISO), or null on a first visit. */
  since: string | null;
  /** Roles opened on this page (the member's own browser). */
  seen: ReadonlySet<string>;
  pipe: PipeMap;
  /** Leads the member passed here this visit: role id to the fractional's first name. */
  passed?: ReadonlyMap<string, string>;
}
export interface Status {
  k: "new" | "seen" | "pitched";
  /** "New to you": not opened since the member's last visit, which is not the same as listed this week ("new this week"). */
  label: "New to you" | "Seen" | "Pitched";
  sub: string;
}
const WROTE = new Set(["sent", "replied", "meeting", "proposal", "won"]);
export const pitchedAt = (r: Row, pipe: PipeMap) => {
  const p = pipe.get(r.i.c.id);
  return p && WROTE.has(p.stage) ? p : null;
};
export function statusOf(r: Row, x: StatusCtx): Status {
  const e = r.e!;
  const p = x.pipe.get(r.i.c.id);
  const passed = x.passed?.get(e.id);
  if (p && WROTE.has(p.stage)) return { k: "pitched", label: "Pitched", sub: passed ? `Referred to ${passed}` : p.sent ? dayOf(p.sent).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "" };
  const sub = passed ? `Referred to ${passed}` : p ? IN_PIPELINE : "";
  const firstSeen = e.openedAt ?? (e.opened ? `${e.opened}T00:00:00Z` : null);
  const fresh = !x.seen.has(e.id) && (!x.since || (!!firstSeen && firstSeen > x.since));
  return fresh ? { k: "new", label: "New to you", sub } : { k: "seen", label: "Seen", sub };
}

/* ---------- the chips and the sorts ---------- */

export const CHIP_LABEL: Record<HireChip, string> = { fresh: "New this week", rate: "Rate posted", path: "I have a way in", icp: "My ideal client" };
export function chipTest(chip: HireChip, r: Row, x: { ways: WayMap | null; me: Pick<Me, "function" | "icp">; now?: number }): boolean {
  const e = r.e!;
  if (chip === "fresh") return newThisWeek(e, x.now);
  if (chip === "rate") return rateOf(r) !== "none";
  if (chip === "path") return wayOf(r, x.ways).has;
  return icpMatch(x.me.icp, r.i.c) === "match";
}

/** A view's rows with the quick filters on: the view's own list first (inView, or the closed roles), then every chosen chip. */
export function chipRows(base: readonly Row[], chips: Iterable<HireChip>, x: Parameters<typeof chipTest>[2]): Row[] {
  const ks = [...chips];
  return ks.length ? base.filter((r) => ks.every((k) => chipTest(k, r, x))) : [...base];
}

/**
 * What each view's tab counts: the view's own list before any quick filter, the same whichever tab is open
 * (QA audit FUNC-6: "Sales for me" read 17 on its own tab and 0 from the next one).
 */
export function viewCounts(hc: Pick<HireCounts, "all" | "mine" | "lifted" | "everyone">, x: { fitOnly: boolean; pitched: number; closed: number }): Record<HireView, number> {
  return { mine: hc.lifted && !x.fitOnly ? hc.everyone.mine.length : hc.mine.length, all: hc.all.length, pitched: x.pitched, closed: x.closed };
}

/** A tab's count while a quick filter is on: "3 of 17", so the tab's own number never changes without saying why. */
export const partOf = (shown: number, own: number) => `${shown.toLocaleString("en-US")} of ${own.toLocaleString("en-US")}`;

export const HIRE_SORTS: { key: HireSort; label: string }[] = [
  { key: "newest", label: "Newest first" },
  { key: "best", label: "Best fit first" },
  { key: "fn", label: "Function, A to Z" },
  { key: "employees", label: "Most people first" },
  { key: "revenue", label: "Highest revenue first" },
  { key: "hq", label: "HQ, A to Z" },
];
/** A table sort the page reads as its own (an address or a saved view), else Newest first. */
export const hireSortOf = (s: SortKey | null | undefined): HireSort => (HIRE_SORTS.some((x) => x.key === s) ? (s as HireSort) : "newest");

/** Newest by the day listed (posted, else first seen); Best fit by the fit, then Merlin's best fit; the rest as the table sorts them. */
export function sortRoles(rows: readonly Row[], sort: HireSort, me: Pick<Me, "function" | "icp" | "clients">): Row[] {
  const when = (r: Row) => (r.e?.closed ? r.e.closedAt ?? r.e.closed : openSince(r.e!) ?? "");
  const byKey = (a: Row, b: Row) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  if (sort === "newest") return [...rows].sort((a, b) => when(b).localeCompare(when(a)) || byKey(a, b));
  if (sort === "best") {
    // Best fit first, by the one fit's order (fitFor), never a coarser tier.
    const tier = new Map(rows.map((r) => [r.key, fitOf(r, me).order]));
    const ranked = sortRows([...rows], "best", false, "", { me });
    const at = new Map(ranked.map((r, n) => [r.key, n]));
    return [...rows].sort((a, b) => tier.get(b.key)! - tier.get(a.key)! || at.get(a.key)! - at.get(b.key)!);
  }
  return sortRows([...rows], sort, false, "", { me });
}

/* ---------- the columns ---------- */

/** What the columns read about a row besides the row itself. */
export interface ColCtx {
  me: Pick<Me, "function" | "icp">;
  ways: WayMap | null;
  status: StatusCtx;
  first: boolean;
  now?: number;
}

const col = (id: string, label: string, width: string, words: (rows: readonly Row[]) => string, extra: Partial<ColumnDef> = {}): ColumnDef => ({
  id,
  type: "engagements",
  label,
  cost: "free",
  word: "",
  fill: (): Fill => "value",
  words,
  width,
  ...extra,
});

/**
 * Hiring now's columns, in the mockup's order. The nine it shows before the member adds one, then
 * three more: Closest evidence (Evidence Bank, a Close feature: the member's case most like each company, workbench/closest.ts),
 * Size and HQ, and Past fractional hires (both free). Each heading's line says how much of the
 * column is in the rows in view, in the column's own words.
 */
export function hiringColumns(x: ColCtx): ColumnDef[] {
  const count = (rows: readonly Row[], test: (r: Row) => boolean) => rows.filter(test).length;
  return [
    col("role", "Role", "minmax(160px, 1.4fr)", (rows) => `${rows.length} ${rows.length === 1 ? "role" : "roles"}`, { def: true, fixed: true }),
    col("fn", "Function", "minmax(92px, 0.6fr)", (rows) => {
      const n = new Set(rows.map((r) => fnOf(r.e!) ?? "")).size;
      return `${n} ${n === 1 ? "function" : "functions"}`;
    }, { def: true, sort: "fn" }),
    col("company", "Company", "minmax(180px, 1.3fr)", (rows) => `${pct(count(rows, (r) => !r.i.c.hidden), rows.length)}% open`, { def: true, fixed: true, cost: COMPANY_PRICE, tip: `Its name, website and the postings of its open roles open with the company. On Pro, everything is open. Free in your trial, ${TRIAL_OPENS_SAY}.` }),
    col("listed", "Posted or first seen", "minmax(112px, 0.6fr)", (rows) => `${count(rows, (r) => newThisWeek(r.e!, x.now))} this week`, { def: true }),
    col("rate", "Rate", "minmax(110px, 0.7fr)", (rows) => `${pct(count(rows, (r) => rateOf(r) !== "none"), rows.length)}% posted a rate`, { def: true, blank: (r) => rateOf(r) === "none", cost: 1, needs: "Comes with the posting", tip: "The rate the posting gave. No rate posted when it gave none." }),
    col("hours", "Hours", "minmax(70px, 0.5fr)", (rows) => `${pct(count(rows, (r) => hoursOf(r).known), rows.length)}% posted`, { def: true, num: true, blank: (r) => !hoursOf(r).known }),
    col("fit", "Fit to you", "minmax(124px, 0.8fr)", (rows) => `${pct(count(rows, (r) => fitOf(r, x.me).tier >= 2), rows.length)}% strong or good`, { def: true, sort: "best" }),
    col("way", "Your warm path", "minmax(150px, 1.1fr)", (rows) => `${pct(count(rows, (r) => wayOf(r, x.ways, x.first).has), rows.length)}% have a path`, { def: true }),
    col("status", "Status", "minmax(88px, 0.6fr)", (rows) => `${count(rows, (r) => statusOf(r, x.status).k === "new")} new to you`, { def: true }),
    col("evidence", "Closest evidence", "minmax(170px, 1fr)", (rows) => `${pct(count(rows, (r) => !!closestOf(r.i.c.id)), rows.length)}% matched`, { plan: "close", tip: `Your closest case study for this role. ${evidenceLine()}` }),
    col("sizeHq", "Size and HQ", "minmax(150px, 0.9fr)", (rows) => `${pct(count(rows, (r) => !!shown(r.i.c.cells.employees)), rows.length)}% on file`, { sort: "employees" }),
    col("past", "Past fractional hires", "minmax(140px, 0.8fr)", (rows) => `${pct(count(rows, (r) => r.i.c.friendly.fractional > 0), rows.length)}% hired before`),
  ];
}
export const HIRING_DEFAULT_COLS = ["role", "fn", "company", "listed", "rate", "hours", "fit", "way", "status"];
export const HIRING_EXTRA_COLS = ["evidence", "sizeHq", "past"] as const;

/* ---------- the "role posted" alert (F5) ---------- */

/** What the alert waits for: "a Sales role is posted", "any role is posted", "a role like these is posted". */
export function alertWhat(view: HireView, myFn: string | null, f: Pick<Filters, "fn">): string {
  const fns = f.fn.length ? f.fn : view === "mine" && myFn ? [myFn] : [];
  if (fns.length === 1) return `a ${fns[0]} role is posted`;
  if (fns.length > 1) return `a ${fns.slice(0, -1).join(", ")} or ${fns[fns.length - 1]} role is posted`;
  return "any role is posted";
}
export const alertTitle = (view: HireView, myFn: string | null, f: Pick<Filters, "fn">) => `Tell me when ${alertWhat(view, myFn, f)}`;
/** The list's name before the member types one: "Sales roles for me", "All open roles". */
export function alertName(view: HireView, myFn: string | null, f: Pick<Filters, "fn" | "industry">): string {
  const fns = f.fn.length ? f.fn : view === "mine" && myFn ? [myFn] : [];
  const ind = f.industry.length === 1 ? ` in ${f.industry[0]}` : "";
  if (view === "mine" && myFn && !f.fn.length) return `${myFn} roles for me${ind}`;
  if (fns.length) return `${fns.join(" or ")} roles${ind}`;
  return ind ? `Open roles${ind}` : "All open roles";
}
/** What the saved list keeps, as chips: "Function: Sales", "Industry: SaaS", "Your ideal client". */
export function alertKeeps(view: HireView, myFn: string | null, f: Filters): string[] {
  const fns = f.fn.length ? f.fn : view === "mine" && myFn ? [myFn] : [];
  return [
    fns.length ? `Function: ${fns.join(", ")}` : "Every function",
    ...(f.industry.length ? [`Industry: ${f.industry.join(", ")}`] : []),
    ...(f.employees.length ? [`People: ${f.employees.join(", ")}`] : []),
    ...(f.revenue.length ? [`Revenue: ${f.revenue.join(", ")}`] : []),
    ...(f.hq.length ? [`HQ: ${f.hq.join(", ")}`] : []),
    ...(f.country.length ? [`Country: ${f.country.join(", ")}`] : []),
    ...(f.icp ? ["Your ideal client"] : []),
  ];
}

/** Where the saved list opens: the table's Hiring now, with every function when that view is on. */
export function hirePlace(view: HireView, f: Filters, sort: HireSort | null): string {
  return absolutePlace({ t: "engagements", v: "hiring", s: sort && sort !== "hq" ? sort : null, f, q: "", all: view === "all" });
}

/** The save action's body for a list of roles with its alert (the weekly email, and Slack when roles open). */
export function alertSaveBody(x: { view: HireView; myFn: string | null; f: Filters; icp: Me["icp"]; sort: HireSort | null; name: string; slack: boolean }) {
  return {
    type: "savedView" as const,
    op: "save" as const,
    name: x.name,
    email: true,
    place: hirePlace(x.view, x.f, x.sort),
    criteria: criteriaOf(withIcpSpelled(x.f, x.icp), x.view === "mine" ? x.myFn : null),
    list: { kind: "roles" as const, alert: { on: true, email: true, slack: x.slack } },
  };
}

/** The member's other saved lists of roles (a Hiring now place, or kind roles), for "Alerts on your other saved views". */
export function roleLists(views: readonly SavedViewRec[], here: string | null): SavedViewRec[] {
  return views.filter((v) => v.place !== here && (v.kind === "roles" || (!!v.place && new URLSearchParams(v.place).get("v") === "hiring")));
}

/* ---------- the line under the table ---------- */

/**
 * What a count of roles counts, said with it, so two counts on screen never look alike when they
 * count different things: "10 open Sales roles, none in your ideal client", "3 open roles in your
 * ideal client", "13 open roles", "2 roles you pitched", "4 roles closed in the last 30 days".
 * The numbers come from model.ts hireCounts.
 */
export function rolesWords(n: number, x: { view: HireView; myFn: string | null; icpOn: boolean; lifted: boolean }): string {
  const num = n.toLocaleString("en-US");
  const roles = n === 1 ? "role" : "roles";
  if (x.view === "closed") return `${num} ${roles} closed in the last 30 days`;
  if (x.view === "pitched") return `${num} ${roles} you pitched`;
  const fn = x.view === "mine" && x.myFn ? `${x.myFn} ` : "";
  if (x.view === "mine" && x.lifted) return `${num} open ${fn}${roles}, none in your ideal client`;
  return `${num} open ${fn}${roles}${x.icpOn ? " in your ideal client" : ""}`;
}

/** What the default view lists and counts (the sidebar's Hiring now count is the same): the member's function, lifted when none of it fits. */
export const listedCount = (h: Pick<HireCounts, "fn" | "all" | "listedMine">) => (h.fn ? h.listedMine.length : h.all.length);

/**
 * The empty list's one line (messaging audit R2): said once, with the reason. A filter that leaves nothing says the
 * filter and how many it hides ("Clear filters" sits beside it); the foot then says nothing more.
 */
export function emptyWords(x: { view: HireView; myFn: string | null; filtered: boolean; all: number }): string {
  const all = x.all.toLocaleString("en-US");
  if (x.view === "closed")
    return x.filtered ? (x.all > 0 ? `None of the ${all} ${x.all === 1 ? "role" : "roles"} that closed in the last 30 days ${x.all === 1 ? "matches" : "match"} these filters.` : "No role closed in the last 30 days with these filters.") : "No role closed in the last 30 days.";
  if (x.view === "pitched") return x.filtered && x.all > 0 ? `None of the ${all} ${x.all === 1 ? "role" : "roles"} you pitched ${x.all === 1 ? "matches" : "match"} these filters.` : "Nothing pitched yet.";
  const fn = x.myFn && x.view === "mine" ? `${x.myFn} ` : "";
  if (x.filtered) return x.all > 0 ? `No open ${fn}roles match these filters. Clear them to see all ${x.all.toLocaleString("en-US")}.` : `No open ${fn}roles match these filters.`;
  return `No open ${fn}roles right now.`;
}

/**
 * The scan's part of the status line: when Merlin last read the job boards. "The first scan runs this week" only while
 * no role is on file at all: never beside roles already listed.
 */
export function scanLine(scan: { lastOkAt?: string | null; lastRunAt?: string | null } | null, roles: number, fmt: (iso: string) => string = (x) => x.slice(0, 10)): string | null {
  if (scan?.lastOkAt) return `last scan ${fmt(scan.lastOkAt)}`;
  if (scan?.lastRunAt) return "the last scan could not read the job boards";
  return roles > 0 ? null : "the first scan runs this week";
}

/**
 * `wide`: no ideal client, filter or search is on, so the open roles in every function are every open role on Merlin:
 * then no number that adds up to it is said (owner decision 2026-12-13, lib/countRules.ts scopedCount).
 */
export function footWords(x: { view: HireView; shown: number; total: number; mine: number; myFn: string | null; filtered: boolean; pitched: number; icpOn?: boolean; wide?: boolean }): { text: string; go: { label: string; to: HireView | "clear" } | null } {
  // The empty list says it (emptyWords, with Clear filters): the foot doesn't say it twice.
  if (!x.shown && x.filtered) return { text: "", go: null };
  if (x.view === "pitched")
    return { text: x.pitched ? `${x.pitched} ${x.pitched === 1 ? "role" : "roles"} at companies you wrote to. They are in your pipeline too.` : "Nothing pitched yet. Draft a note from a role and mark it sent, and it moves here.", go: { label: "Show all functions", to: "all" } };
  if (x.view === "closed") return { text: "Roles that came down in the last 30 days. A company that just filled a role often needs help around it.", go: { label: "Back to open roles", to: x.myFn ? "mine" : "all" } };
  if (x.view === "mine" && x.myFn) {
    // Nothing open at all here (data audit 2026-12-12: it read "Every open role in your ideal client is in Sales" over none).
    if (!x.total) return { text: x.icpOn ? `No company that fits your ideal client has an open ${x.myFn} role right now.` : `No open ${x.myFn} role on file right now.`, go: null };
    const rest = x.total - x.mine;
    const where = x.icpOn ? " in your ideal client" : "";
    return { text: rest > 0 ? `${x.wide ? "More open roles" : `${rest} more open ${rest === 1 ? "role" : "roles"}`} in other functions${where}. Refer one to a peer who fits and earn 5 credits.` : `Every open role${x.icpOn ? " in your ideal client" : " on file"} is in ${x.myFn}.`, go: rest > 0 ? { label: "Show all functions", to: "all" } : null };
  }
  if (x.wide) return { text: x.myFn ? `Every function is showing. ${withCommas(x.mine)} ${x.mine === 1 ? "role is" : "roles are"} in ${x.myFn}, your function.` : "Every open role on file, in every function.", go: x.myFn ? { label: `Only ${x.myFn}`, to: "mine" } : null };
  return { text: x.myFn ? `Every function is showing. ${x.mine} of these ${withCommas(x.total)} roles are in ${x.myFn}, your function.` : `Every open role on file, ${x.total} in all.`, go: x.myFn ? { label: `Only ${x.myFn}`, to: "mine" } : null };
}

/**
 * Hiring now's "Close to your ideal client" line (data audit 2026-12-12): what the group is and that it is not counted
 * above. "3 open Sales roles at companies one step outside your ideal client: a size next to yours, or a fact not on file yet."
 */
export function closeWords(n: number, fn: string | null): string {
  const roles = `${n.toLocaleString("en-US")} open ${fn ? `${fn} ` : ""}${n === 1 ? "role" : "roles"}`;
  return `${roles} at companies one step outside your ideal client: a size next to yours, or a fact not on file yet. Not counted above.`;
}
