/**
 * Where the table opens, and the list it opens on, as pure functions: the app (TradingPost.tsx)
 * reads its place from the address with these, and the server (lib/firstPage.ts, GET
 * /api/table?first=1) works out the same list's first rows and counts with them, so a phone can
 * draw the first cards before the whole table has arrived. No browser and no Node imports.
 *
 * `off` is the onboarding presets the member took off in this browser (presetsOff in
 * TradingPost.tsx); the server is told them with the request.
 */
import { movedSince } from "@/lib/earlier";
import type { Me, SavedViewRec } from "@/lib/tableTypes";
import { radarRangeOf, sigDayOf } from "@/lib/radar/types";
import { count, runSync, type Steps } from "@/lib/stepping";
import { firstViewPlace } from "../onboard/place";
import {
  EMPTY_FILTERS, RECORD_TYPES, SORTS, TYPE_PARAM, activeCount, decodeFilters, encodeFilters, filterSteps, hasRoleDates, hireCounts, hiredOn, icpApplies, icpEmpty, icpMatch, mySeats, namedFn,
  newThisWeek, placeFilters, rowsFor, seatsHeld, seatsMissing, shown, sortFor, sortRows, sortRowsFirst, splitByFn, tabOf,
  type CoInfo, type Facets, type Filters, type HireCtx, type RecordType, type Row, type SortKey, type Tab, type ToggleKey,
  isDemandRole,
} from "./model";
import { holderSeen, personSeen, stepOneKind, type StepOne } from "./getStarted";

/**
 * Filters an onboarding answer turns on ("No Sales seat yet" for a member after adjacent seats,
 * "Seat holder on file" for one after an intro). They narrow the All view only: the other views
 * and their counts ignore them, so Hiring now never reads 0 because of an answer given once.
 */
export const PRESET_KEYS: ToggleKey[] = ["notMine", "fractionalNamed"];

/** The pages a place can name (?p=). Today and the table are the two without one. */
export const PLACE_PAGES = ["seats", "credits", "rates", "metrics", "messages", "integrations", "notifications", "partners", "billing", "radar", "network", "fractionals", "pipeline", "proposals", "peers", "getin"] as const;
export type PlacePage = (typeof PLACE_PAGES)[number];

/**
 * The pages the new look adds (RN_UI2, lib/ui2.ts): Find, Warm paths, Evidence Bank, Alerts and
 * workflows, Agent access, Settings, Contracts. Read from the address only with the new look on; with it off they are unknown
 * pages, as before. Contracts (?p=contracts, contracts/ContractsPage.tsx) is its own page; the old
 * address of Proposals' Contracts screen (?p=proposals&ct=1) opens it too.
 */
export const UI2_PAGES = ["find", "warm", "evidence", "alerts", "agent", "settings", "contracts", "pods", "referrals"] as const;
export type Ui2Page = (typeof UI2_PAGES)[number];
/**
 * Under the new look an old address opens the page that is its new home (BUILD_PLAN part 2):
 * Where you can get in is Warm paths, Integrations is Settings, the old "Use it in Claude" link
 * (?p=claude) is Agent access, Notifications is Settings, at its switches. The rest keep their page,
 * and the nav marks their new item (navModel.ts currentKey2).
 */
export const UI2_FROM_OLD: Partial<Record<string, Ui2Page>> = { getin: "warm", integrations: "settings", claude: "agent", notifications: "settings", network: "warm" };
/** The page an old page key opens with the new look on (itself when it has no new home). */
export const ui2PageOf = <T extends string>(p: T): T | Ui2Page => UI2_FROM_OLD[p] ?? p;

/**
 * Settings (settings/SettingsPage.tsx) is one page with a section list. The section is in the
 * address as `sec=` (?p=settings&sec=voice), and these old or short addresses land on theirs in the
 * new look: ?p=integrations is Connections, and so is Google's return (?p=network&google=connected:
 * Your network's connect and delete moved to Settings / Connections; ?p=network alone is Warm paths),
 * and ?p=profile, ?p=voice, ?p=connections, ?p=signature, ?p=privacy, ?p=account are their sections.
 */
