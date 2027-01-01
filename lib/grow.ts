/**
 * Growing through members, the server's half (lib/growCore.ts has the rules and the words):
 *
 *   sendCapped(member, kind, mail)   every one of Merlin's own emails to a member goes through here: the
 *                                    member's switch, hidden or test, then the 3-a-week cap. Past it, nothing
 *                                    is sent and the caller's bell line stands.
 *   GET ?grow=note&who=r:…|&email=…  the invite as a favor, drafted for one person (the member reads it first)
 *   GET ?grow=known&pick=…&via=monthly  the same from the monthly email: the people it showed first
 *   GET ?grow=known                  Invite the fractionals you know: the people offered, nothing picked
 *   GET ?grow=offer                  whether that screen should open by itself (new contacts since last time)
 *   GET ?grow=map | ?grow=tile       Your map, and Home's tile
 *   POST grow.invite                 one invite: Merlin sends it ("<Inviter> via Merlin"), or the member does
 *   POST grow.fix                    "Wrong email?": the same invite again to the right address, once per person
 *   POST grow.inviteMany             the ones the member picked on the invite screen (up to MANY_DAILY a day)
 *   POST grow.connect, connectNo     Connect with a member, on Merlin only (lib/connectAsk.ts)
 *   POST grow.offerSeen              the screen was seen or skipped: it doesn't open by itself again until new contacts
 *   growTick                         the scheduler's look: joins, the day-5 reminders, day-8 closes, the queue,
 *                                    the mutual sweep (Flow 2) and the map's bell
 *
 * Privacy. A member's contacts are read for that member alone. Flow 2 tells two members about each other
 * only when each has the other in their own contacts or connections, and only with a real reason. The map
 * counts fractionals the member knows on Merlin and their seats as the member may see them: a locked
 * company is described, never named. An invitee's address is kept only while their invite is open, then
 * only as a one-way hash. Merlin never emails anyone the member didn't pick.
 */
import { firstOrFormer } from "./formerName";
import { createHash, randomBytes } from "crypto";
import { fitOrder, practiceFit } from "./idealClient";
import { INVITE_BONUS, inviteBonusDue, inviteBonusRef, podHead } from "./day1";
import { ActionError, perform, inviteCode, loadSeed, loadState, memberByToken, normName, podFor, fractionalInternals as F, tableInternals as T, type Member, type Seed, type State } from "./table";
import { emailEnabled, sendEmail, type SendOpts } from "./email";
import { mailUndo, putMail, sendPut, type MailPut } from "./mailOut";
import { notOnce, onceSave } from "./once";
import { publicBase } from "./links";
import { ownTitle } from "./memberName";
import { runSliced } from "./radar/steps";
import { STEP_EVERY, runSync, type Steps } from "./stepping";
import { clientKinds } from "./partners";
import { REFERRAL_BONUS, functionOf } from "./tableFields";
import { looksLikeTestAccount } from "./peersCore";
import type { FractionalRecFull } from "./tableTypes";
import { networkOn, type MemberNetwork } from "./google/types";
import { acceptWords, connectEmail, inviteEmail, knownEmail, podEmail, remindEmail } from "./growMail";
import { connectAskWords, connectDraft, connectLimit, connectStage, connectSubject, connectWhy, type ConnectFrom, type ConnectStage } from "./connectCore";
import { landingOn } from "./landing";
import { connectAct, mayKnow } from "./connectAsk";
import { blockedWith, hiddenMember, isTest, linksOf, madeUp, pairOk } from "./paths/links";
import { warmLayersOf } from "./paths/layers";
import { foundFor, foundReady } from "./paths";
import { tieToPeer } from "./paths/find";
import { contactEvidence, tieCmp, tieView, type TieGrade } from "./paths/tieLabel";
import type { Evidence } from "./paths/rank";
import type { CoLayer } from "./paths/layers";
import { worldOf } from "./paths/world";
import { STARTER_BY } from "./starter/types";
import { inCalifornia, nameMayShow, type PersonPlace } from "./california";
import { matchesQuery, mergePeople, rankCandidates, type Candidate, type Merged, type OwnMail, type Skip } from "./growCandidates";
import { linkedinGo, type LinkedInGo } from "./linkedinLink";
import { memberOfRecord, memberSeen, minePeople, type KnownMember, type MemberSeen, type SourcesHave } from "./growMine";
import {
  CAP_KINDS, MANY_DAILY, ONE_DAILY, REINVITE_DAYS, INVITE_OPEN_DAYS,
  MAP_FACES, MAP_FACE_POOL, MAP_FRESH_DAYS, MAP_TARGET_CHIPS, buildMap, mapRotate, mapWindow, capGive, mapCardWords, capRoom, capTake, cleanEmail, closeDue, expOf, favorWords, fnWords, growOf, initialsOf, inviteReason, inviteStage, knownReason, knownWords, lockedAbout, madeToday, mapBellLine, memberGate, remindDue, sentToday, tileWords,
  type CapKind, type FindSource, type GateStop, type GrowMap, type GrowState, type InviteReason, type KnownSide, type MailInvite, type MapCoIn, type MapFrIn, type MapNudge,
  withInviteId, withJoinEmail, connectSends,
  pairsOf,
} from "./growCore";
import { cadenceOn } from "./cadence/core";
import { siteConnectOn } from "./site/flag";
import { monthlyDue, monthlyFrom, monthlyOn, monthsOf } from "./inviteMonthlyCore";

const DAY = 86_400_000;
const firstOfName = (n: string) => n.split(" ")[0] || "them";
const SIGNED_OUT = "You're signed out. Sign in again.";
const newId = () => randomBytes(12).toString("base64url");
/** A one-way hash of an address: kept in place of the address once an invite closes. */
export const mailKey = (email: string) => createHash("sha256").update(`rn-grow-mail:${email.trim().toLowerCase()}`).digest("hex").slice(0, 32);
/** A one-way hash of a name as Merlin compares names (lib/table.ts normName): a Connect's person, kept without their name. */
export const nameKeyOf = (name: string) => createHash("sha256").update(`rn-grow-name:${normName(name)}`).digest("hex").slice(0, 24);
/** The note Merlin sends when the member left theirs empty: the same draft the sheet opens with. */
/** The member's short note. It names a function only when it is theirs too ("we both work fractional in Marketing"). */
const connectDraftFor = (s: State, me: Member, first: string, fn: string | null, tie?: string | null) => {
  const prof = s.profiles[me.id] ?? {};
  const myFn = prof.function ?? functionOf(prof.title || (me as { title?: string }).title);
  return connectDraft(first, fn && fn === myFn ? fn : null, me.name.split(" ")[0] || null, tie);
};
/**
 * Connect on a seat: the Invite to connect record (State.seatInvites), so a claim of that seat through the member's link
 * connects them (lib/table.ts connectInvite: the conversation with the member's note first, and the invite bonus as
 * always). One per member and seat; a later send keeps the newest note.
 */
function keepSeatInvite(s: State, by: string, seatId: string, at: string, note: string) {
  const list = (s.seatInvites ??= []);
  const had = list.find((x) => x.by === by && x.engagementId === seatId);
  if (had) {
    if (note && !had.claimedBy) had.note = note;
    return;
  }
  list.push({ by, engagementId: seatId, at, ...(note ? { note } : {}) });
}
/** The cap's key for an address that is no member yet. */
const addrKey = (email: string) => `e:${mailKey(email)}`;
const baseUrl = (origin?: string) => (publicBase() || origin || "").replace(/\/+$/, "");

/* ---------- who a member is, for the gates ---------- */

/* madeUp, hiddenMember, isTest and pairOk: lib/paths/links.ts (the paths engine reads them too). */
/** The member's own switch for this email. Alerts, Crystal Ball and signals check their own switches before they get here. */
const offFor = (s: State, id: string, kind: CapKind) => {
  const p = s.profiles[id] ?? {};
  return kind === "digest" ? !!p.digestOff : kind === "joined" ? !!p.messageEmailOff : kind === "known" || kind === "pod" ? !!p.peerEmailOff : kind === "toinvite" ? !!p.peerEmailOff || !!p.inviteMonthlyOff : kind === "podpicks" ? !!p.peerEmailOff || !!p.podPicksOff : false;
};
/** Why this member gets no capped email of this kind now, or null. Reads only. */
export function gateOf(seed: Seed, s: State, memberId: string, kind: CapKind, nowMs: number): GateStop | "cap" | null {
  const m = T.memberIndex(seed, s).byId.get(memberId);
  const stop = memberGate({ email: m?.email, closed: !!s.closures?.[memberId], hidden: hiddenMember(s, memberId), test: isTest(seed, s, memberId), off: offFor(s, memberId, kind) });
  if (stop) return stop;
  return s.grow && capRoom(s.grow, memberId, nowMs) <= 0 ? "cap" : null;
}

/**
 * The one gate for Merlin's own emails to a member (the weekly email, alerts, Crystal Ball, signals, invite
 * joins, Flow 2): their switch, hidden or test, then a place under the cap, taken before the send and given
 * back when the send fails. "sent", or why not. The caller's bell line stands either way. `still`: what must yet be true
 * of the member right before it goes, or "changed" and nothing is sent.
 */
export async function sendCapped(memberId: string, kind: CapKind, mail: { subject: string; text: string; html: string }, opts: SendOpts = {}, nowMs = Date.now(), still?: (seed: Seed, s: State) => boolean): Promise<"sent" | "off" | "cap" | "changed" | GateStop | "failed"> {
  if (!emailEnabled()) return "off";
  if (!CAP_KINDS.includes(kind)) return "failed";
  const got = await T.mutate((s, seed): { to: string; at: string } | { stop: GateStop | "cap" | "changed" } => {
    const stop = gateOf(seed, s, memberId, kind, nowMs);
    if (stop) return { stop };
    if (still && !still(seed, s)) return { stop: "changed" };
    const g = growOf(s);
    if (!capTake(g, memberId, nowMs)) return { stop: "cap" };
    const list = g.cap[memberId];
    return { to: T.memberIndex(seed, s).byId.get(memberId)!.email, at: list[list.length - 1] };
  });
  if ("stop" in got) return got.stop;
  if (still && !still(await loadSeed(), await loadState())) {
    await T.mutate((s) => void capGive(growOf(s), memberId, got.at));
    return "changed";
  }
  const ok = await sendEmail(got.to, mail.subject, mail.text, mail.html, opts).catch(() => false);
  if (!ok) {
    await T.mutate((s) => void capGive(growOf(s), memberId, got.at));
    return "failed";
  }
  return "sent";
}

/* ---------- the inviter and the invitee, for the favor's words ---------- */

/** The member's companies (internal ids) and their names, the seats under their name. */
function seatCosOf(seed: Seed, s: State, memberId: string): Set<string> {
  return T.memberSeatCompanyIds(seed, s, memberId);
}
const coName = (seed: Seed, s: State, id: string) => T.graph(seed, s).companies.get(id)?.name ?? null;
const industryOf = (seed: Seed, s: State, id: string) => {
  const c = T.graph(seed, s).companies.get(id);
  return c ? T.live(c, s, "industry") : null;
};

/** The favor's words for one invitee: the inviter as they will read them, and the reason in the owner's order. */
function favorFor(seed: Seed, s: State, me: Member, them: { first?: string | null; fn: string | null; seatCos: string[] }) {
  const prof = s.profiles[me.id] ?? {};
  // Read only when they have seats to share: the queue's sends have none, and the inviter's own seats, worked out again
  // for every invite inside one change, held every page for seconds when a long queue went out.
  const mine = them.seatCos.length ? seatCosOf(seed, s, me.id) : new Set<string>();
  const shared = them.seatCos.filter((id) => mine.has(id)).map((id) => coName(seed, s, id)).filter((n): n is string => !!n);
  const icpInd = prof.icp?.industries ?? [];
  const theirInd = new Set(them.seatCos.map((id) => industryOf(seed, s, id)).filter((v): v is string => !!v));
  const sharedInd = icpInd.filter((i) => theirInd.has(i));
  const clients = clientKinds(prof.icp ?? null);
  const reason: InviteReason | null = inviteReason({ sharedCos: shared, sharedInd, clients });
  const title = ownTitle(prof) || (me as { title?: string }).title || null;
  return { inviter: me.name, title, clients, theirFn: them.fn, reason, first: them.first ?? null, bonus: REFERRAL_BONUS };
}

/** GET ?grow=note: the favor for one person, drafted for the member to read before anything goes. */
export interface GrowNote {
  name: string | null;
  /** Merlin has an address for them: the member can tap Send. The address itself is never sent back. */
  canSend: boolean;
  /** Why Send isn't offered, when it isn't. */
  why: string | null;
  /** The email as it goes: who from, the subject (its headline too), the member's title by their face, the one line under it. */
  mail: { from: string; subject: string; title: string | null; line: string | null; /** The button, as the email has it. */ cta: string };
  /** The note to copy when the member sends it themselves (their own link goes after it). */
  note: string;
  link: string;
  /** Where "Message on LinkedIn" goes: their profile, or a people search for their name (lib/linkedinLink.ts). */
  linkedin?: LinkedInGo;
  /** Their addresses in the member's own sources, the most recent contact first: only when there are several, to pick from. */
  mails?: OwnMail[];
  /** Addresses in the member's own sources that may be theirs ("pat@" for Pat Lee): asked, never used by themselves. */
  maybe?: string[];
  /**
   * No address anywhere and the member is asked for one: what happens to it. True: it goes on Merlin's record of them, where
   * other members can unlock it, as "Add it" does, and `earns` credits are paid for it now. False: used for this invite only.
   */
  shares?: boolean;
  earns?: number;
  /**
   * A typed address that belongs to someone on Merlin already (the Invite a fractional sheet): who, as this member may
   * see their name, so the sheet offers Connect instead of an invite. Never the address of anyone else.
   */
  member?: MemberSeen;
  /**
   * Connect (a fractional's card or seat, lib/connectCore.ts): this member's state with them, where the address came
   * from (never the address), Merlin asking for one when it has none, why they'd connect, and the email's subject.
   */
  connect?: {
    stage: ConnectStage;
    n: number;
    at: string | null;
    /** Why another send can't go now ("You can send again tomorrow."), or null. */
    limit: string | null;
    from: ConnectFrom | null;
    /** No address anywhere: the sheet asks the member to add one. */
    ask: boolean;
    reason: string | null;
    subject: string;
    first: string;
  };
}

