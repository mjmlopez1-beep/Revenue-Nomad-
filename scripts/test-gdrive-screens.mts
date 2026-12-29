/**
 * "Analyze Google Drive" on every page that has it (RN_GDRIVE), in a real browser on a build, with a made-up Google (driveApp.mts):
 * set-up from three agreements to Money, files that can't be used, names typed in, a no at Google, Money's own set-up, Evidence
 * Bank, Home and Settings, at 1440 and on a phone. Then the flag off: nothing of it anywhere. Every client and person is invented.
 *
 *   npx next build && npx tsx scripts/test-gdrive-screens.mts        GDRIVE_PORT=4870 for another port
 */
import { foundOf } from "../lib/gdrive/found";
import { signedWithout } from "../lib/gdrive/signed";
import type { SowDraft } from "../lib/moneyTypes";
import { driveApp } from "./driveApp.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const PORT = Number(process.env.GDRIVE_PORT ?? 4870);
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
const part = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
  } catch (e) {
    check(`${name}: went through`, false, (e as Error).message);
  }
};
const text = (p: any, sel: string): Promise<string> => p.locator(sel).first().innerText();
const wide = async (name: string, p: any) => check(`${name}: nothing is wider than the screen`, (await p.evaluate("document.documentElement.scrollWidth - innerWidth")) <= 0);
const btn = (p: any, name: string | RegExp) => p.getByRole("button", { name, ...(typeof name === "string" ? { exact: true } : {}) });
const THREE = ["file_coppervale", "file_norwood000", "file_larkfield0"];

/* ---------- what is found, from the drafts ---------- */
const draft = (id: string, name: string, cents: number, start: string, until: string, more: object = {}) => ({ id, at: "2026-12-24T09:00:00.000Z", name, rows: [], asks: [], answers: {}, term: { kind: "retainer", cents, start, until, then: "ends" }, ...more }) as unknown as SowDraft;
const two = [draft("a", "Coppervale Health", 650_000, "2026-04-01", "2027-06-30"), draft("b", "Norwood Dental", 400_000, "2026-09-01", "2027-02-28")];
const got = foundOf(two, new Map([["a", "Fractional CRO"]]), "2026-12-24");
check("found: the client, the role, its function, the pay and the months", JSON.stringify({ ...got.found[0], months: undefined }) === JSON.stringify({ id: "a", name: "Coppervale Health", role: "Fractional CRO", fn: "Sales", pays: "$6,500 a month", start: "2026-04", end: "2027-06", left: 0 }), got.found[0]);
check("found: 7 months at $6,500 and 3 at $4,000 are $57,500, lower from March", got.signed?.total === "$57,500" && got.signed.drop === "March", got.signed);
check("found: with one client taken off, only the other one's months count", signedWithout(got.signed, got.found, ["b"])?.total === "$45,500");
check("found: with every client off, nothing is signed", signedWithout(got.signed, got.found, ["a", "b"]) === null);
const open = foundOf([draft("c", "Birchwell Software", 850_000, "2026-10-01", "2027-03-31", { asks: [{ k: "signed", q: "?", tab: "", choices: [] }] })], new Map(), "2026-12-24");
check("found: a file with a question left is shown and not counted", open.found[0].left === 1 && open.signed === null, open);
check("found: nothing picked is nothing", JSON.stringify(foundOf([], new Map(), "2026-12-24")) === JSON.stringify({ found: [], signed: null }));

/* ---------- on ---------- */
const keys = ["ob", "obtype", "obbad", "obno", "mon", "ev", "hom", "set", "phone"];
const a = await driveApp(PORT, { keys, fresh: ["ob", "obtype", "obbad", "obno", "phone"] });
const step2 = async (key: string, w = 1440) => {
  const p = await a.open(key, "/", w);
  await p.locator(".as-way-top").click();
  await p.waitForSelector("[data-drive-offer]:not(.wait)");
  return p;
};
const picks = async (p: any, sel: string, ids: string[]) => {
  await p.locator(`${sel} .gd-b`).first().click();
  await a.pick(p, ids);
};

