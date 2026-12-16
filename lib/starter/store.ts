/**
 * Starter emails (lib/starter) and the table's state: who may be asked for (every rule applied here,
 * before anything is sent), storing what was found, the run's record and the admin's counts. Every
 * write goes through lib/table.ts's own mutate, so it queues with members' actions and the other jobs.
 *
 * Who:
 *  - Decision makers: companies on file with a United States HQ and a website of their own (never a
 *    fractional firm), hiring now first, then the best fit to members' ideal clients, then the most
 *    viewed; at each, up to PER_COMPANY people on file there: the CEO or founder and the head of each
 *    function the company hires fractionals for.
 *  - Fractionals: seat holders on file whose name from public profiles stands and may show, at a
 *    United States company, with their own firm's website known (Seed.ownSites).
 *  - Fractionals search first (group fs, owner, Dec 16, 2026): the same seat holders with neither a
 *    firm website nor one profile link on file (fsTargets). Their client companies' domains and names
 *    go with them: an address or a firm there is the client's, never theirs.
 *  - Fractionals by profile link (owner, Dec 15, 2026): the same seat holders with no firm website
 *    on file, whose public profile link is on file (profileOfHolder: a person on file at a company
 *    where they hold or held a seat, by the same name, with one profile link, or one added to their
 *    starter record). The domains of those companies go with them, so an address there (the
 *    client's) is never kept.
 *
 * Never: a person the Clay rules keep in Merlin (lib/clay/rules.ts neverWhy: California, outside the
 * United States, opted out), a member whose own choice keeps them out of view, anyone with an email
 * on file, anyone tried before (the ledger: one-way keys of the name and domain, or of the name and profile link).
 *
 * Names and domains exist only in memory while a run asks for them. Nothing here logs.
 */
import { createHash, randomBytes } from "node:crypto";
import { neverWhy } from "../clay/rules";
import { crystalFits, icpIsBlank } from "../idealClient";
import { nameKey } from "../personName";
import { siteKey } from "../tableFields";
import { loadSeed, loadState, tableInternals as T, type Seed, type State } from "../table";
import type { Icp } from "../tableTypes";
import { ownInvitesOnly } from "../ownsites/types";
import {
  FRACTIONAL_TARGET, FULL_MAX, PER_COMPANY, countsOf, junkName, PILOT, STARTER_BY, STARTER_GROUPS, emptyCounts, emptyStarter, isFreeMail, pickDecisionMakers, profileLink, starterPersonId,
  type StarterAttempt, type StarterGroup, type StarterMode, type StarterRun, type StarterState,
} from "./types";

type G = ReturnType<typeof T.graph>;
type CNode = G["companies"] extends Map<string, infer V> ? V : never;
type PNode = G["contacts"] extends Map<string, infer V> ? V : never;

const US = "United States";

/** The ledger's one-way key for a person at a domain: no name in it. */
export const personKey = (name: string, domain: string) => createHash("sha256").update(`starter:${nameKey(name)}@${domain.toLowerCase()}`).digest("base64url").slice(0, 24);
/** The ledger's one-way key for a fractional found search first: from the name and the seed's person key (itself one-way), no name in it. */
export const searchKey = (name: string, holder: string) => createHash("sha256").update(`starter-search:${nameKey(name)}|${holder}`).digest("base64url").slice(0, 24);
/** The ledger's one-way key for a fractional asked for by profile link: no name, no link in it. */
export const profileKey = (name: string, link: string) => createHash("sha256").update(`starter-profile:${nameKey(name)}|${link.toLowerCase()}`).digest("base64url").slice(0, 24);

