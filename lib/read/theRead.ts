/**
 * The read: the story of one company for one member, in four labeled lines, each with where it comes from and how sure
 * it is (owner, Dec 16, 2026: "the UI needs to quickly be intuitive to tell you exactly what this story is that I've had
 * to leave the platform to figure out").
 *
 *   Situation         who leads the member's function (lib/read/leaderStatus.ts) and what the company is hiring, by name
 *   Likely need       the strategy matrix's answer (lib/read/matrix.ts)
 *   Who to approach   the function's leader when one is in place, else the founder or CEO; with the warm path if any
 *   Your angle        the member's own case or seat closest to that need
 *
 * The same read is behind the company page's card, Home's recommendation line, the Need tooltip, the drafted note
 * (readDraft, lib/outreachStory.ts) and the connector (get_company, find_clients, todays_moves, draft_outreach,
 * prep_meeting). Every open role is named with its day and its link where the member may see it (a locked company's
 * links stay locked). Nothing is invented: a line with nothing behind it says so.
 *
 * Pure: type-only imports and relative imports only.
 */
import { isTopTitle } from "../decidesTitle";
import { functionOf } from "../tableFields";
import { namesOtherCompany } from "../titleCompany";
import type { CompanyRec } from "../tableTypes";
import type { RadarRow } from "../radar/types";
import type { MemberProof, PickedProof } from "../outreachStory";
import { closestCase, resultWords } from "../evidence/closest";
import { workOn } from "../evidence/onRecord";
import type { CompanyWork } from "../evidence/match";
import type { OppWay } from "../opportunity";
import type { RouteView } from "../paths/types";
import { canIntroduce, catchUpRoute, helloRoute, metFirst, peerAct, thereNow } from "../paths/ties";
import type { CompanyCareers } from "./careers";
import { TEACHING_WORK, notALeadersSeat } from "../seniority";
import { leaderTitle, viewSaysFirst } from "./careers";
import { dayWords, fnWord, leadFnOf, leaderIn, leaderStatus, tenureWords, type Confidence, type LeaderStatus } from "./leaderStatus";
import { stageOf, strategy, type Hiring, type MatrixOut, type Stage } from "./matrix";
import { sinceWords } from "../leaders/types";
import { evergreenTitle, postingOld } from "../openings";
import { isNews, openOnFile } from "../openNow";
import { roleWork, untitledRole, workOfRec, workRank, type RoleWork } from "../roleWork";
import { askLine } from "../noLink";
import { forWhom, throughAnother, type ForWhom } from "../oppKind";
import { seatCount } from "../evidence/seatCount";

export interface RoleLine {
  title: string;
  fn: string | null;
  /** Fractional, interim, contract or full-time (lib/roleWork.ts). */
  work: RoleWork | null;
  /** YYYY-MM-DD (or YYYY-MM) when known. */
  day: string | null;
  /** "posted": the board's own day; "seen": the day Merlin first saw it listed. */
  dayKind: "posted" | "seen";
  /** The posting's link, "locked" at a locked company, or null when none is on file. */
  url: string | null;
  /** A leader's seat (Head, VP, Director, Chief). */
  lead: boolean;
  /** A fractional, interim or part-time seat. */
  fractional: boolean;
  /** In the member's function, or the function whose leader they sell to. */
  mine: boolean;
  /** Listed here for somebody else (a recruiter's role for a client): in the company page's list, said as such, and never this company's own need. */
  whom?: ForWhom;
  /** Listed for more than 180 days, or an open application (lib/openings.ts): named in the list, never said as hiring now. */
  old?: true;
  /** No link to show (lib/noLink.ts): the line says who to ask, in `ask`. */
  noLink?: true;
  ask?: string;
  /** Where it is on file: the company's career page, or the weekly scan of job boards. */
  from: "careers" | "scan";
}

export interface ReadLine {
  label: "Situation" | "Likely need" | "Who to approach" | "Your angle";
  text: string;
  source: string;
  confidence: Confidence;
}

export interface Read {
  fn: string;
  leader: LeaderStatus;
  /** Every open role on file, the member's function first, newest first. */
  roles: RoleLine[];
  /** The Need tooltip: the facts behind the need in one line ("Posted Enterprise Account Executive, Dec 15. Also hiring Head of Channel Partnerships."). */
  needTip: string | null;
  hiring: Hiring;
  stage: Stage;
  strategy: MatrixOut;
  /** The card's headline: the fact, naming the company. */
  head: string;
  lines: [ReadLine, ReadLine, ReadLine, ReadLine];
  /** Who to approach, as data: a person on file, a seat with no name, or "check". */
  approach: { kind: "leader" | "founder" | "check"; name: string | null; title: string | null; personId: string | null; warm: string | null };
  /**
   * The way to the person the read names, from the page's own routes (ReadIn.routes): one person, one story. The warm
   * path to someone else there is said as the way to this person ("Ask Rowan to introduce you to Ivo"). Null when the
   * caller gave no routes, or the read names nobody.
   */
  path: ReadPath | null;
  /** The member's closest proof to the need, as the drafted note says it. */
  proof: PickedProof | null;
  /** The newest role in the member's function: what a note opens with. */
  signal: RoleLine | null;
  /** Crystal Ball counted full-time sales roles posted, and no title is on file: "Posted 2 full-time sales roles". */
  postedSales: string | null;
  /** The day of it: a note opens with it only while it is news (lib/openNow.ts isNews). */
  postedSalesDay: string | null;
}