type Target = { name: string | null; email: string | null; /** Where the link the member sends themselves goes. */ path: string; /** Where the emailed link goes, when that is not the same (provenMail). */ mailPath?: string; fn: string | null; seatCos: string[]; tie?: string | null; key?: string; from?: ConnectFrom | null; seats?: string[]; seatId?: string; profile?: string | null; own?: OwnMail[]; maybe?: string[] };

function noteOf(seed: Seed, s: State, me: Member, target: Target, nowMs: number): GrowNote {
  const f = favorFor(seed, s, me, { first: target.name, fn: target.fn, seatCos: target.seatCos });
  const w = favorWords(f);
  const why = !target.email ? null : refuseSend(seed, s, me, target.email, nowMs, target.key);
  // The copied note uses the member's own link, which doesn't close: it says nothing about 7 days.
  // Connect (a person's card): the member's short note (lib/connectCore.ts connectDraft), the one their sheet shows.
  const note = target.key && target.name ? connectDraftFor(s, me, target.name.split(" ")[0] || target.name, target.fn, target.tie) : w.note.replace(/ The link is open for \d+ days\.$/, "");
  const out: GrowNote = {
    name: target.name,
    canSend: !!target.email && emailEnabled() && !why,
    why: !target.email ? null : why ?? (emailEnabled() ? null : "Merlin can't send email right now. Copy the note and link, or open your email."),
    mail: { from: w.from, subject: w.subject, title: w.title || null, line: w.line, cta: acceptWords(me.name) },
    note,
    link: target.path,
    ...(target.name ? { linkedin: linkedinGo({ link: target.profile, name: target.name }) } : {}),
    ...((target.own?.length ?? 0) > 1 ? { mails: target.own } : {}),
    ...(target.maybe?.length ? { maybe: target.maybe } : {}),
  };
  if (target.key) {
    const st = connectStateOf(s, me.id, target.key, nowMs);
    out.connect = {
      ...st,
      from: target.email ? target.from ?? "held" : null,
      ask: !target.email,
      reason: connectReason(seed, s, me, target, true),
      subject: connectSubject(me.name),
      first: (target.name ?? "").split(" ")[0] || "them",
    };
  }
  return out;
}

/** One member's Connect state with one person: their sends, the last, the stage and its limit. */
function connectStateOf(s: State, by: string, key: string, nowMs: number) {
  const c = connectSends(s.grow, by, key);
  const stage = connectStage({ at: c.at, n: c.n, connected: !!c.joined }, nowMs);
  return { stage, n: c.n, at: c.at, limit: connectLimit(stage) };
}

/**
 * Why they'd connect (lib/connectCore.ts connectWhy): seats at the same company, the same function, the same industry.
 * `forMember`: the words the member reads in the preview, where a company still locked to them is never named. The email
 * names it (the person held a seat there), and says it in the second person to them.
 */
function connectReason(seed: Seed, s: State, me: Member, target: Target, forMember: boolean): string | null {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const mine = seatCosOf(seed, s, me.id);
  const same = target.seatCos.filter((id) => mine.has(id));
  const named = same.filter((id) => !forMember || !T.identityHidden(g, s, idx, tracks, me, id) || mine.has(id)).map((id) => coName(seed, s, id)).filter((n): n is string => !!n);
  const prof = s.profiles[me.id] ?? {};
  const myFn = prof.function ?? functionOf(prof.title || (me as { title?: string }).title);
  const sameFn = target.fn && target.fn !== "Other" && myFn === target.fn ? target.fn : null;
  const myInd = new Set([...mine].map((id) => industryOf(seed, s, id)).filter((v): v is string => !!v).concat(prof.icp?.industries ?? []));
  const sameInd = [...new Set(target.seatCos.map((id) => industryOf(seed, s, id)).filter((v): v is string => !!v && myInd.has(v)))];
  const line = connectWhy({ memberFirst: forMember ? (target.name ?? "").split(" ")[0] || "them" : me.name.split(" ")[0], sameCos: named, sameCoLocked: same.length > 0 && !named.length, sameFn, sameInd });
  // "You and Abby both ..." for the member; the email says the same to them: "You and Robin both ...".
  return line;
}

const ON_MERLIN = "They're on Merlin already.";
const OWN_EMAIL = "That's your own email.";
/** An invite to a member who is out of view for this one: refused without saying why. */
const NO_INVITE_THERE = "Merlin can't send an invite to that email.";
/**
 * An invite that reached someone who is on Merlin already (owner, Dec 23, 2026: "it should just connect them on platform
 * and not ask for email or send email"). Nothing is sent, kept or earned; the page offers Connect with `member`.
 */
export class OnMerlinError extends ActionError {
  constructor(readonly member: MemberSeen) {
    super(`${member.name} is on Merlin already.`);
  }
}
/** The member whose own address this is. */
function memberOfEmail(seed: Seed, s: State, email: string): string | null {
  if (!memberEmails(seed, s).has(email)) return null;
  return [...s.members, ...seed.members].find((m) => m.email?.trim().toLowerCase() === email)?.id ?? null;
}
/** Every invite asks first: is this address, or this record, a member's? Then no invite, on any path (memberOfEmail, memberOfRecord). */
function refuseMember(seed: Seed, s: State, me: Member, id: string | null, nowMs: number): void {
  if (!id || id === me.id) return;
  const seen = memberSeen(seed, s, me, id, nowMs);
  if (seen) throw new OnMerlinError(seen);
  // An account nobody has signed in to yet: said as before. One that is out of view: never given away.
  if (!T.signedIn(s, T.memberIndex(seed, s), id) && !hiddenMember(s, id) && !blockedWith(s, me.id).has(id)) throw new ActionError(ON_MERLIN);
  throw new ActionError(NO_INVITE_THERE);
}

/** Why Merlin won't email this address for this member, or null. */
function refuseSend(seed: Seed, s: State, me: Member, email: string, nowMs: number, key?: string, /** "Wrong email?": the day's wait doesn't apply, the limit of sends does. */ fix = false): string | null {
  const e = cleanEmail(email);
  if (!e) return "That doesn't look like an email yet, like pat@company.com.";
  if (e === me.email.toLowerCase()) return OWN_EMAIL;
  const member = memberOfEmail(seed, s, e);
  if (member) return hiddenMember(s, member) || blockedWith(s, me.id).has(member) ? NO_INVITE_THERE : ON_MERLIN;
  const g = s.grow;
  const k = mailKey(e);
  if (key && g?.noInvite?.includes(key)) return "They asked not to be invited again.";
  if (g?.noMail.includes(k)) return "They asked Merlin not to email them. Copy the note and link, or open your email.";
  // Connect (owner 2026-12-13, in place of one invite a person in 90 days): this member sends again once every 24 hours,
  // CONNECT_MAX times in all. Said at the moment it applies.
  if (key) {
    const st = connectStateOf(s, me.id, key, nowMs);
    if (st.limit && !(fix && st.stage === "pending")) return st.limit;
  }
  if (looksLikeTestAccount({ email: e }, madeUp(seed))) return "That address can't get email.";
  if (!key && g?.invites.some((x) => x.by === me.id && x.to === k && inviteStage(x, nowMs) !== "closed" && inviteStage(x, nowMs) !== "joined" && !x.self)) return "Your invite to them is still open.";
  if (g && capRoom(g, addrKey(e), nowMs) <= 0) return "Merlin has emailed them enough this week. Copy the invite and send it yourself.";
  return null;
}

/**
 * What one tap on each Fractionals card's Connect does, decided by the same rules the send uses (targetOf, refuseSend),
 * so the list never offers a Connect that fails (owner, Dec 18). Keyed by record id:
 *   "send"    Merlin holds an address it may email now: the tap sends.
 *   "ask"     no address anywhere: the tap opens the sheet that asks the member for theirs, with nothing flashed first.
 *   "copy"    an address Merlin can't email now (they asked not to be emailed, emailed enough this week, email off):
 *             the tap opens the sheet with the reason, the note to copy and their own email.
 *   "none"    the send can't go: they're on Merlin already (the address is a member's own account), or the card can't
 *             be invited from here. The list shows no Connect for them.
 * Only the word goes to the page, never the address.
 */
export type ConnectReach = "send" | "ask" | "copy" | "none";
export async function connectReach(seed: Seed, s: State, me: Member, recs: FractionalRecFull[], nowMs = Date.now()): Promise<Map<string, ConnectReach>> {
  if (!recs.some((r) => r.invite)) return new Map();
  const { addressSteps } = await import("./peers");
  return runSliced(reachSteps(seed, s, me, addressSteps(seed, s, me, recs, nowMs), nowMs), "reach");
}
function* reachSteps(seed: Seed, s: State, me: Member, addresses: Steps<Map<string, { email: string | null } | null>>, nowMs: number): Steps<Map<string, ConnectReach>> {
  const out = new Map<string, ConnectReach>();
  const addr = yield* addresses;
  const on = emailEnabled();
  const own = s.grow?.own?.[me.id] ?? {};
  let n = 0;
  for (const [id, a] of addr) {
    if ((++n & STEP_EVERY) === 0) yield;
    const key = `r:${id}`;
    if (!a) {
      out.set(id, "none");
      continue;
    }
    // An address the member typed for them before is theirs, and the send uses it first (targetOf).
    const email = cleanEmail(own[key]) || a.email;
    if (!email) {
      out.set(id, "ask");
      continue;
    }
    const why = refuseSend(seed, s, me, email, nowMs, key);
    if (why === ON_MERLIN || why === NO_INVITE_THERE || why === OWN_EMAIL) out.set(id, "none");
    else out.set(id, why || !on ? "copy" : "send");
  }
  return out;
}

let memberEmailCache:{ s: State; seed: Seed; set: Set<string> } | null = null;
function memberEmails(seed: Seed, s: State): Set<string> {
  if (memberEmailCache && memberEmailCache.s === s && memberEmailCache.seed === seed) return memberEmailCache.set;
  const set = new Set<string>();
  for (const m of [...seed.members, ...s.members]) if (m.email) set.add(m.email.trim().toLowerCase());
  memberEmailCache = { s, seed, set };
  return set;
}

/**
 * Whether an address is known to be this person's, not only by a member's word: Merlin's own record of it, one another
 * member confirmed, or their own account's. A seat's claim link lets whoever holds it join under the seat's name and take
 * the seats (lib/table.ts activateByToken), so it goes only to such an address, or to one in the inviter's own contacts.
 * Any other invite opens the join page: the right person is asked "Are these yours?" there, and a stranger gets nothing.
 */
function provenMail(seed: Seed, s: State, email: string, seatId: string | undefined): boolean {
  const e = email.toLowerCase();
  const g = T.graph(seed, s);
  const seat = seatId ? g.engagements.get(seatId) : undefined;
  if (!seat) return false;
  const idx = T.memberIndex(seed, s);
  const op = T.valueOf(seat, s, "operator");
  const holder = op ? T.seatHolder(s, idx, seat.id, op) : null;
  if (holder?.email?.toLowerCase() === e) return true;
  for (const p of g.contacts.values()) {
    if (p.companyId !== seat.companyId) continue;
    const v = T.valueOf(p, s, "email");
    if (v?.status !== "live" || v.value.trim().toLowerCase() !== e) continue;
    if (T.isSystem(v.by) || v.by === STARTER_BY || (s.verifications[`${p.id}.email`] ?? []).some((m) => m !== v.by)) return true;
  }
  return false;
}
const joinPath = (me: Member) => `/?ref=${inviteCode(me.id)}`;

/** What `who` (a fractional from Home's search, "r:<record>"), `cand` (someone on the map not on Merlin yet) or `email` names, as the invite needs it. */
async function targetOf(seed: Seed, s: State, me: Member, q: { who?: string | null; email?: string | null; name?: string | null; cand?: string | null; kc?: string | null }, nowMs: number): Promise<(Target & { typed?: string | null; ck?: string }) | null> {
  if (q.kc) {
    // Someone from Invite the fractionals you know: on Merlin's record, the person's record (Connect); else their own address.
    const c = (await candidatesOf(seed, s, me, nowMs, { granola: true })).list.find((x) => x.id === String(q.kc).slice(0, 40));
    if (!c) return null;
    if (c.who) {
      const t = await targetOf(seed, s, me, { who: c.who, email: q.email ?? c.email }, nowMs);
      if (t) return { ...t, profile: c.linkedin ?? t.profile, own: c.own, maybe: c.maybe };
    }
    return { profile: c.linkedin, own: c.own, maybe: c.maybe, name: c.name, email: cleanEmail(q.email) ?? c.email, path: `/?ref=${inviteCode(me.id)}`, fn: functionOf(c.title) === "Other" ? null : functionOf(c.title), seatCos: [] as string[], ck: c.key };
  }
  if (q.cand) {
    // The map's "Invite Pat to make this path stronger": resolved here, the address never left the server.
    const t = nudgeTargets(seed, s, me, nowMs).get(String(q.cand).slice(0, 40));
    return t ? { name: t.name, email: t.email, path: `/?ref=${inviteCode(me.id)}`, fn: null, seatCos: [] as string[] } : null;
  }
  if (q.who) {
    const { inviteeFor } = await import("./peers");
    const hit = inviteeFor(seed, s, me, q.who, nowMs);
    if (!hit) return null;
    // Connect: an email the member typed now ("Add Abby's email"), else one they typed before for this person (their own),
    // else one in their own contacts or one Merlin holds. Never sent to the page: Merlin sends on the member's tap.
    const typed = cleanEmail(q.email);
    const own = cleanEmail(s.grow?.own?.[me.id]?.[hit.key]);
    const email = typed || own || hit.held;
    const from: ConnectFrom | null = typed || own ? "typed" : hit.from;
    const sure = !typed && !own && (hit.from === "contacts" || (!!email && provenMail(seed, s, email, hit.seatId)));
    return { name: hit.name, email: email || null, path: hit.path, ...(sure ? {} : { mailPath: joinPath(me) }), fn: hit.fn, seatCos: hit.seatCos, tie: hit.tie, key: hit.key, from: email ? from : null, seats: hit.seats, seatId: hit.seatId, profile: hit.profile, typed: typed || null };
  }
  const email = cleanEmail(q.email);
  if (!email) return null;
  const name = String(q.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
  return { name, email, path: `/?ref=${inviteCode(me.id)}`, fn: null, seatCos: [] as string[] };
}

export async function growNote(token: string | null, q: { who?: string | null; email?: string | null; name?: string | null; cand?: string | null; kc?: string | null }, nowMs = Date.now()): Promise<GrowNote | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const t = await targetOf(seed, s, me, q, nowMs);
  if (!t) return null;
  const out = noteOf(seed, s, me, t, nowMs);
  // The member is asked for their address: what adding it does, tried first on a copy that is thrown away.
  if (!t.email && t.key) Object.assign(out, await shareTry(token, seed, s, t));
  const typed = !q.who && !q.cand ? cleanEmail(q.email) : null;
  if (typed) {
    const id = memberOfEmail(seed, s, typed);
    const seen = id ? memberSeen(seed, s, me, id, nowMs) : null;
    if (seen) out.member = seen;
  }
  return out;
}

