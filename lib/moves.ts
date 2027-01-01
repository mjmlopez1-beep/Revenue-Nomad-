/**
 * Your three moves today (Home): for each of up to three companies from the member's Crystal Ball,
 * the company, the best way in, and one thing to do about it. The note Merlin drafts for a move is
 * lib/moveNote.ts.
 *
 * Everything here is worked out from what the member can already see, and nothing else:
 *   - the Crystal Ball row (lib/radar RadarRow: its lines and band never name a company, and carry
 *     the name only where the member's plan shows it there),
 *   - the company's record exactly as their table builds it (CompanyRec: a locked cell is "locked"
 *     here too, so a locked name, seat holder, posting or rate can't reach a move or a note),
 *   - the person they know there from their own network (lib/google NetPersonView), when they have one.
 * The server picks the three (lib/movesView.ts) and sends each as a MoveWire; the page builds what
 * it shows from the wire and the record it has (buildMove), so opening a company or a seat holder
 * changes the move at once. The connector's todays_moves reads the same functions.
 *
 * The way in, best first: (a) someone the member knows there (their own network, or their own
 * contact who holds a seat there), (b) the buyer on file: a decision maker, or the exec who hired
 * or managed the fractional (a seat's "Hiring for the seat" and "Reported to"), (c) the fractional
 * who held a seat, (d) an open role in the member's function, (e) nothing on file yet. With nobody
 * who decides on file, a move also carries where to look for them (findBuyer: a LinkedIn people
 * search and the company's own site, links out, nothing read from them).
 *
 * Pure: no I/O and relative imports only (lib/table.ts's side and the app both load it).
 */
import { companyHiringNow } from "./openNow";
import { byWork, roleWork, type RoleWork } from "./roleWork";
import { CONTACT_PRICE, CONTACT_SAY } from "./priceWords";
import { seatTitle, shortSeatRole } from "./seatTitle";
import { wayInKind } from "./wayIn";
import { peerAct } from "./paths/ties";
import { seatGoing, seatPeer, seatRanksNow, seatUndated } from "./seatNow";
import { roleAgoWords } from "./roleDates";
import type { CompanyRec, EngagementRec, Icp, PersonRec } from "./tableTypes";
import { FREE_LIST_MAX, type RadarBand, type RadarRow } from "./radar/types";
import { calledDecider, decidesFor, sizeOnFile } from "./decidesTitle";
import { type NetSource, type Warmth } from "./google/types";
import { firstOf } from "./partners";
import { shortName } from "./fractionalsCore";
import { sourceLine, type WarmTie } from "./warmNote";
import type { PathSource } from "./paths/types";
import { companyStory, peerTieOf, titleFit, type MemberProof, type PeerTie, type StoryCompany } from "./outreachStory";
import { companyHiring, isRecruiterTitle } from "./oppKind";
import { isLeadOpening, openRoleSeat } from "./roleLevel";
import { askLine, linkless } from "./noLink";

/* ---------- what the server sends ---------- */

/** Someone the member knows at the company, from their own network. Theirs alone. */
export interface KnowPerson {
  name: string;
  title: string | null;
  /** Their address, from the member's own contacts or calendar. Null when the network has none. */
  email: string | null;
  warmth: Warmth;
  /** YYYY-MM-DD of the last touch, or null. */
  last: string | null;
  meetings: number;
  emails: number;
  /** They decide for the member's function there (lib/decidesTitle.ts calledDecider). */
  dm: boolean;
  /**
   * They came from the member's Google account (Calendar, Contacts or Gmail are among their
   * sources), not only from what the member's own Claude saved. Merlin shows them to the member in
   * the app, and never passes them on through the connector (lib/mcp/tools.ts todaysMoves), as
   * my_network never lists people.
   */
  google: boolean;
  /**
   * They hold (or held) a seat here: a person in the member's own contacts whose name (first and
   * last, with a fractional title or a title in the seat's function) or email (a member's) matches
   * a seat holder the member can see by name (lib/google seatMatches). The seat's public id.
   */
  seat?: { id: string; fn: string | null; now: boolean; /** No dates on file (lib/seatNow.ts): said as past, and still a peer, never asked for an introduction. */ undated?: true };
  /** How well the member knows a seat holder, for a peer's note (lib/outreachStory.ts peerTieOf), when the page worked it out. */
  tie?: PeerTie;
  /**
   * The member hasn't met them (a LinkedIn connection or a contacts file, with no meeting, email or
   * message on file): the note is a first touch, never "It's been a little while" (lib/moveNote firstTouch).
   */
  notMet?: boolean;
  /** Their address is one the member unlocked on Merlin, not one from their own contacts. */
  unlocked?: boolean;
  /** The dated tie on file (lib/warmNote.ts), when the page has it: the note is warm from facts only. */
  warm?: WarmTie;
  /** The member's own sources they came from, for the exact source line and why there is no email (lib/warmNote.ts). */
  src?: PathSource[];
  gsrc?: NetSource[];
  /** Their LinkedIn profile from the member's own connections file, for "Open <first>'s LinkedIn". */
  profile?: string | null;
  /** Their person record on Merlin (public id), when one matches: its email may be found or seen there. */
  record?: string | null;
}

/** One move as the server sends it: the company, its Crystal Ball row, and who the member knows there. */
export interface MoveWire {
  /** The company's public id, as the member's table has it. */
  id: string;
  row: RadarRow;
  know?: KnowPerson;
  /** A warm path in: someone the member knows there or who can introduce them, from any of their own sources. */
  warm?: true;
}

/** GET ?today=1's `moves`, and the answer to the "move" action. */
export interface MovesWire {
  list: MoveWire[];
  /** Moves the member marked done this calendar month (UTC). */
  month: number;
  /** The Google connector: off for everyone, on and not connected by this member, or connected. */
  google: "off" | "connect" | "on";
  /** Connected: how many warm paths Your network lists (companies they know that are likely to hire them), for Home's link to them. */
  warm?: number;
  /**
   * Free while today's free move is left: the company (public id) that opens free today, Today's first move (MoveLog.free).
   * Left out on every other plan, and once it is used.
   */
  free?: string;
  /** Pro and the trial: moves after the first three, from signals that arrived during the day (RadarRow.live). */
  live?: number;
  /**
   * Free gets one move (owner, Dec 16, 2026): `list` holds only today's free move, and this says how many more moves Pro
   * would open today, for the one upsell line (MORE_MOVES_LINE). Left out on every other plan, and when there are none.
   */
  more?: number;
}

/** How many moves Home shows, and how many of the day's companies are looked at to pick them. */
export const MOVES_MAX = 3;
/** Pro and the trial: at most this many more moves a day, from signals that arrived after the morning (RadarRow.live). */
export const MOVES_LIVE_MAX = 3;
export const MOVE_CANDIDATES = 24;
/** Snooze hides a company for this long; Done for this long (then Crystal Ball may bring it back). */
export const SNOOZE_DAYS = 7;
export const DONE_DAYS = 30;

/** What a member did with their moves (State.moves[memberId]). Company ids are internal. */
export interface MoveLog {
  /** Company -> when the move there was marked done (ISO). */
  done: Record<string, string>;
  /** Company -> hidden until (ISO). */
  snoozed: Record<string, string>;
  /** "2026-11" -> moves done that month. */
  months: Record<string, number>;
  /**
   * Free: the company that opens free today, Today's first move as it was first picked that UTC day (its public id).
   * It leads the day's moves until it is opened, done or snoozed; a move done or snoozed before it opened hands the
   * free open to the next first move (lib/movesView.ts). lib/table.ts opens nothing else free from Crystal Ball on Free.
   */
  free?: { day: string; id: string };
  /**
   * The companies that filled their Home up after the news (lib/todayLadder.ts), on their own day `day`: `ids` in order, the
   * ones put away since among them. `seen`: shown on earlier days, the latest last. They come back once the rest were shown.
   * `like`: one was picked for being like the member's clients.
   */
  fill?: { day: string; ids: string[]; seen: string[]; like?: true };
}

/* ---------- the member, as much of them as a move needs ---------- */

export interface MoveMe {
  name: string;
  title?: string | null;
  function: string | null;
  before?: string[];
  icp?: Icp | null;
  crystal?: "all" | "one" | "used";
  /** Free: today's free move (Me.freeMove, public id), the only locked company that opens free today. */
  freeMove?: string | null;
  /** Their proof for a note (Me.proof): their seats and Evidence Bank results, private to them (lib/outreachStory.ts). */
  proof?: MemberProof | null;
}

