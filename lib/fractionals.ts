/**
 * Fractionals (the app's page "fractionals", app/post/Fractionals.tsx): one record per fractional,
 * as the signed-in viewer may see it. GET /api/table?fractionals=1 (FractionalsView) and
 * ?fractionals=home (FractionalsHome, Home's one quiet line).
 *
 * Who is in it (lib/table.ts personIndex, lib/fractionalsCore.ts groupSeats): a member who holds or
 * held fractional seats, and a seat holder named on a seat who isn't a member yet (names come from
 * public profiles on US seats only, as the seat files give them). A member's seats are one record,
 * then seats that share a one-way person key, else each named seat is its own. Unnamed seats make
 * no record.
 *
 * What the viewer sees of each:
 *  - a member who said "Show me in the Fractionals directory": their full name, title, seats and the
 *    clients they state, free (and their own line and city, Profile.headline and city). One who said
 *    no, or hides their name on their seats, is left out entirely (no row, no count). One who hasn't
 *    chosen shows by first name and last initial (as Referral partners did), unless the viewer sees one of their seats.
 *  - someone not on Merlin yet: their full name, free (PEERS_FREE: fellow fractionals never cost a
 *    credit), with the role of each seat whose company the viewer can see. Names taken off with
 *    Remove my name, outside the US or unverified past RN_UNVERIFIED_NAMES_UNTIL are never on file.
 *  - always free: function and level (read from their titles), how many seats now and past, and
 *    the clients they serve (a member's stated ones, else read from their seats' companies' free
 *    facts, "From their seats"). A seat at a company the viewer sees by name goes out as public
 *    ids, and the page draws it from its own table. A seat at a company locked to the viewer goes
 *    out with no seat id and no company id, only the company's free facts (SeatTags): a holder's
 *    name is never tied to a row of the viewer's table (owner decision 2026-12-10). The server keeps
 *    the ids for its own sums (fractionalRecords, for Peers), and wireSteps takes them off.
 * Never a person key, a source id, an email, or a member's Google network.
 */
import { goingNow } from "./seatNow";
import { cardCases } from "./evidenceWire";
import { each, runSync, STEP_EVERY, together, type Steps } from "./stepping";
import { runSliced } from "./radar/steps";
import { keepsakesOn, publicShelf } from "./keepsakes/compute";
import { repSyncOn } from "./keepsakes/reputation";
import { initials } from "./initials";
import { picFor } from "./pictureCore";
import { carriedAcross, committedVersion, fractionalInternals as F, isAdmin, loadSeed, normName, loadState, memberByToken, tableInternals as T, type Member, type Seed, type State } from "./table";
import { ownTitle as profileTitle } from "./memberName";
import { clientsFromIcp, clientsFromSeats, clientsLine, fitsIcp, levelOf, levelRank, shortName, type ClientCo, type Clients, type Level } from "./fractionalsCore";
import { PEERS_FREE, functionOf } from "./tableFields";
import { crystalCompanyIds, warmCrystal } from "./radar";
import { linksOf } from "./paths/links";
import { connectSends } from "./growCore";
import type { FractionalRec, FractionalRecFull, FractionalsHome, FractionalsView, SeatTags } from "./tableTypes";

/** What is the same for every viewer, built once per state: each record's seats in order, function and level, clients from seats. */
interface Base {
  gi: number;
  rid: string;
  member: Member | null;
  /** The member has signed in: on Merlin. */
  on: boolean;
  seats: string[];
  current: Set<string>;
  /** Seats going now (the cards' counts), by the one rule (lib/seatNow.ts). */
  nowKnown: Set<string>;
  fn: string | null;
  level: Level | null;
  fns: string[];
  /** The newest current seat's role, else the newest seat's (the stored value: shown only when the viewer sees it). */
  leadSeat: string;
  cos: ClientCo[];
  fromSeats: Clients;
  /** The name on file (a member's own name, else the newest seat's). */
  name: string;
  joinedAt: string | null;
}

