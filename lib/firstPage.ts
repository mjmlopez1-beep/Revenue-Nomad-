/**
 * GET /api/table?first=1&place=<the address's query>[&off=a,b][&since=ISO]: the first screen
 * before the full view, so a phone draws its first cards without parsing the member's whole table.
 *
 *   - Today's address (no place in it, app/post/place.ts isHome): Today's answer (lib/today.ts),
 *     which needs no full table at all.
 *   - Any other: the member's view as the table builds it (buildView), without its companies but
 *     the ones of the list's first FIRST_ROWS rows (and the company ?c= opens), and `first`, the
 *     counts the table's first screen shows, worked out on the whole table (place.ts listAt, the
 *     same functions the page runs). The records are the full view's own objects, so they are
 *     exactly what the full view sends for those companies, their locks with them.
 *
 * `off`: the onboarding presets the member took off in this browser (TradingPost presetsOff).
 * Server side only.
 */
import { hiringContext, hiringInputs, type HiringContext } from "./hiringIndex";
import { hasHiringData } from "./hiringData";
import { buildView, hiringCountSource, sealStats } from "./table";
import { todayView } from "./today";
import { radarView } from "./radar";
import { radarRangeOf } from "./radar/types";
import { packCompany, type TodayView } from "./viewWire";
import type { View } from "./tableTypes";
import { rolePage } from "./rolePage";
import { roleQuery } from "@/app/post/hiring/roleQuery";
import { hireSortOf } from "@/app/post/hiring/hiringModel";
import { PRESET_KEYS, placeDefaults } from "@/app/post/place";
import { deriveAll, encodeFilters, namedFn } from "@/app/post/model";
import { FIRST_ROWS, isHome, listAt, parsePlace, type FirstList } from "@/app/post/place";

/** A later page of the list (?from=N): where it starts, where the next starts (null at the end), and its rows' keys in order. */
export type ListPage = { from: number; next: number | null; keys: string[] };
export type FirstAnswer = { today: TodayView } | { view: View & { packed: true }; first: FirstList; page?: ListPage };

/**
 * The first screen for `token`'s member, or null when the token is nobody's. `built` hands the
 * view it built to the caller. Hiring skips benchmarks and must only seed a hiring snapshot.
 */
export async function firstPage(
  token: string | null,
  search: string,
  opts: { followDates?: (values: string[]) => void; hiring?: boolean; visibleOnly?: boolean; off?: string | null; since?: string | null; from?: number; asMember?: boolean; built?: (v: View) => void; stateReady?: () => void } = {},
): Promise<FirstAnswer | null> {
  const place = String(search ?? "").slice(0, 2000);
  if (isHome(place)) {
    const today = await todayView(token, opts.since ?? null);
    return today ? { today } : null;
  }
  const from = Math.max(0, Math.floor(Number(opts.from) || 0));
  const q = new URLSearchParams(place);
  const hiring = opts.hiring && !from && q.get("v") === "hiring" && !q.has("c");
  const since = opts.since ? String(opts.since).slice(0, 40) : "";
  let context: HiringContext | undefined;
  const project = hiring && process.env.RN_HIRING_INDEX !== "off" && process.env.RN_HIRING_SCREEN !== "off"
    && !q.has("p") && !q.has("sig") && !q.has("upgrade");
  const view = await buildView(token, {
    asMember: opts.asMember, stateReady: opts.stateReady,
    hiring: project ? (me, base, overrides) => {
      const p = parsePlace(me, place, offSet(opts.off ?? ""));
      if (!indexedPlace(p)) return false;
      context = hiringContext(base, overrides, me, p.f, since, opts.followDates);
      return !!context;
    } : opts.hiring ? "first" : undefined,
  });
  if (!view.me) return null;
  opts.built?.(view);
  const list = listFor(view, place, opts.off ?? "", hiring);
  const roles = hiring ? hiringCompanies(view, list.ids) : null;
  const first: FirstList = { ...list.first };
  let extra = roles;
  if (roles) first.hiringComplete = true;
  else if (hiring) {
    const off = offSet(opts.off ?? "");
    const place0 = parsePlace(view.me, place, off, undefined, { ui2: true });
    const filters = { ...place0.f };
    const defaults = placeDefaults(view.me, off).f;
    if (!place0.q.trim() || filters.roleState.includes("Open now"))
      for (const k of PRESET_KEYS) if (defaults[k]) filters[k] = false;
    const slice = rolePage(view, roleQuery(filters, place0.all || !namedFn(view.me.function), hireSortOf(place0.s)), "", list.prepared?.openings);
    first.rolePage = slice.page;
    extra = slice.ids;
  }
  // "Since your last visit": the companies they follow that changed, counted as the page counts them (on the previous visit's own text).
  if (context) {
    first.steps = context.steps;
    first.has = context.has;
    first.facets = { ...first.facets, tabs: context.tabs };
  }
  const follows = context ? context.follows : since ? view.companies.filter((c) => c.following && c.updatedAt && c.updatedAt > since).length : undefined;
  // Crystal Ball's address: the companies its list names come with the first screen, so the page draws from this read
  // instead of waiting for the whole table (owner audit 2026-12-10, PERF-1). The page still asks for the list itself
  // (?radar=1); this only carries the records its rows are matched to.
  const more = from ? null : await radarIds(token, place);
  // The paged UI renders rolePage.keys only. Its background snapshot still
  // contains all role records. Preserve the union for other pages and links.
  const visible = opts.visibleOnly && first.rolePage && view.me.ui2 && view.me.ui3 && !view.me.admin
    && !more && !q.has("p") && !q.has("sig") && !q.has("upgrade") && !q.has("q") && q.get("t") === "seats";
  const v = visible && extra
    ? packFirst(view, extra)
    : firstView(view, place, opts.off ?? "", from, extra && more ? new Set([...extra, ...more]) : extra ?? more);
  return { view: v, first: follows === undefined ? first : { ...first, follows }, ...(from ? { page: pageOf(view, place, opts.off ?? "", from) } : {}) };
}

