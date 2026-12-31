/**
 * What Merlin knows that a way in can go through (World, lib/paths/find.ts), built from the
 * table once per state: every named seat with its dates and the person it belongs to (one person
 * across companies through Merlin's own links, lib/table.ts personIndex: a member's seats, then the
 * private person key of a seat holder's seats, which never leaves this file's caller), the people
 * on file at each company (leaders, decision makers, who hired for a seat), and the operators
 * (lib/paths/operators.ts).
 *
 * Shared facts only: nothing here comes from any member's own contacts, so no member's network
 * ever changes what another member's paths are built from.
 */
import { carriedAcross, committedVersion, fractionalInternals as F, stateUnder, tableInternals as T, type Seed, type State } from "../table";
import { directorySteps, type Directory } from "../google/compute";
import { runSync, STEP_EVERY, together, type Steps } from "../stepping";
import { runSliced } from "../radar/steps";
import { monthIdx, type WCompany, type WLeader, type WPerson, type WSeat, type World } from "./find";
import { isSmall } from "./evidence";
import { goingNow, ranksNow, statedNow, undatedSeat } from "../seatNow";
import { nameCo, personKey, slugOf } from "./match";
import { operatorsOf } from "./operators";
import { californian, recordCalifornian } from "../california";

const memo = new WeakMap<State, { month: number; w: World }>();
/**
 * Parts of the state the world never reads (it reads the graph, facts on file, members and their profiles): a member's own
 * deals and moves above all, which change on every tap on Home (Add to pipeline, Undo, Not now, a note sent). A commit that
 * touched only these keeps the world, instead of working every seat and leader out again for the next read.
 * scripts/test-home-loop.mts reads what it reads and fails when one of these is.
 */
export const WORLD_BLIND: ReadonlySet<string> = new Set([
  "pipeline", "routes", "routeStats", "moves", "ledger", "follows", "signals", "inbox", "personDrafts", "companyNotes", "money", "onceDone", "mailOut",
  // What a visit writes (lib/table.ts touch), beside `seen` and `ips`: the world asks of those only whether a member ever came.
  "visitDays", "zones", "firstOpen", "inviteJoins", "sentLinks", "signins", "jobRuns",
]);
let last: { seed: Seed; ver: number; month: number; w: World } | null = null;

const nowMonth = (nowMs: number) => {
  const d = new Date(nowMs);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
};

/** The world for `s` when it is worked out already: this state's own, or the last one's where nothing it reads changed since. */
function worldNow(seed: Seed, s: State, month: number): World | undefined {
  const hit = memo.get(s);
  if (hit && hit.month === month) return hit.w;
  const ver = committedVersion(s);
  if (last && ver !== null && last.seed === seed && last.month === month && carriedAcross(last.ver, s, WORLD_BLIND, { came: true })) {
    memo.set(s, { month, w: last.w });
    return last.w;
  }
  return undefined;
}
export const worldOf = (seed: Seed, s: State, nowMs = Date.now()): World => runSync(worldSteps(seed, s, nowMs));
const going = new WeakMap<State, Steps<World>>();
/** worldOf in steps (lib/stepping.ts), one run for every caller waiting on the same state. */
export function* worldSteps(seed: Seed, s: State, nowMs = Date.now()): Steps<World> {
  // Everyone's, and it reads no member's network.
  s = stateUnder(s);
  const month = nowMonth(nowMs);
  return yield* together(going, s, () => worldNow(seed, s, month), () => makeWorld(seed, s, month));
}
function* makeWorld(seed: Seed, s: State, month: number): Steps<World> {
  let at = 0;
  const ver = committedVersion(s);
  const g = F.viewGraph(seed, s);
  yield;
  const idx = yield* F.personIndexSteps(g, s);
  yield;
  const ops = operatorsOf(seed, s);
  yield;
  const shownName = new Map(ops.filter((o) => o.memberId && o.directory).map((o) => [o.memberId!, o.name]));

  const companies = new Map<string, WCompany>();
  for (const c of g.companies.values()) {
    if ((++at & STEP_EVERY) === 0) yield;
    companies.set(c.id, { id: c.id, name: c.name, kind: T.live(c, s, "industry"), size: T.live(c, s, "employees") ?? null, small: isSmall(T.live(c, s, "employees")) });
  }

  const seats = new Map<string, WSeat>();
  const seatsAt = new Map<string, WSeat[]>();
  const persons = new Map<string, WPerson>();
  const personByNameCo = new Map<string, string[]>();
  const personOfMember = new Map<string, string>();
  for (let gi = 0; gi < idx.groups.length; gi++) {
    if ((gi & STEP_EVERY) === STEP_EVERY) yield;
    const gr = idx.groups[gi];
    const key = `p${gi}`;
    const person: WPerson = { key, member: gr.member, seats: [], shown: gr.member ? (shownName.get(gr.member) ?? null) : null };
    for (const id of gr.seats) {
      const e = g.engagements.get(id);
      if (!e || !companies.has(e.companyId)) continue;
      const status = T.live(e, s, "status");
      const end = T.live(e, s, "end");
      const start = T.live(e, s, "start");
      const from = monthIdx(start);
      const active = goingNow(status, start, end);
      // "At the same time" is proven only where the record says the seat is going, never from a blank end.
      const sure = statedNow(status, end);
      const to = sure ? month : (monthIdx(end) ?? from);
      const seat: WSeat = { id, companyId: e.companyId, fn: T.fnOf(e, s), from, to, active, sure, ranks: ranksNow(status, start, end), ...(undatedSeat(status, start, end) ? { undated: true as const } : {}), person: key };
      seats.set(id, seat);
      push(seatsAt, e.companyId, seat);
      person.seats.push(id);
      const nk = personKey(T.live(e, s, "operator"));
      if (nk) {
        const k = nameCo(nk, e.companyId);
        const l = personByNameCo.get(k);
        if (!l) personByNameCo.set(k, [key]);
        else if (!l.includes(key)) l.push(key);
      }
    }
    if (!person.seats.length) continue;
    persons.set(key, person);
    if (gr.member) personOfMember.set(gr.member, key);
  }

  const leadersAt = new Map<string, WLeader[]>();
  const leadersBySlug = new Map<string, WLeader[]>();
  const leaderByNameCo = new Map<string, WLeader[]>();
  // A profile link that belongs to someone in California by their own location (lib/california.ts): never matched by it.
  const caSlugs = new Set<string>();
  for (const p of T.everyoneOf(g)) {
    if ((++at & STEP_EVERY) === 0) yield;
    if (!companies.has(p.companyId)) continue;
    const nameKey = personKey(T.live(p, s, "name"));
    const slug = slugOf(T.live(p, s, "linkedin"));
    if (!nameKey && !slug) continue;
    // On nobody's record: no way in goes through them.
    if (p.hidden) {
      if (slug && p.hidden === "california") caSlugs.add(slug);
      continue;
    }
    const l: WLeader = { id: p.id, companyId: p.companyId, nameKey, slug, rel: T.live(p, s, "relationship"), title: T.live(p, s, "title") ?? null, seat: p.engagementId ?? null };
    push(leadersAt, p.companyId, l);
    if (slug && placeCalifornian(p.seedFields)) caSlugs.add(slug);
    else if (slug) push(leadersBySlug, slug, l);
    if (nameKey) push(leaderByNameCo, nameCo(nameKey, p.companyId), l);
  }

  const memberByEmail = new Map<string, string>();
  const twice = new Set<string>();
  for (const o of ops)
    for (const e of o.emails) {
      if (!o.memberId) continue;
      if (memberByEmail.has(e) && memberByEmail.get(e) !== o.memberId) twice.add(e);
      memberByEmail.set(e, o.memberId);
    }
  for (const e of twice) memberByEmail.delete(e);

  // A member's own LinkedIn profile, when the operator list has one: their profile link is theirs alone.
  const memberBySlug = new Map<string, string>();
  const twiceSlug = new Set<string>();
  for (const o of ops) {
    if (!o.memberId || !o.linkedin) continue;
    if (californian({ location: (s.profiles[o.memberId] as { city?: string } | undefined)?.city })) {
      caSlugs.add(o.linkedin);
      continue;
    }
    if (memberBySlug.has(o.linkedin) && memberBySlug.get(o.linkedin) !== o.memberId) twiceSlug.add(o.linkedin);
    memberBySlug.set(o.linkedin, o.memberId);
  }
  for (const x of twiceSlug) memberBySlug.delete(x);
  for (const x of caSlugs) {
    leadersBySlug.delete(x);
    memberBySlug.delete(x);
  }

  const w: World = { nowIdx: month, companies, seats, seatsAt, persons, personByNameCo, personOfMember, memberByEmail, memberBySlug, leadersAt, leadersBySlug, leaderByNameCo, caSlugs };
  memo.set(s, { month, w });
  if (ver !== null && !(last && last.ver > ver)) last = { seed, ver, month, w };
  return w;
}

