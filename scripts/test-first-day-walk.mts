/**
 * The first day in a real browser, on the built app (RN_FIRSTDAY=1; owner, Dec 30, 2026): set-up's "Unlock company", the three questions
 * that earn the credits back, and the first Home. At 1440 and 390, in the trial and on Free. Made-up data.
 *
 *   npx next build && npx tsx scripts/test-first-day-walk.mts       (PORT, 4300; SHOT=<folder> keeps a picture of each screen; W=<widths>)
 *
 *  1. A new member: Looks right, unlock, earn back, Home, the note into the pipeline. A lost answer and a closed tab on the way.
 *  2. Free, with the keyboard alone. The other four stay locked, and Slack can be put off.
 *  3. No client named: one is added there. Too few credits: straight to Home.
 *  4. A quiet day: no open role, no news. Then the next day: today's Home.
 *  5. Off: set-up goes to Connect Slack as before.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Page } from "playwright";
import { ID, TOK, WORLD_UNSET, worldEnv, type Who } from "./homeLoopWorld.mts";
import { writePictures } from "./firstdayWorld.mts";
import { findPlaywright } from "./perf-pages.mts";

const PORT = Number(process.env.PORT ?? 4300);
const SHOT = process.env.SHOT;
const WIDTHS = (process.env.W ?? "1440,390").split(",").map(Number);
let ok = 0;
let bad = 0;
const check = (name: string, pass: boolean, got?: unknown) => {
  if (pass) (ok++, console.log(`PASS ${name}`));
  else (bad++, console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got)?.slice(0, 700)));
};
const pw = findPlaywright();
if (!pw) {
  console.log("SKIP test-first-day-walk: no browser here");
  process.exit(0);
}
const browser = await pw.chromium.launch();
const base = `http://localhost:${PORT}`;

/** A server on its own made-up world, for as long as `run` takes. */
async function served(flag: string, quiet: boolean, run: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-firstw-"));
  writePictures(dir, quiet);
  const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(dir, base), RN_FIRSTDAY: flag, SLACK_CLIENT_ID: "made.up", SLACK_CLIENT_SECRET: "made-up" };
  for (const k of [...WORLD_UNSET, "RN_SETUP3", "RN_HOME3", "RN_FIRST_REPLY", "RN_LANDING"]) delete env[k];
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
  try {
    await run(dir);
  } catch (e) {
    check("the walk ends", false, String(e).slice(0, 600));
    for (const [k, p] of browser.contexts().flatMap((c) => c.pages()).entries()) {
      console.log(`  where it stopped: ${(await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 500)}`);
      if (SHOT) await p.screenshot({ path: path.join(SHOT, `stopped-${k}.png`) }).catch(() => {});
    }
    for (const c of browser.contexts()) await c.close();
  }
  kill();
  await new Promise((r) => setTimeout(r, 600));
  rmSync(dir, { recursive: true, force: true });
}
const api = async (k: Who, q = "") => (await fetch(`${base}/api/table${q}`, { headers: { cookie: `rn_table=${TOK[k]}` } }).then((r) => r.json())) as Record<string, any>;
const act = (k: Who, action: unknown) => fetch(`${base}/api/table`, { method: "POST", headers: { cookie: `rn_table=${TOK[k]}`, "content-type": "application/json", origin: base }, body: JSON.stringify({ action }) }).then((r) => r.json());

