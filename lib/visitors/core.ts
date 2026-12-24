/**
 * The rules of "companies looking at fractionals", with nothing outside them: what a site may send, which visitors are never
 * looked up, which companies are never one, and who may see what. No imports from the server; scripts/test-visitors.mts
 * drives every rule here.
 */

/** Different fractionals a company must have looked at, in one function, before anyone but their owners sees it. */
export const POOL_PEOPLE = 3;
export const POOL_DAYS = 7;
/** Days a daily total is kept. */
export const VISITORS_KEEP_DAYS = 60;
/** One company, one page, one day: views past this add nothing. */
export const PAIR_DAILY = 20;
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
/** The day it is in New York, so an evening visit in the United States is not tomorrow's. `back`: that many days earlier. */
export function dayOf(ms: number, back = 0): string {
  const day = EAST.format(ms);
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

/* ---------- whose network it is ---------- */

/** Why a visit names no company. */
export const RULED = ["abroad", "california", "home", "hosting", "vpn", "public", "ours", "peer", "unknown"] as const;
export type Ruled = (typeof RULED)[number];
export const RULED_WORDS: Record<Ruled, string> = {
  abroad: "Outside the United States", california: "California, not asked the paid source", home: "Home, mobile and internet providers", hosting: "Hosting and cloud", vpn: "VPNs and security gateways",
  public: "Universities and government", ours: "Revenue Nomad and Merlin", peer: "Other fractionals", unknown: "No company found",
};

const words = (list: string) => new RegExp(`\\b(?:${list})\\b`, "i");
/** By the network owner's name, as the internet's registries give it. */
const VPN_NAMES = words("vpn|proxy|zscaler|netskope|forcepoint|palo alto networks|prisma access|iboss|cato networks|datacamp|m247|packethub|nordvpn|expressvpn|mullvad|surfshark|proton ag|tzulo|private layer|cloudflare|opendns|umbrella|apple private relay|icloud");
const HOSTING_NAMES = words("amazon|aws|google|microsoft|azure|oracle|digitalocean|linode|akamai|fastly|vultr|choopa|constant company|ovh|hetzner|contabo|leaseweb|rackspace|equinix|godaddy|ionos|dreamhost|hostgator|bluehost|namecheap|hostinger|liquid web|inmotion|unified layer|alibaba|tencent|scaleway|quadranet|psychz|colocrossing|hostwinds|hosting|host|hosted|servers?|datacenters?|data centers?|colo|colocation|cloud|vps|cdn");
const HOME_NAMES = words("comcast|xfinity|verizon|at&t|att|t-mobile|sprint|charter|spectrum|time warner cable|cox|centurylink|lumen|level 3|qwest|frontier|windstream|altice|optimum|cablevision|suddenlink|mediacom|wideopenwest|wow|rcn|astound|grande|sonic|ziply|tds|consolidated communications|hawaiian telcom|gci|earthlink|hughes|viasat|starlink|space exploration|metronet|breezeline|atlantic broadband|midcontinent|midco|cogent|zayo|hurricane electric|gtt|arelion|telia|ntt|tata|crown castle|us cellular|cellco|cellular|wireless|mobile|telecom|telecommunications?|telephone|telco|communications|broadband|cable|cablevision|fiber|fibre|internet|isp|online services|satellite|dsl");
const PUBLIC_NAMES = words("university|universities|college|school|schools|school district|institute of technology|academy|county|city of|town of|village of|state of|commonwealth of|government|federal|department|dept|ministry|army|navy|air force|military|court|courts|library|libraries|usda|nasa|national laboratory|k-?12|public");
const OURS = /(^|\.)revenuenomad\.com$/;

/** Domains of those same networks: what an address on one is called says who carries it. */
const HOME_HOSTS = new Set("comcast.com comcast.net comcastbusiness.net xfinity.com verizon.com verizon.net verizon-gni.net verizonwireless.com myvzw.com verizonbusiness.com att.com att.net sbcglobal.net bellsouth.net ameritech.net pacbell.net swbell.net t-mobile.com tmobile.com tmodns.net sprint.com spcsdns.net uscellular.com charter.com charter.net spectrum.com spectrum.net rr.com twc.com twcbiz.com cox.com cox.net centurylink.com centurylink.net centurytel.net embarqhsd.net lumen.com level3.com level3.net qwest.net frontier.com frontiernet.net windstream.com windstream.net altice.com alticeusa.com optimum.com optimum.net optonline.net suddenlink.net mediacomcc.com mediacomcable.com mchsi.com wowway.com wowinc.com rcn.com rcn.net astound.com grandecom.net sonic.net sonic.com ziplyfiber.com tds.net consolidated.net hawaiiantel.net hawaiiantel.com gci.com gci.net earthlink.net hughesnet.com hughes.com viasat.com starlink.com starlinkisp.net spacex.com googlefiber.com gfiber.com cableone.net sparklight.com metronet.com metronetinc.com breezeline.com atlanticbb.net midco.com midco.net cogentco.com zayo.com he.net gtt.net telia.net arelion.com ntt.net crowncastle.com lightpath.com everstream.net segra.com uniti.com firstlight.net bell.ca rogers.com telus.com shaw.ca vodafone.com bt.com orange.com telekom.de".split(" "));
const HOSTING_HOSTS = new Set("amazonaws.com amazon.com google.com googleusercontent.com 1e100.net microsoft.com azure.com oracle.com oraclecloud.com ibm.com softlayer.com digitalocean.com linode.com linodeusercontent.com akamai.com akamaitechnologies.com fastly.com fastly.net vultr.com vultrusercontent.com choopa.com ovh.com ovh.net ovh.us ovhcloud.com hetzner.com hetzner.de your-server.de contabo.com contaboserver.net leaseweb.com rackspace.com equinix.com godaddy.com secureserver.net ionos.com 1and1.com dreamhost.com hostgator.com bluehost.com namecheap.com hostinger.com liquidweb.com inmotionhosting.com unifiedlayer.com alibabacloud.com alibaba.com tencent.com scaleway.com kamatera.com hostwinds.com colocrossing.com quadranet.com psychz.net servermania.com interserver.net phoenixnap.com render.com railway.app railway.com vercel.com netlify.com heroku.com fly.io gmail.com outlook.com hotmail.com yahoo.com aol.com icloud.com proton.me".split(" "));
const VPN_HOSTS = new Set("cloudflare.com zscaler.com zscaler.net zscalertwo.net zscalerthree.net netskope.com goskope.com paloaltonetworks.com prismaaccess.com forcepoint.com nordvpn.com expressvpn.com surfshark.com protonvpn.com mullvad.net privateinternetaccess.com cyberghostvpn.com tunnelbear.com torproject.org packethub.net datacamp.co.uk cdn77.com m247.com opendns.com".split(" "));
const onList = (h: string, list: ReadonlySet<string>) => {
  for (let at = h; at.includes("."); at = at.slice(at.indexOf(".") + 1)) if (list.has(at)) return true;
  return false;
};

/** A website that is no buyer's, and why, or null. */
export function ruledHost(host: string): Ruled | null {
  if (OURS.test(host)) return "ours";
  if (onList(host, VPN_HOSTS)) return "vpn";
  if (onList(host, HOSTING_HOSTS)) return "hosting";
  if (onList(host, HOME_HOSTS)) return "home";
  if (/\.(edu|gov|mil)$|\.(k12|state|ci|co|cc|lib)\.[a-z]{2}\.us$/.test(host)) return "public";
  if (/(^|[.-])(vpn|proxy)[.-]/.test(host)) return "vpn";
  return /(^|[.-])(telecom|broadband|fiber|wireless|cable|isp)[a-z]*\.(com|net|org|us)$/.test(host) ? "home" : null;
}
/** The company website an address's own name is on ("gw.office.fern.example" is fern.example's), or null when there is none to read. */
export function hostnameSite(hostname: string | null | undefined): string | null {
  const h = hostOf(hostname);
  if (!h) return null;
  const parts = h.split(".");
  return parts.slice(/^(co|com|org|net)$/.test(parts[parts.length - 2]) && parts.length > 2 && parts[parts.length - 1].length === 2 ? -3 : -2).join(".");
}
/** "AS64500 Fernhill Data, Inc." is Fernhill Data, Inc. */
export const orgName = (org: string | null | undefined): string => String(org ?? "").replace(/^AS\d+\s*/i, "").trim().slice(0, 200);
export function ruledOrg(name: string): Ruled | null {
  if (VPN_NAMES.test(name)) return "vpn";
  if (HOSTING_NAMES.test(name)) return "hosting";
  if (HOME_NAMES.test(name)) return "home";
  return PUBLIC_NAMES.test(name) ? "public" : null;
}
const LEGAL = /\b(inc|incorporated|llc|l l c|ltd|limited|corp|corporation|co|company|companies|lp|llp|plc|group|holdings?|the|usa|us|na)\b/g;
const bare = (name: string) => name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(LEGAL, " ").trim().split(/\s+/).filter(Boolean);
/** A network's owner and a website are the same company by name: all its words, or a first word long enough to be a name. */
export function nameIsSite(name: string, host: string): boolean {
  const w = bare(name);
  const stem = host.split(".")[0].replace(/[^a-z0-9]/g, "");
  return !!w.length && !!stem && (w.join("") === stem || (stem.length >= 4 && w[0] === stem) || (stem.length >= 6 && w.join("").startsWith(stem)));
}
/** The name two spellings of one company share, for a look on file. */
export const nameKeyOf = (name: string): string => bare(name).join(" ");

export interface Network {
  org: string | null;
  hostname: string | null;
  country: string | null;
  region: string | null;
}
/** Names an internet provider gives its customers' lines ("pool-8-20-30-40", "cpe-…", "dhcp12"): the site is the provider's, never the visitor's. */
const LINE = /(^|[.-])(dyn|dynamic|dhcp|pool|ppp|pppoe|a?dsl|cust|customers?|clients?|subscribers?|res|residential|cpe|static|broadband)[\d.-]/;
function namesTheLine(hostname: string, address: string): boolean {
  const h = hostname.toLowerCase();
  if (LINE.test(h)) return true;
  const p = address.split(".");
  if (p.length !== 4) return false;
  const digits = h.split(/[^0-9]+/).filter(Boolean).map(Number).join(".");
  const has = (x: string[]) => `.${digits}.`.includes(`.${x.map(Number).join(".")}.`);
  return has(p) || has([...p].reverse()) || has(p.slice(1)) || has(p.slice(0, 3)) || h.includes(p.map((x) => Number(x).toString(16).padStart(2, "0")).join(""));
}
export type Verdict = { s: "company"; host: string } | { s: "ruled"; why: Ruled } | { s: "ask"; name: string };
/**
 * What the first source settles. A cloud or a VPN is never one, whatever the address is called. Otherwise an address called by a
 * company's own website is that company's, its line rented from an internet provider or not; and an owner's name that is one
 * company on file is that company. Else a second source is worth asking, and only for a business's network.
 */
export function readNetwork(n: Network, address: string, onFile: (nameKey: string) => string | null): Verdict {
  if (n.country?.toUpperCase() !== "US") return { s: "ruled", why: n.country ? "abroad" : "unknown" };
  const name = orgName(n.org);
  const org = name ? ruledOrg(name) : null;
  if (org === "vpn" || org === "hosting") return { s: "ruled", why: org };
  const site = hostnameSite(n.hostname);
  const at = site ? ruledHost(site) : null;
  if (at && at !== "home") return { s: "ruled", why: at };
  if (org === "public") return { s: "ruled", why: org };
  if (site && !at && !namesTheLine(n.hostname!, address)) return { s: "company", host: site };
  if (org) return { s: "ruled", why: org };
  if (!name) return { s: "ruled", why: at ?? "unknown" };
  const known = onFile(nameKeyOf(name));
  if (known) return ruledHost(known) ? { s: "ruled", why: ruledHost(known)! } : { s: "company", host: known };
  if (site && !at) return { s: "ruled", why: "home" };
  // The paid source is never sent an address the first one places in California.
  return /^(california|ca)$/i.test(n.region ?? "") ? { s: "ruled", why: "california" } : { s: "ask", name };
}
/** The second source's websites against the network's owner: the one that is the owner by name, or null (unconfirmed). Its percentages prove nothing and are not read. */
export function agreed(name: string, sites: readonly string[]): string | null {
  const hosts = [...new Set(sites.map((x) => hostOf(x)).filter((h): h is string => !!h && !ruledHost(h) && nameIsSite(name, h)))];
  return hosts.length === 1 ? hosts[0] : null;
}

/* ---------- who sees what ---------- */

/** A day's total, with whose page it was: a member's id, or "rn:<profile>" for someone not on Merlin. */
export interface DayRow {
  day: string;
  company: string;
  person: string;
  fn: string;
  page: PageKind;
  n: number;
  /** May count for others: the place is on and has settled, and its owner is a real, open account. */
  counts: boolean;
}
export interface PoolRow {
  company: string;
  fn: string;
  /** Different fractionals looked at in the last 7 days. */
  people: number;
}
export interface OwnRow {
  company: string;
  /** Each day it looked this week, the newest first, and the kinds of page it read that day. */
  days: { day: string; pages: PageKind[]; visits: number }[];
  /** Different days this week. */
  dayCount: number;
  latest: string;
  /** It had looked on an earlier day, as far back as totals are kept. */
  back: boolean;
}
const weekFrom = (nowMs: number) => dayOf(nowMs, POOL_DAYS - 1);

/** What the owner of these pages sees: their own visitors, this week, however few. `rows` go back as far as totals are kept. */
export function ownVisitors(rows: readonly DayRow[], person: string, never: ReadonlySet<string>, nowMs: number): OwnRow[] {
  const from = weekFrom(nowMs);
  const by = new Map<string, Map<string, { pages: Set<PageKind>; visits: number }>>();
  for (const r of rows) {
    if (r.person !== person || never.has(r.company)) continue;
    const days = by.get(r.company) ?? by.set(r.company, new Map()).get(r.company)!;
    const at = days.get(r.day) ?? days.set(r.day, { pages: new Set(), visits: 0 }).get(r.day)!;
    at.pages.add(r.page);
    at.visits += r.n;
  }
  const out: OwnRow[] = [];
  for (const [company, days] of by) {
    const week = [...days].filter(([day]) => day >= from).sort((a, b) => b[0].localeCompare(a[0]));
    if (!week.length) continue;
    out.push({ company, days: week.map(([day, x]) => ({ day, pages: PAGE_KINDS.filter((k) => x.pages.has(k)), visits: x.visits })), dayCount: week.length, latest: week[0][0], back: days.size > 1 });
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
 * What everyone sees: a company that looked at POOL_PEOPLE different fractionals of one function in 7 days, and how many. Never
 * whose pages, when, or how often. A person counts once however many places or views; views never count. `never`: companies left
 * out (every member's own firm).
 */
export function pooled(rows: readonly DayRow[], never: ReadonlySet<string>, nowMs: number): PoolRow[] {
  const from = weekFrom(nowMs);
  const daily = new Map<string, Set<string>>();
  const put = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v);
  const ok = rows.filter((r) => r.day >= from && !never.has(r.company));
  for (const r of ok) put(daily, `${r.day} ${r.company}`, r.person);
  const seen = new Map<string, Set<string>>();
  for (const r of ok) if (r.counts && r.fn && daily.get(`${r.day} ${r.company}`)!.size <= READER_DAILY) put(seen, `${r.company}\n${r.fn}`, r.person);
  const out: PoolRow[] = [];
  for (const [k, who] of seen) {
    if (who.size < POOL_PEOPLE) continue;
    const [company, fn] = k.split("\n");
    out.push({ company, fn, people: who.size });
  }
  return out.sort((a, b) => b.people - a.people || a.company.localeCompare(b.company) || a.fn.localeCompare(b.fn));
}
