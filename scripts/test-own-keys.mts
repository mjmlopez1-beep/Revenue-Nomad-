/**
 * Own keys only (lib/ownKeys.ts): what comes from outside, and the saved state, never hold "__proto__" as a key. "constructor" and
 * "prototype" are ordinary words and stay (scripts/test-kept-words.mts takes them through a restart).
 *
 *   npx tsx scripts/test-own-keys.mts
 *
 *  1. The reader: that key goes, at any depth and however it is spelled; everything else reads as JSON.parse gives it.
 *  2. The saved state: one that holds it opens, without it, with every other record as it was, and one log line says how many
 *     went and from which parts, never a key or a value. Nothing is said when none did.
 *     The same after a member adds a company and closes their account through the routes, with such keys in what they send.
 *  3. A change: a draft reads one it does not hold as nothing, and holds one written as a value of its own.
 *  4. The doors: every API route, and every file that reads another service's answer, reads through it.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { draftOf, readOf } from "../lib/cow";
import { bodyOf, ownKeys, ownOf, parseKept, parseOwn } from "../lib/ownKeys";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const WORDS = ["__proto__", "constructor", "prototype"];
const shared = () => [Object.prototype, Object, Array.prototype, Function.prototype, String.prototype].map((o) => Reflect.ownKeys(o).map(String).join());
const before = shared();
const GONE = ["__proto__"];
const held = (v: unknown, at = "$"): string[] => (v === null || typeof v !== "object" ? [] : Object.keys(v).flatMap((k) => [...(GONE.includes(k) ? [`${at}.${k}`] : []), ...held(Object.getOwnPropertyDescriptor(v, k)!.value, `${at}.${k}`)]));

async function main() {
  console.log("1. The reader");
  for (const w of GONE) {
    const odd = `\\u00${w.charCodeAt(0).toString(16)}${w.slice(1)}`;
    for (const [how, k] of [["as it is", w], ["spelled with an escape", odd]] as const) {
      const text = `{"a":1,"${k}":{"x":1},"b":[{"${k}":2,"c":{"${k}":[1],"d":"${w}"}}],"e":null}`;
      check(`${w}, ${how}: gone at every depth, the rest stays`, isDeepStrictEqual(parseOwn(text), { a: 1, b: [{ c: { d: w } }], e: null }), held(parseOwn(text)));
    }
  }
  for (const w of ["constructor", "prototype"]) {
    const text = `{"a":1,"${w}":{"x":1},"b":[{"${w}":2}]}`;
    const x = parseOwn(text);
    check(`${w}: an ordinary word, it stays, and a record without it reads as nothing`, JSON.stringify(x) === text && ownOf(x, w)?.x === 1 && ownOf({}, w) === undefined && ownOf({ [w]: 0 }, w) === 0);
  }
  check("no word every object answers to reads as something in a record without it", ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"].every((w) => ownOf({}, w) === undefined) && ownOf(null, "a") === undefined);
  const plain = '{"a":[1,"two",{"prototypes":3,"proto":4,"constructors":{"x":null}}],"b":"constructor","c":"\\u0041\\u00e9"}';
  check("names that only look alike, and the words as values, stay", isDeepStrictEqual(parseOwn(plain), JSON.parse(plain)));
  check("a value that is no object reads as it is", parseOwn("null") === null && parseOwn('"constructor"') === "constructor" && ownKeys(undefined) === undefined);
  const deep = `${'{"a":'.repeat(3000)}{"__proto__":1}${"}".repeat(3000)}`;
  check("a very deep one is read without running out of room", (() => (parseOwn(deep), true))());
  check("text that is not JSON is refused as JSON.parse refuses it", (() => { try { parseOwn("{"); return false; } catch (e) { return e instanceof SyntaxError; } })());
  check("a request's body reads the same way", isDeepStrictEqual(await bodyOf(new Request("https://x.example", { method: "POST", body: '{"__proto__":{"x":1},"op":"a"}' })), { op: "a" }));

  console.log("2. The saved state");
  const dir = mkdtempSync(path.join(tmpdir(), "own-keys-"));
  process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
  const ago = new Date(Date.now() - 86_400_000).toISOString();
  const seedText = JSON.stringify({ builtAt: ago, members: [{ id: "m_a", name: "Ari Keys", email: "ari@example.com", title: "Fractional CRO", token: "tok-own-keys" }], companies: [{ id: "c_a", fields: { name: "Keysco Works", website: "keysco.example" } }], engagements: [], contacts: [] });
  writeFileSync(path.join(dir, "intel-seed.json"), seedText.replace('"fields":{', '"fields":{"__proto__":{"x":1},'));
  const state = { ledger: [], unlocks: {}, values: {}, seen: { m_a: ago }, follows: { m_a: ["c_a"] }, profiles: { m_a: { onboarded: true, function: "Sales" } } };
  const text = JSON.stringify(state);
  writeFileSync(path.join(dir, "intel.json"), text.replace('"follows":{', '"follows":{"__proto__":{"x":1},').replace('"onboarded"', '"__proto__":{"y":2},"onboarded"'));
  Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "own-keys-test", RN_LOGO_LOOKUP: "off", RN_OWNSITES: "1" });
  for (const k of ["DATABASE_URL", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN", "RN_REQUIRE_SEED"]) delete process.env[k];
  const T = await import("../lib/table");
  const lines: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  const s = (await T.loadState()) as unknown as Record<string, unknown>;
  check("a state that holds them opens without them", held(s).length === 0, held(s));
  check("and every other record is there", Object.entries(state).every(([k, v]) => isDeepStrictEqual(s[k], v)), Object.keys(s));
  check("so does the seed", held(await T.loadSeed()).length === 0);
  const ours = () => lines.filter((l) => l.startsWith("own-keys:")).sort();
  check("one line each says how many went and from which parts, no key or value", isDeepStrictEqual(ours(), ["own-keys: 1 dropped as the seed was read, in companies", "own-keys: 2 dropped as the state was read, in follows, profiles"]), ours());
  parseKept('{"profiles":{"constructor":{"a":"__proto__"}},"b":"x"}', "state");
  check("nothing is said when nothing went", ours().length === 2, ours());
  parseKept('{"__proto__":{"a":1},"b":2}', "state");
  check("one at the top is said without its name", ours().includes("own-keys: 1 dropped as the state was read, in (top)"), ours());
  console.warn = warn;
  await T.tableInternals.mutate((d) => void ((d as unknown as { follows: Record<string, string[]> }).follows.m_a = []));
  check("the file written next holds none", held(JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"))).length === 0);

  {
    // The connector and a member's own closing, through their routes.
    const { NextRequest } = await import("next/server");
    const send = async (route: string, body: string) => {
      const { POST } = (await import(`../app/api/${route}/route`)) as { POST: (r: unknown) => Promise<Response> };
      const r = await POST(new NextRequest(`https://post.example.com/api/${route}`, { method: "POST", headers: { cookie: "rn_table=tok-own-keys", origin: "https://post.example.com", host: "post.example.com", "content-type": "application/json" }, body }));
      return { status: r.status, body: (await r.json()) as { error?: string } };
    };
    const count = async () => Object.keys(((await T.loadState()) as unknown as { companies?: object[] }).companies ?? []).length;
    const had = await count();
    for (const [how, people] of [["a word", '"Ann"'], ["an object", '{"name":"Ann"}'], ["a list of words", '["Ann"]'], ["a list with nothing in it", "[null]"], ["a list of lists", '[["Ann"]]']]) {
      const r = await send("table", `{"action":{"type":"add","company":"Peoplesco","companyFields":{"industry":"SaaS"},"people":${people}}}`);
      check(`people sent as ${how}: a plain 400 that names it, and nothing saved`, r.status === 400 && /^People has to be a list/.test(r.body.error ?? "") && (await count()) === had, r);
    }
    const r1 = await send("table", '{"action":{"type":"add","company":"Peoplesco","people":[{"name":"Ann Bell","title":"CEO"}]}}');
    check("people sent as a list still go in", r1.status === 200 && (await count()) === had + 1, r1);
    const r2 = await send("account", '{"op":"close","confirm":true,"constructor":{"a":1},"reason":{"__proto__":{"a":1},"prototype":{"b":1},"why":"other","note":"Bye"}}');
    const after = (await T.loadState()) as unknown as Record<string, unknown>;
    check("a member closes their account, and none is kept", r2.status === 200 && !!after.closures && held(after).length === 0, [r2, held(after)]);
  }

  console.log("3. A change");
  for (const w of WORDS) {
    const base = JSON.parse(`{"a":{"y":2},"b":{"${w}":{"x":1}}}`) as Record<string, Record<string, Record<string, unknown>>>;
    const was = JSON.stringify(base);
    const d = draftOf(base);
    check(`${w}: a record without it reads as nothing there`, d.root.a[w] === undefined);
    (d.root.a[w] ??= {}).z = 3;
    d.root.b[w].w = 4;
    const seen = JSON.stringify(readOf(d.root));
    const out = JSON.stringify(d.finish());
    check(`${w}: written, it is that record's own value and no other's`, out === `{"a":{"y":2,"${w}":{"z":3}},"b":{"${w}":{"x":1,"w":4}}}` && seen === out && JSON.stringify(base) === was, out);
  }
  check("a list in a change still works as a list", (() => { const d = draftOf({ a: [3, 1, 2] }); return isDeepStrictEqual([...d.root.a.filter((x) => x > 1).map((x) => x * 2)], [6, 4]); })());
  check("nothing every object shares changed", isDeepStrictEqual(shared(), before));

  console.log("4. The doors");
  const under = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? under(`${d}/${f}`) : /\.ts$/.test(f) ? [`${d}/${f}`] : []));
  const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  const raw = (f: string) => /JSON\.parse\(|\breq(uest)?\.json\(\)/.test(code(f));
  const doors = [...under("app/api"), ...under("app/l"), ...under("app/.well-known")];
  check(`no API route reads a body any other way (${doors.length} files)`, doors.length > 50 && !doors.some(raw), doors.filter(raw));
  // What the server wrote itself: its own files, copies and rows. Anything else belongs on lib/ownKeys.ts.
  const OWN_TEXT = new Set(["lib/ownKeys.ts", "lib/table.ts", "lib/pipeline.ts", "lib/pipelineActions.ts", "lib/storage.ts", "lib/data/questions.ts", "lib/backup.ts", "lib/logo.ts", "lib/db/feed.ts", "lib/db/collections.ts", "lib/radar/passFile.ts", "lib/radar/pack.ts", "lib/evidence/tags.ts"]);
  const inLib = under("lib").filter((f) => !OWN_TEXT.has(f) && (raw(f) || /(?<!ownKeys\()await \w+\.json\(\)/.test(code(f))));
  check("no other file under lib reads another service's answer any other way", !inLib.length, inLib);
  const inTable = code("lib/table.ts").match(/JSON\.parse\([^\n]*/g) ?? [];
  check("the state, the seed and a backup are read through it", inTable.length === 1 && /companyId/.test(inTable[0]) && (code("lib/table.ts").match(/parse(Own|Kept)\(/g) ?? []).length >= 5, inTable);

  console.log(`${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
void main();
