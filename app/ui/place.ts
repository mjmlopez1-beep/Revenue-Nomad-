"use client";

/**
 * Where the member was (owner, Dec 30, 2026): "If I look into something and go back, I am exactly where I left off."
 * The one place in the app that keeps it. Back, Forward and a reload all return to one of the browser's history entries, so
 * each entry has a short id (`rnk` in its state) and what the page had chosen there is kept under that id in this tab's
 * storage: tabs, filters, search words, the open drawer, a mode, and how far down the page was.
 *
 *   usePlace(name, start, opts)   useState for one such choice. Name it by its page: "pipeline.view".
 *   useMore(name, of, start)      how many rows "Show more" has opened, for the list that `of` names.
 *   usePlaceSet(name)             a few choices that are on, as a Set.
 *   usePlaceOf(name, home, store) a choice another page may set before it opens this one.
 *   usePlaceScroll(name, ref)     the scroll of a box that scrolls on its own. The page's own scroll needs nothing.
 *   goBack(fixed)                 every in-app Back button: the entry the member came from when that is Merlin, else `fixed`.
 *   toTop()                       the page on screen from its top. window.scrollTo moves nothing on a computer.
 *   openHere()                    a view inside a page (a person on Warm Paths): an entry of its own, so Back leaves only that view.
 *   usePlaceShell(who, screen)    the shell only: whose page this is and which page is drawn.
 *
 * The rules it holds:
 *   A page opened by a tap is a new entry, so it opens fresh. A second tab opened from a link has no id, so it does too.
 *   Ids and choices only. Text over 200 letters, and anything that is not a choice, is not kept (`keepable`).
 *   Every entry is one member's. Another member's, "See what members see", and sign-out find nothing (forgetPlaces).
 *   An overlay's entry (layer.tsx, `tpSheet`) is the page under it: same id.
 *   One component that shows many things (a company, a pod) has the thing's id in the name: "pod.stage.<id>".
 *   Reading a kept drawer only draws it. Opening one for credits, or marking it seen, belongs to the tap, never to a value.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dropTyped, ended, keepTyped, onEnd, readTyped } from "./keptText";

type Json = string | number | boolean | null | string[];
interface Rec {
  /** Whose. */
  w?: string;
  /** The page drawn. Absent: an entry the member never saw. */
  s?: string;
  /** The choices, by name. */
  v: Record<string, Json>;
  /** The names that are an open drawer or sheet. */
  o?: string[];
  y?: number;
  /** The entry right under it, when this app put it there. */
  from?: string;
}
const STORE = "tp_place";
const ENTRIES = 60;
const isWeb = typeof window !== "undefined";
const useBefore = isWeb ? useLayoutEffect : useEffect;

const recs = new Map<string, Rec>();
let owner: string | null = null;
let screen: string | null = null;
/** The page being drawn now. The entry of the page before it is still the current one until the shell adds its own. */
let drawing: string | null = null;
let cur = "";
/** The shell takes its own entries off (a page closed by its X). */
let own = false;
/** A tap on the sidebar: the page opens fresh, even when the shell reaches it by taking an entry off. */
let fresh = 0;
const mounted = new Set<{ put: (r: Rec) => void; read: () => void; home: () => boolean }>();

