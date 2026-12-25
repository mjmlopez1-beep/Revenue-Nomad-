#!/usr/bin/env node
/**
 * A release is a commit that already passed every check on its own branch. This finds the run that proved it, so CI
 * (.github/workflows/ci.yml, the job "proven") does not spend its jobs on the same files again, and says which run it was.
 *
 *   node scripts/ci-proven.mjs find         writes run=<id> to GITHUB_OUTPUT when a run proves this commit; run= when none does, or
 *                                           GitHub does not answer: then everything runs. A run of the same commit still going is
 *                                           waited for (PROVE_WAIT, in minutes, default 40).
 *   node scripts/ci-proven.mjs check <id>   asks GitHub again, says in the job's summary which run it is, and exits 1 when that run
 *                                           is no proof after all
 *
 * A run is proof only when all of this holds:
 *   - it is a run of this same workflow, in this repository, started by a push of this very commit
 *   - it ended in success, and so did each of its jobs: the types, every job of the suites, and both results
 *   - it ran them itself: a run that was let off by an earlier one has them skipped, and is no proof
 * A pull request is checked out merged into its base. Its files count as the commit's only when they are the same, file for file.
 *
 * GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, CI_JOBS and PROVE_SHA (the commit pushed, or the pull request's own) come from the
 * workflow. scripts/test-ci-shards.mjs checks all of it.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const WORKFLOW = ".github/workflows/ci.yml";
/** Every job a full run of this commit's workflow has: the last of those that share the suites is "test". */
export const fullRun = (jobs) => ["types", ...Array.from({ length: Number(jobs) - 1 }, (_, i) => `suites (${i + 1} of ${jobs})`), "test", "test (production defaults)"];

/** A run that could be proof of this commit: this workflow's, on a push of it to this repository. */
const same = (run, { sha, repo }) => run.path?.split("@")[0] === WORKFLOW && run.head_sha === sha && run.event === "push" && run.head_repository?.full_name === repo;

/** Why this run is no proof of the commit; "" when it is. */
export function whyNot(run, jobs, at) {
  if (!same(run, at)) return "it is not this workflow on a push of this commit";
  if (run.status !== "completed" || run.conclusion !== "success") return `it ended in ${run.conclusion ?? run.status}`;
  const left = at.must.filter((n) => jobs.filter((j) => j.name === n && j.conclusion === "success").length !== 1);
  if (!at.must.length || left.length) return `it did not run "${left[0] ?? "anything"}" itself`;
  return "";
}

/** The run that proves the commit, or null. Waits for one that is still going, never for one that could be waiting for this one. */
export async function find(at, ask, { wait, sleep, say, now = Date.now }) {
  const until = now() + wait;
  for (;;) {
    const runs = (await ask(`actions/runs?head_sha=${at.sha}&event=push&per_page=100`)).workflow_runs.filter((r) => same(r, at) && r.id !== at.me);
    for (const r of runs.filter((r) => r.status === "completed")) {
      const why = whyNot(r, await jobsOf(r.id, ask), at);
      if (!why) return r;
      say(`Run ${r.id} is no proof: ${why}.`);
    }
    // A push waits only for runs that began before it, so two can never wait for each other. A pull request's may wait for any push.
    const going = runs.filter((r) => r.status !== "completed" && (at.event !== "push" || r.id < at.me));
    if (!going.length || now() >= until) return null;
    say(`Run ${going[0].id} is checking this same commit: waiting for it.`);
    await sleep(20_000);
  }
}
const jobsOf = async (id, ask) => (await ask(`actions/runs/${id}/jobs?per_page=100`)).jobs;

/** GitHub's answers about a repository, asked four times before giving up. */
export const asker = (repo, e = process.env) => async (p) => {
  for (let i = 1; ; i++) {
    const r = await fetch(`${e.GITHUB_API_URL ?? "https://api.github.com"}/repos/${repo}/${p}`, { headers: { accept: "application/vnd.github+json", ...(e.GITHUB_TOKEN ? { authorization: `Bearer ${e.GITHUB_TOKEN}` } : {}) } }).catch((x) => ({ ok: false, status: x.message }));
    if (r.ok) return r.json();
    if (i === 4) throw new Error(`GitHub answered ${r.status} to ${p}`);
    await new Promise((f) => setTimeout(f, Number(e.PROVE_PAUSE ?? 3000)));
  }
};

/** What a run's proof reads like, for people. */
export const words = (run, sha) => `Nothing was run again: these same files passed every check in [run ${run.id}](${run.html_url}), when commit ${sha.slice(0, 8)} was pushed to ${run.head_branch} (${run.run_started_at ?? run.created_at}).`;

async function main([what, id]) {
  const e = process.env;
  const at = { sha: e.PROVE_SHA, repo: e.GITHUB_REPOSITORY, me: Number(e.GITHUB_RUN_ID), event: e.GITHUB_EVENT_NAME, must: fullRun(e.CI_JOBS) };
  const ask = asker(at.repo);
  // The files checked out are the commit's own: always so on a push, and on a pull request when its base has nothing it lacks.
  const tree = (c) => execFileSync("git", ["rev-parse", `${c}^{tree}`], { encoding: "utf8" }).trim();
  const files = () => {
    try {
      return tree("HEAD") === tree(at.sha);
    } catch {
      return false;
    }
  };
  if (what === "find") {
    let run = null;
    try {
      if (files()) run = await find(at, ask, { wait: Number(e.PROVE_WAIT ?? 40) * 60_000, sleep: (ms) => new Promise((f) => setTimeout(f, Number(e.PROVE_PAUSE ?? ms))), say: console.log });
      else console.log("The files here are not the commit's own: everything runs.");
    } catch (x) {
      console.log(`No answer about earlier runs, so everything runs: ${x.message}`);
    }
    console.log(run ? words(run, at.sha) : "No earlier run proves this commit: everything runs.");
    if (e.GITHUB_OUTPUT) appendFileSync(e.GITHUB_OUTPUT, `run=${run?.id ?? ""}\n`);
    return;
  }
  if (what === "check" && /^\d+$/.test(id ?? "")) {
    const run = await ask(`actions/runs/${id}`);
    const why = files() ? whyNot(run, await jobsOf(id, ask), at) : "the files here are not the commit's own";
    const line = why ? `Run ${id} does not prove this commit: ${why}.` : words(run, at.sha);
    console.log(line);
    if (e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, `${line}\n`);
    process.exitCode = why ? 1 : 0;
    return;
  }
  throw new Error("usage: ci-proven.mjs find | check <run id>");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch((x) => {
    console.error(`ci-proven: ${x.message}`);
    process.exitCode = 1;
  });
