/**
 * How a tie reads, in one word, and the one line of evidence behind it (owner, 2026-12-14: a company sat at the top of
 * Your strongest warm paths on 3 LinkedIn messages, the last in October 2020). Every surface that shows how well the
 * member knows someone reads this, so the word is the same everywhere. Pure: no I/O, relative imports only, so the
 * server, the app and the checks all read it.
 *
 * The labels, checked in this order (days counted from the last dated contact):
 *
 *   Strong       two-way contact in the last STRONG_DAYS (90) days: a meeting, mail both ways, LinkedIn messages both
 *                ways, or messages on Merlin both ways.
 *   Warm         real contact in the last WARM_DAYS (365) days: a meeting, an email or a message, either way.
 *   Established  real history and no recent contact: the last contact 1 to 2 years ago, contact with no date on
 *                file, a time together or a client within DORMANT_DAYS (2 years) or still going, a recommendation.
 *   Dormant      real history, all of it over DORMANT_DAYS (2 years) ago.
 *   Connected    connected (LinkedIn, a contacts file, linked on Merlin) with no real contact on record.
 *   Through your pod  reserved for pods, which are off: never given today.
 *
 * Inside a label the same recency decay as Your way in orders ties (rank.ts evidenceStrength), never a second one.
 */
import { evidenceStrength, type Evidence } from "./rank";

export type TieLabel = "Strong" | "Warm" | "Established" | "Dormant" | "Connected" | "Through your pod";

/** Strongest first. "Through your pod" is reserved (pods are off) and sits with Connected until it is used. */
export const TIE_LABELS: readonly TieLabel[] = ["Strong", "Warm", "Established", "Dormant", "Connected"];
/** Reserved for pods (off): never returned by tieLabelOf. */
export const POD_LABEL: TieLabel = "Through your pod";

/** Two-way contact this recent is Strong. */
export const STRONG_DAYS = 90;
/** Real contact this recent is Warm. */
export const WARM_DAYS = 365;
/** History older than this, with nothing since, is Dormant. */
export const DORMANT_DAYS = 730;

/** A label's place, strongest first (0). Unknown or null last. */
export const tieRank = (l: TieLabel | null | undefined): number => {
  const i = l ? TIE_LABELS.indexOf(l) : -1;
  return i < 0 ? TIE_LABELS.length : i;
};
/** Strong and Warm: contact this year. These sort ahead of every other tie. */
export const isFresh = (l: TieLabel | null | undefined) => l === "Strong" || l === "Warm";
export const isTieLabel = (x: unknown): x is TieLabel => typeof x === "string" && ((TIE_LABELS as readonly string[]).includes(x) || x === POD_LABEL);

/** The chip's hint, one line, the same thresholds as above. */
export const TIE_HINT: Record<TieLabel, string> = {
  Strong: "In touch both ways in the last 3 months",
  Warm: "In touch in the last 12 months",
  Established: "Real history, no contact in the last year",
  Dormant: "Real history, no contact in over 2 years",
  Connected: "Connected, no contact on record",
  "Through your pod": "Through a fractional in your pod",
};

const DAY = 86_400_000;
const dayMs = (day: string | null | undefined) => (day ? Date.parse(`${day.slice(0, 10)}T12:00:00Z`) : NaN);
const daysSince = (day: string | null | undefined, nowMs: number): number | null => {
  const t = dayMs(day);
  return Number.isFinite(t) ? Math.max(0, (nowMs - t) / DAY) : null;
};
const yearOf = (nowMs: number) => new Date(nowMs).getUTCFullYear();

/** Real contact: a meeting, an email or a message. Its last day, and whether it went both ways. */
function contactOf(e: Evidence): { last: string | null; both: boolean } | null {
  switch (e.kind) {
    case "met":
      return e.meetings > 0 || e.emails > 0 ? { last: e.last, both: e.meetings > 0 || !!e.both } : null;
    case "messages":
      return e.count > 0 ? { last: e.last, both: !!e.both } : null;
    case "limsg":
      return e.count > 0 ? { last: e.last, both: e.both } : null;
    default:
      return null;
  }
}

