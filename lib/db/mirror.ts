/**
 * Phase A of the move to Postgres (lib/db/README.md): every committed state is copied to Postgres in the background, as
 * rows, while the JSON file stays the source of truth and nothing reads from Postgres yet.
 *
 *  - noteState (from lib/db/hook.ts) only records the newest state and wakes the queue: nothing on the request path.
 *  - One loop at a time (single flight). Each pass takes the newest state, diffs it against the rows Postgres holds
 *    (by object identity first: a committed object never changes in place, lib/cow.ts; then by id and content hash),
 *    and writes the upserts and deletes in one transaction. Commits that land meanwhile coalesce into the next pass.
 *  - A failed pass is retried after a backoff that doubles (RN_DB_BACKOFF_MS .. RN_DB_BACKOFF_MAX_MS), against the
 *    newest state then. Failing for RN_DB_RESYNC_AFTER_MS: the next pass that gets through is a full resync.
 *  - At start: a full sync of the state as loaded from the JSON file (noteLoaded), never of a change committed after the
 *    load, so its line says whether Postgres matched the file. Empty tables are a backfill (copied in batches, with a
 *    progress log); otherwise each collection's count and set hash are compared first and only the ones that differ are
 *    read back and fixed. Changes committed since the load follow as an ordinary diff pass.
 *  - The match check (every RN_DB_CHECK_MINUTES, or on demand from /api/admin/db-mirror) compares per collection the
 *    row count, an order-independent hash of (id, hash), and each document against the hash written with it.
 * Logs say counts and collection names only: never a record's id or contents.
 */
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "./pool";
import { migrate } from "./migrate";
import { feedOn, mirrorTiming } from "./env";
import { COUNTERS, EVERYTHING, NAMED_ROWS, touchedOf, type Touched } from "./affects";
import { layoutOf, places } from "./exact";
import { owned, verify, writesOn } from "./writes";
import { commitHold, holdLine, lostIn, startHold, type Hold, type Lost, type Origin } from "./guard";
import { settleOrigin } from "./origin";
import { numberState, raiseVersion, versionOf } from "./version";
import { renumbered } from "../data/own";
import {
  KV, KV_TABLE, SET_HASH_SQL, replacedSchema, SHARED_TABLE, TARGETS, fits, kvRows, rowsOf, setHash, storable,
  type HashCache, type RowVal, type Target,
} from "./collections";

type State = Record<string, unknown>;
type Rows = Map<string, string>;
interface Snap {
  src: unknown;
  rows: Rows;
  /** Each row's value, kept with the feed on only: whose records a change touched is read from the value before it too. */
  vals?: Map<string, unknown>;
  /** With the feed on: each row's place (lib/db/exact.ts). */
  pos?: Map<string, number>;
}
export interface Change {
  table: string;
  /** The collection's name in state_rows; null in a table of its own. */
  collection: string | null;
  upserts: [id: string, json: string, hash: string][];
  deletes: string[];
  /** With the feed on: the place of each row written, and of rows only moved. */
  pos?: Map<string, number>;
  moved?: string[];
}
export interface Mismatch {
  collection: string;
  table: string;
  memory: number;
  db: number;
  /** Documents whose content no longer matches the hash written with them. */
  altered: number;
  /** Same count, different rows or hashes. */
  hashDiffers: boolean;
  /** Same rows, another order (with the feed on). */
  order?: boolean;
}
export interface CheckResult {
  match: boolean;
  at: string;
  ms: number;
  collections: number;
  rows: number;
  mismatched: Mismatch[];
}

/* ---------- the loop's state ---------- */
let latest: State | null = null;
/** The state Postgres holds now (the last one written whole), and its rows by logical collection. */
let mirrored: State | null = null;
/**
 * The state as loaded from the JSON file, until the start-up sync has copied it. Commits can land between the load and
 * that sync (the module and the schema load first): on 2026-12-21 the alerts' watch pass, started by the first page
 * load after a restart, wrote State.alertWatch before the start-up compare ran, and the compare took it for a row
 * Postgres had lost ("(kv) (memory 6, Postgres 5)"). Comparing the loaded state and then diffing the commits keeps
 * the start-up line about the file alone.
 */
let loaded: State | null = null;
/** With the feed on (lib/db/feed.ts): the version Postgres holds whole, as this process last wrote it (0: none yet), and who waits for one. */
let held = 0;
let heldWaiters: { version: number; done: (ok: boolean) => void }[] = [];
const listeners = new Set<(v: number) => void>();
let prunedAt = 0;
let snap = new Map<string, Snap>();
let cache: HashCache = new WeakMap();
let ready = false;
let needFull = true;
/** The guard refused to delete (lib/db/guard.ts): nothing is written until an admin confirms (confirmHold) or a start finds the right file. */
let hold: Hold | null = null;
let holdSaidAt = 0;
let confirmed = false;
let origin: Origin = "file";
let fullWhy: "start" | "behind" | "repair" | "asked" | "another writer" | "confirmed" = "start";
let running = false;
let waitTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let failures = 0;
let failingSince = 0;
let loggedFailAt = 0;
let lastError = "";
let backoff = 0;
let lastCheck: CheckResult | null = null;
type Task = { kind: "check" | "resync" | "confirm"; resolve: (v: CheckResult) => void; reject: (e: unknown) => void };
const tasks: Task[] = [];
const stats = {
  noted: 0,
  passes: 0,
  writes: 0,
  upserted: 0,
  deleted: 0,
  fullSyncs: 0,
  lastWriteAt: null as string | null,
  /** Thread time a diff took (ms), the last 200. */
  diffMs: [] as number[],
  /** Wall time of a pass's transaction (ms), the last 200. */
  writeMs: [] as number[],
};
const ring = (xs: number[], v: number) => {
  xs.push(Math.round(v * 100) / 100);
  if (xs.length > 200) xs.shift();
};

const errCode = (e: unknown): string => {
  const c = (e as { code?: unknown })?.code;
  if (typeof c === "string" && c) return c;
  const m = e instanceof Error ? e.message : String(e);
  // pg's own client-side errors carry no code: say what kind, never the text of a statement or a value.
  if (/timeout/i.test(m)) return "timeout";
  if (/terminat|closed|ended|reset|ECONN/i.test(m)) return "connection lost";
  return "error";
};

/** The thread is given back after about 8 ms of work (the diff and the hashing run on the server's one thread). */
let sliceAt = performance.now();
const breathe = () => new Promise<void>((r) => setImmediate(r));
async function tick() {
  if (performance.now() - sliceAt >= 8) {
    await breathe();
    sliceAt = performance.now();
  }
}

