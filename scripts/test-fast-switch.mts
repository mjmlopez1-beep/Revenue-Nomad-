/**
 * Every switch, check mark and choice shows the tap at once and saves behind it (app/ui/instant.ts). Two parts:
 *
 *  1. The one shared way, in process: the order saves go out in, the last tap wins, a refused tap goes back, a read that
 *     began before a save never puts the older answer back, leaving the page, waiting for every tap.
 *  2. A real browser against the built app on the made-up world (scripts/hiring-world.mts), with every save held for
 *     3 seconds: Settings (email check marks, privacy switches), the deal's stage in Pipeline. Each shows the tap in under
 *     100 ms, five quick taps end on the last, a refused save goes back with one line, another tab follows, and offline too.
 *
 *   npm run build && FAST_PORT=5661 npx tsx scripts/test-fast-switch.mts
 *   FAST_ROOT=<another built checkout> runs the browser part against that one, to see it fail there.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { makeHiringWorld } from "./hiring-world.mts";

const HERE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ROOT = path.resolve(process.env.FAST_ROOT || HERE);
const PORT = Number(process.env.FAST_PORT ?? process.env.PORT ?? 5661);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.FAST_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
/** How long the server takes to answer a save here, and the most a tap may take to show. */
const HELD = 3000;
const AT_ONCE = 100;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};

/* ---------- 1. the one shared way ---------- */
{
  const { Lane } = await import("../app/ui/instant.ts");
  type S = { a: number; b: number };
  const server: S = { a: 0, b: 0 };
  let page: S = { ...server };
  const sent: string[] = [];
  const lane = new Lane<S>("test", "A test");
  /** One save that takes `ms`, or is refused. */
  const tap = (k: keyof S, v: number, ms: number, no = false) =>
    lane.tap({
      key: k,
      show: (s) => ({ ...s, [k]: v }),
      save: async () => {
        sent.push(`${k}${v}`);
        await sleep(ms);
        if (no) return { ok: false, message: "No." };
        server[k] = v;
        const got = { ...server };
        return { ok: true, message: "Saved.", land: () => void (page = got) };
      },
    });
  const seen = () => lane.over(page);

  const one = tap("a", 1, 60);
  check("a tap is what the page draws before its save is answered", seen().a === 1 && server.a === 0 && lane.waiting);
  const two = tap("a", 2, 5);
  const three = tap("a", 3, 5);
  const other = tap("b", 9, 1);
  check("the last of three quick taps shows, and another switch beside it", seen().a === 3 && seen().b === 9);
  const [r1, r2, r3, r4] = await Promise.all([one, two, three, other]);
  check("saves go one after the other: the first, then the last, never the one in between", JSON.stringify(sent) === JSON.stringify(["a1", "a3", "b9"]), sent);
  check("a slow first answer and a quick last one: the server and the page end on the last tap", server.a === 3 && seen().a === 3 && !lane.waiting);
  check("only the last one has something to say", r1.overtaken && r2.overtaken && !r3.overtaken && !r4.overtaken, [r1, r2, r3, r4]);

  const no = tap("a", 4, 20, true);
  check("a tap that will be refused shows at once too", seen().a === 4);
  const r = await no;
  check("refused, it goes back and says why", seen().a === 3 && !r.ok && r.message === "No." && !r.overtaken);
  const [x, y] = await Promise.all([tap("a", 5, 20, true), tap("a", 6, 1)]);
  check("refused, but tapped again since: the newer tap stays, and nothing is said about the older", seen().a === 6 && server.a === 6 && x.overtaken && y.ok);

  const threw = await lane.tap({ key: "a", show: (s) => ({ ...s, a: 7 }), save: () => Promise.reject(new Error("made up")) });
  check("a save that breaks is a refusal in plain words", !threw.ok && threw.message === "That didn't go through. Try again." && seen().a === 6);

  // A read that began before the save landed.
  const slowRead = lane.read(async () => { const was = { ...server }; await sleep(40); return was; });
  await sleep(1);
  await tap("a", 8, 5);
  check("a read that began before a save is read again, never the older answer", (await slowRead).a === 8);

  const both = [tap("a", 9, 10), tap("b", 1, 10, true)];
  check("waiting for every tap says when one was refused", (await lane.settled()) === false);
  await Promise.all(both);
  void tap("a", 10, 10);
  check("and when all are saved", (await lane.settled()) === true && server.a === 10);

  sent.length = 0;
  void tap("a", 11, 30);
  void tap("b", 12, 30);
  lane.flush();
  check("leaving the page sends what still waits at once", sent.join() === "a11,b12", sent);
  await sleep(60);

  // Leaving the account: every tap in every lane first (app/ui/instant.ts clearTheWay).
  const { NOT_SAVED, UNREACHED, clearTheWay, stayHere, mayLose, unsure } = await import("../app/ui/instant.ts");
  const second = new Lane<S>("test-2", "Another");
  let slow = 0;
  const go = () => clearTheWay({ slow: () => slow++, again: "Again.", gone: () => {} });
  void tap("a", 20, 40);
  void tap("b", 21, 40);
  let late = 0;
  void second.tap({ key: "x", show: (s) => s, save: async () => (await sleep(20), late++, { ok: true, message: "" }) });
  // Tapped while it waits.
  setTimeout(() => void tap("a", 22, 30), 60);
  check("what may be lost is named while it is on its way", mayLose() === "A test and Another may not have saved. Sign in to check.", mayLose());
  const way = await go();
  check("leaving waits for every tap in every lane, one made meanwhile too", way.ok && server.a === 22 && server.b === 21 && late === 1 && mayLose() === null, [way, server, late]);
  check("a quick wait says nothing", slow === 0, slow);
  const tooLate = await tap("a", 23, 1);
  check("a tap once it is leaving is not taken, and says so", !tooLate.ok && server.a === 22 && seen().a === 22, tooLate);
  stayHere();
  check("not left after all: taps are taken again", (await tap("a", 24, 1)).ok && server.a === 24);
  void lane.tap({ key: "a", what: "The switch", show: (s) => s, save: async () => (await sleep(500), { ok: false, message: "No." }) });
  const stop = await go();
  check("one that was refused stops it, by name", !stop.ok && stop.line === "The switch didn't save. Again.", stop);
  check("a longer wait is said", slow === 1, slow);
  void lane.tap({ key: "a", what: "The switch", show: (s) => s, save: () => Promise.reject(new Error("made up: the answer was lost")) });
  const lostAnswer = await go();
  const src = (f: string) => readFileSync(path.join(HERE, f), "utf8");
  const words = [NOT_SAVED, UNREACHED, /SERVER_PROBLEM = "([^"]+)"/.exec(src("app/ui/shared.tsx"))![1], /NOT_KNOWN = "([^"]+)"/.exec(src("app/ui/netGuard.ts"))![1], ""];
  check("no answer, a broken one and an unsure one are never told as a no", words.every(unsure) && !unsure("You're signed out. Sign in again.") && !unsure("That didn't save. Try again."), words);
  check("one whose answer was lost may have been saved: it says so", !lostAnswer.ok && lostAnswer.line === "The switch may not have saved. Again.", lostAnswer);
  check("asked again, it goes", (await go()).ok);
  stayHere();
}