const newId = () => Math.random().toString(36).slice(2, 10);
const stateOf = (): Record<string, unknown> => {
  try {
    const s = window.history.state as unknown;
    return s && typeof s === "object" ? (s as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
/** A choice: short text, a number, yes or no, nothing, or a few short choices together. */
export function keepable(v: unknown): v is Json {
  if (v === null || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return v.length <= 200;
  return Array.isArray(v) && v.length <= 40 && v.every((x) => typeof x === "string" && x.length <= 80);
}

/** Their 30 days are up: every choice and search word goes from memory too. Which pages they came by stays, so Back still works. */
const forgetWords = () => {
  for (const r of recs.values()) (r.v = {}), delete r.o;
};
onEnd(STORE, forgetWords);

let saving: ReturnType<typeof setTimeout> | null = null;
function saveNow(): void {
  if (saving) clearTimeout(saving);
  saving = null;
  // Search words are among them, so they have the limit on typed text (30 days). No room, or none allowed: this page load still remembers.
  if (ended("session", STORE)) forgetWords();
  keepTyped("session", STORE, JSON.stringify([...recs]));
}
const save = () => void (saving ??= setTimeout(saveNow, 120));

/** The entry's record when it is this member's, else an empty one of theirs put in its place. */
function rec(): Rec {
  let r = recs.get(cur);
  if (!r || (r.w !== undefined && r.w !== owner)) r = { v: {}, ...(r?.from ? { from: r.from } : {}) };
  // The latest used go last, so the oldest is the one dropped.
  recs.delete(cur);
  recs.set(cur, r);
  while (recs.size > ENTRIES) recs.delete(recs.keys().next().value!);
  return r;
}
const kept = (name: string): Json | undefined => {
  const r = recs.get(cur);
  return owner && r?.w === owner && r.s === drawing ? r.v[name] : undefined;
};
/** This entry now holds what is on screen, and nothing else. */
function settle(): void {
  if (!owner || !screen) return;
  const r = rec();
  r.w = owner;
  r.s = screen;
  r.v = {};
  delete r.o;
  for (const m of mounted) m.put(r);
  save();
}

/** Sign-out, another member, "See what members see": every place goes. */
export function forgetPlaces(): void {
  recs.clear();
  if (saving) clearTimeout(saving);
  saving = null;
  dropTyped("session", STORE);
}

/** A sidebar tap, or the logo: the page it opens starts from its own beginning. Also when it is the page on screen: Back then returns to where they were on it. */
export function openFresh(): void {
  fresh = Date.now();
  const [at, on] = [cur, screen];
  setTimeout(() => {
    if (!fresh || cur !== at || screen !== on || own) return;
    fresh = 0;
    if (![...mounted].some((m) => m.home())) return;
    openHere();
    for (const m of [...mounted]) m.home() && m.read();
    settle();
    toTop();
  }, 0);
}
/**
 * The shell writes a new tab, filter or search word into the address a moment after the tap. An entry that goes on before
 * then would leave the old address under it, and Back would read the old list from that address. So the shell writes it first.
 */
let writeAddress: () => void = () => {};
export const addressWriter = (f: () => void) => ((writeAddress = f), () => void (writeAddress === f && (writeAddress = () => {})));
/** A view inside the page on screen gets an entry of its own. Call it, then set the view. */
export function openHere(): void {
  try {
    writeAddress();
    const { tpSheet: _, ...on } = stateOf();
    window.history.pushState(on, "", window.location.href);
  } catch {
    // The view still opens. Back then leaves the page.
  }
}
/** The shell is about to take its own entries off the history (not the member's Back). */
export const ownPop = () => void (own = true);
export const ownPopDone = () => void (own = false);

/* ---------- the page's scroll ---------- */

/**
 * What scrolls the page. On a phone the window does. On a computer the window stands still and the page's own column
 * scrolls, or the table's frame in it (post.css, workbench.css).
 */
const BOXES = ".tp-main-page, #tp-results, .wb-main";
function boxOf(): HTMLElement | null {
  for (const e of document.querySelectorAll<HTMLElement>(BOXES)) if (e.scrollHeight - e.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return null;
}
const topOf = (b: HTMLElement | null) => (b ? b.scrollTop : window.scrollY);
const roomOf = (b: HTMLElement | null) => (b ? b.scrollHeight - b.clientHeight : document.documentElement.scrollHeight - window.innerHeight);
const scrollTo = (b: HTMLElement | null, top: number) => (b ?? window).scrollTo({ top, behavior: "instant" });
/** The page on screen, from its top. */
export const toTop = () => (scrollTo(null, 0), scrollTo(boxOf(), 0));

let returning: { y: number; id: string; since: number; until: number; calm: number; last: number; room: number; box: HTMLElement | null } | null = null;
const stopReturn = () => void (returning = null);
/** Down to where they were, once the page is long enough. Their own scroll, tap or key ends it. */
function returnTo(y: number): void {
  const first = !returning;
  returning = { y, id: cur, since: Date.now(), until: Date.now() + 5000, calm: 0, last: topOf(boxOf()), room: 0, box: boxOf() };
  if (first) requestAnimationFrame(step);
}
function step(): void {
  const t = returning;
  if (!t) return;
  if (t.id !== cur || Date.now() > t.until) return stopReturn();
  const box = boxOf();
  const room = roomOf(box);
  const y = topOf(box);
  // The page was drawn in a new box: nobody has moved that one yet.
  if (box !== t.box) [t.box, t.last, t.room] = [box, y, 0];
  // Moved by neither this nor the shell (it only ever goes to the top), nor by a page that grew or shrank: theirs, the scrollbar too.
  if (Math.abs(y - t.last) > 1 && y > 1 && room === t.room) return stopReturn();
  if (recs.get(cur)?.s === screen) {
    if (Math.abs(y - t.y) <= 1) {
      // The page may still be drawing (its data, the shell's own "open at the top"): hold for a moment.
      if (++t.calm > 20) return stopReturn();
    } else if (room >= t.y - 1) {
      t.calm = 0;
      scrollTo(box, t.y);
    } else if (Date.now() - t.since > 1500 && room - y > 1) {
      // Still too short: as far as the page goes. A list that draws more as its end comes into view gets there this way.
      scrollTo(box, room);
    }
  }
  t.last = topOf(box);
  t.room = room;
  requestAnimationFrame(step);
}

/* ---------- the browser's history ---------- */

if (isWeb) {
  try {
    for (const [k, r] of JSON.parse(readTyped("session", STORE) ?? "[]") as [string, Rec][]) if (r && typeof r.v === "object") recs.set(k, r);
  } catch {}
  const h = window.history;
  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);
  const withId = (data: unknown, id: string) => ({ ...(data && typeof data === "object" ? data : {}), rnk: id });
  const at = stateOf().rnk;
  cur = typeof at === "string" ? at : newId();
  if (at !== cur) {
    try {
      replace(withId(h.state, cur), "");
    } catch {}
  }
  /*
   * Every entry gets its id here, whoever writes it: the shell, a page, or Next.js, which keeps values of its own in the
   * state and rewrites it. Nothing a caller put there is changed, only the id is added.
   */
  h.pushState = (data: unknown, title: string, url?: string | URL | null) => {
    const sheet = (data as { tpSheet?: unknown } | null)?.tpSheet;
    // An overlay's own entry: the same page is under it.
    if (typeof sheet === "string" && sheet !== stateOf().tpSheet) return push(withId(data, cur), title, url);
    const id = newId();
    push(withId(data, id), title, url);
    const from = cur;
    saveScroll();
    stopReturn();
    fresh = 0;
    cur = id;
    rec().from = from;
    settle();
  };
  h.replaceState = (data: unknown, title: string, url?: string | URL | null) => replace(withId(data, cur), title, url);

  const saveScroll = (e?: Event) => {
    const r = recs.get(cur);
    if (returning || !r || r.w !== owner || r.s !== screen) return;
    const box = boxOf();
    // Something else on the page that scrolls on its own.
    if (e && e.target !== document && e.target !== box) return;
    r.y = Math.round(topOf(box));
    save();
  };
  window.addEventListener("scroll", saveScroll, { passive: true, capture: true });
  for (const e of ["wheel", "touchstart", "pointerdown", "keydown"]) window.addEventListener(e, stopReturn, { passive: true, capture: true });
  window.addEventListener("pagehide", saveNow);
  // Capture, and this file is read before layer.tsx's own listener is added: the entry is known before anybody asks.
  window.addEventListener(
    "popstate",
    () => {
      const mine = own;
      own = false;
      const id = stateOf().rnk;
      if (id === cur) return;
      stopReturn();
      cur = typeof id === "string" ? id : newId();
      if (id !== cur) {
        try {
          replace(withId(h.state, cur), "");
        } catch {}
      }
      const tapped = mine && Date.now() - fresh < 2000;
      fresh = 0;
      if (tapped) return void setTimeout(settle, 0);
      const r = recs.get(cur);
      if (!r || !owner || r.w !== owner) return;
      if (r.s === screen) for (const m of [...mounted]) m.read();
      if (r.y !== undefined) returnTo(r.y);
    },
    true,
  );
}

/** Coming back to this entry opens a drawer again: its overlay takes the entry that is already there (layer.tsx). */
export function sheetReturns(): boolean {
  const r = recs.get(cur);
  return !!owner && r?.w === owner && !!r.o?.some((n) => r.v[n] !== undefined && r.v[n] !== null && r.v[n] !== false);
}

/** The entry the member is on. An overlay's is the page's under it. */
export const placeId = () => cur;

/* ---------- for the pages ---------- */

export interface PlaceOpts<T> {
  /** Still a real choice? A deleted deal or a filter that is gone falls back to `start`. While its list loads, say yes. */
  ok?: (v: T) => boolean;
  /** This value is an open drawer or sheet: null when closed. */
  sheet?: boolean;
  /** What a sidebar tap on this same page goes back to, when that is not `start` (a page opened at one company). */
  home?: T;
}

/** useState that Back, Forward and a reload bring back. */
export function usePlace<T extends Json>(name: string, start: T | (() => T), opts: PlaceOpts<T> = {}): [T, (v: T | ((was: T) => T)) => void] {
  const o = useRef(opts);
  o.current = opts;
  const read = (first: T): T => {
    const k = kept(name) as T | undefined;
    return k !== undefined && (!o.current.ok || o.current.ok(k)) ? k : first;
  };
  const [first] = useState(start);
  const [v, setV] = useState<T>(() => read(first));
  const now = useRef(v);
  const fresher = useRef<{ v: T } | null>(null);
  const put = useCallback(
    (r: Rec) => {
      const x = now.current;
      if (o.current.sheet && !r.o?.includes(name)) r.o = [...(r.o ?? []), name];
      // Also when it is the start: a page opened at one company starts elsewhere after a reload.
      if (keepable(x)) r.v[name] = x;
      else delete r.v[name];
    },
    [name],
  );
  useBefore(() => {
    const m = {
      put,
      read: () => {
        now.current = fresher.current ? fresher.current.v : read(first);
        fresher.current = null;
        setV(now.current);
      },
      /** Not where the page starts: the next read goes there. */
      home: () => {
        const to = o.current.home !== undefined ? o.current.home : first;
        if (JSON.stringify(to) === JSON.stringify(now.current)) return false;
        fresher.current = { v: to };
        return true;
      },
    };
    mounted.add(m);
    return () => void mounted.delete(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [put, first]);
  const set = useCallback(
    (x: T | ((was: T) => T)) => {
      now.current = typeof x === "function" ? x(now.current) : x;
      setV(now.current);
      const r = recs.get(cur);
      // Before the shell's own entry for this page is on, `settle` writes it.
      if (!owner || r?.w !== owner || r.s !== screen) return;
      put(r);
      save();
    },
    [put],
  );
  return [v, set];
}

/** How many rows "Show more" has opened, for the list `of` names (its tab, filters and words): another list starts from `start` again. */
export function useMore(name: string, of: string, start: number): [number, (n: number | ((was: number) => number)) => void] {
  let h = 5381;
  for (let i = 0; i < of.length; i++) h = ((h * 33) ^ of.charCodeAt(i)) >>> 0;
  const key = h.toString(36);
  const [v, setV] = usePlace<string>(name, "");
  const at = v.indexOf(":");
  const n = at > 0 && v.slice(0, at) === key ? Number(v.slice(at + 1)) || start : start;
  const now = useRef(n);
  now.current = n;
  const set = useCallback((x: number | ((was: number) => number)) => setV(`${key}:${typeof x === "function" ? x(now.current) : x}`), [key, setV]);
  return [n, set];
}

const NONE: string[] = [];
/** A few choices that are on, as a set: usePlace for a Set. */
export function usePlaceSet<T extends string>(name: string): [Set<T>, (x: Set<T> | ((was: Set<T>) => Set<T>)) => void] {
  const [v, setV] = usePlace<string[]>(name, NONE);
  const on = useMemo(() => new Set(v as T[]), [v]);
  const now = useRef(on);
  now.current = on;
  const set = useCallback((x: Set<T> | ((was: Set<T>) => Set<T>)) => setV([...(now.current = typeof x === "function" ? x(new Set(now.current)) : x)]), [setV]);
  return [on, set];
}

/**
 * A choice another page may set before it opens this one (Crystal Ball on Lookalikes): held outside the page in a small store,
 * and kept with the entry here. Once the page is left the store is at `home` again, so the next tap opens the page fresh.
 */
export function usePlaceOf<T extends Json>(name: string, home: T, store: { get: () => T; set: (v: T) => void; on: (f: () => void) => () => void }): T {
  const st = useRef(store);
  st.current = store;
  const [v, setV] = usePlace<T>(name, store.get, { home });
  const mine = useRef(v);
  mine.current = v;
  useBefore(() => {
    if (st.current.get() !== mine.current) st.current.set(mine.current);
    // Opened on a view another page set: kept from the start, since the entry can be there before the page's code is.
    if (mine.current !== home) setV(mine.current);
    return st.current.on(() => st.current.get() !== mine.current && setV(st.current.get()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setV]);
  useBefore(() => void (st.current.get() !== v && st.current.set(v)), [v]);
  // Before the next one is on: a page drawn again in the same place (the app settling after a reload) keeps what its entry says.
  useBefore(() => () => st.current.set(home), []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** A box that scrolls on its own (a table's frame, a conversation): back to where it was. */
export function usePlaceScroll(name: string, ref: React.RefObject<HTMLElement | null>): void {
  const [at, setAt] = usePlace<number>(name, 0);
  const goal = useRef(at);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let want: number | null = goal.current || null;
    const until = Date.now() + 5000;
    let raf = 0;
    const tick = () => {
      if (want === null) return;
      if (el.scrollHeight - el.clientHeight >= want - 1) el.scrollTop = want;
      if (Math.abs(el.scrollTop - want) <= 1 || Date.now() > until) return void (want = null);
      raf = requestAnimationFrame(tick);
    };
    tick();
    let t: ReturnType<typeof setTimeout> | null = null;
    const on = () => {
      if (want !== null) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => setAt(Math.round(el.scrollTop)), 100);
    };
    const stop = () => void (want = null);
    el.addEventListener("scroll", on, { passive: true });
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("touchstart", stop, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      if (t) clearTimeout(t);
      el.removeEventListener("scroll", on);
      el.removeEventListener("wheel", stop);
      el.removeEventListener("touchstart", stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The entry right under this one is a page of this member's Merlin that they saw. Never a sign-in, payment or Google page. */
export function cameFromMerlin(): boolean {
  const from = recs.get(cur)?.from;
  const r = from ? recs.get(from) : undefined;
  return !!owner && !!r?.s && r.w === owner;
}
/** The entry on screen is one the member has been on, not one the shell put under a link. */
export const seenHere = (): boolean => !!owner && recs.get(cur)?.w === owner && !!recs.get(cur)?.s;
/** The shell made the entry on screen the list under a link, and adds the link's own next: nobody has seen this one, so no Back goes to it. */
export const putUnder = () => void recs.delete(cur);
/** The page of the entry right under this one, as usePlaceShell named it: null when the member never saw it. */
export function cameFrom(): string | null {
  return cameFromMerlin() ? recs.get(recs.get(cur)!.from!)!.s! : null;
}
/** An in-app Back button: where they came from, exactly as they left it. Straight from an email or a link: `fixed`. */
export function goBack(fixed: () => void): void {
  if (cameFromMerlin()) window.history.back();
  else fixed();
}

/** The shell, first of all: whose places these are. Anybody else's go. */
export function placeOwner(who: string): void {
  if (!isWeb || owner === who) return;
  if (owner || [...recs.values()].some((r) => r.w && r.w !== who)) forgetPlaces();
  owner = who;
}
/** The shell: whose page this is, and which page it draws. Called before the pages in it are drawn. */
export function usePlaceShell(who: string, page: string): void {
  const was = useRef(who);
  placeOwner(who);
  if (isWeb) drawing = page;
  useBefore(() => {
    if (was.current === who) return;
    was.current = who;
    for (const m of [...mounted]) m.read();
  }, [who]);
  useBefore(() => {
    const opened = screen === null;
    screen = page;
    const r = recs.get(cur);
    // A reload: this entry was here before. Down to where they were.
    if (opened && r?.w === who && r.s === page && r.y) returnTo(r.y);
    // Loaded again, and the page of this entry still has to come (its data): what was kept waits for it.
    if (opened && r?.w === who && r.s && r.s !== page) return;
    // A page drawn on an entry that stays (no push for it): the entry is this page's now.
    const t = setTimeout(() => !own && recs.get(cur)?.s !== page && settle(), 0);
    return () => clearTimeout(t);
  }, [who, page]);
}
