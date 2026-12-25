/**
 * Company brands, read and kept (server only; RN_P3_BRAND). ./read.ts takes the steps, ./judge.ts decides. This file gives them
 * the network, keeps what came of it by website, and guards the one call that costs money.
 *
 * Our own read goes first and is free: the public home page, its style sheets, its logos and its tab icon, all through
 * lib/about/fetch.ts (https, public addresses only, every redirect checked, robots.txt followed, size and time limits).
 *
 * The paid look (Firecrawl, 1 credit: its "branding" answer, the page after its scripts ran, a picture of the first screen)
 * goes only when our read is not sure of the logo or the color, the site's robots.txt did not turn us away, the month's spend
 * brake lets it (lib/worker/spend.ts), and this website was not paid for in the last 90 days. The claim is on disk before the
 * call goes out and counts as paid until the provider says it was not, so a crash, a retry or a second member never pays twice.
 *
 * Kept by website, once for everyone, in RN_DATA_DIR/brands: one JSON file a site, public facts only, nothing of a member's.
 * An old answer is still used when the site cannot be read. RN_BRAND_LOOKUP=off: no site is read; what is kept still serves.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fetchCssAt, fetchHomepage, fetchImageAt, fetchRobotsTxt, robotsAllowsPath, testAllowance, type FetchOpts } from "../../about/fetch";
import { otherHost } from "../../logo";
import { ownKeys, parseOwn } from "../../ownKeys";
import { FIRECRAWL_SCRAPE_URL } from "../../starter/provider";
import { DATA_DIR } from "../../table";
import { notePaid } from "../../worker/meter";
import { paidOk, recordedRun } from "../../worker/runs";
import { usdOfCredits } from "../../worker/spend";
import { judge, type Trouble } from "./judge";
import { dataPicture, readSite, type BrandIo, type Second } from "./read";
import type { BrandRead } from "./types";

const DAY = 24 * 60 * 60 * 1000;
/** How long a read is kept: one we are sure of, one the paid look helped with, one still unsure, and a site that is shut to us or gone. */
export const SURE_MS = 30 * DAY;
export const PAID_MS = 90 * DAY;
export const UNSURE_MS = DAY;
export const SHUT_MS = 7 * DAY;
/** A failure that may pass (a time-out, a busy site), kept in memory only. */
export const SOFT_MS = 10 * 60 * 1000;
/** "Read it again" tapped twice in a minute reads once. */
const AGAIN_MS = 60 * 1000;
/** A change to what ./judge.ts looks at: every site is read again when it is next asked for, for free. The paid look keeps its own clock. */
const BRAND_RULES = 2;

/** Our own read's time limit, and each request's in it. */
const OWN_MS = 14_000;
const HOME_MS = 8_000;
const FILE_MS = 5_000;
/** The paid look's time limit: ours, a little longer than the one it is given. */
const PAID_LOOK_MS = 45_000;
const PAGE_BYTES = 1_500_000;
const SHEET_BYTES = 1_000_000;
const PICTURE_BYTES = 1_500_000;
const SHOT_BYTES = 6_000_000;
/** The page the paid look sends, in letters. */
const HTML_MOST = 3_000_000;
/** Sites read at once, and how many may wait. */
const READS_AT_ONCE = 3;
const READS_WAITING_MOST = 40;
/** What memory holds, in letters of JSON (the logos are in it), and how many sites. */
const MEMORY_MOST = 12_000_000;
const SITES_MOST = 400;

/** What the paid look cost, or may have: `ok` until the provider says it did no work. */
export interface Billed {
  at: number;
  /** The request's own id, so the same request sent again is the same request there too. */
  id: string;
  ok: boolean;
}
interface Kept {
  at: number;
  until: number;
  rules: number;
  /** The paid look is in it. */
  paid: boolean;
  read: BrandRead | null;
  billed?: Billed;
}