export interface ReadIn {
  c: Pick<CompanyRec, "people" | "engagements" | "cells"> & Partial<Pick<CompanyRec, "leads" | "hidden" | "id">> & { careers?: CompanyCareers | null };
  /** The company as a sentence names it: its name, or null for a locked one ("This company"). */
  name: string | null;
  fn: string | null;
  me: { proof?: MemberProof | null };
  row?: Pick<RadarRow, "kinds" | "sigs" | "lines"> | null;
  way?: OppWay | null;
  /** The company page's routes (lib/paths), best first (readRoutesOf). With them the read and the Warm path agree on one person. */
  routes?: readonly ReadRoute[] | null;
  now: number;
}

/** A route as the read needs it (lib/paths RouteView, reduced by readRoutesOf). */
export interface ReadRoute {
  id: string;
  /** The last person, as the member may see them. Null for the company itself or a name behind a lock. */
  to: string | null;
  /** Their title on the route ("VP Sales"), when it says one. */
  toTitle: string | null;
  /** The last person decides on fractional hires there. */
  decides: boolean;
  /** Who stands between the member and the last person, first names as the member may see them, in order. */
  via: string[];
  /** A note to someone never met, with nobody in between: never a warm path. */
  cold: boolean;
  /** The first person on it holds a seat there now: caught up with, never asked for an introduction (lib/paths/ties.ts). */
  catchUp?: boolean;
  /** With `catchUp`: their seat has no dates on file (lib/seatNow.ts), so they "held a seat there". */
  past?: boolean;
  /** With `catchUp`: the member has been in touch with them. */
  met?: boolean;
  /** The evidence says the first person can introduce the member (lib/paths/ties.ts canIntroduce). */
  knows?: boolean;
}

/** The read's one way to its person (Read.path). */
export interface ReadPath {
  /** know: the member knows them. intro: a route ends at them. through: a warm path to someone else there leads to them. cold: no warm path. */
  kind: "know" | "intro" | "through" | "cold";
  /** The person the read names (a first name). */
  to: string;
  /** Who the member goes through first, when anyone. */
  via: string | null;
  /** The route the page shows first (its id), or null when no route is behind it. */
  routeId: string | null;
  /** The Warm path cell's words: "You know Ivo", "1 introduction to Ivo", "An intro to Ivo", "Write to Ivo directly". */
  head: string;
  /** Its button, 2 to 4 words under the words above: "Write to Ivo", "Ask Rowan", "Go through Jun". */
  act: string;
}

type RouteLike = Pick<RouteView, "id" | "nodes" | "between" | "decides" | "src" | "type" | "links" | "way">;
const routeCold = (r: RouteLike) => r.between === 0 && (r.src === "direct" || r.type === "Direct outreach" || !!r.links[0]?.none);
const shownLabel = (n: RouteLike["nodes"][number] | undefined) => (n && !n.locked && !n.company ? flat(n.label) || null : null);
/** The page's routes as the read reads them: who each ends at, who stands between, and whether it is a cold note. */
export function readRoutesOf(routes: readonly RouteLike[] | null | undefined): ReadRoute[] {
  return (routes ?? []).map((r) => {
    const last = r.nodes[r.nodes.length - 1];
    const title = last && !last.company ? flat((last.sub ?? "").split(" · ")[0]) : "";
    return {
      id: r.id,
      to: shownLabel(last),
      toTitle: title && !/^decides$/i.test(title) && !/^whoever/i.test(title) ? title : null,
      decides: r.decides,
      via: r.nodes.slice(1, -1).map((n) => (shownLabel(n) ?? "").split(" ")[0]).filter(Boolean),
      // Only connected on LinkedIn, never in touch: not a path the read leads with.
      cold: routeCold(r) || helloRoute(r),
      catchUp: catchUpRoute(r),
      past: catchUpRoute(r) && !thereNow(r),
      met: metFirst(r),
      knows: canIntroduce(r),
    };
  });
}

const flat = (s: string | null | undefined) => String(s ?? "").replace(/\s+/g, " ").trim();
const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
const nameKey = (v: string | null | undefined) => flat(v).normalize("NFKD").toLowerCase().replace(/[^a-z]+/g, " ").trim();
const a = (w: string) => (/^[aeiou]/i.test(w) && !/^(?:one|uni|use)/i.test(w) ? "an" : "a");
const FRACTIONAL = /\b(?:fractional|interim|part[- ]time|contract|freelance)\b/i;
const RANK: Record<Confidence, number> = { Confirmed: 3, Likely: 2, "One read": 1, "Not known": 0 };
const least = (...cs: Confidence[]): Confidence => cs.reduce((m, c) => (RANK[c] < RANK[m] ? c : m), "Confirmed" as Confidence);

