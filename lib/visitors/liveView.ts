/**
 * The live page of a member's own website (RN_LOOK_SITE): what the server sends its screen, and what it does when the member adds a website,
 * says what it is built with or tests it. Only the member's own websites, and nothing before Privacy 1.16 holds for them (siteFor.ts).
 */
import { fetchHomepage } from "../about/fetch";
import { fixedPref } from "../inbox";
import { slackAppConfigured } from "../notify/slackApp";
import { loadSeed, loadState, tableInternals, type Member } from "../table";
import type { About } from "./about";
import { dayOf } from "./core";
import { LIVE_PAGES, liveRows, liveWaiting, lookOf, markFor, noteLook, type LiveHit, type LivePage, type Look } from "./live";
import { builderKey, hasLine, madeWith } from "./made";
import { lookRef, visitorFacts } from "./read";
import { siteFor } from "./siteFor";
import { heardByLook, inLane, siteByKey, visitorsPool, type Site } from "./store";

/** Days the chart draws. */
export const CHART_DAYS = 14;
/** How long the member waits for a look at their homepage before the screen goes on without it. */
const LOOK_WAIT_MS = 6_000;

export interface LiveRow {
  who: LiveHit["who"];
  /** The company, when this member may see its name. */
  name?: string;
  website?: string;
  /** Its public id, for its logo. */
  id?: string;
  /** With no name: what may be said of it (about.ts), the same as in the list. */
  about?: About;
  /** Its row in the list. */
  key?: string;
  page: LivePage;
  ago: number;
}
type Known = Pick<LiveRow, "name" | "website" | "id" | "about" | "key">;
/** `n`: visits on Home, Pricing, About and other pages. `was`: visits from before the kind of page was counted, with none to say. */
export interface LiveDay {
  day: string;
  n: [number, number, number, number];
  was?: number;
}
export interface LiveView {
  /** The day the server goes by (YYYY-MM-DD). */
  today: string;
  /** Merlin has heard from the website, or saw its code there. */
  heard: boolean;
  look: Look["r"] | null;
  rows: LiveRow[];
  /** The days of the chart, the oldest first: visits on Home, Pricing, About and other pages. */
  days: LiveDay[];
}
export interface SiteBuilt {
  key: string;
  built: string | null;
  told: boolean;
}

const mine = async (me: Member, key: string): Promise<Site | null> => {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!siteFor(seed, s, me)) return null;
  const site = await siteByKey(key);
  return site && site.member === me.id && site.kind === "website" ? site : null;
};

/** The names this member may see, by website. Worked out again after a while, or for a company not met yet: the live page asks every few seconds. */
const names = new Map<string, { at: number; asked: Set<string>; by: Map<string, Known> }>();
async function namesFor(me: Member, sites: readonly string[], nowMs: number): Promise<Map<string, Known>> {
  const had = names.get(me.id);
  if (had && nowMs - had.at < 30_000 && sites.every((x) => had.asked.has(x))) return had.by;
  const f = await visitorFacts(me, nowMs, false, false, true);
  const keys = new Map((f?.mine ?? []).map((r) => [r.ref, r.company]));
  const by = new Map(sites.flatMap((site) => {
    const key = lookRef(me.id, site);
    const c = keys.get(key);
    return !c ? [] : [[site, c.name && c.website && !c.locked ? { key, name: c.name, website: c.website, ...(c.companyId ? { id: tableInternals.pubId(c.companyId) } : {}) } : { key, about: c.about }] as const];
  }));
  if (names.size >= 500) names.clear();
  names.set(me.id, { at: nowMs, asked: new Set(sites), by });
  return by;
}

/**
 * A website from before this page: what Merlin already had of its visits. Up to the day the kinds of page were first counted (`cut`): each company's
 * pages, and the visits the member was already told of on Home, which are one number for all their websites, so only while they have one.
 */
