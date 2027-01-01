/**
 * Funding from SEC Form D filings (lib/funding): what the state keeps, the counts Pilot metrics
 * shows, the switch, and the words the record, the filters and the connector use. Pure types and
 * functions, no Node imports, so lib/table.ts, the radar, the browser and the admin page can all
 * use this file.
 *
 * A Form D is the notice a US company files within 15 days of first selling securities in a
 * private round (Regulation D). EDGAR publishes every one, free. With RN_FUNDING=1, the history
 * backfill reads SEC's quarterly data sets for the last three years once, and the daily run reads
 * the filings of the last few days (lib/funding/run.ts); each issuer is matched to a company
 * already on Merlin, conservatively (lib/funding/match.ts), and one raise is kept per offering (an
 * original D and its amendments): the days, the exact amount sold and offered in US dollars, its
 * band, the kind of security when the filing says, and the source. Nothing else: Form D lists the
 * issuer's executives and directors, and no name of a person is ever read into the state.
 * Companies are never created from a filing. A raise older than FUNDING_NEW_DAYS is a company
 * fact, never news.
 */

/** The source every event names, on the card and in the record. */
export const FUNDING_SOURCE = "SEC filing";

/** On when RN_FUNDING=1: the daily run reads EDGAR and Crystal Ball shows its events. Off, nothing reads EDGAR. */
export const fundingEnabled = (): boolean => process.env.RN_FUNDING === "1";

/**
 * The smallest raise that is a growth signal in Crystal Ball (owner audit 2026-12-03: a $50K raise does not fund a
 * fractional VP of Sales). A smaller raise stays a fact on the company's record, never a signal.
 */
export const FUNDING_SIGNAL_MIN_USD = 1_000_000;
/**
 * The first dollar amount in words such as "about $50K", "$4.75M", "Raised about $1.2B in Nov 2026" or a band
 * "$1M–$5M" (its low end), in US dollars. Null when no amount is said.
 */
export function usdIn(text: string | null | undefined): number | null {
  const m = (text ?? "").match(/\$\s?(\d+(?:[.,]\d+)*)\s?([KMB])?\b/i);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(v)) return null;
  const unit = (m[2] ?? "").toUpperCase();
  return v * (unit === "B" ? 1e9 : unit === "M" ? 1e6 : unit === "K" ? 1e3 : 1);
}
/** A raise counts as a growth signal: its amount is at least FUNDING_SIGNAL_MIN_USD, or no amount is said (never guessed small). */
export const raiseSignals = (amount: string | null | undefined): boolean => {
  const usd = usdIn(amount);
  return usd === null || usd >= FUNDING_SIGNAL_MIN_USD;
};

/** In this process: the history backfill is running (Pilot metrics reads it). */
export const fundingProgress = { backfill: false };

/** The daily run starts on the first page load after this hour (UTC), once EDGAR has published the previous day. */
export const FUNDING_HOUR_UTC = 6;
/** Days of filings a run looks back over (each day is read once). */
export const FUNDING_LOOKBACK_DAYS = 5;

/**
 * Why a filing became no event. Counted per run and in all, for Pilot metrics.
 *   amendment             a D/A for a raise Merlin doesn't hold (its amounts update a raise on file, uncounted)
 *   no-company            no company on Merlin has the issuer's name (most filings)
 *   ambiguous             two or more companies on Merlin share the name
 *   generic-name          the name is too common to tell one company from another ("Summit", "Digital Solutions")
 *   fund                  a pooled investment fund (VC, PE, hedge, real estate fund), not an operating company
 *   business-combination  a merger or acquisition, not a raise
 *   no-amount             nothing sold yet, or no amount given
 *   old-sale              the raise happened over three years ago (its first sale, else its filing)
 *   place                 the issuer's state or country is not the company's HQ (or a one-word name with no HQ on file)
 *   industry              the filing's industry and the company's clearly differ (a real estate LLC named like a software company)
 *   duplicate             an event for this company and filing, or this first sale, is on file
 *   unreadable            the filing's document could not be read
 */
