/**
 * Warm paths that starts with who to go after now (RN_WARM2), in a browser at 390 and 1280 on the made-up world in
 * scripts/warm2-world.mts: every relationship and source state, search, the notes, Gmail on and off (RN_SEND), Go deeper and
 * the people it found, the map, keyboard and focus, no sideways scroll, no page error, and the switch off leaving today's page.
 *
 *   npm run build && npx tsx scripts/test-warm2-pages.mts        SHOTS=<folder> also saves a picture of each state
 *
 * Its own servers on this machine and a fake Google on 127.0.0.1. Nothing leaves the machine.
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEEPER_PROMPT } from "../lib/paths/warm2Core";
import * as X from "./warm2-world.mts";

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
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SHOTS = process.env.SHOTS;
/** Only these pictures (names, comma separated); every check still runs. */
const ONLY = (process.env.SHOT_ONLY ?? "").split(",").filter(Boolean);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/* ---------- a fake Google: a token, and Gmail that takes one note ---------- */
const gmail: string[] = [];
const fake = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const u = new URL(req.url ?? "/", "http://x");
  const json = (s: number, b: unknown) => void (res.writeHead(s, { "content-type": "application/json" }), res.end(JSON.stringify(b)));
  if (u.pathname.endsWith("/messages/send")) {
    gmail.push(Buffer.from(JSON.parse(raw).raw, "base64url").toString("utf8"));
    return json(200, { id: "m1", threadId: "t1" });
  }
  if (/token/.test(u.pathname)) return json(200, { access_token: "made-up", expires_in: 3600, scope: "https://www.googleapis.com/auth/gmail.send", token_type: "Bearer" });
  json(503, {});
});
await new Promise<void>((r) => fake.listen(0, "127.0.0.1", () => r()));
const G = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;

const servers: ChildProcess[] = [];
const dirs: string[] = [];
const PORT0 = Number(process.env.WARM2_PORT ?? 7541);
async function serve(k: number, env: Record<string, string>, change: (s: Record<string, unknown>, seed: Record<string, unknown>) => void = () => {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-w2p-"));
  dirs.push(dir);
  X.writeWorld(dir);
  const s = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
  const seed = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8"));
  change(s, seed);
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(s));
  const base: Record<string, string> = {};
  for (const [n, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_)/.test(n)) base[n] = v;
  const url = `http://localhost:${PORT0 + k}`;
  const full = { ...base, ...X.ENV, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: G, RN_STARTER_CREDITS: "25", RN_STRICT_PASSES: "log", RN_UI2: "on", RN_UI3: "on", RN_PUBLIC_URL: url, ...env };
  const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT0 + k)], { cwd: ROOT, env: full as unknown as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
  servers.push(p);
  let log = "";
  p.stdout!.on("data", (d) => (log += d));
  p.stderr!.on("data", (d) => (log += d));
  for (let i = 0; i < 240 && !(await fetch(`${url}/api/health`).then((r) => r.ok, () => false)); i++) await sleep(250);
  return { url, dir, log: () => log, stop: () => p.kill() };
}
type Srv = Awaited<ReturnType<typeof serve>>;
const post = async (s: Srv, who: string, body: unknown) => (await fetch(`${s.url}/api/paths`, { method: "POST", headers: { "content-type": "application/json", origin: s.url, cookie: `rn_table=${X.TOK(who)}` }, body: JSON.stringify(body) })).status;
const grant = (k: string, app: string) => ({ id: `g_${k}`, memberId: `mem_${k}`, clientId: "made-up", clientName: app, scope: "merlin", resource: "", createdAt: X.ago(3), lastUsedAt: X.ago(1), access: [{ hash: createHash("sha256").update(`at-${k}`).digest("hex"), exp: X.ago(-1) }], refresh: { hash: "x", exp: X.ago(-30) } });

