/**
 * Companies looking at fractionals, in Postgres tables of their own (lib/visitors/env.ts): the places that report (a member's
 * website, or Revenue Nomad's profiles), the profiles Merlin knows, and one total a day for each company, place and kind of page.
 * Nothing is in State, the mirror or the backup download, so a busy website never makes the state file grow or a save wait.
 *
 * THE ADDRESS. It is a function's argument from the request to the sources' answers. It is never written, logged, thrown or put
 * in an error. So that one address is asked about once in 30 days, memory alone holds a hash of it, under a key made when the process
 * starts and replaced after 30 days. Neither is written anywhere: IPv4 has so few addresses that a stored hash beside its key would be the
 * address again. A restart forgets both and may ask again, inside the same daily and monthly limits.
 * WHO. A visit counts only for a place that is on, asked again in the very statement that writes it: Off stops at once.
 * GONE. Totals go after VISITORS_KEEP_DAYS. A closed account takes its websites and their totals with it at once, and the sweep
 * does it again by the state, with RN_VISITORS off too once anything was ever stored (the mark file).
 */
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import { DATA_DIR, loadSeed, loadState, tableInternals, testAccountIds, type Seed, type State } from "../table";
import { FUNCTIONS, functionOf, isSharedHost } from "../tableFields";
import { ownDomains } from "../paths/place";
import { inWorker } from "../worker/role";
import { spendOf } from "../worker/runs";
import { visitorSitesOn, visitorsOn } from "./env";
import { ADDRESS_PEOPLE_DAILY, KEY_RE, PAIR_DAILY, SITES_MAX, SLUG_RE, VISITORS_KEEP_DAYS, agreed, dayOf, hostOf, inUsZone, nameKeyOf, networkOf, publicAddress, readNetwork, ruledHost, type Hit, type Ruled } from "./core";
import { HIT_PRICE, sourcesNow } from "./sources";

/** Free lookups in one day (whose network an address is), everyone together. */
export const LOOKUPS_DAILY = 5_000;
/** Of those, what one member's website may use in a day, so one busy or abused site never takes everyone's. */
export const SITE_LOOKUPS_DAILY = 500;
/** Paid hits in one day and one month, 5 credits each: a limit of their own. RN_VISITORS_HITS_DAY and RN_VISITORS_HITS_MONTH change them. */
export const PAID_HITS_DAILY = 20;
export const PAID_HITS_MONTH_MAX = 200;
const setTo = (v: string | undefined, dflt: number) => (/^\d{1,6}$/.test(v?.trim() ?? "") ? Number(v) : dflt);
export const paidLimits = (env: Record<string, string | undefined> = process.env) => ({ day: setTo(env.RN_VISITORS_HITS_DAY, PAID_HITS_DAILY), month: setTo(env.RN_VISITORS_HITS_MONTH, PAID_HITS_MONTH_MAX) });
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
/** One address is asked about once in this long. */
export const ASK_AGAIN_DAYS = 30;
const DAY = 86_400_000;