/* ---------- Free's words for a locked move ---------- */

/** Free: Today's first move, still locked, opens free with all but rates, emails and phones. */
export const FREE_MOVE_LINE = "Your free move today opens with all but rates, emails and phones.";
/** Free: a move after the first, locked: described, never named, and unlocked as any company is. */
export const LOCKED_MOVE_LINE = "Unlock it to see its name and who to reach.";
/** Free gets one move: the one upsell line under it (lib/radar/types.ts, so the morning email reads the same words). */
export { MORE_MOVES_LINE } from "./radar/types";

/* ---------- a move, as it is shown ---------- */

export type Way =
  | { kind: "know"; person: KnowPerson }
  | {
      kind: "holder";
      seatId: string;
      fn: string | null;
      /** The role the member can see, else null. */
      role: string | null;
      /** Named only when the member can see who held it. */
      name: string | null;
      /** A member on Merlin now (Message), or not yet with a claim link (Invite to connect). */
      member: boolean;
      invite: { path: string; at?: string; n?: number; connected?: true } | null;
      /** Their address, only when a person on file there has their name and the member unlocked the email. */
      email: string | null;
      /** The seat is theirs now: a fellow fractional at work with their own client, never asked for an introduction. */
      now?: boolean;
      /** Their seat has no dates on file (lib/seatNow.ts): said as past, and they are still a peer, never asked for an introduction. */
      undated?: true;
      /** How well the member knows them (lib/outreachStory.ts peerTieOf). Left out: never met. */
      tie?: PeerTie;
      /** `email` is from the member's own contacts, not unlocked on Merlin. */
      own?: true;
      /** Someone who decides is on file too (lib/wayIn.ts: after a fractional who works there now). */
      buyerOnFile?: true;
    }
  | {
      kind: "buyer";
      /** The person's public id, for its unlocks ("contact" name, email). */
      personId: string;
      /** The seat they are on, or null for a decision maker at the company. */
      seatId: string | null;
      /** "Hiring for the seat", "Reported to", "Decision maker", or null (a person at the company with none). Free. */
      rel: string | null;
      /** Their seat's function and role, where the member can see them. */
      fn: string | null;
      seatRole: string | null;
      /** Name and title: one purchase. Null while it is locked. */
      name: string | null;
      title: string | null;
      /** Their email: the address once the member unlocked it, "locked" (CONTACT_PRICE, after the name), or null (none on file). */
      email: string | "locked" | null;
      /** What a note to them may say about the company: free facts only. */
      ctx: BuyerCtx;
    }
  | {
      kind: "role";
      seatId: string;
      /** The role's title when the member can see it, else "Fractional Sales". */
      title: string;
      /** Fractional, interim, contract or full-time (lib/roleWork.ts). */
      work?: RoleWork | null;
      fn: string | null;
      /** ISO day it was posted or first seen. */
      since: string | null;
      /** `since` is the posting's own day (false or absent: the day Merlin first saw it). */
      posted?: boolean;
      /** The posting's link when the member can see it; "locked" when it costs its credit. */
      posting: string | "locked" | null;
      /** The role has no link to show (lib/noLink.ts): asked about, never "the posting". `ask`: who to ask. */
      noLink?: true;
      ask?: string;
      /** A public posting shows it (the demand scan, or a posting on file): else only a member told the exchange, and a note never states it. */
      public?: boolean;
    }
  | { kind: "none" };

export type MoveDo =
  /** A locked company: opens as it does from Crystal Ball (by plan), or with the usual unlock. */
  | "open"
  /** A company the member can see, with nothing to draft: its record. */
  | "record"
  | "message"
  | "intro"
  | "reply"
  | "holderMessage"
  | "holderInvite"
  /** Who held the seat is locked: 1 credit, as on the record. */
  | "seeHolder"
  /** The posting is locked: its credit, as on the record. */
  | "seePosting"
  /** The buyer's name and title are locked: 1 credit, as on the record. */
  | "seeBuyer"
  /** Write to the buyer: a drafted note in the member's voice. */
  | "buyer"
  /** Nobody who decides is on file: look for them (findBuyer), then add them. */
  | "find";

export interface Move {
  id: string;
  /** The name where the member may see it (their table's, or Crystal Ball's on Trial and Pro), else null. */
  name: string | null;
  /** Locked in the member's table. */
  hidden: boolean;
  /** "Industrial automation · 51–200 · Pittsburgh, PA", from the free facts. */
  facts: string;
  hiring: boolean;
  /** The open role in the member's function, when there is one (its posting, for "Open the posting"). */
  open: Extract<Way, { kind: "role" }> | null;
  band: RadarBand | null;
  /** What happened and why now. */
  why: string;
  way: Way;
  do: MoveDo;
  /** "Message Dana". */
  title: string;
  /** One sentence under it. */
  line: string;
  /** Nobody who decides is on file, at a company the member can see: where to look for them. */
  find?: FindBuyer | null;
  /** The company's signal as the card shows it, a clause after its name ("lists no Sales leader on its team page"). */
  signal?: string | null;
  /** One sentence on the member's recent work (their Evidence Bank), for a warm note. */
  recent?: string | null;
  /** The company's story facts from the member's own record (lib/outreachStory.ts companyStory): what every note is written from. */
  story?: StoryCompany | null;
  /**
   * The function the note is written for, when it is not the member's own: the open role they picked on Hiring now
   * (roleMoveFor). Left out, the note speaks in the member's function, as on Home, Crystal Ball and the company page.
   */
  noteFn?: string | null;
  /** Who a note that asks for an introduction asks to meet, by name ("Tom, your CEO"). Left out, whoever leads the function. */
  noteMeet?: string | null;
  /** Who introduced the member to them, by name, once it is made: the note opens with it (RN_FIRST_REPLY). */
  noteBy?: string | null;
}

/** Free facts a note to the buyer may use to say why now ("When a SaaS company is past $5M and has a fractional CMO…"). */
export interface BuyerCtx {
  industry: string | null;
  revenue: string | null;
  /** A fractional seat they hired, as the member can see it: the role ("Fractional CMO"), else the function. */
  hired: { role: string | null; fn: string | null; /** The seat on the record this is read from: it is going now (buyerCtx). */ seatId?: string } | null;
  /** No fractional seat in the member's function is on file. */
  gap: boolean;
  /** Their team page was read and names nobody in the member's function (lib/leaders: only then may a note say "no Sales leader yet"). */
  noLeader: boolean;
  /**
   * A seat in the member's function is going there now (FUNC-1): someone owns the function, so no note says it
   * "is usually what needs an owner next" (lib/moveNote.ts patternLine says nothing then).
   */
  led?: boolean;
}

/** "Find who runs Sales at Acme": a LinkedIn people search and the company's own site. Links out only. */
export interface FindBuyer {
  /** The member's function, or null ("Find who decides at Acme"). */
  fn: string | null;
  label: string;
  linkedin: string;
  /** Their team page when the leaders read found one, else their website. Null without a website. */
  site: { href: string; label: string } | null;
}

const cellV = (c: { s: string; v?: string } | undefined): string | null => (c && c.s === "value" && typeof c.v === "string" && c.v ? c.v : null);
const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const upperFirst = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const stop = (v: string) => (/[.!?…]$/.test(v) ? v : `${v}.`);

/** A recruiter's title, and an open role nobody holds yet: lib/roleLevel.ts, with the role's level against the member's. */
export { openRoleSeat } from "./roleLevel";

/** The company's free facts in one line. */
export function moveFacts(c: CompanyRec): string {
  const emp = cellV(c.cells.employees);
  return [cellV(c.cells.industry), emp, cellV(c.cells.hq) ?? c.region ?? c.country ?? null].filter(Boolean).join(" · ");
}

/**
 * What happened and why now, from the Crystal Ball row: its note ("Medium · Fractional CRO hired
 * 2 months ago · RevOps usually follows") without the band, else its line. These
 * never name the company or a person (lib/radar/present.ts).
 */
export function moveWhy(row: RadarRow): string {
  const note = flat(row.notes?.[0]);
  const parts = (note ? note.split(" · ").slice(1) : flat(row.lines[0]).split(" · ")).map((x) => x.trim()).filter(Boolean);
  return parts.map((x) => stop(upperFirst(x))).join(" ");
}

