/**
 * Checks of the "A familiar way in" brand, the only look (lib/skin.ts, app/landing/skin, app/post/ui3/skin.css):
 *
 *   npx tsx scripts/test-skin.mts                       in process (exits 1 on any failure)
 *   BASE=http://localhost:PORT npx tsx scripts/test-skin.mts   also against a running server
 *
 *  1. No switch: nothing reads RN_SKIN, Me.skin or live.skin; there is no code path for the old look.
 *  2. Whatever RN_SKIN says, Me carries nothing of it and middleware sets no cookie (and drops the old one);
 *     every visitor gets the brand's landing page; <html> and the design's root carry data-skin.
 *  3. (gone with the switch)
 *  4. The new landing page renders with both join forms, the sign-in dialog's trigger, the beta link's
 *     panel (only through the beta link: the normal trial, no beta price or discount), pricing as the rules say (14-day trial; Pro only
 *     while Close is hidden; monthly first; Close and its price while it is shown), the questions,
 *     Works with, real counts only from the view, and no proposal chapter while Proposals is "Coming soon".
 *  5. Tokens and fonts: the brand's palette, Plus Jakarta Sans and Young Serif (no monospace), every rule of
 *     the app's skin.css under data-skin="merlin" and every rule of the landing's under .mk.
 *  6. The copy: no em dashes, no AI words, LinkedIn never named, no percentage at all.
 *
 * No private data and no network: a made-up seed in a temporary folder, fetch replaced. Every person is made up.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// Stylesheets are nothing in this process (as scripts/test-beta.mts does).
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const BASE = process.env.BASE || "";

const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-skin-"));
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_adm", name: "Ada Skinqa", email: "admin-skin@example.com", title: "Fractional VP Sales", token: "tok-adm-skin" },
    { id: "mem_mem", name: "Mo Skinqa", email: "mo.skin@example.com", title: "Fractional CMO", token: "tok-mem-skin" },
  ],
  companies: Array.from({ length: 3 }, (_, k) => ({ id: `c_skinqa${k}`, fields: { name: `Skinqa Co ${k}`, website: `skinqa${k}.example`, industry: "SaaS", employees: "51–200" } })),
  engagements: [{ id: "e_skin_0", companyId: "c_skinqa0", verified: false, fields: { source: "Seat scan", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } }],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: { mem_adm: { function: "Sales", onboarded: true }, mem_mem: { function: "Marketing", onboarded: true } } }),
);
const keepSkin = process.env.RN_SKIN;
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: "admin-skin@example.com",
});
for (const k of ["RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_SKIN", "RN_CLOSE_HIDDEN", "RN_SOON", "RN_UI2", "RN_UI3"]) delete process.env[k];
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => new Response("ok", { status: 200 })) as typeof fetch;

/** Visible words of rendered HTML. */
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

