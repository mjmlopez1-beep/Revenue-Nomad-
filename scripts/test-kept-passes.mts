/**
 * Crystal Ball's whole-table passes kept across a restart (lib/radar/passFile.ts): a start on the same records reads
 * them and answers exactly as if it had worked them out; any other records, seed, switch or code that shapes them, a
 * damaged file or one sealed with another key, and they are worked out. A member's connections file deleted takes the
 * kept file with it. Each start is a process of its own (this file, run again with KEPT_STEP). Made-up world, no server.
 *
 *   npx tsx scripts/test-kept-passes.mts
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const DAY = 86_400_000;
const step = process.env.KEPT_STEP;
if (step) {
  const T = await import("../lib/table");
  const Sg = await import("../lib/radar/signals");
  const R = await import("../lib/radar");
  const F = await import("../lib/radar/passFile");
  const [seed, s] = await Promise.all([T.loadSeed(), T.loadState()]);
  const now = Date.now();
  const sha = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
  const out: Record<string, unknown> = {};
  await R.warmDays(seed, s, null, now);
  out.found = F.restored;
  out.built = Sg.passStats().builds;
  /** Every window's signals, the standing states, the fills and one member's days: what the pages read. */
  const read = async () => {
    const st = await T.loadState();
    const me = T.memberByToken(seed, process.env.KEPT_TOKEN!, st)!;
    await R.warmDays(seed, st, me.id, now);
    return sha([
      ...[1, 5, 31, 90].map((d) => Sg.detectSignals(seed, st, Math.floor(now / DAY) * DAY - d * DAY, now)),
      Sg.standingSignals(seed, st, now),
      [...Sg.recentFills(seed, st, now)],
      Sg.observedTransitions(seed, st),
    ]);
  };
  out.answer = await read();
  if (step === "stand-in") {
    // Answered from the kept ones, and this hour's worked out behind it.
    out.fresh0 = Sg.passesFresh(s);
    for (let i = 0; i < 300 && !Sg.passesFresh(s); i++) await new Promise((r) => setTimeout(r, 100));
    out.fresh1 = Sg.passesFresh(s);
    out.after = await read();
  }
  if (step === "own") {
    // Seen changed, then still for a while, then written.
    const keep = async () => {
      await F.keepPasses(() => true, Date.now() + 61_000);
      await F.keepPasses(() => true, Date.now() + 75_000);
    };
    const file = path.join(process.env.RN_DATA_DIR!, "kept", "passes.bin");
    await F.keepPasses(() => true);
    out.before = existsSync(file);
    await T.tableInternals.mutate((d) => {
      delete (d.paths as Record<string, unknown>)[process.env.KEPT_MEMBER!];
    });
    // The server is busy: the file goes all the same.
    await F.keepPasses(() => false);
    out.gone = !existsSync(file);
    await keep();
    out.again = existsSync(file);
  }
  if (process.env.KEPT_SAVE === "1") {
    // A change that reaches the disk, as any server makes: the repairs a load makes are in the file from then on.
    await T.tableInternals.mutate((d) => void (d.seen = { ...d.seen, [process.env.KEPT_MEMBER!]: new Date().toISOString() }), { durable: true });
    out.wrote = true;
    await R.warmDays(seed, await T.loadState(), null, now);
  }
  if (process.env.KEPT_SAVE === "1") await F.savePasses(seed, await T.loadState());
  console.log(`OUT ${JSON.stringify(out)}`);
  process.exit(0);
}

const { makeWorld, productionShape } = await import("./perf-world.mts");
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 500)}`}`);
};
const W = makeWorld({ companies: 3000, history: true });
productionShape(W);
const kits = mkdtempSync(path.join(tmpdir(), "rn-kept-"));
process.once("exit", () => [W.dir, kits].forEach((d) => rmSync(d, { recursive: true, force: true })));
const dir = W.dataDir;
const stateFile = path.join(dir, "intel.json");
const file = path.join(dir, "kept", "passes.bin");
const m = W.ACTIVE[0];
const st0 = JSON.parse(readFileSync(stateFile, "utf8"));
st0.paths = { ...(st0.paths ?? {}), [m.id]: { at: new Date().toISOString(), rows: [], companies: {} } };
writeFileSync(stateFile, JSON.stringify(st0));
const base = { ...process.env, ...W.env("http://127.0.0.1:1"), RN_DATA_DIR: dir, RN_SLOW: "off", KEPT_TOKEN: m.token, KEPT_MEMBER: m.id, RN_CODE_LIB: "lib-a", RN_CODE_RADAR: "radar-a" };
type Out = { found: string; built: number; answer: string; [k: string]: unknown };
const start = (step: string, env: Record<string, string> = {}): Out => {
  const r = spawnSync(process.execPath, ["--import", "tsx", new URL(import.meta.url).pathname], { env: { ...base, KEPT_STEP: step, ...env }, encoding: "utf8", maxBuffer: 1 << 26 });
  const line = /^OUT (.*)$/m.exec(r.stdout ?? "");
  if (!line) throw new Error(`${step}: ${(r.stderr || r.stdout || "").slice(-1500)}`);
  return JSON.parse(line[1]);
};
// The passes are as of the hour: a run over its turn would see two hours.
const left = 3_600_000 - (Date.now() % 3_600_000);
if (left < 240_000) await new Promise((r) => setTimeout(r, left + 1000));