const nameKey = (v: string) => v.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
/** Their email, when a person on file here has the seat holder's name and the member can see that email (Drawer.tsx emailOnFile). */
function emailOnFile(people: PersonRec[], name: string): string | null {
  const k = nameKey(name);
  for (const p of people) {
    const n = cellV(p.cells.name);
    const m = cellV(p.cells.email);
    if (n && m && nameKey(n) === k) return m;
  }
  // A member on Merlin shows by first name and last initial until they choose (lib/memberName.ts): the
  // seat holder's own record on the seat, with the full name the member unlocked, is still them.
  if (/^\S+ \S\.$/.test(name.trim()))
    for (const p of people) {
      const n = cellV(p.cells.name);
      const m = cellV(p.cells.email);
      if (n && m && cellV(p.cells.relationship) === "Seat holder" && nameKey(shortName(n)) === k) return m;
    }
  return null;
}

/** A seat still going in the member's own function: its holder is a peer whose client this is, never a way in (acceptance F4). */
const rivalSeat = (e: EngagementRec, me: MoveMe) => {
  if (!me.function || cellV(e.cells.function) !== me.function) return false;
  return seatPeer(e);
};
/**
 * A seat someone held whose holder is on file (named for the member, or locked): the fractional way in. Never the member's
 * own. The server says which named holders the member can turn to (EngagementRec.askable): never someone who asked not to be
 * invited, nor someone across a block, and nothing here tells one from the other.
 */
function holderSeat(c: CompanyRec, me: MoveMe): EngagementRec | null {
  const held = c.engagements.filter((e) => {
    const op = e.cells.operator as { s: string; member?: { you?: boolean } } | undefined;
    return !e.yours && !openRoleSeat(e) && !!op && (op.s === "locked" || (op.s === "value" && (!!op.member || !!e.invite || !!e.askable))) && !op.member?.you && !rivalSeat(e, me);
  });
  if (!held.length) return null;
  const before = new Set(me.before ?? []);
  const rank = (e: EngagementRec) => {
    const op = e.cells.operator as { s: string; member?: unknown };
    // Someone they can write to today, then a name, then a lock.
    const reach = op.s === "value" ? (op.member ? 0 : 1) : 3;
    // Someone who works there now, by name, leads (lib/wayIn.ts leads); one with no dates keeps that place, after a seat that is going.
    return (op.s === "value" && seatRanksNow(e) ? -10 : 0) + (seatUndated(e) ? 0.1 : 0) + reach * 2 + (before.has(cellV(e.cells.function) ?? "") ? 0 : 1);
  };
  return held
    .map((e, k) => ({ e, k }))
    .sort((a, b) => rank(a.e) - rank(b.e) || (cellV(b.e.cells.start) ?? "").localeCompare(cellV(a.e.cells.start) ?? "") || a.k - b.k)[0].e;
}

/** An open role in the member's function (any open role when Crystal Ball's signal is one and none names the function). */
function openRole(c: CompanyRec, row: RadarRow, me: MoveMe): EngagementRec | null {
  // A recruiter's posting is not a fractional seat (owner audit 2026-12-03): the same rule as Companies (app/post/ui3/model.ts).
  // A talent network's listing is no company hiring (lib/oppKind.ts companyHiring).
  // A leader's opening only (lib/roleLevel.ts, owner Dec 21, 2026): an Account Executive or SDR posting is a supporting
  // signal, never "the open role" a fractional VP replies to. Still listed, and where the member works.
  const now = Date.now();
  // Fractional first, then interim, then full-time (lib/roleWork.ts).
  const open = byWork(c.engagements.filter((e) => companyHiringNow(e, now) && !e.yours && !isRecruiterTitle(cellV(e.cells.role)) && isLeadOpening(e, now, me.icp?.countries)));
  const mine = me.function ? open.filter((e) => cellV(e.cells.function) === me.function) : [];
  return mine[0] ?? (row.kinds.includes("role") ? open.find((e) => !me.function || !cellV(e.cells.function)) ?? null : null);
}

/* ---------- the buyer ---------- */

/** The relationships that make someone on a seat a buyer: who hired the fractional, a decision maker, who they reported to. Best first. */
export const BUYER_RELS = ["Hiring for the seat", "Decision maker", "Reported to"] as const;
const BUYER_RANK: Record<string, number> = { "Hiring for the seat": 0, "Decision maker": 1, "Reported to": 2 };

/** A decision maker on file: the person, and the seat they are on (null at the company). */
export interface BuyerOnFile {
  p: PersonRec;
  e: EngagementRec | null;
  rel: string | null;
}

/**
 * Someone on file who decides: a person at the company (the record's "Decision makers") with a
 * buyer relationship or none, or a person on a seat marked Hiring for the seat, Reported to or
 * Decision maker. Only someone with a name on file (shown, or locked behind its credit).
 */
export function isBuyer(p: PersonRec, onSeat: boolean): boolean {
  const n = p.cells.name;
  if (!n || (n.s !== "value" && n.s !== "locked")) return false;
  const rel = cellV(p.cells.relationship);
  if (rel) return (BUYER_RELS as readonly string[]).includes(rel);
  return !onSeat && p.cells.relationship?.s !== "locked";
}

/**
 * Every decision maker on file at the company: its own people first, then the hirers on its
 * seats. `others`: leave out the member's own seats (their own client is not a way in).
 */
export function buyersOf(c: Pick<CompanyRec, "people" | "engagements">, opts: { others?: boolean } = {}): BuyerOnFile[] {
  const out: BuyerOnFile[] = [];
  const seen = new Set<string>();
  const push = (p: PersonRec, e: EngagementRec | null) => {
    if (seen.has(p.id) || !isBuyer(p, !!e)) return;
    seen.add(p.id);
    out.push({ p, e, rel: cellV(p.cells.relationship) });
  };
  for (const p of c.people) push(p, null);
  for (const e of c.engagements) if (!(opts.others && e.yours)) for (const p of e.people) push(p, e);
  return out;
}

/** The buyer's way in for someone on the record by name (a follow-up's email, at its normal price), or null when they are not on it. */
export function buyerAt(c: CompanyRec, name: string | null | undefined): Extract<Way, { kind: "buyer" }> | null {
  const k = flat(name).toLowerCase();
  if (!k || c.hidden) return null;
  const b = buyersOf(c, { others: true }).find((x) => flat(cellV(x.p.cells.name)).toLowerCase() === k);
  if (b) return buyerWay(b, c, { function: null } as MoveMe);
  const p = c.people.find((x) => flat(cellV(x.cells.name)).toLowerCase() === k);
  return p ? buyerWay({ p, e: null, rel: null }, c, { function: null } as MoveMe) : null;
}

/** The buyer to reach first: one the member can see by name, then who hired the seat, then a seat in the member's function, then a title that decides. Null when only leaders of other functions are on file (decidesFor). */
export function bestBuyer(c: Pick<CompanyRec, "people" | "engagements">, fn: string | null | undefined): BuyerOnFile | null {
  const co = (c as { name?: string | null }).name ?? null;
  const size = sizeOnFile(c as { cells?: unknown });
  const all = buyersOf(c, { others: true }).filter((b) => decidesFor(b.p, fn, co, size));
  if (!all.length) return null;
  const rank = (b: BuyerOnFile) =>
    (b.p.cells.name?.s === "value" ? 0 : 1000) +
    (BUYER_RANK[b.rel ?? ""] ?? 1) * 100 +
    (b.e && fn && cellV(b.e.cells.function) === fn ? 0 : 10) +
    // The title closest to the member's function: a CRO for Sales, a CFO for Finance (lib/outreachStory.ts titleFit).
    titleFit(cellV(b.p.cells.title), fn) * 3 +
    (calledDecider(cellV(b.p.cells.title), fn, co, size) ? 0 : 1);
  return all.map((b, k) => ({ b, k })).sort((x, y) => rank(x.b) - rank(y.b) || x.k - y.k)[0].b;
}

