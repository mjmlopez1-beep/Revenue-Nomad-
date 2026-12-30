/**
 * The tester's phone round of 2026-12-12, in Chromium against `next start` on a made-up seed in a temporary data dir
 * (nothing real, nothing leaves the machine):
 *
 *   npx next build && npx tsx scripts/test-onb-home.mts       exits 1 on any failure
 *   ONBHOME_PORT=7471 npx tsx scripts/test-onb-home.mts        the server's port (default 7471)
 *
 *   - Set-up's start at 390 and 1440 (owner, 2026-12-18): the four tiles one height and width, each title one line, the
 *     icon in one spot, "Fastest" out of the flow, the link box under its tile, one headline size, Step n of 3, and the
 *     main button full width on a phone and on the right on a wide screen.
 *   - Onboarding ends on Home, at 390 and 1440 wide: by hand ("Looks right", then step 4's "Get alerts by email"), and Set-up's
 *     "Add your best fractional clients" with "Looks right".
 *   - A save Merlin refuses keeps the member on the step with the reason in words next to the button (never a jump to
 *     the top with nothing said), and the next try opens Home. A refused first view finishes without it.
 *   - Contracts, step 3 on a phone: the pages are drawn, the placed fields are on screen, small, and never on top of
 *     each other.
 *   - A toast closes with its X, and goes when the member moves to another page.
 *   - Referrals has one row for the circle, and the circle opens in it without saying "Your circle" again.
 *   - Settings draws while the whole table is still on its way.
 *   - The next round (qa12c): step 2 skipped then Finish on step 3 opens Home; Settings' picked ideal-client chips are
 *     readable; a toast's words leave the page once it has gone; sign-in is one step at a time and says "code", and
 *     after the code the panel says "Signing you in" until Home is on screen (never the public page in between).
 *
 * Skipped with a note when Playwright isn't there.
 */
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Browser, Page } from "playwright";
import { findPlaywright, startMadeUp } from "./perf-pages.mts";

const PORT = Number(process.env.ONBHOME_PORT ?? 7471);
let pass = 0;
let fail = 0;
const ok = (name: string, cond: unknown, detail = "") => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !detail ? "" : `\n       ${detail}`}`);
};

const pw = findPlaywright();
if (!pw) {
  console.log("SKIP: Playwright isn't installed here, so the onboarding to Home checks did not run.");
  process.exit(0);
}

// Email on, as in production (a member who joined signs in by the emailed link, and set-up ends on step 4, then Home):
// the mail goes to a made-up mail service here on the next port, which keeps each message.
const mails: string[] = [];
const mailer = createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d));
  req.on("end", () => {
    mails.push(b);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: `em_${mails.length}` }));
  });
}).listen(PORT + 1);
const srv = await startMadeUp(PORT, 2000, {
  RN_CONTRACTS2: "1",
  RN_PROPOSALS2: "1",
  RESEND_API_KEY: "re_made_up",
  RN_EMAIL_FROM: "post@example.com",
  RN_EMAIL_API_URL: `http://127.0.0.1:${PORT + 1}/emails`,
  RN_PUBLIC_URL: `http://127.0.0.1:${PORT}`,
});
const tmp = mkdtempSync(path.join(tmpdir(), "rn-onbhome-"));
const browser: Browser = await pw.chromium.launch();
let joins = 0;