/* ---------- Flow 1b: the people offered ---------- */

/** What the member's sources are now, so the invite screen opens by itself once after new contacts. "" with none. */
function stampOf(s: State, id: string): string {
  const net = (s as { network?: Record<string, MemberNetwork> }).network?.[id];
  const paths = (s as { paths?: Record<string, { linkedin?: { at: string }; csv?: { at: string } }> }).paths?.[id];
  const parts = [networkOn() ? net?.con?.at ?? "" : "", networkOn() ? net?.cal?.at ?? "" : "", paths?.linkedin?.at ?? "", paths?.csv?.at ?? ""];
  return parts.some(Boolean) ? parts.join("|") : "";
}

/** The member's uploaded files now, for the sweep: a Google sync never changes it. In stampOf's shape, which State.grow.swept has always held. */
function filesStampOf(s: State, id: string): string {
  const own = stampOf(s, id).split("|").slice(2);
  return own.some(Boolean) ? ["", "", ...own].join("|") : "";
}
/** The files' part of a kept stamp. */
const filesPart = (stamp: string | undefined) => (stamp ? stamp.split("|").slice(2).join("|") : "").replace(/^\|$/, "");

const candId = (memberId: string, key: string) => createHash("sha256").update(`rn-grow-cand:${memberId}:${key}`).digest("base64url").slice(0, 16);

/** A candidate as the server keeps them: the address (the member's own, else none) and their record key stay here. */
export type HeldCandidate = Candidate & { email: string | null; key: string; slug: string | null; file: Merged["file"]; saved: Merged["saved"]; own: OwnMail[]; maybe: string[] };

/**
 * Whether any member invited this person in the last REINVITE_DAYS (or an older invite is still open). The member's own
 * invites also hide a record by its key or name.
 * Only invites members made (grow.invite, grow.inviteMany, Connect): Merlin's starter emails and the claim-your-seat
 * outreach are never in State.grow.invites and never hide anyone (owner, Dec 16, 2026). A send that failed doesn't count.
 */
const selfKeyOf = (key: string) => `n:${createHash("sha256").update(key).digest("hex").slice(0, 16)}`;

function invitedTest(s: State, me: Member, nowMs: number) {
  const list = (s.grow?.invites ?? []).filter((x) => !x.failed);
  const mineTo = new Set<string>();
  const mineRec = new Set<string>();
  const mineName = new Set<string>();
  const openTo = new Set<string>();
  for (const x of list) {
    const recent = nowMs - Date.parse(x.at) < REINVITE_DAYS * DAY;
    if (x.by === me.id && recent) {
      mineTo.add(x.to);
      if (x.rec) mineRec.add(x.rec);
      if (x.nk) mineName.add(x.nk);
    }
    if (!x.self && (recent || inviteStage(x, nowMs) === "open")) openTo.add(x.to);
  }
  return (m: { email: string | null; key: string; name: string }) => {
    const k = m.email ? mailKey(m.email) : null;
    return (!!k && (mineTo.has(k) || openTo.has(k))) || mineRec.has(m.key) || mineTo.has(selfKeyOf(m.key)) || (m.key.startsWith("r:") && mineName.has(nameKeyOf(m.name)));
  };
}

/** When this member last invited someone (ms), in any way, or 0. The same person as invitedTest reads them. */
export function lastInvited(s: State, me: Member): (m: { email: string | null; key: string; name: string }) => number {
  const mine = (s.grow?.invites ?? []).filter((x) => x.by === me.id && !x.failed);
  return (m) => {
    const to = [m.email ? mailKey(m.email) : "", selfKeyOf(m.key)];
    const nk = m.key.startsWith("r:") ? nameKeyOf(m.name) : null;
    return Math.max(0, ...mine.filter((x) => to.includes(x.to) || x.rec === m.key || (!!nk && x.nk === nk)).map((x) => Date.parse(x.at)));
  };
}

/** Every id one person can have on this member's invite screen: the key can change as their sources do (an address arrives). */
export const candIds = (me: Member, c: Pick<HeldCandidate, "id" | "email" | "slug">) => [c.id, ...(c.email ? [candId(me.id, `e:${c.email}`)] : []), ...(c.slug ? [candId(me.id, `u:${c.slug.toLowerCase()}`)] : [])];

/** Everyone the member knows who works as a fractional, from their own sources (lib/growMine.ts), graded and ranked. */
export async function candidatesOf(
  seed: Seed,
  s: State,
  me: Member,
  nowMs: number,
  o: { granola?: boolean } = {},
): Promise<{ list: HeldCandidate[]; found: number; skipped: Record<Skip, number>; members: KnownMember[]; have: SourcesHave }> {
  const g = s.grow;
  const mined = await minePeople(seed, s, me, nowMs, o);
  const merged = mergePeople(mined.people, { firmDomains: mined.firmDomains, self: me.email, nowMs });
  const off = new Set([...(g?.noMail ?? []), ...(s.claimPilot?.stopped ?? [])]);
  const noInvite = new Set(g?.noInvite ?? []);
  const invited = invitedTest(s, me, nowMs);
  const byId = new Map<string, Merged>();
  const r = rankCandidates(merged, {
    idOf: (key) => {
      const id = candId(me.id, key);
      byId.set(id, merged.find((m) => m.key === key)!);
      return id;
    },
    // Any address of theirs that was invited, or asked not to be emailed, counts for the person.
    invited: (m) => invited(m) || m.own.some((x) => invited({ ...m, email: x.email })),
    optedOut: (m) => m.own.some((x) => off.has(mailKey(x.email))) || noInvite.has(m.key),
    isTest: (name, email) => looksLikeTestAccount({ name, ...(email ? { email } : {}) }, madeUp(seed)),
  });
  // Members found in their sources are offered as "On Merlin, connect" (mined.members), counted with the fractionals they know.
  const found = merged.filter((m) => !m.member).length + mined.members.length;
  // An address the member typed for them before is theirs, and is used first.
  const typed = g?.own?.[me.id] ?? {};
  const kept = r.people.map((c): HeldCandidate => {
    const m = byId.get(c.id);
    const key = m?.key ?? c.id;
    return { ...c, email: cleanEmail(typed[key]) || (m?.email ?? null), key, slug: m?.slug ?? null, file: m?.file ?? null, saved: m?.saved ?? null, own: m?.own ?? [], maybe: m?.maybe ?? [] };
  });
  // A box only for someone an email can really go to: on Merlin's record with no address anywhere is asked for one.
  const { heldAmong } = await import("./peers");
  const held = heldAmong(seed, s, me, new Set(kept.filter((c) => c.who && !c.email).map((c) => c.who!)), nowMs);
  const list = kept.map((c) => ({ ...c, reach: c.email || (c.who && held.has(c.who)) ? ("email" as const) : c.linkedin ? ("linkedin" as const) : ("none" as const) }));
  return { list, found, skipped: r.skipped, members: mined.members, have: mined.have };
}

/**
 * Rows of the invite list whose person is a member now, by row id: someone who joined after the list was drawn. Matched on
 * their address, their profile link or their record in the member's own sources, never on a name.
 */
async function joinedAmong(seed: Seed, s: State, me: Member, ids: readonly string[], nowMs: number): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want = new Set(ids.filter((x) => typeof x === "string").slice(0, 5000));
  if (!want.size) return out;
  const mined = await minePeople(seed, s, me, nowMs, { granola: true });
  const { groups } = F.personIndex(F.viewGraph(seed, s), s);
  const put = (key: string, member: string) => {
    const id = candId(me.id, key);
    if (want.has(id)) out.set(id, member);
  };
  const seats = new Map<string, string[]>();
  for (const x of groups) if (x.member) seats.set(x.member, x.seats);
  for (const x of mined.people) {
    if (!x.member) continue;
    if (x.email) put(`e:${x.email.trim().toLowerCase()}`, x.member);
    if (x.slug) put(`u:${x.slug.toLowerCase()}`, x.member);
    for (const seat of seats.get(x.member) ?? []) put(`r:${F.recordId(null, [seat])}`, x.member);
  }
  return out;
}

/** GET ?grow=known: Invite the fractionals you know. */
export interface KnownInvite {
  /** Fractionals the member knows who aren't on Merlin, strongest first (narrowed by `q` when given). */
  people: Candidate[];
  /** How many more Merlin sends today from this screen; past it, the rest wait for tomorrow. */
  room: number;
  /** Fractionals the member knows on Merlin today (the map's count). */
  onMerlin: number;
  /** The member has connected Google or brought in a file at all. */
  sources: boolean;
  canSend: boolean;
  /** Members the member knows from their own sources: "On Merlin, connect", never an invite. */
  members: KnownMember[];
  /** Which sources Merlin has and which it could have: the empty state names the missing ones. */
  have: SourcesHave;
  /** Fractionals found in their sources in all, members included, before anyone was left out. */
  found: number;
  /** Found but not offered, by why (counts only). */
  skipped: Record<Skip, number>;
  /** People offered in all (before `q` and `limit`). */
  total: number;
  /** Opened from the monthly email: the people it showed who can still be invited, in its order. They are first in `people`, none ticked. */
  first?: string[];
  /** What the email said beside each of them, by id. */
  said?: Record<string, string>;
}

/** `pick`: the ids the monthly email's button carries (lib/inviteMonthly.ts), put first. `monthly`: count the button as opened. */
export async function knownInvite(token: string | null, nowMs = Date.now(), q: { q?: string | null; limit?: number | null; pick?: string | null; monthly?: boolean } = {}): Promise<KnownInvite | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const c = await candidatesOf(seed, s, me, nowMs, { granola: true });
  const text = String(q.q ?? "").slice(0, 80);
  const limit = Math.max(1, Math.min(500, Math.floor(Number(q.limit) || 500)));
  const pick = q.pick ? new Set(String(q.pick).slice(0, 200).split(".").filter(Boolean)) : null;
  // The email's people in the email's order, each once.
  const ahead = pick ? [...new Set([...pick].flatMap((id) => c.list.find((x) => candIds(me, x).includes(id)) ?? []))] : [];
  const said = pick ? Object.fromEntries(await (await import("./inviteMonthly")).monthlyLines(seed, s, me, pick, nowMs)) : {};
  const people = [...ahead, ...c.list.filter((x) => !ahead.includes(x))]
    .filter((x) => matchesQuery(x, x.email, text))
    .slice(0, limit)
    .map(({ email: _e, key: _k, slug: _s, file: _f, saved: _v, own: _o, maybe: _m, ...x }) => x); // eslint-disable-line @typescript-eslint/no-unused-vars
  const room = Math.max(0, MANY_DAILY - madeToday(s.grow?.invites ?? [], me.id, "contacts", nowMs));
  if (q.monthly) await monthlyOpened(me.id, s, nowMs);
  const members = text ? c.members.filter((m) => matchesQuery({ name: m.name, title: m.title, why: [] }, null, text)) : c.members;
  return { people, room, onMerlin: linksOf(seed, s, me).size, sources: !!stampOf(s, me.id), canSend: emailEnabled(), members, have: c.have, found: c.found, skipped: c.skipped, total: c.list.length, ...(pick ? { first: ahead.map((x) => x.id), said } : {}) };
}

/** The monthly email's button was opened: once for each email. */
async function monthlyOpened(id: string, s: State, nowMs: number) {
  const due = (g: GrowState | undefined) => monthsOf(g, id).filter((x) => x.s === "sent").pop();
  const now = due(s.grow);
  if (!now || now.opened) return;
  await T.mutate((d) => {
    const x = due(d.grow);
    if (x && !x.opened) x.opened = new Date(nowMs).toISOString();
  });
}

/** GET ?grow=offer: open the invite screen by itself? Only once after new contacts, and only with someone to offer. */
export async function growOffer(token: string | null, nowMs = Date.now()): Promise<{ offer: boolean; n: number } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const stamp = stampOf(s, me.id);
  if (!stamp || s.grow?.offer[me.id] === stamp || isTest(seed, s, me.id)) return { offer: false, n: 0 };
  const n = (await candidatesOf(seed, s, me, nowMs)).list.length;
  return { offer: n > 0, n };
}

/* ---------- the actions ---------- */

type GrowAction =
  | { type: "grow.invite"; who?: string; email?: string; name?: string; cand?: string; kc?: string; how?: "send" | "copy" | "linkedin" | "gmail"; note?: string; share?: boolean; monthly?: boolean }
  /** `mails`: the address the member picked or typed for someone, by id. `share`: add the typed one to Merlin's record (the screen said so). `monthly`: from the monthly email's button. */
  | { type: "grow.inviteMany"; ids: string[] | "all"; mails?: Record<string, string>; one?: boolean; share?: boolean; monthly?: boolean }
  | { type: "grow.fix"; id: string; email: string }
  | { type: "grow.connect"; member: string }
  | { type: "grow.connectNo"; member: string }
  | { type: "grow.offerSeen" };
/** What a tap answers. `fix`: the address was typed, so "Wrong email?" can correct it (once). `fixed`: what became of the saved one. */
export interface GrowDone {
  message: string;
  sent?: number;
  waiting?: number;
  id?: string;
  noAddress?: number;
  bonus?: number;
  saved?: boolean;
  earned?: number;
  members?: MemberSeen[];
  fix?: true;
  fixed?: "corrected" | "review";
  connect?: "asked" | "connected";
}

