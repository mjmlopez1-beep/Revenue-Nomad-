#!/usr/bin/env node
/**
 * Fresh-eyes capture (part 1 of the fresh-eyes walkthroughs, docs/fresh-eyes.md).
 *
 * A member with no knowledge of Merlin, and one goal, walks the app in a real browser (Playwright, headless
 * Chromium) on desktop (1440 x 900) and on an iPhone 13. At every step it writes what that member saw and did:
 *   NN.png           the screen as seen (the viewport), and NN-full.png, the whole page
 *   NN.txt           the visible text of the main area (and of any open dialog, which is what has focus)
 *   index.json       per goal: every step's address, headings, visible buttons, links and fields with their
 *                    labels and sizes, what was clicked or typed, why, and how it was found
 * This part is deterministic (no model). Judging the capture is part 2, done by people or agents with
 * docs/fresh-eyes.md, never in CI.
 *
 *   node scripts/fresh-eyes.mjs --state <seed.json> <state.json>    add the goals' members to a starting state
 *   node scripts/fresh-eyes.mjs --base http://localhost:4600 --seed <seed.json> [--out <dir>] [--mock 4652]
 *                               [--goals new-cmo-warm-intro,invite-friend] [--devices desktop,iphone]
 *
 * The server is the usual test server on the made-up seed (scripts/make-test-seed.mjs), started on a state
 * from scripts/test-journey.mjs --state with this script's --state added, RN_SKIN=1 RN_UI3=on. For the goals
 * that need email or Google, also point the server at the fakes this script serves on 127.0.0.1:<mock>
 * (nothing leaves the machine): RN_SCAN_TEST=1 RESEND_API_KEY=re_fresh_made_up RN_EMAIL_FROM="Merlin <post@example.com>"
 * RN_EMAIL_API_URL=http://127.0.0.1:<mock>/fake-email RN_GOOGLE=1 GOOGLE_CLIENT_ID=fresh.apps.example
 * GOOGLE_CLIENT_SECRET=fresh-made-up RN_GOOGLE_API_TEST=http://127.0.0.1:<mock>/google RN_PUBLIC_URL=<base>, and so plans
 * are real (Pro is Pro), billing against the fake Stripe: RN_BILLING=1 STRIPE_SECRET_KEY=sk_test_fresh_made_up
 * STRIPE_WEBHOOK_SECRET=whsec_fresh_made_up STRIPE_API_URL=http://127.0.0.1:<mock>/stripe and the STRIPE_PRICE_* names
 * (scripts/test-all.sh's fresh-eyes line has the whole set).
 * Without them those goals record where the member got stuck, which is a capture too.
 *
 * Goals live in scripts/fresh-eyes/goals/*.mjs, one file each (see the README comment in any of them). Add a
 * file to add a goal. Exit code: 0 when every goal on every device produced its capture (a member getting
 * stuck is a finding for the judge, not a failure here); 1 when the script itself broke or a capture is missing.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOALS_DIR = path.join(HERE, "fresh-eyes", "goals");
const DAY = 86_400_000;

async function loadGoals() {
  const files = readdirSync(GOALS_DIR).filter((f) => f.endsWith(".mjs")).sort();
  const out = [];
  for (const f of files) {
    const g = (await import(pathToFileURL(path.join(GOALS_DIR, f)).href)).default;
    if (!g?.id || typeof g.run !== "function") throw new Error(`${f}: a goal exports default { id, title, goal, persona, members, run }`);
    out.push(g);
  }
  return out;
}

/* =====================================================================================
 * --state: add each goal's members (desktop and iPhone) to a starting state
 * ===================================================================================== */
