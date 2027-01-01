/**
 * Copies nobody can use any more go at the first look after a start, then once a day (lib/jobs.ts), for every member:
 *  - the copy of a deal kept for its Undo (lib/pipeline.ts markUndo), which works for ten minutes;
 *  - what the bell, an email or a workflow still says about someone known from a source deleted since (lib/notify/knownForget.ts);
 *  - what is left of an account deleted before its purge reached everything (lib/table.ts purgeRest).
 * In small steps, the thread given back between them. Only counts in the log, with how many deals now stay when a member's Google
 * goes (keptDeals).
 */
import { draftOf, peek } from "./cow";
import { forgetKnown } from "./notify/knownForget";
import { MARK_UNDO_MS, merlinActed, onlyRead, undoAtOf } from "./pipeline";
import { breathe, giveWay } from "./stateCopy";
import { loadState, tableInternals as T, type State } from "./table";

const DAY_MS = 86_400_000;
/** Members cleaned in one change. */
const STEP = 20;
/** When the last sweep began (none yet after a start), the same for every copy of this module in the process. */
const g = globalThis as { __merlinOldCopies?: number };

/** Clean each of these members: first on a draft that is dropped, so nothing is written for the ones with nothing to delete. */
async function clean(ids: string[], one: (s: State, id: string) => number): Promise<{ gone: number; members: number }> {
  const s = await loadState();
  const due: string[] = [];
  for (const id of ids) {
    await giveWay();
    if (one(draftOf(s).root, id)) due.push(id);
  }
  let gone = 0;
  for (let i = 0; i < due.length; i += STEP) {
    gone += await T.mutate((d) => due.slice(i, i + STEP).reduce((n, id) => n + one(d, id), 0));
    await breathe();
  }
  return { gone, members: due.length };
}

/**
 * Deals whose first email Gmail saw and that hold more than what was read (lib/pipeline.ts onlyRead) without a note, a proposal
 * or the like (merlinActed): one the member made, or one they priced, moved or closed. They stay when the member's Google goes.
 */
function keptDeals(s: State): { deals: number; members: number; on: number } {
  const out = { deals: 0, members: 0, on: 0 };
  for (const [id, log] of Object.entries(s.pipeline ?? {})) {
    const n = log.entries.filter((e) => (e.source === "gmail" || e.via.sent === "gmail") && !merlinActed(e) && !onlyRead(e, log.off)).length;
    if (!n) continue;
    out.deals += n;
    out.members++;
    if (s.network?.[id]?.gmail) out.on++;
  }
  return out;
}

/** How many of each went, or null when it is not time yet. */
export async function oldCopiesTick(nowMs = Date.now()): Promise<{ undo: number; lines: number; accounts: number } | null> {
  const was = g.__merlinOldCopies;
  if (was !== undefined && nowMs - was < DAY_MS) return null;
  g.__merlinOldCopies = nowMs;
  try {
    const s = await loadState();
    // Of the copies for Undo, how many have someone from a Google account that is not connected any more.
    let google = 0;
    const seen = new Set<string>();
    const undo = await clean(Object.keys(s.pipeline ?? {}), (d, id) => {
      const entries = d.pipeline?.[id]?.entries;
      let n = 0;
      peek(entries ?? []).forEach((e, i) => {
        // Its own time (undoAtOf): `at` is long past on purpose in a copy of only what the tap changed, and that Undo still works.
        if (!e.markUndo || nowMs - Date.parse(undoAtOf(e.markUndo)) <= MARK_UNDO_MS) return;
        if (!seen.has(e.id) && !s.network?.[id]?.google && /"google":true/.test(`${e.markUndo.prev} ${e.markUndo.intro}`)) google++;
        seen.add(e.id);
        delete entries![i].markUndo;
        n++;
      });
      return n;
    });
    const lines = await clean(Object.keys({ ...s.inbox, ...s.alertWatch?.members, ...s.workflows }).filter((id) => !s.network?.[id]?.google), forgetKnown);
    const accounts = await clean(Object.keys(s.closures ?? {}).filter((id) => s.closures![id].purgedAt), (d, id) => (T.purgeRest(d, id) ? 1 : 0));
    const kept = keptDeals(s);
    const say = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
    console.log(
      `Old copies deleted: ${say(undo.gone, "copy", "copies")} of a deal past its ten minutes of Undo, at ${say(undo.members, "member")} (${google} with someone from a Google account disconnected since); ` +
        `${say(lines.gone, "line")} about someone known from a source deleted since, at ${say(lines.members, "member")}; what was left of ${say(accounts.gone, "deleted account")}. ` +
        `What a member typed or did keeps ${say(kept.deals, "deal")} at ${say(kept.members, "member")} (${kept.on} with Gmail connected now) when their Google goes.`,
    );
    return { undo: undo.gone, lines: lines.gone, accounts: accounts.gone };
  } catch (e) {
    // Tried again at the next look.
    g.__merlinOldCopies = was;
    throw e;
  }
}
