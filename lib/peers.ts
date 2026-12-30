/**
 * Peers, the server's half (lib/peersCore.ts has the rules, the words and what the app gets):
 *
 *   GET /api/table?peers=1            PeersView: the Peers page (peersView)
 *   GET /api/table?peers=home         PeersHome: Home's From your peers (peersHome)
 *   GET /api/table?peers=picks&c=ID[&role=ID][&for=team]   PeerPicks: who to pass a company to, or team up with (peerPicks)
 *   POST { action: { type: "peer.*" } }   performPeer
 *
 * The sections of the Peers page, for the signed-in member only:
 *  - Fractionals you already know: members and seat holders matched to the member's OWN LinkedIn
 *    import, Google contacts (RN_GOOGLE) and conversations (lib/paths contactsOf, matched precisely
 *    as Smart ways in matches them). Built from that member's sources alone and sent to them alone.
 *    A seat holder not on Merlin is named there by the name in the member's own contact, never by a
 *    name Merlin holds that the member hasn't unlocked.
 *  - Peers who serve your kind of clients: members in complementary functions, ranked by the
 *    member's Crystal Ball companies they hold seats at and by their kind of client.
 *  - Your circle (or the one Merlin proposes), and the leads and teams between the member and peers.
 *
 * Privacy, every answer: only members who have signed in, never one who is out of the directory
 * (said no, or hides their name on their seats: the directory's own rule; unless the two already
 * talk), never a block either way, never an email address. A member with Open to leads off is never
 * offered for a lead, and a pass to them is refused. A peer's seats
 * are the seats the directory already shows the member (lib/fractionals.ts, with its locks), and a
 * company is named only where the member can see its name. A member's Google or LinkedIn contacts
 * are never read for anyone else. The one thing a peer can open for another is the lead they pass:
 * that company (and its open roles' postings) opens for the member it went to, free (giftCompany).
 */
import { noOf, Room } from "./room";
import { podsOn } from "./pods/core";
import { randomBytes } from "crypto";
import { initials } from "./initials";
import { ownTitle } from "./memberName";
import { crystalFits } from "./idealClient";
import { publicBase } from "./links";
import { SENDING, giveAddress, referRefusal, takeAddress, type JoinFace } from "./grow";
import { mailUndo, putMail, sendPut, type MailPut } from "./mailOut";
import { onceReplay } from "./once";
import { leadLandingOn } from "./landing";
import { askOf, asksBy, asksTo, withJoinEmail } from "./growCore";
import { ActionError, inviteCode, fractionalInternals as F, isAdmin, carriedAcross, committedVersion, isCommittedState, loadSeed, loadState, memberByToken, normName, tableInternals as T, type Member, type Seed, type State } from "./table";
import { HIDDEN_COMPANY, REFERRAL_BONUS, functionOf } from "./tableFields";
import { forWhom, type ForWhom } from "./oppKind";
import { baseSteps, clientsWithout, fractionalRecords, recordSteps } from "./fractionals";
import { runSync, STEP_EVERY, type Steps } from "./stepping";
import { handBack, runSliced } from "./radar/steps";
import { timed } from "./slow";
import { directoryCountSteps } from "@/app/post/fractionalsModel";
import { crystalCompanyIds, crystalIdsExcept, warmCrystal } from "./radar";
import { sentRestsOn, type Uncleared } from "./scan/clearedOnFile";
import { connFast } from "./mcp/fast";
import { contactsOf, contactsSteps } from "./paths";
import { personOfContact } from "./paths/find";
import { worldOf } from "./paths/world";
import { linksOf, pairOk } from "./paths/links";
import { picFor } from "./pictureCore";
import { connectTie, type TieSignals } from "./connectCore";
import { networkOn } from "./google/types";
import { emailEnabled, escHtml, footerNote, mailAsk, mailChain, mailFace, mailFootLink, mailShell, oneLine, sendEmail } from "./email";
import { NOTIFICATIONS_PATH, emailLinker } from "./emailIn";
import { settingsLink } from "./messages";
import { STAGE_WORDS, emptyPipeline, entryAt, isOpen, openEntry, openLead } from "./pipeline";
import type { StoredConversation } from "./messageState";
import { CONNECT_SHOWN, type DayJoin, type DayNetwork, type DayPerson, type DayPod } from "./dayTypes";
import { localDay } from "./localDay";
import { sigAgeDays } from "./radar/types";
import { shortDay } from "./pipeline";
import { isTestRecordName } from "./scan/clean";
import { starterPersonId } from "./starter/types";
import type { Action, ActionResult, FractionalRecFull as FractionalRec } from "./tableTypes";
import {
  LINK_DAYS, OFFER_REST_DAYS, WHY_MAX, REFER_STATUS_WORDS, acceptWords, cleanAddress, cleanPersonName, connectedWords, linkStatus, passStatus,
  type LeadLink, type ReferredRec,
  CIRCLE_MAX, DECLINE_WHYS, DECLINE_WORDS, CIRCLE_POSTS_DAILY, DRAFT_MAX, KNOWN_WORDS, NOTE_MAX, PASS_CREDIT, PASS_DAILY, PASS_FROM, POST_MAX, SECTION_MAX, TEAMS_OPEN, TEAM_DAILY,
  FIND_MAX, FIND_MIN, INVITE_DAILY, INVITE_VIA,
  agoWords, circleFit, circleName, cleanText, complements, emptyPeers, firstOf, inviteNote, joinNote, joinedWords, leadLine, looksLikeTestAccount, monthOf, nameTokensScore, overlapOf, passMessage, promptFor, teamDraft, teamMessage, threadOfConv,
  type InviteIntent, type InviteTo, type InviteVia, type JoinInvite, type JoinRec, type PeerFind, type PeerFindResult, type PeerInvite,
  type Circle, type CircleOffer, type CircleRec, type ClientShape, type KnownFrom, type LeadPass, type LeadRec, type PassFrom, type PeerPick, type PeerPicks, type PeerRec,
  type ConnectedPerson, type ConnectedRec, type ConnectedWhy, type PeersHome, type PeersState, type PeersView, type TeamRec, type TeamUp,
} from "./peersCore";

const DAY = 86_400_000;
const SIGNED_OUT = "You're signed out. Sign in again to see your peers.";
const NOT_TAKING = "They're not taking leads right now.";
const newId = (p: string) => `${p}${randomBytes(8).toString("hex")}`;
const peersOf = (s: State): PeersState => (s.peers ??= emptyPeers());

/* ---------- reading members ---------- */

type Ctx = ReturnType<typeof ctxBuild>;

/** What every answer here reads, once per call: the graph, the members, the viewer's locks and their directory. */
/**
 * The viewer's context per served state (and the directory's records, recsOf): a company's way in asks for the peers'
 * count of each company a list opens (thirty at once), and each built every company's and seat's public id again.
 * Its closures read the state and the viewer only; `nowMs` is the field, set per call.
 */
/** Members whose context and records are kept for one state (functions, and records of the state itself: counted, not weighed). */
const PER_STATE = 60;
const ctxMemo = new WeakMap<State, Map<string, Ctx>>();
/** `kindCut`: listings an app is not given (lib/scan/clearedOnFile.ts). Then it is built for that answer alone, never kept. */
function ctxOf(seed: Seed, s: State, me: Member, nowMs: number, kindCut?: Uncleared): Ctx {
  if (kindCut || !isCommittedState(s)) return ctxBuild(seed, s, me, nowMs, kindCut);
  let per = ctxMemo.get(s);
  if (!per) ctxMemo.set(s, (per = new Map()));
  const hit = per.get(me.id);
  if (hit && hit.seed === seed && hit.me.id === me.id) return hit.nowMs === nowMs ? hit : { ...hit, nowMs };
  const x = ctxBuild(seed, s, me, nowMs);
  if (per.size >= PER_STATE) per.clear();
  per.set(me.id, x);
  return x;
}
const recsMemo = new WeakMap<State, Map<string, FractionalRec[]>>();
const recsOf = (seed: Seed, s: State, me: Member, nowMs: number): FractionalRec[] => runSync(recsSteps(seed, s, me, nowMs));
/** recsOf in steps (lib/stepping.ts), for a page. */
function* recsSteps(seed: Seed, s: State, me: Member, nowMs: number): Steps<FractionalRec[]> {
  if (!isCommittedState(s)) return yield* recordSteps(seed, s, me, nowMs);
  let per = recsMemo.get(s);
  if (!per) recsMemo.set(s, (per = new Map()));
  const k = `${me.id}:${Math.floor(nowMs / 60_000)}`;
  const hit = per.get(k);
  if (hit) return hit;
  const r = yield* recordSteps(seed, s, me, nowMs);
  if (per.size >= PER_STATE) per.clear();
  per.set(k, r);
  return r;
}
function ctxBuild(seed: Seed, s: State, me: Member, nowMs: number, kindCut?: Uncleared) {
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const tracks = T.tracksOf(seed, s);
  const p = s.peers ?? emptyPeers();
  const hiddenCo = (companyId: string) => T.identityHidden(g, s, idx, tracks, me, companyId);
  const blocked = (a: string, b: string) => (s.blocks?.[a] ?? []).includes(b);
  const mutedBy = (who: string, of: string) => (p.mutes[who] ?? []).includes(of);
  const prof = (id: string) => s.profiles[id] ?? {};
  const fnOfMember = (id: string): string | null => {
    const m = idx.byId.get(id);
    const pr = prof(id);
    const f = pr.function ?? functionOf(pr.title || m?.title);
    return f && f !== "Other" ? f : null;
  };
  const titleOf = (id: string) => {
    return ownTitle(prof(id));
  };
  const shapeOf = (id: string): ClientShape | null => {
    const icp = prof(id).icp;
    return icp && (icp.industries.length || icp.employees.length) ? { industries: icp.industries, employees: icp.employees } : null;
  };
  /**
   * Out of the directory, by the directory's own rule (lib/fractionals.ts hiddenMember): they said no,
   * turned Referral partners off before choosing, hide their name on their seats, or closed their account.
   */
  const hidden = (id: string) =>
    !!s.closures?.[id] || !!prof(id).nameHidden || prof(id).fractionals === false || (prof(id).fractionals === undefined && !!prof(id).partnersOff);
  /** Turned Open to leads off on their card: nobody can pass them a company. */
  const leadsOff = (id: string) => !!prof(id).leadsOff;
  // The conversations between the viewer and each member, newest last message first.
  const convWith = new Map<string, StoredConversation>();
  const lastAt = (c: StoredConversation) => c.messages[c.messages.length - 1]?.at ?? c.createdAt;
  for (const c of s.conversations ?? []) {
    const other = c.a === me.id ? c.b : c.b === me.id ? c.a : null;
    if (!other) continue;
    const had = convWith.get(other);
    if (!had || lastAt(had) < lastAt(c)) convWith.set(other, c);
  }
  /** The two already work together: a conversation, a lead passed, a team. */
  /** Worked together for real: a lead passed either way, or a team. (A conversation alone is only "You've messaged".) */
  const workedWith = (id: string) => p.passes.some((x) => (x.by === me.id && x.to === id) || (x.to === me.id && x.by === id)) || p.teams.some((t) => (t.by === me.id && t.with === id) || (t.with === me.id && t.by === id));
  const related = (id: string) => convWith.has(id) || workedWith(id);
  /**
   * A member the viewer can see as a peer: signed in, not them, not an admin (Revenue Nomad staff),
   * no block either way, and in the directory unless the two already work together.
   */
  // A test member (lib/testMembers.ts) is nobody's peer, and sees no real members as peers.
  // An account that reads as a test one (a "Test T." name, an address at a test domain: peersCore looksLikeTestAccount) is treated the same way.
  const madeUp = madeUpSeed(seed);
  const testish = (id: string) => idx.test.has(id) || ((m) => !!m && looksLikeTestAccount(m, madeUp))(idx.byId.get(id));
  const meTest = testish(me.id);
  const peerOk = (id: string) => id !== me.id && idx.byId.has(id) && testish(id) === meTest && !isAdmin(idx.byId.get(id)!) && T.signedIn(s, idx, id) && !blocked(id, me.id) && !blocked(me.id, id) && (!hidden(id) || related(id));
  /**
   * The name the viewer sees: the way the member chose to show to other members (lib/memberName.ts,
   * one rule with the directory, the seats and Messages): in full only when they show in the
   * directory, else first name and last initial, or hidden.
   */
  const nameOf = (id: string) => T.memberNameById(seed, s, id, me.id);
  const companyKind = (companyId: string) => {
    const c = g.companies.get(companyId);
    if (!c) return null;
    const cut = kindCut?.companies.has(companyId) ? (k: string) => T.valueOf(c, s, k)?.by === "scan" : null;
    // "SaaS company of 51–200 people": read after "a" ("a SaaS company of 51–200 people"), and never the name.
    const ind = cut?.("industry") ? null : T.live(c, s, "industry");
    const emp = cut?.("employees") ? null : T.live(c, s, "employees");
    return ind ? `${ind} company${emp ? ` of ${emp} people` : ""}` : emp ? `company of ${emp} people` : null;
  };
  /** A record someone made to try Merlin ("Northwind Test Company", lib/scan/clean.ts isTestRecordName): never named, or counted as a company both know, for a real member (DATA-5). */
  const testCo = (companyId: string) => !meTest && isTestRecordName(g.companies.get(companyId)?.seedFields.name ?? g.companies.get(companyId)?.name);
  const companyName = (companyId: string) => (g.companies.has(companyId) && !hiddenCo(companyId) && !testCo(companyId) ? g.companies.get(companyId)!.name : null);
  // One list of ids for everyone who reads this graph, a company's and a seat's told apart by the graph itself.
  const ids = T.pubIndexOf(g);
  const among = (all: ReadonlyMap<string, unknown>) => ({ get: (pub: string): string | undefined => ((id) => (id !== undefined && all.has(id) ? id : undefined))(ids.get(pub)) });
  const pubCompany = among(g.companies);
  const pubSeat = among(g.engagements);
  const memberByPub = new Map(idx.all.map((m) => [T.pubId(m.id), m] as const));
  return { seed, s, me, nowMs, g, idx, tracks, p, testish, testCo, hiddenCo, blocked, mutedBy, prof, fnOfMember, titleOf, shapeOf, hidden, leadsOff, convWith, related, workedWith, peerOk, nameOf, companyKind, companyName, pubCompany, pubSeat, memberByPub, lastAt };
}

/** The seed is made up (the checks' seeds: every member at example.com), so example.com is no sign of a test account. */
const madeUpSeeds = new WeakMap<object, boolean>();
function madeUpSeed(seed: Seed): boolean {
  let v = madeUpSeeds.get(seed);
  if (v === undefined) {
    v = seed.members.length > 0 && seed.members.every((m) => /@example\.com$/i.test(m.email ?? ""));
    madeUpSeeds.set(seed, v);
  }
  return v;
}

const initialsOf = initials;

/** Where the viewer's latest conversation with a member stands. */
function threadOf(x: Ctx, otherId: string): PeerRec["thread"] | undefined {
  const c = x.convWith.get(otherId);
  return c ? threadOfConv(c, x.me.id, x.nowMs) : undefined;
}

/** An open role's function, title and posted rate as the viewer sees them. */
function roleOf(x: Ctx, roleId: string | undefined, viewer: Member = x.me): { fn: string | null; title: string | null; rate: string | null } | null {
  const e = roleId ? x.g.engagements.get(roleId) : undefined;
  if (!e) return null;
  const cell = (k: string) => {
    const c = T.cellOf(x.s, viewer, e, "engagement", k, x.idx);
    return c.s === "value" ? c.v : null;
  };
  const fn = T.fnOf(e, x.s) ?? functionOf(T.live(e, x.s, "role"));
  return { fn: fn && fn !== "Other" ? fn : null, title: cell("role"), rate: cell("rate") };
}

/** The open roles at a company (internal ids). */
const openRolesAt = (x: Ctx, companyId: string) => [...x.g.engagements.values()].filter((e) => e.companyId === companyId && T.demandRole(x.g, e, x.s, x.tracks));

/**
 * A seat's company goes out with no id when it is locked to the viewer (Free, or the trial past today's
 * opens): the person is described by the company's free facts, never joined to its row in their table.
 * The trial with opens left today reads every company's name already (lib/table.ts shownName), so it keeps the link.
 */
const linkShut = (x: Ctx, companyId: string) => x.hiddenCo(companyId) && !(T.accessFor(x.s, x.me.id, x.nowMs) === "trial" && T.trialOpensLeft(x.s, x.me.id, x.nowMs) > 0);

