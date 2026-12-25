/**
 * Who leads a function at a company, as one of exactly four states (owner, Dec 16, 2026: "if we don't know if they have
 * a sales leader, that's different than knowing they don't have one"):
 *
 *   has        "Has a Sales leader": the person when one is named, their title, since when, and where it comes from
 *   hiring     "Hiring their first Sales leader": a posting for the leader's seat, and no leader found
 *   none       "No Sales leader found": only after the checks below ran and found nobody, with the day checked
 *   unchecked  "Not checked yet": nothing ran that could tell, so nothing is claimed
 *
 * The checks, deterministic and from what is already on file (each recorded with what it found and when):
 *   people     people on file at the company with a leader's title in the function (Head, VP, Director, Chief, CRO),
 *              added by members or read from the company's own website (lib/leaders)
 *   website    the company's team or leadership page, read by the daily website read (CompanyRec.leads): a leader, or a
 *              team page read in the last 90 days that names nobody in the function
 *   members    members who said a full-time leader is in place (leaderReport)
 *   postings   the company's own job postings (lib/read/careers.ts): "reporting to our Head of Sales" says a leader is
 *              there; "reporting to the CEO" or "our first sales hire" says nobody leads it yet; a Head, VP or Director
 *              posting in the function is the leader's seat being hired
 * The state is worked out from the record each time it is read, so a new posting changes it the day it arrives.
 * Never a professional network as a source, never a guess worded as a fact.
 *
 * Pure: type-only imports from the record and relative imports only.
 */
import type { CompanyRec, PersonRec } from "../tableTypes";
import { smallCompany } from "../decidesTitle";
import { roleExpired } from "../roleLevel";
import { throughAnother } from "../oppKind";
import { KNOWN_DAYS, leadsReadAt, leadTitle, pageWords, sinceWords, type CompanyLeads, type LeadLine } from "../leaders/types";
import { leaderTitle, roleFnOf, type CompanyCareers, type CareerRoleView } from "./careers";

export type LeaderState = "has" | "hiring" | "none" | "unchecked";
export type LeaderSource = "people" | "website" | "members" | "posting";
/**
 * How sure the read is. "One read": a single read of their team page listed nobody in the function. That says what
 * the page showed that day, not that the seat is empty: weaker than Likely, which takes the page reading the same way
 * twice or more (CompanyLeads.teamFirst). A team page listing nobody is never Confirmed: an absence can't be.
 */
export type Confidence = "Confirmed" | "Likely" | "One read" | "Not known";

export interface LeaderPerson {
  /** Null when the record names the seat but not the person (a team page outside the US, a posting's "reporting to"). */
  name: string | null;
  title: string;
  /** "2026-02" or "2024", when on file. */
  since: string | null;
  source: LeaderSource;
  /** The person's id on the record, when they are on it. */
  personId?: string;
  /** A fractional or interim leader holds the seat. */
  fractional?: boolean;
}
export interface LeaderCheck {
  what: "people" | "website" | "members" | "postings";
  /** What the member reads: "People on file", "Their team page", "Members' reports", "Their job postings". */
  label: string;
  /** The check could run (a team page was read, the career feed answered). */
  ran: boolean;
  /** It found a leader (or, for postings, said who leads). */
  found: boolean;
  /** When it ran (ISO), when known. */
  at: string | null;
}
export interface LeaderStatus {
  fn: string;
  state: LeaderState;
  person: LeaderPerson | null;
  /** The leader's seat being hired (state "hiring", or a leader posting beside a leader in place). */
  posting: CareerRoleView | null;
  checks: LeaderCheck[];
  /** The newest check that ran (ISO), else null. */
  checkedAt: string | null;
  confidence: Confidence;
  /** The state in words: "Has a Sales leader", "Hiring their first Sales leader", "No Sales leader found", "Not checked yet". */
  head: string;
  /** The facts behind it, one line: "Dana Reyes, Head of Sales since Feb 2026", "Checked their team page Dec 2". */
  line: string;
  /** Where it comes from, in the member's words. */
  source: string;
  /**
   * The team page behind state "none" or a miss, as a member reads it ("sagent.net/leadership"; "their team page" at a
   * hidden company), with the day Merlin read it. `miss`: Merlin reached the page and could not read anyone on it.
   */
  page?: { words: string; at: string; miss?: true };
}

const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const flat = (s: string | null | undefined) => String(s ?? "").replace(/\s+/g, " ").trim();
const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);

/**
 * The function whose leader matters for a member's function: an Enablement or AI GTM fractional sells to the Sales
 * leader, a Product Marketing fractional to the Marketing leader. Every other function to its own.
 */