const bases = new WeakMap<object, Base[]>();
/**
 * Parts of the state the directory's base never reads: what a visit and a tap write. A commit that touched only these keeps
 * the base (7 MB at 6,000 companies) instead of making one more for the new state. Of `seen` and `ips` it asks only whether a member
 * ever came. scripts/test-home-loop.mts reads what it reads and fails when one of these is.
 */
export const BASE_BLIND: ReadonlySet<string> = new Set([
  "pipeline", "routes", "routeStats", "moves", "ledger", "follows", "signals", "inbox", "personDrafts", "companyNotes", "money",
  "visitDays", "zones", "firstOpen", "inviteJoins", "sentLinks", "signins", "jobRuns",
]);
let lastBase: { seed: Seed; g: object; ver: number; out: Base[] } | null = null;

/** Going now by the one rule (lib/seatNow.ts): Active, Ongoing, or a start and no end. A seat with no dates at all is past. */
const isCurrent = (s: State, e: Parameters<typeof T.live>[0]) => goingNow(T.live(e, s, "status"), T.live(e, s, "start"), T.live(e, s, "end"));

export const baseOf = (seed: Seed, s: State): Base[] => runSync(baseSteps(seed, s));
const baseGoing = new WeakMap<object, Steps<Base[]>>();
/** baseOf in steps (lib/stepping.ts), one run for every caller waiting on the same records: run first, baseOf reads it from the memo. */
export function* baseSteps(seed: Seed, s: State): Steps<Base[]> {
  const g = F.viewGraph(seed, s);
  const p = yield* F.personIndexSteps(g, s);
  return yield* together(baseGoing, p, () => baseNow(seed, s, g, p), () => makeBase(seed, s, g, p));
}
/**
 * Who a record's clients are and whether they fit, without the facts read from listings an app is not given (`out`: such a company).
 * Worked out for that answer alone: the shared records are never changed. A member's own words about their clients stand.
 */