/** A peer card. `rec`: their directory record as the viewer may see it, when they have one. */
/** A Connect as it goes out: without the seat's id when the viewer doesn't see that seat's company (owner decision 2026-12-10). */
function wireInvite(x: Ctx, inv: NonNullable<FractionalRec["invite"]>): NonNullable<FractionalRec["invite"]> {
  const e = inv.seat ? x.g.engagements.get(x.pubSeat.get(inv.seat) ?? "") : undefined;
  if (e && !x.hiddenCo(e.companyId)) return inv;
  const { seat: _seat, ...rest } = inv;
  return rest;
}

function peerCard(x: Ctx, memberId: string | null, rec: FractionalRec | undefined, known?: { name: string; from: KnownFrom[]; why: string }, cut?: Uncleared): PeerRec {
  const name = memberId ? x.nameOf(memberId) : known?.name ?? rec?.name ?? "A fractional";
  const fn = memberId ? x.fnOfMember(memberId) ?? rec?.fn ?? null : rec?.fn ?? null;
  // What they're working on: their current seats as the directory shows them to the viewer (its locks), the company named only when the viewer can see it.
  const working = memberId && x.hidden(memberId) && !rec
    ? []
    : (rec?.seats ?? [])
        .filter((st) => st.now && !x.testCo(x.pubCompany.get(st.co) ?? ""))
        .slice(0, 3)
        .map((st) => {
          const coId = x.pubCompany.get(st.co) ?? "";
          const seatId = x.pubSeat.get(st.id);
          const e = seatId ? x.g.engagements.get(seatId) : undefined;
          // A seat that came with a listing an app is not given is named by its function alone.
          const role = e && !cut?.ids.has(e.id) ? T.cellOf(x.s, x.me, e, "engagement", "role", x.idx) : null;
          const f = e ? T.fnOf(e, x.s) : null;
          // A company locked to the viewer goes out by its free facts only, with no id (owner decision 2026-12-10).
          return { co: linkShut(x, coId) ? null : st.co, name: x.companyName(coId), kind: x.companyKind(coId), role: role?.s === "value" ? role.v : f ? `Fractional ${f}` : null };
        });
  // Companies both know: their seats at companies the viewer knows by name.
  const both = [...new Set((rec?.seats ?? []).map((st) => x.companyName(x.pubCompany.get(st.co) ?? "")).filter((n): n is string => !!n))].slice(0, 4);
  const card: PeerRec = {
    id: memberId ? T.pubId(memberId) : rec?.id ?? "",
    ...(memberId ? { memberId: T.pubId(memberId), pic: picOf(x, memberId) } : {}),
    name,
    first: firstOf(name),
    initials: initialsOf(name),
    title: memberId ? x.titleOf(memberId) || rec?.title || "" : rec?.title ?? "",
    fn,
    level: rec?.level ?? null,
    onMerlin: !!memberId,
    working,
    both,
    ...(known ? { known: { from: known.from, why: known.why } } : {}),
  };
  if (memberId) {
    const t = threadOf(x, memberId);
    if (t) card.thread = t;
    if (x.mutedBy(x.me.id, memberId)) card.muted = true;
    const toThem = x.p.passes.filter((q) => q.by === x.me.id && q.to === memberId).length;
    const fromThem = x.p.passes.filter((q) => q.to === x.me.id && q.by === memberId).length;
    if (toThem || fromThem) card.passed = { toThem, fromThem };
    const teams = x.p.teams.filter((t) => t.status === "active" && ((t.by === x.me.id && t.with === memberId) || (t.with === x.me.id && t.by === memberId))).map((t) => t.id);
    if (teams.length) card.teams = teams;
    if (rec?.connected) card.connected = true;
  } else if (rec?.invite) card.invite = wireInvite(x, rec.invite);
  return card;
}

/* ---------- leads and teams as the viewer sees them ---------- */

function leadRec(x: Ctx, q: LeadPass): LeadRec {
  const toMe = q.to === x.me.id;
  const otherId = toMe ? q.by : q.to;
  // Named the way they chose to show to other members (lib/memberName.ts), as everywhere.
  const otherName = x.nameOf(otherId);
  const name = x.companyName(q.companyId);
  const role = roleOf(x, q.roleId);
  const entry = q.entryId ? x.s.pipeline?.[q.to]?.entries.find((e) => e.id === q.entryId) : undefined;
  const seen = x.p.seen[x.me.id] ?? "";
  return {
    id: q.id,
    side: toMe ? "to-you" : "from-you",
    who: { id: T.pubId(otherId), name: otherName, first: firstOf(otherName) },
    company: T.pubId(q.companyId),
    name,
    kind: x.companyKind(q.companyId),
    role: role?.fn ?? null,
    rate: role?.rate ?? null,
    line: toMe ? leadLine({ from: otherName, company: name ?? x.companyKind(q.companyId) ?? "a company", role: role?.fn, rate: role?.rate }) : `You referred ${name ?? "a company"} to ${firstOf(otherName)}`,
    note: q.note,
    from: q.from,
    at: q.at,
    status: q.status,
    ...(q.answeredAt ? { answeredAt: q.answeredAt } : {}),
    ...(q.status === "declined" && q.why && DECLINE_WORDS[q.why] ? { why: DECLINE_WORDS[q.why] } : {}),
    // The peer's deal there, for the passer: only whether it was won (never its stage, notes or who they wrote to).
    ...(entry?.stage === "won" ? { won: true } : {}),
    // The recipient's own deal: its stage, Target until their note goes out. Never shown to the passer.
    ...(toMe && entry ? { stage: STAGE_WORDS[entry.stage] } : {}),
    ...(q.conversationId ? { conversationId: q.conversationId } : {}),
    ...(!toMe && q.paid ? { credited: PASS_CREDIT } : {}),
    ...((toMe ? q.status === "new" : q.status === "taken") && (q.answeredAt ?? q.at) > seen ? { fresh: true } : {}),
    ...(q.opened ? { opened: true as const } : {}),
  };
}

function teamRec(x: Ctx, t: TeamUp): TeamRec {
  const invited = t.by === x.me.id;
  const otherId = invited ? t.with : t.by;
  const otherName = x.nameOf(otherId);
  const stageAt = (memberId: string) => {
    const e = entryAt(x.s.pipeline?.[memberId], t.companyId);
    return e ? STAGE_WORDS[e.stage] : null;
  };
  const seen = x.p.seen[x.me.id] ?? "";
  return {
    id: t.id,
    company: T.pubId(t.companyId),
    name: x.companyName(t.companyId),
    kind: x.companyKind(t.companyId),
    status: t.status,
    invited,
    with: { id: T.pubId(otherId), name: otherName, first: firstOf(otherName), title: x.titleOf(otherId), fn: x.fnOfMember(otherId) },
    me: { fn: x.fnOfMember(x.me.id) },
    at: t.at,
    conversationId: t.conversationId,
    draft: t.draft ? { text: t.draft.text, by: t.draft.by === x.me.id ? "you" : "them", at: t.draft.at } : null,
    // A team shares where each side's deal at this company stands (the stage only, never notes or who they wrote to).
    stages: { you: stageAt(x.me.id), them: t.status === "active" ? stageAt(otherId) : null },
    ...(t.left ? { left: t.left.by === x.me.id ? ("you" as const) : ("them" as const) } : {}),
    ...(!invited && t.status === "invited" && t.at > seen ? { fresh: true } : {}),
  };
}

/* ---------- circles ---------- */

const circleOfMember = (p: PeersState, id: string) => p.circles.find((c) => c.members.some((m) => m.id === id)) ?? null;

function circleRec(x: Ctx, c: Circle, recs: FractionalRec[]): CircleRec {
  const month = monthOf(x.nowMs);
  const prev = monthOf(Date.parse(`${month}-01T00:00:00Z`) - DAY);
  const ids = c.members.map((m) => m.id);
  const members = ids
    .filter((id) => x.idx.byId.has(id))
    .map((id) => {
      const n = x.nameOf(id);
      return { id: T.pubId(id), name: n, first: firstOf(n), initials: initialsOf(n), title: x.titleOf(id), fn: x.fnOfMember(id), ...(id === x.me.id ? { you: true } : {}) };
    });
  const muted = new Set(x.p.mutes[x.me.id] ?? []);
  const visible = c.posts.filter((p) => (p.month === month || p.month === prev) && !muted.has(p.by) && !x.blocked(x.me.id, p.by) && !x.blocked(p.by, x.me.id));
  const read = c.readAt[x.me.id] ?? "";
  const posts = visible.map((p) => {
    const n = x.nameOf(p.by);
    return { id: p.id, mine: p.by === x.me.id, who: { name: n, first: firstOf(n), initials: initialsOf(n) }, at: p.at, text: p.removed ? "" : p.text, ...(p.removed ? { removed: true } : {}) };
  });
  // The viewer's own Crystal Ball companies where someone in the circle holds or held a seat, as the directory shows those seats to the viewer.
  const ball = ballOf(x);
  const ways = new Map<string, { who: string[]; now: boolean }>();
  for (const id of ids) {
    if (id === x.me.id) continue;
    const rec = recs.find((r) => r.memberId === T.pubId(id));
    for (const st of rec?.seats ?? []) {
      const co = x.pubCompany.get(st.co);
      if (!co || !ball.has(co)) continue;
      const w = ways.get(co) ?? { who: [], now: false };
      const first = firstOf(x.idx.byId.get(id)?.name ?? "");
      if (!w.who.includes(first)) w.who.push(first);
      w.now ||= st.now;
      ways.set(co, w);
    }
  }
  return {
    id: c.id,
    name: c.name,
    members,
    size: members.length,
    forming: members.length < 6,
    month,
    prompt: promptFor(month),
    posts,
    unread: visible.filter((p) => p.by !== x.me.id && p.at > read).length,
    ways: [...ways.entries()].slice(0, 20).map(([co, w]) => ({ company: linkShut(x, co) ? null : T.pubId(co), name: x.companyName(co), kind: x.companyKind(co), who: w.who, now: w.now })),
  };
}

/** The viewer's Crystal Ball companies (internal ids, every day it keeps). Empty when it can't be read. */
function ballOf(x: Ctx): Set<string> {
  try {
    return crystalCompanyIds(x.seed, x.s, x.me, x.nowMs);
  } catch {
    return new Set();
  }
}

/** "Join a circle": the best circle with room for the viewer, else a new one around their kind of client. */
function offerFor(x: Ctx): CircleOffer {
  const mine = { fn: x.fnOfMember(x.me.id), shape: x.shapeOf(x.me.id) };
  let best: { c: Circle; score: number } | null = null;
  for (const c of x.p.circles) {
    const live = c.members.filter((m) => x.idx.byId.has(m.id));
    if (!live.length || live.some((m) => x.blocked(m.id, x.me.id) || x.blocked(x.me.id, m.id))) continue;
    const score = circleFit({ size: live.length, fns: live.map((m) => x.fnOfMember(m.id) ?? "").filter(Boolean), shape: { industries: c.industries, employees: c.employees } }, mine);
    if (score === null || score < 2) continue;
    if (!best || score > best.score) best = { c, score };
  }
  if (best) {
    const live = best.c.members.filter((m) => x.idx.byId.has(m.id));
    const fns = live.map((m) => x.fnOfMember(m.id)).filter(Boolean);
    return {
      id: best.c.id,
      name: best.c.name,
      // A member out of the directory is counted, never named, to someone not in the circle yet.
      members: live.filter((m) => !x.hidden(m.id)).map((m) => ({ first: firstOf(x.idx.byId.get(m.id)!.name), fn: x.fnOfMember(m.id) })),
      size: live.length,
      why: `${live.length} ${live.length === 1 ? "fractional" : "fractionals"} in ${fns.length ? [...new Set(fns)].slice(0, 3).join(", ") : "other functions"}, who work with your kind of company.`,
    };
  }
  const shape = mine.shape ?? { industries: [], employees: [] };
  return { id: null, name: circleName(shape), members: [], size: 0, why: "No circle fits yet. Start one, and Merlin suggests it to fractionals in other functions who work with the same kind of company." };
}

/** The member a contact of the viewer's is, matched as Fractionals you already know matches them (viewOf). */
function memberOfContact(seed: Seed, s: State, c: ReturnType<typeof contactsOf>["contacts"][number], nowMs: number): string | null {
  if (c.member) return c.member;
  const person = personOfContact(worldOf(seed, s, nowMs), c);
  return (person ? F.personIndex(F.viewGraph(seed, s), s).groups[Number(person.slice(1))]?.member : null) ?? null;
}

/* ---------- who the member is connected with ---------- */

/** Their picture, as the directory shows it: a photo or a logo only while they show in Fractionals. */
const picOf = (x: Ctx, id: string) => picFor(x.prof(id).picture, id, x.prof(id).fractionals === true, T.pubId);
/** A member as the Connected view names them: the way they chose to show to other members, their own title and picture. */
function personOf(x: Ctx, id: string): ConnectedPerson {
  const name = x.nameOf(id);
  return { id: T.pubId(id), name, first: firstOf(name), title: x.titleOf(id), fn: x.fnOfMember(id), pic: picOf(x, id) };
}
/** Which way round a connection came about, read from the referral, the team or the invite that made it. */
function whyOf(x: Ctx, id: string, link: { why: string; since: string }): ConnectedWhy {
  const me = x.me.id;
  if (link.why === "mutual") return "contacts";
  if (link.why === "partner") {
    const between = <V extends { by: string; at: string }>(xs: V[], to: (v: V) => string) => xs.find((v) => v.at === link.since && ((v.by === me && to(v) === id) || (v.by === id && to(v) === me)));
    const q = between(x.p.passes, (v) => v.to);
    if (q) return q.by === me ? "you-referred" : "they-referred";
    const t = between(x.p.teams.filter((v) => v.status !== "declined"), (v) => v.with);
    if (t) return t.by === me ? "you-asked-team" : "they-asked-team";
  }
  if (link.why === "invited") {
    const mine = (x.s.grow?.invites ?? []).some((i) => i.by === me && i.joined === id) || (x.p.invites ?? []).some((i) => i.by === me && i.joined === id) || x.s.members.some((m) => m.id === id && m.referredBy === me);
    return mine ? "your-invite" : "their-invite";
  }
  return "merlin";
}
/**
 * The Connected view (owner, Dec 23, 2026): everyone linksOf ties the member to, newest first. Stricter than the paths
 * engine, which keeps a referral's other side after they hide: nobody hidden, blocked, closed or a test account shows here.
 */
export function connectedOf(x: Ctx): ConnectedRec[] {
  return [...linksOf(x.seed, x.s, x.me)]
    .filter(([id]) => pairOk(x.seed, x.s, x.me.id, id))
    .sort((a, b) => b[1].since.localeCompare(a[1].since) || a[0].localeCompare(b[0]))
    .map(([id, link]) => {
      const c = x.convWith.get(id);
      return { ...personOf(x, id), why: whyOf(x, id, link), ...(c ? { conversationId: c.id } : {}) };
    });
}

/** The requests to connect that wait: theirs for the member's answer, and the member's own. Read through asksTo and asksBy only (lib/growCore.ts). */
export function connectWaits(x: Ctx): { asks: ConnectedPerson[]; asked: ConnectedPerson[] } {
  const links = linksOf(x.seed, x.s, x.me);
  const list = (ids: string[]) => ids.filter((id) => !links.has(id) && pairOk(x.seed, x.s, x.me.id, id)).map((id) => personOf(x, id));
  return { asks: list(asksTo(x.s.grow, x.me.id).map((a) => a.by)), asked: list(asksBy(x.s.grow, x.me.id).map((a) => a.to)) };
}

/* ---------- the views ---------- */

