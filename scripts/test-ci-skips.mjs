/**
 * On GitHub no suite quietly does less (scripts/ci-skips.mjs, scripts/test-all.sh, scripts/test-ci.sh): a missing browser or
 * build stops the run, a suite that leaves out something not listed fails, and every suite with a browser part finds
 * Playwright where GitHub installs it and says SKIP when it goes without.
 *
 *   node scripts/test-ci-skips.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, copyFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ALLOWED, isSkip, notAllowed } from "./ci-skips.mjs";

let passed = 0;
let failed = 0;
const check = (name, ok, got) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got).slice(0, 900)}`}`);
};
const all = readFileSync("scripts/test-all.sh", "utf8");
const names = new Set(spawnSync("bash", ["scripts/test-all.sh"], { env: { ...process.env, LIST_SUITES: "1", ONLY_SUITES: "" }, encoding: "utf8" }).stdout.trim().split("\n"));

check("each skip that is allowed names a suite that runs, and says why", ALLOWED.every(([s, re, why]) => names.has(s) && re instanceof RegExp && why.length > 20), ALLOWED.filter(([s]) => !names.has(s)));
for (const l of ["SKIP the pages: no build", "  (skipped: Playwright is not installed)", "skip: Playwright isn't installed here", "  (the pages: skipped, needs a port)"]) check(`read as left out: ${l.trim()}`, isSkip(l) && notAllowed("layout", `PASS a\n${l}\n3 passed`).length === 1);
for (const l of ["PASS the skip card's label", "12 passed, 0 failed", "PASS SKIP is said"]) check(`not read as left out: ${l}`, !isSkip(l));
check("an allowed one is allowed for its own suite only", !notAllowed("server", "SKIP About reads: no company with an About on this seed").length && notAllowed("rules", "SKIP About reads: no company with an About on this seed").length === 1);

// The runner itself, on a small copy of it with made-up suites.
const d = mkdtempSync(path.join(tmpdir(), "rn-ci-skips-"));
try {
  mkdirSync(path.join(d, "scripts"));
  mkdirSync(path.join(d, ".next"));
  writeFileSync(path.join(d, ".next/BUILD_ID"), "x");
  for (const f of ["ci-skips.mjs", "test-summary.mjs"]) copyFileSync(`scripts/${f}`, path.join(d, "scripts", f));
  const start = all.search(/^# LIST_SUITES: each suite says/m);
  const end = all.lastIndexOf("\nrun ");
  const tail = all.slice(all.indexOf("\n", end + 1) + 1);
  writeFileSync(path.join(d, "scripts/test-all.sh"), `${all.slice(0, start)}\nrun whole bash -c 'echo "seed WHOLE_SEED=7"; echo "3 passed, 0 failed"'\nrun less bash -c 'echo "seed LESS_SEED=42"; echo "  (skipped: Playwright is not installed)"; echo "1 passed, 0 failed"'\n${tail}`);
  const go = (env) => spawnSync("bash", ["scripts/test-all.sh"], { cwd: d, env: { PATH: process.env.PATH, HOME: process.env.HOME, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? "", TMPDIR: d, ...env }, encoding: "utf8" });
  const here = go({});
  check("on a member's own machine a suite may go without", here.status === 0 && /^ok +less/m.test(here.stdout), here.stdout + here.stderr);
  const gh = go({ CI: "true" });
  check("on GitHub the same suite fails, and says what it left out", gh.status === 1 && /^ok +whole/m.test(gh.stdout) && /^FAILED +less/m.test(gh.stdout) && /FAIL +left out on GitHub: \(skipped: Playwright/.test(gh.stdout), gh.stdout + gh.stderr);
  const said = JSON.parse(gh.stdout.match(/^SUMMARY_JSON (.*)$/m)?.[1] ?? "{}");
  check("a suite's seed stands beside its result, passed or failed, and is kept in the summary", /^ok +whole .*\(WHOLE_SEED=7\)$/m.test(gh.stdout) && /^FAILED +less .*\(LESS_SEED=42\)/m.test(gh.stdout) && said.results?.[0].seed === "WHOLE_SEED=7" && said.failures?.[0].seed === "LESS_SEED=42", gh.stdout);
  // An npm with an empty global folder: no Playwright.
  const bin = path.join(d, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "npm"), `#!/bin/sh\necho ${d}/none\n`);
  chmodSync(path.join(bin, "npm"), 0o755);
  const none = go({ CI: "true", PATH: `${bin}:${process.env.PATH}` });
  check("on GitHub with no browser nothing runs and the run fails", none.status !== 0 && /Playwright is not installed/.test(none.stdout) && !/whole/.test(none.stdout), none.stdout + none.stderr);
  rmSync(path.join(d, ".next"), { recursive: true });
  check("nor with no build", go({ CI: "true" }).status !== 0);
} finally {
  rmSync(d, { recursive: true, force: true });
}

// Every suite test-all.sh starts, by file.
const files = [...new Set([...all.matchAll(/scripts\/((?:test-|fresh-eyes)[\w-]*\.m[jt]s)/g)].map((m) => m[1]))].filter((f) => f !== "test-ci-skips.mjs" && f !== "test-summary.mjs" && existsSync(`scripts/${f}`));
const src = Object.fromEntries(files.map((f) => [f, readFileSync(`scripts/${f}`, "utf8")]));
const loads = files.filter((f) => /["'`]playwright["'`]\)|findPlaywright/.test(src[f].replace(/import\(["']playwright["']\)/g, "")));
// Itself, or through a helper that does: perf-pages.mts, or pulseRig.mts, which is held to the same rule here.
const npmsFolder = /npm root -g|"root", "-g"/;
const rigFinds = npmsFolder.test(readFileSync("scripts/pulseRig.mts", "utf8"));
const finds = (t) => npmsFolder.test(t) || /from "\.\/perf-pages\.mts"/.test(t) || (rigFinds && /from "\.\/pulseRig\.mts"/.test(t));
check(`every suite with a browser part (${loads.length}) finds Playwright in npm's global folder`, loads.length >= 30 && loads.every((f) => finds(src[f])), loads.filter((f) => !finds(src[f])));
const says = files.flatMap((f) => [...src[f].matchAll(/console\.log\((["'`])((?:(?!\1).)*)\1/g)].filter((m) => /\bskip(?:ped)?\b|not installed|isn't installed/i.test(m[2]) && !/^(?:\\n)?SKIP\b/.test(m[2])).map((m) => `${f}: ${m[2]}`));
check("a suite that leaves a part out says so on a line starting with SKIP", !says.length, says);
const quiet = files.flatMap((f) => [...src[f].matchAll(/if \(!(?:pw|PLAYWRIGHT)\b[^\n]*\n?[^\n]*/g)].filter((m) => !/SKIP|throw|FAIL|check\(|fail|try/.test(m[0])).map((m) => `${f}: ${m[0]}`));
check("none goes on without a browser and says nothing", !quiet.length, quiet);

const ready = readFileSync(".github/actions/ready/action.yml", "utf8");
check("what a job starts with on GitHub installs Chromium, builds, and lets the checks use port 443", ["npm run build", "playwright@", "install-deps chromium", "playwright install chromium", "wait $browser || {", "ip_unprivileged_port_start=443"].every((x) => ready.includes(x)));
const jobs = ["ci", "try"].map((f) => readFileSync(`.github/workflows/${f}.yml`, "utf8")).flatMap((y) => y.split(/\n(?= {2}[\w-]+:\n)/)).filter((j) => /run: bash scripts\/test-ci\.sh/.test(j));
check("each job on GitHub that runs suites starts with it", jobs.length === 3 && jobs.every((j) => j.includes("uses: ./.github/actions/ready") && j.lastIndexOf("uses: ./.github/actions/ready") < j.indexOf("run: bash scripts/test-ci.sh")), jobs.length);
const ci = readFileSync("scripts/test-ci.sh", "utf8");
check("scripts/test-ci.sh runs as GitHub does, wherever it runs", /^export CI=/m.test(ci) && /npm root -g/.test(ci));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
