/**
 * One answer for a member's heavy reads, shared by every request that asks for it at about the same
 * time (GET /api/paths, GET /api/activity, the table's own reads).
 *
 * A tab that fires the same read thirty times (a list of cards each asking for who the member knows,
 * a retry loop, two tabs) used to work it out thirty times over the whole table, one after another
 * on the server's one thread, each holding its own copy until it was sent. Production ran out of
 * memory that way (2026-12-07). Now:
 *
 *  - a read already being worked out for the member is joined, never started again (one flight per key), also
 *    when somebody else changed something meanwhile: with a change landing every few seconds, each one used to start
 *    the same read again and none of them ever answered (2026-12-09). A read under way longer than JOIN_MS is not joined;
 *  - its answer, turned into JSON once, is kept for SHARE_MS while the state is unchanged: any write,
 *    by anyone, starts a new answer (a member must never read another's change late, e.g. a refund);
 *  - anything the member changes themself (any request that is not a GET, through lib/apiGuard.ts
 *    guarded) forgets their kept answers at once, so they never read their own change late;
 *  - at most HEAVY_AT_ONCE reads are worked out side by side across all members; the rest wait in line
 *    holding nothing, and past HEAVY_WAITING the caller hears Busy (a 503 with Retry-After).
 *
 * Kept in memory, one server, bounded by entries and bytes.
 */
import { Busy } from "./viewQueue";
import { MIN_COMPRESS, compressText, type Enc } from "./compress";

/** How long an answer is kept for the member who asked (and joined by anyone asking meanwhile). */
export const SHARE_MS = 5000;
/** Answers kept, at most, and their JSON's bytes together. */
const KEEP_MAX = 600;
const KEEP_BYTES = 48 * 1024 * 1024;
/** Heavy reads worked out side by side; how many may wait. */
export const HEAVY_AT_ONCE = 2;
export const HEAVY_WAITING = 200;

/** A read's answer as it is sent: the status, the JSON text (or the bytes), and the headers to send it with. */
export type Shared = { status: number; body: string | Uint8Array<ArrayBuffer>; headers: Record<string, string> };

type Entry = { member: string; p: Promise<Shared>; at: number; done: Shared | null; bytes: number };
const entries = new Map<string, Entry>();
/** A read under way is joined for this long past its start, whatever changed meanwhile (the member's own change aside). */
export const JOIN_MS = 30_000;
/** The reads under way, by member and read (any state version): what a new ask joins. */
const flying = new Map<string, Entry>();
let bytes = 0;
let works = 0;
let joins = 0;
/** When each member last changed something (forgetReads): an answer kept from before it is never used. */
const wrote = new Map<string, number>();
/** The state's version (lib/table.ts registers stateVersion): an answer is only shared within one version. */
let versionOf: () => number | string = () => 0;
export function useStateVersion(fn: () => number | string): void {
  versionOf = fn;
}

