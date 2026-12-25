/**
 * A plan that ends by the clock (a trial, Pro that was cancelled, a pause that starts or ends): nothing is saved at that
 * moment, so everything kept for the member (their lists, ways in, table) would go on showing what the plan opened until
 * somebody's next save. Merlin saves the turn itself: one small change to the member's own billing record, which every
 * kept answer already obeys (lib/fresh.ts, forcedBy), made at the moment and before any page of a member is answered.
 *
 * Nothing kept is older than this process, so turns before its start need no save. A second one follows AGAIN_MS later:
 * an answer that read the clock just before the turn and the records just after it goes too.
 */
import { PAST_DUE_HOLD_MS, billingOn, type PlanRecord } from "./plan";
import { loadState, tableInternals, type State } from "./table";
import { inWorker } from "./worker/role";

const AGAIN_MS = 30_000;
/** After a save that failed, the next try. */
const RETRY_MS = 5_000;
/** A page waits this long at most for the save. */
const WAIT_MS = 5_000;
/** The longest timer: a plan changed meanwhile is seen by the next page or the next look. */
const LOOK_MS = 60 * 60_000;

/** Every moment this record's plan, or what it opens, may change by the clock alone. One too many costs a save, no more. */
export function planTurns(rec: PlanRecord): number[] {
  const at = (iso?: string) => (iso ? Date.parse(iso) : NaN);
  return [rec.trialEndsAt, rec.proUntil, rec.pausedFrom, rec.pausedUntil, rec.closeUntil]
    .map(at)
    .concat(at(rec.proUntil) + PAST_DUE_HOLD_MS)
    .filter(Number.isFinite)
    .flatMap((t) => [t, t + AGAIN_MS]);
}

/** Turns up to here are saved. From the start of the process, not of this module: the start warms lists before the first page. */
let saidTo = Date.now() - process.uptime() * 1000;
let next: { billing: State["billing"]; from: number; at: number } | null = null;
let saving: Promise<void> | null = null;
let retryAt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let armedFor = NaN;

/** The first turn after `from`, in the records as they are. Looked for once per change of anyone's plan. */
function nextTurn(billing: State["billing"], from: number): number {
  if (next && next.billing === billing && next.from === from) return next.at;
  let at = Infinity;
  for (const rec of Object.values(billing?.members ?? {})) for (const t of planTurns(rec)) if (t > from && t < at) at = t;
  next = { billing, from, at };
  return at;
}

/** The clock is set for the next turn there is (or a try again), once. */
function arm(at: number): void {
  const want = Math.max(at, retryAt);
  if (timer && want === armedFor) return;
  if (timer) clearTimeout(timer);
  armedFor = want;
  timer = setTimeout(() => {
    timer = null;
    void turnPlans();
  }, Math.min(Math.max(want - Date.now(), 0), LOOK_MS));
  timer.unref?.();
}

async function save(nowMs: number): Promise<void> {
  const from = saidTo;
  try {
    await tableInternals.mutate((d) => {
      for (const rec of Object.values(d.billing?.members ?? {})) if (planTurns(rec).some((t) => t > from && t <= nowMs)) rec.turned = new Date(nowMs).toISOString();
    });
    saidTo = nowMs;
  } catch (e) {
    retryAt = Date.now() + RETRY_MS;
    console.error(`a plan's turn was not saved (${e instanceof Error ? e.name : "error"}); trying again`);
  }
}

/** Saves the turns that are due, and sets the clock for the next one. Costs nothing when none is. Never throws. */
export async function turnPlans(): Promise<void> {
  if (!billingOn() || inWorker()) return;
  try {
    const nowMs = Date.now();
    if (nextTurn((await loadState()).billing, saidTo) <= nowMs && nowMs >= retryAt) {
      saving ??= save(nowMs).finally(() => (saving = null));
      let t: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([saving, new Promise<void>((r) => (t = setTimeout(r, WAIT_MS)))]);
      clearTimeout(t);
    }
    arm(nextTurn((await loadState()).billing, saidTo));
  } catch {
    /* the page says for itself what is wrong */
  }
}
