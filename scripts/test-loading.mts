/**
 * Checks of the owner audit's speed and loading findings (2026-12-10: PERF-1, PERF-2, REL-2, FUNC-9, UX-17, UX-5), in
 * Chromium against `next start` on a made-up seed in a temporary data dir (nothing real, nothing leaves the machine):
 *
 *   npx next build && npx tsx scripts/test-loading.mts        exits 1 on any failure
 *   LOADING_PORT=7461 npx tsx scripts/test-loading.mts         the server's port (default 7461)
 *
 *   - PERF-2: on a full load of Home, Crystal Ball, Companies, Warm Paths and People no /api address is
 *     asked for twice, and the member's whole table is asked for once. A reload brings the whole table back without its
 *     body (a 304: under 20 KB on the wire). Another member in the same browser gets their own table, and a signed-out
 *     browser gets nobody's.
 *   - PERF-1: Crystal Ball draws its list while the whole table is still on its way (from the first read).
 *   - REL-2: 20 times from a company page to Companies with a tab or tile tapped while it loads: the loader
 *     never stays over 5 s. With the tab reporting hidden and no tap behind the read (the case that waited for good),
 *     the loader ends by itself or offers Try again, and Try again loads the list.
 *   - FUNC-9: with the list's answer held back, a new tab on Companies never shows an empty state or the last
 *     list's count: it says it is loading until the answer is here.
 *   - Ways in worked out before the visit are drawn at once and replaced by this visit's on the same page: no reload, no
 *     empty list in between, and no more asking once they are here.
 *   - UX-17: with the answer held back, another range on Crystal Ball keeps the page (the range buttons stay, the one
 *     tapped is pressed), dims the list, and never swaps the page for the whole-page loader.
 *   - UX-5: a full load shows one loading look (the page in bones: app/post/states.tsx Loading), never gray rows or skeleton lines before it; the
 *     sidebar's badge is there on a reload before its own read lands; logo tiles carry their initials.
 *   - Letters typed while the other pages' stylesheets download in the background all stay in the box (390 and 1350 px).
 *   - One layout from the first draw (owner, 2026-12-11): with Your map's and Home's tile's reads held back, My Network
 *     draws once with the map above its four cards (never the cards first and the map pushing them away), and Home's
 *     tile holds its place in bones at the tile's height until it lands.
 *
 * Skipped with a note when Playwright isn't there.
 */
import { PAGES, findPlaywright, startMadeUp, summarize, watchApi, whenReady } from "./perf-pages.mts";

