import { loadState, tableInternals as T } from "../table";
import type { RnLinkRec } from "./model";

/** An answer from Revenue Nomad the member added nothing from is kept this long after the lookup (Privacy Policy 1.8 says so). */
export const UNLINKED_DAYS = 30;
const UNLINKED_MS = UNLINKED_DAYS * 86_400_000;

const due = (r: RnLinkRec | undefined, nowMs: number): boolean => !!r?.at && !r.imported && !(nowMs - Date.parse(r.at) < UNLINKED_MS);

/** Take those answers out, "no profile" too. Not now, the day of the last Check again and what was read (scrambled, so a case study they removed never comes back) stay. Answers how many went. */
export function dropUnlinked(links: Record<string, RnLinkRec> | undefined, nowMs: number): number {
  let n = 0;
  for (const [id, r] of Object.entries(links ?? {})) {
    if (!due(r, nowMs)) continue;
    n++;
    if (r.dismissed || r.manualAt || r.read) links![id] = { at: "", found: false, ...(r.dismissed ? { dismissed: r.dismissed } : {}), ...(r.manualAt ? { manualAt: r.manualAt } : {}), ...(r.read ? { read: r.read } : {}) };
    else delete links![id];
  }
  return n;
}

/** The scheduler's look (lib/jobs.ts): nothing written when none are due. Runs with the link off too. */
export async function expireUnlinked(nowMs = Date.now()): Promise<number> {
  const s = await loadState();
  if (!Object.values(s.rnlink ?? {}).some((r) => due(r, nowMs))) return 0;
  return T.mutate((d) => dropUnlinked(d.rnlink, nowMs));
}