/* ---------- entry points ---------- */

/** The state lib/table.ts loaded from the JSON file (lib/db/hook.ts mirrorLoaded): the start-up sync compares this one. */
export function noteLoaded(s: object, from: Origin = "file"): void {
  if (!mirrored) {
    loaded = s as State;
    origin = from;
  }
  noteState(s);
}

export function noteState(s: object): void {
  latest = s as State;
  stats.noted++;
  if (!started) start();
  kick();
}

function start() {
  started = true;
  const t = mirrorTiming();
  console.log("db mirror: on (RN_DB_MIRROR=1); the JSON file stays the source of truth");
  if (t.checkMinutes > 0) {
    const timer = setInterval(() => void queue("check").catch(() => {}), t.checkMinutes * 60_000);
    timer.unref?.();
  }
}

function kick() {
  if (running || waitTimer) return;
  running = true;
  setImmediate(() => void run());
}

function queue(kind: Task["kind"]): Promise<CheckResult> {
  return new Promise((resolve, reject) => {
    tasks.push({ kind, resolve, reject });
    kick();
  });
}

/** Run a match check now (after the mirror has caught up). Rejects after `timeoutMs` (Postgres down, or a long backfill). */
export function checkNow(timeoutMs = 60_000): Promise<CheckResult> {
  return withTimeout(queue("check"), timeoutMs);
}
/** A full resync now, then a match check. */
export function resyncNow(timeoutMs = 120_000): Promise<CheckResult> {
  return withTimeout(queue("resync"), timeoutMs);
}
/** Held for an admin to confirm. */
export class Held extends Error {}
/**
 * An admin confirms the loss the guard is holding: Postgres is made to match the state, and what it held goes to
 * replaced_rows for 30 days. `rows` must be the number of rows the hold names, so nobody confirms another loss than the one
 * they read.
 */
export function confirmHold(rows: unknown, timeoutMs = 120_000): Promise<CheckResult> {
  if (!hold) return Promise.reject(new Held("The mirror is not holding anything back."));
  if (rows !== hold.missing) return Promise.reject(new Held(`Send the number of rows this deletes from Postgres: ${hold.missing}.`));
  return withTimeout(queue("confirm"), timeoutMs);
}
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((_, rej) => (timer = setTimeout(() => rej(new Error("The mirror did not answer in time (Postgres unreachable, or a backfill under way).")), ms)))]).finally(() => clearTimeout(timer));
}

/** The version Postgres holds whole, as this process last wrote it; 0 before the first sync, or with the feed off. */
export const heldVersion = () => held;
/** True once Postgres holds `version` or a later one; false when it has not within `ms`. */
export function whenHeld(version: number, ms: number): Promise<boolean> {
  if (held >= version) return Promise.resolve(true);
  // The guard is holding: no version comes until an admin confirms.
  if (!(ms > 0) || hold) return Promise.resolve(false);
  return new Promise((resolve) => {
    const w = {
      version,
      done: (ok: boolean) => {
        clearTimeout(timer);
        heldWaiters = heldWaiters.filter((x) => x !== w);
        resolve(ok);
      },
    };
    const timer = setTimeout(() => w.done(false), ms);
    heldWaiters.push(w);
  });
}
/** Called with each version once Postgres holds it (in this process; another one listens with lib/db/feed.ts listenFeed). */
export function onHeld(fn: (version: number) => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
function nowHeld(v: number) {
  held = v;
  for (const w of heldWaiters.filter((x) => x.version <= v)) w.done(true);
  for (const fn of listeners) {
    try {
      fn(v);
    } catch {
      /* a listener never stops the mirror */
    }
  }
}

export function mirrorStatus() {
  const pct = (xs: number[], p: number) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
  };
  let rows = 0;
  for (const v of snap.values()) rows += v.rows.size;
  return {
    on: true,
    ready,
    ...(hold ? { refusing: { why: hold.why, since: hold.at, missing: hold.missing, held: hold.held, lost: hold.lost } } : {}),
    caughtUp: !!latest && latest === mirrored && !needFull,
    fullSyncPending: needFull,
    rows,
    failures,
    failingForMs: failingSince ? Date.now() - failingSince : 0,
    lastError: lastError || null,
    noted: stats.noted,
    passes: stats.passes,
    writes: stats.writes,
    upserted: stats.upserted,
    deleted: stats.deleted,
    fullSyncs: stats.fullSyncs,
    lastWriteAt: stats.lastWriteAt,
    diffMs: { p50: pct(stats.diffMs, 50), p95: pct(stats.diffMs, 95), max: pct(stats.diffMs, 100), n: stats.diffMs.length },
    writeMs: { p50: pct(stats.writeMs, 50), p95: pct(stats.writeMs, 95), max: pct(stats.writeMs, 100), n: stats.writeMs.length },
    lastCheck,
    ...(feedOn() ? { feed: { version: latest ? versionOf(latest) : null, held } } : {}),
  };
}

/* ---------- the loop ---------- */

async function run(): Promise<void> {
  running = true;
  waitTimer = null;
  let current: Task | null = null;
  try {
    for (;;) {
      if (!ready) {
        const { applied } = await migrate(await getPool());
        if (applied.length) console.log(`db mirror: schema migrations applied: ${applied.join(", ")}`);
        ready = true;
      }
      if (hold && !confirmed) {
        current = tasks.shift() ?? null;
        if (!current) break;
        if (current.kind !== "confirm") {
          // The timer's checks keep saying it, at most once a quarter of an hour.
          if (Date.now() - holdSaidAt >= 14 * 60_000) sayHold();
          current.reject(new Held("The mirror is holding back: the state is missing rows Postgres holds. See `refusing`."));
          continue;
        }
        confirmed = true;
        needFull = true;
        fullWhy = "confirmed";
        tasks.unshift({ ...current, kind: "check" });
        current = null;
      }
      if (latest && needFull) {
        const done = await fullSync(loaded ?? latest);
        recovered();
        if (!done) continue;
        loaded = null;
        await pruneReplaced();
        continue;
      }
      if (latest && latest !== mirrored) {
        const done = await diffSync(latest);
        recovered();
        if (!done) continue;
        await pruneReplaced();
        if (feedOn()) await prune();
        continue;
      }
      current = tasks.shift() ?? null;
      if (!current) break;
      const t = current;
      if (t.kind === "resync") {
        fullWhy = "asked";
        await fullSync(mirrored ?? latest!);
      }
      const out = await check();
      current = null;
      recovered();
      t.resolve(out);
    }
    running = false;
  } catch (e) {
    running = false;
    if (current) current.reject(e);
    failed(e);
  }
}

