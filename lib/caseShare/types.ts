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
/** A link's handle. */
export const LINK_ID_RE = /^sl_[A-Za-z0-9_-]{12}$/;

/* ---------- the words ---------- */

export const SHARE_NAME = "Share";
export const PRO_SHARE = "Sharing a case study is on Pro.";
export const PRO_SHARE_LINE = "Send each prospect their own link and see when they read it.";
export const NOT_YOURS_LINK = "That link isn't one of yours.";
export const ONLY_READY_SHARE = "Finish this case study first. Then you can share it.";
export const NEEDS_NAME = "Add who it's for.";
export const BAD_EMAIL = "That email doesn't look right. Check it, or leave it blank.";
export const TOO_MANY_LINKS = `This case study has ${CASE_SHARE_KEEP.perCase} links, which is the most. Turn one off and remove it first.`;
export const TOO_MANY_TODAY = `That's ${CASE_SHARE_KEEP.daily} new links today, the most for one day. Make more tomorrow.`;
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
}
export interface CasePage {
  status: "ok" | "off";
  case?: CasePageCase;
  from?: { name: string; title: string; first: string; initials: string };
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
export function moveHead(m: Pick<ShareMove, "name" | "opens">): string {
  return `${m.name} opened your case study${m.opens > 1 ? ` ${times(m.opens)}` : ""}.`;
}
/** The Home move's one line: "4 min on it, last opened today." */
export function moveLine(m: Pick<ShareMove, "secs" | "lastAt" | "newReaders">, nowMs: number, tzMin = 0): string {
  const when = dayWords(m.lastAt, nowMs, tzMin).replace(/^last /, "");
  return `${secsWords(m.secs).replace(/^under a minute$/, "Under a minute")} on it, last opened ${when}.${m.newReaders > 0 ? " Likely forwarded." : ""}`.replace(/^(\w)/, (x) => x.toUpperCase());
}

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
  return `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Following up: ${m.caseTitle}`.slice(0, 120))}`;
}

/* ---------- account closure ---------- */

/** Every link of a member, gone (account closure's purge). */
export function forgetMemberShares(all: CaseShareState | undefined, memberId: string): void {
  if (all) delete all[memberId];
}
