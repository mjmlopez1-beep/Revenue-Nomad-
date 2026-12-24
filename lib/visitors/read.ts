/**
 * What a member may know of the companies looking at fractionals, as plain facts for the screen (app/api/visitors/mine), the Slack alert (tick.ts) and a Crystal Ball reason
 * (lookingReasons, which nothing ranks by yet). The rules are lib/visitors/core.ts's; here they meet the state: who is a real account, whose profile is whose,
 * and which companies are still locked for this member (no name and no website then).
 */
import { loadSeed, loadState, tableInternals, type Member, type Seed, type State } from "../table";
import { visitorSitesOn, visitorsOn } from "./env";
import { POOL_DAYS, SITE_SETTLE_DAYS, VISITORS_KEEP_DAYS, dayOf, ownVisitors, placeStatus, pooled, type DayRow, type OwnRow, type PageKind, type PlaceStatus } from "./core";
import { fnOf, memberFirms, profileSlug, realAccount, visitorsPool, visitorsVersion } from "./store";

const DAY = 86_400_000;
const KEPT_MS = 60_000;

/** A company as this member may see it. Locked: only that there is one. */
export interface SeenCompany {
  /** Merlin's own id for it (server side), or null when it is not on file. */
  companyId: string | null;
  name: string | null;
  website: string | null;
  locked: boolean;
}
export interface VisitorPlace {
  /** What setPlace takes. */
  id: string;
  kind: "profile" | "website";
  website: string | null;
  /** It has ever reported in. */
  connected: boolean;
  /** Revenue Nomad's: the member's own profile is linked to Merlin. */
  linked: boolean;
  on: boolean;
  status: PlaceStatus;
}
export interface VisitorFacts {
  places: VisitorPlace[];
  /** Companies at the member's own places this week, the latest first: which days, which kinds of page ("profile" is the Revenue Nomad one), and whether they had been before. */
  mine: ({ company: SeenCompany } & Omit<OwnRow, "company">)[];
  /** Companies that looked at 3 or more fractionals of one function this week. */
  pool: { company: SeenCompany; fn: string; people: number }[];
}

interface Raw {
  day: string;
  company: string;
  key: string;
  slug: string;
  fn: string;
  page: PageKind;
  n: number;
  member: string;
  live: boolean;
  since: Date;
  kind: string;
}
const RAW = `SELECT d.day::text AS day, d.company, d.key, d.slug, d.fn, d.page, d.n, s.member, s.kind, s.since, (s.live AND (d.slug = '' OR coalesce(p.live, false))) AS live
     FROM visitor_days d JOIN visitor_sites s ON s.key = d.key LEFT JOIN visitor_pages p ON p.key = d.key AND p.slug = d.slug`;
let kept: { version: number; day: string; at: number; url: string; rows: Raw[] } | null = null;
async function weekRows(nowMs: number): Promise<Raw[]> {
  const version = visitorsVersion();
  const day = dayOf(nowMs);
  const url = process.env.DATABASE_URL ?? "";
  if (kept && kept.version === version && kept.day === day && kept.url === url && nowMs - kept.at < KEPT_MS) return kept.rows;
  const r = await (await visitorsPool()).query<Raw>(
    `${RAW} WHERE d.day >= $1::date`,
    [dayOf(nowMs, POOL_DAYS - 1)],
  );
  kept = { version, day, at: nowMs, url, rows: r.rows };
  return r.rows;
}

function placed(raw: readonly Raw[], seed: Seed, s: State, nowMs: number): DayRow[] {
  // A profile its fractional added to Merlin is theirs: with their website it counts once. Two members on one profile: the first.
  const owner = new Map<string, string>();
  for (const id of Object.keys(s.rnlink ?? {})) {
    const slug = profileSlug(s, id);
    if (slug && !owner.has(slug) && realAccount(seed, s, id)) owner.set(slug, id);
  }
  return raw.map((r) => {
    const person = r.slug ? (owner.get(r.slug) ?? `rn:${r.slug}`) : r.member;
    const settled = r.kind === "profiles" || nowMs - r.since.getTime() >= SITE_SETTLE_DAYS * DAY;
    return { day: r.day, company: r.company, person, fn: r.fn, page: r.page, n: r.n, counts: r.live && settled && (person.startsWith("rn:") || realAccount(seed, s, person)) };
  });
}
async function both(nowMs: number) {
  const [seed, s, raw] = await Promise.all([loadSeed(), loadState(), weekRows(nowMs)]);
  return { seed, s, rows: placed(raw, seed, s, nowMs), never: memberFirms(seed, s) };
}

