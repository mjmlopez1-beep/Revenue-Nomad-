/**
 * The one answer to "why this company, for this member, now" (lib/picks/types.ts). Opportunities, Home, Crystal Ball, the emails,
 * Slack and the connector all read it. Server only: it reads the committed state and changes nothing.
 *
 *   A whole pick has all six parts. Order: the company takes outside help (a wish fact), then the member's own proof (the same work,
 *   then close to it, then a past client like it, then the buyer they sell to), then somebody they know before a cold email, then the
 *   newest change. No score and no percentage.
 *
 *   Every other company has a count of its parts, and nothing more is ever said of it because of this.
 */
import { closestCases } from "../evidence/closest";
import { wantsHelp, type HelpKind } from "../helpKind";
import { newsOn } from "../news/types";
import { KNOWN_DAYS, type LeadersRecord } from "../leaders/types";
import { historyOn, type PastFact } from "../past/types";
import { entryAt, pipelineHidden } from "../pipeline";
import { hasEmail } from "../starter/store";
import { functionFor } from "../notify";
import { icpIsEmpty, inIcp, profileOf, type RadarProfile } from "../radar/match";
import { isOut } from "../radar/out";
import { SIZE_BANDS } from "../radar/predict";
import { asOfOf, companyFacts, passToken, waveCtxSteps } from "../radar/signals";
import { runSliced, STEP_EVERY } from "../radar/steps";
import type { Steps } from "../stepping";
import { warmPathAt } from "../paths/ways";
import { loadSeed, loadState, memberByToken, needFor, storyProofOf, tableInternals as T, type Member, type Seed, type State } from "../table";
import type { MemberProof } from "../outreachStory";
import { OLD_POSTING_DAYS, factsCtx, factsOf, type CoFacts, type FactsCtx } from "./facts";
import { factSign, pickSign, type MayName } from "./say";
import type { RadarSigView } from "../radar/types";
import { ANSWERS_TO, PICK_ROWS, secondSigns } from "./rows";
import type { Moment, NearRead, PartKey, PickFact, PickRead, PickRow, WhyLevel, Wish } from "./types";

const DAY = 86_400_000;
const ageOf = (on: string, nowMs: number) => (nowMs - Date.parse(`${on.slice(0, 10)}T00:00:00Z`)) / DAY;

/* ---------- the moment ---------- */

const SECOND = new Map(PICK_ROWS.map((r) => [r.id, new Set(secondSigns(r))]));
const ROWS_OF = Map.groupBy(PICK_ROWS, (r) => r.fn);
const apart = (a: PickFact, b: PickFact) => a !== b && !a.src.some((x) => b.src.includes(x));

/** One row at one company: its newest two changes that share no record, or null. */
export function rowHolds(row: PickRow, co: Pick<CoFacts, "facts" | "know">, nowMs: number): Moment | null {
  const firsts = co.facts.filter((f) => !f.state && row.first.includes(f.k));
  if (!firsts.length) return null;
  const states = row.state.length ? co.facts.filter((f) => f.state && row.state.some((x) => f.k === `${x}:${row.fn}`)) : [];
  if (row.state.length && !states.length) return null;
  const know = co.know(row.fn).s;
  const kinds: readonly HelpKind[] = know === "none" ? row.open : know === "unknown" ? [] : row.led;
  // Read: nobody has looked at who leads it. The moment stands, the kind of help is not known yet.
  if (know !== "unknown" && !kinds.length) return null;
  const may = SECOND.get(row.id)!;
  let best: Moment | null = null;
  for (const a of firsts) {
    // What a release says of its own work (lib/news/proof.ts) goes with that release, and with no other.
    if (row.state.includes("worked") && !states.some((x) => x.src.some((y) => a.src.includes(y)))) continue;
    for (const b of co.facts) {
      if (b.state || !may.has(b.k) || !apart(a, b)) continue;
      const on = a.on > b.on ? a.on : b.on;
      if (ageOf(on, nowMs) > row.days) continue;
      if (!best || on > best.on) best = { row, a, b, on, kinds };
    }
  }
  return best;
}
/** The newest moment at a company for a function, or null. */
export function momentFor(fn: string, co: Pick<CoFacts, "facts" | "know">, nowMs: number, wants?: readonly HelpKind[]): Moment | null {
  let best: Moment | null = null;
  for (const row of ROWS_OF.get(fn) ?? []) {
    const m = rowHolds(row, co, nowMs);
    if (!m || (m.kinds.length && !wantsHelp({ kinds: m.kinds, why: "new-leader" }, wants))) continue;
    // One that says who it is for before one that can't, then the newest.
    if (!best || Number(m.kinds.length > 0) - Number(best.kinds.length > 0) > 0 || (m.kinds.length > 0 === best.kinds.length > 0 && m.on > best.on)) best = m;
  }
  return best;
}
/** The change is one that a row of the function reads, and still new enough for it. */
const counts = (fn: string, f: PickFact, nowMs: number): boolean =>
  !f.state && (ROWS_OF.get(fn) ?? []).some((r) => ageOf(f.on, nowMs) <= r.days && (r.first.includes(f.k) || SECOND.get(r.id)!.has(f.k)));
