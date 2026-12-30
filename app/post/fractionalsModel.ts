/**
 * Fractionals, the directory's filters and order, as pure data (app/post/Fractionals.tsx draws them;
 * scripts/test-fractionals.mts checks them with no browser). Every record comes from the server
 * already locked as the member may see it (lib/fractionals.ts): this file only narrows and sorts.
 *
 *  - Tabs: All, On Merlin, Unlocked (the member paid for who they are).
 *  - Filters: Serves your Ideal Fractional Profile (on by default, when the member has one),
 *    Function (Any, Different from yours, Same as yours, or one function), Level, On Merlin, Region.
 *  - The line at the top: "N fractionals work with your kind of company. M are on Merlin."
 */
import { NOT_CHOSEN_SEE, nameForOthers } from "@/lib/memberName";
import { NAME_HIDDEN } from "@/lib/tableFields";
import type { FractionalRec, Pic } from "@/lib/tableTypes";
import { LEVELS, levelRank, shortCountry } from "@/lib/fractionalsCore";
import { CONTACTS_VIEW } from "@/lib/growCore";
import { runSync, STEP_EVERY, type Steps } from "@/lib/stepping";

/**
 * The address the app opened with, read once when the app's code loads (the table rewrites the
 * address before this page's own code arrives): ?ff=diff (Referral partners' old links), ?fr= a
 * record, ?fs= a seat's record, ?welcome=1&m= after Activate your fractional profile. Used once.
 */
const START = typeof window !== "undefined" ? window.location.search : "";
let startUsed = false;
export function startPlace(): { diff: boolean; rec: string | null; seat: string | null; welcome: boolean; m: string | null } {
  const q = new URLSearchParams(startUsed ? "" : START);
  startUsed = true;
  // The new look's one Fractionals page opens at ?p=peers too (its record ?fr=, a seat's ?fs=, the welcome).
  if (q.get("p") !== "fractionals" && q.get("p") !== "partners" && q.get("p") !== "peers") return { diff: false, rec: null, seat: null, welcome: false, m: null };
  return { diff: q.get("ff") === "diff" || q.get("p") === "partners", rec: q.get("fr"), seat: q.get("fs"), welcome: q.get("welcome") === "1", m: q.get("m") };
}

/**
 * The same address for the new look's page (fractionals/FractionalsPage.tsx), read without using it
 * up: the shell can mount that page twice while it settles on its key (?p=partners becomes peers),
 * so the address counts until the page has its records (doneStartPlace), as long as a slow phone takes to load them, and no later.
 */
const START_AT = Date.now();
const START_MS = 180_000;
let startDone = false;
export const doneStartPlace = () => {
  startDone = true;
};
export function startPlaceNow(nowMs = Date.now()): ReturnType<typeof startPlace> {
  if (startDone || nowMs - START_AT > START_MS) return { diff: false, rec: null, seat: null, welcome: false, m: null };
  const was = startUsed;
  startUsed = false;
  const out = startPlace();
  startUsed = true;
  void was;
  return out;
}

/** A seat to open its fractional's record at (a company record's "See their record"): set before opening the page, taken once by it. */
let wantSeat: string | null = null;
export const openFractionalAt = (seatId: string) => {
  wantSeat = seatId;
};
export const takeWantSeat = () => {
  const s = wantSeat;
  wantSeat = null;
  return s;
};

/**
 * A member whose card the new look's Fractionals page should open (a Messages thread's Profile): set
 * before opening the page. Read without using it up, as the shell can mount the page twice while it
 * settles; the page clears it once it has the records, and it counts for 15 seconds at most.
 */
// The app opened on a member's card (?p=peers&who=, Me.arrive): the same, from the address.
const START_WHO = ((q) => (q.get("p") === "peers" ? q.get("who") : null))(new URLSearchParams(START));
// It waits as long as a slow phone takes to load the page: past 15 seconds a new member used to land on the list instead.
let wantMember: { id: string; at: number; ms: number } | null = START_WHO ? { id: START_WHO, at: START_AT, ms: START_MS } : null;
/** That card is a new member's first screen: one button on it goes on to the companies. Once. */
let firstCard = !!START_WHO && new URLSearchParams(START).get("first") === "1";
export const isFirstCard = (memberId: string | null | undefined): boolean => firstCard && !!memberId && memberId === START_WHO;
export const doneFirstCard = () => {
  firstCard = false;
};
export const openFractionalFor = (memberId: string, nowMs = Date.now()) => {
  wantMember = { id: memberId, at: nowMs, ms: 15_000 };
};
export const peekWantMember = (nowMs = Date.now()): string | null => (wantMember && nowMs - wantMember.at < wantMember.ms ? wantMember.id : null);
export const doneWantMember = () => {
  wantMember = null;
};

export type FrTab = "all" | "on" | "unlocked";
export const FR_TABS: { key: FrTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "on", label: "On Merlin" },
  { key: "unlocked", label: "Unlocked" },
];

/** "any", "diff" (different from yours), "same" (same as yours), or one function's name. */
export type FnPick = string;

export interface FrFilters {
  /** Serves your Ideal Fractional Profile. */
  fits: boolean;
  fn: FnPick;
  levels: string[];
  onMerlin: boolean;
  /** Countries, as shortCountry spells them ("US", "UK", "Canada"). */
  regions: string[];
}

