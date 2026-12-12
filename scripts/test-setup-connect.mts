/**
 * Set-up's "Build your ideal client" (owner, 2026-12-04): answering by hand is the main path, and "Let Claude or
 * ChatGPT draft it" skips what is already done.
 *
 *   npx tsx scripts/test-setup-connect.mts        (SETUP_CONNECT_PORT=5871 by default; needs `next build`)
 *
 *  1. Source: the choice's big button is "Answer the questions myself" (onManual), the Claude or ChatGPT card under
 *     it; the connect step is one Copy and one Open (the connectors pages the Claude and OpenAI help centers name,
 *     no invented deep link); the status is asked every CONNECT_POLL_MS only while the page is in view; the copy
 *     rules hold (no em dash, no "AI", no "we", the apps named).
 *  2. Which app a grant is for, from its client id and return addresses (lib/mcp/oauth.ts appOf).
 *  3. Over HTTP, on its own server and a made-up seed: GET /api/table?setupConnected=1 needs sign-in and answers
 *     only { connected, app }.
 *  4. In Chromium: not connected shows Copy address and Open Claude and no prompt yet; the connection appearing
 *     marks step one Connected and opens the prompt step; already connected skips straight to the prompt step;
 *     Back works; 44px taps and no sideways scroll at 375.
 * Every person and company is made up.
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AI_NAMES, AI_WORD, EM_DASH, WE_ANY } from "./copyRules.mts";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
/** The rendered words a member reads, held to the house rules. */
const copyOk = (t: string) => !EM_DASH.test(t) && !AI_WORD.test(t.replace(AI_NAMES, "")) && !WE_ANY.test(t);