/** Everything a screen needs for this member, or null while off. */
export async function visitorFacts(me: Member, nowMs = Date.now()): Promise<VisitorFacts | null> {
  if (!visitorsOn()) return null;
  const { seed, s, rows, never } = await both(nowMs);
  const T = tableInternals;
  const p = await visitorsPool();
  const sites = (await p.query<{ key: string; host: string; live: boolean; heard: Date | null }>("SELECT key, host, live, heard FROM visitor_sites WHERE member = $1 AND kind = 'website' ORDER BY since, key", [me.id])).rows;
  const slug = profileSlug(s, me.id);
  const page = slug ? (await p.query<{ live: boolean; heard: Date | null }>("SELECT v.live, s.heard FROM visitor_pages v JOIN visitor_sites s ON s.key = v.key AND s.kind = 'profiles' WHERE v.slug = $1 LIMIT 1", [slug])).rows[0] : undefined;
  const own = (await p.query<Raw>(`${RAW} WHERE d.day >= $1::date AND ((s.kind = 'website' AND s.member = $2) OR (s.kind = 'profiles' AND d.slug = $3))`, [dayOf(nowMs, VISITORS_KEEP_DAYS - 1), me.id, slug ?? "-"])).rows;
  const wrong = (await p.query<{ company: string }>("SELECT company FROM visitor_wrong WHERE member = $1", [me.id])).rows;
  const hidden = new Set([...never, ...wrong.map((r) => r.company)]);
  const g = T.graph(seed, s);
  const { host } = T.sitesAndNames(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const free = T.freeNow(s, me.id, nowMs);
  const seen = (company: string): SeenCompany => {
    const id = host.get(company) ?? null;
    // Not on file, on Free: there is nothing to unlock it with, so it is not named either.
    const locked = id ? T.identityHidden(g, s, idx, tracks, me, id) : free;
    return locked ? { companyId: id, name: null, website: null, locked } : { companyId: id, name: (id && g.companies.get(id)?.name) || null, website: company, locked };
  };
  return {
    places: [
      { id: "profile", kind: "profile", website: null, linked: !!slug, connected: !!page?.heard, on: page ? page.live : !!slug, status: page ? placeStatus(page.live, page.heard?.getTime() ?? null, nowMs) : "waiting" },
      ...sites.map((x) => ({ id: x.key, kind: "website" as const, website: x.host, linked: true, connected: !!x.heard, on: x.live, status: placeStatus(x.live, x.heard?.getTime() ?? null, nowMs) })),
    ],
    mine: ownVisitors(placed(own, seed, s, nowMs), me.id, hidden, nowMs).map((r) => ({ ...r, company: seen(r.company) })),
    pool: pooled(rows, hidden, nowMs).map((r) => ({ company: seen(r.company), fn: r.fn, people: r.people })),
  };
}

/** For a Crystal Ball reason, by Merlin's company id: the function and how many fractionals. The same for every member. Empty while off. */
export async function lookingReasons(nowMs = Date.now()): Promise<Map<string, { fn: string; people: number; days: number }[]>> {
  const out = new Map<string, { fn: string; people: number; days: number }[]>();
  if (!visitorsOn()) return out;
  const { seed, s, rows, never } = await both(nowMs);
  const { host } = tableInternals.sitesAndNames(seed, s);
  for (const r of pooled(rows, never, nowMs)) {
    const id = host.get(r.company);
    if (id) out.set(id, [...(out.get(id) ?? []), { fn: r.fn, people: r.people, days: POOL_DAYS }]);
  }
  return out;
}

/** One company on the screen. Locked: neither its name nor its website is sent; the page describes it from its free facts. */
export interface LookingRow extends Partial<Omit<OwnRow, "company">> {
  /** Its public id, or null when Merlin has no record of it. */
  id: string | null;
  name: string | null;
  website: string | null;
  locked: boolean;
  /** At other fractionals: how many of them. */
  people?: number;
}
export interface LookingView {
  /** The day the server goes by (YYYY-MM-DD). */
  today: string;
  /** The member's function, or null. */
  fn: string | null;
  mine: LookingRow[];
  others: LookingRow[];
  places: (VisitorPlace & { /** What a member's website adds. */ line?: string })[];
  /** Members may add their own website (RN_VISITORS_SITES). */
  sites: boolean;
}
/** The line a website adds. `profiles`: revenuenomad.com's, where only a fractional's own page counts. */
export const siteLine = (origin: string, key: string, profiles = false): string => `<script async src="${origin}/api/visitors/script" data-site="${key}"${profiles ? ' data-profiles="/operators/"' : ""}></script>`;
/** What the screen draws (app/post/ui3/Looking.tsx). "At others" is the member's own function alone, when they have one. */
export async function lookingView(me: Member, origin: string, nowMs = Date.now()): Promise<LookingView | null> {
  const f = await visitorFacts(me, nowMs);
  if (!f) return null;
  const fn = fnOf(await loadState(), me) || null;
  const row = ({ companyId, ...c }: SeenCompany) => ({ ...c, id: companyId && tableInternals.pubId(companyId) });
  return {
    today: dayOf(nowMs),
    fn,
    mine: f.mine.map(({ company, ...r }) => ({ ...r, ...row(company) })),
    others: f.pool.filter((r) => !fn || r.fn === fn).map((r) => ({ ...row(r.company), people: r.people })),
    places: f.places.filter((p) => p.kind === "profile" || visitorSitesOn()).map((p) => (p.kind === "website" ? { ...p, line: siteLine(origin, p.id) } : p)),
    sites: visitorSitesOn(),
  };
}
