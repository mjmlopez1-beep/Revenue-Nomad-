/**
 * The copy of a deal kept for its Undo (lib/pipeline.ts markUndo) works for ten minutes. After that it goes: at the first look
 * after a start, then once a day (lib/jobs.ts), for every member. In small steps, the thread given back between them. Only
 * counts in the log.
 */
import { peek } from "./cow";
import { MARK_UNDO_MS, type PipelineEntry } from "./pipeline";
import { breathe, giveWay } from "./stateCopy";
import { loadState, tableInternals as T } from "./table";

const DAY_MS = 86_400_000;
/** Deals cleaned in one change. */
const STEP = 500;
/** When the last sweep began (none yet after a start), the same for every copy of this module in the process. */
const g = globalThis as { __merlinUndoSwept?: number };
const past = (e: Pick<PipelineEntry, "markUndo">, nowMs: number) => !!e.markUndo && !(nowMs - Date.parse(e.markUndo.at) <= MARK_UNDO_MS);

/** Take every copy past its ten minutes off. Nothing is written when there is none. Answers how many went. */
export async function undoTick(nowMs = Date.now()): Promise<number> {
  const was = g.__merlinUndoSwept;
  if (was !== undefined && nowMs - was < DAY_MS) return 0;
  g.__merlinUndoSwept = nowMs;
  try {
    const s = await loadState();
    const due: [id: string, n: number][] = [];
    let left = 0;
    for (const [id, log] of Object.entries(s.pipeline ?? {})) {
      await giveWay();
      const mine = log.entries.filter((e) => past(e, nowMs));
      if (!mine.length) continue;
      due.push([id, mine.length]);
      // Someone from a Google account the member disconnected since.
      if (!s.network?.[id]?.google) left += mine.filter((e) => /"google":true/.test(`${e.markUndo!.prev} ${e.markUndo!.intro}`)).length;
    }
    const members = due.length;
    let gone = 0;
    while (due.length) {
      const ids: string[] = [];
      for (let n = 0; due.length && n < STEP; n += due.shift()![1]) ids.push(due[0][0]);
      gone += await T.mutate((d) => {
        let n = 0;
        for (const id of ids) {
          const log = d.pipeline?.[id];
          peek(log?.entries ?? []).forEach((e, i) => {
            if (!past(e, nowMs)) return;
            delete log!.entries[i].markUndo;
            n++;
          });
        }
        return n;
      });
      await breathe();
    }
    const n0 = (n: number) => n.toLocaleString("en-US");
    console.log(`Undo: ${n0(gone)} cop${gone === 1 ? "y" : "ies"} of a deal past ten minutes deleted, at ${n0(members)} member${members === 1 ? "" : "s"}. ${n0(left)} had someone from a Google account disconnected since.`);
    return gone;
  } catch (e) {
    // Tried again at the next look.
    g.__merlinUndoSwept = was;
    throw e;
  }
}
