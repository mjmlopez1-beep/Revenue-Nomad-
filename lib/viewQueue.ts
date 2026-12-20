/**
 * A cap on heavy work that runs side by side: building a member's table view, turning it into
 * JSON and compressing it. Each one holds a few megabytes while it runs, so 120 at once can run
 * the server out of memory. At most MAX_ACTIVE run, the rest wait in line holding nothing, and
 * past the waiting limit the caller is told to come back (Busy, which the route answers with 503 and
 * Retry-After).
 */
export const MAX_ACTIVE = 4;
export const MAX_WAITING = 50;

export class Busy extends Error {
  readonly busy = true;
  constructor() {
    super("Too many table views are being built.");
    this.name = "Busy";
  }
}

let active = 0;
const waiting: (() => void)[] = [];
const screens: (() => void)[] = [];
const snapshots: (() => void)[] = [];
// Single-company requests can wait beyond the full-view cutoff. These
// extra places hold closures only. The active cap and fairness are unchanged.
export const MAX_DETAIL_WAITING = 100;
type Priority = "normal" | "screen" | "snapshot" | "detail";
// The automatic download begins after a successful first screen. Defer it
// while screens are waiting, but serve one every eight foreground starts.
const SNAPSHOT_INTERVAL = 8;
let foreground = 0;
// Give visible first pages and filter clicks the next slot, but never let
// continuous scrolling starve an already queued full table.
let screenRun = 0;
function nextJob() {
  if (snapshots.length && ((!screens.length && !waiting.length) || foreground >= SNAPSHOT_INTERVAL)) {
    foreground = 0;
    return snapshots.shift();
  }
  foreground = snapshots.length ? foreground + 1 : 0;
  if (screens.length && (!waiting.length || screenRun < 2)) {
    screenRun = waiting.length ? screenRun + 1 : 0;
    return screens.shift();
  }
  screenRun = 0;
  return waiting.shift();
}

/**
 * Run `work` in one of the slots. `onStart` fires when it leaves the line. Throws Busy when the line is full. `work`
 * may hand its slot on before it is done (`release`), for a last part that holds little and runs off the server's
 * thread (the table's compression); the slot is handed on once either way.
 */
/** Table builds under way or waiting for a slot now (lib/table.ts spaces its commits while there are any). */
export const viewLoad = (): number => active + waiting.length + screens.length + snapshots.length;

export async function inSlot<T>(work: (release: () => void) => Promise<T>, onStart?: () => void, priority: Priority = "normal"): Promise<T> {
  if (active < MAX_ACTIVE) active++;
  else {
    const cap = priority === "detail" ? MAX_DETAIL_WAITING : MAX_WAITING;
    if (waiting.length + screens.length + snapshots.length >= cap) throw new Busy();
    // The slot of whoever finishes is handed straight to the head of the line, so `active` stays as it is.
    await new Promise<void>((go) => (priority === "screen" || priority === "detail" ? screens : priority === "snapshot" ? snapshots : waiting).push(go));
  }
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    const next = nextJob();
    if (next) next();
    else active--;
  };
  try {
    onStart?.();
    return await work(release);
  } finally {
    release();
  }
}

/**
 * One piece of work per key at a time: a second caller with the same key joins the one already
 * waiting or running instead of starting another, as long as its result will still be current.
 * `version` counts changes to what the work reads: a flight that started before the latest
 * change is not joined (the second caller may be asking because of that change), unless `serves` says it still
 * serves this caller: it is given when the flight started (by the clock). The table's route joins a build under way
 * when the change was somebody else's (the member did not change anything since it started): with a change landing
 * every few seconds, each one used to start the same member's build again and none of them was ever sent (2026-12-09).
 */
export type Flight<T> = { p: Promise<T>; started: number | null; at?: number };
export function shared<T>(flights: Map<string, Flight<T>>, key: string, version: () => number, work: (release: () => void) => Promise<T>, serves?: (startedAt: number, startedVersion: number) => boolean, priority: Priority = "normal"): Promise<T> {
  const cur = flights.get(key);
  // Still in line (it will read the state when it starts), or started on the state as it is now.
  if (cur && (cur.started === null || cur.started === version() || (cur.at !== undefined && !!serves?.(cur.at, cur.started)))) return cur.p;
  const flight: Flight<T> = { p: Promise.resolve(null as T), started: null };
  flight.p = inSlot(work, () => {
    flight.started = version();
    flight.at = Date.now();
  }, priority).finally(() => {
    if (flights.get(key) === flight) flights.delete(key);
  });
  flights.set(key, flight);
  return flight.p;
}
