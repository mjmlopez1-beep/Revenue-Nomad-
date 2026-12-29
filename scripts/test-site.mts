/**
 * Case studies in the menu of a member's own website (lib/site, RN_SITE_CONNECT): the script that adds the link, on made-up menus in
 * Chromium at 1440 and 390. Every website here is a file in this test: nothing leaves the machine.
 *
 *   npx tsx scripts/test-site.mts        exits 1 on any failure
 */
import { findPlaywright } from "./pulseRig.mts";
import { LINK_WORDS, SCRIPT_MAX, menuScript, type Outcome } from "../lib/site/menuScript";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  ok ? passed++ : (failed++, extra !== undefined && console.log("     ", JSON.stringify(extra)?.slice(0, 600)));
};
const ORIGIN = "https://merlin.example";
const URL_ = `${ORIGIN}/proof/vera-tran`;
const CODE = "k".repeat(24);

const BASE = `*{box-sizing:border-box}body{margin:0;font:16px/1.4 Arial}a{color:inherit;text-decoration:none}header,.bar{display:flex;align-items:center;padding:16px 32px}ul{list-style:none;margin:0;padding:0}`;
const NAV = `.w-nav-menu{display:flex;margin-left:auto;align-items:center}.w-nav-link{padding:10px 14px;color:rgb(29,36,82);font-weight:600}.w-button{background:rgb(29,36,82);color:#fff;padding:10px 18px;border-radius:8px}.w-nav-button{display:none}footer nav{display:flex;flex-wrap:wrap}
@media(max-width:767px){.w-nav-menu{display:none}.w-nav-button{display:block;margin-left:auto}.open .w-nav-menu{display:block;position:absolute;top:60px;left:0;right:0;background:#fff}.open .w-nav-link{display:block}}`;
const L = (t: string, more = "", cls = "w-nav-link") => `<a href="/${t.toLowerCase()}" class="${cls}" ${more}>${t}</a>`;
const LOGO = `<a href="/" class="w-nav-brand"><b>Quillfern Advisory</b></a>`;
const WEBFLOW = (inner: string) => `<div class="navbar w-nav bar" role="banner">${LOGO}<nav role="navigation" class="w-nav-menu">${inner}</nav><div class="w-nav-button">Menu</div></div>`;
const PLAIN = [L("Services", 'aria-current="page" id="now"', "w-nav-link w--current"), L("About"), L("Insights", 'id="ins" data-w-id="9" target="_blank"')].join("");
const BUTTON = `<a href="/contact" class="button w-button">Contact</a>`;
const DROP = `<div class="w-dropdown"><div class="w-dropdown-toggle w-nav-link">Work</div><nav class="w-dropdown-list" style="display:none">${["One", "Two", "Three", "Four", "Five"].map((t) => L(t, "", "w-dropdown-link")).join("")}</nav></div>`;
const FOOT = `<footer><nav>${["Home", "Terms", "Privacy", "Jobs", "Press", "Help"].map((t) => L(t)).join("")}</nav></footer>`;
const li = (a: string) => `<li>${a}</li>`;

