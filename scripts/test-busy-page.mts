/**
 * The page side of a busy server. Merlin answers "busy" (a 503 with Retry-After) for a few seconds after a release, or when many
 * pages are asked for at once. The page waits it out and draws, and says "didn't load" only when that is so. The page's own code runs
 * here (the guard on its reads, calmFetch, Home's day, the Companies list), on a made-up clock, against a pretend server. No browser.
 *
 *   npx tsx scripts/test-busy-page.mts      exits 1 on any failure
 *
 *  - the guard (app/ui/netGuard.ts): "busy" is neither a failure nor an answer. Asks rest until the server said to come back;
 *  - Home's day is drawn once the server is free, and never says "Your day didn't load." before that;
 *  - Companies on a full load asks again when the early read of its first page (app/Root.tsx) came back busy;
 *  - Show more says it when the next companies didn't load, and a new tab never says so while its own read is on the way;
 *  - a list read again keeps the rows past the 200 one read answers: none twice, none missing, none that left;
 *  - the whole table waits the longer of its own wait and the server's; the words say busy when the server was busy.
 */
import Module, { register } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

(globalThis as { React?: unknown }).React = React;
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 700)}`}`);
};

const G = await import("../app/ui/netGuard");
const { calmFetch } = await import("../app/ui/shared");
const D = await import("../app/post/ui3/homeDayStore");
const TP = await import("../app/post/ui3/targetsPages");
const TM = await import("../app/post/ui3/targetsModel");
const St = await import("../app/post/states");
const { localDay } = await import("../lib/localDay");

/* ---------- the clock: it moves only in pass(), timers run in order, and what they start is done before the next ---------- */
const soon = setImmediate;
let now = Date.now();
let ids = 0;
const timers = new Map<number, { at: number; f: () => void; every?: number }>();
Date.now = () => now;
globalThis.setTimeout = ((f: () => void, ms = 0) => (timers.set(++ids, { at: now + Math.max(0, ms), f }), ids)) as never;
globalThis.setInterval = ((f: () => void, ms = 0) => (timers.set(++ids, { at: now + ms, f, every: ms }), ids)) as never;
globalThis.clearTimeout = globalThis.clearInterval = ((id: number) => void timers.delete(id)) as never;
const settle = async () => {
  for (let k = 0; k < 12; k++) await new Promise<void>((go) => void soon(go));
};
const pass = async (ms: number) => {
  const end = now + ms;
  for (;;) {
    await settle();
    const [id, t] = [...timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0] ?? [];
    if (!t) break;
    now = Math.max(now, t.at);
    if (t.every) t.at += t.every;
    else timers.delete(id!);
    t.f();
  }
  now = end;
  await settle();
};
(globalThis as { document?: unknown }).document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };

/* ---------- a hook on its own: state, refs, memos, effects and stores, run again whenever its state changes ---------- */
type Cell = { v?: unknown; d?: unknown[]; off?: unknown; set?: (n: unknown) => void; current?: unknown };
const inside = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } }).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
function mount<P, R>(hook: (p: P) => R, first: P) {
  const cells: Cell[] = [];
  let i = 0;
  let result!: R;
  let props = first;
  let due = false;
  let dead = false;
  let todo: (() => void)[] = [];
  const same = (a: unknown[] | undefined, b: unknown[] | undefined) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  const again = () => {
    if (due || dead) return;
    due = true;
    queueMicrotask(() => ((due = false), dead || render()));
  };
  const memo = (f: () => unknown, d?: unknown[]) => {
    const k = i++;
    if (!cells[k] || !same(cells[k].d, d)) cells[k] = { v: f(), d };
    return cells[k].v;
  };
  const H = {
    useState: (init: unknown) => {
      const c = (cells[i++] ??= { v: typeof init === "function" ? (init as () => unknown)() : init });
      c.set ??= (n) => {
        const v = typeof n === "function" ? (n as (x: unknown) => unknown)(c.v) : n;
        if (Object.is(v, c.v)) return;
        c.v = v;
        again();
      };
      return [c.v, c.set];
    },
    useRef: (v: unknown) => (cells[i++] ??= { current: v }),
    useMemo: memo,
    useCallback: (f: unknown, d?: unknown[]) => memo(() => f, d),
    useEffect: (f: () => unknown, d?: unknown[]) => {
      const k = i++;
      if (cells[k] && same(cells[k].d, d)) return;
      const off = cells[k]?.off;
      const c: Cell = (cells[k] = { d });
      todo.push(() => {
        if (typeof off === "function") off();
        c.off = f();
      });
    },
    useSyncExternalStore: (sub: (f: () => void) => unknown, snap: () => unknown) => {
      const k = i++;
      if (!cells[k]) {
        const c: Cell = (cells[k] = {});
        todo.push(() => void (c.off = sub(again)));
      }
      return snap();
    },
  };
  function render() {
    i = 0;
    const was = inside.H;
    inside.H = H;
    try {
      result = hook(props);
    } finally {
      inside.H = was;
    }
    const run = todo;
    todo = [];
    for (const f of run) f();
  }
  render();
  return {
    get: () => result,
    set: (p: P) => ((props = p), render()),
    end: () => {
      dead = true;
      for (const c of cells) if (typeof c?.off === "function") c.off();
    },
  };
}

