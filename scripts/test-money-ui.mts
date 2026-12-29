/**
 * Money's screens in a real browser (RN_MONEY=1 on top of RN_PIPE2=1, app/post/ui3/work/money, owner-approved Dec 24, 2026):
 * the built app at 390 and 1280, on made-up members (scripts/moneyWorlds.mts, scripts/moneyApp.mts). The money rules are
 * scripts/test-money.mts and scripts/test-money-store.mts. Here every number and sentence on a screen is held against the same
 * code run in this process on the same records, before a tap and after it, and against what the server then has.
 *
 *   sweep     every kind of member: Money, 12 months and one client, word for word and dollar for dollar
 *   hand      the three ways in, and a client added by hand until the money shows
 *   sow       an SOW uploaded, read, checked and kept; a file that can't be read says why
 *   ask       Claude or ChatGPT: the words to say, copied
 *   goal      a goal set, raised later, cleared, and Undo
 *   changed   a new price, a pause, back on, a renewal, each with its Undo or its way back
 *   day       a last day: the two days that are ready, one long past, changed again, "They are staying"
 *   renewal   the choices and the note; a retainer after a project
 *   won       a deal won on the board counts at once; "Looks right", "Change it", "It's extra work", what is missing; five on one card
 *   signed    said yes and not signed yet: one tap; new terms in place of what a client pays, or on top
 *   pause     changed while it runs and after it is over
 *   many      24 clients on one card, one line each; "See them"; "Show all"
 *   later     "Pick a day" puts a card away, never past the last day it is any use, and Undo brings it back
 *   keys      the chart by keyboard, a sheet's Escape, the ring for the keyboard only
 *   terms     a detail fixed, a client taken off the list, an Undo that can't be, a contract that ended
 *   fast      a tap shows at once, and goes back with a plain sentence when it never arrived
 *   moved     a deal whose month passed once, several together, and one that passed twice
 *   back      Back one step at a time, to where the page was
 *
 * On every screen: nothing wider than the page, words that fit, type of 12 pixels or more in six sizes, words that can be read
 * on what is behind them, taps of 44 pixels on a phone, a name on every button, short cards, no sentence twice, no long dash.
 *
 *   npm run build && MONEYUI_PORT=7741 npx tsx scripts/test-money-ui.mts
 *   MONEYUI_W=390   that width alone          MONEYUI_ONLY=goal,day   those walks
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { applyMoney } from "../lib/moneyBook";
import { moneyPage } from "../lib/moneyPage";
import type { ClientView, MoneyOp, MoneyPage, MoneySource, PlanChoice } from "../lib/moneyTypes";
import { dollars as usd, monthlyPay } from "../lib/moneyWords";
import { renewalPlan } from "../lib/moneyPlan";
import { READ_MAX_BYTES } from "../lib/proposals/reader";
import { chromium, moneyApp, READER, type MoneyApp } from "./moneyApp.mts";
import { moneyToken, nowOf, worldOf } from "./moneyWorld.mts";
import { WORLDS } from "./moneyWorlds.mts";
import { SAMPLES, pdfOf, pictureOf } from "./sow-samples.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.MONEYUI_PORT ?? 0);
const list = (v: string | undefined) => new Set((v ?? "").split(",").filter(Boolean));
const ONLY = list(process.env.MONEYUI_ONLY);
const WIDTHS = [390, 1280].filter((w) => !process.env.MONEYUI_W || Number(process.env.MONEYUI_W) === w);
/** Pages open at the same time. */
const AT_ONCE = 4;
let passed = 0;
let failed = 0;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- what is on the screen ---------- */

/** Money itself, as it reads. Run in the page. */
const readHome = () => {
  const t = (e: Element | null | undefined) => (e as HTMLElement | null)?.innerText.replace(/\s+/g, " ").trim() ?? "";
  const all = (s: string, in_: ParentNode = document) => [...in_.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length);
  // A long name is cut on the screen, and whole for a screen reader.
  const name = (e: HTMLElement) => t(e.querySelector(".mo-cut .w-sr") ?? e.querySelector(".n b") ?? e.querySelector(".who > span:last-child"));
  const row = (e: HTMLElement) => [name(e), t(e.querySelector(".n small")), t(e.querySelector(".v"))];
  const cells = (e: HTMLElement) => [name(e), ...[...e.querySelectorAll("td")].map(t)];
  return {
    title: t(all(".mo h1")[0]),
    line: t(all(".mo-line.strong")[0]),
    sums: all(".mo-pairs .mo-n").map(t),
    tiles: all(".mo-tiles .mo-card").map((e) => [...e.children].map(t)),
    moves: all("[data-move]").map((e) => ({ kind: e.dataset.move, label: t(e.querySelector(".mo-lab")), title: t(e.querySelector("h2")), line: t(e.querySelector(".mo-line")), taps: all(".mo-acts button", e).map(t) })),
    quiet: all(".mo-quiet").map((e) => t(e.querySelector("span") ?? e.querySelector("button"))),
    clients: all(".mo-cl[data-client]").filter((e) => !e.closest("[data-past]")).map(row),
    past: all("[data-past] .mo-cl[data-client]").map(row),
    table: all(".mo-table:not([data-past]) tbody tr").map(cells),
    gone: all(".mo-table[data-past] tbody tr").map(cells),
  };
};
type Home = ReturnType<typeof readHome>;

/** What it has to read, from the page the engine makes. */
function homeOf(x: MoneyPage, ph: boolean): Home {
  const live = x.months.some((m) => m.best > 0);
  const cut = <T,>(l: T[], n: number) => (l.length > n + 1 ? l.slice(0, n) : l);
  // A computer has room for two beside the chart; the table's own column says the others.
  const cards = ph ? x.moves : x.moves.slice(0, 2);
  const rest = ph ? [] : x.moves.slice(2).filter((m) => !m.client || !x.clients.slice(0, 10).some((c) => c.id === m.client && c.next));
  // Someone a card still asks about ("Are you still working with …?") is no past client yet.
  const asked = new Set(cardsNow(x).filter((m) => m.kind === "still").map((m) => m.client));
  const over = x.past.filter((c) => !asked.has(c.id));
  const ends = (c: ClientView) => (c.type === "Project" && c.committedTo ? `Ends ${c.committedTo.words}` : (c.committedTo?.words ?? "None"));
  // One who needs pay and stands on the list in sight has "Add pay" on its own row; a won deal has its card.
  const carded = new Set(cardsNow(x).filter((m) => m.kind === "won").map((m) => m.deal));
  const need = x.needPay.filter((c) => !carded.has(c.id));
  const asks = !!x.needPayWords && x.clients.length > 0 && !(need.length === 1 && cut(x.clients, ph ? 8 : 10).some((c) => c.id === need[0].id));
  const row = (c: ClientView) => [c.face.name, c.line, c.pay ? `${c.amount} ${c.per}`.trim() : "Add pay"];
  return {
    title: x.head.title,
    line: x.head.line ?? "",
    sums: live ? [usd(x.sum.committed), usd(x.sum.best)] : [],
    tiles: ph || !live ? [] : x.tiles.map((t) => [t.label, t.line ? `${t.value} ${t.line}` : t.value]),
    moves: cards.map((m) => ({ kind: m.kind, label: m.label, title: m.title, line: m.line ?? "", taps: m.buttons.map((b) => b.label) })),
    quiet: [...rest.map((m) => m.title), ...(x.more ? [x.more.words] : []), ...(asks ? [`${x.needPayWords}.`] : []), ...(x.uncounted ? [x.uncounted.words] : [])],
    clients: ph ? cut(x.clients, 8).map(row) : [],
    past: ph ? cut(over, 3).map(row) : [],
    table: ph ? [] : cut(x.clients, 10).map((c) => [c.face.name, c.pay ? c.type : "", monthlyPay(c.pays), c.pay ? ends(c) : "", c.pay ? (c.optOut?.words ?? "None") : "", !c.pay ? "Add pay" : (c.next?.label ?? "")]),
    gone: ph ? [] : cut(over, 5).map((c) => [c.face.name, c.pay ? c.type : "", monthlyPay(c.pays), c.lastDays[0]?.words ?? "", "Something changed"]),
  };
}

