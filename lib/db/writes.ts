/**
 * Step 4 of the write flip (lib/db/README.md "Writes"): each member's follows, profile, pipeline and bell written to Postgres
 * first, as rows of their own with a version check, and the JSON file still written with every change. RN_DB_WRITES, off by
 * default, names them (the words of RN_DB_READS: follows, profile, pipeline, notifications, or all).
 *
 * With it on, lib/table.ts hands each batch of changes here before it is served. In one transaction:
 *   - every document the batch changed is updated only where its row still has the version (`rev`) this process read. Another
 *     process changed one meanwhile: nothing is written, the newer documents are read, and the batch runs again on them, so
 *     neither edit is lost;
 *   - the whole change, credits and everything else in it included, goes to `journal` as a patch, so a process that ends before
 *     the file is written loses no part of it, and never keeps half of one.
 * Then the state is served, the file written, and only then is the member answered: an answered change is in both, which is
 * why switching this off loses nothing.
 *
 * Postgres silent: members are not stopped. The change goes to the file alone, marked in the state itself (`writes`: loose,
 * and the documents it changed with what they were), and once Postgres answers those go up by the same check. A document
 * changed on both sides meanwhile keeps Postgres's, and the other copy goes to replaced_rows; it is counted and said.
 *
 * Kept current: each change names its documents on a channel as it commits (NOTIFY merlin_docs), and every other process reads
 * those again and serves them, within a moment. A process that lost the line, or heard "many", compares every version instead.
 *
 * Which side is right at a start: `doc_truth` in Postgres and `writes` in the file. On and never switched off since: Postgres
 * (plus the journal of the run the file came from). Otherwise the file, and Postgres is made to match it, unless the file
 * lost what Postgres holds (the guard's limits): then this stays off for the run and says so.
 */
import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { sha, storable } from "./collections";
import { feedOn } from "./env";
import { unsettled } from "./origin";
import { parseOwn } from "../ownKeys";

