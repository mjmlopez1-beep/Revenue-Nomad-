/**
 * The earn buttons (owner 2026-12-05: "Most buttons are fine already but the add credit are ugly"): every button that
 * earns a credit is one button, a quiet lime wash with a small flat credit coin, in app/globals.css ("earn buttons").
 *
 *   npx tsx scripts/test-earn-buttons.mts      in process, no server
 *
 * Checks:
 *   - earnMark sets the coin from the amount (owner, then "it should just show +1 credit"): +1 credit, +3 credits, a
 *     pending +1 credit, none when nothing is earned; the words name the action, the name adds "plus 1 credit"
 *   - one look for .m-give, .hn-earn, .ppl-earn and .pb-earn (owner, then "clean and sleek"): the app's button box (44
 *     tall, 36 in a dense desktop row, 44 on a phone, 10px corners, 600), a quiet wash with a hairline, never filled lime,
 *     words that wrap on a phone, tone shifts for hover and press, a keyboard ring, a dark theme of its own
 *   - the coin is the same on every earn button, the add-confirm sheet's +1 per row and the add form's +1; hollow when
 *     pending or not ticked; evergreen on the sheet's lime total
 *   - no page draws its own earn chip any more (the old dashed, neon mint and gold looks are gone)
 *   - every earn button in the components carries its coin from its amount, and none says "earn" in its words
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const src = (f: string) => readFileSync(join(ROOT, f), "utf8");
let pass = 0;
let fail = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `\n     ${JSON.stringify(detail).slice(0, 400)}`}`);
  }
};

// Owner 2026-12-05: "Instead of earn 1 credit it should just show +1 credit". The coin reads +1 credit, set from the
// amount the button pays (never parsed from words); the words name the action; the accessible name says the plus.
const { earnMark, earnAmt, withPlus } = await import("../app/post/ui3/personModel");
const AC = await import("../app/post/ui3/addConfirmModel");
check("earnMark: 1 credit is a +1 credit coin, the name says plus 1 credit", JSON.stringify(earnMark({ credits: 1 }, "Add them")) === '{"data-earn":"1 credit","aria-label":"Add them, plus 1 credit"}', earnMark({ credits: 1 }, "Add them"));
check("earnMark: 3 credits is a +3 credits coin", JSON.stringify(earnMark({ credits: 3 }, "Add to Merlin")) === '{"data-earn":"3 credits","aria-label":"Add to Merlin, plus 3 credits"}');
const later = earnMark(earnAmt("later"), "Confirm it");
check("earnMark: once it's checked is a hollow +1 credit coin, said in its tooltip and its name", later["data-earn"] === "1 credit" && later["data-later"] === "" && /once your own seat here is checked/.test(later.title ?? "") && later["aria-label"] === "Confirm it, plus 1 credit once it's checked", later);
check("earnMark: nothing earned, no coin, the plain name", JSON.stringify(earnMark(null, "Enrich")) === '{"aria-label":"Enrich"}' && JSON.stringify(earnMark(null)) === "{}" && JSON.stringify(earnMark({ credits: 0 }, "Add")) === '{"aria-label":"Add"}' && earnAmt(null) === null);
check("withPlus: the words, then the plus", withPlus("Add them", { credits: 2 }) === "Add them, plus 2 credits" && withPlus("Add them", null) === "Add them");
const cb = AC.confirmButton({ n: 3, credits: 3, later: false } as never);
check("the add-confirm sheet's main button: Add to Merlin, its coin +3 credits", cb.words === "Add to Merlin" && cb.amt?.credits === 3, cb);
const ban = [["app/post/ui3/CompanyPeople.tsx"], ["app/post/ui3/PersonCard.tsx"], ["app/post/clay/Clay.tsx"], ["app/post/ui3/Company.tsx"], ["app/post/NoEmail.tsx"], ["app/post/PersonBubble.tsx"], ["app/post/ui3/AddConfirm.tsx"], ["app/post/ui3/addConfirmModel.ts"], ["app/post/people/People.tsx"], ["app/post/hiring/HiringNow.tsx"]].map(([f]) => f).filter((f) => /[A-Za-z]\$?\{?[^\n]*, (earn \d|\$\{EARN_WORDS)|"[^"\n]*, earn \d credit|EARN_WORDS\[/.test(src(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
check("no earn button says 'earn' in its words any more", ban.length === 0, ban);

const g = src("app/globals.css");
const at = g.indexOf("/* ---------- earn buttons");
const css = at >= 0 ? g.slice(at) : "";
check("globals.css has the earn buttons section", at >= 0);
const base = css.match(/:is\(\.m-give, \.hn-earn, \.ppl-earn, \.pb-earn\) \{[^}]*\}/)?.[0] ?? "";
check("one button: the app's box (44 tall, 10px corners, 15px at 600), a quiet wash, a hairline, evergreen words, no border", /background: var\(--earn-wash\)/.test(base) && /border: 0;/.test(base) && /box-shadow: inset 0 0 0 1px var\(--earn-hair\)/.test(base) && /color: var\(--earn-ink\)/.test(base) && /border-radius: 10px/.test(base) && /min-height: 44px/.test(base) && /font-size: var\(--m-fs-16\)/.test(base) && /font-weight: 600/.test(base), base);
check("never filled lime: the screen's one primary stays the only lime button", !/background: var\(--(volt|earn)\);/.test(base) && /--earn-wash: color-mix\(in srgb, var\(--earn\) 14%/.test(css));
check("transitions of 140ms on the button, tone only", /transition: background-color 140ms ease, box-shadow 140ms ease;/.test(base));
check("hover and press are tone shifts (no lift, no shadow), the keyboard gets a ring", /:hover:not\(:disabled\) \{\s*background: var\(--earn-wash-hi\);\s*\}/.test(css) && /:active:not\(:disabled\) \{\s*background: var\(--earn-wash-lo\);\s*\}/.test(css) && !/translateY/.test(css) && /\[class\]:focus-visible \{\s*outline: 2px solid var\(--earn-ink\);\s*outline-offset: 2px;\s*border-radius: 10px;/.test(css));
check("no motion under prefers-reduced-motion", /@media \(prefers-reduced-motion: reduce\) \{\s*:is\(\.m-give, \.hn-earn, \.ppl-earn, \.pb-earn\) \{\s*transition: none;/.test(css));
check("every earn button 44 on a phone, with words that wrap", /@media \(max-width: 767px\) \{\s*:is\(\.m-give, \.hn-earn, \.ppl-earn, \.pb-earn\) \{\s*min-height: 44px;[^}]*white-space: normal;/.test(css));
// Owner 2026-12-05, the company page's fit table: "this enrich button looks terrible on the page". In a table or fact row
// the earn action is part of the row: words at the row's size on its baseline, underlined, a smaller coin, no fill or edge,
// and the 44 target is padding behind the words (cancelled by a negative margin), so the row keeps its height.
const inrow = css.match(/:is\(\.m-give\.sm, \.pc-dl dd \.m-give\) \{[^}]*\}/)?.[0] ?? "";
check("in a table or fact row: inline words at the row's size, underlined, no fill, no edge", /display: inline-block;/.test(inrow) && /font-size: inherit;/.test(inrow) && /vertical-align: baseline;/.test(inrow) && /background: none;/.test(inrow) && /box-shadow: none;/.test(inrow) && /text-decoration: underline;/.test(inrow), inrow);
check("in a row the 44 target is padding behind the words, the row keeps its height", /padding: 12px 4px;\s*margin: -12px -4px;/.test(inrow) && /line-height: 20px;/.test(inrow) && /@media \(max-width: 767px\) \{[\s\S]*?:is\(\.m-give\.sm, \.pc-dl dd \.m-give\) \{\s*min-height: 44px;/.test(css));
check("in a row the coin is smaller and the plus icon goes", /:is\(\.m-give\.sm, \.pc-dl dd \.m-give\)\[data-earn\]::before \{[^}]*height: 17px;/.test(css) && /:is\(\.m-give\.sm, \.pc-dl dd \.m-give\) svg \{\s*display: none;/.test(css));
check("a missing fact: Add in its row, with what it earns", /<FactCell t=\{t\} cell=\{cell\} \/>/.test(src("app/post/ui3/company/Cards.tsx")) && /<AddBtn label="Add" what=\{`who leads/.test(src("app/post/ui3/company/Cards.tsx")));
// Owner, Dec 30, 2026: on a company's page and a person's card, every button that adds is a missing fact's dashed "+ Add +1".
for (const f of ["app/post/ui3/company/People.tsx", "app/post/ui3/company/Cards.tsx", "app/post/ui3/CompanyPeople.tsx", "app/post/ui3/PersonCard.tsx", "app/post/clay/Clay.tsx", "app/post/company/CompanyPage.tsx"]) {
  const adds = [...src(f).matchAll(/<button\b(?:(?!<\/button>)[\s\S])*<\/button>/g)].map((m) => m[0]).filter((b) => /className="(m-give|btn)\b/.test(b) && /earnMark\(/.test(b) && />\s*(<Ic n="plus" \/>\s*)?\+? ?(Add|\{)/.test(b) && !/Confirm/.test(b));
  check(`${f}: no Add for a credit has another look`, !adds.length, adds);
}
// One look (task 196): the brand's light skin is the only one, so the coin stays lime and no dark override recolours it.
check("the brand's light skin keeps lime: the coin is the volt, and no dark theme recolours it", /--earn: var\(--volt\);/.test(css) && !/\.ui3:not\(\[data-skin="merlin"\]\)/.test(css) && !/--earn: #8fdcb9;/.test(css));
check("the coin: the button's own number, read aloud as nothing extra", /content: "\+" attr\(data-earn\) \/ "";/.test(css));
check("the coin replaces the plus icon", /\[data-earn\] > svg:first-child \{\s*display: none;/.test(css));
check("one small flat coin for the earn buttons, the sheet's +1 per row and the add form's +1", /\[data-earn\]::before,\s*\.ac-plus,\s*\.tp-plus1 \{[^}]*height: 20px;[^}]*border-radius: 999px;\s*background: var\(--earn\);/.test(css) && !/gradient/.test(css));
check("pending and unticked coins are hollow", /\[data-later\]::before,\s*\.m-give\.later\[data-earn\]::before \{\s*background: transparent;/.test(css) && /\.ac-plus\.off \{\s*background: transparent;/.test(css));
check("on the sheet's lime total the coin is evergreen", /\.btn\[data-earn\]:not\(\[aria-busy="true"\]\)::before \{\s*background: var\(--pine\);/.test(css));

// No page draws its own earn chip any more.
const own: [string, RegExp][] = [
  ["app/post/ui3/pages.css", /^\.ui3 \.m-give\b/m],
  ["app/post/hiring/hiring.css", /\.hn-earn \{[^}]*(background|border|dashed)/],
  ["app/post/people/people.css", /\.ppl-earn \{[^}]*(background|border|#2ee59d)/],
  ["app/post/personBubble.css", /\.pb-earn \{[^}]*(background|border|#2ee59d)/],
  ["app/post/ui3/addConfirm.css", /^\.ac-plus\b/m],
  ["app/post/post.css", /\.tp-plus1 \{/],
];
for (const [f, re] of own) check(`${f}: draws no earn chip of its own`, !re.test(src(f)));

// Every earn button carries its coin from its amount.
const users: [string, number][] = [
  // The one scroll (owner, Dec 22, 2026): the page's earn buttons are in company/ now, each said once.
  ["app/post/ui3/CompanyPeople.tsx", 1],
  ["app/post/ui3/company/People.tsx", 2],
  ["app/post/ui3/PersonCard.tsx", 9],
  ["app/post/clay/Clay.tsx", 1],
  ["app/post/NoEmail.tsx", 1],
  ["app/post/PersonBubble.tsx", 1],
  ["app/post/ui3/AddConfirm.tsx", 1],
  ["app/post/company/CompanyPage.tsx", 1],
];
for (const [f, n] of users) {
  const s = src(f);
  const got = (s.match(/\{\.\.\.(\(busy \? \{\} : )?earnMark\(|\{\.\.\.\((v\.confirm === "free" \? \{\} : |i \? )earnMark\(/g) ?? []).length;
  check(`${f}: ${n} earn button(s) carry the coin from their amount`, got === n, got);
}
// Hiring now's redesign (owner-approved mockups, Dec 21, 2026) has no earn chip: its cards are short, and adding a fact
// lives on the company page the drawer opens.
check("Hiring now has no earn chip and no earn word", !/hn-earn|earnMark|data-earn/.test(src("app/post/hiring/HiringNow.tsx")));
check("People's earn chip: a +1 credit coin, Add a person", /<CreditButton earn=\{1\} aria-label="Add a person, plus 1 credit" onClick=\{\(\) => c\.openAdd\(\{ mode: "person" \}\)\}>\s*Add a person\n/.test(src("app/post/people/People.tsx")) && /className=\{`ppl-earn/.test(src("app/post/CreditButton.tsx")));
// Owner, Dec 23, 2026: an email or phone's Unlock is Add a person's own button, its pill without the plus.
check("a locked email or phone is the same component: a pill with its cost and no plus, then Unlock", /<CreditButton\s+cost=\{later \? null : CONTACT_PRICE\}/.test(src("app/post/ui.tsx")) && /\.ppl-earn\[data-cost\]::before \{\s*content: attr\(data-cost\);/.test(css) && /\.ppl-earn\[data-cost\]::before,\s*:is\([^)]*\)\[data-earn\]::before,/.test(css) && !/background|border|box-shadow|color: var\(--(earn|volt)/.test(src("app/post/contactUnlock.css").replace(/\/\*[\s\S]*?\*\//g, "").match(/\.cu-btn \{[^}]*\}/g)?.join("") ?? "background"));
check("the coin fits +1 credit on one line", /\.tp-plus1 \{[^}]*padding: 0 7px;[^}]*white-space: nowrap;/.test(css));
check("the add-their-email button is the earn chip in the new design", /className=\{btn\.startsWith\("m-btn"\) \? "m-give" : btn\}/.test(src("app/post/NoEmail.tsx")));

console.log(`\nearn buttons: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
