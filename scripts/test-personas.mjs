#!/usr/bin/env node
/**
 * Five personas walk Merlin's value loop in a real browser (Playwright, headless Chromium), on desktop
 * (1440 px) and on an iPhone 13, against a running server on the made-up seed (scripts/make-test-seed.mjs).
 * Every company, person, member, email and token is invented. Nothing leaves the machine: email, Stripe and
 * Google go to the fakes this script serves on 127.0.0.1:PERSONA_MOCK.
 *
 *   node scripts/test-personas.mjs --state <seed.json> <state.json>   write the personas' starting state
 *   BASE=http://localhost:4600 SEED_FILE=<seed.json> PERSONA_MOCK=4650 node scripts/test-personas.mjs
 *
 * The personas, each from a cold start (a sign-up, or the state above) to the moment they get value, and back later:
 *   1  New member, fractional CMO, no network data: joins from the homepage, onboarding, finds a target company and
 *      opens it; then on Free (the trial over) opens one for 3 credits and adds a missing fact for 1 credit back.
 *   2  Trial member, fractional CFO with a connections file: imports it, sees warm paths, opens a company with a warm
 *      path, drafts a note (nothing is sent without a tap).
 *   3  Pro member, RevOps, back after a week: Home says what changed, a saved view's alert, open roles, a pipeline move.
 *   4  Close member: a proposal from a deal, Send for signature up to the confirm before any email, the Evidence Bank.
 *   5  Contributor: adds a seat and a rate, confirms a fact, sees the credits earned; the rate benchmark shows a
 *      figure only where its floor is met.
 *
 * For each persona and device it records the steps, time to first value (taps and seconds), and every dead end,
 * error, confusing line, empty state and broken promise it meets, with a 1 to 10 value score and one line of why.
 * A dead end (a step the persona can't do in the app) or an error fails the suite. Findings go to
 * PERSONA_OUT/findings.json and screenshots to PERSONA_OUT (default: a new temporary folder, printed at the end).
 * ONLY=1,3 runs those personas. DEVICES=desktop or DEVICES=iphone runs one device. Exits 1 on any failure.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const DAY = 86_400_000;

/* ---------- who plays which part (members of the made-up seed, by index; desktop, then iPhone) ---------- */
const ROLES = { free: [80, 85], trial: [81, 86], pro: [82, 87], close: [83, 88], contrib: [84, 89] };
const TITLE = { Marketing: "Fractional CMO", Finance: "Fractional CFO", RevOps: "Fractional Head of RevOps", Sales: "Fractional VP Sales" };

/* =====================================================================================
 * --state: the personas' starting state
 * ===================================================================================== */
if (process.argv[2] === "--state") {
  const [seedFile, out] = process.argv.slice(3);
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  const t0 = Date.now();
  const ago = (ms) => new Date(t0 - ms).toISOString();
  const ahead = (ms) => new Date(t0 + ms).toISOString();
  const US = (industries) => ({ industries, employees: [], revenue: [], countries: ["United States"] });
  const onb = (fn, icp) => ({ function: fn, title: TITLE[fn], onboarded: true, icp, icpAt: ago(30 * DAY), before: fn === "Sales" ? ["Marketing"] : ["Sales"], fractionals: true, partners: true, leads: true });
  const ended = { trialStartedAt: ago(30 * DAY), trialEndsAt: ago(9 * DAY), notices: { trialEndedSeen: ago(8 * DAY) } };
  const paid = (tier, n) => ({ trialStartedAt: ago(60 * DAY), trialEndsAt: ago(39 * DAY), subscriptionId: `sub_persona_${n}`, customerId: `cus_persona_${n}`, proUntil: ahead(20 * DAY), paidSince: ago(39 * DAY), interval: "month", tier, invoiceId: `in_persona_${n}`, periodStart: ago(10 * DAY), cents: tier === "close" ? 7900 : 5900, notices: { proWelcomeSeen: ago(30 * DAY) } });
  const trial = { trialStartedAt: ago(4 * DAY), trialEndsAt: ahead(10 * DAY), notices: { trialStartedSeen: ago(3 * DAY) } };
  // They joined with Privacy 1.8 (lib/policy/agree.ts covered), which sending from their own Gmail takes.
  const state = { grow: { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, agreed: {} }, ledger: [], values: {}, unlocks: {}, seen: {}, profiles: {}, aiDrafts: {}, billing: { members: {}, events: [], payments: [], ended: [] } };
  let n = 0;
  for (const [role, idx] of Object.entries(ROLES))
    for (const i of idx) {
      const id = seed.members[i].id;
      state.grow.agreed[id] = { v: "1.8", at: ago(30 * DAY), how: "join", google: [] };
      // Pro is back after a week away; everyone else was here yesterday.
      state.seen[id] = ago(role === "pro" ? 8 * DAY : DAY);
      state.profiles[id] =
        role === "free" ? onb("Marketing", US(["Cybersecurity", "E-Commerce", "Health Care"]))
        : role === "trial" ? onb("Finance", US(["Fintech", "SaaS", "Health Care"]))
        : role === "pro" ? onb("RevOps", US(["SaaS", "IT Services", "Education", "Data & Analytics"]))
        : role === "close" ? onb("Sales", US(["Industrial Manufacturing", "SaaS"]))
        : onb("Marketing", US(["E-Commerce", "Health Care"]));
      state.billing.members[id] = role === "trial" ? trial : role === "pro" ? paid("pro", ++n) : role === "close" ? paid("close", ++n) : ended;
      if (role === "close") state.aiDrafts[id] = ago(5 * DAY);
      // The CFO on the trial has her own proof (lib/outreachStory.ts drafts only with a reason now and proof on file): one
      // ready case with a result at a client of the made-up seed's usual size and revenue.
      if (role === "trial")
        (state.evidence ??= {})[id] = [{ id: `k_persona_${i}`, status: "ready", clientLabel: "A software company, 11 to 50 people", clientNamed: false, title: "A result on file", role: "", start: "", end: "", hours: "", motion: "", soldTo: "", problems: [], workType: [], workedWith: [], text: "", textBy: "member", showOnCard: false, usedIn: [], industry: "Software", size: "11\u201350", revenue: "$5M\u2013$20M", fn: "Finance", answers: { numbers: "", problem: "Month-end close took three weeks because the numbers lived in separate spreadsheets.", did: "I moved the close into one checklist with a clear owner for every line and a weekly review." }, outcomes: [{ k: "days to close the month", before: "21", after: "8" }], createdAt: ago(20 * DAY), updatedAt: ago(20 * DAY) }];
    }
  writeFileSync(out, JSON.stringify(state));
  console.log(`persona state for ${Object.values(ROLES).flat().length} made-up members -> ${out}`);
  process.exit(0);
}

/* =====================================================================================
 * The run
 * ===================================================================================== */
const BASE = (process.env.BASE || "http://localhost:4600").replace(/\/$/, "");
// The server runs with the same switches as this script (scripts/test-all.sh): Proposals is on only with RN_PROPOSALS=on (lib/soon.ts).
const PROPOSALS_ON = /^(1|on|true|yes)$/i.test((process.env.RN_PROPOSALS ?? "").trim());
// Contracts too (owner, 2026-12-15): "Coming soon" for everyone unless RN_CONTRACTS_OPEN=on.
const CONTRACTS_ON = /^(1|on|true|yes)$/i.test((process.env.RN_CONTRACTS_OPEN ?? "").trim());
const MOCK_PORT = Number(process.env.PERSONA_MOCK || 4650);
const MOCKB = `http://127.0.0.1:${MOCK_PORT}`;
const SEED_FILE = process.env.SEED_FILE;
const CRON = process.env.CRON_SECRET || "qa-cron";
const ONLY = (process.env.ONLY || "").split(",").map((x) => x.trim()).filter(Boolean);
const DEVICES = (process.env.DEVICES || "desktop,iphone").split(",").map((x) => x.trim()).filter(Boolean);
const OUT = path.resolve(process.env.PERSONA_OUT || mkdtempSync(path.join(tmpdir(), "rn-personas-")));
mkdirSync(OUT, { recursive: true });

if (!SEED_FILE || !existsSync(SEED_FILE)) {
  console.log("SKIP: no made-up seed (SEED_FILE). scripts/test-all.sh makes one; this never runs on the real seed.");
  console.log("SKIP personas");
  process.exit(0);
}
const SEED = JSON.parse(readFileSync(SEED_FILE, "utf8"));
if (!SEED.members.every((x) => /@example\.com$/.test(x.email) && /qa\b/i.test(x.name))) {
  console.error("FAIL refusing to run: the seed is not the made-up one");
  process.exit(1);
}
const seedCo = (k) => SEED.companies[k].fields;
const ceoOf = (k) => SEED.contacts.find((x) => x.id === `p_qa${k}`)?.fields;
const memberOf = (role, dev) => SEED.members[ROLES[role][dev === "iphone" ? 1 : 0]];

/* ---------- the fake services: email (Resend's shape), Stripe, Google ---------- */
const mails = [];
const gmailSent = [];
const mock = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const u = new URL(req.url, MOCKB);
    const send = (code, obj) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    if (u.pathname.startsWith("/fake-email")) {
      try {
        mails.push({ at: Date.now(), ...JSON.parse(raw) });
      } catch {}
      return send(200, { id: `em_persona_${mails.length}` });
    }
    if (u.pathname.startsWith("/stripe/")) return send(200, { id: `obj_persona_${Date.now()}`, object: "unknown", url: `${MOCKB}/pay` });
    if (u.pathname.includes("/gmail/") && req.method === "POST") {
      gmailSent.push({ at: Date.now(), raw });
      return send(200, { id: `pmsg${gmailSent.length}`, threadId: `pthr${gmailSent.length}` });
    }
    send(404, { error: "not a persona mock endpoint" });
  });
});
await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));

