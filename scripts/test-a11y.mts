/**
 * Accessibility on the key screens, in Chromium against the built app (Playwright, axe-core):
 * the landing page, sign-in, onboarding, Home, Pipeline, a company page and the plans.
 *
 *   npm run build && A11Y_PORT=7633 npx tsx scripts/test-a11y.mts      exits 1 on any failure
 *
 * Its own server (next start on A11Y_PORT, the new look: RN_UI3=on, RN_SKIN=1), on a made-up seed in
 * a temporary folder, removed at the end. Every person and company is made up. Billing is live with a
 * made-up key and Stripe pointed at a closed local port, email is off, and nothing leaves the machine.
 *
 * On each screen:
 *  1. axe-core's naming rules: every input has a label, every button and link a name (icon-only ones
 *     their aria-label), images their alt, no focusable element hidden from assistive tech, no
 *     positive tabindex, dialogs named.
 *  2. Keyboard: Tab walks forward through visible elements only, never sticks, and each stop shows
 *     where focus is (an outline, a ring or a change of colour against the same element unfocused).
 * On the sign-in dialog and the plans dialog:
 *  3. A dialog (role dialog with aria-modal, named), focus moves into it, Tab and Shift+Tab stay
 *     inside it, Escape closes it, and focus goes back to the button that opened it.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.A11Y_PORT ?? 7633);
const BASE = `http://localhost:${PORT}`;
if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log("FAIL build first: npm run build");
  process.exit(1);
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 900)}`}`);
  return ok;
};
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- the made-up seed and state ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-a11y-"));
const MEMBERS = [
  { id: "m_new", name: "Nia Newmember", email: "nia.new@example.com", title: "Fractional CMO", token: "tok-a11y-new-0001" },
  { id: "m_pro", name: "Pat Prosper", email: "pat.pro@example.com", title: "Fractional VP Sales", token: "tok-a11y-pro-0001" },
  { id: "m_free", name: "Fern Freeman", email: "fern.free@example.com", title: "Fractional CFO", token: "tok-a11y-free-0001" },
];
const co = (id: string, name: string, site: string) => ({ id, fields: { name, website: site, industry: "SaaS", employees: "51-200", hq: "Austin, TX" } });
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(NOW - 60 * DAY),
    members: MEMBERS,
    companies: [co("c_acme", "Acmewidget Robotics", "acmewidget.example"), co("c_orb", "Orbitline Analytics", "orbitline.example")],
    engagements: [{ id: "e_acme", companyId: "c_acme", verified: false, fields: { source: "Published engagement", type: "Fractional", operator: "Hollis Holder", role: "Fractional VP Sales", function: "Sales", start: "2024-02", status: "Ended", end: "2025-01" } }],
    contacts: [{ id: "p_owen", companyId: "c_acme", fields: { name: "Owen Pryce", title: "Chief Revenue Officer", relationship: "Decision maker" } }],
  }),
);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(MEMBERS.map((x) => [x.id, iso(NOW - 3_600_000)])),
    profiles: { m_pro: { function: "Sales", onboarded: true }, m_free: { function: "Finance", onboarded: true }, m_new: { onboarded: false } },
    billing: {
      members: {
        m_new: { trialStartedAt: iso(NOW - DAY), trialEndsAt: iso(NOW + 20 * DAY) },
        m_free: { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY) },
        m_pro: { trialStartedAt: iso(NOW - 60 * DAY), trialEndsAt: iso(NOW - 39 * DAY), proUntil: iso(NOW + 30 * DAY), interval: "month", paidSince: iso(NOW - 39 * DAY) },
      },
      events: [],
      payments: [],
      ended: [],
    },
    pipeline: {},
  }),
);

/* ---------- the server ---------- */
const env: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|GOOGLE_|CLAY_|RESEND_|ANTHROPIC_|SLACK_)/.test(k)) env[k] = v;
Object.assign(env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_SCAN_TEST: "1",
  RN_CRON_SECRET: "a11y-cron",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "a11y-id-secret-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_SKIN: "1",
  RN_UI3: "on",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_a11y_made_up",
  STRIPE_WEBHOOK_SECRET: "whsec_a11y_made_up",
  STRIPE_API_URL: "http://127.0.0.1:9/stripe",
  STRIPE_PRICE_MONTH: "price_a11y_m",
  STRIPE_PRICE_YEAR: "price_a11y_y",
  STRIPE_PRICE_CLOSE_MONTH: "price_a11y_cm",
  STRIPE_PRICE_CLOSE_YEAR: "price_a11y_cy",
  NODE_ENV: "production",
});
let serverLog = "";
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
const stop = () => {
  try {
    server.kill();
  } catch {}
};
process.on("exit", stop);
let up = false;
for (let i = 0; i < 120 && !up; i++) {
  up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  if (!up) await sleep(500);
}
if (!up) {
  console.log(`FAIL the server didn't start on ${PORT}\n${serverLog.slice(-2000)}`);
  stop();
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
}
const pubOf = async (name: string) => {
  const r = await fetch(`${BASE}/api/table`, { headers: { cookie: `rn_table=${MEMBERS[1].token}` } });
  const v = (await r.json()) as { companies: { id: string; name: string }[] };
  return v.companies.find((c) => c.name === name)?.id ?? "";
};
const ACME = await pubOf("Acmewidget Robotics");