export const frDefaults = (hasIcp: boolean, different = false): FrFilters => ({ fits: hasIcp, fn: different ? "diff" : "any", levels: [], onMerlin: false, regions: [] });

/** The functions a record counts for: every function they held seats in, else their lead one. */
const fnsOf = (r: FractionalRec) => (r.fns.length ? r.fns : r.fn ? [r.fn] : []);

export function fnMatches(r: FractionalRec, pick: FnPick, myFn: string | null): boolean {
  if (pick === "any") return true;
  const fns = fnsOf(r);
  if (pick === "diff") return !myFn || (fns.length > 0 && !fns.includes(myFn));
  if (pick === "same") return !!myFn && fns.includes(myFn);
  return fns.includes(pick);
}

const regionsOf = (r: FractionalRec) => (r.clients?.countries ?? []).map(shortCountry);

/** One filter left out (`skip`), for the counts beside its own choices. */
export function passes(r: FractionalRec, f: FrFilters, myFn: string | null, hasIcp: boolean, skip?: keyof FrFilters): boolean {
  if (r.you) return false;
  if (skip !== "fits" && f.fits && hasIcp && !r.fits) return false;
  if (skip !== "fn" && !fnMatches(r, f.fn, myFn)) return false;
  if (skip !== "levels" && f.levels.length && !(r.level && f.levels.includes(r.level))) return false;
  if (skip !== "onMerlin" && f.onMerlin && !r.onMerlin) return false;
  if (skip !== "regions" && f.regions.length && !regionsOf(r).some((x) => f.regions.includes(x))) return false;
  return true;
}

export const inTab = (r: FractionalRec, tab: FrTab) => (tab === "on" ? r.onMerlin : tab === "unlocked" ? !!r.unlocked : true);

/** Best fit for you: fits the profile, on Merlin, current seats, more seats, a higher level, then the name or id (stable). */
export function frOrder(a: FractionalRec, b: FractionalRec): number {
  return (
    Number(b.fits) - Number(a.fits) ||
    Number(b.onMerlin) - Number(a.onMerlin) ||
    Number(b.now > 0) - Number(a.now > 0) ||
    b.now + b.past - (a.now + a.past) ||
    levelRank(a.level as never) - levelRank(b.level as never) ||
    (a.name ?? "~").localeCompare(b.name ?? "~") ||
    a.id.localeCompare(b.id)
  );
}

/** The directory's rows for a tab and filters, in order. */
export function frRows(records: FractionalRec[], tab: FrTab, f: FrFilters, myFn: string | null, hasIcp: boolean): FractionalRec[] {
  return records.filter((r) => inTab(r, tab) && passes(r, f, myFn, hasIcp)).sort(frOrder);
}

/** How many each tab would show with the filters as they are. */
export function tabCounts(records: FractionalRec[], f: FrFilters, myFn: string | null, hasIcp: boolean): Record<FrTab, number> {
  const out: Record<FrTab, number> = { all: 0, on: 0, unlocked: 0 };
  for (const r of records) {
    if (!passes(r, f, myFn, hasIcp)) continue;
    out.all++;
    if (r.onMerlin) out.on++;
    if (r.unlocked) out.unlocked++;
  }
  return out;
}

/** Counts beside each choice of one filter: the other filters on, this one off. */
export function choiceCounts(records: FractionalRec[], f: FrFilters, myFn: string | null, hasIcp: boolean) {
  const fn = new Map<string, number>();
  const level = new Map<string, number>();
  const region = new Map<string, number>();
  let diff = 0;
  let same = 0;
  let fits = 0;
  let onMerlin = 0;
  for (const r of records) {
    if (r.you) continue;
    if (passes(r, f, myFn, hasIcp, "fn")) {
      for (const x of fnsOf(r)) fn.set(x, (fn.get(x) ?? 0) + 1);
      if (fnMatches(r, "diff", myFn)) diff++;
      if (fnMatches(r, "same", myFn)) same++;
    }
    if (passes(r, f, myFn, hasIcp, "levels") && r.level) level.set(r.level, (level.get(r.level) ?? 0) + 1);
    if (passes(r, f, myFn, hasIcp, "regions")) for (const x of new Set(regionsOf(r))) region.set(x, (region.get(x) ?? 0) + 1);
    if (passes(r, f, myFn, hasIcp, "fits") && r.fits) fits++;
    if (passes(r, f, myFn, hasIcp, "onMerlin") && r.onMerlin) onMerlin++;
  }
  const sorted = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    fn: sorted(fn),
    diff,
    same,
    levels: LEVELS.map((l) => [l, level.get(l) ?? 0] as [string, number]),
    regions: sorted(region).slice(0, 8),
    fits,
    onMerlin,
  };
}

/**
 * The line at the top: "142 fractionals work with your kind of company. 23 are on Merlin." Without an
 * Ideal Fractional Profile it counts everyone on file and asks for one.
 */
export function headline(records: FractionalRec[], hasIcp: boolean): string {
  const others = records.filter((r) => !r.you);
  const pool = hasIcp ? others.filter((r) => r.fits) : others;
  const on = pool.filter((r) => r.onMerlin).length;
  const n = pool.length;
  const lead = hasIcp ? `${n.toLocaleString("en-US")} ${n === 1 ? "fractional works" : "fractionals work"} with your kind of company.` : `${n.toLocaleString("en-US")} ${n === 1 ? "fractional is" : "fractionals are"} on file.`;
  return `${lead} ${on.toLocaleString("en-US")} ${on === 1 ? "is" : "are"} on Merlin.`;
}