/** The member's function when it names one. */
export const readFn = (fn: string | null | undefined): string | null => (fn && fn !== "Other" && fn !== "Executive" ? fn : null);

/* ---------- the open roles ---------- */

/**
 * Every open role on file: the career page's (full-time included) and the weekly scan's fractional ones. One the company only
 * lists for somebody else carries `whom`, whatever RN_SITE_FACTS holds, and comes after the company's own.
 */
export function rolesOf(c: ReadIn["c"], fn: string | null, now = Date.now()): RoleLine[] {
  const want = fn ? [fn, leadFnOf(fn)] : [];
  const out: RoleLine[] = [];
  const seen = new Set<string>();
  const push = (r: RoleLine) => {
    const k = nameKey(r.title);
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push(r);
  };
  for (const e of c.engagements ?? []) {
    if (!openOnFile(e) || e.unseen || e.yours) continue;
    const whom = forWhom(e.kind);
    const f = cellV(e.cells.function as { s: string; v?: string });
    // A rate never rides along in a title: the member reads a role's rate where the plan opens it.
    const t0 = cellV(e.cells.role as { s: string; v?: string });
    const work = workOfRec(e);
    const t = (t0 ? t0.replace(/\s*\([^)]*(?:\$|€|£|\/(?:mo|hr|h|month|hour))[^)]*\)/gi, "").trim() : "") || untitledRole(f, work);
    if (evergreenTitle(t0) || notALeadersSeat(t0)) continue;
    const p = e.cells.posting as { s: string; v?: string } | undefined;
    push({ title: t, fn: f, work, day: e.posted ?? e.opened ?? null, dayKind: e.posted ? "posted" : "seen", url: p?.s === "value" && p.v ? p.v : p?.s === "locked" ? "locked" : null, lead: leaderTitle(t) && !e.support, fractional: true, mine: !!f && want.includes(f), ...(postingOld(e.posted ?? e.opened, now, e.lastSeen) ? { old: true as const } : {}), ...(e.noLink ? { noLink: true as const, ask: askLine(e, c) } : {}), ...(whom ? { whom } : {}), from: "scan" });
  }
  for (const r of c.careers?.roles ?? []) {
    if (notALeadersSeat(r.title)) continue;
    // A career page's job is full-time unless its title says otherwise (lib/radar/wave1.ts postingFullTime).
    push({ title: r.title, fn: r.fn, work: roleWork(r.title) ?? (/\b(?:part[\s-]?time|contract(?:or)?|freelance|advis(?:or|ory))\b/i.test(r.title) ? "Contract" : "Full-time"), day: r.day, dayKind: r.dayKind, url: r.url, lead: r.lead, fractional: FRACTIONAL.test(r.title) && !TEACHING_WORK.test(r.title), mine: !!r.fn && want.includes(r.fn), ...(r.old ? { old: true as const } : {}), from: "careers" });
  }
  return out.sort((x, y) => Number(!!x.old) - Number(!!y.old) || Number(!!x.whom) - Number(!!y.whom) || Number(y.mine) - Number(x.mine) || (x.mine ? Number(y.lead) - Number(x.lead) || workRank(x.work) - workRank(y.work) : 0) || flat(y.day).localeCompare(flat(x.day)));
}

/** Crystal Ball's sales build at the company ("Posted its first full-time sales roles"), with its day, when it is the first. */
function salesBuildOf(row: ReadIn["row"]): { day: string | null; line: string } | null {
  const g = (row?.sigs ?? []).find((s) => s.kind === "sales-build") ?? null;
  const line = g?.line ?? (row?.kinds ?? []).map((k, i) => (k === "sales-build" ? row?.lines[i] ?? "" : "")).find(Boolean) ?? null;
  if (!line) return null;
  return { day: g?.at ?? null, line: line.split(" · ")[0].replace(/\.$/, "").replace(/\bits first /i, "") };
}

/**
 * The Need tooltip: the facts behind the need in one line. The newest role in the member's function by name and day, then
 * up to two more roles ("Also hiring ..."). With no titles on file, Crystal Ball's own signal and its day.
 */
export function needTipOf(all: readonly RoleLine[], row: ReadIn["row"], now: number): string | null {
  const roles = all.filter((r) => !r.old);
  const parts: string[] = [];
  const top = roles[0] ?? null;
  if (top) parts.push(`${top.dayKind === "posted" ? "Posted" : "Listed"} ${top.title}${top.day ? `, ${dayWords(top.day, now)}` : ""}.`);
  const rest = roles.slice(1, 3).map((r) => r.title);
  if (rest.length) parts.push(`Also hiring ${rest.join(" and ")}${roles.length > 3 ? `, and ${roles.length - 3} more` : ""}.`);
  if (!parts.length) {
    const sb = salesBuildOf(row);
    if (sb) parts.push(`${sb.line}${sb.day ? `, ${dayWords(sb.day, now)}` : ""}.`);
    else {
      const g = row?.sigs?.[0];
      if (g) parts.push(`${g.line.split(" · ")[0].replace(/\.$/, "")}${g.at ? `, ${dayWords(g.at, now)}` : ""}.`);
    }
  }
  return parts.length ? parts.join(" ") : null;
}

