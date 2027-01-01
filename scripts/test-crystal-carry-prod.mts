/**
 * Crystal Ball days kept across commits that add or change people, with production's flags on (people moves, the
 * investor graph and history, pods, Google, headcount and the rest: PROD_FLAGS below). In process, on a made-up world
 * (scripts/perf-world.mts); nothing is sent anywhere.
 *
 *   npx tsx scripts/test-crystal-carry-prod.mts      exits 1 on any failure
 *
 *  1. With people moves on, the days read people on file only through the moves (lib/people/fromState.ts), and the
 *     moves read only the people at a member's seat company (workedWith): checked by counting every read of a person.
 *  2. A person added or changed at a company that is no member's seat company is carried, byte-identical to the days
 *     worked out anew; at a member's seat company it is worked out again (a person there can make a move).
 *  3. A real people move is in the made-up world, so the days the comparison covers include one.
 */
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

const PROD_FLAGS = ["RN_PEOPLE_MOVES", "RN_INVESTOR_GRAPH", "RN_INVESTOR_HISTORY", "RN_INVESTORS", "RN_PODS", "RN_UI3", "RN_GOOGLE", "RN_HEADCOUNT", "RN_FUNDING", "RN_ABOUT", "RN_WEBSITES", "RN_STARTER", "RN_OWNSITES", "RN_LEADERS"];
const W = makeWorld({ companies: 1200, history: true, seated: "active" });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PASS_STALE_MIN_MS: "600000" }, Object.fromEntries(PROD_FLAGS.map((f) => [f, "1"])));
// (No pass counts as slow here: on a busy machine a slow one is rightly served from before, and this compares exact answers.)
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};

const T = await import("../lib/table");
const R = await import("../lib/radar/index");
await import("../lib/paths/ways"); // sets the parts the days never read (useRadarBlind), as the server does
const { peopleMovesEnabled } = await import("../lib/people/moves");
const { movesOf } = await import("../lib/people/fromState");

