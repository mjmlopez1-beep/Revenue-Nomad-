/**
 * The whole path, walked in a real browser as a new member walks it (owner, Dec 30, 2026): from Home, every step's own
 * button, in order, until the last one is done. A tap that leaves the screen as it was fails here, so no step can go dead.
 *
 *   npx tsx scripts/test-path-walk.mts                                   the words and the numbers, in process
 *   npm run build && PATH_WALK_PORT=7311 npx tsx scripts/test-path-walk.mts   and the walk: trial, Free and Pro, at 1440 and 390
 *   PATH_WALK_SHOTS=<dir>                                                pictures of each stop (made-up data)
 *
 * At each stop it also reads what the page says: the path stays on Home until its last step is done; the invite window
 * never opens by itself; counts agree; Warm Paths and Home open one note window, with Unlock email when Merlin has the
 * address. Every company, person and token is made up (scripts/homeLoopWorld.mts).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";
import { oneDay } from "./oneDay.mjs";

await oneDay(8); // Home's picks are a day's

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.PATH_WALK_PORT ?? 0);
const SHOTS = process.env.PATH_WALK_SHOTS ?? "";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
  return ok;
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-path-walk-"));
const done = () => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {}
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
};

/* ---------- 1. the words ---------- */
{
  const { nowClause } = await import("../lib/paths/index");
  const said = (l: string) => nowClause({ kind: "role", l } as never);
  check("a posting's label never lands inside its title", said("New fractional role: Head of Sales") === "posted an open fractional Head of Sales role" && said("New open role: VP Sales · 2 days ago") === "posted an open VP Sales role" && said("Contract role: RevOps Lead") === "posted an open contract RevOps Lead role", [said("New fractional role: Head of Sales"), said("Contract role: RevOps Lead")]);
  check("...a title that says it already says it once", said("New fractional role: Fractional CRO") === "posted an open Fractional CRO role", said("New fractional role: Fractional CRO"));
  check("...and a team being hired reads as one", said("Open now: 3 Sales roles") === "posted 3 Sales roles", said("Open now: 3 Sales roles"));
  const { heldEmailOf } = await import("../app/post/recipientModel");
  const rec = (s: string) => ({ p: { id: "p1", cells: { name: { s: "value", v: "Vera Tran" }, email: s === "value" ? { s, v: "vera@made-up.example" } : { s } } } }) as never;
  const held = (s: string, o: object = {}) => heldEmailOf({ hidden: false, name: "Vera Tran", people: [rec(s)], ...o });
  check("Merlin has the email, locked: found by name or by record, never at a locked company, never once it is open or missing", held("locked") === "p1" && held("locked", { name: "Someone Else", personId: "p1" }) === "p1" && held("locked", { hidden: true }) === null && held("value") === null && held("empty") === null && held("locked", { name: "Vera" }) === null);
  const D = await import("../lib/dayTypes");
  const d = { picks: [], follow: [], ready: true, targets: [{ co: { id: "c", name: "Harborline Data", locked: false }, entry: "e", day: "2026-12-30", added: "Added today", way: { kind: "know", head: "You know Vera, who decides.", button: "Write to Vera", nodes: [] } }], pipeline: [{ key: "reach", deals: [{}] }] } as never;
  check("the first target is named once; back on Home, the headline asks for its note", D.dayHead(d) === "Your first target is Harborline Data." && D.dayHead(d, true) === "Write to Vera about Harborline Data next.", D.dayHead(d, true));
  // Connect Slack opens set-up on Slack's step. React may draw it twice: the second draw read an address already put back, and opened step 1.
  const auto = readFileSync(path.join(ROOT, "app/onboard/AutoSetup.tsx"), "utf8");
  const fn = /(?:let slackSaid[^\n]*\n)?function slackReturn\(\)[\s\S]*?\n\}\n/.exec(auto)![0].replace(": string | null", "").replace(/: string \| null/g, "");
  const w = { location: { href: "https://merlin.example/?setup=slack" }, history: { state: null, replaceState: (_s: unknown, _t: string, to: string) => void (w.location.href = `https://merlin.example${to}`) } };
  const draws = new Function("window", "URL", `${fn}\nreturn [slackReturn(), slackReturn()];`)(w, URL);
  check("Connect Slack opens on Slack's step however often the page is drawn", draws.join() === "open,open" && !/setup=/.test(w.location.href), draws);
}

