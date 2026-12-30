/**
 * What a member may know of the companies looking at fractionals, as plain facts for the screen (app/api/visitors/mine) and the alerts
 * (tick.ts). The rules are lib/visitors/core.ts's; here they meet the state: which companies are still locked for this member (no name and
 * no website then), and whose client a company is. What looked at others is the day's saved list (pool.ts).
 *
 *  - A member's own client is never news to them: it shows at their own profile as "Your client", never at others, and never alerts.
 *  - While a member holds a seat at a company, no other fractional of that function is told the company looks. At a member's own profile
 *    only a seat on file does that: another member's private win, case or unconfirmed seat never empties their page.
 *  - WHAT A PLAN SHOWS (plan.ts, core.ts NAMES_MONTH_MAX). Free: what a company is (about.ts), never which. Pro and Ultra: the names of a
 *    month, their own visitors' first, and past them the same as Free. One the member has open anyway keeps its name everywhere and never counts.
 *  - Being told of a company at others takes one of its SHOWN_MAX places (claimShown), locked or not. One at their own place always shows.
 */
import { home3For, isAdmin, isOwnersTest, loadSeed, loadState, tableInternals, type Member, type State } from "../table";
import { closeReady } from "../billing/stripe";
import { warmOpensOf } from "../paths/opens";
import { closeHiddenOn } from "../soon";
import { NOTHING, describer, type About, type Unnamed } from "./about";
import { visitorPlan } from "./plan";
import { rnLinkOn } from "../rnlink/client";
import type { SiteParts } from "./liveView";
import { connectOn, knownProfile } from "../rnlink/known";
import { look2On, lookHomeOn, lookSiteEnv, visitorSitesOn, visitorsOn } from "./env";
import { targetFits } from "../marketFunnel";
import { homeOf, type HomeNew } from "./home";
import { titleOf } from "../proof/store";
import { peopleByLink, type LinkPerson } from "./people";
import { POOL_DAYS, VISITORS_KEEP_DAYS, countsFrom, dayOf, ownVisitors, placeStatus, type OwnRow, type PageKind, type PlaceStatus, type VisitorPlan } from "./core";
import { othersFor, workThere, workedAt } from "./pool";
import { plainLine, siteLine } from "./script";
import { isNews } from "./words";
import { claimNames, claimShown, companyOfSite, fnOf, hiddenRef, lockedOrder, noProfile, profileSlug, settledFns, settledWrong, visitorsPool } from "./store";

/** A company as this member may see it. Locked: only what it is, never which. */
export interface SeenCompany {
  /** Merlin's own id for it (server side), or null when it is not on file. */
  companyId: string | null;
  name: string | null;
  website: string | null;
  locked: boolean;
  /** Named here, and still to be opened everywhere else: in the trial each company is opened with a tap. */
  shut: boolean;
  about: About;
  /** Locked: what its name would open. */
  opens: Pick<Unnamed, "person" | "way"> | null;
  /** It matches the member's ideal client (lookHomeOn), by the rule Home's picks go by (marketFunnel.ts targetFits). Locked: only when enough companies like it do. */
  fits?: true;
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
  /** RN_LOOK_SITE: what the website is built with (a key of siteSteps.ts, "else", or null), and whether they had the statement that names the counts. */
  built?: string | null;
  told?: boolean;
  /** Merlin knows which profile is theirs, and it isn't linked yet (lib/rnlink/known.ts, RN_LOOK_CONNECT). */
  known?: true;
  /** A test member the owner made tapped Connect: the row says so, and nothing is looked at. */
  shown?: true;
  on: boolean;
  status: PlaceStatus;
  /** It has been on for a week, or a company looked there: before that, no company is no news. */
  settled: boolean;
  /** The day a website last reported in (lookHomeOn). */
  heard?: string;
  /** A website that is this company's on file: Merlin stopped there. `tie`: what it is to the member ("your client"); null while the member may say it is their own firm. */
  company?: string;
  tie?: string | null;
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
  mine: ({ ref: string; company: SeenCompany; client: ClientTag | null } & Omit<OwnRow, "company">)[];
  /** Companies that looked at 3 or more other fractionals of that list, as the day's saved list has them. */
  pool: { ref: string; company: SeenCompany }[];
  /** The first day any of their places could be looked at (YYYY-MM-DD), or null with no place: before it, no company is no news. */
  since: string | null;
  /** The new page alone (look2On): people who opened a private link this member sent them (people.ts). Never in an alert, an email or Slack. */
  people: LinkPerson[];
  /** What they hid with "Wrong company?", each with what shows it again. */
  hidden: { ref: string; company: SeenCompany }[];
  /** Their plan here and the names they used this month. Null while plans aren't live. */
  plan: { name: VisitorPlan; used: number } | null;
  /** For Slack alone (`tell`), by a row's ref: the company's website, so it is told once a day whether it has a name here or not, and what may be said of it without one. Never sent to a screen. */
  tell: Map<string, { site: string; about: About }> | null;
  /** By a row's ref: what it read of the member's own public pages, the newest day first. */
  reads: Map<string, DayRead[]>;
}