interface Menu { name: string; html: string; css?: string; says: Outcome; /** The menu's words after, in order. */ words?: string[]; n?: number; width?: number }
const MENUS: Menu[] = [
  { name: "Webflow's own menu, with a button", html: WEBFLOW(PLAIN + BUTTON), says: "added", words: ["Services", "About", "Insights", LINK_WORDS, "Contact"] },
  { name: "a menu with no button", html: WEBFLOW(PLAIN), says: "added", words: ["Services", "About", "Insights", LINK_WORDS] },
  { name: "a dropdown between the links", html: WEBFLOW(L("Services") + DROP + L("About") + BUTTON), says: "added" },
  { name: "a list, with a list inside one item", html: `<header>${LOGO}<nav><ul style="display:flex;gap:20px">${li(L("Services"))}<li>${L("About")}<ul style="display:none">${li(L("Team"))}${li(L("Story"))}${li(L("Press"))}${li(L("Jobs"))}</ul></li></ul></nav></header>`, says: "added", width: 1440 },
  { name: "two menus with the same links, one for phones", html: `<header>${LOGO}<nav class="desk">${PLAIN}</nav><nav class="phone">${PLAIN}</nav></header>`, css: `.desk{display:flex;margin-left:auto}.phone{display:none}@media(max-width:767px){.desk{display:none}.phone{display:block}.phone a{display:block}}`, says: "added", n: 2 },
  { name: "a small menu over the main one", html: `<header>${LOGO}<nav style="display:flex">${L("Login")}${L("Support")}</nav></header>${WEBFLOW(PLAIN + BUTTON)}`, says: "added", n: 1 },
  { name: "a button with a color and a plain name", html: WEBFLOW(PLAIN + `<a href="/book" class="nav-book" style="background:#c00;color:#fff">Book</a>`), says: "added", words: ["Services", "About", "Insights", LINK_WORDS, "Book"] },
  { name: "two menus that could each be the main one", html: `<header><nav style="display:flex">${L("Login")}${L("Support")}${L("Docs")}</nav></header>${WEBFLOW(PLAIN)}`, says: "none" },
  { name: "the link is there already", html: WEBFLOW(PLAIN + `<a href="${URL_}" class="w-nav-link">Proof</a>`), says: "there" },
  { name: "a Case studies of their own", html: WEBFLOW(PLAIN + `<a href="/work" class="w-nav-link">Case Studies</a>`), says: "same" },
  { name: "a menu too tight on a phone", html: `<header>${LOGO}<nav style="display:flex">${PLAIN}</nav></header>`, css: `header{flex-wrap:nowrap;overflow:hidden}nav a{white-space:nowrap}@media(max-width:767px){header{width:390px}nav{flex:0 0 280px;flex-wrap:wrap}}`, says: "full", width: 390 },
  { name: "no menu", html: `<main><h1>Quillfern</h1><p><a href="/about">About</a> and <a href="/work">Work</a></p></main>`, says: "none" },
  { name: "only a logo and a button", html: WEBFLOW(BUTTON), says: "none" },
  { name: "links in the text and the foot only", html: `<main><nav>${PLAIN}</nav></main>`, says: "none" },
  { name: "no room on the line", html: WEBFLOW(PLAIN + BUTTON), css: `.w-nav-menu{width:460px;flex-wrap:wrap}`, says: "full", width: 1440 },
];

