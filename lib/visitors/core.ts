/**
 * The rules of "companies looking at fractionals", with nothing outside them: what a site may send, which visitors are never
 * looked up, and who may see what. Whose network an address is on has a file of its own (owner.ts). No imports from the server;
 * scripts/test-visitors.mts drives every rule here.
 */

/** Different fractionals a company must have looked at, in one function and beside the reader, before anyone but their owners sees it. */
export const POOL_PEOPLE = 3;
export const POOL_DAYS = 7;
/** Members one company is ever shown to while its visits are kept. */
export const SHOWN_MAX = 10;
/** Days what a company looked at is kept. */
export const VISITORS_KEEP_DAYS = 60;
/** A company that looks at more people than this in a day is reading the directory, not hiring from it: that day is left out of the pool. */
export const READER_DAILY = 25;
/** Different people one address may count for in a day. */
export const ADDRESS_PEOPLE_DAILY = 15;
/** A website counts for its owner at once, and for the pool only from this many days after it was added. */
export const SITE_SETTLE_DAYS = 7;
export const SITES_MAX = 3;
export const BODY_MAX = 512;

export const PAGE_KINDS = ["profile", "home", "pricing", "about", "other"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

const DAY = 86_400_000;
const EAST = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
/** A day runs from 5 am in New York, so no evening in the United States is two of them. `back`: that many days earlier. */
export function dayOf(ms: number, back = 0): string {
  const day = EAST.format(ms - 5 * 3_600_000);
  return back ? new Date(Date.parse(day) - back * DAY).toISOString().slice(0, 10) : day;
}

/* ---------- what a site sends ---------- */

export interface Hit {
  key: string;
  /** The Revenue Nomad profile viewed; "" on a member's own website. */
  slug: string;
  page: PageKind;
  zone: string;
}
export const KEY_RE = /^v_[A-Za-z0-9_-]{16,40}$/;
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** The body a site sends, or null. Any other field is not read. */
export function cleanHit(raw: unknown): Hit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { k, p, t, z } = raw as Record<string, unknown>;
  if (typeof k !== "string" || !KEY_RE.test(k)) return null;
  const slug = p === undefined ? "" : typeof p === "string" && SLUG_RE.test(p.toLowerCase()) ? p.toLowerCase() : null;
  if (slug === null) return null;
  const page = slug ? "profile" : t === "home" || t === "pricing" || t === "about" ? t : "other";
  return { key: k, slug, page, zone: typeof z === "string" ? z.slice(0, 60) : "" };
}

/** The host a header or a member's words name, lower case and without "www.", or null. */
export function hostOf(raw: string | null | undefined): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(raw ?? "") ? raw! : `https://${raw ?? ""}`);
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(h) ? h : null;
  } catch {
    return null;
  }
}
/** The page is on the site's own host, with or without "www.". A header can be made up: this keeps honest copies out, it proves nothing. */
export const fromHost = (origin: string | null, host: string): boolean => /^https:\/\//i.test(origin ?? "") && !/:\d+$/.test(origin!) && hostOf(origin) === host;

/* ---------- who is never looked up ---------- */

/** Global Privacy Control or Do Not Track. */
export const askedNotTo = (header: (n: string) => string | null): boolean => header("sec-gpc")?.trim() === "1" || header("dnt")?.trim() === "1";

const BOT = /bot|crawl|spider|slurp|scrap|facebookexternalhit|embedly|preview|monitor|uptime|pingdom|curl|wget|python|java\/|go-http|node-fetch|axios|undici|headless|phantom|puppeteer|playwright|selenium|lighthouse|gptbot|claude|perplexity/i;
export const isBot = (ua: string | null): boolean => !ua || ua.length < 20 || BOT.test(ua);

/** The browser's own time zone is one of the United States'. Asked before any lookup, so an address from elsewhere is never sent out. Unknown is no. */
const US_ZONES = new Set(
  "New_York Detroit Chicago Menominee Denver Boise Phoenix Los_Angeles Anchorage Juneau Sitka Metlakatla Yakutat Nome Adak Indianapolis Louisville".split(" ").map((z) => `America/${z}`).concat("Pacific/Honolulu"),
);
export const inUsZone = (zone: string): boolean => US_ZONES.has(zone) || /^America\/(Indiana|Kentucky|North_Dakota)\/[A-Za-z_]+$/.test(zone) || /^US\/(Eastern|Central|Mountain|Pacific|Alaska|Hawaii|Arizona|East-Indiana|Michigan|Indiana-Starke|Aleutian)$/.test(zone);

