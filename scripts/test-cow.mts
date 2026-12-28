/**
 * Copy on write for the state (lib/cow.ts), in process, on made-up data:
 *
 *   npx tsx scripts/test-cow.mts
 *
 *  1. Thousands of random changes (sets, deletes, pushes, pops, splices, sorts, a cut length, fresh objects holding
 *     drafts, a part moved or shared, an own "__proto__" key) give on a draft exactly what they give on a deep copy, and
 *     never change the state the draft was made of.
 *  2. What a change never touched stays the very object it was (shared with the state before), and touched() names
 *     the top-level parts that changed.
 *  3. A value a change returned reads as the result (settle); after finish a draft refuses writes; structuredClone and
 *     JSON.stringify of a draft give what it reads.
 *  4. The save in lib/table.ts uses it: a change's answer and the state in memory are what a deep copy gave.
 */
import { dice } from "./dice.mjs";
import { isDeepStrictEqual } from "node:util";
import { draftOf, isDraft, peek, readOf } from "../lib/cow";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 800)}`}`);
};

let rnd = dice(3);
const int = (n: number) => Math.floor(rnd() * n);
type J = Record<string, unknown> | unknown[];

function makeTree(depth: number): J {
  if (rnd() < 0.4) return Array.from({ length: int(5) }, () => (depth > 0 && rnd() < 0.5 ? makeTree(depth - 1) : int(100)));
  const o: Record<string, unknown> = {};
  for (let i = 0, n = int(5); i < n; i++) o[`k${int(8)}`] = depth > 0 && rnd() < 0.5 ? makeTree(depth - 1) : rnd() < 0.5 ? `s${int(50)}` : int(100);
  return o;
}
/** A random path to an object or array inside `root`, read through `root` itself (a draft gives drafts). */
function walk(root: J, steps: number): J {
  let cur: J = root;
  for (let i = 0; i < steps; i++) {
    const keys = Object.keys(cur);
    const objs = keys.filter((k) => {
      const v = (cur as Record<string, unknown>)[k];
      return v !== null && typeof v === "object";
    });
    if (!objs.length) break;
    cur = (cur as Record<string, unknown>)[objs[int(objs.length)]] as J;
  }
  return cur;
}

/** One random change, the same choices (from the same seed) on the draft and on the copy. */
function change(root: J, seedX: number) {
  const save = rnd;
  rnd = dice(seedX);
  const ops = 1 + int(4);
  for (let n = 0; n < ops; n++) {
    const at = walk(root, int(4));
    const op = int(11);
    if (Array.isArray(at)) {
      if (op === 0) at.push(int(100), { fresh: int(9) });
      else if (op === 1) at.pop();
      else if (op === 2 && at.length) at.splice(int(at.length), 1 + int(2), "spliced");
      else if (op === 3) at.sort((a, b) => String(a).localeCompare(String(b)));
      else if (op === 4) at.length = int(at.length + 1);
      else if (op === 5) at.unshift("first");
      else if (op === 6 && at.length) at[int(at.length)] = { held: walk(root, 1) };
      else if (op === 7) at.reverse();
      else at[at.length] = int(100);
    } else {
      const o = at as Record<string, unknown>;
      const keys = Object.keys(o);
      const k = keys.length && rnd() < 0.6 ? keys[int(keys.length)] : `n${int(6)}`;
      if (op === 0) delete o[k];
      else if (op === 1) o[k] = int(1000);
      else if (op === 2) o[k] = { made: int(9), from: walk(root, 2) };
      else if (op === 3) o[k] = walk(root, 1 + int(2));
      else if (op === 4) {
        const v = o[k];
        if (v && typeof v === "object" && !Array.isArray(v)) (v as Record<string, unknown>).deep = int(9);
      } else if (op === 5) Object.defineProperty(o, "__proto__", { value: { odd: int(9) }, writable: true, enumerable: true, configurable: true });
      else if (op === 6) Object.assign(o, { assigned: int(9) });
      else if (op === 7) for (const kk of Object.keys(o)) if (typeof o[kk] === "number") o[kk] = (o[kk] as number) + 1;
      else o[k] = `t${int(9)}`;
    }
  }
  rnd = save;
}