/* ---------- a page: its own guard in front of a pretend server ---------- */
type Answer = { status: number; body?: unknown; ms?: number; after?: number | null };
let asked: { t: number; status: number; from: number }[] = [];
let tapped = false;
let t0 = 0;
const page = (answer: (u: URL, t: number) => Answer | null) => {
  asked = [];
  t0 = now;
  const base = (async (x: string) => {
    const u = new URL(String(x), "https://merlin.example");
    const a = answer(u, now - t0);
    asked.push({ t: now - t0, status: a?.status ?? 0, from: Number(u.searchParams.get("from") ?? 0) });
    await new Promise<void>((go) => void setTimeout(go, a?.ms ?? 60));
    if (!a) throw new TypeError("Failed to fetch");
    const after = a.status === 503 ? (a.after === undefined ? 2 : a.after) : null;
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: after ? { "retry-after": String(after) } : {} });
  }) as unknown as typeof fetch;
  const f = G.guardFetch(base, { now: () => now, hidden: () => false, userAsked: () => tapped, whenVisible: async () => {}, origin: "https://merlin.example" });
  globalThis.fetch = f as unknown as typeof fetch;
  return f;
};
const busy: Answer = { status: 503, body: { error: "Merlin is busy right now. Try again in a moment." } };
const times = () => asked.map((x) => `${(x.t / 1000).toFixed(1)}s ${x.status}`);
/** What `f` answers now, once it has. */
const got = async <T,>(p: Promise<T>, ms: number): Promise<T | "nothing yet"> => {
  let v: T | "nothing yet" = "nothing yet";
  void p.then((x) => (v = x));
  await pass(ms);
  return v;
};

