/**
 * CI's jobs together run every suite of scripts/test-all.sh exactly once (scripts/ci-shards.mjs), and the job "test" fails
 * when one is missing, run twice, skipped, failed or never reported. The same for the flag-sensitive suites with production's
 * flags and the job "test (production defaults)". What the workflow needs, cancels and lets off is checked too: nothing is run
 * again only for a commit whose very files a whole green run already proved (scripts/ci-proven.mjs).
 * Then the chosen suites a builder runs on GitHub (scripts/try-suites.sh, scripts/try.mjs, .github/workflows/try.yml): what
 * is asked for is what runs, and only a run in which each of them ran once and passed is called passed.
 *
 *   node scripts/test-ci-shards.mjs
 */
import { execFile, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { join, others } from "./ci-join.mjs";
import { WORKFLOW, find, fullRun, whyNot } from "./ci-proven.mjs";
import { ALONE, ELSEWHERE, FLAGS, LANES, allSuites, deal, faults, flagSuites, newest, planOf } from "./ci-shards.mjs";
import { MOST_JOBS, PLACES, SHORT, asked, jobsFor, named, placesFor, readJob, report as tried } from "./try.mjs";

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
// The times are of the suites CI ran before, in both passes: one that is on no list now was dropped.
const times = JSON.parse(readFileSync("scripts/suite-seconds.json", "utf8"));
const gone = Object.keys(times).filter((x) => !all.includes(x));
check("no suite CI ran before is missing (one taken out on purpose leaves scripts/suite-seconds.json too)", all.length >= 372 && Object.keys(times).length >= 372 && !gone.length, { suites: all.length, gone });

// The long suites that run in parts, each part a suite of its own: PARTS in the file says what each has.
const partsOf = (name) => readFileSync(`scripts/test-${name}.mts`, "utf8").match(/^const PARTS = \[\n([^]*?)^\];/m)?.[1] ?? "";
for (const [name, v] of [["landing", "LANDING"], ["connected", "CONNECTED"]]) {
  const parts = [...src.matchAll(new RegExp(`^run ${name}\\S* env ${v}_PORT="\\$PORT" ${v}_PART=(\\d+)/(\\d+) `, "gm"))].map((m) => [Number(m[1]), Number(m[2])]);
  const made = partsOf(name).split("\n").filter(Boolean).length;
  check(`every part of the ${name} suite is started once`, made > 1 && parts.length === made && parts.every(([i, n], k) => i === k + 1 && n === made), { made, parts });
}
const inParts = new Function(`return [${partsOf("connected")}]`)();
const whole = readFileSync("scripts/test-connected.mts", "utf8").match(/^const part = .* : (\{ rules: .* \});$/m)?.[1];
check("the parts of the connected suite are together all of it, nothing twice", JSON.stringify({ rules: inParts.filter((p) => p.rules).length === 1, members: inParts.filter((p) => p.members).length === 1, widths: inParts.flatMap((p) => p.widths) }) === JSON.stringify(new Function(`return ${whole}`)()), { inParts, whole });

const yml = readFileSync(WORKFLOW, "utf8");
/** One job of the workflow, as it is written. */
const jobOf = (id) => yml.split(/\n(?= {2}[\w-]+:\n)/).find((j) => j.startsWith(`  ${id}:\n`)) ?? "";
/** What GitHub makes of one of its expressions: && || ! == and these functions mean there what they mean here. */
const worked = (x, { proven = "", job, stopped = false, message = "" } = {}) =>
  new Function("contains", "format", "fromJSON", "always", "cancelled", "needs", "matrix", "github", `return ${x}`)((a, b) => a.includes(b), (a, ...b) => a.replace(/\{(\d)\}/g, (_, i) => b[i]), JSON.parse, () => true, () => stopped, { proven: { outputs: { run: proven } } }, { job }, { event: { head_commit: { message } } });
/** One line of a job (`key: ${{ ... }}`), worked out. */
const line = (id, key, about) => worked(jobOf(id).match(new RegExp(`\\n +${key}: \\$\\{\\{ (.*) \\}\\}\\n`))?.[1] ?? "undefined", about);
/** The steps of a job that run, by name, when the one called `fails` does. A condition that doesn't ask how it went runs only while all went well. */
const stepsRun = (id, about, fails) => {
  let ok = true;
  return jobOf(id).split(/\n {6}- /).slice(1).flatMap((t) => {
    const [name, when = "true"] = [/(?:^|\n {8})name: (.*)/, /(?:^|\n {8})if: \$\{\{ (.*) \}\}/].map((r) => t.match(r)?.[1]);
    if (!((ok || /always\(\)/.test(when)) && worked(when, about))) return [];
    if (name && name === fails) ok = false;
    return [name ?? t.match(/uses: (\S+)/)[1]];
  });
};
const flagged = flagSuites();
/** Both passes: how many jobs share its suites, and what each runs. */
const pass = (id, n, suites, ...last) => {
  const byCli = Array.from({ length: n }, (_, i) => cli("names", `${i + 1}/${n}`, ...last).stdout.trim().split(" "));
  check(`${id}: the jobs' lists together are the full list, each suite once`, suites.length > 0 && JSON.stringify(byCli.flat().sort()) === JSON.stringify([...suites].sort()), byCli.map((x) => x.length));
  const loads = planOf(suites, times, n).map((j) => j.seconds);
  check(`${id}: no job is planned past 15 minutes of suites`, Math.max(...loads) <= 15 * 60, loads);
  check(`${id}: a job that does not exist has no list, and says so`, cli("names", `${n + 1}/${n}`, ...last).status !== 0 && cli("names", `0/${n}`, ...last).status !== 0);
  return { n, byCli };
};
const { n, byCli } = pass("suites", Number(yml.match(/\n {2}CI_JOBS: "(\d+)"/)?.[1]), all);
const prod = pass("production", Number(jobOf("production").match(/\n +SHARD: 1\/(\d+)\n/)?.[1]), flagged, FLAGS);
const upTo = Array.from({ length: n }, (_, i) => i + 1);
check("the workflow starts each job of the suites, and the last is called test", n > 1 && JSON.stringify(line("suites", "job", {})) === JSON.stringify(upTo) && JSON.stringify(["types", ...upTo.map((job) => line("suites", "name", { job })), "test (production defaults)"]) === JSON.stringify(fullRun(n)) && jobOf("suites").includes("SHARD: ${{ matrix.job }}/${{ env.CI_JOBS }}"), upTo.map((job) => line("suites", "name", { job })));
check("production's flags have one job, which is its own result", prod.n === 1 && /\n {4}name: test \(production defaults\)\n/.test(jobOf("production")) && !/matrix/.test(jobOf("production")));
const tryYml = readFileSync(".github/workflows/try.yml", "utf8");
// Two full runs and every place taken is 22: two tries wait then. Replayed over the 53 runs of Dec 30, 2026, a seventh job made a full run 2 minutes shorter and a try half a minute longer.
check("two full runs fit the 20 machines there are, and so do one full run and all the tries' places", 2 * fullRun(n).length <= 20 && fullRun(n).length + PLACES <= 20, [fullRun(n).length, PLACES]);
check("both workflows run as many suites side by side as the plan counts on", [yml, tryYml].every((y) => y.includes(`\n  LANES: "${LANES}"\n`) || y.includes(`\n      LANES: "${LANES}"\n`)));
check("the flag-sensitive list is the 37 suites it was, or more, each once", flagged.length >= 37 && new Set(flagged).size === flagged.length && flagged.every((x) => all.includes(x)), flagged.filter((x) => !all.includes(x)));
check("production's pass runs that list with production's flags", /PROD_DEFAULTS: "1"\n\s+ONLY_SUITES: flag-sensitive\n/.test(jobOf("production")) && !/PROD_DEFAULTS|ONLY_SUITES/.test(jobOf("suites")));
check("a suite with no time yet is still dealt out", deal([...all, "made-up-suite"], times, n).filter((j) => j.suites.includes("made-up-suite")).length === 1);
{
  // The runner's own word on a list it should not deal out: said before it reads or writes anything (its CI_OUT is made up here, for this suite runs inside one).
  const box = mkdtempSync(path.join(tmpdir(), "ci-shards-"));
  const r = spawnSync("bash", ["scripts/test-ci.sh"], { encoding: "utf8", env: { ...process.env, CI_OUT: path.join(box, "out"), GITHUB_STEP_SUMMARY: "", SHARD: "1/2", ONLY_SUITES: "copy" } });
  check("a job's part is dealt out of every suite or the flag-sensitive ones, never of another list", r.status === 2 && /and no other list/.test(r.stderr) && !r.stdout && !existsSync(path.join(box, "out")), [r.status, r.stdout.slice(0, 300), r.stderr.slice(0, 300)]);
  rmSync(box, { recursive: true, force: true });
}

{
  // The lanes themselves: scripts/test-ci.sh as it is, on a short copy of scripts/test-all.sh with made-up suites.
  const box = mkdtempSync(path.join(tmpdir(), "ci-lanes-"));
  for (const d of ["scripts", ".next", "bin"]) mkdirSync(path.join(box, d));
  for (const f of ["test-ci.sh", "ci-shards.mjs", "try.mjs", "test-summary.mjs", "ci-skips.mjs"]) copyFileSync(`scripts/${f}`, path.join(box, "scripts", f));
  writeFileSync(path.join(box, ".next/BUILD_ID"), "x");
  writeFileSync(path.join(box, "scripts/make-test-seed.mjs"), "");
  // Three measures speed: it runs alone, though it would be dealt out first.
  writeFileSync(path.join(box, "scripts/ci-shards.mjs"), readFileSync("scripts/ci-shards.mjs", "utf8").replace(/export const ALONE = \[.*\];/, 'export const ALONE = ["three"];'));
  writeFileSync(path.join(box, "scripts/suite-seconds.json"), JSON.stringify({ one: 3, two: 2, three: 9, broken: 1, types: 0 }));
  const made = { one: "sleep 1; date +%s%N > one.end; echo port $PORT $MOCK_BASE; echo 1 passed, 0 failed", two: "date +%s%N > two.start; echo port $PORT $MOCK_BASE; echo 2 passed, 0 failed", three: "date +%s%N > three.start; echo port $PORT $MOCK_BASE; echo 3 passed, 0 failed", broken: "echo seed MADE_UP_SEED=7; echo FAIL it broke; exit 1", types: "echo never" };
  writeFileSync(path.join(box, "scripts/test-all.sh"), `${src.slice(0, src.search(/^# LIST_SUITES: each suite says/m))}\n${src.slice(src.search(/^if \[ -n "\$\{LIST_SUITES:-\}" \]; then\n {2}run\(\)/m), src.indexOf("\n# The critical paths first"))}\nexport PORT MOCK_BASE\n${Object.entries(made).map(([k, v]) => `run ${k} bash -c '${v}'`).join("\n")}\n${src.slice(src.lastIndexOf('\n[ -n "${LIST_SUITES:-}" ] && exit 0') + 1)}`);
  // As on GitHub, without a browser to look for.
  writeFileSync(path.join(box, "scripts/ci-skips.mjs"), "");
  const go = (more) => spawnSync("bash", ["scripts/test-ci.sh"], { cwd: box, encoding: "utf8", env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: box, CI_OUT: path.join(box, "out"), TYPES_CHECKED: "1", GITHUB_ACTIONS: "true", ...more } });
  const said = (r) => JSON.parse(r.stdout.match(/^SUMMARY_JSON (.*)$/m)?.[1] ?? "{}");
  const of = (r) => said(r).results?.map((x) => `${x.name} ${x.status}`).sort().join();
  const all4 = "broken failed,one ok,three ok,two ok,types skipped";
  const side = go({ LANES: "2" });
  const ns = (f) => BigInt(readFileSync(path.join(box, f), "utf8").trim());
  const portOf = (k) => readFileSync(path.join(box, "out/logs", `${k}.out`), "utf8").split("\n")[0];
  check("lanes: each suite runs once in one of them, side by side, and one that failed fails the job", side.status === 1 && of(side) === all4 && ns("two.start") < ns("one.end") && said(side).suites?.total === 5, [side.status, side.stdout.slice(-1500), side.stderr.slice(-500)]);
  check("lanes: on ports of their own", portOf("one") === "port 4600 4650" && portOf("two") === "port 5600 5650" && portOf("three") === "port 6600 6650", [portOf("one"), portOf("two"), portOf("three")]);
  check("lanes: one that measures speed waits until nothing runs beside it", ns("three.start") > ns("one.end") && /^3\| ok +three/m.test(side.stdout), side.stdout.slice(-900));
  check("lanes: a suite the workflow checks elsewhere keeps its own reason, and the failed one's log is there, seed and all", said(side).skippedSuites?.[0]?.reason?.startsWith("checked in the workflow's own job") && readJob(side.stdout).kept.broken?.includes("FAIL it broke") && said(side).failures?.[0]?.seed === "MADE_UP_SEED=7" && /^\d\| FAILED +broken/m.test(side.stdout), side.stdout.slice(-900));
  // A check that something takes less than 2 seconds is only fair on a machine that does nothing else. The time is known by its name
  // or by where it came from (a clock's answer less an earlier one), and the limit may have a name of its own.
  const all1 = src.split("\n");
  const num = (x) => Number((x ?? "1").replace(/_/g, ""));
  const quickIn = (text) => {
    const limits = new Map([...text.matchAll(/^\s*const ([A-Z][A-Z_]*) = ([\d_]+);/gm)].map((m) => [m[1], m[2]]));
    const times = [...text.matchAll(/\b(\w+) \+?= (?:Math\.\w+\()?(?:performance|Date)\.now\(\) - \w/g)].map((m) => m[1]);
    const bound = new RegExp(`(?:\\b(?:${["ms", "took", "wall", "hold", "held", "ttfb", "p\\d\\d", ...times].join("|")})"?\\)?|Ms|(?:pct|median)\\([\\w, ]+\\)|\\.\\.\\.ms\\)|(?:performance|Date)\\.now\\(\\) - \\w+)\\s*<=?\\s*([\\d_.]+|[A-Z][A-Z_]*)(?:\\s*\\*\\s*([\\d_]+))?`, "g");
    // Whatever the time is called, a check that prints it in ms and holds it to a named limit ("wait <= 2 * BAR", mcp-fast 2026-12-25).
    const named = (l) => /\} ms\b/.test(l) && [...l.matchAll(/\b\w+ <=? (?:([\d_]+) \* )?([A-Z][A-Z_]*)\b/g)].some((m) => limits.has(m[2]) && num(m[1]) * num(limits.get(m[2])) < 2000);
    return text.split("\n").find((l) => /^\s*(?:if \(.*\) )?(?:check|ok|eq)\(/.test(l) && (named(l) || [...l.matchAll(bound)].some((m) => num(limits.get(m[1]) ?? m[1]) * num(m[2]) < 2000)));
  };
  check("a time limit under 2 seconds is found however it is written", ["ms < 600", "performance.now() - t0 < 50", "worst.hold <= OTHER", 'mid("held") <= OTHER', "median(gaps) <= 1_50", "one < 5", "took < 2.7 * 150", "wait <= 2 * OTHER, `${wait} ms`"].every((x) => quickIn(`const OTHER = 500;\nconst one = performance.now() - at;\ncheck("made up", ${x});`)) && !["ms < 3000", "Date.now() - t0 < 60_000", "worst.hold <= LATER", "rows < 5"].some((x) => quickIn(`const LATER = 5_000;\ncheck("made up", ${x});`)));
  const quick = readdirSync("scripts").filter((f) => /^test-.*\.m[tj]s$/.test(f) && f !== "test-ci-shards.mjs").flatMap((f) => {
    const hit = quickIn(readFileSync(`scripts/${f}`, "utf8"));
    const names = all1.filter((l) => !l.startsWith("#") && l.includes(`scripts/${f}`)).map((l) => l.match(/(?:^|\s)(?:run|serve) (\S+) /)?.[1]);
    return hit ? names.filter((s) => !ALONE.includes(s)).map((s) => `${s} (${f}): ${hit.trim().slice(0, 90)}`) : [];
  });
  check("lanes: every suite that holds Merlin to less than 2 seconds runs alone (ALONE in scripts/ci-shards.mjs)", quick.length === 0 && ALONE.every((s) => all.includes(s)) && new Set(ALONE).size === ALONE.length, quick);
  // Every database suite uses the one Postgres: it may look at, or end, only the connections to its own database.
  const wide = readdirSync("scripts").filter((f) => /^test-.*\.mts$/.test(f)).flatMap((f) => readFileSync(`scripts/${f}`, "utf8").split("\n").filter((l) => /FROM pg_stat_activity/.test(l) && !/datname = current_database\(\)/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 90)}`));
  check("lanes: no suite reaches into the database of the one beside it", wide.length === 0, wide);
  const alone = go({ ONLY_SUITES: "one three", ONLY_WHY: "not asked for" });
  check("one lane runs them one after the other, and says which were not asked for", alone.status === 0 && of(alone) === "broken skipped,one ok,three ok,two skipped,types skipped" && /^ok +one/m.test(alone.stdout) && said(alone).skippedSuites.every((x) => x.reason === "not asked for") && !existsSync(path.join(box, "out/logs/two.out")), [alone.status, alone.stdout.slice(-900), alone.stderr.slice(-500)]);
  rmSync(box, { recursive: true, force: true });
}

// The two results other people wait for, "test" and "test (production defaults)": jobs that do a share of the work and then judge the whole.
{
  const setUp = ["actions/checkout@v4", "Packages, build and browser"];
  const own = [...setUp, "Suites", "Upload the logs", "This job's results"];
  const joins = ["Every other job passed", "Every job's results", "Every suite ran once and passed"];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check("a job of the suites runs its share and hands in its results, also when a suite failed", upTo.slice(0, -1).every((job) => same(stepsRun("suites", { job }), own) && same(stepsRun("suites", { job }, "Suites"), own)), stepsRun("suites", { job: 1 }));
  check('"test" does so too, and then passes only when every other job did and their reports show each suite run once', same(stepsRun("suites", { job: n }), [...own, ...joins]) && same(stepsRun("suites", { job: n }, "Suites"), own) && same(stepsRun("suites", { job: n }, joins[0]), [...own, joins[0]]) && jobOf("suites").includes("run: node scripts/ci-join.mjs\n") && jobOf("suites").includes('run: node scripts/ci-shards.mjs verify "$CI_JOBS" "${{ runner.temp }}/results"\n') && jobOf("suites").includes("pattern: suite-results-*\n"), stepsRun("suites", { job: n }));
  check('"test (production defaults)" runs its suites and checks that each ran once', same(stepsRun("production", {}), [...setUp, "Flag-sensitive suites, production's flags", "Upload the logs", "Every flag-sensitive suite ran once and passed"]) && jobOf("production").includes('run: node scripts/ci-shards.mjs verify 1 "${{ runner.temp }}/results" flag-sensitive\n') && jobOf("production").includes("CI_OUT: ${{ runner.temp }}/results/production\n"), stepsRun("production", {}));
  const let_off = ["actions/checkout@v4", "An earlier run proved it"];
  check("let off by an earlier run, both results alone run, and each asks GitHub again and names it", same(line("suites", "job", { proven: "40" }), [n]) && same(stepsRun("suites", { proven: "40", job: n }), let_off) && same(stepsRun("production", { proven: "40" }), let_off) && line("types", "if", { proven: "40" }) === false && ["suites", "production"].every((id) => jobOf(id).includes('run: node scripts/ci-proven.mjs check "${{ needs.proven.outputs.run }}"\n')));
  check("nothing starts in a run that was stopped, so the newer push that stopped it waits for nothing", ["types", "suites", "production"].every((id) => line(id, "if", { stopped: true }) === false && line(id, "if", {}) === true && jobOf(id).includes("\n    needs: proven\n")));
  check('"test" has time to wait for a job that found its machine late', line("suites", "timeout-minutes", { job: 1 }) === 40 && line("suites", "timeout-minutes", { job: n }) >= 40 + 60);
}
{
  // Its wait (scripts/ci-join.mjs), on made-up answers.
  const names = others(n);
  check('"test" waits for the types and every other job of the suites', JSON.stringify(names) === JSON.stringify(["types", ...upTo.slice(0, -1).map((i) => `suites (${i} of ${n})`)]), names);
  const job = (name, conclusion, more) => ({ id: 1, name, run_attempt: 1, status: conclusion ? "completed" : "in_progress", conclusion, ...more });
  const green = [...names, "test (production defaults)"].map((x) => job(x, "success"));
  const but = (i, conclusion, more) => green.map((j, k) => (k === i ? job(j.name, conclusion, more) : j));
  const waits = [];
  const go = async (...answers) => {
    let i = 0;
    let clock = 0;
    waits.length = 0;
    return join(names, async () => { const a = answers[Math.min(i++, answers.length - 1)]; if (!a) throw new Error("GitHub answered 500"); return { jobs: a }; }, { wait: 60_000, sleep: async (ms) => void (waits.push(ms), (clock += ms)), say: () => {}, now: () => clock });
  };
  check("every one of them green: it goes on", (await go(green)).length === 0 && !waits.length);
  for (const c of ["failure", "cancelled", "skipped", "timed_out"]) check(`one that ended in ${c} fails it at once`, JSON.stringify(await go(but(2, c))) === JSON.stringify([`"${names[2]}" ended in ${c}`]) && !waits.length);
  check("one that is not in the run fails it", JSON.stringify(await go(green.slice(1))) === '["\\"types\\" is not in this run"]');
  check("one still going is waited for, and counts as it ends", (await go(but(1, null), but(1, null), green)).length === 0 && waits.length === 2 && (await go(but(1, null), but(1, "failure"))).length === 1);
  check("not for ever", /That took too long/.test((await go(but(1, null)))[0]) && waits.length === 3, waits);
  check("GitHub not answering for a moment is asked again, and never a pass", (await go(null, null, green)).length === 0 && /GitHub answered 500/.test((await go(null))[0]));
  check("a run asked for again in part: the newest of each job counts", (await go([...but(1, "failure"), job(names[1], "success", { id: 9, run_attempt: 2 })])).length === 0 && (await go([...green, job(names[1], "failure", { id: 9, run_attempt: 2 })])).length === 1);
}
check("the types and the whole build are a job beside the suites", /run: npx tsc --noEmit -p \.\n/.test(jobOf("types")) && /\n +run: npm run build\n/.test(jobOf("types")) && !/RN_BUILD_SKIP_TYPES/.test(yml) && line("types", "if", {}) === true);
check("an agent's own branch never asks for an earlier proof, nor does a run asked for again", jobOf("proven").includes("\n    if: ${{ !startsWith(github.ref, 'refs/heads/agent-') && github.run_attempt == 1 }}\n"));
check("a newer push cancels the older run of an agent-* branch, and of no other", yml.includes("\nconcurrency:\n  group: ci-${{ startsWith(github.ref, 'refs/heads/agent-') && github.ref || github.run_id }}\n  cancel-in-progress: ${{ startsWith(github.ref, 'refs/heads/agent-') }}\n") && yml.split("concurrency:").length === 2);
check("one job failing does not stop the others", yml.split("matrix:").length === 2 && yml.split("fail-fast: false").length === 2);
check("nothing in the workflow lets a failure pass", !/continue-on-error|\|\| true/.test(yml + readFileSync(".github/actions/ready/action.yml", "utf8")));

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

{
  // Production's pass: the same rules on its own list; what runs in the other pass is not missing here.
  const say = (mine) => ({ ok: true, checks: { passed: mine.length, failed: 0, skipped: 0 }, failures: [], results: all.map((name) => (mine.includes(name) ? { name, status: "ok" } : { name, status: "skipped", reason: ELSEWHERE })) });
  const reports = prod.byCli.map(say);
  check("production's pass: each of its suites run once and passed is nothing wrong", faults(flagged, prod.n, reports).length === 0, faults(flagged, prod.n, reports));
  check("production's pass: a suite of its list that ran in no job is a failure", faults(flagged, prod.n, [say(prod.byCli[0].slice(1)), ...reports.slice(1)]).some((x) => x === `${prod.byCli[0][0]}: run by no job`));
  check("production's pass: one job that never reported is a failure", faults(flagged, prod.n, reports.slice(1)).length > 0);
}

const dir = mkdtempSync(path.join(tmpdir(), "ci-shards-"));
good().forEach((g, i) => (mkdirSync(path.join(dir, `j${i}`)), writeFileSync(path.join(dir, `j${i}`, "summary.json"), JSON.stringify(g))));
check("the command passes on good reports", cli("verify", String(n), dir).status === 0, cli("verify", String(n), dir).stdout.slice(0, 400));
{
  // "Re-run failed jobs": the job that failed hands in its results again, beside the first ones.
  const again = mkdtempSync(path.join(tmpdir(), "ci-again-"));
  const put = (name, r) => (mkdirSync(path.join(again, name)), writeFileSync(path.join(again, name, "summary.json"), JSON.stringify(r)));
  good().forEach((g, i) => put(`suite-results-${i + 1}-1`, i === 1 ? { ...g, ok: false } : g));
  check("a job that failed once and was not run again is a failure", cli("verify", String(n), again).status === 1);
  put("suite-results-2-2", good()[1]);
  check("run again and passed: its newest results count, beside the others' first ones", cli("verify", String(n), again).status === 0, cli("verify", String(n), again).stdout.slice(-400));
  put("suite-results-3-10", { ...good()[2], ok: false });
  put("suite-results-3-9", good()[2]);
  check("the newest is by number, and a newer failure is a failure", cli("verify", String(n), again).status === 1 && newest(["suite-results-3-9", "suite-results-3-10", "production"]).join() === "suite-results-3-10,production");
  rmSync(again, { recursive: true, force: true });
  check("each job's results are handed in under its attempt's number", yml.includes("name: suite-results-${{ matrix.job }}-${{ github.run_attempt }}\n") && yml.includes("pattern: suite-results-*\n"));
}
rmSync(path.join(dir, "j0"), { recursive: true });
check("and exits 1 when one is missing", cli("verify", String(n), dir).status === 1);
check("and when none came", cli("verify", String(n), path.join(dir, "nothing")).status === 1);
rmSync(dir, { recursive: true, force: true });

// An earlier run as proof (scripts/ci-proven.mjs): only a whole green run of the same commit, started by a push of it here.
{
  const sha = "a".repeat(40);
  const must = fullRun(n);
  const at = { sha, repo: "o/r", me: 50, event: "push", must };
  const green = { id: 40, path: `${WORKFLOW}@refs/heads/agent-x`, head_sha: sha, event: "push", status: "completed", conclusion: "success", head_repository: { full_name: "o/r" }, head_branch: "agent-x", html_url: "https://example.com/40", created_at: "2026-12-24T20:00:00Z" };
  const jobs = must.map((name) => ({ name, conclusion: "success" }));
  check("a whole green run of the same commit is proof", whyNot(green, jobs, at) === "");
  const no = { "another commit's": [{ ...green, head_sha: "b".repeat(40) }, jobs], "another workflow's": [{ ...green, path: ".github/workflows/try.yml" }, jobs], "a pull request's": [{ ...green, event: "pull_request" }, jobs], "a fork's": [{ ...green, head_repository: { full_name: "x/r" } }, jobs], "a failed": [{ ...green, conclusion: "failure" }, jobs], "a cancelled": [{ ...green, conclusion: "cancelled" }, jobs], "an unfinished": [{ ...green, status: "in_progress", conclusion: null }, jobs], "a run that was let off itself is no proof, nor one with a job missing: the": [green, jobs.slice(1)] };
  for (const [k, [r, j]] of Object.entries(no)) check(`${k} run is no proof`, whyNot(r, j, at) !== "", whyNot(r, j, at));
  check("nor one with a job skipped", whyNot(green, jobs.map((j, i) => (i === 3 ? { ...j, conclusion: "skipped" } : j)), at) !== "" && whyNot(green, jobs, { ...at, must: [] }) !== "");
  const world = (...pages) => {
    let i = 0;
    return async (q) => (q.includes("/jobs") ? { jobs: q.includes("/41/") ? jobs.map((j) => ({ ...j, conclusion: "skipped" })) : jobs } : { workflow_runs: pages[Math.min(i++, pages.length - 1)] });
  };
  const waits = [];
  const how = { wait: 60_000, sleep: async (ms) => void waits.push(ms), say: () => {} };
  const going = (id) => ({ ...green, id, status: "in_progress", conclusion: null });
  check("the proof is found past a run that was let off itself", (await find(at, world([{ ...green, id: 41 }, green]), how))?.id === 40);
  check("this very run is no proof of itself", (await find({ ...at, me: 40 }, world([green]), how)) === null);
  check("a run of the same commit still going is waited for, and is proof once it is green", (await find(at, world([going(40)], [going(40)], [green]), how))?.id === 40 && waits.length === 2, waits);
  check("one that then fails is not: everything runs", (await find(at, world([going(40)], [{ ...green, conclusion: "failure" }]), how)) === null);
  let clock = 0;
  check("it is not waited for past the longest wait", (await find(at, world([going(40)]), { ...how, now: () => (clock += 25_000) })) === null);
  waits.length = 0;
  check("two pushes never wait for each other: only for a run that began before", (await find(at, world([going(60)]), how)) === null && !waits.length);
  check("a pull request's run waits for the push of its commit, whichever began first", (await find({ ...at, event: "pull_request" }, world([going(60)], [{ ...green, id: 60 }]), how))?.id === 60);

  // The command, as the workflow runs it, in a made-up repository with a made-up GitHub.
  const box = mkdtempSync(path.join(tmpdir(), "ci-proven-"));
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: box, encoding: "utf8" }).stdout.trim();
  git("init", "-q", ".");
  writeFileSync(path.join(box, "a"), "1");
  git("add", "-A");
  git("commit", "-q", "-m", "one");
  const head = git("rev-parse", "HEAD");
  let answer = { ...green, head_sha: head };
  let theirs = jobs;
  const hub = createServer((q, r) => {
    if (!answer) return void r.writeHead(500).end();
    r.end(JSON.stringify(q.url.includes("/jobs") ? { jobs: theirs } : /runs\/40$/.test(q.url) ? answer : { workflow_runs: [answer] }));
  });
  await new Promise((f) => hub.listen(0, "127.0.0.1", f));
  const cmd = (...a) => new Promise((f) => {
    for (const x of ["out", "sum"]) writeFileSync(path.join(box, x), "");
    execFile(process.execPath, [path.resolve(a[0] === "join" ? "scripts/ci-join.mjs" : "scripts/ci-proven.mjs"), ...a], { cwd: box, env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${hub.address().port}`, GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "50", GITHUB_EVENT_NAME: "push", GITHUB_TOKEN: "", PROVE_SHA: head, PROVE_PAUSE: "1", CI_JOBS: String(n), GITHUB_OUTPUT: path.join(box, "out"), GITHUB_STEP_SUMMARY: path.join(box, "sum") } }, (e, stdout, stderr) => f({ code: e?.code ?? 0, stdout, stderr, out: readFileSync(path.join(box, "out"), "utf8"), sum: readFileSync(path.join(box, "sum"), "utf8") }));
  });
  const yes = await cmd("find");
  check("find names the run that proves the commit", yes.code === 0 && yes.out === "run=40\n", yes);
  const named40 = await cmd("check", "40");
  check("check says in the summary which run it was", named40.code === 0 && /Nothing was run again: .*\[run 40\]\(https:\/\/example\.com\/40\).*agent-x/.test(named40.sum), named40);
  theirs = jobs.slice(0, -1);
  const short = [await cmd("find"), await cmd("check", "40")];
  check("a run that did not run everything lets nothing off, and check fails", short[0].code === 0 && short[0].out === "run=\n" && short[1].code === 1 && /does not prove/.test(short[1].sum), short);
  theirs = jobs;
  answer = null;
  const silent = [await cmd("find"), await cmd("check", "40")];
  check("no answer from GitHub: everything runs, and check fails", silent[0].code === 0 && silent[0].out === "run=\n" && silent[1].code === 1, silent);
  answer = { ...green, head_sha: head };
  writeFileSync(path.join(box, "a"), "2");
  git("commit", "-qam", "merged into its base, with more in it");
  const merged = [await cmd("find"), await cmd("check", "40")];
  check("files that are not the commit's own are never let off", merged[0].out === "run=\n" && merged[1].code === 1, merged);
  // The command "test" waits with, against the same made-up GitHub.
  theirs = must.map((name, id) => ({ id, name, run_attempt: 1, status: "completed", conclusion: name === "test" ? null : "success" }));
  const joined = await cmd("join");
  theirs = theirs.map((j) => (j.name === "types" ? { ...j, conclusion: "failure" } : j));
  const apart = await cmd("join");
  check("the command exits 0 when the other jobs passed, and 1 with the one that did not", joined.code === 0 && /Every other job passed: types, suites \(1 of/.test(joined.stdout) && apart.code === 1 && /^FAIL "types" ended in failure$/m.test(apart.stdout), [joined, apart]);
  hub.close();
  rmSync(box, { recursive: true, force: true });
}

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
check("a try asks for the suites its commit names, each once, and db-* is every one that fits", JSON.stringify(asked(wish("copy, layout copy"), all)) === '["copy","layout"]' && named("db-*", all).length === all.filter((x) => x.startsWith("db-")).length && JSON.stringify(named("landing*", all)) === JSON.stringify(all.filter((x) => x.startsWith("landing"))), named("db-*", all));
check("a name that is no suite stops a try, and is said", /nosuch/.test(throws(() => asked(wish("copy nosuch"), all))) && !!throws(() => named("co.y", all)) && !!throws(() => named(" ", all)) && !!throws(() => named("*;ls", all)));
check("so does a commit that names none, or twice", !!throws(() => asked("A fix\n", all)) && !!throws(() => asked(`${wish("copy")}Suites: layout\n`, all)));
const secs = { a: 700, b: 20, c: 200, d: 200, e: 200, f: 200 };
check("a second job only when it saves a minute, and never a third", jobsFor(["a", "b"], secs) === 1 && jobsFor(["c", "d"], secs) === 1 && jobsFor(["c", "d", "e", "f"], secs) === 2 && jobsFor(all, times) === MOST_JOBS && MOST_JOBS === 2);
/** One of the Try workflow's lines, worked out for a commit's message. */
const worth = (key, message, job) => {
  const [, before, x, after] = tryYml.match(new RegExp(`\\n\\s+${key}: "([^"]*?)\\$\\{\\{ (.*?) \\}\\}([^"]*)"\\n`));
  const v = worked(x, { message, job });
  return before || after ? `${before}${v}${after}` : v;
};
const planned = (suites, going) => spawnSync(process.execPath, ["scripts/try.mjs", "plan", suites, going], { encoding: "utf8" }).stdout;
const two = `Try chosen suites on GitHub\n\n${planned("*", "Suites: copy\nJobs: 1\nPlaces: 1=1\n\n")}\nCo-Authored-By: someone\n`;
check("the Try workflow starts as many jobs as its commit says, one when it does not say", [["Jobs: 2\n", 2], ["Jobs: 1\n", 1], ["", 1]].every(([l, k]) => JSON.stringify(worth("job", wish("copy", l), 0)) === JSON.stringify(Array.from({ length: k }, (_, i) => i + 1))) && worth("job", two, 0).length === 2 && /try\.mjs mine "\$\{\{ matrix\.job \}\}\/\$\{\{ strategy\.job-total \}\}" "\$MESSAGE"/.test(tryYml), two);
check("each job of a try waits in the place its commit gives it: those with the fewest before them", /^Places: 1=2 2=3$/m.test(two) && JSON.stringify([1, 2].map((j) => worth("group", two, j))) === '["try-place-2","try-place-3"]' && JSON.stringify(placesFor([700, 700], "Places: 1=2\nPlaces: 1=4\n")) === "[1,3]", two);
check("a second job only when a second place is empty, and the last place is never a long try's", JSON.stringify([[[700, 700], "Places: 1=1 2=2\n"], [[700, 700], "Places: 1=1 2=2\nPlaces: 1=3 2=1\n"]].map((x) => placesFor(...x))) === "[[3],[2]]");
check("a try under two minutes never waits behind a longer one", JSON.stringify([[[60], ""], [[60], "Places: 1=4\n"], [[60], "Places: 1=1 2=2\nPlaces: 1=3\n"], [[SHORT], ""]].map((x) => placesFor(...x))) === "[[4],[3],[4],[1]]" && /^Places: 1=4$/m.test(planned("copy", "Places: 1=1 2=2\n")), planned("copy", ""));
const places = new Set(Array.from({ length: 9 }, (_, i) => worth("group", wish("copy", `Places: 1=${i + 1}\n`), 1)));
check("there are no more places than that, and none is thrown out of the queue", places.size === PLACES && /\n {6}queue: max\n/.test(tryYml), [...places]);
const mine = [1, 2].map((i) => spawnSync(process.execPath, ["scripts/try.mjs", "mine", `${i}/2`, wish("db-* copy layout pages short-cards", "Jobs: 2\n")], { encoding: "utf8" }).stdout.trim().split(" "));
check("its jobs together run each suite asked for once", JSON.stringify(mine.flat().sort()) === JSON.stringify(named("db-* copy layout pages short-cards", all).sort()), mine);
const on = (y) => y.slice(y.indexOf("\non:\n"), y.indexOf("\npermissions:"));
check("Try runs on agent-try-* only, and CI everywhere else", /push:\n\s+branches: \["agent-try-\*\*"\]\n$/.test(on(tryYml)) && /branches: \["\*\*", "!agent-try-\*\*"\]/.test(on(yml)), { try: on(tryYml), ci: on(yml) });
check("a newer try takes the older one's place, and no try's failure is let through", /\n {2}group: try-\$\{\{ github\.ref \}\}\n\s+cancel-in-progress: true/.test(tryYml) && !/continue-on-error|\|\| true/.test(tryYml) && /fail-fast: false/.test(tryYml));
check("a try's words reach the shell as a variable only", ![...tryYml.matchAll(/run: ([^\n]*(?:\n {10}[^\n]*)*)/g)].some((m) => /github\.event/.test(m[1])));