/** Tests: how sites are read (a fake resolver, loopback and a port), the folder, and the paid look's key and stand-in. */
export const brandTest: { opts?: FetchOpts; dir?: string; key?: string; scrape?: typeof fetch } = {};

const tidy = (domain: string) => domain.trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
const hash = (domain: string) => createHash("sha256").update(domain).digest("hex");
const folder = () => brandTest.dir ?? path.join(DATA_DIR, "brands");
const fileOf = (domain: string) => path.join(folder(), `${hash(domain).slice(0, 32)}.json`);
const lookupOff = () => process.env.RN_BRAND_LOOKUP === "off";

/* ---------- the store ---------- */

const memory = new Map<string, { kept: Kept; size: number }>();
let held = 0;
function forget(domain: string) {
  held -= memory.get(domain)?.size ?? 0;
  memory.delete(domain);
}
function remember(domain: string, kept: Kept) {
  forget(domain);
  const size = 400 + (kept.read ? [kept.read.logo, ...kept.read.logos].reduce((n, l) => n + (l?.src.length ?? 0) + 200, 0) : 0);
  memory.set(domain, { kept, size });
  held += size;
  for (const k of memory.keys()) {
    if ((held <= MEMORY_MOST && memory.size <= SITES_MOST) || k === domain) break;
    forget(k);
  }
}
async function readDisk(domain: string): Promise<Kept | null> {
  try {
    const j = parseOwn(await fs.readFile(fileOf(domain), "utf8")) as { domain?: string } & Kept;
    if (j.domain !== domain || !Number.isFinite(j.at) || !Number.isFinite(j.until)) return null;
    const read = j.read && j.read.v === 1 && j.read.look ? j.read : null;
    const billed = j.billed && Number.isFinite(j.billed.at) ? { at: j.billed.at, id: String(j.billed.id), ok: j.billed.ok !== false } : undefined;
    return { at: j.at, until: j.until, rules: j.rules ?? 0, paid: !!j.paid, read, ...(billed ? { billed } : {}) };
  } catch {
    return null;
  }
}
/** Websites nobody has asked about in half a year are forgotten (well past the 90 days a paid look counts). */
const OLD_MS = 180 * DAY;
export async function sweepSites(nowMs = Date.now()): Promise<number> {
  let n = 0;
  for (const f of await fs.readdir(folder()).catch(() => [] as string[])) {
    if (!/^[0-9a-f]{32}\.json(\.tmp)?$/.test(f)) continue;
    const at = await fs.stat(path.join(folder(), f)).catch(() => null);
    if (at && nowMs - at.mtimeMs > OLD_MS) await fs.rm(path.join(folder(), f), { force: true }).then(() => n++, () => undefined);
  }
  return n;
}
/** False when it could not be written: then nothing may be paid for on the strength of it. */
async function writeDisk(domain: string, kept: Kept): Promise<boolean> {
  try {
    await fs.mkdir(folder(), { recursive: true });
    const file = fileOf(domain);
    await fs.writeFile(`${file}.tmp`, JSON.stringify({ domain, ...kept }), "utf8");
    await fs.rename(`${file}.tmp`, file);
    return true;
  } catch {
    return false;
  }
}
async function keptOf(domain: string): Promise<Kept | null> {
  const hit = memory.get(domain);
  if (hit) return hit.kept;
  const disk = await readDisk(domain);
  // Another read may have landed while the disk was asked: that one is newer.
  if (disk && !memory.has(domain)) remember(domain, disk);
  return memory.get(domain)?.kept ?? disk;
}
/** Tests: forget what memory holds (the files stay). */
export function forgetBrands(): void {
  memory.clear();
  held = 0;
}
/** The last read of this website, however old, or null. Never asks the site. */
export async function storedBrand(domain: string): Promise<BrandRead | null> {
  return (await keptOf(tidy(domain)))?.read ?? null;
}

/* ---------- the network ---------- */

/** Reasons that may pass by themselves. */
const PASSING = /no such host|timeout|tls|connection|network|http (408|429|5\d\d)/;

