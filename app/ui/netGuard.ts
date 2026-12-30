/**
 * Every read the page makes from Merlin's own API (GET /api/...), kept in bounds, whoever asks for it:
 *
 *  - one at a time: the same address asked for again while it is on its way joins the one on its way (each caller
 *    gets its own copy of the answer). After the page changed something (any other method), a read already on its
 *    way may be from before the change: the next one waits for it, then asks again, so there is still only one.
 *  - never for good: a read with no answer after READ_TIMEOUT_MS is given up (the caller sees it fail and shows its
 *    error with a Retry button, app/post/loadState.tsx ListFailed).
 *  - no storms: a read that failed (no answer or a 5xx) is not asked again by the page on its own until a
 *    short wait has passed, doubling each time (1, 2, 4 seconds); after RETRIES such retries it rests for HOLD_MS.
 *    Meanwhile the page's own asks (a poll, a retry loop, a card that mounts) get "this didn't load" at once,
 *    without reaching the server. A tap or a key press (the browser's user activation: Retry, Try again) always
 *    asks again at once.
 *  - Merlin is away (a 502 or a 504, or no connection at all): an update of Merlin itself, 15 to 30 seconds. Neither a failure
 *    nor an answer. The read stays on its way and is asked again after 1 to 4 seconds, twice, then after 3 to 7, a wait of its own each time so
 *    the members don't all come back in the same second, for AWAY_MS (about ten asks: ten such reads on a page stay far under the 300 a minute
 *    a member may make, lib/usageGuard.ts, should any of them reach Merlin); whoever asks for it meanwhile joins it, and a tap asks at once. A hidden tab waits
 *    until it is shown (POLL_REST_MS at most), then asks. After AWAY_MS the caller gets what the last ask got, and the next ask starts over: such a read
 *    never rests for HOLD_MS. (Four 502s used to hold a page's reads for five minutes after an update, 2026-12-30.)
 *  - "busy, come back in 2 seconds" (a 503 with Retry-After) is neither a failure nor an answer: the page's own asks wait
 *    until the server said to come back, and then reach it, however long it stays busy. Counted as failures, four of them
 *    held the page's reads for five minutes, long after the server was free (speed update 2, 2026-12-24).
 *  - "too many in a minute" (a 429) is not a failure either: the page's own asks rest for the time it gives (TOO_MANY_S when it gives none)
 *    and the same spread, and nothing is counted. calmFetch (app/ui/shared.tsx) asks again by itself after that.
 *  - a hidden tab's background polls rest: a read the page asks for again within POLL_REST_MS of the same one's answer
 *    while the tab is hidden waits until the tab is shown again (and is asked once then, however many times the page asked).
 *    The rest is bounded (qa-perf REL-2): it ends by itself once POLL_REST_MS has passed since that answer, and a tap
 *    ends it at once. It had no end, and the guard cannot tell a poll from a list the page is waiting to draw: in a
 *    window that reports itself hidden (covered by another, or driven by a tool) Companies sat on "Loading your
 *    companies" for good, with no request on its way and nothing to tap. A hidden tab still asks for one address at
 *    most once in POLL_REST_MS.
 *  - (not in production) the same address asked for on the network twice within DUP_WARN_MS is said in the console: two
 *    parts of a page that each ask for the same thing should share one read (a store), not ask one after the other.
 *
 * A save is never sent again by the guard. One that costs or sends something carries a one-time id (onceId.ts). When its answer is lost on
 * the way (an update of Merlin, a dropped connection), the guard waits as a read does, then asks once by that id whether it went through
 * (x-rn-ask: nothing runs), and the page gets the true answer: the first result, "That didn't save. Try again.", or, when Merlin isn't back
 * within AWAY_MS, "Merlin isn't sure that went through. Try again." A second tap carries the same id, so it is safe either way.
 *
 * 2026-12-07: one tab held about 30 reads of /api/paths open for minutes and the server ran out of memory.
 * The rules are a pure function of the clock and the page's state (guardFetch), so the checks run them in Node
 * (scripts/test-load-burst.mts).
 */

import { needsOnce, onceFor } from "./onceId";

/**
 * A read with no answer after this long is given up. It was 10 seconds, which is less than the first table takes on a
 * server that just started or just took a big change: the page gave up, asked again and gave up again, each ask adding
 * work (2026-12-09: a minute and a half of pages that never loaded). Now it outlasts the slowest honest answer.
 */
