/**
 * The new Pipeline in a real browser (RN_PIPE2=1, app/post/ui3/work/pipeline/new, owner-approved Dec 24, 2026), against the
 * built app on made-up data (scripts/pipe2World.mts), at 390 and 1280. The rules and actions with no browser are
 * scripts/test-pipe2.mts; this walks the screens a member taps:
 *
 *   1  Today, word for word as approved: a reminder, "Already did it", the first notes, the old targets, each with Undo
 *   2  the board: five pills that fit, late first, "See 4 more", Find a deal, Closed and Reopen
 *   3  one deal: its page, a call set and logged, people, notes, a price, a seat, each stage, lost, removed
 *   4  Proposal asks for a price, a month and a length; skipped, the page says what is missing
 *   5  a start month that passed, alone and four together; a win from the card to its terms
 *   6  Back: one step at a time, from a sheet, a question, a deal and a company's own page
 *   7  a busy morning, 500 deals, no deals, a locked company, two tabs, and a day that is not the server's
 *   8  what was typed is there again after a tap outside, a price under $100 is asked about, and a sheet with no connection
 * On every screen: nothing wider than the page, words that fit their buttons, big taps on a phone, short cards, no "AI" and
 * no long dash.
 *
 *   npm run build && PIPE2_PORT=7741 npx tsx scripts/test-pipe2-pages.mts
 *   PIPE2_SHOTS=<dir>    a picture of each screen
 *   PIPE2_W=390          that width alone
 *   PIPE2_ONLY=1,3       those parts
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { PTOK, dayOf, monthAt, writePipeWorld, type PWho } from "./pipe2World.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.PIPE2_PORT ?? 0);
const SHOTS = process.env.PIPE2_SHOTS ?? "";
const nums = (v: string | undefined) => new Set((v ?? "").split(",").filter(Boolean).map(Number));
const ONLY = nums(process.env.PIPE2_ONLY);
const WIDTHS = nums(process.env.PIPE2_W);
const DAY = 86_400_000;
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- the words a date reads as, worked out here and not by the code under test ---------- */
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const T0 = Date.now();
const wd = (n: number) => DAYS[new Date(T0 + n * DAY).getUTCDay()];
const md = (n: number) => ((d) => `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`)(new Date(T0 + n * DAY));
const mon = (n: number) => MONTHS[Number(monthAt(T0, n).slice(5)) - 1];
/** "Monday" while it is two to six days off, else "In a week". */
const second = ((n) => (n >= 2 ? { t: "Monday", n } : { t: "In a week", n: 7 }))((8 - new Date(T0).getUTCDay()) % 7);
/** The three months a proposal can start in, as buttons. */
const NEAR = [0, 1, 2].map((n) => n + (new Date(T0).getUTCDate() > 15 ? 1 : 0));

