/** Company news (lib/news/run.ts) and the table's state: which companies to read next, and keeping what was read. */
import { siteKey } from "../tableFields";
import { normalizeHq } from "../geo";
import { companyTiers, loadSeed, loadState, tableInternals as T } from "../table";
import { viaWeb } from "../worker/remote";
import { nearFirst, putFirst } from "../picks/near";
import { NEWS_DRY_DAYS, NEWS_DRY_MAX, mergeNews, newsDue, type NewsJob, type NewsOutcome, type NewsRun } from "./types";

export interface NewsTarget {
  id: string;
  name: string;
  domain: string;
  /** Its news page, when an earlier read found it. */
  page?: string;
  seen?: string[];
  /** The country it is in: a new office there is no new country. */
  home: string | null;
}

/** Companies due a read: the tiers members look at first, then the never read, then the longest ago. */
export async function newsTargets(most: number, nowMs = Date.now(), only?: ReadonlySet<string>, dry = false): Promise<NewsTarget[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const tiers = companyTiers(seed, s, g, nowMs);
  // A dry run reads each company once, and no more than its number in all.
  const done = dry ? new Set(s.newsJob?.dry?.done ?? []) : null;
  if (done) most = Math.min(most, NEWS_DRY_MAX - done.size);
  const rows: { t: NewsTarget; rank: number; at: string }[] = [];
  for (const c of g.companies.values()) {
    if ((only && !only.has(c.id)) || done?.has(c.id)) continue;
    const domain = siteKey(T.live(c, s, "website"));
    if (!domain || domain.includes("/")) continue;
    const r = s.news?.[c.id];
    if (!only && !newsDue(r, nowMs)) continue;
    rows.push({ t: { id: c.id, name: c.name, domain, ...(r?.page ? { page: r.page } : {}), ...(r?.seen ? { seen: r.seen } : {}), home: normalizeHq(T.live(c, s, "hq")).country }, rank: tiers.get(c.id) ?? 5, at: r?.at ?? "" });
  }
  rows.sort((a, b) => a.rank - b.rank || a.at.localeCompare(b.at) || (a.t.id < b.t.id ? -1 : 1));
  return putFirst(rows, (r) => r.t.id, (await nearFirst(nowMs)).at.news).slice(0, Math.max(0, most)).map((r) => r.t);
}

/** Keep a batch of reads and the run's counts. A company that left the records since is passed over. */
export const saveNews = viaWeb("saveNews", saveNewsHere);
function saveNewsHere(batch: NewsOutcome[], run: NewsRun, at: string, dry = false): Promise<number> {
  return T.mutate(
    (s, seed) => {
      const job: NewsJob = (s.newsJob = { ...s.newsJob, last: run });
      if (dry) {
        const d = job.dry ?? { startedAt: at, done: [], rows: [] };
        job.dry = { ...d, done: [...new Set([...d.done, ...batch.map((o) => o.companyId)])], rows: [...d.rows, ...batch.flatMap((o) => o.rows)] };
        return batch.length;
      }
      if (!batch.length) return 0;
      const g = T.readGraph(seed, s);
      const all = (s.news ??= {});
      let n = 0;
      for (const o of batch) {
        if (!g.companies.has(o.companyId)) continue;
        all[o.companyId] = mergeNews(all[o.companyId], o, at);
        n++;
      }
      return n;
    },
    { graph: true },
  );
}

/** The dry run's lines are gone this long after it began, whatever the switch says by then. The companies it read stay counted, so it never starts over by itself. */
export const dryOver = (job: NewsJob | undefined, nowMs: number): boolean => !!job?.dry?.rows.length && nowMs - Date.parse(job.dry.startedAt) >= NEWS_DRY_DAYS * 86_400_000;
export const dropDry = viaWeb("dropNewsDry", dropDryHere);
function dropDryHere(nowMs: number): Promise<boolean> {
  return T.mutate((s) => {
    if (!s.newsJob || !dryOver(s.newsJob, nowMs)) return false;
    s.newsJob = { ...s.newsJob, dry: { ...s.newsJob.dry!, rows: [] } };
    return true;
  });
}

/** What an admin reads: the last run's counts and the dry run's list. */
export async function newsReport(nowMs = Date.now()): Promise<{ last: NewsRun | null; dry: { startedAt: string; companies: number; of: number; rows: NonNullable<NewsJob["dry"]>["rows"] } | null }> {
  const job = (await loadState()).newsJob;
  return { last: job?.last ?? null, dry: job?.dry ? { startedAt: job.dry.startedAt, companies: job.dry.done.length, of: NEWS_DRY_MAX, rows: dryOver(job, nowMs) ? [] : job.dry.rows } : null };
}
