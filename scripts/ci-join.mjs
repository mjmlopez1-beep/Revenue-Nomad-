#!/usr/bin/env node
/**
 * The job "test" of .github/workflows/ci.yml runs its share of the suites, then waits here for the other jobs of its run: the
 * types and those that have the rest of the suites. Then it puts their reports together (scripts/ci-shards.mjs verify).
 *
 *   node scripts/ci-join.mjs   exits 0 when every one of them ended in success; 1 at once when one ended in anything else
 *                              (failed, cancelled, skipped, timed out) or is not in the run at all, and after JOIN_WAIT minutes
 *                              (default 60) with one still going
 *
 * A run asked for again in part ("Re-run failed jobs") has its jobs more than once: the newest of each counts. GITHUB_TOKEN,
 * GITHUB_REPOSITORY, GITHUB_RUN_ID and CI_JOBS come from the workflow. scripts/test-ci-shards.mjs checks all of it.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { asker, fullRun } from "./ci-proven.mjs";

/** The jobs waited for: all but the two results. "test (production defaults)" is a result of its own. */
export const others = (jobs) => fullRun(jobs).filter((n) => !n.startsWith("test"));

/** Which of these jobs are still going, and what is wrong with the rest, a line each. */
export function stand(names, jobs) {
  const going = [];
  const bad = [];
  for (const n of names) {
    const [last] = jobs.filter((j) => j.name === n).sort((a, b) => b.run_attempt - a.run_attempt || b.id - a.id);
    if (!last) bad.push(`"${n}" is not in this run`);
    else if (last.status !== "completed") going.push(n);
    else if (last.conclusion !== "success") bad.push(`"${n}" ended in ${last.conclusion}`);
  }
  return { going, bad };
}

/** Waits until none is going, or one went wrong. GitHub not answering for a while is no reason to fail: it is asked again. */
export async function join(names, ask, { wait, sleep, say, now = Date.now }) {
  const until = now() + wait;
  let said = "";
  let why = "";
  while (now() < until) {
    let s = null;
    try {
      s = stand(names, (await ask()).jobs);
    } catch (x) {
      why = ` GitHub's last answer: ${x.message}`;
    }
    if (s?.bad.length) return s.bad;
    if (s && !s.going.length) return [];
    const line = s ? `Waiting for ${s.going.join(", ")}.` : "GitHub does not answer: asking again.";
    if (line !== said) say((said = line));
    // GitHub answers a repository's runs a thousand times an hour, all of them together.
    await sleep(20_000);
  }
  return [`${said} That took too long.${why}`];
}

async function main() {
  const e = process.env;
  const names = others(e.CI_JOBS);
  const ask = asker(e.GITHUB_REPOSITORY);
  const pause = (ms) => new Promise((f) => setTimeout(f, Number(e.PROVE_PAUSE ?? ms)));
  const bad = await join(names, () => ask(`actions/runs/${e.GITHUB_RUN_ID}/jobs?filter=all&per_page=100`), { wait: Number(e.JOIN_WAIT ?? 60) * 60_000, sleep: pause, say: console.log });
  for (const b of bad) console.log(`FAIL ${b}`);
  if (!bad.length) console.log(`Every other job passed: ${names.join(", ")}.`);
  process.exitCode = bad.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
