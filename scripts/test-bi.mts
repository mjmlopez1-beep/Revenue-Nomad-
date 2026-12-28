/**
 * Deals and Money in the look of Dec 28, 2026 (RN_BI, app/post/ui3/work/pipeline/bi and app/post/ui3/work/money/bi). First what
 * the day to start looking, the four numbers and the lists are made of, in process; then the built app in a browser, on made-up
 * members (scripts/biWorld.mts). Money's own rules are scripts/test-money.mts; the new Pipeline's are scripts/test-pipe2.mts.
 *
 *   npm run build && BI_PORT=4910 npx tsx scripts/test-bi.mts
 *   BI_ONLY=pure     the first half alone, no build and no server
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { aimHead, aimNumbers, changesOf, examplePage, sharesOf, shortOf, standOf, startBy, winTime } from "../lib/moneyAim";
import { moneyPage } from "../lib/moneyPage";
import type { MoneySource } from "../lib/moneyTypes";
import { lostHead, lostRows, needHead, openRows, reached, stagesOf } from "../lib/pipeBi";
import type { PipelineRec } from "../lib/pipeline";
import { BI_DAY, addBoard, addWon } from "./biWorld.mts";
import { chromium, moneyApp } from "./moneyApp.mts";
import { moneyEnv, moneyMember, moneyToken, writeMoneyWorld } from "./moneyWorld.mts";
import { WORLDS } from "./moneyWorlds.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, saw?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok && saw !== undefined) console.log(`     saw ${JSON.stringify(saw)?.slice(0, 600)}`);
};
const is = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const pageOf = (key: string, more: Partial<MoneySource> = {}) => moneyPage({ ...WORLDS[key](), ...more });

/* ---------- the day, the numbers and the lists ---------- */
{
  const p = pageOf("goal");
  is("Vera's plan starts this month and has 12 months", [p.months.length, p.months[0].month, p.months[11].month], [12, "2027-01", "2027-12"]);
  is("three months to win a client: May 1 for August", startBy(p, 3), { k: "by", day: "2027-05-01", short: "2027-08", by: 750_000 });
  is("one month: July 1", (startBy(p, 1) as any).day, "2027-07-01");
  is("six months: February 1", (startBy(p, 6) as any).day, "2027-02-01");
  is("the headline", aimHead(startBy(p, 3), p.today), "Start looking for a client by May 1.");
  const n = aimNumbers(p);
  is("the four numbers", [n.need, n.best, n.of, n.signedOnly, n.signed, n.short], [2_000_000, 6, 12, 0, 2_950_000, { by: 750_000, upTo: false, n: 6, when: "in Jan and from Aug" }]);
  // February to July are $4,500 over. That is never taken off what January and August are short.
  check("a month over the goal hides none under it", p.months.some((m) => m.best > m.goal!) && n.short!.by === 750_000);
  is("in December both near months are named", aimNumbers(pageOf("bi")).short!.when, "in Dec, Jan and from Aug");
  is("the 12 months of December go into the next year", [pageOf("bi").months[0].month, pageOf("bi").months[11].month], ["2026-12", "2027-11"]);
  is("what could change the plan", changesOf(p).map((c) => [c.face.short, c.line, c.button?.label]), [["Larkfield", "If they say no, short from February", "Draft check-in"], ["Norwood", "Can opt out until January 15", "Ask for 6 months"], ["Coppervale", "68% of what clients pay you", "Plan renewal"]]);
  is("who pays: whole percents that come to 100", sharesOf(p).map((s) => s.pct), [68, 32]);
  is("where they stand", p.clients.map((c) => standOf(c, p.today)).sort((a, b) => a.text.localeCompare(b.text)), [{ text: "Can opt out until Jan 15", hot: true }, { text: "Project ends Feb 26", hot: false }, { text: "Signed to Mar 31", hot: false }]);

  is("no goal", aimHead(startBy(pageOf("golden"), 3), p.today), "Set a goal to see when to start looking.");
  is("nobody yet", aimHead(startBy(pageOf("bare"), 3), p.today), "Add a client to see your next 12 months.");
  is("every month reaches it", aimHead(startBy(pageOf("committed"), 3), p.today), "Your goal is met through December 2027.");
  // Only January is short: nobody can be won in time for it.
  const near = pageOf("committed", { clients: WORLDS.committed().clients.map((c, k) => (k ? { ...c, terms: c.terms.map((t) => ({ ...t, start: "2027-02-01" })) } : c)) });
  is("only this month is short: nobody can fill it, and every month after it is covered", [startBy(near, 3), aimHead(startBy(near, 3), p.today)], [{ k: "ahead", from: "2027-02" }, "Your goal is met from February."]);
  // Short already, and on into the month a new client could start: no day to wait for, whatever winning takes.
  const months = (short: number[]) => ({ ...p, months: p.months.map((m, i) => ({ ...m, goal: 2_000_000, best: short.includes(i) ? 1_250_000 : 2_000_000 })) });
  const all = months([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  is("short every month: now, not a day", [1, 3, 6].map((m) => aimHead(startBy(all, m), p.today)), Array(3).fill("Start looking for a client now."));
  is("short without a break into the month to fill: now", startBy(months([0, 1, 2, 3, 4]), 3).k, "now");
  is("this month and the next are short: now", startBy(months([0, 1]), 3).k, "now");
  is("one covered month in between keeps the day", startBy(months([0, 1, 2, 4, 5]), 3), { k: "by", day: "2027-02-01", short: "2027-05", by: 750_000 });
  is("this month covered keeps the day", (startBy(months([1, 2, 3, 4, 5]), 3) as any).day, "2027-02-01");
  let past = 0;
  for (const key of Object.keys(WORLDS)) for (const m of [1, 3, 6, 12]) {
    const pg = pageOf(key);
    const s = startBy(pg, m);
    if (s.k === "by" && s.day <= pg.today) past++;
    if (s.k === "met" && pg.months.some((x) => shortOf(x))) past++;
  }
  is("in every world the day is after today, and met means met", past, 0);

  const won = (days: number, k: number) => ({ stage: "won", createdAt: "2026-01-01T00:00:00Z", dates: { reach: "2026-01-01T00:00:00Z", won: new Date(Date.UTC(2026, 0, 1 + days + k)).toISOString() } }) as never;
  is("not sure is 3 months", winTime({ win: 0 }), { months: 3, by: "usual" });
  is("four won deals say nothing yet", winTime(null, [0, 1, 2, 3].map((k) => won(150, k))), { months: 3, by: "usual" });
  is("five do", winTime(null, [0, 1, 2, 3, 4].map((k) => won(150, k))), { months: 5, by: "deals" });
  is("what the member says wins", winTime({ win: 1 }, [0, 1, 2, 3, 4].map((k) => won(150, k))), { months: 1, by: "said" });
  is("deals put in as won already say nothing", winTime(null, [0, 1, 2, 3, 4, 5].map(() => won(0, 0))).by, "usual");

  const bad: string[] = [];
  for (let d = 0; d < 366; d++) {
    const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
    const s = startBy(examplePage(day), 3);
    if (s.k !== "by") bad.push(day);
  }
  is("the example has a day to start on every day of a year", bad, []);
}
{
  const x = { today: BI_DAY, now: `${BI_DAY}T15:00:00Z`, day: (s: string) => s.slice(0, 10) } as any;
  const rec = (id: string, stage: string, o: object = {}) => ({ id, stage, name: id, company: id, to: {}, dates: { reach: "2026-12-20T00:00:00Z" }, createdAt: "2026-12-20T00:00:00Z", updatedAt: "2026-12-20T00:00:00Z", due: null, log: [], notes: [], people: [], ...o }) as unknown as PipelineRec;
  const lost = [rec("a", "lost", { never: true, lostWhy: "hired" }), rec("b", "lost", { lostWhy: "timing" }), rec("c", "lost", { backOn: "2027-03-24" }), rec("d", "notnow", { backOn: "2027-01-25", dates: { reach: "2026-11-01T00:00:00Z", sent: "2026-11-02T00:00:00Z", meeting: "2026-11-09T00:00:00Z" } })];
  const rows = lostRows(lost, x);
  is("lost: soonest to try again first, no day after, never last", rows.map((r) => [r.rec.id, r.again]), [["d", "Jan 25"], ["c", "Mar 24"], ["b", null], ["a", "Never"]]);
  is("lost: the furthest stage it got to", [rows[0].got, reached(lost[3])], ["Meeting", 4]);
  is("lost: the headline", lostHead(rows, x, (r) => r.name!), "Try d again on January 25.");
  is("stages count and add up, and say when no price is on file", stagesOf([rec("a", "sent", { value: 7000 }), rec("b", "sent", { value: 500 }), rec("c", "reach")]).slice(0, 2).map((s) => [s.n, s.words]), [[1, "No prices yet"], [2, "$7,500"]]);
  is("no open deal", [openRows([], x).need, needHead(0), needHead(1), needHead(3)], [0, "No deal needs you today.", "1 deal needs you today.", "3 deals need you today."]);
}
/* ---------- the reminder, on the server ---------- */
{
  const dir = mkdtempSync(path.join(tmpdir(), "rn-bi-"));
  writeMoneyWorld(dir, ["bi", "bi:other"]);
  const env = moneyEnv(dir, "http://localhost:1", BI_DAY, { RN_BI: "1" });
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env);
  const real = Date.now;
  const day = (d: string) => (Date.now = () => Date.parse(`${d}T15:00:00Z`));
  day(BI_DAY);
  const { aimFor, aimSet, aimTick } = await import("../lib/moneyAimStore");
  const { loadState } = await import("../lib/table");
  const tok = moneyToken("bi");
  const bell = async (key: string) => JSON.stringify((await loadState()).inbox?.[moneyMember(key)] ?? []);
  is("a day that has passed, or is today, is refused in words", [await aimSet(tok, { remind: "2026-12-01" }), await aimSet(tok, { remind: BI_DAY }), await aimSet(tok, { remind: "soon" })].map((r) => (r as any).say), Array(3).fill("Pick a day after today."));
  is("anything else is refused, and nothing is written", [(await aimSet(tok, { win: 4 }))!.ok, (await aimSet(tok, { setup: { step: 9 } }))!.ok, (await aimFor(tok))!.aim], [false, false, {}]);
  is("nobody's token gets nothing", [await aimFor("tok-nobody"), await aimSet("tok-nobody", { win: 1 })], [null, null]);
  await aimSet(tok, { remind: "2027-05-01", win: 6 });
  is("the other member has none of it", (await aimFor(moneyToken("bi:other")))!.aim, {});
  await aimTick(Date.parse("2027-04-30T15:00:00Z"));
  check("nothing rings the day before", !(await bell("bi")).includes("Start looking"));
  day("2027-05-01");
  await aimTick(Date.now());
  await aimTick(Date.now() + 2 * 3_600_000);
  day("2027-05-02");
  await aimTick(Date.now());
  const rung = await bell("bi");
  is("it rings once, on the day", rung.split("Start looking for your next client today").length - 1, 1);
  check("no amount and no client in the line", !/\$|Coppervale|Norwood|Larkfield/.test(rung.split("Start looking")[1].slice(0, 200)));
  check("the other member's bell stays quiet", !(await bell("bi:other")).includes("Start looking"));
  await aimSet(tok, { setup: { step: 3, done: true } });
  await aimSet(tok, { setup: { step: 1 } });
  is("set-up that is done stays done", (await aimFor(tok))!.aim.setup, { step: 1, done: true });
  Date.now = real;
  rmSync(dir, { recursive: true, force: true });
}

const over = () => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
};
if (process.env.BI_ONLY === "pure") over();

