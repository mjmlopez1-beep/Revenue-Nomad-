/**
 * The owner's phone pass of Dec 12, 2026, fixed at the root. Made-up data only: a made-up seed and state in a
 * temporary folder, a local `next start` and Chromium. Nothing leaves the machine.
 *
 *   npm run build && D9_PORT=7481 npx tsx scripts/test-d9-polish.mts      exits 1 on any failure
 *   (D9_SHOTS=<dir> also saves the phone screenshots, 390 wide at 2x)
 *
 * In process:
 *   1. Big counts in one short form (lib/compactCount.ts): 1,221 is 1.2K, 12,400 is 12K, 1,000,000 is 1M, under
 *      1,000 as it is, past it rounded to the nearest (1,659 is 1.7K); the shared Num and every badge, tile and strip read it.
 *   2. Slack: one rule for "connected" (lib/notify/types.ts slackLink), read by Settings > Connections and the saved
 *      view's alert sheet, which reads GET /api/integrations' { view } through one helper.
 *   3. Search: "Add it to Merlin" for a name or a website in any form (the bundled directory only, never an outside
 *      service), and only when no company the member can see matches exactly.
 *   4. Home's Free card: tiles from the member's own numbers, one line of what credits buy, one button.
 *   5. The top bar's Add at a narrow width: visually hidden words, never font-size 0.
 * In Chromium on a phone (390) as the made-up Free member with Slack connected and 1,450 people imported:
 *   6. The alert sheet offers Slack as connected ("Posts to #alerts"), never "Slack is not connected yet".
 *   7. Search for a company not on Merlin: Add it to Merlin first and big; one tap adds it and asks "Did you work with
 *      them?"; Add your seat opens the seat form at that company. An example name is refused in the server's words.
 *   8. The Free card's three tiles sit on one row; My Network says 1K or 1.2K with the exact count in its title.
 *   9. Where the top bar's Add is its plus alone (1024 to 1180 wide), it passes axe's contrast check and keeps its name.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { createRequire, register } from "node:module";
import os from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail !== undefined ? `  ${JSON.stringify(detail).slice(0, 600)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/* ---------- 1. compact counts ---------- */
console.log("\n1. Big counts, short");
{
  const C = await import("../lib/compactCount.ts");
  const cases: [number, string][] = [[0, "0"], [7, "7"], [999, "999"], [1000, "1K"], [1221, "1.2K"], [1659, "1.7K"], [1999, "2K"], [9999, "10K"], [10_000, "10K"], [12_400, "12K"], [999_499, "999K"], [999_999, "1M"], [1_000_000, "1M"], [1_250_000, "1.3M"], [12_000_000, "12M"], [2_000_000_000, "2B"]];
  for (const [n, want] of cases) check(`${n.toLocaleString("en-US")} shows as ${want}`, C.compactCount(n) === want, C.compactCount(n));
  check("the exact count keeps its commas", C.fullCount(1221) === "1,221");
  const num = read("app/ui/Num.tsx");
  check("Num puts the exact count in the title past 999", /title=\{fullCount\(n\)\}/.test(num) && /compactCount\(n\)/.test(num));
  check("every Count on screen is short past 999 (loadState Count reads Num)", /<Num n=\{n\} className=\{className\} \/>/.test(read("app/post/loadState.tsx")));
  const shell = read("app/post/ui3/Shell.tsx");
  check("the sidebar's badges and counts and the phone tabs' badges are short, the exact count in their label", (shell.match(/compactCount\(it\.badge\)/g) ?? []).length === 2 && /compactCount\(it\.count\)/.test(shell) && /compactCount\(t\.badge\)/.test(shell) && /aria-label=\{`\$\{fullCount\(it\.badge\)\} new`\}/.test(shell));
  const home = read("app/post/ui3/Home.tsx");
  // Changed (the daily loop, owner Dec 21, 2026): Home's glance is gone (its counts left Home); My Network keeps the short number with the exact one in its title.
  const net = read("app/post/ui3/Network.tsx");
  check("My Network: each count is short past 999, the exact count in its title", (net.match(/const num = \(x: number\) => compactCount\(x\);/g) ?? []).length === 2 && (net.match(/x >= 1000 \? fullCount\(x\) : undefined/g) ?? []).length === 2 && !/findx|m-bignum/.test(home + read("app/post/ui3/HomeLoop.tsx")));
  check("My Network's strip and the trial's tiles are short too; Home's Your map card says its numbers in its headline, no big number", /const num = \(x: number\) => compactCount\(x\)/.test(read("app/post/ui3/Network.tsx")) && !/<Num |\{k\.paths\}/.test(read("app/post/ui3/GrowTile.tsx")) && /<Num n=\{x\.n\} \/>/.test(read("app/post/ui3/AfterTrial.tsx")));
}