export const LEAD_FN: Record<string, string> = { Enablement: "Sales", "AI GTM": "Sales", "Product Marketing": "Marketing" };
export const leadFnOf = (fn: string) => LEAD_FN[fn] ?? fn;
/** The function in the words a sentence uses: "sales", "marketing", "RevOps", "customer success". */
export const fnWord = (fn: string) => (/^[A-Z][a-z]/.test(fn) && !/^(?:RevOps|AI GTM)$/.test(fn) ? fn.toLowerCase() : fn);

/** "Dec 2" this year, "Dec 2, 2025" before. */
export function dayWords(iso: string | null | undefined, now: number): string {
  const v = flat(iso);
  if (!/^\d{4}-\d{2}/.test(v)) return "";
  const y = Number(v.slice(0, 4));
  const m = MONTHS[Number(v.slice(5, 7)) - 1] ?? "";
  if (v.length < 10) return `${m} ${y}`;
  const d = Number(v.slice(8, 10));
  return y === new Date(now).getUTCFullYear() ? `${m} ${d}` : `${m} ${d}, ${y}`;
}
/** "under a year", "2 years": how long since a month or year on file. Null without one. */
export function tenureWords(since: string | null | undefined, now: number): string | null {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(flat(since));
  if (!m) return null;
  const start = Date.UTC(Number(m[1]), m[2] ? Number(m[2]) - 1 : 0, 1);
  const months = (now - start) / (30.4 * DAY);
  if (months < 0) return null;
  if (months < 12) return "under a year";
  const y = Math.floor(months / 12);
  return y === 1 ? "about a year" : `${y} years`;
}

const SALES_AND_MARKETING = /^(?:sales\s*(?:&|\+|\/|and)\s*marketing|marketing\s*(?:&|\+|\/|and)\s*sales)$/i;
/** A part of a title that names a whole function on its own ("VP Marketing, Sales & Partnerships"): led too, at the title's level. */
const BARE_FN = /^(?:sales|marketing|revenue|commercial|growth|product|customer success|partnerships|operations|finance|people|hr|technology|business development)$/i;
/**
 * The jobs one title names: "Chief Marketing & Revenue Officer" is a Chief Marketing Officer and a Chief Revenue Officer,
 * "VP Sales and Marketing" leads both. Empty for a title that names one.
 */
export function titleParts(title: string): string[] {
  const t = flat(title).replace(/\bchief\s+([a-z][a-z ]*?)\s*(?:&|\+|\/|\band\b)\s*([a-z][a-z ]*?)\s+officer\b/gi, "Chief $1 Officer & Chief $2 Officer");
  const parts = t.split(/\s*(?:&|\+|\/|\||,|\band\b)\s*/i).filter(Boolean);
  // "VP Marketing & Sales Operations" runs the operations of both, and leads neither.
  if (/\s(?:operations|ops|enablement)$/i.test(parts[parts.length - 1] ?? "")) return [];
  return parts.length > 1 ? parts.filter((p) => leaderTitle(p) || BARE_FN.test(p)) : [];
}

/** A person's title is a leader's in `fn` (and whether it is a fractional or interim one). */
export function leaderIn(title: string | null | undefined, fn: string): { ok: boolean; fractional: boolean } {
  const t = flat(title);
  // "Sales & Marketing" as someone's whole title: they lead both, as a small company's team page puts it.
  const both = SALES_AND_MARKETING.test(t);
  if (!t || (!both && !leaderTitle(t))) return { ok: false, fractional: false };
  const want = leadFnOf(fn);
  // A Chief Revenue Officer, VP Revenue or Head of Revenue leads sales; for a RevOps member they lead revenue too.
  const fits = (part: string) => {
    const f = /^(?:revenue|commercial)$/i.test(part) ? "Sales" : /^product$/i.test(part) ? "Product" : /^technology$/i.test(part) ? "Technology" : roleFnOf(part);
    return f === want || (want === "RevOps" && f === "Sales" && /\b(?:cro|chief revenue|revenue)\b/i.test(part));
  };
  const ok = fits(t) || titleParts(t).some(fits);
  return { ok, fractional: /\b(?:fractional|interim|part[- ]time|advisor)\b/i.test(t) };
}

export interface LeaderIn {
  fn: string;
  c: Pick<CompanyRec, "people" | "engagements"> & Partial<Pick<CompanyRec, "leads" | "hidden" | "cells">> & { careers?: CompanyCareers | null };
  now: number;
}