interface Outgoing {
  inv: string;
  to: string;
  mail: { subject: string; text: string; html: string; fromName: string };
  stop: string;
  /** Kept until the mail service has it (lib/mailOut.ts). */
  put?: MailPut;
}
/** The mail service gave no answer yet: Merlin goes on with it by itself. */
export const SENDING = "Merlin is sending your email.";
/** Beside the invite it belongs to, in the same change. */
const kept = (s: State, by: string, at: string, x: Outgoing): Outgoing => ({
  ...x,
  put: putMail(s, { kind: "invite", ref: x.inv, by, at, to: x.to, subject: x.mail.subject, text: x.mail.text, html: x.mail.html, from: x.mail.fromName, stop: x.stop }),
});

/**
 * The link an invite's email carries. When it goes to a claim page, `p` marks that Merlin emailed it to that address
 * (lib/table.ts claimMailKey), so the seats' own person is asked "Are these yours?" at once. The inviter never sees it:
 * they are given the invite's id, never this link.
 */
function inviteLink(seed: Seed, s: State, inv: Pick<MailInvite, "id" | "path" | "email">, base: string): string {
  const seat = inv.email && inv.path?.startsWith("/claim/") ? T.seatOfClaimPath(seed, s, inv.path) : null;
  return `${base}/i/${inv.id}${seat ? `?p=${T.claimMailKey(seat, inv.email!)}` : ""}`;
}

/** The invite's email for one MailInvite, with its link (/i/<id>) and its "Don't email me again". */
function inviteMailOf(seed: Seed, s: State, me: Member, inv: MailInvite, base: string, fav: ReturnType<typeof favorFor>) {
  const link = inviteLink(seed, s, inv, base);
  const stopUrl = `${base}/api/grow/stop?i=${encodeURIComponent(inv.id)}`;
  return { mail: inviteEmail({ ...fav, link, stopUrl }), stop: stopUrl };
}

/* ---------- an address the member typed, on Merlin's record ---------- */

type ShareOf = Pick<Target, "key" | "name" | "seatId">;
/**
 * The person on Merlin's record the member tapped (never found by their name), as the action "Add a person" takes them:
 * their seat's company and seat, their name as it is on the seat, and the address. perform() keeps its own rules (a company the
 * member can't open, the day's caps, an address already there); someone who took their name off, or is never named, isn't added.
 */
function shareAction(seed: Seed, s: State, t: ShareOf, email: string) {
  const g = T.graph(seed, s);
  const e = t.seatId ? g.engagements.get(t.seatId) : undefined;
  if (!t.key || !t.name || !e || s.names?.removed?.[e.id] || T.leaderOff(s, e.companyId, t.name) || s.grow?.noInvite?.includes(t.key)) return null;
  const op = T.valueOf(e, s, "operator");
  if (!op || !nameMayShow(op as PersonPlace)) return null;
  return { type: "addPerson" as const, companyId: T.pubId(e.companyId), engagementId: T.pubId(e.id), person: { name: t.name, email } };
}
/** What adding their address would do, without doing it. The address tried is made up and never kept. */
async function shareTry(token: string | null, seed: Seed, s: State, t: ShareOf): Promise<{ shares: boolean; earns: number }> {
  const act = shareAction(seed, s, t, TRY_MAIL);
  if (!act) return { shares: false, earns: 0 };
  try {
    const r = await notOnce(() => perform(token, act, undefined, { dryRun: true }));
    return { shares: true, earns: Math.max(0, -(r.spent ?? 0)) };
  } catch {
    return { shares: false, earns: 0 };
  }
}
const TRY_MAIL = "someone@merlin-tries-this.com";
/** Add it, after the invite went: whether it was, and the credits really paid. A refusal leaves the invite as it is. */
async function shareMail(token: string | null, t: ShareOf, email: string, origin?: string): Promise<{ saved?: true; earned?: number }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  const act = me && shareAction(seed, s, t, email);
  if (!me || !act) return {};
  const paid = (x: State) => x.ledger.reduce((n, l) => (l.memberId === me.id && l.reason === "fill" ? n + l.delta : n), 0);
  const before = paid(s);
  try {
    await perform(token, act, origin);
  } catch {
    return {};
  }
  const earned = paid(await loadState()) - before;
  return { saved: true, ...(earned > 0 ? { earned } : {}) };
}

export async function performGrow(token: string | null, raw: { type: string } & Record<string, unknown>, origin?: string): Promise<GrowDone> {
  const a = raw as unknown as GrowAction;
  const base = baseUrl(origin);
  const nowMs = Date.now();
  if (a.type === "grow.connect" || a.type === "grow.connectNo") return connectAct(token, a.type === "grow.connect", String(a.member ?? "").slice(0, 40), nowMs);
  if (a.type === "grow.offerSeen") {
    await T.mutate((s, seed) => {
      const me = memberByToken(seed, token, s);
      if (!me) throw new ActionError(SIGNED_OUT);
      growOf(s).offer[me.id] = stampOf(s, me.id);
    });
    return { message: "" };
  }
  // One person from the member's network list: the same send as the ticked ones (its daily room, 90 days, opt-outs and bonus),
  // with every refusal said at once.
  if (a.type === "grow.invite" && a.kc && (a.how ?? "send") === "send")
    return performGrow(token, { type: "grow.inviteMany", ids: [a.kc], one: true, share: a.share === true, ...(a.monthly ? { monthly: true } : {}), ...(typeof a.email === "string" ? { mails: { [a.kc]: a.email } } : {}) }, origin);
  if (a.type === "grow.invite") {
    // The person is read outside the write (it reads the member's contacts), then the invite is kept inside it.
    const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
    const me0 = memberByToken(seed0, token, s0);
    if (!me0) throw new ActionError(SIGNED_OUT);
    // Connect: an email the member typed is checked before anything else, in words they can act on.
    if (a.who && typeof a.email === "string" && a.email.trim() && !cleanEmail(a.email)) throw new ActionError("That doesn't look like an email yet, like pat@company.com.");
    // On Merlin already, by the address typed, the record tapped, or the row of someone who joined since the list was drawn.
    if (a.who) refuseMember(seed0, s0, me0, memberOfRecord(seed0, s0, String(a.who).slice(0, 80)), nowMs);
    const typedTo = cleanEmail(a.email);
    if (typedTo && !a.kc) refuseMember(seed0, s0, me0, memberOfEmail(seed0, s0, typedTo), nowMs);
    if (a.kc) refuseMember(seed0, s0, me0, (await joinedAmong(seed0, s0, me0, [a.kc], nowMs)).get(a.kc) ?? null, nowMs);
    const t = await targetOf(seed0, s0, me0, { who: a.who ?? null, email: a.email ?? null, name: a.name ?? null, cand: a.cand ?? null, kc: a.kc ?? null }, nowMs);
    if (!t) throw new ActionError(a.cand ? "Merlin can't invite them from here now. Refresh your map." : a.kc ? "Merlin can't invite them from here now. Refresh the list." : a.who ? "That fractional can't be invited from here." : "That doesn't look like an email yet, like pat@company.com.");
    if (!t.email || !typedTo) refuseMember(seed0, s0, me0, t.email ? memberOfEmail(seed0, s0, t.email.toLowerCase()) : null, nowMs);
    const how = a.how ?? "send";
    const fav = favorFor(seed0, s0, me0, { first: t.name, fn: t.fn, seatCos: t.seatCos });
    const reason = t.key ? connectReason(seed0, s0, me0, t, false) : null;
    const out = await T.mutate((s, seed): { message: string; send?: Outgoing; id: string; fix?: true } => {
      const me = memberByToken(seed, token, s);
      if (!me) throw new ActionError(SIGNED_OUT);
      const g = growOf(s);
      const first = (t.name ?? "").split(" ")[0] || "them";
      const key = t.key;
      const at = new Date(nowMs).toISOString();
      // "Don't invite me again" holds for every member and every way of inviting.
      if (key && g.noInvite?.includes(key)) throw new ActionError(`${first} asked not to be invited again.`);
      // Connect: once every 24 hours, CONNECT_MAX in all, whichever way the member sends it.
      if (key) {
        const lim = connectStateOf(s, me.id, key, nowMs).limit;
        if (lim) throw new ActionError(lim);
      }
      const note = typeof a.note === "string" ? a.note.replace(/\r/g, "").trim().slice(0, 2000) : "";
      // Connect, kept for the person: their seats (each seat row reads it) and a one-way hash of their name (the join).
      const mm = a.monthly ? monthlyFrom(g, me.id, nowMs) : null;
      const from = mm ? { mm } : {};
      const conn = key ? { rec: key, collab: true as const, ...(t.seats?.length ? { seats: t.seats } : {}), ...(t.name ? { nk: nameKeyOf(t.name) } : {}) } : {};
      if (key && t.seatId) keepSeatInvite(s, me.id, t.seatId, at, note);
      if (how !== "send") {
        // The member sends it themselves: kept for Health and the join, never emailed by Merlin, no address kept.
        // Someone from their own sources with no address (a LinkedIn connection): kept by their key there, so the list
        // knows they were invited (selfKeyOf).
        const k = t.email ? mailKey(t.email) : key ? selfKeyOf(key) : t.ck ? selfKeyOf(t.ck) : `n:${randomBytes(6).toString("hex")}`;
        if (!key) {
          const had = g.invites.find((x) => x.by === me.id && x.to === k && x.self && inviteStage(x, nowMs) === "open");
          if (had) return { message: "", id: had.id };
        }
        const inv: MailInvite = { id: newId(), by: me.id, to: k, src: "one", at, self: true, path: t.path, ...conn, ...from };
        g.invites.push(inv);
        return { message: "", id: inv.id };
      }
      if (!t.email) throw new ActionError(key ? connectAskWords(first) : `Merlin doesn't have ${first}'s email. Copy the invite and send it yourself.`);
      const why = refuseSend(seed, s, me, t.email, nowMs, key);
      if (why) throw new ActionError(why);
      if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Copy the note and link, or open your email.");
      if (madeToday(g.invites.filter((x) => !x.self), me.id, "one", nowMs) >= ONE_DAILY) throw new ActionError(`You can send ${ONE_DAILY} invites a day this way. Send more tomorrow.`);
      const inv: MailInvite = {
        id: newId(),
        by: me.id,
        to: mailKey(t.email),
        email: t.email.toLowerCase(),
        ...(t.name ? { name: t.name } : {}),
        src: "one",
        at,
        path: t.mailPath ?? t.path,
        ...conn,
        ...from,
        ...(t.typed || t.from === "typed" ? { typed: true as const } : {}),
        ...(key && note ? { note } : {}),
      };
      if (!capTake(g, addrKey(t.email), nowMs)) throw new ActionError("Merlin has emailed them enough this week. Copy the note and link, or open your email.");
      inv.sent = at;
      g.invites.push(inv);
      if (key) {
        // An email the member typed is their own: kept for their Connect to this person only, never in the exchange.
        if (t.typed) ((g.own ??= {})[me.id] ??= {})[key] = t.typed;
        const link = inviteLink(seed, s, inv, base);
        const stop = `${base}/api/grow/stop?i=${encodeURIComponent(inv.id)}`;
        const mail = connectEmail({ inviter: me.name, note: note || connectDraftFor(s, me, first, t.fn, t.tie), reason, link, stopUrl: stop });
        return { message: `Merlin emailed ${first} your note.`, send: kept(s, me.id, at, { inv: inv.id, to: inv.email!, mail, stop }), id: inv.id, ...(inv.typed ? { fix: true as const } : {}) };
      }
      const { mail, stop } = inviteMailOf(seed, s, me, inv, base, fav);
      return { message: `Merlin emailed ${first} your invite. It works for ${INVITE_OPEN_DAYS} days.`, send: kept(s, me.id, at, { inv: inv.id, to: inv.email!, mail, stop }), id: inv.id };
    });
    if (out.send) {
      const how = await deliver(out.send);
      if (how === "refused") throw new ActionError("That didn't go out. Copy the note and link, or open your email.");
      // No answer from the mail service yet: never "emailed" before it says so.
      if (how === "later") out.message = SENDING;
      if (a.share === true && t.typed && t.key) return { message: out.message, id: out.id, ...(out.fix ? { fix: true } : {}), ...(await shareMail(token, t, t.typed, origin)) };
    }
    return { message: out.message, id: out.id, ...(out.fix ? { fix: true } : {}) };
  }
  if (a.type === "grow.fix") return fixMail(token, String(a.id ?? "").slice(0, 64), a.email, origin, nowMs);
  if (a.type === "grow.inviteMany") {
    const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
    const me0 = memberByToken(seed0, token, s0);
    if (!me0) throw new ActionError(SIGNED_OUT);
    if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Try again later.");
    const all = (await candidatesOf(seed0, s0, me0, nowMs, { granola: true })).list;
    const want = a.ids === "all" ? all : all.filter((c) => (Array.isArray(a.ids) ? a.ids : []).includes(c.id));
    // Anyone asked for who is on Merlin now is never emailed: left out of a list, or the answer itself for one person.
    const members = new Map<string, MemberSeen>();
    const isMember = (id: string | null) => {
      if (!id || id === me0.id) return false;
      if (a.one) refuseMember(seed0, s0, me0, id, nowMs);
      const seen = memberSeen(seed0, s0, me0, id, nowMs);
      if (seen) members.set(id, seen);
      return true;
    };
    if (Array.isArray(a.ids)) for (const id of (await joinedAmong(seed0, s0, me0, a.ids.filter((x) => !all.some((c) => c.id === x)), nowMs)).values()) isMember(id);
    if (!want.length && members.size) return { message: "", sent: 0, waiting: 0, noAddress: 0, bonus: 0, members: [...members.values()] };
    if (!want.length) throw new ActionError(a.one ? "Merlin can't invite them from here now. Refresh the list." : "Tick the people to invite.");
    const picked = a.mails && typeof a.mails === "object" ? a.mails : {};
    // Each one's address: their own, from the member's sources; for someone on Merlin's record with none, the address
    // Merlin holds for them (as Connect sends it, lib/peers.ts inviteeFor), and their seat's claim link with the member's code.
    const { inviteeFor } = await import("./peers");
    const go: { c: HeldCandidate; email: string; path: string; rec: string | null; typed: boolean; said: boolean; hit: NonNullable<ReturnType<typeof inviteeFor>> | null }[] = [];
    let noAddress = 0;
    for (const c of want) {
      let email = c.email;
      let path = `/?ref=${inviteCode(me0.id)}`;
      let rec: string | null = null;
      const said = typeof picked[c.id] === "string" ? picked[c.id].trim() : "";
      const first = firstOfName(c.name);
      // An address the member picked from their own, or typed for this one person. A bad one says so at once.
      const pick = cleanEmail(said);
      if (said && !pick) throw new ActionError("That doesn't look like an email yet, like pat@company.com.");
      const mine = !!pick && (c.own.some((x) => x.email === pick) || c.maybe.includes(pick) || pick === c.email);
      if (pick && (mine || a.one)) email = pick;
      const hit = c.who ? inviteeFor(seed0, s0, me0, c.who, nowMs) : null;
      const theirs = !!email && c.own.some((x) => x.email === email);
      /** Only the member's word: typed now, or typed for them before. */
      const word = !!email && !theirs && ((!!pick && !mine) || cleanEmail(s0.grow?.own?.[me0.id]?.[c.key]) === email);
      if (hit) {
        email ??= hit.held;
        // The seat's claim link only to an address that is surely theirs (provenMail).
        if (theirs || (!word && !!email && (hit.from === "contacts" || provenMail(seed0, s0, email, hit.seatId)))) path = hit.path;
        rec = hit.key;
      }
      if (email && isMember(memberOfEmail(seed0, s0, email.toLowerCase()))) continue;
      if (a.one && email) {
        const why = refuseSend(seed0, s0, me0, email, nowMs, rec ?? undefined);
        if (why) throw new ActionError(why);
        if (rec && s0.grow?.noInvite?.includes(rec)) throw new ActionError(`${first} asked not to be invited again.`);
        if (invitedTest(s0, me0, nowMs)({ email, key: c.key, name: c.name })) throw new ActionError(`${first} got an invite to Merlin lately. Message them on LinkedIn.`);
      }
      if (!email) noAddress++;
      else go.push({ c, email, path, rec, hit, typed: !!pick && !mine, said: word });
    }
    if (!go.length && members.size) return { message: "", sent: 0, waiting: 0, noAddress, bonus: 0, members: [...members.values()] };
    if (!go.length) throw new ActionError(want.length === 1 ? `Add ${firstOfName(want[0].name)}'s email and Merlin sends it for you.` : "Merlin has no email for them. Add one on each row.");
    // Their words, worked out once per person (their function from their title).
    const favs = new Map(go.map(({ c }) => [c.id, favorFor(seed0, s0, me0, { first: c.name, fn: functionOf(c.title) === "Other" ? null : functionOf(c.title), seatCos: [] })]));
    const out = await T.mutate((s, seed): { sends: Outgoing[]; waiting: number; bonus: number; last: MailInvite | null } => {
      const me = memberByToken(seed, token, s);
      if (!me) throw new ActionError(SIGNED_OUT);
      const g = growOf(s);
      let room = Math.max(0, MANY_DAILY - madeToday(g.invites, me.id, "contacts", nowMs));
      const sends: Outgoing[] = [];
      let waiting = 0;
      let last: MailInvite | null = null;
      const at = new Date(nowMs).toISOString();
      const mm = a.monthly ? monthlyFrom(g, me.id, nowMs) : null;
      for (const { c, email, path, rec, typed, said } of go) {
        const k = mailKey(email);
        // Picked twice, invited by the member since the screen was drawn, or someone's invite still open: once only.
        if (memberOfEmail(seed, s, email.toLowerCase()) || invitedTest(s, me, nowMs)({ email, key: c.key, name: c.name }) || (rec && g.noInvite?.includes(rec)) || g.noMail.includes(k)) continue;
        const inv: MailInvite = { id: newId(), by: me.id, to: k, email, name: c.name, src: "contacts", at, path, ...(rec ? { rec, nk: nameKeyOf(c.name) } : {}), ...(mm ? { mm } : {}), ...(said ? { typed: true as const } : {}) };
        if (room > 0 && capTake(g, addrKey(email), nowMs)) {
          inv.sent = at;
          room--;
          const { mail, stop } = inviteMailOf(seed, s, me, inv, base, favs.get(c.id)!);
          sends.push(kept(s, me.id, at, { inv: inv.id, to: email, mail, stop }));
        } else {
          // Past today's room (or the address's cap): it waits, and the scheduler sends it when there is room.
          inv.queued = true;
          inv.at = at;
          waiting++;
        }
        g.invites.push((last = inv));
        // A typed address stays the member's own, for this person.
        if (typed) ((g.own ??= {})[me.id] ??= {})[c.key] = email;
      }
      growOf(s).offer[me.id] = stampOf(s, me.id);
      // Day 1's invite bonus (lib/day1.ts, owner call a): INVITE_BONUS credits once, when INVITE_BONUS_MIN or more distinct
      // addresses from the member's own network list were sent or queued on their tap. Typed addresses never count.
      const paidBefore = s.ledger.some((l) => l.memberId === me.id && l.ref === inviteBonusRef(me.id));
      let bonus = 0;
      if (inviteBonusDue(g.invites, me.id, paidBefore)) {
        s.ledger.push({ memberId: me.id, delta: INVITE_BONUS, reason: "referral", ref: inviteBonusRef(me.id), at });
        bonus = INVITE_BONUS;
      }
      // The same tap again, its answer lost: what it did, never a second round (lib/once.ts).
      const one = a.one ? firstOfName(go[0].c.name) : "";
      if (sends.length || waiting)
        onceSave(s, !a.one ? "" : waiting ? `${one}'s invite goes out when there is room, by tomorrow.` : `Merlin emailed ${one} your invite.`, { sent: sends.length, waiting, ...(bonus ? { bonus } : {}), ...(noAddress ? { noAddress } : {}), ...(a.one && last ? { id: last.id } : {}) });
      return { sends, waiting, bonus, last };
    });
    let sent = 0;
    let later = 0;
    for (const x of out.sends) {
      const how = await deliver(x);
      if (how === "sent") sent++;
      else if (how === "later") later++;
    }
    if (a.one) {
      const x = go[0];
      const first = firstOfName(x.c.name);
      if (!out.sends.length && !out.waiting) throw new ActionError(`${first} was invited already.`);
      const saved = a.share === true && x.typed && x.hit ? await shareMail(token, { key: x.hit.key, name: x.hit.name, seatId: x.hit.seatId }, x.email, origin) : {};
      // It didn't leave, or today's room is used: it waits, and the scheduler sends it.
      const waiting = sent || later ? 0 : 1;
      return { message: later ? SENDING : waiting ? `${first}'s invite goes out when there is room, by tomorrow.` : `Merlin emailed ${first} your invite.`, sent, waiting, ...(out.last ? { id: out.last.id, ...(out.last.typed ? { fix: true as const } : {}) } : {}), ...(out.bonus ? { bonus: out.bonus } : {}), ...saved };
    }
    return { message: "", sent, waiting: out.waiting, ...(noAddress ? { noAddress } : {}), ...(out.bonus ? { bonus: out.bonus } : {}), ...(members.size ? { members: [...members.values()] } : {}) };
  }
  throw new ActionError("That isn't something Merlin can do yet. Reload the page and try again.");
}

