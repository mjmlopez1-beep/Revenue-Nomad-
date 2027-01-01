/**
 * Fill each company's About text from its own website, in the background.
 *
 * Every company with a website and no About on file (in the seed or the state) is read once:
 * its homepage (lib/about/fetch.ts, with every safety check there) and a description out of it
 * (lib/about/extract.ts). Four at a time, at most one request per host at a time, with a short
 * pause between a worker's companies. Results are saved in batches (lib/table.ts saveAbout), each
 * company with its status, so a restart carries on where the last run stopped. Skips and failures
 * are tried again after 30 days; a filled text is read again after 90 days and replaced only when
 * the site's text changed. One run at a time per process: a second call joins the first.
 *
 * With RN_ABOUT=1 (and RN_ABOUT_SELLS not 0) the same read also says how the company sells: who it
 * sells to, its customer size, business model and sales motion (lib/about/sells.ts), from the
 * homepage and at most two pages it links to (pricing, industries or customers). Then every
 * company with a website is read, not only those with no About, and each again after 90 days.
 *
 * Started on its schedule (maybeAbout: at most DAILY_LIMIT companies, each day by default), by
 * "Run now" in Pilot metrics (action "aboutNow") and after each scan (afterScan.ts: the companies it
 * brought in first), all only with
 * RN_ABOUT=1. scripts/about-run.mts runs it once against a data folder.
 */
import { createHash } from "node:crypto";
import { saveAbout, aboutTargets, loadState, type AboutSaved } from "../table";
import { cleanText, extractAbout, pageJunk, titleOf } from "./extract";
import { marksOf, stackOf } from "./stack";
import { fetchHomepage, fetchPageAt, fetchRobotsTxt, registrable, robotsAllowsPath, startUrl, testAllowance, type FetchOpts, type Page } from "./fetch";
import { readSells, sellLinks, sellsToFromAbout, type SellPage } from "./sells";
import { RN_INDUSTRIES, SELLS_TO_MAX } from "../tableFields";
import type { AboutSiteFrom, SellFacts } from "./types";
import { ABOUT_DAILY_LIMIT, aboutEnabled, aboutProgress, type AboutOutcome, type AboutRunSummary, type AboutTarget } from "./types";
import { isDue, settingOf } from "../schedule";
import { backersOnSite, investorGraphEnabled } from "../investors/graph";
import { descendants, parseHtml, textOf } from "../investors/dom";
import { withCommas } from "../withCommas";
import { companyFactsOn } from "../facts/types";
import { noAbout } from "../facts/noAbout";
import { readPage } from "../facts/html";
import { factsIn, foldFacts, type ReadAt } from "../facts/page";
import { heavyPage, ownPage } from "../facts/guard";
import { pagePast } from "../past/looks";
import { historyOn } from "../past/types";
import { linksOf } from "../leaders/extract";
import { contactLink } from "../leaders/wide";
import { doneToday, recordedRun } from "../worker/runs";
import { noteTiers } from "../worker/meter";
import { tierCounts, tiersOn, type Tier } from "../worker/tiers";

export const CONCURRENCY = 4;
/** Pause between one worker's companies. */
export const DELAY_MS = 300;
/** Results saved together (one state write each). */
const BATCH = 20;
/** Saved at least this often while a run goes on. */
const SAVE_EVERY_MS = 15_000;

export const hashText = (t: string) => createHash("sha256").update(t).digest("base64url").slice(0, 22);

/**
 * How the company sells, from the homepage just read and at most EXTRA_PAGES more it links to (a
 * pricing page, an industries or customers page), through the same fetcher: the site's own domain
 * only, robots.txt read once and each page's path checked against it, one request per host at a
 * time, a pause between requests. Undefined when the homepage is not the company's own (it
 * redirects to another site, or is parked, a bot wall or a login page).
 */