/** The Peers page, in steps: its records are the directory's, thousands of them. */
const viewOf = (seed: Seed, s: State, me: Member, nowMs: number, cut?: Uncleared): Promise<PeersView> => runSliced(viewSteps(seed, s, me, nowMs, cut), "peers");
function* viewSteps(seed: Seed, s: State, me: Member, nowMs: number, cut?: Uncleared): Steps<PeersView> {
  const x = ctxOf(seed, s, me, nowMs, cut);
  yield;
  const recs = yield* recsSteps(seed, s, me, nowMs);
  yield;
  const byMember = new Map(recs.filter((r) => r.memberId).map((r) => [r.memberId!, r] as const));
  const byRid = new Map(recs.map((r) => [r.id, r] as const));
  const myFn = x.fnOfMember(me.id);

  // Fractionals you already know: the viewer's own LinkedIn, Google contacts and conversations, matched as Smart ways in matches them.
  const know: PeerRec[] = [];
  const seenIds = new Set<string>();
  let contacts: ReturnType<typeof contactsOf>["contacts"] = [];
  try {
    contacts = (yield* contactsSteps(seed, s, me, nowMs)).contacts;
  } catch {
    contacts = [];
  }
  yield;
  const w = contacts.length ? worldOf(seed, s, nowMs) : null;
  const groups = F.personIndex(F.viewGraph(seed, s), s).groups;
  let at = 0;
  for (const c of contacts) {
    if ((++at & STEP_EVERY) === 0) yield;
    let memberId = c.member && c.member !== me.id ? c.member : null;
    let rec: FractionalRec | undefined;
    if (!memberId && w) {
      const person = personOfContact(w, c);
      const gr = person ? groups[Number(person.slice(1))] : undefined;
      if (gr?.member && gr.member !== me.id) memberId = gr.member;
      else if (gr && !gr.member) rec = byRid.get(gr.rid);
    }
    if (memberId) {
      if (!x.peerOk(memberId) || seenIds.has(memberId)) continue;
      seenIds.add(memberId);
      know.push(peerCard(x, memberId, byMember.get(T.pubId(memberId)), { name: x.nameOf(memberId), from: c.src as KnownFrom[], why: c.why }, cut));
    } else if (rec && !seenIds.has(rec.id)) {
      seenIds.add(rec.id);
      // Not on Merlin yet: named by the viewer's own contact, never by a name Merlin holds that they haven't unlocked.
      know.push(peerCard(x, null, rec, { name: c.name, from: c.src as KnownFrom[], why: c.why }, cut));
    }
  }
  const knowOrder = (r: PeerRec) => (r.onMerlin ? 0 : 1) + (r.known?.from.includes("messages") ? 0 : 0.5);
  know.sort((a, b) => knowOrder(a) - knowOrder(b) || a.name.localeCompare(b.name));

  yield;
  // Peers who serve your kind of clients: members in complementary functions, the viewer's Crystal Ball and kind of client first.
  const shape = x.shapeOf(me.id);
  // Crystal Ball without the open roles an app is not given: a peer is never counted at a company that is there for one alone.
  const ballCut = cut ? new Set([...crystalIdsExcept(seed, s, me, nowMs, (q) => sentRestsOn(q, cut))].map((id) => T.pubId(id))) : null;
  const serveScored: { r: PeerRec; score: number }[] = [];
  for (const m of x.idx.all) {
    if (seenIds.has(m.id) || !x.peerOk(m.id) || x.hidden(m.id)) continue;
    const fn = x.fnOfMember(m.id);
    if (!complements(myFn, fn)) continue;
    const rec = byMember.get(T.pubId(m.id));
    const ball = ballCut && rec?.ball ? new Set(rec.seats.map((q) => q.co).filter((id) => ballCut.has(id))).size : rec?.ball?.n ?? 0;
    const overlap = overlapOf(shape, x.shapeOf(m.id));
    const serves = rec && (cut ? clientsWithout(seed, s, me, rec, cut.companies) : { line: rec.clients?.line ?? "", fits: !!rec.fits });
    const score = ball * 4 + (serves?.fits ? 3 : 0) + overlap + (rec?.now ? 1 : 0) + (x.related(m.id) ? 1 : 0);
    const card = peerCard(x, m.id, rec, undefined, cut);
    card.why = ball
      ? `Serves ${ball} ${ball === 1 ? "company" : "companies"} in your Crystal Ball`
      : serves?.fits || overlap
        ? `Works with your kind of company${serves?.line ? `: ${serves.line}` : ""}`
        : fn && myFn
          ? `Covers ${fn}. You cover ${myFn}.`
          : fn
            ? `A ${fn} fractional`
            : "A fractional on Merlin";
    serveScored.push({ r: card, score });
  }
  serveScored.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name));

  const inbox = x.p.passes.filter((q) => q.to === me.id && !x.blocked(me.id, q.by)).map((q) => leadRec(x, q)).sort((a, b) => b.at.localeCompare(a.at));
  const sent = x.p.passes.filter((q) => q.by === me.id).map((q) => leadRec(x, q)).sort((a, b) => b.at.localeCompare(a.at));
  const teams = x.p.teams
    .filter((t) => (t.by === me.id || t.with === me.id) && t.status !== "declined" && !(t.status === "invited" && t.with === me.id && x.blocked(me.id, t.by)) && !(t.status === "ended" && nowMs - Date.parse(t.left?.at ?? t.at) > 30 * DAY))
    .map((t) => teamRec(x, t))
    .sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || b.at.localeCompare(a.at));
  const circle = circleOfMember(x.p, me.id);
  const n = s.network?.[me.id];
  const knowShown = know.slice(0, SECTION_MAX);
  // Members this view shows only because the two already work together, though they keep out of the
  // directory (or hide their name): the Fractionals page never lists them (an owner default).
  const unlisted = [...new Set([...knowShown.map((r) => r.memberId), ...inbox.map((l) => l.who.id), ...sent.map((l) => l.who.id), ...teams.map((t) => t.with.id)])].filter(
    (pid): pid is string => !!pid && ((m) => !!m && x.hidden(m.id))(x.memberByPub.get(pid)),
  );
  const serve = serveScored.slice(0, SECTION_MAX).map((x) => x.r);
  yield;
  // The page's own count (Find fractionals), by the page's own function: one card a person, and the members with no seat on file.
  const everyone = yield* directoryCountSteps(recs, { know: knowShown, serve, inbox, sent, teams, unlisted });
  yield;
  return {
    fn: myFn,
    know: knowShown,
    serve,
    inbox,
    sent,
    teams,
    circle: circle ? circleRec(x, circle, recs) : null,
    offer: circle ? null : offerFor(x),
    passesLeft: Math.max(0, PASS_DAILY - referredToday(x)),
    referred: referredOf(x),
    referOffer: ((o) => ({ cos: (o?.cos ?? []).map((id) => T.pubId(id)), until: o?.until && Date.parse(o.until) > nowMs ? o.until : null }))(x.p.offers?.[me.id]),
    everyone,
    sources: { linkedin: !!(s as State & { paths?: Record<string, { linkedin?: unknown }> }).paths?.[me.id]?.linkedin, google: networkOn() && !!n?.google },
    muted: (x.p.mutes[me.id] ?? []).filter((id) => x.idx.byId.has(id)).map((id) => ({ id: T.pubId(id), name: x.nameOf(id) })),
    ...(unlisted.length ? { unlisted } : {}),
    connected: connectedOf(x),
    ...connectWaits(x),
  };
}

/** GET ?peers=1. Null when signed out. */
/** `cut`: the open roles an app is not given (lib/scan/clearedOnFile.ts). */
export async function peersView(token: string | null, nowMs = Date.now(), cut?: Uncleared): Promise<PeersView | null> {
  let [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  // A fractional they invited joined, or they joined from an invite: the team-up or referral waits first.
  if (await settleJoinsFor(seed, s, me.id)) [seed, s] = await Promise.all([loadSeed(), loadState()]);
  await warmCrystal(seed, s, me, nowMs).catch(() => undefined);
  return viewOf(seed, s, me, nowMs, cut);
}

function homeOf(seed: Seed, s: State, me: Member, nowMs: number): PeersHome {
  const x = ctxOf(seed, s, me, nowMs);
  const seen = x.p.seen[me.id] ?? "";
  // Leads passed to the member they haven't answered, and leads of theirs a peer took since they last looked.
  const leads = x.p.passes
    .filter((q) => (q.to === me.id && q.status === "new" && !x.blocked(me.id, q.by)) || (q.by === me.id && q.status === "taken" && (q.answeredAt ?? "") > seen))
    .map((q) => leadRec(x, q))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);
  const teams = x.p.teams.filter((t) => t.with === me.id && t.status === "invited" && !x.blocked(me.id, t.by)).map((t) => teamRec(x, t)).slice(0, 3);
  const joins = joinsOf(x);
  const c = circleOfMember(x.p, me.id);
  let circle: PeersHome["circle"] = null;
  if (c) {
    const muted = new Set(x.p.mutes[me.id] ?? []);
    const read = c.readAt[me.id] ?? "";
    const fresh = c.posts.filter((p) => p.by !== me.id && p.at > read && !p.removed && !muted.has(p.by) && !x.blocked(me.id, p.by) && !x.blocked(p.by, me.id));
    const last = fresh[fresh.length - 1];
    if (fresh.length) circle = { id: c.id, name: c.name, unread: fresh.length, latest: last ? { first: firstOf(x.idx.byId.get(last.by)?.name ?? ""), text: oneLine(last.text).slice(0, 160) } : null, prompt: promptFor(monthOf(nowMs)) };
  }
  return { ...(joins.length ? { joins } : {}), leads, teams, circle };
}

/** GET ?peers=home: Home's From your peers. Null when signed out. */
export async function peersHome(token: string | null, nowMs = Date.now()): Promise<PeersHome | null> {
  let [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  if (await settleJoinsFor(seed, s, me.id)) [seed, s] = await Promise.all([loadSeed(), loadState()]);
  return homeOf(seed, s, me, nowMs);
}

/* ---------- who to refer a company to, or team up with ---------- */

function picksOf(seed: Seed, s: State, me: Member, companyPub: string, rolePub: string | null, forTeam: boolean, nowMs: number, skip?: ReadonlySet<string>): PeerPicks | null {
  const x = ctxOf(seed, s, me, nowMs);
  const companyId = x.pubCompany.get(companyPub);
  if (!companyId) return null;
  const roles = openRolesAt(x, companyId).filter((e) => !skip?.has(e.id));
  const roleId = rolePub ? x.pubSeat.get(rolePub) : undefined;
  const role = roleId && roles.some((e) => e.id === roleId) ? roleOf(x, roleId) : null;
  const myFn = x.fnOfMember(me.id);
  // The function the company needs: the open role's, else its first open role's, else the viewer's own (Crystal Ball read it as needing the viewer's function).
  const firstRole = roles.map((e) => roleOf(x, e.id)).find((r) => r?.fn);
  const needs = role?.fn ?? firstRole?.fn ?? myFn;
  const c = x.g.companies.get(companyId)!;
  const facts = T.fitFactsOf(c, s);
  const recs = recsOf(seed, s, me, nowMs);
  const byMember = new Map(recs.filter((r) => r.memberId).map((r) => [r.memberId!, r] as const));
  const picks: (PeerPick & { score: number })[] = [];
  // Pod mates come first, whatever their function (PMF F4).
  const mates = podMatesOf(s, me.id);
  for (const m of x.idx.all) {
    if (!x.peerOk(m.id) || x.mutedBy(m.id, me.id)) continue;
    // Open to leads off: never offered for a lead (a team-up is still theirs to answer).
    if (!forTeam && x.leadsOff(m.id)) continue;
    const fn = x.fnOfMember(m.id);
    const icp = x.prof(m.id).icp;
    const fits = crystalFits(icp, facts);
    const best = forTeam ? complements(myFn, fn) : !!needs && fn === needs;
    const rec = byMember.get(T.pubId(m.id));
    const pod = mates.has(m.id);
    const score = (pod ? 100 : 0) + (best ? 10 : 0) + (fits ? 3 : 0) + (x.related(m.id) ? 2 : 0) + (rec?.now ? 1 : 0);
    if (!pod && !best && !fits && !x.related(m.id)) continue;
    const name = x.nameOf(m.id);
    const passed = x.p.passes.some((q) => q.by === me.id && q.to === m.id && q.companyId === companyId);
    const teamed = x.p.teams.some((t) => t.companyId === companyId && (t.status === "active" || t.status === "invited") && ((t.by === me.id && t.with === m.id) || (t.with === me.id && t.by === m.id)));
    picks.push({
      id: T.pubId(m.id),
      name,
      first: firstOf(name),
      initials: initialsOf(name),
      title: x.titleOf(m.id),
      fn,
      why: pod ? "In your pod" : best ? (forTeam ? `A ${fn} fractional to pitch with` : `A ${fn} fractional`) + (fits ? ", serves clients like this one" : "") : fits ? "Serves clients like this one" : x.workedWith(m.id) ? "You already work together" : "You've messaged",
      best,
      ...(passed ? { passed: true } : {}),
      ...(teamed ? { teamed: true } : {}),
      ...(pod ? { pod: true } : {}),
      score,
    });
  }
  picks.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const name = x.companyName(companyId);
  return {
    company: companyPub,
    name,
    needs,
    role: role && roleId ? { id: T.pubId(roleId), fn: role.fn, title: role.title, rate: role.rate } : null,
    roles: roles.map((e) => {
      const r = roleOf(x, e.id);
      return { id: T.pubId(e.id), fn: r?.fn ?? null, title: r?.title ?? null };
    }),
    picks: picks.slice(0, 12).map(({ score: _score, ...p }) => p), // eslint-disable-line @typescript-eslint/no-unused-vars
    passesLeft: Math.max(0, PASS_DAILY - referredToday(x)),
    locked: !name,
    label: name ?? "This company",
    way: ((w) => (w ? WAY_MINE[w] : null))(wayOf(x, companyId)),
  };
}

/** GET ?peers=picks&c=ID[&role=ID][&for=team]. Null when signed out or the company isn't on Merlin. */
export async function peerPicks(token: string | null, companyPub: string, rolePub: string | null, forTeam = false, nowMs = Date.now(), /** Open roles (internal ids) an app is not given. */ skip?: ReadonlySet<string>): Promise<PeerPicks | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  // What the picks read of the whole table, in steps first: the member's Crystal Ball and the directory's records.
  if (connFast()) {
    await warmCrystal(seed, s, me, nowMs).catch(() => undefined);
    await runSliced(recsSteps(seed, s, me, nowMs), "peers.picks");
  }
  return picksOf(seed, s, me, companyPub, rolePub, forTeam, nowMs, skip);
}

/* ---------- search in the sheets, and inviting a fractional who isn't on Merlin yet ---------- */

/** The function a company needs, as Merlin reads it: the open role's, else its first open role's, else the viewer's own. */
function needsOf(x: Ctx, companyId: string, roleId: string | undefined): string | null {
  const roles = openRolesAt(x, companyId);
  const role = roleId && roles.some((e) => e.id === roleId) ? roleOf(x, roleId) : null;
  const firstRole = roles.map((e) => roleOf(x, e.id)).find((r) => r?.fn);
  return role?.fn ?? firstRole?.fn ?? x.fnOfMember(x.me.id);
}

/**
 * How well a search matches a name: 6 the whole name, 5 its start, 4 the start of a word (or the typed words in the
 * name's order), 3 the typed words in another order, 2 inside a word, 0 not at all. Every typed word must start a
 * different word of the name: "eric c" is Eric Chen, never Eric Ahn (lib/peersCore.ts nameTokensScore).
 */
export function nameScore(name: string, q: string): number {
  return nameTokensScore(name, q);
}
/** A search for a function or title ("cmo", "finance"): 1 when it matches either. */
const fnScore = (fn: string | null, title: string, q: string) => {
  const t = q.trim().toLowerCase();
  return !!t && ((!!fn && fn.toLowerCase().includes(t)) || title.toLowerCase().includes(t)) ? 1 : 0;
};

/**
 * A fractional not on Merlin yet whom the viewer may find by name and invite, and the seat the invite is
 * for. Every rule here holds as well as the directory's own (lib/fractionals.ts: a name shows only from
 * public profiles on US seats, never a Californian's, never one taken off with Remove my name):
 *  - the viewer sees their name and has a link to invite them, by a seat at a company the viewer can see
 *    (so on Free, someone known only from locked companies is never named);
 *  - that seat is at a company in the United States, its name is still on file (not taken off), and
 *    the person isn't in California by what the seat's value knows of them;
 *  - every seat of theirs is in the United States (someone outside it is never shown);
 *  - the name doesn't read as a test account's.
 */
function inviteSeat(x: Ctx, rec: FractionalRec, connect = false): { seatId: string; name: string } | null {
  // The rules were read for the record already (lib/fractionals.ts recordSteps, lib/table.ts connectOk): `invite` (Connect)
  // and `team` (team-up and referral) are there only when the viewer may invite them that way.
  const src = connect ? rec.invite : rec.team;
  if (rec.onMerlin || rec.you || rec.locked || !rec.name || !src) return null;
  const seatId = src.seat ? x.pubSeat.get(src.seat) : undefined;
  const e = seatId ? x.g.engagements.get(seatId) : undefined;
  if (!e || x.s.names?.removed?.[e.id]) return null;
  // A team-up or referral names the company: only one the viewer sees.
  if (!connect && x.hiddenCo(e.companyId)) return null;
  if (looksLikeTestAccount({ name: rec.name })) return null;
  return { seatId: e.id, name: rec.name };
}