export interface Target {
  g: StarterGroup;
  key: string;
  /** Decision makers: the person's record id. Fractionals: the seat the record is built on. */
  personId?: string;
  seatId?: string;
  companyId: string;
  name: string;
  /** The domain asked at (dm, fr). Empty for fp. */
  domain: string;
  /** fp: the public profile link asked by. */
  link?: string;
  /** fp, fs: the domains of companies on file where they hold or held a seat; an address there is never kept. */
  clients?: string[];
  /** fs: the names of those companies (a firm name equal to one is a client's, never theirs). */
  clientNames?: string[];
  /** fs: their seat is current (the firm path goes first: a profile lookup returns the client's address); the seat's function (the namesake guard). */
  current?: boolean;
  fn?: string | null;
}
export interface CompanyTargets {
  companyId: string;
  people: Target[];
}

/** How a seat ranks for asking: current 2, ended within the last 12 months 1, else 0 ("current and recently ended seats first"). */
export function seatRank(e: Parameters<typeof T.valueOf>[0], s: State, nowMs = Date.now()): number {
  const st = T.valueOf(e, s, "status");
  if (st?.status === "live" && st.value === "Active") return 2;
  const end = T.live(e, s, "end");
  if (end && /^ongoing$/i.test(end.trim())) return st?.status === "live" && /^(Ended|Closed)$/.test(st.value) ? 0 : 2;
  const m = /^(\d{4})-(\d{2})/.exec(end ?? "");
  if (!m) return 0;
  const ended = Date.UTC(Number(m[1]), Number(m[2]) - 1, 28);
  return nowMs - ended <= 365 * 86_400_000 ? 1 : 0;
}

/** A domain of the company's own: a host, never a profile or a job board page, never free mail. */
function ownDomain(raw: string | null | undefined): string | null {
  const d = siteKey(raw);
  if (!d || d.includes("/") || isFreeMail(d)) return null;
  return d;
}

/** The person's own place, as the record has it (a location, a yes or no an import kept). */
function placeOf(p: PNode, s: State) {
  const f = p.seedFields;
  const ca = f.california;
  return {
    location: T.live(p, s, "location") ?? f.location ?? f.person_location ?? null,
    california: ca === "true" ? true : ca === "false" ? false : null,
  };
}

/** An email on file for this person: a member's, the seed's, or one from the starter set. A likely guess from the pattern is none. */
function hasEmail(p: PNode, s: State): boolean {
  const v = s.values[`${p.id}.email`];
  if (v) return true;
  return !!p.seedFields.email && !p.likely;
}

/** Companies to ask at, most useful first: hiring now, then best fit to members' ideal clients, then the most viewed. */
export function companyOrder(seed: Seed, s: State, g: G): CNode[] {
  const tracks = T.tracksOf(seed, s);
  const open = new Set<string>();
  for (const e of g.engagements.values()) if (!open.has(e.companyId) && T.isOpenRole(e, s, tracks)) open.add(e.companyId);
  const icps = Object.values(s.profiles)
    .map((p) => p.icp)
    .filter((x): x is Icp => !!x && !icpIsBlank(x));
  const views = new Map<string, number>();
  const bump = (id: string | undefined) => id && views.set(id, (views.get(id) ?? 0) + 1);
  for (const v of s.lockedViews ?? []) bump(v.companyId);
  for (const [k, who] of Object.entries(s.unlocks)) if (k.endsWith(".identity")) for (let i = 0; i < who.length; i++) bump(k.slice(0, -".identity".length));
  for (const list of Object.values(s.follows)) for (const id of list) bump(id);
  const rows: { c: CNode; open: number; fit: number; views: number }[] = [];
  for (const c of g.companies.values()) {
    if (T.geoOf(c, s).country !== US) continue;
    if (!ownDomain(T.live(c, s, "website"))) continue;
    if (T.isFirmNode(c, s)) continue;
    const facts = icps.length ? T.fitFactsOf(c, s) : null;
    rows.push({ c, open: open.has(c.id) ? 1 : 0, fit: facts ? icps.filter((icp) => crystalFits(icp, facts)).length : 0, views: views.get(c.id) ?? 0 });
  }
  rows.sort((a, b) => b.open - a.open || b.fit - a.fit || b.views - a.views || a.c.id.localeCompare(b.c.id));
  return rows.map((r) => r.c);
}