async function main() {
  const sk = await import("../lib/skin");
  const t = await import("../lib/table");
  const { middleware } = await import("../middleware");
  const { NextRequest } = await import("next/server");

  /* ---------- 1. one look: no switch ---------- */
  const skinSrc = read("lib/skin.ts");
  check("lib/skin.ts has no switch: no skinMode or skinFor, nothing reads RN_SKIN", !("skinMode" in sk) && !("skinFor" in sk) && !/process\.env/.test(skinSrc) && sk.SKIN_ATTR === "merlin");
  const appSrc = ["app/Root.tsx", "app/layout.tsx", "middleware.ts", "lib/rootStart.ts", "lib/table.ts", "app/api/table/route.ts", "app/post/TradingPost.tsx", "app/onboard/AutoSetup.tsx", "app/ui/BrandMark.tsx"].map(read).join("\n");
  check("no code path for the old look: nothing asks RN_SKIN, Me.skin or live.skin", !/skinMode|skinFor|me\.skin|live\?\.skin|RN_SKIN ===|\bSKIN_COOKIE/.test(appSrc));

  const landSkinCss = read("app/landing/skin/skin.css");
  /* ---------- 2. through the server and the middleware ---------- */
  const mw = (url: string, cookie?: string) => {
    const req = new NextRequest(url, { headers: cookie ? { cookie } : {} });
    const res = middleware(req);
    return res.headers.get("set-cookie") ?? "";
  };
  for (const v of [undefined, "", "0", "1", "optin"]) {
    if (v === undefined) delete process.env.RN_SKIN;
    else process.env.RN_SKIN = v;
    const a = await t.buildView("tok-adm-skin");
    const m = await t.buildView("tok-mem-skin");
    const say = v === undefined ? "unset" : JSON.stringify(v);
    check(`RN_SKIN ${say} changes nothing: Me has no skin field (an admin either)`, !("skin" in a.me!) && !("skin" in m.me!));
    check(`RN_SKIN ${say}: the page gets no brand cookie, ?skin=1 included`, !/rn_skin=1/.test(mw("http://localhost/")) && !/rn_skin=1/.test(mw("http://localhost/?skin=1")) && !/rn_skin=1/.test(mw("http://localhost/beta")));
  }
  delete process.env.RN_SKIN;
  check("a browser still holding the old switch's cookie has it taken off", /rn_skin=;/.test(mw("http://localhost/", "rn_skin=1")));
  check("the sign-in cookie's rule is as before", /rn_in=1/.test(mw("http://localhost/", "rn_table=x")) && !/rn_in/.test(mw("http://localhost/")));

  // The signed-out view carries no switch, and the live benchmark always.
  const route = read("app/api/table/route.ts");
  check("the signed-out view has no live.skin, and carries the live benchmark", !/skin: true as const/.test(route) && /\.\.\.\(await publicBenchLive\(\)\)/.test(route));
  // Root: the brand's landing page is the only one.
  const rootSrc = read("app/Root.tsx");
  check("Root draws the brand's landing page (SkinLanding) for every visitor; the old Landing is gone", /const Land = SkinLanding;/.test(rootSrc) && !/landing\/Landing"/.test(rootSrc) && (() => { try { read("app/landing/Landing.tsx"); return false; } catch { return true; } })());
  // Phase 2: the server draws the landing page for a visitor (lib/rootStart.ts), so its words are in the HTML.
  check("the server places the landing page itself for a visitor (ServerLanding), Root gives it its props, the same node before and after the view", /landing=\{start === "landing" \? <ServerLanding plans=\{\{ closeHidden: closeHiddenOn\(\), soon: soonList\(\) \}\}(?: invite=\{invite\})? \/> : undefined\}/.test(read("app/page.tsx")) && /landing=\{start === "landing" \? <ServerLanding plans=\{\{ closeHidden: closeHiddenOn\(\), soon: soonList\(\) \}\} \/> : undefined\}/.test(read("app/beta/page.tsx")) && /<LandingCtx\.Provider value=\{\{ view: view \?\? null, onSignedIn: joined/.test(rootSrc));
  {
    const RS = await import("../lib/rootStart");
    const ck = (m: Record<string, string>) => (n: string) => m[n];
    check("rootStart: a sign-in cookie is the app's frame", RS.rootStart({}, ck({ rn_table: "x" })) === "member");
    check("rootStart: every visitor gets the landing page from the server, with or without the old cookie", RS.rootStart({}, ck({})) === "landing" && RS.rootStart({ c: "abc" }, ck({})) === "landing" && RS.rootStart({ skin: "0" }, ck({})) === "landing");
    check("rootStart: links that act first keep the loading frame", ["k", "in", "sig", "welcome", "closed", "restore"].every((k) => RS.rootStart({ [k]: "1" }, ck({})) === null) && RS.rootStart({ p: "messages" }, ck({})) === null);
  }
  check("Root downloads the landing page's code for a visitor", /else void import\("\.\/landing\/skin\/SkinLanding"\);/.test(rootSrc));
  const tp = read("app/post/TradingPost.tsx");
  check("the design's root always carries data-skin", /data-skin=\{ui3 \? SKIN_ATTR : undefined\}/.test(tp));
  const layout = read("app/layout.tsx");
  check("every page carries the brand on <html> from the first byte (data-skin and data-brand), no script needed", /<html lang="en" data-skin=\{SKIN_ATTR\} data-brand=\{SKIN_ATTR\}/.test(layout) && !/BRAND_SCRIPT|SKIN_MARK/.test(layout));

  /* ---------- 4. the new landing page ---------- */
  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { showPlans, TRIAL_LABEL: _t, betaJoin, PRICES, TRIAL_DAYS } = await import("../lib/billing/rules");
  const SkinLandingMod = await import("../app/landing/skin/SkinLanding");
  const SkinLanding = SkinLandingMod.default;
  const BenchFig = SkinLandingMod.BenchFigure;
  const view = (live: Record<string, unknown>) =>
    ({ me: null, companies: [], stats: { companies: 1234, engagements: 567, people: 89, fractionalFriendly: 0, openRoles: 42, openedWeek: 0, members: 10, facts: 0, starter: 25 }, ledger: [], reported: [], email: false, contact: { support: "support-qa@example.com", intro: null }, live }) as never;
  const win = (pathname: string) => {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).window = { location: { pathname, search: "" } };
    (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
  };
  const render = (live: Record<string, unknown>, pathname = "/") => {
    win(pathname);
    showPlans({ closeHidden: !!live.closeHidden, soon: (live.soon as never) ?? [] });
    const html = renderToStaticMarkup(React.createElement(SkinLanding, { view: view(live), onSignedIn: () => {} }));
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
    return html;
  };
  void _t;

  // Close hidden, Proposals and Evidence Bank soon: the beta's own setup.
  const h1 = render({ workflows: false, google: false, closeHidden: true, soon: ["proposals", "evidence"] });
  const w1 = text(h1);
  check("the brand's root (.mk, data-skin)", /class="lp mk" data-skin="merlin"/.test(h1));
  check("two join forms (hero and closing)", (h1.match(/lp-join-input/g) ?? []).length === 2, (h1.match(/lp-join-input/g) ?? []).length);
  // Owner audit 2026-12-03: one label on every button that starts joining, "Find your way in" (was "Get 25 credits" on the forms).
  check("the join forms' buttons say Find your way in, like the header's", (h1.match(/lp-join-btn num" data-early="true">Find your way in</g) ?? []).length === 2 && !/Get 25 credits/.test(w1));
  check("Sign in is offered", /Sign in/.test(w1));
  check("the trial is the rules' (14 days, named after Pro while Close is hidden)", TRIAL_DAYS === 14 && w1.includes(`${TRIAL_DAYS}-day Pro trial`) && !/21-day/.test(w1), w1.match(/\d+-day [A-Za-z]+ trial/g));
  // Owner, 2026-12-03: Close is back on the homepage as "Coming soon", with no price and no button.
  const soonCard = h1.match(/<article[^>]*data-plan="close"[^>]*>[\s\S]*?<\/article>/)?.[0] ?? "";
  check("Close hidden: Free and Pro priced, Close shown as Coming soon with no price or button", /data-plan="free"/.test(h1) && /data-plan="pro"/.test(h1) && /data-soon/.test(soonCard) && /Coming soon/.test(soonCard) && !/\$\d/.test(text(soonCard)) && !/<button/.test(soonCard), text(soonCard).slice(0, 200));
  // Owner, 2026-12-03: no trial features on any card, and each card adds to the one before.
  const cards = [...h1.matchAll(/<article[^>]*data-plan="(\w+)"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => [m[1], text(m[2])] as const);
  check("no card mentions the trial's features", cards.every(([, c]) => !/In your trial only|Not included|Close only/.test(c)), cards.map(([k, c]) => [k, c.match(/.{30}(In your trial only|Not included|Close only).{10}/)?.[0]]));
  check("Pro and Close each start from the plan before", /Everything in Free, plus/.test(cards.find(([k]) => k === "pro")?.[1] ?? "") && /Everything in Pro, plus/.test(cards.find(([k]) => k === "close")?.[1] ?? ""));
  check("Pro's price, monthly first", w1.includes(`$${PRICES.month} a month, or $${PRICES.year} a year`));
  check("no beta panel without the beta link", !/data-beta/.test(h1) && !w1.includes("joining the Merlin beta"));
  // The 3D story as built: always all seven chapters. Owner audit 2026-12-03: chapter 06 is Contracts (it ships), not the
  // proposal from the Evidence Bank (both "Coming soon"), and 07 sells only what contracts do.
  check("the story's stage: one canvas.stage in the pinned story", (h1.match(/<canvas class="stage"/g) ?? []).length === 1 && /class="story-wrap"/.test(h1) && /class="story-pin"/.test(h1));
  check("seven chapters, ch-1 to ch-7, 06 is Contracts, no proposal sold", [1, 2, 3, 4, 5, 6, 7].every((n) => h1.includes(`id="ch-${n}"`)) && (h1.match(/class="chapter"/g) ?? []).length === 7 && /Send your contract for signature\./.test(w1) && !/Send a proposal|Evidence Bank|Propose\b/.test(text(h1.slice(h1.indexOf('class="story-wrap"'), h1.indexOf('id="rates"')))));
  check("chapter 01's headline and lead are the owner's (2026-12-01)", w1.includes("Your next Fractional client is looking for you.") && w1.includes("More operators move into fractional work every year. Cut through noise and stand out.") && !w1.includes("you can’t see it") && !w1.includes("hundreds of replies"));
  check("the sample cards and the rail, as built", ["card-note", "tag-intro", "card-wf", "card-doc", "rail-fill", "class=\"sig\""].every((c) => h1.includes(c)));
  // Owner audit 2026-12-03: no made-up price or operator count in the story (the live benchmark is the one count shown).
  const storyWant = ["Cut through noise and stand out.", "ready the moment you ask", "50 to 150 people", "Contract · Larkspur", "Signature fields placed for you", "Opened by the client. Merlin says when to follow up."];
  check("the story's sample copy, as built", storyWant.every((x) => w1.includes(x)) && !/\$8,500|76 operators|Opened 3 times/.test(w1), storyWant.filter((x) => !w1.includes(x)));
  check("the sample company is made up (Larkspur), never the real one", !/upserve/i.test(h1) && /Larkspur/.test(w1));
  // Owner, 2026-12-02: nothing under the join button, and the record and warm path read as real records.
  check("nothing under the join button: no free plan or no card small print, no tagline", !/trial, no card\./.test(w1) && !/Free plan, \d+ credits to start/.test(w1) && !/A familiar way in · Run by/.test(w1) && !/Already a member\?/.test(w1), w1.match(/.{60}trial, no card\..{20}/g));
  check("Sign in stays in the header and the footer", (h1.match(/>Sign in</g) ?? []).length >= 2 && /mk-nav-signin/.test(h1));
  const storyHtml = h1.slice(h1.indexOf('class="story-wrap"'), h1.indexOf('id="rates"'));
  check("the story's cards say no Sample, Beta or Example", storyHtml.length > 1000 && !/\b(sample|beta|example)\b/i.test(text(storyHtml)), text(storyHtml).match(/.{30}\b(sample|beta|example)\b.{30}/gi));
  const stageJs = read("public/brand/skin/stage3d.js");
  check("the stage tells screen readers no Sample either", !/"Sample\. "/.test(stageJs));
  check("the rings turn on a clock, not on scroll, eased out as they close, off under reduced motion", /var RING = \{/.test(stageJs) && /RING\.a\[i\] \* k/.test(stageJs) && /function turning\(\) \{\s*if \(reduce \|\| S\.scatter <= 0\.001\) return false;/.test(stageJs) && /rings: function/.test(stageJs));
  check("no count of what Merlin holds, even when the view carries one (owner decision 2026-12-13): the figures are how membership works", !w1.includes("1,234") && !w1.includes("567") && !/companies on file|seats on file|open roles? now/.test(w1) && w1.includes("functions covered") && w1.includes("credits to start"));
  check("the questions are there", /lp-faq/.test(h1) && /What does it cost\?/.test(w1));
  check("Works with is there (the logos line)", /lp-works/.test(h1) && /Slack/.test(w1));
  check("the garden picture, with words for it: the path's five stops in order", /src="\/brand\/skin\/garden\.webp"/.test(h1) && /alt="A terraced garden\. A golden path climbs from a point marked You, past a fractional need signal and a mutual contact, up the stairs to an introduction, and on to an archway marked Contract signed\."/.test(h1));
  {
    const stops = [...h1.matchAll(/<span class="mk-garden-stop[^"]*" aria-hidden="true"[^>]*>(.*?)<\/span><\/span>(?=<span class="mk-garden-stop|<\/div>)/g)].map((m) => text(m[1]));
    check("the garden's five callouts are real words over the picture, bottom to top", JSON.stringify(stops) === JSON.stringify(["You", "Fractional need signal", "Mutual contact", "Introduction", "Contract signed"]), stops);
    check("each callout has its leader line to the path", (h1.match(/<svg class="mk-garden-leads"[\s\S]*?<\/svg>/)?.[0].match(/<polyline /g) ?? []).length === 5);
  }

  // Through the beta link.
  const h2 = render({ workflows: true, google: false, closeHidden: true, soon: ["proposals", "evidence"] }, "/beta");
  const w2 = text(h2);
  const panel2 = text(h2.match(/<div class="mk-panel" data-beta[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "");
  check("the beta link: the panel says they are joining the beta, with the normal trial (betaJoin), once", panel2 === `You're joining the Merlin beta. ${betaJoin()}` && betaJoin() === "The 14-day Pro trial, no card, and it ends into Free on its own." && w2.split("joining the Merlin beta").length === 2, panel2);
  check("the beta link: no beta price, percent, half price or discount anywhere on the page", !/\$29\.50|\$39\.50|\$295\b|\$395\b|\d+% off|half price|discount/i.test(w2) && !/data-beta-line|mk-beta/.test(h2), w2.match(/.{30}(\$29\.50|% off|half price|discount).{30}/gi));
  check("the beta link: the plans show the normal prices", w2.includes(`$${PRICES.month} a month, or $${PRICES.year} a year`));
  check("joining from the beta page still uses the shared form (it sends the beta mark)", /betaNow\(\)/.test(read("app/landing/JoinForm.tsx")));

  // Close shown (RN_CLOSE_HIDDEN unset), nothing soon.
  const h3 = render({ workflows: true, google: true }, "/beta");
  const w3 = text(h3);
  check("Close shown: Free, Pro and Close", /data-plan="close"/.test(h3) && w3.includes(`$${PRICES.closeMonth} a month, or $${PRICES.closeYear} a year`));
  check("Close shown: the trial is the Close trial", w3.includes(`${TRIAL_DAYS}-day Ultra trial`));
  check("Close shown: still no beta price, the normal Ultra trial in the panel", !/\$39\.50|\$29\.50|\d+% off|half price/i.test(w3) && w3.includes("joining the Merlin beta. The 14-day Ultra trial, no card."));
  check("Google on: Works with names it", /Google/.test(w3));
  // The plans' buttons (launch audit 2026-12-02): dark text on the light cards, light only on the dark best card; every account starts on the same trial.
  const ctas = (h: string) => [...h.matchAll(/<button type="button" class="mk-btn ([\w-]+)" data-early="true" data-plan-cta="(\w+)">([^<]+)</g)].map((m) => ({ cls: m[1], plan: m[2], say: m[3] }));
  const c3 = ctas(h3);
  // Owner audit 2026-12-03: every plan card's button says Find your way in (was Start free and Try free for 14 days).
  check("plans' buttons: every card says Find your way in", c3.length === 3 && c3.every((c) => c.say === "Find your way in"), c3);
  check("plans' buttons: the light cards (Free, Pro) dark on light, only the dark Close card solid lime", c3[0]?.cls === "mk-btn-quiet" && c3[1]?.cls === "mk-btn-quiet" && c3[2]?.cls === "mk-btn-primary" && /class="mk-plan mk-plan-best" data-plan="close"/.test(h3), c3);
  const c1 = ctas(h1);
  check("Close hidden: Pro is the dark best card, its button solid lime (owner: Pro pops)", c1.length === 2 && c1[1].plan === "pro" && c1[1].cls === "mk-btn-primary" && /class="mk-plan mk-plan-best" data-plan="pro"/.test(h1), c1);
  check("no Start the 14-day Close trial button any more", !/Start the \d+-day/.test(w1 + w3));
  const proCol = (h: string) => text(h.slice(h.indexOf('data-plan="pro"'), h.indexOf("</article>", h.indexOf('data-plan="pro"'))));
  // Owner, 2026-12-03: a card lists only what its plan has, so Pro says neither Close only nor In your trial only.
  check("Close shown: Pro lists only what Pro has, never Close only or In your trial only", !/Close only|In your trial only/.test(proCol(h3)) && /Everything in Free, plus/.test(proCol(h3)), proCol(h3).slice(0, 600));
  check("the monthly credits said one way: 100 credits each paid month", proCol(h3).includes("100 credits each paid month") && !/credits a month/.test(w1 + w3));
  showPlans({ closeHidden: false, soon: [] });

  // The sign-in dialog (shared with the old landing page): the paste box takes the emailed link, the placeholder is an example address.
  const SignInMod = await import("../app/landing/SignIn");
  win("/");
  const sOn = renderToStaticMarkup(React.createElement(SignInMod.default, { open: true, onClose: () => {}, emailOn: true, starter: 25, note: null, support: null, onSignedIn: () => {}, onJoin: () => {} }));
  delete (globalThis as Record<string, unknown>).window;
  delete (globalThis as Record<string, unknown>).localStorage;
  check("sign-in: the email box's placeholder is you@yourfirm.com", /placeholder="you@yourfirm\.com"/.test(sOn) && !/The email you use with Revenue Nomad/.test(sOn));
  check("sign-in: the paste toggle says Paste the link from your email", text(sOn).includes("Paste the link from your email") && !/Paste a link or code instead/.test(sOn));
  check("sign-in: a bare code with no email says where codes go", SignInMod.CODE_NEEDS_EMAIL === "Codes go in the box under your email. Type your email first.");
  const sIn = read("app/landing/SignIn.tsx");
  check("sign-in: a pasted 6-digit code goes with the email (signInCode), the green note goes once an error shows", /post\(\{ signInCode: \{ email: known, code: six \} \}\)/.test(sIn) && /\{digitsErr \|\| codeErr \|\| entering \? null : justSent \? \(/.test(sIn));
  check("sign-in: the dialog's link buttons and focus ring take its dark link colour on the brand page", /\.mk \.lp-dialog \.lp-linkbtn \{ color: var\(--evergreen\); \}/.test(landSkinCss) && /\.mk \.lp-dialog :focus-visible \{ outline-color: var\(--evergreen\); \}/.test(landSkinCss));
  check("the dark Close card keeps the lime focus ring inside the light plans section", /\.mk \.mk-light \.mk-plan-best :focus-visible \{ outline-color: var\(--lime\); \}/.test(landSkinCss));
  const shellCss = read("app/post/ui3/shell.css");
  // Audit 2026-12-10: the skin's font on .m-brand brought the word back on phones (Workflows, Plan and billing) and it ran into search.
  check("phone top bar: the mark alone at phone width, with a rule the skin's wordmark font cannot outrank", /@media \(max-width: 440px\) \{ \.ui3 \.m-mtop a\.m-brand \{ font-size: 0;/.test(shellCss) && /\.ui3\[data-skin="merlin"\] \.m-brand \{ font:/.test(read("app/post/ui3/skin.css")));
  check("the app's dark sidebar and phone top bar: a lime/volt focus ring on everything there", /\.ui3 :is\(\.m-nav, \.m-mtop\) \{ --m-focus: var\(--m-nav-focus\); \}/.test(shellCss) && /\.ui3 :is\(\.m-nav, \.m-mtop\) :focus-visible \{ outline: 2px solid var\(--m-nav-focus\)/.test(shellCss) && /--m-nav-focus: #c9f24d/.test(read("app/post/ui3/skin.css")) && /--m-nav-focus: #c9f24d/.test(read("app/post/ui3/ui3.css")) && !/#2ee59d/i.test(read("app/post/ui3/ui3.css")));
  // The brand is light only (audit 2026-12-09: the Theme control did nothing under it but darken the page's edge).
  const ShellMod = await import("../app/post/ui3/Shell");
  const shellSrc = read("app/post/ui3/Shell.tsx");
  check("the brand is light only: the page is always marked light, whatever the device prefers (Shell.tsx useUi3Light)", typeof ShellMod.useUi3Light === "function" && /el\.setAttribute\("data-theme", "light"\)/.test(shellSrc) && /useUi3Light\(\);/.test(read("app/post/ui3/Frame.tsx")) && !("themeChoice" in ShellMod) && !("useUi3Theme" in ShellMod));
  check("no Theme control, in the gear's menu or under More on a phone", !/aria-label="Theme"/.test(shellSrc) && !/\{theme && setTheme && \(/.test(shellSrc));
  check("the page edge stays paper and the design keeps no dark theme", /html:has\(\.tp-app\.ui3\) body \{ background: #fbf9f4; \}/.test(shellCss) && !/data-theme="dark"|prefers-color-scheme: dark/.test(read("app/post/ui3/ui3.css") + shellCss));

  /* ---------- 5. tokens and fonts ---------- */
  const appSkin = read("app/post/ui3/skin.css");
  const landSkin = read("app/landing/skin/skin.css");
  const palette = { Evergreen: "#0b1d18", Canopy: "#10261f", Hedge: "#183329", Sage: "#93ab9f", Mist: "#b9c7bf", Bone: "#f3efe6", Paper: "#fbf9f4", Moss: "#55655c", Ink: "#3c4b43", Lime: "#c9f24d", Gold: "#f2b63a" };
  for (const [n, hex] of Object.entries(palette)) check(`landing palette: ${n} ${hex}`, landSkin.toLowerCase().includes(hex));
  // The brand refresh (owner 2026-12-11): the cool neutrals (white, #ECEFED, #DDE2DF, #86938D, #5B6A64, #26352F), Tide and the three states.
  for (const hex of ["#0b1d18", "#fbf9f4", "#c9f24d", "#f2b63a", "#ffffff", "#ecefed", "#f5f7f6", "#dde2df", "#86938d", "#5b6a64", "#26352f", "#1d6a7a", "#e3f0f2", "#1f6b45", "#e5f2ea", "#8a4b00", "#fcf1dc", "#b3261e", "#fcebe9", "#fdf3dc", "#7a540c"]) check(`app tokens: ${hex}`, appSkin.toLowerCase().includes(hex));
  check("app tokens: coral and the beige neutrals are retired (no coral, bone, beige line or warm white in the skin)", !/#(d0694a|7a3420|fbe7e1|f3efe6|ebe5d8|dfd9ca|b9b2a0|cfc8b6|f7f4ec|fffdf9|d6cfbe|bfb6a2|e9e3d6|f1e6d0|8a8472)\b/i.test(appSkin.replace(/--i-[a-z0-9-]+: #[0-9a-f]{6};/gi, "")));
  check("app tokens: the secondary button is a flat #ECEFED fill with evergreen words, no outline", /\.ui3\[data-skin="merlin"\] \.m-btn-secondary, html\[data-skin="merlin"\] \.btn:not\(\.btn-pine, \.btn-volt, \.btn-primary, \.btn-ghost\) \{\n  background: var\(--m-quiet\); border: 1px solid transparent; color: #0b1d18; box-shadow: none;/.test(appSkin) && /--m-quiet: #ecefed;/.test(appSkin));
  check("app tokens: Tide is for links (never a button fill)", /--m-tide: #1d6a7a;/.test(appSkin) && /\.m-link \{ color: var\(--m-tide\)/.test(appSkin) && !/background(-color)?: var\(--m-tide\)/.test(appSkin));
  check("app tokens: paper ground, evergreen sidebar, lime action with evergreen text", /--m-bg: #fbf9f4/.test(appSkin) && /--m-nav: #0b1d18/.test(appSkin) && /--m-action: #c9f24d/.test(appSkin) && /--m-on-action: #0b1d18/.test(appSkin));
  check("app fonts: Plus Jakarta Sans for text, headlines and labels, no monospace, Young Serif for the wordmark", /--m-f-text: "Plus Jakarta Sans/.test(appSkin) && /--m-f-display: "Plus Jakarta Sans/.test(appSkin) && !/--m-f-mono|Geist Mono|monospace/.test(appSkin) && /--m-f-word: "Young Serif"/.test(appSkin));
  const fonts = read("app/post/ui3/fonts.ts");
  check("the fonts are bundled with the new design, and its skin.css", /@fontsource-variable\/plus-jakarta-sans/.test(fonts) && /@fontsource\/young-serif/.test(fonts) && /import "\.\/skin\.css";/.test(fonts));
  const selectors = (css: string) =>
    css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/@media[^{]*\{/g, "")
      .split("}")
      .map((r) => r.split("{")[0].trim())
      .filter((s) => s && !s.startsWith("@"));
  /** A selector list split at its own commas (not those inside :is() or :where()). */
  const parts = (sel: string) => {
    const out: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of sel) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  const appSel = selectors(appSkin);
  // On the app's root (.ui3[data-skin]) or on the page (html[data-skin], set only while the member has the brand).
  const underSkin = (one: string) => /\.ui3(\.ui3)?\[data-skin="merlin"\]|^html\[data-skin="merlin"\]/.test(one);
  const strayApp = appSel.filter((s) => parts(s).some((one) => !underSkin(one)));
  check("every rule of the app's skin.css is under data-skin=\"merlin\" (off: nothing matches)", appSel.length > 5 && strayApp.length === 0, strayApp);
  // The older stylesheets carry the brand's colours themselves (skin-legacy.css, which restated them under the switch, is gone).
  check("skin-legacy.css and its generator are gone, and nothing imports them", (() => { try { read("app/post/ui3/skin-legacy.css"); return false; } catch { return true; } })() && (() => { try { read("scripts/make-skin-legacy.mts"); return false; } catch { return true; } })() && !/skin-legacy/.test(read("app/post/ui3/fonts.ts") + read("app/legal/brand.ts")));
  {
    const { readdirSync, statSync } = await import("node:fs");
    const walk = (d: string, out: string[] = []): string[] => { for (const n of readdirSync(path.join(root, d))) { const p = `${d}/${n}`; if (statSync(path.join(root, p)).isDirectory()) walk(p, out); else if (p.endsWith(".css")) out.push(p); } return out; };
    // The first palette's working colours (old pine, volt ink, ember, the warm cream ground), outside the landing page,
    // the Fractions pictures, the member's own quote and the older tokens globals.css still maps under data-skin.
    const OLD = /#(073f2f|0b6b45|ff5a1f|b23a0a|f7f3ec|103e32|7856b5)\b/i;
    const keep = /^app\/(landing\/|ui\/fractions\/|post\/proposals3\/quote\/|globals\.css$)/;
    const stray: string[] = [];
    for (const f of walk("app").filter((f) => !keep.test(f))) {
      const css = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
      // dark-theme rules and the member's own document keep their own colours
      const light = css.replace(/@media \(prefers-color-scheme: dark\)\s*\{[\s\S]*?\}\s*\}/g, "").split("}").filter((r) => !/data-theme="dark"|\.pe-canvas|\[data-own-doc\]|\[data-third-party\]|:root:not\(\[data-theme/.test(r));
      for (const r of light) if (OLD.test(r)) stray.push(`${f}: ${r.trim().slice(0, 80)}`);
    }
    check("the app's stylesheets carry no colour of the first palette (old pine, volt ink, ember, cream, amethyst)", stray.length === 0, stray.slice(0, 6));
  }
  check("the old faces are gone from the app, signing and proposal pages: no Fraunces or Geist", !/fraunces|geist/i.test(["app/post/ui3/ui3.css", "app/post/ui3/fonts.ts", "app/sign/client3.css", "app/sign/page3.css", "app/sign/Client3.tsx", "app/post/proposals3/Proposals3.tsx", "app/post/proposals3/quote/quote.css"].map(read).join("\n")));
  const landSel = selectors(landSkin);
  const strayLand = landSel.filter((s) => parts(s).some((one) => !/^(\.mk\b|\.mk-|:is\(\.mk-)/.test(one)));
  check("every rule of the landing's skin.css is its own (.mk or mk- classes)", landSel.length > 20 && strayLand.length === 0, strayLand);
  check("the brand assets are there", ["garden.webp", "mark.svg", "mark-on-dark.svg", "icon.svg"].every((f) => { try { return readFileSync(path.join(root, "public/brand/skin", f)).length > 100; } catch { return false; } }));

  /* ---------- 6. the copy ---------- */
  const own = read("app/landing/skin/SkinLanding.tsx");
  const words = [w1, w2, w3].join(" ");
  check("no em dashes in the page", !/—/.test(own + words));
  const ai = (own + words).match(/\b(insights?|leverag\w*|seamless\w*|empower\w*|actionable|game.?chang\w*|revolutioni[sz]\w*|supercharg\w*|unlock(s|ed|ing)? (your|the power|potential)|AI-powered)\b/gi);
  check("no AI words", !ai, ai);
  check("LinkedIn is never named on the page", !/linkedin/i.test(own + words));
  const pct = words.match(/\d+%[^.]*/g) ?? [];
  check("no percentage on the page at all (no beta discount, no invented figure)", pct.length === 0, pct);

  /* ---------- 7. the 3D story's scripts ---------- */
  const stage = read("public/brand/skin/stage3d.js");
  const anime = readFileSync(path.join(root, "public/vendor/anime-4.5.0.min.js"), "utf8");
  // Vendored, not a dependency (scripts/test-paths3.mts: no animation library in package.json): the npm package
  // animejs@4.5.0's dist/bundles/anime.umd.min.js, byte for byte (its SHA-256 below).
  check("anime.js is the 4.5.0 release bundle, byte for byte, with its MIT header, and not an npm dependency", createHash("sha256").update(readFileSync(path.join(root, "public/vendor/anime-4.5.0.min.js"))).digest("hex") === "8d5b3a58a1f64023a04a4cedeef135a2263b18da04b35177ac13438a0bad033b" && /@version v4\.5\.0/.test(anime) && /@license MIT/.test(anime) && !JSON.stringify(JSON.parse(read("package.json"))).includes("animejs"));
  check("the renderer is the one built: anime v4 timeline, stacked phones, reduced motion, window.__story", /A\.createTimeline\(/.test(stage) && /innerWidth < 900/.test(stage) && /prefers-reduced-motion: reduce/.test(stage) && /window\.__story = /.test(stage));
  check("the renderer's assets are ours: illustrated portraits and a drawn mark, no real company", /\/brand\/skin\/people\/tess\.svg/.test(stage) && /\/brand\/skin\/larkspur\.svg/.test(stage) && !/upserve/i.test(stage) && !/\/assets\//.test(stage));
  check("the portraits are drawings (SVG, no embedded pictures)", ["tess", "lee", "jamie"].every((n) => { const x = read(`public/brand/skin/people/${n}.svg`); return /^<svg/.test(x) && !/<image|data:image/.test(x); }));
  const ss = read("app/landing/skin/StoryStage.tsx");
  check("the scripts load once the markup is in, once a mount, and go with the page", /useEffect\(/.test(ss) && /if \(!w\.anime\) await load\(ANIME_SRC\)/.test(ss) && /removeEventListener/.test(ss) && /export default memo\(StoryStage\)/.test(ss));

  /* ---------- 9. on-brand pictures and the loader ---------- */
  const IL = await import("../app/post/ui3/illustrations");
  const SA = await import("../app/post/ui3/skinArt");
  const WA = await import("../app/post/ui3/work/art");
  // The art system (owner, 2026-12-01): selective pieces cropped from the brand's garden vectors; every other scene draws nothing with the brand on.
  check("the pieces: Crystal Ball, Network and Fractionals headers, Home's next move, Network's empty state", ["titleBall", "titleCamp", "community", "signpost", "bridgeCamps"].every((k) => SA.SKIN_ART_NAMES.includes(k)) && SA.SKIN_ART_NAMES.length === 5);
  check("no header art on Home, Warm Paths, Pipeline or the other pages", ["titleHome", "titleSign", "pipeline", "titleSpy", "evidence", "proposals", "contracts"].every((k) => SA.skinArt(k) === ""));
  const offArt = renderToStaticMarkup(React.createElement(IL.Art, { name: "titleHome" }));
  check("outside the app (set-up, server pages: no SkinArtCtx), Art draws the scene in the brand's tones", offArt.includes(IL.MI.titleHome()) && !offArt.includes("u3-gart"));
  const onArt = renderToStaticMarkup(React.createElement(SA.SkinArtCtx.Provider, { value: true }, React.createElement(IL.Art, { name: "titleBall" }), React.createElement(WA.WArt, { name: "community" }), React.createElement(IL.Art, { name: "titleHome" })));
  check("inside the app: the crops of the garden, and nothing where the brand draws nothing", (onArt.match(/u3-[gh]art /g) ?? []).length === 2 && !onArt.includes(IL.MI.titleHome()) && !onArt.includes(IL.MI.titleBall()));
  const allArt = SA.SKIN_ART_NAMES.map((k) => SA.skinArt(k)).join("");
  check("the pieces: no words baked in, lime only for the you dot, people only as illustrations", !/<text|data:image\/(png|jpe?g)/.test(allArt) && (allArt.match(/#C9F24D/g) ?? []).length === (allArt.match(/r="8" fill="#C9F24D"/g) ?? []).length && (allArt.match(/<image /g) ?? []).every(() => true) && !/\.(png|jpe?g)"/.test(allArt));
  const garden = read("public/brand/skin/garden/garden-paper.svg");
  check("the garden is true vector (Figma's paths), on paper and on evergreen", /^<svg[^>]*viewBox="0 0 1386 1024"/.test(garden) && (garden.match(/<path /g) ?? []).length >= 5 && !/<image|data:image/.test(garden) && /^<svg/.test(read("public/brand/skin/garden/garden-dark.svg")));
  const skcss = read("app/post/ui3/skin.css");
  check("header art: one fixed box for every page, and none on phones", /\.m-band-art:has\(\.u3-gart\) \{[^}]*width: 380px; height: 220px/.test(skcss) && /@media \(max-width: 700px\) \{ \.ui3\[data-skin="merlin"\] \.m-band-art \{ display: none !important; \}/.test(skcss));
  check("Warm Paths' empty arches have live labels, readable (12px or more)", /wp-g-lab you">You</.test(read("app/post/ui3/Warm.tsx")) && /\.wp-g-lab \{[^}]*font: 600 clamp\(12px,/.test(skcss));
  check("the painted pieces ship at 1x and 2x WebP, with the page's art boxes sized in CSS", ["crystal", "home", "warm"].every((k) => { try { return readFileSync(path.join(root, `public/brand/skin/art/${k}.webp`)).length > 5000 && readFileSync(path.join(root, `public/brand/skin/art/${k}@2x.webp`)).length > 20000; } catch { return false; } }) && /image-set\(url\("\/brand\/skin\/art\/crystal\.webp"\) 1x, url\("\/brand\/skin\/art\/crystal@2x\.webp"\) 2x\)/.test(skcss));
  const cb = read("app/post/ui3/Crystal.tsx");
  // Changed (owner, 2026-12-11): the timeline is gone at every width, so nothing can collide with Now; one list, the same on a phone.
  check("Crystal Ball (all): one list at every width, no timeline", !/<svg|rv-tl|months\.push/.test(cb) && !/function Strongest/.test(cb) && (cb.match(/<OppRow\b/g) ?? []).length === 1);
  const fx = read("app/post/ui3/fixes.css");
  check("phones (all): tab rows and filter chips fade at the clipped edge and snap", /mask-image: linear-gradient\(90deg, #000 calc\(100% - 40px\), transparent\)/.test(fx) && /scroll-snap-type: x proximity/.test(fx));
  const pp = read("app/post/ui3/work/pipeline/PipelinePage.tsx");
  check("Pipeline (all), nothing priced yet: Add a deal by the title, the totals in one compact row", /const noMoney = m\.open === 0 && m\.props === 0 && m\.won === 0;/.test(pp) && /pl-head-add/.test(pp) && /className="pl-mini"/.test(pp));
  const FR = await import("../app/ui/fractions/art");
  const spotOn = renderToStaticMarkup(React.createElement(SA.SkinArtCtx.Provider, { value: true }, React.createElement(FR.Spot, { name: "noRoles" })));
  check("the Fractions kit's spots stay as they were", !spotOn.includes("u3-gart") && spotOn.includes("fx-spot"));
  const P3 = await import("../app/post/ui3/parts");
  const wait = renderToStaticMarkup(React.createElement(P3.Wait, { line: "Drawing your way in" }));
  // Owner, 2026-12-11: a page waits in its own shape, in bones with a light sweep (app/post/bones.tsx). It was the garden drawing and a caption.
  check("the loader: the page's shape in bones (aria-hidden), named for a screen reader as role=status, no drawing", /role="status"/.test(wait) && /aria-busy="true"/.test(wait) && /class="bn-shape[^"]*" aria-hidden="true"/.test(wait) && /class="bn-b/.test(wait) && /<span class="sr-only">Drawing your way in<\/span>/.test(wait) && !/u3-loader|<svg/.test(wait));
  const lcss = read("app/post/bones.css");
  check("the sweep animates in CSS only, and stands still for reduced motion", /@keyframes bn-sweep/.test(lcss) && /prefers-reduced-motion: reduce\) \{\s*\.bn-b \{ animation: none; background-image: none; \}/.test(lcss) && !/setInterval|setTimeout/.test(read("app/post/ui3/parts.tsx")));
  const BL = await import("../app/post/ball");
  const ball = renderToStaticMarkup(React.createElement(BL.BallArt, {}));
  const bcss = read("app/post/ball.css");
  check("Merlin's crystal ball: one drawing, decorative, its gold path and stars moving in CSS only and still for reduced motion", /aria-hidden="true"/.test(ball) && /class="cb-path"/.test(ball) && (ball.match(/class="cb-star"/g) ?? []).length === 4 && /@keyframes cb-draw/.test(bcss) && /@keyframes cb-blink/.test(bcss) && /prefers-reduced-motion: reduce\) \{\s*\.cb-ball :is\(\.cb-draw, \.cb-star\) \{\s*animation: none;/.test(bcss));
  check("a load past its patience is where the ball shows: never the everyday wait", /slow \? \(\s*<>\s*<BallArt/.test(read("app/post/states.tsx")) && !/BallArt/.test(read("app/post/bones.tsx")));
  check("the art system is on in the app's design (owner's pick), with no switch", SA.SKIN_NEW_ART === true && /value=\{ui3 && SKIN_NEW_ART\}/.test(read("app/post/TradingPost.tsx")));
  // The older pieces stay hidden by default (the terraces) and with ?art=none; the compared treatments behind ?art= only.
  const noArt = 'html:is(:not([data-art]), [data-art="none"]) .ui3[data-skin="merlin"]';
  check("by default and with ?art=none no older art: header art, Home's card art, Warm Paths' picture and Network's tree are hidden", [".m-band-art { display: none !important; }", ".u3p .nextmove .nm-art { display: none; }", ".u3p .wp-g-art { display: none; }", ".nw-empty-art:has(.u3-gart-tree) { display: none; }"].every((r) => skcss.includes(`${noArt} ${r}`)));
  check("by default and with ?art=none Warm Paths' empty state tells its story as chips: You, Mutual contact, Introduction", skcss.includes(`${noArt} .u3p .wp-g-steps { display: flex;`) && /<ol className="wp-g-steps"[\s\S]*>You<[\s\S]*>Mutual contact<[\s\S]*>Introduction</.test(read("app/post/ui3/Warm.tsx")));
  check("the compared treatments stay behind ?art= in this browser only (none, a to e, p1 to p3)", JSON.stringify(SA.ART_VARIANTS) === JSON.stringify(["none", "a", "b", "c", "d", "e", "p1", "p2", "p3"]) && /\{ui3 \? <ArtVariantFlag \/> : null\}/.test(read("app/post/TradingPost.tsx")) && ["p1", "p2", "p3"].every((k) => skcss.includes(`html[data-art="${k}"]`)));

  /* ---------- 9b. "03 · Terraces in daylight", the default decoration (owner's Figma pick) ---------- */
  const TR = await import("../app/post/ui3/terrace");
  const WP = await import("../app/post/ui3/work/parts");
  const terr = 'html:not([data-art]) .ui3[data-skin="merlin"]';
  const sa = read("app/post/ui3/skinArt.tsx");
  check("terraces: the default (no ?art), ?art=none sets data-art=\"none\", kept under rn_art3 (an earlier choice is not carried over)", SA.ART_KEY === "rn_art3" && /if \(ok\(v\)\) document\.documentElement\.dataset\.art = v;/.test(sa) && !/v !== "none"/.test(sa));
  const bandOf = (skin: boolean, el: unknown) => renderToStaticMarkup(React.createElement(SA.SkinArtCtx.Provider, { value: skin }, el as never));
  const lit = { lit: true, arches: 4 };
  const unlit = { lit: false, arches: 3 };
  // The terrace band is Home's (the summary page). List pages head with the one-line list head, so the list starts on
  // the first screen (layout audit 2026-12-07): no terrace there, brand on or off.
  const onB = bandOf(true, React.createElement(P3.SummaryBand, { title: "Crystal Ball", lede: "A line.", terrace: lit }));
  const onW = bandOf(true, React.createElement(P3.SummaryBand, { title: "Your pipeline.", lede: "A line.", terrace: unlit }));
  const offB = bandOf(false, React.createElement(P3.SummaryBand, { title: "Crystal Ball", lede: "A line.", terrace: lit }));
  const offW = bandOf(false, React.createElement(P3.SummaryBand, { title: "Your pipeline.", lede: "A line.", terrace: unlit }));
  const listHeads = bandOf(true, React.createElement(P3.Band, { title: "Crystal Ball", lede: "A line.", terrace: lit })) + bandOf(true, React.createElement(WP.Band, { title: "Pipeline", sub: "A line.", terrace: unlit }));
  check("terraces: never on a list page's head (one line, the list starts on the first screen)", !/m-terrace/.test(listHeads) && (listHeads.match(/class="lt-title"/g) ?? []).length === 2, listHeads.slice(0, 300));
  check("terraces: the band renders in both page headers with the brand on, aria-hidden, inline SVG only", /<span class="m-terrace" aria-hidden="true"/.test(onB) && /<span class="m-terrace" aria-hidden="true"/.test(onW) && /<svg class="m-terrace-arches"/.test(onB) && !/<img|<image|url\(|\.png|\.webp|<animate|<text/.test(onB + onW));
  check("terraces: no switch, the band draws wherever a page asks for it", /<span class="m-terrace" aria-hidden="true"/.test(offB) && /<span class="m-terrace" aria-hidden="true"/.test(offW) && /<h1 class="m-display m-h1">Crystal Ball<\/h1>/.test(offB));
  const gold = (h: string) => (h.match(/#f8d584/gi) ?? []).length;
  check("terraces: lit means exactly one door in gold-light, unlit none; 4 arches and 3 as asked", gold(onB) === 1 && gold(onW) === 0 && (onB.match(/class="m-terrace-arch( lit)?"/g) ?? []).length === 4 && (onW.match(/class="m-terrace-arch"/g) ?? []).length === 3 && /m-terrace-arch lit/.test(onB) && !/ lit"/.test(onW));
  check("terraces: the brand's colours only (the quiet band, line, paper, gold-light), flat planes, no outlines or gradients", [onB, onW].every((h) => (h.match(/#[0-9a-f]{6}/gi) ?? []).every((x) => ["#ecefed", "#dde2df", "#fbf9f4", "#f8d584"].includes(x.toLowerCase()))) && !/Gradient|stroke="#0b1d18"/.test(onB + onW) && TR.T_BAND === "#ecefed" && TR.T_GOLD_LIGHT === "#f8d584");
  // Where: the four pages, lit by the rule (Home while it shows companies, Crystal Ball while it has signals).
  // Changed (the daily loop, owner Dec 21, 2026): the loop has no banner. The first screens keep the terrace, its door closed.
  check("terraces: Home's first screens keep the header's terrace, unlit; the loop leads with its headline", /<SummaryBand art="titleHome"[^\n]*terrace=\{\{ lit: false, arches: 3 \}\}/.test(read("app/post/ui3/Home.tsx")) && /<h1 className="dl-h1" data-day-head>/.test(read("app/post/ui3/HomeLoop.tsx")));
  check("terraces: Crystal Ball's header, lit while there are signals", /terrace=\{\{ lit: rows\.length > 0, arches: 4 \}\}/.test(cb));
  const warmSrc = read("app/post/ui3/Warm.tsx");
  check("terraces: Warm Paths heads with the list head (no terrace)", /<Band title="Warm Paths"/.test(warmSrc) && !/terrace=\{TERRACE\}/.test(warmSrc));
  check("terraces: Pipeline's header in every state, never lit", /const TERRACE = \{ lit: false, arches: 3 \};/.test(pp) && (pp.match(/cls="pl-band" terrace=\{TERRACE\}/g) ?? []).length === 3);
  const others = ["app/post/ui3/Targets.tsx", "app/post/ui3/Network.tsx", "app/post/ui3/Lookalikes.tsx", "app/post/ui3/work/community/CommunityPage.tsx", "app/post/ui3/work/community/FractionalsView.tsx", "app/post/ui3/work/community/ReferralsView.tsx", "app/post/ui3/work/proposals/ProposalsHome.tsx", "app/post/ui3/work/contracts/ContractsPage.tsx", "app/post/ui3/work/evidence/EvidencePage.tsx"];
  check("terraces: only those four pages (no band on the other headers)", others.every((f) => !/terrace=/.test(read(f))));
  check("terraces: shown only with no ?art (any ?art hides it), hidden otherwise; the page ground paper under the quiet band", skcss.includes('.ui3[data-skin="merlin"] .m-terrace, .ui3[data-skin="merlin"] .u3p .wp-g-door, .ui3[data-skin="merlin"] .w3 .pl3-first-art { display: none; }') && skcss.includes(`${terr} .m-terrace { display: block;`) && skcss.includes(`html:not([data-art]) :is(:root .ui3.ui3[data-skin="merlin"], :root .ui3[data-skin="merlin"] .ui3.ui3) { --m-bg: #fbf9f4; --m-bg-2: #f5f7f6; }`) && /\.m-terrace::before \{[^}]*background: #ecefed;/.test(skcss));
  check("terraces: the top bar stands on the band too (desktop)", skcss.includes(`${terr}:has(.m-terrace) .m-top { z-index: 2; background: #ecefed; }`));
  check("terraces: the words keep clear of the arches; on phones the band grows and the arches sit below the words; no sideways scroll", skcss.includes(`${terr} .m-terraced > :not(.m-terrace) { position: relative; z-index: 1; max-width: min(720px, calc(100% - var(--t-w) - 62px)); }`) && /@media \(max-width: 760px\) \{[^@]*\.m-band > \.m-terraced \{ gap: 6px; padding-bottom: 56px; \}[^@]*\.m-terraced > :not\(\.m-terrace\) \{ max-width: 100%; \}[^@]*\.m-terrace-arches \{ right: -16px; width: calc\(var\(--t-w\) \* 40 \/ 96\); height: 40px; \}/.test(skcss) && skcss.includes(`${terr} .tp-main-page.u3p:has(.m-terrace) { overflow-x: clip; }`));
  // Owner, 2026-12-11: Warm Paths' empty state draws Merlin's crystal ball (app/post/ball.tsx) where the terraces' door was.
  const steps = renderToStaticMarkup(React.createElement(TR.TerraceSteps));
  check("the empty states: Warm Paths' crystal ball, Pipeline's small steps (never lit); aria-hidden", gold(steps) === 0 && /aria-hidden="true"/.test(steps) && /<BallArt size=\{160\} \/>/.test(warmSrc) && !/TerraceDoor/.test(warmSrc) && /className="wp-g-door wp-g-ball" aria-hidden="true"/.test(warmSrc) && /<TerraceSteps \/>/.test(pp) && /<span className="pl3-first-art" aria-hidden="true">/.test(pp) && skcss.includes(`${terr} .u3p .wp-g-door { display: block;`) && /pl3-first-art \{ display: block;/.test(skcss));
  check("terraces: empty-state art under 220px tall (Figma principles), no motion", skcss.includes(`${terr} .u3p .wp-g-door.wp-g-ball { width: 160px; }`) && /viewBox="0 0 96 64"/.test(steps) && !/@keyframes|animation/.test(skcss.slice(skcss.indexOf("03 · Terraces in daylight"))));
  // Getting started's step 3 on Home (both looks): "Map your warm paths", straight to the contact import.
  // The old six-step list is gone (2026-12-21): Getting started is the Day 1 journey (app/post/journey.ts).
  const JY = await import("../app/post/journey");
  const six = JY.journeyCard(JY.journeySteps({ started: { note: false, network: false }, added: 0, invited: 0 } as never));
  const tpSrc = read("app/post/TradingPost.tsx");
  // Changed 2026-12-04 (owner): any prompt to bring in who the member knows is "Connect your network".
  check("Getting started: the button says \"Connect your network\" (not \"Bring them in\")", six.steps.find((x) => x.key === "network")?.go === "Connect your network" && !/Bring them in/.test(read("app/post/getStarted.ts") + read("app/post/journey.ts")));
  // Changed 2026-12-04 (owner): the journey's one network step ("Connect your network") opens the picker of where it is in the new design.
  check("Getting started: in the new design it opens the contact import (Settings / Connections, at Google or the LinkedIn file)", /if \(k === "network"\) \{[^}]*if \(ui3\) return openSettings\(openShellPage, "conn", me\.started\?\.networkOff \? "linkedin" : "google"\);/.test(tpSrc) && /<JourneyPanel \/>/.test(read("app/post/ui3/Home.tsx")) && /<JourneyPanel all why=/.test(read("app/post/ui3/Journey.tsx")) && /<PathRow empty=/.test(read("app/post/ui3/Home.tsx")) && /if \(k === "network"\) return ui3 \? setNetworkOpen\(true\) : openSettings\(openShellPage, "conn", me\.started\?\.networkOff \? "linkedin" : "google"\);/.test(tpSrc));
  check("the work pages load with the same loader", /export const Skel = [^\n]*<Wait /.test(read("app/post/ui3/work/parts.tsx")));

  /* ---------- 10. email headers degrade cleanly (with the switch off too) ---------- */
  const EM = await import("../lib/emailArt");
  const shell = EM.mailShell({ title: "t", preheader: "p", body: "<p>b</p>", footer: ["f"], link: "https://post.example.com/x", art: "plan" });
  const eimgs = shell.match(/<img [^>]*>/g) ?? [];
  check("email: the wordmark is live text, no logo image", />merlin<\/span>/.test(shell) && !/merlin@2x/.test(shell));
  // owner 2026-12-08: with images blocked the picture header was a big empty dark block.
  check("email: the header is a compact evergreen bar in text, with no strip behind it and the 24 pixel mark as its only picture", /class="cb-gut cb-bar"/.test(shell) && (shell.match(/url\(/g) ?? []).length === 1 && /class="cb-mark" width="24" height="24"[^>]*url\('https:\/\/post\.example\.com\/email\/brand\/mark@2x\.png/.test(shell) && !/\/email\/header\//.test(shell) && !/ background="|background-image:url\(/.test(shell) && !eimgs.length);
  check("email: every <img> has alt, width and height", eimgs.every((x) => / alt="[^"]*"/.test(x) && / width="\d+"/.test(x) && / height="\d+"/.test(x)), eimgs);

  /* ---------- 8. the live benchmark (aggregates only) ---------- */
  const T = await import("../lib/table");
  const stat = (n: number, median?: number, p25?: number, p75?: number) => ({ n, min: 5, indexed: false, ...(median != null ? { median } : {}), ...(p25 != null ? { p25, p75 } : {}) });
  const row = (fn: string, revenue: string, m: ReturnType<typeof stat>, h: ReturnType<typeof stat>) => ({ function: fn, revenue, indexed: false, monthly: m, hourly: h });
  const B = { minN: 5, rangeN: 10, total: 99, rows: [
    row("Sales", "All", stat(76, 7600, 3875, 12125), stat(79, 207)),
    row("Sales", "$5M–$20M", stat(19, 8000, 4000, 12000), stat(3)),
    row("Marketing", "All", stat(19, 9000, 6000, 12000), stat(19, 180)),
    row("Finance", "All", stat(40, 9000), stat(4)),
  ] };
  const pb = T.publicBenchFrom(B as never, "2026-11-15T00:00:00.000Z");
  check("the function with the most contributors and a band is shown", pb?.function === "Sales" && pb.n === 76);
  check("rounded to the nearest $500 a month and $5 an hour", pb?.p25 === 4000 && pb?.median === 7500 && pb?.p75 === 12000 && pb?.hourly?.median === 205, pb);
  check("a cohort under the floor never shows (Marketing 19, Finance with no band)", T.publicBenchFrom({ ...B, rows: B.rows.filter((r) => r.function !== "Sales") } as never, "2026-11-15T00:00:00.000Z") === null);
  check("the floor is at least 20 operators", T.PUBLIC_BENCH_MIN >= 20 && pb?.min === T.PUBLIC_BENCH_MIN);
  check("the band nearest to showing says how many it has so far", pb?.nextBand?.revenue === "$5M–$20M" && pb.nextBand.n === 19);
  const keys = (o: unknown): string[] => (o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => [k, ...keys(v)]) : []);
  check("only aggregates leave: no member, company, name, email or single rate", pb !== null && keys(pb).every((k) => ["function", "pricing", "n", "p25", "median", "p75", "hourly", "nextBand", "revenue", "min", "at"].includes(k)), keys(pb));
  // On the made-up seed: the public figure is the in-app one (same benchmarks, no viewer), rounded.
  const live = await T.publicBenchmark();
  const app = await T.benchmarksNow();
  const appRow = live ? app.rows.find((r) => r.function === live.function && r.revenue === "All") : null;
  check("the live figure equals the in-app benchmark, rounded to $500 (or none when no cohort reaches the floor)", live === null ? app.rows.every((r) => r.revenue !== "All" || r.monthly.p25 == null || r.monthly.n < T.PUBLIC_BENCH_MIN) : !!appRow && live.median === Math.round(appRow.monthly.median! / 500) * 500 && live.n === appRow.monthly.n, { live, appRow });
  // Rendered as story.html's block.
  win("/");
  showPlans({ closeHidden: true, soon: [] });
  const bh = text(renderToStaticMarkup(React.createElement(SkinLanding, { view: view({ bench: pb }), onSignedIn: () => {} })));
  delete (globalThis as Record<string, unknown>).window;
  delete (globalThis as Record<string, unknown>).localStorage;
  check("the live benchmark block reads as built, with one short line under it (owner, 2026-12-02)", bh.includes("Live benchmark") && bh.includes("Shared by members, November 2026") && bh.includes("Fractional sales leader") && bh.includes("Based on 76 fractionals") && bh.includes("Median $7,500") && bh.includes("$4,000") && bh.includes("$12,000") && bh.includes(SkinLandingMod.BENCH_LINE), bh.slice(bh.indexOf("Live benchmark"), bh.indexOf("Live benchmark") + 700));
  const benchWin = bh.slice(bh.indexOf("Live benchmark"), bh.indexOf("Live benchmark") + 700);
  check("the benchmark says the middle half and the median in plain words, from the data (audit M20), never Cohort, Low or High", benchWin.includes(`Middle half: $${pb!.p25.toLocaleString("en-US")} to $${pb!.p75.toLocaleString("en-US")}. Half charge $${pb!.median.toLocaleString("en-US")} a month or more.`) && !/Cohort|operators|From the exchange|Low \$|High \$/.test(benchWin), benchWin);
  check("no paragraphs under the benchmark: the line is about three words, no middle-half sentence, no foot", SkinLandingMod.BENCH_LINE.split(/\s+/).length <= 4 && SkinLandingMod.COUNTS_LINE.split(/\s+/).length <= 4 && !bh.includes("The middle half of") && !bh.includes("Ranges by client size") && !bh.includes("Hourly, the median"), bh.slice(bh.indexOf("Live benchmark"), bh.indexOf("Live benchmark") + 700));
  const flatB = { ...pb!, function: "Finance", p25: 12000, median: 12000, p75: 12000, hourly: null, nextBand: null };
  const fh = renderToStaticMarkup(React.createElement(BenchFig, { b: flatB }));
  check("no spread: no band and no \"$X to $X\", the median alone", !/mk-bench-band/.test(fh) && !/\$12,000 to \$12,000/.test(text(fh)) && text(fh).includes("Median $12,000") && !text(fh).includes("Most fractional"), text(fh));
  const pref = T.publicBenchFrom({ ...B, rows: [row("Ops", "All", stat(90, 9000, 9000, 9000), stat(1)), ...B.rows] } as never, "2026-11-15T00:00:00.000Z");
  check("a cohort with a spread is preferred over a bigger one with none", pref?.function === "Sales");
  const nb = text(renderToStaticMarkup(React.createElement(SkinLanding, { view: view({}), onSignedIn: () => {} })));
  check("no benchmark when no function reaches the floor (how membership works shows instead)", !nb.includes("Live benchmark") && nb.includes("functions covered") && !nb.includes("companies on file"));
  showPlans({ closeHidden: false, soon: [] });
  const routeSrc = read("app/api/table/route.ts");
  check("the signed-out view always carries the benchmark (no switch)", /\.\.\.\(await publicBenchLive\(\)\)/.test(routeSrc) && !/skinMode/.test(routeSrc));
}

/** In the page: the contrast of an element's text against the first opaque ground behind it (WCAG 2). */
const CONTRAST_FN = String.raw`(el) => {
  const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  let bg = null;
  for (let n = el; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length === 3 || (c.length === 4 && c[3] > 0.5)) { bg = c; break; } }
  bg = bg || [255, 255, 255];
  const fg = rgb(getComputedStyle(el).color);
  const a = lum(fg), b = lum(bg);
  return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
}`;

/**
 * The launch audit's fixes, in a browser against the RN_SKIN=1 server (2026-12-02): the plans' buttons
 * readable, the dark card's focus ring lime, the sign-in dialog's links readable, the paste box taking
 * the emailed link (and a bare code only with the email), and, with SKIN_TOKEN (a member's token on the
 * server's seed, the server on RN_UI3=on), pasting their link signs in and the dark sidebar's focus ring is lime.
 * Email is switched on for the page alone (the signed-out view is answered with email: true), and the
 * email and code answers are made up here; the pasted link goes to the real server.
 */
async function launchChecks(br: any) {
  const LIME = "rgb(201, 242, 77)";
  const ctx = await br.newContext({ viewport: { width: 1280, height: 800 } });
  const pg = await ctx.newPage();
  const sent: Record<string, unknown>[] = [];
  const realLink = !!process.env.SKIN_TOKEN;
  await pg.route(
    (u: URL) => u.pathname === "/api/table",
    async (route: any) => {
      const req = route.request();
      if (req.method() === "GET") {
        const r = await route.fetch();
        const j = await r.json();
        return route.fulfill({ response: r, json: j.me ? j : { ...j, email: true } });
      }
      const body = JSON.parse(req.postData() || "{}");
      sent.push(body);
      if (body.emailLink) return route.fulfill({ json: { ok: true, sent: true, message: "If that email is on Merlin, a link is on its way." } });
      if (body.signInCode) return route.fulfill({ status: 401, json: { error: "That code didn't work. Check the 6 digits, or open the link in the email instead." } });
      if (body.signIn && !realLink) return route.fulfill({ json: { ok: true } });
      return route.continue();
    },
  );
  await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const contrast = (sel: string) => pg.$eval(sel, new Function(`return (${CONTRAST_FN}).apply(null, arguments)`) as never) as Promise<number>;
  // The plans' buttons.
  await pg.locator("#plans").scrollIntoViewIfNeeded();
  for (const plan of ["free", "pro", "close"]) {
    const n = await pg.locator(`[data-plan-cta="${plan}"]`).count();
    if (!n) continue;
    const c = await contrast(`[data-plan-cta="${plan}"]`);
    check(`browser: the ${plan} card's button is readable (contrast ${c}:1, at least 4.5)`, c >= 4.5, c);
  }
  // Keyboard focus on the dark card: Tab from the card before it.
  const best = await pg.$$eval(".mk-plan-best [data-plan-cta]", (els: Element[]) => els.map((e) => e.getAttribute("data-plan-cta")));
  const before = await pg.$$eval("[data-plan-cta]", (els: Element[]) => els.map((e) => e.getAttribute("data-plan-cta")));
  const prev = before[before.indexOf(best[0]!) - 1];
  await pg.focus(`[data-plan-cta="${prev}"]`);
  await pg.keyboard.press("Tab");
  const ring = await pg.evaluate(() => { const a = document.activeElement as HTMLElement; const cs = getComputedStyle(a); return { cta: a.getAttribute("data-plan-cta"), color: cs.outlineColor, style: cs.outlineStyle }; });
  check("browser: Tab onto the dark best card's button shows the lime ring", ring.cta === best[0] && ring.color === LIME && ring.style === "solid", ring);
  // The sign-in dialog, email on.
  await pg.click(".mk-nav-signin");
  await pg.waitForSelector(".lp-dialog");
  check("browser: the email box's placeholder is you@yourfirm.com", (await pg.getAttribute(".lp-dialog input[type=email]", "placeholder")) === "you@yourfirm.com");
  const toggle = await contrast(".lp-paste-toggle");
  check(`browser: Paste the link from your email is readable (${toggle}:1)`, toggle >= 4.5 && (await pg.textContent(".lp-paste-toggle"))?.trim() === "Paste the link from your email", toggle);
  const joinC = await contrast(".lp-dialog-foot .lp-linkbtn");
  check(`browser: Join and get 25 credits is readable (${joinC}:1)`, joinC >= 4.5 && /Join and get 25 credits/.test((await pg.textContent(".lp-dialog-foot .lp-linkbtn")) ?? ""), joinC);
  // A bare code in the paste box with no email: it says where codes go, and nothing is sent.
  await pg.click(".lp-paste-toggle");
  const pasteSel = ".lp-dialog form:last-of-type input";
  await pg.fill(pasteSel, "123456");
  const nBefore = sent.length;
  await pg.press(pasteSel, "Enter");
  await pg.waitForSelector(".lp-field-err");
  check("browser: a bare code with no email says Codes go in the box under your email", (await pg.textContent(".lp-field-err"))?.trim() === "Codes go in the box under your email. Type your email first." && sent.length === nBefore, sent.slice(nBefore));
  // The email link asked for: the green note, Use a different email readable, then gone once the code fails.
  await pg.fill(pasteSel, "");
  await pg.fill(".lp-dialog input[type=email]", "qa-person@example.com");
  await pg.click(".lp-dialog form button[type=submit]");
  await pg.waitForSelector(".lp-dialog-ok");
  check("browser: the green on-its-way note shows once the link is asked for", (await pg.locator(".lp-dialog-ok").count()) === 1);
  const diff = pg.locator(".lp-linkbtn", { hasText: "Use a different email" });
  const diffC = await diff.evaluate(new Function(`return (${CONTRAST_FN}).apply(null, arguments)`) as never);
  check(`browser: Use a different email is readable (${diffC}:1)`, (diffC as number) >= 4.5, diffC);
  await pg.fill(".lp-code-input", "000000");
  await pg.press(".lp-code-input", "Enter");
  await pg.waitForSelector('.lp-code-input[aria-invalid="true"]');
  check("browser: once the code fails, the green on-its-way note is gone", (await pg.locator(".lp-dialog-ok").count()) === 0);
  // The same code pasted with the email known (the paste box is still open): it goes with the email.
  const n2 = sent.length;
  await pg.fill(pasteSel, " 123 456 ");
  await pg.press(pasteSel, "Enter");
  await new Promise((r) => setTimeout(r, 400));
  const withMail = sent.slice(n2).find((b) => b.signInCode) as { signInCode?: { email: string; code: string } } | undefined;
  check("browser: a code pasted once the email is known is sent with it", withMail?.signInCode?.email === "qa-person@example.com" && withMail.signInCode.code === "123456" && !sent.slice(n2).some((b) => b.signIn), sent.slice(n2));
  await ctx.close();

  // Pasting the link from the email signs in (the real server, with SKIN_TOKEN), then the dark sidebar's focus ring.
  const c2 = await br.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await c2.newPage();
  const sent2: Record<string, unknown>[] = [];
  await p2.route(
    (u: URL) => u.pathname === "/api/table",
    async (route: any) => {
      const req = route.request();
      if (req.method() === "GET") {
        const r = await route.fetch();
        const j = await r.json();
        return route.fulfill({ response: r, json: j.me ? j : { ...j, email: true } });
      }
      const body = JSON.parse(req.postData() || "{}");
      sent2.push(body);
      if (body.signIn && !realLink) return route.fulfill({ json: { ok: true } });
      return route.continue();
    },
  );
  await p2.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await p2.click(".mk-nav-signin");
  await p2.click(".lp-paste-toggle");
  const link = `${BASE}/?k=${process.env.SKIN_TOKEN ?? "oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}`;
  await p2.fill(pasteSel, link);
  await p2.press(pasteSel, "Enter");
  await new Promise((r) => setTimeout(r, 1500));
  check("browser: the pasted link is sent as the link", sent2.some((b) => b.signIn === link), sent2);
  if (realLink) {
    const cookies = await c2.cookies();
    check("browser: pasting the member's link signs them in", cookies.some((c: { name: string }) => c.name === "rn_table"), cookies.map((c: { name: string }) => c.name));
    await p2.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const nav = await p2.waitForSelector(".m-nav", { timeout: 20000 }).then(() => true, () => false);
    check("browser: signed in, the app's dark sidebar is there (RN_UI3=on)", nav);
    if (nav) {
      const n = await p2.$$eval(".m-nav a[href], .m-nav button:not([disabled]), .m-nav [tabindex]:not([tabindex='-1'])", (els: Element[]) => els.length);
      await p2.evaluate(() => (document.querySelector(".m-nav a[href], .m-nav button") as HTMLElement).focus());
      await p2.keyboard.press("Shift+Tab");
      const rings: { cls: string; color: string; style: string; bg: string }[] = [];
      for (let k = 0; k < n + 2; k++) {
        await p2.keyboard.press("Tab");
        const r = await p2.evaluate(() => {
          const a = document.activeElement as HTMLElement;
          if (!a.closest(".m-nav")) return null;
          const cs = getComputedStyle(a);
          return { cls: `${a.tagName.toLowerCase()}.${a.className}`.slice(0, 60), color: cs.outlineColor, style: cs.outlineStyle, bg: getComputedStyle(document.querySelector(".m-nav")!).backgroundColor };
        });
        if (r) rings.push(r);
      }
      const bad = rings.filter((r) => r.color !== LIME || r.style !== "solid");
      check(`browser: every focusable thing in the dark sidebar shows the lime ring (${rings.length} checked)`, rings.length >= 5 && !bad.length, bad.length ? bad : rings.length);
    }
  } else console.log("SKIP pasting a real link and the sidebar's ring: no SKIN_TOKEN");
  await c2.close();
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL threw: ${(e as Error)?.stack ?? e}`);
  })
  .then(async () => {
    if (BASE) {
      // Against a running server (scripts/test-all.sh): no brand cookie, no switch in the signed-out view, the brand on <html>.
      globalThis.fetch = realFetch;
      try {
        const page = await fetch(`${BASE}/`, { redirect: "manual" });
        check("server: the page sets no brand cookie (there is no switch)", !/rn_skin=1/.test(page.headers.get("set-cookie") ?? ""), page.headers.get("set-cookie"));
        const beta = await fetch(`${BASE}/beta`, { redirect: "manual" });
        check("server: the beta link answers, with no brand cookie either", beta.status === 200 && !/rn_skin=1/.test(beta.headers.get("set-cookie") ?? ""));
        const v = (await (await fetch(`${BASE}/api/table`)).json()) as { live?: { skin?: boolean } };
        check("server: the signed-out view carries no switch", v.live !== undefined && !("skin" in (v.live ?? {})), v.live);
        // Phase 2: the page's HTML itself carries the landing page's words (view-source, crawlers, link previews).
        {
          const html = await (await fetch(`${BASE}/`)).text();
          const words = text(html);
          check("server: the page's <html> carries the brand from the first byte", /<html lang="en" data-skin="merlin" data-brand="merlin"/.test(html), html.slice(0, 200));
          const want = ["The fractional world. Connected.", "Know who is likely to hire", "See who is about to hire.", "Know what the seat pays before you price it.", "Start free and upgrade when it pays for itself.", "What members ask first.", "Find your way in.", "Merlin by Revenue Nomad", "Remove my name"];
          check("server: the HTML has the hero, the chapters, rates, plans, questions and footer", want.every((w) => words.includes(w)), want.filter((w) => !words.includes(w)));
          check("server: the plans' cards are in the HTML", /data-plan="free"/.test(html) && /data-plan="pro"/.test(html));
          check("server: no loading frame where the landing page is", !/class="sk sk-lp"/.test(html) && /id="plans"/.test(html) && /id="faq"/.test(html));
          const beta = await (await fetch(`${BASE}/beta`)).text();
          check("server: /beta's HTML has the beta panel", /data-beta/.test(beta));
          const member = await (await fetch(`${BASE}/`, { headers: { cookie: "rn_table=made-up-cookie" } })).text();
          check("server: a browser with a sign-in cookie gets the app's frame, never the landing page", !/id="plans"/.test(member) && /class="sk-rail"/.test(member));
          const link = await (await fetch(`${BASE}/?k=made-up-link`)).text();
          check("server: a sign-in link keeps the loading frame (it signs in first)", !/id="plans"/.test(link));
        }
        // In a browser, when Playwright is installed (globally or here): the story runs once, desktop and phone.
        let pw: { chromium: { launch: () => Promise<any> } } | null = null;
        try {
          const { createRequire } = await import("node:module");
          const { execSync } = await import("node:child_process");
          const req = createRequire(import.meta.url);
          try {
            pw = req("playwright");
          } catch {
            pw = req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
          }
        } catch {
          pw = null;
        }
        if (!pw) console.log("SKIP the story in a browser: Playwright is not installed");
        else {
          const br = await pw.chromium.launch();
          for (const [tag, vp] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]] as const) {
            const ctx = await br.newContext({ viewport: vp });
            const pg = await ctx.newPage();
            const errs: string[] = [];
            pg.on("pageerror", (e: Error) => errs.push(String(e)));
            // The server's HTML and the first render in the browser are the same page (no hydration mismatch).
            pg.on("console", (m: { type: () => string; text: () => string }) => {
              if (m.type() === "error" && /hydrat|did not match/i.test(m.text())) errs.push(m.text().slice(0, 200));
            });
            await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
            const ok = await pg.waitForFunction(() => !!(window as unknown as { __story?: unknown }).__story, null, { timeout: 20000 }).then(() => true, () => false);
            const info = await pg.evaluate(() => ({ stage: document.querySelectorAll('script[src^="/brand/skin/stage3d.js"]').length, anime: document.querySelectorAll('script[src="/vendor/anime-4.5.0.min.js"]').length, chapters: document.querySelectorAll(".story-pin .chapter").length, stacked: !!(window as unknown as { __story?: { stacked?: boolean } }).__story?.stacked, arts: document.querySelectorAll(".chapter .art canvas").length }));
            check(`browser ${tag}: window.__story is set, the scripts loaded once, seven chapters`, ok && info.stage === 1 && info.anime === 1 && info.chapters === 7, info);
            check(`browser ${tag}: ${tag === "phone" ? "stacked, a drawing per chapter" : "the pinned stage"}`, tag === "phone" ? info.stacked && info.arts === 7 : !info.stacked, info);
            if (tag === "desktop") {
              // Owner, 2026-12-02: the rings turn on a clock while they are apart, scrolled to and then left still.
              const geo = await pg.evaluate(() => { const r = document.querySelector(".story-wrap")!.getBoundingClientRect(); return { top: r.top + scrollY, span: r.height - innerHeight }; });
              const at = async (t: number) => { await pg.evaluate((y: number) => scrollTo(0, y), geo.top + geo.span * (t / 6999)); await new Promise((r) => setTimeout(r, 1300)); };
              await at(300);
              const r0 = await pg.evaluate(() => (window as any).__story.rings());
              await new Promise((r) => setTimeout(r, 1000));
              const r1 = await pg.evaluate(() => (window as any).__story.rings());
              check("browser desktop: the rings keep turning with no scroll (every ring moved in a second)", r0.every((a: number, i: number) => Math.abs(a - r1[i]) > 0.05), { r0, r1 });
              // The note types in line by line: mid-way, the first line is in and the last not yet.
              await at(3620);
              // The story draws frame by frame to where the scroll is, so a slow machine gets there later: waited for, then read as it stands.
              const lines = () => pg.evaluate(() => [...document.querySelectorAll(".card-note p span")].map((e) => +getComputedStyle(e).opacity));
              let spans = await lines();
              for (let i = 0; i < 100 && !(spans[0] > 0.5); i++) (await new Promise((r) => setTimeout(r, 100)), (spans = await lines()));
              check("browser desktop: the drafted note's lines come in one after another", spans[0] > 0.5 && spans[spans.length - 1] < 0.05, spans);
              await at(4560);
              const lis = await pg.evaluate(() => [...document.querySelectorAll(".card-wf li")].map((e) => +getComputedStyle(e).opacity));
              check("browser desktop: the workflow's steps light up in turn", lis[0] < 0.9 && lis[2] <= 0.25, lis);
              await at(1300);
              const back = await pg.evaluate(() => [...document.querySelectorAll(".card-note p span")].map((e) => +getComputedStyle(e).opacity));
              check("browser desktop: scrolled back up, the note's lines are out again", back.every((o) => o < 0.05), back);
            }
            if (tag === "desktop") {
              // Phase 2: a card left part way through its fade when the scroll stops is opaque in its chapter.
              const geo2 = await pg.evaluate(() => { const r = document.querySelector(".story-wrap")!.getBoundingClientRect(); return { top: r.top + scrollY, span: r.height - innerHeight }; });
              await pg.evaluate((y: number) => scrollTo(0, y), geo2.top + geo2.span * (4500 / 6999));
              await new Promise((r) => setTimeout(r, 2200));
              const wfo = await pg.evaluate(() => +getComputedStyle(document.querySelector(".card-wf")!).opacity);
              check("browser desktop: settled mid-fade in Workflows, its card is opaque (no rings through its words)", wfo === 1, wfo);
              const sr = await pg.evaluate(() => [...document.querySelectorAll(".chapter .sr")].map((e) => e.textContent ?? ""));
              check("browser desktop: the cards' screen-reader text has spaces between words and no doubled stops", sr.length === 3 && sr.some((t) => t.includes("When A company")) && sr.every((t) => !/[.?!]\.|\.\.|[a-z][A-Z][a-z]/.test(t.replace(/\$[\d,]+/g, ""))), sr);
            }
            check(`browser ${tag}: no page errors`, errs.length === 0, errs);
            await ctx.close();
          }
          // Phase 2: a link to a part of the page lands on it, on a phone and a desktop.
          for (const [tag, vp, hash] of [["phone", { width: 390, height: 844 }, "plans"], ["desktop", { width: 1440, height: 900 }, "plans"], ["phone", { width: 390, height: 844 }, "faq"]] as const) {
            const ctx = await br.newContext({ viewport: vp });
            const pg = await ctx.newPage();
            await pg.goto(`${BASE}/#${hash}`, { waitUntil: "networkidle" });
            await pg.waitForFunction(() => !!(window as unknown as { __story?: unknown }).__story, null, { timeout: 20000 }).catch(() => null);
            await new Promise((r) => setTimeout(r, 1500));
            const top = await pg.evaluate((h: string) => Math.round(document.getElementById(h)!.getBoundingClientRect().top), hash);
            check(`browser ${tag}: /#${hash} lands on ${hash} (its top within the first screen)`, top >= 0 && top < 200, top);
            await ctx.close();
          }
          await launchChecks(br);
          await br.close();
        }
      } catch (e) {
        check("server reachable", false, String(e));
      }
    }
    if (keepSkin !== undefined) process.env.RN_SKIN = keepSkin;
    rmSync(dir, { recursive: true, force: true });
    console.log(`skin: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