const hasDraft = (v: unknown, seen: Set<unknown>): boolean => {
  if (v === null || typeof v !== "object" || seen.has(v)) return false;
  if (isDraft(v)) return true;
  seen.add(v);
  return Object.values(v).some((c) => hasDraft(c, seen));
};

/* ---------- 1. random changes ---------- */
{
  let same = 0;
  let differ: unknown = null;
  let baseKept = true;
  let shared = true;
  for (let t = 0; t < 3000; t++) {
    const base = { a: makeTree(3), b: makeTree(3), c: makeTree(2), untouched: makeTree(3) } as Record<string, unknown>;
    const snapshot = structuredClone(base);
    const ref = structuredClone(base) as Record<string, unknown>;
    const seedX = 1 + int(2 ** 30);
    const d = draftOf(base);
    const root = d.root as Record<string, unknown>;
    const parts = { a: root.a, b: root.b, c: root.c } as Record<string, unknown>;
    change(parts as J, seedX);
    const refParts = { a: ref.a, b: ref.b, c: ref.c } as Record<string, unknown>;
    change(refParts as J, seedX);
    // The change ran on a holder of the parts: write them back the same way on both.
    for (const k of ["a", "b", "c"]) {
      root[k] = parts[k];
      ref[k] = refParts[k];
    }
    const out = d.finish();
    if (isDeepStrictEqual(out, ref) && isDeepStrictEqual(Object.keys(out), Object.keys(ref))) same++;
    else differ ??= { t, out, ref };
    if (!isDeepStrictEqual(base, snapshot)) baseKept = false;
    if ((out as Record<string, unknown>).untouched !== base.untouched) shared = false;
    if (hasDraft(out, new Set())) shared = false;
  }
  check("3,000 random changes on a draft give what they give on a deep copy", same === 3000, { same, ...(differ ? { differ: String(JSON.stringify(differ)).slice(0, 600) } : {}) });
  check("the state a draft was made of is never changed", baseKept);
  check("a part no change touched is the very object it was, and no draft is left in a result", shared);
}

/* ---------- 2. sharing and touched() ---------- */
{
  const big = { values: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`v${i}`, { value: i, by: "m1" }])), ledger: Array.from({ length: 500 }, (_, i) => ({ memberId: `m${i % 7}`, delta: 1 })), follows: { m1: ["c1"], m2: ["c2"] }, flags: { x: true } };
  const d = draftOf(big);
  const s = d.root;
  s.values.v7.value = 70;
  s.ledger.push({ memberId: "m9", delta: -1 });
  const total = s.ledger.reduce((n, l) => n + l.delta, 0);
  const out = d.finish();
  check("reads see the change's own writes (a total over the ledger)", total === 499);
  check("only the path written is copied: the other facts are the very objects they were", out.values !== big.values && out.values.v7 !== big.values.v7 && out.values.v8 === big.values.v8 && out.ledger[3] === big.ledger[3]);
  check("parts nothing changed are shared whole (follows, flags)", out.follows === big.follows && out.flags === big.flags);
  check("touched() names the top-level parts that changed", isDeepStrictEqual([...d.touched()].sort(), ["ledger", "values"]), [...d.touched()]);
  check("the state before is untouched", big.values.v7.value === 7 && big.ledger.length === 500);
  const d2 = draftOf(big);
  void d2.root.values.v1.value;
  check("a change that only reads gives back the state itself", d2.finish() === big && d2.touched().size === 0);
}

