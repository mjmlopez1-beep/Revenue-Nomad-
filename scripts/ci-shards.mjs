#!/usr/bin/env node
/**
 * CI runs scripts/test-all.sh's suites in several jobs at once (.github/workflows/ci.yml). Nobody keeps the jobs' lists by
 * hand: the suites are the ones test-all.sh itself names (LIST_SUITES=1), dealt out by the seconds each took on CI
 * (scripts/suite-seconds.json), the longest first, each to the job with the least so far. A suite with no time yet is dealt
 * out as NEW_SECONDS.
 *
 *   node scripts/ci-shards.mjs names <i>/<n>       the suites of job i of n, on one line
 *   node scripts/ci-shards.mjs lane <k>/<n> "<suites>"   lane k of n's part of one job's suites (scripts/test-ci.sh LANES), or
 *                                                  lane n+1's: those that have the machine to themselves (ALONE)
 *   node scripts/ci-shards.mjs plan <n>            each job's minutes, which are its longest lane's, and number of suites
 *   node scripts/ci-shards.mjs verify <n> <dir>    the job "test", at its end: <dir> holds every job's summary.json in a folder
 *                                                  of its own. Exits 1 unless exactly n jobs reported, every suite was run
 *                                                  by exactly one of them, and every one passed.
 *   node scripts/ci-shards.mjs times <summary.json> [more]   writes scripts/suite-seconds.json from these runs
 *
 * names, plan and verify take "flag-sensitive" as their last word: the same for the suites that run once more with production's
 * flags (scripts/test-ci.sh FLAG_SUITES) and the job "test (production defaults)".
 *
 * scripts/test-ci-shards.mjs checks all of it.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TIMES = path.join(HERE, "suite-seconds.json");
export const NEW_SECONDS = 30;
/** Why a job lists a suite it did not run: another job does. */
export const ELSEWHERE = "runs in another of CI's jobs";
/** The only suite no job runs: the type check is a job of its own in the workflow, and the job "test" needs it. */
export const OWN_STEP = ["types"];

/** What one of the runners lists, having run nothing. */
function listed(script, ask) {
  const env = { ...process.env, [ask]: "1" };
  for (const k of ["ONLY_SUITES", "SKIP_SUITES", "LOG_DIR", "SUMMARY_JSON", "SHARD"]) delete env[k];
  return execFileSync("bash", [path.join(HERE, script)], { encoding: "utf8", env }).split("\n").filter(Boolean);
}
/** Every suite scripts/test-all.sh runs, in its order. */
export const allSuites = () => listed("test-all.sh", "LIST_SUITES");
/** Those whose checks change with the flags production leaves off. */
export const flagSuites = () => listed("test-ci.sh", "LIST_FLAG_SUITES");
export const FLAGS = "flag-sensitive";

export function deal(suites, times, n) {
  if (!Number.isInteger(n) || n < 1) throw new Error("how many jobs?");
  const twice = suites.filter((s, i) => suites.indexOf(s) !== i);
  if (twice.length) throw new Error(`two suites have one name: ${twice.join(", ")}`);
  const cost = (s) => times[s] ?? NEW_SECONDS;
  const jobs = Array.from({ length: n }, () => ({ seconds: 0, suites: [] }));
  for (const s of [...suites].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))) {
    const least = jobs.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    least.suites.push(s);
    least.seconds += cost(s);
  }
  return jobs;
}

/** What is wrong with these jobs' summaries (scripts/test-summary.mjs), as lines; none when every suite ran once and passed. */
export function faults(suites, n, summaries) {
  const bad = [];
  if (!suites.length) bad.push("no suites are listed");
  if (summaries.length !== n) bad.push(`${summaries.length} of ${n} jobs reported`);
  const ran = new Map();
  summaries.forEach((j, i) => {
    if (!j || !Array.isArray(j.results)) return void bad.push(`report ${i + 1} cannot be read`);
    if (j.ok !== true) bad.push(`report ${i + 1} is not ok`);
    for (const r of j.results) {
      if (r.status === "skipped" && r.reason === ELSEWHERE) continue;
      ran.set(r.name, [...(ran.get(r.name) ?? []), r]);
    }
  });
  for (const s of suites) {
    const r = ran.get(s) ?? [];
    if (r.length !== 1) bad.push(`${s}: ${r.length ? `run by ${r.length} jobs` : "run by no job"}`);
    for (const x of r) if (x.status !== "ok" && !(x.status === "skipped" && OWN_STEP.includes(s))) bad.push(`${s}: ${x.status}`);
  }
  for (const s of ran.keys()) if (!suites.includes(s)) bad.push(`${s}: not one of these suites`);
  return bad;
}

/**
 * How many suites run side by side on one of GitHub's machines (LANES in ci.yml and try.yml). One at a time they kept 0.7 of its
 * 4 processors busy: most of a suite is waiting for a page, a clock or an answer. Three at a time keep them 38 to 71% busy, and
 * each suite takes 1.17 times as long (measured 2026-12-24 and 25).
 */
export const LANES = 3;
/**
 * The suites that hold Merlin to a time under 2 seconds, to its own time without something, or to a time at production's size
 * (admin2: an admin's table and report on 30,000 companies: 7 s with a machine to itself, 24 s once on GitHub's beside others). Beside another suite they would
 * measure that one too, so they run one by one when the job's lanes are done.
 */