/** What the company is hiring in the member's function, as the matrix reads it. */
function hiringOf(roles: readonly RoleLine[], fn: string, c: ReadIn["c"], row: ReadIn["row"], led: boolean): { kind: Hiring; ics: RoleLine[]; leadRole: RoleLine | null; frac: RoleLine | null; first: RoleLine | null } {
  const mine = roles.filter((r) => r.mine && !r.old);
  const frac = mine.find((r) => r.fractional) ?? null;
  const leadRole = mine.find((r) => r.lead && !r.fractional && leaderIn(r.title, fn).ok) ?? null;
  const ics = mine.filter((r) => !r.lead && !r.fractional);
  const cues = (c.careers?.roles ?? []).filter((r) => !r.old && r.fn && (r.fn === fn || r.fn === leadFnOf(fn))).map((r) => r.cues ?? {});
  const sb = ["Sales", "Enablement", "RevOps", "AI GTM"].includes(fn) ? salesBuildOf(row) : null;
  // Two things. `first` is what the lines may say: the job whose own post says it is the first, with nobody in the function on
  // file, no leader in place and no older job like it open (careers.ts saysFirst). The kind is only which advice fits: one
  // open job at a company of up to 50 people with nobody in the function reads as a first team there, and no line says so.
  const stage = stageOf(cellV(c.cells.employees as { s: string; v?: string }));
  const inFn = (c.people ?? []).some((p) => {
    const t = cellV(p.cells.title as { s: string; v?: string });
    return !!t && functionOf(t) === fn && !leaderIn(t, fn).ok && !isTopTitle(t);
  });
  const board = c.careers?.roles ?? [];
  const said = inFn || stage === "scale" ? [] : board.filter((r) => !r.old && (r.fn === fn || r.fn === leadFnOf(fn)) && viewSaysFirst(r, board, led));
  const first = ics.find((r) => said.some((y) => y.title === r.title && y.day === r.day)) ?? null;
  const firstCue = said.length > 0 || (stage === "early" && cues.some((x) => x.founder));
  const teamCue = cues.some((x) => x.team !== undefined);
  if (frac) return { kind: "fractional", ics, leadRole, frac, first: null };
  if (ics.length || sb) {
    const starts = firstCue || (stage === "early" && !inFn && ics.length === 1 && !teamCue && !sb);
    return { kind: starts ? "first" : "team", ics, leadRole, frac: null, first };
  }
  if (leadRole) return { kind: "leader", ics, leadRole, frac: null, first: null };
  return { kind: "none", ics, leadRole: null, frac: null, first: null };
}

/* ---------- people ---------- */

interface Person {
  id: string;
  name: string;
  title: string;
}
function topPerson(c: ReadIn["c"], company: string | null): Person | null {
  for (const p of c.people ?? []) {
    const name = cellV(p.cells.name as { s: string; v?: string });
    const title = cellV(p.cells.title as { s: string; v?: string });
    if (name && title && isTopTitle(title) && !namesOtherCompany(title, company)) return { id: p.id, name, title };
  }
  return null;
}

const NONPROFIT = /non-?profit|religious|government|k-12|higher education/i;
/**
 * Whether what is on file lets a line speak of "the founder": a founder on file at a company of up to 50 people or with no
 * size on file, or a small company with nobody else named as running it. Never a nonprofit or a public or PE-backed company.
 */
export function founderRuns(c: ReadIn["c"], company: string | null, stage: Stage): boolean {
  if (stage === "growth" || stage === "scale") return false;
  const cell = (k: string) => cellV((c.cells as Record<string, { s: string; v?: string } | undefined>)[k]) ?? "";
  if (NONPROFIT.test(cell("industry")) || /non-?profit|public|pe-backed/i.test(cell("ownership"))) return false;
  const titles = (c.people ?? []).map((p) => cellV(p.cells.title as { s: string; v?: string })).filter((t): t is string => !!t && !namesOtherCompany(t, company));
  if (titles.some((t) => /\b(?:co-?)?founder\b|\bowner\b/i.test(t))) return true;
  return stage === "early" && !titles.some((t) => isTopTitle(t));
}

/** The person on file with this name, for the note's button. */
function personIdOf(c: ReadIn["c"], name: string): string | null {
  const k = nameKey(name);
  for (const p of c.people ?? []) if (nameKey(cellV(p.cells.name as { s: string; v?: string })) === k) return p.id;
  for (const e of c.engagements ?? []) for (const p of e.people ?? []) if (nameKey(cellV(p.cells.name as { s: string; v?: string })) === k) return p.id;
  return null;
}