export function clientsWithout(seed: Seed, s: State, me: Member, rec: FractionalRec, out: ReadonlySet<string>): { line: string; fits: boolean } {
  const b = rec.clients?.from === "seats" ? baseOf(seed, s).find((x) => x.rid === rec.id) : undefined;
  const g = F.viewGraph(seed, s);
  const coOf = (id: string) => g.engagements.get(id)?.companyId ?? "";
  if (!b || !b.seats.some((id) => out.has(coOf(id)))) return { line: rec.clients?.line ?? "", fits: !!rec.fits };
  const cos: ClientCo[] = b.seats.map((id) => {
    const c = g.companies.get(coOf(id));
    const word = (k: string) => (out.has(coOf(id)) && T.valueOf(c, s, k)?.by === "scan" ? null : T.live(c, s, k) ?? null);
    return { industry: word("industry"), employees: word("employees"), revenue: word("revenue"), country: word("hq") ? T.geoOf(c, s).country : null };
  });
  const known = cos.some((c) => c.industry || c.employees || c.revenue || c.country);
  return { line: known ? clientsLine(clientsFromSeats(cos)) : "", fits: known && fitsIcp(T.idealIcpOf(seed, s, me.id), null, cos) };
}
type G = ReturnType<typeof F.viewGraph>;
type P = ReturnType<typeof F.personIndex>;
function baseNow(seed: Seed, s: State, g: G, p: P): Base[] | undefined {
  const hit = bases.get(p);
  if (hit) return hit;
  const ver = committedVersion(s);
  if (lastBase && ver !== null && lastBase.seed === seed && lastBase.g === g && carriedAcross(lastBase.ver, s, BASE_BLIND, { came: true })) {
    bases.set(p, lastBase.out);
    return lastBase.out;
  }
  return undefined;
}
function* makeBase(seed: Seed, s: State, g: G, p: P): Steps<Base[]> {
  const ver = committedVersion(s);
  const served = s === F.stateNow();
  const idx = T.memberIndex(seed, s);
  const joined = new Map(s.members.map((m) => [m.id, m.at]));
  const out: Base[] = [];
  for (let gi = 0; gi < p.groups.length; gi++) {
    if ((gi & STEP_EVERY) === STEP_EVERY) yield;
    const gr = p.groups[gi];
    const engs = gr.seats.map((id) => g.engagements.get(id)!).filter(Boolean);
    if (!engs.length) continue;
    const current = new Set(engs.filter((e) => isCurrent(s, e)).map((e) => e.id));
    const start = (id: string) => T.live(g.engagements.get(id), s, "start") ?? "";
    const ordered = [...engs].sort((a, b) => Number(current.has(b.id)) - Number(current.has(a.id)) || start(b.id).localeCompare(start(a.id))).map((e) => e.id);
    // Function and level: the most senior of their current seats, else of all.
    const lead = ordered
      .map((id) => {
        const e = g.engagements.get(id)!;
        const role = T.live(e, s, "role");
        return { id, level: levelOf(role), fn: T.fnOf(e, s) ?? functionOf(role), now: current.has(id) };
      })
      .sort((a, b) => Number(b.now) - Number(a.now) || levelRank(a.level) - levelRank(b.level));
    const member = gr.member ? idx.byId.get(gr.member) ?? null : null;
    const fns = [...new Set(lead.map((x) => x.fn).filter((x): x is string => !!x && x !== "Other"))];
    const prof = member ? s.profiles[member.id] : undefined;
    const fn = lead.find((x) => x.fn && x.fn !== "Other")?.fn ?? (member ? prof?.function ?? functionOf(prof?.title || member.title) : null) ?? null;
    const level = lead[0]?.level ?? (member ? levelOf(prof?.title || member.title) : null);
    const cos: ClientCo[] = engs.map((e) => {
      const c = g.companies.get(e.companyId);
      return { industry: T.live(c, s, "industry"), employees: T.live(c, s, "employees"), revenue: T.live(c, s, "revenue"), country: T.geoOf(c, s).country };
    });
    out.push({
      gi,
      rid: gr.rid,
      member,
      on: !!member && T.signedIn(s, idx, member.id),
      seats: ordered,
      current,
      nowKnown: current,
      fn,
      level,
      fns,
      leadSeat: ordered[0],
      cos,
      fromSeats: clientsFromSeats(cos),
      name: member?.name ?? T.live(g.engagements.get(ordered[0]), s, "operator") ?? "",
      joinedAt: member ? joined.get(member.id) ?? null : null,
    });
  }
  // Kept for the committed state only: a draft changes in place.
  if (served) bases.set(p, out);
  if (ver !== null && !(lastBase && lastBase.ver > ver)) lastBase = { seed, g, ver, out };
  return out;
}

const initialsOf = initials;

/**
 * The companies `me` holds a seat at, as their own card lists them, the current ones first: whose logo they may use as
 * their picture (lib/picture.ts). Internal ids, for the server alone.
 */
export function memberSeatCompanies(seed: Seed, s: State, me: Member): { internal: string; name: string; now: boolean }[] {
  const g = F.viewGraph(seed, s);
  const base = baseOf(seed, s);
  const kept = F.keptOf(seed, s, g);
  const mine = base.find((b) => b.member?.id === me.id) ?? base.find((b) => !b.member && kept.get(b.gi) === me.id);
  if (!mine) return [];
  const out = new Map<string, { internal: string; name: string; now: boolean }>();
  for (const id of mine.seats) {
    const e = g.engagements.get(id);
    const c = e ? g.companies.get(e.companyId) : undefined;
    if (!e || !c) continue;
    const now = mine.nowKnown.has(id) || (out.get(c.id)?.now ?? false);
    out.set(c.id, { internal: c.id, name: c.name, now });
  }
  return [...out.values()].sort((a, b) => Number(b.now) - Number(a.now));
}

