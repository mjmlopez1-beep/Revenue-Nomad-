/**
 * What the Evidence Bank's newer suites share (test-pulse-wins, test-pulse-week): a made-up Merlin with Vera Tran and three
 * clients, the counting, a request to a route in process, and the built app with a browser. Every name here is made up.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const DAY = 86_400_000;
export const WEB = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
export const count = { passes: 0, failures: 0 };
export const logged: string[] = [];
export const say = console.log.bind(console);
export const catchLog = () => {
  for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => (logged.push(a.map(String).join(" ")), say(...a));
};
export const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) count.passes++;
  else count.failures++;
  say(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 1200)}` : ""}`);
};
export const refused = async (p: Promise<unknown>): Promise<{ message: string; status: number } | null> => p.then(() => null, (e: { message: string; status?: number }) => ({ message: e.message, status: e.status ?? 0 }));

export const tok = (id: string) => `tok-mem_${id}-pulserig-0001`;
const NAMES: Record<string, string> = { vera: "Vera Tran", dana: "Dana Whitfield", free: "Frankie Free", admin: "Ada Admin" };
const co = (id: string, name: string, site: string, industry: string) => ({ id, fields: { name, website: site, hq: "Denver, CO", industry, employees: "51–200", revenue: "$5M–$20M" } });
const seat = (id: string, companyId: string, more: Record<string, string>) => ({ id, companyId, verified: false, fields: { source: "Member success story", operator: "Vera Tran", role: "Fractional VP Sales", function: "Sales", type: "Fractional", ...more } });

/** A made-up Merlin on disk: Vera's seats at Larkfield Energy and Coppervale Health (now) and Dunmere Freight (before). */
export function writeData(dir: string, extra: Record<string, unknown> = {}, nowMs = Date.now()): void {
  const iso = (ms: number) => new Date(nowMs + ms).toISOString();
  const members = Object.keys(NAMES).map((id) => ({ id: `mem_${id}`, name: NAMES[id], email: id === "admin" ? "admin-pulserig@example.com" : `${id}.pulserig@example.com`, title: "Fractional VP Sales", token: tok(id) }));
  const trial = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(40 * DAY) };
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(-60 * DAY),
      members,
      companies: [co("c_lark", "Larkfield Energy", "larkfield.example", "Energy"), co("c_copper", "Coppervale Health", "coppervale.example", "Health Care"), co("c_dun", "Dunmere Freight", "dunmere.example", "Logistics"), co("c_juni", "Juniper Field", "juniperfield.example", "SaaS")],
      engagements: [seat("e_lark", "c_lark", { start: "2026-01", end: "Ongoing", status: "Active" }), seat("e_copper", "c_copper", { start: "2026-05", end: "Ongoing", status: "Active" }), seat("e_dun", "c_dun", { start: "2024-02", end: "2024-12", status: "Ended" })],
      contacts: [],
    }),
  );
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      values: {},
      unlocks: {},
      seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
      profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", title: m.title, onboarded: true }])),
      billing: { members: { ...Object.fromEntries(members.map((m) => [m.id, trial])), mem_free: { trialStartedAt: iso(-60 * DAY), trialEndsAt: iso(-39 * DAY) } }, events: [], payments: [], ended: [] },
      ...extra,
    }),
  );
}
export const ENV: Record<string, string> = {
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_pulserig",
  STRIPE_WEBHOOK_SECRET: "whsec_test_pulserig",
  STRIPE_PRICE_MONTH: "price_month_pulserig",
  STRIPE_PRICE_YEAR: "price_year_pulserig",
  RN_STARTER_CREDITS: "25",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: "admin-pulserig@example.com",
  RN_ID_SECRET: "test-id-secret-pulserig",
};
export const SWITCHES = ["RN_PULSE_CASE", "RN_PULSE_WINS", "RN_PULSE", "RN_PULSE_AUTO"] as const;
/** The first `n` switches on, the rest off. */
export function switchTo(env: NodeJS.ProcessEnv, n: number): void {
  SWITCHES.forEach((k, i) => (i < n ? (env[k] = "1") : delete env[k]));
}
export function ownEnv(dir: string): void {
  Object.assign(process.env, ENV, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://post.example.com" });
  for (const k of [...SWITCHES, "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_INTEL_SEED_KEY", "ANTHROPIC_API_KEY", "RN_ABOUT_TEST_PORT", "RN_PLATFORM"]) delete process.env[k];
}
export const newDir = (name: string) => mkdtempSync(path.join(tmpdir(), `rn-${name}-`));

/** A POST to a route's handler, in process, as a browser on Merlin's own page sends it. */
export async function call(handler: unknown, body: unknown, id = ""): Promise<{ status: number; text: string; j: Record<string, unknown> }> {
  const { NextRequest } = await import("next/server");
  const res = await (handler as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest("https://post.example.com/api/x", { method: "POST", headers: { "content-type": "application/json", origin: "https://post.example.com", ...(id ? { cookie: `rn_table=${tok(id)}` } : {}), "user-agent": WEB }, body: typeof body === "string" ? body : JSON.stringify(body) }), undefined);
  const text = await res.text();
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(text) as Record<string, unknown>;
  } catch {}
  return { status: res.status, text, j };
}

/* ---------- the built app and a browser ---------- */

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
export async function startApp(port: number, dir: string, on: number, more: Record<string, string> = {}) {
  const base = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = { ...process.env, ...ENV, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "", RN_SCHEDULER: "0", RN_UI2: "on", RN_UI3: "on", ...more };
  switchTo(env, on);
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout.on("data", (x) => (log += x));
  server.stderr.on("data", (x) => (log += x));
  let up = false;
  for (let k = 0; k < 120 && !up; k++) {
    up = await fetch(`${base}/api/health`).then((r) => r.ok, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  check(`the server is up, ${on} of the switches on`, up, log.slice(-400));
  return { base, log: () => log, stop: () => new Promise<void>((r) => (server.once("exit", () => r()), server.kill())) };
}
export const shotsDir = (): string | undefined => {
  const d = process.env.SHOTS_DIR;
  if (d) mkdirSync(d, { recursive: true });
  return d;
};

/** Every notice the page shows, for `noticesTwice`: call before the first page load. */
export async function watchNotices(p: import("playwright").Page): Promise<void> {
  await p.addInitScript({
    content: `window.__notices = []; new MutationObserver(() => { for (const e of document.querySelectorAll(".toast-t")) { const t = e.textContent || ""; if (t && window.__notices[window.__notices.length - 1] !== t) window.__notices.push(t); } }).observe(document, { subtree: true, childList: true, characterData: true });`,
  });
}
/** The notices seen, and the ones that say a sentence twice or say more than one. */
export async function noticesTwice(p: import("playwright").Page): Promise<{ seen: string[]; bad: string[] }> {
  const seen = await p.evaluate(() => (window as unknown as { __notices: string[] }).__notices);
  return { seen, bad: seen.filter((t) => /[.!?]\s+\S/.test(t)) };
}