/** History without a contact date: true while it is still going or ended within DORMANT_DAYS, false when older, null for none. */
function historyOf(e: Evidence, nowMs: number): boolean | null {
  switch (e.kind) {
    case "together":
    case "client":
    case "reported":
      if (e.active) return true;
      return e.endYear === null ? true : (yearOf(nowMs) - e.endYear) * 365.25 <= DORMANT_DAYS;
    case "colleague":
      return true;
    case "vouch":
      return e.rec ? true : null;
    default:
      return null;
  }
}

export interface TieGrade {
  label: TieLabel;
  /** The last dated contact (YYYY-MM-DD), or null. */
  last: string | null;
  /** The strength inside the label (rank.ts linkStrength): orders ties of one label. */
  strength: number;
}

/**
 * One tie, graded: the label and the day of its last contact. A tie rests on several pieces of evidence (a meeting and
 * LinkedIn messages); the latest contact across them decides the label.
 */
export function gradeTie(evidence: readonly Evidence[], nowMs: number): TieGrade {
  let last: string | null = null;
  let lastD = Infinity;
  let strongBoth = false;
  let undated = false;
  for (const e of evidence) {
    const c = contactOf(e);
    if (!c) continue;
    const d = daysSince(c.last, nowMs);
    if (d === null) {
      undated = true;
      continue;
    }
    if (d < lastD) (lastD = d), (last = c.last!.slice(0, 10));
    if (c.both && d <= STRONG_DAYS) strongBoth = true;
  }
  let recentHistory = false;
  let oldHistory = false;
  let strength = 0;
  for (const e of evidence) {
    strength = Math.max(strength, evidenceStrength(e, nowMs));
    const h = historyOf(e, nowMs);
    if (h === true) recentHistory = true;
    else if (h === false) oldHistory = true;
  }
  const label: TieLabel = strongBoth
    ? "Strong"
    : lastD <= WARM_DAYS
      ? "Warm"
      : lastD <= DORMANT_DAYS || recentHistory || (undated && lastD === Infinity)
        ? "Established"
        : lastD < Infinity || oldHistory
          ? "Dormant"
          : "Connected";
  return { label, last, strength };
}

/** The label alone. */
export const tieLabelOf = (evidence: readonly Evidence[], nowMs: number): TieLabel => gradeTie(evidence, nowMs).label;

