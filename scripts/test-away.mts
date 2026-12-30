/**
 * While Merlin is away (an update: 502, 504 or no connection, 15 to 30 seconds), app/ui/netGuard.ts. Pure: a clock of its own.
 *
 *   npx tsx scripts/test-away.mts        exits 1 on any failure
 */
import { check, count, say } from "./pulseRig.mts";
const G = await import("../app/ui/netGuard");

/** A clock that only moves when told to, and the timers on it. */
let t = 0;
let timers: { at: number; fn: () => void; id: number }[] = [];
let id = 1;
const realSet = globalThis.setTimeout;
globalThis.setTimeout = ((fn: () => void, ms = 0) => (timers.push({ at: t + ms, fn, id }), id++)) as never;
globalThis.clearTimeout = ((x: number) => void (timers = timers.filter((y) => y.id !== x))) as never;
const settle = () => new Promise<void>((r) => realSet(r, 0));
async function run(ms: number) {
  const end = t + ms;
  for (;;) {
    await settle();
    const next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    timers = timers.filter((x) => x !== next);
    t = Math.max(t, next.at);
    next.fn();
  }
  t = end;
  await settle();
}
type Say = () => Response | Error;
function page(answer: Say) {
  const x = { back: () => {}, hidden: false, tapped: false, asks: [] as number[], posts: 0, show: () => {}, answer, f: null as unknown as ReturnType<typeof G.guardFetch> };
  const base = (async (_u: string, i?: RequestInit) => {
    if ((i?.method ?? "GET") === "GET") x.asks.push(t);
    else x.posts++;
    const r = x.answer();
    if (r instanceof Error) throw r;
    return r;
  }) as never;
  x.f = G.guardFetch(base, { now: () => t, hidden: () => x.hidden, userAsked: () => x.tapped, whenBack: (go) => void (x.back = go), whenVisible: () => new Promise<void>((r) => (x.show = () => ((x.hidden = false), r()))), origin: "https://merlin.example" });
  return x;
}
const code = (s: number) => new Response("{}", { status: s });
const LOST = new TypeError("Failed to fetch");
const URL_ = "/api/table?unread=1";

say("\n1. An update");
for (const [name, away] of [["502", () => code(502)], ["504", () => code(504)], ["no connection", () => LOST]] as [string, Say][])
  for (const every of [2, 5, 30]) {
    t = 0;
    timers = [];
    const p = page(() => (t < 25_000 ? away() : code(200)));
    let back = -1;
    let said = 0;
    for (; t < 400_000 && back < 0; await run(every * 1000)) void p.f(URL_).then((r) => void (r.ok ? (back = back < 0 ? t : back) : said++), () => void said++);
    check(`${name}, a page that asks every ${every} s: a good answer within 7 s of Merlin being back, and nothing said before it`, back >= 25_000 && back <= 32_000 && !said, { back, said, asks: p.asks.length });
  }
{
  t = 0;
  timers = [];
  const p = page(() => (t < 25_000 ? code(502) : code(200)));
  void Promise.all(Array.from({ length: 20 }, () => p.f(URL_)));
  await run(60_000);
  const gaps = p.asks.slice(1).map((x, i) => x - p.asks[i]);
  check("twenty parts of a page that ask are one ask at a time, 1 to 4 s apart and then 3 to 7", p.asks.length >= 5 && p.asks.length <= 11 && gaps.every((g, i) => (i < 2 ? g >= 1000 && g <= 4000 : g >= 3000 && g <= 7000)), gaps);
}
{
  const first: number[] = [];
  for (let i = 0; i < 300; i++) {
    t = 0;
    timers = [];
    const p = page(() => (t < 25_000 ? code(502) : code(200)));
    void p.f(URL_);
    await run(33_000);
    first.push(p.asks[p.asks.length - 1]);
  }
  const most = Math.max(...[0, 1, 2, 3, 4, 5, 6].map((s) => first.filter((x) => Math.floor((x - 25_000) / 1000) === s).length));
  check("300 members don't come back in the same second", most < 180 && new Set(first.map(Math.round)).size > 200, { most });
}

{
  let most = 0;
  const told: number[] = [];
  for (let k = 0; k < 200; k++) {
    t = 0;
    timers = [];
    let on = false;
    const p = page(() => (on ? code(200) : LOST));
    let ok = false;
    void p.f(URL_).then((r) => void (ok = r.ok));
    await run(20_000);
    on = true;
    p.back();
    await run(1000);
    told.push(p.asks.at(-1)! - 20_000);
    if (!ok) most++;
  }
  check("the device's connection comes back: the page asks within a second, each at its own moment", !most && new Set(told.map(Math.round)).size > 100, { most });
}

