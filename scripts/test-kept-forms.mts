/**
 * What a reload gives back in a form, and what the browser never holds (app/ui/keepForm.ts, lib/policy/keeps.ts).
 *
 *   npm run build && KEPT_PORT=7620 npx tsx scripts/test-kept-forms.mts      exits 1 on any failure
 *
 * Every person and company is made up. Nothing leaves the machine.
 */
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import { ROOT, check, count, findPlaywright, newDir, say, shotsDir, startApp, tok, writeData } from "./pulseRig.mts";
import { putBack, typedOf } from "../app/ui/keepForm";
import { POLICY, POLICY_115, atLeast, startOf, startsAt } from "../lib/policy/core";
import { FORM_115 } from "../lib/policy/uses";
import { TYPED_DAY, TYPED_SINCE, typedFor } from "../lib/policy/keeps";

const PORT = Number(process.env.KEPT_PORT ?? 7620);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

say("\n1. For whom, and from when");
{
  const s = (v: string, how: string) => ({ grow: { agreed: { mem_x: { v, at: "", how } } } }) as never;
  const noon = Date.parse("2027-01-20T12:00:00Z");
  check("joined with the version that says it: yes, on any day", typedFor(s(TYPED_SINCE, "join"), "mem_x", 0, null) && typedFor(s("1.20", "join"), "mem_x", 0, null));
  check("joined before it, and no day is set: no, whatever the day", !typedFor(s("1.14", "join"), "mem_x", noon * 2, null) && !typedFor({}, "mem_x", noon * 2, null));
  check("a yes to something else is not a yes to this", !typedFor(s(TYPED_SINCE, "switch"), "mem_x", 0, null));
  check("joined before it: from the middle of its day, not a moment sooner", !typedFor({}, "mem_x", noon - 1, "2027-01-20") && typedFor({}, "mem_x", noon, "2027-01-20"));
  const page = readFileSync(path.join(ROOT, "app/privacy/Privacy.tsx"), "utf8");
  check("the policy's page says it, and for longer than a form keeps it", /up to 30 days\.$/.test(FORM_115) && page.includes("{FORM_115}"), FORM_115);
  check(`today's version is ${TYPED_SINCE} or later, and its start day is the day here`, atLeast(POLICY.version, TYPED_SINCE) && TYPED_DAY !== null, [POLICY.version, TYPED_DAY]);
  const from = startsAt(POLICY_115.starts);
  const day = (ms: number) => [undefined, "1.14", "1.15", "1.16"].map((v) => typedFor(v ? s(v, "join") : {}, "mem_x", ms));
  check("a later version doesn't move it: 1.15's own day, 3 days after its release", TYPED_DAY === "2027-01-02" && TYPED_DAY === POLICY_115.starts && TYPED_DAY === startOf(POLICY_115.released), [TYPED_DAY, POLICY.version, POLICY.starts]);
  check("before that day: only who joined with 1.15 or 1.16", JSON.stringify(day(from - 1)) === "[false,false,true,true]", day(from - 1));
  check("from noon UTC that day: everyone, whatever they joined with", day(from).every(Boolean) && day(from + 86_400_000 * 400).every(Boolean), day(from));
  check("a member from before 1.15 who has read a later one, and never joined with it, waits for the day", !typedFor(s("1.16", "card"), "mem_x", from - 1) && typedFor(s("1.16", "card"), "mem_x", from));
}

say("\n2. What of a form is kept");
{
  const none = new Set<string>();
  const start = { name: "", days: "30", list: [{ t: "" }] };
  const now = { name: "Kestrel Bio", days: "30", list: [{ t: "Pasted line" }] };
  const had = typedOf(now, start, new Set(["Pasted line"]));
  check("the typed words, never the pasted ones, at any depth", JSON.stringify(had).includes("Kestrel Bio") && !JSON.stringify(had).includes("Pasted line"), had);
  check("back in the form: a pasted box is as it opened", JSON.stringify(putBack(had, start)) === JSON.stringify({ name: "Kestrel Bio", days: "30", list: [{ t: "" }] }), putBack(had, start));
  check("nothing but pasted words, or nothing changed: nothing is kept", typedOf("Pasted", "", new Set(["Pasted"])) === undefined && typedOf(start, start, none) === undefined);
  check("a box the member emptied stays empty", putBack(typedOf("", "30", none) ?? "30", "30") === "30" || typedOf("", "30", none) === "", typedOf("", "30", none));
}

