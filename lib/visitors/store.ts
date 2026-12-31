/**
 * Companies looking at fractionals, in Postgres tables of their own (lib/visitors/env.ts): the places that report (a member's
 * website, or Revenue Nomad's profiles), the profiles members linked, one row a day for each company, place and kind of page, and
 * the companies named, with who was shown each. Nothing is in State, the mirror or the backup download, so a busy website never
 * makes the state file grow or a save wait.
 *
 * THE ADDRESS. It is a function's argument from the request to the sources' answers. It is never written, logged, thrown or put
 * in an error. So that one address is asked about once in 30 days, memory alone holds a hash of it, under a key made when the process
 * starts and replaced after 30 days. Neither is written anywhere: IPv4 has so few addresses that a stored hash beside its key would be the
 * address again. A restart forgets both and may ask again, inside the same daily and monthly limits.
 * WHO. A visit counts only for a place that is on, asked again in the very statement that writes it: Off stops at once.
 * WRONG. "Wrong company?" hides a company from that member and is a vote, the owner's tap too. Two votes, or the owner's word on the
 * admin page, hide it from everyone. Undo and "Show again" bring it back at any time: what was found is kept, never changed.
 * NAMES. A company's name goes VISITORS_KEEP_DAYS after its last visit, wrong ones too. The owner's word on it stays with its
 * fingerprint alone, so a name that comes back is hidden or right as before, and the first test counts it once.
 * GONE. Days go after VISITORS_KEEP_DAYS. A closed account takes its places and their days with it at once, and the sweep does it
 * again by the state, with RN_VISITORS off too once anything was ever stored (the mark file).
 */
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import { DATA_DIR, isAdmin, loadSeed, loadState, tableInternals, testAccountIds, type Seed, type State } from "../table";
import { FUNCTIONS, functionOf, isSharedHost } from "../tableFields";
import { workDomain } from "../google/types";
import { ownDomains } from "../paths/place";
import { beforeGone } from "../stopping";
import { inWorker } from "../worker/role";
import { giveWay } from "../stateCopy";
import { spendOf } from "../worker/runs";
import { spendConfig, usdOfCredits } from "../worker/spend";
import { lookHomeOn, lookSiteEnv, selfOn, visitorSitesOn, visitorsOn } from "./env";
import { dropLive, forgetLive, nameLive, noteLive, ownLive, takeLive, takeMark } from "./live";
import { countsFor, siteFor } from "./siteFor";
import { ADDRESS_PEOPLE_DAILY, COUNTS_KEEP_DAYS, KEY_RE, FREE_CREDITS_MONTH_MAX, NAME_CREDITS_MAX, RN_HOST, SHOWN_MAX, SITES_MAX, SLUG_RE, VISITORS_KEEP_DAYS, blockOf, builderPage, dayOf, hostOf, isBuilder, monthOf, networkOf, publicAddress, settleFn, zoneRuled, type Hit, type SelfHit, type SelfPage, type Settled, type VisitorPlan } from "./core";
import { namesMonth } from "./plan";
import type { NotTheirs } from "./words";
import { OPEN_STAGES } from "../pipeline";
import { nameKeyOf, whoseNetwork, type Ask, type Found, type How, type Kind, type OnFile, type Ruled } from "./owner";
import { HIT_PRICE, KIND_PRICE, sourcesNow } from "./sources";
import { SITE_URL } from "../site";

/** Free lookups in one day (whose network an address is), all members together. */
export const LOOKUPS_DAILY = 5_000;
/** Of those, what one website may use in a day, so one busy or abused site never takes everyone's; 5 for each name a month where that is more (memberLimits). Merlin's own pages have as many, counted apart. */
export const SITE_LOOKUPS_DAILY = 500;
/** Free lookups one block of addresses (core.ts blockOf) may use in a day: one IPv6 line holds 65,536 networks, and each would be a new visitor. */
export const BLOCK_LOOKUPS_DAILY = 50;
/** Firecrawl credits in one day and one month for members' visits, all in, everyone together. RN_VISITORS_CREDITS_DAY and RN_VISITORS_CREDITS_MONTH change them. */
export const CREDITS_DAILY = 2_000;
export const CREDITS_MONTH_MAX = 10_000;
const setTo = (v: string | undefined, dflt: number) => (/^\d{1,6}$/.test(v?.trim() ?? "") ? Number(v) : dflt);
export const creditLimits = (env: Record<string, string | undefined> = process.env) => ({ day: setTo(env.RN_VISITORS_CREDITS_DAY, CREDITS_DAILY), month: setTo(env.RN_VISITORS_CREDITS_MONTH, CREDITS_MONTH_MAX) });
/** On Free: credits, networks whose kind is asked (1 credit each), and paid questions about one network's addresses, in a day. */
export const FREE_CREDITS_DAILY = 20;
export const NETWORKS_MEMBER_DAILY = 4;
export const NETWORK_ASKS_DAILY = 2;
/**
 * What visits to one member's places may use of them, by the names they have in a month (plan.ts namesMonth), so more names raise every one of
 * these. With names: NAME_CREDITS_MAX each a month, and a fifth of that in a day, so a flood of visits in one day never takes the month. Half of
 * a day may go to what kind a network is, and one network's addresses (a provider connects many companies) may have a fifth of the paid
 * questions. Never past everyone's. The day's counts are in memory, beside the lookups: a restart forgets them, never the month's.
 */
export const memberLimits = (names: number, env: Record<string, string | undefined> = process.env) => {
  const all = creditLimits(env);
  if (!names) return { day: Math.min(FREE_CREDITS_DAILY, Math.floor(all.day / 5)), month: Math.min(FREE_CREDITS_MONTH_MAX, Math.floor(all.month / 5)), networks: NETWORKS_MEMBER_DAILY, asks: NETWORK_ASKS_DAILY, lookups: SITE_LOOKUPS_DAILY };
  const month = names * setTo(env.RN_VISITORS_CREDITS_NAME, NAME_CREDITS_MAX);
  const day = Math.ceil(month / 5);
  return {
    day: Math.min(day, all.day), month: Math.min(month, all.month),
    networks: Math.max(NETWORKS_MEMBER_DAILY, Math.floor(day / 2)), asks: Math.max(NETWORK_ASKS_DAILY, Math.floor(day / HIT_PRICE / 5)), lookups: Math.max(SITE_LOOKUPS_DAILY, names * 5),
  };
};
/** Of everyone's credits, what the kinds of networks may take: half of a day's, so names are never crowded out, and all of a month's. An answer is kept for ASK_AGAIN_DAYS. */
export const networkLimits = (env: Record<string, string | undefined> = process.env) => {
  const all = creditLimits(env);
  return { day: Math.floor(all.day / 2), month: all.month };
};
/**
 * What Merlin's own pages (noteSelf) may use, a budget of their own beside members' CREDITS_DAILY and CREDITS_MONTH_MAX: neither takes from
 * the other. So the most a month can cost is 10,200 credits, 10,000 for members and 200 for these pages.
 */
export const SELF_CREDITS_DAILY = 20;
export const SELF_CREDITS_MONTH_MAX = 200;
/** Never past a fifth of what members' are set to, so 0 there stops both. */
export const selfLimits = (env: Record<string, string | undefined> = process.env) => {
  const all = creditLimits(env);
  return { day: Math.min(SELF_CREDITS_DAILY, Math.floor(all.day / 5)), month: Math.min(SELF_CREDITS_MONTH_MAX, Math.floor(all.month / 5)) };
};
/** Networks new to Merlin, counted on their own: they never take one of members' (networkLimits). */
export const SELF_NETWORKS_DAILY = 4;
export const SELF_NETWORKS_MONTH_MAX = 25;
/** "Wrong company?" from this many members hides a company from everyone. */
export const VOTES_SETTLE = 2;
/** Lookups waiting or under way; a visit past it is dropped. */
export const LOOKUPS_WAITING_MAX = 50;
/** Companies, places and pages in one day, everyone together; past it nothing new is added that day. */
export const ROWS_DAILY = 5_000;
export const PAGES_MAX = 5_000;
const KNOWN_MAX = 20_000;
const PENDING_MAX = 2_000;
const FLUSH_MS = 5_000;
const SWEEP_MS = 10 * 60_000;
const REST_MS = 10 * 60_000;
/** This many answers of one kind that never came, in a row and for different addresses, and nobody is asked for REST_MS. Fewer pause only their own addresses. */
export const REST_AFTER = 3;
/** One address, and one network, is asked about once in this long. */
export const ASK_AGAIN_DAYS = 30;
const DAY = 86_400_000;

export interface Site {
  key: string;
  /** "merlin": Merlin's own public pages (noteSelf). It has no row and no key a browser could send. */
  /** "proof": the member's own public pages, on Merlin's address or theirs (proofVisits.ts). */
  kind: "website" | "profiles" | "merlin" | "proof";
  member: string;
  host: string;
  live: boolean;
  /** Days, as text: when it was added or last switched on, and last heard from. */
  since: string;
  heard: string | null;
  /** The day the member said the company on file with this website is their own firm. */
  own?: string | null;
}
interface Pending {
  day: string;
  company: string;
  key: string;
  slug: string;
  fn: string;
  page: string;
  person: string;
}
/** Where one address's visit to one place stands today: counted once, however many pages. */
type Counted = "asking" | "later" | "done";
/** Questions under way and the pauses after ones with no answer. Merlin's own pages have theirs apart, so a flood or a fault there never holds up a member's visit. */
interface Queue {
  asking: Map<string, { payer: string; q: Promise<Found> }>;
  restTill: number;
  /** Addresses whose question had no answer, and until when each waits. */
  failed: Map<string, number>;
  /** The addresses of the last questions of each kind that had none, since one had. */
  silent: Map<string, Set<string>>;
}
const queue = (): Queue => ({ asking: new Map(), restTill: 0, failed: new Map(), silent: new Map() });
interface Shared extends Queue {
  own: Queue;
  salt: { at: number; key: Buffer };
  /** The day `people`, `used` and `spent` count. "later" is never remembered as an answer. */
  day: string;
  known: Map<string, Found>;
  people: Map<string, Map<string, Counted>>;
  /** Lookups each website used today. */
  used: Map<string, number>;
  /** Credits the visits to each member's places used today (memberLimits). */
  spent: Map<string, number>;
  /** Networks whose kind was asked today for visits to each member's places. */
  kindsFor: Map<string, number>;
  /** Paid questions about each network's addresses today, by whose visits they were for and its public number. */
  nets: Map<string, number>;
  /** Networks whose kind is being asked now: everyone who comes from one shares the answer. */
  kinds: Map<string, Promise<Kind | null>>;
  hooked: boolean;
  pending: Map<string, Pending>;
  timer: ReturnType<typeof setTimeout> | null;
  lane: Promise<unknown>;
  ready: Promise<Pool> | null;
  url: string;
  saidAt: number;
  sweptAt: number;
  heard: Map<string, string>;
  counts: { counted: number; dropped: number; lookups: number };
  /** The scorecard's counts that wait to be written, by day and word. */
  tally: Map<string, { day: string; what: string; n: number }>;
  /** Each member's visits that wait to be written (visitor_views), by day, member and place. */
  views: Map<string, { day: string; member: string; place: Place; n: number; named: number }>;
  /** The networks each member used Merlin from today, hashed: a visit from one is their own. */
  mine: Map<string, Set<string>>;
  /** Today's visits a network was counted for, by member: what is taken back when it turns out to be their own. */
  seenBy: Map<string, { place: Place; named: boolean }>;
  saidDay: string;
}
const g = globalThis as { __merlinVisitors?: Shared };
const st: Shared = (g.__merlinVisitors ??= {
  salt: { at: 0, key: randomBytes(32) }, day: "", known: new Map(), ...queue(), own: queue(), people: new Map(), used: new Map(), spent: new Map(), kindsFor: new Map(), nets: new Map(), kinds: new Map(), hooked: false, pending: new Map(), timer: null, lane: Promise.resolve(), ready: null, url: "",
  saidAt: 0, sweptAt: 0, heard: new Map(), counts: { counted: 0, dropped: 0, lookups: 0 }, tally: new Map(), saidDay: "", views: new Map(), mine: new Map(), seenBy: new Map(),
});
// A server that was running before these were kept.
st.views ??= new Map();
st.mine ??= new Map();
st.seenBy ??= new Map();
/** Where a visit was: the member's website, their Revenue Nomad profile, or their public pages. */
export type Place = "site" | "profile" | "proof";
/** Counts only. Null while off. */
export const visitorsStatus = () => (visitorsOn() ? { ...st.counts } : null);

