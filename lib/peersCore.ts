/**
 * Peers: fellow fractionals working together on Merlin. The rules and words that need no state, so
 * the server (lib/peers.ts), the app (app/post/Peers.tsx, PeerSheets.tsx) and the checks share them.
 * Pure, relative imports only.
 *
 *  - Refer it to a fractional (pass a lead in the code): a member hands a company (from their
 *    Crystal Ball, an open role, a record or a deal) to a peer, with a note. The company opens free
 *    for that peer alone (a gift, no credits and no daily cap), it lands in their Messages and on
 *    their Home, and they can take it into their pipeline. When they do, the passer earns
 *    PASS_CREDIT credits (within the daily earning cap, once per peer and company), and a win there
 *    later is counted for the passer too (outcomeStats: leads passed, taken, won).
 *  - Team up: two members pursue one company together (a CMO and a VP Sales co-pitching). A shared
 *    thread (a conversation of kind "team"), both pipeline entries there marked "Teamed with Ana",
 *    a shared note draft, and a Team block in the proposal builder. Either can leave.
 *  - Circles: small opt-in peer groups (CIRCLE_MIN to CIRCLE_MAX members) with complementary
 *    functions and overlapping kinds of client. A monthly thread with a prompt, and a shared view of
 *    the member's own Crystal Ball companies where someone in the circle has held a seat. Counts and
 *    names only where the viewer can see them: never a locked company's name, never anyone's Google
 *    or LinkedIn contacts.
 *
 * What is stored lives in State.peers (PeersState). Internal ids only; the app gets public ids.
 */

/* ---------- limits ---------- */

/** Leads a member can pass in any 24 hours. */
import { firstOrFormer } from "./formerName";
import { personLine } from "./day1";

export const PASS_DAILY = 10;
/** Credits the passer earns when the peer takes the lead (once per peer and company). */
export const PASS_CREDIT = 5;
/** A pass's note, a team's shared draft and a circle post, at most. */
export const NOTE_MAX = 600;
export const DRAFT_MAX = 2000;
export const POST_MAX = 2000;
/** Team-up invites a member can send in any 24 hours, and active teams at once. */
export const TEAM_DAILY = 5;
export const TEAMS_OPEN = 20;
/** A circle: small enough that everyone can know everyone. */
export const CIRCLE_MIN = 6;
export const CIRCLE_MAX = 8;
/** Circle posts a member can write in any 24 hours. */
export const CIRCLE_POSTS_DAILY = 10;
/** Most people a Peers section lists. */
export const SECTION_MAX = 24;

/* ---------- what is stored (State.peers) ---------- */

export type PassFrom = "crystal" | "role" | "record" | "deal" | "connector";
export const PASS_FROM: readonly PassFrom[] = ["crystal", "role", "record", "deal", "connector"];
export type PassStatus = "new" | "taken" | "declined";
/** Why a member turned a referral down ("Not for me"): one tap, never free text. The passer sees it, so their next referral fits better. */
export type DeclineWhy = "kind" | "size" | "busy" | "known" | "other";
export const DECLINE_WHYS: DeclineWhy[] = ["kind", "size", "busy", "known", "other"];
/** The reasons as the picker offers them, and as the passer reads them. */
export const DECLINE_WORDS: Record<DeclineWhy, string> = {
  kind: "Not my kind of company",
  size: "Wrong size for me",
  busy: "No room for a new client now",
  known: "I already work with them",
  other: "Something else",
};

export interface LeadPass {
  id: string;
  /** The member who passed it, and the peer it went to (member ids). */
  by: string;
  to: string;
  /** Internal company id. */
  companyId: string;
  /** An open role there it is about (internal seat id). */
  roleId?: string;
  from: PassFrom;
  note: string;
  at: string;
  status: PassStatus;
  answeredAt?: string;
  /** Declined: the reason the peer picked (DECLINE_WORDS). */
  why?: DeclineWhy;
  /** The company was locked for the peer, and the pass opened it for them (and its open roles' postings). */
  opened?: boolean;
  /** The peer's pipeline entry it became. */
  entryId?: string;
  /** The passer's credits for it were paid (or held at the cap). */
  paid?: boolean;
  /** The conversation between the two it was written into. */
  conversationId?: string;
}

export type TeamStatus = "invited" | "active" | "declined" | "ended";

export interface TeamUp {
  id: string;
  companyId: string;
  /** Who invited, and who was invited (member ids). */
  by: string;
  with: string;
  status: TeamStatus;
  at: string;
  answeredAt?: string;
  /** Who left, and when (status "ended"). */
  left?: { by: string; at: string };
  /** The shared thread (a conversation of kind "team"). */
  conversationId: string;
  /** The shared note draft both can edit: "We've done this together before…". */
  draft: { text: string; by: string; at: string } | null;
}

export interface CirclePost {
  id: string;
  by: string;
  at: string;
  /** YYYY-MM: the month's thread it is in. */
  month: string;
  text: string;
  removed?: boolean;
}