for (const w of WIDTHS) {
  const open = async (k: Who, { kept, tz = "America/New_York" }: { kept?: unknown; tz?: string } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, timezoneId: tz, reducedMotion: "reduce", ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: base }]);
    await ctx.addInitScript("window.__name = (f) => f;");
    if (kept) await ctx.addInitScript((v) => void (sessionStorage.getItem("fd") || (sessionStorage.setItem("fd", "1"), localStorage.setItem("tp_auto", v))), JSON.stringify(kept));
    await ctx.route((x) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r) => r.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(25_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const shot = async (n: string, full = true) => {
      // The app scrolls inside its own frame: a taller window shows all of it.
      const tall = full && (await page.locator("[data-first-home]").count()) > 0;
      if (tall) await page.setViewportSize({ width: w, height: w < 800 ? 3300 : 1240 });
      await page.waitForTimeout(350);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${w} ${n}: nothing runs off the side`, wide <= 0, wide);
      if (SHOT) await page.screenshot({ path: path.join(SHOT, `${n}-${w}.png`), fullPage: full });
      if (tall) await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
    };
    return { ctx, page, errors, shot };
  };
  const step = (p: Page, n: string) => p.locator(`[data-first=${n}]`).waitFor();
  const pop = (p: Page, n: string) => p.locator(`[data-first-pop=${n}]`).waitFor();
  const btn = (p: Page, name: string | RegExp) => p.getByRole("button", { name }).first();
  const keptOf = (k: Who, clients: string[]) => ({ id: ID[k], phase: "review", roles: [], link: "", fn: "Sales", country: "United States", picks: {}, hide: false, quick: [0, 1, 2].map((n) => (clients[n] ? { name: clients[n], website: null } : null)), quickText: ["", "", ""] });
  /** Set-up saved as "Looks right" saves it, where the screens before are not what is walked. */
  const setUp = async (k: Who, client?: string) => {
    const name = (await api(k)).me.name;
    if (client) await act(k, { type: "add", company: client, newEngagement: true, engagementFields: { operator: name, function: "Sales", role: "Fractional VP Sales", status: "Active", start: "2026-02" }, operatorMemberId: "me" });
    return act(k, { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["11–50", "51–200"], countries: ["United States"], businessModel: ["B2B"] }, setupLater: false, firstday: true });
  };

  await served("1", false, async (dir) => {
    console.log(`\n${w}: a new member, start to finish`);
    {
      // The other screens of set-up are other suites': this one starts on its last question.
      const { ctx, page, errors, shot } = await open("NEW", { kept: { ...keptOf("NEW", []), phase: "quick", fn: null, country: null, quick: [null, null, null] } });
      const at = (n: number) => page.locator(`[data-question="${n}"]`).waitFor();
      const said = () => page.locator("main").innerText();
      const clients = () => page.locator("[data-question-client]").evaluateAll((xs) => xs.map((x) => x.getAttribute("data-question-client")).join("|"));
      const type = async (t: string) => {
        await page.locator(".qs .cf-input").fill(t);
        await page.locator(".qs .cf-opt.own").waitFor();
        await page.waitForTimeout(400);
      };
      await at(1);
      check("their clients first, set-up's own four steps, one question on the screen", /Who have you worked with\?/.test(await said()) && /Step 2 of 4/.test(await said()) && !/What do you do/.test(await said()), await said());
      await shot("0a-clients-empty", false);
      await page.locator("[data-question-next]").click();
      check("Next with nothing: said at the field, still here", /Add one client first\./.test(await said()) && (await page.locator('[data-question="1"]').count()) === 1);
      await type("juni");
      const rows = await page.locator(".qs .cf-opt").allInnerTexts();
      check("what was typed is the last row, below the real matches", /^\+?\s*Add “juni”/.test(rows.at(-1) ?? "") && !rows.slice(0, -1).some((r) => /Add “/.test(r)), rows);
      const boxes = await page.locator(".qs .cf-opt").evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect().bottom));
      check("every match is on the screen", Math.max(...boxes) <= (w < 800 ? 844 : 900), boxes);
      const past = await page.locator(".qs .cf-opt").evaluateAll((xs) => xs.map((x) => (x.parentElement!.parentElement!.getBoundingClientRect().right) - x.getBoundingClientRect().right));
      check("no match runs off its card", past.every((n) => n >= 0), past);
      await type("Harborline Data");
      await shot("0b-clients-typing", false);
      await page.locator(".qs .cf-opt.own").click();
      check("taken as typed, with Change on it", /^Harborline Data/.test(await clients()) && (await page.getByRole("button", { name: "Change Harborline Data" }).count()) === 1, await clients());
      await type("Alderway Mills");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      await type("Pinecrest Orchard");
      await page.keyboard.press("Enter");
      await page.locator("[data-question-full]").waitFor();
      check("three in: That's all 3, no field, Change on each", /That's all 3\./.test(await said()) && (await page.locator(".qs .cf-input").count()) === 0 && (await page.locator(".qs-change").count()) === 3, await said());
      await shot("0c-clients-all-3", false);
      await page.locator(".qs-change").nth(2).click();
      await page.locator(".qs .cf-input").waitFor();
      await page.locator(".qs-change").nth(1).click();
      await page.reload({ waitUntil: "domcontentloaded" });
      await at(1);
      check("a reload keeps them", /^Harborline Data/.test(await clients()), await clients());
      await page.locator("[data-question-next]").click();
      await at(2);
      check("all 17 functions, each a button", (await page.locator("[data-question-fn]").count()) === 17);
      await shot("0d-work", false);
      // By keyboard: a block is reached and tapped.
      await page.locator('[data-question-fn="Sales"]').focus();
      await page.keyboard.press("Enter");
      await at(3);
      await shot("0e-where", false);
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await at(2);
      check("Back: what they do is still picked", (await page.locator('[data-question-fn="Sales"]').getAttribute("aria-pressed")) === "true");
      await page.goBack();
      await at(1);
      check("the browser's Back too, and the client is still there", /^Harborline Data/.test(await clients()), await clients());
      await page.locator("[data-question-next]").click();
      await at(2);
      await page.locator('[data-question-fn="Sales"]').click();
      await at(3);
      await page.reload({ waitUntil: "domcontentloaded" });
      await at(3);
      await page.locator('[data-question-where="United States"]').click();
      const right = page.getByRole("button", { name: "Looks right" });
      await right.waitFor();
      check("typed by them: their details, not a find; the trial starts after the unlock", await page.locator("main").innerText().then((t) => /Check your details/.test(t) && !/what Merlin found/.test(t) && /Your 14-day trial starts after your first unlock\./.test(t) && !/Slack/.test(t)), await page.locator("main").innerText());
      await right.click();
      await step(page, "pick");
      check("three companies, none named", (await page.locator("[data-first-co]").count()) === 3 && !/Birchwell|Coppervale|Kestrel|Dunmere|Larkfield/.test(await page.content()));
      check("no trial yet, and no Not now", !(await api("NEW")).me.plan?.hadTrial && (await page.getByRole("button", { name: "Not now" }).count()) === 0);
      await shot("1-pick");
      // The answer is lost on its way back: the company is open, and the page finds out.
      let once = true;
      await page.route("**/api/table", async (r) => {
        if (once && r.request().method() === "POST" && /"setup":"firstday"/.test(r.request().postData() ?? "")) return (once = false), await r.fetch(), r.abort();
        return r.fallback();
      });
      await page.locator("[data-first-unlock]").dblclick();
      await step(page, "opened");
      check("a lost answer and a double tap: open, 3 credits", /^Meet \S+ \S+\.$/.test(await page.locator(".un-open h1").innerText()) && (await api("NEW")).me.credits === 22, (await api("NEW")).me.credits);
      if (SHOT) await page.evaluate(() => document.querySelectorAll("[data-first-pop],.un-dim").forEach((x) => ((x as HTMLElement).style.visibility = "hidden")));
      await shot("2-open");
      await pop(page, "used");
      await page.evaluate(() => document.querySelectorAll("[data-first-pop],.un-dim").forEach((x) => ((x as HTMLElement).style.visibility = "")));
      check("it says what was used", /You used 3 of your 25 credits\./.test(await page.locator("[data-first-pop=used]").innerText()));
      await shot("3-used", false);
      await btn(page, "Earn them back").click();
      await pop(page, "ask");
      check("the first question is about their client", /Harborline Data/.test(await page.locator("[data-first-pop=ask]").innerText()));
      await page.locator(".un-opts button").nth(1).click();
      await page.locator("[aria-label='Question 2 of 3']").waitFor();
      check("23 credits, said on the card", /23/.test(await page.locator(".un-count").innerText()));
      await shot("4-ask", false);
      // The tab closes.
      await page.reload({ waitUntil: "domcontentloaded" });
      await pop(page, "ask");
      check("back at the two left", (await page.locator("[aria-label='Question 1 of 2']").count()) === 1);
      await page.locator(".un-opts button").nth(1).click();
      await page.locator("[aria-label='Question 2 of 2']").waitFor();
      await page.locator(".un-opts button").nth(1).click();
      await pop(page, "back");
      check("3 earned, and the trial starts now", /You earned 3 credits back\.\s*Your 14-day trial starts now\./.test(await page.locator("[data-first-pop=back]").innerText()), await page.locator("[data-first-pop=back]").innerText());
      await shot("5-back", false);
      await btn(page, "See your companies").click();
      await page.locator("[data-first-home=on]").waitFor();
      await page.waitForTimeout(1500);
      const me = (await api("NEW")).me;
      check("Home, 25 credits, the trial on", me.credits === 25 && me.plan?.name === "trial" && me.firstday === "home", { c: me.credits, p: me.plan?.name, f: me.firstday });
      check("five companies by name, the note, the pay and why", (await page.locator("[data-first-side] h3").allInnerTexts()).length === 4 && (await page.locator("[data-first-note]").count()) === 1 && (await page.locator("[data-first-tile]").count()) === 3, await page.locator("[data-first-tile]").allInnerTexts());
      check("nothing covers it", (await page.locator("[role=dialog]").count()) === 0, await page.locator("[role=dialog]").allInnerTexts());
      await shot("6-home-trial");
      const subject = await page.locator("[data-first-note] b").first().innerText();
      await page.locator("[data-first-use]").dblclick();
      await page.locator("[data-first-used]").waitFor();
      const pipe = await api("NEW", "?pipeline=1");
      check("the note used: in the pipeline once, and the page says so", (pipe.pipeline ?? pipe).entries?.length === 1 && /^\S+ \S+ is in your pipeline\.$/.test(await page.locator("#fh-lead").innerText()), pipe);
      const sheet = page.locator("[role=dialog]").last();
      await sheet.waitFor();
      await page.waitForTimeout(2500);
      const letter = (await sheet.innerText()) + (await sheet.locator("textarea,input").evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value).join("\n")));
      check("the note opens, the one that was on the card", letter.includes(subject), letter.slice(0, 600));
      await shot("8-note", false);
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
      await shot("7-used-note");
      check("the note can be opened again", (await page.locator("[data-first-write]").count()) === 1);
      await page.locator("#fh-lead .fh-name").click();
      await page.waitForFunction(() => !document.querySelector("[data-first-home]") || !!document.querySelector("[role=dialog]"));
      check("the company's name opens the company", true);
      check("no error on the page", !errors.length, errors);
      await ctx.close();
      // The day after.
      const file = path.join(dir, "intel.json");
      check("the first Home is the first day's alone", JSON.parse(readFileSync(file, "utf8")).profiles[ID.NEW].firstday.done.length > 10);
      const far = await open("NEW", { tz: "Pacific/Kiritimati" });
      await far.page.waitForTimeout(500);
      await far.ctx.close();
    }
    console.log(`\n${w}: Free, by keyboard`);
    {
      await setUp("FREE", "Juniper Field");
      const { ctx, page, errors, shot } = await open("FREE");
      await step(page, "pick");
      await page.locator("[data-first-unlock]").focus();
      await page.keyboard.press("Enter");
      await pop(page, "used");
      await page.waitForTimeout(200);
      await page.keyboard.press("Enter");
      for (const n of [1, 2, 3]) {
        await page.locator(`[aria-label='Question ${n} of 3']`).waitFor();
        await page.waitForTimeout(150);
        if (n === 2) {
          await btn(page, "Not sure").focus();
          await page.keyboard.press("Enter");
        } else {
          check(`question ${n}: the first answer has the focus`, await page.waitForFunction(() => !!document.activeElement?.closest(".un-opts"), null, { timeout: 3000 }).then(() => true, () => false));
          await page.keyboard.press("Enter");
        }
      }
      await pop(page, "back");
      const t = await page.locator("[data-first-pop=back]").innerText();
      check("2 answered: 2 earned, and no trial promised", /You earned 2 credits back\./.test(t) && !/trial/.test(t), t);
      await page.waitForTimeout(200);
      await page.keyboard.press("Enter");
      await page.locator("[data-first-home=on]").waitFor();
      await page.waitForTimeout(1200);
      const text = await page.locator("[data-first-home]").innerText();
      const lead = await page.locator("#fh-lead").innerText();
      check("the one they opened is worked out, the others are locked", (await page.locator("[data-first-open]").count()) === 4 && !["Birchwell", "Coppervale", "Kestrel", "Dunmere", "Larkfield"].some((n) => !lead.startsWith(n) && text.includes(n)), lead);
      check("rates are on Pro", /Rates are on Pro/.test(text));
      await shot("9-home-free");
      await page.getByRole("button", { name: "Not now: Slack" }).click();
      check("Slack put off", (await page.locator("[data-first-slack]").count()) === 0);
      const before = (await api("FREE")).me.credits;
      await page.locator("[data-first-open]").first().dblclick();
      await page.waitForFunction(() => /[?&]c=/.test(location.search));
      check("unlocked: the company opens", true);
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page.locator("[data-first-home=on]").waitFor();
      const spent = before - (await api("FREE")).me.credits;
      check("one more unlocked there, for 3 credits or free today", spent === 3 || spent === 0, spent);
      check("no error on the page", !errors.length, errors);
      await ctx.close();
    }
    console.log(`\n${w}: nobody stuck`);
    {
      await setUp("DAY1");
      const { ctx, page, shot } = await open("DAY1");
      await step(page, "pick");
      await page.locator("[data-first-unlock]").click();
      await pop(page, "used");
      await btn(page, "Earn them back").click();
      await pop(page, "add");
      await shot("10-add-client", false);
      const field = page.locator("[data-first-pop=add] input").first();
      await field.fill("Pinecrest Orchard");
      await page.waitForTimeout(900);
      await field.press("Enter");
      await page.locator(".un-opts button").first().click();
      await pop(page, "ask");
      check("no client named: one is added there, then its questions", /Pinecrest Orchard/.test(await page.locator("[data-first-pop=ask]").innerText()));
      await page.locator("[aria-label='Question 1 of 3']").waitFor();
      await btn(page, "Not sure").click();
      await page.locator("[aria-label='Question 2 of 3']").waitFor();
      check("the questions have a way out", (await page.locator("[data-first-close]").count()) === 1);
      await page.keyboard.press("Escape");
      await page.locator("[data-first-home=on]").waitFor();
      check("Escape: Home, nothing earned", (await api("DAY1")).me.credits === 22);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("[data-first-home=on]").waitFor();
      check("and the questions don't come back", (await page.locator("[data-first-pop]").count()) === 0);
      await ctx.close();
      await setUp("CALM", "Harborline Data");
      const low = await open("CALM");
      await low.page.locator("[data-first-home=on]").waitFor();
      check("too few credits: straight to Home, nothing taken", (await api("CALM")).me.credits === 2);
      await low.ctx.close();
    }
  });
  await served("1", true, async () => {
    console.log(`\n${w}: a quiet day`);
    await setUp("NEW", "Harborline Data");
    const { ctx, page, shot, errors } = await open("NEW");
    await step(page, "pick");
    await shot("11-quiet-pick");
    await page.locator("[data-first-unlock]").click();
    await step(page, "opened");
    await pop(page, "used");
    await btn(page, "Earn them back").click();
    for (const n of [1, 2, 3]) {
      await page.locator(`[aria-label='Question ${n} of 3']`).waitFor();
      await page.locator(".un-opts button").nth(1).click();
    }
    await btn(page, "See your companies").click();
    await page.locator("[data-first-home=on]").waitFor();
    await page.waitForTimeout(1200);
    check("five companies still, and a note", (await page.locator("[data-first-side]").count()) === 4 && (await page.locator("[data-first-note]").count()) === 1);
    await shot("12-home-quiet");
    check("no error on the page", !errors.length, errors);
    await ctx.close();
  });
  await served("", false, async () => {
    console.log(`\n${w}: off`);
    await setUp("NEW", "Harborline Data");
    const { ctx, page } = await open("NEW");
    await page.locator("[data-home-early],[data-home-loop],.dl").first().waitFor();
    check("off: Home is as it was, whatever a page sent", (await page.locator("[data-first-home],[data-first]").count()) === 0 && (await api("NEW")).me.firstday === undefined);
    await ctx.close();
  });
}
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
