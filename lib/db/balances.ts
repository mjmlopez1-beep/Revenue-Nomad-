/**
 * Shadow balances (RN_DB_BALANCES=shadow, off by default; lib/db/README.md "The ledger"): every member's balance worked out by
 * Postgres from its ledger rows, beside the one the app works out, compared at the same version. Counts only: how many
 * members, how many differ. Nobody is ever served a balance from here, and nothing waits on it or is locked.
 */
import { stateAt } from "../data/own";
import { ledgerOf } from "../ledger";
import { STARTER_CREDITS, type State } from "../table";
import { feedOn } from "./env";
import { whenHeld } from "./feed";
import { currentVersion } from "./version";

type Env = Record<string, string | undefined>;
/** Needs the feed: only its version says which state the rows are. */
export const balancesOn = (env: Env = process.env): boolean => /^\s*(shadow|1)\s*$/i.test(env.RN_DB_BALANCES ?? "") && feedOn(env);
const everyMs = () => Math.max(1, Number(process.env.RN_DB_BALANCES_MINUTES) || 10) * 60_000;

interface Shared {
  timer: ReturnType<typeof setInterval> | null;
  runs: number;
  /** Comparisons that found no state at Postgres's version, or no answer: neither a match nor a mismatch. */
  unpaired: number;
  /** Runs since the last one with a difference, and the members who differed in all of them together. */
  cleanRuns: number;
  mismatches: number;
  last: { at: string; members: number; lines: number; differ: number; ms: number } | null;
  running: Promise<Shared["last"]> | null;
}
const g = globalThis as { __merlinBalances?: Shared };
const st: Shared = (g.__merlinBalances ??= { timer: null, runs: 0, unpaired: 0, cleanRuns: 0, mismatches: 0, last: null, running: null });
export const balancesStatus = () => (balancesOn() ? { runs: st.runs, cleanRuns: st.cleanRuns, unpaired: st.unpaired, mismatches: st.mismatches, last: st.last } : null);

/** By member: the credits, and the lines they come from. Two ways that must agree: the lines as they stand, and the plain sum of every line. */
function live(s: State): { by: Map<string, number>; lines: number; own: number } {
  const by = new Map<string, number>();
  for (const l of ledgerOf(s)) by.set(l.memberId, (by.get(l.memberId) ?? STARTER_CREDITS) + l.delta);
  const raw = new Map<string, number>();
  for (const l of s.ledger) raw.set(l.memberId, (raw.get(l.memberId) ?? STARTER_CREDITS) + l.delta);
  let own = 0;
  for (const [id, n] of raw) if (Math.abs((by.get(id) ?? STARTER_CREDITS) - n) > 1e-6) own++;
  return { by, lines: s.ledger.length, own };
}
/** Compare now. Null when it could not be. Never throws. */
export function checkBalances(): Promise<Shared["last"]> {
  return (st.running ??= run().finally(() => (st.running = null)));
}
async function run(): Promise<Shared["last"]> {
  const t0 = performance.now();
  try {
    const { getReadPool } = await import("./pool");
    const p = await getReadPool();
    for (let i = 0; i < 5; i++) {
      const v = currentVersion();
      if (v !== null) await whenHeld(v, 2_000);
      // One statement, so the version is the rows'.
      const r = (await p.query<{ v: string; busy: boolean; rows: [string, number, number][] | null }>(
        `SELECT m.version::text AS v, m.syncing AS busy, (SELECT json_agg(json_build_array(b.id, b.n, b.c)) FROM (SELECT coalesce(member_id, '') AS id, sum(delta)::float8 AS n, count(*)::int AS c FROM ledger GROUP BY 1) b) AS rows FROM mirror_version m WHERE m.id = 1`,
      )).rows[0];
      const s = r && !r.busy ? stateAt(Number(r.v)) : null;
      if (!s) {
        await new Promise((x) => setTimeout(x, 50));
        continue;
      }
      const mem = live(s);
      const db = new Map((r.rows ?? []).map(([id, n]) => [id, STARTER_CREDITS + n]));
      let differ = mem.own;
      for (const id of new Set([...mem.by.keys(), ...db.keys()])) if (Math.abs((mem.by.get(id) ?? STARTER_CREDITS) - (db.get(id) ?? STARTER_CREDITS)) > 1e-6) differ++;
      const lines = (r.rows ?? []).reduce((n, x) => n + x[2], 0);
      if (!differ && lines !== mem.lines) differ = 1;
      st.runs++;
      st.mismatches += differ;
      st.cleanRuns = differ ? 0 : st.cleanRuns + 1;
      if (differ) console.error(`db balances: ${differ} of ${db.size} members' balances differ between memory and Postgres (${mem.lines} and ${lines} lines)`);
      return (st.last = { at: new Date().toISOString(), members: db.size, lines, differ, ms: Math.round(performance.now() - t0) });
    }
  } catch {
    /* counted below */
  }
  st.unpaired++;
  return null;
}
/** Once the state is loaded (lib/table.ts). */
export function startBalances(): void {
  if (!balancesOn() || st.timer) return;
  st.timer = setInterval(() => void checkBalances(), everyMs());
  st.timer.unref?.();
  setTimeout(() => void checkBalances(), 30_000).unref?.();
}