if (!PORT) {
  console.log("SKIP the walk in a browser: no PATH_WALK_PORT");
  done();
}
if (!check("there is a build to walk (npm run build)", existsSync(path.join(ROOT, ".next/BUILD_ID")))) done();

/* ---------- 2. the walk ---------- */

/** One fresh member a plan and a width: a walk uses its member up. */
const WALKS: { who: Who; plan: "trial" | "Pro" | "Free"; w: number }[] = [
  { who: "TRIAL", plan: "trial", w: 1440 },
  { who: "CAL", plan: "trial", w: 390 },
  { who: "NEW", plan: "Pro", w: 1440 },
  { who: "DAY1", plan: "Pro", w: 390 },
  { who: "FREE", plan: "Free", w: 1440 },
  { who: "CALM", plan: "Free", w: 390 },
];
const only = process.env.PATH_WALK_ONLY?.split(",");
const BASE = `http://localhost:${PORT}`;
{
  const DAY = 864e5;
  const now = Date.now();
  const iso = (x: number) => new Date(x).toISOString();
  writeWorld(dir);
  const [SF, F] = [path.join(dir, "intel-seed.json"), path.join(dir, "intel.json")];
  const [seed, s] = [JSON.parse(readFileSync(SF, "utf8")), JSON.parse(readFileSync(F, "utf8"))];
  const pro = s.billing.members[ID.NEW];
  for (const { who, plan } of WALKS) {
    const id = ID[who];
    // Set-up just done, and nothing else: no Slack, no network, no invite, no company opened, no deal.
    s.profiles[id] = { function: "Sales", title: "Fractional VP Sales", onboarded: true, icp: ICP };
    for (const k of ["pipeline", "paths", "network", "seen"]) delete s[k][id];
    // Free: Pro ran out. A trial that ends into Free has its own card in the path's place (scripts/test-aftertrial.mts).
    s.billing.members[id] =
      plan === "Pro" ? { ...pro } : plan === "trial" ? { trialStartedAt: iso(now - 36e5), trialEndsAt: iso(now + 14 * DAY), notices: { trialStartedSeen: iso(now) } } : { trialStartedAt: iso(now - 90 * DAY), trialEndsAt: iso(now - 76 * DAY), paidSince: iso(now - 76 * DAY), proUntil: iso(now - 10 * DAY), notices: { trialEndedSeen: iso(now) } };
  }
  // Who decides at these three has an email on Merlin, one a contact credit opens.
  for (const c of seed.contacts) if (["p_tom", "p_ivo", "p_ana"].includes(c.id)) c.fields.email = `${c.fields.name.split(" ")[0].toLowerCase()}@made-up.example`;
  writeFileSync(SF, JSON.stringify(seed));
  writeFileSync(F, JSON.stringify(s));
}
// Each walk knows fractionals of its own: someone another member invited is not offered again. example.com: an address under .example is taken for a test account and left out of the invites.
const csvOf = (k: string) =>
  [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  "Tom,Marshmade,https://www.linkedin.com/in/tom-mm,,Northwind Labs,CEO,04 Mar 2023",
  "Priya,Raman,https://www.linkedin.com/in/priya-mm,,Northwind Labs,Account Manager,04 Mar 2023",
  "Noor,Salem,https://www.linkedin.com/in/noor-mm,,Fernhill Data,Product Manager,02 Feb 2021",
  "Lena,Ortiz,https://www.linkedin.com/in/lena-mm,,Juniper Grid,Chief Revenue Officer,11 Jun 2022",
  `Ada,Pikemade,https://www.linkedin.com/in/ada-${k},ada.${k}@example.com,Pike Advisory,Fractional CMO,11 Jun 2022`,
  `Ben,Rowemade,https://www.linkedin.com/in/ben-${k},ben.${k}@example.com,Rowe Partners,Fractional CFO,11 Jun 2022`,
].join("\n");

