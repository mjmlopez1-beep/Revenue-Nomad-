/**
 * Who leads each function at a company, read from its own website, in the background.
 *
 * For each company with a website of its own (lib/table.ts leadersTargets): its homepage, then at
 * most PAGE_CAP more pages on the same registrable domain, chosen in this order: a leadership or
 * team page, else an about page (which often links the team page), a press or news page, and the
 * press releases linked from it whose words name an appointment. Pages come from the homepage's
 * links (the nav included), then sitemap.xml, then a few common paths (/leadership, /team,
 * /our-team, /management, /about, /about-us, /company, /press, /news). robots.txt is read once per host and every page's own path is
 * checked against it. Every request goes through lib/about/fetch.ts with all its safety checks
 * (public addresses only, redirects checked, 8 seconds, 512 KB, html only, the plain User-Agent).
 *
 * Four companies at a time, one request per host at a time, a 300 ms pause between requests on
 * one company and between a worker's companies. Results are saved in batches (lib/table.ts
 * saveLeaders), each company with its record, so a restart carries on where the last run stopped.
 * A company is read again after 30 days when nothing was found or it failed, after 90 days when
 * leaders are on file. One run at a time per process: a second call joins the first.
 *
 * Off unless RN_LEADERS=1: started by the admin button in Pilot metrics (action "leadersNow", the
 * next 200 companies or all), and once a UTC day in the background (maybeLeaders: DAILY_BATCH
 * companies, Crystal Ball's first). Not part of the weekly scan.
 *
 * A page counts as a team page read only by what it holds: two or more name-and-title cards, or a
 * leader read from its cards (a leadership page, or an About page holding the team grid). A page at
 * a team address with nobody readable on it (cut short at LEADERS_MAX_BYTES, or drawn by script) is
 * a miss (LeadersOutcome.teamMiss), never "nobody leads it". Crystal Ball says "nobody leads Sales
 * there" only from a team page read in the last KNOWN_DAYS.
 */
import { pagePast } from "../past/looks";
import { historyOn } from "../past/types";
import { hostGates } from "../about/run";
import { pageJunk } from "../about/extract";
import { fetchHomepage, fetchPageAt, fetchRobotsTxt, fetchXmlAt, registrable, robotsAllowsPath, startUrl, testAllowance, Refused, type FetchOpts, type Page } from "../about/fetch";
import { claimLeadersDay, leadersTargets, loadState, saveLeaders } from "../table";
import { isDue, settingOf } from "../schedule";
import { recruitsForOthers } from "./recruits";
import { extractLeaders, linkKind, linksOf, nameTokens, normUrl, sitemapLocs, type Candidate, type LinkKind, type Refused as NotTheirs } from "./extract";
import { sameName } from "../personName";
import { pickFunctions, pickMore, pickTop } from "./pick";
import { pageSort, peoplePage } from "./real";
import { articleLike, contactLink, onePersonsPage } from "./wide";
import { companyFactsOn, paidReaderOn, partOn } from "../facts/types";
import { readPage } from "../facts/html";
import { botWall, emptyPage, heavyPage, ownPage, plainMarkup } from "../facts/guard";
import { PAID_COMPANY_MAX, paidReader, type PaidReader } from "../facts/paid";
import { readPostings } from "../facts/postings";
import { factsIn, foldFacts, type ReadAt } from "../facts/page";
import type { FactPage } from "../facts/place";
import { DAILY_BATCH, LEADERS_MAX_BYTES, leadersEnabled, leadersProgress, NEXT_BATCH, type LeaderFn, type LeadersOutcome, type LeadersRunSummary, type LeadersTarget } from "./types";
import { withCommas } from "../withCommas";
import { doneToday, paidOk, recordedRun } from "../worker/runs";
import { noteTiers } from "../worker/meter";
import { tierCounts, tiersOn, type Tier } from "../worker/tiers";

export const CONCURRENCY = 4;
/** Pause between requests on one company, and between a worker's companies. */
export const DELAY_MS = 300;
/** Pages read per company besides the homepage. */
export const PAGE_CAP = 5;
/** Guessed addresses that are not there (a 404 or the like), read besides PAGE_CAP: each is one small request. */
export const GUESS_MISSES = 6;
const BATCH = 20;
const SAVE_EVERY_MS = 15_000;

