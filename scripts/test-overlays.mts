/**
 * Every overlay, in a real browser (owner QA audit 2026-12-10: UX-1, UX-3, UX-16). An overlay is anything that opens
 * over or beside the page and is closed again: a dialog, a drawer, a side panel, a popover, a menu.
 *
 * It walks every page in the signed-in navigation, the gear's pages and a few states behind them (a company page, a
 * proposal in its editor, a workflow in its editor) at 1350 by 896, presses every kind of button once, and for each
 * one that opens an overlay checks:
 *
 *   1. the overlay is on the one overlay system (app/post/ui.tsx useLayer marks its root with data-layer);
 *   2. focus is inside it once it is open;
 *   3. while it is modal, Tab never reaches the page behind it;
 *   4. Escape closes it (one press for each overlay open on top of another);
 *   5. focus is back on the button that opened it, when that button is still on the page.
 *
 * Then the ones the audit named, by name: Find's "Add a company by its website", "Saved searches" and "All filters"
 * panels (Escape, and closed when Find's tab changes), the Seats side panels, the deal drawer's focus, and Escape in
 * the proposal editor, which closes a menu and never leaves the editor.
 *
 *   BASE=http://localhost:PORT SEED_FILE=<the made-up seed> npx tsx scripts/test-overlays.mts
 *
 * The server runs on the journey's made-up seed and state, as scripts/test-bar.mts does. Nothing is saved, sent or
 * spent: every request that is not a read is answered here with an error the page shows as "try again", except the
 * reads the app makes by POST (READ_POSTS). Optional: OV_ONLY=<regex> walks only matching pages, OV_JSON=<file>
 * writes the inventory (every overlay found, the page, the button and what it is built on).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SEED_FILE = process.env.SEED_FILE || "";
const ONLY = process.env.OV_ONLY ? new RegExp(process.env.OV_ONLY) : null;
/** At most this long on one page. */
const PAGE_MS = Number(process.env.OV_PAGE_MS || 75000);
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 2400)}`}`);
};

/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

/** The gear's and the account menu's pages, besides the sidebar's links. */
const MENU_PAGES = ["/?p=settings", "/?p=credits", "/?p=billing", "/?p=notifications", "/?p=integrations", "/?p=agent", "/?p=alerts", "/?p=fractionals"];
/** Reads the app makes by POST: they go through. Every other POST, PUT, PATCH and DELETE is refused here. */
const READ_POSTS = /"op":"(list|get|signature_get|kit|templates|preview|read|open|load|state|view)"|\/api\/(ask|find|search|paths|logo)\b/;
/** An overlay on screen: the shared system's mark, and the roles an overlay built by hand would carry. */
const OVERLAY = "[data-layer], [role=dialog], [role=alertdialog], [role=menu]";
/** Buttons that are not openers and are never pressed: they leave the page, or they are the shell's own switches. */
const SKIP = /^(sign out|sign out on other devices|collapse the sidebar|expand the sidebar|try the new design|back to the old design|download backup|print|download pdf)$/i;

/** In the page: the overlays open now, each with a stable mark. */
const OPEN = `(() => {
  const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
  let n = window.__ovn || 0;
  const out = [];
  for (const e of document.querySelectorAll(${JSON.stringify(OVERLAY)})) {
    if (!vis(e)) continue;
    if (!e.dataset.ovMark) e.dataset.ovMark = String(++n);
    out.push({ mark: e.dataset.ovMark, layer: e.getAttribute("data-layer"), role: e.getAttribute("role"), modal: e.getAttribute("aria-modal") === "true", label: (e.getAttribute("aria-label") || (e.querySelector("h1,h2,h3,strong") || {}).innerText || "").trim().replace(/\\s+/g, " ").slice(0, 50), cls: String(e.className && e.className.baseVal === undefined ? e.className : "").split(/\\s+/).slice(0, 3).join(".") });
  }
  window.__ovn = n;
  return out;
})()`;