export interface Circle {
  id: string;
  name: string;
  at: string;
  /** Members in order of joining. A member who left is gone from the list. */
  members: { id: string; at: string }[];
  /** The kind of client it formed around (the first member's Ideal Fractional Profile). */
  industries: string[];
  employees: string[];
  posts: CirclePost[];
  /** When each member last read the thread. */
  readAt: Record<string, string>;
}

/** Why a member invites a fractional who isn't on Merlin yet: to team up on a company, or to refer it to them. */
export type InviteIntent = "team" | "refer";

/**
 * A fractional the member invited to Merlin from the Team up or Refer it sheet. Merlin sends nothing:
 * the member copies the note with their own link, or opens LinkedIn or Gmail themselves. Who it is: the
 * seat whose holder they invited (internal id), and the holder's name as a key (lib/table.ts normName)
 * to match a join through the member's invite code. When that person joins, `joined` is their member id,
 * and the team-up or referral is waiting for them (`teamId`, `passId`), the note its first message.
 */
export interface PeerInvite {
  id: string;
  by: string;
  companyId: string;
  intent: InviteIntent;
  roleId?: string;
  seat: string;
  nameKey: string;
  note: string;
  at: string;
  /** How the member sent it themselves, each way once: the copied invite, LinkedIn, Gmail. */
  via: InviteVia[];
  joined?: string;
  joinedAt?: string;
  teamId?: string;
  passId?: string;
  /** The inviter closed the joined alert. */
  seen?: string;
}
export type InviteVia = "copy" | "linkedin" | "gmail";

/* ---------- PMF F4: referring a lead to someone not on Merlin, and the offer ---------- */

/** Days a referred lead's private link stays open. */
export const LINK_DAYS = 14;
/** "Why them": one line. */
export const WHY_MAX = 140;
/** Not now on the offer twice, and it rests this long on every company page. */
export const OFFER_REST_DAYS = 30;

/**
 * A lead the member referred to someone not on Merlin (PMF F4). Merlin emails them once, on the
 * member's tap, through the capped sender (lib/grow.ts sendToAddress): a private page (/l/<key>) for
 * LINK_DAYS days, which the member can turn off. Their address is kept only to send that one email
 * and match their join; it is never shown to anyone. When they join, the lead waits at Target in their
 * pipeline and the two are connected (their pair thread, the reason its first message).
 */
export interface LeadLink {
  id: string;
  /** The page's secret (/l/<key>). */
  key: string;
  by: string;
  companyId: string;
  roleId?: string;
  /** Their name as the member typed it. */
  name: string;
  /** Lowercased. Never shown. */
  email: string;
  /** Why them, in the member's words. */
  why: string;
  /** The member's way in, only when they ticked it: someone they know there, or a fractional they know who worked there. */
  way?: "know" | "fellow";
  /** The sender could see the company when they sent it: it opens for the person who joins, as a lead passed in the app does, even if the sender's plan has changed since. */
  gift?: boolean;
  at: string;
  exp: string;
  /** The member turned it off. */
  off?: string;
  /** The email went out. */
  sent?: string;
  /** Accept was tapped on the page (a join through the member's code after it matches). */
  tapped?: string;
  joined?: string;
  joinedAt?: string;
  passId?: string;
}

export interface ReferOfferState {
  /** Companies (internal ids) the member said Not now to. */
  cos: string[];
  /** Not now taps, counted toward the rest. */
  n: number;
  /** Resting until (no offer on any company page). */
  until?: string;
}

export type ReferStatus = "sent" | "accepted" | "pipeline" | "expired" | "off" | "declined";
/** The member's own list, Leads you referred. Never "Opened" (owner, Dec 18, 2026). */
export const REFER_STATUS_WORDS: Record<ReferStatus, string> = {
  sent: "Sent",
  accepted: "Accepted",
  pipeline: "In their pipeline",
  expired: "Expired",
  off: "Turned off",
  declined: "Not for them",
};

/** A link's status, as its sender sees it. */
export function linkStatus(l: Pick<LeadLink, "off" | "joined" | "exp">, nowMs: number): ReferStatus {
  if (l.joined) return "accepted";
  if (l.off) return "off";
  return Date.parse(l.exp) <= nowMs ? "expired" : "sent";
}
/** A member's referral, as its sender sees it. */
export const passStatus = (status: PassStatus): ReferStatus => (status === "taken" ? "pipeline" : status === "declined" ? "declined" : "sent");

/** One row of Leads you referred: to a member or by email. Never an email address. */
export interface ReferredRec {
  id: string;
  kind: "member" | "link";
  /** Their first name. */
  first: string;
  /** The company, as the sender sees it: named when they can see it, else described. */
  company: string | null;
  name: string | null;
  label: string;
  status: ReferStatus;
  at: string;
  conversationId?: string;
}

