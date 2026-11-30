/**
 * Checks of the "A familiar way in" brand behind RN_SKIN (lib/skin.ts, app/landing/skin, app/post/ui3/skin.css):
 *
 *   npx tsx scripts/test-skin.mts                       in process (exits 1 on any failure)
 *   BASE=http://localhost:PORT npx tsx scripts/test-skin.mts   also against a server started with RN_SKIN=1
 *
 *  1. The switch: unset (and anything not 1/on/true/yes/optin) is off; optin reaches admins only.
 *  2. Off changes nothing: Me and the signed-out view carry nothing of it, middleware sets no cookie
 *     (and drops a stale one), Root draws today's Landing, the new design's root gets no data-skin.
 *  3. On: Me.skin for everyone, View.live.skin signed out, the cookie set, Root draws SkinLanding.
 *  4. The new landing page renders with both join forms, the sign-in dialog's trigger, the beta link's
 *     panel and beta prices (only through the beta link), pricing as the rules say (14-day trial; Pro only
 *     while Close is hidden; monthly first; Close and its price while it is shown), the questions,
 *     Works with, real counts only from the view, and no proposal chapter while Proposals is "Coming soon".
 *  5. Tokens and fonts: the brand's palette, Plus Jakarta Sans, Young Serif and Geist Mono, every rule of
 *     the app's skin.css under data-skin="merlin" and every rule of the landing's under .mk.
 *  6. The copy: no em dashes, no AI words, LinkedIn never named, no percentage but the beta's (from the rules).
 *
 * No private data and no network: a made-up seed in a temporary folder, fetch replaced. Every person is made up.
 */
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

  /* ---------- 1. the switch ---------- */
  check("RN_SKIN unset: off", sk.skinMode() === "off");
  for (const v of ["", "0", "off", "no", "maybe"]) {
    process.env.RN_SKIN = v;
    check(`RN_SKIN=${JSON.stringify(v)}: off`, sk.skinMode() === "off");
  }
  for (const v of ["1", "on", " TRUE ", "yes"]) {
    process.env.RN_SKIN = v;
    check(`RN_SKIN=${JSON.stringify(v)}: on`, sk.skinMode() === "on");
  }
  process.env.RN_SKIN = "optin";
  check("RN_SKIN=optin", sk.skinMode() === "optin");
  check("optin: an admin", sk.skinFor("admin-skin@example.com") === true);
  check("optin: not a member", sk.skinFor("mo.skin@example.com") === false && sk.skinFor(null) === false);
  check("on: everyone", sk.skinFor("mo.skin@example.com", "on") && sk.skinFor(null, "on"));
  check("off: nobody, an admin included", !sk.skinFor("admin-skin@example.com", "off"));
  delete process.env.RN_SKIN;

  /* ---------- 2 and 3. through the server and the middleware ---------- */
  const mw = (url: string, cookie?: string) => {
    const req = new NextRequest(url, { headers: cookie ? { cookie } : {} });
    const res = middleware(req);
    return res.headers.get("set-cookie") ?? "";
  };
  {
    const a = await t.buildView("tok-adm-skin");
    const m = await t.buildView("tok-mem-skin");
    check("off: Me carries nothing of it (an admin either)", a.me!.skin === undefined && m.me!.skin === undefined);
    check("off: no cookie for the page", !/rn_skin/.test(mw("http://localhost/")));
    check("off: ?skin=1 sets nothing", !/rn_skin=1/.test(mw("http://localhost/?skin=1")));
    check("off: a stale cookie is dropped", /rn_skin=;/.test(mw("http://localhost/", "rn_skin=1")));
    check("off: the sign-in cookie's rule is as before", /rn_in=1/.test(mw("http://localhost/", "rn_table=x")) && !/rn_in/.test(mw("http://localhost/")));
  }
  process.env.RN_SKIN = "optin";
  {
    const a = await t.buildView("tok-adm-skin");
    const m = await t.buildView("tok-mem-skin");
    check("optin: the admin has it", a.me!.skin === true);
    check("optin: a member does not", m.me!.skin === undefined);
    check("optin: visitors get no cookie by default", !/rn_skin=1/.test(mw("http://localhost/")));
    check("optin: /?skin=1 previews it, kept in a cookie", /rn_skin=1/.test(mw("http://localhost/?skin=1")));
    check("optin: the kept preview is not set again", mw("http://localhost/", "rn_skin=1") === "" || !/rn_skin/.test(mw("http://localhost/", "rn_skin=1")));
    check("optin: /?skin=0 drops it", /rn_skin=;/.test(mw("http://localhost/?skin=0", "rn_skin=1")));
  }
  process.env.RN_SKIN = "1";
  {
    const m = await t.buildView("tok-mem-skin");
    check("on: every member has it", m.me!.skin === true);
    check("on: the cookie is set for the page", /rn_skin=1/.test(mw("http://localhost/")) && /rn_skin=1/.test(mw("http://localhost/beta")));
  }
  delete process.env.RN_SKIN;

  // The signed-out view's live.skin, as the route writes it.
  const route = read("app/api/table/route.ts");
  check("the signed-out view says live.skin only while it is on", /\.\.\.\(skinMode\(\) === "on" \? \{ skin: true as const \} : \{\}\)/.test(route));
  // Root: the cookie or live.skin picks the new page, else today's.
  const rootSrc = read("app/Root.tsx");
  check("Root draws SkinLanding only on the cookie or live.skin, else Landing", /const Land = skinHere\(\) \|\| !!view\?\.live\?\.skin \? SkinLanding : Landing;/.test(rootSrc));
  check("Root downloads the new page's code only when the cookie says so", /else if \(skinHere\(\)\) void import\("\.\/landing\/skin\/SkinLanding"\);\s*else void import\("\.\/landing\/Landing"\);/.test(rootSrc));
  const tp = read("app/post/TradingPost.tsx");
  check("the new design's root gets data-skin only when Me.skin (and the new design is on)", /data-skin=\{ui3 && me\.skin \? SKIN_ATTR : undefined\}/.test(tp));

  /* ---------- 4. the new landing page ---------- */
  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { showPlans, TRIAL_LABEL: _t, betaLine, betaHead, PRICES, TRIAL_DAYS } = await import("../lib/billing/rules");
  const SkinLanding = (await import("../app/landing/skin/SkinLanding")).default;
  const rules = await import("../lib/billing/rules");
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
  const h1 = render({ workflows: false, google: false, closeHidden: true, soon: ["proposals", "evidence"], skin: true });
  const w1 = text(h1);
  check("the brand's root (.mk, data-skin)", /class="lp mk" data-skin="merlin"/.test(h1));
  check("two join forms (hero and closing)", (h1.match(/lp-join-input/g) ?? []).length === 2, (h1.match(/lp-join-input/g) ?? []).length);
  check("the join button says what joining gets", (w1.match(/Get 25 credits/g) ?? []).length === 2);
  check("Sign in is offered", /Sign in/.test(w1));
  check("the trial is the rules' (14 days, named after Pro while Close is hidden)", TRIAL_DAYS === 14 && w1.includes(`${TRIAL_DAYS}-day Pro trial`) && !/21-day/.test(w1), w1.match(/\d+-day [A-Za-z]+ trial/g));
  check("Close hidden: Free and Pro only, no Close anywhere", /data-plan="free"/.test(h1) && /data-plan="pro"/.test(h1) && !/data-plan="close"/.test(h1) && !/\bClose\b/.test(w1), w1.match(/.{40}\bClose\b.{40}/g));
  check("Pro's price, monthly first", w1.includes(`$${PRICES.month} a month, or $${PRICES.year} a year`));
  check("no beta price without the beta link", !/data-beta/.test(h1) && !w1.includes(betaLine("pro", "month")));
  check("Proposals soon: no proposal chapter, Evidence Bank not sold", !/id="ch-propose"/.test(h1) && !/Proof from your Evidence Bank/.test(w1));
  check("Workflows off on the server: no workflow chapter", !/id="ch-workflows"/.test(h1));
  check("the counts are the view's own", w1.includes("1,234") && w1.includes("567") && w1.includes("42"));
  check("the questions are there", /lp-faq/.test(h1) && /What does it cost\?/.test(w1));
  check("Works with is there (the logos line)", /lp-works/.test(h1) && /Slack/.test(w1));
  check("the garden picture, with words for it", /src="\/brand\/skin\/garden\.webp"/.test(h1) && /alt="A terraced garden\./.test(h1));

  // Through the beta link.
  const h2 = render({ workflows: true, google: false, closeHidden: true, soon: ["proposals", "evidence"], skin: true }, "/beta");
  const w2 = text(h2);
  check("the beta link: the panel says what beta members get", /data-beta/.test(h2) && w2.includes(betaHead(true)));
  check("the beta link: Pro's beta prices, monthly then yearly, from betaLine", w2.includes(`${betaLine("pro", "month")}. ${betaLine("pro", "year")}.`), w2.match(/50% off[^.]*\./g));
  check("Workflows on: its chapter shows", /id="ch-workflows"/.test(h2));
  check("joining from the beta page still uses the shared form (it sends the beta mark)", /betaNow\(\)/.test(read("app/landing/JoinForm.tsx")));

  // Close shown (RN_CLOSE_HIDDEN unset), nothing soon.
  const h3 = render({ workflows: true, google: true, skin: true }, "/beta");
  const w3 = text(h3);
  check("Close shown: Free, Pro and Close", /data-plan="close"/.test(h3) && w3.includes(`$${PRICES.closeMonth} a month, or $${PRICES.closeYear} a year`));
  check("Close shown: the trial is the Close trial", w3.includes(`${TRIAL_DAYS}-day Close trial`));
  check("Close shown: Close's beta price too", w3.includes(betaLine("close", "month")));
  check("nothing soon: the proposal chapter shows", /id="ch-propose"/.test(h3));
  check("Google on: Works with names it", /Google/.test(w3));
  showPlans({ closeHidden: false, soon: [] });
  void rules;

  /* ---------- 5. tokens and fonts ---------- */
  const appSkin = read("app/post/ui3/skin.css");
  const landSkin = read("app/landing/skin/skin.css");
  const palette = { Evergreen: "#0b1d18", Canopy: "#10261f", Hedge: "#183329", Sage: "#93ab9f", Mist: "#b9c7bf", Bone: "#f3efe6", Paper: "#fbf9f4", Moss: "#55655c", Ink: "#3c4b43", Lime: "#c9f24d", Gold: "#f2b63a" };
  for (const [n, hex] of Object.entries(palette)) check(`landing palette: ${n} ${hex}`, landSkin.toLowerCase().includes(hex));
  for (const hex of ["#0b1d18", "#fbf9f4", "#f3efe6", "#c9f24d", "#f2b63a", "#3c4b43"]) check(`app tokens: ${hex}`, appSkin.toLowerCase().includes(hex));
  check("app tokens: paper ground, evergreen sidebar, lime action with evergreen text", /--m-bg: #fbf9f4/.test(appSkin) && /--m-nav: #0b1d18/.test(appSkin) && /--m-action: #c9f24d/.test(appSkin) && /--m-on-action: #0b1d18/.test(appSkin));
  check("app fonts: Plus Jakarta Sans for text and headlines, Geist Mono for labels, Young Serif for the wordmark", /--m-f-text: "Plus Jakarta Sans/.test(appSkin) && /--m-f-display: "Plus Jakarta Sans/.test(appSkin) && /--m-f-mono: "Geist Mono/.test(appSkin) && /--m-f-word: "Young Serif"/.test(appSkin));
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
  const strayApp = appSel.filter((s) => parts(s).some((one) => !/\.ui3(\.ui3)?\[data-skin="merlin"\]/.test(one)));
  check("every rule of the app's skin.css is under data-skin=\"merlin\" (off: nothing matches)", appSel.length > 5 && strayApp.length === 0, strayApp);
  const landSel = selectors(landSkin);
  const strayLand = landSel.filter((s) => parts(s).some((one) => !/^(\.mk\b|\.mk-|:is\(\.mk-)/.test(one)));
  check("every rule of the landing's skin.css is its own (.mk or mk- classes)", landSel.length > 20 && strayLand.length === 0, strayLand);
  check("the brand assets are there", ["garden.webp", "mark.svg", "mark-on-dark.svg", "icon.svg"].every((f) => { try { return readFileSync(path.join(root, "public/brand/skin", f)).length > 100; } catch { return false; } }));

  /* ---------- 6. the copy ---------- */
  const own = [read("app/landing/skin/SkinLanding.tsx"), read("app/landing/skin/story.ts")].join("\n");
  const words = [w1, w2, w3].join(" ");
  check("no em dashes in the page", !/—/.test(own + words));
  const ai = (own + words).match(/\b(insights?|leverag\w*|seamless\w*|empower\w*|actionable|game.?chang\w*|revolutioni[sz]\w*|supercharg\w*|unlock(s|ed|ing)? (your|the power|potential)|AI-powered)\b/gi);
  check("no AI words", !ai, ai);
  check("LinkedIn is never named on the page", !/linkedin/i.test(own + words));
  const pct = words.match(/\d+%[^.]*/g) ?? [];
  check("no percentage but the beta's own (lib/billing/rules.ts BETA_OFF)", pct.every((x) => x.startsWith(`${rules.BETA_OFF}% off`)), pct);
  check("the samples carry no figures", !/\$\d|\b\d+ operators\b|\bOpened \d/.test(read("app/landing/skin/story.ts")));
}

main()
  .catch((e) => {
    failed++;
    console.log(`FAIL threw: ${(e as Error)?.stack ?? e}`);
  })
  .then(async () => {
    if (BASE) {
      // Against a server started with RN_SKIN=1 (scripts/test-all.sh): the page's cookie and the signed-out view.
      globalThis.fetch = realFetch;
      try {
        const page = await fetch(`${BASE}/`, { redirect: "manual" });
        check("server (RN_SKIN=1): the page sets the cookie", /rn_skin=1/.test(page.headers.get("set-cookie") ?? ""), page.headers.get("set-cookie"));
        const beta = await fetch(`${BASE}/beta`, { redirect: "manual" });
        check("server: the beta link answers and sets it too", beta.status === 200 && /rn_skin=1/.test(beta.headers.get("set-cookie") ?? ""));
        const v = (await (await fetch(`${BASE}/api/table`)).json()) as { live?: { skin?: boolean } };
        check("server: the signed-out view says live.skin", v.live?.skin === true, v.live);
      } catch (e) {
        check("server reachable", false, String(e));
      }
    }
    if (keepSkin !== undefined) process.env.RN_SKIN = keepSkin;
    rmSync(dir, { recursive: true, force: true });
    console.log(`skin: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