// What a finished try says, on made-up logs written the way GitHub writes them.
const at = "2026-12-24T20:31:23.5149137Z ";
const logOf = (results, tails = {}) => `\uFEFF${["##[group]Run bash scripts/test-ci.sh", `SUMMARY_JSON ${JSON.stringify({ ok: true, results: [...results, ...all.filter((name) => !results.some((r) => r.name === name)).map((name) => ({ name, status: "skipped", reason: "not asked for" }))], failures: results.filter((r) => r.status === "failed").map((r) => ({ suite: r.name, lines: [`FAIL ${r.name} broke`] })) })}`, ...Object.entries(tails).flatMap(([k, v]) => [`##LOG ${k}`, ...v, `##END ${k}`]), "Post job cleanup.", "the cleanup's own words"].map((l) => at + l).join("\r\n")}\r\n`;
const run = (conclusion, suites = "copy layout") => ({ conclusion, html_url: "https://example.com/run", head_commit: { message: wish(suites) } });
const okRow = (name) => ({ name, status: "ok", seconds: 3, last: "5 passed, 0 failed" });
const bad = { name: "layout", status: "failed", seconds: 9, last: "4 passed, 1 failed", seed: "MADE_UP_SEED=42" };
const job1 = { id: 1, name: "try (1)", conclusion: "success", steps: [] };
const job2 = { id: 2, name: "try (2)", conclusion: "failure", steps: [{ name: "Suites", conclusion: "failure" }] };
const allOk = tried(run("success"), [job1, { ...job2, conclusion: "success" }], { 1: logOf([okRow("copy")]), 2: logOf([okRow("layout")]) });
check("every suite asked for passed: exit 0", allOk.code === 0 && allOk.lines.filter((l) => l.startsWith("ok ")).length === 2 && allOk.lines.at(-1).startsWith("PASSED: 2 of 2"), allOk);
const long = [...Array.from({ length: 60 }, (_, i) => `line ${i + 1}`), "the end of its log"];
const oneBad = tried(run("failure"), [job1, job2], { 1: logOf([okRow("copy")]), 2: logOf([bad], { layout: long }) });
check("one failed: exit 1, with what failed, its seed and the end of its log", oneBad.code === 1 && oneBad.lines.some((l) => /^FAILED  layout .*\(MADE_UP_SEED=42\)$/.test(l)) && oneBad.lines.includes("FAIL layout broke") && oneBad.lines.includes("the end of its log") && oneBad.lines.includes("line 22") && !oneBad.lines.includes("line 21") && oneBad.lines.at(-1).startsWith("FAILED: 1 of 2"), oneBad);
check("and all of its log is kept", JSON.stringify(oneBad.files) === JSON.stringify({ "layout.log": long.join("\n") }), oneBad.files);
check("one that no job ran is never a pass", tried(run("success"), [job1], { 1: logOf([okRow("copy")]) }).code === 2);
check("nor one that two jobs ran", tried(run("success", "copy"), [job1, { ...job1, id: 2 }], { 1: logOf([okRow("copy")]), 2: logOf([okRow("copy")]) }).code === 2);
check("nor a run that was cancelled, or without jobs", tried(run("cancelled", "copy"), [{ ...job1, conclusion: "cancelled" }], { 1: logOf([okRow("copy")]) }).code === 2 && tried(run("failure", "copy"), [], {}).code === 2);
const noBuild = tried(run("failure", "copy"), [{ id: 1, name: "try (1)", conclusion: "failure", steps: [{ name: "Set up job", conclusion: "success" }, { name: "Build, and the browser meanwhile", conclusion: "failure" }] }], { 1: `${at}Failed to compile.\n${at}Post job cleanup.\n${at}later\n` });
check("a build that failed says so, with the end of what it said", noBuild.code === 2 && noBuild.lines.some((l) => /failure at "Build, and the browser meanwhile"/.test(l)) && noBuild.lines.includes("Failed to compile.") && !noBuild.lines.includes("later"), noBuild);