/** One change that a row starts with, still waiting for its second. */
export const halfFor = (fn: string, co: Pick<CoFacts, "facts" | "know">, nowMs: number): boolean => co.facts.some((f) => counts(fn, f, nowMs));

/** Changes that are for every function: beside another they count, alone they say nothing of this one. So does a job in another function. */
const NEVER_ALONE = /^(?:raise|raise-2|owner|joined)$/;
const OTHER_JOB = /^(?:job|first|surge|hiring|managers):/;
/** What happened there that says something for the function, newest first, each from a record of its own. */
export function newsOfFn(fn: string, co: Pick<CoFacts, "facts" | "know">, nowMs: number): PickFact[] {
  const out: PickFact[] = [];
  for (const f of co.facts.filter((x) => counts(fn, x, nowMs)).sort((a, b) => b.on.localeCompare(a.on))) if (out.every((x) => apart(x, f))) out.push(f);
  return out.some((f) => !NEVER_ALONE.test(f.k) && !(OTHER_JOB.test(f.k) && f.fn !== fn)) ? out : [];
}
/**
 * Where a company stands in every list of companies to go after (Opportunities, Home, find_clients): whole picks best first, then two
 * dated changes, then one, then what is only true of it. Between equals, the one with more of the six parts. Higher is first, and it is
 * never shown. `whole`: its place among the whole picks, from the last. `changes`: how many dated changes a row there can name.
 */
export const placeOf = (x: { whole?: number; changes: number; parts: number }): number => (x.whole ? 100 + x.whole : Math.min(2, x.changes) * 10 + Math.min(9, x.parts));

/* ---------- the other parts ---------- */

/** The leader to write to: the first the row asks for that a team page showed in the last KNOWN_DAYS, by name. `off`: a name nobody may see. */
export function personAt(rec: LeadersRecord | null | undefined, who: readonly string[], nowMs: number, off?: (name: string) => boolean): { fn: string; title: string; name: string } | null {
  for (const fn of who) {
    const l = fn === "Executive" ? rec?.top : rec?.functions?.[fn];
    if (!l?.name || l.california || off?.(l.name) || l.kind !== "full-time" || !(ageOf(l.seenAt, nowMs) <= KNOWN_DAYS)) continue;
    return { fn, title: l.title ?? fn, name: l.name };
  }
  return null;
}

/** The member's side, worked out once for all companies. */
export interface Side {
  p: RadarProfile;
  proof: MemberProof;
  /** The industries their own clients sell to, by how many. */
  buyers: ReadonlySet<string>;
}
export const many = (v: string | null | undefined) => (v ?? "").split("; ").filter(Boolean);
export const nearSize = (a: string | null | undefined, b: string | null | undefined) => {
  const x = SIZE_BANDS.indexOf(a ?? "");
  const y = SIZE_BANDS.indexOf(b ?? "");
  return x >= 0 && y >= 0 && Math.abs(x - y) <= 1;
};
/**
 * Why them: a case with a result about the same work, then a past client like it (the same industry and near its size, in the member's
 * own function), then a company that sells to a buyer their clients sell to. An industry alone is no proof.
 */