/** In the page: every kind of button once, marked so it can be pressed. */
const CANDIDATES = `(() => {
  const vis = (e) => { if (!e.getClientRects().length) return false; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.visibility !== "hidden" && s.pointerEvents !== "none" && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0; };
  const seen = new Set();
  const out = [];
  let n = 0;
  for (const e of document.querySelectorAll("button, [role=button], summary, [aria-haspopup], [data-deal]")) {
    if (!vis(e) || e.disabled || e.closest(${JSON.stringify(OVERLAY)}) || e.closest("a[href]")) continue;
    const label = (e.getAttribute("aria-label") || e.innerText || e.getAttribute("title") || "").trim().replace(/\\s+/g, " ").slice(0, 60);
    const cls = String(e.className && e.className.baseVal === undefined ? e.className : "").split(/\\s+/).filter((c) => c && !/^(on|is-|active|open|sel|cur)/.test(c)).slice(0, 3).join(".");
    // One of each kind: the same class and the same words with names and numbers taken out.
    const key = cls + "|" + (e.closest("tr, li, article, [role=row], .m-card") ? label.replace(/[0-9]+/g, "#").replace(/ (for|at|to|of|from) .*/i, "") : label.replace(/[0-9]+/g, "#"));
    if (seen.has(key)) continue;
    seen.add(key);
    e.dataset.ovBtn = String(++n);
    out.push({ id: String(n), label, cls });
  }
  return out;
})()`;

const INSIDE = (mark: string) => `(() => { const o = document.querySelector('[data-ov-mark="${mark}"]'); const a = document.activeElement; return !!o && !!a && a !== document.body && o.contains(a); })()`;
const GONE = (mark: string) => `(() => { const o = document.querySelector('[data-ov-mark="${mark}"]'); return !o || !o.getClientRects().length || getComputedStyle(o).visibility === "hidden" || !o.matches(${JSON.stringify(OVERLAY)}); })()`;

type Found = { page: string; button: string; overlay: string; layer: string | null; role: string | null; modal: boolean };

