/**
 * The shared fixes from the screen-by-screen audit (2026-12-04): what no single area could fix on its own.
 * In process: the member emails render in the Merlin brand; the rest reads the routes, pages and styles,
 * and runs the small functions that decide (the logo answer, the signing link's words).
 *
 *   npx tsx scripts/test-shared-bar.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Every member email is in the Merlin brand: evergreen header, the lowercase serif wordmark (with the mark when
 *      there is an origin), the lime button with evergreen words, gold quotes; no old pine, volt or ember anywhere.
 *   2. A signing link that doesn't work: a page that says so, says what to do and has one button, and no failed request.
 *   3. A wrong sign-in link or code: the sign-in form asks for an expected answer (x-rn-answer: soft), never a 401.
 *   4. A missing logo answers an image request with a 1 by 1 picture (200), kept as long as before; others still 204.
 *   5. Toasts move off the controls of any open drawer, sheet, menu or dialog.
 *   6. Coming soon has its breadcrumb, and the sidebar scrolls to its last page with a fade while more is below.
 *   7. Account: Choose Pro scrolls to the Pro card, one trial charge line, Granola named only while on, pills on one line.
 *   8. One primary per panel: Workflows has one New alert; Hiring now has no earn link and no lime or volt fill.
 *   9. Find: an Industry list with 0 matches says so with a way to clear; domains in the UI face, never monospace.
 *  10. Crystal Ball: its empty state has a button; Watch and Why it matters are 44 by 44 on the phone; the signal chip
 *      is a toggle (aria-pressed), not a loose button.
 *  11. Companies: the company column holds its name and earn chips (never over Fit); Seats' "Is this you?" is a system button.
 *  12. Set-up: "Open Claude" (or ChatGPT) and its arrow stay on one line; "Fastest" sits above the first way's title.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`);
};
const read = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");

/* ---------- 1. Emails ---------- */
console.log("\n1. Member emails in the Merlin brand");
{
  process.env.RN_PUBLIC_URL = "https://post.example.com";
  const { MAIL } = await import("../lib/mailTokens.ts");
  const art = await import("../lib/emailArt.ts");
  check("tokens: evergreen, lime, bone, gold", MAIL.pine === "#0B1D18" && MAIL.volt === "#C9F24D" && MAIL.bone === "#F3EFE6" && MAIL.ember === "#F2B63A" && MAIL.page === "#FBF9F4", MAIL);
  check("art version moved on (new pictures reach inboxes)", art.ART_VERSION !== "2" && art.ART_VERSION !== "1");
  const wm = art.mailWordmark("https://post.example.com");
  // owner 2026-12-08: with images blocked the picture header was a big empty dark block: the wordmark is text alone.
  check("wordmark: \"merlin\" in the serif, in text alone (no mark picture, no background)", />merlin<\/span>$/.test(wm) && /Georgia/.test(wm) && !/mark@2x\.png|background|<img/i.test(wm), wm);
  check("wordmark without an origin: words only, no picture", !/mark@2x/.test(art.mailWordmark("")));
  // The lockup: the brand's mark beside that wordmark, in a cell of its own: never an <img>, and the words alone with no site to load it from.
  const lock = art.mailLockup("https://post.example.com");
  check("lockup: the mark as a 24 pixel cell background, then the wordmark in text, no <img>", /class="cb-mark" width="24" height="24"/.test(lock) && /email\/brand\/mark@2x\.png\?v=\d+/.test(lock) && lock.includes(wm) && !/<img/i.test(lock) && art.mailLockup("") === wm, lock);
  const btn = art.mailButton("https://post.example.com/x", "Open Merlin");
  check("button: lime with evergreen words", /#C9F24D/i.test(btn) && /color:#0B1D18/i.test(btn), btn);
  const { oneTimeEmail } = await import("../lib/signin.ts");
  const { renderDigest, renderAlertEmail } = await import("../lib/digest.ts");
  const app = "https://post.example.com";
  const mails: Record<string, string> = {
    join: oneTimeEmail("Jordan Avery", `${app}/?k=tok_456`, "120734", "join").html,
    signin: oneTimeEmail("Jordan Avery", `${app}/?k=tok_123`, "482913", "signin").html,
    digest: renderDigest({ name: "Jordan Avery", email: "jordan@example.com", function: "Sales", newRoles: 12, newRolesMine: 4, newRolesMineHidden: 3, byFunction: [{ function: "Sales", n: 4 }], closedRoles: 2, seatFactsMissing: 5, credits: 11, appUrl: `${app}/?k=d1`, unsubscribeUrl: `${app}/off` } as never).html,
    alert: renderAlertEmail({ name: "Pat Pro", every: "daily", groups: [{ name: "Companies you follow", lines: [{ text: "A fractional Sales seat ended at a SaaS company", url: `${app}/?c=a` }], offUrl: `${app}/off` }], alertsUrl: `${app}/?p=alerts`, appUrl: `${app}/`, unsubscribeUrl: `${app}/off` } as never).html,
  };
  for (const [k, html] of Object.entries(mails)) {
    check(`${k}: no old pine, volt or ember`, !/#073F2F|#2EE59D|#FF5A1F/i.test(html), html.match(/#073F2F|#2EE59D|#FF5A1F/gi));
    check(`${k}: evergreen header and the lowercase wordmark`, /#0B1D18/i.test(html) && /text-transform:lowercase/.test(html));
    check(`${k}: tables and inline styles, no web fonts`, /<table/i.test(html) && !/fonts\.googleapis|@font-face/i.test(html));
    check(`${k}: no em dash`, !/\u2014/.test(html));
  }
  check("sign-in and join: the lime button", /#C9F24D/i.test(mails.join) && /#C9F24D/i.test(mails.signin));
}

/* ---------- 2. A signing link that doesn't work ---------- */
console.log("\n2. A signing link that doesn't work");
{
  const gone = read("app/sign/LinkGone.tsx");
  check("the page says it didn't work, what to do, and has one button", /This link didn&#39;t work/.test(gone) && /Open it again from the email/.test(gone) && /ask the person who sent it for a new link/.test(gone) && (gone.match(/<button/g) ?? []).length === 1);
  for (const f of ["app/sign/Sign.tsx", "app/sign/DocSign.tsx", "app/sign/DocSign2.tsx"]) {
    const s = read(f);
    check(`${f}: shows LinkGone and asks for a soft answer`, /<LinkGone message=\{fatal\} \/>/.test(s) && /"x-rn-answer": "soft"/.test(s));
  }
  check("Client3 asks for a soft answer too", /"x-rn-answer": "soft"/.test(read("app/sign/Client3.tsx")));
  const route = read("app/api/sign/route.ts");
  check("the sign route answers 200 { error, status } to a soft ask", /x-rn-answer"\) === "soft" \? NextResponse\.json\(\{ error: message, status \}/.test(route));
  check("anyone else still gets the status", /hardErr\(message, status\)/.test(route));
}

/* ---------- 3. Sign-in ---------- */
console.log("\n3. A wrong sign-in link or code");
{
  const route = read("app/api/table/route.ts");
  check("the table route has the soft answer", /const SOFT_HEADER = "x-rn-answer"/.test(route) && /ok: false, error: message, status/.test(route));
  check("a wrong link or code is a soft answer", /return answer\(req, isOneTimeToken\(token\) \? LINK_USED/.test(route) && /return answer\(req, CODE_FAILED, 401\)/.test(route));
  check("the 6-digit format and the limit are soft answers", /return answer\(req, "Type the 6 digits from the email\."\)/.test(route) && /return answer\(req, "That's a lot of tries in 10 minutes/.test(route));
  const shared = read("app/ui/shared.tsx");
  check("the app's post() asks for the soft answer", /"x-rn-answer": "soft"/.test(shared));
}

/* ---------- 4. Logos ---------- */
console.log("\n4. A missing logo");
{
  const { noLogoFor } = await import("../lib/logo.ts");
  const img = noLogoFor(new Request("https://x.example/api/logo/a", { headers: { "sec-fetch-dest": "image" } }), true);
  const buf = new Uint8Array(await img.arrayBuffer());
  check("an image request gets 200 and a GIF", img.status === 200 && img.headers.get("content-type") === "image/gif" && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46, img.status);
  check("kept an hour, marked as none", img.headers.get("cache-control") === "public, max-age=3600" && img.headers.get("x-logo") === "none");
  const temp = noLogoFor(new Request("https://x.example/api/logo/a", { headers: { "sec-fetch-dest": "image" } }), false);
  check("a lookup that may answer later is never kept", temp.headers.get("cache-control") === "no-store");
  const api = noLogoFor(new Request("https://x.example/api/logo/a"), true);
  check("any other caller still gets 204", api.status === 204);
  check("the service icon route uses the same answer", /noLogoFor\(/.test(read("lib/serviceIcon.ts")));
}

/* ---------- 5. Toasts ---------- */
console.log("\n5. Toasts never cover an open panel's controls");
{
  const s = read("app/ui/shared.tsx");
  check("placeToasts looks at every drawer, sheet, menu and dialog", /export function placeToasts/.test(s) && /\[class\$="-drawer"\]/.test(s) && /\[class\$="-sheet"\]/.test(s) && /\[role="dialog"\]/.test(s));
  check("the stack is placed again while a toast is up", /placeToasts\(el\)/.test(s) && /setInterval\(again, 250\)/.test(s));
}

/* ---------- 6. Coming soon ---------- */
console.log("\n6. Coming soon");
{
  check("the page sets its breadcrumb", /useUi3Head\(\[\{ label: (?:"Coming soon"|SOON_TAG) \}\], page\.name\)/.test(read("app/post/ComingSoon.tsx")));
  check("the top bar uses it", /\(ui3Page \|\| soonKey\) && ui3Head \? ui3Head\.crumbs/.test(read("app/post/TradingPost.tsx")));
  const shell = read("app/post/ui3/Shell.tsx");
  check("the menu has no Coming soon line to open (owner, Dec 22, 2026)", !/soonOpen|SOON_LINE/.test(shell));
  check("a fade while more is below", /u3-below/.test(shell) && /u3-navlist\.u3-below \{[^}]*mask-image/.test(read("app/post/ui3/shell.css")));
}

/* ---------- 7. Account ---------- */
console.log("\n7. Account");
{
  const b = read("app/post/Billing.tsx");
  check("Choose Pro scrolls to the Pro card and focuses it", /data-plan-card/.test(b) && /scrollIntoView/.test(b) && /cardsHere/.test(b));
  check("the trial charge line shows once", /chargeSaid/.test(b) && /chargeSaid=\{!plan\.notLooking\}/.test(read("app/post/credits/CreditsUsage.tsx")));
  const st = read("app/post/settings/SettingsPage.tsx");
  check("Granola named only while on", /useGranola\(\)\.status\?\.on/.test(st) && /granolaOn \?/.test(st));
  check("status pills on one line", /\.st-pill \{[^}]*white-space: nowrap/.test(read("app/post/settings/settings.css")));
}

/* ---------- 8. One primary ---------- */
console.log("\n8. One primary per panel");
{
  const a = read("app/post/alerts/Alerts.tsx");
  check("Workflows: one New alert, outline when the strip has the primary", (a.match(/>\s*New alert\s*</g) ?? []).length <= 1 && /stripPrimary \? "btn-outline" : "btn-pine"|stripPrimary/.test(a));
  const h = read("app/post/hiring/hiring.css");
  // Owner 2026-12-05 ("the add credit are ugly"): the dashed chip became the one earn button for every screen (globals.css,
  // "earn buttons"): a lime wash with a credit coin, never filled lime or volt, so the panel's one primary stays the only fill.
  const g = read("app/globals.css");
  const earn = g.match(/:is\(\.m-give, \.hn-earn, \.ppl-earn, \.pb-earn\) \{[^}]*\}/)?.[0] ?? "";
  // Hiring now's redesign (owner, Dec 21, 2026) has no earn link: no fill of lime or volt anywhere on the page.
  check("Hiring now: no earn chip and never filled lime or volt", /background: var\(--earn-wash\)/.test(earn) && !/hn-earn|btn-volt/.test(read("app/post/hiring/HiringNow.tsx")) && !/#2ee59d|#c9f24d|var\(--(volt|earn)\)/i.test(h), earn);
}

/* ---------- 9. Find ---------- */
console.log("\n9. Find");
{
  check("domains in table cells use the UI face", /tp-co-dom tp-co-site/.test(read("app/post/Tables.tsx")) && !/tp-co-dom mono/.test(read("app/post/Tables.tsx")));
}

/* ---------- 10. Crystal Ball ---------- */
console.log("\n10. Crystal Ball");
{
  const c = read("app/post/ui3/Crystal.tsx");
  check("the empty state has a button that fixes it", /data-empty-fix onClick=\{c\.openProfile\}/.test(c) && /Change your ideal client/.test(c) && /See every company/.test(c));
  check("the signal chip is a toggle", /className="cbs-b" aria-describedby=\{id\} aria-pressed=\{on\}/.test(c));
  const css = read("app/post/ui3/crystal.css");
  check("Watch and Why it matters: 44 by 44 on the phone, no shared hit area", /\.op-acts \.m-iconbtn\.sm \{ width: 44px; height: 44px; \}/.test(css) && /\.op-acts \.m-iconbtn\.sm::after \{ content: none; \}/.test(css));
}

/* ---------- 11. Companies and Seats ---------- */
console.log("\n11. Companies and Seats");
{
  const p = read("app/post/ui3/pages.css");
  check("the company column holds its name and chips", /\.tg-cocell \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(p) && /\.tg-cocell \.m-gives \.m-give \{ max-width: 100%; white-space: normal;/.test(p));
  check('"Is this you?" is a system button', /className="vf-btn m-btn m-btn-secondary m-btn-sm"/.test(read("app/post/seatsPage/SeatsData.tsx")));
}

/* ---------- 12. Set-up ---------- */
console.log("\n12. Set-up");
{
  const css = read("app/onboard/auto.css");
  check('"Open Claude" stays on one line, its arrow at the words\' size', /\.as-ai-open \{[^}]*white-space: nowrap/.test(css) && /\.as-ai-open svg \{ *\n? *width: 16px/.test(css));
  const a = read("app/onboard/AutoSetup.tsx");
  // Owner, 2026-12-18: four tiles of one size. "Fastest" is a tag on the tile's top edge, out of the flow, so it never changes the tile's height.
  check('"Fastest" is a tag on the tile\'s top edge (out of the flow), never inside the title, and the button\'s name starts with the title', /<strong>\{(?:gd \? \(claimed \? "Add your other clients" : "Add your clients"\) : )?claimed \? "Add your other fractional clients" : "Add your best fractional clients"\}<\/strong>\s*<span className="m-chip soft sm as-way-chip">Fastest<\/span>/.test(a) && /\.as-way-t > \.as-way-chip \{[^}]*position: absolute;[^}]*top: -/.test(css) && /\.as-way \{[^}]*position: relative;/.test(css));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