type Env = Record<string, string | undefined>;
type Obj = Record<string, unknown>;
/** By question word: the state's key, its table, and its name in state_rows. */
const DOCS = { follows: ["follows", "follows", null], profile: ["profiles", "profiles", null], pipeline: ["pipeline", "pipeline", null], notifications: ["inbox", "state_rows", "inbox"] } as const;
const words = (env: Env) => (env.RN_DB_WRITES ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
/** The state's keys Postgres owns. Empty: off. Needs the mirror (RN_DB_MIRROR=1); turns the change feed on by itself (lib/db/env.ts). */
export function ownedKeys(env: Env = process.env): string[] {
  const w = words(env);
  if (!w.length || w.includes("off") || env.RN_COW === "0" || !feedOn(env)) return [];
  return Object.entries(DOCS).flatMap(([k, [key]]) => (w.includes("all") || w.includes(k) ? [key] : []));
}
export const writesOn = (env: Env = process.env): boolean => ownedKeys(env).length > 0;
/** Postgres owns this collection now: the mirror leaves it alone. */
export const owned = (key: string): boolean => st.mode !== "refused" && ownedKeys().includes(key);
const placeOf = (key: string) => Object.values(DOCS).find((d) => d[0] === key)!;

/** Migration 6. */
export const schemaWrites = (): string[] => [
  `CREATE SEQUENCE IF NOT EXISTS doc_rev`,
  ...["follows", "profiles", "pipeline", "state_rows"].map((t) => `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS rev bigint`),
  `CREATE TABLE IF NOT EXISTS doc_truth (name text PRIMARY KEY, state text NOT NULL, at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS journal (run text NOT NULL, seq bigint NOT NULL, patch text NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (run, seq))`,
];

/** State.writes: where the file stands. */
export interface WritesMark {
  /** The process that wrote it, and the last journal entry it holds. */
  run?: string;
  seq?: number;
  /** Changes since that are in no journal (Postgres silent, or saved as the process ended), and the documents they changed: "<key>|<id>" -> its hash before ("" for none). */
  loose?: number;
  dirty?: Record<string, string>;
  /** Changed since with RN_DB_WRITES off: the file is right. */
  off?: true;
}
export type WState = Obj & { writes?: WritesMark };

/* ---------- a change as a patch ---------- */

type Part = ["v", unknown] | ["x"] | ["r", [string, unknown][], string[]] | ["a", number, number, unknown[]];
export type Patch = Record<string, Part>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** What turns `a` into `b`, by identity (a committed object never changes in place, lib/cow.ts). `keys`: the parts touched; null for all. */
export function patchOf(a: Obj, b: Obj, keys: Iterable<string> | null): Patch {
  const out: Patch = {};
  for (const k of keys ?? new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [x, y] = [a[k], b[k]];
    if (x === y || k === "writes") continue;
    if (y === undefined) out[k] = ["x"];
    else if (Array.isArray(x) && Array.isArray(y)) {
      let s = 0;
      while (s < x.length && s < y.length && x[s] === y[s]) s++;
      let e = 0;
      while (e < x.length - s && e < y.length - s && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
      out[k] = ["a", s, x.length - s - e, y.slice(s, y.length - e)];
    } else if (isObj(x) && isObj(y)) {
      const set: [string, unknown][] = [];
      const del: string[] = [];
      for (const i of Object.keys(y)) if (x[i] !== y[i]) y[i] === undefined ? del.push(i) : set.push([i, y[i]]);
      for (const i of Object.keys(x)) if (!(i in y)) del.push(i);
      out[k] = ["r", set, del];
    } else out[k] = ["v", y];
  }
  return out;
}
export function applyPatch(s: Obj, p: Patch): Obj {
  const out = { ...s };
  for (const [k, part] of Object.entries(p)) {
    if (part[0] === "x") delete out[k];
    else if (part[0] === "v") out[k] = part[1];
    else if (part[0] === "a") {
      const xs = [...((out[k] as unknown[]) ?? [])];
      // Not splice(...items): a long list would not fit in one call's arguments.
      out[k] = xs.slice(0, part[1]).concat(part[3], xs.slice(part[1] + part[2]));
    } else {
      const o: Obj = { ...((out[k] as Obj) ?? {}) };
      for (const i of part[2]) delete o[i];
      for (const [i, v] of part[1]) Object.defineProperty(o, i, { value: v, writable: true, enumerable: true, configurable: true });
      out[k] = o;
    }
  }
  return out;
}

/* ---------- this process's part ---------- */

interface Row {
  id: string;
  hash: string;
  rev: string | null;
  text: string;
}
interface Shared {
  mode: "off" | "up" | "down" | "refused";
  run: string;
  /** Each document's row version, by "<key>|<id>". */
  revs: Map<string, string>;
  /** The documents Postgres held when this process last read them all: their hashes. Null: never read. */
  base: Map<string, string> | null;
  /** The run the file came from, until its journal can go. */
  before: string | null;
  tryAt: number;
  failing: number;
  savedSeq: number;
  /** Documents another process changed, still to be read here; "*": compare them all. */
  behind: Set<string>;
  listening: boolean;
  counts: { commits: number; documents: number; conflicts: number; loose: number; asides: number; replayed: number; heard: number };
  saidAt: number;
}
const g = globalThis as { __merlinWrites?: Shared };
const st: Shared = (g.__merlinWrites ??= { mode: "off", run: "", revs: new Map(), base: null, before: null, tryAt: 0, failing: 0, savedSeq: 0, behind: new Set(), listening: false, counts: { commits: 0, documents: 0, conflicts: 0, loose: 0, asides: 0, replayed: 0, heard: 0 }, saidAt: 0 });
export const writesStatus = () => (writesOn() ? { owned: ownedKeys(), mode: st.mode, ...st.counts } : null);

const hashOf = (v: unknown) => (v === undefined ? "" : sha(JSON.stringify(v)));
const RETRY_MS = 2_000;
let kick: () => void = () => {};
/** lib/table.ts: an empty change, so the queue comes round and `ready` settles what is waiting. */
export const setKick = (fn: () => void) => void (kick = fn);
function wentDown(e: unknown) {
  if (st.mode === "up") st.mode = "down";
  st.failing++;
  const wait = Math.min(60_000, RETRY_MS * st.failing);
  st.tryAt = Date.now() + wait;
  clearTimeout(retry);
  retry = setTimeout(() => kick(), wait + 50);
  retry.unref?.();
  if (Date.now() - st.saidAt < 60_000) return;
  st.saidAt = Date.now();
  const code = (e as { code?: unknown })?.code;
  console.error(`db writes: Postgres did not take a change (${typeof code === "string" ? code : /timeout/i.test(e instanceof Error ? e.message : "") ? "timeout" : "error"}); changes go to the JSON file alone until it answers`);
}
async function pool(): Promise<Pool> {
  const [{ getWritePool }, { migrate }] = await Promise.all([import("./pool"), import("./migrate")]);
  const p = await getWritePool();
  if (!migrated.has(p)) {
    await migrate(p);
    migrated.add(p);
  }
  return p;
}
const migrated = new WeakSet<Pool>();
async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await (await pool()).connect();
  let broken = false;
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    broken = !(e instanceof Stop) && !(e as { code?: string })?.code?.startsWith?.("40");
    await c.query("ROLLBACK").catch(() => (broken = true));
    throw e;
  } finally {
    c.release(broken);
  }
}
class Stop extends Error {}

