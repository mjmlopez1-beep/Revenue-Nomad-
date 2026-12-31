/**
 * Opportunity evidence (F2): why a recommended company is worth the member's time, in five parts, and what is known.
 *
 *   Fit       the member's ideal client against the company's facts (lib/idealClient.ts practiceFit)
 *   Need      an open role, an ended seat nobody holds, no leader in the function, a leader who left
 *   Timing    how old the newest dated signal is: 30 days or newer, 90 days or newer, older
 *   Way in    how the member reaches who decides (lib/wayIn.ts: the one decision every page shares)
 *   Why you   the member's own past seats and cases, by function, industry and size
 *
 * Each part is Strong, Some or None, with one reason. No number is ever shown for a part. Cards say "Strong on 4 of 5"
 * and name the weaker parts. A list orders hiring now first (an open role in the member's function), then by the count of
 * Strong parts, then Timing, then Way in (oppRank). A skip always sinks.
 *
 * Three kinds of fact: Confirmed (the company's own site, a posting, a seat on file: with its source and day), Likely
 * (what Merlin reads into it, always worded as likely) and Not known yet (each with the one step that finds out).
 *
 * Skip advice (never shown as open): a full-time leader holds the member's function, a fractional still holds the seat,
 * the company is over the ideal client's revenue ceiling, or the member works there or did in the last 12 months.
 *
 * Pure: no I/O, relative imports only. Reads only what the member can already see (a locked cell is locked here too).
 */
import { daysSince } from "./localDay";
import { companyHiringNow } from "./openNow";
import { byWork, openRoleSay, type RoleWork } from "./roleWork";
import { linkless } from "./noLink";
import { ICP_KEYS, ICP_WORDS, fitCountWords, practiceFit, type FitFacts } from "./idealClient";
import { GTM_FUNCTIONS as GTM_FNS, RN_EMPLOYEES, RN_REVENUE } from "./tableFields";
import type { ClientMark, CompanyRec, EngagementRec, Icp, IcpKey } from "./tableTypes";
import type { RadarKind, RadarRow } from "./radar/types";
import { KNOWN_DAYS, checkedWords, isFullTimeLead, leadsReadAt, websiteSourceWords, type LeadLine } from "./leaders/types";
import type { MemberProof } from "./outreachStory";
import { closestCase, proofFitLine } from "./evidence/closest";
import { workOn } from "./evidence/onRecord";
import { fnWord, leaderStatus, rolesInFn } from "./read/leaderStatus";
import { isLeadOpening, roleClass, roleGeoOk } from "./roleLevel";
import type { CompanyCareers } from "./read/careers";
import { isRecruiterTitle } from "./oppKind";
import { knowTie, openRoleSeat, type Move } from "./moves";
import { peerAct } from "./paths/ties";
import { seatGoing, seatUndated } from "./seatNow";

export type OppLevel = "Strong" | "Some" | "None";
export type OppPartKey = "fit" | "need" | "timing" | "way" | "why";
export const OPP_PARTS: readonly OppPartKey[] = ["fit", "need", "timing", "way", "why"];
export const OPP_LABEL: Record<OppPartKey, string> = { fit: "Fit", need: "Need", timing: "Timing", way: "Way in", why: "Why you" };
/** What each part asks, for the evidence screen's row. */
export const OPP_ASKS: Record<OppPartKey, string> = {
  fit: "Inside your ideal client limits",
  need: "A seat in your function is open",
  timing: "A signal in the last 30 days",
  way: "A warm tie to who decides",
  why: "A past seat like this one",
};
export const OPP_HOW =
  "Merlin checks five things: fit, need, timing, your way in and why you. Each is Strong, Some or None, from facts on file. Confirmed facts come from the company's own site, a job posting or a seat on file. Likely is Merlin's reading of them. Not known yet lists what would change the call.";

export interface OppPart {
  key: OppPartKey;
  label: string;
  level: OppLevel;
  reason: string;
}
export interface OppFact {
  text: string;
  /** Confirmed: where it comes from, with its day when there is one ("From the job posting, Nov 24"). */
  source?: string;
  /** Not known yet: the one step that finds out. */
  step?: string;
}
export type OppSkipWhy = "filled" | "held" | "limit" | "yours";
export interface OppSkip {
  why: OppSkipWhy;
  head: string;
  line: string;
}
export type OppNextKind = "follow" | "write" | "intro" | "holder" | "buyer" | "role" | "founder";
export interface OppNext {
  kind: OppNextKind;
  head: string;
  line: string | null;
  label: string;
}