/** A public address, or null: private, shared and reserved ranges are unknown. IPv6 comes back in full, lower case. */
export function publicAddress(raw: string): string | null {
  const t = raw.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  if (t.includes(":")) return /^[23][0-9a-f]{3}:[0-9a-f:]{2,34}$/.test(t) && !t.startsWith("2002:") && (t.match(/::/g) ?? []).length <= 1 && !t.includes(":::") ? t : null;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(t);
  if (!m) return null;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((x) => x > 255)) return null;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return null;
  if ((a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19))) return null;
  return `${a}.${b}.${c}.${d}`;
}
/** What one answer is remembered for: the address, or an IPv6 one's network (its first half), since a browser changes the rest by the day. */
export function networkOf(address: string): string {
  if (!address.includes(":")) return address;
  const [head, tail] = address.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const all = address.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::`;
}

/* ---------- who sees what ---------- */

/** A company looked at this kind of page of this member's that day. */
export interface DayRow {
  day: string;
  company: string;
  person: string;
  fn: string;
  page: PageKind;
  /** May count for others: the place is on and has settled, and its owner is a real, open account. */
  counts: boolean;
}
export interface PoolRow {
  company: string;
  fn: string;
}
export interface OwnRow {
  company: string;
  /** Each day it looked, the newest first, as far back as totals are kept, and the kinds of page it read that day. */
  days: { day: string; pages: PageKind[] }[];
  /** Different days of the last 7. 0: it last looked before them. */
  dayCount: number;
  latest: string;
  /** It had looked on an earlier day. */
  back: boolean;
}

/** What the owner of these pages sees: their own visitors, however few. `rows` go back as far as totals are kept. */
export function ownVisitors(rows: readonly DayRow[], person: string, never: ReadonlySet<string>, nowMs: number): OwnRow[] {
  const from = dayOf(nowMs, POOL_DAYS - 1);
  const by = new Map<string, Map<string, Set<PageKind>>>();
  for (const r of rows) {
    if (r.person !== person || never.has(r.company)) continue;
    const days = by.get(r.company) ?? by.set(r.company, new Map()).get(r.company)!;
    (days.get(r.day) ?? days.set(r.day, new Set()).get(r.day)!).add(r.page);
  }
  const out: OwnRow[] = [];
  for (const [company, at] of by) {
    const days = [...at].sort((a, b) => b[0].localeCompare(a[0])).map(([day, pages]) => ({ day, pages: PAGE_KINDS.filter((k) => pages.has(k)) }));
    out.push({ company, days, dayCount: days.filter((d) => d.day >= from).length, latest: days[0].day, back: days.length > 1 });
  }
  return out.sort((a, b) => b.latest.localeCompare(a.latest) || b.dayCount - a.dayCount || a.company.localeCompare(b.company));
}

/**
 * Whether a company's visit today deserves telling the owner, and why: it read pricing, looked for the first time, or came back on
 * another day. At most once a company a day: `toldOn` is the day the owner was last told of it (lib/visitors/tick.ts).
 */
export function deservesAlert(r: Pick<OwnRow, "days" | "latest" | "back">, today: string, toldOn: string | null): "pricing" | "first" | "back" | null {
  if (r.latest !== today || toldOn === today) return null;
  if (r.days[0].pages.includes("pricing")) return "pricing";
  return r.back ? "back" : "first";
}

/** A place that has not reported in for this long waits for its line again. */
export const QUIET_DAYS = 14;
export type PlaceStatus = "working" | "waiting" | "off";
export const placeStatus = (live: boolean, heardMs: number | null, nowMs: number): PlaceStatus => (!live ? "off" : heardMs !== null && nowMs - heardMs < QUIET_DAYS * DAY ? "working" : "waiting");

/**
 * What one reader sees of everyone else: a company that looked at POOL_PEOPLE or more fractionals of one function, the reader left
 * out, in the last 7 finished days. Never whose pages, when, how often or how many. Only finished days count, so it changes once a
 * day and nobody can watch it move. A person counts once however many places or views. `never`: companies left out of it for
 * everyone or for this reader.
 */
export function pooled(rows: readonly DayRow[], reader: string | null, never: ReadonlySet<string>, nowMs: number): PoolRow[] {
  const from = dayOf(nowMs, POOL_DAYS);
  const to = dayOf(nowMs, 1);
  const put = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v);
  const ok = rows.filter((r) => r.day >= from && r.day <= to && !never.has(r.company));
  const daily = new Map<string, Set<string>>();
  for (const r of ok) put(daily, `${r.day} ${r.company}`, r.person);
  const seen = new Map<string, Set<string>>();
  for (const r of ok) if (r.counts && r.fn && r.person !== reader && daily.get(`${r.day} ${r.company}`)!.size <= READER_DAILY) put(seen, `${r.company}\n${r.fn}`, r.person);
  // By name: an order by how many would say how many.
  return [...seen].filter(([, who]) => who.size >= POOL_PEOPLE).map(([k]) => ({ company: k.split("\n")[0], fn: k.split("\n")[1] })).sort((a, b) => a.company.localeCompare(b.company) || a.fn.localeCompare(b.fn));
}