say("\n2. Hidden, and a tap");
{
  t = 0;
  timers = [];
  const p = page(() => (t < 25_000 ? code(502) : code(200)));
  p.hidden = true;
  let ok = false;
  void p.f(URL_).then((r) => (ok = r.ok));
  await run(50_000);
  check("a hidden tab asks once and then waits", p.asks.length === 1 && !ok, p.asks);
  p.show();
  await run(1000);
  check("...and asks once when it is shown", p.asks.length === 2 && ok, p.asks);
}
{
  t = 0;
  timers = [];
  let up = false;
  const p = page(() => (up ? code(200) : code(502)));
  void p.f(URL_);
  await run(10);
  up = true;
  p.tapped = true;
  let ok = false;
  void p.f(URL_).then((r) => (ok = r.ok));
  await run(1);
  check("a tap asks at once", ok && p.asks.length === 2, p.asks);
}

say("\n3. Longer than an update");
{
  t = 0;
  timers = [];
  const p = page(() => (t < 300_000 ? code(502) : code(200)));
  const at: [number, number][] = [];
  let going = true;
  void (async () => {
    while (going) await p.f(URL_).then((r) => void at.push([t, r.status])), await new Promise<void>((r) => setTimeout(r, 1000));
  })();
  await run(53_000);
  check("after 45 seconds the page is told", at[0]?.[1] === 502 && at[0][0] >= 45_000 && at[0][0] <= 52_000, at[0]);
  await run(300_000);
  const back = at.find((x) => x[1] === 200);
  check("...and never rests for five minutes: back within 9 s of an answer, however long it took", !!back && back[0] <= 309_000, back);
  check("...at one ask every 2 to 3 seconds at most", p.asks.filter((x) => x < 300_000).length <= 200, p.asks.length);
  going = false;
}

say("\n4. Too many reads in a minute (429)");
const many = (s?: number) => new Response("{}", { status: 429, headers: s ? { "retry-after": String(s) } : {} });
{
  t = 0;
  timers = [];
  const p = page(() => many(5));
  for (let i = 0; i < 1200; i++) void p.f(URL_), await run(250);
  const gaps = p.asks.slice(1).map((x, i) => x - p.asks[i]);
  check("five minutes of 429: never the five-minute rest, and never asked before its time is over", gaps.length > 30 && gaps.every((g) => g >= 6000 && g <= 9500), gaps.slice(0, 8));
}
{
  t = 0;
  timers = [];
  let say_: Say = () => many();
  const p = page(() => say_());
  for (let i = 0; i < 6; i++) void p.f(URL_), await run(10_000);
  say_ = () => code(500);
  const from = p.asks.length;
  for (let i = 0; i < 200; i++) void p.f(URL_), await run(250);
  check("six 429s, then a real fault: it still gets its four asks", from === 6 && p.asks.length - from === 4, [from, p.asks.length]);
}
{
  // Merlin's own count: 300 a minute, the window as lib/rateLimit.ts keeps it.
  const { calmFetch } = await import("../app/ui/shared");
  t = 0;
  timers = [];
  const now0 = Date.now;
  Date.now = () => t;
  let n = 299;
  const p = page(() => (t >= 60_000 ? code(200) : ++n > 300 ? many(5) : code(200)));
  const real = globalThis.fetch;
  globalThis.fetch = p.f as never;
  const got: number[] = [];
  for (let i = 0; i < 4; i++) void calmFetch(`/api/table?${["home", "today", "first", "unread"][i]}=1`, {}, undefined, true).then((r) => void got.push(r.status));
  await run(90_000);
  globalThis.fetch = real;
  Date.now = now0;
  check("Home past the 300 waits and loads by itself when the minute is over", got.length === 4 && got.every((x) => x === 200) && p.asks.at(-1)! < 75_000, { got, asks: p.asks.length });
}
{
  let most = 0;
  for (let k = 0; k < 50; k++) {
    t = 0;
    timers = [];
    const p = page(() => code(502));
    for (let i = 0; i < 10; i++) void p.f(`/api/table?r${i}=1`);
    await run(60_000);
    most = Math.max(most, p.asks.length);
  }
  check(`ten reads that each wait 45 seconds: ${most} asks at most, well under 300`, most <= 150, most);
}