/* ---------- what every object and list can do works on a draft as on the plain thing ---------- */
{
  const plain = () => ({ list: [3, 1, 2, 1], rows: [{ id: "a", n: 1 }, { id: "b", n: 2 }], rec: { x: 1, y: { z: 2 }, toString: undefined as unknown }, when: new Date(86_400_000) });
  type P = ReturnType<typeof plain>;
  const uses: Record<string, (s: P) => unknown> = {};
  for (const m of Object.getOwnPropertyNames(Array.prototype)) {
    if (m === "constructor" || m === "length") continue;
    const arg = new Map<string, unknown[]>(Object.entries({ at: [1], concat: [[9]], copyWithin: [0, 2], fill: [7, 1, 2], includes: [1], indexOf: [1], lastIndexOf: [1], join: ["-"], push: [5, 6], slice: [1, 3], splice: [1, 1, 8, 9], unshift: [0], with: [0, 5], toSpliced: [1, 1], flat: [] }));
    const fn: Record<string, unknown> = { __proto__: null, reduce: (a: number, b: number) => a + b, reduceRight: (a: number, b: number) => a - b, sort: (a: number, b: number) => a - b, toSorted: (a: number, b: number) => b - a };
    uses[`list.${m}`] = (s) => {
      const f = (s.list as unknown as Record<string, (...a: unknown[]) => unknown>)[m];
      const r = f.call(s.list, ...(arg.get(m) ?? (["pop", "shift", "reverse", "keys", "values", "entries", "toString", "toLocaleString", "toReversed"].includes(m) ? [] : [fn[m] ?? ((x: number) => x > 1)])));
      return r !== null && typeof r === "object" && typeof (r as Iterator<unknown>).next === "function" ? [...(r as Iterable<unknown>)] : r;
    };
  }
  Object.assign(uses, {
    "rows.find then write": (s: P) => ((s.rows.find((r) => r.id === "b")!.n = 5), s.rows.map((r) => r.n)),
    "spread and for...of": (s: P) => [[...s.list], { ...s.rec.y }, s.rows.flatMap((r) => [r.id])],
    "Array.isArray, from, length": (s: P) => [Array.isArray(s.list), Array.isArray(s.rec), Array.from(s.list), s.list.length],
    "Object.keys, values, entries, assign, fromEntries": (s: P) => [Object.keys(s.rec), Object.values(s.rec.y), Object.entries(s.rec.y), Object.assign({}, s.rec.y), Object.fromEntries(Object.entries(s.rec.y))],
    "hasOwnProperty, Object.hasOwn, in": (s: P) => [s.rec.hasOwnProperty("x"), s.rec.hasOwnProperty("q"), Object.hasOwn(s.rec, "y"), "x" in s.rec, "q" in s.rec, s.rec.y.propertyIsEnumerable("z"), s.list.hasOwnProperty(1)],
    "toString, valueOf, String()": (s: P) => [s.rec.y.toString(), String(s.rec.y), String(s.list), `${s.list}`, s.rec.y.toLocaleString(), s.rec.y.valueOf() === s.rec.y, Object.prototype.toString.call(s.list)],
    "prototype and instanceof": (s: P) => [Object.getPrototypeOf(s.rec) === Object.prototype, Object.getPrototypeOf(s.list) === Array.prototype, (s.list as unknown) instanceof Array, (s.rec as unknown) instanceof Object, s.list.constructor === Array],
    "a Date": (s: P) => [s.when instanceof Date, s.when.getTime(), s.when.toISOString(), JSON.stringify(s.when), ((s.rec as Record<string, unknown>).on = new Date(5)), ((s.rec as Record<string, unknown>).on as Date).toISOString()],
    "delete, then read": (s: P) => [delete (s.rec as Record<string, unknown>).x, s.rec.x, Object.keys(s.rec)],
    "JSON and structuredClone": (s: P) => [JSON.stringify(s.rows), structuredClone(s.rec.y)],
  });
  const bad = Object.entries(uses).filter(([, f]) => {
    const p = plain();
    const base = plain();
    const d = draftOf(base);
    const [want, got] = [structuredClone(f(p)), structuredClone(f(d.root as P))];
    return !isDeepStrictEqual(got, want) || !isDeepStrictEqual(d.finish(), p) || !isDeepStrictEqual(base, plain());
  });
  check(`every method of a list, and what any object can do, gives the same answer and the same result on a draft (${Object.keys(uses).length} uses)`, Object.keys(uses).length > 45 && !bad.length, bad.map(([k]) => k));
}

