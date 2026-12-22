/**
 * What makes Postgres enough to rebuild intel.json exactly (scripts/restore-from-postgres.mjs), kept with the change feed on:
 *  - `body`, each record's JSON as the state has it (jsonb keeps neither the order of keys nor a NUL), so its hash can be
 *    checked, and a credit line, known by the hash of its text, is the same line after a restore;
 *  - `pos`, where a row stands in its array (or key in its record): the app reads some arrays by place (the credit history,
 *    trimmed lists). A new row takes a number after the last, or between its neighbours, so an ordinary change writes only
 *    its own rows; a front-trimmed list writes none;
 *  - the layout (mirror_meta 'mirror' value.layout): the state's keys in order, and where each one is.
 * Pure: no `pg` here.
 */
import { DEDICATED_TABLES, KV_TABLE, SHARED_TABLE, TARGETS, fits, replacedSchema } from "./collections";

const STEP = 1024;

/** The place of each id in `ids`, in order. Ids keep the place they had wherever that is still in order. */
export function places(ids: readonly string[], had: ReadonlyMap<string, number> | undefined): { pos: Map<string, number>; moved: string[] } {
  const old = ids.map((id) => had?.get(id));
  // Kept: the longest run of places still rising. Nearly always all of them.
  let keep: boolean[] | null = null;
  let last = -Infinity;
  for (const p of old) {
    if (p === undefined) continue;
    if (!(p > last)) {
      keep = longestRising(old);
      break;
    }
    last = p;
  }
  const pos = new Map<string, number>();
  const moved: string[] = [];
  const known = (i: number) => old[i] !== undefined && (!keep || keep[i]);
  let lo: number | null = null;
  for (let i = 0; i < ids.length; ) {
    if (known(i)) {
      lo = old[i]!;
      pos.set(ids[i++], lo);
      continue;
    }
    let j = i;
    while (j < ids.length && !known(j)) j++;
    const n = j - i;
    const hi = j < ids.length ? old[j]! : null;
    for (let k = 1; i < j; i++, k++) {
      const p: number = hi === null ? (lo ?? 0) + STEP * k : lo === null ? hi - STEP * (n - k + 1) : lo + ((hi - lo) * k) / (n + 1);
      // No number left between two neighbours: every row takes a new one.
      const before: number | null = k === 1 ? lo : pos.get(ids[i - 1])!;
      if ((before !== null && !(p > before)) || (hi !== null && !(p < hi))) return { pos: new Map(ids.map((id, x) => [id, (x + 1) * STEP])), moved: [...ids] };
      pos.set(ids[i], p);
      moved.push(ids[i]);
    }
    lo = pos.get(ids[j - 1])!;
  }
  return { pos, moved };
}
function longestRising(xs: readonly (number | undefined)[]): boolean[] {
  const tails: number[] = [];
  const prev = new Array<number>(xs.length).fill(-1);
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    if (x === undefined) continue;
    let a = 0;
    let b = tails.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (xs[tails[m]]! < x) a = m + 1;
      else b = m;
    }
    if (a) prev[i] = tails[a - 1];
    tails[a] = i;
  }
  const keep = new Array<boolean>(xs.length).fill(false);
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) keep[i] = true;
  return keep;
}

/** Every key of the state in order: "a" an array, "r" a record, "k" kept whole; and the table its rows are in. */
export type Layout = [key: string, kind: "a" | "r" | "k", table: string][];
export function layoutOf(state: Record<string, unknown>): Layout {
  const by = new Map(TARGETS.map((t) => [t.key, t]));
  const out: Layout = [];
  for (const k of Object.keys(state)) {
    if (state[k] === undefined) continue;
    const t = by.get(k);
    if (t && fits(t, state[k])) out.push([k, t.kind === "array" ? "a" : "r", t.table]);
    else out.push([k, "k", KV_TABLE]);
  }
  return out;
}

/** Migration 4. */
export const schemaExact = (): string[] => [
  ...[...DEDICATED_TABLES, SHARED_TABLE, KV_TABLE].flatMap((t) => [`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS body text`, `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS pos double precision`]),
  ...replacedSchema(),
];
