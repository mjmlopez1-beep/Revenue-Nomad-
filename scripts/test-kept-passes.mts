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
  if (step === "past") Sg.useQuiet(() => new Promise(() => {}));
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
  // Seats that ended with one of the two dates on file (the end, or the status Ended): the other is NaN in the pass.
  type Ended = { pick: string; endAt: number; statusAt: number };
  const ended = (Sg.passesKept(seed, await T.loadState(), Math.floor(now / 3_600_000))?.detect as unknown as Ended[] | undefined)?.filter((x) => x.pick === "end") ?? [];
  out.nan = [ended.filter((x) => Number.isNaN(x.endAt)).length, ended.filter((x) => Number.isNaN(x.statusAt)).length];
  if (step === "stand-in") {
    // Answered from the kept ones, and this hour's worked out behind it.
    out.fresh0 = Sg.passesFresh(s);
    for (let i = 0; i < 300 && !Sg.passesFresh(s); i++) await new Promise((r) => setTimeout(r, 100));
    out.fresh1 = Sg.passesFresh(s);
    out.after = await read();
  }
  if (step === "past") {
    // This hour's are never worked out behind them here: past their time the old ones answer no more, and the pass is worked out.
    out.readyThen = Sg.passesReady(seed, s, now);
    out.builtThen = Sg.passStats().builds;
    await new Promise((r) => setTimeout(r, Number(process.env.RN_OLD_PASSES_MS) + 50));
    out.readyPast = Sg.passesReady(seed, s, now);
    out.past = await read();
    out.builtPast = Sg.passStats().builds;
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
  if (step === "fails") {
    // A value no file can hold gets into a pass: said once, by names alone, and not tried again for an hour.
    const said: string[] = [];
    const err = console.error;
    console.error = (...a: unknown[]) => void said.push(a.join(" "));
    const at = () => Sg.passesKept(seed, s, Math.floor(Date.now() / 3_600_000))!.standing[0] as unknown as Record<string, unknown>;
    const was = at().w;
    at().w = { what: "Acme Robotics hired Dana Kestrel", per: { Sales: () => 1 } };
    const from = Date.now();
    const file = path.join(process.env.RN_DATA_DIR!, "kept", "passes.bin");
    // The clock of the look alone moves (the passes stay this hour's).
    for (let m = 0; m < 30; m++) await F.keepPasses(() => true, from + m);
    out.said = [...said];
    at().w = was;
    await F.keepPasses(() => true, from + 60_000);
    out.waits = !existsSync(file);
    out.why = [F.whyNot(Object.assign(new Error("/data/secret name"), { code: "ENOSPC", syscall: "write" })), F.whyNot(new RangeError("Acme")), F.whyNot("Acme"), F.whyNot(null)];
    console.error = err;
  }
  if (step === "room") {
    const K = await import("../lib/keptDir");
    const { promises: fsp } = await import("node:fs");
    const dir = process.env.RN_DATA_DIR!;
    const MB = 1024 * 1024;
    const has = () => existsSync(path.join(dir, "kept", "passes.bin"));
    const saveNow = async () => F.savePasses(seed, await T.loadState());
    const write = (v: string) => T.tableInternals.mutate((d) => void (d.seen = { ...d.seen, [process.env.KEPT_MEMBER!]: v }), { durable: true });
    // The first save: a load's own repairs, then the passes kept.
    await write(new Date(now - 5000).toISOString());
    await R.warmDays(seed, await T.loadState(), null, now);
    out.kept = (await saveNow()) && has();
    // Less than the reserve left after it: not written, and the one there goes.
    K.useFreeBytes(() => K.RESERVE_MB * MB + 10);
    out.noRoom = (await saveNow()) === false && !has();
    K.useFreeBytes(() => 400 * MB);
    out.back = (await saveNow()) && has();
    // The volume fills up with other things: the next look removes everything kept.
    K.useFreeBytes(() => 50 * MB);
    await F.keepPasses(() => false);
    out.tidied = !existsSync(K.keptDir(dir));
    K.useFreeBytes(() => 400 * MB);
    out.tooLarge = (await K.roomFor(dir, K.PASSES_MAX_MB * MB + 1, K.PASSES_MAX_MB)) === false;
    // The disk is full as the state is written: what is kept goes, the save goes through and nobody hears of it.
    const full = Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
    out.again = (await saveNow()) && has();
    const open = fsp.open;
    let refused = 0;
    fsp.open = (async (p: string, ...rest: unknown[]) => {
      if (String(p).endsWith("intel.json.tmp") && has()) throw (refused++, full);
      return (open as (...a: unknown[]) => unknown)(p, ...rest);
    }) as never;
    const at = new Date(now - 1000).toISOString();
    out.saved = await write(at).then(() => true, () => false);
    fsp.open = open;
    out.refused = refused;
    out.onDisk = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).seen[process.env.KEPT_MEMBER!] === at;
    out.dropped = !existsSync(K.keptDir(dir));
    // The same for the day's backup.
    const B = await import("../lib/backup");
    await saveNow();
    rmSync(path.join(dir, "backups"), { recursive: true, force: true });
    const writeFile = fsp.writeFile;
    fsp.writeFile = (async (p: string, ...rest: unknown[]) => {
      if (String(p).includes("before-") && has()) throw full;
      return (writeFile as (...a: unknown[]) => unknown)(p, ...rest);
    }) as never;
    out.backup = await B.snapshotBefore(dir, "check", "{}").then(() => true, () => false);
    fsp.writeFile = writeFile;
    out.backupDropped = !has();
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
// Seats a member said ended this week: some with the status alone, some with the end month alone. Production has both (2026-12-22).
{
  const at = new Date(Date.now() - 2 * DAY).toISOString();
  const month = at.slice(0, 7);
  const seats = (JSON.parse(readFileSync(W.seedFile, "utf8")).engagements as { id: string; fields: Record<string, string> }[]).filter((e) => e.fields.status !== "Open role" && !st0.values[`${e.id}.end`] && !st0.values[`${e.id}.status`]).slice(0, 80);
  seats.forEach((e, i) => {
    st0.values[`${e.id}.${i % 2 ? "status" : "end"}`] = { value: i % 2 ? "Ended" : month, by: m.id, at, status: "live" };
  });
}
writeFileSync(stateFile, JSON.stringify(st0));
const base = { ...process.env, ...W.env("http://127.0.0.1:1"), RN_DATA_DIR: dir, RN_SLOW: "off", KEPT_TOKEN: m.token, KEPT_MEMBER: m.id, RN_CODE_LIB: "lib-a", RN_CODE_RADAR: "radar-a" };
type Out = { found: string; built: number; answer: string; [k: string]: unknown };
const start = (step: string, env: Record<string, string> = {}): Out => {
  const r = spawnSync(process.execPath, ["--import", "tsx", new URL(import.meta.url).pathname], { env: { ...base, KEPT_STEP: step, ...env }, encoding: "utf8", maxBuffer: 1 << 26 });
  const line = /^OUT (.*)$/m.exec(r.stdout ?? "");
  if (!line) throw new Error(`${step}: ${(r.stderr || r.stdout || "").slice(-1500)}`);
  return { ...JSON.parse(line[1]), log: (r.stdout.match(/^kept passes: .*$/gm) ?? []).join("\n") };
};
// The passes are as of the hour: a run over its turn would see two hours.
const left = 3_600_000 - (Date.now() % 3_600_000);
if (left < 240_000) await new Promise((r) => setTimeout(r, left + 1000));

const first = start("start", { KEPT_SAVE: "1" });
if (first.wrote !== true) throw new Error("the first start wrote no state");
check("a first start finds nothing kept and works the passes out", first.found === "none" && first.built > 0, first);
check("the file is written", existsSync(file));
const nan = first.nan as number[];
check("the passes hold seats that ended with one of the two dates missing (NaN), of both kinds", nan[0] > 0 && nan[1] > 0, nan);
// The state on the disk is the one the first start wrote or left: the same records.
const second = start("start");
// The one pass worked out is the dates, a small index that is a function, never kept.
check("a start on the same records has them, and works none of the kept ones out", second.found === "warm" && second.built <= 1, second);
check("and every page's answer is the same", second.answer === first.answer);
check("and the missing dates are read back as they were", JSON.stringify(second.nan) === JSON.stringify(nan), [second.nan, nan]);
check("a start says whether the passes were read, and why not", /^kept passes: not read: there is no file, \d+ ms$/m.test(String(first.log)) && /^kept passes: read, this hour's, \d+ ms$/m.test(String(second.log)), [first.log, second.log]);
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
  check(`${name}: not used, and the log says why`, r.found === "other" && r.built > 0 && /not read: made from something else \(records changed\)/.test(String(r.log)), r);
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
{
  const a = start("start", { RN_PEOPLE_MOVES: "1" });
  check("a switch that differs: not used", a.found === "other" && /\(switches changed\)/.test(String(a.log)), a);
  // A release that changes the code of the passes (owner, Dec 23, 2026): the ones before stand in, ten minutes at most, said in the log.
  const b = start("stand-in", { RN_CODE_RADAR: "radar-b", RN_PASS_STALE_MIN_MS: "0" });
  check("the code of the passes differs: the ones before stand in, and the log says so", b.found === "stand-in" && b.fresh0 === false && /read, standing in while this hour's are worked out \(made by the last release, for 10 minutes at most\)/.test(String(b.log)), b);
  check("and the log says when this hour's take over", b.fresh1 === true && b.after === first.answer && (String(b.log).match(/this hour's are ready and take over, [\d.]+ s after/g) ?? []).length === 1, b);
  const p = start("past", { RN_CODE_RADAR: "radar-b", RN_PASS_STALE_MIN_MS: "0", RN_OLD_PASSES_MS: "8000" });
  check("past their time they answer no more, whatever became of the new ones", p.readyThen === true && p.readyPast === false && (p.builtPast as number) > (p.builtThen as number) && p.past === first.answer, p);
  for (const [name, f] of RECORDS) {
    const undo = change(f);
    const r = start("start", { RN_CODE_RADAR: "radar-b" });
    undo();
    check(`the last release's, and ${name}: not used`, r.found === "other" && /\(records changed\)/.test(String(r.log)), r);
  }
}
{
  // Another version, or a file that says a version it is not: thrown away, never guessed at. The kept file is plain here (no seed key), so it can be written over.
  const { createHash: h } = await import("node:crypto");
  const zlib = (await import("node:zlib")) as unknown as { zstdDecompressSync?: (b: Buffer) => Buffer };
  const open = { RN_INTEL_SEED_KEY: "", RN_ID_SECRET: "ids" };
  rmSync(file, { force: true });
  const first = start("start", { ...open, KEPT_SAVE: "1" });
  const body = readFileSync(file).subarray(33);
  const text = (body[0] === 45 ? body.subarray(1) : zlib.zstdDecompressSync!(body.subarray(1))).toString("utf8");
  const write = (t: string) => {
    const b = Buffer.concat([Buffer.from("-"), Buffer.from(t)]);
    writeFileSync(file, Buffer.concat([Buffer.from("P"), h("sha256").update(b).digest(), b]));
  };
  write(text);
  check("the file rewritten as it was is read", start("start", open).found === "warm");
  const { READERS } = await import("../lib/radar/passReaders");
  const now = Object.keys(READERS).find((k) => text.includes(`"format":"${k}"`))!;
  for (const v of ["2.2", "2.1", "1.1", "2.99", "constructor"]) {
    write(text.replace(`"format":"${now}"`, `"format":"${v}"`));
    const r = start("start", open);
    check(`kept passes of version ${v}: not used`, r.found === "other" && r.built > 0 && r.answer === first.answer && /another format/.test(String(r.log)), r);
  }
  check("no reader for a version that could name a person known from one member's Google account", !Object.keys(READERS).some((k) => k === "2" || /\.[01]$/.test(k) || /^[01]\./.test(k)));
  const odd = text.replaceAll('"adjacent"', '"adjacent-2"');
  if (odd === text) throw new Error("no such kind in the file");
  write(odd);
  const r = start("start", open);
  check("a kind of signal the version never held: thrown away", r.found === "damaged" && r.answer === first.answer, r);
  // The type of the passes is the one the version was named for.
  const { shapePrint, typeIn } = await import("./type-samples.mts");
  const { FORMAT } = await import("../lib/radar/passFile");
  const { checker, type } = typeIn(path.resolve("lib/radar/signals.ts"), "KeptPasses");
  const print = h("sha256").update(shapePrint(checker, type)).digest("hex").slice(0, 16);
  check("what a pass holds is what its version was named for (changed? raise DETECT_FORMAT and name it in lib/radar/passReaders.ts)", READERS[FORMAT]?.shape === print, { FORMAT, print });
  put();
}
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
{
  rmSync(file, { force: true });
  const r = start("fails") as Out & { said: string[]; why: string[] };
  check("a pass that can't be written: said once, by type and field names alone", r.said.length === 1 && r.said[0] === "kept passes: not written (NotPlain: function at standing.[].w.per.*); trying again in an hour", r.said);
  check("and not tried again a minute later", r.waits === true, r);
  check("any other failure: its class and code, never its message", JSON.stringify(r.why) === JSON.stringify(["Error ENOSPC write", "RangeError", "not an error", "not an error"]), r.why);
}
{
  const r = start("room");
  check("no room for the kept file: it is not written, and the old one goes", r.kept === true && r.noRoom === true && r.back === true && r.tooLarge === true, r);
  check("the volume fills up: everything kept is removed", r.tidied === true, r);
  check("a full disk as the state is saved: what is kept goes, and the save is on the disk", r.again === true && r.refused === 1 && r.saved === true && r.onDisk === true && r.dropped === true, r);
  check("a full disk as a backup is written: the same", r.backup === true && r.backupDropped === true, r);
}
{
  // The start command (scripts/start.mjs): what is set wins, the rest is added, and an off switch.
  const app = path.join(kits, "app.mjs");
  writeFileSync(app, `console.log("APP " + JSON.stringify([process.env.RN_ROLE, process.env.NODE_OPTIONS, process.env.NODE_COMPILE_CACHE || ""])); setTimeout(() => {}, process.env.RN_ROLE === "web" ? 1500 : 60000);`);
  const run = (env: Record<string, string>) => {
    const { NODE_OPTIONS: _n, NODE_COMPILE_CACHE: _c, RN_WORKER_NODE_OPTIONS: _w, ...rest } = process.env;
    const r = spawnSync(process.execPath, ["scripts/start.mjs"], { env: { ...rest, RN_SERVER_CMD: `${process.execPath} ${app}`, RN_DATA_DIR: dir, ...env }, encoding: "utf8", timeout: 20_000 });
    return Object.fromEntries([...(r.stdout ?? "").matchAll(/^APP (.*)$/gm)].map((m) => ((x) => [x[0], x.slice(1)])(JSON.parse(m[1])))) as Record<string, string[]>;
  };
  const a = run({ NODE_OPTIONS: "--max-old-space-size=3000" });
  check("the web process keeps its own NODE_OPTIONS, with the semi-space added; the worker has 2048 MB", a.web?.[0] === "--max-old-space-size=3000 --max-semi-space-size=64" && a.worker?.[0] === "--max-old-space-size=2048", a);
  check("both keep their compiled code in kept/code", a.web?.[1] === path.join(dir, "kept", "code") && a.worker?.[1] === a.web?.[1], a);
  const b = run({ NODE_OPTIONS: "--max_semi_space_size=32", RN_WORKER_NODE_OPTIONS: "--max-old-space-size=900", RN_CODE_CACHE: "off" });
  check("what is set already wins", b.web?.[0] === "--max_semi_space_size=32" && b.worker?.[0] === "--max-old-space-size=900" && !b.web?.[1], b);
  const c = run({ NODE_OPTIONS: "--max-old-space-size=3000", RN_NODE_TUNE: "off" });
  check("RN_NODE_TUNE=off adds nothing", c.web?.[0] === "--max-old-space-size=3000" && c.worker?.[0] === "--max-old-space-size=768", c);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
