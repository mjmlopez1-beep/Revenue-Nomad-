/**
 * Crystal Ball, a company's page and Warm Paths as the owner approved them on Dec 31, 2026 (RN_LOOK5, lib/look5.ts), in the made-up
 * world of scripts/look5World.mts:
 *
 *   npx tsx scripts/test-look5.mts                                      who has it, what leaves the server, the words
 *   npm run build && LOOK5_PORT=4862 npx tsx scripts/test-look5.mts      and then the pages, in Chromium at 1440 and 390
 *   (SHOT=<folder> keeps pictures)
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { CO5, ID5, NAMES5, TELLING5, TOK5, writeLook5 } from "./look5World.mts";
import { oneDay } from "./oneDay.mjs";
import { findPlaywright } from "./perf-pages.mts";

await oneDay(4);
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const ROOT = path.join(import.meta.dirname, "..");
const PORT = Number(process.env.LOOK5_PORT ?? 0);
const SHOT = process.env.SHOT;
const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-look5-"));
const world = (name: string) => {
  const d = path.join(dir, name);
  mkdirSync(d);
  writeLook5(d);
  return d;
};
const LOOK = { RN_UI2: "on", RN_WARM2: "1", RN_LOOK2: "1", RN_HOME4: "1", RN_CO_PAGE3: "1", RN_JOBS: "0", RN_ADMIN_EMAILS: "pro.look5@example.com" };
Object.assign(process.env, worldEnv(world("a")), LOOK);
const UNSET = [...WORLD_UNSET, "RN_LOOK5", "RN_HOME3", "RN_SETUP3", "RN_FIRSTDAY", "RN_SESSION", "DATABASE_URL"];
for (const k of UNSET) delete process.env[k];

const T = await import("../lib/table");
const W = await import("../lib/look5/why");
const B = await import("../lib/look5/blur");
const { crystalPage } = await import("../lib/movesView");
const today = new Date().toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
const me = async (tok: string) => (await T.buildView(tok)).me as Any;
const why = (sigs: Any[], name: string | null = "Harborline Data", open: Any = null) => W.whyNow({ name, row: { sigs, kinds: sigs.map((g) => g.kind), lines: sigs.map((g) => g.line) }, open, today });

try {
  console.log("\n1. Who has it");
  check("off: Me says nothing of it", !("look5" in (await me(TOK5.PRO))));
  const wasOff = JSON.stringify(await crystalPage(TOK5.FREE, null, "30d"));
  process.env.RN_LOOK5 = "owner";
  const { createTestMember } = await import("../lib/testMembers");
  await createTestMember(TOK5.PRO, { plan: "free" });
  const mine = (await T.loadState()).members.at(-1)!.token;
  check("owner: the owner and the test members the owner made", (await me(TOK5.PRO)).look5 === true && (await me(mine)).look5 === true);
  check("owner: nobody else", !(await me(TOK5.FREE)).look5);
  check("owner: another member's Crystal Ball is, byte for byte, as with it off", JSON.stringify(await crystalPage(TOK5.FREE, null, "30d")) === wasOff);
  process.env.RN_LOOK5 = "1";
  check("everyone at 1", (await me(TOK5.FREE)).look5 === true);

  console.log("\n2. Why now, in one function");
  const gone = { kind: "departure", line: "No longer lists a Sales leader · A seat like yours may need cover", say: { fn: "Sales", job: "VP of Sales" }, at: ago(22) };
  const jobs = { kind: "sales-build", line: "Hiring 4 salespeople", say: { fn: "Sales", n: 4 }, at: ago(13) };
  const w = why([gone, jobs]);
  check("a leader off the team page is never said to have left", !!w && !/\bleft\b|\bquit\b|has no/i.test(JSON.stringify(w)) && w.facts[0].say === "Took their VP of Sales off the team page", w);
  check("two dated facts, the oldest first", w?.facts.length === 2 && w.facts[0].on === ago(22) && w.facts[1].on === ago(13) && w.facts[1].say === "Posted 4 sales jobs", w);
  check("one dated fact is fine", why([gone])?.facts.length === 1);
  check("a state with no day has no dated fact", why([{ kind: "gap", line: "No Sales leader on their team page", say: { fn: "Sales", none: 1 }, ongoing: true, checked: today }])?.facts.length === 0);
  check("nothing on file says nothing", why([]) === null);
  const told = W.whyNow({ name: "Harborline Data", row: null, today, told: { head: "Hiring a VP of Sales", line: "Harborline Data is hiring a VP of Sales.", facts: [{ on: ago(3), say: "Posted the job" }] } });
  check("another reading of the signals comes in through the same function", told?.line === "Harborline Data is hiring a VP of Sales." && told.facts.length === 1, told);

  console.log("\n3. What leaves the server for a locked company");
  for (const range of ["today", "7d", "30d"] as const) {
    const v = (await crystalPage(TOK5.FREE, null, range)) as Any;
    const text = JSON.stringify(v);
    check(`${range}: no name, website, amount, place or bought company`, ![...NAMES5, ...TELLING5].some((x) => text.toLowerCase().includes(x.toLowerCase())), [...NAMES5, ...TELLING5].filter((x) => text.toLowerCase().includes(x.toLowerCase())));
    const tells = v.rows.flatMap((r: Any) => (r.sigs ?? []).filter((g: Any) => ["funding", "news"].includes(g.kind)).map((g: Any) => ({ r, g })));
    if (range === "30d") check("30d: the raise, the purchase and the new offices are there, by their month", tells.length === 3 && tells.every((x: Any) => /^\d{4}-\d{2}$/.test(x.g.month) && !x.g.at && !x.g.seen && !x.r.day), tells);
    else check(`${range}: none of them carries its day`, tells.every((x: Any) => !x.g.at && !x.g.seen && !x.r.day), tells);
  }
  const pro = (await crystalPage(TOK5.PRO, null, "30d")) as Any;
  check("a member who can see the company reads the amount, the place and the day", /\$12M/.test(JSON.stringify(pro)) && /Boise/.test(JSON.stringify(pro)) && pro.rows.every((r: Any) => !r.locked));
  check("the order is the one it had", JSON.stringify(((await crystalPage(TOK5.FREE, null, "30d")) as Any).rows.map((r: Any) => r.id)) === JSON.stringify(JSON.parse(wasOff).rows.map((r: Any) => r.id)));
  check("a scrubbed line keeps no amount, day or investor", !/\$|Dec|Northgate/.test(B.scrub("Raised $12M Series B, SEC filing Dec 4 · Joined the portfolio of Northgate Partners")), B.scrub("Raised $12M Series B, SEC filing Dec 4 · Joined the portfolio of Northgate Partners"));

  check("the second dated fact comes from the days before", W.whyNow({ name: "Harborline Data", row: pro.rows.find((r: Any) => r.kinds[0] === "sales-build"), today })?.facts.length === 2);

  console.log("\n4. Not now and Later");
  const ids = async (tok: string) => ((await crystalPage(tok, null, "30d")) as Any).rows.map((r: Any) => r.id) as string[];
  const [a, b2] = await ids(TOK5.PRO);
  await T.perform(TOK5.PRO, { type: "move", id: a, op: "snooze", gone: true } as never);
  await T.perform(TOK5.PRO, { type: "move", id: b2, op: "snooze" } as never);
  const after = (await crystalPage(TOK5.PRO, null, "30d")) as Any;
  check("Not now takes it out of Crystal Ball, and Later does too", !after.rows.some((r: Any) => r.id === a || r.id === b2));
  check("Not now is listed under Not in your ball, to bring back", after.out.some((r: Any) => r.id === a), after.out);
  const later = (await crystalPage(TOK5.PRO, null, "30d", Date.now() + 9 * DAY)) as Any;
  check("days later: Not now stays gone, Later is back", !later.rows.some((r: Any) => r.id === a) && later.rows.some((r: Any) => r.id === b2));
  await T.perform(TOK5.PRO, { type: "move", id: a, op: "undo" } as never);
  check("Undo brings it back", (await ids(TOK5.PRO)).includes(a));

  console.log("\n5. Every function there today is on the new page (docs of where each went: the names below)");
  const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
  const page = src("app/post/ui3/look5/Crystal5.tsx") + src("app/post/ui3/look5/Filter5.tsx") + src("app/post/ui3/look5/step.tsx");
  for (const [what, has] of Object.entries({
    "Edit ideal client": /openProfile/, "Today, 7 and 30 days": /setRadarRange/, "What matters to you": /radarTune/, "the table": /<Legacy \/>/, "every kind": /setKind\(y\.k\)/, "Act now": /<ActNowPanel/, "My signals": /<MySignalsSheet/, "open roles": /<HiringNow embedded/,
    Open: /label: "Open the company"/, "Add to pipeline": /CO_ACT_WORDS\.pipeline/, Refer: /<PassButton/, Watch: /acts\.follow/, "Why it matters": /<WhyPanel/, "Not now": /label: "Not now"/, "who leads": /whoLeadsAsk/, "how strong": /STRENGTH_LEGEND/, "how the days count": /RANGE_RULE/,
    "Show more": /onMore/, "Free's strip": /openPlans\("crystal"\)/, "the trial's day": /TRIAL_OPENS_DAILY/, "nothing today": /NO_SIGNALS_TODAY/, "companies outside": /outsideSay/, Lookalikes: /data-crystal-lookalikes/, Visitors: /data-crystal-looking/,
  })) check(what, has.test(page));

  if (!PORT) console.log("SKIP the pages: LOOK5_PORT is not set");
  else await pages();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

async function pages() {
  const pw = findPlaywright();
  if (!pw) return void console.log("SKIP the pages: no browser");
  const base = `http://localhost:${PORT}`;
  const serve = async (flag: Record<string, string>) => {
    const env: Any = { ...process.env, ...worldEnv(world(`p${Object.values(flag).join("") || "off"}`), base), ...LOOK };
    for (const k of UNSET) delete env[k];
    const sv: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: { ...env, ...flag }, stdio: "ignore" });
    for (let i = 0; i < 150; i++) {
      await new Promise((r) => setTimeout(r, 400));
      if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
    }
    return async () => {
      const gone = new Promise((r) => sv.once("exit", r));
      sv.kill("SIGTERM");
      await gone;
    };
  };
  const br = await pw.chromium.launch();
  const open = async (tok: string, width: number, at: string, reads?: string[]) => {
    const ctx = await br.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
    await ctx.addCookies([{ name: "rn_table", value: tok, url: base }]);
    await ctx.route((x: URL) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r: Any) => r.abort());
    await ctx.addInitScript("globalThis.__name = (f) => f");
    const p = await ctx.newPage();
    const errors: string[] = [];
    p.on("pageerror", (e: Any) => errors.push(String(e).slice(0, 200)));
    if (reads) p.on("request", (r: Any) => r.url().includes("/api/") && !r.url().includes("/api/logo/") && reads.push(`${r.method()} ${new URL(r.url()).pathname}?${[...new URL(r.url()).searchParams.keys()].sort().join("&")}`));
    await p.goto(base + at, { waitUntil: "domcontentloaded" });
    return { ctx, p, errors };
  };
  const shot = async (p: Any, name: string) => SHOT && (mkdirSync(SHOT, { recursive: true }), await p.waitForTimeout(500), await p.screenshot({ path: path.join(SHOT, `${name}.png`), fullPage: true }));
  const wide = async (p: Any) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const ready = (p: Any) => p.locator(".l5-body:not([data-pending]) :is([data-hero], [data-cards])").first().waitFor({ timeout: 30_000 });
  let stop = await serve({});
  try {
    console.log("\n6. With it off");
    const offReads: string[] = [];
    const off = await open(TOK5.PRO, 1440, "/?p=radar", offReads);
    await off.p.locator(".op-row, [data-radar-row], .u3 .op").first().waitFor({ timeout: 30_000 }).catch(() => {});
    check("nothing of the new page is there", (await off.p.locator(".l5").count()) === 0 && (await off.p.locator("main").innerText()).includes("Harborline Data"));
    await shot(off.p, "off-1440");
    await off.p.waitForTimeout(1500);
    await off.ctx.close();
    await stop();
    stop = await serve({ RN_LOOK5: "1" });

    console.log("\n7. Crystal Ball");
    for (const width of [1440, 2000, 390]) {
      const reads: string[] = [];
      const { p, ctx, errors } = await open(TOK5.PRO, width, "/?p=radar", reads);
      await ready(p);
      const early = [...reads];
      await p.waitForTimeout(2500);
      const hero = p.locator("[data-hero]");
      check(`${width}: one large card with its dated facts and one button`, (await hero.count()) === 1 && (await hero.locator(".l5-dt li").count()) >= 1 && (await hero.locator("[data-step]").count()) === 1, await hero.allInnerTexts());
      check(`${width}: every other company has a card, once`, (await p.locator("[data-cards] [data-card]").count()) === 9);
      const steps: string[] = await p.locator("[data-step]").allInnerTexts();
      check(`${width}: each card has its next step, and a company with nobody on file says Find a contact`, steps.length === 10 && steps.every((x) => x.trim()) && steps.filter((x) => x === "Find a contact").length >= 4 && steps.some((x) => /Dana|Priya|Tom/.test(x)), steps);
      check(`${width}: no line is said twice as X, and Y`, !/, (and|not|so) /.test(await p.locator(".l5-gr, .l5-hero").allInnerTexts().then((x: string[]) => x.join(" "))));
      const texts: string[] = await p.locator("[data-hero] h2, [data-card] h3").allInnerTexts();
      check(`${width}: no headline says a title twice`, texts.every((x) => !/(\b\w+ \w+ of \w+\b).*\1/i.test(x.replace(/\s+/g, " "))), texts);
      const [tb, hb] = [await p.locator(".l5-top").boundingBox(), await hero.boundingBox()];
      check(`${width}: the large card stands clear of the tabs`, hb.y - (tb.y + tb.height) >= 14, [tb, hb]);
      check(`${width}: nothing wider than the screen, no error`, (await wide(p)) <= 0 && errors.length === 0, errors);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main.l5 :is(button, a)")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.innerText || x.getAttribute("aria-label")));
      check(`${width}: every tap is 44 high`, small.length === 0, small);
      if (width === 1440) {
        const extra = [...new Set(early)].filter((x) => !offReads.includes(x));
        check("no request of its own before the first card", extra.length === 0, extra);
      }
      await shot(p, `crystal-pro-${width}`);
      await ctx.close();
    }
    {
      const { p, ctx } = await open(TOK5.PRO, 1440, "/?p=radar");
      await ready(p);
      const t0 = await p.locator(".l5-face button", { hasText: "Table" }).count();
      check("Cards and Table stand beside Filter, outside it", t0 === 1 && (await p.locator(".l5-end [data-filter-open]").count()) === 1);
      await p.locator(".l5-face button", { hasText: "Table" }).click();
      await p.locator(".cb-host table, .cb-host [role=table], .cb-host [role=grid]").first().waitFor();
      const heads = (await p.locator(".cb-host thead th, .cb-host [role=columnheader]").allInnerTexts()).map((x: string) => x.trim()).filter(Boolean);
      check("the table shows in one tap, with its columns", heads.length >= 6, heads);
      const under = (await p.locator(".cb-host").first().boundingBox())!.y - ((b) => b.y + b.height)((await p.locator(".l5-top").boundingBox())!);
      check("the table starts under the tabs, with no gap", under <= 40, under);
      await shot(p, "crystal-table-1440");
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator(".cb-host table, .cb-host [role=table], .cb-host [role=grid]").first().waitFor();
      check("the table is still the choice after a reload", (await p.locator(".l5-face [aria-pressed=true]").innerText()).trim() === "Table");
      await p.locator(".l5-face button", { hasText: "Cards" }).click();
      await ready(p);
      await p.locator("[data-filter-open]").click();
      await p.locator(".l5-side").waitFor();
      const f = await p.locator(".l5-side").innerText();
      check("Filter has the ideal client, the days and what matters, and no Cards or Table", /Your ideal client/.test(f) && /Last 7 days/.test(f) && (await p.locator("[data-tune]").count()) === 7 && !/Cards|Show as/.test(f), f);
      await shot(p, "crystal-filter-1440");
      await p.locator("[data-range='7d']").click();
      await p.locator("[data-filter-show]", { hasText: "Show 3 companies" }).waitFor({ timeout: 10_000 }).catch(() => {});
      check("the button says how many are left", /Show 3 companies/.test(await p.locator("[data-filter-show]").innerText()), await p.locator("[data-filter-show]").innerText());
      await p.locator("[data-range='30d']").click();
      await p.keyboard.press("Escape");
      await p.locator("[data-kind='grow']").click();
      const grow = await p.locator("[data-card]").count();
      await p.locator("[data-card]").nth(1).locator("[data-card-open]").click();
      await p.waitForTimeout(1500);
      await p.goBack();
      await ready(p);
      check("Back is the same list, on the same chip", (await p.locator("[data-kind='grow']").getAttribute("aria-selected")) === "true" && (await p.locator("[data-card]").count()) === grow);
      await p.locator("[data-kind='all']").click();
      const first = await p.locator("[data-hero]").getAttribute("data-hero");
      await p.locator("[data-hero] .l5-ln", { hasText: "Not now" }).click();
      await p.waitForTimeout(700);
      check("Not now: the next one is large at once", (await p.locator("[data-hero]").getAttribute("data-hero")) !== first);
      await p.getByRole("button", { name: "Undo" }).first().click();
      await p.waitForTimeout(1200);
      check("Undo brings it back", (await p.locator("[data-hero]").getAttribute("data-hero")) === first);
      await p.locator("[data-hero] .l5-dots").click();
      const items = await p.locator("[role=menu]").innerText();
      check("the three dots have the rest", ["Open the company", "Add to pipeline", "Why it matters", "Watch", "Refer it", "Not now"].every((x) => items.includes(x)), items);
      await p.getByRole("menuitem", { name: /Why it matters/ }).click();
      check("Why it matters has what Merlin sees and how it fits", /What Merlin sees/i.test(await p.locator(".l5-side").innerText()));
      await shot(p, "crystal-why-1440");
      await ctx.close();
    }
    for (const width of [1440, 390]) {
      const bodies: string[] = [];
      const x = await br.newContext({ viewport: { width, height: 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
      await x.addCookies([{ name: "rn_table", value: TOK5.FREE, url: base }]);
      await x.addInitScript("globalThis.__name = (f) => f");
      const p = await x.newPage();
      p.on("response", async (r: Any) => r.url().startsWith(base) && /json|html|x-component/.test(r.headers()["content-type"] ?? "") && bodies.push(`${r.url()} ${await r.text().catch(() => "")}`));
      await p.goto(`${base}/?p=radar`, { waitUntil: "domcontentloaded" });
      await ready(p);
      await p.waitForTimeout(3000);
      // The three with somebody the member met are open to them (lib/table.ts identityHidden); the seven others are locked.
      const shut = ["lark", "kestrel", "norwood", "pine", "copper", "mill", "fern"].map((k) => CO5[k as keyof typeof CO5][1]);
      const hit = bodies.flatMap((t) => [...shut, ...TELLING5].filter((n) => t.toLowerCase().includes(n.toLowerCase())).map((n) => `${n}: ${t.slice(0, 90)}`));
      check(`Free, ${width}: no answer names a locked company, an amount, a place or a bought company`, bodies.length > 1 && hit.length === 0, hit);
      check(`Free, ${width}: a locked card says Unlock with the price, or free`, (await p.locator("[data-locked] :is(button)", { hasText: /Unlock/ }).count()) >= 5, await p.locator("[data-locked]").first().innerText().catch(() => "none"));
      check(`Free, ${width}: See Pro is one strip`, (await p.locator("[data-strip=free]").count()) === 1);
      await shot(p, `crystal-free-${width}`);
      await x.close();
    }
    for (const [who, tok] of [["few", TOK5.FEW], ["state", TOK5.STATE]] as const)
      for (const width of who === "few" ? [1440, 390] : [1440]) {
        const { p, ctx } = await open(tok, width, "/?p=radar");
        await ready(p);
        await p.waitForTimeout(1500);
        check(`${who}, ${width}: ${who === "few" ? "a dated fact has the large card" : "with no dated fact there is no large card"}`, (await p.locator("[data-hero]").count()) === (who === "few" ? 1 : 0));
        check(`${who}, ${width}: a short list shows where more come from`, (await p.locator("[data-find-more] .l5-cx").count()) >= 2);
        await shot(p, `crystal-${who}-${width}`);
        await ctx.close();
      }
  } finally {
    await stop();
    await br.close();
  }
}