/** Searches each member ran in the last window, in this process: a search shows at most FIND_MAX, and this many a window. */
const FIND_WINDOW_MS = 10 * 60_000;
const FIND_PER_WINDOW = 80;
const findTimes = new Map<string, number[]>();
function findAllowed(memberId: string, nowMs: number): boolean {
  const list = (findTimes.get(memberId) ?? []).filter((t) => nowMs - t < FIND_WINDOW_MS);
  if (list.length >= FIND_PER_WINDOW) return false;
  list.push(nowMs);
  findTimes.set(memberId, list);
  if (findTimes.size > 5000) findTimes.clear();
  return true;
}
export const TOO_MANY_FINDS = "That's a lot of searches. Try again in a few minutes.";

function findOf(seed: Seed, s: State, me: Member, companyPub: string, rolePub: string | null, intent: InviteIntent, qRaw: string, nowMs: number): PeerFindResult | null {
  const x = ctxOf(seed, s, me, nowMs);
  const companyId = x.pubCompany.get(companyPub);
  if (!companyId) return null;
  const q = String(qRaw ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (q.length < FIND_MIN || x.hiddenCo(companyId)) return { q, results: [], more: false };
  const myFn = x.fnOfMember(me.id);
  const needs = intent === "refer" ? needsOf(x, companyId, rolePub ? x.pubSeat.get(rolePub) : undefined) : null;
  // Functions that work beside the member's come first (as the picks rank them), then how well the name matches.
  const bestFor = (fn: string | null) => (intent === "team" ? complements(myFn, fn) : !!needs && fn === needs);
  const hits: (PeerFind & { score: number })[] = [];
  for (const m of x.idx.all) {
    if (!x.peerOk(m.id) || x.mutedBy(m.id, me.id)) continue;
    if (intent === "refer" && x.leadsOff(m.id)) continue;
    const name = x.nameOf(m.id);
    const fn = x.fnOfMember(m.id);
    const title = x.titleOf(m.id);
    const match = Math.max(nameScore(name, q), fnScore(fn, title, q));
    if (!match) continue;
    const best = bestFor(fn);
    const passed = x.p.passes.some((y) => y.by === me.id && y.to === m.id && y.companyId === companyId);
    const teamed = x.p.teams.some((t) => t.companyId === companyId && (t.status === "active" || t.status === "invited") && ((t.by === me.id && t.with === m.id) || (t.with === me.id && t.by === m.id)));
    hits.push({
      id: T.pubId(m.id),
      name,
      first: firstOf(name),
      initials: initialsOf(name),
      title,
      fn,
      why: fn ? (best && intent === "team" ? `A ${fn} fractional to pitch with` : `A ${fn} fractional`) : "A fractional on Merlin",
      best,
      onMerlin: true,
      ...(passed ? { passed: true } : {}),
      ...(teamed ? { teamed: true } : {}),
      score: (best ? 100 : 0) + match * 10 + 1,
    });
  }
  const mine = (x.p.invites ?? []).filter((i) => i.by === me.id && i.companyId === companyId);
  for (const rec of fractionalRecords(seed, s, me, nowMs)) {
    const ok = inviteSeat(x, rec);
    if (!ok) continue;
    const title = rec.title ?? "";
    const match = Math.max(nameScore(ok.name, q), fnScore(rec.fn, title, q));
    if (!match) continue;
    const best = bestFor(rec.fn);
    const invited = mine.some((i) => i.seat === ok.seatId || i.nameKey === normName(ok.name));
    hits.push({
      id: `r:${rec.id}`,
      name: ok.name,
      first: firstOf(ok.name),
      initials: initialsOf(ok.name),
      title,
      fn: rec.fn,
      why: rec.fn ? `A ${rec.fn} fractional` : "A fractional",
      best,
      onMerlin: false,
      ...(invited ? { invited: true } : {}),
      ...(rec.invite ? { connect: wireInvite(x, rec.invite) } : {}),
      score: (best ? 100 : 0) + match * 10,
    });
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { q, results: hits.slice(0, FIND_MAX).map(({ score: _score, ...h }) => h), more: hits.length > FIND_MAX }; // eslint-disable-line @typescript-eslint/no-unused-vars
}

/**
 * How the member knows people, from what Merlin already holds of their own: LinkedIn connections, the headers of their
 * mail and calendar (counts, never a word), Merlin's links and conversations. Once per member and state; by a member's
 * internal id, and by a fractional record's id for someone not on Merlin yet.
 */
const tieMemo = new WeakMap<State, Room<{ byMember: Map<string, TieSignals>; byRid: Map<string, TieSignals> }>>();
function tiesOf(seed: Seed, s: State, me: Member, nowMs: number) {
  let per = tieMemo.get(s);
  if (!per) tieMemo.set(s, (per = new Room(null, 300, 8)));
  const had = per.get(me.id);
  if (had) return had;
  const byMember = new Map<string, TieSignals>();
  const byRid = new Map<string, TieSignals>();
  let contacts: ReturnType<typeof contactsOf>["contacts"] = [];
  try {
    contacts = contactsOf(seed, s, me, nowMs).contacts;
  } catch {
    contacts = [];
  }
  if (contacts.length) {
    const w = worldOf(seed, s, nowMs);
    const groups = F.personIndex(F.viewGraph(seed, s), s).groups;
    const merge = (map: Map<string, TieSignals>, key: string, g: TieSignals) => {
      const o = map.get(key);
      if (!o) return void map.set(key, g);
      map.set(key, { ...o, linkedin: o.linkedin || g.linkedin, since: o.since ?? g.since, emails: Math.max(o.emails ?? 0, g.emails ?? 0), both: o.both || g.both, meetings: Math.max(o.meetings ?? 0, g.meetings ?? 0), talked: o.talked || g.talked });
    };
    for (const c of contacts) {
      const g: TieSignals = {
        linkedin: c.src.includes("linkedin") && !c.invited,
        since: c.connected ?? null,
        emails: c.emails ?? 0,
        both: !!c.both,
        meetings: c.meetings ?? 0,
        talked: c.src.includes("messages") && (c.msgCount ?? 0) > 0,
      };
      let memberId = c.member && c.member !== me.id ? c.member : null;
      let rid: string | null = null;
      if (!memberId) {
        const person = personOfContact(w, c);
        const gr = person ? groups[Number(person.slice(1))] : undefined;
        if (gr?.member && gr.member !== me.id) memberId = gr.member;
        else if (gr && !gr.member) rid = gr.rid;
      }
      if (memberId) merge(byMember, memberId, g);
      else if (rid) merge(byRid, rid, g);
    }
  }
  const out = { byMember, byRid };
  per.set(me.id, out);
  return out;
}
/** The sentence for how the member knows one person (connectTie), or null: "who" is a member's internal id or a record id. */
function tieFor(seed: Seed, s: State, me: Member, who: { memberId?: string; rid?: string }, nowMs: number): string | null {
  const x = tiesOf(seed, s, me, nowMs);
  const g = (who.memberId ? x.byMember.get(who.memberId) : who.rid ? x.byRid.get(who.rid) : undefined) ?? {};
  const connected = !!who.memberId && linksOf(seed, s, me).has(who.memberId);
  return connectTie({ ...g, connected });
}

/** GET ?peers=find&c=ID&q=…[&for=team|refer][&role=ID]. Null when signed out or the company isn't on Merlin. */
export async function peerFind(token: string | null, companyPub: string, q: string, intent: InviteIntent, rolePub: string | null = null, nowMs = Date.now()): Promise<PeerFindResult | { error: string } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  if (String(q ?? "").trim().length >= FIND_MIN && !findAllowed(me.id, nowMs)) return { error: TOO_MANY_FINDS };
  return findOf(seed, s, me, companyPub, rolePub, intent, q, nowMs);
}

/** The fractional a result's id names ("r:<record id>"), as the viewer may invite them, or null. */
function inviteeOf(seed: Seed, s: State, x: Ctx, whoRaw: unknown, nowMs: number, connect = false) {
  const who = String(whoRaw ?? "");
  // "r:<record id>" (a fractional's card), or "s:<seat id>" (a seat holder's row on a company): the same person's record.
  if (!who.startsWith("r:") && !who.startsWith("s:")) return null;
  const id = who.slice(2);
  const rec = fractionalRecords(seed, s, x.me, nowMs).find((r) => (who.startsWith("r:") ? r.id === id : (!!r.invite?.seat && r.invite.seat === id) || r.seats.some((st) => st.id === id)));
  const ok = rec ? inviteSeat(x, rec, connect) : null;
  return rec && ok ? { rec, ...ok } : null;
}

/**
 * Their address and LinkedIn profile, only where the viewer has them already: their own contact
 * (Google or LinkedIn, matched to this fractional as Fractionals you already know matches it), or a
 * person on file at the seat's company by the same name whose email or LinkedIn the viewer unlocked.
 */
function reachOf(seed: Seed, s: State, x: Ctx, rid: string, seatId: string, name: string, nowMs: number): { to: string | null; profile: string | null; mine: boolean } {
  let to: string | null = null;
  let profile: string | null = null;
  try {
    const contacts = contactsOf(seed, s, x.me, nowMs).contacts;
    if (contacts.length) {
      const w = worldOf(seed, s, nowMs);
      const groups = F.personIndex(F.viewGraph(seed, s), s).groups;
      for (const c of contacts) {
        const person = c.member ? null : personOfContact(w, c);
        const gr = person ? groups[Number(person.slice(1))] : undefined;
        if (!gr || gr.member || gr.rid !== rid) continue;
        to ??= c.email;
        profile ??= c.linkedin;
      }
    }
  } catch {
    /* their own contacts couldn't be read: no address from them */
  }
  const okMail = (v: string | null) => !!v && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v);
  // From the member's own contacts (Google contacts, Gmail's address headers, their own files).
  const mine = okMail(to);
  const e = x.g.engagements.get(seatId);
  if (e && (!to || !profile)) {
    const key = normName(name);
    for (const pn of x.g.contacts.values()) {
      if (pn.companyId !== e.companyId || normName(T.live(pn, s, "name") ?? "") !== key) continue;
      const cell = (f: string) => {
        const c = T.cellOf(s, x.me, pn, "contact", f, x.idx);
        return c.s === "value" ? c.v : null;
      };
      to ??= cell("email");
      profile ??= cell("linkedin");
    }
  }
  return { to: to && okMail(to) ? to : null, profile: profile && /linkedin\.com\/in\//i.test(profile) ? profile : null, mine };
}

/** GET ?peers=invite&c=ID&who=r:…&for=team|refer[&role=ID]: what the invite step needs. Null when it can't be invited from here. */
export async function peerInviteTo(token: string | null, companyPub: string, who: string, intent: InviteIntent, rolePub: string | null = null, nowMs = Date.now()): Promise<InviteTo | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const x = ctxOf(seed, s, me, nowMs);
  const companyId = x.pubCompany.get(companyPub);
  if (!companyId || x.hiddenCo(companyId)) return null;
  const hit = inviteeOf(seed, s, x, who, nowMs);
  if (!hit) return null;
  const company = x.companyName(companyId);
  const { to, profile } = reachOf(seed, s, x, hit.rec.id, hit.seatId, hit.name, nowMs);
  const needs = intent === "refer" ? needsOf(x, companyId, rolePub ? x.pubSeat.get(rolePub) : undefined) : null;
  return {
    id: who,
    name: hit.name,
    first: firstOf(hit.name),
    company,
    link: hit.rec.team!.path,
    profile,
    to,
    intent,
    note: inviteNote({ first: firstOf(hit.name), company: company ?? "", intent, myFn: x.fnOfMember(me.id), theirFn: hit.rec.fn, needs }),
  };
}

/**
 * Home's invite step (the activation journey, app/post/ui3/JourneyInvite.tsx): a fractional found by name, at no
 * company in particular. The same people the Team up and Refer sheets find (findOf), by the same rules: members who
 * signed in (On Merlin already) and fractionals not on Merlin yet whom the viewer may see and invite (inviteSeat).
 */
function joinFindOf(seed: Seed, s: State, me: Member, qRaw: string, nowMs: number): PeerFindResult {
  const x = ctxOf(seed, s, me, nowMs);
  const q = String(qRaw ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (q.length < FIND_MIN) return { q, results: [], more: false };
  const hits: (PeerFind & { score: number })[] = [];
  const links = linksOf(seed, s, me);
  for (const m of x.idx.all) {
    if (m.id === me.id || !x.peerOk(m.id) || x.mutedBy(m.id, me.id)) continue;
    const name = x.nameOf(m.id);
    const fn = x.fnOfMember(m.id);
    const title = x.titleOf(m.id);
    const match = nameScore(name, q);
    if (!match) continue;
    // Where the viewer stands with them, by the directory's own rules (lib/paths/links.ts, threadOf): Connected, a
    // conversation, or neither. The search never offers Connect to someone already connected.
    const t = threadOf(x, m.id);
    const tie = tieFor(seed, s, me, { memberId: m.id }, nowMs);
    hits.push({ id: T.pubId(m.id), name, first: firstOf(name), initials: initialsOf(name), title, fn, why: "On Merlin already", best: false, onMerlin: true, ...(links.has(m.id) ? { connected: true as const } : ((q) => (q && !q.yes ? { asked: true as const } : {}))(askOf(s.grow, me.id, m.id))), ...(t ? { thread: { id: t.id, words: t.words } } : {}), ...(tie ? { tie } : {}), score: match * 10 + 1 });
  }
  const mine = (x.p.invites ?? []).filter((i) => i.by === me.id);
  const marked = new Set(s.profiles[me.id]?.journey?.invited ?? []);
  for (const rec of fractionalRecords(seed, s, me, nowMs)) {
    // Anyone the member may invite, by a team-up's seat or by Connect's (the Invite a fractional sheet invites by Connect).
    const ok = inviteSeat(x, rec) ?? inviteSeat(x, rec, true);
    if (!ok) continue;
    const match = nameScore(ok.name, q);
    if (!match) continue;
    const invited = marked.has(rec.id) || mine.some((i) => i.seat === ok.seatId || i.nameKey === normName(ok.name));
    hits.push({ id: `r:${rec.id}`, name: ok.name, first: firstOf(ok.name), initials: initialsOf(ok.name), title: rec.title ?? "", fn: rec.fn, why: rec.fn ? `A ${rec.fn} fractional` : "A fractional", best: false, onMerlin: false, ...(invited ? { invited: true } : {}), score: match * 10 });
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { q, results: hits.slice(0, FIND_MAX).map(({ score: _score, ...h }) => h), more: hits.length > FIND_MAX }; // eslint-disable-line @typescript-eslint/no-unused-vars
}

/** GET ?peers=join&q=…: Home's invite search. Null when signed out. */
export async function joinFind(token: string | null, q: string, nowMs = Date.now()): Promise<PeerFindResult | { error: string } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  if (String(q ?? "").trim().length >= FIND_MIN && !findAllowed(me.id, nowMs)) return { error: TOO_MANY_FINDS };
  return joinFindOf(seed, s, me, q, nowMs);
}

/**
 * One fractional from Home's invite search, ready to invite: the member's own link for them (the seat's claim link
 * with the member's invite code), their LinkedIn profile when the member can see it, and their address only when the
 * member has it already (reachOf): it goes into the Gmail link and is never shown. Null when they can't be invited.
 */
export async function joinInviteTo(token: string | null, who: string, nowMs = Date.now()): Promise<JoinInvite | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const x = ctxOf(seed, s, me, nowMs);
  const hit = inviteeOf(seed, s, x, who, nowMs) ?? inviteeOf(seed, s, x, who, nowMs, true);
  if (!hit) return null;
  const e = x.g.engagements.get(hit.seatId);
  const company = e ? x.companyName(e.companyId) : null;
  const { to, profile } = reachOf(seed, s, x, hit.rec.id, hit.seatId, hit.name, nowMs);
  return { id: who, name: hit.name, first: firstOf(hit.name), company, link: (hit.rec.team ?? hit.rec.invite)!.path, profile, to, note: joinNote(firstOf(hit.name), company, REFERRAL_BONUS) };
}

/**
 * A fractional from Home's invite search as Merlin's own invite needs them (lib/grow.ts): their name, the
 * address only when the member has it already (reachOf), the seat's claim link with the member's code,
 * their function and the companies their seats are at (internal ids). Null when they can't be invited.
 */