/** A row's own key, which stands for the company to this member alone. */
export const lookRef = (member: string, company: string): string => tableInternals.pubId(`look ${member} ${company}`);
/** Everything a screen needs for this member, or null while off. `pool`: what is at others too (an alert never reads it). `tell`: what a Slack post needs. `home`: with `pool` off, what Home's card adds: what an unnamed company is, and who opened a link. */
export async function visitorFacts(me: Member, nowMs = Date.now(), pool = true, tell = false, home = false): Promise<VisitorFacts | null> {
  if (!visitorsOn()) return null;
  const go = (await settledFns([me.id], nowMs)).get(me.id);
  const [seed, s, p, wrong] = await Promise.all([loadSeed(), loadState(), visitorsPool(), settledWrong()]);
  const T = tableInternals;
  const sites = (await p.query<{ key: string; host: string; live: boolean; since: string; heard: string | null; own: string | null }>("SELECT key, host, live, since::text AS since, heard::text AS heard, own::text AS own FROM visitor_sites WHERE member = $1 AND kind = 'website' ORDER BY since, key", [me.id])).rows;
  const blocked = new Map(sites.flatMap((x) => { const c = companyOfSite(seed, s, me.id, x.host, x.own); return c ? [[x.key, c] as const] : []; }));
  const linked = !!profileSlug(s, me.id);
  const page = (await p.query<{ live: boolean; since: string; heard: string | null }>("SELECT v.live, v.since::text AS since, s.heard::text AS heard FROM visitor_pages v JOIN visitor_sites s ON s.key = v.key WHERE v.member = $1 LIMIT 1", [me.id])).rows[0];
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
    ? await othersFor({ fn, place: !!page || sites.some((x) => !blocked.has(x.key)), own: new Set(own.filter(finished).map((r) => r.company)), lost: go?.lost ?? null }, nowMs)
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
  const plan = visitorPlan(s, me.id, nowMs);
  const known = T.knownCompanies(g, s, idx, me);
  const shut = (id: string | null) => !!id && T.identityHidden(g, s, idx, tracks, me, id);
  /** The member sees its name whatever happens here: they know it, or they opened it in the trial. */
  const open = (company: string): boolean => {
    const id = idOf(company);
    return isAdmin(me) || (!!id && (known.has(id) || (!!s.planOpens?.[me.id]?.[id] && !shut(id)))) || (!!plan && plan !== "free" && !!client(company));
  };
  const own7 = mine.filter((r) => !open(r.company)).sort((a, b) => b.latest.localeCompare(a.latest) || (lockedOrder(a.company) < lockedOrder(b.company) ? -1 : 1));
  const told = others.filter((x) => may.has(x));
  const names = plan
    ? await claimNames(me.id, plan, [...own7.map((r) => ({ company: r.company, latest: r.latest })), ...told.filter((x) => !open(x)).sort((a, b) => (lockedOrder(a) < lockedOrder(b) ? -1 : 1)).map((company) => ({ company, latest: null }))], nowMs)
    : null;
  const read = lookHomeOn() ? (await p.query<{ day: string; company: string; what: string; secs: number }>("SELECT day::text AS day, company, what, secs FROM visitor_reads WHERE member = $1 AND day > $2::date ORDER BY day DESC, secs DESC", [me.id, dayOf(nowMs, VISITORS_KEEP_DAYS)])).rows : [];
  const reads = new Map<string, DayRead[]>();
  for (const r of read) {
    const pdf = r.what.startsWith("pdf:");
    const kind = r.what === "proof" ? "proof" : "case";
    const ref = lookRef(me.id, r.company);
    reads.set(ref, [...(reads.get(ref) ?? []), { day: r.day, kind, title: kind === "proof" ? "Proof page" : titleOf(s, me.id, pdf ? r.what.slice(4) : r.what) || "Case study", secs: r.secs, ...(pdf ? { pdf: true as const } : {}) }]);
  }
  const words = pool || tell || home ? await describer(seed, s, fn, warmOpensOf(seed, s, me).nameOnly) : null;
  const icp = lookHomeOn() ? s.profiles[me.id]?.icp ?? null : null;
  const fitted = new Map<string, boolean>();
  const fitsIt = (id: string): boolean => fitted.get(id) ?? fitted.set(id, targetFits(icp, T.fitFactsOf(g.companies.get(id), s))).get(id)!;
  const made = new Map<string, SeenCompany>();
  const seen = (company: string): SeenCompany => {
    const had = made.get(company);
    if (had) return had;
    const id = idOf(company);
    // While plans aren't live the table's own rule holds.
    const locked = names ? !open(company) && !names.named.has(company) : shut(id);
    const is = locked ? words?.unnamed(id) : null;
    const c: SeenCompany = locked
      ? { companyId: id, name: null, website: null, locked, shut: true, about: is?.about ?? NOTHING, opens: { person: !!is?.person, way: !!is?.way } }
      : { companyId: id, name: (id && g.companies.get(id)?.name) || null, website: company, locked, shut: shut(id), about: words?.named(id) ?? NOTHING, opens: null };
    if (icp && id && !client(company) && (locked ? !!is && !!words?.alsoFits(id, is, fitsIt) : fitsIt(id))) c.fits = true;
    made.set(company, c);
    return c;
  };
  /** Named ones by name, then the locked ones in an order that says nothing: by their websites, a list would give their first letters away. */
  const place = (company: string): string => {
    const c = seen(company);
    return c.locked ? `1${lockedOrder(company)}` : `0${(c.name ?? company).toLowerCase()} ${company}`;
  };
  const by = (a: string, b: string) => (place(a) < place(b) ? -1 : 1);
  const settled = (since: string | undefined) => own.length > 0 || (!!since && since <= dayOf(nowMs, 7));
  const firsts = [...(page ? [page.since] : []), ...sites.map((x) => x.since), ...own.map((r) => r.day)].map((x) => x.slice(0, 10)).sort();
  /** Only a row with its name: joined to one without, a name the member typed would say which company it is. */
  const refOf = (host: string): string | null => (mine.some((r) => r.company === host) && !seen(host).locked ? lookRef(me.id, host) : null);
  return {
    since: firsts[0] ?? null,
    people: (pool || home) && look2On() ? peopleByLink(s, me.id, T.sitesAndNames(seed, s), g, refOf, nowMs) : [],
    fn: fnOf(s, me) || null,
    peers: around.fn,
    from: go ? countsFrom(go) : null,
    places: [
      { id: "profile", kind: "profile", website: null, linked, missing: !linked && noProfile(s, me.id), ...(connectOn() && !linked && knownProfile(s, me.id) ? { known: true as const, ...(s.profiles[me.id]?.rnTold?.on && isOwnersTest(seed, s, me) ? { shown: true as const } : {}) } : {}), connected: !!page?.heard, on: page ? page.live : linked, status: page ? placeStatus(page.live, page.heard, nowMs) : "waiting", settled: settled(page?.since) },
      ...sites.map((x) => ({ id: x.key, kind: "website" as const, website: x.host, linked: true, missing: false, connected: !!x.heard, on: x.live && !blocked.has(x.key), status: blocked.has(x.key) ? ("company" as const) : placeStatus(x.live, x.heard, nowMs), settled: settled(x.since), ...(x.heard && lookHomeOn() ? { heard: x.heard.slice(0, 10) } : {}), ...(blocked.has(x.key) ? blocked.get(x.key)! : {}) })),
    ],
    // A client of theirs that is still locked for them (a seat they have yet to confirm) isn't there: "Your client" would say which company it is.
    mine: mine.filter((r) => !(plan && client(r.company) && seen(r.company).locked)).sort((a, b) => b.latest.localeCompare(a.latest) || b.dayCount - a.dayCount || by(a.company, b.company)).map((r) => ({ ...r, ref: lookRef(me.id, r.company), company: seen(r.company), client: client(r.company) })),
    pool: told.sort(by).map((x) => ({ ref: lookRef(me.id, x), company: seen(x) })),
    hidden: voted.sort(by).map((x) => ({ ref: hiddenRef(me.id, x), company: seen(x) })),
    plan: plan && { name: plan, used: names!.used },
    reads,
    tell: tell ? new Map(mine.map((r) => [lookRef(me.id, r.company), { site: r.company, about: words!.unnamed(idOf(r.company)).about }])) : null,
  };
}

