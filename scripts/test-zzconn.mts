/**
 * Benches of the connector on GitHub's quiet machines (made-up world only). They always end as failed, so that their whole log
 * is shown. npx tsx scripts/test-zzconn.mts pro | heavy | trial | load | first | cmp
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const here = process.cwd();
const what = process.argv[2];
/** ZZ_SMALL=1: a tiny run, to see that the scripts work. */
const small = process.env.ZZ_SMALL === "1";
const tmp = mkdtempSync(path.join(tmpdir(), "zzconn-"));
const z = (f: string) => path.join(here, "scripts/zzconn", f);
const node = (cwd: string, args: string[], env: Record<string, string> = {}) =>
  new Promise<number>((done) => {
    const t = performance.now();
    const p = spawn("node", ["--max-old-space-size=3500", "--expose-gc", "--import", "tsx", ...args], { cwd, stdio: "inherit", env: { ...process.env, ...env } });
    p.on("exit", (code) => (console.log(`  [${path.basename(args[0])} ended ${code} after ${Math.round((performance.now() - t) / 1000)} s]`), done(code ?? 1)));
  });
const world = async (n0: number, heavy0 = 30_000) => {
  const n = small ? 200 : n0, heavy = small ? 500 : heavy0;
  const at = path.join(tmp, `w${n}`);
  await node(here, [z("mkworld.mts"), at, "--companies", String(n), "--heavy", "5", "--li", String(heavy), "--net"]);
  await node(here, [z("settle.mts"), at]);
  return at;
};
/** The code as it is without this work (the release branch's newest), beside this copy. */
const oldCopy = () => {
  const OLD = process.env.ZZ_OLD ?? "47f80b2cb3cf171005a5d508b384eb2755758b10";
  const old = path.join(tmp, "old");
  execFileSync("git", ["fetch", "--quiet", "--depth", "1", "origin", OLD], { stdio: "inherit" });
  execFileSync("git", ["worktree", "add", "--quiet", "--detach", old, "FETCH_HEAD"], { stdio: "inherit" });
  if (!existsSync(path.join(old, "node_modules"))) symlinkSync(path.join(here, "node_modules"), path.join(old, "node_modules"));
  return old;
};
/** The same bench on the same world and machine: the old code, then the new. */
const both = async (args: (w: string) => string[]) => {
  const w = await world(12_000);
  if (process.env.ZZ_ONLY !== "new") console.log("\n===== OLD CODE"), await node(oldCopy(), args(w));
  if (process.env.ZZ_ONLY !== "old") console.log("\n===== NEW CODE"), await node(here, args(w));
};
if (what === "pro" || what === "heavy" || what === "trial") await both((w) => [z("tools.mts"), "--world", w, "--who", what === "pro" ? "2" : what === "heavy" ? "5" : "1", "--why"]);
else if (what === "load" || what === "paging") await both((w) => [z("load.mts"), "--world", w, "--why", "--part", what === "load" ? "ten" : "paging", ...(small ? ["--over", "4"] : [])]);
else if (what === "busy") {
  // Paging while somebody saves every 4 seconds, three goes on either code, as the live server waits before a refresh.
  const w = await world(12_000), old = process.env.ZZ_ONLY === "new" ? "" : oldCopy();
  for (let go = 1; go <= (process.env.ZZ_ONLY ? 6 : 3); go++)
    for (const [name, cwd] of [["OLD", old], ["NEW", here]] as const) {
      if (process.env.ZZ_ONLY === "new" && name === "OLD") continue;
      console.log(`\n===== ${name} CODE, go ${go}`);
      await node(cwd, [z("load.mts"), "--world", w, "--part", "paging", ...(process.env.ZZ_ONLY || process.env.ZZ_WHY ? ["--why"] : [])], { ZZ_BUSY: "1", ZZ_WAVES: "1", ZZ_QUIET: "1" });
    }
}
else if (what === "first") await both((w) => [z("first.mts"), "--world", w]);
else if (what === "pages") await both((w) => [z("pages.mts"), "--world", w, "--times", "5", "--short", "1"]);
else if (what === "cmp") {
  const old = oldCopy();
  const runs: [number, number, number, Record<string, string>][] = [
    [600, 900, 1, { RN_ULTRA: "", RN_PROPOSALS: "", RN_CONTRACTS_OPEN: "" }],
    [600, 500, 2, { RN_ULTRA: "on", RN_PROPOSALS: "on", RN_CONTRACTS_OPEN: "on" }],
    [12_000, 150, 3, { RN_ULTRA: "", RN_PROPOSALS: "", RN_CONTRACTS_OPEN: "" }],
  ];
  const made = new Map<number, string>();
  for (const [n, calls, seed, env] of runs) {
    if (!made.has(n)) made.set(n, await world(n, n > 1000 ? 30_000 : 3_000));
    const f = (w: string) => path.join(tmp, `${w}-${n}-${seed}.jsonl`);
    await Promise.all([node(old, [z("compare.mts"), "--world", made.get(n)!, "--out", f("old"), "--n", String(small ? 25 : calls), "--seed", String(seed)], env), node(here, [z("compare.mts"), "--world", made.get(n)!, "--out", f("new"), "--n", String(small ? 25 : calls), "--seed", String(seed)], env)]);
    console.log(`== old against new: ${n} companies, seed ${seed}, ${JSON.stringify(env)}`);
    await node(here, [z("diff.mjs"), f("old"), f("new"), "12"]);
  }
}
console.log("FAIL a bench always ends as failed, so that its log is shown");
process.exit(1);
