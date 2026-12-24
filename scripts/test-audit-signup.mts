/**
 * The owner audit of 2026-12-03, homepage and sign-up (fix list 6, 7, 8 and 16, the returning email):
 *
 *   npx tsx scripts/test-audit-signup.mts        in process, no server, no network (exits 1 on any failure)
 *
 *  1. The hero fills the first screen (min-height under the header, flex column, centred), Works with once and at
 *     the hero's foot, two columns down to 900px (one column only below it).
 *  2. Chapter 06 is Contracts (it ships), nothing sells a proposal or the Evidence Bank, no made-up price or
 *     operator count in the story (the live benchmark's is the only one), and the stage draws no price dial.
 *  3. Plans: Free, Pro, and Close as a Coming soon card with no price, only the rows that differ, and the
 *     trial's 40 a day said beside Pro's no daily cap (the real constants).
 *  4. One label on every join button ("Find your way in"), the header's button solid lime, one public title.
 *  5. The sign-in emails: the 6-digit code above the link with "Signing in on another device? Use this code", and
 *     a returning email's join says Welcome back and signs in.
 *  6. The waiting screen signs itself in: through the route in process, with email on against a fake mail API.
 *     The laptop waits, the phone opens the link and approves, the laptop's next ask signs it in with its own
 *     session; never a token to another device, nothing signed in without the approve tap, the same answers for a
 *     member and an address with no account, and the line under the code box.
 *
 * Made-up members and addresses only.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 600)}`}`);
};
const root = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

const dir = mkdtempSync(path.join(tmpdir(), "rn-audit-signup-"));
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: new Date(Date.now() - 30 * 86_400_000).toISOString(),
    members: [{ id: "mem_rae", name: "Rae Returner", email: "rae.returner@example.com", title: "Fractional CMO", token: "tok-rae-audit01" }],
    companies: [],
    engagements: [],
    contacts: [],
  }),
);
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: {}, profiles: { mem_rae: { function: "Marketing", onboarded: true } } }));
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_ID_SECRET: "test-id-secret-audit-signup",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RESEND_API_KEY: "test-key-audit",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
});
for (const k of ["RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_CLOSE_HIDDEN", "RN_SOON", "RN_EMAIL_REPLY_TO", "RN_ADMIN_EMAILS"]) delete process.env[k];

type Mail = { to: string; subject: string; text: string; html: string };
const mails: Mail[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === "http://127.0.0.1:9/fake-email") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to[0], subject: b.subject, text: b.text, html: b.html });
    return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

async function main() {
  /* ---------- 1. the hero ---------- */
  console.log("\n1. The hero fills the first screen");
  const css = src("app/landing/skin/skin.css");
  check(
    "the hero is at least the screen under the header (81px, 65px on phones), a column with its content centred",
    /\.mk \.mk-hero \{[^}]*--mk-head: 81px;[^}]*display: flex; flex-direction: column; min-height: calc\(100vh - var\(--mk-head\)\); min-height: calc\(100svh - var\(--mk-head\)\); \}/.test(css) &&
      /\.mk \.mk-hero > \.mk-wrap \{[^}]*flex: 1 0 auto;[^}]*justify-content: center;/.test(css) &&
      /@media \(max-width: 640px\) \{[^@]*\.mk \.mk-hero \{ --mk-head: 65px; \}/.test(css),
  );
  const at1100 = css.slice(css.indexOf("@media (max-width: 1100px)"), css.indexOf("@media", css.indexOf("@media (max-width: 1100px)") + 10));
  const at900 = css.slice(css.indexOf("@media (max-width: 900px) {\n  .mk-hero-grid"), css.indexOf("@media (max-width: 760px)"));
  check("two columns down to 900px: one column only below it, the headline scales down instead", !/\.mk-hero-grid \{ grid-template-columns: 1fr; \}/.test(at1100) && /\.mk-hero-grid \{ grid-template-columns: 1fr; \}/.test(at900) && /\.mk-hero-copy \.mk-display \{ margin-right: 0; font-size: clamp\(/.test(at1100));
  check("Works with is styled once, inside the hero, on the dark ground (no .mk-works band)", !/\.mk-works/.test(css) && /\.mk \.mk-hero \.lp-works \{/.test(css));

  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { showPlans } = await import("../lib/billing/rules");
  const SL = await import("../app/landing/skin/SkinLanding");
  const TF = await import("../lib/tableFields");
  const view = (live: Record<string, unknown>) =>
    ({ me: null, companies: [], stats: { companies: 1234, engagements: 567, people: 89, fractionalFriendly: 0, openRoles: 42, openedWeek: 0, members: 10, facts: 0, starter: 25 }, ledger: [], reported: [], email: true, contact: { support: null, intro: null }, live }) as never;
  const render = (live: Record<string, unknown>) => {
    (globalThis as Record<string, unknown>).window = { location: { pathname: "/", search: "" } };
    (globalThis as Record<string, unknown>).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    showPlans({ closeHidden: !!live.closeHidden, soon: (live.soon as never) ?? [] });
    const html = renderToStaticMarkup(React.createElement(SL.default, { view: view(live), onSignedIn: () => {} }));
    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).localStorage;
    return html;
  };
  const h = render({ workflows: false, google: false, closeHidden: true, soon: ["proposals", "evidence"], skin: true });
  const w = text(h);
  const hero = h.slice(h.indexOf('class="mk-hero mk-dark"'), h.indexOf("</section>", h.indexOf('class="lp-works"')));
  check("Works with renders once, at the foot of the hero", (h.match(/class="lp-works"/g) ?? []).length === 1 && !/mk-works/.test(h) && hero.includes('class="lp-works"') && hero.indexOf('class="lp-works"') > hero.indexOf("garden.webp"));

  /* ---------- 2. the story ---------- */
  console.log("\n2. The story sells what ships");
  const story = h.slice(h.indexOf('class="story-wrap"'), h.indexOf('id="rates"'));
  const sw = text(story);
  check("chapter 06 is Contracts, sent for signature", /<span>06<\/span>(&nbsp;|\u00a0){2}Contracts/.test(story) && sw.includes("Send your contract for signature.") && sw.includes("Merlin finds where everyone signs, places the fields"));
  check("nothing in the story sells a proposal or the Evidence Bank", !/proposal|Evidence Bank|Propose/i.test(sw), sw.match(/.{30}(proposal|Evidence Bank|Propose).{30}/gi));
  check("no made-up price or operator count in the story", !/\$\d|operators?\b[^.]*\d|\d+ operators/.test(sw), sw.match(/.{30}(\$\d|\d+ operators).{20}/g));
  const { STORY_RAIL } = await import("../app/landing/skin/StoryStage");
  check("the rail names chapter 06 Contracts and 07 Signed", STORY_RAIL[5] === "Contracts" && STORY_RAIL[6] === "Signed" && sw.includes("Contracts") && sw.includes("Signed"));
  const stage = src("public/brand/skin/stage3d.js");
  check("the stage draws no price dial (its median and price were a made-up sample)", !/tl\.add\(S, \{ gauge: 1/.test(stage) && !/tl\.add\(S, \{ price: 1/.test(stage) && !/median of \$7,500/.test(stage));
  check("the stage script is fetched fresh (its version bumped)", /\$\{STAGE_SRC\}\?v=2/.test(src("app/landing/skin/StoryStage.tsx")));
  check("the plans still say Contracts ships while Proposals is soon (the story's claim)", /Contracts and e-signature/.test(w));

  /* ---------- 3. plans ---------- */
  console.log("\n3. Plans");
  // Owner 2026-12-03: Close is back on Plans as its own card, "Coming soon" and no price (replaces the line under two cards).
  const closeCard = h.slice(h.indexOf('data-plan="close"'), h.indexOf("</article>", h.indexOf('data-plan="close"')));
  check("three cards: Free, Pro, and Close as Coming soon", /class="mk-plan-grid"/.test(h) && !/mk-plan-grid-2/.test(h) && /class="mk-plan mk-plan-soon" data-plan="close" data-soon/.test(h));
  // Close hidden: Free, Pro and Close's Coming soon card, three across (the two-card grid stays for a page with two cards).
  check("three cards across: Free, Pro and Close coming soon", /\.mk-plan-grid-2 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); max-width: 960px; margin: 0 auto; \}/.test(css) && /class="mk-plan-grid"/.test(h) && ["free", "pro", "close"].every((k) => h.includes(`data-plan="${k}"`)));
  const { LANDING_ROWS, landingMoreRows, rowsShown } = await import("../lib/billing/compare");
  const { SOON_TAG } = await import("../lib/soon");
  const shown = { closeHidden: true, soon: ["proposals", "evidence"] as ("proposals" | "evidence")[] };
  const all = rowsShown([...LANDING_ROWS, ...landingMoreRows(false)], shown);
  const pr = SL.landingPlanRows(all);
  check("only the rows that differ between Free and Pro", pr.rows.length > 0 && pr.rows.every((r) => r[1] !== r[2]) && pr.rows.length < all.length, pr.rows.map((r) => r[0]));
  check("the rows the same on both are gone (email and phone, fellow fractionals)", !pr.rows.some((r) => r[0] === "Fellow fractionals" || r[0] === "Email and phone numbers"));
  check("no Coming soon cell left in a card", !pr.rows.some((r) => r.includes(SOON_TAG)) && !/<li><strong>[^<]*<\/strong>Coming soon<\/li>/.test(h));
  check("Close says Coming soon once, with no price", (h.match(/data-soon/g) ?? []).length === 1 && closeCard.includes(SOON_TAG) && !/\$\d/.test(closeCard), closeCard.slice(0, 300));
  check("Close on sale: no Coming soon card", !/data-soon/.test(render({ workflows: false, google: false, closeHidden: false, soon: [], skin: true })));
  // The owner's plan ladder (05cc83b, 2026-12-03) replaced the "Coming soon." line under two cards: while Close is hidden it is
  // a third card, marked Coming soon with no price or button, and what is coming is listed on it (each named once on the page).
  const soonCard = h.slice(h.indexOf("data-soon"), h.indexOf("</article>", h.indexOf("data-soon")));
  check("what is coming is named on Close's Coming soon card, once, with no price or join button", pr.soon.length >= 2 && (h.match(/data-soon/g) ?? []).length === 1 && soonCard.includes("<b>Coming soon</b>") && !soonCard.includes("$") && !/data-plan-cta="close"/.test(h) && pr.soon.every((n) => (w.match(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length >= 1), pr.soon);
  check(
    "Pro is the recommended plan: tagged Recommended, the only card that stands out, with the plans' one lime button",
    /<article class="mk-plan mk-plan-best" data-plan="pro"><p class="mk-plan-tag">Recommended<\/p>/.test(h) &&
      (h.match(/mk-plan-best/g) ?? []).length === 1 &&
      (h.match(/Recommended/g) ?? []).length === 1 &&
      /class="mk-btn mk-btn-primary"[^>]*data-plan-cta="pro"/.test(h) &&
      !/class="mk-btn mk-btn-primary"[^>]*data-plan-cta="free"/.test(h),
  );
  check("nothing soon: the soon line helper says nothing", SL.soonLine([]) === null);
  check(`the trial's cap and Pro's none, from the constants (${TF.TRIAL_OPENS_DAILY} a day)`, w.includes(`${TF.OPENS_RULE} ${SL.PRO_NO_CAP}`) && TF.OPENS_RULE.includes(`up to ${TF.TRIAL_OPENS_DAILY} companies a day`) && SL.PRO_NO_CAP === "Pro has no daily cap.");

  /* ---------- 4. one label, one button style, one title ---------- */
  console.log("\n4. One label, one button, one title");
  check("every join button says Find your way in (header, both forms, every plan card, the live preview)", SL.JOIN_CTA === "Find your way in" && (h.match(/>Find your way in</g) ?? []).length === 6 && !/>(Get 25 credits|Start free|Try free for \d+ days)</.test(h), (h.match(/>Find your way in</g) ?? []).length);
  const head = h.slice(h.indexOf('class="mk-header"'), h.indexOf("</header>"));
  check("the header's button is solid lime, at every scroll", /class="mk-btn mk-btn-sm mk-btn-primary"/.test(head) && !/mk-btn-ghost/.test(src("app/landing/skin/SkinLanding.tsx")));
  const { PUBLIC_TITLE } = await import("../app/landing/title");
  check("one public title: the layout's is the landing page's", PUBLIC_TITLE === "Merlin by Revenue Nomad: See which companies hire fractionals" && /const TITLE = PUBLIC_TITLE;/.test(src("app/layout.tsx")) && /document\.title = PUBLIC_TITLE;/.test(src("app/landing/skin/SkinLanding.tsx")));
  check("the only other title is the founding page's, in founding mode only", (src("app/landing/skin/SkinLanding.tsx").match(/document\.title = /g) ?? []).length === 2 && /if \(founding\) \{\s*document\.title = FOUNDING_TITLE;\s*return;\s*\}/.test(src("app/landing/skin/SkinLanding.tsx")));

  /* ---------- 5. the emails ---------- */
  console.log("\n5. The sign-in emails");
  const S = await import("../lib/signin");
  for (const kind of ["signin", "join", "back"] as const) {
    const e = S.oneTimeEmail("Rae Returner", "https://post.example.com/?k=oABC", "042917", kind);
    const tAt = e.text.indexOf("042917");
    const hAt = e.html.indexOf("042917");
    check(`${kind}: the code above the link, with "${S.CODE_LINE}"`, e.text.indexOf(`${S.CODE_LINE}.`) >= 0 && e.text.indexOf(`${S.CODE_LINE}.`) < tAt && tAt < e.text.indexOf("https://post.example.com/?k=oABC") && hAt > 0 && hAt < e.html.indexOf("href=\"https://post.example.com/?k=oABC\"") && !/[—–]/.test(e.text + e.html));
  }
  const back = S.oneTimeEmail("Rae Returner", "https://post.example.com/?k=oABC", "042917", "back");
  check("a returning email's join says Welcome back and signs in", back.subject === "Welcome back to Merlin" && back.text.includes("Welcome back.") && back.text.includes("already has a Merlin account") && back.html.includes("Sign in to Merlin") && !back.text.includes(back.subject));

  /* ---------- 6. the waiting screen, through the route ---------- */
  console.log("\n6. The waiting screen signs itself in");
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/table/route");
  let n = 0;
  const call = async (body: unknown, jar: Record<string, string | null | undefined> = {}) => {
    const cookie = Object.entries(jar)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
    const res = await route.POST(new NextRequest("https://post.example.com/api/table", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.88.0.${++n}`, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), {} as never);
    const raw = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = JSON.parse(raw);
    } catch {}
    return { status: res.status, raw, json, table: res.cookies.get("rn_table")?.value ?? null, wait: res.cookies.get("rn_wait")?.value ?? null, waitCookie: res.cookies.get("rn_wait") ?? null };
  };
  const linkIn = (m?: Mail) => m?.text.match(/\/\?k=(o[A-Za-z0-9_-]{32})/)?.[1] ?? null;
  const mailTo = (to: string) => [...mails].reverse().find((m) => m.to === to);

  const lap = await call({ join: { name: "Lou Laptop", email: "lou.laptop@example.com" } });
  const rae = await call({ join: { name: "Somebody Typing", email: "rae.returner@example.com" } });
  check("a join sends the email and gives this browser a waiting key, HttpOnly, for this route only", lap.json?.sent === true && !lap.table && /^w[A-Za-z0-9_-]{32}$/.test(lap.wait ?? "") && lap.waitCookie?.httpOnly === true && lap.waitCookie?.path === "/api/table");
  check("a returning email's join answers the same, and gets a waiting key too", rae.raw === lap.raw && rae.status === lap.status && !!rae.wait && !rae.table);
  const raeMail = mailTo("rae.returner@example.com");
  check("the returning email gets Welcome back with a sign-in link, not the new-member email", raeMail?.subject === "Welcome back to Merlin" && !!linkIn(raeMail));
  const st = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
  check("no second account was made for the returning email", !(st.members ?? []).some((m: { email: string }) => m.email === "rae.returner@example.com"));
  check("the laptop waits: not in yet", (await call({ signInWait: true }, { rn_wait: lap.wait })).json?.in === false);
  const phone = await call({ signIn: linkIn(mailTo("lou.laptop@example.com")) });
  const handoff = String(phone.json?.handoff ?? "");
  check("the phone opens the link: signed in there, handed an approve key, never a token", phone.status === 200 && !!phone.table && /^a[A-Za-z0-9_-]{32}$/.test(handoff) && !phone.raw.includes(phone.table!));
  check("the laptop is not signed in by the link alone", (await call({ signInWait: true }, { rn_wait: lap.wait })).json?.in === false);
  check("another member can't approve it", (await call({ approveWait: handoff }, { rn_table: "tok-rae-audit01" })).status === 400);
  check("nobody signed in can't approve it", (await call({ approveWait: handoff })).status === 401);
  check("another browser's key gets nothing", (await call({ signInWait: true }, { rn_wait: rae.wait })).json?.in === false);
  const yes = await call({ approveWait: handoff }, { rn_table: phone.table });
  check("the phone taps Yes, sign it in", yes.status === 200 && yes.json?.ok === true, yes.json);
  const lapIn = await call({ signInWait: true }, { rn_wait: lap.wait });
  check("the laptop's next ask signs it in with its own session, and its waiting key goes", lapIn.json?.in === true && lapIn.table === phone.table && lapIn.waitCookie?.value === "" && !lapIn.raw.includes(phone.table!));
  check("the waiting key and the approve key each work once", (await call({ signInWait: true }, { rn_wait: lap.wait })).json?.in === false && (await call({ approveWait: handoff }, { rn_table: phone.table })).status === 400);
  const same = await call({ emailLink: "rae.returner@example.com" });
  const sameIn = await call({ signIn: linkIn(mailTo("rae.returner@example.com")) }, { rn_wait: same.wait });
  check("opened in the browser that asked: signed in, nothing to approve", sameIn.status === 200 && !!sameIn.table && !sameIn.json?.handoff);
  check("and its waiting tab sees it signed in", (await call({ signInWait: true }, { rn_table: sameIn.table, rn_wait: same.wait })).json?.in === true);
  const nobody = await call({ emailLink: "nobody.here@example.com" });
  const member = await call({ emailLink: "lou.laptop@example.com" });
  check("an address with no account: the same answer and a waiting key, and it waits like a member's", nobody.raw === member.raw && !!nobody.wait && (await call({ signInWait: true }, { rn_wait: nobody.wait })).raw === (await call({ signInWait: true }, { rn_wait: member.wait })).raw);
  check("a made-up or missing key just waits", (await call({ signInWait: true }, { rn_wait: `w${"x".repeat(32)}` })).json?.in === false && (await call({ signInWait: true })).json?.in === false);
  const disk = readFileSync(path.join(dir, "intel.json"), "utf8");
  check("the state keeps only hashes of the keys", !disk.includes(lap.wait!) && !disk.includes(handoff) && !disk.includes(member.wait!));
  const exportSrc = src("lib/table.ts");
  check("the admin export leaves waiting browsers behind", /signinWaits: _signinWaits/.test(exportSrc));

  // The page side.
  const jf = src("app/landing/JoinForm.tsx");
  const JF = await import("../app/landing/JoinForm");
  check("the join form waits on its link every 3 seconds and signs itself in", /useLinkWait\(step === "sent" && emailOn, \(\) => onSignedIn\(\)\)/.test(jf) && /useLinkWait\(open && emailOn && mailState === "sent"/.test(src("app/landing/SignIn.tsx")));
  const LW = await import("../app/landing/linkWait");
  check("every 3 seconds, for the link's 15 minutes, with signInWait", LW.WAIT_POLL_MS === 3000 && LW.WAIT_FOR_MS === S.SIGNIN_TTL_MS && /post<\{ in\?: boolean \}>\(\{ signInWait: true \}\)/.test(src("app/landing/linkWait.ts")));
  check("under the code box: where they will land", JF.LAND_LINE === "New to Merlin? One minute of set-up, then your first company." && /<p className="lp-join-help lp-join-land">\{LAND_LINE\}<\/p>\s*<\/form>/.test(jf));
  check("Check your inbox says plainly a returning email signs in, the same words for everyone", JF.RETURNING_LINE === "If this email already has an account, the link signs you in to it." && /\{RETURNING_LINE\}/.test(jf));
  const rootSrc = src("app/Root.tsx");
  check("the device that opened the link asks before it signs the other one in", /if \(handoff\)\s*toast\(HANDOFF_ASK/.test(rootSrc) && /approveWait: handoff/.test(rootSrc));
  const all7 = [JF.LAND_LINE, JF.RETURNING_LINE, S.CODE_LINE, SL.JOIN_CTA, SL.PRO_NO_CAP, back.subject, back.text];
  check("the new words: no em dash, no AI words", all7.every((x) => !/[—–]|\bAI\b|leverage|unlock|seamless|empower|insights/i.test(x)));
}

main()
  .catch((e) => {
    failures++;
    console.log(`FAIL the run stopped: ${String((e as Error)?.stack ?? e).slice(0, 900)}`);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\naudit-signup: ${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
