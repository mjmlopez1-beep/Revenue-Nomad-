/**
 * One member, every page, the same numbers (QA audit DATA-1, DATA-6, FUNC-6).
 *
 *   npm run build && NUMBERS_PORT=6620 npx tsx scripts/test-numbers.mts      exits 1 on any failure
 *
 * A server of its own (next start, the new look) on a made-up world (scripts/numbers-world.mts): one member with a
 * LinkedIn file, a contacts file, a ledger, an ideal client, watched companies, a pipeline and a trial that ends today
 * a minute before midnight in Los Angeles. Chromium runs in that time zone. Every person and company is made up; the folder is
 * removed at the end.
 *
 * It loads Home, My Network, People, Warm Paths, Settings (Connections), Credits and usage, Plan and billing, Seats,
 * Hiring now and Companies for that member, and checks:
 *
 *  1. People you know: the server's one count is what Home, My Network and Settings show; People lists a part of it
 *     and says "18 of 38".
 *  2. Warm paths: the server's one count is the menu's, Home's and Warm Paths' number; Every way in says it counts
 *     every company that fits, warm or not.
 *  3. Getting started: Home says one "4 of 6 done", and Settings does not repeat it.
 *  4. The trial's end: Home, the menu, Plan and billing and Credits all say today. None says tomorrow or "1 day left".
 *  5. Credits: "none spent" says since when, the ledger says since you joined, and both are on one page.
 *  6. Seats: the tab says its list as a part of every seat, and the list's rows are that part.
 *  7. Hiring now: a function's count is the same whichever function is picked.
 *  8. Companies: for every tab and quick filter, the rows on screen are the count shown, the tab counts never
 *     move, and a list a filter empties says so with Clear filter.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.NUMBERS_PORT ?? process.env.PORT ?? 4895);
const BASE = `http://localhost:${PORT}`;
const require = createRequire(import.meta.url);
if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log("FAIL no build here: run `npm run build` first");
  process.exit(1);
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1200)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- the made-up world ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-numbers-"));
const made = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/numbers-world.mts"], { cwd: ROOT, env: { ...process.env, WT: ROOT, WORLD_DIR: dir }, encoding: "utf8" });
if (made.status !== 0 || !existsSync(path.join(dir, "jo.json"))) {
  console.log(`FAIL the made-up world was not built\n${(made.stdout + made.stderr).slice(-1500)}`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
}
const JO = JSON.parse(readFileSync(path.join(dir, "jo.json"), "utf8")) as { id: string; token: string };

const env: NodeJS.ProcessEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NODE_ENV: "production",
  TZ: "UTC",
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: BASE,
  RN_ID_SECRET: "qa-data-made-up",
  RN_SCHEDULER: "0",
  RN_DIGEST: "0",
  RN_UI3: "on",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_made_up",
  STRIPE_WEBHOOK_SECRET: "whsec_made_up",
  STRIPE_API_URL: "http://127.0.0.1:9/stripe",
  STRIPE_PRICE_MONTH: "p_m",
  STRIPE_PRICE_YEAR: "p_y",
  STRIPE_PRICE_CLOSE_MONTH: "p_cm",
  STRIPE_PRICE_CLOSE_YEAR: "p_cy",
  RN_ADMIN_EMAILS: "qa41.member@example.com",
  // Ultra and the proposal builder as scripts/test-all.sh sets them (lib/soon.ts): the trial is named after Ultra when it is on sale.
  ...(process.env.RN_ULTRA ? { RN_ULTRA: process.env.RN_ULTRA } : {}),
  ...(process.env.RN_PROPOSALS ? { RN_PROPOSALS: process.env.RN_PROPOSALS } : {}),
};
const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
let serverLog = "";
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));
const stop = () => {
  try {
    server.kill("SIGTERM");
  } catch {}
  rmSync(dir, { recursive: true, force: true });
};
process.on("exit", stop);

const api = async (q: string) => {
  const r = await fetch(`${BASE}${q}`, { headers: { cookie: `rn_table=${JO.token}` } });
  return r.ok ? ((await r.json()) as Record<string, any>) : null;
};
const num = (s: string | null | undefined) => (s == null ? null : Number(String(s).replace(/,/g, "")));

async function main() {
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    await sleep(500);
    up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
  }
  if (!up) return check(`the server started on ${PORT}`, false, serverLog.slice(-1500));

  const findPlaywright = () => {
    const tries = ["playwright"];
    try {
      const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
      if (g) tries.push(path.join(g, "playwright"));
    } catch {}
    for (const p of tries) {
      try {
        return require(p);
      } catch {}
    }
    throw new Error("Playwright isn't installed here.");
  };
  const browser = await findPlaywright().chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1350, height: 896 }, timezoneId: "America/Los_Angeles" });
  await ctx.addCookies([{ name: "rn_table", value: JO.token, url: BASE }]);
  const open = async (url: string) => {
    const p = await ctx.newPage();
    await p.goto(BASE + url, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => {});
    await p.waitForFunction(() => document.body.innerText.length > 300 && !document.querySelector('[data-loading="count"]'), null, { timeout: 20_000 }).catch(() => {});
    await p.waitForTimeout(1200);
    return p;
  };
  const text = (p: { evaluate: (f: () => string) => Promise<string> }) => p.evaluate(() => document.body.innerText);
  const m1 = (t: string, re: RegExp) => num(re.exec(t)?.[1]);

  /* ----- the server's own counts ----- */
  const known = (await api("/api/paths?known=1"))?.known?.count as { known: number; listed: number; atLocked: number } | undefined;
  const warm = (await api("/api/paths?warm=1"))?.warm?.warmCount as { companies: number; fitting: number } | undefined;
  check("the server sends the one count of people you know and of warm paths", !!known && known.known > 0 && known.atLocked > 0 && !!warm && warm.companies > 0, { known, warm });
  const K = known?.known ?? -1;
  const W = warm?.companies ?? -1;

  const home = await open("/");
  // The cards under the loop wait as one row each (Dec 22, 2026): the map's opens in place.
  await home.locator('[data-fold="map"] [data-fold-more]').evaluate((b: HTMLElement) => b.click(), null, { timeout: 8_000 }).catch(() => {});
  const homeT = await text(home);
  // A new member's first Home (one onboarding, Dec 21, 2026) lists Your map under "More of Home opens as you go" until the
  // network step is done; then the counts are on My Network and Warm Paths, checked below, and Home says none.
  const mapWaits = /More of Home opens as you go[\s\S]*Your map/.test(homeT);
  const net = await open("/?p=network");
  const netT = await text(net);
  const people = await open("/?t=people");
  const warmP = await open("/?p=warm");
  const warmT = await text(warmP);
  const conn = await open("/?p=integrations");
  const connT = await text(conn);
  const credits = await open("/?p=credits");
  const creditsT = await text(credits);
  const plan = await open("/?p=billing");
  const planT = await text(plan);

  console.log("\n1. People you know");
  // Owner audit 2026-12-11: the map tile's layer line counts warm paths by who opens them ("N through someone you know"), so the people count is the glance card's.
  // Changed (the daily loop, owner Dec 21, 2026): Home has no glance card, so it says none; My Network and Warm Paths hold the count, checked below.
  const loop = (await home.locator("[data-day-head]").count()) > 0;
  check(`Home says the server's count (${K}), or none`, mapWaits || loop ? !/([\d,]+)\s+(?:people|person) you already know\b/.test(homeT) : m1(homeT, /([\d,]+)\s+(?:people|person) you already know\b/) === K, homeT.match(/.*you (already )?know.*/g));
  // My Network is part of Warm Paths (owner, 2026-12-11): /?p=network opens it, and its strip and People you know (N) say the count.
  const stripPeople = num(await net.locator('[data-net-strip] [data-n="people"]').first().innerText({ timeout: 3000 }).catch(() => null));
  // A total counts LinkedIn connections never in touch, so its label is "contacts and connections" (owner, Dec 23, 2026; lib/countRules.ts peopleWords).
  check(`Warm Paths says it too, twice (its strip and Contacts and connections)`, stripPeople === K && m1(netT, /Contacts and connections\s+\(?([\d,]+)/) === K, { stripPeople, lines: netT.match(/.*(?:ontacts and connections|eople you know).*(?:\n.*){0,3}/g) });
  check(`Settings, Connections says it over the files' own counts`, num(await conn.getAttribute("[data-known-all]", "data-known-all").catch(() => null)) === K && /in all\. Each card counts its own/.test(connT), connT.match(/.*you know.*/g));
  const pk = { of: num(await people.getAttribute("[data-known-of]", "data-known-of").catch(() => null)), listed: num(await people.getAttribute("[data-known-of]", "data-known-listed").catch(() => null)) };
  check(`People lists a part of it and says so ("${pk.listed} of ${pk.of}")`, pk.of === K && pk.listed !== null && pk.listed < K && pk.listed === known?.listed, { pk, known });
  await people.locator(".ppl-view", { hasText: "People I know" }).click().catch(() => {});
  await people.waitForTimeout(800);
  const part = await people.locator("[data-known-part]").first().innerText().catch(() => "");
  const rowsKnown = await people.evaluate(() => /([\d,]+) of ([\d,]+) rows/.exec(document.body.innerText)?.[2] ?? null);
  check("People I know says where the rest are, and lists the part it counts", new RegExp(`^${pk.listed} of the ${K} contacts and connections at companies on Merlin are in this list\\. ${known?.atLocked} are at companies still locked for you\\.`).test(part) && (rowsKnown === null || num(rowsKnown) === pk.listed), { part, rowsKnown });

  console.log("\n2. Warm paths");
  const navWarm = await home.evaluate(() => {
    const a = [...document.querySelectorAll("nav a, nav button, aside a, aside button")].find((e) => /^Warm Paths/.test((e as HTMLElement).innerText.trim()));
    return a ? (a as HTMLElement).innerText.replace(/\s+/g, " ").trim() : null;
  });
  check(`the menu says the server's count (${W})`, m1(navWarm ?? "", /Warm Paths ([\d,]+)/) === W, navWarm);
  check("Warm Paths says it", num(await warmP.locator('[data-net-strip] [data-n="paths"]').first().innerText({ timeout: 3000 }).catch(() => null)) === W && m1(warmT, /([\d,]+)\s+compan(?:y|ies) through your connections\b/) === W, warmT.match(/.*(?:compan(?:y|ies)|connections).*/g)?.slice(0, 4));
  // The same rule: a total with a connection never in touch in it says "ways in" and "contacts and connections" on every page.
  const oldWords = Object.entries({ Home: homeT, "My Network": netT, "Warm Paths": warmT, People: await text(people), Settings: connT }).flatMap(([p, t]) => (t.match(/.*\b[\d,]+ (?:warm paths?|warm ways? in|(?:people|person) you know)\b.*/g) ?? []).map((l) => `${p}: ${l}`));
  check("no page calls that total warm, or people you know", oldWords.length === 0, oldWords);
  const mapPaths = num(await net.locator('[data-map-counts] [data-n="paths"]').first().innerText({ timeout: 3000 }).catch(() => null));
  check("/?p=network opens Warm Paths, and it says it", mapPaths === W, mapPaths);
  // Owner, 2026-12-11 ("only show the stuff that's important"): the strongest warm paths, at most five, ranked by the
  // strength of the path (Connected on Merlin, then Through your contacts, then Their line of sight), then See all with the count.
  const strong = await net.evaluate(() => ({ layers: [...document.querySelectorAll<HTMLElement>("[data-path-row]")].map((r) => Number(r.dataset.layer)), all: document.querySelector<HTMLElement>("[data-see-all]")?.innerText ?? "", long: document.querySelectorAll("[data-layer-list], .gm-lists").length }));
  const tier = (l: number) => ({ 2: 0, 1: 1, 3: 2 })[l as 1 | 2 | 3] ?? 9;
  check("Warm Paths: at most 5 strongest ways in, the strongest layer first, then See all with the same count", strong.layers.length >= 1 && strong.layers.length <= 5 && strong.layers.every((l, i, a) => !i || tier(a[i - 1]) <= tier(l)) && m1(strong.all, /See all ([\d,]+) companies/) === W, strong);
  check("Warm Paths: no long list of every company until See all", strong.long === 0, strong.long);
  // The map and the list are one (owner, 2026-12-11: "Why isn't relationship map interactive? Also no logos."): a row
  // hovered or focused lights its path on the map and fades the rest; a map node hovered lights its row; a company node
  // opens its card with that row's one action (secondary, never a second lime); Esc closes it; +N more opens See all.
  {
    // A sheet the page opened by itself (Invite the fractionals you know) steps aside first.
    const skip = net.getByRole("button", { name: "Skip for now" });
    if (await skip.count().catch(() => 0)) await skip.first().click().catch(() => {});
    const lit = () => net.evaluate(() => ({ lit: document.querySelector<HTMLElement>("[data-map-stage]")?.dataset.lit ?? null, on: [...document.querySelectorAll<HTMLElement>(".gp-path[data-on=on]")].map((g) => g.dataset.path), off: document.querySelectorAll(".gp-path[data-on=off]").length, rows: [...document.querySelectorAll<HTMLElement>("[data-path-row][data-hot]")].map((r) => r.dataset.co) }));
    const ids = await net.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-strong-rows] > [data-path-row]")].map((r) => r.dataset.co ?? ""));
    const nodes = await net.locator("[data-map-co]").count();
    check("the map draws a company node for every row of the top list, each a button with a label", nodes === ids.length && nodes > 0 && (await net.evaluate(() => [...document.querySelectorAll("[data-map-co], [data-map-person]")].every((b) => b.tagName === "BUTTON" && !!b.getAttribute("aria-label")))), { nodes, ids });
    const second = ids[1] ?? ids[0];
    await net.locator(`[data-path-row][data-co="${second}"]`).first().hover();
    await net.waitForTimeout(250);
    const h = await lit();
    check("hovering a row lights its path on the map and fades the others", h.lit === second && h.on.length === 1 && h.on[0] === second && h.off === ids.length - 1 && h.rows.includes(second), h);
    await net.mouse.move(2, 2);
    await net.locator(`[data-path-row][data-co="${ids[0]}"] .gp-co`).first().focus();
    await net.waitForTimeout(250);
    const f = await lit();
    check("focusing a row lights its path too", f.lit === ids[0] && f.on[0] === ids[0], f);
    await net.locator(`[data-map-co="${ids[0]}"]`).hover();
    await net.waitForTimeout(250);
    const nh = await lit();
    check("hovering a company on the map lights its row in the list", nh.rows.includes(ids[0]), nh);
    await net.locator(`[data-map-co="${second}"]`).click();
    await net.waitForTimeout(300);
    const card = await net.evaluate((id) => {
      const c = document.querySelector<HTMLElement>(`[data-map-card="${id}"]`);
      const row = document.querySelector<HTMLElement>(`[data-path-row][data-co="${id}"]`);
      const act = c?.querySelector<HTMLElement>("[data-map-act]");
      const vis = [...document.querySelectorAll<HTMLElement>(".m-btn-primary")].filter((b) => b.offsetParent !== null && b.getBoundingClientRect().height > 0).length;
      return { card: !!c, act: act?.innerText.trim() ?? null, rowAct: row?.querySelector<HTMLElement>(".gp-act .gp-long")?.innerText.trim() ?? null, secondary: !!act?.classList.contains("m-btn-secondary"), via: c?.querySelector<HTMLElement>(".gp-card-via")?.innerText ?? "", rowVia: row?.querySelector<HTMLElement>(".gp-via")?.innerText ?? "", lime: vis };
    }, second);
    check("a company node opens its card: name, the way in and the row's one action, secondary", card.card && !!card.act && card.act === card.rowAct && card.secondary && card.via.toLowerCase() === card.rowVia.toLowerCase(), card);
    check("the card adds no second lime button", card.lime <= 1, card);
    await net.keyboard.press("Escape");
    await net.waitForTimeout(200);
    check("Esc closes the card", (await net.locator("[data-map-card]").count()) === 0);
    const more = net.locator("button[data-more]");
    if (await more.count()) {
      await more.click();
      await net.waitForTimeout(400);
      const opened = await net.evaluate(() => ({ all: document.querySelector("[data-all-paths]")?.getAttribute("data-all-paths") ?? null, rows: document.querySelectorAll("[data-path-row]").length, held: Number(document.querySelector("[data-held-more]")?.getAttribute("data-held-more") ?? 0), more: Number(document.querySelector("[data-more-paths]")?.getAttribute("data-more-paths") ?? 0), see: document.querySelector<HTMLElement>("[data-see-all]")?.innerText ?? "" }));
      check("+N more opens every way in, as See all does: the list, and the ones it says are at companies not opened yet, make the count", num(opened.all) === opened.rows && opened.rows + opened.held + opened.more === W && /^Show your top \d+$/.test(opened.see), opened);
    }
  }
  // Logos: where the logo route has one, the map's tiles and the list's draw it (the one logo component); initials only without one.
  {
    await ctx.route("**/api/logo/**", (r: { fulfill: (o: unknown) => unknown }) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2f6f8f"/><path d="M16 44 32 18l16 26z" fill="#fff"/></svg>' }));
    const lg = await open("/?p=network");
    await lg.waitForTimeout(800);
    // No named helper inside evaluate (the test runner's compiler wraps it in a helper the page doesn't have).
    const logos = await lg.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-map-co]")].map((b) => {
        const row = document.querySelector(`[data-path-row][data-co="${b.dataset.mapCo}"]`);
        const mi = b.querySelector<HTMLImageElement>("img.logo[data-loaded]");
        const ri = row?.querySelector<HTMLImageElement>(".gp-co img.logo[data-loaded]") ?? null;
        return { id: b.dataset.mapCo, map: !!mi && mi.naturalWidth >= 16, row: !!ri && ri.naturalWidth >= 16, locked: row?.querySelector("[data-co-row]")?.getAttribute("data-co-row") === "locked" };
      }),
    );
    check("a company with a logo shows it on the map and in the list", logos.some((x) => x.map && x.row) && logos.every((x) => x.locked || (x.map && x.row)), logos);
    await lg.close();
    await ctx.unroute("**/api/logo/**");
  }
  const every = await warmP.locator("[data-every-way]").first().innerText().catch(() => "");
  check("Every way in says it counts every company on the map, warm or not (never called fit)", new RegExp(`^See all ${warm?.fitting.toLocaleString("en-US")} companies on your map$`).test(every.trim()), every);
  // Home's Your map card (owner, Dec 16, 2026) states it as a fact: "You know 340 fractionals. 28 are on Merlin." (or the
  // card's set-up words before any source; with targets, "You have a way in at 4 of your targets.", never "You know
  // someone" since a connection never in touch counts too (Dec 23, 2026), and the line "340
  // fractionals you know. Invite these 5 to Merlin.", Dec 19, 2026); My Network keeps its count's label.
  check("Home's map counts the fractionals you know and those on Merlin, in those words", (mapWaits || /You know [\d,]+ fractionals?\. (?:[\d,]+ (?:is|are) on Merlin|None are on Merlin yet)\./.test(homeT) || /You have a way in at [\d,]+ of your targets\.[\s\S]*[\d,]+ fractionals? you know\. Invite (?:these [\d,]+|this one) to Merlin\./.test(homeT) || /Merlin hasn't seen your network yet\.|No fractionals in your sources yet\./.test(homeT)) && /fractionals? connected with you/.test(netT), homeT.match(/.*(?:fractional|network|your targets).*/g));
  const wayTargets = m1(homeT, /You have a way in at ([\d,]+) of your targets\./);
  const chips = { all: num(await home.locator("[data-map-targets]").first().getAttribute("data-map-targets", { timeout: 1000 }).catch(() => null)) };
  check("and the targets it counts are the ones it lists", mapWaits || wayTargets === null || wayTargets === chips.all, { wayTargets, chips });

  console.log("\n3. Getting started");
  const doneOf = (t: string) => /(\d+) of (\d+) done/.exec(t)?.slice(1, 3).join("/") ?? null;
  const strip = await home.getAttribute("[data-journey-count]", "data-journey-count", { timeout: 500 }).catch(() => null);
  // Owner audit, Dec 11 2026: Getting started is counted once, on Home and its journey. Settings no longer repeats it.
  check("Home says one count of steps done, and its strip says the same", !!doneOf(homeT) && (strip === null || strip === doneOf(homeT)), { home: doneOf(homeT), strip });
  check("Settings does not repeat the count", !doneOf(connT) && !/Getting started/.test(connT), { settings: doneOf(connT) });

  console.log("\n4. The trial's end (it ends today, a minute before midnight in the member's time)");
  const trialLines = (t: string) => t.split("\n").filter((l) => /trial/i.test(l) && /\b(ends?|left|last day|tomorrow)\b/i.test(l));
  const all = [...trialLines(homeT), ...trialLines(planT), ...trialLines(creditsT), ...trialLines(connT)];
  // The trial is named after Ultra while Ultra is on sale, else after Pro (lib/billing/rules.ts trialNameOf, lib/soon.ts closeHiddenOn).
  const TRIAL = /^(1|on|true|yes)$/i.test((env.RN_ULTRA ?? "").trim()) && !env.RN_CLOSE_HIDDEN ? "Ultra" : "Pro";
  check("Home says it ends today, in the one sentence (lib/trialEnd.ts trialEndLine)", new RegExp(`Your ${TRIAL} trial ends today, [A-Z][a-z]+ \\d+\\.`).test(homeT), trialLines(homeT));
  check("the menu says last day", new RegExp(`${TRIAL} trial · last day`).test(connT), trialLines(connT));
  check("Plan and billing says last day, ends today, and a plan chosen now is charged today", /last day/.test(planT) && new RegExp(`Your ${TRIAL} trial ends today, [A-Z][a-z]+ \\d+\\.`).test(planT) && new RegExp(`Your ${TRIAL} trial ends today, [A-Z][a-z]+ \\d+\\. A plan you choose now is charged today`).test(planT), trialLines(planT));
  check("Credits says Last day, ends today", /Last day\n/.test(creditsT) && new RegExp(`Your ${TRIAL} trial ends today, [A-Z][a-z]+ \\d+\\. No card is asked`).test(creditsT), trialLines(creditsT));
  {
    const one = (t: string) => t.match(new RegExp(`Your ${TRIAL} trial ends [^.]*\\.`))?.[0] ?? null;
    const said = [one(homeT), one(planT), one(creditsT)];
    check("Home, Plan and billing and Credits say the trial's end in the same sentence, day and date format", !!said[0] && said.every((x) => x === said[0]), said);
  }
  check("no page says the trial ends tomorrow, on a later day or has a day left", !all.some((l) => /trial[^.]*\btomorrow\b|1 day left|\d+ days left|first charge is today/i.test(l)), all);

  console.log("\n5. Credits");
  const none = /([\d,]+) credits, none spent yet (this month|since [A-Z][a-z]+ \d+)/.exec(creditsT);
  const led = /(This month|Since [A-Z][a-z]+ \d+): earned ([\d,]+), spent ([\d,]+)/.exec(creditsT);
  // Owner audit 2026-12-11: the band and the chart under it are one number for one period (Me.meter), never "none spent" beside "spent 9".
  check("the meter and the chart say the same period and the same spent", !!none && !!led && led[1].toLowerCase() === none[2].toLowerCase() && num(led[3]) === 0, { none: none?.[0], led: led?.[0] });
  check("free ledger lines are not all called companies opened", /with \d+ lines? that cost nothing\./.test(creditsT) && !/companies opened free\)/.test(creditsT));

  console.log("\n6. Seats");
  const seats = await open("/?t=seats");
  const st = { list: num(await seats.getAttribute("[data-seats-list]", "data-seats-list").catch(() => null)), all: await seats.getAttribute("[data-seats-list]", "data-seats-all").catch(() => null), rows: num(/([\d,]+) rows\b/.exec(await text(seats))?.[1]), of: /\d+ of [\d,]+/.test(await seats.locator(".wb-bottom-tabs").innerText().catch(() => "")) };
  // Owner decision 2026-12-13: with the ideal client on, All says the filtered list's own count, never "18 of 166".
  check(`All seats with the ideal client on says its filtered list ("${st.list}"), never a part of every seat, and the table lists that many`, st.list !== null && st.all === null && !st.of && st.rows === st.list && /filtered to your ideal client/i.test(await text(seats)), st);

  console.log("\n7. Hiring now");
  const hire = await open("/?v=hiring&t=seats");
  // Hiring now's redesign (Dec 21, 2026): each function's count is the same whichever function is picked.
  await hire.locator(".hn2-controls.wide .hn2-pill[data-fn] .hn2-n").first().waitFor({ timeout: 20_000 }).catch(() => {});
  const tabs = () => hire.evaluate(() => Object.fromEntries([...document.querySelectorAll(".hn2-controls.wide .hn2-pill[data-fn]")].map((e) => [(e as HTMLElement).dataset.fn, e.querySelector(".hn2-n")?.textContent ?? null])));
  const before = await tabs();
  const seen: Record<string, unknown>[] = [before];
  for (const v of Object.keys(before).filter((k) => before[k] && before[k] !== "0").slice(0, 3)) {
    await hire.locator(`.hn2-controls.wide .hn2-pill[data-fn="${v}"]`).click().catch(() => {});
    await hire.waitForTimeout(800);
    seen.push(await tabs());
  }
  check("a function's count is the same whichever function is picked", Object.keys(before).length >= 2 && seen.length >= 2 && seen.every((x) => JSON.stringify(x) === JSON.stringify(before)), seen);

  console.log("\n8. Companies: every tab and quick filter");
  const tg = await open("/?p=table");
  const state = () =>
    tg.evaluate(() => ({
      tabs: Object.fromEntries([...document.querySelectorAll("[data-tab]")].map((e) => [(e as HTMLElement).dataset.tab, (e as HTMLElement).dataset.count])),
      n: (document.querySelector("[data-list-n]") as HTMLElement | null)?.dataset.listN ?? null,
      own: (document.querySelector("[data-list-own]") as HTMLElement | null)?.dataset.listOwn ?? null,
      head: (document.querySelector("[data-list-head]") as HTMLElement | null)?.innerText ?? "",
      empty: (document.querySelector("[data-empty]") as HTMLElement | null)?.dataset.empty ?? null,
      emptyText: (document.querySelector("[data-empty]") as HTMLElement | null)?.innerText.replace(/\s+/g, " ") ?? "",
      rows: document.querySelectorAll(".opps .m-row[data-co], .opps [data-row]").length,
      adds: [...document.querySelectorAll("button")].filter((b) => b.innerText.trim() === "Add to targets").length,
    }));
  // The picked list's answer is here: its heading is words, no bone. Its count comes with it, and All Companies with nothing
  // on has none (it never says how many companies Merlin holds), so there is none to wait for.
  const settle = async () => {
    const here = () => {
      const head = document.querySelector("[data-list-head]");
      const n = document.querySelector("[data-list-n]");
      return !!head && !head.querySelector("[aria-busy]") && (!n || !!n.getAttribute("data-list-n"));
    };
    await tg.waitForFunction(here, null, { timeout: 15_000 }).catch(() => {});
    await tg.waitForTimeout(250);
  };
  await settle();
  const first = await state();
  const bad: string[] = [];
  let pairs = 0;
  let emptied = 0;
  const look = async (tab: string, qf: string | null) => {
    pairs++;
    const s = await state();
    const chipN = qf ? await tg.getAttribute(`[data-qf="${qf}"]`, "data-count").catch(() => null) : null;
    if (JSON.stringify(s.tabs) !== JSON.stringify(first.tabs)) bad.push(`${tab}+${qf}: the tab counts moved to ${JSON.stringify(s.tabs)}`);
    // All Companies never says how many companies Merlin holds (owner decision 2026-12-13): no tab count, no "of", and
    // with nothing on no list count; a quick filter on it says the filtered rows only.
    if (tab === "all") {
      if (s.tabs.all !== undefined || s.own !== null) bad.push(`${tab}+${qf}: All Companies carries a count (tab ${s.tabs.all}, of ${s.own})`);
      if (!qf && s.n !== null) bad.push(`${tab}+${qf}: All Companies with nothing on says ${s.n}`);
      if (qf && chipN !== null && chipN !== "" && chipN !== s.n) bad.push(`${tab}+${qf}: ${s.n} listed, the filter shows ${chipN}`);
    } else if (s.own !== s.tabs[tab]) bad.push(`${tab}+${qf}: the list says it is of ${s.own}, the tab says ${s.tabs[tab]}`);
    if (tab !== "all" && (qf ? chipN !== null && chipN !== "" && chipN !== s.n : s.n !== s.tabs[tab])) bad.push(`${tab}+${qf}: ${s.n} listed, the ${qf ? `filter shows ${chipN}` : `tab shows ${s.tabs[tab]}`}`);
    if (tab === "saved" && s.adds > 0) bad.push(`${tab}+${qf}: ${s.adds} rows under Your targets offer Add to targets`);
    if (qf && s.n === "0" && Number(s.own) > 0) {
      emptied++;
      if (!(s.empty === "filter" && /^None of /.test(s.head) && /Clear filter/.test(s.emptyText))) bad.push(`${tab}+${qf}: emptied by the filter, but it says "${s.head}" / "${s.emptyText}"`);
    }
    if (s.n === "0" && Number(s.own) === 0 && s.empty === "filter") bad.push(`${tab}+${qf}: an empty tab blames the filter`);
  };
  const tabsOf = Object.keys(first.tabs);
  const go = async (tab: string) => {
    await tg.locator(`[data-tab="${tab}"]`).click();
    await settle();
  };
  for (const tab of tabsOf) {
    await go(tab);
    await look(tab, null);
  }
  // A quick filter is picked where it has something (a filter with nothing in it only says why: aria-disabled, button
  // audit #20), then every tab is opened with it still on: the way the audit reached "Watching" with "Hiring now" on.
  await go("all");
  const qfs = await tg.evaluate(() => [...document.querySelectorAll("[data-qf]")].filter((e) => !(e as HTMLButtonElement).disabled && e.getAttribute("aria-disabled") !== "true").map((e) => (e as HTMLElement).dataset.qf!));
  for (const qf of qfs) {
    await go("all");
    await tg.locator(`[data-qf="${qf}"]`).click();
    await settle();
    for (const tab of tabsOf) {
      await go(tab);
      await look(tab, qf);
    }
    await tg.locator(`[data-qf="${qf}"]`).click({ force: true });
    await settle();
  }
  check(`${pairs} tab and quick filter pairs: the rows listed are the count shown, and the tab counts never move`, bad.length === 0 && pairs >= 8, bad);
  check("a list a quick filter empties says so and offers Clear filter (seen at least once)", emptied > 0 && bad.length === 0, { emptied });

  await browser.close();
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL crashed: ${(e as Error).stack ?? e}`);
  })
  .finally(() => {
    stop();
    console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
