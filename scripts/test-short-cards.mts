/**
 * Short cards (CLAUDE.md, "Every interaction is easy, simple, foolproof and beautiful"; owner, Dec 6, 2026), checked in a
 * real browser on the main member screens for Free, the Pro trial and Pro, on an iPhone 13 and at 1440:
 *
 *   1. a card says at most ONE supporting line under its headline (its label tab, headline and buttons aside);
 *   2. that line is 12 words or fewer;
 *   3. no sentence shows twice on one screen;
 *   4. no "What this page is for" banner on any screen.
 *
 * A card is any of CARD below (the new design's panels and the older pages' cards). Its supporting
 * lines are its own paragraphs (p, .m-sub) on screen, outside a list, a table, a form, a button or link, a heading, its
 * label, a nested card and a "How this works" disclosure (which a member opens to read more, closed by default), each
 * block of words a line once it says something (four words or more, not a run of facts split by " · ").
 * Repeats are whole sentences of four words or more in paragraphs, headings, labels and lines, outside lists and tables
 * (a list's rows may share a status; three or more siblings drawn alike are a list).
 *
 *   BASE=http://localhost:PORT SEED_FILE=<the made-up seed> npx tsx scripts/test-short-cards.mts
 *
 * scripts/test-all.sh starts the server on the journey's made-up seed and state (scripts/make-test-seed.mjs, node
 * scripts/test-journey.mjs --state) with the brand and the new design on, as the quality bar does. Members: the journey's
 * Free (60), Pro (61) and trial (63). Optional: CARDS_PLANS=free,pro, CARDS_ONLY=<regex> on the page's path,
 * CARDS_VP=390 or 1440 for one width, CARDS_JSON=<file> for every card read (its text and word counts), CARDS_SHOTS=<dir> for a screenshot of each screen.
 * Every person and company on screen is made up.
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SEED_FILE = process.env.SEED_FILE || "";
const ONLY = process.env.CARDS_ONLY ? new RegExp(process.env.CARDS_ONLY) : null;
const SHOTS = process.env.CARDS_SHOTS || "";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 2400)}`}`);
};

/** The rule's numbers (CLAUDE.md). */
export const MAX_LINES = 1;
export const MAX_WORDS = 12;
const REPEAT_MIN_WORDS = 4;
/**
 * A card: the new design's panel and tabbed card, a page strip, and the older pages' cards (Credits and Plans .cnu-card and
 * .cnu-tile, Rate benchmarks .rt-card, the .tp-card, Hiring now's alert band, Workflows' gallery). A list's rows (a directory
 * card, a role card) are records, not cards: they are lists.
 */
const CARD = ".m-panel, .m-tabbed, .m-card, .ws-strip, .wb-strip, .tp-card, .cnu-card, .cnu-tile, .rt-card, .hn-band, .al-gallery";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}

/** The journey's members (scripts/test-journey.mjs ROLES). */
const PLANS: Record<string, number> = { free: 60, trial: 63, pro: 61 };
/** The main member screens (a company's record is added from the seed, its first person's card from there). */
const PAGES = [
  "/",
  "/?p=radar",
  "/?p=table",
  "/?v=hiring&t=seats",
  "/?p=warm",
  "/?p=network",
  "/?t=people",
  "/?t=seats",
  "/?p=seats",
  "/?p=pipeline",
  "/?p=rates",
  "/?p=credits",
  "/?p=billing",
  "/?p=settings",
  "/?p=workflows",
  "/?p=peers",
  "/?p=messages",
  // A company's record, opened from Target Companies (its first row), and the first person's card on it.
  "company",
];