/**
 * A person record says they are in California by their own location: a location their record
 * carries ("San Diego, CA"), or a yes an import kept. Records rarely carry one; unknown is no.
 */
export const placeCalifornian = (f: Record<string, string> | undefined) => recordCalifornian(f);

const dirs = new WeakMap<State, Directory>();
/** The last one, facts alone: carried to the next state as the world is (it reads less of the same: the companies' names and websites). */
let lastDir: { seed: Seed; ver: number; d: Directory } | null = null;
/** Companies on Merlin by website and exact name, for matching a contact's company. */
function directoryNow(seed: Seed, s: State): Directory | undefined {
  let d = dirs.get(s);
  const ver = committedVersion(s);
  if (!d && lastDir && ver !== null && lastDir.seed === seed && carriedAcross(lastDir.ver, s, WORLD_BLIND, { came: true })) dirs.set(s, (d = lastDir.d));
  return d;
}
export const directoryOf = (seed: Seed, s: State): Directory => runSync(directoryOfSteps(seed, s));
const dirGoing = new WeakMap<State, Steps<Directory>>();
/** directoryOf in steps (lib/stepping.ts), one run for every caller waiting on the same state. */
export function* directoryOfSteps(seed: Seed, s: State): Steps<Directory> {
  // Everyone's, and it reads no member's network.
  s = stateUnder(s);
  return yield* together(dirGoing, s, () => directoryNow(seed, s), () => makeDir(seed, s));
}
function* makeDir(seed: Seed, s: State): Steps<Directory> {
  const ver = committedVersion(s);
  const g = F.viewGraph(seed, s);
  yield;
  const d = yield* directorySteps((function* () {
    for (const c of g.companies.values()) yield { id: c.id, website: T.live(c, s, "website"), name: c.name };
  })());
  dirs.set(s, d);
  if (ver !== null && !(lastDir && lastDir.ver > ver)) lastDir = { seed, ver, d };
  return d;
}

/**
 * What every member's ways in are matched against (worldOf, directoryOf), ready when it returns: worked out in steps when it is
 * not kept. For whoever reads many members one after another (a start, the weekly emails), before the first of them: worked out
 * in one go with that one's, it held everyone for a third of a second.
 */
export async function worldReady(seed: Seed, s: State, nowMs = Date.now()): Promise<void> {
  await runSliced(worldSteps(seed, s, nowMs), "world");
  await runSliced(directoryOfSteps(seed, s), "directory");
}