/** Out of the directory: they said no, or turned Referral partners off, or closed their account (State.closures). */
/** A member who hides their name on their seats is out of it too: the directory is names and seats. */
const hiddenMember = (s: State, id: string) =>
  !!s.closures?.[id] || !!s.profiles[id]?.nameHidden || s.profiles[id]?.fractionals === false || (s.profiles[id]?.fractionals === undefined && !!s.profiles[id]?.partnersOff);

/** The viewer's Crystal Ball companies (internal ids, every day it keeps). Empty when it can't be read. */
function ballOf(seed: Seed, s: State, me: Member, nowMs: number): Set<string> {
  try {
    return crystalCompanyIds(seed, s, me, nowMs);
  } catch {
    return new Set();
  }
}

/**
 * The records as they are sent: a seat at a company locked to `me` loses its seat id and company
 * id and carries the company's free facts instead. Seats keep their order. `known`: the companies
 * `me` sees by name (lib/table.ts seenCompanies: theirs, unlocked, opened by the trial, or every
 * one on Pro and Close).
 */
function* wireSteps(seed: Seed, s: State, me: Member, records: FractionalRecFull[], nowMs: number): Steps<FractionalRec[]> {
  const g = F.viewGraph(seed, s);
  const known = F.knownCompanies(g, s, T.memberIndex(seed, s), me);
  // The trial with opens left today reads every company's name already (lib/table.ts shownName): it keeps every link.
  // An admin's table names every company (lib/table.ts identityHidden), so nothing is locked to them here either.
  const namesAll = isAdmin(me) || (T.accessFor(s, me.id, nowMs) === "trial" && T.trialOpensLeft(s, me.id, nowMs) > 0);
  const seatOf = new Map<string, string>();
  yield* each(yield* baseSteps(seed, s), (b) => b.seats.forEach((id) => seatOf.set(T.pubId(id), id)));
  // A Connect on a seat at a company the viewer doesn't see goes out without the seat's id (owner decision 2026-12-10).
  const seatShown = (pub: string) => {
    const e = g.engagements.get(seatOf.get(pub) ?? "");
    return !!e && (namesAll || known.has(e.companyId));
  };
  const wired = ({ team: _team, ...r }: FractionalRecFull): FractionalRec => ({
    ...r,
    ...(r.invite && r.invite.seat && !r.you && !seatShown(r.invite.seat) ? { invite: (({ seat: _seat, ...inv }) => inv)(r.invite) } : {}),
    seats: r.seats.map((st) => {
      const e = g.engagements.get(seatOf.get(st.id) ?? "");
      if (e && (r.you || namesAll || known.has(e.companyId))) return st;
      const c = e ? g.companies.get(e.companyId) : undefined;
      const geo = T.geoOf(c, s);
      const fn = e ? T.fnOf(e, s) ?? functionOf(T.live(e, s, "role")) : null;
      const tags: SeatTags = { industry: T.live(c, s, "industry") ?? null, employees: T.live(c, s, "employees") ?? null, revenue: T.live(c, s, "revenue") ?? null, country: geo.country ?? null, region: geo.region ?? null, fn: fn && fn !== "Other" ? fn : null };
      return { now: st.now, tags };
    }),
    // The invite names a seat: only ever one at a company the viewer sees (recordSteps), kept as it is.
  });
  const out: FractionalRec[] = [];
  yield* each(records, (r) => void out.push(wired(r)));
  return out;
}

/**
 * Every record as `me` may see it, with every seat's ids: for the server's own sums, never sent as it is (wireSteps). In steps
 * (lib/stepping.ts): in one go they held the server's one thread 1.1 to 1.8 s at 24,000 companies. `membersOnly`: the members on
 * Merlin alone, none of the seat holders who are not (Home): a few hundred, not thousands.
 */