export const whyFor = (...x: Parameters<typeof proofFor>): WhyLevel | null => proofFor(...x)?.level ?? null;
/** The same, with the case it rests on. */
export function proofFor(side: Pick<Side, "p" | "proof" | "buyers">, co: { industry: string | null; employees: string | null; revenue: string | null; motion: string | null; sellsTo: string | null }, row: PickRow | null, opens: readonly string[]): { level: WhyLevel; c?: MemberProof["cases"][number] } | null {
  const best = closestCases(side.proof.cases.map((c) => ({ ...c, strict: true as const })), {
    industry: co.industry, size: co.employees, revenue: co.revenue, motion: co.motion,
    founderLed: row?.sit === "FOUND" && row.fn === "Sales",
    reasons: row?.problem ? [row.problem] : [],
    openFns: [...opens],
  })[0];
  if (best) return { level: best.label === "Same" ? "same" : "close", c: best.c };
  if (side.proof.seats.some((x) => x.fn === side.p.fn && !!x.industry && x.industry === co.industry && nearSize(x.size, co.employees))) return { level: "client" };
  return many(co.sellsTo).some((x) => side.buyers.has(x)) ? { level: "buyer" } : null;
}

export interface PickEngine {
  c: FactsCtx;
  /** A company's facts, read once. */
  at: (companyId: string) => CoFacts;
}
const engines = new WeakMap<object, Map<number, Promise<PickEngine>>>();
/** What every member's picks read, once for the hour and for as long as nothing it reads has changed. */
export async function pickEngine(seed: Seed, s: State, nowMs: number): Promise<PickEngine> {
  const token = passToken(s);
  let per = engines.get(token);
  if (!per) engines.set(token, (per = new Map()));
  const asOf = asOfOf(nowMs);
  let e = per.get(asOf);
  if (!e) {
    per.clear();
    per.set(asOf, (e = make(seed, s, nowMs)));
    e.catch(() => per!.delete(asOf));
  }
  return e;
}
async function make(seed: Seed, s: State, nowMs: number): Promise<PickEngine> {
  let past: Map<string, PastFact[]> | undefined;
  if (historyOn()) {
    past = new Map();
    const { eachPast } = await import("../past/store");
    await eachPast((id, co) => {
      const xs = [...co.facts.values()].filter((f) => (f.k === "price" || f.k === "menu" || f.k === "soft") && !f.b && ageOf(f.f, nowMs) <= 180);
      if (xs.length) past!.set(id, xs);
    }).catch((err) => console.error("history not read for the picks", err));
  }
  const c = factsCtx(await runSliced(waveCtxSteps(seed, s, nowMs), "picks.read"), past);
  const kept = new Map<string, CoFacts>();
  return {
    c,
    at: (id) => {
      let f = kept.get(id);
      if (!f) kept.set(id, (f = factsOf(c, id)));
      return f;
    },
  };
}

function sideOf(seed: Seed, s: State, m: Member, nowMs: number, g: FactsCtx["g"]): Side {
  const p = profileOf(seed, s, m.id, functionFor(s, m), { suggest: false });
  const buyers = new Set([...(p.clients ?? [])].flatMap((id) => many(g.companies.get(id) ? T.live(g.companies.get(id)!, s, "sellsTo") : null)));
  return { p, proof: storyProofOf(seed, s, m.id, nowMs), buyers };
}