type S = Record<string, unknown>;
const mutate = (f: (s: S) => void) => T.tableInternals.mutate(f as never);
const arr = (s: S, k: string) => ((s[k] as unknown[] | undefined) ?? []) as Record<string, unknown>[];
const obj = (s: S, k: string) => ((s[k] as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;
const json = (d: { p: unknown; ready: boolean; byDay: Map<string, unknown>; raw: unknown }) => JSON.stringify({ p: d.p, ready: d.ready, byDay: [...d.byDay], raw: d.raw }, (_k, v) => (v instanceof Set ? [...v] : v instanceof Map ? [...v] : v));

const seed = await T.loadSeed();
const members = W.ACTIVE.slice(0, 6).map((a) => a.id);
const tokenOf = new Map(W.members.map((m) => [m.id, m.token]));
const memberOf = (s: Awaited<ReturnType<typeof T.loadState>>, id: string) => T.memberByToken(seed, tokenOf.get(id)!, s)!;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const pub = ((await T.buildView(tokenOf.get(W.WRITER.id)!, {})).companies as { id: string }[]).slice(0, 60).map((x) => x.id);
check("production's flags are on (people moves)", peopleMovesEnabled());

/* ---------- the made-up world: member A held a seat at SEAT, someone A worked with there now leads at NEWCO ---------- */
const A = members[0];
const SEAT = W.companies[30].id;
const NEWCO = W.companies[31].id;
await mutate((s) => {
  s.pendingSeats = [...arr(s, "pendingSeats"), { memberId: A, engagementId: "e_madeup_seat", companyId: SEAT, at: iso(NOW - 400 * 86_400_000) }];
  s.contacts = [...arr(s, "contacts"), { id: "p_madeup_mover", companyId: SEAT, engagementId: null, by: W.WRITER.id, at: iso(NOW - 300 * 86_400_000) }];
  s.values = { ...obj(s, "values"), "p_madeup_mover.name": { value: "Quinn Movingpf", status: "live", at: iso(NOW - 300 * 86_400_000), by: W.WRITER.id } };
  s.leaders = { ...obj(s, "leaders"), [NEWCO]: { status: "found", checkedAt: iso(NOW - 5 * 86_400_000), ok: true, team: true, functions: { Sales: { name: "Quinn Movingpf", title: "VP Sales", seenAt: iso(NOW - 5 * 86_400_000) } } } };
});
{
  const s = await T.loadState();
  const mv = movesOf(seed, s, A, NOW);
  check("the made-up world has a people move for member A (Quinn, from the seat company to the new one)", mv.some((m) => m.toCompanyId === NEWCO && m.fromCompanyId === SEAT), mv);
}

/* ---------- 1. what the days read of people ---------- */
{
  // Every read of a graph's people (a Map of person records: they alone carry engagementId) and of a fact on a person,
  // with where it came from. Building a graph reads them (graphSteps: the graph's own people list, a leader's person
  // record skipped when someone of that name is on file there); past that, only the people moves may.
  const s = await T.loadState();
  const where = () => (new Error().stack ?? "").split("\n").slice(3, 40).join(" < ");
  const building = (at: string) => /graphSteps|leaderPeople|personIndex/.test(at);
  const firstValue = Map.prototype.values;
  const isPeople = (m: Map<unknown, unknown>) => {
    if (!m.size) return false;
    const v = firstValue.call(m).next().value as Record<string, unknown> | undefined;
    return !!v && typeof v === "object" && "seedFields" in v && "engagementId" in v && "companyId" in v;
  };
  const stacks: string[] = [];
  const M = Map.prototype as unknown as Record<string | symbol, (...a: unknown[]) => unknown>;
  const orig = new Map<string | symbol, (...a: unknown[]) => unknown>();
  const names = ["get", "has", "values", "keys", "entries", "forEach", Symbol.iterator] as const;
  for (const k of names) {
    const f = M[k];
    orig.set(k, f);
    M[k] = function (this: Map<unknown, unknown>, ...a: unknown[]) {
      if (isPeople(this)) stacks.push(where());
      return f.apply(this, a);
    };
  }
  const pids = new Set<string>([...arr(s as never, "contacts").map((p) => String(p.id)), ...((seed as unknown as { contacts?: { id: string }[] }).contacts ?? []).map((p) => p.id)]);
  const personReads: { k: string; at: string }[] = [];
  let valueScans = 0;
  const note = (k: unknown) => {
    if (typeof k !== "string") return;
    const dot = k.lastIndexOf(".");
    if (dot > 0 && pids.has(k.slice(0, dot))) personReads.push({ k, at: where() });
  };
  const vals = new Proxy(s.values as object, {
    get: (t2, k, r) => (note(k), Reflect.get(t2, k, r)),
    has: (t2, k) => (note(k), Reflect.has(t2, k)),
    ownKeys: (t2) => (valueScans++, Reflect.ownKeys(t2)),
  });
  const spy = new Proxy(s as object, { get: (t2, k, r) => (k === "values" ? vals : Reflect.get(t2, k, r)) });
  let rows = 0;
  let hasMove = false;
  try {
    for (const id of members) {
      const d = R.dayRowsFresh(seed, spy as never, memberOf(s, id), NOW);
      rows += [...d.byDay.values()].flat().length;
      if (id === A) hasMove = json(d).includes("people-move");
    }
  } finally {
    for (const k of names) M[k] = orig.get(k)!;
  }
  const outside = stacks.filter((x) => !building(x) && !/people\/fromState/.test(x));
  const personOutside = personReads.filter((x) => !building(x.at) && !/people\/fromState/.test(x.at));
  check("the days give rows, and A's include the people move", rows > 0 && hasMove, { rows, hasMove });
  check("people on file are read past the graph's build only by the people moves (lib/people/fromState.ts)", stacks.some((x) => /people\/fromState/.test(x)) && outside.length === 0, { reads: stacks.length, outside: outside.slice(0, 2) });
  check("facts on people likewise, and never every fact", personReads.length > 0 && personOutside.length === 0 && valueScans === 0, { reads: personReads.length, personOutside: personOutside.slice(0, 2), valueScans });
}

/** The companies of every member's seats, now: most people added below are away from them. */
const seatCompanies = async () => {
  const s = await T.loadState();
  return new Set(T.tableInternals.memberIndex(seed, s).all.flatMap((m) => [...T.memberSeatCompanyIds(seed, s, m.id)]));
};

/** Companies the page lists (their public ids) where no member holds a seat. */
const awayFrom = (seats: ReadonlySet<string>) => {
  const theirs = new Set([...seats].map((id) => T.tableInternals.pubId(id)));
  return pub.filter((p) => !theirs.has(p));
};

/* ---------- 2. carried across people away from every seat company, not at one ---------- */
const sameAsFresh = async (label: string, expectCarry: boolean) => {
  const s = await T.loadState();
  const before = R.dayRowsStats();
  const kept = members.map((id) => json(R.dayRowsKept(seed, s, memberOf(s, id), NOW)));
  const after = R.dayRowsStats();
  const fresh = members.map((id) => json(R.dayRowsFresh(seed, { ...s } as never, memberOf(s, id), NOW)));
  if (expectCarry) check(`${label}: carried (no member worked out again)`, after.carried > before.carried && after.builds === before.builds, { before, after });
  else check(`${label}: worked out again, not carried`, after.builds > before.builds, { before, after });
  check(`${label}: every member's days are byte-identical to the days worked out anew`, kept.every((k, i) => k === fresh[i]), members.filter((_, i) => kept[i] !== fresh[i]));
  return kept;
};
{
  const s0 = await T.loadState();
  for (const id of members) R.dayRowsKept(seed, s0, memberOf(s0, id), NOW);
  const seatCos = await seatCompanies();
  const far = W.companies.slice(400).map((c) => c.id).filter((id) => !seatCos.has(id));
  check("the seat company is a member's seat company", seatCos.has(SEAT));
  const away = awayFrom(seatCos);
  for (let i = 0; i < 3; i++) await T.perform(tokenOf.get(W.WRITER.id)!, { type: "addPerson", companyId: away[i], engagementId: null, person: { name: `Made Upperson${String.fromCharCode(97 + i)}`, title: "VP Sales" } } as never, "http://127.0.0.1:1");
  const k1 = await sameAsFresh("three people added away from every seat company", true);
  check("and A's days still hold the people move", k1[0].includes("people-move"));
  // A person named as the mover, but away from every seat company: no move can come of it, so carried.
  await mutate((s) => {
    s.contacts = [...arr(s, "contacts"), { id: "p_madeup_far", companyId: far[0], engagementId: null, by: W.WRITER.id, at: iso(NOW) }];
    s.values = { ...obj(s, "values"), "p_madeup_far.name": { value: "Quinn Movingpf", status: "live", at: iso(NOW), by: W.WRITER.id } };
  });
  await sameAsFresh("a person with the mover's name away from every seat company", true);
  // At the seat company: the person can be someone A worked with, so worked out again.
  await mutate((s) => {
    s.contacts = [...arr(s, "contacts"), { id: "p_madeup_seatmate", companyId: SEAT, engagementId: null, by: W.WRITER.id, at: iso(NOW) }];
    s.values = { ...obj(s, "values"), "p_madeup_seatmate.name": { value: "Rory Leaderpf", status: "live", at: iso(NOW), by: W.WRITER.id } };
  });
  await sameAsFresh("a person added at a member's seat company", false);
  // A fact on the mover (a person at the seat company): worked out again.
  await mutate((s) => void (s.values = { ...obj(s, "values"), "p_madeup_mover.title": { value: "Head of Sales", status: "live", at: iso(NOW), by: W.WRITER.id } }));
  await sameAsFresh("a fact on a person at a member's seat company, alone (no person added)", false);
  await mutate((s) => {
    s.contacts = [...arr(s, "contacts"), { id: "p_madeup_far2", companyId: far[1], engagementId: null, by: W.WRITER.id, at: iso(NOW) }];
    s.values = { ...obj(s, "values"), "p_madeup_mover.title": { value: "CRO", status: "live", at: iso(NOW), by: W.WRITER.id } };
  });
  await sameAsFresh("a person added far away and a fact on the mover in one commit", false);
  // Taking the mover away: worked out again, and the move is gone from the days worked out anew.
  await mutate((s) => void (s.contacts = arr(s, "contacts").filter((p) => p.id !== "p_madeup_mover")));
  const k2 = await sameAsFresh("the mover taken off the seat company", false);
  // A may have other moves from other seats: Quinn's is the one that goes.
  const quinn = movesOf(seed, await T.loadState(), A, NOW).filter((m) => m.toCompanyId === NEWCO && m.fromCompanyId === SEAT);
  check("and with the mover gone the move is gone too", k1[0].includes("Quinn Movingpf") && !k2[0].includes("Quinn Movingpf") && !quinn.length, { before: k1[0].includes("Quinn Movingpf"), after: k2[0].includes("Quinn Movingpf"), quinn });
}

/* ---------- 3. Google companies: what they read of people, with production's flags ---------- */
{
  const G = await import("../lib/google/index");
  const B = members[2];
  const person = (i: number) => ({ key: `madeup${i}@perfco${i}.example`, email: `madeup${i}@perfco${i}.example`, name: `Made Up ${i}`, meetings: 1 + (i % 4), emails: i % 7, last: "2026-11-02", first: "2025-04-01", src: ["cal"] });
  const companies: Record<string, unknown> = {};
  for (let i = 20; i < 60; i++) companies[W.companies[i].id] = { domain: `perfco${i}.example`, people: [person(i)], meetings: 1 + (i % 4), last: "2026-11-02", first: "2025-04-01", months: ["2026-10", "2026-11"] };
  await mutate((s) => void (s.network = { ...obj(s, "network"), [B]: { cal: { at: iso(NOW), companies, unmatched: 0, real: 3 } } }));
  const s = await T.loadState();
  const net = (x: unknown) => (x as { network: Record<string, never> }).network[B];
  const where = () => (new Error().stack ?? "").split("\n").slice(3, 40).join(" < ");
  const building = (at: string) => /graphSteps|leaderPeople|personIndex/.test(at);
  const firstValue = Map.prototype.values;
  const isPeople = (m: Map<unknown, unknown>) => {
    if (!m.size) return false;
    const v = firstValue.call(m).next().value as Record<string, unknown> | undefined;
    return !!v && typeof v === "object" && "seedFields" in v && "engagementId" in v && "companyId" in v;
  };
  const stacks: string[] = [];
  const M = Map.prototype as unknown as Record<string | symbol, (...a: unknown[]) => unknown>;
  const orig = new Map<string | symbol, (...a: unknown[]) => unknown>();
  const names = ["get", "has", "values", "keys", "entries", "forEach", Symbol.iterator] as const;
  const pids = new Set<string>([...arr(s as never, "contacts").map((p) => String(p.id)), ...((seed as unknown as { contacts?: { id: string }[] }).contacts ?? []).map((p) => p.id)]);
  const personReads: string[] = [];
  let valueScans = 0;
  const note = (k: unknown) => {
    if (typeof k !== "string") return;
    const dot = k.lastIndexOf(".");
    if (dot > 0 && pids.has(k.slice(0, dot))) personReads.push(where());
  };
  const vals = new Proxy(s.values as object, {
    get: (t2, k, r) => (note(k), Reflect.get(t2, k, r)),
    has: (t2, k) => (note(k), Reflect.has(t2, k)),
    ownKeys: (t2) => (valueScans++, Reflect.ownKeys(t2)),
  });
  const spy = new Proxy(s as object, { get: (t2, k, r) => (k === "values" ? vals : Reflect.get(t2, k, r)) });
  for (const k of names) {
    const f = M[k];
    orig.set(k, f);
    M[k] = function (this: Map<unknown, unknown>, ...a: unknown[]) {
      if (isPeople(this)) stacks.push(where());
      return f.apply(this, a);
    };
  }
  let list0: unknown[] = [];
  try {
    list0 = G.companiesFresh(seed, spy as never, net(s), NOW, memberOf(s, B));
  } finally {
    for (const k of names) M[k] = orig.get(k)!;
  }
  const outside = stacks.filter((x) => !building(x) && !/people\/fromState/.test(x));
  const personOutside = personReads.filter((x) => !building(x) && !/people\/fromState/.test(x));
  check("a made-up network gives a Google company list", list0.length > 0, list0.length);
  check("Google companies read people on file past the graph's build only by the people moves", outside.length === 0, { outside: outside.slice(0, 2) });
  check("nor any fact on a person, and never every fact", personOutside.length === 0 && valueScans === 0, { personOutside: personOutside.slice(0, 2), valueScans });
  G.companiesOf(seed, s, net(s), NOW, memberOf(s, B));
  const c0 = G.companiesStats().carried;
  const at = awayFrom(await seatCompanies()).slice(20);
  for (let i = 0; i < 2; i++) await T.perform(tokenOf.get(W.WRITER.id)!, { type: "addPerson", companyId: at[i], engagementId: null, person: { name: `Made Googleperson${String.fromCharCode(97 + i)}`, title: "VP Sales" } } as never, "http://127.0.0.1:1");
  const s2 = await T.loadState();
  const kept = JSON.stringify(G.companiesOf(seed, s2, net(s2), NOW, memberOf(s2, B)));
  check("Google companies carried across people added", G.companiesStats().carried > c0);
  check("byte-identical to the list worked out anew", kept === JSON.stringify(G.companiesFresh(seed, { ...s2 } as never, net(s2), NOW, memberOf(s2, B))));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
