/**
 * What a member may know of the companies looking at fractionals, as plain facts for the screen (app/api/visitors/mine) and the alerts
 * (tick.ts). The rules are lib/visitors/core.ts's; here they meet the state: who is a real account, which companies are still locked for
 * this member (no name and no website then), and whose client a company is.
 *
 *  - A member's own client is never news to them: it shows at their own profile as "Your client", never at others, and never alerts.
 *  - While a member holds a seat at a company, no other fractional of that function is told the company looks.
 *  - Being shown a company takes one of its SHOWN_MAX places (claimShown), locked or not.
 */
import { loadSeed, loadState, tableInternals, type Member, type Seed, type State } from "../table";
import { rnLinkOn } from "../rnlink/client";
import { ranksNow } from "../seatNow";
import { visitorSitesOn, visitorsOn } from "./env";
import { POOL_DAYS, SITE_SETTLE_DAYS, VISITORS_KEEP_DAYS, dayOf, ownVisitors, placeStatus, pooled, type DayRow, type OwnRow, type PageKind, type PlaceStatus } from "./core";
import { isNews } from "./words";
import { claimShown, fnOf, memberFirms, noProfile, profileSlug, realAccount, sees, settledWrong, visitorsPool, visitorsVersion } from "./store";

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
  /** Revenue Nomad has no public profile for the member's sign-in email, so there is none to add. */
  missing: boolean;
  on: boolean;
  status: PlaceStatus;
}
/** The member's own client: they work there now, or did. */
export type ClientTag = "now" | "past";
export interface VisitorFacts {
  /** The member's function, or null. */
  fn: string | null;
  places: VisitorPlace[];
  /** Companies at the member's own places, the latest first, as far back as days are kept: which days, which kinds of page ("profile" is the Revenue Nomad one), and whether they had been before. */
  mine: ({ company: SeenCompany; client: ClientTag | null } & Omit<OwnRow, "company">)[];
  /** Companies that looked at 3 or more other fractionals of the member's function in the last 7 finished days. With no function, of any one, each company once. */
  pool: { company: SeenCompany; fn: string }[];
}

interface Raw {
  day: string;
  company: string;
  fn: string;
  page: PageKind;
  person: string;
  live: boolean;
  since: Date;
  kind: string;
}
const RAW = `SELECT d.day::text AS day, d.company, d.fn, d.page, s.kind, s.since, coalesce(p.member, s.member) AS person, (s.live AND (d.slug = '' OR coalesce(p.live, false))) AS live
     FROM visitor_days d JOIN visitor_sites s ON s.key = d.key LEFT JOIN visitor_pages p ON p.key = d.key AND p.slug = d.slug`;
let kept: { version: number; day: string; at: number; url: string; rows: Raw[] } | null = null;
async function weekRows(nowMs: number): Promise<Raw[]> {
  const version = visitorsVersion();
  const day = dayOf(nowMs);
  const url = process.env.DATABASE_URL ?? "";
  if (kept && kept.version === version && kept.day === day && kept.url === url && nowMs - kept.at < KEPT_MS) return kept.rows;
  const r = await (await visitorsPool()).query<Raw>(`${RAW} WHERE d.day >= $1::date`, [dayOf(nowMs, POOL_DAYS)]);
  kept = { version, day, at: nowMs, url, rows: r.rows };
  return r.rows;
}
const placed = (raw: readonly Raw[], seed: Seed, s: State, nowMs: number): DayRow[] =>
  raw.map((r) => ({ day: r.day, company: r.company, person: r.person, fn: r.fn, page: r.page, counts: r.live && (r.kind === "profiles" || nowMs - r.since.getTime() >= SITE_SETTLE_DAYS * DAY) && realAccount(seed, s, r.person) }));