/**
 * Connect: who joined from this member's Connect under another address, through the member's own link (their invite
 * code), with the name on the person's seats (a one-way hash, MailInvite.nk). A closed Connect still counts: the member's
 * own link doesn't close.
 */
function connectJoin(s: State, inv: MailInvite): (Member & { at?: string }) | null {
  if (!inv.collab || !inv.nk || inv.wrong) return null;
  return s.members.find((x) => x.referredBy === inv.by && x.at >= inv.at && nameKeyOf(x.name) === inv.nk) ?? null;
}

/* ---------- "Wrong email?" ---------- */

/**
 * The same invite again, to the right address (owner, Dec 23, 2026). Once per person, only for an address the member typed
 * and only to a different one, without the day's wait: it counts in the daily room and as one of their CONNECT_MAX sends.
 * The first one is marked wrong: no reminder, and whoever joins from it is not this person. The fact the first one saved is
 * corrected with no second credit; when another member unlocked or confirmed it, it goes to review instead.
 */
async function fixMail(token: string | null, id: string, raw: unknown, origin: string | undefined, nowMs: number): Promise<GrowDone> {
  const base = baseUrl(origin);
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const me0 = memberByToken(seed0, token, s0);
  if (!me0) throw new ActionError(SIGNED_OUT);
  const email = cleanEmail(raw as string);
  if (!email) throw new ActionError("That doesn't look like an email yet, like pat@company.com.");
  /** The invite as it stands, or why its address can't be corrected. */
  const check = (s: State): MailInvite => {
    const inv = s.grow?.invites.find((x) => x.id === id && x.by === me0.id);
    if (!inv || inv.self || !inv.typed) throw new ActionError("Merlin can't change that invite. Refresh the list.");
    const first = firstOfName(inv.name ?? "");
    if (inv.joined) throw new ActionError("Someone joined from that invite already.");
    if (inv.fixes || s.grow!.invites.some((x) => x.by === me0.id && !!x.fixes && !x.failed && (x.fixes === inv.id || (!!inv.rec && x.rec === inv.rec)))) throw new ActionError(`You can correct ${first === "them" ? "an" : `${first}'s`} email once.`);
    if (inviteStage(inv, nowMs) === "closed") throw new ActionError("That invite has closed. Send a new one.");
    if (inv.to === mailKey(email)) throw new ActionError("Merlin sent it to that email already.");
    return inv;
  };
  const was = { ...check(s0) };
  refuseMember(seed0, s0, me0, memberOfEmail(seed0, s0, email), nowMs);
  if (was.rec) refuseMember(seed0, s0, me0, memberOfRecord(seed0, s0, was.rec), nowMs);
  if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Try again later.");
  const { inviteeFor } = await import("./peers");
  const hit = was.rec ? inviteeFor(seed0, s0, me0, was.rec, nowMs) : null;
  if (was.rec && !hit) throw new ActionError("That fractional can't be invited from here.");
  const name = was.name ?? hit?.name ?? null;
  const first = firstOfName(name ?? "");
  const fav = favorFor(seed0, s0, me0, { first: name, fn: was.collab ? hit?.fn ?? null : null, seatCos: hit?.seatCos ?? [] });
  const reason = was.collab && hit ? connectReason(seed0, s0, me0, { name: hit.name, email, path: hit.path, fn: hit.fn, seatCos: hit.seatCos, tie: hit.tie, key: hit.key }, false) : null;
  const old = was.email ?? null;
  const send = await T.mutate((s, seed): Outgoing => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    const inv = check(s);
    const g = growOf(s);
    const why = refuseSend(seed, s, me, email, nowMs, inv.rec, true);
    if (why) throw new ActionError(why);
    const max = inv.src === "contacts" ? MANY_DAILY : ONE_DAILY;
    if (madeToday(g.invites.filter((x) => !x.self), me.id, inv.src, nowMs) >= max) throw new ActionError(`You can send ${max} invites a day this way. Send more tomorrow.`);
    if (!capTake(g, addrKey(email), nowMs)) throw new ActionError("Merlin has emailed them enough this week. Copy the note and link, or open your email.");
    const at = new Date(nowMs).toISOString();
    const next: MailInvite = {
      id: newId(), by: me.id, to: mailKey(email), email, ...(name ? { name } : {}), src: inv.src, at, sent: at, path: joinPath(me), typed: true, fixes: inv.id,
      ...(inv.rec ? { rec: inv.rec } : {}), ...(inv.nk ? { nk: inv.nk } : {}), ...(inv.collab ? { collab: true as const } : {}), ...(inv.seats ? { seats: inv.seats } : {}), ...(inv.note ? { note: inv.note } : {}),
    };
    inv.wrong = true;
    delete inv.queued;
    delete inv.email;
    delete inv.name;
    g.invites.push(next);
    // The address kept for this person is the right one from now on.
    const own = g.own?.[me.id];
    if (own && old) for (const [k, v] of Object.entries(own)) if (cleanEmail(v) === old && (!inv.rec || k === inv.rec || !k.startsWith("r:"))) own[k] = email;
    if (!inv.collab) {
      const { mail, stop } = inviteMailOf(seed, s, me, next, base, fav);
      onceSave(s, `Merlin emailed ${first} your invite.`, { sent: 1, waiting: 0, id: next.id });
      return kept(s, me.id, at, { inv: next.id, to: email, mail, stop });
    }
    const stop = `${base}/api/grow/stop?i=${encodeURIComponent(next.id)}`;
    onceSave(s, `Merlin emailed ${first} your invite.`, { sent: 1, waiting: 0, id: next.id });
    return kept(s, me.id, at, { inv: next.id, to: email, stop, mail: connectEmail({ inviter: me.name, note: next.note || connectDraftFor(s, me, first, hit?.fn ?? null, hit?.tie), reason, link: inviteLink(seed, s, next, base), stopUrl: stop }) });
  });
  const how = await deliver(send);
  const ok = how !== "refused";
  // Their saved address is put right even when this email didn't leave: the member said the old one is wrong.
  const fixed = old && hit ? await fixSaved(token, hit.seatId, old, email, origin) : undefined;
  if (!ok && was.collab) throw new ActionError("That didn't go out. Copy the note and link, or open your email.");
  return { message: how === "later" ? SENDING : ok ? `Merlin emailed ${first} your invite.` : `${first}'s invite goes out when there is room, by tomorrow.`, sent: ok ? 1 : 0, waiting: ok ? 0 : 1, id: send.inv, ...(fixed ? { fixed } : {}) };
}

/** The address the wrong invite saved on Merlin's record, by this member: corrected, or sent to review when others rely on it. */
async function fixSaved(token: string | null, seatId: string, old: string, email: string, origin?: string): Promise<"corrected" | "review" | undefined> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  const g = T.graph(seed, s);
  const co = g.engagements.get(seatId)?.companyId;
  if (!me || !co) return undefined;
  const p = [...g.contacts.values()].find((x) => {
    const v = x.companyId === co ? T.valueOf(x, s, "email") : null;
    return v?.by === me.id && v.status === "live" && v.value.trim().toLowerCase() === old;
  });
  if (!p) return undefined;
  const k = `${p.id}.email`;
  const relied = [...(s.unlocks[k] ?? []), ...(s.verifications[k] ?? [])].some((m) => m !== me.id);
  const at = { entity: "contact" as const, id: T.pubId(p.id), field: "email" };
  try {
    await (relied ? perform(token, { type: "report", ...at }, origin, { authorWrong: true }) : perform(token, { type: "fill", ...at, value: email }, origin));
    return relied ? "review" : "corrected";
  } catch {
    return undefined;
  }
}

