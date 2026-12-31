/**
 * Case share (Pro): a member turns a ready Evidence Bank case study into a designed one-page case
 * study for prospects, at its own Merlin address, one link per prospect: /c/<token>.
 *
 * State.caseShare[memberId] holds the member's links. Each link has its own unguessable token
 * (24 random bytes, base64url: 32 characters), the prospect it was made for (a name, and if the
 * member gave them, a company and an email), whether the client's name is hidden on it, whether it
 * is on, and what Merlin saw of it, first-party only:
 *   - each open (a page load from a reader not seen in the last REOPEN_MS), with the reader's key;
 *   - the seconds the page was on screen (visibility-based, the server believes no more than the time
 *     that passed), the sections reached;
 *   - the readers, by a random id in a first-party cookie the beacon sets (never an IP address, never
 *     a fingerprint, no third-party script): a second reader on the same link was likely forwarded.
 *
 * Owner decisions (Dec 17, 2026):
 *  - Pro only (Pro, Ultra and the trial; with Evidence Bank open). Free sees what it is and the way
 *    to get it. While the owner is off Pro their pages read "This page is no longer shared"; the
 *    links are kept and come back on Pro.
 *  - The client is NAMED by default (the member has the client's permission). "Hide the client's
 *    name" on a link switches that page to the description (industry and revenue band), and the
 *    case's words are scrubbed of the name and website (lib/evidence/store.ts safeText).
 *  - No "Confirmed by client" mark: Merlin has no way for a client to confirm a quote yet.
 *  - Nothing is ever sent by Merlin. The member copies the link or uses their own email.
 *  - A link can be turned off at any time; its page then reads "This page is no longer shared".
 *  - Public pages: noindex, never the member's email, nothing of Merlin's beyond the case.
 *  - Who opened it (the prospect's name) is shown only to the member who made the link.
 *
 * Pure: no imports from lib/table.ts.
 */
import type { PaperDoc } from "../cases/paper";


export interface ShareTo {
  /** The prospect's name, as the member typed it. */
  name: string;
  /** Their company, a name or a website, as typed (a website reads as its host). */
  company?: string;
  /** Their email, only so Follow up now can open the member's own email. Never on the public page. */
  email?: string;
}

export interface ShareOpen {
  at: string;
  /** The reader's key (an index into `readers`). */
  r: number;
}

export interface ShareReader {
  /** A short hash of the random id in the reader's cookie. Never the id itself, never an IP. */
  k: string;
  first: string;
  last: string;
  /** The last time a beacon from this reader was believed: seconds are counted only up to the time since. */
  beat: string;
}

export interface ShareLink {
  /** The member's handle for the link ("sl_..."): what the app sends to change it. */
  id: string;
  /** The page's address: /c/<token>. */
  token: string;
  caseId: string;
  to: ShareTo;
  /** The client's name hidden on this page (the description instead). Off by default. */
  hideClient: boolean;
  on: boolean;
  createdAt: string;
  offAt?: string;
  opens: ShareOpen[];
  readers: ShareReader[];
  /** Seconds on page, all readers. */
  secs: number;
  /** Sections reached (SECTIONS ids), in page order. */
  reached: string[];
  /** The member dismissed the Home move for the opens until then. */
  doneAt?: string;
  /** The last return alert (at most one each RETURN_ALERT_MS). */
  backAlertAt?: string;
  /** The end of a short address, /c/<words>-<short> (RN_PULSE_CASE): 12 letters and digits, picked at random. */
  short?: string;
  /** The client's name was hidden after the address with it was sent, so this is a new address the buyer needs. Gone once they open it. */
  movedAt?: string;
  /** Made with the two-page case studies on (RN_CASES): it opens as one, whatever the switch says later. The client shows only while the case names them. */
  paper?: true;
  /** Seconds each part of the page was in front of a reader (SECTIONS ids). */
  parts?: Record<string, number>;
  /** A reader tapped Talk to <member>: when, and which reader. */
  asks?: ShareOpen[];
  /** Made for a post or many people (RN_EVBANK). `to.name` is what the member called it. It counts opens, and never says who. */
  many?: true;
  /** When the member's Slack was last told of an open, by reader: once for each a day (RN_EVBANK, lib/evbank/slack.ts). */
  posted?: Record<string, string>;
  /** `many`: opens by the member's day. */
  days?: Record<string, number>;
  /** The last time its own member opened it. Their visits never count. */
  ownAt?: string;
}