/** Which of these companies another member works at now, and in which function ("": not on file). A seat with no dates counts: its holder may still be there. */
function seatsHeld(seed: Seed, s: State, but: string, ids: ReadonlySet<string>): { id: string; fn: string }[] {
  const T = tableInternals;
  const g = T.graph(seed, s);
  const out: { id: string; fn: string }[] = [];
  if (ids.size)
    for (const m of T.memberIndex(seed, s).byId.values()) {
      if (m.id === but || !sees(seed, s, m.id)) continue;
      const seats = T.memberSeatIds(g, s, m.id).flatMap((x) => g.engagements.get(x) ?? []).filter((e) => ids.has(e.companyId));
      for (const e of seats) if (ranksNow(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"))) out.push({ id: e.companyId, fn: T.fnOf(e, s) ?? "" });
      // Won in their pipeline, a case still going, or a seat nobody confirmed yet, with none on file there: in their own function.
      const works = [
        ...(s.pipeline?.[m.id]?.entries ?? []).filter((e) => e.stage === "won").map((e) => e.companyId),
        ...(s.evidence?.[m.id] ?? []).filter((c) => c.end === "Ongoing").map((c) => c.companyId),
        ...(s.pendingSeats ?? []).filter((x) => x.memberId === m.id).map((x) => x.companyId),
      ];
      for (const id of works) if (id && ids.has(id) && !seats.some((e) => e.companyId === id)) out.push({ id, fn: fnOf(s, m) });
    }
  return out;
}

/** Everything a screen needs for this member, or null while off. `pool`: what is at others too (an alert never reads it). */
export async function visitorFacts(me: Member, nowMs = Date.now(), pool = true): Promise<VisitorFacts | null> {
  if (!visitorsOn()) return null;
  const [seed, s, p, wrong] = await Promise.all([loadSeed(), loadState(), visitorsPool(), settledWrong()]);
  const T = tableInternals;
  const sites = (await p.query<{ key: string; host: string; live: boolean; heard: Date | null }>("SELECT key, host, live, heard FROM visitor_sites WHERE member = $1 AND kind = 'website' ORDER BY since, key", [me.id])).rows;
  const linked = !!profileSlug(s, me.id);
  const page = (await p.query<{ live: boolean; heard: Date | null }>("SELECT v.live, s.heard FROM visitor_pages v JOIN visitor_sites s ON s.key = v.key WHERE v.member = $1 LIMIT 1", [me.id])).rows[0];
  const own = (await p.query<Raw>(`${RAW} WHERE d.day > $1::date AND (d.key, d.slug) IN (SELECT key, '' FROM visitor_sites WHERE member = $2 UNION ALL SELECT key, slug FROM visitor_pages WHERE member = $2)`, [dayOf(nowMs, VISITORS_KEEP_DAYS), me.id])).rows;
  const voted = (await p.query<{ company: string }>("SELECT company FROM visitor_wrong WHERE member = $1", [me.id])).rows;
  const never = new Set([...memberFirms(seed, s), ...wrong, ...voted.map((r) => r.company)]);

  const { host } = T.sitesAndNames(seed, s);
  const idOf = (company: string) => host.get(company) ?? null;
  const fn = fnOf(s, me);
  const at = ownVisitors(placed(own, seed, s, nowMs), me.id, never, nowMs);
  const around = pool ? pooled(placed(await weekRows(nowMs), seed, s, nowMs), me.id, never, nowMs).filter((r) => !fn || r.fn === fn) : [];
  const held = seatsHeld(seed, s, me.id, new Set([...at, ...around].flatMap((r) => idOf(r.company) ?? [])));
  const taken = (company: string, seat: string) => held.some((h) => h.id === idOf(company) && (!seat || !h.fn || h.fn === seat));
  const work = T.memberOwnCompanyIds(seed, s, me.id);
  const now = new Map(T.memberClients(seed, s, me.id).map((c) => [c.companyId, c.current]));
  const client = (company: string): ClientTag | null => {
    const id = idOf(company);
    return !id || !work.has(id) ? null : (now.get(id) ?? true) ? "now" : "past";
  };
  const mine = at.filter((r) => client(r.company) || !taken(r.company, fn));
  const others = [...new Map(around.filter((r) => !client(r.company) && !taken(r.company, r.fn)).map((r) => [r.company, r])).values()];
  const may = await claimShown(me.id, [...mine, ...others].map((r) => r.company), nowMs);

  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const free = T.freeNow(s, me.id, nowMs);
  const seen = (company: string): SeenCompany => {
    const id = idOf(company);
    // Not on file, on Free: there is nothing to unlock it with, so it is not named either.
    const locked = id ? T.identityHidden(g, s, idx, tracks, me, id) : free;
    return locked ? { companyId: id, name: null, website: null, locked } : { companyId: id, name: (id && g.companies.get(id)?.name) || null, website: company, locked };
  };
  return {
    fn: fn || null,
    places: [
      { id: "profile", kind: "profile", website: null, linked, missing: !linked && noProfile(s, me.id), connected: !!page?.heard, on: page ? page.live : linked, status: page ? placeStatus(page.live, page.heard?.getTime() ?? null, nowMs) : "waiting" },
      ...sites.map((x) => ({ id: x.key, kind: "website" as const, website: x.host, linked: true, missing: false, connected: !!x.heard, on: x.live, status: placeStatus(x.live, x.heard?.getTime() ?? null, nowMs) })),
    ],
    mine: mine.filter((r) => may.has(r.company)).map((r) => ({ ...r, company: seen(r.company), client: client(r.company) })),
    pool: others.filter((r) => may.has(r.company)).map((r) => ({ company: seen(r.company), fn: r.fn })),
  };
}

/** One company on the screen. Locked: neither its name nor its website is sent; the page describes it from its free facts. */
export interface LookingRow extends Partial<Omit<OwnRow, "company">> {
  /** Its public id, or null when Merlin has no record of it. */
  id: string | null;
  name: string | null;
  website: string | null;
  locked: boolean;
  client?: ClientTag | null;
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
/** What the screen draws (app/post/ui3/Looking.tsx). */
export async function lookingView(me: Member, origin: string, nowMs = Date.now()): Promise<LookingView | null> {
  const f = await visitorFacts(me, nowMs);
  if (!f) return null;
  const row = ({ companyId, ...c }: SeenCompany) => ({ ...c, id: companyId && tableInternals.pubId(companyId) });
  return {
    today: dayOf(nowMs),
    fn: f.fn,
    mine: f.mine.map(({ company, ...r }) => ({ ...r, ...row(company) })),
    others: f.pool.map((r) => row(r.company)),
    // A profile that can't be added while the Revenue Nomad link is off is no place to offer.
    places: f.places.filter((p) => (p.kind === "profile" ? p.linked || rnLinkOn() : visitorSitesOn())).map((p) => (p.kind === "website" ? { ...p, line: siteLine(origin, p.id) } : p)),
    sites: visitorSitesOn(),
  };
}
/** The number on the tab and in Monday's email, as the page's headline counts it (words.ts isNews). */
export const lookingCount = async (me: Member, nowMs = Date.now()): Promise<number> => (await visitorFacts(me, nowMs, false))?.mine.filter(isNews).length ?? 0;
