/**
 * CI's jobs together run every suite of scripts/test-all.sh exactly once (scripts/ci-shards.mjs), and the job "test" fails
 * when one is missing, run twice, skipped, failed or never reported. Its needs in the workflow are checked too.
 * Then the chosen suites a builder runs on GitHub (scripts/try-suites.sh, scripts/try.mjs, .github/workflows/try.yml): what
 * is asked for is what runs, and only a run in which each of them ran once and passed is called passed.
 *
 *   node scripts/test-ci-shards.mjs
 */
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ELSEWHERE, allSuites, deal, faults } from "./ci-shards.mjs";
import { MOST_JOBS, asked, jobsFor, named, report as tried } from "./try.mjs";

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

// Chosen suites on GitHub: which are asked for, in how many jobs, and what the workflow runs.
const throws = (f) => {
  try {
    f();
    return "";
  } catch (e) {
    return String(e.message);
  }
};
const wish = (suites, more = "") => `Try chosen suites on GitHub\n\nSuites: ${suites}\n${more}\nCo-Authored-By: someone\n`;
check("a try asks for the suites its commit names, each once, and db-* is every one that fits", JSON.stringify(asked(wish("copy, layout copy"), all)) === '["copy","layout"]' && named("db-*", all).length === all.filter((x) => x.startsWith("db-")).length && named("landing*", all).length === parts.length, named("db-*", all));
check("a name that is no suite stops a try, and is said", /nosuch/.test(throws(() => asked(wish("copy nosuch"), all))) && !!throws(() => named("co.y", all)) && !!throws(() => named(" ", all)) && !!throws(() => named("*;ls", all)));
check("so does a commit that names none, or twice", !!throws(() => asked("A fix\n", all)) && !!throws(() => asked(`${wish("copy")}Suites: layout\n`, all)));
const secs = { a: 700, b: 20, c: 200, d: 200, e: 200, f: 200 };
check("a job more only when it saves a minute, and never more than four", jobsFor(["a", "b"], secs) === 1 && jobsFor(["c", "d"], secs) === 2 && jobsFor(["c", "d", "e", "f"], secs) === 4 && jobsFor(all, times) === MOST_JOBS && MOST_JOBS === 4);
const tryYml = readFileSync(".github/workflows/try.yml", "utf8");
const lists = Object.fromEntries([...tryYml.matchAll(/'Jobs: (\d)'\) && '\[([\d,]+)\]'/g)].map((m) => [m[1], m[2]]));
check("the Try workflow starts as many jobs as its commit says, one when it does not say", JSON.stringify(lists) === '{"2":"1,2","3":"1,2,3","4":"1,2,3,4"}' && /\|\| '\[1\]'\) \}\}"/.test(tryYml) && /try\.mjs mine "\$\{\{ matrix\.job \}\}\/\$\{\{ strategy\.job-total \}\}" "\$MESSAGE"/.test(tryYml), lists);
const mine = [1, 2, 3].map((i) => spawnSync(process.execPath, ["scripts/try.mjs", "mine", `${i}/3`, wish("db-* copy layout pages short-cards", "Jobs: 3\n")], { encoding: "utf8" }).stdout.trim().split(" "));
check("its jobs together run each suite asked for once", JSON.stringify(mine.flat().sort()) === JSON.stringify(named("db-* copy layout pages short-cards", all).sort()), mine);
const on = (y) => y.slice(y.indexOf("\non:\n"), y.indexOf("\npermissions:"));
check("Try runs on agent-try-* only, and CI everywhere else", /push:\n\s+branches: \["agent-try-\*\*"\]\n$/.test(on(tryYml)) && /branches: \["\*\*", "!agent-try-\*\*"\]/.test(on(yml)), { try: on(tryYml), ci: on(yml) });
check("a newer try takes the older one's place, and no try's failure is let through", /group: try-\$\{\{ github\.ref \}\}\n\s+cancel-in-progress: true/.test(tryYml) && !/continue-on-error|\|\| true/.test(tryYml) && /fail-fast: false/.test(tryYml));
check("a try's words reach the shell as a variable only", ![...tryYml.matchAll(/run: ([^\n]*(?:\n {10}[^\n]*)*)/g)].some((m) => /github\.event/.test(m[1])));