let active = 0;
const waiting: (() => void)[] = [];
/** Heavy reads under way or waiting now (lib/table.ts spaces its commits while there are any). */
export const heavyLoad = (): number => active + waiting.length;
async function heavySlot<T>(work: () => Promise<T>): Promise<T> {
  if (active < HEAVY_AT_ONCE) active++;
  else {
    if (waiting.length >= HEAVY_WAITING) throw new Busy();
    await new Promise<void>((go) => waiting.push(go));
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

function drop(key: string) {
  const e = entries.get(key);
  if (!e) return;
  entries.delete(key);
  bytes -= e.bytes;
}

function trim() {
  for (const k of entries.keys()) {
    if (entries.size <= KEEP_MAX && bytes <= KEEP_BYTES) break;
    drop(k);
  }
}

function shareWork(member: string, what: string, work: () => Promise<Shared>, nowMs: number): Promise<Shared> {
  const key = `${member}\u0000${what}\u0000${versionOf()}`;
  const e = entries.get(key);
  if (e && (!e.done || nowMs - e.at < SHARE_MS)) {
    joins++;
    // Most recently used last, so trim drops the oldest first.
    entries.delete(key);
    entries.set(key, e);
    // Said in the answer's x-read header (the checks count the reads worked out: scripts/test-load-burst.mts).
    return e.p.then((r) => ({ ...r, headers: { ...r.headers, "x-read": "shared" } }));
  }
  if (e) drop(key);
  // The same read under way from before somebody else's change: joined (the member's own change forgets it, forgetReads).
  const fk = `${member}\u0000${what}`;
  const f = flying.get(fk);
  if (f && !f.done && nowMs - f.at < JOIN_MS) {
    joins++;
    return f.p.then((r) => ({ ...r, headers: { ...r.headers, "x-read": "shared" } }));
  }
  works++;
  const entry: Entry = { member, p: Promise.resolve({ status: 200, body: "", headers: {} }), at: nowMs, done: null, bytes: 0 };
  flying.set(fk, entry);
  const landed = () => {
    if (flying.get(fk) === entry) flying.delete(fk);
  };
  entry.p = heavySlot(work).then(
    (r) => {
      landed();
      // Kept from when it was answered; forgotten meanwhile (the member changed something), it is not kept.
      if (entries.get(key) === entry) {
        entry.done = r;
        entry.at = Date.now();
        entry.bytes = typeof r.body === "string" ? r.body.length : r.body.byteLength;
        bytes += entry.bytes;
        // Only an answer is kept; an error status is asked again next time.
        if (r.status >= 400) drop(key);
        trim();
      }
      return r;
    },
    (err) => {
      landed();
      if (entries.get(key) === entry) drop(key);
      throw err;
    },
  );
  entries.set(key, entry);
  trim();
  return entry.p;
}

/**
 * The member's answer for `what` (the read and its query, e.g. "known"): joined while it is being worked out, kept for
 * SHARE_MS after. `work` gives the status and the value to send as JSON. A work that throws is not kept: every request
 * that joined it gets the error.
 */
export function shareRead(member: string, what: string, work: () => Promise<{ status: number; value: unknown }>, nowMs = Date.now()): Promise<Shared> {
  return shareWork(
    member,
    what,
    async () => {
      const { status, value } = await work();
      return { status, body: JSON.stringify(value), headers: { "content-type": "application/json" } };
    },
    nowMs,
  );
}

/**
 * shareRead, compressed for the encoding the request takes (lib/compress.ts): the compressed bytes are what is kept and
 * joined, so thirty reads at once compress once. Each encoding is its own answer.
 */
export function shareReadPacked(member: string, what: string, enc: Enc | null, work: () => Promise<{ status: number; value: unknown }>, nowMs = Date.now()): Promise<Shared> {
  const asked = performance.now();
  return shareWork(
    member,
    `${what}\u0000${enc ?? "identity"}`,
    async () => {
      // Where the time went, in the answer's Server-Timing (production's log tells waiting in line from work by it):
      // waiting for one of the HEAVY_AT_ONCE slots, working the read out, writing its JSON, compressing it.
      const t0 = performance.now();
      const { status, value } = await work();
      const t1 = performance.now();
      const body = JSON.stringify(value);
      const t2 = performance.now();
      const timing = (more = "") => `queue;dur=${ms1(t0 - asked)}, assembly;dur=${ms1(t1 - t0)}, serialize;dur=${ms1(t2 - t1)}${more}`;
      const headers: Record<string, string> = { "content-type": "application/json", vary: "Accept-Encoding" };
      if (!enc || body.length <= MIN_COMPRESS) return { status, body, headers: { ...headers, "server-timing": timing() } };
      const packed = await compressText(body, enc);
      return { status, body: packed, headers: { ...headers, "content-encoding": enc, "server-timing": timing(`, compress;dur=${ms1(performance.now() - t2)}`) } };
    },
    nowMs,
  );
}

/** The same for a whole answer (its bytes as sent, compressed or not, and its headers). `what` names the encoding too. */
export function shareResponse(member: string, what: string, work: () => Promise<Response>, nowMs = Date.now()): Promise<Shared> {
  return shareWork(
    member,
    what,
    async () => {
      const r = await work();
      const headers: Record<string, string> = {};
      r.headers.forEach((v, k) => {
        if (k !== "content-length" && k !== "set-cookie") headers[k] = v;
      });
      return { status: r.status, body: new Uint8Array(await r.arrayBuffer()), headers };
    },
    nowMs,
  );
}

const ms1 = (x: number) => Math.round(x * 10) / 10;

/** A kept answer as a new Response (its body copied: each request sends its own). */
export const sharedResponse = (r: Shared, extra: Record<string, string> = {}): Response =>
  new Response(typeof r.body === "string" ? r.body : r.body.slice(0), { status: r.status, headers: { ...r.headers, ...extra } });

/** When the member last changed something (0: not since the server started). */
export const lastWrite = (member: string | null | undefined): number => (member ? wrote.get(member) ?? 0 : 0);

/** The member changed something: their kept answers go, and a read being worked out is not joined again. */
export function forgetReads(member: string | null | undefined): void {
  if (!member) return;
  wrote.delete(member);
  wrote.set(member, Date.now());
  if (wrote.size > 50_000) wrote.delete(wrote.keys().next().value!);
  for (const [k, e] of entries) if (e.member === member) drop(k);
  for (const [k, e] of flying) if (e.member === member) flying.delete(k);
}

/** For the checks and admin Health: reads worked out, reads that joined one, answers kept, their bytes, the line. */
export const readShareStats = () => ({ works, joins, kept: entries.size, bytes, active, waiting: waiting.length });

/** Tests only. */
export function readShareReset(): void {
  entries.clear();
  flying.clear();
  wrote.clear();
  bytes = 0;
  works = 0;
  joins = 0;
}
