/**
 * The words on a PDF's pages and where each sits, read with pdf.js in a thread of its own. A file a
 * stranger made can be built to never finish or to fill the memory, and pdf.js can't be interrupted
 * inside a page: so the thread is watched, and stopped at READ_MS_MOST or MEMORY_MOST. The server goes
 * on answering everyone else meanwhile.
 *
 * When no thread can start (pdf.js is not on the disk beside the server), the pages are read here
 * instead, one at a time, letting other work in between: slower to stop, the same words.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { pdfjsNode } from "../../documents/pdfjsNode";
import { Locked, NotRead } from "./doc";

export const PDF_PAGES = 60;
export const READ_MS_MOST = 15_000;
/** What one file may take while it is read. A 60 page designed proposal takes about 150 MB. */
const MEMORY_MOST = 700 * 1024 * 1024;
/** Pieces of text on one page. A dense page has about 2,000. */
const PIECES_MOST = 15_000;
/** Files read at once. The next one waits its turn. */
const THREADS = 2;

export interface RawItem {
  str: string;
  /** Its left edge, and its baseline measured up from the bottom of the page as it is shown. */
  x: number;
  y: number;
  w: number;
  size: number;
  font: string;
  /** What the maker typed between it and the piece before it, when that can be told: a space, or nothing. */
  after?: " " | "";
  /** The color it is set in ("#1f4e79"), when that can be told. */
  ink?: string;
}
export interface RawPage {
  w: number;
  h: number;
  items: RawItem[];
  /** The name behind each font the page uses. */
  fonts: Record<string, string>;
  /** The area each fill color covers. */
  fills: [string, number][];
  /** Small filled shapes, by their middle and size: the dots of a list drawn, not typed. */
  dots: [number, number, number][];
  /** Larger filled shapes, in the order they are drawn: left, bottom, right, top, measured like the words. */
  panels: [number, number, number, number][];
}
type Sent = { page: RawPage } | { done: true } | { error: "locked" | "broken" | "code"; why?: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Every page, one by one, handed to `send`. Sent to the thread as its own text, so it uses nothing from
 * outside itself: no imports, no constants of this file.
 */
async function pull(pdfjs: any, data: Uint8Array, pagesMost: number, piecesMost: number, send: (m: any) => void | Promise<void>): Promise<void> {
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, verbosity: 0, fontExtraProperties: true, maxImageSize: 1 });
  let doc: any;
  try {
    doc = await task.promise;
  } catch (e: any) {
    const name = String(e?.name ?? "");
    await send({ error: name === "PasswordException" ? "locked" : name === "ReferenceError" ? "code" : "broken", why: name });
    return;
  }
  const O = pdfjs.OPS;
  const paints = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const by = (m: number[], t: ArrayLike<number>) => [m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3], m[1] * t[2] + m[3] * t[3], m[0] * t[4] + m[2] * t[5] + m[4], m[1] * t[4] + m[3] * t[5] + m[5]];
  const last = Math.min(doc.numPages, pagesMost);
  for (let i = 1; i <= last; i++) {
    const page = await doc.getPage(i);
    const v = page.getViewport({ scale: 1 });
    const area = Math.max(1, v.width * v.height);
    // The shapes drawn, for the colors: also what loads the fonts' names.
    const ops = await page.getOperatorList();
    const fills = new Map<string, number>();
    const dots: [number, number, number][] = [];
    const panels: [number, number, number, number][] = [];
    let m = [1, 0, 0, 1, 0, 0];
    let color = "#000000";
    const keep: { m: number[]; color: string }[] = [];
    // Every letter drawn, with the spaces the maker typed. pdf.js adds its own between capitals set wide apart.
    let drawn = "";
    const inks: [number, string][] = [];
    for (let k = 0; k < ops.fnArray.length; k++) {
      const fn = ops.fnArray[k];
      const a = ops.argsArray[k];
      if (fn === O.save) {
        if (keep.length < 500) keep.push({ m, color });
      } else if (fn === O.restore) {
        const was = keep.pop();
        m = was ? was.m : [1, 0, 0, 1, 0, 0];
        if (was) color = was.color;
      } else if (fn === O.showText) {
        if (drawn.length < 200000 && a && a[0]) {
          if (!inks.length || inks[inks.length - 1][1] !== color) inks.push([drawn.length, color]);
          for (const g of a[0]) if (g && typeof g.unicode === "string") drawn += g.unicode;
        }
      } else if (fn === O.transform) m = by(m, a);
      else if (fn === O.setFillRGBColor) {
        if (typeof a[0] === "string" && /^#[0-9a-f]{6}$/i.test(a[0])) color = a[0].toLowerCase();
      } else if (fn === O.constructPath && paints.has(a[0])) {
        const box = a[2];
        if (!box || box.length < 4) continue;
        const w = Math.abs((box[2] - box[0]) * m[0]) + Math.abs((box[3] - box[1]) * m[2]);
        const h = Math.abs((box[2] - box[0]) * m[1]) + Math.abs((box[3] - box[1]) * m[3]);
        if (!Number.isFinite(w * h)) continue;
        fills.set(color, (fills.get(color) ?? 0) + Math.min(w * h, area));
        if (w >= 1.2 && h >= 1.2 && w < 34 && h < 34 && Math.abs(w - h) < Math.max(w, h) * 0.35 && dots.length < 3000) {
          const c = by(v.transform, by(m, [1, 0, 0, 1, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2]));
          dots.push([c[4], v.height - c[5], Math.max(w, h)]);
        } else if (w > 80 && h > 36 && panels.length < 400) {
          const t = by(v.transform, m);
          const xs = [t[0] * box[0] + t[2] * box[1] + t[4], t[0] * box[2] + t[2] * box[3] + t[4]];
          const ys = [t[1] * box[0] + t[3] * box[1] + t[5], t[1] * box[2] + t[3] * box[3] + t[5]];
          panels.push([Math.max(0, Math.min(xs[0], xs[1])), v.height - Math.min(v.height, Math.max(ys[0], ys[1])), Math.min(v.width, Math.max(xs[0], xs[1])), v.height - Math.max(0, Math.min(ys[0], ys[1]))]);
        }
      }
    }
    const got = (await page.getTextContent()).items;
    const items: any[] = [];
    const fonts: Record<string, string> = {};
    const letters: number[] = [];
    let solid = "";
    for (let k = 0; k < drawn.length; k++)
      if (drawn.charCodeAt(k) > 32 && drawn[k] !== "\u00a0") {
        letters.push(k);
        solid += drawn[k];
      }
    let seen = 0;
    let end = -9;
    let tint = 0;
    for (const q of got) {
      if (items.length >= piecesMost) break;
      if (typeof q.str !== "string" || !q.str.trim()) continue;
      let str = q.str;
      let after: string | undefined;
      let ink: string | undefined;
      const flat = str.replace(/\s+/g, "");
      const from = flat.length < 400 ? solid.indexOf(flat, seen) : -1;
      if (from >= 0 && from - seen < 3000) {
        const a = letters[from];
        const z = letters[from + flat.length - 1];
        const bits = str.trim().split(/\s+/);
        const wide = (bits.length >= 3 && bits.filter((b: string) => b.length <= 2).length >= bits.length * 0.7 && flat.length / bits.length < 2.2) || (bits.length === 2 && (flat.length === 2 || (flat.length === 3 && /^[A-Z] [A-Z]?[A-Z.:]$/.test(str.trim()))));
        while (tint + 1 < inks.length && inks[tint + 1][0] <= a) tint++;
        ink = inks[tint] && inks[tint][1];
        if (wide) str = drawn.slice(a, z + 1).replace(/\s+/g, " ");
        if (from === seen && end >= 0) {
          if (a - end > 1) after = " ";
          else if (wide || flat.length < 3) after = "";
        }
        seen = from + flat.length;
        end = z;
      } else end = -9;
      // Where it lands on the page as a person sees it, turned pages included.
      const t = by(v.transform, q.transform);
      if (t[0] <= 0 || Math.abs(t[1]) > Math.abs(t[0]) * 0.02 || t[4] < -5 || t[4] > v.width + 5 || t[5] < -5 || t[5] > v.height + 5) continue;
      if (Math.abs(t[2]) > Math.abs(t[3]) * 0.5 + 0.01) continue;
      items.push({ str: str.slice(0, 2000), x: t[4], y: v.height - t[5], w: q.width, size: Math.abs(q.height) || Math.hypot(t[2], t[3]), font: q.fontName, ...(after === undefined ? {} : { after }), ...(ink === undefined ? {} : { ink }) });
      if (!(q.fontName in fonts)) {
        let name = "";
        try {
          name = String(page.commonObjs.get(q.fontName)?.name ?? "");
        } catch {
          /* not loaded: its size and place still say what the line is */
        }
        fonts[q.fontName] = name.slice(0, 120);
      }
    }
    page.cleanup();
    await send({ page: { w: v.width, h: v.height, items, fonts, fills: [...fills], dots, panels } });
  }
  await task.destroy();
  await send({ done: true });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const SLOW = "That file took too long to read. Try the Word file, or a shorter PDF.";
const HEAVY = "That file is too big once it is open. Try the Word file, or a shorter PDF.";
const BROKEN = "That PDF did not open. Save it again and try once more.";

/** pdf.js on the disk: beside the server once it is built (next.config.ts sends it along), in node_modules here. */
function onDisk(): string | null {
  const dir = path.join(process.cwd(), "node_modules", "pdfjs-dist", "legacy", "build");
  return existsSync(path.join(dir, "pdf.mjs")) && existsSync(path.join(dir, "pdf.worker.mjs")) ? dir : null;
}
const threadCode = (dir: string) => `
const { parentPort, workerData } = require("node:worker_threads");
const __name = (f) => f;
(async () => {
  globalThis.pdfjsWorker = await import(${JSON.stringify(pathToFileURL(path.join(dir, "pdf.worker.mjs")).href)});
  const pdfjs = await import(${JSON.stringify(pathToFileURL(path.join(dir, "pdf.mjs")).href)});
  parentPort.postMessage({ ready: true });
  const pull = ${pull.toString()};
  try {
    await pull(pdfjs, workerData.bytes, workerData.pages, workerData.pieces, (m) => parentPort.postMessage(m));
  } catch (e) {
    parentPort.postMessage({ error: e && e.name === "ReferenceError" ? "code" : "broken", why: e && e.name });
  }
})();
`;

/** Threads don't work here, and why: every file is read in this one from then on. For the tests and a log line. */
let noThread: string | null = null;
let told = false;
export const threadTrouble = () => noThread;
let busy = 0;
const waiting: (() => void)[] = [];
const turn = () => (busy < THREADS ? Promise.resolve(void busy++) : new Promise<void>((go) => waiting.push(go)));
const over = () => {
  const next = waiting.shift();
  if (next) next();
  else busy--;
};

type HeapOf = { getHeapStatistics?: () => Promise<{ external_memory?: number; total_heap_size?: number }> };
/** The pages, or null when no thread could start. */
function inThread(buf: Buffer, dir: string): Promise<RawPage[] | null> {
  return new Promise((yes, no) => {
    const pages: RawPage[] = [];
    let ready = false;
    let over = false;
    let w: Worker;
    try {
      w = new Worker(threadCode(dir), { eval: true, execArgv: [], env: {}, stdout: true, stderr: true, workerData: { bytes: new Uint8Array(buf), pages: PDF_PAGES, pieces: PIECES_MOST }, resourceLimits: { maxOldGenerationSizeMb: 384, maxYoungGenerationSizeMb: 48 } });
    } catch (e) {
      noThread = String((e as Error)?.message ?? e).slice(0, 200);
      return yes(null);
    }
    const end = (f: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(late);
      clearInterval(look);
      void w.terminate();
      f();
    };
    // What pdf.js says about a file stays out of the logs.
    w.stdout.resume();
    w.stderr.resume();
    const late = setTimeout(() => end(() => (ready ? no(new NotRead(SLOW)) : ((noThread = "slow to start"), yes(null)))), READ_MS_MOST);
    const look = setInterval(() => {
      void (w as unknown as HeapOf).getHeapStatistics?.().then(
        (s) => ((s.external_memory ?? 0) + (s.total_heap_size ?? 0) > MEMORY_MOST ? end(() => no(new NotRead(HEAVY))) : undefined),
        () => undefined,
      );
    }, 100);
    const code = (why: string) => end(() => ((noThread = why), yes(null)));
    w.on("message", (m: Sent | { ready: true }) => {
      if ("ready" in m) ready = true;
      else if ("page" in m) pages.push(m.page);
      else if ("done" in m) end(() => yes(pages));
      else if (m.error === "code") code(`pdf.js in a thread: ${m.why}`);
      else end(() => no(m.error === "locked" ? new Locked("That PDF has a password. Save a copy without one and try again.") : pages.length ? new Half(pages) : new NotRead(BROKEN)));
    });
    w.on("error", (e) => (ready ? end(() => no(new NotRead((e as { code?: string }).code === "ERR_WORKER_OUT_OF_MEMORY" ? HEAVY : BROKEN))) : code(String(e?.message ?? e).slice(0, 200))));
    w.on("exit", () => (ready ? end(() => no(new NotRead(BROKEN))) : code("stopped before it was ready")));
  });
}
/** Some pages came, then one that is broken: what was read is still the member's proposal. */
class Half extends Error {
  constructor(public pages: RawPage[]) {
    super();
  }
}

async function here(buf: Buffer): Promise<RawPage[]> {
  const pages: RawPage[] = [];
  let bad: string | null = null;
  const until = Date.now() + READ_MS_MOST;
  const pdfjs = await pdfjsNode();
  try {
    await pull(pdfjs, new Uint8Array(buf), PDF_PAGES, PIECES_MOST, async (m: Sent) => {
      if ("page" in m) pages.push(m.page);
      else if ("error" in m) bad = m.error;
      if (Date.now() > until) throw new NotRead(SLOW);
      await new Promise((go) => setImmediate(go));
    });
  } catch (e) {
    if (e instanceof NotRead) throw e;
    bad = "broken";
  }
  if (bad === "locked") throw new Locked("That PDF has a password. Save a copy without one and try again.");
  if (bad && !pages.length) throw new NotRead(BROKEN);
  return pages;
}

export async function pdfPages(buf: Buffer): Promise<RawPage[]> {
  await turn();
  try {
    const dir = noThread ? null : onDisk();
    const got = dir ? await inThread(buf, dir) : null;
    // Read here instead, page by page. Said once, without a word of the file: the server should not have to.
    if (!got && !told) (told = true), console.error("pdf reader: its thread did not start", noThread ?? "its files are not there");
    return got ?? (await here(buf));
  } catch (e) {
    if (e instanceof Half) return e.pages;
    throw e;
  } finally {
    over();
  }
}