/** Their closest proof at a company. */
export function proofAt(e: PickEngine, side: Side, fn: string, companyId: string, moment: Moment | null): ReturnType<typeof proofFor> {
  const { s, g } = e.c;
  const facts = companyFacts(g, s, companyId);
  if (!facts) return null;
  const node = g.companies.get(companyId);
  const live = (f: string) => (node ? T.live(node, s, f) : null);
  const opens = e.at(companyId).facts.some((f) => f.k === `job:${fn}` || f.k === `leader-job:${fn}`) ? [fn] : [];
  return proofFor(side, { industry: facts.industry, employees: facts.employees, revenue: facts.revenue, motion: live("motion"), sellsTo: live("sellsTo") }, moment?.row ?? null, opens);
}
/** One company's six parts for one member. `warm`: somebody they know there. */
export function readPick(e: PickEngine, side: Side, fn: string, companyId: string, warm: boolean): PickRead {
  const { s, nowMs, g } = e.c;
  const co = e.at(companyId);
  const facts = companyFacts(g, s, companyId);
  const moment = momentFor(fn, co, nowMs, side.p.wants);
  const know = co.know(fn).s;
  const rec = s.leaders?.[companyId];
  // Someone of their own leading it is the one beside whom the work is. A new leader is the one who brings help in.
  const boss = moment && [moment.a, moment.b].find((f) => f.k.startsWith("boss:"))?.fn;
  const who = [...new Set([...(boss ? [boss] : []), ...(know === "full-time" ? [fn] : []), ...(moment?.row.who ?? ANSWERS_TO[fn] ?? ["Executive"])])];
  const person = personAt(rec, who, nowMs, (name) => g.hidden.has(T.leaderPersonId(companyId, name)));
  const mail = person ? g.contacts.get(T.leaderPersonId(companyId, person.name)) : undefined;
  const way = warm ? "know" : person && ((mail && hasEmail(mail, s)) || s.values[`${T.leaderPersonId(companyId, person.name)}.email`]?.status === "live") ? "email" : null;
  const why = proofAt(e, side, fn, companyId, moment)?.level ?? null;
  const has: PartKey[] = [];
  if (facts && !icpIsEmpty(side.p.icp) && inIcp(side.p.icp, facts)) has.push("fit");
  if (moment) has.push("moment");
  if (moment?.kinds.length) has.push("work");
  if (why) has.push("why");
  if (person) has.push("person");
  if (way) has.push("way");
  const wish: Wish[] = [];
  if (co.asked) wish.push("asked");
  if (e.c.hiredFns(companyId).length) wish.push("hired");
  if (co.facts.some((f) => f.k === `search:${fn}` || (f.k === `gone:${fn}` && ageOf(f.on, nowMs) >= 60))) wish.push("long");
  if (facts?.employees && SIZE_BANDS.indexOf(facts.employees) <= 1) wish.push("small");
  return { companyId, has, moment, why, person: person ? { fn: person.fn, title: person.title, id: T.leaderPersonId(companyId, person.name) } : null, way, wish };
}

const WHY_RANK: Record<WhyLevel, number> = { same: 0, close: 1, client: 2, buyer: 3 };
/** The order of whole picks. */
export function pickOrder(a: PickRead, b: PickRead): number {
  return (
    Number(b.wish.length > 0) - Number(a.wish.length > 0) ||
    (a.why ? WHY_RANK[a.why] : 9) - (b.why ? WHY_RANK[b.why] : 9) ||
    Number(b.way === "know") - Number(a.way === "know") ||
    (b.moment?.on ?? "").localeCompare(a.moment?.on ?? "") ||
    (a.companyId < b.companyId ? -1 : a.companyId > b.companyId ? 1 : 0)
  );
}

/** The company is not one to suggest to them: their own, left out, put off or in their pipeline already. */
export function awayFor(s: State, memberId: string, p: Pick<RadarProfile, "clients">, nowMs: number): (companyId: string, newest?: string | null) => boolean {
  const out = s.radar?.members?.[memberId]?.out ?? {};
  const snoozed = s.moves?.[memberId]?.snoozed ?? {};
  const log = s.pipeline?.[memberId];
  const hidden = pipelineHidden(log, nowMs);
  return (id, newest) => !!p.clients?.has(id) || isOut(out[id], newest ? Date.parse(newest) : null) || Date.parse(snoozed[id] ?? "") > nowMs || hidden.has(id) || (!!log && !!entryAt(log, id));
}

/* ---------- one member's picks ---------- */

export interface MemberPicks {
  fn: string;
  /** Whole picks, best first. */
  whole: PickRead[];
  /** One read away: the moment and their proof are there and nobody has looked at who leads it, or one part is missing (lib/picks/near.ts). */
  near: { read: PickRead; needs: NearRead }[];
  /** How many parts each company that fits them has, by company: it orders a list and is never shown. */
  count: ReadonlyMap<string, number>;
  /** Companies with a leader's role in their function open to a fractional, by the day it was posted. */
  roles: ReadonlyMap<string, string>;
  /** A company's parts, any company: the count orders a list and is never shown. */
  parts: (companyId: string) => PickRead;
  /** What the admin's page (lib/picks/dry.ts) says more of: the member's side, and whether a company is not one to suggest to them. */
  side: Side;
  away: (companyId: string) => boolean;
  e: PickEngine;
}
/** Picks looked at for a way in at most, best first: each one asks the member's own network. */
export const PICKS_WAYS_MAX = 400;

