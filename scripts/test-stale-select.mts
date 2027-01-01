/**
 * A held selection never breaks a page (release review 2026-12-11, the release blocker: Crystal Ball on 30 days, a company
 * picked, then 7 days, and the whole signed-in workspace, sidebar and all, became "This page hit a problem"). In Chromium
 * against `next start` on a made-up seed in a temporary data dir (every name invented, nothing leaves the machine):
 *
 *   npx next build && npx tsx scripts/test-stale-select.mts        exits 1 on any failure
 *   STALE_PORT=7481 npx tsx scripts/test-stale-select.mts           the server's port (default 7481)
 *
 * In process:
 *   - Companies' kept places (ui3/model.ts keepPlace) let go of a pinned company no longer in the rows: never a gap
 *     or undefined in the list.
 *   - The page area sits inside its own boundary (PageBoundary.tsx), so the sidebar stays when a page breaks; Proposals
 *     and Contracts keep their filter in the address (urlFilter.ts) and the shell keeps that key (TradingPost.tsx).
 *   - No held id is read back with a non-null assertion in the pages that hold one.
 * In Chromium, at 1350 wide:
 *   - Crystal Ball: a real company's card opened (Why it matters, then the company itself and Back), then 7 days, Today,
 *     rapid switching between the three and browser Back and Forward; the same after a row picked in Table and tuning.
 *     After each: no render exception, no error screen, the sidebar on screen, the range buttons there.
 *   - A page that breaks while it draws (Crystal Ball fed a malformed row) shows the error inside the page with the
 *     sidebar still there and working; Try again draws the page again.
 *   - Proposals: a status tab picked, another page through the sidebar, then Back: the same tab, from the address. Every
 *     tab in quick turns, with no error.
 *   - Contracts: the same with its filter (two made-up draft PDFs uploaded so the list has rows).
 *
 * Skipped with a note when Playwright isn't there.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import Module, { register } from "node:module";
import { findPlaywright, startMadeUp } from "./perf-pages.mts";

const ROOT = path.join(import.meta.dirname, "..");
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const PORT = Number(process.env.STALE_PORT ?? process.env.PORT_STALE ?? 7481);
let pass = 0;
let fail = 0;
const ok = (name: string, cond: unknown, detail = "") => {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !detail ? "" : `\n       ${detail.slice(0, 600)}`}`);
};
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/* ---------- in process ---------- */
{
  const M = await import("../app/post/ui3/model.ts");
  const rows = ["a", "b", "c", "d"].map((id) => ({ id }));
  const out = M.keepPlace(rows, (r) => r.id, new Map([["gone", 1], ["c", 0]]));
  ok("keepPlace: a pinned company no longer in the rows is let go, never undefined", out.length === 4 && out.every(Boolean) && out[0].id === "c", JSON.stringify(out));
  ok("keepPlace: only pins that left the rows: the rows as they are", JSON.stringify(M.keepPlace(rows, (r) => r.id, new Map([["gone", 0]]))) === JSON.stringify(rows));

  const tp = read("app/post/TradingPost.tsx");
  ok("the page area is inside its own boundary, the sidebar outside it", /<PageBoundary resetKey=\{placeKey\}>/.test(tp) && tp.indexOf("<PageBoundary") > tp.indexOf('part="nav"') && /<\/PageBoundary>\s*<\/div>/.test(tp));
  ok("the shell keeps Proposals' and Contracts' filter in the address", /"pf"\]/.test(tp) && /get\("cf"\)/.test(tp));
  const B = read("app/post/PageBoundary.tsx");
  ok("the boundary offers Try again and speaks as Merlin, with no em dash", /onRetry=/.test(B) && /Merlin couldn't draw this page/.test(B) && !/—/.test(B));
  const held: [string, RegExp][] = [
    ["app/post/proposalsPage/ProposalsHome.tsx", /\.find\(\(p\) => p\.id === focusRow\.id\)!/],
    ["app/post/ui3/model.ts", /rows\.find\(\(r\) => idOf\(r\) === id\)!/],
    ["app/post/pipeline/Board.tsx", /deals\.find\(\(r\) => r\.id === winning\)!/],
    ["app/post/ui3/work/pipeline/PipelinePage.tsx", /deals\.find\(\(r\) => r\.id === winning\)!/],
    ["app/post/Seats.tsx", /frozen\.current\.get\(s\.e\.id\)!/],
    ["app/post/ui3/work/workflows/WorkflowsPage.tsx", /byNode\.get\(n\.id\)!/],
  ];
  for (const [f, re] of held) ok(`${f}: a held id is never read back with !`, !re.test(read(f)));
  for (const f of ["app/post/proposals3/list/List.tsx", "app/post/ui3/work/proposals/ProposalsHome.tsx", "app/post/proposalsPage/ProposalsHome.tsx"]) ok(`${f}: the filter rides in the address (?pf=)`, /useUrlFilter<\w+>\("pf"/.test(read(f)));
  for (const f of ["app/post/ui3/work/contracts/ContractsPage.tsx", "app/post/contracts/Contracts2.tsx"]) ok(`${f}: the filter rides in the address (?cf=)`, /useUrlFilter<\w+>\("cf"/.test(read(f)));
}

/* ---------- in Chromium ---------- */
const pw = findPlaywright();
if (!pw) {
  console.log("SKIP: Playwright isn't installed here, so the browser checks did not run.");
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

/** A one-page PDF with nothing on it, made here. */
function blankPdf(): Buffer {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << >> >>", "<< /Length 0 >>\nstream\n\nendstream"];
  let s = "%PDF-1.4\n";
  const at: number[] = [];
  objs.forEach((o, i) => {
    at.push(Buffer.byteLength(s));
    s += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const x = Buffer.byteLength(s);
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(s);
}

const srv = await startMadeUp(PORT, 1500, { RN_PROPOSALS3: "1", RN_CONTRACTS2: "1" });
const browser = await pw.chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 } });
  await ctx.addCookies([{ name: "rn_table", value: srv.cookie, url: srv.base }]);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  const settle = (ms = 700) => page.waitForTimeout(ms);
  /** The page is whole: no render exception since the last look, no error screen, the sidebar on screen. */
  const whole = async (name: string, extra?: () => Promise<boolean>) => {
    await settle();
    const s = await page.evaluate(() => {
      const nav = document.querySelector("aside.m-nav") as HTMLElement | null;
      return {
        broke: !!document.querySelector("[data-page-broke]") || /This page hit a problem/.test(document.body.innerText),
        nav: !!nav && nav.offsetParent !== null && nav.querySelectorAll("[data-nav]").length > 3,
      };
    });
    const more = extra ? await extra() : true;
    ok(name, !errors.length && !s.broke && s.nav && more, JSON.stringify({ errors, ...s, more }));
    errors.length = 0;
  };
  const rangeThere = () => page.evaluate(() => !!document.querySelector("main .cb-range"));
  const rangeBtn = (label: RegExp) => page.locator("main .cb-range button", { hasText: label }).first();
  const cbReady = () => page.waitForFunction(() => !!document.querySelector("main .cb-range") && !document.querySelector("main .cb-body[data-pending]"), null, { timeout: 30_000 }).catch(() => null);

  /** The page the address names has drawn, whichever it is: Back and Forward pass the company's page too, and that one has no ranges. */
  const drawn = () => page.waitForFunction(() => ((document.querySelector("main") as HTMLElement | null)?.innerText.trim().length ?? 0) > 100 && !document.querySelector("main .st-loading, main [data-state='loading'], main [data-pending]"), null, { timeout: 30_000 }).catch(() => null);

  /* ----- Crystal Ball ----- */
  await page.goto(`${srv.base}/?p=radar&range=30d`, { waitUntil: "load" });
  await cbReady();
  const cards30 = await page.evaluate(() => [...document.querySelectorAll("main [data-card]")].map((e) => e.getAttribute("data-card")));
  ok("Crystal Ball on 30 days lists companies to pick from", cards30.length > 0, `${cards30.length} cards`);
  await whole("Crystal Ball on 30 days draws whole", rangeThere);

  // A real company held: its Why it matters open, then the company itself, then Back.
  const first = page.locator("main [data-card]").first();
  await first.locator("button[aria-label='Why it matters']").click().catch(() => null);
  await settle(300);
  const before = page.url();
  await first.locator("[data-card-open]").click().catch(() => null);
  await settle(1500);
  if (page.url() !== before) {
    await page.goBack();
    await cbReady();
  } else await page.keyboard.press("Escape");
  await whole("a company opened and back: Crystal Ball still whole", rangeThere);

  await first.locator("button[aria-label='Why it matters']").click().catch(() => null);
  await rangeBtn(/^7 days$/).click();
  await cbReady();
  const cards7 = await page.evaluate(() => [...document.querySelectorAll("main [data-card]")].map((e) => e.getAttribute("data-card")));
  await whole(`30 days to 7 days with a company held (${cards30.filter((x) => !cards7.includes(x)).length} of ${cards30.length} left the list)`, rangeThere);
  await rangeBtn(/^Today$/).click();
  await cbReady();
  await whole("then Today (an empty or short range): whole", rangeThere);
  for (const l of [/^30 days$/, /^7 days$/, /^Today$/, /^30 days$/, /^7 days$/, /^Today$/, /^30 days$/]) await rangeBtn(l).click({ timeout: 5000 }).catch(() => null);
  await cbReady();
  await whole("rapid switching between the ranges: whole", rangeThere);
  // Back through the ranges, staying on Merlin (the first entries before it are not Merlin's).
  for (let i = 0; i < 3 && page.url().startsWith(srv.base); i++) {
    await page.goBack().catch(() => null);
    await settle(500);
  }
  if (!page.url().startsWith(srv.base)) await page.goForward().catch(() => null);
  await drawn();
  await whole("browser Back three times: whole", async () => page.url().startsWith(srv.base));
  await page.goForward().catch(() => null);
  await page.goForward().catch(() => null);
  await drawn();
  await whole("and Forward: whole");

  // Table and tuning: a row picked, back to the overview, another range.
  await page.goto(`${srv.base}/?p=radar&range=30d`, { waitUntil: "load" });
  await cbReady();
  const tableBtn = page.locator("main button", { hasText: "Table and tuning" }).first();
  if (await tableBtn.count()) {
    await tableBtn.click();
    await settle(1500);
    await page.locator("main [role='row'], main .wb-row, main tr").nth(1).click({ timeout: 5000 }).catch(() => null);
    await settle(500);
    await whole("Table and tuning with a row picked: whole");
    await page.locator("button", { hasText: "Back to the overview" }).first().click().catch(() => null);
    await cbReady();
    await rangeBtn(/^7 days$/).click().catch(() => null);
    await cbReady();
    await rangeBtn(/^Today$/).click().catch(() => null);
    await cbReady();
    await whole("then 7 days and Today: whole", rangeThere);
  } else ok("Table and tuning is on Crystal Ball", false);

  /* ----- a page that breaks keeps the sidebar ----- */
  {
    const real = (await page.evaluate(() => fetch("/api/table?radar=1&range=30d").then((r) => r.json()))) as { rows?: Record<string, unknown>[] };
    if (real.rows?.length) {
      const bad = { ...real, rows: [{ ...real.rows[0], kinds: null }] };
      const h = (route: import("playwright").Route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(bad) });
      await page.route(/\/api\/table\?radar=1/, h);
      await page.goto(`${srv.base}/?p=radar&range=7d`, { waitUntil: "load" });
      await page.waitForSelector("[data-page-broke]", { timeout: 30_000 }).catch(() => null);
      const s = await page.evaluate(() => ({
        broke: !!document.querySelector("main[data-page-broke]"),
        retry: [...document.querySelectorAll("[data-page-broke] button")].some((b) => b.textContent === "Try again"),
        nav: !!(document.querySelector("aside.m-nav") as HTMLElement | null)?.offsetParent,
      }));
      ok("a page that breaks shows the error inside the page, with Try again", s.broke && s.retry, JSON.stringify(s));
      ok("and the sidebar stays on screen", s.nav, JSON.stringify(s));
      // Try again draws the page again. The malformed answer is still the one the shell holds, so it breaks the same way,
      // inside the page again, the sidebar untouched.
      await page.locator("[data-page-broke] button", { hasText: "Try again" }).click().catch(() => null);
      await settle(800);
      const again = await page.evaluate(() => ({ broke: !!document.querySelector("main[data-page-broke]"), nav: !!(document.querySelector("aside.m-nav") as HTMLElement | null)?.offsetParent }));
      ok("Try again draws the page again, still inside the app", again.broke && again.nav, JSON.stringify(again));
      // With a good answer, Reload the page brings Crystal Ball back.
      await page.unroute(/\/api\/table\?radar=1/, h);
      await page.locator("[data-page-broke] button", { hasText: "Reload the page" }).click().catch(() => null);
      await page.waitForLoadState("load");
      await cbReady();
      errors.length = 0;
      await whole("with a good answer, Reload the page brings Crystal Ball back", rangeThere);
      await page.route(/\/api\/table\?radar=1/, h);
      await page.goto(`${srv.base}/?p=radar&range=7d`, { waitUntil: "load" });
      await page.waitForSelector("[data-page-broke]", { timeout: 30_000 }).catch(() => null);
      await page.locator('aside.m-nav [data-nav="today"]').first().click().catch(() => null);
      await settle(2000);
      const away = await page.evaluate(() => ({ broke: !!document.querySelector("[data-page-broke]"), url: location.search }));
      ok("from the error, the sidebar takes the member to another page", !away.broke && !/p=radar/.test(away.url), JSON.stringify(away));
      await page.unroute(/\/api\/table\?radar=1/, h);
      errors.length = 0;
    } else ok("the made-up member's Crystal Ball has rows to break", false);
  }

  /* ----- Proposals: the tab kept through Back ----- */
  await page.goto(`${srv.base}/?p=proposals`, { waitUntil: "load" });
  // Proposals is coming soon unless RN_PROPOSALS=on (lib/soon.ts, production's default): the page is the Coming soon page,
  // with no tabs to keep. It must come back whole through another page and Back. With RN_PROPOSALS=on its tabs are checked.
  if (!/^(1|on|true|yes)$/i.test((process.env.RN_PROPOSALS ?? "").trim())) {
    const soonSel = "main [data-soon='proposals']";
    await page.waitForSelector(soonSel, { timeout: 30_000 }).catch(() => null);
    const soonPage = async () => page.evaluate((sel) => { const el = document.querySelector(sel); return { shown: !!el, contracts: !!el && [...el.querySelectorAll("a,button")].some((b) => /Open Contracts/.test(b.textContent ?? "")), tabs: document.querySelectorAll("main .pl3-tabs [role='tab'], main .pr3-chips [data-chip]").length }; }, soonSel);
    const s1 = await soonPage();
    // Contracts is coming soon too unless RN_CONTRACTS_OPEN=on (owner 2026-12-15): then the page offers no way to Contracts.
    const ctOn = /^(1|on|true|yes)$/i.test((process.env.RN_CONTRACTS_OPEN ?? "").trim());
    ok(`Proposals coming soon: the Coming soon page, ${ctOn ? "with" : "without"} Open Contracts, and no tabs`, s1.shown && s1.contracts === ctOn && s1.tabs === 0, JSON.stringify(s1));
    await page.locator('aside.m-nav [data-nav="radar"]').first().click();
    await cbReady();
    await page.goBack();
    await page.waitForSelector(soonSel, { timeout: 30_000 }).catch(() => null);
    await settle(800);
    ok("another page, then Back: the Coming soon page again", (await soonPage()).shown, page.url());
    await whole("Proposals coming soon, through Back: whole");
  }
  const tabSel = "main .pl3-tabs [role='tab'], main .pr3-chips [data-chip], main [role='tablist'] [role='tab']";
  const propsOn = /^(1|on|true|yes)$/i.test((process.env.RN_PROPOSALS ?? "").trim());
  if (propsOn) await page.waitForSelector(tabSel, { timeout: 30_000 }).catch(() => null);
  const tabs = page.locator(tabSel);
  const nTabs = propsOn ? await tabs.count() : 0;
  if (propsOn) ok("Proposals shows its status tabs", nTabs > 2, `${nTabs} tabs`);
  if (nTabs > 2) {
    const pick = tabs.nth(3);
    const label = ((await pick.textContent()) ?? "").replace(/\s*\(?\d+\)?\s*$/, "").trim();
    await pick.click();
    await settle(400);
    const pf = new URL(page.url()).searchParams.get("pf");
    ok(`a tab picked (${label}) is in the address`, !!pf, page.url());
    await page.locator('aside.m-nav [data-nav="radar"]').first().click();
    await cbReady();
    await page.goBack();
    await page.waitForSelector(tabSel, { timeout: 30_000 }).catch(() => null);
    await settle(800);
    const on = await page.evaluate((sel) => [...document.querySelectorAll(sel)].find((e) => e.getAttribute("aria-selected") === "true" || e.getAttribute("aria-pressed") === "true")?.textContent ?? "", tabSel);
    ok(`another page, then Back: Proposals is on ${label} again`, on.startsWith(label), `on "${on}"`);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(tabSel, { timeout: 30_000 }).catch(() => null);
    await settle(800);
    const on2 = await page.evaluate((sel) => [...document.querySelectorAll(sel)].find((e) => e.getAttribute("aria-selected") === "true" || e.getAttribute("aria-pressed") === "true")?.textContent ?? "", tabSel);
    ok(`a reload keeps ${label} too`, on2.startsWith(label), `on "${on2}"`);
    for (let k = 0; k < 2; k++) for (let i = 0; i < nTabs; i++) await tabs.nth(i).click({ timeout: 3000 }).catch(() => null);
    await whole("every Proposals tab in quick turns: whole");
  }

  /* ----- Contracts: the filter kept through Back ----- */
  // Contracts is coming soon unless RN_CONTRACTS_OPEN=on (lib/soon.ts, owner 2026-12-15): its Coming soon page, kept through Back.
  if (!/^(1|on|true|yes)$/i.test((process.env.RN_CONTRACTS_OPEN ?? "").trim())) {
    await page.goto(`${srv.base}/?p=contracts`, { waitUntil: "load" });
    const cSel = "main [data-soon='contracts']";
    await page.waitForSelector(cSel, { timeout: 30_000 }).catch(() => null);
    ok("Contracts coming soon: its Coming soon page", !!(await page.$(cSel)));
    await page.locator('aside.m-nav [data-nav="radar"]').first().click();
    await cbReady();
    await page.goBack();
    await page.waitForSelector(cSel, { timeout: 30_000 }).catch(() => null);
    ok("another page, then Back: the Contracts Coming soon page again", !!(await page.$(cSel)), page.url());
  } else {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${srv.base}/api/documents?op=upload&name=${encodeURIComponent(`Made up agreement ${i + 1}.pdf`)}`, { method: "POST", headers: { cookie: `rn_table=${srv.cookie}`, origin: srv.base, "content-type": "application/pdf" }, body: blankPdf() });
    if (!r.ok) console.log(`note: a made-up PDF upload answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
  await page.goto(`${srv.base}/?p=contracts`, { waitUntil: "load" });
  await page.waitForSelector("main .ct-chips [data-chip]", { timeout: 30_000 }).catch(() => null);
  const chips = page.locator("main .ct-chips [data-chip]");
  if (await chips.count()) {
    await page.locator('main .ct-chips [data-chip="drafts"]').click();
    await settle(400);
    ok("a Contracts filter picked is in the address", new URL(page.url()).searchParams.get("cf") === "drafts", page.url());
    await page.locator('aside.m-nav [data-nav="radar"]').first().click();
    await cbReady();
    await page.goBack();
    await page.waitForSelector("main .ct-chips [data-chip]", { timeout: 30_000 }).catch(() => null);
    await settle(800);
    ok("another page, then Back: Contracts is on Drafts again", (await page.locator('main .ct-chips [data-chip="drafts"]').getAttribute("aria-pressed")) === "true");
    for (let k = 0; k < 2; k++) for (let i = 0; i < (await chips.count()); i++) await chips.nth(i).click({ timeout: 3000 }).catch(() => null);
    await whole("every Contracts filter in quick turns: whole");
  } else ok("Contracts lists the made-up drafts, with its filters", false, "no filter chips on Contracts");
  }
} finally {
  await browser.close();
  await srv.stop();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