const whereOf = (r: { past?: boolean }) => (r.past ? "held a seat there" : "works there now");
/** The warm path to a person, from the page's way in: "You know them", "Sam can introduce you". Null without one. */
function warmTo(way: OppWay | null | undefined, name: string | null): string | null {
  if (!way) return null;
  if (way.kind === "know") return name && nameKey(way.name) === nameKey(name) ? "You know them" : `You know ${way.name} there`;
  if (way.kind === "intro") return way.now || way.undated ? ((where) => (way.touched ? `You know ${way.name}, who ${where}` : `${way.name} ${where}`))(way.now ? "works there now" : "held a seat there") : way.knows ? `${way.name} can introduce you` : `${way.name} may know who to talk to there`;
  if (way.kind === "holder" && way.name) return `${way.name} ${way.now ? "holds a seat there now" : "held a seat there"}`;
  return null;
}

/* ---------- the member's angle ---------- */

/**
 * The member's angle at the company: their closest ready case with its result when one reads Same or Close to the
 * company (lib/evidence/closest.ts, the one rule the outreach note, the company page and the connector share), else
 * their seats closest to the need: its function first (the kit's own order), then industry and size.
 */
export function angleOf(proof: MemberProof | null | undefined, kit: Pick<MatrixOut["words"], "fns" | "tags">, co: { industry: string | null; size: string | null; revenue?: string | null; motion?: string | null; work?: () => CompanyWork }): PickedProof | null {
  const cases = proof?.cases ?? [];
  const top = closestCase(cases, co);
  if (top) {
    const c = top.c;
    const same = (x: string | null | undefined, y: string | null | undefined) => !!y && flat(x).toLowerCase() === y.toLowerCase();
    return { kind: "case", c, sameIndustry: same(c.industry, co.industry), sameSize: same(c.size, co.size), id: `p:case:${c.id || cases.indexOf(c)}` };
  }
  const fnScore = (f: string | null) => {
    const k = f ? kit.fns.indexOf(f) : -1;
    return k < 0 ? 0 : 6 - k * 2;
  };
  let best: { p: PickedProof; s: number } | null = null;
  const take = (p: PickedProof, s: number) => {
    if (s > 0 && (!best || s > best.s)) best = { p, s };
  };
  const seats = proof?.seats ?? [];
  for (const f of kit.fns) {
    const xs = seats.filter((s) => s.fn === f);
    if (!xs.length) continue;
    const ind = xs.filter((s) => !!co.industry && flat(s.industry).toLowerCase() === co.industry.toLowerCase());
    const c = seatCount(seats, f, co)!;
    const size = c.size;
    take({ kind: "seats", n: c.n, at: c.at, fn: f, industry: c.industry, size, id: `p:seats:${f}` }, fnScore(f) + (ind.length ? 2 : 0) + (size ? 1 : 0));
  }
  return (best as { p: PickedProof; s: number } | null)?.p ?? null;
}

/** The angle in the member's own words, for the card: "Your Enablement seat at a SaaS company this size". */
export function angleWords(p: PickedProof): string {
  if (p.kind === "case") {
    const who = flat(p.c.client).replace(/[.,;]+$/, "");
    const at = /^(?:A|An)\s/.test(who) ? who.charAt(0).toLowerCase() + who.slice(1) : who;
    return `Your case at ${at}: ${resultWords({ outcome: p.c.outcome, took: null })}`;
  }
  const seat = `${p.n === 1 ? "seat" : `${p.n} seats`}`;
  const where = p.industry ? ` at ${p.n === 1 ? `${a(p.industry)} ${p.industry} company` : `${p.industry} companies`}` : "";
  return `Your ${p.fn ?? "fractional"} ${seat}${where}${p.size ? " this size" : ""}`;
}

/* ---------- the read ---------- */

