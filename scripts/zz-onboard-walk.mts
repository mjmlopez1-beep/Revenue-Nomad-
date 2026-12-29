// One onboarding, walked at 390: made-up seed, production flags, every route. Screenshots and a log of what each screen
// shows (the counter, how many limes, how many network asks). Not committed: a one-off walk for the report.
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import type { Page } from "playwright";
import { findPlaywright, startMadeUp } from "./perf-pages.mts";

const OUT = "/tmp/claude-0/s/130827614366/scratchpad/shots-onboard";
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.WALK_PORT ?? 5860);
const ONLY = (process.env.ROUTES ?? "").split(",").filter(Boolean);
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
const flags: Record<string, string> = {};
for (const k of "RN_UI2 RN_SKIN RN_FOUNDING RN_PODS RN_GOOGLE RN_GRANOLA RN_HEADCOUNT RN_INVESTORS RN_INVESTOR_GRAPH RN_INVESTOR_HISTORY RN_PEOPLE_MOVES RN_STARTER RN_LEADERS RN_SIGNALS RN_SOON RN_ABOUT RN_BILLING RN_WORKFLOWS RN_WORKFLOWS_V2 RN_CONTRACTS2 RN_PROPOSALS2 RN_PROPOSALS3 RN_FUNDING RN_CLOSE_HIDDEN RN_WEBSITES RN_CLAY".split(" ")) flags[k] = "1";
Object.assign(flags, { RN_UI2: "on", RN_UI3: "on", RN_WORKFLOWS_V2: "on", RN_ULTRA: "", RN_PROPOSALS: "", RN_SUGGEST: "", RN_PLATFORM: "", RN_POD_REACH: "" });
const srv = await startMadeUp(PORT, 2000, {
  ...flags,
  RESEND_API_KEY: "re_made_up",
  RN_EMAIL_FROM: "post@example.com",
  RN_EMAIL_API_URL: `http://127.0.0.1:${PORT + 1}/emails`,
  RN_PUBLIC_URL: `http://127.0.0.1:${PORT}`,
  STRIPE_SECRET_KEY: "",
  // Slack's app configured against nothing real: the Connect Slack button shows; the walk never follows it out.
  SLACK_CLIENT_ID: "1234.5678",
  SLACK_CLIENT_SECRET: "made-up-not-a-secret",
});
console.log("server up", srv.base);
const pw = findPlaywright()!;
const browser = await pw.chromium.launch();
let joins = 0;
const log: Record<string, unknown[]> = {};

async function join(name: string, extra: Record<string, unknown> = {}): Promise<string> {
  const n = ++joins;
  const email = `qa+walk-${Date.now().toString(36)}-${n}@example.com`;
  const r = await fetch(`${srv.base}/api/table`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: srv.base, "x-forwarded-for": `10.89.${n}.${(Date.now() + n) & 255}` },
    body: JSON.stringify({ join: { name, email, agree: "1.8", ...extra } }),
  });
  if (!r.ok) throw new Error(`join refused (${r.status} ${await r.text()})`);
  for (let i = 0; i < 60; i++) {
    const mail = mails.find((m) => m.includes(email.replace("+", "\\u002b")) || m.includes(email));
    const link = mail?.match(/https?:\/\/[^"\s\\<]*[?&]k=[A-Za-z0-9_-]+/)?.[0];
    if (link) return link;
    await new Promise((x) => setTimeout(x, 250));
  }
  throw new Error("no sign-in email came");
}

async function open(link: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(link, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

/** What the screen shows: the counter, the limes, the network asks, horizontal overflow. */
const INV = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const limes = [...document.querySelectorAll(".m-btn-primary")].filter(vis).map((e) => e.innerText.trim());
  const counters = [...document.querySelectorAll("[data-path-count]")].filter(vis).map((e) => e.innerText.trim());
  const text = document.body.innerText;
  const netAsks = [...document.querySelectorAll("button, a")].filter(vis).filter((e) => /^Connect your network$/.test(e.innerText.trim())).length;
  return { counters, limes, netAsks, picks: document.querySelectorAll("[data-pick]").length, market: !!document.querySelector("[data-market]"), overflow: document.documentElement.scrollWidth > window.innerWidth + 1, emDash: text.includes("\u2014"), finishSettingUp: /Finish setting up/.test(text) };
})()`;
async function inventory(page: Page) {
  return page.evaluate(INV) as Promise<Record<string, unknown>>;
}

async function snap(route: string, label: string, page: Page) {
  const k = (log[route] ??= []).length + 1;
  const file = `${route}-${String(k).padStart(2, "0")}-${label}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage: true }).catch(() => {});
  const inv = await inventory(page).catch((e) => ({ error: String(e) }));
  log[route].push({ label, file, ...inv });
  console.log(route, label, JSON.stringify(inv));
}
const btn = (page: Page, name: RegExp) => page.getByRole("button", { name }).first();
const onHome = (page: Page, timeout = 40_000) =>
  page.waitForFunction(() => /Good (morning|afternoon|evening)|Hello\b/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout }).then(() => true, () => false);