export type FundingSkip =
  | "amendment"
  | "no-company"
  | "ambiguous"
  | "generic-name"
  | "fund"
  | "business-combination"
  | "no-amount"
  | "old-sale"
  | "place"
  | "industry"
  | "duplicate"
  | "unreadable";

export const FUNDING_SKIP_WORDS: Record<FundingSkip, string> = {
  amendment: "an amendment (D/A)",
  "no-company": "no company on Merlin by that name",
  ambiguous: "more than one company by that name",
  "generic-name": "a name too common to match",
  fund: "an investment fund",
  "business-combination": "a merger or acquisition",
  "no-amount": "nothing sold yet",
  "old-sale": "a raise over three years old",
  place: "a different state or country",
  industry: "a different industry",
  duplicate: "already on file",
  unreadable: "the filing could not be read",
};

/**
 * A legacy event (State.funding.events, before raises were kept per offering): read once into
 * State.funding.raises by the next run, then cleared. Never a person's name.
 */
export interface FundingRecord {
  companyId: string;
  at: string;
  filed: string;
  firstSale: string | null;
  band: string;
  about: string;
  round: string | null;
  source: typeof FUNDING_SOURCE;
  accession: string;
}

/**
 * How a filing was matched to a company (lib/funding/match.ts), counted in Pilot metrics:
 *   name           the issuer's name is the company's, exactly (legal suffixes and EDGAR tags aside)
 *   trade-name     the name after the filing's "d/b/a" is the company's
 *   previous-name  one of the issuer's previous names (as the filing lists them) is the company's
 *   name-core      the same name once a tail like "Technologies", "Labs", "AI" or "HQ" goes, and the
 *                  company's website says the same name ("Acme" at acme.ai and "Acme AI, Inc.")
 *   website        the company's website is the issuer's name run together ("acmerobotics.com" and
 *                  "Acme Robotics, Inc."), for a name of two words or more
 */
export type FundingRule = "name" | "trade-name" | "previous-name" | "name-core" | "website";
export const FUNDING_RULES: FundingRule[] = ["name", "trade-name", "previous-name", "name-core", "website"];
export const FUNDING_RULE_WORDS: Record<FundingRule, string> = {
  name: "the exact name",
  "trade-name": "the d/b/a name",
  "previous-name": "a previous name",
  "name-core": "the name and website",
  website: "the website",
};

/**
 * One raise (one offering): an original Form D and its D/A amendments, matched to a company on
 * Merlin (State.funding.raises). The amounts are the latest the filings give, in US dollars.
 * Nothing about a person: Form D lists executives and directors, and none is ever read.
 */
export interface FundingRaise {
  /** Internal company id. */
  companyId: string;
  /** SEC's file number ("021-512345"): an offering and its amendments share it. "" when only the daily path saw it. */
  fileNum: string;
  /** Every filing of it read (the D first, then each D/A), for "never twice". */
  accessions: string[];
  /** The first filing's date (YYYY-MM-DD). */
  filed: string;
  /** The latest filing's date (an amendment's, or the first). */
  lastFiled: string;
  /** The date of first sale, when the filing gives one (YYYY-MM-DD). */
  firstSale: string | null;
  /** Total amount sold, in US dollars, as the latest filing says. Null only for a legacy event read before amounts were kept. */
  sold: number | null;
  /** Total offering amount in US dollars; null when the filing says "Indefinite". */
  offered: number | null;
  /** The amount sold as a band ("$1M–$5M"), what a locked company shows. */
  band: string;
  /** A legacy event's rounded amount ("about $2.5M"), until the data sets give its exact one. */
  about?: string;
  /** "SAFE", "convertible note", "equity", "debt", or null when the filing doesn't make it clear. */
  round: string | null;
  /** The filing's industry group ("Other Technology"), when given. */
  industry: string | null;
  rule: FundingRule;
  /** When Merlin recorded it (ISO): the radar reads raises recorded since its last run. */
  at: string;
  /** "history": from SEC's quarterly data sets (the backfill); "daily": from the day's filings. */
  via: "history" | "daily";
  source: typeof FUNDING_SOURCE;
}