async function main() {
  if (!PORT || !existsSync(path.join(ROOT, ".next/BUILD_ID"))) return console.log("SKIP: set PIPE2_PORT and run npm run build");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  let pw: any;
  try {
    pw = req("playwright");
  } catch {
    pw = req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
  const br = await pw.chromium.launch();
  try {
    for (const w of [390, 1280]) if (!WIDTHS.size || WIDTHS.has(w)) {
      await walk(br, `http://localhost:${PORT}`, w);
      await walk(br, `http://localhost:${PORT}`, w, true);
    }
  } finally {
    await br.close();
  }
}

/** One width: its own server on its own copy of the world, so what one does the other never sees. `off`: the switch off, and only section 9. */
async function walk(br: any, BASE: string, w: number, off = false) {
  const ph = w < 600;
  const dir = mkdtempSync(path.join(tmpdir(), "rn-pipe2-"));
  writePipeWorld(dir, T0);
  const env = { ...process.env, ...worldEnv(dir, BASE), RN_PIPE2: off ? "" : "1", TZ: "UTC", RN_PROPOSALS: "", RN_CONTRACTS_OPEN: "" } as NodeJS.ProcessEnv; // Both "Coming soon", as members have them
  for (const k of [...WORLD_UNSET, "RN_MONEY"]) delete env[k];
  let log = "";
  const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env });
  server.stdout?.on("data", (d) => (log += d));
  server.stderr?.on("data", (d) => (log += d));
  const errors: string[] = [];
  const T = (s: string) => `${w}${off ? ", switch off" : ""}: ${s}`;

  /** `doors`: Proposals and Contracts as they are once they open, in the page alone. */
  const open = async (who: PWho, o: { tz?: string; doors?: boolean } = {}) => {
    const ctx = await br.newContext({ viewport: { width: w, height: ph ? 844 : 800 }, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: o.tz ?? "UTC", ...(ph ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: PTOK[who], url: BASE }]);
    // Nothing leaves this machine.
    await ctx.route((u: URL) => !u.href.startsWith(BASE) && !/^(data|blob):/.test(u.href), (r: any) => r.abort());
    if (o.doors)
      await ctx.route(/\/api\/table(\?|$)/, async (r: any) => {
        const x = await r.fetch();
        const j = await x.json().catch(() => null);
        const mine = [j?.me, j?.view?.me, j?.today?.me].filter((m) => m?.soon);
        for (const m of mine) delete m.soon;
        return r.fulfill(mine.length ? { response: x, json: j } : { response: x });
      });
    await ctx.addInitScript("globalThis.__name = (f) => f;");
    const p = await ctx.newPage();
    p.setDefaultTimeout(15_000);
    p.on("pageerror", (e: Error) => errors.push(`${who}: ${e.message}`));
    p.on("response", (r: any) => r.status() >= 500 && errors.push(`${who}: ${r.status()} ${r.url()}`));
    return p;
  };
  const go = async (p: any, sel = "[data-tab-h]") => {
    await p.goto(`${BASE}/?p=pipeline`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await p.waitForSelector(`.pn ${sel}`, { timeout: 40_000, state: "attached" });
  };
  const line = (s: string) => s.replace(/\s+/g, " ").trim();
  /** The words of each visible one, without the two letters of a company's tile. */
  const words = async (p: any, sel: string): Promise<string[]> =>
    (
      await p.evaluate(
        (s: string) =>
          [...document.querySelectorAll<HTMLElement>(s)]
            .filter((e) => e.getClientRects().length)
            .map((e) => {
              const tile = e.querySelector<HTMLElement>(".m-logo")?.innerText.trim();
              const t = e.innerText.trim();
              return tile && t.startsWith(tile) ? t.slice(tile.length) : t;
            }),
        sel,
      )
    ).map(line);
  /** They read exactly this, soon. */
  const reads = async (p: any, sel: string, want: string[], ms = 10_000): Promise<boolean> => {
    for (const end = Date.now() + ms; ; await p.waitForTimeout(120)) {
      if (same(await words(p, sel), want)) return true;
      if (Date.now() > end) return false;
    }
  };
  const one = async (p: any, sel: string) => (await words(p, sel))[0] ?? "";
  const until = (p: any, f: (a: any) => unknown, a?: unknown, ms = 10_000): Promise<boolean> => p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false);
  /** A visible element with exactly these words (null: none). */
  const has = (p: any, sel: string, text: string, ms = 10_000) => until(p, ([s, t]: string[]) => [...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length && e.innerText.replace(/\s+/g, " ").trim() === t), [sel, text], ms);
  const gone = (p: any, sel: string, ms = 10_000) => until(p, (s: string) => ![...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length), sel, ms);
  const tap = (p: any, text: string, inside = ".pn") => p.locator(`${inside} button:visible`, { hasText: new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first().click();
  const head = (p: any) => one(p, "[data-page-h], .pn-bottom h1, [data-tab-h]");
  const h1 = (p: any, t: string) => has(p, "[data-page-h]", t);
  const sheetIs = (p: any, t: string) => has(p, ".pn-bottom h1", t);
  const toast = async (p: any): Promise<string> => ((await p.waitForSelector(".toast .toast-t", { timeout: 10_000 }).catch(() => null)) ? one(p, ".toast .toast-t") : "");
  /** The words of the toast that answers what was just done (an older one can still be up), or the last one seen. */
  const says = async (p: any, re: RegExp): Promise<string> => {
    await until(p, ([src]: string[]) => [...document.querySelectorAll<HTMLElement>(".toast .toast-t")].some((e) => new RegExp(src).test(e.innerText)), [re.source], 10_000);
    const all: string[] = await p.locator(".toast .toast-t").allInnerTexts();
    return all.find((t) => re.test(t)) ?? all.join(" | ");
  };
  /** Undo what was just done, and wait for the server's word. */
  const undo = async (p: any) => {
    const was = await one(p, ".toast .toast-t");
    await p.locator(".toast-btn", { hasText: "Undo" }).first().click();
    await until(p, (t: string) => (document.querySelector<HTMLElement>(".toast .toast-t")?.innerText ?? "") !== t, was);
    return one(p, ".toast .toast-t");
  };
  const hush = async (p: any) => {
    const x = p.locator(".toast-x");
    if (await x.count()) await x.first().click().catch(() => {});
  };
  const api = async (who: PWho, a: object) => (await fetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: `rn_table=${PTOK[who]}` }, body: JSON.stringify({ action: a }) })).json() as Promise<any>;
  const deals = async (who: PWho) => (await (await fetch(`${BASE}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${PTOK[who]}` } })).json()).entries as any[];
  const dealOf = async (who: PWho, id: string) => (await deals(who)).find((e) => e.id === id);
  /** The deal as saved, once it reads so: the page shows a change before the server has it. */
  const savedAs = async (who: PWho, id: string, is: (d: any) => boolean): Promise<boolean> => {
    for (const end = Date.now() + 5_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (is(await dealOf(who, id))) return true;
    return false;
  };
  const shot = async (p: any, name: string, full = false) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    // A long page is taken as a screen that long, so the bars at its top and bottom stay at its edges.
    const size = p.viewportSize();
    if (full) await p.setViewportSize({ width: size.width, height: Math.max(size.height, await p.evaluate(() => document.documentElement.scrollHeight)) });
    // The screen itself: no line about the tap before, nothing lit under a pointer.
    const veil = await p.addStyleTag({ content: ".toast { visibility: hidden !important; }" });
    await p.mouse.move(1, 1);
    await p.waitForTimeout(350);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
    await veil.evaluate((e: Element) => e.remove());
    if (full) await p.setViewportSize(size);
  };
  const on = (n: number, name: string) => {
    if ((ONLY.size && !ONLY.has(n)) || (off && n !== 9)) return false;
    console.log(`\n${n}. ${name}, at ${w}`);
    return true;
  };
  const cards = (p: any) =>
    p.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("section.pn-card[data-card]")]
        .filter((e) => e.getClientRects().length)
        .map((e) => ({
          key: e.dataset.card,
          lab: e.querySelector<HTMLElement>(".pn-lab")?.innerText.trim() ?? "",
          t: e.querySelector<HTMLElement>("h2")?.innerText.replace(/\s+/g, " ").trim() ?? "",
          line: e.querySelector<HTMLElement>(".pn-line")?.innerText.trim() ?? "",
          taps: [...e.querySelectorAll<HTMLElement>(".pn-taps button")].map((b) => b.innerText.trim()),
          did: e.querySelector<HTMLElement>(".pn-did")?.innerText.trim() ?? "",
        })),
    ) as Promise<{ key: string; lab: string; t: string; line: string; taps: string[]; did: string }[]>;

  /**
   * What every screen keeps: nothing wider than the page, words that fit, taps of 44 pixels on a phone, a name on every button,
   * six type sizes, one line of 12 words at most under a card's headline, no sentence twice, no long dash, no "AI", and no
   * headline or line that opens with a bare "It" or "This".
   */
  const tidy = async (p: any, where: string) => {
    // A panel or a sheet that is still sliding in is measured once it is there.
    await p.evaluate(() => Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]));
    const bad = (await p.evaluate((phone: boolean) => {
      const out: string[] = [];
      const up = [...document.querySelectorAll<HTMLElement>(".pn-bottom, .pn-side")].pop() ?? document.querySelector<HTMLElement>(".pn")!;
      const seen = (e: Element) => e.getClientRects().length > 0;
      const wide = document.documentElement.scrollWidth - innerWidth;
      if (wide > 1) out.push(`the page is ${wide}px too wide`);
      for (const e of [...up.querySelectorAll<HTMLElement>("*")].filter(seen)) {
        const r = e.getBoundingClientRect();
        if (r.width > 1 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".pn-boardwrap") && !e.closest(".w-sr")) {
          out.push(`${e.tagName}.${String(e.className).slice(0, 30)} runs off the page`);
          break;
        }
      }
      for (const b of [...up.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter(seen)) {
        const name = (b.getAttribute("aria-label") ?? b.innerText ?? "").trim() || (b as HTMLInputElement).labels?.[0]?.innerText || "";
        if (!name) out.push(`a ${b.tagName} with no name (${b.className})`);
        const box = b.getBoundingClientRect();
        // Where a tap lands: the button, and the room around it that is its own.
        const more = getComputedStyle(b, "::after");
        const room = more.content !== "none" && more.position === "absolute" && more.pointerEvents !== "none" ? -Math.min(0, parseFloat(more.top) || 0) - Math.min(0, parseFloat(more.bottom) || 0) : 0;
        const r = { width: box.width, height: box.height + room };
        if (phone && !b.closest("nav[aria-label='Main']") && (r.width < 43.5 || r.height < 43.5)) out.push(`"${name.slice(0, 40)}" is ${Math.round(r.width)}x${Math.round(r.height)}`);
        if (b.tagName === "BUTTON" && b.scrollWidth > b.clientWidth + 1) out.push(`"${name.slice(0, 40)}" is cut at its side`);
      }
      const sizes = new Set<number>();
      for (const e of [...up.querySelectorAll<HTMLElement>("*")].filter((x) => seen(x) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())))
        if (!e.closest(".m-logo") && !e.closest(".w-sr") && !e.closest("select")) sizes.add(Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10);
      const odd = [...sizes].filter((s) => ![12, 14, 16, 20, 28, 40].includes(s));
      if (odd.length) out.push(`type sizes ${odd.join(", ")}`);
      const said = [...up.querySelectorAll<HTMLElement>("h1, h2, .pn-line, .pn-foot, .pn-hint, .pn-empty, .pn-none")].filter((e) => seen(e) && !e.closest(".w-sr")).map((e) => e.innerText.replace(/\s+/g, " ").trim()).filter(Boolean);
      // A row's own line counts too when it is a sentence: a fact ("No note, 5 days") may be true of two deals.
      const told = [...said, ...[...up.querySelectorAll<HTMLElement>("small")].filter((e) => seen(e)).map((e) => e.innerText.replace(/\s+/g, " ").trim()).filter((s) => /[.?]$/.test(s))];
      const twice = told.filter((s, i) => s.length > 12 && told.indexOf(s) !== i);
      if (twice.length) out.push(`said twice: ${twice[0]}`);
      for (const s of said) if (/^(It|This)\b(?! (company|deal|person)\b)/.test(s)) out.push(`opens with a bare word: ${s}`);
      for (const c of [...up.querySelectorAll<HTMLElement>(".pn-card")].filter(seen)) {
        const lines = [...c.querySelectorAll<HTMLElement>(":scope > .pn-line")].map((e) => e.innerText.trim());
        if (lines.length > 1) out.push(`a card with ${lines.length} lines`);
        for (const l of lines) if (l.split(/\s+/).length > 12) out.push(`${l.split(/\s+/).length} words: ${l}`);
        for (const b of c.querySelectorAll<HTMLElement>(".pn-taps button")) if (b.innerText.trim().split(/\s+/).length > 5) out.push(`a long button: ${b.innerText}`);
      }
      // A button's two or three words stand on one line. One that ends in a company's name may take two.
      for (const b of [...up.querySelectorAll<HTMLElement>(".pn-taps button, .pn-quick button, .pn-tools button, .pn-acts button, .pn-did, .pn-big")].filter(seen)) {
        const t = document.createRange();
        t.selectNodeContents(b);
        if (new Set([...t.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top / 8))).size > 1 && !/^Open /.test(b.innerText)) out.push(`"${b.innerText.trim().slice(0, 40)}" stands on two lines`);
      }
      // The made-up company "Millbrook AI" is a name; the member's own history and notes are theirs.
      const all = up.innerText.replace(/Millbrook\sAI/g, "Millbrook");
      if (/[\u2013\u2014]/.test(all)) out.push(`a long dash: ${all.match(/.{0,30}[\u2013\u2014].{0,30}/)?.[0]}`);
      if (/\bAI\b/.test(all)) out.push(`"AI": ${all.match(/.{0,30}\bAI\b.{0,30}/)?.[0]}`);
      if (/\b(undefined|null|NaN|\[object)\b/.test(all)) out.push(`code in the words: ${all.match(/.{0,30}\b(undefined|null|NaN|\[object)\b.{0,30}/)?.[0]}`);
      return [...new Set(out)];
    }, ph)) as string[];
    check(T(`${where}: fits, reads and taps as it should`), bad.length === 0, bad);
  };
  /** Focus is on this element (a reader hears it, Tab goes on from it). */
  const focused = (p: any, sel: string) => until(p, (s: string) => !!document.activeElement?.matches(s), sel, 4000);
  /** Escape, once the sheet on top listens for it (app/ui/layer.tsx marks it then): a walk can press it in the very frame that draws the sheet, a person can't. */
  const esc = async (p: any) => {
    await until(p, () => ((d) => !!d && !!(d.closest("[data-layer]") ?? d.querySelector("[data-layer]")))([...document.querySelectorAll('[role="dialog"]')].filter((e) => e.getClientRects().length).pop()), undefined, 4000);
    await p.keyboard.press("Escape");
  };
  /** A tile on the board, wherever it is in its stage. */
  const board = async (p: any, stage: string) => {
    if (ph) {
      if (!(await p.locator(".pn-pills:visible").count())) await p.locator('.pn-tabs button[data-tab="board"]').click();
      await p.locator(`.pn-pills button[data-pill="${stage}"]`).click();
    }
  };
  const openDeal = async (p: any, stage: string, id: string) => {
    await board(p, stage);
    await p.locator(`.pn-deal[data-deal="${id}"]:visible`).first().click();
    await p.waitForSelector(".pn-dh [data-page-h]");
  };
  const today = (p: any) => (ph ? p.locator('.pn-tabs button[data-tab="today"]').click() : Promise.resolve());
  /** The day of a reminder: the next step is tapped. A call's step opens the call, so its reminder is in More. */
  const remind = async (p: any) => {
    const at = p.locator('[data-card="next"] h2');
    if (!/^(Call|Log) /.test(await at.innerText())) return at.click();
    await quick(p, "More");
    await p.locator(".pn-acts button", { hasText: /^(Set a|Change the) reminder$/ }).click();
  };
  const quick = (p: any, t: string) => p.locator(".pn-quick button", { hasText: t }).click();
  const pick = (p: any, k: string | number, inside = "") => p.locator(`${inside} .pn-choices button[data-k="${k}"]:visible`).first().click();
  const chosen = async (p: any) => (await words(p, '.pn-choices button[aria-pressed="true"]')).join(", ");

  try {
    let up = false;
    for (let k = 0; k < 240 && !up; k++) {
      up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) return check(T("the server starts"), false, log.slice(-800));

    if (on(1, "Today")) {
      const p = await open("VERA");
      await go(p);
      await p.waitForSelector("section.pn-card[data-card]");
      if (ph) check(T("the tabs are Today and Board, with Today on, and + Add; Money waits for its own switch"), same(await words(p, ".pn-tabs button"), ["Today", "Board", "+ Add"]) && (await one(p, '.pn-tabs [aria-current="page"]')) === "Today", await words(p, ".pn-tabs button"));
      check(T("the headline counts what is due"), (await head(p)) === "3 things to do today.", await head(p));
      const was = await cards(p);
      check(
        T("three cards, in the approved words and order"),
        same(was.map((c) => [c.lab, c.t, c.taps, c.line]), [
          ["Replied 9 days ago", "Juniper Field is waiting for you to write back.", ["Reply to Tom", "Pick a day"], ""],
          ["3 days overdue", "Check in with Marcus at Larkfield Energy.", ["Write a check-in", "Pick a day"], ""],
          ["Not started", "7 targets have no note yet.", ["Pick 3", "Clear old ones"], ""],
        ]),
        was,
      );
      check(T('every card has "Already did it"'), was.every((c) => c.did === "Already did it"));
      check(T("three are all there are: no count and no See all"), !(await words(p, ".pn-after")).length);
      await tidy(p, "Today");
      if (!ph) {
        const y = await p.evaluate(() => [...document.querySelectorAll(".pn-todo .pn-taps")].map((e) => Math.round(e.getBoundingClientRect().bottom)));
        check(T("the three cards stand side by side, their buttons on one line"), y.length === 3 && new Set(y).size === 1, y);
        const under = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pn-todo .pn-card")].map((e) => Math.round(e.querySelector(".pn-did")!.getBoundingClientRect().top - e.querySelector(".pn-taps")!.getBoundingClientRect().bottom)));
        check(T('..."Already did it" under them, on one line too'), under.length === 3 && under.every((n) => n >= 0 && n < 12) && new Set(under).size === 1, under);
      }
      await shot(p, ph ? "1-today" : "5-computer");

      // A reminder.
      await p.locator('[data-card^="reply:"] .pn-taps button', { hasText: "Pick a day" }).click();
      check(T("Pick a day asks when, on its own page"), await h1(p, "When should Merlin remind you?"));
      check(T("...with focus on the question"), await focused(p, "[data-page-h]"));
      check(T("...and four answers, tomorrow chosen"), same(await words(p, ".pn-choices button"), ["Tomorrow", second.t, "In 2 weeks", "Pick a day"]) && (await chosen(p)) === "Tomorrow", await words(p, ".pn-choices button"));
      await tidy(p, "Remind");
      await pick(p, second.t === "Monday" ? "monday" : "week");
      const say = second.t === "Monday" ? "Remind me Monday" : `Remind me on ${md(7)}`;
      check(T(`the button names the day: ${say}`), await has(p, ".pn-big", say), await words(p, ".pn-big"));
      await p.locator(".pn-in").fill("Send Tom the case study");
      await tap(p, say);
      check(T("saved: back on Today, one thing fewer"), await has(p, "[data-tab-h]", "2 things to do today."), await head(p));
      check(T("...said in a line with Undo"), /^Merlin reminds you/.test(await says(p, /^Merlin reminds you/)), await toast(p));
      let r = await dealOf("VERA", "pv_r1");
      check(T("...and kept: the day, and the member's words"), r.remind?.day === dayOf(T0 + second.n * DAY) && r.remind.text === "Send Tom the case study", r.remind);
      await undo(p);
      check(T("Undo brings the card back"), await has(p, "[data-tab-h]", "3 things to do today."));

      // The phone's own calendar.
      await p.locator('[data-card^="reply:"] .pn-taps button', { hasText: "Pick a day" }).click();
      await h1(p, "When should Merlin remind you?");
      await pick(p, "pick");
      await tap(p, "Remind me");
      check(T("no day picked: said right there, and nothing is saved"), await has(p, ".pn-say", "Pick the day first."));
      await p.locator('.pn-in[type="date"]').fill(dayOf(T0 + 20 * DAY));
      check(T("...and gone the moment it is"), await gone(p, ".pn-say", 1500));
      check(T("a day of their own reads on the button"), await has(p, ".pn-big", `Remind me on ${md(20)}`), await words(p, ".pn-big"));
      if (ph) await tap(p, "‹ Pipeline");
      else await esc(p);
      check(T("leaving the page saves nothing"), (await gone(p, "[data-page-h]")) && !(await dealOf("VERA", "pv_r1")).remind);

      // Already did it.
      await hush(p);
      await p.locator('[data-card^="check:"] .pn-did').click();
      check(T('"Already did it" on a check-in: done, one fewer'), await has(p, "[data-tab-h]", "2 things to do today."), await head(p));
      const didSay = await says(p, /^Merlin reminds you /);
      check(T("...and Merlin says when it is next"), /^Merlin reminds you /.test(didSay), didSay);
      check(T("...focus is on the headline, not lost"), await focused(p, "[data-tab-h]"));
      await undo(p);
      check(T("...Undo puts it back"), await has(p, "[data-tab-h]", "3 things to do today."));

      // The drafts of the rest of the app.
      await tap(p, "Write a check-in");
      check(T("Write a check-in opens the note to Marcus"), await until(p, () => /Marcus/.test(document.querySelector<HTMLElement>('.mn-sheet, [role="dialog"]')?.innerText ?? "")));
      await esc(p);
      check(T("...and closes back to Today"), await gone(p, '[role="dialog"]'));

      // Three to start with.
      await tap(p, "Pick 3");
      check(T("Pick 3 lists the targets with three ticked"), (await h1(p, "Pick 3 to write to first")) && (await p.locator('.pn-tick[aria-checked="true"]').count()) === 3, await words(p, ".pn-tick"));
      check(T("...every one of the seven is there"), (await p.locator(".pn-tick").count()) === 7);
      check(T("...the way in first, then the longest wait, and those three are ticked"), same((await words(p, '.pn-tick[aria-checked="true"]')).slice(0, 3), ["Birchwell Software Dana Whitfield works there now.", "Dunmere Freight 14 days without a note", "Alderbrook Labs Added yesterday"]), await words(p, ".pn-tick"));
      await tidy(p, "Pick 3");
      await shot(p, "p-pick-3");
      await tap(p, "Start with these 3");
      check(T("then their first notes, one after the other"), (await h1(p, "Write 3 first notes.")) && (await p.locator(".pn-row .m-btn").count()) === 3, await words(p, ".pn-row"));
      check(T("...the first one's button is the lime one, and only that"), (await p.locator(".pn-row .m-btn-primary").count()) === 1 && (await p.locator(".pn-row").first().locator(".m-btn-primary").count()) === 1);
      await tidy(p, "First notes");
      await shot(p, "p-first-notes");
      await tap(p, "Do these later");
      check(T("...or later"), await gone(p, "[data-page-h]"));
      await tap(p, "Pick 3");
      await h1(p, "Pick 3 to write to first");
      await p.locator('.pn-tick[aria-checked="false"]').first().click();
      check(T("a fourth: the limit is said, never a button that does nothing"), await has(p, ".pn-say", "Pick up to 3. Unselect one first."));
      await p.locator('.pn-tick[aria-checked="true"]').first().click();
      await p.locator('.pn-tick[aria-checked="false"]').nth(1).click();
      check(T("...one off, another on"), (await p.locator('.pn-tick[aria-checked="true"]').count()) === 3 && (await gone(p, ".pn-say:not(:empty)")));
      if (ph) await tap(p, "‹ Pipeline");
      else await esc(p);
      await gone(p, "[data-page-h]");

      // Clearing old ones.
      await hush(p);
      await tap(p, "Clear old ones");
      check(T("Clear old ones shows what it would clear, ticked"), (await sheetIs(p, "Clear these old targets?")) && same(await words(p, ".pn-tick .pn-row-t"), ["Dunmere Freight 14 days without a note"]), await words(p, ".pn-tick .pn-row-t"));
      await tidy(p, "Clear old ones");
      await tap(p, "Clear 1 target");
      check(T("...then says where it went"), (await says(p, /moved to Closed/)) === "1 target moved to Closed.", await toast(p));
      check(T("...and the card counts the rest"), await has(p, "[data-card] h2", "6 targets have no note yet."), (await cards(p)).map((c) => c.t));
      r = await dealOf("VERA", "pv_t1");
      check(T("...on hold, not for good"), r.stage === "notnow" && r.lostWhy === "cleared" && !r.never, r);
      await undo(p);
      check(T("Undo: seven again"), await has(p, "[data-card] h2", "7 targets have no note yet."));
      await p.context().close();
    }

    if (on(2, "The board")) {
      const p = await open("VERA");
      await go(p);
      if (ph) {
        await p.locator('.pn-tabs button[data-tab="board"]').click();
        check(T("five pills, a count above each name"), same(await words(p, ".pn-pills button"), ["7 Target", "1 Sent", "1 Replied", "1 Meeting", "1 Proposal"]), await words(p, ".pn-pills button"));
        const fit = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pn-pills button")].map((b) => ({ r: Math.round(b.getBoundingClientRect().right), over: b.scrollWidth - b.clientWidth, h: Math.round(b.getBoundingClientRect().height) })));
        check(T("...that fit the width, one height"), fit.every((f: any) => f.r <= 390 - 12 && f.over <= 0) && new Set(fit.map((f: any) => f.h)).size === 1, fit);
        check(T("...the first stage with a deal is on"), (await one(p, '.pn-pills button[aria-pressed="true"]')) === "7 Target");
        check(T("Closed has its count"), (await one(p, ".pn-shut")) === "Closed 15", await one(p, ".pn-shut"));
      } else {
        const cols = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>("section.pn-col")].map((c) => [c.querySelector<HTMLElement>("h2")!.innerText, c.querySelector<HTMLElement>("header span")!.innerText]));
        const flat = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pn-col:not([data-col=reach]) .pn-deal")].map((e) => [...e.querySelectorAll<HTMLElement>(".pn-deal-n b, .pn-deal-f > *")].map((x) => Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)))));
        check(T("a name, a line and a price each on one line, as drawn"), flat.length === 4 && flat.flat().every((n) => n === 1), flat);
        check(T("five columns with their counts"), same(cols, [["Target", "7"], ["Sent", "1"], ["Replied", "1"], ["Meeting", "1"], ["Proposal", "1"]]), cols);
        check(T("the top row: Find a deal, Closed, + Add a deal"), same(await words(p, ".pn-top button"), ["Closed 15", "+ Add a deal"]) && (await p.locator('.pn-top input[placeholder="Search deals"]').count()) === 1, await words(p, ".pn-top button"));
      }
      const where = ph ? '[data-stage="reach"]' : '[data-col="reach"]';
      check(T("late first, then the next ones, each with its one line"), same(await words(p, `${where} .pn-deal`), ["Dunmere Freight 14 days without a note", "Birchwell Software 5 days without a note", "Alderbrook Labs Added yesterday"]), await words(p, `${where} .pn-deal`));
      check(T("...and only the late one is gold"), (await p.locator(`${where} .pn-deal.is-hot`).count()) === 1);
      check(T("the board ends with its deals: no Google line, no Add from a list"), !/Google|Add from a list|Pick from your list/.test(await p.evaluate(() => document.querySelector<HTMLElement>(".pn")!.innerText)));
      const dress = await p.evaluate((s: string) => [...document.querySelectorAll<HTMLElement>(`${s} .m-logo:not(.locked)`)].map((e) => {
        // The letter is the tile's own words, or drawn over a logo that never came.
        const own = e.querySelector<HTMLElement>("span.logo");
        const c = own ? getComputedStyle(own) : getComputedStyle(e, "::before");
        return [c.color, getComputedStyle(e).backgroundColor, (own?.innerText ?? c.content.replace(/"/g, "")).trim().length];
      }), where);
      check(T("a company with no logo is one white letter on a full color"), dress.length > 2 && dress.every((x: any) => x[0] === "rgb(255, 255, 255)" && x[1] !== "rgb(255, 255, 255)" && x[2] === 1), dress);
      await tidy(p, "The board");
      if (ph) await shot(p, "8-phone-board");
      await p.locator(`${where} button:visible`, { hasText: "See 4 more" }).click();
      check(T("See 4 more shows them all, and focus is on the first of them"), (await until(p, (s: string) => document.querySelectorAll(`${s} .pn-deal`).length === 7, where)) && (await until(p, (s: string) => document.activeElement === document.querySelectorAll(`${s} .pn-deal`)[3], where, 3000)));
      if (ph) {
        await board(p, "meeting");
        check(T("a deal reads its next day and its price"), same(await words(p, '[data-stage="meeting"] .pn-deal'), [`Kestrel Bio ${wd(4).slice(0, 3)}, 2 PM $9,000`]), await words(p, ".pn-deal"));
      } else
        check(
          T("each deal reads its next day and its price"),
          same(await words(p, ".pn-col:not([data-col=reach]) .pn-deal"), [`Harborline Data Follow up ${wd(4).slice(0, 3)} $7,000`, "Juniper Field Waiting 9 days $8,000", `Kestrel Bio ${wd(4).slice(0, 3)}, 2 PM $9,000`, "Larkfield Energy 3 days overdue $12,000"]),
          await words(p, ".pn-col:not([data-col=reach]) .pn-deal"),
        );

      // Find a deal: every stage, by company or person.
      const box = p.locator(".pn-find input");
      for (const [q, want] of [
        ["larkfield", ["Larkfield Energy Proposal. 3 days overdue $12,000"]],
        ["marcus", ["Larkfield Energy Proposal. 3 days overdue $12,000"]],
        ["millb", [`Millbrook AI Back ${mon(3).slice(0, 3)} 24`]],
      ] as [string, string[]][]) {
        await box.fill(q);
        check(T(`Find a deal, "${q}": ${want[0].split(" ")[0]}`), await reads(p, ".pn-found .pn-deal", want), await words(p, ".pn-found .pn-deal"));
      }
      await tidy(p, "Search deals");
      await box.fill("zzz");
      check(T("nothing found says so, with the way to add it"), (await one(p, ".pn-empty p")) === "No deal matches “zzz”." && (await words(p, ".pn-empty button")).includes("+ Add a deal"), await words(p, ".pn-empty"));
      await p.locator(".pn-clear").click();
      check(T("cleared: the board is back"), (await gone(p, ".pn-found, .pn-empty p")) && (await p.locator(ph ? ".pn-pills" : ".pn-board").isVisible()));

      // Closed.
      await p.locator(".pn-shut").click();
      check(T("Closed: why each one ended and when Merlin asks again"), same(await words(p, "[data-closed] .pn-row-t"), [`Millbrook AI Back ${mon(3).slice(0, 3)} 24`, "Tallowby Systems Hired full time", `Merrowfield Group Back ${mon(1).slice(0, 3)} 25`]), await words(p, "[data-closed] .pn-row-t"));
      check(T("...no stage is chosen while it is on"), ph ? (await p.locator('.pn-pills [aria-pressed="true"]').count()) === 0 && (await p.locator('.pn-shut[aria-pressed="true"]').count()) === 1 : (await head(p)) === "15 closed deals.", await head(p));
      check(T("...and where the quiet ones are"), (await words(p, "[data-closed] h2")).includes("12 deals went quiet."), await words(p, "[data-closed] h2"));
      await tidy(p, "Closed");
      await shot(p, "p-closed");
      await tap(p, "See all 12");
      check(T("See all 12 opens them, each with Reopen"), await until(p, () => [...document.querySelectorAll<HTMLElement>("[data-closed] .m-btn")].filter((b) => b.innerText.trim() === "Reopen").length === 15));
      await p.locator('.pn-row:has([data-deal="pv_l3"]) .m-btn').click();
      check(T("Reopen says where it went"), /^Back to /.test(await says(p, /^Back to /)), await toast(p));
      const left = (n: number) => (ph ? has(p, ".pn-shut", `Closed ${n}`) : has(p, "[data-tab-h]", `${n} closed deals.`));
      check(T("...and it left Closed"), await left(14));
      const re = await dealOf("VERA", "pv_l3");
      check(T("...to where it stood"), ["replied", "sent"].includes(re.stage) && !re.backOn, re.stage);
      await undo(p);
      check(T("...Undo closes it again"), await left(15));

      if (!ph) {
        await tap(p, "Back to board");
        check(T("Back to board is the board again"), (await p.locator(".pn-board").isVisible()) && (await one(p, ".pn-shut")) === "Closed 15" && (await head(p)) === "3 things to do today.", await words(p, ".pn-top"));
        // A card dragged to a column moves its deal there; to Proposal, with its three questions.
        await hush(p);
        await p.locator('.pn-deal[data-deal="pv_s1"]').dragTo(p.locator('section.pn-col[data-col="replied"]'));
        check(T("a card dragged to Replied is there"), await until(p, () => !!document.querySelector('[data-col="replied"] [data-deal="pv_s1"]')));
        await undo(p);
        check(T("...Undo takes it back"), await until(p, () => !!document.querySelector('[data-col="sent"] [data-deal="pv_s1"]')));
        await p.locator('.pn-deal[data-deal="pv_s1"]').dragTo(p.locator('section.pn-col[data-col="proposal"]'));
        check(T("dragged to Proposal: there at once, and what was proposed is asked"), await sheetIs(p, "What did you quote Harborline Data?"));
        await esc(p);
        check(T("...and closed, it is at Proposal without a price"), (await gone(p, ".pn-bottom")) && (await savedAs("VERA", "pv_s1", (d) => d.stage === "proposal" && !d.start)));
        await hush(p);
        await api("VERA", { type: "pipeline.move", id: "pv_s1", stage: "sent", from: "proposal" });
        await p.reload({ waitUntil: "domcontentloaded" });
        await p.waitForSelector(".pn-board", { timeout: 40_000 });
        for (const wide of [1024, 820]) {
          await p.setViewportSize({ width: wide, height: 800 });
          await p.waitForTimeout(400);
          await tidy(p, `The board on a ${wide} screen`);
          const fits = await p.evaluate(() => {
            const top = (s: string) => Math.round(document.querySelector(s)!.getBoundingClientRect().top);
            const wrap = document.querySelector<HTMLElement>(".pn-boardwrap")!;
            return { side: wrap.scrollWidth - wrap.clientWidth, row: [".pn-top .pn-find", ".pn-shut", ".pn-top .m-btn-primary"].map(top), tall: [...document.querySelectorAll<HTMLElement>(".pn-top .m-btn, .pn-todo .m-btn")].filter((b) => b.offsetHeight > 52).map((b) => b.innerText) };
          });
          check(T(`...all five stages fit on ${wide}, the tools stay on one row, and each button on one line`), fits.side <= 0 && Math.max(...fits.row) - Math.min(...fits.row) <= 2 && !fits.tall.length, fits);
        }
      }
      await p.context().close();
    }

    if (on(3, "One deal")) {
      const p = await open("VERA");
      await go(p);
      await openDeal(p, "meeting", "pv_m1");
      check(T("the deal's name, seat and price"), (await one(p, "[data-page-h]")) === "Kestrel Bio" && (await one(p, ".pn-seat")) === "Fractional CRO" && (await one(p, "[data-price]")) === "$9,000", await words(p, ".pn-dh"));
      check(T("focus is on the name"), await focused(p, "[data-page-h]"));
      check(T("where it stands, and since when"), same(await words(p, ".pn-stage-t"), ["Meeting 4 days here"]) && (await p.locator(".pn-bar .is-done").count()) === 3 && (await p.locator(".pn-bar .is-now").count()) === 1, await words(p, ".pn-stage-t"));
      const next = (await cards(p)).find((c) => c.key === "next")!;
      check(T("the next step, with its day and time"), same([next.lab, next.t, next.taps], ["Next step", `Call with Priya, ${wd(4)} at 2 PM.`, ["Open Kestrel Bio", "Change"]]), next);
      check(T("three quick buttons, and the reminder is the next step's own"), same(await words(p, ".pn-quick button"), ["Email", "Log call", "More"]), await words(p, ".pn-quick button"));
      check(T("the people"), same(await words(p, '[aria-label="People"] .pn-sec'), ["Priya Raman Decides as COO + Add a person"]), await words(p, '[aria-label="People"] .pn-sec'));
      check(T("what happened, newest first"), same(await words(p, '[aria-label="History"] .pn-sec'), [`Priya wrote back ${md(-6)}`, `You sent a note ${md(-10)}`]), await words(p, '[aria-label="History"] .pn-sec'));
      if (ph) check(T("the way back is named"), (await one(p, ".pn-back")) === "‹ Pipeline");
      await tidy(p, "One deal");
      await shot(p, "2-one-deal", ph);
      await quick(p, "More");
      const all = (await sheetIs(p, "What do you want to do with Kestrel Bio?")) ? await words(p, ".pn-acts button") : [];
      check(T("More has the rest, and nothing the page has a button for"), ["They signed", "Deal is lost", "Put on hold", "Move the deal", "See who can introduce you", "Refer the deal", "Remove the deal"].every((t) => all.includes(t)) && !all.some((t) => /^(Log call|Change the call|Set a call|Open Kestrel Bio|Already did it)$/.test(t)), all);
      await tidy(p, "More");
      await shot(p, "p-more");
      await esc(p);
      await gone(p, ".pn-bottom");

      // The call.
      await tap(p, "Change", '[data-card="next"]');
      check(T("Change asks when the call is, with what is known"), (await h1(p, "When is the call with Priya?")) && (await p.locator('.pn-in[type="time"]').inputValue()) === "14:00", await head(p));
      check(T("...back goes to the deal"), (await one(p, ".pn-back")) === "‹ Kestrel Bio", await one(p, ".pn-back"));
      await tidy(p, "Set the call");
      await pick(p, "tomorrow");
      await p.locator('.pn-in[type="time"]').fill("10:30");
      await tap(p, "Set the call");
      check(T("...and the card says the new day"), await has(p, '[data-card="next"] h2', "Call with Priya, tomorrow at 10:30 AM."), await one(p, '[data-card="next"] h2'));
      await undo(p);
      check(T("...Undo: the old one"), await has(p, '[data-card="next"] h2', `Call with Priya, ${wd(4)} at 2 PM.`));

      // People.
      await tap(p, "+ Add a person");
      check(T("Add a person asks who else is there"), await h1(p, "Who else is at Kestrel Bio?"));
      await tap(p, "Add them");
      check(T("...no name yet: said, not refused in silence"), await has(p, ".pn-say", "Type their name."));
      await p.locator(".pn-lb .pn-in").first().fill("Tom Ashby");
      check(T("...and gone once it is typed"), await gone(p, ".pn-say", 1500));
      await p.locator(".pn-lb .pn-in").nth(1).fill("CEO");
      await p.locator(".pn-tick").click();
      await tidy(p, "Add a person");
      await tap(p, "Add Tom");
      check(T("...and Tom is on the deal"), await until(p, () => /Tom Ashby\s+Decides as CEO/.test(document.querySelector<HTMLElement>('[aria-label="People"]')?.innerText ?? "")), await words(p, '[aria-label="People"] .pn-sec'));
      await p.locator('.pn-face[aria-label="Change Tom Ashby"]').click();
      await h1(p, "Change Tom Ashby.");
      await tap(p, "Remove from this deal");
      check(T("...taken off again"), (await gone(p, '.pn-face[aria-label="Change Tom Ashby"]')) && (await savedAs("VERA", "pv_m1", (d) => !d.people?.length)));

      // Notes.
      await tap(p, "+ Add a note");
      check(T("Add a note opens a box with the caret in it"), (await sheetIs(p, "Add a note.")) && (await focused(p, "textarea")));
      await tap(p, "Save note");
      check(T("...an empty one says what is missing"), await has(p, ".pn-say", "Write a note first."));
      await p.locator(".pn-bottom textarea").fill("Wants to start in February. Tom signs.");
      await tap(p, "Save note");
      check(T("...and the note tops the history"), await until(p, () => document.querySelector<HTMLElement>(".pn-note")?.innerText === "Wants to start in February. Tom signs."));
      await p.locator("button.pn-sec:has(.pn-note)").click();
      check(T("a tap on it changes it"), (await sheetIs(p, "Change your note.")) && (await p.locator(".pn-bottom textarea").inputValue()).startsWith("Wants to start"));
      await tidy(p, "Change a note");
      await shot(p, "p-edit-note");
      await p.locator(".pn-bottom textarea").fill("Wants to start in March. Tom signs.");
      await tap(p, "Save note");
      check(T("...saved"), await until(p, () => document.querySelector<HTMLElement>(".pn-note")?.innerText === "Wants to start in March. Tom signs."));
      await p.locator("button.pn-sec:has(.pn-note)").click();
      await sheetIs(p, "Change your note.");
      await tap(p, "Delete note");
      check(T("...or deleted"), await gone(p, ".pn-note"));
      await undo(p);
      check(T("...and back with Undo"), await until(p, () => document.querySelector<HTMLElement>(".pn-note")?.innerText === "Wants to start in March. Tom signs."));

      // Its price and its seat.
      await p.locator("[data-price]").click();
      check(T("the price button asks for the price"), (await sheetIs(p, "What will you charge Kestrel Bio?")) && (await p.locator(".pn-money input").inputValue()) === "9,000");
      await tidy(p, "The price");
      await p.locator(".pn-money input").fill("a lot");
      await tap(p, "Save price");
      check(T("...words for a price are answered in words"), await has(p, ".pn-bottom .pn-say", "Type what it is worth a month in dollars, like 9000."), await one(p, ".pn-bottom .pn-say"));
      await p.locator(".pn-money input").fill("$9.5k");
      await tap(p, "Save price");
      check(T("...any way of writing it is taken"), await has(p, "[data-price]", "$9,500"), await one(p, "[data-price]"));
      await undo(p);
      await has(p, "[data-price]", "$9,000");
      await p.locator(".pn-seat").click();
      check(T("the seat: every one to pick, or their own"), (await sheetIs(p, "What role are you pitching?")) && (await p.locator(".pn-bottom .pn-choices button").count()) >= 3 && (await p.locator('.pn-bottom .pn-in[aria-label="Another role"]').count()) === 1);
      await tidy(p, "The seat");
      await p.locator(".pn-bottom .pn-in").fill("Fractional sales lead");
      await tap(p, "Save role");
      check(T("...saved"), await has(p, ".pn-seat", "Fractional sales lead"));

      // How a call went.
      await hush(p);
      await quick(p, "Log call");
      check(T("Log call asks how it went, six answers"), (await h1(p, "How did the call with Priya go?")) && same(await words(p, ".pn-choices button"), ["They said yes", "Wants a proposal", "Call again", "Needs time", "Not a fit", "No call"]), await words(p, ".pn-choices button"));
      await tap(p, "Save call");
      check(T("...none picked: said"), await has(p, ".pn-say", "Pick how the call went."));
      await pick(p, "proposal");
      check(T("...and gone once one is"), await gone(p, ".pn-say", 1500));
      await p.locator(".pn-in").fill("Wants to start in February. Tom signs.");
      await tidy(p, "Log a call");
      await shot(p, "7-log-call");
      await tap(p, "Save call");
      check(T("saved: back on the deal, the call in its history"), (await gone(p, ".pn-choices")) && (await until(p, () => /Call with Priya: wants a proposal/.test(document.querySelector<HTMLElement>('[aria-label="History"]')?.innerText ?? ""))), await words(p, '[aria-label="History"] .pn-sec'));
      await quick(p, "Log call");
      await h1(p, "How did the call with Priya go?");
      await pick(p, "again");
      await tap(p, "Save call");
      check(T("Call again leads to the day of the next one"), await h1(p, "When is the next call?"), await head(p));
      await tap(p, "Skip for now");
      check(T("...or not yet"), await h1(p, "Kestrel Bio"));
      await quick(p, "Log call");
      await h1(p, "How did the call with Priya go?");
      await pick(p, "yes");
      await tap(p, "Save call");
      check(T("They said yes asks if they signed"), await sheetIs(p, "Did Kestrel Bio sign?"), await head(p));
      await tidy(p, "Did they sign");
      await tap(p, "Not yet");
      check(T("...not yet, and no start month: asked now"), await sheetIs(p, "What did you quote Kestrel Bio?"));
      await tap(p, "Skip for now");
      await gone(p, ".pn-bottom");
      const yes = await dealOf("VERA", "pv_m1");
      check(T("...a yes is a proposal, not a win"), yes.stage === "proposal" && !!yes.saidYes, [yes.stage, yes.saidYes]);
      check(T("...the answer decides the card, and the call they set is its line"), (await has(p, '[data-card="next"] h2', "Priya said yes but hasn't signed yet.")) && (await one(p, '[data-card="next"] .pn-line')) === `Next call: ${wd(4)} at 2 PM.`, await one(p, '[data-card="next"]'));
      // Back to Meeting, so no other part finds a proposal here with no start month.
      await p.locator(".pn-stage").click();
      await sheetIs(p, "What stage is Kestrel Bio in?");
      await pick(p, "meeting", ".pn-bottom");
      check(T("a deal moved back a stage by hand"), (await has(p, ".pn-stage-t b", "Meeting")) && (await savedAs("VERA", "pv_m1", (d) => d.stage === "meeting")), await words(p, ".pn-stage-t"));

      // More, and a reminder taken off.
      await remind(p);
      await h1(p, "When should Merlin remind you?");
      await p.locator(".pn-in").fill("Send Priya the case study");
      await pick(p, second.t === "Monday" ? "monday" : "week");
      await shot(p, "6-remind");
      await pick(p, "tomorrow");
      await tap(p, "Remind me tomorrow");
      check(T("a reminder shows on the next step"), await until(p, () => /Reminder tomorrow: Send Priya the case study/.test(document.querySelector<HTMLElement>('[data-card="next"]')?.innerText ?? "")), await one(p, '[data-card="next"]'));
      await remind(p);
      check(T("...and is there to change or take off"), (await h1(p, "When should Merlin remind you?")) && (await p.locator(".pn-in").inputValue()) === "Send Priya the case study");
      await tap(p, "Remove the reminder");
      check(T("...taken off"), (await h1(p, "Kestrel Bio")) && !(await dealOf("VERA", "pv_m1")).remind);
      await quick(p, "More");
      await sheetIs(p, "What do you want to do with Kestrel Bio?");

      // Lost, with a day to check back.
      await tap(p, "Deal is lost", ".pn-acts");
      check(T("Deal is lost asks why and when to check back"), (await h1(p, "Why did Kestrel Bio end?")) && same(await words(p, ".pn-choices button"), ["Price", "Bad timing", "Hired full time", "Chose someone else", "Went silent", "Not a fit", "1 month", "3 months", "Never"]), await words(p, ".pn-choices button"));
      check(T("...3 months unless they say so"), (await chosen(p)) === "3 months", await chosen(p));
      await pick(p, "never");
      check(T("...Never says what it means"), await has(p, ".pn-hint", "Merlin won't suggest Kestrel Bio again."), await words(p, ".pn-hint"));
      await pick(p, "timing");
      await pick(p, "m3");
      await tidy(p, "Lost");
      await tap(p, "Close deal");
      const shutSay = await says(p, /^Merlin reminds you to check back /);
      check(T("Close deal goes back to the list and says when Merlin asks"), (await gone(p, "[data-page-h]")) && /^Merlin reminds you to check back /.test(shutSay), shutSay);
      const lost = await dealOf("VERA", "pv_m1");
      check(T("...kept: why, and the day three months on"), lost.stage === "lost" && lost.lostWhy === "timing" && monthsOn(lost.backOn, 3), [lost.stage, lost.lostWhy, lost.backOn]);
      await undo(p);
      check(T("...Undo opens it where it stood"), (await until(p, () => /Closed 15/.test(document.querySelector<HTMLElement>(".pn-shut")?.innerText ?? "") || !document.querySelector(".pn-shut"))) && (await savedAs("VERA", "pv_m1", (d) => d.stage === "meeting")), (await dealOf("VERA", "pv_m1")).stage);

      // One that ended is opened again, and ends again for another reason: nothing about it is final.
      await hush(p);
      await api("VERA", { type: "pipeline.reopen", id: "pv_l1", from: "lost" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForSelector(".pn [data-tab-h]");
      const mill = await dealOf("VERA", "pv_l1");
      check(T("a lost deal opened again is on the board"), mill.stage !== "lost" && !mill.lostWhy && !mill.backOn, [mill.stage, mill.lostWhy, mill.backOn]);
      await openDeal(p, mill.stage, "pv_l1");
      await quick(p, "More");
      await tap(p, "Deal is lost", ".pn-acts");
      await h1(p, "Why did Millbrook AI end?");
      await pick(p, "timing");
      await shot(p, "3-lost");
      await pick(p, "price");
      await tap(p, "Close deal");
      check(T("...and lost again, for the new reason"), (await gone(p, "[data-page-h]")) && ((e) => e.stage === "lost" && e.lostWhy === "price" && monthsOn(e.backOn, 3))(await dealOf("VERA", "pv_l1")), await dealOf("VERA", "pv_l1"));

      // Removed, once they say so twice.
      await hush(p);
      await openDeal(p, "sent", "pv_s1");
      await quick(p, "More");
      await tap(p, "Remove the deal", ".pn-acts");
      check(T("Remove asks first"), await sheetIs(p, "Remove the deal with Harborline Data?"));
      await tidy(p, "Remove");
      await tap(p, "Keep the deal");
      check(T("...Keep the deal keeps it"), (await gone(p, ".pn-bottom")) && !!(await dealOf("VERA", "pv_s1")));
      await quick(p, "More");
      await tap(p, "Remove the deal", ".pn-acts");
      await sheetIs(p, "Remove the deal with Harborline Data?");
      await tap(p, "Remove the deal", ".pn-bottom");
      check(T("...Remove takes it out"), (await gone(p, "[data-page-h]")) && !(await dealOf("VERA", "pv_s1")));
      await p.context().close();
    }

    if (on(4, "What was proposed")) {
      const p = await open("VERA");
      await go(p);
      const id = "pv_r1";
      await openDeal(p, "replied", id);
      await p.locator(".pn-stage").click();
      check(T("a tap on the stage asks where the deal stands"), (await sheetIs(p, "What stage is Juniper Field in?")) && same(await words(p, ".pn-bottom button:not(.pn-x)"), ["Target", "Sent", "Replied", "Meeting", "Proposal", "They signed", "Put on hold", "Deal is lost"]), await words(p, ".pn-bottom button"));
      await tidy(p, "The stages");
      await pick(p, "proposal", ".pn-bottom");
      check(T("Proposal asks three things in one sheet"), (await sheetIs(p, "What did you quote Juniper Field?")) && same(await words(p, ".pn-bottom h2"), ["Start date", "How long is the contract?"]), await words(p, ".pn-bottom h2"));
      check(T("...the price it has, the next months, the lengths"), (await p.locator(".pn-money input").inputValue()) === "8,000" && same(await words(p, ".pn-bottom .pn-choices button"), [...NEAR.map(mon), "Other", "3 months", "6 months", "12 months", "Ongoing", "Other"]), await words(p, ".pn-bottom .pn-choices button"));
      await tap(p, "Save proposal");
      check(T("...a month is missing: said"), await has(p, ".pn-say", "Pick a start date."));
      check(T("...and the deal is at Proposal already"), await savedAs("VERA", id, (d) => d.stage === "proposal"), (await dealOf("VERA", id)).stage);
      await tidy(p, "What was proposed, a month missing");
      await p.locator(".pn-money input").fill("");
      await p.locator(".pn-money input").pressSequentially("9000");
      check(T("9000 reads 9,000 as it is typed"), (await p.locator(".pn-money input").inputValue()) === "9,000", await p.locator(".pn-money input").inputValue());
      check(T("...the month still missing is still said"), await has(p, ".pn-say", "Pick a start date.", 1000));
      await pick(p, monthAt(T0, NEAR[1]), ".pn-bottom");
      check(T("...and gone the moment it is picked"), await gone(p, ".pn-say", 1500));
      await pick(p, 6, ".pn-bottom");
      check(T("...what it comes to, as they pick"), await until(p, () => /\$54,000/.test(document.querySelector<HTMLElement>(".pn-adds")?.innerText ?? "")), await one(p, ".pn-signedline"));
      check(T("...and what happens after those months"), same(await words(p, ".pn-bottom h2"), ["Start date", "How long is the contract?", "What happens after that?"]), await words(p, ".pn-bottom h2"));
      await tap(p, "Save proposal");
      check(T("...asked for when it is not said"), await has(p, ".pn-say", "Pick what happens after that."), await words(p, ".pn-say"));
      await pick(p, "ends", ".pn-bottom");
      // Any whole number of months, tapped or typed.
      check(T("6 months has no box of its own under the choices"), (await p.locator(".ln-step").count()) === 0);
      await pick(p, "other", ".pn-bottom [data-length]");
      await p.getByRole("button", { name: "One month less" }).click();
      await p.getByRole("button", { name: "One month less" }).click();
      check(T("4 months: only Other is on, and the question follows"), same(await words(p, ".pn-bottom h2"), ["Start date", "How long is the contract?", "What happens after that?"]) && (await p.locator('.pn-bottom [data-length] .pn-choices [aria-pressed="true"]').allInnerTexts()).join() === "Other", await words(p, ".pn-bottom h2"));
      await p.locator(".ln-step input").fill("0");
      await tap(p, "Save proposal");
      check(T("0 months: said in words"), await has(p, ".pn-say", "Enter 1 to 60 months."), await words(p, ".pn-say"));
      await p.locator(".ln-step input").fill("6");
      await tidy(p, "What was proposed");
      await shot(p, "p-proposal");
      await tap(p, "Save proposal");
      check(T("saved: at Proposal, with its terms"), (await gone(p, ".pn-bottom")) && (await until(p, ([m]: string[]) => (document.querySelector<HTMLElement>("[data-terms]")?.innerText ?? "").replace(/\s+/g, " ").startsWith(`$9,000 a month From ${m} for 6 months Ends after`), [mon(NEAR[1])])), await one(p, "[data-terms]"));
      const r = await dealOf("VERA", id);
      check(T("...as typed"), same([r.stage, r.value, r.start, r.months, r.then, r.more ?? null], ["proposal", 9000, monthAt(T0, NEAR[1]), 6, "ends", null]), [r.stage, r.value, r.start, r.months, r.then, r.more]);
      await undo(p);
      check(T("Undo takes the terms back, and leaves the move"), (await has(p, "[data-price]", "$8,000")) && (await dealOf("VERA", id)).stage === "proposal" && !(await dealOf("VERA", id)).start);
      await hush(p);
      await api("VERA", { type: "pipeline.move", id, stage: "replied", from: "proposal" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await openDeal(p, "replied", id);

      // Skipped: it moves, and the page says what is missing.
      await p.locator("[data-price]").click();
      await sheetIs(p, "What will you charge Juniper Field?");
      await tap(p, "Remove the price");
      await has(p, "[data-price]", "Add a price");
      await p.locator(".pn-stage").click();
      await sheetIs(p, "What stage is Juniper Field in?");
      await pick(p, "proposal", ".pn-bottom");
      await sheetIs(p, "What did you quote Juniper Field?");
      await tap(p, "Skip for now");
      check(T("Skip for now keeps it at Proposal"), (await has(p, ".pn-stage-t b", "Proposal")) && (await savedAs("VERA", id, (d) => d.stage === "proposal")));
      if (ph) await tap(p, "‹ Pipeline");
      else await esc(p);
      await gone(p, "[data-page-h]");
      await today(p);
      check(T("...and Today says one has no price, with the way to add it"), (await has(p, ".pn-after button", "Add a price to 1 proposal")), await words(p, ".pn-after"));
      await tidy(p, "Today with a price missing");
      // A second one: the list of both, each with what it lacks.
      await api("VERA", { type: "pipeline.move", id: "pv_m1", stage: "proposal", from: "meeting" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForSelector(".pn-after");
      check(T("two of them: what they lack together"), (await has(p, ".pn-after button", "Finish 2 proposals")), await words(p, ".pn-after"));
      await tap(p, "Finish 2 proposals", ".pn-after");
      check(T("...opens both, to pick one"), (await sheetIs(p, "Which proposal do you want to finish?")) && same((await words(p, ".pn-bottom .pn-tick")).sort(), ["Juniper Field Add a price", "Kestrel Bio Add start date"]), await words(p, ".pn-bottom"));
      await tidy(p, "Which proposal to finish");
      // The first one saved, and the last one follows by itself. Its price is there; skipped, what was picked is kept.
      await p.locator(".pn-bottom .pn-tick", { hasText: "Kestrel Bio" }).click();
      await sheetIs(p, "What did you quote Kestrel Bio?");
      await pick(p, monthAt(T0, NEAR[1]), ".pn-bottom");
      await tap(p, "Save proposal");
      check(T("...the first, still with a length to pick"), await has(p, ".pn-say", "Pick a contract length."), await words(p, ".pn-say"));
      await pick(p, "3", ".pn-bottom");
      await pick(p, "monthly", ".pn-bottom");
      await p.locator(".pn-money input").press("Enter");
      check(T("...saved with Enter, and the last one comes next"), await sheetIs(p, "What did you quote Juniper Field?"));
      await p.locator(".pn-money input").fill("lots of money");
      await pick(p, "6", ".pn-bottom");
      await tap(p, "Skip for now");
      check(T("skipped with a price nobody can read: closed, and nothing half done is saved"), (await gone(p, ".pn-bottom")) && ((e) => !e.value && !e.once && !e.months && e.stage === "proposal")(await dealOf("VERA", id)), await dealOf("VERA", id));
      check(T("the other is whole"), same(((e) => [e.value, e.start, e.months])(await dealOf("VERA", "pv_m1")), [9000, monthAt(T0, NEAR[1]), 3]), await dealOf("VERA", "pv_m1"));
      await openDeal(p, "proposal", "pv_m1");
      await p.locator("[data-price]").click();
      check(T("a whole proposal has nothing to skip"), (await sheetIs(p, "What did you quote Kestrel Bio?")) && !(await words(p, ".pn-bottom .pn-big")).includes("Skip for now"), await words(p, ".pn-bottom .pn-big"));
      await esc(p);
      await gone(p, ".pn-bottom");
      await api("VERA", { type: "pipeline.move", id: "pv_m1", stage: "meeting", from: "proposal" });
      await p.reload({ waitUntil: "domcontentloaded" });
      await has(p, ".pn-after button", "Add a price to 1 proposal");
      await hush(p);
      await tap(p, "Add a price to 1 proposal", ".pn-after");
      check(T("...which asks the same three things"), await sheetIs(p, "What did you quote Juniper Field?"));
      await p.locator(".pn-money input").fill("15,000");
      await p.locator('.pn-seg button[data-k="once"]').click();
      check(T("paid once: how long it runs, and how many payments"), same(await words(p, ".pn-bottom h2"), ["Start date", "How long is the contract?", "How many payments?"]), await words(p, ".pn-bottom h2"));
      await pick(p, "other", ".pn-bottom");
      check(T("Other has every month ahead"), (await p.locator(".pn-bottom select option").count()) > 20);
      await p.locator(".pn-bottom select").selectOption(monthAt(T0, 7));
      await tap(p, "Save proposal");
      check(T("...and nothing is missing any more"), (await gone(p, ".pn-bottom")) && (await gone(p, ".pn-after")));
      // More terms: closed until it is asked for, then an hour's price, exact days, a later price.
      await openDeal(p, "proposal", id);
      await p.locator("[data-terms]").click();
      await sheetIs(p, "What did you quote Juniper Field?");
      check(T("More terms is closed at first"), (await p.locator(".pn-morebox").count()) === 0 && (await words(p, ".pn-moreterms"))[0] === "More terms", await words(p, ".pn-moreterms"));
      await tap(p, "More terms");
      check(T("...paid once, it asks for exact days and a note"), same(await words(p, ".pn-morebox h2"), ["Exact dates", "Commission or equity"]), await words(p, ".pn-morebox h2"));
      await p.locator('.pn-seg button[data-k="month"]').click();
      check(T("...each month, it has all five"), same(await words(p, ".pn-morebox h2"), ["Paid", "Exact dates", "Notice to opt out", "Price changes later", "Commission or equity"]), await words(p, ".pn-morebox h2"));
      await pick(p, "hour", ".pn-morebox");
      check(T("by the hour: how many is asked, and nothing is counted"), (await words(p, ".pn-morebox h2"))[1] === "Hours a month" && (await p.locator(".pn-adds").count()) === 0, await words(p, ".pn-morebox h2"));
      check(T("...and the price of the whole project is not taken for an hour's"), (await p.locator(".pn-two .pn-money input").inputValue()) === "", await p.locator(".pn-two .pn-money input").inputValue());
      await tidy(p, "More terms");
      await shot(p, "p-more-terms");
      await pick(p, "3", ".pn-bottom");
      await pick(p, "monthly", ".pn-bottom");
      // Each way of being paid has its own two prices: switched away they are gone, switched back they are there. All four, both ways.
      const [price, later, since] = [p.locator(".pn-two .pn-money input"), p.getByLabel("New price", { exact: true }), p.getByLabel("New price from")];
      const both = async () => [await price.inputValue(), await later.inputValue(), await since.inputValue()];
      const UNITS = { month: ["9,000", "9,500"], quarter: ["27,000", "28,000"], hour: ["250", "300"], day: ["1,500", "1,800"] } as const;
      const from2 = monthAt(T0, 9);
      const wrong: unknown[] = [];
      for (const [k, [a, b]] of Object.entries(UNITS)) {
        await pick(p, k, ".pn-morebox");
        // The month's price is still the project's; the hour was opened before, and nothing was typed there.
        if (k !== "month" && !same(await both(), ["", "", ""])) wrong.push([k, "not empty", await both()]);
        await price.fill(a);
        await later.fill(b);
        await since.selectOption(from2);
      }
      for (const a of Object.keys(UNITS) as (keyof typeof UNITS)[])
        for (const b of Object.keys(UNITS) as (keyof typeof UNITS)[]) {
          if (a === b) continue;
          for (const k of [a, b, a]) {
            await pick(p, k, ".pn-morebox");
            if (!same(await both(), [...UNITS[k], from2])) wrong.push([a, b, k, await both()]);
          }
        }
      check(T("month, quarter, hour and day: each keeps its own two prices, both ways"), wrong.length === 0, wrong);
      await pick(p, "hour", ".pn-morebox");
      await later.fill("");
      await since.selectOption("");
      await pick(p, "ends", ".pn-bottom");
      await p.getByLabel("Last day").fill(`${monthAt(T0, 7)}-01`);
      await tap(p, "Save proposal");
      check(T("the last day is the first: said in words"), await has(p, ".pn-say", "The last day must come after the first day."), await words(p, ".pn-say"));
      await pick(p, "3", ".pn-bottom");
      await tap(p, "Save proposal");
      check(T("saved without the hours: its price is an hour's"), (await gone(p, ".pn-bottom")) && (await has(p, "[data-price]", "$250 an hour")) && /No hours added yet/.test((await words(p, "[data-terms]"))[0]), await words(p, "[data-terms]"));
      await undo(p);
      check(T("Undo: paid once again, with its terms"), (await has(p, "[data-price]", "$15,000 once")) && same((await dealOf("VERA", id)).more, { pays: 1, span: 1 }), (await dealOf("VERA", id)).more);
      await hush(p);
      if (ph) await tap(p, "‹ Pipeline");
      else await esc(p);
      await gone(p, "[data-page-h]");
      const o = await dealOf("VERA", id);
      check(T("...kept as a price paid once"), same([o.once, o.value ?? null, o.start, o.months ?? null], [15000, null, monthAt(T0, 7), null]), [o.once, o.value, o.start, o.months]);

      // A yes with no call ahead: the signature comes next.
      await openDeal(p, "proposal", id);
      await quick(p, "Log call");
      await h1(p, "How did the call with Tom go?");
      await pick(p, "yes");
      await tap(p, "Save call");
      await sheetIs(p, "Did Juniper Field sign?");
      await tap(p, "Not yet");
      const asksSign = await until(p, () => ((e) => /^They signed\s+Follow up/.test(e))([...document.querySelectorAll<HTMLElement>('[data-card="next"] .pn-taps button')].map((b) => b.innerText.trim()).join(" ")));
      check(T("a yes, not signed: They signed comes first, then Follow up"), asksSign, (await cards(p)).find((c) => c.key === "next"));
      await tidy(p, "Said yes");
      await p.context().close();

      // A contract Marcus signed and one that is only out, while Contracts is "Coming soon": where each stands, and no button to a closed page.
      const s = await open("SIGN");
      await go(s);
      check(T("the client signed, and Contracts is coming soon: nothing on Today leads there"), !(await cards(s)).some((c) => c.key.startsWith("sign:")), await cards(s));
      const asked = (await cards(s)).find((c) => c.key === "answer:pg_s1");
      check(T("an introducer answered: read it first"), /^Read what Dana wrote/.test(asked?.t ?? "") && asked?.taps[0] === "Read the answer", asked);
      await s.locator('[data-card="answer:pg_s1"] .pn-did').click();
      check(T("...Already did it: gone, and it stays gone"), (await gone(s, '[data-card="answer:pg_s1"]')) && (await dealOf("SIGN", "pg_s1")).intro.back === true, (await dealOf("SIGN", "pg_s1")).intro);
      await openDeal(s, "proposal", "pg_p2");
      const row = '[aria-label="Your proposal"]';
      check(T("a contract that is out: a line on the deal, no button"), /Contract Sent, not opened yet$/.test(await one(s, row)) && (await s.locator(`${row} button`).count()) === 1, await one(s, row));
      await tidy(s, "A contract that is out");
      await quick(s, "More");
      await sheetIs(s, "What do you want to do with Harrow Foods?");
      check(T("...nor behind More"), !(await words(s, ".pn-bottom button")).some((t) => /contract|proposal/i.test(t)), await words(s, ".pn-bottom button"));
      await s.context().close();

      // The day Contracts opens.
      const q = await open("SIGN", { doors: true });
      await go(q);
      const turn = (await cards(q)).find((c) => c.key === "sign:pg_p1");
      check(T("Contracts open: Today says whose turn it is"), turn?.lab === "Your turn to sign" && turn.t === "Sign your contract with Larkfield Energy." && same(turn.taps, ["Sign the contract", "Pick a day"]), turn);
      await tidy(q, "Your turn to sign");
      await q.locator('[data-card="sign:pg_p1"] .pn-did').click();
      check(T("...Already did it: both have signed, so it asks when work starts"), await sheetIs(q, "When does work start at Larkfield Energy?"), await head(q));
      await esc(q);
      await gone(q, ".pn-bottom");
      await openDeal(q, "proposal", "pg_p2");
      check(T("...and the contract that is out opens from its deal"), /Contract Sent, not opened yet Open$/.test(await one(q, row)) && (await q.locator(`${row} button`).count()) === 2, await one(q, row));
      await q.context().close();
    }

    if (on(5, "The month passed")) {
      const p = await open("PASSED");
      await go(p);
      await p.waitForSelector('[data-card^="moved:"]');
      const c = (await cards(p)).find((k) => k.key.startsWith("moved:"))!;
      check(T("one proposal whose month passed: what happened, what it is now, and They signed first"), same([c.lab, c.t, c.line, c.taps], [`Not signed in ${mon(-1)}`, `Larkfield Energy moved to ${mon(0)}.`, `$12,000 a month now runs from ${mon(0)} to ${mon(5)}.`, ["They signed", "Follow up", "Change date", "Deal is lost"]]), c);
      check(T("...with no Already did it beside four clear answers"), c.did === "", c.did);
      await tidy(p, "The month passed");
      await shot(p, "p-date-passed");
      await tap(p, "Change date");
      check(T("Change month asks for the new one"), await sheetIs(p, "What's the new start date for Larkfield Energy?"));
      await tidy(p, "Change date");
      await pick(p, monthAt(T0, NEAR[2]), ".pn-bottom");
      await tap(p, "Save start date");
      check(T("...and the card is gone"), (await gone(p, '[data-card^="moved:"]')) && (await dealOf("PASSED", "pp_p1")).start === monthAt(T0, NEAR[2]));
      await undo(p);
      await p.waitForSelector('[data-card^="moved:"]');
      await tap(p, "Deal is lost", '[data-card^="moved:"]');
      check(T("Deal is lost asks why"), await h1(p, "Why did Larkfield Energy end?"));
      if (ph) await tap(p, "‹ Pipeline");
      else await esc(p);
      await gone(p, "[data-page-h]");
      await hush(p);
      await tap(p, "They signed", '[data-card^="moved:"]');
      check(T("They signed asks the real start month, this one first"), (await sheetIs(p, "When does work start at Larkfield Energy?")) && (await words(p, ".pn-bottom .pn-choices button"))[0] === mon(0), await words(p, ".pn-bottom .pn-choices button"));
      check(T("...no month is chosen for them, and what is won is said"), (await chosen(p)) === "" && (await has(p, ".pn-signedline", "$12,000 a month for 6 months.")), [await chosen(p), await words(p, ".pn-bottom .pn-signedline")]);
      await tap(p, "Mark as won");
      check(T("...none picked: said, and nothing is won"), (await has(p, ".pn-say", "Pick a start date.")) && (await dealOf("PASSED", "pp_p1")).stage === "proposal", await words(p, ".pn-say"));
      await tidy(p, "They signed");
      await shot(p, "p-they-signed");
      await pick(p, monthAt(T0, 0), ".pn-bottom");
      check(T("...the months it runs, once one is picked"), await has(p, ".pn-signedline", `$12,000 a month from ${mon(0)} to ${mon(5)}.`), await words(p, ".pn-bottom .pn-signedline"));
      await tap(p, "Mark as won");
      const terms = await until(p, () => /Dollars a month/.test(document.querySelector<HTMLElement>(".pl-won")?.innerText ?? ""), undefined, 12_000);
      check(T("...then the terms of the win, started from the deal"), terms && (await p.locator(".pl-won input").first().inputValue()) === "12000" && (await p.locator('.pl-won input[type="month"]').inputValue()) === monthAt(T0, 0), await words(p, ".pl-won"));
      await p.locator(".pl-won-foot button", { hasText: /Save the terms/ }).click();
      await until(p, () => /Saved|terms/i.test(document.querySelector<HTMLElement>(".toast .toast-t")?.innerText ?? ""), undefined, 6000);
      const w1 = await dealOf("PASSED", "pp_p1");
      check(T("...and the deal is won"), w1.stage === "won" && w1.won?.rate === 12000, [w1.stage, w1.won]);
      check(T("...saved, and the sheet is gone"), await gone(p, ".pl-won"));
      if (await p.locator(".pl-won").count()) await esc(p);
      await hush(p);
      // Its own page: what it pays, and no way to end a client by mistake.
      if (ph) await p.locator('.pn-tabs button[data-tab="board"]').click();
      await p.locator(".pn-shut").click();
      await p.locator('.pn-row-open[data-deal="pp_p1"]').click();
      await p.waitForSelector(".pn-dh [data-page-h]");
      check(T("a won deal's page: what it pays, and two things to do"), ((t) => t.includes("$12,000 a month") && t.includes("Change the terms") && t.includes("Open Larkfield Energy"))(await one(p, '[data-card="next"]')), await one(p, '[data-card="next"]'));
      await tidy(p, "A won deal");
      await shot(p, "p-won-deal");
      await quick(p, "More");
      await tap(p, "Move the deal", ".pn-acts");
      check(T("...moved back to a stage, never on hold or lost from here"), (await sheetIs(p, "What stage is Larkfield Energy in?")) && same(await words(p, ".pn-bottom .pn-big"), []), await words(p, ".pn-bottom button"));
      await p.context().close();

      // The second time: out of Best case until they say it is real.
      const two = await open("TWICE");
      await go(two);
      await two.waitForSelector('[data-card^="moved:"]');
      const s = (await cards(two)).find((k) => k.key.startsWith("moved:"))!;
      check(T("its month passed twice: is it still real, and Still real first"), same([s.lab, s.t, s.line, s.taps, s.did], ["Moved 2 times", "Is the Larkfield Energy deal still real?", `$12,000 a month now runs from ${mon(0)} to ${mon(5)}.`, ["Still real", "They signed", "Change date", "Deal is lost"], ""]), s);
      await tidy(two, "The month passed twice");
      await shot(two, "p-moved-twice");
      await openDeal(two, "proposal", "pw_p1");
      check(T("...asked on its own page too, the same way"), await until(two, () => ((e) => /Is this deal still real\?/.test(e) && /Still real/.test(e))(document.querySelector<HTMLElement>('[data-card="next"]')?.innerText ?? "")), await one(two, '[data-card="next"]'));
      await tidy(two, "The month passed twice, on the deal");
      if (ph) await tap(two, "‹ Pipeline");
      else await esc(two);
      await gone(two, "[data-page-h]");
      await today(two);
      await tap(two, "Still real");
      check(T("Still real: asked no more, from this month on"), (await gone(two, '[data-card^="moved:"]')) && ((e) => e.start === monthAt(T0, 0) && e.moved === 2 && e.stage === "proposal")(await dealOf("TWICE", "pw_p1")), await dealOf("TWICE", "pw_p1"));
      check(T("...said with Undo"), /^Work starts in \w+ now\.$/.test(await says(two, /^Work starts/)), await toast(two));
      await undo(two);
      check(T("...Undo asks it again"), await until(two, () => !!document.querySelector('[data-card^="moved:"]')));
      await two.context().close();

      const q = await open("LATE");
      await go(q);
      await q.waitForSelector('[data-card^="group:"]');
      const g = (await cards(q)).find((k) => k.key.startsWith("group:"))!;
      check(T("22 things: three shown, with how many there are"), (await head(q)) === "22 things to do today." && (await words(q, ".pn-after span")).includes("3 of 22") && (await cards(q)).length === 3, await words(q, ".pn-after"));
      check(T("four months that passed together are one card"), same([g.lab, g.t, g.line, g.taps], [`Not signed in ${mon(-1)}`, `4 deals moved to ${mon(0)}.`, "Together they're worth $36,000 a month.", ["Go one by one", `Keep in ${mon(0)}`]]) && g.did === "", g);
      check(T("...with each one's name and price"), same(await words(q, ".pn-group button"), ["Larkfield Energy $12,000", "Harrow Foods $10,000", "Thistlewick Foods $8,000", "Wexcombe Logistics $6,000"]), await words(q, ".pn-group button"));
      await tidy(q, "Four together");
      await shot(q, "p-four-moved", true);
      await tap(q, `Keep in ${mon(0)}`);
      check(T(`Keep in ${mon(0)}: asked no more, all four still counted`), (await gone(q, '[data-card^="group:"]')) && (await deals("LATE")).filter((e) => e.stage === "proposal" && e.start).length === 4, await head(q));
      await undo(q);
      check(T("...Undo"), await until(q, () => !!document.querySelector('[data-card^="group:"]')));
      await tap(q, "Go one by one");
      check(T("Go one by one: the first of the four in its place, with its place in line"), (await until(q, () => document.querySelectorAll('[data-card^="moved:"]').length === 1)) && (await one(q, ".pn-of")) === "1 of 4" && (await head(q)) === "22 things to do today." && (await cards(q)).length === 3, [await words(q, ".pn-of"), await head(q), (await cards(q)).map((k) => k.t)]);
      await tap(q, "See all");
      check(T("...See all shows the 22"), await until(q, () => document.querySelectorAll("section.pn-card[data-card]").length === 22), (await cards(q)).length);
      await tap(q, "Show fewer");
      check(T("...Show fewer folds them back"), await until(q, () => document.querySelectorAll("section.pn-card[data-card]").length === 3));
      await tap(q, "See all");
      // Three old targets, as drawn.
      await tap(q, "Clear old ones");
      check(T("three old targets, all ticked"), (await sheetIs(q, "Clear these old targets?")) && same(await words(q, ".pn-tick .pn-row-t"), ["Birchwell Software 26 days without a note", "Norwood Dental 19 days without a note", "Coppervale Health 15 days without a note"]) && (await words(q, ".pn-big")).includes("Clear 3 targets"), await words(q, ".pn-bottom"));
      await shot(q, "p-clear-old");
      for (const k of [0, 1, 2]) await q.locator(".pn-tick").nth(k).click();
      check(T("...none ticked keeps them all"), await has(q, ".pn-big", "Keep them all"));
      await esc(q);
      await gone(q, ".pn-bottom");
      // Intros.
      if (ph) await q.locator('.pn-tabs button[data-tab="board"]').click();
      await q.locator("[data-intros]").click();
      check(T("the intros have their own page"), await h1(q, "2 intro requests have no answer yet."), await head(q));
      await tidy(q, "Intros");
      await q.context().close();

      const o = await open("OPEN");
      await go(o);
      await tap(o, "Finish 2 proposals", ".pn-after");
      check(T("two proposals never finished: what each one lacks"), (await sheetIs(o, "Which proposal do you want to finish?")) && same((await words(o, ".pn-bottom .pn-tick")).sort(), ["Harrow Foods Add start date", "Pinecrest Labs Add a price"]), await words(o, ".pn-bottom .pn-tick"));
      await shot(o, "p-finish-proposals");
      await esc(o);
      await gone(o, ".pn-bottom");
      if (ph) await o.locator('.pn-tabs button[data-tab="board"]').click();
      await o.locator("[data-intros]").click();
      await h1(o, "2 intro requests have no answer yet.");
      const asks = (await cards(o)).filter((k) => k.key.startsWith("intro:"));
      check(T("an ask: when, who, and three answers"), same(asks.map((k) => [k.lab, k.t, k.taps]), [["Asked 9 days ago", "Did Bea Lund introduce you to anyone?", ["Bea did", "Bea said no"]], ["Asked 8 days ago", "Did Sam Whitlow introduce you to Juniper Field?", ["Nudge Sam", "Sam did", "Sam said no"]]]), asks);
      await tidy(o, "Two asks");
      await shot(o, "p-intros");
      await o.context().close();
    }

    if (on(6, "Back")) {
      const p = await open("VERA");
      await go(p);
      const url = p.url();
      if (ph) {
        await board(p, "reach");
        await p.locator('[data-stage="reach"] button', { hasText: "See 4 more" }).click();
        await p.evaluate(() => scrollTo(0, 260));
        await p.waitForTimeout(150);
      }
      const y = await p.evaluate(() => scrollY);
      const ids = ph ? "pv_t7" : "pv_p1";
      await p.locator(`.pn-deal[data-deal="${ids}"]`).click();
      await p.waitForSelector(".pn-dh [data-page-h]");
      check(T("a deal opens at its top"), ph ? (await p.evaluate(() => scrollY)) === 0 : await p.locator(".pn-side").isVisible());
      await p.waitForTimeout(400);
      await p.goBack();
      check(T("Back goes to the list"), (await gone(p, "[data-page-h]")) && p.url() === url, p.url());
      check(T("...where it was, with focus on the deal"), Math.abs((await p.evaluate(() => scrollY)) - y) < 3 && (await focused(p, `[data-deal="${ids}"]`)), [await p.evaluate(() => scrollY), y, await p.evaluate(() => (document.activeElement as HTMLElement)?.dataset?.deal)]);

      await p.locator(`.pn-deal[data-deal="${ids}"]`).click();
      await p.waitForSelector(".pn-dh [data-page-h]");
      await p.waitForTimeout(400);
      await remind(p);
      await h1(p, "When should Merlin remind you?");
      await p.goBack();
      check(T("Back from a question is the deal"), await until(p, () => !!document.querySelector(".pn-dh")), await head(p));
      await p.waitForTimeout(400);
      await quick(p, "More");
      await p.waitForSelector(".pn-bottom");
      await p.goBack();
      check(T("Back from a sheet closes the sheet alone"), (await gone(p, ".pn-bottom")) && (await p.locator(".pn-dh").isVisible()));
      await p.waitForTimeout(400);
      // Their company's own page, and back.
      const co = await one(p, "[data-page-h]");
      await p.locator(".pn-dh .pn-mark").click();
      check(T("the logo opens the company's own page"), await until(p, (n: string) => !document.querySelector(".pn") && document.body.innerText.includes(n), co, 15_000));
      await p.waitForTimeout(500);
      await p.goBack();
      check(T("...and Back is the same deal"), await has(p, ".pn [data-page-h]", co, 15_000), await head(p));
      await p.waitForTimeout(500);
      if (ph) await tap(p, "‹ Pipeline");
      else await esc(p);
      check(T("...then the list"), await gone(p, "[data-page-h]"));
      if (!ph) {
        await p.locator('.pn-deal[data-deal="pv_m1"]').click();
        await p.waitForSelector(".pn-dh");
        await tap(p, "Change", '[data-card="next"]');
        await h1(p, "When is the call with Priya?");
        await esc(p);
        check(T("Escape goes one step back in the panel"), await h1(p, "Kestrel Bio"));
        // The dimmed board, left of the panel: the menu at the far left stays in use beside it.
        await p.mouse.click(520, 640);
        check(T("a tap outside closes it all, and focus is on the deal it came from"), (await gone(p, ".pn-side")) && (await focused(p, '[data-deal="pv_m1"]')));
        await p.waitForTimeout(300);
        check(T("...with nothing left behind on Back"), p.url() === url);
      }
      await p.context().close();
    }

    if (on(7, "A busy morning, a long list, none, a locked one")) {
      const p = await open("DAY");
      await go(p);
      await p.waitForSelector("section.pn-card[data-card]");
      if (await p.locator(".pn-after button", { hasText: "See all" }).count()) await tap(p, "See all");
      await until(p, () => document.querySelectorAll("section.pn-card[data-card]").length === 5);
      const c = await cards(p);
      check(
        T("the call, the reminder, the check-back, the follow-up and the target, in that order"),
        same(c.map((k) => [k.lab, k.t]), [
          ["Today, 11:30 PM", "Call with Priya at Kestrel Bio."],
          ["Reminder", "Send Priya the case study."],
          ["Due today", "Check back with Millbrook AI."],
          ["Due today", "Follow up with Dana at Harborline Data."],
          ["Not started", "Write your first note to Alderbrook Labs."],
        ]),
        c.map((k) => [k.lab, k.t]),
      );
      await tidy(p, "A busy morning");
      await shot(p, "p-busy-morning", true);
      await p.locator('[data-card^="ask:"] .pn-taps button', { hasText: "They replied" }).click();
      check(T("They replied moves it to Replied"), (await until(p, () => !document.querySelector('[data-card^="ask:"]'))) && (await savedAs("DAY", "pd_s1", (d) => d.stage === "replied")));
      await p.context().close();

      const m = await open("MANY");
      const t = Date.now();
      await go(m);
      await m.waitForSelector("section.pn-card[data-card]");
      const ms = Date.now() - t;
      check(T("500 deals: the page is there in under 12 seconds on a slow machine"), ms < 12_000, ms);
      const n = Number((await head(m)).split(" ")[0].replace(/,/g, ""));
      check(T("...three cards of many"), n > 100 && (await cards(m)).length === 3 && (await words(m, ".pn-after span"))[0] === `3 of ${n}`, [await head(m), await words(m, ".pn-after span")]);
      if (ph) await m.locator('.pn-tabs button[data-tab="board"]').click();
      const stage = ph ? "[data-stage]" : '[data-col="reach"]';
      await m.waitForSelector(`${stage} .pn-deal`);
      await tidy(m, "500 deals");
      const more = m.locator(`${stage} button`, { hasText: /^See \d+ more$/ }).first();
      const left = Number((await more.innerText()).match(/\d+/)![0]);
      await more.click();
      check(T(`See ${left} more draws them all`), await until(m, ([s, k]: [string, number]) => document.querySelectorAll(`${s} .pn-deal`).length === k, [stage, left + 3], 10_000));
      await m.context().close();

      const e = await open("NEW");
      await go(e);
      check(T("no deals: the first one, two ways to add it"), (await head(e)) === "See your next step every day." && (await has(e, ".pn-firstcard h2", "Which company do you want to work with?")) && same(await words(e, ".pn-firstcard button"), ["Add a deal", "See companies that fit"]) && !(await words(e, ".pn-tools, .pn-find")).length, await words(e, ".pn-firstcard"));
      await tidy(e, "No deals yet");
      await shot(e, "p-no-deals");
      await tap(e, "Add a deal", ".pn-firstcard");
      await e.waitForSelector('[role="dialog"] input');
      await e.locator('[role="dialog"] input').first().click();
      await e.keyboard.type("Alderb", { delay: 40 });
      await e.getByText("Alderbrook Labs").first().click();
      await e.locator('[role="dialog"] button', { hasText: "Add deal" }).click();
      check(T("...and the deal's own page opens"), await has(e, ".pn-dh [data-page-h]", "Alderbrook Labs", 15_000), await head(e));
      await tidy(e, "A new deal");
      await e.context().close();

      const f = await open("FREE");
      await go(f);
      await f.waitForSelector("section.pn-card[data-card]");
      const said = `${(await cards(f)).map((k) => `${k.t} ${k.line}`).join(" ")} ${await f.evaluate(() => document.querySelector<HTMLElement>(".pn")!.innerText)}`;
      check(T("a locked company is never named"), /A SaaS company/.test(said) && !/Alderbrook|Harborline|Kestrel/.test(said), said);
      await tidy(f, "Locked companies");
      if (ph) await f.locator('.pn-tabs button[data-tab="board"]').click();
      await board(f, "sent");
      await f.locator('.pn-deal[data-deal="pf_s1"]').click();
      check(T("...nor on its deal's page"), (await has(f, ".pn-dh [data-page-h]", "A SaaS company")) && (await words(f, ".pn-quick button")).every((t) => t !== "Email") && !/Harborline/.test(await f.evaluate(() => document.body.innerText)));
      await tidy(f, "A locked deal");
      await shot(f, "p-locked-deal");
      await f.context().close();

      // Two tabs: what one closed, the other can't act on; it says so and shows what is there now.
      const a = await open("DAY");
      await go(a);
      await a.waitForSelector('[data-card^="remind:"], [data-card^="start"], section.pn-card');
      await api("DAY", { type: "pipeline.lose", id: "pd_m1", stage: "lost", why: "price", backOn: dayOf(T0 + 90 * DAY), today: dayOf(T0) });
      const callCard = a.locator('[data-card^="call:"] .pn-did');
      await callCard.click();
      await a.waitForTimeout(300);
      if (await a.locator(".pn-choices").count()) {
        await pick(a, "again");
        await tap(a, "Save call");
      }
      check(T("a deal closed in another tab: said, and the page catches up"), await until(a, () => !document.querySelector('[data-card^="call:"]') || /closed|gone|already|again/i.test(document.querySelector<HTMLElement>(".pn-say, .toast-t")?.innerText ?? ""), undefined, 10_000), [await words(a, ".pn-say, .toast-t"), await head(a)]);
      await a.context().close();

      // A clock whose day is not the server's: "tomorrow" is the member's own.
      const h = new Date().getUTCHours();
      const tz = h < 10 ? "Pacific/Pago_Pago" : "Pacific/Kiritimati";
      const local = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(ms));
      const z = await open("LATE", { tz });
      await go(z);
      await openDeal(z, "proposal", "pl_u1").catch(async () => {
        await z.locator("button:visible", { hasText: /^See \d+ more$/ }).last().click();
        await z.locator('.pn-deal[data-deal="pl_u1"]').click();
      });
      await remind(z);
      await h1(z, "When should Merlin remind you?");
      await tap(z, "Remind me tomorrow");
      await gone(z, ".pn-choices");
      const tomorrow = (await dealOf("LATE", "pl_u1")).remind?.day;
      check(T(`"Tomorrow" is the member's own day (${tz})`), tomorrow === local(Date.now() + DAY) && local(Date.now()) !== dayOf(Date.now()), [tomorrow, local(Date.now() + DAY), dayOf(Date.now())]);
      await z.context().close();
    }

    if (on(8, "What was typed is kept, a small price, and no connection")) {
      const p = await open("VERA");
      await go(p);
      await openDeal(p, "meeting", "pv_m1");
      const outside = () => p.locator(".pn-scrim, .pn-bottom-scrim").last().click({ position: { x: 5, y: 5 } });
      await tap(p, "+ Add a note");
      await sheetIs(p, "Add a note.");
      await p.locator(".pn-bottom textarea").fill("Budget is set in January");
      await outside();
      check(T("a tap beside a note closes it"), await gone(p, ".pn-bottom"));
      await tap(p, "+ Add a note");
      await sheetIs(p, "Add a note.");
      check(T("...and the words are there again"), (await p.locator(".pn-bottom textarea").inputValue()) === "Budget is set in January", await p.locator(".pn-bottom textarea").inputValue());
      await tap(p, "Save note");
      await until(p, () => document.querySelector<HTMLElement>(".pn-note")?.innerText === "Budget is set in January");
      await tap(p, "+ Add a note");
      await sheetIs(p, "Add a note.");
      check(T("...once, and gone when saved"), (await p.locator(".pn-bottom textarea").inputValue()) === "");
      await esc(p);
      await gone(p, ".pn-bottom");
      await quick(p, "Log call");
      await h1(p, "How did the call with Priya go?");
      await pick(p, "time");
      await p.locator("textarea").fill("Back in two weeks");
      if (ph) await tap(p, "‹ Kestrel Bio");
      else await esc(p);
      await p.waitForSelector(".pn-dh");
      await quick(p, "Log call");
      await h1(p, "How did the call with Priya go?");
      check(T("a call half written is there again too, answer and words"), (await chosen(p)) === "Needs time" && (await p.locator("textarea").inputValue()) === "Back in two weeks", await chosen(p));
      if (ph) await tap(p, "‹ Kestrel Bio");
      else await esc(p);
      await p.waitForSelector(".pn-dh");

      await p.locator("[data-price]").click();
      await sheetIs(p, "What will you charge Kestrel Bio?");
      await p.locator(".pn-money input").fill("9");
      await tap(p, "Save price");
      check(T("$9 a month: asked once, never saved in silence"), /Is that \$9 a month\?/.test(await p.evaluate(() => document.querySelector<HTMLElement>(".pn-bottom")!.innerText)) && (await dealOf("VERA", "pv_m1")).value === 9000);
      await tidy(p, "A small price");
      await tap(p, "Change it");
      await p.locator(".pn-money input").fill("9k");
      await tap(p, "Save price");
      check(T("...changed and saved"), (await gone(p, ".pn-bottom")) && (await has(p, "[data-price]", "$9,000")));

      // The smallest phones: nothing runs over or out.
      if (ph) {
        for (const small of [360, 320]) {
          await p.setViewportSize({ width: small, height: 640 });
          await p.waitForTimeout(300);
          await tidy(p, `One deal on a ${small} phone`);
          const over = await p.evaluate(() => {
            const [a, b] = [".pn-dh [data-page-h]", ".pn-seat"].map((s) => document.querySelector(s)!.getBoundingClientRect());
            return Math.round(a.bottom - b.top);
          });
          check(T(`...the seat stands under the name on ${small}`), over <= 1, over);
          await remind(p);
          await h1(p, "When should Merlin remind you?");
          await tidy(p, `Remind me on a ${small} phone`);
          await tap(p, "‹ Kestrel Bio");
          await p.waitForSelector(".pn-dh");
          await p.locator("[data-price]").click();
          await sheetIs(p, "What will you charge Kestrel Bio?");
          await tidy(p, `The price on a ${small} phone`);
          await esc(p);
          await gone(p, ".pn-bottom");
        }
        await p.setViewportSize({ width: w, height: 844 });
      }

      // No connection: a sheet whose code can't be had says so where it stands, and the page stays.
      await p.waitForLoadState("networkidle").catch(() => {});
      await p.context().setOffline(true);
      await quick(p, "Email");
      const frame = await until(p, () => /Try again/.test([...document.querySelectorAll<HTMLElement>('[role="dialog"]')].map((d) => d.innerText).join(" ")), undefined, 25_000);
      const there = await p.locator(".pn").count();
      await p.context().setOffline(false);
      check(T("no connection: the note says so, and Pipeline is still there"), frame && there === 1 && !(await p.evaluate(() => /This page hit a problem/.test(document.body.innerText))), await p.evaluate(() => document.body.innerText.slice(0, 200)));
      if (frame) {
        await p.locator('[role="dialog"] button', { hasText: "Try again" }).first().click();
        check(T("...back online, Try again opens it"), await until(p, () => /Priya/.test(document.querySelector<HTMLElement>('.mn-sheet, [role="dialog"]:last-of-type')?.innerText ?? ""), undefined, 15_000), await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].map((d) => d.innerText.slice(0, 200))));
      }
      errors.splice(0, errors.length, ...errors.filter((e) => !/Loading chunk|ERR_INTERNET|Failed to fetch|Loading CSS/.test(e)));
      await p.context().close();
    }

    if (on(9, "An open page and a deal that moved since")) {
      const p = await open("VERA");
      const id = "pv_r1";
      const { company, stage: left } = await dealOf("VERA", id);
      const page = async () => {
        await p.goto(`${BASE}/?c=${encodeURIComponent(company)}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
        await p.waitForSelector(".cop-moreb", { timeout: 40_000 });
      };
      const stages = async () => {
        await page();
        await p.click(".cop-moreb");
        await p.locator('[role="menuitem"]', { hasText: "Change the deal" }).click();
        await p.waitForSelector('[data-co-deal] [data-move][aria-checked="true"]');
        return p.locator('[data-co-deal] [data-move][aria-checked="true"]').getAttribute("data-move");
      };
      // Part 4 leaves this deal at Proposal, and run alone it is at Replied: the page shows where it is, then it goes to Replied.
      const shown = await stages();
      check(T("the page shows the stage the deal is at"), shown === left, [shown, left]);
      if (left !== "replied") {
        await api("VERA", { type: "pipeline.move", id, stage: "replied", from: left });
        await stages();
      }
      // The deal goes back to Sent in another tab. This page still shows Replied.
      await api("VERA", { type: "pipeline.move", id, stage: "sent", from: "replied" });
      const meet = p.locator('[data-co-deal] [data-move="meeting"]');
      await meet.click();
      if (off) check(T("moved in another tab: the tap here moves it, as it always did"), (await says(p, /^Moved to Meeting/)) && (await dealOf("VERA", id)).stage === "meeting", await dealOf("VERA", id));
      else {
        check(T("moved in another tab: the first tap says the deal changed"), /changed on another device/.test(await says(p, /changed on another device/)) && (await dealOf("VERA", id)).stage === "sent");
        check(T("...the page reads it again and shows where it is"), await until(p, () => !!document.querySelector('[data-co-deal] [data-move="sent"][aria-checked="true"]')));
        await meet.click();
        check(T("...and the same tap then goes through"), /^(Moved to Meeting|Your next call|Merlin reminds)/.test(await says(p, /^(Moved to Meeting|Your next call|Merlin reminds)/)) && (await dealOf("VERA", id)).stage === "meeting", (await dealOf("VERA", id)).stage);
      }
      // The terms of a win, saved twice from the one sheet.
      await api("VERA", { type: "pipeline.move", id, stage: "won", from: "meeting" });
      await page();
      await p.click('[data-co-go="terms"]');
      await p.waitForSelector(".pl-won");
      const terms = async (rate: string) => {
        await p.locator(".pl-won input").first().fill(rate);
        await p.locator(".pl-won-foot button", { hasText: /Save the terms/ }).click();
        for (const end = Date.now() + 8000; Date.now() < end; await p.waitForTimeout(120)) if ((await dealOf("VERA", id)).won?.rate === Number(rate)) return true;
        return false;
      };
      check(T("a win's terms are saved"), await terms("9000"), await words(p, ".pl-won .mn-warn"));
      check(T("...and changed in the same open sheet"), (await p.locator(".pl-won").count()) === 1 && (await until(p, () => !document.querySelector<HTMLButtonElement>(".pl-won-foot button:last-child")?.disabled)) && (await terms("9500")), await words(p, ".pl-won .mn-warn"));
      if (!off) {
        // Other terms saved meanwhile: said once, then the sheet's own go in.
        await api("VERA", { type: "pipeline.won", id, pricing: "monthly", rate: "7000" });
        await p.locator(".pl-won input").first().fill("9800");
        await p.locator(".pl-won-foot button", { hasText: /Save the terms/ }).click();
        check(T("other terms saved meanwhile: said, and nothing replaced"), (await has(p, ".pl-won .mn-warn", "Nothing was saved because this deal changed on another device.")) && (await dealOf("VERA", id)).won.rate === 7000, await words(p, ".pl-won .mn-warn"));
        await until(p, () => !document.querySelector<HTMLButtonElement>(".pl-won-foot button:last-child")?.disabled);
        check(T("...and saved on the next tap"), await terms("9800"), await words(p, ".pl-won .mn-warn"));
      }
      await p.context().close();

      // Another tab of Pipeline starts at its top. On a computer Today and the board are one page, and Money is the only other one (RN_MONEY).
      if (!off && ph) {
        const q = await open("VERA");
        await q.setViewportSize({ width: w, height: 520 });
        await go(q);
        const top = () => q.evaluate(() => Math.round(scrollY));
        const down = () => q.evaluate(() => scrollTo(0, 240));
        await down();
        const was = await top();
        await q.locator('.pn-tabs button[data-tab="board"]').click();
        await q.waitForTimeout(400);
        check(T("another tab starts at its top"), was > 100 && (await top()) === 0, [was, await top()]);
        await q.context().close();
      }
    }

    check(T("no page error, and no answer of 500 or more"), errors.length === 0, errors.slice(0, 5));
    const cold = log.split("\n").filter((l) => /^COLD PASS |Error:|⨯/.test(l));
    check(T("nothing went wrong on the server"), cold.length === 0, cold.slice(0, 4));
  } catch (e) {
    check(T("the walk"), false, [String((e as Error).stack ?? e).slice(0, 700), errors.slice(0, 3), log.slice(-300)]);
  } finally {
    server.kill("SIGKILL");
    await new Promise((r) => setTimeout(r, 300));
    rmSync(dir, { recursive: true, force: true });
  }
}
/** The same day of the month, `n` months on (or that month's last day). */
function monthsOn(day: string | undefined, n: number): boolean {
  const d = new Date(T0);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  return day === new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last))).toISOString().slice(0, 10);
}

await main();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
