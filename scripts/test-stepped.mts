/**
 * Long work gives the server's thread back as it goes (lib/stepping.ts, lib/radar/steps.ts runSliced). The answer must be the
 * one worked out in one go: the same members ask for the same pages twice, each time in a server of its own.
 *
 *  - "whole": one member and one page at a time, no step ever given back;
 *  - "steps": every member at once, given back at every chance there is, so the pages' work is mixed as finely as it can be.
 *
 * In between, saves: a follow, a fact, a hidden name, and some that land while pages are half made. Every page of every member must
 * read the same. Made-up world, no server.
 *
 *  - "turns": first lists run one after another; what everybody waits for goes on while the list that asked for it first waits.
 *
 *  - "many": 25 members open Companies at once after a start: what they share is worked out once, and their first lists are
 *    done one after another, in the order they asked. Ways in from before stand ten minutes, and what was read across a change
 *    of Crystal Ball's passes is not kept.
 *
 *   npx tsx scripts/test-stepped.mts
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const how = process.env.STEPPED;
if (how) {
  // One moment for both, so nothing hangs on when each ran.
  const at = Number(process.env.STEPPED_AT);
  const RealDate = Date;
  let now = at;
  globalThis.Date = class extends RealDate {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [now]) as []));
    }
    static now() {
      return now;
    }
  } as DateConstructor;
  Math.random = () => 0.42;
  const T = await import("../lib/table");
  const F = await import("../lib/firstPage");
  const P = await import("../lib/paths");
  const W = await import("../lib/paths/ways");
  const G = await import("../lib/targetsPage");
  const D = await import("../lib/dayList");
  const R = await import("../lib/radar");
  const Fr = await import("../lib/fractionals");
  const Pe = await import("../lib/peers");
  const Gr = await import("../lib/grow");
  const { targetsAsk } = await import("../app/post/ui3/targetsModel");
  const S = await import("../lib/radar/steps");
  const people = JSON.parse(process.env.STEPPED_MEMBERS!) as { id: string; token: string; name: string }[];
  const out: Record<string, string> = {};
  /** By round: the answers for others that carry the full name of member 2, and of member 3. */
  const named: Record<string, number[]> = {};
  const full = [2, 3].map((i) => people[i].name);
  const print = (v: unknown) => createHash("sha256").update(JSON.stringify(v, (k, x) => (k === "version" || k === "waysAge" ? undefined : x)) ?? "none").digest("hex").slice(0, 16);
  const pages = (t: string): [string, () => Promise<unknown>][] => [
    ["Home", () => D.homeDay(t, "America/New_York")],
    ["Companies' first answer", () => F.firstPage(t, "?p=companies", { since: new Date(at - 2 * 86_400_000).toISOString() })],
    ["People's first answer", () => F.firstPage(t, "?p=people")],
    ["Companies' list", () => G.targetsPage(t, targetsAsk({ tab: "all" }))],
    ["Companies' opportunities", () => G.targetsPage(t, targetsAsk({ tab: "opps", qf: "hiring" }))],
    ["a search", () => G.targetsPage(t, targetsAsk({ tab: "all", q: "labs" }))],
    ["ways in", () => P.pathsView(t)],
    ["warm paths", () => W.warmView(t)],
    ["who you know", () => P.knownView(t)],
    ["Crystal Ball", () => R.radarView(t, null)],
    ["Fractionals", () => Fr.fractionalsView(t)],
    ["Fractionals' line on Home", () => Fr.fractionalsHome(t)],
    ["Peers", () => Pe.peersView(t)],
    ["Your map", () => Gr.growMap(t)],
    ["Home's map card", () => Gr.growTile(t)],
    ["the whole table", () => T.buildView(t)],
  ];
  if (how === "turns") {
    const seed = await T.loadSeed();
    const co = [...T.tableInternals.graph(seed, await T.loadState()).companies.keys()][5];
    let n = 0;
    const save = () => T.tableInternals.mutate((d) => void (d.values[`${co}.industry`] = { value: `Fintech ${++n}`, by: people[1].id, at: new Date().toISOString(), status: "live" } as never), { graph: true });
    /** `first` starts it in the second list, behind one that takes every turn the lists have. Does it still end for `other`, in no list? */
    const goesOn = async (first: () => unknown, other: () => Promise<unknown> | void) => {
      let on = true;
      let begun = () => {};
      const gate = new Promise<void>((ok) => (begun = ok));
      const ahead = S.inOrder(async () => {
        await gate;
        while (on) await S.inTurn();
      });
      const behind = S.inOrder(async () => {
        const going = first();
        begun();
        await going;
      });
      await gate;
      const ends = await Promise.race([Promise.resolve(other()).then(() => true), new Promise<boolean>((ok) => setTimeout(() => ok(false), 30_000))]);
      on = false;
      await Promise.all([ahead, behind]);
      return ends;
    };
    await save();
    out.save = String(await goesOn(save, save));
    const s1 = await T.loadState();
    out.prepare = String(await goesOn(() => T.tableInternals.prepare(seed, s1), () => T.tableInternals.prepare(seed, s1)));
    out.table = String(await goesOn(() => T.memberRecs(people[2].token), () => T.memberRecs(people[5].token)));
    console.log(`OUT ${JSON.stringify({ out })}`);
    process.exit(0);
  }
  if (how === "many") {
    const Sig = await import("../lib/radar/signals");
    const seed = await T.loadSeed();
    const ask = (t: string) => G.targetsPage(t, targetsAsk({ tab: "all" }));
    // What everybody shares first, so what follows is each member's own list.
    await ask(people[0].token);
    S.stretchReset();
    const builds = Sig.passStats().builds;
    const done: number[] = [];
    const t0 = performance.now();
    const at0: number[] = [];
    const rest = people.slice(1);
    await Promise.all(rest.map((m, i) => ask(m.token).then(() => (done.push(i), at0.push(performance.now() - t0)))));
    out.order = JSON.stringify(done);
    out.first = String(at0[0] / at0[at0.length - 1]);
    out.shared = JSON.stringify({ passes: Sig.passStats().builds - builds, made: G.targetsStats().made, members: people.length });
    // The passes everyone waits for, asked for first by a list that waits its turn.
    const T0 = await T.loadState();
    let on = true;
    let begun = () => {};
    const gate = new Promise<void>((ok) => (begun = ok));
    const ahead = S.inOrder(async () => { await gate; while (on) await S.inTurn(); });
    const hour = now + 2 * 3_600_000;
    const behind = S.inOrder(async () => { const p = Sig.standingSignalsSliced(seed, T0, hour); begun(); await p; });
    await gate;
    out.passes = String(await Promise.race([Sig.standingSignalsSliced(seed, T0, hour).then(() => true), new Promise<boolean>((ok) => setTimeout(() => ok(false), 30_000))]));
    on = false;
    await Promise.all([ahead, behind]);
    // Somebody else's change: the ways in from before stand (said by their age), and eleven minutes on they do not.
    const co = [...T.tableInternals.graph(seed, T0).companies.keys()][5];
    now += 1000;
    const change = (v: string) => T.tableInternals.mutate((d) => void (d.values[`${co}.industry`] = { value: v, by: people[1].id, at: new Date().toISOString(), status: "live" } as never), { graph: true });
    await change("Fintech");
    const age = async () => ((await ask(people[3].token)) as unknown as { targets: { waysAge?: number } }).targets.waysAge ?? 0;
    now += 5000;
    const soon = await age();
    now += 11 * 60_000;
    // One more, so the list is made again: from ways in of now, not from the ones before.
    await change("Healthcare");
    now += 5000;
    out.ways = JSON.stringify([soon, await age()]);
    // The passes are replaced while a member's Warm paths and Crystal Ball days are worked out: right for that page, never kept.
    const s2 = await T.loadState();
    const m = T.memberByToken(seed, people[4].token, s2)!;
    await Sig.freshPasses(seed, s2, now);
    Sig.taintState(s2);
    // Their days on these passes are in, so the change below lands while the map itself is worked out, not before it began.
    await (await import("../lib/radar")).warmCrystal(seed, s2, m, now);
    const one = W.warmReady(seed, s2, m, now);
    for (let i = 0; i < 3; i++) await S.handBack();
    Sig.untaintIfKept(seed, s2, now);
    const fresh = Sig.passesFresh(s2);
    const a = await one;
    const b = await W.warmReady(seed, s2, m, now);
    const c = await W.warmReady(seed, s2, m, now);
    out.kept = JSON.stringify([fresh, a === b, b === c]);
    console.log(`OUT ${JSON.stringify({ out })}`);
    process.exit(0);
  }
  const all = () => people.flatMap((m, i) => { const p = pages(m.token); return [...p.slice(i), ...p.slice(0, i)].map(([n, f]) => [m, n, f] as const); });
  const ask = async (round: string) => {
    const one = async (m: { id: string; token: string }, n: string, f: () => Promise<unknown>) => {
      const v = await f().then((x) => x, (e: unknown) => `failed: ${e instanceof Error ? e.message : e}`);
      out[`${round}: ${n}, member ${people.indexOf(m)}`] = print(v);
      const said = JSON.stringify(v) ?? "";
      full.forEach((name, i) => (named[round] ??= [0, 0]) && m !== people[2 + i] && said.includes(name) && named[round][i]++);
    };
    if (how === "whole") for (const m of people) for (const [n, f] of pages(m.token)) await one(m, n, f);
    else await Promise.all(all().map(([m, n, f]) => one(m, n, f)));
    // The next round is ten minutes on: nothing from before may still be given (lib/targetsPage.ts WAYS_STALE_MS).
    now += 11 * 60_000;
  };
  // A Free member's move for the day is stored the first time their Home is drawn, and their table names it: drawn before the first round.
  for (const m of people) await D.homeDay(m.token, "America/New_York");
  await ask("after the start");
  const v = await T.buildView(people[0].token);
  const open = v.companies.filter((c) => !c.hidden);
  await T.perform(people[0].token, { type: "follow", companyId: open[3].id, on: true } as never);
  await ask("after a follow");
  const { seed, state } = { seed: await T.loadSeed(), state: await T.loadState() };
  const co = [...T.tableInternals.graph(seed, state).companies.keys()][5];
  await T.tableInternals.mutate((d) => void (d.values[`${co}.industry`] = { value: "Fintech", by: people[1].id, at: new Date().toISOString(), status: "live" } as never));
  await ask("after a fact");
  await T.perform(people[2].token, { type: "settings", nameHidden: true });
  await ask("after a name was hidden");
  // Saves while pages are half made. Those may read either; what they leave kept is asked for after.
  const saves = async () => {
    await T.perform(people[1].token, { type: "follow", companyId: open[4].id, on: true } as never);
    await T.tableInternals.mutate((d) => void (d.values[`${co}.industry`] = { value: "Healthcare", by: people[1].id, at: new Date().toISOString(), status: "live" } as never));
    await T.perform(people[3].token, { type: "settings", nameHidden: true });
  };
  const during = [0, 0, 0];
  if (how === "whole") await saves();
  else {
    let done = 0;
    const going = all().map(([, , f]) => f().catch(() => null).finally(() => done++));
    during[2] = going.length;
    while (!done) await S.handBack();
    during[0] = done;
    await saves();
    during[1] = done;
    await Promise.all(going);
  }
  now += 11 * 60_000;
  await ask("after saves while pages were half made");
  console.log(`OUT ${JSON.stringify({ out, stretches: S.stretchStats(), during, named })}`);
  process.exit(0);
}

