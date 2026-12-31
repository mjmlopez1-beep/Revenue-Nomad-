/**
 * The signal matrix's first wave (docs/signal-matrix.md 2.2): signals read from what Merlin already keeps, with no new
 * crawling. Server only, rules only (no model), called by lib/radar/signals.ts for the events and the standing states.
 *
 *   leader-seat       a full-time leader seat (Head, VP, Director, Chief) on the company's own careers page, still listed
 *                     and posted in the last 45 days (State.careerRoles)
 *   first-seats       a posting whose own words say it is the first hire in the function, or that it reports to the
 *                     founders (careerRoles' posting cues), posted in the last 45 days
 *   rapid-hiring      open roles on the company's own board up 10 or more and by half in 30 days (the career feeds'
 *                     counts, or careerRoles' new roles); and a funded sales push: a raise of $1M or more in 90 days with
 *                     5 or more sales roles listed
 *   first-managers    2 or more first manager seats posted in 60 days, where only individual roles were listed before
 *   gtm-ai            the first GTM engineer or GTM automation role in 45 days, at a company with a sales team
 *   migration         postings naming an ERP, a CRM or a data platform (titles only: Merlin keeps no posting text)
 *   leader-change     a new CEO on the company's own team page (State.leaderArrivals, function Executive, saveLeaders), and
 *                     the arrival pairs Crystal Ball's arrival kind has no prior for (a new CRO brings Partnerships...)
 *   second-raise      a second raise in 24 months, or an amended Form D, $5M or more in all (State.funding)
 *   regulated         regulated work in the company's own About text (a state); High for Legal with a raise or a jump
 *                     in size in 90 days and no general counsel on the team page
 *   trust             the first security or compliance role in 60 days (an event); a SOC 2, ISO 27001 or trust claim in
 *                     the About text (a state)
 *   plg               the sales motion read from the website changed to product-led in 90 days (AboutStatus.motionWas)
 *   partner-program   the first partnerships role in 60 days (an event); a partner program in the About text (a state)
 *   connection-moved  someone in the member's own connections file took a leader's title at a company on Merlin, in 90
 *                     days (MemberPaths.linkedin.moved): for that member alone (RawSignal.onlyFor), never naming them
 *   member-need       a member reported a need they heard (State.needReports): Medium; High once a second member says
 *                     so or a posting in the function matches. Never sent to the members who reported it.
 *   stale-seat        a VP Sales, CRO or Head of Sales posting open 60 days or more, or reposted: a failed search. Any function's
 *                     leader posting with RN_NEED
 *   seat-need         a composite for one seat, the VP RevOps (revopsSeatNeed): High paths, Medium parts, suppressors
 *
 * Each finding carries, per function it comes before, the likelihood, the timing window, the reason in words, and whether
 * the doc's High threshold is met (RawSignal.w). Where it isn't, match.ts holds it under High; a full-time leader of the
 * member's function known there holds it under Medium. Evidence: the source and the day it was read ("From their careers
 * page, read Dec 3"). Nothing here names a person.
 */
import { tableInternals as T, type State } from "../table";
import { isFullTimeRole } from "../matchRules";
import { notALeadersSeat } from "../seniority";
import { leaderTitle, roleSaysFirst } from "../read/careers";
import { evergreenTitle } from "../openings";
import type { CareerRec, CareerRole } from "../read/careers";
import { raisesInState } from "../funding/raises";
import { raiseDay } from "../funding/types";
import { aboutAmount } from "../funding/sec";
import { RN_REVENUE } from "../tableFields";
import { coKey } from "../notify/known";
import { SIZE_BANDS, stableHash, type Gap } from "./predict";
import { NEWS_MONTHS, newsFacts, newsSaid, newsWork } from "../news/proof";
import { NEWS_DAYS, newsOn, type NewsKind } from "../news/types";
import type { SigFacts, WaveKind } from "./types";
import type { SignalLeads } from "./signals";
import { DEPT_SAY, sellerCount, sellersWords } from "../enrich/sellers";
import { partOn } from "../facts/types";
import { AD_TAGS, TOOL_SAY, isFunnelTool } from "../about/stack";
import { STEP_EVERY, runSync } from "./steps";
import { needEnv } from "../need";

const DAY = 86_400_000;
/** A careers page read longer ago than this says nothing about what is listed now. */
export const CAREERS_FRESH_DAYS = 21;
/** A leader seat or a first seat is news while its posting is at most this old (the doc's 45 days). */
export const POSTING_DAYS = 45;
/** First managers, partnerships and compliance roles: the doc's 60 days. */
export const FIRST_ROLE_DAYS = 60;
/** A product-led change, a raise or a jump in size beside regulated work, a funded sales push: the doc's 90 days. */
export const CHANGE_DAYS = 90;
/** A CEO change: seen on two reads of the same page, in the last 60 days. */
export const LEADER_CHANGE_DAYS = 60;
/** Someone the member knows took a new seat: in the last 90 days. */
export const MOVED_DAYS = 90;
/** A member's report of a need counts for 30 days. */
export const NEED_DAYS = 30;
/** Rapid hiring: up this many open roles and by this share in 30 days. */
export const RAPID_UP = 10;
export const RAPID_SHARE = 0.5;
/** A funded sales push: this many sales roles listed after a raise of $1M or more. */
export const PUSH_SALES = 5;
/** A second raise: this much in all, the raises within this many months. */
export const SECOND_RAISE_USD = 5_000_000;
export const SECOND_RAISE_MONTHS = 24;
/** A senior sales posting open this long, or reposted this long after Merlin first saw it: a failed search. */
export const STALE_DAYS = 60;
export const REPOST_DAYS = 30;

/** One function a finding comes before: likelihood, timing window (months after the event), the reason, and whether the doc's High threshold is met. */
export interface WaveFn {
  p: number;
  gap: Gap;
  why: string;
  /** The doc's threshold for High is met for this function: else held under High (match.ts UNKNOWN_CAP). */
  high: boolean;
  /** A full-time leader of the function known there does not hold it under Medium (a member's own report, their own connection, a composite that read the leaders itself). */
  keep?: true;
}

/** RawSignal.w: what a wave signal says and who it is for. */
export interface WaveInfo {
  /** What happened, without the company, starting lower case: "posted {at} role on Dec 12". "{at}" is the posting's title with its article, "{t}" the title alone. */
  what: string;
  /** What "{t}" reads as when the title can't be shown (a word of a locked company's name in it): "Finance leader". */
  alt: string;
  /** The why-now's first part, never a title or a name: "Finance leader role posted Dec 12". */
  short: string;
  /** Facts of the finding a page says in its own words (types.ts SigFacts), beside the function and the title. */
  say?: Pick<SigFacts, "n" | "first" | "again" | "to" | "gone" | "none" | "news" | "more" | "office" | "vague">;
  /** Where it was read and when: "From their careers page, read Dec 3". */
  src: string;
  /** When the event happened (ms): what the timing reads, for a standing copy too. */
  on: number;
  /** Who usually buys this kind of help, by role only (never a person): "Often bought by the CFO or the investor's operating team." */
  buyer?: string;
  /** By function ("*": any function). */
  per: Record<string, WaveFn>;
  /** kind news: the event, and by function the kinds of help it points to, with a leader in place and with nobody, each a list with spaces between (a kept pass goes no deeper). */
  news?: { k: NewsKind; help: Record<string, { led: string; open: string }> };
}

/** One finding, before signals.ts makes it an event (in the run's window) and a standing state (while its threshold holds). */
export interface WaveFinding {
  key: string;
  kind: WaveKind;
  companyId: string;
  fn: string | null;
  title: string | null;
  /** When Merlin saw it (the event's time in the run's window). */
  atMs: number;
  /** The day it happened (YYYY-MM-DD). */
  happened: string;
  w: WaveInfo;
  /** Still true until then (ms): a standing copy lists while nowMs is at most this. */
  until: number;
  /** A state only (no event): regulated work or a claim in the About text. */
  stateOnly?: true;
  onlyFor?: string;
  notFor?: string[];
}

// Keep source order (RevOps takes the last matching row). A draft can change between
// passes, so these indexes belong to one evaluation, never to a global cache.
export function leadershipByCompany(s: State) {
  return {
    arrivals: Map.groupBy(s.leaderArrivals ?? [], (row) => row.companyId),
    departures: Map.groupBy(s.leaderDepartures ?? [], (row) => row.companyId),
  };
}
type Leadership = ReturnType<typeof leadershipByCompany>;
// Direct, single-company callers can still skip constructing the full index.
const arrivalsAt = (s: State, id: string, index?: Leadership) =>
  index ? index.arrivals.get(id) ?? [] : (s.leaderArrivals ?? []).filter((x) => x.companyId === id);
const departuresAt = (s: State, id: string, index?: Leadership) =>
  index ? index.departures.get(id) ?? [] : (s.leaderDepartures ?? []).filter((x) => x.companyId === id);