export const READ_TIMEOUT_MS = 30_000;
/** Retries the page makes on its own after a failed read, each after a wait that doubles from BACKOFF_MS. */
export const RETRIES = 3;
export const BACKOFF_MS = 1000;
/** After RETRIES failed retries, the page's own asks rest this long (a tap asks again at once). */
export const HOLD_MS = 5 * 60_000;
/** A read that finds Merlin away is asked again for this long, each time after AWAY_MIN_MS to AWAY_MAX_MS. */
export const AWAY_MS = 45_000;
export const AWAY_MIN_MS = 1000;
export const AWAY_MAX_MS = 4000;
/** From the third ask on, the waits are this much longer at each end. */
const AWAY_LATER_MS = [2000, 3000];
/** The wait of its own a page adds before it asks again: the n-th ask in a row. */
export const spreadMs = (n = 0): number => {
  const [lo, hi] = n < 2 ? [AWAY_MIN_MS, AWAY_MAX_MS] : [AWAY_MIN_MS + AWAY_LATER_MS[0], AWAY_MAX_MS + AWAY_LATER_MS[1]];
  return lo + Math.random() * (hi - lo);
};
/** Seconds a page rests after a 429 that doesn't say how long. */
export const TOO_MANY_S = 5;
/** Merlin's server gave no answer of its own: what stands in front of it did. */
const isAway = (status: number): boolean => status === 502 || status === 504;
/** A hidden tab asking again within this long of an answer waits until it is shown. */
export const POLL_REST_MS = 60_000;
/** Not in production: the same address on the network twice within this long is warned about in the console. */
export const DUP_WARN_MS = 2000;
/** The words of a read held back or given up: plain, the page's own error line says what didn't load. */
export const HELD_WORDS = "This didn't load. Retry.";
/** Waits are spread by a quarter either way (app/ui/shared.tsx calmFetch): the earliest of them is never held back. */
const BUSY_REST = 750;
/** The seconds after which a busy server asks to be asked again (a 503 or 429 with Retry-After in seconds), else null. */
export const busyFor = (r: Pick<Response, "status" | "headers">): number | null => {
  const s = Number(r.headers.get("retry-after"));
  return (r.status === 503 || r.status === 429) && s > 0 && Number.isFinite(s) ? s : null;
};

/** The seconds a "too many in a minute" (429) asks for, else null. */
export const tooManyFor = (r: Pick<Response, "status" | "headers">): number | null => {
  if (r.status !== 429) return null;
  const s = Number(r.headers.get("retry-after"));
  return s > 0 && Number.isFinite(s) ? s : TOO_MANY_S;
};

/** A save that may have gone through: nobody could say. */
export const NOT_KNOWN = "Merlin isn't sure that went through. Try again.";

/** After the first screen, a whole table that failed is asked for again after these waits, then the page says so (app/Root.tsx fullFailed). */
export const FULL_RETRY_MS = [2000, 5000, 15000];
/**
 * How long until the page asks for a table that failed again, or null when it does not by itself. `waitS`: the seconds the server
 * asked for. `tries`: the asks that failed before this one while the first screen waits for the table, else null. The longer of the
 * two waits; past the last one only a server that said to come back is asked again.
 */
export const fullRetryMs = (waitS: number | null, tries: number | null): number | null => {
  const own = tries === null ? 0 : FULL_RETRY_MS[Math.min(tries, FULL_RETRY_MS.length - 1)];
  if (waitS) return Math.max(Math.min(waitS, 120) * 1000, own);
  return tries !== null && tries < FULL_RETRY_MS.length ? own : null;
};

/** Why the page's last failed read failed: the server said it was busy, or it could not be reached (states.tsx Failed says which). */
let lastFailedBusy = false;
export const failedBusy = () => lastFailedBusy;

/** What the guard reads from the page: the clock, whether the tab is hidden, whether the member just tapped. */
export interface GuardEnv {
  now: () => number;
  hidden: () => boolean;
  userAsked: () => boolean;
  /** Settles when the tab is shown again. */
  whenVisible: () => Promise<void>;
  /** Runs `go` each time the device's connection comes back. */
  whenBack?: (go: () => void) => void;
  origin: string;
  /** The browser knows it has no connection (left out: it has one). */
  offline?: () => boolean;
  /** Says when one address went to the network twice within DUP_WARN_MS (left out in production). */
  warn?: (text: string) => void;
}