/**
 * Common paths tried when no link or sitemap entry leads to that kind of page, each with its
 * place in the order. They rank below the pages the site links to, so a guess that misses never
 * takes the place of a press release the site names.
 */
export const GUESSES: { path: string; kind: Exclude<LinkKind, "release">; p: number }[] = [
  { path: "/leadership", kind: "team", p: 45 },
  { path: "/team", kind: "team", p: 44 },
  { path: "/our-team", kind: "team", p: 43 },
  { path: "/management", kind: "team", p: 42 },
  { path: "/about", kind: "about", p: 35 },
  { path: "/press", kind: "press", p: 33 },
  { path: "/about-us", kind: "about", p: 25 },
  { path: "/news", kind: "press", p: 23 },
  { path: "/company", kind: "about", p: 20 },
];

interface Item {
  url: string;
  kind: LinkKind | "contact";
  from: "link" | "sitemap" | "guess";
  /** A guess's place in the order. */
  p?: number;
}

/**
 * What to read next: a team or leadership page; else an about page (it often links the team
 * page); a press release whose words name an appointment; a press page. Once a team page was read,
 * about pages and more guesses wait; once a press page was read, more press pages do. Anything
 * under MIN_PRIORITY is not read at all.
 */
function priority(it: Item, st: { team: boolean; press: boolean; wide?: boolean; placed?: boolean; factPages?: number }): number {
  if (st.wide) {
    // The contact page is asked only where the company is, and only while nothing else has said it.
    if (it.kind === "contact") return st.placed ? 0 : 40;
    // The page of one person waits behind the list they are on and the About page, and says nothing once a list was read.
    if (it.kind === "team" && it.from !== "guess" && onePersonsPage(it.url)) return st.team ? 0 : 30;
    // An About page is still read after the team page, while nothing has said where the company is: that is where it stands.
    if (it.kind === "about" && it.from !== "guess" && st.team && !st.placed && !st.factPages) return 45;
  }
  if (it.from === "guess") return (it.kind === "team" || it.kind === "about") && st.team ? 0 : it.kind === "press" && st.press ? 0 : it.p ?? 0;
  const base = it.kind === "team" ? (st.team ? 20 : 100) : it.kind === "release" ? 70 : it.kind === "about" ? (st.team ? 5 : 60) : st.press ? 5 : 50;
  return base - (it.from === "sitemap" ? 5 : 0);
}
const MIN_PRIORITY = 15;
/** What a page says when the site is refusing automated readers. */
const TURNED_AWAY = /^(?:bot challenge|http 429)$/;

export interface OneOpts {
  fetch?: FetchOpts;
  delayMs?: number;
  /** When the read happens (stored as each leader's seenAt). */
  now?: string;
  /** Replaces the homepage read (tests). */
  fetchHome?: (domain: string, o: FetchOpts) => Promise<Page>;
  /** The paid page reader (lib/facts/paid.ts), only with its own switch on: asked for a page this site kept from our fetcher or drew by script. */
  paid?: PaidReader["read"];
}

/**
 * One company: its homepage and up to PAGE_CAP pages more, and the leaders on them: each function's
 * leader, and the top leader (CEO, president or founder), with the name and title the page prints
 * when it names them clearly. lib/table.ts saveLeaders decides which names may be kept.
 */
