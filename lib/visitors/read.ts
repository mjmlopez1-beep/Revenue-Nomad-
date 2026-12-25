/**
 * What a member may know of the companies looking at fractionals, as plain facts for the screen (app/api/visitors/mine) and the alerts
 * (tick.ts). The rules are lib/visitors/core.ts's; here they meet the state: which companies are still locked for this member (no name and
 * no website then), and whose client a company is. What looked at others is the day's saved list (pool.ts).
 *
 *  - A member's own client is never news to them: it shows at their own profile as "Your client", never at others, and never alerts.
 *  - While a member holds a seat at a company, no other fractional of that function is told the company looks. At a member's own profile
 *    only a seat on file does that: another member's private win, case or unconfirmed seat never empties their page.
 *  - Being told of a company at others takes one of its SHOWN_MAX places (claimShown), locked or not. One at their own place always shows.
 */
import { loadSeed, loadState, tableInternals, type Member } from "../table";
import { rnLinkOn } from "../rnlink/client";
import { visitorSitesOn, visitorsOn } from "./env";
import { POOL_DAYS, VISITORS_KEEP_DAYS, countsFrom, dayOf, ownVisitors, placeStatus, type OwnRow, type PageKind, type PlaceStatus } from "./core";
import { othersFor, workThere, workedAt } from "./pool";
import { plainLine, siteLine } from "./script";
import { isNews } from "./words";
import { claimShown, fnOf, hiddenRef, lockedOrder, noProfile, profileSlug, settledFns, settledWrong, visitorsPool } from "./store";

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
  /** The member's function, as their profile says it now, or null. */
  fn: string | null;
  /** Whose list `pool` is: a function, or null for the one over every function together. */
  peers: string | null;
  /** They changed their function, and it counts here from this day. */
  from: string | null;
  places: VisitorPlace[];
  /** Companies at the member's own places, the latest first, as far back as days are kept: which days, which kinds of page ("profile" is the Revenue Nomad one), and whether they had been before. */
  mine: ({ company: SeenCompany; client: ClientTag | null } & Omit<OwnRow, "company">)[];
  /** Companies that looked at 3 or more other fractionals of that list, as the day's saved list has them. */
  pool: { company: SeenCompany }[];
  /** What they hid with "Wrong company?", each with what shows it again. */
  hidden: { ref: string; company: SeenCompany }[];
}