/** The way in as every page can say it (a move's Way, the company page's best route, a Companies row). */
export type OppWay =
  | { kind: "know"; name: string; title?: string | null; decides: boolean; warm: boolean; met: boolean; history?: string | null }
  | { kind: "intro"; name: string; target?: string | null; warm: boolean; history?: string | null; /** They hold a seat there now: written to as a peer, never asked for an introduction (lib/paths/ties.ts). */ now?: boolean; /** Held a seat there with no dates on file (lib/seatNow.ts): past in the words, and still a peer, never asked for an introduction. */ undated?: true; /** With `now` or `undated`: the member has been in touch with them. */ touched?: boolean; /** The evidence says they can introduce the member (lib/paths/ties.ts canIntroduce). */ knows?: boolean; /** Only connected on LinkedIn, never in touch: greeted, never asked for an introduction. */ hello?: boolean }
  /** `connected`: the fractional is a member on Merlin now, so a message reaches them. */
  /**
   * `fn`: the function of the seat they held. `unrelated`: that function is far from the member's (an HR seat for a Sales
   * member), so the fractional is a weak way in (owner, Dec 21, 2026): never Some, and ranked as no path.
   */
  | { kind: "holder"; name: string | null; connected: boolean; fn?: string | null; unrelated?: true; now?: boolean; undated?: true; /** With `now` or `undated`: the member has been in touch with them (lib/paths/ties.ts peerAct). */ touched?: boolean }
  | { kind: "buyer"; name: string | null; title?: string | null }
  | { kind: "role"; title?: string | null; /** Fractional, interim, contract or full-time (lib/roleWork.ts). */ work?: RoleWork | null; /** The role has no link to show (lib/noLink.ts). */ noLink?: true }
  | { kind: "none" };

export interface OppIn {
  c: Pick<CompanyRec, "id" | "cells" | "engagements"> & Partial<Pick<CompanyRec, "leads" | "funding" | "hidden">> & { careers?: CompanyCareers | null };
  /** The company's facts as the fit reads them (app/post/model.ts coFitFacts). */
  facts: FitFacts;
  /** The company's Crystal Ball row for the member, when it has one. */
  row: Pick<RadarRow, "kinds" | "sigs" | "band"> | null;
  way: OppWay;
  me: { function: string | null; icp?: Icp | null; proof?: MemberProof | null; clients?: ClientMark[] | null };
  /** The name the member may see, else null: a locked company reads "This company". */
  name: string | null;
  now: number;
  /** The member's time zone, where the browser can't say (the server): days are counted there. */
  tz?: string;
}

export interface Opportunity {
  parts: OppPart[];
  strong: number;
  /** "Strong on 4 of 5". */
  summary: string;
  /** "Weaker on timing and why you", or null with five Strong. */
  weaker: string | null;
  skip: OppSkip | null;
  confirmed: OppFact[];
  likely: OppFact[];
  unknown: OppFact[];
  next: OppNext;
  /** Hiring now: an open role posted in the member's function (a seat on file, or Crystal Ball's open role signal). */
  hiring: boolean;
  /** For ordering only, never shown: more is better. */
  order: number;
  /** A potential leadership need on file (leaderNeedOf), else null. */
  leaderNeed?: LeaderNeed | null;
}

