/**
 * Find who I know (RN_FINDWHO=1): the page's types and words. Pure, so the server (findwho.ts), the page
 * (app/post/ui3/warm2/find) and the checks (scripts/test-findwho.mts) read the same rules.
 */
import { plural, type W2Card, type W2Co } from "./warm2Core";

/** Rows on the first page of a list, and on each page after it. */
export const FW_PAGE = 7;
export const FW_MORE = 25;
export const pageSize = (from: number) => (from ? FW_MORE : FW_PAGE);
/** How long the numbers say what they were before. */
export const FW_BEFORE_DAYS = 7;

export type FwTab = "best" | "rest";
/** How the member knows someone, by the source that shows it. */
export type FwIcon = "calendar" | "gmail" | "google";

export interface FwPart {
  k: "calendar" | "contacts" | "gmail";
  n: number;
  done: boolean;
}

export interface FwNumbers {
  people: number;
  cos: number;
  hiring: number;
}

export interface FwState {
  on: true;
  /** start: nothing of Google is kept yet. looking: a look runs. results: it waits for Keep. after: Google is kept. */
  phase: "start" | "looking" | "results" | "after";
  /** connected: one tap looks. signedOut: Google wants a new sign-in. can: Google can be connected here. */
  google: "connected" | "signedOut" | "can" | "no";
  /** The last look found Google not answering. */
  failed: boolean;
  parts: FwPart[];
  /** Gmail itself was read (its headers, RN_GOOGLE_GMAIL): only then may the page say "emailed" about a source. */
  mail: boolean;
}
/** What the member has now: the headline, the numbers and the one main button. */
export interface FwNow {
  on: true;
  now: FwNumbers;
  /** What the numbers were before the last Keep, for a week. */
  before: FwNumbers | null;
  /** Companies that fit the member at all, for a page with no way in yet. */
  fits: number;
  /** The best way in. */
  top: W2Card | null;
}

export interface FwWay extends W2Card {
  /** "You met Marcus Oyelaran, their CEO, 3 times". */
  line: string;
}
export interface FwWays {
  on: true;
  n: number;
  from: number;
  rows: FwWay[];
}

export interface FwRow {
  /** Hashed for this member (lib/google/find.ts findId): never their address. */
  id: string;
  name: string;
  first: string;
  title: string | null;
  co: Pick<W2Co, "id" | "name" | "site"> | null;
  how: { ic: FwIcon; say: string };
  /** `short` is the table's, `say` the card's: "Hiring now", "Hiring a fractional Sales leader". */
  why: { say: string; short: string; tone: "b" | "g" } | null;
  /** Ticked before the member touches anything. */
  tick: boolean;
  /** For the card at the side. */
  met: number;
  last: string | null;
  firstMet: string | null;
  saved: boolean;
  mail: boolean;
}
export interface FwResults {
  on: true;
  /** The look these came from: Keep names it, so a newer one is never kept unseen. */
  at: string;
  /** Each tab's people, and how many of them are ticked to begin with. */
  best: { n: number; ticked: number };
  rest: { n: number; ticked: number };
  /** Everyone under Best matches is at a company that fits. */
  allFit: boolean;
  tab: FwTab;
  from: number;
  rows: FwRow[];
}
export interface FwPeople {
  on: true;
  n: number;
  from: number;
  rows: { id: string; member: string | null; name: string; title: string | null; co: string | null; proof: string | null }[];
}

/**
 * The ticks as the page sends them: each tab as it came ("std"), all or none, and the people the member changed one by one.
 * The whole list never travels: most of it was never on the screen.
 */
export type FwAll = "std" | "all" | "none";
export interface FwPick {
  best: FwAll;
  rest: FwAll;
  flip: string[];
}
export const tickOf = (tick: boolean, all: FwAll, flipped: boolean) => (all === "std" ? tick : all === "all") !== flipped;

/* ---------- words ---------- */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const parts = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? { y: Number(m[1]), mo: Number(m[2]) - 1, d: Number(m[3]) } : null;
};
/** "Dec 11" within the last year, else "Dec 2024": a day alone always means the last time it came round. */
export function dayOf(d: string | null, nowMs: number): string | null {
  const p = d ? parts(d) : null;
  if (!p) return null;
  return Math.abs(nowMs - Date.UTC(p.y, p.mo, p.d)) < 330 * 86_400_000 ? `${MON[p.mo]} ${p.d}` : `${MON[p.mo]} ${p.y}`;
}
const onDay = (d: string | null, nowMs: number) => ((x) => (x ? ` ${/ \d{4}$/.test(x) ? "in" : "on"} ${x}` : ""))(dayOf(d, nowMs));