/** The read for one company and one member. Null when the member has no function named (the read is about their function). */
export function readOf(x: ReadIn): Read | null {
  const fn = readFn(x.fn);
  if (!fn) return null;
  const now = x.now;
  const who = x.name ?? "This company";
  const word = fnWord(leadFnOf(fn));
  const leader = leaderStatus({ fn, c: x.c, now });
  // The company's own roles only: one it lists for a client says nothing of what it needs.
  const roles = rolesOf(x.c, fn, now).filter((r) => !r.whom);
  const needTip = needTipOf(roles, x.row, now);
  const h = hiringOf(roles, fn, x.c, x.row, leader.state === "has");
  const stage = stageOf(cellV(x.c.cells.employees as { s: string; v?: string }));
  const st = strategy({ leader: leader.state, fractionalLeader: !!leader.person?.fractional, hiring: h.kind, stage, fn, noFounder: !founderRuns(x.c, x.name, stage) });
  const sb = salesBuildOf(x.row);
  const signal = h.frac ?? h.ics[0] ?? h.leadRole ?? null;

  /* Situation: who leads, then what they are hiring, by name and day. */
  const lp = leader.person;
  const since = lp?.since ? ` since ${sinceWords(lp.since) ?? lp.since}` : "";
  const tenure = tenureWords(lp?.since, now);
  const leadBit =
    leader.state === "has"
      ? `${lp!.name ? `${lp!.name}, ` : ""}${lp!.title}${since}${tenure === "under a year" ? " (under a year)" : ""}.`
      : leader.state === "hiring"
        ? `${leader.head}.`
        : leader.state === "none"
          ? leader.page
            ? `No ${word} leader listed on ${leader.page.words} when Merlin read it on ${dayWords(leader.page.at, now)}.`
            : `No ${word} leader found.`
          : leader.page?.miss
            ? `Merlin could not read ${leader.page.words} on ${dayWords(leader.page.at, now)}.`
            : `Who leads ${word} is not checked yet.`;
  const roleName = (r: RoleLine) => r.title.replace(/^(?:Fractional|Interim)\s+/i, (w) => w);
  const hireBit =
    h.kind === "fractional"
      ? `Posted ${a(h.frac!.title)} ${roleName(h.frac!)} role${h.frac!.day ? ` ${dayWords(h.frac!.day, now)}` : ""}.`
      : h.first
        ? `Hiring their first ${roleName(h.first)}.`
        : h.kind === "team" || h.kind === "first"
          ? h.ics.length > 1
            ? `Hiring ${h.ics.length} ${word} roles.`
            : h.ics[0]
              ? `Hiring ${a(h.ics[0].title)} ${roleName(h.ics[0])}.`
              : sb ? `${sb.line}${sb.day ? ` ${dayWords(sb.day, now)}` : ""}.` : `Hiring more ${word} roles.`
          : h.kind === "leader" && leader.state !== "hiring"
            ? `Also posted ${h.leadRole!.title}.`
            : "";
  const roleSource = signal ? (signal.from === "careers" ? `their ${signal.dayKind === "posted" ? "job posting" : "careers page"}` : signal.noLink ? "the job listing" : "the job posting") : sb ? "Crystal Ball" : null;
  const situation: ReadLine = {
    label: "Situation",
    text: [leadBit, hireBit].filter(Boolean).join(" "),
    source: [leader.source, roleSource ? `${roleSource.replace(/^./, (c) => c.toUpperCase())}` : null].filter(Boolean).join(". "),
    confidence: least(leader.confidence === "Not known" ? "Likely" : leader.confidence, signal || sb ? "Confirmed" : "Likely"),
  };

  /* Likely need: the matrix. */
  const need: ReadLine = {
    label: "Likely need",
    text: `${st.words.need}.`,
    source: leader.state === "unchecked" ? "The answer changes with who leads it" : `Read from: ${leader.head.toLowerCase()}, ${h.kind === "none" ? "nothing open" : h.kind === "fractional" ? "a fractional role" : h.kind === "leader" ? "a leader posting" : h.first ? "a first hire" : h.kind === "first" ? "a new hire" : "more hires"}`,
    // One read of a team page listing nobody is not strong evidence of a need: the need is only as sure as that read.
    confidence: leader.state === "unchecked" ? "Not known" : leader.confidence === "One read" ? "One read" : "Likely",
  };

  /* Who to approach: the leader when one is in place, else the founder or CEO. */
  const top = topPerson(x.c, x.name);
  let approach: Read["approach"];
  /** The line without its warm path, which follows from the way in below. */
  let wl: Omit<ReadLine, "label">;
  if (st.approach === "leader" && lp) {
    approach = { kind: "leader", name: lp.name, title: lp.title, personId: lp.personId ?? null, warm: null };
    wl = { text: lp.name ? `${lp.name}, ${lp.title}` : `Their ${lp.title} (name not on file)`, source: leader.source, confidence: lp.name ? leader.confidence : "Likely" };
  } else if (st.approach === "check") {
    approach = { kind: "check", name: top?.name ?? null, title: top?.title ?? null, personId: top?.id ?? null, warm: null };
    wl = { text: `Check who leads ${word} first${top ? `. Until then, ${top.name}, ${top.title}` : ""}`, source: "Who leads it decides who to write to", confidence: "Not known" };
  } else {
    approach = { kind: "founder", name: top?.name ?? null, title: top?.title ?? null, personId: top?.id ?? null, warm: null };
    // Nobody named: the title the open role's own posting says it reports to, when it gives one.
    const saysTo = top ? null : (x.c.engagements ?? []).find((e) => !!e.reportsTo && !e.closed && !throughAnother(e.kind))?.reportsTo ?? null;
    wl = saysTo
      ? { text: `Their ${saysTo} (name not on file)`, source: "From their job posting", confidence: "Likely" }
      : { text: top ? `${top.name}, ${top.title}` : "The founder or CEO (not on file yet)", source: top ? "From people on file" : "Nobody who decides is on file", confidence: top ? "Confirmed" : "Not known" };
  }

  /* One person, one story: with the page's routes, the read's person and the Warm path agree. */
  let path: ReadPath | null = null;
  if (x.routes) {
    const rs = x.routes;
    const same = (r: ReadRoute, n: string | null) => !!n && !!r.to && nameKey(r.to) === nameKey(n);
    const warmRoute = (n: string | null) => rs.find((r) => !r.cold && same(r, n)) ?? null;
    // Someone who decides there, whom the member knows with nobody in between, is the better approach than a person the
    // read can only point at (the founder by default, a leader with no name, or "check first"). The read says so.
    const known = rs.find((r) => !r.cold && r.decides && !!r.to && !r.via.length) ?? null;
    if (known && !warmRoute(approach.name) && (!approach.name || approach.kind !== "leader")) {
      const name = known.to!;
      const isLead = !!known.toTitle && leaderIn(known.toTitle, fn).ok;
      const kind = approach.kind === "check" ? "check" : isLead ? "leader" : "founder";
      approach = { kind, name, title: known.toTitle, personId: personIdOf(x.c, name), warm: null };
      const them = `${name}${known.toTitle ? `, ${known.toTitle}` : ""}`;
      wl = {
        text: kind === "check" ? `Check who leads ${word} first. Until then, ${them}, who decides there` : `${them}, who decides there`,
        source: "From your network",
        confidence: kind === "check" ? "Not known" : "Confirmed",
      };
    }
    const P = approach.name;
    if (P) {
      const f = P.split(" ")[0];
      const r1 = warmRoute(P);
      const rw = rs.find((r) => !r.cold && (!!r.to || r.via.length > 0)) ?? null;
      if (r1?.catchUp) path = { kind: "through", to: f, via: r1.via[0] ?? null, routeId: r1.id, head: `${r1.via[0] ?? "A fractional"} ${whereOf(r1)}`, act: peerAct(r1.via[0] ?? "them", r1.met) };
      else if (r1)
        path = r1.via.length
          ? { kind: "intro", to: f, via: r1.via[0], routeId: r1.id, head: !r1.knows ? `A way toward ${f}` : r1.via.length === 1 ? `1 introduction to ${f}` : `${r1.via.length} introductions to ${f}`, act: `Ask ${r1.via[0]}` }
          : { kind: "know", to: f, via: null, routeId: r1.id, head: `You know ${f}`, act: `Write to ${f}` };
      else if (rw) {
        const via = rw.via[0] ?? rw.to!.split(" ")[0];
        path = { kind: "through", to: f, via, routeId: rw.id, head: rw.catchUp ? `${via} ${whereOf(rw)}` : rw.knows || !rw.via.length ? `An intro to ${f}` : `A way toward ${f}`, act: rw.catchUp ? peerAct(via, rw.met) : rw.via.length ? `Go through ${via}` : `Ask ${via}` };
      } else path = { kind: "cold", to: f, via: null, routeId: rs.find((r) => same(r, P))?.id ?? null, head: `Write to ${f} directly`, act: `Write to ${f}` };
      approach.warm = path.kind === "know" ? "You know them" : path.kind === "cold" ? null : (r1 ?? rw)?.catchUp ? `${path.via} ${whereOf((r1 ?? rw)!)}` : (r1 ?? rw)?.knows ? `${path.via} can introduce you` : !r1 && rw && !rw.via.length ? `You know ${path.via} there` : `${path.via} may know who to talk to`;
    }
  } else {
    approach.warm = warmTo(x.way, approach.name);
  }
  // Without routes, "check first" keeps its line as it was: the warm path belongs to whoever leads, not yet known.
  const sayWarm = approach.warm && (x.routes || approach.kind !== "check");
  const whoLine: ReadLine = { label: "Who to approach", text: `${wl.text}${sayWarm ? `. ${approach.warm}` : ""}.`, source: wl.source, confidence: wl.confidence };

  /* Your angle: the member's closest case or seat to the need. */
  const proof = angleOf(x.me.proof, st.words, { industry: cellV(x.c.cells.industry as { s: string; v?: string }), size: cellV(x.c.cells.employees as { s: string; v?: string }), revenue: cellV(x.c.cells.revenue as { s: string; v?: string }), motion: cellV(x.c.cells.motion as { s: string; v?: string }), work: () => workOn(x.c, x.now) });
  const angle: ReadLine = proof
    ? { label: "Your angle", text: `${angleWords(proof)}.`, source: proof.kind === "case" ? "From your Evidence Bank" : "From your seats", confidence: "Confirmed" }
    : { label: "Your angle", text: "No case or seat of yours matches this need yet.", source: "Add a past seat or a case", confidence: "Not known" };

  /* The headline: the fact, naming the company. */
  const leadHead =
    leader.state === "has"
      ? `has ${a(lp!.title)} ${lp!.title}`
      : leader.state === "hiring"
        ? `is hiring ${leader.head.includes("first") ? `its first ${word} leader` : `a ${word} leader`}`
        : leader.state === "none"
          ? // What the page showed, never "has no leader" as a fact: one read can miss someone.
            leader.page
            ? `lists no ${word} leader on its team page`
            : `has no ${word} leader on file`
          : null;
  const hireHead =
    h.first
      ? `is hiring its first ${roleName(h.first)}`
      : h.kind === "team" || h.kind === "first"
        ? `is hiring ${h.ics.length > 1 ? `${h.ics.length} ${word} roles` : h.ics[0] ? `${a(h.ics[0].title)} ${roleName(h.ics[0])}` : `more ${word} roles`}`
        : h.kind === "fractional"
          ? `posted ${a(h.frac!.title)} ${roleName(h.frac!)} role`
          : null;
  const head = leadHead && hireHead ? `${who} ${leadHead} and ${hireHead}.` : leadHead ? `${who} ${leadHead}.` : hireHead ? `${who} ${hireHead}.` : `Who leads ${word} at ${x.name ?? "this company"} is not checked yet.`;

  return {
    fn,
    leader,
    roles,
    needTip,
    hiring: h.kind,
    stage,
    strategy: st,
    head,
    lines: [situation, need, whoLine, angle],
    approach,
    path,
    proof,
    signal,
    postedSales: !signal && sb ? sb.line : null,
    postedSalesDay: !signal && sb ? sb.day : null,
  };
}