/* ---------- the probe that runs in the page (a string, so no bundler helper reaches the page) ---------- */
const PROBE = `(${String.raw`(cfg) => {
  const vis = (e) => {
    if (!e.getClientRects().length) return false;
    const s = getComputedStyle(e);
    if (s.visibility === "hidden" || +s.opacity === 0) return false;
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && s.clip === "auto" && s.clipPath === "none";
  };
  const clean = (t) => (t || "").replace(/\s+/g, " ").trim();
  const words = (t) => clean(t).split(" ").filter((w) => /[A-Za-z0-9$]/.test(w)).length;
  const CARD = cfg.card;
  const NOT_LINE = "li, table, [role=row], [role=listitem], [role=list], [role=table], [role=grid], [role=option], [role=tabpanel] [role=list], button, a, label, form, fieldset, select, h1, h2, h3, h4, h5, h6, .m-eyebrow, [role=dialog], dialog, [data-how], details, [aria-live], [role=status], [data-own-words], blockquote, .toast";
  const main = document.querySelector("main") || document.body;
  // A list drawn without list markup is a list too: three or more siblings of one kind (rows, cards of people), or two
  // boxes of one kind side by side (two plans, two tiles). Two paragraphs of one kind are two lines, never a list.
  const listy = (e) => {
    for (let a = e; a && a !== main; a = a.parentElement) {
      const par = a.parentElement;
      if (!par || !a.className || typeof a.className !== "string") continue;
      let same = 0;
      for (const k of par.children) if (k.tagName === a.tagName && k.className === a.className) same++;
      if (same >= 3 || (same >= 2 && /^(DIV|SECTION|ARTICLE|LI)$/.test(a.tagName))) return true;
    }
    return false;
  };
  // A line is words that say something: four words or more, never a run of facts ("SaaS · 11–50 · Austin, TX"), a count
  // ("0 of 6 done", "3 of 17 functions, every company size") or a tag ("Most chosen", "$59 a month").
  const prose = (t) => words(t) >= 4 && !/ · /.test(t) && !/^[\d,]+ of [\d,]+ [a-z]+[^.]*$/i.test(t);
  const isBlock = (e) => !/^inline/.test(getComputedStyle(e).display);
  const cards = [];
  for (const c of main.querySelectorAll(CARD)) {
    if (!vis(c) || c.closest("[role=dialog], dialog, [data-how], [aria-hidden=true], nav")) continue;
    let head = [...c.querySelectorAll("h1, h2, h3, h4")].find((h) => vis(h) && h.closest(CARD) === c) || null;
    // The card's own words outside its headline, label, buttons, lists and disclosures, block by block: each block a line.
    const blocks = new Map();
    const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const e = n.parentElement;
      if (!e || !clean(n.nodeValue) || e.closest(CARD) !== c || !vis(e)) continue;
      const out = e.closest(NOT_LINE);
      if (out && c.contains(out)) continue;
      if (listy(e)) continue;
      let blk = e;
      while (blk !== c && !isBlock(blk)) blk = blk.parentElement;
      const cur = blocks.get(blk) || [];
      cur.push(n);
      blocks.set(blk, cur);
    }
    const lines = [];
    for (const [blk, ns] of blocks) {
      // A block that leads with a bold phrase and has no heading above it: the bold phrase is its headline (an older card's "<strong>Title.</strong> line").
      let t = clean(ns.map((n) => n.nodeValue).join(" ")).replace(/\s+([.,!?:;])/g, "$1");
      const lead = /^(STRONG|B)$/.test(blk.tagName) ? blk : blk.querySelector(":scope > strong, :scope > b, :scope > span > strong");
      if (!head && lead && clean(lead.innerText) && t.startsWith(clean(lead.innerText))) {
        head = lead;
        t = clean(t.slice(clean(lead.innerText).length));
      }
      if (!t || !/[A-Za-z]{2}/.test(t) || !prose(t)) continue;
      lines.push({ t, w: words(t) });
    }
    const label = c.querySelector(".m-eyebrow");
    cards.push({ label: label && label.closest(CARD) === c ? clean(label.innerText) : "", head: head ? clean(head.innerText) : "", lines, words: words(c.innerText) });
  }
  // Sentences on screen, outside lists and tables, from main: the words of paragraphs, headings, labels and lines.
  const sent = [];
  const TEXT = "p, h1, h2, h3, h4, .m-sub, .m-small, .m-eyebrow";
  for (const e of main.querySelectorAll(TEXT)) {
    if (!vis(e) || e.closest("li, table, [role=row], [role=listitem], [role=option], [role=dialog], dialog, [data-how], select, button, a, [aria-live], [role=status], [data-own-words], blockquote, nav, .toast")) continue;
    if (e.parentElement && e.parentElement.closest(TEXT) && main.contains(e.parentElement.closest(TEXT))) continue;
    if (listy(e)) continue;
    for (const s of clean(e.innerText).split(/(?<=[.!?])\s+/)) if (words(s) >= cfg.minWords) sent.push(s.replace(/[.!?]+$/, "").toLowerCase());
  }
  const counts = {};
  for (const s of sent) counts[s] = (counts[s] || 0) + 1;
  const repeats = Object.entries(counts).filter(([, n]) => n > 1).map(([s, n]) => n + "x " + s);
  const strip = /What (this page|Home|Settings|[A-Z][a-z]+) is for\./.test(document.body.innerText) || [...document.querySelectorAll("[aria-label='About this page']")].some((e) => vis(e) && /is for\./.test(e.innerText));
  return { cards, repeats, strip, text: words(main.innerText) };
}`})`;