/** The functions a company hires fractionals for, most seats first. */
function hiredFunctions(s: State, g: G, companyId: string): string[] {
  const n = new Map<string, number>();
  for (const e of g.engagements.values()) {
    if (e.companyId !== companyId) continue;
    const fn = T.fnOf(e, s);
    if (fn) n.set(fn, (n.get(fn) ?? 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([fn]) => fn);
}

/**
 * The decision makers to ask for at one company, every rule applied: up to PER_COMPANY, none with
 * an email on file, none tried before, none the Clay rules keep in Merlin, none who keeps out of view.
 * People asked for there in an earlier run count toward the PER_COMPANY.
 */
export function decisionMakersAt(s: State, g: G, c: CNode, here: PNode[], job: StarterState, priv: Set<string>): Target[] {
  const domain = ownDomain(T.live(c, s, "website"));
  if (!domain) return [];
  const geo = T.geoOf(c, s);
  const eligible: (Target & { title: string | null })[] = [];
  // People at this company asked for in an earlier run count toward its PER_COMPANY.
  const tried = new Set<string>();
  for (const p of here) {
    if (p.own) continue;
    const nv = T.valueOf(p, s, "name");
    const name = nv && nv.status === "live" ? nv.value.trim() : "";
    if (!name || name.split(/\s+/).length < 2) continue;
    if (job.people[personKey(name, domain)]) {
      tried.add(personKey(name, domain));
      continue;
    }
    if (priv.has(nameKey(name))) continue;
    const place = placeOf(p, s);
    if (neverWhy({ ...place, companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, c.id, name) })) continue;
    if (hasEmail(p, s)) continue;
    const key = personKey(name, domain);
    if (job.people[key]) continue;
    if (eligible.some((x) => x.key === key)) continue;
    const tv = T.valueOf(p, s, "title");
    eligible.push({ g: "dm", key, personId: p.id, companyId: c.id, name, domain, title: tv && tv.status === "live" ? tv.value : null });
  }
  const left = PER_COMPANY - tried.size;
  if (left <= 0) return [];
  return pickDecisionMakers(eligible, hiredFunctions(s, g, c.id), left).map(({ title: _t, ...t }) => t); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** Decision makers by company, in the company order, leaving out companies done in this run and companies with nobody to ask for. */
export async function dmTargets(o: { skip?: Iterable<string>; limit?: number } = {}): Promise<CompanyTargets[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = T.graph(seed, s);
  const job = s.starterJob ?? emptyStarter();
  const priv = T.privateMemberKeys(seed, s);
  const skip = new Set(o.skip ?? []);
  const byCompany = new Map<string, PNode[]>();
  for (const p of g.contacts.values()) {
    const l = byCompany.get(p.companyId);
    if (l) l.push(p);
    else byCompany.set(p.companyId, [p]);
  }
  const out: CompanyTargets[] = [];
  for (const c of companyOrder(seed, s, g)) {
    if (o.limit !== undefined && out.length >= o.limit) break;
    if (skip.has(c.id)) continue;
    const people = decisionMakersAt(s, g, c, byCompany.get(c.id) ?? [], job, priv);
    if (people.length) out.push({ companyId: c.id, people });
  }
  return out;
}

/**
 * Fractionals to ask for: seat holders the import linked to their own firm (Seed.ownSites, a
 * website known), whose name from public profiles stands on a seat at a United States company and
 * may show, with no email on file and never tried. Current seats first.
 */
export async function frTargets(o: { skip?: Iterable<string>; limit?: number } = {}): Promise<Target[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = T.graph(seed, s);
  const job = s.starterJob ?? emptyStarter();
  const priv = T.privateMemberKeys(seed, s);
  const skip = new Set(o.skip ?? []);
  const links = seed.ownSites ?? {};
  const bySeat = T.seedHolderKeys(seed);
  const seatsOf = new Map<string, string[]>();
  for (const [seatId, k] of bySeat) {
    if (!links[k]) continue;
    const l = seatsOf.get(k);
    if (l) l.push(seatId);
    else seatsOf.set(k, [seatId]);
  }
  const rows: (Target & { now: number })[] = [];
  for (const [k, seats] of seatsOf) {
    const own = s.ownSitesJob?.people[k];
    if (own && (own.s === "removed" || own.s === "undone")) continue;
    if (s.ownEmails?.[k] && !s.ownEmails[k].pending) continue;
    if (seats.some((id) => s.values[`${starterPersonId(id)}.email`])) continue;
    const link = links[k];
    const domain = ownDomain(link.site || (own && !own.dry ? own.site : undefined));
    if (!domain) continue;
    let pick: { seatId: string; companyId: string; name: string; now: number } | null = null;
    for (const seatId of seats) {
      const e = g.engagements.get(seatId);
      const v = T.valueOf(e, s, "operator");
      if (!e || !v?.pub || v.status !== "live") continue;
      const name = v.value.trim();
      if (!name || name.split(/\s+/).length < 2 || priv.has(nameKey(name))) continue;
      const geo = T.geoOf(g.companies.get(e.companyId), s);
      if (neverWhy({ companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, e.companyId, name) })) continue;
      const now = seatRank(e, s);
      if (!pick || now > pick.now) pick = { seatId, companyId: e.companyId, name, now };
    }
    if (!pick) continue;
    const key = personKey(pick.name, domain);
    if (job.people[key] || skip.has(key)) continue;
    rows.push({ g: "fr", key, seatId: pick.seatId, companyId: pick.companyId, name: pick.name, domain, now: pick.now });
  }
  rows.sort((a, b) => b.now - a.now || a.key.localeCompare(b.key));
  return rows.slice(0, o.limit ?? rows.length).map(({ now: _n, ...t }) => t); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/**
 * The holder's public profile link: from their starter record on a seat (a member may add one), else
 * from a person on file at a company where they hold or held a seat, with the same name. Only when
 * exactly one link is found: two different links might be two people, and nobody is guessed. Also
 * says whether any of those records has an email on file.
 */
function profileOfHolder(s: State, seats: { seatId: string; companyId: string }[], name: string, byCompany: Map<string, PNode[]>): { link: string | null; email: boolean } {
  const links = new Set<string>();
  let email = false;
  const key = nameKey(name);
  for (const { seatId, companyId } of seats) {
    const own = profileLink(s.values[`${starterPersonId(seatId)}.linkedin`]?.status === "live" ? s.values[`${starterPersonId(seatId)}.linkedin`]?.value : null);
    if (own) links.add(own);
    for (const p of byCompany.get(companyId) ?? []) {
      if (p.own) continue;
      const nv = T.valueOf(p, s, "name");
      if (!nv || nv.status !== "live" || nameKey(nv.value) !== key) continue;
      if (hasEmail(p, s)) email = true;
      const l = profileLink(T.live(p, s, "linkedin"));
      if (l) links.add(l);
    }
  }
  return { link: links.size === 1 ? [...links][0] : null, email };
}

/** One seat holder with no firm website on file, every person-level rule applied (fpTargets, fsTargets). */
interface Holder {
  /** The seed's person key, or "seat:<id>": no name in it. */
  k: string;
  name: string;
  pick: { seatId: string; companyId: string; now: number };
  /** One profile link on file (profileOfHolder), else null. */
  link: string | null;
  /** Domains and names of companies on file where they hold or held a seat. */
  clients: string[];
  clientNames: string[];
  /** The function of the seat picked. */
  fn: string | null;
}

/**
 * Seat holders with no firm website on file (none in Seed.ownSites, none the own-site job found),
 * every rule frTargets applies: a name from public profiles that stands and may show, 2 words or
 * more, at a United States company, never California, outside the United States or opted out, never
 * a member out of view, no email on file (their seats' records and any record by their name where
 * they hold or held a seat), and the person's own place on those records. Their seats are one
 * person's by the seed's person key, else the seat alone.
 */
async function holdersWithoutSite(): Promise<{ job: StarterState; holders: Holder[] }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = T.graph(seed, s);
  const job = s.starterJob ?? emptyStarter();
  const priv = T.privateMemberKeys(seed, s);
  const links = seed.ownSites ?? {};
  const keys = T.seedHolderKeys(seed);
  const groups = new Map<string, string[]>();
  for (const e of g.engagements.values()) {
    const v = T.valueOf(e, s, "operator");
    if (!v?.pub || v.status !== "live") continue;
    const k = keys.get(e.id) ?? `seat:${e.id}`;
    const l = groups.get(k);
    if (l) l.push(e.id);
    else groups.set(k, [e.id]);
  }
  const byCompany = new Map<string, PNode[]>();
  for (const p of g.contacts.values()) {
    const l = byCompany.get(p.companyId);
    if (l) l.push(p);
    else byCompany.set(p.companyId, [p]);
  }
  // Every seat by its holder's name, for the companies where they hold or held a seat (a member's own seats included).
  const seatsByName = new Map<string, string[]>();
  for (const e of g.engagements.values()) {
    const n = T.live(e, s, "operator");
    if (!n) continue;
    const k = nameKey(n);
    const l = seatsByName.get(k);
    if (l) l.push(e.companyId);
    else seatsByName.set(k, [e.companyId]);
  }
  const holders: Holder[] = [];
  for (const [k, seats] of groups) {
    const own = s.ownSitesJob?.people[k];
    if (own && (own.s === "removed" || own.s === "undone")) continue;
    const link = links[k];
    if (link && ownDomain(link.site || (own && !own.dry ? own.site : undefined))) continue;
    if (own && !own.dry && ownDomain(own.site)) continue;
    if (s.ownEmails?.[k] && !s.ownEmails[k].pending) continue;
    if (seats.some((id) => s.values[`${starterPersonId(id)}.email`])) continue;
    let pick: { seatId: string; companyId: string; name: string; now: number } | null = null;
    const named: { seatId: string; companyId: string; name: string; now: number }[] = [];
    for (const seatId of seats) {
      const e = g.engagements.get(seatId);
      const v = T.valueOf(e, s, "operator");
      if (!e || !v?.pub || v.status !== "live") continue;
      const name = v.value.trim();
      if (!name || name.split(/\s+/).length < 2 || priv.has(nameKey(name))) continue;
      const geo = T.geoOf(g.companies.get(e.companyId), s);
      if (neverWhy({ companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, e.companyId, name) })) continue;
      const now = seatRank(e, s);
      named.push({ seatId, companyId: e.companyId, name, now });
      if (!pick || now > pick.now) pick = { seatId, companyId: e.companyId, name, now };
    }
    if (!pick) continue;
    const name = pick.name;
    const held = named.filter((x) => nameKey(x.name) === nameKey(name));
    const prof = profileOfHolder(s, held, name, byCompany);
    if (prof.email) continue;
    // The person's own place on any record by their name there: California or abroad keeps them in Merlin.
    let never = false;
    for (const { companyId } of held)
      for (const p of byCompany.get(companyId) ?? []) {
        const nv = T.valueOf(p, s, "name");
        if (!p.own && nv?.status === "live" && nameKey(nv.value) === nameKey(name)) {
          const geo = T.geoOf(g.companies.get(companyId), s);
          if (neverWhy({ ...placeOf(p, s), companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, companyId, name) })) never = true;
        }
      }
    if (never) continue;
    const clients = new Set<string>();
    const clientNames = new Set<string>();
    for (const companyId of new Set([...seats.map((id) => g.engagements.get(id)?.companyId ?? ""), ...(seatsByName.get(nameKey(name)) ?? [])])) {
      const c = g.companies.get(companyId);
      const d = siteKey(T.live(c, s, "website"));
      if (d && !d.includes("/")) clients.add(d);
      const cn = T.live(c, s, "name");
      if (cn) clientNames.add(cn);
    }
    const pe = g.engagements.get(pick.seatId);
    const fn = pe ? (T.fnOf(pe, s) ?? null) : null;
    holders.push({ k, name, pick: { seatId: pick.seatId, companyId: pick.companyId, now: pick.now }, link: prof.link, clients: [...clients], clientNames: [...clientNames], fn });
  }
  return { job, holders };
}

