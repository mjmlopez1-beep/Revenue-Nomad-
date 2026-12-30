/**
 * The shorter set-up in a real browser, on the built app (RN_SETUP3=1; owner, Dec 30, 2026): what you do, your best client or
 * who you sell to, your first companies. At 1440, 1280 and 390 for Free, the trial and Pro, each tap counted. Made-up data.
 *
 *   npx next build && npx tsx scripts/test-setup3-walk.mts       (PORT, 4300; SHOT=<folder> keeps a picture of each screen)
 *
 *  1. The trial: 5 taps and 1 field to 3 companies in the pipeline, no credit spent.
 *  2. Free: today's one company is added, the others are described and never named, no credit spent.
 *  3. Pro: "Pick my own", Not now and Undo, a reload on the last screen, then Home. The list is kept as picked.
 *  4. A seat found under their name is theirs only from the screen that lists it, and "Hide my name" is saved first.
 *  5. The old set-up half done carries over; who finished the old one never sees this one.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Page } from "playwright";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { findPlaywright } from "./perf-pages.mts";

const PORT = Number(process.env.PORT ?? 4300);
const SHOT = process.env.SHOT;
const WIDTHS = (process.env.W ?? "1440,1280,390").split(",").map(Number);
let ok = 0;
let bad = 0;
const check = (name: string, pass: boolean, got?: unknown) => {
  if (pass) (ok++, console.log(`PASS ${name}`));
  else (bad++, console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got)?.slice(0, 700)));
};
const pw = findPlaywright();
if (!pw) {
  console.log("SKIP test-setup3-walk: no browser here");
  process.exit(0);
}
const browser = await pw.chromium.launch();
/** Members with set-up still to do. LONG finished the old one. */
const FRESH: Who[] = ["TRIAL", "FREE", "NEW", "DAY1", "CAL", "AWAY", "CALM"];
const FOUND = "tok-setup3-found-0001";
/** LOW: Free, 2 credits left. LINK and PUT: on Pro; one opens a link, one put set-up off before. DROP: Free, their first unlock fails.
 *  On Pro: WAIT, Merlin never answers. TWO goes on in another browser. MAIL buys the email. */
const MORE = { LOW: "tok-setup3-low-00001", LINK: "tok-setup3-link-0001", PUT: "tok-setup3-put-00001", DROP: "tok-setup3-drop-0001", WAIT: "tok-setup3-wait-0001", TWO: "tok-setup3-two-00001", MAIL: "tok-setup3-mail-0001" } as const;
type Any = Who | "FOUND" | keyof typeof MORE;
const tokOf = (k: Any) => (k === "FOUND" ? FOUND : k in MORE ? MORE[k as keyof typeof MORE] : TOK[k as Who]);