/* ---------- the connection ---------- */
const markFile = () => path.join(DATA_DIR, "visitors.on");
const everOn = () => !!process.env.DATABASE_URL && !inWorker() && (visitorsOn() || existsSync(markFile()));
export async function visitorsPool(): Promise<Pool> {
  const url = process.env.DATABASE_URL ?? "";
  if (!st.ready || st.url !== url) {
    st.url = url;
    st.ready = (async () => {
      const [{ getVisitorsPool }, { migrate, VISITORS_MIGRATIONS }] = await Promise.all([import("../db/pool"), import("../db/migrate")]);
      const p = await getVisitorsPool();
      await migrate(p, VISITORS_MIGRATIONS);
      if (!existsSync(markFile())) writeFileSync(markFile(), "Companies looking at fractionals are kept in Postgres (lib/visitors/store.ts). While this file is here, Merlin keeps deleting what must go, with RN_VISITORS off too.\n");
      return p;
    })();
    st.ready.catch(() => (st.ready = null));
  }
  return st.ready;
}
/** Never the error's own words: they could hold a value. */
function say(what: string, e: unknown) {
  if (Date.now() - st.saidAt < 60_000) return;
  st.saidAt = Date.now();
  const code = (e as { code?: unknown })?.code;
  console.error(`visitors: ${what} (${typeof code === "string" && /^\w{1,20}$/.test(code) ? code : "error"})`);
}
/** One at a time, for what reads and then writes. Never from inside another. */
export function inLane<R>(f: () => Promise<R>): Promise<R> {
  const run = st.lane.then(f, f);
  st.lane = run.catch(() => undefined);
  return run;
}

/* ---------- places ---------- */
export async function siteByKey(key: string): Promise<Site | null> {
  if (!KEY_RE.test(key)) return null;
  const r = await (await visitorsPool()).query<Site>("SELECT key, kind, member, host, live, since::text AS since, heard::text AS heard, own::text AS own FROM visitor_sites WHERE key = $1", [key]);
  return r.rows[0] ?? null;
}
const newKey = () => `v_${randomBytes(18).toString("base64url")}`;

export type Added = { ok: true; key: string } | { ok: false; why: "off" } | { ok: false; why: "full" } | { ok: false; why: "heard" } | ({ ok: false } & NotTheirs) | ({ ok: false; why: "company" } & SiteCompany);
/** The company on file whose website a member added, by its name ("This company" when it is one of theirs that is locked for them). `tie`: what it is to them ("your client"), which always stops it. Null: they are asked whether the firm is their own. */
export interface SiteCompany {
  company: string;
  tie: string | null;
}
/**
 * What a company is to a member, from their own seats, case studies and pipeline: "your client", "your past client", "your target" and the
 * like, or null. An employer, past or present, is null: a member's own firm is often on file as that, so they are asked. One that is both is a client.
 */
function tieTo(seed: Seed, s: State, member: string, id: string): string | null {
  const T = tableInternals;
  const deal = s.pipeline?.[member]?.entries.find((e) => e.companyId === id);
  if (deal?.stage === "won") return "your client";
  if (T.memberOwnCompanyIds(seed, s, member).has(id)) {
    const work = T.workedAt(seed, s, member, id);
    if (!work || work.client) return `your ${work?.past ? "past " : ""}client`;
  }
  return !deal ? null : OPEN_STAGES.includes(deal.stage) ? "your target" : "in your pipeline";
}
/**
 * The company on file whose website this is, while it stands in the way: a client, past or present, or one in their pipeline, always
 * does. Any other does until their sign-in email is at it or they said the firm is their own (`own`, the day they did). Null: nothing in the
 * way. A page inside a company's website is the company's too; one at a builder ("yourname.carrd.co") is never the builder's.
 */
export function companyOfSite(seed: Seed, s: State, member: string, site: string, own: string | null): SiteCompany | null {
  const T = tableInternals;
  // Revenue Nomad is on file as a company too. An admin's own website all the same (addWebsite lets nobody else have it), so nothing is asked.
  if (site === RN_HOST && isAdmin(T.memberIndex(seed, s).byId.get(member) ?? null)) return null;
  const { host } = T.sitesAndNames(seed, s);
  const parts = site.split(".");
  const ups = builderPage(site) ? [site] : parts.slice(0, -1).map((_, i) => parts.slice(i).join("."));
  const at = ups.find((x) => host.has(x));
  if (!at) return null;
  const id = host.get(at)!;
  const tie = tieTo(seed, s, member, id);
  const mail = T.memberIndex(seed, s).byId.get(member)?.email ?? "";
  if (!tie && (own || [...ownDomains(mail)].some((d) => site === d || site.endsWith(`.${d}`)))) return null;
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const me = idx.byId.get(member);
  // One of theirs that is still locked for them (a target they added before opening it) is never confirmed by its name.
  const locked = !!tie && !!me && T.identityHidden(g, s, idx, T.tracksOf(seed, s), me, id);
  return { company: locked ? "This company" : g.companies.get(id)?.name || at, tie };
}
/**
 * A website that is no member's own, and why, or null. Revenue Nomad's is an admin's to add, under its plain name alone; Merlin's own pages
 * have a line of their own (noteSelf), so they are nobody's.
 */
function notTheirs(host: string | null, admin: boolean): NotTheirs | null {
  if (!host) return { why: "typed" };
  const why = /(^|\.)merlin\.revenuenomad\.com$/.test(host) || host === SELF.host ? "merlin"
    : host === RN_HOST || host.endsWith(`.${RN_HOST}`) ? (admin && host === RN_HOST ? null : "rn")
    : isBuilder(host) ? "builder"
    : !builderPage(host) && isSharedHost(host) ? "shared"
    : !workDomain(`me@${host}`, new Set()) ? "mail" : null;
  return why && { why, host };
}
/**
 * A member's own website. The same one again gives the key it has. `instead`: one of theirs that was typed wrong, while nothing was ever
 * heard from it. It keeps its key, so a line that is already on the right website works at once. Two members may have the same one.
 * `mine`: they say the company on file whose website it is is their own firm. The day they said so is kept with the website.
 */
export async function addWebsite(member: string, raw: string, nowMs = Date.now(), instead: string | null = null, mine = false): Promise<Added> {
  if (!visitorSitesOn()) return { ok: false, why: "off" };
  await tableInternals.warmSiteNames();
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const host = hostOf(raw);
  const not = notTheirs(host, isAdmin(tableInternals.memberIndex(seed, s).byId.get(member) ?? null));
  if (!host || not) return { ok: false, ...(not ?? { why: "typed" }) };
  return inLane(async () => {
    const p = await visitorsPool();
    const had = (await p.query<{ key: string; host: string; own: string | null }>("SELECT key, host, own::text AS own FROM visitor_sites WHERE member = $1 AND kind = 'website'", [member])).rows;
    const same = had.find((x) => x.host === host);
    const at = companyOfSite(seed, s, member, host, mine ? dayOf(nowMs) : same?.own ?? null);
    if (at) return { ok: false as const, why: "company" as const, ...at };
    // Kept only where there was something to ask.
    const own = mine && companyOfSite(seed, s, member, host, null) ? dayOf(nowMs) : null;
    if (same && own && !same.own) await p.query("UPDATE visitor_sites SET own = $2::date WHERE key = $1", [same.key, own]);
    if (instead && same?.key !== instead) {
      // Two of one website would be one too many: the wrong one goes.
      const r = same
        ? await p.query("DELETE FROM visitor_sites WHERE key = $1 AND member = $2 AND kind = 'website' AND heard IS NULL", [instead, member])
        : await p.query("UPDATE visitor_sites SET host = $3, since = $4::date, own = $5::date WHERE key = $1 AND member = $2 AND kind = 'website' AND heard IS NULL", [instead, member, host, dayOf(nowMs), own]);
      return r.rowCount ? { ok: true as const, key: same?.key ?? instead } : { ok: false as const, why: "heard" as const };
    }
    if (same) return { ok: true as const, key: same.key };
    if (had.length >= SITES_MAX) return { ok: false as const, why: "full" as const };
    const key = newKey();
    await p.query("INSERT INTO visitor_sites (key, kind, member, host, since, own) VALUES ($1, 'website', $2, $3, $4::date, $5::date)", [key, member, host, dayOf(nowMs), own]);
    return { ok: true as const, key };
  });
}
/** One of a member's own websites, taken off with every day companies looked at it. False when it is not theirs. */
export async function removeWebsite(member: string, key: string, nowMs = Date.now()): Promise<boolean> {
  if (!visitorsOn()) return false;
  return inLane(async () => {
    forget((x) => x.person === member && x.key === key);
    // What was saved for others from it still is, so the day it went is kept (setProfiles does the same).
    const r = await (await visitorsPool()).query<{ n: number }>(
      `WITH site AS (DELETE FROM visitor_sites WHERE key = $1 AND member = $2 AND kind = 'website' RETURNING key),
         days AS (DELETE FROM visitor_days WHERE key IN (SELECT key FROM site) RETURNING 1),
         lost AS (INSERT INTO visitor_members (member, lost) SELECT $2, $3::date WHERE EXISTS (SELECT 1 FROM days) ON CONFLICT (member) DO UPDATE SET lost = excluded.lost)
       SELECT count(*)::int AS n FROM site`,
      [key, member, dayOf(nowMs)],
    );
    // The number of visits is one for all their websites: it goes with the last of them.
    const p = await visitorsPool();
    if (r.rows[0].n) (dropLive(null, [key]), await wipeSite(p));
    if (r.rows[0].n && (await hasHome(p))) await p.query("DELETE FROM visitor_views WHERE member = $1 AND place = 'site' AND NOT EXISTS (SELECT 1 FROM visitor_sites WHERE member = $1 AND kind = 'website')", [member]);
    return r.rows[0].n > 0;
  });
}
/** Revenue Nomad's own key, for the server alone to make (no route does). */
export async function profilesKey(nowMs = Date.now()): Promise<string | null> {
  if (!visitorsOn()) return null;
  return inLane(async () => {
    const p = await visitorsPool();
    const had = await p.query<{ key: string }>("SELECT key FROM visitor_sites WHERE kind = 'profiles' LIMIT 1");
    if (had.rows[0]) return had.rows[0].key;
    const key = newKey();
    await p.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ($1, 'profiles', '', $3, $2::date)", [key, dayOf(nowMs), RN_HOST]);
    return key;
  });
}
/**
 * The profiles members linked, with whose each is: a view of any other is dropped, so nobody can make fractionals up. Off stays off.
 * One that is no longer linked takes its days with it, and the day that happened is kept: what was saved for others from them still is
 * (lib/visitors/pool.ts).
 */
