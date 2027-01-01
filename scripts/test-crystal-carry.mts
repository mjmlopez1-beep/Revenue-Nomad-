/**
 * Crystal Ball days and Google companies kept across writes they never read (lib/radar/index.ts dayRows,
 * lib/google/index.ts companiesOf, lib/radar/bucket.ts). In process, on a made-up world (scripts/perf-world.mts);
 * nothing is sent anywhere.
 *
 *   npx tsx scripts/test-crystal-carry.mts      exits 1 on any failure
 *
 *  1. Blind means blind: working out a member's Crystal Ball days reads no part of the state named in the blind set.
 *  2. After each kind of write the work never reads (a follow, a credit, a sign-in, a visit), the kept days are carried
 *     and are byte-identical to the days worked out anew on the new state at the same moment.
 *     A person added or changed is carried too while people moves are off: the days read no person on file.
 *  3. After a write it reads (the member's ideal client, a fact on a company), nothing is carried and the days are new.
 *  4. The clock: the same member inside their window reads the kept days; after it, they are worked out again.
 */
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";

const W = makeWorld({ companies: 1200, history: true });
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_SLOW: "off", RN_PIPE2: "1", RN_MONEY: "1", RN_PASS_STALE_MIN_MS: "0" });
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
const Sg = await import("../lib/radar/signals");
const Ways = await import("../lib/paths/ways");
const { CRYSTAL_KEEP_MS, crystalBucket, crystalOffset } = await import("../lib/radar/bucket");

