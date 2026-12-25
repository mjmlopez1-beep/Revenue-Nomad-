#!/usr/bin/env node
/**
 * Chosen suites on GitHub's machines instead of this one: the parts of scripts/try-suites.sh and .github/workflows/try.yml
 * that read and count. How to use it: README, "Checks on GitHub".
 *
 *   node scripts/try.mjs plan "<suites>" "<going>"  the lines of the commit's message that ask for them: "Suites: a b", how many
 *                                                   jobs share them ("Jobs: 2"), and each job's place in the queue ("Places: 1=4
 *                                                   2=5"). going: the messages of the tries not finished yet
 *   node scripts/try.mjs mine <i>/<n> "<message>"   job i of n's part of the suites a commit's message names
 *   node scripts/try.mjs logs <folder>              the whole log of each failed suite (folder: test-ci.sh's CI_OUT), so it is in the
 *                                                   job's own log: all that a machine with a closed network can read
 *   node scripts/try.mjs report <folder> <keep>     what a finished run says, a try or a full run of CI (folder: run.json, jobs.json
 *                                                   and each job's <id>.log): each failed suite with its seed and its log's end, the
 *                                                   whole log kept in <keep>. Exits 0 only when every suite ran once and passed,
 *                                                   1 when one failed, 2 when one never ran.
 *
 * scripts/test-ci-shards.mjs checks all of it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allSuites, jobsOf, planOf, times } from "./ci-shards.mjs";

/** The most jobs one try gets, and how many tries' jobs run at once, whoever asked: with two full runs of CI they are the 20
 *  machines this account has, so a release never waits behind a try. try.yml holds the same two numbers. */
export const MOST_JOBS = 1;
export const PLACES = 6;
/** A try whose suites take less than this many seconds never waits behind a longer one: the last place is for such tries only. */
export const SHORT = 120;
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
  const cost = (n) => Math.max(...planOf(suites, secs, n).map((j) => j.seconds)) + (n - 1) * WORTH;
  return Array.from({ length: Math.min(MOST_JOBS, suites.length) }, (_, i) => i + 1).reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

/**
 * A place of the queue for each job of a try (`seconds`: how long each takes): those with the fewest jobs of the tries still going
 * (`active`: their messages). A second job gets one only when a second place is empty: it would start long after the first.
 */
export function placesFor(seconds, active) {
  const taken = active.split("\n").filter((l) => l.startsWith("Places: ")).flatMap((l) => [...l.matchAll(/\d+=(\d+)/g)].map((m) => Number(m[1])));
  const waiting = (p) => taken.filter((x) => x === p).length;
  const short = Math.max(...seconds) < SHORT;
  const open = Array.from({ length: PLACES }, (_, i) => i + 1).filter((p) => short || p < PLACES);
  const best = open.sort((a, b) => waiting(a) - waiting(b) || (short ? b - a : a - b)).slice(0, seconds.length);
  return best.filter((p, i) => !i || !waiting(p));
}

/** A failed suite's whole log, its server's under it. A failure of the server's own (test-all.sh's "<name>-cold") is in that one. */
function logOf(dir, suite) {
  const read = (f) => {
    const file = path.join(dir, "logs", f);
    const lines = existsSync(file) ? readFileSync(file, "utf8").trimEnd().split("\n") : [];
    // So that a log gone wild does not fill the job's.
    return [...(lines.length > MOST_LINES ? [`(the last ${MOST_LINES} of its ${lines.length} lines)`] : []), ...lines.slice(-MOST_LINES)].map((l) => l.slice(0, 2000));
  };
  const cold = suite.endsWith("-cold");
  const server = read(`${cold ? suite.slice(0, -5) : suite}.server.log`);
  if (cold) return server.filter((l) => l.startsWith("COLD PASS "));
  const own = read(`${suite}.out`);
  return [...(server.length ? ["--- its server's log", ...server, "--- its own log"] : []), ...(own.length ? own : ["(it left no log)"])];
}

const MOST_LINES = 5000;
const START = "##LOG ";
const END = "##END ";
/** What one job's log holds, without the time GitHub puts before each line: its suites' results and the failed suites' logs. */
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
  const kept = {};
  let at = null;
  for (const l of lines) {
    if (l.startsWith(END)) at = null;
    else if (at) kept[at].push(l);
    else if (l.startsWith(START)) kept[(at = l.slice(START.length).trim())] = [];
  }
  return { results, failures, listed, kept, lines };
}

/**
 * What a finished run says: its lines, the failed suites' whole logs by file name, and how scripts/try-suites.sh exits (0, 1 or 2).
 * A try lists each suite asked for; a full run of CI each job, and only the suites that failed.
 */