export async function setProfiles(key: string, list: readonly { slug: string; fn: string; member: string }[], nowMs = Date.now()): Promise<number> {
  if (!visitorsOn()) return 0;
  const by = new Map<string, { fn: string; member: string }>();
  // Two members on one profile: the first.
  for (const x of list) if (SLUG_RE.test(x.slug) && !by.has(x.slug) && by.size < PAGES_MAX) by.set(x.slug, { fn: FUNCTIONS.includes(x.fn) ? x.fn : "", member: x.member });
  return inLane(async () => {
    const p = await visitorsPool();
    await p.query(
      `WITH t AS (SELECT * FROM unnest($2::text[], $3::text[], $4::text[]) AS t(slug, fn, member)),
         gone AS (DELETE FROM visitor_pages v WHERE v.key = $1 AND v.live AND NOT EXISTS (SELECT 1 FROM t WHERE t.slug = v.slug)),
         days AS (DELETE FROM visitor_days d WHERE d.key = $1 AND NOT EXISTS (SELECT 1 FROM t WHERE t.slug = d.slug) RETURNING d.slug),
         lost AS (INSERT INTO visitor_members (member, lost) SELECT DISTINCT v.member, $5::date FROM days JOIN visitor_pages v ON v.key = $1 AND v.slug = days.slug ON CONFLICT (member) DO UPDATE SET lost = excluded.lost)
       INSERT INTO visitor_pages (key, slug, fn, member, since) SELECT s.key, t.slug, t.fn, t.member, $5::date FROM t JOIN visitor_sites s ON s.key = $1 AND s.kind = 'profiles'
       ON CONFLICT (key, slug) DO UPDATE SET fn = excluded.fn, member = excluded.member`,
      [key, [...by.keys()], [...by.values()].map((x) => x.fn), [...by.values()].map((x) => x.member), dayOf(nowMs)],
    );
    return by.size;
  });
}
const forget = (is: (x: Pending) => boolean) => {
  for (const [k, x] of st.pending) if (is(x)) st.pending.delete(k);
};
/**
 * On or Off for one of this member's own places: a website's key, or "profile". False when it is not theirs. On again starts anew for
 * others, so turning a place off and on never shows whether it was one of the 3 (a profile's earlier days don't count, a website settles again).
 */
export async function setPlace(member: string, id: string, live: boolean, nowMs = Date.now()): Promise<boolean> {
  if (!visitorsOn()) return false;
  const profile = id === "profile";
  // What waits goes first: a visit from before Off is not written after it.
  if (!live) forget((x) => x.person === member && (profile ? !!x.slug : x.key === id));
  const p = await visitorsPool();
  const set = "live = $2, since = CASE WHEN $2 AND NOT live THEN $3::date ELSE since END WHERE member = $1";
  const r = profile ? await p.query(`UPDATE visitor_pages SET ${set}`, [member, live, dayOf(nowMs)]) : await p.query(`UPDATE visitor_sites SET ${set} AND key = $4 AND kind = 'website'`, [member, live, dayOf(nowMs), id]);
  return (r.rowCount ?? 0) > 0;
}

/* ---------- right or wrong ---------- */
/** Companies hidden from everyone: the owner said so, or VOTES_SETTLE members did and the owner did not say it is right. */
const SETTLED = `SELECT company FROM visitor_named WHERE owner = 'wrong'
  UNION SELECT w.company FROM visitor_wrong w LEFT JOIN visitor_named n ON n.company = w.company WHERE n.owner IS DISTINCT FROM 'right' GROUP BY w.company HAVING count(*) >= ${VOTES_SETTLE}`;
export async function settledWrong(): Promise<Set<string>> {
  return new Set((await (await visitorsPool()).query<{ company: string }>(SETTLED)).rows.map((x) => x.company));
}
/** "Wrong company?": this member doesn't see it here until they show it again, and it is one vote, whoever they are. Only for one that was shown to them. */
export async function wrongCompany(member: string, website: string, nowMs = Date.now()): Promise<boolean> {
  const company = hostOf(website);
  if (!visitorsOn() || !company) return false;
  const r = await (await visitorsPool()).query(
    `INSERT INTO visitor_wrong (member, company, day) SELECT member, company, $3::date FROM visitor_shown WHERE member = $1 AND company = $2
     ON CONFLICT (member, company) DO UPDATE SET day = visitor_wrong.day`,
    [member, company, dayOf(nowMs)],
  );
  return !!r.rowCount;
}
/** What stands for a company this member hid, theirs alone. It says nothing of its name, which they may no longer see. */
export const hiddenRef = (member: string, company: string): string => tableInternals.pubId(`hidden ${member} ${company}`);
/** Undo, and "Show again": the vote is gone, and what was found shows again. */
export async function rightCompany(member: string, ref: string): Promise<boolean> {
  if (!visitorsOn()) return false;
  const p = await visitorsPool();
  const had = (await p.query<{ company: string }>("SELECT company FROM visitor_wrong WHERE member = $1", [member])).rows.find((r) => hiddenRef(member, r.company) === ref);
  return !!had && !!(await p.query("DELETE FROM visitor_wrong WHERE member = $1 AND company = $2", [member, had.company])).rowCount;
}
/** A company's fingerprint: one way, under the server's own key, which is not in Postgres. */
const printOf = (company: string): string => tableInternals.pubId(`named ${company}`);
/** The owner's word on a name, or null to take it back. It settles it for everyone and outlives the name. The first test counts it, unless only Merlin's own pages ever had it. */
export async function markCompany(company: string, mark: "right" | "wrong" | null): Promise<boolean> {
  if (!visitorsOn()) return false;
  const r = await (await visitorsPool()).query<{ n: number }>(
    `WITH named AS (UPDATE visitor_named SET owner = $2::text WHERE company = $1 RETURNING 1),
       known AS (SELECT 1 FROM named UNION SELECT 1 FROM visitor_self WHERE company = $1),
       gone AS (DELETE FROM visitor_marks WHERE print = $3 AND $2::text IS NULL AND EXISTS (SELECT 1 FROM known)),
       kept AS (INSERT INTO visitor_marks AS m (print, mark, self) SELECT $3, $2::text, NOT EXISTS (SELECT 1 FROM named) FROM known WHERE $2::text IS NOT NULL
         ON CONFLICT (print) DO UPDATE SET mark = excluded.mark, self = m.self AND excluded.self)
     SELECT count(*)::int AS n FROM known`,
    [company, mark, printOf(company)],
  );
  return r.rows[0].n > 0;
}

/* ---------- who was shown it ---------- */
/**
 * Writes down that this member is shown these companies, and answers with those of `others` they may be told of: SHOWN_MAX members a
 * company, whoever came first, and being told takes a place. One at their `own` place is always told, and takes none.
 */
export async function claimShown(member: string, own: readonly string[], others: readonly string[], nowMs = Date.now()): Promise<Set<string>> {
  if (!own.length && !others.length) return new Set();
  return inLane(async () => {
    const p = await visitorsPool();
    const day = dayOf(nowMs);
    if (own.length)
      await p.query("INSERT INTO visitor_shown AS v (company, member, first, last, place) SELECT DISTINCT c, $1, $3::date, $3::date, false FROM unnest($2::text[]) AS t(c) ON CONFLICT (company, member) DO UPDATE SET last = greatest(v.last, excluded.last)", [member, own, day]);
    if (!others.length) return new Set<string>();
    const r = await p.query<{ company: string }>(
      `INSERT INTO visitor_shown AS v (company, member, first, last, place) SELECT DISTINCT c, $1, $3::date, $3::date, true FROM unnest($2::text[]) AS t(c)
       WHERE EXISTS (SELECT 1 FROM visitor_shown x WHERE x.company = c AND x.member = $1 AND x.place) OR (SELECT count(*) FROM visitor_shown x WHERE x.company = c AND x.place) < $4
       ON CONFLICT (company, member) DO UPDATE SET last = greatest(v.last, excluded.last), place = true RETURNING company`,
      [member, others, day, SHOWN_MAX],
    );
    return new Set(r.rows.map((x) => x.company));
  });
}
/**
 * The companies this member may see by name on a paid plan (`most` a month, plan.ts namesMonth), and how many names they used this month. `news`: those
 * that aren't open to them anyway, the ones to name first at the front; `latest`: the day it last looked at them, or null for one that looked at others.
 *
 * A name once given stays, whatever the plan does in between, so a member who comes back to Pro sees it again and it isn't counted twice.
 * It counts in the month it was given, and in a later one when the company looks at them again and there is room. One this member hid
 * with "Wrong company?" still counts: "Show again" brings its name back. One that is hidden from everyone doesn't.
 */
