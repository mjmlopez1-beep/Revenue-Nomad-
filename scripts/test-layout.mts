/**
 * The page layout audit (2026-12-07): three page templates, one top bar, one loading, empty and error state, six type
 * sizes, 8px spacing, and the fixes of that audit. Made-up data only: a made-up seed in a temporary folder, a local
 * `next start` and Chromium. Nothing leaves the machine.
 *
 *   npm run build && LAYOUT_PORT=7471 npx tsx scripts/test-layout.mts      exits 1 on any failure
 *
 * In process (source and pure functions):
 *   1. Templates: summary (Home), list (every list page), record (company, person, deal); the shared frames.
 *   2. The menu: Find and Contracts in the main menu; the gear holds account items only. Breadcrumbs follow the menu.
 *   3. One loading, one empty, one error state; the error state always has Try again.
 *   4. Six type sizes (12, 14, 16, 20, 28, 40) and 8px spacing steps as tokens; no stray font size in the styles.
 *   5. Rows: one main button, the rest in the three-dot menu; Watch says so; the Step banner on Home only; one credit
 *      offer per row; the company page is one record page; Send for signature waits; Remove this seat is guarded.
 * In Chromium, at 1440 and 390 wide, on every page of the menu:
 *   6. The page never scrolls sideways; every list page uses the list template; font sizes in use are the six;
 *      the menu shows Find and Contracts; nothing overlaps an avatar on My Network; headings are one line;
 *      one main button and at most one credit offer per row; Watch shows a confirmation; the company page has no
 *      Intelligence / Full record switch and no second People list; the Step banner shows on Home only; one lime
 *      main button per page.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import os from "node:os";
import path from "node:path";
import { findPlaywright } from "./perf-pages.mts";

const ROOT = path.join(import.meta.dirname, "..");
// The pages import their stylesheets: in this process a stylesheet is nothing.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const walk = (dir: string, ext: RegExp): string[] =>
  readdirSync(path.join(ROOT, dir)).flatMap((n) => {
    const f = path.join(dir, n);
    return statSync(path.join(ROOT, f)).isDirectory() ? walk(f, ext) : ext.test(n) ? [f] : [];
  });
const SIX = ["12px", "14px", "16px", "20px", "28px", "40px"];

/* ---------- 1. Templates ---------- */
console.log("\n1. Three page templates");
{
  const T = await import("../app/post/ui3/templates.ts");
  check("Home is the summary page", T.templateOf("today") === "summary");
  check("list pages default to the list template", ["radar", "network", "table", "warm", "people", "seats", "hiring", "pipeline", "workflows", "proposals", "contracts", "evidence", "peers", "messages", "find"].every((k) => T.templateOf(k) === "list"));
  check("account pages are record pages", ["settings", "billing"].every((k) => T.templateOf(k) === "record"));
  const fr = read("app/post/ui3/frames.tsx");
  check("the shared frames: PageShell, PageHead, TableScroll, RecordHead", ["PageShell", "PageHead", "TableScroll", "RecordHead"].every((n) => new RegExp(`export function ${n}\\b`).test(fr)));
  check("PageShell marks the template on main", /data-template=\{template\}/.test(fr) && /lt-\$\{template\}/.test(fr));
  for (const [f, t] of [["app/post/ui3/Home.tsx", "summary"], ["app/post/ui3/Company.tsx", "record"], ["app/post/ui3/Targets.tsx", "list"], ["app/post/ui3/Network.tsx", "list"], ["app/post/ui3/Crystal.tsx", "list"], ["app/post/ui3/Warm.tsx", "list"], ["app/post/people/People.tsx", "list"], ["app/post/hiring/HiringNow.tsx", "list"], ["app/post/shell/workbenchPage.tsx", "list"], ["app/post/ui3/work/parts.tsx", "list"]] as const)
    check(`${f}: on the ${t} template`, new RegExp(`template="${t}"`).test(read(f)));
  check("legacy pages in the shell get the template too", /lt lt-\$\{templateOf\(onScreen\)\}/.test(read("app/post/TradingPost.tsx")));
  check("tables scroll in their own box; the page never sideways", /overflow-x: auto/.test(read("app/post/ui3/frames.css")) && /\.lt-scroll/.test(read("app/post/ui3/frames.css")));
  check("headings one line: the title clamps with an ellipsis", /\.lt \.lt-title,[^{]*\{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/.test(read("app/post/ui3/frames.css")));
}

/* ---------- 2. The menu ---------- */
console.log("\n2. The menu and the breadcrumbs");
{
  const N = await import("../app/post/ui3/navGroups.ts");
  const g = N.UI3_GROUP_KEYS as Record<string, readonly string[]>;
  check("Find is retired: not in the menu (owner, 2026-12-15)", !Object.values(g).some((x) => x.includes("find")));
  check("Contracts is in the main menu (Work)", g.work.includes("contracts") && !g.more.includes("contracts"));
  check("the gear holds account items only", g.more.every((k) => ["plan", "settings", "metrics"].includes(k)), g.more);
  const mc = N.menuCrumbs("people", [{ label: "People" }], "All people", (k: string) => N.UI3_LABEL[k] ?? k);
  check("breadcrumbs follow the menu: Companies > People > the view", mc.crumbs.map((x: { label: string }) => x.label).join(">") === "Companies>People" && mc.title === "All people", mc);
  check("the top bar applies the menu's breadcrumbs", /menuCrumbs\(/.test(read("app/post/ui3/Frame.tsx")));
}

/* ---------- 3. States ---------- */
console.log("\n3. One loading, one empty, one error state");
{
  const s = read("app/post/states.tsx");
  check("Loading, Empty and Failed", /export function Loading\b/.test(s) && /export function Empty\b/.test(s) && /export function Failed\b/.test(s));
  check("Failed always has Try again (retry is required)", /retry: \(\) => void; mark/.test(s) && /data-retry/.test(s) && /Try again/.test(s));
  check("the list loading and failed states use them", /<Loading/.test(read("app/post/loadState.tsx")) && /<Failed/.test(read("app/post/loadState.tsx")));
  check("ui3 Wait, Empty and Failed delegate to them", /<Loading/.test(read("app/post/ui3/parts.tsx")) && /StEmpty|<Empty/.test(read("app/post/ui3/work/parts.tsx")) && /StFailed/.test(read("app/post/ui3/work/parts.tsx")));
  check("the first-load placeholder is light under the skin", /\.sk-u3\{background:#fbf9f4\}/.test(read("app/Root.tsx")) && !/sk-u3s/.test(read("app/Root.tsx")));
}

/* ---------- 4. Type and spacing tokens ---------- */
console.log("\n4. Six type sizes and 8px spacing");
{
  const g = read("app/globals.css");
  check("six type tokens", [12, 14, 16, 20, 28, 40].every((n) => new RegExp(`--m-fs-${n}: ${n}px`).test(g)) && !/--m-fs-(?!12|14|16|18|20|28|40)\d+/.test(g));
  // The side menu alone has its own sizes on a laptop and a wide screen (the approved menu, owner, 2026-12-23): 18px words, and the wordmark.
  const users18 = walk("app", /\.(css|tsx)$/).filter((f) => f !== "app/globals.css" && /--m-fs-18/.test(read(f)));
  check("18px is the side menu's alone", /--m-fs-18: 18px/.test(g) && users18.join() === "app/post/ui3/shell.css" && (read("app/post/ui3/shell.css").match(/var\(--m-fs-18\)/g) ?? []).length === 1, users18);
  check("spacing tokens in 8px steps", [1, 2, 3, 4, 5, 6].every((n) => new RegExp(`--m-sp-${n}: ${n * 8}px`).test(g)) && /--m-tap: 44px/.test(g));
  const stray: string[] = [];
  for (const f of ["app/globals.css", ...walk("app/post", /\.css$/)]) {
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of src.matchAll(/font-size:\s*([^;}\n]+)/g)) {
      const v = m[1].trim().replace(/\s*!important$/, "");
      if (/^var\(--m-fs-(12|14|16|20|28|40)\)$/.test(v) || /^var\(--fs, (12|14|16|20|28|40)px\)$/.test(v) || /^(inherit|0|1em|100%)$/.test(v) || SIX.includes(v)) continue;
      if (/^var\(--nv-(fs|word)\)$/.test(v) && /ui3\/shell\.css$/.test(f)) continue;
      // A proposal deck is the member's document, scaled with its slide (cqw), not the app's type.
      if (/cqw$/.test(v) && /deck\.css$/.test(f)) continue;
      stray.push(`${f}: ${v}`);
    }
  }
  check("no stray font size in the app's styles", !stray.length, stray.slice(0, 12));
  check("no mono font in the app's styles", !walk("app/post", /\.css$/).some((f) => /font-family:[^;]*\b(mono|monospace|Menlo|Consolas|Courier)/i.test(read(f).replace(/\/\*[\s\S]*?\*\//g, ""))));
}

/* ---------- 5. Rows, banners, the company page, Send and Remove ---------- */
console.log("\n5. One main button per row, and the rest of the audit");
{
  for (const f of ["Targets", "Crystal", "ActNow", "Lookalikes"]) {
    const s = read(`app/post/ui3/${f}.tsx`);
    check(`${f}: Refer it opens from the three-dot menu (no button of its own in the row)`, /<PassButton [^>]*open=\{[^}]+\} onClose=/.test(s) && !/<PassButton [^>]*className=/.test(s));
    check(`${f}: the three-dot menu has Refer it to a fractional`, /label: "Refer it to a fractional"/.test(s) && /<RowMenu/.test(s));
  }
  for (const f of ["Targets", "Crystal"]) check(`${f}: the first note opens from the menu, to the one way in (NextStepSheet)`, /\{sheet === "draft" && <NextStepSheet /.test(read(`app/post/ui3/${f}.tsx`)));
  check("Crystal Ball: Watch moved into the menu", /label: following \? "Watching" : "Watch"/.test(read("app/post/ui3/Crystal.tsx")) && !/aria-label=\{following \? `Watching/.test(read("app/post/ui3/Crystal.tsx")));
  const D = await import("../app/post/ui3/data.ts");
  check("Watch on: a short confirmation", D.watchWords("Following Acme.", true) === "Watching Acme.");
  check("Watch off: a short confirmation", D.watchWords("Stopped following Acme.", false) === "Stopped watching Acme.");
  check("useCoActs.follow says it with a toast", /toast\(watchWords\(/.test(read("app/post/ui3/data.ts")));
  const J = await import("../app/post/journey.ts");
  check("the checklist folds into the strip once 6 of 7 are done", J.journeyFolded({ done: 6, of: 7, next: {} as never }) && !J.journeyFolded({ done: 5, of: 7, next: {} as never }));
  check("the Step banner is on Home only, and can be closed", /p\.page === "home" && <StripInPage \/>/.test(read("app/post/ui3/Frame.tsx")) && /data-journey-close/.test(read("app/post/ui3/Journey.tsx")));
  const co = read("app/post/ui3/Company.tsx");
  check("one company page: no Intelligence / Full record switch", !/>\s*Intelligence\s*</.test(co) && !/>\s*Full record\s*</.test(co) && !/<Record\b/.test(co) && !/role="tab"/.test(co));
  const cp = read("app/post/company/CompanyPage.tsx");
  // Owner 2026-12-14: a locked company's head has one button, Unlock with its price, that unlocks it at once. No offer panel
  // ("Everything on file", what opens, what stays locked) and no "See what opens it".
  check("no second record under it (owner, Dec 22, 2026: one scroll), and never the open offer on the company page", !/embedded/.test(cp) && !/gateFor|CompanyPage/.test(co));
  const top = read("app/post/ui3/company/Top.tsx");
  // With the new Home (me.home4) the same button shows the price with a coin; without it, as before.
  // From Free's Slack post alone (RN_FREE_SLACK, ui.fromOne), credits and Pro stand side by side in its place.
  const FROM_SLACK = "ui.fromOne?.id === i.c.id && lockedPairOn(ui.me, true) ? <LockedPair id={i.c.id} /> : ";
  const usual = top.replace(FROM_SLACK, "");
  check("a locked company: the one Unlock button (lock, price) on the top card, no See what opens it", /\{locked \? \(\s*(?:\/\/[^\n]*\n\s*)?<UnlockCoButton i=\{i\} crystal=\{crystal\} coin=\{!!ui\.me\.home4\} \/>/.test(usual) && !/See what opens/.test(co + top) && !/<LockedPair /.test(co + usual));
  check("credits and Pro side by side there only for a member who came from Free's Slack post", top.split(FROM_SLACK).length === 2 && /fromOne/.test(read("app/post/TradingPost.tsx")));
  const ub = read("app/post/ui3/UnlockCoButton.tsx");
  check("the Unlock button: lime primary, the lock icon, Unlock · 2 credits, the record's own unlock, the wall when short, the limit when it binds", /className = "m-btn m-btn-primary"/.test(ub) && /<Ic n="lock" \/>/.test(ub) && /`Unlock · \$\{COMPANY_PRICE\} credits`/.test(ub) && /ui\.unlock\(\{ entity: "company", id, field: "identity" \}/.test(ub) && /<ZeroCredits /.test(ub) && /toast\(UNLOCK_LIMIT_SAY/.test(ub));
  const ed = read("app/post/proposalsPage/EditorFrame.tsx");
  check("Send for signature is secondary until the proposal is complete", /x\.complete === false \? "btn btn-lg" : "btn btn-pine btn-lg"/.test(ed) && /complete=\{!fixes\.length && !blanks\.length\}/.test(read("app/post/Proposals.tsx")));
  const se = read("app/post/Seats.tsx");
  check("Remove this seat: a guarded item in the seat's menu, then a confirm step", /role="menuitem" className="ys-notme" data-guarded/.test(se) && /setConfirm\(true\)/.test(se) && /Keep it/.test(se) && !/<button type="button" className="ys-notme" onClick=\{\(\) => setConfirm\(true\)\}>/.test(se));
}

/* ---------- 6. In Chromium ---------- */
console.log("\n6. Every page at 1440 and 390, in Chromium (made-up data)");
const pw = findPlaywright();
if (!pw) console.log("SKIP the pages: Playwright is not installed (npm i -g playwright)");
const BUILT = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
if (!BUILT) console.log("SKIP the pages: no build (npm run build)");
if (pw && BUILT) {
  const PORT = Number(process.env.LAYOUT_PORT || 7471);
  const BASE = `http://localhost:${PORT}`;
  const TOKEN = "tok-ci-qa63-cxre0000";
  const dir = mkdtempSync(path.join(os.tmpdir(), "rn-layout-"));
  const seedFile = path.join(dir, "seed.json");
  spawnSync(process.execPath, [path.join(ROOT, "scripts/make-test-seed.mjs"), seedFile], { cwd: ROOT, stdio: "ignore" });
  spawnSync(process.execPath, [path.join(ROOT, "scripts/test-journey.mjs"), "--state", seedFile, path.join(dir, "intel.json")], { cwd: ROOT, stdio: "ignore" });
  // A company nobody decides at on file: no people, no seats, nobody's connection. Its next step has three buttons.
  {
    const s = JSON.parse(readFileSync(seedFile, "utf8"));
    s.companies.push({ ...s.companies[1], id: "c_qalone", fields: { ...s.companies[1].fields, name: "Lonelyqa Works", website: "lonelyqa.example" } });
    writeFileSync(seedFile, JSON.stringify(s));
  }
  const env: NodeJS.ProcessEnv = { ...process.env, RN_INTEL_SEED: seedFile, RN_DATA_DIR: dir, RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "admin-qa@example.com", RN_SCAN_TEST: "1", RN_CRON_SECRET: "qa-cron", RN_LOGO_LOOKUP: "off", RN_FREE_COMPANY: "off", RN_UI3: "on", RN_WORKFLOWS: "1", RN_PROPOSALS2: "1", RN_CONTRACTS2: "1", RN_SCHEDULER: "0", RN_DIGEST: "0" };
  for (const k of ["RESEND_API_KEY", "STRIPE_SECRET_KEY", "RN_BILLING", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT"]) delete env[k];
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  try {
    let up = false;
    for (let k = 0; k < 120 && !up; k++) {
      try {
        up = (await fetch(`${BASE}/api/health`)).ok;
      } catch {}
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    check("the server is up on made-up data", up);
    const H = { "content-type": "application/json", origin: BASE, cookie: `rn_table=${TOKEN}` };
    // Made-up connections with long names (My Network's overlap check), and a few companies opened.
    const seed = JSON.parse(readFileSync(seedFile, "utf8")) as { companies: { fields: { name: string } }[] };
    const firsts = ["Alexandrina", "Bartholomew", "Cassiopeia", "Demetrius", "Evangeline", "Fitzgerald", "Gwendolyn", "Hieronymus"];
    const csv = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", ...firsts.map((f, i) => `${f},Montgomery-Wellingtonqa${i},https://www.linkedin.com/in/qa-layout-${i},${f.toLowerCase()}.qa${i}@example.com,${seed.companies[(i * 5) % seed.companies.length].fields.name},${i % 3 ? "Chief Revenue Officer and Head of Global Partnerships" : "CEO"},0${i + 1} Mar 2024`)];
    await fetch(`${BASE}/api/paths`, { method: "POST", headers: H, body: JSON.stringify({ op: "import", csv: csv.join("\n") }) });
    const v = (await (await fetch(`${BASE}/api/table`, { headers: H })).json()) as { companies: { id: string; hidden?: boolean; engagements?: unknown[] }[] };
    const post = async (action: object) => (await fetch(`${BASE}/api/table`, { method: "POST", headers: H, body: JSON.stringify({ action }) })).ok;
    // The one company with no seats (the server gives it an id of its own), opened first, while there are credits.
    const ALONE = v.companies.find((c) => !c.engagements?.length)?.id ?? "";
    await post({ type: "unlock", entity: "company", id: ALONE, field: "identity" });
    let opened = 0;
    for (const c of v.companies) if (c.hidden && c.id !== ALONE && opened < 8 && (await post({ type: "unlock", entity: "company", id: c.id, field: "identity" }))) opened++;
    // Targets in the pipeline: that one's page shows its next step, and Evidence Bank has companies to match a case study to.
    check("a company nobody decides at on file is one of the member's targets", await post({ type: "pipeline.add", companyIds: [ALONE] }));
    await post({ type: "pipeline.add", companyIds: v.companies.slice(0, 8).map((c) => c.id) });
    const coId = v.companies[0]?.id;

    const PAGES: [string, string][] = [["today", "/"], ["radar", "/?p=radar"], ["find", "/?p=find"], ["network", "/?p=network"], ["companies", "/?p=table"], ["warm", "/?p=warm"], ["people", "/?t=people"], ["engagements", "/?t=seats"], ["hiring", "/?v=hiring&t=seats"], ["rates", "/?p=rates"], ["pipeline", "/?p=pipeline"], ["yourseats", "/?p=seats"], ["alerts", "/?p=workflows"], ["proposals", "/?p=proposals"], ["contracts", "/?p=contracts"], ["evidence", "/?p=evidence"], ["fractionals", "/?p=peers"], ["messages", "/?p=messages"], ["settings", "/?p=settings"], ["credits", "/?p=credits"], ...(coId ? ([["company", `/?c=${coId}`]] as [string, string][]) : [])];
    const LISTS = new Set(["radar", "find", "network", "companies", "warm", "people", "engagements", "hiring", "rates", "pipeline", "yourseats", "alerts", "proposals", "contracts", "evidence", "fractionals", "messages"]);
    const br = await pw.chromium.launch();
    for (const w of [1440, 390]) {
      const ctx = await br.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 }, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: TOKEN, url: BASE }]);
      const pg = await ctx.newPage();
      const bad: Record<string, string[]> = { scroll: [], template: [], sizes: [], heads: [], rows: [], credits: [], lime: [], strip: [] };
      for (const [k, href] of PAGES) {
        await pg.goto(BASE + href, { waitUntil: "networkidle" });
        await pg.waitForFunction(() => !document.querySelector("[data-state='loading'], .u3-wait"), null, { timeout: 15_000 }).catch(() => {});
        await pg.waitForTimeout(600);
        const r = await pg.evaluate((SIX) => {
          const de = document.documentElement;
          const main = document.querySelector<HTMLElement>("main[data-template]") ?? document.querySelector<HTMLElement>("main");
          const off: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>("body *")) {
            const rect = el.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2 || !el.getClientRects().length) continue;
            if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === "hidden" || cs.opacity === "0" || el.closest(".sr-only,[aria-hidden='true']")) continue;
            // The side menu's words and wordmark have their own approved sizes (18 and 30px here; owner, 2026-12-23). Nothing else does.
            if (el.matches("aside.m-nav .u3-nl") ? cs.fontSize === "18px" : el.matches("aside.m-nav .u3-bw") && cs.fontSize === "30px") continue;
            if (cs.fontSize !== "0px" && !SIX.includes(cs.fontSize)) off.push(`${cs.fontSize} ${el.tagName}.${String(el.className).slice(0, 40)} "${el.textContent!.trim().slice(0, 20)}"`);
          }
          const title = document.querySelector<HTMLElement>(".lt-title");
          const tl = title ? title.getBoundingClientRect().height / (parseFloat(getComputedStyle(title).lineHeight) || 36) : 1;
          // A row's buttons: one main (filled) button at most, and at most one credit offer.
          const rows = [...document.querySelectorAll<HTMLElement>(".m-rowact, .op-acts")].filter((x) => x.getClientRects().length);
          const many = rows.filter((x) => [...x.querySelectorAll<HTMLElement>(".m-btn:not(.m-btn-done)")].filter((b) => b.getClientRects().length).length > 1).map((x) => x.innerText.replace(/\s+/g, " ").slice(0, 60));
          const offers = rows.filter((x) => [...x.querySelectorAll<HTMLElement>("button, a")].filter((b) => b.getClientRects().length && /\bcredits?\b|Open for/i.test(b.innerText)).length > 1).map((x) => x.innerText.replace(/\s+/g, " ").slice(0, 60));
          // One lime (main) button per view: count the lime-filled buttons and links on the page, outside sheets and dialogs.
          const lime = [...(main ?? document.body).querySelectorAll<HTMLElement>("button, a")]
            .filter((b) => b.getClientRects().length && !b.closest(".m-sheet, [role='dialog'], .sr-only") && getComputedStyle(b).backgroundColor === "rgb(201, 242, 77)")
            // Home's daily loop (the approved mockup, owner Dec 21, 2026): each company has its one lime action, Add to pipeline on
            // a pick and the way in on a target, one a row; nothing else on Home is lime beside them.
            .filter((b) => { const row = b.closest(".dl [data-pick], [data-target]"); return !row || [...row.querySelectorAll<HTMLElement>("button, a")].filter((x) => getComputedStyle(x).backgroundColor === "rgb(201, 242, 77)").length > 1; })
            .map((b) => b.innerText.replace(/\s+/g, " ").trim().slice(0, 40));
          return { sw: de.scrollWidth, cw: de.clientWidth, tpl: main?.dataset.template ?? null, off: off.slice(0, 4), tl, many, offers, lime, loop: !!document.querySelector("[data-day-head]"), empty: !!document.querySelector("[data-empty-go]") && !document.querySelector(".dl [data-pick]"), strip: !!document.querySelector(".jr-strip") };
        }, SIX);
        if (r.sw > r.cw) bad.scroll.push(`${k} ${r.sw}>${r.cw}`);
        if ((LISTS.has(k) && r.tpl !== "list") || (k === "today" && r.tpl !== "summary") || (k === "company" && r.tpl !== "record")) bad.template.push(`${k}:${r.tpl}`);
        if (r.off.length) bad.sizes.push(`${k}: ${r.off.join("; ")}`);
        if (w > 500 && r.tl > 1.5) bad.heads.push(`${k} ${r.tl.toFixed(2)}`);
        if (r.many.length) bad.rows.push(`${k}: ${r.many[0]}`);
        if (r.offers.length) bad.credits.push(`${k}: ${r.offers[0]}`);
        // A day with nothing to add has no pick on the page: its one next step is the one lime button.
        if (r.lime.length > (r.loop && !r.empty ? 0 : 1)) bad.lime.push(`${k}: ${r.lime.join(" | ")}`);
        if (k !== "today" && r.strip) bad.strip.push(k);
      }
      check(`${w}: no page scrolls sideways`, !bad.scroll.length, bad.scroll);
      check(`${w}: every list page uses the list template (Home summary, a company the record)`, !bad.template.length, bad.template);
      check(`${w}: font sizes in use are the six`, !bad.sizes.length, bad.sizes);
      if (w > 500) check(`${w}: page headings are one line`, !bad.heads.length, bad.heads);
      check(`${w}: one main button per row`, !bad.rows.length, bad.rows);
      check(`${w}: at most one credit offer per row`, !bad.credits.length, bad.credits);
      check(`${w}: one lime main button per page`, !bad.lime.length, bad.lime);
      check(`${w}: the Step banner never shows off Home`, !bad.strip.length, bad.strip);

      if (w > 500) {
        // The menu: Contracts, and no Find (retired 2026-12-15); the gear, account items only.
        await pg.goto(BASE + "/", { waitUntil: "networkidle" });
        const nav = await pg.evaluate(() => [...document.querySelectorAll(".m-nav [data-nav]")].map((a) => a.getAttribute("data-nav")));
        check("the menu shows Contracts and no Find", !nav.includes("find") && nav.includes("contracts"), nav);
        await pg.click(".m-gear");
        const gear = await pg.evaluate(() => [...document.querySelectorAll(".u3-gear [role='menuitem']")].map((b) => b.textContent!.trim()));
        check("the gear holds account items only", gear.length > 0 && !gear.some((t) => /^(Find|Contracts|Pipeline|Messages)$/.test(t)), gear);
        await pg.keyboard.press("Escape");
        // Breadcrumbs match the highlighted menu item.
        // People is a view of Companies (owner, Dec 22, 2026): the menu marks Companies.
        for (const [k, href, crumb] of [["companies", "/?t=people", "People"], ["contracts", "/?p=contracts", "Contracts"], ["warm", "/?p=network", "Warm Paths"]]) {
          await pg.goto(BASE + href, { waitUntil: "networkidle" });
          await pg.waitForTimeout(500);
          const m = await pg.evaluate(() => ({ crumbs: [...document.querySelectorAll(".m-crumb")].map((e) => e.textContent!.trim()).join(" "), cur: document.querySelector(".m-nav [aria-current='page']")?.getAttribute("data-nav") ?? null }));
          check(`${k}: the breadcrumb names the highlighted menu item`, m.crumbs.includes(crumb) && m.cur === k, m);
        }
        // Watch shows a short confirmation (Companies, the first row's menu).
        await pg.goto(BASE + "/?p=table", { waitUntil: "networkidle" });
        await pg.waitForTimeout(800);
        const more = pg.locator(".m-rowact .m-more").first();
        if (await more.count()) {
          await more.click();
          await pg.locator(".m-menu [role='menuitem']", { hasText: /^Watch/ }).first().click();
          const said = await pg.waitForFunction(() => /Watching .+\.|Stopped watching .+\./.test(document.querySelector(".toasts")?.textContent ?? ""), null, { timeout: 6000 }).then(() => true, () => false);
          check("Watch on or off shows a short confirmation", said);
        } else check("Companies has a row menu", false);
      }

      // My Network: nothing overlaps an avatar.
      await pg.goto(BASE + "/?p=network", { waitUntil: "networkidle" });
      await pg.waitForTimeout(800);
      // The people list starts folded under People you know (N) (owner, 2026-12-11): opened, it still overlaps nothing.
      await pg.locator('[data-nw-fold="closed"] [data-nw-fold-toggle]').first().click({ timeout: 5000 }).catch(() => {});
      await pg.waitForTimeout(400);
      const overlap = await pg.evaluate(() => {
        const hits: string[] = [];
        for (const row of document.querySelectorAll<HTMLElement>(".nw-p")) {
          const av = row.querySelector<HTMLElement>(".m-av, .pc-btn, [class*='av']");
          if (!av) continue;
          const a = av.getBoundingClientRect();
          for (const el of row.querySelectorAll<HTMLElement>("b, small, span, p")) {
            if (av.contains(el) || el.contains(av)) continue;
            const b = el.getBoundingClientRect();
            if (!b.width || !b.height) continue;
            if (b.left < a.right - 1 && b.right > a.left + 1 && b.top < a.bottom - 1 && b.bottom > a.top + 1) hits.push(el.textContent!.trim().slice(0, 30));
          }
        }
        return { rows: document.querySelectorAll(".nw-p").length, hits };
      });
      check(`${w}: Warm Paths' People you know has rows, and nothing overlaps an avatar`, overlap.rows > 0 && !overlap.hits.length, overlap);
      const openLime = await pg.evaluate(() => [...document.querySelectorAll<HTMLElement>("main button, main a")].filter((b) => b.getClientRects().length && !b.closest(".m-sheet,[role='dialog']") && getComputedStyle(b).backgroundColor === "rgb(201, 242, 77)").map((b) => b.innerText.trim().slice(0, 30)));
      check(`${w}: Warm Paths with People you know open, still at most one lime (nothing in People you know is lime)`, openLime.length <= 1, openLime);

      // The company page: one record page, each person once.
      if (coId) {
        await pg.goto(`${BASE}/?c=${coId}`, { waitUntil: "networkidle" });
        await pg.waitForTimeout(1500);
        const co = await pg.evaluate(() => ({
          switch: [...document.querySelectorAll("[role='tab']")].some((t) => /^(Intelligence|Full record)$/.test(t.textContent!.trim())),
          record: document.querySelectorAll("[data-co-people]").length === 1,
          peopleTab: [...document.querySelectorAll(".co-tabs .co-tab")].some((t) => /^People/.test(t.textContent!.trim())),
          tpl: document.querySelector<HTMLElement>("main[data-template]")?.dataset.template ?? null,
        }));
        check(`${w}: the company page is one record page with no second People list`, !co.switch && co.record && !co.peopleTab && co.tpl === "record", co);
        // A target nobody decides at on file: its next step has three buttons (Find who decides, Not now, Add a contact), each at least as wide as its words.
        await pg.goto(`${BASE}/?c=${ALONE}`, { waitUntil: "networkidle" });
        await pg.locator(".cop-top .cop-acts button", { hasText: "Add a contact" }).waitFor({ timeout: 15_000 }).catch(() => {});
        const acts = await pg.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".cop-top .cop-acts .m-btn")].map((b) => {
            const r = document.createRange();
            r.selectNodeContents(b);
            const [t, x] = [r.getBoundingClientRect(), b.getBoundingClientRect()];
            return { t: b.innerText.trim(), fits: t.left >= x.left && t.right <= x.right && t.top >= x.top && t.bottom <= x.bottom };
          }),
        );
        check(`${w}: the company's next step with three buttons, every word inside its button`, acts.length === 3 && acts.every((x) => x.fits), acts);
      }
      await ctx.close();
    }
    await br.close();
  } finally {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