/**
 * The chip on a record that serves companies in the member's Crystal Ball: "Serves 2 companies in
 * your Crystal Ball" (a current seat at one of them), else "Served 1 company in …". Null at none.
 */
export function ballChip(r: Pick<FractionalRec, "ball">): string | null {
  const b = r.ball;
  if (!b || b.n < 1) return null;
  return `${b.now ? "Serves" : "Served"} ${b.n} ${b.n === 1 ? "company" : "companies"} in your Crystal Ball`;
}

/** "C-level · Finance". */
export const levelLine = (r: Pick<FractionalRec, "level" | "fn">) => [r.level, r.fn && r.fn !== "Other" ? r.fn : null].filter(Boolean).join(" · ");

/** What a record leads with: their title when the member can see it, else "Fractional Sales leader". */
export const leadTitle = (r: Pick<FractionalRec, "title" | "fn">) => (r.title ? fracTitle(r.title) : r.fn && r.fn !== "Other" ? `Fractional ${r.fn} leader` : "Fractional leader");

/**
 * "Fractional" once, at the front: "Chief Clinical Officer (Fractional)" and "CFO, Fractional" read "Fractional Chief Clinical
 * Officer" and "Fractional CFO", the way "Fractional CFO" already reads (owner, Dec 16). A local helper: the seat-title
 * normalizer on the wayin-card branch may replace it.
 */
export function fracTitle(raw: string): string {
  const t = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!t || !/\bfractional\b/i.test(t)) return t;
  const rest = t
    .replace(/[([]\s*fractional\s*[)\]]/gi, " ")
    .replace(/\bfractional\b/gi, " ")
    .replace(/\s+([,)])/g, "$1")
    .replace(/^[\s,;:|/–-]+|[\s,;:|/–-]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return rest ? `Fractional ${rest}` : "Fractional leader";
}

/* =====================================================================================
 * The Fractionals page in the new look (fractionals/FractionalsPage.tsx, Fractionals.dc.html):
 * one page for the directory and Peers. Views over every record: All, Serve the same clients as
 * you, You know, Referred you a company. Chips narrow a view; Ask Merlin sets them from plain words.
 * Every record arrives locked as the member may see it: these only narrow, count and word it.
 * ===================================================================================== */

/** The member's own card: the longest one line about them, and the longest "based in" (lib/table.ts CARD_LINE_MAX, CARD_CITY_MAX). */
export const CARD_LINE_MAX = 120;
export const CARD_CITY_MAX = 60;

export type FxView = "all" | "same" | "know" | "passed";
export const FX_VIEWS: { key: FxView; label: string }[] = [
  { key: "all", label: "All" },
  { key: "same", label: "Work with your kind of company" },
  // Anyone on the list found in the member's own contacts or messages, on Merlin or not (lib/growCore.ts CONTACTS_VIEW).
  // Never "You know": Warm Paths counts the fractionals connected with them, a different group.
  { key: "know", label: CONTACTS_VIEW },
  { key: "passed", label: "Referred you a company" },
];

export type FxChip = "on" | "off" | "diff" | "same" | "clevel" | "open" | "ev" | "unlocked" | "us";
export const FX_CHIPS: { key: FxChip; label: string }[] = [
  { key: "on", label: "On Merlin" },
  { key: "off", label: "Not on Merlin" },
  { key: "diff", label: "Other functions" },
  { key: "same", label: "Your function" },
  { key: "clevel", label: "C-level" },
  { key: "open", label: "Open to leads" },
  { key: "ev", label: "Shows evidence" },
  { key: "unlocked", label: "Unlocked" },
  { key: "us", label: "US" },
];
/** Chips that can't both be on: turning one on turns the other off. */
const EXCLUDES: Partial<Record<FxChip, FxChip>> = { on: "off", off: "on", diff: "same", same: "diff" };

export interface FxFilters {
  chips: FxChip[];
  /** One function ("" any), one level ("" any), one region as shortCountry spells it ("" any), one industry ("" any). */
  fn: string;
  level: string;
  region: string;
  industry: string;
}
export const fxNone = (): FxFilters => ({ chips: [], fn: "", level: "", region: "", industry: "" });
export const fxAny = (f: FxFilters) => f.chips.length > 0 || !!(f.fn || f.level || f.region || f.industry);

/** Flip one chip, keeping its opposite off. */
export function fxFlip(f: FxFilters, k: FxChip): FxFilters {
  const on = f.chips.includes(k);
  const ex = EXCLUDES[k];
  const chips = on ? f.chips.filter((x) => x !== k) : [...f.chips.filter((x) => x !== ex), k];
  return { ...f, chips };
}

/** What only the member holds, keyed by keyOf: who they know (from their own sources) and who referred them a company. */
export interface FxCtx {
  myFn: string | null;
  hasIcp: boolean;
  know: Map<string, { from: string; why: string }>;
  passed: Set<string>;
}
/** A record's key against Peers: a member's public id, else the record's own id. */
export const keyOf = (r: Pick<FractionalRec, "memberId" | "id">) => r.memberId ?? r.id;

