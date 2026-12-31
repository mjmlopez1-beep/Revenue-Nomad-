/**
 * The joined build (owner, Dec 22, 2026): the daily loop, the one-scroll company page and the six places as one product. The
 * seven journeys of the experience audit, walked at 390 and 1280 on made-up data, each checking the connection rules it meets
 * (audit section 4). The rules on the server, stage by stage, are scripts/test-connected.mts; Home alone, test-home-loop.mts;
 * the company page and the menu alone, test-pages.mts.
 *
 *   npm run build && JOINED_PORT=7331 npx tsx scripts/test-joined.mts
 *   JOINED_SHOTS=<dir>       a picture of each step
 *   JOINED_ONLY=1,3          those journeys
 *   JOINED_W=390             that width
 *
 *   1  a new member, from set-up to the first note     5  earn a credit, spend a credit
 *   2  a morning in month three                        6  Free
 *   3  one company across every page                   7  back after 30 days
 *   4  a reply, to won                                 8  two members, one browser: nothing held on Home, the company page or Community
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.JOINED_PORT ?? 0);
const SHOTS = process.env.JOINED_SHOTS ?? "";
const nums = (v: string | undefined) => new Set((v ?? "").split(",").filter(Boolean).map(Number));
const ONLY = nums(process.env.JOINED_ONLY);
const WIDTHS = nums(process.env.JOINED_W);
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

async function main() {
  if (!PORT || !existsSync(path.join(ROOT, ".next/BUILD_ID"))) return console.log("SKIP: set JOINED_PORT and run npm run build");
  const { execSync } = await import("node:child_process");
  const pw = createRequire(import.meta.url)(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  const br = await pw.chromium.launch();
  try {
    for (const w of [390, 1280]) if (!WIDTHS.size || WIDTHS.has(w)) await walk(br, `http://localhost:${PORT}`, w);
  } finally {
    await br.close();
  }
}

/** One width: its own server on its own copy of the world, so what one does the other never sees. */
async function walk(br: any, BASE: string, w: number) {
  const ph = w < 600;
  const dir = mkdtempSync(path.join(tmpdir(), "rn-joined-"));
  writeWorld(dir);
  // The new member has not done set-up yet.
  const f = path.join(dir, "intel.json");
  const st = JSON.parse(readFileSync(f, "utf8"));
  st.profiles[ID.DAY1] = { onboarded: false };
  writeFileSync(f, JSON.stringify(st));
  const env = { ...process.env, ...worldEnv(dir, BASE), TZ: "UTC" } as NodeJS.ProcessEnv;
  for (const k of [...WORLD_UNSET, "RN_PROPOSALS", "RN_CONTRACTS_OPEN", "RN_ULTRA"]) delete env[k];
  let log = "";
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env });
  server.stdout?.on("data", (d) => (log += d));
  server.stderr?.on("data", (d) => (log += d));
  const errors: string[] = [];
  const open = async (who: Who) => {
    const ctx = await br.newContext({ viewport: { width: w, height: ph ? 844 : 900 }, timezoneId: "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await ctx.addCookies([{ name: "rn_table", value: TOK[who], url: BASE }]);
    // Nothing leaves this machine.
    await ctx.route((u: URL) => !u.href.startsWith(BASE) && !/^(data|blob):/.test(u.href), (r: any) => r.abort());
    await ctx.addInitScript("globalThis.__name = (f) => f;");
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e: Error) => errors.push(`${who}: ${e.message}`));
    p.on("response", (r: any) => r.status() >= 500 && !r.headers()["x-made-up"] && errors.push(`${who}: ${r.status()} ${r.url()}`));
    return p;
  };
  const go = async (p: any, u: string) => {
    await p.goto(BASE + u, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await p.waitForSelector("main", { timeout: 30_000 }).catch(() => {});
  };
  /** Wait for words in a visible part of the page. */
  const sees = (p: any, sel: string, re: RegExp, ms = 20_000) =>
    p.waitForFunction(([s, x, fl]: string[]) => [...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length && new RegExp(x, fl).test(e.innerText.replace(/\s+/g, " "))), [sel, re.source, re.flags], { timeout: ms }).then(() => true, () => false);
  const text = (p: any, sel = "main") => p.evaluate((s: string) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, " ").trim()).join(" | "), sel) as Promise<string>;
  const limes = (p: any) =>
    p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main button, main a")].filter((b) => b.getClientRects().length && getComputedStyle(b).backgroundColor === "rgb(201, 242, 77)" && b.innerText.trim()).map((b) => b.innerText.trim())) as Promise<string[]>;
  const as = (who: Who) => ({ cookie: `rn_table=${TOK[who]}` });
  const api = async (who: Who, a: object) => (await fetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, ...as(who) }, body: JSON.stringify({ action: a }) })).json() as Promise<any>;
  const pipe = async (who: Who) => (await (await fetch(`${BASE}/api/table?pipeline=1`, { headers: as(who) })).json()) as any;
  const credits = async (who: Who) => (await (await fetch(`${BASE}/api/table`, { headers: as(who) })).json()).me.credits as number;
  const shot = async (p: any, name: string, full = true) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    const low = ph ? 844 : 900;
    if (full) {
      const h = await p.evaluate(() => Math.max(document.documentElement.scrollHeight, ...[...document.querySelectorAll("main, main *")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientWidth > innerWidth * 0.5).map((e) => e.scrollHeight + innerHeight - e.clientHeight)));
      await p.setViewportSize({ width: w, height: Math.min(6000, Math.max(h, low)) });
    }
    await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
    if (full) await p.setViewportSize({ width: w, height: low });
  };
  const on = (n: number, name: string) => {
    if (ONLY.size && !ONLY.has(n)) return false;
    console.log(`\n${n}. ${name}, at ${w}`);
    return true;
  };
  const T = (s: string) => `${w}: ${s}`;
  const ROWS = "main li, main tr, main [data-row], main [data-card], main [data-path-row], main [data-deal]";
  /** A company's own row on a page: the smallest list item that names it, once its record has had time to arrive. */
  const row = async (p: any, co: string, sel = ROWS): Promise<string> => {
    const there = await p.waitForFunction(([c, s]: string[]) => [...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length && e.innerText.includes(c)), [co, sel], { timeout: 20_000 }).then(() => true, () => false);
    if (!there) return "";
    await p.waitForTimeout(1500);
    return p.evaluate(([c, s]: string[]) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length && e.innerText.includes(c)).sort((a, b) => a.innerText.length - b.innerText.length)[0]?.innerText.replace(/\s+/g, " ") ?? "", [co, sel]);
  };
  /** The drafted note in the sheet that is open: its longest box (the subject wraps in one too). "" when none comes. */
  const draftOf = async (p: any): Promise<string> => {
    const read = () => p.evaluate(() => [...document.querySelectorAll<HTMLTextAreaElement>("textarea")].filter((e) => e.getClientRects().length && e.closest('[role="dialog"], .m-scrim, .mn-sheet')).map((e) => e.value).sort((a, b) => b.length - a.length)[0] ?? "") as Promise<string>;
    for (let k = 0; k < 40; k++) {
      if ((await read()).length > 40) return (await p.waitForTimeout(900), read());
      await p.waitForTimeout(300);
    }
    return read();
  };
  const PAGE = { home: "/", crystal: "/?p=radar", companies: "/?p=table", warm: "/?p=warm", pipeline: "/?p=pipeline" };
  const names = ["Northwind Labs", "Brightline Health", "Cobalt Robotics", "Fernhill Data", "Mapleton Cloud", "Halcyon Freight"];
  const anyName = new RegExp(names.join("|"));

  try {
    let up = false;
    for (let k = 0; k < 240 && !up; k++) {
      up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) return check(T("the server starts"), false, log.slice(-800));

    if (on(1, "A new member, from set-up to the first note")) {
      const p = await open("DAY1");
      await go(p, "/");
      await p.getByRole("button", { name: /Add your best fractional clients/ }).click();
      await p.locator("button:visible", { hasText: /^Sales$/ }).first().click();
      await p.locator("input:visible").first().click();
      await p.keyboard.type("Halc", { delay: 50 });
      await p.getByText("Halcyon Freight").first().click();
      await p.locator("button:visible", { hasText: /^United States$/ }).first().click();
      await p.getByRole("button", { name: /Show me my matches/ }).click();
      check(T("set-up names the client the member typed"), await sees(p, "body", /Here is what Merlin found.*Halcyon Freight/));
      await p.getByRole("button", { name: /Looks right/ }).first().click();
      await p.getByRole("button", { name: /Get alerts by email/ }).waitFor();
      await shot(p, "1-setup-done", false);
      // Whatever is left of the path, a first target turns Home to that company.
      await go(p, PAGE.crystal);
      const add = p.locator('[data-card] [data-co-act="pipeline"]:visible', { hasText: "Add to pipeline" }).first();
      await add.waitFor();
      const co = ((await p.locator("[data-card]").filter({ has: p.locator('[data-co-act="pipeline"]', { hasText: "Add to pipeline" }) }).first().locator(".m-name span").first().innerText()) as string).split("\n")[0].trim();
      await shot(p, "1-crystal-first");
      await add.click();
      check(T(`Crystal Ball says ${co} is a target at once`), await sees(p, "[data-card]", /In your pipeline/));
      await go(p, "/");
      const led = await sees(p, "[data-day-head]", /^Your first target is .+\.$/);
      const home = (await text(p, "[data-target] [data-target-go]")).split(" | ")[0];
      check(T("Home's headline is that company, before Slack or invites"), led && !!home && (await text(p, "[data-target]")).includes(co), await text(p, "[data-day-head]"));
      await shot(p, "1-home-first-target");
      const id = await p.locator("[data-target]").first().getAttribute("data-target");
      await go(p, `/?c=${id}`);
      await p.locator("[data-co-go]").waitFor();
      await p.waitForTimeout(1000);
      const step = (await text(p, ".cop-top [data-co-go]")).trim();
      check(T("the company page: Target, Home's own button, and one lime"), step === home && /Target/.test(await text(p, '.cop-stages [aria-current="step"]')) && (await limes(p)).length === 1, { step, home, limes: await limes(p) });
      await shot(p, "1-company-target");
      await go(p, PAGE.pipeline);
      const card = await row(p, co);
      check(T("Pipeline's card: the same step"), card.includes(home), card);
      await go(p, `/?c=${id}`);
      await p.locator("[data-co-go]").waitFor();
      if (await p.locator("a[data-co-go]").count()) check(T("nobody on file: the one step finds who decides"), /decides/.test(step), step);
      else {
        await p.locator(".cop-top [data-co-go]").click();
        const dlg = p.locator('[role="dialog"]:visible').last();
        await dlg.getByRole("button", { name: "Copy note" }).first().click();
        check(T("rule 8: copied, the sheet asks, and the stage stays"), (await sees(p, '[role="dialog"]', /Did you send/)) && (await pipe("DAY1")).entries[0].stage === "reach");
        await shot(p, "1-did-you-send", false);
        await dlg.locator("button", { hasText: /^(Yes|Mark as sent|Sent)/ }).first().click();
        check(T("sent: the company page says Sent at once"), await sees(p, '.cop-stages [aria-current="step"]', /Sent/), await text(p, '[role="dialog"]'));
        await shot(p, "1-company-sent");
        for (const [k, u] of Object.entries(PAGE)) {
          await go(p, u);
          if (k === "home") await p.locator("[data-day-head]").waitFor();
          await p.waitForTimeout(2500);
          const mine = await p.evaluate(([c, s]: string[]) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length && e.innerText.includes(c)).map((e) => e.innerText.replace(/\s+/g, " ")).sort((a, b) => a.length - b.length)[0] ?? "", [co, ROWS]);
          check(T(`rule 9: after the note, ${k} offers no first note to ${co}`), !mine.includes(home), mine);
        }
      }
      await p.context().close();
    }

    if (on(2, "A morning in month three")) {
      const p = await open("LONG");
      await go(p, "/");
      await p.locator("[data-day-head]").waitFor();
      await p.waitForTimeout(2500);
      await shot(p, "2-home");
      const h = await p.evaluate(() => ({ picks: document.querySelectorAll("[data-pick]").length + Number(/\d+/.exec(document.querySelector("[data-picks-all]")?.textContent ?? "0")![0]), head: document.querySelector("[data-day-head]")?.textContent ?? "", signals: document.querySelector("[data-market-all]")?.textContent?.trim() ?? "" }));
      check(T("rule 10: the headline counts the companies under it"), new RegExp(`^${h.picks} compan`).test(h.head), h);
      check(T("a reply comes first in Follow up"), await p.evaluate(() => document.querySelector("[data-follow]")?.getAttribute("data-follow") === "replied"), await text(p, "[data-follow]"));
      const n = Number(h.signals.match(/\d+/)?.[0] ?? 0);
      await p.locator("[data-market-all]").click();
      const cards = () => p.evaluate(() => [...document.querySelectorAll("[data-card]")].map((e) => e.getAttribute("data-card"))) as Promise<string[]>;
      await p.waitForFunction((k: number) => document.querySelectorAll("[data-card]").length === k, n, { timeout: 20_000 }).catch(() => {});
      await p.waitForTimeout(1500);
      const list = await cards();
      check(T(`"${h.signals}" opens Crystal Ball's list of exactly ${n}, each once`), n > 0 && list.length === n && new Set(list).size === n, { n, list });
      await shot(p, "2-see-all-signals");
      await go(p, "/");
      const net = p.locator("[data-net-community]");
      await net.waitFor();
      await net.click();
      check(T("Your Fractional Network opens Community, on Fractionals"), await sees(p, '.u3-view[aria-current="page"]', /Fractionals/));
      await shot(p, "2-community");
      await p.locator('[data-view="pods"]').click();
      check(T("Pods is one tap further, inside Community"), await sees(p, '.u3-view[aria-current="page"]', /Pods/));
      const deals = (await pipe("LONG")).entries as any[];
      const isOpenDeal = (e: any) => !["won", "lost", "notnow", "quiet"].includes(e.stage);
      if (ph) {
        const bar = await p.evaluate(() => [...document.querySelectorAll(".m-tabbar [data-nav]")].map((e) => e.getAttribute("data-nav")));
        check(T("the phone bar holds Pipeline, and Pods is not a tab"), bar.join() === "today,radar,companies,pipeline,more", bar);
      } else {
        // Rule 10: a number in the menu is the length of the list it opens.
        const badge = async (k: string) => Number((await text(p, `.m-nav [data-nav="${k}"]`)).match(/\d+/)?.[0] ?? 0);
        const [bp, bw] = [await badge("pipeline"), await badge("warm")];
        await go(p, PAGE.pipeline);
        await p.locator("[data-deal]").first().waitFor();
        await p.waitForTimeout(1000);
        const board = await p.locator("[data-deal]").count();
        check(T("rule 10: the menu's Pipeline number is the open deals on the board"), bp === deals.filter(isOpenDeal).length && board >= bp, { menu: bp, open: deals.filter(isOpenDeal).length, board });
        await go(p, PAGE.warm);
        await p.locator("[data-path-row]").first().waitFor();
        await p.waitForTimeout(1500);
        const rows = await p.locator("[data-path-row]").count();
        check(T("rule 10: the menu's Warm Paths number is the paths listed"), bw === rows, { menu: bw, rows });
      }
      await p.context().close();
    }

    if (on(3, "One company across every page")) {
      const p = await open("LONG");
      // Not a target yet; a target through someone; a target the member knows.
      const cases = [
        { co: "Northwind Labs", id: "", who: "Priya", step: "Ask Priya", why: "Northwind Labs is hiring a fractional Head of Sales.", on: ["crystal", "companies", "warm"] },
        { co: "Halcyon Freight", id: "", who: "Dana", step: "Catch up with Dana", why: "", on: ["home", "companies", "warm", "pipeline"] },
        { co: "Juniper Grid", id: "", who: "Lena", step: "Write to Lena", why: "", on: ["home", "companies", "warm", "pipeline"] },
      ];
      const seen: Record<string, Record<string, string>> = {};
      for (const [k, u] of Object.entries(PAGE)) {
        await go(p, u);
        for (const c of cases) if (c.on.includes(k) || (k === "home" && c.why)) (seen[c.co] ??= {})[k] = await row(p, c.co, k === "home" ? "[data-target], [data-pick]" : ROWS);
        if (k !== "home") await shot(p, `3-${k}`);
      }
      const table = await (await fetch(`${BASE}/api/table`, { headers: as("LONG") })).json();
      for (const c of cases) {
        const r = seen[c.co];
        check(T(`rule 2, ${c.co}: every page names ${c.who}`), c.on.every((k) => r[k]?.includes(c.who)), r);
        const steps = c.on.filter((k) => ["home", "warm", "pipeline"].includes(k));
        check(T(`rule 3, ${c.co}: every page's step is "${c.step}"`), steps.every((k) => r[k]?.includes(c.step)), r);
        if (c.why) check(T(`rule 4, ${c.co}: one reason and one signal age on Home, Crystal Ball and Companies`), ["home", "crystal", "companies"].every((k) => r[k]?.includes(c.why) && r[k].includes("Signal this week")), r);
        c.id = (table.companies as any[]).find((x) => x.name === c.co)!.id;
        await go(p, `/?c=${c.id}`);
        await p.locator(".cop-top [data-co-go]").waitFor();
        await p.waitForTimeout(1200);
        const top = await text(p, ".cop-top");
        const l = await limes(p);
        check(T(`rules 2 and 3, ${c.co}: the company page says the same, with one lime button`), top.includes(c.who) && (c.why ? /Add to pipeline/.test(l[0] ?? "") : l[0] === c.step) && l.length === 1, { top, l });
        if (c.why) {
          const why = await text(p, "[data-co-why]");
          check(T(`rule 4, ${c.co}: the company page's Why now is that reason, with that age`), why.includes(c.why) && /Signal this week/.test(why), why);
          await shot(p, "3-company-none");
        }
      }

      // Rule 6: one person card.
      const heads: Record<string, string> = {};
      const card = async (k: string, u: string, sel: string, name: RegExp) => {
        await go(p, u);
        const b = p.locator(sel).filter({ hasText: name }).filter({ visible: true }).first();
        if (!(await b.waitFor({ timeout: 20_000 }).then(() => true, () => false))) return void (heads[k] = "(no name to tap)");
        await p.waitForTimeout(1000);
        // A phone's card is one tap wherever it is touched: its own button covers it.
        await (sel.startsWith(".tp-cards") ? b.locator("button").first() : b).click();
        const pc = p.locator(".pc:visible").first();
        heads[k] = (await pc.waitFor({ timeout: 8000 }).then(() => true, () => false)) ? (await p.waitForTimeout(900), ((await pc.innerText()) as string).replace(/\s+/g, " ")) : "(another card)";
        await shot(p, `3-person-card-${k}`, false);
      };
      await card("company", `/?c=${cases[0].id}`, "[data-co-people] .cop-who", /Tom Marshmade/);
      await card("people", "/?t=people", ph ? ".tp-cards > *" : "main button", /Tom Marshmade/);
      const facts = (t: string) => [/Tom Marshmade/.test(t), /CEO/.test(t), (t.match(/(?:Write to|Ask|Message) \w+/) ?? [""])[0]].join();
      check(T("rule 6: Tom opens the same card from the company page and from People"), !/^\(/.test(heads.company) && facts(heads.company) === facts(heads.people), heads);

      // Rule 7: one note sheet, one draft.
      const notes: Record<string, string> = {};
      const note = async (k: string, u: string, tap: () => Promise<any>) => {
        await go(p, u);
        await tap();
        notes[k] = (await draftOf(p)) || `(no note) ${(await text(p, '[role="dialog"]')).slice(0, 160)}`;
        if (k === "company") await shot(p, "3-note", false);
      };
      const lena = cases[2].id;
      await note("home", "/", async () => p.locator(`[data-target="${lena}"] [data-target-go]`).click());
      await note("company", `/?c=${lena}`, async () => p.locator(".cop-top [data-co-go]").click());
      await note("pipeline", PAGE.pipeline, async () => {
        await p.locator("[data-deal]").filter({ hasText: "Juniper Grid" }).first().click();
        await p.waitForTimeout(1200);
        await p.locator(".pl3-side button:visible, .pl2-drawer button:visible, [role=dialog] button:visible").filter({ hasText: /^Write to Lena/ }).first().click();
      });
      check(T("rule 7: the note to Lena is one draft, from Home, the company page and Pipeline"), !!notes.home && !/^\(no/.test(notes.home) && notes.home === notes.company && notes.home === notes.pipeline, notes);

      if (ph) {
        // Rule 12: Back closes what was opened last, and keeps the page.
        const cases12 = [["a deal", PAGE.pipeline, "[data-deal]"], ["a role", "/?v=hiring", "[data-hire-row] button"], ["a company's note", `/?c=${lena}`, ".cop-top [data-co-go]"], ["the More bar", "/?p=pipeline", '.m-tabbar [data-nav="more"]']] as const;
        for (const [k, u, sel] of cases12) {
          // A page of its own each time: the same address again is a reload, and the deal that was open would be open again.
          await p.goto("about:blank");
          await go(p, u);
          const b = p.locator(sel).filter({ visible: true }).first();
          await b.waitFor({ timeout: 20_000 });
          await p.waitForTimeout(900);
          await b.click();
          const layer = p.locator("[data-layer]:visible, [role=dialog]:visible, .u3-more:visible, .pl3-side:visible").first();
          const opened = await layer.waitFor({ timeout: 8000 }).then(() => true, () => false);
          await p.waitForTimeout(700);
          const was = p.url();
          await p.goBack();
          await p.waitForTimeout(1200);
          const at = (x: string) => ["p", "c", "v"].map((q) => new URL(x).searchParams.get(q)).join();
          check(T(`rule 12: Back closes ${k} and keeps the page`), opened && at(p.url()) === at(was) && !(await layer.isVisible().catch(() => false)), { opened, was, now: p.url() });
        }
      }
      await p.context().close();
    }

    if (on(4, "A reply, to won")) {
      const p = await open("CAL");
      const deal = (await pipe("CAL")).entries.find((e: any) => e.name === "Quarry Analytics");
      await go(p, "/");
      await p.locator("[data-follow]").first().waitFor();
      check(T("Home: Rhea's reply is first, with the button to answer"), /Rhea Stone at Quarry Analytics replied.*Reply to Rhea/.test((await text(p, "[data-follow]")).split(" | ")[0]), await text(p, "[data-follow]"));
      for (const [stage, word, step] of [["replied", /Replied/, /^Reply to Rhea$/], ["meeting", /Meeting/, /^Follow up$/], ["proposal", /Proposal/, /^Follow up$/], ["won", /Won/, /^Add the terms$/]] as const) {
        if (stage !== "replied") await api("CAL", { type: "pipeline.move", id: deal.id, stage });
        await go(p, `/?c=${deal.company}`);
        await p.locator(".cop-top [data-co-go]").waitFor();
        await p.waitForTimeout(1200);
        const label = (await text(p, ".cop-top [data-co-go]")).trim();
        const l = await limes(p);
        check(T(`rules 1 and 3, ${stage}: the company page's stage, its one step and one lime`), word.test(await text(p, '.cop-stages [aria-current="step"]')) && step.test(label) && l.length === 1, [await text(p, ".cop-top"), l]);
        await shot(p, `4-company-${stage}`);
        if (stage === "won") break;
        await go(p, PAGE.pipeline);
        if (ph) await p.locator(".pl-ph-stages button", { hasText: word }).first().click();
        const mine = await row(p, "Quarry Analytics");
        check(T(`rule 3, ${stage}: Pipeline's card says "${label}" too`), mine.includes(label), mine);
      }
      const page = await text(p);
      check(T("won: the page says client, never target or prospect"), !/In your pipeline|Add to pipeline|Why now/.test(page) && /(is|has been) your client/.test(page), page.slice(0, 400));
      check(T("won: they are a client, said once, and the deal's own person is on the list"), (page.match(/your client/gi) ?? []).length === 2 && /Rhea Stone/.test(await text(p, "[data-co-people]")) && !/Nobody is on file/.test(page), [page.match(/your client/gi)?.length, await text(p, "[data-co-people]")]);
      await go(p, PAGE.warm);
      await p.locator("[data-path-row]").first().waitFor().catch(() => {});
      check(T("rule 9, won: off Warm Paths"), !(await text(p)).includes("Quarry Analytics"));
      await go(p, "/");
      await p.locator("[data-day-pipeline]").waitFor();
      check(T("rule 9, won: Home's Follow up lets it go"), !(await text(p, "[data-day-follow]")).includes("Quarry"), await text(p, "[data-day-follow]"));
      await shot(p, "4-home-won");
      await p.context().close();
    }

    if (on(5, "Earn a credit, spend a credit")) {
      const p = await open("NEW");
      const co = (await pipe("NEW")).entries[0];
      const c0 = await credits("NEW");
      await go(p, `/?c=${co.company}`);
      await p.locator("[data-co-facts]").waitFor();
      const all = p.locator('[data-co-all="facts"][aria-expanded="false"]');
      if (await all.count()) await all.click();
      const add = p.locator("[data-co-fact='ownership'] button").first();
      await add.waitFor();
      await add.click();
      const opt = p.getByRole("option").filter({ visible: true }).first();
      await opt.waitFor();
      await opt.click();
      await p.waitForTimeout(800);
      const save = p.locator('[role="dialog"]:visible button, .tp-pop:visible button').filter({ hasText: /^(Save|Done|Add)\b/ }).first();
      if (await save.isVisible().catch(() => false)) await save.click();
      const more = await p.waitForFunction((k: number) => new RegExp(`(^|\\D)${k}\\s*credits`).test(document.body.innerText.replace(/\s+/g, " ")), c0 + 1, { timeout: 15_000 }).then(() => true, () => false);
      check(T("rule 9: a missing fact added on the company page earns 1 credit, and the count follows"), more && (await credits("NEW")) === c0 + 1, [c0, await credits("NEW")]);
      check(T("and the fact is on the page"), !/Add/.test(await text(p, "[data-co-fact='ownership']")), await text(p, "[data-co-fact='ownership']"));
      await shot(p, "5-fact-added");
      await go(p, "/?p=credits");
      check(T("Credits and usage lists it"), await sees(p, "main", /\+ ?1\b/), (await text(p)).slice(0, 300));
      await shot(p, "5-credits");
      await p.context().close();
    }

    if (on(6, "Free")) {
      const p = await open("FREE");
      await go(p, "/");
      await p.locator("[data-pick]").first().waitFor();
      check(T("Home: companies described, never named, one of them free"), (await p.locator("[data-pick]").count()) >= 3 && (await p.locator("[data-pick-open]").count()) === 1 && !anyName.test(await text(p, "[data-pick]")), await text(p, "[data-pick]"));
      await shot(p, "6-home-free");
      await go(p, PAGE.crystal);
      await p.locator("[data-card]").first().waitFor();
      await p.waitForTimeout(1500);
      check(T("Crystal Ball names no locked company"), !anyName.test(await text(p)));
      const rows = (await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-card] .op-opp b")].map((e) => e.innerText))) as string[];
      check(T("rule 4: each locked row says why, in a sentence about this company"), rows.length > 0 && rows.every((r) => /this company/i.test(r)), rows);
      await shot(p, "6-crystal-free");
      const id = await p.locator("[data-card]").last().getAttribute("data-card");
      await go(p, `/?c=${id}`);
      await p.locator(".cop-top").waitFor();
      await p.waitForTimeout(1500);
      const l = await limes(p);
      check(T("the company page: the one lime button is the unlock, with its price"), l.length === 1 && /credits|free/i.test(l[0]), l);
      await shot(p, "6-company-free");
      const c0 = await credits("FREE");
      await p.locator(".cop-top button").first().click();
      const yes = p.locator(".tp-spend button", { hasText: /^(Open|Unlock|Yes)/ }).first();
      if (await yes.waitFor({ timeout: 2500 }).then(() => true, () => false)) await yes.click();
      const named = await sees(p, "h1", anyName);
      check(T("opened: named, for the credits it said"), named && c0 - (await credits("FREE")) === Number(l[0]?.match(/\d+/)?.[0] ?? 0), [c0, await credits("FREE"), l]);
      const name = ((await text(p, "h1")).match(anyName) ?? [""])[0];
      await shot(p, "6-company-opened");
      await go(p, PAGE.crystal);
      const there = await sees(p, "[data-card]", new RegExp(name || "never"));
      const others = names.filter((x) => x !== name);
      check(T("rule 9: Crystal Ball names it now, and the others still not"), there && !new RegExp(others.join("|")).test(await text(p)), name);
      await p.context().close();
    }

    if (on(7, "Back after 30 days")) {
      const p = await open("AWAY");
      await p.addInitScript(`try { if (!sessionStorage.getItem("b")) { sessionStorage.setItem("b", "1"); localStorage.setItem("tp_last_visit", ${JSON.stringify(new Date(Date.now() - 30 * 86_400_000).toISOString())}); } } catch {}`);
      await go(p, "/");
      await p.locator("[data-day-head]").waitFor();
      await p.waitForTimeout(1500);
      const away = await text(p, "[data-day-away]");
      check(T("the first line says what changed while they were away"), /^While you were away: /.test(away), away);
      await shot(p, "7-home-away");
      await p.locator("[data-follow='late'] [data-follow-go]").first().click();
      const draft = await draftOf(p);
      check(T("rule 11: the oldest late row still opens a usable draft"), draft.length > 40, draft);
      await shot(p, "7-late-follow-up", false);
      await p.context().close();
      // A fault of Merlin's own: a lost connection is asked again for 45 seconds first (scripts/test-away.mts).
      // Rule 13: what does not load is said, page by page, with a way to try again, and never a false zero.
      for (const [k, u, block, says] of [
        ["Home's day", "/", /\/api\/table\?.*home=1/, /Your day didn't load/],
        ["the pipeline", PAGE.pipeline, /\/api\/table\?.*pipeline=1/, /pipeline didn't load/i],
        ["Crystal Ball", PAGE.crystal, /\/api\/table\?.*radar=/, /did(n't| not) load/i],
        ["Warm Paths", PAGE.warm, /\/api\/paths/, /did(n't| not) load/i],
        ["open roles", "/?v=hiring", /\/api\/hiring/, /did(n't| not) load/i],
        ["a company's next step", "/?c=CO", /\/api\/table\?.*record=/, /next step didn't load/i],
      ] as const) {
        const q = await open("AWAY");
        const co = (await pipe("AWAY")).entries[0].company;
        await q.route((x: URL) => block.test(x.pathname + x.search), (r: any) => r.fulfill({ status: 500, headers: { "x-made-up": "1" }, contentType: "application/json", body: "{}" }));
        await go(q, u.replace("CO", co));
        const said = await sees(q, "body", says, 40_000);
        const t = await text(q, "body");
        check(T(`rule 13: ${k} not loading is said, with Try again`), said && /Try again/i.test(t), (await text(q)).slice(0, 300));
        await q.context().close();
      }
    }
    if (on(8, "Two members, one browser")) {
      // Jordan's words, on their own company and their own pod-side pages; then Casey signs in, and Jordan never signed out.
      const secret = "Jordan only zqx";
      const co = (await pipe("LONG")).entries.find((e: any) => e.stage === "reach");
      await api("LONG", { type: "pipeline.note", id: co.id, text: `${secret} note` });
      const p = await open("LONG");
      const ctx = p.context();
      const tabs: [string, any][] = [];
      for (const [k, u, there] of [["Home", "/", "[data-day-head]"], ["the company page", `/?c=${co.company}`, "#co-notes textarea"], ["Community", "/?p=peers", ".u3-view"], ["Pods", "/?p=pods", ".u3-view"]] as const) {
        const t = await ctx.newPage();
        await go(t, u);
        await t.locator(there).first().waitFor();
        await t.waitForTimeout(1200);
        if (k === "the company page") {
          check(T("Jordan's company page shows Jordan their own note"), await sees(t, "main", new RegExp(`${secret} note`)));
          await t.locator("#co-notes textarea").first().fill(`${secret} typed`);
        }
        await t.evaluate((s: string) => ((globalThis as any).__held = s), secret);
        tabs.push([k, t]);
      }
      await ctx.addCookies([{ name: "rn_table", value: TOK.CAL, url: BASE }]);
      const two = await ctx.newPage();
      await go(two, "/");
      const casey = (t: any) => t.waitForFunction(() => getComputedStyle(document.documentElement).visibility !== "hidden" && !(globalThis as any).__held && !!document.querySelector("main"), null, { timeout: 40_000 }).then(() => true, () => false);
      check(T("Casey's Home is Casey's"), (await casey(two)) && (await two.locator("[data-day-head]").waitFor().then(() => true, () => false)));
      const holds = (t: any) => t.evaluate((s: string) => document.documentElement.innerHTML.includes(s) || [...document.querySelectorAll<HTMLInputElement>("textarea, input")].some((e) => e.value.includes(s)), secret) as Promise<boolean>;
      for (const [k, t] of tabs) {
        const left = await casey(t);
        await t.waitForTimeout(1500);
        check(T(`${k}, left open by Jordan, is Casey's now: no note, nothing typed, nothing in memory`), left && !(await holds(t)), t.url());
        await t.close();
      }
      const bad: string[] = [];
      for (const u of [`/?c=${co.company}`, "/?p=peers", "/?p=messages", "/?p=pods", "/?v=hiring"]) {
        await go(two, u);
        await two.waitForTimeout(2500);
        if (await holds(two)) bad.push(u);
      }
      check(T("and every one of them opened by Casey holds nothing of Jordan's"), !bad.length, bad);
      const kept = await two.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
      check(T("nothing of Jordan's words is left in the browser"), !kept.includes(secret), kept.slice(0, 200));
      await ctx.close();
    }
    check(T("no page error and no 5xx"), !errors.length, errors.slice(0, 6));
  } catch (e) {
    check(T("the walk ran to the end"), false, (e as Error).stack?.slice(0, 900));
  } finally {
    server.kill();
    await new Promise((r) => setTimeout(r, 1200));
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

await main().catch((e) => check("the suite ran to the end", false, (e as Error).stack));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