/** "Abby joined Merlin and is now connected with you": the member's bell, once for each person. */
export const connectedLine = (name: string) => `${(name.trim().split(/\s+/)[0] || "A fractional").slice(0, 40)} joined Merlin and is now connected with you`;
function connectedBell(d: State, inviterId: string, memberId: string, name: string, now: string) {
  pushBell(d, inviterId, { id: `connect-joined:${T.pubId(memberId)}`, at: now, line: connectedLine(name), href: `/?p=network&hi=${encodeURIComponent(T.pubId(memberId))}` });
}

/** Send one invite email. Not sent: the place under the cap is given back and the invite is marked not sent (below). "later": no answer yet, lib/mailOut.ts ends it. */
const deliver = (x: Outgoing): Promise<"sent" | "refused" | "later"> => sendPut(x.put!);
mailUndo.invite = (s, x, lost) => {
  const g = growOf(s);
  const inv = g.invites.find((i) => i.id === x.ref);
  if (!inv?.sent) return;
  capGive(g, addrKey(x.to), inv.sent);
  delete inv.sent;
  // A Connect is the member's own note on their tap: it never waits in the queue (that sends Flow 1's words), and
  // it doesn't count as one of their sends. Nor does one nobody can say about (`lost`): sent again, it could arrive twice.
  if (inv.collab || lost) {
    inv.failed = true;
    inv.closed = new Date().toISOString();
    delete inv.email;
    delete inv.name;
  } else inv.queued = true;
};

/* ---------- PMF F4: a lead referred to someone not on Merlin ---------- */

/**
 * Why Merlin can't email this address a referred lead now, or null (lib/peers.ts peer.refer): the same address rules as
 * an invite (not their own, not a member, not on the never-email list, not a test address, under the address cap).
 * "member" when the address belongs to a member: the lead goes to them in Merlin instead.
 */
export function referRefusal(seed: Seed, s: State, me: Member, email: string, nowMs: number): string | "member" | null {
  const e = cleanEmail(email);
  if (!e) return "That doesn't look like an email yet, like pat@company.com.";
  if (e === me.email.toLowerCase()) return OWN_EMAIL;
  if (memberEmails(seed, s).has(e)) return "member";
  const g = s.grow;
  if (g?.noMail.includes(mailKey(e))) return "They asked Merlin not to email them.";
  if (looksLikeTestAccount({ email: e }, madeUp(seed))) return "That address can't get email.";
  if (g && capRoom(g, addrKey(e), nowMs) <= 0) return "Merlin has emailed them enough this week.";
  return null;
}

/** Take a place under the address cap for one referred-lead email, inside a write. False when there is none. */
export function takeAddress(s: State, email: string, nowMs: number): string | null {
  const g = growOf(s);
  if (!capTake(g, addrKey(email), nowMs)) return null;
  const list = g.cap[addrKey(email)];
  return list[list.length - 1] ?? null;
}

/** The place takeAddress took, given back: the email didn't go out. */
export const giveAddress = (s: State, email: string, at: string): void => void capGive(growOf(s), addrKey(email), at);

/* ---------- the invite's link, and "Don't email me again" ---------- */

/** /i/<id>: where an open invite leads (marked opened), or why it doesn't. An invite Merlin emailed carries that address on (join=), so the join form opens with it filled in. */

export async function openInvite(id: string, nowMs = Date.now(), p?: unknown): Promise<{ to: string } | { closed: string | null } | null> {
  const s0 = await loadState();
  const inv0 = s0.grow?.invites.find((x) => x.id === String(id ?? ""));
  if (!inv0) return null;
  const seed = await loadSeed();
  const inviter = T.memberIndex(seed, s0).byId.get(inv0.by);
  const stage = inviteStage(inv0, nowMs);
  if (stage === "closed" || !inviter) return { closed: inviter?.name ?? null };
  if (!inv0.opened)
    await T.mutate((s) => {
      const inv = growOf(s).invites.find((x) => x.id === inv0.id);
      if (inv && !inv.opened) inv.opened = new Date(nowMs).toISOString();
    });
  // "Wrong email?": whoever got it can still join Merlin, as themselves and from nobody.
  if (inv0.wrong) return { to: "/" };
  const at = withJoinEmail(inv0.path || "/", inv0.email);
  const to = at.startsWith("/claim/") && typeof p === "string" && /^[A-Za-z0-9_-]{24}$/.test(p) ? `${at}${at.includes("?") ? "&" : "?"}pk=${p}` : at;
  return { to: landingOn() ? withInviteId(to, inv0.id) : to };
}

/** Who an open invite is from, for the page its link opens (RN_LANDING): the email's own face and headline, nothing more. The homepage joins under its own hero, so it takes no headline (JoinFace); the claim page says it. */
export interface InviteFace {
  name: string;
  title: string | null;
  head: string;
  /** The email's own button. */
  cta: string;
}
export type JoinFace = Omit<InviteFace, "head">;
export async function inviteFace(id: unknown, nowMs = Date.now()): Promise<InviteFace | null> {
  if (!landingOn() || typeof id !== "string" || !id || id.length > 64) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const inv = s.grow?.invites.find((x) => x.id === id);
  if (!inv || inviteStage(inv, nowMs) === "closed" || s.closures?.[inv.by] || s.profiles[inv.by]?.nameHidden) return null;
  const by = T.memberIndex(seed, s).byId.get(inv.by);
  if (!by) return null;
  // A Connect names the member and shows no title in its email.
  if (inv.collab) return { name: by.name, title: null, head: connectSubject(by.name), cta: acceptWords(by.name) };
  const w = favorWords(favorFor(seed, s, by, { fn: null, seatCos: [] }));
  return { name: w.who, title: w.title || null, head: w.subject, cta: acceptWords(by.name) };
}

/** The invite a "Don't email me again" link names is on file. Nothing changes: the link's page asks first. */
export async function stopMailKnown(id: string): Promise<false | "mail" | "collab"> {
  const s = await loadState();
  // A referred lead's email (PMF F4): the same one tap.
  if ((s.peers?.links ?? []).some((l) => l.id === String(id ?? ""))) return "mail";
  const inv = s.grow?.invites.find((x) => x.id === String(id ?? ""));
  return !inv ? false : inv.collab || inv.rec ? "collab" : "mail";
}

/** "Don't email me again" from an invite: the address goes on Merlin's never-email list (as a one-way hash). */
export async function stopMail(id: string): Promise<boolean> {
  return T.mutate((s) => {
    const g = growOf(s);
    const link = (s.peers?.links ?? []).find((l) => l.id === String(id ?? ""));
    if (link) {
      const k = mailKey(link.email);
      if (!g.noMail.includes(k)) g.noMail.push(k);
      return true;
    }
    const inv = g.invites.find((x) => x.id === String(id ?? ""));
    if (!inv) return false;
    if (!g.noMail.includes(inv.to)) g.noMail.push(inv.to);
    // An Invite to collaborate names the person too: no member invites them again, by email or any other way.
    if (inv.rec && !(g.noInvite ??= []).includes(inv.rec)) g.noInvite.push(inv.rec);
    // Nothing more goes to them from any invite: queued ones are dropped, open ones get no reminder.
    for (const x of g.invites)
      if (x.to === inv.to && !x.joined) {
        x.reminded ??= new Date().toISOString();
        if (x.queued) {
          delete x.queued;
          x.closed = new Date().toISOString();
          delete x.email;
          delete x.name;
        }
      }
    return true;
  });
}

/* ---------- Flow 2: you already know each other ---------- */

/** Members in the files this member uploaded (LinkedIn connections, contacts), and nowhere else: another member learns from it. */
async function membersInContacts(seed: Seed, s: State, m: Member, nowMs: number): Promise<Set<string>> {
  const { contactsReady } = await import("./paths");
  const out = new Set<string>();
  try {
    for (const c of (await contactsReady(seed, s, m, nowMs, { google: false, messages: false })).contacts) if (c.member && c.member !== m.id) out.add(c.member);
  } catch {
    /* unreadable: nobody */
  }
  return out;
}


function sideOf(seed: Seed, s: State, id: string, viewer: string): KnownSide {
  const idx = T.memberIndex(seed, s);
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const v = idx.byId.get(viewer)!;
  const prof = s.profiles[id] ?? {};
  const fn = prof.function ?? functionOf(prof.title || idx.byId.get(id)?.title);
  const seats = [...seatCosOf(seed, s, id)].map((co) => ({ id: co, name: T.identityHidden(g, s, idx, tracks, v, co) && !seatCosOf(seed, s, viewer).has(co) ? null : g.companies.get(co)?.name ?? null }));
  const targets = [...new Set([...(s.pipeline?.[id]?.entries ?? []).filter((e) => e.source !== "gmail").map((e) => e.companyId), ...(s.follows?.[id] ?? [])])];
  return { first: firstOrFormer(T.memberNameById(seed, s, id, viewer), "They"), fn: fn && fn !== "Other" ? fn : null, seats, industries: prof.icp?.industries ?? [], targets };
}

/**
 * The sweep for one member whose files changed: every member in their files who has them in
 * theirs too is a pair (kept for the map); a pair that is no longer mutual is dropped. A new pair is
 * told, both ways, only when both sides have a real reason and only when `tell` (a fresh join or new
 * contacts, never the first look at old ones). One-way: nothing kept, nothing said.
 */
export async function sweepMember(memberId: string, tell: boolean, base: string, nowMs: number): Promise<number> {
  inboxMod ??= await import("./inbox");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = T.memberIndex(seed, s).byId.get(memberId);
  if (!me) return 0;
  const mine = await membersInContacts(seed, s, me, nowMs);
  const mutual: string[] = [];
  for (const other of mine) {
    const them = T.memberIndex(seed, s).byId.get(other);
    if (!them || !pairOk(seed, s, memberId, other)) continue;
    if ((await membersInContacts(seed, s, them, nowMs)).has(memberId)) mutual.push(other);
  }
  const stamp = filesStampOf(s, memberId);
  const told = await T.mutate((d, sd) => {
    const g = growOf(d);
    g.swept[memberId] = stamp;
    const now = new Date(nowMs).toISOString();
    // No longer mutual (their contacts changed, or the other left): the pair goes, and the map counts down.
    g.pairs = g.pairs.filter((p) => !(p.a === memberId || p.b === memberId) || mutual.includes(p.a === memberId ? p.b : p.a));
    const out: { to: string; about: string; reason: string }[] = [];
    for (const other of mutual) {
      let p = g.pairs.find((x) => (x.a === memberId && x.b === other) || (x.b === memberId && x.a === other));
      if (!p) g.pairs.push((p = { a: memberId, b: other, at: now }));
      p.files = true;
      if (p.told || !tell) continue;
      const r1 = knownReason(sideOf(sd, d, memberId, memberId), sideOf(sd, d, other, memberId));
      const r2 = knownReason(sideOf(sd, d, other, other), sideOf(sd, d, memberId, other));
      // No reason, no message: neither of them hears anything.
      if (!r1 || !r2) continue;
      p.told = now;
      p.reason = r1;
      out.push({ to: memberId, about: other, reason: r1 }, { to: other, about: memberId, reason: r2 });
    }
    for (const t of out) {
      const name = T.memberNameById(sd, d, t.about, t.to);
      const w = knownWords({ name, title: null, justJoined: false, reason: t.reason });
      pushBell(d, t.to, { id: `known-pair:${T.pubId(t.about)}`, at: now, line: w.bell, sub: t.reason, href: `/?p=network&hi=${encodeURIComponent(T.pubId(t.about))}` });
    }
    return out;
  });
  for (const t of told) await tellKnown(t.to, t.about, t.reason, base, nowMs);
  return told.length;
}

let inboxMod: typeof import("./inbox") | null = null;
function pushBell(d: State, memberId: string, e: { id: string; at: string; line: string; sub?: string; href: string }) {
  if (!inboxMod) return;
  inboxMod.pushInbox(d as Parameters<typeof inboxMod.pushInbox>[0], memberId, [{ ...e, kind: "known", alert: "grow" }]);
}

async function tellKnown(to: string, about: string, reason: string, base: string, nowMs: number) {
  if (!base || !emailEnabled()) return;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const idx = T.memberIndex(seed, s);
  const other = idx.byId.get(about);
  if (!other) return;
  const name = T.memberNameById(seed, s, about, to);
  const prof = s.profiles[about] ?? {};
  const joinedAt = s.members.find((m) => m.id === about)?.at;
  const { emailLinker, NOTIFICATIONS_PATH } = await import("./emailIn");
  const link = emailLinker(seed, s, to, base, nowMs);
  const pub = encodeURIComponent(T.pubId(about));
  const mail = knownEmail({ name, title: ownTitle(prof) || null, justJoined: !!joinedAt && nowMs - Date.parse(joinedAt) < 30 * DAY, reason, hiUrl: link(`/?p=network&hi=${pub}`), settingsUrl: link(NOTIFICATIONS_PATH) });
  await sendCapped(to, "known", mail, {}, nowMs);
}

/* ---------- your map: warm paths in layers (lib/paths/layers.ts) ---------- */

/**
 * People the member knows at a company with a warm path who aren't on Merlin yet, with an address Merlin may email:
 * "Invite Pat to make this path stronger". The same gates as every invite (refuseSend: the address's cap, an open
 * invite, never-email, a test address) and as Invite the fractionals you know (nobody invited by anyone in
 * REINVITE_DAYS, nobody this member ever invited), and never anyone at a company outside the US or in California,
 * nor a profile known to be in California. Keyed by an id that names them for this member alone; the address stays here.
 */