type S = Record<string, unknown>;
const mutate = (f: (s: S) => void) => T.tableInternals.mutate(f as never);
const arr = (s: S, k: string) => ((s[k] as unknown[] | undefined) ?? []) as Record<string, unknown>[];
const obj = (s: S, k: string) => ((s[k] as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;
const json = (d: { p: unknown; ready: boolean; byDay: Map<string, unknown>; raw: unknown }) => JSON.stringify({ p: d.p, ready: d.ready, byDay: [...d.byDay], raw: d.raw }, (_k, v) => (v instanceof Set ? [...v] : v instanceof Map ? [...v] : v));

const seed = await T.loadSeed();
const members = W.ACTIVE.slice(0, 6).map((a) => a.id);
const tokenOf = new Map(W.members.map((m) => [m.id, m.token]));
const memberOf = (s: Awaited<ReturnType<typeof T.loadState>>, id: string) => T.memberByToken(seed, tokenOf.get(id)!, s)!;
// One moment for both sides of every comparison, inside each member's window.
const NOW = Date.now();
// Companies' public ids, as the writer's table names them (read before the made-up rows below, which a table never holds).
const pub = ((await T.buildView(tokenOf.get(W.WRITER.id)!, {})).companies as { id: string }[]).slice(0, 40).map((x) => x.id);

// Of Money only who the member's clients are and what their taps there put on Merlin, asked beside the parts named blind (lib/table.ts moneyClientsKey).
const clientsOnly = (k: string) => k === "money" && /clientsInMoney|madeInMoney/.test(new Error().stack ?? "");
/** A client in Money as the server keeps one: with no company, or at one. */
const inMoney = (id: string, companyId?: string) =>
  mutate((s) => void (s.money = { ...obj(s, "money"), [id]: { clients: [{ id: "mc_1", name: "Kvandal Works", terms: [{ id: "mt_1", kind: "monthly", cents: 400000, start: "2026-09-01", at: new Date(NOW).toISOString() }], from: "typed", at: new Date(NOW).toISOString(), ...(companyId ? { companyId } : {}) }] } }));

/* ---------- 1. blind means blind ---------- */
{
  const s = await T.loadState();
  const read = new Set<string>();
  const spy = new Proxy(s as object, {
    get: (t, k, r) => (typeof k === "string" && !clientsOnly(k) && read.add(k), Reflect.get(t, k, r)),
    has: (t, k) => (typeof k === "string" && read.add(k), Reflect.has(t, k)),
    ownKeys: (t) => (read.add("*"), Reflect.ownKeys(t)),
  });
  let rows = 0;
  for (const id of members) rows += [...R.dayRowsFresh(seed, spy as never, memberOf(s, id), NOW).byDay.values()].flat().length;
  const blindRead = [...read].filter((k) => Ways.WARM_BLIND.has(k) || k === "*");
  check("the made-up world gives these members Crystal Ball rows", rows > 0, rows);
  check("Crystal Ball days read no part named blind", !blindRead.length, blindRead);
}

/* ---------- 2. carried across writes it never reads, and identical ---------- */
const sameAsFresh = async (label: string, expectCarry: boolean) => {
  const s = await T.loadState();
  const before = R.dayRowsStats();
  let kept = members.map((id) => json(R.dayRowsKept(seed, s, memberOf(s, id), NOW)));
  const after = R.dayRowsStats();
  // The shared passes from before are served while the new ones are worked out (lib/radar/signals.ts staleFor), here always and not
  // on a busy machine alone. Days worked out from them are kept no longer than they are: compared once the state's own are in.
  if (!expectCarry && !Sg.passesFresh(s)) {
    await R.warmCrystalModel(seed, s, NOW);
    check(`${label}: the state's own passes are in`, Sg.passesFresh(s));
    kept = members.map((id) => json(R.dayRowsKept(seed, s, memberOf(s, id), NOW)));
  }
  const fresh = members.map((id) => json(R.dayRowsFresh(seed, { ...s } as never, memberOf(s, id), NOW)));
  if (expectCarry) check(`${label}: carried (no member worked out again)`, after.carried > before.carried && after.builds === before.builds, { before, after });
  else check(`${label}: worked out again, not carried`, after.builds > before.builds, { before, after });
  check(`${label}: every member's days are byte-identical to the days worked out anew`, kept.every((k, i) => k === fresh[i]), members.filter((_, i) => kept[i] !== fresh[i]));
};
{
  // Prime every member's days on the state as loaded.
  const s0 = await T.loadState();
  for (const id of members) R.dayRowsKept(seed, s0, memberOf(s0, id), NOW);
  const A = members[0];
  const someCompany = W.companies[3].id;
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [A]: [someCompany] }));
  await sameAsFresh("a follow", true);
  await mutate((s) => void (s.ledger = [...arr(s, "ledger"), { memberId: A, delta: 1, reason: "made-up", at: new Date(NOW).toISOString() }]));
  await sameAsFresh("a credit", true);
  await mutate((s) => void (s.visitDays = { ...obj(s, "visitDays"), [A]: ["2026-12-01"] }));
  await sameAsFresh("a visit day", true);
  await mutate((s) => void (s.ips = { ...obj(s, "ips"), [A]: ["made-up"] }));
  await sameAsFresh("a sign-in address", true);
  for (let i = 0; i < 5; i++) await mutate((s) => void (s.follows = { ...obj(s, "follows"), [members[i]]: [W.companies[10 + i].id] }));
  await sameAsFresh("five follows in a row", true);

  /* ---------- 2a. Money: who the member's clients are, and nothing else of it ---------- */
  await inMoney(A);
  await sameAsFresh("a client typed in Money, at no company", true);
  const st = await T.loadState();
  const shown = (s: typeof st, id: string) => new Set([...R.dayRowsKept(seed, s, memberOf(s, id), NOW).byDay.values()].flat().map((x) => x.c));
  const target = [...shown(st, A)][0];
  const other = members.slice(1).filter((id) => shown(st, id).has(target));
  const b0 = R.dayRowsStats().builds;
  await inMoney(A, target);
  const st2 = await T.loadState();
  check("a client in Money at a company Crystal Ball showed: it is gone from the kept days at once", !!target && !shown(st2, A).has(target), target);
  check("...the others still see it, from their kept days", other.every((id) => shown(st2, id).has(target)) && R.dayRowsStats().builds === b0 + 1, { builds: R.dayRowsStats().builds - b0, others: other.length });
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [A]: [W.companies[15].id] }));
  await sameAsFresh("...and a follow after it", true);
  await mutate((s) => void delete s.money);
  check("...no client any more: offered again", shown(await T.loadState(), A).has(target));


  /* ---------- 2b. people on file (RN_PEOPLE_MOVES off): Crystal Ball reads no person, so a person added is carried ---------- */
  {
    const s = await T.loadState();
    const keysRead = new Set<string>();
    let valueScans = 0;
    const vals = new Proxy(s.values as object, {
      get: (t2, k, r) => (typeof k === "string" && keysRead.add(k), Reflect.get(t2, k, r)),
      has: (t2, k) => (typeof k === "string" && keysRead.add(k), Reflect.has(t2, k)),
      ownKeys: (t2) => (valueScans++, Reflect.ownKeys(t2)),
    });
    const spy = new Proxy(s as object, { get: (t2, k, r) => (k === "values" ? vals : Reflect.get(t2, k, r)) });
    // The spy's own graph, built before the counting starts; then every read of its people is counted.
    const c = T.tableInternals.graph(seed, spy as never).contacts;
    const pids = new Set([...c.values()].map((p) => p.id));
    let contactReads = 0;
    const M = Map.prototype as unknown as Record<string | symbol, (...a: unknown[]) => unknown>;
    const counted = c as unknown as Record<string | symbol, unknown>;
    for (const k of ["get", "has", "values", "keys", "entries", "forEach", Symbol.iterator]) counted[k] = (...a: unknown[]) => (contactReads++, M[k].apply(c, a));
    keysRead.clear();
    valueScans = 0;
    let rows = 0;
    for (const id of members) rows += [...R.dayRowsFresh(seed, spy as never, memberOf(s, id), NOW).byDay.values()].flat().length;
    for (const k of ["get", "has", "values", "keys", "entries", "forEach", Symbol.iterator]) delete counted[k];
    const personKeys = [...keysRead].filter((k) => pids.has(k.slice(0, k.lastIndexOf("."))));
    check("Crystal Ball days read no person on file (the graph's people)", rows > 0 && pids.size > 0 && contactReads === 0, { rows, people: pids.size, contactReads });
    check("nor any fact on a person, and never every fact", personKeys.length === 0 && valueScans === 0, { personKeys: personKeys.slice(0, 5), valueScans });
  }
  check("the writer sees companies to add people at", pub.length >= 10, pub.length);
  for (let i = 0; i < 3; i++) await T.perform(tokenOf.get(W.WRITER.id)!, { type: "addPerson", companyId: pub[i * 3], engagementId: null, person: { name: `Made Upperson${String.fromCharCode(97 + i)}`, title: "VP Sales" } } as never, "http://127.0.0.1:1");
  await sameAsFresh("three people added (name and title)", true);
  await T.perform(tokenOf.get(W.WRITER.id)!, { type: "addPerson", companyId: pub[12], engagementId: null, person: { name: "Made Upperson Second", title: "Chief Revenue Officer", email: "made.second@example.com" } } as never, "http://127.0.0.1:1");
  await sameAsFresh("a person added with an email", true);
  await mutate((s) => {
    const p = arr(s, "contacts")[0];
    s.values = { ...obj(s, "values"), [`${p.id}.title`]: { value: "CEO", status: "live", at: new Date(NOW).toISOString(), by: W.WRITER.id } };
    s.contacts = [...arr(s, "contacts"), { id: "p_madeup_x", companyId: W.companies[7].id, engagementId: null, by: W.WRITER.id, at: new Date(NOW).toISOString() }];
  });
  await sameAsFresh("a person added and a person's title changed in one commit", true);
  await mutate((s) => {
    s.contacts = [...arr(s, "contacts"), { id: "p_madeup_y", companyId: W.companies[8].id, engagementId: null, by: W.WRITER.id, at: new Date(NOW).toISOString() }];
    s.values = { ...obj(s, "values"), [`${W.companies[8].id}.industry`]: { value: "Fintech", status: "live", at: new Date(NOW).toISOString(), by: W.WRITER.id } };
  });
  await sameAsFresh("a person and a fact on a company in one commit", false);
  // With people moves on (production), see scripts/test-crystal-carry-prod.mts.

  /* ---------- 3. writes it reads ---------- */
  await mutate((s) => {
    const p = obj(s, "profiles");
    const mine = (p[A] ?? {}) as Record<string, unknown>;
    s.profiles = { ...p, [A]: { ...mine, icpAt: new Date(NOW).toISOString() } };
  });
  await sameAsFresh("the member's profile", false);
  await mutate((s) => void (s.values = { ...obj(s, "values"), [`${W.companies[5].id}.industry`]: { value: "Fintech", status: "live", at: new Date(NOW).toISOString(), by: W.WRITER.id } }));
  await sameAsFresh("a fact on a company", false);
}

