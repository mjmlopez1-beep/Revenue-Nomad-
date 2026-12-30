/**
 * Growing through members (the owner's peer growth plan, approved 2026-12-08), the pure half: the
 * rules, the words and the counts. No I/O, no Node imports and relative imports only, so the server
 * half (lib/grow.ts), the app, the table and the checks all read it.
 *
 *  The cap. At most CAP_MAX of Merlin's own emails reach one member (or one address that is no
 *  member yet) in any rolling CAP_DAYS days. Sign-in, receipts, signing and messages a member wrote
 *  never count and are never stopped. Past the cap, only the bell shows it. No capped email goes to a
 *  member who turned that email off, who hides from members, or to a test account (capGate).
 *
 *  Flow 1, the invite is a favor. "<Name> wants to be able to send you work": the member reads the
 *  note and taps Send. With an address, Merlin sends it as "<Inviter> via Merlin"; without one, the
 *  member copies it as before. The link stays open INVITE_OPEN_DAYS days, one reminder goes on day
 *  REMIND_DAY when they haven't joined, and on day 8 the link closes ("Ask <Inviter> for a new one").
 *
 *  Flow 1b, invite the fractionals you know. Right after a member connects Google or brings in their
 *  own LinkedIn connections file: only contacts who look like fractionals (pickCandidates), nothing
 *  picked for them, up to MANY_DAILY a day from that screen (the rest wait for tomorrow), one
 *  reminder, then never again from that member to that person.
 *
 *  Flow 2, you already know each other. Only when both members have each other in their own contacts
 *  or connections, and only with a real reason (knownReason). One-way matches send and show nothing.
 *
 *  Your map (rel20). Warm paths, the one number every screen shows (lib/paths/layers.ts): every company with a warm
 *  way in, at its strongest layer (you know them, connected on Merlin, their line of sight), and the fractionals the
 *  member is connected with (buildMap). Real counts only.
 */

import { introsAt } from "./paths/tieWords";
import { firstOrFormer } from "./formerName";
import type { Agreement } from "./policy/agree";
import type { StepsStore } from "./policy/steps";
import { mergePeople, rankCandidates, type Candidate, type SourcePerson } from "./growCandidates";
import { LAYER_WORDS, type WarmLayer } from "./paths/types";
import { isFresh, tieRank, type TieLabel } from "./paths/tieLabel";
import { initials } from "./initials";
import type { MonthSent } from "./inviteMonthlyCore";
import type { Sched } from "./cadence/core";

/* ---------- the story ---------- */

/**
 * The growth story, for fractionals (owner 2026-12-08): stop cold pitching. A warm path through a fractional you know
 * beats cold outreach. Said on the invite screen, the map, Home's tile and the growth emails, where it fits.
 */
export const COLD_STOP = "Stop cold pitching.";
export const COLD_WHY = "A warm path through a fractional you know beats cold outreach.";
export const COLD_LINE = `${COLD_STOP} ${COLD_WHY}`;

/* ---------- the numbers ---------- */

/** Merlin's own emails one member (or one address) gets in any CAP_DAYS days, at most. */
export const CAP_MAX = 3;
export const CAP_DAYS = 7;
/** Days an invite's link stays open. On the day after, it closes. */
export const INVITE_OPEN_DAYS = 7;
/** The one reminder goes this many days after the invite, when they haven't joined. */
export const REMIND_DAY = 5;
/** Invites one member can send from the single invite in any 24 hours. */
export const ONE_DAILY = 20;
/** Invites one member can send from Invite the fractionals you know in any 24 hours. */
export const MANY_DAILY = 50;
/** Nobody Merlin invited in this many days is offered again on that screen. */
export const REINVITE_DAYS = 90;
/** What "new" means on the map and on Home's tile. */
export const NEW_DAYS = 7;

const DAY = 86_400_000;

/* ---------- what is kept (State.grow) ---------- */

/** Which of Merlin's own emails a send is. Every one of them counts toward the cap. */
export type CapKind = "digest" | "alert" | "radar" | "signals" | "joined" | "known" | "invite" | "remind" | "pod" | "toinvite" | "podpicks";
export const CAP_KINDS: readonly CapKind[] = ["digest", "alert", "radar", "signals", "joined", "known", "invite", "remind", "pod", "toinvite", "podpicks"];
/** Emails that never count and are never stopped by the cap. Said here so nobody routes one through it. */
export const CAP_EXEMPT = ["sign-in", "receipts and billing", "proposals and documents to sign", "messages members write to each other"] as const;

/**
 * One invite a member sent (or asked Merlin to send). `to`: a one-way hash of the address, kept for
 * good (a second invite within REINVITE_DAYS, and the join). `email`: the address itself, kept only
 * while the invite is open, for its one reminder; it is removed when the invite closes or they join.
 */
export interface MailInvite {
  id: string;
  by: string;
  to: string;
  email?: string;
  /** The name the member knows them by, for "Hi Sam". Removed with the address. */
  name?: string;
  src: "one" | "contacts";
  /** When the member tapped Send. The link is open INVITE_OPEN_DAYS from `at`. */
  at: string;
  /** When the email went out. Absent: waiting (the daily limit, or the address's cap), or the member sends it themselves. */
  sent?: string;
  /** Waiting for tomorrow's room (the daily limit) or the address's cap. */
  queued?: boolean;
  /** The member sends it themselves (copy, LinkedIn, Gmail): Merlin never emails it. */
  self?: boolean;
  /** Where the link leads: a seat's claim link with the inviter's code, else the join page with it. */
  path: string;
  opened?: string;
  reminded?: string;
  joined?: string;
  joinedAt?: string;
  closed?: string;
  /**
   * Invite to collaborate (a fractional's record, lib/peers.ts inviteeFor): the person's key ("r:<record id>"), so one
   * Merlin-sent invite reaches a person once in REINVITE_DAYS whoever taps, and "Invited <date>" shows for the member.
   */
  rec?: string;
  /** Invite to collaborate: the member's own note, as they edited it. Merlin sends it as theirs, never a reminder after. */
  note?: string;
  /** Connect (lib/connectCore.ts): an invite to one person from their card. Merlin sends the member's note, never a reminder. */
  collab?: true;
  /** Connect: the person's seats (internal ids) when it was sent, so each seat row reads the member's Connect state. */
  seats?: string[];
  /** Connect: a one-way hash of their name (lib/grow.ts nameKeyOf), so a join through the member's link with another address still connects them. */
  nk?: string;
  /** The month of the "Fractionals to invite" email whose button the member sent it from ("2027-01", lib/inviteMonthly.ts). For Admin's count. */
  mm?: string;
  /** Connect: the email didn't go out. Not counted as a send. */
  failed?: true;
  /** The member typed this address: only their word that it is this person's. */
  typed?: true;
  /**
   * "Wrong email?" (grow.fix): the member said this address isn't the person's. Still one of their sends, and nothing else: no
   * reminder, and whoever joins from it is not this person and is not connected by it.
   */
  wrong?: true;
  /** Sent in place of a wrong one. */
  fixes?: string;
  /** Whoever joined at an address nobody is sure of (lib/grow.ts provenMail) goes by another name: they joined from this invite, and they are not the person it was for. */
  other?: true;
}

