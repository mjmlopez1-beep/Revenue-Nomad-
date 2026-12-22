/**
 * The owner's Crystal Ball and company record beta notes (2026-12-03, branch beta-cb). Pure functions and the page
 * source, in process; nothing leaves the machine.
 *
 *   npx tsx scripts/test-crystal-beta.mts      exits 1 on any failure
 *
 * Covered:
 *   1. The whole card opens the record: the name button is a stretched link over the card (op-hit, its ::after), with
 *      its own label for keyboard and screen readers, and every other control on the card sits above it.
 *   2. Every signal chip explains itself: each kind of signal and each strength has one plain sentence (no em dash, no
 *      AI words), its own color, a tooltip on hover, focus and tap, and the legend lists them all. Chip text passes
 *      4.5:1 contrast on its fill, in light and dark.
 *   3. Logos: a homepage icon on the brand's own asset domain counts (dropbox.com's icon lives on dropboxstatic.com), a
 *      lookalike or any other host never does; the tile falls back to initials, never a blank.
 *   4. Warm paths empty: "Nobody you know is here yet." with "Connect your network" (a button in 2 to 4 words, owner, Dec 6, 2026), which
 *      opens the existing import picker (Google, the LinkedIn file, a contacts file) and the member's own Claude or
 *      ChatGPT (Agent access). Every empty state on the record ends in a button.
 *   5. Who decides here: the likely hiring manager from leaders on file only (the head of the function the open roles
 *      are in, else the CEO), never a guessed name; with nobody on file, Find on LinkedIn and Add the leader you know.
 *   6. Open roles: each with its posting link, posted date, function and seniority.
 *   7. No 404 on the record: every link out is built from a checked address (the site's front page, the LinkedIn company
 *      page's people), never a deep page that may have moved; Website and LinkedIn are labelled as what they are.
 */
import { readFileSync } from "node:fs";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let failures = 0;
let passes = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passes++;
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail === undefined ? "" : `\n       ${JSON.stringify(detail).slice(0, 400)}`}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const AI_WORDS = /\b(AI|agent|agents|LLM|tokens?)\b/;

const crystal = src("app/post/ui3/Crystal.tsx");
const css = src("app/post/ui3/crystal.css");
const people = src("app/post/ui3/CompanyPeople.tsx");
const company = src("app/post/ui3/Company.tsx");
const page = src("app/post/company/CompanyPage.tsx");
const leads = src("app/post/company/sections/Leads.tsx");
const picker = src("app/post/ui3/ImportPicker.tsx");