/** The day a raise happened: its first sale, else its first filing. What the record, the filters and Crystal Ball date it by. */
export const raiseDay = (r: Pick<FundingRaise, "firstSale" | "filed">): string => r.firstSale ?? r.filed;

/** Raises kept: the last three years by the day they happened (FUNDING_YEARS). */
export const FUNDING_YEARS = 3;
export const FUNDING_KEEP_MS = FUNDING_YEARS * 365.25 * 86_400_000;
/** A raise is news (a Crystal Ball signal, an alert) only when it happened in the last this many days; older ones are company facts. */
export const FUNDING_NEW_DAYS = 90;
/**
 * History-derived funding signals one member gets from one radar run, at most (the backfill can
 * record dozens of recent raises at once): the best scored go, the rest stay facts on the record.
 */
export const FUNDING_HISTORY_MAX = 3;

/** The quarterly backfill's progress (State.funding.backfill): one quarter at a time, resumable. */
export interface FundingBackfill {
  /** Quarters read in full ("2025q1" -> counts). */
  quarters: Record<string, FundingQuarterCounts>;
  /** Filing days after the last quarter read through the daily indexes ("YYYY-MM-DD" -> when). */
  gapDays: Record<string, string>;
  startedAt: string | null;
  /** When every quarter of the last three years and the days since were read. Null while some are left. */
  doneAt: string | null;
  /** When the listing of quarters was last read (a new quarter is read when SEC posts it). */
  checkedAt: string | null;
  /** The last step's error, when it stopped on one (tried again in 6 hours). */
  error?: string;
  lastStepAt: string | null;
}

/** One quarter's counts, and the gap days' total. Counts only. */
export interface FundingQuarterCounts {
  at: string;
  /** Form D and D/A filings in the data set. */
  filings: number;
  /** Offerings (an original and its amendments) in the window, not funds or mergers. */
  offerings: number;
  matched: number;
  /** Matched offerings by rule. */
  rules: Partial<Record<FundingRule, number>>;
  unmatched: Partial<Record<FundingSkip, number>>;
}

export const emptyBackfill = (): FundingBackfill => ({ quarters: {}, gapDays: {}, startedAt: null, doneAt: null, checkedAt: null, lastStepAt: null });

/** One daily run's counts. `filings`: Form D and D/A filings listed for the days read. `read`: filing documents fetched and read. */
export interface FundingRunCounts {
  at: string;
  /** The filing days read in this run (YYYY-MM-DD). */
  days: string[];
  filings: number;
  read: number;
  matched: number;
  /** D/A filings that updated a raise on file (its amounts). */
  updated?: number;
  unmatched: Partial<Record<FundingSkip, number>>;
  /** Requests that failed after retries (a day left for the next run, or a document). */
  failed: number;
  /** Why the run stopped early, when it did (EDGAR refused us, or no listing could be read). */
  error?: string;
}

export interface FundingTotals {
  filings: number;
  read: number;
  matched: number;
  unmatched: Partial<Record<FundingSkip, number>>;
}

/** State.funding. */
export interface FundingState {
  lastRunAt: string | null;
  /** The UTC day of the last run. */
  lastRunDay: string | null;
  /** Filing days read in full (YYYY-MM-DD -> when), the last 30 days. */
  days: Record<string, string>;
  /** Legacy events (before raises were kept): read into `raises` by the next run, then empty. */
  events: FundingRecord[];
  /** Raises matched to companies on Merlin, one per offering, the last three years. */
  raises?: FundingRaise[];
  backfill?: FundingBackfill;
  last: FundingRunCounts | null;
  totals: FundingTotals;
}

