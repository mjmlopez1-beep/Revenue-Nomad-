/**
 * What a kept pass can hold (lib/radar/pack.ts): every field of every type in it, read from the types themselves
 * (lib/radar/signals.ts KeptPasses), written and read back exactly. A field added later is generated here by itself; one of a type
 * the packer can't hold fails, and so does one whose name the log could not say (pack.ts FIELDS). Every value is made up. No server.
 *
 *   npx tsx scripts/test-pack.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { FIELDS, NotPlain, pack, unpack } from "../lib/radar/pack";
import { samples, typeIn, type Walk } from "./type-samples.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more)?.slice(0, 600)}`}`);
};
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const rest = async () => {};
const back = async (x: unknown) => (await unpack(await pack({ x: [x] }, rest), rest)).x as unknown[];
/** Exactly: the same types, keys in the same order, holes, -0 and NaN. */
const plainDates = (v: unknown): unknown => (v instanceof Date ? `date ${v.getTime()}` : Array.isArray(v) && v.some((x) => x instanceof Date) ? v.map(plainDates) : v);
const same = (a: unknown, b: unknown): boolean => isDeepStrictEqual(plainDates(a), plainDates(b)) && JSON.stringify(a, big) === JSON.stringify(b, big);
const big = (_k: string, v: unknown) => (typeof v === "bigint" ? `${v}n` : v);

{
  const { checker, type } = typeIn(path.join(ROOT, "lib/radar/signals.ts"), "KeptPasses");
  const w: Walk = { names: new Set(), bad: [] };
  const all: { part: string; x: unknown }[] = [];
  for (const p of checker.getPropertiesOfType(type)) {
    w.names.add(p.name);
    for (const x of samples(checker, checker.getTypeOfSymbol(p), w, p.name)) all.push({ part: p.name, x });
  }
  const lists = (part: string) => all.filter((x) => x.part === part).length;
  check("every type a kept pass holds is one the packer can hold", !w.bad.length, w.bad);
  check("the walk reached every part and the deep optional fields", ["detect", "standing", "fills", "counts"].every((k) => lists(k) > 0) && ["addOn", "keep", "salesCycle", "confirmed", "byStage", "opens", "onlyFor", "seenAt"].every((k) => w.names.has(k)), [...w.names]);
  check("every field's name can be said in the log (pack.ts FIELDS)", [...w.names].every((k) => FIELDS.has(k)), [...w.names].filter((k) => !FIELDS.has(k)));
  const wrong: string[] = [];
  let n = 0;
  for (const { part, x } of all)
    for (const one of Array.isArray(x) ? [x, ...x] : [x]) {
      n++;
      const got = await back(one).catch((e) => [`${(e as NotPlain).name} ${(e as NotPlain).type} ${(e as NotPlain).path?.join(".")}`]);
      if (!same(got, [one])) wrong.push(`${part}: ${JSON.stringify(one, big)?.slice(0, 120)}`);
    }
  check(`each generated value reads back exactly (${n} of them)`, n > 200 && !wrong.length, wrong.slice(0, 5));
  // All at once, as the file holds them: past one piece of rows, with what is shared shared again.
  const one = <T,>(part: string) => all.find((x) => x.part === part)!.x as T;
  const detect = Array.from({ length: 9000 }, (_, i) => one<unknown[]>("detect")[i % one<unknown[]>("detect").length]);
  const whole = { detect, standing: one("standing"), fills: one("fills"), counts: one("counts") };
  const lines = await pack(whole, rest);
  const got = (await unpack(lines, rest)) as typeof whole;
  check("a whole file of them: exactly, in pieces, and what was one object is one again", same(got, whole) && lines.length > 2 && got.detect[0] === got.detect[one<unknown[]>("detect").length], lines.length);
}
{
  // The check itself: a field of a type that can't be held is seen, by its path.
  const dir = mkdtempSync(path.join(tmpdir(), "rn-pack-"));
  const f = path.join(dir, "t.ts");
  writeFileSync(f, `class K { a = 1 }\nexport interface T { ok: string; deep?: { f?: () => void; any: any; un?: unknown; k?: K | null; sym: symbol; list: (string | K)[] } }\n`);
  const { checker, type } = typeIn(f, "T");
  const w: Walk = { names: new Set(), bad: [] };
  samples(checker, type, w, "T");
  rmSync(dir, { recursive: true, force: true });
  check("a new field that can't be held fails this suite: a function, any, unknown, a class, a symbol, one in a list", ["deep.f", "deep.any", "deep.un", "deep.k", "deep.sym", "deep.list[]"].every((k) => w.bad.some((b) => b.startsWith(`T.${k}:`))), w.bad);
}

