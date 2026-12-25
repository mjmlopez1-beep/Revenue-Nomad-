/**
 * JSON answers compressed for the browser (Next's own compression does not reach route handlers under `next start`:
 * an answer leaves as it was made). Brotli when the client takes it (every current browser does over https), else
 * gzip, else as it is. GET /api/table and GET /api/paths use it.
 */
import { promisify } from "util";
import { brotliCompress, constants as zc, gzip } from "zlib";

const gz = promisify(gzip);
const br = promisify(brotliCompress);

/** How an answer is compressed. */
export type Enc = "br" | "gzip";

function accepted(acceptEncoding: string | null | undefined): Set<string> {
  const ok = new Set<string>();
  for (const part of (acceptEncoding ?? "").toLowerCase().split(",")) {
    const [name, ...params] = part.trim().split(";");
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    if (name && !(q && Number(q.slice(2)) === 0)) ok.add(name.trim());
  }
  return ok;
}
/** The encoding to answer in, from Accept-Encoding (a coding with q=0 is refused). Null: send it as it is. */
export function encodingOf(acceptEncoding: string | null | undefined): Enc | null {
  const ok = accepted(acceptEncoding);
  return ok.has("br") ? "br" : ok.has("gzip") ? "gzip" : null;
}
/** Whether an answer that is gzip already may be sent. */
export const takesGzip = (acceptEncoding: string | null | undefined): boolean => accepted(acceptEncoding).has("gzip");

/** Smaller than this is sent as it is: compressing saves nothing worth the time. */
export const MIN_COMPRESS = 2048;

/**
 * Brotli quality 6: the member's table comes to about a fifth less than gzip level 6. Measured on a made-up 7,400-company
 * table (2026-12-20): quality 5 sent 474 to 501 KB for Free and trial members, quality 6 sends 455 to 483 KB (under the
 * 500 KB goal) for about a fifth more time (85 to 105 ms), which runs in Node's thread pool, never on the server's thread.
 * Quality 9 doubles that again for 4% less; 11 takes 20 seconds.
 */
export const BROTLI_QUALITY = 6;
/**
 * The text, or its UTF-8 bytes (the table's answer is put together as bytes, lib/viewBytes.ts: handing zlib a string
 * makes it copy the whole text into bytes first, on the server's one thread). The work itself runs off that thread.
 */
export const compressText = async (body: string | Uint8Array, enc: Enc): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(
    enc === "br"
      ? await br(body, {
          params: { [zc.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [zc.BROTLI_PARAM_MODE]: zc.BROTLI_MODE_TEXT, [zc.BROTLI_PARAM_SIZE_HINT]: typeof body === "string" ? Buffer.byteLength(body) : body.byteLength },
        })
      : await gz(body, { level: 6 }),
  );

