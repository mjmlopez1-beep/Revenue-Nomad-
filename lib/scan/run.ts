/**
 * What a scan reads on top of its boards when RN_JOBS_WIDE=1, and what RN_JOBS_OFF takes away (with it on or off):
 * lib/table.ts runScan and the daily posting check use these. With neither set, nothing here changes a scan.
 */
import { MAX_ROLES, type ScanSource } from "./collect";
import { recheckShelf, topUp, wideSources, type WideReport } from "./sources/wide";
import type { PostingFetch } from "./posting";
import type { FeedFetch, SiteFetch } from "./sources/ats";
import { throughFirecrawl, withThrough, type Through } from "./through";
import { jobsWide, offBoards } from "./wide";
import { holdWide } from "./wideStore";

/** New roles a wide scan opens in one run at most: the first run finds over 100 at once, where a week's new ones fit in MAX_ROLES. */
export const WIDE_NEW_ROLES = 300;

/** The boards still switched on, each without a posting on a switched-off board's site. */
export function onSources(sources: ScanSource[]): ScanSource[] {
  const off = offBoards();
  if (!off.any) return sources;
  return sources.filter((x) => !off.source(x.name)).map((x) => ({ ...x, fetchJobs: async () => (await x.fetchJobs()).filter((j) => !off.link(j.url || j.hiddenUrl)) }));
}
/** The same page read, never asked of a switched-off board: it reads as no answer. */
export const onFeed = (fetch: FeedFetch): FeedFetch => async (url) => (offBoards().link(url) ? { status: 0, text: "" } : fetch(url));
export const onPosting = (fetch: PostingFetch): PostingFetch => async (url) => (offBoards().link(url) ? { status: 0, url, text: "" } : fetch(url));

export interface WideRun {
  sources: ScanSource[];
  maxNew: number;
  /** Runs a part of the scan in which a refused board may be read through Firecrawl. */
  within: <T>(run: () => Promise<T>) => Promise<T>;
  /** The run is over: the next one may start. Always called, whatever happened in between. */
  end: () => void;
  /** The run in counts, for the log. No company is named. */
  said: () => string;
}
const PLAIN: WideRun = { sources: [], maxNew: MAX_ROLES, within: (run) => run(), end: () => undefined, said: () => "" };

/**
 * What a wide scan adds. Off, or its file of credits can't be read: a scan as it always was. One at a time: a scan asked for
 * while the daily check has the credits waits for it (holdWide), and goes without the wide part when that takes too long.
 */
export async function wideRun(dataDir: string, o: { posting?: PostingFetch; feed?: FeedFetch; site?: SiteFetch; fetch?: typeof fetch; url?: string; now?: number } = {}): Promise<WideRun> {
  if (!jobsWide()) return PLAIN;
  const held = await holdWide(dataDir, { wait: true }).catch((e) => (console.error("wide job searches not run", e), null));
  if (!held) return PLAIN;
  const { store } = held;
  const off = offBoards();
  const apiKey = process.env.FIRECRAWL_API_KEY!.trim();
  const through: Through = throughFirecrawl({ store, off, apiKey, fetch: o.fetch, url: o.url });
  let report: WideReport | null = null;
  return {
    sources: wideSources({ store, off, apiKey, now: o.now, fetch: o.fetch, url: o.url, posting: o.posting, feed: o.feed, site: o.site }, (r) => (report = r)),
    maxNew: WIDE_NEW_ROLES,
    within: (run) => withThrough(through, run),
    end: held.done,
    said: () => {
      const n = (x: Record<string, number>) => Object.entries(x).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
      const r = report as WideReport | null;
      const boards = Object.entries(through.tally).map(([k, v]) => `${k} refused ${v.needed}, read ${v.gave}, ${v.credits} credits`).join("; ") || "none refused";
      return (
        (r
          ? `wide job searches${r.first ? " (first run)" : ""}: given ${n(r.given)}; kept ${n(r.kept)}; left out ${n(r.dropped)}; LinkedIn only ${r.linkedin.found}, linked elsewhere ${r.linkedin.twin + r.linkedin.hunted}, no link to show ${r.linkedin.left}; ` +
            `waiting for their text ${r.waiting}; asked again ${r.recheck.asked}, closed ${r.recheck.closed}${r.short.length ? `; cut short: ${r.short.join(", ")}` : ""}; ${r.credits} credits. `
          : "wide job searches: no answer. ") + `Boards through Firecrawl: ${boards}. ${store.d.monthUsed} credits this month`
      );
    },
  };
}

/** On a day with no scan: what is new is bought twice a week and the shelf's oldest postings are asked about, so a scan's day has enough credits. */
export async function wideDaily(dataDir: string, posting: PostingFetch): Promise<string | null> {
  if (!jobsWide()) return null;
  // A scan has it: that scan does all of this.
  const held = await holdWide(dataDir, { wait: false });
  if (!held) return null;
  const { store } = held;
  try {
    // Before the first scan there is no shelf to ask about.
    if (store.first) return null;
    const o = { store, apiKey: process.env.FIRECRAWL_API_KEY!.trim(), posting, lost: new Set<string>() };
    const fresh = await topUp(o);
    const r = await recheckShelf(o);
    await store.save();
    return `wide job searches: ${fresh ? `${fresh.given} new for ${fresh.credits} credits, ` : ""}asked again ${r.asked}, closed ${r.closed}, no answer ${r.unanswered}`;
  } finally {
    held.done();
  }
}
