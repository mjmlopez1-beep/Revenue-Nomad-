/**
 * The privacy card on Home in a browser (app/post/ChangesCard.tsx, lib/policy/changes.ts), on its own
 * server and a made-up seed, phone and desk:
 *  - a member who opens Merlin and never reaches Home is not marked; the card below the screen is not marked until it is in view;
 *  - the first time it is really on their screen is kept, and not by an admin looking at Merlin as a member;
 *  - See settings opens the switch; Not now and the X close it; each for good, on a second device too;
 *  - the switch says their own day.
 *
 *   npx next build && npx tsx scripts/test-changes-web.mts      PICS=<folder> keeps the pictures
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";
import { dayFor, startWords } from "../lib/policy/steps";
import { POLICY, dayWords, policyStarted } from "../lib/policy/core.ts";
import { saysWho } from "../lib/policy/yeses.ts";
import { WF_ASK, YES_SETTING } from "../lib/policy/words.ts";

const { chromium } = createRequire(import.meta.url)(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PICS = process.env.PICS;
const PORT = Number(process.env.CHANGES_PORT ?? 4623);
const BASE = `http://localhost:${PORT}`;
const dir = mkdtempSync(path.join(tmpdir(), "rn-changes-web-"));
const FILE = path.join(dir, "intel.json");
W.writeWorld(dir);
{
  // Two who joined with a version that already covers them: the policy is updated, and that is all their card says.
  const s = JSON.parse(readFileSync(FILE, "utf8"));
  const at = new Date(Date.now() - 86_400_000).toISOString();
  s.grow = { ...(s.grow ?? {}), agreed: { ...(s.grow?.agreed ?? {}), [W.ID.TRIAL]: { v: "1.10", at, how: "join" }, [W.ID.FREE]: { v: "1.9", at, how: "join" } } };
  s.aiDrafts = { ...(s.aiDrafts ?? {}), [W.ID.TRIAL]: at };
  s.workflows = { [W.ID.TRIAL]: { flows: [{ id: "wf_made1", name: "Tell me", on: false, trigger: "known", scope: { kind: "contacts" }, steps: [{ key: "tell" }], cap: 5, warn: null, createdAt: at, updatedAt: at }], runs: [], reminders: [], drafts: [], keys: [] } };
  s.evidenceAi = { ...(s.evidenceAi ?? {}), [W.ID.TRIAL]: at };
  writeFileSync(FILE, JSON.stringify(s));
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 500)}`}`);
};
const env: Record<string, string | undefined> = { ...process.env, ...W.worldEnv(dir, BASE), RN_ADMIN_EMAILS: "loop-calm@example.com", RN_JOBS: "0", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1" };
for (const k of W.WORLD_UNSET) delete env[k];
// Merlin can write (so Workflows asks), and nothing can go out: the service it would write with is a closed door on this machine.
Object.assign(env, { RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "made-up-key", RN_AI_MODEL: "made-up", RN_SCAN_TEST: "1", RN_AI_TEST_BASE_URL: "http://127.0.0.1:9" });
delete env.DATABASE_URL;
// On the evening before the release day the policy's card is not due yet: the server and the browser then run on the release day itself.
const DAY_OF = new Date().toISOString().slice(0, 10) < POLICY.released ? `${POLICY.released}T15:00:00Z` : null;
if (DAY_OF) Object.assign(env, { RN_TEST_NOW: DAY_OF, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${path.join(ROOT, "scripts/shiftClock.cjs")}`.trim() });
const srv = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: "ignore" });
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Kept = { shown?: Record<string, string>; closed?: Record<string, string> } | undefined;
const kept = (id: string): Kept => JSON.parse(readFileSync(FILE, "utf8")).grow?.changes?.[id];
const until = async (f: () => boolean | Promise<boolean>, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await nap(150)) if (await f()) return true;
  return f();
};
const b = await chromium.launch();
const errors: string[] = [];
const open = async (tok: string, w: number, h: number, more: Record<string, string> = {}, timezoneId?: string) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, ...(timezoneId ? { timezoneId } : {}), ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await c.addCookies([{ name: "rn_table", value: tok, url: BASE }, ...Object.entries(more).map(([name, value]) => ({ name, value, url: BASE }))]);
  if (DAY_OF) await c.addInitScript((createRequire(import.meta.url)("./shiftClock.cjs") as { shiftClock(ms: number): string }).shiftClock(Date.parse(DAY_OF)));
  const p = await c.newPage();
  p.on("pageerror", (e: Error) => errors.push(e.message));
  return p;
};
const CARD = "[data-changes-card]";
try {
  for (let i = 0; i < 160 && !(await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)); i++) await nap(500);
  for (const [w, h, id, tok, other, otherTok] of [
    [390, 844, W.ID.LONG, W.TOK.LONG, W.ID.CAL, W.TOK.CAL],
    [1440, 900, W.ID.CAL, W.TOK.CAL, W.ID.LONG, W.TOK.LONG],
  ] as const) {
    console.log(`\n${w} wide`);
    const first = w < 500;
    const p = await open(tok, w, h);
    if (first) {
      await p.goto(`${BASE}/?p=pipeline`, { waitUntil: "load" });
      await nap(3500);
      check("opened Merlin, never reached Home: not marked", !kept(id) && (await p.locator(CARD).count()) === 0, kept(id));
      const ad = await open(W.TOK.CALM, w, h, { rn_as_member: "1" });
      await ad.goto(`${BASE}/`, { waitUntil: "load" });
      await ad.locator(CARD).waitFor({ timeout: 60_000 });
      await ad.locator(CARD).scrollIntoViewIfNeeded();
      await nap(2500);
      check("an admin looking as a member sees the card and marks nothing", !kept(W.ID.CALM), kept(W.ID.CALM));
      await ad.locator(CARD).getByRole("button", { name: "Not now" }).click();
      await nap(1200);
      check("...nor by closing it", !kept(W.ID.CALM), kept(W.ID.CALM));
      await ad.context().close();
      // Below the screen: a window too short for it.
      const low = await open(otherTok, 390, 200);
      await low.goto(`${BASE}/`, { waitUntil: "load" });
      await low.locator(CARD).waitFor({ timeout: 60_000 });
      await low.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await nap(200);
      const before = kept(other);
      await low.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await nap(2500);
      check("on the page but off the screen: not marked", !before && !kept(other), kept(other));
      await low.context().close();
    }
    await p.goto(`${BASE}/`, { waitUntil: "load" });
    const card = p.locator(CARD);
    await card.waitFor({ timeout: 60_000 });
    await card.evaluate((e: Element) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - innerHeight / 4));
    check("on their screen: kept", await until(() => !!kept(id)?.shown?.steps), kept(id));
    const shown = kept(id)?.shown?.steps ?? "";
    const text = (await card.innerText()).split("\n").map((x: string) => x.trim()).filter(Boolean);
    check("its words, whole", JSON.stringify(text) === JSON.stringify(["Privacy", "Merlin will start recording the steps you take.", `Starts ${startWords(dayFor(Date.parse(shown)))}. Turn it off any time.`, policyStarted() ? "The privacy policy is updated too." : `The new privacy policy starts ${dayWords(POLICY.starts)}.`, "See settings", "Not now"]), text);
    const box = await card.evaluate((e: Element) => ({ over: document.documentElement.scrollWidth - innerWidth, small: [...e.querySelectorAll("button")].filter((x) => x.getBoundingClientRect().height < 44 || x.getBoundingClientRect().width < 44).length }));
    check("nothing past the edge, every button 44 or more", box.over <= 0 && !box.small, box);
    await nap(400);
    if (PICS) await p.screenshot({ path: path.join(PICS, `card-${w}.png`) });
    const two = await open(tok, w, h);
    await two.goto(`${BASE}/`, { waitUntil: "load" });
    await two.locator(CARD).waitFor({ timeout: 60_000 });
    await two.locator(CARD).scrollIntoViewIfNeeded();
    await nap(1500);
    check("a second device shows it too and moves nothing", kept(id)?.shown?.steps === shown && !kept(id)?.closed);
    if (first) await card.getByRole("button", { name: "See settings" }).click();
    else await card.getByRole("button", { name: "Not now" }).click();
    check(first ? "See settings closes it" : "Not now closes it", (await until(() => !!kept(id)?.closed?.steps)) && (await p.locator(CARD).count()) === 0, kept(id));
    if (first) {
      const sw = p.locator("#steps");
      await sw.waitFor({ timeout: 30_000 });
      await nap(900);
      check("...and opens Settings at the switch", await sw.evaluate((e: Element) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && document.activeElement === e; }));
    } else await p.goto(`${BASE}/?p=settings&sec=priv`, { waitUntil: "load" });
    const day = `Starts ${startWords(dayFor(Date.parse(shown)), true)}.`;
    await p.locator("#steps").waitFor({ timeout: 30_000 });
    await nap(700);
    check("the switch is on and says their own day", (await p.locator("#steps").getAttribute("aria-checked")) === "true" && (await p.locator("body").innerText()).includes(day), day);
    if (PICS) await p.screenshot({ path: path.join(PICS, `switch-${w}.png`) });
    await two.reload({ waitUntil: "load" });
    await nap(4000);
    check("gone on the second device", (await two.locator(CARD).count()) === 0);
    await two.context().close();
    if (!first) {
      await p.locator("#steps").click();
      await p.waitForFunction(() => document.querySelector("#steps")?.getAttribute("aria-checked") === "false");
      await nap(500);
      if (PICS) await p.screenshot({ path: path.join(PICS, `switch-off-${w}.png`) });
    }
    await p.context().close();
  }
  const x = await open(W.TOK.CALM, 390, 844, {}, "Pacific/Auckland");
  await x.goto(`${BASE}/`, { waitUntil: "load" });
  await x.locator(CARD).waitFor({ timeout: 60_000 });
  const far = `Starts ${startWords(dayFor(DAY_OF ? Date.parse(DAY_OF) : Date.now()), false, "Pacific/Auckland")}. Turn it off any time.`;
  check("in Auckland the card says Auckland's day", (await x.locator(CARD).innerText()).includes(far), far);
  await x.locator(CARD).getByRole("button", { name: "Close" }).click();
  check("the X closes it for good", (await until(() => !!kept(W.ID.CALM)?.closed?.steps)) && !!kept(W.ID.CALM)?.shown?.steps);
  await x.reload({ waitUntil: "load" });
  await nap(4000);
  check("...after a reload too", (await x.locator(CARD).count()) === 0);
  console.log("\nA yes from before, on Workflows");
  {
    const p = await open(W.TOK.TRIAL, 1440, 900);
    await p.goto(`${BASE}/?p=alerts`, { waitUntil: "load" });
    const ask = p.locator("[data-yes-again]");
    await ask.waitFor({ timeout: 60_000 });
    const text = (await ask.innerText()).split("\n").map((x: string) => x.trim()).filter(Boolean);
    check("one card asks once more and names who gets the words", JSON.stringify(text) === JSON.stringify([WF_ASK.tabAgain, WF_ASK.head, WF_ASK.line, "How this works", WF_ASK.yesAgain, WF_ASK.no]), text);
    await nap(700);
    if (PICS) await p.screenshot({ path: path.join(PICS, "workflows-ask-1440.png") });
    await ask.getByRole("button", { name: WF_ASK.yesAgain }).click();
    check("one tap: a yes for workflows alone, and the card is gone", (await until(() => saysWho(JSON.parse(readFileSync(FILE, "utf8")).workflowAi?.[W.ID.TRIAL]))) && !saysWho(JSON.parse(readFileSync(FILE, "utf8")).aiDrafts?.[W.ID.TRIAL]) && (await until(async () => (await ask.count()) === 0)));
    await p.reload({ waitUntil: "load" });
    await nap(4000);
    check("...after a reload too", (await ask.count()) === 0);
    await p.context().close();
  }
  console.log("\nThe policy is updated");
  for (const [w, h, who] of [[1440, 900, "TRIAL"], [390, 844, "FREE"]] as const) {
    const p = await open(W.TOK[who], w, h);
    await p.goto(`${BASE}/`, { waitUntil: "load" });
    const card = p.locator(CARD);
    await card.waitFor({ timeout: 60_000 });
    await card.evaluate((e: Element) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - innerHeight / 4));
    const text = (await card.innerText()).split("\n").map((x: string) => x.trim()).filter(Boolean);
    check(`${w}: the note, whole, two buttons, nothing to agree to`, JSON.stringify(text) === JSON.stringify(["Privacy", "The privacy policy is updated.", policyStarted() ? "Nothing to agree to. See what changed." : `The new one starts ${dayWords(POLICY.starts)}. Nothing to agree to.`, "See settings", "Not now"]), text);
    await nap(700);
    if (PICS) await p.screenshot({ path: path.join(PICS, `policy-card-${w}.png`) });
    if (w > 500) {
      await card.getByRole("button", { name: "See settings" }).click();
      const read = p.locator("#yeses");
      await read.waitFor({ timeout: 30_000 });
      await nap(900);
      check("See settings opens Privacy at the policy's own row, which links what changed", (await read.getAttribute("href")) === "/privacy#changes" && (await read.evaluate((e: Element) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })));
      if (PICS) await p.screenshot({ path: path.join(PICS, `policy-settings-${w}.png`) });
      const rows = () => p.locator('button[aria-label^="Take it back"]');
      check("each yes they gave has its own button", (await rows().count()) === 3, await rows().count());
      check("...and says that Merlin asks once more of the ones said to the old words, not of the one said now", (await p.getByText(YES_SETTING.again).count()) === 2);
      await rows().first().click();
      check("one tap takes that one back, and it is saved", (await until(() => !JSON.parse(readFileSync(FILE, "utf8")).aiDrafts?.[W.ID[who]])) && !!JSON.parse(readFileSync(FILE, "utf8")).evidenceAi?.[W.ID[who]] && (await until(async () => (await rows().count()) === 2)) && !!JSON.parse(readFileSync(FILE, "utf8")).workflowAi?.[W.ID[who]], await rows().count());
      if (PICS) await p.screenshot({ path: path.join(PICS, `policy-settings-after-${w}.png`) });
    } else await card.getByRole("button", { name: "Close" }).click();
    check(`${w}: closed for good, and what they agreed to is unchanged`, (await until(() => !!kept(W.ID[who])?.closed?.policy)) && JSON.parse(readFileSync(FILE, "utf8")).grow.agreed[W.ID[who]].v === (who === "TRIAL" ? "1.10" : "1.9"));
    await p.goto(`${BASE}/`, { waitUntil: "load" });
    await nap(4000);
    check(`${w}: not back after a reload`, (await p.locator(CARD).count()) === 0);
    await p.context().close();
  }
  check("no page errors", !errors.length, [...new Set(errors)]);
} catch (e) {
  failed++;
  console.log("FAIL  the suite stopped:", e);
} finally {
  await b.close();
  srv.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