/** A new member: their emailed sign-in link. */
async function join(): Promise<string> {
  const n = ++joins;
  const email = `qa+onbhome-${Date.now().toString(36)}-${n}@example.com`;
  const r = await fetch(`${srv.base}/api/table`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: srv.base, "x-forwarded-for": `10.77.${n}.${(Date.now() + n) & 255}` },
    body: JSON.stringify({ join: { name: `Tess ${["Ames", "Brook", "Cole", "Dunn", "Ellis", "Ford", "Grey", "Hale", "Irwin", "Jude", "Kemp", "Lowe"][n % 12]}`, email } }),
  });
  if (!r.ok) throw new Error(`join refused (${r.status} ${await r.text()})`);
  for (let i = 0; i < 40; i++) {
    const mail = mails.find((m) => m.includes(email.replace("+", "\\u002b")) || m.includes(email));
    const link = mail?.match(/https?:\/\/[^"\s\\<]*[?&]k=[A-Za-z0-9_-]+/)?.[0];
    if (link) return link;
    await new Promise((x) => setTimeout(x, 250));
  }
  throw new Error("no sign-in email came");
}

/** A browser at a width, signed in: `who` is a cookie, or a sign-in link from join(). */
async function open(width: number, who: string) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
  if (!who.startsWith("http")) await ctx.addCookies([{ name: "rn_table", value: who, url: srv.base }]);
  const page = await ctx.newPage();
  if (who.startsWith("http")) {
    await page.goto(who, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
  }
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  return { ctx, page, errors };
}

const btn = (page: Page, name: RegExp) => page.getByRole("button", { name }).first();
// Home's greeting is the member's hour (lib/localDay.ts greetingAt): "Hello" before 5 in the morning, so a run in the small hours finds Home too.
const onHome = (page: Page, timeout = 30_000) =>
  page
    .waitForFunction(() => !document.querySelector("[data-finish-error]") && !/Finish: open Home|Looks right/.test(document.body.innerText) && /Good (morning|afternoon|evening)|Hello\b|Your best move today|Your map/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout })
    .then(() => true, () => false);

/** By hand (one onboarding, Dec 21, 2026): Build your ideal client, Answer the questions myself, the function, then the
 * review (Step 3 of 11) with its "Looks right". */
async function toReview(page: Page) {
  await page.goto(srv.base + "/", { waitUntil: "networkidle" });
  await btn(page, /Build your ideal client/i).click({ timeout: 20_000 });
  await page.locator("[data-build='manual']").click({ timeout: 10_000 });
  await page.getByRole("radio", { name: /^Sales$/ }).first().click({ timeout: 10_000 });
  await btn(page, /Next: check and save/i).click({ timeout: 10_000 });
  await btn(page, /^Looks right$/i).waitFor({ timeout: 10_000 });
}
/** "Looks right" saves set-up; step 4 (Connect Slack) follows, and "Get alerts by email" opens Home. */
async function looksRightToHome(page: Page) {
  await btn(page, /^Looks right$/i).click();
  const slack = await page.locator("[data-slack-email]").first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
  if (slack) await page.locator("[data-slack-email]").first().click();
  return slack;
}

/** POST profile answered with a refusal while `when(body)` holds. */
async function refuseProfile(page: Page, error: string, when: (body: string) => boolean = () => true) {
  let refused = 0;
  await page.route("**/api/table", (route) => {
    const rq = route.request();
    const body = rq.postData() ?? "";
    if (rq.method() === "POST" && /"type":"profile"/.test(body) && when(body)) {
      refused++;
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error }) });
    }
    return route.continue();
  });
  return () => refused;
}