/**
 * One member's Connect to one person ("r:<record id>"): their sends in total (a Merlin email or one they sent themselves),
 * the last one, and who joined from one of them. A send that failed doesn't count.
 */
export function connectSends(g: Pick<GrowState, "invites"> | undefined, by: string, key: string): { n: number; at: string | null; joined: string | null } {
  let n = 0;
  let at: string | null = null;
  let joined: string | null = null;
  for (const x of g?.invites ?? []) {
    if (x.by !== by || x.rec !== key || x.failed) continue;
    n++;
    if (!at || x.at > at) at = x.at;
    if (x.joined && !x.other) joined = x.joined;
  }
  return { n, at, joined };
}

/**
 * Connect with someone on Merlin (owner, Dec 23, 2026: "it should just connect them on platform"): `by` asked `to`. Nothing
 * opens for either until `yes`. `no` ("Not now") is kept so they are never asked twice, and `by` is never told: read a
 * request for the one who asked with askOf and asksBy, never from here.
 */
export interface ConnectAsk {
  by: string;
  to: string;
  at: string;
  yes?: string;
  no?: string;
  /** On a "Not now" alone: taken back since (dropAsks), so for the one who asked it is as if they never did. */
  off?: true;
}

/** Two members who have each other in the files they uploaded (mutual only). `told`: both were told, with this reason. */
export interface KnownPair {
  a: string;
  b: string;
  at: string;
  /** Found in both files (lib/grow.ts sweepMember). A pair kept without it was found another way and counts nowhere until a sweep finds it there. */
  files?: true;
  told?: string;
  reason?: string;
}

export interface GrowState {
  /** The moment RN_RENEW_LINKS last ran for: everyone here since then has a new sign-in link (lib/signin.ts renewLinks). */
  newLinks?: string;
  /** Member id, or "e:<address hash>" for someone not on Merlin -> when Merlin's own emails went (ISO), the last CAP_DAYS. */
  cap: Record<string, string[]>;
  invites: MailInvite[];
  /** Mutual pairs found by the sweep (lib/grow.ts). Dropped when either no longer has the other. */
  pairs: KnownPair[];
  /** Connection requests between members, and their answers (lib/connectAsk.ts). */
  connects?: ConnectAsk[];
  /** Addresses (one-way hashes) that asked Merlin never to email them. */
  noMail: string[];
  /** People ("r:<record id>") who tapped "Don't invite me again" in an Invite to collaborate: no member can invite them again, in any way. */
  noInvite?: string[];
  /**
   * Connect: an email a member typed for one person ("Add Abby's email"), member id -> person key -> address. The member's
   * own, used only for their Connect to that person, never in the exchange, never shown to anyone else.
   */
  own?: Record<string, Record<string, string>>;
  /** Member id -> the stamp of their sources when they last saw or skipped Invite the fractionals you know. */
  offer: Record<string, string>;
  /** Member id -> the stamp of their sources at the last sweep. */
  swept: Record<string, string>;
  /** Member id -> the map's companies they were last told about (public ids), for the bell when new ones open. */
  mapSeen: Record<string, { at: string; cos: string[]; frs: string[] }>;
  /** Member id -> their "Fractionals to invite" emails, oldest first (lib/inviteMonthly.ts): the month, and who each showed. */
  monthly?: Record<string, MonthSent[]>;
  /** Member id -> their other scheduled emails (lib/cadence, RN_EMAIL_CADENCE), oldest first: which, its slot, how it went. */
  sched?: Record<string, Sched[]>;
  /** Member id -> the time zone their browser last opened Merlin in, so the scheduled emails come in their own morning. Only while RN_EMAIL_CADENCE is on. */
  tz?: Record<string, string>;
  /** Member id -> may Merlin's emails name people from their Google contacts: their answer, when, and to which policy (lib/policy/names.ts). */
  nameOk?: Record<string, { ok: boolean; at: string; v: string; link: string }>;
  /** Member id -> their yes to names in pods (lib/policy/agree.ts): as they joined, with Privacy 1.8, or with the switch alone. When, and the Google connections it covers. */
  agreed?: Record<string, Agreement>;
  /** "Let Merlin record what I do" (lib/policy/steps.ts): who turned it off. */
  steps?: StepsStore;
  /** Member id -> the cards about new privacy settings Home had from Dec 24 to 29, 2026: when each was first on their screen, and when they closed it. Kept as it was; nothing reads or writes it now. */
  changes?: Record<string, { shown?: Record<string, string>; closed?: Record<string, string> }>;
}
/** The pairs that count. */
export const pairsOf = (g: { pairs?: KnownPair[] } | null | undefined): KnownPair[] => (g?.pairs ?? []).filter((p) => p.files);
export const emptyGrow = (): GrowState => ({ cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {} });
export const growOf = (s: { grow?: GrowState }): GrowState => {
  const g = (s.grow ??= emptyGrow());
  g.cap ??= {};
  g.invites ??= [];
  g.pairs ??= [];
  g.noMail ??= [];
  g.noInvite ??= [];
  g.offer ??= {};
  g.swept ??= {};
  g.mapSeen ??= {};
  return g;
};

/** A closed account's part of it, gone: their invites, pairs, counters and marks (lib/table.ts purgeMember). */
export function purgeGrow(g: GrowState | undefined, id: string): void {
  if (!g) return;
  g.invites = (g.invites ?? []).filter((x) => x.by !== id);
  for (const x of g.invites) if (x.joined === id) delete x.joined;
  g.pairs = (g.pairs ?? []).filter((x) => x.a !== id && x.b !== id);
  if (g.connects) g.connects = g.connects.filter((x) => x.by !== id && x.to !== id);
  for (const r of [g.cap, g.offer, g.swept, g.mapSeen, g.own, g.nameOk, g.agreed, g.monthly, g.sched, g.tz, g.changes, g.steps?.off, g.steps?.back]) if (r) delete r[id];
}

/* ---------- Connect, between two members ---------- */

/** The bell line's id for a request, from the asker's public id. */
export const askBellId = (byPub: string) => `connect-ask:${byPub}`;
/** The two connected on Merlin: one asked and the other said yes. */
export const connectedPairs = (g: { connects?: ConnectAsk[] } | null | undefined): ConnectAsk[] => (g?.connects ?? []).filter((x) => !!x.yes);
/**
 * What `by` asked `to`, as `by` may know it: a yes, or still waiting. A "Not now" reads as waiting, and one that would have been
 * taken back by a block, by hiding or by closing an account reads as never asked, exactly like a request nobody answered.
 */
export const askOf = (g: { connects?: ConnectAsk[] } | null | undefined, by: string, to: string): ConnectAsk | undefined => (g?.connects ?? []).find((x) => x.by === by && x.to === to && !x.off);
/** Everyone `by` asked who hasn't said yes, newest first ("Request sent"). A "Not now" is among them and must never be told apart. */
export const asksBy = (g: { connects?: ConnectAsk[] } | null | undefined, by: string): Pick<ConnectAsk, "by" | "to" | "at">[] =>
  (g?.connects ?? []).filter((x) => x.by === by && !x.yes && !x.off).sort((a, b) => b.at.localeCompare(a.at)).map((x) => ({ by: x.by, to: x.to, at: x.at }));