if (process.argv[2] === "--state") {
  const [seedFile, out] = process.argv.slice(3);
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  const state = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : { ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {}, billing: { members: {}, events: [], payments: [], ended: [] } };
  for (const k of ["seen", "profiles", "unlocks", "values"]) state[k] ??= {};
  state.billing ??= { members: {}, events: [], payments: [], ended: [] };
  state.billing.members ??= {};
  const t0 = Date.now();
  const ago = (ms) => new Date(t0 - ms).toISOString();
  const ahead = (ms) => new Date(t0 + ms).toISOString();
  const kit = {
    ago,
    ahead,
    DAY,
    trial: () => ({ trialStartedAt: ago(2 * DAY), trialEndsAt: ahead(12 * DAY), notices: { trialStartedSeen: ago(DAY) } }),
    pro: (n) => ({ trialStartedAt: ago(60 * DAY), trialEndsAt: ago(39 * DAY), subscriptionId: `sub_fresh_${n}`, customerId: `cus_fresh_${n}`, proUntil: ahead(20 * DAY), paidSince: ago(39 * DAY), interval: "month", tier: "pro", invoiceId: `in_fresh_${n}`, periodStart: ago(10 * DAY), cents: 5900, notices: { proWelcomeSeen: ago(30 * DAY) } }),
    profile: (fn, title, industries) => ({ function: fn, title, onboarded: true, icp: { industries, employees: [], revenue: [], countries: ["United States"] }, icpAt: ago(3 * DAY), before: ["Sales"], fractionals: true, partners: true, leads: true }),
  };
  let n = 0;
  for (const g of await loadGoals()) {
    for (const i of g.members ?? []) {
      const m = seed.members[i];
      if (!m) throw new Error(`${g.id}: the seed has no member ${i}`);
      const s = g.setup?.(kit, ++n) ?? {};
      if (s.seen !== false) state.seen[m.id] = ago(DAY);
      if (s.profile) state.profiles[m.id] = s.profile;
      if (s.billing) state.billing.members[m.id] = s.billing;
    }
  }
  writeFileSync(out, JSON.stringify(state));
  console.log(`fresh-eyes members added -> ${out}`);
  process.exit(0);
}

/* =====================================================================================
 * The run
 * ===================================================================================== */
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const BASE = String(arg("base", process.env.BASE || "http://localhost:4600")).replace(/\/$/, "");
const SEED_FILE = arg("seed", process.env.SEED_FILE);
const OUT = path.resolve(arg("out", process.env.FRESH_OUT || mkdtempSync(path.join(tmpdir(), "rn-fresh-eyes-"))));
const MOCK_PORT = Number(arg("mock", process.env.FRESH_MOCK || 4652));
const MOCKB = `http://127.0.0.1:${MOCK_PORT}`;
const ONLY = String(arg("goals", process.env.ONLY || "")).split(",").map((x) => x.trim()).filter(Boolean);
const DEVICES = String(arg("devices", process.env.DEVICES || "desktop,iphone")).split(",").map((x) => x.trim()).filter(Boolean);
mkdirSync(OUT, { recursive: true });

if (!SEED_FILE || !existsSync(SEED_FILE)) {
  console.log("SKIP: no made-up seed (--seed or SEED_FILE). This never runs on the real seed.");
  console.log("fresh-eyes skipped");
  process.exit(0);
}
const SEED = JSON.parse(readFileSync(SEED_FILE, "utf8"));
if (!SEED.members.every((x) => /@example\.com$/.test(x.email) && /qa\b/i.test(x.name))) {
  console.error("FAIL refusing to run: the seed is not the made-up one (captures hold made-up data only)");
  process.exit(1);
}

