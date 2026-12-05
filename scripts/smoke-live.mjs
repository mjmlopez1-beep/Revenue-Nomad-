#!/usr/bin/env node
/**
 * Live smoke after a deploy (docs/smoke-live.md, .github/workflows/smoke.yml): read-only checks of
 * https://merlin.revenuenomad.com, signed in as the one test account the owner allows.
 *
 *   MERLIN_SMOKE_SESSION=<the test account's rn_table cookie> node scripts/smoke-live.mjs
 *
 * Env:
 *   MERLIN_SMOKE_SESSION   the test account's session: the value of its rn_table cookie (its personal sign-in
 *                          token). Missing: the public checks run and the member checks are skipped, with a
 *                          clear message, and the run passes.
 *   MERLIN_SMOKE_URL       another address to check (default https://merlin.revenuenomad.com), e.g. a local
 *                          server on a made-up seed.
 *   MERLIN_SMOKE_COMPANY   a company id to open (?c=); without it the first company the home page links is used.
 *   MERLIN_SMOKE_MAX_MS    a page slower than this fails (default 10000). Over 3000 is listed as slow.
 *
 * Read-only, on purpose and by construction:
 *   - only GET pages and GET requests; nothing is clicked, typed or submitted;
 *   - in the browser every request that is not GET or HEAD is stopped before it leaves (so a page that would
 *     save something on load can't: no credit is spent, nothing is sent, nothing is written). Each stopped
 *     request is listed. A stopped request is never a failure by itself;
 *   - it never asks Merlin to find a company by name (that counts toward a daily limit) and never opens a
 *     link that acts (/api/go, unsubscribe, sign-in links).
 * Fails on: a 5xx anywhere on the site, a console error or uncaught page error, the session not signing in,
 * a page slower than MERLIN_SMOKE_MAX_MS, /api/logo serving no image.
 * Exit 0 when everything passed (or the member checks were skipped), 1 otherwise. Writes a table to
 * $GITHUB_STEP_SUMMARY when it is set. Never prints the session.
 */
import { createRequire } from "module";
import { execSync } from "child_process";
import { appendFileSync } from "fs";
import path from "path";

const BASE = (process.env.MERLIN_SMOKE_URL || "https://merlin.revenuenomad.com").replace(/\/+$/, "");
const RAW_SESSION = (process.env.MERLIN_SMOKE_SESSION || "").trim();
const MAX_MS = Number(process.env.MERLIN_SMOKE_MAX_MS) || 10_000;
const SLOW_MS = 3_000;
const COOKIE = "rn_table";
const origin = new URL(BASE).origin;
/** The session goes only to the live site, or to a server on this machine (a made-up seed). Anywhere else it is never sent. */
const SESSION_OK = origin === "https://merlin.revenuenomad.com" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
const SESSION = SESSION_OK ? RAW_SESSION : "";
if (RAW_SESSION && !SESSION_OK) console.log(`The session is only sent to https://merlin.revenuenomad.com (or localhost), not ${origin}: the member checks are skipped.`);

const rows = [];
let failed = 0;
const notes = [];
function result(name, ok, detail = "", ms = null) {
  if (!ok) failed++;
  rows.push({ name, ok, detail, ms });
  console.log(`${ok ? "  ok  " : "FAIL  "} ${name}${ms !== null ? ` (${ms} ms${ms > SLOW_MS ? ", slow" : ""})` : ""}${detail ? `\n        ${detail}` : ""}`);
}
const note = (t) => (notes.push(t), console.log(`  note  ${t}`));

/** A GET with a time limit; the session's cookie only when asked. */
async function get(p, { signed = false, timeout = 30_000 } = {}) {
  const t = Date.now();
  const res = await fetch(`${BASE}${p}`, { method: "GET", redirect: "manual", headers: { "user-agent": "merlin-smoke/1", ...(signed ? { cookie: `${COOKIE}=${SESSION}` } : {}) }, signal: AbortSignal.timeout(timeout) });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get("content-type") || "", body, ms: Date.now() - t };
}

function playwright() {
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    try {
      return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    } catch {
      return null;
    }
  }
}