/** Which tie is stronger: the label first, then the strength inside it, then the later contact. Negative: a first. */
export function tieCmp(a: TieGrade, b: TieGrade): number {
  return tieRank(a.label) - tieRank(b.label) || b.strength - a.strength || (b.last ?? "").localeCompare(a.last ?? "");
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "October 2020". */
export const monthYear = (day: string | null | undefined): string | null => {
  const t = dayMs(day);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const many = (n: number, one: string, more: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;

/** One piece of evidence as words, or null when it says nothing a member can check. */
function evidenceWords(e: Evidence, nowMs: number): string | null {
  const when = (day: string | null) => {
    const m = monthYear(day);
    return m ? `, last ${m}` : "";
  };
  const gap = (y: number | null) => (y === null ? null : yearOf(nowMs) - y);
  switch (e.kind) {
    case "met": {
      const parts = [e.meetings > 0 ? many(e.meetings, "meeting", "meetings") : "", e.emails > 0 ? many(e.emails, "email", "emails") : ""].filter(Boolean);
      return parts.length ? `${parts.join(" and ")}${when(e.last)}` : e.said ? "You said you know them" : null;
    }
    case "messages":
      return e.count > 0 ? `${many(e.count, "message", "messages")} on Merlin${when(e.last)}` : null;
    case "limsg":
      return e.count > 0 ? `${many(e.count, "LinkedIn message", "LinkedIn messages")}${when(e.last)}` : null;
    case "together":
      return e.active ? "Working together now" : e.endYear !== null ? `Worked together until ${e.endYear}` : "Worked together";
    case "client":
      return e.active ? "Your client now" : e.endYear !== null ? `Your client until ${e.endYear}` : "Your client before";
    case "reported":
      return e.active ? "Works with them now" : e.endYear !== null ? `Worked with them until ${e.endYear}` : "Worked with them";
    case "colleague":
      return "Works where they hold a seat now";
    case "vouch":
      return e.rec ? (e.theirs ? "Recommended you on LinkedIn" : "You recommended them on LinkedIn") : e.theirs ? "Endorsed you on LinkedIn" : "You endorsed them on LinkedIn";
    case "linked":
      return "Connected with you on Merlin";
    case "peer":
      return null;
    case "linkedin": {
      const y = e.since && /^\d{4}/.test(e.since) ? e.since.slice(0, 4) : null;
      return y ? `Connected on LinkedIn since ${y}` : "Connected on LinkedIn";
    }
    case "invited":
      return e.out ? "You invited them on LinkedIn" : "Invited you on LinkedIn";
    case "contact":
      return "In your contacts";
    case "sameplace":
      return e.year !== null && (gap(e.year) ?? 99) <= 3 ? `At the same company in ${e.year}` : "At the same company before";
    default:
      return null;
  }
}

/**
 * The one line behind a tie: its latest real contact when there is one ("3 LinkedIn messages, last October 2020"),
 * else what it rests on, strongest first ("Worked together until 2019", "Connected on LinkedIn since 2018"). Null when
 * nothing on file says it in words.
 */
export function tieLine(evidence: readonly Evidence[], nowMs: number): string | null {
  let pick: Evidence | null = null;
  let pickD = Infinity;
  for (const e of evidence) {
    const c = contactOf(e);
    if (!c) continue;
    const d = daysSince(c.last, nowMs) ?? Infinity;
    if (!pick || d < pickD || (d === pickD && evidenceStrength(e, nowMs) > evidenceStrength(pick, nowMs))) (pick = e), (pickD = d);
  }
  if (pick) return evidenceWords(pick, nowMs);
  const rest = evidence.filter((e) => evidenceWords(e, nowMs)).sort((a, b) => evidenceStrength(b, nowMs) - evidenceStrength(a, nowMs));
  return rest.length ? evidenceWords(rest[0], nowMs) : null;
}

/** What the member's own sources hold for one person (lib/paths/find.ts Contact), the fields a tie reads. */
export interface TieContact {
  meetings?: number;
  emails?: number;
  both?: boolean;
  lastMet?: string | null;
  msgCount?: number;
  msgLast?: string | null;
  msgBoth?: boolean;
  liMsg?: { sent: number; received: number; first?: string; last: string };
  vouch?: string;
  invited?: { out: boolean };
  connected?: string | null;
  src?: readonly string[];
  gsrc?: readonly string[];
}

/** Saved from the member's own Claude or ChatGPT as someone they know, with no count of meetings or emails: their word, said as that. */
export const saidKnown = (c: Pick<TieContact, "gsrc" | "meetings" | "emails">): boolean => !c.meetings && !c.emails && !!c.gsrc?.includes("claude");

/** One contact's evidence, as Your way in reads it (ways.ts), from the member's own sources alone. */
export function contactEvidence(c: TieContact): Evidence[] {
  const ev: Evidence[] = [];
  if ((c.meetings ?? 0) > 0 || (c.emails ?? 0) > 0) ev.push({ kind: "met", meetings: c.meetings ?? 0, emails: c.emails ?? 0, both: c.both, last: c.lastMet ?? null });
  else if (saidKnown(c)) ev.push({ kind: "met", meetings: 0, emails: 0, last: null, said: true });
  else if (c.src?.includes("google") || c.src?.includes("csv")) ev.push({ kind: "contact" });
  if (c.msgCount) ev.push({ kind: "messages", count: c.msgCount, last: c.msgLast ?? null, both: !!c.msgBoth });
  if (c.liMsg) ev.push({ kind: "limsg", count: c.liMsg.sent + c.liMsg.received, both: c.liMsg.sent > 0 && c.liMsg.received > 0, last: c.liMsg.last });
  if (c.vouch) ev.push({ kind: "vouch", rec: /[rR]/.test(c.vouch), theirs: /[re]/.test(c.vouch) });
  if (c.invited) ev.push({ kind: "invited", out: c.invited.out });
  else if (c.src?.includes("linkedin")) ev.push({ kind: "linkedin", since: c.connected ?? null });
  return ev;
}

/** A tie as the screens carry it: the label, the last contact (YYYY-MM-DD) and the line. */
export interface TieView {
  label: TieLabel;
  last: string | null;
  line: string | null;
}
export function tieView(evidence: readonly Evidence[], nowMs: number): TieView & { strength: number } {
  const g = gradeTie(evidence, nowMs);
  return { label: g.label, last: g.last, line: tieLine(evidence, nowMs), strength: g.strength };
}