const PORT = Number(process.env.LOADING_PORT ?? 7461);
let pass = 0;
let fail = 0;
const ok = (name: string, cond: unknown, detail = "") => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !detail ? "" : `\n       ${detail}`}`);
};

const pw = findPlaywright();
if (!pw) {
  console.log("SKIP: Playwright isn't installed here, so the loading checks did not run.");
  process.exit(0);
}

const srv = await startMadeUp(PORT, 3000);
const browser = await pw.chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 } });
  await ctx.addCookies([{ name: "rn_table", value: srv.cookie, url: srv.base }]);
  // The tab as an occluded window reports it (hidden), and reads no tap is behind: switched on by the checks that need them.
  // (As text: tsx names the functions it compiles with a helper the page doesn't have.)
  await ctx.addInitScript(`
    Object.defineProperty(document, "visibilityState", { get: function () { return window.__hid ? "hidden" : "visible"; }, configurable: true });
    Object.defineProperty(navigator, "userActivation", { get: function () { return { isActive: !window.__noact, hasBeenActive: true }; }, configurable: true });
  `);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const api = await watchApi(page, cdp);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  const isView = (u: string) => u.startsWith("/api/table?compact=2");

  // ---- PERF-2: one read per address, the whole table once ----
  for (const p of PAGES) {
    api.reset();
    await page.goto(srv.base + p.url, { waitUntil: "commit" });
    await whenReady(page, p.ready, 60_000).catch(() => null);
    await api.settle(1500, 30_000);
    const by = summarize(api.done().filter((r) => r.status !== 0));
    const twice = Object.entries(by).filter(([, s]) => s.n > 1).map(([u, s]) => `${u} x${s.n}`);
    ok(`PERF-2 ${p.name}: no address asked for twice on a full load`, twice.length === 0, twice.join(", "));
    const views = api.done().filter((r) => isView(r.url));
    ok(`PERF-2 ${p.name}: the whole table asked for once`, views.length === 1, `asked ${views.length} times`);
  }

  // ---- PERF-2: a reload brings the whole table back without its body ----
  {
    api.reset();
    await page.reload({ waitUntil: "commit" });
    await whenReady(page, PAGES[PAGES.length - 1].ready, 60_000).catch(() => null);
    await api.settle(1500, 30_000);
    const views = api.done().filter((r) => isView(r.url));
    const wire = views.reduce((a, r) => a + r.wire, 0);
    const decoded = views.reduce((a, r) => a + r.decoded, 0);
    ok("PERF-2 reload: the whole table is asked for once", views.length === 1, `asked ${views.length} times`);
    ok("PERF-2 reload: an unchanged table comes back without its body (304)", views.length === 1 && wire < 20_000 && decoded > wire * 5, `wire ${wire} bytes, decoded ${decoded} bytes`);
    // The browser's kept copy is the member's own: another member, then nobody, in the same browser.
    // Asked from a plain page: the app's own page is one member's, and leaves when another signs in (app/ui/whoseTab.ts).
    const plain = await ctx.newPage();
    await plain.goto(`${srv.base}/robots.txt`);
    const who = () => plain.evaluate(() => fetch("/api/table?compact=1", { cache: "no-cache" }).then((r) => r.json()).then((j) => j?.me?.id ?? null));
    const mine = await who();
    // The app's page is put away first. Open, it may ask for something while another member is signed in, and goes to Home, as it
    // must: now and then that came after the next check had opened Crystal Ball, which then waited on Home for its list.
    await page.goto("about:blank");
    await ctx.clearCookies();
    await ctx.addCookies([{ name: "rn_table", value: srv.adminCookie, url: srv.base }]);
    const other = await who();
    await ctx.clearCookies();
    const nobody = await who();
    ok("PERF-2 the kept copy is never another member's", !!mine && !!other && mine !== other, `first ${mine}, then ${other}`);
    ok("PERF-2 a signed-out browser gets nobody's table", nobody === null, `got ${nobody}`);
    await plain.close();
    await ctx.addCookies([{ name: "rn_table", value: srv.cookie, url: srv.base }]);
  }

  /** Hold every answer whose address matches for `ms`. Returns the switch that stops holding. */
  const hold = async (re: RegExp, ms: number) => {
    const h = async (route: import("playwright").Route) => {
      await new Promise((r) => setTimeout(r, ms));
      await route.continue().catch(() => {});
    };
    await page.route(re, h);
    return () => page.unroute(re, h);
  };

  // ---- PERF-1 and UX-5: Crystal Ball's full load ----
  {
    api.reset();
    const free = await hold(/\/api\/table\?compact=2/, 4000);
    await page.goto(srv.base + "/?p=radar", { waitUntil: "commit" });
    const looks = new Set<string>();
    let drawnAt = -1;
    const t0 = Date.now();
    while (Date.now() - t0 < 3500) {
      const s = (await page
        .evaluate(`(function () {
          var vis = function (sel) { return Array.prototype.some.call(document.querySelectorAll(sel), function (e) { return e.offsetParent !== null; }); };
          return { rows: vis(".sk-main .sk-line"), lines: vis("main .td-skel, main .tp-pagewait-lines"), drawing: vis(".st-loading"), range: !!document.querySelector("main .cb-range") };
        })()`)
        .catch(() => null)) as { rows: boolean; lines: boolean; drawing: boolean; range: boolean } | null;
      if (s) {
        if (s.rows) looks.add("gray rows");
        if (s.lines) looks.add("skeleton lines");
        if (s.drawing) looks.add("the bones");
        if (s.range && drawnAt < 0) drawnAt = Date.now() - t0;
      }
      await page.waitForTimeout(40);
    }
    // Not drawn: what the page says and what each address answered, so a red on GitHub can be told apart (a refused read, or a page that hangs).
    const says = drawnAt >= 0 ? "" : JSON.stringify(((await page.locator("main").first().innerText({ timeout: 2000 }).catch(() => "no page")) || "nothing").slice(0, 300));
    const heard = drawnAt >= 0 ? "" : api.done().map((r) => `${r.status} ${r.url.slice(0, 60)}`).join(", ");
    ok("PERF-1 Crystal Ball draws before the whole table is here", drawnAt >= 0, `still waiting 3.5 s in, the whole table held for 4 s. The page says ${says}. Answered: ${heard}`);
    ok("UX-5 a full load has one loading look", looks.size === 1 && looks.has("the bones"), `saw: ${[...looks].join(", ") || "none"}`);
    await free();
    await whenReady(page, PAGES[1].ready, 60_000).catch(() => null);
    await api.settle(1000, 20_000);
  }

  // ---- Typing while the other pages' stylesheets download in the background (app/StyleLoad.tsx): no letter is taken back ----
  for (const w of [390, 1350]) {
    const own = await browser.newContext({ viewport: { width: w, height: 896 } });
    await own.addCookies([{ name: "rn_table", value: srv.cookie, url: srv.base }]);
    const p = await own.newPage();
    let drawn = false;
    let waiting = 0;
    await p.route(/\/_next\/static\/css\//, async (route) => {
      if (drawn) {
        waiting++;
        await new Promise((r) => setTimeout(r, 5000));
        waiting--;
      }
      await route.continue().catch(() => {});
    });
    // The whole table, and the pages' code fetched after it, wait until the box is open.
    let open = () => {};
    const opened = new Promise<void>((r) => (open = r));
    await p.route(/\/api\/table\?compact=2/, async (route) => (await opened, route.continue().catch(() => {})));
    await p.goto(srv.base + "/", { waitUntil: "commit" });
    const box = p.locator("input[role='combobox']:visible").first();
    await p.locator("input[role='combobox']:visible, button[aria-label='Search']:visible").first().waitFor({ timeout: 60_000 });
    if (!(await box.count())) await p.locator("button[aria-label='Search']:visible").first().click();
    await box.click();
    drawn = true;
    open();
    for (let i = 0; i < 300 && !waiting; i++) await p.waitForTimeout(100);
    const word = "Zzqx Partners and Company";
    const held = waiting;
    await p.keyboard.type(word, { delay: 60 });
    const got = await box.inputValue();
    ok(`typing while other pages' stylesheets download keeps every letter (${w})`, held > 0 && waiting > 0 && got === word, `box says "${got}", stylesheets on their way: ${held} before, ${waiting} after`);
    await own.close();
  }

  // ---- UX-17: another range keeps the page ----
  {
    const free = await hold(/\/api\/table\?radar=1/, 2500);
    const other = page.locator(".cb-range button[aria-pressed='false']").first();
    const label = (await other.textContent().catch(() => "")) ?? "";
    await other.click();
    await page.waitForTimeout(700);
    const mid = await page.evaluate(() => ({
      range: !!document.querySelector("main .cb-range"),
      pending: !!document.querySelector("main .cb-body[data-pending]"),
      pressed: document.querySelector("main .cb-range button[aria-pressed='true']")?.textContent ?? "",
      whole: !document.querySelector("main .cb-range") && !!document.querySelector("main .st-loading"),
    }));
    ok("UX-17 the page stays while another range loads", mid.range && !mid.whole, JSON.stringify(mid));
    ok("UX-17 the list is marked pending and the range tapped is pressed", mid.pending && mid.pressed === label, JSON.stringify(mid));
    await page.waitForFunction(() => !document.querySelector("main .cb-body[data-pending]") && !!document.querySelector("main .cb-range"), null, { timeout: 15_000 }).then(
      () => ok("UX-17 the pending state ends with the answer", true),
      () => ok("UX-17 the pending state ends with the answer", false, "still pending after 15 s"),
    );
    await free();
  }

  // ---- UX-5: the sidebar's badge on a reload, and logo tiles ----
  {
    await page.goto(srv.base + "/?v=all&t=companies", { waitUntil: "commit" });
    await whenReady(page, PAGES[2].ready, 60_000).catch(() => null);
    await api.settle(1500, 20_000);
    const badge = () => page.evaluate(() => document.querySelector('[data-nav="radar"] .m-badge')?.textContent ?? null);
    const settled = await badge();
    // The admin is sent every name: a screen of named companies whatever the made-up seed holds. On a Free member's page each may rightly be locked.
    const seen = await browser.newContext({ viewport: { width: 1350, height: 896 } });
    await seen.addCookies([{ name: "rn_table", value: srv.adminCookie, url: srv.base }]);
    const named = await seen.newPage();
    await named.goto(srv.base + "/?v=all&t=all", { waitUntil: "commit" });
    await named.waitForFunction(() => document.querySelectorAll("main .m-logo:not(.locked)").length >= 5, null, { timeout: 60_000 }).catch(() => null);
    const tilesOn = (p: import("playwright").Page) => p.evaluate(() => ({ all: document.querySelectorAll("main .m-logo:not(.locked)").length, named: document.querySelectorAll("main .m-logo[data-initials]").length }));
    const [tiles, mine] = [await tilesOn(named), await tilesOn(page)];
    ok("UX-5 logo tiles of named companies carry their initials, so the tile is never blank", tiles.all >= 5 && tiles.named === tiles.all && mine.named === mine.all, JSON.stringify({ tiles, mine }));
    await seen.close();
    if (settled) {
      const free = await hold(/\/api\/table\?(radar=1|compact=2)/, 3000);
      await page.reload({ waitUntil: "commit" });
      await page.waitForSelector('[data-nav="radar"]', { timeout: 20_000 });
      await page.waitForTimeout(600);
      const early = await badge();
      ok("UX-5 the sidebar's badge keeps its last number while it refreshes", early === settled, `settled ${settled}, on reload ${early}`);
      await free();
      await whenReady(page, PAGES[2].ready, 60_000).catch(() => null);
    } else console.log("note: the made-up member has no Crystal Ball badge, so the badge check did not run.");
  }

  // ---- FUNC-9: no empty state or old count before the answer ----
  {
    await api.settle(1000, 20_000);
    const free = await hold(/\/api\/table\?targets=1/, 2500);
    const before = (await page.locator(".tg-h").textContent()) ?? "";
    await page.locator(".m-tabs .m-tab[aria-selected='false']").last().click();
    await page.waitForTimeout(600);
    const mid = await page.evaluate(() => ({ head: document.querySelector(".tg-h")?.textContent ?? "", text: (document.querySelector("main") as HTMLElement).innerText }));
    ok("FUNC-9 a new list says it is loading until its answer is here", /Loading/.test(mid.head), `heading: ${mid.head.slice(0, 80)} (was: ${before.slice(0, 60)})`);
    ok("FUNC-9 no empty state before the answer", !/No companies match|No opportunities yet|Nothing here yet/.test(mid.text), mid.head.slice(0, 80));
    await free();
    await page.waitForFunction(() => !/Loading/.test(document.querySelector(".tg-h")?.textContent ?? "Loading"), null, { timeout: 15_000 }).catch(() => null);
  }

  // ---- ways in from before the visit are replaced on it (lib/targetsPage.ts waysAge) ----
  {
    const p2 = await ctx.newPage();
    let asked = 0;
    await p2.route(/\/api\/table\?targets=1/, async (route) => {
      const r = await route.fetch();
      const j = (await r.json()) as { targets: { rows: { ways: unknown; warm: unknown; lockedWay: boolean }[]; waysAge?: number } };
      asked++;
      Object.assign(j.targets.rows[0], { ways: { n: asked === 1 ? 41 : 57, first: 1 }, warm: null, lockedWay: false });
      if (asked === 1) j.targets.waysAge = 300_000;
      else delete j.targets.waysAge;
      await route.fulfill({ response: r, json: j });
    });
    await p2.goto(`${srv.base}/?v=all&t=companies`);
    const before = await p2.getByText("41 ways in").first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    await p2.evaluate(`window.__same = 1; window.__least = 1e9; window.__t = setInterval(function () { window.__least = Math.min(window.__least, document.querySelector("main").innerText.length); }, 50); window.__len = document.querySelector("main").innerText.length;`);
    const after = await p2.getByText("57 ways in").first().waitFor({ timeout: 15_000 }).then(() => true, () => false);
    const st = (await p2.evaluate("({ same: window.__same, least: window.__least, len: window.__len })")) as { same?: number; least: number; len: number };
    ok("ways in from before the visit are drawn at once, then this visit's take their place", before && after && !(await p2.getByText("41 ways in").count()), JSON.stringify({ before, after, asked }));
    ok("on the same page: no reload, and the list never emptied", st.same === 1 && st.least > st.len * 0.7, JSON.stringify(st));
    const n = asked;
    await p2.waitForTimeout(9_000);
    ok("and once they are here the page stops asking", asked === n, `${n} then ${asked}`);
    await p2.close();
  }

  // ---- REL-2: 20 times from a company page to Companies, a tap while it loads ----
  {
    const loading = () => page.evaluate(() => /Loading/.test(document.querySelector(".tg-h")?.textContent ?? "") || !!document.querySelector(".u3-tg .st-loading"));
    let worst = 0;
    let went = 0;
    for (let i = 0; i < 20; i++) {
      await page.locator('[data-nav="warm"]').first().click();
      // The people list starts folded under People you know (N) (owner, 2026-12-11): open it, then a company in it.
      const fold = page.locator('[data-nw-fold="closed"] [data-nw-fold-toggle]').first();
      if (await fold.waitFor({ timeout: 15_000 }).then(() => true, () => false)) await fold.click().catch(() => {});
      const co = page.locator("main a[href*='c='], main button[data-co], main .m-co, main [data-open-co]").first();
      if (await co.waitFor({ timeout: 15_000 }).then(() => true, () => false)) {
        await co.click().catch(() => {});
        await page.waitForFunction(() => new URLSearchParams(location.search).has("c"), null, { timeout: 10_000 }).then(() => went++, () => null);
      }
      await page.waitForTimeout(150 + (i % 4) * 120);
      await page.locator('[data-nav="companies"]').first().click();
      await page.waitForSelector(".u3-tg", { timeout: 20_000 });
      await page.waitForTimeout((i % 5) * 30);
      const sel = [".m-tabs .m-tab:nth-child(2)", ".m-qcards .m-qcard:nth-child(1)", ".m-tabs .m-tab:nth-child(3)", ".m-fchips .m-fchip:not([disabled])"][i % 4];
      await page.locator(sel).first().click({ timeout: 1000 }).catch(() => {});
      const t0 = Date.now();
      while ((await loading()) && Date.now() - t0 < 8000) await page.waitForTimeout(50);
      worst = Math.max(worst, Date.now() - t0);
    }
    ok("REL-2 20 times to Companies with a tap while it loads: the loader never stays over 5 s", worst <= 5000, `the longest stayed ${worst} ms`);
    ok("REL-2 the walk opened a company page each time", went >= 18, `${went} of 20`);

    // The case that waited for good: the tab reports hidden and no tap is behind the read.
    await page.locator('[data-nav="companies"]').first().click();
    await page.waitForFunction(() => !/Loading/.test(document.querySelector(".tg-h")?.textContent ?? "Loading"), null, { timeout: 15_000 }).catch(() => null);
    const js = (s: string) => page.evaluate((q) => (document.querySelector(q) as HTMLElement | null)?.click(), s);
    await page.evaluate(() => Object.assign(window, { __hid: true, __noact: true }));
    await js('[data-nav="warm"]');
    await page.waitForTimeout(800);
    await js('[data-nav="companies"]');
    const t0 = Date.now();
    let state = "loading";
    while (Date.now() - t0 < 16_000) {
      const s = await page.evaluate(() => ({ loading: !!document.querySelector(".u3-tg .st-loading") || /Loading/.test(document.querySelector(".tg-h")?.textContent ?? ""), retry: !!document.querySelector(".u3-tg [data-retry]") }));
      if (!s.loading) { state = "loaded"; break; }
      if (s.retry) { state = "retry"; break; }
      await page.waitForTimeout(200);
    }
    ok("REL-2 a hidden tab's loader ends or offers Try again", state !== "loading", `still only loading after ${Date.now() - t0} ms`);
    if (state === "retry") {
      await page.evaluate(() => Object.assign(window, { __noact: false }));
      await page.locator(".u3-tg [data-retry]").first().click();
      const done = await page.waitForFunction(() => !document.querySelector(".u3-tg .st-loading") && !/Loading/.test(document.querySelector(".tg-h")?.textContent ?? "Loading"), null, { timeout: 8000 }).then(() => true, () => false);
      ok("REL-2 Try again loads the list", done);
    }
    await page.evaluate(() => Object.assign(window, { __hid: false, __noact: false }));
  }

  // ---- One layout from the first draw (owner, 2026-12-11) ----
  // "The page loads, there's like 4 tiles with numbers and a bunch of text, and then it disappears and turns into a
  // relationship map." My Network drew its four cards and lists, then Your map (loaded after the page, on a read of its
  // own) landed above them and pushed them off the screen; Home drew without its map tile and then pushed down for it.
  // With the map's and the tile's reads held back, sampled every 100 ms: once the page's own content is drawn its
  // layout never changes kind. My Network: the map is there, above the folded people section (it took the four cards'
  // place, owner 2026-12-11), from the first draw, and that section never moves. Home: the tile's place (in bones, then the tile) is there from the first draw, at one height.
  {
    type Frame = { t: number; drawn: boolean; early: boolean; kids: string; map: string | null; kpisTop: number | null; tile: string | null; tileH: number | null };
    const PROBE = `(function () {
      var main = document.querySelector("main");
      if (!main) return null;
      var vis = function (e) { return !!e && e.offsetParent !== null; };
      var wait = Array.prototype.some.call(main.querySelectorAll(".st-loading.big"), vis);
      var wrap = main.querySelector(".u3-wrap");
      var kids = wrap ? Array.prototype.map.call(wrap.children, function (e) { return e.matches("[data-grow-map]") ? "map" : e.matches("[data-nw-fold]") ? "fold" : e.matches("[data-grow-tile]") ? "tile" : ""; }).filter(Boolean).join(",") : "";
      var gm = main.querySelector("[data-grow-map]"), kp = main.querySelector("[data-nw-fold]"), gt = main.querySelector("[data-grow-tile]");
      return {
        drawn: !!wrap && !wait,
        early: !!main.querySelector("[data-home-loop]") && (!gt || !vis(gt)),
        kids: kids,
        map: gm ? (gm.querySelector("svg.gm-svg") ? "drawn" : gm.getAttribute("data-grow-map") || "?") : null,
        kpisTop: kp ? Math.round(kp.getBoundingClientRect().top + window.scrollY) : null,
        tile: gt ? (/^(loading|failed)$/.test(gt.getAttribute("data-grow-tile") || "") ? gt.getAttribute("data-grow-tile") : "ready") : null,
        tileH: gt ? Math.round(gt.getBoundingClientRect().height) : null
      };
    })()`;
    const watch = async (url: string, held: RegExp, done: (f: Frame) => boolean) => {
      const free = await hold(held, 2500);
      await page.goto(srv.base + url, { waitUntil: "commit" });
      const out: Frame[] = [];
      const t0 = Date.now();
      let doneAt = 0;
      while (Date.now() - t0 < 20_000) {
        const f = (await page.evaluate(PROBE).catch(() => null)) as Omit<Frame, "t"> | null;
        if (f) out.push({ t: Date.now() - t0, ...f });
        if (f && !doneAt && done({ t: 0, ...f })) doneAt = Date.now();
        if (doneAt && Date.now() - doneAt > 1200) break;
        await page.waitForTimeout(100);
      }
      await free();
      return out.filter((f) => f.drawn);
    };
    const show = (fs: Frame[]) => fs.map((f) => `${f.t}ms ${f.kids || "-"} map:${f.map} fold@${f.kpisTop} tile:${f.tile}/${f.tileH}`).slice(0, 8).join(" ; ");

    const nw = await watch("/?p=network", /\/api\/table\?grow=map/, (f) => f.map === "drawn" && f.kpisTop !== null);
    ok("one layout: Warm Paths (at ?p=network) draws its content", nw.length > 0 && nw.some((f) => f.map === "drawn"), show(nw));
    ok("one layout: Warm Paths (at ?p=network)'s first draw already has Your map, above the people section", nw.length > 0 && nw[0].map !== null && /^map(,|$)/.test(nw[0].kids), show(nw));
    ok("one layout: Warm Paths (at ?p=network) never shows the people section without the map", nw.every((f) => f.kpisTop === null || f.map !== null), show(nw));
    const tops = nw.map((f) => f.kpisTop).filter((x): x is number => x !== null);
    ok("one layout: Warm Paths (at ?p=network)'s people section never moves once drawn", tops.length > 0 && Math.max(...tops) - Math.min(...tops) <= 8, show(nw));
    ok("one layout: Your map, once drawn, stays drawn", nw.findIndex((f) => f.map === "drawn") >= 0 && nw.slice(nw.findIndex((f) => f.map === "drawn")).every((f) => f.map === "drawn"), show(nw));

    const hm = await watch("/", /\/api\/table\?grow=tile/, (f) => f.tile === "ready" || f.early);
    // Home from the end of set-up is the daily loop (owner, Dec 22, 2026): the map waits in one closed row under it and is
    // drawn only when the member opens that row. Then the check is that it never pops in.
    if (hm.length && hm.every((f) => f.early)) {
      ok("one layout: Home's first screen never draws the map tile (it waits in its closed row)", hm.every((f) => f.early), show(hm));
    } else {
    ok("one layout: Home draws its map tile", hm.some((f) => f.tile === "ready"), show(hm));
    ok("one layout: Home's tile has its place from the first draw (in bones, then the tile)", hm.length > 0 && hm.every((f) => f.tile !== null), show(hm));
    const hs = hm.map((f) => f.tileH).filter((x): x is number => x !== null);
    ok("one layout: Home's tile keeps its height from bones to the tile", hs.length > 0 && Math.max(...hs) - Math.min(...hs) <= 8, show(hm));
    }
  }

  ok("no script error on any page", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await browser.close();
  await srv.stop();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