/* ---------- 4. the clock ---------- */
{
  const s = await T.loadState();
  const m = memberOf(s, members[1]);
  // A new UTC day has a list of days of its own, so it is worked out at midnight whatever the window. In the day's last half
  // hour these checks read from 23:30, so both windows end before midnight.
  const day = 86_400_000;
  const at = Math.min(NOW, (Math.floor(NOW / day) + 1) * day - 2 * CRYSTAL_KEEP_MS);
  R.dayRowsKept(seed, s, m, at);
  const b0 = R.dayRowsStats().builds;
  // The last moment of this member's window, and the first moment of the next one.
  const b = crystalBucket(m.id, at);
  let end = at;
  while (crystalBucket(m.id, end + 1000) === b) end += 1000;
  R.dayRowsKept(seed, s, m, end);
  check("inside the member's window: the kept days", R.dayRowsStats().builds === b0);
  R.dayRowsKept(seed, s, m, end + 1000 + CRYSTAL_KEEP_MS / 2);
  check("after the window: worked out again", R.dayRowsStats().builds === b0 + 1);
  const offsets = new Set(W.members.slice(0, 40).map((x) => crystalOffset(x.id)));
  check("members' windows start at different moments", offsets.size > 1, offsets.size);
}

/* ---------- 5. Google companies: blind, carried and identical ---------- */
{
  const G = await import("../lib/google/index");
  const A = members[2];
  const person = (i: number) => ({ key: `madeup${i}@perfco${i}.example`, email: `madeup${i}@perfco${i}.example`, name: `Made Up ${i}`, meetings: 1 + (i % 4), emails: i % 7, last: "2026-11-02", first: "2025-04-01", src: ["cal"] });
  const companies: Record<string, unknown> = {};
  for (let i = 20; i < 60; i++) companies[W.companies[i].id] = { domain: `perfco${i}.example`, people: [person(i)], meetings: 1 + (i % 4), last: "2026-11-02", first: "2025-04-01", months: ["2026-10", "2026-11"] };
  await mutate((s) => void (s.network = { ...obj(s, "network"), [A]: { cal: { at: new Date(NOW).toISOString(), companies, unmatched: 0, real: 3 } } }));
  let s = await T.loadState();
  const net = () => (s as unknown as { network: Record<string, never> }).network[A];
  const read = new Set<string>();
  const spy = new Proxy(s as object, {
    get: (t, k, r) => (typeof k === "string" && !clientsOnly(k) && read.add(k), Reflect.get(t, k, r)),
    has: (t, k) => (typeof k === "string" && read.add(k), Reflect.has(t, k)),
    ownKeys: (t) => (read.add("*"), Reflect.ownKeys(t)),
  });
  const list0 = G.companiesFresh(seed, spy as never, net(), NOW, memberOf(s, A));
  const blindRead = [...read].filter((k) => Ways.WARM_BLIND.has(k) || k === "*");
  check("a made-up network gives a Google company list", list0.length > 0, list0.length);
  check("Google companies read no part named blind", !blindRead.length, blindRead);
  G.companiesOf(seed, s, net(), NOW, memberOf(s, A));
  const c0 = G.companiesStats().carried;
  await mutate((s2) => void (s2.follows = { ...obj(s2, "follows"), [A]: [W.companies[21].id] }));
  await mutate((s2) => void (s2.ledger = [...arr(s2, "ledger"), { memberId: A, delta: 1, reason: "made-up", at: new Date(NOW).toISOString() }]));
  s = await T.loadState();
  const kept = JSON.stringify(G.companiesOf(seed, s, net(), NOW, memberOf(s, A)));
  check("Google companies carried across a follow and a credit", G.companiesStats().carried > c0);
  check("the carried Google companies are byte-identical to the list worked out anew", kept === JSON.stringify(G.companiesFresh(seed, { ...s } as never, net(), NOW, memberOf(s, A))));
  await mutate((s2) => void (s2.values = { ...obj(s2, "values"), [`${W.companies[22].id}.industry`]: { value: "Fintech", status: "live", at: new Date(NOW).toISOString(), by: W.WRITER.id } }));
  s = await T.loadState();
  const c1 = G.companiesStats().carried;
  const after = JSON.stringify(G.companiesOf(seed, s, net(), NOW, memberOf(s, A)));
  check("not carried across a fact on a company", G.companiesStats().carried === c1);
  check("and the list is the one worked out anew", after === JSON.stringify(G.companiesFresh(seed, { ...s } as never, net(), NOW, memberOf(s, A))));
  // A client in Money at a company Crystal Ball had marked in the list: the mark goes with it.
  const marked = [...R.crystalCompanyIds(seed, s, memberOf(s, A), NOW)].find((id) => G.companiesOf(seed, s, net(), NOW, memberOf(s, A)).some((x) => x.internal === id)) ?? W.companies[23].id;
  await inMoney(A, marked);
  s = await T.loadState();
  check("a client in Money: the list is the one worked out anew", JSON.stringify(G.companiesOf(seed, s, net(), NOW, memberOf(s, A))) === JSON.stringify(G.companiesFresh(seed, { ...s } as never, net(), NOW, memberOf(s, A))));
  await mutate((s2) => void delete s2.money);
}