const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LEVEL_RANK: Record<OppLevel, number> = { Strong: 2, Some: 1, None: 0 };
const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const nameKey = (v: string) => v.normalize("NFKD").toLowerCase().replace(/[^a-z]+/g, " ").trim();
/** A day or month on file ("2026-11", "2026-11-24") as a time, the month's first day for a bare month. Null when it is neither. */
function dayMs(v: string | null | undefined): number | null {
  if (!v || !/^\d{4}(-\d{2}){0,2}/.test(v)) return null;
  const iso = v.length === 4 ? `${v}-01-01` : v.length === 7 ? `${v}-01` : v.slice(0, 10);
  const ms = Date.parse(`${iso}T12:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}
/** "Nov 2026" for a month, "Nov 24" for a day (with the year when it is not this one). */
function dayWords(v: string, now: number): string {
  if (v.length === 4) return v;
  const mo = MONTHS[Number(v.slice(5, 7)) - 1] ?? "";
  if (v.length === 7) return `${mo} ${v.slice(0, 4)}`;
  return checkedWords(`${v.slice(0, 10)}T12:00:00Z`, new Date(now));
}
function agoWords(ms: number, now: number, tz?: string): string {
  const d = daysSince(new Date(ms).toISOString().slice(0, 10), now, tz) ?? 0;
  if (d === 0) return "today";
  if (d === 1) return "1 day ago";
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  return `${Math.round(d / 30)} months ago`;
}
/** The member's function when it names one (never the catch-alls). */
export const oppFn = (fn: string | null | undefined): string | null => (fn && fn !== "Other" && fn !== "Executive" ? fn : null);

/* ---------- the seat's state: what is open, held or filled ---------- */

export interface SeatState {
  /**
   * A leadership opening in the member's function (lib/roleLevel.ts: a lead-level title, still listed, where they work).
   * With no function named, any open role. A supporting hire (an AE, an SDR) is never this: it is in `support`.
   */
  open: EngagementRec | null;
  /** Supporting hires in the member's function: individual contributor roles still listed, where they work. */
  support: EngagementRec[];
  /** Several supporting hires lately with no leader in the function on file (leaderNeedOf), or null. */
  need: LeaderNeed | null;
  /** A full-time leader in the member's function, on file and still current. */
  lead: LeadLine | null;
  /** The lead is from a read older than KNOWN_DAYS: not known to be current. */
  leadStale: boolean;
  /** A fractional seat in the member's function that someone still holds (not the member's own). */
  held: EngagementRec | null;
  /** A seat in the member's function that ended, newest first. */
  ended: EngagementRec | null;
  /** The member's own seat here: still going, or ended in the last 12 months. */
  mine: "current" | "recent" | "undated" | null;
  /** A team or leadership page was read in the last KNOWN_DAYS. */
  teamRead: boolean;
}
const isEnded = (e: EngagementRec, now: number) => {
  const status = cellV(e.cells.status);
  if (status === "Ended" || status === "Closed") return true;
  const end = dayMs(cellV(e.cells.end));
  return end !== null && end < now - 31 * DAY;
};
const hasHolder = (e: EngagementRec) => {
  const op = e.cells.operator as { s: string } | undefined;
  return !!op && (op.s === "value" || op.s === "locked");
};
export function seatState(x: Pick<OppIn, "c" | "me" | "now">): SeatState {
  const fn = oppFn(x.me.function);
  const engs = x.c.engagements ?? [];
  const inFn = (e: EngagementRec) => !fn || cellV(e.cells.function) === fn;
  // Need from an open role at a company hiring now: never a talent network's call (lib/oppKind.ts).
  const roles = byWork(engs.filter((e) => companyHiringNow(e, x.now) && !e.yours && !isRecruiterTitle(cellV(e.cells.role))));
  const countries = x.me.icp?.countries ?? null;
  // A leader's opening only (owner, Dec 21, 2026): an Account Executive posting is a supporting signal, never the need.
  const open = (fn ? roles.find((e) => inFn(e) && isLeadOpening(e, x.now, countries)) : roles[0]) ?? null;
  const support = fn ? roles.filter((e) => inFn(e) && roleClass(e, x.now) !== "lead" && roleClass(e, x.now) !== "expired" && roleGeo(e, countries)) : [];
  const seats = engs.filter((e) => !openRoleSeat(e) && !e.yours && !!fn && inFn(e));
  const held = seats.find((e) => !isEnded(e, x.now) && seatGoing(e) && hasHolder(e)) ?? null;
  const ended = seats.filter((e) => isEnded(e, x.now)).sort((a, b) => (cellV(b.cells.end) ?? "").localeCompare(cellV(a.cells.end) ?? ""))[0] ?? null;
  const leads = x.c.leads ?? null;
  const line = fn && leads ? leads.fns.find((l) => l.fn === fn && isFullTimeLead(l)) ?? null : null;
  const readMs = leads ? Date.parse(leadsReadAt(leads)) : NaN;
  const fresh = !!line && (line.how === "members" || (Number.isFinite(readMs) && x.now - readMs <= KNOWN_DAYS * DAY));
  let mine: SeatState["mine"] = null;
  for (const e of engs) {
    if (!e.yours || openRoleSeat(e)) continue;
    // Their own seat with no dates is past (lib/seatNow.ts), and they may still be there: set aside, never called a client now.
    if (seatUndated(e)) mine ??= "undated";
    else if (!isEnded(e, x.now)) mine = "current";
    else if (mine !== "current") {
      const end = dayMs(cellV(e.cells.end));
      if (end !== null && x.now - end <= 365 * DAY) mine = "recent";
    }
  }
  if (!mine && (x.me.clients ?? []).some((m) => m.id === x.c.id && m.current)) mine = "current";
  const teamMs = leads?.teamAt ? Date.parse(leads.teamAt) : NaN;
  const base = { open, support, need: null, lead: fresh ? line : null, leadStale: !!line && !fresh, held, ended, mine, teamRead: Number.isFinite(teamMs) && x.now - teamMs <= KNOWN_DAYS * DAY };
  return { ...base, need: fn && !open ? leaderNeedOf(x, fn, base) : null };
}

const roleGeo = (e: EngagementRec, countries: readonly string[] | null) => roleGeoOk(cellV(e.cells.role), countries);

/** Supporting hires that make a leadership need: this many in the function, opened in the last LEADER_NEED_DAYS. */
export const LEADER_NEED_MIN = 3;
export const LEADER_NEED_DAYS = 60;
/**
 * A potential leadership need, only on evidence on file: LEADER_NEED_MIN or more supporting hires in the function opened
 * in the last LEADER_NEED_DAYS, and no leader in the function on file (no leader on the team page or from members, no
 * person on file with a leader's title, no fractional still in the seat). Its lines say only those facts:
 * "3 Sales roles opened since Oct 2", "No Sales leader on file". Never a reason Merlin cannot see (never "founder-led").
 */
export interface LeaderNeed {
  /** The supporting roles counted. */
  roles: number;
  /** The earliest of their days (YYYY-MM-DD) and the newest. */
  since: string;
  newest: string;
  /** "3 Sales roles opened since Oct 2" and "No Sales leader on file". */
  lines: [string, string];
}
export function leaderNeedOf(x: Pick<OppIn, "c" | "now">, fn: string, s: Pick<SeatState, "support" | "lead" | "leadStale" | "held">): LeaderNeed | null {
  if (s.lead || s.leadStale || s.held) return null;
  const days = s.support
    .map((e) => (e.posted ?? e.opened ?? e.openedAt ?? "").slice(0, 10))
    .filter((d) => {
      const ms = dayMs(d);
      return ms !== null && ms <= x.now + DAY && x.now - ms <= LEADER_NEED_DAYS * DAY;
    })
    .sort();
  if (days.length < LEADER_NEED_MIN) return null;
  const st = leaderStatus({ fn, c: { ...x.c, people: (x.c as { people?: CompanyRec["people"] }).people ?? [] }, now: x.now });
  if (st.state === "has") return null;
  const since = days[0];
  return { roles: days.length, since, newest: days[days.length - 1], lines: [`${days.length} ${fn} roles opened since ${dayWords(since, x.now)}`, `No ${fn} leader on file`] };
}

/** The company's revenue is more than one band over the highest the ideal client names: a hard limit, never a near miss. */
export function overCeiling(icp: Icp | null | undefined, facts: FitFacts): boolean {
  const want = (icp?.revenue ?? []).map((v) => RN_REVENUE.indexOf(v)).filter((k) => k >= 0);
  const have = (facts.revenue ?? []).map((v) => RN_REVENUE.indexOf(v)).filter((k) => k >= 0);
  if (!want.length || !have.length) return false;
  return Math.min(...have) > Math.max(...want) + 1;
}

/* ---------- skip advice ---------- */

export const SKIP_TAB = "Merlin says skip";
export const SKIP_WATCH = "Watch instead";
const besideOf = (x: Pick<OppIn, "row">) => (x.row?.sigs ?? []).find((g) => g.beside) ?? null;
export function skipOf(x: OppIn, s: SeatState = seatState(x)): OppSkip | null {
  const fn = oppFn(x.me.function);
  const who = x.name ?? "This company";
  const whose = x.name ? `${x.name}'s` : "This company's";
  if (s.mine === "current") return { why: "yours", head: `${who} is already your client. Skip for now.`, line: "Merlin will tell you when something new happens there." };
  if (s.mine === "recent") return { why: "yours", head: `You worked with ${x.name ?? "this company"} in the last 12 months. Skip for now.`, line: "Merlin will tell you when something new happens there." };
  if (s.mine === "undated") return { why: "yours", head: `You held a seat at ${x.name ?? "this company"}. Skip for now.`, line: "Merlin will tell you when something new happens there." };
  if (overCeiling(x.me.icp, x.facts)) return { why: "limit", head: `${who} is over your revenue limit. Skip for now.`, line: "Merlin will tell you if the revenue on file changes." };
  // A posted role in the member's function is a confirmed need, whoever leads the function.
  if (s.open) return null;
  // So is a leader building the team: full-time roles posted under them (lib/read/theRead.ts, matrix rows leader-*).
  if (fn && teamRoles(x, fn).length) return null;
  // Nor is a taken seat the end of it when a dated change makes work beside whoever holds it (lib/radar/match.ts workBeside, RN_NEED).
  if (besideOf(x)) return null;
  if (s.lead && fn) {
    const since = dayMs(s.lead.since);
    const just = since !== null && x.now - since <= 120 * DAY && (s.lead.since ?? "").length >= 7;
    const what = s.lead.how === "members" && s.lead.role ? `a full-time ${s.lead.role}` : `a full-time ${fnWord(fn)} leader`;
    return { why: "filled", head: `${who} ${just ? "just hired" : "has"} ${what}. Skip for now.`, line: "Merlin will tell you if the seat opens again." };
  }
  if (s.held && fn) return { why: "held", head: `${whose} fractional ${fn} seat is still held. Skip for now.`, line: "Merlin will tell you if the seat opens again." };
  return null;
}

/* ---------- the five parts ---------- */

const NEED_STRONG: readonly RadarKind[] = ["role", "seat", "gap", "departure"];

function fitPart(x: OppIn): OppPart {
  const p = practiceFit(x.me.icp, x.facts);
  const say = (k: IcpKey) => ICP_WORDS[k].say;
  const asked = ICP_KEYS.filter((k) => p.parts[k] !== undefined);
  const missed = asked.filter((k) => p.parts[k] === false);
  const ind = x.facts.industries?.[0] ?? null;
  const size = x.facts.employees?.[0] ?? null;
  const what = [ind, size ? `${size} people` : null].filter(Boolean).join(", ");
  // One story (owner, Dec 16, 2026): the Fit part opens with the very count the fit ring shows ("6 of 9 parts match"),
  // from the same practiceFit, so the two never read as two explanations.
  const count = fitCountWords({ matched: p.matched, known: p.known ? 1 : 0, asked: p.asked });
  const part = (level: OppLevel, reason: string): OppPart => ({ key: "fit", label: OPP_LABEL.fit, level, reason: p.asked && p.known ? `${count}. ${reason}` : reason });
  if (!p.asked) return part("None", "Your ideal client is not set yet.");
  if (!p.known) return part("None", "Nothing your ideal client asks is on file here.");
  if (!missed.length && !p.unknown.length) return part("Strong", `${what ? `${what}. ` : ""}Inside every limit you set.`);
  if (!missed.length) return part("Some", `Not on file: ${p.unknown.map(say).join(", ")}.`);
  // One band off on size or revenue is a near miss, never a plain miss.
  const near = (k: IcpKey, list: readonly string[]) => {
    const want = ((x.me.icp as unknown as Record<string, string[] | undefined>)?.[k] ?? []).map((v) => list.indexOf(v)).filter((n) => n >= 0);
    const have = (x.facts[k] ?? []).map((v) => list.indexOf(v)).filter((n) => n >= 0);
    return want.length > 0 && have.length > 0 && have.some((h) => want.some((w) => Math.abs(h - w) === 1));
  };
  if (missed.length === 1 && ((missed[0] === "revenue" && near("revenue", RN_REVENUE)) || (missed[0] === "employees" && near("employees", RN_EMPLOYEES))))
    return part("Some", `One band outside your limit on ${say(missed[0])}.`);
  return part("None", `Outside your limit on ${missed.map(say).join(" and ")}.`);
}

function needPart(x: OppIn, s: SeatState, skip: OppSkip | null): OppPart {
  const fn = oppFn(x.me.function);
  const part = (level: OppLevel, reason: string): OppPart => ({ key: "need", label: OPP_LABEL.need, level, reason });
  const kinds = x.row?.kinds ?? [];
  if (skip?.why === "filled") return part("None", `They have a full-time ${fnWord(fn!)} leader.`);
  if (skip?.why === "held") return part("None", `A fractional still holds the ${fn} seat.`);
  if (s.open) {
    const role = cellV(s.open.cells.role);
    return part("Strong", role ? `An open ${role} role is ${linkless(s.open) ? "listed" : "posted"}.` : `An open ${fn ? `${fn} ` : ""}role is posted.`);
  }
  // Several supporting hires and no leader on file: a potential leadership need, said only from what is on file.
  if (s.need) return part("Strong", `${s.need.lines[0]}. ${s.need.lines[1]}.`);
  // A supporting hire alone (an AE, an SDR) is a sign the function grows, never a leader's opening.
  if (s.support.length && fn) {
    const t = cellV(s.support[0].cells.role);
    return part("Some", s.support.length === 1 && t ? `${upper(t)} role posted. Not a leadership role.` : `${s.support.length} ${fn} roles posted. None at leadership level.`);
  }
  const team = fn ? teamRoles(x, fn) : [];
  if (team.length) return part("Some", team.length === 1 ? `Hiring ${/^[aeiou]/i.test(team[0].title) ? "an" : "a"} ${team[0].title} on their careers page.` : `Hiring ${team.length} full-time ${fn} roles on their careers page.`);
  const filled = !!s.lead || !!s.held;
  if (!filled && s.ended && fn) {
    const end = cellV(s.ended.cells.end);
    const when = end && dayMs(end) !== null ? ` in ${dayWords(end, x.now)}` : "";
    return part("Strong", `A fractional ${fn} seat ended${when}. No replacement is on file.`);
  }
  if (!filled && kinds.includes("gap")) return part("Strong", `No ${fn ? `${fn} ` : ""}leader is on the team page.`);
  if (!filled && kinds.includes("departure")) return part("Strong", `${fn === "Executive" ? "No longer lists its CEO." : `The ${fn ? `${fn} ` : ""}leader is no longer on the team page.`} No new one is on file.`);
  const soft = besideOf(x) ?? (x.row?.sigs ?? []).find((g) => !NEED_STRONG.includes(g.kind)) ?? (x.row?.sigs ?? [])[0];
  if (soft) return part("Some", `${upper(soft.line.split(" · ")[0].replace(/\.$/, ""))}.`);
  const other = [...new Set((x.c.engagements ?? []).filter((e) => !openRoleSeat(e) && !e.yours).map((e) => cellV(e.cells.function)).filter((f): f is string => !!f && f !== fn))];
  if (other.length) return part("None", `Only a past fractional ${other[0]} hire is on file.`);
  return part("None", "No sign of a need is on file yet.");
}
/** Full-time roles in the function on the company's own careers page, not the leader's seat. */
const teamRoles = (x: OppIn, fn: string) => rolesInFn(x.c.careers, fn).filter((r) => !r.lead);
const upper = (t: string) => t.replace(/^./, (c) => c.toUpperCase());

/** The newest dated signal: an open role's posting day, a seat's end, a Crystal Ball signal's day (or the day Merlin first saw it). */
function newest(x: OppIn, s: SeatState): { ms: number; what: string; month: string | null } | null {
  let best: { ms: number; what: string; month: string | null } | null = null;
  const take = (v: string | null | undefined, what: string) => {
    let ms = dayMs(v);
    // Known only by its month: it counts from the month's last day, never later than today, as in Crystal Ball (sigRuleAge).
    if (ms !== null && v!.length === 7 && ms <= x.now) ms = Math.min(x.now, Date.UTC(Number(v!.slice(0, 4)), Number(v!.slice(5, 7)), 0, 12));
    // A month on file is said as the month ("in Nov 2026"), never as a count of days it cannot know.
    if (ms !== null && ms <= x.now + DAY && (!best || ms > best.ms)) best = { ms, what, month: v!.length <= 7 ? v! : null };
  };
  if (s.open) take(s.open.posted ?? s.open.opened, "The role was posted");
  if (!s.open && s.need) take(s.need.newest, "The newest role was posted");
  if (s.ended && !s.lead && !s.held) take(cellV(s.ended.cells.end), "The seat ended");
  // A signal on a month's 1st stands for the month. A job's posting day is its own.
  for (const g of x.row?.sigs ?? []) take(g.at ? (g.kind !== "role" && g.at.slice(8, 10) === "01" ? g.at.slice(0, 7) : g.at) : g.seen, g.at ? "The newest signal is from" : "Merlin first saw the signal");
  return best;
}
function timingPart(x: OppIn, s: SeatState): OppPart {
  const part = (level: OppLevel, reason: string): OppPart => ({ key: "timing", label: OPP_LABEL.timing, level, reason });
  const n = newest(x, s);
  if (!n) {
    const still = (x.row?.sigs ?? []).find((g) => g.ongoing && g.checked);
    if (still) return part("Some", `Still true as of ${dayWords(still.checked!, x.now)}. No dated event.`);
    return part("None", "No dated signal is on file.");
  }
  const age = (x.now - n.ms) / DAY;
  const words = n.month ? `${n.what}${/ from$/.test(n.what) ? "" : " in"} ${dayWords(n.month, x.now)}.` : `${n.what} ${agoWords(n.ms, x.now, x.tz)}.`;
  if (age <= 30) return part("Strong", words);
  if (age <= 90) return part("Some", words);
  return part("None", "Nothing new in the last 90 days.");
}

function wayPart(x: OppIn): OppPart {
  const part = (level: OppLevel, reason: string): OppPart => ({ key: "way", label: OPP_LABEL.way, level, reason });
  const w = x.way;
  const title = (t: string | null | undefined) => (t ? `, ${t}` : "");
  switch (w.kind) {
    case "know":
      if (w.decides && w.warm && w.met) return part("Strong", `You know ${w.name}${title(w.title)}, who decides.`);
      if (w.decides) return part("Some", w.met ? `You know ${w.name}${title(w.title)}, not closely.` : `${w.name}${title(w.title)} and you have never been in touch.`);
      return part("Some", `You know ${w.name}${title(w.title)}. Who decides is one step on.`);
    case "intro":
      if (w.now || w.undated) return part("Some", w.now ? `${w.name} works there now.` : `${w.name} held a seat there.`);
      if (w.hello) return part("Some", `You're connected with ${w.name} on LinkedIn.`);
      return part("Some", w.knows ? `${w.name} can introduce you${w.target ? ` to ${w.target}` : ""}.` : `${w.name} may know who to talk to there.`);
    case "holder":
      if (w.unrelated) return part("None", `${w.name ?? "A fractional"} held a ${w.fn ?? "different"} seat there, far from your function.`);
      return part("Some", w.name ? `${w.name} ${w.now ? "holds a seat there now" : "held a seat there"}.` : "A fractional who held a seat there is on file.");
    case "buyer":
      return part("Some", w.name ? `${w.name}${title(w.title)} decides. No tie to them yet.` : "Who decides is on file. No tie to them yet.");
    case "role":
      return part("Some", w.noLink ? "An open role to ask about. No person yet." : "A posting to reply to. No person yet.");
    default:
      return part("None", "No path yet. A first note with no introduction.");
  }
}

function whyPart(x: OppIn): OppPart {
  const part = (level: OppLevel, reason: string): OppPart => ({ key: "why", label: OPP_LABEL.why, level, reason });
  const fn = oppFn(x.me.function);
  const ind = x.facts.industries?.[0] ?? null;
  const size = x.facts.employees?.[0] ?? null;
  const past = [...(x.me.proof?.seats ?? []), ...(x.me.proof?.cases ?? [])];
  if (!past.length) return part("None", "No past seat is on file for you.");
  // The member's closest proof (lib/evidence/closest.ts): a ready case with its result that reads Same or Close here.
  // Same counts as Strong, Close as Some, and the line says the result in the member's own numbers.
  const top = closestCase(x.me.proof?.cases, { industry: ind, size, revenue: x.facts.revenue?.[0] ?? null, motion: x.facts.motion?.[0] ?? null, work: () => workOn(x.c, x.now) });
  if (top?.label === "Same") return part("Strong", `${proofFitLine(top)}.`);
  let best = 0;
  let bi = false;
  let bs = false;
  for (const p of past) {
    const i = !!ind && p.industry === ind;
    const z = !!size && p.size === size;
    const f = !!fn && p.fn === fn;
    const n = Number(i) * 2 + Number(z) + Number(f);
    if (i && z && f) return part("Strong", `You held a ${fn} seat in ${ind} at this size.`);
    if ((i || z) && n > best) (best = n), (bi = i), (bs = z);
  }
  if (top) return part("Some", `${proofFitLine(top)}.`);
  if (bi && bs) return part("Some", `You worked in ${ind} at this size, in another function.`);
  if (bi) return part("Some", `You worked in ${ind}, at a different size.`);
  if (bs) return part("Some", `You worked at this size${ind ? `, not in ${ind}` : ""}.`);
  return part("None", ind ? `No ${ind} seat is on file for you.` : "No seat like this one is on file for you.");
}

/* ---------- the three kinds of fact ---------- */

function factsOf(x: OppIn, s: SeatState, parts: OppPart[]): { confirmed: OppFact[]; likely: OppFact[]; unknown: OppFact[] } {
  const fn = oppFn(x.me.function);
  const who = x.name ?? "This company";
  const whoMid = x.name ?? "this company";
  const confirmed: OppFact[] = [];
  const likely: OppFact[] = [];
  const unknown: OppFact[] = [];
  const dated = (src: string, day: string | null | undefined) => (day && dayMs(day) !== null ? `${src}, ${dayWords(day, x.now)}` : src);
  if (s.open) {
    const role = cellV(s.open.cells.role);
    const day = s.open.posted ?? s.open.opened ?? null;
    const scan = s.open.source === "Demand scan" || !!s.open.posted;
    confirmed.push({ text: role ? `An open ${role} role is ${linkless(s.open) ? "listed" : "posted"}.` : `An open ${fn ? `${fn} ` : ""}role is ${linkless(s.open) ? "listed" : "posted"}.`, source: dated(linkless(s.open) ? "From the job listing" : scan ? "From the job posting" : "From a member's report", day) });
  }
  if (!s.open && s.need) confirmed.push({ text: `${s.need.lines[0]}.`, source: dated("From the job postings", s.need.newest) });
  const leads = x.c.leads ?? null;
  if (s.lead && fn) confirmed.push({ text: `A full-time ${fnWord(fn)} leader is on the team.`, source: s.lead.how === "members" ? "From members who know the company" : websiteSourceWords(leads ? leadsReadAt(leads) : null, new Date(x.now)) });
  else if (fn && (x.row?.kinds ?? []).includes("gap") && s.teamRead) confirmed.push({ text: `No ${fn} leader is on the team page.`, source: websiteSourceWords(leads?.teamAt, new Date(x.now)) });
  if (s.held && fn) confirmed.push({ text: `A fractional holds the ${fn} seat now.`, source: "From seats on file" });
  else if (s.ended && fn) {
    const end = cellV(s.ended.cells.end);
    confirmed.push({ text: `A fractional ${fn} seat ended${end && dayMs(end) !== null ? ` in ${dayWords(end, x.now)}` : ""}.`, source: "From seats on file" });
  }
  const raise = (x.c.funding as { raises?: { on: string; amount: string; source: string }[] } | undefined)?.raises?.[0];
  if (raise && dayMs(raise.on) !== null && x.now - dayMs(raise.on)! <= 365 * DAY) confirmed.push({ text: `${who} raised ${raise.amount}.`, source: dated(`From an ${raise.source}`, raise.on) });
  if (x.way.kind === "know") confirmed.push({ text: `${x.way.name}${x.way.title ? `, ${x.way.title},` : ""} is in your own contacts.`, source: "From your own files" });

  const need = parts.find((p) => p.key === "need")!;
  const band = x.row?.band ?? null;
  if (!s.open && need.level !== "None" && x.row) {
    likely.push({ text: band === "High" ? `${who} is likely to bring in ${fn ? `${fn} ` : ""}help soon.` : `${who} likely needs ${fn ? `${fn} ` : ""}help in the coming months.` });
  }
  if (s.open && !s.lead && fn) likely.push({ text: `${who} likely has no full-time ${fnWord(fn)} leader.` });
  if (s.leadStale && fn) likely.push({ text: `${who} likely still has a full-time ${fnWord(fn)} leader.` });

  if (x.way.kind === "none" || x.way.kind === "role" || x.way.kind === "holder") unknown.push({ text: `Who decides at ${whoMid}.`, step: fn ? `Search LinkedIn for their ${fn} leader` : "Search LinkedIn for who decides" });
  if (x.way.kind === "know" && !x.way.decides) unknown.push({ text: `Whether ${first(x.way.name)} knows who decides.`, step: `Ask ${first(x.way.name)}` });
  if (fn && !s.lead && !s.teamRead) unknown.push({ text: `Whether ${whoMid} has a full-time ${fnWord(fn)} leader.`, step: "Check their team page" });
  const p = practiceFit(x.me.icp, x.facts);
  if (p.asked && p.unknown.length) unknown.push({ text: `${upper(p.unknown.map((k) => ICP_WORDS[k].say).join(", "))}: not on file.`, step: "Add it if you know it" });
  if (!(x.me.proof?.seats ?? []).length && !(x.me.proof?.cases ?? []).length) unknown.push({ text: "Your own past seats.", step: "Add a seat you held" });
  return { confirmed: confirmed.slice(0, 4), likely: likely.slice(0, 2), unknown: unknown.slice(0, 3) };
}

/* ---------- the next step, by way in ---------- */

export function nextOf(x: Pick<OppIn, "way" | "name" | "c">): OppNext {
  const who = x.name ?? "this company";
  const w = x.way;
  switch (w.kind) {
    case "know": {
      const f = first(w.name);
      // Knows who decides: a word with them. Never "ask Sam for an intro to Sam".
      if (w.decides) return { kind: w.met ? "follow" : "write", head: `${w.name} decides at ${who}.`, line: w.history ?? null, label: w.met ? `Follow up with ${f}` : `Write to ${f}` };
      return { kind: "intro", head: `${w.name} works at ${who}.`, line: w.history ?? null, label: `Ask ${f} for an intro` };
    }
    case "intro": {
      const f = first(w.name);
      if (w.now || w.undated) return { kind: "holder", head: w.now ? `${w.name} works at ${who} now.` : `${w.name} held a seat at ${who}.`, line: w.history ?? null, label: peerAct(f, w.touched) };
      if (w.hello) return { kind: "holder", head: `You're connected with ${w.name} on LinkedIn.`, line: w.history ?? null, label: peerAct(f, false) };
      if (w.target && nameKey(w.target) === nameKey(w.name)) return { kind: "follow", head: `${w.name} decides at ${who}.`, line: w.history ?? null, label: `Follow up with ${f}` };
      return { kind: "intro", head: w.knows ? `${w.name} can introduce you to ${who}.` : `${w.name} may know who to talk to at ${who}.`, line: w.history ?? null, label: `Ask ${f}` };
    }
    case "holder":
      if (w.name && (w.now || w.undated)) return { kind: "holder", head: w.now ? `${w.name} holds a seat at ${who} now.` : `${w.name} held a seat at ${who}.`, line: w.connected ? `${first(w.name)} is on Merlin now.` : null, label: peerAct(first(w.name), w.touched) };
      return w.name
        ? { kind: "holder", head: `${w.name} held a seat at ${who}.`, line: w.connected ? `${first(w.name)} is on Merlin now.` : null, label: `Ask ${first(w.name)} about ${x.name ?? "the company"}` }
        : { kind: "holder", head: `A fractional held a seat at ${who}.`, line: null, label: "Ask who held it" };
    case "buyer":
      return { kind: "buyer", head: w.name ? `${w.name} decides at ${who}.` : `Who decides at ${who} is on file.`, line: "A first note, from confirmed facts only.", label: w.name ? `Write to ${first(w.name)}` : "Write to who decides" };
    case "role":
      if (w.noLink) return { kind: "role", head: `${x.name ?? "This company"} has ${openRoleSay(w.title, w.work)}.`, line: null, label: "Ask about the role" };
      return { kind: "role", head: `${x.name ?? "This company"} posted ${openRoleSay(w.title, w.work)}.`, line: null, label: "Reply to the posting" };
    default:
      return { kind: "founder", head: `No warm path into ${who} yet.`, line: "A first note, from confirmed facts only.", label: "Write to the founder" };
  }
}

/* ---------- all of it ---------- */

export function opportunity(x: OppIn): Opportunity {
  const s = seatState(x);
  const skip = skipOf(x, s);
  const parts = [fitPart(x), needPart(x, s, skip), timingPart(x, s), wayPart(x), whyPart(x)];
  const strong = parts.filter((p) => p.level === "Strong").length;
  // Hiring now is a leader's opening (lib/roleLevel.ts). Crystal Ball's role signal alone counts only with no function named.
  const hiring = !!s.open || (!oppFn(x.me.function) && !!x.row?.kinds.includes("role"));
  const weak = parts.filter((p) => p.level !== "Strong").map((p) => p.label.toLowerCase());
  const lv = (k: OppPartKey) => LEVEL_RANK[parts.find((p) => p.key === k)!.level];
  return {
    parts,
    strong,
    summary: `Strong on ${strong} of ${parts.length}`,
    // A sentence, never a lowercase fragment (owner, Dec 21, 2026): "Weaker on fit, need, timing and way in".
    weaker: weak.length ? `Weaker on ${weak.length === 1 ? weak[0] : `${weak.slice(0, -1).join(", ")} and ${weak[weak.length - 1]}`}` : null,
    skip,
    ...factsOf(x, s, parts),
    next: nextOf(x),
    hiring,
    leaderNeed: s.need,
    // Hiring now highest (owner, Dec 16, 2026): an open role in the member's function leads every company but a skip.
    order: (skip ? -100_000 : hiring ? 10_000 : 0) + strong * 100 + lv("timing") * 10 + lv("way"),
  };
}

/** Best first: hiring now (an open role in the member's function), then the count of Strong parts, then Timing, then Way in. A skipped company sinks. Stable. */
export function oppRank<T>(list: readonly T[], of: (t: T) => Pick<Opportunity, "order">): T[] {
  return list.map((t, k) => ({ t, k, o: of(t).order })).sort((a, b) => b.o - a.o || a.k - b.k).map((e) => e.t);
}

/** A move's way in (lib/moves.ts Way: the record the drafted note reads) as the evidence says it: one source for both. */
export function wayOfMove(m: Pick<Move, "way">, me?: { function: string | null } | null): OppWay {
  const w = m.way;
  if (w.kind === "know") {
    const p = w.person;
    // In a seat there now: a peer's note, never an ask for an introduction, however well the member knows them.
    if (p.seat?.now || p.seat?.undated) return { kind: "intro", name: p.name, warm: p.warmth === "Hot" || p.warmth === "Warm", ...(p.seat.now ? { now: true } : { undated: true as const }), touched: knowTie(p) !== "never" };
    const met = !p.notMet && (p.meetings > 0 || p.emails > 0 || !!p.last);
    return { kind: "know", name: p.name, title: p.title, decides: p.dm, warm: p.warmth === "Hot" || p.warmth === "Warm", met };
  }
  if (w.kind === "holder") {
    const unrelated = !!me && holderUnrelated(w.fn, me.function);
    return { kind: "holder", name: w.name, connected: !!w.member, fn: w.fn, ...(w.now ? { now: true } : w.undated ? { undated: true as const } : {}), ...(w.now || w.undated ? { touched: !!w.tie && w.tie !== "never" } : {}), ...(unrelated ? { unrelated: true as const } : {}) };
  }
  if (w.kind === "buyer") return { kind: "buyer", name: w.name, title: w.title };
  if (w.kind === "role") return { kind: "role", title: w.title, ...(w.work ? { work: w.work } : {}), ...(w.noLink ? { noLink: true as const } : {}) };
  return { kind: "none" };
}

/**
 * A fractional who held a seat in a function far from the member's: neither is go-to-market, or only one is (an HR,
 * finance or engineering seat for a Sales member). Two go-to-market functions sit close (Sales and RevOps, Marketing).
 */
export function holderUnrelated(seatFn: string | null | undefined, memberFn: string | null | undefined): boolean {
  const a = oppFn(seatFn ?? null);
  const b = oppFn(memberFn ?? null);
  if (!a || !b || a === b) return false;
  return !(GTM_FNS.includes(a) && GTM_FNS.includes(b));
}