/* ---------- the fakes: email (Resend's shape) and Google (OAuth, Calendar, Contacts) ---------- */
const mails = [];
const googleCodes = new Map();
const idTok = (email) => `x.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString("base64url")}.y`;
/** Who the member "knows" in Google: the CEOs of a few seed companies, met on the calendar and saved as contacts. */
const ceos = SEED.contacts.filter((c) => c.fields.title === "CEO" && c.fields.email);
const googleContacts = ceos.slice(4, 12).map((c) => ({ names: [{ displayName: c.fields.name }], emailAddresses: [{ value: c.fields.email }], organizations: [{ name: SEED.companies.find((k) => `e_${k.id.slice(2)}_a` === c.engagementId)?.fields.name ?? "", title: "CEO" }] }));
googleContacts.push({ names: [{ displayName: "Robin Elsewhereqa" }], emailAddresses: [{ value: "robin@elsewhere.example" }], organizations: [{ name: "Nowhere Corp", title: "Founder" }] });
const calendarItems = ceos.slice(4, 8).map((c, i) => ({ status: "confirmed", eventType: "default", start: { dateTime: new Date(Date.now() - (i + 2) * 9 * DAY).toISOString() }, attendees: [{ email: "me@example.com", self: true, responseStatus: "accepted" }, { email: c.fields.email, displayName: c.fields.name, responseStatus: "accepted" }] }));
const mock = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url, MOCKB);
    const send = (code, obj) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    try {
      if (u.pathname.startsWith("/fake-email")) {
        try {
          mails.push({ at: Date.now(), ...JSON.parse(raw) });
        } catch {}
        return send(200, { id: `em_fresh_${mails.length}` });
      }
      if (u.pathname.startsWith("/stripe/")) return send(200, { id: `obj_fresh_${Date.now()}`, object: "unknown", url: `${MOCKB}/pay` });
      if (u.pathname.startsWith("/google/")) {
        const p = u.pathname.slice("/google".length);
        if (p === "/accounts/o/oauth2/v2/auth") {
          const q = u.searchParams;
          const code = `fresh-code-${googleCodes.size + 1}-${Date.now()}`;
          googleCodes.set(code, { email: q.get("login_hint") || "member@example.com", scope: q.get("scope") || "" });
          const r = new URL(q.get("redirect_uri"));
          r.searchParams.set("code", code);
          r.searchParams.set("state", q.get("state"));
          r.searchParams.set("scope", q.get("scope") || "");
          res.writeHead(302, { location: r.toString() });
          return res.end();
        }
        const form = new URLSearchParams(raw);
        if (p === "/oauth2/token") {
          if (form.get("grant_type") === "authorization_code") {
            const c = googleCodes.get(form.get("code"));
            if (!c) return send(400, { error: "invalid_grant" });
            googleCodes.delete(form.get("code"));
            const scope = [...new Set(["openid", "email", ...c.scope.split(" ").filter(Boolean)])].join(" ");
            return send(200, { access_token: `fresh-access-${Date.now()}`, expires_in: 3600, refresh_token: `fresh-refresh-${Date.now()}`, scope, id_token: idTok(c.email) });
          }
          if (form.get("grant_type") === "refresh_token") return send(200, { access_token: `fresh-access-${Date.now()}`, expires_in: 3600 });
          return send(400, { error: "unsupported_grant_type" });
        }
        if (p === "/oauth2/revoke") return send(200, {});
        if (!String(req.headers.authorization || "").startsWith("Bearer fresh-access-")) return send(401, { error: { status: "UNAUTHENTICATED" } });
        if (p.startsWith("/calendar/calendar/v3/users/me/calendarList")) return send(200, { items: [{ id: "primary", primary: true, accessRole: "owner" }] });
        if (p.startsWith("/calendar/calendar/v3/calendars/")) return send(200, { items: calendarItems });
        if (p.startsWith("/people/v1/people/me/connections")) return send(200, { connections: googleContacts });
        if (p.startsWith("/people/v1/otherContacts")) return send(200, { otherContacts: [] });
        if (p.startsWith("/gmail/gmail/v1/users/me/profile")) return send(200, { emailAddress: "member@example.com", historyId: "1" });
        if (p.startsWith("/gmail/gmail/v1/users/me/messages")) return send(200, { messages: [] });
        return send(404, { error: "not a fake Google endpoint" });
      }
      send(404, { error: "not a fresh-eyes mock endpoint" });
    } catch (e) {
      send(500, { error: String(e?.message ?? e) });
    }
  });
});
await new Promise((r, j) => mock.once("error", j).listen(MOCK_PORT, "127.0.0.1", r)).catch((e) => {
  console.log(`note: the fakes could not listen on ${MOCK_PORT} (${e.code}); goals needing email or Google will record where they stop`);
});