async function pickCompany(page: Page, idx: number, q: string) {
  const box = page.locator("input[placeholder*='Salesforce'], input[placeholder*='Another company']").nth(idx);
  await box.click();
  await box.fill(q);
  await page.waitForTimeout(1500);
  const opt = page.getByRole("option").first();
  if (await opt.isVisible().catch(() => false)) await opt.click();
  else await box.press("Enter");
  await page.waitForTimeout(500);
}
async function quickIfAsked(r: string, page: Page, fn: string, co: string) {
  await page.waitForTimeout(4000);
  const radio = page.getByRole("radio", { name: new RegExp("^" + fn + "$") }).first();
  if (!(await radio.isVisible().catch(() => false))) return;
  await snap(r, "quick-asked", page);
  await radio.click();
  await pickCompany(page, 0, co);
  await page.locator(".as-step .m-btn-primary, .as-foot .m-btn-primary").last().click().catch(() => {});
}

/** Looks right, then step 4 (Connect Slack), then by email to Home, and Home twice. */
async function finishToHome(r: string, page: Page) {
  await btn(page, /Looks right/).waitFor({ timeout: 40_000 }).catch(() => {});
  await page.waitForTimeout(800);
  await snap(r, "review", page);
  if (await btn(page, /Looks right/).isEnabled().catch(() => false)) await btn(page, /Looks right/).click();
  await page.getByText(/Get companies that fit you in Slack/).first().waitFor({ timeout: 40_000 }).catch(() => {});
  await page.waitForTimeout(1000);
  await snap(r, "slack-step", page);
  await btn(page, /Get them by email/).click();
  const ok = await onHome(page);
  await page.waitForTimeout(6000);
  await snap(r, ok ? "home-first" : "not-home", page);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(6000);
  await snap(r, "home-second", page);
}

const ANSWER = `Function: Sales
Title: Fractional VP Sales
Industries: SaaS, Fintech
Company size: 51-200 employees
Sells to: B2B
How they sell: Sales-led
Customer segment: Mid-market
Deal size: $25k-$100k
Sales cycle: 3-6 months
Usually hired before you: Marketing
Where: United States`;

const cookieOf = async (page: Page) => (await page.context().cookies()).find((c) => c.name === "rn_table")!.value;
const post = async (page: Page, body: unknown, url = "/api/table") =>
  fetch(`${srv.base}${url}`, { method: "POST", headers: { cookie: `rn_table=${await cookieOf(page)}`, "content-type": "application/json", origin: srv.base }, body: JSON.stringify(body) }).then((x) => x.status);