export interface Site {
  key: string;
  kind: "website" | "profiles";
  member: string;
  host: string;
  live: boolean;
  since: number;
  heard: number | null;
}
interface Pending {
  day: string;
  company: string;
  key: string;
  slug: string;
  fn: string;
  page: string;
  n: number;
}
/** What an address turned out to be. "later": nobody could be asked now, so nothing is remembered. */
type Found = { s: "company"; host: string } | { s: "ruled"; why: Ruled } | { s: "unconfirmed" } | { s: "later" };
interface Shared {
  salt: { at: number; key: Buffer };
  /** The day `people` and `used` count. */
  day: string;
  known: Map<string, Found>;
  asking: Map<string, Promise<Found>>;
  people: Map<string, Set<string>>;
  /** Lookups each website used today. */
  used: Map<string, number>;
  pending: Map<string, Pending>;
  timer: ReturnType<typeof setTimeout> | null;
  lane: Promise<unknown>;
  ready: Promise<Pool> | null;
  url: string;
  saidAt: number;
  sweptAt: number;
  restTill: number;
  heard: Map<string, number>;
  /** Goes up with every change a read must see (lib/visitors/read.ts). */
  version: number;
  counts: { counted: number; dropped: number; lookups: number };
  /** The scorecard's counts that wait to be written, by day and word. */
  tally: Map<string, { day: string; what: string; n: number }>;
  saidDay: string;
}
const g = globalThis as { __merlinVisitors?: Shared };
const st: Shared = (g.__merlinVisitors ??= {
  salt: { at: 0, key: randomBytes(32) }, day: "", known: new Map(), asking: new Map(), people: new Map(), used: new Map(), pending: new Map(), timer: null, lane: Promise.resolve(), ready: null, url: "",
  saidAt: 0, sweptAt: 0, restTill: 0, heard: new Map(), version: 0, counts: { counted: 0, dropped: 0, lookups: 0 }, tally: new Map(), saidDay: "",
});
/** Counts only. Null while off. */
export const visitorsStatus = () => (visitorsOn() ? { ...st.counts } : null);
export const visitorsVersion = () => st.version;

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
function inLane<R>(f: () => Promise<R>): Promise<R> {
  const run = st.lane.then(f, f);
  st.lane = run.catch(() => undefined);
  return run;
}

/* ---------- places ---------- */
type SiteRow = Omit<Site, "since" | "heard"> & { since: Date; heard: Date | null };
const siteOf = (r: SiteRow): Site => ({ ...r, since: r.since.getTime(), heard: r.heard?.getTime() ?? null });
export async function siteByKey(key: string): Promise<Site | null> {
  if (!KEY_RE.test(key)) return null;
  const r = await (await visitorsPool()).query<SiteRow>("SELECT * FROM visitor_sites WHERE key = $1", [key]);
  return r.rows[0] ? siteOf(r.rows[0]) : null;
}
const newKey = () => `v_${randomBytes(18).toString("base64url")}`;

export type Added = { ok: true; key: string } | { ok: false; why: "off" | "website" | "full" };
/** A member's own website. The same one again gives the key it has. */
export async function addWebsite(member: string, raw: string, nowMs = Date.now()): Promise<Added> {
  if (!visitorSitesOn()) return { ok: false, why: "off" };
  const host = hostOf(raw);
  if (!host || isSharedHost(host) || /(^|\.)revenuenomad\.com$/.test(host)) return { ok: false, why: "website" };
  return inLane(async () => {
    const p = await visitorsPool();
    const had = (await p.query<{ key: string; host: string }>("SELECT key, host FROM visitor_sites WHERE member = $1 AND kind = 'website'", [member])).rows;
    const same = had.find((x) => x.host === host);
    if (same) return { ok: true as const, key: same.key };
    if (had.length >= SITES_MAX) return { ok: false as const, why: "full" as const };
    const key = newKey();
    await p.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ($1, 'website', $2, $3, to_timestamp($4 / 1000.0))", [key, member, host, nowMs]);
    st.version++;
    return { ok: true as const, key };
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
    await p.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ($1, 'profiles', '', 'revenuenomad.com', to_timestamp($2 / 1000.0))", [key, nowMs]);
    return key;
  });
}
/** The profiles there are, with each one's function: a view of any other is dropped, so nobody can make fractionals up. Off stays off. */
export async function setProfiles(key: string, list: readonly { slug: string; fn: string }[]): Promise<number> {
  if (!visitorsOn()) return 0;
  const by = new Map(list.map((x) => [x.slug.toLowerCase(), x.fn] as const).filter(([s, f]) => SLUG_RE.test(s) && FUNCTIONS.includes(f)).slice(0, PAGES_MAX));
  return inLane(async () => {
    const p = await visitorsPool();
    await p.query(
      `WITH t AS (SELECT * FROM unnest($2::text[], $3::text[]) AS t(slug, fn)), gone AS (DELETE FROM visitor_pages v WHERE v.key = $1 AND v.live AND NOT EXISTS (SELECT 1 FROM t WHERE t.slug = v.slug))
       INSERT INTO visitor_pages (key, slug, fn) SELECT s.key, t.slug, t.fn FROM t JOIN visitor_sites s ON s.key = $1 AND s.kind = 'profiles' ON CONFLICT (key, slug) DO UPDATE SET fn = excluded.fn`,
      [key, [...by.keys()], [...by.values()]],
    );
    st.version++;
    return by.size;
  });
}
const forget = (is: (x: Pending) => boolean) => {
  for (const [k, x] of st.pending) if (is(x)) st.pending.delete(k);
};
/** On or Off for one of this member's own places: a website's key, or "profile". False when it is not theirs. */
export async function setPlace(member: string, id: string, live: boolean): Promise<boolean> {
  if (!visitorsOn()) return false;
  const slug = id === "profile" ? profileSlug(await loadState(), member) : null;
  if (id === "profile" && !slug) return false;
  // What waits goes first: a visit from before Off is not written after it.
  if (!live) forget((x) => (slug ? x.slug === slug : x.key === id));
  const p = await visitorsPool();
  const r = slug
    ? await p.query("UPDATE visitor_pages v SET live = $2 FROM visitor_sites s WHERE s.key = v.key AND s.kind = 'profiles' AND v.slug = $1", [slug, live])
    : await p.query("UPDATE visitor_sites SET live = $3 WHERE key = $1 AND member = $2 AND kind = 'website'", [id, member, live]);
  st.version++;
  return (r.rowCount ?? 0) > 0;
}