export async function picksOf(seed: Seed, s: State, m: Member, nowMs = Date.now(), o: { ways?: boolean } = {}): Promise<MemberPicks | null> {
  const fn0 = functionFor(s, m);
  if (!fn0 || fn0 === "Other") return null;
  const fn = fn0;
  const e = await pickEngine(seed, s, nowMs);
  const { g, firms } = e.c;
  const side = sideOf(seed, s, m, nowMs, g);
  const away = awayFor(s, m.id, side.p, nowMs);
  let known = new Set<string>();
  const kept = new Map<string, PickRead>();
  const parts = (id: string) => {
    let r = kept.get(id);
    if (!r) kept.set(id, (r = readPick(e, side, fn, id, known.has(id))));
    return r;
  };
  const count = new Map<string, number>();
  const fits = (id: string) => ((f) => !!f && !icpIsEmpty(side.p.icp) && inIcp(side.p.icp, f))(companyFacts(g, s, id));
  const maybe = await runSliced(
    (function* (): Steps<PickRead[]> {
      const xs: PickRead[] = [];
      let n = 0;
      for (const id of g.companies.keys()) {
        if ((++n & STEP_EVERY) === 0) yield;
        if (firms.has(id)) continue;
        if (!fits(id)) continue;
        const co = e.at(id);
        const r = parts(id);
        count.set(id, r.has.length);
        if ((r.has.length < 4 && !told(r)) || !halfFor(fn, co, e.c.nowMs) || away(id, r.moment?.on ?? newestOf(co))) continue;
        xs.push(r);
      }
      return xs.sort((a, b) => b.has.length - a.has.length || pickOrder(a, b));
    })(),
    "picks.member",
  );
  if (o.ways !== false) {
    known = await warm(seed, s, m, maybe.slice(0, PICKS_WAYS_MAX).map((r) => r.companyId), nowMs);
    for (const id of known) kept.delete(id);
  }
  const all = maybe.map((r) => parts(r.companyId));
  for (const r of all) count.set(r.companyId, r.has.length);
  const whole = all.filter((r) => r.has.length === 6).sort(pickOrder);
  const near = all
    .filter((r) => r.has.length < 6 && (r.has.length === 5 || told(r)))
    .sort((a, b) => Number(!!b.moment) - Number(!!a.moment) || pickOrder(a, b))
    .flatMap((r) => ((needs) => (needs ? [{ read: r, needs }] : []))(needsOf(r, e.at(r.companyId))));
  return { fn, whole, near, count, parts, side, roles: T.openLeadRoles(seed, s, fn), away: (id) => away(id, parts(id).moment?.on ?? newestOf(e.at(id))), e };
}
/** The moment and why them: a team page says who leads it, whom to write to and so how, all at once. */
const told = (r: PickRead) => !!r.moment && !!r.why;
const newestOf = (co: CoFacts) => co.facts.filter((f) => !f.state).map((f) => f.on).sort().pop() ?? null;
/** The read that would tell the part that is missing. The member's own proof is theirs to add: no read tells it. */
function needsOf(r: PickRead, co: CoFacts): NearRead | null {
  if (!r.has.includes("why") || !r.has.includes("fit")) return null;
  if (!r.has.includes("moment")) return !co.jobs ? "jobs" : newsOn() ? "news" : "site";
  if (!r.has.includes("work") || !r.has.includes("person")) return "team";
  return r.has.includes("way") ? null : "email";
}
async function warm(seed: Seed, s: State, m: Member, ids: string[], nowMs: number): Promise<Set<string>> {
  if (!ids.length) return new Set();
  try {
    return await runSliced(warmPathAt(seed, s, m, ids, nowMs), "picks.warm");
  } catch (err) {
    console.error("ways in not read for the picks", err);
    return new Set();
  }
}

