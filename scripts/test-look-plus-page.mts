/**
 * Visitors+ (RN_LOOK_PLUS) as a member sees it: a built server and a browser, the made-up world of scripts/look2-world.mts, a real
 * Postgres and a made-up Stripe on this machine. The money and Stripe's events are in scripts/test-look-plus.mts.
 *
 *   RN_TEST_DATABASE_URL=postgres://… npm run build && npx tsx scripts/test-look-plus-page.mts     SHOTS=<folder> keeps the pictures
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import * as X from "./warm2-world.mts";
import { LOOK_ENV, PRO, writeLook } from "./look2-world.mts";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so 500 names a month is not looked at here.");
  process.exit(process.env.CI ? 1 : 0);
}
const ROOT = path.join(import.meta.dirname, "..");
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1500)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const DAY = 86_400_000;
const outer: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_|FIRECRAWL)/.test(k)) outer[k] = v;
for (const k of Object.keys(process.env)) if (!(k in outer)) delete process.env[k];

/* ---------- a made-up Stripe ---------- */
const sessions = new Map<string, URLSearchParams>();
const subs: Record<string, Any> = {};
const fake = createServer((q, r) => {
  let body = "";
  q.on("data", (c) => (body += c));
  q.on("end", () => {
    const u = new URL(q.url!, "http://x");
    const json = (x: unknown, status = 200) => (r.writeHead(status, { "content-type": "application/json" }), r.end(JSON.stringify(x)));
    const f = new URLSearchParams(body);
    const at = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    if (u.pathname.startsWith("/pay/") || u.pathname === "/portal") return r.writeHead(200, { "content-type": "text/html" }), r.end("<h1>Made-up Stripe</h1>");
    if (u.pathname === "/v1/checkout/sessions") return sessions.set(`cs_${sessions.size + 1}`, f), json({ id: `cs_${sessions.size}`, url: `${at}/pay/cs_${sessions.size}` });
    if (u.pathname.startsWith("/v1/checkout/sessions/")) return json({ id: "cs", status: "complete", url: null });
    if (u.pathname === "/v1/subscriptions") return json({ data: Object.values(subs).filter((x) => x.customer === u.searchParams.get("customer")) });
    if (u.pathname.startsWith("/v1/subscriptions/")) return Object.assign((subs[u.pathname.split("/").pop()!] ??= {}), f.has("cancel_at_period_end") ? { cancel_at_period_end: f.get("cancel_at_period_end") === "true" } : {}), json({ id: "x" });
    if (u.pathname === "/v1/billing_portal/sessions") return json({ id: "b", url: `${at}/portal` });
    json({ id: "made-up", unit_amount: null });
  });
});
await new Promise<void>((r) => fake.listen(0, "127.0.0.1", () => r()));