async function main() {
  if (!BASE || !SEED_FILE) {
    console.log("SKIP: set BASE and SEED_FILE (the made-up seed)");
    return;
  }
  const seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
  if (!seed.members.every((x: any) => /@example\.com$/.test(x.email))) throw new Error("refusing to run: the seed is not the made-up one");
  const token = seed.members[63].token; // the journey's Close trial member (the audit's plan)
  const pw = await playwright();
  const br = await pw.chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1350, height: 896 }, deviceScaleFactor: 1 });
  await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
  // Nothing is saved, sent or spent, and nothing leaves this machine.
  await ctx.route("**/*", (route: any) => {
    const r = route.request();
    if (!r.url().startsWith(BASE)) return route.abort();
    if (r.method() === "GET" || r.method() === "HEAD") return route.continue();
    if (READ_POSTS.test(r.url() + " " + (r.postData() || ""))) return route.continue();
    return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The overlay check saves nothing." }) });
  });
  const pg = await ctx.newPage();
  pg.on("dialog", (d: any) => d.dismiss().catch(() => {}));
  const load = async (p: string) => {
    await pg.goto(`${BASE}${p}`, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
    await pg.waitForTimeout(700);
  };

  await load("/");
  const nav: string[] = await pg.evaluate(`[...document.querySelectorAll(".m-nav a[href]")].map((a) => a.getAttribute("href")).filter((h) => h && h.startsWith("/") && !h.startsWith("//"))`);
  check("the navigation lists its pages", nav.length >= 15, nav.length);
  // States behind the pages: a company page from Target Companies.
  let pages = [...new Set(["/", ...nav, ...MENU_PAGES])];
  await load("/?p=table");
  const co: string | null = await pg.evaluate(`(document.querySelector('a[href*="c="], a[href*="/c/"]') || { getAttribute: () => null }).getAttribute("href")`);
  if (co) pages.push(co.startsWith("?") ? `/${co}` : co);
  // Settings: each of its sections is a page of its own.
  await load("/?p=settings");
  const secs: string[] = await pg.evaluate(`[...document.querySelectorAll('main a[href*="sec="], main nav a[href]')].map((a) => a.getAttribute("href")).filter((h) => h && (h.startsWith("/") || h.startsWith("?")) && !h.startsWith("//")).map((h) => (h.startsWith("?") ? "/" + h : h))`);
  pages.push(...secs);
  pages = [...new Set(pages)];
  if (ONLY) pages = pages.filter((p) => ONLY.test(p));

  const found: Found[] = [];
  const bad: Record<string, string[]> = { system: [], focus: [], trap: [], escape: [], back: [] };
  const kinds = new Set<string>();

  /** One opener: press it, and when an overlay opens, check it and close it. Returns false when the page has to be loaded again. */
  const press = async (p: string, c: { id: string; label: string; cls: string }): Promise<boolean> => {
    const before: any[] = await pg.evaluate(OPEN);
    const was = new Set(before.map((o) => o.mark));
    const url = pg.url();
    const btn = pg.locator(`[data-ov-btn="${c.id}"]`).first();
    if (!(await btn.count()) || !(await btn.isVisible().catch(() => false))) return true;
    await btn.scrollIntoViewIfNeeded({ timeout: 600 }).catch(() => {});
    try {
      await btn.click({ timeout: 900 });
    } catch {
      return true; // covered by something else: not a button a member can press now
    }
    await pg.waitForTimeout(380);
    const now: any[] = await pg.evaluate(OPEN);
    const opened = now.filter((o) => !was.has(o.mark));
    if (!opened.length) {
      if (pg.url() !== url) return false;
      return true;
    }
    // The press went to another page, and a side panel that page shows from the start came with it: not an overlay this button opened.
    if (pg.url() !== url && opened.every((o) => o.layer === "free")) return false;
    const top = opened[opened.length - 1];
    const what = `${p} "${c.label}" -> ${top.role || top.layer || "overlay"} "${top.label}" (${top.cls})`;
    found.push({ page: p, button: c.label, overlay: `${top.label} (${top.cls})`, layer: top.layer, role: top.role, modal: top.modal });
    const kind = `${top.cls}|${top.label.replace(/[0-9]+/g, "#")}`;
    const first = !kinds.has(kind);
    kinds.add(kind);
    // 1. On the one system.
    if (!opened.some((o) => o.layer)) bad.system.push(what);
    // 2. Focus inside.
    let inside = false;
    for (let i = 0; i < 6 && !inside; i++) {
      inside = await pg.evaluate(`(() => { const a = document.activeElement; return !!a && a !== document.body && !!a.closest(${JSON.stringify(OVERLAY)}); })()`);
      if (!inside) await pg.waitForTimeout(120);
    }
    if (!inside) bad.focus.push(what);
    // 3. Modal: Tab stays inside (each kind of overlay once; a menu closes on Tab instead).
    if (first && top.modal) {
      let out = "";
      for (let i = 0; i < 14 && !out; i++) {
        await pg.keyboard.press(i % 5 === 4 ? "Shift+Tab" : "Tab");
        const ok: boolean = await pg.evaluate(`(() => { const a = document.activeElement; return !!a && !!a.closest(${JSON.stringify(OVERLAY)}); })()`);
        if (!ok) out = await pg.evaluate(`(() => { const a = document.activeElement; return a ? a.tagName + "." + String(a.className).slice(0, 40) : "nothing"; })()`);
      }
      if (out) bad.trap.push(`${what}: Tab reached ${out}`);
    }
    // 4. Escape closes it: one press for each overlay open above the page.
    let closed = false;
    for (let i = 0; i < 4 && !closed; i++) {
      await pg.keyboard.press("Escape");
      await pg.waitForTimeout(260);
      closed = (await Promise.all(opened.map((o) => pg.evaluate(GONE(o.mark))))).every(Boolean);
    }
    if (!closed) {
      bad.escape.push(what);
      return false;
    }
    if (pg.url() !== url) return false;
    // 5. Focus back on the opener, when it is still there.
    await pg.waitForTimeout(200);
    const back: string = await pg.evaluate(`(() => { const b = document.querySelector('[data-ov-btn="${c.id}"]'); if (!b || !b.isConnected || !b.getClientRects().length) return "gone"; const a = document.activeElement; return a === b || b.contains(a) ? "ok" : (a ? a.tagName + "." + String(a.className).slice(0, 40) + ' "' + (a.innerText || "").slice(0, 24) + '"' : "nothing"); })()`);
    if (back !== "ok" && back !== "gone") bad.back.push(`${what}: focus on ${back}`);
    return true;
  };

  for (const p of pages) {
    await load(p);
    // The address the page settles on (Settings adds its section): what a press is measured against.
    const home = pg.url();
    // What the page shows open from the start (a panel that is part of it) is not something a press left behind.
    const base = ((await pg.evaluate(OPEN)) as any[]).length;
    let cands: any[] = await pg.evaluate(CANDIDATES);
    const done = new Set<string>();
    let reloads = 0;
    const t0 = Date.now();
    const at0 = found.length;
    for (let i = 0; i < cands.length && Date.now() - t0 < PAGE_MS; i++) {
      const c = cands[i];
      const key = `${c.cls}|${c.label}`;
      if (done.has(key) || SKIP.test(c.label)) continue;
      done.add(key);
      if (process.env.OV_DEBUG) console.log(`       press "${c.label}" (${c.cls})`);
      const ok = await press(p, c).catch(() => false);
      let stale = !ok || ((await pg.evaluate(OPEN)) as any[]).length !== base || pg.url() !== home;
      if (!stale) continue;
      // The press went to another page: Back (no new read of the table), and on with the buttons not pressed yet.
      if (pg.url() !== home) {
        await pg.goBack({ waitUntil: "commit", timeout: 3000 }).catch(() => {});
        await pg.waitForTimeout(500);
        stale = ((await pg.evaluate(OPEN)) as any[]).length !== base || pg.url() !== home;
      }
      // Still not the page it was (something stayed open): the page again. Few of these: each is 7 or 8 reads of the member's hour.
      if (stale) {
        if (reloads >= 4) break;
        reloads++;
        await load(p);
      }
      cands = await pg.evaluate(CANDIDATES);
      i = -1;
    }
    console.log(`     ${p}: ${done.size} kinds of button pressed, ${found.length - at0} overlays, ${Math.round((Date.now() - t0) / 1000)}s`);
  }

  const n = found.length;
  check(`overlays found by pressing every kind of button on ${pages.length} pages (${n})`, ONLY ? n >= 0 : n >= 25, n);
  check(`every overlay is on the one overlay system (useLayer): ${bad.system.length} are not`, bad.system.length === 0, bad.system);
  check(`every overlay takes focus when it opens: ${bad.focus.length} do not`, bad.focus.length === 0, bad.focus);
  check(`Tab never leaves a modal overlay: ${bad.trap.length} let it`, bad.trap.length === 0, bad.trap);
  check(`Escape closes every overlay: ${bad.escape.length} stay open`, bad.escape.length === 0, bad.escape);
  check(`focus goes back to the button that opened it: ${bad.back.length} do not`, bad.back.length === 0, bad.back);
  if (process.env.OV_JSON) writeFileSync(process.env.OV_JSON, JSON.stringify(found, null, 1));

  if (!ONLY) await named(pg, load, { trial: token, close: seed.members[62].token });

  await br.close();
  console.log(`\n${passes} passed, ${failures} failed (${n} overlays opened)`);
  process.exit(failures ? 1 : 0);
}