/**
 * "Wrong company?": this member never sees that company here again, and the answers in memory that brought it to their pages are
 * not used again, for anyone. What others see of it stays: one member's word does not take a company from everyone.
 */
export async function wrongCompany(member: string, website: string, nowMs = Date.now()): Promise<boolean> {
  const company = hostOf(website);
  if (!visitorsOn() || !company) return false;
  const slug = profileSlug(await loadState(), member);
  // Only one that was shown to them.
  const r = await (await visitorsPool()).query(
    `INSERT INTO visitor_wrong (member, company, day) SELECT $1, $2, $4::date
     WHERE EXISTS (SELECT 1 FROM visitor_days d JOIN visitor_sites s ON s.key = d.key WHERE d.company = $2 AND (s.member = $1 OR (s.kind = 'profiles' AND d.slug = $3)))
     ON CONFLICT (member, company) DO UPDATE SET day = excluded.day`,
    [member, company, slug ?? "-", dayOf(nowMs)],
  );
  if (!r.rowCount) return false;
  for (const [hash, c] of st.known) if (c.s === "company" && c.host === company && (st.people.get(hash)?.has(member) || (slug && st.people.get(hash)?.has(`rn:${slug}`)))) st.known.set(hash, { s: "ruled", why: "unknown" });
  st.version++;
  return true;
}