export async function leadersOne(t: LeadersTarget, o: OneOpts = {}): Promise<LeadersOutcome> {
  // A site builder's page carries its team after hundreds of KB of script: read up to LEADERS_MAX_BYTES of each page.
  const opts: FetchOpts = { ...o.fetch, maxBytes: o.fetch?.maxBytes ?? LEADERS_MAX_BYTES, allow: o.fetch?.allow ?? testAllowance() };
  const pause = () => (o.delayMs ?? DELAY_MS) > 0 ? new Promise((r) => setTimeout(r, o.delayMs ?? DELAY_MS)) : Promise.resolve();
  const res: LeadersOutcome = { companyId: t.companyId, status: "none", functions: {}, pages: 0, team: false, press: false, robots: 0 };
  let home: Page;
  try {
    home = await (o.fetchHome ?? fetchHomepage)(t.domain, opts);
  } catch (e) {
    return { ...res, status: "failed", why: e instanceof Error ? e.message.slice(0, 80) : "error" };
  }
  const own = startUrl(t.domain, opts.allow);
  let bought = 0;
  /** With the paid reader on, a page the site served and draws by script, after robots.txt allowed it. */
  const buy = async (url: string): Promise<Page | null> => {
    if (!o.paid || bought >= PAID_COMPANY_MAX) return null;
    bought++;
    const got = await o.paid(url);
    return got && { ok: true, url: got.url, host: new URL(got.url).hostname, status: 200, html: got.html, truncated: false };
  };
  /** A bot check stands where the page should be. An ordinary page that only carries the check's script is none. */
  const walled = (html: string) => pageJunk(html) === "bot challenge" && (heavyPage(html) || botWall(readPage(html)));
  /** The page came back and next to nothing is written on it. Never one the site turned Merlin away from: that is a no. */
  const drawn = (p: Page) => p.ok && !heavyPage(p.html) && !pageJunk(p.html) && /<script\b/i.test(p.html) && emptyPage(readPage(p.html));
  if (o.paid && own && drawn(home)) home = (await buy(home.ok ? home.url : own.href)) ?? home;
  if (!home.ok) return { ...res, status: home.kind, why: home.reason, robots: home.reason === "robots.txt disallows" ? 1 : 0 };
  const site = registrable(home.host);
  // A homepage that ends up on another company's site (an acquirer, a parked page) is not this company's.
  if (!own || registrable(own.hostname) !== site) return { ...res, status: "skipped", why: "redirects to another site" };
  // The people part of RN_SITE_FACTS: the wider reading of who is on a page. Its place and size parts: what the pages say of the company (lib/facts).
  const wide = partOn("people");
  const says = companyFactsOn();
  // A page built to hold the reader is not read at all.
  if (wide && heavyPage(home.html)) return { ...res, status: "skipped", why: "page too heavy" };
  if (wide) home = { ...home, html: plainMarkup(home.html) };
  // A parked domain, a bot wall or a login page holds no leaders (lib/about/extract.ts pageJunk). An ordinary page that only
  // carries a bot check's script is no wall.
  const junk = pageJunk(home.html);
  if (junk && (junk !== "bot challenge" || walled(home.html))) return { ...res, status: "skipped", why: junk };
  if (historyOn()) res.past = pagePast(t.domain, home, undefined, opts.allow);
  const firm = recruitsForOthers({ name: t.name, industry: t.industry, html: home.html });
  if (firm) res.recruits = true;
  const sameSite = (u: URL) => registrable(u.hostname) === site && (u.protocol === "http:" || u.protocol === "https:");

  // robots.txt once per host, each page's own path checked against it.
  const robots = new Map<string, Promise<string | null>>();
  const robotsCheck = async (u: URL) => {
    const key = `${u.protocol}//${u.host}`;
    let p = robots.get(key);
    if (!p) robots.set(key, (p = fetchRobotsTxt(new URL(key), opts)));
    const txt = await p;
    return !txt || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
  };
  const pageOpts: FetchOpts = { ...opts, robotsCheck };

  // Names seen on the pages, only to keep them out of the addresses stored (a press release's address often spells one).
  const names = new Set<string>();
  // Two or more name-and-title cards on one page make it a team page, whatever its address says (an About page holding the team grid).
  const TEAM_CARDS = 2;
  // The homepage gives links, never people: testimonials, customers and menus read like cards there (lib/leaders/real.ts).
  const cands: Candidate[] = [];
  const refused: NotTheirs[] = [];
  /** The pages that showed people (normUrl), the first of them the team page read. */
  const shown: string[] = [];
  let teamUrl: string | null = null;
  let miss: LeadersOutcome["teamMiss"] | null = null;
  // A page shows people: two or more name-and-title cards, or a leader read from its cards.
  const showsPeople = (cards: number, got: Candidate[]) => cards >= TEAM_CARDS || got.some((c) => c.how === "team page");
  /** Each page found, by the page it was found on. */
  const via = new Map<string, string>();
  const seen = new Set<string>([normUrl(new URL(home.url))]);
  const queue: Item[] = [];
  const push = (url: string, kind: Item["kind"], from: Item["from"], p?: number, on = home.url) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return;
    }
    if (!sameSite(u)) return;
    const key = normUrl(u);
    if (seen.has(key)) return;
    seen.add(key);
    via.set(key, on);
    queue.push({ url: u.href, kind, from, ...(p !== undefined ? { p } : {}) });
  };
  /** A page's links into the queue. The wider reading leaves articles out ("How to build a team") and takes the contact page in. */
  const follow = (html: string, url: string, on?: string) => {
    for (const l of linksOf(html, url, sameSite, wide ? (u, text) => (contactLink(u, text) ? "contact" : null) : undefined))
      if (!wide || l.kind === "release" || l.kind === "press" || l.kind === "contact" || !articleLike(l.url, l.text)) push(l.url, l.kind, "link", undefined, on);
  };
  follow(home.html, home.url);
  /** What each page says of the company itself (lib/facts): its own pages only, never the press or a blog. */
  const facts: ReadAt[] = [];
  const factKind = (url: string, kind: Item["kind"] | "home"): FactPage | null => {
    const sort = pageSort(url);
    return kind === "home" || sort === "home" ? "home" : kind === "contact" ? "contact" : sort === "people" ? "people" : sort === "about" ? "about" : sort === "other" && kind === "about" ? "about" : null;
  };
  const readFactsOf = (html: string, url: string, kind: Item["kind"] | "home") => {
    const k = wide || says ? factKind(url, kind) : null;
    if (k && says && (wide || !heavyPage(html))) facts.push({ read: factsIn(readPage(wide ? html : ownPage(html)), { names: [t.name], site: new URL(url).hostname, kind: k, now: o.now ?? new Date().toISOString() }), url });
    return k;
  };
  const placed = () => !!t.placed || !!foldFacts(facts, "").place;
  readFactsOf(home.html, home.url, "home");
  // Its people only under a plain team heading, or named as this very company's founder: never a customer (lib/leaders/wide.ts).
  if (wide) cands.push(...extractLeaders(home.html, home.url, false, names, undefined, t.name, true, firm));

  try {
    // No team page linked from the homepage: the sitemap may list one (it is not a page read).
    if (!queue.some((q) => q.kind === "team")) {
      const sm = await fetchXmlAt(new URL("/sitemap.xml", home.url).href, pageOpts);
      if (!sm.ok && sm.reason === "robots.txt disallows") res.robots++;
      if (sm.ok)
        for (const loc of sitemapLocs(sm.body)) {
          let u: URL;
          try {
            u = new URL(loc, home.url);
          } catch {
            continue;
          }
          const kind = linkKind(u, "");
          if (kind) push(u.href, kind, "sitemap");
          if (queue.length > 60) break;
        }
      await pause();
    }
    const linked = new Set(queue.map((q) => q.kind));
    for (const g of GUESSES) if (!linked.has(g.kind)) push(new URL(g.path, home.url).href, g.kind, "guess", g.p);

    let budget = PAGE_CAP;
    let guessMisses = 0;
    const st = { team: res.team, press: false, ...(wide ? { wide, placed: placed(), factPages: 0 } : {}) };
    while (budget > 0 && queue.length) {
      queue.sort((a, b) => priority(b, st) - priority(a, st));
      if (priority(queue[0], st) < MIN_PRIORITY) break;
      const it = queue.shift()!;
      let page = await fetchPageAt(it.url, pageOpts);
      if (!page.ok && page.reason === "robots.txt disallows") {
        // Nothing was requested: it costs no page.
        res.robots++;
        continue;
      }
      // The site shows a check instead of the page, or asks for fewer visits: Merlin asks it for nothing more.
      if (page.ok ? walled(page.html) : TURNED_AWAY.test(page.reason)) break;
      await pause();
      // A page the site links to that came back with nothing: bought, with the paid reader on. Never a guess, never the press.
      if (o.paid && it.from !== "guess" && (it.kind === "team" || it.kind === "about" || it.kind === "contact") && drawn(page)) page = (await buy(it.url)) ?? page;
      // A guessed address that isn't there (a 404) costs a guess, not a page: up to GUESS_MISSES of them, so the common
      // addresses (/leadership, /team, /our-team, /management, /about, /about-us) all get their turn.
      if (!page.ok && it.from === "guess" && guessMisses < GUESS_MISSES) {
        guessMisses++;
        continue;
      }
      budget--;
      if (!page.ok) continue;
      // A page that redirected off the company's own site is not read.
      if (!sameSite(new URL(page.url))) continue;
      if (wide) {
        if (heavyPage(page.html)) continue;
        page = { ...page, html: plainMarkup(page.html) };
      }
      res.pages++;
      const about = readFactsOf(page.html, page.url, it.kind);
      if (wide) Object.assign(st, { placed: placed(), factPages: (st.factPages ?? 0) + (about === "about" ? 1 : 0) });
      if (it.kind === "contact") continue;
      if (it.kind === "press" || it.kind === "release") st.press = res.press = true;
      if (normUrl(new URL(page.url)) !== normUrl(new URL(it.url))) via.set(normUrl(new URL(page.url)), via.get(normUrl(new URL(it.url))) ?? home.url);
      const cards = { cards: 0, refused };
      const got = extractLeaders(page.html, page.url, it.kind === "release", names, cards, t.name, wide, firm);
      // Its people count only on a page of the company's people: "a team page" is never a homepage or a product page.
      const theirs = peoplePage(page.url, page.html);
      cands.push(...got);
      // A team page is read only when it shows people. One at a team address with nobody on it (cut short, drawn by
      // script) is a miss: never "nobody leads it", and the next team page in the queue still gets its turn.
      if (theirs && it.kind !== "release" && showsPeople(cards.cards, got)) {
        shown.push(normUrl(new URL(page.url)));
        if (it.kind === "team" || cards.cards >= TEAM_CARDS) {
          st.team = res.team = true;
          teamUrl ??= page.url;
        }
      } else if (theirs && it.kind === "team" && !miss) miss = { url: page.url, why: page.truncated ? "too large" : "no names" };
      follow(page.html, page.url, page.url);
    }
  } catch (e) {
    if (e instanceof Refused) return { ...res, status: "skipped", why: e.message };
    return { ...res, status: "failed", why: e instanceof Error ? e.message.slice(0, 80) : "error" };
  }
  // An address that spells a name is never kept: the page that linked to it is (a press index, the homepage).
  const spellsName = (u: string) => {
    let path = new URL(u).pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      /* as it is */
    }
    return nameTokens(path.replace(/[-_/.+]+/g, " ")).some((w) => names.has(w));
  };
  const safeUrl = (u: string) => {
    let cur = u;
    for (let k = 0; k < 8 && spellsName(cur); k++) cur = via.get(normUrl(new URL(cur))) ?? new URL("/", home.url).href;
    return spellsName(cur) ? new URL("/", home.url).href : cur;
  };
  // `url` never spells a name; `page`, the very page a person was read on, goes out only with their name.
  const kept = cands.map((c) => ({ ...c, page: c.url, url: safeUrl(c.url) }));
  res.shown = [...new Set(shown)];
  if (res.team && teamUrl) res.teamUrl = safeUrl(teamUrl);
  else if (miss) res.teamMiss = { ...miss, url: safeUrl(miss.url) };
  const seenAt = o.now ?? new Date().toISOString();
  res.functions = pickFunctions(kept, seenAt);
  const top = pickTop(kept, seenAt);
  if (top) res.top = top;
  if (wide) {
    const more = pickMore(kept, res.functions, top, seenAt);
    if (more.length) res.more = more;
  }
  if (facts.length) {
    const said = foldFacts(facts.map((f) => ({ ...f, url: safeUrl(f.url) })), seenAt);
    if (Object.keys(said).length) res.facts = said;
  }
  // Whoever these pages do name with a job of their own is nobody's mistake.
  const wrong = refused.filter((r) => !cands.some((c) => c.name && sameName(c.name, r.name)));
  if (wrong.length) res.refused = wrong;
  res.status = Object.keys(res.functions).length ? "found" : "none";
  if (res.status === "none") res.why = "no leaders found";
  return res;
}