/* ---------- in a browser ---------- */
const PORT = Number(process.env.BI_PORT ?? 0);
if (!PORT) throw new Error("BI_PORT is the port of this suite's own server");
const br = await chromium().launch();
const EDGES = ["biNoGoal", "biOne", "biForty", "biLong", "biNever", "biMet", "biOnce", "biHour", "biPast", "biDeals"];
const words = (p: any, sel: string): Promise<string> => p.locator(sel).first().innerText().then((t: string) => t.replace(/\s+/g, " ").trim());
/** Nothing wider than the page, no word cut, no button without a name, nothing under 12 pixels, no long dash. */
const fits = (p: any): Promise<string[]> =>
  p.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page is ${document.documentElement.scrollWidth - innerWidth} wider than the window`);
    const root = document.querySelector(".bi-page, .pn")!;
    const shown = (e: Element) => (e as HTMLElement).getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
    for (const e of [...root.querySelectorAll("*")].filter(shown)) {
      const r = e.getBoundingClientRect();
      if (e.matches("button, a, input, h1, h2, td, b") && (r.right > innerWidth + 1 || r.left < -1)) out.push(`off the page: ${e.textContent!.slice(0, 40)}`);
      if (e.matches("button, a") && !(e.getAttribute("aria-label") || e.textContent!.trim())) out.push(`no name: ${e.className}`);
      if (e.children.length === 0 && e.textContent!.trim() && parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`small: ${e.textContent!.slice(0, 30)}`);
      if (e.matches("button, .bi-k b, .bi-k small, .bi-tag") && !e.closest(".w-sr") && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline") out.push(`cut: ${e.textContent!.slice(0, 40)}`);
    }
    if (/\u2014/.test((root as HTMLElement).innerText)) out.push("a long dash");
    return [...new Set(out)].slice(0, 8);
  });
/** Deals or Money. Where the first visit's example is up, or comes up late on a slow machine, it is put away first, as a member would. */
const half = async (p: any, k: "deals" | "money") => {
  const no = p.getByRole("button", { name: "Not now" });
  const away = async () => (await no.isVisible()) && (await no.click({ timeout: 5000 }), await no.waitFor({ state: "hidden" }), true);
  const to = p.locator(`.u3-half[data-half="${k}"]:visible, .bi-halves button:text-is("${k === "money" ? "Money" : "Deals"}"):visible, .pn-tabs button[data-tab="${k === "money" ? "money" : "today"}"]:visible`).first();
  for (const end = Date.now() + 20_000; Date.now() < end; await p.waitForTimeout(100)) {
    if (await away()) continue;
    if (!(await to.isVisible())) continue;
    await to.click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(400);
    if (!(await away())) break;
  }
  if (k === "money") await p.waitForSelector(".bi-page h1");
};

const app = await moneyApp(br, PORT, BI_DAY, ["bi", "bi:board", "bi:sign", "bi:remind", "biSeats", "biEmpty", "biEmpty:deals", "biEmpty:fail", "biSteps", "biRaise", ...EDGES], { RN_BI: "1" }, (dir) => {
  addBoard(dir, "bi:board");
  addWon(dir, "bi:board");
  addBoard(dir, "bi:sign");
  addBoard(dir, "biEmpty:deals");
});
const walk = async (name: string, key: string, w: number, f: (p: any) => Promise<void>, before?: (p: any) => Promise<unknown>) => {
  const p = await app.open(key, w, { money: false, before });
  try {
    await f(p);
  } catch (e) {
    check(`${name} at ${w}: ${(e as Error).message.split("\n")[0]}`, false);
  }
  await p.context().close();
};
try {
  for (const w of [1440, 1280, 1000, 834, 768, 390]) {
    await walk("money", "bi", w, async (p) => {
      await half(p, "money");
      is(`${w}: Money's headline`, await words(p, ".bi-page h1"), "Start looking for a client by May 1.");
      is(`${w}: Money fits`, await fits(p), []);
      const k = await words(p, ".bi-k");
      check(`${w}: the four numbers`, ["$20,000 a month", "6 of 12", "$42,000", "Short in Dec, Jan and from Aug", "$7,500 a month"].every((t) => k.includes(t)), k);
      const say = await p.locator(".bi-months button").evaluateAll((b: Element[]) => b.map((x) => x.getAttribute("aria-label")));
      check(`${w}: each month says all of its numbers`, say.length === 12 && say[0] === "December 2026: $12,500 in all. $12,500 signed. $7,500 short of $20,000." && say[2] === "February 2027: $24,500 in all. $8,500 signed, $4,000 if they stay, $12,000 if they sign. $15,000 once, not in the total. Reaches $20,000.", say);
    });
    await walk("deals", "bi:board", w, async (p) => {
      if (w > 600) {
        is(`${w}: Deals' headline`, await words(p, ".bi-page h1"), "3 deals need you today.");
        is(`${w}: the tabs count`, await p.locator(".bi-tabs nav button").allInnerTexts(), ["Open 11", "Won 3", "Lost 3", "Quiet 12"]);
      }
      is(`${w}: Deals fits`, await fits(p), []);
      await half(p, "money");
      is(`${w}: Money is one tap from Deals`, await words(p, ".bi-page h1"), "Start looking for a client by May 1.");
      await half(p, "deals");
      await p.waitForSelector(w > 600 ? ".bi-tabs" : '.pn-tabs [aria-current="page"][data-tab="today"], .pn-tabs [aria-selected="true"][data-tab="today"]');
      check(`${w}: and Deals from Money`, true);
      const bar = p.locator("header.m-mtop:visible");
      if (await bar.count()) {
        const ground = await bar.evaluate((e: Element) => getComputedStyle(e).backgroundColor);
        await p.goto(`${app.base}/?p=companies`, { waitUntil: "domcontentloaded" });
        await bar.waitFor();
        is(`${w}: the bar on top is as on every other page`, ground, await bar.evaluate((e: Element) => getComputedStyle(e).backgroundColor));
      } else check(`${w}: a computer has its own bar`, w >= 1000);
    });
    await walk("first", "biEmpty", w, async (p) => {
      // Set-up opens by itself once, for the first of these widths.
      if (w === 1440) {
        is("a first visit opens on the example", await words(p, "h1"), "Know months ahead when your income will drop.");
        is("the example fits", await fits(p), []);
        await p.getByRole("button", { name: "Not now" }).click();
        await p.waitForTimeout(400);
        await p.reload();
        await p.waitForSelector(".pn [data-tab-h]");
        await p.waitForTimeout(800);
        check("it opens by itself once", !(await p.locator(".bi-setup").count()));
        check("Set up is still there", (await p.getByRole("button", { name: "Set up", exact: true }).count()) > 0);
      }
    });
  }
  for (const w of [1440, 834, 390])
    for (const key of EDGES)
      await walk(key, key, w, async (p) => {
        await half(p, "money");
        await p.waitForTimeout(250);
        is(`${w}: ${key} fits`, await fits(p), []);
      });

  await walk("phone", "bi", 390, async (p) => {
    await half(p, "money");
    await p.locator("button.bi-who", { hasText: "Norwood" }).click();
    is("a phone opens a client as a page of its own", await words(p, ".bi-side h2"), "Norwood can opt out until January 15.");
    is("the client's page fits", await fits(p), []);
    await p.getByRole("button", { name: /Money$/ }).first().click();
    await p.locator('[data-month="2027-08"]').click();
    is("a phone opens a month the same way", await words(p, ".bi-side h2"), "August 2027");
    is("the month's page fits", await fits(p), []);
  });
  await walk("terms and back", "bi", 1440, async (p) => {
    await half(p, "money");
    await p.locator("button.bi-who", { hasText: "Norwood" }).click();
    await p.locator(".bi-side .bi-kv .bi-lk").first().click();
    await p.waitForTimeout(400);
    await p.goBack();
    is("Back from the terms has the client still open", await words(p, ".bi-side h2"), "Norwood can opt out until January 15.");
    await p.locator(".bi-side").getByRole("button", { name: "Close" }).click();
    is("Close brings the plan back", await words(p, ".bi-side h2"), "3 things could change your plan.");
  });
  await walk("keys", "bi", 1440, async (p) => {
    await half(p, "money");
    await p.locator(".bi-months button").first().focus();
    for (let k = 0; k < 4; k++) await p.keyboard.press("ArrowRight");
    is("the arrows walk the months", await p.evaluate(() => (document.activeElement as HTMLElement).dataset.month), "2027-04");
    await p.keyboard.press("Enter");
    is("Enter opens the month", await words(p, ".bi-side h2"), "April 2027");
    const t = await words(p, ".bi-side");
    check("the month has its parts, its total and what is needed", ["Coppervale Health", "$8,500", "Norwood Dental", "$4,000", "Larkfield Energy", "$12,000", "$24,500", "$20,000", "$4,500"].every((s) => t.includes(s)), t);
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator('[data-month="2027-08"]').click();
    check("a short month says by how much", /Short \$7,500/.test(await words(p, ".bi-side")));
    await p.locator("button.bi-who", { hasText: "Norwood" }).click();
    is("a client opens beside the chart", await words(p, ".bi-side h2"), "Norwood can opt out until January 15.");
    check("every term has its Change", (await p.locator(".bi-side .bi-kv .bi-lk").count()) >= 5);
    await p.locator(".bi-side").getByRole("button", { name: "They renewed" }).click();
    await p.waitForSelector(".mo-sheet, [role=dialog]");
    check("What changed opens Money's own questions", true);
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: "Remind me on May 1" }).click();
    await p.getByText("Reminder set for May 1.").waitFor();
    await p.reload();
    await p.waitForSelector(".pn [data-tab-h]");
    await half(p, "money");
    await p.getByText("Reminder set for May 1.").waitFor();
    check("the reminder is kept", true);
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "1 month", exact: true }).click();
    await p.locator(".bi-chart svg", { hasText: "Start by July 1" }).waitFor();
    await p.getByRole("button", { name: "Other" }).click();
    await p.getByLabel("What you need a month").fill("12,000");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(700);
    await p.getByRole("button", { name: "Done" }).click();
    is("a lower goal is met", await words(p, "h1"), "Your goal is met through November 2027.");
  });
  for (const w of [1440, 390])
    await walk("short already", "biNever", w, async (p) => {
      await half(p, "money");
      is(`${w}: short every month says now`, await words(p, ".bi-page h1"), "Start looking for a client now.");
      const t = (await p.locator(".bi-chart svg").textContent()) ?? "";
      check(`${w}: the chart marks today, and no day`, t.includes("Start now") && !/Start by/.test(t), t);
      const at = await p.locator(".bi-chart svg circle").first().getAttribute("cx");
      const [first, second] = await p.locator(".bi-months button").evaluateAll((b: any[]) => b.slice(0, 2).map((x) => x.offsetLeft + x.offsetParent.offsetLeft));
      check(`${w}: the mark is at December 28, inside December`, Number(at) > first + (second - first) * 0.8 && Number(at) < second, [at, first, second]);
      is(`${w}: nothing to be reminded of`, await p.getByRole("button", { name: /Remind me/ }).count(), 0);
      is(`${w}: it fits`, await fits(p), []);
    });
  await walk("only this month short", "biMet", 1440, async (p) => {
    await half(p, "money");
    is("only this month short: from when the goal is met", await words(p, ".bi-page h1"), "Your goal is met from January.");
    check("...with no mark on the chart, and nothing to be reminded of", !/Start (now|by)/.test((await p.locator(".bi-chart svg").textContent()) ?? "") && !(await p.getByRole("button", { name: /Remind me/ }).count()));
  });
  /** Saves of the day to start looking that never go through, each in its own way. */
  const FAIL = { 500: (r: any) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" }), 403: (r: any) => r.fulfill({ status: 403, contentType: "application/json", body: '{"error":"no"}' }), offline: (r: any) => r.abort() } as const;
  const failing = async (p: any, how: keyof typeof FAIL) => {
    let n = 0;
    await p.route("**/api/money/aim", (r: any) => (r.request().method() === "POST" ? (n++, FAIL[how](r)) : r.continue()));
    return () => n;
  };
  for (const how of ["500", "403", "offline"] as const) {
    let sent = () => 0;
    await walk(`first visit, ${how}`, "biEmpty:fail", 1440, async (p) => {
      await p.locator(".bi-setup").waitFor();
      await p.waitForTimeout(3000);
      is(`${how}: "seen" is sent once a visit, not again and again`, sent(), 1);
      await p.getByRole("button", { name: "Set up mine" }).click();
      is(`${how}: set-up goes on all the same`, await words(p, "h1"), "Who pays you now?");
      await p.waitForTimeout(1000);
      is(`${how}: and each step is sent once`, sent(), 2);
    }, async (p) => (sent = await failing(p, how as never)));
  }
  app.errors.splice(0, app.errors.length, ...app.errors.filter((e) => !/^biEmpty:fail at 1440: 500 .*\/api\/money\/aim$/.test(e)));
  await walk("a reminder", "bi:remind", 1440, async (p) => {
    await half(p, "money");
    await p.route("**/api/money/aim", (r: any) => (r.request().method() === "POST" ? r.abort() : r.continue()));
    await p.getByRole("button", { name: "Remind me on May 1" }).click();
    await p.waitForTimeout(500);
    check("a reminder that was not saved is not said to be set", (await p.getByRole("button", { name: "Remind me on May 1" }).count()) === 1 && !(await p.getByText("Reminder set").count()));
    await p.unroute("**/api/money/aim");
    await p.getByRole("button", { name: "Remind me on May 1" }).click();
    await p.getByText("Reminder set for May 1.").waitFor();
    // Winning takes a month now: the day moves to July 1, and the reminder still waits for May 1.
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "1 month", exact: true }).click();
    await p.waitForTimeout(500);
    await p.getByRole("button", { name: "Done" }).click();
    is("the day moved", await words(p, "h1"), "Start looking for a client by July 1.");
    check("a reminder for the day before is still shown", (await p.getByText("Reminder set for May 1.").count()) === 1);
    // A goal every month reaches: no day at all, and it still waits.
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "Other" }).click();
    await p.getByLabel("What you need a month").fill("10,000");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(500);
    await p.getByRole("button", { name: "Done" }).click();
    is("no day any more", await words(p, "h1"), "Your goal is met through November 2027.");
    await p.locator(".bi-remind").getByRole("button", { name: "Turn off" }).click();
    await p.waitForTimeout(500);
    is("Turn off takes it away", await p.locator(".bi-remind").count(), 0);
  });
  await walk("a goal in steps", "biSteps", 1440, async (p) => {
    await half(p, "money");
    await p.getByRole("button", { name: "Change goal" }).click();
    await p.getByRole("button", { name: "Other" }).click();
    const box = p.getByLabel("What you need a month");
    is("the box has the goal that runs", await box.inputValue(), "$20,000");
    await box.fill("twenty grand");
    await p.keyboard.press("Tab");
    const said = await words(p, ".bi-own [role=alert]");
    check("words are not dropped without a word", said.length > 5, said);
    await box.focus();
    await p.keyboard.press("Enter");
    is("the same sentence as Enter", await words(p, ".bi-own [role=alert]"), said);
    await p.getByRole("button", { name: "Done" }).click();
    await p.waitForTimeout(300);
    check("Done stays on it", (await words(p, "h1")) === "Set what you need a month." && (await box.inputValue()).includes("twenty"));
    await box.fill("22,000");
    await p.getByRole("button", { name: "Done" }).click();
    await p.locator(".bi-k").waitFor();
    await p.waitForTimeout(500);
    check("the goal that runs is changed", (await words(p, ".bi-k")).includes("$22,000"), await words(p, ".bi-k"));
    is("the later step stays, the one behind is over", (await app.api("biSteps")).source.goal, [{ from: "2026-12", cents: 2_200_000 }, { from: "2027-06", cents: 2_500_000 }]);
  });
  await fetch(`${app.base}/api/money/aim`, { method: "POST", headers: { "content-type": "application/json", origin: app.base, cookie: `rn_table=${moneyToken("biRaise")}` }, body: JSON.stringify({ setup: { step: 1 } }) });
  await walk("a raise in set-up", "biRaise", 1440, async (p) => {
    await half(p, "money");
    await p.getByRole("button", { name: "Set up", exact: true }).click();
    const row = await words(p, ".bi-form tbody tr");
    check("a client with a raise has what they pay now, and Change", /\$9,000/.test(row) && !/\$8,000/.test(row) && /Change/.test(row), row);
    is("...and no box for one price", await p.getByLabel("What Coppervale Health pays you a month").count(), 0);
    await p.getByRole("button", { name: "Change Coppervale Health" }).click();
    await p.waitForTimeout(400);
    check("Change opens their terms", (await words(p, ".mo")).includes("Coppervale"));
  });
  await walk("board", "bi:board", 1440, async (p) => {
    await p.locator('.bi-tabs [data-half="won"]').click();
    await p.getByText("Can opt out until Jan 15").waitFor();
    const t = await words(p, ".bi-tab");
    check("Won: what each pays, the day signed, where it stands", ["$8,500 a month", "$4,000 a month", "$15,000 once", "Oct 14, 2026", "Signed to Mar 31"].every((s) => t.includes(s)), t);
    await p.getByRole("button", { name: "See Norwood Dental in Money" }).click();
    await p.waitForSelector(".mo h1");
    check("See in Money goes to that client", (await words(p, ".mo")).includes("Norwood"));
    await p.locator('.u3-half[data-half="deals"]').click();
    await p.locator('.bi-tabs [data-half="lost"]').click();
    is("Lost: the one to try again", await words(p, "h1"), "Try Merrowfield Group again on January 25.");
    await p.getByRole("button", { name: "Reopen the deal with Merrowfield Group" }).click();
    await p.locator(".bi-tabs nav button", { hasText: "Open 12" }).waitFor();
    check("Reopen puts it back with the open ones", true);
    await p.locator('.bi-tabs [data-half="open"]').click();
    await p.locator("button.bi-who", { hasText: "Harborline" }).click();
    await p.getByRole("button", { name: "Lost it" }).click();
    await p.waitForTimeout(500);
    check("Lost it asks why", /why|full time|timing/i.test(await words(p, "[role=dialog], .pn-side, .pn")));
  });
  await walk("sign", "bi:sign", 1440, async (p) => {
    await p.locator("button.bi-who", { hasText: "Larkfield" }).click();
    await p.getByRole("button", { name: "They signed" }).click();
    await p.waitForSelector(".mo h1, [role=dialog]");
    await p.waitForTimeout(600);
    check("They signed opens the terms of that deal", (await words(p, "body")).includes("Larkfield"));
  });
  await walk("setup", "biSeats", 1440, async (p) => {
    await p.getByRole("button", { name: "Set up mine" }).click();
    const b = p.getByLabel("What Coppervale Health pays you a month");
    await b.fill("8500");
    await p.keyboard.press("Tab");
    await p.locator(".bi-chart svg", { hasText: "Coppervale" }).waitFor();
    check("a price typed in the table fills the chart", true);
    await p.getByLabel("Coppervale Health is signed until").selectOption("2027-03-31");
    // The end is typed before the price: it waits for it.
    await p.getByLabel("Norwood Dental is signed until").selectOption("monthly");
    await p.getByRole("button", { name: "Skip" }).click();
    await p.waitForTimeout(400);
    await p.reload();
    await p.waitForSelector(".pn h1");
    await p.waitForTimeout(600);
    await p.getByRole("button", { name: "Set up", exact: true }).click();
    is("Set up goes on where it stopped", await words(p, "h1"), "Who pays you now?");
    is("what was typed is there", await p.getByLabel("What Coppervale Health pays you a month").inputValue(), "$8,500");
    is("clients fit", await fits(p), []);
    await p.getByRole("button", { name: "Next" }).click();
    is("deals fit", await fits(p), []);
    await p.getByRole("button", { name: "Next" }).click();
    await p.getByRole("button", { name: "$20,000", exact: true }).click();
    await p.getByRole("button", { name: "3 months", exact: true }).click();
    await p.waitForTimeout(600);
    is("the goal fits", await fits(p), []);
    await p.getByRole("button", { name: "See my plan" }).click();
    await p.waitForSelector(".bi-k");
    check("the plan has a day or says now", /^Start looking for a client/.test(await words(p, "h1")));
    check("Set up is gone once it is done", !(await p.getByRole("button", { name: "Set up", exact: true }).count()));
  });
  await walk("setup deals", "biEmpty:deals", 1440, async (p) => {
    await p.getByRole("button", { name: "Set up mine" }).click();
    await p.getByRole("button", { name: "Next" }).click();
    is("open deals from Sent on are listed", await p.locator(".bi-form tbody tr").count(), 3);
    const b = p.getByLabel("What Kestrel Bio would pay you a month");
    await b.fill("10000");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(600);
    await p.getByLabel("Work with Kestrel Bio starts").selectOption("2027-03");
    await p.waitForTimeout(500);
    const long = p.getByLabel("How long Juniper Field would pay you");
    is("nobody said how long", await long.inputValue(), "");
    await long.selectOption("on");
    await p.waitForTimeout(700);
    is("Ongoing stays once picked, before a proposal too", await long.inputValue(), "on");
    await long.selectOption("6");
    await p.waitForTimeout(700);
    is("...and so does a length after it", await long.inputValue(), "6");
    await p.getByRole("button", { name: "Skip" }).click();
    await p.locator("button.bi-who", { hasText: "Kestrel" }).click();
    check("a price typed there is the deal's own", (await words(p, ".bi-side")).includes("$10,000"));
  });
  is("nothing broke in a page or on the server", app.errors, []);
} finally {
  await app.stop();
}

