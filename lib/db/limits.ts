/**
 * Rate limits and the agents' daily spend shared by every process (RN_DB_CLAIMS=limits; lib/rateLimit.ts, lib/mcp/log.ts).
 * Counts only, by the hash of their key (a key can hold an address or a token), in unlogged tables: after a crash of Postgres
 * they start again from nothing, as a restart always did.
 */
import { createHash } from "node:crypto";
import { hitsNow, share } from "../rateLimit";
import { claimPool, claimsOn, noteDown, processId } from "./claims";

/** Migration 7. */
export const schemaLimits = (): string[] => [
  `CREATE UNLOGGED TABLE IF NOT EXISTS limits (key text PRIMARY KEY, n int NOT NULL, reset timestamptz NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS limits_reset_idx ON limits (reset)`,
  `CREATE UNLOGGED TABLE IF NOT EXISTS processes (id text PRIMARY KEY, seen timestamptz NOT NULL)`,
  `CREATE UNLOGGED TABLE IF NOT EXISTS agent_spend (key text NOT NULL, day date NOT NULL, n numeric NOT NULL, PRIMARY KEY (key, day))`,
];
const hash = (k: string) => createHash("sha256").update(`rn-limit:${k}`).digest("base64url").slice(0, 32);

const TELL_MS = 250;
let timer: ReturnType<typeof setTimeout> | null = null;
let seenAt = 0;
let prunedAt = 0;
let restUntil = 0;

/** One telling at a time in this process, each with all that waits: so an answer is always about every hit told before it. */
const chain = ((globalThis as { __merlinTell?: { running: Promise<void>; next: Promise<void> | null } }).__merlinTell ??= { running: Promise.resolve(), next: null });

export function tellSoon(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void tellNow();
  }, TELL_MS);
  timer.unref?.();
}
/** Every hit so far, told and answered with everyone's. Never throws; Postgres silent, `share.alive` says so. */
export function tellNow(): Promise<void> {
  return (chain.next ??= chain.running.then(() => {
    chain.next = null;
    return (chain.running = tell([...hitsNow()].filter(([, h]) => h.told < h.n && h.reset >= Date.now()).map(([k]) => k)));
  }));
}

/** Postgres silent, or back so lately that another process may not have told what it let through alone. */
let silent = false;
let backAt = 0;
const SETTLE_MS = 10_000;
function heard(ok: boolean) {
  if (ok && silent) backAt = Date.now();
  silent = !ok;
}
export const settling = () => silent || Date.now() - backAt < SETTLE_MS;

async function tell(keys: string[]): Promise<void> {
  if (!keys.length || !claimsOn("limits")) return;
  // Silent a moment ago: a request never waits on it again and again.
  if (Date.now() < restUntil) return;
  const mine = keys.flatMap((k) => {
    const h = hitsNow().get(k);
    return h ? [{ k, h, add: h.n - h.told }] : [];
  });
  // Counted as told before the answer: two calls at once never tell the same hit twice.
  for (const m of mine) m.h.told += m.add;
  try {
    const p = await claimPool();
    const r = await p.query<{ key: string; n: number; ms: number }>(
      `INSERT INTO limits (key, n, reset) SELECT k, c, now() + make_interval(secs => w) FROM unnest($1::text[], $2::int[], $3::float8[]) AS u(k, c, w) ORDER BY k
       ON CONFLICT (key) DO UPDATE SET n = CASE WHEN limits.reset < now() THEN EXCLUDED.n ELSE limits.n + EXCLUDED.n END, reset = CASE WHEN limits.reset < now() THEN EXCLUDED.reset ELSE limits.reset END
       RETURNING key, n, (extract(epoch FROM reset - now()) * 1000)::float8 AS ms`,
      [mine.map((m) => hash(m.k)), mine.map((m) => m.add), mine.map((m) => m.h.window / 1000)],
    );
    const by = new Map(r.rows.map((x) => [x.key, x]));
    for (const m of mine) {
      const x = by.get(hash(m.k));
      if (!x) continue;
      m.h.others = Math.max(0, x.n - m.h.told);
      // One window for everyone: the first hit's, wherever it was.
      m.h.reset = Math.min(m.h.reset, Date.now() + x.ms);
    }
    share.alive = true;
    heard(true);
    if (Date.now() - seenAt > 5_000) {
      seenAt = Date.now();
      await p.query("INSERT INTO processes (id, seen) VALUES ($1, now()) ON CONFLICT (id) DO UPDATE SET seen = now()", [processId()]);
      share.processes = (await p.query<{ n: number }>("SELECT count(*)::int AS n FROM processes WHERE seen > now() - interval '2 minutes'")).rows[0].n;
    }
    if (Date.now() - prunedAt > 10 * 60_000) {
      prunedAt = Date.now();
      await p.query("WITH a AS (DELETE FROM processes WHERE seen < now() - interval '1 hour'), b AS (DELETE FROM agent_spend WHERE day < current_date - 1) DELETE FROM limits WHERE reset < now()");
    }
  } catch (e) {
    for (const m of mine) m.h.told -= m.add;
    share.alive = false;
    heard(false);
    restUntil = Date.now() + 2_000;
    noteDown("limits", e);
  }
}

