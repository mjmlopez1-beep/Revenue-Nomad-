/**
 * The read models in Postgres (lib/views/README.md): each member's finished answer by kind, and the queue of the ones to
 * build. Loaded only when the read models are on. Nothing here logs a member, an id or a document.
 *
 *  read_models        one row per (member_id, kind, schema): the document, the version of the state it was built from
 *                     (line, n), the moment it was built for, how long it took. A write never replaces a newer version
 *                     with an older one, whichever worker finishes last.
 *  read_model_queue   what to build: one row per answer however often it is asked for (coalesced), taken by one worker at
 *                     a time under a lease (FOR UPDATE SKIP LOCKED), tried again later when a build fails.
 */
import type { Pool, PoolClient } from "pg";
import { getPool } from "../db/pool";
import { READ_MODEL_MIGRATIONS, migrate } from "../db/migrate";
import type { Version } from "./version";

/** The shared passes and asks have no member: their row's member_id starts with this (never a member's id). */
export const SHARED = "~";

export interface StoredModel<D = unknown> {
  memberId: string;
  kind: string;
  version: Version;
  /** What the answer was built from beyond the shared table: the member's own inputs, hashed (lib/views/kinds.ts). */
  own: string;
  /** The moment the answer is for (ms): the clock its builder read. */
  forMs: number;
  buildMs: number;
  doc: D;
}
export interface QueueRow {
  memberId: string;
  kind: string;
  priority: number;
  want: Version;
  attempts: number;
  /** Grows with each ask: a row asked for again while it was being built is built again. */
  asks: number;
  args: unknown;
}

let ready: Promise<void> | null = null;
/** The pool, with the schema in place. */
async function db(): Promise<Pool> {
  const pool = await getPool();
  ready ??= migrate(pool, READ_MODEL_MIGRATIONS).then(
    () => undefined,
    (e) => {
      ready = null;
      throw e;
    },
  );
  await ready;
  return pool;
}
/** For the tests: the schema is looked for again. */
export const forgetReady = () => void (ready = null);

/** The model as stored, or null. `had`: the one in hand already, given back when the store holds nothing newer (its document, up to a megabyte, is not sent or read again). */
export async function readModel(memberId: string, kind: string, schema: string, had: StoredModel | null = null): Promise<StoredModel | null> {
  const r = await (await db()).query(
    `SELECT line, n, own, for_ms, build_ms, CASE WHEN $4::bigint = line AND $5::bigint = n AND $6::bigint = for_ms THEN NULL ELSE doc END AS doc FROM read_models WHERE member_id = $1 AND kind = $2 AND schema = $3`,
    [memberId, kind, schema, had?.version.line ?? null, had?.version.n ?? null, had ? Math.round(had.forMs) : null],
  );
  const x = r.rows[0];
  if (x && x.doc === null && had) return had;
  return x ? { memberId, kind, version: { line: Number(x.line), n: Number(x.n) }, own: x.own, forMs: Number(x.for_ms), buildMs: x.build_ms, doc: x.doc } : null;
}

/** Store a built answer unless a newer one is there. True when it was stored. */
export async function writeModel(m: StoredModel, schema: string, c?: PoolClient): Promise<boolean> {
  const r = await (c ?? (await db())).query(
    `INSERT INTO read_models AS m (member_id, kind, schema, line, n, own, for_ms, build_ms, doc)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (member_id, kind, schema) DO UPDATE
       SET line = EXCLUDED.line, n = EXCLUDED.n, own = EXCLUDED.own, for_ms = EXCLUDED.for_ms, build_ms = EXCLUDED.build_ms, doc = EXCLUDED.doc, built_at = now()
     WHERE (m.line, m.n, m.for_ms) <= (EXCLUDED.line, EXCLUDED.n, EXCLUDED.for_ms)`,
    [m.memberId, m.kind, schema, m.version.line, m.version.n, m.own, Math.round(m.forMs), Math.round(m.buildMs), JSON.stringify(m.doc)],
  );
  return (r.rowCount ?? 0) > 0;
}

export interface ModelMeta {
  memberId: string;
  kind: string;
  version: Version;
  own: string;
  forMs: number;
  builtMs: number;
  readMs: number;
}
/** Every stored answer of this schema, without its document: what the builder looks over for stale ones. */
export async function modelMetas(schema: string): Promise<{ metas: ModelMeta[]; asOf: string }> {
  const pool = await db();
  // Postgres's own clock, before the look: a model stored after it was not seen by this look (enqueue `asOf`).
  const asOf = (await pool.query<{ at: string }>(`SELECT now()::text AS at`)).rows[0].at;
  const r = await pool.query(`SELECT member_id, kind, line, n, own, for_ms, built_at, read_at FROM read_models WHERE schema = $1 AND member_id NOT LIKE '~%'`, [schema]);
  return { asOf, metas: r.rows.map((x) => ({ memberId: x.member_id, kind: x.kind, version: { line: Number(x.line), n: Number(x.n) }, own: x.own, forMs: Number(x.for_ms), builtMs: +x.built_at, readMs: x.read_at ? +x.read_at : 0 })) };
}

