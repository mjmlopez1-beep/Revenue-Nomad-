/**
 * Copying and writing out the whole state without holding the server's one thread.
 *
 * A save copies the committed state (so a change that fails leaves it untouched) and turns the result into JSON. On a
 * state of 14 MB each of those ran for 100 to 300 ms in one piece, and nothing else was answered meanwhile. Both are
 * done here in slices of a few milliseconds, with the thread handed back between slices.
 *
 *  - `cloneSliced(v)` gives what `structuredClone(v)` gives for the state's kind of data: plain objects, arrays and
 *    primitives, with an object reached twice copied once (shared references stay shared, a cycle stays a cycle),
 *    holes in arrays kept, and `undefined` values kept. Anything else (a Date, a Map, a class instance) is handed to
 *    structuredClone itself, so it is copied, or refused, exactly as before.
 *  - `stringifySliced(v)` gives the very text `JSON.stringify(v)` gives. Only the outer levels are walked here (the
 *    state, its sections, and the entries of large collections); every piece is written by JSON.stringify.
 *
 * Both read `v` over several turns of the loop, so `v` must not change meanwhile: the committed state never changes
 * in place, and a draft belongs to the save alone until it is committed.
 *
 * A slice of 0 or less does the work in one piece with the built-in (RN_SAVE_SLICE_MS=0 turns slicing off).
 */

/**
 * When the work in pieces of this turn of the loop began (0: none yet), and the clock its next slice is read off. Several
 * pieces that carry on in one turn hold the thread for all of them together, so each reads how long the turn already is.
 * RN_CONN_FAST=off: each has a clock of its own, as before (lib/mcp/fast.ts).
 */
let turn = 0;
let began = 0;
let clock = 0;
const oneClock = () => process.env.RN_CONN_FAST !== "off";
/** Run `fn` in the next turn of the loop. The first of those put off in a turn that runs ends that turn's clock. */
export const nextLoop = (fn?: () => void): void => {
  const n = turn;
  setImmediate(() => {
    if (turn === n) {
      turn++;
      began = clock = 0;
    }
    fn?.();
  });
};
/** The start of the slice in use (lib/radar/steps.ts runSliced): the turn's first piece's, or that of the one whose turn it is (ownSlice). */
export function turnFrom(): number {
  if (clock) return clock;
  const at = performance.now();
  if (!oneClock()) return at;
  began = clock = at;
  nextLoop();
  return at;
}
/** One caller a turn (lib/radar/steps.ts inTurn) has a slice of its own: a whole one, or the greater part of one when others' pieces have made the turn long. */
const LONG_TURN_MS = 20;
export function ownSlice(): void {
  if (!oneClock()) return;
  if (!began) return void turnFrom();
  const now = performance.now();
  clock = now - began >= LONG_TURN_MS ? now - LONG_TURN_MS / 2 : now;
}

/** Hand the thread to whatever else is waiting (requests, timers), then carry on. */
export const breathe = (): Promise<void> => new Promise((done) => nextLoop(() => (turnFrom(), done())));

let gaveAt = 0;
/**
 * For long work done in pieces (a table view, an admin's counts): call it between pieces, and once `sliceMs` have gone
 * by since sliced work last gave the thread away it gives it away again (breathe) before carrying on. The clock is one
 * for the whole process, so pieces of one request that follow each other (the shared part, then the member's own
 * companies, then the JSON) count as one stretch. In a turn that others have made twice as long as a slice already, a
 * quarter of one is enough. `wait`: how it gives the thread away. Nothing is returned when there is no need to wait.
 */
export function giveWay(sliceMs = 20, wait: () => Promise<void> = breathe): Promise<void> | void {
  if (!(sliceMs > 0)) return;
  const now = performance.now();
  const own = now - gaveAt;
  if (own < sliceMs && !(began && now - began >= 2 * sliceMs && own >= sliceMs / 4)) return;
  return wait().then(() => void (gaveAt = performance.now()));
}

const plain = (v: object): boolean => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

