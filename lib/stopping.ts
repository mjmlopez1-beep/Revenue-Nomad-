/**
 * How Merlin stops for an update. While the old one stops nobody can reach the new one (one volume, one process), so what is
 * open must never keep it here:
 *
 *   nobody asked anything on it   closed at once: a browser's spare connection, and one kept open after its answer (Node waits 5
 *                                 seconds for that one, and for the spare one until the browser gives it up).
 *   a live line                   closed at once (`onStopping`): Messages, a proposal as it is written. The pages come back by themselves.
 *   a request under way           finishes, and its connection closes with the answer. A read gets READS_MS, a save the whole STOP_MS.
 *   work with no request          (`beforeGone`) is waited for, as long as a save.
 *
 * STOP_MS after the signal the process ends whatever is left: what changed and is not on the disk yet is written as it goes
 * (lib/table.ts flushAtExit), as at every end. Railway ends it at 30 seconds (railway.json), scripts/start.mjs at 25.
 *
 * Next answers the signal itself: it takes no new connection, waits until the last one is closed, then exits. This only closes them.
 */
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";

export const STOP_MS = 8_000;
export const READS_MS = 2_500;

interface Stops {
  stopping: boolean;
  /** Each connection, with the requests on it that are not answered yet: true for one that may save. */
  open: Map<Socket, Map<ServerResponse, boolean>>;
  closers: Set<() => void>;
  work: Set<Promise<unknown>>;
}
// One for the process: the server holds more than one copy of a module.
const g = globalThis as { __merlinStops?: Stops };
const stops = (): Stops => (g.__merlinStops ??= { stopping: false, open: new Map(), closers: new Set(), work: new Set() });

export const isStopping = (): boolean => stops().stopping;
/** Called once, as Merlin is asked to stop. The way to take it off. */
export function onStopping(f: () => void): () => void {
  stops().closers.add(f);
  return () => void stops().closers.delete(f);
}
/** Work nobody's request waits for: Merlin stops once it is done. */
export function beforeGone(p: Promise<unknown>): void {
  const s = stops();
  s.work.add(p);
  void p.catch(() => {}).then(() => s.work.delete(p));
}

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Every connection and request of this process's servers, from its start. Once per process. */
export function watchStops(): void {
  const s = stops();
  const proto = http.Server.prototype as unknown as { emit: (event: string, ...args: unknown[]) => boolean; close: (done?: (e?: Error) => void) => http.Server; __merlinStops?: boolean };
  if (proto.__merlinStops) return;
  proto.__merlinStops = true;

  const knows = (c: Socket) => {
    let on = s.open.get(c);
    if (!on) {
      s.open.set(c, (on = new Map()));
      c.once("close", () => s.open.delete(c));
    }
    return on;
  };
  const emit = proto.emit;
  proto.emit = function (this: unknown, event: string, ...args: unknown[]) {
    if (event === "connection") knows(args[0] as Socket);
    else if (event === "request") {
      const [req, res] = args as [IncomingMessage, ServerResponse];
      const c = req.socket;
      const on = knows(c);
      on.set(res, !READS.has(req.method ?? ""));
      if (s.stopping) res.shouldKeepAlive = false;
      res.once("close", () => {
        on.delete(res);
        // What was written still goes out first.
        if (s.stopping && !on.size) c.destroySoon();
      });
    }
    return emit.call(this, event, ...args);
  };
  // Next exits when the server says it is closed: not before the work that no request waits for.
  const close = proto.close;
  proto.close = function (this: http.Server, done?: (e?: Error) => void) {
    return close.call(this, done && ((e) => void Promise.allSettled([...s.work]).then(() => done(e))));
  };

  const stop = () => {
    if (s.stopping) return;
    s.stopping = true;
    const t0 = Date.now();
    for (const f of s.closers) {
      try {
        f();
      } catch {
        /* the others still close */
      }
    }
    for (const [c, on] of s.open) {
      if (!on.size) c.destroy();
      // Said in the answer, so whoever is between never sends another request on it.
      else for (const res of on.keys()) if (!res.headersSent) res.shouldKeepAlive = false;
    }
    setTimeout(() => {
      for (const [c, on] of s.open) if (![...on.values()].some(Boolean)) c.destroy();
    }, READS_MS).unref();
    setTimeout(() => {
      const left = [...s.open.values()].reduce((n, on) => n + on.size, 0);
      console.log(`stop: ended after ${Date.now() - t0} ms with ${left} request${left === 1 ? "" : "s"} not finished`);
      process.exit(0);
    }, STOP_MS).unref();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
