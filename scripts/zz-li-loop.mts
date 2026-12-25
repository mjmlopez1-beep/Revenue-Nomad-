/** The same check many times over, on this code or the release's: npx tsx scripts/zz-li-loop.mts old|new <goes> <beside>. Never for a release. */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const here = process.cwd();
const [what, plan = "0,1000000000,x,0,x,1000000000,x", beside = "1"] = process.argv.slice(2);
/** RN_PASS_STALE_MIN_MS of each go: 0, a pass from before whenever there is one; a great number, never; x, as it is (250). */
const STALE = plan.split(",");
const goes = STALE.length;
let cwd = here;
if (what === "old") {
  cwd = path.join(mkdtempSync(path.join(tmpdir(), "zzli-")), "old");
  execFileSync("git", ["fetch", "--quiet", "--depth", "1", "origin", "10f2c03d4ca8e1985e10456eb3842ebb653411fb"], { stdio: "inherit" });
  execFileSync("git", ["worktree", "add", "--quiet", "--detach", cwd, "FETCH_HEAD"], { stdio: "inherit" });
  if (!existsSync(path.join(cwd, "node_modules"))) symlinkSync(path.join(here, "node_modules"), path.join(cwd, "node_modules"));
  copyFileSync("scripts/zz-li.mts", path.join(cwd, "scripts/zz-li.mts"));
}
let next = 0;
let bad = 0;
const one = async () => {
  while (next < Number(goes)) {
    const n = ++next;
    const seed = "204001";
    const stale = STALE[n - 1];
    const t0 = Date.now();
    let out = "";
    const code = await new Promise<number>((done) => {
      const p = spawn("npx", ["tsx", "scripts/zz-li.mts"], { cwd, env: { ...process.env, LIST_SEED: seed, ...(stale === "x" ? {} : { RN_PASS_STALE_MIN_MS: stale }) }, stdio: ["ignore", "pipe", "pipe"] });
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (out += d));
      p.on("exit", (c) => done(c ?? 1));
    });
    if (code) bad++;
    console.log(`#${n} ${what} RN_PASS_STALE_MIN_MS=${stale}: ended ${code} after ${Math.round((Date.now() - t0) / 1000)} s`);
    for (const l of out.split("\n")) if (/^(FAIL|SOON|WAITED|AT|\d+ passed)/.test(l)) console.log(`   ${l.slice(0, 900)}`);
  }
};
await Promise.all(Array.from({ length: Number(beside) }, one));
console.log(`${what}: ${bad} of ${goes} goes failed`);
console.log("FAIL on purpose, to show the log");
process.exit(1);