export interface Touches {
  met: number;
  last: string | null;
  next?: string | null;
  /** An email either way that Gmail itself showed: only then "You emailed them". */
  emailed: boolean;
  saved: boolean;
}
/** Google's "Other contacts" are addresses Gmail saved by itself. They prove no email, so the page never says one was sent. */
export function howOf(t: Touches, nowMs: number): FwRow["how"] {
  if (t.met > 1) return { ic: "calendar", say: `Met ${t.met.toLocaleString("en-US")} times` };
  if (t.met === 1) return { ic: "calendar", say: ((x) => (x ? `Met ${x}` : "Met once"))(dayOf(t.last, nowMs)) };
  if (t.next) return { ic: "calendar", say: ((x) => (x ? `Meeting ${x}` : "Meeting soon"))(dayOf(t.next, nowMs)) };
  if (t.emailed) return { ic: "gmail", say: "You emailed them" };
  return t.saved ? { ic: "google", say: "In your contacts" } : { ic: "gmail", say: "Saved in your Gmail" };
}
/** The side card's headline. */
export function sideHead(r: Pick<FwRow, "first" | "met" | "last" | "firstMet" | "saved" | "mail" | "how">, nowMs: number): string {
  if (r.met > 1) {
    const p = r.firstMet ? parts(r.firstMet) : null;
    const since = p && nowMs - Date.UTC(p.y, p.mo, p.d) < 330 * 86_400_000 ? ` since ${LONG[p.mo]}` : "";
    return `You met ${r.first} ${r.met.toLocaleString("en-US")} times${since}.`;
  }
  if (r.met === 1) return `You met ${r.first}${onDay(r.last, nowMs) || " once"}.`;
  if (/^Meeting/.test(r.how.say)) return `You meet ${r.first} soon.`;
  if (r.mail) return `You emailed ${r.first}.`;
  return r.saved ? `${r.first} is in your contacts.` : `Your Gmail saved ${r.first}.`;
}

/** "You met Marcus Oyelaran, their CEO, 3 times": the member's own tie to the person who can get them in. */
export function wayLine(w: { name: string; title: string | null; there: string }, t: Touches | null, src: "google" | "linkedin" | "csv" | "other", nowMs: number): string {
  // Only someone who is there today is "their CEO". Anyone else is told by what they know or did there.
  if (!/^(decides|works|holds a seat) there$/.test(w.there)) return `${w.name} ${w.there}`;
  const role = w.title && w.title.length <= 44 && !/[@|,;]| at /.test(w.title) ? `, their ${w.title}` : "";
  const mid = role ? `${role},` : "";
  if (t?.met) return t.met > 1 ? `You met ${w.name}${mid} ${t.met.toLocaleString("en-US")} times` : `You met ${w.name}${mid}${onDay(t.last, nowMs) || " once"}`;
  if (t?.emailed) return `You emailed ${w.name}${role}`;
  if (src === "google") return t?.saved ? `${w.name}${mid} is in your contacts` : `${w.name}${mid} is saved in your Gmail`;
  if (src === "linkedin") return `${w.name}${mid} is a LinkedIn connection`;
  if (src === "csv") return `${w.name}${mid} is in your contacts file`;
  return `${w.name} ${w.there}`;
}

/** What the button looks through. Gmail's own list of saved people proves no email, so it is called what it is. */
export const sourcesOf = (mail: boolean) =>
  [
    ["google-calendar", "People you met"],
    ["gmail", mail ? "People you emailed" : "People saved in Gmail"],
    ["google", "People in your contacts"],
  ] as const;

export const reachHead = (s: Pick<FwNow, "now" | "fits">) =>
  s.now.cos ? `${plural(s.now.cos, "company", "companies")} you can get into.` : s.fits ? `${plural(s.fits, "company fits", "companies fit")} you.` : "See who can get you in.";
export function foundHead(r: Pick<FwResults, "best" | "rest" | "allFit">): string {
  const n = r.best.n;
  if (n) return r.allFit ? `You know ${plural(n, "person", "people")} at companies that fit you.` : `You know ${plural(n, "person", "people")} who can help you.`;
  return r.rest.n ? "Nobody at a company that fits you yet." : "Your Google account has nobody to add yet.";
}
export const keepSay = (n: number) => (n ? `Keep ${plural(n, "person", "people")}` : "Keep nobody");
