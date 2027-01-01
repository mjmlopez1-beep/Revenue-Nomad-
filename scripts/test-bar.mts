/**
 * The quality bar, checked in a real browser (docs/QUALITY-BAR.md, "How it's checked"). It walks every public page
 * and every page in the signed-in app's navigation for several plans, at 1440 and at 390 (an iPhone 13), and fails on:
 *
 *   1. console errors, page errors and hydration warnings;
 *   2. failed requests (4xx and 5xx, except the 401s a signed-out page expects);
 *   3. broken images;
 *   4. internal links that answer 404;
 *   5. a page wider than the screen (horizontal scroll);
 *   6. em dashes, AI words, tired words or "we" in the words on screen (scripts/copyRules.mts, the copy suite's rules);
 *   7. a button outside the one button system (.m-btn in the app, .btn on the older pages, .mk-btn on the landing: one primary, one secondary,
 *      one quiet) or a system button off its height, corners, font or casing;
 *   8. a font family outside the brand's (one for the interface and headings, one for labels and figures, the wordmark's), and
 *      with the brand on a colour outside it (the old design's amethyst, cobalt, volt, ember, pine: docs/brand.md);
 *   9. an empty state on screen with no button or link to fix it;
 *  10. a tap target under 44 by 44 on the phone;
 *  11. words cut off or spilling out of their box;
 *  12. controls or words drawn over each other.
 *  13. the signed-in window scrolling as a document, a table page taller than the window, or its footer cut (1350 by 896 and
 *      1280 by 720, the sizes members use; see "opened states" below);
 *  14. a state that only shows once something is opened: the plans dialog with its main button out of reach, a popover over its
 *      own button or off the screen, the collapsed sidebar without its settings, a long list pushing the table out of reach.
 *
 *  15. a signed-in page without exactly one main and one h1, with cards marked up as articles, or a sidebar control with no name.
 *
 * Why 13 to 15 exist (QA of Dec 2026, UX-9, UX-10, UX-15, UX-18, UX-20, UX-2, UX-7): this suite walked 1440 and 390 only, and
 * only each page as loaded. It measured horizontal overflow and never vertical. It left the header, dialogs and menus out of
 * the overlap check, and it opened nothing. So a page 8px taller than a 896 window, a dialog cut at 720, a popover over its
 * button and a collapsed sidebar all passed.
 *
 *   BASE=http://localhost:PORT SEED_FILE=<the made-up seed> npx tsx scripts/test-bar.mts
 *
 * The server runs on the journey's made-up seed and state (scripts/make-test-seed.mjs, node scripts/test-journey.mjs
 * --state), with RN_UI3=on and billing on; scripts/test-all.sh starts it. The members are the journey's:
 * Free, Pro, Close, the trial and one not set up yet. Optional: BAR_PLANS=free,pro to walk fewer plans, BAR_ONLY=<regex>
 * to walk only matching paths, BAR_SHOTS=<dir> to keep a screenshot of every page, BAR_JSON=<file> for every finding.
 * BAR_WIDTH=1600 walks another screen width in place of 1440 (the side menu is wider from 1,600).
 * Every person and company on screen is made up.
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AI_NAMES, AI_WORD, EM_DASH, MODEL_WORDS, NOT_NETWORK_WORDS, TIRED, TOOL_WORDS, WE_ANY } from "./copyRules.mts";

const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SEED_FILE = process.env.SEED_FILE || "";
const SHOTS = process.env.BAR_SHOTS || "";
const ONLY = process.env.BAR_ONLY ? new RegExp(process.env.BAR_ONLY) : null;
let passes = 0;
let failures = 0;
const findings: { check: string; where: string; detail: unknown }[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 1600)}`}`);
};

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

/* ---------- what is allowed ---------- */

/** The pages outside the app. A missing page shows the 404 (its status is expected). */
const PUBLIC = ["/", "/privacy", "/terms", "/data", "/beta", "/remove", "/check", "/no-such-page-bar"];
/** Pages every member can reach from the gear menu and the account menu, besides the sidebar's links. */
const MENU_PAGES = ["?p=settings", "?p=credits", "?p=billing", "?p=notifications", "?p=integrations", "?p=proposals", "?p=evidence", "?p=alerts", "?p=fractionals"];
/** The journey's members (scripts/test-journey.mjs ROLES): each plan the screens differ by, and one not set up yet. */
const PLANS: Record<string, number> = { free: 60, pro: 61, close: 62, trial: 63, new: 2 };

/**
 * The brand's families (app/post/ui3/skin.css, app/landing/skin/skin.css): Plus Jakarta Sans for the interface and
 * headings, labels and figures (no monospace anywhere), Young Serif for the wordmark only. The first family a box asks for is
 * what is checked; a family a browser falls back to (system-ui, monospace) means a font that never loaded.
 */
const FONTS = ["Plus Jakarta Sans Variable", "Plus Jakarta Sans", "Young Serif"];
/** Young Serif is the wordmark's alone. */
const WORDMARK = ".m-brand, .mk-wordmark, .mk-logo, .bm-word, [data-wordmark]";

/**
 * The one button system. In the app: .m-btn with .m-btn-primary (lime, one a view), .m-btn-secondary (outlined) or
 * .m-btn-ghost (quiet), and .m-btn-sm for a row; the older pages' .btn tones draw the same three under the brand
 * (skin.css). On the landing page: .mk-btn (primary, quiet). On the other public pages: .btn. A control drawn as a button
 * (a fill or an outline, words on it) carries one of these classes, or is one of the components below, which are not
 * buttons: a filter chip, a tab or segment, a menu row, a nav item, a card that opens, a form field.
 */