for (const [key, w] of [["ob", 1440], ["phone", 390]] as const)
  await part(`set-up at ${w}`, async () => {
    const p = await step2(key, w);
    check(`set-up at ${w}: "Analyze Google Drive", Connect and Upload files`, /^Analyze Google Drive\s+Pick your client agreements\.\s+Connect\s+Upload files$/.test((await text(p, "[data-drive-offer]")).trim()), await text(p, "[data-drive-offer]"));
    check(`set-up at ${w}: its picture has no "Example" label`, !/\bExample\b/.test(await text(p, "main")));
    await wide(`set-up's offer at ${w}`, p);
    await picks(p, "[data-drive-offer]", THREE);
    await p.waitForSelector("[data-drive-step=ask]");
    check(`set-up at ${w}: the one question comes before a file is read`, (await text(p, "main h1")) === "You picked 3 files." && !p.asked.includes("/api/money/sow") && (await p.locator("[data-file]").count()) === 3);
    await btn(p, "Yes, read them").click();
    await p.waitForSelector(".as-review", { timeout: 40_000 });
    check(`set-up at ${w}: three clients found`, (await text(p, ".as-review h1")) === "Merlin found 3 clients.");
    const rows = await p.locator(".as-client").allInnerTexts();
    check(`set-up at ${w}: each with its role and pay`, rows.length === 3 && /Coppervale Health[\s\S]*Fractional CRO[\s\S]*Since Apr 2026[\s\S]*\$6,500 a month/.test(rows[0]), rows);
    check(`set-up at ${w}: signed for 12 months, and when it drops`, (await p.locator("[data-signed]").getAttribute("data-signed")) === "$107,500" && (await text(p, ".gd-drop")) === "Signed pay drops in March.");
    await wide(`set-up's check at ${w}`, p);
    const amounts = await p.locator(".gd-bars b").allInnerTexts();
    check(`set-up at ${w}: the chart says each amount`, amounts.join() === "$15.5K,$11.5K,$5K,$0", amounts);
    check(`set-up at ${w}: what fits is two short lines`, ((t) => t.length === 2 && /^\d+ compan(y fits|ies fit) your ideal client\.$/.test(t[0]) && /^None is hiring a Sales leader today\.$/.test(t[1]))((await p.locator(".as-big .as-line").allInnerTexts()).map((t: string) => t.trim())), await p.locator(".as-big").innerText());
    // One client is wrong: taken off, it is not in Money.
    await p.locator(".as-client .as-x").nth(1).click();
    await p.waitForFunction(() => document.querySelector("[data-signed]")?.dataset.signed === "$95,500").catch(() => null);
    check(`set-up at ${w}: a client taken off leaves the sum`, (await p.locator("[data-signed]").getAttribute("data-signed")) === "$95,500", await p.locator("[data-signed]").getAttribute("data-signed"));
    await btn(p, "Looks right").click();
    await p.waitForFunction(() => !document.querySelector('.as-review'), null, { timeout: 30_000 });
    const m = await a.app.api(key);
    check(`set-up at ${w}: Money has the two that were kept and no draft`, m.clients.map((c: any) => c.face?.name ?? c.name).sort().join() === "Coppervale Health,Larkfield Energy" && !m.drafts.length, [m.clients.map((c: any) => c.face?.name ?? c.name), m.drafts?.length]);
    // Nothing from their Drive is anywhere another member could see it: no company, no seat, no title.
    const { money: _m, gdrive: _g, ...rest } = a.state();
    const own = Object.entries(rest.profiles).find(([id]) => id.endsWith(`_${key}`))![1] as { title?: string };
    check(`set-up at ${w}: nothing from the files is on the rest of Merlin`, !/Larkfield/.test(JSON.stringify(rest)) && !(rest.engagements ?? []).length && own.title === "Fractional Sales", [(rest.engagements ?? []).length, own.title, JSON.stringify(rest).match(/.{80}Larkfield.{40}/)?.[0]]);
  });