/* ---------- 6. the seats at a company, indexed once per graph (storyCompanyFor) ---------- */
{
  const s = await T.loadState();
  const g = T.tableInternals.graph(seed, s);
  const ids = [...g.companies.keys()];
  const bad = ids.filter((c) => {
    const a = T.seatsAt(g, c).map((e) => e.id).join(",");
    const b = [...g.engagements.values()].filter((e) => e.companyId === c).map((e) => e.id).join(",");
    return a !== b;
  });
  check(`the seat index lists each company's seats in the graph's order, as the scan did (${ids.length} companies)`, !bad.length, bad.slice(0, 5));
}

/* ---------- 7. facts by record: one index per facts object, made again only when the facts changed ---------- */
{
  const flat = (ix: Map<string, Map<string, unknown>>) => JSON.stringify([...ix].map(([id, m]) => [id, [...m]]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const fresh = (all: Record<string, unknown>) => {
    const out = new Map<string, Map<string, unknown>>();
    for (const k in all) {
      const dot = k.lastIndexOf(".");
      if (dot < 0) continue;
      const id = k.slice(0, dot);
      if (!out.has(id)) out.set(id, new Map());
      out.get(id)!.set(k.slice(dot + 1), all[k]);
    }
    return out;
  };
  const s0 = await T.loadState();
  const i0 = T.tableInternals.byRecord(s0, "values");
  await mutate((s) => void (s.follows = { ...obj(s, "follows"), [members[3]]: [W.companies[40].id] }));
  const s1 = await T.loadState();
  const i1 = T.tableInternals.byRecord(s1, "values");
  check("a follow keeps the facts object, and its index is the one already made", s1 !== s0 && s1.values === s0.values && i1 === i0);
  check("which is the index made anew from the facts", flat(i1 as never) === flat(fresh(s1.values as never)));
  await mutate((s) => void (s.values = { ...obj(s, "values"), [`${W.companies[41].id}.industry`]: { value: "Fintech", status: "live", at: new Date(NOW).toISOString(), by: W.WRITER.id } }));
  const s2 = await T.loadState();
  const i2 = T.tableInternals.byRecord(s2, "values");
  check("a new fact makes a new index, with the fact in it", i2 !== i1 && (i2.get(W.companies[41].id)?.get("industry") as { value?: string } | undefined)?.value === "Fintech");
  check("equal to the index made anew from the facts", flat(i2 as never) === flat(fresh(s2.values as never)));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