/* ---------- talking to the server ---------- */
let ipN = 0;
const freshIp = () => `10.88.${Math.floor(++ipN / 250) % 250}.${(ipN % 250) + 1}`;
const IPS = {};
const ipOf = (token) => (IPS[token] ??= freshIp());
async function req(method, p, { token, body, headers = {} } = {}) {
  const h = { "x-forwarded-for": token ? ipOf(token) : freshIp(), ...headers };
  if (token) h.cookie = `rn_table=${token}`;
  if (body !== undefined) h["content-type"] = "application/json";
  const r = await fetch(BASE + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, text };
}
const act = (token, action) => req("POST", "/api/table", { token, body: { action } });
const today = async (token) => (await req("GET", "/api/table?today=1", { token })).json;
const creditsOf = async (token) => (await today(token))?.me?.credits;
const ledgerOf = async (token) => (await req("GET", "/api/table", { token })).json?.ledger ?? [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 10_000, step = 250) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await sleep(step);
  }
  return v;
}
/** Public company ids, by the seed's company number (Qaco<k>): a Pro member sees every company named. */
let CO = new Map();
async function loadCompanies() {
  const v = (await req("GET", "/api/table", { token: memberOf("pro", "desktop").token })).json;
  CO = new Map((v?.companies ?? []).map((c) => [Number(/Qaco(\d+)$/.exec(c.name)?.[1]), c]));
  return CO.size;
}
const co = (k) => CO.get(k);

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
const browser = await chromium.launch();
const VIEW = { desktop: { viewport: { width: 1440, height: 900 } }, iphone: { ...devices["iPhone 13"] } };
const WAITERS = ".sk, .tp-allwait, .mv-skel, .td-card-skel, .hm-card-wait";
/** The company page is one scroll (owner, Dec 22, 2026): its facts, every one of them in view. */
async function allFacts(page) {
  await page.locator("[data-co-facts]").first().scrollIntoViewIfNeeded().catch(() => null);
  const all = page.locator('[data-co-all="facts"][aria-expanded="false"]');
  if (await all.filter({ visible: true }).count()) await all.first().click();
}
async function settle(page, ms = 8000) {
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForFunction((sel) => !document.querySelector(sel), WAITERS, { timeout: ms }).catch(() => {});
  await page.waitForTimeout(400);
}

/* =====================================================================================
 * One persona on one device: steps, taps, seconds, findings
 * ===================================================================================== */
class DeadEnd extends Error {}
const results = [];
let fails = 0;
const slug = (s) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 50);
/** Member-facing copy rules: no em dashes, no AI words, no placeholders leaking, Merlin's own voice. */
const COPY_RULES = [
  [/\u2014/, "an em dash"],
  [/\b(AI(?! GTM)|Claude|Clay|LLM|GPT)\b/, "an AI or tool word in member-facing text"],
  [/\b(undefined|NaN)\b|\[object Object\]/, "a placeholder leaking into the page"],
  [/\b(?:we|we'll|we've|We|We'll|We've|us)\b/, 'the "we" voice (Merlin speaks as Merlin)'],
  [/Write to Their|\bthem signs\b/, "a broken name in a sentence"],
];
const EMPTY_RE = /(Nothing (?:new|is due)[^.]*\.|No [a-z ]+ yet\.?|None yet\.?|None right now|0 companies showing [a-z ]+)/g;

class Run {
  constructor(persona, title, device, member) {
    Object.assign(this, { persona, title, device, member, token: member?.token ?? null });
    this.steps = [];
    this.taps = 0;
    this.t0 = Date.now();
    this.value = null;
    this.findings = { deadEnds: [], errors: [], copy: [], empty: [], promises: [], notes: [] };
    this.seen = new Set();
    this.shots = 0;
    this.done = false;
  }
  async open() {
    this.ctx = await browser.newContext({ ...VIEW[this.device], extraHTTPHeaders: { "x-forwarded-for": this.token ? ipOf(this.token) : freshIp() } });
    if (this.token) await this.ctx.addCookies([{ name: "rn_table", value: this.token, url: BASE }]);
    this.page = await this.ctx.newPage();
    this.page.on("pageerror", (e) => this.error(`page error: ${String(e.message).slice(0, 200)}`));
    this.page.on("console", (m) => {
      if (m.type() !== "error") return;
      const t = m.text();
      // A failed request is reported by the response listener (with its status); the browser's own line adds nothing.
      if (/Failed to load resource/.test(t)) return;
      this.error(`console error: ${t.slice(0, 200)}`);
    });
    this.page.on("response", (r) => {
      const u = r.url();
      if (!u.startsWith(BASE)) return;
      if (r.status() >= 500) this.error(`HTTP ${r.status()} ${u.replace(BASE, "")}`);
      else if (r.status() === 404 && /\/api\//.test(u)) this.error(`HTTP 404 ${u.replace(BASE, "")}`);
    });
    return this.page;
  }
  get secs() {
    return Math.round((Date.now() - this.t0) / 100) / 10;
  }
  step(what) {
    this.steps.push({ at: this.secs, taps: this.taps, what });
    console.log(`  ${this.persona}/${this.device} [${this.taps} taps, ${this.secs}s] ${what}`);
  }
  once(kind, key, entry) {
    if (this.seen.has(`${kind}:${key}`)) return;
    this.seen.add(`${kind}:${key}`);
    this.findings[kind].push(entry);
  }
  error(what) {
    this.once("errors", what, { what, step: this.steps.at(-1)?.what ?? "start" });
  }
  promise(what, detail) {
    this.once("promises", what, { what, ...(detail === undefined ? {} : { detail }) });
    console.log(`  ! broken promise: ${what}`);
  }
  note(what, detail) {
    this.once("notes", what, { what, ...(detail === undefined ? {} : { detail }) });
  }
  deadEnd(what, detail) {
    this.findings.deadEnds.push({ what, ...(detail === undefined ? {} : { detail: String(detail).slice(0, 300) }) });
    console.log(`  X dead end: ${what}`);
    throw new DeadEnd(what);
  }
  /** The moment the persona gets value: taps and seconds from their cold start. */
  valued(what) {
    if (this.value) return;
    this.value = { what, taps: this.taps, seconds: this.secs };
    this.step(`VALUE: ${what}`);
  }
  async shot(name) {
    const file = `${this.persona}-${this.device}-${String(++this.shots).padStart(2, "0")}-${slug(name)}.png`;
    await this.page.screenshot({ path: path.join(OUT, file), fullPage: false }).catch(() => {});
    return file;
  }
  /** Tap something the persona can see. Not there (or not tappable) within the wait: a dead end. */
  async tap(locator, what, { wait = 8000, optional = false, dbl = false } = {}) {
    const l = locator.filter({ visible: true }).first();
    const ok = await l.waitFor({ state: "visible", timeout: wait }).then(() => true, () => false);
    if (!ok) {
      if (optional) return false;
      await this.shot(`dead end ${what}`);
      this.deadEnd(`can't find "${what}" on ${this.where()}`);
    }
    await l.scrollIntoViewIfNeeded().catch(() => {});
    try {
      if (dbl) await l.dblclick({ timeout: 5000 });
      else await l.click({ timeout: 5000 });
    } catch (e) {
      // Shown but not tappable as it stands (it waits for a hover, or something covers it): a finding, then a forced tap.
      const forced = await l.hover({ timeout: 2000 }).then(() => l.click({ timeout: 3000 }), () => l.click({ force: true, timeout: 3000 })).then(() => true, () => false);
      if (!forced) {
        if (optional) return false;
        await this.shot(`dead end ${what}`);
        this.deadEnd(`"${what}" can't be tapped on ${this.where()}`, e.message.split("\n")[0]);
      }
      this.note(`"${what}" can't be tapped until the pointer hovers it (or something covers it) on ${this.device}`, e.message.split("\n").find((x) => /intercepts|not visible|outside/.test(x))?.trim().slice(0, 160));
    }
    this.taps++;
    this.step(`tap ${what}`);
    await this.page.waitForTimeout(500);
    return true;
  }
  async fill(locator, value, what) {
    const l = locator.filter({ visible: true }).first();
    if (!(await l.waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false))) {
      await this.shot(`dead end ${what}`);
      this.deadEnd(`can't find the field "${what}" on ${this.where()}`);
    }
    await l.fill(value);
    this.step(`type ${what}`);
  }
  where() {
    const u = new URL(this.page.url());
    return `${u.pathname}${u.search}`.slice(0, 80) || "/";
  }
  /** Go to a page the way a member does: the sidebar on desktop, the tab bar or More on a phone. */
  async nav(label, href) {
    const p = this.page;
    // The same page can carry its own filters in the link ("/?v=hiring&t=seats&f=-"): match the address's start.
    const sel = `a[href^="${href.replace(/&f=-$/, "")}"]`;
    const link = p.locator(sel).filter({ hasText: label });
    if (await link.filter({ visible: true }).count()) {
      await this.tap(link, `${label} (navigation)`);
    } else {
      const more = p.getByRole("button", { name: /^(More|Menu)$/ });
      if (await more.filter({ visible: true }).count()) {
        await this.tap(more, "More");
        await p.waitForTimeout(500);
        const inMore = p.locator(sel).filter({ hasText: label }).filter({ visible: true });
        if (await inMore.count()) await this.tap(inMore, `${label} (in More)`);
        else {
          this.note(`${label} is not in the phone's tab bar or More`, href);
          this.taps++;
          await p.goto(BASE + href);
        }
      } else {
        this.note(`${label} is not in the navigation on ${this.device}`, href);
        this.taps++;
        await p.goto(BASE + href);
      }
    }
    await settle(p);
  }
  /** Read what the persona sees: copy against the rules, empty states, sideways scroll. */
  async look(where) {
    const p = this.page;
    const text = await p.locator("main").first().innerText().catch(() => "");
    for (const line of text.split("\n").map((x) => x.trim()).filter(Boolean)) {
      // A proposal is the member's own document to their client: "we" there is theirs to write.
      // Set-up's "Build your ideal client" asks the member to connect their own Claude or ChatGPT (CLAUDE.md, Copy): the app's name is right there.
      const ownTool = /onboarding/i.test(where) && /\bClaude or ChatGPT\b/.test(line) && !/\bAI\b|\bLLM\b|\bClay\b/.test(line);
      for (const [re, why] of COPY_RULES) if (re.test(line) && !(/proposal/i.test(where) && /"we"/.test(why)) && !(ownTool && /AI or tool word/.test(why))) this.once("copy", `${why}|${line.slice(0, 120)}`, { where, why, line: line.slice(0, 200) });
      for (const m of line.matchAll(EMPTY_RE)) this.once("empty", m[1], { where, line: m[1] });
      if (this.device === "iphone" && /\bHover\b/.test(line)) this.once("copy", `hover|${line}`, { where, why: "says hover on a touch screen", line: line.slice(0, 200) });
    }
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => 0);
    if (wide > 2) this.once("copy", `overflow ${where}`, { where, why: `the page scrolls sideways by ${wide}px`, line: "" });
    return text;
  }
  async close() {
    await this.ctx?.close().catch(() => {});
  }
  /** The value score, 1 to 10, from what happened (the same rubric for every persona). */
  score(why) {
    const f = this.findings;
    let s = 10;
    if (!this.value) s -= 4;
    s -= Math.min(4, 1.5 * f.promises.length);
    s -= Math.min(2, 0.5 * f.empty.length);
    s -= Math.min(1.5, 0.25 * f.copy.length);
    s -= Math.min(2, 1 * f.errors.length);
    if (f.deadEnds.length) s -= 3;
    if (this.value && this.value.taps > (TARGET_TAPS[this.persona] ?? 10)) s -= 1;
    this.valueScore = Math.max(1, Math.min(10, Math.round(s)));
    this.why = why;
  }
  report() {
    return { persona: this.persona, title: this.title, device: this.device, completed: this.done, timeToFirstValue: this.value, taps: this.taps, seconds: this.secs, score: this.valueScore ?? null, why: this.why ?? null, steps: this.steps, findings: this.findings };
  }
}
/** Time-to-first-value targets in taps (docs/PASS-BAR.md); over the target costs a point. */
// The contributor's 11 (docs/PASS-BAR.md, was 10): a held seat with its rate is 9 choices only the member can make (the
// company, Ended, four date parts, how it was paid, who sees the rate, Add) plus opening the form (2); the function now
// starts as theirs, so 11 is the floor without guessing on their behalf.
const TARGET_TAPS = { 1: 14, 2: 10, 3: 5, 4: 6, 5: 11 };