interface PersonOnFile {
  id: string;
  name: string | null;
  title: string;
  website: boolean;
  at: string | null;
}
/** People on file at the company with a title: company-level people, and the people a seat holder reported to or who hired them. */
function peopleOnFile(c: LeaderIn["c"]): PersonOnFile[] {
  const out: PersonOnFile[] = [];
  const take = (p: PersonRec, company: boolean) => {
    const title = cellV(p.cells.title as { s: string; v?: string } | undefined);
    if (!title) return;
    const rel = cellV(p.cells.relationship as { s: string; v?: string } | undefined);
    if (!company && rel !== "Decision maker" && rel !== "Reported to" && rel !== "Hiring for the seat") return;
    out.push({ id: p.id, name: cellV(p.cells.name as { s: string; v?: string } | undefined), title, website: p.source === "Company website", at: p.site?.at ?? null });
  };
  for (const p of c.people ?? []) take(p, true);
  for (const e of c.engagements ?? []) for (const p of e.people ?? []) take(p, false);
  return out;
}

/** The leader on the company's website or in members' reports for the function. */
function siteLead(leads: CompanyLeads | null | undefined, fn: string): LeadLine | null {
  return leads?.fns.find((l) => l.fn === leadFnOf(fn)) ?? null;
}

/** Roles in the function (or the leader's function) from the career feed, newest first. */
export function rolesInFn(careers: CompanyCareers | null | undefined, fn: string): CareerRoleView[] {
  const want = leadFnOf(fn);
  return (careers?.roles ?? []).filter((r) => !r.old && (r.fn === fn || r.fn === want));
}

