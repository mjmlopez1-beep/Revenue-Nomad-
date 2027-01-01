/**
 * A company's open roles from its own career feed (lib/scan/sources/ats.ts), full-time ones included: what the state
 * keeps (State.careerRoles), what the view sends (CompanyRec.careers), and the pure rules that read a posting.
 *
 * Until now the career feed kept counts only (State.salesBuild): Crystal Ball could say "Posted its first full-time sales
 * roles" but never which role, when, or where. The read (lib/read/theRead.ts) needs each role by name, its day and its
 * link, and what the posting's own words say about who leads the function:
 *
 *   reportsTo   "reporting to our Head of Sales": a leader is in place (the title only, never a name)
 *   founder     "reporting to the CEO", "report to our founders": nobody leads the function yet
 *   first       "our first sales hire", "founding Account Executive": the first seat in the function
 *   team        "join our 6-person sales team": a team is in place (its size)
 *
 * Roles are public postings on the company's own board. A locked company's titles are free (as every open role's title
 * is), its links stay locked until the company is opened (careersView). Pure: no I/O.
 */

import { evergreenTitle, postingOld } from "../openings";
import { TEACHING_WORK, notALeadersSeat } from "../seniority";
import { pastRecruiting } from "../tableFields";
import { needEnv } from "../need";

/** One role as the state keeps it (State.careerRoles[companyId].roles). */
export interface CareerRole {
  /** The posting's title, as the board prints it. */
  t: string;
  /** The posting's address on the board. */
  u: string;
  /** The day the board says it was posted (YYYY-MM-DD), when it gives one. */
  p?: string;
  /** The day Merlin first saw it listed (YYYY-MM-DD). */
  s: string;
  /** The function its title reads as (roleFnOf), or null. */
  f: string | null;
  /** A leader's seat (Head, VP, Director, Chief): leaderTitle. */
  l?: 1;
  /** What the posting's words say about who leads the function (postingCues). */
  c?: PostingCues;
  /** What its words tell about the work (postingAbout). Read by the picks alone (lib/picks), never sent to a page. */
  w?: PostingAbout[];
}
/** State.careerRoles[companyId]: the last read of the company's career feed that answered. */
export interface CareerRec {
  at: string;
  roles: CareerRole[];
}

export interface PostingCues {
  /** The leader the role reports to, by title only ("Head of Sales", "VP Sales", "CRO"). */
  reportsTo?: string;
  /** It reports to the CEO or the founders. */
  founder?: 1;
  /** Its words call it the first hire in the function ("first sales hire", "founding AE"). Said to a member only through saysFirst. */
  first?: 1;
  /** A team in the function is named ("our sales team", "join our 6-person team"): its size when given, else 0. */
  team?: number;
}

/** One role as the view sends it (CompanyRec.careers.roles). */
export interface CareerRoleView {
  title: string;
  fn: string | null;
  lead: boolean;
  /** Posted (the board's day), else first seen: YYYY-MM-DD. */
  day: string;
  /** The board gave the day ("posted") or Merlin only knows when it first saw it ("seen"). */
  dayKind: "posted" | "seen";
  /** The posting's link, or "locked" at a locked company. */
  url: string;
  /** Listed for more than 180 days (lib/openings.ts): in the list with its day, and no sign of hiring now. */
  old?: true;
  cues?: PostingCues;
}
export interface CompanyCareers {
  /** When the career feed was last read. */
  at: string;
  roles: CareerRoleView[];
}

/** Roles kept per company. */
export const CAREER_MAX = 20;

const flat = (s: string | null | undefined) => String(s ?? "").replace(/\s+/g, " ").trim();

/* ---------- titles ---------- */

/** A leader's seat by its title: Chief, CRO, SVP, VP, Head, Director, General Manager. Never a Manager or Lead below them. */
export const LEADER_TITLE = /\b(?:chief\b|c[mrstxi]o\b|cco\b|cfo\b|cpo\b|coo\b|cgo\b|cbo\b|clo\b|ciso\b|chro\b|svp\b|evp\b|vp\b|vice president|head of|head,|director\b|general manager)/i;
export const leaderTitle = (t: string | null | undefined) => LEADER_TITLE.test(flat(t)) && !/\b(?:assistant to|associate director|executive assistant)\b/i.test(flat(t)) && !notALeadersSeat(t);

