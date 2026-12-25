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
 *  - its answer, turned into JSON once, is kept for SHARE_MS while the state is unchanged. After somebody else's
 *    change it may still be served while that change is under STALE_MS old (lib/fresh.ts mayServe, owner's delegate
 *    2026-12-14), and the next answer is worked out in the background when a heavy slot is free. A change that gates
 *    privacy or money for the member (a refund, a plan, an unlock, a block, a hiding rule: lib/table.ts forcedBy)
 *    starts a new answer at once;
 *  - anything the member changes themself (any request that is not a GET, through lib/apiGuard.ts
 *    guarded) forgets their kept answers at once, so they never read their own change late;
 *  - at most HEAVY_AT_ONCE reads (and PAGES_AT_ONCE pages, in a line of their own) are worked out side by side across all members; the rest wait in line
 *    holding nothing, and past HEAVY_WAITING the caller hears Busy (a 503 with Retry-After).
 *
 * Kept in memory, one server, bounded by entries and bytes.
 */
import { inTurn } from "./radar/steps";
import { Busy } from "./viewQueue";
import { mayServe } from "./fresh";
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

/** `at`: when it was asked, then when it was answered; `startedAt`: when it was asked; `ver`: the state version then. */
type Entry = { member: string; p: Promise<Shared>; at: number; startedAt: number; ver: number; done: Shared | null; bytes: number };
const entries = new Map<string, Entry>();
/** A read under way is joined for this long past its start, whatever changed meanwhile (the member's own change aside). */
export const JOIN_MS = 30_000;
/** The reads under way, by member and read (any state version): what a new ask joins. */
const flying = new Map<string, Entry>();
/** The key of the last answer worked out for each member's read (member and read): served stale while lib/fresh.ts allows. */
const lastKey = new Map<string, string>();
/** A stale answer is served at most this long after it was worked out (a few of its values move with the clock). */
const STALE_KEEP_MS = 60_000;
let stale = 0;
const utcDay = (ms: number) => Math.floor(ms / 86_400_000);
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

/** Whether an answer of a member's own page, worked out on a commit, is still the one the state now would give (lib/table.ts tableHolds registers it). */
let holdsOf: (member: string, version: number) => boolean = () => false;
export function useStateHolds(fn: (member: string, version: number) => boolean): void {
  holdsOf = fn;
}

/** Whether an answer worked out on that commit read a whole-table pass from before (lib/radar/signals.ts passesFromBefore registers it): it does not hold past its few seconds. */
let fromBefore: (version: number) => boolean = () => false;
export function useFromBefore(fn: (version: number) => boolean): void {
  fromBefore = fn;
}

/**
 * The lines heavy work waits in. "read": what works over the whole table (Warm paths, activity, peers...). "page": what a
 * member sees first (Home, Today, Crystal Ball), short now that its heavy part is made in the worker (lib/views), so it
 * never waits behind the other line. Until 2026-12-22 Home and Today waited in none: 25 members at once were 25 sets of
 * whole-table work in memory side by side (out of memory at 24,000 companies), and their short parts ran back to back
 * without a turn of the loop between them (holds of 2 to 4 s that were 25 times 100 ms).
 */
export type Lane = "read" | "page";
export const PAGES_AT_ONCE = 2;
/** A page that would wait longer than this is told to come back at once (Busy: a 503 with Retry-After): the browser keeps its loading screen and asks again. */
const PAGE_WAIT_MS = () => {
  const n = Number(process.env.RN_PAGE_WAIT_MS);
  return process.env.RN_PAGE_WAIT_MS && Number.isFinite(n) && n >= 0 ? n : 8_000;
};
interface Line {
  atOnce: number;
  active: number;
  waiting: (() => void)[];
  /** How long one takes (ms), lately. */
  ms: number;
}
const lines: Record<Lane, Line> = { read: { atOnce: HEAVY_AT_ONCE, active: 0, waiting: [], ms: 0 }, page: { atOnce: PAGES_AT_ONCE, active: 0, waiting: [], ms: 100 } };
const loadOf = (l: Line) => l.active + l.waiting.length;
/** Heavy reads under way or waiting now (lib/table.ts spaces its commits while there are any). */
export const heavyLoad = (): number => loadOf(lines.read) + loadOf(lines.page);
async function heavySlot<T>(work: () => Promise<T>, lane: Lane): Promise<T> {
  const l = lines[lane];
  if (l.active < l.atOnce) l.active++;
  else {
    if (l.waiting.length >= HEAVY_WAITING || (lane === "page" && ((l.waiting.length + 1) * l.ms) / l.atOnce > PAGE_WAIT_MS())) throw new Busy();
    await new Promise<void>((go) => l.waiting.push(go));
  }
  try {
    // A turn of the loop of its own: the last one's work and this one's never run back to back.
    await inTurn();
    const t0 = performance.now();
    const r = await work();
    l.ms = l.ms * 0.8 + (performance.now() - t0) * 0.2;
    return r;
  } finally {
    const next = l.waiting.shift();
    if (next) next();
    else l.active--;
  }
}