/* ---------- the browser ---------- */
const axeSrc = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const RULES = [
  "label",
  "button-name",
  "link-name",
  "image-alt",
  "input-image-alt",
  "input-button-name",
  "role-img-alt",
  "svg-img-alt",
  "select-name",
  "aria-input-field-name",
  "aria-toggle-field-name",
  "aria-command-name",
  "aria-dialog-name",
  "aria-hidden-focus",
  "tabindex",
  "frame-title",
  "document-title",
  "nested-interactive",
  "presentation-role-conflict",
];
type Page = import("playwright").Page;
// eslint-disable-next-line @typescript-eslint/no-require-imports
// Playwright is installed globally in CI (npm i -g), so fall back to the global folder.
const pw = (() => {
  try {
    return require("playwright");
  } catch {
    return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
})() as typeof import("playwright");
const browser = await pw.chromium.launch();
/** A desktop context. tsx names the helper functions inside page.evaluate with __name: the page gets a no-op one. */
async function newCtx() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript("window.__name = (f) => f;");
  return ctx;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.waitForFunction(() => document.body.innerText.trim().length > 80, null, { timeout: 20_000 }).catch(() => {});
  await sleep(600);
}

/** axe's naming rules on the page as it stands (or inside one element). */
async function axe(page: Page, scope?: string) {
  if (!(await page.evaluate(() => !!(window as unknown as { axe?: unknown }).axe))) await page.addScriptTag({ content: axeSrc });
  return page.evaluate(
    async ([rules, sel]) => {
      const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string; help: string; nodes: { target: string[]; html: string }[] }[] }> } };
      const r = await w.axe.run(sel ? document.querySelector(sel as string) : document, { runOnly: { type: "rule", values: rules }, resultTypes: ["violations"] });
      return r.violations.map((v) => ({ id: v.id, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")}  ${n.html.slice(0, 140)}`) }));
    },
    [RULES, scope ?? null] as const,
  );
}