{
  // A full run of CI read the same way: each job, and only what failed. The same suite may fail in both passes.
  const ci = (conclusion) => ({ ...run(conclusion), path: ".github/workflows/ci.yml", head_commit: { message: "A change" } });
  const job = (id, name, conclusion, step) => ({ id, name, conclusion, started_at: "2026-12-24T20:00:00Z", completed_at: "2026-12-24T20:12:30Z", steps: step ? [{ name: step, conclusion }] : [] });
  const names = ["proven before?", ...fullRun(2)];
  const whole = (f) => names.map((x, i) => job(i + 1, x, f[x] ? "failure" : i ? "success" : "skipped", f[x]));
  const said = { 3: logOf([okRow("copy")]), 4: logOf([okRow("layout")]), 5: logOf([okRow("copy")]) };
  const good = tried(ci("success"), whole({}), said);
  check("a full run that passed: exit 0, a line for each job", good.code === 0 && good.lines.filter((l) => /^(ok|skip) /.test(l)).length === 5 && good.lines.some((l) => /suites \(1 of 2\) +1 suites +12\.5 min/.test(l)) && good.lines.at(-1).startsWith("PASSED: 3 of 3"), good);
  const red = tried(ci("failure"), whole({ "suites (1 of 2)": "Suites", "test (production defaults)": "Flag-sensitive suites, production's flags", test: "Every other job passed" }), { ...said, 3: logOf([bad], { layout: ["in one pass"] }), 5: logOf([bad], { layout: ["in the other"] }) });
  check("one that failed: exit 1, each failed suite of either pass with its log, and nothing said twice", red.code === 1 && JSON.stringify(red.files) === '{"layout.log":"in one pass","layout.production.log":"in the other"}' && red.lines.filter((l) => l.startsWith("===== ")).length === 4 && red.lines.at(-1).startsWith("FAILED: 1 of 3"), red);
  const lost = tried(ci("failure"), whole({ test: "Every suite ran once and passed" }), { ...said, 4: `${logOf([okRow("layout")]).split(`${at}Post job`)[0]}${at}wf3: run by no job\n` });
  check("one that only the last look at it failed: exit 2, with what that said", lost.code === 2 && lost.lines.includes("wf3: run by no job"), lost);
  const late = tried(ci("failure"), whole({ "suites (1 of 2)": "Suites", test: "Packages, build and browser" }), { ...said, 3: logOf([bad], { layout: ["in one pass"] }), 4: `${at}Failed to compile.\n` });
  check('and when "test" broke down itself beside a failed suite, both are said', late.code === 2 && late.lines.includes("Failed to compile.") && late.lines.includes("in one pass"), late);
}