const FROM = `unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS u(id, doc, h, b)`;
const parts = (docs: { id: string; v: unknown }[]) => {
  const texts = docs.map((d) => JSON.stringify(d.v));
  const kept = texts.map(storable);
  return [docs.map((d) => d.id), kept, texts.map(sha), texts.map((t, i) => (t === kept[i] ? null : t))];
};
const where = (coll: string | null) => (coll ? ` AND t.collection = '${coll}'` : "");
/** Write documents whatever their version (a start, or a check made by hash). */
async function put(c: PoolClient, key: string, docs: { id: string; v: unknown }[], drop: string[]): Promise<void> {
  const [, table, coll] = placeOf(key);
  for (let i = 0; i < drop.length; i += 1000) await c.query(`DELETE FROM ${table} t WHERE t.id = ANY($1::text[])${where(coll)}`, [drop.slice(i, i + 1000)]);
  for (let i = 0; i < docs.length; i += 200)
    await c.query(
      `INSERT INTO ${table} (${coll ? "collection, " : ""}id, doc, hash, doc_md5, body, pos, rev)
       SELECT ${coll ? `'${coll}', ` : ""}u.id, u.doc::jsonb, u.h, md5(u.doc::jsonb::text), coalesce(u.b, u.doc), (SELECT coalesce(max(t.pos), 0) FROM ${table} t WHERE true${where(coll)}) + 1024 * row_number() OVER (), nextval('doc_rev') FROM ${FROM}
       ON CONFLICT (${coll ? "collection, " : ""}id) DO UPDATE SET doc = EXCLUDED.doc, hash = EXCLUDED.hash, doc_md5 = EXCLUDED.doc_md5, body = EXCLUDED.body, rev = EXCLUDED.rev, updated_at = now()`,
      parts(docs.slice(i, i + 200)),
    );
}
/** Every document of a collection, in its place (`ids`: only these). */
async function rowsOf(c: { query: PoolClient["query"] }, key: string, ids?: string[]): Promise<Row[]> {
  const [, table, coll] = placeOf(key);
  const r = await c.query<{ id: string; hash: string; rev: string | null; body: string | null; doc: string }>(
    `SELECT t.id, t.hash, t.rev::text, t.body, CASE WHEN t.body IS NULL THEN t.doc::text END AS doc FROM ${table} t WHERE ${ids ? "t.id = ANY($1::text[])" : "true"}${where(coll)} ORDER BY t.pos NULLS LAST, t.id`,
    ids ? [ids] : [],
  );
  return r.rows.map((x) => {
    let text = x.body;
    if (text === null) {
      const d = parseOwn(x.doc) as { $json?: unknown } | null;
      text = d && typeof d === "object" && typeof d.$json === "string" ? d.$json : x.doc;
    }
    // Compared with memory by what the text hashes to, never by a stored hash of another text of the same document.
    return { id: x.id, hash: sha(text), rev: x.rev, text };
  });
}
const inOrder = (m: Obj | undefined) => (m ?? {}) as Obj;

let retry: ReturnType<typeof setTimeout> | undefined;

/* ---------- a start ---------- */

/**
 * The file as read, before anything else looks at it: the journal of its run on top, then Postgres's documents where Postgres
 * is right. Postgres silent: the file as it is, and the documents are settled once it answers. Never throws.
 */