type Flight = { p: Promise<Response>; gen: number; /** Ends this read's rest in a hidden tab now (a tap). */ wake?: () => void };
type Health = { fails: number; until: number; /** It rests because the server said when to come back. */ told?: true };

/** Reads that stream, download or sign in are left as they are. Logos have their own retry rule (app/ui/shared.tsx logoFailed). */
const LEFT_ALONE = /^\/api\/(logo\/|oauth\/|mcp\b|integrations\/[^/]+\/(start|callback)\b)|\/export\b|\/pdf\b|[?&]export=/;

/** The address's endpoint, for the failure rule: the path and the first query key ("/api/paths?known"). */
export function endpointOf(u: URL): string {
  const first = [...u.searchParams.keys()][0];
  return first ? `${u.pathname}?${first}` : u.pathname;
}

const held = (why: string) =>
  new Response(JSON.stringify({ error: HELD_WORDS }), { status: 503, headers: { "content-type": "application/json", "retry-after": "2", "x-rn-held": why } });

const abortError = (why: string) => {
  try {
    return new DOMException(why, "AbortError");
  } catch {
    const e = new Error(why);
    e.name = "AbortError";
    return e;
  }
};

/** The connection was lost, or never made. `cause`: the browser's own error. */
class Lost extends Error {
  constructor(public cause: unknown) {
    super("lost");
  }
}