function recovered() {
  if (failures) console.log(`db mirror: Postgres answered again after ${failures} failed tr${failures === 1 ? "y" : "ies"} (${Math.round((Date.now() - failingSince) / 1000)}s); caught up`);
  failures = 0;
  failingSince = 0;
  backoff = 0;
  lastError = "";
}

function failed(e: unknown) {
  const t = mirrorTiming();
  failures++;
  failingSince ||= Date.now();
  lastError = errCode(e);
  backoff = backoff ? Math.min(t.backoffMaxMs, backoff * 2) : Math.min(t.backoffMaxMs, t.backoffMs);
  if (!needFull && ready && Date.now() - failingSince >= t.resyncAfterMs) {
    needFull = true;
    fullWhy = "behind";
    console.error(`db mirror: behind for ${Math.round((Date.now() - failingSince) / 1000)}s; a full resync runs once Postgres answers`);
  }
  if (failures === 1 || Date.now() - loggedFailAt >= 60_000) {
    loggedFailAt = Date.now();
    console.error(`db mirror: a write failed (${lastError}), ${failures} in a row; retrying in ${Math.round(backoff)} ms. The JSON file is unaffected.`);
  }
  waitTimer = setTimeout(() => {
    waitTimer = null;
    kick();
  }, backoff);
  waitTimer.unref?.();
}

/* ---------- diffs ---------- */

function delta(t: { table: string; collection: string | null }, prev: Rows | undefined, rows: Map<string, RowVal>): Change | null {
  const ch: Change = { table: t.table, collection: t.collection, upserts: [], deletes: [] };
  for (const [id, r] of rows) {
    if (prev?.get(id) === r.hash) continue;
    ch.upserts.push([id, r.json ?? JSON.stringify(r.v), r.hash]);
  }
  if (prev) for (const id of prev.keys()) if (!rows.has(id)) ch.deletes.push(id);
  return ch.upserts.length || ch.deletes.length ? ch : null;
}
const hashes = (rows: Map<string, RowVal>): Rows => {
  const out: Rows = new Map();
  for (const [id, r] of rows) out.set(id, r.hash);
  return out;
};
/** Another process wrote to these tables since this one last did: what they hold is not known until a full resync. */
class OtherWriter extends Error {
  code = "another writer";
}
const valsOf = (rows: Map<string, RowVal>): { vals?: Map<string, unknown> } => (feedOn() ? { vals: new Map([...rows].map(([id, r]) => [id, r.v])) } : {});
function sayHold() {
  holdSaidAt = Date.now();
  console.error(holdLine(hold!));
}
/**
 * Refuse a pass. Kept in Postgres first, so a restart keeps refusing, and only then said: one that can't be written fails the pass,
 * which deleted nothing and is tried again until it is.
 */