export interface WaveCtx {
  s: State;
  /** The pass's moment, which every age is counted from: the hour's start on the shared pass. */
  nowMs: number;
  /** The latest a record's own date may be: the hour's end on the shared pass, so what was written since its start counts at once. */
  hiMs: number;
  g: ReturnType<typeof T.graph>;
  leadsOf: (companyId: string) => SignalLeads;
  hiredFns: (companyId: string) => string[];
  firms: ReadonlySet<string>;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 3" from an ISO day or time. */
export const dayWords = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}` : "");
const monthOnly = (d: string) => (/^\d{4}-\d{2}/.test(d) ? MON[Number(d.slice(5, 7)) - 1] : "");
const an = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|uni|use|eu)/i.test(w) ? "an" : "a");
const flat = (v: string | null | undefined) => String(v ?? "").replace(/\s+/g, " ").trim();
/** The end of a day (ms): a role first seen that day counts once, in the window holding the day's end. */
const dayEnd = (d: string) => Date.parse(`${d.slice(0, 10)}T23:59:59Z`);
/** A finding dated by a posting's day (dayEnd), not by the moment a record was written. */
export const datedByDay = (ms: number) => ms % DAY === DAY - 1000;
const noon = (d: string) => Date.parse(`${d.length === 7 ? `${d}-01` : d.slice(0, 10)}T12:00:00Z`);
const hashOf = (v: string) => stableHash(v).toString(36);
/** The one-way key a moved connection carries for a profile link (MovedRow.k). */
export const movedKeyOf = (profile: string) => hashOf(`moved:${profile}`);
const daysAgo = (d: string, nowMs: number) => (nowMs - noon(d)) / DAY;

/** What Merlin knows of who leads `fn` there, from the signal's leads: a full-time leader, a team page that names nobody, or nothing. */
export function knowsLead(lead: SignalLeads, fn: string): "full-time" | "none" | "unknown" {
  if (lead.ft[fn]) return "full-time";
  return lead.teamAt ? "none" : "unknown";
}

/* ---------- careers postings ---------- */

/** A careers-page posting reads full-time unless its title says fractional, interim, part-time or contract (lib/matchRules.ts isFullTimeRole). */
const NOT_FULL_TIME = /\b(fractional|interim|part[\s-]?time|contract(or)?|freelance|advisor|advisory)\b/i;
export const postingFullTime = (title: string) => isFullTimeRole({ title }) || !NOT_FULL_TIME.test(title);
/** A posting's own day: the board's, else the day Merlin first saw it. */
const dayOf = (r: CareerRole) => r.p ?? r.s;
/** Named functions only: never Other, never none. */
const named = (fn: string | null | undefined) => (fn && fn !== "Other" ? fn : null);

/** A company's career feed, when it was read lately enough to say what is listed now. */
export function careersOf(s: State, companyId: string, nowMs: number): CareerRec | null {
  const rec = s.careerRoles?.[companyId];
  if (!rec || !rec.roles.length) return null;
  const at = Date.parse(rec.at);
  return Number.isFinite(at) && at <= nowMs + DAY && nowMs - at <= CAREERS_FRESH_DAYS * DAY ? rec : null;
}
const careersSrc = (rec: CareerRec) => `From their careers page, read ${dayWords(rec.at)}`;

const MANAGER = /\b(?:manager|team lead|supervisor)\b/i;
/** Manager titles that are individual roles, not a layer of management. */
const NOT_A_MANAGER = /\b(?:account|product|project|program|success|community|office|social media|content|partner|channel|marketing|brand|campaign|event|territory|key account|relationship|case|category|payroll|sales development)\s+manager\b/i;
export const managerTitle = (t: string) => MANAGER.test(t) && !NOT_A_MANAGER.test(t) && !leaderTitle(t);
export const GTM_AI = /\b(?:gtm engineer(?:ing)?|go[- ]to[- ]market engineer(?:ing)?|ai sdr|ai bdr|gtm automation|revenue automation|sales automation|gtm systems engineer|growth engineer)\b/i;
export const GRC = /\b(?:grc|governance,? risk|compliance (?:manager|analyst|lead|engineer|officer|specialist)|security (?:engineer|analyst|manager|lead|architect|officer)|information security|infosec|soc 2|iso 27001|ciso)\b/i;
export const MIGRATION_WORD = /\b(?:migration|migrate|implementation|implement|transition|rollout|cutover|replatform)\b/i;
/**
 * What the postings say the company is moving to: the system by name where a title says "to" it or its rollout, else its kind
 * ("CRM"). Null where they only name a tool the company may have had for years.
 */
export function movingTo(xs: readonly { t: string }[], sys: { fam: "erp" | "crm" | "data"; re: RegExp }): string | null {
  const move = xs.find((r) => MIGRATION_WORD.test(r.t));
  if (!move) return null;
  const name = SYSTEM_NAMES.find(([re]) => sys.re.test(move.t) && (new RegExp(`\\bto (?:a )?${re}`, "i").test(move.t) || new RegExp(`${re}\\b.{0,12}\\b(?:implementation|rollout)|\\b(?:implementation|rollout) of ${re}`, "i").test(move.t)));
  return name?.[1] ?? { erp: "ERP", crm: "CRM", data: "data platform" }[sys.fam];
}
const SYSTEM_NAMES: [string, string][] = [["salesforce", "Salesforce"], ["hubspot", "HubSpot"], ["netsuite", "NetSuite"], ["sage intacct", "Sage Intacct"], ["dynamics 365", "Dynamics 365"], ["snowflake", "Snowflake"], ["databricks", "Databricks"], ["bigquery", "BigQuery"], ["redshift", "Redshift"]];
export const SYSTEMS: { fam: "erp" | "crm" | "data"; re: RegExp; say: string }[] = [
  { fam: "erp", re: /\b(?:netsuite|sap\b|s\/4hana|erp\b|oracle (?:fusion|financials|cloud erp)|sage intacct|dynamics 365|workday financials)/i, say: "an ERP" },
  { fam: "crm", re: /\b(?:salesforce|hubspot|crm\b|dynamics crm|cpq\b)/i, say: "a CRM" },
  { fam: "data", re: /\b(?:snowflake|databricks|data warehouse|bigquery|redshift|dbt\b|data platform)/i, say: "a data platform" },
];
/** A senior sales seat: VP Sales, CRO, Head of Sales, Chief Sales Officer. */
export const SENIOR_SALES = /\b(?:vp,? (?:of )?(?:global )?sales|vice president,? (?:of )?sales|chief revenue officer|cro\b|chief sales officer|head of sales|svp,? (?:of )?sales)\b/i;

/* ---------- the words, per function ---------- */

const W = (p: number, gap: Gap, why: string, high = false, keep?: true): WaveFn => ({ p, gap, why, high, ...(keep ? { keep } : {}) });
/** Functions a new leader seat in a function usually brings with it (Medium): the arrival pairs, for a seat still to fill. */
const SEAT_BRINGS: Record<string, Record<string, WaveFn>> = {
  Sales: { RevOps: W(0.18, [0, 6], "RevOps help often comes with a new sales leader"), Enablement: W(0.15, [0, 6], "enablement help often comes with a new sales leader") },
  Marketing: { "Product Marketing": W(0.15, [0, 6], "product marketing help often comes with a new marketing leader"), Growth: W(0.15, [0, 6], "growth help often comes with a new marketing leader") },
  Product: { "Product Marketing": W(0.15, [0, 6], "product marketing often comes with a new product leader") },
};
/** Why a first-seats signal is for the function's own fractionals, by what the post says. */
const FIRST_WHY = {
  first: "a first hire usually needs a fractional leader to set it up",
  founder: "a role reporting to the founders often needs a fractional leader",
  team: "a team hiring often needs a fractional leader",
} as const;
const FIRST_BRINGS: Record<string, Record<string, WaveFn>> = {
  Sales: { RevOps: W(0.15, [1, 9], "RevOps usually follows new sales hires") },
  Marketing: { Growth: W(0.15, [1, 9], "growth help usually follows new marketing hires"), "Product Marketing": W(0.12, [1, 9], "product marketing usually follows new marketing hires") },
};
/** A new leader whose function Crystal Ball's arrival kind has no prior for here (lib/radar/predict.ts ARRIVAL_PRIORS has Sales to RevOps and Enablement, Marketing to RevOps). */
const ARRIVAL_PAIRS: Record<string, Record<string, WaveFn>> = {
  Sales: { Partnerships: W(0.15, [0, 6], "a new sales leader often opens partner channels"), "Customer Success": W(0.12, [0, 6], "a new sales leader often needs customer success help") },
  Product: { "Product Marketing": W(0.18, [0, 6], "a new product leader often brings product marketing"), Growth: W(0.12, [0, 6], "a new product leader often brings growth help") },
  Marketing: { "Product Marketing": W(0.15, [0, 6], "a new marketing leader often brings product marketing"), Growth: W(0.15, [0, 6], "a new marketing leader often brings growth help") },
  Technology: { Product: W(0.15, [0, 6], "a new technology leader often brings product help") },
};

/** Who usually buys, by role only (owner spec, Dec 18, 2026): a PE-driven need goes through the CFO or the investor, not the CRO. */
export const BUYER_PE = "Often bought by the CFO or the investor's operating team.";
export const BUYER_SALES = "Often bought by the CRO or VP Sales.";

/** An event on a news page with its second sign: a judgment like the matrix's other Medium signs, to be set by what the dry reads show. */
const NEWS_P = 0.2;

/* ---------- the findings ---------- */

/** Every wave finding on the table now. Pure: reads `s`, writes nothing. */
export function waveFindings(c: WaveCtx, history = leadershipByCompany(c.s)): WaveFinding[] {
  return runSync(waveFindingsSteps(c, history));
}
/** waveFindings in steps: it yields between companies, so a caller on the server's one thread can hand it back (lib/radar/steps.ts). */
export function* waveFindingsSteps(c: WaveCtx, history = leadershipByCompany(c.s)): Generator<void, WaveFinding[]> {
  let step = 0;
  const { s, nowMs, hiMs, g, firms } = c;
  const out: WaveFinding[] = [];
  const add = (f: WaveFinding) => {
    if (firms.has(f.companyId) || !g.companies.has(f.companyId) || !Object.keys(f.w.per).length) return;
    out.push(f);
  };
  const pub = (id: string) => T.pubId(id);
  const raisesOf = raisesByCompany(s);

  // 1-6, 10, 12, 16: the company's own careers page.
  for (const companyId of Object.keys(s.careerRoles ?? {})) { if ((++step & STEP_EVERY) === 0) yield;
    const rec = careersOf(s, companyId, nowMs);
    if (!rec || !g.companies.has(companyId)) continue;
    const lead = c.leadsOf(companyId);
    const src = careersSrc(rec);
    const roles = rec.roles.filter((r) => postingFullTime(r.t) && Date.parse(`${dayOf(r)}T00:00:00Z`) <= nowMs);
    const ageOf = (r: CareerRole) => daysAgo(dayOf(r), nowMs);
    const seenMs = (r: CareerRole) => dayEnd(r.s);

    // 1. A leader seat posted.
    for (const r of roles) {
      const fn = named(r.f);
      if (!r.l || !fn || ageOf(r) > POSTING_DAYS || notALeadersSeat(r.t)) continue;
      const know = knowsLead(lead, fn);
      const high = know === "none" || !!r.c?.founder;
      const day = dayWords(dayOf(r));
      add({
        key: `lseat:${pub(companyId)}:${hashOf(r.u)}`, kind: "leader-seat", companyId, fn, title: r.t, atMs: seenMs(r), happened: dayOf(r), until: noon(dayOf(r)) + POSTING_DAYS * DAY,
        w: {
          what: `posted {at} role on ${day}`, alt: `${fn} leader`, short: `Full-time ${fn} leader role posted ${day}`, src, on: noon(dayOf(r)),
          per: { [fn]: W(0.45, [0, 3], r.c?.founder ? "it reports to the CEO, and an interim leader often bridges the search" : "an interim or fractional leader often bridges the search", high), ...(SEAT_BRINGS[fn] ?? {}) },
        },
      });
    }

    // 2. First seats posted: the posting's own words.
    for (const r of roles) {
      const fn = named(r.f);
      if (r.l || !fn || !r.c || ageOf(r) > POSTING_DAYS) continue;
      const led = knowsLead(lead, fn) === "full-time";
      // A team its leader starts hiring for is still news. Only no line calls it their first hire.
      const starts = roleSaysFirst(r, rec.roles, false);
      const cue = starts && !led ? "first" : r.c.founder ? "founder" : starts || (r.c.team !== undefined && !r.c.reportsTo) ? "team" : null;
      if (!cue) continue;
      const day = dayWords(dayOf(r));
      const high = cue !== "team" && !led;
      const what = cue === "first" ? `posted {at} role on ${day}, its first ${fn} hire` : cue === "founder" ? `posted {at} role on ${day}, reporting to the founders` : `posted {at} role on ${day}`;
      const short = cue === "first" ? `First ${fn} hire posted ${day}` : cue === "founder" ? `${fn} role reporting to the founders posted ${day}` : `${fn} role posted ${day}`;
      add({
        key: `fseat:${pub(companyId)}:${hashOf(r.u)}`, kind: "first-seats", companyId, fn, title: r.t, atMs: seenMs(r), happened: dayOf(r), until: noon(dayOf(r)) + POSTING_DAYS * DAY,
        w: { what, alt: fn, short, src, ...(cue === "first" ? { say: { first: 1 as const } } : {}), on: noon(dayOf(r)), per: { [fn]: W(0.4, [0, 4], FIRST_WHY[cue], high), ...(FIRST_BRINGS[fn] ?? {}) } },
      });
    }

    // 3b. A funded sales push: a raise of $1M or more in 90 days, and PUSH_SALES or more sales roles listed now.
    const sales = roles.filter((r) => r.f === "Sales").sort((a, b) => a.s.localeCompare(b.s));
    const raise = (raisesOf.get(companyId) ?? []).filter((x) => (x.sold ?? 0) >= 1_000_000 && daysAgo(raiseDay(x), nowMs) <= CHANGE_DAYS && Date.parse(x.at) <= hiMs).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (raise && sales.length >= PUSH_SALES) {
      const atMs = Math.max(Date.parse(raise.at), seenMs(sales[PUSH_SALES - 1]));
      const amt = aboutAmount(raise.sold ?? 0);
      const fin = knowsLead(lead, "Finance") === "none";
      add({
        key: `push:${pub(companyId)}:${raiseDay(raise)}`, kind: "rapid-hiring", companyId, fn: null, title: null, atMs, happened: new Date(Math.min(atMs, nowMs)).toISOString().slice(0, 10), until: noon(raiseDay(raise)) + CHANGE_DAYS * DAY,
        w: {
          what: `raised ${amt} and lists ${sales.length} sales roles`, alt: "", short: `Raised ${amt} on ${dayWords(raiseDay(raise))} and posting ${sales.length} sales roles`, src: `${src}; SEC filing, ${dayWords(raise.lastFiled)}`, on: atMs,
          per: {
            Finance: W(0.4, [0, 6], "finance help usually follows a raise and a sales push", fin),
            RevOps: W(0.22, [0, 6], "RevOps usually follows a funded sales push"),
            Enablement: W(0.2, [0, 6], "enablement usually follows a funded sales push"),
            People: W(0.15, [0, 6], "recruiting help usually follows a funded sales push"),
          },
        },
      });
    }

    // 3a. Rapid hiring from the careers page: RAPID_UP or more roles new in 30 days, half again what was listed before.
    const recent = rec.roles.filter((r) => daysAgo(r.s, nowMs) <= 30 && noon(r.s) <= nowMs);
    const older = rec.roles.length - recent.length;
    if (recent.length >= RAPID_UP && recent.length >= RAPID_SHARE * older) {
      const last = [...recent].sort((a, b) => a.s.localeCompare(b.s))[RAPID_UP - 1];
      out.push(...rapid(c, companyId, older, rec.roles.length, seenMs(last), last.s, src));
    }

    // 4. First managers: 2 or more manager seats in 60 days, none listed before.
    const mgr = rec.roles.filter((r) => managerTitle(r.t));
    const mgrNew = mgr.filter((r) => ageOf(r) <= FIRST_ROLE_DAYS).sort((a, b) => a.s.localeCompare(b.s));
    if (mgrNew.length >= 2 && mgrNew.length === mgr.length) {
      const second = mgrNew[1];
      const ppl = knowsLead(lead, "People") === "none";
      add({
        key: `mgr:${pub(companyId)}:${second.s}`, kind: "first-managers", companyId, fn: null, title: null, atMs: seenMs(second), happened: dayOf(second), until: noon(dayOf(mgrNew[0])) + FIRST_ROLE_DAYS * DAY,
        w: {
          what: `posted ${mgrNew.length} manager roles since ${dayWords(dayOf(mgrNew[0]))}`, alt: "", short: `${mgrNew.length} manager roles posted since ${dayWords(dayOf(mgrNew[0]))}`, src, say: { n: mgrNew.length }, on: noon(dayOf(second)),
          per: {
            People: W(0.35, [0, 4], "new managers usually need people help", ppl),
            Enablement: W(0.15, [0, 6], "new managers usually need enablement"),
            Operations: W(0.15, [0, 6], "operations help usually follows new managers"),
            "Customer Success": W(0.12, [0, 6], "a customer success lead often follows new managers"),
          },
        },
      });
    }

    // 5. GTM engineer or automation roles: the first one in 45 days, at a company with a sales team.
    const gtm = rec.roles.filter((r) => GTM_AI.test(r.t)).sort((a, b) => a.s.localeCompare(b.s));
    const salesTeam = sales.length > 0 || (s.salesBuild?.[companyId]?.n ?? 0) > 0 || !!lead.ft.Sales || c.hiredFns(companyId).includes("Sales");
    if (gtm.length && salesTeam && ageOf(gtm[0]) <= POSTING_DAYS) {
      const r = gtm[0];
      const day = dayWords(dayOf(r));
      const first = roleSaysFirst(r, rec.roles, knowsLead(lead, "AI GTM") === "full-time", (o) => GTM_AI.test(o.t));
      add({
        key: `gtm:${pub(companyId)}:${hashOf(r.u)}`, kind: "gtm-ai", companyId, fn: "AI GTM", title: r.t, atMs: seenMs(r), happened: dayOf(r), until: noon(dayOf(r)) + POSTING_DAYS * DAY,
        w: {
          what: `posted {at} role on ${day}`, alt: "GTM engineer", short: first ? `First GTM engineer role posted ${day}` : `GTM engineer role posted ${day}`, src, ...(first ? { say: { first: 1 as const } } : {}), on: noon(dayOf(r)),
          per: {
            "AI GTM": W(0.45, [0, 3], "a GTM engineer usually needs an AI GTM lead to shape the work", knowsLead(lead, "AI GTM") !== "full-time"),
            RevOps: W(0.2, [0, 6], "RevOps help often comes with GTM automation"),
            Enablement: W(0.12, [0, 6], "the sales team usually needs enablement on the new tools"),
          },
        },
      });
    }

    // 6. A systems move: postings naming an ERP, a CRM or a data platform. Two of them, or one leader posting, is High.
    for (const sys of SYSTEMS) {
      const xs = roles.filter((r) => sys.re.test(r.t) && ageOf(r) <= POSTING_DAYS).sort((a, b) => a.s.localeCompare(b.s));
      if (!xs.length) continue;
      const strong = xs.length >= 2 || xs.some((r) => r.l);
      if (!strong && !xs.some((r) => MIGRATION_WORD.test(r.t))) continue;
      const r = xs.length >= 2 ? xs[1] : xs[0];
      const day = dayWords(dayOf(r));
      const per: Record<string, WaveFn> = { Technology: W(0.4, [0, 4], "a systems move usually needs a technology lead", strong) };
      if (sys.fam === "erp") (per.Finance = W(0.4, [0, 4], "an ERP move usually needs a finance lead", strong)), (per.Operations = W(0.18, [0, 6], "a systems move often needs operations help"));
      if (sys.fam === "crm") per.RevOps = W(0.4, [0, 4], "a CRM move usually needs RevOps", strong);
      add({
        key: `migr:${pub(companyId)}:${sys.fam}:${r.s}`, kind: "migration", companyId, fn: null, title: xs.length === 1 ? r.t : null, atMs: seenMs(r), happened: dayOf(r), until: noon(dayOf(xs[0])) + POSTING_DAYS * DAY,
        w: {
          what: xs.length >= 2 ? `posted ${xs.length} roles naming ${sys.say} since ${dayWords(dayOf(xs[0]))}` : `posted {at} role on ${day}`, alt: `${sys.say.replace(/^an? /, "")} role`,
          short: xs.length >= 2 ? `${xs.length} postings name ${sys.say}` : `A posting names ${sys.say} (${day})`, src, ...((to) => (to ? { say: { to } } : {}))(movingTo(xs, sys)), on: noon(dayOf(r)), per,
        },
      });
    }

    // 10. The first security or compliance role in 60 days: B2B, $1M or more in revenue, no security leader on the team page.
    const grc = rec.roles.filter((r) => GRC.test(r.t)).sort((a, b) => a.s.localeCompare(b.s));
    if (grc.length && ageOf(grc[0]) <= FIRST_ROLE_DAYS) {
      const r = grc[0];
      const co = g.companies.get(companyId)!;
      const model = T.live(co, s, "businessModel");
      const rev = RN_REVENUE.indexOf(T.live(co, s, "revenue") ?? "");
      const high = /^B2B/.test(model ?? "") && rev >= 2 && knowsLead(lead, "Technology") === "none";
      const day = dayWords(dayOf(r));
      const first = roleSaysFirst(r, rec.roles, knowsLead(lead, "Technology") === "full-time", (o) => GRC.test(o.t));
      add({
        key: `trust:${pub(companyId)}:${hashOf(r.u)}`, kind: "trust", companyId, fn: null, title: r.t, atMs: seenMs(r), happened: dayOf(r), until: noon(dayOf(r)) + FIRST_ROLE_DAYS * DAY,
        w: {
          what: `posted {at} role on ${day}${first ? ", its first security or compliance hire" : ""}`, alt: "security", short: first ? `First security or compliance role posted ${day}` : `Security or compliance role posted ${day}`, src, ...(first ? { say: { first: 1 as const } } : {}), on: noon(dayOf(r)),
          per: { Technology: W(0.45, [0, 4], "compliance work usually needs a security lead", high), Legal: W(0.18, [0, 6], "compliance work usually needs legal review") },
        },
      });
    }

    // 12. The first partnerships role in 60 days, no partnerships leader.
    const part = rec.roles.filter((r) => r.f === "Partnerships").sort((a, b) => a.s.localeCompare(b.s));
    if (part.length && ageOf(part[0]) <= FIRST_ROLE_DAYS) {
      const r = part[0];
      const know = knowsLead(lead, "Partnerships");
      const day = dayWords(dayOf(r));
      const first = roleSaysFirst(r, rec.roles, know === "full-time");
      add({
        key: `partner:${pub(companyId)}:${hashOf(r.u)}`, kind: "partner-program", companyId, fn: "Partnerships", title: r.t, atMs: seenMs(r), happened: dayOf(r), until: noon(dayOf(r)) + FIRST_ROLE_DAYS * DAY,
        w: {
          what: `posted {at} role on ${day}${first ? ", its first partnerships hire" : ""}`, alt: "partnerships", short: first ? `First partnerships role posted ${day}` : `Partnerships role posted ${day}`, src, ...(first ? { say: { first: 1 as const } } : {}), on: noon(dayOf(r)),
          per: { Partnerships: W(0.45, [0, 4], "partner work usually needs a partnerships lead", know === "none" || first), Sales: W(0.15, [0, 6], "a partner program often needs sales help") },
        },
      });
    }

    // 16. A stale senior sales seat: open STALE_DAYS or more, or reposted. A failed search. In every other function with RN_NEED.
    for (const r of roles) {
      const st = staleOf(r, nowMs);
      if (!st) continue;
      const atMs = st.atMs;
      add({
        key: `stale:${pub(companyId)}:${hashOf(r.u)}`, kind: "stale-seat", companyId, fn: "Sales", title: r.t, atMs, happened: r.s, until: Infinity,
        w: {
          what: st.reposted ? `reposted {at} role on ${dayWords(r.p!)}, first listed ${dayWords(r.s)}` : `has listed {at} role since ${dayWords(r.s)}`, alt: "senior sales leader",
          short: st.reposted ? `Senior sales role reposted ${dayWords(r.p!)}, a search that has not closed` : `Senior sales role open ${st.days} days, a search that has not closed`, src, ...(st.reposted ? { say: { again: 1 as const } } : {}), on: atMs, buyer: BUYER_SALES,
          per: { Sales: W(0.22, [0, 3], "an interim sales leader often bridges a long search"), RevOps: W(0.15, [0, 6], "RevOps help often comes with a sales leader search") },
        },
      });
    }
    // One a function: the search that has gone on longest.
    const long = new Map<string, { r: CareerRole; st: NonNullable<ReturnType<typeof staleOf>> }>();
    for (const r of needEnv() ? roles : []) {
      const fn = named(r.f);
      const st = r.l && fn && fn !== "Sales" && !notALeadersSeat(r.t) && !evergreenTitle(r.t) ? searchOf(r, nowMs) : null;
      if (st && !(long.get(fn!)?.r.s! <= r.s)) long.set(fn!, { r, st });
    }
    for (const [fn, { r, st }] of long)
      add({
        key: `stale:${pub(companyId)}:${hashOf(r.u)}`, kind: "stale-seat", companyId, fn, title: r.t, atMs: st.atMs, happened: r.s, until: Infinity,
        w: {
          what: st.reposted ? `reposted {at} role on ${dayWords(r.p!)}, first listed ${dayWords(r.s)}` : `has listed {at} role since ${dayWords(r.s)}`, alt: `${fn} leader`,
          short: st.reposted ? `${fn} leader role reposted ${dayWords(r.p!)}, a search that has not closed` : `${fn} leader role open ${st.days} days, a search that has not closed`, src, ...(st.reposted ? { say: { again: 1 as const } } : {}), on: st.atMs,
          per: { [fn]: W(0.22, [0, 3], "an interim or fractional leader often bridges the search") },
        },
      });
  }

  // 3a. Rapid hiring from the career feeds' counts (State.salesBuild and State.teamBuild): the total across functions.
  const rapidCompanies = new Set(out.filter((x) => x.kind === "rapid-hiring" && x.key.startsWith("rapid:")).map((x) => x.companyId));
  for (const companyId of new Set([...Object.keys(s.salesBuild ?? {}), ...Object.keys(s.teamBuild ?? {})])) { if ((++step & STEP_EVERY) === 0) yield;
    if (rapidCompanies.has(companyId)) continue;
    const hists = [s.salesBuild?.[companyId]?.hist ?? [], ...Object.values(s.teamBuild?.[companyId] ?? {}).map((x) => x.hist ?? [])].filter((h) => h.length);
    if (!hists.length) continue;
    const at = (h: { n: number; at: string }[], ms: number) => h.filter((x) => Date.parse(x.at) <= ms).pop()?.n ?? 0;
    const total = (ms: number) => hists.reduce((a, h) => a + at(h, ms), 0);
    const times = [...new Set(hists.flatMap((h) => h.map((x) => Date.parse(x.at))))].filter((ms) => Number.isFinite(ms) && ms <= hiMs).sort((a, b) => a - b);
    for (const t of times) {
      if (nowMs - t > 30 * DAY) continue;
      const base = total(t - 30 * DAY);
      const n = total(t);
      if (n - base >= RAPID_UP && n - base >= RAPID_SHARE * base) {
        out.push(...rapid(c, companyId, base, n, t, new Date(t).toISOString().slice(0, 10), "From their careers page's counts"));
        break;
      }
    }
  }

  // 7. A new CEO on the team page (fn Executive, lib/table.ts saveLeaders), and the arrival pairs Crystal Ball has no prior for.
  for (const x of s.leaderArrivals ?? []) { if ((++step & STEP_EVERY) === 0) yield;
    const atMs = Date.parse(x.at);
    if (!Number.isFinite(atMs) || atMs > hiMs || nowMs - atMs > LEADER_CHANGE_DAYS * DAY || !g.companies.has(x.companyId)) continue;
    const day = dayWords(x.at);
    const src = `From their team page, read ${day}`;
    if (x.fn === "Executive") {
      const ops = knowsLead(c.leadsOf(x.companyId), "Operations") !== "full-time";
      add({
        key: `lchange:${pub(x.companyId)}:Executive:${x.at.slice(0, 10)}`, kind: "leader-change", companyId: x.companyId, fn: "Executive", title: null, atMs, happened: x.at.slice(0, 10), until: atMs + LEADER_CHANGE_DAYS * DAY,
        w: {
          what: `has a new CEO on its team page (${day})`, alt: "", short: `New CEO on their team page (${day})`, src, on: atMs,
          per: {
            Executive: W(0.4, [0, 4], "a new CEO often brings in senior help", true),
            Operations: W(0.4, [0, 4], "a new CEO often brings in an operations lead", ops),
            Finance: W(0.18, [0, 6], "a new CEO often reviews finance"),
            People: W(0.15, [0, 6], "a new CEO often reshapes the team"),
            "Customer Success": W(0.12, [0, 6], "a new CEO often resets how customers are served"),
            Growth: W(0.12, [0, 6], "a new CEO often resets growth"),
          },
        },
      });
      continue;
    }
    const pairs = ARRIVAL_PAIRS[x.fn];
    if (!pairs) continue;
    add({
      key: `lchange:${pub(x.companyId)}:${x.fn}:${x.at.slice(0, 10)}`, kind: "leader-change", companyId: x.companyId, fn: x.fn, title: null, atMs, happened: x.at.slice(0, 10), until: atMs + LEADER_CHANGE_DAYS * DAY,
      w: { what: `has a new ${x.fn} leader on its team page (${day})`, alt: "", short: `New ${x.fn} leader on their team page (${day})`, src, on: atMs, per: pairs },
    });
  }

  // 8. A second raise in 24 months, or an amended Form D: $5M or more in all, no CFO on the team page.
  for (const companyId of raisesOf.keys()) { if ((++step & STEP_EVERY) === 0) yield;
    const sr = secondRaise(raisesOf, companyId, nowMs, hiMs);
    if (!sr) continue;
    const fin = knowsLead(c.leadsOf(companyId), "Finance") === "none";
    add({
      key: `fund2:${pub(companyId)}:${sr.day}`, kind: "second-raise", companyId, fn: null, title: null, atMs: sr.atMs, happened: sr.day, until: noon(sr.day) + CHANGE_DAYS * DAY,
      w: {
        what: sr.n >= 2 ? `raised again: ${sr.total} across ${sr.n} raises since ${dayWords(sr.first)}` : `added to its raise: ${sr.total} in all (${dayWords(sr.day)})`, say: sr.n >= 2 ? { again: 1 } : {}, alt: "",
        short: sr.n >= 2 ? `A second raise in ${SECOND_RAISE_MONTHS} months, ${sr.total} in all` : `An amended raise, ${sr.total} in all`, src: `From SEC filings, ${dayWords(sr.day)}`, on: sr.atMs,
        per: { Finance: W(0.45, [0, 6], "a second raise usually brings investor reporting", fin) },
      },
    });
  }

  // 9, 10, 12 (states), 11: what the company's own website says (the About text, how it sells).
  for (const [companyId, st] of Object.entries(s.about?.companies ?? {})) { if ((++step & STEP_EVERY) === 0) yield;
    if (!g.companies.has(companyId)) continue;
    const v = s.values[`${companyId}.about`];
    const text = v?.status === "live" ? flat(v.value) : "";
    const readAt = st.at || v?.at || "";
    const readMs = Date.parse(readAt);
    const src = `From their website, read ${dayWords(readAt)}`;
    const lead = c.leadsOf(companyId);
    if (text && Number.isFinite(readMs) && readMs <= hiMs) {
      // 9. Regulated work, in its own words.
      const regime = REGIMES.find((x) => x.re.test(text));
      if (regime) {
        add({
          key: `reg:${pub(companyId)}:${regime.id}`, kind: "regulated", companyId, fn: null, title: null, atMs: readMs, happened: readAt.slice(0, 10), until: Infinity, stateOnly: true,
          w: {
            what: `works under ${regime.say} rules, in its own words`, alt: "", short: `Regulated work (${regime.say}) on their website`, src, on: readMs,
            per: { Legal: W(0.18, [0, 12], "regulated work usually needs legal help"), Finance: W(0.12, [0, 12], "regulated work usually needs finance controls"), Operations: W(0.12, [0, 12], "regulated work usually needs operations help") },
          },
        });
        // With a raise or a jump in size in 90 days: High for Legal when no general counsel is on the team page.
        const r = (raisesOf.get(companyId) ?? []).filter((x) => Date.parse(x.at) <= hiMs && daysAgo(raiseDay(x), nowMs) <= CHANGE_DAYS).sort((a, b) => b.at.localeCompare(a.at))[0];
        const h = (s.headcount?.[companyId] ?? []).filter((x, i, a) => i > 0 && SIZE_BANDS.indexOf(x.band) > SIZE_BANDS.indexOf(a[i - 1].band) && Date.parse(x.at) <= hiMs && nowMs - Date.parse(x.at) <= CHANGE_DAYS * DAY).pop();
        const trig = r ? { at: r.at, day: raiseDay(r), say: `raised ${aboutAmount(r.sold ?? 0)}` } : h ? { at: h.at, day: h.at.slice(0, 10), say: `grew to ${h.band} people` } : null;
        if (trig) {
          const legal = knowsLead(lead, "Legal") === "none";
          add({
            key: `regx:${pub(companyId)}:${trig.day}`, kind: "regulated", companyId, fn: null, title: null, atMs: Date.parse(trig.at), happened: trig.day, until: noon(trig.day) + CHANGE_DAYS * DAY,
            w: {
              what: `works under ${regime.say} rules and ${trig.say} (${dayWords(trig.day)})`, alt: "", short: `Regulated work (${regime.say}) and ${trig.say} on ${dayWords(trig.day)}`, src: r ? `${src}; SEC filing, ${dayWords(r.lastFiled)}` : src, on: Date.parse(trig.at),
              per: { Legal: W(0.45, [0, 4], "regulated work and growth usually need a general counsel", legal), Finance: W(0.15, [0, 6], "regulated work usually needs finance controls"), Operations: W(0.15, [0, 6], "regulated work usually needs operations help") },
            },
          });
        }
      }
      // 10 (a state). A security or compliance claim.
      const claim = CLAIMS.find((x) => x.re.test(text));
      if (claim)
        add({
          key: `claim:${pub(companyId)}:${claim.id}`, kind: "trust", companyId, fn: null, title: null, atMs: readMs, happened: readAt.slice(0, 10), until: Infinity, stateOnly: true,
          w: { what: `names ${claim.say} on its website`, alt: "", short: `${claim.say} on their website`, src, on: readMs, per: { Technology: W(0.15, [0, 12], "compliance work usually needs a security lead"), Legal: W(0.12, [0, 12], "compliance work usually needs legal review") } },
        });
      // 12 (a state). A partner program or a marketplace.
      if (PARTNER_WORDS.test(text) && knowsLead(lead, "Partnerships") !== "full-time")
        add({
          key: `pprog:${pub(companyId)}`, kind: "partner-program", companyId, fn: null, title: null, atMs: readMs, happened: readAt.slice(0, 10), until: Infinity, stateOnly: true,
          w: { what: "names a partner program on its website", alt: "", short: "A partner program on their website", src, on: readMs, per: { Partnerships: W(0.18, [0, 12], "a partner program usually needs a partnerships lead"), Sales: W(0.1, [0, 12], "a partner program often needs sales help") } },
        });
    }
    // 11. Changed to product-led in 90 days (AboutStatus.motionWas), with a growth or lifecycle role posted: High for Growth.
    const mv = st.motionWas;
    if (mv && /^PLG/.test(mv.to) && !/^PLG/.test(mv.from) && Date.parse(mv.at) <= hiMs && nowMs - Date.parse(mv.at) <= CHANGE_DAYS * DAY) {
      const rec = careersOf(s, companyId, nowMs);
      const role = rec?.roles.find((r) => r.f === "Growth" || /\b(?:lifecycle|growth)\b/i.test(r.t));
      const growth = !!role && knowsLead(lead, "Growth") !== "full-time";
      const day = dayWords(mv.at);
      add({
        key: `plg:${pub(companyId)}:${mv.at.slice(0, 10)}`, kind: "plg", companyId, fn: null, title: null, atMs: Date.parse(mv.at), happened: mv.at.slice(0, 10), until: Date.parse(mv.at) + CHANGE_DAYS * DAY,
        w: {
          what: `moved to product-led sales on its website (${day})`, alt: "", short: `Changed to product-led on ${day} (was ${mv.from})${role ? ", a growth role posted" : ""}`, src: `From their website, read ${day}`, on: Date.parse(mv.at),
          per: {
            Growth: W(role ? 0.45 : 0.2, [0, 4], "a product-led change usually needs a growth lead", growth),
            "Product Marketing": W(0.18, [0, 6], "a product-led change usually needs product marketing"),
            RevOps: W(0.15, [0, 6], "a product-led change usually needs RevOps for self-serve data"),
          },
        },
      });
    }
  }

  // 13. Someone in the member's own connections file took a leader's title at a company on Merlin. Theirs alone.
  const paths = (s as State & { paths?: Record<string, { linkedin?: { moved?: MovedRow[] } }> }).paths ?? {};
  let byName: Map<string, string> | null = null;
  /** A company by the name a connections file gives (one company of that name only). */
  const companyByName = (name: string) => {
    if (!byName) {
      byName = new Map();
      for (const [id, co] of g.companies) {
        const k = coKey(co.name);
        if (k) byName.set(k, byName.has(k) ? "" : id);
      }
    }
    return byName.get(coKey(name)) || null;
  };
  for (const [memberId, p] of Object.entries(paths)) { if ((++step & STEP_EVERY) === 0) yield;
    for (const m of p.linkedin?.moved ?? []) {
      const atMs = Date.parse(m.at);
      if (!Number.isFinite(atMs) || atMs > hiMs || nowMs - atMs > MOVED_DAYS * DAY || !decisionTitle(m.p)) continue;
      const companyId = companyByName(m.c);
      if (!companyId) continue;
      const day = dayWords(m.at);
      add({
        key: `cmove:${pub(companyId)}:${m.k}`, kind: "connection-moved", companyId, fn: null, title: m.p, atMs, happened: m.at.slice(0, 10), until: atMs + MOVED_DAYS * DAY, onlyFor: memberId,
        w: { what: "hired someone you know as {t}", alt: "a leader", short: `Someone you know started there as a leader (${day})`, src: `From your own connections file, ${day}`, on: atMs, per: { "*": W(0.45, [0, 3], "a warm way in: you know them", true, true) } },
      });
    }
  }

  // 14. A member reported a need they heard (State.needReports): Medium; High once a second member says so or a posting matches.
  for (const [companyId, byFn] of Object.entries(s.needReports ?? {})) { if ((++step & STEP_EVERY) === 0) yield;
    if (!g.companies.has(companyId)) continue;
    const rec = careersOf(s, companyId, nowMs);
    for (const [fn, xs] of Object.entries(byFn)) {
      const live = xs.filter((x) => Date.parse(x.at) <= hiMs && nowMs - Date.parse(x.at) <= NEED_DAYS * DAY).sort((a, b) => a.at.localeCompare(b.at));
      if (!live.length || !named(fn)) continue;
      const by = [...new Set(live.map((x) => x.by))];
      const posting = !!rec?.roles.some((r) => r.f === fn && daysAgo(dayOf(r), nowMs) <= POSTING_DAYS);
      const high = by.length >= 2 || posting;
      const first = live[0];
      const last = live[live.length - 1];
      const day = dayWords(last.at);
      const heard = by.length >= 2 ? `${by.length} members heard` : "a member heard";
      add({
        key: `need:${pub(companyId)}:${fn}:${first.at.slice(0, 10)}`, kind: "member-need", companyId, fn, title: null, atMs: Date.parse(first.at), happened: first.at.slice(0, 10), until: Date.parse(last.at) + NEED_DAYS * DAY, notFor: by,
        w: {
          what: `needs ${an(fn)} ${fn} leader, ${heard}`, alt: "", short: `${heard.charAt(0).toUpperCase()}${heard.slice(1)} of ${an(fn)} ${fn} need (${day})${posting ? ", and a posting matches" : ""}`,
          src: `From ${by.length >= 2 ? `${by.length} members` : "a member"}, ${day}`, on: Date.parse(first.at), per: { [fn]: W(high ? 0.45 : 0.2, [0, 2], "a member heard it directly", high, true) },
        },
      });
    }
  }

  // 15. The VP RevOps seat, from the parts above together (revopsSeatNeed).
  for (const co of g.companies.values()) { if ((++step & STEP_EVERY) === 0) yield;
    if (firms.has(co.id)) continue;
    const r = revopsSeatNeed(c, co.id, raisesOf, history);
    if (!r.band) continue;
    add({
      key: `seatneed:${pub(co.id)}:RevOps:${r.paths.join("+")}:${r.day}`, kind: "seat-need", companyId: co.id, fn: "RevOps", title: null, atMs: r.atMs, happened: r.day, until: r.atMs + 60 * DAY,
      w: {
        what: r.what, say: seatSaid(r.what), alt: "", short: r.short, src: r.src, on: r.atMs, buyer: r.buyer,
        per: { RevOps: W(r.band === "High" ? 0.5 : 0.2, [0, 4], r.fullTime ? "a full-time RevOps leader search, where an interim leader can bridge" : "the parts together point to a VP RevOps seat", r.band === "High", true) },
      },
    });
  }
  // 17. The fractional sales leader seat, from the parts above together (salesSeatNeed).
  for (const co of g.companies.values()) { if ((++step & STEP_EVERY) === 0) yield;
    if (firms.has(co.id)) continue;
    const r = salesSeatNeed(c, co.id, raisesOf, sellerCount, history);
    if (!r.band) continue;
    const p = r.band === "High" ? (r.stack ? 0.6 : 0.5) : 0.2;
    add({
      key: `seatneed:${pub(co.id)}:Sales:${r.paths.join("+")}:${r.day}`, kind: "seat-need", companyId: co.id, fn: "Sales", title: null, atMs: r.atMs, happened: r.day, until: r.atMs + 60 * DAY,
      w: { what: r.what, say: seatSaid(r.what), alt: "", short: r.short, src: r.src, on: r.atMs, buyer: r.buyer, per: { Sales: W(p, [0, 4], r.stack ? "two signs together point to a sales leader seat" : "the parts together point to a sales leader seat", r.band === "High", true) } },
    });
  }

  // 18. Sales hiring fast, from the headcount read: 3 or more people started in sales in 90 days (an estimate, Medium at most).
  for (const [companyId, h] of Object.entries(s.deptHeadcount ?? {})) { if ((++step & STEP_EVERY) === 0) yield;
    const n = h.recentHiresByDept?.sales ?? 0;
    const atMs = Date.parse(h.readAt);
    if (n < 3 || !Number.isFinite(atMs) || atMs > hiMs || nowMs - atMs > 30 * DAY) continue;
    const say = DEPT_SAY(h.readAt);
    add({
      key: `rapidsales:${pub(companyId)}:${h.readAt.slice(0, 7)}`, kind: "rapid-hiring", companyId, fn: "Sales", title: null, atMs, happened: h.readAt.slice(0, 10), until: atMs + 30 * DAY,
      w: {
        what: `added about ${n} people in sales in 90 days`, alt: "", short: `About ${n} sales hires in 90 days${typeof h.dept.sales === "number" ? `, ${sellersWords(h.dept.sales).toLowerCase()}` : ""}`, src: `From ${say}`, on: atMs,
        per: { Sales: W(0.2, [0, 4], "a sales team growing fast usually needs a sales leader"), RevOps: W(0.15, [0, 4], "a growing sales team usually needs RevOps"), Enablement: W(0.15, [0, 4], "new sellers usually need onboarding") },
      },
    });
  }
  // 19. The fractional marketing seat (marketingSeatNeed), for Marketing and each sub-need's function.
  for (const co of g.companies.values()) { if ((++step & STEP_EVERY) === 0) yield;
    if (firms.has(co.id)) continue;
    const r = marketingSeatNeed(c, co.id, sellerCount, history);
    if (!r.band) continue;
    const p = (r.band === "High" ? 0.5 : 0.2) + (r.sequence ? 0.05 : 0);
    const why = r.sequence ? "a new sales leader usually brings a marketing need 2 to 6 months later" : "the parts together point to a marketing seat";
    const per: Record<string, WaveFn> = { Marketing: W(p, [0, 4], why, r.band === "High", true) };
    for (const t of r.tags) per[TAG_FN[t]] ??= W(p * 0.8, [0, 4], `${t === "brand-pmm" ? "brand and product marketing" : t === "demand-gen" ? "demand generation" : t === "marketing-ops" ? "marketing ops" : t === "abm" ? "account-based marketing" : "marketing leadership"} is the need`, r.band === "High", true);
    add({
      key: `seatneed:${pub(co.id)}:Marketing:${r.paths.join("+")}:${r.day}`, kind: "seat-need", companyId: co.id, fn: "Marketing", title: null, atMs: r.atMs, happened: r.day, until: r.atMs + 60 * DAY,
      w: { what: r.what, say: seatSaid(r.what), alt: "", short: r.short, src: r.src, on: r.atMs, buyer: r.buyer, per },
    });
  }

  // 20. The network boost: someone the member knows became a CRO, VP Sales, COO or VP Operations at a company with no
  // marketing leader listed. Strong for that member alone, for Marketing (the strongest finding in the cases).
  for (const [memberId, p] of Object.entries(paths)) { if ((++step & STEP_EVERY) === 0) yield;
    for (const m of p.linkedin?.moved ?? []) {
      const atMs = Date.parse(m.at);
      if (!Number.isFinite(atMs) || atMs > hiMs || nowMs - atMs > M_SEQ_TO * DAY || !REVENUE_EXEC.test(m.p)) continue;
      const companyId = companyByName(m.c);
      if (!companyId) continue;
      const lead = c.leadsOf(companyId);
      const mkt = s.leaders?.[companyId]?.functions?.Marketing;
      if (!lead.teamAt || s.leaders?.[companyId]?.quiet?.includes("Marketing") || (mkt && MKT_LEADER_LEVELS.includes(mkt.level)) || lead.ft.Marketing) continue;
      const day = dayWords(m.at);
      add({
        key: `alumni:${pub(companyId)}:${m.k}`, kind: "seat-need", companyId, fn: "Marketing", title: m.p, atMs, happened: m.at.slice(0, 10), until: atMs + M_SEQ_TO * DAY, onlyFor: memberId,
        w: {
          what: "hired someone you know as {t}, and lists no marketing leader", alt: "a revenue leader", short: `Someone you know became their revenue leader (${day}), no marketing leader listed`,
          src: `From your own connections file, ${day}; their team page, read ${dayWords(lead.teamAt)}`, on: atMs, buyer: M_BUYER["M-B"],
          per: { Marketing: W(0.6, [0, 6], "a new revenue leader you know usually brings a marketing need", true, true) },
        },
      });
    }
  }

  // 21. What the company's own news page says happened (lib/news, RN_NEWS=1), for the functions with a second sign there. Never High.
  if (newsOn())
    for (const [companyId, rec] of Object.entries(s.news ?? {})) { if ((++step & STEP_EVERY) === 0) yield;
      if (!rec.ev?.length || !g.companies.has(companyId)) continue;
      const lead = c.leadsOf(companyId);
      const roles = careersOf(s, companyId, nowMs)?.roles ?? [];
      for (const e of rec.ev) {
        // Job cuts are for the picks' rules alone (lib/picks/facts.ts): no member is told of them.
        if (e.k === "cut" || Date.parse(e.read) > hiMs) continue;
        const work = newsWork(e, { all: rec.ev, roles, nobody: (fn) => knowsLead(lead, fn) === "none", nowMs });
        if (!work.length) continue;
        const said = newsSaid(e, dayWords(e.on), e.ends?.length === 10 ? dayWords(e.ends) : monthOnly(e.ends ?? ""));
        add({
          key: `news:${pub(companyId)}:${e.k}:${e.about}${e.signed ? ":signed" : ""}`, kind: "news", companyId, fn: null, title: null, atMs: Date.parse(e.read), happened: e.on, until: noon(e.on) + NEWS_DAYS[e.k] * DAY,
          w: {
            what: said, say: newsFacts(e), alt: "", short: said[0].toUpperCase() + said.slice(1), src: `From their news page, read ${dayWords(e.read)}`, on: noon(e.on),
            per: Object.fromEntries(work.map((x) => [x.fn, W(NEWS_P, NEWS_MONTHS[e.k], x.why)])),
            news: { k: e.k, help: Object.fromEntries(work.map((x) => [x.fn, { led: x.led.join(" "), open: x.open.join(" ") }])) },
          },
        });
      }
    }
  return out;
}

/** A revenue or operations executive's title: CRO, VP Sales, COO, VP Operations. */
const REVENUE_EXEC = /\b(?:cro|chief revenue officer|vp,? (?:of )?sales|vice president,? (?:of )?sales|coo|chief operating officer|vp,? (?:of )?operations|vice president,? (?:of )?operations)\b/i;

/** A senior sales posting still listed STALE_DAYS after Merlin first saw it, or reposted (its posted day REPOST_DAYS after first seen). */
function staleOf(r: CareerRole, nowMs: number): { atMs: number; days: number; reposted: boolean } | null {
  // "Head of Sales Enablement" and "VP Sales Operations" lead other functions.
  return SENIOR_SALES.test(r.t) && (!r.f || r.f === "Sales") && postingFullTime(r.t) ? searchOf(r, nowMs) : null;
}
/** The same of any leader posting. */
export function searchOf(r: CareerRole, nowMs: number): { atMs: number; days: number; reposted: boolean } | null {
  const first = noon(r.s);
  if (!Number.isFinite(first) || first > nowMs) return null;
  const reposted = !!r.p && noon(r.p) - first >= REPOST_DAYS * DAY && noon(r.p) <= nowMs;
  const days = Math.floor((nowMs - first) / DAY);
  if (!reposted && days < STALE_DAYS) return null;
  return { atMs: reposted ? dayEnd(r.p!) : first + STALE_DAYS * DAY, days, reposted };
}

/** Each company's raises (State.funding). */
export function raisesByCompany(s: State) {
  const raises = raisesInState(s.funding);
  const out = new Map<string, typeof raises>();
  for (const r of raises) out.set(r.companyId, [...(out.get(r.companyId) ?? []), r]);
  return out;
}

/** A second raise in 24 months, or an amended one, $5M or more in all, the latest in the last 90 days. */
export function secondRaise(raisesOf: ReturnType<typeof raisesByCompany>, companyId: string, nowMs: number, hiMs: number) {
  const inWin = (raisesOf.get(companyId) ?? []).filter((r) => Date.parse(r.at) <= hiMs && daysAgo(raiseDay(r), nowMs) <= SECOND_RAISE_MONTHS * 30.44).sort((a, b) => raiseDay(a).localeCompare(raiseDay(b)));
  const amended = inWin.some((r) => r.accessions.length > 1 || (!!r.lastFiled && r.lastFiled !== r.filed));
  const sum = inWin.reduce((a, r) => a + (r.sold ?? 0), 0);
  if ((inWin.length < 2 && !amended) || sum < SECOND_RAISE_USD) return null;
  const last = inWin[inWin.length - 1];
  const day = last.lastFiled || raiseDay(last);
  if (daysAgo(day, nowMs) > CHANGE_DAYS) return null;
  return { n: inWin.length, total: aboutAmount(sum), first: raiseDay(inWin[0]), day, atMs: Math.min(Date.parse(last.at), hiMs) };
}

/** Rapid hiring's finding: People High when no People leader is on the team page; Operations, Finance and Enablement Medium. */
function rapid(c: WaveCtx, companyId: string, from: number, to: number, atMs: number, day: string, src: string): WaveFinding[] {
  if (c.firms.has(companyId) || !c.g.companies.has(companyId)) return [];
  const ppl = knowsLead(c.leadsOf(companyId), "People") === "none";
  return [
    {
      key: `rapid:${T.pubId(companyId)}:${day}`, kind: "rapid-hiring", companyId, fn: null, title: null, atMs, happened: day, until: noon(day) + 30 * DAY,
      w: {
        what: `lists ${to} open roles, up from ${from} in 30 days`, say: { more: 1 }, alt: "", short: `Open roles up from ${from} to ${to} in 30 days`, src, on: atMs,
        per: {
          People: W(0.4, [0, 4], "recruiting and people help usually follows fast hiring", ppl),
          Operations: W(0.18, [0, 6], "operations help usually follows fast hiring"),
          Finance: W(0.15, [0, 6], "finance help usually follows fast hiring"),
          Enablement: W(0.15, [0, 6], "enablement usually follows fast hiring"),
        },
      },
    },
  ];
}

/* ---------- the VP RevOps seat: a composite ---------- */

/** GTM roles a RevOps leader supports: account executives, SDRs and BDRs, CSMs, sales managers. */
export const GTM_ROLE = /\b(?:account executive|ae|sdr|bdr|sales development|business development rep(?:resentative)?|customer success manager|csm|sales manager|account manager)\b/i;
/** An account executive posting (a product-led company's first sellers). */
export const AE_ROLE = /\b(?:account executive|ae|founding ae)\b/i;
/** What several signs together say of the leader: no longer listed, or none listed. Read from this file's own lines, never from a page. */
const seatSaid = (what: string): SigFacts => (/no longer lists its/i.test(what) ? { gone: 1 } : /\bno (?:sales|marketing|RevOps) leader listed|\bno (?:VP|Head of) Sales listed/i.test(what) ? { none: 1 } : {});
/** A junior ops posting: sales ops, a CRM admin, a deal desk. */
export const JUNIOR_OPS = /\b(?:sales ops|sales operations|revenue operations|revops|gtm ops|crm admin(?:istrator)?|salesforce admin(?:istrator)?|hubspot admin(?:istrator)?|deal desk)\b/i;
/** An admin or analyst posting in ops. */
export const OPS_ADMIN = /\b(?:admin(?:istrator)?|analyst)\b/i;
/** A RevOps, sales ops or GTM ops leader by title. */
export const OPS_LEADER = /\b(?:revops|revenue operations|sales operations|sales ops|gtm operations|gtm ops|go[- ]to[- ]market operations)\b/i;
/** Tools a RevOps seat owns: a CRM, CPQ or billing. */
export const REVOPS_TOOLS = /\b(?:salesforce|hubspot|crm|cpq|billing|zuora|chargebee|maxio)\b/i;
export const REVOPS_NEW_LEADER_DAYS = 120;
export const REVOPS_RAISE_DAYS = 183;
export const REVOPS_GTM_ROLES = 4;
/** P1: a new CEO or CFO in this many days. P2: a PE deal in this many. P3: sales leader changes in this many. */
export const PE_TOP_CHANGE_DAYS = 365;
export const PE_DEAL_DAYS = 183;
export const SALES_CHURN_DAYS = 730;
/** Revenue leaders this many years in place beside a new CEO or CFO: the tenure mismatch that boosts P1. */
export const LONG_TENURE_YEARS = 5;
/** A PE hold this many years old: exit prep. */
export const HOLD_YEARS = 4;

export type SeatPath =
  | "raise-gtm" | "new-sales-leader" | "junior-ops" | "plg-first-aes" | "pe-new-top" | "pe-deal" | "pe-sales-churn"
  | "first-managers" | "revops-departure" | "partner-program" | "pe-add" | "second-raise" | "tools" | "stale-seat" | "hold-age";
const PE_PATHS: readonly SeatPath[] = ["pe-new-top", "pe-deal", "pe-sales-churn", "pe-add", "hold-age"];

export interface SeatNeed {
  band: "High" | "Medium" | null;
  /** The High paths met (else the Medium parts). */
  paths: SeatPath[];
  /** Why there is no opening (ops-leader, under-20), or why it is held at Medium (low-confidence, full-time-open). */
  suppressed: string[];
  /** A full-time RevOps leader role is open: a buying signal, labeled full-time. */
  fullTime?: true;
  /** P1's booster: revenue leaders in place LONG_TENURE_YEARS or more beside a new CEO or CFO. */
  boosted?: true;
  /** The parts in words, without the company: "raised in Oct and posted 6 sales roles. No RevOps leader is listed." */
  what: string;
  short: string;
  src: string;
  /** Who usually buys, by role only: BUYER_PE on a PE-driven path, else BUYER_SALES. */
  buyer: string;
  atMs: number;
  day: string;
}

/**
 * The need for a VP RevOps seat at a company, from the parts Merlin keeps (owner spec, Dec 18, 2026).
 * High, any one of:
 *   raise-gtm         a raise in the last 6 months, 4 or more open GTM roles (AE, SDR, CSM, sales manager), no RevOps or
 *                     sales ops leader listed
 *   new-sales-leader  a new CRO or VP Sales in 120 days, with a CRM or CPQ migration, or an ops admin or analyst posting
 *   junior-ops        a junior sales ops, CRM admin or deal desk posting, no ops leader listed
 *   plg-first-aes     a product-led company posting its first account executives
 *   pe-new-top        P1: a new CEO or CFO in 12 months at a PE-backed company (two such changes on their own), no RevOps
 *                     leader listed; revenue leaders 5 or more years in place boost it
 *   pe-deal           P2: a PE platform acquisition, add-on or merger in 6 months (State.pe), with an open or failed sales
 *                     leader search, or two companies or brands brought together. Any industry.
 *   pe-sales-churn    P3: 2 or more CRO or VP Sales changes in 24 months at a PE-backed company, no RevOps leader listed
 * Medium, any one of: first sales managers, a RevOps leader gone from the team page, a partner program, newly PE-backed, a
 * second raise, a CRM, CPQ or billing tool named in postings, a stale senior sales seat (open 60 days or reposted), a PE
 * hold of 4 years or more (exit prep).
 * Suppressed: a VP, Head or Director of RevOps, Sales Ops or GTM Ops listed, or under 20 people: no opening. A full-time
 * RevOps leader role open: kept, labeled full-time, at most Medium. "No leader" resting on a single low-confidence read of
 * the leaders (no team page read, or one read never confirmed by a second): held at Medium.
 * PE ownership, a deal and a hold's start come only from what is on file (the ownership fact, State.pe): absent, those
 * paths never fire. Pure.
 */
export function revopsSeatNeed(c: WaveCtx, companyId: string, raisesOf = raisesByCompany(c.s), history?: Leadership): SeatNeed {
  const { s, nowMs, hiMs, g } = c;
  // A posting is known by its day: it counts from the end of that day, never past the pass's moment.
  const dayBy = (d: string) => Math.min(dayEnd(d), nowMs);
  const none: SeatNeed = { band: null, paths: [], suppressed: [], what: "", short: "", src: "", buyer: BUYER_SALES, atMs: nowMs, day: new Date(nowMs).toISOString().slice(0, 10) };
  const co = g.companies.get(companyId);
  if (!co) return none;
  const lead = c.leadsOf(companyId);
  const rec = careersOf(s, companyId, nowMs);
  const roles = (rec?.roles ?? []).filter((r) => noon(dayOf(r)) <= nowMs + DAY && postingFullTime(r.t));
  const fresh = (r: CareerRole, days: number) => daysAgo(dayOf(r), nowMs) <= days;
  const lr = s.leaders?.[companyId];

  // Suppressors first: an ops leader listed, or under 20 people. No opening.
  const opsLeader = Object.entries(lr?.functions ?? {}).some(([fn, l]) => (fn === "RevOps" || OPS_LEADER.test(l.title ?? "")) && ["C-level", "VP", "Head", "Director"].includes(l.level)) || !!lead.ft.RevOps;
  const under20 = T.live(co, s, "employees") === "1–10";
  const suppressed: string[] = [];
  if (opsLeader) suppressed.push("ops-leader");
  if (under20) suppressed.push("under-20");
  if (suppressed.length) return { ...none, suppressed };
  const ftOpen = roles.find((r) => r.l && (r.f === "RevOps" || OPS_LEADER.test(r.t)) && fresh(r, POSTING_DAYS));
  // "No ops leader listed" rests on a team page read and confirmed by a second read (the reading first seen before the latest read).
  const teamAt = lr?.quiet?.includes("RevOps") ? null : lead.teamAt;
  const confirmed = !!teamAt && !!lr?.hashAt && lr.hashAt < teamAt && lr.ok !== false;
  const noLeader = teamAt ? "No RevOps leader is listed." : "No RevOps leader on file.";

  const parts: { path: SeatPath; high: boolean; say: string; short: string; ms: number; src: string }[] = [];
  const careers = rec ? careersSrc(rec).replace(/^From /, "") : "";
  const team = teamAt ? `their team page, read ${dayWords(teamAt)}` : "";
  const arrivals = arrivalsAt(s, companyId, history).filter((x) => Date.parse(x.at) <= hiMs);
  const own = s.values[`${companyId}.ownership`];
  const pe = s.pe?.[companyId];
  const peBacked = (own?.status === "live" && own.value === "PE-backed") || !!pe?.since || !!pe?.deals?.length;
  const salesSearch = roles.find((r) => r.f === "Sales" && r.l && (SENIOR_SALES.test(r.t) || leaderTitle(r.t)));
  const stale = roles.map((r) => ({ r, st: staleOf(r, nowMs) })).find((x) => x.st);

  // High: a raise in 6 months, 4 or more GTM roles, no RevOps or sales ops leader listed.
  const raise = (raisesOf.get(companyId) ?? []).filter((x) => Date.parse(x.at) <= hiMs && daysAgo(raiseDay(x), nowMs) <= REVOPS_RAISE_DAYS && (x.sold ?? 0) >= 1_000_000).sort((a, b) => b.at.localeCompare(a.at))[0];
  const gtm = roles.filter((r) => GTM_ROLE.test(r.t) && !r.l && fresh(r, 60));
  if (raise && gtm.length >= REVOPS_GTM_ROLES) {
    const latest = gtm.map((r) => dayBy(r.s)).sort((a, b) => a - b)[REVOPS_GTM_ROLES - 1];
    parts.push({ path: "raise-gtm", high: true, say: `raised in ${monthOnly(raiseDay(raise))} and posted ${gtm.length} sales roles`, short: `Raised in ${monthOnly(raiseDay(raise))}, ${gtm.length} sales roles posted`, ms: Math.max(Date.parse(raise.at), latest), src: `SEC filing, ${dayWords(raise.lastFiled)}` });
  }
  // High: a new CRO or VP Sales in 120 days, with a CRM or CPQ migration or an ops admin or analyst posting.
  const newSales = arrivals.filter((x) => x.fn === "Sales" && (x.level === "C-level" || x.level === "VP") && nowMs - Date.parse(x.at) <= REVOPS_NEW_LEADER_DAYS * DAY).pop();
  if (newSales) {
    const crm = roles.find((r) => /\b(?:salesforce|hubspot|crm|cpq)\b/i.test(r.t) && (MIGRATION_WORD.test(r.t) || !!r.l) && fresh(r, POSTING_DAYS));
    const admin = roles.find((r) => (r.f === "RevOps" || JUNIOR_OPS.test(r.t)) && OPS_ADMIN.test(r.t) && fresh(r, POSTING_DAYS));
    const with_ = crm ? "posted a CRM move" : admin ? "posted an ops admin or analyst role" : null;
    if (with_) {
      const lvl = newSales.level === "C-level" ? "CRO" : "VP Sales";
      const r = (crm ?? admin)!;
      parts.push({ path: "new-sales-leader", high: true, say: `has a new ${lvl} (${dayWords(newSales.at)}) and ${with_}`, short: `New ${lvl} on ${dayWords(newSales.at)}, ${with_.replace(/^posted /, "")} posted`, ms: Math.max(Date.parse(newSales.at), dayBy(r.s)), src: `their team page, read ${dayWords(newSales.at)}` });
    }
  }
  // High: a junior sales ops, CRM admin or deal desk posting, no ops leader listed.
  const junior = roles.find((r) => !r.l && JUNIOR_OPS.test(r.t) && fresh(r, POSTING_DAYS));
  if (junior) parts.push({ path: "junior-ops", high: true, say: `posted a junior ops role on ${dayWords(dayOf(junior))}`, short: `Junior ops role posted ${dayWords(dayOf(junior))}`, ms: dayBy(junior.s), src: "" });
  // High: a product-led company posting its first account executives.
  const motion = T.live(co, s, "motion") ?? "";
  const aes = roles.filter((r) => AE_ROLE.test(r.t) && !r.l);
  const sb = s.salesBuild?.[companyId];
  const firstAes = aes.length > 0 && aes.every((r) => fresh(r, POSTING_DAYS)) && (!sb || (sb.rises ?? []).some((x) => x.from === 0 && nowMs - Date.parse(x.at) <= CHANGE_DAYS * DAY));
  if (/^PLG/.test(motion) && firstAes) {
    const first = [...aes].sort((a, b) => a.s.localeCompare(b.s))[0];
    parts.push({ path: "plg-first-aes", high: true, say: `sells product-led and posted account executive roles (${dayWords(dayOf(first))})`, short: `Product-led, account executives posted ${dayWords(dayOf(first))}`, ms: dayBy(first.s), src: "" });
  }
  // P1. New top leadership at a PE-owned company: a new CEO or CFO in 12 months (two such changes on their own).
  const top = arrivals.filter((x) => (x.fn === "Executive" || (x.fn === "Finance" && x.level === "C-level")) && nowMs - Date.parse(x.at) <= PE_TOP_CHANGE_DAYS * DAY);
  let boosted = false;
  if ((top.length >= 1 && peBacked) || top.length >= 2) {
    const yearNow = new Date(nowMs).getUTCFullYear();
    const longIn = Object.entries(lr?.functions ?? {}).filter(([fn, l]) => (fn === "Sales" || fn === "Marketing") && l.kind === "full-time" && /^\d{4}/.test(l.since ?? "") && yearNow - Number(l.since!.slice(0, 4)) >= LONG_TENURE_YEARS);
    boosted = longIn.length > 0;
    const who = [...new Set(top.map((x) => (x.fn === "Executive" ? "CEO" : "CFO")))].join(" and ");
    const last = top[top.length - 1];
    const since = longIn.map(([, l]) => l.since!.slice(0, 4)).sort()[0];
    parts.push({
      path: "pe-new-top", high: true,
      say: `${peBacked ? "is PE-backed and " : ""}has a new ${who} (${dayWords(last.at)})${boosted ? `, while its revenue leaders have been in place since ${since}` : ""}`,
      short: `${peBacked ? "PE-backed, " : ""}new ${who} on ${dayWords(last.at)}${boosted ? `, revenue leaders in place since ${since}` : ""}`, ms: Date.parse(last.at), src: `their team page, read ${dayWords(last.at)}`,
    });
  }
  // P2. A PE platform acquisition, add-on or merger in 6 months, with an open or failed sales leader search, or two companies or brands brought together.
  const deal = (pe?.deals ?? []).filter((d) => noon(d.on) <= nowMs && daysAgo(d.on, nowMs) <= PE_DEAL_DAYS).sort((a, b) => a.on.localeCompare(b.on)).pop();
  if (deal) {
    const merged = deal.kind === "add-on" || deal.kind === "merger" || (deal.brands ?? 0) >= 2;
    const search = stale?.r ?? salesSearch;
    if (search || merged) {
      const dealWords = deal.kind === "platform" ? "was acquired by a private equity firm" : deal.kind === "add-on" ? "made a PE add-on acquisition" : "merged with another company";
      const and = merged ? "now runs two companies' systems" : stale ? "its sales leader search has not closed" : "has a sales leader search open";
      parts.push({ path: "pe-deal", high: true, say: `${dealWords} (${dayWords(deal.on)}) and ${and}`, short: `PE deal on ${dayWords(deal.on)}, ${merged ? "two companies' systems to bring together" : "a sales leader search open"}`, ms: Math.max(noon(deal.on), search ? dayBy(search.s) : 0), src: deal.src === "portfolio" ? "the investor's portfolio page" : "their newsroom" });
    }
  }
  // P3. Revenue leader churn: 2 or more CRO or VP Sales changes in 24 months at a PE-owned company.
  const churn = arrivals.filter((x) => x.fn === "Sales" && (x.level === "C-level" || x.level === "VP") && nowMs - Date.parse(x.at) <= SALES_CHURN_DAYS * DAY);
  if (peBacked && churn.length >= 2) {
    const last = churn[churn.length - 1];
    parts.push({ path: "pe-sales-churn", high: true, say: `is PE-backed and has changed its sales leader ${churn.length} times since ${monthOnly(churn[0].at)} ${churn[0].at.slice(0, 4)}`, short: `PE-backed, ${churn.length} sales leader changes in 2 years`, ms: Date.parse(last.at), src: `their team page, read ${dayWords(last.at)}` });
  }

  // Medium parts.
  const salesMgr = roles.filter((r) => /\bsales manager\b/i.test(r.t) && managerTitle(r.t));
  if (salesMgr.length && salesMgr.every((r) => fresh(r, FIRST_ROLE_DAYS))) parts.push({ path: "first-managers", high: false, say: "posted a sales manager role", short: "Sales manager role posted", ms: dayBy(salesMgr[0].s), src: "" });
  const gone = departuresAt(s, companyId, history).filter((x) => x.fn === "RevOps" && !x.late && Date.parse(x.at) <= hiMs && nowMs - Date.parse(x.at) <= CHANGE_DAYS * DAY).pop();
  if (gone) parts.push({ path: "revops-departure", high: false, say: `no longer lists its RevOps leader (${dayWords(gone.at)})`, short: `RevOps leader gone from their team page (${dayWords(gone.at)})`, ms: Date.parse(gone.at), src: `their team page, read ${dayWords(gone.at)}` });
  const partner = roles.find((r) => r.f === "Partnerships" && fresh(r, FIRST_ROLE_DAYS));
  const about = s.values[`${companyId}.about`];
  if (partner || (about?.status === "live" && PARTNER_WORDS.test(about.value)))
    parts.push({ path: "partner-program", high: false, say: "is starting a partner program", short: "A partner program starting", ms: partner ? dayBy(partner.s) : Math.min(Date.parse(about!.at) || nowMs, hiMs), src: "" });
  if (own?.status === "live" && own.value === "PE-backed" && Date.parse(own.at) <= hiMs && nowMs - Date.parse(own.at) <= CHANGE_DAYS * DAY)
    parts.push({ path: "pe-add", high: false, say: `became PE-backed (${dayWords(own.at)})`, short: `Newly PE-backed (${dayWords(own.at)})`, ms: Date.parse(own.at), src: "" });
  const sr = secondRaise(raisesOf, companyId, nowMs, hiMs);
  if (sr) parts.push({ path: "second-raise", high: false, say: `raised again, ${sr.total} in all`, short: `A second raise, ${sr.total} in all`, ms: sr.atMs, src: `SEC filings, ${dayWords(sr.day)}` });
  const tool = roles.find((r) => REVOPS_TOOLS.test(r.t) && fresh(r, POSTING_DAYS));
  if (tool) parts.push({ path: "tools", high: false, say: "named a CRM, CPQ or billing tool in a posting", short: "A CRM, CPQ or billing tool named in a posting", ms: dayBy(tool.s), src: "" });
  if (stale?.st) parts.push({ path: "stale-seat", high: false, say: stale.st.reposted ? "reposted its senior sales role" : `has had a senior sales role open ${stale.st.days} days`, short: stale.st.reposted ? "Senior sales role reposted" : `Senior sales role open ${stale.st.days} days`, ms: stale.st.atMs, src: "" });
  if (pe?.since && daysAgo(pe.since, nowMs) >= HOLD_YEARS * 365.25)
    parts.push({ path: "hold-age", high: false, say: `has been PE-owned since ${pe.since.slice(0, 4)}, about the age of an exit`, short: `PE-owned since ${pe.since.slice(0, 4)}, near exit age`, ms: nowMs, src: "the investor's portfolio page" });

  if (!parts.length && !ftOpen) return none;
  const high = parts.filter((x) => x.high);
  const held: string[] = [];
  let band: SeatNeed["band"] = high.length ? "High" : "Medium";
  if (band === "High" && !confirmed) (band = "Medium"), held.push("low-confidence");
  // A full-time RevOps leader role open: a buying signal, labeled full-time, never High for a fractional seat.
  if (ftOpen) held.push("full-time-open"), band === "High" && (band = "Medium");
  const shown = (high.length ? high : parts).slice(0, 2);
  const said = shown.map((x) => x.say);
  if (ftOpen) said.unshift(`posted a full-time RevOps leader role on ${dayWords(dayOf(ftOpen))}`);
  const ms = Math.min(hiMs, Math.max(...shown.map((x) => x.ms), ftOpen ? dayBy(ftOpen.s) : 0));
  const what = `${said.join(" and ")}. ${noLeader}`;
  const short = [...(ftOpen ? [`Full-time RevOps leader role posted ${dayWords(dayOf(ftOpen))}`] : []), ...shown.map((x) => x.short)].join(", ") + (teamAt ? ", no RevOps leader listed" : "");
  const src = `From ${[...new Set([careers, ...shown.map((x) => x.src), team].filter(Boolean))].join("; ")}`;
  const paths = (high.length ? high : parts).map((x) => x.path);
  const buyer = paths.some((p) => PE_PATHS.includes(p)) ? BUYER_PE : BUYER_SALES;
  return { band, paths, suppressed: held, ...(ftOpen ? { fullTime: true as const } : {}), ...(boosted ? { boosted: true as const } : {}), what, short, src, buyer, atMs: ms, day: new Date(ms).toISOString().slice(0, 10) };
}

/** Regimes named in a company's own About text. */
export const REGIMES: { id: string; re: RegExp; say: string }[] = [
  { id: "hipaa", re: /\b(?:hipaa|protected health information)\b/i, say: "HIPAA" },
  { id: "fda", re: /\b(?:fda[- ](?:cleared|approved|regulated|registered)|510\(k\)|medical device)\b/i, say: "FDA" },
  { id: "lending", re: /\b(?:licensed lender|lending license|consumer lending|nmls)\b/i, say: "lending" },
  { id: "insurance", re: /\b(?:licensed insurance|insurance (?:agency|carrier|license)|insurtech)\b/i, say: "insurance" },
  { id: "money", re: /\b(?:money transmi(?:tter|ssion)|licensed money|fincen)\b/i, say: "money transmission" },
  { id: "privacy", re: /\b(?:gdpr|ccpa)\b/i, say: "data protection" },
];
/** Security and compliance claims in a company's own About text. */
const CLAIMS: { id: string; re: RegExp; say: string }[] = [
  { id: "soc2", re: /\bsoc ?2\b/i, say: "SOC 2" },
  { id: "iso", re: /\biso[ /]?27001\b/i, say: "ISO 27001" },
  { id: "trust", re: /\btrust (?:center|centre|portal)\b/i, say: "a trust center" },
];
export const PARTNER_WORDS = /\b(?:partner program|partner programme|become a partner|partner portal|reseller program|our marketplace|app marketplace|integration partners)\b/i;
/** A decision maker's title: a leader's (lib/read/careers.ts leaderTitle), a founder, an owner, a partner at a firm. */
export const decisionTitle = (t: string | null | undefined) => !!t && (leaderTitle(t) || /\b(?:founder|co-founder|ceo|owner|president|managing (?:director|partner))\b/i.test(t));

/** MemberPaths.linkedin.moved: a connection's new company and title, by a one-way key, never a name. */
export interface MovedRow {
  /** A one-way key of the connection (their profile link's hash): never a name. */
  k: string;
  /** The new company, as the file says it. */
  c: string;
  /** The new title, as the file says it. */
  p: string;
  /** When Merlin noticed (the upload). */
  at: string;
  /** The old company, as the earlier file said it: kept only with RN_PEOPLE_MOVES=1 (lib/people/moves.ts). */
  w?: string;
}
/** At most this many moves are kept per member. */
export const MOVED_MAX = 200;

/**
 * Who moved between two of the member's own connections files: the same profile link with a new company. Kept for them
 * alone (lib/paths, OWN_ONLY), under their connections, so deleting the file deletes these too. Earlier moves stay for
 * MOVED_DAYS. Pure.
 */
export function movedBetween(old: readonly { u?: string; c?: string; p?: string }[] | undefined, next: readonly { u?: string; c?: string; p?: string }[], at: string, kept: readonly MovedRow[] = [], o: { was?: boolean } = {}): MovedRow[] {
  const atMs = Date.parse(at);
  const out = kept.filter((x) => atMs - Date.parse(x.at) <= MOVED_DAYS * DAY);
  if (!old?.length) return out;
  const was = new Map<string, string>();
  const wasName = new Map<string, string>();
  for (const r of old) if (r.u && r.c) (was.set(r.u, coKey(r.c)), o.was && wasName.set(r.u, r.c));
  for (const x of next) {
    if (!x.u || !x.c || !x.p) continue;
    const before = was.get(x.u);
    if (before === undefined || before === coKey(x.c)) continue;
    const k = hashOf(`moved:${x.u}`);
    if (out.some((y) => y.k === k && coKey(y.c) === coKey(x.c))) continue;
    out.push({ k, c: flat(x.c).slice(0, 120), p: flat(x.p).slice(0, 120), at, ...(o.was && wasName.get(x.u) ? { w: flat(wasName.get(x.u)).slice(0, 120) } : {}) });
  }
  return out.slice(-MOVED_MAX);
}

/** A wave signal's sentence with the posting's title, or its stand-in where the title can't be shown. */
export function waveWhat(w: Pick<WaveInfo, "what" | "alt">, title: string | null): string {
  const t = title || w.alt;
  return w.what.replace("{at}", `${an(t)} ${t}`).replace("{t}", t);
}

/* ---------- the fractional sales leader seat (owner spec from 25 real cases, Dec 18, 2026) ---------- */

export type SalesPath = "A" | "B" | "C" | "D" | "E" | "F" | "G";
export interface SalesSeatNeed {
  band: "High" | "Medium" | null;
  /** The paths met, Strong ones first. */
  paths: SalesPath[];
  strong: SalesPath[];
  /** Two paths that stack (A+C, B+E, D+A): scores above one alone. */
  stack?: [SalesPath, SalesPath];
  /** Why a path did not fire (by path: "A:successor"), or why the band is held at Medium ("sellers-unknown", "low-confidence"). */
  suppressed: string[];
  what: string;
  short: string;
  src: string;
  buyer: string;
  atMs: number;
  day: string;
  /** The seller count used, and what said it. */
  sellers?: { n: number; say: string };
}
const BUYERS: Record<SalesPath, string> = {
  A: "Often bought by the CEO.",
  B: "Often bought by the founder.",
  C: "Often bought by the new COO or President.",
  D: "Often bought by the CEO with the investor's operating partner.",
  E: "Often bought by the President or CEO.",
  F: "Often bought by the CEO.",
  G: "Often bought by the CEO.",
};
const STACKS: [SalesPath, SalesPath][] = [["A", "C"], ["B", "E"], ["D", "A"]];
const EMP_RANGE: Record<string, [number, number]> = { "1–10": [1, 10], "11–50": [11, 50], "51–200": [51, 200], "201–500": [201, 500], "501–1,000": [501, 1000], "1,001+": [1001, 1e9] };
const REV_RANGE: Record<string, [number, number]> = { "Pre-revenue": [0, 0], "Under $1M": [0, 1], "$1M–$5M": [1, 5], "$5M–$20M": [5, 20], "$20M–$50M": [20, 50], "$50M+": [50, 1e9] };
const overlaps = (r: [number, number] | undefined, lo: number, hi: number) => !!r && r[0] <= hi && r[1] >= lo;
/** The year a company says it was founded, in its own About text ("founded in 2009", "since 1998"). */
export function foundedYear(about: string | null | undefined, nowMs: number): number | null {
  const m = /\b(?:founded|established|since|est\.?)\s*(?:in\s*)?((?:18|19|20)\d{2})\b/i.exec(about ?? "");
  const y = m ? Number(m[1]) : NaN;
  return Number.isFinite(y) && y <= new Date(nowMs).getUTCFullYear() ? y : null;
}
/** EOS, the operating system whose "Integrator" runs the company beside the founder, in the company's own words. */
const EOS_WORDS = /\b(?:EOS|entrepreneurial operating system|integrator)\b/;
const OUTBOUND = /\b(?:enterprise|outbound|strategic account|named account|new logo|hunter)\b/i;
/** A seller's title in a posting. */
const SELLER_ROLE = /\b(?:account executive|ae|sdr|bdr|sales development|business development rep(?:resentative)?|sales rep(?:resentative)?|account manager|inside sales|outside sales|sales executive)\b/i;

/**
 * The need for a fractional sales leader (VP Sales, Head of Sales, CRO or sales director) at a company, from the parts
 * Merlin keeps. Seven paths, each Strong or Medium, with its suppressors and who usually buys:
 *   A  a sales leader left within 90 days (Medium: 3 to 6 months, the departures kept; or the replacement posting open 45+
 *      days), no successor, 10 or fewer sellers, 20 to 300 people. Suppressed: a successor, distress or layoffs, a deal
 *      release naming a CRO. Buyer: the CEO (and the board when PE-owned).
 *   B  the founder still sells: 8+ years old (its own About text), 10 to 150 people, no sales leader listed, 1 to 5
 *      sellers, plus a sales director or manager gone (Medium: the base alone). Suppressed: 0 sellers, a VP search posted.
 *   C  a new operator: a COO, VP Operations or EOS Integrator 30 to 180 days in (Medium: 6 to 15 months), no VP Sales,
 *      2 to 10 sellers. Suppressed: the new leader is a CRO.
 *   D  a raise, PE buy or take-private within 9 months, plus a sales leader gone or none listed (Medium: within 12 months,
 *      plus a founder-era VP Sales of 7+ years or seller postings without a leader). Suppressed: a CRO in the deal
 *      release, an add-on into a platform with a CRO.
 *   E  succession: 15+ years old, $5M to $60M, a CEO change or CEO search within 12 months or the next generation on the
 *      team page, headcount flat 12 months or more (Medium: the next generation or a VP Sales of 10+ years, plus flat).
 *      Suppressed: sold to a strategic buyer.
 *   F  a motion shift (the sales motion changed on its website within 12 months) plus a sales leader gone or enterprise or
 *      outbound postings, and no sales leader hired in 12 months (Medium: the shift with 5 or fewer sellers). Suppressed:
 *      a VP Sales or CRO hired in 12 months.
 *   G  venture-backed with the CEO on every call: a raise within 12 months, 3+ sellers or seller postings, no Head of Sales
 *      (Medium: a raise within 18 months and 1 or 2 sellers). Suppressed: pre-revenue, a sales leader hired in 6 months.
 * A seller count comes only from what Merlin keeps (lib/enrich/deptHeadcount.ts sellerCount: a member's fact, the
 * headcount read, State.sellers); unknown, the paths that need it stay at Medium. "No sales leader" resting on one team
 * page read never confirmed by a second stays at Medium. Inputs Merlin does not keep yet (a seller's departure, a new
 * offer page, a price change, a tariff hit, an executive's background) never fire or suppress anything. Pure.
 */
export function salesSeatNeed(c: WaveCtx, companyId: string, raisesOf = raisesByCompany(c.s), sellerOf: (s: State, id: string) => { n: number; say: string } | null = () => null, history?: Leadership): SalesSeatNeed {
  const { s, nowMs, hiMs, g } = c;
  // A posting is known by its day: it counts from the end of that day, never past the pass's moment.
  const dayBy = (d: string) => Math.min(dayEnd(d), nowMs);
  const day0 = new Date(nowMs).toISOString().slice(0, 10);
  const none: SalesSeatNeed = { band: null, paths: [], strong: [], suppressed: [], what: "", short: "", src: "", buyer: BUYERS.A, atMs: nowMs, day: day0 };
  const co = g.companies.get(companyId);
  if (!co) return none;
  const lead = c.leadsOf(companyId);
  const lr = s.leaders?.[companyId];
  const rec = careersOf(s, companyId, nowMs);
  const roles = (rec?.roles ?? []).filter((r) => noon(dayOf(r)) <= nowMs + DAY && postingFullTime(r.t));
  const fresh = (r: CareerRole, days: number) => daysAgo(dayOf(r), nowMs) <= days;
  const ago = (iso: string) => (nowMs - Date.parse(iso)) / DAY;
  const emp = EMP_RANGE[T.live(co, s, "employees") ?? ""];
  const rev = T.live(co, s, "revenue") ?? "";
  const about = s.values[`${companyId}.about`];
  const aboutText = about?.status === "live" ? about.value : "";
  const founded = (partOn("size") ? s.siteFacts?.[companyId]?.founded?.year : undefined) ?? foundedYear(aboutText, nowMs);
  const age = founded ? new Date(nowMs).getUTCFullYear() - founded : null;
  const sellers = sellerOf(s, companyId);
  /** "yes", "no", or "unknown" (no count on file): the paths that need it stay at Medium on unknown. */
  const sellersIn = (lo: number, hi: number): "yes" | "no" | "unknown" => (!sellers ? "unknown" : sellers.n >= lo && sellers.n <= hi ? "yes" : "no");
  const sellerPosts = roles.filter((r) => SELLER_ROLE.test(r.t) && !r.l && fresh(r, 60));

  const salesFn = lr?.functions?.Sales;
  const salesLeader = (!!salesFn && salesFn.kind === "full-time") || !!lead.ft.Sales;
  const teamAt = lr?.quiet?.includes("Sales") ? null : lead.teamAt;
  const confirmed = !!teamAt && !!lr?.hashAt && lr.hashAt < teamAt && lr.ok !== false;
  const noLeader = !!teamAt && !salesLeader;
  const arrivals = arrivalsAt(s, companyId, history).filter((x) => Date.parse(x.at) <= hiMs);
  const salesArr = arrivals.filter((x) => x.fn === "Sales");
  const bigSalesArr = (days: number) => salesArr.some((x) => (x.level === "C-level" || x.level === "VP") && ago(x.at) <= days);
  const deps = departuresAt(s, companyId, history).filter((x) => x.fn === "Sales" && Date.parse(x.at) <= hiMs).sort((a, b) => a.at.localeCompare(b.at));
  const lastDep = deps[deps.length - 1];
  const successor = !!lastDep && (salesArr.some((x) => x.at > lastDep.at) || salesLeader);
  const pe = s.pe?.[companyId];
  const own = s.values[`${companyId}.ownership`];
  const peOwned = (own?.status === "live" && own.value === "PE-backed") || !!pe?.since || !!pe?.deals?.length;
  const deals = (pe?.deals ?? []).filter((d) => noon(d.on) <= nowMs);
  const dealCro = deals.some((d) => d.cro && daysAgo(d.on, nowMs) <= 365) || deals.some((d) => d.kind === "add-on" && d.platformCro && daysAgo(d.on, nowMs) <= 365);
  const distress = !!pe?.distress && daysAgo(pe.distress, nowMs) <= 365;
  const raises = (raisesOf.get(companyId) ?? []).filter((x) => Date.parse(x.at) <= hiMs && (x.sold ?? 0) >= 1_000_000).sort((a, b) => b.at.localeCompare(a.at));
  const raiseIn = (days: number) => raises.find((x) => daysAgo(raiseDay(x), nowMs) <= days);
  const sinceYears = (l: { since?: string } | undefined) => (l?.since && /^\d{4}/.test(l.since) ? new Date(nowMs).getUTCFullYear() - Number(l.since.slice(0, 4)) : null);

  type Part = { path: SalesPath; strong: boolean; needsSellers: boolean; say: string; short: string; ms: number };
  const parts: Part[] = [];
  const suppressed: string[] = [];
  const sellersSay = sellers ? `${sellersWords(sellers.n).replace(/^About/, "about")}` : "";

  // A. A sales leader just left, a small team.
  if (lastDep) {
    const d = ago(lastDep.at);
    const sup = successor ? "A:successor" : distress ? "A:distress" : dealCro ? "A:deal-cro" : null;
    if (sup) suppressed.push(sup);
    else if (overlaps(emp, 20, 300)) {
      const sell = sellersIn(1, 10);
      if (sell !== "no") {
        const strong = d <= 90;
        parts.push({ path: "A", strong, needsSellers: true, say: `no longer lists its sales leader (${dayWords(lastDep.at)})${sellersSay ? `, with ${sellersSay}` : ""}`, short: `Sales leader gone from their team page (${dayWords(lastDep.at)})`, ms: Date.parse(lastDep.at) });
      }
    }
  }
  if (!parts.some((x) => x.path === "A")) {
    const stale = roles.find((r) => SENIOR_SALES.test(r.t) && daysAgo(r.s, nowMs) >= 45);
    if (stale && !successor && !distress && !dealCro && overlaps(emp, 20, 300))
      parts.push({ path: "A", strong: false, needsSellers: false, say: `has had {at} role open since ${dayWords(stale.s)}`.replace("{at}", `${an(stale.t)} ${stale.t}`), short: `Sales leader role open since ${dayWords(stale.s)}`, ms: dayBy(stale.s) });
  }
  // B. The founder still sells.
  if (age !== null && age >= 8 && overlaps(emp, 10, 150) && noLeader) {
    const search = roles.find((r) => SENIOR_SALES.test(r.t) && fresh(r, 90));
    const sell = sellersIn(1, 5);
    if (sellers && sellers.n === 0) suppressed.push("B:no-sellers");
    else if (search) suppressed.push("B:vp-search");
    else if (sell !== "no") {
      const trigger = deps.find((x) => ago(x.at) <= 365 && (x.level === "Director" || x.level === "Head"));
      parts.push({ path: "B", strong: !!trigger, needsSellers: true, say: `is ${age} years old with no sales leader listed${sellersSay ? ` and ${sellersSay}` : ""}${trigger ? `, and its team page no longer lists its sales director (${dayWords(trigger.at)})` : ""}`, short: `${age} years old, no sales leader listed${trigger ? ", sales director gone" : ""}`, ms: trigger ? Date.parse(trigger.at) : nowMs });
    }
  }
  // C. A new operator in the seat beside the founder.
  const op = arrivals.filter((x) => x.fn === "Operations" && (x.level === "C-level" || x.level === "VP") && ago(x.at) >= 30 && ago(x.at) <= 456).pop();
  if (op) {
    if (bigSalesArr(456) && salesArr.some((x) => x.level === "C-level" && Math.abs(Date.parse(x.at) - Date.parse(op.at)) <= 90 * DAY)) suppressed.push("C:cro-hire");
    else if (noLeader || !salesLeader) {
      const sell = sellersIn(2, 10);
      if (sell !== "no") {
        const integrator = /integrator/i.test(lr?.functions?.Operations?.title ?? "") || EOS_WORDS.test(aboutText);
        const who = integrator ? "an Integrator" : op.level === "C-level" ? "a COO" : "a VP Operations";
        parts.push({ path: "C", strong: ago(op.at) <= 180, needsSellers: true, say: `brought in ${who} (${dayWords(op.at)}) with no VP Sales listed${sellersSay ? ` and ${sellersSay}` : ""}`, short: `New ${who.replace(/^an? /, "")} on ${dayWords(op.at)}, no VP Sales listed`, ms: Date.parse(op.at) });
      }
    }
  }
  // D. A capital or ownership event and a gap.
  const ev = (days: number) => {
    const r = raiseIn(days);
    if (r) return { say: `raised in ${monthOnly(raiseDay(r))}`, ms: Date.parse(r.at) };
    const d = deals.filter((x) => (x.kind === "platform" || x.kind === "take-private") && daysAgo(x.on, nowMs) <= days).pop();
    if (d) return { say: d.kind === "take-private" ? `was taken private (${dayWords(d.on)})` : `was acquired by a private equity firm (${dayWords(d.on)})`, ms: noon(d.on) };
    if (own?.status === "live" && own.value === "PE-backed" && ago(own.at) <= days) return { say: `became PE-backed (${dayWords(own.at)})`, ms: Date.parse(own.at) };
    return null;
  };
  const e9 = ev(274);
  const e12 = ev(365);
  if (e12) {
    if (dealCro) suppressed.push("D:deal-cro");
    else {
      const gone = lastDep && !successor && ago(lastDep.at) <= 274;
      if (e9 && (gone || noLeader)) parts.push({ path: "D", strong: true, needsSellers: false, say: `${e9.say} and ${gone ? `its team page no longer lists its sales leader (${dayWords(lastDep!.at)})` : "lists no sales leader"}`, short: `${e9.say.charAt(0).toUpperCase()}${e9.say.slice(1)}, ${gone ? "sales leader gone" : "no sales leader listed"}`, ms: Math.max(e9.ms, gone ? Date.parse(lastDep!.at) : 0) });
      else {
        const founderEra = salesLeader && (sinceYears(salesFn) ?? 0) >= 7;
        const repsNoLead = sellerPosts.length > 0 && !salesLeader;
        if (founderEra || repsNoLead) parts.push({ path: "D", strong: false, needsSellers: false, say: `${e12.say} and ${founderEra ? `its VP Sales has been in place since ${salesFn!.since!.slice(0, 4)}` : `posted ${sellerPosts.length} sales roles with no sales leader`}`, short: `${e12.say.charAt(0).toUpperCase()}${e12.say.slice(1)}, ${founderEra ? "a long-tenured VP Sales" : "sales roles with no leader"}`, ms: e12.ms });
      }
    }
  }
  // E. Succession at a mature owner-run company.
  const hc = (s.headcount?.[companyId] ?? []).filter((x) => Date.parse(x.at) <= hiMs && ago(x.at) <= 730);
  const flat = hc.length >= 2 && ago(hc[0].at) >= 365 && hc.every((x) => x.band === hc[0].band);
  if (age !== null && age >= 15 && overlaps(REV_RANGE[rev], 5, 60) && flat) {
    if (deals.some((d) => d.strategic)) suppressed.push("E:strategic-sale");
    else {
      const ceo = arrivals.filter((x) => x.fn === "Executive" && ago(x.at) <= 365).pop();
      const ceoSearch = roles.find((r) => /\b(?:chief executive|ceo)\b/i.test(r.t) && fresh(r, 365));
      const fam = (n?: string) => (n ? n.trim().split(/\s+/).pop()!.toLowerCase() : "");
      const topFam = fam(lr?.top?.name);
      const nextGen = !!topFam && Object.values(lr?.functions ?? {}).some((l) => fam(l.name) === topFam && l.name !== lr?.top?.name);
      const longVp = salesLeader && (sinceYears(salesFn) ?? 0) >= 10;
      if (ceo || ceoSearch) parts.push({ path: "E", strong: true, needsSellers: false, say: `is ${age} years old with ${ceo ? `a new CEO (${dayWords(ceo.at)})` : "a CEO search posted"} and flat headcount`, short: `${age} years old, ${ceo ? "new CEO" : "CEO search"}, flat headcount`, ms: ceo ? Date.parse(ceo.at) : dayBy(ceoSearch!.s) });
      else if (nextGen || longVp) parts.push({ path: "E", strong: false, needsSellers: false, say: `is ${age} years old with ${nextGen ? "the next generation on its team page" : `a VP Sales in place since ${salesFn!.since!.slice(0, 4)}`} and flat headcount`, short: `${age} years old, ${nextGen ? "next generation in leadership" : "long-tenured VP Sales"}, flat headcount`, ms: nowMs });
    }
  }
  // F. A motion shift.
  const mv = (s.about?.companies?.[companyId] as { motionWas?: { from: string; to: string; at: string } } | undefined)?.motionWas;
  if (mv && Date.parse(mv.at) <= hiMs && ago(mv.at) <= 365) {
    if (bigSalesArr(365)) suppressed.push("F:vp-hired");
    else {
      const gone = lastDep && ago(lastDep.at) <= 365 && !successor;
      const outbound = roles.find((r) => OUTBOUND.test(r.t) && fresh(r, 90));
      if (gone || outbound) parts.push({ path: "F", strong: true, needsSellers: false, say: `changed how it sells on its website (${dayWords(mv.at)}) and ${gone ? "its team page no longer lists its sales leader" : "posted enterprise or outbound sales roles"}`, short: `Sales motion changed ${dayWords(mv.at)}, ${gone ? "sales leader gone" : "outbound roles posted"}`, ms: Math.max(Date.parse(mv.at), outbound ? dayBy(outbound.s) : 0) });
      else if (sellersIn(0, 5) !== "no") parts.push({ path: "F", strong: false, needsSellers: true, say: `changed how it sells on its website (${dayWords(mv.at)})${sellersSay ? ` with ${sellersSay}` : ""}`, short: `Sales motion changed ${dayWords(mv.at)}`, ms: Date.parse(mv.at) });
    }
  }
  // G. Venture-backed, the CEO on every call.
  const r12 = raiseIn(365);
  const r18 = raiseIn(548);
  if (r18) {
    if (rev === "Pre-revenue") suppressed.push("G:pre-revenue");
    else if (salesArr.some((x) => ago(x.at) <= 183)) suppressed.push("G:leader-hired");
    else if (!salesLeader) {
      const three = (sellers && sellers.n >= 3) || sellerPosts.length >= 3;
      const few = sellers ? sellers.n >= 1 && sellers.n <= 2 : sellerPosts.length >= 1 && sellerPosts.length <= 2;
      const n = sellers ? sellersSay : `${sellerPosts.length} sales roles posted`;
      if (r12 && three && noLeader) parts.push({ path: "G", strong: true, needsSellers: false, say: `raised in ${monthOnly(raiseDay(r12))} and has ${n}, with no Head of Sales listed`, short: `Raised in ${monthOnly(raiseDay(r12))}, ${n.replace(/^about/, "about")}, no Head of Sales`, ms: Math.max(Date.parse(r12.at), ...sellerPosts.map((r) => dayBy(r.s))) });
      else if (few || (r12 && three)) parts.push({ path: "G", strong: false, needsSellers: false, say: `raised in ${monthOnly(raiseDay(r18))} and has ${n}`, short: `Raised in ${monthOnly(raiseDay(r18))}, ${n}`, ms: Date.parse(r18.at) });
    }
  }

  if (!parts.length) return { ...none, suppressed };
  // Strong only where its inputs are known: a seller count on file where the path needs one, "no leader" confirmed by a second read.
  const held: string[] = [];
  for (const p of parts)
    if (p.strong && p.needsSellers && !sellers) (p.strong = false), held.includes("sellers-unknown") || held.push("sellers-unknown");
  for (const p of parts)
    if (p.strong && ["B", "C", "D", "G"].includes(p.path) && !confirmed && (p.path !== "D" || !/no longer lists/.test(p.say))) (p.strong = false), held.includes("low-confidence") || held.push("low-confidence");
  const strong = parts.filter((x) => x.strong);
  const has = (p: SalesPath) => parts.some((x) => x.path === p);
  const stack = STACKS.find(([a, b]) => has(a) && has(b) && (strong.some((x) => x.path === a) || strong.some((x) => x.path === b)));
  const band: SalesSeatNeed["band"] = strong.length ? "High" : "Medium";
  const order = [...parts].sort((a, b) => Number(b.strong) - Number(a.strong));
  const shown = stack ? stack.map((p) => parts.find((x) => x.path === p)!) : order.slice(0, 1);
  const ms = Math.min(hiMs, Math.max(...shown.map((x) => x.ms)));
  const srcs = [rec ? careersSrc(rec).replace(/^From /, "") : "", teamAt ? `their team page, read ${dayWords(teamAt)}` : "", sellers ? sellers.say : ""].filter(Boolean);
  const peBuyer = (p: SalesPath) => (p === "A" && peOwned ? "Often bought by the CEO, with the board." : BUYERS[p]);
  return {
    band, paths: order.map((x) => x.path), strong: strong.map((x) => x.path), ...(stack ? { stack } : {}), suppressed: [...suppressed, ...held],
    what: shown.map((x) => x.say).join(", and "), short: shown.map((x) => x.short).join("; "), src: `From ${[...new Set(srcs)].join("; ") || "what Merlin keeps"}`,
    buyer: peBuyer(shown[0].path), atMs: ms, day: new Date(ms).toISOString().slice(0, 10), ...(sellers ? { sellers } : {}),
  };
}

/* ---------- the fractional marketing seat (owner spec from 31 real cases, Dec 18, 2026) ---------- */

export type MarketingTag = "cmo" | "demand-gen" | "brand-pmm" | "marketing-ops" | "abm";
/** Each sub-need on the member's function picker: the closest function (lib/tableFields.ts FUNCTIONS). Marketing always serves. */
export const TAG_FN: Record<MarketingTag, string> = { cmo: "Marketing", "demand-gen": "Growth", "brand-pmm": "Product Marketing", "marketing-ops": "RevOps", abm: "Marketing" };
export type MarketingPath = "M-A" | "M-B" | "M-C" | "M-D" | "M-E" | "M-F";
const M_TAGS: Record<MarketingPath, MarketingTag[]> = { "M-A": ["brand-pmm"], "M-B": ["cmo"], "M-C": ["demand-gen"], "M-D": ["demand-gen", "brand-pmm"], "M-E": ["abm", "demand-gen", "brand-pmm"], "M-F": ["marketing-ops"] };
const M_BUYER: Record<MarketingPath, string> = {
  "M-A": "Often started by the CRO and signed by the CMO.",
  "M-B": "Often bought by the new revenue or operations leader, with the CFO holding the budget.",
  "M-C": "Often bought by the VP Operations, the COO or the owner.",
  "M-D": "Often bought by the CEO or COO.",
  "M-E": "Often bought by the CEO or the revenue leader.",
  "M-F": "Often bought by the marketing ops lead with the CMO, or the investor's operating team.",
};
/** A sales leader arriving brings a marketing need this many days later (6 of 6 cases: 2 to 6 months, read to 9). */
export const M_SEQ_FROM = 60;
export const M_SEQ_TO = 270;
const MKT_LEADER_LEVELS = ["C-level", "VP", "Head", "Director"];
const ABM_PMM = /\b(?:abm|account[- ]based|product marketing|pmm)\b/i;
const MKT_OPS = /\b(?:marketing ops|marketing operations|marketing automation|martech|ai marketing|marketing technolog(?:y|ist))\b/i;
const CRMS = /\b(salesforce|hubspot|marketo|pardot|dynamics|zoho|pipedrive|eloqua)\b/gi;
const DEMAND_DIR = /\b(?:director|head|vp)\b.*\b(?:demand gen(?:eration)?|growth marketing)\b|\b(?:demand gen(?:eration)?|growth marketing)\b.*\b(?:director|head|vp)\b/i;
const CMO_POST = /\b(?:chief marketing officer|cmo|vp,? (?:of )?marketing|vice president,? (?:of )?marketing|head of marketing)\b/i;
const HUNTER = /\b(?:sdr|bdr|sales development|outbound|hunter|new logo|account executive)\b/i;

export interface MarketingSeatNeed {
  band: "High" | "Medium" | null;
  paths: MarketingPath[];
  strong: MarketingPath[];
  tags: MarketingTag[];
  suppressed: string[];
  what: string;
  short: string;
  src: string;
  buyer: string;
  atMs: number;
  day: string;
  /** M-B came after a sales leader arrived 2 to 9 months ago: the sequence boost. */
  sequence?: true;
}

/**
 * The need for a fractional marketing seat at a company (a CMO, demand generation, brand and product marketing,
 * marketing ops or ABM), from the parts Merlin keeps:
 *   M-A  post-acquisition identity (brand-pmm): PE-owned, 3+ acquisitions in 24 months, a new CRO, CEO or CMO under 6
 *        months (Medium: any 2, or new short names on its site with a roll-up). Suppressed: a PMM leader hired in 6
 *        months, a sale announced. (A rebrand launched needs the newsroom: wave 2.)
 *   M-B  a revenue leader just landed (cmo): a new CRO, VP Sales, COO or VP Operations 2 to 9 months ago, no marketer at
 *        Director or above (or one gone in 6 months), 20 to 200 people (Medium: a new sales leader and one marketer at most,
 *        by the headcount read). Suppressed: a full-time CMO posted, distress or layoffs.
 *   M-C  a growth goal with a first-time marketer and tool sprawl (demand-gen): $3M to $15M, one Director or Head of
 *        Marketing under 12 months, ad tags on its homepage, 3+ funnel tools (Medium: any 2 with a single ad channel).
 *        Suppressed: a demand gen leader hired in 6 months.
 *   M-D  lead-source decay (demand-gen, brand-pmm): its site changed (moved, new names, a "contact sales" call to action)
 *        plus outbound sales postings (Medium: the change alone with 5 or fewer sellers). Suppressed: a new marketing leader.
 *   M-E  a motion shift (abm, demand-gen, brand-pmm): product-led to sales-led (the motion changed, or "contact sales"
 *        appeared, or enterprise sales roles posted), no ABM or PMM titles (Medium: a demand gen director posting open 45+
 *        days). Suppressed: an ABM team visible.
 *   M-F  a marketing systems mandate (marketing-ops): a marketing ops or automation posting, two CRMs or a migration named
 *        in postings, and a PE deal in 100 days or an AI-first line on its site (Medium: HubSpot, Marketo or Segment on its
 *        homepage and a marketing leader gone).
 * Inputs Merlin does not keep yet (single-channel dependence beyond its ad tags, SMB to enterprise, a regulated launch, a
 * rebrand release, marketing layoffs) never fire anything. "No marketing leader" resting on one unconfirmed read stays
 * at Medium. Pure.
 */
export function marketingSeatNeed(c: WaveCtx, companyId: string, sellerOf: (s: State, id: string) => { n: number; say: string } | null = () => null, history?: Leadership): MarketingSeatNeed {
  const { s, nowMs, hiMs, g } = c;
  // A posting is known by its day: it counts from the end of that day, never past the pass's moment.
  const dayBy = (d: string) => Math.min(dayEnd(d), nowMs);
  const none: MarketingSeatNeed = { band: null, paths: [], strong: [], tags: [], suppressed: [], what: "", short: "", src: "", buyer: M_BUYER["M-B"], atMs: nowMs, day: new Date(nowMs).toISOString().slice(0, 10) };
  const co = g.companies.get(companyId);
  if (!co) return none;
  const lead = c.leadsOf(companyId);
  const lr = s.leaders?.[companyId];
  const rec = careersOf(s, companyId, nowMs);
  const roles = (rec?.roles ?? []).filter((r) => noon(dayOf(r)) <= nowMs + DAY && postingFullTime(r.t));
  const fresh = (r: CareerRole, days: number) => daysAgo(dayOf(r), nowMs) <= days;
  const ago = (iso: string) => (nowMs - Date.parse(iso)) / DAY;
  const emp = EMP_RANGE[T.live(co, s, "employees") ?? ""];
  const rev = REV_RANGE[T.live(co, s, "revenue") ?? ""];
  const st = s.about?.companies?.[companyId] as import("../about/types").AboutStatus | undefined;
  const tools = st?.stack && ago(st.stack.at) <= 180 ? st.stack.tools : null;
  const diff = st?.diff && ago(st.diff.at) <= 180 && Date.parse(st.diff.at) <= hiMs ? st.diff : null;
  const aboutV = s.values[`${companyId}.about`];
  const aboutText = aboutV?.status === "live" ? aboutV.value : "";
  const teamAt = lr?.quiet?.includes("Marketing") ? null : lead.teamAt;
  const confirmed = !!teamAt && !!lr?.hashAt && lr.hashAt < teamAt && lr.ok !== false;
  const mkt = lr?.functions?.Marketing;
  const mktLeader = (!!mkt && MKT_LEADER_LEVELS.includes(mkt.level)) || !!lead.ft.Marketing;
  const arrivals = arrivalsAt(s, companyId, history).filter((x) => Date.parse(x.at) <= hiMs);
  const deps = departuresAt(s, companyId, history).filter((x) => Date.parse(x.at) <= hiMs);
  const pe = s.pe?.[companyId];
  const own = s.values[`${companyId}.ownership`];
  const peOwned = (own?.status === "live" && own.value === "PE-backed") || !!pe?.since || !!pe?.deals?.length;
  const deals = (pe?.deals ?? []).filter((d) => noon(d.on) <= nowMs);
  const sellers = sellerOf(s, companyId);
  const dh = s.deptHeadcount?.[companyId];
  const titles = [...roles.map((r) => r.t), ...Object.values(lr?.functions ?? {}).map((l) => l.title ?? "")];

  type Part = { path: MarketingPath; strong: boolean; say: string; short: string; ms: number; seq?: true; teamRead?: true };
  const parts: Part[] = [];
  const suppressed: string[] = [];

  // M-A. Post-acquisition identity.
  {
    const acq = deals.filter((d) => (d.kind === "add-on" || d.kind === "merger") && daysAgo(d.on, nowMs) <= 730);
    const top = arrivals.filter((x) => ((x.fn === "Sales" && x.level === "C-level") || x.fn === "Executive" || (x.fn === "Marketing" && x.level === "C-level")) && ago(x.at) <= 183).pop();
    const have = [peOwned, acq.length >= 3, !!top].filter(Boolean).length;
    const renames = !!diff?.newNames && acq.length >= 1;
    if (have >= 2 || renames) {
      if (arrivals.some((x) => x.fn === "Product Marketing" && ago(x.at) <= 183)) suppressed.push("M-A:pmm-hired");
      else if (deals.some((d) => d.strategic && daysAgo(d.on, nowMs) <= 365)) suppressed.push("M-A:sale-announced");
      else {
        const strong = have === 3;
        const bits = [peOwned ? "is PE-backed" : "", acq.length ? `made ${acq.length} acquisitions in 2 years` : "", top ? `has a new ${top.fn === "Executive" ? "CEO" : top.fn === "Sales" ? "CRO" : "CMO"} (${dayWords(top.at)})` : "", renames ? `shows new names on its site (${diff!.newNames!.slice(0, 2).join(", ")})` : ""].filter(Boolean);
        parts.push({ path: "M-A", strong, say: bits.join(", "), short: `Roll-up: ${bits.join(", ").replace(/^is /, "")}`, ms: Math.max(top ? Date.parse(top.at) : 0, ...acq.map((d) => noon(d.on)), diff ? Date.parse(diff.at) : 0) });
      }
    }
  }
  // M-B. A revenue leader just landed, no marketing leader. The sequence: sales leader first, marketing 2 to 9 months later.
  {
    const landed = arrivals.filter((x) => (x.fn === "Sales" || x.fn === "Operations") && (x.level === "C-level" || x.level === "VP") && ago(x.at) >= M_SEQ_FROM && ago(x.at) <= M_SEQ_TO).pop();
    if (landed) {
      const cmoPost = roles.find((r) => r.l && CMO_POST.test(r.t) && fresh(r, POSTING_DAYS));
      if (cmoPost) suppressed.push("M-B:full-time-cmo-posted");
      else if (pe?.distress && daysAgo(pe.distress, nowMs) <= 365) suppressed.push("M-B:layoffs");
      else {
        const leftMkt = deps.find((x) => x.fn === "Marketing" && ago(x.at) <= 183);
        const who = landed.fn === "Sales" ? (landed.level === "C-level" ? "CRO" : "VP Sales") : landed.level === "C-level" ? "COO" : "VP Operations";
        const sized = overlaps(emp, 20, 200);
        if (((teamAt && !mktLeader) || leftMkt) && sized)
          parts.push({ path: "M-B", strong: true, teamRead: !leftMkt || undefined, seq: true, say: `has a new ${who} (${dayWords(landed.at)}) and ${leftMkt ? `its team page no longer lists its marketing leader (${dayWords(leftMkt.at)})` : "lists no marketing leader"}`, short: `New ${who} on ${dayWords(landed.at)}, ${leftMkt ? "marketing leader gone" : "no marketing leader listed"}`, ms: Date.parse(landed.at) + M_SEQ_FROM * DAY });
        else if (landed.fn === "Sales" && !mktLeader && (!dh || (dh.dept.marketing ?? 0) <= 1))
          parts.push({ path: "M-B", strong: false, seq: true, say: `has a new ${who} (${dayWords(landed.at)}) and ${dh ? `about ${dh.dept.marketing ?? 0} people in marketing` : "no marketing leader on file"}`, short: `New ${who} on ${dayWords(landed.at)}, marketing thin`, ms: Date.parse(landed.at) + M_SEQ_FROM * DAY });
      }
    }
  }
  // M-C. A growth goal, a first-time marketer, tool sprawl.
  {
    const sized = overlaps(rev, 3, 15);
    const newMkt = (!!mkt && ["Director", "Head"].includes(mkt.level) && !!mkt.since && /^\d{4}-\d{2}/.test(mkt.since) && ago(`${mkt.since.slice(0, 7)}-01T00:00:00Z`) <= 365) || arrivals.some((x) => x.fn === "Marketing" && (x.level === "Director" || x.level === "Head") && ago(x.at) <= 365);
    const ads = tools ? tools.filter((t) => AD_TAGS.includes(t)) : [];
    const funnel = tools ? tools.filter(isFunnelTool) : [];
    const have = [sized, newMkt, ads.length > 0, funnel.length >= 3];
    const n = have.filter(Boolean).length;
    if (n >= 2) {
      if (arrivals.some((x) => x.fn === "Growth" && ago(x.at) <= 183)) suppressed.push("M-C:demand-gen-hired");
      else if (n === 4 || ads.length === 1) {
        const bits = [funnel.length ? `loads ${funnel.length} marketing tools` : "", ads.length ? "runs ad tracking" : "", newMkt ? "has a first-year marketing leader" : ""].filter(Boolean);
        parts.push({ path: "M-C", strong: n === 4, say: bits.join(", "), short: `${funnel.length} marketing tools on its site${newMkt ? ", a first-year marketing leader" : ""}`, ms: st?.stack ? Date.parse(st.stack.at) : nowMs });
      }
    }
  }
  // M-D. Lead-source decay: the site changed, and the company is pushing outbound.
  if (diff) {
    if (arrivals.some((x) => x.fn === "Marketing" && ago(x.at) <= 365)) suppressed.push("M-D:new-marketing-leader");
    else {
      const out = roles.find((r) => HUNTER.test(r.t) && fresh(r, 90));
      const change = diff.moved ? "moved its website" : diff.newNames ? "renamed things on its website" : "added a contact sales button";
      if (out) parts.push({ path: "M-D", strong: true, say: `${change} (${dayWords(diff.at)}) and posted outbound sales roles`, short: `Website changed ${dayWords(diff.at)}, outbound roles posted`, ms: Math.max(Date.parse(diff.at), dayBy(out.s)) });
      else if (!sellers || sellers.n <= 5) parts.push({ path: "M-D", strong: false, say: `${change} (${dayWords(diff.at)})`, short: `Website changed ${dayWords(diff.at)}`, ms: Date.parse(diff.at) });
    }
  }
  // M-E. A motion shift to sales-led, with no ABM or product marketing.
  {
    const mv = st?.motionWas && st.motionWas.from === "PLG" && st.motionWas.to !== "PLG" && ago(st.motionWas.at) <= 365 ? st.motionWas : null;
    const ent = roles.find((r) => /\benterprise\b/i.test(r.t) && AE_ROLE.test(r.t) && fresh(r, 90));
    const shift = mv ? `moved from product-led to sales-led (${dayWords(mv.at)})` : diff?.contactSales ? `added a contact sales button (${dayWords(diff.at)})` : ent ? "posted enterprise account executive roles" : null;
    const stale = roles.find((r) => DEMAND_DIR.test(r.t) && daysAgo(r.s, nowMs) >= 45);
    if (shift || stale) {
      if (titles.some((t) => /\b(?:abm|account[- ]based)\b/i.test(t))) suppressed.push("M-E:abm-team");
      else if (shift && !titles.some((t) => ABM_PMM.test(t)))
        parts.push({ path: "M-E", strong: true, say: `${shift}, with no ABM or product marketing roles`, short: `${shift.charAt(0).toUpperCase()}${shift.slice(1)}, no ABM or product marketing`, ms: mv ? Date.parse(mv.at) : diff?.contactSales ? Date.parse(diff.at) : dayBy(ent!.s) });
      else if (stale) parts.push({ path: "M-E", strong: false, say: `has had a demand gen leader role open since ${dayWords(stale.s)}`, short: `Demand gen leader role open since ${dayWords(stale.s)}`, ms: dayBy(stale.s) });
    }
  }
  // M-F. A marketing systems mandate.
  {
    const opsPost = roles.find((r) => MKT_OPS.test(r.t) && fresh(r, POSTING_DAYS));
    const named = new Set(roles.filter((r) => fresh(r, POSTING_DAYS)).flatMap((r) => [...r.t.matchAll(CRMS)].map((m) => m[1].toLowerCase())));
    const migrate = named.size >= 2 || roles.some((r) => /\bmigrat\w*\b.*\b(?:hubspot|salesforce|marketo)\b/i.test(r.t) && fresh(r, POSTING_DAYS));
    const peDeal = deals.find((d) => daysAgo(d.on, nowMs) <= 100);
    const aiFirst = /\bai[- ]first\b/i.test(aboutText);
    if (opsPost && migrate && (peDeal || aiFirst))
      parts.push({ path: "M-F", strong: true, say: `posted a marketing ops role naming a systems move, ${peDeal ? `after a PE deal (${dayWords(peDeal.on)})` : "and its site leads with automation"}`, short: `Marketing ops role and a systems move${peDeal ? ", after a PE deal" : ""}`, ms: Math.max(dayBy(opsPost.s), peDeal ? noon(peDeal.on) : 0) });
    else {
      const stackHit = tools?.find((t) => t === "hubspot" || t === "marketo" || t === "segment");
      const gone = deps.find((x) => x.fn === "Marketing" && ago(x.at) <= 183);
      if (stackHit && gone) parts.push({ path: "M-F", strong: false, say: `runs ${TOOL_SAY[stackHit]} and its team page no longer lists its marketing leader (${dayWords(gone.at)})`, short: `${TOOL_SAY[stackHit]} on its site, marketing leader gone`, ms: Date.parse(gone.at) });
    }
  }

  if (!parts.length) return { ...none, suppressed };
  for (const p of parts) if (p.strong && p.teamRead && !confirmed) (p.strong = false), suppressed.includes("low-confidence") || suppressed.push("low-confidence");
  const order = [...parts].sort((a, b) => Number(b.strong) - Number(a.strong));
  const strong = order.filter((x) => x.strong);
  const shown = order.slice(0, 2);
  const ms = Math.min(hiMs, Math.max(...shown.map((x) => x.ms)));
  const tags = [...new Set(order.flatMap((x) => M_TAGS[x.path]))];
  const srcs = [rec ? careersSrc(rec).replace(/^From /, "") : "", teamAt ? `their team page, read ${dayWords(teamAt)}` : "", st?.stack ? `their homepage, read ${dayWords(st.stack.at)}` : "", dh ? DEPT_SAY(dh.readAt) : ""].filter(Boolean);
  return {
    band: strong.length ? "High" : "Medium", paths: order.map((x) => x.path), strong: strong.map((x) => x.path), tags, suppressed,
    what: shown.map((x) => x.say).join(", and "), short: shown.map((x) => x.short).join("; "), src: `From ${srcs.join("; ") || "what Merlin keeps"}`,
    buyer: M_BUYER[shown[0].path], atMs: ms, day: new Date(ms).toISOString().slice(0, 10), ...(parts.some((x) => x.seq) ? { sequence: true as const } : {}),
  };
}