/* ---------- the browser ---------- */
function findPlaywright() {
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
  throw new Error("Playwright isn't installed here (npm i -g playwright, then playwright install chromium).");
}
const { chromium, devices } = findPlaywright();
const VIEW = { desktop: { viewport: { width: 1440, height: 900 } }, iphone: { ...devices["iPhone 13"] } };
const WAITERS = ".sk, .tp-allwait, .mv-skel, .td-card-skel, .hm-card-wait";
let ipN = 0;
const freshIp = () => `10.77.${Math.floor(++ipN / 250) % 250}.${(ipN % 250) + 1}`;

/** A member's stop: the thing they looked for isn't there. The walk ends and the capture says where. */
class Stuck extends Error {}
const pad = (n) => String(n).padStart(2, "0");
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* What a member can see and press, read in the page (no source code): the label is the accessible name as a
 * screen reader would say it, near enough (aria-label, aria-labelledby, the element's own text, a field's label). */
function readScreen() {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    return !el.closest("[aria-hidden=true], [inert]");
  };
  const clean = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
  const nameOf = (el) => {
    const al = el.getAttribute("aria-label");
    if (al) return clean(al);
    const lb = el.getAttribute("aria-labelledby");
    if (lb) return clean(lb.split(/\s+/).map((id) => document.getElementById(id)?.innerText ?? "").join(" "));
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
      const id = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      const wrap = el.closest("label");
      return clean(id?.innerText || wrap?.innerText || el.getAttribute("placeholder") || el.getAttribute("title") || el.name || "");
    }
    return clean(el.innerText || el.getAttribute("title") || el.querySelector("img[alt]")?.getAttribute("alt") || "");
  };
  const roleOf = (el) => el.getAttribute("role") || ({ A: "link", BUTTON: "button", SELECT: "select", TEXTAREA: "textbox", SUMMARY: "button" }[el.tagName] ?? (el.tagName === "INPUT" ? (["checkbox", "radio", "file", "submit", "button"].includes(el.type) ? (el.type === "submit" ? "button" : el.type) : "textbox") : el.tagName.toLowerCase()));
  const dialogs = [...document.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")].filter(vis);
  const top = dialogs.at(-1) ?? null;
  const main = document.querySelector("main") ?? document.body;
  const where = (el) => (el.closest("[role=dialog], [role=alertdialog], dialog") ? "dialog" : el.closest("nav, aside, header, [role=navigation], [role=banner]") ? "navigation" : el.closest("main") ? "main" : el.closest("footer") ? "footer" : "page");
  const sel = "a[href], button, [role=button], [role=link], [role=tab], [role=option], [role=radio], [role=checkbox], [role=switch], [role=menuitem], [role=combobox], input:not([type=hidden]), select, textarea, summary";
  const controls = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el) && !(el.tagName === "INPUT" && el.type === "file")) continue;
    if (el.tagName === "INPUT" && el.type === "file" && !vis(el)) continue;
    const r = el.getBoundingClientRect();
    const c = { role: roleOf(el), label: nameOf(el).slice(0, 160), where: where(el) };
    if (el.tagName === "A") c.href = el.getAttribute("href");
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.value && el.type !== "password") c.value = String(el.value).slice(0, 80);
    if (el.disabled || el.getAttribute("aria-disabled") === "true") c.disabled = true;
    if (el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-checked") === "true" || el.checked || el.getAttribute("aria-pressed") === "true") c.selected = true;
    c.size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    c.inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    controls.push(c);
  }
  const headings = [...(top ?? document).querySelectorAll("h1, h2, h3, [role=heading]")].filter(vis).map((h) => `${h.tagName === "H1" ? "#" : h.tagName === "H2" ? "##" : "###"} ${clean(h.innerText).slice(0, 140)}`).filter((x) => x.length > 3).slice(0, 40);
  // Toasts and live messages: by role, and anything floating (position fixed) outside the navigation and dialogs.
  const floating = [...document.querySelectorAll("body *")].filter((el) => getComputedStyle(el).position === "fixed" && !el.closest("nav, aside, header, [role=navigation], [role=dialog], [role=alertdialog], dialog, main") && !el.querySelector("nav, [role=navigation], main, [role=dialog]"));
  const toasts = [...new Set([...document.querySelectorAll("[role=status], [role=alert], [aria-live]"), ...floating])]
    .filter(vis)
    .map((t) => clean(t.innerText))
    .filter((t) => t && t.length < 400)
    .filter((t, i, a) => a.indexOf(t) === i && !a.some((o, j) => j !== i && o !== t && o.includes(t)))
    .slice(0, 6);
  return {
    title: document.title,
    dialog: top ? { label: nameOf(top) || clean(top.querySelector("h1,h2,h3")?.innerText ?? ""), text: top.innerText.trim() } : null,
    mainText: main.innerText.trim(),
    headings,
    toasts,
    controls,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

/* ---------- one member, one goal, one device ---------- */
class Walk {
  constructor(goal, device, member) {
    Object.assign(this, { goal, device, member });
    this.dir = path.join(OUT, goal.id, device);
    mkdirSync(this.dir, { recursive: true });
    this.steps = [];
    this.pendingErrors = [];
    this.reached = false;
    this.outcome = null;
    this.notes = [];
    this.pressed = new Set();
  }
  async open() {
    this.ctx = await browser.newContext({ ...VIEW[this.device], extraHTTPHeaders: { "x-forwarded-for": freshIp() }, permissions: ["clipboard-read", "clipboard-write"] });
    if (this.member?.token && !this.goal.cold) await this.ctx.addCookies([{ name: "rn_table", value: this.member.token, url: BASE }]);
    this.page = await this.ctx.newPage();
    this.page.on("pageerror", (e) => this.pendingErrors.push(`page error: ${String(e.message).slice(0, 200)}`));
    this.page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && this.pendingErrors.push(`console error: ${m.text().slice(0, 200)}`));
    this.page.on("response", (r) => r.url().startsWith(BASE) && r.status() >= 500 && this.pendingErrors.push(`HTTP ${r.status()} ${r.url().replace(BASE, "")}`));
    this.page.on("dialog", (d) => {
      this.pendingErrors.push(`browser ${d.type()} box: ${d.message().slice(0, 160)}`);
      d.accept().catch(() => {});
    });
  }
  async settle(ms = 8000) {
    const p = this.page;
    await p.waitForLoadState("domcontentloaded").catch(() => {});
    await p.waitForFunction((sel) => !document.querySelector(sel), WAITERS, { timeout: ms }).catch(() => {});
    await p.waitForTimeout(700);
  }
  /** Capture the screen as it is now, as step N; the action taken on it is filled in after. */
  async capture() {
    const n = this.steps.length + 1;
    const p = this.page;
    const s = await p.evaluate(readScreen).catch((e) => ({ title: "", dialog: null, mainText: `(could not read the page: ${e.message.split("\n")[0]})`, headings: [], toasts: [], controls: [], sideways: 0 }));
    const shot = `${pad(n)}.png`;
    const full = `${pad(n)}-full.png`;
    await p.screenshot({ path: path.join(this.dir, shot) }).catch(() => {});
    await p.screenshot({ path: path.join(this.dir, full), fullPage: true }).catch(() => {});
    const u = new URL(p.url());
    const txt = [`ADDRESS ${u.pathname}${u.search}`, `TAB TITLE ${s.title}`, ...(s.dialog ? ["", `== OPEN DIALOG (has focus): ${s.dialog.label}`, s.dialog.text] : []), "", "== MAIN AREA", s.mainText, ...(s.toasts.length ? ["", "== MESSAGES ON SCREEN", ...s.toasts] : [])].join("\n");
    writeFileSync(path.join(this.dir, `${pad(n)}.txt`), txt);
    const step = {
      n,
      address: `${u.pathname}${u.search}`,
      tabTitle: s.title,
      screenshot: path.join(this.goal.id, this.device, shot),
      screenshotFull: path.join(this.goal.id, this.device, full),
      textFile: path.join(this.goal.id, this.device, `${pad(n)}.txt`),
      dialog: s.dialog?.label ?? null,
      headings: s.headings,
      messages: s.toasts,
      controls: s.controls,
      sidewaysScrollPx: s.sideways > 2 ? s.sideways : 0,
      errors: this.pendingErrors.splice(0),
      action: null,
    };
    this.steps.push(step);
    return step;
  }
  /** The first candidate the member can see: inside an open dialog first (it has focus), then the page. */
  async find(cands, skip = null, { field = false } = {}) {
    const p = this.page;
    const dlg = p.locator("[role=dialog]:visible, [role=alertdialog]:visible, dialog[open]").last();
    // A field is typed into where the focus is: inside an open dialog only.
    const scopes = (await dlg.count()) ? (field ? [dlg] : [dlg, p]) : [p];
    for (const scope of scopes) {
      for (const [i, c] of cands.entries()) {
        let l;
        if (c.role) l = scope.getByRole(c.role, { name: c.name, exact: false });
        else if (c.label) l = scope.getByLabel(c.label);
        else if (c.placeholder) l = scope.getByPlaceholder(c.placeholder);
        else if (c.text) l = scope.getByText(c.text);
        else if (c.css) l = scope.locator(c.css);
        if (c.has) l = l.filter({ hasText: c.has });
        if (field) l = l.and(p.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=true], [role=combobox], [role=textbox], [role=searchbox]"));
        const v = l.filter({ visible: true });
        const n = await v.count().catch(() => 0);
        for (let k = 0; k < Math.min(n, 12); k++) {
          // fresh: not something already pressed on this same page (a loop moving toward the goal)
          if (skip && skip.has(`${this.page.url()}|${await this.labelOf(v.nth(k))}`)) continue;
          return { l: v.nth(k), i, c };
        }
      }
    }
    return null;
  }
  /** Wait up to `wait` ms for one of the candidates. */
  async seek(cands, wait, patient = 0, skip = null, opts = {}) {
    const t0 = Date.now();
    const end = t0 + wait;
    for (;;) {
      // patient: for that long only the first candidate counts (a result list still filling in).
      const hit = await this.find(Date.now() - t0 < patient ? cands.slice(0, 1) : cands, skip, opts);
      if (hit || Date.now() > end) return hit;
      await this.page.waitForTimeout(300);
    }
  }
  describe(c) {
    const s = (v) => (v instanceof RegExp ? v.source : String(v));
    return c.role ? `${c.role} "${s(c.name)}"` : c.label ? `field labelled "${s(c.label)}"` : c.placeholder ? `field "${s(c.placeholder)}"` : c.text ? `text "${s(c.text)}"` : `element ${c.css}`;
  }
  async labelOf(l) {
    return (await l.evaluate((el) => (el.getAttribute("aria-label") || el.innerText || el.value || el.getAttribute("placeholder") || "").replace(/\s+/g, " ").trim().slice(0, 160)).catch(() => "")) || "";
  }
  log(line) {
    console.log(`  ${this.goal.id}/${this.device} #${this.steps.length} ${line}`);
  }
  /** Press something. `cands` are what this member would look for, in the order they'd look. */
  async click(cands, why, { optional = false, wait = 6000, patient = 0, fresh = false } = {}) {
    cands = [].concat(cands);
    const step = await this.capture();
    const hit = await this.seek(cands, Math.max(wait, patient + 1000), patient, fresh ? this.pressed : null);
    if (!hit) {
      step.action = { kind: optional ? "looked-for (not there, moved on)" : "stuck", lookedFor: cands.map((c) => this.describe(c)), why };
      this.log(`${optional ? "not there" : "STUCK"}: ${why}`);
      if (optional) return false;
      throw new Stuck(why);
    }
    const label = await this.labelOf(hit.l);
    this.pressed.add(`${this.page.url()}|${label}`);
    step.action = { kind: "click", label, foundBy: hit.i === 0 ? "first thing looked for" : `fallback ${hit.i + 1} of ${cands.length} (${this.describe(hit.c)})`, why };
    await hit.l.scrollIntoViewIfNeeded().catch(() => {});
    const ok = await hit.l.click({ timeout: 5000 }).then(() => true, async (e) => {
      step.action.note = `not tappable as it stood (${e.message.split("\n")[0].slice(0, 120)})${this.device === "iphone" ? "; tapped anyway" : "; pointed at it, then pressed"}`;
      if (this.device !== "iphone" && (await hit.l.hover({ timeout: 2000 }).then(() => hit.l.click({ timeout: 3000 }), () => null).then(() => true, () => false))) return true;
      return hit.l.click({ force: true, timeout: 3000 }).then(() => true, () => false);
    });
    if (!ok) {
      step.action.kind = "stuck";
      throw new Stuck(`${why} (could not press "${label}")`);
    }
    this.log(`click "${label}": ${why}`);
    await this.settle();
    return true;
  }
  /** Type into a field. */
  async fill(cands, value, why, { optional = false, enter = false } = {}) {
    cands = [].concat(cands);
    const step = await this.capture();
    const hit = await this.seek(cands, 6000, 0, null, { field: true });
    if (!hit) {
      step.action = { kind: optional ? "looked-for (not there, moved on)" : "stuck", lookedFor: cands.map((c) => this.describe(c)), why };
      this.log(`${optional ? "not there" : "STUCK"}: ${why}`);
      if (optional) return false;
      throw new Stuck(why);
    }
    const label = await hit.l.evaluate((el) => (el.getAttribute("aria-label") || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText) || el.closest("label")?.innerText || el.getAttribute("placeholder") || el.name || "").replace(/\s+/g, " ").trim().slice(0, 160)).catch(() => "");
    step.action = { kind: "type", label, value, foundBy: hit.i === 0 ? "first thing looked for" : `fallback ${hit.i + 1} of ${cands.length} (${this.describe(hit.c)})`, why };
    await hit.l.fill(value).catch(async () => {
      await hit.l.click().catch(() => {});
      await this.page.keyboard.type(value);
    });
    if (enter) {
      await hit.l.press("Enter").catch(() => {});
      step.action.then = "pressed Enter";
    }
    this.log(`type "${value}" in "${label}": ${why}`);
    await this.page.waitForTimeout(900);
    return true;
  }
  /** Go somewhere the way a member does: the sidebar on desktop, the tab bar or More on a phone. A page's
   *  name may carry a count after it ("Target Companies 9"). */
  async nav(name, why) {
    const re = name instanceof RegExp ? new RegExp(`^(?:${name.source.replace(/^\^|\$$/g, "")})(?: \\d+)?$`, name.flags) : name;
    const link = [{ role: "link", name: re }];
    const first = await this.find(link);
    if (first) return this.click(link, why);
    const more = [{ role: "button", name: /^(More|Menu|Open menu)$/i }];
    if (await this.find(more)) {
      await this.click(more, `${why} It isn't in view, so I open the menu.`);
      return this.click(link, why);
    }
    return this.click(link, why);
  }
  /** Open an address directly: only where a real member would (typing the site, a link in an email). */
  async go(url, why) {
    const step = this.steps.length ? await this.capture() : null;
    if (step) step.action = { kind: "open address", label: url.replace(BASE, "") || "/", why };
    else this.firstAction = { kind: "open address", label: url.replace(BASE, "") || "/", why };
    this.log(`open ${url.replace(BASE, "") || "/"}: ${why}`);
    await this.page.goto(url.startsWith("http") ? url : BASE + url).catch(() => {});
    await this.settle();
  }
  /** Stop and read: a step with no press, only what the member takes from the screen. */
  async read(why, { scroll = false } = {}) {
    const step = await this.capture();
    step.action = { kind: "read", why };
    this.log(`read: ${why}`);
    if (scroll) {
      await this.page.mouse.wheel(0, 700).catch(() => {});
      await this.page.waitForTimeout(500);
    }
  }
  /** Sign in as the goal's seeded member (a cold goal's fallback when its sign-up email can't arrive). Said in the capture. */
  async useSeededMember(why) {
    await this.ctx.addCookies([{ name: "rn_table", value: this.member.token, url: BASE }]);
    this.note(`signed in as a seeded member with no set-up yet: ${why}`);
  }
  /** Is a draft open: a dialog or sheet with a text box holding a note. */
  async draftOpen() {
    return (await this.page.locator("[role=dialog] textarea:visible, [role=dialog] [contenteditable=true]:visible").count().catch(() => 0)) > 0;
  }
  /** Is this text on screen now (main, dialog, or a message)? For the goal's own branching, never for judging. */
  async sees(re) {
    const t = await this.page.evaluate(readScreen).then((s) => [s.dialog?.text ?? "", s.mainText, ...s.toasts].join("\n")).catch(() => "");
    return re.test(t);
  }
  /** Did a message (a toast, a live region) say this? */
  async told(re) {
    const t = await this.page.evaluate(readScreen).then((s) => s.toasts.join("\n")).catch(() => "");
    return re.test(t);
  }
  note(text) {
    this.notes.push(text);
    this.log(`note: ${text}`);
  }
  async finish(reached, outcome) {
    this.reached = reached;
    this.outcome = outcome;
    const step = await this.capture();
    step.action = { kind: "end", why: outcome };
  }
  async close() {
    await this.ctx?.close().catch(() => {});
  }
}