await part("files that can't be used", async () => {
  const p = await step2("obbad");
  await picks(p, "[data-drive-offer]", ["file_coppervale", "file_invoice000", "file_scan000000"]);
  await btn(p, "Yes, read them").click();
  await p.waitForSelector("[data-drive-step=read]", { timeout: 40_000 });
  check("bad files: what was found and what was not", (await text(p, "main h1")) === "Merlin found 1 client in 3 files.");
  const bad = await p.locator("[data-file=no]").allInnerTexts();
  check("bad files: why, beside each name", bad.length === 2 && bad[0].includes("This file is an invoice.") && bad[1].includes("Merlin can't read this scan.") && bad.every((t: string) => t.includes("Type it in")), bad);
  await btn(p, "See 1 client").click();
  await p.waitForSelector(".as-review");
  check("bad files: the client goes on", (await p.locator(".as-client").count()) === 1);
});
await part("names typed in", async () => {
  const p = await step2("obtype");
  const f = p.locator(".gd-type input");
  await f.fill("Coppervale Health");
  await p.waitForTimeout(700);
  await f.press("Enter");
  await p.waitForSelector(".gd-type .gd-r");
  check("typed: every function is shown, and Next waits for one", (await p.locator(".gd-fns button").count()) >= 17 && (await btn(p, "Next").isDisabled()));
  await p.locator(".gd-fns button", { hasText: /^Finance$/ }).click();
  await btn(p, "Next").click();
  await p.waitForSelector(".as-review");
  check("typed: on to the check with that client", (await text(p, ".as-client")).includes("Coppervale Health"));
});
await part("a no at Google, and no file picked", async () => {
  a.google.denies = true;
  const p = await step2("obno");
  await p.locator("[data-drive-offer] .gd-b").first().click();
  await p.waitForSelector("text=Google Drive is not connected", { timeout: 30_000 });
  check("a no: said once, with the same two buttons", (await text(p, "[data-drive-offer] [data-drive=connect]")).trim() === "Connect" && (await p.locator("[data-drive-offer] .gd-file").count()) === 1);
  a.google.denies = false;
  await picks(p, "[data-drive-offer]", []);
  await p.waitForSelector("text=No file was picked");
  check("connected: the button says Pick files", (await text(p, "[data-drive-offer] [data-drive=pick]")).trim() === "Pick files" && (await p.locator("[data-drive=connect]").count()) === 0);
});

