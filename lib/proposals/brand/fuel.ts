/**
 * What reading one page may cost (server only). The readers here count their steps against one page's own most (`spend`), and a
 * clock stands behind the count (`piece`). Past either, the page is one that cannot be read: a clean neutral look and a question.
 */
import vm from "node:vm";

/** A page or a drawing that costs more than one may. */
export class TooMuch extends Error {
  constructor(readonly by: "steps" | "time") {
    super("This page costs too much to read.");
  }
}
/** What is left to one page. A step is about a hundredth of a microsecond of work, or the room to keep a few letters. */
export interface Meter {
  steps: number;
  ms: number;
}
export const meter = (steps: number, ms: number): Meter => ({ steps, ms });

const left = new Float64Array([Infinity]);
/** Counts work. Outside a `piece` nothing is counted. */
export const spend = (steps: number): void => {
  if ((left[0] -= steps) < 0) throw new TooMuch("steps");
};

/** One piece may take this long, whatever is left: everyone else on the server waits for it. */
const PIECE_MS = 2_500;
const room: { run?: () => unknown } = {};
let clock: { script: vm.Script; at: vm.Context } | null = null;
/** Does one piece of a page's work, never past what is left to it. A clock stops what the count cannot. */
export function piece<T>(m: Meter, run: () => T): T {
  if (m.steps < 0) throw new TooMuch("steps");
  if (m.ms <= 0) throw new TooMuch("time");
  clock ??= { script: new vm.Script("run()"), at: vm.createContext(room) };
  const from = performance.now();
  room.run = run;
  left[0] = m.steps;
  try {
    return clock.script.runInContext(clock.at, { timeout: Math.max(1, Math.ceil(Math.min(m.ms, PIECE_MS))) }) as T;
  } catch (e) {
    if ((e as { code?: string } | null)?.code !== "ERR_SCRIPT_EXECUTION_TIMEOUT") throw e;
    m.ms = 0;
    throw new TooMuch("time");
  } finally {
    m.steps = left[0];
    m.ms -= performance.now() - from;
    left[0] = Infinity;
    room.run = undefined;
  }
}
