/**
 * One app on a server of its own with the made-up members of homeLoopWorld.mts, and a browser on it (test-wf-tap, test-pipe-undo).
 * Nothing goes out: the server's own calls to the outside are answered here on this machine (a made-up Gmail that takes any note).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import * as W from "./homeLoopWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const { chromium } = createRequire(import.meta.url)(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
/** The app to run: this one, or a folder with another build of it (READY_ROOT), to show that a check fails there. */
const ROOT = process.env.READY_ROOT ?? path.resolve(import.meta.dirname, "..");
export const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

const OUTSIDE = `const real = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  if (/^https?:\\/\\/(localhost|127\\.0\\.0\\.1)[:/]/.test(url)) return real(u, o);
  const say = (x) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
  if (/oauth2\\.googleapis\\.com\\/token/.test(url)) return say({ access_token: "made-up", expires_in: 3600, scope: "https://www.googleapis.com/auth/gmail.send", token_type: "Bearer" });
  if (/gmail\\/v1\\/users\\/me\\/messages\\/send/.test(url)) return (console.log("MADE-UP GMAIL TOOK ONE"), say({ id: "gm" + Date.now(), threadId: "th1" }));
  return new Response("{}", { status: 503 });
};`;

export async function rig(name: string, port: number, o: { env?: Record<string, string>; world?: (s: any, seed: any, t0: number) => void | Promise<void> } = {}) {
  const BASE = `http://localhost:${port}`;
  const dir = mkdtempSync(path.join(tmpdir(), `rn-${name}-`));
  const FILE = path.join(dir, "intel.json");
  const SEED = path.join(dir, "intel-seed.json");
  const env: Record<string, string | undefined> = { ...process.env, ...W.worldEnv(dir, BASE), RN_JOBS: "0", ...o.env };
  for (const k of W.WORLD_UNSET) if (!o.env?.[k]) delete env[k];
  delete env.DATABASE_URL;
  // What this process seals, the server opens.
  process.env.RN_ID_SECRET = env.RN_ID_SECRET;
  W.writeWorld(dir);
  if (o.world) {
    const s = JSON.parse(readFileSync(FILE, "utf8"));
    const seed = JSON.parse(readFileSync(SEED, "utf8"));
    await o.world(s, seed, Date.now());
    writeFileSync(FILE, JSON.stringify(s));
    writeFileSync(SEED, JSON.stringify(seed));
  }
  env.NODE_OPTIONS = `--import data:text/javascript,${encodeURIComponent(OUTSIDE)}`;
  let log = "";
  let srv: ChildProcess | null = null;
  const errors: string[] = [];
  let passed = 0;
  let failed = 0;
  const check = (what: string, ok: boolean, got?: unknown) => {
    if (ok) passed++;
    else failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${what}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 700)}`}`);
  };
  const b = await chromium.launch();
  srv = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
  srv.stdout?.on("data", (x) => (log += x));
  srv.stderr?.on("data", (x) => (log += x));
  const quit = () => !srv || srv.exitCode !== null || srv.signalCode !== null;
  for (let i = 0; i < 160 && !quit() && !(await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)); i++) await nap(500);
  if (quit()) throw new Error(`the server quit: ${log.slice(-1500)}`);
  return {
    BASE, check, errors, log: () => log,
    state: () => JSON.parse(readFileSync(FILE, "utf8")),
    until: async (f: () => boolean | Promise<boolean>, ms = 8000) => {
      for (const end = Date.now() + ms; Date.now() < end; await nap(150)) if (await f()) return true;
      return f();
    },
    call: async (tok: string, method: "GET" | "POST", at: string, body?: unknown): Promise<{ status: number; j: any }> => {
      const r = await fetch(`${BASE}${at}`, { method, headers: { cookie: `rn_table=${tok}`, ...(method === "POST" ? { "content-type": "application/json", origin: BASE } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, j: await r.json().catch(() => ({})) };
    },
    open: async (tok: string, at = "/", { w = 1440, h = 900, timezoneId, more = {} }: { w?: number; h?: number; timezoneId?: string; more?: Record<string, string> } = {}) => {
      const c = await b.newContext({ viewport: { width: w, height: h }, ...(timezoneId ? { timezoneId } : {}), ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
      await c.addCookies([{ name: "rn_table", value: tok, url: BASE }, ...Object.entries(more).map(([n, value]) => ({ name: n, value, url: BASE }))]);
      const p = await c.newPage();
      p.on("pageerror", (e: Error) => errors.push(e.message));
      await p.goto(`${BASE}${at}`, { waitUntil: "load" });
      return p;
    },
    end: async () => {
      await b.close();
      if (srv && !quit()) {
        srv.kill("SIGTERM");
        for (let i = 0; i < 60 && !quit(); i++) await nap(100);
        if (!quit()) srv.kill("SIGKILL");
      }
      rmSync(dir, { recursive: true, force: true });
      console.log(`\n${name}: ${passed} passed, ${failed} failed`);
      return failed;
    },
  };
}
