/**
 * An update of Merlin in the middle of reading, typing and saving, for real: the built server stops and starts again behind a small proxy
 * (as in production, 502 while it is away), and the proxy cuts the connection before or after Merlin took a save.
 *
 *   npm run build && RESTART_PORT=7480 npx tsx scripts/test-restart-saves.mts      exits 1 on any failure
 *
 * Every person and company is made up. Nothing leaves the machine: the mail service is one of its own.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { DAY, ENV, ROOT, WEB, check, count, findPlaywright, newDir, ownEnv, say, shotsDir, tok, writeData } from "./pulseRig.mts";
import { TYPED_SINCE } from "../lib/policy/keeps";
import { gone, stopServer, untilUp } from "./testServer.mjs";

const PORT = Number(process.env.RESTART_PORT ?? 7480);
const [APP, MAIL] = [PORT + 1, PORT + 2];
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dir = newDir("restart-saves");
writeData(dir, {
  ledger: [{ id: "l_start", memberId: "mem_free", delta: 40, reason: "gift", ref: "start", at: new Date(Date.now() - 2 * DAY).toISOString() }],
  // Vera joined with the version that lets a form keep what was typed (lib/policy/keeps.ts).
  grow: { invites: [], agreed: { mem_vera: { v: TYPED_SINCE, at: new Date().toISOString(), how: "join" } } },
});

/* ---------- the mail service: as Resend, one email for one key ---------- */
const keys = new Set<string>();
const mails: string[] = [];
let hold = false;
const mail = http
  .createServer((q, a) => {
    let b = "";
    q.on("data", (x) => (b += x));
    q.on("end", () => {
      const k = String(q.headers["idempotency-key"] ?? "");
      if (!k || !keys.has(k)) mails.push(String((JSON.parse(b) as { to: string[] }).to));
      keys.add(k);
      // Taken, and never answered: the moment a stop falls in.
      if (hold) return;
      a.writeHead(200, { "content-type": "application/json" }).end('{"id":"m"}');
    });
  })
  .listen(MAIL, "127.0.0.1");

/* ---------- the server ---------- */
let server: ChildProcess | null = null;
let log = "";
async function start(more: Record<string, string> = {}) {
  const env = { ...process.env, ...ENV, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "", RN_SCHEDULER: "0", RN_UI2: "on", RN_UI3: "on", RN_CASES: "1", RN_ONCE: "1", RN_PROPOSALS: "on", RN_PROPOSALS2: "1", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: `http://127.0.0.1:${MAIL}/emails`, ...more };
  const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(APP)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  server = p;
  p.stdout!.on("data", (x) => (log += x));
  p.stderr!.on("data", (x) => (log += x));
  await untilUp(p, `http://127.0.0.1:${APP}/api/health`, () => log);
}
/** An update: asked to stop, away for a while, and back. */
async function update(awayMs: number) {
  const t0 = Date.now();
  await stopServer(server, 20_000);
  await sleep(Math.max(0, awayMs - (Date.now() - t0)));
  await start();
}
async function kill() {
  server!.kill("SIGKILL");
  while (!gone(server)) await sleep(20);
}

/* ---------- the proxy in front of it ---------- */
type Cut = "before" | "after";
let cut: { how: Cut; match: RegExp; then?: () => void } | null = null;
const posts: { id: string; ask: boolean; body: string }[] = [];
const proxy = http
  .createServer((q, a) => {
    const parts: Buffer[] = [];
    q.on("data", (x: Buffer) => parts.push(x));
    q.on("end", () => {
      const body = Buffer.concat(parts);
      const text = body.toString();
      if (q.method === "POST" && q.headers["x-rn-once"]) posts.push({ id: String(q.headers["x-rn-once"]), ask: q.headers["x-rn-ask"] === "1", body: text });
      const c = cut && q.method === "POST" && !q.headers["x-rn-ask"] && cut.match.test(text) ? cut : null;
      // A browser sends it again by itself over a new connection: that one is cut too, until Merlin is down. The answer is cut the same way.
      if (c?.how === "before" && !gone(server)) {
        c.then?.();
        c.then = undefined;
        return void q.socket.destroy();
      }
      if (c && (c.how === "before" || gone(server))) cut = null;
      const up = http.request({ host: "127.0.0.1", port: APP, method: q.method, path: q.url, headers: q.headers }, (r) => {
        if (c?.how === "after") return r.resume(), void r.on("end", () => (c.then?.(), (c.then = undefined), q.socket.destroy()));
        a.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(a);
      });
      up.on("error", () => (a.headersSent ? a.destroy() : a.writeHead(502, { "content-type": "text/html" }).end("<h1>Application failed to respond</h1>")));
      up.end(body);
    });
  })
  .listen(PORT, "127.0.0.1");