/**
 * Fractionals to ask for by their public profile link (group fp): seat holders with no firm website
 * on file and every rule (holdersWithoutSite), with a profile link on file (profileOfHolder), never
 * one the search path tried. Current seats first.
 */
export async function fpTargets(o: { skip?: Iterable<string>; limit?: number } = {}): Promise<Target[]> {
  const { job, holders } = await holdersWithoutSite();
  const skip = new Set(o.skip ?? []);
  const rows: (Target & { now: number })[] = [];
  for (const h of holders) {
    if (!h.link) continue;
    const key = profileKey(h.name, h.link);
    if (job.people[key] || skip.has(key) || job.people[searchKey(h.name, h.k)]) continue;
    rows.push({ g: "fp", key, seatId: h.pick.seatId, companyId: h.pick.companyId, name: h.name, domain: "", link: h.link, clients: h.clients, now: h.pick.now });
  }
  rows.sort((a, b) => b.now - a.now || a.key.localeCompare(b.key));
  return rows.slice(0, o.limit ?? rows.length).map(({ now: _n, ...t }) => t); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/**
 * Fractionals to find search first (group fs, owner, Dec 16, 2026): seat holders with no firm
 * website and no single profile link on file (the fr and fp paths cover those), every rule
 * (holdersWithoutSite), never a name that is a page heading or a group ("Meet the Team", "... Club"),
 * never tried. Current seats first.
 */
export async function fsTargets(o: { skip?: Iterable<string>; limit?: number } = {}): Promise<Target[]> {
  const { job, holders } = await holdersWithoutSite();
  const skip = new Set(o.skip ?? []);
  const rows: (Target & { now: number })[] = [];
  for (const h of holders) {
    if (h.link || junkName(h.name)) continue;
    const key = searchKey(h.name, h.k);
    if (job.people[key] || skip.has(key)) continue;
    rows.push({ g: "fs", key, seatId: h.pick.seatId, companyId: h.pick.companyId, name: h.name, domain: "", clients: h.clients, clientNames: h.clientNames, current: h.pick.now === 2, fn: h.fn, now: h.pick.now });
  }
  rows.sort((a, b) => b.now - a.now || a.key.localeCompare(b.key));
  return rows.slice(0, o.limit ?? rows.length).map(({ now: _n, ...t }) => t); // eslint-disable-line @typescript-eslint/no-unused-vars
}

/* ---------- writing ---------- */

export interface Outcome {
  t: Target;
  s: StarterAttempt["s"];
  credits: number;
  /** A kept address (s "hit"). */
  email?: string;
  /** fs: the public profile link the search found, put on their starter record (never in the ledger). */
  link?: string;
}

/**
 * Store a batch: each person in the ledger (one-way key, never a name), and each kept address as a
 * contact fact by STARTER_BY, never over an email someone added since the run started. With the
 * run's counts, so a restart carries on from them.
 */
export function saveOutcomes(outs: Outcome[], run: StarterRun | null, nowIso?: string): Promise<void> {
  return T.mutate((s) => {
    const now = nowIso ?? new Date().toISOString();
    const job = (s.starterJob ??= emptyStarter());
    for (const o of outs) {
      job.people[o.t.key] = { s: o.s, at: now, g: o.t.g, c: o.credits };
      if (o.t.g === "fs" && o.link && o.t.seatId) {
        const lk = `${starterPersonId(o.t.seatId)}.linkedin`;
        if (!s.values[lk]) s.values[lk] = { value: o.link, by: STARTER_BY, at: now, status: "live" };
      }
      if (o.s !== "hit" || !o.email) continue;
      if (o.t.g === "dm" && o.t.personId) {
        const k = `${o.t.personId}.email`;
        if (s.values[k]) continue;
        s.values[k] = { value: o.email, by: STARTER_BY, at: now, status: "live" };
        if (!(s.starterPeople ??= []).includes(o.t.personId)) s.starterPeople.push(o.t.personId);
      } else if ((o.t.g === "fr" || o.t.g === "fp" || o.t.g === "fs") && o.t.seatId) {
        const k = `${starterPersonId(o.t.seatId)}.email`;
        if (s.values[k]) continue;
        s.values[k] = { value: o.email, by: STARTER_BY, at: now, status: "live" };
        if (!(s.starterSeats ??= []).includes(o.t.seatId)) s.starterSeats.push(o.t.seatId);
        if (o.t.g === "fp" && !(job.profileSeats ??= []).includes(o.t.seatId)) job.profileSeats.push(o.t.seatId);
        if (o.t.g === "fs" && !(job.searchSeats ??= []).includes(o.t.seatId)) job.searchSeats.push(o.t.seatId);
      }
    }
    if (run) {
      if (run.endedAt) {
        job.last = structuredClone(run);
        job.current = null;
      } else job.current = structuredClone(run);
    }
  });
}

/** Parse an admin's start request: a pilot (fixed sizes) or a full run with a chosen cap. Null with the words why. */
export type StartParams = { mode: StarterMode; maxCredits: number; companies: number; fractionals: number; profiles: number; searches?: number; target?: number };
export function parseStart(raw: { mode?: unknown; maxCredits?: unknown; companies?: unknown; fractionals?: unknown; profiles?: unknown; searches?: unknown; target?: unknown }): StartParams | { error: string } {
  if (raw.mode === "pilot") return { mode: "pilot", maxCredits: PILOT.maxCredits, companies: PILOT.companies, fractionals: PILOT.fractionals, profiles: PILOT.profiles, searches: PILOT.searches };
  if (raw.mode !== "full" && raw.mode !== "fractionals") return { error: "Pick Pilot, Full run or Fractionals only." };
  const int = (x: unknown, max: number) => {
    const n = typeof x === "number" ? x : Number.parseInt(String(x ?? ""), 10);
    return Number.isInteger(n) && n > 0 ? Math.min(n, max) : null;
  };
  const maxCredits = int(raw.maxCredits, FULL_MAX.maxCredits);
  if (!maxCredits) return { error: "Set a credit cap: a whole number above 0." };
  if (raw.mode === "fractionals") {
    // Fractionals only: no decision makers; everyone eligible on both paths, until the target is found or the cap is hit.
    const target = int(raw.target ?? FRACTIONAL_TARGET, FULL_MAX.fractionals + FULL_MAX.profiles + FULL_MAX.searches);
    if (!target) return { error: "Set how many emails to find: a whole number above 0." };
    return { mode: "fractionals", maxCredits, companies: 0, fractionals: FULL_MAX.fractionals, profiles: FULL_MAX.profiles, searches: FULL_MAX.searches, target };
  }
  const companies = int(raw.companies ?? FULL_MAX.companies, FULL_MAX.companies);
  const fractionals = int(raw.fractionals ?? FULL_MAX.fractionals, FULL_MAX.fractionals);
  const profiles = int(raw.profiles ?? FULL_MAX.profiles, FULL_MAX.profiles);
  const searches = int(raw.searches ?? FULL_MAX.searches, FULL_MAX.searches);
  if (!companies || !fractionals || !profiles || !searches) return { error: "Set how many companies and fractionals: whole numbers above 0." };
  return { mode: "full", maxCredits, companies, fractionals, profiles, searches };
}

/** A new run's record. */
export function newRun(p: { mode: StarterMode; maxCredits: number; companies: number; fractionals: number; profiles?: number; searches?: number; target?: number }, nowIso: string): StarterRun {
  return {
    id: randomBytes(6).toString("base64url"),
    mode: p.mode,
    maxCredits: p.maxCredits,
    companyLimit: p.companies,
    fractionalLimit: p.fractionals,
    profileLimit: p.profiles ?? 0,
    searchLimit: p.searches ?? 0,
    startedAt: nowIso,
    endedAt: null,
    by: { dm: emptyCounts(), fr: emptyCounts(), fp: emptyCounts(), fs: emptyCounts() },
    companiesDone: [],
    fractionalsDone: [],
    profilesDone: [],
    searchesDone: [],
    ...(p.mode === "fractionals" ? { target: p.target ?? FRACTIONAL_TARGET } : {}),
  };
}

/** Claim the run slot: false when a run is going already. */
export function claimRun(run: StarterRun): Promise<boolean> {
  return T.mutate((s) => {
    const job = (s.starterJob ??= emptyStarter());
    if (job.current && !job.current.endedAt) return false;
    job.current = structuredClone(run);
    return true;
  });
}

/* ---------- the admin's status: counts only ---------- */

export interface StarterStatus {
  enabled: boolean;
  keySet: boolean;
  running: boolean;
  current: StarterRun | null;
  last: StarterRun | null;
  /** Everyone in the ledger, by group and outcome. Counts only. */
  ledger: Record<StarterGroup, Record<StarterAttempt["s"], number>>;
  /** Emails from the starter set on file now (still by the starter set: a member's correction replaces one). */
  onFile: Record<StarterGroup, number>;
  /**
   * Fractional emails on file in total, for the owner's goal (FRACTIONAL_TARGET): the starter set's
   * (both paths) and the ones read from their own firm's website (lib/ownsites). Counts only.
   */
  fractionalEmails: { starter: number; ownSites: number; total: number; goal: number };
}

/** Counts for the admin's card. Never a name, an email or a domain; company ids stay inside the run's record for resuming, and are left out here. */
export async function starterStatus(o: { enabled: boolean; keySet: boolean; running: boolean }): Promise<StarterStatus> {
  const s = await loadState();
  const job = s.starterJob ?? emptyStarter();
  const zero = () => ({ hit: 0, miss: 0, rejected: 0, error: 0 });
  const ledger = Object.fromEntries(STARTER_GROUPS.map((g) => [g, zero()])) as StarterStatus["ledger"];
  for (const a of Object.values(job.people)) if (ledger[a.g]?.[a.s] !== undefined) ledger[a.g][a.s]++;
  const bySeat = new Set(job.profileSeats ?? []);
  const bySearch = new Set(job.searchSeats ?? []);
  const seatsOnFile = (s.starterSeats ?? []).filter((id) => s.values[`${starterPersonId(id)}.email`]?.by === STARTER_BY);
  const onFile = {
    dm: (s.starterPeople ?? []).filter((id) => s.values[`${id}.email`]?.by === STARTER_BY).length,
    fr: seatsOnFile.filter((id) => !bySeat.has(id) && !bySearch.has(id)).length,
    fp: seatsOnFile.filter((id) => bySeat.has(id)).length,
    fs: seatsOnFile.filter((id) => bySearch.has(id) && !bySeat.has(id)).length,
  };
  const ownSites = Object.values(s.ownEmails ?? {}).filter((e) => !!e?.email && !e.pending && !e.prospect && !ownInvitesOnly(e)).length;
  const starter = onFile.fr + onFile.fp + onFile.fs;
  const fractionalEmails = { starter, ownSites, total: starter + ownSites, goal: FRACTIONAL_TARGET };
  const strip = (r: StarterRun | null) => (r ? { ...r, by: countsOf(r), companiesDone: [], fractionalsDone: [], profilesDone: [], searchesDone: [] } : null);
  return { ...o, current: strip(job.current), last: strip(job.last), ledger, onFile, fractionalEmails };
}