/* ---------- what a member's agents may spend a day ---------- */

/** Spent on this process's word alone while Postgres was silent, by member and day: added to the shared count once it answers. */
const loose = new Map<string, { day: string; n: number }>();
const today = () => new Date().toISOString().slice(0, 10);
const looseOf = (id: string) => ((x) => (x?.day === today() ? x.n : 0))(loose.get(id));
export function spentLoose(memberId: string, n: number): void {
  loose.set(memberId, { day: today(), n: looseOf(memberId) + n });
  looseTimer ??= setTimeout(() => ((looseTimer = null), void tellLoose()), 1_000);
  looseTimer.unref?.();
}
let looseTimer: ReturnType<typeof setTimeout> | null = null;
/** Tell Postgres of it as soon as it answers, without waiting for the member's next call: the other processes count on it. */
async function tellLoose(): Promise<void> {
  for (const id of [...loose.keys()]) {
    const n = looseOf(id);
    loose.delete(id);
    if (!n) continue;
    try {
      await (await claimPool()).query("INSERT INTO agent_spend (key, day, n) VALUES ($1, (now() AT TIME ZONE 'utc')::date, $2::numeric) ON CONFLICT (key, day) DO UPDATE SET n = agent_spend.n + EXCLUDED.n", [hash(`spend:${id}`), n]);
      heard(true);
    } catch (e) {
      heard(false);
      noteDown("limits", e);
      return spentLoose(id, n);
    }
  }
}

/**
 * Take `cost` of the member's daily limit for their agents, with every process's calls counted: true when it fits. `spent`: what
 * the state says was spent today, for what was spent before this was on. Null: Postgres did not answer.
 */
export async function takeSpend(memberId: string, spent: number, cost: number, limit: number): Promise<boolean | null> {
  if (spent + cost > limit) return false;
  const mine = looseOf(memberId);
  // Taken by one call at a time, so it is added once.
  loose.delete(memberId);
  let kept = mine > 0;
  try {
    const r = await (await claimPool()).query(
      `INSERT INTO agent_spend (key, day, n) VALUES ($1, (now() AT TIME ZONE 'utc')::date, $2::numeric + $3::numeric)
       ON CONFLICT (key, day) DO UPDATE SET n = greatest(agent_spend.n, $2::numeric) + $3::numeric WHERE greatest(agent_spend.n, $2::numeric) + $3::numeric <= $4::numeric RETURNING 1`,
      [hash(`spend:${memberId}`), Math.max(0, spent - mine), mine + cost, limit],
    );
    kept &&= !r.rows.length;
    heard(true);
    return r.rows.length > 0;
  } catch (e) {
    heard(false);
    noteDown("limits", e);
    return null;
  } finally {
    if (kept) spentLoose(memberId, mine);
  }
}
/** Give back what was taken and not spent. Not answered: it stays taken for the day, never the other way. */
export async function giveSpend(memberId: string, n: number): Promise<void> {
  if (!(n > 0)) return;
  await claimPool().then((p) => p.query(`UPDATE agent_spend SET n = greatest(0, n - $2::numeric) WHERE key = $1 AND day = (now() AT TIME ZONE 'utc')::date`, [hash(`spend:${memberId}`), n])).catch((e) => noteDown("limits", e));
}
/** This process's share of a limit while Postgres is silent: every process keeping to its own, the limit holds. */
export const localShare = (limit: number) => Math.floor(limit / (share.processes || 2));