const dir = mkdtempSync(path.join(tmpdir(), "rn-lookplus-page-"));
writeLook(dir);
const HOST = "veratran-made-up.example";
const iso = (d: number) => new Date(Date.now() + d * DAY).toISOString();
{
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  delete s.caseShare;
  const pro = (id: string) => ({ ...PRO, customerId: `cus_${id}`, subscriptionId: `sub_pro_${id}`, subStatus: "active", invoiceId: `in_${id}`, cents: 5900 });
  Object.assign(s.billing.members, { mem_jo: pro("jo"), mem_au: { ...pro("au"), cancelAt: PRO.proUntil }, mem_none: { trialStartedAt: iso(-4), trialEndsAt: iso(10) }, mem_li: { ...pro("li"), interval: "year", proUntil: iso(300), lookPlus: { subscriptionId: "sub_names_li", status: "past_due", until: iso(-1), since: iso(-31), payFailedAt: iso(-1), payFailedInvoice: "in_li" } } });
  // Gus has a Revenue Nomad profile and no website of their own.
  Object.assign(s.billing.members, { mem_go: pro("go") });
  s.rnlink.mem_go = { ...s.rnlink.mem_jo, kept: { url: "https://www.revenuenomad.com/operators/gus-gone-made" } };
  writeFileSync(f, JSON.stringify(s));
}
const DB = `rn_lookplus_${process.pid}`;
const adminDb = new pg.Client({ connectionString: BASE });
await adminDb.connect();
await adminDb.query(`CREATE DATABASE ${DB}`);
const url = (() => { const u = new URL(BASE); u.pathname = `/${DB}`; return u.toString(); })();
const db = new pg.Pool({ connectionString: url, max: 3 });
const PORT = Number(outer.LOOKS_PORT ?? 7597);
const U = `http://localhost:${PORT}`;
const ON: Record<string, string> = { ...LOOK_ENV, RN_LOOK_HOME: "1", RN_LOOK_CONNECT: "1", RN_LOOK_SITE: "1", RN_LOOK_PLUS: "1", DATABASE_URL: url, STRIPE_API_URL: `http://127.0.0.1:${(fake.address() as AddressInfo).port}`, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: U };
Object.assign(process.env, ON);
let child: ChildProcess | null = null;
let browser: import("playwright").Browser | null = null;
try {
  const S = await import("../lib/billing/stripe");
  const t = await import("../lib/table");
  const { addMonths } = await import("../lib/billing/rules");
  child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...outer, ...ON, NODE_ENV: "production" } as Any });
  let log = "";
  for (const o of [child.stdout!, child.stderr!]) o.on("data", (d) => (log = (log + d).slice(-3000)));
  let up = false;
  for (let i = 0; i < 480 && !up && child.exitCode === null; i++) (up = await fetch(`${U}/api/health`).then((r) => r.ok, () => false)) || (await sleep(250));
  if (!up) throw new Error(`the server did not start: ${log}`);

  let n = 0;
  const hook = async (type: string, object: object) => {
    const raw = JSON.stringify({ id: `evt_${++n}`, type, created: Math.floor(Date.now() / 1000), data: { object } });
    const r = await fetch(`${U}/api/billing/webhook`, { method: "POST", headers: { "stripe-signature": S.signFor(raw, ON.STRIPE_WEBHOOK_SECRET) }, body: raw });
    if (r.status !== 200) throw new Error(`webhook ${r.status}`);
  };
  const ref = t.tableInternals.billingRef("mem_jo");
  const meta = { ref, kind: "lookplus" };
  const start = Math.floor(Date.now() / 1000);
  const end = Math.floor(Date.parse(addMonths(new Date().toISOString(), 1)) / 1000);
  const inv = (id: string, a: number, b: number, paid: number) => ({ id, customer: "cus_jo", billing_reason: "subscription_cycle", amount_paid: paid, parent: { subscription_details: { subscription: "sub_names", metadata: meta } }, lines: { data: [{ period: { start: a, end: b } }] } });

  const pw = (() => { const q = createRequire(import.meta.url); try { return q("playwright"); } catch { return q(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); } })() as typeof import("playwright");
  browser = await pw.chromium.launch();
  type Page = import("playwright").Page;
  const errors: string[] = [];
  const open = async (k: string, w: number, at = "p=radar&look=1") => {
    const ctx = await browser!.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: "reduce", deviceScaleFactor: 1 });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: X.TOK(k), url: U }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e) => errors.push(`${k} ${w}: ${e.message}`));
    await p.goto(`${U}/?${at}`, { waitUntil: "domcontentloaded" });
    return p;
  };
  const shot = async (p: Page, name: string) => {
    await sleep(500);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(`${name}: nothing runs off the side`, over <= 0, over);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  };
  /** The words as they are seen: what only a screen reader hears is left out, and asked for on its own below. */
  const seen = async (p: Page, at: string) => (await p.locator(at).evaluate((e) => { const c = e.innerText; const hid = [...e.querySelectorAll<HTMLElement>(".sr-only")].map((x) => x.textContent ?? "").filter(Boolean); return hid.reduce((t, h) => t.replace(h, ""), c); })).replace(/\s+/g, " ").trim();
  const list = async (p: Page) => {
    await p.locator("[data-looking=list]").waitFor();
    await sleep(700);
    const x = await seen(p, "[data-looking]");
    check("Visitors says no price", !/\$\s?\d/.test(x), x);
    return x;
  };
  const card = async (p: Page) => (await p.locator("[data-names-plan]").waitFor(), await seen(p, "[data-names-plan]"));
  /** The small line stands under its button. */
  const under = (p: Page) => gold(p).evaluate((e) => { const [a, b] = [...e.children].map((x) => x.getBoundingClientRect()); return b.top >= a.bottom && b.top - a.bottom < 16; });
  const gold = (p: Page) => p.locator("[data-more-names]:visible");

  // Six companies looked at each of them, with three of the month's 75 names left.
  const V = await import("../lib/visitors/store");
  const world = async (k: string, site: boolean) => {
    const key = site ? `v_${k}_made_up_key_0001` : (await V.profilesKey())!;
    if (site) await db.query("INSERT INTO visitor_sites (key, kind, member, host, since, heard) VALUES ($1, 'website', $2, $3, current_date - 20, now()) ON CONFLICT DO NOTHING", [key, `mem_${k}`, HOST]);
    else await db.query("UPDATE visitor_sites SET since = current_date - 40, heard = now() WHERE key = $1", [key]), await db.query("UPDATE visitor_pages SET since = current_date - 40");
    if (site) await db.query("INSERT INTO visitor_built (key, told) VALUES ($1, current_date) ON CONFLICT DO NOTHING", [key]);
    for (let i = 0; i < 6; i++) await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES (current_date - $2::int, $1, $3, $5, 'Sales', $4) ON CONFLICT DO NOTHING", [`zebrano${i}.example`, i, key, site ? ["pricing", "about", "home"][i % 3] : "profile", site ? "" : "gus-gone-made"]);
    if (site) await db.query("INSERT INTO visitor_kinds (day, key, page, n) SELECT current_date - d, $1, x, 1 + (d + length(x)) % 5 FROM generate_series(0, 13) d, unnest(ARRAY['home','pricing','about']) x ON CONFLICT DO NOTHING", [key]);
    const { dayOf, monthOf } = await import("../lib/visitors/core");
    await db.query("INSERT INTO visitor_names (member, company, month, last) SELECT $1, 'used' || i || '.example', $2::date, $3::date FROM generate_series(1, 72) AS i", [`mem_${k}`, monthOf(Date.now()), dayOf(Date.now())]);
  };
  // The tables are made by the first page that needs them.
  await fetch(`${U}/api/visitors/mine`, { headers: { cookie: `rn_table=${X.TOK("jo")}` } }).then((r) => r.text());
  for (let i = 0; i < 60 && !(await db.query("SELECT to_regclass('visitor_built') AS t")).rows[0].t; i++) await sleep(250);
  for (const [k, site] of [["jo", true], ["au", true], ["none", true], ["free", true], ["li", true]] as const) await world(k, site);
  await V.syncProfiles();
  await world("go", false);

  for (const w of [1440, 390]) {
    const p = await open("jo", w);
    const x = await list(p);
    check(`${w}: the 75 are used: one line, one button and a small line with it`, x.includes("You've seen all 75 names this month.") && (await gold(p).count()) === 1 && /^Get Visitors\+ Identify up to 500 companies a month$/.test((await gold(p).innerText()).replace(/\s+/g, " ")), x);
    check(`${w}: the small line is under the button`, await under(p));
    check(`${w}: a screen reader hears "Get Visitors Plus"`, (await p.getByRole("button", { name: "Get Visitors Plus", exact: true }).count()) === 1);
    await shot(p, `01-used-${w}`);
    await p.context().close();
  }
  for (const w of [1440, 390]) {
    const p = await open("go", w);
    const x = await list(p);
    check(`${w}: without a website of their own: the same line and button on the card above the list, said once`, x.split("You've seen all 75 names this month.").length === 2 && (await gold(p).count()) === 1, x);
    check(`${w}: the small line is under the button there too`, await under(p));
    await shot(p, `10-used-profile-${w}`);
    await p.locator("[data-looking-row]").nth(4).click();
    await sleep(500);
    check(`${w}: a company without a name: the line says when, and one button on the screen`, /75 new names on /.test(await p.locator("[data-looking]").innerText()) && (await gold(p).count()) === 1, await p.locator("[data-looking]").innerText());
    await shot(p, `11-used-company-${w}`);
    await p.context().close();
  }
  {
    const p = await open("free", 1440);
    const x = await list(p);
    check("Free: the button is still Pro", !x.includes("Visitors+") && /with Pro/.test(x), x);
    await shot(p, "02-free-1440");
    await p.context().close();
    const q = await open("none", 1440);
    const y = await list(q);
    check("the trial: no button for 500, and the day the next names come", !y.includes("Visitors+") && /75 new names on /.test(y), y);
    await shot(q, "03-trial-1440");
    await q.context().close();
    const a = await open("au", 1440);
    const z = await list(a);
    check("Pro set to end: the same", !z.includes("Visitors+") && /75 new names on /.test(z), z);
    await a.context().close();
  }
  {
    // Bought: their own page again, and it says so once Stripe's news is here.
    const p = await open("jo", 1440);
    const before = await list(p);
    const names = (s: string) => new Set(s.match(/Zebrano [A-Z]\d+ Works/g) ?? []).size;
    await gold(p).getByRole("button").click();
    await p.waitForURL(/\/pay\/cs_1$/);
    const f = sessions.get("cs_1")!;
    check("the button opens Stripe's page for $35 a month, and comes back here", f.get("line_items[0][price_data][unit_amount]") === "3500" && f.get("line_items[0][price_data][product_data][name]") === "Visitors+" && f.get("line_items[0][price_data][product_data][description]") === "Identify up to 500 companies a month in Merlin." && f.get("cancel_url") === `${U}/?p=radar&look=1` && f.get("success_url") === `${U}/?p=radar&look=1&names=1`, [...f]);
    await p.goto(f.get("success_url")!, { waitUntil: "domcontentloaded" });
    await list(p);
    await sleep(1200);
    await hook("checkout.session.completed", { id: "cs_1", mode: "subscription", client_reference_id: ref, metadata: meta, customer: "cus_jo", subscription: "sub_names", payment_status: "paid" });
    subs.sub_names = { id: "sub_names", customer: "cus_jo", status: "active", metadata: meta };
    await p.getByText("You have Visitors+ now.").first().waitFor();
    check("a screen reader hears it as Visitors Plus", (await p.locator("[data-toast-live]").innerText()) === "You have Visitors Plus now.");
    await p.waitForFunction(() => !/A company|You've seen all/.test(document.querySelector("[data-looking]")!.textContent!));
    const x = await list(p);
    check("the companies that waited have their names at once, with no reload", names(before) === 3 && names(x) === 6 && !x.includes("Get Visitors+"), [names(before), names(x), x]);
    check("nothing left in the address", !p.url().includes("names="));
    await shot(p, "04-bought-1440");
    await hook("invoice.paid", inv("in_n1", start, end, 3500));
    await p.context().close();
  }
  const bill = "p=billing";
  for (const w of [1440, 390]) {
    const p = await open("jo", w, bill);
    const x = await card(p);
    check(`${w}: Plan and billing: what they have, the next payment and Cancel`, /^Visitors\+ 500 companies a month\. The next payment is \$35 on \w+ \d+(, \d+)?\. Cancel Visitors\+$/.test(x), x);
    check(`${w}: the row and its button are heard as Visitors Plus`, (await p.getByRole("heading", { name: "Visitors Plus", exact: true }).count()) === 1 && (await p.getByRole("button", { name: "Cancel Visitors Plus", exact: true }).count()) === 1);
    await p.locator("[data-names-plan]").evaluate((e) => e.scrollIntoView({ block: "center" }));
    await shot(p, `05-billing-on-${w}`);
    if (w > 500) {
      await p.locator('[data-plan-card="pro"]').evaluate((e) => e.scrollIntoView({ block: "center" }));
      const cards = await p.locator("[data-plan-card]").evaluateAll((xs) => xs.map((e) => [e.getAttribute("data-plan-card"), (e.textContent!.match(/See \d+ visitors by name a month/) ?? [null])[0]]));
      check("the plan table: 75 on Pro, no number on Ultra", JSON.stringify(cards) === JSON.stringify([["free", null], ["pro", "See 75 visitors by name a month"], ["close", null]]), cards);
      await shot(p, "06-plans-1440");
      await p.getByRole("button", { name: "Cancel Visitors Plus" }).click();
      await p.locator('[data-names-plan="ending"]').waitFor();
      const y = await card(p);
      check("cancelled: it says until when, and can be kept", /^Visitors\+ You keep 500 companies a month until \w+ \d+(, \d+)?\. Keep Visitors\+$/.test(y) && subs.sub_names.cancel_at_period_end === true, y);
      await p.locator("[data-names-plan]").evaluate((e) => e.scrollIntoView({ block: "center" }));
      await shot(p, "07-billing-ending-1440");
      await p.getByRole("button", { name: "Keep Visitors Plus" }).click();
      await p.locator('[data-names-plan="on"]').waitFor();
      check("kept", subs.sub_names.cancel_at_period_end === false);
    }
    await p.context().close();
  }
  {
    // Lin's month is over and its renewal failed.
    const q = await open("li", 1440);
    const y = await list(q);
    check("a payment that failed: back to 75, and the way to put it right", y.includes("Your Visitors+ payment didn't go through.") && new Set(y.match(/Zebrano [A-Z]\d+ Works/g) ?? []).size === 3 && !y.includes("Get Visitors+") && /^Update your card$/.test(await gold(q).innerText()), y);
    await shot(q, "09-looking-failed-1440");
    await q.context().close();
    const p = await open("li", 1440, bill);
    const x = await card(p);
    check("a payment that failed: said on its own row, and Pro's card says nothing of it", /^Visitors\+ The last payment didn't go through\. Update your card Cancel Visitors\+$/.test(x) && (await p.locator("[data-pay-failed]").count()) === 0, x);
    await p.locator("[data-names-plan]").evaluate((e) => e.scrollIntoView({ block: "center" }));
    await shot(p, "08-billing-failed-1440");
    await p.context().close();
  }
  {
    // Gus pays for Pro and has none: Plan and billing sells it, with its price, and Stripe's Back comes back there.
    for (const w of [1440, 390]) {
      const p = await open("go", w, bill);
      const x = await card(p);
      check(`${w}: Plan and billing, Pro without it: the price and one button`, x === "Visitors+ 500 companies a month. $35 a month. Get Visitors+", x);
      await p.locator("[data-names-plan]").evaluate((e) => e.scrollIntoView({ block: "center" }));
      await shot(p, `12-billing-offer-${w}`);
      if (w > 500) {
        const n0 = sessions.size;
        await p.getByRole("button", { name: "Get Visitors Plus", exact: true }).click();
        await p.waitForURL(/\/pay\/cs_\d+$/);
        const f = sessions.get(`cs_${sessions.size}`)!;
        check("it opens Stripe's page, and Back there is Plan and billing", sessions.size === n0 + 1 && f.get("cancel_url") === `${U}/?p=billing` && f.get("success_url") === `${U}/?p=radar&look=1&names=1`, [...f]);
      }
      await p.context().close();
    }
    for (const k of ["free", "none", "au"]) {
      const p = await open(k, 1440, bill);
      await p.locator("[data-plan-card]").first().waitFor({ timeout: 8000 }).catch(() => {});
      await sleep(500);
      check(`${k}: not sold on Plan and billing to a member who can't get it`, (await p.locator("[data-names-plan]").count()) === 0);
      await p.context().close();
    }
  }
  check("no page threw", !errors.length, errors);
} catch (e) {
  failed++;
  console.log("FAIL the run threw", e);
} finally {
  await browser?.close().catch(() => {});
  child?.kill();
  await db.end().catch(() => {});
  await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
  await adminDb.end().catch(() => {});
  fake.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
