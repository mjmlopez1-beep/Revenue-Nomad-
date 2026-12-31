/**
 * The one outreach engine (docs/outreach-logic.md, owner 2026-12-14: "it reads like spam"). Every note Merlin drafts
 * to a company tells one short, true story the company would see as a logical fit, in four parts and under 110 words:
 *
 *   a) why you, why now   one specific, true trigger on file, in plain words, never how it is known
 *   b) why me             the closest true proof: a similar past client's result, or past seats in the same industry or size
 *   c) the bridge         what usually matters at that moment for a company like this, said as a short guess
 *   d) the ask            shaped like how they already buy, with one specific next step
 *
 * A real warm path leads it. Merlin never refuses a note (owner, Dec 15, 2026: "Automate it, or don't ask for it"). It
 * works down a ladder, richest data first, each rung a little less personal (Story.rung):
 *   1  a matching case study, or past seats at a similar company (same industry or size)
 *   2  any past seat in the member's function
 *   3  the member's role and the hiring signal at the company alone
 *   4  the plainest facts on file: the company and the member's function, for a short note
 * Below rung 1 the draft offers "Add a past seat" as an optional improvement, never a blocker. Only a locked company has
 * a gate (its name is never in a note until the member opens it). Every sentence carries the ids of the facts it rests on
 * (StoryLine.cites), so a check can prove nothing in a draft is invented.
 *
 * Merlin drafts, the member sends. Nothing here sends, reads mail or names a source.
 *
 * Pure: no I/O and type-only imports, so the app, the server's moves, workflows and the connector share it.
 */
import type { CompanyRec, EngagementRec } from "./tableTypes";
import type { RadarRow } from "./radar/types";
import { GTM_FUNCTIONS, clinicalLead } from "./tableFields";
import { readDraft, readOf, type ReadDraft } from "./read/theRead";
import { isNews, openOnFile, openRoleNow } from "./openNow";
import { forWhom, isRecruiterTitle, type ForWhom } from "./oppKind";
import { seatCount } from "./evidence/seatCount";
import { closestCases } from "./evidence/closest";
import { workOn } from "./evidence/onRecord";
import type { CompanyWork } from "./evidence/match";

/* ---------- inputs ---------- */

export type TriggerKind = "role" | "leaderLeft" | "seatEnding" | "seatYear" | "pastHire" | "funding" | "growth" | "salesBuild";

/** One reason to write now, as it is on file. */
export interface Trigger {
  id: string;
  kind: TriggerKind;
  /** The function it is about ("Sales"), when it is about one. */
  fn: string | null;
  /** An open role's title, as the member can see it. */
  title?: string | null;
  /** When: YYYY-MM-DD, YYYY-MM or YYYY. For an open role, only the posting's own day. */
  day?: string | null;
  /** Hours a week as on file ("20", "10-20"). */
  hours?: string | null;
  /** Growth: from and to (people), or full-time sales roles posted (to). */
  from?: number | null;
  to?: number | null;
  /** Where it is on file, in the member's words ("An open role", "Seats on file"). */
  from_label: string;
  /** The record's field ("seat:e1", "company.funding", "signal:departure"). */
  field: string;
  /**
   * Known only from the exchange (a fellow member added it): a seat's end, its hours, a past fractional hire, an open
   * role no public posting shows. It decides who, when and which angle, and shows in the member's private panel, but
   * the note never states it. Seat ends, seat years and past hires are always private, flag or not.
   */
  private?: boolean;
  /** An open role the company lists for somebody else (lib/oppKind.ts forWhom): the note asks a recruiter about it, never about their own hire. */
  whom?: ForWhom;
}

/** A case study from the member's Evidence Bank, as anyone may read it (the client's label unless they named the client). */
export interface CaseProof {
  id: string;
  client: string;
  industry: string | null;
  size: string | null;
  revenue: string | null;
  fn: string | null;
  /** The first result the member typed: what, before, after, unit. Only the member's own numbers. */
  outcome: { k: string; before: string; after: string; unit?: string } | null;
  took?: string | null;
  /** How the client sold, what it needed and the type of work, for the closest-proof match (lib/evidence/closest.ts). */
  motion?: string | null;
  problems?: string[] | null;
  workType?: string[] | null;
  /** The case's title, hidden-client-safe. */
  title?: string | null;
  /** "Same" needs two facts that match (RN_NEED, lib/evidence/match.ts). Here because the proof goes with every reader, in the page too. */
  strict?: true;
}

/** One of the member's own past or current seats, with the client's facts (never its name). */
export interface SeatProof {
  fn: string | null;
  industry: string | null;
  size: string | null;
  revenue: string | null;
  /** Another seat at a company already in the list: a note counts the companies ("SaaS companies"), never one twice. */
  again?: true;
}

/** The member's proof on file (Me.proof): private to them. */
export interface MemberProof {
  cases: CaseProof[];
  seats: SeatProof[];
  /**
   * RN_FIRST_REPLY is on (lib/table.ts storyProofOf): a posted fractional, interim or part-time role is asked for itself, and
   * someone the member has met is not introduced to. It is here because the proof goes with every note, in the page too.
   */
  newer?: true;
}

/** The company side of a story: free facts and triggers from the member's own record of it. */
export interface StoryCompany {
  /** Null at a locked company: its name is never in a note. */
  name: string | null;
  locked: boolean;
  industry: string | null;
  size: string | null;
  revenue: string | null;
  region: string | null;
  triggers: Trigger[];
  /** How they bought before: a fractional seat's function and hours, for an ask that mirrors it. */
  shape: { fn: string | null; hours: string | null; field: string } | null;
  /**
   * The read of the company for this member (lib/read/theRead.ts readDraft): when present, a note to who decides follows
   * it. It opens with the named posting, keeps one identity, makes the one offer matched to the likely need, says the
   * member's matching proof in one line and ends with a small ask.
   */
  read?: ReadDraft | null;
  /** What its seats say, for the closest proof (lib/evidence/onRecord.ts). */
  work?: () => CompanyWork;
}

/** The warm path that leads a note. "introMade": the intro was actually made; "mutual": both know them; "known": the recipient is the member's own contact. */
export interface StoryTie {
  kind: "introMade" | "mutual" | "known";
  /** The person both know (introMade, mutual). Never a hidden name. */
  name?: string | null;
  /**
   * "known": first-hand shared history only (lib/warmNote.ts historyLines): when they last met or emailed, a company both
   * were at. Never a bare connection or its date.
   */
  lines?: string[];
  /** The path in the member's words, for their private panel: "Morgan is in your LinkedIn connections". */
  via?: string | null;
}

export interface StoryMe {
  first: string;
  name: string;
  /** "a fractional VP Sales". */
  as: string;
  fn: string | null;
  proof: MemberProof | null;
}

/** Who the note goes to. `role`: who they are when no name is on file ("hiring manager for the VP Sales role"). */
export interface StoryTo {
  name: string | null;
  title: string | null;
  role?: string | null;
}

export interface StoryIn {
  company: StoryCompany;
  me: StoryMe;
  to: StoryTo | null;
  tie?: StoryTie | null;
  /** "talk": to who decides; "intro": ask the recipient to introduce the member; "role": a reply that goes with an application. */
  mode?: "talk" | "intro" | "role";
  /**
   * The function the note is about, when it is not the member's own: an open role in another function the member picked
   * on Hiring now (owner, Dec 21, 2026). The bridge, the subject and the ask speak in it. The member's own lines stay
   * theirs: who they are (me.as) and their proof (their own seats and results, chosen as without it).
   */
  about?: string | null;
  /** mode "intro": who to be introduced to, by name ("Tom, your CEO"). Left out, whoever leads the function. */
  meet?: string | null;
  /** The member writes short notes: why now and who they are share one sentence, and the proof stands on its own, so it can go. */
  brief?: boolean;
  nowMs?: number;
}

/* ---------- outputs ---------- */