export function* recordSteps(seed: Seed, s: State, me: Member, nowMs: number, membersOnly = false): Steps<FractionalRecFull[]> {
  const g = F.viewGraph(seed, s);
  const idx = T.memberIndex(seed, s);
  const base = yield* baseSteps(seed, s);
  const icp = T.idealIcpOf(seed, s, me.id);
  const known = F.knownCompanies(g, s, idx, me);
  yield;
  const ball = ballOf(seed, s, me, nowMs);
  yield;
  const myInvites = new Map((s.seatInvites ?? []).filter((x) => x.by === me.id).map((x) => [x.engagementId, x.at] as const));
  // Connect (lib/connectCore.ts): the people who asked not to be invited again, and who the member is connected with.
  const noInvite = new Set(s.grow?.noInvite ?? []);
  const links = linksOf(seed, s, me);
  // Someone who joined through the member's link under the name on their seats is connected, whatever address they used. Only
  // members from before the asking began: since then a name says nothing about whose seats they are until they claim them.
  const joinedNames = new Set(s.members.filter((m) => m.referredBy === me.id && !m.asks && links.has(m.id)).map((m) => normName(m.name)).filter(Boolean));
  const blocks = (a: string, b: string) => (s.blocks?.[a] ?? []).includes(b);
  const lastWith = new Map<string, { id: string; at: string }>();
  for (const c of s.conversations ?? []) {
    const other = c.a === me.id ? c.b : c.b === me.id ? c.a : null;
    if (!other) continue;
    const at = c.messages[c.messages.length - 1]?.at ?? c.createdAt;
    if (!lastWith.has(other) || lastWith.get(other)!.at < at) lastWith.set(other, { id: c.id, at });
  }
  // A closed account is nobody on Merlin (lib/table.ts memberIndex leaves it out): its seats never show it by name here either.
  const closedNames = new Set([...seed.members, ...s.members].filter((m) => s.closures?.[m.id]).map((m) => normName(m.name)).filter(Boolean));
  // Companies in common: the viewer's own seats' companies, their pipeline, their Crystal Ball.
  const mine = base.find((b) => b.member?.id === me.id);
  const mySeatCos = new Set((mine?.seats ?? []).map((id) => g.engagements.get(id)?.companyId).filter((x): x is string => !!x));
  const myPipe = new Set((s.pipeline?.[me.id]?.entries ?? []).map((e) => e.companyId));
  // Seats on file under a name nobody claimed are that person's record, not on Merlin, whoever joined under the same name:
  // they are a member's only once the member claims them (lib/table.ts foundSeatsOf). While someone shown to be that person
  // hasn't answered, the record is left out: nobody is offered to invite someone who is here (shieldsOf).
  const asked = F.shieldsOf(seed, s, g);
  yield;
  // One that stays on the card of a member who joined before the asking began (keptOf): their card when they have no other.
  const kept = F.keptOf(seed, s, g);
  yield;
  const ownCard = new Set(base.filter((b) => b.member).map((b) => b.member!.id));
  const out: FractionalRecFull[] = [];
  const keep = keepsakesOn();
  // The Reputation Index seal shows only once the Revenue Nomad integration is on (RN_REPUTATION_SYNC).
  const seal = repSyncOn();
  let looked = 0;
  for (const b0 of base) {
    if ((++looked & STEP_EVERY) === 0) yield;
    const km = !b0.member ? idx.byId.get(kept.get(b0.gi) ?? "") : undefined;
    if (!b0.member && asked.has(b0.gi) && (!km || ownCard.has(km.id))) continue;
    const b = km ? { ...b0, member: km, on: T.signedIn(s, idx, km.id), joinedAt: s.members.find((m) => m.id === km.id)?.at ?? null } : b0;
    if (km) ownCard.add(km.id);
    const you = b.member?.id === me.id;
    if (membersOnly && !(b.member && b.on)) continue;
    // A test member (lib/testMembers.ts) is in nobody's directory but their own.
    if (b.member && idx.test.has(b.member.id) && !you) continue;
    if (!you && closedNames.size && closedNames.has(normName(b.name ?? ""))) continue;
    // Out of the directory (said no, Referral partners off before choosing, Hide my name on my seats) or a block either way:
    // left out entirely, no row, no count. Who held their seats still shows on a company, locked at 1 credit (lib/tableFields.ts seatNameWho).
    if (b.member && !you && b.on && (hiddenMember(s, b.member.id) || blocks(b.member.id, me.id) || blocks(me.id, b.member.id))) continue;
    const engs = b.seats.map((id) => g.engagements.get(id)!);
    const bought = !you && b.seats.some((id) => F.boughtSeat(s, me.id, g, id));
    // A name the viewer can see on one of their seats (bought, free, or their own) opens the record.
    const seesName = you || engs.some((e) => T.cellOf(s, me, e, "engagement", "operator", idx).s === "value");
    const prof = b.member ? s.profiles[b.member.id] : undefined;
    const optedIn = !!b.member && b.on && prof?.fractionals === true;
    // Fellow fractionals are free (PEERS_FREE): someone not on Merlin yet shows by full name to every member. A member on Merlin who hasn't chosen still shows short.
    const full = you || optedIn || seesName || (PEERS_FREE && !(b.on && !!b.member));
    // A member on Merlin who hasn't chosen: first name and last initial.
    const short = !full && b.on && !!b.member && prof?.fractionals === undefined;
    // A member on Merlin is named the way they chose (lib/memberName.ts: full only when they show in the directory,
    // else first name and last initial), whoever looks and whatever seat of theirs the viewer sees. Their own card, in full.
    const asMember = !!b.member && b.on;
    const name = !(full || short) ? null : asMember ? T.memberNameFor(seed, s, b.member!, me.id) : you ? b.name : full ? b.name : shortName(b.name);
    const stated = b.member && (optedIn || you || short) ? clientsFromIcp(prof?.icp) : null;
    const clients = stated ?? (b.cos.some((c) => c.industry || c.employees || c.revenue || c.country) ? b.fromSeats : null);
    // The title: a member's own (they said it), else their newest seat's role once the viewer sees it.
    const ownTitle = b.member && (full || short) ? profileTitle(prof) : "";
    // The newest seat whose role the viewer sees (a seat at a locked company keeps its role locked until the company opens).
    const roleCell = full ? b.seats.map((id) => T.cellOf(s, me, g.engagements.get(id), "engagement", "role", idx)).find((c) => c.s === "value") ?? null : null;
    const title = ownTitle || (roleCell?.s === "value" ? roleCell.v : "");
    const rec: FractionalRecFull = {
      id: b.rid,
      ...(name ? { name, first: name.split(/\s+/)[0], initials: initialsOf(name) } : {}),
      onMerlin: b.on,
      ...(b.on && b.joinedAt ? { since: b.joinedAt } : {}),
      ...(you ? { you: true } : {}),
      ...(you && hiddenMember(s, me.id) ? { hidden: true } : {}),
      ...(!name ? { locked: true } : {}),
      ...(bought ? { unlocked: true } : {}),
      ...(title ? { title } : {}),
      fn: b.fn,
      level: b.level,
      fns: b.fns,
      // Real counts, one person: their seats on file, and the ones known to be going now (nowKnown).
      seats: engs.map((e) => ({ id: T.pubId(e.id), co: T.pubId(e.companyId), now: b.nowKnown.has(e.id) })),
      now: b.nowKnown.size,
      past: b.seats.length - b.nowKnown.size,
      clients: clients ? { ...clients, line: clientsLine(clients) } : null,
      fits: fitsIcp(icp, stated, b.cos),
    };
    // "Serves 2 companies in your Crystal Ball": counted from the seats the record already lists; named only where the viewer sees the company's name.
    if (!you && ball.size) {
      const cos = new Map<string, boolean>();
      for (const e of engs) if (ball.has(e.companyId)) cos.set(e.companyId, (cos.get(e.companyId) ?? false) || b.current.has(e.id));
      if (cos.size)
        rec.ball = {
          n: cos.size,
          now: [...cos.values()].some(Boolean),
          names: [...cos.keys()]
            .filter((id) => known.has(id))
            .map((id) => g.companies.get(id)?.name ?? "")
            .filter(Boolean),
        };
    }
    if (b.member && b.on && !you) {
      rec.memberId = T.pubId(b.member.id);
      const conv = lastWith.get(b.member.id);
      if (conv) rec.conversationId = conv.id;
      rec.leads = prof?.leadsOff ? "off" : "open";
    }
    // Their picture: the Nomad they picked or their id picks for any member named here; a headshot or logo only while
    // they are in the directory (never past Hide my name, an opt-out or a block: those rows are left out above).
    if (b.member && b.on && name) rec.pic = picFor(prof?.picture, b.member.id, you || optedIn, T.pubId);
    // Their card: one line about them and where they are based, while they are in the directory (and on the viewer's own).
    if (b.member && (you || optedIn)) {
      if (prof?.headline) rec.headline = prof.headline;
      if (prof?.city) rec.city = prof.city;
    }
    // Their keepsakes (lib/keepsakes, RN_KEEPSAKES): only what they earned, as the tick stored it, while they are in the
    // directory. Never on a short or locked record. Keepsakes always show: there is no switch to hide them.
    if (keep && b.member && !you && optedIn) {
      const shelf = publicShelf(s.keepsakes?.m[b.member.id], seal ? s.reputation?.[b.member.id] : undefined);
      if (shelf) rec.keepsakes = shelf;
    }
    // Companies in common, from the seats this record lists: both held a seat there, else the viewer's pipeline, else their Crystal Ball.
    if (!you) {
      const cos = [...new Set(engs.map((e) => e.companyId))];
      for (const [why, set] of [["seat", mySeatCos], ["pipeline", myPipe], ["ball", ball]] as const) {
        const hit = cos.filter((id) => set.has(id));
        if (!hit.length) continue;
        const names = hit.filter((id) => known.has(id)).map((id) => g.companies.get(id)?.name ?? "").filter(Boolean);
        rec.common = { names: names.slice(0, 4), locked: hit.length - names.length, why };
        break;
      }
    }
    // A member on Merlin the viewer is connected with (joined from an invite either way, a referral or a team-up): "Connected".
    if (b.member && b.on && !you && links.has(b.member.id)) rec.connected = true;
    // Connect (owner 2026-12-13, lib/connectCore.ts): anyone not on Merlin the viewer sees by name, on any seat (our records,
    // a member's, a company the viewer sees or not). Never someone who asked not to be invited again, took their name off a
    // seat, is in California, or works outside the US: no button and no "Not on Merlin" label there (connectOk).
    const key = `r:${rec.id}`;
    if (!b.on && full && !you && name && !noInvite.has(key) && F.connectOk(s, g, idx, me, engs)) {
      // The seat the link is for: one at a company the viewer sees by name, else their newest.
      const e = engs.find((x) => known.has(x.companyId)) ?? engs[engs.length - 1];
      const sent = connectSends(s.grow, me.id, key);
      // An Invite to connect the member marked sent before Connect counts as their first send.
      const seatAt = sent.n ? null : myInvites.get(e.id) ?? [...myInvites.entries()].find(([id]) => b.seats.includes(id))?.[1] ?? null;
      const at = sent.at ?? seatAt;
      const n = sent.n || (seatAt ? 1 : 0);
      const connected = !!sent.joined || joinedNames.has(normName(b.name ?? ""));
      rec.invite = { path: F.connectPath(s, idx, me, e, known.has(e.companyId)), seat: T.pubId(e.id), ...(at ? { at } : {}), ...(n ? { n } : {}), ...(connected ? { connected: true } : {}) };
    }
    // Peer search's team-up and referral invites (lib/peers.ts inviteSeat): the rules they had before Connect. A seat at a
    // company the viewer sees, US only, never a Californian by their own place; a California company alone doesn't rule it out.
    if (!b.on && full && !you && name && !noInvite.has(key)) {
      const e = engs.find((x) => known.has(x.companyId));
      if (e && F.connectOk(s, g, idx, me, engs, false)) rec.team = { path: F.connectPath(s, idx, me, e, true), seat: T.pubId(e.id) };
    }
    out.push(rec);
  }
  return out;
}