export async function sellsOf(t: AboutTarget, home: Extract<Page, { ok: true }>, opts: FetchOpts = {}, delayMs = DELAY_MS): Promise<SellFacts | undefined> {
  const pages = await sellPages(t, home, opts, delayMs);
  return pages && readSells(pages);
}
/** The pages sellsOf reads: the homepage and up to two more. The second reader (lib/sells2) reads the same ones. */
export async function sellPages(t: Pick<AboutTarget, "domain">, home: Extract<Page, { ok: true }>, opts: FetchOpts = {}, delayMs = DELAY_MS): Promise<SellPage[] | undefined> {
  const o: FetchOpts = { ...opts, allow: opts.allow ?? testAllowance() };
  const own = startUrl(t.domain, o.allow);
  const site = registrable(home.host);
  if (!own || registrable(own.hostname) !== site || pageJunk(home.html)) return undefined;
  const sameSite = (u: URL) => registrable(u.hostname) === site && (u.protocol === "http:" || u.protocol === "https:");
  const pages: SellPage[] = [{ kind: "home", url: home.url, html: home.html }];
  const links = sellLinks(home.html, home.url, sameSite);
  if (links.length) {
    const robots = new Map<string, Promise<string | null>>();
    const robotsCheck = async (u: URL) => {
      const key = `${u.protocol}//${u.host}`;
      let p = robots.get(key);
      // A robots.txt that can't be read for a safety reason refuses the page.
      if (!p) robots.set(key, (p = fetchRobotsTxt(new URL(key), o).catch(() => "User-agent: *\nDisallow: /")));
      const txt = await p;
      return !txt || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
    };
    for (const l of links) {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      let page: Page;
      try {
        page = await fetchPageAt(l.url, { ...o, robotsCheck });
      } catch {
        continue;
      }
      if (!page.ok || !sameSite(new URL(page.url)) || pageJunk(page.html)) continue;
      pages.push({ kind: l.kind, url: page.url, html: page.html });
    }
  }
  return pages;
}

/* ---------- a website that is a login page ---------- */

/** Hosts that hold an app's sign-in, not the company's own site. */
const LOGIN_HOST = /^(?:auth|login|app|signin|sso)\./i;
const LOGIN_PATH = /\/(?:log-?in|sign-?in)(?:[/?#.]|$)|\/account\/log-?in\b/i;
/** A title or main heading that is only a sign-in form: "Log In - BuildingLink", "Sign in to your account", "Resident login". */
const LOGIN_HEADING = /^(?:(?:member|resident|user|customer|client|staff|account|secure) )?(?:log ?in|sign ?in)\b|^welcome back\b|\b(?:log|sign) ?in to (?:your|continue|access)\b|^(?:member|resident|user|customer|client|staff|secure) login\b/i;

/** The first h1's words, cleaned. */
const h1Of = (html: string) => cleanText(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(html.slice(0, 200_000))?.[1] ?? "");

/**
 * Why the page a website led to is a login page, or null when it is not one: it ended on a sign-in
 * host (auth., login., app., signin.), on a sign-in path (/login, /signin, /account/login), or its
 * title or main heading is only a sign-in form.
 */
export function loginReason(url: string, html: string): string | null {
  let u: URL | null = null;
  try {
    u = new URL(url);
  } catch {
    u = null;
  }
  if (u && LOGIN_HOST.test(u.hostname)) return "login host";
  if (u && LOGIN_PATH.test(u.pathname)) return "login path";
  if (LOGIN_HEADING.test(titleOf(html)) || LOGIN_HEADING.test(h1Of(html)) || pageJunk(html) === "login wall") return "login form";
  return null;
}

const attrOf = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
};
/** The page's canonical address and og:url, each when it is a full http(s) address. */
export function canonicalsOf(html: string, base: string): string[] {
  const out: string[] = [];
  const head = html.slice(0, 200_000);
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) if (/\bcanonical\b/i.test(attrOf(m[0], "rel"))) out.push(attrOf(m[0], "href"));
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) if (/^og:url$/i.test(attrOf(m[0], "property") || attrOf(m[0], "name"))) out.push(attrOf(m[0], "content"));
  const urls: string[] = [];
  for (const h of out) {
    try {
      const u = new URL(h, base);
      if ((u.protocol === "http:" || u.protocol === "https:") && !urls.includes(u.hostname.toLowerCase())) urls.push(u.hostname.toLowerCase());
    } catch {
      /* not an address */
    }
  }
  return urls;
}
const siteNameOf = (html: string) => {
  for (const m of html.slice(0, 200_000).matchAll(/<meta\b[^>]*>/gi)) if (/^og:site_name$/i.test(attrOf(m[0], "property") || attrOf(m[0], "name"))) return cleanText(attrOf(m[0], "content"));
  return "";
};
const squash = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
/** Whether the page's title or og:site_name holds the company's name ("BuildingLink, Inc." in "BuildingLink | Property software"). */
export function namesCompany(html: string, name: string): boolean {
  const n = squash(name.replace(/,?\s+(?:inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|gmbh|plc)\.?$/i, ""));
  if (n.length < 3) return false;
  return [titleOf(html), siteNameOf(html)].some((t) => squash(t).includes(n));
}