export function inviteeFor(
  seed: Seed,
  s: State,
  me: Member,
  who: string,
  nowMs: number,
): {
  name: string;
  email: string | null;
  held: string | null;
  /** Where `held` came from: the member's own contacts, or one Merlin holds (a fellow fractional's, Merlin's starter set, their own account). */
  from: "contacts" | "held" | null;
  key: string;
  path: string;
  fn: string | null;
  seatCos: string[];
  /** Every seat of theirs (internal ids), for the seat rows' Connect state. */
  seats: string[];
  seatId: string;
  company: string | null;
  invite: NonNullable<FractionalRec["invite"]>;
  /** How the member knows them, when Merlin holds a true signal (lib/connectCore.ts connectTie). */
  tie: string | null;
  /** Their LinkedIn profile, only where the member has it already (reachOf). */
  profile: string | null;
} | null {
  const x = ctxOf(seed, s, me, nowMs);
  const hit = inviteeOf(seed, s, x, who, nowMs, true);
  if (!hit) return null;
  const e = x.g.engagements.get(hit.seatId);
  const { to, mine, profile } = reachOf(seed, s, x, hit.rec.id, hit.seatId, hit.name, nowMs);
  const seatCos = [...new Set(hit.rec.seats.map((st) => x.pubCompany.get(st.co)).filter((v): v is string => !!v))];
  const seats = hit.rec.seats.map((st) => x.pubSeat.get(st.id)).filter((v): v is string => !!v);
  const held = to ?? heldEmail(s, x, hit.seatId, hit.name);
  return {
    name: hit.name,
    email: to,
    held,
    from: !held ? null : to && mine ? "contacts" : "held",
    key: `r:${hit.rec.id}`,
    path: hit.rec.invite!.path,
    fn: hit.rec.fn,
    seatCos,
    seats,
    seatId: hit.seatId,
    profile,
    company: e && !x.hiddenCo(e.companyId) ? x.companyName(e.companyId) : null,
    invite: hit.rec.invite!,
    tie: tieFor(seed, s, me, { rid: hit.rec.id }, nowMs),
  };
}

/** Of these records ("r:<record id>"), the ones an invite can go to by email now: an address in the member's own contacts, or one Merlin holds. Only yes or no, never the address. */
export function heldAmong(seed: Seed, s: State, me: Member, whos: ReadonlySet<string>, nowMs: number): Set<string> {
  // Nobody to look up: the directory is never built for it.
  if (!whos.size) return new Set();
  const recs = recsOf(seed, s, me, nowMs).filter((r) => whos.has(`r:${r.id}`));
  return new Set([...runSync(addressSteps(seed, s, me, recs, nowMs))].filter(([, a]) => !!a?.email).map(([id]) => `r:${id}`));
}

/**
 * The Fractionals list's Connect, worked out once for every card the way one tap sends it (inviteeFor, then lib/grow.ts
 * targetOf): whether the record can be invited at all (inviteSeat), and the address the send would use, from the member's
 * own contacts first, else the one Merlin holds (heldEmail). One pass over the contacts for the whole list, never one per
 * card (thousands of rows). The addresses stay on the server: lib/grow.ts connectReach turns them into a word.
 * `null`: the send path can't resolve the card (no Connect). `{ email: null }`: no address anywhere. In steps (lib/stepping.ts).
 */
export function* addressSteps(seed: Seed, s: State, me: Member, recs: FractionalRec[], nowMs: number): Steps<Map<string, { email: string | null } | null>> {
  const out = new Map<string, { email: string | null } | null>();
  const todo = recs.filter((r) => r.invite);
  if (!todo.length) return out;
  const x = ctxOf(seed, s, me, nowMs);
  yield;
  let n = 0;
  const okMail = (v: unknown) => (typeof v === "string" && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) ? v.trim() : null);
  // The member's own contacts matched to a record (reachOf's first part), once for the whole list.
  function* ownSteps(): Steps<Map<string, string>> {
    const out = new Map<string, string>();
    try {
      const { contacts } = yield* contactsSteps(seed, s, me, nowMs);
      if (contacts.length) {
        const w = worldOf(seed, s, nowMs);
        const groups = F.personIndex(F.viewGraph(seed, s), s).groups;
        for (const c of contacts) {
          if ((++n & STEP_EVERY) === 0) yield;
          const person = c.member ? null : personOfContact(w, c);
          const gr = person ? groups[Number(person.slice(1))] : undefined;
          if (!gr || gr.member || !gr.rid || out.has(gr.rid)) continue;
          const e = okMail(c.email);
          if (e) out.set(gr.rid, e);
        }
      }
    } catch {
      /* their own contacts couldn't be read: no address from them */
    }
    return out;
  }
  // People on file by company and name (heldEmail's last step), indexed once.
  function* nameSteps(): Steps<Map<string, string>> {
    const out = new Map<string, string>();
    for (const pn of x.g.contacts.values()) {
      if ((++n & STEP_EVERY) === 0) yield;
      const v = okMail(T.live(pn, s, "email"));
      if (!v) continue;
      const k = `${pn.companyId}\u0000${normName(T.live(pn, s, "name") ?? "")}`;
      if (!out.has(k)) out.set(k, v);
    }
    return out;
  }
  let mine: Map<string, string> | null = null;
  let byName: Map<string, string> | null = null;
  for (const rec of todo) {
    if ((++n & STEP_EVERY) === 0) yield;
    const ok = inviteSeat(x, rec, true);
    if (!ok) {
      out.set(rec.id, null);
      continue;
    }
    const e = x.g.engagements.get(ok.seatId)!;
    const op = T.valueOf(e, s, "operator");
    const holder = op ? T.seatHolder(s, x.idx, e.id, op) : null;
    const starter = x.g.contacts.get(starterPersonId(e.id));
    let held = okMail(holder?.email) ?? (starter ? okMail(T.live(starter, s, "email")) : null);
    if (!held) held = (byName ??= yield* nameSteps()).get(`${e.companyId}\u0000${normName(ok.name)}`) ?? null;
    out.set(rec.id, { email: (mine ??= yield* ownSteps()).get(rec.id) ?? held });
  }
  return out;
}

/**
 * An address Merlin holds for the person, whether or not the member may see it: a person on file at the seat's company
 * by the same name, or the seat holder's own account (a member who never signed in). Used only to send an Invite to
 * collaborate on the member's tap, and never sent to the page.
 */
function heldEmail(s: State, x: Ctx, seatId: string, name: string): string | null {
  const ok = (v: unknown) => (typeof v === "string" && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) ? v.trim() : null);
  const e = x.g.engagements.get(seatId);
  if (!e) return null;
  const op = T.valueOf(e, s, "operator");
  const holder = op ? T.seatHolder(s, x.idx, e.id, op) : null;
  if (holder && ok(holder.email)) return ok(holder.email);
  // Merlin's starter set: the fractional's own record on the seat (lib/starter/types.ts starterPersonId).
  const starter = x.g.contacts.get(starterPersonId(e.id));
  if (starter && ok(T.live(starter, s, "email"))) return ok(T.live(starter, s, "email"));
  const key = normName(name);
  for (const pn of x.g.contacts.values()) {
    if (pn.companyId !== e.companyId || normName(T.live(pn, s, "name") ?? "") !== key) continue;
    const v = ok(T.live(pn, s, "email"));
    if (v) return v;
  }
  return null;
}

/**
 * Who joined from an invite and is on Merlin now: the holder of the invited seat (they claimed it), or a
 * member who joined through the inviter's invite code with the invited name. `only`: invites by or to
 * this member. Read only.
 */
function joinMatches(seed: Seed, s: State, only: string | null): { inv: PeerInvite; member: Member }[] {
  const list = (s.peers?.invites ?? []).filter((i) => !i.joined);
  if (!list.length) return [];
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const out: { inv: PeerInvite; member: Member }[] = [];
  for (const inv of list) {
    let m: Member | null = null;
    const e = g.engagements.get(inv.seat);
    const op = e ? T.valueOf(e, s, "operator") : null;
    const holder = e && op ? T.seatHolder(s, idx, e.id, op) : null;
    if (holder && holder.id !== inv.by) m = holder;
    // Their name came off the seat (Remove my name): only their own claim of it matches now.
    if (!m && s.names?.removed?.[inv.seat]) continue;
    if (!m) {
      const j = s.members.find((y) => y.referredBy === inv.by && !y.test && y.at >= inv.at && normName(y.name) === inv.nameKey);
      m = j ? idx.byId.get(j.id) ?? null : null;
    }
    if (!m || idx.test.has(m.id) || !T.signedIn(s, idx, m.id) || !idx.byId.has(inv.by)) continue;
    if (only && inv.by !== only && m.id !== only) continue;
    out.push({ inv, member: m });
  }
  return out;
}

/**
 * An invited fractional joined: the team-up or the referral the inviter wanted waits for them, the
 * inviter's note its first message (no email: Merlin sends nothing for an invite). Not when either
 * blocked or muted the other. Changes the draft.
 */
function settleJoin(seed: Seed, s: State, inv: PeerInvite, member: Member, nowMs: number): void {
  const now = new Date(nowMs).toISOString();
  inv.joined = member.id;
  inv.joinedAt = now;
  const inviter = T.memberIndex(seed, s).byId.get(inv.by);
  if (!inviter) return;
  const x = ctxOf(seed, s, inviter, nowMs);
  if (x.blocked(member.id, inviter.id) || x.blocked(inviter.id, member.id) || x.mutedBy(member.id, inviter.id) || !x.g.companies.has(inv.companyId)) return;
  const p = peersOf(s);
  if (inv.intent === "team") {
    const had = p.teams.find((t) => t.companyId === inv.companyId && (t.status === "invited" || t.status === "active") && ((t.by === inviter.id && t.with === member.id) || (t.by === member.id && t.with === inviter.id)));
    inv.teamId = had?.id ?? startTeam(x, member, inv.companyId, inv.note, now).t.id;
  } else {
    const had = p.passes.find((q) => q.by === inviter.id && q.to === member.id && q.companyId === inv.companyId && q.status === "new");
    const roleOk = inv.roleId && openRolesAt(x, inv.companyId).some((e) => e.id === inv.roleId) ? inv.roleId : undefined;
    inv.passId = had?.id ?? startPass(x, member, inv.companyId, roleOk, roleOk ? "role" : "record", inv.note, now).q.id;
  }
}

/** Settle every invite by or to this member whose fractional joined. True when something changed. */
async function settleJoinsFor(seed: Seed, s: State, memberId: string): Promise<boolean> {
  if (!joinMatches(seed, s, memberId).length) return false;
  await T.mutate((d, sd) => {
    const nowMs = Date.now();
    for (const { inv, member } of joinMatches(sd, d, memberId)) settleJoin(sd, d, inv, member, nowMs);
  });
  return true;
}