/** What a note to the buyer may say about the company: free facts its record shows the member. */
export function buyerCtx(c: CompanyRec, me: Pick<MoveMe, "function">, seat: EngagementRec | null): BuyerCtx {
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  // "has a fractional COO" is said of a seat that is going now, by its own record (QA audit FUNC-1: a COO seat that had
  // ended was stated as current). A seat that ended, or whose status is not on file, is never stated as current.
  const hiredSeat = (e: EngagementRec) => !e.yours && !openRoleSeat(e) && seatIsCurrent(e) && !!cellV(e.cells.function) && cellV(e.cells.function) !== fn;
  const e = seat && hiredSeat(seat) ? seat : (c.engagements.filter(hiredSeat).sort((a, b) => (cellV(b.cells.start) ?? "").localeCompare(cellV(a.cells.start) ?? ""))[0] ?? null);
  const leads = c.leads;
  // A seat in the member's function on this record, going now: someone leads it, so no note says "no Sales leader yet"
  // (the same audit: a current fractional CRO sat in Sales). Any seat in it, ever, and "no fractional Sales seat yet" is not said either.
  const fnSeats = fn ? c.engagements.filter((x) => !openRoleSeat(x) && cellV(x.cells.function) === fn) : [];
  const ledNow = fnSeats.some(seatIsCurrent);
  return {
    industry: cellV(c.cells.industry),
    revenue: cellV(c.cells.revenue),
    hired: e ? { role: cellV(e.cells.role), fn: cellV(e.cells.function), seatId: e.id } : null,
    gap: !!fn && !fnSeats.length && !(c.friendly?.functions ?? []).includes(fn),
    noLeader: !!fn && !ledNow && !!leads?.teamAt && !leads.fns.some((l) => l.fn === fn),
    ...(ledNow ? { led: true } : {}),
  };
}

/** The record says outright that the seat is going (its status is Active): what a note to the company may state as a fact. Whether a holder is there now, on every page, is lib/seatNow.ts seatGoing. */
export const seatIsCurrent = (e: Pick<EngagementRec, "cells">): boolean => cellV(e.cells.status) === "Active";

/**
 * The check behind every claim a note makes about a company (QA audit FUNC-1): each thing the buyer context says must
 * be a field on the member's own record of the company, as it stands now. Returns what does not hold (empty: all do).
 */
export function ctxProblems(c: CompanyRec, ctx: BuyerCtx, me: Pick<MoveMe, "function">): string[] {
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  const out: string[] = [];
  if (ctx.industry !== null && ctx.industry !== cellV(c.cells.industry)) out.push("industry is not the record's");
  if (ctx.revenue !== null && ctx.revenue !== cellV(c.cells.revenue)) out.push("revenue is not the record's");
  if (ctx.hired) {
    const e = c.engagements.find((x) => x.id === ctx.hired!.seatId);
    if (!e) out.push("the hired seat is not on the record");
    else {
      if (!seatIsCurrent(e)) out.push("the hired seat is not current");
      if (e.yours) out.push("the hired seat is the member's own");
      if (cellV(e.cells.role) !== ctx.hired.role || cellV(e.cells.function) !== ctx.hired.fn) out.push("the hired seat's role or function is not the record's");
    }
  }
  const fnSeats = fn ? c.engagements.filter((x) => !openRoleSeat(x) && cellV(x.cells.function) === fn) : [];
  if (ctx.noLeader && (fnSeats.some(seatIsCurrent) || !c.leads?.teamAt || c.leads.fns.some((l) => l.fn === fn))) out.push("no leader is said, but the record has one or the team page was not read");
  if (ctx.gap && fnSeats.length) out.push("no seat in the function is said, but the record has one");
  return out;
}

function buyerWay(b: BuyerOnFile, c: CompanyRec, me: MoveMe): Extract<Way, { kind: "buyer" }> {
  const em = b.p.cells.email;
  return {
    kind: "buyer",
    personId: b.p.id,
    seatId: b.e?.id ?? null,
    rel: b.rel,
    fn: b.e ? cellV(b.e.cells.function) : null,
    seatRole: b.e ? cellV(b.e.cells.role) : null,
    name: cellV(b.p.cells.name),
    title: cellV(b.p.cells.title),
    email: em?.s === "value" && em.v ? em.v : em?.s === "locked" ? "locked" : null,
    ctx: buyerCtx(c, me, b.e),
  };
}

/** "their fractional CRO", "their fractional Marketing leader", from the seat's role the member can see, else its function. */
export function hiredWords(role: string | null | undefined, fn: string | null | undefined): string {
  // One title everywhere (lib/seatTitle.ts): "Chief Marketing Officer - Fractional" reads "their fractional CMO".
  const r = shortSeatRole(role);
  if (r && r.length <= 40 && !/\d{2,}/.test(r)) return `their fractional ${r}`;
  return fn && fn !== "Other" ? `their fractional ${fn} leader` : "their fractional";
}

/** Who they are to the company: "hired their fractional CRO", "managed their fractional Marketing leader", "a decision maker there". */
export function buyerWhat(w: Pick<Extract<Way, { kind: "buyer" }>, "rel" | "fn" | "seatRole">): string {
  // No role or function on file: never a dangling "hired their fractional" (features audit F32).
  const h = hiredWords(w.seatRole, w.fn);
  const who = h === "their fractional" ? "a fractional there" : h;
  if (w.rel === "Hiring for the seat") return `hired ${who}`;
  if (w.rel === "Reported to") return `managed ${who}`;
  return "a decision maker there";
}

/* ---------- where to look when nobody who decides is on file ---------- */

/** Titles of who runs each function, for the LinkedIn search. */
const RUNS: Record<string, string[]> = {
  Sales: ["CRO", "VP Sales", "Head of Sales"],
  Marketing: ["CMO", "VP Marketing", "Head of Marketing"],
  RevOps: ["VP Revenue Operations", "Head of RevOps", "CRO"],
  "Customer Success": ["Chief Customer Officer", "VP Customer Success", "Head of Customer Success"],
  Partnerships: ["VP Partnerships", "Head of Partnerships"],
  Growth: ["VP Growth", "Head of Growth", "CMO"],
  "Product Marketing": ["VP Product Marketing", "Head of Product Marketing", "CMO"],
  Enablement: ["Head of Enablement", "VP Sales", "CRO"],
  "AI GTM": ["CRO", "VP Sales", "Head of Growth"],
  Technology: ["CTO", "VP Engineering"],
  Finance: ["CFO", "VP Finance"],
  Operations: ["COO", "VP Operations"],
  People: ["Chief People Officer", "VP People", "Head of People"],
  Product: ["CPO", "VP Product", "Head of Product"],
  Legal: ["General Counsel"],
};
const quoted = (v: string) => (/\s/.test(v) ? `"${v.replace(/"/g, "")}"` : v);

/** A LinkedIn people search for who runs `fn` at the company: its name and the titles, as keywords. A link out; nothing is read back. */
export function linkedInPeopleSearch(company: string, fn: string | null): string {
  const titles = [...(fn && RUNS[fn] ? RUNS[fn] : []), "Founder", "CEO"];
  const q = `${quoted(flat(company))} (${titles.map(quoted).join(" OR ")})`;
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
}

