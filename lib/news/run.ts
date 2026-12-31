/**
 * Companies' own news pages, read in the background (RN_NEWS, lib/news/types.ts). For each company due: its homepage, the news page it links
 * to (a plain /news or /press when it links none), and at most NEWS_OPEN_MAX releases whose headline tells of an event
 * (lib/news/read.ts). Once its news page is known, that page is read straight away.
 *
 * Every request goes through lib/about/fetch.ts with all its safety checks, on the company's own registrable domain only.
 * robots.txt is read once per host and each page's own path is checked against it. Four companies at a time, one request per
 * host at a time, a pause between requests. No model call and nothing paid. Logs carry counts only.
 */
import { DELAY_MS, hostGates } from "../about/run";
import { pageJunk } from "../about/extract";
import { fetchHomepage, fetchPageAt, fetchRobotsTxt, registrable, robotsAllowsPath, startUrl, testAllowance, type FetchOpts, type Page } from "../about/fetch";
import { descendants, parseHtml, textOf, type El } from "../investors/dom";
import { linksOf, normUrl } from "../leaders/extract";
import { recordedRun } from "../worker/runs";
import { withCommas } from "../withCommas";
import { headlineEvent, markOf, ownPattern, releaseEvent } from "./read";
import { dropDry, dryOver, newsTargets, saveNews, type NewsTarget } from "./store";
import { NEWS_DAILY, NEWS_DRY_MAX, NEWS_OPEN_MAX, NEWS_PASSED_MAX, newsMode, type NewsOutcome, type NewsRun } from "./types";

const AT_ONCE = 4;
const BATCH = 20;
/** Tried when the homepage links no news page. */
const GUESSED = ["/news", "/newsroom", "/press"];
/** A link's own words that name no release. */
const MORE = /^(?:read|learn|see|view|find out|discover|continue)?\s*(?:more|article|release|full story|now|story|press release|details|post|here)?\s*[→»>.…]*$/i;
/** A page of a release is never one of these. */
const LISTING = /\/(?:page|tag|tags|category|categories|author|authors|feed|search)(?:\/|$)/i;