export interface RunOpts {
  fetch?: FetchOpts;
  /** "next": the next NEXT_BATCH companies (the default), "all": every company due. */
  scope?: "next" | "all";
  /** Read at most this many (overrides the scope's count; tests). */
  limit?: number;
  delayMs?: number;
  concurrency?: number;
  now?: () => string;
  fetchHome?: (domain: string, o: FetchOpts) => Promise<Page>;
  /** The paid page reader's own fetch (tests). */
  paidFetch?: typeof fetch;
  onBatch?: (run: LeadersRunSummary) => void;
}

const flight = globalThis as { __merlinLeadersFlight?: Promise<LeadersRunSummary> | null };

const kindCounts = (fns: Record<string, LeaderFn>) => {
  const all = Object.values(fns);
  return { functions: all.length, fractional: all.filter((l) => l.kind === "fractional" || l.kind === "interim").length, fullTime: all.filter((l) => l.kind === "full-time").length };
};

/* ---------- the daily background read ---------- */

/** The daily read's default hour (UTC), apart from the radar's 13:00 (lib/schedule.ts JOB_DEFAULTS). */
export const DAILY_HOUR_UTC = 6;
let dailyTriedAt = 0;

/**
 * Read DAILY_BATCH companies in the background on the schedule (lib/schedule.ts: each UTC day
 * from DAILY_HOUR_UTC by default; never twice in a UTC day), the most useful first (lib/table.ts
 * leadersTargets: a company on a member's Crystal Ball, one members said has a full-time leader,
 * one in a member's Ideal Fractional Profile, then the rest, never read before ahead of read
 * longest ago), each re-read after REFRESH_DAYS. The same polite reading as the admin's run
 * (four at a time, one request per host, the pauses, robots.txt, every fetch check). Called by the
 * scheduler and on page loads, so it stays cheap: at most one look every 10 minutes. Only with
 * RN_LEADERS=1; RN_LEADERS_DAILY=0 keeps the admin button and turns the schedule off.
 */
