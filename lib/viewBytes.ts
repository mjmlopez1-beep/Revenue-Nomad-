/**
 * The member's table as the bytes GET /api/table?compact=1 sends, and its ETag, put together from each company's kept
 * bytes. Server side only.
 *
 * Most of a member's records are shared with every other member (lib/table.ts memberView), and a record is never
 * changed once built. The answer used to be written as one string of tens of MB (the real table's is about 27 MB),
 * hashed whole for its ETag, and turned into bytes again to be compressed: about 200 ms of the server's one thread for
 * every member's table, all of it the same work for the shared records (Dec 11 release review: 25 members arriving at
 * once waited up to 9 s). Now each record's packed JSON is kept as UTF-8 bytes with its hash, made once for everyone
 * who gets that record; a table is those bytes copied end to end (a memory copy) and its tag is a hash of the hashes.
 *
 *  - The bytes are packedViewJson(v)'s text, byte for byte (scripts/test-viewparts.mts checks it).
 *  - The tag reads everything in the answer but the view's own version, as etagOf does (lib/viewEtag.ts): the same
 *    answer has the same tag, and any other answer another one. The version moves with every change by anyone, most of
 *    which change nothing this member sees.
 */
import { createHash, hash } from "crypto";
import { derivedOf, packCompany, packedViewEnds, swapped } from "./viewWire";
import type { CompanyRec, View } from "./tableTypes";

export type Kept = { bytes: Buffer; hash: Buffer };
/** Each record's packed JSON as UTF-8, and its SHA-1, kept with the record (a record is never changed once built). */
const kept = new WeakMap<CompanyRec, Kept>();
const COMMA = Buffer.from(",");

export function keptOf(c: CompanyRec): Kept {
  let k = kept.get(c);
  if (k === undefined) {
    // A record that is a shared one with the member's own invite code (derivedOf): the shared record's bytes with the swap.
    const d = derivedOf(c);
    const text = (d && swapped(d, keptOf(d.base).bytes.toString("utf8"))) ?? JSON.stringify(packCompany(c));
    const bytes = Buffer.from(text, "utf8");
    // In one call: an object for each of tens of thousands of records set the collector off in the middle of it.
    k = { bytes, hash: hash("sha1", bytes, "buffer") };
    kept.set(c, k);
  }
  return k;
}

/** Two records read the same on the page. */
export const sameBytes = (a: CompanyRec, b: CompanyRec): boolean => a === b || (keptOf(a).hash.equals(keptOf(b).hash) && keptOf(a).bytes.equals(keptOf(b).bytes));

const marker = (version: string) => `"version":${JSON.stringify(version)}`;
export const withoutVersion = (text: string, version: string) => (version ? text.split(marker(version)).join("") : text);

/** Timings of the last put-together (milliseconds), for the answer's Server-Timing. */
export type BytesTiming = { records: number; made: number; ms: number };

/**
 * The packed view's bytes and ETag. `wait` is called every few records not kept yet and may hand the thread to other
 * requests (lib/stateCopy.ts giveWay): after a restart, or for a member whose every record is their own, that is
 * thousands of records.
 */
export async function packedViewBytes(v: View, wait: () => Promise<void> | void): Promise<{ body: Buffer; etag: string; timing: BytesTiming }> {
  const { parts, length, etag, timing } = await packedViewParts(v, wait);
  return { body: Buffer.concat(parts, length), etag, timing };
}

/** packedViewBytes as its pieces, end to end: the kept bytes of each record and the commas and ends between them. */
async function packedViewParts(v: View, wait: () => Promise<void> | void): Promise<{ parts: Buffer[]; length: number; etag: string; timing: BytesTiming }> {
  const t0 = performance.now();
  const recs: Kept[] = new Array(v.companies.length);
  let made = 0;
  for (let i = 0; i < v.companies.length; i++) {
    const c = v.companies[i];
    if (!kept.has(c) && (++made & 15) === 0) await wait();
    recs[i] = keptOf(c);
  }
  const [before, after] = packedViewEnds(v);
  const version = v.version ?? "";
  const h = createHash("sha1");
  h.update(withoutVersion(before, version), "utf8");
  // Each record's hash (all the same length, so no two lists run together): the tag tells two answers apart whenever their texts differ.
  const parts: Buffer[] = new Array(recs.length * 2 + 1);
  parts[0] = Buffer.from(before, "utf8");
  let n = 1;
  for (let i = 0; i < recs.length; i++) {
    if (i) parts[n++] = COMMA;
    parts[n++] = recs[i].bytes;
    h.update(recs[i].hash);
  }
  parts[n++] = Buffer.from(after, "utf8");
  parts.length = n;
  h.update("\u0000");
  h.update(withoutVersion(after, version), "utf8");
  let length = 0;
  for (const p of parts) length += p.length;
  return { parts, length, etag: `"v1-${h.digest("base64url")}"`, timing: { records: recs.length, made, ms: performance.now() - t0 } };
}