/** Requests waiting for this member's answer, newest first. */
export const asksTo = (g: { connects?: ConnectAsk[] } | null | undefined, id: string): ConnectAsk[] =>
  (g?.connects ?? []).filter((x) => x.to === id && !x.yes && !x.no).sort((a, b) => b.at.localeCompare(a.at));
/** How long a request that got no yes counts toward the open ones. A "Not now" counts like one with no answer, so the limit gives nothing away. */
export const ASK_DAYS = 90;
export function askRoom(g: { connects?: ConnectAsk[] } | null | undefined, by: string, nowMs: number, max: { perDay: number; open: number }): "day" | "open" | null {
  const mine = (g?.connects ?? []).filter((x) => x.by === by && !x.off);
  if (mine.filter((x) => nowMs - Date.parse(x.at) < DAY).length >= max.perDay) return "day";
  return mine.filter((x) => !x.yes && nowMs - Date.parse(x.at) < ASK_DAYS * DAY).length >= max.open ? "open" : null;
}
/**
 * A block, hiding or closing an account takes back what waits for this member's answer or theirs (with `other`, only between
 * the two), with its bell line. A yes stays. A "Not now" stays too, marked `off`: gone for whoever asked, as a waiting one is,
 * and still never asked again of the one who said it. `pub` turns a member's id into the public one.
 */
export function dropAsks(d: { grow?: GrowState; inbox?: Record<string, { id: string }[]> }, id: string, pub: (id: string) => string, other?: string): void {
  const g = d.grow;
  if (!g?.connects) return;
  g.connects = g.connects.filter((x) => {
    if (x.yes || (x.by !== id && x.to !== id) || (other && x.by !== other && x.to !== other)) return true;
    if (x.no) return (x.off = true);
    dropAskBell(d, x.to, pub(x.by));
    return false;
  });
}
export function dropAskBell(d: { inbox?: Record<string, { id: string }[]> }, to: string, byPub: string): void {
  if (d.inbox?.[to]) d.inbox[to] = d.inbox[to].filter((e) => e.id !== askBellId(byPub));
}

/* ---------- the cap ---------- */

/** The sends still inside the window. */
export const capWindow = (list: string[] | undefined, nowMs: number) => (list ?? []).filter((t) => nowMs - Date.parse(t) < CAP_DAYS * DAY);
/** How many more of Merlin's own emails this key may get now. */
export const capRoom = (g: Pick<GrowState, "cap">, key: string, nowMs: number) => Math.max(0, CAP_MAX - capWindow(g.cap[key], nowMs).length);
/** Take one place under the cap: false (and nothing kept) when the window is full. */
export function capTake(g: Pick<GrowState, "cap">, key: string, nowMs: number): boolean {
  const list = capWindow(g.cap[key], nowMs);
  if (list.length >= CAP_MAX) {
    g.cap[key] = list;
    return false;
  }
  g.cap[key] = [...list, new Date(nowMs).toISOString()];
  return true;
}
/** Give a place back: the email didn't go out after all. */
export function capGive(g: Pick<GrowState, "cap">, key: string, at: string): void {
  const list = g.cap[key] ?? [];
  const i = list.lastIndexOf(at);
  if (i >= 0) g.cap[key] = [...list.slice(0, i), ...list.slice(i + 1)];
}

/** Why a member gets no capped email, or null when one may go (the cap itself is checked apart). */
export type GateStop = "closed" | "hidden" | "test" | "off" | "no-address";
export function memberGate(m: { email?: string | null; closed?: boolean; hidden?: boolean; test?: boolean; off?: boolean }): GateStop | null {
  if (m.closed) return "closed";
  if (m.test) return "test";
  if (m.hidden) return "hidden";
  if (m.off) return "off";
  if (!/@/.test(m.email ?? "")) return "no-address";
  return null;
}

/* ---------- invites: open, reminded, closed ---------- */

export const expOf = (atIso: string) => Date.parse(atIso) + INVITE_OPEN_DAYS * DAY;
export type InviteStage = "queued" | "open" | "joined" | "closed";
export function inviteStage(inv: MailInvite, nowMs: number): InviteStage {
  if (inv.joined) return "joined";
  if (inv.closed || nowMs >= expOf(inv.at)) return "closed";
  if (inv.queued) return "queued";
  return "open";
}
/** The one reminder is due: the email went out, they haven't joined, it is day REMIND_DAY or later and the link is still open. */
export const remindDue = (inv: MailInvite, nowMs: number) =>
  !!inv.sent && !inv.self && !inv.collab && !inv.wrong && !inv.reminded && !inv.joined && !inv.closed && nowMs >= Date.parse(inv.at) + REMIND_DAY * DAY && nowMs < expOf(inv.at);
/** The link closes on day 8: it was open INVITE_OPEN_DAYS days and they didn't join. */
export const closeDue = (inv: MailInvite, nowMs: number) => !inv.closed && !inv.joined && nowMs >= expOf(inv.at);
/** Invites a member made from one path in the last 24 hours (queued ones count: the member asked for them). */
export const madeToday = (list: MailInvite[], by: string, src: MailInvite["src"], nowMs: number) => list.filter((x) => x.by === by && x.src === src && nowMs - Date.parse(x.at) < DAY).length;
/** Emails that went out for one path in the last 24 hours, for the queue's room. */
export const sentToday = (list: MailInvite[], by: string, src: MailInvite["src"], nowMs: number) => list.filter((x) => x.by === by && x.src === src && !!x.sent && nowMs - Date.parse(x.sent) < DAY).length;

/* ---------- Flow 1b: who is offered ---------- */

/** A title that says they work as a fractional, interim or part-time leader (lib/google/judge.ts FRACTIONAL_TITLE, the same rule). */
export const FRACTIONAL_TITLE = /\b(fractional|interim|part[- ]time (cfo|cmo|cro|coo|cto|ciso|cpo|chro|exec\w*|leader|vp|head))\b/i;
export const looksFractional = (title: string | null | undefined) => FRACTIONAL_TITLE.test(String(title ?? ""));

/** One person from the member's own contacts, as the server reads them. Only the member ever sees this. */
export interface RawContact {
  email: string | null;
  name: string | null;
  title: string | null;
  src: "google" | "linkedin" | "csv";
  /** They hold a seat on Merlin: the company's name when the member may see it, else "" (described as "on Merlin"). */
  seatAt?: string | null;
  /** Known to be in California or outside the United States: never emailed. */
  away?: boolean;
}

/** Someone offered on the invite screen (lib/growCandidates.ts): `id` names them for this member alone; the address never leaves the server. */
export type { Candidate } from "./growCandidates";

const EMAIL_RE = /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i;
export const cleanEmail = (v: unknown) => {
  const e = String(v ?? "").trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
};
export const initialsOf = initials;