/** The open link page's words, as the sender's reason reads there. */
export const acceptWords = (first: string) => `Accept ${firstOf(first)}'s invite`;
export const connectedWords = (first: string) => `You'll be connected with ${firstOf(first)} on Merlin.`;
/** A valid-looking email, lowercased, or null. */
export function cleanAddress(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase().slice(0, 120);
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) ? e : null;
}
/** A person's name as typed: one line, letters and the usual marks, 2 to 80 characters, or null. */
export function cleanPersonName(raw: unknown): string | null {
  const n = String(raw ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
  return n.length >= 2 ? n : null;
}
export const INVITE_VIA: readonly InviteVia[] = ["copy", "linkedin", "gmail"];

export interface PeersState {
  passes: LeadPass[];
  teams: TeamUp[];
  /** Fractionals invited to Merlin from the sheets (older states have none). */
  invites?: PeerInvite[];
  /** Leads referred to someone not on Merlin, by email (PMF F4). Older states have none. */
  links?: LeadLink[];
  /** The company page's Refer offer: companies the member said Not now to, and when it rests (PMF F4). */
  offers?: Record<string, ReferOfferState>;
  circles: Circle[];
  /** Member id -> members they muted: no leads, team-up invites or circle posts from them reach them. */
  mutes: Record<string, string[]>;
  /** Member id -> when they last looked at From your peers on Home. */
  seen: Record<string, string>;
}

export const emptyPeers = (): PeersState => ({ passes: [], teams: [], invites: [], circles: [], mutes: {}, seen: {} });

/* ---------- functions that work together ---------- */

/**
 * Functions whose fractionals tend to serve the same clients side by side, for "Peers who serve
 * your kind of clients". Read both ways. A function not listed pairs with every other function.
 */
const COMPLEMENTS: Record<string, string[]> = {
  Sales: ["Marketing", "RevOps", "Finance", "Customer Success", "Product Marketing", "Enablement", "Partnerships", "Growth"],
  Marketing: ["Sales", "RevOps", "Product Marketing", "Growth", "Finance", "Customer Success"],
  RevOps: ["Sales", "Marketing", "Customer Success", "Finance", "Enablement"],
  Finance: ["Sales", "Marketing", "Operations", "People", "RevOps", "Technology"],
  "Customer Success": ["Sales", "RevOps", "Marketing", "Product"],
  Operations: ["Finance", "People", "Technology", "Sales"],
  People: ["Finance", "Operations", "Executive"],
  Technology: ["Product", "Finance", "Operations"],
  Product: ["Technology", "Product Marketing", "Customer Success", "Marketing"],
  Growth: ["Sales", "Marketing", "Product", "RevOps"],
  "Product Marketing": ["Marketing", "Sales", "Product"],
};

/** Whether two functions are complementary: different, and known to serve clients together. */
export function complements(mine: string | null | undefined, theirs: string | null | undefined): boolean {
  if (!theirs || theirs === "Other") return false;
  if (!mine || mine === "Other") return true;
  if (mine === theirs) return false;
  const a = COMPLEMENTS[mine];
  const b = COMPLEMENTS[theirs];
  if (!a && !b) return true;
  return !!a?.includes(theirs) || !!b?.includes(mine);
}

/* ---------- the kind of client, as circles and suggestions compare it ---------- */

export interface ClientShape {
  industries: string[];
  employees: string[];
}

/** How much two kinds of client overlap: shared industries count most, then sizes. 0 is none. */
export function overlapOf(a: ClientShape | null | undefined, b: ClientShape | null | undefined): number {
  if (!a || !b) return 0;
  const ind = a.industries.filter((x) => b.industries.includes(x)).length;
  const emp = a.employees.filter((x) => b.employees.includes(x)).length;
  return ind * 2 + emp;
}

/** "SaaS, 51–200": a circle's name from the kind of client it formed around. */
export function circleName(shape: ClientShape): string {
  const ind = shape.industries.slice(0, 2).join(" and ");
  const emp = shape.employees.slice(0, 2).join(" and ");
  if (ind && emp) return `${ind}, ${emp} people`;
  return ind || (emp ? `Companies of ${emp} people` : "Fractionals together");
}

/**
 * How well a circle fits a member who wants to join: room left, their function not already there
 * (one of each reads best), and the kinds of client overlapping. Null when it can't take them.
 */
export function circleFit(c: { size: number; fns: string[]; shape: ClientShape }, me: { fn: string | null; shape: ClientShape | null }): number | null {
  if (c.size >= CIRCLE_MAX) return null;
  const same = me.fn ? c.fns.filter((f) => f === me.fn).length : 0;
  if (same >= 2) return null;
  const fresh = me.fn && !c.fns.includes(me.fn) ? 3 : 0;
  const pairs = me.fn ? c.fns.filter((f) => complements(me.fn, f)).length : 0;
  return fresh + pairs + overlapOf(c.shape, me.shape) * 2 + (c.size >= 2 ? 1 : 0) - same * 2;
}

/* ---------- the circle's monthly thread ---------- */

/** The month's prompt, the same for every circle that month. */
const PROMPTS = [
  "What are you seeing? Who's hiring? Who needs what?",
  "Which company should someone here be talking to this month, and why?",
  "What's one thing a client asked you for that's outside your function?",
  "Who in your world is about to raise, hire, or replace a leader?",
  "What's working for you in getting a first meeting right now?",
  "Which kind of client are you saying no to, and who should get them instead?",
];
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);
export function promptFor(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const n = Number.isFinite(y) && Number.isFinite(m) ? y * 12 + m : 0;
  return PROMPTS[n % PROMPTS.length];
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "November" from "2026-11". */
export const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1] ?? month;