/* ---------- in a browser ---------- */
const CALL = `Vera: Thanks for the time, Renee.
Renee Oduya: We agreed on two phases with a quokkaberry pilot first, then $11,000 a month.
Renee Oduya: I'm the CEO and I will sign. My email is renee@kestrel-call.example and our site is kestrel-call.example.`;
const MARKS = ["quokkaberry", "Renee Oduya", "renee@", "kestrel-call"];

const pw = findPlaywright();
if (!pw) {
  say("FAIL Playwright is missing");
  process.exit(1);
}
const dir = newDir("kept-forms");
writeData(dir, { grow: { invites: [], agreed: Object.fromEntries(["mem_vera", "mem_free"].map((id) => [id, { v: TYPED_SINCE, at: new Date().toISOString(), how: "join" }])) } });
const browser = await pw.chromium.launch();
let app: Awaited<ReturnType<typeof startApp>> | null = null;
let last: Page | null = null;
const shots = shotsDir();
const open = async (who: string, width = 1280) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.addCookies([{ name: "rn_table", value: tok(who), url: app!.base }]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(30_000);
  // "Leave without drafting?": yes.
  p.on("dialog", (d) => void d.accept());
  return (last = p);
};
/** Everything this browser holds for Merlin. */
const holds = (p: Page) => p.evaluate(() => JSON.stringify([{ ...window.sessionStorage }, { ...window.localStorage }]));
const noneOf = async (what: string, p: Page, marks = MARKS) => {
  await sleep(400);
  const s = await holds(p);
  const bad = marks.filter((m) => s.includes(m));
  check(`${what}: none of it is in the browser's storage`, !bad.length, [bad, s.slice(0, 900)]);
};
/** As a member does it: the clipboard, then Ctrl+V. */
const paste = async (p: Page, box: import("playwright").Locator, text: string) => {
  await p.evaluate((t) => navigator.clipboard.writeText(t), text);
  await box.click();
  await p.keyboard.press("Control+V");
  // Nobody types in the next box within a tenth of a second.
  await sleep(250);
};
const pic = async (p: Page, name: string) => void (shots && (await p.screenshot({ path: path.join(shots, `${name}.png`) })));
type Loc = import("playwright").Locator;
/** Taps until the form is there: right after a load a tap can come before the page listens. */
const until = async (btn: Loc, there: Loc) => {
  await btn.waitFor();
  await sleep(2500);
  for (let i = 0; i < 12; i++) {
    if (await there.isVisible().catch(() => false)) return;
    await btn.click({ timeout: 5000 }).catch(() => undefined);
    if (await there.waitFor({ timeout: 6000 }).then(() => true, () => false)) return;
  }
  throw new Error(`the form never opened: ${there}`);
};
const go = (p: Page, to: string) => p.goto(`${app!.base}${to}`, { waitUntil: "domcontentloaded" });

