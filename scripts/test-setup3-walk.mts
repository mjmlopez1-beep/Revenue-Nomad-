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
  console.log("SKIPPED test-setup3-walk: no browser here");
  process.exit(0);
}
const browser = await pw.chromium.launch();
/** Members with set-up still to do. LONG finished the old one. */
const FRESH: Who[] = ["TRIAL", "FREE", "NEW", "DAY1", "CAL", "AWAY", "CALM"];
const FOUND = "tok-setup3-found-0001";
const tokOf = (k: Who | "FOUND") => (k === "FOUND" ? FOUND : TOK[k]);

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
  writeFileSync(file, JSON.stringify(s));
  const seedFile = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  seed.engagements.push({ id: "e_lpfoundone", companyId: "c_lpporthaven", verified: false, fields: { source: "Research", operator: "Vera Trannmade", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2023-02", end: "2024-01" } });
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

  const me = async (k: Who | "FOUND") => ((await fetch(`${base}/api/table`, { headers: { cookie: `rn_table=${tokOf(k)}` } }).then((r) => r.json())) as { me: Record<string, any> }).me;
  const open = async (k: Who | "FOUND", kept?: unknown) => {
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
    await page.goto(base, { waitUntil: "domcontentloaded" });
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
    await t.shot("a1-do");
    await t.tap("Sales");
    check(`${w} trial: one tap goes on`, await t.at("client"));
    await t.shot("a2-client-empty");
    await type(t, "halcyon");
    await t.page.waitForTimeout(1200);
    await t.shot("a2-client");
    check(`${w} no "ideal client" on the screen`, !/ideal client/i.test(await t.text()));
    check(`${w} trial: says it starts here`, /Starts your \d+-day trial\. No card\./.test(await t.text()));
    await t.tap("Use these");
    check(`${w} trial: the companies next`, await t.at("three"));
    await t.page.locator(".s3-three[data-n]").waitFor();
    await t.shot("a3-trial");
    const r = await rows(t);
    check(`${w} trial: 3 companies, named`, r.length === 3 && r.every((x) => !/^(A|An) .*company/.test(x)), r);
    await t.tap("Add all 3");
    await t.page.locator("[data-s3]").waitFor({ state: "detached" });
    await t.page.waitForTimeout(2500);
    if (SHOT) await t.page.screenshot({ path: path.join(SHOT, `a4-home-trial-${w}.png`) });
    const now = await me("TRIAL");
    check(`${w} trial: 3 buttons, 1 field and 1 pick`, t.taps() === 3, t.taps());
    check(`${w} trial: set-up is done and no credit went`, now.onboarded && now.setup3 === "done" && now.credits >= was, { was, now: now.credits, s: now.setup3 });
    const add = t.posts.filter((p) => (p.action ?? p).type === "pipeline.add");
    check(`${w} trial: 3 go to the pipeline in one go`, add.length === 1 && (add[0].action ?? add[0]).companyIds.length === 3, add);
    check(`${w} trial: every open is asked for as free`, t.posts.filter((p) => p.action?.type === "unlock").every((p) => p.action.free === true));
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
    check(`${w} free: says how many open`, /Free opens 1 company a day\./.test(text), text.slice(0, 600));
    await t.tap("Add the first one");
    await t.page.locator("[data-s3]").waitFor({ state: "detached" });
    const now = await me("FREE");
    check(`${w} free: no credit went`, now.credits >= was && now.setup3 === "done", { was, now: now.credits });
    await t.page.context().close();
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
    await t.page.getByRole("button", { name: /^Not now:/ }).first().click();
    await t.page.getByRole("button", { name: "Undo" }).waitFor();
    const b = await rows(t);
    check(`${w} pro: Not now takes it off and the next one comes`, !b.includes(a[0]) && b.length === a.length, { a, b });
    await t.shot("a3-undo");
    await t.page.getByRole("button", { name: "Undo" }).click();
    await t.page.getByRole("button", { name: "Undo" }).waitFor({ state: "detached" });
    check(`${w} pro: Undo puts it back where it was`, (await rows(t)).join() === a.join(), await rows(t));
    await t.page.getByRole("button", { name: /^Not now:/ }).nth(1).click();
    await t.page.getByRole("button", { name: "Undo" }).waitFor();
    await t.page.reload({ waitUntil: "domcontentloaded" });
    check(`${w} pro: a reload stays on the companies`, await t.at("three"));
    await t.page.locator(".s3-three[data-n]").waitFor();
    const c = await rows(t);
    check(`${w} pro: the one put off stays off`, !c.includes(a[1]), { a, c });
    // Every company put off: a real screen, with a way on.
    for (let i = 0; i < 14 && (await t.page.getByRole("button", { name: /^Not now:/ }).count()); i++) {
      const n = await t.page.locator("[data-s3-add]").getAttribute("data-s3-add");
      const said = await t.page.locator("[data-s3-add]").innerText();
      check(`${w} pro: ${n} on screen, the button says "${said}"`, said === (n === "3" ? "Add all 3" : n === "2" ? "Add both" : "Add this one"));
      const had = (await rows(t)).join();
      await t.page.getByRole("button", { name: /^Not now:/ }).first().click();
      await t.page.waitForFunction((x) => [...document.querySelectorAll(".s3-rows li b")].map((e) => (e as HTMLElement).innerText).join() !== x, had);
    }
    check(`${w} pro: none left has a true screen`, /No more companies today\./.test(await t.text()) && (await t.page.getByRole("button", { name: "Change who you sell to" }).isVisible()));
    await t.shot("a3-none");
    await t.tap("Change who you sell to");
    check(`${w} pro: who they sell to again`, await t.at("who"));
    await t.tap("Show my companies");
    await t.at("three");
    await t.page.locator(".as-later").click();
    await t.page.locator("[data-s3]").waitFor({ state: "detached" });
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
    await t.page.locator(".as-later").click();
    await t.page.locator("[data-s3]").waitFor({ state: "detached" });
    check(`${w} Not now opens Home and set-up waits`, (await me("AWAY")).setup3 === "new");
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