export async function boot(raw: WState): Promise<WState> {
  Object.assign(st, { mode: "down", revs: new Map(), base: null, before: raw.writes?.run ?? null, tryAt: 0, failing: 0 });
  if (!writesOn()) return st.mode = "off", raw;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = bootNow(raw);
    work.catch(() => {});
    return await Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("timeout")), 15_000)))]);
  } catch (e) {
    wentDown(e);
    return raw;
  } finally {
    clearTimeout(timer);
  }
}
async function bootNow(raw: WState): Promise<WState> {
  const p = await pool();
  let s = raw;
  const mark = raw.writes;
  if (mark?.run && !mark.loose && !mark.off) {
    const js = (await p.query<{ seq: string; patch: string }>("SELECT seq::text, patch FROM journal WHERE run = $1 AND seq > $2 ORDER BY seq", [mark.run, mark.seq ?? 0])).rows;
    let seq = mark.seq ?? 0;
    for (const j of js) {
      if (Number(j.seq) !== seq + 1) break;
      seq++;
      s = applyPatch(s, parseOwn(j.patch) as Patch);
    }
    if (seq !== (mark.seq ?? 0)) {
      st.counts.replayed += seq - (mark.seq ?? 0);
      console.log(`db writes: ${seq - (mark.seq ?? 0)} change(s) the JSON file had not reached were read from Postgres`);
      s = { ...s, writes: { ...mark, seq } };
    }
  }
  const truth = await truths(p);
  const base = new Map<string, string>();
  for (const key of ownedKeys()) {
    if (truth.get(key) !== "on" || mark?.off) continue;
    const rows = await rowsOf(p, key);
    const had = inOrder(s[key] as Obj);
    const docs: Obj = {};
    for (const r of rows) {
      const k = `${key}|${r.id}`;
      base.set(k, r.hash);
      const mine = mark?.dirty?.[k] !== undefined;
      if (mine && !(r.id in had)) continue;
      Object.defineProperty(docs, r.id, { value: mine || hashOf(had[r.id]) === r.hash ? had[r.id] : parseOwn(r.text), writable: true, enumerable: true, configurable: true });
    }
    for (const id of Object.keys(had)) if (!(id in docs) && mark?.dirty?.[`${key}|${id}`] !== undefined) docs[id] = had[id];
    s = { ...s, [key]: docs };
  }
  st.base = base;
  // Changed since the file was counted (lib/views/version.ts): a stored answer for its version must not pass for this one.
  if (s !== raw && "rev" in s) {
    s = { ...s };
    delete (s as Obj).rev;
  }
  return s;
}
const truths = async (c: { query: PoolClient["query"] }) => new Map((await c.query<{ name: string; state: string }>("SELECT name, state FROM doc_truth")).rows.map((r) => [r.name, r.state]));

/* ---------- before each batch ---------- */

/**
 * Settle the documents between the state and Postgres when that is due (a start, or Postgres back after an outage). Returns the
 * state to serve and put on the disk, after which `settled` must be called; null when there is nothing to do.
 */