function nudgeTargets(seed: Seed, s: State, me: Member, nowMs: number): Map<string, { email: string; name: string; co: string }> {
  const out = new Map<string, { email: string; name: string; co: string }>();
  const L = warmLayersOf(seed, s, me, nowMs);
  const f = foundFor(seed, s, me, nowMs);
  const w = worldOf(seed, s, nowMs);
  const g = T.graph(seed, s);
  const members = memberEmails(seed, s);
  const grow = s.grow;
  const recent = new Set((grow?.invites ?? []).filter((x) => nowMs - Date.parse(x.at) < REINVITE_DAYS * DAY).map((x) => x.to));
  const mine = new Set((grow?.invites ?? []).filter((x) => x.by === me.id).map((x) => x.to));
  const seen = new Set<string>();
  for (const [co, x] of L.cos) {
    const geo = T.namesGeo(g.companies.get(co), s);
    if (geo.country !== "United States" || inCalifornia(geo.region)) continue;
    for (const key of x.keys) {
      const c = f.contacts.get(key);
      const email = cleanEmail(c?.email);
      if (!c || !email || c.member || seen.has(email)) continue;
      seen.add(email);
      const name = String(c.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (!name || name.includes("@") || members.has(email) || (c.slug && w.caSlugs.has(c.slug))) continue;
      const k = mailKey(email);
      if (recent.has(k) || mine.has(k) || looksLikeTestAccount({ name, email }, madeUp(seed)) || refuseSend(seed, s, me, email, nowMs)) continue;
      out.set(candId(me.id, email), { email, name, co });
    }
  }
  return out;
}

export interface MapView extends GrowMap {
  me: { name: string; initials: string };
  /** Invites the member can still send today from the map's nudges (the single invite's ONE_DAILY). */
  inviteRoom: number;
  /** The member's own setting for layer 3 (Settings, Privacy). */
  sightShare: boolean;
  /** Some connections' lines of sight were still being worked out: a later look has them. */
  partial?: boolean;
}

const mapFor = (seed: Seed, s: State, me: Member, nowMs: number): MapView => runSync(mapSteps(seed, s, me, nowMs));
/** The same for a page: everyone else is served between its steps, and while it works out who the member knows (the slow part). */
async function mapReady(seed: Seed, s: State, me: Member, nowMs: number): Promise<MapView> {
  await foundReady(seed, s, me, nowMs, true);
  return runSliced(mapSteps(seed, s, me, nowMs), "map");
}
function* mapSteps(seed: Seed, s: State, me: Member, nowMs: number): Steps<MapView> {
  const idx = T.memberIndex(seed, s);
  const g = T.graph(seed, s);
  const tracks = T.tracksOf(seed, s);
  const L = warmLayersOf(seed, s, me, nowMs);
  yield;
  const targets = new Set([...(s.pipeline?.[me.id]?.entries ?? []).filter((e) => e.stage !== "lost").map((e) => e.companyId), ...(s.follows?.[me.id] ?? [])]);
  // DATA-9: the member's ideal client orders the list (a locked company reads its free facts alone, as its row shows).
  const icp = T.idealIcpOf(seed, s, me.id);
  const one = (v: string | null | undefined) => (v ? [v] : []);
  const touched = new Set([...foundFor(seed, s, me, nowMs).contacts.values()].filter((c) => c.member && tieToPeer(c, nowMs) !== "never").map((c) => c.member!));
  const frs: MapFrIn[] = [...L.links].map(([id, k]) => ({ id: T.pubId(id), name: T.memberNameById(seed, s, id, me.id), title: ownTitle(s.profiles[id] ?? {}) || "", why: k.why, since: k.since, shares: L.sightFrom.includes(id), met: touched.has(id) }));
  // The member's best tie on each path (lib/paths/tieLabel.ts), from their own sources: the people they know there
  // (layer 1), those and the fractionals they are connected with who open it (layer 2), or the fractionals who can
  // reach someone there (layer 3). The same people the row names.
  const f = foundFor(seed, s, me, nowMs);
  const byMember = new Map<string, Evidence[]>();
  for (const c of f.contacts.values()) if (c.member) byMember.set(c.member, [...(byMember.get(c.member) ?? []), ...contactEvidence(c)]);
  const frEvidence = (id: string): Evidence[] => [...(byMember.get(id) ?? []), { kind: "linked" }];
  const tieOf = (x: CoLayer, hidden: boolean): MapCoIn["tie"] => {
    let best: (TieGrade & { line: string | null; via?: string; key?: string }) | null = null;
    const take = (ev: Evidence[], who: { via?: string; key?: string }) => {
      if (!ev.length) return;
      const t = tieView(ev, nowMs);
      if (!best || tieCmp(t, best) < 0) best = { ...t, ...who };
    };
    if (x.layer !== 3)
      for (const key of x.keys) {
        const c = f.contacts.get(key);
        if (!c) continue;
        take(c.member && L.links.has(c.member) ? [...contactEvidence(c), ...frEvidence(c.member)] : contactEvidence(c), c.member && L.links.has(c.member) ? { via: c.member, key } : { key });
      }
    for (const id of x.layer === 2 ? x.links : x.layer === 3 ? x.sight : []) take(frEvidence(id), { via: id });
    if (!best) return null;
    const b = best as TieGrade & { line: string | null; via?: string; key?: string };
    return { label: b.label, last: b.last, line: b.line, ...(b.via && !hidden ? { via: T.pubId(b.via) } : {}), ...(b.key && !hidden ? { key: b.key } : {}) };
  };
  const cos: MapCoIn[] = [];
  let n = 0;
  for (const [id, x] of L.cos) {
    if ((++n & STEP_EVERY) === 0) yield;
    const c = g.companies.get(id);
    if (!c) continue;
    const pub = T.pubId(id);
    const hidden = T.identityHidden(g, s, idx, tracks, me, id);
    cos.push({
      id: pub,
      name: hidden ? null : c.name,
      about: lockedAbout(T.live(c, s, "industry"), T.live(c, s, "employees")),
      target: targets.has(id) || targets.has(pub),
      layer: x.layer,
      // A fractional is never joined to a company still locked to the member (the seat rule, lib/fractionals.ts wireSteps):
      // there the map counts the way and names nobody. A company a warm path opens (lib/paths/opens.ts) shows who.
      via: hidden ? [] : x.links.map((m) => T.pubId(m)),
      ...(hidden && x.links.length ? { viaN: x.links.length } : {}),
      seated: hidden ? [] : (x.seated ?? []).map((m) => T.pubId(m)),
      ...(!hidden && x.now?.length ? { now: x.now.map((m) => T.pubId(m)) } : {}),
      ...(!hidden && x.undated?.length ? { undated: x.undated.map((m) => T.pubId(m)) } : {}),
      sight: x.sight.map((m) => T.pubId(m)),
      know: x.keys.length,
      since: x.since,
      tie: tieOf(x, hidden),
      ...(icp ? ((p) => ({ fit: fitOrder(p), sizeMiss: p.parts.employees === false }))(practiceFit(icp, hidden ? { industries: one(T.live(c, s, "industry")), employees: one(T.live(c, s, "employees")) } : T.fitFactsOf(c, s))) : {}),
    });
  }
  const nudges: MapNudge[] = [...nudgeTargets(seed, s, me, nowMs)].map(([cid, t]) => ({ id: cid, first: t.name.split(" ")[0], co: T.pubId(t.co) }));
  const own = new Set([...T.memberOwnCompanyIds(seed, s, me.id)].map((x) => T.pubId(x)));
  const map = buildMap(frs, cos, own, L.counts.held, nowMs, nudges);
  // The number the network strip shows opens Fractionals' Connected list (lib/peers.ts connectedOf): the same people, so nobody hidden or blocked is counted.
  map.counts.fractionals = [...L.links.keys()].filter((id) => pairOk(seed, s, me.id, id)).length;
  const inviteRoom = Math.max(0, ONE_DAILY - madeToday((s.grow?.invites ?? []).filter((x) => !x.self), me.id, "one", nowMs));
  return { ...map, me: { name: me.name, initials: initialsOf(me.name) }, inviteRoom, sightShare: !!s.profiles[me.id]?.sightShare, ...(L.partial ? { partial: true } : {}) };
}

export async function growMap(token: string | null, nowMs = Date.now()): Promise<MapView | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  return me ? mapReady(seed, s, me, nowMs) : null;
}

/** One member's map counts from a loaded seed and state (the weekly email): the same buildMap as the tile and the map. */
export function mapCountsOf(seed: Seed, s: State, me: Member, nowMs: number): GrowMap["counts"] {
  return mapFor(seed, s, me, nowMs).counts;
}

/** The same, saying whether some connections' lines of sight were still being worked out: an email never says a count that isn't finished. */
export function mapCountsNow(seed: Seed, s: State, me: Member, nowMs: number): { counts: GrowMap["counts"]; partial: boolean } {
  const m = mapFor(seed, s, me, nowMs);
  return { counts: m.counts, partial: !!m.partial };
}

/** Home's "Your map" card, beside the map's counts (owner, Dec 16, 2026: the payoff and the next move, lib/growCore.ts mapCardWords). */
export interface MapCard {
  tab: string;
  head: string;
  line: string | null;
  /** "Build your network": opens Invite the fractionals you know with these ticked. Null with nobody to offer. */
  invite: string | null;
  /** The strongest fractionals the member knows who aren't on Merlin (at most MAP_FACES): initials and one reason. */
  faces: { id: string; name: string; initials: string; why: string }[];
  /**
   * Targets with a warm path (at most MAP_TARGET_CHIPS), fresh signals first, then rotated every 2 days (mapRotate): a logo
   * for one the member can see, a "This company" chip (name null) for one still locked.
   */
  targets: { id: string; name: string | null }[];
  /** The rest of the headline's targets, for the "+N" chip: targets.length + more is always the headline's count. */
  more: number;
  /** The sources that find more fractionals, each connected or not. Google, Granola and Claude only while on for Merlin. */
  find: { k: FindSource; on: boolean; ask?: boolean }[];
}

/**
 * Companies (public and internal ids) with something new in the last MAP_FRESH_DAYS, for Home's map card: a new posting
 * (hiring now), a leader who arrived or left, or a row the member's Crystal Ball kept on one of those days (radar movement).
 */
export function freshCompanies(seed: Seed, s: State, me: Member, nowMs: number): Set<string> {
  const out = new Set<string>();
  const since = nowMs - MAP_FRESH_DAYS * DAY;
  const recent = (iso: string | null | undefined) => {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(t) && t >= since && t <= nowMs + DAY;
  };
  const add = (id: string | null | undefined) => {
    if (!id) return;
    out.add(id);
    out.add(T.pubId(id));
  };
  try {
    const g = T.graph(seed, s);
    for (const t of T.tracksOf(seed, s).values()) if (!t.closedBy && (recent(t.postedAt) || recent(t.firstSeen))) add(g.engagements.get(t.engagementId)?.companyId);
    for (const x of s.leaderArrivals ?? []) if (recent(x.at)) add(x.companyId);
    for (const x of s.leaderDepartures ?? []) if (recent(x.at)) add(x.companyId);
    for (const [day, rows] of Object.entries(s.radar?.members?.[me.id]?.days ?? {})) if (recent(`${day}T23:59:59Z`)) for (const r of rows) add(r.c);
  } catch {
    /* Nothing fresh: the rotation alone. */
  }
  return out;
}

/** Home's tile: the counts and the words, and the card. */
export async function growTile(token: string | null, nowMs = Date.now()) {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const m = await mapReady(seed, s, me, nowMs);
  // Granola is read on the sheet, not on every Home draw (its attendees join once it has been read: lib/growMine.ts).
  const c = await candidatesOf(seed, s, me, nowMs);
  const onMerlin = new Set([...c.members.map((x) => x.id), ...m.frs.map((f) => f.id)]).size;
  const targetCos = m.cos.filter((x) => x.target);
  const h = c.have;
  // Owner, Dec 19, 2026: the card changes at least every 2 days. Fresh signals first, then a 2-day rotation (lib/growCore.ts mapRotate).
  const win = mapWindow(nowMs);
  const fresh = freshCompanies(seed, s, me, nowMs);
  const shownCos = mapRotate(targetCos, MAP_TARGET_CHIPS, `${me.id}:cos`, win, (x) => fresh.has(x.id));
  const faces = mapRotate(c.list.slice(0, MAP_FACE_POOL), MAP_FACES, `${me.id}:faces`, win);
  const card: MapCard = {
    ...mapCardWords({ known: c.found - c.members.length + onMerlin, onMerlin, targets: targetCos.length, offered: c.list.length, faces: faces.length, sources: !!(h.linkedin || h.csv || h.google || h.granola || h.claude) }),
    faces: faces.map((x) => ({ id: x.id, name: x.name, initials: x.initials, why: x.line })),
    targets: shownCos.map((x) => ({ id: x.id, name: x.locked || !x.name ? null : x.name })),
    more: targetCos.length - shownCos.length,
    find: [
      { k: "linkedin" as const, on: h.linkedin },
      ...(h.google === null ? [] : [{ k: "google" as const, on: h.google }]),
      ...(h.granola === null ? [] : [{ k: "granola" as const, on: h.granola }]),
      ...(h.claude === null ? [] : [{ k: "claude" as const, on: h.claude, ask: !h.claude && h.claudeLinked }]),
    ],
  };
  return { counts: m.counts, words: tileWords(m.counts), card };
}

/* ---------- Health: lib/growCore.ts growHealth ---------- */

/* ---------- the scheduler's look ---------- */

let ticking = false;
let lastSweep = 0;
let lastMapLook = 0;
let lastPodLook = 0;
let lastMonthlyLook = 0;
/**
 * Day 3: "Build your first pod" to each member whose nudge is due (lib/table.ts podFor), once ever (Profile.journey.podMailed),
 * through the capped sender: their own switch (the fractionals-you-know emails), hidden and test members, then 3 a week. A
 * member over the cap is asked again next hour; one whose switch is off is never asked again.
 */
export async function podMails(base: string, nowMs = Date.now()): Promise<number> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  let n = 0;
  for (const [id, prof] of Object.entries(s.profiles)) {
    const j = prof?.journey;
    if (!j?.start || j.podMailed || j.podNo) continue;
    const m = T.memberIndex(seed, s).byId.get(id);
    if (!m) continue;
    const pod = podFor(seed, s, m, nowMs);
    if (!pod?.joined.length) continue;
    const { emailLinker, NOTIFICATIONS_PATH } = await import("./emailIn");
    const link = emailLinker(seed, s, m.id, base, nowMs);
    const mail = podEmail({ head: podHead(pod), joined: pod.joined, shared: pod.shared.length, url: link("/?p=pods"), settingsUrl: link(NOTIFICATIONS_PATH) });
    const r = await sendCapped(m.id, "pod", mail, {}, nowMs);
    if (r === "cap" || r === "failed") continue;
    await T.mutate((s2) => {
      const jj = s2.profiles[m.id]?.journey;
      if (jj) jj.podMailed = new Date(nowMs).toISOString();
    });
    if (r === "sent") n++;
  }
  return n;
}