async function before(site: Site, first: string, today: string, n: Map<string, number>): Promise<Map<string, number>> {
  const p = await visitorsPool();
  const r = (await p.query<{ cut: string | null; told: string | null; one: boolean }>(
    `SELECT (SELECT min(day)::text FROM visitor_kinds WHERE key = $1) AS cut, (SELECT told::text FROM visitor_built WHERE key = $1) AS told,
       (SELECT count(*) = 1 FROM visitor_sites WHERE member = $2 AND kind = 'website') AS one`, [site.key, site.member])).rows[0];
  const cut = r.cut ?? today;
  // Added on this page: nothing came before, and its first day is all in the kinds.
  const older = !r.told || r.told > site.since.slice(0, 10);
  const was = new Map<string, number>();
  if (cut < first) return was;
  const named = new Map<string, Set<string>>();
  for (const x of (await p.query<{ day: string; company: string; page: string }>("SELECT DISTINCT day::text AS day, company, page FROM visitor_days WHERE key = $1 AND day >= $2::date AND day <= $3::date", [site.key, first, cut])).rows) {
    named.set(x.day, (named.get(x.day) ?? new Set()).add(x.company));
    const page = (LIVE_PAGES as readonly string[]).includes(x.page) ? x.page : "other";
    if (x.day < cut) n.set(`${x.day} ${page}`, (n.get(`${x.day} ${page}`) ?? 0) + 1);
  }
  const views = r.one ? (await p.query<{ day: string; n: number }>("SELECT day::text AS day, n FROM visitor_views WHERE member = $1 AND place = 'site' AND day >= $2::date AND day <= $3::date", [site.member, first, cut])).rows : [];
  const all = new Map(views.map((x) => [x.day, x.n]));
  for (const day of new Set([...named.keys(), ...all.keys()])) {
    const people = Math.max(all.get(day) ?? 0, named.get(day)?.size ?? 0);
    const left = day < cut ? people - (named.get(day)?.size ?? 0) : older ? people - LIVE_PAGES.reduce((a, k) => a + (n.get(`${day} ${k}`) ?? 0), 0) : 0;
    if (left > 0) was.set(day, left);
  }
  return was;
}

/** GET ?live=<website>. Null: not one of theirs. */
export async function liveView(me: Member, key: string, nowMs = Date.now()): Promise<LiveView | null> {
  const site = await mine(me, key);
  if (!site) return null;
  const hits = liveRows(key, nowMs);
  const companies = [...new Set(hits.flatMap((r) => r.company ?? []))];
  const by = companies.length ? await namesFor(me, companies, nowMs) : new Map<string, Known>();
  const today = dayOf(nowMs);
  const first = dayOf(nowMs, CHART_DAYS - 1);
  const n = new Map<string, number>();
  for (const r of (await (await visitorsPool()).query<{ day: string; page: string; n: number }>("SELECT day::text AS day, page, n FROM visitor_kinds WHERE key = $1 AND day >= $2::date", [key, first])).rows) n.set(`${r.day} ${r.page}`, r.n);
  for (const w of liveWaiting(key)) n.set(`${w.day} ${w.page}`, Math.max(0, (n.get(`${w.day} ${w.page}`) ?? 0) + w.n));
  const was = await before(site, first, today, n);
  // From the day the website was first counted, never days before it.
  const from = [...n.keys(), ...was.keys()].map((k) => k.slice(0, 10)).sort()[0] ?? today;
  const days: LiveView["days"] = [];
  for (let back = CHART_DAYS - 1; back >= 0; back--) {
    const day = dayOf(nowMs, back);
    if (day >= from) days.push({ day, n: LIVE_PAGES.map((p) => n.get(`${day} ${p}`) ?? 0) as [number, number, number, number], ...(was.has(day) ? { was: was.get(day) } : {}) });
  }
  return {
    today,
    heard: !!site.heard,
    look: lookOf(key, nowMs),
    rows: hits.map(({ company, ...r }) => {
      return { ...r, ...(company ? by.get(company) : undefined) };
    }),
    days,
  };
}

