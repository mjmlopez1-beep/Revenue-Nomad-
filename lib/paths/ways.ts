/**
 * Your way into a company, on the server: a company's routes (You, each person in between, the
 * person who decides), each link rated and the route estimated (lib/paths/rank.ts), and the plan
 * the member goes with (lib/paths/plan.ts), for
 *   - Your way into <company> (wayInOf): one recommended route, the others to compare, the plan;
 *   - Where you can get in (getInOf): every company that fits the member, placed by its best route
 *     and its odds of hiring;
 *   - Home's move and the pipeline's route line (planLinesOf);
 *   - the connector's ways_in (lib/mcp/ways.ts), with its own naming rule.
 *
 * Reads only what Smart ways in already reads (lib/paths/index.ts): the member's own Google network
 * (counts and dates, never a message, a subject or a meeting's title), their own LinkedIn file, their
 * messages on Merlin (when and how many, never what was said), and Merlin's shared seats, leaders and
 * members. Names follow today's rules: the person the member knows as their own list has them; the
 * person on the other side, a leader or who decides only where the member can see that name (a seat
 * holder they unlocked or one in the Fractionals directory, a person they paid for, at a company they
 * can see), and a seat holder's name from public profiles only at a United States company outside
 * California; a company only where the member can see it, else its facts and its id, with its routes
 * behind "Open this company to see your routes". What is kept is the plan (hop ids, never a name).
 */
import { noOf, Room } from "../room";
import { dayAt } from "../localDay";
import { createHash, randomBytes } from "node:crypto";
import { ActionError, carriedAcross, committedVersion, madeInMoney, tableInternals as T, zoneOf, type Member, type Seed, type State } from "../table";
import { crystalIdsExcept, crystalRowsAhead, crystalRowsOf, useRadarBlind, warmCrystal } from "../radar";
import { passesFresh, passToken } from "../radar/signals";
import { runSliced, stepAt } from "../radar/steps";
import { timed } from "../slow";
import { each, pick, runSync, sortSteps, STEP_EVERY, type Steps } from "../stepping";
import type { RadarSentRow } from "../radar/types";
import { sentRestsOn, type Uncleared } from "../scan/clearedOnFile";
import { companyFacts, useFactsBlind } from "../radar/signals";
import { icpIsEmpty, inIcp } from "../radar/match";
import { oddsForSteps, ownSeatTest } from "../google/odds";
import type { HireOdds } from "../google/types";
import { alertMatches, type SavedSearch } from "../mcp/alerts";
import * as P from "../pipeline";
import { followUpStory, storyNote, storyText } from "../outreachStory";
import { storyCompanyFor, storyProofOf } from "../table";
import { peerPicks } from "../peers";
import { canIntroduce, asksFirst, catchUpRoute, headlineRoute, helloRoute, metFirst, peerAct, peerNode, thereNow, youKnowFirst } from "./ties";
import { seatTitle } from "../seatTitle";
import { peerWords } from "./words";
import { personKey } from "./match";
import { noteSentTo } from "./wrote";
import { leadersOfContact, pathRaw, peerSeat, personsOfContact, tieToPeer, type Contact, type WLeader, type WSeat, type World } from "./find";
import { saidKnown } from "./tieLabel";
import { NearMemo } from "../nearMemo";
import { seatNameFor } from "../seatName";
import { dropPinned, factsOf, foundFor, foundReady, pathsOn, shownName, useFoundBlind, who, type Found } from "./index";
import { worldOf } from "./world";
import { layersSteps, useLayersBlind, warmLayersOf, type WarmLayers } from "./layers";
import {
  EST, HOW_ESTIMATED, NO_TOUCH, askStrength, WAY_BANDS, betweenWords, compareLevels, compareRoutes, levelOfEvidence, routeLevel, estRaw, evidenceWords, fitLevel, freshOf, initialsOf, isHigh, linkStrength, bandOf, relBandOf, mapPoint, monthDay, oddsFallback, oddsIdx, placeAxis, roundEst, splitLine, spreadBox, strongestOf, wayBandOf, wayCoarse, companyScore, routeTypeOf,
  type Evidence, type OddsBand, type PathBand, type Split, type Zone,
} from "./rank";
import { networkOn } from "../google/types";
import { useGoogleBlind } from "../google";
import * as Plan from "./plan";
import { lockedMatchesHidden, routeTextOf } from "./types";
import { pickDecider } from "../decidesTitle";
import { namesOtherCompany } from "../titleCompany";
import type { WarmCount } from "../countRules";
import { ICP_KEYS, ICP_WORDS, fitOrder, practiceFit, type FitFacts, type PracticeFit } from "../idealClient";
import type { Icp } from "../tableTypes";
import {
  GETIN_MAX, LOCKED_AT_MAX, ROUTES_MAX, WAY_SOURCE_WORDS,
  type GetInRow, type GetInView, type WarmLine, type WarmRow, type WarmView, type WaySource, type PathView, type PlanLine, type PlanView, type RouteAct, type RouteLink, type RouteNode, type RouteNote, type RouteStepView, type RouteView, type WayInView,
} from "./types";

type G = ReturnType<typeof T.graph>;
type WithRoutes = State & { routes?: Plan.RoutesState; routeStats?: Plan.RouteStats };
const yearOfIdx = (idx: number | null | undefined) => (idx === null || idx === undefined ? null : Math.floor(idx / 12));
const HIRE_RELS = new Set(["Hiring for the seat", "Reported to"]);
const DAY = 86_400_000;

/** Everything one member's answers read, built once a call. */
interface Cx {
  seed: Seed;
  s: State;
  m: Member;
  f: Found;
  w: World;
  g: G;
  idx: ReturnType<typeof T.memberIndex>;
  tracks: ReturnType<typeof T.tracksOf>;
  nowMs: number;
  fn: string | null;
  mySeats: WSeat[];
  /** Seat id -> who hired for it or managed it (leaders on file). */
  seatLeaders: Map<string, WLeader[]>;
  /** Internal company id -> the member's seat there (the latest), for "your client". */
  myCompanies: Map<string, WSeat>;
  /** Member id -> a conversation the member has with them (the member's own). */
  convWith: Map<string, string>;
  /** Members in the Fractionals directory (member id). */
  directory: Set<string>;
  /** Company id -> its seats (internal ids). */
  engsAt: Map<string, string[]>;
  /** Open roles the app asking is not given (lib/scan/clearedOnFile.ts): nothing here counts one. Only on a Cx made for that answer, never on a kept one. */
  cut?: Uncleared;
}

/**
 * One member's Cx per served state and UTC day: a list of ways in opens thirty companies at once, and each built it again
 * (every seat, leader and conversation on file) before this. A draft's is built every time.
 */
const cxMemo = new NearMemo<State, Cx>(60);
/**
 * Each member's last Cx with its commit, carried to a newer state when no commit between touched a part Warm paths read
 * (WARM_BLIND: Warm paths are worked out from a Cx, so it reads none of them either). Its `s` stays the state it was
 * built on, which equals the newer one in every part it reads; the one part a way in reads that Warm paths don't (the
 * member's follows) is read from the state asked for (wayInOf).
 */
const cxCarry = new Map<string, { ver: number; cx: Cx }>();
function cxOf(seed: Seed, s: State, m: Member, nowMs: number): Cx {
  const ver = committedVersion(s);
  if (ver === null) return cxBuild(seed, s, m, nowMs);
  const k = `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}`;
  const hit = cxMemo.get(s, k);
  if (hit && hit.seed === seed && hit.m.id === m.id) return hit;
  const was = cxCarry.get(k);
  const cx = was && was.cx.seed === seed && was.cx.m.id === m.id && carriedAcross(was.ver, s, WARM_BLIND, { came: true }) ? was.cx : cxBuild(seed, s, m, nowMs);
  if (was && cx === was.cx) {
    // Not written into this state's own memo: a Cx holds the state it was built on (lib/nearMemo.ts). Asked for last, dropped last.
    cxCarry.delete(k);
    cxCarry.set(k, was);
    return cx;
  }
  cxMemo.set(s, k, cx);
  cxCarry.delete(k);
  cxCarry.set(k, { ver, cx });
  // A carried Cx holds the state it was built on, and with it every answer kept for that state: only the last few
  // members' are carried (a cap of 300 ran the perf suite's server out of its 1 GB heap, 2026-12-14).
  dropPinned(cxCarry, (x) => x.cx.s);
  return cx;
}
// These reverse lookups depend only on the shared company graph and World.
// Visibility, relationship evidence and conversations remain member-specific.
type SharedLookups = Pick<Cx, "seatLeaders" | "directory" | "engsAt">;
const lookupMemo = new WeakMap<World, { graph: G; lookups: SharedLookups }>();
function lookupsFor(w: World, g: G): SharedLookups {
  const found = lookupMemo.get(w);
  if (found?.graph === g) return found.lookups;
  const seatLeaders = new Map<string, WLeader[]>();
  for (const list of w.leadersAt.values())
    for (const l of list)
      if (l.seat && l.rel && HIRE_RELS.has(l.rel)) {
        const a = seatLeaders.get(l.seat) ?? [];
        a.push(l);
        seatLeaders.set(l.seat, a);
      }
  const directory = new Set<string>();
  for (const p of w.persons.values()) if (p.member && p.shown) directory.add(p.member);
  const engsAt = new Map<string, string[]>();
  for (const e of g.engagements.values()) {
    const l = engsAt.get(e.companyId);
    if (l) l.push(e.id);
    else engsAt.set(e.companyId, [e.id]);
  }
  const lookups = { seatLeaders, directory, engsAt };
  lookupMemo.set(w, { graph: g, lookups });
  return lookups;
}

function cxBuild(seed: Seed, s: State, m: Member, nowMs: number): Cx {
  const f = foundFor(seed, s, m, nowMs);
  const w = worldOf(seed, s, nowMs);
  const g = T.graph(seed, s);
  const idx = T.memberIndex(seed, s);
  const mySeats = f.me.person ? (w.persons.get(f.me.person)?.seats ?? []).map((id) => w.seats.get(id)!).filter(Boolean) : [];
  const myCompanies = new Map<string, WSeat>();
  for (const x of mySeats) {
    const was = myCompanies.get(x.companyId);
    if (!was || (x.to ?? 0) > (was.to ?? 0) || x.ranks) myCompanies.set(x.companyId, x);
  }
  const { seatLeaders, directory, engsAt } = lookupsFor(w, g);
  const convWith = new Map<string, string>();
  for (const cv of s.conversations ?? []) {
    if (cv.a !== m.id && cv.b !== m.id) continue;
    if (cv.blockedBy) continue;
    const other = cv.a === m.id ? cv.b : cv.a;
    if (!convWith.has(other)) convWith.set(other, cv.id);
  }
  return { seed, s, m, f, w, g, idx, tracks: T.tracksOf(seed, s), nowMs, fn: f.me.words.fn, mySeats, seatLeaders, myCompanies, convWith, directory, engsAt };
}

/* ---------- names, as the member may see them ---------- */