function network() {
  let end = Date.now() + OWN_MS;
  let refused = false;
  let passing = false;
  const base: FetchOpts = { ...(brandTest.opts ?? {}), allow: brandTest.opts?.allow ?? testAllowance() };
  const left = () => end - Date.now();
  const timed = (ms: number): FetchOpts => ({ ...base, timeoutMs: Math.max(250, Math.min(ms, left())) });
  // robots.txt once a site, and every path checked against it.
  const robots = new Map<string, Promise<string | null>>();
  const robotsCheck = async (u: URL) => {
    if (!robots.has(u.origin)) robots.set(u.origin, fetchRobotsTxt(u, timed(FILE_MS)).catch(() => "User-agent: *\nDisallow: /"));
    const txt = await robots.get(u.origin)!;
    return txt === null || robotsAllowsPath(txt, `${u.pathname}${u.search}`);
  };
  const sheets = new Map<string, Promise<string | null>>();
  const io: Omit<BrandIo, "second"> = {
    async home(domain) {
      let trouble: Trouble = "not found";
      for (const host of [domain, otherHost(domain)]) {
        if (!host || left() < 250) continue;
        const p = await fetchHomepage(host, { ...timed(HOME_MS), maxBytes: PAGE_BYTES, robotsCheck });
        if (p.ok) return (passing = false), { url: p.url, html: p.html };
        if (p.reason === "robots.txt disallows") return (refused = true), { trouble: "blocked" };
        if (/bot challenge|access denied/.test(p.reason)) return { trouble: "blocked" };
        if (p.reason === "page too heavy") return { trouble: "heavy" };
        if (p.reason === "not html") return { trouble: "empty" };
        // It answered, so its twin host would say the same.
        if (p.kind !== "failed") return { trouble: "not found" };
        passing ||= PASSING.test(p.reason);
        trouble = p.reason === "no such host" ? trouble : "no answer";
      }
      return { trouble };
    },
    css(url) {
      const had = sheets.get(url);
      if (had) return had;
      const got = left() < 250 ? Promise.resolve(null) : fetchCssAt(url, { ...timed(FILE_MS), maxBytes: SHEET_BYTES, robotsCheck }).then((r) => (r.ok ? r.css : null));
      sheets.set(url, got);
      return got;
    },
    async image(url) {
      if (left() < 250) return null;
      const r = await fetchImageAt(url, { ...timed(FILE_MS), maxBytes: PICTURE_BYTES, robotsCheck, images: "icon" });
      return r.ok ? { bytes: r.bytes, type: r.type } : null;
    },
  };
  return {
    io,
    /** robots.txt asked us to stay out: no other reader is sent in our place. */
    refused: () => refused,
    /** The site did not answer, for a reason that may pass. */
    passing: () => passing,
    /** The paid look is back: the files its page names get their own time. */
    again: () => void (end = Date.now() + OWN_MS),
  };
}

/* ---------- the paid look ---------- */

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);

