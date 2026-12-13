/**
 * The tester's phone round of 2026-12-12, in Chromium against `next start` on a made-up seed in a temporary data dir
 * (nothing real, nothing leaves the machine):
 *
 *   npx next build && npx tsx scripts/test-onb-home.mts       exits 1 on any failure
 *   ONBHOME_PORT=7471 npx tsx scripts/test-onb-home.mts        the server's port (default 7471)
 *
 *   - Onboarding ends on Home, at 390 and 1440 wide: the three steps by hand ("Finish: open Home"), and Set-up's
 *     "Add your best fractional clients" with "Looks right".
 *   - A save Merlin refuses keeps the member on the step with the reason in words next to the button (never a jump to
 *     the top with nothing said), and the next try opens Home. A refused first view finishes without it.
 *   - Contracts, step 3 on a phone: the pages are drawn, the placed fields are on screen, small, and never on top of
 *     each other.
 *   - A toast closes with its X, and goes when the member moves to another page.
 *   - "Your circle" is said once on the Fractionals page's Referrals.
 *   - Settings draws while the whole table is still on its way.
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
  console.log("skip: Playwright isn't installed here, so the onboarding to Home checks did not run.");
  process.exit(0);
}

// Email on, as in production (a member who joined signs in by the emailed link, and set-up ends on "Finish: open Home"):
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
    .waitForFunction(() => !document.querySelector("[data-finish-error]") && !/Finish: open Home|Looks right/.test(document.body.innerText) && /Good (morning|afternoon|evening)|Hello, |Your best move today|Your map/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout })
    .then(() => true, () => false);

/** The by-hand steps up to step 3 ("Like your past clients"). */
async function toStep3(page: Page) {
  await page.goto(srv.base + "/", { waitUntil: "networkidle" });
  await btn(page, /Build your ideal client/i).click({ timeout: 20_000 });
  await btn(page, /Answer the questions myself|step by step/i).click({ timeout: 10_000 });
  await page.getByRole("radio", { name: /^Sales$/ }).first().click({ timeout: 10_000 });
  await btn(page, /Next: the seats/i).click({ timeout: 10_000 });
  await btn(page, /Next: like your/i).click({ timeout: 10_000 });
  await btn(page, /Finish: open Home/i).waitFor({ timeout: 10_000 });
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
    // ---- the three steps by hand, to Home ----
    {
      const { ctx, page, errors } = await open(w, await join());
      await toStep3(page);
      await btn(page, /Finish: open Home/i).click();
      ok(`${w}: "Finish: open Home" on step 3 opens Home`, await onHome(page));
      ok(`${w}: no page error on the way`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // ---- a refused save: the reason by the button, the member stays, the next try opens Home ----
    {
      const { ctx, page } = await open(w, await join());
      await toStep3(page);
      const said = "Merlin is busy right now. Try again in a minute.";
      await refuseProfile(page, said);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await btn(page, /Finish: open Home/i).click();
      const err = page.locator("[data-finish-error]").first();
      const shown = await err.waitFor({ state: "visible", timeout: 10_000 }).then(() => true, () => false);
      ok(`${w}: a refused save says why next to the button`, shown && (await err.innerText()).includes(said), shown ? await err.innerText() : "no [data-finish-error]");
      ok(`${w}: and the member stays on step 3`, await btn(page, /Finish: open Home/i).isVisible());
      if (shown) {
        const box = await err.boundingBox();
        ok(`${w}: the reason is on screen`, !!box && box.y >= 0 && box.y + box.height <= (w < 600 ? 844 : 900), JSON.stringify(box));
      }
      await page.unroute("**/api/table");
      await btn(page, /Finish: open Home/i).click();
      ok(`${w}: the next try opens Home`, await onHome(page));
      await ctx.close();
    }
  }

  // ---- a refused first view finishes without it ----
  {
    const { ctx, page } = await open(390, await join());
    await toStep3(page);
    const n = await refuseProfile(page, "That saved view is gone already.", (b) => /"firstView":/.test(b));
    await btn(page, /Finish: open Home/i).click();
    ok("390: a refused first view still opens Home (saved again without it)", await onHome(page), `refused ${n()} times`);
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
      await btn(page, /Looks right/i).click({ timeout: 30_000 });
      reached = await onHome(page);
    } catch (e) {
      console.log(`       ${String(e).split("\n")[0].slice(0, 200)}`);
    }
    ok(`${w}: Set-up's "Looks right" opens Home`, reached);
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
      await page.locator(".pl-card").first().click({ timeout: 15_000 });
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
    const n = await page.evaluate(() => [...document.querySelectorAll("h1, h2, h3")].filter((e) => e.textContent?.trim() === "Your circle").length);
    ok('fractionals: "Your circle" is said once', n === 1, `${n} headings`);
    await ctx.close();
  }

  // ---- Settings draws before the whole table ----
  {
    const { ctx, page } = await open(390, srv.cookie);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/api/table?compact=1*", async (route) => {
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
