/**
 * Pods' logic that needs no page to run (scripts/test-pods.mts runs it as it is): only the newest answer to a search
 * shows, a failed read is a failure and never "nothing found", an open pod stays fresh, every screen opens at its top,
 * and the open screen rides in the address (?p=pods&pod=<id>&pv=<screen>), so a reload reopens it.
 */
import type { Screen, Section } from "./parts";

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
const SECTION_KEYS: readonly Section[] = ["overview", "companies", "board", "talk"];

/**
 * The screen an address names. A pod with no screen named opens on Overview. ?p=pods alone (the Pods item) is "home",
 * which the page resolves to a pod or the list (landing). The old names still open: targets and reach are Companies.
 */
export function screenFromQuery(q: URLSearchParams | null): Screen {
  if (!q || q.get("p") !== "pods") return { k: "home" };
  const pod = q.get("pod") ?? "";
  const pv = q.get("pv") ?? "";
  const co = q.get("co") ?? "";
  if (q.get("join")) return { k: "join", id: q.get("join")!, link: q.get("link") ?? "" };
  if (pv === "share") return { k: "share" };
  if (pv === "start") return { k: "start" };
  if (pv === "all") return { k: "list" };
  if (!pod) return { k: "home" };
  if (pv === "closest" && co) return { k: "closest", id: pod, co };
  if (pv === "plan" && co) return { k: "plan", id: pod, co };
  if (pv === "map") return { k: "map", id: pod };
  if (pv === "pitch") return { k: "pitch", id: pod, co: co || null };
  if (pv === "give") return { k: "give", id: pod };
  if (pv === "invite") return { k: "invite", id: pod };
  if (pv === "settings") return { k: "settings", id: pod };
  if (pv === "mate" && q.get("mate")) return { k: "mate", id: pod, mate: q.get("mate")! };
  if (pv === "board" || pv === "talk") return { k: "pod", id: pod, tab: pv };
  if (pv === "reach") return { k: "pod", id: pod, tab: "companies", view: "reach" };
  if (pv === "companies" || pv === "targets" || q.get("only") === "adds") return q.get("only") === "adds" ? { k: "pod", id: pod, tab: "companies", only: "adds" } : { k: "pod", id: pod, tab: "companies" };
  return { k: "pod", id: pod, tab: "overview" };
}

/** The address keys for a screen: every POD_KEYS key, null where the screen doesn't use it. */
export function screenToQuery(s: Screen): Record<(typeof POD_KEYS)[number], string | null> {
  const out: Record<(typeof POD_KEYS)[number], string | null> = { pod: null, pv: null, co: null, mate: null, only: null, join: null, link: null };
  switch (s.k) {
    case "home":
      break;
    case "list":
      out.pv = "all";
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
      if (s.tab === "companies") {
        out.pv = s.view === "reach" ? "reach" : s.only ? null : "companies";
        out.only = s.view !== "reach" && s.only ? s.only : null;
      } else out.pv = SECTION_KEYS.includes(s.tab) && s.tab !== "overview" ? s.tab : null;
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

/* ---------- where the Pods item opens, and the section each pod reopens on ---------- */

/** Kept in this browser: the pod the member was last in, when they were in each, and the section each pod was left on. */
export interface PodMemory {
  last: string | null;
  at: Record<string, string>;
  sec: Record<string, Extract<Screen, { k: "pod" }>>;
}
export const MEMORY_KEY = "rn_pods_last";
export const emptyMemory = (): PodMemory => ({ last: null, at: {}, sec: {} });

/** The memory as stored (anything unreadable reads as none). */
export function readMemory(raw: string | null | undefined): PodMemory {
  try {
    const v = JSON.parse(raw ?? "") as Partial<PodMemory> | null;
    if (!v || typeof v !== "object") return emptyMemory();
    const sec: PodMemory["sec"] = {};
    for (const [id, s] of Object.entries(v.sec ?? {})) if (s && s.k === "pod" && s.id === id && SECTION_KEYS.includes(s.tab)) sec[id] = s;
    return { last: typeof v.last === "string" ? v.last : null, at: v.at && typeof v.at === "object" ? { ...v.at } : {}, sec };
  } catch {
    return emptyMemory();
  }
}

/** The member is on `s`: inside a pod, that pod is the last one, and a section is the one it reopens on. */
export function remember(m: PodMemory, s: Screen, now: string): PodMemory {
  if (!("id" in s) || s.k === "join") return m;
  const next: PodMemory = { last: s.id, at: { ...m.at, [s.id]: now }, sec: { ...m.sec } };
  if (s.k === "pod") next.sec[s.id] = s;
  return next;
}

/**
 * Where the Pods item opens. No pod: the list, to start one or accept an invite. One pod: straight into it. Several: the
 * most recently active, the later of the member's own last visit and the pod's last activity. Each pod reopens on the
 * section it was left on (and its Board filter, kept on the server), else Overview.
 */
export function landing(pods: readonly { id: string; lastAt: string }[], m: PodMemory): Screen {
  if (!pods.length) return { k: "list" };
  const when = (p: { id: string; lastAt: string }) => [m.at[p.id] ?? "", p.lastAt ?? ""].sort().pop()!;
  const pick = pods.length === 1 ? pods[0] : [...pods].sort((a, b) => when(b).localeCompare(when(a)) || (b.id === m.last ? 1 : a.id === m.last ? -1 : 0))[0];
  return m.sec[pick.id] ?? { k: "pod", id: pick.id, tab: "overview" };
}

/** The pod a screen is inside, or null (the list, start, share, a join). */
export const podOf = (s: Screen): string | null => ("id" in s && s.k !== "join" ? s.id : null);