/** Members whose answers were read lately: they are on the site now, whichever web process answered them. */
export async function touchRead(memberIds: string[], schema: string): Promise<void> {
  await (await db()).query(`UPDATE read_models SET read_at = now() WHERE schema = $2 AND member_id = ANY($1::text[])`, [memberIds, schema]);
}

/**
 * Ask for an answer. Asked again before it is built: one row, the higher priority, the newer version (which alone means it
 * must be built again). `asOf` (a look's): an answer another worker stored since is left out, so two workers looking at
 * once never build one twice.
 */
export async function enqueue(rows: { memberId: string; kind: string; priority: number; want: Version; args?: unknown }[], schema: string, asOf: string | null = null): Promise<void> {
  if (!rows.length) return;
  await (await db()).query(
    `INSERT INTO read_model_queue AS q (member_id, kind, schema, priority, line, n, args, asked_at)
     SELECT u.m, u.k, $1, u.p, u.l, u.n, u.a::json, COALESCE($8::timestamptz, now()) FROM unnest($2::text[], $3::text[], $4::int[], $5::bigint[], $6::bigint[], $7::text[]) AS u(m, k, p, l, n, a)
     WHERE $8::timestamptz IS NULL OR NOT EXISTS (SELECT 1 FROM read_models b WHERE b.schema = $1 AND b.member_id = u.m AND b.built_at >= $8::timestamptz)
     ON CONFLICT (member_id, kind, schema) DO UPDATE
       SET priority = GREATEST(q.priority, EXCLUDED.priority), asks = q.asks + CASE WHEN (EXCLUDED.line, EXCLUDED.n) > (q.line, q.n) THEN 1 ELSE 0 END,
           line = CASE WHEN (EXCLUDED.line, EXCLUDED.n) > (q.line, q.n) THEN EXCLUDED.line ELSE q.line END,
           n = CASE WHEN (EXCLUDED.line, EXCLUDED.n) > (q.line, q.n) THEN EXCLUDED.n ELSE q.n END,
           args = COALESCE(EXCLUDED.args, q.args)`,
    [schema, rows.map((r) => r.memberId), rows.map((r) => r.kind), rows.map((r) => r.priority), rows.map((r) => r.want.line), rows.map((r) => r.want.n), rows.map((r) => (r.args === undefined ? null : JSON.stringify(r.args))), asOf],
  );
}

/** Take up to `limit` answers to build, highest priority first, then longest waiting. Another worker never gets the same one while the lease holds. */
export async function claim(worker: string, limit: number, leaseMs: number, schema: string): Promise<QueueRow[]> {
  const pool = await db();
  // Built since it was asked for, at the version it asked for (two workers that looked at the same moment): done already.
  await pool.query(
    `DELETE FROM read_model_queue q USING read_models m
     WHERE q.schema = $1 AND q.lease_by IS NULL AND m.schema = q.schema AND m.member_id = q.member_id AND m.kind LIKE q.kind || '.%'
       AND m.built_at >= q.asked_at AND (m.line, m.n) >= (q.line, q.n)`,
    [schema],
  );
  const r = await pool.query(
    `WITH due AS (
       SELECT member_id, kind, schema FROM read_model_queue
       WHERE schema = $1 AND not_before <= now() AND (lease_until IS NULL OR lease_until < now())
       ORDER BY priority DESC, asked_at LIMIT $2 FOR UPDATE SKIP LOCKED)
     UPDATE read_model_queue q SET lease_by = $3, lease_until = now() + make_interval(secs => $4), attempts = q.attempts + 1
     FROM due d WHERE q.member_id = d.member_id AND q.kind = d.kind AND q.schema = d.schema
     RETURNING q.member_id, q.kind, q.priority, q.line, q.n, q.attempts, q.asks, q.args`,
    [schema, limit, worker, leaseMs / 1000],
  );
  return r.rows
    .map((x) => ({ memberId: x.member_id, kind: x.kind, priority: x.priority, want: { line: Number(x.line), n: Number(x.n) }, attempts: x.attempts, asks: x.asks, args: x.args }))
    .sort((a, b) => b.priority - a.priority);
}

/**
 * A claimed answer is built: stored (unless a newer one is there) and off the queue in one transaction. Asked for again
 * meanwhile: it stays queued for the next build. A worker whose lease ran out still may store its answer (the version
 * check decides), but never takes the row from the worker that has it now.
 */
