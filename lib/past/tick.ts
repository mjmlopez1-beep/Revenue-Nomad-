/**
 * The history's day (lib/jobs.ts): companies' own dated news and raises already on file go in, every file is folded, what is past its
 * time goes, and on Monday the lists are frozen (lib/past/lists.ts). With RN_HISTORY off, or before Privacy 1.18 is in force, only what must go still does, and nothing
 * at all where no history was ever kept.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseOwn } from "../ownKeys";
import { loadSeed, loadState, tableInternals as T } from "../table";
import { dropOldWeeks, freezeWeek } from "./lists";
import { eventLooks } from "./looks";
import { foldPast, hasPast, noteLooks, pastDir, whole, type FoldReport } from "./store";
import { PAST_DAY, historyOn } from "./types";

let busy = false;
/** The last folding, kept in the folder so a restart does not start another. One that can't be read counts as none: the day is folded again. */
const mark = () => path.join(pastDir(), "day.json");
export const lastFold = (): Promise<(FoldReport & { at: string }) | null> => fs.readFile(mark(), "utf8").then((t) => parseOwn(t) as FoldReport & { at: string }).then((r) => (Number.isFinite(Date.parse(r.at)) ? r : null)).catch(() => null);

export async function pastTick(nowMs = Date.now()): Promise<FoldReport | null> {
  if (busy || (!historyOn(process.env, nowMs) && !(await hasPast()))) return null;
  busy = true;
  try {
    const was = await lastFold();
    let r: FoldReport | null = null;
    if (!was || nowMs - Date.parse(was.at) >= PAST_DAY) {
      const [seed, s] = await Promise.all([loadSeed(), loadState()]);
      const g = await T.graphSliced(seed, s);
      // Nothing on file at all is a state that did not load, never a reason to let anything go.
      if (g.companies.size) {
        const at = new Date(nowMs).toISOString();
        if (historyOn(process.env, nowMs)) await noteLooks(eventLooks(s, at).filter((x) => g.companies.has(x.id)));
        const joined = new Map((s.companyMerges ?? []).map((m) => [m.from, m.to]));
        const to = (id: string): string | null => {
          for (let i = 0; i < 10 && id && !g.companies.has(id); i++) id = joined.get(id) ?? "";
          return id || null;
        };
        r = await foldPast(to, nowMs);
        await dropOldWeeks(nowMs);
        await whole(mark(), Buffer.from(JSON.stringify({ ...r, at })));
        console.log(`history: ${r.companies} companies, ${Object.entries(r.facts).map(([k, n]) => `${n} ${k}`).join(", ") || "no facts"}, ${(r.bytes / 1048576).toFixed(1)} MB, ${r.let} past their time and ${r.gone} companies let go`);
      }
    }
    if (historyOn(process.env, nowMs)) await freezeWeek(nowMs);
    return r;
  } finally {
    busy = false;
  }
}
