/**
 * A member who tells their pod to see fewer names, then signs out at once, with a server that takes 3 seconds to answer: the
 * names are off on the server afterwards. A real browser against the built app, on made-up members at made-up companies.
 *
 *  1. "Just show how many" on the pod, while names show there (they said yes on another computer).
 *  2. "Turn names off" in Pod settings, every pod at once.
 *
 * What is off is read as the pod-mate reads it, not from what the page shows.
 *
 *   npm run build && PODOUT_PORT=5662 npx tsx scripts/test-pod-signout.mts
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = Number(process.env.PODOUT_PORT ?? process.env.PORT ?? 5662);
const BASE = `http://127.0.0.1:${PORT}`;
const HELD = 3000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

/* ---------- two members, one pod ---------- */
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-podout-"));
const member = (id: string, name: string) => ({ id, name, email: `${id}@members.example`, title: "Fractional VP Sales", token: `tok-${id}-000000001` });
const M = [member("vera", "Vera Tran"), member("marcus", "Marcus Bell")];
const ACME = "Alderbrook Labs";
const icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] };
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({ builtAt: ago(30), members: M, contacts: [], engagements: [], companies: [{ id: "c_al", fields: { name: ACME, website: "alderbrooklabs.example", industry: "SaaS", employees: "51–200", hq: "Austin, TX" } }] }),
);
const pro = { trialStartedAt: ago(60), trialEndsAt: ago(39), proUntil: new Date(Date.now() + 20 * DAY).toISOString(), interval: "month", paidSince: ago(39) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {}, conversations: [], connector: { alerts: {}, grants: [] },
    seen: Object.fromEntries(M.map((m) => [m.id, ago(1)])),
    profiles: Object.fromEntries(M.map((m) => [m.id, { function: "Sales", onboarded: true, fractionals: true, title: m.title, icp }])),
    billing: { members: Object.fromEntries(M.map((m) => [m.id, pro])), events: [], payments: [], ended: [] },
    grow: { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, agreed: Object.fromEntries(M.map((m) => [m.id, { v: "1.15", at: ago(1), how: "join", google: [] }])) },
  }),
);
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|SLACK_|DATABASE_)/.test(k)) env[k] = v;
Object.assign(env, {
  NODE_ENV: "production", PORT: String(PORT), RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: BASE, RN_ID_SECRET: "made-up-pod-signout",
  RN_LOGO_LOOKUP: "off", RN_FREE_COMPANY: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_UI3: "on", RN_UI2: "on", RN_COMM3: "on", RN_POD_REACH: "1", RN_PODS: "1", RN_PATHS: "1", RN_MSG2: "1", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_MONTH: "p_m", STRIPE_PRICE_YEAR: "p_y",
  RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "http://127.0.0.1:9",
});
let log = "";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (log += d));
server.stderr?.on("data", (d) => (log += d));
process.on("exit", () => {
  server.kill("SIGKILL");
  rmSync(dir, { recursive: true, force: true });
});
let up = false;
for (let i = 0; i < 160 && !up; i++) if (!(up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false))) await sleep(500);
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${log.slice(-2000)}`);
  process.exit(1);
}
const ask = async (who: "vera" | "marcus", url: string, body?: object): Promise<any> => {
  const r = await fetch(BASE + url, { method: body ? "POST" : "GET", headers: { cookie: `rn_table=tok-${who}-000000001`, origin: BASE, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) console.log(`     (${who} ${url}: ${r.status} ${text.slice(0, 200)})`);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
await ask("vera", "/api/paths", { op: "import", csv: `First Name,Last Name,URL,Email Address,Company,Position,Connected On\nRosa,Madeup,https://www.linkedin.com/in/rosa-madeup-qa,,${ACME},CFO,12 Mar 2021` });
const begun = await ask("marcus", "/api/pods", { op: "start", name: "Harbor Five" });
const pod: string = begun?.pod;
check("the pod is there", !!pod, begun);
await ask("vera", "/api/pods", { op: "join", pod, link: (await ask("marcus", `/api/pods?pod=${pod}`)).pod.link, share: true });
/** Whom Marcus reads that Vera knows, and what the server keeps as Vera's choices. */
const server1 = async () => {
  const named = /Rosa/.test(JSON.stringify([await ask("marcus", `/api/pods?reach=${pod}`), await ask("marcus", `/api/pods?pod=${pod}`)]));
  const v = (await ask("vera", `/api/pods?pod=${pod}`)).pod;
  return { named, here: !!v.myNames, on: !!v.namesOn, count: v.myShare === true, asks: !!v.askNames };
};
const start = await server1();
check("Vera shares a number, no name, and the pod asks about names", start.count && !start.named && start.asks, start);