export function fxInView(r: FractionalRec, view: FxView, x: FxCtx): boolean {
  if (r.you) return false;
  if (view === "same") return x.hasIcp && r.fits;
  if (view === "know") return x.know.has(keyOf(r));
  if (view === "passed") return x.passed.has(keyOf(r));
  return true;
}

const industriesOf = (r: FractionalRec) => r.clients?.industries ?? [];

function chipOk(r: FractionalRec, k: FxChip, x: FxCtx): boolean {
  switch (k) {
    case "on":
      return r.onMerlin;
    case "off":
      return !r.onMerlin;
    case "diff":
      return fnMatches(r, "diff", x.myFn);
    case "same":
      return fnMatches(r, "same", x.myFn);
    case "clevel":
      return r.level === "C-level";
    case "open":
      return r.leads === "open";
    case "ev":
      return !!r.cases?.length;
    case "unlocked":
      return !!r.unlocked;
    case "us":
      return regionsOf(r).includes("US");
  }
}

/** The filters, one chip left out (`skip`) for its own count. */
export function fxPasses(r: FractionalRec, f: FxFilters, x: FxCtx, skip?: FxChip): boolean {
  for (const k of f.chips) if (k !== skip && !chipOk(r, k, x)) return false;
  if (f.fn && !fnMatches(r, f.fn, x.myFn)) return false;
  if (f.level && r.level !== f.level) return false;
  if (f.region && !regionsOf(r).includes(f.region)) return false;
  if (f.industry && !industriesOf(r).some((i) => i.toLowerCase() === f.industry.toLowerCase())) return false;
  return true;
}

/** Best for you first (frOrder); in You know, members you can write to first. */
export function fxRows(records: FractionalRec[], view: FxView, f: FxFilters, x: FxCtx): FractionalRec[] {
  return records
    .filter((r) => fxInView(r, view, x) && fxPasses(r, f, x))
    .sort(frOrder);
}

/** Each view's count, the filters off (the tabs). */
export function fxViewCounts(records: FractionalRec[], x: FxCtx): Record<FxView, number> {
  const out: Record<FxView, number> = { all: 0, same: 0, know: 0, passed: 0 };
  for (const r of records) for (const v of FX_VIEWS) if (fxInView(r, v.key, x)) out[v.key]++;
  return out;
}

/** Beside each chip: how many in this view it would show, with the other filters as they are. */
export function fxChipCounts(records: FractionalRec[], view: FxView, f: FxFilters, x: FxCtx): Record<FxChip, number> {
  const out = Object.fromEntries(FX_CHIPS.map((c) => [c.key, 0])) as Record<FxChip, number>;
  for (const r of records) {
    if (!fxInView(r, view, x)) continue;
    for (const c of FX_CHIPS) {
      const ex = EXCLUDES[c.key];
      const g: FxFilters = { ...f, chips: f.chips.filter((k) => k !== ex) };
      if (fxPasses(r, g, x, c.key) && chipOk(r, c.key, x)) out[c.key]++;
    }
  }
  return out;
}

/** The choices for the Function, Level, Region and Industry pickers, by count in this view. */
export function fxPickers(records: FractionalRec[], view: FxView, x: FxCtx, every = false) {
  const fn = new Map<string, number>();
  const level = new Map<string, number>();
  const region = new Map<string, number>();
  const industry = new Map<string, number>();
  const add = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const r of records) {
    if (!fxInView(r, view, x)) continue;
    for (const v of fnsOf(r)) add(fn, v);
    if (r.level) add(level, r.level);
    for (const v of new Set(regionsOf(r))) add(region, v);
    for (const v of new Set(industriesOf(r))) add(industry, v);
  }
  const sorted = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { fn: sorted(fn), level: LEVELS.filter((l) => level.has(l)).map((l) => [l, level.get(l)!] as [string, number]), region: sorted(region).slice(0, every ? undefined : 12), industry: sorted(industry).slice(0, every ? undefined : 20) };
}

/** The fill row under the headers: how much of each column the rows in view hold (a hidden value is not filled). */
export function fxFill(rows: FractionalRec[]) {
  const n = rows.length;
  const pct = (fn: (r: FractionalRec) => boolean) => (n ? Math.round((100 * rows.filter(fn).length) / n) : 0);
  return {
    named: pct((r) => !!r.name),
    common: pct((r) => !!r.common),
    industries: pct((r) => industriesOf(r).length > 0),
    ev: pct((r) => !!r.cases?.length),
    open: pct((r) => r.leads === "open"),
  };
}

const COMMON_WHY = { seat: "You both held a seat there", pipeline: "In your pipeline", ball: "In your Crystal Ball" } as const;

/** "Halcyon Freight" / "You both held a seat there", or "1 locked company" when the viewer can't see its name. */
export function commonWords(r: Pick<FractionalRec, "common">): { a: string; b: string } | null {
  const c = r.common;
  if (!c) return null;
  const locked = c.locked ? `${c.locked} locked ${c.locked === 1 ? "company" : "companies"}` : "";
  return { a: [c.names.join(", "), locked].filter(Boolean).join(", "), b: COMMON_WHY[c.why] };
}

