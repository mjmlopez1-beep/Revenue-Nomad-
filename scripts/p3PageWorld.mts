/** A server and a browser for the template screens (test-p3-page.mts, test-p3-lines.mts): made-up members, the switches on or off, nothing real. */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";

const { chromium } = createRequire(import.meta.url)(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const seen = { passed: 0, failed: 0 };
export const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) seen.passed++;
  else seen.failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 500)}`}`);
};
export const done = async () => {
  await browser.close();
  console.log(`\n${seen.passed} passed, ${seen.failed} failed`);
  process.exit(seen.failed ? 1 : 0);
};
const browser = await chromium.launch();
export interface World {
  base: string;
  /** What the server has written, as it is on the disk. */
  kept: () => string;
  /** What the server logged. */
  log: () => string;
}
/** A server on a world of its own. `env` on top of the rebuilt Proposals. */
export async function served(port: number, more: Record<string, string>, fn: (w: World) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-p3-page-"));
  const base = `http://localhost:${port}`;
  W.writeWorld(dir);
  const env: Record<string, string | undefined> = { ...process.env, ...W.worldEnv(dir, base), RN_JOBS: "0", RN_PROPOSALS: "1", RN_PROPOSALS3: "1" };
  for (const k of [...W.WORLD_UNSET, "RN_P3_TEMPLATES", "RN_P3_SECOND", "DATABASE_URL"]) delete env[k];
  const srv = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { cwd: ROOT, env: { ...env, ...more } as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  for (const s of [srv.stdout, srv.stderr]) s.on("data", (x) => (log += x));
  try {
    for (let i = 0; i < 160 && !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) await nap(500);
    await fn({ base, kept: () => readFileSync(path.join(dir, "intel.json"), "utf8"), log: () => log });
  } catch (e) {
    check(`it stopped: ${String((e as Error)?.message ?? e).slice(0, 400)}`, false);
  } finally {
    srv.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}
/** A member's own page, `w` wide. `pictures`: PICS=<folder> keeps one of each state. */
export async function opened(base: string, w: number, at = "/?p=proposals") {
  const c = await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 800 }, deviceScaleFactor: 2, ...(w < 600 ? { isMobile: true, hasTouch: true } : {}) });
  await c.addCookies([{ name: "rn_table", value: W.TOK.CALM, url: base }]);
  const p = await c.newPage();
  p.setDefaultTimeout(20_000);
  p.on("pageerror", (e: Error) => check(`no error on the page: ${e.message}`, false));
  await p.goto(`${base}${at}`, { waitUntil: "load" });
  const view = (v: string) => p.locator(`.tpl[data-view="${v}"]`).waitFor({ timeout: 30_000 });
  return {
    p,
    view,
    /** From the list to "Show Merlin a proposal that won." */
    async start() {
      await p.locator("[data-tpl-open]").click({ timeout: 60_000 });
      await p.locator('.tpl[data-view="start"], .tpl[data-view="kinds"]').waitFor();
      await nap(500);
      if ((await p.getAttribute(".tpl", "data-view")) === "kinds") await p.click("text=Add one that won");
      await view("start");
    },
    file: (text: string, name = "larkfield.md") => p.locator("[data-tpl-file]").setInputFiles({ name, mimeType: "text/markdown", buffer: Buffer.from(text) }),
    /** The same words as a PDF, printed by the browser. */
    async pdf(text: string) {
      const q = await browser.newPage();
      await q.setContent(text.split("\n").map((l) => (l.startsWith("#") ? `<h2>${l.replace(/^#+ /, "")}</h2>` : `<p>${l}</p>`)).join(""));
      const buffer = await q.pdf({ format: "Letter" });
      await q.close();
      await p.locator("[data-tpl-file]").setInputFiles({ name: "larkfield.pdf", mimeType: "application/pdf", buffer });
    },
    api: (body: object) => p.evaluate((b: object) => fetch("/api/proposals3", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json()), body),
    async shot(n: string) {
      await nap(250);
      if (process.env.PICS) await p.screenshot({ path: path.join(process.env.PICS, `${n}-${w}.png`) });
      check(`nothing sticks out sideways (${n})`, await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    },
  };
}
/** A proposal nobody wrote. `[from, to]` pairs change its words. */
export const won = (...swap: [string, string][]) =>
  swap.reduce((t, [a, b]) => t.replace(a, b), `# Fractional CFO for Larkfield Energy
Prepared for Marcus Bell, CEO, Larkfield Energy
Prepared by Quinn Loopmade
## What we heard
Larkfield Energy pays its vendors three weeks late. Marcus wants that down to five days.
## The first 90 days
- Read a year of bills and list what is late
- Set up a ten week view of cash
- Rank the vendors for the shipyard by date
- Sit with the desk for two mornings
- Teach one person to run it without me
## How we work together
You get a short note every Friday. I am there two days a week. I answer within one working day. Fern Hollow prints the monthly report.
## Where this has worked
Harborline Data closed its books in 21 days when I arrived. I rebuilt the close with the team. Four months later it took 6 days.
## Fees
The fee is $9,000 a month for 6 months.
Bills are due within 15 days.
Extra hours are agreed in writing first.
## Terms
- Either side can stop with 30 days of notice
- What you tell me stays private
`);
