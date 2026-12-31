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
  check("a short headline counts the places, and leaves one place alone", W.shortHead("Opening offices in Boise and Tucson") === "Opening 2 offices" && W.shortHead("Opening offices in Boise, Reno, and Tucson") === "Opening 3 offices" && W.shortHead("Opening an office in Boise") === "Opening an office in Boise" && W.shortHead("New CEO") === "New CEO");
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
  check("Not now is listed under Hidden, to bring back", after.out.some((r: Any) => r.id === a), after.out);
  const later = (await crystalPage(TOK5.PRO, null, "30d", Date.now() + 9 * DAY)) as Any;
  check("days later: Not now stays gone, Later is back", !later.rows.some((r: Any) => r.id === a) && later.rows.some((r: Any) => r.id === b2));
  await T.perform(TOK5.PRO, { type: "move", id: a, op: "undo" } as never);
  check("Undo brings it back", (await ids(TOK5.PRO)).includes(a));

  console.log("\n5. Every function there today is on the new page (docs of where each went: the names below)");
  const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
  const page = src("app/post/ui3/look5/Crystal5.tsx") + src("app/post/ui3/look5/Filter5.tsx") + src("app/post/ui3/look5/step.tsx") + src("app/post/ui3/look5/Table5.tsx") + src("app/post/ui3/look5/Why5.tsx") + src("app/post/ui3/look5/Out5.tsx");
  for (const [what, has] of Object.entries({
    "Edit ideal client": /openProfile/, "Today, 7 and 30 days": /setRadarRange/, "What matters to you": /radarTune/, "the table": /<Table5 /, "sort by any heading": /<SortHeader/, "tick rows": /unlockMany/, "Write notes": /setNotes/, "added columns": /companyCell/, "where I know someone": /setRadarKnow/, "a day's link": /c\.toBase/, Hidden: /OutRow/, "Not for me, and why": /OUT_WORDS\[k\]/, "a full-time leader": /<LeaderReport/, "say what matters": /tuneFromWords/, Reset: /data-tune-reset/, "email and Slack": /openPage\("notifications"\)/, "every kind": /setKind\(y\.k\)/, "Act now": /<ActNowPanel/, "My signals": /<MySignalsSheet/, "open roles": /<HiringNow embedded/,
    Open: /label: "Open the company"/, "Add to pipeline": /CO_ACT_WORDS\.pipeline/, Refer: /<PassButton/, Watch: /acts\.follow/, "Why it matters": /<WhySide/, "Not now": /label: "Not now"/, "who leads": /whoLeadsAsk/, "how strong": /STRENGTH_LEGEND/, "how the days count": /RANGE_RULE/,
    "Show more": /onMore/, "Free's strip": /openPlans\("crystal"\)/, "the trial's day": /TRIAL_OPENS_DAILY/, "nothing today": /NO_SIGNALS_TODAY/, "companies outside": /outsideSay/, Lookalikes: /data-crystal-lookalikes/, Visitors: /data-crystal-looking/,
  })) check(what, has.test(page));

  console.log("\n5b. The logo of where a contact came from");
  const { sourceMarks, marksSay } = await import("../lib/sourceMarks");
  const logos = (x: Any) => sourceMarks(x).join(" ");
  check("Google and LinkedIn: both logos, said to a screen reader", logos({ src: ["google", "linkedin"], gsrc: ["calendar"] }) === "google linkedin" && marksSay(["google", "linkedin"]) === "From Google and LinkedIn");
  check("typed by hand, a contacts file or messages on Merlin: no logo", logos({ src: ["csv"] }) === "" && logos({ src: ["messages"] }) === "" && logos({}) === "" && marksSay([]) === "");
  check("saved by the member's own app: that app, never Google", logos({ src: ["google"], gsrc: ["claude"], app: "chatgpt" }) === "chatgpt" && logos({ src: ["google"], gsrc: ["claude"], app: "claude" }) === "claude");
  check("saved by an app that is not known: no logo", logos({ src: ["google"], gsrc: ["claude"] }) === "");
  check("a source that is not connected any more: no logo", logos({ src: ["google", "linkedin"], gsrc: ["calendar"], off: ["google"] }) === "linkedin");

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
  // The page scrolls inside its frame: the window grows to hold all of it for the picture.
  const shot = async (p: Any, name: string) => {
    if (!SHOT) return;
    mkdirSync(SHOT, { recursive: true });
    const v = p.viewportSize();
    const tall = (await p.locator("[role=dialog]").count()) ? v.height : await p.evaluate(() => { let x: Element | null = document.querySelector("main"); let top = innerHeight; while (x) (top = Math.max(top, x.scrollHeight)), (x = x.parentElement); return top + 90; });
    await p.setViewportSize({ width: v.width, height: Math.min(4200, tall) });
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(SHOT, `${name}.png`) });
    await p.setViewportSize(v);
    await p.waitForTimeout(200);
  };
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
      const mark = p.locator("[data-card]", { hasText: "You know Priya" }).locator("[data-src-logo]");
      check(`${width}: beside You know Priya, the logos of Google and LinkedIn, with their label`, (await mark.getAttribute("data-src-logo")) === "google linkedin" && (await mark.getAttribute("aria-label")) === "From Google and LinkedIn" && (await mark.locator("img").evaluateAll((l: HTMLImageElement[]) => l.length === 2 && l.every((x) => x.naturalWidth > 0 || /\.svg/.test(x.src)))));
      check(`${width}: nobody Merlin has on file has one`, (await p.locator("[data-card]", { hasText: "Iris Calmade decides" }).locator("[data-src-logo]").count()) === 0);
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
      const tb = p.locator(".cg3-tw table");
      await tb.waitFor();
      await p.locator("[data-row] [data-step]:not([data-step=wait])").first().waitFor();
      const heads = (await tb.locator("thead th").allInnerTexts()).map((x: string) => x.trim()).filter(Boolean);
      check("the table shows in one tap, with its columns", ["Company", "Likely", "Why now", "Date", "You know", "Next step"].every((h) => heads.includes(h)), heads);
      check("no panel over or beside it by itself", (await p.locator(".l5-side, .cb-side, aside.cb-side").count()) === 0);
      const fits = async () => p.locator(".cg3-scroll").evaluate((x: HTMLElement) => x.scrollWidth - x.clientWidth);
      check("it fits 1440 with no sideways scroll", (await fits()) <= 0 && (await wide(p)) <= 0, await fits());
      const look = await tb.evaluate((x: HTMLElement) => ({ head: getComputedStyle(x.querySelector("th")!).backgroundColor, size: getComputedStyle(x.querySelector("tbody td:nth-child(5)")!).fontSize }));
      check("in the look of the Companies table", look.head === "rgb(15, 44, 33)" && look.size === "14px", look);
      check("a next step on every row", (await tb.locator("tbody tr").count()) === (await tb.locator("tbody tr :is([data-step], [data-unlock-co], .cg3-btn)").count()), await tb.locator("tbody tr").count());
      check("High, Medium and Low", (await tb.locator(".l5-band").allInnerTexts()).every((x: string) => /^(High|Medium|Low)$/.test(x.trim())) && (await tb.locator(".l5-band").count()) > 0);
      await shot(p, "crystal-table-1440");
      const names = async () => tb.locator("tbody .cg3-co").allInnerTexts();
      const was = await names();
      await tb.locator("thead button", { hasText: "Company" }).click();
      check("a heading sorts", JSON.stringify(await names()) === JSON.stringify([...was].sort((a: string, b: string) => a.localeCompare(b))), await names());
      await p.locator(".cg3-f", { hasText: /^Sort:/ }).click();
      await p.locator(".cg3-opt", { hasText: "Most likely first" }).click();
      check("Sort puts the list back in its own order", JSON.stringify(await names()) === JSON.stringify(was), await names());
      await p.locator("[data-t-range='7d']").click();
      await p.waitForFunction(() => document.querySelectorAll("[data-row]").length === 3, undefined, { timeout: 10_000 }).catch(() => {});
      check("the days filter it", (await tb.locator("tbody tr").count()) === 3, await tb.locator("tbody tr").count());
      await p.locator("[data-t-range='30d']").click();
      await p.waitForFunction((n: number) => document.querySelectorAll("[data-row]").length === n, was.length, { timeout: 10_000 }).catch(() => {});
      const cut = await tb.locator("[data-reason] > span").evaluateAll((xs: HTMLElement[]) => xs.filter((x) => x.scrollWidth > x.clientWidth + 1 || /…/.test(x.innerText)).map((x) => x.innerText));
      check("no reason is cut, and two offices are counted", cut.length === 0 && (await tb.locator("[data-reason]", { hasText: "Opening 2 offices" }).count()) === 1, cut);
      await tb.locator("[data-reason]", { hasText: "Opening 2 offices" }).click();
      check("the window names the cities", /Boise and Tucson/.test(await p.locator(".l5-side").innerText()));
      await p.locator(".l5-side .l5-x").click();
      await tb.locator("[data-reason]").first().click();
      await p.locator(".l5-side").waitFor();
      const off = await p.locator(".l5-side").evaluate((x: HTMLElement) => ((r) => [Math.abs(r.left + r.width / 2 - innerWidth / 2), Math.abs(r.top + r.height / 2 - innerHeight / 2)])(x.getBoundingClientRect()));
      check("a row's reason opens why it is here, in the middle of the screen", off.every((n: number) => n <= 1) && /What Merlin sees/i.test(await p.locator(".l5-side").innerText()), off);
      await p.locator(".l5-side [data-step]:not([data-step=wait])").waitFor();
      const win = await p.locator(".l5-side").innerText();
      check("the window says the match and the proof plainly", /Matches your ideal client/.test(win) && /You raised Dunmere Freight’s win rate from 18% to 31% in 6 months\./.test(win) && !/parts match|Your proof/.test(win), win);
      check("the whole window fits 1440 by 900", await p.locator(".l5-side-b").evaluate((x: HTMLElement) => x.scrollHeight <= x.clientHeight + 1), await p.locator(".l5-side-b").evaluate((x: HTMLElement) => [x.scrollHeight, x.clientHeight, innerHeight]));
      await shot(p, "crystal-table-why-1440");
      await p.locator("[data-not-for-me]").click();
      check("Not for me asks why", (await p.locator("[data-out]").count()) === 4);
      const gone = await tb.locator("tbody tr").first().getAttribute("data-row");
      await p.locator("[data-out=size]").click();
      await p.waitForFunction((id: string) => !document.querySelector(`[data-row="${id}"]`), gone, { timeout: 10_000 }).catch(() => {});
      check("and it leaves the table", (await p.locator(`[data-row="${gone}"]`).count()) === 0 && (await p.locator(".l5-side").count()) === 0);
      await p.locator("[data-t-out]").click();
      await p.locator(`[data-out-row="${gone}"]`).waitFor();
      check("Hidden lists it with the reason", /Too small or too big/.test(await p.locator(`[data-out-row="${gone}"]`).innerText()));
      await shot(p, "crystal-table-out-1440");
      await p.locator(`[data-out-row="${gone}"] button`, { hasText: "Bring it back" }).click();
      await p.locator(`[data-out-row="${gone}"]`).waitFor({ state: "detached" });
      await p.locator("[data-t-out]").click();
      check("Bring it back puts it back", await p.locator(`[data-row="${gone}"]`).waitFor({ timeout: 10_000 }).then(() => true, () => false));
      await tb.locator("tbody .l5-tick").nth(0).click();
      await tb.locator("tbody .l5-tick").nth(1).click();
      const bar = await p.locator(".l5-pk").innerText();
      check("ticked rows can go to the pipeline, be watched, get notes or go", ["2 picked", "Add to pipeline", "Watch", "Write notes", "Not now", "Clear"].every((x) => bar.includes(x)), bar);
      await shot(p, "crystal-table-picked-1440");
      await p.locator(".l5-pk .clr").click();
      await p.locator(".cg3-f", { hasText: "Columns" }).click();
      await p.locator(".cg3-opt", { hasText: "Industry" }).click();
      await p.keyboard.press("Escape");
      check("a column can be added", (await tb.locator("thead th").allInnerTexts()).some((x: string) => x.trim() === "Industry"));
      check("the button stays in reach with more columns", await tb.locator("tbody tr").first().locator("[data-step], .cg3-btn").first().evaluate((x: HTMLElement) => ((r) => r.right <= innerWidth && r.left > 0)(x.getBoundingClientRect())));
      const tall = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main.l5 :is(button, a)")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 35.5).map((x) => x.innerText || x.getAttribute("aria-label")));
      check("no tiny taps in the table", tall.length === 0, tall);
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator(".cg3-tw table").waitFor();
      check("the table is still the choice after a reload", (await p.locator(".l5-face [aria-pressed=true]").innerText()).trim() === "Table");
      await p.locator(".l5-face button", { hasText: "Cards" }).click();
      await ready(p);
      await p.locator("[data-filter-open]").click();
      await p.locator(".l5-side").waitFor();
      const f = await p.locator(".l5-side").innerText();
      check("Filter has the ideal client, the days and what matters, and no Cards or Table", /Your ideal client/.test(f) && /Last 7 days/.test(f) && (await p.locator("[data-tune]").count()) === 7 && !/Cards|Show as/.test(f), f);
      const mid = async () => p.locator(".l5-side").evaluate((x: HTMLElement) => ((r) => [Math.abs(r.left + r.width / 2 - innerWidth / 2), Math.abs(r.top + r.height / 2 - innerHeight / 2)])(x.getBoundingClientRect()));
      check("Filter opens in the middle of the screen", (await mid()).every((n: number) => n <= 1), await mid());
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
      check("Why it matters opens in the middle too", (await mid()).every((n: number) => n <= 1), await mid());
      await shot(p, "crystal-why-1440");
      await ctx.close();
    }
    {
      // The table view on every page with a list: in at most one tap, with its columns and its filters.
      const T_ = "table, [role=table], [role=grid]";
      for (const [page, at, tap, min] of [
        ["Companies", "/?p=companies", "Table", 5],
        ["Crystal Ball", "/?p=radar", "Table", 6],
        ["People", "/?p=companies", "People", 4],
        ["Seats", "/?p=seats", "All seats", 5],
      ] as const) {
        const { p, ctx } = await open(TOK5.PRO, 1440, at);
        await p.locator("main").first().waitFor();
        await p.waitForTimeout(3500);
        const seen = () => p.locator(`main :is(${T_})`).first().isVisible().catch(() => false);
        let taps = 0;
        if ((page === "People" || !(await seen())) && tap) {
          taps++;
          await p.locator("main :is(button, a, [role=tab])", { hasText: new RegExp(`^${tap}`) }).first().click({ timeout: 8000 }).catch(() => {});
          await p.locator(`main :is(${T_})`).first().waitFor({ timeout: 10_000 }).catch(() => {});
        }
        const heads = (await p.locator("main :is(thead th, [role=columnheader])").allInnerTexts()).map((x: string) => x.trim()).filter(Boolean);
        const tools = await p.locator("main :is(button, a, select, input)").evaluateAll((l: HTMLElement[]) => l.map((x) => x.innerText || x.getAttribute("aria-label") || x.getAttribute("placeholder") || "").filter((x) => /filter|sort|tune|stage|function|industry|find|search|column/i.test(x)).map((x) => x.slice(0, 40)));
        check(`${page}: its table shows in ${taps ? "one tap" : "no tap"}, with its columns and filters`, (await seen()) && heads.length >= min && tools.length >= 1 && (page !== "People" || heads.some((x) => /^(?:name|person|people)/i.test(x))), { heads, tools, text: (await p.locator("main").first().innerText()).slice(0, 300) });
        await shot(p, `table-${page.replace(/ /g, "-").toLowerCase()}-1440`);
        await ctx.close();
      }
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

    console.log("\n8. A company's page");
    const at = (k: keyof typeof CO5) => `/?c=${T.tableInternals.pubId(CO5[k][0])}`;
    // The table for Free, and on a phone: nothing in it names a locked company.
    for (const [who, tok, width] of [["pro", TOK5.PRO, 390], ["free", TOK5.FREE, 1440], ["free", TOK5.FREE, 390]] as const) {
      const { p, ctx, errors } = await open(tok, width, "/?p=radar");
      await ready(p);
      await p.locator(".l5-face button").nth(1).click();
      await p.locator(".cg3-tw tbody tr").first().waitFor();
      await p.waitForTimeout(1200);
      const rows = await p.locator(".cg3-tw tbody tr").allInnerTexts();
      check(`${who}, ${width}: the table draws, the page itself never wider than the screen`, rows.length > 0 && (await wide(p)) <= 0 && errors.length === 0, { rows, errors });
      if (who === "free") {
        const shut = (await p.locator(".cg3-tw tr[data-locked]").allInnerTexts()).join("\n");
        check(`${who}, ${width}: a locked row has no name, amount, place or exact day, and unlocks`, shut.length > 0 && !TELLING5.some((x) => shut.includes(x)) && !NAMES5.some((x) => shut.includes(x)) && /Unlock/.test(shut), shut);
      }
      if (width === 390) {
        const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main.l5 :is(button, a)")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.innerText || x.getAttribute("aria-label")));
        check(`${who}, ${width}: every tap in the table is 44 high`, small.length === 0, small);
      }
      await shot(p, `crystal-table-${who}-${width}`);
      await ctx.close();
    }
    const drawn = (p: Any) => p.locator(".l5 [data-co-top]:not([data-co-top=wait])").first().waitFor({ timeout: 30_000 });
    for (const width of [1440, 2000, 390]) {
      const { p, ctx, errors } = await open(TOK5.PRO, width, at("harbor"));
      await drawn(p);
      await p.waitForTimeout(2500);
      const hero = p.locator("[data-co-top]");
      const said = await hero.innerText();
      check(`${width}: why now with its two dated facts, and never that a leader left`, (await hero.locator(".l5-dt li").count()) === 2 && /hiring 4 salespeople|no longer lists/.test(said) && /Took their VP of Sales off the team page/.test(said) && !/\bleft\b|has no /.test(said), said);
      check(`${width}: one lime button, the real next step, then the rest`, (await p.locator("main .l5-go:visible").count()) === 1 && /Priya/.test(await p.locator("main .l5-go").innerText()) && (await hero.locator("[data-co-act=pipeline]").count()) === 1, said);
      const you = await p.locator("[data-why-you]").innerText();
      check(`${width}: why you, from the member's own case and its numbers`, /You raised Dunmere Freight’s win rate\./.test(you.replace(/\s+/g, " ")) && /18%[\s\S]*31%/.test(you) && /See the case study/.test(you), you);
      const intro = await p.locator("[data-intro]").innerText();
      check(`${width}: who can introduce the member`, /Priya/.test(intro) && /You/.test(intro) && /warm path|every way in/.test(intro), intro);
      check(`${width}: her logos stand beside her name there`, (await p.locator("[data-intro] [data-src-logo]").getAttribute("data-src-logo")) === "google linkedin");
      const talk = await p.locator("[data-co-talk]").innerText();
      check(`${width}: who to talk to, and who decides`, /Marcus decides on this hire\./.test(talk) && /Marcus Bell/.test(talk) && /Add a person/.test(talk), talk);
      const facts = await p.locator("[data-co-facts]").innerText();
      check(`${width}: the facts, the matches checked, the missing one to add`, /matches your ideal client\./.test(facts) && (await p.locator("[data-match]").count()) >= 5 && /Add it/.test(facts) && /1, in Finance/.test(facts), facts);
      const hist = await p.locator("[data-co-history]").innerText();
      check(`${width}: the history says what the team page showed`, /Took their VP of Sales off the team page\./.test(hist) && /Posted 4 sales jobs\./.test(hist) && !/VP of Sales left/.test(hist), hist);
      check(`${width}: nothing wider than the screen, no error`, (await wide(p)) <= 0 && errors.length === 0, errors);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("main.l5 :is(button, a)")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5 && getComputedStyle(x).display !== "inline" && !((x.closest(".cop-row")?.getBoundingClientRect().height ?? 0) >= 60 && x.matches(".cop-who, .cop-why"))).map((x) => `${x.className}: ${x.innerText || x.getAttribute("aria-label")}`));
      check(`${width}: every tap is 44 high`, small.length === 0, small);
      await shot(p, `company-full-${width}`);
      await ctx.close();
    }
    {
      const { p, ctx } = await open(TOK5.PRO, 1440, at("harbor"));
      await drawn(p);
      await p.waitForTimeout(1500);
      await p.locator("[data-co-seats]").click();
      check("every seat, in full, in one tap", /Lena Ortiz/.test(await p.locator("[data-co-sheet=seats]").innerText()));
      await p.keyboard.press("Escape");
      if (await p.locator("[data-co-all=people]").count()) {
        await p.locator("[data-co-all=people]").click();
        const all = await p.locator("[data-co-people]").innerText();
        check("everyone in one tap, each once", ["Marcus Bell", "Priya Raman", "Lena Ortiz"].every((x) => all.split(x).length === 2), all);
        await p.locator("[data-co-people-close]").click();
      } else check("everyone in one tap, each once", false, "no See all");
      await p.locator("[data-co-all=facts]").click();
      check("every fact in one tap", (await p.locator("[data-co-fact]").count()) >= 13, await p.locator("[data-co-fact]").count());
      const more = await p.locator("[data-co-more]").innerText();
      check("See all facts: no empty heading, no three sentences, nothing Merlin hasn't done", !/No About yet|Hires fractionals|From member|hasn.t checked|They hired fractionals/.test(more) && (await p.locator("[data-co-more] dd").allInnerTexts()).every((x: string) => x.trim().length > 0), more);
      check("a full-time leader can still be told", /They have a full-time sales leader/i.test(more), more);
      await shot(p, "company-facts-1440");
      await p.locator("#co-note-new").fill("Ask about the board");
      await p.locator("[data-co-note-save]").click();
      await p.locator("[data-co-notes]", { hasText: "Ask about the board" }).waitFor({ timeout: 8000 });
      check("a note is kept, to change or remove", /Change[\s\S]*Remove/.test(await p.locator("[data-co-notes]").innerText()));
      await p.locator(".l5-coh .l5-dots").click();
      const items = await p.locator("[role=menu]").innerText();
      check("the three dots have every rare move", ["See every way in", "Refer it", "Bring in a partner", "See what to charge", "Find companies like it", "Add what you know", "Watch it", "Copy link"].every((x) => items.includes(x)), items);
      await p.keyboard.press("Escape");
      await p.locator("[data-co-act=pipeline]").click();
      await p.locator(".l5-stg [aria-current=step]").waitFor({ timeout: 8000 });
      check("added: the stages show, at Target, with Not now", (await p.locator(".l5-stg .on").innerText()) === "Target" && (await p.locator("[data-co-notnow]").waitFor({ timeout: 8000 }).then(() => true, () => false)), await p.locator("main").innerText());
      await shot(p, "company-target-1440");
      await p.locator("[data-step=ask]").click();
      check("the button opens the ask, ready to read", await p.locator("[role=dialog]").first().waitFor({ timeout: 8000 }).then(() => true, () => false));
      await ctx.close();
    }
    for (const [name, k, tok] of [["few", "kin", TOK5.PRO], ["locked-few", "kin", TOK5.FREE], ["locked", "kestrel", TOK5.FREE], ["locked-gap", "copper", TOK5.FREE]] as const)
      for (const width of [1440, 390]) {
        const bodies: string[] = [];
        const x = await br.newContext({ viewport: { width, height: 900 }, timezoneId: "UTC", reducedMotion: "reduce" });
        await x.addCookies([{ name: "rn_table", value: tok, url: base }]);
        await x.addInitScript("globalThis.__name = (f) => f");
        const p = await x.newPage();
        p.on("response", async (r: Any) => r.url().startsWith(base) && /json|html|x-component/.test(r.headers()["content-type"] ?? "") && bodies.push(`${r.url()} ${await r.text().catch(() => "")}`));
        await p.goto(base + at(k), { waitUntil: "domcontentloaded" });
        await drawn(p);
        await p.waitForTimeout(3000);
        const text = await p.locator("main.l5").innerText();
        check(`${name}, ${width}: one lime button, nothing wider than the screen`, (await p.locator("main .l5-go:visible, main .l5-acts .lkp:visible").count()) === 1 && (await wide(p)) <= 0, text);
        if (tok === TOK5.FREE) {
          const tell = [CO5[k][1], CO5[k][1].toLowerCase().replace(/[^a-z]+/g, "") + ".example", "$12", "12 million", "$10M"];
          const hit = bodies.flatMap((t) => tell.filter((n) => t.toLowerCase().includes(n.toLowerCase())).map((n) => `${n}: ${t.slice(0, 90)}`));
          check(`${name}, ${width}: no answer, address or line names it, or its raise`, bodies.length > 1 && hit.length === 0 && !tell.some((n) => `${p.url()} ${text}`.toLowerCase().includes(n.toLowerCase())), hit);
          check(`${name}, ${width}: its button unlocks it`, /Unlock/.test(await p.locator("[data-co-top]").innerText()), text);
        } else {
          check(`${name}, ${width}: the name has its website under it and no line about what is missing`, /kinfieldsoftware\.example/.test(await p.locator("[data-head-facts]").innerText()) && !/not on file/i.test(await p.locator("[data-head-facts]").innerText()), await p.locator("[data-head-facts]").innerText());
          check(`${name}, ${width}: No history yet`, /No history yet\./.test(await p.locator("[data-co-history]").innerText()) && !/Nothing has happened/.test(text));
          const blank = await p.locator(".l5-auto > .l5-cx.t").evaluateAll((l: HTMLElement[]) => Math.min(...l.map((x) => ((r) => r.bottom - Math.max(...[...x.children].map((y) => y.getBoundingClientRect().bottom)))(x.getBoundingClientRect()))));
          const hole = await p.locator(".l5-auto > .l5-cx.t").evaluateAll((l: HTMLElement[]) => Math.max(...l.map((x) => ((k) => Math.max(0, ...k.slice(1).map((y, n) => y.getBoundingClientRect().top - k[n].getBoundingClientRect().bottom)))([...x.children]))));
          check(`${name}, ${width}: the empty cards are as short as what they say`, blank <= 28 && hole <= 90, { blank, hole });
          check(`${name}, ${width}: it asks what the member knows, and looks for someone`, /What do you know about Kinfield Software\?/.test(text) && /Find who hires at|Add Kinfield/.test(text) && /No one is listed/.test(text), text);
        }
        await shot(p, `company-${name}-${width}`);
        await x.close();
      }
  } finally {
    await stop();
    await br.close();
  }
}
