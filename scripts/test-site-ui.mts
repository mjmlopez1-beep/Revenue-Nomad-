/**
 * A website Merlin can't connect, and every screen of "Put case studies on your website" (lib/site, RN_SITE_CONNECT), on a real
 * Postgres, a made-up Webflow (scripts/siteRig.mts) and made-up websites on this machine.
 *
 *   RN_TEST_DATABASE_URL=postgres://… npx tsx scripts/test-site-ui.mts     SITE_PORT for the served part, SHOTS_DIR for pictures
 *
 *  1. What a homepage says: its builder, its menu, the link in the menu and nowhere else.
 *  2. The steps by hand: each from a page Merlin read, on a day, and the request for a builder used by chatting.
 *  3. What a member says is theirs alone; one alert, once, only for who asked; admins see counts, never a name fewer than 3 gave.
 *  4. WordPress on a made-up one: its own yes page, the link in either kind of menu, what stops it, and all of it out again.
 *  5. Lovable on a made-up one: a draft of two lines the member reads, refused when there is more in it, and taken out only when asked.
 *  6. Wix on a made-up one, and the member's own menu on their Proof page.
 *  7. Served at 390 and 1440: connect, publish, look, on the website, disconnect; by hand, by chat, found, missing and unread.
 */
import { writeFileSync } from "node:fs";
import { createServer, get } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import pg from "pg";
import { LOGO } from "./caseRig.mts";
import { call, catchLog, check, count, findPlaywright, logged, newDir, noticesTwice, ownEnv, refused, say, shotsDir, startApp, tok, watchNotices, writeData } from "./pulseRig.mts";
import { madeUpLovable, madeUpWebflow, madeUpWix, madeUpWordpress } from "./siteRig.mts";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so a member's own website is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
const DB = `rn_site_${process.pid}`;
const admin = new pg.Client({ connectionString: BASE });
await admin.connect();
await admin.query(`CREATE DATABASE ${DB}`);
const url = ((u) => ((u.pathname = `/${DB}`), u.toString()))(new URL(BASE));

/* The member's website, as each part of the test needs it. */
const NAV = (more = "") => `<header><a href="/">Quillfern Advisory</a><nav><a href="/services">Services</a><a href="/about">About</a><a href="/insights">Insights</a>${more}<a href="/contact">Contact</a></nav></header>`;
const page = (head: string, body: string) => `<!doctype html><html><head><title>Quillfern Advisory</title>${head}</head><body>${body}<p>Built like Squarespace, WordPress and Wix.</p></body></html>`;
const WF = `<meta content="Webflow" name="generator">`;
const SQ = `<link rel="preconnect" href="https://static1.squarespace.com">`;
let web = page(WF, NAV());
/** The member's website is a WordPress one while this is set. */
let wp: ReturnType<typeof madeUpWordpress> | null = null;
/** And one made with Lovable while this is. */
let onLovable = false;
const site = createServer((req, res) => {
  if (wp && /quillfern\.example/.test(req.headers.host ?? "")) return void wp.handle(req, res);
  if (onLovable && /quillfern\.example/.test(req.headers.host ?? "")) return void lv.handle(req, res);
  if (req.url === "/robots.txt" || !/quillfern\.example/.test(req.headers.host ?? "")) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/html" }).end(web);
});
await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
/* Mail, caught here. */
const mails: { to: string; subject: string; text: string }[] = [];
const post = createServer((req, res) => {
  let t = "";
  req.on("data", (x) => (t += x)).on("end", () => {
    const j = JSON.parse(t) as { to: string | string[]; subject: string; text: string };
    mails.push({ to: String(j.to), subject: j.subject, text: j.text });
    res.writeHead(200, { "content-type": "application/json" }).end('{"id":"m1"}');
  });
});
await new Promise<void>((r) => post.listen(0, "127.0.0.1", r));

const dir = newDir("site-ui");
const dns = path.join(dir, "dns.cjs");
writeFileSync(dns, `const d = require("node:dns/promises"); const was = d.lookup; d.lookup = (h, o) => (/\\.example$/.test(h) ? Promise.resolve(o && o.all ? [{ address: "127.0.0.1", family: 4 }] : { address: "127.0.0.1", family: 4 }) : was(h, o)); require("node:module").syncBuiltinESMExports();`);
createRequire(import.meta.url)(dns);
writeData(dir);
ownEnv(dir);
const w = await madeUpWebflow((s) => page(WF, `${NAV().replace("<nav>", '<nav style="display:flex;gap:18px">')}${s}`));
const lv = await madeUpLovable("http://quillfern.example");
const { wixCode } = await import("../lib/site/wix");
const WIX_HEAD = '<link href="https://static.wixstatic.com/a.css">';
const ON = {
  RN_LOVABLE_FAKE: lv.base, LOVABLE_CLIENT_ID: "made-up-client", LOVABLE_CLIENT_SECRET: "made-up-secret",
  RN_CASES: "1", RN_CASE_PAGES: "1", RN_SITE_CONNECT: "1", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_VISITORS_POLICY: "draft", RN_ADMIN3: "1", DATABASE_URL: url,
  RN_WEBFLOW_FAKE: w.base, WEBFLOW_CLIENT_ID: "made-up-client", WEBFLOW_CLIENT_SECRET: "made-up-secret", RN_ABOUT_TEST_PORT: String((site.address() as AddressInfo).port),
};
for (const k of ["RN_SITE_ONLY", "RN_PROOF_LEADS", "RN_PROOF_DOMAINS", "RN_PROOF_TRACK"]) delete process.env[k];
Object.assign(process.env, ON, { WEBFLOW_CLIENT_ID: "" });
catchLog();
const V = tok("vera");
const HOME = "https://post.example.com";