const SYSTEM_BTN = /(^|\s)(m-btn|mk-btn|btn)(\s|$)/;
const NOT_BUTTONS = [
  // .u3-view: a menu place's views (ViewBar.tsx: Companies, People, Seats), a row of tabs like .m-tab.
  ".m-nav-item", ".m-tab", ".u3-view", "[role=tab]", "[role=menuitem]", "[role=menuitemradio]", "[role=option]", "[role=switch]", "[role=checkbox]", "[role=radio]",
  "[aria-pressed]", ".m-fchip", ".m-chip", ".m-iconbtn", ".m-user", ".m-gear", ".m-crumb a", "[role=tablist] *", "[role=radiogroup] *", "[role=menu] *",
  "input", "select", "textarea", "summary", "label",
  // The chips (docs/design-system.md, Chip): the filter chip, the chip, the earning chip ("Add · +1 credit").
  ".m-give",
  // The ask and earn chips of the workbenches (Try: deciders I already know; + Add a person, earn 1 credit): the chip shape, round ends.
  ".wb-askchip",
  ".ppl-earn",
  ".hn-earn",
  // The credits meter in the top bar: a count with its bar that opens Credits (TopBar.tsx), drawn in the secondary button's box.
  ".tp-credits",
];
/** Heights of a system button: 36 (.m-btn-sm, .btn-sm), 44 (the default, and every button on a phone), 48 (.btn-lg). */
const BTN_HEIGHTS = [36, 44, 48];
/** Corners: 12px for every button with the brand on (Figma BG22: buttons 12); without it, 10px for the app's buttons
 * and the landing page's .mk-btn keeps the landing's 12px. */
const BTN_RADIUS = (cls: string) => (BRAND_ON || /\bmk-btn\b/.test(cls) ? "12px" : "10px");

/**
 * The legal pages (Privacy, Terms, Where your data goes) are Revenue Nomad's disclosures: they name the model provider
 * and the member's own tools, and speak as the company ("we"). Every other page is Merlin speaking.
 */
const LEGAL = /^\/(privacy|terms|data)$/;
/** Pages outside the app, where LinkedIn is never named (the member's own export is "a connections file you upload"). */
const NO_LINKEDIN = /^\/(|privacy|terms|data|remove|beta|check)$/;
/** Where a member connects or uses their own Claude or Clay (scripts/test-copy.mts CLAUDE_OK and CLAY_OK, by page). */
const TOOL_PAGES = /[?&]p=(integrations|settings|workflows|billing|evidence|network|warm)\b|^\/(beta)?$/;

/**
 * The brand's colours (docs/brand.md, Figma BG13): evergreens, paper and bone, ink and moss, sage and mist, lime for action and gold
 * for discovery. The brand is the only look, so no page shows the old design's colours: amethyst, cobalt,
 * volt and ember by hue, and the old pine, forest and gold by value. Errors keep their red. Other companies' own marks (a sign-in
 * button's logo, a connected app's tile) and a member's own document are theirs, not the brand's.
 */
const BRAND_ON = true;
const OLD_HEX: Record<string, string> = {
  "#073f2f": "pine", "#0e5640": "pine", "#103e32": "forest", "#1d5a47": "forest", "#2f7a5f": "forest", "#155240": "forest", "#0f3a2f": "forest", "#164a3c": "forest", "#2c5e4c": "forest",
  "#0b6b45": "volt ink", "#e8fbf2": "volt soft", "#d6a04d": "old gold", "#8a5f17": "old gold", "#fbefdb": "old gold", "#f1d7a8": "old gold", "#ffc12e": "saffron", "#b23a0a": "ember ink",
};
// The Nomad avatars (app/ui/Avatar.tsx .av-art) are illustration with their own palette of pops (lib/avatar.ts AV_HEX, checked
// for contrast in test-avatars), so their drawn marks are not the interface's colours.
// The one violet in the brand: the small Coming soon and Beta tags in the menu (owner, 2026-12-16; docs/brand.md).
const NOT_PALETTE = "[data-third-party], .svc-i svg, .pe-canvas, [data-own-doc], .av-art, .u3-soon-tag, .ws-pill-beta";

/** The empty states: their classes (app/ui/system.tsx EmptyState, and each page's own). */
const EMPTY = "[class~=empty], [class*='-empty '], [class$='-empty'], .empty-state, [data-empty]";