{
  // A failed suite's log on its way into the job's own log and back out of it.
  const box = mkdtempSync(path.join(tmpdir(), "try-logs-"));
  mkdirSync(path.join(box, "logs"));
  writeFileSync(path.join(box, "summary.json"), JSON.stringify({ failures: [{ suite: "layout" }, { suite: "pages-cold" }] }));
  writeFileSync(path.join(box, "logs/layout.out"), `${long.join("\n")}\n`);
  writeFileSync(path.join(box, "logs/layout.server.log"), "::error::a server's words\n");
  writeFileSync(path.join(box, "logs/pages.server.log"), "ready\nCOLD PASS signals\n");
  const put = spawnSync(process.execPath, ["scripts/try.mjs", "logs", box], { encoding: "utf8" }).stdout;
  const back = readJob(put.split("\n").map((l) => at + l).join("\n")).kept;
  check("the whole log of each failed suite is in the job's own log, its server's with it", back.layout?.slice(-61).join("\n") === long.join("\n") && back.layout.includes("::error::a server's words") && back["pages-cold"]?.join() === "COLD PASS signals", back);
  check("and no line of it is taken for an order to GitHub", put.split("\n").filter((l) => l.startsWith("::")).join() === ["::group::The whole log of layout", "::stop-commands::a-suites-log", "::error::a server's words", "::a-suites-log::", "::endgroup::", "::group::The whole log of pages-cold", "::stop-commands::a-suites-log", "::a-suites-log::", "::endgroup::"].join(), put.slice(0, 300));
  check("every job that runs suites puts them there", /if \[ "\$rc" -ne 0 \] && \[ -n "\$\{GITHUB_ACTIONS:-\}" \]; then node scripts\/try\.mjs logs "\$OUT"; fi\n/.test(readFileSync("scripts/test-ci.sh", "utf8")));
  rmSync(box, { recursive: true, force: true });
}

