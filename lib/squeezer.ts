/**
 * Blocks of a table compressed on threads of their own (lib/viewGzip.ts). Server side only.
 *
 * zlib does its work off the server's thread, but each compression's memory is counted against the server's own heap, and
 * a member's table is dozens of them: with 25 members at once the collector ran over a third of the time, 24 s of the one
 * thread for zstd (2026-12-22, 24,000 companies). Here the bytes are handed over (not copied), compressed one after
 * another on each of THREADS threads, and handed back, so the server's heap holds only the answers.
 *
 * The threads start with the first block, go when idle, and never keep the process up. One that fails is replaced, and its work is
 * done in the server's own thread pool instead, as before: an answer never depends on them.
 */
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import * as zlib from "node:zlib";

export type Codec = "gzip" | "zstd";
export type Squeezed = { z: Uint8Array; crc: number };

const THREADS = 2;
const Z = zlib as unknown as { zstdCompress?: unknown; constants: Record<string, number> };
/** This Node compresses with zstd (22.15 on). */
export const hasZstd = !!Z.zstdCompress;

/**
 * Node frees a zstd compression's working space (14 MB at level 9) only when its handle is collected, and a thread that
 * does nothing else seldom collects: 24 blocks held 335 MB. So the thread collects before each block (a few milliseconds
 * of its own time): at most one block's space each.
 *
 * Kept as text: the thread needs nothing of the app, so nothing has to be found on the disk once it is built.
 */
const CODE = `
const { parentPort } = require("node:worker_threads");
const z = require("node:zlib");
require("node:v8").setFlagsFromString("--expose-gc");
const collect = require("node:vm").runInNewContext("gc");
parentPort.on("message", ({ id, bytes, codec, level }) => {
  try {
    if (codec === "zstd") collect();
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = codec === "zstd"
      ? z.zstdCompressSync(b, { chunkSize: Math.max(65536, b.length), params: { [z.constants.ZSTD_c_compressionLevel]: level } })
      : z.deflateRawSync(b, { level, finishFlush: z.constants.Z_FULL_FLUSH });
    const own = new Uint8Array(out);
    parentPort.postMessage({ id, z: own, crc: codec === "gzip" ? z.crc32(b) : 0 }, [own.buffer]);
  } catch (e) {
    parentPort.postMessage({ id, error: String(e && e.message || e) });
  }
});
`;

type Waiting = { done: (x: Squeezed) => void; failed: () => void };
type Hand = { w: Worker; busy: Map<number, Waiting>; idle: ReturnType<typeof setTimeout> | null };
/** A thread with nothing to do for this long goes, and its memory (zstd's working space, its own heap) with it. */
const IDLE_MS = 15_000;
const hands: (Hand | null)[] = Array.from({ length: THREADS }, () => null);
let next = 0;
/** Threads that stopped, lately: after a few the server's own pool is used for good. */
let lost = 0;

function hand(i: number): Hand {
  const had = hands[i];
  if (had) return had;
  const w = new Worker(CODE, { eval: true, execArgv: [], env: {}, stdout: false, stderr: false });
  const h: Hand = { w, busy: new Map(), idle: null };
  w.unref();
  w.on("message", (m: { id: number; z?: Uint8Array; crc?: number }) => {
    const x = h.busy.get(m.id);
    h.busy.delete(m.id);
    if (!h.busy.size) {
      w.unref();
      h.idle = setTimeout(() => {
        if (h.busy.size || hands[i] !== h) return;
        hands[i] = null;
        void w.terminate();
      }, IDLE_MS);
      h.idle.unref?.();
    }
    if (m.z) x?.done({ z: m.z, crc: m.crc ?? 0 });
    else x?.failed();
  });
  const gone = () => {
    if (hands[i] === h) {
      hands[i] = null;
      lost++;
    }
    for (const x of h.busy.values()) x.failed();
    h.busy.clear();
  };
  w.on("error", gone);
  w.on("exit", gone);
  return (hands[i] = h);
}

const deflate = promisify(zlib.deflateRaw);
async function here(make: () => Uint8Array, codec: Codec, level: number): Promise<Squeezed> {
  const b = make();
  const z =
    codec === "gzip"
      ? await deflate(b, { level, finishFlush: zlib.constants.Z_FULL_FLUSH })
      : await (promisify(Z.zstdCompress as never) as unknown as (b: Uint8Array, o: object) => Promise<Buffer>)(b, { params: { [Z.constants.ZSTD_c_compressionLevel]: level } });
  return { z, crc: codec === "gzip" ? zlib.crc32(b) : 0 };
}

/** The bytes `make` gives, compressed. They are given away: `make` is asked again when a thread fails. */
export async function squeeze(make: () => Uint8Array<ArrayBuffer>, codec: Codec, level: number): Promise<Squeezed> {
  if (lost < 5) {
    try {
      const got = await new Promise<Squeezed | null>((go) => {
        // The one with less to do.
        const i = hands.reduce((a, x, k) => ((x?.busy.size ?? 0) < (hands[a]?.busy.size ?? 0) ? k : a), 0);
        const h = hand(i);
        const id = ++next;
        if (h.idle) clearTimeout(h.idle);
        h.idle = null;
        h.busy.set(id, { done: go, failed: () => go(null) });
        h.w.ref();
        const bytes = make();
        h.w.postMessage({ id, bytes, codec, level }, [bytes.buffer]);
      });
      if (got) return got;
    } catch {
      /* the server's own pool, below */
    }
  }
  return here(make, codec, level);
}