/** A fact a draft may cite: what it says and where it is on file. */
export interface StoryFact {
  id: string;
  says: string;
  from: string;
  field: string;
  /** Known only from the exchange or the member's own files: shown to the member, never stated in the note. */
  private?: boolean;
}

/** One sentence, and the facts it rests on. A sentence with no fact (the ask) cites "ask". */
export interface StoryLine {
  part: "tie" | "now" | "me" | "bridge" | "ask";
  text: string;
  cites: string[];
}

/** The ladder's rung a draft came from: 1 matching proof, 2 a seat in the function, 3 the hiring signal, 4 the plainest facts. */
export type Rung = 1 | 2 | 3 | 4;

export interface Story {
  angle: "trigger" | "proof";
  rung: Rung;
  /** "Lead with the timing", "Lead with your result". */
  label: string;
  subject: string;
  lines: StoryLine[];
  /** How the lines group into paragraphs (indices into lines). */
  groups: number[][];
}

export type FixKey = "seat" | "decider" | "path" | "follow" | "unlock";
export interface Fix {
  key: FixKey;
  label: string;
}

export interface Gate {
  title: string;
  /** What is missing, one plain line each. */
  missing: string[];
  fixes: Fix[];
}

/** A draft always comes back (`improve`: optional ways to make it more personal), except at a locked company: the gate. */
export type StoryResult = { ok: true; stories: Story[]; facts: StoryFact[]; rung: Rung; improve: Fix[] } | { ok: false; gate: Gate; facts: StoryFact[] };

/* ---------- words ---------- */

/** Never in a note (scripts/test-outreach-story.mts reads every draft for them). */
export const BANNED = [/came up for me/i, /came across/i, /\bI noticed\b/i, /\bnoticed\b/i, /just checking in/i, /\bbump(ing)?\b/i, /touch base/i, /hope this finds you/i, /came to my attention/i, /\bmerlin\b/i, /\blinkedin\b/i, /\bwebsite\b/i, /\bteam page\b/i, /\bSEC\b/, /\bfiling\b/i, /\bour data\b/i];

/** The one gate left: a locked company (its name is never in a note until the member opens it). */
export const GATE_TITLE = "This company is locked";
export const FIX_WORDS: Record<FixKey, string> = {
  seat: "Add a past seat",
  decider: "Find who decides here",
  path: "Find a warm path",
  follow: "Follow and wait for a signal",
  unlock: "Open this company first",
};
export const MISSING_WORDS = {
  locked: "Open the company to draft a note. Its name stays out of every note until you do.",
  fresh: "Something new since your note: a new signal at the company, or another result of yours.",
} as const;
/** The optional improvement under a draft that had no matching proof (rungs 2 to 4). */
export const IMPROVE_SEAT: Fix = { key: "seat", label: FIX_WORDS.seat };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const lowerFirst = (v: string) => (/^[A-Z][a-z]/.test(v) ? v.charAt(0).toLowerCase() + v.slice(1) : v);
const a = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");
const fnOk = (fn: string | null | undefined): string | null => (fn && fn !== "Other" && fn !== "Executive" ? fn : null);

/** "Nov 20" in the current year, "Nov 20, 2025" before; "October" or "October 2025" for a month; "2024" for a year. */
export function dayWords(day: string | null | undefined, nowMs = Date.now()): string | null {
  const d = flat(day);
  const now = new Date(nowMs).getUTCFullYear();
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d))) {
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    return `${SHORT[mo - 1]} ${Number(m[3])}${Number(m[1]) === now ? "" : `, ${m[1]}`}`;
  }
  if ((m = /^(\d{4})-(\d{2})$/.exec(d))) {
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    return `${MONTHS[mo - 1]}${Number(m[1]) === now ? "" : ` ${m[1]}`}`;
  }
  if ((m = /^(\d{4})$/.exec(d))) return m[1];
  return null;
}

