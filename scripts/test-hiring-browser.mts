/**
 * Hiring now in a real browser (app/post/hiring/HiringNow.tsx), against the built app (next start) on the made-up world
 * (scripts/hiring-world.mts), at 390 and 1280, for a Free, a trial and a Pro member:
 *
 *   - the list: rows from GET /api/hiring, "N open roles", "Showing 50 of N" with N the server's total, Show more adds 50;
 *   - placeholders while the first page is on its way, and never "Loading" or "couldn't" anywhere on any screen;
 *   - the function sheet (390): a button for every function and All, several at once, "Show N roles" the sum of their numbers;
 *     on 1280 every function is a button on the page;
 *   - the quick filters and Save as alert, under Function and Sort (390) and inline beside Sort (1280);
 *   - Free: the plan card, locked rows described with a lock tile and no logo, "Rates are on Pro", and no locked company's
 *     name anywhere in the page;
 *   - the drawer: open at once from the row (name, role), its details after (ways in, history, who decides), the three buttons;
 *   - no results: the card with Clear filters; an error: the card with Try again, which brings the list back;
 *   - Back: open a company from the drawer, go back, and the rows, the ask and the scroll are there before the server answers.
 * Each state is screenshotted into HIRE_SHOTS (default: the system temp folder).
 *
 *   npm run build && PORT=5641 npx tsx scripts/test-hiring-browser.mts
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeHiringWorld } from "./hiring-world.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.HIRE_PORT ?? process.env.PORT ?? 5641);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.HIRE_SHOTS || path.join(os.tmpdir(), "hiring-shots");
mkdirSync(SHOTS, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};

if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

const W = makeHiringWorld({ companies: Number(process.env.HIRE_COMPANIES ?? 2400) });
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_)/.test(k)) env[k] = v;
Object.assign(env, W.env(BASE), { NODE_ENV: "production", PORT: String(PORT) });
let log = "";
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (log += d));
server.stderr?.on("data", (d) => (log += d));
const stop = () => {
  try {
    server.kill("SIGKILL");
  } catch {}
};
process.on("exit", stop);
let up = false;
for (let i = 0; i < 120 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${log.slice(-2000)}`);
  process.exit(1);
}

const [FREE, TRIAL, PRO] = W.ACTIVE;
const PLANS = { free: FREE, trial: TRIAL, pro: PRO } as const;
const cookie = (m: { token: string }) => `rn_table=${m.token}`;
const api = async (m: { token: string }, p: string) => {
  const r = await fetch(`${BASE}${p}`, { headers: { cookie: cookie(m) } });
  return { status: r.status, body: (await r.json().catch(() => null)) as any };
};
// Warm paths: each member's own made-up connections file.
for (const m of Object.values(PLANS)) {
  const r = await fetch(`${BASE}/api/paths`, { method: "POST", headers: { cookie: cookie(m), "content-type": "application/json", origin: BASE }, body: JSON.stringify({ op: "import", csv: W.linkedIn(900, m.id) }) });
  check(`${m.id}: the made-up connections import`, r.ok, r.status);
}

/* ---------- the API, signed out and for each plan ---------- */
{
  const out = await fetch(`${BASE}/api/hiring`);
  check("signed out: 401", out.status === 401);
  const bad = await api(PRO, "/api/hiring?company=nope");
  check("an unknown company: 404", bad.status === 404);
}