// The invites go to a mail box on this machine, never out of it.
const mail = createServer((q, r) => (q.resume(), q.on("end", () => (r.writeHead(200, { "content-type": "application/json" }), r.end('{"id":"made-up"}')))));
await new Promise<void>((r) => mail.listen(0, "127.0.0.1", r));
const mailAt = (mail.address() as { port: number }).port;

const env: Record<string, string | undefined> = { ...process.env, ...worldEnv(dir, BASE), RN_JOBS: "0", GOOGLE_CLIENT_ID: "made-up", GOOGLE_CLIENT_SECRET: "made-up", SLACK_CLIENT_ID: "1.2", SLACK_CLIENT_SECRET: "made-up" };
for (const k of WORLD_UNSET) delete env[k];
delete env.DATABASE_URL;
Object.assign(env, { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "post@example.com", RN_EMAIL_API_URL: `http://127.0.0.1:${mailAt}/emails`, RN_WARM2: "1", RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_LOOK2: "1", RN_COMM3: "1", RN_MSG2: "1", RN_UI2: "on" });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
server.stdout?.on("data", (x) => (log += x));
server.stderr?.on("data", (x) => (log += x));
process.on("exit", () => server.kill("SIGTERM"));

let up = false;
for (let i = 0; i < 120 && !up; i++) (await new Promise((r) => setTimeout(r, 500)), (up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)));
if (!check(`the server started on ${PORT}`, up, log.slice(-900))) done();
const req = createRequire(import.meta.url);
const { chromium } = ((): any => {
  try {
    return req("playwright");
  } catch {
    return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
  }
})();
const browser = await chromium.launch();
const errors: string[] = [];

/** What the member has in front of them: the page's address, its headline and any window over it. */
const screen = (p: any): Promise<string> =>
  p.evaluate(() => {
    const seen = (e: Element) => e.getClientRects().length > 0;
    const t = (e: Element | undefined) => (e as HTMLElement | undefined)?.innerText.replace(/\s+/g, " ").trim().slice(0, 160) ?? "";
    return JSON.stringify([location.pathname + location.search, t([...document.querySelectorAll("main h1, h1")].filter(seen)[0]), [...document.querySelectorAll("[role=dialog]")].filter(seen).map(t)]);
  });
/** Tap, then wait for the screen to be another one. "" when it changed, else what is still there. */
async function tap(p: any, at: any): Promise<string> {
  const was = await screen(p);
  await at.click({ timeout: 15_000 });
  for (let i = 0; i < 60; i++) {
    await p.waitForTimeout(250);
    if ((await screen(p).catch(() => was)) !== was) return "";
  }
  return was;
}
const text = (p: any, sel = "body"): Promise<string> => p.locator(sel).first().innerText().then((x: string) => x.replace(/\s+/g, " "));
const windows = (p: any): Promise<string[]> => p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[role=dialog]")].filter((e) => e.getClientRects().length > 0).map((e) => e.innerText.replace(/\s+/g, " ")));