/** Home's recommendation line: the situation in one short line ("Head of Sales since Feb 2026. Hiring their first Enterprise Account Executive."). */
export const readHomeLine = (r: Read) => r.lines[0].text;

/* ---------- the drafted note ---------- */

/** What a drafted note takes from the read (lib/outreachStory.ts StoryCompany.read). Plain data, safe to send to the page. */
export interface ReadDraft {
  key: string;
  /** The opening: the specific signal, by name ("I saw you posted an Enterprise Account Executive role on Dec 15."). Null with no signal. */
  opener: string | null;
  openerFact: { id: string; says: string; from: string; field: string } | null;
  /** After "I help": the one offer matched to the likely need. */
  offer: string;
  ask: string;
  proof: PickedProof | null;
  /** Who the read says to write to: the leader (by name or title) or the founder. */
  approach: "leader" | "founder" | "check";
  leaderName: string | null;
  leaderTitle: string | null;
  /** The person the read says to write to, by name when on file: who a note drafted without a person goes to. */
  toName: string | null;
  toTitle: string | null;
  subject: string;
  /**
   * The read writes the note: its opener is a full-time posting or a first-hires signal, where the member's offer has to
   * match what the team needs next. A fractional seat's own posting keeps the trigger note (lib/outreachStory.ts storyNote).
   */
  takes: boolean;
}