/* ---------- the guard ---------- */
{
  const u = "/api/table?radar=1";
  const f = page((_u, t) => (t < 20_000 ? busy : { status: 200 }));
  // A card that asks again every quarter of a second, whatever it is told.
  let free = 0;
  for (let k = 0; k < 120; k++) {
    void f(u).then((r) => r.ok && (free ||= now - t0));
    await pass(250);
  }
  const during = asked.filter((x) => x.t < 20_000);
  check("busy for 20 seconds: the page's own asks reach the server at the pace it said, not at theirs", during.length >= 8 && during.length <= 14 && during.every((x, k) => !k || x.t - during[k - 1].t >= 1500), times());
  check("and the first ask once it is free gets its answer", free > 20_000 && free < 22_000, { free });
}
{
  const f = page((_u, t) => (t < 1000 ? { status: 500 } : t < 60_000 ? busy : { status: 500 }));
  const u = "/api/table?radar=1";
  const every = async (ms: number) => {
    for (let k = 0; k < ms / 250; k++) {
      void f(u).catch(() => {});
      await pass(250);
    }
  };
  await every(60_000);
  const mid = asked.length;
  await every(120_000);
  const real = asked.slice(mid).filter((x) => x.status === 500).length;
  check("a real failure before a busy spell still counts after it: 1, then 3 more, then the page rests", asked.filter((x) => x.status === 500 && x.t < 1000).length === 1 && real === G.RETRIES, { real, first: times().slice(0, 4) });
}
{
  const f = page((_u, t) => (t < 900 ? busy : { status: 200 }));
  const u = "/api/table?radar=1";
  await got(f(u), 100);
  const held = await got(f(u), 0);
  now += 900;
  tapped = true;
  const tap = await got(f(u), 100);
  tapped = false;
  check("a tap asks a busy server at once", held !== "nothing yet" && held.status === 503 && held.headers.has("x-rn-held") && tap !== "nothing yet" && tap.status === 200 && asked.length === 2, times());
}
for (const [s, most] of [[3, 6], [12, 15], [40, 43]] as const) {
  page((_u, t) => (t < s * 1000 ? busy : { status: 200 }));
  const from = now;
  let ended = 0;
  let status = 0;
  void calmFetch("/api/table?radar=1").then((r) => ((ended = now - from), (status = r.status)));
  await pass(70_000);
  check(`busy for ${s} seconds, nobody taps: the page has its answer by ${most} seconds`, status === 200 && ended <= most * 1000, { ended, status, asked: times() });
}
{
  const f = page(() => ({ ...busy, after: null }));
  for (let k = 0; k < 200; k++) {
    void f("/api/table?radar=1");
    await pass(250);
  }
  check("a 503 that names no time to come back (a server that is down) is a failure, as before", asked.length === 1 + G.RETRIES, times());
}

