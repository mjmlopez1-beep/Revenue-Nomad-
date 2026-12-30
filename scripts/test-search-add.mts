/**
 * The top bar's search never offers to add a company Merlin already has (app/ui/find.ts useAddHold, GlobalSearch, SearchResults;
 * owner's coordinator, 2026-12-22). In Chromium at 1440 and 390, on the journey's made-up seed and state:
 *   1. A slow look-up: "Looking for a company named" until it answers, never Add, then the company. In the list and on the results page.
 *   2. A look-up that fails: Add is there, with Try again.
 *   3. A look-up with no answer: Add is there after 5 seconds. Nobody is refused.
 *   4. A name nobody has: Add, once the look-up has answered.
 *
 *   BASE=http://localhost:PORT FRESH_TRIAL=tok-ci-qa63-cxre0000 npx tsx scripts/test-search-add.mts
 */
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const BASE = (process.env.BASE || "").replace(/\/$/, "");
const TOKEN = process.env.FRESH_TRIAL || "";
const COMPANY = "Larkspur Freight Qaco18";
if (!BASE || !TOKEN) {
  console.log("SKIP: set BASE and FRESH_TRIAL (the journey's made-up seed and state)");
  process.exit(0);
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more).slice(0, 400)}`}`);
};
const req = createRequire(import.meta.url);
let pw;
try {
  pw = req("playwright");
} catch {
  pw = req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
}
const br = await pw.chromium.launch();
type Mode = "slow" | "fail" | "hang" | "plain";
for (const w of [1440, 390]) {
  /** Search for `text` with the look-up slowed, failed or never answered; every word the list showed, in order. */
  const search = async (text: string, mode: Mode, enter = false) => {
    const ctx = await br.newContext({ viewport: { width: w, height: 860 }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOKEN, url: BASE }]);
    const pg = await ctx.newPage();
    let asked = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await pg.route(/\/api\/table\?find=/, async (r: any) => {
      asked++;
      if (mode === "fail") return r.fulfill({ status: 500, contentType: "application/json", body: "{}" });
      if (mode === "hang") return;
      if (mode === "slow") await new Promise((ok) => setTimeout(ok, 2500));
      return r.continue().catch(() => {});
    });
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
    // Every text the page shows while it looks: Add must not appear even for one frame.
    await pg.evaluate(`(() => { window.__adds = []; const t0 = performance.now(); const look = () => { const el = document.querySelector(".gs-add, .sr-add"); if (el) window.__adds.push(Math.round(performance.now() - t0)); requestAnimationFrame(look); }; look(); })()`);
    const btn = pg.locator(".u3-msbtn");
    if (await btn.count()) await btn.first().click();
    await pg.getByRole("combobox", { name: "Search companies, seats and people" }).first().fill(text);
    if (enter) {
      await pg.waitForTimeout(400);
      await pg.keyboard.press("Enter");
    }
    const box = enter ? ".sr" : ".gs-panel";
    return { pg, box, asked: () => asked, adds: async () => (await pg.evaluate("window.__adds")) as number[], words: async () => ((await pg.locator(box).first().textContent()) ?? "").replace(/\s+/g, " "), done: () => ctx.close() };
  };
  for (const enter of [false, true]) {
    const where = `${w}, ${enter ? "results page" : "list"}`;
    {
      const x = await search(COMPANY, "slow", enter);
      await x.pg.waitForTimeout(700);
      check(`${where}: while the look-up is out it says it is looking`, /Looking for a company named/.test(await x.words()), await x.words());
      await x.pg.getByText("Found by its exact name").first().waitFor({ timeout: 15_000 }).catch(() => {});
      check(`${where}: then the company`, (await x.words()).includes("Found by its exact name") && x.asked() === 1, { words: await x.words(), asked: x.asked() });
      check(`${where}: Add was never offered for a company on Merlin, not for one frame`, (await x.adds()).length === 0, (await x.adds()).slice(0, 5));
      await x.done();
    }
    {
      const x = await search(COMPANY, "fail", enter);
      const add = x.pg.locator(".gs-add, .sr-add").first();
      await add.waitFor({ timeout: 8_000 }).catch(() => {});
      check(`${where}: a look-up that fails still offers Add, with Try again`, (await add.count()) === 1 && /Try again/.test(await x.words()), await x.words());
      if (w === 390 && enter) check(`${where}: no sideways scroll`, (await x.pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")) as boolean);
      await x.done();
    }
  }
  {
    const x = await search(COMPANY, "hang");
    await x.pg.waitForTimeout(3500);
    check(`${w}: no answer yet: Add waits`, (await x.adds()).length === 0);
    await x.pg.locator(".gs-add").first().waitFor({ timeout: 6_000 }).catch(() => {});
    check(`${w}: no answer after 5 seconds: Add is offered`, (await x.pg.locator(".gs-add").count()) === 1, await x.words());
    await x.done();
  }
  {
    const x = await search("Zzqy Nobodymade", "plain");
    await x.pg.locator(".gs-add").first().waitFor({ timeout: 8_000 }).catch(() => {});
    check(`${w}: a name nobody has: Add, first and big, once the look-up answered`, (await x.pg.locator(".gs-lead .gs-add").count()) === 1 && x.asked() === 1, await x.words());
    await x.done();
  }
}
await br.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