/** A website as an https link, or null when it isn't a plain web address. */
function siteLink(raw: string | null | undefined): string | null {
  const v = flat(raw);
  if (!v || /[\s<>"'`\\]/.test(v)) return null;
  const full = /^https?:\/\//i.test(v) ? v : `https://${v.replace(/^\/\//, "")}`;
  try {
    const u = new URL(full);
    return (u.protocol === "https:" || u.protocol === "http:") && /\.[a-z]{2,}$/i.test(u.hostname) && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Nobody who decides is on file at a company the member can see: "Find who runs Sales at Acme",
 * a LinkedIn people search by the company's name and the titles, and their team page (when the
 * leaders read found one) or their website. Null at a locked company, or once a buyer is on file.
 */
export function findBuyer(c: CompanyRec, me: Pick<MoveMe, "function">): FindBuyer | null {
  if (c.hidden || !flat(c.name) || bestBuyer(c, me.function)) return null;
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  const team = siteLink(c.leads?.fns.find((l) => l.how === "team page" && l.url)?.url);
  const web = siteLink(cellV(c.cells.website));
  return {
    fn,
    label: fn ? `Find who runs ${fn} at ${flat(c.name)}` : `Find who decides at ${flat(c.name)}`,
    linkedin: linkedInPeopleSearch(c.name, fn),
    site: team ? { href: team, label: "Their team page" } : web ? { href: web, label: "Their website" } : null,
  };
}

/**
 * The best way in at this company for this member, in the one order (lib/wayIn.ts). `decidesFirst`: the caller read
 * the routes first (lib/company/record.ts), which name a fractional who works there now; the record alone then puts who
 * decides ahead of anyone who held a seat.
 */
export function wayIn(c: CompanyRec, row: RadarRow, know: KnowPerson | undefined, me: MoveMe, decidesFirst = false): Way {
  const buyer = bestBuyer(c, me.function);
  const seat = holderSeat(c, me);
  const role = openRole(c, row, me);
  // The one decision every page shares (lib/wayIn.ts): someone they know, then a fractional who works there now, by name,
  // then who decides, then a fractional who held a seat there, then the open role.
  const seatOp = seat?.cells.operator as { s: string; v?: string } | undefined;
  const kind = wayInKind({ know: !!know && !c.hidden, buyer: !!buyer, holder: !!seat, thereNow: !decidesFirst && !c.hidden && !!seat && seatRanksNow(seat) && seatOp?.s === "value" && !!flat(seatOp.v), role: !!role });
  if (kind === "know") return { kind: "know", person: know! };
  if (kind === "buyer") return buyerWay(buyer!, c, me);
  if (kind === "holder" && seat) {
    const op = seat.cells.operator as { s: string; v?: string; member?: unknown };
    const name = op.s === "value" ? flat(op.v) || null : null;
    return {
      kind: "holder",
      seatId: seat.id,
      fn: cellV(seat.cells.function),
      role: cellV(seat.cells.role),
      name,
      member: !!name && !!op.member,
      invite: name && !op.member && seat.invite ? seat.invite : null,
      email: name ? emailOnFile([...seat.people, ...c.people], name) : null,
      ...(seatGoing(seat) ? { now: true } : seatUndated(seat) ? { undated: true as const } : {}),
      ...(buyer ? { buyerOnFile: true as const } : {}),
    };
  }
  if (kind === "role" && role) return roleWay(role, c);
  return { kind: "none" };
}

/** How well the member knows someone in their network, for a peer's note and its button: one answer for both. */
export const knowTie = (p: KnowPerson, nowMs = Date.now()): PeerTie =>
  p.tie ?? peerTieOf({ src: p.src ?? (p.google ? ["google"] : []), last: p.last, meetings: p.meetings, emails: p.emails, gsrc: p.gsrc }, nowMs);

/** The move's title for an open role with no link to show: nothing to reply to, so the member asks. */
const ASK_ROLE_TITLE = "Ask about the open role";

/** An open role as a way in (exported for Hiring now, which drafts to the role the member picked). */
export function roleWay(e: EngagementRec, c: Pick<CompanyRec, "name" | "hidden" | "shownName">): Extract<Way, { kind: "role" }> {
  const fn = cellV(e.cells.function);
  const p = e.cells.posting as { s: string; v?: string } | undefined;
  const work = roleWork(cellV(e.cells.role), cellV(e.cells.type));
  return {
    kind: "role",
    seatId: e.id,
    title: cellV(e.cells.role) ?? (fn && fn !== "Other" ? `${work ?? "Fractional"} ${fn}` : "A fractional role"),
    work,
    fn,
    since: e.posted ?? e.opened ?? null,
    posted: !!e.posted,
    posting: p?.s === "value" && p.v ? p.v : p?.s === "locked" ? "locked" : null,
    public: e.source === "Demand scan" || p?.s === "value" || p?.s === "locked",
    ...(linkless(e) ? { noLink: true as const, ask: askLine(e, c) } : {}),
  };
}

/**
 * A move drafted to the one open role the member picked on Hiring now (owner, Dec 21, 2026): the note is written for the
 * role's function, not the member's. A Marketing member drafting to a Finance role gets a note about the Finance role.
 * Only when the two differ: in the member's own function the move is returned as it is. The story is the company's in
 * the role's function (its open role, a Finance leader gone, ...), without the read: the read's offer ("I help with ...")
 * would say the member does that function's work. Who the member is and their proof stay their own (lib/outreachStory.ts
 * storyNote), so the note never claims a seat they did not hold.
 */
export function roleMoveFor(m: Move, c: CompanyRec, role: EngagementRec, me: MoveMe, row?: RadarRow | null, nowMs = Date.now()): Move {
  const ok = (f: string | null | undefined) => (f && f !== "Other" && f !== "Executive" ? f : null);
  const fn = ok(cellV(role.cells.function));
  if (!fn || fn === ok(me.function) || c.hidden) return m;
  return { ...m, noteFn: fn, story: companyStory(c, row ?? { id: c.id, kinds: ["role"], lines: [] }, fn, nowMs) };
}

/**
 * How good a way in is, for picking the three: someone they know leads, then a company with a way
 * in on file (the buyer, the fractional who held a seat, or an open role to reply to), then one with nothing.
 */
export const wayRank = (w: Way) => (w.kind === "know" ? 0 : w.kind === "none" ? 2 : 1);
const BAND_RANK: Record<RadarBand, number> = { High: 0, Medium: 1, Low: 2 };

/**
 * One move, from the member's own record of the company, its Crystal Ball row and who they know
 * there. Every name in it is one the record or the row shows this member.
 */
export function buildMove(c: CompanyRec, row: RadarRow, know: KnowPerson | undefined, me: MoveMe, decidesFirst = false): Move {
  const way = wayIn(c, row, know, me, decidesFirst);
  const role = openRole(c, row, me);
  const hiring = !!role;
  const find = way.kind === "know" || way.kind === "buyer" ? null : findBuyer(c, me);
  const base = { id: c.id, name: c.hidden ? row.name ?? null : c.name, hidden: !!c.hidden, facts: moveFacts(c), hiring, open: role ? roleWay(role, c) : null, band: row.band ?? null, why: moveWhy(row), way, find, story: companyStory(c, row, me.function, Date.now(), { proof: me.proof ?? null }) };
  const fnWord = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  if (c.hidden) {
    // Free: only Today's first move opens free (MoveLog.free); the others unlock as any company does.
    const line =
      me.crystal === "all"
        ? `Free from your Crystal Ball. Its name, website and open roles open with it.`
        : me.crystal === "one" && me.freeMove === c.id
          ? FREE_MOVE_LINE
          : me.crystal === "one" || me.crystal === "used"
            ? LOCKED_MOVE_LINE
            : `Open it to see its name, its website and who to reach.`;
    return { ...base, do: "open", title: "Open the company", line };
  }
  const roleMove = (to: string | null): Move | null => {
    if (!role) return null;
    const r = roleWay(role, c);
    if (r.noLink) return { ...base, do: "reply", title: ASK_ROLE_TITLE, line: `Your note${to ? ` to ${to}` : ""} is drafted.` };
    if (r.posting === "locked") return { ...base, do: "seePosting", title: "Reply to the open role", line: `See the posting first. Then your note${to ? ` to ${to}` : ""} is ready to send with it.` };
    return { ...base, do: "reply", title: "Reply to the open role", line: `Apply through the posting. Your note${to ? ` to ${to}` : ""} is drafted to go with it.` };
  };
  if (way.kind === "know") {
    const p = way.person;
    const first = firstOf(p.name);
    if (role && linkless(role)) return { ...base, do: "reply", title: ASK_ROLE_TITLE, line: `Ask ${first} who is hiring for it.` };
    if (role) return { ...base, do: "reply", title: "Reply to the open role", line: `Apply through the posting, and let ${first} know you did.` };
    // Their own contact holds a seat here: they know how the company buys.
    if (p.seat?.now || p.seat?.undated) return { ...base, do: "message", title: peerAct(first, knowTie(p) !== "never"), line: `${knowSeatLine(p, knowTie(p) !== "never")} Ask how it ${p.seat.now ? "is going" : "was"} and where you can help.` };
    if (p.seat) return { ...base, do: "message", title: `Message ${first}`, line: `${knowSeatLine(p)} Ask who decides${fnWord ? ` on ${fnWord}` : ""} there.` };
    // Without a title on file nobody can say they aren't the buyer: write to them.
    if (p.dm || !p.title) return { ...base, do: "message", title: `Message ${first}`, line: "Merlin wrote a short note for you to edit and send." };
    return { ...base, do: "intro", title: `Ask ${first} for an intro`, line: `${first} isn't the buyer on file, but works there. Ask for an introduction${fnWord ? ` to whoever owns ${fnWord}` : ""}.` };
  }
  if (way.kind === "buyer") {
    const who = way.rel === "Hiring for the seat" ? "who hired them" : "who decides";
    if (!way.name) {
      // An open role in their function leads; the buyer's own unlock stays beside it on the way in.
      const r = roleMove(null);
      if (r) return r;
      return {
        ...base,
        do: "seeBuyer",
        title: `See ${who}`,
        line: `1 credit shows their name and title${way.email === "locked" ? `, and their email is ${CONTACT_PRICE} more` : ""}. Your note is drafted for you then.`,
      };
    }
    const first = firstOf(way.name);
    const r = roleMove(first);
    if (r) return r;
    const what = `${first}${way.title ? `, ${way.title},` : ""} ${buyerWhat(way)}.`;
    const reach =
      way.email === "locked"
        ? `Their email is ${CONTACT_SAY} on the record. The note is ready either way.`
        : way.email
          ? "Merlin wrote a short note to send from your own mail."
          : "No email on file. Copy the note and send it where you reach them.";
    return { ...base, do: "buyer", title: `Write to ${first}`, line: `${what} ${reach}` };
  }
  if (way.kind === "holder") {
    const seat = way.fn && way.fn !== "Other" ? `their ${way.fn} seat` : "a seat there";
    // Said only from what is on file, and Merlin reaches them only when they're a member or have a claim link.
    // A named holder leads a cold note to who decides (lib/wayIn.ts), so who decides can be on file too: then the line says so.
    const nobody = way.buyerOnFile ? "Who decides is on file too." : "Nobody who hired them is on file yet.";
    if (!way.name) return { ...base, do: "seeHolder", title: "See who held the seat", line: `1 credit shows who held it. ${nobody}` };
    const first = firstOf(way.name);
    if (way.now || way.undated) return { ...base, do: "holderMessage", title: peerAct(first, !!way.tie && way.tie !== "never"), line: way.now ? `${first} holds ${seat} now. Ask how it is going and where you can help.` : `${first} held ${seat}. Ask how it was and where you can help.` };
    if (way.member) return { ...base, do: "holderMessage", title: "Message the seat holder", line: `${first} held ${seat} and is on Merlin. Ask how the work came about.` };
    if (way.invite) return { ...base, do: "holderInvite", title: `Invite ${first}`, line: `${first} held ${seat} and isn't on Merlin yet. Your note carries their claim link.` };
    return { ...base, do: "record", title: "Open the company", line: `${first} held ${seat} and isn't on Merlin yet. ${nobody}` };
  }
  if (way.kind === "role") {
    if (way.noLink) return { ...base, do: "reply", title: ASK_ROLE_TITLE, line: "Your note is drafted." };
    if (way.posting === "locked") return { ...base, do: "seePosting", title: "Reply to the open role", line: "See the posting first. Then your note is ready to send with it." };
    return { ...base, do: "reply", title: "Reply to the open role", line: "Apply through the posting. Your note is drafted to go with it." };
  }
  if (find) return { ...base, do: "find", title: fnWord ? `Find who runs ${fnWord}` : "Find who decides", line: "Nobody who decides is on file yet. Look them up, then add them here and earn a credit." };
  return { ...base, do: "record", title: "Open the company", line: "See its seats and who decides, then add who you know." };
}

/**
 * A note to one decision maker on the record (its "Your way in"): the buyer's move, without the
 * day's ranking. `row`: the company's Crystal Ball row when the member has one, else nothing
 * happened that a note can say, and "why now" is what the record shows.
 */
export function buyerNoteMove(c: CompanyRec, b: BuyerOnFile, me: MoveMe, row: RadarRow = { id: c.id, kinds: [], lines: [] }): Move {
  const way = buyerWay(b, c, me);
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  const h = way.ctx.hired;
  const why = moveWhy(row) || (h && way.ctx.gap && fn ? `They hired ${hiredWords(h.role, h.fn).replace(/^their /, "a ")} and have no fractional ${fn} seat on file.` : "");
  return { id: c.id, name: c.hidden ? null : c.name, hidden: !!c.hidden, facts: moveFacts(c), hiring: false, open: null, band: row.band ?? null, why, way, do: "buyer", title: "", line: "", find: null, story: companyStory(c, row, me.function, Date.now(), { proof: me.proof ?? null }) };
}

/**
 * Someone the member hasn't met: no warmth from mail, calendar or messages, and no touch on file, or
 * their own source says so ("From your LinkedIn since 2023, not met"). Unknown counts as not met.
 */
export const notMetYet = (k: { warmth?: Warmth | null; last?: string | null; why?: string | null }): boolean =>
  /\bnot met\b|never in touch|haven't met/i.test(k.why ?? "") || (!k.warmth && !k.last);

/** What a note to one person needs, whichever page drafts it (the company page, Warm Paths, Companies, My Network). */
export interface PersonNoteIn {
  company: { id: string; name: string };
  /** Someone in the member's own network (their contacts, Google, messages on Merlin). */
  known: {
    name: string;
    title: string | null;
    email: string | null;
    warmth: Warmth | null;
    last: string | null;
    why?: string | null;
    google: boolean;
    dm: boolean;
    /** The dated tie, the sources, their LinkedIn profile and record (KnowPerson): the warm note and its no-email line. */
    warm?: WarmTie;
    src?: PathSource[];
    gsrc?: NetSource[];
    profile?: string | null;
    record?: string | null;
  } | null;
  /** The person on Merlin's record, when there is one and no known contact. */
  record: { id: string; engagementId: string | null; name: string; title: string | null; rel: string | null } | null;
  /** Any address the member can see for them: their own contacts first, else an email they unlocked on Merlin. */
  email: string | null;
  /** The company's open role in the member's function, when there is one. */
  role: { seatId: string; title: string } | null;
  ctx?: BuyerCtx | null;
  /** Ask them for an introduction (My Network's Request an intro), not to talk themselves. */
  intro?: boolean;
  why?: string | null;
  /** The card's signal, a clause after the company's name, and the member's recent work: a warm note's facts. */
  signal?: string | null;
  recent?: string | null;
  /** The company's story facts (lib/outreachStory.ts companyStory), from the page's own record of it. */
  story?: StoryCompany | null;
  /** A fractional seat of theirs at this company, and how well the member knows them: a peer's note (lib/outreachStory.ts peerNote). */
  seat?: { id: string; fn: string | null; now: boolean; undated?: true } | null;
  tie?: PeerTie;
}

/**
 * The one drafted note for a person: the same draft for the same person on every page. Someone the
 * member knows gets "know" (or a first touch when they haven't met), anyone else on the record the
 * buyer's note. The open role in the member's function is the note's "why now", when there is one.
 */
export function personNoteMove(a: PersonNoteIn): { m: Move; row: RadarRow } | null {
  const { company: co, known: k, record: r, role } = a;
  if (!k && !r) return null;
  // A fractional in a seat there now, or one with no dates, is caught up with: never asked for an introduction, never told about an open role.
  const st = a.seat ?? null;
  if ((st?.now || st?.undated) && k) return { m: { id: co.id, name: co.name, hidden: false, facts: "", hiring: false, open: null, band: null, why: "", title: "", line: "", way: { kind: "know", person: { name: k.name, title: k.title, email: k.email || (a.email && a.email !== "locked" ? a.email : null), warmth: k.warmth ?? "Cold", last: k.last, meetings: 0, emails: 0, dm: false, google: k.google, notMet: notMetYet(k), seat: st, ...(a.tie ? { tie: a.tie } : {}), ...(!k.email && a.email && a.email !== "locked" ? { unlocked: true } : {}), ...(k.src?.length ? { src: k.src } : {}), ...(k.gsrc?.length ? { gsrc: k.gsrc } : {}), ...(k.profile ? { profile: k.profile } : {}), ...(k.record ? { record: k.record } : {}) } }, do: "message" }, row: { id: co.id, kinds: [], lines: [] } };
  const row: RadarRow = role ? { id: co.id, kinds: ["role"], lines: [`Open role: ${role.title}`] } : { id: co.id, kinds: [], lines: [] };
  const open: Move["open"] = role ? { kind: "role", seatId: role.seatId, title: role.title, fn: null, since: null, posting: null } : null;
  const base = { id: co.id, name: co.name, hidden: false, facts: "", hiring: !!role, open, band: null, why: a.why ?? "", title: "", line: "", ...(a.signal ? { signal: a.signal } : {}), ...(a.recent ? { recent: a.recent } : {}), ...(a.story ? { story: a.story } : {}) };
  const email = a.email && a.email !== "locked" ? a.email : null;
  if (k) {
    const person: KnowPerson = {
      name: k.name, title: k.title, email: k.email || email, warmth: k.warmth ?? "Cold", last: k.last, meetings: 0, emails: 0, dm: k.dm, google: k.google, notMet: notMetYet(k),
      ...(!k.email && email ? { unlocked: true } : {}),
      ...(k.warm ? { warm: k.warm } : {}),
      ...(k.src?.length ? { src: k.src } : {}),
      ...(k.gsrc?.length ? { gsrc: k.gsrc } : {}),
      ...(k.profile ? { profile: k.profile } : {}),
      ...(k.record ? { record: k.record } : {}),
      ...(st ? { seat: st, ...(a.tie ? { tie: a.tie } : {}) } : {}),
    };
    if (st) return { m: { ...base, hiring: false, open: null, way: { kind: "know", person }, do: "message" }, row };
    return { m: { ...base, why: a.why ?? (role ? "" : "You know someone here."), way: { kind: "know", person }, do: a.intro ? "intro" : "message" }, row };
  }
  const p = r!;
  const ctx: BuyerCtx = a.ctx ?? { industry: null, revenue: null, hired: null, gap: false, noLeader: false };
  return {
    m: { ...base, way: { kind: "buyer", personId: p.id, seatId: p.engagementId, rel: p.rel, fn: null, seatRole: null, name: p.name, title: p.title, email: a.email === "locked" ? "locked" : email, ctx }, do: "buyer" },
    row,
  };
}

/** The hiring team an open role went to, when nobody there is on file: "Follow up with the hiring team at …". */
export const HIRING_TEAM = "hiring team";

/**
 * What a sent move tells Your pipeline (Mark as sent, or the note used: the "sent" move op and
 * pipeline.sent): the channel, who it went to as the move shows them, and whether it asked for an
 * intro. Someone they know (with whether they came from the member's Google account), the seat
 * holder, the buyer (named only once the member unlocked their name and title), and a reply to an
 * open role with nobody on file its hiring team. Nothing the member can't see.
 */
export function moveSent(m: Pick<Move, "way" | "do">): { channel: "email" | "merlin" | "intro"; to: { name?: string | null; role?: string | null; google?: boolean }; intro?: boolean } {
  const w = m.way;
  const to =
    w.kind === "know"
      ? { name: w.person.name, role: w.person.title, google: w.person.google }
      : w.kind === "holder"
        ? { name: w.name, role: w.role ? seatTitle(w.role, w.fn) : w.fn ? `fractional ${w.fn} lead` : null }
        : w.kind === "buyer"
          ? { name: w.name, role: w.name ? w.title : null }
          : w.kind === "role"
            ? { role: HIRING_TEAM }
            : {};
  if (m.do === "intro") return { channel: "intro", to, intro: true };
  return { channel: m.do === "holderMessage" && w.kind === "holder" && w.member ? "merlin" : "email", to };
}

/** "You know Pat (Hot), who holds their Marketing seat." */
export function knowSeatLine(p: Pick<KnowPerson, "name" | "warmth" | "seat">, /** They have been in touch: else "Pat holds their Marketing seat." */ met = true): string {
  const s = p.seat;
  const seat = s?.fn && s.fn !== "Other" ? `their ${s.fn} seat` : "a seat there";
  if (!met) return `${firstOf(p.name)} ${s && !s.now ? "held" : "holds"} ${seat}.`;
  return `You know ${firstOf(p.name)} (${p.warmth}), who ${s && !s.now ? "held" : "holds"} ${seat}.`;
}

/** A candidate: one company of the day with the member's record of it. */
export interface MoveCandidate {
  row: RadarRow;
  rec: CompanyRec;
  know?: KnowPerson;
  /** A warm path in (MoveWire.warm). */
  warm?: boolean;
  /** One of Merlin's whole picks (lib/firstThree.ts F3In.pick). */
  pick?: number;
  /** Where it stands in every list (F3In.place). */
  place?: number;
}

/**
 * The moves for today, best first: different companies, the ones with a way in ahead of the ones
 * without (someone they know, then a seat holder or an open role, then nothing), then by how likely
 * (the band), then in Crystal Ball's own order.
 */
export function pickMoves(cands: MoveCandidate[], me: MoveMe, max = MOVES_MAX): { move: Move; wire: MoveWire }[] {
  const seen = new Set<string>();
  const built = cands
    // The member's own client (a seat of theirs there, past or present) is never a move: "the seat may be open again" about
    // their own seat reads as Merlin not knowing them (features audit F14).
    .filter((x) => !(x.rec.engagements ?? []).some((e) => e.yours))
    .filter((x) => (seen.has(x.rec.id) ? false : (seen.add(x.rec.id), true)))
    .map((x, k) => ({ k, move: buildMove(x.rec, x.row, x.know, me), wire: { id: x.rec.id, row: x.row, ...(x.know && !x.rec.hidden ? { know: x.know } : {}), ...(x.warm ? { warm: true } : {}) } as MoveWire }));
  // Hiring now highest (owner, Dec 16, 2026): an open role in the member's function leads, then the way in, then the band.
  built.sort((a, b) => Number(b.move.hiring) - Number(a.move.hiring) || wayRank(a.move.way) - wayRank(b.move.way) || BAND_RANK[a.move.band ?? "Low"] - BAND_RANK[b.move.band ?? "Low"] || a.k - b.k);
  return built.slice(0, max).map(({ move, wire }) => ({ move, wire }));
}

/**
 * Hiring now (owner, Dec 16, 2026): a Crystal Ball row with an open role posted in the member's function (its "role"
 * signal: lib/radar keeps a role signal only in the member's own function).
 */
export const rowHiring = (r: { kinds: readonly string[] }): boolean => r.kinds.includes("role");
/** Hiring now highest: the rows with an open role in the member's function first, every other row after, each in its own order. Stable. */
export function hiringFirst<R extends { kinds: readonly string[] }>(rows: readonly R[]): R[] {
  return [...rows.filter(rowHiring), ...rows.filter((r) => !rowHiring(r))];
}

/**
 * Crystal Ball and Today, one ranking (owner, Dec 16, 2026): the day's list with Today's moves on top, in the moves'
 * order, then every other company in the list's own order. A move whose company the list doesn't hold (a range that
 * reads other days) comes from `rowOf` when given, else is left out. Pure: Crystal Ball's page, Home's card, the morning
 * email and Slack all read the list this way, so the top of Crystal Ball is always Today's moves.
 */
export function leadWithMoves<R extends { id: string }>(rows: readonly R[], moveIds: readonly string[], rowOf?: (id: string) => R | null | undefined): R[] {
  if (!moveIds.length) return [...rows];
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const lead: R[] = [];
  for (const id of moveIds) {
    const r = byId.get(id) ?? rowOf?.(id) ?? null;
    if (r && !lead.includes(r)) lead.push(r);
  }
  const ids = new Set(lead.map((r) => r.id));
  return [...lead, ...rows.filter((r) => !ids.has(r.id))];
}

/**
 * Crystal Ball's list as the member sees it (its page, Home's card): Today's moves on top in their order (leadWithMoves),
 * then the rest; on Free (RadarView.freeCap) only the top FREE_LIST_MAX, with `total` saying how many it held. Locked
 * companies stay described: radarView names none on Free. `moveRows`: the moves' own rows, for a range that lacks one.
 */
export function crystalList<V extends { rows: RadarRow[]; freeCap?: true }>(rv: V, moveIds: readonly string[], moveRows: readonly RadarRow[] = []): V & { todayMoves?: string[]; total?: number } {
  const extra = new Map(moveRows.map((r) => [r.id, r] as const));
  // Hiring now highest, then Today's moves lead (they are picked hiring now first too).
  const led = leadWithMoves(hiringFirst(rv.rows), moveIds, (id) => extra.get(id));
  const todayMoves = moveIds.filter((id) => led.some((r) => r.id === id));
  const cut = rv.freeCap && led.length > FREE_LIST_MAX;
  return { ...rv, rows: cut ? led.slice(0, FREE_LIST_MAX) : led, ...(todayMoves.length ? { todayMoves } : {}), ...(cut ? { total: led.length } : {}) };
}

/**
 * Free's free move leads the day: the picked moves with `free` (a public id) first when it is among them, the rest in
 * their order. Nothing changes when it isn't (opened, done or snoozed: the next first move takes the free open).
 */
export function freeFirst<X extends { wire: { id: string } }>(picked: readonly X[], free: string | null | undefined): X[] {
  const k = free ? picked.findIndex((x) => x.wire.id === free) : -1;
  return k <= 0 ? [...picked] : [picked[k], ...picked.slice(0, k), ...picked.slice(k + 1)];
}

/**
 * Who to show from a company of the member's network: a decision maker who isn't cold first, then
 * their own contact who holds a seat there (not cold), then the warmest. Only someone with a name.
 */
export function knowFrom(
  people: {
    name: string | null;
    title: string | null;
    email: string | null;
    warmth: Warmth;
    last: string | null;
    meetings: number;
    emails: number;
    dm: boolean;
    src: readonly string[];
    seat?: { id: string; fn: string | null; now: boolean; undated?: true } | null;
  }[],
): KnowPerson | undefined {
  const named = people.filter((p) => !!p.name && !!p.name.trim());
  const p = named.find((x) => x.dm && x.warmth !== "Cold") ?? named.find((x) => !!x.seat && x.warmth !== "Cold") ?? named[0];
  if (!p) return undefined;
  return {
    name: p.name!.trim(),
    title: p.title ?? null,
    email: p.email ?? null,
    warmth: p.warmth,
    last: p.last ?? null,
    meetings: p.meetings ?? 0,
    emails: p.emails ?? 0,
    dm: !!p.dm,
    google: fromGoogle(p.src),
    ...(p.seat ? { seat: { id: p.seat.id, fn: p.seat.fn ?? null, now: !!p.seat.now, ...(p.seat.undated ? { undated: true as const } : {}) } } : {}),
  };
}

/** The sources that are the member's Google account (lib/google NetSource). What their own Claude saved ("claude") is not one. */
const GOOGLE_SOURCES = new Set(["calendar", "contacts", "gmail"]);
/** Any of a person's sources is the member's Google account. No source on file counts as Google's: the careful reading. */
export const fromGoogle = (src: readonly string[] | null | undefined) => !src || !src.length || src.some((s) => GOOGLE_SOURCES.has(s));

/**
 * A move's words without the person in them, for where the person may not be passed on (the
 * connector, for someone from the member's Google account): "Message Dana" reads "Message the
 * person you know there". A move with no person in its words comes back as it is.
 */
export function moveWithoutPerson(m: Pick<Move, "do" | "way" | "title" | "line">, me: Pick<MoveMe, "function">): { title: string; line: string } {
  if (m.way.kind !== "know") return { title: m.title, line: m.line };
  const fn = me.function && me.function !== "Other" && me.function !== "Executive" ? me.function : null;
  if (m.do === "reply" && m.title === ASK_ROLE_TITLE) return { title: ASK_ROLE_TITLE, line: "Ask the person you know there who is hiring for it." };
  if (m.do === "reply") return { title: "Reply to the open role", line: "Apply through the posting, and let the person you know there know you did." };
  if (m.do === "intro")
    return { title: "Ask the person you know there for an intro", line: `They aren't the buyer on file, but work there. Ask for an introduction${fn ? ` to whoever owns ${fn}` : ""}.` };
  if (m.do === "message") return { title: "Message the person you know there", line: "Merlin wrote a short note for you to edit and send." };
  return { title: m.title, line: m.line };
}

/* ---------- words for the way in ---------- */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "in March", "Nov 5" (the last 30 days), "in March 2025" (another year). Null when there is no date. */
export function lastMetWords(last: string | null, nowMs = Date.now()): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(last ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12) return null;
  const at = Date.UTC(y, mo - 1, d, 12);
  const now = new Date(nowMs);
  if (at > nowMs) return null;
  if (nowMs - at <= 30 * 86_400_000) return `${SHORT[mo - 1]} ${d}`;
  return y === now.getUTCFullYear() ? `in ${MONTHS[mo - 1]}` : `in ${MONTHS[mo - 1]} ${y}`;
}
/** The month alone, for a note: "March", or "March last year". Null within the last 30 days (too recent to say "it's been since"). */
export function sinceMonth(last: string | null, nowMs = Date.now()): string | null {
  const w = lastMetWords(last, nowMs);
  if (!w || !w.startsWith("in ")) return null;
  const now = new Date(nowMs).getUTCFullYear();
  return w.slice(3).replace(new RegExp(` ${now - 1}$`), " last year");
}

/** "Last met in March · 4 meetings", "Last email Nov 5 · 12 emails", or where they came from ("From your LinkedIn connections"). */
export function knowLine(p: KnowPerson, nowMs = Date.now()): string {
  const when = lastMetWords(p.last, nowMs);
  const n = p.meetings ? `${p.meetings} ${p.meetings === 1 ? "meeting" : "meetings"}` : p.emails ? `${p.emails} ${p.emails === 1 ? "email" : "emails"}` : "";
  // The dated tie says how they were last in touch (a Gmail address only: emailed, never "met").
  const how = p.warm?.last && p.warm.last.date === p.last ? p.warm.last.how : null;
  const verb = how === "email" ? "Last emailed" : how === "meeting" ? "Last met" : how ? "Last in touch" : p.meetings || !p.emails ? "Last met" : "Last email";
  const head = when ? `${verb} ${when}` : "";
  return [head, n].filter(Boolean).join(" · ") || (p.src?.length ? sourceLine(p.src, p.gsrc) : null) || "From your contacts";
}

/** "Posted 2 days ago" from the posting's own day; a day Merlin first saw it reads "Seen by Merlin 2 days ago" (lib/roleDates.ts). */
export function postedWords(day: string | null, nowMs = Date.now(), posted = true): string | null {
  return posted ? roleAgoWords(day, null, nowMs) : roleAgoWords(null, day, nowMs);
}

/** The locked seat holder's line: "The fractional who held their Marketing seat is on file". */
export const holderOnFile = (fn: string | null) => `The fractional who held their ${fn && fn !== "Other" ? `${fn} ` : ""}seat is on file`;

/* ---------- the move log ---------- */

export const emptyMoveLog = (): MoveLog => ({ done: {}, snoozed: {}, months: {} });
const DAY = 86_400_000;

/** The companies hidden from today's moves right now: snoozed and not yet back, or done in the last DONE_DAYS. */
export function movesHidden(log: MoveLog | undefined, nowMs: number): Set<string> {
  const out = new Set<string>();
  if (!log) return out;
  for (const [id, until] of Object.entries(log.snoozed ?? {})) if (Date.parse(until) > nowMs) out.add(id);
  for (const [id, at] of Object.entries(log.done ?? {})) if (nowMs - Date.parse(at) < DONE_DAYS * DAY) out.add(id);
  return out;
}
/** Moves done this calendar month (UTC). */
export const movesThisMonth = (log: MoveLog | undefined, nowMs: number) => Math.max(0, log?.months?.[new Date(nowMs).toISOString().slice(0, 7)] ?? 0);

/** "Not now": a hundred years, so it doesn't come back by itself. */
export const GONE_DAYS = 36_500;
/** Record one thing a member did with a move, in place. Forgets what has run out, and months older than a year. */
export function logMove(log: MoveLog, companyId: string, op: "done" | "snooze" | "undo", nowMs: number, gone = false): void {
  const now = new Date(nowMs).toISOString();
  for (const [id, until] of Object.entries(log.snoozed)) if (!(Date.parse(until) > nowMs)) delete log.snoozed[id];
  for (const [id, at] of Object.entries(log.done)) if (!(nowMs - Date.parse(at) < DONE_DAYS * DAY)) delete log.done[id];
  const keep = new Date(nowMs - 366 * DAY).toISOString().slice(0, 7);
  for (const k of Object.keys(log.months)) if (k < keep) delete log.months[k];
  if (op === "snooze") {
    const until = nowMs + (gone ? GONE_DAYS : SNOOZE_DAYS) * DAY;
    // Never sooner than what was said before: a snooze doesn't shorten a Not now.
    if (!(Date.parse(log.snoozed[companyId] ?? "") > until)) log.snoozed[companyId] = new Date(until).toISOString();
    return;
  }
  if (op === "done") {
    // Marked done twice counts once.
    if (!log.done[companyId]) log.months[now.slice(0, 7)] = (log.months[now.slice(0, 7)] ?? 0) + 1;
    log.done[companyId] = now;
    delete log.snoozed[companyId];
    return;
  }
  const was = log.done[companyId];
  if (was) {
    const k = was.slice(0, 7);
    if (log.months[k]) log.months[k] = Math.max(0, log.months[k] - 1);
    if (!log.months[k]) delete log.months[k];
    delete log.done[companyId];
  }
  delete log.snoozed[companyId];
}
