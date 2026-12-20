// After npm run build, run node --import tsx scripts/test-role-browser.mts.
// Uses only a fresh perf-world fixture and a loopback server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { makeWorld } from "./perf-world.mts";
import { findPlaywright } from "./perf-pages.mts";

const pw = findPlaywright();
assert(pw, "Install Playwright to run the role browser test");
const port = Number(process.env.ROLE_TEST_PORT ?? 6187);
const url = "http://127.0.0.1:" + port;
const w = makeWorld({ companies: 7400 });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  env: { ...process.env, ...w.env(url) },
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
      const start = Date.now();
      await p.goto(url + "/?v=hiring&t=seats&f=-&af=1", { waitUntil: "domcontentloaded" });
      const rows = p.locator(".hn-host [data-row]"),
        keys = () => rows.evaluateAll((els) => els.map((e) => e.dataset.row));
      const ready = () => p.locator(".hn-results[aria-busy=false]").waitFor();
      await rows.nth(49).waitFor({ timeout: 35000 });
      console.log("first", width, Date.now() - start, await rows.count());
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const first = await keys();
      assert.equal(first.length, 50);
      fail = true;
      await p.getByRole("button", { name: "Show more roles" }).click();
      await p.locator(".hn-results [role=alert]").waitFor();
      assert.deepEqual(await keys(), first);
      await p.locator(".hn-results").getByRole("button", { name: "Try again" }).click();
      await rows.nth(99).waitFor();
      assert.equal(new Set(await keys()).size, 100);
      console.log("retry and 100 passed");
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
      assert.equal(snapshots, 1);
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
        const fallback = p.waitForResponse(r => r.url().includes("/api/table?compact=1"));
        await p.goto(url + "/?v=hiring&t=seats&f=-&af=1", { waitUntil: "domcontentloaded" });
        assert((await fallback).ok());
        await p.locator(".hn-paged").waitFor({ state: "detached" });
        await rows.nth(49).waitFor();
        assert.equal(full, 2);
        console.log("503 on role snapshot restored full workspace");
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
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