/** State.caseShare: by member id. */
export type CaseShareState = Record<string, ShareLink[]>;

/** How much a member and a link keep. */
export const CASE_SHARE_KEEP = {
  /** Links a member keeps in all. */
  links: 300,
  /** Links on one case. */
  perCase: 60,
  /** New links a member makes in a UTC day. */
  daily: 60,
  /** Opens a link keeps (the newest). */
  opens: 100,
  /** Readers a link keeps. */
  readers: 20,
  name: 80,
  company: 120,
  email: 160,
} as const;

/** A page load from the same reader within this time is the same open. */
export const REOPEN_MS = 10 * 60_000;
/** At most one "is back" alert a link in this time. */
export const RETURN_ALERT_MS = 6 * 3_600_000;
/** Seconds one beacon may add, at most. */
export const BEAT_SECS = 60;
/** Opens this recent make a Follow up now move on Home. */
export const MOVE_FRESH_MS = 3 * 86_400_000;
/** Home shows at most this many. */
export const MOVES_SHOWN = 3;

/** Days a link for many people counts its opens on. */
export const MANY_DAYS = 90;
/** Taps on Talk to <member> a link keeps, and how long the same reader's next one is the same ask. */
export const ASKS_KEPT = 20;
export const ASK_AGAIN_MS = 86_400_000;

/** The page's sections, in order, with the words the member reads ("Read to the problem"). */
export const SECTIONS = [
  { id: "top", label: "the top" },
  { id: "results", label: "the results" },
  { id: "problem", label: "the problem" },
  { id: "did", label: "what was done" },
  { id: "quote", label: "the quote" },
  { id: "end", label: "the end" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];
export const SECTION_IDS: readonly string[] = SECTIONS.map((s) => s.id);

/** A page token: 32 characters of base64url. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
export const isShareToken = (t: unknown): t is string => typeof t === "string" && TOKEN_RE.test(t);
/** A short address's end: letters and digits that can't be mistaken for each other. 12 of them are 59 bits. */
export const SHORT_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
export const SHORT_RE = /(?:^|-)([a-hjkmnp-z2-9]{12})$/;
/** What a page's address may be: a token, or words that end in a short one. */
export const isPageKey = (t: unknown): t is string => isShareToken(t) || (typeof t === "string" && (t as string).length <= 90 && /^[a-z0-9-]+$/.test(t) && SHORT_RE.test(t));
/** Words in an address: "Alderbrook Labs" is "alderbrook-labs". */
export const slugWords = (t: string, max = 28): string =>
  t
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, max)
    .replace(/^-+|-+$/g, "");
/** The words before the random end: the client while it is named, then the buyer's first name. */
export const addressWords = (client: string | null | undefined, buyer: string): string => [slugWords(client ?? ""), slugWords(buyer.trim().split(/\s+/)[0] ?? "", 20)].filter(Boolean).join("-");
/** "Dana, Larkfield Energy" or "Dana at Larkfield Energy": who a link is for, from one field. */
export function whoFor(raw: string): { name: string; company: string } {
  const t = raw.replace(/\s+/g, " ").trim();
  const m = /^(.+?)(?:\s*,\s*|\s+(?:at|from)\s+)(.+)$/i.exec(t);
  return m ? { name: m[1].trim(), company: m[2].trim() } : { name: t, company: "" };
}
/** A link's handle. */
export const LINK_ID_RE = /^sl_[A-Za-z0-9_-]{12}$/;