/* ---------- the probe that runs in the page (a string, so no bundler helper reaches the page) ---------- */
const PROBE = `(${String.raw`(cfg) => {
  const out = { text: "", buttons: [], fonts: {}, empty: [], small: [], overflow: [], overlap: [], images: [], links: [], wide: 0, sysbtn: [] };
  const vis = (e) => {
    if (!e.getClientRects().length) return false;
    const s = getComputedStyle(e);
    if (s.visibility === "hidden" || +s.opacity === 0) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const label = (e) => ((e.getAttribute("aria-label") || e.innerText || e.getAttribute("title") || e.value || "").trim().replace(/\s+/g, " ").slice(0, 40));
  const where = (e) => {
    const c = (e.className && e.className.baseVal === undefined ? String(e.className) : "").trim().split(/\s+/).slice(0, 3).join(".");
    return e.tagName.toLowerCase() + (c ? "." + c : "") + (label(e) ? ' "' + label(e) + '"' : "");
  };
  out.wide = document.documentElement.scrollWidth - window.innerWidth;

  // Words on screen, with quotes and members' own words taken out (they are not Merlin speaking).
  const words = [];
  const QUOTE = "blockquote, q, [data-own-words], [contenteditable], textarea, script, style, noscript, svg";

  // Fonts: the first family of every box that draws words.
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const e = n.parentElement;
    if (!e || seen.has(e) || !vis(e)) continue;
    seen.add(e);
    if (!e.closest(QUOTE)) words.push(e.innerText && e.children.length === 0 ? e.innerText : [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join(" "));
    const s = getComputedStyle(e);
    const fam = s.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
    const k = fam + (fam === "Young Serif" && !e.closest(cfg.wordmark) ? " (outside the wordmark)" : "");
    (out.fonts[k] = out.fonts[k] || []).length < 3 && out.fonts[k].push(where(e));
    // Words cut off: a box that clips its words without an ellipsis, or words wider than the box they sit in.
    const cs = s;
    const er = e.getBoundingClientRect();
    if (er.width <= 2 || er.height <= 2 || cs.clip !== "auto" || cs.clipPath !== "none") continue; // words for screen readers only
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && /hidden|clip/.test(cs.overflowX) && cs.textOverflow !== "ellipsis" && cs.display !== "inline") out.overflow.push(where(e) + " clips " + (e.scrollWidth - e.clientWidth) + "px");
    else if (e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 0 && /hidden|clip/.test(cs.overflowY) && !cs.webkitLineClamp?.match?.(/^\d/) && cs.display !== "inline" && !/auto|scroll/.test(cs.overflowY)) out.overflow.push(where(e) + " clips " + (e.scrollHeight - e.clientHeight) + "px below");
  }

  out.text = words.join("\n");

  // Buttons: anything drawn as a button with words on it.
  const drawn = (e, s) => {
    const bg = s.backgroundColor;
    const filled = bg && bg !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(bg);
    const lined = ["Top", "Right", "Bottom", "Left"].filter((x) => parseFloat(s["border" + x + "Width"]) > 0 && !/rgba\([^)]*,\s*0\)$/.test(s["border" + x + "Color"])).length >= 3 || /inset 0px 0px 0px 1px/.test(s.boxShadow);
    return filled || lined;
  };
  for (const e of document.querySelectorAll("button, a[href], [role=button], input[type=submit], input[type=button]")) {
    if (!vis(e)) continue;
    const s = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    const words = (e.innerText || e.value || "").trim();
    if (r.bottom <= 0 || r.right <= 0 || r.left >= document.documentElement.scrollWidth) continue; // off screen until focused (a skip link)
    const cls = typeof e.className === "string" ? e.className : "";
    const sys = cfg.sys.test(cls);
    if (sys) {
      out.sysbtn.push({ w: where(e), cls, h: Math.round(r.height), radius: s.borderTopLeftRadius, font: s.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, ""), weight: s.fontWeight, case: s.textTransform, size: s.fontSize });
    } else if (words && r.height >= 24 && drawn(e, s) && !e.closest(cfg.notButtons) && !e.matches(cfg.notButtons) && !(e.tagName === "A" && s.display === "inline")) {
      // A card or a row that opens (two lines of words, or taller than any button) and a disclosure row are not buttons.
      if (/\n/.test(words) || r.height >= 56 || (e.hasAttribute("aria-expanded") && r.width >= 240)) continue;
      out.buttons.push(where(e) + " " + Math.round(r.height) + "px " + s.borderTopLeftRadius);
    }
  }

  // Empty states on screen with nothing to tap.
  for (const e of document.querySelectorAll(cfg.empty)) {
    if (!vis(e)) continue;
    const cls = typeof e.className === "string" ? e.className : "";
    if (!/(^|[\s-])empty($|[\s])|empty-state/.test(cls)) continue;
    // A line of words in an empty column or list ("A deal lands here when your note goes out") is a hint, not an empty state.
    if (/^(P|SPAN|LI|SMALL|EM)$/.test(e.tagName)) continue;
    if (e.parentElement && e.parentElement.closest(cfg.empty) && /(^|[\s-])empty($|[\s])|empty-state/.test(String(e.parentElement.closest(cfg.empty).className))) continue;
    const r = e.getBoundingClientRect();
    if (r.height < 72) continue;
    const act = [...e.querySelectorAll("button, a[href], [role=button]")].some(vis);
    if (!act) out.empty.push(where(e).slice(0, 120));
  }

  // Tap targets on a phone: every control at least 44 by 44, or a hit area that size around it (probed at its edges).
  if (cfg.phone) {
    for (const e of document.querySelectorAll("button, a[href], [role=button], [role=tab], [role=switch], [role=checkbox], input:not([type=hidden]), select, summary, textarea")) {
      if (!vis(e) || e.closest("[aria-hidden=true], [inert]")) continue;
      const s = getComputedStyle(e);
      if (s.pointerEvents === "none") continue;
      // A link inside a sentence is part of the words (WCAG 2.5.8's inline exception).
      if (e.tagName === "A" && s.display === "inline" && e.parentElement && (e.parentElement.innerText || "").trim().length > (e.innerText || "").trim().length + 12) continue;
      const r = e.getBoundingClientRect();
      if (r.width >= 44 && r.height >= 44) continue;
      // Off screen (a sheet's hidden rows, a carousel's next card): checked when it is on screen.
      if (r.bottom < 0 || r.top > innerHeight * 3 || r.right < 0 || r.left > innerWidth) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      // Near the top or bottom edge it is probed at the centre of the screen: the phone's fixed top bar and bottom menu lie
      // over the edges, and a control that scrolls clear of them is not a small target (a row's menu 75px from the bottom
      // read as covered by the bottom menu).
      if (cy < 96 || cy > innerHeight - 96) { e.scrollIntoView({ block: "center", behavior: "instant" }); }
      const b = e.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const pts = [[x - 21, y], [x + 21, y], [x, y - 21], [x, y + 21]];
      const ok = pts.every(([px, py]) => { const h = document.elementFromPoint(px, py); return !!h && (h === e || e.contains(h) || (e.labels && [...e.labels].some((l) => l.contains(h)))); });
      if (!ok) out.small.push(where(e) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    }
    window.scrollTo(0, 0);
  }

  // Overlaps: two controls, or a control and words, drawn over each other.
  const boxes = [];
  for (const e of document.querySelectorAll("button, a[href], [role=button], input:not([type=hidden]), select, textarea, h1, h2, h3, h4, p, label")) {
    if (!vis(e) || e.closest("[aria-hidden=true], [role=dialog], [role=menu], [role=tooltip], [role=listbox], .toast, [aria-live]")) continue;
    // What floats over the page on purpose (a fixed or sticky bar, a side panel or popover over a list) is left out with all inside it.
    let floats = false;
    for (let a = e; a && a !== document.body && !floats; a = a.parentElement) {
      const s = getComputedStyle(a);
      floats = s.position === "fixed" || s.position === "sticky" || (s.position === "absolute" && s.zIndex !== "auto" && +s.zIndex > 0);
    }
    if (floats || e.closest("header, nav")) continue;
    // What is drawn is the box cut by every ancestor that clips (a scrolling table, a panel with overflow hidden).
    const b0 = e.getBoundingClientRect();
    let r = { left: b0.left, top: b0.top, right: b0.right, bottom: b0.bottom };
    for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const c = a.getBoundingClientRect();
      if (s.overflowX !== "visible") { r.left = Math.max(r.left, c.left); r.right = Math.min(r.right, c.right); }
      if (s.overflowY !== "visible") { r.top = Math.max(r.top, c.top); r.bottom = Math.min(r.bottom, c.bottom); }
    }
    if (r.right - r.left < 4 || r.bottom - r.top < 4) continue;
    boxes.push([e, r]);
  }
  for (let i = 0; i < boxes.length && out.overlap.length < 20; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, ra] = boxes[i], [b, rb] = boxes[j];
    if (a.contains(b) || b.contains(a)) continue;
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
    const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (w > 3 && h > 3) {
      // Only what is really drawn on top of something: the point in the middle of the overlap belongs to one of them only.
      const px = Math.max(ra.left, rb.left) + w / 2, py = Math.max(ra.top, rb.top) + h / 2;
      const top = document.elementFromPoint(px, py);
      if (!top) continue;
      const onA = a.contains(top), onB = b.contains(top);
      if (onA === onB) continue;
      out.overlap.push(where(a).slice(0, 60) + " / " + where(b).slice(0, 60) + " (" + Math.round(w) + "x" + Math.round(h) + ")");
    }
  }

  // Colours outside the brand (docs/brand.md): the old design's amethyst, cobalt, volt and ember by hue, and its pine, gold and
  // forest by value, on any visible box (its words, ground, edges, rings, shadows and drawn marks). A picture is not a colour.
  const OLDHEX = cfg.oldHex;
  const hx = (r, g, b) => "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const cols = (v) => { const o = []; const re = /rgba?\(([^)]+)\)/g; let m; while ((m = re.exec(v))) { const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); o.push({ r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }); } return o; };
  const off = (c) => {
    if (c.a < 0.06) return null;
    const x = hx(c.r, c.g, c.b);
    if (OLDHEX[x]) return OLDHEX[x];
    const r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return null;
    const d = mx - mn, sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    if (l < 0.08 || l > 0.97) return null;
    if (h >= 250 && h <= 335 && sat > 0.2) return "amethyst";
    if (h >= 195 && h < 250 && sat > 0.25) return "cobalt";
    if (h >= 135 && h <= 175 && sat > 0.45 && l > 0.3 && l < 0.92) return "volt";
    if (h >= 8 && h <= 28 && sat > 0.7 && l > 0.3 && l < 0.85) return "ember";
    return null;
  };
  out.palette = [];
  if (cfg.brand) for (const e of document.querySelectorAll("body *")) {
    if (out.palette.length >= 12 || !vis(e) || e.closest(cfg.notPalette)) continue;
    const s = getComputedStyle(e);
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
    const props = [s.backgroundColor, s.boxShadow];
    if (own) props.push(s.color);
    if (s.backgroundImage && !/url\(/.test(s.backgroundImage)) props.push(s.backgroundImage);
    for (const x of ["Top", "Right", "Bottom", "Left"]) if (parseFloat(s["border" + x + "Width"]) > 0 && s["border" + x + "Style"] !== "none") props.push(s["border" + x + "Color"]);
    if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) props.push(s.outlineColor);
    if (e instanceof SVGElement) props.push(s.fill, s.stroke);
    for (const v of props) for (const c of cols(v || "")) { const k = off(c); if (k) { out.palette.push(where(e).slice(0, 90) + " " + k + " " + hx(c.r, c.g, c.b)); break; } }
  }

  for (const i of document.images) if (i.complete && i.naturalWidth === 0 && i.getAttribute("src") && vis(i)) out.images.push(i.currentSrc || i.src);
  for (const a of document.querySelectorAll("a[href]")) {
    const u = new URL(a.getAttribute("href"), location.href);
    if (u.origin === location.origin && !/^\/(api|_next)\//.test(u.pathname)) out.links.push(u.pathname + u.search);
  }
  return out;
}`})`;