export async function finish(worker: string, q: QueueRow, models: StoredModel[], built: Version, schema: string): Promise<{ stored: number }> {
  const client = await (await db()).connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    let stored = 0;
    for (const m of models) if (await writeModel(m, schema, client)) stored++;
    const gone = await client.query(`DELETE FROM read_model_queue WHERE member_id = $1 AND kind = $2 AND schema = $3 AND lease_by = $4 AND (asks = $5 OR (line, n) <= ($6::bigint, $7::bigint))`, [q.memberId, q.kind, schema, worker, q.asks, built.line, built.n]);
    if (!gone.rowCount) await client.query(`UPDATE read_model_queue SET lease_by = NULL, lease_until = NULL, attempts = 0 WHERE member_id = $1 AND kind = $2 AND schema = $3 AND lease_by = $4`, [q.memberId, q.kind, schema, worker]);
    await client.query("COMMIT");
    return { stored };
  } catch (e) {
    broken = true;
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release(broken);
  }
}

/** Give a claimed answer back, to be tried again after `waitMs`. `count` false: it was not a failure (the state file is not there yet). */
export async function giveBack(worker: string, q: QueueRow, waitMs: number, count: boolean, schema: string): Promise<void> {
  await (await db()).query(
    `UPDATE read_model_queue SET lease_by = NULL, lease_until = NULL, not_before = now() + make_interval(secs => $5), attempts = attempts - $6
     WHERE member_id = $1 AND kind = $2 AND schema = $3 AND lease_by = $4`,
    [q.memberId, q.kind, schema, worker, waitMs / 1000, count ? 0 : 1],
  );
}

/** Whether a worker has taken this ask (or already built it and taken it off the queue). */
export async function askTaken(memberId: string, kind: string, schema: string): Promise<boolean> {
  const r = await (await db()).query(`SELECT lease_until > now() AS held FROM read_model_queue WHERE member_id = $1 AND kind = $2 AND schema = $3`, [memberId, kind, schema]);
  return !r.rows.length || r.rows[0].held === true;
}
/** Take an ask and its answer away (answered, or given up on). */
export async function dropAsk(memberId: string, kind: string, schema: string): Promise<void> {
  const pool = await db();
  await pool.query(`DELETE FROM read_model_queue WHERE member_id = $1 AND kind = $2 AND schema = $3`, [memberId, kind, schema]);
  await pool.query(`DELETE FROM read_models WHERE member_id = $1 AND kind = $2 AND schema = $3`, [memberId, kind, schema]);
}

/**
 * What must not stay: every answer of a member who is not on file any more or whose account is closing (`keep`: everyone
 * else), answers another build left a day ago, and asks nobody came back for.
 */
export async function sweep(keep: string[]): Promise<number> {
  const pool = await db();
  const a = await pool.query(`DELETE FROM read_models WHERE (member_id NOT LIKE '~%' AND NOT (member_id = ANY($1::text[]))) OR built_at < now() - interval '30 days' OR (member_id LIKE '~%' AND built_at < now() - interval '1 hour')`, [keep]);
  await pool.query(`DELETE FROM read_model_queue WHERE (member_id NOT LIKE '~%' AND NOT (member_id = ANY($1::text[]))) OR asked_at < now() - interval '1 day'`, [keep]);
  return a.rowCount ?? 0;
}
export async function sweepSchemas(schema: string): Promise<void> {
  await (await db()).query(`DELETE FROM read_models WHERE schema <> $1 AND built_at < now() - interval '1 day'`, [schema]);
}

/** Counts for the admin page and the log: never a member. */
export async function storeStats(schema: string): Promise<{ kinds: { kind: string; rows: number; oldestMs: number; newestMs: number; bytes: number; buildP50: number; buildMax: number }[]; queued: number; leased: number; failing: number; oldestAskMs: number }> {
  const pool = await db();
  const k = await pool.query(
    `SELECT kind, count(*)::int AS rows, (extract(epoch FROM now() - min(built_at)) * 1000)::bigint AS oldest, (extract(epoch FROM now() - max(built_at)) * 1000)::bigint AS newest,
            sum(pg_column_size(doc))::bigint AS bytes, (percentile_cont(0.5) WITHIN GROUP (ORDER BY build_ms))::int AS p50, max(build_ms) AS max
     FROM read_models WHERE schema = $1 GROUP BY kind ORDER BY kind`,
    [schema],
  );
  const q = await pool.query(
    `SELECT count(*)::int AS queued, (count(*) FILTER (WHERE lease_until > now()))::int AS leased, (count(*) FILTER (WHERE attempts > 1))::int AS failing,
            COALESCE((extract(epoch FROM now() - min(asked_at)) * 1000)::bigint, 0) AS oldest FROM read_model_queue WHERE schema = $1`,
    [schema],
  );
  return {
    kinds: k.rows.map((x) => ({ kind: x.kind, rows: x.rows, oldestMs: Number(x.oldest), newestMs: Number(x.newest), bytes: Number(x.bytes), buildP50: x.p50, buildMax: x.max })),
    queued: q.rows[0].queued,
    leased: q.rows[0].leased,
    failing: q.rows[0].failing,
    oldestAskMs: Number(q.rows[0].oldest),
  };
}
