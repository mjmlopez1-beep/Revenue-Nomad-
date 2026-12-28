/**
 * People moves (lib/people/moves.ts) read from the table, per member: their own seats and what Merlin keeps about the
 * people there. Server only. RN_PEOPLE_MOVES=1 only: the callers check it. A member's connections, contacts and Google
 * network feed only that member's answer (never anyone else's). Counts only in any log.
 */
import { tableInternals as T, memberSeatCompanyIds, type Seed, type State } from "../table";
import { coKey } from "../notify/known";
import { movedKeyOf, type WaveInfo } from "../radar/wave1";
import { stableHash } from "../radar/predict";
import { detectMoves, detectMovesSteps, namedBeyondGoogle, publicPeopleSteps, unnamedLine, workedWith, type LeaderNow, type MovesInput, type NetworkPersonAt, type PersonMove, type PersonOnFile, type PublicPeople, type SeatSpan, type WorkedWith } from "./moves";

type G = ReturnType<typeof T.graph>;

interface Shared {
  leaders: LeaderNow[];
  people: PersonOnFile[];
  seen: State["peopleSeen"];
  pub: PublicPeople;
  byName: (name: string) => string | null;
  /** byName's own list, worked out ahead in steps (else on its first use). */
  nameSteps: () => Generator<void, void>;
}
const sharedKept = new WeakMap<State, Shared>();
const keptFor = (s: State) => {
  const hit = sharedKept.get(s);
  return hit && hit.seen === s.peopleSeen ? hit : null;
};
/** What every member's answer reads the same: the leaders team pages list now, the people on file, companies by name. */
function shared(g: G, s: State): Shared {
  const steps = sharedSteps(g, s);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** shared in steps: over every leader and person on file, a stop every 128 for the shared pass to give the thread back at. */
function* sharedSteps(g: G, s: State): Generator<void, Shared> {
  const hit = keptFor(s);
  if (hit) return hit;
  let n = 0;
  const leaders: LeaderNow[] = [];
  for (const companyId in s.leaders ?? {}) {
    if ((++n & 127) === 0) yield;
    const rec = s.leaders![companyId];
    if (!Object.hasOwn(s.leaders!, companyId) || !g.companies.has(companyId)) continue;
    const seen = new Set<string>();
    for (const l of [...Object.values(rec.functions ?? {}), ...(rec.top ? [rec.top] : [])]) {
      if (!l.name || seen.has(l.name) || T.nameKeptOff(g, s, companyId, l.name)) continue;
      seen.add(l.name);
      leaders.push({ companyId, name: l.name, ...(l.title ? { title: l.title } : {}), ...(l.since ? { since: l.since } : l.joined ? { joined: l.joined } : {}), seenAt: l.seenAt, ...(l.california ? { california: true } : {}) });
    }
    // Others its page names, and whoever a new reader took out of a seat: they have not left.
    for (const l of [...(rec.more ?? []), ...Object.values(rec.aside?.functions ?? {}), ...(rec.aside?.top ? [rec.aside.top] : [])])
      if (l.name && !seen.has(l.name)) leaders.push({ companyId, name: l.name, seenAt: l.seenAt, still: true });
  }
  const people: PersonOnFile[] = [];
  for (const p of T.everyoneOf(g)) {
    if ((++n & 127) === 0) yield;
    if (p.hidden === "asked") continue;
    const name = T.live(p, s, "name") ?? p.seedFields.name;
    if (!p.companyId || !name) continue;
    const title = T.live(p, s, "title") ?? p.seedFields.title;
    const location = T.live(p, s, "location") ?? p.seedFields.location;
    people.push({ companyId: p.companyId, name, ...(title ? { title } : {}), ...(location ? { location } : {}), ...(p.hidden ? { california: true } : {}) });
  }
  let names: Map<string, string> | null = null;
  function* nameSteps(): Generator<void, void> {
    if (names) return;
    const m = new Map<string, string>();
    let k = 0;
    for (const [id, co] of g.companies) {
      if ((++k & 127) === 0) yield;
      const key = coKey(co.name);
      if (key) m.set(key, m.has(key) ? "" : id);
    }
    names = m;
  }
  const byName = (name: string) => {
    if (!names) for (const steps = nameSteps(); !steps.next().done; );
    return names!.get(coKey(name)) || null;
  };
  const pub = yield* publicPeopleSteps({ leaders, people, seen: s.peopleSeen ?? [] });
  // A read of one member's moves may have worked it out between two steps: one is kept.
  const since = keptFor(s);
  if (since) return since;
  const out: Shared = { leaders, people, seen: s.peopleSeen, pub, byName, nameSteps };
  sharedKept.set(s, out);
  return out;
}

/** The member's own seats with their months, when on file. */
function seatsOf(seed: Seed, s: State, g: G, memberId: string): SeatSpan[] {
  const out: SeatSpan[] = [];
  const ids = memberSeatCompanyIds(seed, s, memberId);
  for (const id of T.memberSeatIds(g, s, memberId)) {
    const e = g.engagements.get(id);
    if (e) out.push({ companyId: e.companyId, from: T.live(e, s, "start"), to: T.live(e, s, "end") });
  }
  // A seat company with no seat record read (a pending seat, one under their own name only): the company, months unknown.
  for (const id of ids) if (!out.some((x) => x.companyId === id)) out.push({ companyId: id });
  return out;
}

/** The member's Google network, flattened: each person at the company their address matched, with their saved company. */
function googleOf(s: State, memberId: string): NetworkPersonAt[] {
  const net = s.network?.[memberId];
  if (!net) return [];
  const out: NetworkPersonAt[] = [];
  for (const src of [net.con, net.gm, net.cal, net.claude]) {
    if (!src) continue;
    for (const [companyId, c] of Object.entries(src.companies ?? {})) for (const p of c.people ?? []) if (p.name) out.push({ companyId, name: p.name, ...(p.title ? { title: p.title } : {}), ...(p.org ? { org: p.org } : {}), at: src.at });
  }
  return out;
}

/** Everything one member's moves read. */
export function movesInputOf(seed: Seed, s: State, memberId: string, nowMs: number): MovesInput {
  const g = T.graph(seed, s);
  const sh = shared(g, s);
  const paths = (s as State & { paths?: Record<string, { linkedin?: { rows?: MovesInput["connections"]; moved?: MovesInput["moved"] }; csv?: { rows?: MovesInput["csv"] } }> }).paths?.[memberId];
  return {
    seats: seatsOf(seed, s, g, memberId),
    leaders: sh.leaders,
    seen: s.peopleSeen ?? [],
    people: sh.people,
    shared: sh.pub,
    connections: paths?.linkedin?.rows ?? [],
    moved: paths?.linkedin?.moved ?? [],
    movedKey: movedKeyOf,
    csv: paths?.csv?.rows ?? [],
    google: googleOf(s, memberId),
    companyByName: sh.byName,
    nameOf: (id) => g.companies.get(id)?.name ?? "",
    nowMs,
  };
}

/** The people one member worked with (theirs alone). */
export const workedWithOf = (seed: Seed, s: State, memberId: string, nowMs = Date.now()): WorkedWith[] => workedWith(movesInputOf(seed, s, memberId, nowMs));
/** The moves of people one member worked with, in the last 90 days (theirs alone). */
export const movesOf = (seed: Seed, s: State, memberId: string, nowMs = Date.now()): PersonMove[] => detectMoves(movesInputOf(seed, s, memberId, nowMs));

/**
 * What clears a kept line of a name only the member's Google account knows (moves.ts unnamedLine): lines kept with a
 * delivery, and posts still waiting to go, say what they said when they were made. The member's records are read once,
 * and only when a line names someone.
 */
export function moveLineCleaner(seed: Seed, s: State, memberId: string, nowMs = Date.now()): (line: string, lead?: string) => string {
  let may: Set<string> | null = null;
  return (line, lead) => unnamedLine(line, (k) => (may ??= namedBeyondGoogle(movesInputOf(seed, s, memberId, nowMs))).has(k), lead);
}

/** One people-move finding, ready for Crystal Ball (lib/radar/signals.ts): for one member alone. */
export interface MoveFinding {
  key: string;
  companyId: string;
  title: string | null;
  atMs: number;
  happened: string;
  onlyFor: string;
  w: WaveInfo;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayWords = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/**
 * Every member's people moves as Crystal Ball findings (kind "people-move"): one per member and person, at the new
 * company, for that member alone, inside or outside their ideal client (lib/radar/match.ts tags it). Never at a firm
 * kept for review or one of the member's own seat companies. Someone only their Google account knows is not named here, nor
 * their title given: these words go out by email, Slack, webhook, workflow and connector.
 */
export function peopleMoveFindings(seed: Seed, s: State, nowMs: number, firms: ReadonlySet<string>): MoveFinding[] {
  const g = peopleMoveFindingsSteps(seed, s, nowMs, firms);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
/**
 * peopleMoveFindings in steps (lib/radar/steps.ts): one member's moves at a time, giving the thread back between them and within one's files in
 * the watch's pass (every member's moves read the leaders and people on file: seconds at once on a large table).
 */
export function* peopleMoveFindingsSteps(seed: Seed, s: State, nowMs: number, firms: ReadonlySet<string>, hiMs = nowMs): Generator<void, MoveFinding[]> {
  const g = T.graph(seed, s);
  const out: MoveFinding[] = [];
  yield* (yield* sharedSteps(g, s)).nameSteps();
  for (const m of T.memberIndex(seed, s).all) {
    yield;
    out.push(...(yield* memberMoveFindingsSteps(seed, s, m.id, nowMs, firms, hiMs)));
  }
  return out;
}
/** One member's, up to `hiMs`. */
export const memberMoveFindings = (seed: Seed, s: State, memberId: string, nowMs: number, firms: ReadonlySet<string>, hiMs = nowMs): MoveFinding[] => {
  const g = memberMoveFindingsSteps(seed, s, memberId, nowMs, firms, hiMs);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
};
/** The same in steps: one member's files at the limit are no hold of the thread. */
function* memberMoveFindingsSteps(seed: Seed, s: State, memberId: string, nowMs: number, firms: ReadonlySet<string>, hiMs: number): Generator<void, MoveFinding[]> {
  const g = T.graph(seed, s);
  const out: MoveFinding[] = [];
  const input = { ...movesInputOf(seed, s, memberId, nowMs), hiMs };
  if (input.seats.length) {
    for (const mv of yield* detectMovesSteps(input)) {
      if (firms.has(mv.toCompanyId) || !g.companies.has(mv.toCompanyId)) continue;
      const atMs = Date.parse(mv.at);
      const from = input.nameOf(mv.fromCompanyId);
      const title = mv.googleOnly ? undefined : mv.title;
      const who = mv.name && !mv.googleOnly ? `${mv.name}, who you worked with at ${from},` : `Someone you worked with at ${from}`;
      const day = dayWords(mv.at);
      out.push({
        key: `pmove:${T.pubId(mv.toCompanyId)}:${stableHash(`${memberId}|${mv.key}`).toString(36)}`,
        companyId: mv.toCompanyId,
        title: title ?? null,
        atMs,
        happened: mv.at.slice(0, 10),
        onlyFor: memberId,
        w: {
          what: title ? `${who} joined as {t}` : `${who} joined`,
          alt: "a new role",
          short: `Someone you worked with at ${from} joined (${day})`,
          src: mv.how === "connections" ? `From your own connections file, ${day}` : mv.how === "contacts" ? `From your own contacts, ${day}` : `From their team page, read ${day}`,
          on: atMs,
          per: { "*": { p: 0.45, gap: [0, 3], why: "a warm way in: you worked with them", high: true, keep: true } },
        },
      });
    }
  }
  return out;
}