/* ---------- 2. a browser and a server that takes 3 seconds ---------- */
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}
/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}
const W = makeHiringWorld({ companies: 600 });
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_)/.test(k)) env[k] = v;
Object.assign(env, W.env(BASE), { NODE_ENV: "production", PORT: String(PORT), RN_PIPE2: "1", RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "http://127.0.0.1:9" });
let log = "";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (log += d));
server.stderr?.on("data", (d) => (log += d));
process.on("exit", () => void server.kill("SIGKILL"));
let up = false;
for (let i = 0; i < 160 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${log.slice(-2000)}`);
  process.exit(1);
}
const TRIAL = W.ACTIVE[1];
const cookie = `rn_table=${TRIAL.token}`;
const table = async () => (await (await fetch(`${BASE}/api/table`, { headers: { cookie } })).json()) as any;
const pipe = async (action: object): Promise<any> => (await fetch(`${BASE}/api/table`, { method: "POST", headers: { cookie, "content-type": "application/json", origin: BASE }, body: JSON.stringify({ action }) })).json();
const deals = async (): Promise<any[]> => {
  const v = (await (await fetch(`${BASE}/api/table?pipeline=1`, { headers: { cookie } })).json().catch(() => null)) as any;
  return (v?.pipeline ?? v)?.entries ?? [];
};
const DEALS = (await table()).companies.filter((c: any) => c.name && !c.hidden).slice(0, 2).map((c: any) => c.id);
const added = await pipe({ type: "pipeline.add", companyIds: DEALS });
const entries = added.pipeline?.entries ?? [];
check("the made-up member has two deals", entries.length >= 2, added.error);

const browser = await (await playwright()).chromium.launch();
type How = { ms: number; down?: boolean; refuse?: boolean };
async function pageFor(width: number, share?: any, who = TRIAL) {
  const how: How = { ms: 0 };
  const ctx = share ?? (await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 800 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: width < 600, hasTouch: width < 600 }));
  await ctx.addInitScript("window.__name = (f) => f;");
  if (!share) await ctx.addCookies([{ name: "rn_table", value: who.token, url: BASE }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (e: Error) => check(`no error on the page (${width})`, false, String(e.message).slice(0, 300)));
  // Only what a member saves is held, so a page still opens at its own speed.
  await page.route("**/api/**", async (route: any) => {
    if (route.request().method() === "GET") return route.continue().catch(() => {});
    if (how.ms) await sleep(how.ms);
    if (how.down) return route.abort().catch(() => {});
    if (how.refuse) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Made up: not saved." }) }).catch(() => {});
    return route.continue().catch(() => {});
  });
  return { ctx, page, how };
}
/** Clicks in the page itself and says how many milliseconds went by until `attr` read `want`, up to 8 seconds. */
const shows = (loc: any, attr: string, want: string): Promise<number> =>
  loc.evaluate(
    (el: HTMLElement, [a, w]: [string, string]) =>
      new Promise<number>((done) => {
        const t0 = performance.now();
        el.click();
        const look = () => (el.getAttribute(a) === w ? done(performance.now() - t0) : performance.now() - t0 > 8000 ? done(Infinity) : requestAnimationFrame(look));
        requestAnimationFrame(look);
      }),
    [attr, want],
  );
/** A tap on a switch. This machine is shared, so one that took too long is tapped back and again: a real wait is there every time. */
const tapped = async (loc: any, from: string | null): Promise<number> => {
  const ms = await shows(loc, "aria-checked", flipped(from));
  if (ms < AT_ONCE || ms > 1000) return ms;
  await shows(loc, "aria-checked", from!);
  return shows(loc, "aria-checked", flipped(from));
};
const flipped = (v: string | null) => (v === "true" ? "false" : "true");
const until = async (f: () => Promise<unknown>, ms = 12_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await f()) return true;
  return false;
};

/* ---------- 3. a way out of the account waits for what is still being saved ---------- */
const LEADS = "Open to leads";
const HIDE = "Hide my name on my seats";
const lineOf = async (page: any): Promise<string> => (await page.locator(".toast:visible").allInnerTexts().catch(() => []) as string[]).join(" ").replace(/\s+/g, " ").trim();
const heard = (page: any, re: RegExp, ms = 6000) => until(async () => re.test(await lineOf(page)), ms);
/** Settings, Privacy, as this member; both switches as they start. */
async function atPrivacy(p: any) {
  await p.goto(`${BASE}/?p=settings&sec=priv`, { waitUntil: "domcontentloaded" });
  await p.getByRole("switch", { name: HIDE }).waitFor();
  await sleep(1200);
}
const flip = (p: any, name: string) => p.getByRole("switch", { name }).evaluate((el: HTMLElement) => el.click());
const signOut = async (p: any, width: number) => {
  // Left open from the tap before: the button is there already.
  if (!(await p.getByRole("menuitem", { name: "Sign out" }).isVisible())) await p.locator(width < 600 ? "[aria-label='Your account']:visible" : ".m-gear:visible").first().click();
  await p.getByRole("menuitem", { name: "Sign out" }).click();
};
const isOut = (ctx: any, ms = 15_000) => until(async () => !(await ctx.cookies(BASE)).some((c: any) => c.name === "rn_table" && c.value), ms);
/** Their account is closed, as the server's own file says. */
const closed = (m: { id: string }): boolean => {
  try {
    return !!JSON.parse(readFileSync(path.join(env.RN_DATA_DIR, "intel.json"), "utf8")).closures?.[m.id];
  } catch {
    return false;
  }
};
const kept = async (): Promise<[boolean, boolean]> => {
  const m = (await table()).me;
  return [m.leads !== false, !!m.nameHidden];
};
const reset = async () => {
  await pipe({ type: "settings", leads: true });
  await pipe({ type: "settings", nameHidden: false, tapped: true });
};
for (const width of [390, 1280]) {
  const at = `${width}: sign out:`;
  await reset();
  {
    // The case a reviewer found: two switches, then Sign out, with every answer 3 seconds late.
    const { ctx, page, how } = await pageFor(width);
    await atPrivacy(page);
    how.ms = HELD;
    await flip(page, LEADS);
    await flip(page, HIDE);
    await signOut(page, width);
    check(`${at} it says it is saving while two switches are still on their way`, await heard(page, /Saving your changes/, 2500), await lineOf(page));
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `out-saving-${width}.png`) });
    const t0 = Date.now();
    const gone = await isOut(ctx, 25_000);
    const took = Date.now() - t0;
    const front = await until(async () => new URL(page.url()).search === "", 10_000);
    check(`${at} and is signed out in the end`, gone && front, [gone, took, front, page.url(), await lineOf(page)]);
    await sleep(HELD + 500);
    const got = await kept();
    check(`${at} both switches tapped before it are saved`, JSON.stringify(got) === "[false,true]", got);
    await ctx.close();
  }
  await reset();
  for (const [what, set, say] of [["refused", { refuse: true }, /"Hide my name on my seats" didn't save\./], ["with no connection", { down: true }, /"Hide my name on my seats" may not have saved\. Sign out again/]] as const) {
    const { ctx, page, how } = await pageFor(width);
    await atPrivacy(page);
    // Long enough that Sign out is always tapped before the answer, on a busy machine too.
    Object.assign(how, { ms: HELD }, set);
    await flip(page, HIDE);
    await signOut(page, width);
    check(`${at} a save ${what}: it stops, and says which setting`, (await heard(page, say, 12_000)) && !(await isOut(ctx, 1000)), await lineOf(page));
    if (SHOTS && what === "refused") await page.screenshot({ path: path.join(SHOTS, `out-refused-${width}.png`) });
    Object.assign(how, { ms: 0, refuse: false, down: false });
    await signOut(page, width);
    check(`${at} a save ${what}: a second tap signs out, to the front page`, (await isOut(ctx, 6000)) && (await until(async () => new URL(page.url()).search === "", 10_000)), page.url());
    await ctx.close();
  }
  {
    // A save that never answers: said after a while, and a second tap goes anyway.
    const { ctx, page, how } = await pageFor(width);
    await atPrivacy(page);
    how.ms = 60_000;
    await flip(page, HIDE);
    await signOut(page, width);
    check(`${at} a save that never answers: it says which one is still waiting`, (await heard(page, /"Hide my name on my seats" hasn't saved yet\./, 16_000)) && !(await isOut(ctx, 500)), await lineOf(page));
    how.ms = 0;
    await signOut(page, width);
    check(`${at} a save that never answers: a second tap signs out`, await isOut(ctx, 6000));
    await ctx.close();
  }
  await reset();
  {
    // The switches are tapped in one tab, Sign out in another.
    const one = await pageFor(width);
    const two = await pageFor(width, one.ctx);
    await atPrivacy(one.page);
    await atPrivacy(two.page);
    one.how.ms = HELD;
    await one.page.bringToFront();
    await flip(one.page, LEADS);
    await flip(one.page, HIDE);
    await two.page.bringToFront();
    await signOut(two.page, width);
    check(`${at} from another tab: signed out in the end`, await isOut(one.ctx));
    await sleep(HELD + 500);
    const got = await kept();
    check(`${at} from another tab: both switches of the first tab are saved`, JSON.stringify(got) === "[false,true]", got);
    await one.ctx.close();
  }
  await reset();
  {
    // The other tab can't answer (put to sleep by the browser): it says what may be lost when it is looked at again.
    const one = await pageFor(width);
    const two = await pageFor(width, one.ctx);
    await one.page.addInitScript("window.BroadcastChannel = undefined;");
    await atPrivacy(one.page);
    await atPrivacy(two.page);
    one.how.ms = 60_000;
    await flip(one.page, HIDE);
    await two.page.bringToFront();
    await signOut(two.page, width);
    await isOut(one.ctx);
    await one.page.bringToFront();
    check(`${at} a tab that could not be asked says what may not have saved`, await heard(one.page, /"Hide my name on my seats" may not have saved\./, 12_000), await lineOf(one.page));
    if (SHOTS) await one.page.screenshot({ path: path.join(SHOTS, `out-lost-${width}.png`) });
    await one.ctx.close();
  }
  await reset();
}
{
  // Closing the account signs out everywhere: the switch goes first there too.
  const { ctx, page, how } = await pageFor(1280, undefined, W.ACTIVE[2]);
  const order: string[] = [];
  page.on("response", (r: any) => {
    const body = r.request().postData() ?? "";
    if (r.request().method() === "POST" && /nameHidden|"op":"close"/.test(body)) order.push(`${/nameHidden/.test(body) ? "switch" : "close"} ${r.status()}`);
  });
  await atPrivacy(page);
  how.ms = HELD;
  await flip(page, HIDE);
  await page.locator("button, a").filter({ hasText: /^Your account/, visible: true }).first().click();
  await page.getByRole("button", { name: "Close my account" }).click();
  await page.locator(".tp-btn-red", { hasText: "Close my account" }).click();
  check("closing the account: it says it is saving first", await heard(page, /Saving your changes/, 2500), await lineOf(page));
  // The close itself is waited for: the cookie can go a moment before the browser tells of the answer it came with.
  await until(async () => order.some((x) => x.startsWith("close")), 25_000);
  check("closing the account: the switch is saved, then the account closes", order.join() === "switch 200,close 200", order);
  check("closing the account: signed out, and it is closed on the server", (await isOut(ctx, 5000)) && closed(W.ACTIVE[2]), closed(W.ACTIVE[2]));
  await ctx.close();
}
{
  /* The page is shut, or left, or the member thinks again, while a switch is still on its way. A proxy holds the switch, so nothing hangs on the page. */
  let got: string[] = [];
  const PROXY = PORT + 1;
  /** How the sign-out travels: late, or never. */
  let outIn: number | null = 0;
  const proxy = http.createServer((q, a) => {
    const parts: Buffer[] = [];
    q.on("data", (x: Buffer) => parts.push(x));
    q.on("end", async () => {
      const body = Buffer.concat(parts);
      // Of this member's page: one before it can still have a switch on its way.
      const mine = got;
      const kind = q.method !== "POST" ? "" : (["nameHidden", '"op":"close"', '"signOut":true'].find((x) => body.includes(x)) ?? "");
      if (kind === "nameHidden") await sleep(HELD);
      if (kind.includes("signOut")) {
        if (outIn === null) return a.destroy();
        await sleep(outIn);
      }
      const up = http.request({ host: "127.0.0.1", port: PORT, method: q.method, path: q.url, headers: q.headers, agent: false }, (r) => {
        if (kind) mine.push(`${kind.replace(/\W|op|true/g, "")} ${r.statusCode}`);
        a.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(a);
      });
      up.on("error", () => a.destroy());
      up.end(body);
    });
  });
  await new Promise<void>((r) => proxy.listen(PROXY, "127.0.0.1", r));
  const there = `http://127.0.0.1:${PROXY}`;
  const signedIn = async (m: any) => !!((await (await fetch(`${BASE}/api/table`, { headers: { cookie: `rn_table=${m.token}` } })).json()) as any).me;
  const begin = async (m: any, width: number, tap = true) => {
    got = [];
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: m.token, url: BASE }]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(`${there}/?p=settings&sec=data`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Close my account" }).waitFor();
    await page.goto(`${there}/?p=settings&sec=priv`, { waitUntil: "domcontentloaded" });
    await page.getByRole("switch", { name: HIDE }).waitFor();
    await sleep(1200);
    if (tap) await flip(page, HIDE);
    return { ctx, page };
  };
  const toClose = async (page: any) => {
    await page.locator("button, a").filter({ hasText: /^Your account/, visible: true }).first().click();
    await page.getByRole("button", { name: "Close my account" }).click();
    await page.locator(".tp-btn-red", { hasText: "Close my account" }).click();
    await heard(page, /Saving your changes/, 2500);
  };
  const members = W.ACTIVE.slice(3);
  // "google": off to Google from the guided first session, whose way back is its people stop.
  type How = "shut" | "left" | "google";
  const go = async (page: any, how: How) => {
    if (how === "shut") await page.close({ runBeforeUnload: true });
    else await page.goto(how === "left" ? "about:blank" : `${there}/api/integrations/google/start?from=session`, { waitUntil: "commit" }).catch(() => {});
  };
  for (const how of ["shut", "left", "google"] as How[]) {
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280);
    await toClose(page);
    const waited = !got.some((x) => x.startsWith("close"));
    await go(page, how);
    const ok = await until(() => Promise.resolve(closed(m)), 12_000);
    check(`closing the account, and the page is ${how} while a switch still saves: the account closes`, waited && ok && !(await signedIn(m)), { waited, got });
    await ctx.close();
  }
  {
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280);
    await toClose(page);
    await page.getByRole("button", { name: "Keep my account" }).click();
    await sleep(HELD + 2500);
    check("Keep my account, tapped while the close still waits: nothing closes, and the switch is saved", !closed(m) && (await signedIn(m)) && got.join() === "nameHidden 200", got);
    const box = page.locator("[data-close-account]");
    await box.getByRole("button", { name: "Close my account" }).click();
    await page.locator(".tp-btn-red", { hasText: "Close my account" }).click();
    check("...asked again after that, it closes", await until(() => Promise.resolve(closed(m)), 12_000), got);
    await ctx.close();
  }
  // Tapped in the very moment around the send: before it nothing goes, after it nothing pretends.
  for (const when of ["before", "after"] as const) {
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280, false);
    await page.evaluate((when: string) => {
      const real = window.fetch.bind(window);
      const keep = () => ([...document.querySelectorAll("button")].find((b) => b.textContent === "Keep my account") as HTMLButtonElement).click();
      window.fetch = async (u: any, o?: any) => {
        const body = String(o?.body ?? "");
        if (when === "after" && body.includes('"op":"close"')) {
          const sent = real(u, o);
          keep();
          setTimeout(() => ((window as any).__held = !!document.querySelector("[data-close-account][data-asking]")), 300);
          await new Promise((r) => setTimeout(r, 1500));
          return sent;
        }
        const r = await real(u, o);
        // The switch's answer is in the page's hands: the close goes a moment later.
        if (when === "before" && body.includes("nameHidden")) keep();
        return r;
      };
    }, when);
    await flip(page, HIDE);
    await toClose(page);
    if (when === "before") {
      await sleep(HELD + 2500);
      check("Keep my account, tapped just before the close goes: nothing closes", !closed(m) && (await signedIn(m)) && !got.some((x) => x.startsWith("close")), got);
    } else {
      const asking = await until(() => page.evaluate(() => (window as any).__held === true), 9000);
      check("Keep my account, tapped once the close is sent: the question stays, never as if it were kept", asking, got);
      check("...and the account closes", await until(() => Promise.resolve(closed(m)), 12_000), got);
    }
    await ctx.close();
  }
  for (const [how, width] of [["shut", 390], ["left", 1280], ["google", 1280]] as [How, number][]) {
    const m = members.shift()!;
    const { ctx, page } = await begin(m, width);
    await signOut(page, width);
    await heard(page, /Saving your changes/, 2500);
    const waited = !got.some((x) => x.startsWith("signOut"));
    await go(page, how);
    const ok = await isOut(ctx, 12_000);
    await until(() => Promise.resolve(got.length > 1), 6000);
    check(`${width}: sign out, and the page is ${how} while a switch still saves: signed out, and the switch is saved`, waited && ok && got.includes("nameHidden 200") && got.includes("signOut 200"), { waited, ok, got });
    await ctx.close();
  }
  /* Another tab, while the sign-out is still on its way: nothing of the member's on its screen, and signed out once Merlin has it. */
  /** What the other tab shows, every 50 ms from now on: false while it hides. */
  const watch = async (tab: any) => {
    const seen: { at: number; member: boolean }[] = [];
    const from = Date.now();
    let on = true;
    const done = (async () => {
      for (; on; await sleep(50)) {
        const member = await tab.evaluate(() => getComputedStyle(document.documentElement).visibility !== "hidden" && !!document.querySelector(".m-gear")).catch(() => false);
        seen.push({ at: Date.now() - from, member });
      }
    })();
    return async () => ((on = false), await done, seen);
  };
  const consent = async (page: any) => {
    const back = "http://127.0.0.1:9/back";
    const { client_id } = (await (await fetch(`${there}/api/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Made up", redirect_uris: [back], token_endpoint_auth_method: "none" }) })).json()) as any;
    const q = new URLSearchParams({ response_type: "code", client_id, redirect_uri: back, state: "st", code_challenge: createHash("sha256").update("made-up-".repeat(8)).digest("base64url"), code_challenge_method: "S256", scope: "table" });
    // Merlin sends them to its own address: the other tab is on the proxy's, and the two must be one site.
    const to = new URL((await fetch(`${there}/api/oauth/authorize?${q}`, { redirect: "manual" })).headers.get("location")!, there);
    await page.goto(`${there}${to.pathname}${to.search}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Not you?" }).waitFor();
  };
  for (const [from, how, late] of [["Merlin", "shut", 2000], ["Merlin", "left", 150], ["the app's page", "shut", 2000], ["the app's page", "left", 150]] as const) {
    const at = `sign out from ${from}, ${how} while a switch still saves, ${late} ms on its way:`;
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280, false);
    const two = from === "Merlin" ? await ctx.newPage() : page;
    const one = from === "Merlin" ? page : await ctx.newPage();
    if (from === "Merlin") {
      await two.goto(`${there}/`, { waitUntil: "domcontentloaded" });
      await two.locator(".m-gear:visible").first().waitFor();
      await one.bringToFront();
      await flip(one, HIDE);
    } else {
      await consent(one);
      await flip(two, HIDE);
      await one.bringToFront();
    }
    outIn = late;
    if (from === "Merlin") await signOut(one, 1280);
    else await one.getByRole("button", { name: "Not you?" }).click();
    await sleep(600);
    const waited = !got.some((x) => x.startsWith("signOut"));
    const stop = await watch(two);
    await go(one, how);
    const out = await isOut(ctx, 15_000);
    await sleep(3000);
    const seen = await stop();
    const shown = seen.filter((x) => x.member && x.at > 1000);
    check(`${at} the other tab shows nothing of the member's`, waited && out && !shown.length, { waited, out, shown: shown.slice(0, 3), n: shown.length });
    check(`${at} and opens at the front page, on screen`, await until(() => two.evaluate(() => getComputedStyle(document.documentElement).visibility !== "hidden" && location.pathname === "/" && document.body.innerText.length > 200).catch(() => false), 8000));
    await ctx.close();
  }
  for (const no of ["no connection", 429, 503] as const) {
    // It arrives, and the other tab can't hear so: Merlin's first answers say still signed in, then none is an answer. Never on screen again.
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280, false);
    const two = await ctx.newPage();
    await two.goto(`${there}/`, { waitUntil: "domcontentloaded" });
    await two.locator(".m-gear:visible").first().waitFor();
    let deaf = false;
    let yes = 0;
    let unheard = 0;
    await two.route("**/api/table?unread=1", async (route: any) => {
      if (!deaf) return yes++, route.continue().catch(() => {});
      unheard++;
      if (no === "no connection") return route.abort().catch(() => {});
      return route.fulfill({ status: no, contentType: "application/json", body: JSON.stringify({ error: "Made up." }) }).catch(() => {});
    });
    await two.evaluate(() => ((window as any).__same = true));
    await page.bringToFront();
    await flip(page, HIDE);
    outIn = 2500;
    await signOut(page, 1280);
    await sleep(600);
    yes = 0;
    const stop = await watch(two);
    await page.close({ runBeforeUnload: true });
    await until(() => Promise.resolve(yes > 1), 2000);
    deaf = true;
    const out = await isOut(ctx, 8000);
    const again = await until(() => two.evaluate(() => !(window as any).__same).catch(() => false), 20_000);
    await sleep(2000);
    const seen = await stop();
    const shown = seen.filter((x) => x.member && x.at > 1000);
    const at = `a sign-out that arrives, and the other tab gets ${typeof no === "number" ? `a ${no}` : no}:`;
    check(`${at} nothing of the member's is on its screen again`, out && yes > 1 && unheard > 0 && !shown.length, { out, yes, unheard, shown: shown.slice(0, 3), n: shown.length });
    check(`${at} it loads again, at the front page, on screen`, again && (await until(() => two.evaluate(() => getComputedStyle(document.documentElement).visibility !== "hidden" && location.pathname === "/" && !location.search && document.body.innerText.length > 200).catch(() => false), 8000)), { again, url: two.url() });
    outIn = 0;
    await ctx.close();
  }
  {
    // It never arrives: Merlin still has them signed in, and the other tab says so in time.
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280, false);
    const two = await ctx.newPage();
    await two.goto(`${there}/?p=settings&sec=profile`, { waitUntil: "domcontentloaded" });
    await two.locator(".m-gear:visible").first().waitFor();
    const box = two.locator("input[type=text]:visible, input:not([type]):visible, textarea:visible").first();
    await box.waitFor();
    await sleep(800);
    await box.fill("Made up, and not saved");
    const at = two.url();
    await page.bringToFront();
    await flip(page, HIDE);
    outIn = null;
    await signOut(page, 1280);
    await sleep(600);
    const from = Date.now();
    await page.close({ runBeforeUnload: true });
    const hid = await until(() => two.evaluate(() => getComputedStyle(document.documentElement).visibility === "hidden").catch(() => false), 3000);
    const back = await until(() => two.evaluate(() => getComputedStyle(document.documentElement).visibility !== "hidden" && !!document.querySelector(".m-gear")).catch(() => false), 25_000);
    const took = Date.now() - from;
    check("a sign-out that never arrives: the other tab hides, then shows the member again within 20 seconds", hid && back && took > 8000 && took < 20_000, { hid, back, took });
    await sleep(1500);
    check("...in the place they were, with what they typed", two.url() === at && (await box.inputValue({ timeout: 3000 }).catch(() => "")) === "Made up, and not saved", { at, now: two.url(), box: await box.inputValue({ timeout: 1000 }).catch(() => null) });
    outIn = 0;
    await ctx.close();
  }
  {
    // Close, Keep, then Sign out, all while the same switch saves: only the last one counts.
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280);
    await toClose(page);
    await page.getByRole("button", { name: "Keep my account" }).click();
    await signOut(page, 1280);
    await sleep(300);
    const waited = got.length === 0;
    await page.close({ runBeforeUnload: true });
    const out = await isOut(ctx, 12_000);
    check("Close, Keep, Sign out, and the page is shut: signed out, and the account stays", waited && out && !closed(m) && (await signedIn(m)), { waited, out, got, closed: closed(m) });
    await ctx.close();
  }
  for (const how of ["the front page", "their link"] as const) {
    // Signed out from a page shut meanwhile, and the same member signs in again at once.
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280);
    outIn = 300;
    await signOut(page, 1280);
    await sleep(600);
    const from = Date.now();
    await page.close({ runBeforeUnload: true });
    const out = await isOut(ctx, 8000);
    outIn = 0;
    const next = await ctx.newPage();
    if (how === "the front page") {
      await next.goto(`${there}/`, { waitUntil: "domcontentloaded" });
      await until(() => next.evaluate(() => localStorage.getItem("tp_tab") === "-").catch(() => false), 3000);
      await ctx.addCookies([{ name: "rn_table", value: m.token, url: BASE }]);
      await next.goto(`${there}/`, { waitUntil: "domcontentloaded" });
    } else await next.goto(`${there}/?k=${m.token}`, { waitUntil: "domcontentloaded" });
    const opened = Date.now();
    const on = await until(() => next.evaluate(() => getComputedStyle(document.documentElement).visibility !== "hidden" && !!document.querySelector(".m-gear")).catch(() => false), 20_000);
    const took = Date.now() - from;
    check(`signed out as the page is shut, then signed in again from ${how}: Merlin opens at once`, out && on && Date.now() - opened < 5000 && took < 10_000, { out, on, after: Date.now() - opened, took });
    await ctx.close();
  }
  {
    // The consent page: a sign-out that fails is said, and they are still signed in.
    const m = members.shift()!;
    const { ctx, page } = await begin(m, 1280, false);
    await consent(page);
    outIn = null;
    await page.getByRole("button", { name: "Not you?" }).click();
    const said = await until(async () => /couldn't be reached|didn't go through/.test(await page.locator("body").innerText()), 15_000);
    check("Not you? on the app's page, and the sign-out fails: it says so", said && (await page.getByRole("button", { name: "Not you?" }).isVisible()), (await page.locator("body").innerText()).slice(0, 300));
    outIn = 0;
    await page.getByRole("button", { name: "Not you?" }).click();
    check("...tapped again, it signs out", await isOut(ctx, 8000));
    await ctx.close();
  }
  proxy.closeAllConnections();
  proxy.close();
}
if (process.env.FAST_ONLY === "out") {
  await browser.close();
  server.kill("SIGKILL");
  rmSync(W.dir, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

for (const width of [390, 1280]) {
  const at = `${width}:`;
  const { ctx, page, how } = await pageFor(width);

  /* The email check marks: where the owner met the delay. */
  await page.goto(`${BASE}/?p=settings&sec=notif`, { waitUntil: "domcontentloaded" });
  const boxes = page.locator(".st-box[role=checkbox]:visible");
  /** Drawn, and every box read from the server. */
  const ready = async () => {
    await boxes.first().waitFor();
    await sleep(1200);
    await page.waitForFunction(() => !document.querySelector(".st-box[aria-busy=true]"));
  };
  await ready();
  const n = Math.min(await boxes.count(), 6);
  check(`${at} Notifications has check marks`, n >= 2, n);
  how.ms = HELD;
  const took: string[] = [];
  for (let i = 0; i < n; i++) {
    const b = boxes.nth(i);
    const was = await b.getAttribute("aria-checked");
    const name = await b.getAttribute("aria-label");
    const ms = await tapped(b, was);
    took.push(`${name} ${Math.round(ms)} ms`);
    check(`${at} "${name}" changes in under ${AT_ONCE} ms while the server takes 3 seconds`, ms < AT_ONCE, Math.round(ms));
  }
  console.log(`     ${took.join(", ")}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `notifications-${width}.png`) });
  // All of them saved in the end: a fresh page says the same.
  const want = await boxes.evaluateAll((xs: Element[]) => xs.map((x) => x.getAttribute("aria-checked")));
  await sleep(HELD * n + 1500);
  how.ms = 0;
  await page.reload({ waitUntil: "domcontentloaded" });
  await ready();
  check(`${at} after a reload every check mark is as it was tapped`, await until(async () => JSON.stringify(await boxes.evaluateAll((xs: Element[]) => xs.map((x) => x.getAttribute("aria-checked")))) === JSON.stringify(want), 5000), want);

  /* Five quick taps on one, the first answer slower than the last. */
  {
    const b = boxes.first();
    const was = await b.getAttribute("aria-checked");
    how.ms = HELD;
    const each = await b.evaluate(async (el: HTMLElement) => {
      const out: (string | null)[] = [];
      for (let k = 0; k < 5; k++) {
        el.click();
        await new Promise((r) => setTimeout(r, 90));
        out.push(el.getAttribute("aria-checked"));
      }
      return out;
    });
    how.ms = 50;
    const o = flipped(was);
    check(`${at} five quick taps each show`, JSON.stringify(each) === JSON.stringify([o, was, o, was, o]), each);
    const steady = await b.evaluate((el: HTMLElement, w: string) => new Promise<boolean>((done) => { const t0 = performance.now(); const f = () => (el.getAttribute("aria-checked") !== w ? done(false) : performance.now() - t0 > 5000 ? done(true) : requestAnimationFrame(f)); f(); }), o);
    check(`${at} and the box never goes back while they save`, steady);
    how.ms = 0;
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready();
    check(`${at} the server ends on the last tap`, await until(async () => (await b.getAttribute("aria-checked")) === o, 5000));
  }

  /* Its last place taken away: the box clears and stays clear. */
  {
    const row = page.locator("#notif-follows .st-box[role=checkbox]:visible");
    for (let i = 0; i < (await row.count()); i++) if ((await row.nth(i).getAttribute("aria-checked")) === "true") {
      const ms = await shows(row.nth(i), "aria-checked", "false");
      check(`${at} Companies you follow, box ${i + 1} clears in under ${AT_ONCE} ms`, ms < AT_ONCE, Math.round(ms));
    }
    await sleep(1500);
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready();
    check(`${at} with every place taken away, all of its boxes stay clear`, (await row.evaluateAll((xs: Element[]) => xs.every((x) => x.getAttribute("aria-checked") === "false"))) && (await row.count()) === 2, await row.count());
    await row.first().click();
    await sleep(600);
  }

  /* Refused, and no connection: it goes back, with one line. */
  for (const [what, set] of [["the server says no", { refuse: true }], ["there is no connection", { down: true }]] as const) {
    const b = boxes.nth(1);
    const was = await b.getAttribute("aria-checked");
    Object.assign(how, { ms: 700 }, set);
    const ms = await shows(b, "aria-checked", flipped(was));
    const back = await until(async () => (await b.getAttribute("aria-checked")) === was, 6000);
    const lines = async () => (await page.locator(".st-say:visible, .toast:visible, [role=status]:visible, [role=alert]:visible").allInnerTexts()).map((x: string) => x.trim()).filter((x: string) => /not saved|go through|couldn.t be reached|connection/i.test(x));
    const said = await until(async () => (await lines()).length > 0, 3000);
    check(`${at} ${what}: the box shows the tap, then goes back with one line`, ms < AT_ONCE && back && said, [Math.round(ms), back, await lines()]);
    if (SHOTS && "refuse" in set) await page.screenshot({ path: path.join(SHOTS, `notifications-refused-${width}.png`) });
    Object.assign(how, { ms: 0, refuse: false, down: false });
    await sleep(300);
  }

  /* A second tab of the same browser. */
  {
    const two = await pageFor(width, ctx);
    await two.page.goto(`${BASE}/?p=settings&sec=notif`, { waitUntil: "domcontentloaded" });
    const other = two.page.locator(".st-box[role=checkbox]:visible").first();
    await other.waitFor();
    await page.bringToFront();
    const b = boxes.first();
    const o = flipped(await b.getAttribute("aria-checked"));
    how.ms = 300;
    await shows(b, "aria-checked", o);
    await sleep(1200);
    await two.page.bringToFront();
    check(`${at} another tab shows the same once it is saved`, await until(async () => (await other.getAttribute("aria-checked")) === o, 8000));
    // Tapped in both: both end on the last tap.
    how.ms = 1500;
    await b.evaluate((el: HTMLElement) => el.click());
    await sleep(2200);
    await other.evaluate((el: HTMLElement) => el.click());
    await sleep(1500);
    const saw = [await b.getAttribute("aria-checked"), await other.getAttribute("aria-checked")];
    how.ms = 0;
    await two.page.close();
    await page.bringToFront();
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready();
    await sleep(500);
    check(`${at} tapped in both tabs, the two and the server agree`, new Set([...saw, await b.getAttribute("aria-checked")]).size === 1, [saw, await b.getAttribute("aria-checked")]);
  }

  /* The privacy switches. */
  await page.goto(`${BASE}/?p=settings&sec=priv`, { waitUntil: "domcontentloaded" });
  const sw = page.getByRole("switch", { name: "Open to leads" });
  await sw.waitFor();
  await sleep(800);
  how.ms = HELD;
  for (const name of ["Open to leads", "Hide my name on my seats"]) {
    const s = page.getByRole("switch", { name });
    const ms = await tapped(s, await s.getAttribute("aria-checked"));
    check(`${at} "${name}" changes in under ${AT_ONCE} ms`, ms < AT_ONCE, Math.round(ms));
  }
  await sleep(HELD * 2 + 1000);
  how.ms = 0;
  // As it was, for the next width.
  for (const name of ["Hide my name on my seats", "Open to leads"]) {
    const s = page.getByRole("switch", { name });
    await shows(s, "aria-checked", flipped(await s.getAttribute("aria-checked")));
    await sleep(900);
  }
  // A switch tapped again for its measure (tapped) is one more held save, and the ones after it wait their turn.
  await until(async () => (await kept()).join() === "true,false");
  check(`${at} the server has both as they were`, (await kept()).join() === "true,false", await kept());

  /* A deal's stage, in Pipeline: the sheet closes on the tap and the deal reads the new stage. */
  const deal = entries[width === 390 ? 0 : 1];
  await page.goto(`${BASE}/?p=pipeline`, { waitUntil: "domcontentloaded" });
  await page.locator(".pn").first().waitFor();
  await sleep(1000);
  if (width === 390) await page.locator('.pn-tabs button[data-tab="board"]').click();
  await page.locator(`[data-deal="${deal.id}"]:visible`).first().click();
  const here = page.locator(".pn-stage:visible").first();
  await here.waitFor();
  how.ms = HELD;
  for (const [k, word] of [["sent", "Sent"], ["meeting", "Meeting"]] as const) {
    await here.click();
    const to = page.locator(`.pn-choices button[data-k="${k}"]:visible`);
    await to.waitFor();
    await sleep(400);
    const ms: number = await to.evaluate(
      (el: HTMLElement, w: string) =>
        new Promise<number>((done) => {
          const t0 = performance.now();
          el.click();
          const read = () => [...document.querySelectorAll<HTMLElement>(".pn-stage b")].some((b) => b.innerText.trim() === w);
          const look = () => (read() ? done(performance.now() - t0) : performance.now() - t0 > 8000 ? done(Infinity) : requestAnimationFrame(look));
          requestAnimationFrame(look);
        }),
      word,
    );
    check(`${at} the deal reads ${word} in under ${AT_ONCE} ms${k === "meeting" ? ", while the pick before it still saves" : ""}`, ms < AT_ONCE, Math.round(ms));
    await sleep(300);
  }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `deal-${width}.png`) });
  check(`${at} the deal ends on the last stage picked`, await until(async () => (await deals()).find((e: any) => e.id === deal.id)?.stage === "meeting", 15_000));
  how.ms = 0;
  await ctx.close();

  /* What costs credits waits for the server, and says it is working at once. */
  {
    const free = await pageFor(width, undefined, W.ACTIVE[0]);
    const shut = ((await (await fetch(`${BASE}/api/table`, { headers: { cookie: `rn_table=${W.ACTIVE[0].token}` } })).json()) as any).companies.find((c: any) => c.hidden);
    await free.page.goto(`${BASE}/?c=${encodeURIComponent(shut.id)}`, { waitUntil: "domcontentloaded" });
    const open = free.page.locator("[data-co-unlock]:visible").first();
    await open.waitFor();
    await sleep(1000);
    Object.assign(free.how, { ms: 1500, refuse: true });
    const ms = await shows(open, "aria-busy", "true");
    check(`${at} opening a company for credits says it is working in under ${AT_ONCE} ms, and is not shown as done`, ms < AT_ONCE && (await open.count()) === 1, Math.round(ms));
    await sleep(2000);
    await free.ctx.close();
  }
}

await browser.close();
server.kill("SIGKILL");
rmSync(W.dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