/**
 * Who the invite screen offers from raw contacts (the server reads more sources: lib/growMine.ts, lib/growCandidates.ts):
 * people who look like fractionals (lib/fractionalSignals.ts: the title, a seat on Merlin, a fractional firm's address),
 * with an address, and none of: the member, a member already, someone invited recently (`invitedRecently`), someone this
 * member invited (`invitedByMe`), someone who asked Merlin not to email, someone known to be in California or outside the
 * US, a test account. One row a person, strongest first. Nothing is picked here: the screen starts with no box ticked.
 */
export function pickCandidates(
  raw: RawContact[],
  o: { self: string; idOf: (email: string) => string; isMember: (email: string) => boolean; invitedRecently: (email: string) => boolean; invitedByMe: (email: string) => boolean; noMail: (email: string) => boolean; isTest: (name: string, email: string) => boolean },
): Candidate[] {
  const people: SourcePerson[] = raw.map((r) => {
    const email = cleanEmail(r.email);
    const seat = r.seatAt !== undefined && r.seatAt !== null;
    return {
      src: r.src === "google" ? "contacts" : r.src,
      name: r.name,
      email,
      title: r.title,
      away: !!r.away,
      member: email && o.isMember(email) ? `e:${email}` : null,
      record: seat && email ? { key: `s:${email}`, why: r.seatAt ? `Held a seat at ${r.seatAt}` : "Holds a seat on Merlin" } : null,
    };
  });
  const merged = mergePeople(people, { self: o.self, nowMs: Date.now() }).filter((m) => !!m.email);
  return rankCandidates(merged, {
    idOf: (key) => o.idOf(merged.find((m) => m.key === key)?.email ?? key),
    invited: (m) => o.invitedRecently(m.email!) || o.invitedByMe(m.email!),
    optedOut: (m) => o.noMail(m.email!),
    isTest: (name, email) => o.isTest(name, email ?? ""),
  }).people.map((c) => ({ ...c, who: null }));
}

/* ---------- the words ---------- */

const flat = (v: unknown) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const firstOf = (name: string) => firstOrFormer(flat(name), "They");
const an = (w: string) => (/^[aeiou]/i.test(w) && !/^(one|use|uni)/i.test(w) ? "an" : "a");
const num = (n: number) => n.toLocaleString("en-US");

/** "sales", "finance", "RevOps": a function as it reads inside a sentence. */
export function fnWords(fn: string | null | undefined): string | null {
  const f = flat(fn);
  if (!f || f === "Other") return null;
  if (f === "AI GTM") return "AI go-to-market";
  return /[A-Z]/.test(f.slice(1)) ? f : f.toLowerCase();
}

/** Why the invitee would want to hear from this inviter, in the order the owner set. */
export type InviteReason = { k: "seat"; co: string } | { k: "client"; ind: string } | { k: "type"; clients: string };
export function inviteReason(o: { sharedCos: string[]; sharedInd: string[]; clients: string | null }): InviteReason | null {
  const co = o.sharedCos.map(flat).find(Boolean);
  if (co) return { k: "seat", co };
  const ind = o.sharedInd.map(flat).find(Boolean);
  if (ind) return { k: "client", ind };
  const cl = flat(o.clients);
  return cl ? { k: "type", clients: cl } : null;
}

export interface FavorIn {
  /** The inviter's name as the invitee will see it, and first name. */
  inviter: string;
  title: string | null;
  /** "SaaS companies of 51–200 people in the US" (lib/partners.ts clientKinds), or null. */
  clients: string | null;
  /** The invitee's function, when Merlin knows it. */
  theirFn: string | null;
  reason: InviteReason | null;
  /** The invitee's first name, when known. */
  first?: string | null;
  bonus: number;
}

/**
 * The invite as a favor: the subject (the headline too), who it is from, and the one line under the headline, and the
 * note the member copies when Merlin has no address.
 */
export function favorWords(o: FavorIn) {
  const who = flat(o.inviter) || "A fractional";
  const first = firstOf(who);
  const title = flat(o.title);
  const need = fnWords(o.theirFn);
  const needs = need ? `needs ${need} leadership` : "needs someone like you";
  const clients = o.reason?.k === "type" ? null : flat(o.clients) || null;
  const subject = `${first} wants to be able to send you work`;
  const reason = !o.reason ? null : o.reason.k === "seat" ? `You both held seats at companies like ${o.reason.co}.` : o.reason.k === "client" ? `You both work with ${o.reason.ind} companies.` : `${first} works with ${o.reason.clients}.`;
  // The one line under the headline: why these two, else who the inviter works with, else nothing (owner, Dec 22, 2026).
  const line = reason ?? (clients ? `${first} works with ${clients}.` : null);
  const mine = !o.reason ? null : o.reason.k === "seat" ? `We both held seats at ${o.reason.co}.` : o.reason.k === "client" ? `We both work with ${o.reason.ind} companies.` : null;
  const hi = o.first ? `Hi ${firstOf(o.first)},` : "Hi,";
  const iWork = o.reason?.k === "type" ? `I work with ${o.reason.clients} and want` : clients ? `I work with ${clients} and want` : "I want";
  const note = [hi, `I added you as a referral partner on Merlin. ${iWork} to be able to send you work ${o.reason?.k === "type" || clients ? `when one of them ${needs}` : `when one of my clients ${needs}`}.`, mine, `Join with my link and finish set-up, and we both get ${o.bonus} credits. The link is open for ${INVITE_OPEN_DAYS} days.`]
    .filter(Boolean)
    .join(" ");
  return { subject, who, title, line, note, from: `${who} via Merlin` };
}

/** The reminder on day REMIND_DAY: the day it closes, and the same favor. */
export function remindWords(o: { inviter: string; daysLeft: number }) {
  const first = firstOf(o.inviter);
  const left = Math.max(1, o.daysLeft);
  return { subject: `${first}'s invite closes in ${left} ${left === 1 ? "day" : "days"}`, line: `${first} wants to be able to send you work.` };
}

/**
 * What the invite's link says once it closed. `inviter`: their name, or nothing when Merlin can't name them
 * (they left): then it is "the person who invited you", never a first name cut from those words.
 * `credit`: the line under the button, about who gets the credits.
 */
export const closedWords = (inviter?: string | null) => {
  const name = flat(inviter ?? "");
  const who = name ? firstOf(name) : "the person who invited you";
  return {
    head: "This invite has closed",
    lead: `Invites are open for ${INVITE_OPEN_DAYS} days. Ask ${who} for a new one.`,
    credit: `You can still join on your own. ${name ? firstOf(name) : "The person who invited you"} only gets the credits from a new invite.`,
  };
};

/** The join address an open invite leads to, with the invitee's own email for the join form (?join=, app/landing/JoinForm.tsx) when the invite was emailed to one. */
export function withJoinEmail(path: string, email?: string | null): string {
  const e = (email ?? "").trim();
  if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || !path.startsWith("/")) return path;
  const [rest, hash = ""] = path.split("#");
  if (/[?&]join=/.test(rest)) return path;
  return `${rest}${rest.includes("?") ? "&" : "?"}join=${encodeURIComponent(e)}${hash ? `#${hash}` : ""}`;
}

/** The invite's id on the page its link opens (RN_LANDING, lib/grow.ts inviteFace): `iv=`. */
export function withInviteId(path: string, id: string): string {
  if (!path.startsWith("/")) return path;
  const [rest, hash = ""] = path.split("#");
  return `${rest}${rest.includes("?") ? "&" : "?"}iv=${encodeURIComponent(id)}${hash ? `#${hash}` : ""}`;
}