for (const w of WIDTHS) {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-setup3w-"));
  writeWorld(dir);
  const file = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(file, "utf8"));
  for (const k of FRESH) {
    delete s.profiles[ID[k]];
    delete s.pipeline[ID[k]];
  }
  // The trial has not begun: it starts as set-up saves, before the companies are asked for.
  delete s.billing.members[ID.TRIAL];
  // Vera joined since the asking began: a seat on file is under Vera's name, and Vera is proven to be that person.
  const at = new Date(Date.now() - 86_400_000).toISOString();
  s.members = [...(s.members ?? []), { id: "mem_s3found", name: "Vera Trannmade", email: "vera.s3@example.com", token: FOUND, at, proven: true, asks: true, referredBy: ID.LONG }];
  s.seatAsk = { mem_s3found: { proofs: [{ seats: ["e_lpfoundone"], how: "admin", at }] } };
  s.billing.members.mem_s3found = s.billing.members[ID.CALM];
  for (const [k, token] of Object.entries(MORE)) {
    const id = `mem_s3${k.toLowerCase()}`;
    s.members.push({ id, name: `${{ LOW: "Lou", LINK: "Lin", PUT: "Pat", DROP: "Dee", WAIT: "Wyn", TWO: "Tess", MAIL: "Max" }[k]} Loopmade`, email: `${k.toLowerCase()}.s3@example.com`, title: "Fractional VP Sales", token, at });
    s.billing.members[id] = s.billing.members[k === "LOW" || k === "DROP" ? ID.FREE : ID.NEW];
  }
  s.ledger.push({ memberId: "mem_s3low", delta: -23, reason: "adjust", ref: "made-up", at });
  s.profiles.mem_s3put = { onboarded: true, setupLater: at };
  writeFileSync(file, JSON.stringify(s));
  const seedFile = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  seed.engagements.push({ id: "e_lpfoundone", companyId: "c_lpporthaven", verified: false, fields: { source: "Research", operator: "Vera Trannmade", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2023-02", end: "2024-01" } });
  for (const c of seed.contacts) if (c.id === "p_tom" || c.id === "p_ivo") c.fields.email = `${c.fields.name.split(" ")[0].toLowerCase()}@made-up.example`;
  writeFileSync(seedFile, JSON.stringify(seed));
  const base = `http://localhost:${PORT}`;
  const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(dir, base), RN_SETUP3: "1" };
  for (const k of WORLD_UNSET) delete env[k];
  const sv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  sv.stdout.on("data", (d) => (log += d));
  sv.stderr.on("data", (d) => (log += d));
  const kill = () => sv.kill("SIGTERM");
  process.on("exit", kill);
  let up = false;
  for (let i = 0; i < 160 && !up && sv.exitCode === null; i++) {
    await new Promise((r) => setTimeout(r, 400));
    up = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
  }
  if (!up) throw new Error(log.slice(-1500));

  const me = async (k: Any) => ((await fetch(`${base}/api/table`, { headers: { cookie: `rn_table=${tokOf(k)}` } }).then((r) => r.json())) as { me: Record<string, any> }).me;
  const open = async (k: Any, kept?: unknown, to = "") => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, timezoneId: "America/New_York", reducedMotion: "reduce", ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: tokOf(k), url: base }]);
    await ctx.addInitScript("window.__name = (f) => f;");
    if (kept) await ctx.addInitScript((v) => void (sessionStorage.getItem("s3") || (sessionStorage.setItem("s3", "1"), localStorage.setItem("tp_auto", v))), JSON.stringify(kept));
    await ctx.route((x) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r) => r.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(25_000);
    const posts: any[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/api\/(table|pipeline)/.test(r.url())) try { posts.push(JSON.parse(r.postData() ?? "{}")); } catch {}
    });
    await page.goto(base + to, { waitUntil: "domcontentloaded" });
    let taps = 0;
    const tap = async (name: string | RegExp, exact = true) => {
      taps++;
      await page.locator("main").getByRole("button", { name, exact }).first().click();
    };
    const at = (step: string) => page.locator(`[data-s3=${step}]`).waitFor().then(() => true, () => false);
    const shot = async (n: string) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${w} ${n}: nothing runs off the side`, wide <= 0, wide);
      if (SHOT) (await page.waitForTimeout(500), await page.screenshot({ path: path.join(SHOT, `${n}-${w}.png`), fullPage: true }));
    };
    return { page, posts, tap, at, shot, taps: () => taps, text: () => page.evaluate(() => (document.querySelector("main") ?? document.body).innerText) };
  };
  type Tab = Awaited<ReturnType<typeof open>>;
  const type = async (t: Tab, name: string) => {
    await t.page.locator(".s3 input[type=text], .s3 input[role=combobox], .s3 input:not([type=checkbox])").first().fill(name);
    await t.page.getByRole("option").first().waitFor();
    await t.page.waitForTimeout(700);
    await t.page.getByRole("option").first().click();
    await t.page.locator("[aria-label='Merlin suggests']").waitFor();
  };
  /** The header has no way past set-up, and the account menu is still there. */
  const held = async (t: Tab, n: string) => {
    check(`${w} ${n}: no way past it, and the account menu stays`, (await t.page.locator(".as-later").count()) === 0 && !/Not now/.test(await t.text()) && (await t.page.locator(".as [aria-haspopup]").count()) > 0, await t.page.locator(".as-later").count());
  };
  const gone = (t: Tab) => t.page.locator("[data-s3]").waitFor({ state: "detached" });
  const rows = (t: Tab) => t.page.locator(".s3-three[data-n] .s3-rows li b").allInnerTexts();
  const run = async (n: string, f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      check(`${w} ${n}: walked to the end`, false, String(e).slice(0, 500));
    }
  };

  await run("trial", async () => {
    const was = (await me("TRIAL")).credits;
    const t = await open("TRIAL");
    check(`${w} trial: starts on What do you do`, await t.at("do"));
    const { FUNCTIONS } = await import("../lib/tableFields");
    check(`${w} every function on the platform has its button`, (await t.page.locator(".s3-fns button").count()) === FUNCTIONS.length);
    await t.page.waitForTimeout(1500);
    await held(t, "What do you do");
    await t.shot("a1-do");
    await t.tap("Sales");
    check(`${w} trial: one tap goes on`, await t.at("client"));
    await held(t, "your best client");
    await t.shot("a2-client-empty");
    await type(t, "halcyon");
    await t.page.waitForTimeout(1200);
    await t.shot("a2-client");
    // Closed here and opened in another browser: what they gave is there.
    check(`${w} what they gave so far is kept on Merlin`, t.posts.some((p) => p.action?.type === "onboardDraft" && p.action.draft?.function === "Sales"), t.posts.map((p) => p.action?.type));
    check(`${w} no "ideal client" on the screen`, !/ideal client/i.test(await t.text()));
    check(`${w} trial: says it starts here`, /Starts your \d+-day trial\. No card\./.test(await t.text()));
    await t.tap("Use these");
    check(`${w} trial: the companies next`, await t.at("three"));
    await t.page.locator(".s3-three[data-n]").waitFor();
    await held(t, "your companies");
    await t.shot("a3-trial");
    const r = await rows(t);
    check(`${w} trial: 3 companies, named`, r.length === 3 && r.every((x) => !/^(A|An) .*company/.test(x)), r);
    await t.tap("Add all 3");
    await t.page.locator("[data-email=ask]").waitFor();
    await t.shot("b1-email");
    const ask = await t.text();
    check(`${w} trial: one person who can hire, the price in the button, no address`, /(Tom Marshmade|Ivo Brandmade) can hire at (Northwind Labs|Brightline Health)\./.test(ask) && /Unlock email\s*3 credits/.test(ask) && !ask.includes("@"), ask.slice(0, 400));
    check(`${w} trial: 3 buttons, 1 field and 1 pick to 3 companies`, t.taps() === 3, t.taps());
    check(`${w} trial: no credit went for the companies`, (await me("TRIAL")).credits >= was);
    // The tab closed here comes back here.
    const two = await t.page.context().newPage();
    await two.goto(base, { waitUntil: "domcontentloaded" });
    check(`${w} trial: a closed tab comes back to the email`, await two.locator("[data-email=ask]").waitFor().then(() => true, () => false));
    await two.close();
    await t.page.getByRole("button", { name: /^Unlock email/ }).dblclick();
    await t.page.locator("[data-email=open]").waitFor().catch(async (e) => {
      throw new Error(`${(await t.text()).slice(0, 300)} ${JSON.stringify(t.posts.slice(-2))} ${e}`);
    });
    await t.shot("b2-email-open");
    const got = await t.text();
    check(`${w} trial: the email, what it took and what is left`, /@made-up\.example/.test(got) && /You used 3 credits\./.test(got) && new RegExp(`${was - 3} left\\.`).test(got) && (await me("TRIAL")).credits === was - 3, got.slice(0, 500));
    await t.tap("Go to Home");
    await gone(t);
    await t.page.waitForTimeout(2500);
    if (SHOT) await t.page.screenshot({ path: path.join(SHOT, `a4-home-trial-${w}.png`) });
    const now = await me("TRIAL");
    check(`${w} trial: set-up is done`, now.onboarded && now.setup3 === "done", now.setup3);
    const add = t.posts.filter((p) => (p.action ?? p).type === "pipeline.add");
    check(`${w} trial: 3 go to the pipeline in one go`, add.length === 1 && (add[0].action ?? add[0]).companyIds.length === 3, add);
    check(`${w} trial: every open is asked for as free`, t.posts.filter((p) => p.action?.type === "unlock" && p.action.entity === "company").every((p) => p.action.free === true));
    await t.page.context().close();
  });

  await run("free", async () => {
    const was = (await me("FREE")).credits;
    const t = await open("FREE");
    await t.at("do");
    await t.tap("Sales");
    await t.at("client");
    await type(t, "halcyon");
    await t.tap("Use these");
    await t.page.locator(".s3-three[data-n]").waitFor();
    await t.page.waitForTimeout(500);
    await t.shot("a3-free");
    const text = await t.text();
    check(`${w} free: no company is named`, !/Northwind|Brightline|Cobalt|Fernhill|Mapleton/.test(text), text.slice(0, 500));
    check(`${w} free: Unlock company, with its price inside, and nothing else about credits`, /Unlock company\s*3 credits/.test(text) && (text.match(/credit/g) ?? []).length === 1 && !/Free opens|Pro /.test(text), text.slice(0, 600));
    const marked = await t.page.locator(".s3-rows li").evaluateAll((l) => l.map((x) => x.hasAttribute("data-next")));
    check(`${w} free: the company the button opens is marked, and only that one`, marked.join() === "true,false,false", marked);
    check(`${w} free: a title reads the same way in every line`, !/hiring an? Fractional/.test(text) && /hiring a fractional/.test(text), text.slice(0, 400));
    await held(t, "Free's companies");
    await t.page.getByRole("button", { name: /^Unlock company/ }).dblclick();
    await t.page.locator("[data-opened]").waitFor();
    await t.shot("b3-free-open");
    const now = await me("FREE");
    const got = await t.text();
    check(`${w} free: 3 credits, once`, now.credits === was - 3, { was, now: now.credits });
    check(`${w} free: its name, then what it took and what is left`, /You opened (Northwind Labs|Brightline Health|Cobalt Robotics|Fernhill Data|Mapleton Cloud)\./.test(got) && /You used 3 credits\./.test(got) && new RegExp(`${was - 3} left\\. Share a fact to earn more\\.`).test(got) && /Added to Target/.test(got), got.slice(0, 600));
    const two = await t.page.context().newPage();
    await two.goto(base, { waitUntil: "domcontentloaded" });
    check(`${w} free: a closed tab comes back to what they opened`, await two.locator("[data-opened]").waitFor().then(() => true, () => false));
    await two.close();
    await t.tap("Go to Home");
    await gone(t);
    await t.page.waitForTimeout(1500);
    await t.page.reload({ waitUntil: "domcontentloaded" });
    await t.page.waitForTimeout(2500);
    check(`${w} free: set-up stays closed after`, (await t.page.locator("[data-s3]").count()) === 0 && (await me("FREE")).credits === was - 3);
    await t.page.context().close();
  });
  const toThree = async (t: Tab) => {
    await t.at("do");
    await t.tap("Sales");
    await t.at("client");
    await type(t, "halcyon");
    await t.tap("Use these");
    await t.page.locator(".s3-three[data-n]").waitFor();
    await t.page.waitForTimeout(500);
  };
  await run("too few credits", async () => {
    const t = await open("LOW");
    await toThree(t);
    await t.shot("b4-short");
    const text = await t.text();
    check(`${w} too few: says so, and Home is the button`, /This company costs 3 credits\. You have 2\./.test(text) && !/Unlock company/.test(text), text.slice(0, 600));
    // Nothing fits, and Merlin can't be reached: each has a way on, and a way to go on from there.
    const at3 = /firstPicks=1/;
    await t.page.route(at3, (r) => r.fulfill({ json: { picks: [] } }));
    await t.page.reload({ waitUntil: "domcontentloaded" });
    await t.page.locator(".s3-three[data-n='0']").waitFor();
    await t.shot("b6-none");
    check(`${w} nothing fits: a new choice, or Home`, (await t.page.getByRole("button", { name: "Change who you sell to" }).isVisible()) && (await t.page.getByRole("button", { name: "Go to Home" }).isVisible()));
    await t.page.unroute(at3);
    await t.page.route(at3, (r) => r.abort());
    await t.page.reload({ waitUntil: "domcontentloaded" });
    await t.page.getByRole("button", { name: "Try again" }).waitFor();
    check(`${w} not reached: Try again, or Home`, await t.page.getByRole("button", { name: "Go to Home" }).isVisible());
    await t.page.unroute(at3);
    await t.tap("Try again");
    await t.page.locator(".s3-three[data-n]").waitFor();
    await t.tap("Go to Home");
    await gone(t);
    check(`${w} too few: nothing was charged or asked for`, (await me("LOW")).credits === 2 && !t.posts.some((p) => p.action?.type === "unlock"));
    await t.page.context().close();
  });
  await run("an unlock that fails", async () => {
    const t = await open("DROP");
    await toThree(t);
    const was = (await me("DROP")).credits;
    const stop = (r: any) => (r.request().method() === "POST" ? r.abort() : r.continue());
    await t.page.route(/\/api\/table/, stop);
    await t.page.getByRole("button", { name: /^Unlock company/ }).click();
    await t.page.locator(".s3 .as-warn").waitFor();
    await t.shot("b5-failed");
    check(`${w} failed: the button is still there, and so is a way on`, (await t.page.getByRole("button", { name: /^Unlock company/ }).isEnabled()) && (await t.page.getByRole("button", { name: "Go to Home" }).isVisible()));
    check(`${w} failed: nothing was charged`, (await me("DROP")).credits === was);
    await t.page.unroute(/\/api\/table/, stop);
    await t.page.getByRole("button", { name: /^Unlock company/ }).click();
    await t.page.locator("[data-opened='3']").waitFor();
    check(`${w} failed: the next tap opens it, for one charge`, (await me("DROP")).credits === was - 3);
    await t.page.context().close();
  });
  await run("nothing comes back", async () => {
    const t = await open("WAIT");
    await t.at("do");
    // The whole table never arrives: the first two steps let them put set-up off after 12 seconds.
    const table = /\/api\/table\?compact=/;
    const never = () => {};
    await t.page.route(table, never);
    await t.page.reload({ waitUntil: "domcontentloaded" });
    await t.at("do");
    await t.page.waitForTimeout(3000);
    const early = await t.page.locator(".as-later").count();
    const later = () => t.page.locator(".as-later").waitFor({ timeout: 14_000 }).then(() => true, () => false);
    check(`${w} waiting, step 1: Not now after 12 seconds, not before`, !early && (await later()), { early });
    await t.shot("c1-wait-do");
    await t.tap("Sales");
    await t.at("client");
    check(`${w} waiting, step 2: Not now is there too`, await later());
    await t.shot("c2-wait-client");
    await t.page.locator(".as-later").click();
    await gone(t);
    check(`${w} waiting: it opens Home, and set-up is still theirs to do`, (await me("WAIT")).setup3 === "new");
    await t.page.unroute(table, never);
    // The last step: the companies never come.
    const three = /firstPicks=1/;
    const kept: any[] = [];
    const hold = (r: any) => void kept.push(r);
    await t.page.route(three, hold);
    await t.page.goto(`${base}/?setup=1`, { waitUntil: "domcontentloaded" });
    if (await t.page.locator("[data-s3=do]").waitFor({ timeout: 4000 }).then(() => true, () => false)) await t.tap("Sales");
    await t.at("client");
    await type(t, "halcyon");
    await t.tap("Use these");
    await t.at("three");
    await t.page.waitForTimeout(3000);
    const go = t.page.locator("main").getByRole("button", { name: "Go to Home", exact: true });
    const soon = await go.count();
    check(`${w} waiting, step 3: Go to Home after 12 seconds, not before`, !soon && (await go.waitFor({ timeout: 14_000 }).then(() => true, () => false)), { soon });
    await t.shot("c3-wait-three");
    await t.page.unroute(three, hold);
    for (const r of kept.splice(0)) await r.continue().catch(() => {});
    check(`${w} waiting, step 3: companies that come late still show`, await t.page.locator(".s3-three[data-n='3']").waitFor().then(() => true, () => false));
    await t.page.route(three, hold);
    await t.page.reload({ waitUntil: "domcontentloaded" });
    await t.at("three");
    await go.click();
    await gone(t);
    check(`${w} waiting, step 3: it opens Home`, (await me("WAIT")).setup3 === "done");
    await t.page.context().close();
  });
  await run("another browser", async () => {
    const was = (await me("TWO")).credits;
    const a = await open("TWO");
    await a.at("do");
    await a.tap("Sales");
    await a.at("client");
    await type(a, "halcyon");
    await a.page.waitForTimeout(2500);
    await a.page.context().close();
    const b = await open("TWO");
    check(`${w} another browser: goes on at the clients`, await b.at("client"));
    check(`${w} another browser: the client they gave is there`, await b.page.locator(".s3-cos li", { hasText: /halcyon/i }).waitFor().then(() => true, () => false), (await b.text()).slice(0, 300));
    await b.shot("d1-other-client");
    await b.tap("Use these");
    await b.page.locator(".s3-three[data-n]").waitFor();
    await b.page.context().close();
    // Everything they gave is saved by the last step: a third browser opens Home.
    const c = await open("TWO");
    await c.page.locator("[data-day-head], .u3-wrap").first().waitFor();
    await c.page.waitForTimeout(2000);
    const m = await me("TWO");
    check(`${w} another browser, step 3: Home opens, with their answers saved`, (await c.page.locator("[data-s3]").count()) === 0 && m.setup3 === "done" && m.function === "Sales" && !!m.icp, { s: m.setup3, f: m.function });
    check(`${w} another browser: nothing was charged`, m.credits >= was, { was, now: m.credits });
    await c.page.context().close();
  });
  await run("pro, the email", async () => {
    const t = await open("MAIL");
    await toThree(t);
    const was = (await me("MAIL")).credits;
    await t.tap("Add all 3");
    await t.page.locator("[data-email=ask]").waitFor();
    await t.shot("d2-pro-email");
    const ask = await t.text();
    check(`${w} pro email: who can hire, the price in the button, no address`, /can hire at (Northwind Labs|Brightline Health)\./.test(ask) && /Unlock email\s*3 credits/.test(ask) && !ask.includes("@"), ask.slice(0, 400));
    await t.page.getByRole("button", { name: /^Unlock email/ }).dblclick();
    await t.page.locator("[data-email=open]").waitFor();
    await t.shot("d3-pro-email-open");
    const got = await t.text();
    check(`${w} pro email: the email, 3 credits once, and what is left`, /@made-up\.example/.test(got) && /You used 3 credits\./.test(got) && got.includes(`${was - 3} left.`) && (await me("MAIL")).credits === was - 3, got.slice(0, 400));
    await t.tap("Go to Home");
    await gone(t);
    check(`${w} pro email: Home opens`, (await me("MAIL")).setup3 === "done");
    await t.page.context().close();
  });
  await run("who is not held", async () => {
    const t = await open("LINK", undefined, "/?v=companies");
    await t.at("do");
    check(`${w} a link: set-up can be put off`, (await t.page.locator(".as-later").count()) === 1);
    await t.page.locator(".as-later").click();
    await gone(t);
    check(`${w} a link: set-up waits`, (await me("LINK")).setup3 === "new");
    await t.page.context().close();
    const p = await open("PUT");
    await p.page.waitForTimeout(3000);
    check(`${w} put off before: Home opens, not set-up`, (await p.page.locator("[data-s3]").count()) === 0);
    await p.page.goto(`${base}/?setup=1`, { waitUntil: "domcontentloaded" });
    await p.at("do");
    check(`${w} put off before: Finish set-up can be put off again`, (await p.page.locator(".as-later").count()) === 1);
    await p.page.context().close();
  });

  await run("pro", async () => {
    const t = await open("NEW");
    await t.at("do");
    await t.tap("Sales");
    await t.at("client");
    await t.tap("I have no client yet");
    check(`${w} pro: who do you sell to`, await t.at("who"));
    await t.tap("SaaS");
    await t.tap("51 to 200");
    await t.page.waitForTimeout(1200);
    await t.shot("a2-who");
    await t.tap("Show my companies");
    await t.page.locator(".s3-three[data-n]").waitFor();
    await t.page.waitForTimeout(500);
    await t.shot("a3-pro");
    const m1 = await me("NEW");
    check(`${w} pro: what they picked is what is saved`, m1.icp?.industries?.join() === "SaaS" && m1.icp?.employees?.join() === "51–200" && m1.function === "Sales", m1.icp);
    const a = await rows(t);
    check(`${w} pro: Add all 3, and no company can be put off`, a.length === 3 && /Add all 3/.test(await t.text()) && (await t.page.getByRole("button", { name: /Not now/ }).count()) === 0);
    await t.page.reload({ waitUntil: "domcontentloaded" });
    check(`${w} pro: a reload stays on the companies`, await t.at("three"));
    await t.page.locator(".s3-three[data-n]").waitFor();
    const other = t.page.getByRole("button", { name: "Show me others" });
    if (await other.count()) {
      await other.click();
      check(`${w} pro: Show me others brings others`, (await rows(t)).some((x) => !a.includes(x)));
    }
    await t.page.locator("[data-s3-add]").click();
    // Nobody at these has an email for sale: no screen for it, straight to Home.
    await gone(t);
    check(`${w} pro: Home opens`, (await me("NEW")).setup3 === "done");
    await t.page.waitForTimeout(1500);
    await t.page.reload({ waitUntil: "domcontentloaded" });
    await t.page.waitForTimeout(2500);
    check(`${w} pro: set-up stays closed after`, (await t.page.locator("[data-s3]").count()) === 0);
    await t.page.context().close();
  });

  await run("found", async () => {
    const t = await open("FOUND");
    await t.at("do");
    check(`${w} invited: who invited them and the credits, on the first screen`, (await t.page.locator(".as-invite").count()) === 1 && /Jordan/.test(await t.page.locator(".as-invite").innerText()));
    await t.shot("a1-invited");
    await t.tap("Sales");
    await t.at("client");
    await t.page.locator("[aria-label='Merlin suggests']").waitFor();
    await t.shot("a2-found");
    check(`${w} found: the list says to check it`, /Check your clients\./.test(await t.text()), (await t.text()).slice(0, 500));
    await t.page.locator(".s3 .as-check input").check();
    await t.tap("Use these");
    await t.at("three");
    const order = t.posts.map((p) => p.action?.type).filter((x) => x === "settings" || x === "foundSeats" || x === "claimSeat" || x === "add");
    const seat = t.posts.find((p) => p.action?.type === "foundSeats")?.action;
    check(`${w} found: Hide my name is saved before the seat`, order[0] === "settings" && order.includes("foundSeats") && (await me("FOUND")).nameHidden === true, order);
    check(`${w} found: only the seat on screen is answered`, seat?.seen?.length === 1, seat);
    await t.page.context().close();
  });
  await run("found, by hand", async () => {
    const f = await open("DAY1");
    await f.at("do");
    await f.page.locator("[data-s3-way=ai]").click();
    await f.page.locator("[data-build=manual]").click();
    check(`${w} by hand: says what they do, read from their title, with Change`, (await f.at("who")) && /What you do: Sales/.test(await f.text()), (await f.text()).slice(0, 300));
    await f.shot("a2-who-ai");
    await f.page.locator(".s3-fnline button").click();
    await f.page.locator(".s3-fns button", { hasText: /^Marketing$/ }).click();
    await f.tap("Show my companies");
    await f.at("three");
    check(`${w} by hand: the one they changed it to is saved`, (await me("DAY1")).function === "Marketing");
    check(`${w} by hand: no seat is answered from a screen that lists none`, !f.posts.some((p) => p.action?.type === "foundSeats"));
    await f.page.context().close();
  });

  await run("a profile link", async () => {
    const t = await open("AWAY");
    await t.at("do");
    await t.page.locator("[data-s3-way=linkedin]").click();
    await t.page.locator(".s3-link input").fill("linkedin.com/in/made-up-person");
    await t.shot("a1-link");
    await t.tap("Find my clients");
    check(`${w} link: goes on to the clients and says nothing was found`, (await t.at("client")) && /Merlin found no seats for that link\./.test(await t.text()), (await t.text()).slice(0, 300));
    await t.page.goBack();
    check(`${w} link: Back is the first screen`, await t.at("do"));
    await t.page.context().close();
  });
  await run("Claude or ChatGPT", async () => {
    const t = await open("CALM");
    await t.at("do");
    await t.page.locator("[data-s3-way=ai]").click();
    await t.page.locator("[data-build=ask]").click();
    await t.page.locator("textarea").fill("Function: Finance\nTitle: Fractional CFO\nIndustries: SaaS\nCompany size: 51-200");
    await t.shot("a2-ask");
    await t.page.locator("[data-fill]").click();
    await t.page.getByRole("button", { name: /^Next/ }).waitFor();
    check(`${w} answer: no "ideal client" on the screen`, !/ideal client/i.test(await t.text()));
    await t.page.getByRole("button", { name: /^Next/ }).click();
    await t.at("client");
    await t.shot("a2-answer");
    await t.tap("Use these");
    await t.page.locator(".s3-three[data-n]").waitFor();
    const m = await me("CALM");
    check(`${w} answer: saved as they gave it`, m.function === "Finance" && m.icp?.industries?.join() === "SaaS", { f: m.function, i: m.icp });
    const n = await t.page.locator(".s3-three").getAttribute("data-n");
    check(`${w} answer: ${n} companies for Finance, and the headline says so`, (await t.page.locator(".s3 h1").innerText()) === (n === "0" ? "No company is hiring for you yet." : n === "1" ? "Your first company." : `Your first ${n} companies.`));
    await t.shot("a3-finance");
    await t.page.context().close();
  });

  await run("half done", async () => {
    const t = await open("CAL", { id: (await me("CAL")).id, phase: "quick", roles: [], link: "", fn: "Marketing", country: null, picks: {}, hide: false, quick: [{ name: "Zzyzx Made Up Works", website: null }, null, null], quickText: ["", "Halcyon Freight", ""] });
    check(`${w} half done: goes on at the clients`, await t.at("client"));
    await t.page.locator("[aria-label='Merlin suggests']").waitFor();
    const text = await t.text();
    check(`${w} half done: both companies are there, one of them new to Merlin`, /Zzyzx Made Up Works/.test(text) && (await t.page.locator(".s3-cos li").count()) === 2, text.slice(0, 500));
    await t.tap("Use these");
    await t.at("three");
    const m = await me("CAL");
    check(`${w} half done: what they do is kept, and the new company is theirs`, m.function === "Marketing" && t.posts.filter((p) => p.action?.type === "add").length === 2, m.function);
    await t.page.context().close();
    const o = await open("LONG");
    await o.page.waitForTimeout(3000);
    check(`${w} who finished the old set-up never sees this one`, (await o.page.locator("[data-s3], .as").count()) === 0);
    await o.page.context().close();
  });

  kill();
  await new Promise((r) => setTimeout(r, 1200));
  process.off("exit", kill);
  rmSync(dir, { recursive: true, force: true });
}
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