/* ---------- run every goal ---------- */
const browser = await chromium.launch();
const goals = (await loadGoals()).filter((g) => !ONLY.length || ONLY.includes(g.id));
const kit = { BASE, SEED, mails, esc, DAY, until, Stuck };
async function until(fn, ms = 10_000, step = 300) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, step));
  }
  return v;
}
let broken = 0;
const summary = [];
for (const g of goals) {
  const record = { id: g.id, title: g.title, goal: g.goal, persona: g.persona, base: BASE, capturedAt: new Date().toISOString(), devices: {} };
  for (const device of DEVICES) {
    const idx = g.members?.[device === "iphone" ? 1 : 0];
    const member = idx === undefined ? null : SEED.members[idx];
    console.log(`\n== ${g.id} on ${device}: ${g.title}`);
    const w = new Walk(g, device, member);
    let crash = null;
    try {
      await w.open();
      await g.run(w, { ...kit, device, member });
      if (w.outcome === null) await w.finish(true, "the walk ended");
    } catch (e) {
      if (e instanceof Stuck) {
        w.reached = false;
        w.outcome = `stuck: ${e.message}`;
      } else {
        crash = String(e?.stack ?? e).slice(0, 800);
        console.log(`  X the capture script broke: ${crash}`);
        broken++;
        if (w.page) await w.capture().then((s) => (s.action = { kind: "script error", why: crash.split("\n")[0] })).catch(() => {});
      }
    }
    await w.close();
    record.devices[device] = {
      viewport: device === "iphone" ? "iPhone 13 (390 x 664 CSS px, touch)" : "desktop 1440 x 900",
      member: member ? { plan: g.plan ?? null, seedIndex: idx } : { plan: "new sign-up" },
      ...(g.detail ? { goalDetail: g.detail(device, SEED) } : {}),
      start: w.firstAction ?? null,
      reachedGoal: w.reached,
      outcome: w.outcome,
      notes: w.notes,
      scriptError: crash,
      steps: w.steps,
    };
    summary.push({ goal: g.id, device, steps: w.steps.length, reached: w.reached, outcome: w.outcome, crash: !!crash });
    console.log(`${crash ? "FAIL" : "ok  "} ${g.id} ${device}: ${w.steps.length} steps, ${w.reached ? "goal reached" : `goal not reached (${w.outcome})`}`);
  }
  mkdirSync(path.join(OUT, g.id), { recursive: true });
  writeFileSync(path.join(OUT, g.id, "index.json"), JSON.stringify(record, null, 1));
}
await browser.close();
mock.close();
writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ base: BASE, capturedAt: new Date().toISOString(), rubric: "docs/fresh-eyes.md", goals: summary }, null, 1));
for (const g of goals) if (!existsSync(path.join(OUT, g.id, "index.json"))) broken++;
const missing = summary.filter((s) => s.steps === 0).length;
console.log(`\ncapture in ${OUT}`);
console.log(`${broken || missing ? "FAIL" : "ok"}: fresh-eyes captured ${summary.length} walks (${goals.length} goals x ${DEVICES.length} devices), ${summary.reduce((a, s) => a + s.steps, 0)} steps, ${summary.filter((s) => s.reached).length} reached their goal, ${broken} script errors`);
process.exit(broken || missing ? 1 : 0);