/** The one line under the invite screen's button: what Merlin will do with the people picked (the member's tap is the consent). */
export const INVITE_CONSENT = "Merlin emails only the people you pick, once, with one reminder.";

/** The invite screen's button: "Invite all 14", or "Invite 3" once boxes are ticked. */
export const inviteButton = (all: number, picked: number) => (picked ? `Invite ${num(picked)}` : `Invite all ${num(all)}`);
/** After the send: "14 invites sent", and the ones that wait for tomorrow. */
export function sentWords(sent: number, waiting: number): { head: string; more: string | null } {
  return {
    head: `${num(sent)} ${sent === 1 ? "invite" : "invites"} sent`,
    more: waiting ? `More tomorrow. The other ${num(waiting)} ${waiting === 1 ? "goes" : "go"} out then, up to ${MANY_DAILY} a day.` : null,
  };
}

/** The line above the invite screen's button when not everyone fits today: "Merlin sends 50 today. More tomorrow." */
export function roomWords(room: number, want: number): string | null {
  if (room <= 0) return `You sent ${MANY_DAILY} today. You can send more tomorrow.`;
  return want > room ? `Merlin sends ${num(room)} today and the rest tomorrow.` : null;
}

/* ---------- Flow 2: you already know each other ---------- */

/** One side of a mutual pair, as the reason reads it. */
export interface KnownSide {
  first: string;
  fn: string | null;
  /** Companies they held seats at (internal ids) and the name each may be shown by to the other side (null: not named). */
  seats: { id: string; name: string | null }[];
  industries: string[];
  /** Companies on their list (pipeline and follows), internal ids. Counted, never named. */
  targets: string[];
}

/**
 * The reason line, as `me` reads it about `them`, in the owner's order: a past company they share,
 * the same kind of client (and their functions when they differ), different functions serving the
 * same companies. Null: no real reason, so nothing is sent or shown.
 */
export function knownReason(me: KnownSide, them: KnownSide): string | null {
  const mine = new Set(me.seats.map((x) => x.id));
  const co = them.seats.find((x) => mine.has(x.id) && !!x.name && !!me.seats.find((y) => y.id === x.id)?.name);
  if (co) return `You both held seats at ${co.name}.`;
  const myFn = fnWords(me.fn);
  const theirFn = fnWords(them.fn);
  const fns = myFn && theirFn && myFn !== theirFn ? ` ${them.first} leads ${theirFn} and you lead ${myFn}.` : "";
  const ind = me.industries.find((i) => them.industries.includes(i));
  if (ind) return `You both work with ${ind} companies.${fns}`;
  if (fns) {
    const t = new Set(me.targets);
    const both = new Set(them.targets.filter((x) => t.has(x))).size;
    if (both) return `${num(both)} ${both === 1 ? "company on your list is" : "companies on your list are"} on ${them.first}'s too.${fns}`;
  }
  return null;
}

export function knownWords(o: { name: string; title: string | null; justJoined: boolean; reason: string }) {
  const name = flat(o.name);
  const first = firstOf(name);
  return {
    subject: `You and ${first} know each other`,
    joined: `${name} ${o.justJoined ? "just joined Merlin" : "is on Merlin"}.`,
    reason: o.reason,
    hi: "Say hi",
    bell: `You and ${first} already know each other`,
  };
}

/* ---------- your map ---------- */

export type KnowWhy = "mutual" | "invited" | "partner" | "asked";
export const KNOW_WORDS: Record<KnowWhy, string> = { mutual: "In both your contacts", invited: "Joined from your invite", partner: "Referral partner", asked: "Connected on Merlin" };

/** Companies the map lists, at most (strongest first); every count is over all of them. */
export const MAP_COS_MAX = 200;
/** The strongest warm paths My Network shows (owner, 2026-12-11): the rest are on Warm Paths, behind See all. */
export const STRONG_MAX = 5;
/** How a fractional opens a Connected on Merlin path: they held a seat there, or they are the member's contact there. */
export const linkHow = (seated: boolean, now = false) => (now ? "who works there now" : seated ? "who worked there" : "who may know someone there");
/** People the map offers to invite ("Invite Pat to make this path stronger"), at most. */
export const NUDGE_MAX = 12;

/** A fractional the member is connected with on Merlin (lib/paths/links.ts), as the map reads them. */
export interface MapFrIn {
  id: string;
  name: string;
  title: string;
  why: KnowWhy;
  /** When the member came to know them on Merlin (the pair found, the join, the first lead or team). */
  since: string;
  /** They turned on "Let fractionals I'm connected with see where I can help". */
  shares?: boolean;
  /** The member has been in touch with them (lib/outreachStory.ts peerTieOf): "Catch up with", else "Say hello to". */
  met?: boolean;
}
/** One company with a warm path (lib/paths/layers.ts), as the member may see it. */
export interface MapCoIn {
  id: string;
  /** Null: locked for the member, described by `about` and never named. */
  name: string | null;
  about: string;
  target: boolean;
  layer: WarmLayer;
  /** Layer 2: the fractionals (public ids) the member is connected with who open it. */
  via: string[];
  /** At a company still locked to the member `via` is empty (nobody is joined to a locked company): how many there are, for the count of ways. */
  viaN?: number;
  /** Of `via`, those who hold or held a seat there themselves (public ids): "who worked there". Else they are the contact. */
  seated?: string[];
  /** Of `seated`, those in a seat there now: caught up with, never asked for an introduction. */
  now?: string[];
  /** Of `seated`, those whose seat has no dates on file (lib/seatNow.ts): past in the words, and still never asked. */
  undated?: string[];
  /** Layer 3: connected fractionals (public ids) who can reach someone there. Never who. */
  sight: string[];
  /** People the member knows there from their own sources: a count, never who here. */
  know: number;
  /** Everyone counted once (CoLayer.people): a contact who is also a connected fractional is one person. `ask`: all but a connection never in touch. */
  people?: number;
  ask?: number;
  /** When its strongest way opened (ISO), or null. */
  since: string | null;
  /**
   * DATA-9: how well it fits the member's ideal client, for ordering only (lib/idealClient.ts fitOrder), and whether its
   * size is on file and outside the ideal client's. Never shown. Without them the list orders as before.
   */
  fit?: number;
  sizeMiss?: boolean;
  /** The member's best tie on this path (lib/paths/tieLabel.ts), or none on file. */
  tie?: MapTie | null;
}
/**
 * The member's best tie on a path: its label, the day of its last contact and its one line ("3 LinkedIn messages, last
 * October 2020"). `via`: the connected fractional it is with (public id), when it is one; `key`: the member's own key for
 * the contact it is with, at a company they can see. Never a name here.
 */