await part("Money", async () => {
  const p = await a.open("mon", "/?p=pipeline");
  const start = btn(p, "Set up mine");
  await p.waitForSelector(".pn [data-tab-h], .mo h1", { state: "attached" });
  // The page may draw itself again while it opens: tapped until it is there.
  for (let i = 0; i < 20 && !(await start.isVisible()); i++) await p.locator("a:visible, button:visible").filter({ hasText: /^Money$/ }).first().click().catch(() => null), await p.waitForTimeout(500);
  await start.click();
  await p.waitForSelector("[data-drive-bar=offer]");
  check("Money: the offer takes the place of Upload SOWs", !(await p.locator(".bi-setup").innerText()).includes("Upload SOWs"));
  await picks(p, "[data-drive-bar=offer]", ["file_coppervale", "file_norwood000", "file_question00"]);
  await btn(p, "Yes, read them").click({ timeout: 30_000 });
  await p.waitForFunction(() => document.querySelectorAll('[data-drive-draft]').length === 3 && !!document.querySelector('[data-drive-bar=found]'), null, { timeout: 40_000 });
  check("Money: three clients found, two of them ready", (await text(p, "[data-drive-bar=found]")).includes("3 clients found in Google Drive") && (await btn(p, "Keep 2").count()) === 1);
  check("Money: the draft reads the agreement's price", (await p.locator("[data-drive-draft] input").first().inputValue()) === "$6,500", await p.locator("[data-drive-draft] input").first().inputValue());
  const chart = async () => (await p.locator(".bi-chart svg").textContent()) ?? "";
  const before = await chart();
  check("Money: the chart draws all three drafts with what they earn", ["$6,500 a month", "$4,000 a month", "$8,500 a month"].every((x) => before.includes(x)), before);
  check("Money: the legend says Draft, and nothing says to type", /^Next 12 months\s*Draft$/.test(await text(p, ".bi-leg")) && !/What you type/.test(await p.locator(".bi-setup").innerText()), await text(p, ".bi-leg"));
  check("Money: a month's own number leaves the drafts out", /\$0 best case\. \$[\d,]+ in drafts\.$/.test((await p.locator("[data-month]").first().getAttribute("aria-label")) ?? ""), await p.locator("[data-month]").first().getAttribute("aria-label"));
  check("Money: nothing counts before a tap", (await a.app.api("mon")).clients.length === 0);
  // A price put right in the row wins over the file's.
  const price = p.locator("[data-drive-draft] input").first();
  await price.fill("7000");
  await price.press("Enter");
  await p.waitForTimeout(300);
  check("Money: the chart draws the price in the box", (await chart()).includes("$7,000 a month") && !(await chart()).includes("$6,500"), await chart());
  await btn(p, "Keep 2").click();
  await p.waitForFunction(() => document.querySelectorAll('[data-drive-draft]').length === 1);
  // The row goes as it is tapped; the save lands a moment later.
  let m = await a.app.api("mon");
  for (let i = 0; i < 20 && m.clients.length < 2; i++) await p.waitForTimeout(250), (m = await a.app.api("mon"));
  check("Money: both are kept, one at the member's own price", m.clients.length === 2 && JSON.stringify(m.clients).includes("$7,000 a month") && JSON.stringify(m.clients).includes("$4,000 a month"), m.clients.map((c: any) => [c.face?.name, c.pays]));
  const after = await chart();
  check("Money: the kept two are signed in the chart, and the third is still a draft", /\$7,000 signed/.test(after) && /\$4,000 signed/.test(after) && /\$8,500 a month/.test(after) && (await text(p, ".bi-leg")).endsWith("Draft"), [after, await text(p, ".bi-leg")]);
  await btn(p, "Check Birchwell Software").click();
  await p.waitForSelector("[data-drive-draft]", { state: "detached" });
  check("Money: a question left opens its own page", /Birchwell Software/.test(await p.locator(".mo").innerText()));
});
await part("Evidence Bank", async () => {
  const p = await a.open("ev", "/?p=evidence");
  await p.waitForSelector("[data-way=files] .gd-b:not(:disabled)");
  await picks(p, "[data-way=files]", THREE);
  await btn(p, "Yes, read them").click({ timeout: 30_000 });
  await p.waitForSelector("[data-made-files]", { timeout: 40_000 });
  check("Evidence Bank: a case study started for each client", (await text(p, "[data-made-files] h1")) === "3 case studies are started" && (await p.locator("[data-started]").count()) === 3);
  await p.locator("[data-started] .gd-b").first().click();
  await p.waitForSelector("text=What was wrong when you started?");
  check("Evidence Bank: it opens at the first question still open", (await text(p, "body")).includes("Fractional CRO at"));
});
await part("Home", async () => {
  const p = await a.open("hom", "/");
  await p.waitForSelector("[data-drive-home]");
  check("Home: one card, one line", /Analyze Google Drive\s+See your signed pay for the next 12 months\s+Connect\s+Not now/.test(await text(p, "[data-drive-home]")));
  await p.locator("[data-drive-home]").getByRole("button", { name: "Not now" }).click();
  await p.waitForSelector("[data-drive-home]", { state: "detached" });
  await p.reload();
  await p.waitForTimeout(2500);
  check("Home: Not now is for good", (await p.locator("[data-drive-home]").count()) === 0);
});
await part("Settings", async () => {
  const p = await a.open("set", "/?p=settings");
  const on = p.getByRole("switch", { name: /Google Drive/ });
  const list = () => p.getByText(/ of \d+ on$/).first().click({ timeout: 30_000 });
  await list();
  await on.click();
  await a.pick(p, ["file_coppervale"]);
  await btn(p, "Yes, read them").click({ timeout: 30_000 });
  await p.waitForSelector("[data-drive-bar=found]", { timeout: 40_000 });
  await p.goto(`${a.app.base}/?p=settings`);
  await list();
  await on.waitFor();
  check("Settings: on, with what was read", (await on.getAttribute("aria-checked")) === "true" && /1 file read/.test(await p.locator("body").innerText()));
  await on.click();
  await btn(p, "Disconnect").click();
  await p.waitForFunction(() => document.body.innerText.includes('Not connected') && !document.body.innerText.includes('1 file read'));
  check("Settings: off, and the drafts nobody kept are gone", (await a.app.api("set")).drafts.length === 0);
});
check("nothing broke in a page or on the server", !a.app.errors.length, a.app.errors);
await a.stop();

/* ---------- off ---------- */
const b = await driveApp(PORT, { on: false, keys: ["ob", "hom"], fresh: ["ob"] });
await part("off", async () => {
  const h = await b.open("hom", "/");
  await h.waitForTimeout(3000);
  const there = await h.evaluate("fetch('/api/integrations/google/drive').then((r) => r.status)");
  check("off: the address is 404 and no page asks it", there === 404 && h.asked.filter((x: string) => x === "/api/integrations/google/drive").length === 1, [there, h.asked.filter((x: string) => x.includes("drive"))]);
  for (const url of ["/", "/?p=evidence", "/?p=pipeline", "/?p=settings"]) {
    await h.goto(b.app.base + url);
    await h.waitForTimeout(2500);
    check(`off: nothing about it on ${url}`, !(await h.locator("body").innerText()).includes("Google Drive"));
  }
  const p = await b.open("ob", "/");
  await p.locator(".as-way-top").click();
  await p.waitForSelector(".as-cos");
  check("off: set-up asks its three questions as before", (await p.locator(".gd").count()) === 0);
});
await b.stop();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