/** A fetch that keeps the rules above, over `base`. */
export function guardFetch(base: typeof fetch, env: GuardEnv) {
  const flights = new Map<string, Flight>();
  const health = new Map<string, Health>();
  /** When each address last had an answer (never the answer itself: a table is megabytes). */
  const lastOk = new Map<string, number>();
  let gen = 0;
  const stats = { network: 0, joined: 0, held: 0, timedOut: 0, repeated: 0, away: 0, /** Asks by a save's id. */ asked: 0 };
  /** When each address last went to the network, for the repeat warning (only kept when env.warn is given). */
  const lastSent = new Map<string, number>();

  /** `busyS`: the server is busy and said when to come back. Its reads rest until then, and nothing is counted. */
  const failed = (key: string, busyS: number | null = null) => {
    const h = health.get(key) ?? { fails: 0, until: 0 };
    lastFailedBusy = busyS !== null;
    if (busyS !== null) return void health.set(key, { fails: h.fails, until: env.now() + Math.min(busyS * BUSY_REST, HOLD_MS), told: true });
    h.fails++;
    delete h.told;
    h.until = env.now() + (h.fails > RETRIES ? HOLD_MS : BACKOFF_MS * 2 ** (h.fails - 1));
    health.set(key, h);
  };

  /** Too many in a minute: its reads rest for the time the server gave and a spread of their own, and nothing is counted. */
  const slowed = (key: string, s: number) => {
    lastFailedBusy = true;
    health.set(key, { fails: health.get(key)?.fails ?? 0, until: env.now() + Math.min(s * 1000 + spreadMs(), HOLD_MS), told: true });
  };

  /** One read, asked again while Merlin is away. `nap`: hands out what ends a wait now (a tap). */
  const go = async (url: string, key: string, init: RequestInit | undefined, nap: (wake: (() => void) | undefined) => void): Promise<Response> => {
    let since = env.now();
    for (let n = 0; ; n++) {
      const got = await once(url, key, init, n > 0).catch((e: unknown) => {
        if (!(e instanceof Lost)) throw e;
        return e;
      });
      if (!(got instanceof Lost) && !isAway(got.status)) return got;
      if (env.now() - since >= AWAY_MS) {
        lastFailedBusy = false;
        // Nobody asks in the meantime but by a tap: a page that asks every second is one ask, not forty.
        const h = health.get(key);
        health.set(key, { fails: h?.fails ?? 0, until: env.now() + spreadMs() });
        if (got instanceof Lost) throw got.cause;
        return got;
      }
      stats.away++;
      if (env.hidden()) {
        // Bounded like every rest of a hidden tab: a window can say it is hidden while someone looks at it.
        let end = () => {};
        await Promise.race([env.whenVisible(), wait(POLL_REST_MS, (w) => ((end = w ?? end), nap(w)))]);
        end();
        since = env.now();
        await wait(Math.random() * AWAY_MIN_MS, nap);
      } else await wait(spreadMs(n), nap);
    }
  };
  /** Every wait there is now. The device's own connection coming back ends them, each at a moment of its own within a second. */
  const naps = new Set<() => void>();
  env.whenBack?.(() => naps.forEach((done) => setTimeout(done, Math.random() * AWAY_MIN_MS)));
  const wait = (ms: number, nap: (wake: (() => void) | undefined) => void) =>
    new Promise<void>((ok) => {
      let over = false;
      const done = () => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        naps.delete(done);
        nap(undefined);
        ok();
      };
      const timer = setTimeout(done, ms);
      naps.add(done);
      nap(done);
    });

  /** A read that stood behind another waits out the time the server gave that one ("busy", "too many"), or both go in the same second. A tap ends it. */
  const rested = async (key: string, nap: (wake: (() => void) | undefined) => void): Promise<void> => {
    const h = health.get(key);
    if (h?.told && h.until > env.now()) await wait(h.until - env.now(), nap);
  };

  /** One ask on the network, given up after READ_TIMEOUT_MS. */
  const once = (url: string, key: string, init: RequestInit | undefined, again: boolean): Promise<Response> => {
    stats.network++;
    if (env.warn) {
      const was = lastSent.get(url);
      const t = env.now();
      if (was !== undefined && t - was < DUP_WARN_MS && !again) {
        stats.repeated++;
        env.warn(`Merlin asked for ${url.slice(0, 120)} twice within ${t - was} ms. Parts that mount together should share one read.`);
      }
      lastSent.delete(url);
      lastSent.set(url, t);
      if (lastSent.size > 300) lastSent.delete(lastSent.keys().next().value!);
    }
    const ac = new AbortController();
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      stats.timedOut++;
      ac.abort(abortError("This didn't load in time."));
    }, READ_TIMEOUT_MS);
    const { signal: _caller, ...rest } = init ?? {}; // eslint-disable-line @typescript-eslint/no-unused-vars
    return base(url, { ...rest, method: "GET", signal: ac.signal }).then(
      (r) => {
        clearTimeout(timer);
        if (isAway(r.status)) return r;
        const many = tooManyFor(r);
        if (many !== null) slowed(key, many);
        else if (r.status >= 500) failed(key, busyFor(r));
        else {
          health.delete(key);
          if (r.ok) {
            lastOk.delete(url);
            lastOk.set(url, env.now());
            if (lastOk.size > 500) lastOk.delete(lastOk.keys().next().value!);
          }
        }
        return r;
      },
      (e) => {
        clearTimeout(timer);
        if (!late) throw new Lost(e);
        failed(key);
        throw e;
      },
    );
  };

  /** A save that costs or sends something: sent once, and asked about when its answer is lost. */
  const sent = async (url: string, init: RequestInit): Promise<Response> => {
    const tap = onceFor(url, init.body as string);
    const withId = (ask: boolean): RequestInit => {
      const headers = new Headers(init.headers);
      headers.set("x-rn-once", tap.id);
      if (ask) headers.set("x-rn-ask", "1");
      return { ...init, headers };
    };
    // No connection to begin with: it surely never left, and the page says so at once.
    const cut = env.offline?.() ?? false;
    let r: Response | null = null;
    try {
      r = await base(url, withId(false));
    } catch (e) {
      if (cut || init.signal?.aborted) throw e;
    }
    if (r && !isAway(r.status)) {
      // Under 500 is Merlin's own sure answer. After an error of its own the work may be done: the same id again.
      if (r.status < 500) tap.done();
      return r;
    }
    const since = env.now();
    for (let n = 0; env.now() - since < AWAY_MS; n++) {
      await wait(spreadMs(n), () => {});
      if (init.signal?.aborted) throw init.signal.reason ?? abortError("Aborted");
      stats.asked++;
      let a: Response;
      try {
        a = await base(url, withId(true));
      } catch {
        continue;
      }
      if (isAway(a.status) || a.status === 429 || busyFor(a) !== null) continue;
      if (a.status >= 500) break;
      if (a.ok) {
        // What it changed is news to a read already on its way.
        gen++;
        lastOk.clear();
        tap.done();
      }
      return a;
    }
    return new Response(JSON.stringify({ error: NOT_KNOWN }), { status: 409, headers: { "content-type": "application/json" } });
  };

  /** The caller's own copy, given up when the caller's own signal aborts (the shared read goes on for the others). */
  const mine = (p: Promise<Response>, signal: AbortSignal | null | undefined): Promise<Response> => {
    const copy = p.then((r) => r.clone());
    if (!signal) return copy;
    if (signal.aborted) return Promise.reject(signal.reason ?? abortError("Aborted"));
    return new Promise((ok, no) => {
      const off = () => no(signal.reason ?? abortError("Aborted"));
      signal.addEventListener("abort", off, { once: true });
      copy.then(
        (r) => (signal.removeEventListener("abort", off), ok(r)),
        (e) => (signal.removeEventListener("abort", off), no(e)),
      );
    });
  };

  const guarded = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    let u: URL;
    try {
      u = new URL(input instanceof Request ? input.url : String(input), env.origin);
    } catch {
      return base(input, init);
    }
    if (u.origin !== env.origin || !u.pathname.startsWith("/api/") || input instanceof Request) {
      return base(input, init);
    }
    if (method !== "GET") {
      // The page changed something: a read already on its way may be from before it.
      gen++;
      lastOk.clear();
      return needsOnce(u.pathname, init?.body) ? sent(u.pathname + u.search, init!) : base(input, init);
    }
    if (LEFT_ALONE.test(u.pathname + u.search)) return base(input, init);
    const url = u.pathname + u.search;
    const key = endpointOf(u);
    const asked = env.userAsked();
    const h = health.get(key);
    if (h && env.now() < h.until && !asked) {
      stats.held++;
      return Promise.resolve(held("backoff"));
    }
    const cur = flights.get(url);
    // A tap never waits behind a hidden tab's rest: the read it joins, or waits behind, goes now.
    if (cur && asked) cur.wake?.();
    if (cur && cur.gen === gen) {
      stats.joined++;
      return mine(cur.p, init?.signal);
    }
    // One read of an address at a time: after one from before a change, then this one.
    let before = cur ? cur.p.then(() => undefined, () => undefined) : Promise.resolve();
    // A hidden tab's poll: it waits for the tab to be shown, then asks once.
    // The rest ends when the tab is shown, when POLL_REST_MS has passed since the last answer, or at a tap (wake).
    const last = lastOk.get(url);
    let wake: (() => void) | undefined;
    if (!asked && env.hidden() && last !== undefined && env.now() - last < POLL_REST_MS) {
      stats.held++;
      const b = before;
      const left = POLL_REST_MS - (env.now() - last);
      before = new Promise<void>((rested) => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const done = () => {
          if (timer) clearTimeout(timer);
          timer = null;
          wake = undefined;
          rested();
        };
        timer = setTimeout(done, left);
        wake = done;
        void env.whenVisible().then(done);
      }).then(() => b);
    }
    let nap: (() => void) | undefined;
    const f: Flight = { gen, p: (cur && !asked ? before.then(() => rested(key, (w) => void (nap = w))) : before).then(() => go(url, key, init, (w) => void (nap = w))), wake: () => (wake?.(), nap?.()) };
    f.p.finally(() => {
      if (flights.get(url) === f) flights.delete(url);
    }).catch(() => {});
    flights.set(url, f);
    return mine(f.p, init?.signal);
  };
  return Object.assign(guarded, { stats, inFlight: () => flights.size });
}

declare global {
  interface Window {
    __rnNetGuard?: boolean;
  }
}

/** Puts the guard in front of the page's fetch, once per tab. */
export function installNetGuard(): void {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof window.fetch !== "function" || window.__rnNetGuard) return;
  window.__rnNetGuard = true;
  const base = window.fetch.bind(window);
  const nav = navigator as Navigator & { userActivation?: { isActive: boolean } };
  window.fetch = guardFetch(base, {
    now: () => Date.now(),
    hidden: () => document.visibilityState === "hidden",
    userAsked: () => !!nav.userActivation?.isActive,
    whenVisible: () =>
      new Promise<void>((shown) => {
        if (document.visibilityState !== "hidden") return shown();
        const on = () => {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", on);
          shown();
        };
        document.addEventListener("visibilitychange", on);
      }),
    origin: window.location.origin,
    offline: () => nav.onLine === false,
    whenBack: (go) => window.addEventListener("online", go),
    ...(process.env.NODE_ENV !== "production" ? { warn: (text: string) => console.warn(text) } : {}),
  }) as typeof fetch;
}