export function report(run, jobs, logs) {
  const full = (run.path ?? "").startsWith(".github/workflows/ci.yml");
  const read = jobs.map((job) => ({ job, ...readJob(logs[job.id] ?? "") }));
  // Its own list of suites, as its jobs print it: the checkout this runs in may have moved on.
  const suites = full ? [] : asked(run.head_commit.message, read.map((j) => j.listed).find((l) => l.length) ?? allSuites());
  const out = [];
  const ends = [];
  const files = {};
  const ran = new Map();
  let failed = 0;
  let stopped = [];
  for (const { job, results, failures, kept, lines } of read) {
    const minutes = (Date.parse(job.completed_at) - Date.parse(job.started_at)) / 60_000;
    if (full) out.push(`${job.conclusion === "success" ? "ok    " : job.conclusion === "skipped" ? "skip  " : "FAILED"}  ${job.name.padEnd(30)}${results ? ` ${String(results.length).padStart(3)} suites` : ""}${job.conclusion !== "skipped" && minutes >= 0 ? `  ${minutes.toFixed(1)} min` : ""}`);
    for (const r of results ?? []) {
      ran.set(r.name, (ran.get(r.name) ?? 0) + 1);
      const ok = r.status === "ok";
      const seed = r.seed ? ` (${r.seed})` : "";
      if (!full) out.push(`${ok ? "ok    " : "FAILED"}  ${r.name.padEnd(22)} ${String(Math.round(r.seconds)).padStart(4)} s  ${r.reason || r.last || ""}`.trimEnd() + seed);
      if (ok) continue;
      failed++;
      const log = kept[r.name];
      const file = `${r.name}${full && job.name.includes("production") ? ".production" : ""}.log`;
      if (log) files[file] = log.join("\n");
      ends.push("", `===== ${r.name}${full ? `, in "${job.name}"` : ""}: what failed${seed}`, ...(failures.find((f) => f.suite === r.name)?.lines ?? []));
      ends.push(`===== ${r.name}: ${log ? `the last ${TAIL} lines of its log (all of it: KEEP/${file})` : "its log is with the run's uploaded files"}`, ...(log ?? []).slice(-TAIL).map((l) => l.slice(0, 600)));
    }
    if (["success", "skipped"].includes(job.conclusion) || (results?.some((r) => r.status === "failed") && job.conclusion === "failure")) continue;
    // Nothing of this job's own suites explains it: the step that stopped it, and the end of what it said.
    const step = job.steps?.find((s) => !["success", "skipped"].includes(s.conclusion ?? ""));
    // A step that only looks at the other jobs' results fails with them, and has nothing of its own to say then.
    const echo = /^Every (other job|job|suite|flag-sensitive suite) (ran once and )?passed$/.test(step?.name ?? "");
    stopped.push({ echo, said: ["", `===== ${job.name}: ${job.conclusion ?? job.status}${step ? ` at "${step.name}"` : ""}`, ...lines.slice(0, lines.findIndex((l) => l.startsWith("Post job cleanup.")) >>> 0).filter(Boolean).slice(-TAIL)] });
  }
  if (failed || stopped.some((x) => !x.echo)) stopped = stopped.filter((x) => !x.echo);
  ends.push(...stopped.flatMap((x) => x.said));
  const never = suites.filter((s) => !ran.has(s));
  const twice = full ? [] : [...ran].filter(([, n]) => n > 1).map(([s]) => s);
  for (const s of never) out.push(`NOT RUN ${s}`);
  for (const s of twice) out.push(`RUN TWICE ${s}`);
  if (run.conclusion === "cancelled") ends.push("", "The run was cancelled: a newer push to this branch takes its place.");
  const all = full ? [...ran.values()].reduce((a, b) => a + b, 0) : suites.length;
  const passed = (full ? all : suites.filter((s) => ran.has(s)).length) - failed;
  const code = never.length || twice.length || stopped.length || !jobs.length ? 2 : failed ? 1 : run.conclusion === "success" ? 0 : 2;
  return { lines: [...out, ...ends, "", `${code ? "FAILED" : "PASSED"}: ${Math.max(0, passed)} of ${all} suites passed. ${run.html_url}`], files, code };
}

function main([what, a, b]) {
  const json = (f) => JSON.parse(readFileSync(path.join(a, f), "utf8"));
  if (what === "plan") {
    const suites = named(a ?? "", allSuites());
    const places = placesFor(planOf(suites, times(), jobsFor(suites, times())).map((j) => j.seconds), b ?? "");
    return console.log(`Suites: ${suites.join(" ")}\nJobs: ${places.length}\nPlaces: ${places.map((p, i) => `${i + 1}=${p}`).join(" ")}`);
  }
  if (what === "mine") {
    const [i, n] = String(a).split("/").map(Number);
    const mine = jobsOf(asked(b ?? "", allSuites()), times(), n)[i - 1];
    if (!mine?.length) throw new Error(`job ${a} has no suite`);
    return console.log(mine.join(" "));
  }
  if (what === "logs") {
    // Folded in the page GitHub shows, and nothing in a log is taken for an order to GitHub (::stop-commands::).
    if (existsSync(path.join(a, "summary.json")))
      for (const { suite } of json("summary.json").failures) console.log([`::group::The whole log of ${suite}`, "::stop-commands::a-suites-log", `${START}${suite}`, ...logOf(a, suite), `${END}${suite}`, "::a-suites-log::", "::endgroup::"].join("\n"));
    return;
  }
  if (what === "report") {
    const run = json("run.json");
    const jobs = json("jobs.json").jobs;
    const r = report(run, jobs, Object.fromEntries(jobs.filter((j) => existsSync(path.join(a, `${j.id}.log`))).map((j) => [j.id, readFileSync(path.join(a, `${j.id}.log`), "utf8")])));
    if (Object.keys(r.files).length) mkdirSync(b, { recursive: true });
    for (const [f, text] of Object.entries(r.files)) writeFileSync(path.join(b, f), text);
    console.log(r.lines.join("\n").replaceAll("KEEP/", `${b}/`));
    process.exitCode = r.code;
    return;
  }
  throw new Error('usage: try.mjs plan "<suites>" "<going>" | mine <i>/<n> "<message>" | logs <folder> | report <folder> <keep>');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`try: ${e.message}`);
    process.exitCode = 2;
  }