/**
 * Every few minutes: invites whose person joined (by their address), the day-5 reminders, the day-8
 * closes, queued invites as today's room opens, the mutual sweep for members whose sources changed,
 * and hourly the map's bell. Never throws. Counts only in what it returns.
 */
/**
 * Whether growTick's write would change anything (reads only, the same tests as the write): an invite
 * whose person joined, one to close, a reminder due, or a queued invite with room to go today.
 */
export function inviteWork(seed: Seed, s: State, nowMs: number): boolean {
  const g = s.grow;
  if (!g?.invites?.length) return false;
  const open = g.invites.filter((x) => !x.joined);
  if (!open.length) return false;
  const byMail = new Map<string, Member & { at?: string }>();
  for (const m of s.members) if (m.email) byMail.set(mailKey(m.email), m);
  for (const m of seed.members) if (m.email && !byMail.has(mailKey(m.email))) byMail.set(mailKey(m.email), m);
  const noMail = new Set(g.noMail ?? []);
  for (const inv of open) {
    const m = byMail.get(inv.to);
    const ref = s.members.find((x) => x.referredBy === inv.by && x.at >= inv.at && !!inv.email && x.email?.toLowerCase() === inv.email) ?? connectJoin(s, inv);
    const who = (m && ((m as { at?: string }).at ?? "") >= inv.at ? m : null) ?? ref ?? null;
    if (who && who.id !== inv.by) return true;
    if (closeDue(inv, nowMs)) return true;
    if (remindDue(inv, nowMs) && inv.email && !noMail.has(inv.to)) return true;
    if (inv.queued && inv.email && !noMail.has(inv.to) && !s.closures?.[inv.by] && capRoom(g, addrKey(inv.email), nowMs) > 0 && (inv.src === "contacts" ? MANY_DAILY : ONE_DAILY) - sentToday(g.invites, inv.by, inv.src, nowMs) > 0) return true;
  }
  return false;
}

export async function growTick(nowMs = Date.now(), origin?: string): Promise<{ joined: number; reminded: number; closed: number; sent: number; told: number; bells: number }> {
  const out = { joined: 0, reminded: 0, closed: 0, sent: 0, told: 0, bells: 0 };
  if (ticking) return out;
  ticking = true;
  try {
    inboxMod ??= await import("./inbox");
    const base = baseUrl(origin);
    const s0 = await loadState();
    if (!s0.grow && !Object.keys((s0 as { network?: object }).network ?? {}).length && !Object.keys((s0 as { paths?: object }).paths ?? {}).length) return out;
    const joinedNow: { by: string; member: string }[] = [];
    // A write only when an invite changes: this runs on members' visits, and every write builds every member's table again.
    const work = inviteWork(await loadSeed(), s0, nowMs);
    const due = !work ? { reminders: [], sends: [], seed: await loadSeed(), s: s0 } : await T.mutate((s, seed) => {
      const g = growOf(s);
      const byMail = new Map<string, Member & { at?: string }>();
      for (const m of s.members) if (m.email) byMail.set(mailKey(m.email), m);
      for (const m of seed.members) if (m.email && !byMail.has(mailKey(m.email))) byMail.set(mailKey(m.email), m);
      const now = new Date(nowMs).toISOString();
      const reminders: { inv: MailInvite; inviter: string }[] = [];
      for (const inv of g.invites) {
        if (!inv.joined && !inv.wrong) {
          const m = byMail.get(inv.to);
          // Joined after the invite, by the invited address: accepted. (A join through the link with another address counts by referredBy.)
          const ref = s.members.find((x) => x.referredBy === inv.by && x.at >= inv.at && !!inv.email && x.email?.toLowerCase() === inv.email) ?? connectJoin(s, inv);
          const who = (m && ((m as { at?: string }).at ?? "") >= inv.at ? m : null) ?? ref ?? null;
          if (who && who.id !== inv.by) {
            inv.joined = who.id;
            // An address nobody is sure of can be a stranger's: they joined from this invite, and never as the person it was for.
            if (!inv.self && inv.nk && !inv.path.startsWith("/claim/") && nameKeyOf(who.name) !== inv.nk) inv.other = true;
            inv.joinedAt = (who as { at?: string }).at ?? now;
            delete inv.queued;
            delete inv.email;
            delete inv.name;
            out.joined++;
            joinedNow.push({ by: inv.by, member: who.id });
            // Connect: they joined through the member's link and are connected now. The member hears it once.
            if (inv.collab) connectedBell(s, inv.by, who.id, who.name, now);
            continue;
          }
        }
        if (closeDue(inv, nowMs)) {
          inv.closed = now;
          delete inv.queued;
          delete inv.email;
          delete inv.name;
          out.closed++;
          continue;
        }
        if (remindDue(inv, nowMs) && inv.email && !g.noMail.includes(inv.to)) {
          inv.reminded = now;
          if (capTake(g, addrKey(inv.email), nowMs)) reminders.push({ inv: { ...inv }, inviter: inv.by });
        }
      }
      // The queue: invites waiting for today's room, oldest first, as long as each address is under its cap.
      const sends: Outgoing[] = [];
      const idx = T.memberIndex(seed, s);
      for (const inv of g.invites.filter((x) => x.queued && x.email).sort((a, b) => a.at.localeCompare(b.at))) {
        const inviter = idx.byId.get(inv.by);
        if (!inviter || s.closures?.[inv.by]) continue;
        const room = (inv.src === "contacts" ? MANY_DAILY : ONE_DAILY) - sentToday(g.invites, inv.by, inv.src, nowMs);
        if (room <= 0 || g.noMail.includes(inv.to) || !capTake(g, addrKey(inv.email!), nowMs)) continue;
        delete inv.queued;
        inv.sent = now;
        // The link is open 7 days from the day it really went out.
        inv.at = now;
        if (!base || !emailEnabled()) continue;
        const { mail, stop } = inviteMailOf(seed, s, inviter, inv, base, favorFor(seed, s, inviter, { first: inv.name ?? null, fn: null, seatCos: [] }));
        sends.push(kept(s, inv.by, now, { inv: inv.id, to: inv.email!, mail, stop }));
      }
      return { reminders, sends, seed, s };
    });
    if (base && emailEnabled()) {
      for (const r of due.reminders) {
        const inviter = T.memberIndex(due.seed, due.s).byId.get(r.inviter);
        if (!inviter || !r.inv.email) continue;
        const left = Math.ceil((expOf(r.inv.at) - nowMs) / DAY);
        const mail = remindEmail({ inviter: inviter.name, daysLeft: left, link: inviteLink(due.seed, due.s, r.inv, base), stopUrl: `${base}/api/grow/stop?i=${encodeURIComponent(r.inv.id)}` });
        if (await sendEmail(r.inv.email, mail.subject, mail.text, mail.html, { fromName: mail.fromName, unsubscribeUrl: `${base}/api/grow/stop?i=${encodeURIComponent(r.inv.id)}` }).catch(() => false)) out.reminded++;
      }
      for (const x of due.sends) if ((await deliver(x)) === "sent") out.sent++;
    }
    // The mutual sweep, at most every 5 minutes: members whose files changed since the last look.
    if (nowMs - lastSweep >= 5 * 60_000) {
      lastSweep = nowMs;
      const s1 = await loadState();
      const seed1 = await loadSeed();
      const g = s1.grow;
      // Pairs kept before pairs were made from files alone: looked at once, quietly, and counted in one log line.
      const old = (g?.pairs ?? []).filter((p) => !p.files);
      const check = new Set(old.flatMap((p) => [p.a, p.b]));
      const ids = new Set<string>([...Object.keys((s1 as { paths?: object }).paths ?? {}), ...(g?.pairs ?? []).flatMap((p) => [p.a, p.b])]);
      for (const id of ids) {
        const stamp = filesStampOf(s1, id);
        const changed = filesPart(stamp) !== filesPart(g?.swept[id]);
        if (!changed && !check.has(id)) continue;
        // Told only on a change (swept before), a fresh join, or contacts brought in lately: the first look at old contacts is kept quiet.
        if (isTest(seed1, s1, id)) continue;
        const joinedAt = s1.members.find((m) => m.id === id)?.at;
        const newest = Math.max(0, ...stamp.split("|").filter(Boolean).map((t) => Date.parse(t)).filter(Number.isFinite));
        const tell = changed && !!stamp && (!!g?.swept[id] || (!!joinedAt && nowMs - Date.parse(joinedAt) < 30 * DAY) || nowMs - newest < 2 * DAY);
        out.told += await sweepMember(id, tell, base, nowMs);
      }
      if (old.length) {
        const left = await T.mutate((d) => {
          const gg = growOf(d);
          gg.pairs = gg.pairs.filter((p) => p.files);
          return new Set(gg.pairs.map((p) => `${p.a}|${p.b}`));
        });
        const gone = old.filter((p) => !left.has(`${p.a}|${p.b}`));
        console.log(`grow: ${old.length} earlier pairs checked, ${old.length - gone.length} kept, ${gone.length} dropped (${gone.filter((p) => p.told).length} of those were told)`);
      }
    }
    // Day 3's "Build your first pod" email (lib/day1.ts podNudge), once per member, hourly at most.
    if (nowMs - lastPodLook >= 60 * 60_000) {
      lastPodLook = nowMs;
      out.sent += await podMails(base, nowMs);
      // A website builder Merlin can connect now, told once to the members who asked (lib/site/built.ts, RN_SITE_CONNECT).
      if (siteConnectOn()) out.sent += await (await import("./site/built")).tellReady(base, nowMs);
    }
    // "Fractionals to invite", once a month (lib/inviteMonthly.ts, RN_INVITE_MONTHLY=1): hourly on its mornings only.
    if (!cadenceOn() && monthlyOn() && monthlyDue(nowMs) && nowMs - lastMonthlyLook >= 60 * 60_000) {
      lastMonthlyLook = nowMs;
      const im = await import("./inviteMonthly");
      out.sent += await im.monthlyInvites(base, nowMs);
      // Someone's list couldn't be read (a start still warming up): the very next look tries again.
      if (im.monthlyUnread()) lastMonthlyLook = 0;
    }
    // The scheduled emails, each in the member's own time zone (lib/cadence, RN_EMAIL_CADENCE=1). Every look: each member's hours are their own.
    if (cadenceOn()) out.sent += await (await import("./cadence/run")).scheduledEmails(base, nowMs);
    // The map's bell: someone the member knows joined or added a seat, and new warm paths opened. Hourly, and at once after a join.
    if (joinedNow.length || nowMs - lastMapLook >= 60 * 60_000) {
      lastMapLook = nowMs;
      out.bells += await mapBells(nowMs);
    }
  } catch (e) {
    console.error("grow tick failed", e instanceof Error ? e.message : "error");
  } finally {
    ticking = false;
  }
  return out;
}

/**
 * The bell when a fractional the member is connected with joins (or adds a seat) and warm paths go through them now
 * (layer 2): "<Name> joined Merlin. N new warm paths opened for you. K of your warm paths are stronger now (they were
 * there through someone you know). L are on your target list." Once per change; the first look only notes what is
 * there. Only layer 2 is kept to compare (the companies a connection opens), so the state stays small, and a write
 * happens only when one of them moved.
 */
export async function mapBells(nowMs = Date.now()): Promise<number> {
  inboxMod ??= await import("./inbox");
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const idx = T.memberIndex(seed, s);
  // Only members who know someone: the rest have no layer 2 to change.
  const who = new Set<string>();
  for (const p of pairsOf(s.grow)) (who.add(p.a), who.add(p.b));
  for (const i of s.grow?.invites ?? []) if (i.joined) who.add(i.by);
  for (const i of s.peers?.invites ?? []) if (i.joined) who.add(i.by);
  for (const m of s.members) if (m.referredBy) who.add(m.referredBy);
  for (const q of s.peers?.passes ?? []) (who.add(q.by), who.add(q.to));
  const views = new Map<string, MapView>();
  for (const id of [...who].slice(0, 400)) {
    const m = idx.byId.get(id);
    if (m && !s.closures?.[id]) views.set(id, mapFor(seed, s, m, nowMs));
  }
  const strongOf = (v: MapView) => v.cos.filter((c) => c.layer === 2).map((c) => c.id);
  // Only the maps that moved since the last look are written: a write builds every member's table again.
  const same = (a: string[] | undefined, b: string[]) => !!a && a.length === b.length && b.every((x) => a.includes(x));
  for (const [id, v] of views) {
    const seen = s.grow?.mapSeen?.[id];
    if (seen && same(seen.cos, strongOf(v)) && same(seen.frs, v.frs.map((f) => f.id))) views.delete(id);
  }
  if (!views.size) return 0;
  return T.mutate((d) => {
    const g = growOf(d);
    let n = 0;
    const now = new Date(nowMs).toISOString();
    for (const [id, v] of views) {
      const seen = g.mapSeen[id];
      const cos = strongOf(v);
      const frs = v.frs.map((f) => f.id);
      g.mapSeen[id] = { at: now, cos, frs };
      if (!seen) continue;
      const before = new Set(seen.cos);
      const fresh = v.cos.filter((c) => c.layer === 2 && !before.has(c.id));
      if (!fresh.length) continue;
      // Who opened them: a fractional new to the map first (they joined), else the one with the most of them (a seat added).
      const newFr = v.frs.filter((f) => !seen.frs.includes(f.id));
      const by = [...(newFr.length ? newFr : v.frs)].sort((a, b) => fresh.filter((c) => c.via.includes(b.id)).length - fresh.filter((c) => c.via.includes(a.id)).length)[0];
      // A Connect said yes to has its own bell line (connectAct).
      if (!by || (newFr.includes(by) && by.why === "asked")) continue;
      // Stronger: the member already knew someone there (layer 1 before), so the path was warm and is stronger now.
      const stronger = fresh.filter((c) => c.know > 0).length;
      const line = mapBellLine(by.name, fresh.length, fresh.filter((c) => c.target).length, newFr.includes(by), stronger);
      pushBell(d, id, { id: `map:${by.id}:${now.slice(0, 13)}`, at: now, line, href: "/?p=network&map=1" });
      n++;
    }
    return n;
  });
}

/** Read the counts a member's capped emails used this week (for the checks and Notifications). */
export const capUsed = (g: GrowState | undefined, key: string, nowMs: number) => (g ? 3 - capRoom(g, key, nowMs) : 0);
export { fnWords };
