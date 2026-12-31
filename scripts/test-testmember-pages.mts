/**
 * A test member the owner makes, in a real browser on the built app, with every switch the live site has at "owner": the new Pipeline and
 * Money (lib/ownerFirst.ts), their start pages, the new Home, the shorter set-up and the first day. Made from Admin, signed in by the link, then
 * walked: set-up, the first day, Home, Pipeline's start page, a deal, the board, Money's start page, a client. Another admin's test member has
 * today's. Everyone here is made up.
 *
 *   npm run build && TESTMEMBER_PORT=4935 npx tsx scripts/test-testmember-pages.mts     (SHOT=<folder> keeps pictures)
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import { findPlaywright } from "./perf-pages.mts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const PORT = Number(process.env.TESTMEMBER_PORT ?? 0);
const SHOT = process.env.SHOT;
/** The build to run: this one, or another folder's, for a picture of how it was. */
const ROOT = process.env.TESTMEMBER_ROOT ?? path.join(import.meta.dirname, "..");
const pw = PORT ? findPlaywright() : null;
if (!pw) {
  console.log("SKIP the pages: TESTMEMBER_PORT is not set, or no browser");
  process.exit(0);
}
const dir = mkdtempSync(path.join(tmpdir(), "rn-testmember-"));
writeWorld(dir);
const file = path.join(dir, "intel.json");
const base = `http://localhost:${PORT}`;
const mail = (id: string) => [...JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")).members, ...(JSON.parse(readFileSync(file, "utf8")).members ?? [])].find((m: Any) => m.id === id).email as string;
const OWNER_FIRST = Object.fromEntries(["RN_PIPE2", "RN_MONEY", "RN_BI", "RN_PIPE_START", "RN_HOME4", "RN_LOOK5", "RN_SETUP3", "RN_FIRSTDAY", "RN_SESSION", "RN_MONEY_BUILD", "RN_GDRIVE", "RN_MSG2"].map((k) => [k, "owner"]));
const env: Any = { ...process.env, ...worldEnv(dir, base), RN_UI2: "on", RN_COMM3: "1", RN_WARM2: "1", RN_LOOK2: "1", RN_LOOK_HOME: "1", RN_CRYSTAL_MENU: "1", RN_JOBS: "0", ...OWNER_FIRST, RN_ADMIN_EMAILS: `${mail(ID.LONG)},${mail(ID.CALM)}` };
for (const k of [...WORLD_UNSET, "RN_HOME3", "RN_PROPOSALS", "RN_MONEY_SOW"]) delete env[k];
const sv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
const br = await pw.chromium.launch();
const errors: string[] = [];
const shot = async (p: Any, name: string) => SHOT && (await p.waitForTimeout(900), await p.screenshot({ path: path.join(SHOT, `${name}.png`) }));
const post = async (token: string, url: string, body: unknown) => (await fetch(base + url, { method: "POST", headers: { "content-type": "application/json", origin: base, cookie: `rn_table=${token}` }, body: JSON.stringify(body) })).json() as Promise<Any>;
const read = async (token: string, url: string) => ((r) => r.json().catch(() => null).then((body: Any) => ({ status: r.status, body })))(await fetch(base + url, { headers: { cookie: `rn_table=${token}` } }));

try {
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, 400));
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
  }
  /** Made in Admin, and signed in by their one-time link, in a browser of their own. */
  const test = async (admin: string, plan: string) => {
    const made = await post(admin, "/api/admin/test-members", { op: "create", plan });
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, timezoneId: "America/New_York", reducedMotion: "reduce" });
    await ctx.route((x: URL) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r: Any) => r.abort());
    await ctx.addInitScript("globalThis.__name = (f) => f");
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e: Any) => errors.push(String(e).slice(0, 200)));
    await p.goto(made.link, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(2500);
    return { p, ctx, name: made.member.name as string, token: async () => (await ctx.cookies(base)).find((c: Any) => c.name === "rn_table")?.value as string };
  };
  const BEFORE = !!process.env.TESTMEMBER_ROOT;
  /** Past set-up with no company added, as who puts set-up off is. */
  const bare = async (admin: string) => {
    const t = await test(admin, "pro");
    const token = await t.token();
    await post(token, "/api/table", { action: { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["11\u201350", "51\u2013200"], countries: ["United States"], businessModel: ["B2B"] }, setupLater: true } });
    return { ...t, tok: token };
  };
  const side = (p: Any, name: string) => p.locator("nav button:visible, nav a:visible", { hasText: new RegExp(`^${name}`) }).first().click();
  const menu = (p: Any): Promise<string[]> => p.locator("nav button:visible, nav a:visible").allInnerTexts();
  const flags = async (token: string) => {
    const [pipe, money, aim, me] = [await read(token, "/api/table?pipeline=1"), await read(token, "/api/money"), await read(token, "/api/money/aim"), await read(token, "/api/table")];
    return { pipe2: !!pipe.body.pipe2, bi: !!pipe.body.bi, money: money.status, aim: aim.status, start: !!me.body.me.pipeStart, build: /"build":true/.test(JSON.stringify(money.body)), drive: !!me.body.me.gdrive, msg2: !!me.body.me.msg2 };
  };
  /** What is saved of the owner's own deals and clients. Read from the file, so it is what every page would read. */
  const ownersPart = (st: Any) => ({ pipeline: (st.pipeline ?? []).filter?.((e: Any) => (e.by ?? e.memberId) === ID.LONG) ?? st.pipeline?.[ID.LONG] ?? null, money: st.money?.[ID.LONG] ?? null });
  const ownerBefore = JSON.stringify(ownersPart(JSON.parse(readFileSync(file, "utf8"))));
  /** The top bar's name for the page. */
  const bar = (p: Any): Promise<string> => p.locator('.m-crumb [aria-current="page"]').first().innerText();
  const HILL = '[data-start="deals"]';
  const MONEY = '[data-start="money"]';

  console.log("\n1. A test member of the owner's, past set-up with no company");
  const b = await bare(TOK.LONG);
  if (BEFORE) {
    await b.p.goto(`${base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    await b.p.waitForTimeout(4000);
    await shot(b.p, "before-pipeline");
    console.log((await menu(b.p)).join(" | "), await flags(b.tok));
    await b.p.goto(`${base}/?p=money`, { waitUntil: "domcontentloaded" });
    await b.p.waitForTimeout(3000);
    await shot(b.p, "before-money");
  } else {
    const f = await flags(b.tok);
    check("the new Pipeline, Money and their start pages; no Drive, no build with Claude, not the new Messages", JSON.stringify(f) === JSON.stringify({ pipe2: true, bi: true, money: 200, aim: 200, start: true, build: false, drive: false, msg2: false }), f);
    await b.p.goto(`${base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    await b.p.locator(`${HILL} [data-pick-add]`).first().waitFor();
    const m = await menu(b.p);
    check("the side menu has Deals and Money", m.some((x) => /^Deals/.test(x)) && m.some((x) => /^Money/.test(x)), m);
    await shot(b.p, "after-pipeline-start");
    await b.p.locator(`${HILL} [data-start-add]`).click();
    const box = b.p.locator(".pl2-drawer");
    await box.waitFor();
    await box.locator("input").first().fill("cobalt");
    await b.p.getByRole("option").first().click();
    await b.p.waitForTimeout(1200);
    await box.locator("#pl2-aval").fill("8000");
    await shot(b.p, "after-add-deal");
    await box.locator(".pl2-dr-foot button").last().click();
    await box.waitFor({ state: "detached" });
    await b.p.locator(".bi-page").first().waitFor();
    check("Add a deal: the start page gives way to the board", (await b.p.locator(HILL).count()) === 0 && /Cobalt Robotics/.test(await b.p.locator(".bi-page").first().innerText()));
    check("...and says so", await b.p.getByText(/^Added to your Pipeline\./).first().waitFor({ timeout: 4000 }).then(() => true, () => false));
    check("the top bar says Deals", (await bar(b.p)) === "Deals", await bar(b.p));
    await shot(b.p, "after-pipeline-board");
    await side(b.p, "Money");
    await b.p.locator(MONEY).waitFor();
    check("Money opens on its start page, with no word about Claude or Drive", !/Claude|ChatGPT|Google Drive/.test(await b.p.locator(MONEY).innerText()), await b.p.locator(MONEY).innerText());
    check("the top bar says Money", (await bar(b.p)) === "Money", await bar(b.p));
    await shot(b.p, "after-money-start");
    await b.p.locator(`${MONEY} [data-money-go="client"]`).click();
    await b.p.waitForTimeout(1500);
    await shot(b.p, "after-money-client-form");
    const field = b.p.locator("main input:visible").first();
    await field.fill("Mapleton Cloud");
    await b.p.waitForTimeout(900);
    await ((await b.p.getByRole("option").count()) ? b.p.getByRole("option").first().click() : field.press("Enter"));
    await b.p.waitForTimeout(1500);
    await shot(b.p, "after-money-client-price");
    await b.p.locator("main button", { hasText: "Add price" }).first().click();
    await b.p.waitForTimeout(1500);
    await b.p.locator("main input:visible").first().fill("8500");
    await b.p.getByRole("button", { name: "Month to month" }).click();
    await shot(b.p, "after-money-client-price");
    await b.p.getByRole("button", { name: "Show my money" }).click();
    await b.p.locator(".bi-page h1").first().waitFor();
    check("...and says what it pays", await b.p.getByText("Saved. $8,500 a month starting this month.").first().waitFor({ timeout: 4000 }).then(() => true, () => false));
    await b.p.waitForTimeout(1200);
    const year: string = await b.p.locator("main").innerText();
    check("Add a client: Money shows their year, with the client and what it pays", (await b.p.locator(MONEY).count()) === 0 && /Mapleton Cloud/.test(year) && /8,500/.test(year), year.slice(0, 700));
    await shot(b.p, "after-money");
    await b.p.reload({ waitUntil: "domcontentloaded" });
    await b.p.locator(".bi-page h1").first().waitFor();
    await side(b.p, "Money");
    await b.p.waitForTimeout(1500);
    const later: string = await b.p.locator("main").innerText();
    check("...and still does after a reload", (await b.p.locator(MONEY).count()) === 0 && /Mapleton Cloud/.test(later), [b.p.url(), later.slice(0, 500)]);

    console.log("\n2. A test member of the owner's, through set-up");
    const t = await test(TOK.LONG, "pro");
    const { p } = t;
    const tap = async (name: string) => (await p.locator("main").getByRole("button", { name, exact: true }).first().click(), await p.waitForTimeout(800));
    await tap("Sales");
    await p.locator("main input:visible").first().fill("halcyon");
    await p.waitForTimeout(900);
    await p.getByRole("option").first().click();
    await tap("Use these");
    await tap("Add all 3");
    await p.getByText("companies in your pipeline").first().waitFor();
    const home = await p.locator("main").innerText();
    check("set-up ends on Home, with 3 companies in the pipeline", /3 companies in your pipeline\./.test(home) && /Read the note/.test(home), home.slice(0, 500));
    await shot(p, "after-home");
    const tok = await t.token();
    const me = (await read(tok, "/api/table")).body.me;
    check("the shorter set-up is done, as it is for the owner", me.onboarded === true && me.setup3 === "done", { onboarded: me.onboarded, setup3: me.setup3 });
    await side(p, "Pipeline");
    await p.locator(".bi-page").first().waitFor();
    const page: string = await p.locator(".bi-page").first().innerText();
    check("Pipeline opens on their board with those 3", (await p.locator(HILL).count()) === 0 && ["Northwind Labs", "Brightline Health", "Fernhill Data"].every((n) => page.includes(n)), page.slice(0, 500));
    await shot(p, "after-setup-board");
    await side(p, "Money");
    await p.locator(MONEY).waitFor();
    check("Money opens on its start page", true);

    console.log("\n3. One on Free, through set-up");
    const fr = await test(TOK.LONG, "free");
    const tapFree = async (name: RegExp) => (await fr.p.locator("main").getByRole("button", { name }).first().click(), await fr.p.waitForTimeout(800));
    await tapFree(/^Sales$/);
    await fr.p.locator("main input:visible").first().fill("halcyon");
    await fr.p.waitForTimeout(900);
    await fr.p.getByRole("option").first().click();
    await tapFree(/^Use these$/);
    await tapFree(/^Unlock company/);
    await tapFree(/^Go to Home$/);
    await fr.p.getByText("Your path to your first client.").waitFor();
    await shot(fr.p, "after-free-home");
    await side(fr.p, "Pipeline");
    await fr.p.locator(".bi-page").first().waitFor();
    check("Pipeline opens on their board, with the company they unlocked", (await fr.p.locator(HILL).count()) === 0 && /Brightline Health/.test(await fr.p.locator(".bi-page").first().innerText()));
    await side(fr.p, "Money");
    await fr.p.locator(MONEY).waitFor();
    check("Money opens on its start page", true);

    console.log("\n4. Nobody else");
    const none = { pipe2: false, bi: false, money: 404, aim: 404, start: false, build: false, drive: false, msg2: false };
    const other = await bare(TOK.CALM);
    check("another admin's test member has today's Pipeline and no Money", JSON.stringify(await flags(other.tok)) === JSON.stringify(none), await flags(other.tok));
    await other.p.goto(`${base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    await other.p.getByText("Add a deal").first().waitFor();
    const m2 = await menu(other.p);
    check("...and their top bar says Pipeline", (await bar(other.p)) === "Pipeline", await bar(other.p));
    check("...and their menu says neither Deals nor Money", !m2.some((x) => /^(Deals|Money)/.test(x)), m2);
    check("the other admin and a member have today's", JSON.stringify([await flags(TOK.CALM), await flags(TOK.FREE)]) === JSON.stringify([none, none]));
    const mine = await flags(TOK.LONG);
    check("the owner has all of it", mine.pipe2 && mine.bi && mine.money === 200 && mine.start && mine.build, mine);
    const saved = JSON.parse(readFileSync(file, "utf8"));
    check("nothing a test member added is in the owner's Pipeline or Money", JSON.stringify(ownersPart(saved)) === ownerBefore && /Mapleton Cloud/.test(JSON.stringify(saved)), ownersPart(saved));
  }
  check("no page broke", errors.length === 0, errors);
} finally {
  await br.close();
  const gone = new Promise((r) => sv.once("exit", r));
  sv.kill("SIGTERM");
  await gone;
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
