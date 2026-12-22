/**
 * The member's table as one compressed answer put together from blocks compressed once (GET /api/table?compact=2). Server side only.
 *
 * Nearly every record of a member's table is the same bytes as in every other member's (lib/viewBytes.ts keeps them with
 * the record). Compressing the whole answer for each member was the most expensive thing a table did: 40 MB and 650 to
 * 830 ms of a core each at 24,000 companies (2026-12-22), 20 s of work when 25 members arrive at once. Here runs of
 * records are compressed once, as raw deflate ended on a full flush (RFC 1951: byte aligned, nothing carried over), and a
 * table is those blocks end to end with its own head and tail between a gzip header and trailer. That is one ordinary gzip
 * stream: any browser reads it. The checksum of the whole is worked out from the blocks' own.
 * (With zstd, for the browsers that read it, the same with frames: CODECS below.)
 *
 * What is shared is decided by the bytes alone: a block is used again only for a run of the very same kept records, one by
 * one, so a member's own record, or one they may not see, never shares a block with another version of it. Nothing here
 * knows a member, a plan or a lock: each table's records are chosen for the member, from the state as it is now, before.
 *
 * Blocks end where a record's own hash says so (about every `records` of CODECS), not at a count: a record added or
 * changed remakes its own block, and the blocks after it are found again.
 */
import { createHash } from "crypto";
import { promisify } from "util";
import * as zlib from "zlib";
import { constants as zc, crc32, deflateRaw } from "zlib";
import { takesGzip } from "./compress";
import { breathe } from "./stateCopy";
import type { CompanyRec, View } from "./tableTypes";
import { keptOf, withoutVersion, type Kept } from "./viewBytes";
import { packedViewEnds } from "./viewWire";

const deflate = promisify(deflateRaw);
type ZstdFn = (b: Buffer, o: object) => Promise<Buffer>;
const Z = zlib as unknown as { zstdCompress?: unknown; constants: Record<string, number> };
const zstd = Z.zstdCompress ? (promisify(Z.zstdCompress as never) as unknown as ZstdFn) : null;
const BLOCK_MAX = 4096;
const AT_ONCE = 8;
/**
 * Two ways a block is compressed. gzip, which every browser reads, looks back 32 KB, about 20 records, so its blocks are
 * short. zstd (RFC 8878: frames end to end are one stream) looks back over its whole block, so its blocks are longer and
 * come to about what one brotli of the whole table did: 6 to 9% more, where gzip is 38 to 44% more (made-up 24,000 companies, 2026-12-22).
 *
 * A block is made at the quick level first: some of a member's hold a record of their own and are never used again. The
 * second time one is found it is shared, and is made again at the hard level, once, in the background: the same bytes
 * when read, smaller, for everyone after.
 */
export type Codec = "gzip" | "zstd";
const CODECS: Record<Codec, { records: number; fast: number; hard: number; make: (b: Buffer, level: number) => Promise<Uint8Array> }> = {
  gzip: { records: 64, fast: 6, hard: 9, make: (b, level) => deflate(b, { level, finishFlush: zc.Z_FULL_FLUSH }) },
  zstd: { records: 1024, fast: 6, hard: 12, make: (b, level) => zstd!(b, { params: { [Z.constants.ZSTD_c_compressionLevel]: level } }) },
};
/**
 * zstd only where frames end to end are known to be read as one: Chromium's browsers (Chrome, Edge, Android's; tried
 * on 158), by the brand and version they send. Others that take zstd stop after the first frame, or have not been tried: they get gzip.
 */
