/**
 * The web process's side of the worker's calls (POST /api/internal/worker, kind "op"): each name the worker may send
 * and the function it runs here. Only these: anything else is refused. Each answer waits until the change is on the
 * disk (lib/table.ts saved()), so the worker drops a call from its outbox only once nothing can lose it.
 */
import type { OpAnswer } from "./remote";
import { named } from "../slow";

type Op = (...args: never[]) => Promise<unknown>;
const OPS: Record<string, () => Promise<Op>> = {
  saveAbout: async () => (await import("../table")).saveAbout as Op,
  saveSells2: async () => (await import("../sells2/store")).saveSells2 as Op,
  saveNews: async () => (await import("../news/store")).saveNews as Op,
  dropNewsDry: async () => (await import("../news/store")).dropDry as Op,
  saveLeaders: async () => (await import("../table")).saveLeaders as Op,
  savePostings: async () => (await import("../table")).savePostings as Op,
  claimLeadersDay: async () => (await import("../table")).claimLeadersDay as Op,
  saveWebsites: async () => (await import("../websites/store")).saveWebsites as Op,
  saveOwn: async () => (await import("../ownsites/store")).saveOwn as Op,
  claimDry: async () => (await import("../ownsites/store")).claimDry as Op,
  saveFundingRun: async () => (await import("../funding/run")).saveFundingRun as Op,
  saveFundingBackfill: async () => (await import("../funding/run")).saveFundingBackfill as Op,
  saveJobRun: async () => (await import("./runs")).saveJobRun as Op,
  workerBeat: async () => (await import("./status")).noteBeat as Op,
};
/** Calls that change nothing on the disk: answered without waiting for it. */
const LIGHT = new Set(["workerBeat"]);

/** Recent calls by id: one sent twice (an answer lost on the way) is applied once and answered the same. */
const g = globalThis as { __merlinOpsSeen?: Map<string, Promise<OpAnswer>> };
const seen = (g.__merlinOpsSeen ??= new Map());
const SEEN_KEPT = 2000;

export const isOp = (name: unknown): name is string => typeof name === "string" && Object.prototype.hasOwnProperty.call(OPS, name);

export function applyOp(id: string, name: string, args: unknown[]): Promise<OpAnswer> {
  const hit = seen.get(id);
  if (hit) return hit;
  const p = (async (): Promise<OpAnswer> => {
    let r: unknown;
    try {
      const fn = await OPS[name]();
      r = await named(`worker ${name}`, () => (fn as (...a: unknown[]) => Promise<unknown>)(...args));
    } catch (e) {
      // A refusal (the change itself threw) goes back to the worker as its error, as it would in one process.
      return { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) };
    }
    // On the disk before the answer. A write that fails throws here: the worker hears nothing and sends it again.
    if (!LIGHT.has(name)) await (await import("../table")).saved();
    return { ok: true, r, a: args };
  })();
  seen.set(id, p);
  // A call that failed on the way (a disk write) is forgotten at once, so a retry runs it again.
  p.catch(() => seen.delete(id));
  if (seen.size > SEEN_KEPT) for (const k of [...seen.keys()].slice(0, seen.size - SEEN_KEPT)) seen.delete(k);
  return p;
}
