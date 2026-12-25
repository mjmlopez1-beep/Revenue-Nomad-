/**
 * An SVG made into pixels in a process of its own (server only): one at a time, and stopped when it takes too long. A drawing
 * library works on the server's own threads and cannot be told to stop, so a drawing that never ends would hold them for good.
 * There, only this process goes, and the next drawing starts another (lib/apart/apart.ts, shared with the files a member uploads).
 */
import { apart } from "../../apart/apart";

export interface Asked {
  svg: Buffer;
  /** Drawn inside this size, never larger than it is. Not given: as large as it says it is. */
  w?: number;
  h?: number;
  /** Larger than it says it is, too. */
  grow?: boolean;
  /** The pixels themselves, or a PNG file. */
  as: "pixels" | "png";
}
export interface Made {
  data: Buffer;
  w: number;
  h: number;
}
/** How long one drawing may take. */
export const DRAW_MS = 3_000;
/** How many drawings may wait for their turn: past that the caller goes without, and asks the member. */
export const DRAWINGS_WAITING_MOST = 200;

/** Kept as text, like lib/squeezer.ts: it needs only the drawing library, found from the folder the server runs in. */
const CODE = `
const stop = () => process.kill(process.pid, "SIGKILL");
process.on("disconnect", stop);
let sharp;
try { sharp = require("sharp"); sharp.cache(false); sharp.concurrency(1); } catch { stop(); }
process.on("message", async (m) => {
  try {
    let p = sharp(Buffer.from(m.svg), { failOn: "error", limitInputPixels: 40000000, animated: false });
    if (m.w) p = p.resize(m.w, m.h, { fit: "inside", withoutEnlargement: !m.grow });
    p = m.as === "png" ? p.png({ compressionLevel: 9 }) : p.toColourspace("srgb").ensureAlpha().raw();
    const r = await p.toBuffer({ resolveWithObject: true });
    process.send({ out: { data: r.data, w: r.info.width, h: r.info.height } });
  } catch {
    process.send({ failed: true });
  }
});
process.send({ ready: true });
`;

const hand = apart<Asked, Made>({ name: "drawing", start: () => ["--max-old-space-size=128", "-e", CODE], ms: DRAW_MS, waiting: DRAWINGS_WAITING_MOST });

/** The drawing, or null: not one, or one that takes too long. Never throws. */
export async function drawing(a: Asked): Promise<Made | null> {
  const m = (await hand.ask(a)).out;
  return m && m.w && m.h ? { ...m, data: Buffer.from(m.data.buffer, m.data.byteOffset, m.data.byteLength) } : null;
}
/** For the checks: the process that draws, if there is one. */
export const drawingPid = hand.pid;