const { makeWorld, productionShape } = await import("./perf-world.mts");
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 700)}`}`);
};
const W = makeWorld({ companies: 1200, history: true });
productionShape(W);
const kits = mkdtempSync(path.join(tmpdir(), "rn-stepped-"));
process.once("exit", () => [W.dir, kits].forEach((d) => rmSync(d, { recursive: true, force: true })));
const members = (n: number) => JSON.stringify(W.ACTIVE.slice(0, n).map((m) => ({ id: m.id, token: m.token, name: m.name })));
const at = String(Math.floor(Date.now() / 86_400_000) * 86_400_000 - 12 * 3_600_000);
const run = (h: string, slice: string) => {
  const dir = path.join(kits, h);
  cpSync(W.dataDir, dir, { recursive: true });
  const env = { ...process.env, ...W.env("http://127.0.0.1:1"), RN_DATA_DIR: dir, RN_SLOW: "off", RN_KEPT_CHECK_MS: "0", RN_PASS_STALE_MIN_MS: "100000000", RN_SLICE_MS: slice, ...(h === "turns" ? { RN_VIEW_SLICE_MS: slice } : {}), STEPPED: h, STEPPED_AT: at, STEPPED_MEMBERS: members(h === "many" ? 25 : h === "turns" ? 6 : 5) };
  const r = spawnSync(process.execPath, ["--import", "tsx", new URL(import.meta.url).pathname], { env, encoding: "utf8", maxBuffer: 1 << 26 });
  const line = /^OUT (.*)$/m.exec(r.stdout ?? "");
  if (!line) throw new Error(`${h}: ${(r.stderr || r.stdout || "").slice(-1500)}`);
  return JSON.parse(line[1]) as { out: Record<string, string>; stretches: Record<string, { n: number; runs: number }>; during: number[]; named: Record<string, number[]> };
};
const whole = run("whole", "1000000000");
const steps = run("steps", "0.001");
const names = Object.keys(whole.out);
check(`the same ${names.length} answers were asked for`, names.length >= 200 && names.length === Object.keys(steps.out).length, [names.length, Object.keys(steps.out).length]);
/** What a page's long work gives the thread back at least, a run: about half of what it does at this size (the map: once, its members know few companies). */
const BACK = { first: 200, list: 14, ask: 4, warm: 60, crystal: 17, out: 8, fractionals: 6, reach: 10, peers: 7, ties: 4, map: 1 };
const backs = Object.fromEntries(Object.entries(steps.stretches).map(([k, t]) => [k, Math.round((t.n - t.runs) / Math.max(1, t.runs))]));
console.log(`     hand-backs a run: ${Object.entries(backs).map(([k, n]) => `${k} ${n}`).join(", ")}`);
for (const [k, least] of Object.entries(BACK)) check(`work really ran in steps: ${k}`, backs[k] >= least, backs);
check("the saves landed while pages were half made", steps.during[0] > 0 && steps.during[1] < steps.during[2], steps.during);
for (const page of [...new Set(names.map((n) => n.replace(/^[^:]*: /, "").replace(/, member \d+$/, "")))]) {
  const mine = names.filter((n) => n.includes(`: ${page}, member`));
  const off = mine.filter((n) => whole.out[n] !== steps.out[n]);
  check(`${page}: in steps and all at once, as in one go (${mine.length} answers)`, !off.length, off);
}
for (const [how, r] of [["in one go", whole], ["in steps", steps]] as const) {
  const [before, after, end] = ["after a fact", "after a name was hidden", "after saves while pages were half made"].map((x) => r.named[x]);
  check(`a name its member hides on their seats is in nobody else's answer, ${how}`, before.every((n) => n > 0) && after[0] === 0 && after[1] > 0 && end.every((n) => n === 0), r.named);
}
const say = (n: string) => new Set(Object.keys(whole.out).filter((k) => k.startsWith(n)).map((k) => whole.out[k])).size;
check("the answers are answers, not one empty thing", say("after a fact") > 30, say("after a fact"));
const turns = run("turns", "0.001").out;
check("a save goes on while the list that made it waits its turn", turns.save === "true", turns);
check("so does what every page of a state reads first", turns.prepare === "true", turns);
check("and what every table reads of every member", turns.table === "true", turns);
const many = run("many", "1").out;
{
  const order = JSON.parse(many.order) as number[];
  const shared = JSON.parse(many.shared) as { passes: number; made: number; members: number };
  // A list may wait for something other than its turn, so two neighbors can swap; nobody is passed by three.
  check("first lists asked for at once are done in the order they were asked", order.length === 24 && order.every((x, i) => Math.abs(x - i) <= 2), order);
  check("  the first long before the last, never all of them late", Number(many.first) < 0.4, many.first);
  check("  each worked out once, and the shared passes not again", shared.made === shared.members && shared.passes === 0, shared);
  check("a pass everyone reads goes on while the list that asked for it waits its turn", many.passes === "true", many.passes);
  const [soon, later] = JSON.parse(many.ways) as number[];
  check("ways in from before stand for a while after somebody else's change, said by their age", soon > 0, many.ways);
  check("  and never past ten minutes", later === 0, many.ways);
  const [fresh, sameAsOne, sameAfter] = JSON.parse(many.kept) as boolean[];
  check("Warm paths read across a change of the passes are not kept", fresh && !sameAsOne, many.kept);
  check("  the ones worked out after it are", sameAfter, many.kept);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