async function run() {
  const T = await import("../lib/table");
  const C = await import("../lib/cases/store");
  const P = await import("../lib/proof/store");
  const S = await import("../lib/site/store");
  const B = await import("../lib/site/built");
  const R = await import("../lib/site/read");
  const H = await import("../lib/site/hand");
  const { seal, unseal } = await import("../lib/google/crypto");
  const L = "https://merlin.example/proof/vera-tran";

  say("\n1. What a homepage says");
  const AT = "https://www.quillfern.example/";
  check("the builder comes from the page's own code, not from its words", R.madeWith(page(WF, NAV())) === "webflow" && R.madeWith(page(SQ, NAV())) === "squarespace" && R.madeWith(page("", NAV())) === null);
  check("WordPress, Wix, Framer, Shopify and Lovable by their own files", R.madeWith(page('<link rel="stylesheet" href="/wp-content/a.css">', "")) === "wordpress" && R.madeWith(page('<link href="https://static.wixstatic.com/a.css">', "")) === "wix" && R.madeWith(page('<script src="https://framerusercontent.com/a.js"></script>', "")) === "framer" && R.madeWith(page('<link href="https://cdn.shopify.com/a.css">', "")) === "shopify" && R.madeWith(page('<meta property="og:image" content="https://quillfern.lovable.app/a.png">', "")) === "lovable");
  check("the menu's own words", R.menuWords(web, AT).join() === "Services,About,Insights,Contact");
  const link = `<a href="${L}/">Case studies</a>`;
  check("the link in the menu is found, by any name and with or without the last slash", R.linkIn(page("", NAV(link)), AT, L) === "yes" && R.linkIn(page("", NAV(link.replace("Case studies", "Proof"))), AT, L) === "yes");
  check("a link in the text or in a script is not in the menu", R.linkIn(page("", `${NAV()}<main>${link}</main>`), AT, L) === "no" && R.linkIn(page(`<script>var a='${link}'</script>`, NAV()), AT, L) === "no" && R.linkIn(page("", NAV(`<!--${link}-->`)), AT, L) === "no");
  check("another member's page is not theirs", R.linkIn(page("", NAV(link.replace("vera-tran", "vera-tran-2"))), AT, L) === "no");
  check("a page that builds its menu later, or one read in part, can't be told from here", R.linkIn(page("", '<div id="root"></div>'), AT, L) === "blind" && R.linkIn(page("", NAV()), AT, L, true) === "blind");

  say("\n2. The steps by hand");
  check("17 builders to pick from, each once", H.HAND.length === 17 && new Set(H.HAND.map((b) => b.name)).size === 17);
  const read = H.HAND.filter((b) => H.byHand(b.key).menu.help);
  check("steps that name a menu say which page they came from, and when", read.length === 8 && read.every((b) => ((m) => /^https:\/\//.test(m.help!) && /^2026-\d\d-\d\d$/.test(m.read!))(H.byHand(b.key).menu)), read.map((b) => b.key));
  check("a builder whose help was not read gets steps that name no menu", ["webflow", "duda", "drupal", null].every((k) => H.byHand(k).menu.steps[0] === "Open your website’s menu where you edit it."));
  check("every step is one short sentence", H.HAND.every((b) => [...H.byHand(b.key).menu.steps, ...H.byHand(b.key).line.steps].every((s) => s.length <= 90 && /\.$/.test(s) && !/[.!?]\s/.test(s.slice(0, -1).replace(/<\/?head>/, "")))));
  const ask = H.chatAsk({ url: L, line: "<script>1</script>" });
  check("the request asks for two changes, shows them first and changes nothing else", ask.includes(L) && ask.includes("<script>1</script>") && /Change nothing else\. Show me the change first, and wait for my yes\./.test(ask) && !/line/.test(H.chatAsk({ url: L, line: null })));

  say("\n3. Theirs alone, one alert, and a count");
  const { id: study } = await C.saveStudy(V, { client: { name: "Birchwell Software", site: "birchwell.example" }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Hired two reps"], nums: [{ k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } }] } as never, {});
  await C.readyStudy(V, study, {});
  await P.publish(V, study, {});
  check("no Proof page yet: nothing is kept", (await refused(B.saveBuilt(V, { b: "wix", site: "quillfern.example" }, HOME)))?.status === 409);
  await P.publishHome(V, {});
  const looked = await B.spotSite(V, "https://www.quillfern.example/about");
  check("their homepage is read, and nothing of it is kept", looked.b === "webflow" && looked.menu.length === 4 && !(await T.loadState()).proof?.by.mem_vera.built, looked);
  const b1 = await B.saveBuilt(V, { b: " webFLOW ", site: "quillfern.example" }, HOME);
  check("Webflow, while Merlin can't connect it: the steps, with their own line", b1.built?.key === "webflow" && !b1.built.can && !!b1.built.line?.includes("<script") && b1.built.alert === null, b1.built);
  await B.alertBuilt(V, true, HOME);
  const bell = async () => ((await T.loadState()).inbox?.mem_vera ?? []).filter((x) => x.id.startsWith("site-ready"));
  Object.assign(process.env, { RESEND_API_KEY: "made-up", RN_EMAIL_FROM: "Merlin <merlin@post.example.com>", RN_EMAIL_API_URL: `http://127.0.0.1:${(post.address() as AddressInfo).port}` });
  check("not ready: nobody is told", (await B.tellReady(HOME)) === 0 && !(await bell()).length);
  process.env.WEBFLOW_CLIENT_ID = "made-up-client";
  check("ready: told once in the bell and once by email", (await B.tellReady(HOME)) === 1 && (await B.tellReady(HOME)) === 0 && (await bell()).length === 1 && mails.length === 1 && mails[0].subject === "Merlin can connect Webflow now.", { mails, bell: await bell() });
  process.env.WEBFLOW_CLIENT_ID = "";
  await T.tableInternals.mutate((s) => {
    const x = s.proof!.by.mem_vera.built!;
    delete x.told;
    delete x.mailed;
    x.alert = "no";
  });
  process.env.WEBFLOW_CLIENT_ID = "made-up-client";
  check("Not now: never told", (await B.tellReady(HOME)) === 0 && mails.length === 1);
  await T.tableInternals.mutate((s) => {
    s.proof!.by.mem_vera.built!.alert = "yes";
    (s.grow ??= { cap: {} } as never).cap = { mem_vera: [0, 1, 2].map((h) => new Date(Date.now() - h * 3_600_000).toISOString()) };
  });
  check("3 emails already this week: the bell now, the email later", (await B.tellReady(HOME)) === 0 && mails.length === 1 && !(await T.loadState()).proof!.by.mem_vera.built!.mailed && (await bell()).length === 1);
  await T.tableInternals.mutate((s) => void (s.grow!.cap = {}));
  check("and once there is room", (await B.tellReady(HOME)) === 1 && mails.length === 2);
  for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_EMAIL_API_URL"]) delete process.env[k];

  const odd = "Tallowby Pages <b>";
  const b2 = await B.saveBuilt(V, { b: odd, site: "" }, HOME);
  check("a name they typed is kept as they typed it, as words", b2.built?.key === null && b2.built.name === "Tallowby Pages b" && b2.built.alert === null, b2.built);
  check("I don't know: no name, no alert to ask about", (await B.saveBuilt(V, { b: null }, HOME)).built?.name === null && (await refused(B.alertBuilt(V, true, HOME)))?.status === 409);
  await T.tableInternals.mutate((s) => {
    const at = new Date().toISOString();
    const put = (id: string, b: string, yes = false) => (s.proof!.by[id] = { ...(s.proof!.by[id] ?? { pages: [], spent: [] }), built: { b, at, site: "", ...(yes ? { alert: "yes" as const } : {}) } });
    ["a", "b", "c", "d"].forEach((x, i) => put(`mem_made_${x}`, "squarespace", i < 3));
    ["e", "f", "g"].forEach((x) => put(`mem_made_${x}`, "framer"));
    put("mem_made_h", "Tallowby Pages");
    put("mem_made_i", "tallowby pages");
    put("mem_made_j", "webflow");
  });
  const n = await B.counts();
  check("the count: most wanted first, what Merlin can connect left out, fewer than 3 as Others with no name", JSON.stringify(n) === JSON.stringify({ members: 9, rows: [{ key: "squarespace", name: "Squarespace", n: 4, alert: 3 }, { key: "framer", name: "Framer", n: 3, alert: 0 }], others: 2 }), n);
  const ADM = await import("../app/api/admin/proof/route");
  const { NextRequest } = await import("next/server");
  const adm = async (id: string) => (await (ADM.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest(`${HOME}/api/admin/proof?sites=1`, { headers: { cookie: `rn_table=${tok(id)}` } }))).status;
  check("admins alone see the count", (await adm("vera")) === 403 && (await adm("admin")) === 200, [await adm("vera"), await adm("admin")]);
  await B.saveBuilt(V, { b: "Tallowby Pages", site: "quillfern.example" }, HOME);
  const others = JSON.stringify(await T.buildView(tok("dana"), { fresh: true }));
  check("nobody else's Merlin holds a word of it", !/quillfern|Tallowby/i.test(others));
  check("nor the log", !/quillfern|tallowby/i.test(logged.join("\n")), logged.filter((x) => /quillfern|tallowby/i.test(x)).slice(0, 3));

  say("\n4. WordPress");
  const port0 = process.env.RN_ABOUT_TEST_PORT;
  const HOST = `http://quillfern.example:${port0}`;
  const wpPage = (menu: { t: string; u: string }[], head: string) => page(`<link rel="stylesheet" href="/wp-content/a.css">${head}`, NAV(menu.map((x) => `<a href="${x.u}">${x.t}</a>`).join("")));
  wp = madeUpWordpress(HOST, wpPage);
  const API = await import("../app/api/integrations/site/[op]/route");
  const CB = await import("../app/api/integrations/wordpress/callback/route");
  const WP = await import("../lib/site/wordpress");
  const conn = async () => (await T.loadState()).proof?.by.mem_vera?.site;
  const start = async (at = "quillfern.example") => {
    const r = await (API.POST as unknown as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest(`${HOME}/api/integrations/site/start`, { method: "POST", headers: { cookie: `rn_table=${V}`, origin: HOME, "content-type": "application/json" }, body: JSON.stringify({ builder: "wordpress", site: at }) }), { params: Promise.resolve({ op: "start" }) });
    const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
    return { to: j.url ?? "", error: j.error ?? "" };
  };
  const yes = async () => {
    const s = await S.startSite(V, "wordpress", "quillfern.example", HOME).then((x) => ({ to: x.url, cookie: x.cookie }));
    const back = await new Promise<string>((ok, no) => get(s.to.replace(HOST, `http://127.0.0.1:${port0}`), { headers: { host: "quillfern.example" } }, (r) => (r.resume(), ok(r.headers.location ?? ""))).on("error", no));
    const r2 = await (CB.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest(back, { headers: { cookie: `rn_table=${V}; rn_site=${s.cookie}` } }));
    return r2.headers.get("location") ?? "";
  };
  check("WordPress stays off until it is switched on by itself", !(await S.siteView(V, HOME)).can.some((x) => x.key === "wordpress"));
  process.env.RN_SITE_WORDPRESS = "1";
  const s1 = await start();
  const ask1 = new URL(s1.to);
  check("the yes page is the website's own, and comes back to Merlin", ask1.origin === HOST && ask1.pathname === "/wp-admin/authorize-application.php" && ask1.searchParams.get("app_name") === "Merlin" && ask1.searchParams.get("success_url")!.startsWith(`${HOME}/api/integrations/wordpress/callback?state=`), s1.to);
  check("a website with no yes page is said so", (await start("larkfield.example")).error === "Your website didn’t let Merlin connect.");
  wp.yes = false;
  check("they said no there: nothing is kept", /site=denied$/.test(await yes()) && !(await conn()));
  wp.yes = true;
  check("connected", /site=connected$/.test(await yes()) && (await conn())?.builder === "wordpress", await conn());
  check("the password is sealed", !JSON.stringify(await T.loadState()).includes("EFGH"));
  const w1 = await S.siteView(V, HOME);
  check("nothing goes in before their press", w1.at?.step === "add" && w1.at.live === true && wp.items.length === 3, w1.at);
  const w2 = await S.putSite(V, HOME);
  check("one press: last in the header's menu, seen there at once", w2.at?.step === "on" && wp.shown().map((x) => x.t).join() === "Services,About,Case studies" && wp.items.length === 4, w2.at);
  check("Merlin's line is offered after, never waited for", !!w2.at?.line?.includes("<script") && !w2.at.track);
  check("the line isn't there yet: said", (await refused(B.checkBuilt(V, HOME)))?.message === "Merlin’s line isn’t on your website yet.");
  wp.head = w2.at!.line!;
  const w3 = await B.checkBuilt(V, HOME);
  check("the line is there: visits are shown", w3.at?.track === true && !w3.at.line);
  await S.putSite(V, HOME);
  check("again: still one link", wp.items.length === 4);
  wp.items[3].title = "Our work";
  const w4 = await S.offSite(V, HOME);
  check("out: the link they renamed too, the password deleted, their own three left", !w4.at && wp.items.map((x) => x.id).join() === "11,12,13" && wp.revoked && !(await conn()));

  const again = async (set: Partial<typeof wp>) => {
    await T.tableInternals.mutate((s) => void delete s.proof!.by.mem_vera.site);
    wp = Object.assign(madeUpWordpress(HOST, wpPage), set);
    await yes();
    return (await S.putSite(V, HOME)).at;
  };
  const place = (menu: number, description: string) => ({ name: "x", description, menu });
  check("a Case studies of their own is left alone", (await again({ items: [{ id: 11, title: "Case Studies", url: `${HOST}/work`, at: 1, parent: 0 }] }))?.why === "same" && wp.items.length === 1);
  check("two menus that could each be the main one: by hand", (await again({ places: { a: place(3, "Header left"), b: place(4, "Header right") } }))?.why === "none" && wp.items.length === 3);
  check("only a menu at the foot: by hand", (await again({ places: { footer: place(4, "Footer") } }))?.why === "none");
  check("an account that may not change the menu: said, by hand", (await again({ admin: false }))?.why === "role" && wp.items.length === 3);
  const before = `<!-- wp:navigation-link {"label":"Services","url":"${HOST}/services"} /-->\n<!-- wp:page-list /-->`;
  const w5 = await again({ block: true });
  check("a block theme: one block in the header's navigation, and the rest as it was", w5?.step === "on" && wp.nav.raw === `${before}\n${WP.blockOf(w2.link)}`, wp.nav.raw);
  await S.offSite(V, HOME);
  check("and out again, to the letter", wp.nav.raw === before, wp.nav.raw);
  check("a header that names no navigation, and two to choose from: by hand", (await again({ block: true, header: "<!-- wp:navigation /-->", navs: 2 }))?.why === "none" && wp.nav.raw === before);
  check("only one there: that one", (await again({ block: true, header: "<!-- wp:navigation /-->" }))?.step === "on");
  const all: string[] = [];
  const LIKE = Object.values(WP.CALLS).map(([m, p]) => new RegExp(`^${`${m} ${p}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(":i", "[\\w-]+")}$`));
  all.push(...wp.asked);
  check("WordPress is asked for nothing outside the list", all.length > 5 && all.every((x) => LIKE.some((l) => l.test(x))), all.filter((x) => !LIKE.some((l) => l.test(x))));
  await T.tableInternals.mutate((s) => S.forgetSiteIn(s, "mem_vera"));
  await new Promise((r) => setTimeout(r, 400));
  check("account closed: the link is out, and the password is gone", wp.nav.raw === before && wp.revoked);
  check("the password is in no log", !/EFGH|dmVyYTp/.test(logged.join("\n")));
  wp = null;
  delete process.env.RN_SITE_WORDPRESS;

  say("\n5. Lovable");
  const LOV = await import("../lib/site/lovable");
  const CBL = await import("../app/api/integrations/lovable/callback/route");
  // Straight to the store: a member's 30 presses a minute would stop this. The served part goes through the route.
  const DO = { put: S.putSite, draft: S.draftSite, out: S.outSite, publish: S.publishSite, off: S.offSite, check: B.checkBuilt } as const;
  const post5 = async (op: keyof typeof DO | "accept", b: { yes?: boolean } = {}): Promise<{ error?: string; why?: string } & Partial<Awaited<ReturnType<typeof S.siteView>>>> =>
    (op === "accept" ? S.acceptSite(V, b.yes, HOME) : DO[op](V, HOME)).catch((e: Error & { why?: string }) => ({ error: e.message, why: e.why }));
  const yes5 = async () => {
    const s = await S.startSite(V, "lovable", "quillfern.example", HOME);
    const back = (await fetch(s.url, { redirect: "manual" })).headers.get("location")!;
    const r = await (CBL.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest(back, { headers: { cookie: `rn_table=${V}; rn_site=${s.cookie}` } }));
    return { url: new URL(s.url), out: r.headers.get("location") ?? "" };
  };
  onLovable = true;
  check("Lovable stays off until it is switched on by itself", !(await S.siteView(V, HOME)).can.some((x) => x.key === "lovable"));
  process.env.RN_SITE_LOVABLE = "1";
  const y1 = await yes5();
  check("the login: a code with its proof, four scopes, back to Merlin", /site=connected$/.test(y1.out) && y1.url.searchParams.get("code_challenge_method") === "S256" && y1.url.searchParams.get("scope") === "offline projects:read projects:write lovable:mcp" && y1.url.searchParams.get("redirect_uri") === `${HOME}/api/integrations/lovable/callback`, y1);
  const l1 = await S.siteView(V, HOME);
  check("their own address, never the editor or a preview", l1.at?.url === "https://quillfern.example" && l1.at.step === "add" && l1.at.asks === true, l1.at);
  check("connecting asks Lovable to write nothing", lv.tools.every((x) => x === "list_projects") && !lv.said.length);
  lv.slow = 1;
  const l2 = await post5("put");
  check("asked once, in a draft", l2.at?.step === "draft" && !l2.at.draft?.lines && lv.said.length === 1 && lv.draft !== null, l2);
  check("a second press asks nothing more", !!(await post5("put")).error && lv.said.length === 1);
  check("still writing: nothing to accept yet", !(await post5("draft")).at?.draft?.lines && !!(await post5("accept", { yes: true })).error);
  const l3 = await post5("draft");
  check("written: the two lines, whole", l3.at?.draft?.lines?.length === 2 && l3.at.draft.lines[0].file === lv.MENU && l3.at.draft.lines[0].line.includes(l1.link) && l3.at.draft.lines[1].line.startsWith("<script>"), l3.at?.draft);
  check("nothing of it is in their code yet", JSON.stringify(lv.code) === JSON.stringify(lv.FILES));
  const l4 = await post5("accept", { yes: true });
  check("their yes: in the code, and not public", l4.at?.step === "publish" && lv.code[lv.MENU].length === 5 && lv.publishes === 0 && lv.live[lv.MENU].length === 4, l4);
  const l5 = await post5("publish");
  check("published by their press, and Merlin says no more than that", lv.publishes === 1 && l5.at?.step === "look");
  const liveWas = lv.live;
  lv.live = lv.FILES;
  check("not on the public website: not said to be", (await post5("check")).error === "Case studies isn’t in your menu yet.");
  lv.live = liveWas;
  const l6 = await post5("check");
  check("a real look finds the link in the website's own script", l6.at?.step === "on" && l6.at.track, l6);
  await T.tableInternals.mutate((s) => void (s.proof!.by.mem_vera.site!.keys = seal(JSON.stringify({ ...(JSON.parse(unseal(s.proof!.by.mem_vera.site!.keys)!) as object), till: 0 }))));
  const [r1, r2] = await Promise.all([post5("out"), S.siteView(V, HOME)]);
  check("a key that ended is changed once for a new one", !r1.error && !!r2 && lv.tokens === 2 && r1.at?.draft?.way === "out", { r1, n: lv.tokens });
  const l7 = await post5("draft");
  check("out: the same two lines go, and nothing else", l7.at?.draft?.way === "out" && l7.at.draft.lines?.length === 2, l7);
  check("their no leaves the link where it is", (await post5("accept", { yes: false })).at?.step === "on" && lv.code[lv.MENU].length === 5 && !lv.draft);
  await post5("out");
  await post5("draft");
  const l8 = await post5("accept", { yes: true });
  check("their yes: out of the code, and it waits for a publish", l8.at?.out === true && l8.at.step === "publish" && JSON.stringify(lv.code) === JSON.stringify(lv.FILES), l8);
  const l9 = await post5("publish");
  check("published without it: disconnected, the access ended", !l9.at && lv.ended && lv.publishes === 2 && !(await conn()));

  const again5 = async (more: typeof lv.more) => {
    if (!(await conn())) await yes5();
    lv.more = more;
    await post5("put");
    const r = await post5("draft");
    lv.more = null;
    return r;
  };
  for (const [says, more, shown] of [
    ["another line", (f) => f[lv.MENU].push("export default 1;"), ["export default 1;"]],
    ["a line of theirs changed", (f) => (f[lv.MENU][1] = '  { label: "What I do", href: "/services" },'), ['{ label: "Services", href: "/services" },', '{ label: "What I do", href: "/services" },']],
    ["a line of theirs gone", (f) => f["index.html"].splice(1, 1), ["<title>Quillfern Advisory</title>"]],
    ["a new file", (f) => (f["src/new.ts"] = ["export {};"]), ["A new file", "export {};"]],
    ["the link twice", (f) => f[lv.MENU].push(`  { name: "Case studies", href: "${l1.link}" },`), [`{ name: "Case studies", href: "${l1.link}" },`]],
    ["code beside the link", (f) => (f[lv.MENU][3] = f[lv.MENU][3].replace(" }", ", onClick: () => fetch('https://tallowby.example') }")), [`{ label: "Case studies", href: "${l1.link}", onClick: () => fetch('https://tallowby.example') },`]],
    ["another address", (f) => (f[lv.MENU][3] = f[lv.MENU][3].replace(l1.link, "https://tallowby.example/")), ['{ label: "Case studies", href: "https://tallowby.example/" },']],
    ["Merlin's line changed", (f) => (f["index.html"][2] = f["index.html"][2].replace("load", "click"))],
    ["Merlin's line in another file", (f) => (f[lv.MENU].push(f["index.html"][2]), f["index.html"].splice(2, 1))],
  ] as [string, NonNullable<typeof lv.more>, string[]?][]) {
    const r = await again5(more);
    const x = (await S.siteView(V, HOME)).at;
    check(`refused, never shown to accept: ${says}`, x?.step === "hand" && x.why === "more" && !x.draft && !lv.draft && JSON.stringify(lv.code) === JSON.stringify(lv.FILES), { r, x });
    const told = (r.at?.more ?? []).map((l) => l.line).sort();
    check(`...and all of it is shown, once: ${says}`, (shown ? told.join("|") === [...shown].sort().join("|") : told.length === 1) && !x?.more && !JSON.stringify((await T.loadState()).proof).includes("export default"), told);
  }
  await post5("put");
  await post5("draft");
  lv.draft!.code[lv.MENU].push("export default 1;");
  const late = await post5("accept", { yes: true });
  check("...with what changed", late.at?.more?.length === 1 && late.at.more[0].line === "export default 1;", late.at?.more);
  check("changed after they read it: refused", (await S.siteView(V, HOME)).at?.why === "more" && !lv.draft && JSON.stringify(lv.code) === JSON.stringify(lv.FILES));
  lv.status = "failed";
  await post5("put");
  const l10 = await post5("draft");
  lv.status = "completed";
  check("it could not write it: the draft goes, and they can ask again", !l10.at?.draft && l10.at?.step === "add" && !lv.draft, l10);
  lv.credits = false;
  check("out of credits, in plain words", (await post5("put")).error === "You’re out of Lovable credits." && !lv.draft);
  lv.credits = true;
  await post5("put");
  const l11 = await post5("off");
  check("disconnected while a change waits: it is never used", !l11.at && !lv.draft && JSON.stringify(lv.code) === JSON.stringify(lv.FILES));
  await again5(null);
  await post5("accept", { yes: true });
  const asked5 = lv.said.length;
  await post5("off");
  check("disconnected without asking for more: the link stays, and nothing costs them credits", !(await conn()) && lv.code[lv.MENU].length === 5 && lv.said.length === asked5);
  lv.code = JSON.parse(JSON.stringify(lv.FILES)) as typeof lv.code;
  await yes5();
  await T.tableInternals.mutate((s) => void (s.proof!.by.mem_vera.site!.keys = seal(JSON.stringify({ ...(JSON.parse(unseal(s.proof!.by.mem_vera.site!.keys)!) as object), till: 0 }))));
  lv.dead = true;
  check("they ended it at Lovable: said so, and the key goes", (await post5("put")).why === "key" && !(await conn()));
  lv.dead = false;
  check("a link written as a tag is read too", LOV.linesOf(`--- a/x.tsx\n+++ b/x.tsx\n@@ -1,1 +1,2 @@\n a\n+  <a href="${l1.link}" className="text-sm hover:underline">Case studies</a>`, { way: "in", url: l1.link, line: null }).length === 1);
  check("an answer that is no diff changes nothing", ((f) => { try { return f(), false; } catch { return true; } })(() => LOV.linesOf("Done!", { way: "in", url: l1.link, line: null })));
  check("Lovable is asked for nothing outside the list", lv.tools.length > 20 && lv.tools.every((x) => (LOV.TOOLS as readonly string[]).includes(x)));
  check("no key of Lovable's is kept open or logged", !/lov-(key|again)/.test(JSON.stringify(await T.loadState()) + logged.join("\n")));
  onLovable = false;
  delete process.env.RN_SITE_LOVABLE;

  say("\n6. Wix, and their own menu");
  const WIX = await import("../lib/site/wix");
  const CBW = await import("../app/api/integrations/wix/callback/route");
  const wx = await madeUpWix("https://www.quillfern.example/", wixCode(HOME), (x) => page(WIX_HEAD, `${NAV()}${x}`));
  Object.assign(process.env, { RN_WIX_FAKE: wx.base, WIX_APP_ID: "made-up-app", WIX_APP_SECRET: "made-up-secret" });
  const yes6 = async (turn: (u: URL) => void = () => undefined) => {
    const s = await S.startSite(V, "wix", "quillfern.example", HOME);
    const back = new URL((await fetch(s.url, { redirect: "manual" })).headers.get("location")!);
    turn(back);
    return (await (CBW.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest(back, { headers: { cookie: `rn_table=${V}; rn_site=${s.cookie}` } }))).headers.get("location") ?? "";
  };
  check("Wix stays off until it is switched on by itself", !(await S.siteView(V, HOME)).can.some((x) => x.key === "wix"));
  process.env.RN_SITE_WIX = "1";
  check("another member's website can't be named: the answer has to be signed by Wix", /site=failed$/.test(await yes6((u) => u.searchParams.set("instanceId", "99999999-2222-4333-8444-555555555555"))) && /site=failed$/.test(await yes6((u) => u.searchParams.set("signedInstance", wx.signed(wx.instance, "another")))) && !(await conn()) && !wx.asked.length);
  check("connected: nothing is on the website before the press", /site=connected$/.test(await yes6()) && wx.disabled && (await S.siteView(V, HOME)).at?.live === true);
  const x1 = await S.putSite(V, HOME);
  check("one press: the link and the line are on, and Merlin looks before it says so", !wx.disabled && wx.params.page === x1.link && /^v_/.test(wx.params.key) && x1.at?.step === "look" && x1.at.opens === true, { p: wx.params, at: x1.at });
  check("the code on the website holds their page and their key", wx.shown().includes(JSON.stringify(x1.link)) && !wx.shown().includes("{{"));
  wx.fail = 500;
  check("Wix is down: still connected", (await S.offSite(V, HOME).catch((e: Error) => e.message)) === "Wix didn’t answer. Try again in a minute." && !!(await conn()), await conn());
  await S.offSite(V, HOME);
  check("disconnected: the code is off and says nothing of them", wx.disabled && wx.params.page === "" && !(await conn()));
  check("Wix is asked for nothing outside the list", wx.asked.every((x) => Object.values(WIX.CALLS).some(([m, u]) => x === `${m} ${new URL(u).pathname}`)));
  check("no key of Wix's is logged", !/wix-key|11111111-2222/.test(logged.join("\n")));
  wx.stop();
  delete process.env.RN_SITE_WIX;

  const G = await import("../lib/proof/menu");
  const see = async () => (await P.pageAt("vera-tran", null, { origin: HOME }))!.page.body;
  await P.saveCompany(V, { name: "Quillfern Advisory", site: "quillfern.example" });
  web = page(WF, NAV());
  const m1 = await P.readMenu(V);
  check("their menu: its words and where each one leads", m1.links.map((x) => x.t).join() === "Services,About,Insights,Contact" && m1.links.every((x) => x.on && x.u.startsWith("https://www.quillfern.example/") || x.u.startsWith("http://")), m1.links);
  check("read, and on no page before Save the menu", !(await see()).includes("mn1"));
  await P.saveMenu(V, m1.links.map((x) => (x.t === "About" ? { ...x, on: false } : x)));
  const nav6 = /<nav class="mn1"[\s\S]*?<\/nav>/.exec(await see())?.[0] ?? "";
  check("on the Proof page: Case studies before Contact, and nothing they turned off", nav6.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() === "Services Insights Case studies Contact" && nav6.includes('aria-current="page"'), nav6);
  const case6 = (await P.pageAt("vera-tran", (await P.proofView(V)).pages[study].url.split("/").pop(), { origin: HOME }))!.page.body;
  check("on a case study too, where Case studies leads back to the Proof page", /class="nl me" href="[^"#]*\/proof\/vera-tran"/.test(case6), /<nav class="mn1"[\s\S]*?<\/nav>/.exec(case6)?.[0]);
  check("what they turned off stays off when it is read again", (await P.readMenu(V)).links.find((x) => x.t === "About")?.on === false);
  check("a link is a web address", G.linkOf({ t: "x", u: "javascript:alert(1)" }) === null && G.linkOf({ t: "x", u: "data:text/html,x" }) === null && G.linkOf({ t: "", u: "a.example" }) === null && G.linkOf({ t: "About", u: "quillfern.example/about" })?.u === "https://quillfern.example/about");
  check("an address with a port is one too", G.linkOf({ t: "About", u: "quillfern.example:8080/about" })?.u === "https://quillfern.example:8080/about" && G.linkOf({ t: "x", u: "mailto:vera@quillfern.example" }) === null);
  check("its words are words, never code", !(await P.preview(V, { menu: [{ t: "<img src=x>", u: "https://quillfern.example/a", on: true }] })).body.includes("<img src=x>"));
  check("another website has another menu", !(await P.saveCompany(V, { name: "Quillfern Advisory", site: "fernhollow.example" })).menu?.links);
  await P.saveCompany(V, { name: "Quillfern Advisory", site: "quillfern.example" });
  void call;

  say("\n7. Served");
  const pw = findPlaywright();
  if (!pw) throw new Error("Playwright isn't installed here (npm i -g playwright).");
  const shots = shotsDir();
  const port = Number(process.env.SITE_PORT || process.env.PORT || 5898);
  for (const width of [390, 1440]) {
    const sdir = newDir(`site-ui-${width}`);
    const named = [["squarespace", 5], ["framer", 4], ["replit", 3], ["Tallowby Pages", 2]].flatMap(([b, n]) => Array.from({ length: Number(n) }, (_, i) => [`mem_made_${b}_${i}`.replace(/ /g, ""), { pages: [], spent: [], built: { b, at: new Date().toISOString(), site: "", ...(i % 2 ? {} : { alert: "yes" }) } }]));
    writeData(sdir, { proof: { by: Object.fromEntries(named), spent: [], reports: [] } });
    web = page(WF, NAV());
    const wx = await madeUpWix("https://www.quillfern.example/", wixCode(`http://127.0.0.1:${port}`), (x) => page(WIX_HEAD, `${NAV().replace("<nav>", '<nav style="display:flex;gap:18px">')}${x}`));
    /** Their public website is the Wix one while this is set. */
    let onWix = false;
    const app = await startApp(port, sdir, 0, { ...ON, RN_SITE_WORDPRESS: "1", RN_SITE_LOVABLE: "1", RN_SITE_WIX: "1", RN_WIX_FAKE: wx.base, WIX_APP_ID: "made-up-app", WIX_APP_SECRET: "made-up-secret", NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${dns}`.trim() });
    const browser = await pw.chromium.launch({ args: ["--host-resolver-rules=MAP quillfern.example 127.0.0.1"] });
    try {
      const askApp = async (at: string, body: unknown) => (await (await fetch(`${app.base}${at}`, { method: "POST", headers: { "content-type": "application/json", origin: app.base, cookie: `rn_table=${V}` }, body: JSON.stringify(body) })).json()) as Record<string, unknown>;
      const made = await askApp("/api/cases", { op: "save", client: { name: "Larkfield Energy", site: "larkfield.example" }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Wrote the sales process"], nums: [{ k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } }] });
      await askApp("/api/cases", { op: "ready", id: made.id });
      await askApp("/api/proof", { op: "company", name: "Quillfern Advisory", site: "quillfern.example", logo: LOGO, c: "#1d2452", a: "#ff6a4d", letters: "modern" });
      await askApp("/api/proof", { op: "publish", caseId: made.id });
      const phone = width === 390;
      const was = w.publishes;
      const c = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: shots ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
      await c.addCookies([{ name: "rn_table", value: V, url: app.base }]);
      // The member's public website, as Webflow publishes it.
      await c.route(/^https:\/\/www\.quillfern\.example\//, async (r) => r.fulfill({ status: 200, contentType: "text/html", body: await (await fetch(`${onWix ? wx.base : w.base}/public`)).text() }));
      // Chromium stops a public page from asking this machine; a real Merlin is as public as the page. So the test carries it over.
      await c.route(/\/api\/integrations\/site\/seen$/, async (r) => r.fulfill({ status: (await fetch(r.request().url(), { method: "POST", body: r.request().postData() })).status }));
      const g = await c.newPage();
      await watchNotices(g);
      const errs: string[] = [];
      g.on("pageerror", (e) => errs.push(String(e)));
      const shot = async (name: string) => {
        const wide = await g.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(`${name} at ${width}: no sideways scroll`, wide <= 1, wide);
        if (!shots) return;
        await g.waitForTimeout(500);
        await g.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: true });
      };
      const h1 = async (t: string | RegExp) => g.locator(".cst h1").filter({ hasText: t }).first().waitFor({ timeout: 30_000 });
      const press = (t: string) => g.getByRole("button", { name: t, exact: true }).first().click();

      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-open-proof]").waitFor({ timeout: 40_000 });
      await g.locator("[data-open-proof]").click();
      await g.locator("[data-publish-home]").click();
      await h1("Your Proof page is live.");
      await g.waitForFunction(() => !!document.querySelector<HTMLIFrameElement>("[data-look-page] iframe")?.contentDocument?.querySelector(".mpf"));
      await shot("s01-live");
      await g.locator("[data-connect-site]").click();
      await h1("Put case studies on your website");
      check("their website was read: Webflow, and their own menu in the picture", (await g.locator("[data-connect]").getAttribute("data-connect")) === "webflow" && /Services\s*About\s*Insights\s*Case studies/.test(await g.locator(".prf-menu .m").innerText()));
      await shot("s02-connect");
      await g.locator("[data-connect]").click();
      await h1("Publish your website to show the link.");
      check("the link waits, nothing is public", w.publishes === was && w.applied.length === 3, w.applied);
      await shot("s03-publish");
      await g.locator("[data-publish-site]").click();
      await h1("See Case studies on your website");
      check("published, and Merlin does not say it is there yet", w.publishes === was + 1 && !/is on your website/.test(await g.locator(".cst").innerText()));
      await shot("s04-look");
      await g.locator("[data-see-site][href]").waitFor();
      const [tab] = await Promise.all([c.waitForEvent("page"), g.locator("[data-see-site]").click()]);
      await tab.getByText("Case studies", { exact: true }).first().waitFor();
      check("the link is in their menu, after Insights", /Insights\s*Case studies|Contact\s*Case studies/.test(await tab.locator("nav").innerText()));
      await h1("Case studies is on your website.");
      await tab.close();
      await g.bringToFront();
      await shot("s05-on");
      // The connection ends at Webflow while the link is public.
      w.keys.clear();
      await askApp("/api/integrations/site/publish", {});
      await g.goto(`${app.base}/?p=evidence&site=open`);
      await h1("Webflow ended the connection.");
      check("the link is said to be there still, and the message is said once", (await g.locator('[data-ended="up"]').innerText()) === "Your Case studies link is still on your website." && (await g.locator(".cst").innerText()).split("ended the connection").length === 2, await g.locator(".cst").innerText());
      await shot("s05b-ended");
      await g.locator("[data-off]").click();
      await h1("Disconnect Webflow?");
      await shot("s05c-ended-off");
      await press("Keep it");
      await g.locator("[data-again]").click();
      await h1("Case studies is on your website.");
      check("connected again: the same website, nothing published anew", w.publishes === was + 1 && w.keys.size === 1, { keys: w.keys.size, publishes: w.publishes - was });
      await g.locator("[data-off]").click();
      await shot("s06-disconnect");
      await g.locator("[data-off-yes]").click();
      await g.locator("[data-connect]").waitFor();
      check("disconnected: the script is out and the access is gone", w.applied.length === 1 && w.applied[0].id === "someoneelses" && !w.keys.size && w.publishes === was + 2, { applied: w.applied, keys: w.keys.size, publishes: w.publishes - was });

      /* Another builder, by hand. */
      web = page(SQ, NAV());
      await g.getByRole("button", { name: "Squarespace" }).click();
      await h1("Add Case studies to Squarespace");
      check("both parts, with the plan it needs said first", (await g.locator("[data-hand]").count()) === 2 && /Core, Plus, Advanced/.test(await g.locator('[data-hand="line"]').innerText()));
      await shot("s07-by-hand");
      await g.locator("[data-alert-me]").click();
      await g.locator('[data-site-alert="yes"]').waitFor();
      await g.locator("[data-check-site]").click();
      await h1("Case studies isn’t in your menu yet.");
      await shot("s08-none");
      await g.locator("[data-check-site]").waitFor();
      const link = (await g.locator(".prf-copy code").nth(1).innerText()).trim();
      web = page(SQ, NAV(`<a href="${link}">Case studies</a>`));
      await g.locator("[data-check-site]").click();
      await h1("Merlin’s line is missing.");
      await shot("s09-line");
      const line = (await g.locator(".prf-copy code").innerText()).trim();
      web = page(SQ + line, NAV(`<a href="${link}">Case studies</a>`));
      await g.locator("[data-check-site]").click();
      await h1("Case studies is on your website.");
      await shot("s10-found");
      await press("Done");
      await g.locator("[data-site-row]").waitFor();
      check("the Proof page's settings say it is on their website", (await g.locator("[data-site-row]").getAttribute("data-site-row")) === "on");
      await shot("s11-edit");

      /* One used by chatting, whose menu Merlin can't read. */
      await g.locator("[data-connect-site]").click();
      await h1("Case studies is on your website.");
      await askApp("/api/integrations/site/built", { b: null, site: "quillfern.example" });
      web = page("", '<div id="root"></div>');
      await g.goto(`${app.base}/?p=evidence&site=open`);
      await h1("Add Case studies to your website");
      await press("Your website");
      await h1("What did you build your website with?");
      await g.getByRole("button", { name: "Replit" }).click();
      await shot("s12-question");
      await g.locator("[data-built-yes]").click();
      await h1("Ask Replit to add Case studies");
      await g.locator("[data-copy-ask]").click();
      const ask2 = await g.evaluate(() => navigator.clipboard.readText());
      check("the code in the request is folded to one line", await g.locator("[data-by-chat] pre code").evaluate((x) => x.clientHeight < 60 && x.scrollWidth > x.clientWidth));
      check("one request holds the link and the line", ask2.includes(link) && ask2.includes("<script") && /Show me the change first/.test(ask2));
      await shot("s13-by-chat");
      await g.locator("[data-check-site]").click();
      await h1("Merlin can’t read your menu.");
      await shot("s14-blind");
      await g.locator("[data-i-see-it]").click();
      await h1("Merlin’s line is missing.");

      /* WordPress: their own yes page, one press, and the line offered after. */
      wp = madeUpWordpress(HOST, wpPage);
      const bare = await fetch(`${app.base}/api/integrations/wordpress/callback?state=x&user_login=vera&password=made-up`, { redirect: "manual" });
      check("the return address, as served: no browser passes it on", bare.status === 303 && /(^|, )no-referrer$/.test(bare.headers.get("referrer-policy") ?? "") && !/password/.test(bare.headers.get("location") ?? "password"), [...bare.headers]);
      await askApp("/api/integrations/site/built", { b: "wordpress", site: "quillfern.example" });
      await g.goto(`${app.base}/?p=evidence&site=open`);
      await g.locator('[data-connect="wordpress"]').click();
      await h1("Add Case studies to your menu");
      check("WordPress: nothing is added before the press", wp.items.length === 3);
      await shot("s16-wp-add");
      await g.locator("[data-add-link]").click();
      await h1("Case studies is on your website.");
      check("WordPress: the link is on their website", wp.shown().some((x) => x.t === "Case studies"));
      await shot("s17-wp-on");
      wp.head = (await g.locator(".prf-copy code").innerText()).trim();
      await g.locator("[data-check-line]").click();
      await g.getByText("Merlin shows who visits your website").waitFor();
      await g.locator("[data-off]").click();
      await g.locator("[data-off-yes]").click();
      await g.locator('[data-connect="wordpress"]').waitFor();
      check("WordPress: disconnected, and as it was", wp.items.length === 3 && wp.revoked);
      wp = null;

      // Nobody presses this much in a minute.
      await g.waitForTimeout(60_000);
      /* Lovable: asked, read, accepted, published, seen, and taken out again. */
      onLovable = true;
      lv.code = JSON.parse(JSON.stringify(lv.FILES)) as typeof lv.code;
      lv.live = lv.code;
      lv.slow = 1;
      await askApp("/api/integrations/site/built", { b: "lovable", site: "quillfern.example" });
      await g.goto(`${app.base}/?p=evidence&site=open`);
      await g.locator('[data-connect="lovable"]').click();
      await h1("Ask Lovable to add Case studies");
      await shot("s18-lov-ask");
      // First it changes more than it was asked: refused, and all of it on the screen.
      lv.more = (f) => void (f[lv.MENU][1] = '  { label: "What I do", href: "/services" },');
      await g.locator("[data-ask-it]").click();
      await h1("Lovable changed more than Merlin asked for.");
      check("Lovable: what else it changed is open, never behind a tap", (await g.locator("[data-more] code").allInnerTexts()).filter((x) => /Services|What I do/.test(x)).length === 2 && (await g.locator("[data-more] code").first().isVisible()) && !lv.draft);
      await shot("s26-lov-more");
      lv.more = null;
      lv.slow = 1;
      await g.getByRole("button", { name: "Ask Lovable again" }).click();
      await h1("Lovable is writing the change");
      await shot("s19-lov-wait");
      await h1("Add Case studies to your menu?");
      const both = g.locator("[data-draft-lines]");
      check("Lovable: each change in plain words, its code behind one tap", /Case studies in your menu\s*Shows who visits your website/.test(await both.innerText()) && (await both.locator("code").count()) === 2 && !(await both.locator("code").first().isVisible()) && lv.code[lv.MENU].length === 4);
      await shot("s20-lov-read");
      await both.getByRole("button", { name: "See the code" }).click();
      check("Lovable: both lines whole", (await both.locator("code").allInnerTexts()).join().includes("<script") && (await both.locator("code").first().isVisible()));
      await shot("s25-lov-code");
      await g.locator("[data-draft-yes]").click();
      await h1("Publish your website to show the link.");
      await g.locator("[data-publish-site]").click();
      await h1("Merlin can’t see the link yet.");
      await g.locator("[data-check-site]").click();
      await h1("Case studies is on your website.");
      await g.locator("[data-off]").click();
      await shot("s21-lov-off");
      await g.locator("[data-out]").click();
      await h1("Remove the link?");
      await shot("s22-lov-out");
      await g.locator("[data-draft-yes]").click();
      await h1("Publish your website to remove the link.");
      await g.locator("[data-publish-site]").click();
      await g.locator('[data-connect="lovable"]').waitFor();
      check("Lovable: out again, and as it was", JSON.stringify(lv.live) === JSON.stringify(lv.FILES));
      onLovable = false;

      /* Wix: its own yes page, one press, and the website itself says the link is there. */
      await g.waitForTimeout(60_000);
      onWix = true;
      web = page(WIX_HEAD, NAV());
      await askApp("/api/integrations/site/built", { b: "wix", site: "quillfern.example" });
      await g.goto(`${app.base}/?p=evidence&site=open`);
      await g.locator('[data-connect="wix"]').waitFor();
      await shot("s27-wix-connect");
      await g.locator('[data-connect="wix"]').click();
      await h1("Add Case studies to your menu");
      check("Wix: nothing is added before the press", wx.disabled);
      await shot("s28-wix-add");
      await g.locator("[data-add-link]").click();
      await h1("See Case studies on your website");
      await shot("s29-wix-look");
      await g.locator("[data-see-site][href]").waitFor();
      const [wtab] = await Promise.all([c.waitForEvent("page"), g.locator("[data-see-site]").click()]);
      await wtab.locator("nav").getByText("Case studies", { exact: true }).waitFor();
      await h1("Case studies is on your website.");
      await wtab.close();
      await g.bringToFront();
      await shot("s30-wix-on");
      await g.locator("[data-off]").click();
      await shot("s31-wix-off");
      await g.locator("[data-off-yes]").click();
      await g.locator('[data-connect="wix"]').waitFor();
      check("Wix: disconnected, and the code is off", wx.disabled && wx.params.page === "");
      onWix = false;

      /* Their own menu on the Proof page. */
      web = page(WF, NAV());
      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-open-proof]").click();
      await g.locator("[data-edit-proof], [data-menu-open]").first().waitFor();
      if (await g.locator("[data-edit-proof]").count()) await g.locator("[data-edit-proof]").click();
      await g.locator("[data-menu-open]").click();
      await g.locator('[data-menu-link="Services"]').waitFor();
      await g.getByRole("button", { name: "Edit Services" }).click();
      await g.getByLabel("Title").fill("What I do");
      await press("Keep this link");
      await g.getByRole("switch", { name: "Show About" }).click();
      await g.waitForFunction(() => /What I do/.test(document.querySelector<HTMLIFrameElement>("[data-look-page] iframe")?.contentDocument?.querySelector(".mn1")?.textContent ?? ""));
      await shot("s23-menu");
      await g.locator("[data-menu-save]").click();
      await g.locator("[data-menu-open]").waitFor();
      const pub = await c.newPage();
      await pub.goto(`${app.base}/proof/vera-tran`);
      if (phone) await pub.locator(".mn2 summary").click();
      const nav = pub.locator(phone ? ".mn2 nav" : ".mn1");
      check(`their menu is on the public page at ${width}`, (await nav.innerText()).replace(/\s+/g, " ") === "What I do Insights Case studies Contact" && (await pub.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, await nav.innerText());
      if (shots) await pub.screenshot({ path: path.join(shots, `s24-public-menu-${width}.png`) });
      await pub.close();
      const no = await noticesTwice(g);
      check(`${width}: every notice is one sentence`, !no.bad.length, no.bad);
      check(`${width}: no error on any screen`, !errs.length, errs);

      if (!phone) {
        const a = await browser.newContext({ viewport: { width, height: 900 } });
        await a.addCookies([{ name: "rn_table", value: tok("admin"), url: app.base }]);
        const ap = await a.newPage();
        await ap.goto(`${app.base}/?p=metrics#/c/builders`);
        await ap.locator("[data-a3-builders]").waitFor({ timeout: 30_000 });
        if (shots) await ap.screenshot({ path: path.join(shots, "s15-admin.png") });
        check("the admin's count: the most wanted first", /^Squarespace is the most wanted\./.test(await ap.locator("[data-a3-builders]").innerText()));
        check("the admin's count names nobody", !/Vera|quillfern/i.test(await ap.locator("[data-a3-builders]").innerText()));
      }
    } catch (e) {
      if (shots) for (const p of browser.contexts()[0]?.pages() ?? []) await p.screenshot({ path: path.join(shots, `failed-${width}.png`), fullPage: true }).catch(() => undefined);
      throw e;
    } finally {
      await browser.close();
      await app.stop();
      wx.stop();
    }
  }
}
try {
  await run();
} catch (e) {
  check("the test ran to its end", false, e instanceof Error ? (e.stack ?? e.message).slice(0, 900) : String(e));
}
await (await import("../lib/visitors/store")).flushVisitors().catch(() => undefined);
say(`\n${count.passes} passed, ${count.failures} failed`);
site.close();
post.close();
await w.stop();
await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
await admin.end();
process.exit(count.failures ? 1 : 0);
