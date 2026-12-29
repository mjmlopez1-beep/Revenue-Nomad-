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
import { movedSince } from "./earlier";
import { buildView, sealStats } from "./table";
import { todayView } from "./today";
import { radarView } from "./radar";
import { radarRangeOf } from "./radar/types";
import { packCompany, type TodayView } from "./viewWire";
import type { View } from "./tableTypes";
import { runSliced } from "./radar/steps";
import { timed } from "./slow";
import type { Steps } from "./stepping";
import { deriveSteps, type Row } from "@/app/post/model";
import { FIRST_ROWS, isHome, listSteps as listAtSteps, parsePlace, type FirstList } from "@/app/post/place";

/** A later page of the list (?from=N): where it starts, where the next starts (null at the end), and its rows' keys in order. */
export type ListPage = { from: number; next: number | null; keys: string[] };
export type FirstAnswer = { today: TodayView } | { view: View & { packed: true }; first: FirstList; page?: ListPage };

/**
 * The first screen for `token`'s member, or null when the token is nobody's. `built` hands the
 * whole view it built to the caller (the route keeps it for the full view asked for next).
 */
export async function firstPage(
  token: string | null,
  search: string,
  opts: { off?: string | null; since?: string | null; from?: number; asMember?: boolean; built?: (v: View) => void } = {},
): Promise<FirstAnswer | null> {
  const place = String(search ?? "").slice(0, 2000);
  if (isHome(place)) {
    const today = await todayView(token, opts.since ?? null);
    return today ? { today } : null;
  }
  const view = await buildView(token, { asMember: opts.asMember, metrics: false });
  if (!view.me) return null;
  opts.built?.(view);
  const from = Math.max(0, Math.floor(Number(opts.from) || 0));
  const list = await timed("first.list:all", () => runSliced(listSteps(view, place, opts.off ?? "", from), "first"));
  const first = list.first;
  // "Since your last visit": the companies they follow that changed, counted as the page counts them (on the previous visit's own text).
  const since = opts.since ? String(opts.since).slice(0, 40) : "";
  const follows = since ? view.companies.filter((c) => c.following && movedSince(c, since)).length : undefined;
  // Crystal Ball's address: the companies its list names come with the first screen, so the page draws from this read
  // instead of waiting for the whole table (owner audit 2026-12-10, PERF-1). The page still asks for the list itself
  // (?radar=1); this only carries the records its rows are matched to.
  const more = from ? null : await radarIds(token, place);
  const v = firstView(view, list, from, more);
  return { view: v, first: follows === undefined ? first : { ...first, follows }, ...(from ? { page: pageOf(list, from) } : {}) };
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

/** The list's counts, and its rows in order up to the end of the page that starts at `from`: the rows after it are counted, never sorted. */
type Listed = { first: FirstList; rows: Row[]; c: string | null };
/** In steps (lib/radar/steps.ts runSliced): sorting and counting 24,000 companies in one piece held the thread for most of a second (2026-12-23). */
function* listSteps(view: View, place: string, off: string, from: number): Steps<Listed> {
  const me = view.me!;
  const p = parsePlace(me, place, offSet(off));
  const { rows, first } = yield* listAtSteps(yield* deriveSteps(view.companies), me, p, offSet(off), from + FIRST_ROWS);
  return { first, rows, c: p.c };
}
/** The ids of the companies of rows [from, from + FIRST_ROWS); on the first page a link to a company (?c=) opens its record at once too. */
const idsFrom = (l: Listed, from: number): Set<string> => new Set([...l.rows.slice(from, from + FIRST_ROWS).map((r) => r.i.c.id), ...(!from && l.c ? [l.c] : [])]);
function pageOf(l: Listed, from: number): ListPage {
  const start = Math.min(from, l.first.n);
  const page = l.rows.slice(start, start + FIRST_ROWS);
  return { from: start, next: start + page.length < l.first.n ? start + page.length : null, keys: page.map((r) => r.key) };
}

/** The view with only the first page's companies, in the view's own order, packed as the view packs them (lib/viewWire.ts). */
function firstView(view: View, l: Listed, from: number, more: Set<string> | null): View & { packed: true } {
  const list = idsFrom(l, from);
  const ids = more ? new Set([...list, ...more]) : list;
  // The rates are the Rates page's, which waits for the full view.
  const { benchmarks: _b, ...rest } = view;
  void _b;
  // Never the sizes of the whole of Merlin (sealStats, owner decision 2026-12-13).
  return sealStats({ ...rest, companies: view.companies.filter((c) => ids.has(c.id)).map(packCompany), packed: true } as View & { packed: true });
}