/**
 * The function a role's title reads as, most specific first. Partnerships before Sales ("Head of Channel Partnerships" is
 * Partnerships), RevOps before Sales ("Sales Operations"), Enablement before Sales ("Sales Enablement Manager").
 */
const ROLE_FN: [string, RegExp][] = [
  // Hiring people is a People seat whatever else its title says ("Head of Talent Acquisition, Growth", "Sales Recruiter").
  ["People", /\b(?:talent (?:acquisition|partner|sourc)|recruit)/i],
  ["RevOps", /\b(?:revops|revenue operations|sales operations|sales ops|gtm operations|crm (?:admin|manager)|salesforce admin)/i],
  ["Enablement", /\benablement\b/i],
  ["Partnerships", /\b(?:partnerships?|channel|alliances?)\b/i],
  ["Customer Success", /\b(?:customer success|csm\b|account manag|onboarding|implementation|customer support|support engineer|customer experience)/i],
  ["Product Marketing", /\bproduct marketing\b/i],
  ["Growth", /\bgrowth\b/i],
  ["Marketing", /\b(?:marketing|marketer|demand gen|content|brand|seo\b|communications|pr manager)/i],
  // "CMO" is the marketing chief. A hospital's or a biotech's says medical or clinical beside it.
  ["Marketing", /^(?!.*\b(?:medical|clinical|physician|m\.?d)\b).*\bcmo\b/i],
  [
    "Sales",
    /\b(?:sales|account executive|\bae\b|sdr\b|bdr\b|business development|chief (?:revenue|commercial|business)|commercial (?:officer|director|lead)|(?:head|director|vp|vice president),? (?:of )?commercial|chief revenue|cro\b|vp,? (?:of )?revenue|head of revenue|revenue leader|seller|go[- ]to[- ]market lead)/i,
  ],
  ["Finance", /\b(?:finance|financial|accountant|controller|cfo\b|fp&a|bookkeep|payroll)/i],
  ["People", /\b(?:people|talent|hr\b|human resources|chro\b)/i],
  ["Product", /\b(?:product manager|product owner|head of product|vp,? (?:of )?product|chief product|cpo\b|product designer)/i],
  ["Technology", /\b(?:engineer|developer|chief (?:technology|technical|information)|cto\b|devops|sre\b|architect|data scientist|machine learning|security)/i],
  ["Operations", /\b(?:operations|chief operating|coo\b|ops manager)/i],
  ["Legal", /\b(?:counsel|legal|paralegal)/i],
];
export function roleFnOf(title: string | null | undefined): string | null {
  const t = flat(pastRecruiting(flat(title)));
  if (!t) return null;
  for (const [fn, re] of ROLE_FN) if (re.test(t)) return fn;
  return null;
}

/* ---------- what a posting says ---------- */