export interface MapTie {
  label: TieLabel;
  last: string | null;
  line: string | null;
  via?: string | null;
  key?: string | null;
}
export interface MapFr {
  id: string;
  name: string;
  initials: string;
  title: string;
  why: string;
  isNew: boolean;
  /** The member has been in touch with them. */
  met?: boolean;
  /** Companies they open (layer 2, public ids). */
  cos: string[];
  /** Companies they can reach someone at and show the member (layer 3): a count. */
  sees: number;
}
export interface MapCo {
  id: string;
  name: string | null;
  about: string;
  locked: boolean;
  layer: WarmLayer;
  /** People to ask, each once: fractionals who open it, connected fractionals who can reach someone there, and people the member knows there. */
  ways: number;
  /** Of them, everyone but a connection never in touch (lib/paths/tieWords.ts). */
  ask?: number;
  isNew: boolean;
  target: boolean;
  /** The fractionals who open it (their ids). */
  via: string[];
  /** Of `via`, those who held a seat there (their ids). */
  seated: string[];
  /** Of `seated`, those in a seat there now (their ids). */
  now?: string[];
  /** Of `seated`, those whose seat has no dates on file (lib/seatNow.ts): past in the words, and still never asked. */
  undated?: string[];
  /** Connected fractionals who can reach someone there (their ids). */
  sight: string[];
  know: number;
  /** The member's best tie on this path, or null. */
  tie: MapTie | null;
}
/** Someone the member knows at a company on the map, not on Merlin yet: invite them and the path gets stronger. `id` names them for this member alone. */
export interface MapNudge {
  id: string;
  first: string;
  /** The company (public id) they are a way into. */
  co: string;
}
/** Warm paths, the one number (lib/paths/types.ts WarmLayerCounts), with the map's own counts beside it. */
export interface MapCounts {
  fractionals: number;
  paths: number;
  twoWays: number;
  newWeek: number;
  newFr: number;
  known: number;
  linked: number;
  sight: number;
  held: number;
  /** Of `paths`, companies reached through someone the member has been in touch with (WarmLayerCounts.touch). */
  touch?: number;
}
export interface GrowMap {
  frs: MapFr[];
  cos: MapCo[];
  counts: MapCounts;
  nudges: MapNudge[];
  /** Companies with a warm path not listed here (past MAP_COS_MAX): counted above. */
  more: number;
}

const LAYER_RANK: Record<WarmLayer, number> = { 2: 3, 1: 2, 3: 1 };

/**
 * The map: every company with a warm path, at its strongest layer (lib/paths/layers.ts), and the fractionals the
 * member is connected with. Never a company the member holds a seat at. A company is new when its way opened in the
 * last NEW_DAYS days (a connection's date, or a seat's); a fractional is new when the member came to know them on
 * Merlin in that time. Counts are over every company, `held` (locked, from the member's own files) included; the
 * list holds the strongest MAP_COS_MAX. A fractional who leaves Merlin is not passed in, and their companies go too.
 */
export function buildMap(frsIn: MapFrIn[], cosIn: MapCoIn[], own: Set<string>, held: number, nowMs: number, nudges: MapNudge[] = [], heldTouch = 0): GrowMap {
  const fresh = (iso: string | null | undefined) => !!iso && nowMs - Date.parse(iso) < NEW_DAYS * DAY && Date.parse(iso) <= nowMs + DAY;
  const all: MapCo[] = cosIn
    .filter((c) => !own.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, about: c.about, locked: !c.name, layer: c.layer, ways: c.people ?? (c.viaN ?? new Set(c.via).size) + c.sight.filter((m) => !c.via.includes(m)).length + c.know, ...(c.ask === undefined ? {} : { ask: c.ask }), isNew: c.layer !== 1 && fresh(c.since), target: c.target, via: c.via, seated: c.seated ?? [], ...(c.now?.length ? { now: c.now } : {}), ...(c.undated?.length ? { undated: c.undated } : {}), sight: c.sight, know: c.know, tie: c.tie ?? null }));
  // Owner decision 2026-12-14: a tie with contact this year (Strong or Warm, lib/paths/tieLabel.ts) first, so a tie
  // last touched six years ago never sits above one from this year at a company of similar fit. Then, as decided
  // 2026-12-11 (My Network's strongest warm paths): by the strength of the path, Connected on Merlin, then You know
  // them, then Their line of sight; within a layer by fit (DATA-9: a company outside the ideal client's size last);
  // then the tie's label; then how many ways in. Never by the number of people known there alone, which put the
  // biggest companies first.
  const fitOf = new Map(cosIn.map((c) => [c.id, { fit: c.fit ?? 0, miss: !!c.sizeMiss }]));
  const fitCmp = (a: MapCo, b: MapCo) => Number(fitOf.get(a.id)?.miss ?? false) - Number(fitOf.get(b.id)?.miss ?? false) || (fitOf.get(b.id)?.fit ?? 0) - (fitOf.get(a.id)?.fit ?? 0);
  const fresh1 = (c: MapCo) => Number(isFresh(c.tie?.label));
  all.sort((a, b) => fresh1(b) - fresh1(a) || LAYER_RANK[b.layer] - LAYER_RANK[a.layer] || fitCmp(a, b) || tieRank(a.tie?.label) - tieRank(b.tie?.label) || b.ways - a.ways || Number(b.isNew) - Number(a.isNew) || Number(b.target) - Number(a.target) || (a.name ?? a.about).localeCompare(b.name ?? b.about) || a.id.localeCompare(b.id));
  const frs: MapFr[] = frsIn.map((f) => ({
    id: f.id,
    name: f.name,
    initials: initialsOf(f.name),
    title: f.title,
    why: KNOW_WORDS[f.why],
    isNew: fresh(f.since),
    ...(f.met ? { met: true } : {}),
    cos: all.filter((c) => c.layer === 2 && c.via.includes(f.id)).map((c) => c.id),
    sees: all.filter((c) => c.sight.includes(f.id)).length,
  }));
  frs.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.cos.length - a.cos.length || a.name.localeCompare(b.name));
  const n = (l: WarmLayer) => all.filter((c) => c.layer === l).length;
  const heldN = Math.max(0, Math.floor(held) || 0);
  const cos = all.slice(0, MAP_COS_MAX);
  const listed = new Set(cos.map((c) => c.id));
  return {
    frs,
    cos,
    counts: { fractionals: frs.length, paths: all.length + heldN, twoWays: all.filter((c) => c.ways >= 2).length, newWeek: all.filter((c) => c.isNew).length, newFr: frs.filter((f) => f.isNew).length, known: n(1), linked: n(2), sight: n(3), held: heldN, touch: all.filter((c) => (c.ask ?? 0) > 0).length + Math.min(heldN, Math.max(0, heldTouch)) },
    nudges: nudges.filter((x) => listed.has(x.co)).slice(0, NUDGE_MAX),
    more: all.length - cos.length,
  };
}

/** "SaaS, 51–200 people": a locked company, described and never named. */
export function lockedAbout(industry: string | null | undefined, employees: string | null | undefined): string {
  const i = flat(industry);
  const e = flat(employees);
  return i && e ? `${i}, ${e} people` : i ? `${i} company` : e ? `Company of ${e} people` : "A company on Merlin";
}

/**
 * The warm paths by layer, in a line, only the layers with any: "25 through someone you know, 12 through a fractional
 * on Merlin, 3 in a fractional's line of sight". Each number is warm paths (companies), said as such: never a bare
 * "712 you know" beside "0 fractionals you know" on Home's tile (owner screenshot audit, 2026-12-11), where the two read
 * as one count that disagreed. Held ones count as known.
 */
