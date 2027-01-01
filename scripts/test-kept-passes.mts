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
  // What works this hour's out behind the pages waits here until `go` (for good, unless a step calls it).
  let go = null as (() => void) | null;
  if (["past", "job", "throws"].includes(step)) Sg.useQuiet(() => new Promise((ok) => (go = ok)));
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
  /** How much of it was made from the kept file's passes, where their titles say OLDCODE (below). */
  const old = (x: unknown) => (JSON.stringify(x) ?? "").split("OLDCODE").length - 1;
  const me = T.memberByToken(seed, process.env.KEPT_TOKEN!, s)!;
  const mine = async () => (await R.warmCrystal(seed, s, me, now), old([...R.crystalRowsOf(seed, s, me, now).values()]));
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
    out.mineThen = await mine();
    out.builtThen = Sg.passStats().builds;
    await new Promise((r) => setTimeout(r, Number(process.env.RN_OLD_PASSES_MS) + 50));
    out.readyPast = Sg.passesReady(seed, s, now);
    out.minePast = await mine();
    out.past = await read();
    out.builtPast = Sg.passStats().builds;
  }
  if (step === "job") {
    // The jobs' look at once, while a page is still answered from the kept ones: the morning run is due, and nobody else works this hour's out.
    Object.assign(process.env, { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "https://mail.test/emails", RN_PUBLIC_URL: "https://post.example.com" });
    const J = await import("../lib/jobs");
    const sent: string[] = [];
    globalThis.fetch = (async (_u: unknown, init?: { body?: unknown }) => (sent.push(String(init?.body ?? "")), new Response(JSON.stringify({ id: "m1" }), { status: 200 }))) as typeof fetch;
    out.page = old(Sg.standingSignals(seed, s, now));
    await J.runDueJobs("https://post.example.com", Date.now());
    for (let i = 0; i < 3000 && R.radarRunning(); i++) await new Promise((r) => setTimeout(r, 100));
    const days = Object.values((await T.loadState()).radar?.members ?? {});
    out.sent = [sent.length, sent.filter((x) => x.includes("Open role: Fractional")).length, sent.filter((x) => old(x)).length];
    out.days = [days.length, days.filter((x) => old(x)).length];
    // A look that began before the turn of the hour asks for the hour before's: the kept ones stand there.
    const hour = Math.floor(now / 3_600_000);
    const before = () => old(Sg.passesKept(seed, s, hour - 1)?.standing);
    out.hourBefore = [before(), (await Sg.freshPasses(seed, s, (hour - 1) * 3_600_000), before())];
  }
  if (step === "throws") {
    // This release's code fails on a record, once it gets to it.
    const said: string[] = [];
    const err = console.error;
    console.error = (...a: unknown[]) => void said.push(a.join(" "));
    out.page = await mine();
    for (let i = 0; i < 200 && !go; i++) await new Promise((r) => setTimeout(r, 20));
    Object.defineProperty(s, "salesBuild", { configurable: true, get: () => { throw new TypeError("Dana Kestrel at Acme Robotics"); } });
    go!();
    for (let i = 0; i < 600 && Sg.refreshStats().running; i++) await new Promise((r) => setTimeout(r, 50));
    out.said = said;
    out.ready = Sg.passesReady(seed, s, now);
    out.next = await mine().then(() => "answers", (e: Error) => e.name);
    console.error = err;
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
// A slow machine takes over 4 minutes.
if (left < 600_000) await new Promise((r) => setTimeout(r, left + 1000));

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
  // Turned off without a deploy when the server is in trouble: the last start worth making slow.
  const when = start("start", { RN_LIST_ORDER: "off", RN_KEEP_WARM: "off" });
  check("switches that only say when something is worked out: still used", when.found === "warm" && when.answer === first.answer, when);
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
  {
    // The last release's titles were wrong, and this one puts them right. Members' pages may show the old ones for a moment; nothing else may.
    const wrong = text.replace(/"Fractional (\w+)"/g, '"Fractional $1 OLDCODE"');
    if (wrong === text) throw new Error("no open role in the file");
    const release = { ...open, RN_CODE_RADAR: "radar-b", RN_PASS_STALE_MIN_MS: "0" };
    write(wrong);
    const undo = change((s) => {
      s.schedule = Object.fromEntries(["scan", "leaders", "funding", "about", "websites", "ownsites", "investors"].map((k) => [k, { every: "off" }]).concat([["radar", { every: "daily", hourUtc: 0 }]]));
    });
    const j = start("job", release) as Out & { sent: number[]; days: number[]; hourBefore: number[]; page: number };
    undo();
    check("a page right after a release is answered from the last one's passes", j.found === "stand-in" && j.page > 0, j);
    check("the morning run that starts at once is not: every email and every day it keeps is this release's own", j.sent[1] > 0 && j.sent[2] === 0 && j.days[0] > 0 && j.days[1] === 0, j);
    check("nor is one who asks for the hour before's own", j.hourBefore[0] > 0 && j.hourBefore[1] === 0, j);
    write(wrong);
    const t = start("throws", release) as Out & { page: number };
    check("this release's code fails on them: said at once, by the error's name alone", t.page > 0 && JSON.stringify(t.said) === JSON.stringify(["crystal ball: this hour's passes failed (TypeError)"]), t);
    check("and the pages say so at once, not ten minutes later: nothing of the last release's answers any more", t.ready === false && t.next === "TypeError", t);
    write(wrong);
    const p = start("past", { ...release, RN_OLD_PASSES_MS: "8000" });
    check("a member's own days made from them go when they do", (p.mineThen as number) > 0 && p.minePast === 0, p);
    write(text);
  }
  const { READERS } = await import("../lib/radar/passReaders");
  const now = Object.keys(READERS).find((k) => text.includes(`"format":"${k}"`))!;
  for (const v of ["2.4", "2.3", "2.2", "2.1", "1.1", "2.99", "constructor"]) {
    write(text.replace(`"format":"${now}"`, `"format":"${v}"`));
    const r = start("start", open);
    check(`kept passes of version ${v}: not used`, r.found === "other" && r.built > 0 && r.answer === first.answer && /another format/.test(String(r.log)), r);
  }
  check("no reader for a version that could name a person known from one member's Google account", !Object.keys(READERS).some((k) => k === "2" || /\.[01]$/.test(k) || /^[01]\./.test(k)));
  check("nor for the last one that could hold a person now on nobody's record", !Object.hasOwn(READERS, "2.3"));
  check("nor for the one that held a student's job as an open role", !Object.hasOwn(READERS, "2.4"));
  check("nor for the two that could hold a company's job cuts", !Object.hasOwn(READERS, "2.6") && !Object.hasOwn(READERS, "2.7"));
  // A version 5 file: the same without the facts beside a line.
  write(text.replace(`"format":"${now}"`, '"format":"2.5"').replace(/,"say":\{[^{}]*\}/g, ""));
  const v5 = start("start", { ...open, RN_CODE_RADAR: "radar-b" });
  check("kept passes of version 5 stand in after a release", v5.found === "stand-in" && v5.answer === first.answer, v5);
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
  let said = "";
  /** `has`: what the container may use and what the machine has, in GB (0: the container has no limit of its own). */
  const run = (env: Record<string, string>, has?: [container: number, machine: number]) => {
    const { NODE_OPTIONS: _n, NODE_COMPILE_CACHE: _c, RN_WORKER_NODE_OPTIONS: _w, RN_NODE_TUNE: _t, PORT: _p, ...rest } = process.env;
    const pretend = has ? ["--import", `data:text/javascript,${encodeURIComponent(`import os from "node:os"; process.constrainedMemory = () => ${has[0] * 2 ** 30}; os.totalmem = () => ${has[1] * 2 ** 30};`)}`] : [];
    const r = spawnSync(process.execPath, [...pretend, "scripts/start.mjs"], { env: { ...rest, RN_SERVER_CMD: `${process.execPath} ${app}`, RN_DATA_DIR: dir, ...env }, encoding: "utf8", timeout: 20_000 });
    said = (r.stdout ?? "").split("\n").filter((l) => l.startsWith("start: ") && !l.includes("the web process stopped")).join("\n");
    return Object.fromEntries([...(r.stdout ?? "").matchAll(/^APP (.*)$/gm)].map((m) => ((x) => [x[0], x.slice(1)])(JSON.parse(m[1])))) as Record<string, string[]>;
  };
  const a = run({ NODE_OPTIONS: "--max-old-space-size=3000" });
  check("the web process keeps its own NODE_OPTIONS, with the semi-space added; the worker has 2048 MB", a.web?.[0] === "--max-old-space-size=3000 --max-semi-space-size=64" && a.worker?.[0] === "--max-old-space-size=2048", a);
  check("both keep their compiled code in kept/code", a.web?.[1] === path.join(dir, "kept", "code") && a.worker?.[1] === a.web?.[1], a);
  const b = run({ NODE_OPTIONS: "--max_semi_space_size=32", RN_WORKER_NODE_OPTIONS: "--max-old-space-size=900", RN_CODE_CACHE: "off" });
  // The cap of the web process's memory is added since Dec 24, 2026: the options set here name none.
  check("what is set already wins", /^--max_semi_space_size=32 --max-old-space-size=\d+$/.test(b.web?.[0] ?? "") && b.worker?.[0] === "--max-old-space-size=900" && !b.web?.[1], b);
  const c = run({ NODE_OPTIONS: "--max-old-space-size=3000", RN_NODE_TUNE: "off" });
  check("RN_NODE_TUNE=off adds nothing", c.web?.[0] === "--max-old-space-size=3000" && c.worker?.[0] === "--max-old-space-size=768", c);
  // How much the web process may hold: 40% of what the container may use, from 2 to 8 GB, unless a cap above 1,024 MB is set.
  const cap = (x: Record<string, string[]>) => Number(/--max-old-space-size=(\d+)/.exec(x.web?.[0] ?? "")?.[1] ?? 0);
  const none: [string, [number, number], number][] = [["a small container", [1, 64], 2048], ["one of 10 GB", [10, 64], 4096], ["one of 48 GB", [48, 64], 8192], ["no limit of its own, on a machine of 15 GB", [0, 15], 6144]];
  for (const [what, has, want] of none) {
    const x = run({ PORT: "8080" }, has);
    check(`nothing set, ${what}: the web process may hold ${want} MB, and the first line says so`, cap(x) === want && said === `start: web on port 8080 (may hold ${want} MB), worker on 127.0.0.1:3101 (2048 MB)`, [x, said]);
  }
  const small = run({ NODE_OPTIONS: "--max-old-space-size=1024 --no-deprecation" }, [10, 64]);
  check("1024 set by hand is too little: it is raised, the rest is kept, and the log says it", small.web?.[0] === "--no-deprecation --max-old-space-size=4096 --max-semi-space-size=64" && /may hold 4096 MB.*\n.*asked for 1024 MB/.test(said), [small, said]);
  const large = run({ NODE_OPTIONS: "--max_old_space_size=8192" }, [10, 64]);
  check("8192 set by hand wins", large.web?.[0] === "--max_old_space_size=8192 --max-semi-space-size=64" && said === "start: web on port 3000 (may hold 8192 MB), worker on 127.0.0.1:3101 (2048 MB)", [large, said]);
  const off = run({ RN_NODE_TUNE: "off" }, [10, 64]);
  check("RN_NODE_TUNE=off, nothing set: nothing is added, and the line says so", off.web?.[0] === "" && said === "start: web on port 3000 (may hold what Node allows), worker on 127.0.0.1:3101 (768 MB)", [off, said]);
  const offSmall = run({ RN_NODE_TUNE: "off", NODE_OPTIONS: "--max-old-space-size=1024" }, [10, 64]);
  check("RN_NODE_TUNE=off, 1024 set: it stays", offSmall.web?.[0] === "--max-old-space-size=1024" && /may hold 1024 MB/.test(said) && !/asked for/.test(said), [offSmall, said]);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