/** The claim for one paid look at this site, or null when it was paid for in the last 90 days or was tried today. */
export function claimOf(domain: string, was: Billed | undefined, now: number): Billed | null {
  if (!was || now - was.at >= PAID_MS) return { at: now, id: `brand-${hash(domain).slice(0, 20)}-${now.toString(36)}`, ok: true };
  // The provider said it did no work: once more after a day, as the same request.
  return !was.ok && now - was.at >= DAY ? { ...was, ok: true } : null;
}
/** One request to the provider. `billed` is false only when it said it did no work. */
async function scrape(domain: string, id: string, key: string): Promise<{ look: Second | null; billed: boolean }> {
  const paid = (credits: number) => notePaid(credits, usdOfCredits(credits));
  let res: Response;
  try {
    res = await (brandTest.scrape ?? fetch)(FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "x-request-id": id },
      // "basic" costs 1 credit; "auto" may go on to one that costs 5.
      body: JSON.stringify({ url: `https://${domain}/`, formats: ["branding", "rawHtml", { type: "screenshot", fullPage: false, viewport: { width: 1280, height: 800 } }], onlyMainContent: false, proxy: "basic", timeout: 30_000 }),
      signal: AbortSignal.timeout(PAID_LOOK_MS),
    });
  } catch {
    // It may have gone through there: it counts as paid.
    paid(1);
    return { look: null, billed: true };
  }
  const body = obj(ownKeys(await res.json().catch(() => null)));
  if (!res.ok) return { look: null, billed: false };
  if (!body || body.success === false) return { look: null, billed: !body };
  const data = obj(body.data) ?? body;
  const meta = obj(data.metadata);
  const spent = Number(meta?.creditsUsed);
  paid(Number.isFinite(spent) && spent >= 0 ? spent : 1);
  const status = Number(meta?.statusCode);
  // The site answered the provider with an error page.
  if (Number.isFinite(status) && status >= 400) return { look: null, billed: true };
  const html = str(data.rawHtml);
  return { look: { branding: data.branding ?? null, url: str(meta?.url) ?? str(meta?.sourceURL) ?? `https://${domain}/`, html: html && html.length <= HTML_MOST ? html : null, shot: await shotOf(str(data.screenshot)) }, billed: true };
}
/** The picture of the first screen: an address of the provider's, good for a day, or the picture itself. */
async function shotOf(at: string | null): Promise<Uint8Array | null> {
  if (!at) return null;
  if (/^data:/i.test(at)) return dataPicture(at)?.bytes ?? null;
  const r = await fetchImageAt(at, { ...(brandTest.opts ?? {}), allow: brandTest.opts?.allow ?? testAllowance(), timeoutMs: HOME_MS, maxBytes: SHOT_BYTES });
  return r.ok ? r.bytes : null;
}

/* ---------- one read, kept ---------- */

const sureOf = (r: BrandRead) => Number(r.sure.logo) + Number(r.sure.color);
const plain = (domain: string, at: string, why?: string): BrandRead => {
  const r = judge({ domain, opened: null, page: null, logos: [], icon: [], share: null, trouble: "off" }, at);
  return why ? { ...r, why } : r;
};

async function readNow(domain: string, was: Kept | null, always: boolean, now: number, first: (r: BrandRead) => void): Promise<BrandRead> {
  const net = network();
  let billed = was?.billed;
  const second = async (): Promise<Second | null> => {
    const key = (brandTest.key ?? process.env.FIRECRAWL_API_KEY ?? "").trim();
    const claim = key && !net.refused() ? claimOf(domain, billed, now) : null;
    if (!claim || !(await paidOk("discretionary", now))) return null;
    // On disk first. If it cannot be written down, it is not bought.
    if (!(await writeDisk(domain, { ...(was ?? { at: now, until: 0, rules: BRAND_RULES, paid: false, read: null }), billed: claim }))) return null;
    billed = claim;
    const got = await recordedRun("brand", () => scrape(domain, claim.id, key), (r) => ({ done: r.look ? 1 : 0, failed: r.look ? 0 : 1 }));
    billed = { ...claim, ok: got.billed };
    net.again();
    return got.look;
  };
  const { read, paid, trouble } = await readSite(domain, { ...net.io, second }, new Date(now).toISOString(), { always, first });
  const passing = net.passing() && !paid;
  // What was known stays when this time showed less for a reason that says nothing of the brand: the site did not answer, shut us
  // out, is down for maintenance, shows hardly a word or grew too heavy to read, or the paid look, which found it, may not go
  // again yet.
  const mute = trouble === "blocked" || trouble === "away" || trouble === "empty" || trouble === "heavy";
  const old = was?.read && sureOf(was.read) > sureOf(read) && (passing || mute || (was.paid && !paid)) ? was : null;
  const bill = billed ? { billed } : {};
  const lasts = passing ? SOFT_MS : trouble === "away" ? UNSURE_MS : paid ? PAID_MS : sureOf(read) === 2 ? SURE_MS : net.refused() || trouble === "parked" || trouble === "not found" ? SHUT_MS : UNSURE_MS;
  const kept: Kept = old ? { ...old, ...bill, rules: BRAND_RULES, until: now + (passing ? SOFT_MS : UNSURE_MS) } : { at: now, until: now + lasts, rules: BRAND_RULES, paid, read, ...bill };
  remember(domain, kept);
  // A failure that may pass is not written down, but what was paid is.
  if (!passing || billed !== was?.billed) await writeDisk(domain, passing && !old ? { ...kept, read: null, until: 0 } : kept);
  return kept.read!;
}

