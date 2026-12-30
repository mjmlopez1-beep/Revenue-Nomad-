/**
 * Back is exactly where they left off (owner, Dec 30, 2026): page, tab, filters, search words, open drawer and scroll.
 * Each place is set up by hand, left, and come back to three ways: the browser's Back, Forward and Back again, and a reload.
 *
 *   npm run build && npx tsx scripts/test-back.mts            ONLY="map,pods" runs the journeys with those words in their name
 *   READY_ROOT=<another build> runs them on that build        SHOTS=<folder> keeps a picture of each place that is not the same
 *
 * Every person and company is invented (homeLoopWorld.mts, comm3World.mts).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { writeComm3World } from "./comm3World.mts";
import * as W from "./homeLoopWorld.mts";
import { nap, rig } from "./readyRig.mts";
import * as X from "./warm2-world.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type P = any;
const ONLY = (process.env.ONLY ?? "").split(",").filter(Boolean);
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.WIDTHS ?? "1440,390").split(",").map(Number);
const on = (name: string) => !ONLY.length || ONLY.some((x) => name.toLowerCase().includes(x.toLowerCase()));

const comm3 = (s: any, seed: any, t0: number) => {
  const d = mkdtempSync(path.join(tmpdir(), "rn-back-w-"));
  writeComm3World(d, t0);
  Object.assign(s, JSON.parse(readFileSync(path.join(d, "intel.json"), "utf8")));
  Object.assign(seed, JSON.parse(readFileSync(path.join(d, "intel-seed.json"), "utf8")));
  rmSync(d, { recursive: true, force: true });
};

/** What a member sees of where they are: the page, every choice on it, what is typed, what is open, how much is shown, and how far down. */
const seen = async (p: P) => {
  await p.evaluate("globalThis.__name ??= (f) => f");
  return p.evaluate(() => {
    const shown = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
    const say = (e: Element) => (e.getAttribute("aria-label") ?? (e as HTMLElement).innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    const all = (q: string, r: ParentNode = document) => [...r.querySelectorAll(q)].filter(shown);
    const root = document.querySelector("main") ?? document.body;
    // On a computer the page's own column scrolls, on a phone the window does.
    const box = [...document.querySelectorAll<HTMLElement>(".tp-main-page, #tp-results, .wb-main")].find((e) => e.scrollHeight - e.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    return {
      at: new URLSearchParams(location.search).get("p") ?? "",
      head: all("h1").map(say).join("|"),
      on: all('[aria-pressed="true"],[role="tab"][aria-selected="true"]').map(say).join("|"),
      typed: all("input:not([type=checkbox]):not([type=radio]),textarea").map((e) => (e as HTMLInputElement).value).filter(Boolean).join("|"),
      open: all('[role="dialog"]').map((e) => say(e.querySelector("h1,h2,h3") ?? e)).join("|"),
      buttons: all("button,a", root).length,
      y: Math.round(box ? box.scrollTop : window.scrollY),
    };
  });
};
type Seen = Record<string, any>;
const same = (a: Seen, b: Seen) => Object.keys(a).filter((k) => (k === "y" ? Math.abs(a.y - b.y) > 6 : a[k] !== b[k]));
/** The page as it stands once nothing moves on it any more. */
async function still(p: P, ms = 9000): Promise<Seen> {
  let was = await seen(p).catch(() => null);
  let calm = 0;
  for (const end = Date.now() + ms; Date.now() < end; ) {
    await nap(200);
    const now = await seen(p).catch(() => null);
    calm = was && now && !same(was, now).length && !(await p.locator("[aria-busy=true]:visible, .rn-bone:visible").count().catch(() => 1)) ? calm + 1 : 0;
    was = now;
    if (calm >= 4) break;
  }
  return was as Seen;
}

type Rig = Awaited<ReturnType<typeof rig>>;
const PORT = Number(process.env.PORT ?? 7861);
const r = await rig("back", PORT, { env: { RN_COMM3: "1", RN_POD_REACH: "1" }, world: comm3 });
const { check } = r;
const btn = (p: P, name: string | RegExp) => p.getByRole("button", { name }).locator("visible=true").first();
/** Tap a page in the sidebar, or its tab on the phone (More when it has none of its own). */
async function nav(p: P, key: string) {
  const at = p.locator(`[data-nav="${key}"]:visible`).first();
  if (!(await at.count())) await p.locator('[data-nav="more"]:visible').click();
  await p.locator(`[data-nav="${key}"]:visible`).first().click();
}
const BOX = `[...document.querySelectorAll(".tp-main-page, #tp-results, .wb-main")].find((e) => e.scrollHeight - e.clientHeight > 1 && /auto|scroll/.test(getComputedStyle(e).overflowY))`;
async function scroll(p: P, y: number) {
  await p.evaluate(`(${BOX} ?? window).scrollTo(0, ${y})`);
  await nap(350);
}
/** The page's own Back button. */
const ownBack = async (p: P) => (await shut(p), p.locator(".cv-back:visible, .pd-back:visible, .u3-backbar button:visible, main button:visible:text-is('Back')").first().click());
/** A phone opens a seat as a sheet over its company: put it away first, as they would. */
async function shut(p: P) {
  for (let i = 0; i < 3 && (await p.locator('[role="dialog"]:visible').count()); i++) (await p.keyboard.press("Escape")), (await nap(600));
}

/**
 * A tap as a person does it: the row is brought into view, the page comes to rest, then the tap. Playwright scrolls and taps
 * in the same instant, which no hand can do, and where they were is where they tapped.
 */
let tappedAt: number | null = null;
async function tap(p: P, loc: P) {
  // In the middle of the screen, clear of the bars at the top and the bottom.
  await loc.evaluate((e: Element) => e.scrollIntoView({ block: "center" }));
  await nap(350);
  tappedAt = Math.round(await p.evaluate(`${BOX}?.scrollTop ?? scrollY`));
  await loc.click();
}

/** One place: set up, left, and come back to. */
async function place(name: string, at: string, o: { do?: (p: P, w: number) => Promise<unknown>; y?: number; leave?: string | ((p: P) => Promise<unknown>); who?: keyof typeof W.TOK; reload?: boolean; own?: boolean; /** A list that draws more as its end comes into view: at least as many as before. */ grows?: boolean; on?: Rig; tok?: string }) {
  if (!on(name)) return;
  for (const w of SIZES) {
    const p = await (o.on ?? r).open(o.tok ?? W.TOK[o.who ?? "LONG"], at, { w, h: 900 });
    const line = `${name} (${w})`;
    try {
      await still(p);
      await o.do?.(p, w);
      await still(p);
      if (o.y) await scroll(p, o.y);
      const was = await still(p);
      const back = async (how: string) => {
        const look = async (ms?: number) => { const x = await still(p, ms); if (o.grows && x.buttons > was.buttons) x.buttons = was.buttons; return x; };
        let now = await look();
        for (const end = Date.now() + 5000; same(was, now).length && Date.now() < end; ) now = await look(1500);
        const off = same(was, now);
        check(`${line}: ${how}`, !off.length, Object.fromEntries(off.map((k) => [k, [was[k], now[k]]])));
        if (off.length && SHOTS) await p.screenshot({ path: path.join(SHOTS, `${line.replace(/\W+/g, "-")}-${how.replace(/\W+/g, "-")}.png`) });
      };
      tappedAt = null;
      await p.evaluate("window.sameLoad = true");
      if (typeof o.leave === "function") await o.leave(p);
      else await nav(p, o.leave ?? "today");
      const away = await still(p);
      was.y = tappedAt ?? was.y;
      if (!(await p.evaluate("window.sameLoad"))) check(`${line}: it opened without loading the whole app again`, false, away.at);
      if (!same(was, away).length) check(`${line}: it was left`, false, away);
      if (o.own) {
        await ownBack(p);
        await back("the page's own Back");
        await p.goForward();
        await still(p);
        await shut(p);
      }
      await p.goBack();
      await back("the browser's Back");
      await p.goForward();
      await still(p);
      await shut(p);
      await p.goBack();
      await back("Forward, and Back again");
      if (o.reload !== false) {
        await p.reload({ waitUntil: "load" });
        await back("a reload");
      }
    } catch (e) {
      check(`${line}: ran to its end`, false, (e as Error).message.split("\n").slice(0, 3).join(" "));
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${line.replace(/\W+/g, "-")}-stopped.png`) }).catch(() => {});
    }
    await p.context().close();
  }
}

let warm: Rig | null = null;
try {
  /* ---------- lists: tab, filter, words, scroll ---------- */
  await place("Companies: tab, filter and scroll", "/?p=table", { do: async (p) => { await p.getByRole("tab", { name: /^All Companies/ }).first().click(); }, y: 900 });
  await place("Companies: Hiring now", "/?p=table", { do: (p) => btn(p, /^Hiring now/).click(), y: 400 });
  await place("People: a list and a search", "/?t=people", { do: async (p, w) => { if (w < 500) return void (await p.getByRole("combobox", { name: /^View/ }).first().selectOption("all")); await p.getByRole("tab", { name: /^Everyone/ }).first().click(); await p.getByPlaceholder("Search a name, company or title").first().fill("made"); } });
  await place("Fractionals: a filter and a search", "/?p=fractionals", { do: async (p) => { await btn(p, /^Same clients as you/).click(); await p.getByPlaceholder(/Name, function, industry/).first().fill("Finance"); } });
  await place("Fractionals: more of them, and scroll", "/?p=fractionals", { do: (p) => btn(p, "See more").click(), y: 1400, grows: true });
  await place("Crystal Ball: tab and days", "/?p=radar", { do: async (p) => { await btn(p, "7 days").click(); await p.getByRole("tab", { name: /^Role posted/ }).first().click(); }, y: 500 });
  await place("Crystal Ball: the table", "/?p=radar", { do: (p) => btn(p, "Table and tuning").click(), y: 300 });
  await place("Crystal Ball: Lookalikes", "/?p=radar", { do: (p) => btn(p, "Lookalikes").click() });
  await place("Rates: by the hour, and scroll", "/?p=rates", { do: (p) => btn(p, "Per hour").click(), y: 900 });
  await place("Your seats: all seats", "/?p=seats", { do: (p) => p.getByRole("tab", { name: /^All seats/ }).first().click() });
  await place("Home: scroll", "/", { y: 700, leave: "companies" });
  await place("Home: a row opened, and scroll", "/", { do: (p) => p.locator("[data-fold-more]:visible").first().click(), y: 700, leave: "companies" });

  /* ---------- a list, its company, and back ---------- */
  await place("Companies to a company", "/?p=table", { do: (p) => btn(p, /^Hiring now/).click(), y: 300, own: true, leave: (p) => tap(p, p.getByRole("link", { name: /Fernhill Data/ }).locator("visible=true").first()) });
  await place("Fractionals to a company", "/?p=fractionals", { do: (p) => btn(p, /^Same clients as you/).click(), y: 100, own: true, leave: (p) => tap(p, p.getByRole("link", { name: /^Open / }).locator("visible=true").first()) });
  await place("Crystal Ball to a company", "/?p=radar", { do: (p) => btn(p, "7 days").click(), y: 200, own: true, leave: (p) => tap(p, btn(p, /^Open$/)) });

  /* ---------- the search on every page: a result and back, then the X goes to the page it was asked from ---------- */
  if (on("search")) for (const w of SIZES) {
    const p = await r.open(W.TOK.LONG, "/?t=seats", { w, h: 900 });
    await still(p);
    await nav(p, "warm");
    await still(p);
    if (w < 500) await p.getByRole("button", { name: /^Search/ }).locator("visible=true").first().click();
    const box = p.getByPlaceholder(/^Search companies/).locator("visible=true").first();
    await box.click();
    await box.pressSequentially("Halc", { delay: 30 });
    await p.keyboard.press("Enter");
    const was = await still(p);
    check(`Search: Enter shows the results, with nothing over them (${w})`, /Results for/.test(was.head) && !(await p.locator(".gs-open:visible").count()), was);
    if (w > 500) check(`Search: the line above says Search, not the last list opened (${w})`, !/Seats/.test(await p.locator("header.m-top").innerText()), await p.locator("header.m-top").innerText());
    await p.getByText("Halcyon Freight", { exact: true }).locator("visible=true").first().click();
    await still(p);
    await p.goBack();
    const now = await still(p);
    check(`Search: Back from a result is the results (${w})`, !same(was, now).length, [was, now]);
    if (w > 500) {
      await btn(p, "Clear search").click();
      check(`Search: the X goes to the page it was asked from (${w})`, (await still(p)).at === "warm", p.url());
    }
    await p.context().close();
  }

  /* ---------- pods ---------- */
  for (const tab of ["Companies", "Board", "Members"]) await place(`Pods: ${tab}`, "/?p=pods&pod=pod_four", { do: (p) => btn(p, new RegExp(`^${tab}`)).click(), y: 150 });
  await place("Pods: Companies to the map", "/?p=pods&pod=pod_four", { do: (p) => btn(p, /^Companies/).click(), own: true, leave: (p) => tap(p, btn(p, /network map|who opens what/i)) });
  await place("Pods: Board to a plan", "/?p=pods&pod=pod_four", { do: async (p) => { await btn(p, /^Board/).click(); await p.getByText("Halcyon Freight", { exact: true }).locator("visible=true").first().click(); }, own: true, leave: (p) => tap(p, btn(p, "Plan account")) });
  await place("Pods: Overview to the map", "/?p=pods&pod=pod_four", { own: true, leave: (p) => tap(p, btn(p, "See who opens what")) });
  await place("Pods: one pod, from all pods", "/?p=pods&pv=all", { own: false, leave: (p) => tap(p, btn(p, "Open the pod")) });

  /* ---------- the hiring list: Role, its company, and back (roles stay as asked for) ---------- */
  await place("Role posted to a company", "/?p=radar", { do: async (p) => { await p.getByRole("tab", { name: /^Role posted/ }).first().click(); await still(p); await btn(p, /^New this week/).click(); await still(p); await p.getByText("Head of Sales", { exact: true }).locator("visible=true").first().click(); }, own: true, leave: (p) => btn(p, /^Open (the )?company/).click() });

  /* ---------- what a restored place must never do ---------- */
  if (on("rules")) for (const w of SIZES) {
    const say = (x: string) => `${x} (${w})`;
    const start = async (p: P) => { await still(p); await btn(p, /^Hiring now/).click(); await still(p); await scroll(p, 300); return still(p); };
    {
      const p = await r.open(W.TOK.LONG, "/?p=table", { w });
      const was = await start(p);
      const home = await p.evaluate("history.state?.rnk");
      await nav(p, "today");
      await still(p);
      // Their own scroll while the page comes back: with the wheel, and by the scrollbar (which sends no wheel, tap or key).
      for (const how of ["wheel", "bar"]) {
        await p.goBack();
        await r.until(async () => Math.abs((await seen(p)).y - was.y) < 7, 6000);
        if (how === "wheel" && w > 500) await p.mouse.move(w / 2, 500), await p.mouse.wheel(0, 260);
        else await p.evaluate(`(${BOX} ?? window).scrollBy(0, 260)`);
        await nap(1200);
        const y = (await seen(p)).y;
        check(say(`rules: the member's own scroll wins while the page comes back (${how})`), Math.abs(y - was.y - 260) < 30, [was.y, y]);
        await scroll(p, was.y);
        await p.goForward();
        await still(p);
      }
      // A tap in the menu opens the page fresh; Back from it is where they were.
      await nav(p, "companies");
      const fresh = await still(p);
      check(say("rules: a tap in the menu opens the page fresh"), !fresh.on.includes("Hiring now") && fresh.y === 0, fresh);
      // Forty entries, back and forth, faster than any page draws.
      for (let i = 0; i < 20; i++) await nav(p, i % 2 ? "companies" : "radar");
      await p.evaluate("for (let i = 0; i < 20; i++) setTimeout(() => history.back(), i * 25)");
      await nap(900);
      await p.evaluate("for (let i = 0; i < 20; i++) setTimeout(() => history.forward(), i * 25)");
      await nap(900);
      // The browser drops steps asked for while another is under way: back one at a time to the first place.
      const key = "history.state?.rnk";
      for (let i = 0; i < 45 && (await p.evaluate(key)) !== home; i++) (await p.evaluate("history.back()")), (await nap(250));
      let now = await still(p);
      for (let i = 0; i < 4 && same(was, now).length; i++) (await nap(500)), (now = await still(p));
      check(say("rules: twenty entries back and forth at speed, and the first place is still itself"), !same(was, now).length, Object.fromEntries(same(was, now).map((k) => [k, [was[k], now[k]]])));
      // A second tab opened on the same address starts fresh. A duplicated one has the first one's places, and neither writes over the other.
      const url = p.url();
      const two = await p.context().newPage();
      await two.goto(url);
      check(say("rules: a second tab on the same address starts fresh"), !(await still(two)).on.includes("Hiring now"));
      await two.close();
      const [dup] = await Promise.all([p.waitForEvent("popup"), p.evaluate("void window.open(location.href)")]);
      await still(dup);
      await dup.evaluate("sessionStorage.length");
      await btn(dup, /^Ways in/).click();
      await still(dup);
      await p.reload();
      now = await still(p);
      check(say("rules: what is picked in a duplicated tab never moves the first one"), now.on.includes("Hiring now") && !now.on.includes("Ways in"), now.on);
      await p.context().close();
    }
    {
      // Another member signs in on the same tab, and "See what members see".
      const p = await r.open(W.TOK.LONG, w < 500 ? "/?p=table" : "/?t=people", { w });
      await still(p);
      // A phone's People has no search: a list picked there says the same.
      if (w < 500) await btn(p, /^Hiring now/).click();
      else await p.getByPlaceholder("Search a name, company or title").first().fill("made");
      await still(p);
      await p.context().addCookies([{ name: "rn_table", value: W.TOK.CAL, url: r.BASE }]);
      await p.reload();
      const now = await still(p);
      const kept = await p.evaluate("sessionStorage.getItem('tp_place') ?? ''");
      check(say("rules: someone else on the same tab finds none of it"), !now.typed.includes("made") && !now.on.includes("Hiring now") && !String(kept).includes("made"), [now.typed, now.on, kept]);
      await p.context().close();
    }
    {
      // Storage the browser refuses: the page still works, and Back still goes back.
      const p = await r.open(W.TOK.LONG, "/", { w });
      await p.context().addInitScript("Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('no', 'SecurityError'); } })");
      await p.goto(`${r.BASE}/?p=table`);
      const was = await start(p);
      await nav(p, "today");
      await still(p);
      await p.goBack();
      let now = await still(p);
      for (let i = 0; i < 4 && same(was, now).length; i++) now = await still(p);
      check(say("rules: with storage refused the page works, and Back is still exact"), !same(was, now).length, Object.fromEntries(same(was, now).map((k) => [k, [was[k], now[k]]])));
      await p.context().close();
    }
    {
      // Straight from an email: a record's own Back goes to a Merlin page, never out.
      const p = await r.open(W.TOK.LONG, "/?p=pods&pod=pod_four&pv=map", { w });
      await still(p);
      await ownBack(p);
      check(say("rules: opened from a link, Back stays in Merlin"), p.url().startsWith(r.BASE) && /p=pods/.test(p.url()), p.url());
      await p.context().close();
    }
  }

  /* ---------- Warm Paths that starts with who to go after now (RN_WARM2) ---------- */
  if (on("Warm") || on("map")) {
    const x = (warm = await rig("back-warm", PORT + 1, { env: { ...X.ENV, RN_WARM2: "1" }, world: (s, seed) => {
      for (const [to, from] of [[s, X.state], [seed, X.seed]] as any[]) { for (const k of Object.keys(to)) delete to[k]; Object.assign(to, JSON.parse(JSON.stringify(from))); }
    } }));
    const tok = X.TOK("jo");
    await x.call(tok, "POST", "/api/paths", { op: "import", csv: X.LINKEDIN });
    const w2 = (name: string, at: string, o: any) => place(name, at, { ...o, on: x, tok });
    await w2("Warm Paths: a list and back", "/?p=warm", { y: 500, own: true, leave: (p: P) => tap(p, p.locator("[data-w2-row=keep]")) });
    await w2("Warm Paths: a person and back", "/?p=warm", { y: 500, own: true, leave: (p: P) => tap(p, p.getByText("Marcus just joined Tidewell").locator("visible=true").first()) });
    await w2("Warm Paths: the map, and another page", "/?p=warm", { do: (p: P) => btn(p, "Map").click() });
    await w2("Warm Paths: the map, a company on it, and back", "/?p=warm", { do: (p: P) => btn(p, "Map").click(), own: true, leave: (p: P) => p.locator(".w2-node.co:visible").first().click() });
    await w2("Warm Paths: one kind on the map", "/?p=warm", { do: async (p: P) => { await btn(p, "Map").click(); await p.locator(".w2-map-k button:visible").first().click(); }, own: true, leave: (p: P) => p.locator(".w2-node.co:visible:not(.dim)").first().click() });
    if (on("Home to the map")) for (const w of SIZES) {
      const p = await x.open(tok, "/", { w });
      await still(p);
      await p.locator("[data-fold=map] [data-fold-more]").click();
      const b = p.locator("[data-see-map]:visible").first();
      if (await b.count()) {
        await b.click();
        await still(p);
        x.check(`Home: See your map opens the map (${w})`, (await p.locator(".w2-map:visible").count()) === 1, p.url());
        await p.goBack();
        await still(p);
        x.check(`Home: Back from the map is Home, with the row still open (${w})`, await b.isVisible(), p.url());
      } else x.check(`Home: See your map is on Home (${w})`, false);
      await p.context().close();
    }
  }
} finally {
  if (warm?.errors.length) warm.check("no page threw an error", false, warm.errors.slice(0, 5));
  const w2bad = warm ? await warm.end() : 0;
  if (r.errors.length) check("no page threw an error", false, r.errors.slice(0, 5));
  process.exitCode = (await r.end()) + w2bad ? 1 : 0;
}
