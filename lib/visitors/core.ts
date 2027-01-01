/**
 * The rules of "companies looking at fractionals", with nothing outside them: what a site may send, which visitors are never
 * looked up, and who may see what. Whose network an address is on has a file of its own (owner.ts). No imports from the server;
 * scripts/test-visitors.mts drives every rule here.
 */

/** Different fractionals a company must have looked at, beside the reader, before anyone but their owners sees it. */
export const POOL_PEOPLE = 3;
export const POOL_DAYS = 7;
/**
 * Other members who must have a place that counts before a list is shown: with fewer, 3 of them are as good as named. A function with
 * fewer has no list of its own, and its members read the one over every function together (ALL). Fewer there too: no list.
 */
export const POOL_FLOOR = 10;
/** The list over every function together. */
export const ALL = "all";
/** A changed function counts here from this many days after it was first seen, so nobody reads list after list by changing theirs. */
export const FN_SETTLE_DAYS = 7;
/** Members one company is told to as one that looked at others, while its visits are kept. A visit to a member's own place takes none of these. */
export const SHOWN_MAX = 10;
/** Days what a company looked at is kept, and who was shown it after it was last shown. */
export const VISITORS_KEEP_DAYS = 60;
/** Days the scorecard's counts are kept, everyone together, and the day a member first acted on a company shown here. */
export const COUNTS_KEEP_DAYS = 400;
/** A company that looks at more people than this in a day is reading the directory, not hiring from it: that day is left out of the pool. */
export const READER_DAILY = 25;
/** Different people one address may count for in a day. */
export const ADDRESS_PEOPLE_DAILY = 15;
/** A website counts for its owner at once, and for the pool only from this many days after it was added. */
export const SITE_SETTLE_DAYS = 7;
export const SITES_MAX = 3;
/** What a plan holds here (plan.ts). The trial is Pro. */
export type VisitorPlan = "free" | "pro" | "ultra";
/** Companies named for one member in a calendar month by plan (owner, Dec 30, 2026: 75 on Pro). Past it a new one is described, as on Free. A member's own number is plan.ts namesMonth. */
export const NAMES_MONTH_MAX: Record<VisitorPlan, number> = { free: 0, pro: 75, ultra: 200 };
/** Firecrawl credits visits to a member's places may use in a calendar month on Free, where nothing is named (store.ts memberLimits). */
export const FREE_CREDITS_MONTH_MAX = 60;
/**
 * The same for each name a member has in a month, when they have any: 75 names may use 1,950. A named company was estimated at 21 (about ten
 * questions that cost 1 for each name, and half of the answers at 5 not sure enough), and this leaves a quarter more. RN_VISITORS_CREDITS_NAME changes it.
 */
export const NAME_CREDITS_MAX = 26;
/** A company that is described and not named shares what is said of it with this many companies on Merlin, itself included. */
export const FACTS_FLOOR = 5;
/** The first day of the month `nowMs` is in, as the days here go (YYYY-MM-01). */
export const monthOf = (nowMs: number): string => `${dayOf(nowMs).slice(0, 7)}-01`;
export const BODY_MAX = 512;

/** "proof" and "case": the member's own public pages (proofVisits.ts). No website can send either (cleanHit). */
export const PAGE_KINDS = ["profile", "home", "pricing", "about", "other", "proof", "case"] as const;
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
  /** The one-time mark of a member's own test (live.ts), read only while lookSiteEnv is on. */
  mark?: string;
}
export const KEY_RE = /^v_[A-Za-z0-9_-]{16,40}$/;
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** The body a site sends, or null. Any other field is not read. */
export function cleanHit(raw: unknown): Hit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { k, p, t, z, m } = raw as Record<string, unknown>;
  if (typeof k !== "string" || !KEY_RE.test(k)) return null;
  const slug = p === undefined ? "" : typeof p === "string" && SLUG_RE.test(p.toLowerCase()) ? p.toLowerCase() : null;
  if (slug === null) return null;
  const page = slug ? "profile" : t === "home" || t === "pricing" || t === "about" ? t : "other";
  return { key: k, slug, page, zone: typeof z === "string" ? z.slice(0, 60) : "", ...(typeof m === "string" && !slug ? { mark: m.slice(0, 60) } : {}) };
}