/* ---------- text ---------- */

/** Text a member wrote, kept as typed (line breaks too), within `max` characters. */
export function cleanText(raw: unknown, max: number): string {
  return [
    ...String(raw ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/\n{4,}/g, "\n\n\n")
      .trim(),
  ]
    .slice(0, max)
    .join("")
    .trim();
}

const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
export const firstOf = (name: string) => firstOrFormer(flat(name), "A peer");

/**
 * "Ana referred Acme to you: open Sales role, posted $9k/mo". `company` is the name the peer can see
 * (the pass opens it for them); `role` the open role's function, `rate` its posted rate when the
 * posting gave one.
 */
export function leadLine(o: { from: string; company: string; role?: string | null; rate?: string | null }): string {
  const role = o.role ? `open ${o.role} role${o.rate ? `, posted ${o.rate}` : ""}` : "";
  return `${firstOf(o.from)} referred ${flat(o.company) || "a company"} to you${role ? `: ${role}` : ""}`;
}

/** A pass's message in the pair's conversation: the line, then the note. */
export function passMessage(o: { from: string; company: string; role?: string | null; rate?: string | null; note: string }): string {
  const line = leadLine(o).replace(/^\S+ referred (.*) to you(:|$)/, "Referring $1 to you$2");
  return o.note ? `${line}.\n\n${o.note}` : `${line}. I think you'd be great here.`;
}

/** The note a member starts from when they pass a lead (they change it before it goes). */
export function passNote(o: { peer: string; company: string; fn?: string | null }): string {
  const fit = o.fn ? `They need ${/^[aeiou]/i.test(o.fn) ? "an" : "a"} ${o.fn} leader, and I think you'd do great work there.` : "I think you'd do great work there.";
  return `Hi ${firstOf(o.peer)}, ${flat(o.company)} isn't my fit right now. ${fit} Happy to share what I know.`;
}

/** "Why them" in the Refer sheet, one line the member changes before it goes (PMF F4). */
/**
 * A fractional's row in the Refer and Team up sheets: their title (or "Fractional {fn}"), then the reason only when it
 * says something new. A reason that only restates the function ("A Marketing fractional" under "Fractional CMO") or the
 * title is dropped, by lib/day1.ts personLine's rule.
 */
export function pickLine(p: { title?: string | null; fn?: string | null; why?: string | null }): string {
  const title = (p.title ?? "").trim() || (p.fn ? `Fractional ${p.fn}` : "");
  const why = (p.why ?? "").trim();
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const f = p.fn ? norm(p.fn) : "";
  const w = norm(why).replace(/^an? /, "").replace(/ (fractional|leader)$/, "");
  if (title && f && w === f) return title;
  return personLine(title, why);
}

export function referWhy(o: { fn?: string | null }): string {
  return o.fn ? `You'd be great as their ${o.fn} leader.` : "You'd do great work here.";
}

/** The first message of a team's shared thread. `company` as the invitee may see it. */
export function teamMessage(o: { from: string; company: string; myFn?: string | null; theirFn?: string | null; note: string }): string {
  const pair = o.myFn && o.theirFn ? ` A ${o.myFn} and ${o.theirFn} pitch, together.` : "";
  return o.note ? o.note : `Want to team up on ${flat(o.company) || "a company"}?${pair}`;
}

/** The shared draft a team starts from (either can change it). */
export function teamDraft(o: { company: string; a: { first: string; fn: string | null }; b: { first: string; fn: string | null } }): string {
  const who = (x: { first: string; fn: string | null }) => (x.fn ? `${x.first} (${x.fn})` : x.first);
  return [
    `Hi there,`,
    ``,
    `We're two fractional leaders who work with companies like ${flat(o.company) || "yours"}: ${who(o.a)} and ${who(o.b)}. We've done this together before, and we'd like to show you how we'd take on the next quarter as one team.`,
    ``,
    `Would a 30-minute call next week work?`,
  ].join("\n");
}

/* ---------- thread state on a person ---------- */

export type ThreadState = "you" | "replied" | "them" | "unread";

/** "You wrote 2 days ago", "Replied", "Wrote to you yesterday", "New message". */
export function threadWords(state: ThreadState, at: string, nowMs: number): string {
  if (state === "replied") return "Replied";
  if (state === "unread") return "New message";
  const ago = agoWords(at, nowMs);
  return state === "you" ? `You wrote ${ago}` : `Wrote to you ${ago}`;
}

/** The latest conversation with someone, where it stands for the viewer: who wrote last and whether it is read. */
export function threadOfConv(
  c: { id: string; a: string; b: string; messages: { by: string; at: string; removed?: unknown }[]; readAt: { a?: string; b?: string } },
  meId: string,
  nowMs: number,
): { id: string; state: ThreadState; at: string; words: string } | undefined {
  const msgs = c.messages.filter((m) => !m.removed);
  const last = msgs[msgs.length - 1];
  if (!last) return undefined;
  const read = c.readAt[c.a === meId ? "a" : "b"] ?? "";
  let state: ThreadState;
  if (last.by === meId) state = "you";
  else if (last.at > read) state = "unread";
  else state = msgs.some((m) => m.by === meId && m.at < last.at) ? "replied" : "them";
  return { id: c.id, state, at: last.at, words: threadWords(state, last.at, nowMs) };
}

