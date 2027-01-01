/**
 * The portfolio reader's run (Automatic jobs, "investors"): each due firm's portfolio page read from its own website
 * (lib/investors/read.ts) and kept (lib/table.ts saveInvestorRead): firms any member follows each day, the rest every
 * READ_OTHER_DAYS. Plain fetch only, one firm at a time with a pause between, at most RUN_BATCH firms a run.
 *
 * Kept small and apart from the other jobs on purpose: its whole job is runInvestors, and its due check
 * (maybeInvestors) follows the same shape as the others (lib/jobs.ts), so it moves to a worker process with them.
 * Off unless RN_INVESTORS=1 (lib/investors/types.ts investorsEnabled). Counts only in its notes: never a firm or a company.
 */
import { importInvestorFirmsFromEnv, investorTargets, loadState, noteInvestorRun, saveInvestorRead } from "../table";
import { isDue, settingOf } from "../schedule";
import { SCRAP_KINDS, scrapCounts } from "../companyNet";
import { noNames, readPortfolio, type NamesRead, type ReadOpts } from "./read";
import { RUN_BATCH, firmDue, investorsEnabled, investorsProgress } from "./types";
import { investorGraphEnabled } from "./graph";
import { noteJobRun } from "../worker/runs";

/** Pause between firms. */
export const DELAY_MS = 500;

export interface InvestorsRun {
  firms: number;
  read: number;
  found: number;
  failed: number;
  /** The investor graph (RN_INVESTOR_GRAPH=1) only: firms its reads found (co-investor lines), and firms waiting with no website. */
  discovered?: number;
  noSite?: number;
}

/** One firm's names added to the run's. */
function addNames(all: NamesRead, n: NamesRead): void {
  for (const k of SCRAP_KINDS) all.left[k] += n.left[k];
  for (const k of ["taken", "cut", "byPage", "byLogo", "bySite", "none"] as const) all[k] += n[k];
}
/** The run's one line: how the names on the pages it read came out. Counts only, never a name. */
export const readerLine = (r: Pick<InvestorsRun, "firms" | "read">, n: NamesRead): string =>
  `portfolio reader: firms ${r.firms}, pages read ${r.read}, names taken ${n.taken}, texts left out ${SCRAP_KINDS.reduce((m, k) => m + n.left[k], 0)} (${scrapCounts(n.left)}), ` +
  `page words taken off ${n.cut}, cards named by their page ${n.byPage}, by logo ${n.byLogo}, by website ${n.bySite}, by nothing ${n.none}`;

/** Read every due firm now. `read` replaces the reader (tests). Never throws. */
export async function runInvestors(o: { nowMs?: number; read?: ReadOpts; delayMs?: number; limit?: number } = {}): Promise<InvestorsRun> {
  const nowMs = o.nowMs ?? Date.now();
  const graph = investorGraphEnabled();
  const res: InvestorsRun = { firms: 0, read: 0, found: 0, failed: 0, ...(graph ? { discovered: 0, noSite: 0 } : {}) };
  if (investorsProgress.running) return res;
  investorsProgress.running = true;
  const began = Date.now();
  const startedAt = new Date(nowMs).toISOString();
  try {
    await noteInvestorRun(startedAt);
    const targets = await investorTargets();
    if (graph) res.noSite = targets.filter((f) => !f.website).length;
    const due = targets
      .filter((f) => !!f.website && firmDue(f, f.followed, nowMs, !!f.history))
      // Followed firms first: they are the ones a member waits on.
      .sort((a, b) => Number(b.followed) - Number(a.followed) || Number(!!b.history) - Number(!!a.history))
      .slice(0, o.limit ?? RUN_BATCH);
    res.firms = due.length;
    const names = noNames();
    let settled = false;
    for (const [i, f] of due.entries()) {
      if (i && (o.delayMs ?? DELAY_MS) > 0) await new Promise((r) => setTimeout(r, o.delayMs ?? DELAY_MS));
      const r = await readPortfolio(f.website!, { ...o.read, known: f.portfolioUrl, ...(graph ? { graph: true } : {}) });
      const kept = await saveInvestorRead(f.id, r, new Date(o.nowMs ?? Date.now()).toISOString());
      if (graph) res.discovered! += kept.discovered ?? 0;
      if (r.ok) (res.read++, (res.found += kept.added));
      else res.failed++;
      if (r.ok && r.names) (addNames(names, r.names), (settled = true));
    }
    if (settled) console.log(readerLine(res, names));
    await noteInvestorRun(startedAt, res);
    // One line a run, a run with nothing due too: from outside there was no way to tell that it ran. Counts alone, never a name.
    console.log(`investors: ${res.firms} firms due, ${res.read} read, ${res.failed} failed, ${res.found} companies added, ${Math.round((Date.now() - began) / 1000)} s`);
    await noteJobRun("investors", startedAt, { done: res.read + res.failed, failed: res.failed, read: res.read, got: res.found });
  } catch (e) {
    await noteJobRun("investors", startedAt, { done: res.read + res.failed, failed: res.failed, read: res.read, got: res.found, stopped: "error" });
    console.error("investors run failed", e instanceof Error ? e.message : "error");
  } finally {
    investorsProgress.running = false;
  }
  return res;
}

/** The job's due check (lib/jobs.ts runDueJobs): off, running or not due returns at once. */
export async function maybeInvestors(nowMs = Date.now()): Promise<boolean> {
  if (!investorsEnabled() || investorsProgress.running) return false;
  await importInvestorFirmsFromEnv().catch(() => null);
  const s = await loadState();
  if (!Object.keys(s.investors?.firms ?? {}).length) return false;
  if (!isDue(settingOf(s.schedule, "investors"), Date.parse(s.investors?.lastRunAt ?? ""), nowMs)) return false;
  void runInvestors({ nowMs });
  return true;
}