export const codecFor = (acceptEncoding: string | null, brands: string | null): Codec | null =>
  zstd && /\bzstd\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/i.test(acceptEncoding ?? "") && Number(/"Chromium";v="(\d+)/.exec(brands ?? "")?.[1] ?? 0) >= 130 ? "zstd" : takesGzip(acceptEncoding) ? "gzip" : null;

interface Block {
  recs: Kept[];
  first: boolean;
  z: Uint8Array;
  crc: number;
  length: number;
  /** x^(8 * length) mod the CRC's polynomial: what moves a checksum past this block. */
  shift: number;
  hash: Buffer;
  level: number;
  uses: number;
}
/** The blocks that begin with a record, kept as long as the record is. */
const blocksBy: Record<Codec, WeakMap<Kept, Promise<Block>[]>> = { gzip: new WeakMap(), zstd: new WeakMap() };
const settled = new WeakMap<Promise<Block>, Kept[]>();
let made = 0;
let reused = 0;
/** What a start compresses ahead (lib/warm.ts). */
export const codecs = (): Codec[] => (zstd ? ["gzip", "zstd"] : ["gzip"]);
/** For the checks: blocks compressed, and found again. */
export const blockStats = () => ({ made, reused });

/* ---------- the CRC of two pieces from each one's own (zlib's crc32_combine) ---------- */
const POLY = 0xedb88320;
function times(a: number, b: number): number {
  let m = 0x80000000;
  let p = 0;
  for (;;) {
    if (a & m) {
      p ^= b;
      if ((a & (m - 1)) === 0) return p >>> 0;
    }
    m >>>= 1;
    b = b & 1 ? (b >>> 1) ^ POLY : b >>> 1;
  }
}
const POWERS = (() => {
  const t = [0x40000000];
  for (let i = 1; i < 32; i++) t.push(times(t[i - 1], t[i - 1]));
  return t;
})();
function shiftOf(length: number): number {
  let p = 0x80000000;
  for (let n = length, k = 3; n; n = Math.floor(n / 2), k++) if (n % 2) p = times(POWERS[k & 31], p);
  return p >>> 0;
}
const joined = (crc: number, b: { crc: number; shift: number; length: number }): number => (b.length ? (times(b.shift, crc) ^ b.crc) >>> 0 : crc);

const COMMA = Buffer.from(",");
async function compressed(bytes: Buffer, level: number, codec: Codec): Promise<{ z: Uint8Array; crc: number; length: number; shift: number }> {
  const z = await CODECS[codec].make(bytes, level);
  // The whole's checksum is gzip's alone.
  return codec === "gzip" ? { z, crc: crc32(bytes), length: bytes.length, shift: shiftOf(bytes.length) } : { z, crc: 0, length: bytes.length, shift: 0 };
}

const bytesOf = (recs: Kept[], first: boolean): Buffer => {
  const parts: Buffer[] = [];
  for (let i = 0; i < recs.length; i++) {
    if (i || !first) parts.push(COMMA);
    parts.push(recs[i].bytes);
  }
  return Buffer.concat(parts);
};
let hardening = 0;
/** One at a time: it runs beside members' own compressions in the same four threads. */
function found(b: Block, codec: Codec): Block {
  const { hard, make } = CODECS[codec];
  if (++b.uses >= 2 && b.level !== hard && !hardening) {
    hardening++;
    b.level = hard;
    void make(bytesOf(b.recs, b.first), hard)
      .then((z) => void (b.z = z))
      .catch(() => undefined)
      .finally(() => hardening--);
  }
  return b;
}

function blockOf(recs: Kept[], first: boolean, level: number, codec: Codec): Promise<Block> {
  const blocks = blocksBy[codec];
  const list = blocks.get(recs[0]) ?? [];
  for (const p of list) {
    const x = settled.get(p)!;
    // The very same records, each one: never by a hash alone.
    if ((p as Promise<Block> & { first?: boolean }).first === first && x.length === recs.length && x.every((r, i) => r === recs[i])) {
      reused++;
      return p.then((b) => found(b, codec));
    }
  }
  made++;
  const h = createHash("sha1");
  for (const r of recs) h.update(r.hash);
  const p = compressed(bytesOf(recs, first), level, codec).then((z): Block => ({ recs, first, hash: h.digest(), level, uses: 0, ...z })) as Promise<Block> & { first?: boolean };
  p.first = first;
  settled.set(p, recs);
  // A few versions of what follows the same record (members' own records in different places): the latest ones.
  blocks.set(recs[0], [...list.slice(-5), p]);
  p.catch(() => blocks.set(recs[0], (blocks.get(recs[0]) ?? []).filter((x) => x !== p)));
  return p;
}

const HEADER = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]);
/** An empty last block: the end of the deflate stream. */
const END = Buffer.from([3, 0]);

/**
 * The packed view compressed, and its ETag. Uncompressed it is packedViewBytes' body, byte for byte. The thread is
 * handed on every few milliseconds.
 */
export async function packedViewGzip(v: View, codec: Codec = "gzip"): Promise<{ body: Uint8Array<ArrayBuffer>; etag: string; length: number }> {
  const [before, after] = packedViewEnds(v);
  const version = v.version ?? "";
  const tag = createHash("sha1").update(withoutVersion(before, version), "utf8");
  const out = await blocksOf(v.companies, codec, CODECS[codec].fast);
  const [head, tail] = await Promise.all([compressed(Buffer.from(before, "utf8"), 6, codec), compressed(Buffer.from(after, "utf8"), 6, codec)]);
  let crc = head.crc;
  let length = head.length;
  const parts: Uint8Array[] = codec === "gzip" ? [HEADER, head.z] : [head.z];
  for (const b of out) {
    if (codec === "gzip") crc = joined(crc, b);
    length += b.length;
    parts.push(b.z);
    tag.update(b.hash);
  }
  tag.update("\u0000").update(withoutVersion(after, version), "utf8");
  parts.push(tail.z);
  if (codec === "gzip") crc = joined(crc, tail);
  length += tail.length;
  if (codec === "gzip") {
    const trailer = Buffer.alloc(8);
    trailer.writeUInt32LE(crc >>> 0, 0);
    trailer.writeUInt32LE(length % 2 ** 32, 4);
    parts.push(END, trailer);
  }
  const body = new Uint8Array(parts.reduce((a, x) => a + x.length, 0));
  let at = 0;
  for (const x of parts) {
    body.set(x, at);
    at += x.length;
  }
  return { body, etag: `"z1-${tag.digest("base64url")}"`, length };
}

/** The blocks of these records in this order, compressed or found. Also called at start for the shared parts (lib/warm.ts). */
export async function blocksOf(companies: readonly CompanyRec[], codec: Codec = "gzip", level = CODECS[codec].hard): Promise<Block[]> {
  const edge = 65536 / CODECS[codec].records;
  const max = Math.min(BLOCK_MAX, CODECS[codec].records * 4);
  const out: Block[] = [];
  let run: Kept[] = [];
  let making: Promise<Block>[] = [];
  const flush = async (all: boolean) => {
    if (making.length < AT_ONCE && !all) return;
    out.push(...(await Promise.all(making)));
    making = [];
  };
  let n = 0;
  let blocksSoFar = 0;
  let t = performance.now();
  for (const c of companies) {
    const k = keptOf(c);
    run.push(k);
    if ((++n & 7) === 0 && performance.now() - t > 8) {
      await breathe();
      t = performance.now();
    }
    if (k.hash[0] * 256 + k.hash[1] < edge || run.length >= max) {
      making.push(blockOf(run, blocksSoFar++ === 0, level, codec));
      run = [];
      await flush(false);
    }
  }
  if (run.length) making.push(blockOf(run, blocksSoFar++ === 0, level, codec));
  await flush(true);
  return out;
}