/* ---------- 1. the whole card opens the record ---------- */
console.log("\n1. The whole card opens the record");
check("the card's name button is the card's link (op-hit, data-card-open) with a label of its own", /className="m-co op-hit"/.test(crystal) && /data-card-open/.test(crystal) && /aria-label=\{`Open \$\{/.test(crystal));
check("its hit area covers the whole card (::after, inset 0, over a positioned card body)", /\.op \.op-hit::after \{[^}]*content: "";[^}]*position: absolute;[^}]*inset: 0;/.test(css) && /\.op \.op-main \{[^}]*position: relative;[^}]*cursor: pointer;/.test(css));
check("every other control on the card sits above it, so it does its own thing", /\.op \.op-main :is\(button:not\(\.op-hit\), a, \.cbs, \.m-fitw, \.pc-btn\) \{ position: relative; z-index: 1; \}/.test(css));
check("a keyboard focus ring on the card when its link has focus", /\.op-main:has\(\.op-hit:focus-visible\)/.test(css));
check("a signal chip's tap never also opens the card (stopPropagation)", /data-sig-chip[\s\S]{0,400}stopPropagation|stopPropagation[\s\S]{0,400}data-sig-chip/.test(crystal));

/* ---------- 2. every chip explains itself ---------- */
console.log("\n2. Every signal chip explains itself");
const SW = await import("../app/post/ui3/signalWords.ts");
const groups = Object.keys(SW.GROUP_WORD) as (keyof typeof SW.GROUP_WORD)[];
check("every kind of signal has a word, a sentence and a color", groups.length === 7 && groups.every((g) => SW.GROUP_WORD[g] && SW.GROUP_HELP[g] && SW.GROUP_TONE[g]), groups);
check("every kind has its own color", new Set(groups.map((g) => SW.GROUP_TONE[g])).size === groups.length, SW.GROUP_TONE);
check("every strength has its sentence, starting with its own word on the one scale (Likely: High)", SW.STRENGTHS.length === 3 && SW.STRENGTHS.every((s) => SW.STRENGTH_HELP[s].startsWith(`Likely: ${s}. `)));
const sentences = [...groups.map((g) => SW.GROUP_HELP[g]), ...SW.STRENGTHS.map((s) => SW.STRENGTH_HELP[s])];
check("each is one plain sentence or two: no em dash, no AI words, ends in a full stop", sentences.every((t) => !/[—–]/.test(t) && !AI_WORDS.test(t) && /\.$/.test(t) && t.length <= 160), sentences.filter((t) => /[—–]/.test(t) || AI_WORDS.test(t) || !/\.$/.test(t) || t.length > 160));
check("the chip is a button with a tooltip it describes itself by (role=tooltip, aria-describedby, data-sig-help)", /className="cbs-b"/.test(crystal) && /role="tooltip"/.test(crystal) && /aria-describedby=/.test(crystal) && /data-sig-help/.test(crystal) && /data-sig-chip/.test(crystal));
check("the tooltip shows on hover, on keyboard focus and on a tap", /\.cbs:hover \.cbs-tip, \.u3p \.cbs:focus-within \.cbs-tip, \.u3p \.cbs\.on \.cbs-tip/.test(css));
check("cards show the strength chip and the kind chip, each with its sentence", /<Strength row=\{/.test(crystal) && /<KindChip group=\{/.test(crystal) && /GROUP_HELP\[/.test(crystal) && /STRENGTH_HELP\[/.test(crystal));
check("the legend (What the signals mean) lists every strength and kind, with the same sentences", /data-signal-key/.test(crystal) && /What the signals mean/.test(crystal) && /STRENGTHS\.map/.test(crystal));
check("the chip classes never collide with the signing page's global .sg (min-height 100vh): Crystal Ball's chips are .cbs", !/\.sg[\s,{:.-]/.test(css) && !/className=\{?[`"]sg[ "`-]/.test(crystal));
check("each kind's chip color is defined (.cbs-<tone>)", ["gold", "moss", "plum", "sky", "ever", "lime", "coral"].every((t) => new RegExp(`\\.cbs-${t} \\{ --sg-bg: var\\(--sg-${t}-bg\\)`).test(css)));
// Contrast: the chip's text on its fill, in light and in dark (WCAG AA, 4.5:1 for small text).
const lum = (hex: string) => {
  const n = hex.replace("#", "");
  const c = [0, 2, 4].map((k) => parseInt(n.slice(k, k + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const varsIn = (block: string) => Object.fromEntries([...block.matchAll(/--(sg-[a-z]+-[a-z]+): (#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
const light = varsIn(css.slice(css.indexOf(".u3p {"), css.indexOf("@media (prefers-color-scheme: dark)")));
const dark = { ...light, ...varsIn(css.slice(css.indexOf(':root[data-theme="dark"]'), css.indexOf("/* ---------- a chip"))) };
const pairs = ["gold", "moss", "plum", "sky", "ever", "lime", "coral", "strong", "building"];
const low = (v: Record<string, string>) => pairs.filter((t) => v[`sg-${t}-ink`] && v[`sg-${t}-bg`] && ratio(v[`sg-${t}-ink`], v[`sg-${t}-bg`]) < 4.5).map((t) => [t, ratio(v[`sg-${t}-ink`], v[`sg-${t}-bg`]).toFixed(2)]);
check("every chip's text passes 4.5:1 on its fill, in light", pairs.every((t) => light[`sg-${t}-ink`]) && low(light).length === 0, low(light));
check("and in dark", low(dark).length === 0, low(dark));
check("Early (an outline chip) reads on the page in light", ratio(light["sg-early-ink"], "#f3efe6") >= 4.5);

/* ---------- 3. logos ---------- */
console.log("\n3. Logos load, or a clean initials tile");
const LG = await import("../lib/logo.ts");
check("dropbox.com: its declared icon on dropboxstatic.com counts as its own", LG.brandAsset("https://cfl.dropboxstatic.com/static/metaserver/static/images/favicon.ico", "dropbox.com"));
check("other brand asset hosts the same way (cdn, assets)", LG.brandAsset("https://a.acmecdn.com/i.png", "acme.io") && LG.brandAsset("https://x.globexassets.net/f.ico", "www.globex.com"));
check("never another company's host, a lookalike, a short brand, or a non-web address", !LG.brandAsset("https://evil.com/favicon.ico", "dropbox.com") && !LG.brandAsset("https://dropbox-login.com/f.ico", "dropbox.com") && !LG.brandAsset("https://boxstatic.com/f.ico", "box.com") && !LG.brandAsset("javascript:alert(1)", "dropbox.com") && !LG.brandAsset("https://dropbox.com/f.ico", "dropbox.com"));
const logoSrc = src("lib/logo.ts");
check("only a homepage-declared icon may use it (manifests stay on the site)", /const declared = \(c[^)]*\) => mine\(c\) \|\| brandAsset\(c\.url, domain\);/.test(logoSrc) && /\.filter\(declared\)/.test(logoSrc));

/* ---------- 4. warm paths empty ---------- */
console.log("\n4. An empty warm-paths state shows the connect button");
check("the button, as the owner wrote it", /data-connect-contacts[\s\S]{0,80}?<Ic n="plus" \/>\s*Connect your network\s*</.test(people));
check("the company page: with nobody the member knows there, Connect your network", /const knowsNobody = [^\n]*r\.kind === "via" \|\| r\.x\?\.k/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")) && /knowsNobody \? <ConnectContacts/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
check("the button opens the existing import picker, with the member's own Claude or ChatGPT", /<ImportPicker assistant title="Connect your network"/.test(people) && /data-connect-contacts/.test(people));
check("the picker: Google, the LinkedIn file and a contacts file (as before), plus Agent access when asked", /IMPORT_SOURCES\.map/.test(picker) && /\{assistant && \(/.test(picker) && /c\.openPage\("agent"\)/.test(picker) && /Your Claude or ChatGPT/.test(picker));
check("  never on a locked company", /const knowsNobody = !hidden/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
check("no empty state on the record is words alone: Bring in your contacts (no button) is gone", !/Bring in your contacts to see who you know here\./.test(company) && !/Nobody you know is on file here yet/.test(people));

/* ---------- 5. who decides here ---------- */
console.log("\n5. Who decides here");
const CI = await import("../app/post/ui3/coIntel.ts");
const P = (key: string, title: string, name: string | null = null) => ({ key, name, title, leader: true }) as never;
const ceo = P("r:ceo", "Chief Executive Officer", "Avery Quillon");
const vpm = P("r:vpm", "VP Marketing", "Rowan Ellery");

check("the head of the function the signals point to, at a bigger company", CI.hiringManager([ceo, vpm], "Marketing", "201–500", true).person === vpm);
check("the CEO first at a small company", CI.hiringManager([ceo, vpm], "Marketing", "11–50", true).person === ceo);
const none = CI.hiringManager([], "Marketing", "201–500", true);
check("nobody on file: no person, and the role in words, never a name", none.person === null && none.role === "the head of Marketing, or the CEO" && none.why === "Their open roles are in Marketing.", none);
check("the page says when nobody is on file, and never invents a name", /Nobody is on file at/.test(readFileSync("app/post/ui3/company/pageModel.ts", "utf8")) && /hiringManager\(all, hireFn/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
check("with nobody who decides on file: one Find on LinkedIn (their people, by function), their website when there is no LinkedIn page, and Add a person with its +1 credit coin", /Find who decides on LinkedIn/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")) && /linkedInPeople\(shown\(i\.c\.cells\.linkedin\), hireFn/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")) && /earnMark\(plus, "Add a person"\)/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
check("no role-based Clay finder is claimed (Clay only finds a named person's email)", !/Find with Clay[^"]*decides|Clay.*hiring manager/i.test(people));
check("one list says why each person matters: decides on this hire, you know them, their seat", /decides on this hire/.test(readFileSync("app/post/ui3/company/pageModel.ts", "utf8")) && /you know them/.test(readFileSync("app/post/ui3/company/pageModel.ts", "utf8")) && /seatLineWords/.test(readFileSync("app/post/ui3/company/pageModel.ts", "utf8")));
check("no instruction about things that aren't there (Tap a name)", !/Tap a name/.test(people));
check("linkedInPeople: the company page's people, narrowed by function; never from a person's page", CI.linkedInPeople("https://www.linkedin.com/company/acme/about/", "Marketing") === "https://www.linkedin.com/company/acme/people/?keywords=marketing" && CI.linkedInPeople("https://www.linkedin.com/in/someone") === null && CI.linkedInPeople("") === null);
check("hireFnOf: the function the open roles are in", CI.hireFnOf({ engs: [] } as never, "Sales") === "Sales");

/* ---------- 6. open roles ---------- */
console.log("\n6. Open roles behind the signal");
check("each open role: its title, posted date, function, seniority and its stored posting", ((s) => /openRolesOf\(i\)/.test(s) && /seniorityOf\(r\.title\)/.test(s) && /data-posting/.test(s) && /\? "Posted" : "Seen"\}/.test(s))(readFileSync("app/post/ui3/company/Cards.tsx", "utf8")));
check("Why now lists them", /<WhyNow i=\{i\}[^\n]*roles=\{roles\}/.test(company));
check("a posting link is only ever a checked web address", /href: webLink\(val\(e\.cells\.posting\)\)/.test(src("app/post/ui3/coIntel.ts")));
check("the signals over time are one list of dated lines, newest first (no drawing to crowd)", !/<svg/.test(company) && /mergeHistory\(/.test(readFileSync("app/post/ui3/company/Cards.tsx", "utf8")));

/* ---------- 7. no 404, and links labelled as what they are ---------- */
console.log("\n7. No 404 on the record");
const LD = await import("../app/post/company/sections/Leads.tsx");
check("Why it fits: the source link is the site's front page, never the deep leaders page", LD.siteRoot("https://acme.com/about/leadership-team?x=1") === "https://acme.com/" && LD.siteRoot("javascript:alert(1)") === null && LD.siteRoot(null) === null && /siteRoot\(leads\.fns/.test(leads));
check("Who decides here: no deep team page link (its front page instead)", !/Team page/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")) && /webLink\(shown\(i\.c\.cells\.website\)\)/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
check("only links that are really there (LinkedIn people, website)", /\{find \? \(/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")) && /\{site \? \(/.test(readFileSync("app/post/ui3/company/People.tsx", "utf8")));
check("the record's links say what they are: Website and LinkedIn (no Public company page)", /data-link="website">\s*Website/.test(page) && /data-link="linkedin">\s*LinkedIn/.test(page) && !/Public company page/.test(page));
check("a seat holder's search link is named LinkedIn (was Their public profile): Find <name> on LinkedIn, with the ask drafted (IntroAsk)", /<IntroAsk ui3/.test(people) && /Find \{first\} on LinkedIn/.test(src("app/post/IntroAsk.tsx")) && !/>\s*Their public profile\s*</.test(people));
const steps = CI.noPathSteps({ c: { cells: { website: { s: "value", v: "acme.com" }, linkedin: { s: "value", v: "https://www.linkedin.com/company/acme" } }, leads: null }, engs: [], people: [] } as never, null);
check("noPathSteps labels: Website and LinkedIn: their people", steps.site?.label === "Website" && steps.site.href === "https://acme.com/" && steps.page?.label === "LinkedIn: their people", steps);

/* ---------- copy rules ---------- */
console.log("\nCopy rules");
const lede = /Companies that fit your ideal client profile, where signals show they may be planning or ready for their next fractional hire\./.test(crystal);
check("Crystal Ball's line under the header, as the owner asked", lede);
const strings = (s: string) => [...s.matchAll(/>([^<>{}\n]{4,})</g)].map((m) => m[1]).concat([...s.matchAll(/"([^"\n]{12,})"/g)].map((m) => m[1]));
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const copy = [crystal, people, company, src("app/post/ui3/signalWords.ts")].map(noComments).flatMap(strings);
check("no em dashes in the new words", !copy.some((t) => /—/.test(t)), copy.filter((t) => /—/.test(t)).slice(0, 5));
check("Merlin speaks as Merlin, never we", !copy.some((t) => /\b(we|We|we're|We're|our)\b/.test(t) && !/import|className/.test(t)), copy.filter((t) => /\b(we|We|we're|We're|our)\b/.test(t)).slice(0, 5));

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