say("\n5. A save that costs or sends something");
{
  const BODY = JSON.stringify({ action: { type: "unlock", id: "c_1" } });
  /** Merlin behind a connection: what each post asked, by its headers. */
  const saves = (answer: (ask: boolean, n: number) => Response | Error) => {
    t = 0;
    timers = [];
    const seen: { id: string; ask: boolean; at: number }[] = [];
    let off = false;
    const f = G.guardFetch((async (_u: string, i?: RequestInit) => {
      const h = new Headers(i?.headers);
      seen.push({ id: h.get("x-rn-once") ?? "", ask: h.get("x-rn-ask") === "1", at: t });
      const r = answer(h.get("x-rn-ask") === "1", seen.length);
      if (r instanceof Error) throw r;
      return r;
    }) as never, { now: () => t, hidden: () => false, userAsked: () => true, whenVisible: () => new Promise<void>(() => {}), origin: "https://merlin.example", offline: () => off });
    return { seen, f, cut: () => (off = true) };
  };
  const json = (s: number, j: unknown) => new Response(JSON.stringify(j), { status: s, headers: { "content-type": "application/json" } });
  const go = async (x: ReturnType<typeof saves>, body = BODY) => {
    let out: { status: number; j: { message?: string; error?: string } } | { threw: string } | null = null;
    void x.f("/api/table", { method: "POST", body }).then(async (r) => (out = { status: r.status, j: await r.json() }), (e: Error) => (out = { threw: e.message }));
    await run(70_000);
    return out as unknown as { status: number; j: { message?: string; error?: string }; threw?: string };
  };
  for (const [name, away] of [["502", () => code(502)], ["504", () => code(504)], ["no connection", () => LOST]] as [string, Say][]) {
    const x = saves((ask, n) => (!ask || t < 20_000 ? away() : json(200, { message: "Opened for 3 credits." })));
    const r = await go(x, JSON.stringify({ action: { type: "unlock", id: name } }));
    check(`${name}, Merlin took it: the page gets the true first answer, sent once`, r.status === 200 && r.j.message === "Opened for 3 credits." && x.seen.filter((s) => !s.ask).length === 1 && new Set(x.seen.map((s) => s.id)).size === 1 && x.seen[0].id.length >= 16, [r, x.seen]);
  }
  const no = saves((ask) => (ask ? json(409, { error: "That didn't save. Try again." }) : LOST));
  const r1 = await go(no);
  check("Merlin never got it: \"That didn't save. Try again.\"", r1.status === 409 && r1.j.error === "That didn't save. Try again.", r1);
  const gone = saves(() => LOST);
  const r2 = await go(gone);
  check("away past the 45 seconds: \"Merlin isn't sure that went through. Try again.\"", r2.status === 409 && r2.j.error === G.NOT_KNOWN && gone.seen.filter((s) => !s.ask).length === 1, r2);
  const next = saves(() => json(200, { message: "Opened for 3 credits." }));
  await go(next);
  await go(next);
  check("the second tap carries the same id, and once it is answered the next tap has a new one", next.seen[0].id === gone.seen[0].id && next.seen[0].id === no.seen[0].id && next.seen[1].id !== next.seen[0].id, [no.seen[0], gone.seen[0], next.seen]);
  const cut = saves(() => LOST);
  cut.cut();
  const r3 = await go(cut, JSON.stringify({ action: { type: "unlock", id: "cut" } }));
  check("no connection to begin with: said at once, nothing asked", !!r3.threw && cut.seen.length === 1, [r3, cut.seen]);
  const plain = saves(() => code(502));
  const r4 = await go(plain, JSON.stringify({ action: { type: "settings", nameHidden: true } }));
  check("any other save goes once, with no id and no waiting", r4.status === 502 && plain.seen.length === 1 && !plain.seen[0].id, [r4, plain.seen]);
}

say("\n6. A small save that didn't go through");
{
  const { trySave } = await import("../app/ui/tryAgain");
  const run1 = async (r: { ok?: boolean; error?: string; message?: string }[], what?: string) => {
    const said: { text: string; again?: () => void }[] = [];
    let k = 0;
    const ok = await trySave((text, _e, o) => void said.push({ text, again: o?.action?.onClick }), async () => r[Math.min(k++, r.length - 1)], what);
    return { said, ok, runs: () => k };
  };
  const a = await run1([{ ok: false, message: "That didn't save. Try again." }, { ok: true, message: "" }]);
  a.said[0]?.again?.();
  await settle();
  check("said with one button that does it again", !a.ok && a.said.length === 1 && a.said[0].text === "That didn't save." && a.runs() === 2, a.said);
  const b = await run1([{ error: "Merlin couldn't be reached. Check your connection and try again." }]);
  check("nobody can say: never \"That didn't save\"", b.said[0].text === "Merlin isn't sure that went through.", b.said);
  const c = await run1([{ error: "You already gave the most facts for today." }]);
  check("Merlin's own no keeps its words and has no button", c.said[0].text === "You already gave the most facts for today." && !c.said[0].again, c.said);
  const d = await run1([{ ok: true, message: "Saved." }]);
  check("saved: nothing is said", d.ok && !d.said.length);
}

