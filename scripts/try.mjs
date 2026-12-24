#!/usr/bin/env node
/**
 * Chosen suites on GitHub's machines instead of this one: the parts of scripts/try-suites.sh and .github/workflows/try.yml
 * that read and count. How to use it: README, "Checks on GitHub".
 *
 *   node scripts/try.mjs plan "<suites>"            how many jobs share them (1 to 4), then their names, on one line
 *   node scripts/try.mjs mine <i>/<n> "<message>"   job i of n's part of the suites a commit's message names ("Suites: a b")
 *   node scripts/try.mjs tails <folder>             the end of each failed suite's log (folder: test-ci.sh's CI_OUT), so it is
 *                                                   in the job's own log, which is all scripts/try-suites.sh can read
 *   node scripts/try.mjs report <folder>            what a finished run says (run.json, jobs.json and each job's <id>.log):
 *                                                   pass or fail for each suite asked for, and the failed logs' ends. Exits 0
 *                                                   only when each ran once and passed, 1 when one failed, 2 when one never ran.
 *
 * scripts/test-ci-shards.mjs checks all of it.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allSuites, deal, times } from "./ci-shards.mjs";

export const MOST_JOBS = 4;
/** A job more is worth it only when the answer comes this many seconds sooner: each one's set-up holds a machine for minutes. */
const WORTH = 60;
const TAIL = 40;

/** The suites these words name, in the order asked. "db-*" is every suite whose name fits. Throws on a name that is none. */
export function named(words, all) {
  const out = [];
  const wrong = [];
  for (const w of words.split(/[\s,]+/).filter(Boolean)) {
    const fits = /^[\w*-]+$/.test(w) ? all.filter((s) => new RegExp(`^${w.replace(/\*/g, ".*")}$`).test(s)) : [];
    if (!fits.length) wrong.push(w);
    for (const s of fits) if (!out.includes(s)) out.push(s);
  }
  if (wrong.length) throw new Error(`no suite is called ${wrong.join(", ")} (LIST_SUITES=1 bash scripts/test-all.sh lists them)`);
  if (!out.length) throw new Error("name at least one suite");
  return out;
}

/** The suites a commit's message asks for: its one line "Suites: a b c". */
export function asked(message, all) {
  const lines = message.split("\n").filter((l) => /^\s*Suites:/.test(l));
  if (lines.length !== 1) throw new Error(`the commit's message needs one line "Suites: a b c"; it has ${lines.length}`);
  return named(lines[0].replace(/^\s*Suites:/, ""), all);
}