/**
 * One company on the screen. Locked: neither its name nor its website is sent, nor the id that would open it or point at its row
 * elsewhere (while plans aren't live the id is, so "Open the company" works). `key`: the row's own, for this member alone.
 */
export interface LookingRow extends Partial<Omit<OwnRow, "company">> {
  /** Its public id, or null when Merlin has no record of it. */
  id: string | null;
  name: string | null;
  website: string | null;
  locked: boolean;
  client?: ClientTag | null;
  key: string;
  about: About;
  shut: boolean;
  opens: SeenCompany["opens"];
  fits?: true;
  /** What it read of the member's own public pages, by day, the longest first (RN_PROOF_TRACK). Their own titles. */
  reads?: DayRead[];
}
export interface DayRead {
  day: string;
  kind: "proof" | "case";
  title: string;
  secs: number;
  /** Downloaded, not read. */
  pdf?: true;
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
  /** Their plan here, the names they used this month, and whether Ultra can be bought. Null while plans aren't live. */
  plan: { name: VisitorPlan; used: number; ultra: boolean } | null;
  /** The new page (look2On), left out while it is off. `since`: the first day anything could be seen. `links`: private links this member made. */
  look2?: { since: string | null; people: LinkPerson[]; links: number; /** Revenue Nomad's site has reported in (State.flags.siteHeard): until then nothing says who looked at a profile there. */ rn: boolean; /** The new way onto their own website, and its live page (RN_LOOK_SITE). `slack`: "on" posts there when a company looks, "off" is connected and quiet for this. */ site?: { slack: SiteParts["slack"]; email: boolean }; /** Connect, and the picture of what they get (RN_LOOK_CONNECT). */ connect?: true };
}
/** What the screen draws (app/post/ui3/Looking.tsx). */
export async function lookingView(me: Member, origin: string, nowMs = Date.now()): Promise<LookingView | null> {
  const f = await visitorFacts(me, nowMs);
  return f && viewOf(f, me, origin, nowMs);
}
async function viewOf(f: VisitorFacts, me: Member, origin: string, nowMs: number): Promise<LookingView> {
  const next = look2On();
  const parts = lookSiteEnv() ? await (await import("./liveView")).siteParts(me, f.places.flatMap((p) => (p.kind === "website" ? [p.id] : []))) : null;
  const reads = f.reads;
  const row = ({ companyId, ...c }: SeenCompany, key: string) => ({ ...c, key, id: companyId && !(f.plan && c.locked) ? tableInternals.pubId(companyId) : null });
  return {
    today: dayOf(nowMs),
    fn: f.fn,
    peers: f.peers,
    from: f.from,
    // Locked, only the days its sentence counts. The new page draws them all: a day and a kind of page say nothing of which company it is.
    mine: f.mine.map(({ company, ref, ...r }) => ({ ...r, ...(reads.has(ref) ? { reads: reads.get(ref) } : {}), ...(company.locked && !next ? { days: r.days.slice(0, Math.max(1, r.dayCount)) } : {}), ...row(company, ref) })),
    others: f.pool.map((r) => row(r.company, r.ref)),
    hidden: f.hidden.map((r) => ({ ref: r.ref, ...row(r.company, r.ref) })),
    plan: f.plan && { ...f.plan, ultra: f.plan.name !== "ultra" && !closeHiddenOn() && closeReady() },
    // A profile that can't be added while the Revenue Nomad link is off is no place to offer.
    places: f.places.filter((p) => (p.kind === "profile" ? p.linked || rnLinkOn() : visitorSitesOn())).map((p) => (p.kind === "website" ? { ...p, line: siteLine(origin, p.id), plain: plainLine(origin, p.id), ...(parts ? { built: parts.built.get(p.id)?.built ?? null, told: !!parts.built.get(p.id)?.told } : {}) } : p)),
    sites: visitorSitesOn(),
    ...(next ? { look2: { since: f.since, people: f.people, links: (await loadState()).caseShare?.[me.id]?.length ?? 0, rn: (await loadState()).flags.siteHeard === true, ...(connectOn() ? { connect: true as const } : {}), ...(parts ? { site: { slack: parts.slack, email: parts.email } } : {}) } } : {}),
  };
}
/** The number on the tab, on Home's card and in Monday's email, as the page's headline counts it (words.ts isNews). With the new page, one the member marked Not a fit is off the list and out of the number. */
export const lookingCount = async (me: Member, nowMs = Date.now()): Promise<number> => {
  const f = await visitorFacts(me, nowMs, false);
  const not = f && look2On() ? notFit(await loadState(), me.id) : null;
  return f?.mine.filter((r) => isNews(r) && !(not && r.company.companyId && !(f.plan && r.company.locked) && not.has(tableInternals.pubId(r.company.companyId)))).length ?? 0;
};
/** The public ids of what they marked Not a fit (lib/ui3.ts). One that is locked now is on the list and in the number, whatever it was marked while it had a name: its row has no id, and leaving it out would say which it is. */
const notFit = (s: State, member: string): ReadonlySet<string> => new Set(s.profiles[member]?.ui3Hidden ?? []);

