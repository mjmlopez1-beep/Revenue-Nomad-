/**
 * Money in a real browser: the built app on one made-up day (scripts/moneyWorld.mts), and pages open on Money as its members.
 * For scripts/test-money-ui.mts, and by hand for pictures. Nothing leaves this machine: the server has no key of anyone's, and
 * every request a page makes to somewhere else is stopped.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import type { MoneySource } from "../lib/moneyTypes";
import { browserClock, moneyEnv, moneyToken, writeMoneyWorld } from "./moneyWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");

export function chromium(): any {
  const req = createRequire(import.meta.url);
  try {
    return req("playwright").chromium;
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")).chromium;
  }
}

export interface MoneyApp {
  base: string;
  /** A member's records as the server started with them. */
  source(key: string): MoneySource;
  /** Pipeline as this member, `w` wide. `money`: on to its Money tab, once its numbers are there (the default). */
  open(key: string, w: number, o?: { money?: boolean; scale?: number; reduced?: boolean; /** Before the first page is asked for. */ before?: (p: any) => Promise<unknown> }): Promise<any>;
  /** GET /api/money as this member, or POST one tap. */
  api(key: string, op?: object): Promise<any>;
  /** What broke in a page or on the server, as it happened. */
  errors: string[];
  stop(): Promise<void>;
}

/** The second reader of an SOW is set up, so Merlin asks before the first file. Its address answers nothing: no word of a file leaves this machine. */
export const READER = { RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "test-key-not-real", RN_AI_MODEL: "test-model", RN_AI_TEST_BASE_URL: "http://127.0.0.1:9" };

export async function moneyApp(br: any, port: number, day: string, keys: readonly string[], more: Record<string, string> = {}, after?: (dir: string) => void): Promise<MoneyApp> {
  const base = `http://localhost:${port}`;
  const dir = mkdtempSync(path.join(tmpdir(), "rn-moneyui-"));
  const sources = writeMoneyWorld(dir, keys);
  after?.(dir);
  let log = "";
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { cwd: ROOT, env: moneyEnv(dir, base, day, more) });
  server.stdout?.on("data", (d) => (log += d));
  server.stderr?.on("data", (d) => (log += d));
  const stop = async () => {
    const over = new Promise((r) => server.once("exit", r));
    server.kill("SIGTERM");
    await Promise.race([over, new Promise((r) => setTimeout(r, 4000))]);
    server.kill("SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  };
  let up = false;
  for (let k = 0; k < 480 && !up && server.exitCode === null; k++) {
    up = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 250));
  }
  if (!up) {
    await stop();
    throw new Error(`the server didn't start: ${log.slice(-800)}`);
  }
  const errors: string[] = [];
  const api: MoneyApp["api"] = async (key, op) => {
    const cookie = `rn_table=${moneyToken(key)}`;
    const r = await fetch(`${base}/api/money?today=${day}`, op ? { method: "POST", headers: { "content-type": "application/json", origin: base, cookie, "x-rn-answer": "soft" }, body: JSON.stringify({ today: day, ...op }) } : { headers: { cookie } });
    return r.json();
  };
  const open: MoneyApp["open"] = async (key, w, o = {}) => {
    const phone = w < 600;
    const ctx = await br.newContext({ viewport: { width: w, height: phone ? 844 : 800 }, deviceScaleFactor: o.scale ?? 1, timezoneId: "America/New_York", reducedMotion: o.reduced === false ? "no-preference" : "reduce", ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: moneyToken(key), url: base }]);
    await ctx.route((u: URL) => !u.href.startsWith(base) && !/^(data|blob):/.test(u.href), (r: any) => r.abort());
    await ctx.addInitScript(`globalThis.__name = (f) => f;${browserClock(day)}`);
    const p = await ctx.newPage();
    p.setDefaultTimeout(15_000);
    p.on("pageerror", (e: Error) => errors.push(`${key} at ${w}: ${e.message}`));
    p.on("response", (r: any) => r.status() >= 500 && errors.push(`${key} at ${w}: ${r.status()} ${r.url()}`));
    await o.before?.(p);
    await p.goto(`${base}/?p=pipeline`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await p.waitForSelector(".pn [data-tab-h], .mo h1", { timeout: 40_000, state: "attached" });
    if (o.money === false) return p;
    if (phone) await p.locator('.pn-tabs button[data-tab="money"]').click();
    else await p.locator(".pn-top button", { hasText: /^Money$/ }).click();
    await p.waitForSelector(".mo h1", { timeout: 20_000 });
    return p;
  };
  return { base, source: (key) => structuredClone(sources[key]), open, api, errors, stop };
}