export const ALONE = ["about", "admin2", "admin3", "apart", "burst", "db-mirror", "db-reads", "fast-switch", "first-reply", "first-win", "fresh", "granola", "icp-paste", "jobs-wide", "latestwins", "leaders", "mcp-fast", "money", "money-store", "more-roles", "msg2", "nameoff", "names-aside", "new-companies", "nightfreeze", "nightfreeze-scan", "pipe2", "pipeline", "proposals2", "save", "search-stress", "stalepasses", "steps", "test-server", "truth2", "warmfix"];
/** One job's suites in n lanes, and after those one more lane: the suites that run alone. One lane runs them all one by one anyway. */
export const lanesOf = (suites, times, n) => (n === 1 ? [...deal(suites, times, 1), { seconds: 0, suites: [] }] : [...deal(suites.filter((s) => !ALONE.includes(s)), times, n), ...deal(suites.filter((s) => ALONE.includes(s)), times, 1)]);
/** The suites, shared by n jobs. A suite that runs alone takes the time of every lane. */
export const jobsOf = (suites, times, n, lanes = LANES) => deal(suites, { ...times, ...Object.fromEntries(ALONE.map((s) => [s, (times[s] ?? NEW_SECONDS) * lanes])) }, n).map((j) => j.suites);
/** Those jobs, each with how long it takes: its longest lane, and then the suites that run alone. */
export const planOf = (suites, times, n, lanes = LANES) => jobsOf(suites, times, n, lanes).map((mine) => {
  const all = lanesOf(mine, times, lanes).map((l) => l.seconds);
  return { suites: mine, seconds: Math.max(...all.slice(0, -1)) + all.at(-1) };
});

/** Of the folders a run's results came in ("suite-results-<job>-<attempt>"), each job's newest attempt. Any other folder is one of its own. */
export function newest(names) {
  const by = new Map();
  for (const name of names) {
    const [, job, attempt] = /^(suite-results-\d+)-(\d+)$/.exec(name) ?? [null, name, 0];
    if (!by.has(job) || Number(attempt) > by.get(job).attempt) by.set(job, { name, attempt: Number(attempt) });
  }
  return [...by.values()].map((x) => x.name);
}

/** The seconds each suite took on CI. */
export const times = () => JSON.parse(readFileSync(TIMES, "utf8"));
function main([what, a, b, ...more]) {
  const suites = [b, ...more].includes(FLAGS) ? flagSuites : allSuites;
  if (what === "names") {
    const [i, n] = String(a).split("/").map(Number);
    if (!(n >= 1) || !(i >= 1 && i <= n)) throw new Error(`no job ${a}`);
    return console.log(jobsOf(suites(), times(), n)[i - 1].join(" "));
  }
  if (what === "lane") {
    const [i, n] = String(a).split("/").map(Number);
    const mine = lanesOf(String(b).split(/[\s,]+/).filter(Boolean), times(), n)[i - 1];
    if (!mine) throw new Error(`no lane ${a}`);
    return console.log(mine.suites.join(" "));
  }
  if (what === "plan") {
    const all = suites();
    const t = times();
    planOf(all, t, Number(a)).forEach((j, i) => console.log(`job ${i + 1}: ${(j.seconds / 60).toFixed(1)} min, ${j.suites.length} suites`));
    const fresh = all.filter((s) => !(s in t));
    return console.log(`${all.length} suites${fresh.length ? `; no time yet: ${fresh.join(", ")}` : ""}`);
  }
  if (what === "verify") {
    const files = existsSync(b) ? newest(readdirSync(b, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)).map((d) => path.join(b, d, "summary.json")).filter((f) => existsSync(f)) : [];
    const read = (f) => {
      try {
        return JSON.parse(readFileSync(f, "utf8"));
      } catch {
        return null;
      }
    };
    const all = suites();
    const got = files.map(read);
    const bad = faults(all, Number(a), got);
    const sum = (k) => got.reduce((x, j) => x + (j?.checks?.[k] ?? 0), 0);
    console.log(`${all.length} suites, ${files.length} jobs, ${sum("passed")} checks passed, ${sum("failed")} failed, ${sum("skipped")} skipped`);
    for (const j of got) for (const f of j?.failures ?? []) console.log(`FAILED ${f.suite}\n  ${f.lines.join("\n  ")}`);
    for (const x of bad) console.log(`FAIL ${x}`);
    if (!bad.length) console.log("Every suite ran once and passed.");
    process.exitCode = bad.length ? 1 : 0;
    return;
  }
  if (what === "times") {
    const t = existsSync(TIMES) ? times() : {};
    for (const f of [a, b, ...more].filter(Boolean)) for (const r of JSON.parse(readFileSync(f, "utf8")).results) if (r.status === "ok") t[r.name] = Math.max(1, Math.round(r.seconds));
    const all = new Set(allSuites());
    return writeFileSync(TIMES, `${JSON.stringify(Object.fromEntries(Object.entries(t).filter(([k]) => all.has(k)).sort(([x], [y]) => (x < y ? -1 : 1))), null, 0).replace(/,"/g, ',\n"')}\n`);
  }
  throw new Error('usage: ci-shards.mjs names <i>/<n> [flag-sensitive] | lane <k>/<n> "<suites>" | plan <n> [flag-sensitive] | verify <n> <dir> [flag-sensitive] | times <summary.json>');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