const pw = findPlaywright();
if (!pw) throw new Error("Playwright isn't installed here (npm i -g playwright).");
const script = menuScript({ url: URL_, origin: ORIGIN });
check("the longest page address still fits what Webflow takes", menuScript({ url: `https://merlin.revenuenomad.com/proof/${"a".repeat(60)}`, origin: "https://merlin.revenuenomad.com" }).length <= SCRIPT_MAX, script.length);
check("an address can't close the script it is in", !menuScript({ url: `${ORIGIN}/</script><b>`, origin: ORIGIN }).includes("</script"));
const b = await pw.chromium.launch();
try {
  for (const width of [1440, 390])
    for (const m of MENUS.filter((x) => (x.width ?? width) === width)) {
      const p = await b.newPage({ viewport: { width, height: 900 } });
      // tsx wraps named functions sent to the page in this.
      await p.addInitScript("globalThis.__name = (f) => f");
      const errs: string[] = [];
      const told: string[] = [];
      const other: string[] = [];
      p.on("pageerror", (e: Error) => errs.push(e.message));
      const doc = (s: string) => `<!doctype html><html><head><style>${BASE}${NAV}${m.css ?? ""}</style></head><body>${m.html}<main><h1>Your first sales team</h1></main>${FOOT}${s}</body></html>`;
      await p.route("**/*", (r: { request(): { url(): string; postData(): string | null }; fulfill(x: object): Promise<void> }) => {
        const u = r.request().url();
        if (u.startsWith("https://quillfern.example/")) return r.fulfill({ contentType: "text/html", body: doc(u.includes("bare") ? "" : `<script>${script}</script>`) });
        (u === `${ORIGIN}/api/integrations/site/seen` ? told : other).push(r.request().postData() ?? u);
        return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
      });
      const at = `${m.name}, ${width}`;
      await p.goto("https://quillfern.example/bare");
      const was = await p.evaluate(() => document.body.innerHTML);
      await p.goto(`https://quillfern.example/#merlin=${CODE}`);
      await p.waitForTimeout(60);
      const now = await p.evaluate((u: string) => {
        document.querySelectorAll("script").forEach((s) => s.remove());
        const at = [...document.querySelectorAll<HTMLAnchorElement>("a")].filter((a) => a.href === u && a.textContent === "Case studies");
        const nav = at[0]?.parentElement;
        const look = (e?: Element | null) => (e ? ((s) => [s.color, s.fontWeight, s.fontSize, s.padding, s.display].join())(getComputedStyle(e)) : "");
        const model = [...(nav?.querySelectorAll("a") ?? [])].find((a) => a.textContent === "About");
        return { html: document.body.innerHTML, n: at.length, words: [...(nav?.querySelectorAll(":scope > a") ?? [])].map((a) => a.textContent), same: look(at[0]) === look(model), left: at.some((a) => a.id || a.target || a.hasAttribute("data-w-id") || a.hasAttribute("aria-current") || a.classList.contains("w--current")), drop: at.some((a) => !!a.closest(".w-dropdown, li li, footer")), wide: document.documentElement.scrollWidth <= innerWidth };
      }, URL_);
      const says = told.map((x) => JSON.parse(x) as { c: string; r: Outcome; v: boolean });
      check(`${at}: ${m.says}`, says.length === 1 && says[0].r === m.says && says[0].c === CODE, says);
      if (m.says === "added") {
        check(`${at}: once in each menu, never in a dropdown or the foot`, now.n === (m.n ?? 1) && !now.drop, now);
        check(`${at}: it looks like the menu's own links and keeps nothing of the one it copied`, (now.same || m.html.includes("<li>")) && !now.left, now);
        if (m.words) check(`${at}: in its place`, now.words.join() === m.words.join(), now.words);
        if (width === 1440) check(`${at}: seen on the page`, says[0].v);
      } else check(`${at}: the page is as it was`, now.html.trim() === was.trim());
      check(`${at}: no error, nothing wider than the screen, nothing sent anywhere else`, !errs.length && now.wide && !other.length, { errs, other });
      told.length = 0;
      await p.goto("https://quillfern.example/again");
      await p.waitForTimeout(40);
      check(`${at}: an ordinary visit tells Merlin nothing`, !told.length && !other.length);
      await p.close();
    }
  // A phone's menu, opened: the link is in it.
  const p = await b.newPage({ viewport: { width: 390, height: 800 } });
  await p.setContent(`<style>${BASE}${NAV}</style>${WEBFLOW(PLAIN + BUTTON)}<script>${script}</script>`);
  await p.evaluate(() => document.querySelector(".w-nav")!.classList.add("open"));
  check("a phone's menu, opened, shows the link", await p.getByText(LINK_WORDS, { exact: true }).isVisible());
  // A page that breaks what the script leans on still opens.
  const errs: string[] = [];
  p.on("pageerror", (e: Error) => errs.push(e.message));
  await p.setContent(`<script>Element.prototype.closest=function(){throw new Error("x")}</script>${WEBFLOW(PLAIN)}<script>${script}</script><h1>Still here</h1>`);
  check("a page that breaks the script is left whole", (await p.getByText("Still here").isVisible()) && !errs.length, errs);
} finally {
  await b.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
