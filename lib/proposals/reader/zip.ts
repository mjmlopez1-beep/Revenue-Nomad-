/**
 * The parts of a Word or PowerPoint file (a zip) this reader asks for, unpacked within limits: a small
 * file made to unpack into gigabytes stops at the limit instead of filling the server. Only what is
 * asked for is unpacked, so the pictures inside never are.
 */
import { inflateRawSync } from "node:zlib";
import { NotRead } from "./doc";

/** All of one file's words and styles, unpacked. A 200 page Word file is about 6 MB. */
export const UNZIP_MAX_BYTES = 40 * 1024 * 1024;
/** Entries looked through. A long deck with its pictures has a few thousand. */
const ENTRIES_MOST = 20_000;
const BROKEN = "That file did not open. Save it again and try once more.";
const TOO_BIG = "That file is too big once it is open. Save it as a PDF and try again.";

export interface Zip {
  names: string[];
  /** One part's bytes, or null when the file has no such part. */
  open(name: string): Buffer | null;
}

export function zipOf(buf: Buffer): Zip {
  // The list of what is inside sits at the end, within the last 64 KB.
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new NotRead(BROKEN);
  const at = new Map<string, { method: number; size: number; local: number }>();
  const count = Math.min(buf.readUInt16LE(end + 10), ENTRIES_MOST);
  let p = buf.readUInt32LE(end + 16);
  for (let n = 0; n < count && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const len = buf.readUInt16LE(p + 28);
    const name = buf.subarray(p + 46, p + 46 + len).toString("utf8");
    if (!at.has(name)) at.set(name, { method: buf.readUInt16LE(p + 10), size: buf.readUInt32LE(p + 20), local: buf.readUInt32LE(p + 42) });
    p += 46 + len + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  let left = UNZIP_MAX_BYTES;
  return {
    names: [...at.keys()],
    open(name) {
      const e = at.get(name);
      if (!e || e.local + 30 > buf.length || buf.readUInt32LE(e.local) !== 0x04034b50) return null;
      const from = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
      const data = buf.subarray(from, from + e.size);
      let out: Buffer;
      if (e.method === 0) out = data;
      else if (e.method === 8) {
        try {
          out = inflateRawSync(data, { maxOutputLength: Math.max(1, left) });
        } catch (x) {
          throw new NotRead((x as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? TOO_BIG : BROKEN);
        }
      } else return null;
      left -= out.length;
      if (left <= 0) throw new NotRead(TOO_BIG);
      return out;
    },
  };
}
