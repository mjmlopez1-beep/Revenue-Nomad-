/**
 * CI's jobs together run every suite of scripts/test-all.sh exactly once (scripts/ci-shards.mjs), and the job "test" fails
 * when one is missing, run twice, skipped, failed or never reported. Its needs in the workflow are checked too.
 *
 *   node scripts/test-ci-shards.mjs
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ELSEWHERE, allSuites, deal, faults } from "./ci-shards.mjs";

let passed = 0;
let failed = 0;
const check = (name, ok, got) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)}`}`);
};
const cli = (...a) => spawnSync(process.execPath, ["scripts/ci-shards.mjs", ...a], { encoding: "utf8" });

const src = readFileSync("scripts/test-all.sh", "utf8");
// Read off the file another way: anywhere a suite is started, a line behind a condition too, so none can be left out quietly.
const inFile = src.replace(/\\\n/g, " ").split("\n").filter((l) => !/^\s*(#|printf )/.test(l)).flatMap((l) => [...l.matchAll(/(?:^|\s)(?:run|serve) ([\w-]+)(?=\s)/g)].map((m) => m[1]));
const all = allSuites();
check("the list is every suite the file starts, in its order", JSON.stringify(all) === JSON.stringify(inFile), { listed: all.length, file: inFile.length, not: inFile.filter((x) => !all.includes(x)) });
check("no two suites share a name", new Set(all).size === all.length);

const parts = [...src.matchAll(/^run landing\S* env LANDING_PORT="\$PORT" LANDING_PART=(\d+)\/(\d+) /gm)].map((m) => [Number(m[1]), Number(m[2])]);
const made = readFileSync("scripts/test-landing.mts", "utf8").match(/^const PARTS = \[\n([^]*?)^\];/m)?.[1].split("\n").filter(Boolean).length;
check("every part of the landing suite is started once", made > 1 && parts.length === made && parts.every(([i, n], k) => i === k + 1 && n === made), { made, parts });

const yml = readFileSync(".github/workflows/ci.yml", "utf8");
const n = Number(yml.match(/CI_JOBS: "(\d+)"/)?.[1]);
const matrix = yml.match(/job: \[([\d, ]+)\]/)?.[1].split(",").map(Number);
check("the workflow starts each of its jobs", n > 1 && JSON.stringify(matrix) === JSON.stringify(Array.from({ length: n }, (_, i) => i + 1)), { n, matrix });
const byCli = Array.from({ length: n }, (_, i) => cli("names", `${i + 1}/${n}`).stdout.trim().split(" "));
check("the jobs' lists together are the full list, each suite once", JSON.stringify(byCli.flat().sort()) === JSON.stringify([...all].sort()), byCli.map((x) => x.length));
const times = JSON.parse(readFileSync("scripts/suite-seconds.json", "utf8"));
const loads = deal(all, times, n).map((j) => j.seconds);
check("no job is planned past 35 minutes of suites", Math.max(...loads) <= 35 * 60, loads);
check("a suite with no time yet is still dealt out", deal([...all, "made-up-suite"], times, n).filter((j) => j.suites.includes("made-up-suite")).length === 1);
check("a job that does not exist has no list, and says so", cli("names", `${n + 1}/${n}`).status !== 0 && cli("names", `0/${n}`).status !== 0);

const last = yml.slice(yml.indexOf("\n  test:\n"));
const job = last.slice(1, last.slice(8).search(/\n {2}\S/) + 8 || undefined);
check("the job \"test\" runs whatever happened to the others, and passes only on their success", /needs: suites\n/.test(job) && /if: always\(\)/.test(job) && /\[ "\$\{\{ needs\.suites\.result \}\}" = "success" \]/.test(job) && /ci-shards\.mjs verify/.test(job), job);
check("one job failing does not stop the others", /fail-fast: false/.test(yml));
check("nothing in the workflow lets a failure pass", !/continue-on-error|\|\| true/.test(yml));

// The last job's check, on made-up reports.
const report = (mine) => ({ ok: true, checks: { passed: mine.length, failed: 0, skipped: 0 }, failures: [], results: all.map((name) => (name === "types" && mine.includes(name) ? { name, status: "skipped", reason: "its own step" } : mine.includes(name) ? { name, status: "ok" } : { name, status: "skipped", reason: ELSEWHERE })) });
const good = () => byCli.map(report);
const some = byCli[1].find((x) => x !== "types");
const edit = (f) => {
  const g = good();
  f(g);
  return faults(all, n, g);
};
const row = (g, i, name) => g[i].results.find((r) => r.name === name);
check("every suite run once and passed: nothing wrong", edit(() => {}).length === 0, edit(() => {}));
check("a job that never reported is a failure", edit((g) => g.pop()).length > 0);
check("a report that cannot be read is a failure", edit((g) => (g[0] = null)).length > 0);
check("a suite no job ran is a failure", edit((g) => Object.assign(row(g, 1, some), { status: "skipped", reason: ELSEWHERE })).some((x) => x.startsWith(`${some}: run by no job`)));
check("a suite two jobs ran is a failure", edit((g) => Object.assign(row(g, 0, some), { status: "ok", reason: undefined })).some((x) => x.startsWith(`${some}: run by 2 jobs`)));
check("a suite skipped for any other reason is a failure", edit((g) => Object.assign(row(g, 1, some), { status: "skipped", reason: "later" })).some((x) => x === `${some}: skipped`));
check("a failed suite is a failure", edit((g) => Object.assign(row(g, 1, some), { status: "failed" })).some((x) => x === `${some}: failed`));
check("a suite missing from every report is a failure", edit((g) => g.forEach((j) => (j.results = j.results.filter((r) => r.name !== some)))).length > 0);
check("a job that says it is not ok is a failure", edit((g) => (g[2].ok = false)).length > 0);
check("no suites at all is a failure", faults([], n, good()).length > 0);

const dir = mkdtempSync(path.join(tmpdir(), "ci-shards-"));
good().forEach((g, i) => (mkdirSync(path.join(dir, `j${i}`)), writeFileSync(path.join(dir, `j${i}`, "summary.json"), JSON.stringify(g))));
check("the command passes on good reports", cli("verify", String(n), dir).status === 0, cli("verify", String(n), dir).stdout.slice(0, 400));
rmSync(path.join(dir, "j0"), { recursive: true });
check("and exits 1 when one is missing", cli("verify", String(n), dir).status === 1);
check("and when none came", cli("verify", String(n), path.join(dir, "nothing")).status === 1);
rmSync(dir, { recursive: true, force: true });

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
