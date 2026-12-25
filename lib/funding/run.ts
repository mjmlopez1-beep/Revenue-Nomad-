/**
 * The funding runs (server only): SEC Form D filings matched to companies on Merlin, kept as raises
 * (State.funding.raises, one per offering) for the company record, the filters, Pilot metrics and
 * Crystal Ball (lib/radar/sources/funding.ts reads back the recent ones).
 *
 * Two runs, one at a time (a second call while one goes joins it, or is skipped when it is the other):
 *
 * The history backfill (runBackfill), once after deploy with RN_FUNDING=1, then weekly for a new quarter:
 *   1. SEC's listing of the quarterly Form D data sets (DATASETS_PAGE), and each quarter of the last
 *      three years not read yet, oldest first: its zip (one request), its three tables
 *      (lib/funding/datasets.ts), matched per offering (lib/funding/backfill.ts processQuarter);
 *      kept after each quarter, so a restart carries on from the next one (State.funding.backfill);
 *   2. then the filing days since the last quarter in the data sets, through the daily indexes as
 *      the daily run reads them (step 1 to 4 below), so the months SEC hasn't put in a data set yet
 *      are read too. A step that stops on an error is tried again after 6 hours.
 *
 * The daily run (runFunding), on its schedule (lib/schedule.ts; once a UTC day from
 * FUNDING_HOUR_UTC by default), started by the scheduler's timer or a page load (maybeFunding),
 * and by "Run now" in Pilot metrics. A run that stopped on an error is tried again after 6 hours:
 *   1. the filing days of the last FUNDING_LOOKBACK_DAYS not read yet: each day's EDGAR daily form
 *      index (one request), or EDGAR full-text search when the index can't be read (EDGAR answers
 *      403 for a missing file, so a 403 on the index alone doesn't stop the run). Weekends are
 *      skipped without a request. A day with no index is done when it is over 3 days old (a
 *      holiday), else tried next run;
 *   2. each Form D or D/A's name against the companies on Merlin (lib/funding/match.ts
 *      candidateRule): only a filing a rule finds one company for is fetched (its primary_doc.xml),
 *      at most MAX_DOCS_PER_RUN a run;
 *   3. a D/A of a raise on file updates its amounts; a new filing must not be a fund or a merger,
 *      must have sold something, and must have happened inside the three years; then the place
 *      and industry (confirmFor);
 *   4. one raise per offering (never twice), with the counts for Pilot metrics. Nothing about a
 *      person is read or kept, and a company is never created from a filing.
 * Tests (RN_SCAN_TEST=1) never reach EDGAR: they pass a fetch of their own.
 */
import { loadSeed, loadState, loadStateFresh, tableInternals as T, type Seed, type State } from "../table";
import { viaWeb } from "../worker/remote";
import { recordedRun } from "../worker/runs";
import { isPlaceholderCompany } from "../scan/clean";
import { siteKey } from "../tableFields";
import {
  FUNDING_KEEP_MS, FUNDING_LOOKBACK_DAYS, FUNDING_NEW_DAYS, emptyBackfill, emptyFunding, fundingEnabled, fundingNote, fundingProgress, raiseDay,
  type FundingBackfill, type FundingQuarterCounts, type FundingRaise, type FundingRunCounts, type FundingSkip, type FundingState,
} from "./types";
import { aboutAmount, dayIndexUrl, eftsUrl, parseEfts, parseFormD, parseFormIndex, primaryDocUrl, roundOf, secBytesFetcher, secFetcher, SecRefused, type FormDListing, type SecFetch, type SecFetchBytes } from "./sec";
import { candidateRule, confirmFor, fundingIndex, type FundingIndex, type FundingTarget } from "./match";
import { keptRaises, mergeFiling, raiseFor, raisesInState, type RaiseFiling } from "./raises";
import { DATASETS_PAGE, parseDatasetListing, quarterDays, quarterOf, quartersBetween, readDatasetZip } from "./datasets";
import { processQuarter } from "./backfill";
import { isDue, settingOf } from "../schedule";
import { parseOwn } from "../ownKeys";

const DAY = 86_400_000;
/** Filing documents fetched in one daily run, at most (a few a day is normal: most names match nothing). */
export const MAX_DOCS_PER_RUN = 200;
/** Filing documents the backfill's days since the last quarter fetch, at most per step (about three months of days). */
export const MAX_DOCS_PER_GAP = 1500;
/** Full-text search pages read for one day, at most (100 a page). */
const MAX_EFTS_PAGES = 10;
/** The backfill looks for a newly posted quarter this often once it is done. */
const BACKFILL_CHECK_DAYS = 7;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

