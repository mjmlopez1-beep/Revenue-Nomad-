// After npm run build, run node --import tsx scripts/test-role-browser.mts.
// Uses only a fresh perf-world fixture and a loopback server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { makeWorld } from "./perf-world.mts";
import { findPlaywright } from "./perf-pages.mts";

const paged = process.env.RN_HIRING_PAGED === "1";
const gates: string[] = [];
function gate(width: number, ms: number, kind: string) {
  if (process.env.PERF_GATE === "1" && ms >= (width === 390 ? 800 : 500)) gates.push(kind + " " + width + "px " + ms + "ms");
}
const pw = findPlaywright();
assert(pw, "Install Playwright to run the role browser test");
const port = Number(process.env.ROLE_TEST_PORT ?? 6187);
const url = "http://127.0.0.1:" + port;
const w = makeWorld({ companies: 7400 });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  env: { ...process.env, ...w.env(url), RN_ROLE_WINDOWS: process.env.RN_ROLE_WINDOWS === "off" ? "off" : "on", RN_HIRING_LANE: process.env.RN_HIRING_LANE === "off" ? "off" : "on" },
  stdio: "ignore",
});
try {
  for (let i = 0; i < 60; i++) {
    assert.equal(server.exitCode, null);
    if (
      await fetch(url + "/api/health").then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await sleep(400);
  }
  const br = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    assert.equal((await fetch(url + "/api/table?rolePage=1")).status, 401);
    for (const width of [390, 1440]) {
      const ctx = await br.newContext({ viewport: { width, height: 900 }, isMobile: width === 390, hasTouch: width === 390 });
      await ctx.addCookies([{ name: "rn_table", value: width === 390 ? w.ME.token : w.ACTIVE[2].token, url }]);
      const p = await ctx.newPage();
      p.setDefaultTimeout(18000);
      let release!: () => void;
      const hold = new Promise<void>((r) => (release = r));
      let fail = false,
        lag = false;
      const errors: string[] = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log("pageerror", e.message.slice(0, 150));
      });
      p.on("response", (r) => {
        if (r.url().includes("rolePage=")) console.log("api", r.status());
      });
      let full = 0, snapshots = 0;
      const roleScope = (u: URL) => u.pathname === "/api/table" && u.searchParams.get("roleSnapshot") === "1";
      p.on("request", r => {
        if (r.url().includes("/api/table?compact=1")) full++;
        if (roleScope(new URL(r.url()))) snapshots++;
      });
      await p.route(roleScope, async r => {
        await hold;
        await r.continue().catch(() => {});
      });
      await p.route("**/api/table?compact=1", async (r) => {
        await hold;
        await r.continue().catch(() => {});
      });
      await p.route("**/api/table?rolePage=*", async (r) => {
        if (fail) {
          fail = false;
          return r.fulfill({ status: 503 });
        }
        if (lag) {
          lag = false;
          await new Promise((a) => setTimeout(a, 1300));
        }
        await r.continue().catch(() => {});
      });
      await p.addInitScript(`{
        performance.setResourceTimingBufferSize(1500);
        const tasks = [];
        new PerformanceObserver(list => {
          for (const e of list.getEntries()) tasks.push(Math.round(e.duration));
        }).observe({ type: "longtask", buffered: true });
        Object.assign(window, { startupTasks: tasks });
        const check = () => {
          if (document.querySelectorAll(".hn-host [data-row]").length >= 50) performance.mark("roles-ready");
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }`);
      const firstRequests: URL[] = [];
      p.on("request", r => {
        const u = new URL(r.url());
        if (u.pathname === "/api/table" && u.searchParams.has("first")) firstRequests.push(u);
      });
      const start = Date.now();
      await p.goto(url + "/?v=hiring&t=seats&f=-&af=1", { waitUntil: "domcontentloaded" });
      const rows = p.locator(".hn-host [data-row]"),
        keys = () => rows.evaluateAll((els) => els.map((e) => e.dataset.row));
      const ready = () => p.locator(".hn-results[aria-busy=false]").waitFor();
      await rows.nth(49).waitFor({ timeout: 35000 });
      gate(width, Date.now() - start, "initial");
      console.log("first", width, Date.now() - start, await rows.count());
      await p.waitForFunction(() => performance.getEntriesByName("roles-ready").length);
      console.log("startup", width, await p.evaluate(() => {
        const ready = performance.getEntriesByName("roles-ready")[0].startTime;
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        const resources = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(e => e.responseEnd <= ready);
        const js = resources.filter(r => r.initiatorType === "script");
        const first = resources.filter(r => r.name.includes("/api/table?first="));
        const tasks = (window as unknown as { startupTasks: number[] }).startupTasks;
        return JSON.stringify({
          html: Math.round(nav.responseStart), dom: Math.round(nav.domContentLoadedEventEnd), ready: Math.round(ready),
          js: js.length, jsKB: Math.round(js.reduce((n,r) => n+r.decodedBodySize,0)/1024),
          jsEnd: Math.round(Math.max(0,...js.map(r => r.responseEnd))), taskMs: tasks.reduce((a,b)=>a+b,0), longest: Math.max(0,...tasks),
          first: first.map(r => ({start: Math.round(r.startTime), end: Math.round(r.responseEnd), bytes: r.decodedBodySize,
            stages: Object.fromEntries(r.serverTiming.map(t => [t.name,t.duration]))})),
          marks: performance.getEntriesByType("mark").filter(e => e.name.startsWith("merlin:")).map(e => [e.name,Math.round(e.startTime)]),
        });
      }));
      assert.equal(firstRequests.length, 1);
      assert.equal(await p.evaluate(() => performance.getEntriesByName("merlin:early").length), process.env.RN_HIRING_START === "off" ? 0 : 1);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const first = await keys();
      assert.equal(first.length, 50);
      fail = true;
      await p.getByRole("button", { name: "Show more roles" }).click();
      await p.locator(".hn-results [role=alert]").waitFor();
      assert.deepEqual(await keys(), first);
      const response = p.waitForResponse(r => r.url().includes("rolePage=") && r.ok());
      const retryStart = Date.now();
      await p.locator(".hn-results").getByRole("button", { name: "Try again" }).click();
      await rows.nth(99).waitFor();
      assert.equal(new Set(await keys()).size, 100);
      console.log("retry and 100 passed", width, Date.now() - retryStart, "ms", (await response).headers()["server-timing"]);
      const sort = p.locator(".hn-controls select");
      lag = true;
      await sort.selectOption("employees");
      await p.waitForTimeout(120);
      await sort.selectOption("fn");
      await ready();
      const ordered = await keys();
      await p.waitForTimeout(1500);
      assert.deepEqual(await keys(), ordered);
      assert.notDeepEqual(ordered, first);
      const chip = p.locator(".hn-controls button").filter({ hasText: "Rate posted" });
      await chip.click();
      await ready();
      assert.equal(await chip.getAttribute("aria-pressed"), "true");
      await chip.click();
      await ready();
      assert.deepEqual(await keys(), ordered);
      await p.locator(".hn-results .wb-more").click();
      await rows.nth(99).waitFor();
      const before = await keys();
      assert.equal(full, 0, "paging, sorting and filtering must not fetch the entire workspace");
      assert.equal(snapshots, paged ? 0 : 1);
      if (width === 390) {
        await rows.nth(60).locator(".tp-scard-role").click();
        await p.waitForURL(/(\?|&)c=/);
        console.log("record", p.url().includes("c="), (await p.locator("main").first().innerText()).slice(0, 110));
        assert(p.url().includes("c="));
        for (let k = 0; k < 30 && !full; k++) await sleep(100);
        assert.equal(full, 1, "company detail requests the full workspace once");
        await p.goBack();
        await ready();
        await rows.first().waitFor();
        await rows.nth(99).waitFor();
        await p.waitForTimeout(350);
        console.log("back", await rows.count(), await sort.inputValue());
        assert.deepEqual(await keys(), before);
        const box = await rows.nth(60).boundingBox();
        console.log("role 61", box);
        assert(box && box.y < 900 && box.y + box.height > 0);
        release();
      } else {
        const loaded = p.waitForResponse(r => roleScope(new URL(r.url())));
        release();
        if (paged) await p.getByRole("button", {name:"Full table & alerts"}).click();
        const scope = await loaded;
        assert.equal(scope.status(), 200);
        const snapshot = await scope.json();
        assert.equal(scope.headers()["x-hiring-complete"], "1");
        await p.locator(".hn-paged").waitFor({ state: "detached", timeout: 30000 });
        await rows.nth(99).waitFor();
        const after = await keys();
        console.log("handoff", before.length, after.length, JSON.stringify(before) === JSON.stringify(after.slice(0, 100)));
        assert.deepEqual(after.slice(0, 100), before);
        assert.equal(full, 0);
        const reference = await ctx.request.get(url + "/api/table?compact=1");
        const workspace = await reference.json();
        const ids = new Set(snapshot.companies.map((c: { id: string }) => c.id));
        const outside = workspace.companies.find((c: { id: string; name: string }) => !ids.has(c.id) && /^Perfco /.test(c.name));
        assert(outside);
        console.log("companies", ids.size, workspace.companies.length, "uncompressed bytes", (await scope.body()).length, (await reference.body()).length);
        const input = p.locator('.gs input[type="search"]:visible').first();
        await input.fill(outside.name);
        await p.locator(".gs-opt").filter({ hasText: outside.name }).first().waitFor();
        assert.equal(full, 1);
        console.log("global search found a company outside Hiring Now");
        // A failed or unsupported scoped read falls back to the old workspace
        // without leaving the first page stuck in its temporary card layout.
        await p.unroute(roleScope);
        await p.route(roleScope, r => r.fulfill({ status: 503 }));
        await p.evaluate(() => localStorage.setItem("tp_preset_off_test", "notMine"));
        const fallback = p.waitForResponse(r => r.url().includes("/api/table?compact=1"));
        await p.goto(url + "/?v=hiring&t=seats&f=-&af=1", { waitUntil: "domcontentloaded" });
        if (paged) await p.getByRole("button", {name:"Full table & alerts"}).click();
        assert((await fallback).ok());
        await p.locator(".hn-paged").waitFor({ state: "detached" });
        await rows.nth(49).waitFor();
        assert.equal(full, 2);
        assert.equal(firstRequests.length, 2);
        assert(firstRequests[1].searchParams.get("off")?.includes("notMine"));
        console.log("503 on role snapshot restored full workspace");
        // Exercise deferred chunks after measuring the first role screen.
        for (const [query, selector] of [
          ["p=pipeline", ".pl-page, .pl-head, .pl-metrics"],
          ["p=messages", ".ms2-list, .ms-page"],
          ["p=network", ".nw-page, [data-warm], .wp-bar, main :is(h1,h2):has-text('Warm Paths')"],
          ["q=" + encodeURIComponent(outside.name), ".sr-row"],
        ]) {
          await p.goto(url + "/?" + query, { waitUntil: "domcontentloaded" });
          await p.locator(selector).first().waitFor();
          console.log("loaded", selector);
        }
        await p.locator(".sr-row").filter({ hasText: outside.name }).first().click();
        await p.waitForURL(u => u.searchParams.get("c") === outside.id);
        await p.locator(".cv-name h1, .co-name-h, .tp-drawer").filter({ hasText: outside.name }).first().waitFor();
        console.log("opened a company from search");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
    // Real reloads carry an updated last-visit timestamp. Verify that the
    // second response uses the index and still hands off a complete snapshot.
    if (process.env.RN_HIRING_PREPARED !== "off" && process.env.RN_HIRING_START !== "off" && process.env.RN_HIRING_LANE !== "off") {
      for (const width of [390, 1440]) {
        const ctx = await br.newContext({ viewport: { width, height: 900 }, isMobile: width === 390, hasTouch: width === 390 });
        const m = w.ACTIVE[width === 390 ? 4 : 5];
        await ctx.addCookies([{ name: "rn_table", value: m.token, url }]);
        const p = await ctx.newPage();
        const rows = p.locator(".hn-host [data-row]");
        const keys = () => rows.evaluateAll(els => els.map(e => e.getAttribute("data-row")));
        const snapshot = () => p.waitForResponse(r => r.url().includes("roleSnapshot=1"));
        let downloads = 0;
        p.on("request",r => { if (/roleSnapshot=1|compact=1/.test(r.url())) downloads++; });
        const initial = paged ? null : snapshot();
        await p.goto(url + "/?v=hiring&t=seats&f=-&af=1", { waitUntil: "domcontentloaded" });
        await rows.nth(49).waitFor();
        const before = await keys();
        const n = initial ? (await (await initial).json()).companies.length : 0;
        if (paged) assert.equal(downloads, 0);
        else assert(n > 50);
        const reply = p.waitForResponse(r => r.url().includes("/api/table?first="));
        const next = snapshot();
        const start = Date.now();
        await p.reload({ waitUntil: "commit" });
        await rows.nth(49).waitFor();
        const response = await reply;
        gate(width, Date.now() - start, "reload");
        console.log("reload", width, Date.now() - start, response.headers()["server-timing"]);
        assert.match(response.headers()["server-timing"], /prepared/);
        if (process.env.RN_HIRING_DB === "1") assert.match(response.headers()["server-timing"], /indexed/);
        assert.deepEqual(await keys(), before);
        if (paged) {
          await sleep(3200);
          assert.equal(downloads, 0);
          await p.getByRole("button",{name:"Full table & alerts"}).click();
        }
        const body = await (await next).json();
        assert.equal(body.me.id, m.id);
        if (paged) {
          assert(body.companies.length > 50);
          assert.equal(downloads, 1);
        } else assert.equal(body.companies.length, n);
        await ctx.close();
      }
    }
    // Hold the actual workspace bundle. Links must function on the small
    // first response with no dependency on TradingPost or its background read.
    if (process.env.RN_HIRING_LANE !== "off" && process.env.RN_HIRING_START !== "off") {
      const ctx = await br.newContext({ viewport: { width: 390, height: 850 }, isMobile: true, hasTouch: true });
      await ctx.addCookies([{ name: "rn_table", value: w.ME.token, url }]);
      const p = await ctx.newPage();
      const bundle = Promise.withResolvers<void>();
      let held = false;
      let reads = 0;
      p.on("request", r => { if (r.url().includes("/api/table?first=")) reads++; });
      await p.route("**/_next/static/chunks/**/*.js", async r => {
        const response = await r.fetch();
        if ((await response.text()).includes("tp-psort-o")) {
          held = true;
          await bundle.promise;
        }
        await r.fulfill({ response }).catch(() => {});
      });
      try {
        const reply = p.waitForResponse(r => r.url().includes("/api/table?first="));
        await p.goto(url + "/?v=hiring&t=seats&f=-&af=1", { waitUntil: "commit" });
        const result = await reply;
        assert.equal(result.headers()["x-hiring-lane"], "1");
        const json = await result.json();
        const links = p.locator(".role-start a");
        await links.nth(49).waitFor({ timeout: 15000 });
        assert(held);
        assert.equal(reads, 1);
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const ids = new Map<string, string>();
        for (const c of json.view.companies) for (const e of c.engagements) ids.set(e.id, c.id);
        assert.deepEqual(await links.evaluateAll(as => as.map(a => a.getAttribute("href"))),
          json.first.rolePage.keys.map((k: string) => "?c=" + encodeURIComponent(ids.get(k)!)));
        const target = ids.get(json.first.rolePage.keys[0]);
        const clicked = links.first().click({ noWaitAfter: true });
        await p.waitForURL(u => u.searchParams.get("c") === target, { waitUntil: "commit" });
        bundle.resolve();
        await clicked;
        await p.locator(".cv-name h1, .co-name-h, .tp-drawer, .tp-rsheet").first().waitFor();
        console.log("PASS 50 company links and real mobile navigation with the workspace bundle held");
      } finally {
        bundle.resolve();
        // Navigation can abandon an intercepted bundle fetch. Close the context
        // without waiting for cancelled requests after the assertions finish.
        await p.unrouteAll({ behavior: "ignoreErrors" });
        await ctx.close();
      }
    }
    for (const [path, member] of [["?v=hiring", false], ["?v=hiring&k=example", true], ["?v=hiring&c=example", true], ["?p=table", true]] as const) {
      const doc = await fetch(url + "/" + path, { headers: member ? { cookie: "rn_table=" + w.ME.token } : {} });
      assert.equal(doc.status, 200);
      assert(!(await doc.text()).includes("merlin:early"), "unexpected prefetch " + path);
    }
    console.log("No early request on signed-out, sign-in, detail or non-hiring routes");
  } finally {
    await br.close();
  }
} finally {
  if (server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill();
    await exited;
  }
  rmSync(w.dir, { recursive: true, force: true });
}

assert.deepEqual(gates, [], "Hiring Now release timings exceeded");