// The script itself, in a made-up repository with a made-up GitHub (a gh that answers from files).
{
  const box = mkdtempSync(path.join(tmpdir(), "try-suites-"));
  const here = path.join(box, "work");
  const env = { ...process.env, PATH: `${box}:${process.env.PATH}`, TMPDIR: box, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", BOX: box };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "PROD_DEFAULTS", "TRY_MINUTES"]) delete env[k];
  const sh = (cmd, more = {}) => spawnSync("bash", ["-c", cmd], { cwd: here, encoding: "utf8", env: { ...env, ...more } });
  mkdirSync(path.join(here, "scripts"), { recursive: true });
  mkdirSync(path.join(here, ".github/workflows"), { recursive: true });
  for (const f of ["scripts/try-suites.sh", "scripts/try.mjs", "scripts/ci-shards.mjs", "scripts/suite-seconds.json", "scripts/test-all.sh", ".github/workflows/try.yml"]) copyFileSync(f, path.join(here, f));
  sh(`git init -q --bare ../origin.git && git init -q -b agent-thing . && git remote add origin ../origin.git && printf 'data/*.key\\n' > .gitignore && git add -A && git commit -q -m 'A change' -m 'Co-Authored-By: someone <a@example.com>'`);
  const gh = (status) => {
    writeFileSync(path.join(box, "log"), logOf([status === "ok" ? okRow("copy") : { ...bad, name: "copy" }], status === "ok" ? {} : { copy: ["the end of copy's log"] }));
    writeFileSync(path.join(box, "gh"), `#!/usr/bin/env bash\necho "$*" >> "$BOX/asked"\n[ "$1" = api ] || exit 1\ncase "$2" in\n*head_sha=*) echo 77 ;;\n*/workflows/try.yml/runs*) printf 'Places: 1=1 2=2\\n' ;;\n*/jobs/5/logs) cat "$BOX/log" ;;\n*/runs/77/jobs*) case "$*" in *--jq*) echo "try (1): done" ;; *) echo '{"jobs":[{"id":5,"name":"try (1)","conclusion":"${status === "ok" ? "success" : "failure"}","steps":[]}]}' ;; esac ;;\n*/runs/77) git -C "$BOX/origin.git" log -1 --format=%B agent-try-thing | node -e 'console.log(JSON.stringify({status:"completed",conclusion:"${status === "ok" ? "success" : "failure"}",html_url:"https://example.com/77",head_commit:{message:require("fs").readFileSync(0,"utf8")}}))' ;;\n*) exit 1 ;;\nesac\n`);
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
  check("the commit keeps the lines its parent's message ends with", /Suites: copy\nJobs: 1\nPlaces: 1=4\n\nCo-Authored-By: someone <a@example\.com>/.test(sh("git -C ../origin.git log -1 --format=%B agent-try-thing").stdout));
  gh("failed");
  sh("echo more >> .gitignore");
  const bad1 = sh('bash scripts/try-suites.sh "copy"', { PROD_DEFAULTS: "1" });
  check("a failed suite: exit 1, the end of its log, and the file with all of it", bad1.status === 1 && /FAILED\s+copy/.test(bad1.stdout) && /the end of copy's log/.test(bad1.stdout) && bad1.stdout.includes(`${box}/try-77/copy.log`) && readFileSync(path.join(box, "try-77/copy.log"), "utf8") === "the end of copy's log", [bad1.status, bad1.stdout.slice(-600), bad1.stderr.slice(-600)]);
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