/** The companies on Merlin as matching reads them: no firm kept for review, no placeholder name. */
export function fundingTargets(seed: Seed, s: State): FundingTarget[] {
  const g = T.graph(seed, s);
  const firms = T.firmsInReview(seed, s);
  const out: FundingTarget[] = [];
  for (const c of g.companies.values()) {
    if (firms.has(c.id) || !c.name || isPlaceholderCompany(c.name)) continue;
    const geo = T.geoOf(c, s);
    out.push({ id: c.id, name: c.name, country: geo.country, region: geo.region, industry: T.live(c, s, "industry"), domain: siteKey(T.live(c, s, "website")) });
  }
  return out;
}

/** The filing days to read now: the last FUNDING_LOOKBACK_DAYS before today, oldest first, minus those done. */
export function dueDays(f: FundingState, nowMs: number, lookback = FUNDING_LOOKBACK_DAYS): string[] {
  const out: string[] = [];
  for (let i = lookback; i >= 1; i--) {
    const d = dayOf(nowMs - i * DAY);
    if (!f.days[d]) out.push(d);
  }
  return out;
}

const weekend = (day: string) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());

/** One day's Form D listings: the daily index, else full-text search. `done` false: try the day again next run. */
async function listDay(day: string, fetch: SecFetch, nowMs: number): Promise<{ listings: FormDListing[]; done: boolean; failed: boolean }> {
  // EDGAR posts no daily index on a weekend, so there is nothing to ask for.
  if (weekend(day)) return { listings: [], done: true, failed: false };
  // EDGAR's archive answers 403, not 404, for a file that isn't there (a holiday, or a day not
  // posted yet). So a 403 on the index alone doesn't mean SEC refuses us: full-text search for the
  // day decides, and a 403 there does stop the run.
  const idx = await fetch(dayIndexUrl(day)).catch((e) => {
    if (e instanceof SecRefused) return { status: 403, text: "" };
    throw e;
  });
  if (idx.status === 200) return { listings: parseFormIndex(idx.text), done: true, failed: false };
  // No index (yet): a weekend or a holiday has none; a recent weekday may not be posted yet.
  if (idx.status === 404) {
    const done = weekend(day) || nowMs - noon(day) > 3 * DAY;
    return { listings: [], done, failed: false };
  }
  // The index couldn't be read: full-text search for the day instead.
  const listings: FormDListing[] = [];
  for (let page = 0; page < MAX_EFTS_PAGES; page++) {
    const r = await fetch(eftsUrl(day, page * 100));
    let body: unknown = null;
    try {
      body = r.status === 200 ? parseOwn(r.text) : null;
    } catch {
      body = null;
    }
    const parsed = parseEfts(body);
    if (!parsed) return { listings: [], done: false, failed: true };
    listings.push(...parsed.listings);
    if ((page + 1) * 100 >= parsed.total || !parsed.listings.length) break;
  }
  // Nothing found for a weekday whose index is missing: a holiday when it's over 3 days old,
  // else maybe not posted yet, so try the day again next run.
  if (!listings.length && nowMs - noon(day) <= 3 * DAY) return { listings, done: false, failed: false };
  return { listings, done: true, failed: false };
}

interface DaysCtx {
  fetch: SecFetch;
  nowMs: number;
  nowIso: string;
  idx: FundingIndex;
  raises: FundingRaise[];
  counts: FundingRunCounts;
  maxDocs: number;
  via: FundingRaise["via"];
  /** Raises this run started. */
  added: FundingRaise[];
}