export function layerLine(c: Partial<Pick<MapCounts, "known" | "linked" | "sight" | "held">> | null | undefined): string | null {
  const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const known = whole(c?.known) + whole(c?.held);
  const parts = [known ? `${num(known)} through your contacts and connections` : "", whole(c?.linked) ? `${num(whole(c?.linked))} through a fractional on Merlin` : "", whole(c?.sight) ? `${num(whole(c?.sight))} in a fractional's line of sight` : ""].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/** The words for each layer on a company, on the map and the company's Ways in. */
export const LAYER_SAY: Record<WarmLayer, { head: string; short: string }> = {
  1: { head: LAYER_WORDS[1], short: "You have a connection there" },
  2: { head: LAYER_WORDS[2], short: "Through a fractional you're connected with" },
  3: { head: LAYER_WORDS[3], short: "A fractional you're connected with can reach someone there" },
};
/** Layer 3, on a company: "<First> can reach someone at this company", and the next step. Never who. */
export const sightWords = (first: string) => ({ line: `${firstOf(first)} can reach someone at this company`, ask: `Ask ${firstOf(first)} for an intro` });
/** The note the member reads before sending the ask (Messages; nothing sends without their tap). Says the company only as the member may see it. */
export function sightAsk(first: string, company: string | null, about: string): string {
  const where = company ?? (about === "A company on Merlin" ? "a company I'm looking at" : `a company I'm looking at (${about})`);
  return `Hi ${firstOf(first)}, Merlin shows you can reach someone at ${where}. Would you be open to introducing me?`;
}
/** My Network's strongest warm paths: the first STRONG_MAX of the map's list (buildMap's order), never empty slots. */
export const strongest = <T>(cos: readonly T[]): T[] => cos.slice(0, STRONG_MAX);
/** The button under them, to Warm Paths: the one warm-paths number (lib/paths/layers.ts). */
export const seeAllWords = (paths: number) => (paths === 1 ? "See who to ask" : `See all ${num(paths)} companies`);
/** The drawing's heading beside them: "Your top five, at a glance". */
export const topWords = (k: number) => (k <= 1 ? "Your strongest path, at a glance" : `Your top ${["two", "three", "four", "five"][Math.min(k, 5) - 2]}, at a glance`);
/** Layer 2, on a company: the note to the fractional the member is connected with there (Messages; sent only on their tap). */
export function linkAsk(first: string, company: string | null, about: string): string {
  const where = company ?? (about === "A company on Merlin" ? "a company I'm looking at" : `a company I'm looking at (${about})`);
  return `Hi ${firstOf(first)}, Merlin shows you know ${where}. Would you be open to introducing me to the decision maker there?`;
}
/** Layer 1, someone not on Merlin yet: "Invite Pat to make this path stronger". */
export const nudgeWords = (first: string) => `Invite ${firstOf(first)} to make this path stronger`;
/** The map's one line about layer 3 and the setting behind it, in the legend beside "Their line of sight" (12 words at most: a card's lines are short). */
export const SIGHT_MAP_LINE = "Fractionals turn this on in Settings. It doesn't show who they know.";

/**
 * Who each count of fractionals counts, named exactly (QA retest, Dec 17, 2026: "You know 19" in the directory beside
 * "2 fractionals you know on Merlin" on Warm Paths read as one group counted twice). Three groups, three names:
 *   connected   Warm Paths and the map: members linked with the member both ways (lib/paths/links.ts linksOf).
 *   contacts    the Fractionals directory's view: anyone on its list found in the member's own contacts or messages,
 *               on Merlin or not (lib/peers.ts viewOf know).
 *   notOnMerlin the invite dialog: everyone in the member's own sources who looks like a fractional and isn't on Merlin yet.
 */
export const connectedWords = (n: number) => (n === 1 ? "fractional connected with you" : "fractionals connected with you");
export const CONTACTS_VIEW = "In your contacts";
export const contactsViewLine = (n: number) => `${num(n)} ${n === 1 ? "fractional here is" : "fractionals here are"} in your contacts. Only you see this view.`;
export const notOnMerlinWords = (n: number) => (n === 1 ? "1 fractional in your contacts isn't on Merlin yet." : `${num(n)} fractionals in your contacts aren't on Merlin yet.`);

/** Home's tile. */
export const tileWords = (c: Pick<MapCounts, "fractionals" | "paths" | "newWeek"> & Partial<Pick<MapCounts, "known" | "linked" | "sight" | "held" | "touch">>) => ({
  head: "Your map",
  why: `${COLD_STOP} Go in warm through fractionals you know.`,
  // The fractionals the member is connected with here (connectedWords). The ones they know who are not on Merlin yet are the invite list's (QA audit DATA-6).
  fr: connectedWords(c.fractionals),
  paths: c.paths === 1 ? "company through your connections" : "companies through your connections",
  week: c.newWeek ? `+${num(c.newWeek)} this week` : null,
  layers: layerLine(c),
  line: `You're connected with ${num(c.fractionals)} ${c.fractionals === 1 ? "fractional" : "fractionals"}. ${introsAt({ n: c.paths, touch: c.touch })}.${c.newWeek ? ` ${num(c.newWeek)} ${c.newWeek === 1 ? "is" : "are"} new this week.` : ""}`,
});

/**
 * Home's "Your map" card (owner, Dec 16, 2026: show the payoff and the next move, not stats). One headline that states a
 * fact with the member's own numbers, at most one line of 12 words or fewer, then the strongest fractionals they know
 * as faces with "Build your network", and the sources that would find more. Never a whole-dataset total. `known`: fractionals
 * found in the member's own sources plus those they are connected with on Merlin; `onMerlin`: of those, members.
 */
export interface MapCardIn {
  known: number;
  onMerlin: number;
  /** Targets (pipeline or followed) with a warm path. */
  targets: number;
  /** Fractionals offered for an invite. */
  offered: number;
  /** The member has any source at all (LinkedIn file, Google, a contacts file, Granola, Claude or ChatGPT). */
  sources: boolean;
  /** The faces the card shows (at most MAP_FACES): the line names them as the people to invite. Absent: offered, capped. */
  faces?: number;
}
export const MAP_FACES = 5;
export const MAP_INVITE = "Build your network";
/** The target chips the card shows before "+N" (owner, Dec 19, 2026: never a count the chips contradict). */
export const MAP_TARGET_CHIPS = 3;
/** The strongest fractionals the faces rotate among. */
export const MAP_FACE_POOL = 15;
/**
 * The card changes at least every MAP_WINDOW_DAYS (owner, Dec 19, 2026: "These companies have not changed in a week and I
 * log on every day. At min this should update every 2 days"). A company with a signal in the last MAP_FRESH_DAYS comes first.
 */
export const MAP_WINDOW_DAYS = 2;
export const MAP_FRESH_DAYS = 2;
/** The window a moment is in: floor(UTC day / 2). The same all window long, the next one 2 days on. */
export const mapWindow = (nowMs: number) => Math.floor(Math.floor(nowMs / DAY) / MAP_WINDOW_DAYS);
const hash32 = (x: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 0x01000193) >>> 0;
  return h;
};
/**
 * Up to `n` of `items` for one member in one window. Fresh ones first (their order kept), then the rest rotated: a page of
 * the rest that starts at an offset set by the member and moves on by its own length each window, so with more than `n` to
 * choose from no two windows running show the same set. Fresh ones take at most n - 1 slots, so one slot always rotates.
 * Deterministic: the same member, window and items give the same pick.
 */
