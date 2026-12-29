/**
 * "Find who I know" on Warm Paths (RN_FINDWHO) in a browser at 1440 and 390, on the made-up world in scripts/findwho-world.mts and
 * a fake Google on 127.0.0.1: the button, looking, who is there, Keep, the page after, one person's note, and the switch off.
 *
 *   npm run build && npx tsx scripts/test-findwho-pages.mts        SHOTS=<folder> also saves a picture of each state,
 *                                                                    STRAIGHT=1 runs only the pass with nothing touched on the way
 *
 * Its own servers on this machine. Nothing leaves it.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import * as F from "./findwho-world.mts";

const ROOT = path.join(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
type PW = typeof import("playwright");
type Page = import("playwright").Page;
const pw = (() => {
  try {
    return require("playwright") as PW;
  } catch {
    return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")) as PW;
  }
})();
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PORT0 = Number(process.env.FINDWHO_PORT ?? 7581);
const TOK = F.X.TOK(F.ME);
const g = await F.fakeGoogle();
const servers: ChildProcess[] = [];
const dirs: string[] = [];

async function serve(k: number, env: Record<string, string>, again?: string) {
  const dir = again ?? mkdtempSync(path.join(tmpdir(), "rn-fwp-"));
  if (!again) dirs.push(dir), F.writeWorld(dir);
  const base: Record<string, string> = {};
  for (const [n, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_)/.test(n)) base[n] = v;
  const url = `http://localhost:${PORT0 + k}`;
  const full = { ...base, ...F.X.ENV, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: g.base, RN_STARTER_CREDITS: "25", RN_STRICT_PASSES: "log", RN_UI2: "on", RN_UI3: "on", RN_WARM2: "1", RN_COMM3: "1", RN_PUBLIC_URL: url, RN_GOOGLE_SYNC_SLOW_MS: "2600", ...env };
  const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT0 + k)], { cwd: ROOT, env: full as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
  servers.push(p);
  let log = "";
  p.stdout!.on("data", (d) => (log += d));
  p.stderr!.on("data", (d) => (log += d));
  for (let i = 0; i < 240 && !(await fetch(`${url}/api/health`).then((r) => r.ok, () => false)); i++) await sleep(250);
  return { url, dir, log: () => log, stop: () => new Promise<void>((r) => (p.once("exit", () => r()), p.kill())) };
}
const browser = await pw.chromium.launch();
const problems: string[] = [];
async function open(url: string, w: number, token = TOK) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: "reduce" });
  await ctx.addInitScript("window.__name = (f) => f;");
  await ctx.addCookies([{ name: "rn_table", value: token, url }]);
  await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(25_000);
  p.on("pageerror", (e) => problems.push(`${w}: ${e.message}`));
  await p.goto(`${url}/?p=warm`, { waitUntil: "domcontentloaded" });
  return p;
}
const phase = (p: Page, k: string) =>
  p.locator(`[data-fw=${k}] h1`).first().waitFor().catch(async (e: Error) => {
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `stuck-${k}.png`) });
    throw new Error(`no ${k}: ${(await p.locator("body").innerText()).slice(0, 400)} ${JSON.stringify(await p.evaluate(() => fetch("/api/paths?w2=fw").then((r) => r.text(), String)))}\n${e.message}`);
  });
const settle = async (p: Page) => {
  await p.waitForFunction(() => !document.querySelector("[data-fw] [aria-busy=true]"), null, { timeout: 20_000 }).catch(() => {});
  await sleep(500);
};
const h1 = (p: Page) => p.locator("[data-fw] h1").first().innerText();
async function look(p: Page, name: string, w: number) {
  const o = await p.evaluate(() => {
    const root = document.querySelector(".w2-sheet") ?? document.querySelector("[data-fw]")!;
    const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)].filter((e) => e.offsetParent);
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      cut: all("button, h1, h2, td").filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText.slice(0, 40)),
      small: innerWidth < 500 ? all("button").filter((e) => e.getBoundingClientRect().height < 36).map((e) => e.innerText.slice(0, 40)) : [],
      lime: all(".bi-btn.lime").map((e) => e.innerText.trim()),
      // Short cards (scripts/test-short-cards.mts reads the older pages' cards, not these): one line of 12 words at most, no sentence twice.
      long: all(".bi-card").map((c) => [...c.querySelectorAll<HTMLElement>("p")].filter((e) => e.offsetParent && e.closest(".bi-card") === c && !e.closest("[data-how], table")).map((e) => e.innerText.trim())).filter((l) => l.length > 1 || l.some((x) => x.split(/\s+/).length > 12)),
      twice: ((l) => l.filter((x, i) => x.split(/\s+/).length > 3 && l.indexOf(x) !== i))(all("h1, h2, p, small").filter((e) => !e.closest("table, ul, dl")).map((e) => e.innerText.trim())),
      dash: /—/.test((root as HTMLElement).innerText),
      nameless: all("button, input").filter((e) => !(e.innerText?.trim() || e.getAttribute("aria-label") || e.closest("label")?.textContent?.trim())).length,
    };
  });
  check(`${name} at ${w}: fits, reads whole, short cards, one main button`, o.over <= 0 && !o.cut.length && !o.small.length && o.lime.length <= 2 && !o.long.length && !o.twice.length && !o.dash && !o.nameless, o);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: true });
}

async function main() {
  if (!process.env.STRAIGHT) for (const [k, w] of [[0, 1440], [1, 390]] as const) {
    console.log(`\nAt ${w}`);
    const s = await serve(k, { RN_FINDWHO: "1" });
    const p = await open(s.url, w);
    await phase(p, "start");
    await settle(p);
    const before = await h1(p);
    check("the headline says how many companies", /^\d+ compan(y|ies) you can get into\.$|fits? you\.$|get you in\.$/.test(before), before);
    check("the button and its three sources", (await p.getByRole("button", { name: "Find who I know" }).count()) === 1 && (await p.locator(".fw-find li").allInnerTexts()).join("|") === "People you met|People saved in Gmail|People in your contacts");
    check("nothing says emailed: Gmail itself was not read", !/emailed/i.test(await p.locator("[data-fw]").innerText()));
    await p.getByRole("button", { name: "How Merlin uses your Google data" }).click();
    check("one line under the button opens what is read, and the policy", (await p.locator(".fw-go .how-this-t a[href='/privacy#google']").isVisible()) && (await p.locator(".fw-go .how-this-b").count()) === 1);
    await p.getByRole("button", { name: "How Merlin uses your Google data" }).click();
    await look(p, "1-button", w);

    await p.getByRole("button", { name: "Find who I know" }).click();
    await phase(p, "looking");
    await p.locator("[data-fw-part=contacts] .cx3-tag", { hasText: "Reading" }).waitFor();
    await settle(p);
    check("looking: the calendar is done and says how many", /^\d+$/.test((await p.locator("[data-fw-part=calendar] b").innerText()).trim()) && (await p.locator("[data-fw-part=calendar] .cx3-tag").innerText()) === "Done");
    check("looking: Gmail's part is people saved", /^Gmail/.test((await p.locator("[data-fw-part=gmail] h2").innerText()).trim()) && !/emailed/i.test(await p.locator(".fw-look").innerText()));
    await look(p, "2-looking", w);

    await p.locator("[data-fw-row]").first().waitFor({ timeout: 60_000 });
    await phase(p, "results");
    await settle(p);
    const n = Number(await p.locator("[data-fw-keep]").getAttribute("data-fw-keep"));
    const tab = await p.locator(".bi-tabs button").first().innerText();
    check("everyone under Best matches is ticked", tab === `Best matches ${n}` && (await h1(p)).startsWith(`You know ${n} people`), [tab, n, await h1(p)]);
    check("the first page is seven, and the rest is a tap away", (await p.locator("[data-fw-row]").count()) === 7 && /^See \d+ more$/.test(await p.locator(".bi-more").innerText()));
    check("no address on the page", !/@/.test(await p.locator("[data-fw]").innerText()));
    const red = await p.evaluate(() => [...new Set([...document.querySelectorAll<HTMLElement>(".fw-found th, .fw-found th span")].filter((e) => e.offsetParent && e.innerText.trim()).map((e) => getComputedStyle(e).color))]);
    check("the column titles are one color", red.length === 1, red);
    check("the table says Hiring now", (await p.locator("[data-fw-row] .cx3-tag", { hasText: /^Hiring now$/ }).count()) > 0 && !/Hiring a fractional/.test(await p.locator(".fw-found").innerText()));
    if (w > 500) check("the side card says for whom", /Hiring a fractional \S+ leader/.test(await p.locator(".bi-side").innerText()));
    await look(p, "3-results", w);
    const keepN = async () => Number(await p.locator("[data-fw-keep]").getAttribute("data-fw-keep"));
    const row = p.locator("[data-fw-row]").nth(1);
    const gone = ((await row.locator("input").getAttribute("aria-label")) ?? "").replace("Keep ", "");
    await row.locator("input").uncheck();
    check("unticked: one fewer", (await keepN()) === n - 1);
    await p.getByRole("button", { name: /^Everyone else/ }).click();
    await p.locator("[data-fw-row]").first().waitFor();
    await settle(p);
    check("Everyone else comes unticked", (await p.locator("[data-fw-row] input:checked").count()) === 0);
    await look(p, "3b-everyone", w);
    await p.locator("[data-fw-row] input").first().check();
    check("ticked there: one more", (await keepN()) === n);
    await p.locator(".fw-all input").check();
    const rest = Number((await p.getByRole("button", { name: /^Everyone else/ }).innerText()).replace(/\D/g, ""));
    check("all of them at once, and none", (await keepN()) === n - 1 + rest);
    await p.locator(".fw-all input").uncheck();
    check("back to the best ones", (await keepN()) === n - 1);
    await p.getByRole("button", { name: /^Best matches/ }).click();
    await p.locator("[data-fw-row]").first().waitFor();
    if (w < 500) {
      await p.locator("[data-fw-row] .bi-who").first().click();
      await p.locator(".w2-sheet").waitFor();
      await sleep(300);
      await look(p, "3c-person", w);
      await p.getByRole("button", { name: "Close" }).click();
    }

    // One person now, and their note.
    if (w < 500) await p.locator("[data-fw-row] .bi-who").first().click();
    await p.getByRole("button", { name: "Keep and write a note" }).click();
    await p.locator(".w2-sheet:has(textarea), [data-w2-view=person]").first().waitFor();
    await sleep(500);
    check("Keep and write a note opens the note", (await p.locator(".w2-sheet textarea").count()) > 0, (await p.locator("[data-w2-view]").innerText()).slice(0, 200));
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `3d-note-${w}.png`) });
    await p.keyboard.press("Escape");
    await phase(p, "results");
    await settle(p);
    check("everyone else still waits, with what was unticked", (await keepN()) === n - 1, [await keepN(), n]);

    await p.locator("[data-fw-keep]").click();
    await phase(p, "after");
    await p.locator(".fw-k").waitFor();
    await settle(p);
    const after = await h1(p);
    check("Keep: more companies, and what it was before", /^\d+ companies you can get into\.$/.test(after) && / before/.test(await p.locator(".fw-k").innerText()), [before, after]);
    check("the main button names someone", (await p.locator("[data-fw-top]").count()) === 1 && (await p.locator("[data-fw-top]").innerText()).split(" ").length >= 2);
    await look(p, "4-after", w);
    await p.getByRole("button", { name: "Ask Claude" }).click();
    await p.locator(".w2-sheet").waitFor();
    await sleep(500);
    check("Add more people: the member's own Claude, in its own sheet", /Ask Claude who you know/.test(await p.locator(".w2-sheet").innerText()));
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `4d-ask-${w}.png`) });
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator("[data-fw-top]").click();
    await p.locator(".w2-sheet").waitFor();
    check("and opens their note", true);
    await p.keyboard.press("Escape");
    await p.getByRole("button", { name: /^People/ }).click();
    await p.locator(".fw-people tbody tr").first().waitFor();
    await settle(p);
    const ppl = await p.locator("[data-fw]").innerText();
    check("who was left out is not among the people", !!gone && !ppl.includes(gone), gone);
    await look(p, "4b-people", w);
    await p.getByRole("button", { name: "Your map" }).click();
    await p.locator(".fw-map h1, .fw-map h2, .fw-map svg").first().waitFor();
    await sleep(900);
    await look(p, "4c-map", w);
    await p.getByRole("button", { name: "For you" }).click();
    await p.locator("[data-fw-way] .fw-co").first().click();
    await p.locator("[data-w2-view=co] h1").first().waitFor();
    check("a company opens its own page", true);
    await p.getByRole("button", { name: "Back", exact: true }).click();
    await phase(p, "after");
    await p.getByRole("button", { name: "Look again" }).click();
    await phase(p, "looking");
    await p.locator("[data-fw-row]").first().waitFor({ timeout: 60_000 });
    await p.getByRole("button", { name: "Not now" }).click();
    await phase(p, "after");
    check("Look again, then Not now: the page after, as it was", (await h1(p)) === after, [after, await h1(p)]);
    const out = await open(s.url, w, F.X.TOK("out"));
    await out.getByRole("button", { name: "Reconnect Google" }).waitFor();
    await settle(out);
    check("Google signed out: sign in again, in place of the button", (await out.getByRole("button", { name: "Reconnect Google" }).count()) === 1 && (await out.getByRole("button", { name: "Find who I know" }).count()) === 0);
    await look(out, "1b-signed-out", w);
    await s.stop();
  }

  // Straight through, nothing touched on the way: every number is the same number on each page. The pictures are this one's.
  for (const [k, w] of [[3, 1440], [4, 390]] as const) {
    console.log(`\nStraight through at ${w}, with a restart while it looks`);
    let s = await serve(k, { RN_FINDWHO: "1" });
    const p = await open(s.url, w);
    await phase(p, "start");
    await settle(p);
    const num = (x: string) => Number(/[\d,]+/.exec(x)?.[0].replace(/,/g, "") ?? NaN);
    const tabN = async () => num(await p.locator(".fw-tables .bi-tabs button", { hasText: "People" }).innerText());
    const [cos0, ppl0] = [num(await h1(p)), await tabN()];
    await look(p, "1-button", w);
    await p.getByRole("button", { name: "Find who I know" }).click();
    await phase(p, "looking");
    await settle(p);
    await s.stop();
    s = await serve(k, { RN_FINDWHO: "1" }, s.dir);
    await phase(p, "start");
    await settle(p);
    check("a restart while it looks: the open page has the button back", (await p.getByRole("button", { name: "Find who I know" }).count()) === 1 && num(await h1(p)) === cos0);
    await p.getByRole("button", { name: "Find who I know" }).click();
    await p.locator("[data-fw-row]").first().waitFor({ timeout: 60_000 });
    check("and one tap looks again, with no second sign-in", new URL(p.url()).pathname === "/");
    await settle(p);
    await look(p, "3-results", w);
    const say = await p.locator("[data-fw-keep]").innerText();
    await p.locator("[data-fw-keep]").click();
    await phase(p, "after");
    await p.locator(".fw-k").waitFor();
    const toast = p.locator(".toast-t", { hasText: /^Kept [\d,]+ people\.$/ });
    await toast.waitFor();
    check("Kept says the button's number", num(await toast.innerText()) === num(say), [say, await toast.innerText()]);
    await settle(p);
    const cells = await p.locator(".fw-k > div").allInnerTexts();
    const was = cells.map((x) => num(/([\d,]+) before/.exec(x)?.[1] ?? ""));
    const is = cells.map((x) => num(x.replace(/[\d,]+ before/, "")));
    check("before is what the first page said", was[0] === ppl0 && was[1] === cos0, [cells, ppl0, cos0]);
    check("the headline and the People tab say the same", is[1] === num(await h1(p)) && is[0] === (await tabN()), [cells, await h1(p), await tabN()]);
    await look(p, "4-after", w);
    await s.stop();
  }

  console.log("\nThe switch off");
  const off = await serve(2, {});
  const p = await open(off.url, 1440);
  await p.locator("[data-w2-view=home] h1").first().waitFor();
  await sleep(500);
  check("today's Warm Paths, and no button", (await p.locator("[data-fw]").count()) === 0 && (await p.getByRole("button", { name: "Find who I know" }).count()) === 0);
  check("no page error", !problems.length, problems);
}
main()
  .catch((e) => (failed++, console.error(e)))
  .finally(async () => {
    await browser.close();
    for (const s of servers) s.kill();
    g.close();
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