/** Read these filing days (step 1 to 4 of the daily run). Returns the days read in full. Throws SecRefused. */
async function readDays(days: string[], x: DaysCtx): Promise<string[]> {
  const { counts } = x;
  const skip = (why: FundingSkip) => void (counts.unmatched[why] = (counts.unmatched[why] ?? 0) + 1);
  const doneDays: string[] = [];
  let docs = 0;
  for (const day of days) {
    const listed = await listDay(day, x.fetch, x.nowMs);
    if (listed.failed) counts.failed++;
    if (listed.done) doneDays.push(day);
    if (!listed.listings.length) continue;
    counts.days.push(day);
    // One filing can list several issuers, and full-text search repeats none: one line per issuer and filing.
    const lines = [...new Map(listed.listings.map((l) => [`${l.accession}:${l.cik}`, l])).values()];
    for (const l of lines) {
      counts.filings++;
      if (x.raises.some((r) => r.accessions.includes(l.accession))) {
        skip("duplicate");
        continue;
      }
      const cand = candidateRule({ name: l.name }, x.idx);
      if ("skip" in cand) {
        skip(l.form !== "D" && cand.skip === "no-company" ? "amendment" : cand.skip);
        continue;
      }
      if (docs >= x.maxDocs) {
        // Past this run's limit: the day is read again next run.
        const i = doneDays.indexOf(day);
        if (i >= 0) doneDays.splice(i, 1);
        break;
      }
      docs++;
      const r = await x.fetch(primaryDocUrl(l.cik, l.accession));
      const form = r.status === 200 ? parseFormD(r.text) : null;
      if (!form) {
        counts.failed += r.status === 200 ? 0 : 1;
        skip("unreadable");
        continue;
      }
      counts.read++;
      const c = cand.company;
      const filing: RaiseFiling = { companyId: c.id, rule: cand.rule, fileNum: "", accession: l.accession, previousAccession: form.previousAccession ?? null, filed: l.filed, firstSale: form.firstSale, sold: form.sold, offered: form.offered, round: roundOf(form), industry: form.industry };
      // A filing of a raise on file: a D/A updates its amounts; a new D with the same first sale is the same raise filed again.
      const onFile = raiseFor(x.raises, filing);
      if (onFile) {
        mergeFiling([onFile], { ...filing, companyId: onFile.companyId, rule: onFile.rule }, x.nowIso, x.via);
        if (form.amendment) counts.updated = (counts.updated ?? 0) + 1;
        else skip("duplicate");
        continue;
      }
      if (form.isFund) {
        skip("fund");
        continue;
      }
      if (form.combination) {
        skip("business-combination");
        continue;
      }
      if (!((form.sold ?? 0) > 0)) {
        skip("no-amount");
        continue;
      }
      if (x.nowMs - noon(form.firstSale ?? l.filed) > FUNDING_KEEP_MS) {
        skip("old-sale");
        continue;
      }
      const why = confirmFor(c, form, cand.rule);
      if (why) {
        skip(why);
        continue;
      }
      if (mergeFiling(x.raises, filing, x.nowIso, x.via) === "added") {
        x.added.push(x.raises[x.raises.length - 1]);
        counts.matched++;
      }
    }
  }
  return doneDays;
}

export interface FundingRun {
  ran: boolean;
  counts: FundingRunCounts | null;
  /** Raises this run started. */
  events: FundingRaise[];
}

let flight: { kind: "daily" | "backfill"; p: Promise<unknown> } | null = null;
let triedAt = 0;
let backfillTriedAt = 0;

/** One funding run at a time: a second call of the same kind joins the first; of the other kind it is skipped (null). */
function exclusive<R>(kind: "daily" | "backfill", fn: () => Promise<R>): Promise<R> | null {
  if (flight) return flight.kind === kind ? (flight.p as Promise<R>) : null;
  const p = (async () => {
    try {
      if (kind === "backfill") fundingProgress.backfill = true;
      return await fn();
    } finally {
      flight = null;
      fundingProgress.backfill = false;
    }
  })();
  flight = { kind, p };
  return p;
}

const emptyCounts = (nowIso: string): FundingRunCounts => ({ at: nowIso, days: [], filings: 0, read: 0, matched: 0, unmatched: {}, failed: 0 });

/**
 * One daily run (see the file's note). `fetch` and `now` are for tests and the dry run; `dryRun`
 * keeps nothing (it returns what it would keep).
 */
export function runFunding(opts: { fetch?: SecFetch; now?: string; dryRun?: boolean; lookback?: number } = {}): Promise<FundingRun> {
  // Recorded for Data operations (lib/worker/runs.ts), but never a dry run (it keeps nothing).
  const go = () => (opts.dryRun ? run(opts) : recordedRun("funding", () => run(opts), (r) => ({ done: r.counts?.read ?? 0, failed: r.counts?.failed ?? 0, read: r.counts?.read ?? 0, got: r.counts?.matched ?? 0, ...(r.counts?.error ? { stopped: r.counts.error } : {}) })));
  return exclusive("daily", go) ?? Promise.resolve({ ran: false, counts: null, events: [] });
}