async function main() {
  if (!BASE || !SEED_FILE) {
    console.log("SKIP: set BASE and SEED_FILE (the journey's made-up seed)");
    return;
  }
  const seed = JSON.parse(readFileSync(SEED_FILE, "utf8"));
  if (!seed.members.every((x: any) => /@example\.com$/.test(x.email))) throw new Error("refusing to run: the seed is not the made-up one");
  const pages = PAGES.filter((p) => !ONLY || ONLY.test(p));
  const want = (process.env.CARDS_PLANS || Object.keys(PLANS).join(",")).split(",").map((x) => x.trim()).filter((p) => PLANS[p] !== undefined);
  const pw = await playwright();
  const br = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const all: Record<string, string[]> = { lines: [], words: [], repeats: [], strip: [], loads: [] };
  const dump: any[] = [];
  for (const plan of want) {
    const token = seed.members[PLANS[plan]].token;
    for (const phone of [true, false].filter((x) => !process.env.CARDS_VP || process.env.CARDS_VP === (x ? "390" : "1440"))) {
      const vp = phone ? "390" : "1440";
      const ctx = await br.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
      await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
      const pg = await ctx.newPage();
      for (const p of pages) {
        const where = `${plan} ${vp} ${p}`;
        try {
          if (p === "company") {
            await pg.goto(`${BASE}/?p=table`, { waitUntil: "networkidle", timeout: 30000 });
            await pg.waitForTimeout(1200);
            // A member with no opportunities yet (none hiring in their function inside their ideal client, none with a way in)
            // sees Opportunities empty: the company is then the first row of All Companies.
            if (!(await pg.locator(".m-tr[data-row] a.m-co").count())) {
              await pg.click('.m-tab[data-tab="all"]', { timeout: 15000 });
              await pg.waitForTimeout(800);
            }
            await pg.click(".m-tr[data-row] a.m-co", { timeout: 15000 });
            await pg.waitForLoadState("networkidle");
          } else await pg.goto(`${BASE}${p}`, { waitUntil: "networkidle", timeout: 30000 });
        } catch (e) {
          all.loads.push(`${where}: ${String(e).slice(0, 120)}`);
          continue;
        }
        await pg.waitForTimeout(1500);
        const res: any = await pg.evaluate(`(${PROBE})(${JSON.stringify({ minWords: REPEAT_MIN_WORDS, card: CARD })})`);
        if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `${plan}-${vp}-${p.replace(/[^a-z0-9]+/gi, "_") || "home"}.png`), fullPage: true });
        dump.push({ where, words: res.text, cards: res.cards, repeats: res.repeats });
        for (const c of res.cards) {
          const name = `${where} [${c.label || c.head || "card"}]`;
          if (c.lines.length > MAX_LINES) all.lines.push(`${name}: ${c.lines.length} lines: ${c.lines.map((l: any) => l.t).join(" | ")}`);
          for (const l of c.lines) if (l.w > MAX_WORDS) all.words.push(`${name}: ${l.w} words: ${l.t}`);
        }
        for (const r of res.repeats) all.repeats.push(`${where}: ${r}`);
        if (res.strip) all.strip.push(where);
      }
      await ctx.close();
    }
  }
  await br.close();
  if (process.env.CARDS_JSON) writeFileSync(process.env.CARDS_JSON, JSON.stringify(dump, null, 1));
  const uniq = (k: string) => [...new Set(all[k])];
  check("every screen loads", !all.loads.length, all.loads);
  check(`a card has at most ${MAX_LINES} supporting line (${uniq("lines").length})`, !all.lines.length, uniq("lines").slice(0, 40));
  check(`a supporting line is ${MAX_WORDS} words or fewer (${uniq("words").length})`, !all.words.length, uniq("words").slice(0, 40));
  check(`no sentence twice on one screen (${uniq("repeats").length})`, !all.repeats.length, uniq("repeats").slice(0, 40));
  check(`no "What this page is for" banner (${uniq("strip").length})`, !all.strip.length, uniq("strip"));
  console.log(`\n${passes} passed, ${failures} failed (${dump.length} screens read)`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
