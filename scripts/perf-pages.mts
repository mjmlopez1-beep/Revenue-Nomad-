/**
 * What each page asks the server for on a full load, and how long until it is usable, in Chromium against a local
 * production build on a made-up seed the size of production's (scripts/madeUpSeed.mts: every name in it is invented).
 *
 *   npx next build && npx tsx scripts/perf-pages.mts [--port 6500] [--companies 20000] [--runs 1] [--json out.json] [--keep]
 *
 * It builds the seed in a temporary folder, starts `next start` on it, signs a made-up member in (the cookie), uploads
 * a made-up Connections.csv so Warm Paths and People have rows, then for each page:
 *   - a full load (page.goto) with the browser's cache warm for the app's code, as a returning member has it
 *   - every request to /api/*: address, status (200 or 304), bytes on the wire, bytes decoded, start and end
 *   - the time until the page's own content is on screen (PAGES[].ready), and until its loaders are gone
 * and then the same walking between the pages with the sidebar (no reload). The network is slowed to a normal home
 * connection (NET) so megabytes cost what they cost a member. --serve only starts the server and prints its address
 * and the member's cookie, for other checks to use.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import type { CDPSession, Page } from "playwright";
import { madeUp, MADE_UP_ADMIN } from "./madeUpSeed.mts";

/** Playwright where it is installed (the project, NODE_PATH or npm's global folder), or null. */
export function findPlaywright(): typeof import("playwright") | null {
  const require = createRequire(import.meta.url);
  const tries = ["playwright", ...(process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean).map((p) => path.join(p, "playwright"))];
  try {
    const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
    if (g) tries.push(path.join(g, "playwright"));
  } catch {}
  for (const p of tries) {
    try {
      return require(p);
    } catch {}
  }
  return null;
}

