/**
 * Work on something a stranger made, in a process of its own (server only): one at a time, and stopped when it takes too long.
 * Merlin serves everyone from one thread, and neither a pattern over a made-up line nor a drawing library can be told to stop.
 * There, only this process goes, and the next piece of work starts another.
 *
 * The process starts with the first piece of work, goes when idle, holds nothing of the server's settings, and never keeps the
 * server up. It says `{ ready: true }` once, then answers each message with `{ out }`, or `{ failed: true }`.
 *
 * Who uses it: lib/apart/files.ts (what is read out of a member's file), lib/proposals/brand/drawing.ts (an SVG made into pixels).
 */
import { spawn, type ChildProcess } from "node:child_process";

export interface Kind {
  /** One room for the whole server, however many times the built app holds this file. */
  name: string;
  /** What node is started with: its memory, and the file or the code. */
  start: () => string[];
  /** How long one piece of work may take. */
  ms: number;
  /** How many may wait for their turn: past that the caller goes without. */
  waiting: number;
  /** How many of them may be one member's. Absent: no limit of their own. */
  each?: number;
}
/** Why there is no answer: it took too long (or all of its memory), it could not be done, too many wait, too many of this member's wait, or no process would start. */
export type Without = "late" | "failed" | "full" | "yours" | "down";
export type Answer<R> = { out: R; why?: undefined } | { out?: undefined; why: Without };

/** How long the process may take to start, and to wait for more. */
const START_MS = 15_000;
const IDLE_MS = 15_000;

interface Hand {
  child: ChildProcess;
  ready: Promise<boolean>;
  idle: ReturnType<typeof setTimeout> | null;
  /** Told of the answer to the work it is at. */
  told: ((m: Answer<unknown>) => void) | null;
}
interface Turn {
  who: string;
  go: () => void;
}
interface Room {
  hand: Hand | null;
  busy: boolean;
  /** When each member last had a turn, as a count, oldest first. */
  had: Map<string, number>;
  turns: number;
  line: Turn[];
}
/** Members whose last turn is remembered. The oldest goes first, and counts as never served: it is still before all the others. */
const REMEMBERED = 1_000;
const rooms = ((globalThis as { __rnApart?: Record<string, Room> }).__rnApart ??= {});

const within = async <T>(p: Promise<T>, ms: number, late: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((done) => (timer = setTimeout(() => done(late), ms)))]).finally(() => clearTimeout(timer));
};
/** It keeps the server up only while it works. */
function hold(h: Hand, on: boolean) {
  if (on) h.child.ref(), h.child.channel?.ref();
  else h.child.unref(), h.child.channel?.unref();
}

export function apart<A extends object, R>(kind: Kind) {
  const room: Room = (rooms[kind.name] ??= { hand: null, busy: false, had: new Map(), turns: 0, line: [] });

  function start(): Hand {
    const child = spawn(process.execPath, kind.start(), { cwd: process.cwd(), env: { PATH: process.env.PATH ?? "", NODE_ENV: "production" }, stdio: ["ignore", "ignore", "ignore", "ipc"], serialization: "advanced" });
    let up: (ok: boolean) => void = () => undefined;
    const h: Hand = { child, ready: new Promise<boolean>((done) => (up = done)), idle: null, told: null };
    child.on("message", (m: { ready?: true; failed?: true; out?: unknown }) => (m.ready ? up(true) : h.told?.(m.failed ? { why: "failed" } : { out: m.out })));
    const gone = () => {
      if (room.hand === h) room.hand = null;
      if (h.idle) clearTimeout(h.idle);
      up(false);
      h.told?.({ why: "late" });
    };
    child.on("error", gone);
    child.on("exit", gone);
    return h;
  }

  async function one(a: A): Promise<Answer<R>> {
    const h = (room.hand ??= start());
    if (h.idle) clearTimeout(h.idle);
    h.idle = null;
    hold(h, true);
    const stop = () => {
      if (room.hand === h) room.hand = null;
      h.child.kill("SIGKILL");
      hold(h, false);
    };
    if (!(await within(h.ready, START_MS, false))) return stop(), { why: "down" };
    const got = await within<Answer<unknown>>(
      new Promise((done) => {
        h.told = done;
        h.child.send(a, (e) => e && done({ why: "failed" }));
      }),
      kind.ms,
      { why: "late" }
    );
    h.told = null;
    // No answer, in time or at all: the next piece of work gets a process of its own.
    if (got.why) return stop(), got;
    hold(h, false);
    h.idle = setTimeout(stop, IDLE_MS);
    h.idle.unref?.();
    return got as Answer<R>;
  }

  function serve(who: string) {
    room.busy = true;
    room.had.delete(who);
    room.had.set(who, ++room.turns);
    if (room.had.size > REMEMBERED) room.had.delete(room.had.keys().next().value!);
  }
  /** Whoever was served longest ago, and first of all whoever never was. Each member's own work stays in its order. */
  function nextTurn(): Turn | undefined {
    let k = 0;
    room.line.forEach((t, i) => (room.had.get(t.who) ?? 0) < (room.had.get(room.line[k].who) ?? 0) && (k = i));
    return room.line.splice(k, 1)[0];
  }

  return {
    /** The answer, or why there is none. Never throws. `who`: the turn goes to the member served longest ago, so nobody's many files hold up another. */
    async ask(a: A, who = ""): Promise<Answer<R>> {
      if (room.busy) {
        if (kind.each && who && room.line.filter((t) => t.who === who).length >= kind.each) return { why: "yours" };
        if (room.line.length >= kind.waiting) return { why: "full" };
        await new Promise<void>((go) => room.line.push({ who, go }));
      } else serve(who);
      try {
        return await one(a);
      } catch {
        return { why: "failed" };
      } finally {
        const next = nextTurn();
        if (next) serve(next.who), next.go();
        else room.busy = false;
      }
    },
    /** For the checks: the process at work, if there is one. */
    pid: (): number | null => room.hand?.child.pid ?? null,
  };
}