/** The daily run's result, stored (in the web process: lib/worker/remote.ts viaWeb). */
export const saveFundingRun = viaWeb("saveFundingRun", (x: { nowIso: string; nowMs: number; doneDays: string[]; raises: FundingRaise[]; counts: FundingRunCounts }): Promise<void> =>
  T.mutate((d) => {
    const { nowIso, nowMs, doneDays, raises, counts } = x;
    const f = (d.funding ??= emptyFunding());
    f.lastRunAt = nowIso;
    f.lastRunDay = dayOf(nowMs);
    for (const day of doneDays) f.days[day] = nowIso;
    for (const k of Object.keys(f.days)) if (nowMs - noon(k) > 30 * DAY) delete f.days[k];
    f.raises = raises;
    f.events = [];
    f.last = counts;
    f.totals.filings += counts.filings;
    f.totals.read += counts.read;
    f.totals.matched += counts.matched;
    for (const [k, n] of Object.entries(counts.unmatched)) f.totals.unmatched[k as FundingSkip] = (f.totals.unmatched[k as FundingSkip] ?? 0) + (n ?? 0);
  }),
);

/** A backfill step, stored (in the web process). */
export const saveFundingBackfill = viaWeb("saveFundingBackfill", (x: { raises: FundingRaise[]; backfill: FundingBackfill }): Promise<void> =>
  T.mutate((d) => {
    const f = (d.funding ??= emptyFunding());
    f.raises = x.raises;
    f.events = [];
    f.backfill = structuredClone(x.backfill);
  }),
);

