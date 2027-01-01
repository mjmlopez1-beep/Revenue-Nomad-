/**
 * The Companies page (RN_NEED) in a real browser, on made-up companies: the chips add up, a filter and an order hold, Not now and its
 * Undo, columns, cards or table kept, a saved view opened again, Free's names hidden, the way back from Full table, and a phone.
 *
 *   npx next build && npx tsx scripts/test-companies-page.mts     exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
const N = 60;
const DAY = 86_400_000, NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dago = (d: number) => ago(d).slice(0, 10);
const dir = mkdtempSync(path.join(tmpdir(), "rn-copage-"));
const A = ["Alderbrook", "Birchwell", "Coppervale", "Dunmere", "Harborline", "Juniper", "Kestrel", "Larkfield", "Millbrook", "Norwood", "Pinecrest", "Halcyon", "Vossbrook", "Wrenfold", "Quillmere", "Tallowby", "Fernhill", "Copperleaf", "Merrowfield"];
const B = ["Labs", "Software", "Health", "Freight", "Data", "Field", "Bio", "Energy", "AI", "Dental", "Supply", "Robotics", "Systems", "Logistics", "Group", "Works", "Security", "Learning", "Foods", "Travel", "Media", "Homes", "Finance", "Tools"];
const IND = ["SaaS", "Healthcare", "Fintech", "Logistics", "Manufacturing"], SIZE = ["11–50", "51–200", "201–500"], HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Chicago, IL", "Seattle, WA", "Atlanta, GA", "Toronto, Canada"];
const total = 160;
// 19 and 24 share no factor: every pair comes once in 456.
const cos = Array.from({ length: total }, (_, k) => ({ id: `c_${k}`, name: `${A[k % A.length]} ${B[k % B.length]}`, k }));
const role = (t: string, f: string, d: number, more = {}) => ({ t, u: `https://jobs.example/${encodeURIComponent(t)}/${d}`, s: dago(d), f, ...more });
const careerRoles: Record<string, unknown> = {}, scanned: Record<string, unknown> = {}, arrivals: unknown[] = [], departures: unknown[] = [], eng: unknown[] = [], csv: unknown[] = [];
const FIRST = ["Renee", "Marcus", "Dana", "Vera", "Quinn", "Rowan", "Avery", "Sage"], LAST = ["Oduya", "Bell", "Whitfield", "Tran", "Hale", "Moreno", "Silva", "Brooks"];
const know = (c: { name: string; k: number }, t = "VP Marketing") => csv.push({ n: `${FIRST[c.k % 8]} ${LAST[Math.floor(c.k / 8) % 8]}`, c: c.name, t, e: `p${c.k}@people.example` });
let e = 0;
const hired = (id: string, fn: string, start: string, type = "Fractional") => eng.push({ id: `e_${e++}`, companyId: id, verified: false, fields: { source: "Member success story", operator: `${FIRST[e % 8]} Past`, role: `${type} ${fn} leader`, function: fn, type, start, end: "2026-10", status: "Ended" } });
cos.forEach((c) => {
  if (c.k % 3 === 1) hired(c.id, ["Marketing", "Finance", "Operations"][Math.floor(c.k / 3) % 3], `2025-${String(1 + (c.k % 12)).padStart(2, "0")}`, ["Fractional", "Fractional", "Interim", "Advisory"][c.k % 4]);
  if (c.k % 9 === 1) hired(c.id, ["Marketing", "Finance"][c.k % 2], "2024-05");
  if (c.k >= N) return;
  const d = 1 + (c.k * 3) % 26;
  switch (c.k % 7) {
    case 0: eng.push({ id: `o_${c.k}`, companyId: c.id, verified: false, fields: { source: "Job posting", function: "RevOps", role: c.k % 2 ? "Fractional Head of RevOps" : "Fractional VP of RevOps", type: "Fractional", status: "Open role" } }); scanned[`k_${c.k}`] = { engagementId: `o_${c.k}`, companyId: c.id, firstSeen: ago(d), lastSeen: ago(0.2), closedAt: null, url: `https://jobs.example/o_${c.k}`, source: "board", postedAt: c.k % 2 ? ago(d + 1) : null }; break;
    case 1: careerRoles[c.id] = { at: ago(1), roles: [role(["VP of Sales", "Chief Revenue Officer", "Head of Sales", "VP of RevOps"][Math.floor(c.k / 7) % 4], Math.floor(c.k / 7) % 4 === 3 ? "RevOps" : "Sales", d, { l: 1 })] }; break;
    case 2: arrivals.push({ companyId: c.id, fn: ["Sales", "Executive", "Marketing"][Math.floor(c.k / 7) % 3], kind: "full-time", level: "VP", at: ago(d) }); break;
    case 3: careerRoles[c.id] = { at: ago(1), roles: [role("HubSpot to Salesforce Migration Analyst", "RevOps", d), role("Salesforce Administrator, CRM Migration", "RevOps", d + 1)] }; break;
    case 4: careerRoles[c.id] = { at: ago(1), roles: Array.from({ length: 1 + (Math.floor(c.k / 7) % 4) }, (_, i) => role(["Revenue Operations Manager", "Sales Operations Analyst", "CRM Administrator", "Revenue Operations Analyst"][i], "RevOps", d + i, i ? {} : { c: { first: true } })) }; break;
    case 5: departures.push({ companyId: c.id, fn: "RevOps", kind: "full-time", level: "VP", at: ago(d) }); break;
    case 6: know(c); break;
  }
  if (c.k % 4 === 0) know(c, "Head of Growth");
});
const icp = { industries: IND, employees: SIZE, revenue: [], countries: [] };
const people = [["pro", "Vera Tran"], ["free", "Marcus Bell"]];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(300), members: people.map(([k, name]) => ({ id: `m_${k}`, name, email: `${k}@example.com`, title: "Fractional VP of RevOps", token: `tok-co-${k}-000001` })),
  companies: cos.map((c) => ({ id: c.id, fields: { name: c.name, website: `${c.id.slice(2)}-co.example`, industry: IND[c.k % 5], employees: SIZE[c.k % 3], revenue: "$5M–$20M", hq: HQ[c.k % 7] } })), engagements: eng, contacts: [] }));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: { m_pro: ago(1), m_free: ago(1) },
  profiles: { m_pro: { function: "RevOps", title: "Fractional VP of RevOps", onboarded: true, icp }, m_free: { function: "RevOps", title: "Fractional VP of RevOps", onboarded: true, icp } },
  scan: { lastRunAt: ago(0.2), sources: [], roles: scanned }, careerRoles, leaders: {}, leaderArrivals: arrivals, leaderDepartures: departures, paths: { m_pro: { csv: { at: ago(1), skipped: 0, rows: csv } }, m_free: { csv: { at: ago(1), skipped: 0, rows: csv.slice(0, 3) } } },
  billing: { members: { m_pro: { proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: "sub_pro" }, m_free: { trialStartedAt: ago(30), trialEndsAt: ago(16) } }, events: [], payments: [], ended: [] } }));
const PORT = 6000 + Math.floor(Math.random() * 1500), BASE = `http://localhost:${PORT}`;
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RN_|STRIPE_|GOOGLE_|DATABASE|RESEND_)/.test(k)));
const srv = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...env, RN_NEED: "1", RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "co-shot-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_SCHEDULER: "0", RN_UI3: "on", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_madeup", STRIPE_WEBHOOK_SECRET: "whsec_madeup", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y" } as NodeJS.ProcessEnv, stdio: ["ignore", "ignore", "pipe"] });
srv.stderr?.on("data", (d) => process.env.SHOT_DEBUG && process.stderr.write(d));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
try {
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch {} await wait(500); }
  const pw = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  const browser = await pw.chromium.launch();
  let passed = 0, failed = 0;
  const check = (name: string, ok: boolean, got?: unknown) => (ok ? passed++ : failed++, console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 500)}`}`));
  type Page = import("playwright").Page;
  const errors: string[] = [];
  const open = async (who: string, w = 1440, h = 900) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addCookies([{ name: "rn_table", value: `tok-co-${who}-000001`, url: BASE }]);
    const page: Page = await ctx.newPage();
    page.on("pageerror", (x: Error) => void errors.push(x.message));
    await page.goto(`${BASE}/?p=table&t=companies`, { waitUntil: "domcontentloaded" });
    await page.locator(".cg3-hero").waitFor({ timeout: 60000 });
    return { ctx, page };
  };
  const num = async (page: Page, sel: string) => Number(((await page.locator(sel).first().getAttribute("data-count")) ?? "").replace(/,/g, ""));
  const till = async (f: () => Promise<boolean>, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(150)) if (await f().catch(() => false)) return true; return false; };
  const tab = (page: Page, k: string) => page.locator(`.cg3-tabs [data-tab="${k}"]`).click();
  {
    const { W } = await import("../app/post/ui3/companies/words");
    const { metOn } = await import("../lib/idealClient");
    const { coFitFacts } = await import("../app/post/model");
    const v = (x: string) => ({ s: "value", v: x });
    const met = metOn({ industries: ["SaaS"], employees: ["51-200"], revenue: [], countries: [] } as never, coFitFacts({ cells: { industry: v("SaaS"), employees: v("51-200") } } as never));
    check("a strong fit with no news says which parts match", W.matches(met) === "Matches your ideal client on industry and size" && W.matches(["size"]) === "Matches your ideal client on size" && W.matches([]) === "Matches your ideal client", met);
    check("the table says it in full in its narrow column", W.matchesShort(W.matches(met)) === "Matches on industry and size" && W.matchesShort("Hiring a VP Sales") === "Hiring a VP Sales");
  }
  {
    const { ctx, page } = await open("pro");
    const n = await num(page, '.cg3-tabs [data-tab="opps"]');
    const chips = await page.locator(".cg3-sigs [data-sig]").evaluateAll((xs) => xs.map((x) => Number(x.getAttribute("data-count"))));
    check("the chips add up to Opportunities, and none is 0", n > 40 && chips.reduce((a, b) => a + b, 0) === n && chips.every((x) => x > 0), { n, chips });
    check("every card has a headline and one button", await page.locator(".cg3-card").evaluateAll((xs) => xs.length > 10 && xs.every((x) => !!x.querySelector("h2")?.textContent && x.querySelectorAll("button").length === 1)));
    check("no card says Strong fit alone", await page.locator(".cg3-card h2").evaluateAll((xs) => xs.every((x) => x.textContent !== "Strong fit")));
    check("the star says what it is, to a mouse and a screen reader", await page.locator(".cg3-star").first().evaluate((x) => x.getAttribute("title") === "Fractional Friendly" && x.getAttribute("aria-label") === "Fractional Friendly"));
    const sys = await num(page, '.cg3-sigs [data-sig="systems"]');
    await page.locator('.cg3-sigs [data-sig="systems"]').click();
    check("a chip lists as many as it says, all of its kind", await till(async () => (await page.locator(".cg3-body [data-sig]").count()) === sys && (await page.locator('.cg3-body [data-sig="systems"]').count()) === sys), sys);
    await page.locator('.cg3-sigs button[aria-pressed]').first().click();
    await till(async () => (await page.locator(".cg3-body [data-sig]").count()) > sys);

    const order = () => page.locator(".cg3-body [data-row]").evaluateAll((xs) => xs.map((x) => [x.getAttribute("data-row"), x.getAttribute("data-sig")] as [string, string]));
    const cards = [((await page.locator("[data-hero]").getAttribute("data-hero")) ?? "") as string, ...(await order()).map((x) => x[0])];
    const kinds = [await page.locator("[data-hero]").getAttribute("data-sig"), ...(await order()).map((x) => x[1])].slice(0, 9);
    check("the first screen: never three of a kind in a row", kinds.length === 9 && new Set(kinds).size > 2 && kinds.every((k, i) => i < 2 || k !== kinds[i - 1] || k !== kinds[i - 2]), kinds);

    const first = await page.locator("[data-hero]").getAttribute("data-hero");
    await page.locator(".cg3-hero .cg3-ln").click();
    check("Not now: the company goes, and the count with it", await till(async () => (await page.locator("[data-hero]").getAttribute("data-hero")) !== first && (await num(page, '.cg3-tabs [data-tab="opps"]')) === n - 1));
    const kept = () => Object.values((JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).moves?.m_pro?.snoozed ?? {}) as Record<string, string>);
    check("  for good, not for a week", await till(async () => kept().length === 1 && Date.parse(kept()[0]) > NOW + 50 * 365 * DAY), kept());
    await page.getByRole("button", { name: "Undo" }).first().click();
    check("  Undo brings it back", await till(async () => (await num(page, '.cg3-tabs [data-tab="opps"]')) === n && (await page.locator("[data-hero]").getAttribute("data-hero")) === first));

    await page.locator(".cg3-face button").nth(1).click();
    check("Table: a row a company, 50 at a time", await till(async () => (await page.locator(".cg3-tw tbody tr").count()) >= Math.min(50, n)));
    check("  in the cards' order", (await order()).slice(0, 20).map((x) => x[0]).join() === cards.slice(0, 20).join(), [(await order()).slice(0, 6), cards.slice(0, 6)]);
    check("  every row that says a role is open has its day", await page.locator(".cg3-tw tbody tr").evaluateAll((xs) => { const r = xs.filter((x) => /^Hiring an? fractional/.test(x.children[1].textContent ?? "")); return r.length > 3 && r.every((x) => /^[A-Z][a-z]{2} \d{1,2}(?:, \d{4})?$/.test(x.children[2].textContent ?? "")); }));
    check("  the page itself never scrolls sideways", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.locator(".cg3-tw th button", { hasText: "Date" }).click();
    check("  a heading sorts the whole tab", await till(async () => (await page.locator('.cg3-tw th[aria-sort="descending"]').textContent())!.includes("Date")));
    await page.locator(".cg3-filters button", { hasText: "Columns" }).click();
    await page.locator(".cg3-pop [role=checkbox]", { hasText: "Latest seat" }).click();
    check("  a column of the full table can be added", await till(async () => (await page.locator(".cg3-tw th", { hasText: "Latest seat" }).count()) === 1));
    await page.keyboard.press("Escape");
    const gaps = await num(page, '.cg3-sigs [data-sig="gap"]');
    await page.locator('.cg3-sigs [data-sig="gap"]').click();
    await till(async () => (await page.locator(".cg3-tw tbody tr").count()) === gaps);
    await page.locator(".cg3-filters button", { hasText: "Save view" }).click();
    await page.locator(".cg3-pop, [role=dialog]").locator("input").first().fill("My gaps");
    await page.locator("[role=dialog] button", { hasText: "Save view" }).last().click();
    check("Save view keeps it", await till(async () => (await page.locator(".cg3-filters button[aria-haspopup]", { hasText: "Save view" }).count()) === 1));
    await page.reload({ waitUntil: "domcontentloaded" });
    check("after a reload: still the table, its column, its chip and its order", await till(async () => (await page.locator(".cg3-tw tbody tr").count()) === gaps && (await page.locator(".cg3-tw th", { hasText: "Latest seat" }).count()) === 1 && (await page.locator('.cg3-sigs [data-sig="gap"]').getAttribute("aria-pressed")) === "true"));
    await tab(page, "all");
    check("All: no number on its tab or its chips", await till(async () => (await page.locator('.cg3-sigs [data-sig="systems"]').count()) === 1 && (await page.locator('.cg3-tabs [data-tab="all"] em, .cg3-sigs em').count()) === 0));
    await page.locator(".cg3-filters button", { hasText: "Save view" }).click();
    await page.locator(".cg3-pop button", { hasText: "My gaps" }).click();
    check("the saved view opens as it was saved", await till(async () => (await page.locator('.cg3-tabs [data-tab="opps"]').getAttribute("aria-selected")) === "true" && (await page.locator(".cg3-tw tbody tr").count()) === gaps));

    await page.locator(".cg3-face button").first().click();
    await tab(page, "friendly");
    check("Fractional Friendly says who was hired, never a signal", await till(async () => /^Hired \d+ fractional/.test((await page.locator(".cg3-card h2").first().textContent()) ?? "") && (await page.locator(".cg3-card [data-co-act]").first().textContent()) === "View company"));
    await page.locator(".cg3-filters button", { hasText: "Repeat hires" }).click();
    check("  Repeat hires: its heading and its companies", await till(async () => { const m = /^(\d+) companies have hired more than one fractional$/.exec((await page.locator(".cg3-title").textContent()) ?? ""); return !!m && (await page.locator(".cg3-card").count()) === Math.min(50, Number(m[1])); }));
    await tab(page, "watching");
    check("Watching with nothing in it says so, with one way on", await till(async () => (await page.locator("[data-empty] h2").textContent()) === "You aren\u2019t watching any companies yet."));
    await page.locator("[data-empty] button").click();
    check("  See all companies opens All", await till(async () => (await page.locator('.cg3-tabs [data-tab="all"]').getAttribute("aria-selected")) === "true"));
    const fulls = page.locator(".cg3 button:visible", { hasText: /^Full table$/ });
    check("Full table is one button, in the row with Sort", (await fulls.count()) === 1 && (await page.locator(".cg3-rt button:visible", { hasText: /^Full table$/ }).count()) === 1);
    await page.locator(".cg3-face button").last().click();
    const beside = await till(async () => (await page.locator(".cg3-rt > *").evaluateAll((l) => l.map((x) => (x as HTMLElement).innerText.trim()).join("|"))).startsWith("Columns|Full table"));
    check("  and beside Columns on the table", beside);
    await fulls.first().click();
    check("Full table opens the full table", await till(async () => (await page.locator(".cg3").count()) === 0 && (await page.locator(".u3-tg, .wb, [data-workbench]").count()) > 0));
    const isBack = async () => (await page.locator(".cg3 .cg3-tw, .cg3 .cg3-card").count()) > 0;
    await page.goBack();
    check("  the browser's Back is Companies", await till(isBack));
    await fulls.first().click();
    await page.getByRole("button", { name: "Back to Companies" }).click();
    check("  and so is Back to Companies", await till(isBack));
    await page.goForward();
    check("  Forward is the full table again", await till(async () => (await page.locator(".cg3").count()) === 0 && (await page.getByRole("button", { name: "Back to Companies" }).count()) === 1));
    // The address is written a moment after a tap. Full table tapped before then: Back is still the tab they were on, with its companies.
    await page.getByRole("button", { name: "Back to Companies" }).click();
    await till(isBack);
    for (const ms of [0, 100, 200]) {
      await tab(page, "watching");
      await till(async () => page.url().includes("v=following"));
      const quick = await page.evaluate(async (wait) => {
        document.querySelector<HTMLElement>("[data-empty] button")!.click();
        await new Promise((r) => setTimeout(r, wait));
        const old = window.location.search.includes("v=following");
        [...document.querySelectorAll<HTMLElement>(".cg3 button")].find((x) => x.textContent === "Full table")!.click();
        return old;
      }, ms);
      await page.getByRole("button", { name: "Back to Companies" }).click();
      await till(isBack, 5000);
      // Long enough for a wrong address to have turned the page to the old tab.
      await wait(800);
      const now = await page.evaluate(() => ({ tab: document.querySelector('.cg3-tabs [aria-selected="true"]')?.getAttribute("data-tab"), rows: document.querySelectorAll(".cg3-tw tbody tr, .cg3-card").length, at: window.location.search }));
      check(`  Full table ${ms} ms after another tab: Back is that tab`, now.tab === "all" && now.rows > 0 && !now.at.includes("v=following"), { ...now, addressStillOld: quick });
      if (now.tab !== "all") await tab(page, "all");
      await wait(400);
    }
    // Two tabs tapped quickly, then Full table: Back is the second one, never the first.
    await page.evaluate(async () => {
      document.querySelector<HTMLElement>('.cg3-tabs [data-tab="watching"]')!.click();
      await new Promise((r) => setTimeout(r, 40));
      document.querySelector<HTMLElement>('.cg3-tabs [data-tab="all"]')!.click();
      await new Promise((r) => setTimeout(r, 40));
      [...document.querySelectorAll<HTMLElement>(".cg3 button")].find((x) => x.textContent === "Full table")!.click();
    });
    await page.goBack();
    await till(isBack, 5000);
    await wait(800);
    const two = await page.evaluate(() => ({ tab: document.querySelector('.cg3-tabs [aria-selected="true"]')?.getAttribute("data-tab"), at: window.location.search }));
    check("  two tabs tapped quickly, then Full table: Back is the second", two.tab === "all" && !two.at.includes("v=following"), two);
    if (two.tab !== "all") await tab(page, "all");
    await ctx.close();
  }
  {
    const { ctx, page } = await open("free");
    const names = cos.map((c) => c.name);
    const text = (await page.locator(".cg3").textContent()) ?? "";
    const opened = await page.locator("[data-co-act=draft]").count();
    check("Free: the same page, its chips and its cards, with names hidden", (await page.locator(".cg3-sigs [data-sig]").count()) > 1 && (await page.locator(".cg3-card").count()) > 3 && opened < 6 && names.filter((x) => text.includes(x)).length <= opened, { opened });
    const unlocks = page.locator("[data-co-act=open], .cg3-body button[aria-haspopup=dialog]");
    check("  a locked one says Unlock company, and no price", (await unlocks.count()) > 3 && (await unlocks.allTextContents()).every((x) => x === "Unlock company") && !/\d+ credits/.test(text));
    await page.locator(".cg3-face button").nth(1).click();
    check("  and Unlock in the table", await till(async () => (await unlocks.count()) > 3 && (await unlocks.allTextContents()).every((x) => x === "Unlock")));
    await ctx.close();
  }
  {
    const { ctx, page } = await open("pro", 390, 844);
    check("a phone: one column, nothing wider than the screen, every button 44px tall", await page.evaluate(() => { const c = [...document.querySelectorAll(".cg3-card")].slice(0, 2).map((x) => x.getBoundingClientRect().left); return document.documentElement.scrollWidth <= window.innerWidth && c[0] === c[1] && [...document.querySelectorAll(".cg3 button")].filter((x) => x.getClientRects().length > 0).every((x) => x.getBoundingClientRect().height >= 43.5); }));
    check("  Full table is on screen once there too", (await page.getByRole("button", { name: "Full table" }).count()) === 1);
    await ctx.close();
  }
  check("no error on the page", !errors.length, errors);
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
} finally {
  srv.kill();
  rmSync(dir, { recursive: true, force: true });
}