/** "20" -> "20", "10-20" -> "10 to 20", "20 hrs/week" -> "20". Null when it isn't a number of hours. */
export function hoursWords(v: string | null | undefined): string | null {
  const t = flat(v);
  const m = /^(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?/.exec(t);
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = m[2] ? Number(m[2]) : null;
  if (!lo || lo > 60 || (hi !== null && (hi < lo || hi > 60))) return null;
  return hi ? `${lo} to ${hi}` : String(lo);
}

/** "51–200" -> "51 to 200". */
const sizeWords = (v: string | null | undefined) => flat(v).replace(/\s*[–-]\s*/g, " to ");

/** "SaaS", "health care": the industry as a note says it before "companies". Null when it reads badly. */
export function industryWords(v: string | null | undefined): string | null {
  const t = flat(v).replace(/\s*\(.*\)$/, "").replace(/\s*&\s*/g, " and ");
  if (!t || t.length > 30 || /\b(other|services?)\b/i.test(t) || /\//.test(t)) return null;
  return t
    .split(" ")
    .map((w) => (/^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w))
    .join(" ");
}

/** A role's title as a note may say it: no bracket, no rate, no company after "at". */
export function roleWords(title: string | null | undefined): string | null {
  const t = flat(title)
    .replace(/\s*[([{].*$/, "")
    .split(/\s+(?:at|@)\s+|\s[|–—-]\s|,/i)[0]
    .replace(/[$€£]\s?[\d.,]+\s?[kKmM]?(\s?(\/|per|a)\s?\w+)?/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t && !/\d{2,}/.test(t) ? t.slice(0, 60) : null;
}

/** The two things a leader in each function is most often asked for first. A note asks about them. It never claims them. */
const TOPICS: Record<string, readonly [string, string]> = {
  Sales: ["pipeline", "forecasting"],
  Marketing: ["lead generation", "messaging"],
  RevOps: ["the CRM", "reporting"],
  "Customer Success": ["onboarding", "churn"],
  Partnerships: ["finding partners", "co-selling"],
  Growth: ["paid acquisition", "conversion"],
  "Product Marketing": ["positioning", "launch planning"],
  Enablement: ["ramping new reps", "sales training"],
  "AI GTM": ["outbound", "data quality"],
  Technology: ["delivery", "the tech roadmap"],
  Finance: ["cash planning", "the monthly close"],
  Operations: ["planning", "process"],
  People: ["hiring", "onboarding"],
  Product: ["the roadmap", "customer research"],
  Legal: ["contract review", "compliance"],
};
/** A function inside a sentence: "sales", "customer success". "RevOps" and "AI GTM" keep their capitals. */
const fnSaid = (fn: string) => (/[A-Z]{2}|[a-z][A-Z]/.test(fn) ? fn : fn.toLowerCase());

/** Titles of who runs each function: the recipient is picked by a match to the member's function. */
export const RUNS: Record<string, RegExp> = {
  Sales: /\b(cro|chief revenue|chief sales|vp,? (of )?sales|head of sales|sales director|director of sales|svp sales)\b/i,
  Marketing: /\b(cmo|chief marketing|vp,? (of )?marketing|head of marketing|marketing director|director of marketing)\b/i,
  RevOps: /\b(revops|revenue operations|sales operations|cro|chief revenue)\b/i,
  "Customer Success": /\b(cco|chief customer|customer success|vp,? (of )?cs\b)/i,
  Partnerships: /\b(partnerships?|alliances|business development)\b/i,
  Growth: /\b(growth|cmo|chief marketing)\b/i,
  "Product Marketing": /\b(product marketing|cmo|chief marketing)\b/i,
  Enablement: /\b(enablement|cro|vp,? (of )?sales)\b/i,
  Technology: /\b(cto|chief technology|vp,? (of )?engineering|head of engineering)\b/i,
  Finance: /\b(cfo|chief financial|vp,? (of )?finance|head of finance|controller)\b/i,
  Operations: /\b(coo|chief operating|vp,? (of )?operations|head of operations)\b/i,
  People: /\b(chro|chief people|vp,? (of )?people|head of people|head of hr|vp,? (of )?hr)\b/i,
  Product: /\b(cpo|chief product|vp,? (of )?product|head of product)\b/i,
  Legal: /\b(general counsel|chief legal|clo)\b/i,
};
const TOP = /\b(ceo|founder|co-founder|president|owner|managing director)\b/i;

/** How well a title fits the member's function: 0 runs it, 1 runs the company, 2 neither. */
export function titleFit(title: string | null | undefined, fn: string | null | undefined): 0 | 1 | 2 {
  const t = flat(title);
  if (!t) return 2;
  const f = fnOk(fn);
  if (f && RUNS[f]?.test(t) && !(GTM_FUNCTIONS.includes(f) && clinicalLead(t))) return 0;
  return TOP.test(t) ? 1 : 2;
}

/** Pick who a note goes to: the closest title to the member's function, then the company's top, then the first. */
export function pickRecipient<T extends { title: string | null }>(people: readonly T[], fn: string | null | undefined): T | null {
  if (!people.length) return null;
  return [...people].map((p, k) => ({ p, k })).sort((x, y) => titleFit(x.p.title, fn) - titleFit(y.p.title, fn) || x.k - y.k)[0].p;
}

/** The hiring manager for a posting, by role, when no name is on file. */
export const hiringManager = (title: string | null | undefined) => {
  const t = roleWords(title)?.replace(/^(Fractional|Interim|Part-time)\s+/i, "").replace(/\s+role$/i, "");
  return t ? `The hiring manager for the ${t} role` : "The hiring manager for the open role";
};

/* ---------- the company side, from the member's own record ---------- */

const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
const isOpen = (e: EngagementRec) => openOnFile(e);
const monthIdx = (d: string | null | undefined): number | null => {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(flat(d));
  return m ? Number(m[1]) * 12 + (m[2] ? Number(m[2]) - 1 : 0) : null;
};

/**
 * The company's triggers and facts from the member's own record of it (and its Crystal Ball row when there is one):
 * open roles, a leader gone, a seat ending or a year in, fractionals it hired and when, a raise, growth. Only what is
 * there, only recent enough to be "now", and only in the member's function where that matters.
 */
export function companyStory(c: CompanyRec, row: RadarRow | null | undefined, fnIn: string | null | undefined, nowMs = Date.now(), withRead?: { proof?: MemberProof | null } | null): StoryCompany {
  const fn = fnOk(fnIn);
  const now = new Date(nowMs);
  const nowIdx = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const mine = (f: string | null) => !fn || f === fn;
  const out: Trigger[] = [];
  const engs = c.engagements.filter((e) => !e.yours && !e.service);
  for (const e of engs) {
    const f = fnOk(cellV(e.cells.function));
    if (isOpen(e)) {
      const title = roleWords(cellV(e.cells.role));
      if (!openRoleNow(e, nowMs) || isRecruiterTitle(title) || !mine(f)) continue;
      // Public only when a posting shows it (the demand scan, or a posting link on file): else a member told the exchange.
      const pub = e.source === "Demand scan" || !!cellV(e.cells.posting);
      out.push({ id: `t:role:${e.id}`, kind: "role", fn: f, title: title ?? (f && f !== "Other" ? `Fractional ${f}` : null), day: pub ? e.posted ?? null : null, hours: hoursWords(cellV(e.cells.hours)), from_label: pub ? "An open role" : "An open role a member added", field: `seat:${e.id}`, ...(pub ? {} : { private: true }), ...(forWhom(e.kind) ? { whom: forWhom(e.kind)! } : {}) });
      continue;
    }
    const start = cellV(e.cells.start);
    const end = cellV(e.cells.end);
    const active = cellV(e.cells.status) === "Active";
    const s = monthIdx(start);
    if (active && mine(f) && f) {
      const en = end && end !== "Ongoing" ? monthIdx(end) : null;
      if (en !== null && en >= nowIdx && en - nowIdx <= 4) out.push({ id: `t:end:${e.id}`, kind: "seatEnding", fn: f, day: end!.slice(0, 7), hours: hoursWords(cellV(e.cells.hours)), from_label: "A seat's end month", field: `seat:${e.id}`, private: true });
      else if (s !== null && nowIdx - s >= 11 && nowIdx - s <= 14) out.push({ id: `t:year:${e.id}`, kind: "seatYear", fn: f, day: start, hours: hoursWords(cellV(e.cells.hours)), from_label: "A seat's start", field: `seat:${e.id}`, private: true });
      continue;
    }
    // A fractional they brought in, in the last three years: they know how part-time leadership works.
    if (f && s !== null && nowIdx - s <= 36 && nowIdx >= s) out.push({ id: `t:hire:${e.id}`, kind: "pastHire", fn: f, day: start!.slice(0, 4), hours: hoursWords(cellV(e.cells.hours)), from_label: "A seat they hired", field: `seat:${e.id}`, private: true });
  }
  // Crystal Ball's row: a leader gone from their own site, growth, sales roles posted. Dated ones only, recent only.
  const sigs = row?.sigs ?? (row?.kinds ?? []).map((k, i) => ({ kind: k, line: row?.lines[i] ?? "", at: undefined as string | undefined }));
  for (const g of sigs) {
    // With no day on file nobody knows that it is news, so no note opens with it.
    const at = g.at ?? null;
    if (!isNews(at, nowMs)) continue;
    if (g.kind === "departure") {
      const m = /lists an? (.+?) leader/i.exec(g.line);
      const f = fnOk(m?.[1] ?? null);
      if (at && f && mine(f)) out.push({ id: `t:left:${f}`, kind: "leaderLeft", fn: f, day: at.slice(0, 7), from_label: "A leadership change", field: "signal:departure" });
    } else if (g.kind === "headcount") {
      const m = /grew from ([\d,]+) to ([\d,]+) people/i.exec(g.line);
      if (m) out.push({ id: "t:growth", kind: "growth", fn: null, day: at, from: Number(m[1].replace(/,/g, "")), to: Number(m[2].replace(/,/g, "")), from_label: "Headcount on file", field: "signal:headcount" });
    } else if (g.kind === "sales-build" && (!fn || fn === "Sales" || fn === "RevOps" || fn === "Enablement")) {
      const m = /posted (?:(\d+) full-time sales roles|a full-time sales role\b)/i.exec(g.line);
      out.push({ id: "t:salesbuild", kind: "salesBuild", fn: "Sales", day: at, to: m ? Number(m[1] ?? 1) : null, from_label: "Sales roles posted", field: "signal:sales-build" });
    }
  }
  const raise = c.funding?.last ?? null;
  if (raise && isNews(raise, nowMs)) out.push({ id: "t:funding", kind: "funding", fn: null, day: raise.slice(0, 7), from_label: "A raise on file", field: "company.funding" });
  // How they bought before: a seat in the member's function with hours, else the newest seat with hours.
  const withHours = engs.filter((e) => !isOpen(e) && hoursWords(cellV(e.cells.hours)));
  const sh = withHours.find((e) => fn && cellV(e.cells.function) === fn) ?? withHours.sort((x, y) => (cellV(y.cells.start) ?? "").localeCompare(cellV(x.cells.start) ?? ""))[0] ?? null;
  return {
    name: c.hidden ? null : flat(c.name) || null,
    locked: !!c.hidden,
    industry: cellV(c.cells.industry),
    size: cellV(c.cells.employees),
    revenue: cellV(c.cells.revenue),
    region: c.region ?? cellV(c.cells.hq),
    triggers: out,
    shape: sh ? { fn: fnOk(cellV(sh.cells.function)), hours: hoursWords(cellV(sh.cells.hours)), field: `seat:${sh.id}` } : null,
    work: () => workOn(c, nowMs),
    // The read (lib/read/theRead.ts), when the caller asks for it with the member's proof: the note then follows it.
    ...(withRead && fn ? (() => {
      const r = readOf({ c, name: c.hidden ? null : flat(c.name) || null, fn, me: { proof: withRead.proof ?? null }, row: row ?? null, now: nowMs });
      return r ? { read: readDraft(r, nowMs) } : {};
    })() : {}),
  };
}

/* ---------- choosing ---------- */

const KIND_RANK: Record<TriggerKind, number> = { role: 0, leaderLeft: 1, seatEnding: 2, pastHire: 3, seatYear: 4, funding: 5, growth: 6, salesBuild: 7 };

/** Known only from the exchange: decides when and which angle, never stated in a note. */
export const isPrivate = (t: Pick<Trigger, "kind" | "private">) => !!t.private || t.kind === "seatEnding" || t.kind === "seatYear" || t.kind === "pastHire";

/** The triggers, best first: the kind, then the newest. */
export function rankTriggers(ts: readonly Trigger[]): Trigger[] {
  return [...ts].sort((x, y) => KIND_RANK[x.kind] - KIND_RANK[y.kind] || flat(y.day).localeCompare(flat(x.day)));
}

const same = (x: string | null | undefined, y: string | null | undefined) => !!flat(x) && flat(x).toLowerCase() === flat(y).toLowerCase();

/** The proof, closest first: a case with a result at a client like this one, then the past seats like it. */
export type PickedProof =
  | { kind: "case"; c: CaseProof; sameIndustry: boolean; sameSize: boolean; id: string }
  | { kind: "seats"; n: number; /** How many companies those seats were at. */ at: number; fn: string | null; industry: string | null; size: string | null; id: string };

export function rankProof(co: Pick<StoryCompany, "industry" | "size" | "revenue" | "work"> & { motion?: string | null }, p: MemberProof | null | undefined, fn: string | null): PickedProof[] {
  const out: { p: PickedProof; score: number }[] = [];
  // The closest proof first (lib/evidence/closest.ts, the one rule the read, the company page and the connector use): a
  // ready case with a result that reads Same or Close to this company, closest first. Then the seats like it.
  const cases = p?.cases ?? [];
  closestCases(cases, co).forEach((x, k) => {
    const c = x.c;
    out.push({ p: { kind: "case", c, sameIndustry: same(c.industry, co.industry), sameSize: same(c.size, co.size), id: `p:case:${c.id || cases.indexOf(c)}` }, score: 100 - k + (fn && c.fn === fn ? 0.5 : 0) });
  });
  // Then, as before, a case with a result that shares the industry, size or revenue, after every closest one.
  const picked = new Set(out.map((x) => x.p.id));
  cases.forEach((c, k) => {
    const id = `p:case:${c.id || k}`;
    if (picked.has(id) || !c.outcome || !flat(c.outcome.k) || !flat(c.outcome.before) || !flat(c.outcome.after)) return;
    const si = same(c.industry, co.industry);
    const ss = same(c.size, co.size);
    const sr = same(c.revenue, co.revenue);
    if (!si && !ss && !sr) return;
    out.push({ p: { kind: "case", c, sameIndustry: si, sameSize: ss, id }, score: 10 + (si ? 4 : 0) + (ss ? 2 : 0) + (sr ? 1 : 0) + (fn && c.fn === fn ? 1 : 0) });
  });
  const seats = p?.seats ?? [];
  // The function said is the function counted (lib/evidence/seatCount.ts, the company page's own count): the member's own when
  // a seat like this company's is in it, else that seat's.
  const counted = (like: (s: SeatProof) => boolean) => {
    const near = seats.filter(like);
    const f = near.length ? (near.some((s) => fnOk(s.fn) === fn) ? fn : fnOk(near[0].fn)) : null;
    const c = near.length ? seatCount(seats.map((s) => ({ ...s, fn: fnOk(s.fn) })), f, { industry: co.industry ?? null, size: co.size ?? null }) : null;
    return c ? { ...c, fn: f } : null;
  };
  const ind = counted((s) => same(s.industry, co.industry));
  const siz = ind ? null : counted((s) => same(s.size, co.size));
  if (ind) out.push({ p: { kind: "seats", n: ind.n, at: ind.at, fn: ind.fn, industry: ind.industry, size: ind.size, id: "p:seats:industry" }, score: 5 + (ind.size ? 1 : 0) });
  else if (siz) out.push({ p: { kind: "seats", n: siz.n, at: siz.at, fn: siz.fn, industry: null, size: siz.size, id: "p:seats:size" }, score: 3 });
  return out.sort((x, y) => y.score - x.score).map((x) => x.p);
}

/** Rung 2: any past seat in the member's function, at any company (no industry or size claimed). */
export function functionProof(p: MemberProof | null | undefined, fn: string | null): PickedProof | null {
  if (!fn) return null;
  const held = (p?.seats ?? []).filter((s) => fnOk(s.fn) === fn);
  const n = held.length;
  return n ? { kind: "seats", n, at: held.filter((s) => !s.again).length || 1, fn, industry: null, size: null, id: "p:seats:function" } : null;
}

/* ---------- the sentences ---------- */

/** "VP Sales role", "fractional VP Sales role": an open role's title as a noun. */
function roleNoun(t: Trigger): string {
  const title = flat(t.title).replace(/^(Fractional|Interim|Part-time)\b/, (w) => w.toLowerCase()) || (t.fn ? `${t.fn}` : "open");
  return /\brole$/i.test(title) ? title : `${title} role`;
}

/** A title that is somebody's job ("CRO", "Head of Sales"), so a company can be looking for one. "Sales Operations" is not. */
const A_JOB = /\b(?:c[a-z]{1,2}o|[se]?vp|vice president|president|chief|officer|director|head|lead|leader|manager|counsel|controller|partner|advis[eo]r|consultant|specialist|strategist|executive|expert|coach|owner|marketer|recruiter|engineer|architect|analyst|accountant|bookkeeper)\b/i;

/**
 * Why now, the way a person writes it: "I saw you're looking for a fractional CRO." Only what is public, and never how it
 * is known. `them`: the company by name, in a note to somebody who may introduce the member to it.
 */
function openLine(t: Trigger, nowMs: number, them: string | null = null): string {
  const d = dayWords(t.day, nowMs);
  const are = them ? `${them} is` : "you're";
  switch (t.kind) {
    case "role": {
      const title = roleNoun(t).replace(/\s+role$/i, "");
      if (!A_JOB.test(title)) return t.whom ? `I saw the ${title} role ${them ? `${them} lists` : "you list"} for ${t.whom}.` : `I saw ${them ? `the ${title} role at ${them}` : `your ${title} role`}.`;
      return `I saw ${are} ${PART_TIME.test(title) ? "looking for" : "hiring"} ${a(title)} ${title}${t.whom ? ` for ${t.whom}` : ""}.`;
    }
    case "leaderLeft":
      // Seen on their team page only, so the note asks. It never says anybody left, and never says where it was seen.
      return `Is someone leading ${t.fn === "People" ? "the people team" : t.fn ? fnSaid(t.fn) : "this"} ${them ? `at ${them}` : "for you"} right now?`;
    case "funding":
      return them ? `I saw ${them} raised money${d ? ` in ${d}` : ""}.` : `Congrats on your raise${d ? ` in ${d}` : ""}.`;
    case "growth":
      return `I saw ${them ?? "your team"} ${t.from && t.to ? `went from ${t.from} to ${t.to} people` : "is growing"}.`;
    case "salesBuild":
      return `I saw ${are} hiring ${t.to === 1 ? "a full-time salesperson" : t.to ? `${t.to} full-time salespeople` : `${them ? "its" : "your"} first full-time salespeople`}.`;
    // A seat ending, a seat a year in, a past fractional hire: a fellow member told Merlin, so no note ever says it.
    default:
      return "";
  }
}

/** The trigger as a plain sentence, for a note that leads with the proof: "I'm writing because your VP Sales role has been open since Nov 20." */
function plainNow(t: Trigger, nowMs: number): string {
  const d = dayWords(t.day, nowMs);
  const fn = t.fn ?? "fractional";
  switch (t.kind) {
    case "role":
      if (t.whom) return `I'm writing because you list the ${roleNoun(t)} for ${t.whom}${d ? `, open since ${d}` : ""}.`;
      return `I'm writing because your ${roleNoun(t)} is open${d ? `, listed ${d}` : ""}.`;
    case "leaderLeft":
      return `I'm writing in case your ${fn} leader seat is open.`;
    case "seatEnding":
      return `I'm writing because your fractional ${fn} seat wraps up${d ? ` in ${d}` : " soon"}.`;
    case "seatYear":
      return `I'm writing because your fractional ${fn} seat is about a year in.`;
    case "pastHire":
      return `I'm writing because you brought in a fractional for ${fn}${d ? ` in ${d}` : ""}.`;
    case "funding":
      return `I'm writing because of your raise${d ? ` in ${d}` : ""}.`;
    case "growth":
      return t.from && t.to ? `I'm writing because the team grew from ${t.from} to ${t.to} people.` : "I'm writing because the team is growing.";
    case "salesBuild":
      return t.to === 1 ? "I'm writing because you're hiring for a full-time sales role." : t.to ? `I'm writing because you're hiring ${t.to} full-time sales roles.` : "I'm writing because you're hiring your first full-time sales roles.";
  }
}

/** The bridge: one question about the work, in the note's function. A question, because what they need is theirs to say. */
function askFirst(t: Trigger | null, fn: string | null): string {
  const two = fn ? TOPICS[fn] : undefined;
  const or = two ? `${two[0]} or ${two[1]}` : null;
  switch (t && !isPrivate(t) ? t.kind : null) {
    case "role":
      return or ? `Is ${or} the first thing ${t!.whom ? "they'd" : "you'd"} want fixed?` : `What's the first thing ${t!.whom ? "they'd" : "you'd"} want fixed?`;
    case "leaderLeft":
      return two ? `If you need cover, I could take on ${two[0]} and ${two[1]}.` : "If you need cover, I could step in.";
    case "funding":
      return or ? `Is ${or} next on your list?` : "What's next on your list?";
    case "growth":
      return or ? `Is ${or} getting harder to keep up with?` : "What's getting harder to keep up with?";
    case "salesBuild":
      return or ? `Is ${or} something you'd want sorted before they start?` : "What would you want sorted before they start?";
    default:
      return or ? `Would part-time help with ${or} be useful right now?` : "Would part-time help be useful right now?";
  }
}

/** The proof as the member's own panel lists it, under "What this note rests on": their own result or seats, nothing added. */
function proofFact(p: PickedProof): string {
  if (p.kind === "case") {
    const o = p.c.outcome!;
    const unit = (v: string) => `${v}${o.unit && v && !v.endsWith(o.unit) ? (/^[%x]$/.test(o.unit) ? o.unit : ` ${o.unit}`) : ""}`.trim();
    const who = flat(p.c.client).replace(/[.,;]+$/, "");
    const client = /^(?:A|An)\s/.test(who) ? who.charAt(0).toLowerCase() + who.slice(1) : who;
    const k0 = /^[A-Z]{2,}/.test(flat(o.k)) ? flat(o.k) : lowerFirst(flat(o.k));
    // "the win rate", never "took win rate"; a metric already with its own determiner stays as typed.
    const k = /^(the|their|our|its|a|an)\s/i.test(k0) ? k0 : `the ${k0}`;
    return `At ${client}, I took ${k} from ${unit(flat(o.before))} to ${unit(flat(o.after))}${flat(p.c.took) ? ` in ${flat(p.c.took)}` : ""}.`;
  }
  const seat = p.fn ? `fractional ${p.fn} seat` : "fractional seat";
  const ind = industryWords(p.industry);
  if (ind) {
    if (p.n === 1) return `I held a ${seat} at ${a(ind)} ${ind} company${p.size ? " your size" : ""}.`;
    return `I've held ${p.n} ${seat}s at ${ind} companies${p.size ? ", all your size" : ""}.`;
  }
  if (!flat(p.size)) return p.n === 1 ? `I've held a ${seat} before.` : `I've held ${p.n} ${seat}s before.`;
  const size = sizeWords(p.size);
  if (p.n === 1) return `I held a ${seat} at a company of ${size} people, your size.`;
  return `I've held ${p.n} ${seat}s at companies of ${size} people, your size.`;
}

/**
 * Why me, after "I'm a fractional sales leader, and": the member's result at a client (by name only where they show it), or
 * the clients they had like this company. "Companies" only when there was more than one. `them`: "that size" to somebody
 * who isn't at the company. `about`: the function the note is about. Work in another one is named, never "this".
 */
function proofClause(p: PickedProof, about: string | null, them = false): string {
  if (p.kind === "case") return proofFact(p).replace(/^At /, "at ").replace(/\.$/, "").replace(/^(at [^,]+), I took /, "$1 I took ");
  const size = p.size ? (them ? " that size" : " your size") : "";
  const ind = industryWords(p.industry);
  if (ind || size) return `I've worked with ${p.at > 1 ? `${ind ? `${ind} ` : ""}companies` : `${ind ? `${a(ind)} ${ind}` : "a"} company`}${size}`;
  const times = p.n === 1 ? "before" : p.n === 2 ? "twice before" : `${p.n} times before`;
  return p.fn && p.fn !== about ? `I've done fractional ${fnSaid(p.fn)} work ${times}` : `I've done this ${times}`;
}
/** The proof as a sentence of its own. */
function proofLine(p: PickedProof, about: string | null = null): string {
  if (p.kind === "case") return proofFact(p);
  return `${proofClause(p, about)}.`;
}

/** The posted role is part-time already: no part-time cover offered for it. */
const PART_TIME = /\b(?:fractional|interim|part[- ]time)\b/i;
const CALL = "Do you have 20 minutes this week?";
export const FOR_THE_ROLE = `Happy to share how I'd spend the first 30 days. ${CALL}`;

/** The ask: shaped like how they already buy, with one next step. */
function askLine(i: StoryIn, t: Trigger | null): { text: string; cites: string[] } {
  const co = i.company;
  const fn = fnOk(i.about) ?? fnOk(i.me.fn);
  if (i.mode === "intro") {
    const where = co.name ? ` at ${co.name}` : "";
    return { text: `Would you be open to introducing me to ${i.meet ?? `whoever leads ${fn ? fnSaid(fn) : "this"}${where}`}? I can send a short note you can forward.`, cites: ["ask"] };
  }
  // A full-time role: cover while they hire. Never the hours on file (a posting's or a past seat's).
  if (t && t.kind === "role" && !isPrivate(t) && !t.whom && !PART_TIME.test(flat(t.title))) return { text: `I could cover the role part-time while you hire. ${CALL}`, cites: ["ask"] };
  return { text: FOR_THE_ROLE, cites: ["ask"] };
}

/** Every fact a story could cite, with where it is on file (the sheet lists the ones a draft uses). */
function factsOf(i: StoryIn, ts: Trigger[], ps: PickedProof[]): StoryFact[] {
  const out: StoryFact[] = [];
  const nowMs = i.nowMs ?? Date.now();
  // One item per seat: its hours ride on the trigger from the same seat (never a second "A seat they hired").
  const sh = i.company.shape;
  for (const t of ts) {
    const says = plainNow(t, nowMs).replace(/^I'm writing because /, "").replace(/\.$/, "");
    const hours = (sh && sh.field === t.field && sh.hours) || (isPrivate(t) && t.hours) || null;
    out.push({ id: t.id, says: hours ? `${says}, about ${hours} hours a week` : says, from: t.from_label, field: t.field, ...(isPrivate(t) ? { private: true } : {}) });
  }
  for (const p of ps) out.push({ id: p.id, says: proofFact(p).replace(/\.$/, ""), from: p.kind === "case" ? "Your Evidence Bank" : "Your seats", field: p.kind === "case" ? `evidence:${p.c.id}` : "member.seats" });
  // The plainest facts (rung 4): who the member is and the company the note goes to.
  out.push({ id: "me", says: asOf(i.me), from: "Your profile", field: "member.function" });
  // The path is first-hand: the note opens with it (lib/warmNote.ts historyLines), so it is not a private fact.
  if (i.tie) out.push({ id: "tie", says: flat(i.tie.via) || (i.tie.kind === "known" ? "someone you know" : `you both know ${i.tie.name}`), from: "Your warm path", field: "member.tie", ...(i.tie.kind === "known" && !(i.tie.lines ?? []).length ? { private: true } : {}) });
  return out;
}

function tieLines(tie: StoryTie | null | undefined): StoryLine[] {
  if (!tie) return [];
  if (tie.kind === "introMade" && flat(tie.name)) return [{ part: "tie", text: `${flat(tie.name)} suggested I reach out.`, cites: ["tie"] }];
  if (tie.kind === "mutual" && flat(tie.name)) return [{ part: "tie", text: `We both know ${flat(tie.name)}.`, cites: ["tie"] }];
  if (tie.kind === "known") return (tie.lines ?? []).map(flat).filter(Boolean).map((text) => ({ part: "tie" as const, text, cites: ["tie"] }));
  return [];
}

/** The gate: only at a locked company, with the one fix that opens it. */
export function gateOf(i: Pick<StoryIn, "company">): Gate | null {
  return i.company.locked ? { title: GATE_TITLE, missing: [MISSING_WORDS.locked], fixes: [{ key: "unlock", label: FIX_WORDS.unlock }] } : null;
}

/** "a fractional VP Sales": how the member is introduced. */
const asOf = (me: Pick<StoryMe, "as" | "fn">) => flat(me.as).replace(/^(a fractional )(.+)( leader)$/, (_, x, f, z) => `${x}${f in TOPICS ? fnSaid(f) : f}${z}`) || (fnOk(me.fn) ? `a fractional ${fnSaid(fnOk(me.fn)!)} leader` : "a fractional leader");

/** The words in a draft's sentences (greeting and sign-off aside). */
export const wordCount = (s: string) => flat(s).split(" ").filter((w) => /[A-Za-z0-9]/.test(w)).length;
export const STORY_MAX_WORDS = 110;

/**
 * The story for a note: never refused (only a locked company is gated). The ladder, richest first: a matching proof
 * (rung 1), any past seat in the member's function (2), the hiring signal alone (3), the plainest facts (4). Trigger-led
 * first; proof-led too when a case with a result supports it. Each line cites the facts it rests on.
 */
export function storyNote(i: StoryIn): StoryResult {
  const nowMs = i.nowMs ?? Date.now();
  // The note's function (the role's, when the member drafts to one in another function), and the member's own: the proof
  // is always the member's, picked by their own function, so no line claims a seat they never held.
  const myFn = fnOk(i.me.fn);
  const fn = fnOk(i.about) ?? myFn;
  const ts = rankTriggers(i.company.triggers);
  const matched = rankProof(i.company, i.me.proof, myFn);
  const fp = matched.length ? null : functionProof(i.me.proof, fn) ?? (fn !== myFn ? functionProof(i.me.proof, myFn) : null);
  const ps = fp ? [fp] : matched;
  const facts = factsOf(i, ts, ps);
  const gate = gateOf(i);
  if (gate) return { ok: false, gate, facts };
  if (i.company.read?.takes && i.mode !== "intro") return readNote(i, i.company.read, ts, facts);
  // A public trigger is stated; with only private ones (a seat ending, a past hire, hours: a fellow member's facts), the
  // timing is the member's own: who they work with, from their matched proof. The private fact is cited for the panel only.
  const pub = ts.filter((x) => !isPrivate(x));
  const t: Trigger | null = pub[0] ?? ts[0] ?? null;
  const stage = !pub.length;
  const p: PickedProof | null = ps[0] ?? null;
  const rung: Rung = matched.length ? 1 : fp ? 2 : ts.length ? 3 : 4;
  const tie = tieLines(i.tie);
  const as = asOf(i.me);
  // A path with no history to say (a bare connection) still chose who this goes to: the member's panel shows it.
  const via = i.tie && !tie.length ? ["tie"] : [];
  const tIds = t ? [t.id] : [];
  const intro = i.mode === "intro";
  const now: StoryLine | null = stage ? null : { part: "now", text: openLine(t!, nowMs, intro ? (i.company.name ?? "the company") : null), cites: [t!.id, ...via] };
  // A short note says why now and who they are in one sentence.
  if (i.brief && now) now.text = t!.kind === "leaderLeft" ? `I'm ${as}, in case you need someone to lead ${t!.fn === "People" ? "the people team" : t!.fn ? fnSaid(t!.fn) : "the team"}${intro ? ` at ${i.company.name ?? "the company"}` : ""}.` : `${openLine(t!, nowMs, intro ? (i.company.name ?? "the company") : null).replace(/^Congrats on your raise/, "I saw you raised money").replace(/\.$/, "")}, and I'm ${as}.`;
  // Who the member is and their closest proof, in one sentence. With only private reasons, the panel still shows them.
  const me: StoryLine | null = i.brief && now ? (p ? { part: "me", text: `${proofClause(p, fn, intro).replace(/^at /, "At ")}.`, cites: [p.id] } : null) : { part: "me", text: `I'm ${as}${p ? `, and ${proofClause(p, fn, intro)}` : ""}.`, cites: [...(p ? [p.id] : []), "me", ...(stage ? [...tIds, ...via] : [])] };
  // To somebody who may introduce them, what the company needs first is not theirs to answer.
  const bridge: StoryLine | null = intro ? null : { part: "bridge", text: askFirst(t, fn), cites: t ? [t.id] : ["me"] };
  const ask0 = askLine(i, t);
  const ask: StoryLine = { part: "ask", text: ask0.text, cites: ask0.cites };
  const co = i.company.name ?? "your team";
  const roleSubject = t && t.kind === "role" && !stage ? (t.whom ? `The ${roleNoun(t)} you list` : `Your ${roleNoun(t)}`) : null;
  const subject = i.mode === "intro" ? `An introduction at ${co}?` : roleSubject ?? (fn ? `${fn} at ${co}` : `A thought for ${co}`);
  const build = (angle: Story["angle"], lines: StoryLine[]): Story => {
    // Keep it under 110 words: the bridge goes first, never the trigger, the proof or the ask.
    let ls = lines;
    if (wordCount(ls.map((l) => l.text).join(" ")) >= STORY_MAX_WORDS) ls = ls.filter((l) => l.part !== "bridge");
    if (wordCount(ls.map((l) => l.text).join(" ")) >= STORY_MAX_WORDS) ls = ls.filter((l, k) => l.part !== "tie" || k === 0);
    const idx = (part: StoryLine["part"]) => ls.map((l, k) => (l.part === part ? k : -1)).filter((k) => k >= 0);
    const groups = angle === "trigger" ? [[...idx("tie"), ...idx("now"), ...idx("me")], idx("bridge"), idx("ask")] : [[...idx("tie"), ...idx("me")], [...idx("now"), ...idx("bridge")], idx("ask")];
    return {
      angle,
      rung,
      label: angle === "trigger" ? "Lead with the timing" : "Lead with your result",
      subject: angle === "proof" && p?.kind === "case" ? `What worked at a company like ${co}` : subject,
      lines: ls,
      groups: groups.filter((g) => g.length),
    };
  };
  const some = (ls: (StoryLine | null)[]) => ls.filter((l): l is StoryLine => !!l);
  const stories = [build("trigger", some([...tie, now, me, bridge, ask]))];
  if (p?.kind === "case" && now) stories.push(build("proof", some([...tie, me, now, bridge, ask])));
  return { ok: true, stories, facts, rung, improve: rung > 1 ? [IMPROVE_SEAT] : [] };
}

/* ---------- a note that follows the read ---------- */

const keyOf = (v: string | null | undefined) => flat(v).normalize("NFKD").toLowerCase().replace(/[^a-z]+/g, " ").trim();

/**
 * A note that follows the read (lib/read/theRead.ts): addressed to who the read says, opening with the specific signal
 * (the named posting), one identity (the member's own title), one offer matched to the likely need, the member's matching
 * proof in one line, and a small ask. Written to someone who is not the leader the read names, the ask is to be pointed
 * to them. Each line cites the facts it rests on.
 */
function readNote(i: StoryIn, r: ReadDraft, ts: Trigger[], facts0: StoryFact[]): StoryResult {
  const nowMs = i.nowMs ?? Date.now();
  const facts = [...facts0];
  if (r.openerFact) facts.push({ ...r.openerFact });
  const p = r.proof;
  if (p && !facts.some((f) => f.id === p.id)) facts.push({ id: p.id, says: proofFact(p).replace(/\.$/, ""), from: p.kind === "case" ? "Your Evidence Bank" : "Your seats", field: p.kind === "case" ? `evidence:${p.c.id}` : "member.seats" });
  facts.push({ id: "read:need", says: r.offer, from: "The read", field: "read.need" });
  const tie = tieLines(i.tie);
  const via = i.tie && !tie.length ? ["tie"] : [];
  // With no signal on the read, the best public trigger on file opens instead.
  const pub = ts.find((x) => !isPrivate(x)) ?? null;
  const open: StoryLine | null = r.opener && r.openerFact ? { part: "now", text: r.opener, cites: [r.openerFact.id, ...via] } : pub ? { part: "now", text: openLine(pub, nowMs), cites: [pub.id, ...via] } : null;
  const as = asOf(i.me);
  const offer: StoryLine = { part: "me", text: `I'm ${as}, and I help ${r.offer}.`, cites: ["me", "read:need"] };
  const proof: StoryLine | null = p ? { part: "me", text: proofLine(p, fnOk(i.me.fn)), cites: [p.id] } : null;
  const toName = flat(i.to?.name);
  const notLeader = r.approach === "leader" && !!toName && (r.leaderName ? keyOf(r.leaderName) !== keyOf(toName) : true);
  const leaderRef = r.leaderName ? r.leaderName.split(" ")[0] : r.leaderTitle ? `your ${r.leaderTitle}` : null;
  const askText = notLeader && leaderRef ? `If ${leaderRef} owns this, would you point me to ${r.leaderName ? "them" : "that person"}?` : i.me.proof?.newer && PART_TIME.test(r.opener ?? "") ? FOR_THE_ROLE : r.ask;
  const ask: StoryLine = { part: "ask", text: askText, cites: ["ask"] };
  const lines = [...tie, ...(open ? [open] : []), offer, ...(proof ? [proof] : []), ask];
  const idx = (pred: (l: StoryLine) => boolean) => lines.map((l, k) => (pred(l) ? k : -1)).filter((k) => k >= 0);
  const groups = [idx((l) => l.part === "tie" || l.part === "now" || l === offer), idx((l) => l === proof), idx((l) => l.part === "ask")].filter((g) => g.length);
  const rung: Rung = p ? (p.kind === "case" || p.industry || p.size ? 1 : 2) : open ? 3 : 4;
  const story: Story = { angle: "trigger", rung, label: "Lead with the timing", subject: r.subject, lines, groups };
  return { ok: true, stories: [story], facts, rung, improve: rung > 1 ? [IMPROVE_SEAT] : [] };
}

/* ---------- follow-ups ---------- */

/** What a follow-up says new, after "Since my note": a trigger that came after it. */
function newsLine(t: Trigger, nowMs: number): string {
  const d = dayWords(t.day, nowMs);
  switch (t.kind) {
    case "role":
      if (t.whom) return `the ${roleNoun(t)} you list for ${t.whom} opened${d ? ` on ${d}` : ""}`;
      return `your ${roleNoun(t)} opened${d ? ` on ${d}` : ""}`;
    case "leaderLeft":
      return `you may be looking for someone to lead ${t.fn ? fnSaid(t.fn) : "the team"}`.replace("  ", " ");
    case "seatEnding":
      return `your fractional ${t.fn ?? ""} seat is set to wrap up${d ? ` in ${d}` : ""}`.replace("  ", " ");
    case "funding":
      return `you closed a raise${d ? ` in ${d}` : ""}`;
    case "growth":
      return t.to ? `the team grew to ${t.to} people` : "the team grew";
    case "salesBuild":
      return t.to === 1 ? "you opened a full-time sales role" : t.to ? `you opened ${t.to} full-time sales roles` : "you opened your first full-time sales roles";
    default:
      return plainNow(t, nowMs).replace(/^I'm writing because /, "").replace(/\.$/, "");
  }
}

export type FollowResult = { ok: true; lines: StoryLine[]; subject: string; facts: StoryFact[]; adds: "trigger" | "proof" } | { ok: false; gate: Gate; facts: StoryFact[] };

/**
 * A follow-up to a note with no reply: one new, true thing. A trigger that came after the note was sent, else a
 * trigger or a proof point the first note did not use (the first note used the best of each), never "just checking in".
 * With nothing new on file, the gate says so.
 */
export function followUpStory(i: StoryIn, sent: { day: string | null }): FollowResult {
  const nowMs = i.nowMs ?? Date.now();
  const fn = fnOk(i.about) ?? fnOk(i.me.fn);
  const ts = rankTriggers(i.company.triggers);
  const ps = rankProof(i.company, i.me.proof, fnOk(i.me.fn));
  const facts = factsOf(i, ts, ps);
  const gate = gateOf(i);
  if (gate) return { ok: false, gate, facts };
  const sentDay = flat(sent.day).slice(0, 10);
  // Only what is public is ever said: a fellow member's facts never come up in a follow-up either.
  const newer = ts.find((t) => !isPrivate(t) && t.day && t.day.length >= 7 && sentDay && t.day.slice(0, 10) > sentDay);
  // What the first note used: the best trigger that was there when it went (one dated after it is new by definition).
  const before = ts.filter((t) => !isPrivate(t) && !(t.day && sentDay && t.day.slice(0, 10) > sentDay));
  const done = { trigger: before[0]?.id ?? null, proof: ps[0]?.id ?? null };
  const close: StoryLine = { part: "ask", text: i.mode === "intro" ? "I can still send a short note you can forward, if that helps." : `I can still share how I'd spend the first 30 days. ${CALL}`, cites: ["ask"] };
  if (newer) {
    return {
      ok: true,
      adds: "trigger",
      subject: `Since my note: ${newsLine(newer, nowMs)}`.slice(0, 120),
      lines: [
        { part: "now", text: `Since my note, ${newsLine(newer, nowMs)}.`, cites: [newer.id] },
        { part: "bridge", text: askFirst(newer, fn), cites: [newer.id] },
        close,
      ],
      facts,
    };
  }
  const p2 = ps.find((p) => p.id !== done.proof);
  if (p2) {
    return {
      ok: true,
      adds: "proof",
      subject: p2.kind === "case" ? "One more result that may be useful" : "One more thing that may be useful",
      lines: [{ part: "me", text: `${p2.kind === "case" ? "One more result that may be useful" : "One more thing that may be useful"}: ${lowerFirst(proofLine(p2, fnOk(i.me.fn)))}`, cites: [p2.id] }, close],
      facts,
    };
  }
  const t2 = ts.find((t) => !isPrivate(t) && t.id !== done.trigger);
  if (t2) {
    return {
      ok: true,
      adds: "trigger",
      subject: `One more thought on ${i.company.name ?? "your team"}`,
      lines: [{ part: "now", text: `One more reason I'm writing: ${newsLine(t2, nowMs)}.`, cites: [t2.id] }, { part: "bridge", text: askFirst(t2, fn), cites: [t2.id] }, close],
      facts,
    };
  }
  return { ok: false, gate: { title: "Nothing new to add yet", missing: [MISSING_WORDS.fresh], fixes: [{ key: "follow", label: FIX_WORDS.follow }, IMPROVE_SEAT] }, facts };
}

/* ---------- plain text ---------- */

/** A story as plain paragraphs (no greeting, no sign-off): the voice is put on in lib/moveNote.ts. */
export function storyText(s: Pick<Story, "lines" | "groups">): string {
  return s.groups.map((g) => g.map((k) => s.lines[k].text).join(" ")).join("\n\n");
}

/** A whole note in the plain voice: greeting, the story, the member's first name. */
export function plainNote(s: Story, to: StoryTo | null, myFirst: string): string {
  const first = flat(to?.name).split(" ")[0];
  return [`${first ? `Hi ${first},` : "Hi there,"}`, storyText(s), myFirst].filter(Boolean).join("\n\n");
}

/* ---------- to a fellow fractional about a client of theirs ---------- */

/**
 * A note to a fractional who is in a seat at the company now, or held one there (owner, Dec 23, 2026). The one in the seat
 * is a peer at work with their own client: the note asks how it is going, offers help on their projects and with anything
 * outside their focus, offers to bring them in too, and suggests a call and connecting on Merlin. It never asks them for an
 * introduction or who decides, and never offers the member for the work they are there to do. Someone who left may be asked
 * what it was like, and for an introduction.
 *
 * Every page, the plans along a route and the connector's draft_outreach write it from here, in the member's own voice
 * (lib/moveNote.ts, lib/paths/words.ts).
 */
export type PeerTie = "well" | "quiet" | "never";
export interface PeerNoteIn {
  /** The company by name, or null while it is locked for the member. */
  company: string | null;
  /** The seat is theirs now. */
  now: boolean;
  /** The seat has no dates on file (lib/seatNow.ts): said as past, and since they may still be there, the note never asks for an introduction. */
  undated?: boolean;
  /** "fractional Marketing", or null. */
  fn: string | null;
  tie: PeerTie;
  /** Already connected with the member on Merlin, or a member there: no "connect on Merlin" line. */
  onMerlin: boolean;
  /** The member: their first name, and "a fractional CRO". */
  me: { first: string; as: string };
  /** The seat's claim link, for an invite: it is how they connect. */
  link?: string | null;
}
type PeerTone = { casual: string; neutral: string; formal: string };
export interface PeerNote {
  subject: string;
  sentences: PeerTone[];
  /** The sentences a short voice keeps. */
  short: number[];
  /** Of the short voice's: the ones that go when there still isn't room. */
  spare?: number[];
  /** Which sentence of an entry carries it, where it isn't the first (lib/voice.ts NotePart). */
  holds?: Record<number, number | "all">;
  groups: number[][];
  tail: string | null;
}

/** Quiet: nothing between them for this many days. */
export const QUIET_DAYS = 180;
/**
 * How well the member knows them, from dates and sources on file. Only what is on file: a bare LinkedIn connection has not
 * met, and neither has an entry in their address book with no meeting and no email (Google Contacts alone). Someone they
 * said they know (saved from their own Claude or ChatGPT) has.
 */
export function peerTieOf(k: { src: readonly string[]; last?: string | null; meetings?: number; emails?: number; messages?: number; liMsgLast?: string | null; gsrc?: readonly string[] } | null | undefined, nowMs = Date.now()): PeerTie {
  if (!k) return "never";
  const last = [k.last, k.liMsgLast].filter((x): x is string => !!x).sort().pop() ?? null;
  if (last) return (nowMs - Date.parse(`${last.slice(0, 10)}T12:00:00Z`)) / 86_400_000 > QUIET_DAYS ? "quiet" : "well";
  return (k.meetings ?? 0) > 0 || (k.emails ?? 0) > 0 || (k.messages ?? 0) > 0 || !!k.gsrc?.includes("claude") || k.src.includes("messages") ? "well" : "never";
}

export function peerNote(x: PeerNoteIn): PeerNote {
  const one = (t: string): PeerTone => ({ casual: t, neutral: t, formal: t });
  const seat = x.fn && x.fn !== "Other" ? `the fractional ${x.fn} seat` : "a fractional seat";
  const at = x.company ? `at ${x.company}` : "at a company I follow";
  const intro = `I'm ${x.me.first}, ${x.me.as}`;
  const connect = !x.onMerlin && !x.link;
  const bring: PeerTone = {
    casual: "Happy to help bring you in anywhere I can too.",
    neutral: "I'm happy to help bring you in anywhere I can too.",
    formal: "I'd be glad to help bring you in anywhere I can as well.",
  };
  const tail = x.link ? `${x.now || x.undated ? "Your" : "Your past"} seat is on Merlin, where fractionals share what they know. Claim it with this link and we're connected there.\n${x.link}` : null;
  if (x.now || x.undated) {
    const how = x.company ? `How is it going with ${x.company}?` : "How is it going with your client?";
    const heldAt = `I saw you held ${x.fn && x.fn !== "Other" ? `a fractional ${x.fn} seat` : "a fractional seat"} ${at}. How was it working with them?`;
    const open: PeerTone = !x.now
      ? x.tie === "never"
        ? one(`${intro}, and ${heldAt}`)
        : x.tie === "quiet"
          ? { casual: `It's been a while, and I'd love to catch up. ${heldAt}`, neutral: `It's been a while, and I'd like to catch up. ${heldAt}`, formal: `It's been some time, and I'd like to catch up. ${heldAt}` }
          : one(heldAt)
      : x.tie === "never"
        ? one(`${intro}, and I saw you hold ${seat} ${at}. How is it going with them?`)
        : x.tie === "quiet"
          ? { casual: `It's been a while, and I'd love to catch up. ${how}`, neutral: `It's been a while, and I'd like to catch up. ${how}`, formal: `It's been some time, and I'd like to catch up. ${how}` }
          : one(how);
    const help: PeerTone = {
      casual: "Let me know if you have any projects I can support you on, or if they need help with anything outside your focus.",
      neutral: "Let me know if you have any projects I can support you on, or if they need help with anything outside your focus.",
      formal: "Please let me know if you have any projects I can support you on, or if they need help with anything outside your focus.",
    };
    const call: PeerTone =
      x.tie === "never"
        ? { casual: `Up for a quick call?${connect ? " Let's connect on Merlin too." : ""}`, neutral: `Would you be open to a short call?${connect ? " It would be good to connect on Merlin too." : ""}`, formal: `Would you be open to a short call?${connect ? " It would be good to connect on Merlin as well." : ""}` }
        : { casual: `Let's set up a call${connect ? " and connect on Merlin" : ""}.`, neutral: `Let's set up a call${connect ? " and connect on Merlin" : ""}.`, formal: `Shall we set up a call${connect ? " and connect on Merlin" : ""}?` };
    return { subject: x.tie === "never" ? "Hello from a fellow fractional" : !x.now ? (x.company ? `Your time at ${x.company}` : "Catching up") : x.company ? `How is it going with ${x.company}?` : "Catching up", sentences: [open, help, bring, call], short: [0, 1, 3], ...(x.tie === "quiet" ? { holds: { 0: 1 } } : {}), groups: [[0], [1, 2], [3]], tail };
  }
  const open: PeerTone =
    x.tie === "never"
      ? one(`${intro}, and I saw you held ${seat} ${at}.`)
      : x.tie === "quiet"
        ? { casual: `It's been a while, and I'd love to catch up. I saw you held ${seat} ${at}.`, neutral: `It's been a while, and I'd like to catch up. I saw you held ${seat} ${at}.`, formal: `It's been some time, and I'd like to catch up. I saw you held ${seat} ${at}.` }
        : one(`I saw you held ${seat} ${at}.`);
  const them = x.company ? `the team at ${x.company}` : "the team there";
  return {
    subject: x.company ? `Your time at ${x.company}` : "A quick question",
    sentences: [
      open,
      one("What was it like working with them?"),
      { casual: `I'd love to meet ${them}. If it feels right, would you introduce me?`, neutral: `I'd like to meet ${them}. If it feels right to you, would you be open to introducing me?`, formal: `I'd like to meet ${them}. If it feels right to you, would you be willing to introduce me?` },
      { ...bring, neutral: `${bring.neutral}${connect ? " It would be good to connect on Merlin too." : ""}` },
    ],
    short: [0, 1, 2],
    spare: [1],
    holds: { 2: "all", ...(x.tie === "quiet" ? { 0: 1 } : null) } as Record<number, number | "all">,
    groups: [[0, 1], [2], [3]],
    tail,
  };
}
