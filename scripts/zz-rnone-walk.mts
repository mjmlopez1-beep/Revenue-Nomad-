// One system with Revenue Nomad (RN_RN_ONE), walked at 390 and 1280 on a made-up seed and a local mock of the lookup: Use my
// profile end to end, the one question, set up by hand, Settings, the card another member sees, and the prompt to create a
// profile. Screenshots and a log. Not in test-all: a walk for a report. Build first (npm run build).
//   OUT=/some/folder WALK_PORT=5890 npx tsx scripts/zz-rnone-walk.mts
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BrowserContext, Page } from "playwright";
import { madeUp } from "./madeUpSeed.mts";
import { findPlaywright, startMadeUp } from "./perf-pages.mts";

const OUT = process.env.OUT ?? "shots-rnone";
const TAG = process.env.TAG ?? "";
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.WALK_PORT ?? 5890);
let bad = 0;
const check = (name: string, ok: boolean, d?: unknown) => {
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(d)?.slice(0, 500)}`}`);
};
const mails: string[] = [];
const eng = (company: string, role: string, start: string, end: string | null, results: string[] = []) => ({ company, role, start_date: start, end_date: end, is_current: !end, results, work_samples: [] });
const FULL = { found: true, profile: { role_category: "sales", headline: "Fractional VP Sales for growing software teams", industries: [{ name: "SaaS" }], revenue_size_ranges: ["5m_20m"], employee_count_ranges: ["51_200"], go_to_market_types: ["sales_led"], hourly_rate: { amount: 150, currency: "USD" }, availability: null, reputation_index: { score: 85, badge: "Elite" }, profile_url: "https://revenuenomad.com/operators/made-up" }, engagements: [eng("Lumen Harbor Made Up", "Fractional VP Sales", "2024-02-01", null, ["Cut the sales cycle from 90 to 60 days", "Built the forecast"]), eng("Northwind Pilot Made Up", "Fractional Head of Sales", "2022-03-01", "2023-05-31", ["Grew pipeline 2x"]), eng("Quarry Lane Made Up", "Fractional Sales Lead", "2021-01-01", "2021-12-31"), eng("Kitebright Made Up", "Fractional VP Sales", "2023-06-01", "2024-01-31")] };
const PART = { found: true, profile: { role_category: null, headline: null, industries: [], hourly_rate: null, reputation_index: null }, engagements: [eng("Quarry Lane Made Up", "Fractional Lead", "2023-01-01", null)] };
const mock = createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  if (u.pathname === "/emails") {
    let b = "";
    req.on("data", (d) => (b += d));
    return void req.on("end", () => (mails.push(b), res.setHeader("content-type", "application/json"), res.end('{"id":"em"}')));
  }
  const e = u.searchParams.get("email") ?? "";
  const j = (s: number, b: unknown) => void res.writeHead(s, { "content-type": "application/json" }).end(JSON.stringify(b));
  if (e.includes("rnslow")) return void setTimeout(() => j(200, FULL), 9000);
  return e.includes("rnfull") ? j(200, FULL) : e.includes("rnpart") ? j(200, PART) : e.includes("rndown") ? j(503, { message: "unavailable" }) : j(404, { message: "not found" });
}).listen(PORT + 1);
const flags: Record<string, string> = {};
for (const k of "RN_SKIN RN_FOUNDING RN_PODS RN_HEADCOUNT RN_INVESTORS RN_PEOPLE_MOVES RN_STARTER RN_LEADERS RN_SIGNALS RN_SOON RN_ABOUT RN_BILLING RN_WORKFLOWS RN_CLOSE_HIDDEN RN_WEBSITES".split(" ")) flags[k] = "1";
// The made-up table, with 40 open sales roles first seen this week, so there is something for the day's picks to show.
const own = mkdtempSync(path.join(tmpdir(), "rn-rnone-walk-"));
madeUp(own, path.join(own, "seed.json"), 2000);
{
  const seed = JSON.parse(readFileSync(path.join(own, "seed.json"), "utf8"));
  const state = JSON.parse(readFileSync(path.join(own, "intel.json"), "utf8"));
  const at = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const cos = seed.companies.filter((c: { fields: Record<string, string> }) => c.fields.industry === "SaaS" && c.fields.employees === "51\u2013200" && !/Canada/.test(c.fields.hq)).slice(0, 40);
  state.scan = { roles: {} };
  cos.forEach((c: { id: string }, i: number) => {
    const id = `e_new${i}`;
    seed.engagements.push({ id, companyId: c.id, verified: false, fields: { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Open role", posting: `https://jobs.example/${id}` } });
    state.scan.roles[`new${i}`] = { engagementId: id, companyId: c.id, firstSeen: at(2), lastSeen: at(0), closedAt: null, url: `https://jobs.example/${id}`, source: "board", postedAt: at(2) };
  });
  // The member who has no Revenue Nomad profile: past the path's first steps, so Home is the daily loop.
  // Two members whose trial is behind them, set-up still to do: what Free sees after one tap, a width each.
  state.billing ??= { members: {}, events: [], payments: [], ended: [] };
  for (const w of [390, 1280]) {
    seed.members.push({ id: `mem_free${w}`, name: "Frankie Fields", email: `qa+rnfull-free${w}@example.com`, title: "", token: `tok-rnone-free-${w}` });
    state.billing.members[`mem_free${w}`] = { trialStartedAt: at(40), trialEndsAt: at(26), notices: { trialEndedSeen: at(20) } };
  }
  writeFileSync(path.join(own, "seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(own, "intel.json"), JSON.stringify(state));
}
const srv = await startMadeUp(PORT, 2000, { RN_DATA_DIR: own, RN_INTEL_SEED: path.join(own, "seed.json"), ...flags, RN_SOON: "", RN_UI2: "on", RN_UI3: "on", RN_PLATFORM: "1", RN_RN_ONE: "1", REVENUE_NOMAD_API_KEY: "0123456789abcdef".repeat(4), RN_PLATFORM_BASE: `http://127.0.0.1:${PORT + 1}`, RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "post@example.com", RN_EMAIL_API_URL: `http://127.0.0.1:${PORT + 1}/emails`, RN_PUBLIC_URL: `http://127.0.0.1:${PORT}`, RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "price_month_made_up", STRIPE_PRICE_YEAR: "price_year_made_up", SLACK_CLIENT_ID: "1234.5678", SLACK_CLIENT_SECRET: "made-up-not-a-secret" });
console.log("server up", srv.base);
// A step that throws never leaves the server running: the next walk would be served by an old build.
for (const ev of ["uncaughtException", "unhandledRejection"] as const) process.on(ev, (e) => (console.log("Error:", String(e).slice(0, 600)), void srv.stop().finally(() => process.exit(1))));
const browser = await findPlaywright()!.chromium.launch();
let n = 0;
async function join(kind: string, name: string): Promise<string> {
  const email = `qa+${kind}-${Date.now().toString(36)}-${++n}@example.com`;
  const r = await fetch(`${srv.base}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: srv.base, "x-forwarded-for": `10.90.${n}.7` }, body: JSON.stringify({ join: { name, email } }) });
  if (!r.ok) throw new Error(`join refused (${r.status} ${await r.text()})`);
  for (let i = 0; i < 80; i++) {
    const link = mails.find((m) => m.includes(email.replace("+", "\\u002b")) || m.includes(email))?.match(/https?:\/\/[^"\s\\<]*[?&]k=[A-Za-z0-9_-]+/)?.[0];
    if (link) return link;
    await new Promise((x) => setTimeout(x, 250));
  }
  throw new Error("no sign-in email came");
}
const btn = (p: Page, name: RegExp) => p.getByRole("button", { name }).first();
for (const [w, hgt] of ([[390, 844], [1280, 860]] as const).filter(([x]) => !process.env.ONLY || process.env.ONLY === String(x))) {
  const snap = async (label: string, p: Page, full = false) => {
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(OUT, `${label}${TAG}-${w}.png`), fullPage: full });
    const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth > window.innerWidth + 1, dash: (document.querySelector("main")?.innerText ?? "").includes("\u2014") }));
    check(`${w} ${label}: no sideways scroll, no em dash`, !o.over && !o.dash, o);
  };
  const open = async (link: string, ctx?: BrowserContext) => {
    const c = ctx ?? (await browser.newContext({ viewport: { width: w, height: hgt }, isMobile: w < 500, hasTouch: w < 500 }));
    const p = await c.newPage();
    p.on("pageerror", (e) => check(`${w} page error`, false, String(e)));
    await p.goto(link, { waitUntil: "domcontentloaded" });
    return { c, p };
  };
  // The sign-in email opened in a new browser says so in a note at the foot: closed, as a member would.
  const calm = async (p: Page) => void (await p.getByRole("button", { name: /Dismiss|Close/ }).first().click({ timeout: 1500 }).catch(() => {}));
  const name = w < 500 ? "Sam Sample" : "Robin Rivers";
  const link = await join("rnfull", name);
  const { c, p } = await open(link);
  await p.locator("[data-rn-one=hello]").waitFor({ timeout: 60_000 });
  await calm(p);
  await snap("1-hello", p);
  await p.locator(".how-this-b").click();
  await snap("1-hello-how-this-works", p);
  check(`${w} hello: the owner's words`, (await p.locator("h1").innerText()).startsWith(`Welcome, ${name.split(" ")[0]}. Your Revenue Nomad profile is here.`));
  const t0 = Date.now();
  p.on("requestfinished", (q) => { if (/\/api\/|rnlink/.test(q.url())) console.log("  +", Date.now() - t0, q.method(), q.url().replace(srv.base, ""), Math.round(q.timing().responseEnd), (q.postData() ?? "").slice(0, 60)); });
  await btn(p, /^Use my profile$/).click();
  await p.locator("[data-rn-one=ready]").waitFor({ timeout: 60_000 });
  console.log(`one tap took ${Date.now() - t0} ms`);
  const rows = await p.locator("[data-rn-added]").evaluateAll((l) => l.map((e) => [(e as HTMLElement).dataset.rnAdded, (e as HTMLElement).innerText.replace(/\n/g, " | ")]));
  check(`${w} ready: rows only for what was added`, rows.map((r) => r[0]).join() === "clients,ideal,fn,rate,badge,line,results", rows);
  console.log(JSON.stringify(rows));
  await snap("2-ready", p, true);
  await btn(p, /^Show me companies$/).click();
  await p.locator("[data-rn-one]").waitFor({ state: "detached", timeout: 30_000 });
  await p.waitForTimeout(6000);
  await snap("3-home", p);
  await snap("3-home-full", p, true);
  const main1 = await p.locator("main").innerText();
  check(`${w} trial Home: 3 companies to target today, named, with their own past and Add to targets`, /3 companies to target today\./.test(main1) && !/This company|Picked from your answers/.test(main1) && ((x: string[]) => x.length > 0 && new Set(x).size === x.length)(await p.locator("[data-pick-past]").allInnerTexts()) && (await p.locator("[data-pick-add]").count()) === 3 && !/Create your Revenue Nomad profile/.test(main1), main1.slice(0, 700));
  await p.goto(`${srv.base}/?p=settings&sec=profile`, { waitUntil: "domcontentloaded" });
  await p.locator(".rnl").waitFor({ timeout: 40_000 });
  await p.locator(".rnl").scrollIntoViewIfNeeded();
  await snap("4-settings-linked", p);
  await p.locator(".st-card").first().scrollIntoViewIfNeeded();
  await snap("4-settings-your-card", p);
  await p.getByRole("switch", { name: /Show my badge/ }).click();
  await p.waitForFunction(() => !document.querySelector(".st-card .rn-badge"), null, { timeout: 8000 });
  check(`${w} Settings: the switch takes the badge off the card`, (await p.getByRole("switch", { name: /Show my badge/ }).getAttribute("aria-checked")) === "false");
  await p.getByRole("switch", { name: /Show my badge/ }).click();
  await p.locator(".st-card .rn-badge").waitFor({ timeout: 8000 });
  await p.locator(".rnl .how-this-b").click();
  await p.locator(".rnl").screenshot({ path: path.join(OUT, `4-settings-linked-card${TAG}-${w}.png`) });
  // The next moment on that Home: the first target added.
  await p.goto(`${srv.base}/`, { waitUntil: "domcontentloaded" });
  await p.locator("[data-pick-add]").first().click({ timeout: 40_000 });
  await p.locator("[data-day-first]").waitFor({ timeout: 40_000 }).catch(() => {});
  await p.waitForTimeout(4000);
  await snap("3b-home-first-target", p);
  check(`${w} Home after the first target: that company alone`, (await p.locator("[data-day-first]").count()) === 1, (await p.locator("main").innerText()).slice(0, 400));
  // Free after one tap: one described pick, and the line from their own past.
  {
    const fc = await browser.newContext({ viewport: { width: w, height: hgt }, isMobile: w < 500, hasTouch: w < 500 });
    await fc.addCookies([{ name: "rn_table", value: `tok-rnone-free-${w}`, url: srv.base }]);
    const f = await open(srv.base, fc);
    await f.p.locator("[data-rn-one=hello]").waitFor({ timeout: 60_000 });
    await btn(f.p, /^Use my profile$/).click();
    await f.p.locator("[data-rn-one=ready]").waitFor({ timeout: 60_000 });
    await btn(f.p, /^Show me companies$/).click();
    await f.p.waitForTimeout(7000);
    await snap("3-home-free", f.p);
    await snap("3-home-free-full", f.p, true);
    const t = await f.p.locator("main").innerText();
    check(`${w} Free Home: one described pick, its line, Open it free, and no name`, /1 company to target today\./.test(t) && /This company/.test(t) && (await f.p.locator("[data-pick-past]").count()) === 1 && (await f.p.locator("[data-pick-open]").count()) === 1 && !/Viewco/.test(await f.p.locator("[data-day-picks]").innerText()), t.slice(0, 700));
    await fc.close();
  }
  // Two members in one browser: the second signs in over the first in the same window.
  const link2 = await join("rnnone", "Nia Newcomer");
  const two = await open(link2, c);
  await two.p.waitForTimeout(8000);
  const t2 = await two.p.locator("body").innerText();
  check(`${w} two members in one browser: the second sees nothing of the first's profile`, !/Welcome, (Sam|Robin)|profile is here|Lumen Harbor/.test(t2), t2.slice(0, 300));
  await snap("8-no-profile-setup-as-today", two.p);
  await c.close();
  // The card, as another member sees it.
  const other = await browser.newContext({ viewport: { width: w, height: hgt }, isMobile: w < 500, hasTouch: w < 500 });
  await other.addCookies([{ name: "rn_table", value: srv.cookie, url: srv.base }]);
  const v = await open(`${srv.base}/?p=settings&sec=profile`, other);
  await v.p.locator('[data-rnlink="none"]').waitFor({ timeout: 40_000 }).catch(() => {});
  await v.p.locator('[data-rnlink="none"]').scrollIntoViewIfNeeded().catch(() => {});
  await snap("6-no-profile-settings", v.p);
  const a = v.p.locator("[data-rn-create]");
  check(`${w} no profile: Create my profile opens a new tab`, (await a.getAttribute("target")) === "_blank" && (await a.getAttribute("rel")) === "noopener" && (await a.getAttribute("href")) === "https://www.revenuenomad.com/signup");
  const cids = (Object.values(((await (await v.p.request.get(`${srv.base}/api/table`)).json()) as { companies: { id: string }[] }).companies) as { id: string }[]).slice(0, 2).map((x) => x.id);
  await v.p.request.post(`${srv.base}/api/table`, { headers: { origin: srv.base }, data: { action: { type: "pipeline.add", companyIds: cids } } }).catch(() => null);
  await v.p.goto(`${srv.base}/`, { waitUntil: "domcontentloaded" });
  await v.p.waitForTimeout(9000);
  await v.p.locator('[data-fold="rn"]').scrollIntoViewIfNeeded().catch(() => {});
  await snap("7-no-profile-home-row", v.p);
  await v.p.locator('[data-fold="rn"] [data-fold-more]').click({ timeout: 3000 }).catch(() => {});
  await v.p.locator('[data-fold="rn"]').scrollIntoViewIfNeeded().catch(() => {});
  await snap("7-no-profile-home-open", v.p);
  check(`${w} no profile: one row on Home`, (await v.p.locator('[data-fold="rn"]').count()) === 1, (await v.p.locator("main").innerText()).slice(0, 300));
  const fr = (await (await v.p.request.get(`${srv.base}/api/table?fractionals=1`)).json().catch(() => null)) as unknown;
  const recs: { id?: string; name?: string; rnBadge?: string }[] = [];
  (function walk(x: unknown) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") { if ((x as { rnBadge?: unknown }).rnBadge && String((x as { name?: string }).name).startsWith(name.split(" ")[0])) recs.push(x as never); Object.values(x).forEach(walk); } })(fr);
  await v.p.goto(`${srv.base}/?p=fractionals${recs[0]?.id ? `&f=${recs[0].id}` : ""}`, { waitUntil: "domcontentloaded" });
  await v.p.waitForTimeout(6000);
  await v.p.getByPlaceholder(/Search fractionals/).first().fill(name.split(" ")[0]);
  await v.p.waitForTimeout(2500);
  const tile = v.p.locator("[data-fx-card]", { hasText: name.split(" ")[0] }).first();
  await tile.locator(".rn-badge").waitFor({ timeout: 8000 });
  await snap("5-card-in-the-list", v.p);
  await tile.click({ position: { x: 90, y: 30 } });
  await v.p.locator("[role=dialog] .rn-badge").waitFor({ timeout: 8000 });
  await v.p.waitForTimeout(600);
  check(`${w} card: another member sees the seal, level and score`, /Elite/.test(await v.p.locator("[role=dialog] .rn-badge").innerText()));
  await snap("5-card-others-see", v.p);
  await other.close();
  // The one question, set up by hand, and an error.
  const pa = await open(await join("rnpart", "Pat Partly"));
  await pa.p.locator("[data-rn-one=hello]").waitFor({ timeout: 60_000 });
  await snap("1b-hello-partly-empty", pa.p);
  await btn(pa.p, /^Use my profile$/).click();
  await pa.p.locator("[data-rn-one=ask]").waitFor({ timeout: 60_000 });
  await snap("1c-one-question", pa.p, true);
  // Who invited them, as agent-landing's Me.arrive says it (RN_LANDING): put on the answer here, for that branch isn't merged.
  await pa.p.route("**/api/table**", async (r) => {
    const x = await r.fetch();
    const j = (await x.json().catch(() => null)) as { me?: Record<string, unknown>; view?: { me?: Record<string, unknown> } } | null;
    const me = j?.me ?? j?.view?.me;
    if (!me) return r.fulfill({ response: x });
    me.arrive = { more: { href: "/?p=peers", label: "See Dana's card" } };
    await r.fulfill({ response: x, json: j });
  });
  await btn(pa.p, /^RevOps$/).click();
  await pa.p.locator("[data-rn-one=ready]").waitFor({ timeout: 60_000 });
  await snap("2b-ready-partly-empty", pa.p, true);
  check(`${w} last screen, invited: Show me companies, then the inviter's card as a quiet link`, (await pa.p.locator(".rno-foot .m-btn-primary").innerText()) === "Show me companies" && (await pa.p.locator("[data-arrive]").innerText().catch(() => "")) === "See Dana's card");
  await pa.p.unroute("**/api/table**");
  await btn(pa.p, /^Change something$/).click();
  await pa.p.waitForTimeout(6000);
  check(`${w} Change something opens Your profile in Settings`, /p=settings/.test(pa.p.url()) && (await pa.p.locator(".rnl").count()) > 0, pa.p.url());
  await pa.c.close();
  const hd = await open(await join("rnfull", "Hana Byhand"));
  await btn(hd.p, /^Set up by hand$/).click({ timeout: 60_000 });
  await hd.p.waitForTimeout(800);
  await snap("1d-set-up-by-hand", hd.p);
  await hd.p.reload({ waitUntil: "domcontentloaded" });
  await hd.p.locator(".as-way").first().waitFor({ timeout: 60_000 });
  await hd.p.waitForTimeout(3000);
  check(`${w} by hand: a reload doesn't ask again, and the tile still opens it`, (await hd.p.locator("[data-rn-one]").count()) === 0 && (await hd.p.locator("[data-rn-found]").count()) === 1);
  await hd.c.close();
  for (const k of ["rndown", "rnslow"]) {
    const d = await open(await join(k, "Dee Down"));
    await d.p.locator(".as-way").first().waitFor({ timeout: 60_000 });
    await d.p.waitForTimeout(k === "rnslow" ? 10_000 : 3000);
    check(`${w} ${k}: set-up as today, never the screen changed under them`, (await d.p.locator("[data-rn-one]").count()) === 0 && (await d.p.locator("[data-rn-found]").count()) === (k === "rnslow" ? 1 : 0));
    await d.c.close();
  }
}
await browser.close();
await srv.stop();
mock.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