/** What the people, the website, members and the postings say about who leads `fn`. */
export function leaderStatus(x: LeaderIn): LeaderStatus {
  const fn = x.fn;
  const lf = leadFnOf(fn);
  const word = fnWord(lf);
  const now = x.now;
  const leads = x.c.leads ?? null;
  const careers = x.c.careers ?? null;
  const inFn = rolesInFn(careers, fn);

  // 1. People on file with a leader's title in the function.
  const people = peopleOnFile(x.c);
  const lp = people.map((p) => ({ p, k: leaderIn(p.title, fn) })).filter((y) => y.k.ok);
  const fullP = lp.find((y) => !y.k.fractional) ?? null;
  const fracP = lp.find((y) => y.k.fractional) ?? null;

  // 2. The website and members (CompanyRec.leads).
  const sl = siteLead(leads, fn);
  const readAt = leads ? leadsReadAt(leads) : null;
  const siteFresh = !!sl && (sl.how === "members" || (!!readAt && now - Date.parse(readAt) <= KNOWN_DAYS * DAY));
  const teamAt = leads?.teamAt ?? null;

  // 3. The postings' own words.
  // An open role on file whose own posting says whom it reports to (EngagementRec.reportsTo) says the same as the career feed's.
  const fed = inFn.map((r) => r.cues?.reportsTo).find((t): t is string => !!t && leaderIn(t, fn).ok) ?? null;
  const openSays = fed ? null : (x.c.engagements ?? []).find((e) => !!e.reportsTo && !e.closed && leaderIn(e.reportsTo, fn).ok) ?? null;
  const reports = fed ?? openSays?.reportsTo ?? null;
  const fedRole = fed ? inFn.find((r) => r.cues?.reportsTo === fed) ?? null : null;
  const reportsRole = fedRole ? { title: fedRole.title, day: fedRole.day } : openSays ? { title: cellV(openSays.cells.role as { s: string; v?: string } | undefined) ?? "open role", day: openSays.posted ?? openSays.opened ?? null } : null;
  const noLeadCue = inFn.find((r) => !r.lead && (r.cues?.founder || r.cues?.first)) ?? null;
  const leadPosting = inFn.find((r) => r.lead && leaderIn(r.title, fn).ok && !leaderIn(r.title, fn).fractional) ?? inFn.find((r) => r.lead && leaderIn(r.title, fn).ok) ?? null;
  // A fractional or interim leader's seat posted on file (the weekly scan's open roles) is the leader's seat too.
  const fracSeat = (x.c.engagements ?? []).find((e) => {
    if (e.yours || roleExpired(e, now) || (e.quiet && throughAnother(e.kind))) return false;
    const open = e.opened ? !e.closed : e.source === "Demand scan" || cellV(e.cells.status as { s: string; v?: string } | undefined) === "Open role";
    const f = cellV(e.cells.function as { s: string; v?: string } | undefined);
    return open && (f === fn || f === lf) && leaderTitle(cellV(e.cells.role as { s: string; v?: string } | undefined) ?? "");
  });

  const checks: LeaderCheck[] = [
    { what: "people", label: "People on file", ran: true, found: !!fullP || !!fracP, at: null },
    { what: "website", label: "Their team page", ran: !!teamAt || (!!sl && sl.how !== "members"), found: !!sl && sl.how !== "members", at: teamAt ?? (sl && sl.how !== "members" ? readAt : null) },
    { what: "members", label: "Members' reports", ran: true, found: !!sl && sl.how === "members", at: null },
    { what: "postings", label: "Their job postings", ran: !!careers, found: !!reports || !!noLeadCue || !!leadPosting, at: careers?.at ?? null },
  ];
  const checkedAt = checks.map((k) => k.at).filter((a): a is string => !!a).sort().pop() ?? null;
  const base = { fn, checks, checkedAt };

  // Has: a person on file first (they have a name), with the website's "since" when it agrees.
  if (fullP || (sl && sl.kind === "full-time") || reports) {
    const since = sl && sl.kind === "full-time" ? sl.since ?? null : null;
    let person: LeaderPerson;
    let confidence: Confidence = "Confirmed";
    let source: string;
    if (fullP) {
      person = { name: fullP.p.name, title: fullP.p.title, since, source: fullP.p.website ? "website" : "people", personId: fullP.p.id };
      source = fullP.p.website ? `From the company's website${fullP.p.at ? `, read ${dayWords(fullP.p.at, now)}` : ""}` : "From people on file";
    } else if (sl && sl.kind === "full-time") {
      const title = sl.how === "members" && sl.role && sl.role !== "Other" ? sl.role : leadTitle({ ...sl, fn: lf });
      person = { name: null, title, since, source: sl.how === "members" ? "members" : "website" };
      source = sl.how === "members" ? (sl.confirmed ? "Confirmed by members" : "A member says so") : `From their team page, read ${dayWords(readAt, now)}`;
      if (!siteFresh || (sl.how === "members" && !sl.confirmed)) confidence = "Likely";
    } else {
      person = { name: null, title: reports!, since: null, source: "posting" };
      source = `From their ${reportsRole!.title} posting${reportsRole!.day ? `, ${dayWords(reportsRole!.day, now)}` : ""}`;
      confidence = "Likely";
    }
    const tenure = tenureWords(person.since, now);
    const who = person.name ? `${person.name}, ${person.title}` : person.title;
    const line = `${who}${person.since ? ` since ${sinceWords(person.since) ?? person.since}` : ""}${tenure === "under a year" ? " (under a year)" : ""}`;
    return { ...base, state: "has", person, posting: leadPosting, confidence, head: `Has a ${word} leader`, line, source };
  }

  // A fractional or interim leader holds the seat (the website or a person on file): the seat is held, not open.
  if (fracP || (sl && (sl.kind === "fractional" || sl.kind === "interim"))) {
    const title = fracP ? fracP.p.title : `${sl!.kind === "interim" ? "Interim" : "Fractional"} ${leadTitle({ ...sl!, fn: lf })}`;
    const person: LeaderPerson = { name: fracP?.p.name ?? null, title, since: sl?.since ?? null, source: fracP ? (fracP.p.website ? "website" : "people") : "website", fractional: true, ...(fracP ? { personId: fracP.p.id } : {}) };
    return { ...base, state: "has", person, posting: leadPosting, confidence: siteFresh || fracP ? "Confirmed" : "Likely", head: `Has a ${word} leader`, line: person.name ? `${person.name}, ${title}` : title, source: fracP ? "From people on file" : `From their team page, read ${dayWords(readAt, now)}` };
  }

  // Nobody found to lead it: the checks that could tell, and what they said.
  const teamSaysNone = !!teamAt && now - Date.parse(teamAt) <= KNOWN_DAYS * DAY;
  const pageW = pageWords(leads?.teamUrl) ?? "their team page";
  // Once is what one read showed; the same page reading the same way twice or more is Likely. Never Confirmed: an absence can't be.
  const teamConf: Confidence = leads?.teamFirst && teamAt && leads.teamFirst < teamAt ? "Likely" : "One read";
  const noneWhy = teamSaysNone ? `Not listed on ${pageW}, read ${dayWords(teamAt, now)}` : noLeadCue ? `Their ${noLeadCue.title} posting ${noLeadCue.cues?.founder ? "reports to the CEO" : "calls it the first hire"}` : null;
  const pageOf = teamSaysNone ? { page: { words: pageW, at: teamAt! } } : {};

  if (leadPosting || fracSeat) {
    const title = leadPosting ? leadPosting.title : cellV(fracSeat!.cells.role as { s: string; v?: string } | undefined) ?? `Fractional ${lf} leader`;
    const day = leadPosting ? leadPosting.day : fracSeat!.posted ?? fracSeat!.opened ?? null;
    // "Their first" only at a company of up to 50 people: at a bigger one, a page that lists nobody says nothing of who came before.
    const first = !!noneWhy && smallCompany(cellV(x.c.cells?.employees as { s: string; v?: string } | undefined));
    return {
      ...base,
      ...pageOf,
      state: "hiring",
      person: null,
      posting: leadPosting,
      confidence: "Confirmed",
      head: first ? `Hiring their first ${word} leader` : `Hiring a ${word} leader`,
      line: `Posted ${title}${day ? `, ${dayWords(day, now)}` : ""}`,
      source: leadPosting ? "From their job posting" : "From the open role on file",
    };
  }

  if (noneWhy) {
    return {
      ...base,
      ...pageOf,
      state: "none",
      person: null,
      posting: null,
      confidence: teamSaysNone ? teamConf : "Likely",
      head: `No ${word} leader found`,
      line: noneWhy,
      source: teamSaysNone ? "From their team page" : `From their ${noLeadCue!.title} posting`,
    };
  }

  // Merlin reached their team page and could not read anyone on it (cut short, drawn by script): said as that.
  const miss = leads?.teamMiss ?? null;
  if (miss) {
    const words = pageWords(miss.url) ?? "their team page";
    return {
      ...base,
      state: "unchecked",
      person: null,
      posting: null,
      confidence: "Not known",
      head: "Not checked yet",
      line: `Merlin could not read ${words} on ${dayWords(miss.at, now)}`,
      source: `Could not read ${words}`,
      page: { words, at: miss.at, miss: true },
    };
  }

  return {
    ...base,
    state: "unchecked",
    person: null,
    posting: null,
    confidence: "Not known",
    head: "Not checked yet",
    line: `Who leads ${word} here is not on file`,
    source: "Nothing on file can tell yet",
  };
}