export async function ready(s: WState): Promise<{ state: WState; touched: Set<string>; heard?: true } | null> {
  if (st.mode === "refused" || Date.now() < st.tryAt) return null;
  try {
    if (st.mode === "up") return st.behind.size ? await refresh(s) : null;
    return await settle(s);
  } catch (e) {
    if (e instanceof Stop) {
      st.mode = "refused";
      console.error(`db writes: OFF for this run: ${e.message}. The JSON file goes on as before`);
      return null;
    }
    wentDown(e);
    return null;
  }
}
async function settle(s: WState): Promise<{ state: WState; touched: Set<string> }> {
  const mark = s.writes ?? {};
  const dirty = mark.dirty ?? {};
  const revs = new Map<string, string>();
  const news: { key: string; id: string; text: string | null }[] = [];
  let asides = 0;
  let sent = 0;
  await tx(async (c) => {
    asides = sent = 0;
    news.length = 0;
    revs.clear();
    await c.query("SELECT pg_advisory_xact_lock(hashtext('merlin-doc-truth'))");
    // At a start only. The mirror is holding back, or has not judged a backup or an empty start yet: what Postgres has may be
    // the only newer copy (lib/db/guard.ts). Once settled in this run every document goes by its own version, so a hold (over
    // another process's rows, say) no longer says anything about them.
    if (!st.run && (await unsettled())) throw Object.assign(new Error("held"), { code: "the mirror has not judged this state yet" });
    if (!st.run && (await c.query("SELECT 1 FROM mirror_meta WHERE key = 'hold'")).rows.length) throw Object.assign(new Error("held"), { code: "the mirror is refusing to delete" });
    const truth = await truths(c);
    // Entries of the file's own run past what it holds: a change of ours whose answer never came. The file has it too, or a newer one.
    const ours = new Set<string>();
    if (mark.run)
      for (const j of (await c.query<{ patch: string }>("SELECT patch FROM journal WHERE run = $1 AND seq > $2", [mark.run, mark.seq ?? 0])).rows)
        for (const [key, part] of Object.entries(parseOwn(j.patch) as Patch)) if (part[0] === "r") for (const id of [...part[1].map((x) => x[0]), ...part[2]]) ours.add(`${key}|${id}`);
    for (const key of ownedKeys()) {
      const mem = inOrder(s[key] as Obj);
      const rows = await rowsOf(c, key);
      const held = new Map(rows.map((r) => [r.id, r]));
      const up: { id: string; v: unknown }[] = [];
      const drop: string[] = [];
      if (truth.get(key) !== "on" || mark.off) {
        for (const id of Object.keys(mem)) if (mem[id] !== undefined && held.get(id)?.hash !== hashOf(mem[id])) up.push({ id, v: mem[id] });
        for (const r of rows) if (mem[r.id] === undefined) drop.push(r.id);
        if ((drop.length > 10 && drop.length > rows.length * 0.05) || (rows.length >= 3 && drop.length >= rows.length)) throw new Stop(`the JSON file lacks ${drop.length} of the ${rows.length} rows Postgres holds in ${key}`);
        await c.query("INSERT INTO doc_truth (name, state) VALUES ($1, 'pending') ON CONFLICT (name) DO UPDATE SET state = 'pending', at = now()", [key]);
      } else {
        for (const id of new Set([...Object.keys(mem), ...held.keys(), ...Object.keys(dirty).filter((k) => k.startsWith(`${key}|`)).map((k) => k.slice(key.length + 1))])) {
          const k = `${key}|${id}`;
          const row = held.get(id);
          const [mh, ph] = [hashOf(mem[id]), row?.hash ?? ""];
          if (mh === ph) continue;
          const was = dirty[k] ?? st.base?.get(k) ?? (st.base ? "" : undefined);
          const mine = was !== undefined && (dirty[k] !== undefined || mh !== was);
          if (mine && (ph === was || ours.has(k))) {
            if (mem[id] === undefined) drop.push(id);
            else up.push({ id, v: mem[id] });
            continue;
          }
          if (mine && mem[id] !== undefined) {
            // Changed on both sides while this one could not reach Postgres: Postgres's stands, this copy is kept.
            asides++;
            const [ids, docs, , bodies] = parts([{ id, v: mem[id] }]);
            await c.query("INSERT INTO replaced_rows (version, collection, id, doc, body) VALUES ($1, $2, $3, $4::jsonb, coalesce($5, $4))", [Date.now(), key, ids[0], docs[0], bodies[0]]);
          }
          news.push({ key, id, text: row?.text ?? null });
        }
      }
      sent += up.length + drop.length;
      await put(c, key, up, drop);
      const [, table, coll] = placeOf(key);
      await c.query(`UPDATE ${table} t SET rev = nextval('doc_rev') WHERE t.rev IS NULL${where(coll)}`);
      if (up.length || drop.length) await c.query("SELECT pg_notify($1, $2)", [CHANNEL, notice([...up.map((x) => x.id), ...drop].map((id) => `${key}|${id}`))]);
      for (const r of (await c.query<{ id: string; rev: string }>(`SELECT t.id, t.rev::text FROM ${table} t WHERE true${where(coll)}`)).rows) revs.set(`${key}|${r.id}`, r.rev);
    }
  });
  st.revs = revs;
  st.before = mark.run ?? null;
  st.run = randomBytes(9).toString("base64url");
  st.counts.asides += asides;
  if (asides) console.error(`db writes: ${asides} document(s) had changed on both sides while Postgres was away; Postgres's stand, the others are kept in replaced_rows`);
  if (sent) console.log(`db writes: ${sent} document(s) sent to Postgres`);
  const out: WState = { ...s, writes: { run: st.run, seq: 0 } };
  const touched = new Set<string>();
  for (const n of news) {
    if (!touched.has(n.key)) out[n.key] = { ...inOrder(out[n.key] as Obj) };
    touched.add(n.key);
    if (n.text === null) delete (out[n.key] as Obj)[n.id];
    else (out[n.key] as Obj)[n.id] = parseOwn(n.text);
  }
  return { state: out, touched };
}
/** What other processes changed, read and put in the state. Null when it is all here. */
async function refresh(s: WState): Promise<{ state: WState; touched: Set<string>; heard: true } | null> {
  const want = new Set(st.behind);
  st.behind.clear();
  try {
    const p = await pool();
    const out: WState = { ...s };
    const touched = new Set<string>();
    const set = (key: string, id: string, v: unknown) => {
      if (!touched.has(key)) out[key] = { ...inOrder(out[key] as Obj) };
      touched.add(key);
      if (v === undefined) delete (out[key] as Obj)[id];
      else Object.defineProperty(out[key], id, { value: v, writable: true, enumerable: true, configurable: true });
      st.counts.heard++;
    };
    const found: { key: string; ids: string[]; rows: Row[] }[] = [];
    for (const key of ownedKeys()) {
      const [, table, coll] = placeOf(key);
      let ids = [...want].filter((k) => k.startsWith(`${key}|`)).map((k) => k.slice(key.length + 1));
      if (want.has("*")) {
        const now = new Map((await p.query<{ id: string; rev: string }>(`SELECT t.id, t.rev::text FROM ${table} t WHERE true${where(coll)}`)).rows.map((r) => [r.id, r.rev]));
        ids = [...new Set([...now.keys(), ...Object.keys(inOrder(s[key] as Obj)), ...ids])].filter((id) => now.get(id) !== st.revs.get(`${key}|${id}`));
      }
      for (let i = 0; i < ids.length; i += 500) found.push({ key, ids: ids.slice(i, i + 500), rows: await rowsOf(p, key, ids.slice(i, i + 500)) });
    }
    // All read: from here nothing can fail half way, so versions and documents move together.
    for (const { key, ids, rows } of found) {
      const by = new Map(rows.map((r) => [r.id, r]));
      const mem = inOrder(s[key] as Obj);
      for (const id of ids) {
        const r = by.get(id);
        const k = `${key}|${id}`;
        if (!r) {
          st.revs.delete(k);
          if (mem[id] !== undefined) set(key, id, undefined);
          continue;
        }
        if (r.rev === (st.revs.get(k) ?? null)) continue;
        if (r.rev) st.revs.set(k, r.rev);
        if (hashOf(mem[id]) !== r.hash) set(key, id, parseOwn(r.text));
      }
    }
    return touched.size ? { state: out, touched, heard: true } : null;
  } catch (e) {
    for (const k of want) st.behind.add(k);
    throw e;
  }
}
const CHANNEL = "merlin_docs";
/** Postgres refuses a longer notice than 8,000 bytes: "*" then, and the others compare. */
const NOTICE_BYTES = 7_000;
const notice = (ids: string[]) => ((t) => (Buffer.byteLength(t) > NOTICE_BYTES ? JSON.stringify({ r: st.run, k: ["*"] }) : t))(JSON.stringify({ r: st.run, k: ids }));
const LOOK_MS = 30_000;
function hear(): void {
  if (st.listening) return;
  st.listening = true;
  const all = () => {
    st.behind.add("*");
    kick();
  };
  void import("./feed").then((f) => f.listen<{ r: string; k: string[] }>(CHANNEL, (n) => {
    if (st.mode !== "up") return;
    // Just connected (again): what was said meanwhile was not heard.
    if (!n) return all();
    if (n.r === st.run) return;
    for (const k of n.k) st.behind.add(k);
    kick();
  })).catch(() => (st.listening = false));
  // A line that looks open and carries nothing: compared now and then all the same.
  setInterval(() => st.mode === "up" && all(), LOOK_MS).unref?.();
}