/** The inviter's alerts: fractionals they invited who joined, until they close each (the last 30 days). */
function joinsOf(x: Ctx): JoinRec[] {
  return (x.p.invites ?? [])
    .filter((i) => i.by === x.me.id && i.joined && !i.seen && x.idx.byId.has(i.joined) && x.nowMs - Date.parse(i.joinedAt ?? i.at) < 30 * DAY)
    .map((i) => {
      const name = x.nameOf(i.joined!);
      const coName = x.companyName(i.companyId);
      const kind = x.companyKind(i.companyId);
      return {
        id: i.id,
        intent: i.intent,
        who: { id: T.pubId(i.joined!), name, first: firstOf(name) },
        company: linkShut(x, i.companyId) ? null : T.pubId(i.companyId),
        name: coName,
        kind,
        line: joinedWords({ name, company: coName ?? (kind ? `a ${kind}` : "a company"), intent: i.intent }),
        note: i.note,
        at: i.joinedAt ?? i.at,
        ...(i.teamId ? { teamId: i.teamId } : {}),
        ...(i.passId ? { passId: i.passId } : {}),
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}


/* ---------- PMF F4: referring leads, by email too ---------- */

/** Leads the member referred in the last 24 hours: to members and by email, one limit (PASS_DAILY). */
function referredToday(x: Ctx): number {
  return x.p.passes.filter((q) => q.by === x.me.id && x.nowMs - Date.parse(q.at) < DAY).length + (x.p.links ?? []).filter((l) => l.by === x.me.id && x.nowMs - Date.parse(l.at) < DAY).length;
}
/** Members in one of the viewer's pods. */
function podMatesOf(s: State, meId: string): Set<string> {
  const out = new Set<string>();
  // Pods only while RN_PODS is on. Tagging a pod mate never needs RN_POD_REACH: they share the pod already.
  if (!podsOn()) return out;
  for (const pod of s.pods?.list ?? []) if (pod.members.some((m) => m.id === meId)) for (const m of pod.members) if (m.id !== meId) out.add(m.id);
  return out;
}
/** The company as the viewer names it: its name, or "This company" while locked to them. */
const labelOf = (x: Ctx, coId: string) => x.companyName(coId) ?? "This company";
/** The company as someone who can't see its name reads it: "A SaaS company of 51–200 people". */
function describedOf(x: Ctx, coId: string): string {
  const k = x.companyKind(coId);
  return k ? `A ${k}` : "A company";
}
/** The member's way in at a company, in their own words ("You know someone there."), or null. */
function wayOf(x: Ctx, coId: string): "know" | "fellow" | null {
  return T.wayInFor(x.g, x.s, x.me, coId);
}
const WAY_MINE: Record<"know" | "fellow", string> = { know: "You know someone there.", fellow: "You know a fractional who worked there." };
/** The way in, as the person it is shared with reads it. Never names the person. */
const wayTheirs = (w: "know" | "fellow", first: string) => (w === "know" ? `${first} knows someone there.` : `${first} knows a fractional who worked there.`);

/** The facts a referred lead shows (the page and its email): only the free facts, as anyone may see them. */
/** What a passed lead says of the seat, alone or after "is": a role a recruiter lists for a client is never the recruiter's own hire. */
export const leadSeatWords = (fn: string, whom: ForWhom | null) => (whom ? `Listing a fractional ${fn} role for ${whom}` : `Hiring a fractional ${fn} leader now`);
function leadFactsOf(x: Ctx, coId: string, roleId: string | undefined): { facts: string[]; seat: string | null } {
  const c = x.g.companies.get(coId);
  if (!c) return { facts: [], seat: null };
  const ind = T.live(c, x.s, "industry");
  const emp = T.live(c, x.s, "employees");
  const hq = T.live(c, x.s, "hq");
  const facts = [ind, emp ? `${emp} people` : null, hq ? String(hq).split(",").slice(-1)[0]?.trim() || null : null].filter((v): v is string => !!v);
  const role = roleOf(x, roleId);
  const open = openRolesAt(x, coId);
  const first = open.find((e) => roleOf(x, e.id)?.fn);
  const fn = role?.fn ?? (first ? roleOf(x, first.id)?.fn : null) ?? null;
  const said = (role?.fn && roleId ? x.g.engagements.get(roleId) : undefined) ?? first;
  const whom = said ? forWhom(T.oppOf(x.g, said, x.s, x.tracks).kind) : null;
  return { facts, seat: fn && fn !== "Other" ? leadSeatWords(fn, whom) : null };
}

/**
 * Leads you referred (PMF F4): the member's referrals to members and by email, newest first. A member's: Sent, In their
 * pipeline, Not for them. By email: Sent, Expired, Turned off, Accepted. Never Opened, never an address.
 */
function referredOf(x: Ctx): ReferredRec[] {
  const out: ReferredRec[] = [];
  const viaLink = new Set((x.p.links ?? []).map((l) => l.passId).filter(Boolean));
  for (const q of x.p.passes) {
    if (q.by !== x.me.id || viaLink.has(q.id)) continue;
    const first = firstOf(x.nameOf(q.to));
    const name = x.companyName(q.companyId);
    out.push({ id: q.id, kind: "member", first, company: T.pubId(q.companyId), name, label: name ?? describedOf(x, q.companyId), status: passStatus(q.status), at: q.at, ...(q.conversationId ? { conversationId: q.conversationId } : {}) });
  }
  for (const l of x.p.links ?? []) {
    if (l.by !== x.me.id) continue;
    const name = x.companyName(l.companyId);
    const pass = l.passId ? x.p.passes.find((q) => q.id === l.passId) : undefined;
    out.push({ id: l.id, kind: "link", first: firstOf(l.name), company: T.pubId(l.companyId), name, label: name ?? describedOf(x, l.companyId), status: linkStatus(l, x.nowMs), at: l.at, ...(pass?.conversationId ? { conversationId: pass.conversationId } : {}) });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}


/** An email that didn't go out: the lead is taken back. */
mailUndo.link = (s, x) => {
  giveAddress(s, x.to, x.sub ?? "");
  if (s.peers?.links) s.peers.links = s.peers.links.filter((l) => l.id !== x.ref);
};
/** The one email of a referred lead, as it goes out (sent after the write, through the capped sender). */
function linkOut(x: Ctx, l: LeadLink, base: string, now: string): MailPut {
  const first = firstOf(x.me.name);
  const label = x.companyName(l.companyId) ?? describedOf(x, l.companyId).replace(/^A /, "a ");
  const f = leadFactsOf(x, l.companyId, l.roleId);
  const facts = [f.facts.length ? `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${f.facts.join(", ")}.` : "", f.seat ? `${f.seat}.` : ""].filter(Boolean).join(" ");
  const stop = `${base}/api/grow/stop?${new URLSearchParams({ i: l.id })}`;
  const mail = referEmail({ from: x.me.name, head: `${first} thinks ${label} fits you`, facts, line: f.seat ? `${label.charAt(0).toUpperCase()}${label.slice(1)} is ${f.seat.charAt(0).toLowerCase()}${f.seat.slice(1)}.` : "", why: l.why, link: `${base}/l/${l.key}`, stopUrl: stop });
  return putMail(x.s, { kind: "link", ref: l.id, by: x.me.id, at: now, to: l.email, subject: mail.subject, text: mail.text, html: mail.html, ...(mail.fromName ? { from: mail.fromName } : {}), stop, sub: l.sent! });
}

/** The email a person not on Merlin gets (page 3 mock, "A lead passed to you"). One email, no reminder. Never an address. */
export function referEmail(o: { from: string; head: string; facts: string; line?: string; why: string; link: string; stopUrl: string }) {
  const first = firstOf(o.from);
  const head = oneLine(o.head).slice(0, 160);
  const facts = oneLine(o.facts).slice(0, 300);
  const why = oneLine(o.why).slice(0, WHY_MAX);
  const link = oneLine(o.link);
  const stop = oneLine(o.stopUrl);
  const small = "A private page, no account needed.";
  const line = oneLine(o.line ?? "").slice(0, 140);
  const foot1 = `${first} asked Merlin to send you this. No reminder follows.`;
  const foot2 = "Merlin, where fractionals send each other work. From Revenue Nomad.";
  const foot = footerNote();
  const text = [head, "", ...(line ? [line, ""] : []), ...(facts ? [facts, ""] : []), ...(why ? [`"${why}" ${first}`, ""] : []), `${SEE_LEAD}:`, link, "", small, "", "--", foot1, "Don't email me again:", stop, foot2, ...(foot ? [foot] : [])].join("\n");
  const body = mailAsk({ top: mailFace({ name: oneLine(o.from).slice(0, 60) }), head, line: line || facts || null, quote: why || null, href: link, button: SEE_LEAD, under: small, whole: leadLandingOn() });
  const html = mailShell({ title: head, preheader: why || facts || head, body, link, footer: [escHtml(foot1), mailFootLink(stop, "Don't email me again"), escHtml(foot2), foot ? escHtml(foot) : ""] });
  return { subject: head, text, html, fromName: `${oneLine(o.from).slice(0, 60)} via Merlin` };
}

/** The open link page (/l/<key>), as a person not on Merlin sees it. Only what the sender could see; never contact details, rates or other members. */
export interface LeadPage {
  /** `joined`: taken, and in their pipeline. `gone`: taken, and not there (never says why). */
  state: "open" | "expired" | "off" | "joined" | "gone";
  from: string;
  head: string;
  facts: string[];
  seat: string | null;
  why: string;
  way: string | null;
  accept: string;
  connected: string;
  exp: string;
}
export async function leadLinkPage(key: string, nowMs = Date.now()): Promise<LeadPage | null> {
  const k = String(key ?? "").slice(0, 64);
  if (!k) return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const l = (s.peers?.links ?? []).find((y) => y.key === k);
  if (!l) return null;
  const sender = T.memberIndex(seed, s).byId.get(l.by);
  if (!sender || s.closures?.[sender.id]) return null;
  const x = ctxOf(seed, s, sender, nowMs);
  if (!x.g.companies.has(l.companyId)) return null;
  const first = firstOf(sender.name);
  const label = x.companyName(l.companyId) ?? describedOf(x, l.companyId).replace(/^A /, "a ");
  const st = linkStatus(l, nowMs);
  const f = leadFactsOf(x, l.companyId, l.roleId);
  const inPipe = !!l.joined && (s.pipeline?.[l.joined]?.entries ?? []).some((e) => e.companyId === l.companyId);
  return {
    state: st === "accepted" ? (inPipe ? "joined" : "gone") : st === "off" ? "off" : st === "expired" ? "expired" : "open",
    from: first,
    head: `${first} thinks ${label} fits you.`,
    facts: f.facts,
    seat: f.seat,
    why: l.why,
    way: l.way ? wayTheirs(l.way, first) : null,
    accept: acceptWords(first),
    connected: connectedWords(first),
    exp: l.exp,
  };
}

/** The email's button on a referred lead. */
const SEE_LEAD = "See the lead";
/** Who an open lead link is from, for the join page after Accept (RN_LANDING_LEAD): the sender's name and title, and the email's own button. */
export async function leadFace(key: unknown, nowMs = Date.now()): Promise<JoinFace | null> {
  if (!leadLandingOn() || typeof key !== "string") return null;
  const p = await leadLinkPage(key, nowMs);
  if (p?.state !== "open") return null;
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const by = (s.peers?.links ?? []).find((y) => y.key === key)!.by;
  const m = T.memberIndex(seed, s).byId.get(by);
  if (!m || s.profiles[by]?.nameHidden) return null;
  return { name: oneLine(m.name).slice(0, 60), title: ownTitle(s.profiles[by] ?? {}) || (m as { title?: string }).title || null, cta: SEE_LEAD };
}

/** Accept on the page: marked tapped (a join through the sender's code then matches), and where the join starts. Null when it can't be accepted. */
export async function acceptLeadLink(key: string, nowMs = Date.now()): Promise<string | null> {
  const k = String(key ?? "").slice(0, 64);
  return T.mutate((s): string | null => {
    const l = (s.peers?.links ?? []).find((y) => y.key === k);
    if (!l || linkStatus(l, nowMs) !== "sent") return null;
    l.tapped ??= new Date(nowMs).toISOString();
    // `ld`: the join page says who it is from (leadFace).
    return withJoinEmail(`/?ref=${inviteCode(l.by)}${leadLandingOn() ? `&ld=${encodeURIComponent(k)}` : ""}`, l.email);
  });
}

/**
 * Accept by someone signed in, on a lead sent to their own address: in their pipeline at once, by the same step as at
 * sign-in (settleLeadLinks: once, whoever taps twice), and where to see it. Null when it isn't theirs, or it ended: the
 * page's ordinary answer (acceptLeadLink).
 */
export async function acceptOwnLead(key: string, memberId: string, nowMs = Date.now()): Promise<string | null> {
  const k = String(key ?? "").slice(0, 64);
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const l = (s.peers?.links ?? []).find((y) => y.key === k);
  const mail = (T.memberIndex(seed, s).byId.get(memberId)?.email ?? "").toLowerCase();
  if (!l || !mail || l.email !== mail) return null;
  if (!l.joined && linkStatus(l, nowMs) === "sent") await settleLeadLinks(memberId, l.id);
  const now = ((await loadState()).peers?.links ?? []).find((y) => y.id === l.id);
  if (now?.joined !== memberId) return null;
  // Settled with nothing to add (one of them blocked the other): Home.
  return now.passId ? `/?c=${T.pubId(now.companyId)}` : "/";
}

/** The links a member's join settles: their address, else Accept tapped and a join through that sender's code after it. */
function linkMatches(seed: Seed, s: State, memberId: string): LeadLink[] {
  const idx = T.memberIndex(seed, s);
  const m = idx.byId.get(memberId);
  const joined = s.members.find((y) => y.id === memberId);
  if (!m || idx.test.has(m.id)) return [];
  const mail = (m.email ?? "").toLowerCase();
  return (s.peers?.links ?? []).filter((l) => {
    if (l.joined || l.off || l.by === memberId) return false;
    const live = Date.parse(l.exp) > Date.now() || (!!l.tapped && l.tapped < l.exp);
    if (!live) return false;
    if (mail && l.email === mail) return true;
    return !!l.tapped && !!joined && joined.referredBy === l.by && joined.at >= l.tapped;
  });
}

/**
 * A person a member referred joined (PMF F4): connected with the sender (their pair thread, the reason its first
 * message) and the lead waiting at Target in their pipeline. Run at sign-in, and at Accept by a member (`only`: that link's id). True when something changed.
 */
export async function settleLeadLinks(memberId: string, only?: string): Promise<boolean> {
  const [seed0, s0] = await Promise.all([loadSeed(), loadState()]);
  const due = (seed: Seed, s: State) => linkMatches(seed, s, memberId).filter((l) => !only || l.id === only);
  if (!due(seed0, s0).length) return false;
  await T.mutate((s, seed) => {
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const idx = T.memberIndex(seed, s);
    const them = idx.byId.get(memberId);
    if (!them) return;
    for (const l of due(seed, s)) {
      l.joined = memberId;
      l.joinedAt = now;
      const sender = idx.byId.get(l.by);
      if (!sender) continue;
      const x = ctxOf(seed, s, sender, nowMs);
      if (!x.g.companies.has(l.companyId) || x.blocked(memberId, sender.id) || x.blocked(sender.id, memberId)) continue;
      const roleOk = l.roleId && openRolesAt(x, l.companyId).some((e) => e.id === l.roleId) ? l.roleId : undefined;
      const note = [l.why, l.way ? wayTheirs(l.way, firstOf(sender.name)) : ""].filter(Boolean).join(" ");
      // Opens for them alone, free, exactly as a lead passed in the app: when the sender could see it as they sent it, or can now.
      const { q } = startPass(x, them, l.companyId, roleOk, roleOk ? "role" : "record", note, now, !!l.gift || !x.hiddenCo(l.companyId));
      l.passId = q.id;
      // Waiting in their pipeline when they finish (spec): taken at once, at Target. No credits change hands here.
      q.status = "taken";
      q.answeredAt = now;
      const log = ((s.pipeline ??= {})[memberId] ??= emptyPipeline());
      const had = entryAt(log, l.companyId);
      if (had && (isOpen(had.stage) || had.stage === "quiet")) q.entryId = had.id;
      else {
        const { entry } = openLead(log, { id: newId("pl"), companyId: l.companyId, nowMs, lead: { passId: q.id, by: l.by }, conversationId: q.conversationId });
        entry.log.push({ at: now, text: `${firstOf(sender.name)} referred this to you` });
        q.entryId = entry.id;
      }
    }
  });
  return true;
}

/* ---------- the emails ---------- */

const why = "You get these when a peer refers a company to you or asks you to team up. Turn them off in Notifications on Merlin.";
const from = "Merlin, from Revenue Nomad.";

/** "Ana referred Acme to you: open Sales role, posted $9k/mo", with her note and a link that signs the peer in. Never an email address. */
export function leadEmail(o: { line: string; first: string; note: string; link: string; settingsUrl?: string }) {
  const line = oneLine(o.line).slice(0, 160);
  const first = oneLine(o.first).slice(0, 40) || "A peer";
  const note = oneLine(o.note).slice(0, 400);
  const link = oneLine(o.link);
  const settings = oneLine(o.settingsUrl);
  const subject = line;
  const lead = `${first} thought of you.`;
  const foot = footerNote();
  const text = [line, "", lead, ...(note ? ["", note] : []), "", "See it and take it into your pipeline with this link. It signs you in once and works for 7 days.", link, "", "--", why, ...(settings ? ["Notifications", settings] : []), from, ...(foot ? [foot] : [])].join("\n");
  const body = mailAsk({ top: mailFace({ name: first }), head: line, line: note ? null : lead, quote: note || null, href: link, button: "See the referral" });
  const html = mailShell({ title: subject, preheader: note || lead, body, link, footer: [escHtml(why), settingsLink(settings), escHtml(from), foot ? escHtml(foot) : ""] });
  return { subject, text, html };
}

/** "Ana wants to team up on Acme". `company` as the invitee may see it. */
export function teamEmail(o: { first: string; company: string; pair: string; note: string; link: string; settingsUrl?: string }) {
  const first = oneLine(o.first).slice(0, 40) || "A peer";
  const company = oneLine(o.company).slice(0, 80) || "a company";
  const note = oneLine(o.note).slice(0, 400);
  const link = oneLine(o.link);
  const settings = oneLine(o.settingsUrl);
  const subject = `${first} wants to team up on ${company}`;
  const lead = oneLine(o.pair);
  const foot = footerNote();
  const text = [subject, "", lead, ...(note ? ["", note] : []), "", "Say yes or not now with this link. It signs you in once and works for 7 days.", link, "", "--", why, ...(settings ? ["Notifications", settings] : []), from, ...(foot ? [foot] : [])].join("\n");
  const place = /^an? /i.test(company) ? { name: company.charAt(0).toUpperCase() + company.slice(1), mark: "\u2605" } : { name: company, company: true };
  const body = mailAsk({ top: mailChain([{ name: "You", you: true }, { name: first }, place]), head: subject, line: o.pair, quote: note || null, href: link, button: "Open the team space" });
  const html = mailShell({ title: subject, preheader: lead, body, link, footer: [escHtml(why), settingsLink(settings), escHtml(from), foot ? escHtml(foot) : ""] });
  return { subject, text, html };
}

/* ---------- the actions ---------- */

type PeerAction = Extract<Action, { type: `peer.${string}` }>;
type Mail = { to: string; subject: string; text: string; html: string };

/** The pair's conversation about no seat (kind partners), made when there is none. */
function pairThread(s: State, a: string, b: string, nowIso: string): StoredConversation {
  s.conversations ??= [];
  const had = s.conversations.find((c) => c.kind === "partners" && ((c.a === a && c.b === b) || (c.a === b && c.b === a)));
  if (had) return had;
  const c: StoredConversation = { id: newId("cv"), a, b, about: { companyId: "", engagementId: "" }, kind: "partners", messages: [], readAt: {}, status: "open", createdAt: nowIso };
  s.conversations.push(c);
  return c;
}

/** A message from `by` in `c`, read by them now. A conversation they closed opens again; one the other side closed or blocked refuses. */
function writeIn(c: StoredConversation, by: string, text: string, nowIso: string) {
  if (c.blockedBy && c.blockedBy !== by) throw new ActionError(NOT_TAKING);
  if (c.status === "closed") {
    if (c.closedBy !== by) throw new ActionError(NOT_TAKING);
    c.status = "open";
    delete c.closedBy;
  }
  c.messages.push({ id: newId("m"), by, at: nowIso, text });
  c.readAt[c.a === by ? "a" : "b"] = nowIso;
}

/**
 * A referral from the viewer (x.me) to `them`: the company opens for them alone, free and outside their
 * limits, with its open roles' postings (the gift), the line and note go into the pair's conversation,
 * and the pass is kept. The checks (who may pass what to whom) are the caller's.
 */
function startPass(x: Ctx, them: Member, coId: string, roleId: string | undefined, fromWhere: PassFrom, note: string, now: string, gift = true) {
  const s = x.s;
  const theyCantSee = T.identityHidden(x.g, s, x.idx, x.tracks, them, coId);
  // A company locked to the passer (Free, PMF F4) is theirs to refer, never theirs to open for someone: the peer sees it by their own plan.
  const opened = gift && theyCantSee;
  if (opened) T.giftCompany(x.g, s, x.tracks, them.id, coId);
  // Written as the passer sees the role (they chose to share it): the name is theirs to give, and it opens for the peer.
  const role = roleOf(x, roleId);
  const name = gift || !theyCantSee ? x.g.companies.get(coId)!.name : describedOf(x, coId).replace(/^A /, "a ");
  const c = pairThread(s, x.me.id, them.id, now);
  writeIn(c, x.me.id, passMessage({ from: x.me.name, company: name, role: role?.fn, rate: role?.rate, note }), now);
  const q: LeadPass = { id: newId("lp"), by: x.me.id, to: them.id, companyId: coId, ...(roleId ? { roleId } : {}), from: fromWhere, note, at: now, status: "new", ...(opened ? { opened: true } : {}), conversationId: c.id };
  peersOf(s).passes.push(q);
  return { q, c, name, role };
}

/** A team-up ask from the viewer (x.me) to `them`: the shared thread with the note first, and the team, invited. The checks are the caller's. */
function startTeam(x: Ctx, them: Member, coId: string, note: string, now: string) {
  const s = x.s;
  // The invitee sees the company as they may: named only when they can see it, else by its free facts.
  const theirName = T.identityHidden(x.g, s, x.idx, x.tracks, them, coId) ? (x.companyKind(coId) ? `a ${x.companyKind(coId)}` : "a company") : x.g.companies.get(coId)!.name;
  const myFn = x.fnOfMember(x.me.id);
  const theirFn = x.fnOfMember(them.id);
  const c: StoredConversation = { id: newId("cv"), a: x.me.id, b: them.id, about: { companyId: coId, engagementId: "" }, kind: "team", messages: [], readAt: {}, status: "open", createdAt: now };
  const t: TeamUp = { id: newId("tm"), companyId: coId, by: x.me.id, with: them.id, status: "invited", at: now, conversationId: c.id, draft: null };
  c.teamId = t.id;
  (s.conversations ??= []).push(c);
  writeIn(c, x.me.id, teamMessage({ from: x.me.name, company: theirName, myFn, theirFn, note }), now);
  peersOf(s).teams.push(t);
  return { t, c, theirName, myFn, theirFn };
}

export async function performPeer(token: string | null, raw: Action, origin?: string): Promise<ActionResult> {
  const a = raw as PeerAction;
  const base = (publicBase() || origin || "").replace(/\/$/, "");
  // This very tap ran already (lib/once.ts): its first answer, with their page as it stands.
  const was = onceReplay();
  const out = was ? { message: was.m, mail: undefined, convId: undefined, out: undefined } : await T.mutate((s, seed): { message: string; mail?: Mail; convId?: string; me: string; out?: MailPut } => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new ActionError(SIGNED_OUT);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const p = peersOf(s);
    const x = ctxOf(seed, s, me, nowMs);
    const peer = (pub: unknown) => {
      const m = x.memberByPub.get(String(pub ?? ""));
      if (!m || m.id === me.id) throw new ActionError(m ? "That's you." : "That member isn't on Merlin anymore.");
      return m;
    };
    const company = (pub: unknown) => {
      const id = x.pubCompany.get(String(pub ?? ""));
      if (!id) throw new ActionError("That company isn't on Merlin anymore.");
      return id;
    };
    const emailOk = (id: string) => emailEnabled() && !!x.idx.byId.get(id)?.email && !s.profiles[id]?.peerEmailOff;
    const link = (id: string, to: string) => emailLinker(seed, s, id, base, nowMs)(to);
    switch (a.type) {
      case "peer.pass": {
        const them = peer(a.memberId);
        const coId = company(a.companyId);
        const first = firstOf(them.name);
        // A company locked to the member (Free) can be referred too (owner, Dec 18, 2026): it stays described for them, and the peer sees it by their own plan.
        const locked = x.hiddenCo(coId);
        if (!x.peerOk(them.id)) throw new ActionError(`${first} isn't in Peers right now.`);
        if (x.mutedBy(them.id, me.id) || x.leadsOff(them.id)) throw new ActionError(NOT_TAKING);
        if (p.passes.some((q) => q.by === me.id && q.to === them.id && q.companyId === coId && q.status === "new")) throw new ActionError(`You referred this one to ${first} already.`);
        if (referredToday(x) >= PASS_DAILY) throw new ActionError(`You can refer ${PASS_DAILY} leads a day. Refer more tomorrow.`);
        const roleId = a.roleId ? x.pubSeat.get(String(a.roleId)) : undefined;
        if (a.roleId && (!roleId || !openRolesAt(x, coId).some((e) => e.id === roleId))) throw new ActionError("That role isn't open anymore.");
        const way = a.way ? wayOf(x, coId) : null;
        const note = [cleanText(a.note, NOTE_MAX), way ? wayTheirs(way, firstOf(me.name)) : ""].filter(Boolean).join(" ");
        const fromWhere: PassFrom = PASS_FROM.includes(a.from as PassFrom) ? (a.from as PassFrom) : roleId ? "role" : "record";
        const { q, c, name, role } = startPass(x, them, coId, roleId, fromWhere, note, now, !locked);
        const line = leadLine({ from: me.name, company: name, role: role?.fn, rate: role?.rate });
        const mail = emailOk(them.id)
          ? { to: them.email, ...leadEmail({ line, first: firstOf(me.name), note, link: link(them.id, `/?p=peers&lead=${q.id}`), settingsUrl: link(them.id, NOTIFICATIONS_PATH) }) }
          : undefined;
        return { message: locked ? `Referred to ${first}.` : `Referred to ${first}. It opens free for them, and you earn ${PASS_CREDIT} credits if they take it.`, mail, convId: c.id, me: me.id };
      }
      case "peer.refer": {
        // PMF F4: a lead to someone not on Merlin. Merlin emails them once, now, on this tap (the capped sender), a private page for LINK_DAYS days.
        const coId = company(a.companyId);
        const name = cleanPersonName(a.name);
        if (!name) throw new ActionError("Add their name.");
        const email = cleanAddress(a.email);
        if (!email) throw new ActionError("That doesn't look like an email yet, like pat@company.com.");
        if (referredToday(x) >= PASS_DAILY) throw new ActionError(`You can refer ${PASS_DAILY} leads a day. Refer more tomorrow.`);
        const no = referRefusal(seed, s, me, email, nowMs);
        if (no === "member") throw new ActionError("They're on Merlin already. Pick them from the list above.");
        if (no) throw new ActionError(no);
        if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Try again later.");
        const list = (p.links ??= []);
        if (list.some((l) => l.by === me.id && l.companyId === coId && l.email === email && linkStatus(l, nowMs) === "sent")) throw new ActionError(`You referred this one to ${firstOf(name)} already.`);
        const roleId = a.roleId ? x.pubSeat.get(String(a.roleId)) : undefined;
        if (a.roleId && (!roleId || !openRolesAt(x, coId).some((e) => e.id === roleId))) throw new ActionError("That role isn't open anymore.");
        const why = cleanText(a.why, WHY_MAX);
        const way = a.way ? wayOf(x, coId) : null;
        const at = takeAddress(s, email, nowMs);
        if (!at) throw new ActionError("Merlin has emailed them enough this week.");
        const l: LeadLink = { id: newId("ll"), key: randomBytes(18).toString("base64url"), by: me.id, companyId: coId, ...(roleId ? { roleId } : {}), name, email, why, ...(way ? { way } : {}), gift: !x.hiddenCo(coId), at: now, exp: new Date(nowMs + LINK_DAYS * DAY).toISOString(), sent: at };
        list.push(l);
        return { message: `Merlin emailed ${firstOf(name)} the lead.`, me: me.id, out: linkOut(x, l, base, now) };
      }
      case "peer.linkOff": {
        const l = (p.links ?? []).find((y) => y.id === String(a.id ?? "") && y.by === me.id);
        if (!l) throw new ActionError("That lead isn't there anymore.");
        if (l.joined) return { message: `${firstOf(l.name)} accepted it already.`, me: me.id };
        l.off ??= now;
        return { message: "The old link no longer opens.", me: me.id };
      }
      case "peer.linkAgain": {
        const l = (p.links ?? []).find((y) => y.id === String(a.id ?? "") && y.by === me.id);
        if (!l) throw new ActionError("That lead isn't there anymore.");
        if (linkStatus(l, nowMs) !== "expired") throw new ActionError(l.joined ? `${firstOf(l.name)} accepted it already.` : "That link still opens.");
        if (referredToday(x) >= PASS_DAILY) throw new ActionError(`You can refer ${PASS_DAILY} leads a day. Refer more tomorrow.`);
        const no = referRefusal(seed, s, me, l.email, nowMs);
        if (no === "member") throw new ActionError("They're on Merlin already. Refer it to them from the list.");
        if (no) throw new ActionError(no);
        if (!emailEnabled()) throw new ActionError("Merlin can't send email right now. Try again later.");
        const at = takeAddress(s, l.email, nowMs);
        if (!at) throw new ActionError("Merlin has emailed them enough this week.");
        const fresh: LeadLink = { ...l, gift: !x.hiddenCo(l.companyId), id: newId("ll"), key: randomBytes(18).toString("base64url"), at: now, exp: new Date(nowMs + LINK_DAYS * DAY).toISOString(), sent: at };
        delete fresh.off;
        delete fresh.tapped;
        (p.links ??= []).push(fresh);
        // The old one is replaced by the new: it leaves the list.
        p.links = p.links.filter((y) => y.id !== l.id);
        return { message: `Merlin emailed ${firstOf(l.name)} a new link.`, me: me.id, out: linkOut(x, fresh, base, now) };
      }
      case "peer.offerNo": {
        const coId = company(a.companyId);
        const o = ((p.offers ??= {})[me.id] ??= { cos: [], n: 0 });
        if (!o.cos.includes(coId)) o.cos.push(coId);
        o.n += 1;
        // Twice, and it rests on every company page for OFFER_REST_DAYS (spec).
        if (o.n >= 2) {
          o.until = new Date(nowMs + OFFER_REST_DAYS * DAY).toISOString();
          o.n = 0;
        }
        return { message: "", me: me.id };
      }
      case "peer.answer": {
        const q = p.passes.find((y) => y.id === String(a.id ?? "") && y.to === me.id);
        if (!q) throw new ActionError("That referral isn't there anymore.");
        if (q.status !== "new") return { message: q.status === "taken" ? "It's in your pipeline already." : "You turned this one down.", me: me.id };
        const by = x.idx.byId.get(q.by);
        const first = firstOf(by?.name ?? "They");
        q.answeredAt = now;
        if (!a.take) {
          q.status = "declined";
          // The reason from the picker, when one was picked (one of DECLINE_WHYS; anything else is left out).
          const why = DECLINE_WHYS.find((w) => w === a.why);
          if (why) q.why = why;
          return { message: why ? `${first} sees you turned it down: ${DECLINE_WORDS[why].toLowerCase()}.` : `${first} sees you turned it down.`, me: me.id };
        }
        q.status = "taken";
        const log = ((s.pipeline ??= {})[me.id] ??= emptyPipeline());
        const had = entryAt(log, q.companyId);
        if (had && (isOpen(had.stage) || had.stage === "quiet")) {
          had.lead ??= { passId: q.id, by: q.by };
          had.log.push({ at: now, text: `${first} referred this to you` });
          q.entryId = had.id;
        } else {
          // A peer's lead lands at Target: nothing went out from the member yet. Their note moves it to Sent (openEntry).
          const { entry } = openLead(log, { id: newId("pl"), companyId: q.companyId, nowMs, lead: { passId: q.id, by: q.by }, ...(q.conversationId ? { conversationId: q.conversationId } : {}) });
          entry.log.push({ at: now, text: `${first} referred this to you` });
          q.entryId = entry.id;
        }
        // The passer's credits: once per peer and company, within their daily earning cap (the rest is held and paid later).
        let credited = false;
        if (by && !p.passes.some((y) => y !== q && y.paid && y.by === q.by && y.to === q.to && y.companyId === q.companyId)) {
          T.releaseHeld(s, by.id, now);
          T.grant(s, by.id, PASS_CREDIT, "peer", `${q.id}.peer`, now);
          q.paid = true;
          credited = true;
        }
        return { message: `In your pipeline.${credited ? ` ${first} earns ${PASS_CREDIT} credits for thinking of you.` : ""}`, me: me.id };
      }
      case "peer.mute": {
        // Mute was removed (owner, Dec 22, 2026). The ones made before keep working until the member lifts them.
        if (a.on !== false) throw new ActionError("Mute isn't on Merlin anymore. Block them in Messages to stop hearing from them.");
        const them = peer(a.memberId);
        p.mutes[me.id] = (p.mutes[me.id] ?? []).filter((id) => id !== them.id);
        return { message: `Unmuted ${firstOf(them.name)}.`, me: me.id };
      }
      case "peer.team": {
        const them = peer(a.memberId);
        const coId = company(a.companyId);
        const first = firstOf(them.name);
        if (x.hiddenCo(coId)) throw new ActionError("Open the company first. Then you can team up on it.");
        if (!x.peerOk(them.id)) throw new ActionError(`${first} isn't in Peers right now.`);
        if (x.mutedBy(them.id, me.id)) throw new ActionError("They're not taking team-ups right now.");
        const pair = (t: TeamUp) => (t.by === me.id && t.with === them.id) || (t.by === them.id && t.with === me.id);
        if (p.teams.some((t) => t.companyId === coId && pair(t) && (t.status === "invited" || t.status === "active"))) throw new ActionError(`You and ${first} are on this one already.`);
        if (p.teams.filter((t) => t.by === me.id && nowMs - Date.parse(t.at) < DAY).length >= TEAM_DAILY) throw new ActionError(`You can ask ${TEAM_DAILY} peers a day to team up. Ask more tomorrow.`);
        if (p.teams.filter((t) => t.status === "active" && (t.by === me.id || t.with === me.id)).length >= TEAMS_OPEN) throw new ActionError(`You're on ${TEAMS_OPEN} teams, which is the limit. Leave one first.`);
        const note = cleanText(a.note, NOTE_MAX);
        const { t, c, theirName, myFn, theirFn } = startTeam(x, them, coId, note, now);
        const pairWords = myFn && theirFn ? `A ${myFn} and ${theirFn} pitch, together.` : "Two fractionals, one pitch.";
        const mail = emailOk(them.id)
          ? { to: them.email, ...teamEmail({ first: firstOf(me.name), company: theirName, pair: pairWords, note, link: link(them.id, `/?p=peers&team=${t.id}`), settingsUrl: link(them.id, NOTIFICATIONS_PATH) }) }
          : undefined;
        return { message: `You asked ${first} to team up.`, mail, convId: c.id, me: me.id };
      }
      case "peer.teamAnswer": {
        const t = p.teams.find((y) => y.id === String(a.id ?? "") && y.with === me.id);
        if (!t) throw new ActionError("That team-up isn't there anymore.");
        if (t.status !== "invited") return { message: t.status === "active" ? "You're on this team already." : "That team-up is closed.", me: me.id };
        // Who asked blocked them since: the ask no longer stands.
        if (a.join && x.blocked(t.by, me.id)) throw new ActionError("That team-up is closed.");
        const by = x.idx.byId.get(t.by);
        const first = firstOf(by?.name ?? "They");
        t.answeredAt = now;
        const c = (s.conversations ?? []).find((y) => y.id === t.conversationId);
        if (!a.join) {
          t.status = "declined";
          if (c && c.status === "open") Object.assign(c, { status: "closed", closedBy: me.id });
          return { message: `${first} sees that you'd rather not team up on this one.`, me: me.id };
        }
        t.status = "active";
        t.draft = { text: teamDraft({ company: x.companyName(t.companyId) ?? "your company", a: { first: firstOf(by?.name ?? ""), fn: x.fnOfMember(t.by) }, b: { first: firstOf(me.name), fn: x.fnOfMember(me.id) } }), by: t.by, at: now };
        // Both pipelines hold the company, marked "Teamed with …".
        for (const [mid, otherId] of [[t.by, t.with], [t.with, t.by]] as const) {
          const log = ((s.pipeline ??= {})[mid] ??= emptyPipeline());
          const other = firstOf(x.idx.byId.get(otherId)?.name ?? "a peer");
          const had = entryAt(log, t.companyId);
          if (had && (isOpen(had.stage) || had.stage === "quiet")) had.log.push({ at: now, text: `Teamed up with ${other}` });
          else openEntry(log, { id: newId("pl"), companyId: t.companyId, channel: "intro", to: {}, source: "peer", via: "message", nowMs, conversationId: t.conversationId }).entry.log.push({ at: now, text: `Teamed up with ${other}` });
        }
        return { message: `You and ${first} are a team on this one. Your shared thread is in Peers.`, me: me.id };
      }
      case "peer.teamLeave": {
        const t = p.teams.find((y) => y.id === String(a.id ?? "") && (y.by === me.id || y.with === me.id));
        if (!t) throw new ActionError("That team isn't there anymore.");
        if (t.status === "ended" || t.status === "declined") return { message: "This team is closed.", me: me.id };
        t.status = t.status === "invited" ? "declined" : "ended";
        t.left = { by: me.id, at: now };
        const c = (s.conversations ?? []).find((y) => y.id === t.conversationId);
        if (c && c.status === "open") Object.assign(c, { status: "closed", closedBy: me.id });
        const other = firstOf(x.idx.byId.get(t.by === me.id ? t.with : t.by)?.name ?? "They");
        return { message: `You left the team. ${other} keeps their deal there.`, me: me.id };
      }
      case "peer.teamDraft": {
        const t = p.teams.find((y) => y.id === String(a.id ?? "") && (y.by === me.id || y.with === me.id));
        // The shared draft is read by both: someone the teammate blocked writes nothing more in it.
        if (!t || t.status !== "active" || x.blocked(t.by === me.id ? t.with : t.by, me.id)) throw new ActionError("That team isn't active anymore.");
        const text = cleanText(a.text, DRAFT_MAX);
        if (!text) throw new ActionError("Write the note first.");
        t.draft = { text, by: me.id, at: now };
        return { message: "Your teammate can see your change.", me: me.id };
      }
      case "peer.circleJoin": {
        if (circleOfMember(p, me.id)) throw new ActionError("You're in a circle already. Leave it first to join another.");
        const offer = offerFor(x);
        const want = a.circleId === null || a.circleId === undefined ? null : String(a.circleId);
        if (want) {
          const c = p.circles.find((y) => y.id === want);
          if (!c || offer.id !== want) throw new ActionError("That circle is full or no longer fits. Here's the one that does now.");
          c.members.push({ id: me.id, at: now });
          c.readAt[me.id] = now;
          return { message: `You're in ${c.name}.`, me: me.id };
        }
        const shape = x.shapeOf(me.id) ?? { industries: [], employees: [] };
        const c: Circle = { id: newId("ci"), name: circleName(shape), at: now, members: [{ id: me.id, at: now }], industries: shape.industries.slice(0, 4), employees: shape.employees.slice(0, 3), posts: [], readAt: { [me.id]: now } };
        p.circles.push(c);
        return { message: `You started ${c.name}. Merlin suggests it to fractionals in other functions who work with the same kind of company, up to ${CIRCLE_MAX}.`, me: me.id };
      }
      case "peer.circleLeave": {
        const c = circleOfMember(p, me.id);
        if (!c) return { message: "You're not in a circle.", me: me.id };
        c.members = c.members.filter((m) => m.id !== me.id);
        delete c.readAt[me.id];
        return { message: `You left ${c.name}.`, me: me.id };
      }
      case "peer.circlePost": {
        const c = circleOfMember(p, me.id);
        if (!c) throw new ActionError("Join a circle first.");
        const text = cleanText(a.text, POST_MAX);
        if (!text) throw new ActionError("Write something first.");
        if (c.posts.filter((y) => y.by === me.id && nowMs - Date.parse(y.at) < DAY).length >= CIRCLE_POSTS_DAILY) throw new ActionError(`That's ${CIRCLE_POSTS_DAILY} posts today, which is the limit.`);
        c.posts.push({ id: newId("cp"), by: me.id, at: now, month: monthOf(nowMs), text });
        if (c.posts.length > 2000) c.posts.splice(0, c.posts.length - 2000);
        c.readAt[me.id] = now;
        return { message: "Posted to your circle.", me: me.id };
      }
      case "peer.circleRead": {
        const c = circleOfMember(p, me.id);
        if (c) c.readAt[me.id] = now;
        return { message: "", me: me.id };
      }
      case "peer.invite": {
        // Inviting a fractional who isn't on Merlin yet: the member sends the note themselves (Copy invite,
        // LinkedIn, Gmail). Merlin keeps the invite, with the company and why, and sends nothing.
        const coId = company(a.companyId);
        if (x.hiddenCo(coId)) throw new ActionError("Open the company first. Then you can invite someone to it.");
        const hit = inviteeOf(seed, s, x, a.who, nowMs);
        if (!hit) throw new ActionError("That fractional can't be invited from here.");
        const intent: InviteIntent = a.intent === "refer" ? "refer" : "team";
        const note = cleanText(a.note, NOTE_MAX);
        const via = INVITE_VIA.includes(a.via as InviteVia) ? (a.via as InviteVia) : null;
        const list = (p.invites ??= []);
        const first = firstOf(hit.name);
        let inv = list.find((i) => i.by === me.id && i.companyId === coId && i.seat === hit.seatId);
        if (inv) {
          if (!inv.joined) {
            if (note) inv.note = note;
            inv.intent = intent;
          }
        } else {
          if (list.filter((i) => i.by === me.id && nowMs - Date.parse(i.at) < DAY).length >= INVITE_DAILY) throw new ActionError(`You can invite ${INVITE_DAILY} fractionals a day. Invite more tomorrow.`);
          const roleId = intent === "refer" && a.roleId ? x.pubSeat.get(String(a.roleId)) : undefined;
          inv = { id: newId("pi"), by: me.id, companyId: coId, intent, ...(roleId ? { roleId } : {}), seat: hit.seatId, nameKey: normName(hit.name), note, at: now, via: [] };
          list.push(inv);
        }
        if (via && !inv.via.includes(via)) inv.via.push(via);
        return { message: intent === "team" ? `Invite saved. When ${first} joins from your link, your team-up is waiting for them.` : `Invite saved. When ${first} joins from your link, your referral is waiting for them.`, me: me.id };
      }
      case "peer.inviteSeen": {
        const inv = (p.invites ?? []).find((i) => i.id === String(a.id ?? "") && i.by === me.id);
        if (inv && !inv.seen) inv.seen = now;
        return { message: "", me: me.id };
      }
      case "peer.seen": {
        p.seen[me.id] = now;
        return { message: "", me: me.id };
      }
      default:
        throw new ActionError("That isn't something Merlin can do yet. Reload the page and try again.");
    }
  });
  if (out.mail) {
    const m = out.mail;
    void sendEmail(m.to, m.subject, m.text, m.html).catch((e) => console.error("peer email failed", e));
  }
  // A lead referred by email (PMF F4): sent now, on the member's tap. When it doesn't go out, the lead is taken back and the member is told.
  if (out.out) {
    const how = await sendPut(out.out);
    if (how === "refused") throw new ActionError("That didn't go out. Try again in a few minutes.");
    if (how === "later") out.message = SENDING;
  }
  // Slack or a webhook for the peer, as a message alert (lib/notify).
  if (out.convId) {
    const id = out.convId;
    void import("./notify/events").then((n) => n.afterMessage(id)).catch((e) => console.error("peer alert failed", e));
  }
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s)!;
  return { message: out.message, peers: await viewOf(seed, s, me, Date.now()) };
}

/** What the connector says about a lead (lib/mcp/peers.ts): never a locked company's name, never anyone's contacts. */
export const lockedCompanyWords = (rec: { name: string | null; kind: string | null }) => rec.name ?? (rec.kind ? `a locked ${rec.kind}` : HIDDEN_COMPANY);
export { agoWords, KNOWN_WORDS };

/* ---------- Home's Your Fractional Network ---------- */

const JOIN_DAYS = 30;
/**
 * Kept across commits, so facts alone: no function and no record of the directory. A function kept here would hold all it was
 * made beside, the member's whole context and with it an old copy of the state, one for every member who opened Home
 * (scripts/test-day-memory.mts).
 */
interface Ties {
  people: { id: string; pub: string; title: string | null; fn: string | null; leads: boolean; line: string | null; shared: string[]; seats: { co: string; name: string; now: boolean }[]; fits: boolean }[];
  known: Set<string>;
  talked: Set<string>;
  myFn: string | null;
}
/**
 * Parts of the state these ties do not turn on: the member's own deals and moves, which change on every tap on Home. A commit
 * that touched only these keeps the answer. scripts/test-home-loop.mts checks a kept answer against one worked out again.
 */
export const TIES_BLIND: ReadonlySet<string> = new Set(["pipeline", "routes", "routeStats", "moves", "personDrafts", "inbox", "money", "onceDone", "mailOut"]);
export const forgetTies = () => tiesKept.clear();
const tiesKept = new Room<{ ver: number; day: string; built: number; v: Ties }>("Home: fractional ties", 200, 8);
function* homeTies(x: Ctx, seed: Seed, s: State, nowMs: number): Steps<Ties> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const ver = committedVersion(s);
  const was = tiesKept.get(x.me.id);
  if (was && ver !== null && was.built === noOf(seed) && was.day === day && carriedAcross(was.ver, s, TIES_BLIND)) return was.v;
  const v = yield* workTies(x, seed, s, nowMs);
  if (ver !== null) tiesKept.set(x.me.id, { built: noOf(seed), ver, day, v });
  return v;
}
function* workTies(x: Ctx, seed: Seed, s: State, nowMs: number): Steps<Ties> {
  const me = x.me;
  const recs = new Map((yield* recordSteps(seed, s, me, nowMs, true)).filter((r) => r.memberId && !r.locked && !r.you).map((r) => [r.memberId!, r] as const));
  // In the directory, signed in, never blocked or muted.
  const shows = (id: string) => !!id && x.peerOk(id) && !x.hidden(id) && !x.mutedBy(me.id, id);
  // Every member the directory shows, with their record when they have a seat on file. "Serves your kind of client" is the
  // directory's own test: their record's, else the kinds of client both name on their cards (overlapOf).
  const shape = x.shapeOf(me.id);
  const myFn = x.fnOfMember(me.id);
  // The companies the viewer sees by name, for each one's listed seats.
  const seatsOf = (r: FractionalRec | undefined) => (r?.seats ?? []).flatMap((st) => ((n) => (n ? [{ co: st.co, name: n, now: st.now }] : []))(x.companyName(x.pubCompany.get(st.co) ?? "")));

  const people = x.idx.all.filter((m) => shows(m.id)).map((m) => ((r) => ({ id: m.id, pub: T.pubId(m.id), title: r?.title ?? null, fn: r?.fn ?? null, leads: r?.leads === "open", line: r?.clients?.line ?? null, shared: (r?.ball?.names ?? []).slice(0, 3), connected: !!r?.connected, seats: seatsOf(r), fits: r?.fits || overlapOf(shape, x.shapeOf(m.id)) > 0 }))(recs.get(T.pubId(m.id))));

  // Who the viewer knows already: a conversation, a connection, or their own contacts (the Fractionals page's own list).
  const talkedTo = new Set(x.convWith.keys());
  const known = new Set(people.filter((p) => p.connected || talkedTo.has(p.id) || (s.inviteJoins ?? []).some((j) => j.by === me.id && j.invitee === p.id && !j.skip)).map((p) => p.id));
  let at = 0;
  for (const c of (yield* contactsSteps(seed, s, me, nowMs)).contacts) {
    if ((++at & STEP_EVERY) === 0) yield;
    ((id) => id && known.add(id))(memberOfContact(seed, s, c, nowMs));
  }
  return { people: people.map(({ connected: _c, ...p }) => p), known, talked: talkedTo, myFn }; // eslint-disable-line @typescript-eslint/no-unused-vars
}

/**
 * Home's section 4 (lib/dayTypes.ts DayNetwork), from the same directory, ties and pods the Fractionals page reads: who to
 * connect with and one true reason each, who joined from the member's invite or wrote to connect, and one pod that would
 * fit. `cos`: the member's targets and today's picks with no warm path (public ids).
 *
 * Every reason is something the person already shows other members: a seat the directory lists for this viewer at a company
 * the viewer sees by name, the clients on their card, Open to leads. Who the viewer knows comes from the viewer's own
 * contacts and conversations. Nobody else's contacts, targets or pipeline are read. First names, never he or she.
 */
export async function homeNetwork(token: string | null, o: { cos: { id: string; target: boolean }[]; /** Names already asked above on the page. */ skip?: readonly string[]; tz: string; nowMs: number }): Promise<DayNetwork | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const { nowMs } = o;
  // Read by the ties below, over every fractional on file: worked out in steps first.
  await timed("fractionals.base:all", () => runSliced(baseSteps(seed, s), "base"));
  const x = ctxOf(seed, s, me, nowMs);
  if (x.testish(me.id)) return null;
  await handBack();
  const { people, known, talked, myFn } = await runSliced(homeTies(x, seed, s, nowMs), "ties");

  const skip = new Set((o.skip ?? []).map((n) => normName(n)));
  const want = new Map(o.cos.map((c) => [c.id, c.target] as const));
  const knownAt = new Map<string, string>();
  for (const p of people) if (known.has(p.id)) for (const st of p.seats) if (!knownAt.has(st.co)) knownAt.set(st.co, p.id);
  const cards = people
    // Whoever asked the member is a row below, not a suggestion; one they said "Not now" to is not offered again.
    .filter((p) => !known.has(p.id) && !askOf(s.grow, p.id, me.id) && !skip.has(normName(x.nameOf(p.id))))
    .flatMap((p): { rank: number; fit: number; card: DayPerson }[] => {
      const name = x.nameOf(p.id);
      const first = firstOf(name);
      const fn = x.fnOfMember(p.id) ?? p.fn ?? null;
      const mine = p.seats;
      const card = (rank: number, head: string, sub: string | null) => [{ rank, fit: (p.fits ? 2 : 0) + (complements(myFn, fn) ? 1 : 0), card: { id: p.pub, name, first, title: x.titleOf(p.id) || p.title || (fn ? `Fractional ${fn}` : "Fractional"), head, sub, ...(askOf(s.grow, me.id, p.id) ? { asked: true as const } : {}) } }];
      const at = mine.filter((st) => want.has(st.co)).sort((a, b) => Number(b.now) - Number(a.now) || Number(want.get(b.co)) - Number(want.get(a.co)))[0];
      if (at) return card(at.now ? 0 : 1, at.now ? `${first} works with ${at.name} now.` : `${first} worked at ${at.name}.`, want.get(at.co) ? `${at.name} is one of your targets.` : "You have no intro there yet.");
      const both = mine.find((st) => knownAt.has(st.co));
      if (both) {
        const mate = firstOf(x.nameOf(knownAt.get(both.co)!));
        return card(2, `${first} and ${mate} both worked at ${both.name}.`, `You know ${mate}.`);
      }
      if (p.fits && myFn && fn && complements(myFn, fn)) return card(3, `${first} works with the same kind of companies you do.`, `${first} does ${fn}. You do ${myFn}.`);
      if (p.leads && complements(myFn, fn)) return card(4, `${first} is open to referrals.`, p.line ? `Works with ${p.line}.` : null);
      return [];
    })
    .sort((a, b) => a.rank - b.rank || b.fit - a.fit || a.card.name.localeCompare(b.card.name) || a.card.id.localeCompare(b.card.id));

  const today = localDay(nowMs, o.tz);
  const when = (iso: string) => ((d) => ((n) => (n === 0 ? "Today" : n === 1 ? "Yesterday" : shortDay(d)))(sigAgeDays(d, today) ?? 99))(localDay(Date.parse(iso), o.tz));
  const fresh = (iso: string) => nowMs - Date.parse(iso) < JOIN_DAYS * DAY;
  const row = (kind: DayJoin["kind"], id: string, at: string): DayJoin & { at: string } => ({ key: `${kind}:${T.pubId(id)}`, id: T.pubId(id), name: x.nameOf(id), first: firstOf(x.nameOf(id)), kind, sub: [x.titleOf(id) || (x.fnOfMember(id) ? `Fractional ${x.fnOfMember(id)}` : ""), when(at)].filter(Boolean).join(" \u00b7 "), at });
  const wrote = (id: string) => (s.conversations ?? []).some((c) => (c.a === me.id || c.b === me.id) && (c.a === id || c.b === id) && c.messages.some((m) => m.by === me.id));
  const joined = (s.inviteJoins ?? []).filter((j) => j.by === me.id && !j.skip && fresh(j.at) && x.peerOk(j.invitee) && !wrote(j.invitee)).map((j) => row("accepted", j.invitee, j.at));
  // Connect, tapped by someone on Merlin: waits for this member's yes for as long as it takes.
  const requests = asksTo(s.grow, me.id).filter((q) => x.peerOk(q.by) && pairOk(seed, s, q.by, me.id)).map((q) => row("request", q.by, q.at));
  const asks = (s.conversations ?? [])
    .filter((c) => c.kind === "partners" && c.b === me.id && c.status === "open" && x.peerOk(c.a) && !wrote(c.a) && !!c.messages.length && fresh(x.lastAt(c)) && !joined.some((j) => j.id === T.pubId(c.a)) && !requests.some((j) => j.id === T.pubId(c.a)))
    .map((c) => ({ ...row("asks", c.a, x.lastAt(c)), chat: c.id }));
  const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
  const joins = [...requests, ...joined.filter((j) => !requests.some((q) => q.id === j.id)).sort(newest), ...asks.sort(newest)].map(({ at: _at, ...j }): DayJoin => j); // eslint-disable-line @typescript-eslint/no-unused-vars

  // One pod: two people the viewer already knows, each in a function neither of the other two has. Only for someone in no pod.
  let pod: DayPod | null = null;
  if (podsOn() && myFn && !(s.pods?.list ?? []).some((p) => p.members.some((m) => m.id === me.id) || p.invites.some((i) => i.to === me.id)) && !s.profiles[me.id]?.journey?.podNo) {
    const mates = people
      .filter((p) => known.has(p.id))
      .map((p) => ({ ...p, fn: x.fnOfMember(p.id) }))
      .filter((p) => p.fn && complements(myFn, p.fn))
      .sort((a, b) => Number(b.fits) - Number(a.fits) || Number(talked.has(b.id)) - Number(talked.has(a.id)) || x.nameOf(a.id).localeCompare(x.nameOf(b.id)));
    const two = mates.flatMap((a, k) => mates.slice(k + 1).filter((b) => complements(a.fn, b.fn)).map((b) => [a, b]))[0];
    if (two)
      pod = {
        fn: myFn,
        who: two.map((p) => ({ id: p.pub, name: x.nameOf(p.id), first: firstOf(x.nameOf(p.id)), fn: p.fn! })),
        line: two.every((p) => p.fits) ? "You serve the same kind of company in different functions." : "You cover three different functions.",
      };
  }
  const connect = cards.slice(0, CONNECT_SHOWN).map((c) => c.card);
  return connect.length || joins.length || pod ? { connect, joins, pod } : null;
}
