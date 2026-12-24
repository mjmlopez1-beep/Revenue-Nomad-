#!/usr/bin/env node
/**
 * CI runs scripts/test-all.sh's suites in several jobs at once (.github/workflows/ci.yml). Nobody keeps the jobs' lists by
 * hand: the suites are the ones test-all.sh itself names (LIST_SUITES=1), dealt out by the seconds each took on CI
 * (scripts/suite-seconds.json), the longest first, each to the job with the least so far. A suite with no time yet is dealt
 * out as NEW_SECONDS.
 *
 *   node scripts/ci-shards.mjs names <i>/<n>       the suites of job i of n, on one line
 *   node scripts/ci-shards.mjs plan <n>            each job's seconds and number of suites
 *   node scripts/ci-shards.mjs verify <n> <dir>    the job "test": <dir> holds every job's summary.json in a folder of its
 *                                                  own. Exits 1 unless exactly n jobs reported, every suite was run by
 *                                                  exactly one of them, and every one passed.
 *   node scripts/ci-shards.mjs times <summary.json> [more]   writes scripts/suite-seconds.json from these runs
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
/** The only suite no job runs: the type check is a step of its own in the workflow, in the first job. */
export const OWN_STEP = ["types"];

/** Every suite scripts/test-all.sh runs, in its order. */
export function allSuites() {
  const env = { ...process.env, LIST_SUITES: "1" };
  for (const k of ["ONLY_SUITES", "SKIP_SUITES", "LOG_DIR", "SUMMARY_JSON"]) delete env[k];
  return execFileSync("bash", [path.join(HERE, "test-all.sh")], { encoding: "utf8", env }).split("\n").filter(Boolean);
}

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
  for (const s of ran.keys()) if (!suites.includes(s)) bad.push(`${s}: not a suite of scripts/test-all.sh`);
  return bad;
}

/** The seconds each suite took on CI. */
export const times = () => JSON.parse(readFileSync(TIMES, "utf8"));
function main([what, a, b, ...more]) {
  if (what === "names") {
    const [i, n] = String(a).split("/").map(Number);
    const mine = deal(allSuites(), times(), n)[i - 1];
    if (!mine?.suites.length) throw new Error(`no job ${a}`);
    return console.log(mine.suites.join(" "));
  }
  if (what === "plan") {
    const all = allSuites();
    const t = times();
    deal(all, t, Number(a)).forEach((j, i) => console.log(`job ${i + 1}: ${(j.seconds / 60).toFixed(1)} min, ${j.suites.length} suites`));
    const fresh = all.filter((s) => !(s in t));
    return console.log(`${all.length} suites${fresh.length ? `; no time yet: ${fresh.join(", ")}` : ""}`);
  }
  if (what === "verify") {
    const files = existsSync(b) ? readdirSync(b, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(b, d.name, "summary.json")).filter((f) => existsSync(f)) : [];
    const read = (f) => {
      try {
        return JSON.parse(readFileSync(f, "utf8"));
      } catch {
        return null;
      }
    };
    const all = allSuites();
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
  throw new Error("usage: ci-shards.mjs names <i>/<n> | plan <n> | verify <n> <dir> | times <summary.json>");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