/** Undo of the above: they see it again. */
export async function rightCompany(member: string, website: string): Promise<boolean> {
  const r = await (await visitorsPool()).query("DELETE FROM visitor_wrong WHERE member = $1 AND company = $2", [member, hostOf(website) ?? ""]);
  st.version++;
  return !!r.rowCount;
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
/** Every member's own firm: a visit from one is a peer looking, never a client. */
export function memberFirms(seed: Seed, s: State): Set<string> {
  const out = new Set<string>();
  for (const m of tableInternals.memberIndex(seed, s).byId.values()) for (const d of ownDomains(m.email ?? "")) out.add(d);
  return out;
}
export const realAccount = (seed: Seed, s: State, id: string): boolean => !!tableInternals.memberIndex(seed, s).byId.get(id) && !s.closures?.[id] && !testAccountIds(seed.members, s).has(id);

/* ---------- a visit ---------- */
function hashed(address: string, nowMs: number): string {
  if (nowMs - st.salt.at >= ASK_AGAIN_DAYS * DAY) {
    st.salt = { at: nowMs, key: randomBytes(32) };
    st.known.clear();
    st.people.clear();
  }
  const day = dayOf(nowMs);
  if (st.day !== day) {
    st.day = day;
    st.people.clear();
    st.used.clear();
  }
  return createHmac("sha256", st.salt.key).update(address).digest("base64url").slice(0, 22);
}
/** What a rate limit may count an address by. */
export const addressKey = (address: string, nowMs = Date.now()): string => hashed(address, nowMs);

const DAY_N = "coalesce((SELECT n FROM visitor_counts WHERE day = $1::date AND what = $2), 0)";
/** Takes one from today's `what`, in one statement. False: none left. With `month`, none left in the month either. */
async function take(p: Pool, day: string, what: "lookups" | "hits", daily: number, month: number | null): Promise<boolean> {
  const r = await p.query(
    `INSERT INTO visitor_counts AS c (day, what, n) SELECT $1::date, $2, 1 WHERE ${DAY_N} < $3::int
       AND ($4::int IS NULL OR (SELECT coalesce(sum(n), 0) FROM visitor_counts WHERE what = $2 AND day >= date_trunc('month', $1::date) AND day < date_trunc('month', $1::date) + interval '1 month') < $4::int)
     ON CONFLICT (day, what) DO UPDATE SET n = c.n + 1`,
    [day, what, daily, month],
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
  if (st.timer) return;
  st.timer = setTimeout(() => void flushVisitors(), FLUSH_MS);
  st.timer.unref?.();
}
/** The one company on file with this name, by its website, or null: two companies of one name are no answer. */
const namesKept = new WeakMap<object, Map<string, string | null>>();
function onFile(seed: Seed, s: State): (key: string) => string | null {
  const g = tableInternals.graph(seed, s);
  let by = namesKept.get(g);
  if (!by) {
    by = new Map();
    for (const [host, id] of tableInternals.sitesAndNames(seed, s).host) {
      const k = nameKeyOf(g.companies.get(id)?.name ?? "");
      if (k) by.set(k, by.has(k) ? null : host);
    }
    namesKept.set(g, by);
  }
  return (k) => (k ? (by!.get(k) ?? null) : null);
}
/** Whose network an address is, asked once in ASK_AGAIN_DAYS. The free source first; the paid one only for a business it can't place. */
async function whose(address: string, hash: string, site: Site, nowMs: number, seed: Seed, s: State): Promise<Found> {
  const had = st.known.get(hash);
  if (had) return had;
  const now = st.asking.get(hash);
  if (now) return now;
  const from = sourcesNow();
  if (!from || nowMs < st.restTill || st.asking.size >= LOOKUPS_WAITING_MAX) return { s: "later" };
  const used = st.used.get(site.key) ?? 0;
  if (site.kind === "website" && used >= SITE_LOOKUPS_DAILY) return { s: "later" };
  st.used.set(site.key, used + 1);
  const rest = (): Found => ((st.restTill = nowMs + REST_MS), { s: "later" });
  const ask = (async (): Promise<Found> => {
    const p = await visitorsPool();
    const day = dayOf(nowMs);
    // One at a time, so a limit's last one is never taken twice.
    if (!(await inLane(() => take(p, day, "lookups", LOOKUPS_DAILY, null)))) return { s: "later" };
    st.counts.lookups++;
    const n = await from.network(address).catch(() => null);
    if (!n) return rest();
    const v = readNetwork(n, address, onFile(seed, s));
    if (v.s !== "ask") return v;
    if (address.includes(":")) return { s: "ruled", why: "unknown" };
    // Its own limit, and the month's brake on all paid lookups (lib/worker/spend.ts) once that has stopped.
    const limit = paidLimits();
    if (spendOf(s, nowMs, null).level === "stop" || !(await inLane(() => take(p, day, "hits", limit.day, limit.month)))) return { s: "later" };
    const a = await from.company(address).catch(() => null);
    // No answer: it may have cost its price, so the hit stays taken.
    if (!a) return rest();
    if (!a.credits) await p.query("UPDATE visitor_counts SET n = greatest(0, n - 1) WHERE day = $1::date AND what = 'hits'", [day]);
    else tally(nowMs, "credits", Math.ceil(a.credits));
    if (!a.sites.length) return { s: "ruled", why: "unknown" };
    const host = agreed(v.name, a.sites);
    return host ? { s: "company", host } : { s: "unconfirmed" };
  })().then((x) => {
    if (x.s === "later") return x;
    if (st.known.size >= KNOWN_MAX) st.known.clear();
    st.known.set(hash, x);
    return x;
  });
  st.asking.set(hash, ask);
  try {
    return await ask;
  } finally {
    st.asking.delete(hash);
  }
}

/**
 * One visit the route let through. Nobody waits for it and it never throws. Asked in order, cheapest and most private first: the
 * place is on, the browser is on a United States time zone, the address can be known, and only then whose it is.
 */
export async function noteVisit(site: Site, hit: Hit, raw: string, nowMs = Date.now()): Promise<void> {
  try {
    if (!visitorsOn() || !site.live || (site.kind === "profiles") !== !!hit.slug) return;
    await markHeard(site.key, nowMs);
    if (!sourcesNow()) return;
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    let fn = "";
    let person = `rn:${hit.slug}`;
    if (hit.slug) {
      const r = await (await visitorsPool()).query<{ fn: string }>("SELECT fn FROM visitor_pages WHERE key = $1 AND slug = $2 AND live", [site.key, hit.slug]);
      if (!r.rows[0]) return;
      fn = r.rows[0].fn;
    } else {
      const m = tableInternals.memberIndex(seed, s).byId.get(site.member);
      if (!m || !realAccount(seed, s, m.id)) return;
      person = m.id;
      fn = fnOf(s, m);
    }
    tally(nowMs, "visits");
    const ruled = (why: Ruled) => tally(nowMs, `ruled:${why}`);
    if (!inUsZone(hit.zone)) return ruled("abroad");
    const address = publicAddress(raw);
    if (!address) return ruled("unknown");
    const hash = hashed(networkOf(address), nowMs);
    const people = st.people.get(hash) ?? new Set<string>();
    if (!people.has(person) && people.size >= ADDRESS_PEOPLE_DAILY) return void st.counts.dropped++;
    const found = await whose(address, hash, site, nowMs, seed, s);
    if (found.s === "later") return tally(nowMs, "later");
    if (found.s === "unconfirmed") return tally(nowMs, "unconfirmed");
    if (found.s === "ruled") return ruled(found.why);
    const company = found.host;
    if (company === site.host || memberFirms(seed, s).has(company)) return ruled("peer");
    if (ruledHost(company)) return ruled(ruledHost(company)!);
    tally(nowMs, "confirmed");
    if (st.people.size >= KNOWN_MAX) st.people.clear();
    st.people.set(hash, people.add(person));
    const x: Pending = { day: dayOf(nowMs), company, key: site.key, slug: hit.slug, fn, page: hit.page, n: 1 };
    const k = JSON.stringify([x.day, company, x.key, x.slug, fn, x.page]);
    const had = st.pending.get(k);
    if (had) had.n = Math.min(PAIR_DAILY, had.n + 1);
    else if (st.pending.size >= PENDING_MAX) return void st.counts.dropped++;
    else st.pending.set(k, x);
    soon();
  } catch (e) {
    st.counts.dropped++;
    say("a visit was not counted", e);
  }
}
/** Their function, as their profile or title says it, or "". */
export const fnOf = (s: State, m: { id: string; title?: string | null }): string => {
  const f = s.profiles?.[m.id]?.function || functionOf(m.title ?? "") || "";
  return FUNCTIONS.includes(f) ? f : "";
};
/** The place's line works: when it was last heard from, at most once an hour. */
async function markHeard(key: string, nowMs: number): Promise<void> {
  if (nowMs - (st.heard.get(key) ?? 0) < 3_600_000) return;
  if (st.heard.size >= KNOWN_MAX) st.heard.clear();
  st.heard.set(key, nowMs);
  await (await visitorsPool()).query("UPDATE visitor_sites SET heard = to_timestamp($2 / 1000.0) WHERE key = $1", [key, nowMs]);
  st.version++;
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
    if (!visitorsOn()) return;
    try {
      if (counts.length)
        await (await visitorsPool()).query("INSERT INTO visitor_counts AS c (day, what, n) SELECT * FROM unnest($1::date[], $2::text[], $3::int[]) ON CONFLICT (day, what) DO UPDATE SET n = c.n + excluded.n", [counts.map((x) => x.day), counts.map((x) => x.what), counts.map((x) => x.n)]);
      if (!took.length) return;
      const r = await (await visitorsPool()).query(
        `INSERT INTO visitor_days AS d (day, company, key, slug, fn, page, n)
         SELECT t.day, t.company, t.key, t.slug, t.fn, t.page, t.n FROM unnest($1::date[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[]) AS t(day, company, key, slug, fn, page, n)
         JOIN visitor_sites s ON s.key = t.key AND s.live LEFT JOIN visitor_pages p ON p.key = t.key AND p.slug = t.slug
         WHERE (t.slug = '' OR p.live) AND (SELECT count(*) FROM visitor_days c WHERE c.day = t.day) < $8
         ON CONFLICT (day, company, key, slug, fn, page) DO UPDATE SET n = least(${PAIR_DAILY}, d.n + excluded.n)`,
        [took.map((x) => x.day), took.map((x) => x.company), took.map((x) => x.key), took.map((x) => x.slug), took.map((x) => x.fn), took.map((x) => x.page), took.map((x) => x.n), ROWS_DAILY],
      );
      st.counts.counted += r.rowCount ?? 0;
      st.version++;
    } catch (e) {
      st.counts.dropped += took.length;
      say("Postgres did not take the last visits; they are dropped", e);
    }
  });
}