function drop(key: string) {
  const e = entries.get(key);
  if (!e) return;
  entries.delete(key);
  const fk = key.slice(0, key.lastIndexOf("\u0000"));
  if (lastKey.get(fk) === key) lastKey.delete(fk);
  bytes -= e.bytes;
}

function trim() {
  for (const k of entries.keys()) {
    if (entries.size <= KEEP_MAX && bytes <= KEEP_BYTES) break;
    drop(k);
  }
}

function shareWork(member: string, what: string, work: () => Promise<Shared>, nowMs: number, lane: Lane = "read"): Promise<Shared> {
  const ver = Number(versionOf()) || 0;
  const key = `${member}\u0000${what}\u0000${versionOf()}`;
  const e = entries.get(key);
  const shared = (x: Entry) => {
    joins++;
    // Said in the answer's x-read header (the checks count the reads worked out: scripts/test-load-burst.mts).
    return x.p.then((r) => ({ ...r, headers: { ...r.headers, "x-read": "shared" } }));
  };
  if (e && (!e.done || nowMs - e.at < SHARE_MS)) {
    // Most recently used last, so trim drops the oldest first.
    entries.delete(key);
    entries.set(key, e);
    return shared(e);
  }
  if (e) drop(key);
  const fk = `${member}\u0000${what}`;
  const f = flying.get(fk);
  /** An answer begun on an older state may still serve (lib/fresh.ts mayServe): within STALE_MS of somebody else's change. */
  const serves = (x: Entry) => mayServe(member, x.ver, x.startedAt, lastWrite(member), nowMs);
  // The last answer worked out for this read, on an older state: served while it may be, and worked out again in the background.
  const lk = lastKey.get(fk);
  const last = lk !== undefined ? entries.get(lk) : undefined;
  if (last?.done && last.ver < ver && nowMs - last.at < STALE_KEEP_MS && utcDay(last.startedAt) === utcDay(nowMs)) {
    // Nothing the member's page reads changed since (somebody else's follow, a visit, a job's notes): the same answer, not a late one.
    if (lane === "page" && lastWrite(member) < last.startedAt && !fromBefore(last.ver) && holdsOf(member, last.ver)) return shared(last);
    const may = serves(last);
    if (may.ok) {
      stale++;
      if (may.refresh && !(f && !f.done) && loadOf(lines[lane]) < lines[lane].atOnce) void start(member, fk, key, ver, work, nowMs, lane).catch(() => {});
      return shared(last);
    }
  }
  // The same read under way from before somebody else's change: joined while it may serve (the member's own change forgets it, forgetReads).
  if (f && !f.done && nowMs - f.startedAt < JOIN_MS && serves(f).ok) return shared(f);
  return start(member, fk, key, ver, work, nowMs, lane);
}

/** Work a read out in one of the heavy slots, as the answer for `key` (member, read, state version). */
function start(member: string, fk: string, key: string, ver: number, work: () => Promise<Shared>, nowMs: number, lane: Lane): Promise<Shared> {
  works++;
  const entry: Entry = { member, p: Promise.resolve({ status: 200, body: "", headers: {} }), at: nowMs, startedAt: nowMs, ver, done: null, bytes: 0 };
  flying.set(fk, entry);
  const landed = () => {
    if (flying.get(fk) === entry) flying.delete(fk);
  };
  entry.p = heavySlot(work, lane).then(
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
        else {
          const was = lastKey.get(fk);
          const prev = was !== undefined ? entries.get(was) : undefined;
          if (!prev || prev.ver <= ver) lastKey.set(fk, key);
        }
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
export function shareResponse(member: string, what: string, work: () => Promise<Response>, lane: Lane = "read", nowMs = Date.now()): Promise<Shared> {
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
    lane,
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
export const readShareStats = () => ({ works, joins, stale, kept: entries.size, bytes, active: lines.read.active + lines.page.active, waiting: lines.read.waiting.length + lines.page.waiting.length });

/** Tests only. */
export function readShareReset(): void {
  entries.clear();
  flying.clear();
  lastKey.clear();
  wrote.clear();
  stale = 0;
  bytes = 0;
  works = 0;
  joins = 0;
}