const firstOf = (name: string) => {
  const w = name.trim().split(/\s+/)[0] || name;
  return w.replace(/^['‘’"“”`]+|['‘’"“”`]+$/gu, "") || w;
};
const lc = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
/** A step's title after "Next: ": a verb or "their ..." goes lower case ("Next: ask Casey for an intro"), a name keeps its capital ("Next: Casey introduces you to Rita"). */
const lcStep = (x: string) => (/^(Ask|Send|Meet|Write|Their|Whoever|You)\b/.test(x) ? lc(x) : x);
const companyLabel = (cx: Cx, id: string) => (cx.f.me.visible(id) ? (cx.g.companies.get(id)?.name ?? null) : null);

/** A seat holder's name and role, only when the member can see them (and a public-profile name only where it may show). */
function holderOf(cx: Cx, seatId: string | undefined | null): { name: string | null; role: string | null } {
  const e = seatId ? cx.g.engagements.get(seatId) : undefined;
  if (!e || !cx.f.me.visible(e.companyId)) return { name: null, role: null };
  const vis = (k: string) => T.cellOf(cx.s, cx.m, e, "engagement", k, cx.idx).s === "value";
  // The one rule for who a seat may name (lib/seatName.ts). A holder who hides their name still has a role.
  const name = seatNameFor(cx.g, cx.s, cx.m, e.id, cx.idx);
  if (!name && !T.holderNameHidden(cx.s, e, cx.m.id, cx.idx)) return { name: null, role: null };
  return { name: name ? shownName(name) || null : null, role: vis("role") ? (T.live(e, cx.s, "role") ?? null) : null };
}

/** A person on file (a leader, who hired for a seat): their name and title only when the member can see them. */
function personOf(cx: Cx, id: string | undefined | null): { name: string | null; title: string | null } {
  const p = id ? cx.g.contacts.get(id) : undefined;
  if (!p || !cx.f.me.visible(p.companyId)) return { name: null, title: null };
  const vis = (k: string) => T.cellOf(cx.s, cx.m, p, "contact", k, cx.idx).s === "value";
  return { name: vis("name") ? shownName(T.live(p, cx.s, "name") ?? "") || null : null, title: vis("title") ? (T.live(p, cx.s, "title") ?? null) : null };
}

const fnSeat = (fn: string | null | undefined) => (fn && fn !== "Other" ? `fractional ${fn}` : "fractional");

/* ---------- who decides ---------- */

interface Decider {
  id: string;
  name: string | null;
  title: string | null;
  /** Fractional seats they hired for or managed, on file. */
  hired: number;
}

function deciderOfSeat(cx: Cx, seatId: string | null | undefined): Decider | null {
  if (!seatId) return null;
  const l = (cx.seatLeaders.get(seatId) ?? [])[0];
  if (!l) return null;
  const p = personOf(cx, l.id);
  return { id: l.id, ...p, hired: hiredBy(cx, l.id) };
}
/**
 * Fractional seats a leader hired for or managed: the seats with them on file, or with the same person (their name key) at
 * the same company. Indexed once per answer (hiredIndex): this was a pass over every leader and every seat for each leader
 * asked about, once per company that fits, the slowest part of Warm paths on the real seed.
 */
type HiredIndex = { leader: Map<string, WLeader>; byId: Map<string, Set<string>>; byName: Map<string, Set<string>> };
const hiredIdx = new WeakMap<World, HiredIndex>();
function hiredIndex(cx: Cx): HiredIndex {
  let x = hiredIdx.get(cx.w);
  if (x) return x;
  const leader = new Map<string, WLeader>();
  for (const list of cx.w.leadersAt.values()) for (const l of list) if (!leader.has(l.id)) leader.set(l.id, l);
  const byId = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, seat: string) => {
    const s = m.get(k);
    if (s) s.add(seat);
    else m.set(k, new Set([seat]));
  };
  for (const [seat, list] of cx.seatLeaders)
    for (const l of list) {
      add(byId, l.id, seat);
      if (l.nameKey) add(byName, `${l.companyId}\u0000${l.nameKey}`, seat);
    }
  hiredIdx.set(cx.w, (x = { leader, byId, byName }));
  return x;
}
const hiredBy = (cx: Cx, leaderId: string) => {
  const ix = hiredIndex(cx);
  const me = ix.leader.get(leaderId);
  const a = ix.byId.get(leaderId);
  const b = me?.nameKey ? ix.byName.get(`${me.companyId}\u0000${me.nameKey}`) : undefined;
  if (!b) return a?.size ?? 0;
  if (!a) return b.size;
  let n = b.size;
  for (const seat of a) if (!b.has(seat)) n++;
  return n;
};
/**
 * The company's decider for the member's function (lib/decidesTitle.ts pickDecider): the head of their function first (a
 * Marketing fractional writes to the CMO, never the CTO), the CEO first only at a small company; then who hired the most
 * fractionals there, else a decision maker on file.
 */
function pickLeader(cx: Cx, companyId: string) {
  const leaders = cx.w.leadersAt.get(companyId) ?? [];
  const co = cx.g.companies.get(companyId);
  const titleOf = (id: string) => {
    const p = cx.g.contacts.get(id);
    return p ? (T.live(p, cx.s, "title") ?? null) : null;
  };
  const ranked = leaders
    // "CEO, Other Co" leads the other company, whatever record they are on (lib/titleCompany.ts).
    .filter((x) => !namesOtherCompany(titleOf(x.id), co?.name))
    .filter((x) => x.rel === "Decision maker" || (x.rel && HIRE_RELS.has(x.rel)))
    .map((l) => ({ l, n: hiredBy(cx, l.id) }))
    .sort((a, b) => b.n - a.n || Number(b.l.rel === "Decision maker") - Number(a.l.rel === "Decision maker") || a.l.id.localeCompare(b.l.id));
  // Someone on file under a seat in the member's own function (who it reported to, who hired for it) decides for it, whatever their title.
  const ownSeat = (l: WLeader) => !!l.seat && !!l.rel && HIRE_RELS.has(l.rel) && cx.w.seats.get(l.seat)?.fn === cx.fn;
  const top = pickDecider(ranked, (x) => titleOf(x.l.id), cx.fn, co ? (T.live(co, cx.s, "employees") ?? null) : null, (x) => ownSeat(x.l));
  return top;
}

function deciderAt(cx: Cx, companyId: string): Decider | null {
  const top = pickLeader(cx, companyId);
  if (!top) return null;
  return { id: top.l.id, ...personOf(cx, top.l.id), hired: top.n };
}

/** The last node: who decides, named as the member may see them, or the company. */
function targetNode(cx: Cx, companyId: string, d: Decider | null): { node: RouteNode; first: string; phrase: string } {
  if (d) {
    if (d.name) return { node: { role: "target", label: d.name, sub: `${d.title ? `${d.title} · ` : ""}decides`, initials: initialsOf(d.name) }, first: firstOf(d.name), phrase: firstOf(d.name) };
    const what = d.title ? `Their ${d.title}` : "Their decision maker";
    // Their name isn't open to the member: the ask is to whoever decides, never "Write to Their" (owner audit, 2026-12-02).
    return { node: { role: "target", label: what, sub: "Decides · their name opens on the record", initials: "?", locked: true }, first: "whoever decides", phrase: "whoever decides" };
  }
  const name = companyLabel(cx, companyId);
  return { node: { role: "target", label: name ?? "This company", sub: "Whoever decides there", initials: name ? initialsOf(name) : "?", company: true, ...(name ? {} : { locked: true }) }, first: "whoever decides", phrase: `whoever decides at ${name ?? "the company"}` };
}

/* ---------- the evidence of each link ---------- */

/** A member who has signed in: the only one said to be "on Merlin". */
const onMerlin = (cx: Cx, member: string | null | undefined): boolean => !!member && T.signedIn(cx.s, cx.idx, member);

/** You to the person you know: what you share. */
function youEvidence(cx: Cx, c: Contact | null, directory: string | null, bridge: string | null | undefined): { ev: Evidence[]; at: string | null } {
  const ev: Evidence[] = [];
  let at: string | null = null;
  const together = (pc: string | null) => {
    if (!pc) return;
    for (const id of cx.w.persons.get(pc)?.seats ?? []) {
      const a = cx.w.seats.get(id);
      if (!a) continue;
      for (const b of cx.mySeats) {
        if (a.companyId !== b.companyId || a.from === null || b.from === null || a.to === null || b.to === null) continue;
        if (a.from <= b.to && b.from <= a.to) {
          ev.push({ kind: "together", active: a.sure && b.sure, endYear: a.sure && b.sure ? null : yearOfIdx(Math.min(a.to, b.to)) });
          at ??= companyLabel(cx, a.companyId);
        }
      }
    }
  };
  if (!c) {
    // A peer in the Fractionals directory: you share a client (going while both of you are still there).
    const theirs = directory ? (cx.w.persons.get(directory)?.seats ?? []).map((id) => cx.w.seats.get(id)).filter((x) => x && x.companyId === bridge) : [];
    const mine = cx.mySeats.filter((x) => x.companyId === bridge);
    together(directory);
    ev.push({ kind: "peer", shared: { active: theirs.some((x) => x!.active) && mine.some((x) => x.active), year: null, ...(theirs.some(peerSeat) && mine.some(peerSeat) ? { ranks: true as const } : {}) } });
    return { ev, at };
  }
  if ((c.meetings ?? 0) > 0 || (c.emails ?? 0) > 0) ev.push({ kind: "met", meetings: c.meetings ?? 0, emails: c.emails ?? 0, both: c.both, last: c.lastMet ?? null });
  else if (saidKnown(c)) ev.push({ kind: "met", meetings: 0, emails: 0, last: null, said: true });
  // Saved in their Google contacts or their own contacts file, never met.
  else if (c.src.includes("google") || c.src.includes("csv")) ev.push({ kind: "contact" });
  if (c.msgCount) ev.push({ kind: "messages", count: c.msgCount, last: c.msgLast ?? null, both: !!c.msgBoth });
  // On Merlin only once they have signed in: an address that matches a member who never came is a contact and no more.
  const own = ev[0]?.kind === "contact" ? ("contact" as const) : ev[0]?.kind === "met" && ev[0].said ? ("said" as const) : null;
  if (onMerlin(cx, c.member)) ev.push({ kind: "peer", ...(own ? { own } : {}) });
  // Warm paths' layer 2: a fractional the member is connected with on Merlin, both sides linked.
  if (c.member && cx.f.me.linked?.has(c.member)) ev.push({ kind: "linked" });
  // From the member's own LinkedIn export: messages each way (never the words), a vouch, or an invitation still pending.
  if (c.liMsg) ev.push({ kind: "limsg", count: c.liMsg.sent + c.liMsg.received, both: c.liMsg.sent > 0 && c.liMsg.received > 0, last: c.liMsg.last });
  if (c.vouch) ev.push({ kind: "vouch", rec: /[rR]/.test(c.vouch), theirs: /[re]/.test(c.vouch) });
  if (c.invited) ev.push({ kind: "invited", out: c.invited.out });
  else if (c.src.includes("linkedin")) ev.push({ kind: "linkedin", since: c.connected, ...(c.maybe ? { maybe: true } : {}) });
  for (const pc of personsOfContact(cx.w, c)) together(pc);
  if (c.companyId && cx.myCompanies.has(c.companyId)) {
    const x = cx.myCompanies.get(c.companyId)!;
    ev.push({ kind: "client", active: x.active, endYear: x.active ? null : yearOfIdx(x.to), ...keeps(x) });
    at ??= companyLabel(cx, c.companyId);
  }
  // Warmth from the member's own Claude with no counts: what it says, never above Good.
  if (!ev.length && c.warmth) ev.push({ kind: "met", meetings: c.warmth === "Hot" || c.warmth === "Warm" ? 1 : 0, emails: 0, last: c.warmth === "Hot" || c.warmth === "Warm" ? new Date(cx.nowMs).toISOString().slice(0, 10) : null });
  return { ev, at };
}

interface Link {
  ev: Evidence[];
  at: string | null;
}
const linkOf = (cx: Cx, l: Link): RouteLink => {
  const strength = linkStrength(l.ev, cx.nowMs);
  const top = strongestOf(l.ev, cx.nowMs);
  return { band: bandOf(strength), rel: relBandOf(l.ev, cx.nowMs), ...(!top || top.kind === "none" || NO_TOUCH.has(top.kind) ? { none: true } : {}), level: levelOfEvidence(top), strength: Math.round(strength * 100) / 100, words: top ? evidenceWords(top, cx.nowMs, l.at) : evidenceWords({ kind: "none" }, cx.nowMs) };
};
/** No dates on file: as strong as a seat going now, never said as one (lib/seatNow.ts). */
const keeps = (x: WSeat | undefined) => (x?.ranks && !x.active ? { ranks: true as const } : {});
const seatEv = (x: WSeat | undefined): Evidence => ({ kind: "seat", active: !!x?.active, endYear: x && !x.active ? yearOfIdx(x.to) : null, ...keeps(x) });
const reportedEv = (x: WSeat | undefined): Evidence => ({ kind: "reported", active: !!x?.active, endYear: x && !x.active ? yearOfIdx(x.to) : null, ...keeps(x) });

/** The kind of way in, as a card says it. */
function kindWords(cx: Cx, c: Contact | null, ev: Evidence[], kind: PathView["kind"]): string {
  if (!c) return "A peer on Merlin";
  const top = strongestOf(ev, cx.nowMs);
  if (top?.kind === "client") return "A former client";
  if (top?.kind === "together") return "Someone you worked with";
  if (c.member && ev.some((e) => e.kind === "linked")) return kind === "seat" ? "Connected on Merlin, held the seat" : "Connected on Merlin";
  if (onMerlin(cx, c.member)) return kind === "seat" ? "A peer who held the seat" : "A peer on Merlin";
  if (top?.kind === "linkedin" || top?.kind === "limsg" || top?.kind === "vouch" || top?.kind === "invited") return "From your LinkedIn";
  return "Through someone you know";
}

/* ---------- the company's hiring signals ---------- */

interface Signals {
  openRole: string | null;
  /** The open role is in the member's own function (any open role while they have none): what "Hiring now" means everywhere (acceptance F17). */
  mine: boolean;
  recentHire: boolean;
  hiredN: number;
  /** 0 (not in any of the member's lists) to 3. */
  fit: number;
}
const RECENT_HIRE_MONTHS = 18;
function signalsAt(cx: Cx, id: string, fit: number): Signals {
  const own = ownSeatTest(cx.seed, cx.s, cx.m);
  const engs = (cx.engsAt.get(id) ?? []).map((x) => cx.g.engagements.get(x)!).filter((e) => e && !own(e));
  const open = engs.filter((e) => !cx.cut?.ids.has(e.id) && T.hiringRole(cx.g, e, cx.s, cx.tracks));
  const openMine = open.find((e) => cx.fn && T.fnOf(e, cx.s) === cx.fn) ?? open[0] ?? null;
  const held = engs.filter((e) => !T.isOpenRole(e, cx.s, cx.tracks) && !!T.live(e, cx.s, "operator"));
  const nowIdx = cx.w.nowIdx;
  const recentHire = held.some((e) => {
    const st = /^(\d{4})-(\d{2})/.exec(T.live(e, cx.s, "start") ?? "");
    return !!st && nowIdx - (Number(st[1]) * 12 + Number(st[2]) - 1) <= RECENT_HIRE_MONTHS;
  });
  const fnOpen = openMine ? T.fnOf(openMine, cx.s) : null;
  return { openRole: openMine ? `Open ${fnOpen && fnOpen !== "Other" ? `${fnOpen} ` : "fractional "}role` : null, mine: !!openMine && (!cx.fn || fnOpen === cx.fn), recentHire, hiredN: held.length, fit };
}

/* ---------- a route ---------- */

/** A route with what the server keeps of it: its shape for the plan, where it came from, and what orders it. */
export interface Built {
  view: RouteView;
  shape: Plan.RouteShape;
  raw: number;
  tie: number;
  /** Per node after You: where the name came from (the connector names only Merlin's own). */
  srcs: ("google" | "linkedin" | "csv" | "merlin")[][];
  /** The first person is a member (or in the directory). */
  firstMember: boolean;
  /** Where its first link comes from. */
  src: WaySource;
  /** Act for the ask and the person's email, from the member's own list. */
  act: RouteAct;
  email: string | null;
  note: { subject: string; body: string } | null;
  /** Who the first person is, for the member's own pages (warm2.ts): their contact key, and the member they are (internal ids). */
  contact: string | null;
  member: string | null;
  /** How that person stands with the company, after their first name: "works there". Empty for a note straight to who decides. */
  there: string;
}

const hash = (x: string) => createHash("sha256").update(x).digest("hex").slice(0, 16);

interface Draft {
  kind: string;
  nodes: RouteNode[];
  links: RouteLink[];
  /** What each link rests on (its strongest evidence) and the company it was at, for the why line. */
  tops: { e: Evidence | null; at: string | null }[];
  decides: boolean;
  /** First names (or phrases) for the words: each person in between, then the last person. */
  firsts: string[];
  targetFirst: string;
  /** Hop keys (internal), for the ids. */
  keys: string[];
  srcs: ("google" | "linkedin" | "csv" | "merlin")[][];
  act: RouteAct;
  email: string | null;
  note: { subject: string; body: string } | null;
  tie: number;
  /** What the decider hired before, for the why line. */
  hired: number;
  /** Where the first link comes from. */
  src: WaySource;
  /** The member the first person is, if one (internal id). */
  member?: string | null;
  /** The first person's contact key, when the member knows them, and how they stand with the company. */
  contact?: string | null;
  there?: string;
  /** The person records of this company the member's own contact is: a cold note to one of them is the same person again. */
  leaders?: string[];
  /** The seats their person holds or held, for a note already sent to them. */
  seats?: string[];
  /** Someone who decides is on file there, with nothing that says the last person in between knows them: the route ends at the company. */
  unlinked?: boolean;
  /** Their seat has no dates and someone who decides is on file: the route ends at the company and claims nobody, and keeps the place it would have if the seat were going (lib/seatNow.ts ranksNow). */
  keepsPlace?: boolean;
}

/**
 * A fellow fractional in the member's own function who holds a seat at this company now: that
 * company is their client. Merlin never routes the member through them to it (owner, acceptance
 * F4: never ask a peer to introduce you to their own client, for their own seat). A seat with no dates counts: they may still be there.
 */
function rivalAt(cx: Cx, person: string | null | undefined, companyId: string): boolean {
  if (!person || !cx.fn) return false;
  const p = cx.w.persons.get(person);
  return !!p && p.seats.some((id) => {
    const x = cx.w.seats.get(id);
    return peerSeat(x) && x!.companyId === companyId && x!.fn === cx.fn;
  });
}
/** Who decides for a seat, else at the company: a seat with nobody on file under it still has the company's decider. */
const deciderFor = (cx: Cx, seatId: string | null | undefined, companyId: string): { d: Decider | null; ofSeat: boolean } => {
  const d = deciderOfSeat(cx, seatId);
  return d ? { d, ofSeat: true } : { d: deciderAt(cx, companyId), ofSeat: false };
};

/**
 * Who a route may end at, past someone who is or was at the company (owner, Dec 23, 2026). Sharing an employer is not knowing
 * each other: `knows` only when the seat reported to them (or they hired for it), or the company has 200 people or fewer on
 * file. A fractional in their seat now still leads to who decides in the picture, with no claim that they know them. Anyone
 * else's route ends at the company, and someone the member knows themself has a route of their own.
 */
function lastHop(cx: Cx, companyId: string, seatId: string | null | undefined, holdsNow: boolean): { d: Decider | null; ofSeat: boolean; knows: boolean; unlinked: boolean; keepsPlace?: true } {
  const { d, ofSeat } = deciderFor(cx, seatId, companyId);
  if (!d) return { d: null, ofSeat: false, knows: false, unlinked: false };
  // Someone who left may never have met who decides there now: only a relationship on file links them.
  const knows = ofSeat || (holdsNow && !!cx.w.companies.get(companyId)?.small);
  if (cx.f.known.leaders.has(d.id)) return { d: null, ofSeat: false, knows: false, unlinked: true };
  if (!knows && !holdsNow) return { d: null, ofSeat: false, knows: false, unlinked: true, ...(peerSeat(seatId ? cx.w.seats.get(seatId) : null) ? { keepsPlace: true as const } : {}) };
  return { d, ofSeat, knows, unlinked: false };
}

/** Who the first person knows there, on evidence, by the name this member sees: the next person on the route, never the one after. */
function knowsWho(nodes: RouteNode[], links: RouteLink[]): string {
  const b = nodes[2];
  return links[1]?.knows && b && !b.company && !b.locked ? `knows ${firstOf(b.label)} there` : "knows someone there";
}
/** One way in the finder found, as a route. */
function draftOf(cx: Cx, p: PathView, companyId: string): Draft | null {
  const raw = pathRaw(p);
  if (!raw) return null;
  const parts = raw.parts;
  const c = raw.contact;
  // A peer in the member's own function at work there: someone the member knows is their own path, to catch up with and
  // offer help, and it ends with them (owner, Dec 23, 2026). Never on to the client they serve, and never anyone else's way in.
  const rival = (c ? personsOfContact(cx.w, c) : [raw.directory?.key ?? null]).some((k) => rivalAt(cx, k, companyId));
  if (rival && !(c && parts.kind === "seat")) return null;
  const you: RouteNode = { role: "you", label: "You", sub: cx.f.me.words.as ? cx.f.me.words.as.charAt(0).toUpperCase() + cx.f.me.words.as.slice(1) : null, initials: "You" };
  const viaSrc: ("google" | "linkedin" | "csv" | "merlin")[] = c ? [...(c.src.includes("google") ? (["google"] as const) : []), ...(c.src.includes("linkedin") ? (["linkedin"] as const) : []), ...(c.src.includes("csv") ? (["csv"] as const) : []), ...(c.member || c.src.includes("messages") ? (["merlin"] as const) : [])] : ["merlin"];
  const y = youEvidence(cx, c, raw.directory?.key ?? null, parts.bridgeId);
  const nodes: RouteNode[] = [you];
  const links: RouteLink[] = [];
  const tops: Draft["tops"] = [];
  const pushLink = (l: Link, knows = false) => {
    links.push({ ...linkOf(cx, l), ...(knows ? { knows: true as const } : {}) });
    tops.push({ e: strongestOf(l.ev, cx.nowMs), at: l.at });
  };
  const firsts: string[] = [];
  const keys: string[] = [c ? `c:${c.key}` : `d:${raw.directory?.key ?? p.via.name}`];
  const srcs: Draft["srcs"] = [];
  const via: RouteNode = { role: "person", label: p.via.name, sub: p.via.title, initials: initialsOf(p.via.name) };
  let decides = false;
  let targetFirst = "whoever decides";
  let hired = 0;
  let unlinked = false;
  let keepsPlace = false;
  const finish = (h: ReturnType<typeof lastHop>, last: Evidence | null) => {
    const d = h.d;
    unlinked = h.unlinked;
    keepsPlace = !!h.keepsPlace;
    const t = targetNode(cx, companyId, d);
    if (last) pushLink({ ev: [last], at: null }, h.knows);
    nodes.push(t.node);
    srcs.push(["merlin"]);
    keys.push(d ? `l:${d.id}` : `co:${companyId}`);
    decides = !!d;
    targetFirst = t.first;
    hired = d?.hired ?? 0;
  };
  const viaIsTarget = (sub: string) => {
    // The person the member knows decides there: a note straight to them.
    nodes.push({ ...via, role: "target", sub });
    srcs.push(viaSrc);
    pushLink(y);
    decides = true;
    targetFirst = firstOf(p.via.name);
  };
  const addVia = (sub: string | null, at?: RouteNode["at"]) => {
    nodes.push({ ...via, sub: sub ?? via.sub, ...(at ? { at } : {}) });
    srcs.push(viaSrc);
    pushLink(y);
    firsts.push(firstOf(p.via.name));
  };
  const recs = c ? leadersOfContact(cx.w, c).filter((l) => l.companyId === companyId) : [];
  switch (parts.kind) {
    case "leads":
      // On file as a decision maker there while the member's file has them elsewhere: no title from that other company.
      viaIsTarget(`${p.via.title ?? recs.map((l) => personOf(cx, l.id).title).find(Boolean) ?? (parts.elsewhere ? "Decision maker" : "A leader")} · decides`);
      break;
    case "hired": {
      const fnWords = fnSeat(parts.fn);
      viaIsTarget(`${p.via.title ? `${p.via.title} · ` : ""}${parts.rel === "Reported to" ? `managed their ${fnWords} lead` : `hired their ${fnWords} lead`}`);
      hired = 1;
      break;
    }
    case "works": {
      addVia(p.via.title ? `${p.via.title} there` : "Works there", "works");
      // They work there now, and so does who decides: at 200 people or fewer they have met. Anywhere larger the route ends at the company.
      const h = lastHop(cx, companyId, null, !!cx.w.companies.get(companyId)?.small);
      finish(h, h.d ? { kind: "colleague" } : { kind: "works" });
      break;
    }
    case "seat":
    case "client": {
      const x = parts.ownSeat ? cx.w.seats.get(parts.ownSeat) : undefined;
      addVia(parts.kind === "client" ? c && !onMerlin(cx, c.member) ? `${x?.active ? "Holds" : "Held"} their ${fnSeat(parts.fn)} seat` : `Peer on Merlin · ${x?.active ? "holds" : "held"} their ${fnSeat(parts.fn)} seat` : `${x?.active ? "Holds" : "Held"} their ${fnSeat(parts.fn)} seat`, x?.active ? "holds" : "held");
      if (x?.undated) nodes[nodes.length - 1].undated = true;
      if (peerSeat(x) && raw.contact && tieToPeer(raw.contact, cx.nowMs) !== "never") nodes[nodes.length - 1].met = true;
      // The seat by the one title the page's People list has for it (lib/seatTitle.ts).
      nodes[nodes.length - 1].seat = seatTitle(holderOf(cx, parts.ownSeat).role, parts.fn);
      // The seat's own decider, else who decides at the company (the same person Home and Warm Paths name).
      const hop = rival ? { d: null, ofSeat: false, knows: false, unlinked: true } : lastHop(cx, companyId, parts.ownSeat, !!x?.active);
      finish(hop, hop.d && hop.ofSeat ? reportedEv(x) : seatEv(x));
      break;
    }
    default: {
      // Through someone the member knows to someone who holds or held a seat there (or one of its leaders).
      addVia(null);
      if (parts.leader) {
        const l = personOf(cx, parts.leaderId);
        const d: Decider = { id: parts.leaderId ?? "leader", name: l.name, title: l.title, hired: parts.leaderId ? hiredBy(cx, parts.leaderId) : 0 };
        pushLink({ ev: [{ kind: "leaderElsewhere" }], at: parts.bridge ?? null }, true);
        const t = targetNode(cx, companyId, d);
        nodes.push(t.node);
        srcs.push(["merlin"]);
        keys.push(`l:${d.id}`);
        decides = true;
        targetFirst = t.first;
        hired = d.hired;
        break;
      }
      const x = parts.otherSeat ? cx.w.seats.get(parts.otherSeat) : undefined;
      // Never on to the company's current fractional in the member's own function: it is their client.
      if (peerSeat(x) && cx.fn && x!.fn === cx.fn) return null;
      const h = holderOf(cx, parts.otherSeat);
      const what = x?.active ? `Their ${fnSeat(parts.fn)} lead` : `Held their ${fnSeat(parts.fn)} seat${parts.tYear ? `, ${parts.tYear}` : ""}`;
      nodes.push({ role: "person", label: h.name ?? what, sub: h.name ? (h.role ? `${what} · ${h.role}` : what) : null, initials: h.name ? initialsOf(h.name) : "?", at: x?.active ? "holds" : "held", ...(x?.undated ? { undated: true as const } : {}), seat: seatTitle(h.role, parts.fn), ...(h.name ? {} : { locked: true }) });
      srcs.push(["merlin"]);
      keys.push(`p:${x?.person ?? parts.otherSeat}`);
      firsts.push(h.name ? firstOf(h.name) : lc(what));
      const mid: Evidence =
        parts.kind === "overlap"
          ? { kind: "together", active: parts.year === null && parts.togetherEnd == null, endYear: parts.togetherEnd ?? parts.year ?? null }
          : parts.kind === "colleague"
            ? { kind: "colleague" }
            : { kind: "sameplace", year: parts.year ?? null };
      pushLink({ ev: [mid], at: parts.bridge ?? null }, true);
      const hop = lastHop(cx, companyId, parts.otherSeat, !!x?.active);
      finish(hop, hop.d && hop.ofSeat ? reportedEv(x) : seatEv(x));
    }
  }
  const memberId = c?.member ?? raw.directory?.member ?? null;
  const conversation = memberId ? (c?.conv ?? cx.convWith.get(memberId) ?? null) : null;
  const f1 = firstOf(p.via.name);
  let act: RouteAct = { kind: "note", first: f1 };
  if (memberId && (conversation || cx.directory.has(memberId))) act = { kind: "message", member: T.pubId(memberId), first: f1, conversation };
  else if (parts.kind === "seat" && parts.ownSeat && !memberId) act = { kind: "invite", seat: T.pubId(parts.ownSeat), first: f1 };
  const src: WaySource = !c
    ? "fellow"
    : c.src.includes("google")
      ? "google"
      : c.msgCount
        ? "messages"
        : c.src.includes("linkedin")
          ? "linkedin"
          : c.src.includes("csv")
            ? "csv"
            : c.member
              ? "messages"
              : "seat";
  const ownSeat = parts.ownSeat ? cx.w.seats.get(parts.ownSeat) : undefined;
  const there = parts.kind === "leads" || parts.kind === "hired" ? "decides there" : parts.kind === "works" ? "works there" : parts.kind === "seat" || parts.kind === "client" ? (ownSeat?.active ? "works there" : "held a seat there") : knowsWho(nodes, links);
  return { kind: kindWords(cx, c, y.ev, p.kind), nodes, links, tops, decides, firsts, targetFirst, keys, srcs, act, email: p.via.email, note: p.note, tie: p.score / 100, hired, src, member: memberId, contact: c?.key ?? null, there, unlinked, ...(keepsPlace ? { keepsPlace } : {}), ...(parts.ownSeat ? { seats: [parts.ownSeat] } : {}), ...(recs.length ? { leaders: recs.map((l) => l.id) } : {}) };
}

/** Write to who decides yourself: a note out of the blue. Only when someone who decides is on file. */
const coldLink = (cx: Cx) => linkOf(cx, { ev: [{ kind: "none" }], at: null });
/** What is on file between the member and someone who decides they are not in touch with: an invitation nobody answered, or nothing. */
const inviteTo = (cx: Cx, d: Decider): Evidence => {
  const x = cx.f.invites.find((c) => leadersOfContact(cx.w, c).some((l) => l.id === d.id));
  if (x) return { kind: "invited", out: x.invited!.out };
  // Only where the member can read their name: a locked name is never hinted at.
  const k = d.name ? personKey(d.name) : null;
  return k && cx.f.heard.has(k) ? { kind: "none", maybe: true } : { kind: "none" };
};
function directDraft(cx: Cx, companyId: string): Draft | null {
  const d = deciderAt(cx, companyId);
  if (!d) return null;
  const t = targetNode(cx, companyId, d);
  const bare = inviteTo(cx, d);
  const you: RouteNode = { role: "you", label: "You", sub: null, initials: "You" };
  return {
    kind: "Write to them yourself",
    nodes: [you, t.node],
    links: [linkOf(cx, { ev: [bare], at: null })],
    tops: [{ e: bare, at: null }],
    decides: true,
    firsts: [],
    targetFirst: t.first,
    keys: [`l:${d.id}`],
    srcs: [["merlin"]],
    act: { kind: "note", first: t.first },
    email: null,
    note: null,
    tie: 0,
    hired: d.hired,
    src: "direct",
  };
}

/**
 * Through a fellow fractional who holds or held a seat there and is in the Fractionals directory
 * (free to every member), whom the member hasn't met: what Merlin sees before the member brings in
 * anyone they know. One route a person (their latest seat there), never the member themself, never
 * someone already on another route here, never a fractional who hides their name on their seats, never one on either
 * side of a block with the member. At
 * a company the member can't see, the person is unnamed (its routes open with the company).
 */
function fellowDrafts(cx: Cx, companyId: string, taken: Set<string>): Draft[] {
  const out: Draft[] = [];
  const bestOf = new Map<string, WSeat>();
  for (const x of cx.w.seatsAt.get(companyId) ?? []) {
    const p = cx.w.persons.get(x.person);
    if (!p?.member || !p.shown || cx.f.me.blocked?.has(p.member) || p.member === cx.m.id || x.person === cx.f.me.person || taken.has(p.member)) continue;
    // A fellow fractional in the member's function who holds a seat here now: their client, never a way in.
    if (rivalAt(cx, x.person, companyId)) continue;
    const was = bestOf.get(p.key);
    if (!was || (x.ranks && !was.ranks) || (x.ranks === was.ranks && x.active && !was.active) || (x.ranks === was.ranks && x.active === was.active && (x.to ?? 0) > (was.to ?? 0))) bestOf.set(p.key, x);
  }
  if (!bestOf.size) return out;
  const visible = cx.f.me.visible(companyId);
  const coName = companyLabel(cx, companyId);
  for (const [key, x] of bestOf) {
    const p = cx.w.persons.get(key)!;
    const e = cx.g.engagements.get(x.id);
    if (e && T.holderNameHidden(cx.s, e)) continue;
    const h = visible ? holderOf(cx, x.id) : { name: null, role: null };
    if (visible && !h.name) continue;
    const name = h.name;
    const fnW = fnSeat(x.fn);
    const you: RouteNode = { role: "you", label: "You", sub: null, initials: "You" };
    const via: RouteNode = { role: "person", label: name ?? "A fellow fractional", sub: `${x.active ? "Holds" : "Held"} their ${fnW} seat`, initials: name ? initialsOf(name) : "?", at: x.active ? "holds" : "held", ...(x.undated ? { undated: true as const } : {}), seat: seatTitle(h.role, x.fn), ...(name ? {} : { locked: true }) };
    const first = name ? firstOf(name) : "the fellow fractional";
    const { d, ofSeat, knows, unlinked, keepsPlace } = lastHop(cx, companyId, x.id, x.active);
    const t = targetNode(cx, companyId, d);
    const l1: Link = { ev: [{ kind: "peer" }], at: null };
    const l2: Link = { ev: [d && ofSeat ? reportedEv(x) : seatEv(x)], at: null };
    const links = [linkOf(cx, l1), { ...linkOf(cx, l2), ...(knows ? { knows: true as const } : {}) }];
    out.push({
      kind: "A fellow fractional on Merlin",
      nodes: [you, via, t.node],
      links,
      tops: [l1, l2].map((l) => ({ e: strongestOf(l.ev, cx.nowMs), at: l.at })),
      decides: !!d,
      firsts: [first],
      targetFirst: t.first,
      keys: [`d:${key}`, d ? `l:${d.id}` : `co:${companyId}`],
      srcs: [["merlin"], ["merlin"]],
      act: { kind: "message", member: T.pubId(p.member!), first, conversation: cx.convWith.get(p.member!) ?? null },
      email: null,
      // The one engine's note to a fractional about a seat of theirs (lib/outreachStory.ts peerNote).
      note: peerWords({ company: coName, now: x.active, undated: x.undated, fn: x.fn, tie: "never", onMerlin: true, first, me: cx.f.me.words, voice: cx.f.me.voice }),
      tie: 0,
      hired: d?.hired ?? 0,
      src: "fellow",
      member: p.member,
      there: x.active ? "works there" : "held a seat there",
      unlinked,
      ...(keepsPlace ? { keepsPlace } : {}),
    });
  }
  return out;
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** Business days until Merlin checks back on an ask that went out. */
const checkBack = (p: Plan.RoutePlan) => (p.week ? P.WARM_FOLLOW_UP_BUSINESS_DAYS : Plan.NUDGE_BUSINESS_DAYS);
const nudgeDay = (nowMs: number) => P.shortDay(Plan.businessDaysAfter(nowMs, Plan.NUDGE_BUSINESS_DAYS));

/** One link as a clause: what the two share, in plain words. `a` is "you" for the member's own link. */
function clause(a: string, b: string, e: Evidence | null, at: string | null, nowMs: number): string {
  const pair = a === "you" ? `you and ${b}` : `${a} and ${b}`;
  const where = at ? ` at ${at}` : "";
  if (!e) return `${pair} know each other`;
  switch (e.kind) {
    case "met":
      if (e.meetings) return `${pair} have met ${e.meetings === 1 ? "once" : `${e.meetings} times`}${e.last ? `, most recently ${monthDay(e.last, nowMs)}` : ""}`;
      if (e.emails) return `${pair} have traded ${e.emails} ${e.emails === 1 ? "email" : "emails"}`;
      return e.said ? `you said you know ${b}` : `${b} is in your contacts`;
    case "messages":
      return `${pair} talk on Merlin (${e.count} ${e.count === 1 ? "message" : "messages"}${e.last ? `, the last ${monthDay(e.last, nowMs)}` : ""})`;
    case "client":
      return e.active ? `${b} is your client${where}` : `${b} was your client${where}${e.endYear ? ` until ${e.endYear}` : ""}`;
    case "together":
      return e.active ? `${pair} work together${where}` : `${pair} worked together${where}${e.endYear ? ` until ${e.endYear}` : ""}`;
    case "peer":
      return e.own ? `${e.own === "said" ? `you said you know ${b}` : `${b} is in your contacts`}, and they are on Merlin` : `${b} is a peer on Merlin`;
    case "linked":
      return `${pair} are connected on Merlin`;
    case "linkedin":
      return `${pair} are connected on LinkedIn${e.maybe ? "" : ", never in touch"}`;
    case "limsg":
      return `${pair} have traded ${e.count} ${e.count === 1 ? "message" : "messages"} on LinkedIn${e.last ? `, the last ${monthDay(e.last, nowMs)}` : ""}`;
    case "vouch":
      return e.rec ? (e.theirs ? `${b} recommended you on LinkedIn` : `you recommended ${b} on LinkedIn`) : e.theirs ? `${b} endorsed you on LinkedIn` : `you endorsed ${b} on LinkedIn`;
    case "invited":
      return e.out ? `you invited ${b} on LinkedIn, with no answer yet` : `${b} invited you on LinkedIn, and it is waiting for you`;
    case "contact":
      return `${b} is in your contacts, but you haven't met`;
    case "colleague":
      return `${pair} work together${where}`;
    case "sameplace":
      return `${pair} were both${where || " at the same company"}${e.year ? ` in ${e.year}` : ""}`;
    case "leaderElsewhere":
      return `${a} worked${where || " in the same place"} with one of their leaders`;
    case "reported":
      return e.active ? `${a} reports to ${b}` : `${a} reported to ${b}${e.endYear ? ` until ${e.endYear}` : ""}`;
    case "seat":
      return e.active ? `${a} holds a fractional seat there` : `${a} held a fractional seat there${e.endYear ? ` until ${e.endYear}` : ""}`;
    case "works":
      return `${a} works there`;
    case "none":
      return `${b} doesn't know you yet`;
  }
}

/** The why line: what each link rests on, the hand-offs, who decides, why now. Two or three sentences. */
/** The first person is a peer there: the member catches up with them, and asks them for nothing (lib/paths/ties.ts). */
const catchesUp = (d: Draft) => catchUpRoute({ nodes: d.nodes, between: d.nodes.length - 2 });
/** The person in between knows the next one, on evidence: they can introduce the member. */
const introduces = (d: Draft, k: number) => !!d.links[k + 1]?.knows && !(k === 0 && hello(d));
/** Through someone the member is only connected with on LinkedIn, never in touch: greeted first. */
const hello = (d: Draft) => helloRoute({ links: d.links, between: d.nodes.length - 2, src: d.src });
/** A note to someone the member has never been in touch with, nobody in between. */
const coldNote = (d: Draft) => d.nodes.length === 2 && (d.src === "direct" || !!d.links[0]?.none);

function whyOf(d: Draft, sig: Signals, nowMs: number): string {
  const between = d.nodes.length - 2;
  if (catchesUp(d)) return `${cap(clause("you", d.firsts[0], d.tops[0]?.e ?? null, d.tops[0]?.at ?? null, nowMs))}. ${cap(d.firsts[0])} ${thereNow(d) ? "is their fractional now" : "held a fractional seat there"}, so ${metFirst(d) ? "catch up" : "say hello"} and offer your help.`;
  const t = d.targetFirst;
  if (hello(d)) return `${cap(clause("you", d.firsts[0], d.tops[0]?.e ?? null, null, nowMs))}. Say hello first, then ask who to talk to there.`;
  if (coldNote(d))
    return `Nobody in between, so it's quick. But ${d.tops[0]?.e && d.tops[0].e.kind !== "none" ? clause("you", t, d.tops[0].e, null, nowMs) : `${t} doesn't know you`}, so it leans on timing${sig.openRole ? `: the ${lc(sig.openRole).replace(/^open /, "")} is open now` : ""}.`;
  const names = [...d.firsts, t];
  const parts: string[] = [];
  for (let k = 0; k < d.links.length; k++) {
    // The last link of a route that doesn't reach who decides is said in the second sentence.
    if (!d.decides && k === d.links.length - 1 && k > 0) continue;
    parts.push(clause(k === 0 ? "you" : names[k - 1], names[k], d.tops[k]?.e ?? null, d.tops[k]?.at ?? null, nowMs));
  }
  const first = `${cap(parts[0])}.${parts.length > 1 ? ` ${cap(parts.slice(1).join(", and "))}.` : ""}`;
  const second = d.decides
    ? `${cap(t)} decides on fractional hires${d.hired >= 2 ? `, and has hired ${d.hired} before` : d.hired === 1 ? ", and has hired one before" : ""}.`
    : d.unlinked
      ? `${cap(d.firsts[d.firsts.length - 1] ?? "they")} can tell you who to talk to there.`
      : `Nobody who decides is on file yet, so ${d.firsts[d.firsts.length - 1] ?? "they"} would pass you on.`;
  return `${first}${between >= 2 ? ` It takes ${between === 2 ? "one more hand-off" : `${between - 1} more hand-offs`}.` : ""} ${second}`;
}

function stepsOfDraft(cx: Cx, d: Draft, companyName: string | null, sig: Signals, companyId: string): RouteStepView[] {
  const between = d.nodes.length - 2;
  const t = d.targetFirst;
  const T0 = cap(t);
  const co = companyName ?? "the company";
  const out: RouteStepView[] = [];
  const voice = cx.f.me.words;
  const sign = firstOf(cx.m.name);
  // A follow-up goes to the address the first note went to, when the member has it (Open in Gmail needs it: never an empty To).
  // The note and its follow-up come from the outreach engine (lib/outreachStory.ts): one true reason now and the member's
  // closest proof, or no note at all. A follow-up adds one new thing, or there is none.
  const proof = storyProofOf(cx.seed, cx.s, cx.m.id, cx.nowMs, cx.cut);
  // The same read as the company page (lib/read/theRead.ts): people as the member may see them, and their own proof.
  const story = storyCompanyFor(cx.seed, cx.s, companyId, cx.fn, !!companyName, cx.nowMs, { see: (id) => personOf(cx, id), proof, viewer: cx.m.id });
  const meS = { first: sign, name: cx.m.name, as: voice.as || (cx.fn ? `a fractional ${cx.fn} leader` : "a fractional leader"), fn: cx.fn, proof };
  const named = (x: string) => (x.startsWith("their") || x.startsWith("whoever") ? null : x);
  const nudge = (to: string, email: string | null = null, mode: "talk" | "intro" = "talk"): RouteNote | null => {
    if (!story) return null;
    const r = followUpStory({ company: story, me: meS, to: { name: named(to), title: null }, mode, nowMs: cx.nowMs }, { day: new Date(cx.nowMs).toISOString().slice(0, 10) });
    if (!r.ok) return null;
    return { to, subject: r.subject, body: `Hi ${named(to) ?? "there"},\n\n${r.lines.map((l) => l.text).join(" ")}\n\n${sign}`, email };
  };
  /** The note's button: Open in Gmail only with their address on file; else the note is copied (the page says no email is on file). */
  const mailWords = (email: string | null) => (email ? "Open in Gmail with the note" : "Copy the note");
  if (between === 0) {
    const direct = coldNote(d);
    let noteEmail: string | null = null;
    const r = direct && story ? storyNote({ company: story, me: meS, to: { name: named(t), title: null }, mode: "talk", nowMs: cx.nowMs }) : null;
    if (direct && (!r || !r.ok)) {
      // Nothing true to lead with: no note, and what would make one relevant (the gate's own words).
      const gate = r && !r.ok ? r.gate : null;
      out.push({
        n: 1, kind: "ask", who: "Your move", title: "Not enough to make this relevant yet", detail: gate ? `${gate.missing.join(" ")} ${gate.fixes.map((x) => x.label).join(", ")}.` : "Nothing on file yet makes a note to them relevant.",
        note: null, nudge: null, act: null, primary: "I wrote to them my own way", alt: null, cant: null,
      });
    } else {
    const body = direct && r && r.ok ? `Hi ${named(t) ?? "there"},\n\n${storyText(r.stories[0])}\n\n${sign}` : d.note?.body ?? "";
    void sig;
    void lc;
    const note: RouteNote = { to: t.startsWith("whoever") ? t : T0, subject: direct && r && r.ok ? r.stories[0].subject : (d.note?.subject ?? `About ${co}`), body, email: d.email };
    out.push({
      n: 1, kind: "ask", who: "Your move", title: `Send ${t} a short note`, detail: direct ? "Built around why now. Sent from your own email." : "You know each other. Keep it short and specific.",
      note, nudge: null, act: d.act.kind === "message" ? d.act : { kind: "note", first: T0 }, primary: d.act.kind === "message" ? `Send to ${T0} on Merlin` : mailWords(note.email), alt: "Edit the note", cant: null,
    });
    noteEmail = note.email;
    }
    // A reply and a meeting are possible next steps, never promised (owner review, simulated operators 1).
    out.push({ n: 2, kind: "wait", who: `Waiting on ${T0}`, title: `See if ${t} replies`, detail: `Sent today. A reply isn't certain: Merlin suggests one follow-up on ${nudgeDay(cx.nowMs)}.`, note: null, nudge: nudge(T0, noteEmail), act: null, primary: `${T0} replied`, alt: "No reply yet", cant: "No reply after the follow-up" });
    out.push({ n: 3, kind: "meet", who: "Your move", title: `If ${t} replies, meet`, detail: `Only if ${t} replies and wants to talk. Then pick a time that works.`, note: null, nudge: null, act: null, primary: "Meeting booked", alt: null, cant: null });
    return out;
  }
  const A = d.firsts[0];
  const B = d.firsts[1] ?? t;
  const askWords = d.act.kind === "message" ? `Send to ${A} on Merlin` : d.act.kind === "invite" ? `Invite ${A}` : mailWords(d.note ? d.email : null);
  if (catchesUp(d)) {
    // A fractional at work with their own client: how it is going and an offer of help, never an ask for an introduction.
    const who = cap(A);
    out.push({ n: 1, kind: "ask", who: "Your move", title: peerAct(A, metFirst(d)), detail: thereNow(d) ? "Ask how it is going and offer your help." : "Ask how it was and offer your help.", note: d.note ? { to: A, subject: d.note.subject, body: d.note.body, email: d.email } : null, nudge: null, act: d.act, primary: askWords, alt: "Edit the note", cant: null });
    out.push({ n: 2, kind: "wait", who: `Waiting on ${who}`, title: `See if ${A} replies`, detail: `Sent today. A reply isn't certain: Merlin checks back with you on ${nudgeDay(cx.nowMs)}.`, note: null, nudge: null, act: null, primary: `${who} replied`, alt: "No reply yet", cant: `No reply from ${A}` });
    out.push({ n: 3, kind: "meet", who: "Your move", title: `If ${A} replies, set up a call`, detail: "Only if they want to talk. Then pick a time that works.", note: null, nudge: null, act: null, primary: "Call booked", alt: null, cant: null });
    return out;
  }
  out.push({
    n: 1, kind: "ask", who: "Your move", title: askTitle(d), detail: introduces(d, 0) ? `Short and easy to say yes to. ${cap(A)} can forward it as is.` : "Short and easy to say yes to.",
    note: d.note ? { to: A, subject: d.note.subject, body: d.note.body, email: d.email } : null, nudge: null, act: d.act,
    primary: askWords, alt: "Edit the note", cant: null,
  });
  for (let k = 0; k < between; k++) {
    const who = d.firsts[k];
    const next = d.firsts[k + 1] ?? t;
    if (peerNode(d.nodes[k + 1])) {
      // Reached through an introduction, and in a seat there now (or one with no dates): a peer to get to know, never asked to pass the member on.
      out.push({ n: k + 2, kind: "wait", who: `Waiting on ${cap(who)}`, title: `Get to know ${who}`, detail: `If ${cap(d.firsts[k - 1])} introduced you, ask how it ${d.nodes[k + 1].at === "holds" ? "is going" : "was"} there and offer your help.`, note: null, nudge: null, act: null, primary: `${cap(who)} and I talked`, alt: "No reply yet", cant: `${cap(who)} can't help` });
      continue;
    }
    if (!introduces(d, k)) {
      out.push({ n: k + 2, kind: "wait", who: `Waiting on ${cap(who)}`, title: `${cap(who)} may tell you who to talk to`, detail: `An answer isn't certain: Merlin checks back with you on ${nudgeDay(cx.nowMs)}.`, note: null, nudge: nudge(cap(who), k === 0 ? d.email : null, "intro"), act: null, primary: `${cap(who)} pointed me on`, alt: "No reply yet", cant: `${cap(who)} can't help` });
      continue;
    }
    out.push({
      n: k + 2, kind: "wait", who: `Waiting on ${cap(who)}`, title: k === 0 ? `${cap(who)} may introduce you to ${next}` : `${cap(who)} may bring you to ${next}`,
      detail: k === 0 ? `Sent today. An intro isn't certain: Merlin checks back with you on ${nudgeDay(cx.nowMs)}.` : `If ${cap(d.firsts[k - 1])} introduced you, ${cap(who)} can raise you with ${next}.`,
      note: null, nudge: nudge(cap(who), k === 0 ? d.email : null, "intro"), act: null, primary: `${cap(who)} made the intro`, alt: "No reply yet", cant: k === 0 ? `${cap(who)} can't help` : `${cap(who)} can't help`,
    });
  }
  out.push({ n: between + 2, kind: "meet", who: "Your move", title: `If ${t} replies, meet`, detail: `Only if ${t} replies to the intro and wants to talk. Then pick a time that works.`, note: null, nudge: null, act: null, primary: "Meeting booked", alt: null, cant: null });
  return out;
}

/** A note with nobody in between: three things the member does, never filler about what they may do. */
export const DIRECT_PLAN = ["Send the note today", "Follow up in 3 business days", "No reply? Ask their past fractional"] as const;
/** The same, at a company with no past fractional on file: the third step points at the other ways in. */
export const DIRECT_PLAN_NO_PAST = ["Send the note today", "Follow up in 3 business days", "No reply? Ask someone else"] as const;

/** "Ask Casey for an intro to Robin", or, with nothing that says they know who decides, "Ask Casey who to talk to there". */
const askTitle = (d: Draft): string => (hello(d) ? peerAct(d.firsts[0], false) : introduces(d, 0) ? `Ask ${d.firsts[0]} for an intro${d.nodes.length > 3 ? ` to ${d.firsts[1]}` : ""}` : `Ask ${d.firsts[0]} who to talk to there`);

function howOf(d: Draft, pastFractional = false): string[] {
  const between = d.nodes.length - 2;
  const t = d.targetFirst;
  // Nobody in between: the member's own three steps. A reply and a meeting are never promised.
  if (between === 0) return [...(pastFractional ? DIRECT_PLAN : DIRECT_PLAN_NO_PAST)];
  if (catchesUp(d)) return [`You ${metFirst(d) ? "catch up with" : "say hello to"} ${d.firsts[0]}`, `${cap(d.firsts[0])} may reply`, `If ${d.firsts[0]} replies, you set up a call`];
  const out = [`You ${lc(askTitle(d))}`.replace(/^You (Ask|Say)/, (x) => x.toLowerCase().replace("you", "You"))];
  for (let k = 0; k < between; k++) out.push(peerNode(d.nodes[k + 1]) ? `You get to know ${d.firsts[k]}` : !introduces(d, k) ? `${cap(d.firsts[k])} may tell you who to talk to` : k === 0 ? `${cap(d.firsts[k])} may introduce you to ${d.firsts[k + 1] ?? t}` : `${cap(d.firsts[k])} may bring you to ${d.firsts[k + 1] ?? t}`);
  out.push(`If ${t} replies, you can meet`);
  return out;
}

/** Where a link after the first rests: Merlin's seats, or the people on file. */
function linkFrom(e: Evidence | null): string {
  if (!e) return WAY_SOURCE_WORDS.direct;
  if (e.kind === "seat" || e.kind === "reported" || e.kind === "together" || e.kind === "client") return WAY_SOURCE_WORDS.seat;
  if (e.kind === "none") return "No link yet";
  return WAY_SOURCE_WORDS.direct;
}

/** The member already wrote to the person this route starts with: the deal's follow-up is the step, never a first note. */
function followUpOf(cx: Cx, companyId: string, d: Draft): RouteView["wrote"] {
  const n = d.nodes[1];
  if (!n || n.company) return undefined;
  const x = noteSentTo(cx.s, cx.m.id, { name: n.locked ? null : n.label, member: d.member ?? null, seats: d.seats }, companyId);
  return x ? { at: x.at, due: x.due, ...(x.back ? { back: true as const } : {}) } : undefined;
}
/** "You wrote to Robin Dec 21. Your follow-up is Dec 24." */
const wroteLine = (who: string, w: NonNullable<RouteView["wrote"]>, nowMs: number): string =>
  `${w.back ? `You and ${who} are already talking` : `You wrote to ${who}${w.at ? ` ${monthDay(w.at, nowMs)}` : ""}`}.${w.due ? ` Your follow-up is ${monthDay(w.due, nowMs)}.` : ""}`;
/** Someone written to leads; a note to the person at the company leads an introduction asked of someone else. */
const wroteRank = (v: Pick<RouteView, "wrote" | "between">): number => (v.wrote ? (v.between === 0 ? 2 : 1) : 0);
/** The same route with its first note gone: what is left is the follow-up. */
function stepsAfterNote(steps: RouteStepView[], who: string, w: NonNullable<RouteView["wrote"]>, peer: boolean, nowMs: number): RouteStepView[] {
  const nudge = steps.find((x) => x.nudge)?.nudge ?? null;
  return steps.map((x, k) =>
    k === 0
      ? { ...x, title: `Follow up with ${who}`, detail: wroteLine(cap(who), w, nowMs), note: peer ? null : nudge, primary: !peer && nudge ? x.primary : "I followed up", alt: !peer && nudge ? x.alt : null }
      : k === 1
        ? { ...x, detail: "A reply isn't certain." }
        : x,
  );
}

function build(cx: Cx, companyId: string, d: Draft, sig: Signals, summary: boolean): Built {
  const wrote = followUpOf(cx, companyId, d);
  const who = d.nodes.length > 2 ? d.firsts[0] : d.targetFirst;
  const between = d.nodes.length - 2;
  const raw = estRaw({ links: d.links.map((l, k) => (k === 0 ? askStrength(l.strength, !!l.none) : l.strength)), handoffs: between, decides: d.decides || !!d.keepsPlace, openRole: !!sig.openRole, recentHire: sig.recentHire, fit: sig.fit });
  const est = roundEst(raw);
  const name = summary ? null : companyLabel(cx, companyId);
  const tNode = d.nodes[d.nodes.length - 1];
  const hops = d.keys.map((k) => `h${hash(`${cx.m.id}|${k}`)}`);
  const id = `r${hash(`${cx.m.id}|${companyId}|${hops.join(",")}`)}`;
  const src = [...new Set(d.srcs.flat().filter((x): x is "google" | "linkedin" | "csv" => x === "google" || x === "linkedin" || x === "csv"))];
  const short = between === 0 ? `Write to ${d.targetFirst}` : `${cap(d.firsts[0])}'s route`;
  const links = d.links.map((l, k) => ({ ...l, ...(k === 0 && wrote && l.none ? { words: wrote.back ? "You are already talking" : `You wrote to them${wrote.at ? ` ${monthDay(wrote.at, cx.nowMs)}` : ""}` } : {}), from: k === 0 ? WAY_SOURCE_WORDS[d.src] : linkFrom(d.tops[k]?.e ?? null) }));
  const view: RouteView = {
    id,
    short,
    title: between === 0 ? `Write to ${tNode.locked ? d.targetFirst : tNode.label} yourself` : catchesUp(d) ? peerAct(d.nodes[1].locked ? d.firsts[0] : d.nodes[1].label, metFirst(d)) : hello(d) ? peerAct(d.nodes[1].locked ? d.firsts[0] : d.nodes[1].label, false) : `Go through ${d.nodes[1].label}`,
    kind: d.kind,
    nodes: d.nodes,
    links,
    chain: d.nodes.map((n, k) => (k === d.nodes.length - 1 && n.sub && !n.company && !n.locked ? `${n.label}, ${n.sub.replace(/ · decides$/, "").replace(/^decides$/, "")}`.replace(/, $/, "") : n.label)).join(" → "),
    between,
    decides: d.decides,
    est,
    way: wayBandOf(est),
    // One route type for every surface: nobody in between is never a Warm intro.
    type: routeTypeOf({ est, between, knows: !(d.src === "direct" || !!d.links[0]?.none) }),
    why: summary ? "" : wrote ? wroteLine(cap(who), wrote, cx.nowMs) : whyOf(d, sig, cx.nowMs),
    // A past fractional there (a seat that ended, held by someone other than the member): the third step names them.
    how: summary ? [] : wrote ? [`You follow up with ${who}`, `${cap(who)} may reply`, "If they reply, you can meet"] : howOf(d, (cx.engsAt.get(companyId) ?? []).some((id) => ((x) => !!x && !x.active && !cx.mySeats.some((m) => m.id === x.id))(cx.w.seats.get(id)))),
    steps: summary ? [] : wrote ? stepsAfterNote(stepsOfDraft(cx, d, name, sig, companyId), who, wrote, catchesUp(d), cx.nowMs) : stepsOfDraft(cx, d, name, sig, companyId),
    ...(wrote ? { wrote } : {}),
    because: "",
    fresh: freshOf(d.tops.map((t) => t.e), cx.nowMs),
    src: d.src,
  };
  view.level = routeLevel(view);
  return {
    view,
    shape: { id, hops, between, links: d.links.map((l) => l.band), decides: d.decides, est, ...(src.length ? { src } : {}) },
    raw,
    tie: d.tie,
    srcs: d.srcs,
    firstMember: d.act.kind === "message",
    src: d.src,
    act: d.act,
    email: d.email,
    note: d.note,
    contact: d.contact ?? null,
    member: d.member ?? null,
    there: d.there ?? "",
  };
}

/** The decision card's line for each route, by where it stands among the others. */
function becauseOf(list: Built[]): void {
  list.forEach((b, k) => {
    const v = b.view;
    const weakest = v.links.reduce((a, l) => Math.min(a, l.strength), 1);
    v.because =
      k === 0
        ? `The warmest of your routes to ${(() => {
            const t = v.nodes[v.nodes.length - 1];
            return t.locked || t.company ? lc(t.label) : t.label;
          })()}.`
        : v.between === 0
          ? "The most direct way to try: no one in between."
          : weakest >= 0.8
            ? "Every link is strong, so the intro arrives with a real recommendation."
            : `${v.type}, with ${betweenWords(v.between).toLowerCase()} in between.`;
  });
}

/** Every route into a company, best first (the highest score), the member's own plan's route kept even when it falls out of the top. */
export function routesAt(cx: Cx, companyId: string, fit: number): { all: Built[]; sig: Signals } {
  return rankedRoutes(cx, companyId, fit, false);
}

// Maps and lists only consume ranking, nodes and link evidence. Keep the summary
// private so a drawer or a saved plan always receives the full outreach steps.
type ColdRank = { raw: number; est: number; type: RouteView["type"] };
function rankedRoutes(cx: Cx, companyId: string, fit: number, summary: boolean, cold?: Map<number, ColdRank>): { all: Built[]; sig: Signals; deferred?: ColdRank } {
  const sig = signalsAt(cx, companyId, fit);
  const x = cx.f.byCompany.get(companyId);
  const drafts: Draft[] = [];
  for (const p of x?.paths ?? []) {
    const d = draftOf(cx, p, companyId);
    if (d) drafts.push(d);
  }
  // Fellow fractionals who held a seat there, whom the member hasn't met (not already on a route here).
  const taken = new Set<string>(drafts.map((d) => d.member).filter((x): x is string => !!x));
  drafts.push(...fellowDrafts(cx, companyId, taken));
  // The direct note, unless the member already knows who decides (a route straight to them is there).
  // When the only possible route is a cold note, the score depends
  // solely on these signals. Resolve the recipient and their permissions
  // only for displayed rows. Never shortcut a competing warm route.
  if (cold && !drafts.length) {
    if (!pickLeader(cx, companyId)) return { all: [], sig };
    const key = sig.fit * 4 + Number(!!sig.openRole) * 2 + Number(sig.recentHire);
    let deferred = cold.get(key);
    if (!deferred) {
      const raw = estRaw({ links: [coldLink(cx).strength], handoffs: 0, decides: true, openRole: !!sig.openRole, recentHire: sig.recentHire, fit: sig.fit });
      const est = roundEst(raw);
      deferred = { raw, est, type: routeTypeOf({ est, between: 0, knows: false }) };
      cold.set(key, deferred);
    }
    return { all: [], sig, deferred };
  }
  const direct = directDraft(cx, companyId);
  // Someone the member knows there who decides has one route, theirs: never a second one that says they never met.
  const mine = (d: Draft) => d.nodes.length === 2 && (!!direct && (d.leaders ?? []).some((id) => direct.keys[0] === `l:${id}`) || (!!direct && !direct.nodes[1].locked && personKey(d.nodes[1].label) === personKey(direct.nodes[1].label)));
  if (direct && !drafts.some(mine)) drafts.push(direct);
  const seen = new Set<string>();
  const all: Built[] = [];
  for (const d of drafts) {
    const b = build(cx, companyId, d, sig, summary);
    if (seen.has(b.view.id)) continue;
    // A note straight to who decides, when a route already ends there with nobody in between, is the same route.
    if (d === direct && all.some((o) => o.view.between === 0 && o.shape.hops[o.shape.hops.length - 1] === b.shape.hops[0])) continue;
    seen.add(b.view.id);
    all.push(b);
  }
  // A fellow fractional who held a seat there and left comes last (the one order, lib/company/record.ts): never ahead of
  // someone who decides or can introduce the member. Then FUNC-4: the strongest level first (warm, then known, then cold),
  // then the ranking inside a level.
  // Each person the member knows there themself comes first, then the rest, then a long shot through two people (never a
  // headline), then a fellow fractional who left.
  // Someone the member is only connected with on LinkedIn comes after everyone they have been in touch with, and after who decides.
  const place = (b: Built) => ((b.src === "fellow" && b.view.between > 0 && b.view.nodes[1]?.at === "held" && !peerNode(b.view.nodes[1])) || (helloRoute(b.view) && !catchUpRoute(b.view)) ? 3 : !headlineRoute(b.view) ? 2 : youKnowFirst(b.view) && b.view.between <= 1 ? 0 : 1);
  // A note already sent there leads: its follow-up is the next step.
  all.sort((a, b) => wroteRank(b.view) - wroteRank(a.view) || place(a) - place(b) || compareLevels(routeLevel(a.view), routeLevel(b.view)) || compareRoutes({ raw: a.raw, handoffs: a.view.between, decides: a.view.decides, tie: a.tie }, { raw: b.raw, handoffs: b.view.between, decides: b.view.decides, tie: b.tie }));
  if (!summary) becauseOf(all);
  return { all, sig };
}

/* ---------- fit and odds ---------- */

interface Lists {
  rows: Map<string, RadarSentRow>;
  views: SavedSearch[];
  icp: import("../tableTypes").Icp | null;
}
function listsOf(cx: Cx): Lists {
  let rows = new Map<string, RadarSentRow>();
  try {
    rows = crystalRowsOf(cx.seed, cx.s, cx.m, cx.nowMs);
  } catch {
    /* no Crystal Ball yet */
  }
  // In Crystal Ball for a role left out alone: not in it for this app.
  if (cx.cut && [...rows.keys()].some((id) => cx.cut!.companies.has(id))) {
    const cut = cx.cut;
    const left = crystalIdsExcept(cx.seed, cx.s, cx.m, cx.nowMs, (x) => sentRestsOn(x, cut));
    rows = new Map([...rows].filter(([id]) => !cut.companies.has(id) || left.has(id)));
  }
  const views = (cx.s.connector?.alerts?.[cx.m.id] ?? []) as SavedSearch[];
  const ideal = T.idealIcpOf(cx.seed, cx.s, cx.m.id);
  const icp = ideal && !icpIsEmpty(ideal) ? ideal : null;
  return { rows, views, icp };
}

function viewOf(cx: Cx, L: Lists, id: string): string | null {
  if (!L.views.length) return null;
  const c = cx.g.companies.get(id);
  if (!c) return null;
  const engs = (cx.engsAt.get(id) ?? []).map((x) => cx.g.engagements.get(x)!).filter((e) => e && !(cx.cut?.ids.has(e.id) && !T.live(e, cx.s, "operator")));
  const s = cx.s;
  // A fact read from a posting may be one left out for this app.
  const of = (k: string) => (cx.cut?.companies.has(id) && T.valueOf(c, s, k)?.by === "scan" ? null : T.live(c, s, k));
  const facts = { industry: of("industry"), sellsTo: of("sellsTo"), employees: of("employees"), revenue: of("revenue"), hq: of("hq"), ...T.geoOf(c, s) };
  const past = engs.filter((e) => !!T.live(e, s, "operator")).length;
  for (const v of L.views) {
    const { hiredFn, hiredWithin: _w, ...rest } = v; // eslint-disable-line @typescript-eslint/no-unused-vars
    const plain: SavedSearch = { ...rest, ...(hiredFn?.length ? { functions: hiredFn } : {}) };
    const fns = engs.length ? engs.map((e) => T.fnOf(e, s)) : [null];
    if (fns.some((fn) => alertMatches(plain, { function: fn, ...facts, pastHires: past }))) return v.name;
  }
  return null;
}

function fitOfCo(cx: Cx, L: Lists, id: string): { ball: boolean; view: string | null; profile: boolean } {
  const ball = L.rows.has(id);
  const view = viewOf(cx, L, id);
  let profile = false;
  if (L.icp) {
    let cf = companyFacts(cx.g, cx.s, id);
    if (cf && cx.cut?.companies.has(id)) {
      const c = cx.g.companies.get(id)!;
      const read = (k: string) => T.valueOf(c, cx.s, k)?.by === "scan";
      cf = { ...cf, ...(read("industry") ? { industry: null } : {}), ...(read("employees") ? { employees: null } : {}), ...(read("revenue") ? { revenue: null } : {}), ...(read("hq") ? { country: null, region: null } : {}), ...(read("businessModel") ? { model: null } : {}) };
    }
    profile = !!cf && inIcp(L.icp, cf);
  }
  return { ball, view, profile };
}
const tagsOf = (x: { ball: boolean; view: string | null; profile: boolean }) => [x.ball ? "In your Crystal Ball" : null, x.view ? `Saved view: ${x.view}` : null, x.profile ? "Your profile" : null].filter((t): t is string => !!t);
const fitNum = (x: { ball: boolean; view: string | null; profile: boolean }) => (x.ball || x.view || x.profile ? fitLevel({ ball: x.ball, view: !!x.view, profile: x.profile }) : 0);

interface OddsX {
  band: OddsBand;
  score: number;
  why: string;
}
const oddsOf = (cx: Cx, L: Lists, ids: string[]): Map<string, OddsX> => runSync(oddsSteps(cx, L, ids));
function* oddsSteps(cx: Cx, L: Lists, ids: string[]): Steps<Map<string, OddsX>> {
  let at = 0;
  const out = new Map<string, OddsX>();
  const live: Map<string, HireOdds> = cx.fn ? yield* oddsForSteps(cx.seed, cx.s, ids, cx.fn, cx.nowMs, L.icp, cx.m) : new Map();
  const own = ownSeatTest(cx.seed, cx.s, cx.m);
  yield;
  for (const id of ids) {
    if ((++at & STEP_EVERY) === 0) yield;
    const o = live.get(id);
    if (o) {
      out.set(id, { band: o.band, score: o.score, why: o.why });
      continue;
    }
    const engs = (cx.engsAt.get(id) ?? []).map((x) => cx.g.engagements.get(x)!).filter((e) => e && !own(e));
    const open = engs.some((e) => T.hiringRole(cx.g, e, cx.s, cx.tracks));
    const held = engs.filter((e) => !T.isOpenRole(e, cx.s, cx.tracks) && !!T.live(e, cx.s, "operator"));
    const band = oddsFallback({ openRole: open, pastHires: held.length, fnsHired: new Set(held.map((e) => T.fnOf(e, cx.s))).size });
    out.set(id, { band, score: band === "High" ? 0.6 : band === "Medium" ? 0.3 : 0.05, why: open ? "An open fractional role now" : held.length >= 2 ? "Hired fractionals before" : "No hiring sign on Merlin yet" });
  }
  return out;
}

const NO_SIGN = /^(No hiring sign|Has a fractional)/;
const whyNow = (o: OddsX) => (NO_SIGN.test(o.why) ? null : `${o.why.split(" · ")[0]}.`);

/* ---------- the plan, in words ---------- */

const plans = (s: State) => ((s as WithRoutes).routes ??= {});
const planAt = (s: State, memberId: string, companyId: string): Plan.RoutePlan | undefined => (s as WithRoutes).routes?.[memberId]?.[companyId];

function whenWords(at: string, nowMs: number): string {
  const d = at.slice(0, 10);
  const today = new Date(nowMs).toISOString().slice(0, 10);
  if (d === today) return "Today";
  if (d === new Date(nowMs - DAY).toISOString().slice(0, 10)) return "Yesterday";
  return monthDay(d, nowMs);
}

/** One log line in words, with the names of the route it happened on as the member may see them now. */
function logWords(l: Plan.PlanLog, byId: Map<string, RouteView>, est: number): string {
  const r = byId.get(l.r);
  const people = r ? r.nodes.slice(1).map((n) => (n.locked ? lc(n.label) : n.label.split(" ")[0])) : [];
  const at = (k: number) => people[k] ?? "them";
  const last = people[people.length - 1] ?? "them";
  const between = r?.between ?? 1;
  const step = l.step ?? 1;
  switch (l.k) {
    case "chose":
      return r ? `Chose ${r.short} (${(r.est ? r.way : wayBandOf(est)).toLowerCase()})` : "Chose a route";
    case "switched":
      return r ? `Switched to ${r.short}` : "Switched route";
    case "planb":
      return r ? `Plan B: ${r.short}` : "Moved to plan B";
    case "sent":
      return between === 0 ? `Note sent to ${last}` : r && !asksFirst(r) ? `Wrote to ${at(0)}` : `Asked ${at(0)} for an intro`;
    case "intro":
      return between === 0 ? `${cap(last)} replied` : r && catchUpRoute(r) ? `${cap(at(0))} replied` : `${cap(at(step - 2))} introduced you to ${at(step - 1)}`;
    case "noreply":
      return `No reply yet from ${between === 0 ? last : at(Math.max(0, step - 2))}${r && !r.steps[step - 1]?.nudge ? "" : ". Nudge drafted"}`;
    case "nudged":
      return `Nudged ${between === 0 ? last : at(Math.max(0, step - 2))}`;
    case "cant":
      return between === 0 ? `No reply from ${last} after the follow-up` : `${cap(at(Math.max(0, step - 2)))} couldn't help`;
    case "booked":
      return `Meeting with ${r && catchUpRoute(r) ? at(0) : last} booked`;
  }
}

function planViewOf(p: Plan.RoutePlan, all: Built[], nowMs: number): PlanView {
  const byId = new Map(all.map((b) => [b.view.id, b.view]));
  const cur = byId.get(p.route) ?? null;
  const b = p.planB ? byId.get(p.planB) ?? null : null;
  const from = p.fromCant ? byId.get(p.fromCant) ?? null : null;
  const t = cur ? cur.nodes[cur.nodes.length - 1] : null;
  const tWord = t ? (t.locked ? lc(t.label) : t.label.split(" ")[0]) : "them";
  const extra = b && cur ? (b.between > cur.between ? ", one more hand-off" : b.between < cur.between ? ", fewer hand-offs" : "") : "";
  let switchedWhy: string | null = null;
  if (p.fromCant && cur) {
    const fromWho = from ? (from.between === 0 ? `${from.nodes[1].label.split(" ")[0]} didn't reply.` : `${from.nodes[1].label.split(" ")[0]} couldn't help this time.`) : "That route stalled.";
    switchedWhy = `${fromWho} ${cur.short} is the next best way to ${tWord}, so it's picked for you.`;
  }
  return {
    route: p.route,
    current: cur,
    step: Math.min(p.step, p.steps + 1),
    steps: p.steps,
    done: Plan.isDone(p),
    decision: `${cur?.short ?? "Your route"} · chosen ${whenWords(p.at, nowMs).toLowerCase()}`,
    because: cur?.because ?? "",
    planB: b ? `${b.short}: ${b.way.toLowerCase()}${extra}.` : null,
    planBId: b?.id ?? null,
    nudge: p.nudge ?? null,
    nudgeDue: Plan.nudgeDue(p, nowMs),
    switchedWhy,
    log: p.log.map((l) => ({ when: whenWords(l.at, nowMs), what: logWords(l, byId, p.est) })),
  };
}

/* ---------- the answers ---------- */

function wayInFor(cx: Cx, id: string): { view: WayInView; all: Built[] } {
  const L = listsOf(cx);
  const fit = fitOfCo(cx, L, id);
  const name = companyLabel(cx, id);
  const { all, sig } = routesAt(cx, id, fitNum(fit));
  const d = deciderAt(cx, id);
  const plan = planAt(cx.s, cx.m.id, id);
  const locked = !name;
  // The plan's route stays on the page even when it isn't in the top few.
  let shown = all.slice(0, ROUTES_MAX);
  if (plan && !shown.some((b) => b.view.id === plan.route)) {
    const mine = all.find((b) => b.view.id === plan.route);
    if (mine) shown = [...shown.slice(0, ROUTES_MAX - 1), mine];
  }
  return {
    all,
    view: {
      on: true,
      id: T.pubId(id),
      name,
      locked,
      facts: factsOf(cx.seed, cx.s, id, cx.cut),
      decider: d ? `${d.name ?? (d.title ? `Their ${d.title}` : "Their decision maker")}${d.name && d.title ? `, ${d.title}` : ""}, decides` : null,
      hired: sig.hiredN ? `Hired ${sig.hiredN} ${sig.hiredN === 1 ? "fractional" : "fractionals"} before` : null,
      openRole: sig.openRole,
      // A locked company: its routes open with it ("Open this company to see your routes").
      routes: locked ? [] : shown.map((b) => b.view),
      hidden: locked ? 0 : Math.max(0, all.length - shown.length),
      plan: plan && !locked ? planViewOf(plan, all, cx.nowMs) : null,
      explain: HOW_ESTIMATED,
      following: (cx.s.follows?.[cx.m.id] ?? []).includes(id),
      peers: 0,
      fn: cx.fn,
    },
  };
}

/**
 * One company's way in (internal id), for the signed-in member. `cut`: open roles the app asking is not given
 * (lib/scan/clearedOnFile.ts). Then it is worked out for this answer alone: never read from a kept answer, and never kept.
 */
export function wayInOf(seed: Seed, s: State, m: Member, id: string, nowMs = Date.now(), cut?: Uncleared): WayInView {
  if (cut) {
    const { view } = wayInFor({ ...cxOf(seed, s, m, nowMs), cut }, id);
    return { ...view, following: (s.follows?.[m.id] ?? []).includes(id) };
  }
  const ver = committedVersion(s);
  if (ver === null) return wayInFor(cxOf(seed, s, m, nowMs), id).view;
  let per = wayMemo.get(s);
  if (!per) wayMemo.set(s, (per = new Room(null, 1000, 6)));
  const k = `${m.id}:${id}:${new Date(nowMs).toISOString().slice(0, 10)}:${lockedMatchesHidden() ? "h" : "s"}:${networkOn() ? "g" : "-"}`;
  const hit = per.get(k);
  if (hit) return hit;
  const was = wayCarry.get(k);
  let view: WayInView;
  if (was && was.built === noOf(seed) && was.made === madeKey(s, m.id) && carriedAcross(was.ver, s, WARM_BLIND, { came: true })) {
    wayCarried++;
    // Carried across follows too: whether the member follows the company is read from the state asked for.
    const following = (s.follows?.[m.id] ?? []).includes(id);
    view = following === was.view.following ? was.view : { ...was.view, following };
  } else view = wayInFor(cxOf(seed, s, m, nowMs), id).view;
  // The member's follows from the state asked for, never the one a carried Cx was built on.
  if (view.following !== (s.follows?.[m.id] ?? []).includes(id)) view = { ...view, following: !view.following };
  // Read from a Crystal Ball pass from before (lib/radar/signals.ts passesFresh): answered, never kept for the state.
  if (!passesFresh(s)) return view;
  per.set(k, view);
  wayCarry.set(k, { built: noOf(seed), made: madeKey(s, m.id), ver, view });
  return view;
}

/** Every route into a company (internal id), best first, with what the server keeps: for the connector and the checks. */
export function routesOf(seed: Seed, s: State, m: Member, id: string, nowMs = Date.now(), cut?: Uncleared): Built[] {
  const cx = { ...cxOf(seed, s, m, nowMs), cut };
  const L = listsOf(cx);
  return routesAt(cx, id, fitNum(fitOfCo(cx, L, id))).all;
}

/**
 * A company still locked for the member: whom could they write to the moment it opens? "warm": someone they know, who is there or can
 * bring them in, a fractional in their seat there left out. "named": who decides, with a name on file. Null: nobody, so Home's plan
 * doesn't offer it, since the tap would find no note. Only which of the three leaves here, never who.
 */
export function onceOpen(seed: Seed, s: State, m: Member, id: string, nowMs = Date.now()): "warm" | "named" | null {
  const cx = cxOf(seed, s, m, nowMs);
  if (pathsOn() && routesAt(cx, id, 0).all.some((b) => isWarmRoute(b.view) && !catchUpRoute(b.view) && headlineRoute(b.view))) return "warm";
  const top = pickLeader(cx, id);
  return top && shownName(T.live(cx.g.contacts.get(top.l.id), s, "name") ?? "") ? "named" : null;
}

/** A company's ways in, counted once for the connector (get_company's line and ways_in): through people they know, through LinkedIn connections never in touch, and in all. */
export function waysTally(seed: Seed, s: State, m: Member, id: string, nowMs = Date.now()): { known: number; untouched: number; all: number } {
  const all = routesOf(seed, s, m, id, nowMs);
  const mine = all.filter((b) => b.src !== "direct" && b.src !== "fellow");
  const known = mine.filter((b) => !b.view.links[0]?.none).length;
  return { known, untouched: mine.length - known, all: all.length };
}

/**
 * Of these companies (internal ids), the ones with a warm path in for the member: someone they know, from any of their own
 * sources (Google, the LinkedIn file, a contacts file, messages on Merlin), is there or can introduce them. The one answer
 * behind Home's "Warm path" chip and the order of today's picks (lib/movesView.ts). A company the member can see needs a
 * route to act on (wayInOf, the same routes its card and its page show); one still locked says only that a path exists, and
 * never one from the member's own files (warmLayersOf leaves those out until it opens). A fellow fractional the member is
 * not connected with, or a cold note, is not a warm path. Empty while ways in are off. In steps: the member's layers, then one company at a time.
 */
export function* warmPathAt(seed: Seed, s: State, m: Member, ids: readonly string[], nowMs = Date.now()): Steps<Set<string>> {
  const out = new Set<string>();
  if (!pathsOn() || !ids.length) return out;
  const { cos } = yield* layersSteps(seed, s, m, nowMs);
  let read = false;
  for (const id of ids) {
    if (!cos.has(id)) continue;
    // A way in reads the member's Crystal Ball days (listsOf), which it would work out at once.
    if (!read) yield* crystalRowsAhead(seed, s, m, nowMs);
    read = true;
    yield;
    const v = wayInOf(seed, s, m, id, nowMs);
    if (v.locked || v.routes.some(isWarmRoute)) out.add(id);
  }
  return out;
}
/** A route through someone the member knows: never a cold note, never a fellow fractional they are not connected with. */
export const isWarmRoute = (r: Pick<RouteView, "src" | "type" | "links">): boolean => !r.links[0]?.none && r.src !== "direct" && r.src !== "fellow" && r.type !== "Direct outreach";

const viaWords = (v: RouteView | undefined): string | null => {
  if (!v) return null;
  const people = v.nodes.slice(1);
  if (v.between === 0) return `${v.wrote ? "Follow up with" : "Write to"} ${people[0].label}`;
  return `Through ${people[0].label}, then ${people[1].locked ? lc(people[1].label) : people[1].label}`;
};

/** One company that fits the member, with its routes and odds: what Where you can get in and Warm paths are both built from. */
interface Core {
  id: string;
  name: string | null;
  fit: { ball: boolean; view: string | null; profile: boolean };
  lvl: 1 | 2 | 3;
  odds: OddsX;
  sig: Signals;
  routes: Built[];
  top: Built | undefined;
  deferred?: ColdRank;
}

/** Every company that fits the member (their Crystal Ball, a saved view, their profile), never their own clients. */
/**
 * The companies Warm Paths and Where you can get in work over: every company that fits the member (Crystal Ball, a saved
 * view, the ideal client), and every company with a warm path in the one layered number (`warm`: lib/paths/layers.ts
 * warmLayersOf), whether or not it fits. A company where the member knows people was left out when it did not fit, so
 * the count said a warm path the list never showed.
 */
const coresOf = (cx: Cx, L: Lists, warm: Iterable<string> = [], deferCold = false): Core[] => runSync(coresSteps(cx, L, warm, deferCold));
function* coresSteps(cx: Cx, L: Lists, warm: Iterable<string> = [], deferCold = false): Steps<Core[]> {
  let at = 0;
  const cold = deferCold ? new Map<number, ColdRank>() : undefined;
  const own = ownSeatTest(cx.seed, cx.s, cx.m);
  const held = new Set((yield* pick([...cx.g.engagements.values()], own)).map((e) => e.companyId));
  // A company they won is their client: it leaves Warm Paths the moment the deal is won.
  for (const id of T.memberOwnCompanyIds(cx.seed, cx.s, cx.m.id)) held.add(id);
  const fits = new Map<string, { ball: boolean; view: string | null; profile: boolean }>();
  yield;
  for (const id of cx.g.companies.keys()) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (held.has(id) || cx.f.me.clients.has(id)) continue;
    const fit = fitOfCo(cx, L, id);
    if (fit.ball || fit.view || fit.profile) fits.set(id, fit);
  }
  for (const id of warm) if (!fits.has(id) && cx.g.companies.has(id) && !held.has(id) && !cx.f.me.clients.has(id)) fits.set(id, { ball: false, view: null, profile: false });
  yield;
  const odds = yield* oddsSteps(cx, L, [...fits.keys()]);
  yield;
  const out: Core[] = [];
  for (const [id, fit] of fits) {
    if ((++at & 3) === 0) yield;
    const { all: routes, sig, deferred } = rankedRoutes(cx, id, fitNum(fit), true, cold);
    out.push({ id, name: companyLabel(cx, id), fit, lvl: fitLevel({ ball: fit.ball, view: !!fit.view, profile: fit.profile }), odds: odds.get(id)!, sig, deferred, routes, top: routes[0] });
  }
  return out;
}

/** A way in's fine value along the map: its unrounded estimate (5 to 85), or -1 with no route. */
const wayFine = (b: Pick<Built, "raw"> | undefined) => (b ? Math.max(EST.min, Math.min(EST.max, b.raw * 100)) : -1);
/** The zone of a company from the two lines: fits (or likely hires) above, a warmer way in to the right. */
const zoneBy = (high: boolean, warm: boolean): Zone => (high ? (warm ? "go" : "find") : warm ? "warm" : "watch");
/**
 * The companies the map draws: the best of each quadrant first (so no quadrant is empty because the
 * others ranked higher), then the best of the rest, up to `max`. The member's plans always show.
 */
function balanced<T extends { zone: Zone; plan: boolean }>(ranked: T[], max: number): Set<T> {
  const per = Math.floor(max / 4);
  const on = new Set<T>(ranked.filter((r) => r.plan).slice(0, max));
  const n: Record<Zone, number> = { go: 0, find: 0, warm: 0, watch: 0 };
  for (const r of on) n[r.zone]++;
  for (const r of ranked) if (on.size < max && !on.has(r) && n[r.zone] < per) on.add(r), n[r.zone]++;
  for (const r of ranked) if (on.size < max && !on.has(r)) on.add(r);
  return on;
}
const zeros = (): Record<Zone, number> => ({ go: 0, find: 0, warm: 0, watch: 0 });

const memo = new WeakMap<State, Room<GetInView>>();

/**
 * Where you can get in (the old look): every company that fits the member, estimated and placed by
 * their best way in (across) and how likely they hire (up). The middle line across is placed from
 * the data (rank.ts splitLine), not fixed at one band, and the map draws the best of each quadrant first,
 * so a member without contacts of their own still sees all four. Their own clients never show.
 */
export function getInOf(seed: Seed, s: State, m: Member, nowMs = Date.now()): GetInView {
  let per = memo.get(s);
  if (!per) memo.set(s, (per = new Room(null, 200, 8)));
  const k = `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}:${lockedMatchesHidden() ? "h" : "s"}`;
  const hit = per.get(k);
  if (hit) return hit;
  const cx = cxOf(seed, s, m, nowMs);
  const L = listsOf(cx);
  const cores = coresOf(cx, L, warmLayersOf(seed, s, m, nowMs).cos.keys());
  // Across by the way-in band (Long shot, Good path, Warm intro), so the middle line falls between bands.
  const coarseWay = cores.map((c) => wayCoarse(c.top?.view.est ?? null));
  const sp = splitLine(coarseWay, cores.map((c) => wayFine(c.top)));
  const xs = placeAxis(coarseWay, cores.map((c) => wayFine(c.top)), sp, { lo0: 8, none: 6 });
  const all: (GetInRow & { r: number; ty: number })[] = [];
  const countsAll = zeros();
  const viewN = new Map<string, number>();
  let ball = 0;
  let profile = 0;
  const mine = (s as WithRoutes).routes?.[m.id] ?? {};
  cores.forEach((c, i) => {
    const best = c.top ? c.top.view.est : null;
    const warm = isHigh(sp, coarseWay[i], wayFine(c.top));
    const zone = zoneBy(c.odds.band !== "Low", warm);
    countsAll[zone]++;
    if (c.fit.ball) ball++;
    if (c.fit.profile) profile++;
    if (c.fit.view) viewN.set(c.fit.view, (viewN.get(c.fit.view) ?? 0) + 1);
    const ty = Math.min(1, c.odds.score / 0.6);
    all.push({
      id: T.pubId(c.id),
      name: c.name,
      facts: factsOf(seed, s, c.id),
      tags: tagsOf(c.fit),
      fit: c.lvl,
      odds: c.odds.band,
      hiringNow: c.sig.mine,
      zone,
      best,
      way: c.top ? c.top.view.way : null,
      wayType: c.top ? c.top.view.type : null,
      level: c.top ? routeLevel(c.top.view) : null,
      via: c.name ? viaWords(c.top?.view) : null,
      band: c.top ? c.top.view.links[0].rel : null,
      x: xs[i],
      y: mapPoint(best, c.odds.band, ty).y,
      why: whyNow(c.odds),
      plan: !!mine[c.id],
      locked: !c.name,
      r: companyScore(best, c.odds.band, c.lvl, c.top?.tie ?? 0),
      ty,
    });
  });
  all.sort((a, b) => b.r - a.r || a.id.localeCompare(b.id));
  const on = balanced(all, GETIN_MAX);
  const shown = all.filter((x) => on.has(x));
  const counts = zeros();
  for (const x of shown) counts[x.zone]++;
  const boxOf = (x: { x: number; y: number; best: number | null }): [number, number, number, number] => [x.best === null ? 3 : x.x >= 50 ? 54 : 12, x.best === null ? 9 : x.x >= 50 ? 94 : 46, x.y >= 50 ? 54 : 6, x.y >= 50 ? 94 : 46];
  const placed = spreadBox(shown.map((x) => ({ id: x.id, x: x.x, y: x.y, box: boxOf(x) })));
  const at = new Map(placed.map((p) => [p.id, p]));
  const view: GetInView = {
    on: true,
    fn: cx.fn,
    rows: shown.map(({ r: _r, ty: _y, ...x }) => ({ ...x, x: at.get(x.id)!.x, y: at.get(x.id)!.y })), // eslint-disable-line @typescript-eslint/no-unused-vars
    counts,
    countsAll,
    total: cores.length,
    ball,
    views: [...viewN].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    profile,
    lockedWays: cx.f.lockedWays.size,
    lockedTouch: cx.f.lockedTouch.size,
  };
  if (!passesFresh(s)) return view;
  per.set(k, view);
  return view;
}

/* ---------- Warm paths ---------- */

/** Companies the map draws, and the most the list holds. */
export const WARM_MAP_MAX = 36;
export const WARM_MAX = 300;
/**
 * How well a company fits the member: the one fit every page shows (app/post/ui3/model.ts fitFor), the criteria of their
 * ideal client it matches out of every one the ideal client names. A locked company reads its free facts alone
 * (industry, size, revenue, country), as its row shows them (lib/signals reads it the same way). Buying signals (a role
 * open, a past fractional hire, Crystal Ball's odds) are never part of it: they order companies of the same fit.
 */
function fitTraits(cx: Cx, icp: Icp | null, id: string, visible: boolean): PracticeFit & { words: string[]; missing: string[] } {
  const co = companyFacts(cx.g, cx.s, id);
  const facts: FitFacts = visible
    ? T.fitFactsOf(cx.g.companies.get(id), cx.s)
    : { industries: co?.industry ? [co.industry] : [], employees: co?.employees ? [co.employees] : [], revenue: co?.revenue ? [co.revenue] : [], countries: co?.country ? [co.country] : [] };
  const p = practiceFit(icp, facts);
  return { ...p, words: ICP_KEYS.filter((k) => p.parts[k] === true).map((k) => ICP_WORDS[k].say), missing: p.unknown.map((k) => ICP_WORDS[k].say) };
}

const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** The member's ideal client in a line: "Sales, in Software and Fintech, with 51-200 people". */
function icpWords(cx: Cx, L: Lists): string | null {
  const parts: string[] = [];
  if (cx.fn) parts.push(cx.fn);
  if (L.icp?.industries.length) parts.push(`in ${listWords(L.icp.industries.slice(0, 5))}`);
  if (L.icp?.employees.length) parts.push(`with ${listWords(L.icp.employees.slice(0, 4))} people`);
  if (L.icp?.revenue.length) parts.push(`at ${listWords(L.icp.revenue.slice(0, 3))} revenue`);
  return parts.length ? parts.join(", ") : null;
}

/** The words for where a line sits. */
const fitLineWords = (sp: Split): WarmLine => ({ at: sp.at, words: sp.at !== null ? `${sp.at} or more of your ideal client's criteria match` : sp.fineAt === Infinity ? "Every company here fits about the same" : "The better fitting half" });
const wayLineWords = (sp: Split): WarmLine => ({
  at: sp.at,
  words: sp.at !== null ? (sp.at >= WAY_BANDS.length - 1 ? WAY_BANDS[WAY_BANDS.length - 1] : sp.at <= 0 ? "Your connections" : `${WAY_BANDS[sp.at]} or warmer`) : sp.fineAt === Infinity ? "You don't know anyone there yet" : "Your stronger connections",
});

const warmMemo = new WeakMap<State, Room<WarmView>>();
/** One way in as warm2.ts reads it: who it goes through (internal keys), never sent to a page as it is. */
export interface AllWay {
  id: string;
  contact: string | null;
  member: string | null;
  src: WaySource;
  raw: number;
  decides: boolean;
  there: string;
  /** In a seat there now (lib/paths/ties.ts catchUpRoute): caught up with, never asked for an introduction. */
  peer: boolean;
}
/** A company that fits the member and has a need now or a way in, over every company, never only the WARM_MAX rows. */
export interface AllCo {
  id: string;
  visible: boolean;
  /** An open role in the member's own function (any open role while they have none), and the seat's function: free facts. */
  openRole: string | null;
  row: RadarSentRow | null;
  ways: AllWay[];
}
/**
 * The same pass's whole list, best first, beside the view it was worked out for (kept and dropped with it). Only with
 * RN_WARM2 on. `fits`: every company that fits, with or without a need or a way in.
 */
const allOf = new WeakMap<WarmView, { cos: AllCo[]; fits: Set<string> }>();
export const warmAll = (v: WarmView): { cos: AllCo[]; fits: Set<string> } => allOf.get(v) ?? { cos: [], fits: new Set() };
export const warm2On = () => process.env.RN_WARM2 === "1" && pathsOn();
/**
 * Parts of the state Warm paths (and a company's way in, WAY_BLIND) never read: a commit that touched only these keeps
 * the answers worked out on the state before it (lib/table.ts carriedAcross), as the graph is kept (carryGraph).
 * scripts/test-fresh.mts reads what they read and fails when one of these is read.
 * Of `seen` and `ips` they ask only whether a member ever came (operators.ts, radar signedIn), so a member coming back
 * keeps everyone's answers too (carriedAcross `came`); someone here for the first time does not.
 */
export const WAY_BLIND: ReadonlySet<string> = new Set([
  "ledger", "held", "signals", "ips", "onceDone", "mailOut", "lockedViews", "firstOpen", "visitDays", "zones", "inbox", "alertLog", "alertPrefs", "alertWatch", "workflows", "digest",
  "schedule", "reportLog", "referralPaid", "fixLog", "signins", "signinWaits", "seatAsk", "emailGrants", "aiUsage", "aiDrafts", "workflowAi", "messageAi", "evidenceAi",
  "auditAi", "outbox", "companyNotes", "personDrafts", "money", "websites", "moves", "found", "findMisses", "integrations", "inviteJoins", "setupDrafts",
  "granola", "granolaApp", "clay", "clayApp", "clayFound", "clayCounts", "fathom", "messageReports", "leadersRun", "leadersDaily", "ownSitesJob",
  "starterJob", "claimPilot", "sentLinks", "myTemplates", "memberSignatures", "n", "at", "firstAt", "hist", "rises", "jobRuns", "spend",
]);
export const WARM_BLIND: ReadonlySet<string> = new Set([...WAY_BLIND, "follows"]);
/**
 * Who a member can reach, and their warm paths in layers, read no plan, and of the member's deals only which are won or their own (index.ts
 * wonKey, layers.ts dealsKey, asked beside this; a way in reads both: its page shows the plan):
 * Add to targets, a stage moved or a note sent on Home keeps them for the read that follows. scripts/test-fresh.mts reads what they read.
 */
export const FOUND_BLIND: ReadonlySet<string> = new Set([...WARM_BLIND, "pipeline", "routes", "routeStats"]);
useFoundBlind(FOUND_BLIND);
useLayersBlind(FOUND_BLIND);
useFactsBlind(WARM_BLIND);
// Crystal Ball days read none of these either (scripts/test-crystal-carry.mts).
useRadarBlind(WARM_BLIND);
useGoogleBlind(WARM_BLIND);
/** Of a member's Money, Warm paths and a way in depend on one thing: the companies their taps there put on Merlin, which are open to them. Asked beside WARM_BLIND. */
const madeKey = (s: State, memberId: string): string => madeInMoney(s, memberId).sort().join();
/** Each member's last Warm paths on a served state, with its commit: kept across commits it never reads. */
const warmCarry = new Room<{ ver: number; built: number; made: string; view: WarmView }>("Warm paths", 500, 24);
let warmCarried = 0;
/** Each member's last way into each company on a served state. */
const wayCarry = new Room<{ ver: number; built: number; made: string; view: WayInView }>("a company's way in", 3000, 12);
const wayMemo = new WeakMap<State, Room<WayInView>>();
let wayCarried = 0;
/** For the checks: Warm paths and ways in kept across a commit. */
export const carriedCounts = () => ({ warm: warmCarried, way: wayCarried });

/**
 * Warm paths, the one count (lib/countRules.ts): the layered number (lib/paths/layers.ts warmLayersOf) the sidebar, the
 * map, Home's tile, the weekly email and Warm Paths' headline already say, split into the companies the member can see
 * and act on now and the ones still locked. Counted from its own rows it was a second number: an open way in only at a
 * company that fit, a locked one at any company, and a fellow fractional the member is not connected with as a warm path.
 */
export function warmCountOf(layers: Pick<WarmLayers, "cos" | "counts"> & { heldTouch?: number }, visible: (id: string) => boolean, fitting: number): WarmCount {
  let locked = layers.counts.held;
  let lockedTouch = layers.heldTouch ?? 0;
  for (const [id, x] of layers.cos) {
    if (visible(id)) continue;
    locked++;
    if (x.ask) lockedTouch++;
  }
  return { companies: layers.counts.paths, open: layers.counts.paths - locked, locked, touch: layers.counts.touch ?? 0, lockedTouch, fitting };
}
/** The locked companies of that count (internal ids): the ones held from the member's own files first, then the rest. */
export function warmLockedIds(layers: Pick<WarmLayers, "cos">, heldWays: ReadonlySet<string>, visible: (id: string) => boolean, own: ReadonlySet<string>): string[] {
  const held = [...heldWays].filter((id) => !layers.cos.has(id) && !own.has(id));
  return [...held, ...[...layers.cos.keys()].filter((id) => !visible(id))];
}

/**
 * Warm paths (the new look): every company that fits the member, placed by how well it fits them
 * (up, fit of 5 with its odds as the tie-break) and how warm their best way in is (across, by its
 * band: Long shot, Good path, Warm intro). Both middle lines are placed from these companies (rank.ts splitLine), and the map
 * draws the best few of each quadrant, so the marks spread across all four; the list holds them
 * all, best first. Names follow the same rules as Your way in; a locked company is its facts.
 */
const warmKey = (m: Member, nowMs: number) => `${m.id}:${new Date(nowMs).toISOString().slice(0, 10)}:${lockedMatchesHidden() ? "h" : "s"}:${networkOn() ? "g" : "-"}`;
export function warmOf(seed: Seed, s: State, m: Member, nowMs = Date.now()): WarmView {
  const hit = warmNow(seed, s, m, nowMs);
  if (hit) return hit;
  const got = runSync(warmBuild(seed, s, m, nowMs));
  keepWarm(seed, s, m, nowMs, got);
  return got.view;
}
const warmRoom = (s: State) => {
  let per = warmMemo.get(s);
  if (!per) warmMemo.set(s, (per = new Room(null, 200, 12)));
  return per;
};
function warmNow(seed: Seed, s: State, m: Member, nowMs: number): WarmView | undefined {
  const per = warmRoom(s);
  const k = warmKey(m, nowMs);
  const hit = per.get(k);
  if (hit) return hit;
  // Worked out on an earlier state that differs only in parts Warm paths never reads (a follow, a credit): the same.
  const was = warmCarry.get(k);
  if (was && was.built === noOf(seed) && was.made === madeKey(s, m.id) && carriedAcross(was.ver, s, WARM_BLIND, { came: true })) {
    warmCarried++;
    per.set(k, was.view);
    return was.view;
  }
  return undefined;
}
function keepWarm(seed: Seed, s: State, m: Member, nowMs: number, { view, partial }: { view: WarmView; partial: boolean }): void {
  // While a connection's line of sight is still being worked out the layered number is not whole yet: not kept, so the next read has it.
  if (partial || !passesFresh(s)) return;
  const k = warmKey(m, nowMs);
  warmRoom(s).set(k, view);
  const ver = committedVersion(s);
  if (ver !== null) warmCarry.set(k, { built: noOf(seed), made: madeKey(s, m.id), ver, view });
}
/** Members' Warm paths being worked out in steps, by the state: everyone who asks for the same waits for the one run. */
const warmGoing = new WeakMap<State, Map<string, Promise<WarmView>>>();
/** warmOf for an async caller: the same answer, worked out in steps (2026-12-23: it held the thread for up to 0.6 s). */
export function warmReady(seed: Seed, s: State, m: Member, nowMs = Date.now()): Promise<WarmView> {
  const hit = warmNow(seed, s, m, nowMs);
  if (hit) return Promise.resolve(hit);
  let on = warmGoing.get(s);
  if (!on) warmGoing.set(s, (on = new Map()));
  const k = warmKey(m, nowMs);
  let run = on.get(k);
  if (!run) {
    let token: object | undefined;
    run = timed("warm:all", async () => {
      // The member's Crystal Ball first: the map reads their days at once.
      await warmCrystal(seed, s, m, nowMs).catch(() => undefined);
      token = passToken(s);
      await foundReady(seed, s, m, nowMs, true);
      return runSliced(warmBuild(seed, s, m, nowMs), "warm");
    })
      .then((got) => {
        // The passes were replaced on the way: part of it may be read from the ones before. Good for this page, not kept.
        if (passToken(s) === token) keepWarm(seed, s, m, nowMs, got);
        return got.view;
      })
      .finally(() => on!.delete(k));
    on.set(k, run);
  }
  return run;
}
function* warmBuild(seed: Seed, s: State, m: Member, nowMs: number): Steps<{ view: WarmView; partial: boolean }> {
  stepAt("base");
  const cx = cxOf(seed, s, m, nowMs);
  yield;
  stepAt("lists");
  const L = listsOf(cx);
  yield;
  stepAt("layers");
  // The one layered number, and its companies: each is a row here, so what is counted can be listed.
  const layers = yield* layersSteps(seed, s, m, nowMs);
  yield;
  stepAt("cores");
  const cores = yield* coresSteps(cx, L, layers.cos.keys(), true);
  yield;
  stepAt("fits");
  const icp = T.idealIcpOf(cx.seed, cx.s, cx.m.id);
  const traits: ReturnType<typeof fitTraits>[] = [];
  for (const c of cores) {
    if ((traits.push(fitTraits(cx, icp, c.id, !!c.name)) & 31) === 0) yield;
  }
  const fitC = traits.map((t) => t.matched);
  // Within one fit, the buying signals order them (a role open in the member's function, a fractional hired lately,
  // Crystal Ball's odds), never past the next fit up.
  const fitF = cores.map((c, i) => fitC[i] + Math.min(1, c.odds.score / 0.6 * 0.5 + (c.sig.mine ? 0.3 : c.sig.openRole ? 0.15 : 0) + (c.sig.recentHire ? 0.2 : 0)) * 0.9);
  yield;
  // The best route, as Your way in recommends it. A cold note to who decides (Write to them yourself) is the weakest way in, and says so.
  const tops = cores.map((c) => c.top ?? (c.deferred && { raw: c.deferred.raw, view: c.deferred, src: "direct" as const }));
  const wayC = tops.map((t) => wayCoarse(t?.view.est ?? null));
  const wayF = tops.map((t) => wayFine(t));
  const spFit = splitLine(fitC, fitF);
  const spWay = splitLine(wayC, wayF);
  yield;
  // The quadrants' names sit in the corners: the marks keep clear of them (up 16 to 84).
  const xs = placeAxis(wayC, wayF, spWay, { lo: [16, 44], hi: [57, 93], none: 6 });
  yield;
  const ys = placeAxis(fitC, fitF, spFit, { lo: [20, 43], hi: [57, 80] });
  yield;
  stepAt("rank");
  const mine = (s as WithRoutes).routes?.[m.id] ?? {};
  const countsAll = zeros();
  const bySource: WarmView["bySource"] = {};
  const listN = new Map<string, number>();
  let ball = 0;
  const scored = cores.map((c, i) => {
    const top = tops[i];
    const high = isHigh(spFit, fitC[i], fitF[i]);
    const warm = isHigh(spWay, wayC[i], wayF[i]);
    const zone = zoneBy(high, warm);
    countsAll[zone]++;
    if (top) bySource[top.src] = (bySource[top.src] ?? 0) + 1;
    if (c.fit.ball) ball++;
    if (c.fit.view) listN.set(c.fit.view, (listN.get(c.fit.view) ?? 0) + 1);
    return { i, id: T.pubId(c.id), zone, score: (top ? top.raw * 100 : 0) + (high ? 30 : 0) + fitF[i] * 4 + oddsIdx(c.odds.band) * 3 + (c.sig.openRole ? 4 : 0) };
  });
  // Two that tie: a seat that is going comes before one with no dates (lib/seatNow.ts).
  const undated = (i: number) => Number(!!cores[i].top?.view.nodes[1]?.undated);
  yield;
  const ranked = yield* sortSteps(scored, (a, b) => b.score - a.score || undated(a.i) - undated(b.i) || a.id.localeCompare(b.id));
  yield;
  stepAt("rows");
  const rowOf = ({ i, id, zone }: (typeof ranked)[number], rank: number): WarmRow => {
    const c = cores[i];
    const top = c.deferred ? build(cx, c.id, directDraft(cx, c.id)!, c.sig, true) : c.top;
    const visible = !!c.name;
    const p1 = top?.view.nodes[1];
    const via = !top
      ? null
      : !visible
        ? top.src === "fellow"
          ? "Through a fellow fractional"
          : top.src === "direct"
            ? "A cold note to who decides"
            : top.view.links[0]?.none ? "You have a connection to this company. Unlock to see who." : canIntroduce(top.view) ? "Someone you know can introduce you. Unlock to see who." : "You know someone to ask. Unlock to see who."
        : top.view.between === 0
          ? top.src === "direct"
            ? `A cold note to ${p1!.locked ? lc(p1!.label) : p1!.label}`
            : // How the member is connected, as it is: met or messaged ("You know"), else where the connection comes from.
              top.src === "linkedin"
              ? `${p1!.label}, from your LinkedIn`
              : top.src === "csv"
                ? `${p1!.label}, from your contacts file`
                : `You know ${p1!.label}`
          : `Through ${p1!.locked ? lc(p1!.label) : p1!.label}`;
    const people = visible
      ? c.routes
          .slice(0, ROUTES_MAX)
          .filter((r) => r.view.nodes[1] && !r.view.nodes[1].locked && !r.view.nodes[1].company && r.src !== "direct")
          .map((r) => ({ key: `p${hash(`${m.id}|${r.shape.hops[0]}`)}`, name: r.view.nodes[1].label, sub: r.view.nodes[1].sub, band: r.view.links[0].rel }))
      : [];
    const fresh = top?.view.fresh ?? null;
    return {
      id,
      name: c.name,
      facts: factsOf(seed, s, c.id),
      locked: !visible,
      fit: fitC[i],
      fitWords: traits[i].words,
      // DATA-2 (owner decision 2026-12-10): out of every part asked; the parts not on file are named (fitMissing).
      fitOf: traits[i].known ? traits[i].asked : 0,
      fitMissing: traits[i].missing,
      fitBand: traits[i].band,
      fitOrder: fitOrder(traits[i]),
      odds: c.odds.band,
      hiringNow: c.sig.mine,
      ball: c.fit.ball,
      list: c.fit.view,
      best: top ? top.view.est : null,
      way: top ? top.view.way : null,
      wayType: top ? top.view.type : null,
      level: top ? routeLevel(top.view) : null,
      band: top ? top.view.links[0].rel : null,
      src: top ? top.src : null,
      via,
      direct: !!top && top.view.between === 0,
      person: top && top.src !== "direct" && people[0] ? people[0] : null,
      people,
      fresh,
      zone,
      x: xs[i],
      y: ys[i],
      onMap: false,
      plan: !!mine[c.id],
      rank: rank + 1,
      // The best route in words (who, how the member knows them, who decides), for a company the member can see, and only
      // where the way in goes through someone (the warm list, app/post/ui3/model.ts isWarm): the same names the company's
      // way in (wayInOf) shows them, as the member may see them, never a cold note's decider for every company that fits.
      route: visible && top && top.src !== "direct" ? routeTextOf(top.view) : null,
    };
  };
  const kept: WarmRow[] = [];
  for (const r of ranked.slice(0, WARM_MAX)) {
    if ((kept.push(rowOf(r, kept.length)) & 3) === 0) yield;
  }
  yield;
  stepAt("map");
  // Warm paths, counted once over every company (lib/countRules.ts WarmCount), never only the WARM_MAX rows the list carries.
  const warmCount = warmCountOf(layers, cx.f.me.visible, cores.length);
  const lockedIds = warmLockedIds(layers, cx.f.lockedWays, cx.f.me.visible, T.memberOwnCompanyIds(seed, s, m.id));
  const on = balanced(kept, WARM_MAP_MAX);
  const counts = zeros();
  const boxOf = (r: WarmRow): [number, number, number, number] => [r.best === null ? 3 : r.x >= 50 ? 55 : 14, r.best === null ? 9 : r.x >= 50 ? 95 : 46, r.y >= 50 ? 55 : 19, r.y >= 50 ? 81 : 45];
  const placed = spreadBox(kept.filter((r) => on.has(r)).map((r) => ({ id: r.id, x: r.x, y: r.y, box: boxOf(r) })), 7.5);
  const at = new Map(placed.map((p) => [p.id, p]));
  for (const r of kept)
    if (on.has(r)) {
      r.onMap = true;
      counts[r.zone]++;
      r.x = at.get(r.id)!.x;
      r.y = at.get(r.id)!.y;
    }
  const ways = tops.map((t) => t?.view.est ?? null).filter((x): x is number => x !== null);
  const warmest = ways.length ? Math.max(...ways) : null;
  const paths = (s as State & { paths?: Record<string, { linkedin?: unknown; csv?: unknown }> }).paths?.[m.id];
  const view: WarmView = {
    on: true,
    fn: cx.fn,
    rows: kept,
    counts,
    countsAll,
    total: cores.length,
    lines: { fit: fitLineWords(spFit), way: wayLineWords(spWay) },
    warmest,
    warmestWay: warmest !== null ? wayBandOf(warmest) : null,
    // The type of that warmest route (the first with the top score): a direct one is never called a warm intro.
    warmestType: warmest !== null ? tops.find((t) => t?.view.est === warmest)?.view.type ?? null : null,
    bySource,
    own: { google: networkOn() && !!s.network?.[m.id]?.google, linkedin: !!paths?.linkedin, csv: !!paths?.csv },
    conversations: cx.convWith.size,
    directory: cx.directory.size,
    lockedWays: cx.f.lockedWays.size,
    lockedTouch: cx.f.lockedTouch.size,
    warmCount,
    lockedAt: lockedIds.slice(0, LOCKED_AT_MAX).map((id) => T.pubId(id)),
    warmAt: [...layers.cos.keys()].filter((id) => cx.f.me.visible(id)).map((id) => T.pubId(id)),
    icp: icpWords(cx, L),
    ball,
    lists: [...listN].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
  };
  yield;
  if (warm2On()) {
    // Fit as every list says it (fitBand); with no ideal client set, the member's Crystal Ball, saved view or profile.
    const fitsMe = (i: number) => (traits[i].asked ? !!traits[i].band && traits[i].band !== "Worth watching" : cores[i].fit.ball || cores[i].fit.view !== null || cores[i].fit.profile);
    const cos: AllCo[] = [];
    const fits = new Set<string>();
    for (const { i } of ranked) {
      if (!fitsMe(i)) continue;
      const c = cores[i];
      fits.add(c.id);
      const row = L.rows.get(c.id) ?? null;
      const through = c.routes.filter((b) => b.src !== "direct");
      if (!row && !c.sig.openRole && !through.length) continue;
      cos.push({ id: c.id, visible: !!c.name, openRole: c.sig.openRole, row, ways: through.map((b) => ({ id: b.view.id, contact: b.contact, member: b.member, src: b.src, raw: b.raw, decides: b.view.between === 0, there: b.there, peer: catchUpRoute(b.view) })) });
    }
    allOf.set(view, { cos, fits });
  }
  return { view, partial: layers.partial };
}

/** The member's plans, for Home's move and the pipeline's route line: the ones still going first, the nudge due first of all. */
export function planLinesOf(seed: Seed, s: State, m: Member, nowMs = Date.now()): PlanLine[] {
  const mine = (s as WithRoutes).routes?.[m.id];
  if (!mine) return [];
  const cx = cxOf(seed, s, m, nowMs);
  const L = listsOf(cx);
  const out: PlanLine[] = [];
  const tz = zoneOf(s, m.id);
  for (const [id, p] of Object.entries(mine)) {
    if (!cx.g.companies.has(id)) continue;
    const name = companyLabel(cx, id);
    if (!name) continue;
    const { all } = routesAt(cx, id, fitNum(fitOfCo(cx, L, id)));
    const v = planViewOf(p, all, nowMs);
    const r = v.current;
    if (!r) continue;
    const people = r.nodes.slice(1).map((n) => (n.locked ? lc(n.label) : n.label.split(" ")[0]));
    const st = r.steps[Math.min(p.step, p.steps) - 1];
    const actor = Plan.actorOf(r, p.step);
    const whoNow = "person" in actor ? cap(people[actor.person] ?? "them") : null;
    const waiting = st?.kind === "wait";
    const since = p.log.length ? P.shortDay(dayAt(p.log[p.log.length - 1].at, tz)) : P.shortDay(dayAt(p.at, tz));
    const marks = r.nodes.slice(1).map((_, k) => (p.step > k + 1 || v.done ? "done" : p.step === k + 1 ? "now" : "next")) as PlanLine["marks"];
    const nudgeOn = p.nudge ? P.shortDay(p.nudge) : null;
    out.push({
      company: T.pubId(id),
      name,
      short: r.short,
      via: `via ${people.join(" → ")}`,
      step: Math.min(p.step, p.steps),
      steps: p.steps,
      done: v.done,
      move: v.done ? `Meeting with ${people[people.length - 1]} booked` : waiting && p.nudge ? `Check in with ${whoNow}` : st ? st.title : r.title,
      line: v.done
        ? "Send the proposal next."
        : waiting
          ? p.nudge
            ? `You asked ${whoNow} ${daysAgo(lastSent(p) ?? p.at, nowMs)}. No reply yet.${st?.nudge ? " A short nudge is drafted." : ""}`
            : `Waiting on ${whoNow}. Merlin checks back with you on ${nudgeOn ?? P.shortDay(Plan.businessDaysAfter(Date.parse(p.log[p.log.length - 1]?.at ?? p.at), checkBack(p)))}.`
          : st?.detail ?? "",
      nudgeDue: v.nudgeDue,
      since: v.done ? `All ${p.steps} steps done` : `Step ${Math.min(p.step, p.steps)} of ${p.steps}${waiting ? ` · waiting on ${whoNow} since ${since}` : ""}`,
      next: v.done ? "Next: the proposal" : waiting ? (nudgeOn ? `Next: nudge ${whoNow}, ${nudgeOn}` : `Next: ${lcStep(st.title)}`) : `Next: ${lcStep(st?.title ?? r.title)}`,
      marks,
      now: v.done ? null : st ?? null,
      updatedAt: p.log[p.log.length - 1]?.at ?? p.at,
    });
  }
  // Still going first; a nudge due, then a nudge drafted, then the latest.
  const nudged = (x: PlanLine) => (x.nudgeDue ? 2 : x.now?.kind === "wait" && /No reply yet/.test(x.line) ? 1 : 0);
  return out.sort((a, b) => Number(a.done) - Number(b.done) || nudged(b) - nudged(a) || b.updatedAt.localeCompare(a.updatedAt));
}
const lastSent = (p: Plan.RoutePlan) => {
  for (let k = p.log.length - 1; k >= 0; k--) if (p.log[k].k === "sent") return p.log[k].at;
  return null;
};
const daysAgo = (at: string, nowMs: number) => {
  const d = Math.max(0, Math.round((nowMs - Date.parse(at)) / DAY));
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

/* ---------- what the member does: go, a step's answer, switch ---------- */

export type WayOp = { do: "go"; route: string } | { do: "step"; step: number; answer: Plan.StepOp; /** From Warm paths (RN_WARM2): follow up in a week. */ week?: boolean } | { do: "drop" };

/** Public id to internal id, one short pair a company ever read: never larger than the table. */
const internals = new Map<string, string>();
const internalOf = (seed: Seed, s: State, pub: unknown): string | null => {
  const p = typeof pub === "string" ? pub.slice(0, 80) : "";
  if (!p) return null;
  const { companies } = T.graph(seed, s);
  // A company's public id never changes (lib/table.ts pubId), so the one found before is it, while it is on the table. Home asks
  // for 25 at once: walking the whole table for each was a third of its answer.
  const was = internals.get(p);
  if (was !== undefined && companies.has(was)) return was;
  for (const id of companies.keys()) {
    const x = T.pubId(id);
    internals.set(x, id);
    if (x === p) return id;
  }
  return null;
};

/**
 * Do one thing on the member's plan at a company, and answer with the page as it is after it. The
 * routes are worked out from the committed state before the write (the page's ids are checked
 * against them, never trusted), and the write is one T.mutate. Go with creates or updates the
 * company's pipeline deal with the route on it (lib/pipeline.ts routeEntry: a new one waits at To
 * reach out until the first step goes out). A step's answer is
 * recorded with its outcome, and the outcome counted anonymously (State.routeStats). The member's
 * ask through a drafted note goes into the pipeline as the existing rule has it (a note used is
 * Sent); a message or an invite on Merlin moves it when it goes out. Nothing is sent from here.
 */
export async function wayAct(token: string | null, pub: unknown, op: WayOp, nowMs = Date.now()): Promise<{ view: WayInView; message: string }> {
  if (!pathsOn()) throw new ActionError("Warm Paths isn't available yet.");
  const w = await who(token);
  if (!w) throw new ActionError("You're signed out. Sign in again.");
  const id = internalOf(w.seed, w.s, pub);
  if (!id) throw new ActionError("That company isn't on Merlin anymore.");
  const cx = cxOf(w.seed, w.s, w.m, nowMs);
  if (!cx.f.me.visible(id)) throw new ActionError("Open this company first. Then you can pick a route.");
  const L = listsOf(cx);
  const { all } = routesAt(cx, id, fitNum(fitOfCo(cx, L, id)));
  const byId = new Map(all.map((b) => [b.view.id, b]));
  const next = (not: string[]) => all.find((b) => !not.includes(b.view.id)) ?? null;
  let message = "";
  await T.mutate((s) => {
    const mine = (plans(s)[w.m.id] ??= {});
    const had = mine[id];
    const stats = ((s as WithRoutes).routeStats ??= {});
    if (op.do === "go") {
      const r = byId.get(String(op.route ?? ""));
      if (!r) throw new ActionError("That route is gone. These are your routes now.");
      if (!had && Object.keys(mine).length >= Plan.PLAN_LIMITS.plans) throw new ActionError(`That's ${Plan.PLAN_LIMITS.plans} plans, the most at once. Drop one you're done with first.`);
      const b = next([r.view.id]);
      const res = Plan.go(had, r.shape, b?.view.id ?? null, nowMs);
      mine[id] = res.plan;
      const log = ((s.pipeline ??= {})[w.m.id] ??= P.emptyPipeline());
      // A new deal waits at Target until the first step goes out (lib/pipeline.ts routeEntry); an open one takes the route.
      const deal = P.routeEntry(log, { id: `pl${randomBytes(8).toString("hex")}`, companyId: id, channel: r.act.kind === "message" ? "merlin" : r.view.between === 0 ? "email" : "intro", source: "record", nowMs }).entry;
      const where = deal.stage === "reach" ? "It's in your pipeline as a target." : "It's on your deal in your pipeline.";
      message = res.switched ? `Switched to ${r.view.short}. Step 1: ${lc(r.view.steps[0].title)}.` : res.changed ? `Going with ${r.view.short}. ${where} Nothing is sent until you send it.` : `You're on ${r.view.short}.`;
      return;
    }
    if (op.do === "drop") {
      if (had) delete mine[id];
      if (!Object.keys(mine).length) delete plans(s)[w.m.id];
      message = "The plan is gone, but the deal is still in your pipeline.";
      return;
    }
    if (!had) throw new ActionError("Pick a route first.");
    const r = byId.get(had.route);
    if (!r) throw new ActionError("The people on this route changed. Pick a route again.");
    if (!Plan.isStepOp(op.answer)) throw new ActionError("That didn't go through. Refresh the page and try again.");
    const at = had.step;
    if (op.answer === "sent") {
      if (op.week && warm2On()) had.week = true;
      else delete had.week;
    }
    const res = Plan.answer(had, r.view, op.answer, Math.round(Number(op.step)), nowMs);
    if (!res.ok) throw new ActionError(res.refused ?? "That didn't go through.");
    if (res.outcome) {
      const link = r.view.links[Math.min(r.view.links.length - 1, Math.max(0, at - 1))]?.band ?? null;
      Plan.countOutcome(stats, Plan.statKey({ between: r.view.between, link, decides: r.view.decides, est: had.est }), res.outcome);
    }
    // The member's own ask went out (their click: the drafted note opened, or their message or invite on Merlin): the deal is Sent, the pipeline's own rule.
    if (op.answer === "sent") {
      const log = ((s.pipeline ??= {})[w.m.id] ??= P.emptyPipeline());
      const src = r.srcs[0] ?? [];
      const person = r.view.nodes[1];
      const channel: P.Channel = r.act.kind === "message" || r.act.kind === "invite" ? "merlin" : !asksFirst(r.view) ? "email" : "intro";
      const to = person.locked || person.company ? {} : { name: person.label, ...(src.includes("google") ? { google: true } : {}) };
      const plId = () => `pl${randomBytes(8).toString("hex")}`;
      // Someone in between was asked for an intro (never one caught up with or greeted: they were asked for nothing): the deal is Sent and waits on them, with nobody at the company written to (lib/pipeline.ts askIntro).
      const { entry } = asksFirst(r.view) ? P.askIntro(log, { introId: plId(), entryId: plId(), companyId: id, introducer: to, source: "record", nowMs }) : P.openEntry(log, { id: plId(), companyId: id, channel, to, source: "record", via: r.act.kind === "note" ? "note" : "message", nowMs });
      if (had.week) P.weekOn(entry, nowMs);
    }
    if (res.planB) {
      const b = had.planB ? byId.get(had.planB) ?? null : next([had.route]);
      const after = b ? next([had.route, b.view.id]) : null;
      if (Plan.takePlanB(had, b?.shape ?? null, after?.view.id ?? null, nowMs)) message = `Plan B: ${b!.view.short}. Go with it when you're ready.`;
      else message = "Pick another route, or ask a peer who knows them.";
      return;
    }
    message =
      op.answer === "sent"
        ? `Step ${at} done. Merlin checks back with you on ${P.shortDay(Plan.businessDaysAfter(nowMs, checkBack(had)))}.`
        : op.answer === "noreply"
          ? // Said as drafted only when the step carries one: with nothing on file to say, or to a peer, there is only the reminder.
            r.view.steps[at - 1]?.nudge
            ? `Merlin drafted a short nudge for you to send on ${P.shortDay(had.nudge!)}, and reminds you then.`
            : `Merlin reminds you to follow up on ${P.shortDay(had.nudge!)}.`
          : op.answer === "nudged"
            ? "Nudge logged."
            : op.answer === "booked"
              ? "Your deal moves to Meeting when it's on your calendar."
              : `Step ${at} done.`;
  });
  const w2 = (await who(token))!;
  return { view: wayInOf(w2.seed, w2.s, w2.m, id, nowMs), message };
}

/* ---------- for the route ---------- */

/** GET /api/paths?way=<public id>. { on: false } with RN_PATHS off; null signed out; { none: true } for no such company. */
export async function wayIn(token: string | null, pub: unknown, nowMs = Date.now()): Promise<WayInView | { on: false } | { none: true } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  const id = internalOf(w.seed, w.s, pub);
  if (!id) return { none: true };
  // A copy: the kept answer is shared (wayInOf), and the peers' count is this read's own.
  const v = { ...wayInOf(w.seed, w.s, w.m, id, nowMs) };
  // How many peers serve companies like this one (Refer it to a fractional's own picks): a count only.
  if (!v.locked)
    try {
      const picks = await peerPicks(token, v.id, null);
      v.peers = picks?.picks.length ?? 0;
    } catch {
      /* peers off: no count */
    }
  return v;
}

/** GET /api/paths?map=1. */
export async function getInView(token: string | null, nowMs = Date.now()): Promise<GetInView | { on: false } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  // The one warm-paths number in layers (lib/paths/layers.ts), five numbers: the map's rows stay as they are.
  return { ...getInOf(w.seed, w.s, w.m, nowMs), layers: warmLayersOf(w.seed, w.s, w.m, nowMs).counts };
}

/** GET /api/paths?warm=1. */
export async function warmView(token: string | null, nowMs = Date.now()): Promise<WarmView | { on: false } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  return warmReady(w.seed, w.s, w.m, nowMs);
}

/** GET /api/paths?plans=1. */
export async function planLines(token: string | null, nowMs = Date.now()): Promise<{ plans: PlanLine[] } | { on: false } | null> {
  if (!pathsOn()) return { on: false };
  const w = await who(token);
  if (!w) return null;
  return { plans: planLinesOf(w.seed, w.s, w.m, nowMs) };
}

export { internalOf as companyInternalOf };
export type { PathBand };
