/**
 * The open postings Merlin follows, each read once for what it says beyond its board's card (RN_SITE_FACTS=1): the hours,
 * the pay, the title it reports to, and where the company is, how big, and what it does (lib/facts/posting.ts).
 *
 * The first step of the nightly leaders run (lib/leaders/run.ts): at most POSTINGS_NIGHT_MAX postings and POSTINGS_BUDGET_MS,
 * companies that matter to a member first, newest postings next. Read with the same fetcher as every company page
 * (lib/about/fetch.ts): robots.txt, one request per host at a time, a pause between them, bounded in size and time.
 * Nobody's profile and no job site that asks for a sign-in is opened.
 */
import { fetchPageAt, fetchRobotsTxt, robotsAllowsPath, testAllowance, type FetchOpts, type Page } from "../about/fetch";
import { pageJunk } from "../about/extract";
import { postingTargets, savePostings } from "../table";
import { withCommas } from "../withCommas";
import { heavyPage, ownPage } from "./guard";
import { postingFacts } from "./posting";
import { companyFactsOn, partOn, type PostingOutcome, type PostingTarget } from "./types";

/** Postings one night reads at most. */
export const POSTINGS_NIGHT_MAX = 150;
/** And no new one is started after this long. */
export const POSTINGS_BUDGET_MS = 10 * 60_000;
/** Results saved together. */
const BATCH = 20;
/** A posting's page is no longer than this. */
const PAGE_BYTES = 1_500_000;

export interface PostingRunOpts {
  fetch?: FetchOpts;
  limit?: number;
  /** Only roles listed for the first time in the last two days (right after a scan). */
  newOnly?: boolean;
  budgetMs?: number;
  delayMs?: number;
  concurrency?: number;
  now?: () => string;
  /** Replaces the fetch of one page (tests). */
  fetchPage?: (url: string, o: FetchOpts) => Promise<Page>;
}
export interface PostingRunSummary {
  total: number;
  read: number;
  /** Not reached, turned away, or not this posting any more. */
  missed: number;
}

/** One posting: its links in turn until one is this posting. Never throws. */
export async function onePosting(t: PostingTarget, o: PostingRunOpts = {}, robots = new Map<string, Promise<string | null>>()): Promise<PostingOutcome> {
  const opts: FetchOpts = { ...o.fetch, maxBytes: o.fetch?.maxBytes ?? PAGE_BYTES, allow: o.fetch?.allow ?? testAllowance() };
  const robotsCheck = async (u: URL) => {
    const key = `${u.protocol}//${u.host}`;
    let p = robots.get(key);
    // A robots.txt that can't be read for a safety reason refuses the page.
    if (!p) robots.set(key, (p = fetchRobotsTxt(new URL(key), opts).catch(() => "User-agent: *\nDisallow: /")));
    const txt = await p;
    return !txt || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
  };
  let why = "no link to read";
  for (const url of t.urls.slice(0, 2)) {
    try {
      const page = await (o.fetchPage ?? fetchPageAt)(url, { ...opts, robotsCheck });
      if (!page.ok) {
        why = page.reason;
        continue;
      }
      if (heavyPage(page.html)) {
        why = "page too heavy";
        continue;
      }
      const html = ownPage(page.html);
      const junk = pageJunk(html);
      const facts = junk ? null : postingFacts(html, { company: t.company, title: t.title, url: page.url, now: (o.now ?? (() => new Date().toISOString()))() });
      if (facts) return { key: t.key, url: page.url, facts };
      why = junk ?? "not this posting";
    } catch (e) {
      why = e instanceof Error ? e.message.slice(0, 80) : "error";
    }
  }
  return { key: t.key, why };
}

/** One night's postings. Does nothing with the switch off. */
export async function readPostings(o: PostingRunOpts = {}): Promise<PostingRunSummary> {
  const sum: PostingRunSummary = { total: 0, read: 0, missed: 0 };
  if (!partOn("pay") && !companyFactsOn()) return sum;
  const now = o.now ?? (() => new Date().toISOString());
  const targets = await postingTargets(o.limit ?? POSTINGS_NIGHT_MAX, now(), o.newOnly);
  sum.total = targets.length;
  if (!targets.length) return sum;
  const t0 = Date.now();
  const delay = o.delayMs ?? 300;
  const robots = new Map<string, Promise<string | null>>();
  let pending: PostingOutcome[] = [];
  let saving: Promise<unknown> = Promise.resolve();
  const save = () => {
    const batch = pending;
    pending = [];
    if (batch.length) saving = saving.then(() => savePostings(batch, now())).catch((e) => console.error("postings: saving a batch failed", e));
    return saving;
  };
  let next = 0;
  const worker = async () => {
    while (next < targets.length && Date.now() - t0 < (o.budgetMs ?? POSTINGS_BUDGET_MS)) {
      const got = await onePosting(targets[next++], o, robots);
      if (got.facts) sum.read++;
      else sum.missed++;
      pending.push(got);
      if (pending.length >= BATCH) void save();
      if (delay > 0 && next < targets.length) await new Promise((r) => setTimeout(r, delay));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency ?? 4, targets.length)) }, worker));
  await save();
  console.log(`postings: ${withCommas(sum.total)} open postings to read, ${withCommas(sum.read)} read, ${withCommas(sum.missed)} not reached or no longer there`);
  return sum;
}
