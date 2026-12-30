"use client";

/**
 * A switch, a check mark or a choice shows what was tapped at once, and saves behind it. One way for the whole app.
 *
 * A Lane holds what a member tapped and the server has not kept yet, over the copy of the server's data the page has:
 *  - `over(copy)` is what the page draws: the copy, with every tap not yet saved laid on it.
 *  - `tap(...)` lays a tap on it now and saves it. Saves go one after the other, so the server ends on the last tap
 *    whatever order its answers would have come back in. A tap on something that still waits takes the older tap's place.
 *  - Saved, the server's answer takes the tap's place in the same draw (`land`). Refused, the tap comes off, so the
 *    control goes back. The caller says why in one line, unless a newer tap on the same thing overtook it (`overtaken`).
 *  - Another tab of this browser hears that something was saved and reads it again (`elsewhere`).
 *  - Left for another page or closed: what still waits is sent at once.
 *
 * Not for what costs credits or can't be undone: that waits for the server, and its button says it is working.
 */
import { useEffect, useReducer } from "react";

export const NOT_SAVED = "That didn't go through. Try again.";
export const UNREACHED = "Merlin couldn't be reached. Check your connection and try again.";

export interface Saved {
  ok: boolean;
  /** The server's words, or why it was refused. */
  message: string;
  /** Puts the server's answer in the page's copy. Runs as the tap comes off, so nothing flashes in between. */
  land?: () => void;
}
export type Told<R extends Saved> = R & { /** A newer tap on the same thing came after it: there is nothing to say about this one. */ overtaken?: boolean };

interface Tap<S> {
  key: string;
  show: (s: S) => S;
  save: (leaving: boolean) => Promise<Saved>;
  begun: boolean;
  done: (r: Told<Saved>) => void;
}

const CHANNEL = "merlin-saved";
const lanes = new Map<string, Lane<never>>();
let channel: BroadcastChannel | null = null;
/** What another tab saved while this one was out of sight: read again when it is back. */
const owed = new Set<string>();
function hear(name: string) {
  if (document.visibilityState !== "visible") return void owed.add(name);
  lanes.get(name)?.readAgain();
}
function open() {
  if (channel || typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (e: MessageEvent<unknown>) => typeof e.data === "string" && hear(e.data);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const names = [...owed];
    owed.clear();
    names.forEach(hear);
  });
  window.addEventListener("pagehide", () => lanes.forEach((l) => l.flush()));
}

export class Lane<S> {
  private taps: Tap<S>[] = [];
  private subs = new Set<() => void>();
  private readers = new Set<() => void>();
  /** Goes up each time a save landed: a read that began before it may be older than it. */
  private landed = 0;
  /** Goes up with every change to what is shown. */
  n = 0;
  constructor(readonly name: string) {
    lanes.set(name, this as unknown as Lane<never>);
  }

  over<T extends S>(s: T): T {
    let x: S = s;
    for (const t of this.taps) x = t.show(x);
    return x as T;
  }
  /** Something tapped is not saved yet. */
  get waiting(): boolean {
    return this.taps.length > 0;
  }
  subscribe(f: () => void): () => void {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  }
  /** Called when another tab saved something in this lane. */
  elsewhere(f: () => void): () => void {
    open();
    this.readers.add(f);
    return () => void this.readers.delete(f);
  }
  readAgain() {
    this.readers.forEach((f) => f());
  }
  private tell() {
    this.n++;
    this.subs.forEach((f) => f());
  }

  tap<R extends Saved>(t: { key: string; show: (s: S) => S; save: (leaving: boolean) => Promise<R> }): Promise<Told<R>> {
    open();
    return new Promise<Told<R>>((resolve) => {
      const tap: Tap<S> = { ...t, begun: false, done: resolve as (r: Told<Saved>) => void };
      const old = this.taps.find((x) => x.key === t.key && !x.begun);
      if (old) {
        // It never went out: the newer tap goes instead, and answers for both.
        this.taps = this.taps.filter((x) => x !== old);
        const mine = tap.done;
        tap.done = (r) => (mine(r), old.done({ ...r, overtaken: true }));
      }
      this.taps.push(tap);
      this.tell();
      this.next();
    });
  }

  private next() {
    if (this.taps.some((t) => t.begun)) return;
    const t = this.taps[0];
    if (t) void this.run(t, false);
  }
  private async run(t: Tap<S>, leaving: boolean) {
    t.begun = true;
    let r: Saved;
    try {
      r = await t.save(leaving);
    } catch {
      r = { ok: false, message: NOT_SAVED };
    }
    const overtaken = this.taps.some((x) => x !== t && x.key === t.key);
    this.taps = this.taps.filter((x) => x !== t);
    if (r.ok) this.landed++;
    r.land?.();
    this.tell();
    t.done(overtaken ? { ...r, overtaken: true } : r);
    if (r.ok && !this.taps.length) channel?.postMessage(this.name);
    this.next();
  }
  /** Every tap so far is answered. False when one was refused: what comes next may not be what the member sees. */
  async settled(): Promise<boolean> {
    const mine = this.taps.map((t) => new Promise<boolean>((ok) => { const was = t.done; t.done = (r) => (was(r), ok(r.ok || !!r.overtaken)); }));
    return (await Promise.all(mine)).every(Boolean);
  }
  /** The page is going away: what still waits goes out now. */
  flush() {
    for (const t of this.taps) if (!t.begun) void this.run(t, true);
  }

  /** Reads the server's copy. One that began before a save landed is read again, so it never puts the older answer back. */
  async read<T>(get: () => Promise<T>): Promise<T> {
    for (let k = 0; k < 4; k++) {
      const at = this.landed;
      const v = await get();
      if (at === this.landed) return v;
    }
    return get();
  }
}

/** What the page draws from its copy of a lane's data: the copy with every tap not yet saved on it. */
export function useOver<S, T extends S>(lane: Lane<S>, copy: T): T;
export function useOver<S, T extends S>(lane: Lane<S>, copy: T | null): T | null;
export function useOver<S, T extends S>(lane: Lane<S>, copy: T | null): T | null {
  useLane(lane);
  return copy === null ? null : lane.over(copy);
}
/** Draws again with every tap in this lane, for a page that lays them on several things itself (`lane.over(each)`). */
export function useLane(lane: { subscribe(f: () => void): () => void }) {
  const [, draw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => lane.subscribe(draw), [lane]);
}
/** Reads this lane's data again when another tab saved something in it. */
export function useElsewhere(lane: Lane<never> | { elsewhere(f: () => void): () => void }, read: () => void) {
  useEffect(() => lane.elsewhere(read));
}