/** Home's card (GET ?home=1): the two that looked last of the companies in the number, and whether there is a place to look at yet. */
export interface LookingHome {
  today: string;
  /** A place Merlin looks at is set up, or a private link was opened. */
  ready: boolean;
  n: number;
  rows: LookingRow[];
  plan: LookingView["plan"];
  /** As the page has it (LookingView look2). */
  rn: boolean;
  /** The new card (lookHomeOn): the lead, and the one card between Today and Your targets. */
  next?: HomeNew;
}
export async function lookingHome(me: Member, origin: string, nowMs = Date.now()): Promise<LookingHome | null> {
  const home3 = home3For(await loadSeed(), await loadState(), me);
  if (!look2On()) return null;
  // Their own places alone: what looked at others is not on the card, and being told of one there takes a place and a name of the month.
  const f = await visitorFacts(me, nowMs, false, false, true);
  if (!f) return null;
  const v = await viewOf(f, me, origin, nowMs);
  const not = notFit(await loadState(), me.id);
  const rows = v.mine.filter((r) => isNews(r) && !(r.id && not.has(r.id)));
  const next = lookHomeOn() || home3 ? { next: await homeOf(me, f, v, origin, not, v.places.some((p) => p.linked && v.look2!.rn) || v.look2!.people.length > 0, nowMs) } : {};
  return { ...next, today: v.today, rn: v.look2!.rn, ready: v.places.some((p) => p.linked && (p.kind === "website" || v.look2!.rn)) || v.look2!.people.length > 0, n: rows.length, rows: rows.slice(0, 2), plan: v.plan };
}