const routes: Record<string, () => Promise<void>> = {
  async clients() {
    const r = "A-clients";
    const { ctx, page } = await open(await join("Tess Ames"));
    await snap(r, "start", page);
    await btn(page, /Add your best fractional clients/).click();
    await page.waitForTimeout(800);
    await page.getByRole("radio", { name: /^Sales$/ }).first().click();
    await pickCompany(page, 0, "Viewco 12 Labs");
    await snap(r, "quick", page);
    await page.locator(".as-step .m-btn-primary, .as-foot .m-btn-primary").last().click().catch(() => {});
    await finishToHome(r, page);
    await ctx.close();
  },
  async linkedin() {
    const r = "B-linkedin";
    const { ctx, page } = await open(await join("Ari Lanyard"));
    await btn(page, /Use your LinkedIn profile/).click();
    await page.locator("input[type=url]").fill("https://www.linkedin.com/in/ari-lanyard");
    await btn(page, /Find my clients/).click();
    await quickIfAsked(r, page, "Sales", "Viewco 55 Labs");
    await finishToHome(r, page);
    await ctx.close();
  },
  async rn() {
    const r = "C-rnprofile";
    const { ctx, page } = await open(await join("Bea Nettle"));
    await btn(page, /Use your Revenue Nomad profile/).click();
    await page.waitForTimeout(800);
    const url = page.locator("input[type=url]");
    if (await url.isVisible().catch(() => false)) {
      await url.fill("https://revenuenomad.com/bea-nettle");
      await btn(page, /Find my clients/).click();
      await quickIfAsked(r, page, "Marketing", "Viewco 66 Labs");
    }
    await finishToHome(r, page);
    await ctx.close();
  },
  async ask() {
    const r = "D-ask";
    const { ctx, page } = await open(await join("Cole Brook"));
    await btn(page, /Build your ideal client/).click();
    await page.waitForTimeout(600);
    await snap(r, "choose", page);
    await btn(page, /Ask Claude or ChatGPT/).click();
    await page.waitForTimeout(600);
    await snap(r, "paste", page);
    await page.locator("textarea").fill(ANSWER);
    await btn(page, /Fill my ideal client/).click();
    await page.waitForTimeout(1500);
    await snap(r, "check", page);
    await finishToHome(r, page);
    await ctx.close();
  },
  async manual() {
    const r = "E-manual";
    const { ctx, page } = await open(await join("Dee Moss"));
    await btn(page, /Build your ideal client/).click();
    await btn(page, /Answer the questions myself/).click();
    await page.waitForTimeout(1200);
    await snap(r, "by-hand", page);
    await page.getByRole("radio", { name: /^Sales$/ }).first().click();
    await btn(page, /Next: check and save/i).click();
    await page.waitForTimeout(2000);
    await finishToHome(r, page);
    await ctx.close();
  },
  async notnow() {
    const r = "F-notnow";
    const { ctx, page } = await open(await join("Dana Ellis"));
    await btn(page, /^Not now$/).click();
    await onHome(page);
    await page.waitForTimeout(5000);
    await snap(r, "home", page);
    const fin = btn(page, /Finish set-up/);
    if (await fin.isVisible().catch(() => false)) {
      await fin.click();
      await page.waitForTimeout(4000);
      await snap(r, "resumed", page);
    } else console.log("NO Finish set-up button");
    await ctx.close();
  },
  async interrupt() {
    const r = "G-interrupt";
    const { ctx, page } = await open(await join("Eli Ford"));
    await btn(page, /Build your ideal client/).click();
    await btn(page, /Answer the questions myself/).click();
    await page.waitForTimeout(1000);
    await page.getByRole("radio", { name: /^Sales$/ }).first().click();
    await snap(r, "before-close", page);
    const page2 = await ctx.newPage();
    await page2.goto(srv.base + "/", { waitUntil: "networkidle" });
    await page2.waitForTimeout(3000);
    await snap(r, "new-tab", page2);
    await page2.close();
    await btn(page, /Next: check and save/i).click();
    await btn(page, /Looks right/).waitFor({ timeout: 40_000 }).catch(() => {});
    await btn(page, /Looks right/).click();
    await page.getByText(/Get companies that fit you in Slack/).first().waitFor({ timeout: 40_000 }).catch(() => {});
    await snap(r, "slack-step", page);
    // Slack said no (or the tab closed mid-OAuth): set-up comes back on step 4.
    await page.goto(srv.base + "/?setupSlack=failed", { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);
    await snap(r, "slack-failed", page);
    // Closed the tab on step 4 and came back later: Home with step 4 next.
    await page.goto(srv.base + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(6000);
    await snap(r, "home-step4-open", page);
    await ctx.close();
  },
  async founding() {
    const r = "H-founding";
    const { ctx, page } = await open(await join("Fay Grey", { founding: true }));
    await snap(r, "start", page);
    await btn(page, /Add your best fractional clients/).click();
    await page.waitForTimeout(800);
    await page.getByRole("radio", { name: /^Marketing$/ }).first().click();
    await pickCompany(page, 0, "Viewco 30 Labs");
    await page.locator(".as-step .m-btn-primary, .as-foot .m-btn-primary").last().click().catch(() => {});
    await finishToHome(r, page);
    await ctx.close();
  },
  async invited() {
    const r = "I-invited";
    const code = createHash("sha256").update("rn-invite:mem_v5").digest("base64url").slice(0, 8);
    const { ctx, page } = await open(await join("Gil Hale", { ref: code }));
    await snap(r, "start", page);
    await btn(page, /Add your best fractional clients/).click();
    await page.waitForTimeout(800);
    await page.getByRole("radio", { name: /^Finance$/ }).first().click();
    await pickCompany(page, 0, "Viewco 44 Labs");
    await page.locator(".as-step .m-btn-primary, .as-foot .m-btn-primary").last().click().catch(() => {});
    await finishToHome(r, page);
    await ctx.close();
  },
  async day1() {
    const r = "J-day1";
    const { ctx, page } = await open(await join("Hal Irwin"));
    await btn(page, /Add your best fractional clients/).click();
    await page.waitForTimeout(800);
    await page.getByRole("radio", { name: /^Sales$/ }).first().click();
    await pickCompany(page, 0, "Viewco 12 Labs");
    await page.locator(".as-step .m-btn-primary, .as-foot .m-btn-primary").last().click().catch(() => {});
    await btn(page, /Looks right/).waitFor({ timeout: 40_000 }).catch(() => {});
    await btn(page, /Looks right/).click();
    await page.getByText(/Get companies that fit you in Slack/).first().waitFor({ timeout: 40_000 }).catch(() => {});
    await btn(page, /Get them by email/).click();
    await onHome(page);
    const lines = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On"];
    for (let i = 0; i < 400; i++) lines.push(`Ana,Knownzz${i},https://www.linkedin.com/in/known-zz-${i},k${i}@mail.example,Viewco ${(i * 7) % 900} Labs,${i % 3 ? "Fractional CMO" : "CEO"},01 Mar 2023`);
    console.log("import", await post(page, { op: "import", csv: lines.join("\n") }, "/api/paths"));
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(8000);
    await snap(r, "home-step6-invite", page);
    console.log("mark invite", await post(page, { action: { type: "journeyMark", what: "invite" } }));
    const tv = await fetch(`${srv.base}/api/table`, { headers: { cookie: `rn_table=${await cookieOf(page)}` } }).then((x) => x.json()).catch(() => null);
    const coId = tv?.companies?.[0]?.id;
    console.log("mark explore", coId ? await post(page, { action: { type: "journeyMark", what: "explore", companyId: coId } }) : "no company");
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(8000);
    await snap(r, "home-step8-pipeline", page);
    const mk = page.locator("[data-funnel=likely]").first();
    if (await mk.isVisible().catch(() => false)) {
      await mk.click();
      await page.waitForTimeout(1500);
      await snap(r, "market-drilldown", page);
    } else console.log("NO market card");
    await ctx.close();
  },
};

for (const [k, f] of Object.entries(routes)) {
  if (ONLY.length && !ONLY.includes(k)) continue;
  try {
    await f();
  } catch (e) {
    console.log("ROUTE FAILED", k, String(e).slice(0, 400));
  }
  writeFileSync(path.join(OUT, process.env.LOGF ?? "log.json"), JSON.stringify(log, null, 1));
}
await browser.close();
mailer.close();
await srv.stop();
console.log("done");