const browser = await pw.chromium.launch();
const problems: string[] = [];
async function open(s: Srv, who: string, w: number, before?: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
  await ctx.addInitScript("window.__name = (f) => f;");
  await ctx.addCookies([{ name: "rn_table", value: X.TOK(who), url: s.url }]);
  // Nothing outside this machine is opened by a tap here.
  await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(20_000);
  p.on("pageerror", (e) => problems.push(`${who} ${w}: ${e.message}`));
  await before?.(p);
  await p.goto(`${s.url}/?p=warm`, { waitUntil: "domcontentloaded" });
  return p;
}
const ready = async (p: Page, v = "home") => {
  await p.locator(`[data-w2-view=${v}] h1`).first().waitFor();
  await p.waitForFunction(() => !document.querySelector("[data-w2-view] [aria-busy=true], [data-w2-view] .st-load"), null, { timeout: 20_000 }).catch(() => {});
  await sleep(400);
};
const h1 = (p: Page) => p.locator("[data-w2-view] h1").first().innerText();
/** The first screen only, as the member has it in front of them. */
async function firstScreen(p: Page, name: string, w: number) {
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}-first-${w}.png`) });
}
async function look(p: Page, name: string, w: number) {
  const o = await p.evaluate(() => {
    const sheet = [...document.querySelectorAll("[role=dialog]")].pop();
    const root = sheet ?? document.querySelector("[data-w2-view]")!;
    const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)].filter((e) => e.offsetParent);
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      cut: all(".m-btn, h1, h2, h3").filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText.slice(0, 40)),
      small: all(".m-btn").filter((e) => e.getBoundingClientRect().height < 36).map((e) => e.innerText.slice(0, 40)),
      lime: all(".m-btn-primary").map((e) => e.innerText.trim()),
      dash: /\u2014/.test(root.textContent ?? ""),
    };
  });
  check(`${name} at ${w}: nothing runs off the side, no cut words, buttons big enough, one main button`, o.over <= 0 && !o.cut.length && !o.small.length && o.lime.length <= 1 && !o.dash, o);
  if (!SHOTS || (ONLY.length && !ONLY.includes(name))) return;
  // The phone's tab bar and the toasts stay out of a picture longer than the screen.
  const bars = await p.addStyleTag({ content: "nav.m-tabbar, .m-tabbar, .m-toast { display: none !important; } .ui3 header { position: static !important; }" });
  await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: !(await p.locator("[role=dialog]").count()) });
  await bars.evaluate((e) => (e as Element).remove());
}
const sizes = (process.env.WIDTHS ?? "390,1280").split(",").map(Number);
const finder = (p: Page) => ({
  find: async (q: string) => {
    await p.fill(".w2-search input", q);
    await p.locator(".w2-hits button, .w2-hits p").first().waitFor();
    // Settled: the same answers for 700 ms (a busy machine takes longer over the first of them).
    for (let was = "", same = 0, k = 0; same < 7 && k < 100; k++) {
      await sleep(100);
      const now = await p.locator(".w2-hits").innerText().catch(() => "");
      same = now && now !== "Looking" && now === was ? same + 1 : 0;
      was = now;
    }
  },
  home: async () => {
    const b = p.getByRole("button", { name: "Back", exact: true });
    while (await b.count()) await b.first().click();
    await ready(p);
  },
});
/** The window over the page: this page's own sheet (a message on Merlin, a hello, an invite), or the one note window every page opens. */
const sheet = (p: Page) => p.locator("[role=dialog]").last();

try {
  const main = await serve(0, { RN_WARM2: "1" }, (s) => {
    (s.connector as { grants: unknown[] }).grants = [grant("jo", "Claude")];
  });
  for (const k of ["jo", "li", "free"]) check(`${k}'s LinkedIn file is in`, (await post(main, k, { op: "import", csv: X.LINKEDIN })) === 200);
  check("csv's contacts file is in", (await post(main, "csv", { op: "importCsv", csv: X.CSV })) === 200);

  for (const w of sizes) {
    console.log(`\n${w} wide`);
    /* the sources */
    const src: Record<X.Viewer, string | null> = { jo: null, li: "google", go: "linkedin", csv: "google", none: "none", out: "signedout", free: "google" };
    const names: Record<X.Viewer, string> = { jo: "home-both", li: "home-linkedin-only", go: "home-google-only", csv: "home-csv-only", none: "home-nothing", out: "home-google-signed-out", free: "home-free-locked" };
    for (const k of X.VIEWERS) {
      const p = await open(main, k, w);
      await ready(p);
      check(`${names[k]}: its headline`, (k === "none" ? /companies fit you\. See who can introduce you\.$/ : /compan(y|ies) to go after now\.$/).test(await h1(p)), await h1(p));
      const asks = await p.locator("[data-w2-src]").evaluateAll((els) => els.map((e) => e.getAttribute("data-w2-src")));
      check(`${names[k]}: at most one ask for a source, the right one`, asks.length === (src[k] ? 1 : 0) && (asks[0] ?? null) === src[k], asks);
      if (k === "out") check("signed out: the ask is above the answers", await p.evaluate(() => !!(document.querySelector("[data-w2-src]")!.compareDocumentPosition(document.querySelector(".w2-cards")!) & 4)));
      if (k === "li") check("LinkedIn only: never warmest", !/warmest/i.test(await p.locator("[data-w2-view]").innerText()));
      if (w === 1280 && src[k]) check(`${names[k]}: the connect button is a normal width`, (await p.locator("[data-w2-src] .m-btn").first().boundingBox())!.width < 340);
      if (k === "free") check("Free: the locked company is described, never named", !(await p.locator("body").innerText()).includes("Selwick") && (await p.locator("[data-w2-locked]").count()) === 1);
      if (w === 1280 && k !== "none") {
        // The menu's number is the headline's, never another count.
        const said = Number(/^\d+/.exec(await h1(p))?.[0]);
        const menu = async () => (await p.locator("nav a, nav button").allInnerTexts()).map((t) => /^\s*Warm Paths\s+(\d+)\s*$/i.exec(t)?.[1]).find(Boolean);
        for (let i = 0; i < 40 && Number(await menu()) !== said; i++) await sleep(250);
        check(`${names[k]}: the menu says the page's number`, Number(await menu()) === said, [said, await menu()]);
      }
      if (k === "free") check("...and its line starts with a word, not a dot", (await p.locator("[data-w2-locked] .m-small").allInnerTexts()).every((t) => !/^\s*·/.test(t)));
      await look(p, names[k], w);
      await p.context().close();
    }

    /* reading */
    const tp = await open(main, "go", w);
    await ready(tp);
    await finder(tp).find("Theo Mars");
    await tp.locator(".w2-hits button").first().click();
    await ready(tp, "person");
    await tp.locator("[data-w2-same]").waitFor();
    check("a contact with only the same name: Is this your contact, before any note", /Is this your contact\?/.test(await tp.locator("[data-w2-same]").innerText()) && /theo\.m@home\.example/.test(await tp.locator("[data-w2-same]").innerText()));
    await look(tp, "person-is-this-your-contact", w);
    if (w === 1280) {
      await tp.locator("[data-same=yes]").click();
      await tp.locator("[data-w2-same]").waitFor({ state: "detached" });
      await tp.getByRole("heading", { level: 1, name: "Connect with Theo first." }).waitFor();
      check("...yes: Theo is someone they know, on the same page", true);
    }
    await tp.context().close();
    const rp = await open(main, "go", w, (x) =>
      x.route(/\/api\/paths\?w2=home/, async (r) => {
        const j = await (await r.fetch()).json();
        Object.assign((j.w2 ?? j).has, { google: false, reading: true, linkedin: true });
        await r.fulfill({ json: j });
      }),
    );
    await ready(rp);
    check("reading: said once, and the page still works", (await rp.locator("[data-w2-src=reading]").count()) === 1 && (await rp.locator(".w2-card").count()) > 0);
    await look(rp, "home-reading", w);
    await rp.context().close();

    /* search, people, companies */
    const p = await open(main, "jo", w);
    await ready(p);
    const { find, home } = finder(p);
    await find("da");
    await look(p, "search", w);
    await p.keyboard.press("Escape");
    await p.locator(".w2-hits").waitFor({ state: "detached", timeout: 2000 }).catch(() => {});
    check("Escape closes the results", (await p.locator(".w2-hits").count()) === 0);
    await find("Dana Whit");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await ready(p, "person");
    check("search by keyboard opens the person, and the heading has the focus", /^Dana knows \d companies that fit you\.$/.test(await h1(p)) && (await p.evaluate(() => document.activeElement?.tagName)) === "H1", [await h1(p), await p.evaluate(() => document.activeElement?.tagName)]);
    await look(p, "person-connected", w);
    const row = (co: string) => p.locator("[data-w2-view=person] .w2-ppl li", { hasText: co }).locator(".m-btn");
    await row("Halcyon Freight").click();
    check("their own client now: a catch-up, never an ask", /How is it going/.test(await sheet(p).locator("textarea").inputValue()) && !/introduc/i.test(await sheet(p).locator("textarea").inputValue()));
    await look(p, "note-catch-up-peer", w);
    await p.keyboard.press("Escape");
    await row("Juniper Grid").click();
    await sheet(p).waitFor();
    check("the ask is a message on Merlin, already written", /Message on Merlin/.test(await sheet(p).innerText()) && (await sheet(p).locator("textarea").inputValue()).length > 40);
    // It takes the focus on the next frame, and the note closed before it must not take it back (up to 10 tries, 150 ms apart).
    const held = () => p.evaluate(() => !!document.activeElement?.closest(".w2-sheet"));
    const took = await p.waitForFunction(() => !!document.activeElement?.closest(".w2-sheet"), null, { timeout: 5000 }).then(() => true, () => false);
    await p.waitForTimeout(1700);
    check("the sheet has the focus, and keeps it", took && (await held()), [took, await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 160))]);
    for (let i = 0; i < 12; i++) await p.keyboard.press("Tab");
    check("...twelve tabs on, still inside", await p.evaluate(() => !!document.activeElement?.closest(".w2-sheet")));
    await look(p, "note-ask", w);
    await p.keyboard.press("Escape");
    check("Escape closes the sheet", (await sheet(p).count()) === 0);
    await home();
    const people: [string, string, RegExp][] = [
      ["Priya", "person-known", /^Connect with Priya first\.$/],
      ["Theo", "person-new", /^Meet Theo before you ask\.$/],
      ["Olga", "person-quiet", /^Catch up with Olga first\.$/],
      ["Marcus", "person-moved", /^Say congrats to Marcus first\.$/],
      ["Noor", "person-contact", /^Noor works at Fernhill Data\.$/],
      ["Gus", "person-contact-fractional", /^Say hello to Gus first\.$/],
      ["Ravi", "person-requested", /^Ravi has your request\.$/],
    ];
    for (const [q, name, head] of people) {
      await find(q);
      await p.locator(".w2-hits button").first().click();
      await ready(p, "person");
      check(`${name}: its headline`, head.test(await h1(p)), await h1(p));
      const frac = name === "person-contact-fractional";
      check(`${name}: ${frac ? "Invite to Merlin is offered" : "no invite, only fractionals outside Merlin get one"}`, (await p.locator("[data-w2-invite]").count()) === (frac ? 1 : 0));
      await look(p, name, w);
      if (name === "person-requested") {
        check("requested: the picture, and one next step meanwhile through someone else", (await p.locator(".w2-fan").count()) === 1 && (await p.locator(".w2-next .w2-card").count()) === 1 && !/Ravi/.test(await p.locator(".w2-next .w2-card").innerText()), await p.locator("[data-w2-view]").innerText());
        await p.locator(".w2-next .w2-card > .m-btn").click();
        await sheet(p).waitFor();
        check("...and its button opens the note", true);
        await p.keyboard.press("Escape");
      }
      if (name === "person-new") {
        await p.getByRole("button", { name: "Connect with Theo" }).click();
        const text = await sheet(p).locator("textarea").inputValue();
        check("the first note to someone new offers, and asks for nothing", /introduce you/i.test(text) && !/introduc\w* me/i.test(text), text);
        await look(p, "note-connect-new", w);
        await p.keyboard.press("Escape");
      }
      if (name === "person-contact") {
        await p.locator("[data-w2-view=person] .w2-wide").first().click();
        await sheet(p).waitFor();
        const t = await sheet(p).innerText();
        check("RN_SEND off: open Gmail or copy, and no button to send from Merlin", /Open in Gmail/.test(t) && /Copy note/.test(t) && !/Send email|Approve/.test(t), t);
        await look(p, "note-own-mail", w);
        await sheet(p).getByRole("button", { name: "Copy note" }).click();
        await p.locator("[data-sent-yes]").waitFor();
        await look(p, "note-did-it-go", w);
        await p.locator("[data-sent-notyet]").click();
        await p.keyboard.press("Escape");
      }
      if (frac) {
        await p.locator("[data-w2-invite]").click();
        await sleep(800);
        // Until 2026-12-25 the note carried the member's own sign-in link: whoever got the invite could open the member's account.
        const code = ((await (await fetch(`${main.url}/api/table`, { headers: { cookie: `rn_table=${X.TOK("jo")}` } })).json()) as { me?: { inviteCode?: string } }).me?.inviteCode;
        const link = (await sheet(p).locator(".w2-link").innerText()).trim();
        const goes = await sheet(p).locator("a[href]").evaluateAll((l) => l.map((a) => decodeURIComponent((a as HTMLAnchorElement).href)));
        check("the invite carries the member's invite link, in the note and in the email it opens", !!code && link === `${main.url}/?ref=${code}` && goes.length === 2 && goes.every((h) => h.includes(link)), [code, link, goes]);
        check("...and never the link that signs in as them", !/[?&]k=/.test([link, ...goes].join(" ")) && !(await p.content()).includes(X.TOK("jo")), link);
        await look(p, "note-invite", w);
        await p.keyboard.press("Escape");
      }
      await sheet(p).waitFor({ state: "detached" });
      await home();
    }
    const cos: [string, string, RegExp][] = [
      ["halcyon", "company-peer-there-now", /^Dana works with Halcyon Freight now\. Catch up first\.$/],
      ["juniper grid", "company-decider-known", /^Uma decides at Juniper Grid\.$/],
      ["brightline", "company-no-way", /^Meet Theo, your best way into Brightline\.$/],
      ["lumen works", "company-one-way", /Lumen Works/],
    ];
    for (const [q, name, head] of cos) {
      await find(q);
      await p.locator(".w2-hits button").last().click();
      await ready(p, "co");
      check(`${name}: its headline`, head.test(await h1(p)), await h1(p));
      await look(p, name, w);
      if (name === "company-decider-known") {
        const go = p.locator(".w2-ppl li > .m-btn", { hasText: "Uma" });
        const said = await go.innerText();
        await go.click();
        await sheet(p).locator("textarea").first().waitFor();
        const head = await sheet(p).innerText();
        check("someone not on Merlin who decides: a note from the member's own email, never Message or Connect", /^(Write to|Email) Uma$/.test(said) && head.startsWith("A note to Uma") && !(await sheet(p).locator("[data-w2-send=merlin]").count()), [said, head.slice(0, 300)]);
        await p.keyboard.press("Escape");
      }
      await home();
    }
    const odd = `Zzyx Unknownmade ${w}`;
    await find(odd);
    await look(p, "search-nobody", w);
    await p.locator(".w2-hits button").last().click();
    await ready(p, "nobody");
    check("an unknown company: nobody yet, with Watch", (await h1(p)) === `Nobody you know works at ${odd} yet.`, await h1(p));
    await look(p, "company-unknown", w);
    await p.getByRole("button", { name: `Watch ${odd}` }).click();
    await p.locator("[data-w2-watch=on]").waitFor();
    check("Watch adds the company and watches it", true);
    await look(p, "company-unknown-watched", w);
    await home();

    /* the lists */
    for (const k of ["wait", "keep", "find", "meet"]) {
      const r = p.locator(`[data-w2-row=${k}]`);
      if (!(await r.count())) {
        check(`row ${k} is there`, false);
        continue;
      }
      await r.click();
      await ready(p, "list");
      await look(p, `list-${k}`, w);
      await home();
    }

    /* the map */
    await p.getByRole("button", { name: "Map", exact: true }).click();
    await p.locator(".w2-map-d").waitFor();
    await sleep(300);
    const hit = await p.evaluate(() => {
      const r = [...document.querySelectorAll(".w2-map-d .w2-node i")].map((e) => e.getBoundingClientRect());
      let n = 0;
      for (let a = 0; a < r.length; a++) for (let b = a + 1; b < r.length; b++) if (Math.min(r[a].right, r[b].right) - Math.max(r[a].left, r[b].left) > 6 && Math.min(r[a].bottom, r[b].bottom) - Math.max(r[a].top, r[b].top) > 6) n++;
      return n;
    });
    check("map: no face or logo sits on another", hit === 0, hit);
    if (w === 1280) {
      const low = await p.evaluate(() => (scrollTo(0, 0), Math.max(...[...document.querySelectorAll(".w2-map-k .m-btn, .w2-map-d .w2-node")].map((e) => e.getBoundingClientRect().bottom))) / innerHeight);
      check("map: all of it and its buttons on one screen", low <= 1, low);
    }
    const key = await p.locator(".w2-map-k > *").evaluateAll((els) => els.map((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const b = e.getBoundingClientRect();
      const t = r.getBoundingClientRect();
      return { text: (e as HTMLElement).innerText, tall: b.height, air: Math.min(t.left - b.left, b.right - t.right), wrap: getComputedStyle(e).whiteSpace };
    }));
    check("map: each count reads on one line, clear of its pill's edges", key.length >= 2 && key.every((x) => x.air >= 8 && x.tall < 48 && x.wrap === "nowrap"), key);
    const cut = await p.locator(".w2-map-d em, .w2-map-d strong").evaluateAll((els) => els.filter((e) => /…|\.\.\./.test(e.textContent ?? "") || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2).map((e) => e.textContent));
    // A word broken over two lines is cut too, though all its letters show.
    const broken = await p.locator(".w2-map-d em").evaluateAll((els) => els.flatMap((e) => {
      const t = e.firstChild as Text;
      return [...t.data.matchAll(/\S+/g)].filter((m) => {
        const r = document.createRange();
        r.setStart(t, m.index);
        r.setEnd(t, m.index + m[0].length);
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1;
      }).map((m) => m[0]);
    }));
    check("map: names in whole words, none cut", !cut.length && !broken.length, [cut, broken]);
    await look(p, "map", w);
    const meet = p.getByRole("button", { name: "Show people to meet" });
    if (await meet.count()) {
      await meet.click();
      await look(p, "map-meet", w);
    }
    // Priya only knows Otis at Wrenfield: a dashed last line here, and the whole way on the company's page.
    const lines = await p.locator(".w2-map-d line").evaluateAll((els) => els.map((e) => ({ k: e.getAttribute("class") ?? "", dash: getComputedStyle(e).strokeDasharray })));
    check("map: who only knows someone there has a dashed last line, every other company line is solid", lines.some((l) => /far/.test(l.k)) && lines.every((l) => (l.dash !== "none") === /far|first/.test(l.k)) && (await p.locator(".w2-far").innerText()).trim() === "Knows someone there", lines);
    await p.locator(".w2-map-d button.co", { hasText: "Wrenfield" }).click();
    await ready(p, "co");
    const drawn = () => p.locator(".w2-fan").evaluate((f) => {
      const box = f.getBoundingClientRect();
      const n = [...f.querySelectorAll(".w2-node")].map((e) => ({ e, r: e.getBoundingClientRect(), i: e.querySelector("i")!.getBoundingClientRect(), t: e.querySelector("em") }));
      const seg = [...f.querySelectorAll("line")].map((l) => ["x1", "x2"].map((a) => Number(l.getAttribute(a))));
      return {
        words: n.map((x) => (x.t ?? x.e.querySelector("i"))!.textContent),
        out: n.filter((x) => (x.t ?? x.e).getBoundingClientRect().left < box.left - 0.5 || (x.t ?? x.e).getBoundingClientRect().right > box.right + 0.5).length,
        cut: n.filter((x) => x.t && (x.t.scrollWidth > x.t.clientWidth + 1 || x.t.scrollHeight > x.t.clientHeight + 2)).length,
        hit: n.filter((a, k) => n.slice(k + 1).some((b) => a.r.right > b.r.left + 1 && b.r.right > a.r.left + 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1)).length,
        // Straight from Priya to the company: never.
        past: seg.filter(([a, b]) => a > 30 && a < 45 && b > 80).length,
      };
    });
    const four = await drawn();
    check("Wrenfield: You, Priya, Otis, then the company, all in whole words and clear of each other", four.words.join() === "You,Priya,Otis,Wrenfield Robotics" && !four.out && !four.cut && !four.hit && !four.past, four);
    await look(p, "company-knows", w);
    await p.getByRole("button", { name: "Back", exact: true }).click();
    await p.locator(".w2-map-d").waitFor();
    check("Back from a company opened on the map is the map again", true);
    // Bartholomew only knows someone at Pinecrest, who hides their name, and has no company of their own on the map: the tap on them is the whole way there.
    await p.locator(".w2-map-d button.person", { hasText: "Bartholomew" }).click();
    await ready(p, "co");
    const far = await drawn();
    check("map: a tap on someone with no company of their own opens the whole way", far.words.join() === "You,Bartholomew,Someone there,Pinecrest Foods", far);
    check("Pinecrest: who hides their name is 'Someone there', all four whole and clear of each other", !far.out && !far.cut && !far.hit && !far.past && !/Hana|Hidemade/.test(await p.locator("[data-w2-view]").innerText()), far);
    const long = await p.locator(".w2-ppl li > .m-btn", { hasText: "Bartholomew" }).evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const [b, t, n] = [e.getBoundingClientRect(), r.getBoundingClientRect(), e.parentElement!.querySelector("b")!];
      const words = document.createRange();
      // The longest word of the name beside it, on one line.
      words.setStart(n.firstChild!, 0);
      words.setEnd(n.firstChild!, "Bartholomew".length);
      return { text: e.textContent, air: Math.min(t.left - b.left, b.right - t.right, t.top - b.top, b.bottom - t.bottom), off: Math.abs(t.left - b.left - (b.right - t.right)), lines: words.getClientRects().length };
    });
    check("a long first name stays inside its button, centred, and whole beside it", /^(Write to|Email) Bartholomew$/.test(long.text ?? "") && long.air >= 2 && long.off < 4 && long.lines === 1, long);
    await look(p, "company-someone", w);
    await p.getByRole("button", { name: "Back", exact: true }).click();
    await p.locator(".w2-map-d").waitFor();
    await p.locator(".w2-map-d button.co").first().focus();
    await p.keyboard.press("Enter");
    await ready(p, "co");
    check("map: a company opens by keyboard", true);
    await home();
    // Merlin is told when the sheet opens and again at the tap; the first time it does not answer.
    let asked = 0;
    await p.route("**/api/paths", (r) => {
      if (r.request().postDataJSON?.()?.op !== "w2ask") return r.fallback();
      return ++asked === 1 ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Merlin didn't answer. Try again." }) }) : r.fallback();
    });
    check("Go deeper: Claude, which this member connected, and not ChatGPT", (await p.getByRole("button", { name: "Ask Claude" }).count()) === 1 && (await p.getByRole("button", { name: "Ask ChatGPT" }).count()) === 0);
    await p.getByRole("button", { name: "Ask Claude" }).click();
    check("what is asked reads as words, no tool's name", /Save them to Merlin/.test(await sheet(p).innerText()) && !/save_my_network/.test(await sheet(p).innerText()), await sheet(p).innerText());
    await p.getByRole("button", { name: "Try again" }).focus();
    await p.keyboard.press("Enter");
    const go = p.locator("[data-w2-ask=claude]");
    await go.waitFor();
    check("Try again asks once more, and the keyboard stays in the sheet, on its title", asked === 2 && (await p.evaluate(() => document.activeElement?.tagName === "H2" && !!document.activeElement.closest("[role=dialog]"))), asked);
    const said = sheet(p).getByRole("status");
    check("nothing is read out before the tap", (await said.count()) === 1 && (await said.innerText()).trim() === "");
    const href = (await go.getAttribute("href")) ?? "";
    check("Open Claude is a plain link with every word already in it", href === `https://claude.ai/new?q=${encodeURIComponent(DEEPER_PROMPT)}` && (await go.getAttribute("target")) === "_blank" && (await go.innerText()).trim() === "Open Claude", href);
    await look(p, "claude-ask", w);
    // A browser that lets nothing be copied (a phone, once the new tab has the screen): the words arrive all the same, and no error shows.
    await p.context().route(/claude\.ai/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "ok" }));
    await p.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("not focused")) }, configurable: true });
      document.execCommand = () => false;
    });
    const [tab] = await Promise.all([p.context().waitForEvent("page"), go.click()]);
    check("the new tab has the words with copying refused", new URL(tab.url()).searchParams.get("q") === DEEPER_PROMPT, tab.url());
    check("the tap tells Merlin again, so a sheet left open for days still waits for what comes back", asked === 3, asked);
    check("what is next is read out", (await said.innerText()).trim() === "Now press send in Claude.");
    check("Merlin shows no error and says what is next", /Now press send in Claude\./.test(await sheet(p).innerText()) && !/didn't/.test(await p.locator("body").innerText()), await sheet(p).innerText());
    await look(p, "claude-asked", w);
    await p.context().close();
  }
  /* what an audit of real companies found */
  console.log("\nThe audit's rules");
  for (const w of sizes) {
    const p = await open(main, X.AUDIT, w);
    await ready(p);
    const text = () => p.locator("[data-w2-view]").innerText();
    check("home: nobody with an unanswered invite, and no page heading, is on it", !/Ruth|Theo|Tool Catalog/.test((await text()).split("More ways to look")[0]), await text());
    check("home: ways in that hold a connection never in touch are not called the warmest, and a hello is not an ask", /Start with these people/.test(await text()) && !/warmest|You asked Noor/i.test(await text()), await text());
    await look(p, "audit-home", w);
    const { find, home } = finder(p);
    await find("Tool Catalog");
    check("a page heading saved as a person is not found", (await p.locator(".w2-hits button").count()) === 1 && /^See who you know at Tool Catalog\b/.test((await p.locator(".w2-hits button b, .w2-hits button").first().innerText()).trim()), await p.locator(".w2-hits").innerText());
    await home();
    await find("halcyon");
    await p.locator(".w2-hits button").last().click();
    await ready(p, "co");
    check("Halcyon: Dana is the way in, and Ruth, only invited, is not", (await h1(p)) === "Dana works with Halcyon Freight now. Catch up first." && (await p.locator(".w2-ppl li").allInnerTexts()).every((x) => /Dana/.test(x)), await text());
    await look(p, "audit-invited", w);
    await home();
    await find("juniper grid");
    await p.locator(".w2-hits button").last().click();
    await ready(p, "co");
    check("Juniper: Dana's past seat is the member's own path, held a seat there", /held a seat there/i.test(await text()) && !/works there/i.test(await text()), await text());
    await look(p, "audit-held-a-seat", w);
    await home();
    await find("saltmarsh");
    await p.locator(".w2-hits button").last().click();
    await ready(p, "co");
    const veraRow = p.locator(".w2-ppl li", { hasText: "Vera" });
    check("Saltmarsh: the COO decides at a small company, and Vera's seat with no dates is past and asked for nothing", /^Cory decides at Saltmarsh Labs/.test(await h1(p)) && /held a seat there/i.test(await veraRow.innerText()) && !/\bnow\b/i.test(await veraRow.innerText()) && /Catch up|Say hello/.test(await veraRow.locator(".m-btn").innerText()), await text());
    await look(p, "audit-coo-and-undated", w);
    await home();
    await p.getByRole("button", { name: "Map", exact: true }).click();
    await p.locator(".w2-map-d").waitFor();
    await sleep(500);
    check("map: Vera, the second way into Saltmarsh, is drawn there too, with a solid line", (await p.locator(".w2-map-d button.person", { hasText: "Vera" }).count()) === 1 && (await p.locator(".w2-map-d button.person", { hasText: "Cory" }).count()) === 1 && (await p.locator(".w2-map-d line.far").count()) === 0);
    await look(p, "audit-map", w);
    await p.getByRole("button", { name: "List", exact: true }).click();
    if (w === 390) {
      await find("fernhill");
      await p.locator(".w2-hits button").last().click();
      await ready(p, "co");
      check("never in touch, on the company's page: the year they connected, Say hello, and no note offered to a page heading saved as who decides", !/who decides/i.test(await text()) && /Connected since 2023/.test(await text()) && (await p.getByRole("button", { name: "Say hello" }).count()) === 1 && !/you know|warm/i.test((await text()).replace(/Warm Paths/g, "")), await text());
      await look(p, "audit-never-in-touch-company", w);
      await home();
    }
    await find("Noor");
    await p.locator(".w2-hits button").first().click();
    await ready(p, "person");
    if (w === 390) {
      check("never in touch: greeted first, and not called known", /^Say hello to Noor first\.$|^Noor works at Fernhill Data\.$/.test(await h1(p)) && (await p.locator(".w2-wide").first().innerText()).trim() === "Say hello" && !/you know/i.test(await text()), await text());
      await look(p, "audit-never-in-touch", w);
      await p.locator("[data-w2-view=person] .w2-wide").first().click();
      await sheet(p).waitFor();
      const t = `${await sheet(p).innerText()} ${await sheet(p).locator("textarea").inputValue()}`;
      check("...the note says hello and asks for nothing", /Say hello to Noor/.test(t) && !/introduc|right person/i.test(t), t);
      await p.locator("[data-w2-send=copy]").click();
      await p.locator("[data-sent-yes]").click();
      await sleep(1500);
      await p.keyboard.press("Escape");
      const done = p.getByRole("button", { name: "Back to Warm Paths" });
      if (await done.count()) await done.click();
      await home();
      await find("Noor");
      await p.locator(".w2-hits button").first().click();
      await ready(p, "person");
    }
    check("a note sent: their page says so and offers the follow-up, never a first note", /^You wrote to Noor/.test(await h1(p)) && (await p.getByRole("button", { name: "Follow up with Noor" }).count()) === 1 && !/say hello/i.test(await text()), await text());
    await look(p, "audit-wrote", w);
    await p.getByRole("button", { name: "Follow up with Noor" }).click();
    await p.locator("[role=dialog]").waitFor();
    check("...and its button opens the follow-up, which asks for no introduction", /Noor/.test(await p.locator("[role=dialog]").innerText()) && !/introduc|my ask/i.test(`${await p.locator("[role=dialog]").innerText()} ${(await p.locator("[role=dialog] textarea").evaluateAll((x) => x.map((e) => (e as HTMLTextAreaElement).value))).join(" ")}`), await p.locator("[role=dialog]").innerText());
    await sleep(600);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `audit-follow-up-${w}.png`) });
    await p.keyboard.press("Escape");
    await home();
    await find("fernhill");
    await p.locator(".w2-hits button").last().click();
    await ready(p, "co");
    check("...and so does the company's page", (await p.locator("[data-w2-step=follow], .w2-still, .w2-done", { hasText: /Sent|Follow up/ }).count()) + Number(/\nSent\n/.test(await text())) >= 1 && !/say hello/i.test(await text()), await text());
    await look(p, "audit-wrote-company", w);
    await p.context().close();
  }
  main.stop();

  /* Gmail on without permission yet */
  console.log("\nGmail on");
  const held = await serve(1, { RN_WARM2: "1", RN_SEND: "1" }, (s) => {
    (s.connector as { grants: unknown[] }).grants = [grant("jo", "Claude"), grant("go", "ChatGPT")];
  });
  for (const k of ["jo", "go"]) await post(held, k, { op: "import", csv: X.LINKEDIN });
  for (const w of sizes) {
    const q = await open(held, "go", w);
    await ready(q);
    check("Go deeper: ChatGPT for the member who connected ChatGPT", (await q.getByRole("button", { name: "Ask ChatGPT" }).count()) === 1);
    await q.getByRole("button", { name: "Ask ChatGPT" }).click();
    await look(q, "chatgpt-ask", w);
    await q.context().close();
    const p = await open(held, "jo", w);
    await ready(p);
    const { find } = finder(p);
    await find("Noor");
    await p.locator(".w2-hits button").first().click();
    await ready(p, "person");
    await p.locator("[data-w2-view=person] .w2-wide").first().click();
    await sheet(p).locator(".sd-approve").waitFor();
    check("RN_SEND on: the note goes from their Gmail in one tap", (await sheet(p).locator(".sd-approve").innerText()).trim() === "Approve and send", await sheet(p).innerText());
    check("the first time: one permission, in plain words, in the note itself, with the ways to send it themselves", /Merlin sends this from your Gmail when you approve it\. Google asks you once\./.test(await sheet(p).innerText()) && /Copy note/.test((await sheet(p).textContent()) ?? ""), await sheet(p).innerText());
    await look(p, "note-gmail", w);
    await p.context().close();
  }
  held.stop();

  /* the people their Claude or ChatGPT found: added on a server of its own at each width, since adding them ends it */
  console.log("\nThe people Claude or ChatGPT found");
  // Ten people: four companies they get the member into, and two where someone they know is already.
  const TEN = [["Renee Oduya", "br", "client"], ["Marcus Bell", "br", "client"], ["Dana Whitfield", "x12", "client"], ["Theo Grantham", "ma", "former client"], ["Colin Hartmere", "ma", "prospect"], ["Priya Vossel", "x13", "referral partner"], ["Ines Farrowby", "x13", "introduced you before"], ["Hugo Palmerly", "ha", "peer"], ["Nadia Florens", "ha", "client"], ["Tomas Reedham", "ju", "former client"]];
  // More than fills the usual map: twelve companies hiring now where the member met someone, and two (x12, x13) where they know nobody yet.
  const CROWD = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field", "Kestrel Bio", "Larkfield Energy", "Millbrook AI", "Norwood Dental", "Pinecrest Labs", "Ashgrove Systems", "Fenwick Robotics", "Oakhurst Payments"];
  const CROWDERS = ["Leah Novakel", "Maya Chenowell", "Silas Wexcombe", "June Ashmere", "Wren Tolliver", "Owen Blakemoor", "Greta Lindmoor"];
  const crowd = (net: Record<string, unknown>, seed: Record<string, unknown>) => {
    const cos = (net.cal as { companies: Record<string, unknown> }).companies;
    CROWD.forEach((name, k) => {
      const [id, who, last] = [`c_x${k}`, CROWDERS[k % 7], X.ago(5 + k).slice(0, 10)];
      (seed.companies as unknown[]).push({ id, fields: { name, website: `x${k}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } });
      (seed.engagements as unknown[]).push({ id: `e_x${k}`, companyId: id, fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", type: "Fractional" } });
      if (k < 12) cos[id] = { domain: `x${k}.example`, meetings: 5, last, people: [{ key: `w${k}@x${k}.example`, email: `w${k}@x${k}.example`, name: who, title: "COO", meetings: 5, both: true, first: X.ago(300).slice(0, 10), last, src: ["calendar"] }] };
    });
  };
  const FORTY = Array.from({ length: 40 }, (_, k) => `${["Ada", "Ben", "Cora", "Dev", "Elsa", "Finn", "Gita", "Hal"][k % 8]} ${["Ashmere", "Brindle", "Corwick", "Dunley", "Elmsey"][Math.floor(k / 8)]}made`);
  const waits = (list: [string, string, string][], by?: string) => {
    const companies: Record<string, { people: unknown[] }> = {};
    for (const [name, co, rel] of list) (companies[`c_${co}`] ??= { people: [] }).people.push({ key: `n:${name.toLowerCase()}`, name, title: "COO", src: ["claude"], emails: 9, both: true, rel, last: X.ago(100).slice(0, 10) });
    return { at: X.ago(1), companies, saves: [], ...(by ? { by } : {}) };
  };
  /** A line of the old screens, or a word the owner ruled out of these ones. */
  const OLD = /\bkeep|\bkept|\bcheck\b|warm paths?/i;
  for (const [i, w] of sizes.entries()) {
    const srv = await serve(20 + i, { RN_WARM2: "1" }, (s, seed) => {
      const net = s.network as Record<string, Record<string, unknown>>;
      crowd(net.mem_jo, seed);
      Object.assign(s.unlocks as object, Object.fromEntries(CROWD.map((_, k) => [`c_x${k}.identity`, ["mem_jo"]])));
      for (const k of ["jo", "go"]) net[`mem_${k}`].asked = X.ago(0);
      (s.connector as { grants: unknown[] }).grants = [grant("jo", "Claude"), grant("go", "ChatGPT"), grant("none", "Claude")];
      net.mem_li = { waiting: waits(FORTY.map((n, k) => [n, ["br", "wr", "ma", "ti", "pi"][k % 5], "peer"]), "chatgpt") };
      net.mem_csv = { waiting: waits([["Renee Oduya", "br", "client"]], "claude") };
      net.mem_none = { waiting: waits([["Renee Oduya", "br", "client"], ["Marcus Bell", "wr", "client"]], "claude"), asked: X.ago(0) };
      net.mem_out.waiting = waits([["Colin Hartmere", "ha", "client"], ["Greta Lindmoor", "ha", "other"]]);
      net.mem_free = { waiting: waits([["Sly Marchbell", "lo", "client"], ["Wren Tolliver", "wr", "client"]], "claude") };
    });
    for (const k of ["jo", "go", "li"]) await post(srv, k, { op: "import", csv: X.LINKEDIN });
    const save = (k: string, entries: string[][]) =>
      fetch(`${srv.url}/api/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer at-${k}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "save_my_network", arguments: { entries: entries.map(([person_name, co, relationship]) => ({ company: `${co}.example`, person_name, person_title: "COO", emails: 9, last_contact: X.ago(100).slice(0, 10), both_ways: true, relationship })) } } }),
      }).then((r) => r.text());
    const saved = await save("jo", TEN);
    check("the member's own Claude saves, and is told the people wait", /Nothing is saved yet/.test(saved) && !/"isError":true/.test(saved), saved.slice(0, 500));
    const card = async (k: string) => {
      const p = await open(srv, k, w);
      await ready(p);
      return { p, words: await p.locator("[data-w2-found]").innerText() };
    };
    const review = async (p: Page) => {
      await p.getByRole("button", { name: "See who they are" }).click();
      await p.locator("[data-w2-person]").first().waitFor();
    };
    const say = async (p: Page) => (await sheet(p).innerText()).replace(/\n+/g, "\n");
    const btn = (p: Page) => p.locator(".w2-stick .m-btn").innerText();
    /** The map after "Explore network": what stands out, what stands back, and whether the member is looking at it. */
    const mapOf = async (p: Page) => {
      await p.locator(".w2-map").waitFor();
      await sheet(p).waitFor({ state: "detached" });
      await p.waitForFunction(() => document.activeElement?.classList.contains("w2-map"));
      return p.evaluate(() => {
        const el = document.querySelector<HTMLElement>(".w2-map")!;
        const all = [...el.querySelectorAll<HTMLElement>("button.w2-node")];
        const say = (e: HTMLElement) => e.innerText.trim().split("\n").pop()!;
        const of = (kind: string, dim: boolean) => all.filter((e) => e.classList.contains(kind) && e.classList.contains("dim") === dim).map(say);
        const box = el.querySelector(".w2-map-d")!.getBoundingClientRect();
        const h = document.querySelector("[data-w2-view] h1")!.getBoundingClientRect();
        return { lit: el.dataset.w2Lit ?? null, people: of("person", false), cos: of("co", false), backPeople: of("person", true), backCos: of("co", true), pressed: el.querySelectorAll("[aria-pressed=true]").length, inView: h.top >= 56 && h.bottom < box.top && (innerWidth >= 1000 ? box.bottom <= innerHeight : innerHeight - 76 - box.top >= 300), top: Math.round(box.top), bottom: Math.round(box.bottom), more: ((a, b) => (a && b ? Math.round(a.left + a.right - b.left - b.right) / 2 : 0))(((m) => m && ((r) => (r.selectNodeContents(m), r.getBoundingClientRect()))(document.createRange()))(el.querySelector(".w2-more")), el.querySelector(".w2-map-k")!.getBoundingClientRect()), line: document.querySelector("[data-w2-view] .lt-line")?.textContent ?? null, text: el.innerText };
      });
    };
    /** Every case opens the same way: the headline and the map share the first screen, no line shows through a name, and the last line is centered under the buttons. */
    const opensWell = async (p: Page, m: Awaited<ReturnType<typeof mapOf>>, what: string) => {
      check(`${what}: the headline and the map are on the first screen`, m.inView, [m.top, m.bottom]);
      check(`${what}: what is left is centered under the buttons`, Math.abs(m.more) <= 8, m.more);
      // The lines turned pure red and the words left as they are: no red may be left between the letters.
      const tag = await p.addStyleTag({ content: ".w2-map-d line{stroke:#f00!important;opacity:1!important}.w2-map .w2-node i{opacity:0!important}" });
      const png = (await p.locator(".w2-map-d").screenshot()).toString("base64");
      await tag.evaluate((e) => (e as Element).remove());
      const through = await p.evaluate(async (src) => {
        const map = document.querySelector(".w2-map-d")!;
        const o = map.getBoundingClientRect();
        const img = new Image();
        img.src = `data:image/png;base64,${src}`;
        await img.decode();
        const cv = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
        const g = cv.getContext("2d")!;
        g.drawImage(img, 0, 0);
        const k = img.width / o.width;
        const bad: string[] = [];
        for (const e of map.querySelectorAll<HTMLElement>("button.w2-node em")) {
          const r = document.createRange();
          r.selectNodeContents(e);
          const rows = [...r.getClientRects()].filter((b) => b.width >= 4);
          for (const [n, b] of rows.entries()) {
            // Down to the next line of the same name, so nothing shows between two lines either.
            const [top, bottom] = [b.top + (n ? 0 : 4), b.bottom - (n < rows.length - 1 ? 0 : 4)];
            const px = g.getImageData((b.left + 2 - o.left) * k, (top - o.top) * k, (b.width - 4) * k, Math.max(1, (bottom - top) * k)).data;
            let red = 0;
            for (let i = 0; i < px.length; i += 4) if (px[i] > 180 && px[i + 1] < 120 && px[i + 2] < 120) red++;
            // A few at a rounded corner are no line: one across a name leaves dozens.
            if (red > 10) bad.push(`${e.innerText.replace(/\n/g, " ")} ${red}`);
          }
        }
        return bad;
      }, png);
      check(`${what}: no line runs through a name`, !through.length, through);
      // The picture above scrolled the phone's page. Back returns to where it was left, so it is left at its top.
      await p.evaluate(() => { for (let e: HTMLElement | null = document.querySelector(".w2-map"); e; e = e.parentElement) e.scrollTop = 0; });
    };
    /** The main button is whole on the screen, whatever the list is scrolled to. */
    const seen = (p: Page) => p.locator(".w2-stick .m-btn").evaluate((e) => ((r) => r.top >= 0 && r.bottom <= innerHeight && !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".w2-stick"))(e.getBoundingClientRect()));

    /* ten, by Claude */
    const { p, words } = await card("jo");
    check("the card: New people, five faces, Claude named, one button and no other line", words.replace(/\n+/g, "|") === "New people|Claude found 10 people you know.|See who they are" && (await p.locator("[data-w2-found] .w2-faces > *").count()) === 5, words);
    check("...and no other ask shows beside it", (await p.locator("[data-w2-src], [data-w2-deeper]").count()) === 0);
    await p.locator("[data-w2-found]").scrollIntoViewIfNeeded();
    await look(p, "found-card", w);
    await review(p);
    const s0 = await say(p);
    check("the sheet: what it is, what to do, and who", /^10 people Claude found\nClose\nSee who they can intro you to\.\nRemove anyone you don't know\./.test(s0) && (await btn(p)) === "Explore network" && !OLD.test(s0), s0);
    check("...each with their company and how they know each other", ["Client", "Past client", "Talked about work", "Sends you work"].every((x) => s0.includes(x)) && s0.includes("Brightline"), s0);
    check("...and the button is in view", await seen(p));
    await look(p, "found-sheet", w);
    await p.getByRole("button", { name: "See 4 more" }).click();
    await p.locator("[data-w2-person]").nth(9).waitFor();
    check("See more: everyone, with the first of them ready for the keyboard", (await p.locator("[data-w2-person]").count()) === 10 && (await p.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === `Remove ${await p.locator("[data-w2-person]").nth(6).locator("b").innerText()}`);
    check("...every label the owner chose", /Peer/.test(await say(p)) && /Introduced you before/.test(await say(p)));
    const row = p.locator("[data-w2-person]", { hasText: "Marcus Bell" });
    await row.getByRole("button", { name: "Remove Marcus Bell" }).click();
    await row.getByRole("button", { name: "Put back Marcus Bell" }).waitFor();
    check("Remove: the row stays, faded, and the button says the same", (await p.locator("[data-w2-person].out").count()) === 1 && (await btn(p)) === "Explore network");
    await look(p, "found-removed", w);
    await row.getByRole("button", { name: "Put back Marcus Bell" }).click();
    await row.getByRole("button", { name: "Remove Marcus Bell" }).waitFor();
    check("Put back: they are in again", (await p.locator("[data-w2-person].out").count()) === 0 && (await btn(p)) === "Explore network");
    check("Remove is big enough for a thumb", (await row.locator(".w2-rm").boundingBox())!.height >= 44 && (await row.locator(".w2-rm").boundingBox())!.width >= 44);
    // Held back until the button has been looked at, and tapped twice.
    let sent = 0;
    let letGo = () => {};
    const held = new Promise<void>((r) => (letGo = r));
    await p.route("**/api/**", async (r) => {
      if (!(r.request().postData() ?? "").includes('"w2keep"')) return r.fallback();
      sent++;
      await held;
      return r.fallback();
    });
    await p.locator(".w2-stick .m-btn").evaluate((b) => ((b as HTMLButtonElement).click(), (b as HTMLButtonElement).click()));
    await p.locator(".w2-stick .m-btn[aria-busy=true]").waitFor();
    check("while it saves: the button says it is working, and two taps are one", (await btn(p)) === "Opening your network" && (await p.locator(".w2-stick .m-btn").isDisabled()) && sent === 1, { sent, says: await btn(p) });
    letGo();
    const m1 = await mapOf(p);
    check("Explore network: the sheet is gone, the page is their map, in view, with the focus on it", m1.inView && (await p.locator("[data-w2-added], [data-w2-found]").count()) === 0 && (await p.getByRole("button", { name: "Map", exact: true }).getAttribute("aria-pressed")) === "true", m1);
    check("...the headline is the true number, before and after, and nothing under it", (await h1(p)) === "You can reach 4 more companies." && m1.line === null, [await h1(p), m1.line]);
    check("...all ten and the four companies are on it, though others would fill it", m1.people.length === 10 && TEN.every(([n]) => m1.people.includes(n.split(" ")[0])) && m1.cos.length === 4 && ["Brightline", "Mapleton", "Fenwick", "Oakhurst"].every((x) => m1.cos.some((c) => c.startsWith(x))) && m1.lit === "4", m1);
    check("...and the rest stand back, no filter pressed", ["Halcyon", "Juniper"].every((x) => m1.backCos.some((c) => c.startsWith(x))) && !m1.backPeople.length && m1.pressed === 0, m1);
    check("...nothing on it in our words", !OLD.test(m1.text.replace("Keep warm", "")) && !/added/.test(m1.text), m1.text);
    await firstScreen(p, "found-map", w);
    await opensWell(p, m1, "4 new companies");
    await look(p, "found-map", w);
    await p.locator(".w2-map button.co:not(.dim)", { hasText: "Brightline" }).click();
    await ready(p, "co");
    check("a company on it opens its page, with who to ask", /Brightline/.test(await p.locator("[data-w2-view=co]").innerText()) && /Renee|Marcus/.test(await p.locator("[data-w2-view=co]").innerText()) && (await p.locator("[data-w2-view=co] .m-btn-primary").count()) >= 1);
    await p.locator(".w2-back button").click();
    const m2 = await mapOf(p);
    check("...Back is this map again, still showing the new ones", m2.inView && m2.lit === "4" && m2.people.length === 10 && (await h1(p)) === "You can reach 4 more companies.", m2);
    await p.locator(".w2-map button.person:not(.dim)", { hasText: "Renee" }).click();
    await ready(p, "person");
    check("...a person opens theirs", /Renee/.test(await h1(p)), await h1(p));
    await p.locator(".w2-back button").click();
    await mapOf(p);
    const go1 = p.locator(".w2-map-k button.go");
    await go1.click();
    const m3 = await p.evaluate(() => [...document.querySelectorAll(".w2-map button.co.go")].filter((e) => e.classList.contains("dim")).length);
    check("one tap on a filter: the filter works as usual, on everyone", m3 === 0 && (await go1.getAttribute("aria-pressed")) === "true" && (await p.locator("[data-w2-lit]").count()) === 0, m3);
    await go1.click();
    check("...and off again nothing stands back", (await p.locator(".w2-map .dim").count()) === 0);
    check("...the headline stays", (await h1(p)) === "You can reach 4 more companies.");
    // Left further down: Back is there, not at the top.
    const down = () => p.evaluate(() => { let y = 0; for (let e: HTMLElement | null = document.querySelector(".w2-map"); e; e = e.parentElement) y += e.scrollTop; return Math.round(y); });
    await p.evaluate(() => { for (let e: HTMLElement | null = document.querySelector(".w2-map"); e; e = e.parentElement) e.scrollTop = 90; });
    await p.waitForTimeout(600);
    const y0 = await down();
    await p.locator(".w2-map button.co", { hasText: "Brightline" }).evaluate((e) => (e as HTMLElement).click());
    await ready(p, "co");
    await p.goBack();
    await mapOf(p);
    await p.waitForTimeout(900);
    const y1 = await down();
    check("...the browser's Back is the map where they left it", y0 > 0 && Math.abs(y1 - y0) <= 6, [y0, y1]);
    await p.getByRole("button", { name: "List", exact: true }).click();
    await p.locator(".w2-map").waitFor({ state: "detached" });
    check("...List keeps the headline", (await h1(p)) === "You can reach 4 more companies.", await h1(p));
    if (!(await p.locator('[data-nav="warm"]:visible').count())) await p.locator('[data-nav="more"]:visible').click();
    await p.locator('[data-nav="warm"]:visible').first().click();
    await p.waitForFunction(() => !/You can reach 4 more/.test(document.querySelector("[data-w2-view] h1")?.textContent ?? "You can reach 4 more"), null, { timeout: 8000 }).catch(() => {});
    check("...the menu's Warm Paths is the usual page", !/You can reach 4 more/.test(await h1(p)) && (await p.locator(".w2-map").count()) === 0, await h1(p));
    await p.context().close();

    /* forty, by ChatGPT */
    const f = await card("li");
    check("forty, by ChatGPT: it is named", /ChatGPT found 40 people you know\./.test(f.words), f.words);
    await review(f.p);
    check("...six show first, and the rest are one tap away", (await f.p.locator("[data-w2-person]").count()) === 6 && (await f.p.getByRole("button", { name: "See 34 more" }).count()) === 1);
    await f.p.getByRole("button", { name: "See 34 more" }).click();
    await f.p.locator("[data-w2-person]").nth(39).waitFor();
    const at: boolean[] = [];
    for (const y of [0, 0.5, 1]) {
      await sheet(f.p).evaluate((e, k) => e.scrollTo(0, (e.scrollHeight - e.clientHeight) * k), y);
      await f.p.waitForTimeout(100);
      at.push(await seen(f.p));
    }
    check("...Explore network stays in view at the top, the middle and the end", at.every(Boolean) && (await btn(f.p)) === "Explore network", at);
    const last = await f.p.evaluate(() => [...document.querySelectorAll("[data-w2-person]")].pop()!.getBoundingClientRect().bottom <= document.querySelector(".w2-stick")!.getBoundingClientRect().top + 1);
    check("...and the last person is not under it", last);
    await look(f.p, "found-forty", w);
    // The day's limit of new companies: 3 of them wait for tomorrow.
    await f.p.route("**/api/**", async (r) => {
      if (!(r.request().postData() ?? "").includes('"w2keep"')) return r.fallback();
      const got = await r.fetch();
      return r.fulfill({ response: got, json: { ...(await got.json()), left: 3 } });
    });
    await f.p.locator(".w2-stick .m-btn").click();
    const m4 = await mapOf(f.p);
    check("...forty added: as many as the map holds, the rest counted, and what waits for tomorrow said under the headline", m4.people.length === 11 && `You can reach ${m4.cos.length} more companies.` === (await h1(f.p)) && m4.line === "The other 3 can be added tomorrow." && /You can reach \d+ more companies\./.test(await h1(f.p)) && /more people/.test(m4.text), [await h1(f.p), m4]);
    await firstScreen(f.p, "found-forty-map", w);
    await opensWell(f.p, m4, "the day's limit");
    await look(f.p, "found-forty-map", w);
    await f.p.context().close();

    /* one */
    const o = await card("csv");
    check("one person: said as one", /Claude found 1 person you know\./.test(o.words), o.words);
    await review(o.p);
    check("...on the sheet too", /^1 person Claude found\n/.test(await say(o.p)) && (await btn(o.p)) === "Explore network");
    await look(o.p, "found-one", w);
    await o.p.locator(".w2-stick .m-btn").click();
    const m5 = await mapOf(o.p);
    check("...and after: a page with no list yet still opens on the map", (await h1(o.p)) === "You can reach 2 more companies." && m5.people.join() === "Renee" && m5.cos.length === 2 && m5.inView, [await h1(o.p), m5]);
    await firstScreen(o.p, "found-one-map", w);
    await opensWell(o.p, m5, "one person");
    await look(o.p, "found-one-map", w);
    await o.p.context().close();

    /* all removed */
    const z = await card("none");
    await review(z.p);
    for (const who of ["Renee Oduya", "Marcus Bell"]) await z.p.getByRole("button", { name: `Remove ${who}` }).click();
    check("all removed: the button says so and never offers the network, and both can still come back", (await btn(z.p)) === "Remove all 2" && (await z.p.locator(".w2-rm", { hasText: "Put back" }).count()) === 2);
    await look(z.p, "found-all-removed", w);
    // Their Claude saves someone else while the sheet is open: that one was never on it, so they stay.
    await save("none", [["Theo Grantham", "ma", "client"]]);
    await z.p.locator(".w2-stick .m-btn").click();
    await sheet(z.p).waitFor({ state: "detached" });
    await z.p.locator("[data-w2-found]", { hasText: "Claude found 1 person you know." }).waitFor();
    check("...someone found while the sheet was open is not dropped: the card comes back for them", true);
    await review(z.p);
    await z.p.getByRole("button", { name: "Remove Theo Grantham" }).click();
    check("...one removed: the button says one person", (await btn(z.p)) === "Remove 1 person");
    await z.p.locator(".w2-stick .m-btn").click();
    await z.p.getByText("Nobody was added.").first().waitFor();
    await sheet(z.p).waitFor({ state: "detached" });
    await z.p.locator("[data-w2-found]").waitFor({ state: "detached" });
    check("...and it ends there: the sheet and the card are gone", (await sheet(z.p).count()) === 0 && (await z.p.locator("[data-w2-found]").count()) === 0);
    await z.p.context().close();

    /* waiting from before an app was kept, and nothing new opens */
    const e = await card("out");
    check("which app is not known: nobody is guessed", /\n2 people you know\.\n/.test(e.words.replace(/\n+/g, "\n")) && !/Claude|ChatGPT/.test(e.words), e.words);
    await review(e.p);
    check("...nor on the sheet", /^2 people you know\n/.test(await say(e.p)), await say(e.p));
    await e.p.locator(".w2-stick .m-btn").click();
    const m6 = await mapOf(e.p);
    check("nothing new opened: said plainly, with no number of companies, and both are on the map where they work", (await h1(e.p)) === "2 people added." && m6.line === null && m6.people.sort().join() === "Colin,Greta" && m6.cos.join() === "Halcyon Freight", [await h1(e.p), m6]);
    await firstScreen(e.p, "found-none-map", w);
    await opensWell(e.p, m6, "no new company");
    await look(e.p, "found-none-map", w);
    await e.p.context().close();

    /* both apps */
    await save("go", [["Renee Oduya", "br", "client"]]);
    const g = await card("go");
    check("ChatGPT's own save is under its name", /ChatGPT found 1 person you know\./.test(g.words), g.words);
    await review(g.p);
    await g.p.locator(".w2-stick .m-btn").click();
    await mapOf(g.p);
    await g.p.context().close();

    /* someone at the member's own past client: no company for the map */
    await post(srv, "go", { op: "w2ask" });
    await save("go", [["Silas Wexcombe", "lu", "peer"]]);
    const y = await card("go");
    await review(y.p);
    await y.p.locator(".w2-stick .m-btn").click();
    await y.p.locator(".w2-map, [data-w2-view]").first().waitFor({ state: "detached" });
    await y.p.getByText("Silas Wexcombe").first().waitFor();
    check("nobody to draw: the list that has them opens, People at People I know, and says they are added", (await y.p.getByText("Added 1 person.").count()) > 0 && (await y.p.getByText("People I know").count()) > 0, y.p.url());
    if (SHOTS) await y.p.screenshot({ path: path.join(SHOTS, `found-people-list-${w}.png`) });
    await y.p.context().close();

    /* Free, at locked companies */
    const l = await card("free");
    await review(l.p);
    check("Free: a locked company is not named on the sheet", !/Selwick|Wrenfield/.test(await say(l.p)), await say(l.p));
    const drawn = l.p.waitForResponse((x) => /[?&]w2=map&new=/.test(x.url()));
    await l.p.locator(".w2-stick .m-btn").click();
    const m7 = await mapOf(l.p);
    // The one still locked, by the name a member on Pro sees: the words this screen must not have.
    const shut = ((await (await drawn).json()).w2.companies as { id: string; name: string | null }[]).filter((c) => !c.name);
    const asPro = await fetch(`${srv.url}/api/paths?w2=co&id=${shut[0]?.id}`, { headers: { cookie: `rn_table=${X.TOK("jo")}` } }).then((x) => x.json());
    const secret: string = asPro.w2?.co?.name ?? "";
    // Its picture comes a moment after the map.
    await l.p.locator(".w2-map button.co", { hasText: "Locked" }).locator("i svg").waitFor();
    const lock = await l.p.locator(".w2-map button.co", { hasText: "Locked" }).evaluate((e) => ((o, i) => Math.max(Math.abs(o.left + o.right - i.left - i.right), Math.abs(o.top + o.bottom - i.top - i.bottom)) / 2)(e.querySelector("i")!.getBoundingClientRect(), e.querySelector("i svg")!.getBoundingClientRect()));
    check("...its lock is in the middle of its box", lock <= 1.5, lock);
    check("...one company there is locked for them, and has a name", shut.length === 1 && secret.length > 3, [shut, secret]);
    // Someone they know at a company opens it (lib/paths/opens.ts), so those two are named here as on the page behind; the third stays locked.
    check("...and after: one still locked is on the map, counted and never named, with no line to it", (await h1(l.p)) === "You can reach 3 more companies." && m7.cos.filter((x) => x === "Locked").length === 1 && m7.cos.length === 3 && !(await l.p.locator("body").innerText()).includes(secret), [await h1(l.p), m7]);
    await firstScreen(l.p, "found-free-map", w);
    await opensWell(l.p, m7, "Free, one locked");
    await look(l.p, "found-free-map", w);
    await l.p.locator(".w2-map button.co", { hasText: "Locked" }).click();
    await ready(l.p, "co");
    check("...its page says it is locked and names nothing", !(await l.p.locator("body").innerText()).includes(secret), await h1(l.p));
    await l.p.context().close();
    srv.stop();
  }

  /* permission given: one tap sends, and only once */
  Object.assign(process.env, X.ENV);
  const { seal } = await import("../lib/google/crypto.ts");
  const granted = await serve(2, { RN_WARM2: "1", RN_SEND: "1" }, (s) => {
    s.outbox = { mem_go: { grant: { token: seal("made-up"), email: "go@ellerton.example", scopes: ["https://www.googleapis.com/auth/gmail.send"], connectedAt: X.ago(1), status: "ok" }, yes: { at: X.ago(1) }, items: [], sent: [] } };
  });
  /* permission on file from before the yes was asked for (lib/send SendView.ask): this sheet, once */
  const yes = await open(granted, "go", 390, (x) =>
    x.route(/\/api\/send(\?|$)/, async (r) => {
      if (r.request().method() !== "GET") return r.continue();
      const j = await (await r.fetch()).json();
      if (j.view) j.view.ask = true;
      await r.fulfill({ json: j });
    }),
  );
  await ready(yes);
  await yes.locator(".w2-card", { hasText: "Fernhill Data" }).locator("> .m-btn").click();
  const before = gmail.length;
  await sheet(yes).locator(".sd-approve").waitFor();
  check("permission on file but no yes yet: the note says it, before anything goes", /Merlin sends this from your Gmail when you approve it\. Google asks you once\./.test(await sheet(yes).innerText()) && gmail.length === before, await sheet(yes).innerText());
  await yes.context().close();
  for (const w of sizes) {
    const p = await open(granted, "go", w);
    await ready(p);
    const act = (co: string) => p.locator(".w2-card", { hasText: co }).locator("> .m-btn");
    if (w === 390) {
      await act("Fernhill Data").click();
      await sheet(p).locator(".sd-approve").click();
      await p.getByRole("button", { name: "Undo" }).first().waitFor();
      check("with permission: one tap, and it's on its way, with Undo", true);
      await look(p, "note-gmail-sent", w);
      await sleep(1500);
      await act("Juniper Grid").click();
      await p.locator("[data-w2-send=merlin]").click();
      await p.getByText("Dana has your message.").waitFor();
      check("a message on Merlin goes in one tap", true);
      await look(p, "note-merlin-sent", w);
      await p.getByRole("button", { name: "Back to Warm Paths" }).click();
      await sleep(1500);
    }
    // An email can be taken back for 30 seconds: its card says Asked once it went.
    if (w === 390) await p.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".w2-card .w2-still")].filter((e) => /Asked/.test(e.innerText)).length === 2, null, { timeout: 60_000 }).catch(() => {});
    check("both cards read Asked", (await p.locator(".w2-card .w2-still", { hasText: "Asked" }).count()) === 2, await p.locator("[data-w2-view]").innerText());
    await look(p, "home-asked", w);
    const { find } = finder(p);
    await find("cedarrow");
    await p.locator(".w2-hits button").last().click();
    await ready(p, "co");
    await p.locator("[data-w2-way=connected] .m-btn").first().click();
    check("Dana has an open ask: waiting is suggested first", /Dana hasn't replied to you yet\./.test(await sheet(p).innerText()));
    await look(p, "note-already-asked", w);
    await p.context().close();
  }
  for (let i = 0; i < 60 && !gmail.length; i++) await sleep(1000);
  check("after the 30 seconds to undo it, one note left, to Noor and nobody else", gmail.length === 1 && /^To: .*noor@fe\.example/m.test(gmail[0] ?? ""), gmail.map((x) => x.slice(0, 200)));
  granted.stop();

  /* on Merlin, connected, and decides: a message. Connected, and in a new job: a message too. Gmail is ready to send, and gets nothing. */
  console.log("\nConnected on Merlin: messages, never an email");
  for (const [n, w] of sizes.entries()) {
    const joined = [["uma", "Uma Deckmade", "CEO"], ["marcus", "Marcus Hillmade", "COO"]] as const;
    const srv = await serve(4 + n, { RN_WARM2: "1", RN_SEND: "1" }, (s, seed) => {
      for (const [k, name, title] of joined) {
        (seed.members as unknown[]).push({ id: `mem_${k}`, name, email: `${k}@othermade.example`, title, token: X.TOK(k) });
        (s.seen as Record<string, string>)[`mem_${k}`] = X.ago(1);
        (s.profiles as Record<string, unknown>)[`mem_${k}`] = { title, onboarded: true, linkedin: `https://www.linkedin.com/in/${name.toLowerCase().replace(" ", "-")}-made` };
        (s.conversations as unknown[]).push({ id: `cv_jo_${k}`, a: "mem_jo", b: `mem_${k}`, about: { companyId: "", engagementId: "" }, kind: "partners", status: "open", createdAt: X.ago(20), readAt: {}, messages: [["mem_jo", 12, "Hello"], [`mem_${k}`, 11, "Hello back"]].map(([by, d, text], i) => ({ id: `cv_jo_${k}_${i}`, by, at: X.ago(d as number), text })) });
      }
      s.outbox = { mem_jo: { grant: { token: seal("made-up"), email: "jo@ellerton.example", scopes: ["https://www.googleapis.com/auth/gmail.send"], connectedAt: X.ago(1), status: "ok" }, items: [], sent: [] } };
    });
    // Their addresses are in Jordan's own LinkedIn file, so Merlin knows which members they are.
    await post(srv, "jo", { op: "import", csv: X.LINKEDIN.replace("uma-deckmade-made,,", "uma-deckmade-made,uma@othermade.example,").replace("marcus-hillmade-made,,", "marcus-hillmade-made,marcus@othermade.example,") });
    const kept = () => JSON.parse(readFileSync(path.join(srv.dir, "intel.json"), "utf8")) as { conversations: { id: string; messages: { by: string; text: string }[] }[]; outbox?: Record<string, { items: unknown[]; sent: unknown[] }> };
    const sentTo = (k: string) => kept().conversations.find((c) => c.id === `cv_jo_${k}`)!.messages.filter((m) => m.by === "mem_jo").length;
    const emails = () => gmail.length + (kept().outbox?.mem_jo?.items.length ?? 0) + (kept().outbox?.mem_jo?.sent.length ?? 0);
    const mail0 = emails();
    const p = await open(srv, "jo", w);
    await ready(p);
    const { find, home } = finder(p);
    const goes = async (what: string, k: string, first: string, title: string, shot: string) => {
      const s2 = sheet(p);
      check(`${what}: the Merlin message opens, with no way to send it by email`, (await s2.locator("h2").first().innerText()) === title && /^Message on Merlin/i.test(await s2.innerText()) && (await s2.locator("[data-w2-send]").evaluateAll((x) => x.map((b) => b.getAttribute("data-w2-send")).join())) === "merlin", await s2.innerText());
      await look(p, shot, w);
      const typed = await s2.locator("textarea").inputValue();
      await sleep(800);
      check(`${what}: nothing goes before the tap`, sentTo(k) === 1 && emails() === mail0, [sentTo(k), emails()]);
      await s2.locator("[data-w2-send=merlin]").click();
      await p.getByText(`${first} has your message.`).waitFor();
      for (let i = 0; i < 40 && sentTo(k) < 2; i++) await sleep(250);
      const c = kept().conversations.find((x) => x.id === `cv_jo_${k}`)!;
      check(`${what}: the tap sends one Merlin message, and no email`, sentTo(k) === 2 && c.messages.at(-1)!.text === typed.trim() && emails() === mail0, [c.messages.at(-1), emails()]);
      await p.getByRole("button", { name: "Back to Warm Paths" }).click();
      await sheet(p).waitFor({ state: "detached" });
    };
    await find("juniper grid");
    await p.locator(".w2-hits button").last().click();
    await ready(p, "co");
    const uma = p.locator(".w2-ppl li > .m-btn", { hasText: "Uma" });
    check("a connected person who decides: the button says Message", (await uma.innerText()) === "Message Uma", await p.locator("[data-w2-view]").innerText());
    await uma.click();
    await goes("Message Uma", "uma", "Uma", "Message Uma about Juniper Grid.", "note-message-decider");
    await home();
    await find("Marcus");
    await p.locator(".w2-hits button").first().click();
    await ready(p, "person");
    check("a connected person in a new job", /Connected on Merlin/.test(await p.locator("[data-w2-view]").innerText()), await p.locator("[data-w2-view]").innerText());
    await p.getByRole("button", { name: "Say congrats" }).click();
    await goes("Say congrats", "marcus", "Marcus", "Congratulate Marcus.", "note-congrats-merlin");
    await p.context().close();
    srv.stop();
  }

  /* off */
  console.log("\nOff");
  const off = await serve(3, {});
  for (const w of sizes) {
    const p = await open(off, "go", w);
    await p.locator("main h1").first().waitFor();
    await sleep(1500);
    check(`RN_WARM2 off at ${w}: today's page, none of the new one`, (await p.locator("[data-w2-view], .w2").count()) === 0);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `off-today-${w}.png`), fullPage: true });
    await p.context().close();
  }
  off.stop();
  check("no page error anywhere", !problems.length, problems.slice(0, 5));
  for (const [n, s] of Object.entries({ main, held, granted, off })) check(`${n}: no pass worked out at once on the server`, !/^COLD PASS /m.test(s.log()), /^COLD PASS .*/m.exec(s.log())?.[0]);
} catch (e) {
  failed++;
  console.error(e);
  if (SHOTS) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(SHOTS, "zz-stopped.png") }).catch(() => {});
} finally {
  await browser.close();
  for (const s of servers) s.kill();
  fake.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