/* ---------- the words ---------- */

export const SHARE_NAME = "Share";
export const PRO_SHARE = "Sharing a case study is on Pro.";
export const PRO_SHARE_LINE = "You see when each prospect reads it.";
export const NOT_YOURS_LINK = "That link isn't one of yours.";
export const ONLY_READY_SHARE = "Finish this case study to share it.";
export const NEEDS_NAME = "Add who it's for.";
export const BAD_EMAIL = "That email doesn't look right. Fix it or leave it blank.";
export const TOO_MANY_LINKS = `A case study holds ${CASE_SHARE_KEEP.perCase} links. Turn one off and remove it first.`;
export const TOO_MANY_TODAY = `You can make ${CASE_SHARE_KEEP.daily} links a day. Make more tomorrow.`;
export const NO_LONGER = "This page is no longer shared";
export const VIEW_NOTE = (first: string) => `${first} sees when this page is opened.`;

/** A problem to say in a sentence, with the status for the route and the upgrade link on a plan refusal. */
export class ShareProblem extends Error {
  constructor(
    message: string,
    public status = 400,
    public upgrade?: string,
  ) {
    super(message);
  }
}

/* ---------- what leaves the server ---------- */

/** A link as its own member reads it (Evidence Bank's Share sheet). */
export interface LinkView {
  id: string;
  url: string;
  caseId: string;
  to: ShareTo;
  hideClient: boolean;
  on: boolean;
  createdAt: string;
  opens: number;
  /** Opens that were a reader coming back. */
  returns: number;
  /** Readers after the first: likely forwarded. */
  newReaders: number;
  secs: number;
  reached: string[];
  firstAt: string | null;
  lastAt: string | null;
  /** Only with RN_PULSE_CASE: seconds by part, in page order, and the newest time a reader asked to talk (null once Mark done). */
  parts?: { id: SectionId; secs: number }[];
  askedAt?: string | null;
  /** Who sent the form on its page (RN_CASE_TALK), the newest message nobody answered. */
  wrote?: { id: string; name: string; email: string; note: string | null };
  /** The last time the member opened it themselves: nothing of it is counted. */
  ownAt?: string;
  /** The address changed when the client's name was hidden: the buyer needs this one. */
  resend?: true;
  /** A link for a post or many people (RN_EVBANK): `to.name` is no person. */
  many?: true;
}

/** GET /api/case-share?caseId=. Without Pro: canUse false, the words and the upgrade link. */
export interface ShareList {
  canUse: boolean;
  plan?: string;
  upgrade?: string;
  links: LinkView[];
}

/** One Follow up now move on Home: a prospect opened the member's case study lately. */
export interface ShareMove {
  linkId: string;
  caseId: string;
  name: string;
  company: string | null;
  email: string | null;
  opens: number;
  secs: number;
  lastAt: string;
  newReaders: number;
  caseTitle: string;
  /** They tapped Talk to <member> (RN_PULSE_CASE). */
  asked?: true;
}

/** The public page's facts: the case as the prospect may read it, and who sent it. Nothing else. */
export interface CasePageCase {
  title: string;
  /** The client's name, or its description while hidden. */
  client: string;
  named: boolean;
  role: string;
  dates: string;
  problem: string;
  did: string;
  numbers: string;
  outcomes: { k: string; before: string; after: string; unit?: string }[];
  took: string;
  quote: { text: string; by: string } | null;
  workType: string[];
  /** Only with RN_PULSE_CASE: the numbers to show big, the results' words when none of them does, and the client's review behind the quote. */
  kit?: { big: { n: string; k: string; d?: string }[]; words: string; /** Built from wins (RN_PULSE_WINS): the detail under the title, and the wins that have no big number, one line each. */ lead?: string; wins?: { what: string; detail: string }[]; review: { by: string; first: string; on: string; again: boolean } | null };
}
export interface CasePage {
  status: "ok" | "off";
  case?: CasePageCase;
  from?: { name: string; title: string; first: string; initials: string; photo?: string };
  /** A link made with RN_CASES: the two-page case study, and where Talk to <first name> goes (their booking link, else an email to them). */
  paper?: PaperDoc;
  talk?: string;
  /** Merlin's own form in place of `talk` (RN_CASE_TALK): what the member typed for whom the link is for, their booking page, and the mark of when the page was made. */
  form?: { name: string; email: string; book: string; stamp: string };
}