/* ---------- deleting ---------- */
const WIPE = "WITH w AS (DELETE FROM visitor_wrong WHERE member = ANY($1)), t AS (DELETE FROM visitor_told WHERE member = ANY($1)), k AS (DELETE FROM visitor_sites WHERE member = ANY($1) AND kind = 'website' RETURNING key) DELETE FROM visitor_days WHERE key IN (SELECT key FROM k)";
/** A closed account's websites, their keys and their totals, now. False: Postgres did not answer, and the sweep does it. */
export async function wipeVisitors(member: string): Promise<boolean> {
  if (!everOn()) return true;
  return inLane(async () => {
    try {
      const p = await visitorsPool();
      const keys = new Set((await p.query<{ key: string }>("SELECT key FROM visitor_sites WHERE member = $1", [member])).rows.map((r) => r.key));
      forget((x) => keys.has(x.key));
      await p.query(WIPE, [[member]]);
      st.version++;
      return true;
    } catch (e) {
      st.sweptAt = 0;
      say("a member's websites are still to be deleted; the next look does it", e);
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
      const ids = (await p.query<{ member: string }>("SELECT member FROM visitor_sites WHERE kind = 'website' UNION SELECT member FROM visitor_wrong UNION SELECT member FROM visitor_told")).rows.map((r) => r.member);
      const byId = tableInternals.memberIndex(seed, s).byId;
      const gone = ids.filter((id) => !byId.get(id) || s.closures?.[id]);
      if (gone.length) await p.query(WIPE, [gone]);
      await p.query("DELETE FROM visitor_days WHERE day <= $1::date", [dayOf(nowMs, VISITORS_KEEP_DAYS)]);
      await p.query("DELETE FROM visitor_counts WHERE day < $1::date", [dayOf(nowMs, 400)]);
      await p.query("DELETE FROM visitor_told WHERE day < $1::date", [dayOf(nowMs, VISITORS_KEEP_DAYS)]);
      st.sweptAt = nowMs;
      st.version++;
    } catch (e) {
      say("the clean-up waits for Postgres", e);
    }
  });
}