// What a finished try says, on made-up logs written the way GitHub writes them.
const at = "2026-12-24T20:31:23.5149137Z ";
const logOf = (results, tails = {}) => `\uFEFF${["##[group]Run bash scripts/test-ci.sh", `SUMMARY_JSON ${JSON.stringify({ ok: true, results: [...results, ...all.filter((name) => !results.some((r) => r.name === name)).map((name) => ({ name, status: "skipped", reason: "not asked for" }))], failures: results.filter((r) => r.status === "failed").map((r) => ({ suite: r.name, lines: [`FAIL ${r.name} broke`] })) })}`, ...Object.entries(tails).flatMap(([k, v]) => [`##LOG ${k}`, ...v, `##END ${k}`]), "Post job cleanup.", "the cleanup's own words"].map((l) => at + l).join("\r\n")}\r\n`;
const run = (conclusion, suites = "copy layout") => ({ conclusion, html_url: "https://example.com/run", head_commit: { message: wish(suites) } });
const okRow = (name) => ({ name, status: "ok", seconds: 3, last: "5 passed, 0 failed" });
const bad = { name: "layout", status: "failed", seconds: 9, last: "4 passed, 1 failed" };
const job1 = { id: 1, name: "try (1)", conclusion: "success", steps: [] };
const job2 = { id: 2, name: "try (2)", conclusion: "failure", steps: [{ name: "Suites", conclusion: "failure" }] };
const allOk = tried(run("success"), [job1, { ...job2, conclusion: "success" }], { 1: logOf([okRow("copy")]), 2: logOf([okRow("layout")]) });
check("every suite asked for passed: exit 0", allOk.code === 0 && allOk.lines.filter((l) => l.startsWith("ok ")).length === 2 && allOk.lines.at(-1).startsWith("PASSED: 2 of 2"), allOk);
const oneBad = tried(run("failure"), [job1, job2], { 1: logOf([okRow("copy")]), 2: logOf([bad], { layout: ["the end of its log"] }) });
check("one failed: exit 1, with what failed and the end of its log", oneBad.code === 1 && oneBad.lines.some((l) => l.startsWith("FAILED  layout")) && oneBad.lines.includes("FAIL layout broke") && oneBad.lines.includes("the end of its log") && oneBad.lines.at(-1).startsWith("FAILED: 1 of 2"), oneBad);
check("one that no job ran is never a pass", tried(run("success"), [job1], { 1: logOf([okRow("copy")]) }).code === 2);
check("nor one that two jobs ran", tried(run("success", "copy"), [job1, { ...job1, id: 2 }], { 1: logOf([okRow("copy")]), 2: logOf([okRow("copy")]) }).code === 2);
check("nor a run that was cancelled, or without jobs", tried(run("cancelled", "copy"), [{ ...job1, conclusion: "cancelled" }], { 1: logOf([okRow("copy")]) }).code === 2 && tried(run("failure", "copy"), [], {}).code === 2);
const noBuild = tried(run("failure", "copy"), [{ id: 1, name: "try (1)", conclusion: "failure", steps: [{ name: "Set up job", conclusion: "success" }, { name: "Build, and the browser meanwhile", conclusion: "failure" }] }], { 1: `${at}Failed to compile.\n${at}Post job cleanup.\n${at}later\n` });
check("a build that failed says so, with the end of what it said", noBuild.code === 2 && noBuild.lines.some((l) => /failure at "Build, and the browser meanwhile"/.test(l)) && noBuild.lines.includes("Failed to compile.") && !noBuild.lines.includes("later"), noBuild);