let running = 0;
const waiting: (() => void)[] = [];
/** One of the READS_AT_ONCE places. False when too many wait already. */
function place(): Promise<boolean> {
  if (running < READS_AT_ONCE) return running++, Promise.resolve(true);
  if (waiting.length >= READS_WAITING_MOST) return Promise.resolve(false);
  return new Promise((done) => waiting.push(() => (running++, done(true))));
}
function leave() {
  running--;
  waiting.shift()?.();
}

interface Flight {
  /** Our own read's verdict, once it is in and the paid look goes on. */
  early: BrandRead | null;
  done: Promise<BrandRead>;
}
const flights = new Map<string, Flight>();
/** Is this website being read right now? What it gives lands in the store by itself. */
export const readingNow = (domain: string): boolean => flights.has(tidy(domain));

export interface BrandOpts {
  /** The member asked to read the site again. */
  again?: boolean;
  /** Wait no longer than this: then the best so far. The read goes on, and what it finds is kept. */
  waitMs?: number;
  nowMs?: number;
}
/**
 * A company's brand by its website: kept from a read not long ago, else read now. One read at a time for a site, however many
 * ask. Never throws: a site that cannot be read gives the clean neutral look, why, and what to ask.
 */
export async function brandOf(website: string, o: BrandOpts = {}): Promise<BrandRead> {
  const domain = tidy(website);
  const now = o.nowMs ?? Date.now();
  const at = new Date(now).toISOString();
  const kept = await keptOf(domain);
  if (lookupOff()) return kept?.read ?? plain(domain, at);
  let flight = flights.get(domain);
  if (!flight) {
    const fresh = !!kept?.read && kept.rules === BRAND_RULES && (o.again ? now - kept.at < AGAIN_MS : now < kept.until);
    if (fresh) return kept!.read!;
    const f: Flight = { early: null, done: Promise.resolve(null as never) };
    const busy = () => kept?.read ?? plain(domain, at, `Merlin is still reading ${domain}.`);
    /** A read that broke off is not tried again at every opening of the page. */
    const broke = () => {
      const read = kept?.read ?? plain(domain, at, `${domain} could not be read just now.`);
      remember(domain, { ...(kept ?? { at: now, rules: BRAND_RULES, paid: false }), read, until: now + SOFT_MS, rules: BRAND_RULES });
      return read;
    };
    f.done = (async () => {
      if (!(await place())) return busy();
      try {
        return await readNow(domain, kept, !!o.again, now, (r) => void (f.early = r));
      } catch (e) {
        // What kind and where, never the message: it can hold the website, and whose client that is stays with the member.
        console.error("brand: a site could not be read", e instanceof Error ? `${e.name} ${/([^/\\(\s]+:\d+):\d+\)?/.exec(e.stack ?? "")?.[1] ?? ""}` : "error");
        return broke();
      } finally {
        leave();
      }
    })().finally(() => flights.delete(domain));
    flights.set(domain, (flight = f));
  }
  if (o.waitMs === undefined) return flight.done;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soFar = new Promise<BrandRead>((done) => (timer = setTimeout(() => done(flight.early ?? kept?.read ?? plain(domain, at, `Merlin is still reading ${domain}.`)), o.waitMs)));
  return Promise.race([flight.done, soFar]).finally(() => clearTimeout(timer));
}