async function walk({ who, plan, w }: (typeof WALKS)[number]) {
  const at = `${plan} ${w}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, timezoneId: "UTC", deviceScaleFactor: 2, reducedMotion: "reduce", ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addCookies([{ name: "rn_table", value: TOK[who], url: BASE }]);
  // tsx names the functions it hands the page with a helper the page doesn't have.
  await ctx.addInitScript("window.__name = (f) => f;");
  // Nothing outside this machine is opened by a tap here.
  await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r: any) => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(25_000);
  p.on("pageerror", (e: Error) => errors.push(`${at}: ${e.message}`));
  p.on("response", (r: any) => r.status() >= 500 && errors.push(`${at}: ${r.status()} ${r.url()}`));
  let n = 0;
  const shot = async (name: string) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(SHOTS, `${plan.toLowerCase()}-${w}-${String(++n).padStart(2, "0")}-${name}.png`) });
  };
  const row = p.locator("[data-fold=path]");
  /** Home, opened fresh: "4/11" and the next step's button. */
  const home = async () => {
    await p.waitForTimeout(400);
    await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await p.locator("[data-day-head]").first().waitFor({ timeout: 40_000 });
    await p.waitForTimeout(900);
    const count = (await row.locator("[data-journey-count]").getAttribute("data-journey-count").catch(() => null)) ?? "";
    return { count, done: Number(count.split("/")[0]), says: (await row.count()) ? (await text(p, "[data-fold=path] .dl-q-t")) : "", go: row.locator("[data-fold-act]") };
  };
  /** Home, its next step, and that step's button: the screen must be another one after the tap. */
  const step = async (name: string, next: RegExp, /** The same place without the button, so one dead step doesn't hide what comes after it. */ by?: () => Promise<unknown>) => {
    const h = await home();
    const open = !(await windows(p)).length;
    check(`${at}, ${name}: Home shows the path and its next step, with a button`, open && /^\d+\/\d+$/.test(h.count) && next.test(h.says) && (await h.go.count()) === 1, [h.count, h.says, await windows(p)]);
    await shot(`home-${name}`);
    const still = (await h.go.count()) ? await tap(p, h.go) : "no button";
    check(`${at}, ${name}: the tap changes the screen`, !still, still);
    if (still) await by?.();
    await p.waitForTimeout(900);
    await shot(name);
    return h;
  };
  /** Every step still open, from See all steps: none of them may be dead. */
  const everyStep = async (when: string) => {
    await home();
    if (!(await row.count())) return void check(`${at}, ${when}: See all steps lists every open step, and each one's button changes the screen`, false, "the path is not on Home");
    await row.locator("[data-fold-more]").click();
    const keys: string[] = await row.locator("li[data-step][data-done='0']").evaluateAll((x: HTMLElement[]) => x.map((e) => e.dataset.step!));
    const dead: string[] = [];
    for (const k of keys) {
      await home();
      if ((await row.getAttribute("data-fold-open")) !== "1") await row.locator("[data-fold-more]").click();
      const b = row.locator(`li[data-step=${k}] button`).first();
      if (!(await b.count()) || (await tap(p, b))) dead.push(k);
    }
    check(`${at}, ${when}: See all steps lists every open step, and each one's button changes the screen`, keys.length > 0 && !dead.length, { keys, dead });
  };

  try {
    await everyStep("the first day");

    await step("slack", /Next: get company alerts in Slack/);
    await p.locator("text=/Step \\d+ of 11/").first().waitFor({ timeout: 60_000 });
    check(`${at}, slack: the tap opens Slack's own step, never the start of set-up`, /Step 4 of 11/.test(await text(p, "body")), (await text(p, "body")).slice(0, 200));
    await p.getByRole("button", { name: /by email/i }).first().click();
    await p.waitForTimeout(1500);

    await step("network", /Next: connect your network/);
    await p.locator("[role=dialog]").getByRole("button", { name: /LinkedIn/ }).first().click();
    await p.locator("[role=dialog] input[type=file]").first().setInputFiles({ name: "Connections.csv", mimeType: "text/csv", buffer: Buffer.from(csvOf(`${plan.toLowerCase()}${w}`)) });
    await p.locator(".cp-found").waitFor({ timeout: 60_000 });
    await p.waitForTimeout(1500);
    const found = await text(p, ".cp-found");
    const got = await p.evaluate(async () => {
      const [v, k] = await Promise.all(["/api/paths", "/api/paths?known=1"].map((u) => fetch(u).then((r) => r.json())));
      return { at: v.view?.knowAt as number, people: k.known?.count?.known as number };
    });
    const title = Number(/You know people at (\d+) companies\./.exec(found)?.[1] ?? 0);
    const listed = await p.locator(".cp-top li").count();
    const rest = Number((await p.locator("[data-found-rest]").getAttribute("data-found-rest").catch(() => null)) ?? 0);
    check(`${at}, the file is in: the headline is the server's count, and everyone counted is listed or said to be left out`, title > 0 && title === got.at && got.people === listed + rest, [title, got, listed, rest, found]);
    check(`${at}, the file is in: no place that is not there`, !/Tools/.test(found) && !/Next\./.test(found) && (await p.locator(".cp-found").getByRole("button", { name: "Done" }).count()) === 1, found);
    await shot("file-in");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(2500);
    check(`${at}, the result closed: no window opens by itself`, !(await windows(p)).length, await windows(p));

    await home();
    const picks = await text(p, "main");
    // A company shown without its name (Free) never says whether they know someone there: only opening it does.
    check(`${at}, the file is in: Home says who they know where, and never sends them to look at a company it names`, picks.split("Not now").every((r) => !/Open it to check who you know/.test(r) || /This company/.test(r)) && (plan !== "trial" ? /You have a connection there/ : /You know someone here/).test(picks), picks.slice(0, 500));
    if (w === 1440) {
      const tops: number[] = await p.evaluate(() => [...document.querySelectorAll(".dl-people .dl-who > :first-child")].map((e) => Math.round(e.getBoundingClientRect().top)));
      check(`${at}: the faces in Your Fractional Network sit on one line`, tops.length > 1 && new Set(tops).size === 1, tops);
    }
    await step("invite", /Next: invite fractionals/);
    await p.locator("[data-invite-many]").waitFor();
    const ask = await text(p, "[data-invite-known] h2");
    check(`${at}, the invite window says how many can be invited`, /^\d+ fractionals? you know (isn't|aren't) on Merlin yet\.$/.test(ask), ask);
    await p.locator("[data-invite-many]").click();
    await p.locator("[data-invites-sent]").waitFor();

    await step("explore", /Next: explore a company you have a warm way into/, () => p.goto(`${BASE}/?p=warm`));
    const card = p.locator(".w2-card", { hasText: "Northwind Labs" }).first();
    await card.waitFor();
    const fact = (await card.locator("h2").innerText()).replace(/\s+/g, " ");
    check(`${at}, Warm Paths: the posting reads as one sentence`, !/role:/i.test(fact) && /^Northwind Labs .+\.$/.test(fact), fact);
    const opens = !(await tap(p, card.locator("h2 button, h2").first())) && /[?&]c=/.test(p.url());
    check(`${at}, Warm Paths: the company's headline opens it`, opens, p.url());
    if (!opens) await p.goto(`${BASE}/?c=c_lpnorthwind`);
    const coUrl = p.url();
    await p.waitForTimeout(2500);
    await shot("company");

    await step("pipeline", /Next: add your first target/, () => p.goto(coUrl));
    await p.getByRole("button", { name: /Add to pipeline/ }).first().click();
    await p.waitForTimeout(2500);
  } catch (e) {
    check(`${at}: the walk goes on`, false, [(e as Error).message.slice(0, 300), p.url(), (await windows(p).catch(() => [])).map((x) => x.slice(0, 200))]);
    await shot("stuck");
    return ctx.close();
  }

  try {
    const first = await home();
    const head1 = await text(p, "[data-day-head]");
    check(`${at}, the first target is in: the path stays on Home`, /^\d+\/\d+$/.test(first.count) && first.done >= 8 && (await first.go.count()) === 1, [first.count, first.says]);
    await shot("home-first-target");
    await home();
    const head2 = await text(p, "[data-day-head]");
    check(`${at}, back on Home: the headline moves on to the next step`, /^Your first target is /.test(head1) && !/^Your first target is /.test(head2), [head1, head2]);
    await shot("home-second-visit");
    await everyStep("after the first target");

    // The note, from Home and from Warm Paths: one window, the same words.
    const noteAt = async () => {
      const d = p.locator("[role=dialog]").last();
      await d.locator("textarea").first().waitFor();
      await p.waitForTimeout(1200);
      return { cls: ((await d.getAttribute("class")) ?? "").split(" ").filter((c: string) => /sheet/.test(c)).join(" "), body: await d.locator("textarea").evaluateAll((x: HTMLTextAreaElement[]) => x.map((e) => e.value).sort((a, b) => b.length - a.length)[0]), said: (await d.innerText()).replace(/\s+/g, " "), unlock: await d.getByRole("button", { name: /Unlock .*email/ }).count() };
    };
    await home();
    await p.locator("[data-target-go]").first().click();
    const fromHome = await noteAt();
    await shot("note-home");
    // Closing a window steps the address back: that finishes before the next page is asked for.
    await p.keyboard.press("Escape");
    await p.waitForTimeout(1000);
    await p.goto(`${BASE}/?p=warm`, { waitUntil: "domcontentloaded" });
    const go = p.locator(".w2-card", { hasText: "Northwind Labs" }).first().locator("> .m-btn");
    await go.waitFor();
    await go.click();
    const fromWarm = await noteAt();
    await shot("note-warm-paths");
    check(`${at}: Home and Warm Paths open one note window with the same note`, fromHome.cls === fromWarm.cls && fromHome.body === fromWarm.body && fromHome.body.length > 40, [fromHome, fromWarm]);
    check(`${at}: Merlin has the email, so the note offers it and never says there is none`, [fromHome, fromWarm].every((x) => x.unlock === 1 && !/No email yet/.test(x.said)), [fromHome.said.slice(0, 400), fromWarm.said.slice(0, 400)]);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(1000);

    // What is left: the email, and the note marked as sent. Opening the note did the draft step.
    const h9 = await step("send", /Next: send your note to the decision maker/, () => p.locator("[data-target-go]").first().click());
    check(`${at}: opening the note did the draft step`, h9.done === first.done + 1, [first.count, h9.count]);
    const sheet = p.locator("[role=dialog]").first();
    await sheet.getByRole("button", { name: /Unlock .*email/ }).click();
    // The price is asked once more, and that Yes opens it.
    const yes = p.locator("[role=dialog]", { hasText: /for 3 credits\?/ }).last();
    await yes.getByRole("button", { name: "Unlock email" }).click();
    const unlocked = await p.waitForFunction(() => /made-up\.example/.test([...document.querySelectorAll<HTMLElement>("[role=dialog]")].map((e) => e.innerText + [...e.querySelectorAll("input")].map((i) => i.value).join(" ")).join(" ")), null, { timeout: 20_000 }).then(() => true, () => false);
    const typed = await sheet.locator("textarea").evaluateAll((x: HTMLTextAreaElement[]) => x.map((e) => e.value).sort((a, b) => b.length - a.length)[0] ?? "").catch(() => "");
    check(`${at}: Unlock email puts the address in the note, and the note stays`, unlocked && typed === fromHome.body, [unlocked, typed.slice(0, 80), (await windows(p)).map((x) => x.slice(0, 300))]);
    await shot("unlocked");
    const h10 = await step("sent", /Next: send your note to the decision maker/, () => p.locator("[data-target-go]").first().click());
    check(`${at}: one step is left, and the path is still on Home`, h10.done === 10, h10.count);
    await p.locator("[role=dialog]").last().getByRole("button", { name: "Mark as sent" }).click();
    await p.waitForTimeout(2500);
    const end = await home();
    check(`${at}: the last step is done, and only then the path leaves Home`, end.count === "", [end.count, end.says]);
    await shot("home-done");

    await p.keyboard.press("Escape");
    await p.waitForTimeout(1000);
    await p.goto(`${BASE}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    await p.locator("main h1").first().waitFor();
    await p.waitForTimeout(3000);
    const pipe = await text(p, "main");
    check(`${at}: Pipeline's first open is the member's own deal, not Money's set-up`, /Northwind Labs/.test(pipe) && !/when your income will drop/.test(pipe), pipe.slice(0, 300));
    await shot("pipeline");
  } catch (e) {
    check(`${at}: the walk goes on`, false, [(e as Error).message.slice(0, 300), p.url(), (await windows(p).catch(() => [])).map((x) => x.slice(0, 200))]);
    await shot("stuck");
  }
  await ctx.close();
}

try {
  // Each plan's two widths one after the other, the three plans side by side: every walk has a member of its own.
  const lanes = ["trial", "Pro", "Free"].map((plan) => WALKS.filter((x) => x.plan === plan && (!only || only.includes(`${x.plan}-${x.w}`))));
  await Promise.all(lanes.map(async (lane) => {
    for (const x of lane) await walk(x);
  }));
  check("no page broke and no answer failed on the way", !errors.length, errors.slice(0, 6));
} finally {
  await browser.close();
  server.kill("SIGTERM");
  mail.close();
}
done();