// The follow-up uses the existing packed record cache. Do not repeat the
// whole-workspace sort and facets already computed for the first 50 rows.
export function hiringView(view: View): View {
  const { benchmarks: _b, ...rest } = view;
  void _b;
  return sealStats({ ...rest, companies: view.companies.filter(hasHiringData) });
}

// Include unfiltered open roles, network listings, and tracked closed roles.
// Keep the original first page if this would turn it into a large download.
// A truncated set must never be presented as complete.
export function hiringCompanies(view: View, initial: Set<string>): Set<string> | null {
  const ids = new Set(initial);
  for (const c of view.companies) {
    if (hasHiringData(c)) ids.add(c.id);
    if (ids.size > 300) return null;
  }
  return ids;
}

/** How many of Crystal Ball's companies the first screen carries at most: past it the page waits for the whole table as before. */
export const FIRST_RADAR_MAX = 400;
/** The ids of the companies Crystal Ball lists at this address (its default range or the one in the address), or null elsewhere. */
async function radarIds(token: string | null, place: string): Promise<Set<string> | null> {
  const q = new URLSearchParams(place);
  if (q.get("p") !== "radar" || q.get("sig")) return null;
  const r = await radarView(token, null, undefined, radarRangeOf(q.get("range")) ?? "auto").catch(() => null);
  if (!r || r.rows.length > FIRST_RADAR_MAX) return null;
  return new Set(r.rows.map((x) => x.id));
}

const offSet = (off: string) => new Set(off.split(",").map((x) => x.trim()).filter(Boolean));

/** The first page's counts and the ids of the companies it carries, from the member's whole view. */
const indexedPlace = (p: ReturnType<typeof parsePlace>) => p.v === "hiring" && p.t === "engagements"
  && !p.q && (!p.s || p.s === "newest") && ["", "icp"].includes(encodeFilters(p.f));

function listOf(view: View, place: string, off: string, hiring: boolean) {
  const me = view.me!;
  const p = parsePlace(me, place, offSet(off));
  const indexed = hiring && process.env.RN_HIRING_INDEX !== "off" && indexedPlace(p);
  const infos = deriveAll(indexed ? view.companies.map(hiringCountSource) : view.companies);
  const prepared = indexed ? hiringInputs(infos, me, p.f) : undefined;
  const { rows, first } = listAt(infos, me, p, offSet(off), prepared);
  const ids = new Set<string>();
  for (const r of rows.slice(0, FIRST_ROWS)) ids.add(r.i.c.id);
  // A link to a company (?c=) opens its record at once.
  if (p.c) ids.add(p.c);
  return { first, ids, rows, c: p.c, prepared };
}

/** The ids of the companies of rows [from, from + FIRST_ROWS). */
function idsFrom(view: View, place: string, off: string, from: number): Set<string> {
  const l = listFor(view, place, off);
  if (!from) return l.ids;
  return new Set(l.rows.slice(from, from + FIRST_ROWS).map((r) => r.i.c.id));
}
function pageOf(view: View, place: string, off: string, from: number): ListPage {
  const rows = listFor(view, place, off).rows;
  const start = Math.min(from, rows.length);
  const page = rows.slice(start, start + FIRST_ROWS);
  return { from: start, next: start + page.length < rows.length ? start + page.length : null, keys: page.map((r) => r.key) };
}
const memo = new WeakMap<View, Map<string, ReturnType<typeof listOf>>>();
const listFor = (view: View, place: string, off: string, hiring = false) => {
  let m = memo.get(view);
  if (!m) memo.set(view, (m = new Map()));
  const k = `${place}\u0000${off}`;
  let x = m.get(k);
  if (!x) m.set(k, (x = listOf(view, place, off, hiring)));
  return x;
};

/** The view with only the first page's companies, in the view's own order, packed as the view packs them (lib/viewWire.ts). */
export function firstView(view: View, place: string, off = "", from = 0, more: Set<string> | null = null): View & { packed: true } {
  const list = idsFrom(view, place, off, from);
  const ids = more ? new Set([...list, ...more]) : list;
  return packFirst(view, ids);
}

export function packFirst(view: View, ids: Set<string>): View & { packed: true } {
  // The rates are the Rates page's, which waits for the full view.
  const { benchmarks: _b, ...rest } = view;
  void _b;
  // Never the sizes of the whole of Merlin (sealStats, owner decision 2026-12-13).
  return sealStats({ ...rest, companies: view.companies.filter((c) => ids.has(c.id)).map(packCompany), packed: true } as View & { packed: true });
}
