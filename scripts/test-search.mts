/**
 * What search and answer engines read on the homepage (lib/searchData.ts): the labels are valid, carry the plan's own prices and
 * nothing about a member; the owner codes print only when they are set and look like one; the rates pages are linked.
 */
import { readFileSync, readdirSync } from "node:fs";
import { ownerTags, searchData } from "../lib/searchData";
import { PRICES } from "../lib/billing/rules";
import { PUBLIC_TITLE } from "../app/landing/title";
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, at?: unknown) => (ok ? (pass++, console.log(`PASS ${n}`)) : (fail++, console.log(`FAIL ${n}: ${JSON.stringify(at)}`)));
const raw = searchData();
const g = JSON.parse(raw)["@graph"] as any[];
const app = g.find((x) => x["@type"] === "SoftwareApplication");
check("the labels name Merlin, its maker and the site", g.length === 3 && app.name === "Merlin by Revenue Nomad" && g[0].name === "Revenue Nomad", g);
check("the prices are the plan's own", app.offers.map((o: any) => o.price).join() === `0,${PRICES.month}`, app.offers);
check("nothing in them can end the script tag", !raw.includes("<"));
check("no rating or review is claimed", !/aggregateRating|"Review"|reviewRating/i.test(raw));
check("no codes set: none printed", ownerTags({}) === undefined);
check("both codes print under their own names", JSON.stringify(ownerTags({ RN_GOOGLE_SITE_CODE: " abcDEF_123-456 ", RN_BING_SITE_CODE: "0123456789ABCDEF" })) === JSON.stringify({ google: "abcDEF_123-456", other: { "msvalidate.01": "0123456789ABCDEF" } }));
check("a pasted tag or a stray word is not a code", ownerTags({ RN_GOOGLE_SITE_CODE: '<meta name="x">', RN_BING_SITE_CODE: "no" }) === undefined);
check("the title says the name people search and fits a result", /^Merlin by Revenue Nomad/.test(PUBLIC_TITLE) && PUBLIC_TITLE.length <= 65, PUBLIC_TITLE.length);
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
check("the homepage links to the rates pages", /<a href="\/rates">Fractional rates<\/a>/.test(src("app/landing/skin/SkinLanding.tsx")));
check("only a visitor's page carries the labels", /if \(start !== "landing"\) return root;/.test(src("app/page.tsx")));
const keys = readdirSync(new URL("../public", import.meta.url)).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
check("one key file for Bing's index notice, holding its own name", keys.length === 1 && src(`public/${keys[0]}`) === keys[0].slice(0, 32), keys);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