/* ---------- values no type says ---------- */
{
  const bare = Object.assign(Object.create(null), { a: 1 });
  const own = JSON.parse('{"__proto__":{"x":1},"b":2}');
  const VALUES: [string, unknown][] = [
    ["undefined in a field and in a list", { a: undefined, b: [1, undefined, "x"] }],
    ["a list with a hole", [1, , 3]], // eslint-disable-line no-sparse-arrays
    ["a list of objects and plain values", [{ a: 1 }, null, "x", { a: 1 }]],
    ["a list of nothing", []],
    ["a Map with plain values, with objects as keys, and one in another", new Map<unknown, unknown>([["a", 1], [2, "b"], [{ k: 1 }, new Map([["z", undefined]])], [undefined, null]])],
    ["a Set of both", new Set<unknown>(["a", 1, { b: [1] }, undefined])],
    ["a bigint, NaN, -0 and the infinities", [1n, NaN, -0, Infinity, -Infinity, { n: -0, m: NaN }]],
    ["dates", [new Date(0), new Date(NaN), { d: new Date(1.7e12) }]],
    ["an object with no class", bare],
    ["a field named __proto__", own],
    ["keys that look like the file's own marks", { oa: 1, "s\u0001": 2, "": 3, "0": 4 }],
  ];
  for (const [name, v] of VALUES) {
    const got = await back(v).catch((e) => String(e));
    check(`${name}: exactly`, same((got as unknown[])[0], v) && (v !== own || (Object.hasOwn((got as object[])[0], "__proto__") && Object.getPrototypeOf((got as object[])[0]) === Object.prototype)) && (v !== bare || Object.getPrototypeOf((got as object[])[0]) === null), got);
  }
  const holes = (await back([1, , 3])) as unknown[][]; // eslint-disable-line no-sparse-arrays
  check("a hole is a hole again, not undefined", !(1 in holes[0]) && holes[0].length === 3);
}
{
  // What can't be held says what and where, and never a value.
  class Secretive {
    name = "Dana Kestrel";
  }
  const loop: Record<string, unknown> = { fn: "Sales" };
  loop.co = loop;
  const at = async (x: Record<string, unknown>) => pack({ detect: [x] }, rest).then(() => null, (e) => e as NotPlain);
  const cases: [string, Record<string, unknown>, string, string][] = [
    ["a class", { co: { name: "Acme", fit: new Secretive() } }, "class Secretive", "detect.[].co.fit"],
    ["a function", { inv: { addOn: { companyId: () => 1 } } }, "function", "detect.[].inv.addOn.companyId"],
    ["a symbol in a list", { recent: [{ fn: Symbol("Acme") }] }, "symbol", "detect.[].recent.[].fn"],
    ["a loop", loop, "a loop", "detect.[].co"],
    ["under a key that is no field (an id, a name)", { lead: { ft: { "Dana Kestrel": () => 1 } } }, "function", "detect.[].lead.ft.*"],
  ];
  const long = await pack({ detect: [...Array.from({ length: 5000 }, () => ({ fn: "Sales" })), { fn: () => 1 }] }, rest).then(() => null, (e) => e as NotPlain);
  check("in a long list: the same path", long?.path.join(".") === "detect.[].fn", long?.path);
  for (const [name, x, type, where] of cases) {
    const e = await at(x);
    check(`${name}: said by its type and its path`, e instanceof NotPlain && e.name === "NotPlain" && e.type === type && e.path.join(".") === where && !/Acme|Dana|Sales/.test(`${e.message} ${e.type} ${e.path}`), { type: e?.type, path: e?.path });
  }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