export async function claimNames(member: string, most: number, news: readonly { company: string; latest: string | null }[], nowMs = Date.now()): Promise<{ named: Set<string>; used: number }> {
  if (!most) return { named: new Set(), used: 0 };
  return inLane(async () => {
    const p = await visitorsPool();
    const [today, month] = [dayOf(nowMs), monthOf(nowMs)];
    const rows = (
      await p.query<{ company: string; month: string; last: string; wrong: boolean }>(
        `SELECT company, month::text AS month, last::text AS last, company IN (${SETTLED}) AS wrong FROM visitor_names WHERE member = $1`,
        [member],
      )
    ).rows;
    const named = new Set(rows.map((r) => r.company));
    const counts = new Set(rows.filter((r) => r.month === month).map((r) => r.company));
    let used = rows.filter((r) => r.month === month && !r.wrong).length;
    const add: string[] = [];
    // New ones first: what was named before is seen by name either way.
    for (const x of [...news.filter((x) => !named.has(x.company)), ...news.filter((x) => named.has(x.company) && !!x.latest && x.latest >= month)]) {
      if (used >= most || counts.has(x.company)) continue;
      counts.add(x.company);
      named.add(x.company);
      add.push(x.company);
      used++;
    }
    if (add.length) await p.query("INSERT INTO visitor_names (member, company, month, last) SELECT $1, c, $3::date, $4::date FROM unnest($2::text[]) AS t(c) ON CONFLICT DO NOTHING", [member, add, month, today]);
    const seen = news.map((x) => x.company).filter((x) => named.has(x));
    if (seen.length) await p.query("UPDATE visitor_names SET last = $3::date WHERE member = $1 AND company = ANY($2) AND last < $3::date", [member, seen, today]);
    return { named, used };
  });
}
/** Members who added a company to their pipeline, or wrote to it, once it was shown to them: the day they first did. For the second test. */
export async function noteActed(nowMs = Date.now()): Promise<void> {
  const p = await visitorsPool();
  const rows = (await p.query<{ member: string; company: string; first: string }>("SELECT member, company, first::text AS first FROM visitor_shown v WHERE member NOT LIKE 'gone:%' AND NOT EXISTS (SELECT 1 FROM visitor_acted a WHERE a.member = v.member)")).rows;
  if (!rows.length) return;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const { host } = tableInternals.sitesAndNames(seed, s);
  for (const r of rows) {
    const id = host.get(r.company);
    const dates = (s.pipeline?.[r.member]?.entries ?? []).filter((e) => id && e.companyId === id).flatMap((e) => [...Object.values(e.dates), e.lastOut]);
    const day = dates.map((x) => Date.parse(x ?? "")).filter((ms) => ms <= nowMs && dayOf(ms) >= r.first).map((ms) => dayOf(ms)).sort()[0];
    if (day) await p.query("INSERT INTO visitor_acted (member, day) VALUES ($1, $2::date) ON CONFLICT DO NOTHING", [r.member, day]);
  }
}

/* ---------- who ---------- */
/** The Revenue Nomad profile a member added to Merlin themselves, or null. */
export function profileSlug(s: State, member: string): string | null {
  const r = s.rnlink?.[member];
  const url = r?.imported ? (r.kept?.url ?? r.data?.profileUrl) : null;
  if (!url) return null;
  const at = /\/operators\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? "";
  return SLUG_RE.test(at) ? at : null;
}
/** Revenue Nomad was asked and has no public page for them, so there is none to add. An old answer that was let go (lib/rnlink/expire.ts) keeps no `at`: not asked. */
export function noProfile(s: State, member: string): boolean {
  const r = s.rnlink?.[member];
  return !!r?.at && !(r.found && (r.kept?.url ?? r.data?.profileUrl));
}
/** Every member's own firm: a visit from one is a peer looking, never a client. */
export function memberFirms(seed: Seed, s: State): Set<string> {
  const out = new Set<string>();
  for (const m of tableInternals.memberIndex(seed, s).byId.values()) for (const d of ownDomains(m.email ?? "")) out.add(d);
  return out;
}
export const realAccount = (seed: Seed, s: State, id: string): boolean => !!tableInternals.memberIndex(seed, s).byId.get(id) && !s.closures?.[id] && !testAccountIds(seed.members, s).has(id);
/** Merlin looks for them: a real account, or an admin's own (the owner tries it first). An admin's places never count for others: that asks realAccount. */
export const sees = (seed: Seed, s: State, id: string): boolean => {
  const m = tableInternals.memberIndex(seed, s).byId.get(id);
  return !!m && !s.closures?.[id] && (isAdmin(m) || realAccount(seed, s, id));
};

/**
 * The function each of these members goes by here (core.ts settleFn), and the day their place was last taken away. It is written down so
 * a change waits its days, and the state is read in the lane, so changes that come fast are still one after another.
 */
export async function settledFns(ids: readonly string[], nowMs = Date.now()): Promise<Map<string, Settled & { lost: string | null }>> {
  if (!ids.length) return new Map();
  return inLane(async () => {
    const p = await visitorsPool();
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const byId = tableInternals.memberIndex(seed, s).byId;
    const had = new Map((await p.query<Settled & { member: string; lost: string | null }>("SELECT member, fn, next, since::text AS since, lost::text AS lost FROM visitor_members WHERE member = ANY($1)", [ids])).rows.map((r) => [r.member, r]));
    const out = new Map(ids.flatMap((id) => {
      const m = byId.get(id);
      const was = had.get(id);
      return m ? [[id, { ...settleFn(was ?? null, fnOf(s, m), nowMs), lost: was?.lost ?? null }] as const] : [];
    }));
    const moved = [...out].filter(([id, x]) => { const w = had.get(id); return !w || w.fn !== x.fn || w.next !== x.next || w.since !== x.since; });
    if (moved.length)
      await p.query("INSERT INTO visitor_members (member, fn, next, since) SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[]) ON CONFLICT (member) DO UPDATE SET fn = excluded.fn, next = excluded.next, since = excluded.since", [
        moved.map(([id]) => id), moved.map(([, x]) => x.fn), moved.map(([, x]) => x.next), moved.map(([, x]) => x.since),
      ]);
    return out;
  });
}

/* ---------- a visit ---------- */
/** Memory lets go of what is over: the key and all it hashed after ASK_AGAIN_DAYS, and yesterday's visitors. On the scheduler's tick too, so it never waits for a visit. */
export function forgetOld(nowMs = Date.now()): void {
  if (nowMs - st.salt.at >= ASK_AGAIN_DAYS * DAY) {
    st.salt = { at: nowMs, key: randomBytes(32) };
    st.known.clear();
    for (const q of [st, st.own]) (q.failed.clear(), q.silent.clear());
    st.people.clear();
  }
  forgetLive(nowMs);
  const day = dayOf(nowMs);
  if (st.day !== day) {
    st.day = day;
    st.people.clear();
    st.used.clear();
    st.spent.clear();
    st.kindsFor.clear();
    st.nets.clear();
    st.mine.clear();
    st.seenBy.clear();
  }
}
/** A member opened Merlin from here: visits to their own places from this network today are theirs, and never counted, looked up or shown. */
export function noteOwn(member: string, raw: string, nowMs = Date.now()): void {
  if (!lookHomeOn()) return;
  const address = publicAddress(raw);
  if (!address) return;
  const hash = hashed(networkOf(address), nowMs);
  if (lookSiteEnv() && !isOwn(hash, member) && ownLive(member, hash, nowMs)) soon();
  if (st.mine.size >= KNOWN_MAX) st.mine.clear();
  (st.mine.get(hash) ?? st.mine.set(hash, new Set()).get(hash)!).add(member);
  const was = st.seenBy.get(`${hash} ${member}`);
  if (!was) return;
  st.seenBy.delete(`${hash} ${member}`);
  view(nowMs, member, was.place, -1, was.named ? -1 : 0);
}
export const isOwn = (hash: string, member: string): boolean => !!st.mine.get(hash)?.has(member);
function view(nowMs: number, member: string, place: Place, n: number, named: number): void {
  const day = dayOf(nowMs);
  const k = `${day} ${place} ${member}`;
  const had = st.views.get(k) ?? st.views.set(k, { day, member, place, n: 0, named: 0 }).get(k)!;
  had.n += n;
  had.named += named;
  soon();
}
/** One visit of a network to a member that day, wherever it went first. Only once Privacy 1.16 holds for that member (siteFor.ts countsFor). */
function viewed(nowMs: number, hash: string, member: string, place: Place): void {
  const k = `${hash} ${member}`;
  if (!lookHomeOn() || !hash || st.seenBy.has(k)) return;
  if (st.seenBy.size >= KNOWN_MAX) st.seenBy.clear();
  st.seenBy.set(k, { place, named: false });
  view(nowMs, member, place, 1, 0);
}
function viewNamed(nowMs: number, hash: string, member: string): void {
  const v = st.seenBy.get(`${hash} ${member}`);
  if (!v || v.named) return;
  v.named = true;
  view(nowMs, member, v.place, 0, 1);
}
function hashed(address: string, nowMs: number): string {
  forgetOld(nowMs);
  return createHmac("sha256", st.salt.key).update(address).digest("base64url").slice(0, 22);
}
/** What a locked company is put in order by, under a key only this process has: its place in a list says nothing of its name. */
export const lockedOrder = (company: string): string => createHmac("sha256", st.salt.key).update(`order ${company}`).digest("base64url");
/** Visitors in memory now: addresses' hashes with an answer, and today's. For a suite. */
export const visitorsHeld = () => ({ answers: st.known.size, today: st.people.size });
/** What a rate limit may count an address by. */
export const addressKey = (address: string, nowMs = Date.now()): string => hashed(address, nowMs);

const DAY_N = "coalesce((SELECT n FROM visitor_counts WHERE day = $1::date AND what = $2), 0)";
type Capped = "lookups" | "networks" | "credits" | "self:lookups" | "self:networks" | "self:credits";
/** Takes `n` of today's `what`, in one statement. False: not that many left. With `month`, not in the month either. */
async function take(p: Pool, day: string, what: Capped, n: number, daily: number, month: number | null): Promise<boolean> {
  const r = await p.query(
    `INSERT INTO visitor_counts AS c (day, what, n) SELECT $1::date, $2, $5::int WHERE ${DAY_N} + $5::int <= $3::int
       AND ($4::int IS NULL OR (SELECT coalesce(sum(n), 0) FROM visitor_counts WHERE what = $2 AND day >= date_trunc('month', $1::date) AND day < date_trunc('month', $1::date) + interval '1 month') + $5::int <= $4::int)
     ON CONFLICT (day, what) DO UPDATE SET n = c.n + excluded.n`,
    [day, what, daily, month, n],
  );
  return r.rowCount === 1;
}
/** One more for the scorecard, written with the next visits. */
function tally(nowMs: number, what: string, n = 1): void {
  const day = dayOf(nowMs);
  const k = `${day} ${what}`;
  const had = st.tally.get(k);
  if (had) had.n += n;
  else st.tally.set(k, { day, what, n });
  soon();
}
function soon(): void {
  // A deploy ends the process: what waits is written then, not in 5 seconds. Only beside the server's own answer to it, so a script still stops.
  if (!st.hooked && process.listenerCount("SIGTERM") > 0) {
    st.hooked = true;
    process.once("SIGTERM", () => beforeGone(flushVisitors()));
  }
  if (st.timer) return;
  st.timer = setTimeout(() => void flushVisitors(), FLUSH_MS);
  st.timer.unref?.();
}
/** What a company on file does that makes its network other people's too: they are never shown as the one that looked. */
const RULED_INDUSTRY: Record<string, Ruled> = {
  "Telecommunications & Connectivity": "home", "Data Centers & Colocation": "hosting", "Higher Education": "public", "K-12 Schools & Districts": "public", "Federal Government": "public",
  "State & Local Government": "public", "Hotels & Resorts": "guest", "Coworking & Flexible Workspace": "guest", "Airlines & Aviation Services": "guest",
};
/** Every company on file by its name (nameKeyOf), and the websites that two of them share. */
interface Names {
  /** A name's website. null: two companies have the name, or the one that does has no website. */
  site: Map<string, string | null>;
  /** The websites of two companies of different names, and the name Merlin shows each under: the first on file. */
  shared: Map<string, string>;
}
const namesKept = new WeakMap<object, Promise<Names>>();
/** "Fernhill" and "Fernhill Data" on one website are one company, on file twice. */
const oneName = (a: string, b: string): boolean => `${a} `.startsWith(`${b} `) || `${b} `.startsWith(`${a} `);
/** Read in steps: a visit never holds the server for the thousands of names on file. */
async function readNames(g: ReturnType<typeof tableInternals.graph>, s: State, host: ReadonlyMap<string, string>): Promise<Names> {
  const out: Names = { site: new Map(), shared: new Map() };
  for (const c of g.companies.values()) {
    const key = nameKeyOf(c.name);
    const at = hostOf(tableInternals.live(c, s, "website"));
    const shown = at ? g.companies.get(host.get(at) ?? "") : undefined;
    const site = shown ? at : null;
    const had = out.site.get(key);
    if (key) out.site.set(key, had === undefined || had === site ? site : null);
    const first = shown && shown.id !== c.id ? nameKeyOf(shown.name) : key;
    if (site && !oneName(first, key)) out.shared.set(site, first);
    const wait = giveWay();
    if (wait) await wait;
  }
  return out;
}
/** One question about a network at a time, whoever asks: the rest wait for its answer. */
function shared(asn: string, q: () => Promise<Kind | null>): Promise<Kind | null> {
  const now = st.kinds.get(asn);
  if (now) return now;
  const asked = q().finally(() => st.kinds.delete(asn));
  st.kinds.set(asn, asked);
  return asked;
}
async function onFile(seed: Seed, s: State): Promise<OnFile> {
  const T = tableInternals;
  await T.warmSiteNames();
  const g = T.graph(seed, s);
  const { host } = T.sitesAndNames(seed, s);
  if (!namesKept.has(g)) namesKept.set(g, readNames(g, s, host));
  const names = await namesKept.get(g)!;
  return {
    named: (key) => (key && names.site.get(key)) || null,
    unsure: (site, key) => {
      const shown = names.shared.get(site);
      return shown !== undefined && !(key && oneName(shown, key));
    },
    has: (site) => host.has(site),
    ruled: (site) => {
      const c = g.companies.get(host.get(site) ?? "");
      if (!c) return null;
      return RULED_INDUSTRY[T.live(c, s, "industry") ?? ""] ?? (T.isFirmNode(c, s) ? "peer" : null);
    },
  };
}
/**
 * Whose network an address is, by the rule in owner.ts, asked once in ASK_AGAIN_DAYS. Every question waits on its own limit here. One that
 * costs counts for `payer`, the member whose place was looked at, against their share (memberLimits) and against
 * everyone's. An answer Merlin already has costs nobody. With none left only the free source is asked.
 */