const first = start("start", { KEPT_SAVE: "1" });
if (first.wrote !== true) throw new Error("the first start wrote no state");
check("a first start finds nothing kept and works the passes out", first.found === "none" && first.built > 0, first);
check("the file is written", existsSync(file));
// The state on the disk is the one the first start wrote or left: the same records.
const second = start("start");
// The one pass worked out is the dates, a small index that is a function, never kept.
check("a start on the same records has them, and works none of the kept ones out", second.found === "warm" && second.built <= 1, second);
check("and every page's answer is the same", second.answer === first.answer);
const kept = path.join(kits, "kept.bin");
copyFileSync(file, kept);
const put = () => copyFileSync(kept, file);

const change = (f: (s: Record<string, never> & typeof st0) => void) => {
  const was = readFileSync(stateFile, "utf8");
  const s = JSON.parse(was);
  f(s);
  writeFileSync(stateFile, JSON.stringify(s));
  return () => writeFileSync(stateFile, was);
};
const RECORDS: [string, (s: typeof st0) => void][] = [
  ["a fact changed", (s) => void Object.values(s.values as Record<string, { value: string; status: string }>).filter((v) => v.status === "live").slice(0, 1).forEach((v) => (v.value = `${v.value}x`))],
  ["a leader gone from a page", (s) => void s.leaderDepartures.pop()],
  ["a member's connections file deleted", (s) => void delete s.paths[m.id]],
  ["an account closed", (s) => void (s.closures = { ...(s.closures ?? {}), [W.ACTIVE[1].id]: { at: new Date().toISOString() } })],
];
for (const [name, f] of RECORDS) {
  put();
  const undo = change(f);
  const r = start("start");
  rmSync(file, { force: true });
  const anew = start("start");
  undo();
  check(`${name}: not used`, r.found === "other" && r.built > 0, r);
  check(`${name}: the answer is the one worked out`, r.answer === anew.answer);
}
put();
{
  const undo = change((s) => {
    s.follows = { ...(s.follows ?? {}), [m.id]: [W.companies[5].id] };
    s.seen = { ...(s.seen ?? {}), [m.id]: new Date().toISOString() };
  });
  const r = start("start");
  undo();
  check("a follow and a visit since: still used", r.found === "warm" && r.built <= 1, r);
}
check("a switch that differs: not used", start("start", { RN_PEOPLE_MOVES: "1" }).found === "other");
check("the code of the passes differs: not used", start("start", { RN_CODE_RADAR: "radar-b" }).found === "other");
{
  const r = start("stand-in", { RN_CODE_LIB: "lib-b", RN_PASS_STALE_MIN_MS: "0" });
  check("other server code: they stand in", r.found === "stand-in" && r.fresh0 === false, r);
  check("while this hour's are worked out behind them", r.fresh1 === true && r.after === first.answer, r);
}
const raw = readFileSync(kept);
for (const [name, b] of [["cut short", raw.subarray(0, raw.length >> 1)], ["one byte changed", Buffer.from(raw.map((x, i) => (i === raw.length >> 1 ? x ^ 1 : x)))], ["empty", Buffer.alloc(0)]] as const) {
  writeFileSync(file, b);
  const r = start("start");
  check(`a file ${name}: worked out, the same answer`, r.found === "damaged" && r.built > 0 && r.answer === first.answer, r);
}
{
  // Sealed as the seed is: only the same key opens it, and no name can be read in it.
  const key = { RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ID_SECRET: "ids" };
  rmSync(file, { force: true });
  start("start", { ...key, KEPT_SAVE: "1" });
  const sealed = readFileSync(file);
  const name = String(W.companies[0].fields?.name ?? "");
  check("sealed with the seed's key: no company or person can be read in the file", !!name && !sealed.includes("companyId") && !sealed.includes(name) && sealed[0] === 83);
  check("the same key opens it", start("start", key).found === "warm");
  check("another key does not", start("start", { ...key, RN_INTEL_SEED_KEY: Buffer.alloc(32, 8).toString("base64") }).found === "damaged");
  check("no key does not", start("start", { RN_ID_SECRET: "ids" }).found === "damaged");
}
put();
check("RN_KEEP_PASSES=off reads nothing", start("start", { RN_KEEP_PASSES: "off" }).found === null);
{
  const r = start("own");
  check("a connections file deleted while running: the kept file leaves the disk at once, busy or not", r.before === true && r.gone === true, r);
  check("and is made again from the records as they are", r.again === true, r);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