const args = process.argv.slice(2);
const opt = (k: string, d: string) => ((i) => (i >= 0 ? args[i + 1] : d))(args.indexOf(`--${k}`));
const PORT = Number(opt("port", "6500"));
const N = Number(opt("companies", "20000"));
const RUNS = Number(opt("runs", "1"));
const OUT = opt("json", "");
const BASE = `http://127.0.0.1:${PORT}`;
/** A normal home connection: 20 Mbit/s down, 5 up, 40 ms each way. */
const NET = { offline: false, downloadThroughput: (20 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8, latency: 40 };

/** Each page, its sidebar item, and the words that are on screen only once its own content is (never in a loader). */
export const PAGES: { name: string; url: string; nav: string; ready: string }[] = [
  { name: "Home", url: "/", nav: "today", ready: "Your path to your next client|Your map|hiring for" },
  { name: "Crystal Ball", url: "/?p=radar", nav: "radar", ready: "compan(y|ies) showing early signals" },
  { name: "Find", url: "/?p=find", nav: "find", ready: "of [\\d,]+ compan(y|ies)" },
  { name: "Target Companies", url: "/?p=table", nav: "companies", ready: "hiring for your expertise or fits? well|No opportunities yet|you could talk to" },
  { name: "Warm Paths", url: "/?p=warm", nav: "warm", ready: "ha(ve|s) a warm path|warm paths? wait|No warm paths" },
  { name: "People", url: "/?v=all&t=people", nav: "people", ready: "[0-9,]+ of [0-9,]+ (people|person)" },
];
/** The page's own content is on screen: its words, and no page loader. */
export const whenReady = (page: Page, ready: string, timeout = 90_000) =>
  page.waitForFunction(
    (re) => {
      const main = document.querySelector("main");
      if (!main || main.querySelector(".st-loading, .tp-pagewait, .td-skel") || document.querySelector(".sk")) return false;
      return new RegExp(re).test(main.innerText);
    },
    ready,
    { timeout, polling: 50 },
  );

export interface Started {
  base: string;
  cookie: string;
  adminCookie: string;
  dir: string;
  stop: () => Promise<void>;
}

/** The made-up seed, a server on it, and a member with a made-up network. */
export async function startMadeUp(port: number, n: number, extraEnv: Record<string, string> = {}): Promise<Started> {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-perf-pages-"));
  const dataDir = path.join(dir, "data");
  mkdirSync(dataDir);
  const made = madeUp(dataDir, path.join(dir, "seed.json"), n);
  const env: Record<string, string | undefined> = {
    ...process.env,
    RN_DATA_DIR: dataDir,
    RN_INTEL_SEED: path.join(dir, "seed.json"),
    RN_ADMIN_EMAILS: MADE_UP_ADMIN,
    RN_LOGO_LOOKUP: "off",
    RN_SCHEDULER: "0",
    RN_DIGEST: "0",
    RN_SKIN: "1",
    RN_UI3: "on",
    RN_STARTER_CREDITS: "25",
    RN_SCAN_TEST: "1",
  };
  for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_SCAN", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete env[k];
  // What the caller asks for wins, even one of the keys taken out above (a check that wants email or billing on).
  Object.assign(env, extraEnv);
  const base = `http://127.0.0.1:${port}`;
  const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  const stop = async () => {
    server.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  };
  const t0 = Date.now();
  for (;;) {
    const ok = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (ok) break;
    if (Date.now() - t0 > 120_000 || server.exitCode !== null) {
      await stop();
      throw new Error(`The server did not start:\n${log.slice(-2000)}`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const member = made.members[40];
  const cookie = member.token;
  const h = { cookie: `rn_table=${cookie}`, "content-type": "application/json", origin: base };
  // The first table (the slowest: nothing kept yet), so the pages are timed on a warm server as production is.
  await fetch(`${base}/api/table?compact=1`, { headers: h }).then((r) => r.arrayBuffer());
  // A made-up Connections.csv: 1,200 people at 800 of the made-up companies.
  const FIRST = ["Ana", "Ben", "Cal", "Dee", "Eli", "Fay", "Gil", "Hue", "Ivy", "Jon"];
  const lines = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On"];
  for (let i = 0; i < 1200; i++) lines.push(`${FIRST[i % 10]},Knownqv${i},https://www.linkedin.com/in/known-qv-${i},,Viewco ${(i * 7) % 800} Labs,${i % 3 ? "VP Sales" : "CEO"},${String(1 + (i % 27)).padStart(2, "0")} Mar 2023`);
  await fetch(`${base}/api/paths`, { method: "POST", headers: h, body: JSON.stringify({ op: "import", csv: lines.join("\n") }) }).then((r) => r.text());
  // Everything the pages read, once, so what is timed is a member's ordinary visit.
  for (const u of ["/api/table?compact=1", "/api/paths", "/api/paths?warm=1", "/api/paths?known=1", "/api/table?radar=1&range=auto"]) await fetch(base + u, { headers: h }).then((r) => r.arrayBuffer(), () => null);
  return { base, cookie, adminCookie: made.admin.token, dir, stop };
}

export interface Req {
  url: string;
  status: number;
  wire: number;
  decoded: number;
  start: number;
  end: number;
}

/** Every /api request of the page from now on, with its bytes and times (ms since `t0()`). */
export async function watchApi(page: Page, cdp: CDPSession) {
  let zero = Date.now();
  let reqs = new Map<string, Req & { ts: number }>();
  let done: Req[] = [];
  await cdp.send("Network.enable");
  cdp.on("Network.requestWillBeSent", (e) => {
    const u = new URL(e.request.url);
    if (!u.pathname.startsWith("/api/") || u.pathname.startsWith("/api/logo")) return;
    reqs.set(e.requestId, { url: u.pathname + u.search, status: 0, wire: 0, decoded: 0, start: Date.now() - zero, end: 0, ts: e.timestamp });
  });
  cdp.on("Network.responseReceived", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.status = e.response.status;
  });
  cdp.on("Network.dataReceived", (e) => {
    const r = reqs.get(e.requestId);
    if (r) r.decoded += e.dataLength;
  });
  const fin = (id: string, wire: number) => {
    const r = reqs.get(id);
    if (!r) return;
    reqs.delete(id);
    done.push({ url: r.url, status: r.status, wire, decoded: r.decoded, start: r.start, end: Date.now() - zero });
  };
  cdp.on("Network.loadingFinished", (e) => fin(e.requestId, e.encodedDataLength));
  cdp.on("Network.loadingFailed", (e) => fin(e.requestId, 0));
  return {
    reset: () => ((zero = Date.now()), (reqs = new Map()), (done = [])),
    t: () => Date.now() - zero,
    done: () => done,
    open: () => reqs.size,
    /** No request on its way for `quiet` ms. */
    settle: async (quiet = 1500, max = 60_000) => {
      const a = Date.now();
      let last = Date.now();
      let seen = done.length;
      while (Date.now() - a < max) {
        await page.waitForTimeout(100);
        if (reqs.size || done.length !== seen) (last = Date.now()), (seen = done.length);
        else if (Date.now() - last >= quiet) return;
      }
    },
  };
}

/** The requests of one load, summed by address. */
export function summarize(reqs: Req[]) {
  const by = new Map<string, { n: number; n200: number; n304: number; wire: number; decoded: number; last: number }>();
  for (const r of reqs) {
    const k = r.url.replace(/([?&](place|since|off)=)[^&]*/g, "$1…");
    const s = by.get(k) ?? { n: 0, n200: 0, n304: 0, wire: 0, decoded: 0, last: 0 };
    s.n++;
    if (r.status === 304) s.n304++;
    else s.n200++;
    s.wire += r.wire;
    s.decoded += r.decoded;
    s.last = Math.max(s.last, r.end);
    by.set(k, s);
  }
  return Object.fromEntries(by);
}

const LOADERS = "[data-loading], .u3-wait, .ld-count, [aria-busy='true']";

async function main() {
  const pw = findPlaywright();
  if (!pw) throw new Error("Playwright isn't installed here (npm i -g playwright).");
  const s = await startMadeUp(PORT, N);
  const browser = await pw.chromium.launch();
  const out: Record<string, unknown> = { companies: N, net: "20 Mbit/s, 40 ms", loads: [], walks: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 } });
    await ctx.addCookies([{ name: "rn_table", value: s.cookie, url: s.base }]);
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    const w = await watchApi(page, cdp);
    // The app's code into the browser's cache, as a returning member has it.
    for (const p of PAGES) {
      await page.goto(s.base + p.url, { waitUntil: "load" });
      await w.settle(1500, 90_000);
    }
    await cdp.send("Network.emulateNetworkConditions", NET);
    for (let run = 0; run < RUNS; run++) {
      for (const p of PAGES) {
        await page.goto("about:blank");
        w.reset();
        const nav = page.goto(s.base + p.url, { waitUntil: "commit" });
        await nav;
        const usable = await whenReady(page, p.ready).then(() => w.t(), () => -1);
        await w.settle(2000, 90_000);
        const quiet = await page.waitForFunction((sel) => !document.querySelector(sel), LOADERS, { timeout: 5000 }).then(() => true, () => false);
        const reqs = w.done();
        const full = reqs.filter((r) => r.url === "/api/table?compact=1");
        const row = {
          page: p.name,
          run,
          usableMs: usable,
          lastApiMs: Math.max(0, ...reqs.map((r) => r.end)),
          loadersGone: quiet,
          apiRequests: reqs.length,
          wireKB: Math.round(reqs.reduce((a, r) => a + r.wire, 0) / 1024),
          decodedKB: Math.round(reqs.reduce((a, r) => a + r.decoded, 0) / 1024),
          fullView: { n: full.length, n304: full.filter((r) => r.status === 304).length, wireKB: Math.round(full.reduce((a, r) => a + r.wire, 0) / 1024), endMs: Math.max(0, ...full.map((r) => r.end)) },
          byUrl: summarize(reqs),
        };
        (out.loads as unknown[]).push(row);
        console.log(`load  ${p.name.padEnd(17)} usable ${String(usable).padStart(6)} ms  last api ${String(row.lastApiMs).padStart(6)} ms  api ${String(row.apiRequests).padStart(3)}  wire ${String(row.wireKB).padStart(5)} KB  decoded ${String(row.decodedKB).padStart(6)} KB  full view x${full.length} (${row.fullView.n304} as 304, ${row.fullView.wireKB} KB)`);
        for (const [u, x] of Object.entries(row.byUrl)) if (x.n > 1 || x.wire > 100_000) console.log(`        ${u.slice(0, 90).padEnd(90)} x${x.n} (${x.n304} as 304)  ${Math.round(x.wire / 1024)} KB wire  ${Math.round(x.decoded / 1024)} KB decoded`);
      }
    }
    // Walking between the pages with the sidebar: one load, then each page in turn and back.
    await page.goto(s.base + "/", { waitUntil: "load" });
    await w.settle(2000, 90_000);
    for (const p of [...PAGES.slice(1), PAGES[0], PAGES[3], PAGES[1]]) {
      w.reset();
      const link = page.locator(`[data-nav="${p.nav}"]`).first();
      if (!(await link.count())) {
        console.log(`walk  ${p.name}: no sidebar link [data-nav=${p.nav}]`);
        continue;
      }
      await link.click();
      const usable = await whenReady(page, p.ready, 60_000).then(() => w.t(), () => -1);
      await w.settle(1500, 60_000);
      const reqs = w.done();
      const full = reqs.filter((r) => r.url === "/api/table?compact=1");
      const row = { to: p.name, usableMs: usable, apiRequests: reqs.length, wireKB: Math.round(reqs.reduce((a, r) => a + r.wire, 0) / 1024), fullView: { n: full.length, n304: full.filter((r) => r.status === 304).length }, byUrl: summarize(reqs) };
      (out.walks as unknown[]).push(row);
      console.log(`walk  to ${p.name.padEnd(17)} usable ${String(usable).padStart(6)} ms  api ${String(row.apiRequests).padStart(3)}  wire ${String(row.wireKB).padStart(5)} KB  full view x${full.length} (${row.fullView.n304} as 304)  ${Object.keys(row.byUrl).map((u) => u.replace("/api/", "")).join(" ").slice(0, 200)}`);
    }
    // A reload of the page it is on: the whole table again, or a 304?
    w.reset();
    await page.reload({ waitUntil: "load" });
    await w.settle(2000, 90_000);
    const full = w.done().filter((r) => r.url === "/api/table?compact=1");
    out.reload = { fullView: full.map((r) => ({ status: r.status, wireKB: Math.round(r.wire / 1024) })) };
    console.log(`reload           full view: ${full.map((r) => `${r.status} ${Math.round(r.wire / 1024)} KB`).join(", ") || "not asked"}`);
  } finally {
    await browser.close();
    await s.stop();
  }
  if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
}

if (args.includes("--serve")) {
  const s = await startMadeUp(PORT, N);
  console.log(JSON.stringify({ base: s.base, cookie: s.cookie, adminCookie: s.adminCookie, dir: s.dir }));
  process.on("SIGTERM", () => void s.stop().then(() => process.exit(0)));
  process.on("SIGINT", () => void s.stop().then(() => process.exit(0)));
} else if (process.argv[1]?.endsWith("perf-pages.mts")) {
  await main();
}