export const SETTINGS_SECTIONS = ["profile", "ideal", "voice", "conn", "notif", "sig", "priv", "agents", "plan", "data"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
/** The ?p= keys (besides settings) that open Settings at a section in the new look. */
export const SETTINGS_PAGE_OF: Record<string, SettingsSection> = { profile: "profile", voice: "voice", connections: "conn", signature: "sig", privacy: "priv", account: "data", notifications: "notif" };
/** A section by its own key or a plain word (sec=connections, sec=notifications). */
const SEC_WORDS: Record<string, SettingsSection> = {
  ...Object.fromEntries(SETTINGS_SECTIONS.map((k) => [k, k])),
  ...SETTINGS_PAGE_OF,
  card: "profile", icp: "ideal", client: "ideal", integrations: "conn", google: "conn", slack: "conn", granola: "conn", network: "conn",
  alerts: "notif", agent: "agents", plans: "plan", billing: "plan", data: "data",
};
/** A key of a word table, never one of Object's own ("constructor"). */
const ownKey = <T,>(o: Record<string, T>, k: string | null): T | null => (k && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
/** The Settings section an address names (its sec=, or the old page it came from), or null for the page's own default. */
export function settingsSecOf(search: string): SettingsSection | null {
  const q = new URLSearchParams(search);
  const p = q.get("p");
  if (p === "settings") return ownKey(SEC_WORDS, (q.get("sec") ?? "").toLowerCase());
  if (p === "integrations" || (p === "network" && q.has("google"))) return "conn";
  return ownKey(SETTINGS_PAGE_OF, p);
}

/**
 * The Companies workbench's columns in the address (`cols=heldBy,seat,industry`, new look only): a
 * reload or a shared link opens the same columns. Not a place on its own (it isn't in PLACE_KEYS):
 * it rides along with the table's place, and the browser's own copy is the fallback. BUILD_PLAN F2
 * named it `k=`, but `?k=` is the sign-in code (app/Root.tsx, app/table/page.tsx), so it is `cols=`.
 */
export const COLS_PARAM = "cols";
const COL_ID = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;
/** The columns an address names, cleaned (at most 30, each a column id once), or null for none. */
export function colsOf(search: string): string[] | null {
  const raw = new URLSearchParams(search).get(COLS_PARAM);
  if (!raw) return null;
  const cols = [...new Set(raw.split(",").map((c) => c.trim()).filter((c) => COL_ID.test(c)))].slice(0, 30);
  return cols.length ? cols : null;
}
/** The address query with these columns (null or none: without `cols=`), "?..." or "". */
export function withCols(search: string, cols: readonly string[] | null): string {
  const q = new URLSearchParams(search);
  const clean = (cols ?? []).filter((c) => COL_ID.test(c)).slice(0, 30);
  if (clean.length) q.set(COLS_PARAM, clean.join(","));
  else q.delete(COLS_PARAM);
  const s = q.toString().replace(/(^|&)cols=[^&]*/, (m) => m.replace(/%2C/g, ","));
  return s ? `?${s}` : "";
}

/** The address keys that name a place in the app. With none of them, / opens Today. */
export const PLACE_KEYS = ["v", "t", "s", "f", "q", "c", "p", "af", "sig", "upgrade", "plans", "w"];

/**
 * Where a member lands with nothing in the address bar: their first view (the saved view
 * onboarding ended on) while it is saved, else what their onboarding answer (Me.goal) set. "No
 * fractional <fn> yet" from either is the onboarding preset (PRESET_KEYS): it narrows All only,
 * and once taken off it stays off.
 */
export function placeDefaults(me: Me, off: Set<string>) {
  const first = firstViewPlace(me);
  const home = first ? placeFilters(first) : null;
  if (home?.t && home.v) {
    const s = SORTS.find((x) => x.key === new URLSearchParams(first!).get("s"))?.key;
    return {
      t: home.t,
      v: home.v,
      s: (s ?? (hiredOn(home.f) ? "hired" : !icpEmpty(me.icp) || namedFn(me.function) ? "best" : "fit")) as SortKey,
      f: { ...home.f, notMine: home.f.notMine && !off.has("notMine") } as Filters,
    };
  }
  return {
    t: (me.goal === "intro" || me.goal === "roles" ? "engagements" : "companies") as RecordType,
    // The goal key "friendly" is stored on profiles, so it stays. It opens on Repeat hirers now.
    v: (me.goal === "friendly" ? "repeat" : me.goal === "roles" ? "hiring" : "all") as Tab,
    // With an ideal client or a function on file, the best fit for them comes first (seats in their own function lead). Open roles read best newest first.
    s: (!icpEmpty(me.icp) || (namedFn(me.function) && me.goal !== "roles") ? "best" : me.goal === "roles" ? "newest" : "fit") as SortKey,
    // The table opens on their ideal client (the Ideal Fractional Profile pill).
    f: {
      ...EMPTY_FILTERS,
      notMine: me.goal === "adjacent" && !!me.function && !off.has("notMine"),
      fractionalNamed: me.goal === "intro" && !off.has("fractionalNamed"),
      icp: !icpEmpty(me.icp),
    } as Filters,
  };
}
/**
 * The sort a view opens on until the member picks one: Hiring now reads newest first (their
 * function first), Recently hired the most recent hire first.
 */
export const placeSortDefault = (me: Me, v: Tab, f: Filters | undefined, off: Set<string>): SortKey =>
  v === "hiring" ? "newest" : f && hiredOn(f) ? "hired" : placeDefaults(me, off).s;

export type Place = ReturnType<typeof parsePlace>;
/**
 * A place from an address query: `search` is the address's own, or `from` a saved view's (never Today).
 * `opts.ui2`: the new look is on, so its pages are places too and old pages open their new home
 * (UI2_FROM_OLD; ?p=proposals&ct=1 is Contracts). Off, the place is exactly as before.
 */
export function parsePlace(me: Me, search: string, off: Set<string>, from?: string, opts?: { ui2?: boolean; ui3?: boolean }) {
  const ui2 = !!opts?.ui2;
  const d = placeDefaults(me, off);
  const q = new URLSearchParams(from ?? search);
  // Under the new look an address that names Hiring now and no list (Slack's "?v=hiring") opens Hiring now's own page: its open roles.
  const t = (Object.keys(TYPE_PARAM) as RecordType[]).find((k) => TYPE_PARAM[k] === q.get("t")) ?? (ui2 && !from && q.get("v") === "hiring" ? "engagements" : d.t);
  // An old link's v=friendly opens Repeat hirers, the tab that replaced it.
  const v = tabOf(q.get("v")) ?? d.v;
  // Null: the member hasn't picked a sort, so the view's own default applies.
  const s = SORTS.find((x) => x.key === q.get("s"))?.key ?? null;
  const f = q.has("f") ? decodeFilters(q.get("f") === "-" ? "" : q.get("f")!) : d.f;
  // An old "Use it in Claude" link (p=claude) opens Integrations at its Claude section.
  // A day of the radar (?sig=2026-11-19, the email's and Slack's links, lib/radar radarPath) opens that day's companies,
  // and so does an older email's "See who" (?upgrade=radar).
  // A day still to come, or one that is no date (?sig=2099-12-31, 2026-13-45), is no day of the radar: a future day reads as today.
  const sig = sigDayOf(q.get("sig"));
  // Workflows' address is ?p=workflows (its one name, owner audit 2026-12-03); the old ?p=alerts, in emails and Slack, opens it too.
  // The menu's own places have an address too: ?p=community opens Messages, ?p=plan the plan.
  const raw0 = q.get("p");
  const raw = raw0 === "workflows" ? "alerts" : ui2 && raw0 === "community" ? "messages" : ui2 && raw0 === "plan" ? "billing" : raw0;
  // Proposals' old Contracts screen (?p=proposals&ct=1) is the page Contracts in the new look, and so is a contract
  // an old link names there (?p=proposals&dc=<id>, the alerts' and emails' links): Contracts opens it (contracts/ContractsPage.tsx).
  // Google's return from connecting (?p=network&google=connected) and the short addresses (?p=voice) are Settings in the new look (settingsSecOf).
  const asked = ui2 && raw === "proposals" && (q.get("ct") === "1" || !!q.get("dc")) ? "contracts" : ui2 && ((raw === "network" && q.has("google")) || ownKey(SETTINGS_PAGE_OF, raw)) ? "settings" : raw;
  // Referrals is its own tab in Community (owner, Dec 23, 2026). An email's link to a referral or a team (?p=peers&lead=, &team=) opens it there.
  const referral = !!opts?.ui3 && raw === "peers" && (!!q.get("lead") || !!q.get("team"));
  const p0: PlacePage | Ui2Page | null = sig
    ? "radar"
    : referral
      ? "referrals"
    : raw === "claude"
      ? ui2 ? "agent" : "integrations"
      : !raw && q.get("upgrade") === "radar"
        ? "radar"
        : PLACE_PAGES.find((x) => x === asked) ?? (ui2 ? UI2_PAGES.find((x) => x === asked) : undefined) ?? null;
  // The Fractionals directory (and Referral partners before it) lives in Peers now: their old addresses open Peers' Every fractional.
  const p1: PlacePage | Ui2Page | null = p0 === "fractionals" || p0 === "partners" ? "peers" : p0;
  // ?p=network (My Network, its emails and bells) is Warm Paths in the new look and the new design alike (owner, 2026-12-11:
  // one page). The "you already know each other" links keep their &hi= and &seats= (shell/pages.tsx takeOpenedGrow).
  const p: PlacePage | Ui2Page | null = ui2 && p1 ? ui2PageOf(p1) : p1;
  const pt = p === "peers" && (p0 !== "peers" || q.get("pt") === "all");
  // The radar's range the member picked (?p=radar&range=7d); a day (?sig=) wins.
  const range = p === "radar" && !sig ? radarRangeOf(q.get("range")) : null;
  // Nothing in the address that names a place (?c=, ?p=, ?v= and the rest): Today, the home. "?p=table" is the table at its defaults.
  const home = !from && !PLACE_KEYS.some((k) => q.has(k));
  return { t, v, s, f, q: (q.get("q") ?? "").slice(0, 200), c: q.get("c"), p, all: q.get("af") === "1", sig, ...(range ? { range } : {}), ...(pt ? { pt: true } : {}), home };
}
/** The address names no place: / opens Today. */
export const isHome = (search: string) => {
  const q = new URLSearchParams(search);
  return !PLACE_KEYS.some((k) => q.has(k));
};

/** The facet counts of All and of the other views when an onboarding preset narrows All only (TradingPost's `facets`). */
export function presetFacets(facets0: Facets, other: Facets | null, tab: Tab): Facets {
  if (!other) return facets0;
  const o = other.tabs;
  return tab === "all"
    ? {
        ...facets0,
        tabs: { ...o, all: facets0.tabs.all },
        hiringMine: other.hiringMine,
        // Open now counts what picking it lists (the preset steps aside for it), the Hiring now count.
        lists: { ...facets0.lists, roleState: { ...facets0.lists.roleState, "Open now": other.lists.roleState["Open now"] } },
      }
    : { ...facets0, tabs: { ...facets0.tabs, all: o.all } };
}

/** What decides the list and its counts. Two the same: the same rows in the same order, the same numbers. */
export const listKeyOf = (x: { t: RecordType; tab: Tab; sort: SortKey; q: string; eff: Filters; filters: Filters; presetOn: ToggleKey[]; all: boolean; fitOnly: boolean; wide: boolean }) =>
  [x.t, x.tab, x.sort, x.q, encodeFilters(x.eff), encodeFilters(x.filters), x.presetOn.join(","), x.all ? 1 : 0, x.fitOnly ? 1 : 0, x.wide ? 1 : 0].join("|");

/** The first page of the table: how many rows it carries the companies of. */
export const FIRST_ROWS = 50;

/**
 * What the table shows before the whole table has arrived (GET ?first=1): the counts its first
 * screen draws, worked out on the whole table exactly as TradingPost works them out, for the list
 * `key` names. The page uses them while it has only the first rows' companies.
 */
export interface FirstList {
  key: string;
  /** How many rows the whole list has. */
  n: number;
  facets: Facets;
  typeCounts: Record<RecordType, number>;
  hiringLift: number;
  icpSplit: { match: number; maybe: number } | null;
  outside: number;
  steps: { kind: StepOne; seen: boolean; seats: { n: number; missing: number; held?: number } };
  has: { industry: boolean; roles: boolean };
  /**
   * Hiring now's line while it leads with the member's function: its roles in other functions,
   * its own function's roles with the profile lifted, all of its own function's, and how many are
   * new this week (in the list, and with every function listed). Null on any other view.
   */
  hire: { others: number; lift: number; mine: number; fresh: number; freshAll: number } | null;
  /** With the request's `since` (the previous visit): companies the member follows that changed since then (TradingPost's "since your last visit"). */
  follows?: number;
}

/** Rows with a role new this week (in `fn`, when given): the "4 new this week" on Hiring now. */
export const weekN = (rows: Row[], fn: string | null) =>
  rows.filter((r) => (r.e ? [r.e] : r.i.engs).some((e) => newThisWeek(e) && (!fn || shown(e.cells.function) === fn))).length;

/** What listAt and placeRows share: the filters in play and the rows they keep. */
function* listCore(infos: CoInfo[], me: Me, place: Place, off: Set<string>, rowsOnly = false) {
  const recordType = place.t;
  const filters = place.f;
  const q = place.q;
  const searching = !!q.trim();
  const tab: Tab = searching ? "all" : place.v;
  const allFns = place.all;
  const d = placeDefaults(me, off).f;
  const presetOn = PRESET_KEYS.filter((k) => d[k] && place.f[k]).filter((k) => filters[k]);
  const unpreset = presetOn.length ? ({ ...filters, ...Object.fromEntries(presetOn.map((k) => [k, false])) } as Filters) : filters;
  const presetHere = tab === "all" && !filters.roleState.includes("Open now");
  const eff = presetHere ? filters : unpreset;
  const hireFn = tab === "hiring" ? namedFn(me.function) : null;
  const allRows = rowsFor(recordType, infos);
  // `rowsOnly` (placeRows: a count in the sidebar): the rows without the count of every filter option, which nothing reads there.
  const { rows: filtered, facets: facets0 } = rowsOnly
    ? { rows: (yield* filterSteps(allRows, eff, tab, q, me, true)).rows, facets: null as unknown as Facets }
    : yield* filterSteps(allRows, eff, tab, q, me);
  const fnSplit = hireFn ? splitByFn(filtered, hireFn) : null;
  // Hiring now's numbers come from one place (model.ts hireCounts): the sidebar, the first screen and the page agree.
  const hc = hireFn && !allFns && !q.trim() ? hireCounts(allRows, eff, me, { q, open: filtered }) : null;
  const liftRows: Row[] | null = hc?.lifted ? hc.everyone.mine : null;
  const lifted = !!liftRows;
  const hireList: Row[] | null = hireFn && fnSplit && !allFns && !q.trim() ? (fnSplit.mine.length ? fnSplit.mine : lifted ? liftRows! : []) : null;
  return { recordType, filters, q, searching, tab, allFns, presetOn, unpreset, eff, hireFn, allRows, filtered, facets0, fnSplit, liftRows, lifted, hireList };
}

/**
 * The rows a place lists, unsorted: what listAt's first.n counts, without its counts and sort.
 * The sidebar's Hiring now count and each saved view's matches (TradingPost) are these.
 */
export function placeRows(infos: CoInfo[], me: Me, place: Place, off: Set<string>): Row[] {
  const c = runSync(listCore(infos, me, place, off, true));
  return c.hireList ?? c.filtered;
}

/**
 * The list a place opens on, on the member's whole table, as TradingPost works it out when it
 * mounts there (no search widened, "Only my profile" off, no record frozen in place): its rows in
 * order and the counts the first screen shows.
 */
export const listAt = (infos: CoInfo[], me: Me, place: Place, off: Set<string>): { rows: Row[]; first: FirstList } => runSync(listSteps(infos, me, place, off));
/**
 * listAt in steps (lib/stepping.ts): the server gives its thread back between them. `most`: only the list's first `most`
 * rows are put in order and given back (first.n still counts every row).
 */
export function* listSteps(infos: CoInfo[], me: Me, place: Place, off: Set<string>, most = Infinity): Steps<{ rows: Row[]; first: FirstList }> {
  const { recordType, filters, q, searching, tab, allFns, presetOn, unpreset, eff, hireFn, allRows, filtered, facets0, fnSplit, liftRows, lifted, hireList } = yield* listCore(infos, me, place, off);
  const sort = sortFor(recordType, place.s ?? placeSortDefault(me, tab, filters, off));
  const hireCtx: HireCtx | null = hiredOn(eff) ? { fns: eff.hiredFn, within: eff.hiredWithin } : null;
  const other = presetOn.length ? (yield* filterSteps(allRows, tab === "all" ? unpreset : filters, tab, q, me)).facets : null;
  const facets = presetFacets(facets0, other, tab);
  const typeCounts = {} as Record<RecordType, number>;
  const f2 = lifted ? { ...eff, icp: false } : eff;
  for (const t of RECORD_TYPES) {
    if (t.key === recordType) typeCounts[t.key] = (hireList ?? filtered).length;
    else {
      const rows = (yield* filterSteps(rowsFor(t.key, infos), f2, tab, q, me, true)).rows;
      typeCounts[t.key] = hireList && hireFn ? (hireList.length || lifted ? splitByFn(rows, hireFn).mine.length : 0) : rows.length;
    }
  }
  const narrowed = q.trim() && (icpApplies(eff, tab, me) || activeCount(eff) > 0);
  const outside = narrowed ? Math.max(0, (yield* filterSteps(allRows, EMPTY_FILTERS, tab, q, me, true)).rows.length - filtered.length) : 0;
  const listed = hireList ?? filtered;
  const by = { me, fnFirst: hireFn, hire: hireCtx };
  const rows = most < listed.length ? yield* sortRowsFirst(listed, most, sort, tab === "needs", q, by) : sortRows(listed, sort, tab === "needs", q, by);
  yield;
  const myFn = namedFn(me.function);
  const hiringLift =
    tab === "hiring" || !myFn || allFns || searching || facets.hiringMine > 0 || !icpApplies(unpreset, "hiring", me)
      ? 0
      : splitByFn((yield* filterSteps(allRows, { ...unpreset, icp: false }, "hiring", q, me, true)).rows, myFn).mine.length;
  let icpSplit: FirstList["icpSplit"] = null;
  if (icpApplies(eff, tab, me)) {
    const match = yield* count(listed, (r) => icpMatch(me.icp, r.i.c) === "match");
    icpSplit = { match, maybe: listed.length - match };
  }
  const seats = mySeats(infos, me);
  yield;
  const kind = stepOneKind(infos);
  yield;
  return {
    rows,
    first: {
      key: listKeyOf({ t: recordType, tab, sort, q, eff, filters, presetOn, all: allFns, fitOnly: false, wide: false }),
      n: listed.length,
      facets,
      typeCounts,
      // No totals of companies, seats or people: a member never learns how big Merlin is (owner decision 2026-12-13).
      hiringLift,
      icpSplit,
      outside,
      steps: { kind, seen: holderSeen(infos) || (kind === "person" && personSeen(infos)), seats: { n: seats.length, missing: seatsMissing(seats), held: seatsHeld(seats) } },
      has: { industry: infos.some((i) => i.c.cells.industry?.s === "value"), roles: infos.some(hasRoleDates) },
      hire:
        hireFn && fnSplit
          ? { others: fnSplit.others.length, lift: liftRows?.length ?? 0, mine: fnSplit.mine.length, fresh: hireList ? weekN(hireList, hireFn) : 0, freshAll: weekN(listed, null) }
          : null,
    },
  };
}

/**
 * Where a saved view opens: its own place, or (a search saved in Claude, which has none) the open
 * roles it looks for, in every function it names. TradingPost opens it there, and counts its
 * matches (placeRows) the same way.
 */
export function savedViewPlace(me: Me, v: SavedViewRec, off: Set<string>): Place {
  if (v.place) return parsePlace(me, "", off, v.place);
  const c = v.criteria;
  return {
    t: "engagements",
    v: "hiring",
    s: null,
    q: "",
    c: null,
    p: null,
    all: true,
    sig: null,
    home: false,
    f: {
      ...EMPTY_FILTERS,
      fn: c.functions ?? (c.function ? [c.function] : []),
      industry: c.industry ?? [],
      employees: c.employees ?? [],
      revenue: c.revenue ?? [],
      country: c.country ?? [],
      hq: c.hq ? [c.hq] : [],
      hiredFn: c.hiredFn ?? [],
      hiredWithin: c.hiredWithin ?? 0,
    } as Filters,
  };
}

/**
 * How many of a place's companies are new since the last visit (`since`, ISO): a fact added there
 * since (its updatedAt), or a role that opened since. Each company once.
 */
export function freshCount(rows: Row[], since: string | null): number {
  if (!since) return 0;
  const at = Date.parse(since);
  const seen = new Set<string>();
  let n = 0;
  for (const r of rows) {
    const i = r.i;
    if (seen.has(i.c.id)) continue;
    seen.add(i.c.id);
    const roleNew = i.engs.some((e) => {
      const t = Date.parse(e.openedAt ?? (e.opened ? `${e.opened}T00:00:00Z` : ""));
      return !e.earlier && Number.isFinite(t) && t > at && isDemandRole(e);
    });
    if (roleNew || movedSince(i.c, since)) n++;
  }
  return n;
}