try {
  for (const w of [390, 1440]) {
    // ---- by hand, to Home: the review's "Looks right", then step 4 ----
    {
      const { ctx, page, errors } = await open(w, await join());
      await toReview(page);
      const steps = await page.locator("[data-path]").first().getAttribute("data-path").catch(() => null);
      ok(`${w}: the function then the review: Step 3 of 11, no seats step in between`, steps === "step:3/11", String(steps));
      ok(`${w}: "Looks right" leads to step 4, Connect Slack`, await looksRightToHome(page));
      ok(`${w}: and "Get alerts by email" opens Home`, await onHome(page));
      ok(`${w}: no page error on the way`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // ---- a refused save: the reason by the button, the member stays, the next try goes on ----
    {
      const { ctx, page } = await open(w, await join());
      await toReview(page);
      const said = "Merlin is busy right now. Try again in a minute.";
      await refuseProfile(page, said);
      await btn(page, /^Looks right$/i).click();
      const err = page.locator("[data-finish-error]").first();
      const shown = await err.waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
      ok(`${w}: a refused save says why next to the button`, shown && (await err.innerText()).includes(said), shown ? await err.innerText() : "no [data-finish-error]");
      ok(`${w}: and the member stays on the review`, await btn(page, /^Looks right$/i).isVisible());
      if (shown) {
        await err.scrollIntoViewIfNeeded().catch(() => null);
        const box = await err.boundingBox();
        ok(`${w}: the reason is on screen`, !!box && box.y >= 0 && box.y + box.height <= (w < 600 ? 844 : 900), JSON.stringify(box));
      }
      await page.unroute("**/api/table");
      ok(`${w}: the next try goes on to step 4`, await looksRightToHome(page));
      ok(`${w}: and Home`, await onHome(page));
      await ctx.close();
    }
  }

  // ---- "Hide my name on my seats": the connection drops as it is saved. Nothing else of set-up is sent until it is ----
  {
    const { ctx, page } = await open(390, await join());
    await toReview(page);
    await page.locator(".as-check input").check();
    const sent: string[] = [];
    let cut = true;
    await page.route("**/api/table", (route) => {
      const body = route.request().postData() ?? "";
      if (route.request().method() !== "POST" || !/"action"/.test(body)) return route.continue();
      sent.push(/"nameHidden":true/.test(body) ? "hide" : /"type":"([^"]+)"/.exec(body)?.[1] ?? "?");
      return cut && sent.at(-1) === "hide" ? route.abort("connectionreset") : route.continue();
    });
    await btn(page, /^Looks right$/i).click();
    const err = page.locator("[data-finish-error]").first();
    const shown = await err.waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
    ok("a hidden name that didn't save says so by the button", shown && (await err.innerText()).trim() === "That didn't save. Try again.", shown ? await err.innerText() : "nothing said");
    ok("and nothing else was saved: no seat, no profile", sent.join() === "hide", sent.join());
    ok("and the box is still ticked", await page.locator(".as-check input").isChecked());
    cut = false;
    ok("the next try goes on to step 4", await looksRightToHome(page));
    ok("the hidden name went before everything else", sent[1] === "hide" && sent.includes("profile") && sent.filter((x) => x === "hide").length === 2, sent.join());
    const hidden = await page.evaluate(async () => ((j) => (j.view ?? j).me?.nameHidden ?? null)(await (await fetch("/api/table", { cache: "no-store" })).json())).catch(() => null);
    ok("and it is kept", hidden === true, String(hidden));
    await ctx.close();
  }

  // ---- The name hidden elsewhere after set-up began: finishing set-up never shows it again. Off in set-up is the member's own untick ----
  const hiddenNow = (page: Page) => page.evaluate(async () => ((j) => !!(j.view ?? j).me?.nameHidden)(await (await fetch("/api/table", { cache: "no-store" })).json())).catch(() => null);
  const hideElsewhere = (page: Page) => page.evaluate(async () => (await fetch("/api/table", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: { type: "settings", nameHidden: true } }) })).ok);
  /** Every action the page sends, by what it is. */
  const actions = (page: Page) => {
    const sent: string[] = [];
    page.on("request", (r) => {
      const b = r.method() === "POST" && r.url().endsWith("/api/table") ? (r.postData() ?? "") : "";
      if (/"action"/.test(b)) sent.push(/"nameHidden":(true|false)/.exec(b)?.[0] ?? /"type":"([^"]+)"/.exec(b)?.[1] ?? "?");
    });
    return sent;
  };
  for (const untick of [false, true]) {
    const { ctx, page } = await open(1440, await join());
    await toReview(page);
    ok("the box starts empty", !(await page.locator(".as-check input").isChecked()));
    ok("the name is hidden on another page", await hideElsewhere(page));
    await page.reload({ waitUntil: "networkidle" });
    await btn(page, /^Looks right$/i).waitFor({ timeout: 20_000 });
    ok("the kept draft opens with the box ticked", await page.locator(".as-check input").isChecked());
    if (untick) await page.locator(".as-check input").uncheck();
    const sent = actions(page);
    ok("set-up finishes", await looksRightToHome(page));
    const now = await hiddenNow(page);
    if (untick) ok("unticked in set-up while it was on: the name shows", now === false && sent[0] === '"nameHidden":false', `${now} ${sent.join()}`);
    else ok("the name is still hidden, and set-up never said otherwise", now === true && !sent.some((x) => x.includes("nameHidden")), `${now} ${sent.join()}`);
    await ctx.close();
  }

  // ---- A pasted answer: checked, then the review with the seats and the box, before anything is saved ----
  for (const w of [1440, 390]) {
    const { ctx, page } = await open(w, await join());
    await page.goto(srv.base + "/", { waitUntil: "networkidle" });
    await btn(page, /Build your ideal client/i).click({ timeout: 20_000 });
    await page.locator("[data-build='ask']").click({ timeout: 10_000 });
    await page.locator("textarea").fill("Function: Sales\nTitle: Fractional CRO\nIndustries: SaaS\nWhere: United States");
    await page.locator("[data-fill]").click({ timeout: 10_000 });
    const sent = actions(page);
    await page.locator(".as-ideal .as-stick .m-btn-primary").click({ timeout: 10_000 });
    const there = await page.locator(".as-review").waitFor({ timeout: 10_000 }).then(() => true, () => false);
    ok(`${w}: a pasted answer goes to the review first`, there);
    ok(`${w}: with nothing saved on the way`, sent.length === 0, sent.join());
    if (there) {
      ok(`${w}: the review has the box and what the answer said`, (await page.locator(".as-check input").count()) === 1 && /From your answer/.test(await page.locator(".as-review").innerText()), (await page.locator(".as-review").innerText()).slice(0, 600));
      ok(`${w}: then set-up finishes`, await looksRightToHome(page));
      ok(`${w}: with the answer saved`, sent.includes("profile"), sent.join());
    }
    await ctx.close();
  }

  // ---- Set-up's start, designed (owner, 2026-12-18: "the tiles are not even the same size") ----
  // At 1440 and 390: the four tiles are one height, each title one line, every tile a big target and on screen above the
  // fold; "Fastest" doesn't change its tile's height; opening a profile way keeps the tiles' size and puts its link box
  // right under its own row; one headline size on the start, the three questions and the review.
  for (const w of [1440, 390]) {
    const { ctx, page } = await open(w, await join());
    await page.goto(srv.base + "/", { waitUntil: "networkidle" });
    await page.waitForSelector(".as-ways .as-way", { timeout: 20_000 });
    await page.waitForTimeout(500);
    const tiles = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".as-ways > .as-way")].map((e) => {
          const r = e.getBoundingClientRect();
          const t = e.querySelector(".as-way-t strong") as HTMLElement;
          const ic = e.querySelector(".as-way-ic")!.getBoundingClientRect();
          return { h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom), x: Math.round(r.left), oneLine: t.scrollWidth <= t.clientWidth + 1 && t.getBoundingClientRect().height < 30, icX: Math.round(ic.left - r.left), icY: Math.round(ic.top - r.top) };
        }),
      );
    const t = await tiles();
    const fold = w < 600 ? 844 : 900;
    ok(`${w}: four tiles`, t.length === 4, JSON.stringify(t));
    ok(`${w}: the four tiles are the same height`, t.length === 4 && Math.max(...t.map((x) => x.h)) - Math.min(...t.map((x) => x.h)) <= 1, JSON.stringify(t.map((x) => x.h)));
    ok(`${w}: the four tiles are the same width`, t.length === 4 && Math.max(...t.map((x) => x.w)) - Math.min(...t.map((x) => x.w)) <= 1, JSON.stringify(t.map((x) => x.w)));
    ok(`${w}: each icon sits in the same spot`, t.every((x) => x.icX === t[0].icX && x.icY === t[0].icY), JSON.stringify(t.map((x) => [x.icX, x.icY])));
    ok(`${w}: each title is one line`, t.every((x) => x.oneLine), JSON.stringify(t.map((x) => x.oneLine)));
    ok(`${w}: each tile is a big target (44px or more)`, t.every((x) => x.h >= 44 && x.w >= 44));
    ok(`${w}: ${w < 600 ? "one column" : "two by two"}`, new Set(t.map((x) => x.x)).size === (w < 600 ? 1 : 2), JSON.stringify(t.map((x) => x.x)));
    if (w >= 600) ok(`${w}: all four tiles show above the fold`, t.every((x) => x.bottom <= fold), JSON.stringify(t.map((x) => x.bottom)));
    else ok(`${w}: the first tile shows above the fold`, t[0].bottom <= fold, String(t[0]?.bottom));
    const tag = await page.evaluate(() => {
      const c = document.querySelector(".as-way-top .as-way-chip") as HTMLElement | null;
      return c ? { pos: getComputedStyle(c).position, text: c.textContent } : null;
    });
    ok(`${w}: "Fastest" is out of the tile's flow`, tag?.pos === "absolute" && tag.text === "Fastest", JSON.stringify(tag));
    const h1 = async () => page.evaluate(() => getComputedStyle(document.querySelector(".as-h1")!).fontSize);
    const startH1 = await h1();
    await btn(page, /Use your LinkedIn profile/i).click();
    await page.waitForTimeout(400);
    const open2 = await tiles();
    ok(`${w}: opening a profile way keeps the tiles one size`, open2.length === 4 && Math.max(...open2.map((x) => x.h)) - Math.min(...open2.map((x) => x.h)) <= 1, JSON.stringify(open2.map((x) => x.h)));
    const panel = await page.evaluate(() => {
      const p = document.querySelector(".as-way-panel")?.getBoundingClientRect();
      const b = document.querySelector('.as-way[aria-expanded="true"]')?.getBoundingClientRect();
      return p && b ? { pTop: Math.round(p.top), bBottom: Math.round(b.bottom) } : null;
    });
    ok(`${w}: the link box opens right under its tile's row`, !!panel && panel.pTop >= panel.bBottom && panel.pTop - panel.bBottom <= 24, JSON.stringify(panel));
    await btn(page, /Use your LinkedIn profile/i).click();
    await btn(page, /Add your best fractional clients/i).click();
    await page.waitForSelector(".as-quick", { timeout: 10_000 });
    ok(`${w}: the three questions' headline is the start's size`, (await h1()) === startH1, `${await h1()} vs ${startH1}`);
    const foot = await page.evaluate(() => {
      const b = document.querySelector(".as-quick .as-foot .m-btn-primary")!.getBoundingClientRect();
      const f = document.querySelector(".as-quick .as-foot")!.getBoundingClientRect();
      return { bw: Math.round(b.width), fw: Math.round(f.width), right: Math.round(f.right - b.right) };
    });
    ok(`${w}: the main button is ${w < 600 ? "full width" : "on the right"}`, w < 600 ? foot.bw >= foot.fw - 1 : foot.right <= 1 && foot.bw < foot.fw / 2, JSON.stringify(foot));
    const steps = (await page.locator("[data-path]").first().getAttribute("data-path").catch(() => null)) ?? "";
    ok(`${w}: the three questions say where the member is, on the one counter`, steps === "step:2/11", steps);
    await ctx.close();
  }

  // ---- Set-up: Add your best fractional clients, then Looks right ----
  for (const w of [390, 1440]) {
    const { ctx, page } = await open(w, await join());
    await page.goto(srv.base + "/", { waitUntil: "networkidle" });
    let reached = false;
    try {
      await btn(page, /Add your best fractional clients/i).click({ timeout: 20_000 });
      await page.getByRole("radio", { name: /^Sales$/ }).first().click({ timeout: 10_000 });
      await page.locator("input[type=text]").first().fill("Viewco 1149 Labs");
      await page.waitForTimeout(1200);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(800);
      await btn(page, /Show me my matches/i).click({ timeout: 10_000 });
      await btn(page, /^Looks right$/i).waitFor({ timeout: 30_000 });
      reached = (await looksRightToHome(page)) && (await onHome(page));
    } catch (e) {
      console.log(`       ${String(e).split("\n")[0].slice(0, 200)}`);
    }
    ok(`${w}: Set-up's "Looks right", then step 4, opens Home`, reached);
    await ctx.close();
  }

  // ---- Contracts, step 3, on a phone ----
  {
    const { PDFDocument, StandardFonts } = createRequire(import.meta.url)("pdf-lib");
    const d = await PDFDocument.create();
    const f = await d.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 2; i++) {
      const p = d.addPage([612, 792]);
      p.drawText(`Made-up agreement page ${i + 1}`, { x: 60, y: 720, size: 22, font: f });
      p.drawText("Signature: ____________________     Date: __________", { x: 60, y: 90, size: 12, font: f });
    }
    const pdf = path.join(tmp, "agreement.pdf");
    writeFileSync(pdf, await d.save());
    const { ctx, page } = await open(390, srv.cookie);
    await page.goto(srv.base + "/?p=contracts", { waitUntil: "networkidle" });
    let fields: { y: number; h: number; x: number; w: number }[] = [];
    let pageDrawn = false;
    try {
      await btn(page, /Send for signature/i).click({ timeout: 20_000 });
      await page.locator("input[type=file]").first().setInputFiles(pdf);
      // Just me, then Next, until step 3 is open (the signers' choice settles once the file is read).
      for (let i = 0; i < 4 && !(await page.getByText(/Step 3 of 4/).first().isVisible().catch(() => false)); i++) {
        await page.getByRole("radio", { name: /Just me/i }).first().click({ timeout: 15_000 });
        await page.waitForTimeout(500);
        await btn(page, /^Next$/).click();
        await page.waitForTimeout(1500);
      }
      const drew = await page.locator(".c2-prep canvas").first().waitFor({ timeout: 45_000 }).then(() => true, () => false);
      if (!drew) console.log(`       step 3 shows: ${(await page.locator(".c2-flow").first().innerText().catch(() => "no .c2-flow")).replace(/\s+/g, " ").slice(0, 400)}`);
      pageDrawn = await page.evaluate(() => [...document.querySelectorAll(".c2-prep canvas")].some((c) => (c as HTMLCanvasElement).getBoundingClientRect().height > 200));
      await btn(page, /Place it for me/i).click({ timeout: 10_000 });
      await page.waitForTimeout(1200);
      fields = await page.evaluate(() => [...document.querySelectorAll(".c2-field")].map((e) => { const r = e.getBoundingClientRect(); return { y: r.y, h: r.height, x: r.x, w: r.width }; }));
    } catch (e) {
      console.log(`       ${String(e).split("\n")[0].slice(0, 200)}`);
    }
    ok("contracts 390: step 3 draws the document's pages", pageDrawn);
    ok("contracts 390: Place it for me puts fields down", fields.length >= 2, `${fields.length} fields`);
    ok("contracts 390: the placed fields are small (not 44px tap blocks piled on the page)", fields.length > 0 && fields.every((f) => f.h < 40), JSON.stringify(fields.map((f) => Math.round(f.h))));
    const hit = fields.some((a, i) => fields.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
    ok("contracts 390: no field on top of another", fields.length > 0 && !hit);
    ok("contracts 390: the fields are on screen", fields.length > 0 && fields.some((f) => f.y >= 0 && f.y + f.h <= 844), JSON.stringify(fields.map((f) => Math.round(f.y))));
    await ctx.close();
  }

  // ---- toasts: an X, and gone on another page ----
  {
    const h = { cookie: `rn_table=${srv.cookie}`, "content-type": "application/json", origin: srv.base };
    const v = await fetch(`${srv.base}/api/table?compact=1`, { headers: h }).then((r) => r.json());
    const { unpackView } = await import("../lib/viewWire.ts");
    const cos: { id: string; name?: string | null; hidden?: boolean }[] = (v.packed ? unpackView(v) : v).companies ?? [];
    const co = cos.find((c) => c?.name && !c.hidden);
    const added = co ? await fetch(`${srv.base}/api/table`, { method: "POST", headers: h, body: JSON.stringify({ action: { type: "pipeline.deal", companyId: co.id, stage: "sent" } }) }).then((r) => r.ok) : false;
    ok("toast: a made-up deal is in the pipeline", added);
    const { ctx, page } = await open(390, srv.cookie);
    const snooze = async () => {
      await page.goto(srv.base + "/?p=pipeline", { waitUntil: "networkidle" });
      // The same address again is a reload: the deal that was open is open again (ui/place.ts).
      if (!(await btn(page, /Snooze 3 days/i).waitFor({ timeout: 3000 }).then(() => true, () => false))) await page.locator(".pl-card").first().click({ timeout: 15_000 });
      await btn(page, /Snooze 3 days/i).click({ timeout: 10_000 });
      return page.locator(".toasts .toast").first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    };
    let up = await snooze().catch(() => false);
    ok("toast: a toast is up after Snooze", up);
    ok("toast: it has a Dismiss button", up && (await page.locator(".toasts .toast-x").count()) > 0);
    if (up) {
      await page.locator(".toasts .toast-x").first().click();
      ok("toast: Dismiss closes it", await page.waitForFunction(() => !document.querySelector(".toasts .toast"), null, { timeout: 3000 }).then(() => true, () => false));
    }
    up = await snooze().catch(() => false);
    if (up) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(1000);
      await page.evaluate(() => ([...document.querySelectorAll(".m-tabbar a, nav a")].find((a) => /Home/.test(a.textContent ?? "")) as HTMLElement | undefined)?.click());
      ok("toast: moving to another page takes it away", await page.waitForFunction(() => new URLSearchParams(location.search).get("p") !== "pipeline" && !document.querySelector(".toasts .toast"), null, { timeout: 3000 }).then(() => true, () => false));
    } else ok("toast: moving to another page takes it away", false, "no toast to move away from");
    await ctx.close();
  }

  // ---- "Your circle", once ----
  {
    const { ctx, page } = await open(390, srv.cookie);
    await page.goto(srv.base + "/?p=peers", { waitUntil: "networkidle" });
    await page.getByText(/^Referrals/).first().click({ timeout: 15_000 }).catch(() => null);
    await page.waitForTimeout(1500);
    // Referrals names the circle on its row; opened there, the circle's own part must not say it again.
    const row = page.locator('[data-way="circle"]');
    await row.locator("button[aria-expanded]").first().click({ timeout: 15_000 }).catch(() => null);
    await row.locator(".pe-circle").waitFor({ timeout: 10_000 }).catch(() => null);
    const n = await page.evaluate(() => ({
      rows: document.querySelectorAll('[data-way="circle"]').length,
      open: document.querySelectorAll('[data-way="circle"] .pe-circle').length,
      all: document.querySelectorAll(".pe-circle").length,
      heads: [...document.querySelectorAll("h1, h2, h3")].filter((e) => e.textContent?.trim() === "Your circle").length,
    }));
    ok('fractionals: the circle opens in its row, and "Your circle" is not said twice', n.rows === 1 && n.open === 1 && n.all === 1 && n.heads === 0, n);
    await ctx.close();
  }

  // ---- Settings: the picked ideal-client chips are readable ----
  {
    const { ctx, page } = await open(390, srv.cookie);
    await page.goto(srv.base + "/?p=settings", { waitUntil: "networkidle" });
    await page.getByText(/^Ideal client$/).first().click({ timeout: 15_000 }).catch(() => null);
    await page.waitForTimeout(1500);
    // A string, so the bundler adds no helpers inside the page.
    const low: { t: string; r: number }[] = await page.evaluate(`(() => {
      const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
      const f = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
      const lum = (v) => 0.2126 * f(v[0]) + 0.7152 * f(v[1]) + 0.0722 * f(v[2]);
      return [...document.querySelectorAll(".st-hunt .hunt-chip.chip-on, .st-hunt .hunt-chip[aria-pressed=true]")].map((e) => {
        const a = lum(rgb(getComputedStyle(e).color));
        const b = lum(rgb(getComputedStyle(e).backgroundColor));
        return { t: (e.textContent || "").trim(), r: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
      });
    })()`);
    ok("settings: picked ideal-client chips are there to check", low.length > 0, "none found");
    ok("settings: every picked ideal-client chip is readable (4.5:1 or more)", low.length > 0 && low.every((x) => x.r >= 4.5), JSON.stringify(low.filter((x) => x.r < 4.5)));
    await ctx.close();
  }

  // ---- a toast's words leave the page once it has gone ----
  {
    const { ctx, page } = await open(390, srv.cookie);
    await page.goto(srv.base + "/?p=pipeline", { waitUntil: "networkidle" });
    await page.locator(".pl-card").first().click({ timeout: 15_000 }).catch(() => null);
    await btn(page, /Snooze 3 days/i).click({ timeout: 10_000 }).catch(() => null);
    const up = await page.locator(".toasts .toast").first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    if (up) await page.locator(".toasts .toast-x").first().click();
    const gone = up && (await page.waitForFunction(() => !document.querySelector(".toasts .toast") && !(document.querySelector("[data-toast-live]")?.textContent ?? "").trim(), null, { timeout: 4000 }).then(() => true, () => false));
    ok("toast: once it is gone, its words are gone from the page too", gone, up ? "the live region still holds them" : "no toast came");
    await ctx.close();
  }

  // ---- sign-in: one step at a time, "code", and no public page between the code and Home ----
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    // A member who has finished set-up (the made-up admin signs in by email too).
    const email = await fetch(`${srv.base}/api/table?compact=1`, { headers: { cookie: `rn_table=${srv.cookie}` } })
      .then((r) => r.json())
      .then(async (v) => (v.packed ? (await import("../lib/viewWire.ts")).unpackView(v) : v).me?.email as string);
    await page.goto(srv.base + "/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Sign in$/ }).first().click({ timeout: 15_000 });
    const dlg = page.locator(".lp-dialog");
    await dlg.waitFor({ timeout: 10_000 });
    const step1 = await dlg.innerText();
    ok("sign-in: step 1 asks for the email alone (no code box yet)", (await dlg.locator("input[type=email]").count()) === 1 && (await dlg.locator(".lp-code-input").count()) === 0, step1.replace(/\s+/g, " "));
    ok('sign-in: step 1 says "code", never "sign-in link"', /6-digit code/.test(step1) && /Email me a code/.test(step1) && !/sign-in link/i.test(step1), step1.replace(/\s+/g, " "));
    const before = mails.length;
    await dlg.locator("input[type=email]").fill(email);
    await btn(page, /Email me a code/i).click();
    await dlg.locator(".lp-code-input").waitFor({ timeout: 10_000 });
    const step2 = await dlg.innerText();
    ok("sign-in: step 2 is the code box, with the same words for any address", (await dlg.locator("input[type=email]").count()) === 0 && /If that email is on Merlin, a 6-digit code is on its way/.test(step2), step2.replace(/\s+/g, " "));
    let code: string | null = null;
    for (let i = 0; i < 40 && !code; i++) {
      code = mails.slice(before).join("\n").match(/\\n(\d{6})\\n|\n(\d{6})\n|>(\d{6})</)?.slice(1).find(Boolean) ?? null;
      if (!code) await page.waitForTimeout(250);
    }
    ok("sign-in: the email holds a 6-digit code", !!code);
    if (code) {
      // Hold the whole table so the time between the code and Home is long enough to see what is on screen.
      await page.route("**/api/table?compact=2*", async (route) => {
        await new Promise((r) => setTimeout(r, 2500));
        await route.continue().catch(() => null);
      });
      await dlg.locator(".lp-code-input").fill(code);
      await page.keyboard.press("Enter");
      let landingSeen = false;
      let signingSeen = false;
      const t0 = Date.now();
      while (Date.now() - t0 < 20_000) {
        const s = await page.evaluate(() => ({ dlg: !!document.querySelector(".lp-dialog"), signing: /Signing you in/.test(document.querySelector(".lp-dialog")?.textContent ?? ""), landing: !!document.querySelector(".lp-scrim, .mk-nav-signin, .lp-hero, .sk-hero") && !document.querySelector(".lp-dialog"), home: /Good (morning|afternoon|evening)|Your best move today|Your map/.test(document.querySelector("main")?.innerText ?? "") })).catch(() => null);
        if (s?.signing) signingSeen = true;
        if (s?.landing) landingSeen = true;
        if (s?.home) break;
        await page.waitForTimeout(80);
      }
      ok('sign-in: after the code the panel says "Signing you in"', signingSeen);
      ok("sign-in: the public page never shows between the code and Home", !landingSeen);
    }
    await ctx.close();
  }

  // ---- Settings draws before the whole table ----
  {
    const { ctx, page } = await open(390, srv.cookie);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/api/table?compact=2*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(srv.base + "/?p=settings", { waitUntil: "commit" });
    const drawn = await page.waitForFunction(() => /Profile and card/.test(document.querySelector("main")?.innerText ?? "") && !document.querySelector(".tp-pagewait"), null, { timeout: 20_000 }).then(() => true, () => false);
    ok("settings: draws while the whole table is on its way", drawn);
    release();
    await ctx.close();
  }
} finally {
  await browser.close();
  await srv.stop();
  mailer.close();
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