async function refuse(client: PoolClient, h: Hold): Promise<void> {
  await client.query(`INSERT INTO mirror_meta (key, value) VALUES ('hold', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(h)]);
  hold = h;
  sayHold();
}
/** A collection's places after a change, and what the change must write for them (a change is made for a pure move). */
function placed(ch: Change | null, at: { table: string; collection: string | null }, rows: Map<string, RowVal>, prev: Snap | undefined): { ch: Change | null; pos?: Map<string, number> } {
  if (!feedOn()) return { ch };
  const { pos, moved } = places([...rows.keys()], prev?.pos);
  const written = new Set(ch?.upserts.map((u) => u[0]));
  const only = moved.filter((id) => !written.has(id));
  if (!ch && !only.length) return { ch, pos };
  return { ch: { ...(ch ?? { ...at, upserts: [], deletes: [] }), pos, moved: only }, pos };
}
const where = (t: Target) => ({ table: t.table, collection: t.shared ? t.key : null });

/** The newest state against the rows Postgres holds: only what changed, written in one transaction. */
async function diffSync(s: State): Promise<boolean> {
  stats.passes++;
  const feed = feedOn();
  // `s` is the newest state here (nothing was awaited since the loop read it), so a new number for it is the largest there is.
  if (feed && (versionOf(s) ?? 0) <= held) renumbered(s, numberState(s));
  const version = versionOf(s) ?? 0;
  const touched: Touched[] = [];
  const client = await (await getPool()).connect();
  let broken = false;
  try {
    let t0 = performance.now();
    let thread = 0;
    sliceAt = t0;
    const nextSnap = new Map(snap);
    const changes: Change[] = [];
    /** Written by lib/db/writes.ts already: named in the feed, not copied. */
    const theirs: Change[] = [];
    const mismatched = new Set<string>();
    for (const t of TARGETS) {
      const v = s[t.key];
      if (!fits(t, v)) mismatched.add(t.key);
      const prev = snap.get(t.key);
      if (prev && prev.src === v) continue;
      const rows = (fits(t, v) ? await rowsOf(t.kind, v, cache, async () => {
        thread += performance.now() - t0;
        await tick();
        t0 = performance.now();
      }) : null) ?? new Map<string, RowVal>();
      const ch = delta(where(t), prev?.rows, rows);
      const at = placed(ch, where(t), rows, prev);
      if (at.ch) (owned(t.key) ? theirs : changes).push(at.ch);
      if (ch && feed) touched.push(touchedOf(ch, t.key, false, (id) => prev?.vals?.get(id), (id) => rows.get(id)?.v));
      nextSnap.set(t.key, { src: v, rows: hashes(rows), ...valsOf(rows), pos: at.pos });
    }
    const kv = await kvRows(s, mismatched, cache);
    const kch = delta({ table: KV_TABLE, collection: null }, snap.get(KV)?.rows, kv);
    const kat = placed(kch, { table: KV_TABLE, collection: null }, kv, snap.get(KV));
    if (kat.ch) changes.push(kat.ch);
    if (kch && feed && !(kch.upserts.every((u) => COUNTERS.has(u[0])) && !kch.deletes.length)) touched.push(touchedOf(kch, KV, true, (id) => snap.get(KV)?.vals?.get(id), (id) => kv.get(id)?.v));
    nextSnap.set(KV, { src: null, rows: hashes(kv), ...valsOf(kv), pos: kat.pos });
    thread += performance.now() - t0;
    ring(stats.diffMs, thread);
    if (changes.some((ch) => ch.deletes.length >= 50)) {
      let total = 0;
      for (const v of snap.values()) total += v.rows.size;
      const h = commitHold(lostIn(changes, (name) => snap.get(name)?.rows.size ?? 0, s).lost, total);
      if (h) {
        await refuse(client, h);
        return false;
      }
    }
    if (changes.length || feed) {
      const w0 = performance.now();
      await client.query("BEGIN");
      for (const ch of changes) await apply(client, ch);
      await forgetReplaced(client, [...changes, ...theirs], goneMembers(mirrored, s));
      await writeMeta(client, nextSnap, version, s);
      if (feed) await writeCommit(client, version, touched);
      await client.query("COMMIT");
      ring(stats.writeMs, performance.now() - w0);
      stats.writes++;
      stats.lastWriteAt = new Date().toISOString();
    }
    snap = nextSnap;
    mirrored = s;
    if (feed) nowHeld(version);
    return true;
  } catch (e) {
    broken = true;
    await client.query("ROLLBACK").catch(() => {});
    if (e instanceof OtherWriter) {
      needFull = true;
      fullWhy = "another writer";
    }
    throw e;
  } finally {
    client.release(broken);
  }
}

async function apply(client: PoolClient, ch: Change): Promise<void> {
  const { batchRows } = mirrorTiming();
  for (let i = 0; i < ch.deletes.length; i += 1000) {
    const ids = ch.deletes.slice(i, i + 1000);
    if (ch.collection) await client.query(`DELETE FROM ${SHARED_TABLE} WHERE collection = $2 AND id = ANY($1::text[])`, [ids, ch.collection]);
    else await client.query(`DELETE FROM ${ch.table} WHERE id = ANY($1::text[])`, [ids]);
    stats.deleted += ids.length;
  }
  const feed = feedOn();
  // `body`: the record's JSON as the state has it (the document itself unless jsonb needed it wrapped); `pos`: its place.
  const [more, take, set] = feed ? [", body, pos", ", coalesce(x.b, x.doc), x.p", ", body = EXCLUDED.body, pos = EXCLUDED.pos"] : ["", "", ""];
  const cols = feed ? ", u.doc, u.b, u.p" : "";
  const from = (n: number) => (feed ? `unnest($1::text[], $2::text[], $3::text[], $${n}::text[], $${n + 1}::float8[]) AS u(id, doc, h, b, p)` : `unnest($1::text[], $2::text[], $3::text[]) AS u(id, doc, h)`);
  const sql = ch.collection
    ? `INSERT INTO ${SHARED_TABLE} (collection, id, doc, hash, doc_md5${more}) SELECT $4, x.id, x.d, x.h, md5(x.d::text)${take} FROM (SELECT u.id, u.doc::jsonb AS d, u.h${cols} FROM ${from(5)}) x
       ON CONFLICT (collection, id) DO UPDATE SET doc = EXCLUDED.doc, hash = EXCLUDED.hash, doc_md5 = EXCLUDED.doc_md5, updated_at = now()${set}`
    : `INSERT INTO ${ch.table} (id, doc, hash, doc_md5${more}) SELECT x.id, x.d, x.h, md5(x.d::text)${take} FROM (SELECT u.id, u.doc::jsonb AS d, u.h${cols} FROM ${from(4)}) x
       ON CONFLICT (id) DO UPDATE SET doc = EXCLUDED.doc, hash = EXCLUDED.hash, doc_md5 = EXCLUDED.doc_md5, updated_at = now()${set}`;
  let i = 0;
  while (i < ch.upserts.length) {
    // A statement takes up to batchRows rows and about 4 MB of documents.
    const ids: string[] = [];
    const docs: string[] = [];
    const hs: string[] = [];
    const bodies: (string | null)[] = [];
    const ps: (number | null)[] = [];
    let bytes = 0;
    while (i < ch.upserts.length && ids.length < batchRows && (bytes < 4_000_000 || !ids.length)) {
      const [id, json, h] = ch.upserts[i++];
      const doc = storable(json);
      ids.push(id);
      docs.push(doc);
      hs.push(h);
      if (feed) {
        bodies.push(doc === json ? null : json);
        ps.push(ch.pos?.get(id) ?? null);
      }
      bytes += doc.length;
    }
    await client.query(sql, [ids, docs, hs, ...(ch.collection ? [ch.collection] : []), ...(feed ? [bodies, ps] : [])]);
    stats.upserted += ids.length;
  }
  const moved = ch.moved ?? [];
  for (let k = 0; k < moved.length; k += 5000) {
    const ids = moved.slice(k, k + 5000);
    await client.query(`UPDATE ${ch.table} t SET pos = u.p FROM unnest($1::text[], $2::float8[]) AS u(id, p) WHERE t.id = u.id${ch.collection ? " AND t.collection = $3" : ""}`, [ids, ids.map((id) => ch.pos!.get(id)!), ...(ch.collection ? [ch.collection] : [])]);
  }
}

/* ---------- the change feed (lib/db/feed.ts reads it) ---------- */

/** The rows `changes` takes, as jsonb_to_recordset reads them. */
const RECORDS = `jsonb_to_recordset($1::jsonb) AS r(collection text, whole boolean, ids text[], deleted text[], members text[])`;
/** NOTIFY's payload: the version, the one before it and the collections (its limit is 8,000 bytes). */
const payload = (version: number, prev: number, names: string[]) => {
  const p = JSON.stringify({ v: version, prev, c: names });
  return p.length < 7000 ? p : JSON.stringify({ v: version, prev, c: [EVERYTHING] });
};

/** The version, what changed at it and the NOTIFY, in the transaction that writes the rows. Refused when another process wrote since. */
async function writeCommit(client: PoolClient, version: number, touched: Touched[]): Promise<void> {
  const r = await client.query<{ n: number }>(
    `WITH v AS (UPDATE mirror_version SET version = $2, updated_at = now() WHERE id = 1 AND version = $3 AND NOT syncing RETURNING 1),
       c AS (INSERT INTO commits (version, prev, kind) SELECT $2, $3, 'commit' FROM v),
       d AS (INSERT INTO changes (version, collection, whole, ids, deleted, members) SELECT $2, r.collection, r.whole, r.ids, r.deleted, r.members FROM v, ${RECORDS})
     SELECT (SELECT count(*) FROM v)::int AS n, pg_notify('merlin_changes', $4)::text`,
    [JSON.stringify(touched), version, held, payload(version, held, touched.map((t) => t.collection))],
  );
  if (r.rows[0]?.n !== 1) throw new OtherWriter("another process wrote to the mirror");
}

/** What Postgres holds before a full sync: its version, and whether every write since went through the feed. */
async function readHeld(client: PoolClient): Promise<{ version: number; top: number; gap: boolean } | null> {
  const r = await client.query<{ version: string; top: string; said: string | null }>(
    `SELECT m.version::text, greatest(m.version, (SELECT max(version) FROM changes))::text AS top, (SELECT value->>'v' FROM mirror_meta WHERE key = 'mirror') AS said FROM mirror_version m WHERE m.id = 1`,
  );
  const x = r.rows[0];
  // A write by a release without the feed (or with it off) leaves mirror_meta without this version: what it changed is not known.
  return x ? { version: Number(x.version), top: Number(x.top), gap: x.said !== x.version } : null;
}

/**
 * The rows a start's full sync is about to delete or write over, kept for REPLACED_DAYS as they were. A start whose file
 * is empty or older than Postgres (the volume lost, a backup put back) makes Postgres match the file: without this it
 * would erase the newest copy there is.
 */
const REPLACED_DAYS = 30;
async function keepReplaced(client: PoolClient, ch: Change, version: number): Promise<void> {
  const ids = [...ch.deletes, ...ch.upserts.map((u) => u[0])];
  if (!ids.length) return;
  // What an admin confirms, and what a start takes away.
  const name = ch.collection ?? TARGETS.find((t) => t.table === ch.table)?.key ?? KV;
  await client.query(`INSERT INTO replaced_rows (version, collection, id, doc${feedOn() ? ", body, pos" : ""}) SELECT $1, $2, id, doc${feedOn() ? ", body, pos" : ""} FROM ${ch.table} WHERE id = ANY($3::text[])${ch.collection ? " AND collection = $2" : ""}`, [version, name, ids]);
}

let replacedPrunedAt = 0;
let replacedThere: boolean | null = null;
const hasReplaced = async (client: { query: PoolClient["query"] }): Promise<boolean> => replacedThere === true || (replacedThere = (await client.query<{ t: string | null }>("SELECT to_regclass('replaced_rows')::text AS t")).rows[0].t !== null);
/** Kept rows past their days go, whatever flags are on: at the first pass, then once an hour. */
async function pruneReplaced(): Promise<void> {
  if (Date.now() - replacedPrunedAt < 60 * 60_000) return;
  replacedPrunedAt = Date.now();
  const pool = await getPool();
  if (await hasReplaced(pool as unknown as PoolClient)) await pool.query(`DELETE FROM replaced_rows WHERE at < now() - make_interval(days => $1)`, [REPLACED_DAYS]);
}

type Closed = Record<string, { purgedAt?: string }>;
/** Members whose personal data was deleted (lib/table.ts purgeMember). */
const purgedMembers = (s: State): string[] => Object.entries((s.closures ?? {}) as Closed).flatMap(([id, c]) => (c?.purgedAt ? [id] : []));
/** Members a change took away: deleted accounts, and purges marked since. */
function goneMembers(was: State | null, now: State): string[] {
  if (!was || (was.members === now.members && was.closures === now.closures)) return [];
  const left = new Set(((now.members ?? []) as { id: string }[]).map((m) => m?.id));
  const before = new Set(purgedMembers(was));
  return [...new Set([...((was.members ?? []) as { id: string }[]).map((m) => m?.id).filter((id) => id && !left.has(id)), ...purgedMembers(now).filter((id) => !before.has(id))])];
}
/**
 * Deleted means deleted from the kept rows too, in the same transaction: a row a commit removes (or a fact taken down, its
 * status "removed": Remove my name), and every trace of a member whose account was deleted. A singleton holds many
 * members: only theirs is cut out of it, and it goes whole if their id is still in it after.
 */
async function forgetReplaced(client: PoolClient, changes: Change[], members: string[]): Promise<void> {
  const rows = changes.flatMap((ch) => {
    const name = ch.collection ?? TARGETS.find((t) => t.table === ch.table)?.key ?? KV;
    if (name === KV) return [];
    return [...ch.deletes, ...ch.upserts.filter((u) => name === "values" && u[1].includes('"status":"removed"')).map((u) => u[0])].map((id) => [name, id]);
  });
  if ((!rows.length && !members.length) || !(await hasReplaced(client))) return;
  if (rows.length) await client.query(`DELETE FROM replaced_rows r USING unnest($1::text[], $2::text[]) AS g(collection, id) WHERE r.collection = g.collection AND r.id = g.id`, [rows.map((r) => r[0]), rows.map((r) => r[1])]);
  if (!members.length) return;
  const mail = (await client.query<{ e: string }>(`SELECT DISTINCT doc->>'email' AS e FROM replaced_rows WHERE collection = 'members' AND id = ANY($1::text[]) AND doc->>'email' <> ''`, [members])).rows.map((r) => r.e);
  // The id or address on its own, never as part of a longer one.
  const re = `(^|[^A-Za-z0-9_-])(${[...members, ...mail].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})($|[^A-Za-z0-9_-])`;
  await client.query(
    `UPDATE replaced_rows SET body = NULL, doc = coalesce((SELECT jsonb_object_agg(k, CASE jsonb_typeof(v)
         WHEN 'object' THEN v - $1::text[]
         WHEN 'array' THEN coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(v) x WHERE x::text !~* $2), '[]')
         ELSE v END) FROM jsonb_each(doc - $1::text[]) AS e(k, v)), '{}')
     WHERE collection = $3 AND jsonb_typeof(doc) = 'object' AND doc::text ~* $2`,
    [members, re, KV],
  );
  await client.query(`DELETE FROM replaced_rows WHERE id = ANY($1::text[]) OR doc::text ~* $2 OR (collection <> $3 AND id ~* $2)`, [members, re, KV]);
}

/** Members with a plan that Postgres holds and the state does not: they are inside one row (billing), so no row says it. */
async function paidLost(client: PoolClient, s: State): Promise<Lost | null> {
  const r = await client.query<{ k: string }>(`SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(doc->'members') = 'object' THEN doc->'members' ELSE '{}' END) AS k FROM ${KV_TABLE} WHERE id = 'billing'`);
  const now = ((s.billing as { members?: Record<string, unknown> } | undefined)?.members ?? {}) as Record<string, unknown>;
  const purged = new Set(purgedMembers(s));
  const missing = r.rows.filter((x) => !(x.k in now) && !purged.has(x.k)).length;
  return r.rows.length ? { collection: "billing members", missing, held: r.rows.length } : null;
}

/** Forget versions older than RN_DB_FEED_KEEP_HOURS, at most once an hour. */
async function prune(): Promise<void> {
  if (Date.now() - prunedAt < 60 * 60_000) return;
  prunedAt = Date.now();
  await pruneFeed();
}
export async function pruneFeed(keepHours = mirrorTiming().feedKeepHours): Promise<void> {
  await (await getPool()).query(
    `WITH h AS (SELECT max(version) AS v FROM commits WHERE at < now() - make_interval(secs => $1::float8 * 3600)),
       u AS (UPDATE mirror_version m SET horizon = greatest(m.horizon, h.v) FROM h WHERE m.id = 1 AND h.v IS NOT NULL),
       d AS (DELETE FROM changes USING h WHERE changes.version <= h.v)
     DELETE FROM commits USING h WHERE commits.version <= h.v`,
    [keepHours],
  );
}

async function writeMeta(client: PoolClient, s: Map<string, Snap>, version: number, state: State) {
  let rows = 0;
  for (const v of s.values()) rows += v.rows.size;
  await client.query(`INSERT INTO mirror_meta (key, value) VALUES ('mirror', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ rows, at: new Date().toISOString(), ...(feedOn() ? { v: String(version), layout: layoutOf(state) } : {}) })]);
}