/* ---------- 3. answers, writes after, structuredClone ---------- */
{
  const base = { members: [{ id: "m1", name: "Ari" }, { id: "m2", name: "Bea" }], n: 1 };
  const d = draftOf(base);
  const m = d.root.members.find((x) => x.id === "m2")!;
  m.name = "Bea B";
  const kept = d.root.members[0];
  const clone = structuredClone({ m, list: d.root.members });
  check("structuredClone of a draft clones what it reads", !isDraft(clone.m) && clone.m.name === "Bea B" && clone.list[1].name === "Bea B" && clone.list.length === 2);
  check("JSON.stringify of a draft gives what it reads", JSON.stringify(d.root) === JSON.stringify({ members: [{ id: "m1", name: "Ari" }, { id: "m2", name: "Bea B" }], n: 1 }));
  const out = d.finish();
  const answer = d.settle({ m, kept });
  check("a change's answer reads as the result (no draft left in it)", answer.m === out.members[1] && !isDraft(answer.m) && answer.kept === base.members[0]);
  let refused = false;
  try {
    m.name = "late";
  } catch {
    refused = true;
  }
  check("after finish a draft refuses writes, and the result is unchanged", refused && out.members[1].name === "Bea B");
  check("Array.isArray and iteration work on a draft array", (() => {
    const dd = draftOf({ list: [1, 2, 3] });
    return Array.isArray(dd.root.list) && [...dd.root.list].join() === "1,2,3" && dd.root.list.map((v) => v * 2).join() === "2,4,6";
  })());
}