/* ---------- the walk ---------- */

type Ctx = { name: string; token: string | null; phone: boolean };

/**
 * The states this suite never opened, at the two desktop sizes members use. One member (the trial, else the first plan walked).
 * Every failure names the size and the page.
 */
async function opened(br: any, seed: any, plans: [string, string | null][], add: (k: string, w: string) => void) {
  const pick = plans.find((p) => p[0] === "trial") || plans.find((p) => p[0] === "close") || plans.find((p) => p[1]);
  if (!pick || !pick[1]) return;
  const [plan, token] = pick;
  const K = "opened states";
  for (const [w, h] of [[1350, 896], [1280, 720]] as const) {
    const at = `${plan} ${w}x${h}`;
    const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
    // Your seats: one fractional role and nine full-time roles from a member's own file (made up here), so the list is long.
    await ctx.route("**/api/paths/export", async (route: any) => {
      if (route.request().method() !== "GET") return route.fulfill({ status: 503, body: "{}" });
      const res = await route.fetch();
      let j: any = {};
      try {
        j = await res.json();
      } catch {}
      const mk = (i: number, kind: string | null) => ({ key: `bar${i}${kind || ""}`, company: `Example Works ${i}`, companyId: null, title: kind ? "Fractional VP Sales" : "Account Executive", from: `2019-0${(i % 9) + 1}`, to: "2021-03", active: false, kind, fn: "Sales", claim: null, waits: false });
      j = { ...j, view: { ...(j.view || {}), on: true, seats: [mk(100, "fractional"), ...Array.from({ length: 9 }, (_, i) => mk(i, null))] } };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(j) });
    });
    const pg = await ctx.newPage();
    const go = async (p: string) => {
      await pg.goto(`${BASE}${p}`, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
      // A page that tidies its own address (closing the plans dialog drops ?plans=1) can cancel a jump made in the same moment: go again.
      const want = new URL(`${BASE}${p}`);
      const here = new URL(pg.url());
      if (here.pathname !== want.pathname || here.searchParams.get("p") !== want.searchParams.get("p")) {
        await pg.waitForTimeout(500);
        await pg.goto(`${BASE}${p}`, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
      }
      await pg.waitForTimeout(1000);
    };
    await go("/");
    const nav: string[] = await pg.evaluate(`[...document.querySelectorAll(".m-nav a[href], nav a[href]")].map((a) => a.getAttribute("href")).filter((h) => h && h.startsWith("/") && !h.startsWith("//"))`);
    let pages = [...new Set(["/", ...nav, ...MENU_PAGES.map((p) => `/${p}`), "/?p=agent"])];
    if (ONLY) pages = pages.filter((p) => ONLY.test(p));

    // 13. The window never scrolls as a document; a table page ends at the window's bottom edge; no drawing fills a tile.
    for (const p of pages) {
      await go(p);
      const r: any = await pg.evaluate(`(() => {
        const shell = document.querySelector(".tp-app.tp-desktop, .tp-app.tp-tablet");
        if (!shell) return null;
        const se = document.scrollingElement;
        const vis = (e) => e && e.getClientRects().length;
        const wb = [...document.querySelectorAll(".wb")].find(vis);
        const bot = [...document.querySelectorAll(".wb .wb-bottom")].find(vis); // a table page's own footer (Rates ends its scrolling page with one, which is reachable)
        const big = [...document.querySelectorAll("main :is(a, button) svg")].filter((x) => vis(x) && x.getBoundingClientRect().height > 48 && (x.closest("a, button").innerText || "").trim()).map((x) => (x.closest("a, button").innerText || "").trim().slice(0, 30) + " " + Math.round(x.getBoundingClientRect().height) + "px");
        const named = (e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("title") || "").trim();
        const sem = { main: document.querySelectorAll("main").length, art: document.querySelectorAll("main article").length, h1: [...document.querySelectorAll("h1")].filter(vis).length, noname: [...document.querySelectorAll(".m-nav button, .m-nav a, .m-top button")].filter((e) => vis(e) && !named(e)).length };
        return { sem, tall: se.scrollHeight - innerHeight, wide: se.scrollWidth - innerWidth, wb: wb ? Math.round(wb.getBoundingClientRect().bottom - innerHeight) : 0, bot: bot ? Math.round(bot.getBoundingClientRect().bottom - innerHeight) : 0, big };
      })()`);
      if (!r) continue;
      if (r.tall > 1 || r.wide > 1) add("window scrolls", `${at} ${p}: the window is ${Math.max(r.tall, 0)}px taller and ${Math.max(r.wide, 0)}px wider than the screen`);
      if (r.wb > 1) add("window scrolls", `${at} ${p}: the table page runs ${r.wb}px past the bottom of the window`);
      if (r.bot > 1) add("window scrolls", `${at} ${p}: the table's footer is cut by ${r.bot}px`);
      for (const b of r.big) add(K, `${at} ${p}: a drawing inside a text button is ${b}`);
      // 15. One main, one heading, cards that are not articles (a reader tool takes an article for the whole page), every
      // control in the sidebar and the top bar named (A11Y-1, UX-21).
      if (r.sem.main !== 1) add("semantics", `${at} ${p}: ${r.sem.main} main elements`);
      if (r.sem.art) add("semantics", `${at} ${p}: ${r.sem.art} article elements inside main`);
      if (r.sem.h1 !== 1) add("semantics", `${at} ${p}: ${r.sem.h1} page headings (h1) on screen`);
      if (r.sem.noname) add("semantics", `${at} ${p}: ${r.sem.noname} sidebar or top bar controls with no name`);
    }
    if (ONLY) {
      await ctx.close();
      continue;
    }

    // 14a. The plans dialog: inside the window, a solid surface, every plan's button in reach without scrolling the window.
    await go("/?p=billing&plans=1");
    // Measured once it stands still: the same place and height in two looks 200 ms apart.
    const box = () => pg.evaluate(`(() => { const d = [...document.querySelectorAll("[role=dialog]")].find((x) => x.getClientRects().length); if (!d) return ""; const r = d.getBoundingClientRect(); return [r.top, r.bottom, d.scrollHeight, getComputedStyle(d).opacity].join(); })()`) as Promise<string>;
    for (let i = 0, was = ""; i < 20; i++) {
      const is = await box();
      if (is && is === was) break;
      was = is;
      await pg.waitForTimeout(200);
    }
    const dlg: any = await pg.evaluate(`(() => {
      const d = [...document.querySelectorAll("[role=dialog]")].find((x) => x.getClientRects().length);
      if (!d) return null;
      const b = d.getBoundingClientRect();
      const main = [...d.querySelectorAll("button.btn, button.m-btn, a.btn, a.m-btn")].filter((x) => x.getClientRects().length && /^(Choose|Start|Upgrade|Keep|Stay)/.test((x.innerText || "").trim()));
      const out = main.filter((x) => { const r = x.getBoundingClientRect(); return r.bottom > Math.min(b.bottom, innerHeight) + 1 || r.top < Math.max(b.top, 0) - 1; }).map((x) => (x.innerText || "").trim().slice(0, 30));
      const bg = getComputedStyle(d).backgroundColor;
      const alpha = /rgba\\(/.test(bg) ? +bg.replace(/^.*,\\s*([\\d.]+)\\)$/, "$1") : 1;
      return { top: Math.round(b.top), bottom: Math.round(b.bottom), n: main.length, out, alpha, opacity: +getComputedStyle(d).opacity };
    })()`);
    if (!dlg) add(K, `${at}: the plans dialog did not open on ?p=billing&plans=1`);
    else {
      if (dlg.top < 0 || dlg.bottom > h) add(K, `${at} plans dialog: runs from ${dlg.top} to ${dlg.bottom} in a ${h} window`);
      if (!dlg.n) add(K, `${at} plans dialog: no plan button found`);
      for (const o of dlg.out) add(K, `${at} plans dialog: "${o}" is out of reach`);
      if (dlg.alpha < 1 || dlg.opacity < 1) add(K, `${at} plans dialog: the surface is see-through (${dlg.alpha}, ${dlg.opacity})`);
    }
    await pg.keyboard.press("Escape");

    // 14b. The full table's Filter popover: on screen, and never over the button that opened it.
    await go("/?p=table");
    // Targets has a desktop and a phone "Full table" button; only the one on screen opens the table.
    const full = pg.getByRole("button", { name: "Full table" }).filter({ visible: true }).first();
    await full.waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    if (await full.count()) {
      await full.click({ timeout: 3000 }).catch(() => {});
      await pg.waitForTimeout(1200);
    }
    const filt = pg.locator("main").getByRole("button", { name: /^Filter/ }).first();
    // The full table shows its loading shape first; on a busy machine the list takes longer than a fixed pause.
    await filt.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
    if (!(await filt.count())) {
      // Say what was on screen instead, so a miss can be traced.
      const seen = await pg.evaluate(() => `${location.search} | ${[...document.querySelectorAll("main button")].filter((x) => x.getClientRects().length).map((x) => (x as HTMLElement).innerText.trim().slice(0, 24)).slice(0, 14).join(" / ")}`).catch(() => "");
      await pg.screenshot({ path: `${process.env.LOG_DIR ?? "/tmp"}/bar-nofilter-${at.replace(/\W+/g, "-")}.png` }).catch(() => {});
      add(K, `${at}: no Filter button on the full table (${seen})`);
    }
    else {
      await filt.click({ timeout: 3000 }).catch(() => {});
      await pg.waitForTimeout(600);
      const fb = await filt.boundingBox();
      const pop: any = await pg.evaluate(`(() => { const e = [...document.querySelectorAll(".tp-pop, .wb-filterpop")].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })()`);
      if (!pop || !fb) add(K, `${at}: the Filter popover did not open`);
      else {
        if (pop.top < -1 || pop.bottom > h + 1 || pop.left < -1 || pop.right > w + 1) add(K, `${at} Filter popover: off the screen (${Math.round(pop.top)} to ${Math.round(pop.bottom)})`);
        const over = pop.top < fb.y + fb.height - 1 && pop.bottom > fb.y + 1 && pop.left < fb.x + fb.width - 1 && pop.right > fb.x + 1;
        if (over) add(K, `${at} Filter popover: drawn over its own button (popover ${Math.round(pop.top)} to ${Math.round(pop.bottom)}, button at ${Math.round(fb.y)})`);
      }
      await pg.keyboard.press("Escape");
    }

    // 14c. A person's card on People: on screen and clear of the name that opened it.
    await go("/?t=people");
    const names = pg.locator("main tbody tr td button.pc-btn, main tbody tr td .pc-btn");
    const nn = await names.count();
    if (nn) {
      const b = names.nth(Math.min(nn - 1, 6));
      await b.scrollIntoViewIfNeeded().catch(() => {});
      const bb = await b.boundingBox();
      await b.click({ timeout: 3000 }).catch(() => {});
      await pg.waitForTimeout(1200);
      const card: any = await pg.evaluate(`(() => { const e = [...document.querySelectorAll(".pc")].find((x) => x.getClientRects().length && x.getBoundingClientRect().height > 60); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })()`);
      if (card && bb) {
        if (card.top < -1 || card.bottom > h + 1) add(K, `${at} person card: off the screen (${Math.round(card.top)} to ${Math.round(card.bottom)})`);
        if (card.top < bb.y + bb.height - 1 && card.bottom > bb.y + 1 && card.left < bb.x + bb.width - 1 && card.right > bb.x + 1) add(K, `${at} person card: drawn over the name that opened it`);
      }
      await pg.keyboard.press("Escape");
    }

    // 14d. The collapsed sidebar keeps Settings, and a count is a dot that fits.
    await go("/?p=radar");
    const col = pg.getByRole("button", { name: "Collapse the sidebar" });
    if (await col.count()) {
      await col.click();
      await pg.waitForTimeout(500);
      const rail: any = await pg.evaluate(`(() => { const v = (e) => !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0; const nav = document.querySelector(".m-nav"); const nr = nav.getBoundingClientRect(); const g = document.querySelector(".m-gear"); const bad = [...nav.querySelectorAll(".m-badge")].filter(v).map((b) => b.getBoundingClientRect()).filter((r) => r.width > 12 || r.right > nr.right + 1).length; return { gear: v(g) && g.getBoundingClientRect().right <= nr.right + 1, bad, clip: nav.scrollWidth - nav.clientWidth }; })()`);
      if (!rail.gear) add(K, `${at} collapsed sidebar: Settings is not on screen`);
      if (rail.bad) add(K, `${at} collapsed sidebar: ${rail.bad} count badges do not fit`);
      if (rail.clip > 1) add(K, `${at} collapsed sidebar: its contents are ${rail.clip}px wider than it`);
      await pg.getByRole("button", { name: "Expand the sidebar" }).click().catch(() => {});
    } else add(K, `${at}: no "Collapse the sidebar" button`);

    // 14e. Your seats with a long file: full-time roles sit under one line, the page scrolls, the footer shows.
    await go("/?p=seats");
    const st = () =>
      pg.evaluate(`(() => { const q = (s) => document.querySelector(s); const wm = q(".wb-main"); const bot = q(".wb-bottom"); const more = q(".lx-seat-more"); return { rows: document.querySelectorAll(".lx-seat").length, bright: document.querySelectorAll(".lx-seat .btn-volt").length, more: more ? more.innerText.trim() : "", wm: wm ? [wm.clientHeight, wm.scrollHeight, wm.scrollTop] : null, bot: bot && bot.getClientRects().length ? Math.round(bot.getBoundingClientRect().bottom - innerHeight) : 0 }; })()`);
    const s0: any = await st();
    if (!s0.more && !s0.rows) console.log(`note: ${at} Your seats shows no roles from a file for this member, so that state is not checked`);
    else {
      if (s0.rows !== 1 || s0.bright !== 1) add(K, `${at} Your seats: ${s0.rows} roles shown with ${s0.bright} bright buttons, expected the 1 likely role`);
      if (!/^9 full-time roles hidden\./.test(s0.more)) add(K, `${at} Your seats: the full-time roles are not under one line ("${s0.more.slice(0, 60)}")`);
      if (s0.bot > 1) add(K, `${at} Your seats: the footer is cut by ${s0.bot}px`);
      await pg.locator(".lx-seat-show").click({ timeout: 3000 }).catch(() => {});
      await pg.waitForTimeout(300);
      const s1: any = await st();
      if (s1.rows !== 10 || s1.bright !== 1) add(K, `${at} Your seats: Show gives ${s1.rows} roles and ${s1.bright} bright buttons, expected 10 and 1`);
      if (s1.wm && s1.wm[1] > s1.wm[0] + 1) {
        const box = await pg.locator(".wb-main").first().boundingBox();
        await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await pg.mouse.wheel(0, 400);
        await pg.waitForTimeout(300);
        const s2: any = await st();
        if (!(s2.wm[2] > 0)) add(K, `${at} Your seats: the wheel does not scroll the list`);
        await pg.evaluate(`document.querySelector(".wb-main").scrollTop = 1e6`);
        const last: any = await pg.evaluate(`(() => { const rows = [...document.querySelectorAll(".wb-main tbody tr, .wb-main .lx-seat")]; const l = rows[rows.length - 1]; const b = document.querySelector(".wb-bottom"); if (!l) return 0; const lim = b && b.getClientRects().length ? b.getBoundingClientRect().top : innerHeight; return Math.round(l.getBoundingClientRect().bottom - lim); })()`);
        if (last > 1) add(K, `${at} Your seats: the last row sits ${last}px under the footer`);
      }
    }
    await ctx.close();
  }
}