/** Tab through the page from the top: each stop, whether it is visible, and whether focus shows. */
async function tabWalk(page: Page, stops = 30, within?: string) {
  if (!within) {
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.scrollTo(0, 0);
    });
    await page.mouse.click(1, 1).catch(() => {});
  }
  const out: { tag: string; label: string; visible: boolean; shows: boolean; inside: boolean }[] = [];
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press("Tab");
    out.push(
      await page.evaluate((sel) => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return { tag: "body", label: "", visible: true, shows: true, inside: !sel };
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const visible = r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
        const look = (s: CSSStyleDeclaration) => [s.stroke, s.strokeWidth, s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : "", s.boxShadow, s.borderColor, s.backgroundColor, s.color, s.textDecorationLine].join("|");
        const focused = look(cs);
        const hasRing = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== "none" && cs.boxShadow !== "");
        // The same element unfocused: something about it must change when it has focus.
        const clone = el.cloneNode(true) as HTMLElement;
        clone.removeAttribute("id");
        clone.setAttribute("aria-hidden", "true");
        clone.setAttribute("tabindex", "-1");
        clone.style.position = "absolute";
        clone.style.pointerEvents = "none";
        el.parentElement?.insertBefore(clone, el.nextSibling);
        const plain = look(getComputedStyle(clone));
        clone.remove();
        // Or the box around it lights up (a search field's frame, a join row's ring), or a part inside it does (a map node's ring):
        // compare the two nearest boxes and its first parts with and without focus.
        let around = false;
        if (!(hasRing || focused !== plain)) {
          const boxes = [el.parentElement, el.parentElement?.parentElement, ...[...el.querySelectorAll("*")].slice(0, 8)].filter(Boolean) as HTMLElement[];
          const was = boxes.map((b) => b.style.transition);
          boxes.forEach((b) => (b.style.transition = "none"));
          const on = boxes.map((b) => look(getComputedStyle(b)));
          el.blur();
          const off = boxes.map((b) => look(getComputedStyle(b)));
          el.focus({ preventScroll: true });
          boxes.forEach((b, i) => (b.style.transition = was[i]));
          around = on.some((v, i) => v !== off[i]);
        }
        const inside = sel ? !!el.closest(sel) : true;
        const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 40);
        return { tag: `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(/\s+/).slice(0, 2).join(".") : ""}`, label, visible, shows: hasRing || focused !== plain || around, inside };
      }, within ?? null),
    );
  }
  return out;
}

async function screen(name: string, page: Page, opts: { tabs?: number } = {}) {
  const v = await axe(page);
  check(`${name}: inputs labeled, buttons and links named, images with alt, no hidden focus, no positive tabindex`, v.length === 0, v);
  // A picture is read as one thing: anything you can Tab to inside it is silent to a screen reader.
  const inPicture = await page.evaluate(() =>
    [...document.querySelectorAll('[role="img"] [tabindex]:not([tabindex="-1"]), [role="img"] button, [role="img"] a[href]')].map((el) => el.outerHTML.slice(0, 120)).slice(0, 4),
  );
  check(`${name}: nothing you can Tab to sits inside a picture`, inPicture.length === 0, inPicture);
  const walk = await tabWalk(page, opts.tabs ?? 80);
  const stops = walk.filter((w) => w.tag !== "body");
  check(`${name}: Tab moves through the page (not stuck)`, new Set(stops.map((s) => s.tag + s.label)).size >= Math.min(5, stops.length) && stops.length > 3, walk.slice(0, 8));
  const hidden = stops.filter((s) => !s.visible);
  check(`${name}: Tab never lands on something hidden`, hidden.length === 0, hidden.slice(0, 6));
  const noRing = stops.filter((s) => s.visible && !s.shows);
  check(`${name}: every Tab stop shows where focus is`, noRing.length === 0, noRing.slice(0, 6));
}