/** The state `ready` gave is on the disk: from here Postgres is right, and the run before is done with. */
export async function settled(): Promise<void> {
  try {
    await tx(async (c) => {
      await c.query("INSERT INTO doc_truth (name, state) SELECT n, 'on' FROM unnest($1::text[]) AS n ON CONFLICT (name) DO UPDATE SET state = 'on', at = now()", [ownedKeys()]);
      await c.query("DELETE FROM journal WHERE run = $1 OR at < now() - interval '7 days'", [st.before]);
    });
    Object.assign(st, { mode: "up", before: null, base: null, failing: 0, savedSeq: 0 });
    // Everything between the settling and now is compared once the line is open.
    st.behind.add("*");
    hear();
    console.log(`db writes: on; ${ownedKeys().join(", ")} are written to Postgres first`);
  } catch (e) {
    wentDown(e);
  }
}

/* ---------- a batch ---------- */

export type Landed = { kind: "ok"; state: WState } | { kind: "conflict"; base: WState; keys: Set<string> };
/**
 * Write a batch: `prev` is the state served, `ran` the one the batch ran on (`prev`, or `prev` with documents read again after a
 * conflict), `next` its result. ok: serve `state`. conflict: nothing was written; run the batch again on `base`.
 */
export async function commit(prev: WState, ran: WState, next: WState, touched: ReadonlySet<string> | null): Promise<Landed> {
  const mark = prev.writes ?? {};
  const changed: { key: string; id: string; v: unknown; rev: string | undefined; was: unknown }[] = [];
  for (const key of ownedKeys()) {
    const [a, b] = [inOrder(ran[key] as Obj), inOrder(next[key] as Obj)];
    if (a === b) continue;
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[id] !== b[id]) changed.push({ key, id, v: b[id], rev: st.revs.get(`${key}|${id}`), was: (prev[key] as Obj | undefined)?.[id] });
  }
  const loosely = (): Landed => {
    const dirty = { ...(mark.dirty ?? {}) };
    // Against what is served: documents read again after a conflict are Postgres's own, and it has them.
    for (const c of changed) dirty[`${c.key}|${c.id}`] ??= hashOf((ran[c.key] as Obj | undefined)?.[c.id]);
    st.counts.loose++;
    return { kind: "ok", state: { ...next, writes: { ...(mark.run ? { run: mark.run, seq: mark.seq } : {}), loose: (mark.loose ?? 0) + 1, dirty } } };
  };
  if (st.mode === "refused") return { kind: "ok", state: mark.off ? next : { ...next, writes: { off: true } } };
  if (st.mode !== "up") return loosely();
  const seq = (mark.seq ?? 0) + 1;
  const got = new Map<string, string | null>();
  try {
    await tx(async (c) => {
      got.clear();
      // In one order, so two processes writing the same documents wait instead of locking each other out.
      for (const key of ownedKeys()) {
        const [, table, coll] = placeOf(key);
        const mine = changed.filter((x) => x.key === key).sort((a, b) => (a.id < b.id ? -1 : 1));
        if (!mine.length) continue;
        const [upd, ins, del] = [mine.filter((x) => x.v !== undefined && x.rev), mine.filter((x) => x.v !== undefined && !x.rev), mine.filter((x) => x.v === undefined && x.rev)];
        await c.query(`SELECT 1 FROM ${table} t WHERE t.id = ANY($1::text[])${where(coll)} ORDER BY t.id FOR UPDATE`, [mine.map((x) => x.id)]);
        const note = (rows: { id: string; rev: string | null }[]) => rows.forEach((r) => got.set(`${key}|${r.id}`, r.rev));
        if (upd.length)
          note((await c.query(`UPDATE ${table} t SET doc = u.doc::jsonb, hash = u.h, doc_md5 = md5(u.doc::jsonb::text), body = coalesce(u.b, u.doc), rev = nextval('doc_rev'), updated_at = now() FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::bigint[]) AS u(id, doc, h, b, r) WHERE t.id = u.id AND t.rev = u.r${where(coll)} RETURNING t.id, t.rev::text`, [...parts(upd), upd.map((x) => x.rev)])).rows);
        if (ins.length)
          note((await c.query(`INSERT INTO ${table} (${coll ? "collection, " : ""}id, doc, hash, doc_md5, body, pos, rev) SELECT ${coll ? `'${coll}', ` : ""}u.id, u.doc::jsonb, u.h, md5(u.doc::jsonb::text), coalesce(u.b, u.doc), (SELECT coalesce(max(t.pos), 0) FROM ${table} t WHERE true${where(coll)}) + 1024 * row_number() OVER (), nextval('doc_rev') FROM ${FROM} ON CONFLICT DO NOTHING RETURNING id, rev::text`, parts(ins))).rows);
        if (del.length) note((await c.query(`DELETE FROM ${table} t USING unnest($1::text[], $2::bigint[]) AS u(id, r) WHERE t.id = u.id AND t.rev = u.r${where(coll)} RETURNING t.id, NULL::text AS rev`, [del.map((x) => x.id), del.map((x) => x.rev)])).rows);
      }
      if (got.size !== changed.filter((x) => x.v !== undefined || x.rev).length) throw new Stop("conflict");
      const keys = touched ? new Set([...touched, ...ownedKeys()]) : null;
      await c.query("INSERT INTO journal (run, seq, patch) VALUES ($1, $2, $3)", [st.run, seq, JSON.stringify(patchOf(prev, next, keys))]);
      if (changed.length) await c.query("SELECT pg_notify($1, $2)", [CHANNEL, notice(changed.map((x) => `${x.key}|${x.id}`))]);
      if (st.savedSeq) await c.query("DELETE FROM journal WHERE run = $1 AND seq <= $2", [st.run, st.savedSeq]);
    });
  } catch (e) {
    const busy = (e as { code?: string })?.code === "40P01" || (e as { code?: string })?.code === "40001";
    if (!(e instanceof Stop) && !busy) return wentDown(e), loosely();
    st.counts.conflicts++;
    try {
      return { kind: "conflict", ...(await readAgain(ran, changed)) };
    } catch (e2) {
      return wentDown(e2), loosely();
    }
  }
  for (const [k, rev] of got) rev === null ? st.revs.delete(k) : st.revs.set(k, rev);
  st.counts.commits++;
  st.counts.documents += changed.length;
  return { kind: "ok", state: { ...next, writes: { run: st.run, seq } } };
}
/** `ran` with the documents a batch wanted to change as Postgres has them now. */
async function readAgain(ran: WState, changed: { key: string; id: string }[]): Promise<{ base: WState; keys: Set<string> }> {
  const p = await pool();
  const base: WState = { ...ran };
  const keys = new Set<string>();
  for (const key of new Set(changed.map((c) => c.key))) {
    const ids = changed.filter((c) => c.key === key).map((c) => c.id);
    const rows = new Map((await rowsOf(p, key, ids)).map((r) => [r.id, r]));
    const docs = { ...inOrder(ran[key] as Obj) };
    for (const id of ids) {
      const r = rows.get(id);
      const k = `${key}|${id}`;
      if (r?.rev) st.revs.set(k, r.rev);
      else st.revs.delete(k);
      if (!r) delete docs[id];
      else if (hashOf(docs[id]) !== r.hash) docs[id] = parseOwn(r.text);
    }
    base[key] = docs;
    keys.add(key);
  }
  return { base, keys };
}
/** The state on the disk now: its journal entries can go (with the next change, or shortly). */
export function onDisk(s: WState): void {
  const m = s.writes;
  if (st.mode !== "up" || m?.run !== st.run || !m.seq || m.seq <= st.savedSeq) return;
  st.savedSeq = m.seq;
  clearTimeout(tidyTimer);
  // Nothing personal waits there longer than it must (a deleted account's change is in it too).
  tidyTimer = setTimeout(() => void pool().then((p) => p.query("DELETE FROM journal WHERE run = $1 AND seq <= $2", [st.run, st.savedSeq])).catch(() => {}), 2_000);
  tidyTimer.unref?.();
}
let tidyTimer: ReturnType<typeof setTimeout> | undefined;