/* ---------- the whole table's wait, and the words ---------- */
check("the whole table waits the longer of its own wait and the server's", JSON.stringify([0, 1, 2, 3, 9].map((k) => G.fullRetryMs(2, k))) === "[2000,5000,15000,15000,15000]" && G.fullRetryMs(8, 0) === 8000 && G.fullRetryMs(600, 0) === 120_000, [0, 1, 2, 3].map((k) => G.fullRetryMs(2, k)));
check("a table that failed for good is asked for three more times, then never by itself", JSON.stringify([0, 1, 2, 3].map((k) => G.fullRetryMs(null, k))) === "[2000,5000,15000,null]" && G.fullRetryMs(null, null) === null && G.fullRetryMs(2, null) === 2000, [0, 1, 2, 3].map((k) => G.fullRetryMs(null, k)));
{
  const says = () => renderToStaticMarkup(React.createElement(St.Failed, { what: "Your companies", retry: () => {} })).replace(/&#x27;/g, "'");
  page(() => busy);
  await got(fetch("/api/table?radar=1"), 100);
  const b = says();
  page(() => null);
  // A lost connection is asked again for 45 seconds first (it may be an update of Merlin).
  await got(fetch("/api/table?radar=1").catch(() => null), 60_000);
  const n = says();
  check("a page that didn't load says the server was busy when it was, and the connection when it was not", b.includes("Merlin is busy right now. Try again in a moment.") && !b.includes("connection") && n.includes("Check your connection") && !n.includes("busy"), { b, n });
}

/* ---------- Home ---------- */
{
  page((_u, t) => (t < 12_000 ? busy : { status: 200, body: { day: localDay(), picks: [], targets: [], follow: [] } }));
  const h = mount((p: { on: boolean }) => D.useDay(p.on), { on: true });
  let said = false;
  let drawn = 0;
  for (let k = 0; k < 120 && !drawn; k++) {
    await pass(250);
    said ||= h.get().failed;
    if (h.get().day) drawn = now - t0;
  }
  check("Home, the server busy for 12 seconds: the day is drawn by 15 seconds, and never \"didn't load\" before", drawn > 0 && drawn <= 15_000 && !said, { drawn, said, asked: times() });
  h.end();
}

/* ---------- Companies ---------- */
type Co = { id: string; name: string };
const val = (v: string) => ({ s: "value", v });
const rec = (id: string): Co => ({ id, name: `Made Up ${id}`, iconDomain: null, cells: { industry: val("SaaS"), employees: val("51-200") }, country: "United States", friendly: { score: 0, tier: null, fractional: 0, open: 0, functions: [], operators: 0, recent: 0 }, engagements: [], people: [], following: false, facts: { known: 0, locked: 0, missing: 0 }, updatedAt: null }) as unknown as Co;
let list: string[] = [];
/** Companies the member hid. */
let hid = 0;
const answered = (u: URL) => {
  const a = TM.targetsAsk({ tab: u.searchParams.get("tab"), tile: u.searchParams.get("tile"), q: u.searchParams.get("q"), qf: u.searchParams.get("qf") });
  const from = Number(u.searchParams.get("from") ?? 0);
  const n = Math.min(Number(u.searchParams.get("n") ?? 50), 200);
  const some = list.slice(from, from + n);
  // As the server sends them (memberCounts): All Companies with nothing on never says how many there are.
  const counts = TM.memberCounts({ tabs: { opps: list.length, all: list.length, saved: 0, watching: 0 }, qf: { fit: 0, hiring: 0, warm: 0, new: 0, raised12: 0, raised36: 0 }, ideal: 0, fit: null, hiring: 0, hiddenN: hid, n: list.length, savedOnly: 0 }, a);
  return { targets: { key: TM.askKey(a), from, next: from + n < list.length ? from + n : null, rows: some.map((id) => ({ id, own: false, ways: null, warm: null, lockedWay: false, inPipe: false, open: false })), counts, pathsOn: true, version: "b:1" }, companies: some.map(rec) };
};
const me = { id: "m1", function: "Sales", icp: null, ui3Hidden: [], ui3Saved: [] };
type Props = { tab: string; pipe: unknown };
const useList = (p: Props) => TP.useTargetsPages({ tab: p.tab, tile: "all", q: "", qf: null } as never, { me: me as never, byId: new Map(), changed: "b:1", pipe: p.pipe, inPipe: new Set<string>() });
const ids600 = Array.from({ length: 600 }, (_, k) => `c${k}`);

for (const early of [true, false]) {
  list = ids600;
  page((u, t) => (t < 3000 ? busy : { status: 200, body: answered(u) }));
  // As app/Root.tsx prefetchUi3Page asks, on a full load of Companies.
  if (early) (globalThis as { __merlinTargetsEarly?: unknown }).__merlinTargetsEarly = { key: TM.askKey(TM.targetsAsk({ tab: "opps" })), p: fetch("/api/table?targets=1&tab=opps&tile=all&from=0").then((r) => (r.ok ? r.json() : null)) };
  me.id = `early-${early}`;
  const h = mount(useList, { tab: "opps", pipe: null });
  let said = false;
  let drawn = 0;
  for (let k = 0; k < 120 && !drawn; k++) {
    await pass(250);
    said ||= h.get().failed;
    if (h.get().rows.length) drawn = now - t0;
  }
  check(`Companies ${early ? "on a full load" : "from another page"}, the server busy for 3 seconds: its rows by 5 seconds, and never "didn't load" before`, drawn > 0 && drawn <= 5000 && !said && h.get().rows.length === 50, { drawn, said, asked: times() });
  h.end();
}
{
  list = ids600;
  me.id = "gone";
  page(() => busy);
  const h = mount(useList, { tab: "opps", pipe: null });
  await pass(60_000);
  check("a list that never comes says so", h.get().failed && !h.get().moreFailed && !h.get().rows.length, times());
  h.end();
}
{
  list = ids600;
  me.id = "more";
  let slow = 60;
  page((u) => (Number(u.searchParams.get("from")) > 0 ? busy : { status: 200, body: answered(u), ms: slow }));
  const h = mount(useList, { tab: "watching", pipe: null });
  await pass(500);
  const before = h.get().rows.length;
  h.get().more();
  await pass(1000);
  const waits = h.get().busy && !h.get().moreFailed;
  await pass(30_000);
  check("Show more that didn't load says so by its button, over the rows that stay", before === 50 && waits && h.get().moreFailed && !h.get().busy && !h.get().failed && h.get().rows.length === 50, { before, waits, more: h.get().moreFailed });
  h.get().more();
  await pass(100);
  check("asked again, it no longer says so", !h.get().moreFailed && h.get().busy);
  await pass(30_000);
  slow = 3000;
  tapped = true;
  h.set({ tab: "saved", pipe: null });
  await pass(1000);
  const on = h.get();
  tapped = false;
  await pass(3000);
  check("the next tab never says \"didn't load\" while its own read is on the way", !on.failed && !on.moreFailed && on.pending && h.get().ready && h.get().rows.length === 50, { failed: on.failed, pending: on.pending });
  h.end();
}

/* ---------- a list read again ---------- */
{
  const seen = (h: { get: () => { rows: { i: { c: { id: string } } }[] } }) => h.get().rows.map((r) => r.i.c.id);
  const shown = async (h: ReturnType<typeof mount<Props, ReturnType<typeof useList>>>, n: number) => {
    for (let k = 0; k < 40 && h.get().rows.length < n && h.get().next != null; k++) {
      h.get().more();
      await pass(200);
    }
  };
  let turn = 0;
  const cases: [string, (l: string[]) => string[]][] = [
    ["nothing moved", (l) => l],
    ["a company came in near the top", (l) => [...l.slice(0, 3), "new1", ...l.slice(3)]],
    ["a company near the top left", (l) => l.filter((x) => x !== "c7")],
    ["one left and one came in", (l) => ["new1", ...l.filter((x) => x !== "c7")]],
    ["one from far down moved to the top", (l) => ["c250", ...l.filter((x) => x !== "c250")]],
    ["five left", (l) => l.filter((x) => !["c1", "c2", "c50", "c120", "c199"].includes(x))],
  ];
  // All Companies never says its count, and a company leaves it when the member hides it. The other lists do say theirs.
  for (const tab of ["all", "opps"]) for (const [what, change] of cases) {
    list = ids600;
    hid = 0;
    me.id = `cut-${++turn}`;
    page((u) => ({ status: 200, body: answered(u) }));
    const h = mount(useList, { tab, pipe: { v: 1 } });
    await pass(500);
    await shown(h, 300);
    const had = seen(h).length;
    list = change(ids600);
    if (tab === "all") hid = ids600.filter((x) => !list.includes(x)).length;
    // A company added to the pipeline: the page asks for its list again.
    h.set({ tab, pipe: { v: 2 } });
    await pass(2000);
    const after = seen(h);
    const right = after.join() === list.slice(0, after.length).join();
    await shown(h, 500);
    const then = seen(h);
    check(`300 rows of ${tab === "all" ? "All Companies" : "Opportunities"}, read again (${what}): the member keeps their place, and Show more goes on where they were`, had === 300 && after.length >= 295 && right && then.length >= 495 && then.join() === list.slice(0, then.length).join(), { had, after: after.length, right, first: after.findIndex((x, k) => x !== list[k]), then: then.length });
    h.end();
    // Back from a company's page: the rows are there at once, and still there once the list was read again.
    if (what !== "nothing moved") continue;
    const b = mount(useList, { tab, pipe: { v: 2 } });
    const at0 = seen(b).length;
    await pass(2000);
    check("back from a company's page, a long list is as long as it was", at0 === then.length && seen(b).length === then.length, { left: then.length, at0, later: seen(b).length });
    b.end();
  }
  // Moved down past the rows read again: still on the page, once.
  list = ids600;
  hid = 0;
  me.id = "down";
  page((u) => ({ status: 200, body: answered(u) }));
  const h = mount(useList, { tab: "all", pipe: { v: 1 } });
  await pass(500);
  await shown(h, 300);
  list = [...ids600.slice(0, 5), ...ids600.slice(6, 280), "c5", ...ids600.slice(280)];
  h.set({ tab: "all", pipe: { v: 2 } });
  await pass(2000);
  const after = seen(h);
  check("a company that moved far down stays on the page, once, and none is lost", after.length === 300 && new Set(after).size === 300 && ids600.slice(0, 300).every((x) => after.includes(x)), { n: after.length });
  h.end();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