export const emptyFunding = (): FundingState => ({ lastRunAt: null, lastRunDay: null, days: {}, events: [], raises: [], last: null, totals: { filings: 0, read: 0, matched: 0, unmatched: {} } });

/** Pilot metrics: counts only, never a company or a person. */
export interface FundingAdminStats {
  enabled: boolean;
  lastRunAt: string | null;
  last: FundingRunCounts | null;
  totals: FundingTotals;
  /** Raises recorded in the last 30 days, and the companies they are at. */
  events30: number;
  companies30: number;
  /** Raises on file, and the companies with a raise in the last 12 months and the last 3 years (by the day each happened). */
  raises: number;
  companies12m: number;
  companies3y: number;
  /** Raises on file by how they were matched. */
  rules: Partial<Record<FundingRule, number>>;
  /** The history backfill: quarters read, whether it is done, its matched and unmatched counts. Null before it starts. */
  backfill: {
    quarters: number;
    gapDays: number;
    doneAt: string | null;
    startedAt: string | null;
    error: string | null;
    running: boolean;
    offerings: number;
    matched: number;
    unmatched: Partial<Record<FundingSkip, number>>;
  } | null;
}

/** The companies with a raise that happened within `ms` before `nowMs`. */
export function companiesRaisedWithin(raises: readonly FundingRaise[] | undefined, nowMs: number, ms: number): number {
  const ids = new Set<string>();
  for (const r of raises ?? []) {
    const t = Date.parse(`${raiseDay(r)}T12:00:00Z`);
    if (Number.isFinite(t) && t <= nowMs + 86_400_000 && nowMs - t <= ms) ids.add(r.companyId);
  }
  return ids.size;
}

export function fundingAdminStats(f: FundingState | undefined, nowMs: number, running = false): FundingAdminStats {
  const x = f ?? emptyFunding();
  const raises = x.raises ?? [];
  const recent = raises.filter((e) => nowMs - Date.parse(e.at) <= 30 * 86_400_000);
  const rules: Partial<Record<FundingRule, number>> = {};
  for (const r of raises) rules[r.rule] = (rules[r.rule] ?? 0) + 1;
  const b = x.backfill;
  const unmatched: Partial<Record<FundingSkip, number>> = {};
  let matched = 0;
  let offerings = 0;
  for (const q of Object.values(b?.quarters ?? {})) {
    matched += q.matched;
    offerings += q.offerings;
    for (const [k, n] of Object.entries(q.unmatched)) unmatched[k as FundingSkip] = (unmatched[k as FundingSkip] ?? 0) + (n ?? 0);
  }
  return {
    enabled: fundingEnabled(),
    lastRunAt: x.lastRunAt,
    last: x.last,
    totals: x.totals,
    events30: recent.length,
    companies30: new Set(recent.map((e) => e.companyId)).size,
    raises: raises.length,
    companies12m: companiesRaisedWithin(raises, nowMs, 365 * 86_400_000),
    companies3y: companiesRaisedWithin(raises, nowMs, FUNDING_KEEP_MS),
    rules,
    backfill: b
      ? { quarters: Object.keys(b.quarters).length, gapDays: Object.keys(b.gapDays).length, doneAt: b.doneAt, startedAt: b.startedAt, error: b.error ?? null, running, offerings, matched, unmatched }
      : null,
  };
}

/* ---------- what the record and the cards say (pure, the browser reads these too) ---------- */

/** "$4.75M", "$450K", "$12M", "$1.2B", "$800": the amount, short, to three figures at most. */
export function raiseAmount(usd: number): string {
  const fig = (v: number) => String(Number(v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2)));
  if (usd >= 1e9) return `$${fig(usd / 1e9)}B`;
  if (usd >= 999_500) return `$${fig(usd / 1e6)}M`;
  if (usd >= 1e3) return `$${fig(usd / 1e3)}K`;
  return `$${Math.round(usd)}`;
}

