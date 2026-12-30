/**
 * The first hour, in a real browser on the built app (production audit, Dec 30, 2026): a made-up member answers set-up
 * by hand, changes what they do on the review, takes email instead of Slack, adds the file of who they know, and opens
 * their map. What they picked is what is saved; every page knows about the file at once.
 *
 *   npx next build && npx tsx scripts/test-ready-start.mts       (PORT, 4100; PORT + 1 is the mail stand-in)
 */
import { createServer } from "node:http";
import type { Page } from "playwright";
import { findPlaywright, startMadeUp } from "./perf-pages.mts";

const PORT = Number(process.env.PORT ?? 4100);
let ok = 0;
let bad = 0;
const check = (name: string, pass: boolean, got?: unknown) => {
  if (pass) (ok++, console.log(`PASS ${name}`));
  else (bad++, console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got).slice(0, 700)));
};
const pw = findPlaywright();
if (!pw) {
  console.log("SKIPPED test-ready-start: no browser here");
  process.exit(0);
}
const mails: string[] = [];
const mailer = createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d));
  req.on("end", () => (mails.push(b), res.setHeader("content-type", "application/json"), res.end('{"id":"em_1"}')));
}).listen(PORT + 1);
const srv = await startMadeUp(PORT, 2000, {
  RN_UI2: "on", RN_UI3: "on", RN_GOOGLE: "on", RN_WARM2: "1",
  RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "post@example.com", RN_EMAIL_API_URL: `http://127.0.0.1:${PORT + 1}/emails`, RN_PUBLIC_URL: `http://127.0.0.1:${PORT}`,
  SLACK_CLIENT_ID: "1234.5678", SLACK_CLIENT_SECRET: "made-up-not-a-secret",
});
const browser = await pw.chromium.launch();
let joins = 0;
async function join(name: string): Promise<Page> {
  const email = `first-hour-${++joins}@example.com`;
  const r = await fetch(`${srv.base}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: srv.base, "x-forwarded-for": `10.77.0.${joins}` }, body: JSON.stringify({ join: { name, email, agree: "1.8" } }) });
  if (!r.ok) throw new Error(`join refused (${r.status} ${await r.text()})`);
  for (let i = 0; i < 60; i++) {
    const link = mails.find((m) => m.includes(email))?.match(/https?:\/\/[^"\s\\<]*[?&]k=[A-Za-z0-9_-]+/)?.[0];
    if (link) {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await page.goto(link, { waitUntil: "load" });
      return page;
    }
    await new Promise((x) => setTimeout(x, 250));
  }
  throw new Error("no sign-in email came");
}
const btn = (page: Page, name: RegExp) => page.getByRole("button", { name }).first();
const cookieOf = async (page: Page) => (await page.context().cookies()).find((c) => c.name === "rn_table")!.value;
const meOf = async (page: Page) => ((await fetch(`${srv.base}/api/table`, { headers: { cookie: `rn_table=${await cookieOf(page)}` } }).then((x) => x.json())) as { me: Record<string, any> }).me;
const says = (page: Page, re: RegExp, ms = 30_000) => page.waitForFunction((s) => new RegExp(s, "i").test(document.body.innerText), re.source, { timeout: ms }).then(() => true, () => false);
const textOf = (page: Page) => page.evaluate(() => document.body.innerText);

/** By hand: Sales, "Not sure" for who is hired before them, then on the review Change and Sales again. */
async function byHand(page: Page, before: RegExp) {
  await btn(page, /Build your ideal client/).click();
  await btn(page, /Answer the questions myself/).click();
  await page.getByRole("radio", { name: /^Sales$/ }).first().click();
  await page.locator("main").getByRole("button", { name: before }).or(page.locator("main").getByRole("radio", { name: before })).or(page.locator("main").getByRole("checkbox", { name: before })).last().click();
  await btn(page, /Next: check and save/i).click();
  await btn(page, /Looks right/).waitFor({ timeout: 40_000 });
  await page.locator("section[aria-label='Your function']").getByRole("button", { name: /Change/ }).click();
  await page.getByRole("radiogroup", { name: "The function you sell" }).getByRole("radio", { name: /^Sales$/ }).click();
}

try {
  const page = await join("Vera Tran");
  await byHand(page, /^Not sure/);
  await btn(page, /Looks right/).click();
  check("the next step offers company alerts", await says(page, /Know when a company may need you/));
  const a = await meOf(page);
  check("03: Not sure stays Not sure after Change and Sales on the review", Array.isArray(a.before) && a.before.length === 0, a.before);
  check("a way past the Slack or email step shows", await btn(page, /^Not now$/).isVisible().catch(() => false));
  await btn(page, /Get alerts by email/).click();
  await says(page, /Good (morning|afternoon|evening)|Hello/);
  await page.waitForTimeout(4000);
  const none = /No warm path yet/;
  const t = await textOf(page);
  if (process.env.SHOW) (console.log("HOME BEFORE\n" + t.slice(0, 2500)), await page.screenshot({ path: process.env.SHOW + "-one-a.png" }));
  check("Home before the file: a company with no warm path yet", none.test(t));

  // The file of who they know, added on Warm Paths without a reload: someone at every made-up company.
  await page.locator("[data-nav=warm]").first().click();
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: /LinkedIn/ }).first().click();
  const input = page.locator("input[type=file].cp-file").first();
  await input.waitFor({ state: "attached", timeout: 15_000 });
  const lines = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On"];
  for (let i = 0; i < 2000; i++) lines.push(`Ana,Knownzz${i},https://www.linkedin.com/in/known-zz-${i},,Viewco ${i} Labs,${i % 5 === 0 ? "Fractional CMO" : i % 3 ? "VP Sales" : "CEO"},01 Mar 2023`);
  await input.setInputFiles({ name: "contacts.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
  await page.waitForTimeout(8000);
  if (process.env.SHOW) (console.log("AFTER FILE\n" + (await textOf(page)).slice(0, 2500)), await page.screenshot({ path: process.env.SHOW + "-one-b.png" }));
  await page.keyboard.press("Escape");
  await page.locator("[data-nav=today]").first().click();
  await page.waitForTimeout(6000);
  const after = await textOf(page);
  if (process.env.SHOW) (console.log("HOME AFTER\n" + after.slice(0, 3000)), await page.screenshot({ path: process.env.SHOW + "-one-c.png", fullPage: true }));
  check("09: back on Home, with no reload, no company says No warm path yet", !none.test(after));

  check("09: a locked company says to open it to check, never that there is a way in or which one the file reaches", /Open it to check who you know there\./.test(after) && !/[Ww]ays in open with/.test(after));

  // Opened, the same company says what the file knows.
  const day = async () => (await fetch(`${srv.base}/api/table?home=1&tz=UTC`, { headers: { cookie: `rn_table=${await cookieOf(page)}` } }).then((r) => r.json())) as { picks: { co: { id: string; locked: boolean }; warm: boolean; conn?: true }[] };
  for (const p of (await day()).picks)
    await fetch(`${srv.base}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: srv.base, cookie: `rn_table=${await cookieOf(page)}` }, body: JSON.stringify({ action: { type: "unlock", entity: "company", id: p.co.id, field: "identity" } }) }).then((r) => r.text());
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(6000);
  const opened = (await day()).picks;
  const said = await textOf(page);
  check("opened, each of the day's companies says the connection the file found", opened.length > 0 && opened.every((p) => !p.co.locked && (p.warm || p.conn)) && /You have a connection there/.test(said) && !none.test(said), opened);
  const map = btn(page, /See your map/);
  if (await map.isVisible().catch(() => false)) {
    await map.click();
    await page.waitForTimeout(4000);
    if (process.env.SHOW) (console.log("MAP\n" + (await textOf(page)).slice(0, 1800)), await page.screenshot({ path: process.env.SHOW + "-map.png" }));
    check("11: See your map opens the map, not the list", (await page.locator(".w2-seg button[aria-pressed=true]").innerText().catch(() => "")) === "Map");
  } else check("11: Home has See your map", false);

  const two = await join("Marcus Bell");
  await byHand(two, /^Product$/);
  await btn(two, /Looks right/).click();
  await says(two, /Know when a company may need you/);
  const b = await meOf(two);
  check("03: a picked function stays the one saved", JSON.stringify(b.before) === '["Product"]', b.before);
  if (await btn(two, /^Not now$/).isVisible().catch(() => false)) {
    await btn(two, /^Not now$/).click();
    await says(two, /Good (morning|afternoon|evening)|Hello/);
    const c = await meOf(two);
    check("Not now marks nothing done", !c.started?.slack, c.started);
  }
  if (process.env.SHOW) await two.screenshot({ path: process.env.SHOW + "-two.png", fullPage: true });
  if (process.env.SHOW) await page.screenshot({ path: process.env.SHOW + "-one.png", fullPage: true });
} catch (e) {
  check("the walk ran to its end", false, String(e).slice(0, 600));
}
await browser.close();
mailer.close();
await srv.stop();
console.log(`\n${bad ? "FAILED" : "ok"}: ${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