/** "Software, EdTech" / "51–200 people". */
export function industryWords(r: Pick<FractionalRec, "clients">): { a: string; b: string } | null {
  const c = r.clients;
  if (!c || !(c.industries.length || c.employees.length)) return null;
  return { a: c.industries.slice(0, 2).join(", ") || "Any industry", b: c.employees.length ? `${c.employees.slice(0, 2).join(", ")} people` : "" };
}

/** The Open to leads cell: Open, Not now, Not yet (not on Merlin), or nothing when unsaid. */
export function leadsWord(r: Pick<FractionalRec, "leads" | "onMerlin" | "you">): "Open" | "Not now" | "Not yet" | "" {
  if (!r.onMerlin) return "Not yet";
  if (r.leads === "open") return "Open";
  if (r.leads === "off") return "Not now";
  return "";
}

/**
 * The first visit's "Three to start with": members on Merlin the member can write to, who serve their
 * kind of client, Peers' own order first (complementary functions, their Crystal Ball), then the
 * directory's best fit.
 */
export function startThree(records: FractionalRec[], peersOrder: string[], x: FxCtx): FractionalRec[] {
  const ok = (r: FractionalRec) => !r.you && r.onMerlin && !!r.memberId && (!x.hasIcp || r.fits);
  const by = new Map(records.filter(ok).map((r) => [keyOf(r), r] as const));
  const out: FractionalRec[] = [];
  for (const k of peersOrder) {
    const r = by.get(k);
    if (r && !out.includes(r)) out.push(r);
    if (out.length === 3) return out;
  }
  for (const r of [...by.values()].sort(frOrder)) {
    if (!out.includes(r)) out.push(r);
    if (out.length === 3) break;
  }
  return out;
}

/** What other members see as the member's name on their card: in full, short until they choose, or hidden. */
export function cardName(me: { name: string; fractionals?: boolean | null; nameHidden?: boolean }): { name: string; state: string } {
  // One rule with the server (lib/memberName.ts nameForOthers): full only when they show in the directory.
  const name = nameForOthers(me.name, me);
  if (me.nameHidden) return { name: NAME_HIDDEN, state: "Out of the directory, and your seats show no name." };
  if (me.fractionals === true) return { name, state: "This is what a member sees, free." };
  if (me.fractionals === false) return { name: `${name}, not listed`, state: "Your card is hidden. People you already talk to can still write." };
  return { name, state: NOT_CHOSEN_SEE };
}

/* ---------- Ask Merlin, by rules (BUILD_PLAN F4): words to a view and chips, the rest said back ---------- */

const FN_WORDS: [RegExp, string][] = [
  [/\b(cfos?|finance|financial|controllers?)\b/, "Finance"],
  [/\b(cmos?|marketing|marketers?|demand gen|growth)\b/, "Marketing"],
  [/\b(cros?|sales|vp sales|sellers?|selling)\b/, "Sales"],
  [/\b(revops|rev ops|revenue operations|sales ops)\b/, "RevOps"],
  [/\b(customer success|cs leaders?|ccos?|retention)\b/, "Customer Success"],
  [/\b(ctos?|technology|engineering|tech)\b/, "Technology"],
  [/\b(coos?|operations)\b/, "Operations"],
  [/\b(cpos?|product)\b/, "Product"],
  [/\b(chros?|hr|talent)\b/, "People"],
];
const SKIP = new Set("a an the who whom whose that and or with for in of to on at by from is are am be been do does did has have had can could would should want wants need needs looking look find finding show me my mine i we our you your their them they there here all any some fractional fractionals leader leaders lead person people persons someone somebody one ones like same kind serves serve serving works work working clients client companies company please".split(" "));

export interface FxAsk {
  view: FxView | null;
  f: FxFilters;
  /** What Merlin set, in words, for the line under the box. */
  said: string[];
  /** Words it didn't know, said back (never guessed). */
  unknown: string[];
  /** What it understood, each with the words it came from. */
  parts: FxPart[];
  /** The words left once the understood ones and the small ones are out: the search matches them on the cards. */
  rest: string[];
}