/* ---------- whole-state passes: the full sync and the match check ---------- */

interface Logical {
  name: string;
  table: string;
  collection: string | null;
  src: unknown;
  rows: Map<string, RowVal>;
}
/** Every logical collection of the state, worked out from nothing kept (a fresh cache). */
async function allRows(s: State, c: HashCache): Promise<Logical[]> {
  sliceAt = performance.now();
  const out: Logical[] = [];
  const mismatched = new Set<string>();
  for (const t of TARGETS) {
    const v = s[t.key];
    if (!fits(t, v)) mismatched.add(t.key);
    const rows = (fits(t, v) ? await rowsOf(t.kind, v, c, tick) : null) ?? new Map<string, RowVal>();
    out.push({ name: t.key, ...where(t), src: v, rows });
    await tick();
  }
  out.push({ name: KV, table: KV_TABLE, collection: null, src: null, rows: await kvRows(s, mismatched, c) });
  return out;
}

type Agg = { n: number; x: string; bad: number };
/** Each collection's count, set hash and altered documents, as Postgres has them (keyed like Logical.name; state_rows by collection). */
async function dbAggs(client: PoolClient): Promise<{ own: Map<string, Agg>; shared: Map<string, Agg> }> {
  const own = new Map<string, Agg>();
  const agg = `count(*)::int AS n, ${SET_HASH_SQL} AS x, (count(*) FILTER (WHERE doc_md5 <> md5(doc::text)))::int AS bad`;
  for (const t of TARGETS) {
    if (t.shared || own.has(t.table)) continue;
    const r = await client.query<Agg>(`SELECT ${agg} FROM ${t.table}`);
    own.set(t.table, r.rows[0]);
  }
  own.set(KV_TABLE, (await client.query<Agg>(`SELECT ${agg} FROM ${KV_TABLE}`)).rows[0]);
  const shared = new Map<string, Agg>();
  for (const r of (await client.query<Agg & { collection: string }>(`SELECT collection, ${agg} FROM ${SHARED_TABLE} GROUP BY collection`)).rows) shared.set(r.collection, r);
  return { own, shared };
}