export async function maybeLeaders(nowMs = Date.now()): Promise<boolean> {
  if (!leadersEnabled() || process.env.RN_LEADERS_DAILY === "0" || flight.__merlinLeadersFlight || nowMs - dailyTriedAt < 10 * 60_000) return false;
  const now = new Date(nowMs);
  const s = await loadState();
  if (!isDue(settingOf(s.schedule, "leaders"), Date.parse(s.leadersDaily?.at ?? ""), nowMs)) return false;
  dailyTriedAt = nowMs;
  // With tiers on, DAILY_BATCH is the day's cap across every run that day (Run now included).
  const limit = tiersOn() ? Math.max(0, DAILY_BATCH - doneToday(s, "leaders", nowMs)) : DAILY_BATCH;
  if (!limit) return false;
  if (!(await claimLeadersDay(now.toISOString()))) return false;
  void runLeaders({ scope: "next", limit }).catch((e) => console.error("leaders daily run failed", e));
  return true;
}

/** Run once over the companies that are due. A second call while one runs gets the same run. */
export function runLeaders(o: RunOpts = {}): Promise<LeadersRunSummary> {
  // Recorded for Data operations (lib/worker/runs.ts): start, end, items, failures, pages fetched.
  flight.__merlinLeadersFlight ??= recordedRun("leaders", async () => {
    const now = o.now ?? (() => new Date().toISOString());
    const t0 = Date.now();
    const scope = o.scope ?? "next";
    const run: LeadersRunSummary = { startedAt: now(), endedAt: null, scope, total: 0, done: 0, read: 0, found: 0, none: 0, skipped: 0, failed: 0, robots: 0, pages: 0, team: 0, press: 0, functions: 0, fractional: 0, fullTime: 0, named: 0 };
    leadersProgress.running = true;
    leadersProgress.run = run;
    try {
      const gate = hostGates();
      const fetchOpts: FetchOpts = { ...o.fetch, hostGate: o.fetch?.hostGate ?? gate };
      // What the open postings say of the seat and the company goes first (RN_SITE_FACTS=1, lib/facts/postings.ts): where a company is decides who may be named there.
      if (partOn("pay") || companyFactsOn()) await readPostings({ fetch: fetchOpts, now, ...(o.delayMs !== undefined ? { delayMs: o.delayMs } : {}) }).catch((e) => console.error("postings: the run failed", e));
      let targets = await leadersTargets(run.startedAt);
      const cap = o.limit ?? (scope === "next" ? NEXT_BATCH : undefined);
      if (cap !== undefined) targets = targets.slice(0, Math.max(0, cap));
      run.total = targets.length;
      if (tiersOn()) noteTiers(tierCounts(targets, (t) => (t.tier ?? 5) as Tier));
      const delay = o.delayMs ?? DELAY_MS;
      // The paid page reader, only behind its own switch and the month's budget (lib/facts/paid.ts).
      const paid = paidReaderOn() ? paidReader({ apiKey: process.env.FIRECRAWL_API_KEY!, allowed: () => paidOk("discretionary"), ...(o.paidFetch ? { fetch: o.paidFetch } : {}) }) : null;
      let pending: LeadersOutcome[] = [];
      let lastSave = Date.now();
      let saving: Promise<void> = Promise.resolve();
      const save = () => {
        if (!pending.length) return saving;
        const batch = pending;
        pending = [];
        lastSave = Date.now();
        saving = saving.then(async () => {
          let saved: LeadersOutcome[] = batch;
          try {
            // The run's counts are only moved on once a batch is stored.
            await saveLeaders(batch, null, now());
          } catch (e) {
            console.error("leaders: saving a batch failed", e);
            saved = batch.map((x) => ({ ...x, status: "failed" as const, functions: {}, named: 0 }));
          }
          for (const x of saved) {
            run.done++;
            run[x.status]++;
            if (x.status === "found" || x.status === "none") run.read++;
            run.robots += x.robots && x.why === "robots.txt disallows" ? 1 : 0;
            run.pages += x.pages;
            run.team += x.team ? 1 : 0;
            run.press += x.press ? 1 : 0;
            const k = kindCounts(x.functions);
            run.functions += k.functions;
            run.fractional += k.fractional;
            run.fullTime += k.fullTime;
            // Named leaders kept: what saveLeaders let stay (a United States company, nobody who asked to be removed).
            run.named = (run.named ?? 0) + (x.named ?? 0);
          }
          await saveLeaders([], run, now()).catch((e) => console.error("leaders: saving the run failed", e));
          o.onBatch?.({ ...run });
        });
        return saving;
      };
      let next = 0;
      const worker = async () => {
        while (next < targets.length) {
          const t = targets[next++];
          // The read first, then the list: a save swaps the list while a read is on its way.
          const read = await leadersOne(t, { fetch: fetchOpts, delayMs: delay, now: now(), fetchHome: o.fetchHome, ...(paid ? { paid: paid.read } : {}) });
          pending.push(read);
          if (pending.length >= BATCH || Date.now() - lastSave >= SAVE_EVERY_MS) void save();
          if (delay > 0 && next < targets.length) await new Promise((r) => setTimeout(r, delay));
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency ?? CONCURRENCY, targets.length || 1)) }, worker));
      await save();
      await saving;
      run.endedAt = now();
      if (paid) console.log(`paid pages: ${paid.used.asked} asked, ${paid.used.read} read, ${paid.used.credits} credits`);
      await saveLeaders([], run, run.endedAt).catch((e) => console.error("leaders: saving the run failed", e));
      console.log(
        `leaders: ${withCommas(run.total)} companies, read ${run.read}, found ${run.found}, ${run.functions} functions (${run.fractional} fractional or interim, ${run.fullTime} full-time), ${run.named ?? 0} named leaders kept, skipped ${run.skipped}, failed ${run.failed}, ${run.pages} pages, ${((Date.now() - t0) / 1000).toFixed(1)}s`,
      );
      return { ...run };
    } finally {
      leadersProgress.running = false;
      flight.__merlinLeadersFlight = null;
    }
  }, (r) => ({ done: r.done, failed: r.failed, read: r.read, got: r.found }), () => ({ done: leadersProgress.run?.done ?? 0, failed: leadersProgress.run?.failed ?? 0 }));
  return flight.__merlinLeadersFlight;
}
