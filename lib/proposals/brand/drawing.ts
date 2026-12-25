/**
 * An SVG made into pixels in a process of its own (server only): one at a time, and stopped when it takes too long. A drawing
 * library works on the server's own threads and cannot be told to stop, so a drawing that never ends would hold them for good.
 * There, only this process goes, and the next drawing starts another.
 *
 * It starts with the first drawing, goes when idle, holds nothing of the server's settings, and never keeps the server up.
 */
import { spawn, type ChildProcess } from "node:child_process";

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
/** How long one drawing may take, and how long the process may take to start. */
export const DRAW_MS = 3_000;
const START_MS = 15_000;
const IDLE_MS = 15_000;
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
    process.send({ data: r.data, w: r.info.width, h: r.info.height });
  } catch {
    process.send({ failed: true });
  }
});
process.send({ ready: true });
`;

interface Hand {
  child: ChildProcess;
  ready: Promise<boolean>;
  idle: ReturnType<typeof setTimeout> | null;
  /** Told of the answer to the drawing it is at, or null when the process is gone. */
  told: ((m: Made | null) => void) | null;
}
interface Room {
  hand: Hand | null;
  line: Promise<unknown>;
  waiting: number;
}
// One for the whole server, however many times the built app holds this file.
const room: Room = ((globalThis as { __rnDrawing?: Room }).__rnDrawing ??= { hand: null, line: Promise.resolve(), waiting: 0 });

function start(): Hand {
  const child = spawn(process.execPath, ["--max-old-space-size=128", "-e", CODE], { cwd: process.cwd(), env: { PATH: process.env.PATH ?? "", NODE_ENV: "production" }, stdio: ["ignore", "ignore", "ignore", "ipc"], serialization: "advanced" });
  let up: (ok: boolean) => void = () => undefined;
  const h: Hand = { child, ready: new Promise<boolean>((done) => (up = done)), idle: null, told: null };
  child.on("message", (m: { ready?: boolean; failed?: boolean; data?: Uint8Array; w?: number; h?: number }) => {
    if (m.ready) return up(true);
    h.told?.(m.data && m.w && m.h ? { data: Buffer.from(m.data.buffer, m.data.byteOffset, m.data.byteLength), w: m.w, h: m.h } : null);
  });
  const gone = () => {
    if (room.hand === h) room.hand = null;
    if (h.idle) clearTimeout(h.idle);
    up(false);
    h.told?.(null);
  };
  child.on("error", gone);
  child.on("exit", gone);
  return h;
}
/** It keeps the server up only while it draws. */
function hold(h: Hand, on: boolean) {
  if (on) h.child.ref(), h.child.channel?.ref();
  else h.child.unref(), h.child.channel?.unref();
}
const within = async <T>(p: Promise<T>, ms: number, late: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((done) => (timer = setTimeout(() => done(late), ms)))]).finally(() => clearTimeout(timer));
};

async function one(a: Asked): Promise<Made | null> {
  const h = (room.hand ??= start());
  if (h.idle) clearTimeout(h.idle);
  h.idle = null;
  hold(h, true);
  const stop = () => {
    if (room.hand === h) room.hand = null;
    h.child.kill("SIGKILL");
    hold(h, false);
  };
  if (!(await within(h.ready, START_MS, false))) return stop(), null;
  const got = await within(
    new Promise<Made | null>((done) => {
      h.told = done;
      h.child.send(a, (e) => e && done(null));
    }),
    DRAW_MS,
    null,
  );
  h.told = null;
  // No picture, in time or at all: the next drawing gets a process of its own.
  if (!got) return stop(), null;
  hold(h, false);
  h.idle = setTimeout(stop, IDLE_MS);
  h.idle.unref?.();
  return got;
}
/** The drawing, or null: not one, or one that takes too long. Never throws. */
export function drawing(a: Asked): Promise<Made | null> {
  if (room.waiting >= DRAWINGS_WAITING_MOST) return Promise.resolve(null);
  room.waiting++;
  const mine = room.line.then(() => one(a)).catch(() => null).finally(() => void room.waiting--);
  room.line = mine;
  return mine;
}
/** For the checks: the process that draws, if there is one. */
export const drawingPid = (): number | null => room.hand?.child.pid ?? null;
