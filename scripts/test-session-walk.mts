/**
 * The guided first session in a real browser, on the built app (RN_SESSION=1, RN_FIRSTDAY=1; owner, Dec 30, 2026), at 1440 and 390, in the
 * trial and on Free. Made-up data, and stand-ins for Google, Slack and the mail service.
 *
 *   npx next build && npx tsx scripts/test-session-walk.mts       (PORT, 4310; SHOT=<folder> keeps a picture of each screen; W=<widths>)
 *
 *  1. The trial, Google first: the note, Google turned down and then connected, Slack in the wait, who they know, the invite, what they have.
 *  2. Free, LinkedIn first: who worked at their companies, the request, the way back from another page, the file, email alerts.
 *  3. "Later" on every stop. The day the file is ready. The website, the day after.
 *  4. Off, and members it is not for: Home as it was.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import type { Page } from "playwright";
import { ID, TOK, WORLD_UNSET, worldEnv, type Who } from "./homeLoopWorld.mts";
import { CLIENT, CSV, FIVE, editState, fakes, writeSession } from "./sessionWorld.mts";
import { findPlaywright } from "./perf-pages.mts";

const PORT = Number(process.env.PORT ?? 4310);
// On GitHub, a try (scripts/try-suites.sh) keeps the pictures beside its logs. Everything on them is made up.
const SHOT = process.env.SHOT ?? (process.env.CI_OUT && /^agent-try-/.test(process.env.GITHUB_REF_NAME ?? "") ? path.join(process.env.CI_OUT, "pictures") : undefined);
if (SHOT) mkdirSync(SHOT, { recursive: true });
const WIDTHS = (process.env.W ?? "1440,390").split(",").map(Number);
const ONLY = process.env.ONLY?.split(",");
let ok = 0;
let bad = 0;
const check = (name: string, pass: boolean, got?: unknown) => {
  if (pass) (ok++, console.log(`PASS ${name}`));
  else (bad++, console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got)?.slice(0, 900)));
};
const pw = findPlaywright();
if (!pw) {
  console.log("SKIP test-session-walk: no browser here");
  process.exit(0);
}
const browser = await pw.chromium.launch();
const base = `http://localhost:${PORT}`;
const fk = await fakes();

/** A database of its own, where there is a Postgres. */
async function fresh(): Promise<{ url: string; drop: () => Promise<void> } | null> {
  const at = process.env.RN_TEST_DATABASE_URL;
  if (!at) return null;
  const name = `rn_sess_${process.pid}`;
  const c = new pg.Client({ connectionString: at });
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await c.query(`CREATE DATABASE ${name}`);
  const url = new URL(at);
  url.pathname = `/${name}`;
  return { url: url.toString(), drop: async () => (await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`), await c.end()) };
}

async function served(dir: string, flags: Record<string, string>, run: () => Promise<void>) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(dir, base), RN_FIRSTDAY: "1", RN_SESSION: "1" };
  for (const k of [...WORLD_UNSET, "RN_SETUP3", "RN_HOME3", "RN_FIRST_REPLY", "RN_LANDING", "RN_GOOGLE_VERIFIED"]) delete env[k];
  Object.assign(env, fk.env, flags);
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
    await run();
  } catch (e) {
    check("the walk ends", false, String(e).slice(0, 700));
    for (const [k, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) {
      console.log(`  where it stopped: ${pg.url()} ${(await pg.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(-700)}`);
      if (SHOT) await pg.screenshot({ path: path.join(SHOT, `stopped-${k}.png`) }).catch(() => {});
    }
    for (const c of browser.contexts()) await c.close();
    if (process.env.LOG) console.log(log.slice(-3000));
  }
  const gone = new Promise((r) => sv.once("exit", r));
  kill();
  // A page still open after a failure keeps the server up.
  setTimeout(() => sv.kill("SIGKILL"), 5000).unref();
  await gone;
}
const world = (o?: Parameters<typeof writeSession>[1]) => {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-sess-"));
  writeSession(dir, o);
  return dir;
};
const api = async (k: Who, q = "") => (await fetch(`${base}/api/table${q}`, { headers: { cookie: `rn_table=${TOK[k]}` } }).then((r) => r.json())) as Record<string, any>;
const act = (k: Who, action: unknown) => fetch(`${base}/api/table`, { method: "POST", headers: { cookie: `rn_table=${TOK[k]}`, "content-type": "application/json", origin: base }, body: JSON.stringify({ action }) }).then((r) => r.json());
/** Set-up and "Unlock company", as their own suites walk them, to the first Home. */
const setUp = async (k: Who) => {
  const name = (await api(k)).me.name;
  await act(k, { type: "add", company: CLIENT, newEngagement: true, engagementFields: { operator: name, function: "Sales", role: "Fractional VP Sales", status: "Active", start: "2026-02" }, operatorMemberId: "me" });
  await act(k, { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["11–50", "51–200"], countries: ["United States"], businessModel: ["B2B"] }, setupLater: false, firstday: true });
  const f = (await api(k, "?firstday=step")) as { picks?: { id: string }[] };
  if (f.picks?.[0]) await act(k, { type: "unlock", entity: "company", id: f.picks[0].id, field: "identity", setup: "firstday" });
  await act(k, { type: "firstday", op: "done" });
};

for (const w of WIDTHS) {
  const phone = w < 800;
  const open = async (k: Who, at = "/") => {
    const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, timezoneId: "America/New_York", reducedMotion: "reduce", deviceScaleFactor: SHOT ? 2 : 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: base }]);
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.route((x) => !x.href.startsWith(base) && !x.href.startsWith(fk.base) && !/^(data|blob):/.test(x.href), (r) => r.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(25_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(base + at, { waitUntil: "domcontentloaded" });
    return { ctx, page, errors };
  };
  const shot = async (page: Page, n: string, full = true) => {
    await page.waitForTimeout(500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${w} ${n}: nothing runs off the side`, wide <= 0, wide);
    if (SHOT) await page.screenshot({ path: path.join(SHOT, `${n}-${w}.png`), fullPage: full });
  };
  const at = (p: Page, s: string) => p.locator(`[data-session=${s}]`).waitFor();
  const h = (p: Page) => p.locator(".gsn-h").first().innerText();
  const btn = (p: Page, name: string | RegExp) => p.getByRole("button", { name }).first();
  /** "Use this note" opens the note. Copied and closed, it is done. */
  const useNote = async (p: Page) => {
    await p.locator("[data-first-use]").dblclick();
    const sheet = p.getByRole("dialog").first();
    await sheet.waitFor();
    check("Use this note opens the note, ready", await sheet.getByRole("button", { name: "Copy note" }).waitFor().then(() => true, () => false), await sheet.innerText());
    await sheet.getByRole("button", { name: "Copy note" }).click();
    await p.waitForTimeout(400);
    await p.keyboard.press("Escape");
  };
  const line = (p: Page) => p.locator(".gsn-line li").evaluateAll((xs) => xs.map((x) => x.className).join(","));
  const mode = (m: Partial<typeof fk.mode>) => Object.assign(fk.mode, { google: "ok", slack: "ok", hook: true }, m);

  if (!ONLY || ONLY.includes("1")) {
    console.log(`\n${w}: 1. the trial, Google first`);
    mode({});
    fk.posts.length = fk.mails.length = 0;
    const dir = world();
    await served(dir, { RN_GOOGLE_VERIFIED: "1" }, async () => {
      await setUp("NEW");
      const me = (await api("NEW")).me;
      const lead = (await api("NEW", "?session=1")).lead.name as string;
      check("the session starts as set-up ends, the company behind them", me.session?.stops.map((t: { k: string; s: string }) => `${t.k}:${t.s}`).join() === "company:done,note:open,people:open,alerts:open,invite:open" && me.session.next === "note", me.session);
      const { ctx, page, errors } = await open("NEW");
      await page.locator("[data-first-home=on]").waitFor();
      check("one ask at a time: no Slack card, no strip of steps, no way back to where they are", (await page.locator("[data-first-slack],[data-session-trail]").count()) === 0 && (await page.locator("[data-journey-strip],.jn-strip").count()) === 0);
      await shot(page, "01-home-note");
      // Closed with nothing done: the card is still there, and nobody asks again.
      await page.locator("[data-first-use]").click();
      await page.getByRole("dialog").first().waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").first().waitFor({ state: "detached" });
      check("the note closed with nothing done: the card stays, Note isn't ticked, one question at most", (await page.locator("[data-first-write]").count()) === 1 && (await api("NEW")).me.session.next === "note" && !/Did you send/.test(await page.locator("body").innerText()), (await api("NEW")).me.session);
      await page.locator("[data-first-write]").click();
      await page.getByRole("dialog").first().getByRole("button", { name: "Copy note" }).click();
      await page.waitForTimeout(400);
      await page.keyboard.press("Escape");
      await at(page, "note");
      check("copied: the note is ticked", (await api("NEW")).me.session.next === "people", (await api("NEW")).me.session);
      const fits = await page.evaluate(() => {
        const pipe = document.querySelector(".gsn-pipe")!, hit = pipe.querySelector(".gsn-col.hit")!, deal = pipe.querySelector<HTMLElement>(".gsn-deal")!, at = hit.nextSibling;
        const over = () => [...deal.querySelectorAll("strong, small")].some((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right > deal.getBoundingClientRect().right - 8; });
        const got = [over()];
        pipe.append(hit);
        got.push(over());
        pipe.insertBefore(hit, at);
        return got;
      });
      check("the deal's words stay on its card, in the first stage or a later one", !fits.includes(true), fits);
      check("the note used: their first deal", /Your first deal is in your pipeline\./.test(await h(page)) && (await page.locator(".gsn-deal").innerText()).includes(lead) && /Note copied/.test(await page.locator(".gsn-deal").innerText()));
      check("the headline has the focus", await page.evaluate(() => document.activeElement?.tagName === "H1"));
      await shot(page, "02-note-used");
      await page.locator("[data-session-next]").click();
      await at(page, "people");
      check("the address names the stop", /[?&]session=people/.test(page.url()));
      check("the way in beside the ask", /See who you know at these 5 companies\./.test(await h(page)));
      await shot(page, "03-people-google");
      await page.reload({ waitUntil: "domcontentloaded" });
      await at(page, "people");
      await page.goBack();
      await at(page, "note");
      await page.goForward();
      await at(page, "people");
      check("a reload, Back and Forward keep the place", true);
      // Left on a page of Google's that never comes back, and here again by themselves.
      const stuck = async () => {
        await page.evaluate(() => sessionStorage.setItem("rn-google-went", String(Date.now())));
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator("[data-google-ask=stuck]").waitFor();
      };
      await stuck();
      await page.locator("[data-google-file]").click();
      await at(page, "linkedin");
      check("back from Google with nothing: the LinkedIn file is the session's own step", (await page.locator("[data-google-ask]").count()) === 0 && /[?&]session=linkedin/.test(page.url()), page.url());
      await page.goto(`${base}/?session=people`, { waitUntil: "domcontentloaded" });
      await at(page, "people");
      await stuck();
      let to = "";
      await page.route(/integrations\/google\/start/, (r) => ((to = r.request().url()), r.abort()));
      await page.locator("[data-google-go]").click();
      for (let i = 0; i < 50 && !to; i++) await page.waitForTimeout(100);
      await page.unroute(/integrations\/google\/start/);
      check("...and Try Google again comes back to the session", /[?&]from=session/.test(to), to);
      await page.goto(`${base}/api/health`);
      await page.evaluate(() => sessionStorage.removeItem("rn-google-went"));
      await page.goto(`${base}/?session=people`, { waitUntil: "domcontentloaded" });
      await at(page, "people");
      mode({ google: "denied" });
      await page.locator("[data-session-google]").click();
      await page.locator("[data-google-go]").click();
      await page.waitForURL(/session=people/);
      await page.locator(".gsn-oops").waitFor();
      check("Google said no: back at the same stop, and it is said", /Google isn't connected yet\./.test(await page.locator(".gsn-oops").innerText()) && !/google=/.test(page.url()), page.url());
      await shot(page, "04-people-denied");
      mode({});
      await page.locator("[data-session-google]").click();
      await page.locator("[data-google-go]").click();
      await page.locator(".gsn-steps.look").waitFor();
      await shot(page, "05-people-reading");
      await btn(page, "Get alerts next").click();
      await at(page, "alerts");
      check("People is being looked at on the line", /busy/.test(await line(page)), await line(page));
      await shot(page, "06-alerts");
      mode({ slack: "denied" });
      await page.locator("[data-session-slack]").click();
      await page.locator(".gsn-oops").waitFor();
      check("Slack said no: back at the alerts", /Slack isn't connected yet\./.test(await page.locator(".gsn-oops").innerText()));
      mode({});
      await page.locator("[data-session-slack]").click();
      await at(page, "posted");
      check("the first alert, said once Slack took it", /Your first alert is in Slack\./.test(await h(page)) && fk.posts.length === 1 && fk.posts[0].includes(lead), { h: await h(page), posts: fk.posts });
      await shot(page, "07-posted");
      await page.waitForFunction(() => /See who you know/.test(document.querySelector("[data-session-next]")?.textContent ?? ""), null, { timeout: 40_000 });
      await page.locator("[data-session-next]").click();
      await at(page, "found");
      const rows = await page.locator(".gsn-rows li").allInnerTexts();
      check("who they know, a row each with a way to write", /You know people at 3 of these 5 companies\./.test(await h(page)) && rows.length === 3 && /Dana Whitfield/.test(rows.join()), { h: await h(page), rows });
      await shot(page, "08-found");
      const fh = await api("NEW", "?firstday=home");
      const dun = [fh.lead, ...fh.more].find((x: { name: string | null }) => x.name === "Dunmere Freight");
      check("Home names someone they know there, once Google found them", dun?.who?.name === "Dana Whitfield" && !!dun.who.known, dun);
      await page.locator(".gsn-write").first().click();
      await page.waitForURL(/[?&]c=/);
      await page.waitForTimeout(2500);
      check("Write opens the note at that company", (await page.locator("textarea").count()) > 0, page.url());
      const sheet = await page.getByRole("dialog").first().innerText();
      check("the first note: who, subject, the note, two buttons and nothing about voices", /Open in Gmail/.test(sheet) && /Copy note/.test(sheet) && !/Default voice|more personal|Another mail app|Mark as sent/.test(sheet), sheet);
      await shot(page, "09-write", false);
      // Closing the note comes back to the people, not to the company.
      await page.keyboard.press("Escape");
      const back = page.locator("[data-session=found]");
      await back.waitFor({ timeout: 6000 }).catch(() => {});
      check("the note closed: the people again", await back.isVisible(), page.url());

      await at(page, "found");
      await page.locator("[data-session-next]").click();
      await at(page, "invite");
      await shot(page, "10-invite");
      if ((await page.locator(".gsn-in").count()) === 0) await btn(page, "Pick someone else").click();
      await page.locator(".gsn-in").fill("pat@pinecrest");
      await btn(page, "See the invite").click();
      check("a wrong email: said at the field, on the tap", /Check that email\./.test(await page.locator(".gsn-oops").innerText()) && (await page.locator(".gsn-in").getAttribute("aria-invalid")) === "true");
      await page.locator(".gsn-in").fill("pat@pinecrestlabs.com");
      await btn(page, "See the invite").click();
      await page.locator("[data-session-send]").waitFor();
      const inv = await page.locator("main").innerText();
      check("the invite: to them, Vera invited you, the email's own button", /To pat@pinecrestlabs\.com/.test(inv) && /Vera invited you to Merlin/.test(inv) && /Accept Vera's invite/.test(inv) && !/wants to|Join Merlin/.test(inv), inv);
      check("nothing is sent before they read it", fk.mails.length === 0);
      await shot(page, "11-invite-read");
      await page.locator("[data-session-send]").click();
      await at(page, "sent");
      check("one invite went out", fk.mails.length === 1, fk.mails.length);
      await shot(page, "12-invite-sent");
      await page.locator("[data-session-next]").click();
      await at(page, "all");
      await page.waitForTimeout(800);
      const t = await page.locator("[data-session=all]").innerText();
      check("what they have, all of it true", /Here's what you've got, Vera\./.test(t) && /companies that fit you/.test(t) && /companies where you know someone/.test(t) && /alerts on/.test(t) && !/minutes in/.test(t), t);
      check("the note they copied is called copied, and nobody asks for it again", /note copied/.test(t) && !/ready to send|Send my first note/.test(t), t);
      check("every stop ticked", (await line(page)).split(",").every((x) => x === "did"), await line(page));
      await shot(page, "13-all");
      check("done is kept", !!(await api("NEW")).me.session.done);
      await btn(page, "Go to Home").click();
      await page.waitForTimeout(2500);
      check("then today's Home", (await page.locator("[data-session-ask],[data-session]").count()) === 0 && page.url() === `${base}/`, page.url());
      const two = await ctx.newPage();
      await two.goto(`${base}/?session=people`, { waitUntil: "domcontentloaded" });
      await at(two, "found");
      check("a stop done shows its result, in a second tab too", true);
      check("no error on the page", !errors.length, errors);
      await ctx.close();
    });
    rmSync(dir, { recursive: true, force: true });
  }

  if (!ONLY || ONLY.includes("2")) {
    console.log(`\n${w}: 2. Free, LinkedIn first`);
    mode({});
    const dir = world();
    await served(dir, {}, async () => {
      await setUp("FREE");
      const { ctx, page, errors } = await open("FREE");
      const v = await api("FREE", "?session=1");
      const seen = JSON.stringify(v);
      const hidden = FIVE.filter((n) => !v.five.some((c: { name: string | null }) => c.name === n));
      check("Free: no locked company is named in the answer", hidden.length === 4 && !hidden.some((n) => seen.includes(n)), { hidden, five: v.five.map((c: { name: string | null }) => c.name) });
      await page.locator("[data-first-home=on]").waitFor();
      await useNote(page);
      await at(page, "note");
      await page.locator("[data-session-next]").click();
      await at(page, "people");
      const t = await page.locator("main").innerText();
      check("something at once, with nothing connected", /A fractional has worked at one of these companies\./.test(t) && /Use LinkedIn/.test(t) && !/I have the file/.test(t), t);
      check("no locked name on the page", !hidden.some((n) => t.includes(n)), t);
      await shot(page, "20-free-past");
      await btn(page, "Use LinkedIn").click();
      await at(page, "linkedin");
      await shot(page, "21-linkedin");
      const [tab] = await Promise.all([ctx.waitForEvent("page"), page.locator("[data-session-linkedin]").click()]);
      await tab.close();
      await page.locator("[data-session-asked]").click();
      await at(page, "alerts");
      check("asked: on to the alerts, People waits", (await api("FREE")).me.session.stops.find((x: { k: string }) => x.k === "people").s === "wait");
      await page.goto(`${base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
      await page.locator("[data-session-trail]").waitFor();
      await shot(page, "22-way-back", false);
      await btn(page, "Keep going").click();
      await at(page, "alerts");
      await page.goto(base, { waitUntil: "domcontentloaded" });
      await page.locator("[data-session-ask=alerts]").waitFor();
      const home = await page.locator("main").innerText();
      check("Home asks for the next stop, over their 5 companies, none of the locked named", /Next, get your first company alert\./.test(home) && (await page.locator(".gsn-five li").count()) === 5 && !hidden.some((n) => home.includes(n)), home);
      await shot(page, "23-home-next");
      await btn(page, "Use email instead").click();
      await at(page, "posted");
      check("email: said as email", /You'll get company alerts by email\./.test(await h(page)));
      await shot(page, "24-email");
      await page.goto(`${base}/?session=people`, { waitUntil: "domcontentloaded" });
      await at(page, "people");
      await page.locator("[data-session-file]").setInputFiles({ name: "Notes.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") });
      await page.locator(".gsn-oops").waitFor();
      check("the wrong file: said, and nothing is kept", /aren't your LinkedIn connections/.test(await page.locator(".gsn-oops").innerText()));
      await page.locator("[data-session-file]").setInputFiles({ name: "Connections.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
      await at(page, "found");
      check("the stop is ticked with its result", (await page.locator(".gsn-line li").nth(2).getAttribute("class")) === "did");
      const f = await page.locator("main").innerText();
      check("the file, one tap: who they know, no locked name", /You know (someone|people) at/.test(f) && /Dana Whitfield|Marcus Bell/.test(f) && !hidden.some((n) => f.includes(n)), f);
      await shot(page, "25-free-found");
      check("no error on the page", !errors.length, errors);
      await ctx.close();
    });
    rmSync(dir, { recursive: true, force: true });
  }

  if (!ONLY || ONLY.includes("3")) {
    console.log(`\n${w}: 3. Later, and the days after`);
    mode({});
    const dir = world({ past: false });
    await served(dir, {}, async () => {
      await setUp("NEW");
      const { ctx, page, errors } = await open("NEW", "/?session=people");
      await at(page, "people");
      await shot(page, "30-people-linkedin");
      for (const s of ["people", "alerts", "invite"]) {
        await at(page, s);
        await page.locator(".gsn-link", { hasText: "Later" }).focus();
        await page.keyboard.press("Enter");
      }
      await page.waitForTimeout(1500);
      check("Later on the way, by keyboard: only the note is left, and Home has it", (await api("NEW")).me.session.next === "note" && (await page.locator("[data-first-home=on]").count()) === 1, (await api("NEW")).me.session);
      await act("NEW", { type: "session", op: "later", stop: "note" });
      await page.goto(`${base}/?session=all`, { waitUntil: "domcontentloaded" });
      await at(page, "all");
      const t = await page.locator("main").innerText();
      check("all of it put off: still a page of what they have", /5\s+companies that fit you/.test(t) && /note ready to send/.test(t) && !/alerts on/.test(t) && !/know someone/.test(t), t);
      await shot(page, "31-all-later");
      check("no error on the page", !errors.length, errors);
      await ctx.close();
    });
    const ago = (hrs: number) => new Date(Date.now() - hrs * 3_600_000).toISOString();
    editState(dir, "NEW", (p) => ((p.session.at = ago(50)), (p.session.done = ago(49.8)), (p.firstday.done = ago(50)), (p.linkedinRequestedAt = ago(30)), (p.session.laterAt = Object.fromEntries(Object.keys(p.session.laterAt ?? {}).map((k) => [k, ago(49)])))));
    // They joined and their trial began two days ago too: the website waits out the first day (lib/visitors/home.ts).
    editState(dir, "NEW", (_, s) => {
      const m = s.members.find((x: { id: string }) => x.id === ID.NEW);
      if (m) m.at = ago(51);
      const b = s.billing?.members?.[ID.NEW];
      if (b?.trialStartedAt) b.trialStartedAt = ago(50);
    });
    // Who's looking needs a database. Without one here, the website's own checks are left to GitHub.
    const sql = await fresh();
    await served(dir, sql ? { DATABASE_URL: sql.url, RN_VISITORS_POLICY: "draft", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_LOOK2: "1", RN_LOOK_HOME: "1" } : {}, async () => {
      const { ctx, page } = await open("NEW");
      await page.locator("[data-session-ask=people]").waitFor();
      check("the file can be ready: it is asked for, though they said Later", /Your LinkedIn file should be ready\./.test(await h(page)));
      await shot(page, "32-home-file");
      await page.locator("[data-session-ask] .gsn-link", { hasText: "Later" }).click();
      await page.waitForTimeout(500);
      await page.locator("[data-session-file]").first().setInputFiles({ name: "Connections.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) }).catch(() => {});
      await page.waitForTimeout(2500);
      await page.goto(base, { waitUntil: "domcontentloaded" });
      if (!sql) return void (await ctx.close());
      // What they put off comes back as one card at a time, until done or Not now.
      const backs: string[] = [];
      for (let i = 0; i < 4; i++) {
        const card = page.locator("[data-session-back]");
        if (!(await card.waitFor({ timeout: 8000 }).then(() => true, () => false))) break;
        backs.push((await card.getAttribute("data-session-back"))!);
        if (i === 0) {
          await shot(page, "32b-home-put-off");
          const edge = await card.locator(".gsn-card").first().evaluate((x) => [x.getBoundingClientRect().left - (x.closest(".tp-col,.tp-main,body")?.getBoundingClientRect().left ?? 0), innerWidth - x.getBoundingClientRect().right]);
          check("the card keeps the page's edges", edge.every((n) => n >= 15), edge);
        }
        check(`put off, back the next day: ${backs[i]}, one card with Not now`, (await card.count()) === 1 && /Not now/.test(await card.innerText()) && !/Next,/.test(await card.innerText()), await card.innerText());
        await card.getByRole("button", { name: "Not now" }).click();
        await page.waitForFunction((k) => document.querySelector("[data-session-back]")?.getAttribute("data-session-back") !== k, backs[i]);
      }
      check("the note, alerts and the invite came back, each once", backs.includes("alerts") && backs.includes("invite") && new Set(backs).size === backs.length, backs);
      const site = page.locator("[data-session-site]");
      await site.waitFor().catch(() => {});
      check("the day after: the website, the one thing asked", (await site.count()) === 1 && (await page.locator("[data-session-ask]").count()) === 0);
      await shot(page, "33-home-website");
      if (await site.count()) {
        await btn(page, "Not now").click();
        await page.waitForTimeout(2000);
        check("Not now: today's Home, and it stays away", (await page.locator("[data-session-site]").count()) === 0 && !(await api("NEW")).me.session.site);
      }
      await ctx.close();
    });
    await sql?.drop();
    rmSync(dir, { recursive: true, force: true });
  }

  if (!ONLY || ONLY.includes("4")) {
    console.log(`\n${w}: 4. not for them`);
    const dir = world();
    await served(dir, {}, async () => {
      const { ctx, page } = await open("LONG", "/?session=people");
      await page.waitForTimeout(3500);
      check("a member from before: the app, never the session", (await page.locator("[data-session],[data-session-ask],[data-session-trail]").count()) === 0 && (await api("LONG")).me.session === undefined);
      check("and no answer for them", (await fetch(`${base}/api/table?session=1`, { headers: { cookie: `rn_table=${TOK.LONG}` } })).status === 404);
      await ctx.close();
      await setUp("NEW");
    });
    await served(dir, { RN_SESSION: "" }, async () => {
      const { ctx, page } = await open("NEW", "/?session=people");
      await page.locator("[data-first-home=on]").waitFor();
      check("switched off: the first Home as it is without it", (await page.locator("[data-session]").count()) === 0 && (await page.locator("[data-first-slack]").count()) === 1 && (await api("NEW")).me.session === undefined);
      await ctx.close();
    });
    rmSync(dir, { recursive: true, force: true });
  }
}
await browser.close();
fk.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