/**
 * A member on Merlin, as the viewer stands with them: one answer everywhere they show (Fractionals, Community, the
 * Invite a fractional search, Home's invite search, the invite dialog's "On Merlin" list).
 *   connected  linked both ways (lib/paths/links.ts linksOf): "Connected", and Message, never Connect.
 *   talking    a conversation already (theirs or the viewer's, waiting on a reply or not): where it stands, and Message.
 *   new        neither: Connect.
 */
export type Standing = "connected" | "talking" | "new";
export function standingOf(r: { connected?: boolean | null; thread?: object | null }): Standing {
  return r.connected ? "connected" : r.thread ? "talking" : "new";
}
/** The line under their name: "Connected", the thread ("You wrote 2 days ago"), else the caller's own words ("On Merlin"). */
export function standingWords(r: { connected?: boolean | null; thread?: { words: string } | null }, none = "On Merlin"): string {
  const st = standingOf(r);
  return st === "connected" ? "Connected" : st === "talking" ? r.thread!.words : none;
}

/** "just now", "3 hours ago", "yesterday", "2 days ago", "Nov 3". */
export function agoWords(at: string, nowMs: number): string {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return "a while ago";
  const mins = Math.max(0, Math.round((nowMs - t) / 60_000));
  if (mins < 60) return mins <= 1 ? "just now" : `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  const d = new Date(t);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/* ---------- what the app gets ---------- */

/** Where the member knows someone from, for "Fractionals you already know". Their own sources only. */
export type KnownFrom = "linkedin" | "google" | "messages";
export const KNOWN_WORDS: Record<KnownFrom, string> = { linkedin: "Your LinkedIn", google: "Your Google contacts", messages: "You've talked on Merlin" };

/** One seat a peer holds now, as the viewer may see it: the company named only when the viewer can see its name. */
export interface PeerSeat {
  /** The company's public id, or null while it is locked to the viewer: then only `kind` describes it. */
  co: string | null;
  name: string | null;
  /** The company's free facts when it is locked: "SaaS, 51–200". */
  kind: string | null;
  role: string | null;
}

export interface PeerRec {
  /** A member's public id, or a fractional record's id for someone not on Merlin yet. */
  id: string;
  memberId?: string;
  /** A member's picture, the same one everywhere they show. */
  pic?: import("./avatar").Pic;
  name: string;
  first: string;
  initials: string;
  title: string;
  fn: string | null;
  level: string | null;
  onMerlin: boolean;
  /** What they're working on: their current seats on Merlin. */
  working: PeerSeat[];
  /** Companies both know: their seats at companies the viewer knows by name. */
  both: string[];
  /** Fractionals you already know: where from (the viewer's own sources), and the line. Only in that section. */
  known?: { from: KnownFrom[]; why: string };
  /** The latest conversation with them, and where it stands. */
  thread?: { id: string; state: ThreadState; at: string; words: string };
  /** The viewer muted them. */
  muted?: boolean;
  /** Leads passed between the two (counts). */
  passed?: { toThem: number; fromThem: number };
  /** Teams with them (ids). */
  teams?: string[];
  /** Not on Merlin yet: Connect, as the directory has it (lib/connectCore.ts). */
  invite?: { path: string; seat?: string; at?: string; n?: number; connected?: true };
  /** A member on Merlin the viewer is connected with: "Connected". */
  connected?: true;
  /** Why they're suggested: "Serves 2 companies in your Crystal Ball", "Works with SaaS, 51–200". */
  why?: string;
}

export interface LeadRec {
  id: string;
  side: "to-you" | "from-you";
  /** The other member: first name, name, public id. */
  who: { id: string; name: string; first: string };
  company: string;
  /** The company as this viewer sees it (the pass opened it for the peer). Null while locked for them. */
  name: string | null;
  kind: string | null;
  role: string | null;
  rate: string | null;
  line: string;
  note: string;
  from: PassFrom;
  at: string;
  status: PassStatus;
  answeredAt?: string;
  /** Declined: the reason the peer picked, in words (DECLINE_WORDS). */
  why?: string;
  /** The peer's pipeline entry reached Won there. */
  won?: boolean;
  /** To the viewer only (side to-you, taken): where it stands in their own pipeline, "Target" until their note goes out. */
  stage?: string;
  conversationId?: string;
  /** The passer's credits for it. */
  credited?: number;
  /** The recipient hasn't seen it on Home yet. */
  fresh?: boolean;
  /** This referral opened the company for the peer (LeadPass.opened). Absent when it was locked to the sender too, or the peer could see it already. */
  opened?: true;
}

export interface TeamRec {
  id: string;
  company: string;
  name: string | null;
  kind: string | null;
  status: TeamStatus;
  /** The viewer invited the other member. */
  invited: boolean;
  with: { id: string; name: string; first: string; title: string; fn: string | null };
  me: { fn: string | null };
  at: string;
  conversationId: string;
  draft: { text: string; by: "you" | "them"; at: string } | null;
  /** Where each side's pipeline entry there stands (the stage's words), when there is one. */
  stages: { you: string | null; them: string | null };
  left?: "you" | "them";
  fresh?: boolean;
}

export interface CircleMemberRec {
  id: string;
  name: string;
  first: string;
  initials: string;
  title: string;
  fn: string | null;
  you?: boolean;
}

export interface CirclePostRec {
  id: string;
  mine: boolean;
  who: { name: string; first: string; initials: string };
  at: string;
  text: string;
  removed?: boolean;
}

/** One of the viewer's own Crystal Ball companies where someone in the circle held a seat. */
export interface CircleWayIn {
  /** The company's public id, or null while it is locked to the viewer: then only `kind` describes it. */
  company: string | null;
  /** Named only when the viewer can see the company's name. */
  name: string | null;
  kind: string | null;
  /** Circle members who hold or held a seat there (first names), and how many. */
  who: string[];
  now: boolean;
}

export interface CircleRec {
  id: string;
  name: string;
  members: CircleMemberRec[];
  size: number;
  forming: boolean;
  month: string;
  prompt: string;
  posts: CirclePostRec[];
  unread: number;
  /** The viewer's Crystal Ball companies where a circle member held a seat. */
  ways: CircleWayIn[];
}

/** "Join a circle": the one Merlin proposes, or a new one started by the viewer. */
export interface CircleOffer {
  id: string | null;
  name: string;
  /** Who is in it now: function and first name only. */
  members: { first: string; fn: string | null }[];
  size: number;
  why: string;
}

export interface PeersView {
  fn: string | null;
  know: PeerRec[];
  serve: PeerRec[];
  /** Leads passed to the viewer, and the ones they passed. */
  inbox: LeadRec[];
  sent: LeadRec[];
  teams: TeamRec[];
  circle: CircleRec | null;
  offer: CircleOffer | null;
  passesLeft: number;
  /** Leads you referred (PMF F4): to members and by email, newest first. */
  referred?: ReferredRec[];
  /** The company page's Refer offer (PMF F4): companies the member said Not now to (public ids), and resting until. */
  referOffer?: { cos: string[]; until: string | null };
  /** Fractionals the directory lists (app/post/fractionalsModel.ts directoryCount, the page's own count), for "See all N fractionals". */
  everyone: number;
  /** The viewer's own sources: whether they connected Google or imported LinkedIn (so the empty state can say what to do). */
  sources: { linkedin: boolean; google: boolean };
  /** Members the viewer muted. */
  muted: { id: string; name: string }[];
  /**
   * Members (public ids) this view shows only because the two already work together (a lead, a team, a
   * conversation), though they keep out of the directory or hide their name: the Fractionals page
   * never lists them as a row (fractionalsModel.ts withPeers).
   */
  unlisted?: string[];
  /** Fractionals on Merlin the member is connected with, newest first: the Connected view of Fractionals. */
  connected?: ConnectedRec[];
  /** Members who asked to connect and wait for this member's answer, newest first. */
  asks?: ConnectedPerson[];
  /** Members this one asked who haven't said yes, newest first. A "Not now" is among them and nothing here tells it apart (lib/growCore.ts asksBy). */
  asked?: ConnectedPerson[];
}

/**
 * How a member came to be connected with someone (lib/paths/links.ts linksOf), said the way round it happened: a
 * referral and a team-up are read from the referral or the team itself, an invite from who sent it.
 */
export type ConnectedWhy = "they-referred" | "you-referred" | "they-asked-team" | "you-asked-team" | "your-invite" | "their-invite" | "contacts" | "merlin";
export function connectedLine(why: ConnectedWhy, first: string): string {
  switch (why) {
    case "they-referred":
      return `${first} referred you a company`;
    case "you-referred":
      return `You referred ${first} a company`;
    case "they-asked-team":
      return `${first} asked you to team up`;
    case "you-asked-team":
      return `You asked ${first} to team up`;
    case "your-invite":
      return "Joined from your invite";
    case "their-invite":
      return "You joined from their invite";
    case "contacts":
      return "In each other's contacts";
    default:
      return "Connected on Merlin";
  }
}
/** Someone on Merlin in the Connected view: named as other members see them. Never their contacts, email or phone. */
export interface ConnectedPerson {
  /** Their public member id. */
  id: string;
  name: string;
  first: string;
  title: string;
  fn: string | null;
  pic?: import("./avatar").Pic;
}
export interface ConnectedRec extends ConnectedPerson {
  why: ConnectedWhy;
  conversationId?: string;
}

/** GET ?peers=home: From your peers on Home. */
export interface PeersHome {
  /** Fractionals the member invited who joined: the alert, until they close it. */
  joins?: JoinRec[];
  leads: LeadRec[];
  teams: TeamRec[];
  circle: { id: string; name: string; unread: number; latest: { first: string; text: string } | null; prompt: string } | null;
}

/* ---------- search in the sheets ---------- */

/** Most people one search shows. More than this: "Type more of the name to narrow it". */
export const FIND_MAX = 20;
/** Characters a search needs before it runs. */
export const FIND_MIN = 2;
/** New invites a member can record in any 24 hours (one person, one company, one invite). */
export const INVITE_DAILY = 20;
export const FIND_PLACEHOLDER = "Search fractionals by name or function";
export const MORE_WORDS = "Type more of the name to narrow it.";

/** Names compare without case, accents, punctuation or extra spaces (the same rule as lib/table.ts normName). */
const foldName = (n: string) => String(n ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();

/**
 * Does a typed search narrow to this person? Every word typed must start a DIFFERENT word of the name, in any order
 * ("eric c" finds Eric Chen, "chen er" does too, "eric c" never finds Eric Ahn). An address's start before the @ counts
 * as one more word of the name (only where the caller may match addresses at all). Score: 6 the whole name, 5 the name's
 * start, 4 the words in the name's own order, 3 the words in any order, 0 no match. A single word also matches inside a
 * name (2), as the search always did.
 */
export function nameTokensScore(name: string, q: string, emailLocal?: string | null): number {
  const n = foldName(name);
  const t = foldName(q);
  if (!n || !t) return 0;
  if (n === t) return 6;
  if (n.startsWith(t)) return 5;
  const words = n.split(" ");
  const want = t.split(" ");
  if (want.length === 1) {
    if (` ${n}`.includes(` ${t}`)) return 4;
    const e = foldName(emailLocal ?? "").replace(/\s/g, "");
    if (e && e.startsWith(t)) return 3;
    return n.includes(t) ? 2 : 0;
  }
  // Each typed word takes a different name word it starts (an address's start is one more).
  const pool = [...words, ...(emailLocal ? [foldName(emailLocal).replace(/\s/g, "")] : [])].filter(Boolean);
  const used = new Set<number>();
  const order: number[] = [];
  for (const w of want) {
    const k = pool.findIndex((p, i) => !used.has(i) && p.startsWith(w));
    if (k < 0) return 0;
    used.add(k);
    order.push(k);
  }
  return order.every((k, i) => i === 0 || k > order[i - 1]) ? 4 : 3;
}
export const nameTokensOk = (name: string, q: string, emailLocal?: string | null) => nameTokensScore(name, q, emailLocal) > 0;

/**
 * One person a search in the Team up or Refer it sheet found: a member (Ask them to team up, Refer it)
 * or a fractional who held seats Merlin knows of and isn't on Merlin yet (Invite). Never an email.
 * `id`: a member's public id, or "r:" and the fractional's record id.
 */
export interface PeerFind {
  id: string;
  name: string;
  first: string;
  initials: string;
  title: string;
  fn: string | null;
  why: string;
  best: boolean;
  onMerlin: boolean;
  passed?: boolean;
  teamed?: boolean;
  /** The member invited them for this company already. */
  invited?: boolean;
  /** Not on Merlin: Connect, as their card has it (lib/connectCore.ts). */
  connect?: { path: string; seat?: string; at?: string; n?: number; connected?: true };
  /** On Merlin: connected with the viewer (lib/paths/links.ts), as the Fractionals directory says it (standingOf). */
  connected?: true;
  /** On Merlin: the viewer asked to connect, and no yes yet. */
  asked?: true;
  /** On Merlin: the latest conversation with them, and where it stands. */
  thread?: { id: string; words: string };
  /** On Merlin: what Merlin knows of how the viewer knows them, as a first-person sentence ("We've traded emails before."), or none. */
  tie?: string;
}

export interface PeerFindResult {
  q: string;
  results: PeerFind[];
  /** More people match than FIND_MAX. */
  more: boolean;
}

/**
 * What the invite step needs, for one person: the member's own invite link for them (a path: the seat's
 * claim link with the member's invite code), their LinkedIn profile when the member can see it, and
 * their address only when the member has it (their own contact, or an email they unlocked): it goes
 * into the Gmail link and is never shown.
 */
export interface InviteTo {
  id: string;
  name: string;
  first: string;
  company: string | null;
  link: string;
  profile: string | null;
  to: string | null;
  intent: InviteIntent;
  /** The note to start from (inviteNote): the member changes it before it goes. */
  note: string;
}

/** "Hi Lena, I'd like to pursue Acme Robotics together…": the invite note the member starts from (they change it before it goes). */
export function inviteNote(o: { first: string; company: string; intent: InviteIntent; theirFn?: string | null; myFn?: string | null; needs?: string | null }): string {
  const hi = `Hi ${firstOf(o.first)},`;
  const co = flat(o.company) || "a company I'm looking at";
  if (o.intent === "refer") {
    const need = o.needs ? ` They need ${/^[aeiou]/i.test(o.needs) ? "an" : "a"} ${o.needs} leader, and I thought of you.` : " I thought of you for it.";
    return `${hi} I'd like to refer ${co} to you.${need} I use Merlin to pass companies to other fractionals. Join with my link and the referral is waiting for you there.`;
  }
  const pair = o.myFn && o.theirFn && o.myFn !== o.theirFn ? ` You'd lead ${o.theirFn} and I'd lead ${o.myFn}.` : "";
  return `${hi} I'd like to pursue ${co} together.${pair} I use Merlin to work on companies with other fractionals. Join with my link and we can team up there.`;
}

