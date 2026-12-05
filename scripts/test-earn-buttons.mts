/**
 * The earn buttons (owner 2026-12-05: "Most buttons are fine already but the add credit are ugly"): every button that
 * earns a credit is one button, a quiet lime wash with a small flat credit coin, in app/globals.css ("earn buttons").
 *
 *   npx tsx scripts/test-earn-buttons.mts      in process, no server
 *
 * Checks:
 *   - earnMark reads the coin from the button's own words: +1, +3, a pending +1, none when the words earn nothing
 *   - one look for .m-give, .hn-earn, .ppl-earn and .pb-earn (owner, then "clean and sleek"): the app's button box (44
 *     tall, 36 in a dense desktop row, 44 on a phone, 10px corners, 600), a quiet wash with a hairline, never filled lime,
 *     words that wrap on a phone, tone shifts for hover and press, a keyboard ring, a dark theme of its own
 *   - the coin is the same on every earn button, the add-confirm sheet's +1 per row and the add form's +1; hollow when
 *     pending or not ticked; evergreen on the sheet's lime total
 *   - no page draws its own earn chip any more (the old dashed, neon mint and gold looks are gone)
 *   - every earn button in the components carries its coin from its words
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

const { earnMark, EARN_WORDS } = await import("../app/post/ui3/personModel");
check("earnMark: earn 1 credit is a +1 coin", JSON.stringify(earnMark(`Add them, ${EARN_WORDS.credit}`)) === '{"data-earn":"1"}');
check("earnMark: earn 3 credits is a +3 coin", JSON.stringify(earnMark("Add to Merlin, earn 3 credits")) === '{"data-earn":"3"}');
check("earnMark: once it's checked is a pending coin", JSON.stringify(earnMark(`Confirm it, ${EARN_WORDS.later}`)) === '{"data-earn":"1","data-later":""}');
check("earnMark: words that earn nothing carry no coin", JSON.stringify(earnMark("Add to Merlin")) === "{}" && JSON.stringify(earnMark("")) === "{}" && JSON.stringify(earnMark(null)) === "{}" && JSON.stringify(earnMark("Enrich")) === "{}");
check("earnMark: never a coin from words that only mention credits", JSON.stringify(earnMark("You've earned today's 25 credits")) === "{}");

const g = src("app/globals.css");
const at = g.indexOf("/* ---------- earn buttons");
const css = at >= 0 ? g.slice(at) : "";
check("globals.css has the earn buttons section", at >= 0);
const base = css.match(/:is\(\.m-give, \.hn-earn, \.ppl-earn, \.pb-earn\) \{[^}]*\}/)?.[0] ?? "";
check("one button: the app's box (44 tall, 10px corners, 15px at 600), a quiet wash, a hairline, evergreen words, no border", /background: var\(--earn-wash\)/.test(base) && /border: 0;/.test(base) && /box-shadow: inset 0 0 0 1px var\(--earn-hair\)/.test(base) && /color: var\(--earn-ink\)/.test(base) && /border-radius: 10px/.test(base) && /min-height: 44px/.test(base) && /font-size: 15px/.test(base) && /font-weight: 600/.test(base), base);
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
check("the fit table: Not on file · Enrich, on one line of words", /\{NOT_ON_FILE\}\s*\{" · "\}\s*<EnrichBtn/.test(src("app/post/ui3/Company.tsx")) && /className="m-give sm"/.test(src("app/post/ui3/Company.tsx")));
check("the dark theme has its own coin and wash, the brand's light skin keeps lime", /:root\[data-theme="dark"\] \.ui3:not\(\[data-skin="merlin"\]\) \{\s*--earn: #8fdcb9;/.test(css) && /prefers-color-scheme: dark/.test(css));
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

// Every earn button carries its coin from its words.
const users: [string, number][] = [
  ["app/post/ui3/CompanyPeople.tsx", 4],
  ["app/post/ui3/PersonCard.tsx", 9],
  ["app/post/clay/Clay.tsx", 1],
  ["app/post/ui3/Company.tsx", 1],
  ["app/post/NoEmail.tsx", 1],
  ["app/post/PersonBubble.tsx", 1],
  ["app/post/ui3/AddConfirm.tsx", 1],
];
for (const [f, n] of users) {
  const s = src(f);
  const got = (s.match(/\{\.\.\.(\(busy \? \{\} : )?earnMark\(|\{\.\.\.\(v\.confirm === "free" \? \{\} : earnMark\(/g) ?? []).length;
  check(`${f}: ${n} earn button(s) carry the coin from their words`, got === n, got);
}
check("Hiring now's two earn chips carry +1, as their words say", (src("app/post/hiring/HiringNow.tsx") + src("app/post/hiring/RoleDrawer.tsx")).match(/className="hn-earn" data-earn="1"/g)?.length === 2);
check("People's earn chip: +1 coin, the words without a second plus", /className="ppl-earn" data-earn="1" onClick=\{\(\) => c\.openAdd\(\{ mode: "person" \}\)\}>\s*Add a person, earn 1 credit/.test(src("app/post/people/People.tsx")));
check("the add-their-email button is the earn chip in the new design", /className=\{btn\.startsWith\("m-btn"\) \? "m-give" : btn\}/.test(src("app/post/NoEmail.tsx")));

console.log(`\nearn buttons: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
