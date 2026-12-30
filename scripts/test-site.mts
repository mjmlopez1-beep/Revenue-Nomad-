/**
 * Case studies in the menu of a member's own website (lib/site, RN_SITE_CONNECT): the script that adds the link, on made-up menus in
 * Chromium at 1440 and 390. Every website here is a file in this test: nothing leaves the machine.
 * Then Webflow from the yes to the way out, on a made-up Webflow (scripts/siteRig.mts).
 *
 *   npx tsx scripts/test-site.mts        exits 1 on any failure
 */
import { readFileSync, readdirSync } from "node:fs";
import { call, catchLog, findPlaywright, logged, newDir, ownEnv, refused, tok, writeData } from "./pulseRig.mts";
import { SITE_2, SITE_ID, madeUpWebflow } from "./siteRig.mts";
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
/* ---------- Webflow, from the yes to the way out ---------- */

const HOME = "https://post.example.com";
const w = await madeUpWebflow((s) => `<!doctype html><html><body>${WEBFLOW(PLAIN + BUTTON)}${s}</body></html>`);
const dir = newDir("site");
writeData(dir);
ownEnv(dir);
for (const k of ["RN_CASES", "RN_CASE_PAGES", "RN_SITE_CONNECT", "RN_SITE_ONLY", "WEBFLOW_CLIENT_ID", "WEBFLOW_CLIENT_SECRET", "RN_VISITORS"]) delete process.env[k];
process.env.RN_WEBFLOW_FAKE = w.base;
catchLog();
const T = await import("../lib/table");
const C = await import("../lib/cases/store");
const P = await import("../lib/proof/store");
const S = await import("../lib/site/store");
const W = await import("../lib/site/webflow");
const API = await import("../app/api/integrations/site/[op]/route");
const CB = await import("../app/api/integrations/webflow/callback/route");
const { NextRequest } = await import("next/server");
const V = tok("vera");
const conn = async (id = "mem_vera") => (await T.loadState()).proof?.by[id]?.site;
const post = (op: string, id = "vera", body: unknown = {}) => call((r: never) => (API.POST as unknown as (r: never, c: unknown) => Promise<Response>)(r, { params: Promise.resolve({ op }) }), body, id);
const start = async (id = "vera") => {
  const r = await (API.POST as unknown as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest(`${HOME}/api/integrations/site/start`, { method: "POST", headers: { cookie: `rn_table=${tok(id)}`, origin: HOME, "content-type": "application/json" }, body: JSON.stringify({ builder: "webflow", site: "" }) }), { params: Promise.resolve({ op: "start" }) });
  const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
  return { status: r.status, to: j.url ?? "", error: j.error ?? "", cookie: (/rn_site=([^;]+)/.exec(r.headers.get("set-cookie") ?? "") ?? [])[1] ?? "" };
};
const back = async (q: string, cookie: string, id = "vera") => {
  const r = await (CB.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest(`${HOME}/api/integrations/webflow/callback?${q}`, { headers: { cookie: `rn_table=${tok(id)}; rn_site=${cookie}` } }));
  return (/site=(\w+)/.exec(r.headers.get("location") ?? "") ?? [])[1] ?? String(r.status);
};
const yes = async (id = "vera") => ((s) => back(`code=good-code&state=${new URL(s.to).searchParams.get("state")}`, s.cookie, id))(await start(id));