/** What every screen keeps. Run in the page: what is wrong, in words. */
const untidy = (phone: boolean): string[] => {
  const out: string[] = [];
  const up = [...document.querySelectorAll<HTMLElement>(".mo-sheet")].pop() ?? document.querySelector<HTMLElement>(".mo")!;
  const seen = (e: Element) => e.getClientRects().length > 0 && !e.closest(".w-sr");
  const all = (s: string) => [...up.querySelectorAll<HTMLElement>(s)].filter(seen);
  const t = (e: Element) => (e as HTMLElement).innerText?.replace(/\s+/g, " ").trim() ?? e.textContent?.trim() ?? "";
  const wide = document.documentElement.scrollWidth - innerWidth;
  if (wide > 0) out.push(`the page is ${wide}px too wide`);
  for (const e of all("*")) {
    const r = e.getBoundingClientRect();
    if (r.width > 1 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest("svg")) {
      out.push(`${e.tagName}.${String(e.className).slice(0, 30)} runs off the page`);
      break;
    }
  }
  if (up.classList.contains("mo-sheet") && phone && Math.abs(up.getBoundingClientRect().bottom - innerHeight) > 1) out.push("the sheet stops above the bottom edge");

  /* taps */
  for (const b of all("button, a[href], input, select, textarea, [role=slider]")) {
    const name = (b.getAttribute("aria-label") ?? (b as HTMLInputElement).labels?.[0]?.innerText ?? t(b)).trim();
    if (!name) out.push(`a ${b.tagName} with no name (${b.className})`);
    if (b.classList.contains("mo-file")) continue;
    const r = b.getBoundingClientRect();
    if (phone && (r.width < 43.5 || r.height < 43.5)) out.push(`"${name.slice(0, 40)}" is ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (b.tagName === "BUTTON" && b.scrollWidth > b.clientWidth + 1) out.push(`"${name.slice(0, 40)}" is cut at its side`);
    if (b.matches("input.mo-in") && r.height < 49.5) out.push(`the box "${name.slice(0, 40)}" is ${Math.round(r.height)} tall`);
    if (b.matches(".mo-b, .mo-seg button, .mo-ch > button")) {
      const words = document.createRange();
      words.selectNodeContents(b);
      const w = words.getBoundingClientRect();
      if (Math.abs(w.left - r.left - (r.right - w.right)) > 8) out.push(`"${name.slice(0, 40)}" stands to one side of its button`);
    }
  }
  if (all(".mo-ch").some((e) => getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)")) out.push("something is painted behind a row of choices");

  /* type and color */
  type C = [number, number, number, number];
  const parse = (c: string): C => {
    const n = (c.match(/-?[\d.]+(?:e-?\d+)?%?/g) ?? []).map((x) => (x.endsWith("%") ? parseFloat(x) / 100 : parseFloat(x)));
    if (/^color\(srgb/.test(c)) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
    return n.length < 3 ? [0, 0, 0, 0] : [n[0], n[1], n[2], n[3] ?? 1];
  };
  const over = (a: C, b: C): C => [0, 1, 2].map((k) => a[k] * a[3] + b[k] * (1 - a[3])).concat(1) as C;
  const lum = (c: C) => [0, 1, 2].map((k) => c[k] / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, k) => s + v * [0.2126, 0.7152, 0.0722][k], 0);
  const ratio = (a: C, b: C) => ((x, y) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05))(lum(a), lum(b));
  const behind = (e: Element): C | null => {
    const stack: C[] = [];
    for (let x: Element | null = e; x; x = x.parentElement) {
      const s = getComputedStyle(x);
      if (s.backgroundImage !== "none") return null;
      const c = parse(s.backgroundColor);
      if (c[3] > 0) stack.push(c);
      if (c[3] >= 1) break;
    }
    return stack.reduceRight<C>((b, a) => over(a, b), [255, 255, 255, 1]);
  };
  const sizes = new Set<number>();
  const pale = (e: Element, ink: C, back: C | null, what: string) => {
    if (!back || e.closest(":disabled, [aria-disabled=true]")) return;
    const s = getComputedStyle(e);
    const px = parseFloat(s.fontSize);
    const need = px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    const r = ratio(over(ink, back), back);
    if (r < need - 0.02) out.push(`"${what.slice(0, 30)}" is ${r.toFixed(1)} to 1 on what is behind it`);
  };
  for (const e of [...up.querySelectorAll<HTMLElement>("*")].filter((x) => seen(x) && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))) {
    if (e.closest(".m-logo, select, option")) continue;
    const s = getComputedStyle(e);
    sizes.add(Math.round(parseFloat(s.fontSize) * 10) / 10);
    if (e instanceof SVGTextElement) {
      // Drawn over the shapes before it: the last one under its middle is what is behind it.
      const b = e.getBBox();
      const at = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2);
      let back = behind(e.closest("svg")!);
      for (const p of e.closest("svg")!.querySelectorAll<SVGGeometryElement>("path, rect")) {
        if (!(p.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) || !back) continue;
        const f = getComputedStyle(p);
        if (f.fill === "none" || !p.isPointInFill(at)) continue;
        const c = parse(f.fill);
        back = over([c[0], c[1], c[2], c[3] * parseFloat(f.fillOpacity) * parseFloat(f.opacity)], back);
      }
      pale(e, parse(s.fill), back, e.textContent ?? "");
    } else pale(e, parse(s.color), behind(e), t(e));
  }
  for (const e of all("input[placeholder], textarea[placeholder]")) if (!(e as HTMLInputElement).value) pale(e, parse(getComputedStyle(e, "::placeholder").color), behind(e), (e as HTMLInputElement).placeholder);
  const odd = [...sizes].filter((s) => ![12, 14, 16, 18, 20, 28, 40].includes(s));
  if (odd.length) out.push(`type sizes ${odd.join(", ")}`);

  /* words */
  const said = all("h1, h2, .mo-line, .mo-foot").map(t).filter(Boolean);
  const twice = said.filter((s, i) => s.length > 12 && said.indexOf(s) !== i);
  if (twice.length) out.push(`said twice: ${twice[0]}`);
  for (const s of said) if (/^(It|This)\b(?! (company|deal|person|client)\b)/.test(s)) out.push(`opens with a bare word: ${s}`);
  for (const c of all(".mo-card")) {
    const lines = [...c.querySelectorAll(":scope > .mo-line")].filter(seen).map(t);
    if (lines.length > 1) out.push(`a card with ${lines.length} lines`);
    for (const l of lines) if (l.split(" ").length > 12) out.push(`${l.split(" ").length} words: ${l}`);
  }
  for (const b of all(".mo-acts button, .mo-b")) if (t(b).split(" ").length > 5) out.push(`a long button: ${t(b)}`);
  // The made-up company "Millbrook AI" is a name. A lone short dash in the schedule is a month with nothing in it.
  const words = up.innerText.replace(/Millbrook AI/g, "Millbrook");
  if (/\u2014/.test(words) || /\S \u2013|\u2013 \S/.test(words.replace(/[\t\n]/g, "|"))) out.push(`a long dash: ${words.match(/.{0,30}[\u2013\u2014].{0,30}/)?.[0]}`);
  if (/\bAI\b/.test(words)) out.push(`"AI": ${words.match(/.{0,30}\bAI\b.{0,30}/)?.[0]}`);
  if (/\b(undefined|null|NaN|Infinity)\b|\[object/.test(words)) out.push(`code in the words: ${words.match(/.{0,30}(undefined|null|NaN|Infinity|\[object).{0,30}/)?.[0]}`);
  return [...new Set(out)];
};

/* ---------- the same member in this process ---------- */

let taps = 0;
/** Every card there is: those on Money, and those behind "See them". */
const cardsNow = (x: MoneyPage) => [...x.moves, ...(x.more?.moves ?? [])];

/** Every tap made on the screen is made here too, by the code the server runs: the page it comes to is what the screen must say. */
class Twin {
  /** The sentence that answered the last tap. */
  said = "";
  constructor(public s: MoneySource) {}
  get page(): MoneyPage {
    return moneyPage(this.s);
  }
  tap(op: MoneyOp): this {
    const r = applyMoney(this.s, op, { id: `twin${++taps}`, at: new Date(nowOf(this.s.today)).toISOString() });
    if (!r.ok) throw new Error(`${op.op} is refused here: ${r.say}`);
    this.s = r.source;
    this.said = r.say;
    return this;
  }
  who(name: string): ClientView {
    const x = this.page;
    const c = [...x.clients, ...x.past].find((v) => v.face.name === name);
    if (!c) throw new Error(`${name} is not on the list`);
    return c;
  }
}

/* ---------- one walk ---------- */

class Walk {
  twin: Twin;
  p: any;
  constructor(
    public app: MoneyApp,
    public name: string,
    public key: string,
    public w: number,
  ) {
    this.twin = new Twin(app.source(key));
  }
  get ph() {
    return this.w < 600;
  }
  get cookie() {
    return `rn_table=${moneyToken(this.key)}`;
  }
  check(name: string, ok: unknown, detail?: unknown) {
    if (ok) passed++;
    else failed++;
    console.log(`${ok ? "PASS" : "FAIL"} ${this.w} ${this.name}: ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
  }
  async open(o: { money?: boolean; reduced?: boolean } = {}) {
    this.p = await this.app.open(this.key, this.w, o);
  }
  /** How far down the page is: its main column on a computer, the window on a phone. */
  place(): Promise<number> {
    return this.p.evaluate(() => scrollY + (document.querySelector(".mo")?.closest("main")?.scrollTop ?? 0));
  }
  until(f: (a: any) => unknown, a?: unknown, ms = 8_000): Promise<boolean> {
    return this.p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false);
  }
  /** The words of each visible one. */
  words(sel: string): Promise<string[]> {
    return this.p.evaluate((s: string) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, " ").trim()), sel);
  }
  /** Names, whole: a long one is cut on the screen and whole for a screen reader. */
  names(sel: string): Promise<string[]> {
    return this.p.evaluate((q: string) => [...document.querySelectorAll<HTMLElement>(q)].filter((e) => e.getClientRects().length).map((e) => (e.querySelector(".w-sr") ?? e).textContent!.trim()), sel);
  }
  async one(sel: string) {
    return (await this.words(sel))[0] ?? "";
  }
  /** A visible one with exactly these words, soon. */
  has(sel: string, text: string, ms?: number) {
    return this.until(([s, t]: string[]) => [...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length && e.innerText.replace(/\s+/g, " ").trim() === t), [sel, text], ms);
  }
  gone(sel: string, ms?: number) {
    return this.until((s: string) => ![...document.querySelectorAll<HTMLElement>(s)].some((e) => e.getClientRects().length), sel, ms);
  }
  title(t: string) {
    return this.has(".mo h1:not(.w-sr)", t);
  }
  sheet(t: string) {
    return this.has(".mo-sheet h2", t);
  }
  async tap(text: string | RegExp, inside = ".mo") {
    const re = typeof text === "string" ? new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) : text;
    await this.p.locator(`${inside} button:visible`, { hasText: re }).first().click();
  }
  async type(label: string, v: string) {
    const box = this.p.getByLabel(label, { exact: true }).first();
    await box.fill(v);
    await box.blur();
  }
  /** The device's own date field. */
  async day(label: string, v: string) {
    await this.p.locator(`.mo input[type=date][aria-label="${label}"]:visible`).first().fill(v);
  }
  async tidy(where: string) {
    // A sheet that is still sliding in is measured once it is there.
    await this.p.evaluate(() => Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1200))]));
    const bad = await this.p.evaluate(untidy, this.ph);
    const seen: string[] = await this.p.evaluate(() => [...document.querySelectorAll(".mo *")].filter((e) => !e.closest(".m-logo, .cf, .cf-picked")).map((e) => [...e.classList]).filter((l) => l.every((c) => c.startsWith("mo-") || !c.includes("-"))).flat());
    for (const c of seen) if (!c.includes("-")) worn.add(c);
    this.check(`${where}: fits, reads and taps as it should`, !bad.length, bad);
  }
  /** Money reads exactly what the engine's page says. */
  async home(where: string, page = this.twin.page) {
    const want = homeOf(page, this.ph);
    let got: Home | null = null;
    for (const end = Date.now() + 8_000; Date.now() < end; await this.p.waitForTimeout(100)) {
      got = (await this.p.evaluate(readHome)) as Home;
      if (same(got, want)) return this.check(`${where}: every number and word is the engine's`, true);
    }
    const off = (Object.keys(want) as (keyof Home)[]).filter((k) => !same(got![k], want[k]));
    this.check(`${where}: every number and word is the engine's`, false, Object.fromEntries(off.map((k) => [k, { got: got![k], want: want[k] }])));
  }
  /** The server has it too: read again from the start, by another request. */
  async saved(where: string, page = this.twin.page) {
    const nums = (x: MoneyPage) => ({ sum: x.sum, months: x.months.map((m) => [m.month, m.committed, m.best, m.goal]), title: x.head.title, clients: x.clients.map((c) => c.line), past: x.past.map((c) => c.line) });
    let got: any = null;
    for (const end = Date.now() + 6_000; Date.now() < end; await this.p.waitForTimeout(150)) {
      got = await this.app.api(this.key);
      if (same(nums(got), nums(page))) return this.check(`${where}: the server has the same`, true);
    }
    this.check(`${where}: the server has the same`, false, { got: nums(got), want: nums(page) });
  }
  /** The words of the toast that answers what was just done. */
  async says(re: RegExp): Promise<string> {
    await this.until(([src]: string[]) => [...document.querySelectorAll<HTMLElement>(".toast .toast-t")].some((e) => new RegExp(src).test(e.innerText)), [re.source]);
    const all = await this.words(".toast .toast-t");
    return all.find((t) => re.test(t)) ?? all.join(" | ");
  }
  /** Undo in the toast that answers the last tap: the one before it may still be up. */
  async undo(say = this.twin.said) {
    await this.p.locator(".toast", { hasText: say }).last().locator(".toast-btn", { hasText: "Undo" }).click();
  }
  async hush() {
    for (const x of await this.p.locator(".toast-x").all()) await x.click().catch(() => {});
  }
  /** A client's own page, from Money. */
  async client(name: string) {
    const id = this.twin.who(name).id;
    // On a computer the whole row opens the client: tapped on its Type, which is no button.
    await this.p.locator(this.ph ? `.mo-cl[data-client="${id}"]` : `.mo-table tr[data-client="${id}"] td`).first().click();
    await this.p.waitForSelector(".mo-who");
  }
  /** "Something changed", and one of its big buttons. */
  async changed(name: string, what?: string) {
    await this.tap("Something changed");
    await this.sheet(`What changed with ${name}?`);
    // Four big answers; the rest is one tap further.
    if (what && /^(Fix|Add|Remove) /.test(what)) await this.tap("Something else", ".mo-sheet");
    if (what) await this.tap(what, ".mo-sheet");
  }
  async back(to = "Money") {
    await this.p.locator(".mo-back:visible", { hasText: to }).first().click();
  }
}