/**
 * With the feed on, after a full sync's writes: every row has its text and its place (rows from before migration 4 get them
 * here, once), and `next` knows the places.
 */
async function tidy(client: PoolClient, all: Logical[], next: Map<string, Snap>): Promise<void> {
  for (const l of all) {
    if (owned(l.name)) continue;
    const at = l.collection ? "WHERE collection = $1" : "";
    const had = (await client.query<{ id: string; pos: number | null; bare: boolean }>(`SELECT id, pos, body IS NULL AS bare FROM ${l.table} ${at}`, l.collection ? [l.collection] : [])).rows;
    const { pos, moved } = places([...l.rows.keys()], new Map(had.flatMap((r) => (r.pos === null ? [] : [[r.id, r.pos] as [string, number]]))));
    next.get(l.name)!.pos = pos;
    if (moved.length) await apply(client, { table: l.table, collection: l.collection, upserts: [], deletes: [], pos, moved });
    const bare = had.filter((r) => r.bare).map((r) => r.id);
    for (let i = 0; i < bare.length; ) {
      const ids: string[] = [];
      const bodies: string[] = [];
      for (let bytes = 0; i < bare.length && ids.length < 1000 && bytes < 4_000_000; i++) {
        const r = l.rows.get(bare[i]);
        if (!r) continue;
        ids.push(bare[i]);
        bodies.push(r.json ?? JSON.stringify(r.v));
        bytes += bodies.at(-1)!.length;
      }
      if (ids.length) await client.query(`UPDATE ${l.table} t SET body = u.b FROM unnest($1::text[], $2::text[]) AS u(id, b) WHERE t.id = u.id${l.collection ? " AND t.collection = $3" : ""}`, [ids, bodies, ...(l.collection ? [l.collection] : [])]);
      await tick();
    }
  }
}
/** Collections whose rows stand in another order in Postgres, or have no text kept: the match check says so (with the feed on). */
async function untidy(client: PoolClient, all: Logical[]): Promise<Mismatch[]> {
  const out: Mismatch[] = [];
  const sql = `md5(coalesce(string_agg(id, ',' ORDER BY pos), '')) AS o, (count(*) FILTER (WHERE body IS NULL OR pos IS NULL))::int AS bare`;
  const shared = new Map((await client.query<{ collection: string; o: string; bare: number }>(`SELECT collection, ${sql} FROM ${SHARED_TABLE} GROUP BY collection`)).rows.map((r) => [r.collection, r]));
  for (const l of all) {
    if (owned(l.name)) continue;
    const r = l.collection ? shared.get(l.collection) : (await client.query<{ o: string; bare: number }>(`SELECT ${sql} FROM ${l.table}`)).rows[0];
    if (!r) continue;
    const o = createHash("md5").update([...l.rows.keys()].join(",")).digest("hex");
    if (r.o !== o || r.bare) out.push({ collection: l.name, table: l.table, memory: l.rows.size, db: l.rows.size, altered: r.bare, hashDiffers: false, order: r.o !== o });
  }
  return out;
}

