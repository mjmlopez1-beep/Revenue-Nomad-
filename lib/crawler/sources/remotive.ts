import type { ScanRawJob } from "../../scan/collect";
import { fetchJson } from "../fetch";

interface RemotiveJob {
  title: string;
  company_name: string;
  candidate_required_location: string;
  url: string;
  publication_date: string;
  description: string;
  salary: string;
  job_type: string;
}

interface RemotiveResponse {
  jobs: RemotiveJob[];
}

/**
 * Two questions a run: every active job, which is every function at once (finance, tech, people and operations too), and the
 * ones that say "fractional", in case the long answer fails. Remotive blocks more than two requests a minute.
 */
const ASKS = ["https://remotive.com/api/remote-jobs", "https://remotive.com/api/remote-jobs?search=fractional"];

export const name = "remotive";

export async function fetchJobs(): Promise<ScanRawJob[]> {
  const answers = await Promise.allSettled(ASKS.map((u) => fetchJson<RemotiveResponse>(u)));
  const said = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
  if (!said.length) throw (answers[0] as PromiseRejectedResult).reason;
  const byUrl = new Map<string, ScanRawJob>();
  for (const data of said) {
    for (const j of Array.isArray(data?.jobs) ? data.jobs : []) {
      if (!j?.title || !j.url || byUrl.has(j.url)) continue;
      byUrl.set(j.url, {
        title: j.title,
        company: j.company_name,
        location: j.candidate_required_location || "Remote",
        url: j.url,
        source: name,
        postedAt: j.publication_date,
        description: j.description,
        salary: j.salary || undefined,
        // "contract", "part_time", "full_time": what the scan reads for a leader's seat (lib/scan/collect.ts leadershipWork).
        ...(typeof j.job_type === "string" && j.job_type ? { employment: j.job_type.replace(/_/g, " ") } : {}),
      });
    }
  }
  return [...byUrl.values()];
}