/** One fractional from Home's invite search, ready to invite (lib/peers.ts joinInviteTo). `to` goes into the Gmail link only. */
export interface JoinInvite {
  id: string;
  name: string;
  first: string;
  /** The company of the seat their link claims, as the member sees it, or null. */
  company: string | null;
  link: string;
  profile: string | null;
  to: string | null;
  note: string;
}

/**
 * Home's invite to one fractional, written as a favor (lib/growCore.ts favorWords): the member
 * wants to be able to send them work. Their seat is on Merlin already, and the reward for both
 * (REFERRAL_BONUS credits) is said plainly.
 */
export function joinNote(first: string, company: string | null, bonus = 10): string {
  const seat = flat(company ?? "") ? ` Your seat at ${flat(company ?? "")} is on it already.` : "";
  return `Hi ${firstOf(first)}, I'd like to be able to send you work when one of my clients needs you, so I added you as a referral partner on Merlin.${seat} Join with my link and finish set-up, and we both get ${bonus} credits.`;
}

/** The invite as it is copied: the note, then the link on its own line. */
export const inviteText = (note: string, link: string) => `${note.trim()}\n\n${link}`;

/** "Sam joined Merlin. Team up on Acme Robotics." The inviter's alert. */
export function joinedWords(o: { name: string; company: string; intent: InviteIntent }): string {
  const who = flat(o.name) || "A fractional";
  const co = flat(o.company) || "the company";
  return o.intent === "team" ? `${who} joined Merlin. Team up on ${co}.` : `${who} joined Merlin. Your referral of ${co} is waiting for them.`;
}