/**
 * The company's own marketing site when its website on file led to a login page, tried in this
 * order: (a) the website its LinkedIn page lists, when it is on file and on another domain; (b) a
 * canonical or og:url on the login page that points to another domain, when that page names the
 * company; (c) the same name on .io, .co or .com, when that page's title or og:site_name names the
 * company. Each through the same fetcher and its safety rules, and never another login page.
 */
export async function marketingSite(
  t: AboutTarget,
  login: Extract<Page, { ok: true }>,
  opts: FetchOpts,
  fetchPage: (domain: string, o: FetchOpts) => Promise<Page>,
): Promise<{ page: Extract<Page, { ok: true }>; domain: string; from: AboutSiteFrom } | null> {
  const own = registrable(t.domain.replace(/^https?:\/\//, "").replace(/[/?#].*$/, ""));
  const tried = new Set<string>([own, registrable(login.host)]);
  const attempt = async (domain: string, from: AboutSiteFrom, needName: boolean) => {
    const site = registrable(domain);
    if (!site || tried.has(site)) return null;
    tried.add(site);
    let page: Page;
    try {
      page = await fetchPage(domain, opts);
    } catch {
      return null;
    }
    if (!page.ok || loginReason(page.url, page.html) || pageJunk(page.html)) return null;
    if (needName && !namesCompany(page.html, t.name)) return null;
    return { page, domain, from };
  };
  if (t.linkedinSite) {
    const got = await attempt(t.linkedinSite.replace(/^https?:\/\//, "").replace(/[/?#].*$/, ""), "linkedin", false);
    if (got) return got;
  }
  for (const host of canonicalsOf(login.html, login.url)) {
    const got = await attempt(host, "canonical", true);
    if (got) return got;
  }
  const label = own.split(".")[0];
  if (label && /^[a-z0-9-]{2,63}$/.test(label))
    for (const tld of ["io", "co", "com"]) {
      const got = await attempt(`${label}.${tld}`, "tld", true);
      if (got) return got;
    }
  return null;
}

/** One company: read its homepage and find its About text, or why not. With `t.sells`, how it sells too (sellsOf). */
export async function aboutOne(t: AboutTarget, opts: FetchOpts = {}, fetchPage: (domain: string, o: FetchOpts) => Promise<Page> = fetchHomepage, delayMs = DELAY_MS): Promise<AboutOutcome> {
  const tried = t.sells ? { sellsTried: true as const } : {};
  // The marketing site found before for a website that is a login page: read it straight away.
  const known = t.site ? await readKnown(t.site.domain) : null;
  let page: Page;
  if (known) page = known;
  else {
    try {
      page = await fetchPage(t.domain, opts);
    } catch (e) {
      return { companyId: t.companyId, s: "failed", why: e instanceof Error ? e.message.slice(0, 80) : "error", ...tried };
    }
  }
  if (!page.ok) return { companyId: t.companyId, s: page.kind, why: page.reason, ...tried };
  // With RN_SITE_FACTS on: a page built to hold the reader is not read, and a bot check's script on an ordinary page is no check.
  const wide = companyFactsOn();
  if (wide) {
    if (heavyPage(page.html)) return { companyId: t.companyId, s: "skipped", why: "page too heavy", host: page.host, ...tried };
    page = { ...page, html: ownPage(page.html) };
  }
  let read = t;
  let found: AboutOutcome["site"];
  let login = !!known;
  if (known && t.site) {
    read = { ...t, domain: t.site.domain };
    found = { domain: t.site.domain, url: known.url, from: t.site.from };
  } else if (loginReason(page.url, page.html)) {
    login = true;
    const alt = await marketingSite(t, page, opts, fetchPage);
    if (!alt) return { companyId: t.companyId, s: "skipped", why: "website is a login page", host: page.host, login: true, ...tried };
    page = wide ? { ...alt.page, html: heavyPage(alt.page.html) ? "" : ownPage(alt.page.html) } : alt.page;
    read = { ...t, domain: alt.domain };
    found = { domain: alt.domain, url: alt.page.url, from: alt.from };
  }
  const where = { ...(login ? { login: true as const } : {}), ...(found ? { site: found } : {}) };
  let sells: SellFacts | undefined;
  let pricing: SellPage | undefined;
  if (t.sells) {
    try {
      const pages = await sellPages(read, page, opts, delayMs);
      pricing = pages?.find((p) => p.kind === "pricing");
      sells = pages && readSells(pages);
    } catch {
      sells = undefined;
    }
  }
  // A site found only by trying other endings of the name (.io, .co, .com) may be another company of that name: no facts from it.
  const facts = wide && found?.from !== "tld" ? await factsRead(read, page, opts, delayMs) : undefined;
  const got = extractAbout(page.html, t.name);
  // "<industry> software" in the About is who the company sells to, as plainly as a heading says it.
  if (sells && got.ok) {
    const fromAbout = sellsToFromAbout(got.text);
    if (fromAbout.length) {
      const all = new Set([...sells.sellsTo, ...fromAbout]);
      sells = { ...sells, sellsTo: RN_INDUSTRIES.filter((i) => all.has(i)).slice(0, SELLS_TO_MAX) };
    }
  }
  const more = { ...tried, ...(sells ? { sells } : {}), ...where, ...(facts ? { facts } : {}), ...(found?.from !== "tld" ? { title: titleOf(page.html).slice(0, 200) } : {}), stack: stackOf(page.html), ...(historyOn() && found?.from !== "tld" ? { past: pagePast(read.domain, page, pricing, opts.allow ?? testAllowance()) } : {}), marks: marksOf(page.html, new Date().toISOString()), ...(investorGraphEnabled() ? await backersRead(read, page, opts, fetchPage === fetchHomepage ? undefined : fetchPage) : {}) };
  if (!got.ok) return { companyId: t.companyId, s: "skipped", why: got.reason, host: page.host, ...more };
  // A notice about an old name, or a list of headlines, says nothing of what the company does.
  if (wide && noAbout(got.text)) return { companyId: t.companyId, s: "skipped", why: "not a description", host: page.host, ...more };
  return { companyId: t.companyId, s: "filled", text: got.text, hash: hashText(got.text), host: page.host, ...more };

  async function readKnown(domain: string): Promise<Extract<Page, { ok: true }> | null> {
    try {
      const p = await fetchPage(domain, opts);
      return p.ok && !loginReason(p.url, p.html) && !pageJunk(p.html) ? p : null;
    } catch {
      return null;
    }
  }
}

/**
 * What the homepage says of the company itself: where it is, its size, the year it was founded, the money it raised
 * (lib/facts, RN_SITE_FACTS=1). With no headquarters on file and none on the homepage, the contact page it links to is read
 * too: one more request, the same site only, robots.txt checked. Never throws; undefined when the pages say none of it.
 */
export async function factsRead(t: Pick<AboutTarget, "domain" | "name" | "placed">, home: Extract<Page, { ok: true }>, opts: FetchOpts = {}, delayMs = DELAY_MS): Promise<AboutOutcome["facts"]> {
  try {
    const o: FetchOpts = { ...opts, allow: opts.allow ?? testAllowance() };
    const own = startUrl(t.domain, o.allow);
    const site = registrable(home.host);
    if (!own || registrable(own.hostname) !== site || pageJunk(home.html)) return undefined;
    const at = new Date().toISOString();
    const reads: ReadAt[] = [];
    const take = (p: Extract<Page, { ok: true }>, kind: "home" | "contact") => reads.push({ read: factsIn(readPage(p.html), { names: [t.name], site: new URL(p.url).hostname, kind, now: at }), url: p.url });
    take(home, "home");
    if (!t.placed && !foldFacts(reads, at).place) {
      const sameSite = (u: URL) => registrable(u.hostname) === site && (u.protocol === "http:" || u.protocol === "https:");
      const link = linksOf(home.html, home.url, sameSite, (u, text) => (contactLink(u, text) ? "contact" : null)).find((l) => l.kind === "contact");
      if (link) {
        const u = new URL(link.url);
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        const robots = await fetchRobotsTxt(new URL(`${u.protocol}//${u.host}`), o);
        if (!robots || robotsAllowsPath(robots, `${u.pathname}${u.search}`)) {
          const p = await fetchPageAt(link.url, o);
          if (p.ok && sameSite(new URL(p.url)) && !heavyPage(p.html)) {
            const html = ownPage(p.html);
            if (!pageJunk(html)) take({ ...p, html }, "contact");
          }
        }
      }
    }
    const said = foldFacts(reads, at);
    return Object.keys(said).length ? said : undefined;
  } catch {
    return undefined;
  }
}

/** Link words for a company's own investors page ("Investors", "Our backers"): read once, after the homepage, only for the investor graph. */
const INVESTORS_LINK = /^(?:our\s+)?(?:investors|backers)$|^backed by$/i;
/**
 * The investor graph (RN_INVESTOR_GRAPH=1): the backers the company's own homepage names (lib/investors/graph.ts
 * backersOnSite), and its own investors page when the homepage links one by name (one more request at most, the same
 * site only, robots.txt checked). Never throws; nothing when the page names none.
 */
export async function backersRead(t: Pick<AboutTarget, "domain" | "name">, home: Extract<Page, { ok: true }>, opts: FetchOpts = {}, fetchPage?: (domain: string, o: FetchOpts) => Promise<Page>): Promise<Pick<AboutOutcome, "backers" | "backersUrl">> {
  try {
    const site = registrable(home.host);
    let backers = backersOnSite(home.html, home.url, site, t.name);
    let url = home.url;
    if (!backers.length) {
      const root = parseHtml(home.html.slice(0, 600_000));
      const link = descendants(root).find((a) => a.tag === "a" && INVESTORS_LINK.test(textOf(a, 40)));
      if (link) {
        const u = new URL(link.attrs.href ?? "", home.url);
        if (registrable(u.hostname) === site && (u.protocol === "https:" || u.protocol === "http:")) {
          const o: FetchOpts = { ...opts, allow: opts.allow ?? testAllowance() };
          const robots = await fetchRobotsTxt(new URL(`${u.protocol}//${u.host}`), o).catch(() => null);
          if (!robots || robotsAllowsPath(robots, `${u.pathname}${u.search}`)) {
            const p = fetchPage ? await fetchPage(u.href, o) : await fetchPageAt(u.href, o);
            if (p.ok && registrable(p.host) === site) {
              backers = backersOnSite(p.html, p.url, site, t.name);
              url = p.url;
            }
          }
        }
      }
    }
    return backers.length ? { backers, backersUrl: url } : {};
  } catch {
    return {};
  }
}

/** At most one request per host at a time: each caller waits for the one before it on that host. */
export function hostGates(): (host: string) => Promise<() => void> {
  const tail = new Map<string, Promise<void>>();
  return async (host: string) => {
    const key = host.toLowerCase();
    const before = tail.get(key) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const chained = before.then(() => mine);
    tail.set(key, chained);
    await before;
    return () => {
      release();
      if (tail.get(key) === chained) tail.delete(key);
    };
  };
}

export interface RunOpts {
  fetch?: FetchOpts;
  /** Read at most this many companies (the CLI's --limit). */
  limit?: number;
  delayMs?: number;
  concurrency?: number;
  /** The run's clock (tests). */
  now?: () => string;
  /** Replaces the homepage read (tests). */
  fetchPage?: (domain: string, o: FetchOpts) => Promise<Page>;
  /** Called after each saved batch. */
  onBatch?: (run: AboutRunSummary) => void;
  /** Read only these companies (internal ids), when due: a new member's clients, read the moment set-up ends. */
  companyIds?: readonly string[];
}

const flight = globalThis as { __merlinAboutFlight?: Promise<AboutRunSummary> | null };

/** Run once over every company that is due. A second call while one runs gets the same run. */
export function runAbout(o: RunOpts = {}): Promise<AboutRunSummary> {
  // Recorded for Data operations (lib/worker/runs.ts): start, end, items, failures, pages fetched.
  flight.__merlinAboutFlight ??= recordedRun("about", async () => {
    const now = o.now ?? (() => new Date().toISOString());
    const t0 = Date.now();
    const run: AboutRunSummary = { startedAt: now(), endedAt: null, total: 0, done: 0, filled: 0, unchanged: 0, skipped: 0, failed: 0 };
    aboutProgress.running = true;
    aboutProgress.run = run;
    try {
      let targets = await aboutTargets(run.startedAt);
      if (o.companyIds) {
        const want = new Set(o.companyIds);
        targets = targets.filter((t) => want.has(t.companyId));
      }
      if (o.limit !== undefined) targets = targets.slice(0, Math.max(0, o.limit));
      run.total = targets.length;
      if (tiersOn()) noteTiers(tierCounts(targets, (t) => (t.tier ?? 5) as Tier));
      const gate = hostGates();
      const fetchOpts: FetchOpts = { ...o.fetch, hostGate: o.fetch?.hostGate ?? gate };
      const delay = o.delayMs ?? DELAY_MS;
      let pending: AboutOutcome[] = [];
      let lastSave = Date.now();
      let saving: Promise<void> = Promise.resolve();
      const save = (force: boolean) => {
        if (!pending.length && !force) return saving;
        const batch = pending;
        pending = [];
        lastSave = Date.now();
        saving = saving.then(async () => {
          let saved: AboutSaved[];
          try {
            saved = await saveAbout(batch, { ...run, done: run.done + batch.length }, now());
          } catch (e) {
            console.error("about: saving a batch failed", e);
            saved = batch.map(() => "failed" as const);
          }
          for (const x of saved) {
            run.done++;
            if (x === "filled") run.filled++;
            else if (x === "unchanged") run.unchanged++;
            else if (x === "failed") run.failed++;
            else run.skipped++;
          }
          o.onBatch?.({ ...run });
        });
        return saving;
      };
      let next = 0;
      const worker = async () => {
        while (next < targets.length) {
          const t = targets[next++];
          // The read first, then the list: a save swaps the list while a read is on its way.
          const read = await aboutOne(t, fetchOpts, o.fetchPage, delay);
          pending.push(read);
          if (pending.length >= BATCH || Date.now() - lastSave >= SAVE_EVERY_MS) void save(false);
          if (delay > 0 && next < targets.length) await new Promise((r) => setTimeout(r, delay));
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, Math.min(o.concurrency ?? CONCURRENCY, targets.length || 1)) }, worker));
      await save(false);
      run.endedAt = now();
      await saveAbout([], run, run.endedAt).catch((e) => console.error("about: saving the run failed", e));
      console.log(
        `about: ${withCommas(run.total)} companies, filled ${run.filled}, unchanged ${run.unchanged}, skipped ${run.skipped}, failed ${run.failed}, ${((Date.now() - t0) / 1000).toFixed(1)}s`,
      );
      return { ...run };
    } finally {
      aboutProgress.running = false;
      flight.__merlinAboutFlight = null;
    }
  }, (r) => ({ done: r.done, failed: r.failed, read: r.filled + r.unchanged, got: r.filled }), () => ({ done: aboutProgress.run?.done ?? 0, failed: aboutProgress.run?.failed ?? 0 }));
  return flight.__merlinAboutFlight;
}

/** Wait until no run is going (asked again after each: another may start first). */
export async function aboutRunOver(): Promise<void> {
  while (flight.__merlinAboutFlight) await flight.__merlinAboutFlight.catch(() => undefined);
}

/* ---------- the scheduled read ---------- */

/**
 * Companies one scheduled run reads at most: the never-read first, then the longest ago (aboutTargets).
 * With how each company sells read too (sellsEnabled), every company with a website is read: a full
 * pass over 20,000 companies takes 40 days at this limit, and each is read again 90 days after.
 * "Run now" in Automatic jobs reads everything due in one go.
 */
export const DAILY_LIMIT = ABOUT_DAILY_LIMIT;
let dailyTriedAt = 0;

/**
 * Start a run of at most DAILY_LIMIT companies in the background when the schedule says so
 * (lib/schedule.ts: each UTC day from 09:00 UTC by default): companies with no About yet, and
 * those whose last read is old (aboutTargets: skips and failures after RETRY_DAYS, filled texts
 * after REFRESH_DAYS). Only with RN_ABOUT=1. Called by the scheduler and on page loads, so it
 * stays cheap: at most one look every 10 minutes, nothing while a run goes on. `run` is for tests.
 */
export async function maybeAbout(o: { nowMs?: number; run?: RunOpts } = {}): Promise<boolean> {
  const nowMs = o.nowMs ?? Date.now();
  if (!aboutEnabled() || flight.__merlinAboutFlight || nowMs - dailyTriedAt < 10 * 60_000) return false;
  const s = await loadState();
  if (!isDue(settingOf(s.schedule, "about"), Date.parse(s.about?.lastRun?.startedAt ?? ""), nowMs)) return false;
  dailyTriedAt = nowMs;
  // With tiers on, DAILY_LIMIT is the day's cap across every run that day (Run now included).
  const limit = tiersOn() ? Math.max(0, DAILY_LIMIT - doneToday(s, "about", nowMs)) : DAILY_LIMIT;
  if (!limit) return false;
  void runAbout({ limit, ...o.run }).catch((e) => console.error("about scheduled run failed", e));
  return true;
}

/**
 * A new member's clients, read now instead of in the daily turn: how each sells is what their ideal
 * client learns from (CLAUDE.md: set-up does the research). Only with RN_ABOUT=1, after any run
 * already going, at most 10 companies, and never in the member's way: failures are only logged.
 */
export async function readClientsNow(companyIds: readonly string[]): Promise<void> {
  if (!aboutEnabled() || !companyIds.length) return;
  try {
    // Asked again after each: two members' clients may wait for the same run, and one goes first.
    while (flight.__merlinAboutFlight) await flight.__merlinAboutFlight;
    await runAbout({ companyIds: companyIds.slice(0, 10), concurrency: 2 });
  } catch (e) {
    console.error("about: reading a new member's clients failed", e);
  }
}