/** Where memory and Postgres differ, per collection (counts and names only). */
function compare(all: Logical[], db: { own: Map<string, Agg>; shared: Map<string, Agg> }): Mismatch[] {
  const out: Mismatch[] = [];
  const none: Agg = { n: 0, x: "0", bad: 0 };
  for (const l of all) {
    const d = (l.collection ? db.shared.get(l.collection) : db.own.get(l.table)) ?? none;
    const x = setHash([...l.rows].map(([id, r]) => [id, r.hash] as [string, string])).toString();
    if (d.n !== l.rows.size || d.x !== x || d.bad) out.push({ collection: l.name, table: l.table, memory: l.rows.size, db: d.n, altered: d.bad, hashDiffers: d.x !== x });
  }
  // Rows of a collection the state no longer has.
  const known = new Set(all.filter((l) => l.collection).map((l) => l.collection!));
  for (const [c, d] of db.shared) if (!known.has(c) && d.n) out.push({ collection: c, table: SHARED_TABLE, memory: 0, db: d.n, altered: d.bad, hashDiffers: true });
  return out;
}

/** The collections that differ, for the log: names and counts only, never an id or a value. */
export function offList(off: Mismatch[]): string {
  return off
    .map((m) => `${m.collection} (memory ${m.memory}, Postgres ${m.db}${m.altered ? `, ${m.altered} altered` : ""}${m.memory === m.db && m.hashDiffers ? ", same count, rows differ" : ""}${m.order ? ", order differs" : ""})`)
    .join(", ");
}
/**
 * What a full resync wrote, per collection, for the log: rows written (new or changed) and rows removed (Postgres held
 * them and the state does not: on a start, rows removed on load, or changes that never reached the JSON file). Counts
 * and collection names only.
 */
export function writtenList(changes: Change[], all: { name: string; table: string; collection: string | null }[]): string {
  const out: string[] = [];
  for (const ch of changes) {
    const name = all.find((x) => x.table === ch.table && x.collection === ch.collection)?.name ?? ch.collection ?? ch.table;
    const parts: string[] = [];
    if (ch.upserts.length) parts.push(`${ch.upserts.length} written`);
    if (ch.deletes.length) parts.push(`${ch.deletes.length} removed`);
    if (parts.length) out.push(`${name} ${parts.join(", ")}`);
  }
  return out.join("; ") || "nothing";
}

/**
 * Make Postgres hold exactly `s`: compare each collection first, read back only the ones that differ, and write what is
 * missing, changed or altered and delete what is extra, in transactions of about 5,000 rows (progress logged).
 */