type Disk = { ledger: { memberId: string; delta: number; reason: string; ref: string }[]; benchRates?: { by: string; amount: number }[]; onceDone?: Record<string, { id: string; m: string }[]>; mailOut?: { at: string }[]; grow?: { invites: { email?: string; sent?: string; by: string }[] } };
const disk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as Disk;
const spent = () => disk().ledger.filter((l) => l.memberId === "mem_free" && l.delta < 0).reduce((n, l) => n - l.delta, 0);
async function post(action: Record<string, unknown>, who: string, id: string, ask = false) {
  const r = await fetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: `rn_table=${tok(who)}`, "user-agent": WEB, "x-rn-once": id, ...(ask ? { "x-rn-ask": "1" } : {}) }, body: JSON.stringify({ action }) }).catch(() => null);
  return r ? { status: r.status, j: (await r.json().catch(() => ({}))) as { message?: string; error?: string } } : { status: 0, j: {} as { message?: string; error?: string } };
}

const pw = findPlaywright();
if (!pw) {
  say("FAIL Playwright is missing");
  process.exit(1);
}
let browser: import("playwright").Browser | null = null;
try {
  await start();
  browser = await pw.chromium.launch();
  const shots = shotsDir();
  const open = async (who: string, width: number) => {
    const ctx = await browser!.newContext({ viewport: { width, height: 860 } });
    await ctx.addCookies([{ name: "rn_table", value: tok(who), url: BASE }]);
    const p = await ctx.newPage();
    p.setDefaultTimeout(40_000);
    return { ctx, p };
  };
  const pic = async (p: import("playwright").Page, name: string) => void (shots && (await p.screenshot({ path: path.join(shots, `${name}.png`) })));
  ownEnv(dir);
  const { pubId: pub } = (await import("../lib/table")).tableInternals;

  say("\n1. A company opened as Merlin stops");
  const free = await open("free", 1440);
  const page = free.p;
  const btn = () => page.getByRole("button", { name: /^Open · 3 credits$/ }).filter({ visible: true }).first();
  const see = (text: string | RegExp, ms = 45_000) => page.getByText(text).filter({ visible: true }).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
  const body = () => page.locator("body").innerText();
  {
    await page.goto(`${BASE}/?c=${pub("c_copper")}`, { waitUntil: "domcontentloaded" });
    await btn().waitFor();
    let back: Promise<void> | null = null;
    cut = { how: "after", match: /"unlock"/, then: () => (back = update(12_000)) };
    const n0 = posts.length;
    await btn().click();
    const named = await see("Coppervale Health", 60_000);
    await back;
    const mine = posts.slice(n0);
    check("cut AFTER Merlin took it, then an update: the page opens the company by itself", named, (await body()).slice(0, 400));
    check("...the page never says it didn't save", !/didn't save|couldn't check/i.test(await body()), (await body()).slice(0, 400));
    // A browser sends a save again by itself when a connection it kept open breaks: the id is what makes that one run too.
    check("...asked about by its id, the one id on all of it", mine.some((x) => !x.ask) && mine.some((x) => x.ask) && new Set(mine.map((x) => x.id)).size === 1, mine.map((x) => [x.id, x.ask]));
    check("...and paid once: 3 credits", spent() === 3, spent());
    await pic(page, "after");
  }
  {
    await page.goto(`${BASE}/?c=${pub("c_dun")}`, { waitUntil: "domcontentloaded" });
    await btn().waitFor();
    let back: Promise<void> | null = null;
    cut = { how: "before", match: /"unlock"/, then: () => (back = update(12_000)) };
    const n0 = posts.length;
    await btn().click();
    const said = await see("That didn't save. Try again.", 60_000);
    await back;
    cut = null;
    check("cut BEFORE Merlin got it, then an update: \"That didn't save. Try again.\"", said, (await body()).slice(0, 400));
    check("...and nothing was paid", spent() === 3, spent());
    await pic(page, "before");
    await btn().click();
    check("...the second tap opens it", await see("Dunmere Freight"), (await body()).slice(0, 400));
    await sleep(800);
    check("...for 3 credits, once, with the same id", spent() === 6 && new Set(posts.slice(n0).map((x) => x.id)).size === 1, [spent(), posts.slice(n0).map((x) => [x.id, x.ask])]);
  }

  say("\n2. Reading while Merlin is away");
  {
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await see(/Good (morning|afternoon|evening)|Home/, 30_000);
    await stopServer(server, 20_000);
    // A read of its own while Merlin is away: a page the member goes to.
    await page.evaluate((h) => window.history.pushState(null, "", h), "/");
    const got = page.evaluate(() => fetch("/api/table?unread=1", { cache: "no-store" }).then((r) => r.status, () => 0));
    await sleep(14_000);
    const quiet = await body();
    check("away for 14 seconds: the page stays as it was, with no error on it", quiet.length > 100 && !/couldn't|didn't|try again|failed to respond/i.test(quiet), quiet.slice(0, 500));
    const t0 = Date.now();
    await start();
    check("the read ends by itself, within 10 seconds of Merlin being back", (await got) === 200 && Date.now() - t0 < 20_000, Date.now() - t0);
  }

  say("\n3. Typing as Merlin stops");
  {
    const { ctx, p } = await open("vera", 390);
    await p.goto(`${BASE}/?p=pipeline`, { waitUntil: "domcontentloaded" });
    const add = () => p.getByRole("button", { name: /Add a deal/ }).filter({ visible: true }).first();
    await add().waitFor();
    await add().click();
    const field = () => p.getByPlaceholder("Start typing a company or its website").first();
    await field().fill("Tallowby Freight Partners");
    await p.keyboard.press("Enter");
    const worth = () => p.locator("#pl2-aval").first();
    await worth().fill("6500");
    await sleep(300);
    const back = update(9000);
    while (!gone(server)) await sleep(50);
    await p.reload({ waitUntil: "domcontentloaded" }).catch(() => null);
    check("a reload while Merlin is away shows no app at all (the host's own page)", /failed to respond/.test(await p.locator("body").innerText()));
    await back;
    await p.reload({ waitUntil: "domcontentloaded" });
    if (!(await worth().isVisible().catch(() => false))) {
      await add().waitFor();
      await add().click();
    }
    await worth().waitFor();
    check("back, Add a deal has the company and the amount they typed", (await worth().inputValue()).replace(/\D/g, "") === "6500" && /Tallowby Freight Partners/.test(await p.locator(".pl2-drawer").first().innerText()), [await worth().inputValue(), (await p.locator(".pl2-drawer").first().innerText()).slice(0, 200)]);
    await pic(p, "typed");
    await p.locator(".pl2-drawer").first().getByRole("button", { name: "Close", exact: true }).first().click();
    await sleep(300);
    check("closed by the member: nothing is kept", (await p.evaluate(() => window.sessionStorage.getItem("tp_forms"))) === null, await p.evaluate(() => window.sessionStorage.getItem("tp_forms")));
    // A case study's question keeps the words typed there, and a box made for pasting keeps none.
    await p.setViewportSize({ width: 1440, height: 900 });
    const words = "Vera gave us a sales team that runs without me.";
    await p.goto(`${BASE}/?p=evidence`, { waitUntil: "domcontentloaded" });
    await p.locator("[data-questions]").first().click();
    await p.locator('[data-flow="client"]').waitFor();
    await p.locator("[data-client]").first().click();
    const next = async (to: string) => (await p.locator("[data-next]").click(), await p.locator(`[data-flow="${to}"]`).waitFor());
    await next("when");
    await next("wrong");
    const own = p.locator('[data-flow="wrong"] input[type="text"], [data-flow="wrong"] input.cst-in').first();
    await own.fill("Nobody trusted the forecast at all");
    await sleep(300);
    const there = update(6000);
    while (!gone(server)) await sleep(50);
    await p.reload({ waitUntil: "domcontentloaded" }).catch(() => null);
    await there;
    await p.goto(`${BASE}/?p=evidence`, { waitUntil: "domcontentloaded" });
    await p.getByRole("button", { name: "Finish it" }).first().click();
    await p.locator('[data-flow="wrong"]').waitFor();
    check("a case study opened again is at its question, with the words they typed", (await own.inputValue()) === "Nobody trusted the forecast at all", await own.inputValue());
    await pic(p, "case");
    await p.goto(`${BASE}/?p=proposals`, { waitUntil: "domcontentloaded" });
    const paste = () => p.getByRole("button", { name: /Paste (a transcript|notes)/ }).filter({ visible: true }).first();
    const notes = () => p.getByLabel("Your notes or the transcript");
    await paste().click();
    await notes().fill(words);
    await sleep(300);
    check("the notes are nowhere in the browser's storage", !(await p.evaluate(() => JSON.stringify([{ ...window.sessionStorage }, { ...window.localStorage }]))).includes(words));
    await p.reload({ waitUntil: "domcontentloaded" });
    await paste().click();
    check("pasted notes are gone after a reload", (await notes().inputValue()) === "", await notes().inputValue());
    await ctx.close();
  }

  say("\n4. Killed with no warning, at any moment of a save");
  {
    const bad: unknown[] = [];
    let took = 0;
    for (let i = 0; i < 8; i++) {
      const id = `restart-rate-${String(i).padStart(4, "0")}-abcdefgh`;
      const amount = 5000 + i * 100;
      const who = ["vera", "dana", "free", "admin"][i % 4];
      // One question first, so the server has everything read and the kill falls in the save itself.
      await post({ type: "benchRate" }, who, `restart-warm-${String(i).padStart(4, "0")}-abcdefgh`, true);
      const action = { type: "benchRate", function: ["Sales", "Marketing", "Finance", "Technology"][i % 4], pricing: "Monthly retainer", rate: `$${amount}` };
      const before = (disk().benchRates ?? []).length;
      const first = post(action, who, id);
      await sleep([0, 4, 8, 12, 18, 25, 40, 80][i]);
      await kill();
      const a0 = await first;
      await start();
      const asked = await post(action, who, id, true);
      const there = (disk().benchRates ?? []).filter((b) => b.amount === amount).length;
      const again = await post(action, who, id);
      await sleep(500);
      const end = (disk().benchRates ?? []).filter((b) => b.amount === amount).length;
      const paid = disk().ledger.filter((l) => l.memberId === (`mem_${who}`) && l.reason === "fill" && l.ref.startsWith("bench.")).length;
      took += there;
      if ((asked.status === 200) !== (there === 1) || (a0.status === 200 && !there) || again.status !== 200 || end !== 1 || paid !== Math.floor(i / 4) + 1 || before !== i) bad.push({ i, first: a0.status, asked, there, again: again.status, end, paid });
    }
    check(`eight kills: the answer by its id is true each time, and the second tap leaves one rate and one credit (${took} were in before the kill)`, !bad.length, bad);
  }

  say("\n5. An email the stop left half way");
  {
    hold = true;
    const id = "restart-invite-0001-abcdefgh";
    const action = { type: "grow.invite", email: "renee.oduya@quillfern-post.co", name: "Renee Oduya", how: "send" };
    const first = post(action, "vera", id);
    for (let i = 0; i < 100 && !mails.length; i++) await sleep(50);
    check("the mail service has it, and Merlin doesn't know yet", mails.length === 1 && disk().mailOut?.length === 1, [mails, disk().mailOut?.length]);
    await kill();
    await first;
    hold = false;
    // Started three minutes later, as far as the email knows (Merlin waits two before it looks at one again).
    const s = disk();
    for (const x of s.mailOut!) x.at = new Date(Date.parse(x.at) - 3 * 60_000).toISOString();
    writeFileSync(path.join(dir, "intel.json"), JSON.stringify(s));
    await start({ RN_SCHEDULER: "1" });
    const asked = await post(action, "vera", id, true);
    const again = await post(action, "vera", id);
    check("the second tap sends nothing new", asked.status === 200 && again.status === 200 && mails.length === 1, [asked, again, mails.length]);
    let left = 1;
    for (let i = 0; i < 180 && left; i++) await sleep(1000), (left = disk().mailOut?.length ?? 0);
    check("Merlin ends it by itself with the same key: one email in all", !left && mails.length === 1 && !!disk().grow?.invites.find((x) => x.by === "mem_vera")?.sent, [left, mails]);
  }
} catch (e) {
  for (const p of browser?.contexts().flatMap((x) => x.pages()) ?? []) say(`     on the screen: ${(await p.locator("body").innerText().catch(() => "")).slice(0, 500)}`), await p.screenshot({ path: `${process.env.SHOTS_DIR ?? dir}/stuck.png` }).catch(() => undefined);
  check(`it ran to its end: ${(e as Error).message}`, false, log.slice(-1500));
} finally {
  await browser?.close().catch(() => undefined);
  await stopServer(server);
  proxy.close();
  mail.close();
  rmSync(dir, { recursive: true, force: true });
}
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