async function main() {
  if (!BASE) {
    console.log("SKIP: set BASE (and SEED_FILE for the signed-in pages)");
    return;
  }
  const pw = await playwright();
  const br = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const seed = SEED_FILE ? JSON.parse(readFileSync(SEED_FILE, "utf8")) : null;
  if (seed && !seed.members.every((x: any) => /@example\.com$/.test(x.email))) throw new Error("refusing to run: the seed is not the made-up one");
  const want = (process.env.BAR_PLANS || Object.keys(PLANS).join(",")).split(",").map((x) => x.trim()).filter(Boolean);
  const plans: [string, string | null][] = [["public", null], ...(seed ? want.filter((p) => PLANS[p] !== undefined).map((p) => [p, seed.members[PLANS[p]].token] as [string, string]) : [])];
  if (!seed) console.log("note: no SEED_FILE, so only the public pages are walked");

  const links = new Map<string, { token: string | null; from: string }>();
  const all: Record<string, string[]> = {};
  const add = (k: string, w: string) => (all[k] = all[k] || []).push(w);

  const newCtx = async (c: Ctx) => {
    const ctx = await br.newContext(c.phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true } : { viewport: { width: Number(process.env.BAR_WIDTH) || 1440, height: 900 }, deviceScaleFactor: 1 });
    if (c.token) await ctx.addCookies([{ name: "rn_table", value: c.token, url: BASE }]);
    return ctx;
  };

  for (const [plan, token] of plans) {
    // The pages: the public list, or the sidebar's links (harvested at 1440), the gear's pages and Home.
    let pages = PUBLIC;
    if (token) {
      const ctx = await newCtx({ name: plan, token, phone: false });
      const pg = await ctx.newPage();
      await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
      await pg.waitForTimeout(1200);
      const nav: string[] = await pg.evaluate(`[...document.querySelectorAll(".m-nav a[href], nav a[href]")].map((a) => a.getAttribute("href")).filter((h) => h && h.startsWith("/") && !h.startsWith("//"))`);
      await ctx.close();
      pages = [...new Set(["/", ...nav, ...(nav.length ? MENU_PAGES.map((p) => `/${p}`) : [])])];
    }
    if (ONLY) pages = pages.filter((p) => ONLY.test(p));
    for (const phone of [false, true]) {
      const vp = phone ? "390" : "1440";
      const ctx = await newCtx({ name: plan, token, phone });
      const pg = await ctx.newPage();
      let errs: string[] = [];
      let bad: string[] = [];
      pg.on("console", (m: any) => {
        const t = m.text();
        if (m.type() === "error" || /hydrat|did not match|Minified React error #(418|423|425)/i.test(t)) errs.push(`${m.type()}: ${t.slice(0, 200)}`);
      });
      pg.on("pageerror", (e: any) => errs.push(`pageerror: ${String(e.message || e).slice(0, 200)}`));
      pg.on("response", (r: any) => {
        const s = r.status();
        const u = r.url();
        if (s < 400 || !u.startsWith(BASE)) return;
        if (s === 401 && !token) return; // a signed-out page asks who you are
        if (s === 404 && /\/no-such-page-bar$/.test(u)) return; // the 404 page itself (its own console line is dropped below)
        bad.push(`${s} ${u.replace(BASE, "")}`);
      });
      pg.on("requestfailed", (r: any) => {
        const f = r.failure()?.errorText || "";
        if (/ERR_ABORTED|NS_BINDING_ABORTED/.test(f)) return; // left the page
        if (r.url().startsWith(BASE)) bad.push(`failed ${r.url().replace(BASE, "")} ${f}`);
      });
      for (const p of pages) {
        const where = `${plan} ${vp} ${p}`;
        errs = [];
        bad = [];
        try {
          await pg.goto(`${BASE}${p}`, { waitUntil: "networkidle", timeout: 30000 });
        } catch (e) {
          add("loads", `${where}: ${String(e).slice(0, 120)}`);
          continue;
        }
        await pg.waitForTimeout(1200);
        const res: any = await pg.evaluate(`(${PROBE})({ phone: ${phone}, sys: ${SYSTEM_BTN}, notButtons: ${JSON.stringify(NOT_BUTTONS.join(", "))}, empty: ${JSON.stringify(EMPTY)}, wordmark: ${JSON.stringify(WORDMARK)}, brand: ${BRAND_ON}, oldHex: ${JSON.stringify(OLD_HEX)}, notPalette: ${JSON.stringify(NOT_PALETTE)} })`);
        if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `${plan}-${vp}-${p.replace(/[^a-z0-9]+/gi, "_") || "home"}.png`), fullPage: false });
        await pg.waitForTimeout(300);
        for (const e of errs) if (!(p === "/no-such-page-bar" && /status of 404/.test(e))) add("console", `${where}: ${e}`);
        for (const b of bad) add("requests", `${where}: ${b}`);
        for (const i of res.images) add("images", `${where}: ${i}`);
        if (res.wide > 1) add("scroll", `${where}: ${res.wide}px wider than the screen`);
        // The words.
        const text: string = res.text;
        const lines = text.split(/\n+/);
        const hit = (re: RegExp, k: string, skip?: (l: string) => boolean) => {
          for (const l of lines) if (re.test(l) && !(skip && skip(l))) add(k, `${where}: ${l.trim().slice(0, 120)}`);
        };
        const page = p.replace(/[?#].*$/, "");
        hit(EM_DASH, "copy: em dash");
        hit(TIRED, "copy: tired words");
        hit(NOT_NETWORK_WORDS, 'copy: "Connect your network", never "Connect your contacts"');
        if (!LEGAL.test(page)) {
          hit(AI_WORD, "copy: AI words", (l) => !AI_WORD.test(l.replace(AI_NAMES, "")));
          hit(MODEL_WORDS, "copy: AI words");
          if (!TOOL_PAGES.test(p)) hit(TOOL_WORDS, "copy: Claude or Clay outside a member's own tool");
          hit(WE_ANY, "copy: we");
        }
        if (!token && NO_LINKEDIN.test(page)) hit(/LinkedIn/, "copy: LinkedIn on a public page");
        // The design system.
        for (const b of res.buttons) add("buttons: outside the system", `${where}: ${b}`);
        for (const b of res.sysbtn) {
          const off = [
            !BTN_HEIGHTS.includes(b.h) && !/\bbtn-wrap\b/.test(b.cls) && `height ${b.h}`,
            b.radius !== BTN_RADIUS(b.cls) && `corners ${b.radius}`,
            b.weight !== "600" && `weight ${b.weight}`,
            b.case !== "none" && `casing ${b.case}`,
            !FONTS.includes(b.font) && `font ${b.font}`,
          ].filter(Boolean);
          if (off.length) add("buttons: off the system's sizes", `${where}: ${b.w} ${off.join(", ")}`);
        }
        const fams = Object.keys(res.fonts);
        for (const f of fams) if (!FONTS.includes(f)) add("fonts", `${where}: ${f} (${res.fonts[f].join("; ")})`);
        for (const c of res.palette) add("colours outside the brand", `${where}: ${c}`);
        for (const e of res.empty) add("empty states without an action", `${where}: ${e}`);
        if (phone) for (const s of res.small) add("tap targets under 44 on the phone", `${where}: ${s}`);
        for (const o of res.overflow) add("words cut off", `${where}: ${o}`);
        for (const o of res.overlap) add("overlaps", `${where}: ${o}`);
        for (const l of res.links) if (!links.has(l)) links.set(l, { token, from: where });
      }
      await ctx.close();
    }
  }

  // Internal links: every one found answers something other than a 404.
  for (const [l, { token, from }] of links) {
    if (/^\/no-such-page-bar/.test(l)) continue;
    const r = await fetch(`${BASE}${l}`, { headers: token ? { cookie: `rn_table=${token}` } : {}, redirect: "manual" }).catch(() => null);
    if (!r || r.status === 404 || r.status >= 500) add("links", `${l} (on ${from}): ${r ? r.status : "no answer"}`);
  }
  if (seed) await opened(br, seed, plans, add);
  await br.close();

  const KINDS = ["opened states", "window scrolls", "semantics", "loads", "console", "requests", "images", "links", "scroll", "copy: em dash", "copy: AI words", "copy: Claude or Clay outside a member's own tool", "copy: tired words", 'copy: "Connect your network", never "Connect your contacts"', "copy: we", "copy: LinkedIn on a public page", "buttons: outside the system", "buttons: off the system's sizes", "fonts", "colours outside the brand", "empty states without an action", "tap targets under 44 on the phone", "words cut off", "overlaps"];
  for (const k of KINDS) {
    const w = [...new Set(all[k] || [])];
    for (const x of w) findings.push({ check: k, where: x, detail: null });
    check(`${k}: none on any page (${w.length})`, w.length === 0, w.slice(0, 40));
  }
  if (process.env.BAR_JSON) writeFileSync(process.env.BAR_JSON, JSON.stringify(findings, null, 1));
  console.log(`\n${passes} passed, ${failures} failed (${links.size} links checked)`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