async function whose(address: string, hash: string, site: Site, payer: string, nowMs: number, seed: Seed, s: State): Promise<Found> {
  // Merlin's own pages ask beside members' places: a member's visit never waits on, or gives up with, one of theirs.
  const self = site.kind === "merlin";
  const lane = self ? "self " : "";
  const line = self ? st.own : st;
  // One question for everyone who waits. When it ended because its own payer had none left, the next one asks from theirs: a page of
  // revenuenomad.com reports to its owner and to the fractional on it at once, and one's limit is never the other's.
  for (;;) {
    const had = st.known.get(hash);
    if (had) return had;
    const now = line.asking.get(hash);
    if (!now) break;
    const x = await now.q;
    if (x.s !== "later" || now.payer === payer) return x;
    if (line.asking.get(hash) === now) line.asking.delete(hash);
  }
  const from = sourcesNow();
  if (!from || nowMs < line.restTill || nowMs < (line.failed.get(hash) ?? 0) || line.asking.size >= LOOKUPS_WAITING_MAX) return { s: "later" };
  const most = memberLimits(namesMonth(s, payer, nowMs));
  const used = st.used.get(site.key) ?? 0;
  if (site.kind !== "profiles" && used >= (self ? SITE_LOOKUPS_DAILY : most.lookups)) return { s: "later" };
  const block = `${lane}block ${hashed(blockOf(address), nowMs)}`;
  const byBlock = st.used.get(block) ?? 0;
  if (byBlock >= BLOCK_LOOKUPS_DAILY) return { s: "later" };
  st.used.set(block, byBlock + 1);
  st.used.set(site.key, used + 1);
  const day = dayOf(nowMs);
  // One at a time, so a limit's last one is never taken twice.
  const may = async (what: Capped, n: number, daily: number, month: number | null) => inLane(async () => take(await visitorsPool(), day, what, n, daily, month));
  /** The month's brake on all paid lookups (lib/worker/spend.ts) has stopped them. */
  const braked = spendOf(s, nowMs, null).level === "stop";
  const answered = async <X>(what: string, q: Promise<X | null>): Promise<X | null> => {
    const x = await q.catch(() => null);
    if (x) {
      line.silent.delete(what);
      return x;
    }
    if (line.failed.size >= KNOWN_MAX) line.failed.clear();
    line.failed.set(hash, nowMs + REST_MS);
    const silent = (line.silent.get(what) ?? line.silent.set(what, new Set()).get(what)!).add(hash);
    if (silent.size >= REST_AFTER) {
      line.silent.delete(what);
      line.restTill = nowMs + REST_MS;
    }
    return null;
  };
  /** A question that costs: its price is taken before it is asked, so the last credits are never spent twice, and put right by what it did cost. */
  const paid = async <X extends { credits: number }>(what: string, price: number, q: () => Promise<X | null>, share = async () => true): Promise<X | null> => {
    const limit = creditLimits();
    const own = selfLimits();
    const month = monthOf(nowMs);
    const today = () => st.spent.get(payer) ?? 0;
    const taken = !braked && (await inLane(async () => {
      const p = await visitorsPool();
      // Merlin's own pages are nobody's month: they have a budget of their own.
      if (self) return take(p, day, "self:credits", price, own.day, own.month);
      const spent = (await p.query<{ n: number }>("SELECT n FROM visitor_spent WHERE member = $1 AND month = $2::date", [payer, month])).rows[0]?.n ?? 0;
      if (today() + price > most.day || spent + price > most.month || !(await take(p, day, "credits", price, limit.day, limit.month))) return false;
      await p.query("INSERT INTO visitor_spent AS v (member, month, n) VALUES ($1, $2::date, $3) ON CONFLICT (member, month) DO UPDATE SET n = v.n + excluded.n", [payer, month, price]);
      if (st.day === day) st.spent.set(payer, today() + price);
      return true;
    }));
    if (!taken) return null;
    const asks = await share();
    const x = asks ? await answered(what, q()) : null;
    // No answer: it may have cost its price, so that stays counted.
    const cost = x ? Math.ceil(x.credits) : asks ? price : 0;
    if (cost !== price && !self && st.day === day) st.spent.set(payer, Math.max(0, today() + cost - price));
    if (cost !== price)
      await (await visitorsPool()).query("WITH own AS (UPDATE visitor_spent SET n = greatest(0, n + $2::int) WHERE member = $3 AND month = $4::date) UPDATE visitor_counts SET n = greatest(0, n + $2::int) WHERE day = $1::date AND what = $5", [day, cost - price, payer, month, self ? "self:credits" : "credits"]);
    return x;
  };
  /** One of the day's questions about networks, for this member: taken before it is asked, and given back when everyone's are gone. */
  const theirNetwork = async (): Promise<boolean> => {
    const n = st.kindsFor.get(payer) ?? 0;
    if (n >= most.networks) return false;
    st.kindsFor.set(payer, n + 1);
    const all = networkLimits();
    if (await may("networks", 1, all.day, all.month)) return true;
    st.kindsFor.set(payer, Math.max(0, (st.kindsFor.get(payer) ?? 0) - 1));
    return false;
  };
  /** The number of the network this address is on, once it is known. */
  let number = "";
  const ask: Ask = {
    network: async (a) => {
      if (!(await (self ? may("self:lookups", 1, SITE_LOOKUPS_DAILY, null) : may("lookups", 1, LOOKUPS_DAILY, null)))) return null;
      st.counts.lookups++;
      const n = await answered("network", from.network(a));
      number = /^AS\d+(?=\s|$)/i.exec(n?.org ?? "")?.[0].toUpperCase() ?? "";
      return n;
    },
    kind: (asn) => shared(lane + asn, async () => {
      const p = await visitorsPool();
      const kept = (await p.query<Kind>("SELECT kind, site FROM visitor_networks WHERE asn = $1 AND day > $2::date", [asn, dayOf(nowMs, ASK_AGAIN_DAYS)])).rows[0];
      if (kept) return kept;
      const k = await paid("kind", KIND_PRICE, () => from.kind(asn), () => (self ? may("self:networks", 1, SELF_NETWORKS_DAILY, SELF_NETWORKS_MONTH_MAX) : theirNetwork()));
      if (!k) return null;
      await p.query("INSERT INTO visitor_networks (asn, kind, site, day) VALUES ($1, $2, $3, $4::date) ON CONFLICT (asn) DO UPDATE SET kind = excluded.kind, site = excluded.site, day = excluded.day", [asn, k.kind, k.site, day]);
      return { kind: k.kind, site: k.site };
    }),
    pointsBack: (name, a) => from.pointsBack(name, a),
    company: async (a) => {
      const at = self ? lane + number : `${payer} ${number}`;
      const left = () => (st.nets.get(at) ?? 0) < (self ? NETWORK_ASKS_DAILY : most.asks);
      if (!left()) return null;
      return (await paid("company", HIT_PRICE, () => from.company(a), async () => left() && !!st.nets.set(at, (st.nets.get(at) ?? 0) + 1)))?.sites ?? null;
    },
  };
  const asked = onFile(seed, s).then((file) => whoseNetwork(address, ask, file)).then((x) => {
    if (x.s === "later") return x;
    if (st.known.size >= KNOWN_MAX) st.known.clear();
    st.known.set(hash, x);
    return x;
  });
  const mine = { payer, q: asked };
  line.asking.set(hash, mine);
  try {
    return await asked;
  } finally {
    if (line.asking.get(hash) === mine) line.asking.delete(hash);
  }
}

/**
 * One visit the route let through. Nobody waits for it and it never throws. Asked in order, cheapest and most private first: the
 * place is on, the browser is on a United States time zone other than Pacific Time, the address can be known, and only then whose it is. One address at one
 * place is one visit a day in the counts, however many pages it opened.
 */