async function persona(n, title, role, fn) {
  if (ONLY.length && !ONLY.includes(String(n))) return;
  for (const device of DEVICES) {
    const member = role ? memberOf(role, device) : null;
    const r = new Run(n, title, device, member);
    console.log(`\n== Persona ${n} on ${device}: ${title}`);
    try {
      await r.open();
      await fn(r, device);
      r.done = true;
    } catch (e) {
      if (!(e instanceof DeadEnd)) {
        await r.shot("crash").catch(() => {});
        r.findings.deadEnds.push({ what: `the walk stopped: ${String(e?.message ?? e).split("\n")[0].slice(0, 300)}` });
        console.log(`  X ${String(e?.stack ?? e).slice(0, 600)}`);
      }
    }
    if (!r.why) r.score(r.done ? "Reached value" : "Stopped before value");
    await r.close();
    const ok = r.done && !!r.value && !r.findings.deadEnds.length && !r.findings.errors.length;
    if (!ok) fails++;
    console.log(`${ok ? "ok  " : "FAIL"} persona ${n} ${device}: value ${r.value ? `in ${r.value.taps} taps, ${r.value.seconds}s` : "never reached"}, score ${r.valueScore}/10, ${r.findings.deadEnds.length} dead ends, ${r.findings.errors.length} errors, ${r.findings.promises.length} broken promises, ${r.findings.empty.length} empty states, ${r.findings.copy.length} copy`);
    results.push({ ok, ...r.report() });
  }
}

/* =====================================================================================
 * 1. New member, fractional CMO, no network data
 * ===================================================================================== */