const noonOf = (day: string) => Date.parse(`${day.length === 7 ? `${day}-15` : day.slice(0, 10)}T12:00:00Z`);

/** "Mar 2025" for a day (or a month). */
export function raiseMonth(day: string): string {
  const t = noonOf(day);
  return Number.isFinite(t) ? new Date(t).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "";
}

/** "13 months ago", "this month", "2 years ago": how long ago a day (or a month) was. */
export function raiseAgo(day: string, nowMs: number): string {
  const t = noonOf(day);
  if (!Number.isFinite(t)) return "";
  const a = new Date(t);
  const b = new Date(nowMs);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() - (day.length > 7 && b.getUTCDate() < a.getUTCDate() ? 1 : 0);
  if (months <= 0) return day.length > 7 && nowMs - t < 7 * 86_400_000 ? "this week" : "this month";
  if (months < 24) return `${months} ${months === 1 ? "month" : "months"} ago`;
  return `${Math.floor(months / 12)} years ago`;
}

/**
 * One raise as the record carries it (CompanyRec.funding), newest first. At a locked company the
 * exact amount and the day stay out (with them EDGAR finds the filing, and so the name): the band
 * and the month show instead.
 */
export interface CompanyFundingLine {
  /** The day it happened (first sale, else first filing), YYYY-MM-DD; YYYY-MM at a locked company. */
  on: string;
  /** "$4.75M", or the band ("$1M–$5M") at a locked company. */
  amount: string;
  /** The amount in US dollars. Left out at a locked company. */
  usd?: number;
  /** "SAFE", "equity", "convertible note", "debt", when the filing says. */
  round: string | null;
  source: typeof FUNDING_SOURCE;
}
export interface CompanyFunding {
  raises: CompanyFundingLine[];
  /** The latest raise's day (its month at a locked company): what the filters and the sort read. */
  last: string;
}

/** CompanyRec.funding from the raises at one company. Undefined when there are none. */
export function companyFunding(raises: readonly FundingRaise[], locked: boolean): CompanyFunding | undefined {
  const xs = raises.filter((r) => r.sold == null || r.sold > 0).sort((a, b) => raiseDay(b).localeCompare(raiseDay(a)));
  if (!xs.length) return undefined;
  const lines = xs.map((r): CompanyFundingLine => {
    const day = raiseDay(r);
    return locked || r.sold == null
      ? { on: locked ? day.slice(0, 7) : day, amount: r.band, round: r.round, source: FUNDING_SOURCE }
      : { on: day, amount: raiseAmount(r.sold), usd: r.sold, round: r.round, source: FUNDING_SOURCE };
  });
  return { raises: lines, last: lines[0].on };
}

/** "Raised $4.75M · Mar 2025 · SEC filing", with the kind of security when the filing says ("Raised $2M (a SAFE) · ..."). */
export function fundingLine(x: CompanyFundingLine): string {
  const what = x.round ? ` (${x.round === "equity" || x.round === "debt" ? x.round : `a ${x.round}`})` : "";
  return `Raised ${x.amount}${what} · ${raiseMonth(x.on)} · ${x.source}`;
}

/** "Last raise 13 months ago". */
export const lastRaiseWords = (f: Pick<CompanyFunding, "last">, nowMs: number) => `Last raise ${raiseAgo(f.last, nowMs)}`;

/** The company's latest raise happened in the last `months` months (12: a year, 36: three years). */
export function raisedWithin(f: Pick<CompanyFunding, "last"> | undefined, months: number, nowMs: number): boolean {
  if (!f || !months) return false;
  const t = noonOf(f.last);
  return Number.isFinite(t) && nowMs - t <= (months / 12) * 365.25 * 86_400_000 + 86_400_000;
}

/** "SEC filing, Oct 2026": the source and the filing month, as the card shows it. */
export function fundingNote(filed: string): string {
  const t = Date.parse(`${filed.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(t)) return FUNDING_SOURCE;
  return `${FUNDING_SOURCE}, ${new Date(t).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}`;
}