/* ---------- 4. the save uses it ---------- */
{
  // peek: what a draft holds now, for a pass that only reads, with no draft for each value it reads.
  const base = { rows: Array.from({ length: 5 }, (_, i) => ({ n: i })), other: { a: 1 } };
  const d = draftOf(base);
  const r = d.root as typeof base;
  check("peek of an untouched part is the base itself", peek(r.rows) === base.rows);
  r.rows[2].n = 20;
  r.rows.push({ n: 5 });
  const seen = peek(r.rows);
  check("peek sees a change below and a value added", seen.map((x) => x.n).join(",") === "0,1,20,3,4,5" && seen !== base.rows && seen[0] === base.rows[0], seen.map((x) => x.n));
  check("peek leaves the base as it was", base.rows.length === 5 && base.rows[2].n === 2);
  check("peek of what is not a draft is itself", peek(base.other) === base.other && peek(5) === 5);
  const out = d.finish() as typeof base;
  check("and after finish, peek reads the result", peek(r.rows) === out.rows || peek(r.rows).map((x) => x.n).join(",") === "0,1,20,3,4,5");
}
{
  // readOf: the whole draft as it is now with no draft anywhere in it, for a pass that reads the whole state.
  const base = { rows: Array.from({ length: 4 }, (_, i) => ({ n: i, deep: { k: i } })), other: { a: 1 }, map: { x: { v: 1 }, y: { v: 2 } } };
  const d = draftOf(base);
  const r = d.root as typeof base;
  check("readOf of an untouched draft is the base itself", readOf(r) === base && readOf(r.rows) === base.rows);
  void r.rows[1].deep.k;
  check("reading makes no difference to it", readOf(r) === base);
  r.rows[2].deep.k = 20;
  r.map.y.v = 3;
  (r as Record<string, unknown>).moved = r.other;
  const v = readOf(r) as typeof base & { moved: { a: number } };
  const noDraft = (x: unknown): boolean => x === null || typeof x !== "object" || (!isDraft(x) && Object.values(x as object).every(noDraft));
  check("readOf holds no draft at any depth", noDraft(v));
  check("readOf sees every change", v.rows[2].deep.k === 20 && v.map.y.v === 3 && v.moved.a === 1 && v.rows.length === 4, v);
  check("readOf shares what did not change", v.other === base.other && v.rows[0] === base.rows[0] && v.map.x === base.map.x && v.rows[2] !== base.rows[2]);
  check("and the base is as it was", base.rows[2].deep.k === 2 && base.map.y.v === 2 && !("moved" in base));
  const out = d.finish() as typeof base;
  check("after finish it is the result", readOf(r) === out);
}
{
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const dir = mkdtempSync(path.join(tmpdir(), "rn-cow-"));
  mkdirSync(path.join(dir, "data"));
  process.env.RN_DATA_DIR = path.join(dir, "data");
  process.env.RN_INTEL_SEED = path.join(dir, "seed.json");
  writeFileSync(process.env.RN_INTEL_SEED, JSON.stringify({ members: [{ id: "mem_cw1", name: "Ari Cowqb", email: "cw1@example.com", title: "Fractional CMO", token: "tok-cow-1-x0000" }], companies: [], engagements: [], contacts: [] }));
  writeFileSync(path.join(dir, "data", "intel.json"), JSON.stringify({ ledger: [{ memberId: "mem_cw1", delta: 3, reason: "signup", ref: "signup", at: "2026-11-01T00:00:00.000Z" }], values: { "c_x.hq": { value: "Austin, TX", by: "mem_cw1", at: "2026-11-01T00:00:00.000Z", status: "live" } } }));
  const T = await import("../lib/table");
  const before = await T.loadState();
  const valuesBefore = before.values;
  await T.updateConnector((_c, s) => {
    (s as unknown as { setupDrafts: Record<string, unknown> }).setupDrafts = { ...((s as unknown as { setupDrafts?: Record<string, unknown> }).setupDrafts ?? {}), cow: 1 };
  });
  const after = await T.loadState();
  check("a save copies only what changed: the facts are the very object they were", after !== before && after.values === valuesBefore && (after as unknown as { setupDrafts: Record<string, number> }).setupDrafts.cow === 1);
  await T.saved();
  const disk = JSON.parse(readFileSync(path.join(dir, "data", "intel.json"), "utf8"));
  check("and the file has the change", disk.setupDrafts?.cow === 1 && disk.values["c_x.hq"].value === "Austin, TX");
  // A tap in Money (RN_MONEY) copies the member's own record: not a fact, not the ledger, not another member's Money.
  await T.tableInternals.mutate((s) => void (s.money = { mem_cw1: { clients: [] }, mem_cw2: { clients: [{ id: "mc_other", name: "Kestrel Bio", terms: [], from: "typed", at: "2026-12-01T00:00:00.000Z" }] } }));
  const had = await T.loadState();
  process.env.RN_PIPE2 = process.env.RN_MONEY = "1";
  const { moneyFor, moneyTap } = await import("../lib/moneyStore");
  const said = await moneyTap("tok-cow-1-x0000", { op: "addClient", name: "Norwood Dental", term: { amount: "$4,000" } });
  const has = await T.loadState();
  check("a tap in Money copies the member's own record and nothing else", !!said?.ok && has !== had && has.money!.mem_cw1.clients.length === 1 && had.money!.mem_cw1.clients.length === 0 && has.money!.mem_cw2 === had.money!.mem_cw2 && has.values === had.values && has.ledger === had.ledger, said);
  await moneyFor("tok-cow-1-x0000");
  check("...reading it copies nothing at all", (await T.loadState()) === has);
  await T.saved();
  check("...and the file has it", JSON.parse(readFileSync(path.join(dir, "data", "intel.json"), "utf8")).money.mem_cw1.clients[0].name === "Norwood Dental");
  // As the process ends: the app may still be writing beside the state (its spare copy), and a folder being written to can't be removed.
  process.once("exit", () => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* the system's own folder for passing files */
    }
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
