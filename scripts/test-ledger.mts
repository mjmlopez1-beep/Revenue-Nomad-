/**
 * The credit ledger as lines that are only added (lib/ledger.ts, RN_LEDGER_APPEND), and shadow balances (lib/db/balances.ts).
 *
 *   npx tsx scripts/test-ledger.mts        with RN_TEST_DATABASE_URL (a role that may create databases) the second part too
 *
 *  1. 300 made-up ledgers, 200 random steps each (lines added, credits undone, facts taken back, waiting credits paid, records
 *     merged, an account deleted), once changing lines in place as before and once only adding: after every step the lines as
 *     they stand are the same list, the plain sum is every balance, and no earlier line was changed.
 *  2. Old lines stay as they are, on, off again and after a trip through the file; what off does to a state that has amendments;
 *     RN_LEDGER_APPEND=fold, the way back to an older release: a real start leaves the plain list on the disk.
 *  3. Balances worked out by Postgres beside the app's: none differ over 600 changes; one line changed behind its back is counted.
 * Counts only. Without the database the third part skips, except in CI (CI=true), where it fails.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";

type Any = Record<string, any>;
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
const DIR = mkdtempSync(path.join(tmpdir(), "rn-ledger-"));
process.env.RN_DATA_DIR = DIR;
process.env.RN_LOGO_LOOKUP = "off";
process.env.RN_TEST_CLEANUP = "off";
delete process.env.RN_LEDGER_APPEND;
const M = ["mem_a", "mem_b", "mem_c", "mem_d"];
mkdirSync(DIR, { recursive: true });
writeFileSync(path.join(DIR, "intel-seed.json"), JSON.stringify({ builtAt: "2026-01-01T00:00:00.000Z", members: M.map((id) => ({ id, name: `${id} Made`, email: `${id}@example.com`, title: "Fractional CRO", token: `tok-${id}-0001` })), companies: [], engagements: [], contacts: [] }));
const OLD = Array.from({ length: 30 }, (_, i) => ({ memberId: M[i % 4], delta: i % 5 === 0 ? 0 : i % 3 ? 1 : -1, reason: i % 5 === 0 ? "fill" : i % 3 ? "fill" : "unlock", ref: `c_${i % 7}.x`, at: new Date(1.76e12 + i * 1000).toISOString(), ...(i % 5 === 0 ? { why: "pending" } : {}) }));
writeFileSync(path.join(DIR, "intel.json"), JSON.stringify({ ledger: OLD, values: {}, seen: {}, follows: {}, profiles: {} }));

const L = await import("../lib/ledger.ts");
const { draftOf } = await import("../lib/cow.ts");
const rng = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const plain = (xs: readonly Any[]) => JSON.stringify(xs.map(({ of: _of, ...l }) => Object.fromEntries(Object.entries(l).sort(([a], [b]) => (a < b ? -1 : 1)))));
const sums = (xs: readonly Any[]) => JSON.stringify(M.map((m) => xs.reduce((n, l) => n + (l.memberId === m ? l.delta : 0), 0)));
/** One random step, on whichever way the flag says. The same `r` gives the same step to both. */
function step(s: Any, r: () => number, i: number) {
  const now = new Date(1.77e12 + Math.floor(i / 3) * 1000).toISOString();
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const view = L.ledgerOf(s) as Any[];
  const what = r();
  const m = pick(M);
  if (what < 0.5 || !view.length) {
    // Two of the very same at once, as a double add in one second makes them.
    const l = { memberId: m, delta: pick([0, 1, 1, -1, -3]), reason: pick(["fill", "unlock", "verify", "refund"]), ref: `c_${Math.floor(r() * 6)}.x`, at: now, ...(r() < 0.3 ? { why: "pending" } : {}) };
    s.ledger.push({ ...l });
    if (r() < 0.2) s.ledger.push({ ...l });
  } else if (what < 0.62) {
    const last = view.filter((l) => l.reason === "unlock");
    const at = last.length ? pick(last).at : "";
    L.dropLines(s as never, last.filter((l) => l.at === at) as never, now);
  } else if (what < 0.74) {
    const l = view.find((x) => x.delta === 0 && !x.undone);
    if (l) L.payLine(s as never, l as never, 1, now);
  } else if (what < 0.86) {
    const l = pick(view);
    L.amendLine(s as never, l as never, r() < 0.5 ? { undone: true } : { back: true, why: null }, now);
  } else if (what < 0.99) {
    const [F, T] = [`c_${Math.floor(r() * 6)}.x`, `c_${Math.floor(r() * 6)}.x`];
    if (F !== T) for (const l of [...view]) if (l.ref === F) L.amendLine(s as never, l as never, { ref: T }, now);
  } else s.ledger = s.ledger.filter((l: Any) => l.memberId !== m);
}
try {
  console.log("1. Only adding, against changing in place");
  let bad: unknown = null;
  let amended = 0;
  for (let g = 0; g < 300 && !bad; g++) {
    let old: Any = { ledger: JSON.parse(JSON.stringify(OLD)) };
    let add: Any = { ledger: JSON.parse(JSON.stringify(OLD)) };
    for (let i = 0; i < 200 && !bad; i++) {
      const seed = g * 1000 + i;
      delete process.env.RN_LEDGER_APPEND;
      const a = draftOf(old);
      step(a.root, rng(seed), i);
      old = a.finish();
      process.env.RN_LEDGER_APPEND = "1";
      const b = draftOf(add);
      step(b.root, rng(seed), i);
      const next = b.finish() as Any;
      if (!L.onlyAdded(add.ledger, next.ledger)) bad = { g, i, why: "a line was changed" };
      add = next;
      if (i % 20 === 19 && r5(g)) add = JSON.parse(JSON.stringify(add));
      if (plain(old.ledger) !== plain(L.ledgerOf(add))) bad ??= { g, i, why: "the lines differ" };
      if (sums(old.ledger) !== sums(add.ledger)) bad ??= { g, i, why: "a balance differs" };
    }
    amended += add.ledger.filter((l: Any) => l.of).length;
  }
  check("300 ledgers, 60,000 steps: the same lines and balances after each, and no earlier line changed", !bad && amended > 1000, bad ?? amended);

  console.log("\n2. Lines from before, and switching");
  process.env.RN_LEDGER_APPEND = "1";
  const s: Any = { ledger: JSON.parse(JSON.stringify(OLD)) };
  check("no amendment: the very list, no copy", L.ledgerOf(s) === s.ledger);
  const target = L.ledgerOf(s)[3] as never;
  L.amendLine(s as never, target, { undone: true }, "2026-02-01T00:00:00.000Z");
  check("a line from before: untouched, read as changed", JSON.stringify(s.ledger.slice(0, 30)) === JSON.stringify(OLD) && (L.ledgerOf(s)[3] as Any).undone === true && L.ledgerOf(s).length === 30);
  delete process.env.RN_LEDGER_APPEND;
  L.dropLines(s as never, [L.ledgerOf(s)[4]] as never, "2026-02-01T00:00:01.000Z");
  check("switched off with amendments there: it goes on adding, and reads the same", s.ledger.length === 32 && L.ledgerOf(s).length === 29 && sums(s.ledger) === sums(L.ledgerOf(s)));
  const f: Any = { ledger: JSON.parse(JSON.stringify(OLD)) };
  L.dropLines(f as never, [L.ledgerOf(f)[4]] as never, "x");
  check("off and never on: in place, as it always was", f.ledger.length === 29 && !f.ledger.some((l: Any) => l.of));
  {
    // The way back: amendments of every kind on the disk, then a start with RN_LEDGER_APPEND=fold, in a process of its own.
    process.env.RN_LEDGER_APPEND = "1";
    let g: Any = { ledger: JSON.parse(JSON.stringify(OLD)) };
    for (let i = 0; i < 200; i++) {
      const d = draftOf(g);
      step(d.root, rng(i * 3 + 5), i);
      g = d.finish();
    }
    const dir = mkdtempSync(path.join(tmpdir(), "rn-ledger-fold-"));
    writeFileSync(path.join(dir, "intel-seed.json"), readFileSync(path.join(DIR, "intel-seed.json")));
    writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: g.ledger, values: {}, seen: {}, follows: {}, profiles: {} }));
    const run = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `const t = await import(${JSON.stringify(path.resolve("lib/table.ts"))}); await t.loadState(); await new Promise((r) => setTimeout(r, 1500)); process.exit(0);`], { env: { ...process.env, RN_DATA_DIR: dir, RN_LEDGER_APPEND: "fold" }, encoding: "utf8", timeout: 60_000 });
    const after = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).ledger as Any[];
    const added = after.slice(L.ledgerOf(g).length);
    const kept = after.slice(0, L.ledgerOf(g).length);
    check("RN_LEDGER_APPEND=fold: a start leaves the plain list on the disk, the same lines, no amendment", /ledger: folded \(\d+ lines fewer\)/.test(run.stdout) && g.ledger.some((l: Any) => l.of) && !after.some((l) => l.of || l.reason === "amend") && plain(kept) === plain(L.ledgerOf(g)) && sums(kept) === sums(g.ledger) && added.every((l) => l.ref === "starter.floor"), { out: run.stdout.slice(-300), err: run.stderr.slice(-300), after: after.length, view: L.ledgerOf(g).length });
    process.env.RN_LEDGER_APPEND = "fold";
    const x: Any = { ledger: after };
    const was = after.length;
    L.dropLines(x as never, [L.ledgerOf(x)[4]] as never, "x");
    check("folded: lines change in place again", !x.ledger.some((l: Any) => l.of) && x.ledger.length === was - 1 && L.foldLedger(x as never) === 0, x.ledger.length);
    rmSync(dir, { recursive: true, force: true });
  }
  const big: Any = { ledger: Array.from({ length: 60_000 }, (_, i) => ({ ...OLD[i % 30], ref: `c_${i}.x` })) };
  process.env.RN_LEDGER_APPEND = "1";
  L.amendLine(big as never, L.ledgerOf(big)[59_000] as never, { undone: true }, "2026-02-01T00:00:00.000Z");
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) L.ledgerOf({ ledger: [...big.ledger] });
  const each = (performance.now() - t0) / 20;
  check("60,000 lines read as they stand, from nothing: under 25 ms", each < 25, each);

  console.log("\n3. Shadow balances");
  const ADMIN_URL = process.env.RN_TEST_DATABASE_URL ?? "";
  if (!ADMIN_URL) {
    if (process.env.CI) check("RN_TEST_DATABASE_URL is set in CI", false);
    else console.log("skipped: RN_TEST_DATABASE_URL is not set");
  } else {
    const admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    const DB = `rn_ledger_${process.pid}`;
    await admin.query(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.query(`CREATE DATABASE ${DB}`);
    const u = new URL(ADMIN_URL);
    u.pathname = `/${DB}`;
    Object.assign(process.env, { DATABASE_URL: u.toString(), RN_DB_MIRROR: "1", RN_DB_FEED: "1", RN_DB_CHECK_MINUTES: "0" });
    const t = await import("../lib/table.ts");
    const B = await import("../lib/db/balances.ts");
    check("off: no status, nothing runs", B.balancesStatus() === null);
    process.env.RN_DB_BALANCES = "shadow";
    const mutate = t.tableInternals.mutate as (fn: (s: any) => unknown) => Promise<unknown>;
    await t.loadState();
    await mutate((d) => void d.ledger.push({ memberId: M[0], delta: 1, reason: "fill", ref: "c_9.x", at: new Date().toISOString() }));
    let differ = 0;
    let runs = 0;
    let rewritten = 0;
    const err = console.error;
    console.error = (...a: unknown[]) => (/^ledger:/.test(String(a[0])) ? rewritten++ : 0, err(...a));
    for (let i = 0; i < 600; i++) {
      const p = mutate((d) => step(d, rng(i * 7 + 1), i));
      if (i % 30 === 29) {
        await p;
        const x = await B.checkBalances();
        if (x) runs++, (differ += x.differ);
      }
    }
    check("600 changes, compared as they go: no balance differs", differ === 0 && runs >= 15, { differ, runs, st: B.balancesStatus() });
    check("not one commit changed an earlier line in place", rewritten === 0, rewritten);
    const mem = (await t.loadState()) as Any;
    check("the app's own balance is the sum Postgres adds up", M.every((m) => t.balance(mem as never, m) === t.STARTER_CREDITS + mem.ledger.reduce((n: number, l: Any) => n + (l.memberId === m ? l.delta : 0), 0)));
    const db = new pg.Client({ connectionString: u.toString() });
    await db.connect();
    await db.query("UPDATE ledger SET doc = jsonb_set(doc, '{delta}', to_jsonb((doc->>'delta')::numeric + 5)) WHERE ctid = (SELECT ctid FROM ledger LIMIT 1)");
    const hit = await B.checkBalances();
    check("one line changed in Postgres alone: one member counted, the run of clean ones starts over", hit?.differ === 1 && B.balancesStatus()!.cleanRuns === 0 && B.balancesStatus()!.mismatches === 1, hit);
    await db.end();
    const { closePool } = await import("../lib/db/pool.ts");
    await t.saved();
    await closePool();
    await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
    await admin.end();
  }
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? e.stack : String(e));
}
function r5(g: number) {
  return g % 5 === 0;
}
rmSync(DIR, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