/** The save as the process ends (lib/table.ts flushAtExit), which cannot reach Postgres: its changes marked as loose. `to` is changed in place. */
export function atExit(from: WState, to: WState): void {
  if (!writesOn() || st.mode === "refused" || st.mode === "off") return;
  const mark = from.writes ?? {};
  const dirty = { ...(mark.dirty ?? {}) };
  for (const key of ownedKeys()) {
    const [a, b] = [inOrder(from[key] as Obj), inOrder(to[key] as Obj)];
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const h = hashOf(a[id]);
      if (h !== hashOf(b[id])) dirty[`${key}|${id}`] ??= h;
    }
  }
  to.writes = { ...(mark.run ? { run: mark.run, seq: mark.seq } : {}), loose: (mark.loose ?? 0) + 1, dirty };
}
/** A change with RN_DB_WRITES off, on a file that was written with it on: the file is right from now on. */
export const markOff = (s: WState): WState => (s.writes && !s.writes.off ? { ...s, writes: { off: true } } : s);

/** The match check's part: every owned document in memory as Postgres has it. A second process's newer ones differ for the moment until this one has read them (refresh). */
export async function verify(now: () => WState): Promise<{ key: string; memory: number; db: number; differ: number }[]> {
  if (st.mode !== "up") return [];
  const p = await pool();
  let out: { key: string; memory: number; db: number; differ: number }[] = [];
  // A change may land between the two looks: asked again, the same difference twice on an unchanged state is one.
  for (let i = 0; i < 6; i++) {
    const s = now();
    out = [];
    for (const key of ownedKeys()) {
      const mem = inOrder(s[key] as Obj);
      const rows = await rowsOf(p, key);
      const ids = Object.keys(mem).filter((id) => mem[id] !== undefined);
      const held = new Map(rows.map((r) => [r.id, r]));
      const differ = ids.filter((id) => held.get(id)?.hash !== hashOf(mem[id])).length + rows.filter((r) => mem[r.id] === undefined).length;
      if (differ) out.push({ key, memory: ids.length, db: rows.length, differ });
    }
    if (!out.length || s === now()) return out;
    await new Promise((r) => setTimeout(r, 50));
  }
  return out;
}
/** Tests: as a new process would be. */
export function forgetWrites(): void {
  Object.assign(st, { mode: "off", run: "", revs: new Map(), base: null, before: null, tryAt: 0, failing: 0, savedSeq: 0, saidAt: 0, behind: new Set(), counts: { commits: 0, documents: 0, conflicts: 0, loose: 0, asides: 0, replayed: 0, heard: 0 } });
}