/** Everything a screen needs for this member, or null while off. `pool`: what is at others too (an alert never reads it). */
export async function visitorFacts(me: Member, nowMs = Date.now(), pool = true): Promise<VisitorFacts | null> {
  if (!visitorsOn()) return null;
  const go = (await settledFns([me.id], nowMs)).get(me.id);
  const [seed, s, p, wrong] = await Promise.all([loadSeed(), loadState(), visitorsPool(), settledWrong()]);
  const T = tableInternals;
  const sites = (await p.query<{ key: string; host: string; live: boolean; heard: string | null }>("SELECT key, host, live, heard::text AS heard FROM visitor_sites WHERE member = $1 AND kind = 'website' ORDER BY since, key", [me.id])).rows;
  const linked = !!profileSlug(s, me.id);
  const page = (await p.query<{ live: boolean; heard: string | null }>("SELECT v.live, s.heard::text AS heard FROM visitor_pages v JOIN visitor_sites s ON s.key = v.key WHERE v.member = $1 LIMIT 1", [me.id])).rows[0];
  const own = (
    await p.query<{ day: string; company: string; page: PageKind }>(
      "SELECT day::text AS day, company, page FROM visitor_days WHERE day > $1::date AND (key, slug) IN (SELECT key, '' FROM visitor_sites WHERE member = $2 UNION ALL SELECT key, slug FROM visitor_pages WHERE member = $2)",
      [dayOf(nowMs, VISITORS_KEEP_DAYS), me.id],
    )
  ).rows;
  const voted = (await p.query<{ company: string }>("SELECT company FROM visitor_wrong WHERE member = $1", [me.id])).rows.map((r) => r.company);
  const never = new Set([...wrong, ...voted]);

  const { host } = T.sitesAndNames(seed, s);
  const idOf = (company: string) => host.get(company) ?? null;
  const fn = go?.fn ?? "";
  const at = ownVisitors(own, never, nowMs);
  const finished = (r: { day: string }) => r.day >= dayOf(nowMs, POOL_DAYS) && r.day < dayOf(nowMs);
  const around = pool
    ? await othersFor({ fn, place: !!page || sites.length > 0, own: new Set(own.filter(finished).map((r) => r.company)), lost: go?.lost ?? null }, nowMs)
    : { fn: null, companies: [] };
  const held = workedAt(seed, s, new Set(at.flatMap((r) => idOf(r.company) ?? [])), me.id, true);
  const work = T.memberOwnCompanyIds(seed, s, me.id);
  const now = new Map(T.memberClients(seed, s, me.id).map((c) => [c.companyId, c.current]));
  const client = (company: string): ClientTag | null => {
    const id = idOf(company);
    return !id || !work.has(id) ? null : (now.get(id) ?? true) ? "now" : "past";
  };
  const mine = at.filter((r) => client(r.company) || !workThere(held.get(idOf(r.company) ?? ""), fn));
  const others = around.companies.filter((x) => !never.has(x) && !client(x));
  const may = await claimShown(me.id, mine.map((r) => r.company), others, nowMs);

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
  /** Named ones by name, then the locked ones in an order that says nothing: by their websites, a list would give their first letters away. */
  const place = (company: string): string => {
    const c = seen(company);
    return c.locked ? `1${lockedOrder(company)}` : `0${(c.name ?? company).toLowerCase()} ${company}`;
  };
  const by = (a: string, b: string) => (place(a) < place(b) ? -1 : 1);
  return {
    fn: fnOf(s, me) || null,
    peers: around.fn,
    from: go ? countsFrom(go) : null,
    places: [
      { id: "profile", kind: "profile", website: null, linked, missing: !linked && noProfile(s, me.id), connected: !!page?.heard, on: page ? page.live : linked, status: page ? placeStatus(page.live, page.heard, nowMs) : "waiting" },
      ...sites.map((x) => ({ id: x.key, kind: "website" as const, website: x.host, linked: true, missing: false, connected: !!x.heard, on: x.live, status: placeStatus(x.live, x.heard, nowMs) })),
    ],
    mine: mine.sort((a, b) => b.latest.localeCompare(a.latest) || b.dayCount - a.dayCount || by(a.company, b.company)).map((r) => ({ ...r, company: seen(r.company), client: client(r.company) })),
    pool: others.filter((x) => may.has(x)).sort(by).map((x) => ({ company: seen(x) })),
    hidden: voted.sort(by).map((x) => ({ ref: hiddenRef(me.id, x), company: seen(x) })),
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
  /** Whose list `others` is: a function, or null for every fractional's. */
  peers: string | null;
  /** A changed function counts here from this day (YYYY-MM-DD). */
  from: string | null;
  mine: LookingRow[];
  others: LookingRow[];
  /** What they hid. `ref`: what "Show again" sends. */
  hidden: (LookingRow & { ref: string })[];
  /** `line`: what a member's website adds. `plain`: the same for a website that blocks scripts written in its pages. */
  places: (VisitorPlace & { line?: string; plain?: string })[];
  /** Members may add their own website (RN_VISITORS_SITES). */
  sites: boolean;
}
/** What the screen draws (app/post/ui3/Looking.tsx). */
export async function lookingView(me: Member, origin: string, nowMs = Date.now()): Promise<LookingView | null> {
  const f = await visitorFacts(me, nowMs);
  if (!f) return null;
  const row = ({ companyId, ...c }: SeenCompany) => ({ ...c, id: companyId && tableInternals.pubId(companyId) });
  return {
    today: dayOf(nowMs),
    fn: f.fn,
    peers: f.peers,
    from: f.from,
    mine: f.mine.map(({ company, ...r }) => ({ ...r, ...row(company) })),
    others: f.pool.map((r) => row(r.company)),
    hidden: f.hidden.map((r) => ({ ref: r.ref, ...row(r.company) })),
    // A profile that can't be added while the Revenue Nomad link is off is no place to offer.
    places: f.places.filter((p) => (p.kind === "profile" ? p.linked || rnLinkOn() : visitorSitesOn())).map((p) => (p.kind === "website" ? { ...p, line: siteLine(origin, p.id), plain: plainLine(origin, p.id) } : p)),
    sites: visitorSitesOn(),
  };
}
/** The number on the tab and in Monday's email, as the page's headline counts it (words.ts isNews). */
export const lookingCount = async (me: Member, nowMs = Date.now()): Promise<number> => (await visitorFacts(me, nowMs, false))?.mine.filter(isNews).length ?? 0;