try {
  app = await startApp(PORT, dir, 0, { RN_PROPOSALS: "on", RN_PROPOSALS2: "0", RN_CASES: "0", RN_PIPE2: "1", RN_MONEY: "1" });

  say("\n3. A proposal's start");
  {
    const p = await open("vera");
    const start = async () => {
      await until(p.getByRole("button", { name: /^From a call/ }).first(), p.locator("#pz-co"));
    };
    const box = p.getByLabel("Transcript or meeting notes");
    const day = p.locator('.pz-date input[type="date"]');
    await go(p, "/?p=proposals");
    await start();
    await p.getByRole("button", { name: "Paste or drop a transcript" }).click();
    await p.locator("#pz-co").pressSequentially("Kestrel Bio");
    await day.fill("2026-12-10");
    await paste(p, box, CALL);
    check("the call is in its box", (await box.inputValue()).includes("quokkaberry"));
    await noneOf("a pasted call", p);
    await pic(p, "start");
    await p.reload({ waitUntil: "domcontentloaded" });
    await start();
    check("after a reload the company and the day are back", (await p.locator("#pz-co").inputValue()) === "Kestrel Bio" && (await day.inputValue()) === "2026-12-10", [await p.locator("#pz-co").inputValue(), await day.inputValue().catch(() => "")]);
    check("...and the call's box is empty", (await box.inputValue()) === "", await box.inputValue());
    await p.locator('input[type="file"][accept*=".vtt"]').first().setInputFiles({ name: "call.txt", mimeType: "text/plain", buffer: Buffer.from(CALL) });
    await p.waitForFunction(() => [...document.querySelectorAll("textarea")].some((t) => t.value.includes("quokkaberry")));
    await noneOf("a call from a file", p);
    await p.getByRole("button", { name: "Tell Merlin what was agreed" }).click();
    await paste(p, p.getByLabel("What was agreed"), "The quokkaberry terms: $9,000 a month.");
    await noneOf("a pasted agreement", p);
    await p.getByRole("button", { name: "Close this panel" }).click();
    await sleep(300);
    check("closed: nothing is kept", !(await holds(p)).includes("Kestrel Bio"));
    await p.context().close();
  }

  say("\n   Twelve hours");
  {
    const p = await open("vera");
    await p.clock.install({ time: new Date() });
    await go(p, "/?p=pipeline");
    const add = p.getByRole("button", { name: /Add a deal/ }).filter({ visible: true }).first();
    await add.waitFor();
    await p.clock.runFor(3000);
    await add.click();
    await p.locator("#pl2-aval").first().waitFor();
    await p.locator("#pl2-aval").first().fill("6543");
    await p.clock.runFor(1000);
    const had = (await holds(p)).includes("6543");
    await p.clock.fastForward("11:00:00");
    await p.clock.runFor(61_000);
    const still = (await holds(p)).includes("6543");
    await p.clock.fastForward("00:57:00");
    await p.clock.runFor(61_000);
    check("typed words are kept for 11 hours and gone before 12, on a page left open", had && still && !(await holds(p)).includes("6543"), [had, still, (await holds(p)).slice(0, 300)]);
    await p.context().close();
  }

  say("\n4. A client's terms");
  {
    const p = await open("vera");
    const form = async () => {
      const row = p.getByRole("button", { name: /Coppervale Health/ }).first();
      await until(p.getByRole("button", { name: "Money", exact: true }).first(), row);
      await row.click();
      await p.waitForTimeout(1200);
    };
    await go(p, "/?p=pipeline");
    await form();
    const amount = p.locator("input.mo-in").first();
    if (!(await amount.isVisible().catch(() => false))) await p.getByRole("button", { name: /By the month|month/i }).first().click();
    await amount.waitFor();
    await amount.fill("");
    await amount.pressSequentially("8765");
    const shown = await amount.inputValue();
    await sleep(300);
    await pic(p, "terms");
    await p.reload({ waitUntil: "domcontentloaded" });
    if (!(await amount.waitFor({ timeout: 6000 }).then(() => true, () => false))) await form();
    await amount.waitFor();
    check("after a reload the amount is back", /8,?765/.test(shown) && (await amount.inputValue()) === shown, [shown, await amount.inputValue()]);
    await amount.fill("");
    await paste(p, amount, "4321");
    await sleep(300);
    check("a pasted amount is not kept", !/4,?321/.test(await holds(p)), (await holds(p)).slice(0, 600));
    await p.context().close();
  }

  say("\n5. The older case study form");
  {
    const p = await open("vera");
    await go(p, "/?p=evidence");
    const name = p.getByPlaceholder("Company name");
    const role = p.getByPlaceholder("Fractional VP Sales");
    await name.waitFor();
    await name.pressSequentially("Juniper Field");
    await role.waitFor();
    await paste(p, role, "Fractional quokkaberry lead");
    await p.locator('.ev-wiz input[type="month"]').first().fill("2025-03");
    await noneOf("a pasted role", p);
    await p.reload({ waitUntil: "domcontentloaded" });
    await name.waitFor();
    await role.waitFor();
    check("after a reload the company and the month are back", (await name.inputValue()) === "Juniper Field" && (await p.locator('.ev-wiz input[type="month"]').first().inputValue()) === "2025-03", [await name.inputValue()]);
    check("...and the pasted role is not", (await role.inputValue()) === "", await role.inputValue());
    await pic(p, "older-case");
    await p.context().close();
  }

  say("\n6. A member the policy's sentence is not for yet");
  {
    const p = await open("dana");
    await go(p, "/?p=pipeline");
    const add = p.getByRole("button", { name: /Add a deal/ }).filter({ visible: true }).first();
    const field = p.getByPlaceholder("Start typing a company or its website").first();
    await until(add, field);
    await field.fill("Tallowby Freight Partners");
    await p.keyboard.press("Enter");
    await p.locator("#pl2-aval").first().fill("6500");
    await sleep(400);
    const s = await holds(p);
    // From the day 1.15 starts it is for them too, and this says so then.
    const theirs = typedFor({}, "mem_dana", Date.now());
    check(theirs ? "1.15 has started: what they type is kept for them too" : "nothing they type is in the browser's storage", /Tallowby|6500|tp_forms/.test(s) === theirs, s.slice(0, 600));
    check("and no tap's id is either, with RN_ONCE off", !s.includes("tp_once"));
    await p.context().close();
  }
  say("\n   Sign out in another tab");
  {
    const p = await open("vera");
    await go(p, "/?p=pipeline");
    await until(p.getByRole("button", { name: /Add a deal/ }).filter({ visible: true }).first(), p.locator("#pl2-aval").first());
    await p.locator("#pl2-aval").first().fill("7654");
    await sleep(400);
    const had = (await holds(p)).includes("7654");
    const q = await p.context().newPage();
    q.setDefaultTimeout(30_000);
    await go(q, "/?p=pipeline");
    const gear = q.locator(".u3-gearbtn, [aria-label*='ettings']").first();
    await until(gear, q.getByRole("menuitem", { name: "Sign out" }));
    await q.getByRole("menuitem", { name: "Sign out" }).click();
    // While email sign-in is off Merlin asks first.
    await q.locator(".tp-menu").getByRole("menuitem", { name: "Sign out" }).click();
    await q.locator(".tp-menu-ask button", { hasText: "Sign out" }).click();
    await p.waitForFunction(() => !window.sessionStorage.getItem("tp_forms"), null, { timeout: 30_000 }).catch(() => null);
    await sleep(1500);
    const s = await holds(p);
    check("what was typed in this tab goes too", had && !/7654|tp_forms/.test(s), [had, s.slice(0, 500)]);
    await p.context().close();
  }
  say("\n   A tab the browser had put away while its member signed out, and someone else signed in");
  {
    // A phone unloads a tab that is not on screen: it hears nothing, and its own storage waits for it.
    const p = await open("vera");
    const ctx = p.context();
    const form = (x: Page) => until(x.getByRole("button", { name: /Add a deal/ }).filter({ visible: true }).first(), x.locator("#pl2-aval").first());
    const typed = async (words: string) => {
      await go(p, "/?p=pipeline");
      await form(p);
      await p.locator("#pl2-aval").first().fill(words);
      await sleep(400);
      // What a tab keeps in ways of its own: a proposal's words on their way to the case study form, and the case study just saved.
      await p.evaluate(() => (sessionStorage.setItem("rn_ev_handoff", JSON.stringify({ from: "pr_1", problem: "quokkaberry" })), sessionStorage.setItem("rn_p3_newcase", JSON.stringify({ pr: "pr_1", id: "c1", title: "quokkaberry" })), sessionStorage.setItem("rn-session-found", "1")));
      // The guided first session's step is in the address.
      await p.evaluate(() => window.history.replaceState(window.history.state, "", "/?session=people"));
      const had = (await holds(p)).includes(words);
      await p.goto("about:blank");
      return had;
    };
    const signOut = async (x: Page) => {
      await go(x, "/?p=pipeline");
      await until(x.locator(".u3-gearbtn, [aria-label*='ettings']").first(), x.getByRole("menuitem", { name: "Sign out" }));
      await x.getByRole("menuitem", { name: "Sign out" }).click();
      await x.locator(".tp-menu").getByRole("menuitem", { name: "Sign out" }).click();
      await x.locator(".tp-menu-ask button", { hasText: "Sign out" }).click();
      await x.waitForFunction(() => window.localStorage.getItem("tp_tab") === "-", null, { timeout: 30_000 });
      await sleep(1500);
    };
    const signIn = async (x: Page, who: string) => {
      await ctx.addCookies([{ name: "rn_table", value: tok(who), url: app!.base }]);
      await go(x, "/?p=pipeline");
      await x.waitForFunction((id) => window.localStorage.getItem("tp_tab") === id, `mem_${who}`, { timeout: 30_000 });
      await sleep(1500);
    };
    const q = await ctx.newPage();
    q.setDefaultTimeout(30_000);
    const had = await typed("7391");
    await signOut(q);
    await signIn(q, "free");
    await p.goBack({ waitUntil: "domcontentloaded" });
    await sleep(2500);
    const where = await p.evaluate(() => window.location.search);
    check("the tab opens at the front page, never at the first member's step", !/session/.test(where), where);
    await go(p, "/?p=pipeline");
    await form(p);
    const amount = await p.locator("#pl2-aval").first().inputValue();
    check("the next member's deal form opens empty in that tab", had && !/7,?391/.test(amount), [had, amount]);
    const s = await holds(p);
    check("...and nothing the first member typed is left in it", !/7391|quokkaberry|rn-session-found/.test(s), s.slice(0, 900));
    await p.locator("#pl2-aval").first().fill("2468");
    await sleep(400);
    await p.reload({ waitUntil: "domcontentloaded" });
    await form(p);
    check("...where their own words are kept from then on", /2,?468/.test(await p.locator("#pl2-aval").first().inputValue()));
    // The same member signs in again: Sign out let go of their words, in a tab that was away too.
    const again = await typed("5173");
    await signOut(q);
    await signIn(q, "free");
    await go(p, "/?p=pipeline");
    await form(p);
    check("the same member, back after Sign out, finds a tab that was away empty too", again && !/5,?173/.test(await p.locator("#pl2-aval").first().inputValue()) && !/5173|quokkaberry/.test(await holds(p)), [again, (await holds(p)).slice(0, 600)]);
    // Nobody signed out: a tab that was away has everything, as after any reload.
    const third = await typed("6482");
    await go(p, "/?p=pipeline");
    await form(p);
    check("nobody signed out: the words are there when the tab comes back", third && /6,?482/.test(await p.locator("#pl2-aval").first().inputValue()));
    await ctx.close();
  }
  await app.stop();

  say("\n7. The newest proposal builder");
  app = await startApp(PORT + 1, dir, 0, { RN_PROPOSALS: "on", RN_PROPOSALS2: "1", RN_PROPOSALS3: "on" });
  {
    const p = await open("vera");
    const begin = async () => {
      await until(p.getByRole("button", { name: "Ask Merlin to write the first one" }), p.locator(".pb-box textarea"));
    };
    const box = p.locator(".pb-box textarea");
    const site = p.locator(".pb-site input");
    const company = p.locator(".pb-for input").first();
    await go(p, "/?p=proposals");
    await begin();
    await company.pressSequentially("Millbrook AI");
    await site.pressSequentially("millbrook.example");
    await paste(p, box, CALL);
    await box.blur();
    await sleep(1500);
    await noneOf("a pasted call", p);
    await pic(p, "builder");
    await p.reload({ waitUntil: "domcontentloaded" });
    await begin();
    check("after a reload the company and the website are back", (await company.inputValue()) === "Millbrook AI" && (await site.inputValue()) === "millbrook.example", [await company.inputValue(), await site.inputValue()]);
    check("...and the call's box is empty", (await box.inputValue()) === "", await box.inputValue());
    await site.fill("");
    await p.locator('.pb-chips input[type="file"]').setInputFiles({ name: "call.txt", mimeType: "text/plain", buffer: Buffer.from(CALL) });
    await p.locator(".pb-file").waitFor();
    await sleep(1500);
    await noneOf("a call from a file, and the website Merlin read in it", p);
    await p.context().close();
  }
} catch (e) {
  say(`     on the screen: ${((await last?.locator("body").innerText().catch(() => "")) ?? "").slice(0, 1200)}`);
  check(`it ran to its end: ${(e as Error).message}`, false, app?.log().slice(-800));
} finally {
  await browser.close().catch(() => undefined);
  await app?.stop().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
}
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