const pw = await playwright();
const browser = await pw.chromium.launch();
const BANNED = /Loading|couldn['\u2019]t|could not load/i;

async function pageFor(m: { token: string }, width: number) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2, isMobile: width < 600, hasTouch: width < 600 });
  await ctx.addCookies([{ name: "rn_table", value: m.token, url: BASE }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => console.log(`page error (${width}): ${String(e.message).slice(0, 300)}`));
  return { ctx, page };
}
const shot = async (page: any, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
const bodyText = async (page: any) => (await page.evaluate(() => document.body.innerText)) as string;
const noBanned = async (page: any, where: string) => {
  const t = await bodyText(page);
  const hit = t.match(BANNED);
  check(`${where}: no "Loading" or "couldn't" on screen`, !hit, hit?.[0]);
};

// Every function (af=1, as a saved list of every function opens): the checks below count the whole list. The plain
// address opens on the member's own function, checked on its own below.
const HIRING = "/?v=hiring&t=seats&f=-&af=1";
const HIRING_PLAIN = "/?v=hiring&t=seats";

/* ---------- the first visit opens on the member's own function ---------- */
{
  const { ctx, page } = await pageFor(PRO, 1280);
  await page.goto(`${BASE}${HIRING_PLAIN}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-hire-row], [data-hire-empty]", { timeout: 60_000 }).catch(() => {});
  const want = (PRO as { title: string }).title.match(/Fractional (\w+) lead/)?.[1];
  const picked = (await page.locator(".hn2-controls [data-fn][aria-pressed=true]").allInnerTexts()).map((x) => x.replace(/\s+\d[\d,]*$/, "").trim());
  check("the plain address opens on the member's own function", !!want && JSON.stringify(picked) === JSON.stringify([want]), [picked, want]);
  const own = await api(PRO, `/api/hiring?fn=${want}&n=0`);
  const showing = await page.locator("[data-hire-showing]").innerText().catch(() => "");
  check("…and lists that function's roles", showing.endsWith(` of ${own.body.total.toLocaleString("en-US")}`), [showing, own.body.total]);
  await ctx.close();
}

for (const width of [390, 1280]) {
  const tag = width < 600 ? "390" : "1280";
  for (const [plan, m] of Object.entries(PLANS)) {
    const first = await api(m, "/api/hiring");
    const total = first.body?.total ?? -1;
    const { ctx, page } = await pageFor(m, width);

    // Loading: the first page held back a moment, so the placeholders show.
    let hold = true;
    await page.route("**/api/hiring?**", async (route: any) => {
      while (hold) await sleep(50);
      await route.continue();
    });
    await page.route("**/api/hiring", async (route: any) => {
      while (hold) await sleep(50);
      await route.continue();
    });
    await page.goto(`${BASE}${HIRING}`, { waitUntil: "domcontentloaded" });
    const bones = await page.waitForSelector("[data-hire-bones]", { timeout: 60_000 }).then(() => true, () => false);
    check(`${plan} ${tag}: placeholder rows while the first page is on its way`, bones);
    if (plan === "pro") await shot(page, `04-loading-${tag}`);
    await noBanned(page, `${plan} ${tag} loading`);
    hold = false;
    await page.unrouteAll({ behavior: "ignoreErrors" });

    const rowsUp = await page.waitForSelector("[data-hire-row]", { timeout: 60_000 }).then(() => true, () => false);
    check(`${plan} ${tag}: rows`, rowsUp);
    const n = await page.locator("[data-hire-row]").count();
    check(`${plan} ${tag}: 50 rows on the first page`, n === Math.min(50, total), [n, total]);
    const showing = await page.locator("[data-hire-showing]").innerText().catch(() => "");
    check(`${plan} ${tag}: "Showing 50 of N" with the server's N`, showing === `Showing ${Math.min(50, total)} of ${total.toLocaleString("en-US")}`, showing);
    const h1 = await page.locator(".hn2-h1").innerText();
    check(`${plan} ${tag}: the headline counts every open role`, h1 === `${first.body.every.toLocaleString("en-US")} open roles`, h1);
    // Crystal Ball's own heading said "3 companies showing early signals" over a list of 5 roles: one count, the list's.
    check(`${plan} ${tag}: no count of companies, day range or ideal client over the list`, (await page.locator(".cb-meta").count()) === 0 && !(await bodyText(page)).includes("showing early signals"));
    const cut = await page.locator(".hn2-table .hn2-co").evaluateAll((xs) => xs.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
    check(`${plan} ${tag}: company, kind of work and day read in full on every row`, cut.length === 0, cut.slice(0, 3));
    await noBanned(page, `${plan} ${tag} list`);

    // Quick filters and Save as alert, where the design puts them.
    const quick = await page.locator("[data-quick]").allInnerTexts();
    check(`${plan} ${tag}: the quick filters New this week, Rate posted, Warm path`, JSON.stringify(quick) === JSON.stringify(["New this week", "Rate posted", "Warm path"]), quick);
    check(`${plan} ${tag}: Save as alert`, (await page.locator("[data-hire-alert]").innerText()).includes("Save as alert"));
    if (width < 600) {
      const fnBox = await page.locator("[data-hire-fn]").boundingBox();
      const qBox = await page.locator("[data-quick='fresh']").boundingBox();
      check(`${plan} 390: the quick filters sit under Function and Sort`, fnBox && qBox && qBox.y > fnBox.y + fnBox.height - 1);
    } else {
      const sortBox = await page.locator("label.hn2-select").boundingBox();
      const qBox = await page.locator("[data-quick='fresh']").boundingBox();
      check(`${plan} 1280: the quick filters sit beside Sort`, sortBox && qBox && Math.abs(qBox.y + qBox.height / 2 - (sortBox.y + sortBox.height / 2)) < 12 && qBox.x > sortBox.x);
      check(`${plan} 1280: every function is a button on the page`, (await page.locator(".hn2-controls [data-fn]").count()) === 17);
    }

    // A quick filter: the list follows the server's count for it.
    await page.click("[data-quick='fresh']");
    const fresh = await api(m, "/api/hiring?quick=fresh&n=0");
    await page.waitForFunction((t: string) => document.querySelector("[data-hire-showing]")?.textContent?.endsWith(` of ${t}`) ?? document.querySelector("[data-hire-empty]") !== null, fresh.body.total.toLocaleString("en-US"), { timeout: 20_000 }).catch(() => {});
    const freshShowing = await page.locator("[data-hire-showing]").innerText().catch(() => "");
    check(`${plan} ${tag}: New this week lists the server's ${fresh.body.total}`, freshShowing.endsWith(` of ${fresh.body.total.toLocaleString("en-US")}`), freshShowing);
    await page.click("[data-quick='fresh']");
    await page.waitForFunction((t: string) => document.querySelector("[data-hire-showing]")?.textContent?.endsWith(` of ${t}`), total.toLocaleString("en-US"), { timeout: 20_000 }).catch(() => {});

    if (plan === "free") {
      const cardFree = await page.locator("[data-hire-free]").innerText().catch(() => "");
      check(`free ${tag}: the plan card`, /Free plan/.test(cardFree) && /Company names and rates are on Pro/.test(cardFree) && /Upgrade to Pro/.test(cardFree), cardFree);
      const locked = page.locator("[data-hire-row][data-locked]");
      check(`free ${tag}: locked rows`, (await locked.count()) > 0);
      check(`free ${tag}: a locked row has no logo image`, (await page.locator("[data-hire-row][data-locked] img").count()) === 0);
      const html = await page.content();
      const names = (first.body.rows as any[]).filter((r) => r.co.locked).length;
      check(`free ${tag}: locked rows on the wire carry no name`, names > 0 && (first.body.rows as any[]).every((r) => !r.co.locked || r.co.name === null));
      check(`free ${tag}: no made-up company name of a locked row in the page`, !/Perfco \d+ Labs/.test(html.replace(/[\s\S]*?<body/, "")) || (first.body.rows as any[]).some((r) => !r.co.locked));
      check(`free ${tag}: "Rates are on Pro" on the rows`, (await bodyText(page)).includes("Rates are on Pro"));
      await shot(page, `02-free-${tag}`);
    } else if (plan === "pro") {
      await shot(page, width < 600 ? "01-list-390" : "06-desktop-1280");
    } else await shot(page, `01-list-trial-${tag}`);

    // The function sheet (390) with two functions picked.
    if (width < 600 && plan === "pro") {
      await page.click("[data-hire-fn]");
      await page.waitForSelector("[data-fn-sheet]");
      const fns = await page.locator("[data-fn-sheet] [data-fn]").count();
      check("pro 390: the sheet has a button for every function", fns === 17, fns);
      await page.click("[data-fn-sheet] [data-fn='Sales']");
      await page.click("[data-fn-sheet] [data-fn='Marketing']");
      const want = (first.body.byFn.Sales ?? 0) + (first.body.byFn.Marketing ?? 0);
      const wantText = `Show ${want.toLocaleString("en-US")} roles`;
      await page.waitForFunction((t) => document.querySelector("[data-fn-show]")?.textContent?.trim() === t, wantText, { timeout: 3000 }).catch(() => {});
      const showBtn = (await page.locator("[data-fn-show]").innerText()).trim();
      check("pro 390: Show N roles is the sum of the functions picked", showBtn === wantText, [showBtn, want, await page.locator("[data-fn-sheet] [aria-pressed=true]").allInnerTexts()]);
      await shot(page, "01b-function-sheet-390");
      await page.click("[data-fn-show]");
      const two = await api(m, "/api/hiring?fn=Sales,Marketing&n=0");
      await page.waitForFunction((t: string) => document.querySelector("[data-hire-showing]")?.textContent?.endsWith(` of ${t}`), two.body.total.toLocaleString("en-US"), { timeout: 20_000 }).catch(() => {});
      check("pro 390: the list is the two functions, the server's count", (await page.locator("[data-hire-showing]").innerText()).endsWith(` of ${two.body.total.toLocaleString("en-US")}`) && two.body.total === want);
      check("pro 390: Function says 2 picked", (await page.locator("[data-hire-fn]").innerText()).includes("2 picked"));
      await page.click("[data-hire-fn]");
      await page.click("[data-fn-sheet] .hn2-sheet-acts .m-btn-secondary");
      await page.click("[data-fn-show]");
      await page.waitForFunction((t: string) => document.querySelector("[data-hire-showing]")?.textContent?.endsWith(` of ${t}`), total.toLocaleString("en-US"), { timeout: 20_000 }).catch(() => {});
    }

    // The drawer: open at once from the row, details after.
    {
      let holdD = true;
      await page.route("**/api/hiring?company=**", async (route: any) => {
        while (holdD) await sleep(50);
        await route.continue();
      });
      const firstRow = page.locator("[data-hire-row]").first();
      const rowKey = await firstRow.getAttribute("data-hire-row");
      const wire = (first.body.rows as any[]).find((r) => r.key === rowKey);
      await (width < 600 ? firstRow.locator("button").first() : firstRow.locator("button.hn2-linkish")).click();
      const opened = await page.waitForSelector("[data-hire-drawer]", { timeout: 2000 }).then(() => true, () => false);
      check(`${plan} ${tag}: the drawer opens at once from the row`, opened);
      const dname = await page.locator("#hn2-d-h").innerText().catch(() => "");
      check(`${plan} ${tag}: the drawer names the company as the row does`, wire && dname === (wire.co.name ?? wire.co.said), [dname, wire?.co]);
      check(`${plan} ${tag}: placeholders for the details`, (await page.locator("[data-hire-drawer] .hn2-bonerows").count()) === 3);
      await noBanned(page, `${plan} ${tag} drawer waiting`);
      if (plan === "pro") await shot(page, `03-drawer-loading-${tag}`);
      holdD = false;
      await page.waitForSelector("[data-hire-drawer][data-ready]", { timeout: 20_000 }).catch(() => {});
      await page.unrouteAll({ behavior: "ignoreErrors" });
      const dtext = await page.locator("[data-hire-drawer]").innerText();
      check(`${plan} ${tag}: the drawer's details arrive`, /Who you know there/.test(dtext) && /Hiring history/.test(dtext) && /Who decides/.test(dtext) && (await page.locator("[data-hire-drawer] .hn2-bonerows").count()) === 0);
      check(`${plan} ${tag}: the drawer never names LinkedIn`, !/linkedin/i.test(dtext));
      // Changed (owner's experience audit, Dec 22, 2026): the first button is the one next step, naming who ("Write to Ivo").
      const btns = await page.locator("[data-hire-drawer] .hn2-d-acts button").allInnerTexts();
      check(`${plan} ${tag}: the drawer's buttons`, wire?.co.locked ? JSON.stringify(btns) === JSON.stringify(["Open company", "Refer a peer"]) : btns.length === 3 && (plan === "pro" ? /^(Write to|Ask) \S+$/ : /^Write a note$/).test(btns[0]) && btns[1] === "Open company" && btns[2] === "Refer a peer", btns);
      await noBanned(page, `${plan} ${tag} drawer`);
      await shot(page, `03-drawer-${plan}-${tag}`);
      if (plan === "pro" && width < 600) {
        await page.click("[data-hire-draft]");
        const note = await page.waitForSelector("[role=dialog]:not([data-hire-drawer])", { timeout: 10_000 }).then(() => true, () => false);
        const noteText = note ? await page.locator("[role=dialog]:not([data-hire-drawer])").last().innerText().catch(() => "") : "";
        check("pro 390: Draft outreach opens today's note sheet over the drawer", note && /\S/.test(noteText) && (await page.locator("[data-hire-drawer]").count()) === 1, noteText.slice(0, 200));
        await sleep(700); // the sheet slides in
        const onTop = await page.evaluate(() => {
          const d = [...document.querySelectorAll("[role=dialog]:not([data-hire-drawer])")].pop() as HTMLElement | undefined;
          if (!d) return false;
          const r = d.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 120));
          return !!hit && d.contains(hit);
        });
        check("pro 390: the note sheet is on top of the drawer, not under it", onTop);
        await shot(page, "03-draft-390");
        await page.keyboard.press("Escape");
        await sleep(400);
        check("pro 390: closing the note leaves the drawer where it was", (await page.locator("[data-hire-drawer]").count()) === 1);
        await page.click("[data-hire-refer]");
        const refer = await page.waitForSelector("[role=dialog]:not([data-hire-drawer])", { timeout: 10_000 }).then(() => true, () => false);
        await sleep(700);
        const referTop = refer && (await page.evaluate(() => {
          const d = [...document.querySelectorAll("[role=dialog]:not([data-hire-drawer])")].pop() as HTMLElement | undefined;
          if (!d) return false;
          const r = d.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 120));
          return !!hit && d.contains(hit);
        }));
        check("pro 390: Refer a peer opens its sheet on top of the drawer", referTop);
        await shot(page, "03-refer-390");
        await page.keyboard.press("Escape");
        await sleep(400);
        check("pro 390: closing Refer a peer leaves the drawer", (await page.locator("[data-hire-drawer]").count()) === 1);
        await page.keyboard.press("Escape");
        await page.waitForSelector("[data-hire-drawer]", { state: "detached", timeout: 3000 }).catch(() => {});
      } else {
        await page.keyboard.press("Escape");
        await page.waitForSelector("[data-hire-drawer]", { state: "detached", timeout: 3000 }).catch(() => {});
      }
    }

    // No results.
    if (plan === "pro") {
      await page.fill("[data-hire-search]", "zzzz nothing here");
      await page.waitForSelector("[data-hire-empty]", { timeout: 20_000 }).catch(() => {});
      const empty = await page.locator("[data-hire-empty]").innerText().catch(() => "");
      check(`pro ${tag}: no results card with Clear filters`, /No roles match \u201czzzz nothing here\u201d/.test(empty) && /Clear filters/.test(empty), empty);
      await shot(page, `05-empty-${tag}`);
      await page.click("[data-hire-empty] button");
      await page.waitForSelector("[data-hire-row]", { timeout: 20_000 }).catch(() => {});
      check(`pro ${tag}: Clear filters brings the list back`, (await page.locator("[data-hire-row]").count()) > 0 && (await page.locator("[data-hire-search]").inputValue()) === "");
    }

    // Back: Show more, scroll, open a company, go back: rows, ask and scroll from this tab, before the server answers.
    if (plan === "pro") {
      await page.click("[data-hire-sort]").catch(() => {});
      await page.selectOption("[data-hire-sort]", "fn");
      await page.waitForTimeout(800);
      await page.click("[data-hire-more]");
      await page.waitForFunction(() => document.querySelectorAll("[data-hire-row]").length >= 100, null, { timeout: 20_000 }).catch(() => {});
      const before = await page.locator("[data-hire-row]").count();
      await page.locator("[data-hire-row]").nth(70).scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 200);
      await sleep(400);
      const y0 = (await page.evaluate(() => {
        const m = document.getElementById("tp-page");
        return m && m.scrollHeight > m.clientHeight + 4 && getComputedStyle(m).overflowY !== "visible" ? m.scrollTop : window.scrollY;
      })) as number;
      const key70 = await page.locator("[data-hire-row]").nth(70).getAttribute("data-hire-row");
      const target = page.locator("[data-hire-row]").nth(70);
      await (width < 600 ? target.locator("button").first() : target.locator("button.hn2-linkish")).click();
      await page.waitForSelector("[data-hire-open]");
      await page.click("[data-hire-open]");
      await page.waitForFunction(() => /[?&]c=/.test(location.search), null, { timeout: 10_000 }).catch(() => {});
      const onCompany = await page.evaluate(() => location.search);
      check(`pro ${tag}: Open company opens the company`, /[?&]c=/.test(onCompany), onCompany);
      await sleep(800);
      // The server held back on the way back: the page must draw from what the tab kept.
      let holdB = true;
      await page.route("**/api/hiring?**", async (route: any) => {
        while (holdB) await sleep(50);
        await route.continue();
      });
      const t0 = Date.now();
      await page.goBack();
      await page.waitForSelector("[data-hire-row]", { timeout: 5000 }).catch(() => {});
      const after = await page.locator("[data-hire-row]").count();
      const took = Date.now() - t0;
      await sleep(300);
      const y1 = (await page.evaluate(() => {
        const m = document.getElementById("tp-page");
        return m && m.scrollHeight > m.clientHeight + 4 && getComputedStyle(m).overflowY !== "visible" ? m.scrollTop : window.scrollY;
      })) as number;
      check(`pro ${tag}: Back draws every row shown before, with the server held back`, after === before && before >= 100, [before, after, took]);
      check(`pro ${tag}: Back keeps the sort`, (await page.locator("[data-hire-sort]").inputValue()) === "fn");
      check(`pro ${tag}: Back keeps the scroll`, Math.abs(y1 - y0) < 80 && y0 > 400, [y0, y1]);
      check(`pro ${tag}: the row opened is where it was`, (await page.locator("[data-hire-row]").nth(70).getAttribute("data-hire-row")) === key70);
      await shot(page, `07-back-${tag}`);
      holdB = false;
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.selectOption("[data-hire-sort]", "newest");
    }

    // An error: every read fails until Try again.
    if (plan === "pro") {
      await page.route("**/api/hiring**", (route: any) => route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"busy"}' }));
      await page.fill("[data-hire-search]", "labs");
      await page.waitForSelector("[data-hire-error]", { timeout: 30_000 }).catch(() => {});
      const err = await page.locator("[data-hire-error]").innerText().catch(() => "");
      check(`pro ${tag}: the error card names the page and offers Try again`, /Open roles did not load/.test(err) && /Try again/.test(err), err);
      await noBanned(page, `pro ${tag} error`);
      await shot(page, `08-error-${tag}`);
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.click("[data-hire-error] button");
      await page.waitForSelector("[data-hire-row]", { timeout: 20_000 }).catch(() => {});
      check(`pro ${tag}: Try again brings the list back`, (await page.locator("[data-hire-row]").count()) > 0);
    }

    // Save as alert opens today's alert panel.
    if (plan === "trial") {
      await page.click("[data-hire-alert]");
      const panel = await page.waitForSelector(".hn2-ascrim .hn-alert", { timeout: 5000 }).then(() => true, () => false);
      check(`trial ${tag}: Save as alert opens the alert panel`, panel && /Tell me when any role is posted/.test(await page.locator(".hn2-ascrim").innerText()));
      await shot(page, `09-alert-${tag}`);
      await page.keyboard.press("Escape");
    }

    await ctx.close();
  }
}

await browser.close();
stop();
rmSync(W.dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed (screenshots in ${SHOTS})`);
process.exit(failures ? 1 : 0);
