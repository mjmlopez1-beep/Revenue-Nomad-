/**
 * Phase 2 quality checks in a real browser, against a running server (RN_UI3=on) on a made-up seed:
 *
 *   BASE=http://localhost:PORT QUALITY_TOKEN=<an onboarded member's token> QUALITY_NEW=<a member not onboarded yet> npx tsx scripts/test-quality.mts
 *
 * The journey seed and state give both (scripts/make-test-seed.mjs, then node scripts/test-journey.mjs --state SEED STATE):
 * QUALITY_TOKEN a persona (tok-ci-qa60-...), QUALITY_NEW any seed member outside the state (tok-ci-qa01-...).
 *
 *  1. Toasts: one on screen at a time, one live region; above the phone tab bar.
 *  2. The deal drawer: the note is a textarea with "1,000 characters max"; a saved note has dir=auto. Add a deal: a value
 *     that isn't a number is said under its box; the company suggestions are options; picking one clears the old error.
 *  3. Tap targets: the pipeline card's menu, "Settings", the Workflows page's controls hit at 44 by 44 (probed at the edges).
 *  4. Companies is a table (role=table, columnheaders, rows, cells).
 *  5. Workflows never asks /api/workflows2 while v2 is off.
 *  6. A 429 on the first load keeps the shell, says Merlin is busy, offers Try now, and tries again by itself.
 *  7. No horizontal scroll at 375 on the main pages.
 *  8. Onboarding: the link's shape, the account menu with Sign out, Not now, and the deep link kept.
 * Every person and company is made up.
 */
import path from "node:path";

const BASE = process.env.BASE || "";
const TOKEN = process.env.QUALITY_TOKEN || "";
const NEW = process.env.QUALITY_NEW || "";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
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

/** Does a tap at each edge of a 44 by 44 square around the control's middle land on it? */
const probe44 = (sel: string) =>
  (s: string) => {
    const out: { t: string; ok: boolean }[] = [];
    for (const e of [...document.querySelectorAll<HTMLElement>(s)]) {
      if (!e.getClientRects().length) continue;
      e.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const cx = b.left + b.width / 2;
      const cy = b.top + b.height / 2;
      const pts = [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]];
      const ok = pts.every(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return !!hit && (hit === e || e.contains(hit));
      });
      out.push({ t: (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30), ok });
    }
    return out;
  };

