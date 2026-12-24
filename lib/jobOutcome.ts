/**
 * What a job's run came to, in plain words and the run's own counts (the admin's Data page): "Read 13 job boards. 3 new
 * roles." A failed run says why, then what it still managed. Pure: lib/jobs.ts hands it a run's counts, from the job's own
 * notes or from the run log (State.jobRuns).
 */
import type { JobId } from "./schedule";

export interface RunFacts {
  at: string;
  /** Items read. Null: the run log of before kept only how many it went through. */
  read: number | null;
  /** Items gone through, read or not. */
  tried: number;
  failed: number;
  /** What came of it: new roles, leaders found, people sent to. Null: not kept for this run. */
  got: number | null;
  /** How many it set out to read, when it stopped before the end. */
  of?: number | null;
  /** Why it stopped, as the job wrote it. */
  stopped?: string | null;
  /** It never got to its end: the server went away under it. */
  cut?: boolean;
}
export interface RunSaid {
  at: string;
  said: string;
  failed: boolean;
}

const n0 = (n: number) => n.toLocaleString("en-US");
const WHAT: Record<JobId, { read: string; one: string; many: string; got: (n: number) => string }> = {
  scan: { read: "Read", one: "job board", many: "job boards", got: (n) => `${n0(n)} new ${n === 1 ? "role" : "roles"}.` },
  radar: { read: "Sent to", one: "person", many: "people", got: () => "" },
  leaders: { read: "Read", one: "company", many: "companies", got: (n) => `Leaders found at ${n0(n)}.` },
  funding: { read: "Read", one: "filing", many: "filings", got: (n) => `${n0(n)} matched a company.` },
  about: { read: "Read", one: "company", many: "companies", got: (n) => `${n0(n)} About ${n === 1 ? "text" : "texts"} added.` },
  websites: { read: "Checked", one: "company", many: "companies", got: (n) => `${n0(n)} ${n === 1 ? "website" : "websites"} found.` },
  ownsites: { read: "Checked", one: "person's site", many: "people's sites", got: (n) => `${n0(n)} ${n === 1 ? "email" : "emails"} found.` },
  investors: { read: "Read", one: "investor firm", many: "investor firms", got: (n) => `${n0(n)} new ${n === 1 ? "company" : "companies"}.` },
};

/** Why a run stopped. The job's own note can hold an address or an error's text, so only what it means is said. */
function why(job: JobId, f: RunFacts): string {
  if (f.cut) return "Merlin restarted during the run.";
  if (/refused|403/i.test(f.stopped ?? "")) return "The SEC site turned Merlin away.";
  if (/no filing listing/i.test(f.stopped ?? "")) return "The SEC site did not answer.";
  return job === "scan" && !f.stopped ? "No job board answered." : "Merlin hit an error.";
}

export function outcomeOf(job: JobId, f: RunFacts): RunSaid {
  const w = WHAT[job];
  const some = (n: number) => `${n0(n)} ${n === 1 ? w.one : w.many}`;
  const say = (failed: boolean, ...parts: string[]): RunSaid => ({ at: f.at, failed, said: parts.filter(Boolean).join(" ") });
  const read = f.read ?? f.tried;
  if (f.stopped === "budget") return say(false, "Stopped at the spending limit.", read ? `Checked ${some(read)}.` : "");
  if (f.cut || f.stopped) {
    if (job === "radar") return say(true, why(job, f), f.got ? `Still sent to ${some(f.got)}.` : "");
    const did = f.read === null || w.read === "Checked" ? "checked" : "read";
    return say(true, why(job, f), read ? `Still ${did} ${f.of && f.of > read ? `${n0(read)} of ${some(f.of)}` : some(read)}.` : `Nothing was ${did}.`);
  }
  if (job === "radar") return say(false, f.got ? `Sent to ${some(f.got)}.` : "Found nothing new to send.");
  if (!read && f.failed) return job === "scan" ? say(true, why(job, f)) : say(true, `${f.failed === 1 ? `The one ${w.one}` : `All ${some(f.failed)}`} could not be read.`);
  if (!read && !f.tried) return say(false, "Had nothing to read.");
  const verb = f.read === null || !read ? "Checked" : w.read;
  const n = read || f.tried;
  const head = job === "scan" && f.failed ? `Read ${n0(n)} of ${some(n + f.failed)}.` : `${verb} ${some(n)}.`;
  return say(false, head, f.got === null ? "" : f.got ? w.got(f.got) : "Found nothing new.");
}