/** "A fractional CFO who serves fintech and takes leads" -> Finance, industry Fintech, Open to leads. `industries` from the records in hand. */
export function askFx(text: string, industries: string[], fns: string[]): FxAsk {
  let t = ` ${text.toLowerCase().replace(/[^a-z0-9&\s-]/g, " ").replace(/\s+/g, " ")} `;
  const f = fxNone();
  const said: string[] = [];
  const parts: FxPart[] = [];
  let view: FxView | null = null;
  let last: RegExp | null = null;
  const take = (re: RegExp) => {
    const hit = re.test(t);
    if (hit) (t = t.replace(new RegExp(re.source, "g"), " ")), (last = re);
    return hit;
  };
  // What was understood, with the words it came from (so its chip can take those words back out of the box).
  const say = (label: string, kind: FxPart["kind"], key: string) => {
    said.push(label);
    if (last) parts.push({ label, kind, key, re: last.source });
  };
  if (take(/\b(serves? my clients|my clients|same clients|clients like mine|like mine|my kind of client|my kind of company|my ideal client)\b/)) (view = "same"), say("Work with your kind of company", "view", "same");
  if (take(/\b(do i know|i know|you know|people i know|already know|know)\b/)) (view = "know"), say(CONTACTS_VIEW, "view", "know");
  if (take(/\b(referred me|referred you|referred a company|referrals? (for|to) (me|you)|passed me|passed you|passed a lead|sent me a lead)\b/)) (view = "passed"), say("Referred you a company", "view", "passed");
  if (take(/\b(takes? leads|open to leads|taking leads|wants? leads|leads)\b/)) f.chips.push("open"), say("Open to leads", "chip", "open");
  if (take(/\b(not on merlin|invite|not a member)\b/)) f.chips.push("off"), say("Not on Merlin", "chip", "off");
  else if (take(/\b(on merlin|members?)\b/)) f.chips.push("on"), say("On Merlin", "chip", "on");
  if (take(/\b(evidence|case studies|case study|cases|proof)\b/)) f.chips.push("ev"), say("Shows evidence", "chip", "ev");
  if (take(/\b(c-level|c level|c-suite|chief|executive)\b/)) f.chips.push("clevel"), say("C-level", "chip", "clevel");
  if (take(/\b(other functions?|different functions?|beside me|next to me)\b/)) f.chips.push("diff"), say("Other functions", "chip", "diff");
  else if (take(/\b(my function|same function|like me)\b/)) f.chips.push("same"), say("Your function", "chip", "same");
  if (take(/\b(us|usa|united states|american)\b/)) f.chips.push("us"), say("US", "chip", "us");
  if (take(/\b(unlocked|i opened|opened by me)\b/)) f.chips.push("unlocked"), say("Opened by you", "chip", "unlocked");
  for (const [re, fn] of FN_WORDS)
    if (!f.fn && take(re)) {
      // Said back even when nobody in this view holds it: the empty list then says so, never a silent no-op.
      f.fn = fn;
      say(fn, "fn", fn);
    }
  void fns;
  // An industry the records hold, by its own words ("fintech", "health care"): the longest first.
  for (const ind of [...industries].sort((a, b) => b.length - a.length)) {
    const w = ind.toLowerCase().replace(/[^a-z0-9&\s-]/g, " ").trim();
    if (!w || f.industry) continue;
    const re = new RegExp(`\\b${w.replace(/[-\s]+/g, "[-\\s]+")}\\b`);
    if (take(re)) {
      f.industry = ind;
      say(ind, "industry", ind);
    }
  }
  const unknown = [...new Set(t.split(" ").filter((w) => w && w.length > 1 && !SKIP.has(w) && !/^\d+$/.test(w)))];
  return { view, f, said, unknown, parts, rest: t.split(" ").filter((w) => w && !SKIP.has(w)) };
}

/** One thing the search box understood: a view, a chip, a function or an industry, and the words it came from. */
export interface FxPart {
  label: string;
  kind: "view" | "chip" | "fn" | "industry";
  key: string;
  /** The words, as a regular expression's source, matched on the lowercased text. */
  re: string;
}