export function mapRotate<T>(items: readonly T[], n: number, who: string, win: number, fresh: (x: T) => boolean = () => false): T[] {
  const k = Math.max(0, Math.floor(n) || 0);
  if (!k) return [];
  if (items.length <= k) return [...items];
  const hot = items.filter(fresh);
  const hotN = Math.min(hot.length, k - 1);
  const pool = [...hot.slice(hotN), ...items.filter((x) => !fresh(x))];
  const slots = k - hotN;
  const L = pool.length;
  const start = (hash32(who) + (win % L) * slots) % L;
  return [...hot.slice(0, hotN), ...Array.from({ length: slots }, (_, i) => pool[(start + i) % L])];
}
export function mapCardWords(c: MapCardIn): { tab: string; head: string; line: string | null; invite: string | null } {
  const n = (x: number) => Math.max(0, Math.floor(x) || 0);
  const known = n(c.known);
  const onM = Math.min(n(c.onMerlin), known);
  const t = n(c.targets);
  const offered = n(c.offered);
  const fc = Math.min(c.faces === undefined ? offered : n(c.faces), offered, MAP_FACES);
  // The faces are people to invite (owner, Dec 19, 2026): the line names them as that, with the real counts.
  const inviteThese = fc === 1 ? "Invite this one to Merlin." : `Invite these ${num(fc)} to Merlin.`;
  // Owner, Dec 16, 2026: the button reads "Build your network", never a count. It opens the sheet with the top ones ticked.
  const invite = offered ? MAP_INVITE : null;
  const onLine = onM ? `${num(onM)} ${onM === 1 ? "is" : "are"} on Merlin.` : "None are on Merlin yet.";
  if (!c.sources) return { tab: "Your map", head: "Merlin hasn't seen your network yet.", line: "Add LinkedIn or Google to find the fractionals you know.", invite: null };
  if (!known) return { tab: "Your map", head: "No fractionals in your sources yet.", line: "Add another source below to find more.", invite: null };
  const notYet = known - onM;
  const knowHead = !t && !onM ? `${num(notYet)} ${notYet === 1 ? "fractional you know isn't" : "fractionals you know aren't"} on Merlin yet.` : `You know ${num(known)} ${known === 1 ? "fractional" : "fractionals"}.`;
  if (t) {
    // The on-Merlin count stays in the other headline; here the line names the faces as the people to invite.
    const line = fc ? `${num(known)} ${known === 1 ? "fractional" : "fractionals"} you know. ${inviteThese}` : `${knowHead} ${onLine}`;
    return { tab: "Your map", head: `You have a way in at ${num(t)} of your targets.`, line, invite };
  }
  return { tab: "Your map", head: `${knowHead} ${onLine}`, line: fc ? `${inviteThese} Their clients become your warm paths.` : null, invite };
}
/** The "Find more" row: each source, connected or the button that connects it (2 to 4 words). */
export type FindSource = "linkedin" | "google" | "granola" | "claude";
/** What a member pastes into their connected Claude or ChatGPT so it saves the fractionals they know (save_my_network). */
export const ASK_AGENT_PROMPT = "Using Merlin, save the fractionals I know to my network. Look in my email and what you know about my work. Show me the list before you save it.";
export const FIND_WORDS: Record<FindSource, { name: string; add: string; ask?: string }> = {
  linkedin: { name: "LinkedIn", add: "Add LinkedIn" },
  google: { name: "Google", add: "Connect Google" },
  granola: { name: "Granola", add: "Connect Granola" },
  claude: { name: "Claude or ChatGPT", add: "Connect Claude or ChatGPT", ask: "Ask Claude or ChatGPT" },
};

/**
 * The weekly email's map line: the same counts as Home's tile and the map (buildMap, warm paths' one number), what is
 * new this week first. Null when nothing is new this week: the email then says nothing about the map. Counts are whole
 * numbers; anything else reads as nothing new. The layers are said only when they add up to the warm paths.
 */
export function mapWeekWords(c: (Pick<MapCounts, "fractionals" | "paths" | "newWeek" | "newFr"> & Partial<Pick<MapCounts, "known" | "linked" | "sight" | "held" | "touch">>) | null | undefined): { line: string; cta: string } | null {
  const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const fr = whole(c?.fractionals);
  const paths = whole(c?.paths);
  const newFr = Math.min(whole(c?.newFr), fr);
  const newPaths = Math.min(whole(c?.newWeek), paths);
  if (!newFr && !newPaths) return null;
  const fresh = [newFr ? `+${num(newFr)} ${newFr === 1 ? "fractional" : "fractionals"}` : "", newPaths ? `+${num(newPaths)} ${newPaths === 1 ? "company" : "companies"}` : ""].filter(Boolean).join(", ");
  const sum = whole(c?.known) + whole(c?.held) + whole(c?.linked) + whole(c?.sight);
  const layers = sum === paths ? layerLine(c) : null;
  return {
    line: `You're connected with ${num(fr)} ${fr === 1 ? "fractional" : "fractionals"}. ${introsAt({ n: paths, touch: c?.touch })}${layers ? `: ${layers}` : ""}. New this week: ${fresh}.`,
    cta: "See your map",
  };
}

/**
 * The bell when a fractional the member knows joins (or adds a seat) and their warm paths go through them now: the
 * new ones. Companies the member already reached (`stronger`) are never said as new, and not said at all.
 */
export function mapBellLine(name: string, n: number, onList: number, joined: boolean, stronger = 0): string {
  const lead = joined ? `${flat(name)} joined Merlin.` : `${flat(name)} added a seat.`;
  const fresh = n - Math.min(n, stronger);
  const paths = fresh ? ` You can reach ${num(fresh)} more ${fresh === 1 ? "company" : "companies"} through ${firstOf(name)}.` : "";
  const list = onList ? ` ${num(onList)} ${onList === 1 ? "is" : "are"} on your target list.` : "";
  return `${lead}${paths}${list}`;
}

/* ---------- Health ---------- */

/** Invites members asked Merlin to send or sent themselves: made, emailed, opened (the link), accepted (joined), the rate; mutual pairs found and told. Counts only. */
export function growHealth(g: GrowState | undefined): { made: number; emailed: number; opened: number; accepted: number; rate: number | null; pairs: number; told: number } {
  const list = g?.invites ?? [];
  const accepted = list.filter((x) => x.joined).length;
  return {
    made: list.length,
    emailed: list.filter((x) => x.sent).length,
    opened: list.filter((x) => x.opened).length,
    accepted,
    rate: list.length ? Math.round((accepted / list.length) * 1000) / 10 : null,
    pairs: pairsOf(g).length,
    told: pairsOf(g).filter((p) => p.told).length,
  };
}