/* ---------- the switches ---------- */
for (const [name, env, key] of [["without Money", { RN_BI: "1", RN_MONEY: "0" }, "bi:board"], ["switched off", { RN_BI: "0" }, "bi:board"], ["without the new Pipeline", { RN_BI: "1", RN_PIPE2: "0" }, "bi:board"]] as const) {
  const a = await moneyApp(br, PORT, BI_DAY, [key], env, (dir) => addBoard(dir, key)).catch((e) => (check(`${name}: ${e.message}`, false), null));
  if (!a) continue;
  try {
    const p = await a.open(key, 1440, { money: false }).catch(async () => null);
    if (name === "without Money") {
      check("without Money: the new look", !!p && (await p.locator(".bi-tabs").count()) === 1);
      const t = p ? await words(p, ".pn") : "";
      check("without Money: no Money figure, no way to Money", !/Short |You need|Months covered|See in Money/.test(t) && !(await p!.locator(".u3-half").count()), t.slice(0, 300));
      await p!.locator('.bi-tabs [data-half="won"]').click();
      check("without Money: Won has no Money in it", !/Where it stands|See in Money/.test(await words(p!, ".pn")));
    } else if (p) check(`${name}: today's page`, !(await p.locator(".bi, .bi-page, .u3-half").count()));
    else check(`${name}: today's page`, name === "without the new Pipeline");
    const r = await fetch(`${a.base}/api/money/aim`, { headers: { cookie: "rn_table=tok-moneyui-biboard-0001" } });
    is(`${name}: the reminder's address is not there`, r.status, 404);
  } finally {
    await a.stop();
  }
}
await br.close();
over();
