/**
 * Pods' logic that needs no page to run (scripts/test-pods.mts runs it as it is): only the newest answer to a search
 * shows, a failed read is a failure and never "nothing found", an open pod stays fresh, every screen opens at its top,
 * and the open screen rides in the address (?p=pods&pod=<id>&pv=<screen>), so a reload reopens it.
 */
import type { Screen, Tab } from "./parts";

/* ---------- reads: the newest answer only, and a failure is never an empty result ---------- */

export type Loaded<T, A> =
  | { status: "idle" }
  | { status: "loading"; asked: A; was: T | null }
  | { status: "ok"; asked: A; data: T }
  | { status: "failed"; asked: A; error: string };

export const FAILED_SEARCH = "That search didn't go through.";
export const FAILED_LOAD = "Merlin couldn't load this.";
export const RETRY = "Try again";

/**
 * Runs one read at a time for a screen. Every call gets a number; an answer (or a failure) is kept only when it
 * belongs to the newest call, so a slow old answer can never replace a newer one. A failure sets "failed" with what
 * was asked, so the screen can say so and ask again. It never turns into an empty result.
 */
export function latestOnly<T, A>(load: (asked: A) => Promise<T>, set: (s: Loaded<T, A>) => void, failed = FAILED_LOAD) {
  let n = 0;
  let last: T | null = null;
  return {
    run(asked: A): Promise<void> {
      const mine = ++n;
      set({ status: "loading", asked, was: last });
      return load(asked).then(
        (data) => {
          if (mine !== n) return;
          last = data;
          set({ status: "ok", asked, data });
        },
        (e: unknown) => {
          if (mine !== n) return;
          set({ status: "failed", asked, error: failed || (e instanceof Error ? e.message : "") });
        },
      );
    },
    /** Answers still on their way are dropped (the screen closed). */
    stop() {
      n++;
    },
  };
}

/* ---------- an open pod stays fresh ---------- */

export const POLL_MS = 25_000;
interface Listens {
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
}
export interface FreshEnv {
  win: Listens;
  doc: Listens & { visibilityState?: string };
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (t: never) => void;
}
/**
 * While a pod screen is open: read the pod again when the window gets focus and when the tab shows again (`full`),
 * and ask gently every POLL_MS whether anything changed (`poll`), never while the tab is hidden. Returns the stop.
 */
export function keepFresh(full: () => void, poll: () => void, env: FreshEnv, ms = POLL_MS): () => void {
  const hidden = () => env.doc.visibilityState === "hidden";
  const onFocus = () => void (hidden() ? undefined : full());
  const onShow = () => void (hidden() ? undefined : full());
  env.win.addEventListener("focus", onFocus);
  env.doc.addEventListener("visibilitychange", onShow);
  const t = env.setInterval(() => void (hidden() ? undefined : poll()), ms);
  return () => {
    env.win.removeEventListener("focus", onFocus);
    env.doc.removeEventListener("visibilitychange", onShow);
    env.clearInterval(t as never);
  };
}

/* ---------- every screen opens at its top ---------- */

interface Scrolls {
  scrollTop: number;
  parentElement?: Scrolls | null;
}
/** Put the window and every scrolling box around `from` at the top: the app's page scrolls inside its own frame on some layouts. */
export function toTop(from: Scrolls | null | undefined, win?: { scrollTo: (x: number, y: number) => void } | null): void {
  for (let el = from ?? null; el; el = el.parentElement ?? null) if (el.scrollTop > 0) el.scrollTop = 0;
  win?.scrollTo(0, 0);
}

/* ---------- the open screen in the address ---------- */

/** The keys Pods keeps in the address. The shell keeps them while the page is Pods (TradingPost.tsx placeUrl). */
export const POD_KEYS = ["pod", "pv", "co", "mate", "only", "join", "link"] as const;
const TAB_KEYS: readonly Tab[] = ["targets", "board", "reach", "talk"];

export function screenFromQuery(q: URLSearchParams | null): Screen {
  if (!q || q.get("p") !== "pods") return { k: "list" };
  const pod = q.get("pod") ?? "";
  const pv = q.get("pv") ?? "";
  const co = q.get("co") ?? "";
  if (q.get("join")) return { k: "join", id: q.get("join")!, link: q.get("link") ?? "" };
  if (pv === "share") return { k: "share" };
  if (pv === "start") return { k: "start" };
  if (!pod) return { k: "list" };
  if (pv === "closest" && co) return { k: "closest", id: pod, co };
  if (pv === "plan" && co) return { k: "plan", id: pod, co };
  if (pv === "map") return { k: "map", id: pod };
  if (pv === "pitch") return { k: "pitch", id: pod, co: co || null };
  if (pv === "give") return { k: "give", id: pod };
  if (pv === "invite") return { k: "invite", id: pod };
  if (pv === "mate" && q.get("mate")) return { k: "mate", id: pod, mate: q.get("mate")! };
  if (pv === "board" || pv === "reach" || pv === "talk") return { k: "pod", id: pod, tab: pv };
  return q.get("only") === "adds" ? { k: "pod", id: pod, tab: "targets", only: "adds" } : { k: "pod", id: pod, tab: "targets" };
}

/** The address keys for a screen: every POD_KEYS key, null where the screen doesn't use it. */
export function screenToQuery(s: Screen): Record<(typeof POD_KEYS)[number], string | null> {
  const out: Record<(typeof POD_KEYS)[number], string | null> = { pod: null, pv: null, co: null, mate: null, only: null, join: null, link: null };
  switch (s.k) {
    case "list":
      break;
    case "start":
    case "share":
      out.pv = s.k;
      break;
    case "join":
      out.join = s.id;
      out.link = s.link || null;
      break;
    case "pod":
      out.pod = s.id;
      out.pv = TAB_KEYS.includes(s.tab) && s.tab !== "targets" ? s.tab : null;
      out.only = s.tab === "targets" && s.only ? s.only : null;
      break;
    case "closest":
    case "plan":
      out.pod = s.id;
      out.pv = s.k;
      out.co = s.co;
      break;
    case "pitch":
      out.pod = s.id;
      out.pv = "pitch";
      out.co = s.co;
      break;
    case "mate":
      out.pod = s.id;
      out.pv = "mate";
      out.mate = s.mate;
      break;
    default:
      out.pod = s.id;
      out.pv = s.k;
  }
  return out;
}

/** `search` with the screen written into it: p=pods and the screen's keys, every other key left as it was. */
export function searchFor(search: string, s: Screen): string {
  const q = new URLSearchParams(search);
  q.set("p", "pods");
  for (const [k, v] of Object.entries(screenToQuery(s))) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const out = q.toString();
  return out ? `?${out}` : "";
}