export async function noteVisit(site: Site, hit: Hit, raw: string, nowMs = Date.now()): Promise<void> {
  try {
    if (!visitorsOn() || !site.live || (site.kind === "profiles") !== !!hit.slug) return;
    await markHeard(site, nowMs);
    const asks = !!sourcesNow();
    if (!asks && !lookSiteEnv()) return;
    // The website of a company that came on file since: nothing is asked, and what was found stays (read.ts tells the member).
    if (site.kind === "website") await tableInternals.warmSiteNames();
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    if (site.kind === "website" && notTheirs(site.host, isAdmin(tableInternals.memberIndex(seed, s).byId.get(site.member) ?? null))) return;
    if (site.kind === "website" && companyOfSite(seed, s, site.member, site.host, site.own ?? null)) return;
    const page = hit.slug ? (await (await visitorsPool()).query<{ fn: string; member: string; live: boolean }>("SELECT fn, member, live FROM visitor_pages WHERE key = $1 AND slug = $2", [site.key, hit.slug])).rows[0] : null;
    const person = page ? page.member : hit.slug ? `rn:${hit.slug}` : site.member;
    const linked = !hit.slug || !!page;
    if (linked && (page?.live === false || !sees(seed, s, person))) return;
    const address = publicAddress(raw);
    const hash = hashed(address ? networkOf(address) : "", nowMs);
    // The live page of the member's own website (siteFor.ts): each visit as it happens, and their own too, which never counts.
    const live = site.kind === "website" && !!address && siteFor(seed, s, site.member);
    if (live && noteLive(site, hash, hit.page, isOwn(hash, person), nowMs)) soon();
    if (!asks || (linked && isOwn(hash, person))) return;
    const count = visitOf(hash, person, nowMs, linked, "", site.kind === "website" && site.host === RN_HOST);
    if (!count || !linked) return;
    if (address && countsFor(seed, s, person, nowMs)) viewed(nowMs, hash, person, site.kind === "profiles" ? "profile" : "site");
    const company = await companyAt(site, person, hit.zone, address, hash, count, nowMs, seed, s);
    if (!company) return;
    if (live) nameLive(site.key, hash, company);
    const x: Pending = { day: dayOf(nowMs), company, key: site.key, slug: hit.slug, fn: page ? page.fn : ((await settledFns([person], nowMs)).get(person)?.fn ?? ""), page: hit.page, person };
    waits(x);
  } catch (e) {
    st.counts.dropped++;
    say("a visit was not counted", e);
  }
}
function waits(x: Pending): void {
  if (st.pending.size >= PENDING_MAX) return void st.counts.dropped++;
  st.pending.set(JSON.stringify([x.day, x.company, x.key, x.slug, x.fn, x.page]), x);
  soon();
}
/** The member's own test of their website (live.ts markFor). */
export async function noteTest(site: Site, mark: string, nowMs = Date.now()): Promise<void> {
  try {
    if (takeMark(mark, site.key, nowMs)) await markHeard(site, nowMs);
  } catch (e) {
    say("a website's test was not kept", e);
  }
}
/** Merlin's code was seen on the website's public page: as good as hearing from it, for a browser that asks not to be tracked. */
export const heardByLook = (site: Pick<Site, "key" | "kind">, nowMs = Date.now()): Promise<void> => markHeard(site, nowMs);
/** The company of one visit, by the same rules at every place, or null: ruled out, not known, or not to be asked now. */
async function companyAt(site: Site, person: string, zone: string, address: string | null, hash: string, count: (what: string) => boolean, nowMs: number, seed: Seed, s: State): Promise<string | null> {
  const no = (what: string): null => (count(what), null);
  const never = zoneRuled(zone);
  if (never) return no(`ruled:${never}`);
  if (!address) return no("ruled:unknown");
  const found = await whose(address, hash, site, person, nowMs, seed, s);
  if (found.s !== "company") return no(found.s === "ruled" ? `ruled:${found.why}` : found.s);
  const company = found.host;
  if (company === site.host || memberFirms(seed, s).has(company)) return no("ruled:peer");
    const day = dayOf(nowMs);
    // Named first, with the owner's earlier word on it: a wrong one is hidden, and on the owner's list to be taken back.
    const first = await (await visitorsPool()).query(
      `INSERT INTO visitor_named AS v (company, how, first, last, owner) VALUES ($1, $2, $3::date, $3::date, (SELECT mark FROM visitor_marks WHERE print = $4))
       ON CONFLICT (company) DO UPDATE SET how = excluded.how, last = excluded.last WHERE v.last < excluded.last RETURNING 1`,
      [company, found.how, day, printOf(company)],
    );
    if ((await settledWrong()).has(company)) return no("ruled:unknown");
    if (first.rowCount) tally(nowMs, "companies");
    count("named");
    viewNamed(nowMs, hash, person);
    return company;
}

/* ---------- the member's own public pages ---------- */
/** The place itself: one for each member with a public page, made the first time one is opened. */
export async function proofSite(member: string, nowMs = Date.now()): Promise<Site> {
  return inLane(async () => {
    const p = await visitorsPool();
    const had = (await p.query<Site>("SELECT key, kind, member, host, live, since::text AS since, heard::text AS heard FROM visitor_sites WHERE member = $1 AND kind = 'proof' LIMIT 1", [member])).rows[0];
    if (had) return had;
    const key = newKey();
    await p.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ($1, 'proof', $2, $3, $4::date)", [key, member, new URL(SITE_URL).hostname, dayOf(nowMs)]);
    return { key, kind: "proof", member, host: new URL(SITE_URL).hostname, live: true, since: dayOf(nowMs), heard: null };
  });
}
/** Someone opened one (proofVisits.ts). Null: the member themselves, or an address with too many places. `company`: null when Merlin can't say. */
export async function noteProofOpen(member: string, raw: string, zone: string, nowMs = Date.now()): Promise<{ key: string; fn: string; company: string | null } | null> {
  if (!lookHomeOn()) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!sees(seed, s, member)) return null;
  const address = publicAddress(raw);
  const hash = hashed(address ? networkOf(address) : "", nowMs);
  if (isOwn(hash, member)) return null;
  const site = await proofSite(member, nowMs);
  const count = visitOf(hash, member, nowMs);
  if (!count) return null;
  if (address && countsFor(seed, s, member, nowMs)) viewed(nowMs, hash, member, "proof");
  const fn = (await settledFns([member], nowMs)).get(member)?.fn ?? "";
  return { key: site.key, fn, company: sourcesNow() ? await companyAt(site, member, zone, address, hash, count, nowMs, seed, s) : null };
}
/** What a company read there, added to its day. */
export async function noteProofRead(member: string, at: { key: string; fn: string; company: string }, reads: readonly { what: string; secs: number }[], talk: boolean, nowMs = Date.now()): Promise<void> {
  if (!sees(await loadSeed(), await loadState(), member)) return;
  const day = dayOf(nowMs);
  for (const page of new Set(reads.map((r) => (r.what === "proof" ? ("proof" as const) : ("case" as const))))) waits({ day, company: at.company, key: at.key, slug: "", fn: at.fn, page, person: member });
  if (reads.length)
    await (await visitorsPool()).query(
      `INSERT INTO visitor_reads AS r (day, member, company, what, secs, talk) SELECT $1::date, $2, $3, t.what, t.secs, $6 FROM unnest($4::text[], $5::int[]) AS t(what, secs)
       ON CONFLICT (day, member, company, what) DO UPDATE SET secs = r.secs + excluded.secs, talk = r.talk OR excluded.talk`,
      [day, member, at.company, reads.map((r) => r.what), reads.map((r) => Math.round(r.secs)), talk],
    );
}
/** A case study that is gone: what companies read of it goes with it. */
export async function forgetReads(member: string, what: string): Promise<void> {
  if (!everOn()) return;
  const p = await visitorsPool();
  if (await hasHome(p)) await p.query("DELETE FROM visitor_reads WHERE member = $1 AND what = ANY($2)", [member, [what, `pdf:${what}`]]);
}
/** Beside the people one address counted for: one of them was for `whole`. */
const WHOLE = "";
/** One address at one place is one visit a day: counts it the first time, and answers with what writes down its outcome, once. Null: that address had too many places. `said` goes before each word. `whole`: the
 * place is all of revenuenomad.com, which every reader of profiles there opens too, so it takes none of the fractionals' ADDRESS_PEOPLE_DAILY. */
function visitOf(hash: string, person: string, nowMs: number, linked = true, said = "", whole = false): ((what: string) => boolean) | null {
  const at = st.people.get(hash) ?? new Map<string, Counted>();
  if (!at.has(person)) {
    if (!whole && at.size - (at.has(WHOLE) ? 2 : 0) >= ADDRESS_PEOPLE_DAILY) return void st.counts.dropped++, null;
    if (st.people.size >= KNOWN_MAX) st.people.clear();
    st.people.set(hash, at.set(person, linked ? "asking" : "done"));
    if (whole) at.set(WHOLE, "done");
    tally(nowMs, linked ? `${said}visits` : "unlinked");
  }
  return (what) => {
    const was = at.get(person);
    if (was === "done" || (was === "later" && what === "later")) return false;
    if (was === "later") tally(nowMs, `${said}later`, -1);
    at.set(person, what === "later" ? "later" : "done");
    tally(nowMs, `${said}${what}`);
    return true;
  };
}

/* ---------- Merlin's own pages ---------- */
const SELF: Site = { key: "merlin", kind: "merlin", member: "", host: new URL(SITE_URL).hostname, live: true, since: "", heard: null };
/** A browser that asks not to be tracked opened one: a number, and nothing about it is read. */
export const noteSelfAsked = (nowMs = Date.now()): void => (selfOn() ? tally(nowMs, "self:asked") : undefined);
/**
 * Someone who isn't signed in opened one of Merlin's own public pages (RN_VISITORS_SELF, app/api/visitors/self). The same rules and sources
 * as a visit to a member, with limits of their own (SELF_CREDITS_DAILY and the rest), kept in a table of its own that nothing a member sees ever reads, and counted under "self:". It is
 * no word from revenuenomad.com. Never throws.
 */