/* ---------- the browser ---------- */
const chromium = await (async () => {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright").chromium;
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")).chromium;
  }
})();
const browser = await chromium.launch();
/** Vera's page, at `url`. Once `slow` is on, a pod save reaches the server 3 seconds later. Sign out is quick: nothing hides a save it left behind. */
async function vera(width: number, url: string) {
  const how = { slow: false };
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600 });
  await ctx.addCookies([{ name: "rn_table", value: "tok-vera-000000001", url: BASE }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  await page.route("**/api/**", async (route: any) => {
    if (how.slow && route.request().method() === "POST" && /\/api\/pods/.test(route.request().url())) await sleep(HELD);
    await route.continue().catch(() => {});
  });
  await page.goto(BASE + url, { waitUntil: "domcontentloaded" });
  return { ctx, page, how };
}
/** Sign out, as fast as the menu opens. True once the browser holds no sign-in. */
async function signOut(page: any, ctx: any): Promise<boolean> {
  await page.locator('[aria-haspopup="menu"][aria-label*="ccount"]:visible').first().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  for (const end = Date.now() + 25_000; Date.now() < end; await sleep(200)) if (!(await ctx.cookies()).some((c: any) => c.name === "rn_table" && c.value)) return true;
  return false;
}
for (const width of [390, 1280]) {
  /* 1. The pod's question, drawn before she said yes to names on another computer. */
  {
    if (width !== 390) {
      // As it was: a number here, never asked about names.
      await ask("vera", "/api/pods", { op: "leave", pod });
      await ask("vera", "/api/pods", { op: "names", on: true });
      await ask("vera", "/api/pods", { op: "join", pod, link: (await ask("marcus", `/api/pods?pod=${pod}`)).pod.link, share: true });
    }
    const { ctx, page, how } = await vera(width, `/?p=pods&pod=${pod}`);
    const less = page.getByRole("button", { name: "Just show how many" }).first();
    await less.waitFor();
    await sleep(1200);
    await ask("vera", "/api/pods", { op: "share", pod, on: true, names: true, google: true });
    const before = await server1();
    how.slow = true;
    await less.click();
    const out = await signOut(page, ctx);
    await ctx.close();
    const after = await server1();
    check(`${width}: names show to the pod before the tap`, before.named && before.here, before);
    check(`${width}: "Just show how many", then Sign out at once: signed out, and names are off here on the server`, out && !after.named && !after.here && after.count && !after.asks, { out, after });
  }
  /* 2. The one switch, in Pod settings. */
  {
    await ask("vera", "/api/pods", { op: "share", pod, on: true, names: true, google: true });
    const { ctx, page, how } = await vera(width, `/?p=pods&pod=${pod}&pv=settings`);
    const off = page.getByRole("button", { name: /^Turn names off/ }).first();
    await off.waitFor();
    await sleep(1200);
    const before = await server1();
    how.slow = true;
    await off.click();
    const out = await signOut(page, ctx);
    await ctx.close();
    const after = await server1();
    check(`${width}: "Turn names off", then Sign out at once: signed out, and names are off everywhere on the server`, before.named && out && !after.named && !after.on, { before, out, after });
    await ask("vera", "/api/pods", { op: "names", on: true });
  }
}
await browser.close();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