/* ---------- 1. Public: no session needed ---------- */
console.log(`\nMerlin live smoke: ${origin}\n\n1. Public pages`);
for (const [name, p, want] of [
  ["Health (/api/health)", "/api/health", (r) => r.status === 200 && /"ok":\s*true/.test(r.body.toString())],
  ["Landing page (/)", "/", (r) => r.status === 200 && /<html/i.test(r.body.toString())],
  ["Connector page (/connector)", "/connector", (r) => r.status === 200],
  ["Privacy (/privacy)", "/privacy", (r) => r.status === 200],
  ["A service icon (/api/logo/svc/google)", "/api/logo/svc/google", (r) => r.status === 200 ? /^image\//.test(r.type) : r.status === 204],
]) {
  try {
    const r = await get(p);
    result(name, want(r) && r.status < 500 && r.ms <= MAX_MS, `${r.status} ${r.type.split(";")[0]}${r.ms > MAX_MS ? `, slower than ${MAX_MS} ms` : ""}`, r.ms);
  } catch (e) {
    result(name, false, String(e?.message || e));
  }
}

const pw = playwright();
if (!pw) note("Playwright isn't installed here, so the browser checks are skipped (npm i -g playwright@1.63.0 && playwright install chromium).");

/**
 * Open one page in a browser with nothing but GET and HEAD allowed, and say what went wrong:
 * 5xx answers, console errors, page errors, and how long it took.
 */
async function openPage(ctx, name, p, { member }) {
  const page = await ctx.newPage();
  const errors = [];
  const fives = [];
  const blocked = [];
  const logos = new Set();
  let signedOut = false;
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(`page error: ${String(e?.message || e).slice(0, 300)}`));
  page.on("response", (r) => {
    const u = r.url();
    if (!u.startsWith(origin)) return;
    if (r.status() >= 500) fives.push(`${r.status()} ${u.slice(origin.length)}`);
    if (member && r.status() === 401 && u.includes("/api/table")) signedOut = true;
    if (u.includes("/api/logo/") && !u.includes("/api/logo/svc/")) logos.add(u.slice(origin.length));
  });
  await page.route("**/*", (route) => {
    const r = route.request();
    if (r.method() === "GET" || r.method() === "HEAD") return route.continue();
    blocked.push(`${r.method()} ${r.url().startsWith(origin) ? r.url().slice(origin.length) : r.url()}`);
    return route.abort("blockedbyclient");
  });
  const t = Date.now();
  let status = 0;
  try {
    const res = await page.goto(`${BASE}${p}`, { waitUntil: "load", timeout: Math.max(MAX_MS * 2, 30_000) });
    status = res?.status() ?? 0;
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  } catch (e) {
    errors.push(`did not load: ${String(e?.message || e).slice(0, 200)}`);
  }
  const ms = Date.now() - t;
  // A request this check stopped shows in the console as a failed load; that is the guard working, not the page failing.
  const real = blocked.length ? errors.filter((x) => !/ERR_BLOCKED_BY_CLIENT|Failed to load resource|Failed to fetch/i.test(x)) : errors;
  const companyHref = member ? await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).find((h) => /(^|[?&])c=[^&]+/.test(h || "") && !/\/api\//.test(h || "")) || null).catch(() => null) : null;
  const imgs = await page.evaluate(() => [...document.querySelectorAll("img[src*='/api/logo/']")].map((i) => i.getAttribute("src"))).catch(() => []);
  for (const s of imgs) if (s && !s.includes("/api/logo/svc/")) logos.add(s.startsWith("http") ? new URL(s).pathname + new URL(s).search : s);
  const problems = [
    status >= 500 ? `the page answered ${status}` : "",
    fives.length ? `5xx: ${fives.slice(0, 5).join(", ")}` : "",
    signedOut ? "the session was refused (401): it expired or was signed out" : "",
    real.length ? `console errors: ${real.slice(0, 5).join(" | ")}` : "",
    ms > MAX_MS ? `slower than ${MAX_MS} ms` : "",
  ].filter(Boolean);
  result(name, problems.length === 0, problems.join("; ") || (blocked.length ? `stopped ${blocked.length} write${blocked.length === 1 ? "" : "s"} it tried on load: ${blocked.slice(0, 3).join(", ")}` : ""), ms);
  await page.close();
  return { companyHref, logos: [...logos] };
}

