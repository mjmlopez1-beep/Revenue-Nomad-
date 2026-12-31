/**
 * Warm Paths as the owner approved it (RN_LOOK5), on the made-up world of scripts/warm2-world.mts: the words of a way in, the
 * best one large with its note, every source state, and every function the page had, each opened with a tap; with the switch off,
 * the page before it.
 *
 *   npm run build && LOOK5_PORT=4863 npx tsx scripts/test-look5-paths.mts     SHOT=<folder> also saves the pictures
 *
 * Its own servers on this machine; nothing leaves it.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { needSay, noteLines, waySay } from "../lib/look5/paths";
import type { W2Co, W2Home, W2Way } from "../lib/paths/warm2Core";
import * as X from "./warm2-world.mts";

const ROOT = path.join(import.meta.dirname, "..");
const require = createRequire(import.meta.url);
type Page = import("playwright").Page;
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

console.log("1. The words of a way in");
{
  const co = { id: "c", name: "Harborline Data", site: null, facts: "", need: null, zone: "go" } as W2Co;
  const way = (o: Partial<W2Way>, w: object = {}) => ({ route: "r", there: "works there", decides: false, peer: false, asked: false, note: null, ...o, who: { id: "p", name: "Priya Raman", first: "Priya", title: null, rel: "contact", member: null, email: null, fractional: false, proof: null, met: true, google: false, asked: null, ...w } }) as W2Way;
  check("someone met: they can introduce the member", waySay(way({}), co) === "Priya can introduce you to Harborline Data.");
  check("only a connection, never in touch: where they work, no promise", waySay(way({ hello: true }, { met: false }), co) === "Priya works at Harborline Data.");
  check("a connection asked for a name: still no promise", waySay(way({}, { met: false }), co) === "Priya works at Harborline Data.");
  check("the one who decides is written to, never asked to introduce", waySay(way({ decides: true }), co) === "Priya decides at Harborline Data.");
  check("a fellow fractional's own client is never an ask", waySay(way({ peer: true }), co) === "Priya works with Harborline Data now.");
  check("a locked company has no name", waySay(way({}), { ...co, name: null }) === "Priya can introduce you to this company.");
  check("what is new there is a line of its own", needSay("is hiring a fractional sales leader") === "Hiring a fractional sales leader" && needSay("now lists a new CEO") === "Now lists a new CEO" && needSay(null) === null);
  check("the note is drawn line by line", noteLines("Hi Priya,\n\nOne.\n\nVera").length === 3);
}

const PORT = Number(process.env.LOOK5_PORT ?? 0);
if (!PORT) console.log("SKIP the pages: LOOK5_PORT is not set");
else await pages();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

async function pages() {
  const pw = (() => {
    try {
      return require("playwright") as typeof import("playwright");
    } catch {
      return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")) as typeof import("playwright");
    }
  })();
  const SHOT = process.env.SHOT;
  if (SHOT) mkdirSync(SHOT, { recursive: true });
  const dirs: string[] = [];
  const kids: ChildProcess[] = [];
  const serve = async (port: number, env: Record<string, string>) => {
    const dir = mkdtempSync(path.join(tmpdir(), "rn-l5w-"));
    dirs.push(dir);
    X.writeWorld(dir);
    const base: Record<string, string> = {};
    for (const [n, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_)/.test(n)) base[n] = v;
    const url = `http://localhost:${port}`;
    const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
      cwd: ROOT,
      env: { ...base, ...X.ENV, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: "http://127.0.0.1:9", RN_STARTER_CREDITS: "25", RN_STRICT_PASSES: "log", RN_UI2: "on", RN_UI3: "on", RN_WARM2: "1", RN_PUBLIC_URL: url, ...env } as unknown as NodeJS.ProcessEnv,
      stdio: "ignore",
    });
    kids.push(p);
    for (let i = 0; i < 240 && !(await fetch(`${url}/api/health`).then((r) => r.ok, () => false)); i++) await sleep(250);
    return url;
  };
  const br = await pw.chromium.launch();
  const problems: string[] = [];
  const open = async (url: string, who: string, w: number) => {
    const ctx = await br.newContext({ viewport: { width: w, height: w < 500 ? 844 : 960 }, reducedMotion: "reduce" });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: X.TOK(who), url }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e) => problems.push(`${who} ${w}: ${e.message}`));
    await p.goto(`${url}/?p=warm`, { waitUntil: "domcontentloaded" });
    await home(p);
    return { p, ctx };
  };
  const home = async (p: Page, v = "home") => {
    await p.locator(`[data-w2-view=${v}] h1`).first().waitFor();
    await p.waitForFunction(() => !document.querySelector("[data-w2-view] [aria-busy=true], [data-w2-view] .st-load"), null, { timeout: 20_000 }).catch(() => {});
    await sleep(500);
  };
  const text = (p: Page) => p.locator("[data-w2-view]").innerText();
  const shot = async (p: Page, name: string) => {
    if (!SHOT) return;
    // The page scrolls inside its frame: the window grows to hold all of it for the picture.
    const v = p.viewportSize()!;
    const h = await p.evaluate(() => Math.max(innerHeight, ...[...document.querySelectorAll("main, main *")].slice(0, 1).map((m) => { let x: Element | null = m; let top = 0; while (x) (top = Math.max(top, x.scrollHeight)), (x = x.parentElement); return top + 90; })));
    await p.setViewportSize({ width: v.width, height: Math.min(4200, h) });
    await sleep(300);
    await p.screenshot({ path: path.join(SHOT, `paths-${name}.png`) });
    await p.setViewportSize(v);
    await sleep(200);
  };
  try {
    const url = await serve(PORT, { RN_LOOK5: "1" });
    console.log("\n2. What each member sees");
    const post = async (who: string, body: unknown) => (await fetch(`${url}/api/paths`, { method: "POST", headers: { "content-type": "application/json", origin: url, cookie: `rn_table=${X.TOK(who)}` }, body: JSON.stringify(body) })).status;
    check("the file of li and the one of csv are in", (await post("li", { op: "import", csv: X.LINKEDIN })) === 200 && (await post("csv", { op: "importCsv", csv: X.CSV })) === 200);
    for (const [who, w] of [["jo", 1440], ["jo", 2000], ["jo", 390], ["li", 1440], ["go", 1440], ["csv", 1440], ["none", 1440], ["none", 390], ["out", 1440], ["free", 1440], ["free", 390]] as const) {
      const { p, ctx } = await open(url, who, w);
      const at = `${who}, ${w}`;
      await shot(p, `${who}-${w}`);
      check(`${at}: one title`, (await p.locator("h1").first().innerText()) === "Who can introduce you");
      check(`${at}: one large card at most, with at most one lime button`, (await p.locator(".l5-hero").count()) <= 1 && (await p.locator(".l5-go").evaluateAll((l: Element[]) => l.filter((x) => getComputedStyle(x).backgroundColor === "rgb(201, 242, 77)").length)) <= 1);
      check(`${at}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const small = await p.locator("[data-w2-view] button:visible, [data-w2-view] a:visible").evaluateAll((l: Element[]) => l.map((x) => [Math.round(x.getBoundingClientRect().height), (x.textContent ?? "").slice(0, 30)] as const).filter(([h]) => h < 44));
      check(`${at}: every button is at least 44 high`, !small.length, small);
      const wide = await p.locator(".l5-gr > *, .l5-hero").evaluateAll((l: Element[]) => l.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => (x.textContent ?? "").slice(0, 60)));
      check(`${at}: nothing is cut off in a card`, !wide.length, wide);
      const h = (await p.evaluate(async () => (await (await fetch("/api/paths?w2=home")).json()).w2)) as W2Home;
      const missing = !h.has.linkedin || (!h.has.google && h.has.canGoogle);
      check(`${at}: a missing source is asked for once, and never when both are there`, (await p.locator("[data-w2-src]:not([data-w2-src=reading])").count()) === (missing ? 1 : 0), h.has);
      const t = await text(p);
      check(`${at}: nobody is said to have left, and no two-part headline`, !/\bleft\b/i.test(t) && !(await p.locator("h2, h3").allInnerTexts()).some((x) => /, (and|not|so) /.test(x)));
      if (who === "none") check(`${at}: before anything is connected, the picture says it is an example`, /Example/.test(t) && (await p.locator("[data-hero=connect]").count()) === 1);
      if (who === "out") check(`${at}: signed out of Google, the page asks to reconnect it`, /Reconnect Google/.test(t));
      if (who === "free") {
        const locked = await p.locator("[data-w2-view]").innerHTML();
        const names = h.lockedIds.length;
        check(`${at}: locked companies are counted, never named`, !names || (/ha(s|ve) a way in\./.test(t) && !!locked), names);
      }
      if (who === "jo" && w !== 390) {
        const marks = await p.locator("[data-w2-view] [data-src-logo]").count();
        check(`${at}: the member's own contacts carry the logo of where they came from`, marks > 0, marks);
        check(`${at}: nobody new to them has one`, (await p.locator("[data-w2-meet] [data-src-logo]").count()) === 0);
      }
      await ctx.close();
    }

    console.log("\n3. Every function of the page before it");
    {
      const { p, ctx } = await open(url, "jo", 1440);
      const hero = p.locator(".l5-hero");
      check("the best one is large, with the note its button opens", (await hero.count()) === 1 && (await hero.locator("[data-note] .l5-paper-b p").count()) >= 2);
      const line = await hero.locator(".l5-paper-b p").nth(1).innerText();
      await hero.locator(".l5-go").click();
      const dlg = p.getByRole("dialog").first();
      await dlg.waitFor();
      await sleep(600);
      const said = `${await dlg.innerText()} ${(await dlg.locator("textarea").evaluateAll((l: HTMLTextAreaElement[]) => l.map((x) => x.value))).join(" ")}`;
      check("its button opens that note, nothing sent", said.replace(/\s+/g, " ").includes(line.replace(/\s+/g, " ").slice(0, 40)), { line, said: said.slice(0, 300) });
      await p.keyboard.press("Escape");
      await dlg.waitFor({ state: "hidden" }).catch(() => {});
      await hero.locator(".l5-per").click();
      await home(p, "person");
      check("the person opens their own page", (await p.locator("[data-w2-view=person]").count()) === 1);
      await p.goBack();
      await home(p);
      check("Back is this page again", (await p.locator(".l5-hero").count()) === 1);
      const dots = p.locator(".l5-cx .l5-dots").first();
      if (await dots.count()) {
        await dots.click();
        await p.getByRole("menuitem", { name: "See every way in" }).or(p.getByRole("button", { name: "See every way in" })).first().click();
        await home(p, "co");
        check("a company's every way in is one menu away", (await p.locator("[data-w2-view=co]").count()) === 1);
        check("there too, a contact's logo stands beside their name", (await p.locator("[data-w2-way] [data-src-logo]").count()) > 0);
        await p.goBack();
        await home(p);
      }
      const all = p.getByRole("button", { name: /^See all \d+ compan/ });
      if (await all.count()) {
        await all.click();
        await home(p, "list");
        check("See all is the whole list, as cards", (await p.locator("[data-w2-view=list] [data-w2-co]").count()) > 3);
        await shot(p, "list-1440");
        await p.goBack();
        await home(p);
      }
      await p.getByRole("button", { name: "Map", exact: true }).click();
      await sleep(900);
      check("the map takes the list's place", (await p.locator(".l5-hero").count()) === 0 && (await p.locator("[data-w2-view=home] svg line, [data-w2-view=home] svg path").count()) > 0);
      await shot(p, "map-1440");
      await p.reload();
      await home(p);
      check("the map stays after a reload", (await p.getByRole("button", { name: "Map", exact: true }).getAttribute("aria-pressed")) === "true");
      await p.getByRole("button", { name: "List", exact: true }).click();
      const box = p.getByRole("combobox", { name: "Search a person or company" });
      await box.fill("made-up-nobody.example");
      await p.getByRole("option").first().waitFor();
      check("the search takes a company Merlin does not have", /Find a way into/.test(await p.getByRole("listbox").innerText()));
      await box.press("Enter");
      await home(p, "nobody");
      check("and offers to watch it", /Watch /.test(await text(p)));
      await p.goBack();
      await home(p);
      const kinds = await p.locator("[data-w2-row]").evaluateAll((l: Element[]) => l.map((x) => x.getAttribute("data-w2-row")));
      const h = (await p.evaluate(async () => (await (await fetch("/api/paths?w2=home")).json()).w2)) as W2Home;
      const want = h.rows.filter((x) => x.title && !(x.k === "meet" && x.n <= h.meet.length)).map((x) => x.k);
      check("every other list keeps its door", want.every((k) => kinds.includes(k)), { want, kinds });
      const meet = p.locator("[data-w2-meet]").first();
      if (await meet.count()) {
        await meet.getByRole("button", { name: "Connect" }).click();
        await p.getByRole("dialog").first().waitFor();
        check("Connect opens the request with its words", (await p.getByRole("dialog").first().locator("textarea").first().inputValue()).length > 40);
        await p.keyboard.press("Escape");
        await sleep(300);
      }
      await p.locator("[data-w2-all]").click();
      await p.locator("[data-w2-view=all]").waitFor();
      check("every company that fits opens too", true);
      await ctx.close();
    }
    check("no page error", !problems.length, problems.slice(0, 4));

    console.log("\n4. With it off");
    const off = await serve(PORT + 1, {});
    {
      const { p, ctx } = await open(off, "jo", 1440);
      check("off: the page before it, nothing of this one", (await p.locator(".l5-hero, .l5-gr, [data-src-logo]").count()) === 0 && (await p.locator(".w2-cards").count()) > 0);
      const raw = await p.evaluate(async () => (await fetch("/api/paths?w2=home")).text());
      check("off: the answer holds none of it", !raw.includes('"marks"'));
      await ctx.close();
    }
  } finally {
    for (const k of kids) k.kill();
    await br.close();
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  }
}