/** GET /api/table?fractionals=1 for a signed-in member (null signed out). */
export async function fractionalsView(token: string | null): Promise<FractionalsView | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const prof = s.profiles[me.id] ?? {};
  const fn = prof.function ?? functionOf(prof.title || me.title);
  const nowMs = Date.now();
  await warmCrystal(seed, s, me, nowMs).catch(() => undefined);
  const raw = await runSliced(recordSteps(seed, s, me, nowMs), "fractionals");
  // What one tap on each card's Connect does, by the send's own rules (lib/grow.ts connectReach): a card the send can't
  // resolve, or someone whose address is a member's own account, shows no Connect; no address opens the ask at once.
  const reach = await (await import("./grow")).connectReach(seed, s, me, raw, nowMs);
  const records = (await runSliced(wireSteps(seed, s, me, raw, nowMs), "fractionals")).map((r) => {
    const how = r.invite ? reach.get(r.id) : undefined;
    if (!r.invite || !how) return r;
    // A past send keeps its state on the card ("Invite sent", "Connected"), whatever the address is now.
    if (how === "none" && !r.invite.at && !r.invite.connected) {
      const { invite: _invite, ...rest } = r; // eslint-disable-line @typescript-eslint/no-unused-vars
      return rest;
    }
    return how === "none" ? r : { ...r, invite: { ...r.invite, reach: how } };
  });
  withCases(seed, s, me, records);
  return { records, fn: fn && fn !== "Other" ? fn : null, shown: prof.fractionals ?? (prof.partnersOff ? false : null) };
}