if (pw) {
  const browser = await pw.chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: "Mozilla/5.0 merlin-smoke/1" });
    await openPage(ctx, "Landing page in a browser, signed out", "/", { member: false });
    await ctx.close();
  } finally {
    if (!SESSION) await browser.close();
  }

  if (SESSION) {
    /* ---------- 2. Signed in as the test account ---------- */
    console.log("\n2. Signed in as the test account (read-only)");
    let me = null;
    /** Company ids the member's Today names (Crystal Ball, today's moves), for the record and the logos. */
    let companyIds = [];
    try {
      const r = await get("/api/table?today=1", { signed: true });
      let j = null;
      try {
        j = JSON.parse(r.body.toString());
      } catch {}
      me = j && j.today && j.today.me ? j.today.me : j && j.me ? j.me : j;
      companyIds = [...new Set([...r.body.toString().matchAll(/"(c_[A-Za-z0-9_-]{6,40})"/g)].map((m) => m[1]))];
      result("The session signs in (GET /api/table?today=1)", r.status === 200 && !!j, r.status === 401 ? "401: the session expired or was signed out. Make a new one (docs/smoke-live.md) and update MERLIN_SMOKE_SESSION." : `${r.status}`, r.ms);
      if (r.status !== 200) me = null;
    } catch (e) {
      result("The session signs in (GET /api/table?today=1)", false, String(e?.message || e));
    }

    if (me) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: "Mozilla/5.0 merlin-smoke/1" });
      await ctx.addCookies([{ name: COOKIE, value: SESSION, url: origin, httpOnly: true, secure: origin.startsWith("https:"), sameSite: "Lax" }]);
      const logos = new Set();
      const home = await openPage(ctx, "Home (/)", "/", { member: true });
      home.logos.forEach((l) => logos.add(l));
      for (const [name, p] of [
        ["Connections (Settings)", "/?p=settings&sec=connections"],
        ["Warm Paths", "/?p=warm"],
        ["My Network", "/?p=network"],
      ]) (await openPage(ctx, name, p, { member: true })).logos.forEach((l) => logos.add(l));
      const pick = process.env.MERLIN_SMOKE_COMPANY || companyIds[0] || null;
      const company = pick ? `/?c=${encodeURIComponent(pick)}` : home.companyHref ? (home.companyHref.startsWith("/") ? home.companyHref : `/${home.companyHref.replace(/^\.?\//, "")}`) : null;
      if (company) (await openPage(ctx, "A company record", company, { member: true })).logos.forEach((l) => logos.add(l));
      else result("A company record", false, "Today names no company, the home page links none and MERLIN_SMOKE_COMPANY is not set");
      for (const id of companyIds.slice(0, 12)) logos.add(`/api/logo/${encodeURIComponent(id)}`);
      await ctx.close();

      /* /api/logo serves an image: the first company logo that has one (a company with no logo answers 204). */
      let served = null;
      const tried = [];
      for (const l of [...logos].slice(0, 16)) {
        try {
          const r = await get(l, { signed: true });
          tried.push(`${r.status}`);
          if (r.status >= 500) {
            result(`/api/logo (${l})`, false, `${r.status}`);
            break;
          }
          if (r.status === 200 && /^image\//.test(r.type) && r.body.length > 0) {
            served = { l, r };
            break;
          }
        } catch (e) {
          tried.push(String(e?.message || e).slice(0, 60));
        }
      }
      result("/api/logo serves a company logo as an image", !!served, served ? `${served.r.type.split(";")[0]}, ${served.r.body.length} bytes` : logos.size ? `no image among ${tried.length} tried (${tried.join(", ")}; 204 is a company with no logo)` : "no company logo on the pages opened", served ? served.r.ms : null);
    }
  } else {
    console.log("\n2. Signed in as the test account");
    note("SKIPPED: MERLIN_SMOKE_SESSION is not set, so only the public pages were checked. docs/smoke-live.md says how the owner makes the test account's session and where to paste it.");
  }
  await browser.close().catch(() => {});
} else if (!SESSION) {
  note("SKIPPED: MERLIN_SMOKE_SESSION is not set. docs/smoke-live.md says how to add it.");
}

/* ---------- The summary ---------- */
const times = rows.filter((r) => r.ms !== null);
console.log(`\n${failed ? "FAILED" : "PASSED"}: ${rows.length - failed} passed, ${failed} failed${times.length ? `, slowest ${Math.max(...times.map((r) => r.ms))} ms` : ""}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const md = [
    `## Merlin live smoke: ${failed ? "failed" : "passed"}`,
    "",
    `${origin}, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Read-only: GET only, every write stopped in the browser.`,
    "",
    "| Check | Result | Time | Detail |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.name} | ${r.ok ? "ok" : "**FAIL**"} | ${r.ms !== null ? `${r.ms} ms${r.ms > SLOW_MS ? " (slow)" : ""}` : ""} | ${String(r.detail).replace(/\|/g, "/").slice(0, 300)} |`),
    ...(notes.length ? ["", ...notes.map((n) => `> ${n}`)] : []),
    "",
  ].join("\n");
  try {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  } catch {}
}
process.exit(failed ? 1 : 0);
