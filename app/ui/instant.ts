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
 *  - Leaving the account (`clearTheWay`): Sign out, closing it, and signing out other devices wait for every tap, in every
 *    open tab, first. The order is save, then clear what the browser keeps (ui/whoseTab.ts), then leave.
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
  /** This tap among all of every tab's. */
  id: string;
  /** What it sets, in the member's words, for the line that says it didn't save. */
  what: string;
  key: string;
  show: (s: S) => S;
  save: (leaving: boolean) => Promise<Saved>;
  begun: boolean;
  done: (r: Told<Saved>) => void;
}

const TOO_LATE = "That came too late to save. Try again.";
const CHANNEL = "merlin-saved";
/** This tab, and how many taps it has had. */
const TAB = Math.random().toString(36).slice(2);
let count = 0;
/** This page has saved everything and is leaving the account: a tap now could not be saved, so none is taken. */
let shut = false;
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
  channel.onmessage = (e: MessageEvent<unknown>) => (typeof e.data === "string" ? hear(e.data) : between(e.data as Word));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const names = [...owed];
    owed.clear();
    names.forEach(hear);
  });
  window.addEventListener("pagehide", () => lanes.forEach((l) => l.flush()));
}

/* ---------- leaving the account ---------- */

type Part = { id: string; what: string; /** No answer came, or not a clear one: it may have been saved all the same. */ unsure?: boolean };
/** Only the server's own no says that nothing was saved: never no answer, a broken one, or words with no reason in them. */
export const unsure = (why: string): boolean => !why || /^(Merlin couldn't be reached|Something went wrong in Merlin|Merlin isn't sure|That didn't go through)/.test(why);
/** What tabs say to each other: one is leaving, this one still has taps on their way, this is how they went. */
type Word = { ask: string } | { to: string; tab: string; has: Part[] } | { to: string; tab: string; lost: Part[] };
/** Every tap of this page that is not answered yet. */
const parts = (): Part[] => [...lanes.values()].flatMap((l) => l.unsaved());
/** Waits until nothing here is on its way, a tap made meanwhile included. The ones refused. */
async function allAnswered(but: ReadonlySet<string>): Promise<Part[]> {
  const lost: Part[] = [];
  for (;;) {
    const mine = [...lanes.values()].flatMap((l) => l.answers(but));
    if (!mine.length) return lost;
    for (const x of await Promise.all(mine)) if (x) lost.push(x);
    // What waited for these to be saved goes out in the same moment, before anything that follows here.
    await new Promise((r) => setTimeout(r, 0));
  }
}
let listen: ((w: Word) => void) | null = null;
function between(w: Word) {
  if (!("ask" in w)) return listen?.(w);
  const has = parts();
  if (!has.length) return;
  channel?.postMessage({ to: w.ask, tab: TAB, has } satisfies Word);
  void allAnswered(new Set()).then((lost) => channel?.postMessage({ to: w.ask, tab: TAB, lost } satisfies Word));
}

/** Another tab has this long to say that it has something on its way, and every save this long to be answered. */
const HELLO_MS = 250;
export const LEAVE_WAIT_MS = 12_000;
/** After this long the member is told what they wait for. */
const SAY_MS = 400;
export const SAVING = "Saving your changes";
/** Said once already: a second tap leaves without them. */
const told = new Set<string>();
const list = (xs: Part[]): string => {
  const names = [...new Set(xs.map((x) => x.what))];
  return names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
};
let clearing: Promise<string | null> | null = null;
/**
 * Before this browser leaves the account: every tap in every tab is saved first. `ok`: go, nothing more is taken here.
 * Else `line` says what didn't save, and asking again goes without it. `again`: how to, in the button's words.
 * One that then doesn't leave after all calls `stayHere`.
 * `gone`: the page is shut or left while this still waits. The tap that asked must not be lost with it: what waits goes out first
 * (`flush`), then `gone` sends the sign-out or the close, with keepalive. Nothing is asked of it after that.
 * Asked for again meanwhile (Close my account, then Sign out): they wait together, and each one's `gone` is called.
 * `last`: nobody asked after this one, so it alone may call the leaving off (`stayHere`).
 */
type Leaving = { slow: () => void; again: string; gone: () => void };
const askers: Leaving[] = [];
export async function clearTheWay(o: Leaving): Promise<{ ok: boolean; line: string; last: boolean }> {
  askers.push(o);
  const line = await (clearing ??= clear().finally(() => (clearing = null)));
  const last = askers.at(-1) === o;
  if (last) askers.length = 0;
  return { ok: !line, line: line ? `${line} ${o.again}` : "", last };
}
export const stayHere = (): void => void (shut = false);
/** Null: every tap is saved. Else what may not be, in a line. */
async function clear(): Promise<string | null> {
  open();
  // After open(): its own listener sends what waits before this one.
  let wentOff = false;
  const left = () => {
    shut = true;
    wentOff = true;
    for (const a of askers) a.gone();
    // Brought back as it was by the browser: it is no longer signed in.
    page?.addEventListener("pageshow", () => window.location.reload(), { once: true });
  };
  const page = typeof window === "undefined" ? null : window;
  page?.addEventListener("pagehide", left, { once: true });
  const say = setTimeout(() => askers.at(-1)?.slow(), SAY_MS);
  const lost: Part[] = [];
  /** Tabs that have something on its way, and what. */
  const away = new Map<string, Part[]>();
  let heard: () => void = () => {};
  const me = `${TAB}:${++count}`;
  listen = (w) => {
    if (!("to" in w) || w.to !== me) return;
    if ("has" in w) {
      const left = w.has.filter((x) => !told.has(x.id));
      if (left.length) away.set(w.tab, left);
    } else {
      lost.push(...w.lost.filter((x) => !told.has(x.id)));
      away.delete(w.tab);
    }
    heard();
  };
  channel?.postMessage({ ask: me } satisfies Word);
  const all = (async () => {
    // Heard from now on: one refused while the other tabs are asked counts too.
    const mine = allAnswered(told);
    await new Promise((r) => setTimeout(r, channel ? HELLO_MS : 0));
    lost.push(...(await mine));
    for (;;) {
      lost.push(...(await allAnswered(told)));
      if (!away.size) return true;
      await new Promise<void>((r) => (heard = r));
    }
  })();
  const inTime = await Promise.race([all, new Promise<false>((r) => setTimeout(() => r(false), LEAVE_WAIT_MS))]);
  clearTimeout(say);
  page?.removeEventListener("pagehide", left);
  // It was sent already: whoever asked goes no further.
  if (wentOff) return new Promise(() => {});
  listen = null;
  const late = inTime ? [] : [...parts(), ...[...away.values()].flat()].filter((x) => !told.has(x.id));
  if (!lost.length && !late.length) {
    shut = true;
    return null;
  }
  for (const x of [...lost, ...late]) told.add(x.id);
  return `${lost.length ? `${list(lost)} ${lost.some((x) => x.unsure) ? "may not have saved" : "didn't save"}.` : `${list(late)} ${new Set(late.map((x) => x.what)).size > 1 ? "haven't" : "hasn't"} saved yet.`}`;
}
/** What this page may lose as it leaves now, in one line. Null: nothing, or the member was told. */
export function mayLose(): string | null {
  const left = parts().filter((x) => !told.has(x.id));
  return left.length ? `${list(left)} may not have saved. Sign in to check.` : null;
}

export class Lane<S> {
  private taps: Tap<S>[] = [];
  private subs = new Set<() => void>();
  private readers = new Set<() => void>();
  /** Goes up each time a save landed: a read that began before it may be older than it. */
  private landed = 0;
  /** Goes up with every change to what is shown. */
  n = 0;
  /** `what`: what a tap here sets, in the member's words, where the tap says nothing closer. */
  constructor(
    readonly name: string,
    private readonly what: string,
  ) {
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

  unsaved(): Part[] {
    return this.taps.map(({ id, what }) => ({ id, what }));
  }
  /** One promise for each tap not answered yet: itself when it was refused, null when it was saved or a newer one took over. */
  answers(but: ReadonlySet<string>): Promise<Part | null>[] {
    return this.taps
      .filter((t) => !but.has(t.id))
      .map((t) => new Promise((ok) => { const was = t.done; t.done = (r) => (was(r), ok(r.ok || r.overtaken ? null : { id: t.id, what: t.what, unsure: unsure(r.message) })); }));
  }

  tap<R extends Saved>(t: { key: string; what?: string; show: (s: S) => S; save: (leaving: boolean) => Promise<R> }): Promise<Told<R>> {
    open();
    if (shut) return Promise.resolve({ ok: false, message: TOO_LATE } as Told<R>);
    return new Promise<Told<R>>((resolve) => {
      const tap: Tap<S> = { ...t, id: `${TAB}:${++count}`, what: t.what ?? this.what, begun: false, done: resolve as (r: Told<Saved>) => void };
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