async function fullSync(from: State): Promise<boolean> {
  stats.passes++;
  const why = fullWhy;
  const pool = await getPool();
  const feed = feedOn();
  let s = from;
  let was: Awaited<ReturnType<typeof readHeld>> = null;
  if (feed) {
    const c0 = await pool.connect();
    let bad = false;
    try {
      was = await readHeld(c0);
    } catch (e) {
      bad = true;
      throw e;
    } finally {
      c0.release(bad);
    }
    // Postgres holds this version or a later one already (a repair, or a volume put back from an older copy): what is
    // written now needs a number of its own, larger than any, so it is the newest state that is written.
    if ((versionOf(s) ?? 0) <= (was?.top ?? 0)) {
      raiseVersion(was?.top ?? 0);
      s = latest ?? from;
      renumbered(s, numberState(s));
    }
  }
  const version = versionOf(s) ?? 0;
  const c: HashCache = new WeakMap();
  const all = await allRows(s, c);
  const total = all.reduce((n, l) => n + l.rows.size, 0);
  const client = await pool.connect();
  let broken = false;
  try {
    const db = await dbAggs(client);
    let dbRows = 0;
    for (const a of db.own.values()) dbRows += a.n;
    for (const a of db.shared.values()) dbRows += a.n;
    const off = compare(all, db).filter((m) => !owned(m.collection));
    const offNames = new Set(off.map((m) => m.collection));
    const backfill = dbRows === 0;
    if (!off.length) console.log(`db mirror: Postgres already matches the state (${total} rows); nothing to copy`);
    else console.log(`db mirror: ${backfill ? "backfill" : `full resync (${why})`}: ${total} rows in memory, ${dbRows} in Postgres, ${off.length} collection(s) to fix${backfill ? "" : `: ${offList(off)}`}`);
    const changes: Change[] = [];
    for (const l of all) {
      if (!offNames.has(l.name)) continue;
      const prev: Rows = new Map();
      const q = l.collection
        ? await client.query<{ id: string; hash: string; ok: boolean }>(`SELECT id, hash, doc_md5 = md5(doc::text) AS ok FROM ${SHARED_TABLE} WHERE collection = $1`, [l.collection])
        : await client.query<{ id: string; hash: string; ok: boolean }>(`SELECT id, hash, doc_md5 = md5(doc::text) AS ok FROM ${l.table}`);
      // An altered document is written again, whatever its hash says.
      for (const r of q.rows) prev.set(r.id, r.ok ? r.hash : "");
      const ch = delta({ table: l.table, collection: l.collection }, prev, l.rows);
      if (ch) changes.push(ch);
      await tick();
    }
    for (const m of off) if (m.table === SHARED_TABLE && !all.some((l) => l.collection === m.collection)) changes.push({ table: SHARED_TABLE, collection: m.collection, upserts: [], deletes: (await client.query<{ id: string }>(`SELECT id FROM ${SHARED_TABLE} WHERE collection = $1`, [m.collection])).rows.map((r) => r.id) });
    // The guard: a state that lost what Postgres holds never deletes it (lib/db/guard.ts).
    const heldBefore = (await client.query<{ value: Hold }>(`SELECT value FROM mirror_meta WHERE key = 'hold'`)).rows[0]?.value ?? null;
    if (!confirmed) {
      const names = new Map(all.map((l) => [l.name, l.collection ? db.shared.get(l.collection)?.n : db.own.get(l.table)?.n]));
      const h = startHold({ ...lostIn(changes, (name) => names.get(name) ?? db.shared.get(name)?.n ?? 0, s), total: dbRows, origin, before: heldBefore, paid: await paidLost(client, s) });
      if (h) {
        await refuse(client, h);
        return false;
      }
    }
    // What a start or a confirmed loss takes away is kept for 30 days (replaced_rows), whatever flags are on: in the transaction that
    // takes it away, so a row that can't be kept is not deleted.
    const keep = !backfill && (confirmed || why === "start");
    if (keep) for (const q of replacedSchema()) await client.query(q);
    // In transactions of about 5,000 rows: a long copy keeps what it wrote if it is cut off (and starts over from the compare).
    const toWrite = changes.reduce((n, ch) => n + ch.upserts.length + ch.deletes.length, 0);
    let done = 0;
    let inTx = 0;
    let lastLog = 0;
    const nextSnap = new Map<string, Snap>(all.map((l) => [l.name, { src: l.src, rows: hashes(l.rows), ...valsOf(l.rows) }]));
    const w0 = performance.now();
    const startedAt = Date.now();
    await client.query("BEGIN");
    // RN_DB_WRITES off again: the file is right for every collection from here, and the next time it is on starts from the file.
    if (!writesOn() && (await client.query<{ t: string | null }>("SELECT to_regclass('doc_truth')::text AS t")).rows[0].t) await client.query("UPDATE doc_truth SET state = 'off', at = now() WHERE state <> 'off'");
    // Written in parts: until the last one Postgres holds no version whole, and each collection's part of the feed goes in with its first rows.
    if (feed && toWrite) await client.query(`INSERT INTO mirror_version (id, version, syncing) VALUES (1, 0, true) ON CONFLICT (id) DO UPDATE SET syncing = true`);
    for (const ch of changes) {
      if (feed) {
        const name = ch.collection ?? all.find((l) => l.table === ch.table)?.name ?? ch.table;
        const n = ch.upserts.length + ch.deletes.length;
        const rec = n > NAMED_ROWS ? { collection: name, whole: true, ids: null, deleted: null, members: null } : { collection: name, whole: false, ids: ch.upserts.map((u) => u[0]), deleted: ch.deletes, members: null };
        await client.query(`INSERT INTO changes (version, collection, whole, ids, deleted, members) SELECT $2, r.collection, r.whole, r.ids, r.deleted, r.members FROM ${RECORDS}`, [JSON.stringify([rec]), version]);
      }
      for (let i = 0; i < Math.max(ch.upserts.length, ch.deletes.length); i += 1000) {
        const part: Change = { ...ch, upserts: ch.upserts.slice(i, i + 1000), deletes: ch.deletes.slice(i, i + 1000) };
        // Without versions (the feed off) the time names the batch, for the restore's --undo.
        if (keep) await keepReplaced(client, part, version || startedAt);
        await apply(client, part);
        const n = part.upserts.length + part.deletes.length;
        done += n;
        inTx += n;
        if (inTx >= 5000) {
          await client.query("COMMIT");
          await client.query("BEGIN");
          inTx = 0;
        }
        if (toWrite >= 5000 && (done - lastLog >= 10_000 || done === toWrite)) {
          lastLog = done;
          console.log(`db mirror: ${backfill ? "backfill" : "resync"} ${done}/${toWrite} rows`);
        }
        await tick();
      }
    }
    if (feed) await tidy(client, all, nextSnap);
    // A fact taken down whose own pass never ran (the process was killed): what it said is not kept either.
    await forgetReplaced(client, confirmed ? [] : changes.map((ch) => ({ ...ch, deletes: [] })), purgedMembers(s));
    await writeMeta(client, nextSnap, version, s);
    if (heldBefore) await client.query(`DELETE FROM mirror_meta WHERE key = 'hold'`);
    if (feed) {
      const prev = was?.version ?? 0;
      if (!was || was.gap) await client.query(`INSERT INTO changes (version, collection, whole) VALUES ($1, $2, true)`, [version, EVERYTHING]);
      await client.query(
        `WITH v AS (INSERT INTO mirror_version (id, version) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, syncing = false, updated_at = now()),
           c AS (INSERT INTO commits (version, prev, kind) VALUES ($1, $2, $3))
         SELECT pg_notify('merlin_changes', $4)::text`,
        [version, prev, backfill ? "backfill" : why, payload(version, prev, !was || was.gap ? [EVERYTHING] : [...offNames])],
      );
    }
    await client.query("COMMIT");
    if (changes.length) {
      ring(stats.writeMs, performance.now() - w0);
      stats.writes++;
      stats.lastWriteAt = new Date().toISOString();
    }
    if (off.length) console.log(`db mirror: ${backfill ? "backfill" : "full resync"} done: ${toWrite} rows written (${Math.round(performance.now() - w0)} ms)${backfill ? "" : `: ${writtenList(changes, all)}`}`);
    stats.fullSyncs++;
    await settleOrigin();
    snap = nextSnap;
    cache = c;
    mirrored = s;
    needFull = false;
    fullWhy = "start";
    origin = "file";
    if (hold) console.log(`db mirror: the loss of ${hold.missing} rows was confirmed; what Postgres held is kept aside for ${REPLACED_DAYS} days (replaced_rows)`);
    else if (heldBefore) console.log("db mirror: the state holds what Postgres holds again; copying goes on");
    hold = null;
    confirmed = false;
    if (feed) nowHeld(version);
    return true;
  } catch (e) {
    broken = true;
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release(broken);
  }
}

/** Memory (the state Postgres should hold, worked out again from nothing kept) against Postgres. */
async function check(): Promise<CheckResult> {
  const t0 = performance.now();
  const s = mirrored!;
  const all = await allRows(s, new WeakMap());
  const client = await (await getPool()).connect();
  let broken = false;
  try {
    const off = compare(all, await dbAggs(client)).filter((m) => !owned(m.collection));
    // The documents Postgres is written first (lib/db/writes.ts): never repaired from here, only said.
    const docs = (await verify(() => latest!)).map((d) => ({ collection: d.key, table: "", memory: d.memory, db: d.db, altered: d.differ, hashDiffers: true }));
    if (docs.length) console.error(`db writes: ${offList(docs)} differ between memory and Postgres`);
    if (feedOn() && !off.length) off.push(...(await untidy(client, all)));
    const rows = all.reduce((n, l) => n + l.rows.size, 0);
    const res: CheckResult = { match: !off.length && !docs.length, at: new Date().toISOString(), ms: Math.round(performance.now() - t0), collections: all.length, rows, mismatched: [...off, ...docs] };
    lastCheck = res;
    if (res.match) console.log(`db mirror: match (${rows} rows in ${all.length} collections, ${res.ms} ms)`);
    else if (off.length) {
      console.error(`db mirror: MISMATCH in ${off.length} collection(s): ${offList(off)}`);
      if (mirrorTiming().repair) {
        needFull = true;
        fullWhy = "repair";
        console.error("db mirror: repairing with a full resync");
        kick();
      }
    }
    return res;
  } catch (e) {
    broken = true;
    throw e;
  } finally {
    client.release(broken);
  }
}