/** A leader title as the read names it: "Head of Sales", "VP Sales", "CRO". Null for anything that isn't a leader. */
export function leaderTitleWords(raw: string): string | null {
  const t = flat(raw).replace(/^(?:our|the|a|an)\s+/i, "");
  if (/^(?:chief revenue officer|cro)$/i.test(t)) return "CRO";
  if (/^(?:chief sales officer|cso)$/i.test(t)) return "Chief Sales Officer";
  if (/^(?:chief marketing officer|cmo)$/i.test(t)) return "CMO";
  if (/^(?:chief customer officer|cco)$/i.test(t)) return "CCO";
  if (/^(?:chief financial officer|cfo)$/i.test(t)) return "CFO";
  const vp = /^(?:svp|evp|vp|vice president)(?:,| of)?\s+(?:of\s+)?(.+)$/i.exec(t);
  if (vp) return `VP ${cap(vp[1])}`;
  const head = /^head of\s+(.+)$/i.exec(t);
  if (head) return `Head of ${cap(head[1])}`;
  const dir = /^(?:director of|director,)\s+(.+)$/i.exec(t) ?? /^(.+?)\s+director$/i.exec(t);
  if (dir) return `Director of ${cap(dir[1])}`;
  return null;
}
const cap = (s: string) =>
  flat(s)
    .split(" ")
    .map((w) => (/^(?:of|and|the)$/i.test(w) ? w.toLowerCase() : /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");

const LEADER_WORDS = String.raw`(?:chief revenue officer|chief sales officer|chief marketing officer|chief customer officer|chief financial officer|cro|cso|cmo|cco|cfo|(?:svp|evp|vp|vice president)(?:,| of)? (?:of )?[a-z][a-z &]{1,30}?|head of [a-z][a-z &]{1,30}?|director of [a-z][a-z &]{1,30}?|[a-z]+ director)`;
const REPORTS = new RegExp(String.raw`\breport(?:s|ing)?\s+(?:directly\s+)?(?:in)?to\s+(?:our|the|a|an)?\s*(${LEADER_WORDS})(?=[\s,.;:)]|$)`, "i");
const TO_FOUNDER = /\breport(?:s|ing)?\s+(?:directly\s+)?(?:in)?to\s+(?:our|the|a)?\s*(?:ceo|founders?|co-?founders?|founding team|chief executive)\b/i;
/** The function's first hire. The first of one place or one product ("our first sales hire in Europe") is not the company's first. */
const FIRST = /\b(?:(?:our|the|be|as)\s+(?:very\s+)?first\s+(?:dedicated\s+|full[- ]time\s+)?(?:sales|marketing|revenue|customer success|gtm|go[- ]to[- ]market)?\s*(?:hire|seller|rep|account executive|ae|marketer|csm)\b(?!\s+(?:in|for|on|based|covering|outside)\b)|founding\s+(?:account executive|ae|sales|seller|marketer|marketing|gtm|csm|customer success))/i;
const TEAM_N = /\bjoin\s+(?:our|a)\s+(\d{1,2})[- ](?:person|people|member|strong)\s+(?:[a-z]+\s+)?team\b/i;
const TEAM = /\b(?:our|the)\s+(?:growing\s+)?(?:sales|marketing|revenue|gtm|customer success|cs)\s+(?:team|org)\b/i;

/** What a posting's words say about who leads the function. Empty when they say nothing. */
export function postingCues(text: string | null | undefined): PostingCues {
  const t = flat(text).replace(/<[^>]+>/g, " ");
  if (!t) return {};
  const out: PostingCues = {};
  const r = REPORTS.exec(t);
  const title = r ? leaderTitleWords(r[1]) : null;
  if (title) out.reportsTo = title;
  else if (TO_FOUNDER.test(t)) out.founder = 1;
  if (FIRST.test(t)) out.first = 1;
  const n = TEAM_N.exec(t);
  if (n) out.team = Number(n[1]);
  else if (TEAM.test(t)) out.team = 0;
  return out;
}

/**
 * What else a posting's words tell, as short codes only:
 *   segment    a buyer or an industry new to them         cohort     a group starts together on a day
 *   launch     a launch still to come                     board      reports for the board
 *   billing    a deal desk, usage billing or contracts    contracts  contract changes, redlines
 *   bigger     larger customers than before               retention  renewals and churn
 *   free       it works with people on the free plan      reseller   it trains or signs resellers
 *   shift      a second or a new shift                    usage      usage-based prices
 *   ai         it builds with AI
 */
const ABOUT = {
  segment: /\b(?:(?:new|expand(?:ing)?|break(?:ing)? into|mov(?:e|ing) into|enter(?:ing)?|open(?:ing)?(?: up)?)\s+(?:our\s+|the\s+|a\s+)?(?:[\w&-]+\s+){0,3}(?:segment|vertical|industry)\b|mov(?:e|ing) up[- ]?market)/i,
  cohort: /\b(?:(?:start|training|onboarding|hiring) (?:class|cohort)|cohort (?:start|begin)s?|(?:all|new) (?:reps|hires|sellers) (?:will )?start (?:together|on))\b/i,
  launch: /\b(?:upcoming|next|planned|first)\s+(?:[\w-]+\s+){0,2}launch(?:es)?\b|\blaunch(?:ing)?\s+(?:in|this|next)\s+(?:q[1-4]|20\d\d|spring|summer|fall|autumn|winter|year|quarter|january|february|march|april|may|june|july|august|september|october|november|december)\b/i,
  board: /\bboard (?:reporting|reports?|decks?|materials|meetings?|packages?)\b/i,
  billing: /\b(?:deal desk|usage[- ]based billing|billing (?:operations|systems?|migration)|quote[- ]to[- ]cash|order[- ]to[- ]cash)\b/i,
  contracts: /\b(?:redlin(?:e|es|ing)|contract (?:negotiations?|review|amendments?|management)|msas?\b|master service)/i,
  bigger: /\b(?:enterprise|larger|strategic|fortune \d+)\s+(?:customers?|accounts?|clients?)\b/i,
  retention: /\b(?:reduc(?:e|ing) churn|churn|net (?:revenue|dollar) retention|own(?:ing)? renewals?|renewal rates?)\b/i,
  free: /\b(?:free (?:users?|plan|tier|accounts?)|self[- ]serve (?:users?|customers?|accounts?)|product[- ]qualified|trial users?)\b/i,
  reseller: /\b(?:(?:recruit|train|onboard|enabl|sign)\w*\s+(?:[\w-]+\s+){0,3}(?:resellers?|channel partners?|distributors?)|partner (?:training|onboarding|enablement))\b/i,
  shift: /\b(?:(?:new|second|2nd|third|3rd|additional) shift|24\/7 (?:operation|production))\b/i,
  usage: /\b(?:usage|consumption)[- ]based (?:pricing|prices?|plans?)\b/i,
  ai: /\b(?:build(?:ing)?|automat(?:e|ing))\s+(?:[\w-]+\s+){0,4}(?:with|using) (?:ai|llms?|agents?)\b|\bai (?:workflows?|agents?)\b/i,
} as const;
export type PostingAbout = keyof typeof ABOUT;
export const POSTING_ABOUT = Object.keys(ABOUT) as PostingAbout[];
export function postingAbout(text: string | null | undefined): PostingAbout[] {
  const t = flat(text).replace(/<[^>]+>/g, " ");
  return t ? POSTING_ABOUT.filter((k) => ABOUT[k].test(t)) : [];
}

/**
 * Whether Merlin may call a job "its first" anywhere: only when the post's own words say so (cues.first), and nothing on file
 * says otherwise. Another open job like it that isn't newer says otherwise. So does a leader already in place (`led`), and so
 * does a full list, which may have dropped the older ones. `alike`: every open job of its kind there. `listed`: how many
 * jobs the list holds.
 */
export function saysFirst(r: FirstJob, alike: readonly FirstJob[], led: boolean, listed: number): boolean {
  return !!r.first && !led && listed < CAREER_MAX && !alike.some((o) => o.id !== r.id && o.day <= r.day);
}
export interface FirstJob {
  id: string;
  /** The first day it is known to be open. */
  day: string;
  first?: boolean;
}
const firstJob = (r: CareerRole): FirstJob => ({ id: key(r.t, r.u), day: r.p && r.p < r.s ? r.p : r.s, first: !!r.c?.first });
const sameTitle = (a: string, b: string) => flat(a).toLowerCase() === flat(b).toLowerCase();
/** saysFirst on the kept list, for one of its jobs. `like`: which jobs are of its kind (its function's, unless told). */
export const roleSaysFirst = (r: CareerRole, all: readonly CareerRole[], led: boolean, like: (o: CareerRole) => boolean = (o) => !!r.f && o.f === r.f): boolean =>
  saysFirst(firstJob(r), all.filter((o) => like(o) || sameTitle(o.t, r.t)).map(firstJob), led, all.length);
/** The same on the list a page has. */
export const viewSaysFirst = (r: CareerRoleView, all: readonly CareerRoleView[], led: boolean): boolean => {
  const of = (o: CareerRoleView, i: number): FirstJob => ({ id: String(i), day: o.day, first: !!o.cues?.first });
  return saysFirst(of(r, all.indexOf(r)), all.map((o, i) => [o, i] as const).filter(([o]) => (!!r.fn && o.fn === r.fn) || sameTitle(o.title, r.title)).map(([o, i]) => of(o, i)), led, all.length);
};

/* ---------- keeping them ---------- */

export interface RawRole {
  title: string;
  url: string;
  postedAt?: string | null;
  description?: string | null;
}

interface PostingRead {
  t: string;
  u: string;
  c: PostingCues;
  w: PostingAbout[];
  f: string | null;
  l: boolean;
}
const readings = new WeakMap<RawRole, PostingRead>();
/** What one posting says, read once: a scan reads its postings in steps before it keeps them (lib/table.ts careerSources). */
export function readPosting(j: RawRole): PostingRead {
  let r = readings.get(j);
  if (!r) {
    const t = flat(j.title).slice(0, 120);
    const u = flat(j.url);
    r = !t || !/^https?:\/\//i.test(u) ? { t: "", u, c: {}, w: [], f: null, l: false } : { t, u, c: postingCues(j.description), w: needEnv() ? postingAbout(j.description) : [], f: roleFnOf(t), l: !!leaderTitle(t) && !TEACHING_WORK.test(t) };
    readings.set(j, r);
  }
  return r;
}

/**
 * One company's career feed, read again: the roles it lists now (CAREER_MAX at most, newest first), each keeping the day
 * Merlin first saw it. A role no longer listed drops off. Returns the record and the roles that are new since the last read.
 */
export function noteCareerRoles(prev: CareerRec | undefined, jobs: readonly RawRole[], at: string): { rec: CareerRec; added: CareerRole[] } {
  const today = at.slice(0, 10);
  const before = new Map((prev?.roles ?? []).map((r) => [key(r.t, r.u), r]));
  const seen = new Set<string>();
  const roles: CareerRole[] = [];
  const added: CareerRole[] = [];
  for (const j of jobs) {
    const { t, u, c: cues, w, f, l } = readPosting(j);
    // "General Application", "Other careers in APAC": an inbox, not a job.
    if (!t || evergreenTitle(t)) continue;
    const k = key(t, u);
    if (seen.has(k)) continue;
    seen.add(k);
    const old = before.get(k);
    const posted = j.postedAt && /^\d{4}-\d{2}-\d{2}/.test(j.postedAt) && j.postedAt.slice(0, 10) <= today ? j.postedAt.slice(0, 10) : undefined;
    const r: CareerRole = { t, u, ...(posted ? { p: posted } : {}), s: old?.s ?? today, f, ...(l ? { l: 1 as const } : {}), ...(Object.keys(cues).length ? { c: { ...cues } } : {}), ...(w.length ? { w: [...w] } : {}) };
    roles.push(r);
    if (!old) added.push(r);
  }
  roles.sort((a, b) => (b.p ?? b.s).localeCompare(a.p ?? a.s));
  return { rec: { at, roles: roles.slice(0, CAREER_MAX) }, added: prev ? added : [] };
}
const key = (t: string, u: string) => `${t.toLowerCase()}|${u.toLowerCase().replace(/[?#].*$/, "")}`;

/**
 * CompanyRec.careers: the roles as a member may see them. At a locked company the titles stay (an open role's title is a
 * free fact) with the company's name taken out, and each link reads "locked".
 */
export function careersView(rec: CareerRec | undefined, hidden: boolean, companyName?: string | null, nowMs = Date.now()): CompanyCareers | undefined {
  const listed = rec?.roles.filter((r) => !evergreenTitle(r.t)) ?? [];
  if (!rec || !listed.length) return undefined;
  const name = flat(companyName);
  const strip = (t: string) => (hidden && name.length >= 3 ? flat(t.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "")).replace(/^[-|,:\s]+|[-|,:\s]+$/g, "") || "Open role" : t);
  return {
    at: rec.at,
    roles: listed.map((r) => ({ title: strip(r.t), fn: r.f, lead: !!r.l && !TEACHING_WORK.test(r.t) && !notALeadersSeat(r.t), day: r.p ?? r.s, dayKind: r.p ? "posted" : "seen", url: hidden ? "locked" : r.u, ...(postingOld(r.p ?? r.s, nowMs, rec.at) ? { old: true as const } : {}), ...(r.c ? { cues: r.c } : {}) })),
  };
}
