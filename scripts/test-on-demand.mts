/**
 * The parts of the app whose code is fetched when they open (app/post/onDemand.tsx), on a connection that drops, is slow, or
 * reaches a newer release: the page stays, the sheet or the page says so, and Try again opens it.
 *
 *   npx tsx scripts/test-on-demand.mts                                           the source's rules
 *   npm run build && ON_DEMAND_PORT=4880 npx tsx scripts/test-on-demand.mts      and the app itself, on a phone and a computer
 *   ON_DEMAND_SHOTS=<dir>        pictures (made-up data), at 390x844 and 1280x800
 *   ON_DEMAND_ONLY=tap,slow      some parts of it
 *
 * Every company, person and token is made up (scripts/homeLoopWorld.mts).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, deal, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.ON_DEMAND_PORT ?? 0);
const SHOTS = process.env.ON_DEMAND_SHOTS ?? "";
const ONLY = (process.env.ON_DEMAND_ONLY ?? "").split(",").filter(Boolean);
const SAYS = "That didn't go through.";
const BROKE = "This page hit a problem";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1200)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/* ---------- the source ---------- */

console.log("\nEvery part fetched when it opens is made by the one helper");
{
  const files = (readdirSync(path.join(ROOT, "app"), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `app/${f}`);
  const code = new Map(files.map((f) => [f, src(f).replace(/^\s*(\*|\/\/|\/\*).*$/gm, "")]));
  const bare: string[] = [];
  let made = 0;
  for (const [f, s] of code)
    for (const m of s.matchAll(/(?<![\w.])(?:dynamic|nextDynamic|lazy)(?:<[^()]*>)?\(\(\) =>/g)) {
      if (/onDemand\(\(loading\) => $/.test(s.slice(0, m.index))) made++;
      else bare.push(`${f} ${/import\("([^"]+)"\)/.exec(s.slice(m.index))?.[1]}`);
    }
  // What the page itself opens with: the landing page, set-up and the app (each with a loader of its own), and the app's frame.
  const FIRST = ["app/Root.tsx ./landing/skin/SkinLanding", "app/Root.tsx ./onboard/Onboarding", "app/Root.tsx ./post/TradingPost", "app/post/TradingPost.tsx ./ui3/Frame"];
  check("no part is fetched past the helper, but those the page opens with", made > 80 && bare.sort().join() === FIRST.join(), { made, bare });
  const odd = [...code].flatMap(([f, s]) => [...s.matchAll(/onDemand\(\(loading\) => (?:dynamic|nextDynamic)\(\(\) => /g)].filter((m) => !/^[^;]*?\{ ssr: false, loading \}\)/.test(s.slice(m.index))).map(() => f));
  check("each keeps its own import() and stays out of the server's files", !odd.length, odd);
  // A page's own loader is the shared one (states.tsx, which says so when the code can't be had), or reads that itself.
  const waits = [...code].filter(([f]) => f.endsWith(".tsx")).flatMap(([f, s]) => [...s.matchAll(/(?:, \{|\n) *wait: ([^\n]*)/g)].map((m) => ({ f, s, w: m[1], after: s.slice(m.index, m.index! + 400) })));
  const says = (x: string) => /<(Loading|Wait) |CodeMissed/.test(x);
  const mute = waits.filter(({ s, w, after }) => {
    if (/^null\b/.test(w) || /^\(\) =>/.test(w)) return !/^null\b/.test(w) && !says(after);
    const name = /^\w+/.exec(w)?.[0] ?? "";
    const at = [...code.values(), s].map((x) => new RegExp(`(?:const|function) ${name}\\b[\\s\\S]{0,700}`).exec(x)?.[0]).find((x) => x && says(x));
    return !at && !/pageWaitOf/.test(new RegExp(`const ${name} = .*`).exec(s)?.[0] ?? "");
  });
  check("every loader says when its page can't be had", waits.length > 40 && !mute.length, { waits: waits.length, mute: mute.map((x) => `${x.f} ${x.w.slice(0, 60)}`) });
  // A library fetched for a tap and kept: a fetch that failed is not kept.
  const kept = [...code].filter(([, s]) => /\?\?= import\(/.test(s) && !/\?\?= import\([\s\S]{0,700}?\(e\) => \{\s*lib = null;\s*throw e;/.test(s)).map(([f]) => f);
  check("a library that couldn't be fetched is asked for again", !kept.length, kept);
}

/* ---------- the app ---------- */

/* eslint-disable @typescript-eslint/no-explicit-any */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (PORT) await inBrowser();
else console.log("The app is not opened here: set ON_DEMAND_PORT with a build.");
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

async function inBrowser() {
  console.log("\nThe app");
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return check("a build to serve (npm run build)", false);
  const dir = mkdtempSync(path.join(tmpdir(), "rn-on-demand-"));
  const t0 = Date.now();
  writeWorld(dir, t0);
  // The company they know Priya at is a target already, so "Ask Priya" is on Home.
  const at = path.join(dir, "intel.json");
  const state = JSON.parse(readFileSync(at, "utf8"));
  state.pipeline[ID.NEW].entries.push(deal("plnew2", "c_lpnorthwind", "reach", t0, { ago: 0 }));
  writeFileSync(at, JSON.stringify(state));
  const BASE = `http://localhost:${PORT}`;
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...worldEnv(dir, BASE), RN_RADAR: "0", RN_JOBS: "0" };
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout?.on("data", (x) => (log += x));
  server.stderr?.on("data", (x) => (log += x));
  process.on("exit", () => (server.kill("SIGTERM"), rmSync(dir, { recursive: true, force: true })));
  let up = false;
  for (let i = 0; i < 120 && !up; i++) (await sleep(500)), (up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false));
  if (!up) return check(`the server started on ${PORT}`, false, log.slice(-900));
  const req = createRequire(import.meta.url);
  const { chromium } = ((): any => {
    try {
      return req("playwright");
    } catch {
      return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
    }
  })();
  const browser = await chromium.launch();

  /** The files a part is fetched with, from the build. */
  const parts = JSON.parse(src(".next/react-loadable-manifest.json")) as Record<string, { files: string[] }>;
  const filesOf = (key: string) => parts[key]?.files ?? [];

  /** What the connection does to the app's own files: they come, they don't, they come late, or the server has a newer release's. */
  type Net = "on" | "off" | "gone" | number;
  const open = async (k: Who, w: number, net: { now: Net; only?: string[] } = { now: "on" }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 800 }, timezoneId: "UTC", deviceScaleFactor: SHOTS ? 2 : 1, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: BASE }]);
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.route((u: URL) => u.host !== `localhost:${PORT}` && /^https?:$/.test(u.protocol), (r: any) => r.abort());
    await ctx.route("**/_next/static/**", async (r: any) => {
      const how = net.only && !net.only.some((f) => r.request().url().includes(f)) ? "on" : net.now;
      if (how === "off") return r.abort("internetdisconnected");
      if (how === "gone") return r.fulfill({ status: 404, contentType: "text/plain", body: "Not Found" });
      if (typeof how === "number") await sleep(how);
      return r.continue().catch(() => {});
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await p.waitForSelector("[data-day-head]", { timeout: 40_000 });
    await p.waitForLoadState("networkidle").catch(() => {});
    return { ctx, p, net };
  };
  const shot = async (p: any, name: string) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${p.viewportSize().width}.png`) });
  };
  /** The screen as a member has it: what is open, what it says, and whether the page is still there. */
  const look = (p: any) =>
    p.evaluate(() => {
      const say = (x: Element | null | undefined) => ((x as HTMLElement | null)?.innerText ?? "").replace(/\s+/g, " ").trim();
      const seen = (x: Element) => x.getClientRects().length > 0;
      const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(seen);
      const d = dialogs[dialogs.length - 1];
      const at = document.activeElement;
      return {
        page: !!document.querySelector("[data-day-head]") && !/This page hit a problem/.test(document.body.innerText),
        dialogs: dialogs.length,
        frames: document.querySelectorAll("[data-sheet-frame]").length,
        frame: document.querySelector("[data-sheet-frame]")?.getAttribute("data-sheet-frame") ?? null,
        says: say(d),
        buttons: d ? [...d.querySelectorAll("button, a")].filter(seen).map((x) => say(x) || x.getAttribute("aria-label")) : [],
        inside: !!d && d.contains(at),
        focus: say(at).slice(0, 40),
        small: d ? [...d.querySelectorAll("button, a")].filter((x) => seen(x) && x.getBoundingClientRect().height < 43.5).map((x) => `${say(x) || x.getAttribute("aria-label")} ${Math.round(x.getBoundingClientRect().height)}`) : [],
        text: document.body.innerText.replace(/\s+/g, " ").slice(0, 160),
        path: location.pathname + location.search,
      };
    });
  /** Waits for the words, on a page that broke too: what is on the screen then is what the checks read. */
  const missed = (p: any) => p.waitForFunction(([says, broke]: string[]) => document.body.innerText.includes(says) || document.body.innerText.includes(broke), [SAYS, BROKE], { timeout: 15_000 }).then(() => p.waitForTimeout(250), () => {});
  const styled = (p: any, key: string) => p.evaluate((css: string[]) => css.filter((f) => ![...document.styleSheets].some((s) => s.href?.includes(f))), filesOf(key).filter((f) => f.endsWith(".css")));
  const TAPS = [
    { who: "NEW" as Who, name: "Ask Priya", part: "app/post/ui3/NextStep.tsx -> ./NextStepSheet", opens: (p: any) => p.waitForFunction(() => /Priya/.test((document.querySelector('[role="dialog"]') as HTMLElement | null)?.innerText ?? ""), null, { timeout: 15_000 }) },
    { who: "LONG" as Who, name: "Reply to Rhea", part: "app/post/ui3/HomeLoop.tsx -> ../FollowUpSheet", opens: (p: any) => p.waitForSelector("#fu-body", { timeout: 15_000 }) },
  ];
  const button = (p: any, name: string) => p.getByRole("button", { name, exact: true }).first();
  const yes = (x: Promise<unknown>) => x.then(() => true, () => false);
  const jobs: [string, () => Promise<void>][] = [];
  const job = (part: string, f: () => Promise<void>) => void (!ONLY.length || ONLY.includes(part) ? jobs.push([part, f]) : 0);

  for (const w of [390, 1280])
    for (const t of TAPS)
      job("tap", async () => {
        const tag = `${t.name}, ${w}`;
        const slug = t.name.toLowerCase().replace(/ /g, "-");
        const { ctx, p } = await open(t.who, w);
        const home = await look(p);
        await ctx.setOffline(true);
        await button(p, t.name).click();
        await missed(p);
        const off = await look(p);
        check(`${tag}: offline, the page stays`, off.page && off.path === home.path, off);
        check(`${tag}: the sheet says it didn't go through, once, with Try again and nothing else to press but its close`, off.dialogs === 1 && off.says === `${SAYS} Try again` && off.buttons.join() === "Done,Try again" && !off.small.length, off);
        check(`${tag}: the sheet has focus`, off.inside, off.focus);
        await shot(p, `1-offline-${slug}`);
        const more = (await yes(button(p, "Try again").click({ timeout: 3_000 }))) && (await p.waitForTimeout(700), await missed(p), await look(p));
        check(`${tag}: Try again while still offline says it again`, !!more && more.page && more.dialogs === 1 && more.frames === 1 && more.says === `${SAYS} Try again`, more);
        await ctx.setOffline(false);
        const opened = (await yes(button(p, "Try again").click({ timeout: 3_000 }))) && (await yes(t.opens(p)));
        const on = await look(p);
        check(`${tag}: back online, Try again opens it`, opened && on.page && on.dialogs === 1 && on.frames === 0 && !on.says.includes(SAYS), on);
        const bare = await styled(p, t.part);
        check(`${tag}: with its own look`, opened && !bare.length, bare);
        await shot(p, `2-opened-${slug}`);
        await p.keyboard.press("Escape");
        await p.waitForTimeout(900);
        const shut = await look(p);
        check(`${tag}: closed, the page is as it was and the button has focus again`, shut.page && !shut.dialogs && shut.focus === t.name && shut.path === home.path, shut);
        await ctx.close();
      });

  // Every way to close it, on one member.
  job("close", async () => {
    const { ctx, p } = await open("LONG", 390);
    const url = p.url();
    await ctx.setOffline(true);
    const ways: [string, () => Promise<unknown>][] = [
      ["Back", () => p.evaluate(() => history.back())],
      ["Escape", () => p.keyboard.press("Escape")],
      ["its close", () => button(p, "Done").click()],
      ["a tap beside it", () => p.mouse.click(195, 60)],
    ];
    for (const [name, close] of ways) {
      await button(p, "Reply to Rhea").click({ timeout: 3_000 }).catch(() => {});
      await missed(p);
      const was = await look(p);
      await close().catch(() => {});
      await p.waitForTimeout(700);
      const now = await look(p);
      check(`${name} closes it, on the same page`, was.says.startsWith(SAYS) && was.dialogs === 1 && !now.dialogs && !now.frames && now.page && p.url() === url && now.focus === "Reply to Rhea", [was.says, now]);
    }
    await ctx.close();
  });

  for (const w of [390, 1280])
    job("slow", async () => {
      const { ctx, p, net } = await open("LONG", w);
      net.now = SHOTS ? 5000 : 1500; // time enough for a picture of it
      await button(p, "Reply to Rhea").click();
      const came = await yes(p.waitForSelector('[data-sheet-frame="wait"]', { timeout: 1_400 }));
      const wait = await look(p);
      check(`slow, ${w}: the sheet's frame is there while its code is on its way, and focus stays on the button`, came && wait.page && wait.frames === 1 && !wait.dialogs && wait.focus === "Reply to Rhea", wait);
      await shot(p, "3-on-its-way");
      const ok = await yes(p.waitForSelector("#fu-body", { timeout: 20_000 }));
      const on = await look(p);
      check(`slow, ${w}: then the sheet, and no frame`, ok && on.dialogs === 1 && !on.frames, on);
      await p.keyboard.press("Escape");
      await p.waitForTimeout(700);
      // Its code is here now: it opens at once, with no frame before it.
      await p.evaluate(() => {
        const w = window as unknown as { frames_: number };
        w.frames_ = 0;
        new MutationObserver(() => (w.frames_ += document.querySelectorAll("[data-sheet-frame]").length)).observe(document.body, { childList: true, subtree: true });
      });
      await button(p, "Reply to Rhea").click();
      await yes(p.waitForSelector("#fu-body", { timeout: 5_000 }));
      check(`slow, ${w}: the second time it opens with no frame at all`, (await p.evaluate(() => (window as unknown as { frames_: number }).frames_)) === 0 && (await look(p)).dialogs === 1);
      await ctx.close();
    });

  job("late", async () => {
    const { ctx, p, net } = await open("LONG", 390);
    net.now = 15_000;
    await button(p, "Reply to Rhea").click();
    const said = await yes(p.waitForSelector('[data-sheet-frame="late"]', { timeout: 14_000 }));
    const late = await p.evaluate(() => (document.querySelector("[data-sheet-frame]") as HTMLElement | null)?.innerText.replace(/\s+/g, " ").trim() ?? "");
    check("past 12 seconds the frame says Merlin is taking a while, with Try again", said && late === "Merlin is taking a while. Try again", late);
    await shot(p, "4-taking-long");
    await yes(button(p, "Try again").click({ timeout: 2_000 }));
    const ok = await yes(p.waitForSelector("#fu-body", { timeout: 30_000 }));
    const on = await look(p);
    check("and the sheet still opens the moment it is here", ok && on.dialogs === 1 && !on.frames && on.page, on);
    await ctx.close();
  });

  job("release", async () => {
    const { ctx, p, net } = await open("LONG", 1280);
    net.now = "gone";
    await button(p, "Reply to Rhea").click();
    await missed(p);
    const was = await look(p);
    check("the page is from before a release: the sheet says it didn't go through, and the page stays", was.page && was.dialogs === 1 && was.says === `${SAYS} Try again`, was);
    await p.waitForTimeout(500);
    net.now = "on";
    const read = p.waitForEvent("load", { timeout: 15_000 }).then(() => true, () => false);
    await yes(button(p, "Try again").click({ timeout: 3_000 }));
    const again = await read;
    await yes(p.waitForSelector("[data-day-head]", { timeout: 30_000 }));
    await p.waitForLoadState("networkidle").catch(() => {});
    await yes(button(p, "Reply to Rhea").click());
    check("Try again reads the page again, and then it opens", again && (await yes(p.waitForSelector("#fu-body", { timeout: 15_000 }))), await look(p));
    await ctx.close();
  });

  for (const w of [390, 1280])
    job("page", async () => {
      // The page's code couldn't be fetched ahead either.
      const home = new Set(["app/post/ui3/pages.tsx -> ./Home", "app/post/TradingPost.tsx -> ./ui3/Frame", "app/post/ui3/Frame.tsx -> ./pages"].flatMap(filesOf));
      const own = filesOf("app/post/ui3/pages.tsx -> ./Crystal").filter((f) => !home.has(f));
      const { ctx, p, net } = await open("LONG", w, { now: "off", only: own });
      await p.locator("nav, [role=navigation]").getByRole("button", { name: "Crystal Ball" }).or(p.locator("nav, [role=navigation]").getByRole("link", { name: "Crystal Ball" })).first().click();
      await p.waitForFunction((broke: string) => /didn't load\./.test(document.body.innerText) || document.body.innerText.includes(broke), BROKE, { timeout: 15_000 }).catch(() => {});
      await p.waitForTimeout(250);
      const off = await p.evaluate(() => {
        const s = document.querySelector<HTMLElement>('[data-state="error"]');
        return { says: s?.innerText.replace(/\s+/g, " ").trim() ?? "", nav: document.querySelectorAll("nav").length, broke: /This page hit a problem/.test(document.body.innerText), text: document.body.innerText.replace(/\s+/g, " ").slice(0, 200) };
      });
      check(`a page, ${w}: Crystal Ball says it didn't load, in its own place, with Try again`, own.length > 0 && !off.broke && off.nav > 0 && off.says === "Crystal Ball didn't load. Merlin couldn't be reached. Check your connection and try again. Try again", { own, ...off });
      await shot(p, "5-page-missed");
      net.now = "on";
      await yes(p.locator("[data-retry]").first().click({ timeout: 3_000 }));
      const ok = await yes(p.waitForFunction(() => !document.querySelector('[data-state="error"], [data-state="loading"]') && document.querySelectorAll("main button").length > 3, null, { timeout: 20_000 }));
      const bare = await styled(p, "app/post/ui3/pages.tsx -> ./Crystal");
      check(`a page, ${w}: Try again draws it, with its own look`, ok && !bare.length, { ok, bare, text: (await look(p)).text });
      await shot(p, "6-page-opened");
      await ctx.close();
    });

  job("quiet", async () => {
    // A part that shows nothing by itself couldn't be fetched as the app opened.
    const own = filesOf("app/post/TradingPost.tsx -> ./ui3/InviteKnown");
    const { ctx, p, net } = await open("LONG", 1280, { now: "off", only: own });
    await p.waitForTimeout(500);
    const was = await look(p);
    check("a part that shows nothing by itself takes nothing away when it can't be had", own.length > 0 && was.page && !was.dialogs, { own, ...was });
    const js = own.find((f) => f.endsWith(".js"))!;
    // A release took its file away meanwhile. It asks by itself, and never reads the page again under what a member is typing.
    net.now = "gone";
    await p.evaluate(() => ((window as any).__same = true));
    for (let i = 0; i < 3; i++) {
      const asked = p.waitForResponse((r: any) => r.url().includes(js) && r.request().method() === "HEAD" && r.status() === 404, { timeout: 5_000 }).then(() => true, () => false);
      await p.evaluate(() => window.dispatchEvent(new Event("online")));
      if (!(await asked)) check("it asks again, and hears that the file is gone", false, { round: i });
      await p.waitForTimeout(400);
    }
    check("a file that a release took away never reloads the page by itself", (await p.evaluate(() => (window as any).__same === true)) && (await look(p)).page);
    net.now = "on";
    const came = p.waitForResponse((r: any) => r.url().includes(js) && r.ok(), { timeout: 5_000 }).then(() => true, () => false);
    await p.evaluate(() => window.dispatchEvent(new Event("online")));
    check("and is there once the connection is", await came);
    await ctx.close();
  });

  // Out of the server's files: a sheet's code is the browser's alone.
  if (!ONLY.length) {
    const under = path.join(ROOT, ".next/server");
    const holds = (readdirSync(under, { recursive: true }) as string[]).filter((f) => f.endsWith(".js") && readFileSync(path.join(under, f), "utf8").includes("fu-body"));
    check("a sheet's code is in none of the server's files", !holds.length, holds);
  }

  const lanes = Array.from({ length: 3 }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) await j[1]().catch((e: Error) => check(`${j![0]}: ran to its end`, false, e.message.split("\n")[0]));
  });
  await Promise.all(lanes);
  await browser.close();
  check("the server said nothing wrong", !/⨯|Error:/.test(log), log.split("\n").filter((l) => /⨯|Error:/.test(l)).slice(0, 4));
}