/** How many jobs these suites get: the number whose slowest job ends first, each job more counted as WORTH seconds. */
export function jobsFor(suites, secs) {
  const cost = (n) => Math.max(...deal(suites, secs, n).map((j) => j.seconds)) + (n - 1) * WORTH;
  return Array.from({ length: Math.min(MOST_JOBS, suites.length) }, (_, i) => i + 1).reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/** The end of a failed suite's log. A failure of its server's (test-all.sh's "<name>-cold") is in the server's log. */
function tailOf(dir, suite) {
  const cold = suite.endsWith("-cold");
  const file = path.join(dir, "logs", cold ? `${suite.slice(0, -5)}.server.log` : `${suite}.out`);
  if (!existsSync(file)) return ["(it left no log)"];
  const lines = readFileSync(file, "utf8").trimEnd().split("\n");
  return (cold ? lines.filter((l) => l.startsWith("COLD PASS ")) : lines).slice(-TAIL).map((l) => l.slice(0, 600));
}

const START = "##LOG ";
const END = "##END ";
/** What one job's log holds, without the time GitHub puts before each line: its suites' results and the failed logs' ends. */
export function readJob(log) {
  const lines = log.replace(/^\uFEFF/, "").split("\n").map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").replace(/\r$/, ""));
  const line = lines.find((l) => l.startsWith("SUMMARY_JSON {"));
  let results = null;
  let failures = [];
  let listed = [];
  try {
    const j = JSON.parse(line.slice("SUMMARY_JSON ".length));
    results = j.results.filter((r) => r.status !== "skipped");
    failures = j.failures;
    listed = j.results.map((r) => r.name);
  } catch {}
  const tails = {};
  let at = null;
  for (const l of lines) {
    if (l.startsWith(END)) at = null;
    else if (at) tails[at].push(l);
    else if (l.startsWith(START)) tails[(at = l.slice(START.length).trim())] = [];
  }
  return { results, failures, listed, tails, lines };
}

/** What a finished run says: its lines, and how scripts/try-suites.sh exits (0, 1 or 2). */
export function report(run, jobs, logs) {
  // Its own list of suites, as its jobs print it: the checkout this runs in may have moved on.
  const listed = jobs.map((j) => readJob(logs[j.id] ?? "").listed).find((l) => l.length);
  const suites = asked(run.head_commit.message, listed ?? allSuites());
  const out = [];
  const ends = [];
  const ran = new Map();
  let failed = 0;
  let broken = 0;
  for (const job of jobs) {
    const { results, failures, tails, lines } = readJob(logs[job.id] ?? "");
    for (const r of results ?? []) {
      ran.set(r.name, (ran.get(r.name) ?? 0) + 1);
      const ok = r.status === "ok";
      out.push(`${ok ? "ok    " : "FAILED"}  ${r.name.padEnd(22)} ${String(Math.round(r.seconds)).padStart(4)} s  ${r.reason || r.last || ""}`.trimEnd());
      if (ok) continue;
      failed++;
      const said = failures.find((f) => f.suite === r.name)?.lines ?? [];
      ends.push("", `===== ${r.name}: what failed`, ...said, `===== ${r.name}: the last ${TAIL} lines of its log`, ...(tails[r.name] ?? ["(not in the job's log: see the run's uploaded logs)"]));
    }
    if (job.conclusion === "success" || (results?.some((r) => r.status === "failed") && job.conclusion === "failure")) continue;
    // Nothing of this job's own suites explains it: the step that stopped it, and the end of what it said.
    broken++;
    const step = job.steps?.find((s) => !["success", "skipped"].includes(s.conclusion ?? ""));
    ends.push("", `===== ${job.name}: ${job.conclusion ?? job.status}${step ? ` at "${step.name}"` : ""}`, ...lines.slice(0, lines.findIndex((l) => l.startsWith("Post job cleanup.")) >>> 0).filter(Boolean).slice(-TAIL));
  }
  const never = suites.filter((s) => !ran.has(s));
  const twice = [...ran].filter(([, n]) => n > 1).map(([s]) => s);
  for (const s of never) out.push(`NOT RUN ${s}`);
  for (const s of twice) out.push(`RUN TWICE ${s}`);
  if (run.conclusion === "cancelled") ends.push("", "The run was cancelled: a newer push to this branch takes its place.");
  const passed = suites.filter((s) => ran.has(s)).length - failed;
  const code = never.length || twice.length || broken || !jobs.length ? 2 : failed ? 1 : 0;
  const good = code === 0 && run.conclusion === "success";
  return { lines: [...out, ...ends, "", `${good ? "PASSED" : "FAILED"}: ${Math.max(0, passed)} of ${suites.length} suites passed. ${run.html_url}`], code: good ? 0 : code || 2 };
}

function main([what, a, b]) {
  const json = (f) => JSON.parse(readFileSync(path.join(a, f), "utf8"));
  if (what === "plan") {
    const suites = named(a ?? "", allSuites());
    return console.log(`${jobsFor(suites, times())} ${suites.join(" ")}`);
  }
  if (what === "mine") {
    const [i, n] = String(a).split("/").map(Number);
    const mine = deal(asked(b ?? "", allSuites()), times(), n)[i - 1];
    if (!mine?.suites.length) throw new Error(`job ${a} has no suite`);
    return console.log(mine.suites.join(" "));
  }
  if (what === "tails") {
    if (!existsSync(path.join(a, "summary.json"))) return console.log("No suite was run.");
    for (const f of json("summary.json").failures) console.log([`${START}${f.suite}`, ...tailOf(a, f.suite), `${END}${f.suite}`].join("\n"));
    return;
  }
  if (what === "report") {
    const run = json("run.json");
    const jobs = json("jobs.json").jobs;
    const logs = Object.fromEntries(jobs.filter((j) => existsSync(path.join(a, `${j.id}.log`))).map((j) => [j.id, readFileSync(path.join(a, `${j.id}.log`), "utf8")]));
    const r = report(run, jobs, logs);
    console.log(r.lines.join("\n"));
    process.exitCode = r.code;
    return;
  }
  throw new Error('usage: try.mjs plan "<suites>" | mine <i>/<n> "<message>" | tails <folder> | report <folder>');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`try: ${e.message}`);
    process.exitCode = 2;
  }