/** The box with the words of one understood part taken out ("fractional CFOs in SaaS" without "CFOs"). */
export function fxDropPart(text: string, p: FxPart): string {
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9&\s-]/g, " ").replace(/\s+/g, " ")} `;
  return lower.replace(new RegExp(p.re, "g"), " ").replace(/\s+/g, " ").trim();
}

/** Everything a member can read on a card, folded for search: never a locked name (the server never sends one). */
const fold = (x: string) => x.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
export function fxHay(r: FractionalRec): string {
  return fold(
    [
      r.locked ? "" : r.name ?? "",
      r.title ?? "",
      leadTitle(r),
      r.fn ?? "",
      ...(r.fns ?? []),
      r.level ?? "",
      ...(r.clients?.industries ?? []),
      ...(r.clients?.countries ?? []),
      ...(r.common?.names ?? []),
      ...(r.ball?.names ?? []),
      r.city ?? "",
      r.headline ?? "",
    ].join(" "),
  ).replace(/[^\p{L}\p{N}&]+/gu, " ");
}

/**
 * The search box as you type: the words it understands set the view and filters (askFx), and every other word must
 * start a word on the card (a name, title, function, industry, a client the member can see, where they are). "lio"
 * finds Lionel; "zebras" finds nobody, and the list says so.
 */
export function fxSearch(text: string, industries: string[], fns: string[]): FxAsk & { words: string[] } {
  const a = askFx(text, industries, fns);
  const words = [...new Set(a.rest.map((w) => fold(w).replace(/[^\p{L}\p{N}&]+/gu, "")).filter((w) => w.length > 0))];
  return { ...a, words };
}
export function fxTextOk(r: FractionalRec, words: string[]): boolean {
  if (!words.length) return true;
  const hay = ` ${fxHay(r)}`;
  return words.every((w) => hay.includes(` ${w}`));
}

/**
 * Each typed word starts a different word of the name ("eric c" is Eric Clark, never Eric Anderson), in any order.
 * Longer words claim theirs first, so "e eric" still finds Eric Ellis. A locked name is never searched.
 */
export function fxNameOk(r: FractionalRec, words: string[]): boolean {
  if (!words.length || r.locked || !r.name) return false;
  const parts = fold(r.name).replace(/[^\p{L}\p{N}&]+/gu, " ").split(" ").filter(Boolean);
  const used = new Set<number>();
  for (const w of [...words].sort((a, b) => b.length - a.length)) {
    const i = parts.findIndex((p, k) => !used.has(k) && p.startsWith(w));
    if (i < 0) return false;
    used.add(i);
  }
  return true;
}

/**
 * The search box's cards (owner, Dec 18: "I typed in Eric space C, and it still didn't shortlist down to Eric Clark").
 * Every word must match (AND), each the start of a word. Names first: with two words or more, when some names take
 * every word, only those show. Otherwise every word must start a word somewhere on the card (fxTextOk).
 */
export function fxFind<R extends FractionalRec>(records: R[], words: string[]): R[] {
  if (!words.length) return records;
  if (words.length > 1) {
    const named = records.filter((r) => fxNameOk(r, words));
    if (named.length) return named;
  }
  return records.filter((r) => fxTextOk(r, words));
}

/** The view and filters the member picked, with what the box understood laid over them. */
export function fxMerge(f: FxFilters, g: FxFilters): FxFilters {
  let out: FxFilters = { ...f };
  for (const k of g.chips) if (!out.chips.includes(k)) out = fxFlip(out, k);
  return { ...out, fn: g.fn || out.fn, level: g.level || out.level, region: g.region || out.region, industry: g.industry || out.industry };
}

/**
 * The list's label in plain words: "All fractionals", or the view and every filter on ("You know · Open to leads"),
 * with the search's words. Never a count over every fractional on file.
 */
export function fxStateWords(view: FxView, f: FxFilters, words: string[], chipWords: Record<string, string> = {}): string {
  const bits = [
    view === "all" ? "" : FX_VIEWS.find((v) => v.key === view)!.label,
    ...f.chips.map((k) => chipWords[k] ?? FX_CHIPS.find((c) => c.key === k)!.label),
    f.fn,
    f.level,
    f.region,
    f.industry,
    ...(words.length ? [`"${words.join(" ")}"`] : []),
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : "All fractionals, best fit first";
}

/**
 * The signed-in member is never a card in their own list. The server marks their record (you); a second account of
 * theirs on Merlin under the same name (a practice email and a client email) is marked here too: the same full name,
 * or their first name and last initial in the same function.
 */
export function markSelf<R extends FractionalRec>(records: readonly R[], me: { name: string; fn?: string | null } | null | undefined): R[] {
  const full = me ? foldName(me.name) : "";
  if (!full || full.split(" ").length < 2) return [...records];
  const parts = full.split(" ");
  const short = `${parts[0]} ${parts[parts.length - 1].charAt(0)}`;
  return records.map((r) => {
    if (r.you || !r.name || r.locked) return r;
    const n = foldName(r.name).replace(/\.$/, "");
    const same = n === full || (r.onMerlin && n === short && !!me?.fn && (r.fn === me.fn || (r.fns ?? []).includes(me.fn)));
    return same ? { ...r, you: true } : r;
  });
}

/** A fellow fractional Peers knows of (a suggestion, someone you know, a lead or a team between you), as Peers names them. */
export interface PeerLike {
  memberId: string;
  name: string;
  first?: string;
  initials?: string;
  title?: string;
  fn: string | null;
  level?: string | null;
  /** Peers says they serve the viewer's kind of client. */
  fits?: boolean;
  conversationId?: string;
  pic?: Pic;
}

/**
 * The directory lists fractionals by their seats; a member on Merlin with no seat on file has no
 * record there, though Peers suggests them, they are someone you know, or a lead or team is between
 * you. Each such member joins the list as a record with no seats, named as Peers names them (its own
 * privacy rules), so nobody Peers showed goes missing from the one page.
 */
export function withPeers(records: FractionalRec[], peers: PeerLike[], unlisted: string[] = []): FractionalRec[] {
  // Out of the directory (Peers names them only because the two already work together): never a row here.
  const have = new Set([...records.map((r) => r.memberId).filter(Boolean), ...unlisted]);
  const out = [...records];
  for (const p of peers) {
    if (!p.memberId || have.has(p.memberId)) continue;
    have.add(p.memberId);
    const ini = p.initials ?? p.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    out.push({
      id: `p_${p.memberId}`,
      name: p.name,
      first: p.first ?? p.name.split(/\s+/)[0],
      initials: ini,
      onMerlin: true,
      memberId: p.memberId,
      ...(p.title ? { title: p.title } : {}),
      fn: p.fn,
      level: p.level ?? null,
      fns: p.fn ? [p.fn] : [],
      seats: [],
      now: 0,
      past: 0,
      clients: null,
      fits: !!p.fits,
      ...(p.conversationId ? { conversationId: p.conversationId } : {}),
      ...(p.pic ? { pic: p.pic } : {}),
    });
  }
  return out;
}

/* ---------- one card a person ---------- */

/** A person's seats on file and the ones going now, counted from their seats. */
export const seatCounts = (seats: readonly { now: boolean }[]) => {
  const now = seats.filter((x) => x.now).length;
  return { now, past: seats.length - now };
};

/**
 * "6 seats on file · 1 now", from the person's own seats; null when none is on file (the line is
 * hidden then, never "0 seats"). "now" only for seats known to be going.
 */
export function seatsLine(r: { seats?: readonly { now: boolean }[] | null }): string | null {
  const seats = r.seats ?? [];
  if (!seats.length) return null;
  const { now } = seatCounts(seats);
  const n = seats.length;
  return `${n === 1 ? "1 seat" : `${n.toLocaleString("en-US")} seats`} on file${now ? ` · ${now.toLocaleString("en-US")} now` : ""}`;
}

const foldName = (n: string) => n.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\s'-]/gu, " ").replace(/\s+/g, " ").trim();

/**
 * The directory shows one card a person: records not on Merlin that the viewer sees under the same
 * full name (two words at least) are one card, with every seat counted on it ("6 seats on file").
 * Only what the page shows is merged: a locked record (no name) and a member's record stay as they
 * are, and nothing about what was bought changes (each seat keeps its own record on the server).
 */
export const onePerPerson = <R extends FractionalRec>(records: readonly R[]): R[] => runSync(onePerPersonSteps(records));
/** The same, in steps: every record on file is thousands (lib/peers.ts counts them on the server). */
export function* onePerPersonSteps<R extends FractionalRec>(records: readonly R[]): Steps<R[]> {
  const by = new Map<string, number>();
  const out: R[] = [];
  let n = 0;
  for (const r of records) {
    if ((++n & STEP_EVERY) === 0) yield;
    const k = !r.onMerlin && !r.memberId && !r.locked && !r.you && r.name && r.name.trim().split(/\s+/).length >= 2 ? foldName(r.name) : null;
    const at = k ? by.get(k) : undefined;
    if (at === undefined) {
      if (k) by.set(k, out.length);
      out.push(r);
      continue;
    }
    // The card is the record Connect sends for (owner, Dec 18): Connect names a card by its id ("r:<id>"), and only the
    // record that carries the invite resolves on the send path. A card that kept one record's id with another's invite
    // offered a Connect that failed ("That fractional can't be invited from here").
    const [a, b] = !out[at].invite && r.invite ? [r, out[at]] : [out[at], r];
    // A seat at a locked company carries no id: each is its own seat.
    const seen = new Set(a.seats.map((x) => x.id).filter(Boolean));
    const seats = [...a.seats, ...b.seats.filter((x) => !x.id || !seen.has(x.id))];
    out[at] = {
      ...a,
      seats,
      // Counted from the merged seats, each once: the same seat on two records is one seat.
      ...seatCounts(seats),
      fns: [...new Set([...(a.fns ?? []), ...(b.fns ?? [])])],
      fits: a.fits || b.fits,
      unlocked: a.unlocked || b.unlocked || undefined,
      common: a.common ?? b.common,
      ball: a.ball ?? b.ball,
      // Only the invite of the record whose id the card keeps.
      invite: a.invite,
    };
  }
  return out;
}

/** What the directory reads off Peers: who it suggests, who the viewer knows, and the leads and teams between them. */
export interface PeersLike {
  serve: { memberId?: string; pic?: Pic; name: string; first?: string; title?: string; fn: string | null; why?: string; thread?: { id: string } | null }[];
  know: { memberId?: string; pic?: Pic; name: string; first?: string; title?: string; fn: string | null; thread?: { id: string } | null }[];
  inbox: { who: { id: string; name: string; first: string }; conversationId?: string }[];
  sent: { who: { id: string; name: string; first: string }; conversationId?: string }[];
  teams: { with: { id: string; name: string; first: string; title?: string; fn: string | null } }[];
  /** Who they are connected with: the picture of someone only a referral or a team brings in. */
  connected?: { id: string; pic?: Pic | null }[];
  unlisted?: string[];
}

/**
 * The directory's list, the one every count of "fractionals" reads (Find fractionals' tab and list, and Messages'
 * "See all N fractionals", lib/peers.ts everyone): one card a person (onePerPerson), plus the members Peers shows
 * that hold no seat on file (withPeers). Two places counting it their own way disagreed by the people who hold
 * more than one seat (fix3 #5: 217 on the page, 221 in Messages).
 */
export const directoryRecords = <R extends FractionalRec>(records: readonly R[], peers: PeersLike | null): FractionalRec[] => withPeersOf(onePerPerson(records), peers);
function withPeersOf(list: FractionalRec[], peers: PeersLike | null): FractionalRec[] {
  if (!peers) return list;
  const picBy = new Map((peers.connected ?? []).map((p) => [p.id, p.pic ?? undefined]));
  const extra: PeerLike[] = [
    ...peers.serve.map((p) => ({ ...p, memberId: p.memberId ?? "", fits: !!p.why && /your kind of company|Crystal Ball/.test(p.why), conversationId: p.thread?.id })),
    ...peers.know.map((p) => ({ ...p, memberId: p.memberId ?? "", conversationId: p.thread?.id })),
    ...[...peers.inbox, ...peers.sent].map((l) => ({ memberId: l.who.id, name: l.who.name, first: l.who.first, fn: null, conversationId: l.conversationId, pic: picBy.get(l.who.id) })),
    ...peers.teams.map((t) => ({ memberId: t.with.id, name: t.with.name, first: t.with.first, title: t.with.title, fn: t.with.fn, pic: picBy.get(t.with.id) })),
  ];
  return withPeers(list, extra, peers.unlisted ?? []);
}
/** How many fractionals the directory lists, the viewer's own card left out. */
export const directoryCount = (records: readonly FractionalRec[], peers: PeersLike | null): number => runSync(directoryCountSteps(records, peers));
export function* directoryCountSteps(records: readonly FractionalRec[], peers: PeersLike | null): Steps<number> {
  const list = yield* onePerPersonSteps(records);
  yield;
  return withPeersOf(list, peers).filter((r) => !r.you).length;
}