const RUN_ID = Date.now().toString(36).slice(-5);
async function personaFree(r, device) {
  const p = r.page;
  // A. Cold: the homepage, the join form, the email link, onboarding.
  const email = `cmo.${device}.${RUN_ID}@example.com`;
  await p.goto(`${BASE}/`);
  await settle(p);
  r.step("lands on the homepage");
  await r.shot("homepage");
  await r.fill(p.getByLabel(/email/i), email, "email in the join form");
  await r.tap(p.locator(".mk-join button[type=submit]"), "the join button");
  await r.fill(p.getByLabel(/first and last/i), device === "iphone" ? "Quinn Coldbrook" : "Wren Coldwater", "name");
  await r.tap(p.getByRole("button", { name: /Email me my link/ }), "Email me my link");
  const mail = await until(() => mails.find((m) => JSON.stringify(m.to).includes(email)), 10_000);
  if (!mail) r.deadEnd("the join email never came", email);
  const link = /https?:\/\/[^\s"]+\?k=[A-Za-z0-9_-]+/.exec(mail.text ?? "")?.[0];
  if (!link) r.deadEnd("the join email has no link", mail.subject);
  r.step(`email "${mail.subject}" arrives`);
  r.taps++; // opening the link in the email
  await p.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
  await settle(p);
  r.step("opens the email link");
  await r.shot("onboarding start");
  await r.look("onboarding");
  await r.tap(p.getByRole("button", { name: /^Add your best fractional clients/ }), "Add your best fractional clients");
  await r.tap(p.getByRole("radio", { name: /^Marketing$/ }), "Marketing");
  const company1 = p.getByRole("combobox", { name: "Company 1" });
  await r.fill(company1, `Brightwave Studio ${RUN_ID}${device[0]}`, "a past client");
  // The company field takes what was typed on Enter (app/ui/CompanyField.tsx: never refused).
  await company1.press("Enter");
  await r.tap(p.getByRole("radio", { name: /^United States$/ }), "United States");
  await r.tap(p.getByRole("button", { name: /^Show me my matches$/ }), "Show me my matches");
  await p.waitForTimeout(1500);
  const setup = await r.look("onboarding: your setup");
  await r.shot("onboarding setup");
  // The preview's one line (app/onboard/audit.ts previewLines): "3 companies that fit are hiring for Marketing now. Crystal Ball
  // lists them today.", or "14 companies fit your ideal client. None is hiring a Marketing leader today." with the nearest set under it.
  const hiringSaid = /(\d+|1) compan(?:y|ies) that fits?(?: your ideal client)? (?:is|are) hiring/.exec(setup);
  const noneSaid = /None is hiring/.test(setup);
  const promised = { match: Number(/(\d+) companies fit/.exec(setup)?.[1] ?? NaN), hiring: hiringSaid ? Number(hiringSaid[1]) : noneSaid ? 0 : NaN };
  r.step(Number.isNaN(promised.hiring) ? "the setup's preview gives no hiring count" : `the setup promises ${promised.hiring} ${promised.hiring === 1 ? "company" : "companies"} hiring in the member's function${Number.isNaN(promised.match) ? "" : ` (${promised.match} fit)`}`);
  if (promised.hiring === 0 && !/Hiring now|outside your ideal client|first saved view/.test(setup)) r.promise("onboarding says none is hiring in the member's function but offers no nearest set");
  if (/trial starts when you confirm/i.test(setup)) r.note("a cold sign-up starts a 14-day Close trial at once, so Free is only reached when the trial ends");
  await r.tap(p.getByRole("button", { name: /^Looks right$/ }), "Looks right");
  await settle(p);
  await p.waitForTimeout(1500);
  const home = await r.look("Home, first visit");
  await r.shot("home first visit");
  r.step("Home after onboarding");
  const token = (await r.ctx.cookies()).find((c) => c.name === "rn_table")?.value;
  const radar = token ? (await req("GET", "/api/table?radar=1&range=auto", { token })).json : null;
  // The promise and the page come from one rule (lib/idealClient.ts dayOneCounts): Crystal Ball lists exactly that many open roles today.
  const roleRows = (radar?.rows ?? []).filter((x) => x.kinds?.includes("role")).length;
  if (promised.hiring > 0 && roleRows !== promised.hiring)
    r.promise(`onboarding says ${promised.hiring} companies are hiring in the member's function, then Crystal Ball lists ${roleRows} on day one`, { crystalRows: radar?.rows?.length ?? null, roleRows, home: /Nothing new this week/.test(home) ? "Home: Nothing new this week" : null });
  else if (!Number.isNaN(promised.hiring)) r.step(`Crystal Ball on day one lists ${roleRows} open ${roleRows === 1 ? "role" : "roles"} in the member's function, as promised`);
  // Changed (the daily loop, owner Dec 21, 2026): the minute onboarding ends, Home leads with the picks or the path, and from
  // the pipeline step on with who to target today (app/post/ui3/HomeLoop.tsx).
  const firstMove = (await p.locator("[data-day-picks], .fp-picks, .pk, [data-journey]").first().innerText({ timeout: 5000 }).catch(() => "")).replace(/\s+/g, " ").trim();
  const ranged = (radar?.rows ?? []).length;
  // With no move there is no card (owner, Dec 21, 2026): a broken promise only while Crystal Ball lists companies.
  if (!firstMove && ranged > 0) r.promise("Home doesn't lead with a first move after onboarding", { crystalRows: ranged });
  else if (!firstMove) r.step("No move today, so Home draws no pick");
  else if (/No company fits/.test(firstMove) && ranged > 0) r.promise(`Home says no company fits while Crystal Ball lists ${ranged}`, firstMove);
  else r.step(`Home leads with a first move: "${firstMove.slice(0, 160)}"`);
  // Find a target company and open it (the trial opens it in full, free).
  await r.nav("Companies", "/?p=table");
  await r.look("Companies");
  await r.shot("target companies");
  const openFree = p.getByRole("button", { name: /^Open .+ free$/ });
  const btnName = await openFree.filter({ visible: true }).first().getAttribute("aria-label").catch(() => null);
  const rowAt = await openFree.filter({ visible: true }).first().evaluate((el) => [...document.querySelectorAll("[data-row]")].indexOf(el.closest("[data-row]"))).catch(() => -1);
  await r.tap(openFree, "Open free on the best target");
  const coName = /^Open (.+) free$/.exec(btnName ?? "")?.[1];
  await p.waitForTimeout(1500);
  // Phase 3: the opened company keeps its row (no jump as the list sorts again) and is marked there (keepOpened.ts).
  const keptAt = await p.locator("[data-opened='1']").first().evaluate((el) => [...document.querySelectorAll("[data-row]")].indexOf(el)).catch(() => -1);
  if (rowAt >= 0 && keptAt !== rowAt) r.promise("the company just opened jumped from its row", { rowAt, keptAt });
  else if (rowAt >= 0) r.step(`the opened company kept its row (${rowAt + 1}) and is marked`);
  const opened = token ? (await today(token))?.me : null;
  if (!opened || (opened.companiesUnlocked ?? 0) < 1) r.deadEnd("Open free didn't open the company", opened?.companiesUnlocked);
  if (coName) await r.tap(p.getByRole("link", { name: new RegExp(coName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }), "the opened company");
  await settle(p);
  const rec = await r.look("the opened company");
  await r.shot("opened company");
  if (coName && !rec.includes(coName)) r.promise("the opened company's record doesn't show its name", coName);
  r.valued(`a target company opened in full (${coName ?? "named"}), with who decides and how to get in`);
  // Phase 3b: before importing anything, Warm Paths already shows ways in through fellow fractionals who held seats at
  // companies that fit (Warm.tsx, coIntel.ts beforeImportWays), with the import invitation below them.
  await r.nav(device === "iphone" ? "Paths" : "Warm Paths", "/?p=warm");
  await settle(p);
  await p.waitForTimeout(1200);
  const wtxt = await r.look("Warm Paths before any import");
  await r.shot("warm paths before import");
  const pastN = Number((await p.locator("[data-past-routes]").first().getAttribute("data-past-routes", { timeout: 3000 }).catch(() => null)) ?? 0);
  if (!pastN) r.promise("before any import, Warm Paths shows no way in, though Merlin knows past fractionals at companies that fit", wtxt.slice(0, 240));
  else {
    r.step(`Warm Paths before any import: ${pastN} ${pastN === 1 ? "way" : "ways"} in through past fractionals`);
    if (!/Connect your network/.test(wtxt)) r.promise("Warm Paths lists past fractionals but drops the import invitation");
  }

  // B. On Free (the trial over): open a company for 3 credits, add a fact for 1 back.
  await r.close();
  const free = new Run(1, r.title, device, memberOf("free", device));
  Object.assign(free, { steps: r.steps, findings: r.findings, seen: r.seen, shots: r.shots, t0: r.t0, taps: r.taps, value: r.value });
  r.free = free;
  await free.open();
  r.ctx = free.ctx;
  r.page = free.page;
  r.token = free.token;
  const q = free.page;
  free.step("--- later, on Free (the trial ended): back to Home");
  await q.goto(`${BASE}/`);
  await settle(q);
  const fhome = await free.look("Home on Free");
  await free.shot("home on free");
  // The eyebrows ("Free plan", "You're on Free") are set in capitals by CSS, and innerText reads them that way.
  if (!/\bFree\b|\byou.re on free\b|\bfree plan\b/i.test(fhome)) free.promise("Home on Free never says the member is on Free or what Free opens");
  // Phase 3: Free's banner says what is open today from the member's own numbers, with one button.
  await q.locator('[data-fold="free"] [data-fold-more]').click({ timeout: 4000 }).catch(() => {});
  const fbar = (await q.locator(".h-freeday").first().innerText({ timeout: 4000 }).catch(() => "")).replace(/\s+/g, " ").trim();
  const credNow = await creditsOf(free.token);
  if (!fbar) free.promise("Home on Free has no banner saying what is open today");
  else if (!fbar.includes(`${credNow} credit`)) free.promise("Free's banner doesn't show the member's own credits", { fbar, credNow });
  else free.step(`Free's banner: "${fbar.slice(0, 180)}"`);
  const before = await creditsOf(free.token);
  await free.nav("Companies", "/?p=table");
  // A locked company outside the ideal client opens through its confirm; one that fits it offers the pair on Free
  // (LockedPair.tsx: Open for 3 credits or Pro, the balance and the undo said before the spend). Since the data audit
  // (2026-12-12) Opportunities lists only companies that fit, so the pair is the usual way here; either must say the cost.
  const direct = await free.tap(q.getByRole("button", { name: /^Open for 3 credits: / }), "Open for 3 credits", { optional: true, wait: 4000 });
  if (direct) {
    const dlg = q.getByRole("dialog").filter({ hasText: /for 3 credits\?/ });
    const dtext = (await dlg.innerText({ timeout: 5000 }).catch(() => "")).replace(/\s+/g, " ");
    if (!/Open this company for 3 credits\?/.test(dtext) || !/\d+ credits? left after/.test(dtext)) free.promise("the confirm doesn't say what opening costs", dtext);
    await free.shot("spend 3 credits");
    await free.tap(dlg.getByRole("button", { name: /^(Open ·|Open for )/ }), "Open · 3 credits");
  } else {
    await free.tap(q.locator("main [data-co-act='open'] button").filter({ hasText: /^Open for 3 credits$/ }), "Open for 3 credits (the pair)");
    const pair = q.locator("[data-locked-pair]").first();
    const ptext = (await pair.innerText({ timeout: 5000 }).catch(() => "")).replace(/\s+/g, " ");
    if (!/Open for 3 credits/.test(ptext) || !/You have \d+ credits\. Undo/.test(ptext)) free.promise("the pair doesn't say what opening costs", ptext);
    await free.shot("spend 3 credits");
    await free.tap(pair.getByRole("button", { name: /^Open for 3 credits$/ }), "Open · 3 credits");
  }
  await q.waitForTimeout(1500);
  const afterOpen = await creditsOf(free.token);
  if (afterOpen !== before - 2) free.promise(`opening a company cost ${before - afterOpen} credits, not 2`, { before, afterOpen });
  free.step(`credits ${before} -> ${afterOpen}`);
  // The opened company's record, its Full record, and a fact it is missing.
  // The row just opened is marked there (data-opened, keepOpened.ts); the rows above it can be other locked companies.
  const marked = q.locator("main [data-opened='1'] a[href^='?c=']");
  const rows = (await marked.count()) ? marked : q.locator("main a[href^='?c=']");
  await free.tap(rows, "the company just opened");
  await settle(q);
  // One company page (layout audit 2026-12-07): the full record is under the rest, no tab to switch.
  await allFacts(q);
  await q.waitForTimeout(800);
  await free.look("Full record");
  await free.shot("full record");
  // A fact with a pick list (who owns it, customer size, business model): one tap to answer. Facts are shared, so
  // the first of them still missing here.
  const plusOne = q.locator(":is([data-co-fact=ownership], [data-co-fact=customerSize], [data-co-fact=businessModel]) button:not([data-fact-tap])");
  await free.tap(plusOne, "a missing fact (+1)");
  const pop = q.getByRole("dialog").filter({ visible: true }).last();
  const opt = pop.getByRole("option");
  if (!(await opt.filter({ visible: true }).count())) free.deadEnd("the missing fact opens nothing to pick");
  await free.tap(opt, "an answer");
  const done = pop.getByRole("button", { name: /^(Done|Save)$/ });
  if (await done.filter({ visible: true }).count()) await free.tap(done, "Done", { optional: true });
  const earned = await until(async () => {
    const c = await creditsOf(free.token);
    return c === afterOpen + 1 ? c : null;
  }, 6000);
  await free.shot("fact added");
  if (!earned) free.promise("adding a missing fact didn't earn the 1 credit it promised", { before: afterOpen, after: await creditsOf(free.token) });
  else free.step(`a fact added: credits ${afterOpen} -> ${earned}`);
  // The next day: Home again.
  await q.evaluate(() => localStorage.setItem("tp_last_visit", new Date(Date.now() - 86_400_000).toISOString()));
  await q.goto(`${BASE}/`);
  await settle(q);
  const back = await free.look("Home the next day");
  await free.shot("home next day");
  if (/Nothing (new|is due)/.test(back) && !/Open|pipeline|Crystal Ball/.test(back)) free.promise("back the next day, Home has no next move");
  Object.assign(r, { taps: free.taps, findings: free.findings });
  r.steps = free.steps;
  r.score(earned ? "Joining is quick and a target opens in full on the trial; on Free the spend and earn-back work, but Crystal Ball is empty on day one" : "The Free earn-back didn't land");
}

/* =====================================================================================
 * 2. Trial member, fractional CFO with a connections file
 * ===================================================================================== */
// The CFO knows the CEOs of two companies on file (one fits their ideal client), and someone Merlin doesn't have.
const KNOWS = { fit: 48, other: 42 };
function connectionsFile(device) {
  const dir = path.join(OUT, `li-${device}`);
  mkdirSync(dir, { recursive: true });
  const row = (k, since) => {
    const c = ceoOf(k);
    const [f, l] = c.name.split(" ");
    return `${f},${l},${c.linkedin},${c.email},${seedCo(k).name},CEO,${since}`;
  };
  const csv = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", row(KNOWS.fit, "02 Mar 2025"), row(KNOWS.other, "01 Mar 2024"), "Robin,Elsewhereqa,https://www.linkedin.com/in/qa-robin,robin@elsewhere.example,Nowhere Corp,Founder,03 Mar 2025"].join("\n");
  const file = path.join(dir, "Connections.csv");
  writeFileSync(file, csv);
  return file;
}
async function personaTrial(r, device) {
  const p = r.page;
  await p.goto(`${BASE}/`);
  await settle(p);
  await r.look("Home on the trial");
  await r.shot("home trial");
  r.step("Home on the trial");
  await r.nav("Warm Paths", "/?p=warm"); // My Network is part of Warm Paths (owner, 2026-12-11)
  await r.tap(p.getByRole("button", { name: /^Connect your network$/ }).first(), "Connect your network");
  await r.tap(p.getByRole("button", { name: /LinkedIn file/ }), "LinkedIn file");
  const chooser = p.waitForEvent("filechooser", { timeout: 8000 }).catch(() => null);
  await r.tap(p.getByRole("button", { name: /^Choose Connections\.csv$/ }), "Choose Connections.csv");
  const fc = await chooser;
  if (!fc) r.deadEnd("Choose Connections.csv opens no file picker");
  await fc.setFiles(connectionsFile(device));
  r.step("picks Connections.csv (3 people)");
  await p.waitForTimeout(3000);
  const said = (await p.locator("[role=dialog]:visible, main").last().innerText().catch(() => "")).replace(/\s+/g, " ");
  await r.shot("file read");
  const paths = (await req("GET", "/api/paths", { token: r.token })).json?.view;
  if ((paths?.linkedin?.rows ?? 0) !== 3) r.deadEnd("the connections file wasn't read", paths?.linkedin);
  r.step(`the file is read: ${paths.linkedin.rows} rows, ${paths.linkedin.matched} at companies on Merlin, ${paths.lockedWays ?? 0} ways in at locked companies`);
  if (/Nobody you know is on file yet/.test(said) && (paths.lockedWays ?? 0) > 0) r.promise("after the import: \"Nobody you know is on file yet\" while the file matched ways in at locked companies", said.slice(0, 300));
  await p.keyboard.press("Escape").catch(() => {});
  // Warm Paths: what it says now.
  await r.nav(device === "iphone" ? "Paths" : "Warm Paths", "/?p=warm");
  const warm = await r.look("Warm Paths after the import");
  await r.shot("warm paths after import");
  if (/Merlin doesn't know who you know yet/.test(warm)) r.promise("Warm Paths still asks to import contacts right after an import that matched", warm.slice(0, 200));
  else if (/warm paths? wait|locked compan/i.test(warm)) r.step("Warm Paths says the ways in wait at locked companies");
  // Which companies, described as the plan describes a locked company, and one action that opens them (free on the trial).
  const openWays = p.getByRole("button", { name: /^Open (it|all \d+) (free|· \d+ credits)$/ });
  if ((paths.lockedWays ?? 0) > 0 && !(await openWays.filter({ visible: true }).count())) r.promise("Warm Paths says ways in wait at locked companies but gives no way to open them");
  const ceos = [ceoOf(KNOWS.fit).name, ceoOf(KNOWS.other).name].map((x) => x.split(" ")[0]);
  if (await openWays.filter({ visible: true }).count()) {
    const c0w = await creditsOf(r.token);
    await r.tap(openWays, "Open the locked companies free (Warm Paths)");
    await p.waitForTimeout(2500);
    await settle(p);
    const after = await r.look("Warm Paths after opening");
    await r.shot("warm paths opened");
    if ((await creditsOf(r.token)) < c0w) r.promise("opening the warm-path companies on the trial spent credits");
    if (ceos.some((f) => after.includes(f))) r.valued("an opened company shows the CEO they know, a direct way in");
  }
  let knownOnPage = !!r.value;
  // Not opened from Warm Paths: the CFO finds the company by name and opens it (free on the trial).
  if (!r.value) {
    const name = seedCo(KNOWS.fit).name;
    const search = p.getByRole("combobox", { name: /Search companies/ });
    if (!(await search.filter({ visible: true }).count())) await r.tap(p.getByRole("button", { name: /^Search$/ }), "Search");
    await r.fill(p.getByRole("combobox", { name: /Search companies/ }), name, "the company's name in search");
    await p.waitForTimeout(1500);
    const hit = p.getByRole("option", { name: new RegExp(name) });
    if (await hit.filter({ visible: true }).count()) await r.tap(hit, "the company in the results");
    else {
      await p.keyboard.press("Enter");
      r.taps++;
      r.step("Enter in search");
    }
    await settle(p);
    await p.waitForTimeout(1000);
    let rec = await r.look("the company found by name");
    await r.shot("company from search");
    // Owner decision 2026-12-10 (lib/paths/opens.ts): the CEO in the member's file is on Merlin's record at this company, so
    // the warm path has opened it already: no Unlock button, no credit, none of the trial's opens. The page shows it
    // open right after the import (the table is read again when the file changes, app/Root.tsx), and the server agrees.
    const see = p.getByRole("button", { name: /^(Open|Unlock) (free|· \d+ credits?)/ });
    const me0 = (await today(r.token))?.me;
    const warmOpen = !(await see.filter({ visible: true }).count()) && !/Opens with the company/.test(rec);
    if (!warmOpen) r.deadEnd("a company the member's file opens (its CEO is on Merlin's record there) still shows locked after the import");
    const asked = await act(r.token, { type: "unlock", entity: "company", id: co(KNOWS.fit).id, field: "identity" });
    const me1 = (await today(r.token))?.me;
    if (asked.status !== 400 || !/Nothing here is locked/.test(asked.json?.error ?? "")) r.deadEnd("the server still holds the company locked while the page shows it open", `${asked.status} ${asked.json?.error ?? asked.json?.message ?? ""}`);
    if (me1?.credits !== me0?.credits || me1?.proOpens?.left !== me0?.proOpens?.left || me1?.proOpens?.left !== me1?.proOpens?.of) r.promise("a company opened by a warm path cost a credit or one of the trial's opens", { credits: [me0?.credits, me1?.credits], opens: [me0?.proOpens, me1?.proOpens] });
    r.step("the company is open through the warm path: no tap, no credit, none of the trial's opens");
    if (await see.filter({ visible: true }).count()) await r.tap(see, "Unlock");
    else if (/Opens with the company/.test(rec)) {
      r.promise("a company found by its name on the trial shows named but locked, with no Open button on its page");
      // One company page (layout audit 2026-12-07): the full record is under the rest, no tab.
      await allFacts(p);
    }
    await p.waitForTimeout(800);
    const c0 = await creditsOf(r.token);
    const gate = p.getByRole("button", { name: /^Open company free/ });
    const all = p.getByRole("button", { name: /^Open all \d+/ });
    const allLabel = (await all.filter({ visible: true }).count()) ? (await all.filter({ visible: true }).first().innerText().catch(() => "")).replace(/\s+/g, " ") : "";
    // The trial opens a company in full for 0 credits (lib/table.ts): Open all's estimate says so too (display.ts openAllCost).
    if (/\d+ credits?/.test(allLabel) && !/email|phone/i.test(allLabel)) r.promise(`on the trial (a company opens in full for 0 credits) the record offers "${allLabel}"`);
    if (await gate.filter({ visible: true }).count()) await r.tap(gate, "Open free (the trial)");
    else if (await all.filter({ visible: true }).count()) {
      r.promise(`the trial's found company has no Open free, only "${allLabel}"`);
      await r.tap(all, allLabel);
      const conf = p.getByRole("button", { name: /^(Open|Unlock|Spend|Yes)/ }).filter({ hasNotText: /Open all/ });
      if (await conf.filter({ visible: true }).count()) await r.tap(conf, "confirm");
    }
    await p.waitForTimeout(1500);
    const c1 = await creditsOf(r.token);
    if (c1 < c0) r.promise(`opening a company on the trial spent ${c0 - c1} credits`);
    const intel = p.getByRole("tab", { name: /^Intelligence$/ });
    if (await intel.filter({ visible: true }).count()) await r.tap(intel, "Intelligence");
    await settle(p);
    const ceo = ceoOf(KNOWS.fit).name;
    const way = (await req("GET", `/api/paths?way=${co(KNOWS.fit).id}`, { token: r.token })).json?.way;
    rec = await r.look("the company opened");
    await r.shot("company with warm path");
    knownOnPage = rec.includes(ceo.split(" ")[0]);
    if (!knownOnPage) r.promise("the opened company doesn't show the CEO the member knows", { ceo: "(made-up CEO)", routes: way?.routes?.map((x) => x.type) });
    else r.valued("an opened company shows the CEO they know, a direct way in");
  }
  // Draft a note: nothing goes without a tap. Drafted where value was reached (Warm Paths, or the company page), it goes to the
  // CEO's address from the member's own connections file: To filled in, and Open in Gmail with it (app/post/recipient.ts).
  const draftedOn = (await p.locator("[data-people]").filter({ visible: true }).count()) ? "the company page" : "Warm Paths";
  const sentBefore = gmailSent.length;
  const outBefore = ((await req("GET", "/api/send", { token: r.token })).json?.view?.items ?? []).length;
  // The company page's header (owner 2026-12-11) leads with Add to targets until the company is in the member's targets,
  // and keeps Draft a note in its More menu: open it there when the page's main button is not a note.
  const mainNote = p.getByRole("button", { name: /^(Draft a note|Write a note|Draft a note to .+|Write to .+|Draft the note|Start with a direct note|Reconnect|Discuss opportunity|Request an intro|Ask .+|Message .+)$/ });
  if (!(await mainNote.count()) && (await p.locator(".cv-more").count())) {
    await p.locator(".cv-more").first().click();
    await r.tap(p.getByRole("menuitem", { name: /^(Draft|Write) a note/ }), "Draft a note (the company's More menu)");
  } else await r.tap(mainNote, "Draft a note (the page's main button)");
  await p.waitForTimeout(1200);
  const sheet = p.locator("[role=dialog]:visible").last();
  const draft = (await sheet.innerText().catch(() => "")).replace(/\s+/g, " ");
  await r.shot("drafted note");
  if (!draft) r.deadEnd("Draft a note opens nothing");
  r.step(`the note: ${draft.length} characters`);
  const ceoEmail = String(ceoOf(KNOWS.fit).email ?? "").toLowerCase();
  if (/No (address|email) on file/i.test(draft)) r.deadEnd(`the note drafted on ${draftedOn} says no email on file for a CEO whose email is in the member's own file`);
  const noteGmail = (await sheet.locator('a[href^="https://mail.google.com/"]').first().getAttribute("href").catch(() => null)) ?? "";
  const noteTo = noteGmail ? new URL(noteGmail).searchParams.get("to") ?? "" : "";
  // Both companies she knows can fit now that related industries meet (SaaS meets Cybersecurity, owner beta 2026-12-03), so
  // the page may lead with either. The note must go to the CEO of the company it is for, from her own file: either one.
  const ceoEmails = [KNOWS.fit, KNOWS.other].map((k) => String(ceoOf(k).email ?? "").toLowerCase()).filter(Boolean);
  if (ceoEmail && !ceoEmails.includes(noteTo.toLowerCase())) r.deadEnd(`the note drafted on ${draftedOn} has no Open in Gmail to the CEO's own address`, { to: noteTo ? "(another address)" : "(none)" });
  else if (ceoEmail) r.step(`the note drafted on ${draftedOn}: To is the CEO's address from the member's own file, and Open in Gmail carries it`);
  if (/It's been a little while|been a while/i.test(draft)) r.promise('the note to someone the member never wrote to opens "It\'s been a little while"');
  for (const [re, why] of COPY_RULES) if (re.test(draft)) r.once("copy", `${why}|note`, { where: "drafted note", why, line: draft.match(re)?.[0] ?? "" });
  await sleep(2500);
  const outAfter = ((await req("GET", "/api/send", { token: r.token })).json?.view?.items ?? []).length;
  if (gmailSent.length !== sentBefore || outAfter !== outBefore) r.promise("a note left (or was queued) without the member tapping Send", { gmail: gmailSent.length - sentBefore, queued: outAfter - outBefore });
  else r.step("nothing sent or queued without a tap");
  const sendBtn = sheet.getByRole("button", { name: /^(Approve|Send|Approve and send|Open in Gmail|Copy)/ });
  if (!(await sendBtn.count())) r.note("the drafted note has no send or copy button in view");
  await p.keyboard.press("Escape").catch(() => {});
  // Closing the sheet steps back in the page's history (Back closes a sheet): let that land before leaving.
  await p.waitForTimeout(800);
  // The person view (owner request, branch people): the CEO's name in People to target opens who they are, how long, why
  // they matter, and "You have their email" (their own file), with Open in Gmail carrying To, the subject and the note.
  if (knownOnPage) await personView(r, p, ceoOf(KNOWS.fit).name, co(KNOWS.fit)?.id ?? null, true);
  // The next day: Home.
  await p.evaluate(() => localStorage.setItem("tp_last_visit", new Date(Date.now() - 86_400_000).toISOString()));
  await p.goto(`${BASE}/`).catch(async () => (await p.waitForTimeout(800), p.goto(`${BASE}/`)));
  await settle(p);
  const back = await r.look("Home the next day");
  await r.shot("home next day");
  if (!/warm/i.test(back)) r.note("Home the next day doesn't mention the warm path found yesterday");
  // Phase 3: a first note that went out is marked once, from the member's own pipeline (lib/milestones.ts).
  const firsts = (await p.locator(".h-firsts").first().innerText({ timeout: 2000 }).catch(() => "")).replace(/\s+/g, " ").trim();
  if (firsts) r.step(`Home marks a first: "${firsts.slice(0, 120)}"`);
  r.score(knownOnPage ? "The file is read on the device and the company shows who they know, but the import says nothing useful until the member already knows which company to open" : "The import matched but the member can't see who they know");
}

/**
 * Tap a name in the company page's People to target and read the person view: What they do, How long (a start date on file,
 * else "Start date not on file"), Why they matter, and the email as one of three states ("You have their email", or for the
 * member's own copy "In your own contacts" or "In your Google contacts"; "Merlin has their email"; "Not on Merlin yet"). Open in Gmail only with the email on file, and then with to, su and body; otherwise the view
 * says "No email on file for <first name>".
 */
async function personView(r, p, name, companyId, mustHave = false) {
  const first = name.split(" ")[0];
  // Value reached on Warm Paths: open the company itself, where People to target is.
  if (!(await p.locator("[data-people]").filter({ visible: true }).count()) && companyId) {
    await p.goto(`${BASE}/?c=${companyId}`);
    await settle(p);
    await p.locator("[data-people]").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  }
  const btn = p.locator("[data-people] .m-person", { hasText: first }).filter({ visible: true }).first();
  if (!(await btn.count())) return r.note(`People to target doesn't list ${first} on the opened company`);
  await r.tap(btn, `${first}'s name in People to target`);
  await p.waitForTimeout(700);
  const card = p.locator(".pc[role=dialog]:visible").last();
  const txt = (await card.innerText().catch(() => "")).replace(/\s+/g, " ");
  await r.shot("person view");
  if (!txt) return r.deadEnd(`${first}'s name in People to target opens nothing`);
  if (!/What they do/i.test(txt) || !/How long/i.test(txt) || !/Why they matter/i.test(txt)) r.promise("the person view doesn't say what they do, how long, and why they matter", txt.slice(0, 300));
  if (!/(Since [A-Z][a-z]{2} \d{4}|Start date not on file)/.test(txt)) r.promise("the person view has no tenure line", txt.slice(0, 300));
  // The email's state comes first on the card. The member's own copy says where it came from ("In your own contacts",
  // "In your Google contacts", personModel.ts contactHead): theirs, the same as "You have their email".
  const state = /You have their email|In your own contacts|In your Google contacts|Merlin has their email|Opens with the company|No email yet/.exec(txt)?.[0] ?? null;
  const have = !!state && /You have their email|In your own contacts|In your Google contacts/.test(state);
  if (!state) r.promise("the person view gives no contact state for the email", txt.slice(0, 300));
  if (mustHave && !have) r.deadEnd(`${first}'s email is in the member's own file, but the person view says "${state ?? "nothing"}"`);
  if (mustHave && !(await card.locator("a[data-gmail]").count())) r.deadEnd(`${first}'s person view has no Open in Gmail though their email is in the member's own file`);
  else r.step(`${first}'s person view: ${state}`);
  const gm = card.locator("a[data-gmail]");
  if (await gm.count()) {
    const href = (await gm.first().getAttribute("href")) ?? "";
    const u = new URL(href);
    if (!u.searchParams.get("to") || !u.searchParams.get("su") || !u.searchParams.get("body")) r.promise("Open in Gmail without To, the subject and the note", href.slice(0, 120));
    if (!have) r.promise("Open in Gmail shown without their email on file");
    else r.step("Open in Gmail carries To, the subject and the note");
  } else if (have) r.promise("their email is on file but the person view has no Open in Gmail");
  else if (!new RegExp(`No email yet for ${first}`).test(txt)) r.promise(`no email on file and the person view doesn't say "No email on file for ${first}"`);
  await p.keyboard.press("Escape").catch(() => {});
  await p.waitForTimeout(500);
}

/* =====================================================================================
 * 3. Pro member, RevOps, back after a week
 * ===================================================================================== */
const NEW_ROLES = { desktop: [60, 84], iphone: [0, 48] };
const scanRole = (n, k, fn, title) => ({ key: `persona:${n}`, company: seedCo(k).name, domain: `qaco${k}.example`, title, function: fn, type: "Fractional", url: `https://jobs.example/persona/${n}`, source: "persona-board", postedAt: null, rate: "$140/hr", hoursPerWeek: 15 });
async function personaPro(r, device) {
  const p = r.page;
  // Before the week away (setup, not counted): a saved view of SaaS companies hiring RevOps, with its alert on; a deal.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ipOf(r.token) } });
    await ctx.addCookies([{ name: "rn_table", value: r.token, url: BASE }]);
    const s = await ctx.newPage();
    await s.goto(`${BASE}/?t=seats&v=hiring&f=industry:SaaS`);
    await settle(s);
    await s.getByRole("button", { name: "Save as alert" }).first().click({ timeout: 8000 });
    await s.getByRole("complementary", { name: "Saved view and alert" }).getByRole("button", { name: /Save as alert/ }).click({ timeout: 8000 });
    await s.waitForTimeout(1500);
    await ctx.close();
  }
  const view = ((await today(r.token))?.me?.savedViews ?? [])[0];
  if (!view?.alert?.on) throw new Error(`setup: the saved view with an alert wasn't made (${JSON.stringify(view)?.slice(0, 200)})`);
  const dealK = device === "iphone" ? 36 : 24;
  await act(r.token, { type: "pipeline.deal", companyId: co(dealK).id, value: "7000", pitch: TITLE.RevOps });
  // While away: two RevOps roles open at SaaS companies (the scan), which the view's alert catches.
  const [k1, k2] = NEW_ROLES[device];
  const sc = await req("POST", "/api/table/scan", { body: { roles: [scanRole(`${device}-1`, k1, "RevOps", "Fractional Head of RevOps"), scanRole(`${device}-2`, k2, "RevOps", "Fractional RevOps Lead")], sources: [{ source: "persona-board", fetched: 2, matched: 2 }] }, headers: { "x-cron-secret": CRON } });
  if (sc.status !== 200) throw new Error(`setup: the scan answered ${sc.status}`);
  const inbox = await until(async () => ((await req("GET", "/api/table?inbox=1", { token: r.token })).json?.items ?? []).find((x) => x.alert === `list:${view.id}`), 8000);
  // Back after a week: this browser last visited 8 days ago.
  await p.evaluate(() => 0).catch(() => {});
  await r.ctx.addInitScript((at) => {
    if (!sessionStorage.getItem("persona_back")) {
      sessionStorage.setItem("persona_back", "1");
      localStorage.setItem("tp_last_visit", at);
    }
  }, new Date(Date.now() - 8 * DAY).toISOString());
  r.t0 = Date.now();
  await p.goto(`${BASE}/`);
  await settle(p);
  await p.waitForTimeout(1500);
  const home = await r.look("Home after a week away");
  await r.shot("home after a week");
  r.step("Home after a week away");
  const since = p.getByRole("navigation", { name: "Since your last visit" });
  const sinceText = (await since.count()) ? (await since.first().innerText().catch(() => "")).replace(/\s+/g, " ") : "";
  const newCos = [k1, k2].filter((k) => home.includes(seedCo(k).name)).length;
  if (sinceText) r.step(`Home: "${sinceText.slice(0, 120)}"`);
  else r.note("Home has no since-your-last-visit strip after a week away", newCos ? `the new roles show in the day's picks (${newCos} of 2)` : null);
  if (!sinceText && !newCos) r.promise("Home doesn't say what changed since the last visit a week ago");
  else if (newCos) r.step(`Home names ${newCos} of the 2 companies whose RevOps roles opened while away`);
  const head = /(\w+) compan(?:y|ies) may need you soon/i.exec(home)?.[0];
  if (head && /Nothing new this week/.test(home)) r.promise(`Home's heading says "${head}" while its Crystal Ball card says "Nothing new this week"`);
  if (!inbox) r.promise("the saved view's alert didn't fire for the new matching roles");
  // The bell: the saved view's alert, then its company.
  await r.tap(p.getByRole("button", { name: /^Notifications/ }), "the bell");
  await p.waitForTimeout(800);
  await r.shot("the bell");
  const bellLine = p.locator("[role=dialog]:visible, [role=menu]:visible, .nt-panel:visible, aside:visible").getByText(/new open roles?/).first();
  if (await bellLine.count()) {
    await r.tap(bellLine, "the saved view's alert");
    await settle(p);
    await p.waitForTimeout(800);
    const rec = await r.look("the alert's company");
    await r.shot("alert company");
    if (/Fractional (Head of RevOps|RevOps Lead)/.test(rec) || rec.includes(seedCo(k1).name) || rec.includes(seedCo(k2).name)) r.valued("the saved view's alert lands on a new RevOps role at a SaaS company");
    else r.promise("the alert opens a page without the new role", rec.slice(0, 200));
  } else r.promise("the bell has no line for the saved view's alert", inbox?.line ?? null);
  // Open roles: Hiring now.
  await r.nav("Hiring now", "/?v=hiring&t=seats&f=-");
  await p.waitForTimeout(800);
  const hiring = await r.look("Hiring now");
  await r.shot("hiring now");
  if (![k1, k2].some((k) => hiring.includes(seedCo(k).name))) r.promise("Hiring now doesn't list the RevOps roles that opened this week");
  else r.valued("Hiring now lists the new RevOps roles");
  // A pipeline move.
  await r.nav("Pipeline", "/?p=pipeline");
  await r.look("Pipeline");
  await r.tap(p.getByRole("button", { name: new RegExp(`Move ${seedCo(dealK).name} to another stage`) }), "the deal's stage menu");
  await r.tap(p.getByRole("menuitem", { name: /^Move to Sent$/ }), "Move to Sent");
  await p.waitForTimeout(1200);
  const deal = ((await req("GET", "/api/table?pipeline=1", { token: r.token })).json?.entries ?? []).find((e) => e.company === co(dealK).id);
  await r.shot("pipeline moved");
  if (deal?.stage !== "sent") r.promise("Move to Sent didn't move the deal", deal?.stage);
  else r.step("the deal is at Sent");
  r.score(r.value ? "Coming back after a week, the saved view's alert and Hiring now show exactly the new roles, and a deal moves in two taps" : "The week's changes weren't surfaced");
}

/* =====================================================================================
 * 4. Close member: a proposal from a deal, Send for signature up to the email, the Evidence Bank
 * ===================================================================================== */
const PROPOSAL_FILL = {
  "Signer name": "Sawyer Callowayqa",
  "Pains (4-6, each with a fact)": "The forecast is a guess every month.\nDeals stall after the first call.\nNobody owns the pipeline review.\nReps discount to close.",
  "Governing law (state)": "Connecticut",
};
async function personaClose(r, device) {
  const p = r.page;
  const K = device === "iphone" ? 39 : 27;
  await act(r.token, { type: "pipeline.deal", companyId: co(K).id, value: "9000", pitch: TITLE.Sales });
  r.t0 = Date.now();
  await p.goto(`${BASE}/`);
  await settle(p);
  await r.look("Home on Close");
  r.step("Home on Close");
  await r.nav("Pipeline", "/?p=pipeline");
  await r.tap(p.locator("main").getByText(seedCo(K).name, { exact: true }), "the deal");
  // Proposals is coming soon unless RN_PROPOSALS=on (lib/soon.ts, production's default): the deal leads to the member's own
  // contract instead, sent for signature from Contracts. With RN_PROPOSALS=on the walk drafts the proposal from the deal.
  let enabled = false;
  if (!PROPOSALS_ON && !CONTRACTS_ON) {
    // Both held back: the deal offers no paper, and Contracts is its Coming soon page, where asking for the beta works.
    await p.waitForTimeout(800);
    if (await p.getByRole("button", { name: /Send your contract|Start a proposal/ }).filter({ visible: true }).count()) r.promise("the deal still offers a proposal or a contract while both are coming soon");
    await r.nav("Contracts", "/?p=contracts");
    await settle(p);
    await r.look("Contracts, coming soon");
    await r.shot("contracts coming soon");
    const ask = p.locator("main [data-soon-ask]");
    if (!(await ask.count()) && !(await p.locator("main [data-soon-on-list]").count())) r.deadEnd("Contracts didn't open its Coming soon page", p.url());
    else {
      if (await ask.count()) await r.tap(ask, "Request beta access");
      enabled = await p.locator("main [data-soon-on-list]").waitFor({ timeout: 8000 }).then(() => true, () => false);
      if (!enabled) r.promise("Request beta access didn't say the member is on the list");
      else r.valued("on the beta list for Contracts, in one tap");
    }
  } else if (!PROPOSALS_ON) {
    await r.tap(p.getByRole("button", { name: /Send your contract/ }), "Send your contract");
    await settle(p);
    await p.waitForTimeout(1200);
    await r.look("Contracts, from the deal");
    await r.shot("contracts from the deal");
    if (!/p=contracts/.test(p.url())) r.deadEnd("Send your contract from the deal didn't open Contracts", p.url());
    await r.tap(p.locator("main").getByRole("button", { name: /^Send for signature$/ }), "Send for signature");
    await p.waitForTimeout(1200);
    const flow = (await p.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ");
    await r.shot("contract send flow");
    enabled = /PDF|Drop|Choose a file|Word/i.test(flow);
    if (!enabled) r.promise("Send for signature on Contracts opened nothing to drop the contract into", flow.slice(0, 200));
    else r.valued("the deal leads straight to sending your own contract for signature");
  } else {
    await r.tap(p.getByRole("button", { name: /Start a proposal/ }), "Start a proposal");
    await r.tap(p.locator("main").getByRole("button", { name: new RegExp(seedCo(K).name) }), "the deal's company");
    await p.waitForURL(/pr=/, { timeout: 10_000 }).catch(() => {});
    await settle(p);
    await p.waitForTimeout(1500);
    const draft = await r.look("the proposal draft");
    await r.shot("proposal draft");
    const prId = /pr=([\w-]+)/.exec(p.url())?.[1];
    if (!prId) r.deadEnd("Start a proposal from the deal opened no proposal");
    if (!/9,000/.test(draft)) r.promise("the deal's $9,000 a month isn't in the proposal");
    r.valued("a proposal drafted from the deal, with its value");
    // Fill what is missing, from the blanks it lists.
    for (let i = 0; i < 6; i++) {
      const chips = p.locator("main").getByRole("button").filter({ hasText: /^(Signer name|Pains( \(4-6, each with a fact\))?|Hours per month or days per week|Governing law( \(state\))?)$/ });
      if (!(await chips.filter({ visible: true }).count())) break;
      // A chip names the part without its sub-fields ("Pains"); the field keeps its full label.
      const chipText = (await chips.filter({ visible: true }).first().innerText()).trim();
      const label = Object.keys(PROPOSAL_FILL).find((k) => k === chipText || k.startsWith(`${chipText} (`)) ?? chipText;
      await r.tap(chips, `the blank "${chipText}"`);
      if (/^Hours/.test(label)) {
        // Desktop: the rate panel's day chips. A phone: the blank's own field in its section.
        const days = p.getByRole("button", { name: /^2 days\s*a week/ });
        if (await days.filter({ visible: true }).count()) await r.tap(days, "2 days a week");
        else {
          await r.fill(p.locator("main").getByLabel(label, { exact: true }), "2 days a week", label);
          await r.tap(p.locator("main").getByRole("button", { name: /^Done$/ }), "Done");
        }
        await p.waitForTimeout(1200);
        continue;
      }
      const focused = await p.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? ""));
      if (!focused) r.note("tapping a blank opens its section but doesn't put the cursor in the blank's field");
      await r.fill(p.locator("main").getByLabel(label, { exact: true }), PROPOSAL_FILL[label], label);
      await r.tap(p.locator("main").getByRole("button", { name: /^Done$/ }), "Done");
      await p.waitForTimeout(1200);
    }
    await r.shot("proposal filled");
    // Send for signature, up to the moment before an email goes.
    await r.tap(p.getByRole("button", { name: /^Send for signature$/ }), "Send for signature");
    const sheet = p.getByRole("dialog").filter({ hasText: /Send for signature/ });
    const s0 = (await sheet.innerText().catch(() => "")).replace(/\s+/g, " ");
    if (/\bthem signs\b/.test(s0)) r.promise('the send sheet reads "them signs first" before a name is typed');
    await r.fill(sheet.getByLabel("Their name"), "Sawyer Callowayqa", "the signer's name");
    await r.fill(sheet.getByLabel("Their email"), `signer.${device}@example.com`, "the signer's email");
    await r.fill(sheet.getByLabel("Their title"), "CEO", "the signer's title");
    await p.waitForTimeout(800);
    const s1 = (await sheet.innerText()).replace(/\s+/g, " ");
    await r.shot("send sheet ready");
    const blanks = /Fill the (\d+) blanks? first[^.]*\./.exec(s1)?.[0];
    if (blanks) r.promise(`the send sheet still blocks on blanks after they were filled: "${blanks}"`);
    const sendBtn = sheet.getByRole("button", { name: /^Send$/ });
    enabled = await sendBtn.isEnabled().catch(() => false);
    if (!enabled) r.promise("Send stays off with the signer and every blank filled");
    else r.step("Send is ready; nothing has gone yet");
    if (mails.some((m) => JSON.stringify(m.to).includes(`signer.${device}@example.com`))) r.promise("an email went to the signer before Send was tapped");
    await r.tap(sheet.getByRole("button", { name: /^Not yet$/ }), "Not yet (stop before any email)");
  }
  // The Evidence Bank: a case study in four steps.
  await r.nav("Evidence Bank", "/?p=evidence");
  await r.look("Evidence Bank");
  await r.shot("evidence bank");
  const main = p.locator("main");
  const answers = ["The forecast was a guess every month and deals stalled after the first call.", "Weekly pipeline reviews, a new stage model and one forecast call a week.", "The forecast landed within 5% two quarters running.", "The CEO, who signed the work."];
  for (let i = 0; i < 6; i++) {
    const company = main.getByLabel("Company name");
    if (i === 0 && (await company.filter({ visible: true }).count())) await r.fill(company, seedCo(K).name, "the client");
    const empties = main.locator("textarea:visible");
    for (let j = 0; j < (await empties.count()); j++) if (!(await empties.nth(j).inputValue())) await empties.nth(j).fill(answers[Math.min(i, answers.length - 1)]);
    const next = main.getByRole("button", { name: /^Next/ });
    if (await next.filter({ visible: true }).count()) {
      await r.tap(next, `Next (step ${i + 1})`);
      continue;
    }
    const finish = main.getByRole("button", { name: /^(Save it|Save the case|Finish|Done|Mark it ready|Save$)/ });
    if (await finish.filter({ visible: true }).count()) await r.tap(finish, "finish the case study");
    break;
  }
  await p.waitForTimeout(1200);
  const ev = (await req("GET", "/api/evidence", { token: r.token })).json;
  const cases = ev?.cases ?? ev?.view?.cases ?? [];
  await r.look("Evidence Bank after a case");
  await r.shot("evidence saved");
  if (!cases.length) r.promise("the case study wasn't saved");
  else r.step(`case studies on file: ${cases.length} (${cases.map((c) => c.status).join(", ")})`);
  if (!PROPOSALS_ON && !CONTRACTS_ON) r.score(enabled ? "Contracts is coming soon: one tap puts the member on its beta list; the Evidence Bank takes four short steps" : "The beta list can't be joined");
  else if (PROPOSALS_ON) r.score(enabled ? "A proposal from the deal is drafted with its value in one tap and is ready to send in minutes; the Evidence Bank takes four short steps" : "The proposal can't be sent");
  else r.score(enabled ? "The deal opens the contract's send flow in two taps; the Evidence Bank takes four short steps" : "The contract can't be sent from the deal");
}

/* =====================================================================================
 * 5. Contributor: a seat and a rate, a confirmed fact, credits earned, the benchmark floor
 * ===================================================================================== */
async function personaContrib(r, device) {
  const p = r.page;
  const K = device === "iphone" ? 56 : 44;
  const start = await creditsOf(r.token);
  await p.goto(`${BASE}/`);
  await settle(p);
  await r.look("Home on Free");
  r.step(`Home on Free, ${start} credits`);
  const addKnow = p.getByRole("button", { name: /^Earn credits$/ });
  if (await addKnow.filter({ visible: true }).count()) {
    await r.tap(addKnow, "Add what you know");
    await r.tap(p.getByRole("button", { name: /^A seat you held/ }), "A seat you held");
  } else {
    r.promise(`"Add what you know" (how a member earns) isn't in the top bar, the tab bar, More or the account menu on ${device}`);
    await r.tap(p.getByRole("button", { name: /^Add your seats$/ }), "Add your seats (Home)");
    await settle(p);
    await r.tap(p.getByRole("button", { name: /^Add a seat with all its details$/ }), "Add a seat with all its details");
    const tabSeat = p.getByRole("tab", { name: /^A seat you held$/ }).or(p.getByRole("button", { name: /^A seat you held/ }));
    if (await tabSeat.filter({ visible: true }).count()) await r.tap(tabSeat, "A seat you held");
  }
  await r.fill(p.getByLabel("Company name or website"), seedCo(K).name, "the client's full name");
  await p.waitForTimeout(1500);
  await r.tap(p.getByText(/^Found by its exact name/), "the company found");
  const dlg = p.locator(".tp-modal-wrap:visible, [role=dialog]:visible").last();
  const form = (await dlg.innerText()).replace(/\s+/g, " ");
  if (/Members spend 1 credit to see your name/.test(form)) r.promise('the seat form says "Members spend 1 credit to see your name", but who held a seat is free to see once a company is open');
  // A seat they held starts in their own function (their profile's): a tap only when it isn't already picked.
  const mkt = dlg.getByRole("radio", { name: /^Marketing$/ });
  if ((await mkt.first().getAttribute("aria-checked").catch(() => null)) === "true") r.step("the seat starts in Marketing, their function");
  else await r.tap(mkt, "Marketing");
  await r.fill(dlg.getByLabel("Your title"), "Fractional CMO", "title");
  await r.tap(dlg.getByRole("radio", { name: /^Ended$/ }), "Ended");
  await dlg.getByLabel("Start, month").selectOption({ label: "Mar" });
  await dlg.getByLabel("Start, year").selectOption({ label: "2025" });
  await dlg.getByLabel("End, month").selectOption({ label: "Sep" }).catch(() => {});
  await dlg.getByLabel("End, year").selectOption({ label: "2025" }).catch(() => {});
  r.taps += 4;
  r.step("start and end months");
  await r.tap(dlg.getByRole("radio", { name: /^Monthly retainer$/ }), "Monthly retainer");
  await r.fill(dlg.getByLabel("Rate"), "$9,000", "rate");
  await r.fill(dlg.getByLabel("Hours a week"), "15", "hours a week");
  const seeIt = dlg.getByRole("radio", { name: /^Members who unlock it/ });
  if (await seeIt.filter({ visible: true }).count()) await r.tap(seeIt, "who can see the rate: members who unlock it");
  await r.shot("seat form");
  await r.tap(dlg.getByRole("button", { name: /^Add this seat$/ }), "Add this seat");
  await p.waitForTimeout(2000);
  const earnedText = (await dlg.innerText().catch(() => "")).replace(/\s+/g, " ");
  await r.shot("seat earned");
  const afterSeat = await creditsOf(r.token);
  r.step(`credits ${start} -> ${afterSeat}`);
  const me = (await today(r.token))?.me;
  if (afterSeat > start) r.valued(`a seat added earns ${afterSeat - start} credits at once`);
  else if ((me?.pending ?? 0) > 0 || /wait|confirm/i.test(earnedText)) r.note("the seat's credits wait for a confirmation", earnedText.slice(0, 200));
  else r.promise("adding a seat with a rate earned nothing and says nothing about why", earnedText.slice(0, 200));
  const doneBtn = p.getByRole("button", { name: /^Done \(Esc\)$|^Close$/ });
  if (await doneBtn.filter({ visible: true }).count()) await r.tap(doneBtn, "Done");
  else await p.keyboard.press("Escape").catch(() => {});
  await p.waitForTimeout(500);
  // A rate for the benchmarks, in a group below its floor (Sales): no figure shows for it.
  await r.nav("Rate benchmarks", "/?p=rates");
  const bench0 = (await req("GET", "/api/table", { token: r.token })).json?.benchmarks;
  const rates = await r.look("Rate benchmarks");
  await r.shot("rate benchmarks");
  const shown = (bench0?.rows ?? []).filter((x) => x.monthly?.median != null || x.hourly?.median != null);
  const under = shown.filter((x) => [x.monthly, x.hourly].some((st) => st?.median != null && st.n < st.min));
  if (under.length) r.promise("a benchmark figure shows below its floor", under.map((x) => x.function ?? x.key));
  else r.step(`every figure shown meets its floor (${shown.length} shown)`);
  const below = /No figure yet: ([^.]+)\./.exec(rates)?.[1];
  if (!below) r.note("the page doesn't say which groups are below the floor");
  const salesRow = () => (bench0?.rows ?? []).find((x) => /Sales/.test(x.function ?? x.key ?? ""));
  const form2 = p.locator("main").getByRole("button", { name: /^Share privately$/ });
  if (!(await form2.filter({ visible: true }).count())) await r.tap(p.getByRole("button", { name: /^Add your rate$/ }), "Add your rate");
  await p.locator("main").getByLabel("Function").last().selectOption({ label: "Sales" }).catch(() => {});
  r.taps++;
  await r.tap(p.locator("main").getByRole("radio", { name: /^Monthly retainer$/ }), "Monthly retainer");
  await r.fill(p.locator("main").getByLabel("Rate", { exact: true }), "$11,000", "a rate");
  const c0 = await creditsOf(r.token);
  await r.tap(form2, "Share privately");
  await p.waitForTimeout(1500);
  const c1 = await creditsOf(r.token);
  if (c1 !== c0 + 1) r.promise("sharing a rate didn't earn the 1 credit it says", { before: c0, after: c1 });
  const bench1 = (await req("GET", "/api/table", { token: r.token })).json?.benchmarks;
  const s1 = (bench1?.rows ?? []).find((x) => /Sales/.test(x.function ?? x.key ?? ""));
  if (s1?.monthly?.median != null && s1.monthly.n < s1.monthly.min) r.promise("one shared rate made a figure show below the floor", s1.monthly);
  else r.step(`Sales still shows no figure below its floor (${s1?.monthly?.n ?? salesRow()?.monthly?.n ?? "?"} of ${s1?.monthly?.min ?? "?"})`);
  await r.shot("rate shared");
  // Confirm a fact on the company they now hold a seat at.
  await p.goto(`${BASE}/?c=${co(K).id}`);
  r.taps++;
  await settle(p);
  // One company page (layout audit 2026-12-07): the full record is under the rest, no Full record tab to tap.
  await allFacts(p);
  await p.waitForTimeout(800);
  await r.look("Full record");
  const c2 = await creditsOf(r.token);
  // Desktop: the row's ⋯ menu ("Industry: confirm or report"); a phone: the row itself ("Industry, E-Commerce. Open to confirm or report it.").
  await r.tap(p.getByRole("button", { name: /^Industry: .+ Open to confirm, fix or report it\.$/ }), "Industry: confirm or report");
  const confirmSays = (await p.getByRole("menuitem", { name: /^(Confirm|This is right)/ }).or(p.getByRole("button", { name: /^(Confirm|This is right)/ })).filter({ visible: true }).first().innerText().catch(() => "")).replace(/\s+/g, " ");
  await r.tap(p.getByRole("menuitem", { name: /^(Confirm|This is right)/ }).or(p.getByRole("button", { name: /^(Confirm|This is right)/ })), "Confirm (This is right)");
  await p.waitForTimeout(1500);
  const c3 = await creditsOf(r.token);
  await r.shot("fact confirmed");
  r.step(`confirming a fact: credits ${c2} -> ${c3}`);
  if (c3 === c2) {
    if (/no credit/i.test(confirmSays)) r.step(`the confirm said "${confirmSays}" before the tap, and earned nothing`);
    else r.promise("confirming a fact from Merlin's own records earns nothing, and the confirm menu doesn't say so before the tap", confirmSays);
  }
  // Credits earned, as the member sees them.
  await r.tap(p.getByRole("button", { name: /credits?.*Show where they came from/ }), "the credits pill");
  await p.waitForTimeout(1000);
  const pop = await p.locator("[role=dialog]:visible, [role=menu]:visible, .tp-pop:visible").last().innerText().catch(() => "");
  await r.shot("credits earned");
  if (!/earn|added|\+\d/i.test(pop)) r.note("the credits pill doesn't show what was earned today", pop.slice(0, 200));
  const end = await creditsOf(r.token);
  r.step(`credits from ${start} to ${end} in this visit`);
  if (end <= start) r.promise("a contributor who added a seat, a rate and a confirmation ends with no more credits than they started with", { start, end });
  r.score(end > start ? "Adding a seat, a rate and a confirmation pays at once and the benchmark floors hold; the seat form is long" : "Contributions didn't pay");
}

/* =====================================================================================
 * Run them, write the findings
 * ===================================================================================== */
const n0 = await loadCompanies();
if (n0 < 90) {
  console.error(`FAIL setup: the Pro member sees ${n0} companies, expected the made-up seed's 96`);
  process.exit(1);
}
await persona(1, "New member, fractional CMO, no network data", null, personaFree);
await persona(2, "Trial member, fractional CFO with a connections file", "trial", personaTrial);
await persona(3, "Pro member, RevOps, back after a week", "pro", personaPro);
await persona(4, "Close member: proposal, signature, Evidence Bank", "close", personaClose);
await persona(5, "Contributor: seats, rates, confirmations", "contrib", personaContrib);
await browser.close();
mock.close();

const summary = results.map((x) => ({ persona: x.persona, device: x.device, ok: x.ok, score: x.score, ttfv: x.timeToFirstValue, deadEnds: x.findings.deadEnds.length, errors: x.findings.errors.length, promises: x.findings.promises.length, empty: x.findings.empty.length, copy: x.findings.copy.length }));
writeFileSync(path.join(OUT, "findings.json"), JSON.stringify({ at: new Date().toISOString(), base: BASE, summary, personas: results }, null, 2));
console.log(`\nfindings: ${path.join(OUT, "findings.json")}`);
console.log(`screenshots: ${OUT}`);
const passed = results.filter((x) => x.ok).length;
console.log(`${passed} of ${results.length} persona walks reached value with no dead end or error${fails ? `, ${fails} failed` : ""}`);
process.exit(fails ? 1 : 0);