// The script itself, in a made-up repository with a made-up GitHub (a gh that answers from files).
{
  const box = mkdtempSync(path.join(tmpdir(), "try-suites-"));
  const here = path.join(box, "work");
  const env = { ...process.env, PATH: `${box}:${process.env.PATH}`, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", BOX: box };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "PROD_DEFAULTS", "TRY_MINUTES"]) delete env[k];
  const sh = (cmd, more = {}) => spawnSync("bash", ["-c", cmd], { cwd: here, encoding: "utf8", env: { ...env, ...more } });
  mkdirSync(path.join(here, "scripts"), { recursive: true });
  mkdirSync(path.join(here, ".github/workflows"), { recursive: true });
  for (const f of ["scripts/try-suites.sh", "scripts/try.mjs", "scripts/ci-shards.mjs", "scripts/suite-seconds.json", "scripts/test-all.sh", ".github/workflows/try.yml"]) copyFileSync(f, path.join(here, f));
  sh(`git init -q --bare ../origin.git && git init -q -b agent-thing . && git remote add origin ../origin.git && printf 'data/*.key\\n' > .gitignore && git add -A && git commit -q -m 'A change' -m 'Co-Authored-By: someone <a@example.com>'`);
  const gh = (status) => {
    writeFileSync(path.join(box, "log"), logOf([status === "ok" ? okRow("copy") : { ...bad, name: "copy" }], status === "ok" ? {} : { copy: ["the end of copy's log"] }));
    writeFileSync(path.join(box, "gh"), `#!/usr/bin/env bash\necho "$*" >> "$BOX/asked"\n[ "$1" = api ] || exit 1\ncase "$2" in\n*head_sha=*) echo 77 ;;\n*/jobs/5/logs) cat "$BOX/log" ;;\n*/runs/77/jobs*) case "$*" in *--jq*) echo "try (1): done" ;; *) echo '{"jobs":[{"id":5,"name":"try (1)","conclusion":"${status === "ok" ? "success" : "failure"}","steps":[]}]}' ;; esac ;;\n*/runs/77) git -C "$BOX/origin.git" log -1 --format=%B agent-try-thing | node -e 'console.log(JSON.stringify({status:"completed",conclusion:"${status === "ok" ? "success" : "failure"}",html_url:"https://example.com/77",head_commit:{message:require("fs").readFileSync(0,"utf8")}}))' ;;\n*) exit 1 ;;\nesac\n`);
    chmodSync(path.join(box, "gh"), 0o755);
  };
  gh("ok");
  const head = sh("git rev-parse HEAD").stdout.trim();
  const good1 = sh('bash scripts/try-suites.sh "copy"');
  check("try-suites pushes, waits and says a pass: exit 0", good1.status === 0 && /ok\s+copy/.test(good1.stdout) && /PASSED: 1 of 1/.test(good1.stdout), [good1.status, good1.stdout.slice(-600), good1.stderr.slice(-600)]);
  const refs = sh("git -C ../origin.git for-each-ref --format='%(refname:short) %(tree) %(parent) %(contents:subject)'").stdout.trim();
  const tree = sh("git rev-parse 'HEAD^{tree}'").stdout.trim();
  check("it writes one branch, agent-try-<this branch>: this branch's files with one empty commit on top", refs === `agent-try-thing ${tree} ${head} Try chosen suites on GitHub`, refs);
  check("this branch stays as it was", sh("git rev-parse HEAD").stdout.trim() === head && sh("git status --porcelain").stdout === "" && sh("git branch --format='%(refname:short)'").stdout.trim() === "agent-thing");
  check("the commit keeps the lines its parent's message ends with", /Suites: copy\nJobs: 1\n\nCo-Authored-By: someone <a@example\.com>/.test(sh("git -C ../origin.git log -1 --format=%B agent-try-thing").stdout));
  gh("failed");
  sh("echo more >> .gitignore");
  const bad1 = sh('bash scripts/try-suites.sh "copy"', { PROD_DEFAULTS: "1" });
  check("a failed suite: exit 1, and the end of its log", bad1.status === 1 && /FAILED\s+copy/.test(bad1.stdout) && /the end of copy's log/.test(bad1.stdout), [bad1.status, bad1.stdout.slice(-600), bad1.stderr.slice(-600)]);
  check("what is not committed is said to be left out, and PROD_DEFAULTS=1 asks for production's flags", /NOTE: 1 changed file/.test(bad1.stdout) && /^Flags: production$/m.test(sh("git -C ../origin.git log -1 --format=%B agent-try-thing").stdout));
  const again = sh("bash scripts/try-suites.sh --run 77");
  check("--run waits for a run already started", again.status === 1 && /FAILED\s+copy/.test(again.stdout), [again.status, again.stdout.slice(-300), again.stderr]);
  check("a name that is no suite pushes nothing: exit 2", sh('bash scripts/try-suites.sh "nosuch"').status === 2 && sh("bash scripts/try-suites.sh").status === 2 && sh("bash scripts/try-suites.sh --run x").status === 2);
  const before = sh("git -C ../origin.git rev-parse agent-try-thing").stdout;
  mkdirSync(path.join(here, "data"));
  sh("git checkout -q .gitignore && echo secret > data/intel-seed.key && git add -f data/intel-seed.key && git commit -q -m oops && git rm -q --cached data/intel-seed.key && git commit -q -m 'taken out again'");
  const secret = sh('bash scripts/try-suites.sh "copy"');
  check("a private file in any commit not on GitHub yet stops it before the push", secret.status === 2 && /private file/.test(secret.stderr) && sh("git -C ../origin.git rev-parse agent-try-thing").stdout === before, [secret.status, secret.stderr]);
  check("it asks GitHub's REST API only", readFileSync(path.join(box, "asked"), "utf8").trim().split("\n").every((l) => l.startsWith("api repos/{owner}/{repo}/actions/")), existsSync(path.join(box, "asked")));
  rmSync(box, { recursive: true, force: true });
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