say("\n7. A restart, then a busy server");
{
  // Away for 20 s, "too many" to 35 s, busy to 45 s, then well: Home's own read, its clock (every 20 s after one that failed, homeDayStore.ts),
  // the tab coming back to it, and Pipeline's read, as a save waits to hear whether it went through.
  const { calmFetch } = await import("../app/ui/shared");
  const { loadDay } = await import("../app/post/ui3/homeDayStore");
  const busy = () => new Response("{}", { status: 503, headers: { "retry-after": "2" } });
  const now0 = Date.now;
  const real = globalThis.fetch;
  Date.now = () => t;
  /** The least time from each answer to the next ask of the same address. */
  const least = (at: number) => (at < 20_000 ? 1000 : at < 35_000 ? 5000 : 1500);
  const early: unknown[] = [];
  const late: number[] = [];
  const posts: unknown[] = [];
  let [alone, all] = [0, 0];
  try {
    for (let k = 0; k < 60; k++) {
      for (const full of [false, true]) {
        t = 0;
        timers = [];
        const asks: { url: string; at: number }[] = [];
        const sent: { ask: boolean; at: number }[] = [];
        const f = G.guardFetch((async (u: string, i?: RequestInit) => {
          if ((i?.method ?? "GET") === "GET") asks.push({ url: String(u), at: t });
          else sent.push({ ask: new Headers(i?.headers).get("x-rn-ask") === "1", at: t });
          if (t < 20_000) return code(502);
          if (t < 35_000) return many(5);
          if (t < 45_000) return busy();
          return new Response(JSON.stringify((i?.method ?? "GET") === "GET" ? { picks: [], day: "2026-12-30" } : { message: "Opened for 3 credits." }), { status: 200 });
        }) as never, { now: () => t, hidden: () => false, userAsked: () => false, whenVisible: () => new Promise<void>(() => {}), origin: "https://merlin.example" });
        globalThis.fetch = f as never;
        let going = 0;
        let missed = false;
        const read = () => (going++, void loadDay().then((ok) => (going--, (missed = !ok))));
        read();
        let answer = 0;
        if (full) {
          void calmFetch("/api/table?pipeline=1", {}, undefined, true);
          void f("/api/table", { method: "POST", body: JSON.stringify({ action: { type: "unlock", id: `c_${k}` } }) }).then((r) => (answer = r.status));
        }
        for (let n = 1; n <= 12; n++) {
          await run(10_000);
          if (n % 2 === 0 && missed && !going) read();
          if (full && n <= 5) read();
        }
        for (const url of new Set(asks.map((a) => a.url))) {
          const mine = asks.filter((a) => a.url === url && a.at <= 60_000);
          mine.slice(1).forEach((a, i) => mine[i].at < 45_000 && a.at - mine[i].at < least(mine[i].at) && early.push([url.slice(11, 17), mine[i].at, a.at]));
          if (url.includes("home")) {
            const before = mine.filter((a) => a.at < 45_000).length;
            if (full) all += before;
            else alone += before;
            late.push(mine.find((a) => a.at >= 45_000)?.at ?? 999_999);
          }
        }
        if (full && (sent.filter((x) => !x.ask).length !== 1 || answer !== 200)) posts.push([sent, answer]);
      }
    }
  } finally {
    globalThis.fetch = real;
    Date.now = now0;
  }
  check("no address is asked again before its wait is over, whoever asks", !early.length, early.slice(0, 6));
  check(`a page with everything asking reads Home no more often than one read alone: ${(all / 60).toFixed(1)} and ${(alone / 60).toFixed(1)} asks`, all / alone < 1.25, [all, alone]);
  check("Home comes by itself within 20 s of the server being well", late.every((x) => x <= 65_000), Math.max(...late));
  check("the save is sent once, asked about until Merlin can say, and gets the true answer", !posts.length, posts[0]);
}

say("\n8. What stays as it was");
{
  t = 0;
  timers = [];
  const p = page(() => code(500));
  for (let i = 0; i < 200; i++) void p.f(URL_), await run(250);
  check("a real fault (500): four asks, then five minutes of rest", p.asks.length === 4 && G.HOLD_MS === 300_000, p.asks);
}
{
  t = 0;
  timers = [];
  for (const a of [() => code(502), () => LOST] as Say[]) {
    const p = page(a);
    const got = await p.f("/api/table", { method: "POST", body: "{}" }).then((r) => r.status, () => "lost");
    await run(60_000);
    check(`a save is never sent twice by itself (${got})`, p.posts === 1);
  }
  const p = page(() => code(502));
  const got = await Promise.race([p.f("/api/integrations/slack/callback?code=x").then((r) => r.status), run(60_000).then(() => "waited")]);
  check("nor is a sign-in at another app", got === 502 && p.asks.length === 1);
}
globalThis.setTimeout = realSet;
console.log(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