/* ---------- a look at the website ---------- */
async function lookAt(site: Pick<Site, "key" | "host" | "kind">, nowMs: number, builder = false): Promise<void> {
  const p = await fetchHomepage(site.host).catch(() => null);
  if (!p?.ok) return noteLook(site.key, "cant", nowMs);
  const there = hasLine(p.html, site.key);
  noteLook(site.key, there ? "on" : p.truncated ? "cant" : "off", nowMs);
  if (there) await heardByLook(site, nowMs);
  // Only when it is added: from then on the member's own word holds.
  const built = builder ? madeWith(p.html) : null;
  if (built) await keep(site.key, built, false);
}
const soonest = (p: Promise<unknown>) => Promise.race([p.catch(() => undefined), new Promise((r) => void setTimeout(r, LOOK_WAIT_MS).unref?.())]);
/** `said`: the member's own word, which a look at the page never changes. */
const keep = (key: string, built: string | null, said: boolean): Promise<void> =>
  inLane(async () => {
    await (await visitorsPool()).query(
      `INSERT INTO visitor_built AS v (key, built) SELECT key, $2 FROM visitor_sites WHERE key = $1 ON CONFLICT (key) DO UPDATE SET built = ${said ? "excluded.built" : "coalesce(v.built, excluded.built)"}`,
      [key, built],
    );
  });
const told = (key: string, nowMs: number): Promise<void> =>
  inLane(async () => {
    await (await visitorsPool()).query("INSERT INTO visitor_built AS v (key, told) SELECT key, $2::date FROM visitor_sites WHERE key = $1 ON CONFLICT (key) DO UPDATE SET told = coalesce(v.told, excluded.told)", [key, dayOf(nowMs)]);
  });

/** A website just added: Merlin opens it once to see what it is built with. The statement they are given from here on names the counts. */
export async function siteAdded(me: Member, key: string, nowMs = Date.now()): Promise<void> {
  const site = await mine(me, key);
  if (!site) return;
  await told(key, nowMs);
  await soonest(lookAt(site, nowMs, true));
}
/** "Not WordPress?", or a pick from the list. False: not theirs, or no builder Merlin knows. */
export async function saidBuilt(me: Member, key: string, raw: unknown): Promise<boolean> {
  const built = raw === null ? null : builderKey(raw);
  if ((raw !== null && !built) || !(await mine(me, key))) return false;
  await keep(key, built, true);
  return true;
}
/** They have the sentence for their privacy page, or don't want it. */
export async function saidTold(me: Member, key: string, nowMs = Date.now()): Promise<boolean> {
  if (!(await mine(me, key))) return false;
  await told(key, nowMs);
  return true;
}
/** "Test connection": the tab's mark is taken from here on, and the server looks at the page beside it. */
export async function startTest(me: Member, key: string, mark: unknown, nowMs = Date.now()): Promise<boolean> {
  const site = await mine(me, key);
  if (!site || typeof mark !== "string" || !markFor(key, mark, nowMs)) return false;
  void lookAt(site, nowMs).catch(() => noteLook(key, "cant"));
  return true;
}

/* ---------- what the page is given beside it ---------- */
export interface SiteParts {
  built: Map<string, SiteBuilt>;
  slack: { can: boolean; state: "on" | "off" | "ask" };
  email: boolean;
}
/** Null: not on for this member. */
export async function siteParts(me: Member, keys: readonly string[]): Promise<SiteParts | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  if (!siteFor(seed, s, me)) return null;
  const rows = (await (await visitorsPool()).query<{ key: string; built: string | null; told: boolean }>("SELECT key, built, told IS NOT NULL AS told FROM visitor_built WHERE key = ANY($1)", [keys])).rows;
  const conn = s.integrations?.members[me.id];
  const pref = fixedPref(s, me.id, "looking");
  const there = [conn?.slack, conn?.webhook].some((d) => !!d && !d.broken);
  return {
    built: new Map(rows.map((r) => [r.key, r])),
    slack: { can: slackAppConfigured(), state: !there ? "ask" : pref.on && pref.slack ? "on" : "off" },
    email: pref.on && pref.email,
  };
}