/* ---------- 1. source ---------- */
console.log("Source");
{
  const as = src("app/onboard/AutoSetup.tsx");
  const choice = as.slice(as.indexOf(') : phase === "ai" ? ('), as.indexOf(') : phase === "connect" ? ('));
  const connect = as.slice(as.indexOf(') : phase === "connect" ? ('), as.indexOf(') : phase === "quick" ? ('));
  check("the choice's one big button is Answer the questions myself, and it runs onManual", /<button[^>]*className="m-btn m-btn-primary[^"]*" onClick=\{onManual\}[^>]*>\s*Answer the questions myself\s*<\/button>/.test(choice) && (choice.match(/m-btn-primary/g) ?? []).length === 1);
  check("under it, the second choice: Let Claude or ChatGPT draft it, to the connect steps", choice.indexOf("Answer the questions myself") < choice.indexOf("Let Claude or ChatGPT draft it") && /setPhase\("connect"\)/.test(choice));
  check("the start's card says both, short", /<strong>Build your ideal client<\/strong>\s*<span>Answer a few questions, or let Claude or ChatGPT draft it\.<\/span>/.test(as));
  check("step one is one Copy and one Open, the how-to one line under them", /Copy address/.test(connect) && /href=\{CONNECT_PAGE\[aiApp\]\}/.test(connect) && (connect.match(/className="as-ai-how"/g) ?? []).length === 3);
  check("step two is one Copy for the prompt and Open a new chat", /copyIt\(DRAFT_PROMPT/.test(connect) && /Copy message/.test(connect) && /href=\{NEW_CHAT\[/.test(connect) && /Open a new chat/.test(connect));
  check("Merlin is already connected skips step one", /Merlin is already connected/.test(connect) && /conn\?\.connected && conn\.already \? null/.test(connect));
  check("the status is asked while the screen is open, paused when the page is hidden, stopped once connected or gone", /setupConnected=1/.test(as) && /document\.hidden/.test(as) && /visibilitychange/.test(as) && /clearInterval/.test(as) && /if \(conn\?\.connected\) return;/.test(as));
  const auto = await import("../app/onboard/connectApps");
  check("the Open buttons go to the connectors pages the help centers name, and the new chats", auto.CONNECT_PAGE.claude === "https://claude.ai/customize/connectors" && auto.CONNECT_PAGE.chatgpt === "https://chatgpt.com/plugins" && auto.NEW_CHAT.claude === "https://claude.ai/new" && auto.NEW_CHAT.chatgpt === "https://chatgpt.com/");
  check("a modest interval", auto.CONNECT_POLL_MS >= 3000 && auto.CONNECT_POLL_MS <= 10000);
  const shown = [choice, connect].join("\n").replace(/\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}|\/\/[^\n]*/g, "");
  const strs = [...shown.matchAll(/"([^"\n]*)"|>([^<>{}]+)</g)].map((m) => m[1] ?? m[2]).join("\n");
  check("the copy rules: no em dash, no AI, no we, the apps named", copyOk(strs) && /Claude or ChatGPT/.test(strs), strs.match(/—|\bAI\b|\b[Ww]e\b|\bus\b|\b[Oo]ur\b/)?.[0]);
}

/* ---------- 2. which app ---------- */
console.log("\nWhich app");
{
  const O = await import("../lib/mcp/oauth");
  const g = (clientId: string, clientName = "An app") => ({ clientId, clientName });
  check("Claude by its return address", O.appOf(g("tpc_1"), { redirectUris: ["https://claude.ai/api/mcp/auth_callback"] }) === "claude");
  check("ChatGPT by its client document", O.appOf(g("https://chatgpt.com/oauth/client.json"), null) === "chatgpt");
  check("by name when the addresses don't say", O.appOf(g("tpc_2", "ChatGPT"), { redirectUris: ["https://example.com/cb"] }) === "chatgpt" && O.appOf(g("tpc_3", "Claude"), null) === "claude");
  check("unknown stays unknown", O.appOf(g("tpc_4", "Some app"), { redirectUris: ["https://example.com/cb"] }) === null);
}

/* ---------- 3 and 4: on a server ---------- */
function findPlaywright(): typeof import("playwright") | null {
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

const PORT = Number(process.env.SETUP_CONNECT_PORT || 5871);
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(path.join(tmpdir(), "rn-setup-connect-"));
const members = [
  { id: "mem_off", name: "Avery Northcote", email: "avery.setupconnect@example.com", title: "", token: "tok-setupconnect-off-0001" },
  { id: "mem_on", name: "Rowan Pellham", email: "rowan.setupconnect@example.com", title: "", token: "tok-setupconnect-on-0001" },
];
const NAMES = ["Cedar Analytics", "Birchway Health", "Alderbank Logistics", "Hazel Learning", "Rowan Software", "Willow Freight"];
const cos = NAMES.map((n, k) => ({ id: `c_sc${k}`, fields: { name: n, website: `${n.split(" ")[0].toLowerCase()}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }));
const engs = cos.map((c, k) => ({ id: `e_sc${k}`, companyId: c.id, verified: false, fields: { source: "Seat scan", operator: `Quinn Larkfield${k}`, role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2025-03", status: "Active", end: "Ongoing" } }));
const SECRET_HASH = "f".repeat(64);
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-30 * DAY), members, companies: cos, engagements: engs, contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: {},
    connector: {
      clients: [{ id: "tpc_claude_fixture", name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"], authMethod: "none", createdAt: iso(-DAY) }],
      grants: [
        { id: "grant_fixture_1", memberId: "mem_on", clientId: "tpc_claude_fixture", clientName: "Claude", resource: null, scope: "merlin", createdAt: iso(-DAY), lastUsedAt: iso(-DAY), access: [{ hash: SECRET_HASH, exp: iso(DAY) }], refresh: { hash: SECRET_HASH, exp: iso(20 * DAY) } },
      ],
      alerts: {},
    },
  }),
);
const env: NodeJS.ProcessEnv = { ...process.env, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_SCAN_TEST: "1", RN_LOGO_LOOKUP: "off", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_FREE_COMPANY: "off", RN_SKIN: "1", RN_UI3: "on" };
for (const k of ["RN_INTEL_SEED_KEY", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_GOOGLE", "RN_BILLING", "STRIPE_SECRET_KEY"]) delete env[k];
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));
try {
  let up = false;
  for (let k = 0; k < 120 && !up; k++) {
    try {
      up = (await fetch(`${BASE}/api/health`)).ok;
    } catch {}
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  check("the server is up", up, log.slice(-400));
  if (!up) throw new Error("no server");

  console.log("\nThe status endpoint");
  const status = (token?: string) => fetch(`${BASE}/api/table?setupConnected=1`, { headers: token ? { cookie: `rn_table=${token}` } : {} });
  const anon = await status();
  check("signed out: 401, nothing about anyone", anon.status === 401 && !/connected"\s*:\s*true/.test(await anon.text()));
  const wrong = await status("tok-not-a-member-0000");
  check("a cookie that is nobody's: 401", wrong.status === 401);
  const off = await status(members[0].token);
  const offJ = await off.json();
  check("not connected: only { connected: false, app: null }", off.status === 200 && JSON.stringify(offJ) === JSON.stringify({ connected: false, app: null }), offJ);
  const on = await status(members[1].token);
  const onRaw = await on.text();
  check("connected: only { connected: true, app: claude }, no token, grant or time", on.status === 200 && onRaw === JSON.stringify({ connected: true, app: "claude" }) && !onRaw.includes(SECRET_HASH) && !onRaw.includes("grant_") && !/\d{4}-\d\d-\d\d/.test(onRaw), onRaw);
  check("never cached", (on.headers.get("cache-control") ?? "").includes("no-store"));

  const pw = findPlaywright();
  if (!pw) console.log("\nSKIP the browser checks: Playwright isn't installed here (npm i -g playwright).");
  else {
    const browser = await pw.chromium.launch({ args: ["--no-proxy-server"] });
    try {
      const open = async (token: string, width = 1440, height = 900) => {
        const ctx = await browser.newContext({ viewport: { width, height } });
        await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }, { name: "rn_skin", value: "1", url: BASE }]);
        const page = await ctx.newPage();
        await page.goto(`${BASE}/`);
        await page.getByRole("button", { name: /^Build your ideal client/ }).click({ timeout: 30_000 });
        await page.waitForSelector(".as-ai-main", { timeout: 10_000 });
        return { ctx, page };
      };
      const mainText = (page: import("playwright").Page) => page.evaluate(() => (document.querySelector("main") as HTMLElement)?.innerText ?? "");

      console.log("\nThe choice");
      {
        const { ctx, page } = await open(members[0].token);
        const first = await page.evaluate(() => {
          const b = [...document.querySelectorAll("main button")] as HTMLElement[];
          return { text: b[0]?.innerText.trim(), primary: b[0]?.classList.contains("m-btn-primary"), second: b[1]?.innerText ?? "" };
        });
        check("the first thing is the big primary button, Answer the questions myself", first.text === "Answer the questions myself" && !!first.primary, first);
        check("then Let Claude or ChatGPT draft it", /^Let Claude or ChatGPT draft it/.test(first.second), first);
        check("its words follow the copy rules", copyOk(await mainText(page)), await mainText(page));

        console.log("\nNot connected");
        await page.getByRole("button", { name: /^Let Claude or ChatGPT draft it/ }).click();
        await page.waitForSelector("[data-step='connect']", { timeout: 10_000 });
        const st = await page.evaluate(() => ({
          copy: !!document.querySelector("[data-copy='address']"),
          open: (document.querySelector("[data-open='connectors']") as HTMLAnchorElement | null)?.href ?? "",
          openText: (document.querySelector("[data-open='connectors']") as HTMLElement | null)?.innerText.trim() ?? "",
          prompt: !!document.querySelector("[data-copy='prompt']"),
          addr: document.querySelector("#as-ai-addr")?.textContent ?? "",
        }));
        check("Copy address and Open Claude, to Claude's connectors page", st.copy && st.openText === "Open Claude" && st.open === "https://claude.ai/customize/connectors" && st.addr.endsWith("/api/mcp"), st);
        check("no prompt to copy before Merlin is connected", !st.prompt);
        await page.getByRole("radio", { name: "ChatGPT" }).click();
        const gpt = await page.evaluate(() => ({ href: (document.querySelector("[data-open='connectors']") as HTMLAnchorElement).href, text: (document.querySelector("[data-open='connectors']") as HTMLElement).innerText.trim() }));
        check("ChatGPT picked: Open ChatGPT, to its plugins page", gpt.text === "Open ChatGPT" && gpt.href === "https://chatgpt.com/plugins", gpt);
        await page.getByRole("radio", { name: "Claude" }).click();
        check("its words follow the copy rules", copyOk(await mainText(page)), await mainText(page));

        console.log("\nThe connection appears");
        // The next ask answers connected (as it will once the member signs in to Merlin from Claude).
        await page.route("**/api/table?setupConnected=1", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ connected: true, app: "claude" }) }));
        await page.waitForSelector("[data-copy='prompt']", { timeout: 15_000 }).catch(() => {});
        const after = await page.evaluate(() => ({
          done: (document.querySelector("[data-step='connect'].done") as HTMLElement | null)?.innerText ?? "",
          copyAddr: !!document.querySelector("[data-copy='address']"),
          prompt: !!document.querySelector("[data-copy='prompt']"),
          chat: (document.querySelector("[data-open='chat']") as HTMLAnchorElement | null)?.href ?? "",
          wait: document.querySelector(".as-ai-wait")?.textContent ?? "",
        }));
        check("step one is marked Connected, and the prompt step opens with Copy and Open a new chat", /Connected/.test(after.done) && !after.copyAddr && after.prompt && after.chat === "https://claude.ai/new", after);
        check("then it waits for the draft", /Waiting for your draft/.test(after.wait), after.wait);
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await page.waitForSelector(".as-ai-main", { timeout: 5000 }).catch(() => {});
        check("Back returns to the choice", (await page.locator(".as-ai-main").count()) === 1);
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await page.waitForSelector(".as-way-top", { timeout: 5000 }).catch(() => {});
        check("and Back again to the start, still in Merlin", (await page.locator(".as-way-top").count()) === 1 && page.url().startsWith(BASE));
        await ctx.close();
      }

      console.log("\nAlready connected");
      {
        const { ctx, page } = await open(members[1].token);
        await page.getByRole("button", { name: /^Let Claude or ChatGPT draft it/ }).click();
        await page.waitForSelector("[data-copy='prompt']", { timeout: 10_000 }).catch(() => {});
        const st = await page.evaluate(() => ({
          already: document.querySelector("[data-connected='already']")?.textContent ?? "",
          step1: !!document.querySelector("[data-step='connect']"),
          copyAddr: !!document.querySelector("[data-copy='address']"),
          picker: !!document.querySelector(".as-ai-apps"),
          steps: document.querySelectorAll(".as-ai-steps > li").length,
          chat: (document.querySelector("[data-open='chat']") as HTMLAnchorElement | null)?.href ?? "",
        }));
        check("Merlin is already connected, and only the prompt step", /Merlin is already connected to Claude/.test(st.already) && !st.step1 && !st.copyAddr && !st.picker && st.steps === 1 && st.chat === "https://claude.ai/new", st);
        check("its words follow the copy rules", copyOk(await mainText(page)), await mainText(page));
        await ctx.close();
      }

      console.log("\nOn a phone");
      for (const width of [375, 390]) {
        const { ctx, page } = await open(members[0].token, width, 844);
        const measure = () =>
          page.evaluate(() => ({
            wide: document.documentElement.scrollWidth - window.innerWidth,
            small: ([...document.querySelectorAll("main button, main a")] as HTMLElement[]).filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.innerText.trim() || b.className),
          }));
        const a = await measure();
        await page.getByRole("button", { name: /^Let Claude or ChatGPT draft it/ }).click();
        await page.waitForSelector("[data-step='connect']", { timeout: 10_000 });
        const b = await measure();
        check(`at ${width}: no sideways scroll, every tap 44px tall`, a.wide <= 0 && b.wide <= 0 && !a.small.length && !b.small.length, { a, b });
        await ctx.close();
      }
    } finally {
      await browser.close();
    }
  }
} catch (e) {
  if ((e as Error).message !== "no server") check("the run finished", false, String(e));
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