/** Merlin's own public pages, by kind (RN_VISITORS_SELF): what is kept of the page someone opened. */
export const SELF_PAGES = ["home", "founding", "beta", "rates", "connector", "privacy", "terms", "data"] as const;
export type SelfPage = (typeof SELF_PAGES)[number];
export interface SelfHit {
  page: SelfPage;
  zone: string;
}
/** What Merlin's own page sends, or null. Any other field is not read. */
export function cleanSelf(raw: unknown): SelfHit | null {
  const { t, z } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const page = SELF_PAGES.find((x) => x === t);
  return page ? { page, zone: typeof z === "string" ? z.slice(0, 60) : "" } : null;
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
/** Revenue Nomad's website. Its fractionals' pages have a line of their own (kind "profiles"); the whole of it is a website only for an admin to add. */
export const RN_HOST = "revenuenomad.com";
/** Website builders that give each website a name of its own under theirs ("yourname.carrd.co"). */
const BUILDERS = new Set([
  "carrd.co", "crd.co", "squarespace.com", "wixsite.com", "wixstudio.com", "webflow.io", "framer.website", "framer.site", "framer.app", "framer.ai", "framer.media", "framer.photos", "framer.wiki", "wordpress.com",
  "weebly.com", "square.site", "godaddysites.com", "mystrikingly.com", "strikingly.com", "jimdosite.com", "jimdofree.com", "site123.me", "webador.com", "durable.site", "hostingersite.com", "myshopify.com",
  "mykajabi.com", "podia.com", "substack.com", "ghost.io", "tumblr.com", "blogspot.com", "super.site", "typedream.app", "softr.app", "lovable.app", "replit.app", "netlify.app", "vercel.app", "pages.dev",
  "web.app", "firebaseapp.com", "github.io", "gitlab.io",
]);
/** Names a builder keeps for itself. */
const BUILDER_OWN = new Set(["account", "accounts", "admin", "api", "app", "blog", "community", "developer", "developers", "docs", "forum", "help", "login", "mail", "status", "support"]);
/** "name": one website of its own at a builder. "builder": the builder's own. Null: at none of them. */
export function builderPage(host: string): "name" | "builder" | null {
  const p = host.split(".");
  const at = p.findIndex((_, i) => BUILDERS.has(p.slice(i).join(".")));
  return at < 0 ? null : at === 1 && !BUILDER_OWN.has(p[0]) ? "name" : "builder";
}
/** The builder a host is at, when it is the builder's own and no website of anyone's: "carrd.co", "support.squarespace.com", "wix.com". */
export const isBuilder = (host: string): boolean => builderPage(host) === "builder" || /(^|\.)wix\.com$/.test(host);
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

/** Pacific Time, by every name a browser on a United States time zone gives it (inUsZone knows no other). */
export const isPacific = (zone: string): boolean => zone === "America/Los_Angeles" || zone === "US/Pacific";
/** The owner's rule: nobody in California goes to Firecrawl. Which state an address is in is known only once it was sent, so a browser on Pacific Time is never looked up. RN_VISITORS_PACIFIC=1 lifts that. */
export const pacificAsked = (env: Record<string, string | undefined> = process.env): boolean => env.RN_VISITORS_PACIFIC === "1";

/** Why a browser on this time zone is never looked up, or null. */
export const zoneRuled = (zone: string): "abroad" | "pacific" | null => (!inUsZone(zone) ? "abroad" : isPacific(zone) && !pacificAsked() ? "pacific" : null);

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
/** The block of addresses one connection can be given, wider than one visitor: an IPv4 one's first three numbers, an IPv6 one's first 48 bits. */
export const blockOf = (address: string): string => (address.includes(":") ? `${networkOf(address).split(":").slice(0, 3).join(":")}::` : address.split(".").slice(0, 3).join("."));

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

/** What a member sees at their own places: every company, however few. `rows` are theirs, as far back as totals are kept. */
export function ownVisitors(rows: readonly Pick<DayRow, "day" | "company" | "page">[], never: ReadonlySet<string>, nowMs: number): OwnRow[] {
  const from = dayOf(nowMs, POOL_DAYS - 1);
  const by = new Map<string, Map<string, Set<PageKind>>>();
  for (const r of rows) {
    if (never.has(r.company)) continue;
    const days = by.get(r.company) ?? by.set(r.company, new Map()).get(r.company)!;
    (days.get(r.day) ?? days.set(r.day, new Set()).get(r.day)!).add(r.page);
  }
  const out: OwnRow[] = [];
  for (const [company, at] of by) {
    const days = [...at].sort((a, b) => b[0].localeCompare(a[0])).map(([day, pages]) => ({ day, pages: PAGE_KINDS.filter((k) => pages.has(k)) }));
    out.push({ company, days, dayCount: days.filter((d) => d.day >= from).length, latest: days[0].day, back: days.length > 1 });
  }
  // Which of two that tie comes first is read.ts's: by their websites, the list would give a locked one's first letters away.
  return out.sort((a, b) => b.latest.localeCompare(a.latest) || b.dayCount - a.dayCount);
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
/** "company": it is the website of a company on file, so nothing is looked up there (store.ts companyOfSite). */
export type PlaceStatus = "working" | "waiting" | "off" | "company";
export const placeStatus = (live: boolean, heard: string | null, nowMs: number): PlaceStatus => (!live ? "off" : heard && heard > dayOf(nowMs, QUIET_DAYS) ? "working" : "waiting");

/* ---------- what others are told ---------- */

/** The function Who's looking goes by for a member, and the one that waits to take its place. */
export interface Settled {
  fn: string;
  next: string | null;
  /** The day `next` was first seen. */
  since: string | null;
}
/** `now` is what their profile says. A first function counts at once; a changed one after FN_SETTLE_DAYS, and back again is no change. */
export function settleFn(had: Settled | null, now: string, nowMs: number): Settled {
  if (!had?.fn || had.fn === now) return { fn: now, next: null, since: null };
  if (had.next !== now || !had.since) return { fn: had.fn, next: now, since: dayOf(nowMs) };
  return had.since <= dayOf(nowMs, FN_SETTLE_DAYS) ? { fn: now, next: null, since: null } : had;
}
const after = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
/** The day a waiting function counts from, or null. */
export const countsFrom = (x: Settled): string | null => (x.next && x.since ? after(x.since, FN_SETTLE_DAYS) : null);

/** A company others are told of, by function (or ALL), and the last day each kind of reader is. Whom it looked at is not in it. */
export interface Due {
  company: string;
  fn: string;
  /** For a reader with no place here. */
  until: string;
  /** For one with a place that it did not look at. Null: too few others for them. */
  linked: string | null;
  /** For one it looked at too: POOL_PEOPLE others beside them. */
  seen: string | null;
}
/**
 * Worked out once a day and saved (lib/visitors/pool.ts): each company that looked at POOL_PEOPLE or more fractionals of one function,
 * or of any, in the last POOL_DAYS finished days, while that function has POOL_FLOOR others. `linked`: the members with a place that
 * counts, by function and over ALL. A person counts once however many places or views. It shows until POOL_DAYS after the visit that
 * makes the last of those people, so it is due on a day that nothing anyone does later moves.
 */
export function dueOf(rows: readonly DayRow[], linked: ReadonlyMap<string, number>, nowMs: number): Due[] {
  const from = dayOf(nowMs, POOL_DAYS);
  const to = dayOf(nowMs, 1);
  const week = rows.filter((r) => r.day >= from && r.day <= to);
  const daily = new Map<string, Set<string>>();
  for (const r of week) (daily.get(`${r.day} ${r.company}`) ?? daily.set(`${r.day} ${r.company}`, new Set()).get(`${r.day} ${r.company}`)!).add(r.person);
  /** The last day it looked at each person, by company and list. */
  const last = new Map<string, Map<string, string>>();
  for (const r of week) {
    if (!r.counts || daily.get(`${r.day} ${r.company}`)!.size > READER_DAILY) continue;
    for (const fn of r.fn ? [r.fn, ALL] : [ALL]) {
      const k = `${r.company}\n${fn}`;
      const who = last.get(k) ?? last.set(k, new Map()).get(k)!;
      if ((who.get(r.person) ?? "") < r.day) who.set(r.person, r.day);
    }
  }
  return [...last].flatMap(([k, who]) => {
    const [company, fn] = k.split("\n");
    const others = linked.get(fn) ?? 0;
    const days = [...who.values()].sort().reverse();
    if (others < POOL_FLOOR || days.length < POOL_PEOPLE) return [];
    // A reader with a place is one of the linked: the rest must still be enough.
    const till = (n: number) => (others > POOL_FLOOR && days[n] ? after(days[n], POOL_DAYS) : null);
    return [{ company, fn, until: after(days[POOL_PEOPLE - 1], POOL_DAYS), linked: till(POOL_PEOPLE - 1), seen: till(POOL_PEOPLE) }];
  });
}
/** The list one member reads: their function's, or the one over every function. `place`: they have one here, on or off, so they may be one of the linked. */
export const listOf = (fn: string, linked: ReadonlyMap<string, number>, place: boolean): string => (fn && (linked.get(fn) ?? 0) - (place ? 1 : 0) >= POOL_FLOOR ? fn : ALL);
/** Whether a saved one is told to this reader today. `looked`: it looked at them too, or it can't be known any more that it didn't. */
export const isDue = (d: Omit<Due, "company" | "fn">, today: string, reader: { place: boolean; looked: boolean }): boolean => ((reader.looked ? d.seen : reader.place ? d.linked : d.until) ?? "") >= today;