process.env.RN_CASES = process.env.RN_CASE_PAGES = "1";
const { id: study } = await C.saveStudy(V, { client: { name: "Birchwell Software", site: "birchwell.example" }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Hired two reps"], nums: [{ k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } }] } as never, {});
await C.readyStudy(V, study, {});
await P.publish(V, study, {});
check("off: no route answers", (await post("put")).status === 404 && (await start()).status === 404 && (await back("code=x&state=y", "z")) === "404" && (await post("seen", "", { c: CODE, r: "added", v: true })).status === 404);
process.env.RN_SITE_CONNECT = "1";
check("on without Webflow's app: Merlin offers no builder", !(await S.siteView(V, HOME)).can.length);
process.env.WEBFLOW_CLIENT_ID = "made-up-client";
process.env.WEBFLOW_CLIENT_SECRET = "made-up-secret";
check("no Proof page yet: nothing to link to, so no yes page", (await start()).error === "Publish your Proof page first.");
const proof = await P.publishHome(V, {});
check("Merlin can connect Webflow", (await S.siteView(V, HOME)).can.map((x) => x.name).join() === "Webflow");
const s1 = await start();
const ask = new URL(s1.to);
check("the yes page: our app, our address, four scopes and nothing more", ask.pathname === "/oauth/authorize" && ask.searchParams.get("redirect_uri") === `${HOME}/api/integrations/webflow/callback` && ask.searchParams.get("scope") === "sites:read sites:write custom_code:read custom_code:write" && !s1.to.includes("made-up-secret"), s1.to);
const st1 = ask.searchParams.get("state");
check("another member can't use the yes, nor a wrong state", (await back(`code=good-code&state=${st1}`, s1.cookie, "dana")) === "failed" && (await back(`code=good-code&state=nope`, s1.cookie)) === "failed" && !w.asked.length);
check("they said no", (await ((s) => back(`error=access_denied&state=${new URL(s.to).searchParams.get("state")}`, s.cookie))(await start())) === "denied" && !(await conn()));
const s2 = await start();
const q2 = `code=good-code&state=${new URL(s2.to).searchParams.get("state")}`;
check("connected, once", (await back(q2, s2.cookie)) === "connected" && (await back(q2, s2.cookie)) === "failed");
check("the key is sealed", !!(await conn())?.keys.startsWith("g1.") && !JSON.stringify(await T.loadState()).includes("-made-up"));
const v1 = await S.siteView(V, HOME);
check("the website by its own public address", v1.at?.step === "add" && v1.at.url === "https://www.quillfern.example" && !JSON.stringify(v1).includes("g1."), v1);

w.fail = { at: /inline/, status: 403, body: { code: "forbidden", message: "Upgrade your site plan to use custom code" } };
const plan = await post("put");
const planAt = (plan.j as { at?: { step?: string; why?: string } }).at;
check("a plan without custom code: nothing changed, and the steps by hand", plan.status === 200 && planAt?.step === "hand" && planAt.why === "plan" && w.applied.length === 1 && !!(await conn()), plan.j);
w.fail = { at: /inline/, status: 403, body: { code: "missing_scopes", message: "missing the following scopes - custom_code:write" } };
check("any other no is not called the plan", (await post("put")).j.why === "refused");
const put = await S.putSite(V, HOME);
check("the link waits for a publish", put.at?.step === "publish" && !w.publishes && !w.live.length);
check("someone else's script stays as it was", JSON.stringify(w.applied[0]) === JSON.stringify({ id: "someoneelses", version: "2.0.0", location: "header" }) && w.applied.length === 2, w.applied);
check("the script leads to the member's Proof page", w.registered.at(-1)!.sourceCode.includes(proof.home!.url));
check("nobody published by looking, saying later or connecting", (await S.laterSite(V, HOME)).at?.step === "publish" && !!(await S.lookSite(V, HOME)).open && !w.publishes);
w.fail = { at: /publish/, status: 429 };
check("one publish a minute, in plain words", (await post("publish")).j.error === "Webflow allows one publish a minute. Try again in a minute.");
const up = await S.publishSite(V, HOME);
check("published, and Merlin says no more than that", w.publishes === 1 && up.at?.step === "look");
check("only on the domain that is public today", JSON.stringify(w.bodies.findLast((x) => /publish$/.test(x.at))!.body) === JSON.stringify({ customDomains: [w.DOMAIN], publishToWebflowSubdomain: false }));
const seen = (c: string, r: string, v = true) => post("seen", "", { c, r, v });
const code = (await S.lookSite(V, HOME)).open.split("#merlin=")[1];
check("a made-up code changes nothing and hears nothing", (await seen("x".repeat(32), "added")).status === 204 && (await S.siteView(V, HOME)).at?.step === "look");
check("the page saw it: on the website", (await seen(code, "added")).status === 204 && (await S.siteView(V, HOME)).at?.step === "on");
check("the code works once", (await seen(code, "none"), (await S.siteView(V, HOME)).at?.step === "on"));
for (const [r, v, why] of [["none", false, "none"], ["full", false, "full"], ["same", false, "same"], ["added", false, "none"]] as const) {
  await seen((await S.lookSite(V, HOME)).open.split("#merlin=")[1], r, v);
  const x = (await S.siteView(V, HOME)).at;
  check(`not in the menu (${r}): theirs to do by hand, never "on your website"`, x?.step === "hand" && x.why === why, x);
}
const again = await S.putSite(V, HOME);
check("put again: one script of ours, a new version", w.applied.length === 2 && w.applied[1].version === "1.0.1" && again.at?.step === "publish", w.applied);
await S.publishSite(V, HOME);

w.sites = [SITE_ID, SITE_2];
check("another member sees none of it", !(await S.siteView(tok("dana"), HOME)).at && !JSON.stringify(await T.buildView(tok("dana"), { fresh: true })).includes("quillfern"));
const off = await S.offSite(V, HOME);
check("someone else's script is still on their website", w.applied.length === 1 && w.applied[0].id === "someoneelses" && w.live.length === 1, w.applied);
check("taken off: the script out, published without it, the access ended, the key gone", !off.at && !w.live.some((x) => /^merlin/.test(x.id)) && !w.keys.size && !(await conn()), { live: w.live, keys: [...w.keys] });

check("several websites come back: they pick", (await yes()) === "connected" && (await S.siteView(V, HOME)).at?.sites?.length === 2 && (await refused(S.pickSite(V, "zz", HOME)))?.status === 400);
check("picked", (await S.pickSite(V, SITE_2, HOME)).at?.url === "https://fernhollow.webflow.io");
await S.putSite(V, HOME);
await S.publishSite(V, HOME);
check("without a domain of its own: Webflow's own address", JSON.stringify(w.bodies.findLast((x) => /publish$/.test(x.at))!.body) === JSON.stringify({ publishToWebflowSubdomain: true }));
w.keys.clear();
check("the connection ended at Webflow: said so, and the website is kept while its link is there", (await post("publish")).j.why === "key" && (await conn())?.ended === true && (await S.siteView(V, HOME)).at?.ended === "up");
check("disconnected then: the member is told the link is still there", (await S.offSite(V, HOME)).left === "Webflow" && !(await conn()));
process.env.RN_SITE_ONLY = "fernhollow.webflow.io";
check("while it is tried on one website, no other can be connected", (await yes()) === "connected" && (await conn())?.site?.id === SITE_2 && !(await conn())?.pick);
w.sites = [SITE_ID];
await S.offSite(V, HOME).catch(() => undefined);
check("and a yes for another one keeps nothing", (await yes()) === "failed" && (await conn())?.site?.id !== SITE_ID);
delete process.env.RN_SITE_ONLY;
await T.tableInternals.mutate((s) => void delete s.proof!.by.mem_vera.site);
w.applied = [];
await yes();
await S.putSite(V, HOME);
const pubs = w.publishes;
const keysThen = w.keys.size;
const { forgetSiteIn } = S;
await T.tableInternals.mutate((s) => forgetSiteIn(s, "mem_vera"));
await new Promise((r) => setTimeout(r, 300));
check("account closed: the key goes at once, the script is taken out, the access ends, and nothing is published", !(await conn()) && !w.applied.length && w.keys.size === keysThen - 1 && w.publishes === pubs);

/* Webflow is asked for nothing else. */
const LIST = ["POST https://api.webflow.com/oauth/access_token", "POST https://webflow.com/oauth/revoke_authorization", "GET https://api.webflow.com/v2/sites", "GET https://api.webflow.com/v2/sites/:s/registered_scripts", "GET https://api.webflow.com/v2/sites/:s/custom_code", "POST https://api.webflow.com/v2/sites/:s/registered_scripts/inline", "PUT https://api.webflow.com/v2/sites/:s/custom_code", "POST https://api.webflow.com/v2/sites/:s/publish", "DELETE https://api.webflow.com/v2/sites/:s/custom_code"];
check("the addresses Merlin may ask Webflow are the nine the owner was told", JSON.stringify(Object.values(W.CALLS).map((c) => c.join(" ")).sort()) === JSON.stringify([...LIST].sort()));
const asked = new Set(w.asked.map((x) => x.replace(/[0-9a-f]{24}/, ":s")));
check("and nothing else was asked in all of this", [...asked].every((x) => LIST.some((l) => l.replace(/https:\/\/(api\.)?webflow\.com/, "") === x)) && asked.size === 9, [...asked]);
const src = readdirSync("lib/site").map((f) => [f, readFileSync(`lib/site/${f}`, "utf8")] as const);
check("one file knows Webflow's address, and asks in one place", src.filter(([, t]) => /https:\/\/[\w.]*webflow\.com/.test(t)).map(([f]) => f).join() === "webflow.ts" && (src.find(([f]) => f === "webflow.ts")![1].match(/\bfetch\(/g) ?? []).length === 1);
const store = src.find(([f]) => f === "store.ts")![1];
check("a publish has two callers, each a press: Publish my website, and Take it off", (store.match(/\.publish\(/g) ?? []).length === 2 && /publishSite = (?:(?!\n\S)[\s\S])*x\.publish\(/.test(store) && /function offSite(?:(?!\n\}\n)[\s\S])*x\.publish\(/.test(store));
check("nothing of it is in the log", !/quillfern|fernhollow|-made-up|made-up-secret|g1\./i.test(logged.filter((x) => !/^(ok|FAIL)/.test(x)).join("\n")), logged.filter((x) => /quillfern|made-up/i.test(x)).slice(0, 3));
await w.stop();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