/** The state as a short label for a list or a signal row: "Has a Sales leader: Dana Reyes, Head of Sales". */
export function leaderWords(s: LeaderStatus): string {
  if (s.state === "has") return `${s.head}: ${s.person?.name ? `${s.person.name}, ${s.person.title}` : s.person?.title}`;
  if (s.state === "hiring") return `${s.head}: ${s.line.replace(/^Posted /, "")}`;
  if (s.state === "none") return `${s.head}. ${s.line}`;
  return `Who leads ${fnWord(leadFnOf(s.fn))}: not checked yet`;
}

/** The ask that settles "Not checked yet": "Who leads sales here?". */
export const whoLeadsAsk = (fn: string) => `Who leads ${fnWord(leadFnOf(fn))} here?`;
/** The title the "Who leads" form starts with: "Head of Sales". */
export const leaderTitleFor = (fn: string) => `Head of ${leadFnOf(fn)}`;

/** Who leads the member's function at a company, from its record (null with no function named). */
export function leaderOfRec(c: LeaderIn["c"] | null | undefined, fn: string | null | undefined, now = Date.now()): LeaderStatus | null {
  return c && fn && fn !== "Other" && fn !== "Executive" ? leaderStatus({ fn, c, now }) : null;
}

/**
 * Crystal Ball's leadership-gap signal in the read's words. "No Sales leader found" only when the read's checks ran and
 * found nobody (state "none"); with nothing checked, "Who leads sales is not checked yet" and the one-tap ask (`ask`);
 * with a leader on file or the seat posted, what the read says instead (`line`, in place of the signal's own line).
 */
export function gapWords(st: LeaderStatus | null, fn: string | null | undefined): { title: string; chip: string; line: string | null; ask: boolean } {
  const f = fn && fn !== "Other" && fn !== "Executive" ? fnWord(leadFnOf(fn)) : null;
  if (st?.state === "none") return { title: st.head, chip: "No leader found", line: null, ask: false };
  if (st?.state === "has") return { title: st.head, chip: "Leader on file", line: st.line, ask: false };
  if (st?.state === "hiring") return { title: st.head, chip: "Hiring a leader", line: st.line, ask: false };
  return { title: f ? `Who leads ${f} is not checked yet` : "Leader not checked yet", chip: "Not checked yet", line: st ? st.source : "Nothing on file can tell yet", ask: !!f };
}
