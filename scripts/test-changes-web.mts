/**
 * How a member hears of a new policy, in a browser, on its own server and a made-up seed, phone and desk (owner, Dec 29, 2026):
 *  - Home has no card about it for anyone, whatever they joined with, and nothing is marked;
 *  - Settings, Privacy has one quiet row, with the day it was updated and what changed behind Read it;
 *  - the switch about steps says January 1, or runs from then on, and is one tap off;
 *  - each yes is one tap back, and Workflows asks once more.
 *
 *   npx next build && npx tsx scripts/test-changes-web.mts      PICS=<folder> keeps the pictures
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";
import { STEPS_DAY, startWords } from "../lib/policy/steps";
import { POLICY, TERMS, versionLine } from "../lib/policy/core.ts";
import { saysWho } from "../lib/policy/yeses.ts";
import { STEPS_SWITCH, WF_ASK, YES_SETTING } from "../lib/policy/words.ts";

const { chromium } = createRequire(import.meta.url)(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PICS = process.env.PICS;
const PORT = Number(process.env.CHANGES_PORT ?? 4623);
const BASE = `http://localhost:${PORT}`;
const dir = mkdtempSync(path.join(tmpdir(), "rn-changes-web-"));
const FILE = path.join(dir, "intel.json");
const TOLD_LATER = { shown: { steps: "2026-12-24T18:00:00.000Z" }, closed: { steps: "2026-12-24T18:01:00.000Z" } };
W.writeWorld(dir);
{
  // Two who joined with a version that already says steps are recorded. Everyone else is from before.
  const s = JSON.parse(readFileSync(FILE, "utf8"));
  const at = new Date(Date.now() - 86_400_000).toISOString();
  s.grow = { ...(s.grow ?? {}), agreed: { ...(s.grow?.agreed ?? {}), [W.ID.TRIAL]: { v: "1.10", at, how: "join" }, [W.ID.FREE]: { v: "1.9", at, how: "join" } } };
  // One whom Home's card told a later day (14 days after December 24): their day is January 1 like everyone's.
  s.grow.changes = { ...(s.grow.changes ?? {}), [W.ID.LONG]: TOLD_LATER };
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
  const p = await c.newPage();
  p.on("pageerror", (e: Error) => errors.push(e.message));
  return p;
};
/** The words of the cards Home had, and any other notice of a policy. */
const TOLD = /privacy policy|recording the steps|records the steps|privacy settings are updated|new one starts/i;
const read = (f: string) => (JSON.parse(readFileSync(FILE, "utf8")) as { grow?: Record<string, unknown> }).grow?.[f] as Record<string, unknown> | undefined;
try {
  for (let i = 0; i < 160 && !(await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)); i++) await nap(500);
  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    console.log(`\n${w} wide`);
    for (const who of ["NEW", "CAL", "LONG", "CALM", "TRIAL", "FREE"] as const) {
      const p = await open(W.TOK[who], w, h);
      await p.goto(`${BASE}/`, { waitUntil: "load" });
      await p.locator("[data-home-loop], [data-home-early]").first().waitFor({ timeout: 60_000 });
      await nap(3500);
      const text = (await p.locator("body").innerText()) as string;
      check(`${who}: Home says nothing of a policy or of recording, and asks nothing`, !TOLD.test(text) && (await p.locator("[data-changes-card], .na-close").count()) === 0, text.match(TOLD));
      check(`${who}: nothing is marked`, who === "LONG" ? JSON.stringify(kept(W.ID.LONG)) === JSON.stringify(TOLD_LATER) : !kept(W.ID[who]), kept(W.ID[who]));
      if (PICS && who === "LONG") await p.screenshot({ path: path.join(PICS, `home-${w}.png`) });
      await p.context().close();
    }
    const p = await open(W.TOK.LONG, w, h);
    await p.goto(`${BASE}/?p=settings&sec=priv`, { waitUntil: "load" });
    const sw = p.locator("#steps");
    await sw.waitFor({ timeout: 60_000 });
    await nap(700);
    const running = Date.now() >= Date.parse(`${STEPS_DAY}T12:00:00Z`);
    const text = (await p.locator("body").innerText()) as string;
    const says = STEPS_SWITCH.from(startWords(STEPS_DAY));
    check("a member whom Home told January 7: the switch is on and says January 1, until it is that day", (await sw.getAttribute("aria-checked")) === "true" && says === "Starts January 1." && text.includes(says) === !running && !text.includes("January 7"), says);
    const row = p.locator("#yeses");
    const terms = p.locator("#terms");
    check("the policy's own row and the Terms' own: the day each starts, until it has, and Read it opens what changed", text.includes(versionLine(POLICY)) && text.split(versionLine(TERMS)).length > 1 && (await row.innerText()) === YES_SETTING.read && (await row.getAttribute("href")) === "/privacy#changes" && (await terms.innerText()) === YES_SETTING.read && (await terms.getAttribute("href")) === "/terms#changes");
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check("nothing past the edge", over <= 0, over);
    if (PICS) {
      await p.screenshot({ path: path.join(PICS, `switch-${w}.png`) });
      await row.scrollIntoViewIfNeeded();
      await p.screenshot({ path: path.join(PICS, `policy-row-${w}.png`) });
      await sw.scrollIntoViewIfNeeded();
    }
    if (w > 500) {
      await sw.click();
      check("one tap: off, kept, and said", (await until(() => !!(read("steps") as { off?: Record<string, string> } | undefined)?.off?.[W.ID.LONG])) && (await until(async () => ((await p.locator("body").innerText()) as string).includes(STEPS_SWITCH.off))));
    }
    await p.context().close();
  }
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
  console.log("\nWhat they said yes to");
  {
    const p = await open(W.TOK.TRIAL, 1440, 900);
    await p.goto(`${BASE}/?p=settings&sec=priv`, { waitUntil: "load" });
    await p.locator("#yeses").waitFor({ timeout: 60_000 });
    await nap(900);
    const id = W.ID.TRIAL;
    const rows = () => p.locator('button[aria-label^="Take it back"]');
    check("each yes they gave has its own button", (await rows().count()) === 3, await rows().count());
    check("...and says that Merlin asks once more of the ones said to the old words, not of the one said now", (await p.getByText(YES_SETTING.again).count()) === 2);
    await rows().first().click();
    check("one tap takes that one back, and it is saved", (await until(() => !JSON.parse(readFileSync(FILE, "utf8")).aiDrafts?.[id])) && !!JSON.parse(readFileSync(FILE, "utf8")).evidenceAi?.[id] && (await until(async () => (await rows().count()) === 2)) && !!JSON.parse(readFileSync(FILE, "utf8")).workflowAi?.[id], await rows().count());
    check("what they agreed to as they joined is unchanged", (read("agreed") as Record<string, { v: string }>)[id].v === "1.10");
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
