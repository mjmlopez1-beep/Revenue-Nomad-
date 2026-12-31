/**
 * "Your pods can see these people's names." switched off in Connect Google's pop-up stays off, in a real browser at 390 and 1280 on the built app
 * (app/post/network/GoogleAsk.tsx, googleStart.ts). Made-up members, a made-up Google.
 *
 *   npm run build && GNO_PORT=5671 npx tsx scripts/test-google-no.mts       (SHOT=<folder> keeps pictures, W=<widths>)
 *
 *  1. Off, to Google, back with nothing: the pop-up opens again with it off, and "Try Google again" doesn't say yes.
 *  2. Off holds through a reload, closing the pop-up, another page's button, Google's own no, and the guided first session.
 *  3. On again is kept the same way.
 *  4. The next person signed in in this browser starts as anyone does.
 *  5. A no the server knows starts it off, in any tab: one pod, or a Google connected without it.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Page } from "playwright";
import { ID, TOK, WORLD_UNSET, worldEnv, type Who } from "./homeLoopWorld.mts";
import { CLIENT, editState, fakes, writeSession } from "./sessionWorld.mts";
import { findPlaywright } from "./perf-pages.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.GNO_PORT ?? process.env.PORT ?? 5671);
const base = `http://localhost:${PORT}`;
const SHOT = process.env.SHOT;
if (SHOT) mkdirSync(SHOT, { recursive: true });
let ok = 0;
let bad = 0;
const check = (name: string, pass: unknown, got?: unknown) => {
  if (pass) (ok++, console.log(`PASS ${name}`));
  else (bad++, console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got)?.slice(0, 600)));
};
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}
const pw = findPlaywright();
if (!pw) {
  console.log("SKIP test-google-no: no browser here");
  process.exit(0);
}

/* ---------- three members: Vera (NEW), the next person in the browser (AWAY), and who leads the pod (CAL) ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-gno-"));
writeSession(dir);
editState(dir, "NEW", (_p, s) => {
  s.grow ??= {};
  s.grow.agreed = { ...s.grow.agreed, ...Object.fromEntries((["NEW", "AWAY"] as Who[]).map((k) => [ID[k], { v: "1.15", at: new Date(Date.now() - 86_400_000).toISOString(), how: "join", google: [] }])) };
});
const fk = await fakes();
const env: NodeJS.ProcessEnv = { ...process.env, ...worldEnv(dir, base) };
for (const k of [...WORLD_UNSET, "DATABASE_URL", "RN_SETUP3", "RN_HOME3", "RN_FIRST_REPLY", "RN_LANDING"]) delete env[k];
Object.assign(env, fk.env, { RN_FIRSTDAY: "1", RN_SESSION: "1", RN_WARM2: "1", RN_COMM3: "1", RN_POD_REACH: "1", RN_GOOGLE_VERIFIED: "1" });
let log = "";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));
process.on("exit", () => {
  server.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
});
let up = false;
for (let i = 0; i < 200 && !up && server.exitCode === null; i++) if (!(up = await fetch(`${base}/api/health`).then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 400));
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${log.slice(-1500)}`);
  process.exit(1);
}
const ask = async (k: Who, url: string, body?: object): Promise<any> => {
  const r = await fetch(base + url, { method: body ? "POST" : "GET", headers: { cookie: `rn_table=${TOK[k]}`, origin: base, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
  return r.json().catch(() => null);
};
const act = (k: Who, action: object) => ask(k, "/api/table", { action });
for (const k of ["NEW", "AWAY", "CAL"] as Who[]) {
  const name = (await ask(k, "/api/table")).me.name;
  await act(k, { type: "add", company: CLIENT, newEngagement: true, engagementFields: { operator: name, function: "Sales", role: "Fractional VP Sales", status: "Active", start: "2026-02" }, operatorMemberId: "me" });
  await act(k, { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["11–50", "51–200"], countries: ["United States"], businessModel: ["B2B"] }, setupLater: false, firstday: true });
  const f = await ask(k, "/api/table?firstday=step");
  if (f.picks?.[0]) await act(k, { type: "unlock", entity: "company", id: f.picks[0].id, field: "identity", setup: "firstday" });
  await act(k, { type: "firstday", op: "done" });
}
const pod: string = (await ask("CAL", "/api/pods", { op: "start", name: "Harbor Five" }))?.pod;
check("the pod is there", !!pod);
const join = async (k: Who, share: boolean) => ask(k, "/api/pods", { op: "join", pod, link: (await ask("CAL", `/api/pods?pod=${pod}`)).pod.link, share });
const leave = (k: Who) => ask(k, "/api/pods", { op: "leave", pod });

/* ---------- the browser ---------- */
const browser = await pw.chromium.launch();
const START = /\/api\/integrations\/google\/start/;
for (const w of (process.env.W ?? "390,1280").split(",").map(Number)) {
  const phone = w < 800;
  const went: string[] = [];
  const open = async (k: Who) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, reducedMotion: "reduce", deviceScaleFactor: SHOT ? 2 : 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: base }]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(25_000);
    // Google's own page that never comes back: the address is kept, and nothing answers.
    await page.route(START, (r) => (went.push(new URL(r.request().url()).search), r.fulfill({ contentType: "text/html", body: "<h1>Google hasn't verified this app</h1>" })));
    return { ctx, page };
  };
  const dlg = (p: Page) => p.locator("[data-google-ask]");
  const sw = (p: Page) => dlg(p).getByRole("switch", { name: "Your pods can see these people's names." });
  const isOn = async (p: Page) => (await sw(p).waitFor(), (await sw(p).getAttribute("aria-checked")) === "true");
  const warm = (p: Page) => p.goto(`${base}/?p=warm`, { waitUntil: "domcontentloaded" });
  const connect = async (p: Page) => {
    await p.getByRole("button", { name: /^Connect Google$/ }).locator("visible=true").first().click();
    await dlg(p).waitFor();
  };
  const settings = async (p: Page) => {
    await p.goto(`${base}/?p=settings&sec=conn&open=google`, { waitUntil: "domcontentloaded" });
    await p.locator("#conn-google [role=switch]").first().click();
    await dlg(p).waitFor();
  };
  const go = async (p: Page) => {
    went.length = 0;
    await dlg(p).locator("[data-google-go]").click();
    await p.getByRole("heading", { name: "Google hasn't verified this app" }).waitFor();
    return went[0];
  };
  const stuck = (p: Page) => p.locator("[data-google-ask=stuck]").waitFor();
  const shot = async (p: Page, n: string) => SHOT && (await p.waitForTimeout(500), await p.screenshot({ path: path.join(SHOT, `${n}-${w}.png`) }));
  const step = async (name: string, f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      check(`${w} ${name}: the walk ends`, false, String(e).slice(0, 500));
    }
  };

  const { ctx, page } = await open("NEW");
  await step("to Google and back", async () => {
    await warm(page);
    await connect(page);
    check(`${w} the switch comes on`, await isOn(page));
    await sw(page).click();
    check(`${w} off: Google's address doesn't say yes`, !/pods=1/.test(await go(page)), went);
    await warm(page);
    await stuck(page);
    await shot(page, "back-off");
    check(`${w} back from Google with nothing: still off`, !(await isOn(page)));
    check(`${w} and Try Google again doesn't say yes`, !/pods=1/.test(await go(page)), went);
  });
  await step("reload, close, another button", async () => {
    await warm(page);
    await stuck(page);
    await page.reload({ waitUntil: "domcontentloaded" });
    await connect(page);
    check(`${w} a reload: off`, !(await isOn(page)));
    await page.keyboard.press("Escape");
    await dlg(page).waitFor({ state: "detached" });
    await connect(page);
    check(`${w} closed and opened: off`, !(await isOn(page)));
    await settings(page);
    check(`${w} from Settings: off`, !(await isOn(page)));
    check(`${w} and Continue there doesn't say yes`, !/pods=1/.test(await go(page)), went);
  });
  await step("the first session", async () => {
    await page.goto(`${base}/?session=people`, { waitUntil: "domcontentloaded" });
    await stuck(page);
    check(`${w} the first session, back from Google: off`, !(await isOn(page)));
    const to = await go(page);
    check(`${w} and it comes back to the session without a yes`, /from=session/.test(to) && !/pods=1/.test(to), to);
    await page.goto(`${base}/?session=people`, { waitUntil: "domcontentloaded" });
    await stuck(page);
    await page.keyboard.press("Escape");
    await page.locator("[data-session-google]").click();
    check(`${w} the session's own button: off`, !(await isOn(page)));
  });
  await step("Google's own no", async () => {
    await page.unroute(START);
    fk.mode.google = "denied";
    await dlg(page).locator("[data-google-go]").click();
    await page.waitForURL(/session=people/);
    await page.locator(".gsn-oops").waitFor();
    await page.locator("[data-session-google]").click();
    check(`${w} cancelled at Google: off`, !(await isOn(page)));
    fk.mode.google = "ok";
    await page.route(START, (r) => (went.push(new URL(r.request().url()).search), r.fulfill({ contentType: "text/html", body: "<h1>Google hasn't verified this app</h1>" })));
  });
  await step("on again", async () => {
    await sw(page).click();
    check(`${w} on again: the address says yes`, /pods=1/.test(await go(page)), went);
    await warm(page);
    await stuck(page);
    check(`${w} and back from Google it is on`, await isOn(page));
    await sw(page).click();
    check(`${w} off once more`, !(await isOn(page)));
  });
  await step("the next person", async () => {
    await ctx.addCookies([{ name: "rn_table", value: TOK.AWAY, url: base }]);
    await warm(page);
    await connect(page);
    check(`${w} the next person in this browser starts as anyone does`, await isOn(page));
  });
  await ctx.close();
  await step("a no the server knows", async () => {
    await join("NEW", false);
    const b = await open("NEW");
    await warm(b.page);
    await connect(b.page);
    check(`${w} a no to a pod: off, in a tab that never heard it`, !(await isOn(b.page)));
    await shot(b.page, "server-no");
    await sw(b.page).click();
    check(`${w} their own tap turns it on`, (await isOn(b.page)) && /pods=1/.test(await go(b.page)), went);
    await b.ctx.close();
    await leave("NEW");
    const c = await open("NEW");
    await warm(c.page);
    await connect(c.page);
    check(`${w} out of that pod: on`, await isOn(c.page));
    await c.ctx.close();
  });
}
await browser.close();
fk.close();
if (bad && process.env.LOG) console.log(log.slice(-3000));
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