export interface Linked {
  url: string;
  title: string;
}
/** The releases a news page lists, in its own order, each with its headline: the link's words, else the heading it stands beside. */
export function releasesOn(html: string, base: string, sameSite: (u: URL) => boolean): Linked[] {
  const root = parseHtml(html.slice(0, 800_000));
  const up = new Map<El, El>();
  const all = descendants(root);
  for (const e of all) for (const k of e.kids) if (typeof k !== "string") up.set(k, e);
  const out = new Map<string, Linked>();
  const self = normUrl(new URL(base));
  for (const a of all) {
    if (a.tag !== "a" || !a.attrs.href || /^(?:mailto|tel|javascript|data|#)/i.test(a.attrs.href.trim())) continue;
    let u: URL;
    try {
      u = new URL(a.attrs.href, base);
    } catch {
      continue;
    }
    if (!sameSite(u) || LISTING.test(u.pathname) || u.pathname.length < 6) continue;
    u.hash = "";
    const key = normUrl(u);
    if (key === self) continue;
    const heading = (e: El) => (/^h[1-6]$/.test(e.tag) ? e : descendants(e).find((x) => /^h[1-6]$/.test(x.tag)));
    let title = "";
    const inside = heading(a);
    if (inside) title = textOf(inside, 300);
    else {
      title = textOf(a, 300);
      if (MORE.test(title) || title.length < 12) {
        title = "";
        // The card around the link, as long as it holds one heading.
        for (let e = up.get(a), n = 0; e && n < 5 && !title; e = up.get(e), n++) {
          const hs = descendants(e).filter((x) => /^h[1-6]$/.test(x.tag));
          if (hs.length > 1) break;
          if (hs.length) title = textOf(hs[0], 300);
        }
      }
    }
    if (!title) title = decode(u.pathname.split("/").filter(Boolean).pop() ?? "");
    if (title && !out.has(key)) out.set(key, { url: u.href, title });
    if (out.size >= 120) break;
  }
  return [...out.values()];
}
const decode = (slug: string) => {
  try {
    slug = decodeURIComponent(slug);
  } catch {
    /* a bad escape: as it is */
  }
  // "acme-opens-berlin-office" as a headline would print it.
  return slug.replace(/\.\w{2,5}$/, "").replace(/[-_]+/g, " ").replace(/\b\p{Ll}/gu, (c) => c.toUpperCase());
};

export interface NewsOpts {
  fetch?: FetchOpts;
  delayMs?: number;
  now?: string;
}

export async function newsOne(t: NewsTarget, o: NewsOpts = {}): Promise<NewsOutcome> {
  const now = o.now ?? new Date().toISOString();
  const opts: FetchOpts = { ...o.fetch, allow: o.fetch?.allow ?? testAllowance() };
  const res: NewsOutcome = { companyId: t.id, s: "none", events: [], seen: [], pages: 0, opened: 0, dropped: [], rows: [] };
  const nothing = (s: NewsOutcome["s"], why: string): NewsOutcome => ({ ...res, s, why, rows: [{ site: t.domain, why, at: now }] });
  const own = startUrl(t.domain, opts.allow);
  if (!own) return nothing("failed", "bad website");
  const site = registrable(own.hostname);
  const sameSite = (u: URL) => registrable(u.hostname) === site && (u.protocol === "http:" || u.protocol === "https:");
  const robots = new Map<string, Promise<string | null>>();
  const pageOpts: FetchOpts = {
    ...opts,
    robotsCheck: async (u) => {
      const key = `${u.protocol}//${u.host}`;
      // A robots.txt that can't be read for a safety reason refuses the page.
      if (!robots.has(key)) robots.set(key, fetchRobotsTxt(new URL(key), opts).catch(() => "User-agent: *\nDisallow: /"));
      const txt = await robots.get(key)!;
      return !txt || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
    },
  };
  let refused = false;
  let asked = 0;
  const get = async (url: string): Promise<Extract<Page, { ok: true }> | null> => {
    const wait = o.delayMs ?? DELAY_MS;
    if (asked++ && wait > 0) await new Promise((r) => setTimeout(r, wait));
    const p = await fetchPageAt(url, pageOpts).catch(() => null);
    if (p && !p.ok && p.reason === "robots.txt disallows") refused = true;
    if (!p?.ok) return null;
    res.pages++;
    return sameSite(new URL(p.url)) && !pageJunk(p.html) ? p : null;
  };

  let list = t.page ? await get(t.page) : null;
  const homeLinks: Linked[] = [];
  if (!list) {
    asked++;
    const home = await fetchHomepage(t.domain, pageOpts).catch(() => null);
    if (!home?.ok) return nothing(home?.kind === "skipped" ? (home.reason === "robots.txt disallows" ? "robots" : "none") : "failed", home?.reason ?? "error");
    res.pages++;
    if (!sameSite(new URL(home.url)) || pageJunk(home.html)) return nothing("none", "not its own site");
    const links = linksOf(home.html, home.url, sameSite).filter((l) => l.kind === "press");
    // The list of news before a page under it: "/news" before "/news/some-release".
    const depth = (u: string) => new URL(u).pathname.split("/").filter(Boolean).length;
    links.sort((a, b) => Number(/\b(?:news|press)/i.test(b.text)) - Number(/\b(?:news|press)/i.test(a.text)) || depth(a.url) - depth(b.url));
    homeLinks.push(...releasesOn(home.html, home.url, sameSite));
    for (const url of [...links.slice(0, 2).map((l) => l.url), ...(links.length ? [] : GUESSED.map((p) => new URL(p, home.url).href))]) {
      const p = await get(url);
      // A guess that lands back on the homepage is no news page.
      if (p && normUrl(new URL(p.url)) !== normUrl(new URL(home.url))) {
        list = p;
        break;
      }
    }
    if (!list) return refused ? nothing("robots", "robots.txt disallows") : nothing("none", "no news page");
  }
  res.s = "read";
  res.page = list.url;
  const pattern = ownPattern([t.name]);
  const known = new Set(t.seen ?? []);
  const found = releasesOn(list.html, list.url, sameSite);
  const urls = new Set(found.map((x) => x.url));
  let passed = 0;
  // A deal the homepage's own banner tells of counts too.
  for (const x of [...found, ...homeLinks.filter((h) => !urls.has(h.url))]) {
    if (res.opened >= NEWS_OPEN_MAX) break;
    const mark = markOf(x.url);
    if (known.has(mark) || res.seen.includes(mark)) continue;
    if (!headlineEvent(x.title, pattern, t.home)) {
      // A menu's own words ("Product", "About us") are no headline.
      if (urls.has(x.url) && x.title.split(" ").length > 3 && passed++ < NEWS_PASSED_MAX) res.rows.push({ site: t.domain, why: "the headline is no event", at: now });
      continue;
    }
    const p = await get(x.url);
    if (!p) continue;
    res.opened++;
    res.seen.push(mark);
    const got = releaseEvent({ html: p.html, url: p.url, title: x.title, names: [t.name], home: t.home, now });
    if (got.ok) res.events.push(got.event);
    else res.dropped.push(got.why);
    // The words are kept only where they tell an event: any other headline may name a person.
    res.rows.push({ site: t.domain, ...(got.ok ? { title: x.title, on: got.event.on, k: got.event.k, ...(got.event.signed ? { signed: true as const } : {}) } : { why: got.why }), at: now });
  }
  if (!res.rows.length) res.rows.push({ site: t.domain, why: "no headlines on its news page", at: now });
  return res;
}

const flight = globalThis as { __merlinNewsFlight?: Promise<NewsRun> | null };

export interface NewsRunOpts extends NewsOpts {
  limit?: number;
  only?: ReadonlySet<string>;
}
/** One run over the companies due. A second call while one runs gets the same run. */
export function runNews(o: NewsRunOpts = {}): Promise<NewsRun> {
  const mode = newsMode();
  const dry = mode === "dry";
  const run: NewsRun = { startedAt: o.now ?? new Date().toISOString(), endedAt: null, total: 0, read: 0, none: 0, robots: 0, failed: 0, pages: 0, opened: 0, unclear: 0, events: {} };
  flight.__merlinNewsFlight ??= recordedRun(
    "news",
    async () => {
      try {
        const targets = await newsTargets(o.limit ?? (dry ? NEWS_DRY_MAX : NEWS_DAILY), Date.parse(run.startedAt), o.only, dry);
        run.total = targets.length;
        const gate = o.fetch?.hostGate ?? hostGates();
        let pending: NewsOutcome[] = [];
        let saving: Promise<unknown> = Promise.resolve();
        const save = (over = false) => {
          const batch = pending;
          pending = [];
          const at = o.now ?? new Date().toISOString();
          if (over) run.endedAt = at;
          const said = { ...run, events: { ...run.events } };
          saving = saving.then(() => saveNews(batch, said, at, dry)).catch((e) => console.error("news: saving a batch failed", e instanceof Error ? e.message : "error"));
          return saving;
        };
        let next = 0;
        const worker = async () => {
          while (next < targets.length && mode !== "off" && newsMode() === mode) {
            const t = targets[next++];
            const x = await newsOne(t, { ...o, fetch: { ...o.fetch, hostGate: gate } }).catch((): NewsOutcome => ({ companyId: t.id, s: "failed", why: "error", events: [], seen: [], pages: 0, opened: 0, dropped: [], rows: [{ site: t.domain, why: "error", at: run.startedAt }] }));
            run[x.s]++;
            run.pages += x.pages;
            run.opened += x.opened;
            run.unclear += x.dropped.length;
            for (const e of x.events) run.events[e.k] = (run.events[e.k] ?? 0) + 1;
            pending.push(x);
            if (pending.length >= BATCH) void save();
          }
        };
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, targets.length) }, worker));
        await save(true);
        const events = Object.entries(run.events).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
        console.log(`news${dry ? " dry run" : ""}: ${withCommas(run.total)} companies, ${run.read} news pages read, ${run.none} with none, ${run.robots} kept out by robots.txt, ${run.failed} failed; ${run.opened} releases opened, ${run.unclear} unclear; events: ${events}`);
        return run;
      } finally {
        flight.__merlinNewsFlight = null;
      }
    },
    (r) => ({ done: r.read + r.none + r.robots, failed: r.failed, read: r.read, got: Object.values(r.events).reduce((a, b) => a + (b ?? 0), 0) }),
    () => ({ done: run.read + run.none + run.robots, failed: run.failed }),
  );
  return flight.__merlinNewsFlight;
}

let lookedAt = 0;
/** Once a UTC day from 08:00, before Crystal Ball's run. A dry run starts at once and goes on until its number is read. Cheap to call: one look every ten minutes. */
export const NEWS_HOUR = 8;
export async function newsTick(nowMs: number): Promise<boolean> {
  if (flight.__merlinNewsFlight || nowMs - lookedAt < 10 * 60_000) return false;
  lookedAt = nowMs;
  const { loadState } = await import("../table");
  const job = (await loadState()).newsJob;
  if (dryOver(job, nowMs)) await dropDry(nowMs);
  const mode = newsMode();
  if (mode === "off") return false;
  if (mode === "dry" ? (job?.dry?.done.length ?? 0) >= NEWS_DRY_MAX : new Date(nowMs).getUTCHours() < NEWS_HOUR || (job?.last?.startedAt ?? "").slice(0, 10) >= new Date(nowMs).toISOString().slice(0, 10)) return false;
  void runNews().catch((e) => console.error("news run failed", e instanceof Error ? e.message : "error"));
  return true;
}