/** The profiles visits may count for: those members linked to Merlin themselves, with their function. The scheduler keeps the list. */
export async function syncProfiles(): Promise<void> {
  if (!visitorsOn()) return;
  try {
    const [seed, s] = await Promise.all([loadSeed(), loadState()]);
    const byId = tableInternals.memberIndex(seed, s).byId;
    const list = Object.keys(s.rnlink ?? {}).flatMap((id) => {
      const m = byId.get(id);
      const slug = m && realAccount(seed, s, id) ? profileSlug(s, id) : null;
      return slug ? [{ slug, fn: fnOf(s, m!) }] : [];
    });
    const key = await profilesKey();
    if (key) await setProfiles(key, list);
  } catch (e) {
    say("the list of profiles waits for Postgres", e);
  }
}

/* ---------- the scorecard ---------- */
export interface VisitorDayCounts {
  day: string;
  visits: number;
  confirmed: number;
  unconfirmed: number;
  /** Nobody could be asked: a limit was reached, or a source was away. */
  later: number;
  ruled: Partial<Record<Ruled, number>>;
  lookups: number;
  hits: number;
  credits: number;
}
/** Each day's counts, the newest first: counts of everyone together, never a company, a member or an address. */
export async function visitorCounts(days = 30, nowMs = Date.now()): Promise<VisitorDayCounts[]> {
  if (!visitorsOn()) return [];
  const r = await (await visitorsPool()).query<{ day: string; what: string; n: number }>("SELECT day::text AS day, what, n FROM visitor_counts WHERE day > $1::date ORDER BY day DESC, what", [dayOf(nowMs, days)]);
  const by = new Map<string, VisitorDayCounts>();
  for (const x of r.rows) {
    const d = by.get(x.day) ?? by.set(x.day, { day: x.day, visits: 0, confirmed: 0, unconfirmed: 0, later: 0, ruled: {}, lookups: 0, hits: 0, credits: 0 }).get(x.day)!;
    if (x.what.startsWith("ruled:")) d.ruled[x.what.slice(6) as Ruled] = x.n;
    else if (x.what === "visits" || x.what === "confirmed" || x.what === "unconfirmed" || x.what === "later" || x.what === "lookups" || x.what === "hits" || x.what === "credits") d[x.what] = x.n;
  }
  return [...by.values()];
}
/** Once a day, yesterday's counts in one log line. Never throws. */
export async function sayVisitorDay(nowMs = Date.now()): Promise<void> {
  const day = dayOf(nowMs, 1);
  if (!visitorsOn() || st.saidDay === day) return;
  try {
    const d = (await visitorCounts(2, nowMs)).find((x) => x.day === day);
    st.saidDay = day;
    if (d) console.log(`visitors day=${d.day} visits=${d.visits} confirmed=${d.confirmed} unconfirmed=${d.unconfirmed} later=${d.later} ${Object.entries(d.ruled).map(([k, n]) => `ruled_${k}=${n}`).join(" ")} lookups=${d.lookups} hits=${d.hits} credits=${d.credits}`.replace(/ +/g, " "));
  } catch (e) {
    say("yesterday's counts wait for Postgres", e);
  }
}