export async function noteSelf(hit: SelfHit, raw: string, nowMs = Date.now()): Promise<void> {
  try {
    if (!selfOn() || !sourcesNow()) return;
    const address = publicAddress(raw);
    const hash = hashed(address ? networkOf(address) : "", nowMs);
    const count = visitOf(hash, SELF.key, nowMs, true, "self:");
    if (!count) return;
    const never = zoneRuled(hit.zone);
    if (never) return void count(`ruled:${never}`);
    if (!address) return void count("ruled:unknown");
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const found = await whose(address, hash, SELF, "", nowMs, seed, s);
    const said = (what: string) => count(what) && what !== "later" && tally(nowMs, "self:looked");
    if (found.s !== "company") return void said(found.s === "ruled" ? `ruled:${found.why}` : found.s);
    if (memberFirms(seed, s).has(found.host)) return void said("ruled:peer");
    said("named");
    await (await visitorsPool()).query(
      "INSERT INTO visitor_self (day, company, page, how) SELECT $1::date, $2, $3, $4 WHERE (SELECT count(*) FROM visitor_self WHERE day = $1::date) < $5 ON CONFLICT DO NOTHING",
      [dayOf(nowMs), found.host, hit.page, found.how, ROWS_DAILY],
    );
  } catch (e) {
    st.counts.dropped++;
    say("a visit was not counted", e);
  }
}
/** A company at Merlin's own pages. */
export interface SelfCompany {
  website: string;
  name: string | null;
  pages: SelfPage[];
  last: string;
  how: How;
  owner: "right" | "wrong" | null;
}
/** What the owner sees of them. `why`: visits with no name, by reason. `asked`: pages opened with Do Not Track or Global Privacy Control on, which are no visits here. */
export interface SelfScore {
  visits: number;
  looked: number;
  named: number;
  asked: number;
  credits: number;
  /** The most credits its visits may use in a day and a month. */
  most: { day: number; month: number };
  why: Partial<Record<Ruled | "unconfirmed" | "later", number>>;
  companies: number;
  names: SelfCompany[];
}
/** For the owner alone (app/api/admin/visitors). Null while RN_VISITORS_SELF is off. */
export async function selfScore(days = 30, nowMs = Date.now()): Promise<SelfScore | null> {
  if (!selfOn()) return null;
  const p = await visitorsPool();
  const from = dayOf(nowMs, days);
  const n = new Map((await p.query<{ what: string; n: number }>("SELECT substr(what, 6) AS what, sum(n)::int AS n FROM visitor_counts WHERE what LIKE 'self:%' AND day > $1::date GROUP BY what", [from])).rows.map((r) => [r.what, r.n]));
  const rows = (
    await p.query<Omit<SelfCompany, "name" | "owner"> & { total: number }>(
      `SELECT company AS website, max(day)::text AS last, array_agg(DISTINCT page) AS pages, (array_agg(how ORDER BY day DESC))[1] AS how, (count(*) OVER ())::int AS total
       FROM visitor_self WHERE day > $1::date GROUP BY company ORDER BY max(day) DESC, company LIMIT ${NAMES_SHOWN}`,
      [from],
    )
  ).rows;
  const marks = new Map((await p.query<{ print: string; mark: "right" | "wrong" }>("SELECT print, mark FROM visitor_marks WHERE print = ANY($1)", [rows.map((r) => printOf(r.website))])).rows.map((r) => [r.print, r.mark]));
  const nameOf = await namesOf();
  const get = (k: string) => n.get(k) ?? 0;
  const why = Object.fromEntries([...n].flatMap(([k, x]) => (k.startsWith("ruled:") ? [[k.slice(6), x]] : k === "unconfirmed" || k === "later" ? [[k, x]] : [])).filter(([, x]) => Number(x) > 0));
  return {
    visits: get("visits"), looked: get("looked"), named: get("named"), asked: get("asked"), credits: get("credits"), most: selfLimits(), why, companies: rows[0]?.total ?? 0,
    names: rows.map(({ total: _, ...r }) => ({ ...r, name: nameOf(r.website)?.name ?? null, owner: marks.get(printOf(r.website)) ?? null })),
  };
}

/** Their function, as their profile or title says it, or "". */
export const fnOf = (s: State, m: { id: string; title?: string | null }): string => {
  const f = s.profiles?.[m.id]?.function || functionOf(m.title ?? "") || "";
  return FUNCTIONS.includes(f) ? f : "";
};
/** The place's line works: the day it was last heard from. */
async function markHeard({ key, kind }: Pick<Site, "key" | "kind">, nowMs: number): Promise<void> {
  const day = dayOf(nowMs);
  if (kind === "profiles") await siteHeard();
  if (st.heard.get(key) === day) return;
  if (st.heard.size >= KNOWN_MAX) st.heard.clear();
  st.heard.set(key, day);
  await (await visitorsPool()).query("UPDATE visitor_sites SET heard = greatest(heard, $2::date) WHERE key = $1", [key, day]);
}

/** Revenue Nomad's site reported in: from here on members see Who's looking (env.ts visitorsSeen). Kept once, in the state, so every page is built anew with it. */
async function siteHeard(): Promise<void> {
  if (!(await loadState()).flags.siteHeard) await tableInternals.mutate((d) => void (d.flags.siteHeard = true));
}

/** Write what waits. Never throws. */
export function flushVisitors(): Promise<void> {
  if (st.timer) clearTimeout(st.timer);
  st.timer = null;
  return inLane(async () => {
    const took = [...st.pending.values()];
    st.pending.clear();
    const counts = [...st.tally.values()];
    st.tally.clear();
    const seen = [...st.views.values()];
    st.views.clear();
    const kinds = takeLive();
    if (!visitorsOn()) return;
    try {
      if (counts.length)
        await (await visitorsPool()).query("INSERT INTO visitor_counts AS c (day, what, n) SELECT * FROM unnest($1::date[], $2::text[], $3::int[]) ON CONFLICT (day, what) DO UPDATE SET n = c.n + excluded.n", [counts.map((x) => x.day), counts.map((x) => x.what), counts.map((x) => x.n)]);
      if (seen.length && lookHomeOn())
        await (await visitorsPool()).query(
          `INSERT INTO visitor_views AS v (day, member, place, n, named) SELECT t.day, t.member, t.place, greatest(0, t.n), greatest(0, t.named) FROM unnest($1::date[], $2::text[], $3::text[], $4::int[], $5::int[]) AS t(day, member, place, n, named)
           ON CONFLICT (day, member, place) DO UPDATE SET n = greatest(0, v.n + (SELECT x.n FROM unnest($1::date[], $2::text[], $3::text[], $4::int[]) AS x(day, member, place, n) WHERE x.day = v.day AND x.member = v.member AND x.place = v.place)),
             named = greatest(0, v.named + (SELECT x.named FROM unnest($1::date[], $2::text[], $3::text[], $5::int[]) AS x(day, member, place, named) WHERE x.day = v.day AND x.member = v.member AND x.place = v.place))`,
          [seen.map((x) => x.day), seen.map((x) => x.member), seen.map((x) => x.place), seen.map((x) => x.n), seen.map((x) => x.named)],
        );
      if (kinds.length && lookSiteEnv())
        await (await visitorsPool()).query(
          `INSERT INTO visitor_kinds AS v (day, key, page, n) SELECT t.day, t.key, t.page, greatest(0, t.n) FROM unnest($1::date[], $2::text[], $3::text[], $4::int[]) AS t(day, key, page, n) JOIN visitor_sites s ON s.key = t.key
           ON CONFLICT (day, key, page) DO UPDATE SET n = greatest(0, v.n + (SELECT x.n FROM unnest($1::date[], $2::text[], $3::text[], $4::int[]) AS x(day, key, page, n) WHERE x.day = v.day AND x.key = v.key AND x.page = v.page))`,
          [kinds.map((x) => x.day), kinds.map((x) => x.key), kinds.map((x) => x.page), kinds.map((x) => x.n)],
        );
      if (!took.length) return;
      const r = await (await visitorsPool()).query(
        `INSERT INTO visitor_days (day, company, key, slug, fn, page)
         SELECT t.* FROM unnest($1::date[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[]) AS t(day, company, key, slug, fn, page)
         JOIN visitor_sites s ON s.key = t.key AND s.live LEFT JOIN visitor_pages p ON p.key = t.key AND p.slug = t.slug
         WHERE (t.slug = '' OR p.live) AND (SELECT count(*) FROM visitor_days c WHERE c.day = t.day) < $7
         ON CONFLICT DO NOTHING`,
        [took.map((x) => x.day), took.map((x) => x.company), took.map((x) => x.key), took.map((x) => x.slug), took.map((x) => x.fn), took.map((x) => x.page), ROWS_DAILY],
      );
      st.counts.counted += r.rowCount ?? 0;
    } catch (e) {
      st.counts.dropped += took.length;
      say("Postgres did not take the last visits; they are dropped", e);
    }
  });
}

/* ---------- deleting ---------- */
const OF_MEMBER = ["visitor_wrong", "visitor_told", "visitor_shown", "visitor_acted", "visitor_members", "visitor_names", "visitor_spent"] as const;
// $2: those whose account can still be restored. A profile of theirs that was off keeps its row, so it is off when they come back.
// One of a company's SHOWN_MAX places stays taken, by nobody ("gone:"), so what one member closes never tells another of a company.
const WIPE = `WITH ${OF_MEMBER.map((x) => `${x}_gone AS (DELETE FROM ${x} WHERE member = ANY($1)${x === "visitor_shown" ? " AND NOT place" : ""})`).join(", ")},
  places AS (UPDATE visitor_shown SET member = 'gone:' || gen_random_uuid() WHERE member = ANY($1) AND place),
  sites AS (DELETE FROM visitor_sites WHERE member = ANY($1) AND kind IN ('website', 'proof') RETURNING key), pages AS (DELETE FROM visitor_pages WHERE member = ANY($1) AND (live OR NOT member = ANY($2)))
  DELETE FROM visitor_days d WHERE d.key IN (SELECT key FROM sites) OR EXISTS (SELECT 1 FROM visitor_pages p WHERE p.member = ANY($1) AND p.key = d.key AND p.slug = d.slug)`;
/** What migration 2105 added goes too, with RN_LOOK_HOME off as well: the tables are there once it was on. */
const HOME_TABLES = ["visitor_views", "visitor_reads"] as const;
const hasHome = async (p: Awaited<ReturnType<typeof visitorsPool>>) => !!(await p.query<{ t: string | null }>("SELECT to_regclass('visitor_reads')::text AS t")).rows[0]?.t;
async function wipeHome(members: string[]): Promise<void> {
  const p = await visitorsPool();
  if (await hasHome(p)) for (const t of HOME_TABLES) await p.query(`DELETE FROM ${t} WHERE member = ANY($1)`, [members]);
}
/** What migration 2106 added goes with its website, and a day with its time, whatever the switch says now. */
async function wipeSite(p: Pool, nowMs?: number): Promise<void> {
  if (!(await p.query<{ t: string | null }>("SELECT to_regclass('visitor_built')::text AS t")).rows[0]?.t) return;
  for (const t of ["visitor_kinds", "visitor_built"]) await p.query(`DELETE FROM ${t} x WHERE NOT EXISTS (SELECT 1 FROM visitor_sites s WHERE s.key = x.key)`);
  if (nowMs) await p.query("DELETE FROM visitor_kinds WHERE day <= $1::date", [dayOf(nowMs, VISITORS_KEEP_DAYS)]);
}
/** A closed account's websites and their keys, its profile (one that was off stays off, with no days, until the account can't be restored), and every day companies looked at either, now. False: Postgres did not answer, and the sweep does it. */
export async function wipeVisitors(member: string): Promise<boolean> {
  if (!everOn()) return true;
  return inLane(async () => {
    try {
      forget((x) => x.person === member);
      for (const [k, x] of st.views) if (x.member === member) st.views.delete(k);
      await (await visitorsPool()).query(WIPE, [[member], [member]]);
      await wipeHome([member]);
      dropLive(member);
      await wipeSite(await visitorsPool());
      return true;
    } catch (e) {
      st.sweptAt = 0;
      say("a member's visitors are still to be deleted; the next look does it", e);
      return false;
    }
  });
}
export const wipeVisitorsSoon = (member: string, ms = 3_000): Promise<boolean> => Promise.race([wipeVisitors(member), new Promise<boolean>((r) => void setTimeout(() => r(false), ms).unref?.())]);