/**
 * Evidence Bank cases a member chose to show on their card (lib/evidenceWire.ts cardCases, lib/evidence cardFor's cardIn: ready,
 * "Show on my card" on, the client hidden unless named, while they have Close). On a member's
 * record when they are in the directory, and on the viewer's own record.
 */
function withCases(seed: Seed, s: State, me: Member, records: FractionalRec[]): void {
  const byPub = new Map([...seed.members, ...s.members].map((m) => [T.pubId(m.id), m.id] as const));
  for (const r of records) {
    const owner = r.you ? me.id : r.memberId ? byPub.get(r.memberId) : undefined;
    if (!owner || (!r.you && s.profiles[owner]?.fractionals !== true)) continue;
    const cases = cardCases(seed, s, owner);
    if (cases.length) r.cases = cases;
  }
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * Home's quiet line: members in the directory who joined in the last 7 days and serve companies
 * like the viewer's (their Ideal Fractional Profile). Nothing without a profile.
 */
export async function fractionalsHome(token: string | null, nowMs = Date.now()): Promise<FractionalsHome | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  await warmCrystal(seed, s, me, nowMs).catch(() => undefined);
  const icp = T.idealIcpOf(seed, s, me.id);
  if (!icp || !(icp.industries.length || icp.employees.length || icp.revenue.length || icp.countries.length)) return { n: 0, initials: [] };
  const fresh = (await runSliced(recordSteps(seed, s, me, Date.now(), true), "fractionals")).filter((r) => r.onMerlin && !r.you && r.fits && r.since && nowMs - Date.parse(r.since) < WEEK);
  return { n: fresh.length, initials: fresh.filter((r) => r.initials).slice(0, 3).map((r) => r.initials!) };
}

/**
 * The directory's records as `me` may see them, for Peers (lib/peers.ts), which builds its sections on the same locks.
 * These carry every seat's ids: Peers sums with them and sends none for a company locked to `me`.
 */
export const fractionalRecords = (seed: Seed, s: State, me: Member, nowMs = Date.now()) => runSync(recordSteps(seed, s, me, nowMs));