/** The overlays the audit named. */
async function named(pg: any, load: (p: string) => Promise<void>, tokens: { trial: string; close: string }) {
  const active = () => pg.evaluate(`(() => { const a = document.activeElement; return a ? (a.getAttribute("aria-label") || a.innerText || a.tagName).trim().replace(/\\s+/g, " ").slice(0, 60) : ""; })()`);
  const within = (sel: string) => pg.evaluate(`(() => { const o = document.querySelector(${JSON.stringify(sel)}); const a = document.activeElement; return !!o && !!a && o.contains(a); })()`);
  const shown = (sel: string) => pg.evaluate(`(() => { const o = document.querySelector(${JSON.stringify(sel)}); return !!o && o.getClientRects().length > 0; })()`);

  // Find: the three panels (UX-1 and its update).
  await load("/?p=find");
  const lookup = pg.getByRole("button", { name: "Add a company by its website" }).first();
  await lookup.click();
  await pg.waitForTimeout(350);
  check("Find, Add a company by its website: the panel opens with focus inside", (await shown(".fd-look")) && (await within(".fd-pane")), await active());
  await pg.keyboard.press("Escape");
  await pg.waitForTimeout(300);
  check("Find, Add a company by its website: Escape closes it", !(await shown(".fd-look")));
  check("Find, Add a company by its website: focus is back on its button", /Add a company by its website/.test(await active()), await active());
  await lookup.click();
  await pg.waitForTimeout(300);
  await pg.locator(".fd-kind", { hasText: "People" }).first().click();
  await pg.waitForTimeout(300);
  check("Find, Add a company by its website: closed when the tab changes", !(await shown(".fd-look")));

  const saved = pg.locator(".fd-tbtn", { hasText: "Saved searches" }).first();
  await saved.click();
  await pg.waitForTimeout(350);
  check("Find, Saved searches: the panel opens with focus inside", (await shown(".fd-saved")) && (await within(".fd-saved")), await active());
  await pg.keyboard.press("Escape");
  await pg.waitForTimeout(300);
  check("Find, Saved searches: Escape closes it", !(await shown(".fd-saved")));
  check("Find, Saved searches: focus is back on its button", /Saved searches/.test(await active()), await active());
  await saved.click();
  await pg.waitForTimeout(300);
  await pg.locator(".fd-kind", { hasText: "Companies" }).first().click();
  await pg.waitForTimeout(300);
  check("Find, Saved searches: closed when the tab changes", !(await shown(".fd-saved")));

  // The Filters button under the search bar opens the drawer with every filter (2026-12-11 redesign).
  const allf = pg.locator(".fd-filtersbtn").first();
  if (await allf.count()) {
    await allf.click();
    await pg.waitForTimeout(350);
    check("Find, All filters: the panel opens with focus inside", (await shown('.fd-pane[aria-label="All filters"]')) && (await within(".fd-pane")), await active());
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(300);
    check("Find, All filters: Escape closes it", !(await shown('.fd-pane[aria-label="All filters"]')));
    check("Find, All filters: focus is back on its button", /^Filters\b/.test(await active()), await active());
  } else check("Find, All filters: its button is on the page", false);

  // Seats: the side panel (UX-1 update), and closed on a tab switch.
  await load("/?t=seats");
  const tools = pg.locator(".wb").getByRole("button", { name: /^Tools/ }).first();
  const side = ".wb-tools[data-layer]";
  if (await tools.count()) {
    await tools.click({ timeout: 2000 }).catch(() => {});
    await pg.waitForTimeout(350);
    check("Seats, Tools: the side panel opens with focus inside", (await shown(side)) && (await within(side)), await active());
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(300);
    check("Seats, Tools: Escape closes it", !(await shown(side)));
    check("Seats, Tools: focus is back on its button", /^Tools/.test(await active()), await active());
    await tools.click({ timeout: 2000 }).catch(() => {});
    await pg.waitForTimeout(300);
    const other = pg.locator('.wb-btab:not([aria-selected="true"]):not([aria-pressed="true"]):not(.on)').first();
    if ((await other.count()) && (await shown(side))) {
      await other.click({ timeout: 2000 }).catch(() => {});
      await pg.waitForTimeout(500);
      check("Seats, Tools: closed when the tab changes", !(await shown(side)));
    } else check("Seats, Tools: another tab to switch to", false);
  } else check("Seats: the Tools button is on the page", false);

  // Pipeline: the deal drawer takes focus (UX-3).
  // A deal on the made-up board, added straight through the API (the page itself saves nothing here). The Close member adds
  // it: in the trial a company waits to be opened before it can go on the board.
  await pg.context().addCookies([{ name: "rn_table", value: tokens.close, url: BASE }]);
  await load("/?p=table");
  const coId: string | null = await pg.evaluate(`(() => { const a = document.querySelector('a[href*="c="]'); const m = a && /[?&]c=([^&]+)/.exec(a.getAttribute("href")); return m ? m[1] : null; })()`);
  if (coId) await pg.context().request.post(`${BASE}/api/table`, { data: { action: { type: "pipeline.add", companyIds: [coId] } } }).catch(() => null);
  // The walk above pressed the page's tabs, and the page remembers the last one: start from the board again.
  await pg.evaluate(`(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} })()`);
  await load("/?p=pipeline");
  if (!(await pg.locator("[data-deal]").count())) {
    await pg.getByRole("tab", { name: /^Board/ }).first().click({ timeout: 2000 }).catch(() => {});
    await pg.waitForTimeout(500);
  }
  const card = pg.locator("[data-deal]").first();
  if (await card.count()) {
    await card.click();
    await pg.waitForTimeout(450);
    const dlg = '[role=dialog][aria-modal="true"]';
    check("Pipeline: a deal opens its drawer", await shown(dlg));
    check("Pipeline, the deal drawer: focus is inside it", await within(dlg), await active());
    for (let i = 0; i < 25; i++) await pg.keyboard.press("Tab");
    check("Pipeline, the deal drawer: Tab stays inside it", await within(dlg), await active());
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(350);
    check("Pipeline, the deal drawer: Escape closes it", !(await shown(dlg)));
  } else check("Pipeline: a deal is on the board", false);
  await pg.context().addCookies([{ name: "rn_table", value: tokens.trial, url: BASE }]);

  // The proposal editor: Escape closes a menu, and with nothing open does nothing (UX-16).
  // A blank proposal on the made-up data, made straight through the API (the page itself saves nothing here).
  const made = await pg.context().request.post(`${BASE}/api/proposals3`, { data: { op: "blank", companyName: "Northwind Example" } });
  const id: string | null = made.ok() ? ((await made.json()).proposal?.id ?? null) : null;
  if (!id) {
    console.log(`SKIP the proposal editor's Escape (no proposal could be made on this server: ${made.status()})`);
    return;
  }
  const inEditor = () => shown(".pe-full");
  for (const [how, path] of [["from the list", "/?p=proposals"], ["from its link", `/?p=proposals&pr=${id}`]] as const) {
    await load(path);
    if (how === "from the list") {
      await pg.locator("main").getByText("Northwind Example").first().click({ timeout: 3000 }).catch(() => {});
      await pg.waitForTimeout(1200);
    }
    if (!(await inEditor())) {
      check(`The proposal editor opens ${how}`, false);
      continue;
    }
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(500);
    check(`The proposal editor, opened ${how}: Escape with no menu open stays in the editor`, await inEditor());
    const more = pg.locator('.pe-full button[aria-label^="More for"], .pe-full button[aria-label="Page options"]').first();
    if (await more.count()) {
      await more.click({ timeout: 2000 }).catch(() => {});
      await pg.waitForTimeout(300);
      const openNow = ((await pg.evaluate(OPEN)) as any[]).length;
      await pg.keyboard.press("Escape");
      await pg.waitForTimeout(400);
      const after = ((await pg.evaluate(OPEN)) as any[]).length;
      if (openNow) check(`The proposal editor, opened ${how}: Escape closes its menu and stays in the editor`, after < openNow && (await inEditor()), { openNow, after });
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