/* ---------- small helpers (pure) ---------- */

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/** "under a minute", "4 min", "1 hr 5 min". */
export function secsWords(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  if (s < 60) return "under a minute";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/**
 * When, as a member says it: "today", "yesterday", "last Tuesday" (within a week), else "Dec 3".
 * `tzMin` is the reader's offset from UTC in minutes (the browser's -getTimezoneOffset()), 0 on the server.
 */
export function dayWords(iso: string, nowMs: number, tzMin = 0): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const shift = tzMin * 60_000;
  const day = (ms: number) => Math.floor((ms + shift) / 86_400_000);
  const d = day(nowMs) - day(t);
  const at = new Date(t + shift);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `last ${DAYS[at.getUTCDay()]}`;
  return `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;
}

/** A link's opens in one line: "Opened twice, 4 min total, last Tuesday", or "Not opened yet". */
export function opensLine(v: Pick<LinkView, "opens" | "secs" | "lastAt">, nowMs: number, tzMin = 0): string {
  if (!v.opens || !v.lastAt) return "Not opened yet";
  return `Opened ${times(v.opens)}, ${secsWords(v.secs)} total, last ${dayWords(v.lastAt, nowMs, tzMin).replace(/^last /, "")}`;
}

/** What a link's reader reached, in words: "Read to the problem". Null before any section past the top. */
export function reachedLine(reached: readonly string[]): string | null {
  const ix = Math.max(-1, ...reached.map((r) => SECTION_IDS.indexOf(r)));
  if (ix <= 0) return null;
  return ix >= SECTION_IDS.length - 1 ? "Read to the end" : `Read to ${SECTIONS[ix].label}`;
}

/** The forwarded line: "1 new reader: likely forwarded". Null with none. */
export function forwardLine(newReaders: number): string | null {
  if (newReaders <= 0) return null;
  return `${newReaders} new ${newReaders === 1 ? "reader" : "readers"}: likely forwarded`;
}

/** The Home move's headline: "Dana Park opened your case study twice." */
export function moveHead(m: Pick<ShareMove, "name" | "opens" | "asked">): string {
  if (m.asked) return `${m.name} wants to talk.`;
  return `${m.name} opened your case study${m.opens > 1 ? ` ${times(m.opens)}` : ""}.`;
}
/** The Home move's one line: "4 min on it, last opened today." */
export function moveLine(m: Pick<ShareMove, "secs" | "lastAt" | "newReaders">, nowMs: number, tzMin = 0): string {
  const when = dayWords(m.lastAt, nowMs, tzMin).replace(/^last /, "");
  return `${secsWords(m.secs).replace(/^under a minute$/, "Under a minute")} on it, last opened ${when}.${m.newReaders > 0 ? " Likely forwarded." : ""}`.replace(/^(\w)/, (x) => x.toUpperCase());
}

/* ---------- a link for each buyer, in words (RN_PULSE_CASE) ---------- */

export const firstOf = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
export const possessive = (name: string): string => `${name}${/\s.*s$/i.test(name) ? "'" : "'s"}`;
/** "today", "yesterday", "last Tuesday", "on Dec 3". */
const whenWords = (iso: string, nowMs: number, tzMin: number) => dayWords(iso, nowMs, tzMin).replace(/^(?=[A-Z])/, "on ");
/** The headline on a buyer's card: "Priya's link was opened again today". */
export function buyerHead(l: Pick<LinkView, "to" | "on" | "opens" | "returns" | "lastAt" | "askedAt" | "resend">, nowMs: number, tzMin = 0): string {
  const who = firstOf(l.to.name);
  if (!l.on) return `${possessive(who)} link is off`;
  if (l.resend) return `${who} needs the new link`;
  if (l.askedAt) return `${who} wants to talk`;
  if (!l.opens || !l.lastAt) return `${possessive(who)} link is not opened yet`;
  return `${possessive(who)} link was opened ${l.returns ? "again " : ""}${whenWords(l.lastAt, nowMs, tzMin)}`;
}
/** "1 minute", "under a minute". */
export function minuteWords(secs: number): string {
  if (secs < 60) return "under a minute";
  const m = Math.round(secs / 60);
  return `${m} ${m === 1 ? "minute" : "minutes"}`;
}
/** The line under it: "Larkfield Energy · 2 visits · 4 minutes · 1 new reader". */
export function buyerLine(l: Pick<LinkView, "to" | "opens" | "secs" | "newReaders">): string {
  return [l.to.company ?? "", ...(l.opens ? [`${l.opens} ${l.opens === 1 ? "visit" : "visits"}`, minuteWords(l.secs)] : []), l.newReaders ? `${l.newReaders} new ${l.newReaders === 1 ? "reader" : "readers"}` : ""].filter(Boolean).join(" · ");
}
/** A part's name as the member reads it beside its minutes. The top is the headline and the big numbers, so it is the results. */
export function partName(id: SectionId, me: string, reviewer: string | null): string {
  return id === "problem" ? "Before" : id === "did" ? `What ${me} did` : id === "quote" ? (reviewer ? `${possessive(reviewer)} review` : "The quote") : id === "end" ? "The end" : "Results";
}
/** Parts as bars: the ones read, longest first, at most four; the top and the results are one. */
export function partBars(parts: LinkView["parts"], me: string, reviewer: string | null): { name: string; secs: number; share: number }[] {
  const by = new Map<string, number>();
  for (const p of parts ?? []) if (p.id !== "end" && p.secs > 0) by.set(partName(p.id, me, reviewer), (by.get(partName(p.id, me, reviewer)) ?? 0) + p.secs);
  const top = Math.max(1, ...by.values());
  return [...by.entries()].map(([name, secs]) => ({ name, secs, share: Math.max(0.04, secs / top) })).sort((a, b) => b.secs - a.secs).slice(0, 4);
}
/** "2 min", "40 sec". */
export const shortTime = (secs: number): string => (secs < 60 ? `${Math.max(1, Math.round(secs))} sec` : `${Math.round(secs / 60)} min`);
/** Under a review: "Reviewed by Renee Oduya, COO, September 8, 2026". */
export function reviewedLine(r: { by: string; on: string }): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(r.on);
  const month = m ? ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(m[2]) - 1] : undefined;
  return `Reviewed by ${r.by.replace(/^The /, "the ") || "the client"}${m && month ? `, ${month} ${Number(m[3])}, ${m[1]}` : ""}`;
}
export const TOLD_BY = (first: string): readonly [string, string] => [`Results as told by ${first}`, `${first} can see when this page is opened`];

/** A prospect's company as typed: a website reads as its host ("www.acme.com/about" reads "acme.com"). */
export function companyWords(raw: unknown): string {
  const t = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  const m = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:[/?#].*)?$/i.exec(t);
  if (m && !/\s/.test(t)) return m[1].toLowerCase();
  return t;
}

/** Two letters for an avatar: "Jordan Avery" reads "JA". */
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** A Follow up now email the member sends from their own app: a mailto link with the address and a subject. */
export function followUpHref(m: Pick<ShareMove, "email" | "caseTitle">): string | null {
  if (!m.email) return null;
  return `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Following up on ${m.caseTitle}`.slice(0, 120))}`;
}

/* ---------- account closure ---------- */

/** Every link of a member, gone (account closure's purge). */
export function forgetMemberShares(all: CaseShareState | undefined, memberId: string): void {
  if (all) delete all[memberId];
}