export function readDraft(r: Read, now: number): ReadDraft {
  const s = r.signal;
  const word = fnWord(leadFnOf(r.fn));
  let opener: string | null = null;
  let says: string | null = null;
  if (s) {
    const role = s.title.replace(/^(?:Fractional|Interim)\b/, (w) => w.toLowerCase());
    const d = s.day ? dayWords(s.day, now) : "";
    opener = `I saw you posted ${a(role)} ${role} role${d ? ` on ${d}` : ""}.`;
    says = `Posted ${s.title}${d ? `, ${d}` : ""}`;
  } else if (r.postedSales && isNews(r.postedSalesDay, now)) {
    opener = `I saw you ${r.postedSales.charAt(0).toLowerCase()}${r.postedSales.slice(1)}.`;
    says = r.postedSales;
  } else if (r.leader.state === "hiring" && r.leader.posting) {
    opener = `I saw you're hiring ${a(r.leader.posting.title)} ${r.leader.posting.title}.`;
    says = `Posted ${r.leader.posting.title}`;
  }
  const lp = r.leader.person;
  return {
    key: r.strategy.key,
    opener,
    openerFact: opener && says ? { id: "t:read:signal", says, from: s?.from === "careers" ? "Their careers page" : s ? (s.noLink ? "The job listing" : "The job posting") : "Crystal Ball", field: "read.signal" } : null,
    offer: r.strategy.words.offer,
    ask: r.strategy.words.ask,
    proof: r.proof,
    approach: r.approach.kind,
    leaderName: r.approach.kind === "leader" ? (r.approach.name ?? lp?.name ?? null) : (lp?.name ?? null),
    leaderTitle: r.approach.kind === "leader" ? (r.approach.title ?? lp?.title ?? null) : (lp?.title ?? null),
    toName: r.approach.name,
    toTitle: r.approach.title,
    takes: !!opener && (s ? s.from === "careers" : true),
    subject: s ? `Your ${s.title.replace(/^(?:Fractional|Interim)\b/, (w) => w.toLowerCase())} hire` : `${r.fn} at your stage`,
  };
}

/** The read as the connector returns it: the leader's state and the four lines, nothing private. */
export function readWire(r: Read) {
  return {
    leader_status: {
      state: r.leader.state,
      says: r.leader.head,
      detail: r.leader.line,
      person: r.leader.person ? { name: r.leader.person.name, title: r.leader.person.title, since: r.leader.person.since, source: r.leader.person.source } : null,
      source: r.leader.source,
      confidence: r.leader.confidence,
      checked: r.leader.checks.filter((k) => k.ran).map((k) => ({ what: k.label, found: k.found, at: k.at })),
    },
    read: {
      headline: r.head,
      lines: r.lines.map((l) => ({ label: l.label, text: l.text, source: l.source, confidence: l.confidence })),
      strategy: r.strategy.key,
      need_tip: r.needTip,
      open_roles: r.roles.map((x) => ({ title: x.title, function: x.fn, day: x.day, posting: x.url, leader_seat: x.lead, fractional: x.fractional })),
    },
  };
}