/* ---------- the walks ---------- */

const JAN4 = "2027-01-04";
const JAN20 = "2027-01-20";
const MAR2 = "2027-03-02";
const APR2 = "2027-04-02";
/** Its day, the world it starts in, and what it does. */
const WALKS: Record<string, [day: string, world: string, run: (t: Walk) => Promise<void>][]> = {
  hand: [
    [
      JAN4,
      "bare",
      async (t) => {
        await t.open();
        t.check("three ways in, each with its one line", same(await t.words(".mo-way"), ["Upload your SOWs PDF or Word", "Ask Claude or ChatGPT If your SOWs are there", "Add your existing clients"]), await t.words(".mo-way"));
        t.check("the page says why, and that pay stays with the member", (await t.title("See which month your income drops.")) && (await t.one(".mo-foot")) === "Pay you add here stays with you.");
        await t.tidy("the ways in");
        await t.p.locator('[data-way="add"]').click();
        await t.title("Add your existing clients.");
        await t.tidy("Add your existing clients");
        const box = t.p.locator('.mo [role=combobox][aria-label="Add another client"]');
        await box.fill("www.norwooddental.example/about");
        await box.press("Enter");
        t.check("a website, in any form, is a client", await t.has("[data-need] .n b", "Norwood Dental"), await t.words("[data-need]"));
        await box.fill("Quillmere & Sons");
        await box.press("Enter");
        t.check("...and so is a name Merlin doesn't know", await t.has("[data-need] .n b", "Quillmere & Sons"), await t.words("[data-need]"));
        t.twin.tap({ op: "addClients", clients: [{ name: "Norwood Dental" }] }).tap({ op: "addClients", clients: [{ name: "Quillmere & Sons" }] });
        await t.tap(/^\s*Start with /);
        t.check("one client after another", (await t.one(".mo-over")) === "Client 1 of 2" && (await t.title("How does Norwood Dental pay you?")), await t.one(".mo-over"));
        await t.tap("Save and next");
        t.check("no amount: said by its box, and nothing is saved", await t.has(".mo-err", "Type what you earn."), await t.words(".mo-err"));
        await t.type("How much each month?", "4k");
        t.check("$4,000 is written out, and what was wrong is gone", (await t.p.getByLabel("How much each month?").inputValue()) === "$4,000" && !(await t.words(".mo-err")).length);
        await t.tap("Month to month");
        await t.day("Next month starts", "2027-01-14");
        t.check("no answer yet to the notice: it says so", (await t.p.getByLabel("Notice to opt out", { exact: true }).inputValue()) === "unsure");
        await t.p.getByLabel("Notice to opt out", { exact: true }).selectOption("30");
        t.check("what the answers come to, before they are saved", same(await t.words(".mo-narrow .mo-pair"), ["Committed Jan 14 to Feb 13", "Forecast Feb 14 on"]), await t.words(".mo-narrow .mo-pair"));
        await t.tidy("how a client pays");
        await t.tap("Save and next");
        await t.title("How does Quillmere & Sons pay you?");
        await t.p.locator('.mo [role=group] button[data-k="hourly"]').click();
        await t.type("What does an hour cost?", "250");
        await t.type("Hours in a usual month", "25");
        await t.type("Fewest hours they pay for", "10");
        t.check("by the hour: what is sure and what is usual", same(await t.words(".mo-narrow .mo-pair"), ["Committed $2,500 a month", "Forecast $3,750 a month"]), await t.words(".mo-narrow .mo-pair"));
        await t.tap("Show my money");
        t.twin.tap({ op: "setTerm", client: t.twin.who("Norwood Dental").id, set: { kind: "retainer", amount: "$4,000", until: null, next: "2027-01-14", notice: 30 } });
        t.twin.tap({ op: "setTerm", client: t.twin.who("Quillmere & Sons").id, set: { kind: "hourly", amount: "$250", hours: "25", minHours: "10", until: null, notice: "unsure" } });
        await t.home("Money after two clients");
        await t.saved("two clients");
        await t.tidy("Money after two clients");
        t.check("no goal yet: a way to set one, and no line on the chart", (await t.words(".mo-headrow .mo-link")).includes("Set a goal") && !(await t.p.locator(".mo-goal").count()));
      },
    ],
  ],
  sow: [
    [
      JAN4,
      "bare",
      async (t) => {
        const file = async (id: string, name: string) => ({ name, mimeType: "application/pdf", buffer: await pdfOf(SAMPLES.find((s) => s.id === id)!.text) });
        await t.open();
        // One byte more than Merlin reads: said at once, and the file stays where it is.
        const dir = mkdtempSync(path.join(tmpdir(), "sow-"));
        const large = path.join(dir, "Larkfield SOW.pdf");
        writeFileSync(large, "%PDF-1.7");
        truncateSync(large, READ_MAX_BYTES + 1);
        let sent = 0;
        t.p.on("request", (r: any) => r.method() === "POST" && r.url().includes("/api/money/sow") && sent++);
        await t.p.locator("input[type=file]").first().setInputFiles(large);
        t.check("a file that is too large: said at once, and never sent", (await (t.ph ? t.title("Larkfield SOW.pdf is over 25 MB.") : t.has('[data-file="no"] small', "This file is over 25 MB."))) && (await t.words(".mo button")).includes("Type it in") && !sent, [await t.words('[data-file="no"]'), sent]);
        await t.tidy("a file that is too large");
        await t.tap("Remove");
        await t.title("Upload your SOWs.");
        rmSync(dir, { recursive: true, force: true });
        await t.p.locator("input[type=file]").first().setInputFiles([await file("retainer", "Coppervale SOW.pdf"), { name: "Photo of a page.pdf", mimeType: "application/pdf", buffer: await pictureOf() }]);
        t.check("before the first file is read, Merlin asks", await t.until(() => !!document.querySelector(".mo-say")), await t.one(".mo h1"));
        await t.tidy("the question before the first file");
        const [yes, no] = await t.words(".mo-b");
        t.check("...with two answers", !!yes && !!no, [yes, no]);
        await t.tap(no);
        t.check("only what the file leaves open is asked", await t.title("Can Coppervale Health leave before March 31?"), await t.one(".mo h1"));
        const facts = await t.words(".mo-fact");
        t.check("every line that was read, with its page", ["Earned monthly $8,500 Page 2", "Locked in until March 31, 2027 Page 1", "After that Month to month Page 1"].every((f) => facts.some((x) => x.startsWith(`${f} `))), facts);
        const flat = (x: string) => x.replace(/\s+/g, " ").trim().toLowerCase();
        const quotes = await t.words(".mo-fact q");
        t.check("...and the very line of the file it came from", quotes.length === facts.length && quotes.every((q) => flat(SAMPLES.find((x) => x.id === "retainer")!.text.join(" ")).includes(flat(q))), quotes);
        await t.tidy("the check of an SOW");
        const save = t.p.locator(".mo-b:visible", { hasText: /^\s*Save\s*$/ }).first();
        await save.click();
        t.check("no answer yet: Save says what it needs", await t.has(".mo-err", "Pick an answer first."), await t.words(".mo-err"));
        await t.p.locator('.mo [role=group] button[data-k="0"]:visible').first().click();
        await save.click();
        const bad = await t.until(() => [...document.querySelectorAll('[data-file="no"]')].some((e) => e.getClientRects().length));
        t.check("a file that can't be read says why, in words, with a way on", bad && (t.ph ? (await t.title("Merlin can't read Photo of a page.pdf.")) && (await t.one(".mo-line")) === "The file is a photo of a page." && (await t.words(".mo-b")).join() === "Type it in,Pick another file" : same(await t.words('[data-file="no"] small'), ["Merlin can't read this scan."]) && same(await t.words('[data-file="no"] .mo-link'), ["Type it in", "Remove"])), await t.words('[data-file="no"]'));
        await t.tidy("a file that can't be read");
        await t.tap("Remove");
        await t.back();
        let page = (await t.app.api(t.key)) as MoneyPage;
        for (let k = 0; k < 40 && page.sum.best === 0; k++) (await t.p.waitForTimeout(100), (page = await t.app.api(t.key)));
        t.check("the money is what the SOW says", page.sum.committed === 2_550_000 && page.sum.best === 10_200_000, page.sum);
        t.check("...and nothing of the file but its terms is kept", !JSON.stringify(page).includes("weekly pipeline review"));
        await t.home("Money after an SOW", page);
      },
    ],
    [
      JAN4,
      "drafts",
      async (t) => {
        await t.open();
        await t.p.locator("[data-found] button").first().click();
        t.check("one client at a time, by name", (await t.title("Is this right for Coppervale Health?")) && (t.ph ? (await t.one(".mo-over")) === "SOW 1 of 3" : (await t.words(".mo-fl[data-draft]")).length === 3), [await t.one(".mo h1"), await t.one(".mo-over")]);
        await t.tidy("Is this right?");
        await t.tap("Change something");
        await t.title("What is different for Coppervale Health?");
        await t.type("How much each month?", "9k");
        // A first day that was read wrong is put right here too.
        await t.day("When did work start?", "2026-10-05");
        await t.tap("Save and next");
        t.check("the next one takes its place", await t.title("What notice must Norwood Dental give to opt out?"), await t.one(".mo h1"));
        await t.tap("30 days");
        await t.tap("Save and next");
        await t.title("Is this right for Pinecrest Labs?");
        await t.tap("Looks right");
        t.twin.tap({ op: "keepDraft", id: "s1", set: { amount: "$9,000", start: "2026-10-05" } }).tap({ op: "keepDraft", id: "s2", answers: { notice: { pick: 1 } } }).tap({ op: "keepDraft", id: "s3" });
        await t.home("Money after three SOWs");
        await t.saved("three SOWs");
      },
    ],
    [
      JAN4,
      "hard",
      async (t) => {
        await t.open();
        await t.p.locator("[data-found] button, .mo-quiet button").first().click();
        await t.title("Who is this SOW with?");
        t.check("the file's name says which one, and how many questions there are", (await t.words(t.ph ? ".mo-over" : '.mo-fl[aria-current="true"] small')).join() === (t.ph ? "SOW 1 of 2: Signed agreement final v3.pdf" : "Signed agreement final v3.pdf") && (await t.one(".mo-askhead small")) === "Question 1 of 3", await t.words(".mo-over, .mo-fl small, .mo-askhead"));
        await t.tidy("Who is this SOW with?");
        await t.tap("Next question");
        t.check("nothing typed: the button says what it needs", await t.has(".mo-err", "Type the client's name first."), await t.words(".mo-err"));
        const box = t.p.locator('.mo [role=combobox]:visible').first();
        await box.fill("birchwellsoftware.com");
        // On a phone the tap comes right after the last letter, before Merlin knows the company: the tap waits for it.
        if (!t.ph) await box.press("Enter");
        await t.tap("Next question");
        t.check("the name that was typed is in the next question", await t.title("Which price did birchwellsoftware.com choose?"), await t.one(".mo h1"));
        const other = t.p.getByLabel("Or another amount", { exact: true }).first();
        t.check("two prices were read: the box for another shows no third one", (await other.getAttribute("placeholder")) === "$", await other.getAttribute("placeholder"));
        await t.tidy("Which price?");
        await other.fill("7k");
        await other.blur();
        if (!t.ph) await t.p.setViewportSize({ width: 1280, height: 420 });
        await t.p.locator(".mo-b:visible", { hasText: /^\s*Next question\s*$/ }).first().scrollIntoViewIfNeeded();
        t.check("the button is further down", (await t.place()) > 20, await t.place());
        await t.tap("Next question");
        t.check("the next question starts at the top, and is read out", (await t.title("When does work for birchwellsoftware.com start?")) && (await t.until(() => scrollY === 0 && !document.querySelector(".mo")?.closest("main")?.scrollTop && document.activeElement?.tagName === "H1")), await t.place());
        if (!t.ph) await t.p.setViewportSize({ width: 1280, height: 800 });
        await t.tidy("When does work start?");
        await t.p.locator('.mo [role=group] button[data-k="1"]:visible').first().click();
        await t.tap("Save and next");
        t.check("what Claude sent is next", await t.title("Is this right for Kestrel Bio?"), await t.one(".mo h1"));
        await t.tap("Change something");
        await t.tap("Remove this client");
        t.twin.tap({ op: "keepDraft", id: "h1", answers: { name: { value: "birchwellsoftware.com" }, amount: { value: "7k" }, start: { pick: 1 } } }).tap({ op: "dropDraft", id: "h2" });
        await t.home("Money after a hard one");
        await t.saved("a hard one");
      },
    ],
    [
      JAN4,
      "joins",
      async (t) => {
        // New terms with clients who pay today: what they take the place of is said on the screen that keeps them, also while a question is open there.
        const instead = '.mo [role=group] button[data-k="no"]';
        await t.open();
        await t.p.locator("[data-found] button").first().click();
        await t.title("What notice must Norwood Dental give to opt out?");
        t.check("a newer SOW says what it replaces", await t.has(instead, "Replaces $4,000 a month"), await t.words(instead));
        await t.tidy("a newer SOW with a question");
        await t.tap("30 days");
        if (t.ph) await t.tap("It's extra work");
        await t.tap("Save and next");
        await t.title("Who is this SOW with?");
        t.check("nobody is named yet, so nothing is replaced", !(await t.words(instead)).length, await t.words(instead));
        const box = t.p.locator(".mo [role=combobox]:visible").first();
        await box.fill("Coppervale Health");
        await box.press("Enter");
        t.check("...and once they are, it says so", await t.has(instead, "Replaces $8,500 a month"), await t.words(instead));
        await t.tidy("who a newer SOW is with");
        await t.tap("Save");
        t.twin.tap({ op: "keepDraft", id: "n1", answers: { notice: { pick: 1 } }, ...(t.ph ? { extra: true } : {}) }).tap({ op: "keepDraft", id: "n2", answers: { name: { value: "Coppervale Health" } } });
        await t.home("Money after new terms with two clients");
        await t.saved("new terms with two clients");
      },
    ],
    [
      JAN4,
      "guess",
      async (t) => {
        await t.open();
        await t.p.locator("[data-found] button, .mo-quiet button").first().click();
        await t.title("Who is this SOW with?");
        t.check("the address in the file is in the box, whole, and one tap saves it", (await t.words(".cf-picked strong")).join() === "birchwellsoftware.com" && !(await t.p.locator(".mo-b:visible", { hasText: /^\s*Save\s*$/ }).first().isDisabled()), await t.words(".cf-picked"));
        await t.tidy("a name to check");
        await t.tap("Save");
        t.twin.tap({ op: "keepDraft", id: "g1", answers: { name: { value: "birchwellsoftware.com" } } });
        await t.home("Money with a client known by an address");
        await t.saved("an address");
      },
    ],
  ],
  ask: [
    [
      JAN4,
      "bare",
      async (t) => {
        await t.open();
        await t.p.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: t.app.base }).catch(() => {});
        await t.p.locator('[data-way="ask"]').click();
        await t.title("Which one has your SOWs?");
        // The title is there before its pictures are: they get 10 seconds, and one that never loads fails here.
        const logos = await t.p.waitForFunction(() => ((l) => l.length === 2 && l.every((i) => i.complete && i.naturalWidth > 0))([...document.querySelectorAll<HTMLImageElement>(".mo-pick2 img")]), undefined, { timeout: 10_000 }).then(() => true, () => false);
        t.check("Claude or ChatGPT, with their own logos", same(await t.words(".mo-pick2 button"), ["Claude", "ChatGPT"]) && logos);
        t.check("not connected yet: that is the first step", await t.has("[data-connect] h2", "Claude can't reach Merlin yet."), await t.words(".mo h2"));
        await t.tidy("Claude or ChatGPT");
        await t.p.locator('[data-app="chatgpt"]').click();
        t.check("the other one changes every word", (await t.has("[data-connect] h2", "ChatGPT can't reach Merlin yet.")) && !(await t.words(".mo h2, .mo-lab, .mo-b")).some((s) => /Claude/.test(s)), await t.words(".mo h2, .mo-lab, .mo-b"));
        await t.tap("Copy and open ChatGPT");
        t.check("the words are copied, and the member is told where they go", /^Copied\. Paste it in ChatGPT\.$/.test(await t.says(/ChatGPT/)), await t.words(".toast .toast-t"));
      },
    ],
  ],
  goal: [
    [
      JAN4,
      "golden",
      async (t) => {
        const plain = t.twin.page;
        await t.open();
        await t.tap("Set a goal");
        await t.title("What do you want to earn each month?");
        // Letter by letter, as a thumb types it: one more 0 after "$9,000" is "$90,000", and a digit taken off leaves a whole price.
        const goal = t.p.getByLabel("What do you want to earn each month?", { exact: true }).first();
        await goal.pressSequentially("90000");
        t.check("90000 typed letter by letter reads $90,000", (await goal.inputValue()) === "$90,000", await goal.inputValue());
        await goal.press("Backspace");
        t.check("...and with a digit taken off, $9,000", (await goal.inputValue()) === "$9,000", await goal.inputValue());
        await goal.fill("9,5");
        await goal.blur();
        await t.tap("Set my goal");
        t.check("9,5 can be read two ways: the box asks, and nothing is saved", (await t.has(".mo-err", "Type the amount in full, like $9,500.")) && (await goal.inputValue()) === "$9,5", [await t.words(".mo-err"), await goal.inputValue()]);
        await t.type("What do you want to earn each month?", "20k");
        t.check("what is committed today, and what is to go", same((await t.words(".mo-narrow .mo-pair")).slice(0, 2), ["Committed today $12,500", "To go $7,500"]), await t.words(".mo-narrow .mo-pair"));
        await t.tidy("the goal");
        await t.tap("Set my goal");
        t.twin.tap({ op: "setGoal", amount: "$20,000", from: "2027-01", steps: [] });
        await t.home("Money with a goal");
        t.check("the goal is a dashed line, and so is nothing else", (await t.p.locator(".mo-plot .mo-goal").count()) === 1 && (await t.p.evaluate(() => [...document.querySelectorAll(".mo-plot *")].filter((e) => getComputedStyle(e).strokeDasharray !== "none").every((e) => e.matches(".mo-goal")))));
        await t.tap("Change goal");
        await t.title("What do you want to earn each month?");
        await t.tap("+ Raise the goal later in the year");
        await t.p.locator('select[aria-label="From which month"]').selectOption("2027-07");
        await t.type("Goal from July", "25000");
        await t.tap("Save my goal");
        t.twin.tap({ op: "setGoal", amount: "$20,000", from: "2027-01", steps: [{ from: "2027-07", amount: "$25,000" }] });
        await t.home("a goal that rises in July");
        await t.saved("a goal that rises in July");
        t.check("...is drawn as two steps", (await t.p.locator(".mo-plot .mo-goal").count()) === 2);
        await t.hush();
        await t.tap("Change goal");
        await t.tap("Clear my goal");
        await t.home("no goal again", plain);
        await t.undo(new Twin(t.twin.s).tap({ op: "clearGoal" }).said);
        await t.home("Undo brings the goal back");
        await t.saved("Undo");
      },
    ],
  ],
  changed: [
    [
      JAN4,
      "golden",
      async (t) => {
        const plain = t.twin.page;
        const name = "Coppervale Health";
        const page = async (where: string, x = t.twin.who(name)) => t.check(`${where}: the client's page says it at once`, await t.title(x.title), { got: await t.one(".mo h1:not(.w-sr)"), want: x.title });
        await t.open();
        await t.client(name);
        await page("before");
        await t.tidy("one client");
        await t.changed(name);
        t.check("four big answers, and the rest under them", same(await t.words("[data-changed]"), ["They are leaving", "They renewed", "New price", "On pause"]), await t.words(".mo-sheet button"));
        await t.tidy("Something changed");
        await t.tap("New price", ".mo-sheet");
        await t.sheet(`What does ${name} pay now?`);
        await t.type("Each month", "9350");
        t.twin.tap({ op: "newPrice", client: t.twin.who(name).id, amount: "$9,350", from: "2027-04", term: t.twin.who(name).terms.find((x) => !x.past)!.id });
        t.check("the year now, and at the new price, before it is saved", same(await t.words(".mo-sheet .mo-pair"), [`Best case now ${usd(plain.sum.best)}`, `At the new price ${usd(t.twin.page.sum.best)}`]), await t.words(".mo-sheet .mo-pair"));
        await t.tidy("a new price");
        await t.tap("Save new price");
        await page("a new price");
        await t.undo();
        t.twin = new Twin(t.app.source(t.key));
        await page("Undo");
        await t.hush();
        await t.changed(name, "On pause");
        await t.sheet(`When is ${name} on pause?`);
        await t.p.locator('.mo-sheet button[data-k="yes"]').click();
        t.check("the first month off, and the first month back", (await t.p.getByLabel("First month off").inputValue()) === "2027-02" && (await t.p.getByLabel("First month back").inputValue()) === "2027-03", await t.words(".mo-sheet .mo-q"));
        await t.tidy("a pause");
        await t.tap("Save pause");
        t.twin.tap({ op: "pause", client: t.twin.who(name).id, from: "2027-02", to: "2027-02" });
        await page("February off");
        await t.saved("February off");
        await t.hush();
        await t.changed(name, "Work is back on");
        t.twin.tap({ op: "pause", client: t.twin.who(name).id, from: null });
        await page("back on");
        t.check("...with the very year it had", t.twin.page.sum.best === plain.sum.best);
        await t.hush();
        await t.changed(name, "They renewed");
        await t.sheet(`How long did ${name} renew for?`);
        await t.tidy("a renewal");
        await t.tap("Save renewal");
        t.twin.tap({ op: "renewed", client: t.twin.who(name).id, months: 6 });
        await page("renewed for 6 months");
        await t.back();
        await t.home("Money after a renewal");
        await t.saved("a renewal");
      },
    ],
    [
      JAN4,
      "late",
      async (t) => {
        // Told in January that a contract which ended September 30 was renewed: from the day after it ended, unless that term would be over by now.
        const name = "Harborline Data";
        const starts = () => t.one(".mo-sheet .mo-pair");
        await t.open();
        await t.home("a contract that ended in September");
        await t.p.locator(t.ph ? `[data-past] [data-client="${t.twin.who(name).id}"]` : `.mo-table[data-past] tr[data-client="${t.twin.who(name).id}"] .who`).click();
        await t.p.waitForSelector(".mo-who");
        await t.changed(name, "They renewed");
        await t.sheet(`How long did ${name} renew for?`);
        const six = await starts();
        await t.tap("3 months", ".mo-sheet");
        t.check("the first day goes with the length that is picked", same([six, await starts()], ["Next term Oct 1 to Mar 31", "Next term Jan 1 to Mar 31"]), [six, await starts()]);
        await t.tidy("a renewal told late");
        await t.tap("Save renewal");
        t.twin.tap({ op: "renewed", client: t.twin.who(name).id, months: 3 });
        t.check("a renewal told late: the client's page", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        await t.saved("a renewal told late");
      },
    ],
  ],
  day: [
    [
      JAN20,
      "after",
      async (t) => {
        const name = "Norwood Dental";
        const plain = t.twin.page;
        const id = t.twin.who(name).id;
        const leaves = (day: string | null) => t.twin.tap({ op: "leaving", client: id, day });
        await t.open();
        await t.home("January 20");
        await t.client(name);
        await t.changed(name, "They are leaving");
        t.check("asks for the day", await t.sheet(`When is ${name}'s last day?`));
        t.check("the two days that are ready, each with its small line, then any day", same(await t.words(".mo-sheet .mo-opt"), ["February 13 They told you by January 15", "March 13 They tell you today", "Pick a day"]), await t.words(".mo-sheet .mo-opt"));
        t.check("one is chosen", (await t.p.locator('.mo-sheet .mo-opt[aria-pressed="true"]').count()) === 1);
        await t.tidy("the last day");
        await t.p.locator('[data-last="2027-02-13"]').click();
        leaves("2027-02-13");
        const table = await t.words(".mo-ba tbody tr");
        t.check("Committed and Best case, now and after they leave", same(table, [`Committed ${usd(plain.sum.committed)} ${usd(t.twin.page.sum.committed)}`, `Best case ${usd(plain.sum.best)} ${usd(t.twin.page.sum.best)}`]), table);
        await t.tap("Save last day");
        t.check("their page says the last day", (await t.title(t.twin.who(name).title)) && (await t.has(".mo-pair", "Last day February 13")), await t.words(".mo-pair"));
        await t.saved("their last day");
        await t.undo();
        t.twin = new Twin(t.app.source(t.key));
        t.check("Undo puts the year back", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        await t.saved("Undo");
        await t.hush();
        await t.changed(name, "They are leaving");
        await t.day("Another last day", "2027-01-08");
        leaves("2027-01-08");
        await t.tap("Save last day");
        t.check("a day that is long past is taken too", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        await t.saved("a day in the past");
        await t.hush();
        await t.back();
        await t.home("Money without them, and Past clients with them");
        await t.p.locator(t.ph ? `[data-past] [data-client="${id}"]` : `.mo-table[data-past] tr[data-client="${id}"] .who`).click();
        await t.p.waitForSelector(".mo-who");
        await t.changed(name);
        t.check("what was said can be changed again", same((await t.words("[data-changed]")).slice(0, 2), ["Change the last day", "They are staying"]), await t.words("[data-changed]"));
        await t.tidy("Something changed, for a past client");
        await t.tap("They are staying", ".mo-sheet");
        leaves(null);
        t.check('"They are staying" puts back exactly what was there', same(t.twin.page.sum, plain.sum) && (await t.title(t.twin.who(name).title)), await t.one(".mo h1:not(.w-sr)"));
        await t.back();
        await t.home("Money as it was", plain);
        await t.saved("They are staying", plain);
      },
    ],
    [
      JAN20,
      "told",
      async (t) => {
        const name = "Norwood Dental";
        await t.open();
        await t.home("a client who is leaving");
        await t.client(name);
        t.check("the page says when", (await t.words(".mo-pair")).includes("Last day February 13"), await t.words(".mo-pair"));
        await t.changed(name);
        t.check('"Change the last day" and "They are staying" come first', same((await t.words("[data-changed]")).slice(0, 2), ["Change the last day", "They are staying"]), await t.words("[data-changed]"));
        await t.tap("Change the last day", ".mo-sheet");
        t.check("the day on file is the one that is chosen", (await t.one('.mo-sheet .mo-opt[aria-pressed="true"], .mo-sheet .mo-opt.on')).startsWith("February 13"), await t.words(".mo-sheet .mo-opt"));
        await t.day("Another last day", "2027-02-20");
        await t.tap("Save last day");
        t.twin.tap({ op: "leaving", client: t.twin.who(name).id, day: "2027-02-20" });
        t.check("another day takes its place", await t.has(".mo-pair", "Last day February 20"), await t.words(".mo-pair"));
        await t.saved("another day");
        await t.hush();
        await t.changed(name, "They renewed");
        await t.sheet(`How long did ${name} renew for?`);
        await t.tap("Save renewal");
        t.twin.tap({ op: "renewed", client: t.twin.who(name).id, months: 6 });
        t.check("they renewed after all: no month is lost", await t.title(t.twin.who(name).title), [await t.one(".mo h1:not(.w-sr)"), t.twin.who(name).title]);
        await t.saved("they renewed after all");
      },
    ],
  ],
  renewal: [
    [
      JAN4,
      "golden",
      async (t) => {
        await t.open();
        await t.tap("Plan renewal");
        const id = t.twin.who("Coppervale Health").id;
        /** The helper as the engine has it: the choices with their prices, and the facts under them. */
        const helper = async (what: string, op: { choice?: PlanChoice; hours?: string }) => {
          const r = renewalPlan(t.twin.s, { op: "renewalPlan", client: id, ...op });
          if (!r.ok) return t.check(`${what}: ${r.say}`, false);
          const want = { choices: r.plan.choices.map((c) => [c.title, c.line, c.amount ?? "Set hours"].filter(Boolean).join(" ")), facts: r.plan.facts.map((f) => `${f.label} ${f.value}`) };
          const read = async () => ({ choices: await t.words("[data-choice]"), facts: await t.words(".mo-narrow .mo-pair") });
          let got = await read();
          for (let k = 0; k < 30 && !same(got, want); k++) (await t.p.waitForTimeout(100), (got = await read()));
          t.check(what, same(got, want), { got, want });
        };
        await t.title("What will you ask for?");
        await helper("three choices, each with its price", {});
        await t.tidy("the renewal helper");
        await t.p.locator('[data-choice="raise"]').click();
        await helper("what they would pay follows the choice", { choice: "raise" });
        await t.p.locator('[data-choice="hours"]').click();
        const box = t.p.getByLabel("How many hours a month now?", { exact: true });
        t.check("hours that are not on file are asked for", await box.isVisible());
        await box.pressSequentially("20");
        t.check("...and the box stays while they are typed", (await box.inputValue()) === "20");
        await helper("more hours are priced from the hours there are", { choice: "hours", hours: "20" });
        await t.tidy("Add hours");
        await t.p.locator('[data-choice="raise"]').click();
        await t.tap("Draft renewal");
        await t.title("Your note is ready to send.");
        const note = await t.p.getByLabel("Message").inputValue();
        t.check("the note asks for that price, in words the member can change", note.includes("$9,350") && !/undefined|\{|\[|\u2014/.test(note), note);
        t.check("...and nothing was sent", (await t.one(".mo-foot")).length > 0);
        await t.tidy("the note");
        await t.back("Your choices");
        await t.back();
        // Its card has done its work: the next one comes when the next day to act on does.
        const plain = t.twin.page;
        t.twin = new Twin((await t.app.api(t.key)).source);
        t.check("a written note puts its card away, and no number changes", same(t.twin.page.sum, plain.sum) && plain.moves.some((m) => m.kind === "renew") && !cardsNow(t.twin.page).some((m) => m.kind === "renew"), cardsNow(t.twin.page).map((m) => m.title));
        await t.home("Money after a note");
        // After a project: a retainer to offer, at a price that is typed.
        await t.tap("Draft retainer");
        await t.type("What will the retainer cost each month?", "6000");
        t.check("one offer, at the price that was typed", !(await t.words(".mo-opt")).length && (await t.words(".mo-narrow .mo-pair")).includes("If they say yes $36,000 over 6 months"), await t.words(".mo-narrow .mo-pair"));
        await t.tidy("a retainer after a project");
      },
    ],
  ],
  won: [
    [
      JAN4,
      "golden",
      async (t) => {
        // On the deal's own page. Its sheet asks when work starts, and that is all: Money is not a second form.
        const deal = t.twin.s.deals[0].id;
        await t.open({ money: false });
        if (t.ph) await t.p.locator('.pn-tabs button[data-tab="board"]').click();
        if (t.ph) await t.p.locator('.pn-pills button[data-pill="proposal"]').click();
        await t.p.locator(`.pn-deal[data-deal="${deal}"]:visible`).first().click();
        await t.p.waitForSelector(".pn-dh [data-page-h]");
        await t.tap("More", ".pn");
        await t.tap("They signed", ".pn-bottom");
        await t.has(".pn-bottom h1", "When does work start at Larkfield Energy?");
        await t.tap("Mark as won", ".pn-bottom");
        await t.p.waitForSelector(".mo h1");
        let page = (await t.app.api(t.key)) as MoneyPage;
        t.check("a won deal opens Money itself, with nothing asked twice", (await t.title(page.head.title)) && !(await t.words(".mo h1")).some((h) => /^Did /.test(h)), await t.words(".mo h1"));
        page = await t.app.api(t.key);
        await t.home("Money after a win on the board", page);
        t.check("counted at once, on a card that says who and what", same(await t.words('[data-move="won"] :is(h2, .mo-line, button:not(.mo-logo))'), ["Larkfield Energy is a client now.", "$12,000 a month from February for 6 months.", "Looks right", "Change it"]), await t.words("[data-move]"));
        await t.tidy("Money after a win on the board");
        await t.tap("Looks right");
        t.twin = new Twin(page.source).tap({ op: "wonTerms", deal, signed: true });
        await t.home('"Looks right" puts the card away');
        await t.saved("Looks right");
      },
    ],
    [
      JAN4,
      "won",
      async (t) => {
        const deal = t.twin.s.clients.find((c) => c.dealId)!.dealId!;
        await t.open();
        await t.home("a won deal");
        await t.tap("Change it");
        await t.title("What do you earn from Larkfield Energy?");
        await t.tidy("what a won deal pays");
        await t.type("How much each month?", "12500");
        await t.tap("Save");
        t.twin.tap({ op: "wonTerms", deal, signed: true, term: { amount: "$12,500" } });
        await t.home("another price");
        await t.saved("another price");
        await t.undo();
        t.twin = new Twin(t.app.source(t.key));
        await t.home("Undo: the deal's own price");
        await t.client("Larkfield Energy");
        await t.tap("Looks right");
        t.twin.tap({ op: "wonTerms", deal, signed: true });
        t.check("the same button on their page, gone once it is tapped", await t.until(() => ![...document.querySelectorAll(".mo-b")].some((b) => b.textContent === "Looks right")), await t.words(".mo-b"));
        await t.saved("Looks right");
      },
    ],
    [
      JAN4,
      "again",
      async (t) => {
        const deal = t.twin.s.clients[0].terms.find((x) => x.deal)!.deal!;
        await t.open();
        await t.home("new terms with a client they had");
        t.check("the card says what they replace, with one other answer", (await t.one('[data-move="won"] .mo-lab')) === "Replaces $8,500 a month" && same(await t.words('[data-move="won"] button:not(.mo-logo)'), ["Looks right", "Change it", "It's extra work"]), await t.words('[data-move="won"]'));
        await t.tidy("Replaces $8,500 a month");
        await t.tap("It's extra work");
        t.twin.tap({ op: "wonTerms", deal, signed: true, extra: true });
        await t.home("extra work: both count");
        await t.saved("extra work");
      },
    ],
    [
      JAN4,
      "offer",
      async (t) => {
        const name = "Coppervale Health";
        const deal = t.twin.s.deals.find((d) => d.replaces)!.id;
        await t.open();
        const was = t.twin.page.sum.pipeline;
        await t.client(name);
        const both = async () => (await t.words("[data-offer] button")).join(", ");
        t.check("a proposal to a client: in place of what they pay, or on top", (await both()) === "Replaces $8,500 a month, It's extra work", await both());
        await t.tidy("a client with a proposal out");
        await t.tap("It's extra work", "[data-offer]");
        t.twin.tap({ op: "dealExtra", deal, extra: true });
        t.check("on top of it, the year holds both", t.twin.page.sum.pipeline > was, [was, t.twin.page.sum.pipeline]);
        await t.saved("a proposal on top");
        await t.tap("Replaces $8,500 a month", "[data-offer]");
        t.twin.tap({ op: "dealExtra", deal, extra: false });
        t.check("taken back", t.twin.page.sum.pipeline === was, [was, t.twin.page.sum.pipeline]);
        await t.back();
        await t.home("the proposal in place of it again");
        await t.saved("the proposal in place of it again");
      },
    ],
    [
      JAN4,
      "missing",
      async (t) => {
        const id = (name: string) => t.app.source(t.key).suggestions.find((x) => x.face.name === name)!.id;
        await t.open();
        await t.home("won deals that miss something");
        await t.tidy("won deals that miss something");
        await t.tap("Add a start month");
        t.check("only the month is asked, and what is on file stands under it", (await t.title("When does work start at Kestrel Bio?")) && same(await t.words(".mo-fact"), ["Earned monthly $9,000 Change", "Locked in until Month to month Change", "Notice to opt out Not known yet Add"]), await t.words(".mo-fact"));
        await t.tap("Save");
        t.check("Save with nothing picked says what it needs", await t.has(".mo-err", "Pick a month first."), await t.words(".mo-err, .mo-b.go"));
        await t.tidy("the month that is missing");
        await t.tap("March");
        await t.tap("Save");
        t.twin.tap({ op: "wonTerms", deal: id("Kestrel Bio"), signed: true, term: { start: "2027-03" } });
        await t.home("counted from March");
        await t.tap("Add pay");
        await t.title("What do you earn from Larkfield Energy?");
        await t.type("How much each month?", "12k");
        await t.tap("Save");
        t.twin.tap({ op: "wonTerms", deal: id("Larkfield Energy"), signed: true, term: { amount: "$12,000" } });
        await t.home("counted at $12,000");
        await t.tap("Add the last day");
        await t.title("When does the Dunmere Freight project end?");
        await t.p.getByRole("button", { name: "Change: what you earn" }).click();
        t.check('"Change" opens the whole form', await t.title("What do you earn from Dunmere Freight?"), await t.words(".mo h1"));
        await t.day("When does the project end?", "2027-03-31");
        await t.tap("Save");
        t.twin.tap({ op: "wonTerms", deal: id("Dunmere Freight"), signed: true, term: { until: "2027-03-31" } });
        await t.home("nothing is missing");
        await t.saved("nothing is missing");
      },
    ],
    [
      JAN4,
      "wins",
      async (t) => {
        const deals = () => t.twin.s.clients.filter((c) => c.terms.some((x) => x.fresh));
        await t.open();
        await t.home("five won deals, one card");
        await t.tap("See them");
        t.check("a list, one line each", (await t.title("5 won deals are clients now.")) && (await t.words(t.ph ? ".mo-cl" : ".mo-table tbody tr")).length === 5, await t.words(".mo h1"));
        await t.tidy("the list of won deals");
        const first = t.twin.page.moves.find((m) => m.kind === "wins")!.clients![0];
        await t.p.locator(t.ph ? ".mo-cl" : ".mo-table .who").first().click();
        await t.p.waitForSelector(".mo-who");
        await t.tap("Looks right");
        t.twin.tap({ op: "wonTerms", deal: deals().find((c) => c.id === first.id)!.dealId!, signed: true });
        await t.back("Won deals");
        t.check("...and one less after each answer", await t.title("4 won deals are clients now."), await t.words(".mo h1"));
        await t.back();
        await t.home("four won deals");
      },
    ],
    [
      MAR2,
      "moved",
      async (t) => {
        const deal = t.twin.s.deals[0].id;
        await t.open();
        await t.p.locator('[data-move="moved"] [data-act="signed"]').first().click();
        t.check('"They signed" on Money\'s own card asks for the terms', await t.title("Did Larkfield Energy sign?"), await t.words(".mo h1"));
        t.check("the way back is Money", (await t.one(".mo-back")).endsWith("Money"), await t.one(".mo-back"));
        t.check("what the deal says is filled in", (await t.words(".mo-fact")).slice(0, 2).join("; ") === "Earned monthly $12,000 Change; Start date March 1, 2027 Change", await t.words(".mo-fact"));
        await t.tidy("Did they sign?");
        await t.p.getByRole("button", { name: "Change: what you earn" }).click();
        await t.tap("+ Paid quarterly or yearly");
        await t.tap("Every quarter");
        await t.type("How much each quarter?", "36000");
        await t.tap("Use these terms");
        t.check("a price says its rhythm", await t.has(".mo-fact", "Retainer $36,000 a quarter Change"), await t.words(".mo-fact"));
        await t.back();
        await t.p.locator('[data-move="moved"] [data-act="signed"]').first().click();
        t.check("...and what was not saved is not there", await t.has(".mo-fact", "Earned monthly $12,000 Change"), await t.words(".mo-fact"));
        const was = t.twin;
        const d = was.s.deals[0];
        t.twin = new Twin(was.s).tap({ op: "wonTerms", deal, signed: true, term: { kind: "retainer", amount: d.cents / 100, start: "2027-03-01", months: d.months! } });
        const plus = t.twin.page.sum.committed - was.page.sum.committed;
        t.check("what that adds to the year is said before the tap", plus === 7_200_000 && (await t.words(".mo-narrow .mo-pair")).includes(`Signed +${usd(plus)}`), await t.words(".mo-narrow .mo-pair"));
        await t.tap("Add to signed");
        await t.home("Money after they signed");
        await t.saved("they signed");
        const row = async () => ((await (await fetch(`${t.app.base}/api/table?pipeline=1`, { headers: { cookie: t.cookie } })).json()).entries as any[]).find((e) => e.id === deal)?.stage;
        t.check("the deal is won on the board too", (await row()) === "won", await row());
        await t.undo();
        t.twin = was;
        await t.home("Undo: a proposal again");
        t.check("...on the board too", (await row()) === "proposal", await row());
      },
    ],
  ],
  signed: [
    [
      JAN4,
      "yes",
      async (t) => {
        await t.open();
        await t.home("two who said yes and have not signed");
        await t.tidy("Did they sign?");
        const name = "Kestrel Bio";
        const id = t.twin.who(name).id;
        await t.client(name);
        t.check('"They signed" stands first on their page', (await t.words(".mo-b.go")).join() === "They signed", await t.words(".mo-b"));
        await t.tap("They signed");
        t.twin.tap({ op: "signed", client: id });
        t.check("one tap, and it is committed", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        await t.back();
        await t.home("Money after they signed");
        await t.saved("they signed");
      },
    ],
    [
      JAN4,
      "waits",
      async (t) => {
        const name = "Coppervale Health";
        const id = t.twin.who(name).id;
        await t.open();
        await t.home("new terms agreed with a client, and not signed");
        await t.client(name);
        t.check("their page says what waits", (await t.words(".mo-pair")).includes("Not signed yet $9,350 from April 1"), await t.words(".mo-pair"));
        t.check("...and what it adds", (await t.words(".mo-legend li")).join() === "$850 more if they sign", await t.words(".mo-legend li"));
        await t.tidy("one client, new terms not signed");
        await t.tap("They signed");
        t.twin.tap({ op: "signed", client: id });
        t.check("signed: their year is the new terms'", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        t.check("...and nothing waits", await t.gone(".mo-legend"));
        await t.back();
        await t.home("Money on the new terms");
      },
    ],
    [
      JAN4,
      "offer",
      async (t) => {
        const deal = t.twin.s.deals[0].id;
        await t.open();
        await t.home("new terms proposed to a client they have");
        await t.p.locator('[data-move="unsigned"] [data-act="signed"], .mo-quiet button').first().click();
        if (!(await t.words(".mo h1")).includes("Did Coppervale Health sign?")) await t.p.locator('[data-move="unsigned"] [data-act="signed"]').first().click();
        await t.title("Did Coppervale Health sign?");
        const both = ["Replaces $8,500 a month", "It's extra work"];
        const choices = await t.words(".mo-ch button");
        t.check("in place of what they pay, with one other choice", both.every((b) => choices.includes(b)), choices);
        await t.tidy("Did a client sign new terms?");
        const term = t.twin.page.proposals.deals[0].term;
        const plus = (extra: boolean) => {
          const then = new Twin(t.twin.s).tap({ op: "wonTerms", deal, signed: true, term, ...(extra ? { extra } : {}) }).page;
          return `Signed +${usd(then.sum.committed - t.twin.page.sum.committed)}`;
        };
        t.check("what the year gains when it takes the place", (await t.words(".mo-narrow .mo-pair")).includes(plus(false)), [await t.words(".mo-narrow .mo-pair"), plus(false)]);
        await t.tap("It's extra work");
        t.check("...and when it is on top", await t.has(".mo-narrow .mo-pair", plus(true)), [await t.words(".mo-narrow .mo-pair"), plus(true)]);
        await t.tap("Replaces $8,500 a month");
        await t.tap("Add to signed");
        t.twin.tap({ op: "wonTerms", deal, signed: true, term });
        await t.home("one agreement after the other");
        await t.saved("one agreement after the other");
      },
    ],
  ],
  pause: [
    [
      JAN4,
      "paused",
      async (t) => {
        const name = "Coppervale Health";
        const id = t.twin.who(name).id;
        await t.open();
        await t.home("one on pause, one whose pause is over");
        await t.tap("Not yet", '[data-move="back"]');
        t.twin.tap({ op: "pause", client: t.twin.who("Norwood Dental").id, from: "2026-11", to: "2027-01", was: "2026-11" });
        await t.home("work is not back on yet");
        await t.saved("work is not back on yet");
        await t.client(name);
        await t.changed(name);
        t.check("a pause can be changed, or be over", same((await t.words("[data-changed]")).slice(0, 2), ["Change the pause", "Work is back on"]), await t.words("[data-changed]"));
        await t.tidy("Something changed, on pause");
        await t.tap("Change the pause", ".mo-sheet");
        t.check("the months on file are filled in", (await t.p.getByLabel("First month off").inputValue()) === "2027-01" && (await t.p.getByLabel("First month back").inputValue()) === "2027-03");
        await t.p.getByLabel("First month back").selectOption("2027-04");
        await t.tap("Save pause");
        t.twin.tap({ op: "pause", client: id, from: "2027-01", to: "2027-03", was: "2027-01" });
        t.check("one month more off", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        await t.saved("one month more off");
        await t.back();
        const over = "Norwood Dental";
        await t.client(over);
        await t.changed(over);
        const tiles = await t.words("[data-changed]");
        t.check("the same two for one that is over", ["Change the pause", "Work is back on"].every((b) => tiles.includes(b)), tiles);
        await t.tap("Work is back on", ".mo-sheet");
        t.twin.tap({ op: "pause", client: t.twin.who(over).id, from: null });
        await t.back();
        await t.home("work is back on");
        await t.saved("work is back on");
      },
    ],
  ],
  many: [
    [
      JAN4,
      "many",
      async (t) => {
        const x = t.twin.page;
        await t.open();
        await t.home("40 clients");
        const card = cardsNow(x).find((m) => m.kind === "opt-outs")!;
        t.check("those who can opt out in one month share one card", !!card && cardsNow(x).filter((m) => m.kind === "opt-out").length < 4, cardsNow(x).map((m) => m.title));
        // The contracts that end come first (three places): with many of them this card is one tap further.
        const near = await t.p.locator('[data-move="opt-outs"] .mo-acts button').count();
        if (!near) await t.p.locator(".mo-quiet", { hasText: x.more!.words }).locator("button").click();
        await t.p.locator('[data-move="opt-outs"] .mo-acts button').first().click();
        t.check("a plain list, one line each", (await t.title(card.title)) && (await t.words(t.ph ? ".mo-cl" : ".mo-table tbody tr")).length === Math.min(card.clients!.length, 30), await t.one(".mo h1"));
        if (t.ph) t.check("...the soonest day first, with what they pay", same((await t.words(".mo-cl .n small")).slice(0, 3), card.clients!.slice(0, 3).map((c) => c.until)), await t.words(".mo-cl .n small"));
        await t.tidy("the list of opt-outs");
        await t.p.locator(t.ph ? ".mo-cl" : ".mo-table .who").first().click();
        await t.p.waitForSelector(".mo-who");
        await t.back("Opt-outs");
        await t.back(near ? undefined : "Moves");
        if (!near) await t.back();
        await t.home("back on Money");
        if (x.more) {
          await t.p.locator(".mo-quiet", { hasText: x.more.words }).locator("button").click();
          t.check("the rest of the moves are one tap away", await t.title(`${x.moves.length + x.more.count} things need a look.`), await t.one(".mo h1"));
          await t.tidy("every move");
          await t.back();
        }
        await t.tap(`Show all ${x.clients.length}`);
        t.check("Show all shows all", (await t.words(t.ph ? ".mo-cl[data-client]" : ".mo-table tbody tr")).length === x.clients.length);
      },
    ],
  ],
  later: [
    [
      JAN4,
      "golden",
      async (t) => {
        await t.open();
        await t.home("Money");
        const m = t.twin.page.moves.find((v) => v.buttons.some((b) => b.act === "pickDay"))!;
        await t.p.locator('[data-act="pickDay"]').first().click();
        t.check("asks when", await t.sheet(`When should Merlin show ${m.face!.name} again?`));
        await t.tidy("Pick a day");
        await t.tap("Tomorrow", ".mo-sheet");
        const said = await t.one(".mo-sheet .mo-line.strong");
        t.check("the day it comes back is said before the tap", said === "Back on your list January 5.", said);
        await t.tap("Save this day", ".mo-sheet");
        t.twin.tap({ op: "later", move: m.id, day: "2027-01-05" });
        await t.home("the card is put away until tomorrow");
        t.check("...and the answer says the same day", (await t.says(/Back on your list/)) === said, await t.words(".toast .toast-t"));
        await t.undo();
        t.twin = new Twin(t.app.source(t.key));
        await t.home("Undo brings it back");
        // A day after the last one the card is any use: Merlin says the day it really comes back.
        await t.hush();
        const out = t.twin.page.moves.find((v) => v.kind === "opt-out")!;
        await t.p.locator('[data-move="opt-out"] [data-act="pickDay"]').first().click();
        await t.sheet(`When should Merlin show ${out.face!.name} again?`);
        t.check("no ready day is later than the day before the last one", same(await t.words(".mo-sheet .mo-ch button"), ["Tomorrow", "Monday", "January 14"]), await t.words(".mo-sheet .mo-ch"));
        await t.day("Another day", "2027-02-20");
        t.check("a later day: the words name the day the card comes back", (await t.one(".mo-sheet .mo-line.strong")) === "Back on your list January 14.", await t.words(".mo-sheet .mo-line"));
        await t.tap("Save this day", ".mo-sheet");
        t.twin.tap({ op: "later", move: out.id, day: "2027-02-20" });
        await t.home("put away until January 14");
        t.check("...as the answer does", (await t.says(/Back on your list/)) === "Back on your list January 14.", await t.words(".toast .toast-t"));
      },
    ],
    [
      JAN4,
      "lastDay",
      async (t) => {
        await t.open();
        await t.home("the last day to opt out is today");
        t.check("no day is left to pick, so the card doesn't offer one", same(await t.words('[data-move="opt-out"] button:not(.mo-logo)'), ["Ask for 6 months"]), await t.words('[data-move="opt-out"] button'));
      },
    ],
  ],
  keys: [
    [
      JAN4,
      "goal",
      async (t) => {
        const x = t.twin.page;
        await t.open();
        const chart = t.p.locator(".mo-plot").first();
        await chart.focus();
        for (const k of ["ArrowRight", "ArrowRight", "ArrowRight"]) await t.p.keyboard.press(k);
        const m = x.months[2];
        t.check("the arrow keys walk the months, and each says its parts", (await t.one(".mo-tip-h")) === `${m.name} ${m.year}` && (await t.words(".mo-tip b")).includes(usd(m.best)), await t.words(".mo-tip"));
        t.check("...and a reader hears them", ((await chart.getAttribute("aria-valuetext")) ?? "").includes(usd(m.best)), await chart.getAttribute("aria-valuetext"));
        t.check("...the same twelve are a list for a reader", (await t.p.locator(".mo-chart ul.w-sr li").count()) === 12);
        await t.p.keyboard.press("Escape");
        t.check("Escape puts the card away", await t.gone(".mo-tip"));
        await t.p.keyboard.press("Tab");
        const ring = () => t.p.evaluate(() => ((e) => e && getComputedStyle(e).outlineStyle !== "none" && parseFloat(getComputedStyle(e).outlineWidth) > 0)(document.activeElement));
        t.check("Tab shows a ring around where it is", await ring());
        // A tap: chosen by its color, with no ring, and none on the first answer either.
        await t.tap("Change goal");
        await t.p.locator(".mo [role=group] button").nth(1).click();
        t.check("a tap leaves no ring", !(await ring()));
        t.check("one answer is chosen in each question", await t.p.evaluate(() => [...document.querySelectorAll(".mo [role=group]")].every((g) => g.querySelectorAll('[aria-pressed="true"]').length <= 1)));
        await t.back();
        // A sheet: Escape closes it, and the button that opened it has the focus again.
        await t.client("Norwood Dental");
        const open = t.p.locator(".mo-b", { hasText: "Something changed" });
        await open.focus();
        await t.p.keyboard.press("Enter");
        await t.sheet("What changed with Norwood Dental?");
        t.check("the focus is in the sheet, and stays there", await t.until(() => !!document.activeElement?.closest(".mo-sheet")));
        for (let k = 0; k < 14; k++) await t.p.keyboard.press("Tab");
        t.check("...after 14 Tabs too", await t.p.evaluate(() => !!document.activeElement?.closest(".mo-sheet")));
        await t.p.keyboard.press("Escape");
        t.check("Escape closes it, and the focus is back on the button", (await t.gone(".mo-sheet")) && (await t.until(() => document.activeElement?.textContent === "Something changed")));
      },
    ],
  ],
  terms: [
    [
      JAN4,
      "one",
      async (t) => {
        // A new name typed, and saved with the very next tap: it is the name.
        await t.open();
        await t.client("Coppervale Health");
        await t.changed("Coppervale Health", "Fix a detail");
        await t.tap("Change the company");
        await t.p.locator(".mo .cf-change:visible").click();
        await t.p.locator(".mo [role=combobox]:visible").first().fill("Dunmere Freight");
        await t.tap("Save changes");
        t.check("a name typed right before Save is kept", await t.until(() => /Dunmere Freight/.test(document.querySelector<HTMLElement>(".mo-who")?.innerText ?? "")), await t.words(".mo-who"));
      },
    ],
    [
      JAN4,
      "golden",
      async (t) => {
        const name = "Coppervale Health";
        await t.open();
        await t.client(name);
        await t.changed(name, "Fix a detail");
        await t.title(`What do you earn from ${name}?`);
        await t.tidy("an agreement on file");
        await t.type("How much each month?", "9000");
        await t.tap("Save changes");
        const x = t.twin.who(name);
        t.twin.tap({ op: "setTerm", client: x.id, term: x.terms.find((v) => !v.past)!.id, set: { amount: "$9,000" } });
        t.check("a detail is fixed in one save", await t.title(t.twin.who(name).title), await t.one(".mo h1:not(.w-sr)"));
        await t.saved("a detail");
        await t.hush();
        await t.changed(name, `Remove ${name}`);
        t.check("taken off only after a yes", await t.sheet(`Take ${name} off your list?`));
        await t.tidy("Take them off?");
        await t.tap("Take them off");
        const kept = t.twin;
        t.twin = new Twin(kept.s).tap({ op: "removeClient", client: x.id });
        await t.home("Money without them");
        await t.undo();
        t.twin = kept;
        await t.home("Undo brings them back, money and all");
        await t.saved("Undo");
        // Taken off again, and typed in again somewhere else before Undo: never two of one client.
        await t.hush();
        await t.client(name);
        await t.changed(name, `Remove ${name}`);
        await t.tap("Take them off");
        const gone = new Twin(t.twin.s).tap({ op: "removeClient", client: x.id }).said;
        t.check("the answer to a client taken off", (await t.says(/off your list/)) === gone, await t.words(".toast .toast-t"));
        await t.app.api(t.key, { op: "addClient", name, term: { kind: "retainer", amount: "7000", until: null, next: "2027-02-01", notice: 30 } });
        await t.undo(gone);
        const no = `That can't be undone. ${name} is on your list again.`;
        t.check("an Undo that can't be says why in one line", (await t.says(/can't be undone/)) === no, await t.words(".toast .toast-t"));
        const now = (await t.app.api(t.key)) as MoneyPage;
        await t.home("...and changes nothing", now);
        // Taken off in another window while their page is open in this one: Money itself, never an empty page.
        t.twin = new Twin(now.source);
        await t.hush();
        await t.client(name);
        await t.app.api(t.key, { op: "removeClient", client: t.twin.who(name).id });
        await t.changed(name, "They are leaving");
        await t.tap("Save last day", ".mo-sheet");
        await t.home("a client taken off in another window", (await t.app.api(t.key)) as MoneyPage);
      },
    ],
    [
      JAN4,
      "ended",
      async (t) => {
        const name = "Coppervale Health";
        await t.open();
        await t.home("a contract that ended");
        const id = t.twin.who(name).id;
        await t.tap("Yes, still working");
        t.twin.tap({ op: "still", client: id, yes: true });
        await t.home("they still pay, month to month");
        await t.saved("they still pay");
      },
    ],
  ],
  fast: [
    [
      JAN4,
      "golden",
      async (t) => {
        await t.open();
        await t.home("Money");
        const plain = t.twin.page;
        const id = t.twin.who("Norwood Dental").id;
        // The server hears of the tap only once the screen has shown it: a screen that waits for the answer never shows it.
        let line: "held" | "open" | "dead" = "held";
        await t.p.route("**/api/money", async (r: any) => {
          if (r.request().method() !== "POST") return r.continue();
          while (line === "held") await new Promise((f) => setTimeout(f, 25));
          return line === "dead" ? r.abort() : r.continue();
        });
        await t.client("Norwood Dental");
        await t.changed("Norwood Dental", "They are leaving");
        const day = await t.p.evaluate(() => document.querySelector<HTMLElement>('.mo-sheet .mo-opt[aria-pressed="true"]')?.dataset.last);
        t.twin.tap({ op: "leaving", client: id, day: day! });
        const want = t.twin.who("Norwood Dental").title;
        await t.tap("Save last day", ".mo-sheet");
        t.check("a save shows at once, before the server has answered", await t.title(want), await t.words(".mo h1"));
        line = "open";
        await t.says(/./);
        await t.saved("the slow save");
        await t.hush();
        line = "dead";
        await t.changed("Norwood Dental", "They are staying");
        t.check("a tap that never arrived says so in a plain sentence", /couldn't be reached\. Check your connection/.test(await t.says(/reached/)), await t.words(".toast .toast-t"));
        t.check("...and the numbers go back", (await t.title(want)) && !same(plain.sum, t.twin.page.sum));
      },
    ],
  ],
  moved: [
    [
      MAR2,
      "moved",
      async (t) => {
        await t.open();
        await t.home("a deal whose month passed");
        const card = t.p.locator('[data-move="moved"]').first();
        t.check('"They signed" is its first button', (await card.locator(".mo-acts button").first().innerText()) === "They signed");
        await card.locator('[data-act="month"]').click();
        await t.sheet("When does work with Larkfield Energy start?");
        await t.tidy("Change month");
        await t.tap("May", ".mo-sheet");
        await t.tap("Move to May", ".mo-sheet");
        t.twin.s = { ...t.twin.s, deals: t.twin.s.deals.map((d) => ({ ...d, start: "2027-05" })) };
        await t.home("work starts in May");
        await t.saved("work starts in May");
      },
    ],
    [
      MAR2,
      "moved4",
      async (t) => {
        await t.open();
        await t.home("four deals whose month passed");
        await t.tap("Go one by one");
        t.check("one card each, with its own answers", (await t.title("4 deals need an answer.")) && (await t.words('[data-move] [data-act="signed"]')).length === 4, await t.words("[data-move] h2"));
        await t.tidy("one by one");
      },
    ],
    [
      APR2,
      "leftOut",
      async (t) => {
        const x = t.twin.page;
        await t.open();
        await t.home("a deal whose month passed twice");
        t.check("out of Best case, and the card says so", x.leftOut?.deals.length === 1 && (await t.words('[data-move="real"] .mo-acts button')).join(", ") === "Still real, They signed, Change month, Deal is lost", await t.words("[data-move]"));
        t.check("...Best case says how many are left out", (await t.words(".mo-pairs .mo-link")).includes(x.leftOut?.words ?? "?"), await t.words(".mo-pairs"));
        await t.tap("Still real");
        t.twin.tap({ op: "stillReal", deal: t.twin.s.deals[0].id });
        await t.home('"Still real" counts it again');
        await t.saved("Still real");
      },
    ],
    [
      MAR2,
      "past",
      async (t) => {
        await t.open();
        await t.home("Past clients");
        const x = t.twin.page;
        t.check("everyone who left is there, the newest first", x.past.length >= 3, x.past.map((c) => c.line));
        if (!t.ph) return;
        await t.client(x.past[0].face.name);
        t.check("the same page and the same button", (await t.title(x.past[0].title)) && (await t.words(".mo-b")).includes("Something changed"));
        await t.tidy("a past client");
      },
    ],
  ],
  back: [
    [
      JAN4,
      "goal",
      async (t) => {
        await t.open();
        await t.home("Money");
        // On a computer the page's own column scrolls. In a low window every screen is longer than it, so none starts at the top by luck.
        if (!t.ph) await t.p.setViewportSize({ width: 1280, height: 420 });
        const row = t.p.locator(t.ph ? ".mo-cl[data-client]" : ".mo-table .who").last();
        await row.scrollIntoViewIfNeeded();
        const y = await t.place();
        if (!t.ph) t.check("Money is scrolled down", y > 50, y);
        await row.click();
        await t.p.waitForSelector(".mo-who");
        t.check("a client opens at the top, its name in sight", (await t.place()) < 2 && (await t.until(() => (document.querySelector(".mo-who")?.getBoundingClientRect().top ?? -1) >= 0)), await t.place());
        if (!t.ph) t.check("...and it could have been scrolled", await t.p.evaluate(() => { const c = document.querySelector(".mo")!.closest("main")!; return c.scrollHeight > c.clientHeight + 20; }));
        /** Where the browser's history stands: how many entries, and whose the last one is. */
        const at = () => t.p.evaluate(() => [history.length, history.state?.tpSheet ?? "", history.state?.tpd ?? ""]);
        // The client's own place comes first, a moment after the page shows.
        await t.until(() => !!history.state?.tpSheet);
        const client = await at();
        await t.tap("Something changed");
        await t.p.waitForSelector(".mo-sheet");
        // A sheet takes its place on the history a moment after it shows; nobody's finger is that fast.
        await t.until((was: string) => (history.state?.tpSheet ?? "") !== was, client[1]);
        const sheet = await at();
        await t.p.goBack();
        t.check("Back closes the sheet first", (await t.gone(".mo-sheet")) && !!(await t.p.locator(".mo-who").count()), { client, sheet, now: await at() });
        await t.p.goBack();
        t.check("...then the client, and Money is where it was", (await t.title(t.twin.page.head.title)) && Math.abs((await t.place()) - y) < 3, [y, await t.place()]);
        // A client's row in the 12 months, and back through both.
        await t.tap(/^\s*See by client/);
        await t.p.waitForSelector(t.ph ? ".mo-seg" : ".mo-sch");
        await t.p.locator("[data-row] button, button[data-row]").first().click();
        await t.p.waitForSelector(".mo-who");
        t.check("the way back is named", (await t.one(".mo-back")).endsWith("12 months"), await t.one(".mo-back"));
        await t.back("12 months");
        await t.p.waitForSelector(t.ph ? ".mo-seg" : ".mo-sch");
        await t.back();
        await t.home("Money again");
      },
    ],
  ],
};

/** Money, 12 months and one client, for one kind of member. */
async function sweep(t: Walk) {
  const x = t.twin.page;
  await t.open();
  if (x.empty) {
    t.check("nothing on file: the ways in", (await t.title(x.start.title)) && (await t.words(".mo-way")).length === 3, await t.words(".mo h1"));
    if (x.draftsWords) t.check("what waits to be checked comes first", !!(await t.p.locator("[data-found]").count()));
    return t.tidy("Money");
  }
  await t.home("Money");
  await t.tidy("Money");
  // With proposals alone there is no client to see.
  if (x.months.some((m) => m.best > 0) && x.clients.length) {
    await t.tap(/^\s*See by client/);
    await t.p.waitForSelector(t.ph ? ".mo-seg" : ".mo-sch");
    if (t.ph) {
      t.check("each client's year, with its sum", same((await t.names(".mo-yc .n b")).slice(0, 10), [...x.rows.filter((r) => r.kind === "client").slice(0, x.rows.filter((r) => r.kind === "client").length > 11 ? 10 : 11), ...x.rows.filter((r) => r.kind === "deal")].slice(0, 10).map((r) => r.face.name)), await t.names(".mo-yc .n b"));
      await t.tidy("12 months by client");
      await t.tap("By month");
      const q = x.quarters.filter((v) => v.whole);
      t.check("the quarters add up", (await t.words('.mo-qt [role=row]:last-child [role=cell]')).length === q.length);
    } else {
      const sums = await t.words(".mo-sch .mo-side-sums b");
      t.check("Committed and Best case at the end of the year", same(sums, [usd(x.sum.committed), usd(x.sum.best)]), sums);
      const best = (await t.words(".mo-sg.sum .mo-m12")).length;
      // Committed, Best case, and with proposals out a row for all of them signing.
      t.check("twelve months in each row of totals", best === 2, best);
    }
    await t.tidy("12 months");
    await t.back();
    await t.title(x.head.title);
  }
  const c = x.clients.find((v) => v.pay) ?? x.past.find((v) => !cardsNow(x).some((m) => m.kind === "still" && m.client === v.id));
  if (!c) return;
  await t.client(c.face.name);
  t.check("one client: the headline and every fact", (await t.title(c.title)) && same((await t.words(".mo-pair")).slice(0, c.facts.length), c.facts.map((f) => `${f.label} ${f.value}`)), { got: await t.words(".mo-pair"), want: c.facts });
  await t.tidy("one client");
}

/** Members whose walk holds Money against the engine itself, and looks at each of their screens. */
const WALKED = new Set(["again", "missing", "wins", "yes", "waits", "lastDay", "joins", "late"]);

/** Every short class name the walks have seen on Money's own elements ("n", "two", "hot"). A logo and the company box are the app's own pieces, with their own sheets. */
const worn = new Set<string>();
/** One of them that another style sheet styles by its bare name: that sheet paints Money too, on the pages where both are loaded. */
function borrowed(): string[] {
  const files = readdirSync(path.join(ROOT, "app"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css") && !f.includes("work/money/"));
  return files.flatMap((f) => {
    const text = readFileSync(path.join(ROOT, "app", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const all = [...text.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(",")).map((x) => x.trim());
    return all.filter((x) => /^(?:\.[a-z][a-z0-9]*)+$/.test(x) && x.slice(1).split(".").every((c) => worn.has(c))).map((x) => `${x} in ${f}`);
  });
}

async function main() {
  if (!PORT || !existsSync(path.join(ROOT, ".next/BUILD_ID"))) return console.log("SKIP: set MONEYUI_PORT and run npm run build");
  const br = await chromium().launch();
  const jobs: { day: string; name: string; key: string; w: number; run: (t: Walk) => Promise<void> }[] = [];
  for (const w of WIDTHS) {
    if (!ONLY.size || ONLY.has("sweep")) for (const k of Object.keys(WORLDS).filter((x) => !WALKED.has(x))) jobs.push({ day: worldOf(k).today, name: k, key: `${k}:${w}`, w, run: sweep });
    for (const [name, walks] of Object.entries(WALKS)) if (!ONLY.size || ONLY.has(name)) for (const [day, world, run] of walks) jobs.push({ day, name: walks.length > 1 ? `${name} (${world})` : name, key: `${world}:${name}${w}`, w, run });
  }
  try {
    for (const day of [...new Set(jobs.map((j) => j.day))].sort()) {
      const todo = jobs.filter((j) => j.day === day);
      const t0 = Date.now();
      const app = await moneyApp(br, PORT, day, todo.map((j) => j.key), READER);
      try {
        await Promise.all(
          Array.from({ length: AT_ONCE }, async () => {
            for (let j = todo.shift(); j; j = todo.shift()) {
              const t = new Walk(app, j.name, j.key, j.w);
              try {
                await j.run(t);
              } catch (e) {
                t.check("gets to the end", false, `${(e as Error).message.split("\n").slice(0, 3).join(" ")} | on the screen: ${await t.one(".mo h1, .pn h1").catch(() => "")}`);
              }
              await t.p?.context().close();
            }
          }),
        );
        if (app.errors.length) failed++;
        console.log(`${app.errors.length ? "FAIL" : "PASS"} ${day}: no page broke and no request failed on the server${app.errors.length ? `: ${JSON.stringify(app.errors.slice(0, 5))}` : ""} (${Math.round((Date.now() - t0) / 1000)} s)`);
        if (!app.errors.length) passed++;
      } finally {
        await app.stop();
      }
    }
  } finally {
    await br.close();
  }
  const twice = borrowed();
  if (twice.length) failed++;
  else passed++;
  console.log(`${twice.length ? "FAIL" : "PASS"} no other style sheet styles a class of Money's by its bare name${twice.length ? `: ${twice.join(", ")}` : ""}`);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

void main();