type Frame = { src: Record<string, unknown> | unknown[]; out: Record<string, unknown> | unknown[]; keys: string[] | null; i: number };

export async function cloneSliced<T>(root: T, sliceMs = 20): Promise<T> {
  if (!(sliceMs > 0)) return structuredClone(root);
  const memo = new Map<object, unknown>();
  const stack: Frame[] = [];
  /** The copy of `v`. A plain object or an array is copied empty here and filled from the stack. */
  const open = (v: unknown): unknown => {
    if (v === null || typeof v !== "object") return typeof v === "function" || typeof v === "symbol" ? structuredClone(v) : v;
    const hit = memo.get(v);
    if (hit !== undefined) return hit;
    let out: unknown;
    if (Array.isArray(v)) {
      out = new Array(v.length);
      stack.push({ src: v, out: out as unknown[], keys: null, i: 0 });
    } else if (plain(v)) {
      out = {};
      stack.push({ src: v as Record<string, unknown>, out: out as Record<string, unknown>, keys: Object.keys(v), i: 0 });
    } else out = structuredClone(v);
    memo.set(v, out);
    return out;
  };
  const copy = open(root);
  let t = performance.now();
  let n = 0;
  while (stack.length) {
    const f = stack[stack.length - 1];
    if (f.keys === null) {
      const src = f.src as unknown[];
      if (f.i >= src.length) stack.pop();
      else {
        const i = f.i++;
        if (i in src) (f.out as unknown[])[i] = open(src[i]);
      }
    } else if (f.i >= f.keys.length) stack.pop();
    else {
      const k = f.keys[f.i++];
      const c = open((f.src as Record<string, unknown>)[k]);
      // An own "__proto__" key (JSON.parse can make one) is a value like any other, never the prototype.
      if (k === "__proto__") Object.defineProperty(f.out, k, { value: c, writable: true, enumerable: true, configurable: true });
      else (f.out as Record<string, unknown>)[k] = c;
    }
    if ((++n & 255) === 0 && performance.now() - t >= sliceMs) {
      await breathe();
      t = performance.now();
    }
  }
  return copy as T;
}

/** Walked here: the state and its sections always, and a collection of WIDE entries or more down to DEEP levels. */
const DEEP = 4;
const WIDE = 32;
const walked = (v: unknown, depth: number): v is Record<string, unknown> | unknown[] => {
  if (v === null || typeof v !== "object" || depth > DEEP) return false;
  if (Array.isArray(v)) return typeof (v as { toJSON?: unknown }).toJSON !== "function" && (depth < 2 || v.length >= WIDE);
  if (!plain(v) || typeof (v as { toJSON?: unknown }).toJSON === "function") return false;
  if (depth < 2) return true;
  let n = 0;
  for (const k in v) if (Object.prototype.hasOwnProperty.call(v, k) && ++n >= WIDE) return true;
  return false;
};

export async function stringifySliced(root: unknown, sliceMs = 20): Promise<string> {
  if (!(sliceMs > 0) || !walked(root, 0)) return JSON.stringify(root);
  let t = performance.now();
  const part = async (v: Record<string, unknown> | unknown[], depth: number): Promise<string> => {
    const arr = Array.isArray(v);
    const keys = arr ? null : Object.keys(v);
    const n = arr ? v.length : keys!.length;
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const child = arr ? v[i] : (v as Record<string, unknown>)[keys![i]];
      const p: string | undefined = walked(child, depth + 1) ? await part(child, depth + 1) : JSON.stringify(child);
      // As JSON.stringify: in an array what has no JSON form is null, in an object its key is left out.
      if (arr) out.push(p ?? "null");
      else if (p !== undefined) out.push(`${JSON.stringify(keys![i])}:${p}`);
      if ((depth === 0 || (i & 7) === 7) && performance.now() - t >= sliceMs) {
        await breathe();
        t = performance.now();
      }
    }
    return arr ? `[${out.join(",")}]` : `{${out.join(",")}}`;
  };
  return part(root, 0);
}