async function main() {
  if (!BASE || !TOKEN) {
    console.log("SKIP: set BASE and QUALITY_TOKEN (and QUALITY_NEW for onboarding)");
    return;
  }
  const pw = await playwright();
  const br = await pw.chromium.launch();
  const phone = async (token: string | null, w = 375) => {
    const ctx = await br.newContext({ viewport: { width: w, height: 812 }, hasTouch: true, isMobile: true });
    if (token) await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
    return ctx;
  };
  const go = async (pg: any, q: string) => {
    await pg.goto(`${BASE}/${q}`, { waitUntil: "networkidle" });
    await pg.waitForTimeout(1500);
  };

  /* ---------- 7, 4, 5: pages at 375 ---------- */
  {
    const ctx = await phone(TOKEN);
    const pg = await ctx.newPage();
    const wf2: string[] = [];
    pg.on("request", (r: any) => {
      if (r.url().includes("/api/workflows2")) wf2.push(r.url());
    });
    const wide: Record<string, number> = {};
    for (const p of ["", "?p=radar", "?p=table", "?p=warm", "?p=pipeline", "?p=alerts", "?p=fractionals", "?p=messages", "?p=proposals", "?p=evidence"]) {
      await go(pg, p);
      const sw = await pg.evaluate(() => document.documentElement.scrollWidth);
      if (sw > 376) wide[p || "home"] = sw;
    }
    check("375 px: no horizontal scroll on the main pages", !Object.keys(wide).length, wide);
    check("Workflows (v2 off): /api/workflows2 never asked", wf2.length === 0, wf2);
    await go(pg, "?p=table");
    const t = await pg.evaluate(() => ({ table: document.querySelectorAll('.tg[role="table"]').length, heads: document.querySelectorAll('.tg [role="columnheader"]').length, rows: document.querySelectorAll('.tg [role="row"]').length, cells: document.querySelectorAll('.tg .m-tr [role="cell"]').length }));
    check("Companies: a table with 6 column headers, rows and cells", t.table === 1 && t.heads === 6 && t.rows >= 2 && t.cells >= 6 * (t.rows - 1), t);
    // Phones: the quick filters wrap, none cut at the edge.
    const qf = await pg.evaluate(() => [...document.querySelectorAll(".tg-qf .m-fchip")].map((e) => Math.round(e.getBoundingClientRect().right)));
    check("Targets' quick filters all inside the screen", qf.length > 0 && qf.every((r) => r <= 375), qf);
    await ctx.close();
  }

  /* ---------- 1, 2, 3: Pipeline with deals ---------- */
  {
    const ctx = await phone(TOKEN);
    const pg = await ctx.newPage();
    await go(pg, "?p=pipeline");
    // Two deals to work with, through the page's own API (each company opened first, as the app asks).
    // (A string, so the bundler's helpers stay out of the page.)
    const ids: string[] = await pg.evaluate(`(async () => {
      const v = await (await fetch("/api/table")).json();
      const cos = v.companies.slice(0, 3);
      for (const c of cos) if (c.hidden) await fetch("/api/table", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: { type: "unlock", entity: "company", id: c.id, field: "identity" } }) });
      return cos.slice(0, 2).map((c) => c.id);
    })()`);
    for (const id of ids) await pg.evaluate(async (companyId: string) => fetch("/api/table", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: { type: "pipeline.deal", companyId, stage: "reach", value: null, pitch: null } }) }), id);
    // The second one won, with no terms yet: "Add the terms of your win" shows.
    await pg.evaluate(`(async () => {
      const v = await (await fetch("/api/table?pipeline=1")).json();
      const d = (v.deals || v.entries || []).find((x) => x.company === ${JSON.stringify(ids[1] ?? "")});
      if (d) await fetch("/api/table", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: { type: "pipeline.move", id: d.id, stage: "won" } }) });
    })()`);
    await go(pg, "?p=pipeline");
    const menus = await pg.evaluate(probe44(""), ".pl3-card .m-more, .pl2-card .m-more, .w3 .m-more");
    check("the pipeline card's menu hits at 44 by 44", menus.length > 0 && menus.every((m: { ok: boolean }) => m.ok), menus);
    const links = await pg.evaluate(probe44(""), ".w3 .w-link");
    check("the Work pages' links (Settings, Add the terms) hit at 44 tall", links.length > 0 && links.every((m: { ok: boolean }) => m.ok), links);
    // The deal drawer.
    await pg.locator(".w3 [aria-label^='Open'], .pl3-card button, .pl2-card button").first().click().catch(() => null);
    await pg.waitForTimeout(800);
    const ta = await pg.$(".pl-note textarea");
    check("the deal's note is a textarea with 1,000 characters max said beside it", !!ta && (await pg.evaluate(() => document.querySelector(".pl-note-n")?.textContent)) === "1,000 characters max" && (await ta?.getAttribute("maxlength")) === "1000");
    if (ta) {
      await ta.fill("مرحبا, a note with a verylongwordthatkeepsgoingandgoingandgoingandgoingandgoingandgoingandgoing");
      check("the counter follows what is typed", /of 1,000 characters max/.test((await pg.evaluate(() => document.querySelector(".pl-note-n")?.textContent)) ?? ""));
      await pg.click(".pl-note button[type=submit]");
      await pg.waitForTimeout(400);
      await ta.fill("A second note");
      await pg.click(".pl-note button[type=submit]");
      await pg.waitForTimeout(700);
      const tz = await pg.evaluate(() => ({ toasts: document.querySelectorAll(".toasts .toast").length, live: document.querySelectorAll("[aria-live]").length, liveToast: document.querySelectorAll(".toasts[aria-live], .toast[aria-live]").length, bdi: document.querySelectorAll(".pl-log-t bdi[dir=auto]").length, wide: document.documentElement.scrollWidth, toastBottom: Math.round(document.querySelector(".toasts")!.getBoundingClientRect().bottom), foot: Math.round(document.querySelector(".pl2-dr-foot, .m-tabbar")?.getBoundingClientRect().top ?? 9999) }));
      check("two notes saved in a row: one toast on screen, not a live region of its own", tz.toasts === 1 && tz.liveToast === 0, tz);
      check("each saved note reads in its own direction (dir=auto) and a long word doesn't widen the page", tz.bdi >= 2 && tz.wide <= 376, tz);
      check("the toast sits clear of the bottom bar", tz.toastBottom <= tz.foot, tz);
    }
    await ctx.close();
  }

  /* ---------- 2: Add a deal ---------- */
  {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: "rn_table", value: TOKEN, url: BASE }]);
    const pg = await ctx.newPage();
    await go(pg, "?p=pipeline");
    await pg.getByRole("button", { name: /^Add a deal$/ }).first().click();
    await pg.waitForTimeout(500);
    await pg.locator(".pl2-drawer").getByRole("button", { name: "Add deal", exact: true }).click();
    const e1 = await pg.evaluate(() => document.getElementById("pl2-aco-err")?.textContent ?? null);
    check("Add the deal with no company: said beside the button", /Pick a company first/.test(e1 ?? ""), e1);
    await pg.fill("#pl2-aval", "about nine");
    await pg.locator("#pl2-aval").blur();
    const e2 = await pg.evaluate(() => ({ err: document.getElementById("pl2-aval-err")?.textContent, inv: document.getElementById("pl2-aval")?.getAttribute("aria-invalid"), mode: document.getElementById("pl2-aval")?.getAttribute("inputmode") }));
    check("a value that isn't a number: said under its box, the box marked invalid, a numeric keypad", /whole number of dollars/.test(e2.err ?? "") && e2.inv === "true" && e2.mode === "numeric", e2);
    const name = await pg.evaluate(async () => {
      const v = await (await fetch("/api/table")).json();
      return ((v.companies as { name: string; hidden?: boolean }[]).find((c) => !c.hidden && c.name.length > 4)?.name ?? "").slice(0, 4);
    });
    const box = pg.locator(".pl2-drawer .cf-input");
    await box.fill(name);
    await pg.waitForTimeout(600);
    const opts = await pg.evaluate(() => ({ list: document.querySelectorAll(".pl2-drawer .cf-list[role=listbox]").length, opts: document.querySelectorAll(".pl2-drawer .cf-list [role=option]").length }));
    check("the suggestions are a listbox of options", opts.list === 1 && opts.opts > 0, opts);
    await pg.locator(".pl2-drawer .cf-list [role=option]").first().click();
    const e3 = await pg.evaluate(() => document.getElementById("pl2-aco-err")?.textContent ?? null);
    check("picking the company clears what was said before", e3 === null, e3);
    await ctx.close();
  }

  /* ---------- 3: Workflows' targets ---------- */
  {
    const ctx = await phone(TOKEN);
    const pg = await ctx.newPage();
    await go(pg, "?p=alerts");
    const all = await pg.evaluate(probe44(""), ".w3-wf .al-check, .w3-wf .al-name, .w3-wf .al-chip, .w3-wf .al-switch, .w3-wf .al-only, .w3-wf .al-group-b, .w3-wf .wf-pill");
    const bad = all.filter((m: { ok: boolean }) => !m.ok);
    check(`Workflows: every check, name, chip, switch and button hits at 44 by 44 (${all.length} probed)`, all.length >= 20 && bad.length === 0, bad.slice(0, 8));
    const cut = await pg.evaluate(() => [...document.querySelectorAll<HTMLElement>(".w3-wf .al-trig, .w3-wf .al-trig-b")].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    check("Workflows: no trigger's words cut off", cut === 0, cut);
    await ctx.close();
  }

  /* ---------- 6: a 429 on the first load ---------- */
  {
    const ctx = await phone(TOKEN);
    const pg = await ctx.newPage();
    let limited = true;
    await pg.route(/\/api\/table/, (r: any) => (limited && r.request().method() === "GET" ? r.fulfill({ status: 429, headers: { "retry-after": "3", "content-type": "application/json" }, body: JSON.stringify({ error: "That's a lot in one minute. Give it a moment, then try again." }) }) : r.continue()));
    await pg.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    await pg.waitForSelector(".problem", { timeout: 15000 }).catch(() => null);
    const busy = await pg.evaluate(() => ({ h: document.querySelector(".problem-h")?.textContent, p: document.querySelector(".problem-p")?.textContent, btns: [...document.querySelectorAll(".problem button")].map((b) => b.textContent), shell: !!document.querySelector(".sk-col, .sk-top") }));
    check("a 429 first: the app's shell stays, Merlin is busy for a moment, one Try now", busy.h === "Merlin is busy for a moment." && busy.p === "Merlin will try again in a few seconds." && busy.btns.length === 1 && busy.btns[0] === "Try now" && busy.shell, busy);
    limited = false;
    const opened = await pg.waitForFunction(() => !document.querySelector(".problem") && !!document.querySelector("main h1"), null, { timeout: 25000 }).then(() => true, () => false);
    check("it tries again by itself and the app opens", opened, await pg.evaluate(() => [document.querySelector(".problem")?.textContent, document.querySelector("h1")?.textContent]));
    await ctx.close();
  }

  /* ---------- 8: onboarding ---------- */
  if (NEW) {
    const ctx = await phone(NEW);
    const pg = await ctx.newPage();
    await go(pg, "?p=pipeline");
    await pg.waitForSelector(".as-top", { timeout: 15000 }).catch(() => null);
    // Owner, 2026-12-03: four ways in, no file; a profile link box opens only when its way is picked.
    check("onboarding: four ways in, no file, and no link box until a profile way is picked", (await pg.locator(".as-way").count()) === 4 && (await pg.locator("input[type=file]").count()) === 0 && (await pg.locator(".as-way-form input[type=url]").count()) === 0);
    await pg.click(".ob-acct-btn");
    check("onboarding: the account menu has Sign out", await pg.locator(".ob-acct-menu [role=menuitem]", { hasText: "Sign out" }).isVisible());
    await pg.keyboard.press("Escape");
    // What they typed before Not now stays in this browser (app/ui/keptText.ts), with the day it began.
    const LINK = "linkedin.com/in/kept-after-not-now";
    await pg.locator(".as-way", { hasText: "Use your LinkedIn profile" }).click();
    await pg.locator(".as-way-form input[type=url]").fill(LINK);
    const onDevice = () => pg.evaluate(() => [JSON.parse(localStorage.getItem("tp_auto") ?? "null")?.link, typeof JSON.parse(localStorage.getItem("tp_typed") ?? "{}").tp_auto]);
    await pg.click(".as-later");
    await pg.waitForFunction(() => !document.querySelector(".as-top"), null, { timeout: 15000 }).catch(() => null);
    await pg.waitForTimeout(2000);
    const after = await pg.evaluate(() => ({ url: location.search, h1: document.querySelector("h1")?.textContent }));
    const keptLink = await onDevice();
    check("Not now keeps what they typed in this browser, dated", keptLink.join() === `${LINK},number`, keptLink);
    check("Not now opens the app on the link that brought them (?p=pipeline)", /p=pipeline/.test(after.url) && /pipeline/i.test(after.h1 ?? ""), after);
    // Phase 3b: set-up waits. One onboarding (Dec 21, 2026): the path's one step is Finish set-up (mockup A3), which opens
    // set-up again; Not now there puts it off again.
    await go(pg, "");
    const fin = pg.locator("[data-journey] [data-step='start'] button", { hasText: "Finish set-up" });
    const finShown = await fin.waitFor({ state: "visible", timeout: 15000 }).then(() => true, () => false);
    check("after Not now, Home's path offers Finish set-up", finShown, await pg.evaluate(() => document.querySelector("main")?.textContent?.slice(0, 200)));
    if (finShown) {
      await fin.click();
      const back = await pg.waitForSelector(".as-top, .su-top", { timeout: 15000 }).then(() => true, () => false);
      check("Finish set-up opens set-up again, and the address goes back", back && !/setup=1/.test(await pg.evaluate(() => location.search)), await pg.evaluate(() => location.search));
      // Set-up writes what it holds as it opens: still there only if it read what was kept.
      await pg.waitForTimeout(500);
      const again = await onDevice();
      check("and set-up has what they typed before", again.join() === `${LINK},number`, again);
      await pg.locator(".as-later, .su-later").first().click();
      const out = await pg.waitForFunction(() => !document.querySelector(".as-top, .su-top"), null, { timeout: 15000 }).then(() => true, () => false);
      check("Not now from there opens the app again, set-up still waiting", out);
    }
    await ctx.close();
  } else console.log("SKIP onboarding: no QUALITY_NEW");

  await br.close();
}

main()
  .catch((e) => {
    failures++;
    console.log(`FAIL threw: ${(e as Error)?.stack ?? e}`);
  })
  .then(() => {
    console.log(`\nquality: ${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