/** An invitee who joined, as the inviter's Home shows it. */
export interface JoinRec {
  id: string;
  intent: InviteIntent;
  who: { id: string; name: string; first: string };
  /** Null while the company is locked to the member: the words describe it, nothing links to it. */
  company: string | null;
  name: string | null;
  kind: string | null;
  line: string;
  note: string;
  at: string;
  /** The team-up or referral waiting for them, to open. */
  teamId?: string;
  passId?: string;
}

/** A peer suggested in the Refer it to a fractional or Team up sheet. */
export interface PeerPick {
  id: string;
  name: string;
  first: string;
  initials: string;
  title: string;
  fn: string | null;
  why: string;
  /** Best fit for the function the company needs. */
  best: boolean;
  /** Already passed this company to them. */
  passed?: boolean;
  /** Already on a team with them here. */
  teamed?: boolean;
  /** In one of the member's pods (PMF F4: pod mates come first). */
  pod?: boolean;
}

export interface PeerPicks {
  company: string;
  name: string | null;
  /** The function the company needs, as Merlin reads it (an open role, else the member's own). */
  needs: string | null;
  role: { id: string; fn: string | null; title: string | null; rate: string | null } | null;
  roles: { id: string; fn: string | null; title: string | null }[];
  picks: PeerPick[];
  passesLeft: number;
  /** The company is locked to the member (Free): the sheet describes it, never names it. */
  locked?: boolean;
  /** How the sheet names it: its name, or "This company" while locked. */
  label?: string;
  /** The member's own way in there, in one line, when Merlin has one (shared only if they tick it). */
  way?: string | null;
}