/** A dialog opened by `opener`: named, modal, focus in, trapped both ways, Escape closes, focus back. */
async function dialog(name: string, page: Page, opener: string) {
  const btn = page.locator(opener).first();
  await btn.focus();
  await page.keyboard.press("Enter");
  const dlgSel = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], dialog[open]';
  const shown = await page.waitForSelector(dlgSel, { timeout: 8_000 }).then(() => true, () => false);
  if (!check(`${name}: opens as a modal dialog`, shown)) return;
  await sleep(300);
  const dlgOne = await page.evaluate((sel) => {
    const all = [...document.querySelectorAll(sel)] as HTMLElement[];
    const d = all[all.length - 1];
    d.setAttribute("data-a11y-under-test", "1");
    const named = !!(d.getAttribute("aria-label") || (d.getAttribute("aria-labelledby") && document.getElementById(d.getAttribute("aria-labelledby")!.split(" ")[0])?.textContent?.trim()));
    return { named, focusInside: d.contains(document.activeElement) };
  }, dlgSel);
  const DLG = '[data-a11y-under-test="1"]';
  check(`${name}: the dialog has a name`, dlgOne.named);
  check(`${name}: focus moves into it`, dlgOne.focusInside);
  const v = await axe(page, DLG);
  check(`${name}: inside it, every input labeled and every button named`, v.length === 0, v);
  const fwd = await tabWalk(page, 25, DLG);
  check(`${name}: Tab stays inside it`, fwd.every((s) => s.inside), fwd.filter((s) => !s.inside).slice(0, 4));
  check(`${name}: each Tab stop inside it shows focus`, fwd.filter((s) => s.visible && !s.shows).length === 0, fwd.filter((s) => s.visible && !s.shows).slice(0, 5));
  const back: boolean[] = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Shift+Tab");
    back.push(await page.evaluate((sel) => !!document.activeElement?.closest(sel), DLG));
  }
  check(`${name}: Shift+Tab stays inside it`, back.every(Boolean));
  await page.keyboard.press("Escape");
  const closed = await page.waitForFunction((sel) => !document.querySelector(sel), DLG, { timeout: 5_000 }).then(() => true, () => false);
  check(`${name}: Escape closes it`, closed);
  await sleep(250);
  const refocused = await btn.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)).catch(() => false);
  check(`${name}: focus goes back to the button that opened it`, refocused, await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 160)));
}

try {
  /* ---------- signed out: the landing page and sign-in ---------- */
  {
    const ctx = await newCtx();
    const page = await ctx.newPage();
    console.log("\nThe landing page");
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await settle(page);
    await screen("landing", page);
    console.log("\nSign in");
    await page.evaluate(() => window.scrollTo(0, 0));
    await dialog("sign-in", page, "button.mk-nav-signin");
    await ctx.close();
  }
  /* ---------- a new member: onboarding ---------- */
  {
    const ctx = await newCtx();
    await ctx.addCookies([{ name: "rn_table", value: MEMBERS[0].token, url: BASE }]);
    const page = await ctx.newPage();
    console.log("\nOnboarding");
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await settle(page);
    await screen("onboarding", page, { tabs: 40 });
    await ctx.close();
  }
  /* ---------- a member: Home, Pipeline, a company, the plans ---------- */
  {
    const ctx = await newCtx();
    await ctx.addCookies([{ name: "rn_table", value: MEMBERS[1].token, url: BASE }]);
    const page = await ctx.newPage();
    for (const [label, href] of [
      ["home", "/"],
      ["pipeline", "/?p=pipeline"],
      ["company page", `/?c=${ACME}`],
      ["plans", "/?p=billing"],
    ] as const) {
      console.log(`\n${label}`);
      await page.goto(`${BASE}${href}`, { waitUntil: "domcontentloaded" });
      await settle(page);
      await screen(label, page);
    }
    await ctx.close();
  }
  {
    // A Free member: the plans open from the Upgrade button at the top.
    const ctx = await newCtx();
    await ctx.addCookies([{ name: "rn_table", value: MEMBERS[2].token, url: BASE }]);
    const page = await ctx.newPage();
    console.log("\nThe plans dialog");
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await settle(page);
    const opener = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => (/^Upgrade to Pro$/i.test(x.getAttribute("aria-label") ?? "") || /^(Upgrade|See Pro|See plans)$/i.test((x.textContent ?? "").trim())) && x.getBoundingClientRect().width > 0);
      if (!b) return null;
      b.setAttribute("data-a11y-opener", "1");
      return b.getAttribute("aria-label") || (b.textContent ?? "").trim();
    });
    if (check("plans: a button opens the plans", !!opener, await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || (b.textContent ?? "").trim()).filter(Boolean).slice(0, 40)))) await dialog(`plans (${opener})`, page, '[data-a11y-opener="1"]');
    await ctx.close();
  }
} catch (e) {
  check("the suite ran to the end", false, (e as Error).stack ?? String(e));
} finally {
  await browser.close();
  stop();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