/** The line a whole pick has for this member (say.ts), naming only what they can see. */
export function signOf(x: { m: Member; s: State; seed: Seed; picks: MemberPicks }, r: PickRead, nowMs: number): RadarSigView | null {
  return r.moment ? pickSign(x.picks.e.c, r.companyId, r.moment, mayName(x, r.companyId), nowMs) : null;
}
type Got = { m: Member; s: State; seed: Seed; picks: MemberPicks };
const mayName = (x: Got, companyId: string): MayName => ({
  locked: T.lockedTo(x.seed, x.s, x.m, companyId),
  company: (id) => ((n) => (n && !T.lockedTo(x.seed, x.s, x.m, id) ? T.live(n, x.s, "name") : null))(x.picks.e.c.g.companies.get(id)),
  investor: (id) => (x.picks.side.p.investors?.has(id) ? x.s.investors?.firms?.[id]?.name ?? null : null),
});
/** The newest change there that has a line of its own, for a company that is no whole pick. Null: none happened, or none has a line. */
export const changeSaid = (x: Got, companyId: string, nowMs: number): RadarSigView | null => {
  const all = newsOfFn(x.picks.fn, x.picks.e.at(companyId), nowMs);
  return all.length ? factSign(x.picks.e.c, companyId, all.filter((f) => !NEVER_ALONE.test(f.k)), mayName(x, companyId), nowMs) : null;
};
const twosKept = new WeakMap<MemberPicks, [string, RadarSigView][]>();
const onesKept = new WeakMap<MemberPicks, [string, RadarSigView][]>();
/** Companies that are no whole pick where two things happened, and the line for one of them, best first: in every list, whatever day it was. None they put away. */
export const twoChanges = (x: Got, nowMs: number): [string, RadarSigView][] => changedAt(x, nowMs, twosKept, (n) => n >= 2);
/** Fewer companies than this in a member's list, and it is filled up to it. */
export const SHORT_LIST_MAX = 5;
/** Where one thing happened, best first: read only to fill a list of fewer than SHORT_LIST_MAX (owner's rule: a few always stand out). */
export const fillWith = (x: Got, nowMs: number, have: number, skip: (companyId: string) => boolean): [string, RadarSigView][] =>
  have >= SHORT_LIST_MAX ? [] : changedAt(x, nowMs, onesKept, (n) => n === 1).filter(([id]) => !skip(id)).slice(0, SHORT_LIST_MAX - have);
function changedAt(x: Got, nowMs: number, keep: WeakMap<MemberPicks, [string, RadarSigView][]>, many: (n: number) => boolean): [string, RadarSigView][] {
  let v = keep.get(x.picks);
  if (v) return v;
  const whole = new Set(x.picks.whole.map((r) => r.companyId));
  const out: { id: string; g: RadarSigView; at: number }[] = [];
  for (const id of x.picks.count.keys()) {
    if (whole.has(id) || !many(newsOfFn(x.picks.fn, x.picks.e.at(id), nowMs).length) || x.picks.away(id)) continue;
    const g = changeSaid(x, id, nowMs);
    if (g) out.push({ id, g, at: placeAt(x, id, true, nowMs) });
  }
  keep.set(x.picks, (v = out.sort((a, b) => b.at - a.at || (b.g.at ?? "").localeCompare(a.g.at ?? "") || (a.id < b.id ? -1 : 1)).map((y) => [y.id, y.g])));
  return v;
}
/**
 * placeOf for one company of this member's: 0 for one outside their ideal client. `dated`: the row has a dated sign from Crystal Ball. A
 * change with no line anywhere is no reason a row can give, so it doesn't lift one.
 */
export function placeAt(x: Got, companyId: string, dated: boolean, nowMs: number): number {
  const parts = x.picks.count.get(companyId);
  if (parts === undefined) return 0;
  const k = x.picks.whole.findIndex((r) => r.companyId === companyId);
  if (k >= 0) return placeOf({ whole: x.picks.whole.length - k, changes: 2, parts });
  const role = x.picks.roles.get(companyId);
  const open = !!role && ageOf(role, nowMs) <= OLD_POSTING_DAYS;
  const n = newsOfFn(x.picks.fn, x.picks.e.at(companyId), nowMs).length;
  return placeOf({ changes: dated || open || (n && changeSaid(x, companyId, nowMs)) ? Math.max(1, n + Number(open)) : 0, parts });
}

const memberKept = new WeakMap<State, Map<string, Promise<MemberPicks | null>>>();
/** The signed-in member's picks, by the committed state: null while RN_NEED is off for them. */
export async function picksFor(token: string | null, nowMs = Date.now()): Promise<{ m: Member; s: State; seed: Seed; picks: MemberPicks } | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m || !needFor(seed, s, m)) return null;
  let per = memberKept.get(s);
  if (!per) memberKept.set(s, (per = new Map()));
  const k = `${m.id}|${asOfOf(nowMs)}`;
  let p = per.get(k);
  if (!p) {
    if (per.size > 500) per.clear();
    per.set(k, (p = picksOf(seed, s, m, nowMs)));
    p.catch(() => per!.delete(k));
  }
  const picks = await p;
  return picks ? { m, s, seed, picks } : null;
}