/* ---------- test accounts ---------- */

/** Domains no real member signs up with: reserved for tests and documentation, or throwaway inboxes. */
const TEST_TLDS = /\.(invalid|test|example|localhost|local)$/i;
const THROWAWAY = new Set(["mailinator.com", "yopmail.com", "guerrillamail.com", "sharklasers.com", "10minutemail.com", "tempmail.com", "test.com", "testing.com"]);
const EXAMPLE = new Set(["example.com", "example.org", "example.net"]);

/**
 * An account that is for trying Merlin out, not a fractional, read from what it signed up with (an
 * admin's test member is marked already, lib/testMembers.ts):
 *  - a name that is "Test" or starts with it ("Test", "Test T.", "Test Member 3", "test account"), or
 *    has "Test" or "Tester" as a word of its own;
 *  - an email at a domain kept for tests (.invalid, .test, .example, .localhost), a throwaway inbox,
 *    or a local part that says test ("test@", "ana+test@", "qa.test1@").
 * example.com, .org and .net count unless the seed is made up (every seed member is at example.com,
 * as the checks' seeds are): `madeUpSeed`.
 */
export function looksLikeTestAccount(m: { name?: string | null; email?: string | null }, madeUpSeed = false): boolean {
  const name = String(m.name ?? "").normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const words = name.split(" ").filter(Boolean);
  if (words[0] === "test" || words.includes("test") || words.includes("tester")) return true;
  const email = String(m.email ?? "").trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (TEST_TLDS.test(domain) || THROWAWAY.has(domain)) return true;
  if (!madeUpSeed && EXAMPLE.has(domain)) return true;
  return /(^|[+._-])test\d*($|[+._-])/.test(local);
}