async function run(opts: { fetch?: SecFetch; now?: string; dryRun?: boolean; lookback?: number }): Promise<FundingRun> {
  const nowMs = Date.parse(opts.now ?? "") || Date.now();
  const nowIso = new Date(nowMs).toISOString();
  // Tests never reach EDGAR.
  if (!opts.fetch && process.env.RN_SCAN_TEST === "1") return { ran: false, counts: null, events: [] };
  const fetch = opts.fetch ?? secFetcher();
  // The state as the web process last wrote it (the worker's copy is read again here, lib/table.ts loadStateFresh).
  const [seed, s] = await Promise.all([loadSeed(), loadStateFresh()]);
  const f0 = s.funding ?? emptyFunding();
  const raises = raisesInState(f0);
  const counts = emptyCounts(nowIso);
  await T.graphSliced(seed, s); // kept, so the targets read it ready made
  const ctx: DaysCtx = { fetch, nowMs, nowIso, idx: fundingIndex(fundingTargets(seed, s)), raises, counts, maxDocs: MAX_DOCS_PER_RUN, via: "daily", added: [] };
  let doneDays: string[] = [];
  try {
    doneDays = await readDays(dueDays(f0, nowMs, opts.lookback), ctx);
  } catch (e) {
    counts.error = e instanceof SecRefused ? e.message : `stopped: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
  }
  if (!counts.error && counts.failed && !doneDays.length && !counts.filings) counts.error = "no filing listing could be read";

  if (!opts.dryRun) await saveFundingRun({ nowIso, nowMs, doneDays, raises: keptRaises(raises, nowMs, FUNDING_KEEP_MS), counts });
  console.log(
    `funding: ${counts.days.length} filing days, ${counts.filings} Form D filings, ${counts.read} read, ${counts.matched} matched, ${counts.updated ?? 0} amendments of raises on file, ` +
      `unmatched ${Object.entries(counts.unmatched).map(([k, n]) => `${k} ${n}`).join(", ") || "none"}, ${counts.failed} failed${counts.error ? `, ${counts.error}` : ""}`,
  );
  return { ran: true, counts, events: ctx.added };
}

/* ---------- the history backfill ---------- */

export interface BackfillRun {
  ran: boolean;
  /** The quarters read in this run, with their counts. */
  quarters: Record<string, FundingQuarterCounts>;
  /** The days since the last quarter, read through the daily indexes. */
  gap: FundingRunCounts | null;
  /** Quarters of the last three years SEC lists, and those still to read after this run. */
  wanted: string[];
  left: string[];
  done: boolean;
  error?: string;
  /** The raises as they stand after this run (a dry run's too). */
  raises: FundingRaise[];
}

/**
 * The history backfill (see the file's note). `fetch` (pages), `bytes` (zips) and `now` are for
 * tests and local runs; `maxQuarters` stops after that many quarters (the rest next time);
 * `dryRun` keeps nothing; `gap: false` leaves the days since the last quarter for later.
 */
export function runBackfill(opts: { fetch?: SecFetch; bytes?: SecFetchBytes; now?: string; dryRun?: boolean; maxQuarters?: number; gap?: boolean } = {}): Promise<BackfillRun> {
  const go = () =>
    opts.dryRun
      ? backfill(opts)
      : recordedRun("funding-backfill", () => backfill(opts), (r) => ({ done: Object.values(r.quarters).reduce((n, q) => n + (q.filings ?? 0), 0) + (r.gap?.read ?? 0), failed: r.gap?.failed ?? 0, ...(r.error ? { stopped: r.error } : {}) }));
  return exclusive("backfill", go) ?? Promise.resolve({ ran: false, quarters: {}, gap: null, wanted: [], left: [], done: false, raises: [] });
}

async function backfill(opts: { fetch?: SecFetch; bytes?: SecFetchBytes; now?: string; dryRun?: boolean; maxQuarters?: number; gap?: boolean }): Promise<BackfillRun> {
  const nowMs = Date.parse(opts.now ?? "") || Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const none: BackfillRun = { ran: false, quarters: {}, gap: null, wanted: [], left: [], done: false, raises: [] };
  if ((!opts.fetch || !opts.bytes) && process.env.RN_SCAN_TEST === "1") return none;
  const fetch = opts.fetch ?? secFetcher();
  const bytes = opts.bytes ?? secBytesFetcher();
  const [seed, s] = await Promise.all([loadSeed(), loadStateFresh()]);
  const f0 = s.funding ?? emptyFunding();
  const b = structuredClone(f0.backfill ?? emptyBackfill());
  b.startedAt ??= nowIso;
  const raises = raisesInState(f0);
  await T.graphSliced(seed, s);
  const idx = fundingIndex(fundingTargets(seed, s));
  const out: BackfillRun = { ...none, ran: true, raises };
  const save = async () => {
    if (opts.dryRun) return;
    b.lastStepAt = nowIso;
    await saveFundingBackfill({ raises: keptRaises(raises, nowMs, FUNDING_KEEP_MS), backfill: b });
  };
  try {
    // 1. The quarters SEC lists, inside the three years (the quarter we are in is never posted yet).
    const page = await fetch(DATASETS_PAGE);
    const listing = page.status === 200 ? parseDatasetListing(page.text) : new Map<string, string>();
    if (!listing.size) throw new Error("the list of Form D data sets could not be read");
    const today = dayOf(nowMs);
    out.wanted = quartersBetween(dayOf(nowMs - FUNDING_KEEP_MS), today).filter((q) => q !== quarterOf(today) && listing.has(q));
    const todo = out.wanted.filter((q) => !b.quarters[q]);
    for (const q of todo.slice(0, opts.maxQuarters ?? todo.length)) {
      const z = await bytes(listing.get(q)!);
      if (z.status !== 200 || !z.body.length) throw new Error(`the ${q} data set could not be read (${z.status})`);
      const filings = readDatasetZip(z.body);
      if (!filings.length) throw new Error(`the ${q} data set had no filings in it`);
      const counts = processQuarter(filings, idx, raises, nowMs, nowIso);
      b.quarters[q] = counts;
      out.quarters[q] = counts;
      delete b.error;
      await save();
      console.log(`funding backfill: ${q}, ${counts.filings} filings, ${counts.offerings} offerings, ${counts.matched} matched`);
    }
    out.left = out.wanted.filter((q) => !b.quarters[q]);
    // 2. The filing days since the last quarter read, through the daily indexes (a day the new daily run read already is skipped).
    const lastQ = Object.keys(b.quarters).sort().pop();
    if (!out.left.length && lastQ && opts.gap !== false) {
      const from = Date.parse(`${quarterDays(lastQ).to}T12:00:00Z`) + DAY;
      const days: string[] = [];
      for (let t = from; t < nowMs - DAY / 2 && days.length < 120; t += DAY) {
        const d = dayOf(t);
        const dailyAt = f0.days[d];
        if (!b.gapDays[d] && !(dailyAt && b.startedAt && dailyAt >= b.startedAt)) days.push(d);
      }
      if (days.length) {
        const counts = emptyCounts(nowIso);
        out.gap = counts;
        const added: FundingRaise[] = [];
        const done = await readDays(days, { fetch, nowMs, nowIso, idx, raises, counts, maxDocs: MAX_DOCS_PER_GAP, via: "history", added });
        for (const d of done) b.gapDays[d] = nowIso;
        for (const k of Object.keys(b.gapDays)) if (k <= quarterDays(lastQ).to) delete b.gapDays[k];
        if (counts.error) throw new Error(counts.error);
      }
    }
    b.checkedAt = nowIso;
    out.done = !out.left.length;
    if (out.done && !b.doneAt) b.doneAt = nowIso;
  } catch (e) {
    out.error = (e instanceof SecRefused ? e.message : `stopped: ${e instanceof Error ? e.message : String(e)}`).slice(0, 200);
    b.error = out.error;
  }
  await save();
  console.log(`funding backfill: ${Object.keys(out.quarters).length} quarters read now, ${out.left.length} left${out.gap ? `, ${out.gap.days.length} days since the last quarter, ${out.gap.matched} matched` : ""}${out.error ? `, ${out.error}` : ""}`);
  return out;
}

/** Whether a run is going in this process (Pilot metrics' Automatic jobs). */
export const fundingRunning = () => flight !== null;

/** The backfill is due: never run, not done (6 hours after an error), or done and a week since it looked for a new quarter. */
export function backfillDue(f: FundingState | undefined, nowMs: number): boolean {
  const b = f?.backfill;
  if (!b) return true;
  const last = Date.parse(b.lastStepAt ?? "") || 0;
  if (b.error) return nowMs - last > 6 * 60 * 60_000;
  if (!b.doneAt) return nowMs - last > 10 * 60_000;
  return nowMs - (Date.parse(b.checkedAt ?? "") || 0) > BACKFILL_CHECK_DAYS * DAY;
}

/**
 * Start a run in the background when one is due (never awaited, so no request waits on EDGAR):
 * with RN_FUNDING=1, the history backfill first (backfillDue), else the daily run on its schedule
 * (lib/schedule.ts: each day from FUNDING_HOUR_UTC by default), or when the last run stopped on an
 * error over 6 hours ago. Called by the scheduler and on page loads: at most one try in 10 minutes
 * for the backfill and an hour for the daily run.
 */
export async function maybeFunding(nowMs = Date.now()): Promise<boolean> {
  if (!fundingEnabled() || flight) return false;
  const s = await loadState();
  const f = s.funding;
  const st = settingOf(s.schedule, "funding");
  if (st.every !== "off" && backfillDue(f, nowMs) && nowMs - backfillTriedAt >= 10 * 60_000) {
    backfillTriedAt = nowMs;
    void runBackfill().catch((e) => console.error("funding backfill failed", e));
    return true;
  }
  if (nowMs - triedAt < 60 * 60_000) return false;
  const last = Date.parse(f?.lastRunAt ?? "");
  const retry = st.every !== "off" && !!f?.last?.error && nowMs - last > 6 * 60 * 60_000 && new Date(nowMs).getUTCHours() >= st.hourUtc;
  if (!retry && !isDue(st, last, nowMs)) return false;
  triedAt = nowMs;
  void runFunding().catch((e) => console.error("funding run failed", e));
  return true;
}

/**
 * The raises recorded after `sinceMs` and by `nowMs`, at these companies, that happened in the last
 * FUNDING_NEW_DAYS: what the radar and the alerts read as news (lib/radar/sources/funding.ts). An
 * older raise the backfill found is a company fact, never news. `on` is the day it happened,
 * `amount` "about $5M", `note` "SEC filing, Nov 2026", `history` true when the backfill found it.
 */
export async function storedFundingEvents(opts: { sinceMs: number; nowMs: number; companies: { id: string }[] }): Promise<
  { companyId: string; at: string; on: string; round: string | null; amount: string | null; source: string; note: string; history: boolean }[]
> {
  const f = (await loadState()).funding;
  if (!f) return [];
  const raises = raisesInState(f);
  if (!raises.length) return [];
  const ids = new Set(opts.companies.map((c) => c.id));
  return raises
    .filter((r) => {
      const at = Date.parse(r.at);
      const on = noon(raiseDay(r));
      return ids.has(r.companyId) && at > opts.sinceMs && at <= opts.nowMs && on <= opts.nowMs + DAY && opts.nowMs - on <= FUNDING_NEW_DAYS * DAY;
    })
    .map((r) => ({
      companyId: r.companyId,
      at: r.at,
      on: raiseDay(r),
      round: r.round,
      amount: r.sold != null ? aboutAmount(r.sold) : r.about ?? null,
      source: r.source,
      note: fundingNote(raiseDay(r)),
      history: r.via === "history",
    }));
}