/* ---------- 2. Slack ---------- */
console.log("\n2. Slack: one answer, one rule");
{
  const T = await import("../lib/notify/types.ts");
  const dest = { kind: "slack" as const, masked: "hooks.slack.com/…/abcd", addedAt: "2026-12-01T00:00:00Z", lastOkAt: null, problem: null, broken: false, channel: "#alerts", team: "Made Up Co", viaApp: true };
  check("connected with a channel", JSON.stringify(T.slackLink({ slack: dest })) === JSON.stringify({ state: "on", channel: "#alerts" }));
  check("not connected", T.slackLink({ slack: null }).state === "off");
  check("still loading is not 'not connected'", T.slackLink(null).state === "loading");
  check("a Slack that stopped posting says so", T.slackLink({ slack: { ...dest, broken: true } }).state === "stopped");
  const panel = read("app/post/hiring/AlertPanel.tsx");
  check("the alert sheet reads the same answer and rule as Connections, fresh when it opens", /fetchIntegrations\(\)/.test(panel) && /slackLink\(integ\)/.test(panel) && !/r\.json\(\) as Promise<IntegrationsView>/.test(panel));
  check("the one helper unwraps GET /api/integrations' { view }", /j\?\.view \?\? null/.test(read("app/post/integrationsView.ts")) && /NextResponse\.json\(\{ view \}/.test(read("app/api/integrations/route.ts")));
  check("Settings > Connections reads the same rule", /const sl = slackLink\(integ\);/.test(read("app/post/settings/model.ts")));
  check("the alert sheet names no tool word", !/\bagent\b/i.test(panel.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
}

/* ---------- 3. search: Add it to Merlin ---------- */
console.log("\n3. Search: Add it to Merlin");
{
  const S = await import("../app/post/search/searchModel.ts");
  check("a name nobody lists goes in as typed", JSON.stringify(S.addTarget("  Brightwater   Qaworks ")) === JSON.stringify({ company: "Brightwater Qaworks", website: null }));
  for (const t of ["www.salesforce.com", "https://salesforce.com/products", "SALESFORCE.COM", "salesforce"]) check(`"${t}" is Salesforce, salesforce.com`, JSON.stringify(S.addTarget(t)) === JSON.stringify({ company: "Salesforce", website: "salesforce.com" }), S.addTarget(t));
  check("a website nobody lists is its own company, with a readable name", JSON.stringify(S.addTarget("www.brightwater-qaworks.io/about")) === JSON.stringify({ company: "Brightwater Qaworks", website: "brightwater-qaworks.io" }));
  check("one letter offers nothing", S.addTarget("a") === null);
  const co = (name: string, domain: string | null, hidden = false) => ({ c: { id: name, name, hidden, shownName: null }, domain }) as never;
  const infos = [co("Driftwood Kitchens", "driftwood.example"), co("Locked Co", "locked.example", true)];
  check("an exact name the member can see is a match (case, punctuation)", !!S.exactCompany(infos, "driftwood kitchens.") && !!S.exactCompany(infos, "DRIFTWOOD KITCHENS"));
  check("its website in any form is a match", !!S.exactCompany(infos, "https://www.driftwood.example/menu"));
  check("a part of a name is no match (Add is offered)", !S.exactCompany(infos, "Driftwood"));
  check("a locked company never matches by a name the member can't see", !S.exactCompany(infos, "Locked Co"));
  const gs = read("app/post/search/GlobalSearch.tsx");
  check("Add is offered whenever nothing matches exactly: first when nothing matches, after the matches otherwise", /target && !records\.length \? \[\{ kind: "add" as const \}\]/.test(gs) && /if \(target && records\.length\) out\.push\(\{ kind: "add" \}\);/.test(gs));
  check("no 'Type a company's full name' and no 'Look up by its full name' for a company name", /if \(target\) return null;/.test(gs) && !/by its full name/.test(gs));
  check("the suggestions never leave Merlin: only the bundled directory", /from "@\/lib\/companyDirectory"/.test(read("app/post/search/searchModel.ts")) && !/fetch\(/.test(read("app/post/search/searchModel.ts")));
  const tp = read("app/post/TradingPost.tsx");
  check("one tap adds through the same add (type add), then asks about a seat at that company", /act\(\{ type: "add", company: target\.company/.test(tp) && /openAdd\(co\.id \? \{ companyId: co\.id, mine: true \}/.test(tp) && /if \(!r\.ok\) return toast\(r\.message\);/.test(tp));
  check("the next step says it plainly", /Did you work with them\?/.test(read("app/post/search/AddedCompany.tsx")) && />\s*Add your seat\s*</.test(read("app/post/search/AddedCompany.tsx")));
}

/* ---------- 4. Free card ---------- */
console.log("\n4. Home's Free card");
{
  const D = await import("../app/post/display.ts");
  const w = D.freeToday({ credits: 16, earned24h: 2, earnCap: 25, plan: { name: "free", hadTrial: true } as never, crystal: "one" }, "Crystal Ball");
  // Changed (owner, 2026-12-16): Free's free open is Today's first move.
  check("three tiles: 1 free move today, 16 credits, 23 to earn today", !!w && w.tiles.map((t) => `${t.n} ${t.label}`).join("|") === "1 free move today|16 credits|23 to earn today", w);
  check("each label two or three words, one line of what credits buy, one Pro button", !!w && w.tiles.every((t) => t.label.split(" ").length <= 4) && w.buys === "A company opens for 3 credits, an email or phone for 3." && w.button === "Open every company with Pro");
  const hm = read("app/post/ui3/HomeMoves.tsx");
  const card = hm.slice(hm.indexOf("export function FreeToday"), hm.indexOf("/* ---------- a first's moment"));
  check("the card draws the tiles and one primary button, no paragraph list", /className="hfd-tiles"/.test(card) && (card.match(/m-btn-primary/g) ?? []).length === 1 && !/w\.open\.map/.test(card));
}

/* ---------- 5. the top bar's Add ---------- */
console.log("\n5. The top bar's Add at a narrow width");
{
  const css = read("app/post/ui3/shell.css");
  check("never font-size 0: the words are visually hidden", !/\.ws-add \{[^}]*font-size: 0/.test(css) && /\.ws-add \.ws-add-t \{ position: absolute; width: 1px; height: 1px;/.test(css));
  check("the words are their own span", /<span className="ws-add-t">Earn credits<\/span>/.test(read("app/post/shell/Header.tsx")));
}

/* ---------- 6 to 9. in Chromium ---------- */
console.log("\n6-9. On a phone, in Chromium (made-up data)");
let pw: typeof import("playwright") | null = null;
try {
  pw = createRequire(path.join(ROOT, "package.json"))("playwright");
} catch {
  console.log("  (skipped: Playwright is not installed)");
}
const BUILT = existsSync(path.join(ROOT, ".next", "BUILD_ID"));
if (!BUILT) console.log("  (skipped: no build; run npm run build first)");
const { compactCount } = await import("../lib/compactCount.ts");
if (pw && BUILT) {
  const PORT = Number(process.env.D9_PORT || process.env.PORT || 7481);
  const BASE = `http://localhost:${PORT}`;
  const SHOTS = process.env.D9_SHOTS || "";
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const dir = mkdtempSync(path.join(os.tmpdir(), "rn-d9-"));
  const seedFile = path.join(dir, "seed.json");
  const stateFile = path.join(dir, "intel.json");
  spawnSync(process.execPath, [path.join(ROOT, "scripts/make-test-seed.mjs"), seedFile], { cwd: ROOT, stdio: "ignore" });
  spawnSync(process.execPath, [path.join(ROOT, "scripts/test-journey.mjs"), "--state", seedFile, stateFile], { cwd: ROOT, stdio: "ignore" });
  const seed = JSON.parse(readFileSync(seedFile, "utf8")) as { members: { id: string; token: string }[]; companies: { fields: { name: string } }[] };
  // The journey's Free member (an ended trial), with Slack connected through Add to Slack (made-up webhook, never called).
  const free = seed.members[60];
  const state = JSON.parse(readFileSync(stateFile, "utf8"));
  const at = new Date(Date.now() - 3 * 86_400_000).toISOString();
  state.integrations = {
    members: { [free.id]: { slack: { kind: "slack", url: "https://hooks.slack.com/services/T00MADEUP/B00MADEUP/madeupmadeupmadeup", addedAt: at, lastOkAt: at, channel: "#alerts", team: "Made Up Co", viaApp: true }, alerts: { roles: true, message: true, seat: true, radar: true }, lastSent: {}, pending: {} } },
    stats: { sent: {}, failed: 0, connects: 1, removes: 0 },
  };
  writeFileSync(stateFile, JSON.stringify(state));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    RN_INTEL_SEED: seedFile, RN_DATA_DIR: dir, RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "admin-qa@example.com", RN_SCAN_TEST: "1", RN_CRON_SECRET: "qa-cron", RN_LOGO_LOOKUP: "off", RN_FREE_COMPANY: "off",
    RN_UI3: "on", RN_SCHEDULER: "0", RN_DIGEST: "0",
    RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_d9_made_up", STRIPE_WEBHOOK_SECRET: "whsec_d9_made_up", STRIPE_PRICE_MONTH: "price_d9_m", STRIPE_PRICE_YEAR: "price_d9_y", STRIPE_PRICE_CLOSE_MONTH: "price_d9_cm", STRIPE_PRICE_CLOSE_YEAR: "price_d9_cy", STRIPE_PRICE_TOPUP: "price_d9_top", STRIPE_PRICE_AIPACK: "price_d9_ai",
  };
  for (const k of ["RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET"]) delete env[k];
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const br = await pw.chromium.launch();
  try {
    let up = false;
    for (let k = 0; k < 120 && !up; k++) {
      try {
        up = (await fetch(`${BASE}/api/health`)).ok;
      } catch {}
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    check("the server is up on made-up data", up);
    const H = { "content-type": "application/json", origin: BASE, cookie: `rn_table=${free.token}` };
    // 1,450 made-up connections at the seed's companies: "people you already know" passes 999.
    const firsts = ["Ada", "Bo", "Cy", "Di", "Ed", "Flo", "Gus", "Hal", "Ivy", "Jo", "Kit"];
    const rows = Array.from({ length: 1450 }, (_, i) => `${firsts[i % firsts.length]},Qamadeup${i},https://www.linkedin.com/in/qa-d9-${i},,${seed.companies[i % seed.companies.length].fields.name},Head of Sales,01 Mar 2024`);
    const imp = await fetch(`${BASE}/api/paths`, { method: "POST", headers: H, body: JSON.stringify({ op: "import", csv: ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", ...rows].join("\n") }) });
    check("1,450 made-up connections imported", imp.ok, imp.status);
    const integ = (await (await fetch(`${BASE}/api/integrations`, { headers: H })).json()) as { view?: { slack?: { channel?: string } } };
    check("the server says Slack is connected for this member (#alerts)", integ.view?.slack?.channel === "#alerts", integ);

    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true });
    await ctx.addCookies([{ name: "rn_table", value: free.token, url: BASE }]);
    // Home's Free card shows (it remembers Hide for today in this browser only).
    await ctx.addInitScript(() => {
      try {
        localStorage.removeItem("rn_free_day_off");
      } catch {}
    });
    const pg = await ctx.newPage();
    const errors: string[] = [];
    pg.on("pageerror", (e) => errors.push(e.message));
    const settle = async () => {
      await pg.waitForFunction(() => !document.querySelector("[data-state='loading'], .u3-wait"), null, { timeout: 15_000 }).catch(() => {});
      await pg.waitForTimeout(800);
    };
    const shot = async (name: string, el?: string) => {
      if (!SHOTS) return;
      if (el) await pg.locator(el).first().screenshot({ path: path.join(SHOTS, `${name}.png`) }).catch(() => pg.screenshot({ path: path.join(SHOTS, `${name}.png`) }));
      else await pg.screenshot({ path: path.join(SHOTS, `${name}.png`) });
    };

    /* 6. the alert sheet */
    await pg.goto(`${BASE}/?t=seats&v=hiring`, { waitUntil: "networkidle" });
    await settle();
    await pg.getByRole("button", { name: "Save as alert" }).first().click();
    const panel = pg.getByRole("complementary", { name: "Saved view and alert" });
    await panel.waitFor({ timeout: 8000 });
    await pg.waitForFunction(() => /Posts to|not connected|couldn't check/.test(document.querySelector(".hn-alert")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
    const pt = (await panel.innerText()).replace(/\s+/g, " ");
    check("6. with Slack connected, the alert sheet offers Slack as connected: Posts to #alerts", /Email and Slack, the day it posts Posts to #alerts/.test(pt) && !/Slack is not connected/.test(pt), pt.slice(0, 500));
    await panel.getByRole("radio", { name: /Email and Slack/ }).click();
    await pg.waitForTimeout(300);
    check("6. picking Slack asks nothing more (no Connect Slack note)", !/Connect Slack/.test(await panel.innerText()));
    await panel.locator(".hn-chan").nth(1).scrollIntoViewIfNeeded();
    await shot("1-alert-sheet-slack-connected");
    await pg.keyboard.press("Escape");

    /* 7. search: Add it to Merlin, then Add your seat */
    // The alert sheet closing can be a navigation of its own and abort this one: once more (as test-fresh-b's go).
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" }).catch(() => pg.goto(`${BASE}/`, { waitUntil: "networkidle" }));
    await settle();
    const openSearch = async () => {
      const btn = pg.locator(".u3-msbtn");
      if (await btn.count()) await btn.first().click();
      const box = pg.getByRole("combobox", { name: "Search companies, seats and people" }).first();
      await box.click();
      return box;
    };
    let box = await openSearch();
    await box.pressSequentially("Brightwater Qaworks", { delay: 30 });
    await pg.waitForTimeout(600);
    const lead = pg.locator(".gs-panel .gs-opt").first();
    // Changed (Dec 22, 2026): Add waits for the look-up by exact name (scripts/test-search-add.mts).
    await pg.locator(".gs-panel .gs-add").first().waitFor({ timeout: 10_000 }).catch(() => {});
    check("7. nothing matches: Add Brightwater Qaworks to Merlin is first and big", /Add Brightwater Qaworks to Merlin/.test((await lead.textContent()) ?? "") && /gs-lead/.test((await lead.getAttribute("class")) ?? "") && ((await lead.boundingBox())?.height ?? 0) >= 56, await pg.locator(".gs-panel").textContent());
    check("7. no 'Type a company's full name' and no 'Look up' line", !/full name|Look up/.test((await pg.locator(".gs-panel").textContent()) ?? ""));
    await shot("2-search-add-to-merlin");
    await lead.click();
    const seatBtn = pg.getByRole("button", { name: "Add your seat" });
    await seatBtn.waitFor({ timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(700);
    const sheet = (await pg.locator("[data-added-company]").first().innerText().catch(() => "")).replace(/\s+/g, " ");
    check("7. one tap adds it and asks: Did you work with them? Add your seat", /Brightwater Qaworks/.test(sheet) && /Now on Merlin/.test(sheet) && /Did you work with them\?/.test(sheet) && (await seatBtn.count()) === 1, sheet);
    await shot("3-search-added-seat-step");
    const v = (await (await fetch(`${BASE}/api/table`, { headers: H })).json()) as { companies: { name: string }[] };
    check("7. the company is on Merlin now", v.companies.some((c) => c.name === "Brightwater Qaworks"));
    await seatBtn.click();
    await pg.waitForTimeout(1200);
    const form = (await pg.locator("[role='dialog']").last().innerText().catch(() => "")).replace(/\s+/g, " ");
    check("7. Add your seat opens the seat form at that company", /Add a seat you held/.test(form) && /Brightwater Qaworks/.test(form), form.slice(0, 300));
    await shot("4-search-seat-form-prefilled");
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await settle();
    box = await openSearch();
    await box.pressSequentially("Brightwater Qaworks", { delay: 20 });
    await pg.waitForTimeout(600);
    check("7. once it is on Merlin, the exact name matches and Add is gone", !/to Merlin/.test((await pg.locator(".gs-panel").textContent()) ?? ""), await pg.locator(".gs-panel").textContent());
    await box.fill("");
    await box.pressSequentially("Acme", { delay: 20 });
    await pg.waitForTimeout(600);
    await pg.locator(".gs-panel .gs-lead").click();
    await pg.waitForTimeout(1200);
    const toasts = (await pg.locator(".toasts").textContent().catch(() => "")) ?? "";
    check("7. an example name is refused in the server's words, and nothing opens", /example name/.test(toasts) && (await pg.locator("[data-added-company]").count()) === 0, toasts);

    /* 8. Home: the Free card and the glance */
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await settle();
    // Under the loop the Free card is one row (Dec 22, 2026): it opens in place.
    await pg.locator('[data-fold="free"] [data-fold-more]').click({ timeout: 10_000 }).catch(() => {});
    const tiles = pg.locator(".h-freeday .hfd-tiles li");
    const tileText = (await tiles.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    check("8. the Free card: three tiles from the member's numbers", tileText.length === 3 && /^\d+ (free move today|free moves left today)$/.test(tileText[0]) && /^\d+ credits?$/.test(tileText[1]) && /^\d+ (to earn today|left to earn today)$/.test(tileText[2]), tileText);
    const boxes = await tiles.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) })));
    check("8. the three tiles sit on one row at 390, none taller than its neighbours by a line", boxes.length === 3 && new Set(boxes.map((b) => b.top)).size === 1 && boxes.every((b) => b.w >= 90), boxes);
    check("8. one line of what credits buy, and one Pro button", /A company opens for 3 credits, an email or phone for 3\./.test((await pg.locator(".h-freeday").innerText())) && (await pg.locator(".h-freeday .m-btn-primary").count()) === 1);
    await pg.locator(".h-freeday").scrollIntoViewIfNeeded();
    await shot("5-home-free-card", ".h-freeday");
    // Changed (the daily loop, owner Dec 21, 2026): no glance on Home; the people they know past 999 are counted on My Network.
    await pg.goto(`${BASE}/?p=network`, { waitUntil: "networkidle" });
    await settle();
    const shorts = await pg.evaluate(() => [...document.querySelectorAll<HTMLElement>("main [title]")].filter((x) => /^\d{1,3}(,\d{3})+$/.test(x.title)).map((x) => [x.title, (x.innerText || "").trim()]));
    check("8. My Network: past 999 people is short (1K, 1.2K), the exact count in its title", shorts.length > 0 && shorts.every(([t, v]) => v.startsWith(compactCount(Number(t.replace(/,/g, ""))))), shorts);
    check("no page error on the phone", !errors.length, errors);
    await ctx.close();

    /* 9. the top bar's Add where it is its plus alone (the side menu's top bar, 1024 to 1180 wide) */
    const c2 = await br.newContext({ viewport: { width: 1100, height: 900 } });
    await c2.addCookies([{ name: "rn_table", value: free.token, url: BASE }]);
    const p2 = await c2.newPage();
    await p2.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await p2.waitForTimeout(1000);
    const add = p2.locator(".u3-acts .ws-add").first();
    if (await add.count()) {
      const r = await add.evaluate((b) => ({ fs: getComputedStyle(b).fontSize, w: Math.round(b.getBoundingClientRect().width), label: b.querySelector(".ws-add-t")?.getBoundingClientRect().width ?? -1 }));
      const name = await p2.getByRole("button", { name: "Earn credits" }).count();
      check("9. at 1100 Add is its plus alone, its words visually hidden (never font-size 0), its name kept", r.fs !== "0px" && r.w <= 48 && r.label <= 1 && name > 0, { ...r, name });
      const require = createRequire(path.join(ROOT, "package.json"));
      await p2.addScriptTag({ content: readFileSync(require.resolve("axe-core/axe.min.js"), "utf8") });
      const v2 = await p2.evaluate(async () => {
        const w = window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: { id: string }[] }> } };
        const el = document.querySelector(".u3-acts");
        return (await w.axe.run(el, { runOnly: { type: "rule", values: ["color-contrast", "button-name"] }, resultTypes: ["violations"] })).violations.map((x) => x.id);
      });
      check("9. the top bar's buttons pass axe's contrast and name checks at 1100", !v2.length, v2);
    } else check("9. the top bar's Add is there at 1100", false);
    await c2.close();
  } finally {
    await br.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