/** The scheduler's look, at most every 10 minutes: what is past its time goes, and what belongs to an account that is no more. Never throws. */
export async function sweepVisitors(nowMs = Date.now(), everyMs = SWEEP_MS): Promise<void> {
  if (!everOn() || nowMs - st.sweptAt < everyMs) return;
  await inLane(async () => {
    try {
      const p = await visitorsPool();
      const [seed, s] = await Promise.all([loadSeed(), loadState()]);
      const ids = (await p.query<{ member: string }>(`SELECT member FROM visitor_sites WHERE kind IN ('website', 'proof') UNION SELECT member FROM visitor_pages ${OF_MEMBER.map((x) => `UNION SELECT member FROM ${x}`).join(" ")}`)).rows.map((r) => r.member).filter((id) => !id.startsWith("gone:"));
      const byId = tableInternals.memberIndex(seed, s).byId;
      const gone = ids.filter((id) => !byId.get(id) || s.closures?.[id]);
      if (gone.length) await p.query(WIPE, [gone, gone.filter((id) => !!s.closures?.[id] && !s.closures[id].purgedAt)]);
      if (await hasHome(p)) {
        const had = (await p.query<{ member: string }>("SELECT member FROM visitor_views UNION SELECT member FROM visitor_reads")).rows.map((r) => r.member).filter((id) => !byId.get(id) || s.closures?.[id]);
        if (had.length) await wipeHome(had);
        for (const t of HOME_TABLES) await p.query(`DELETE FROM ${t} WHERE day <= $1::date`, [dayOf(nowMs, VISITORS_KEEP_DAYS)]);
      }
      await wipeSite(p, nowMs);
      for (const [what, days] of [
        ["visitor_days WHERE day", VISITORS_KEEP_DAYS], ["visitor_told WHERE day", VISITORS_KEEP_DAYS], ["visitor_shown WHERE last", VISITORS_KEEP_DAYS], ["visitor_named WHERE last", VISITORS_KEEP_DAYS],
        ["visitor_networks WHERE day", ASK_AGAIN_DAYS], ["visitor_counts WHERE day", COUNTS_KEEP_DAYS], ["visitor_acted WHERE day", COUNTS_KEEP_DAYS], ["visitor_pool WHERE until", 1],
        ["visitor_self WHERE day", VISITORS_KEEP_DAYS], ["visitor_names WHERE last", VISITORS_KEEP_DAYS], ["visitor_spent WHERE month", VISITORS_KEEP_DAYS],
      ] as const)
        await p.query(`DELETE FROM ${what} <= $1::date`, [dayOf(nowMs, days)]);
      st.sweptAt = nowMs;
    } catch (e) {
      say("the clean-up waits for Postgres", e);
    }
  });
}

/** The profiles visits may count for: those members linked to Merlin themselves, with the function they go by here when they have one. The scheduler keeps the list. */
export async function syncProfiles(nowMs = Date.now()): Promise<void> {
  if (!visitorsOn()) return;
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const slugs = Object.keys(s.rnlink ?? {}).flatMap((member) => (sees(seed, s, member) && profileSlug(s, member) ? [{ member, slug: profileSlug(s, member)! }] : []));
    const fns = await settledFns(slugs.map((x) => x.member), nowMs);
    const key = await profilesKey(nowMs);
    if (key) await setProfiles(key, slugs.map((x) => ({ ...x, fn: fns.get(x.member)?.fn ?? "" })), nowMs);
  } catch (e) {
    say("the list of profiles waits for Postgres", e);
  }
}

/* ---------- the scorecard ---------- */
const WHAT = ["visits", "companies", "named", "unconfirmed", "later", "unlinked", "taps", "lookups", "networks", "credits"] as const;
/**
 * One day of everyone together. `visits`: one address at one place is one. `companies`: different ones that were named that day. `later`:
 * nobody could be asked, because a limit was reached or a source was away. `unlinked`: at profiles nobody linked to Merlin, which are
 * not visits here. `taps`: "Wrong company?".
 */
export type VisitorDayCounts = { day: string; ruled: Partial<Record<Ruled, number>> } & Record<(typeof WHAT)[number], number>;
export interface VisitorScore {
  days: VisitorDayCounts[];
  /** Different companies named in all of those days, whoever has left since. One that is hidden from everyone is none. */
  companies: number;
  /** The first test: what the owner said of the names, each once, however long ago. */
  marks: { right: number; wrong: number };
  /** The second, over the last 90 days: visits, those that got a name, and members who acted on one. */
  trial: { visits: number; named: number; acted: number };
  /** What a named company costs, this calendar month: the credits real members' visits used, and the companies found for them, once for each member. */
  price: { credits: number; companies: number };
  /** Everything asked for visits this calendar month, Merlin's own pages and test accounts too, in credits and dollars. The month's brake (lib/worker/spend.ts, `budgetUsd`) doesn't count it. */
  spend: { credits: number; usd: number; budgetUsd: number };
}
export const TRIAL_DAYS = 90;
/** The scorecard: counts of everyone together, never a company, a member or an address. */
export async function visitorScore(days = 30, nowMs = Date.now()): Promise<VisitorScore> {
  const out: VisitorScore = { days: [], companies: 0, marks: { right: 0, wrong: 0 }, trial: { visits: 0, named: 0, acted: 0 }, price: { credits: 0, companies: 0 }, spend: { credits: 0, usd: 0, budgetUsd: spendConfig().budgetUsd } };
  if (!visitorsOn()) return out;
  const p = await visitorsPool();
  const from = dayOf(nowMs, days);
  const r = await p.query<{ day: string; what: string; n: number }>(
    `SELECT day::text AS day, what, n FROM visitor_counts WHERE day > $1::date
     UNION ALL SELECT day::text, 'taps', count(*)::int FROM visitor_wrong WHERE day > $1::date GROUP BY day ORDER BY 1 DESC, 2`,
    [from],
  );
  const by = new Map<string, VisitorDayCounts>();
  for (const x of r.rows) {
    const d = by.get(x.day) ?? by.set(x.day, { day: x.day, ruled: {}, ...(Object.fromEntries(WHAT.map((k) => [k, 0])) as Record<(typeof WHAT)[number], number>) }).get(x.day)!;
    if (x.what.startsWith("ruled:")) d.ruled[x.what.slice(6) as Ruled] = x.n;
    else if ((WHAT as readonly string[]).includes(x.what)) d[x.what as (typeof WHAT)[number]] = x.n;
  }
  const sums = (
    await p.query<{ companies: number; right: number; wrong: number; visits: number; named: number; acted: number }>(
      `SELECT (SELECT count(*)::int FROM visitor_named WHERE last > $1::date AND company NOT IN (${SETTLED})) AS companies, (SELECT count(*)::int FROM visitor_acted WHERE day > $2::date) AS acted,
         (SELECT count(*)::int FROM visitor_marks WHERE mark = 'right' AND NOT self) AS right, (SELECT count(*)::int FROM visitor_marks WHERE mark = 'wrong' AND NOT self) AS wrong,
         coalesce(sum(n) FILTER (WHERE what = 'visits' AND day > $2::date), 0)::int AS visits, coalesce(sum(n) FILTER (WHERE what = 'named' AND day > $2::date), 0)::int AS named FROM visitor_counts`,
      [from, dayOf(nowMs, TRIAL_DAYS)],
    )
  ).rows[0];
  return { days: [...by.values()], companies: sums.companies, marks: { right: sums.right, wrong: sums.wrong }, trial: { visits: sums.visits, named: sums.named, acted: sums.acted }, price: await priceOf(p, nowMs), spend: await spendThisMonth(p, nowMs) };
}
async function spendThisMonth(p: Pool, nowMs: number): Promise<VisitorScore["spend"]> {
  const credits = (await p.query<{ n: number }>("SELECT coalesce(sum(n), 0)::int AS n FROM visitor_counts WHERE what IN ('credits', 'self:credits') AND day >= $1::date AND day < $1::date + interval '1 month'", [monthOf(nowMs)])).rows[0].n;
  return { credits, usd: usdOfCredits(credits), budgetUsd: spendConfig().budgetUsd };
}
/** Accounts made for a test, and those that are closed, are nobody's real visits: neither what they cost nor what they found is in it. */
async function priceOf(p: Pool, nowMs: number): Promise<VisitorScore["price"]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const month = monthOf(nowMs);
  const spent = (await p.query<{ member: string; n: number }>("SELECT member, n FROM visitor_spent WHERE month = $1::date", [month])).rows;
  const found = (
    await p.query<{ member: string; n: number }>(
      `SELECT member, count(DISTINCT company)::int AS n FROM (
         SELECT x.member, d.company FROM visitor_days d JOIN visitor_sites x ON x.key = d.key WHERE x.member <> '' AND d.day >= $1::date
         UNION ALL SELECT g.member, d.company FROM visitor_days d JOIN visitor_sites x ON x.key = d.key AND x.member = '' JOIN visitor_pages g ON g.slug = d.slug WHERE d.day >= $1::date) t
       WHERE company NOT IN (${SETTLED}) GROUP BY member`,
      [month],
    )
  ).rows;
  const sum = (rows: { member: string; n: number }[]) => rows.reduce((n, r) => n + (realAccount(seed, s, r.member) ? r.n : 0), 0);
  return { credits: sum(spent), companies: sum(found) };
}
/** One name Merlin gave a visit. For the owner alone: which companies, never whose page they read. */
export interface NamedCompany {
  website: string;
  name: string | null;
  id: string | null;
  how: How;
  first: string;
  last: string;
  taps: number;
  owner: "right" | "wrong" | null;
}
export const NAMES_SHOWN = 100;
/** The names the owner hasn't checked, however many are shown. */
export async function uncheckedNames(): Promise<number> {
  return visitorsOn() ? (await (await visitorsPool()).query<{ n: number }>("SELECT count(*)::int AS n FROM visitor_named WHERE owner IS NULL")).rows[0].n : 0;
}
/** Those still to check first. */
export async function namedCompanies(): Promise<NamedCompany[]> {
  if (!visitorsOn()) return [];
  const rows = (
    await (await visitorsPool()).query<Omit<NamedCompany, "name" | "id">>(
      `SELECT n.company AS website, n.how, n.first::text AS first, n.last::text AS last, n.owner, (SELECT count(*)::int FROM visitor_wrong w WHERE w.company = n.company) AS taps FROM visitor_named n ORDER BY (n.owner IS NOT NULL), n.last DESC, n.company LIMIT ${NAMES_SHOWN}`,
    )
  ).rows;
  const nameOf = await namesOf();
  return rows.map((r) => ({ ...r, ...nameOf(r.website) }));
}
/** The company on file with a website, as an admin is shown it. */
async function namesOf(): Promise<(website: string) => { id: string | null; name: string | null }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = tableInternals.graph(seed, s);
  const { host } = tableInternals.sitesAndNames(seed, s);
  return (website) => {
    const id = host.get(website);
    return { id: id ? tableInternals.pubId(id) : null, name: (id && g.companies.get(id)?.name) || null };
  };
}
/** Once a day, yesterday's counts in one log line. Never throws. */
export async function sayVisitorDay(nowMs = Date.now()): Promise<void> {
  const day = dayOf(nowMs, 1);
  if (!visitorsOn() || st.saidDay === day) return;
  try {
    const d = (await visitorScore(2, nowMs)).days.find((x) => x.day === day);
    st.saidDay = day;
    if (d) console.log(["visitors", `day=${d.day}`, ...WHAT.map((k) => `${k}=${d[k]}`), ...Object.entries(d.ruled).map(([k, n]) => `ruled_${k}=${n}`)].join(" "));
  } catch (e) {
    say("yesterday's counts wait for Postgres", e);
  }
}
