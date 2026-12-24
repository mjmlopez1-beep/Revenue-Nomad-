/**
 * A cap on heavy work that runs side by side: building a member's table view, turning it into
 * JSON and compressing it. Each one holds a few megabytes while it runs, so 120 at once can run
 * the server out of memory. At most MAX_ACTIVE run, the rest wait in line holding nothing, and
 * past MAX_WAITING the caller is told to come back (Busy, which the route answers with 503 and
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
/** Short work's own line (inSlot `short`), and whether the last slot handed on went to it. */
const waitingShort: (() => void)[] = [];
let shortLast = false;
/** Pages being answered from what is kept (besideSlots). */
let beside = 0;

/** Table builds under way or waiting for a slot now, and pages answered beside them (lib/table.ts spaces its commits while there are any). */
export const viewLoad = (): number => active + waiting.length + waitingShort.length + beside;
/**
 * A page answered from what is kept: it builds nothing and holds little, so it takes no slot and never waits in line. A
 * member who was here a minute ago stood behind everyone's first open after a deploy, 8.5 s (Dec 24, 2026). At most
 * MAX_WAITING of them at once: a search is still a few hundredths of a second of the thread on a big table.
 */
export async function besideSlots<T>(work: () => Promise<T>): Promise<T> {
  if (beside >= MAX_WAITING) throw new Busy();
  beside++;
  try {
    return await work();
  } finally {
    beside--;
  }
}

/** Who a free slot goes to: the short line and the other one in turn, so neither stands behind the whole of the other. */
function nextInLine(): (() => void) | undefined {
  shortLast = !!waitingShort.length && !(shortLast && waiting.length);
  return (shortLast ? waitingShort : waiting).shift();
}
/**
 * Run `work` in one of the slots. `onStart` fires when it leaves the line. Throws Busy when the line is full. `work`
 * may hand its slot on before it is done (`release`), for a last part that holds little and runs off the server's
 * thread (the table's compression); the slot is handed on once either way. `short`: work much shorter than a table (a
 * member's lists made again from the ones before), which waits for a slot but not behind every first table in line.
 */
export async function inSlot<T>(work: (release: () => void) => Promise<T>, onStart?: () => void, short = false): Promise<T> {
  if (active < MAX_ACTIVE) active++;
  else {
    if (waiting.length + waitingShort.length >= MAX_WAITING) throw new Busy();
    // The slot of whoever finishes is handed straight on, so `active` stays as it is.
    await new Promise<void>((go) => (short ? waitingShort : waiting).push(go));
  }
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    const next = nextInLine();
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
const noop = () => {};
export type Flight<T> = { p: Promise<T>; started: number | null; at?: number };
export function shared<T>(flights: Map<string, Flight<T>>, key: string, version: () => number, work: (release: () => void) => Promise<T>, serves?: (startedAt: number, startedVersion: number) => boolean): Promise<T> {
  const cur = flights.get(key);
  // Still in line (it will read the state when it starts), or started on the state as it is now.
  if (cur && (cur.started === null || cur.started === version() || (cur.at !== undefined && !!serves?.(cur.at, cur.started)))) return cur.p;
  const flight: Flight<T> = { p: Promise.resolve(null as T), started: null };
  const run = () =>
    inSlot(work, () => {
      flight.started = version();
      flight.at = Date.now();
    });
  // Latest wins: a flight under way on an older state is let finish (its callers get it), and this one starts when it
  // ends, on the state as it is then. Callers that come meanwhile join this one (it has not started), so one key never
  // has two builds at once: with a write every few seconds, each ask used to start another whole build of the same
  // member's table beside the one running (x9 in one window), and the thread never caught up.
  flight.p = (cur ? cur.p.then(noop, noop).then(run) : run()).finally(() => {
    if (flights.get(key) === flight) flights.delete(key);
  });
  flights.set(key, flight);
  return flight.p;
}
