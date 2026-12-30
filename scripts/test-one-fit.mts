/**
 * One rule says whether a company fits an ideal client (lib/idealClient.ts), on every page, and every line about it says only
 * what is known: an ideal client is what a member looks for, never proof that they have clients.
 *
 *   npx tsx scripts/test-one-fit.mts      exits 1 on any failure
 */
import { readFileSync } from "node:fs";
import { ask } from "../lib/ask";
import { crystalFits, type FitFacts } from "../lib/idealClient";
import { fitsIcp, type ClientCo, type Clients } from "../lib/fractionalsCore";
import { headline } from "../app/post/fractionalsModel";
import { agoWords as uiAgo } from "../app/post/ui3/model";
import { daysSince } from "../lib/localDay";
import { agoWords } from "../lib/roleDates";
import { sigAgeDays } from "../lib/radar/types";
import { fractionalsHead } from "../app/post/ui3/work/community/heads";

let failed = 0;
let passed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
};
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const cos: (ClientCo & { n: string })[] = [
  { n: "the same industry", industry: "SaaS", employees: "51–200", revenue: null, country: "USA" },
  { n: "a related industry", industry: "Enterprise Software", employees: "51–200", revenue: null, country: "United States" },
  { n: "another industry", industry: "Law Firms & Legal Departments", employees: "51–200", revenue: null, country: "United States" },
  { n: "another size", industry: "SaaS", employees: "1,001+", revenue: null, country: "United States" },
  { n: "size not on file", industry: "SaaS", employees: null, revenue: null, country: null },
  { n: "nothing on file", industry: null, employees: null, revenue: null, country: null },
];
const one = (v: string | null) => (v ? [v] : []);
for (const c of cos) {
  const facts: FitFacts = { industries: one(c.industry), employees: one(c.employees), revenue: one(c.revenue), countries: one(c.country) };
  const seats: Clients = { from: "seats", industries: [], employees: [], revenue: [], countries: [] };
  check(`a fractional's company with ${c.n} fits as it does in Companies`, fitsIcp(icp, seats, [c]) === crystalFits(icp, facts), { here: fitsIcp(icp, seats, [c]), there: crystalFits(icp, facts) });
}
const stated = (industries: string[], employees: string[] = []): Clients => ({ from: "stated", industries, employees, revenue: [], countries: [] });
check("a fractional who says Enterprise Software meets an ideal client of SaaS", fitsIcp(icp, stated(["Enterprise Software"]), []));
check("another size said by both still rules it out", !fitsIcp(icp, stated(["SaaS"], ["1,001+"]), []));
check("no part in common is no fit", !fitsIcp(icp, stated([]), []));
check("no ideal client: nothing to fit", fitsIcp(null, null, []));
check("who to pass a lead to reads the same rule", /const fits = crystalFits\(icp, facts\);/.test(src("lib/peers.ts")));
check("partner seats read the same rule", /PARTNER_KEYS\.some\(\(k\) => criterion\(/.test(src("lib/table.ts")) && !/const conflicts = \(want/.test(src("lib/table.ts")));

/* One number for one set of words */
check("set-up's \"fit your ideal client\" is Companies' own count", /return icpFitCount\(infos, icp\);/.test(src("app/onboard/AutoSetup.tsx")) && !/targetFits/.test(src("app/onboard/AutoSetup.tsx")));
check("the full table's tabs count the rows its own rule lists", /const n = \(t: RecordType\) => \(scoped \? .*filter\(\(r\) => !icpOnly \|\| fitsIcp\(me\.icp, r\.i\.c\)\)\.length/.test(src("app/post/workbench/CompaniesWorkbench.tsx")));

const p = ask("US SaaS companies with 51 to 200 employees hiring a sales leader", { companies: [] } as never);
check("a search for SaaS says SaaS back", p.explain.some((x) => x === "Industry: SaaS and other software"), p.explain);

const recs = Array.from({ length: 3 }, (_, k) => ({ id: `f${k}`, fits: true, onMerlin: k === 0 }));
check("the Fractionals line claims no clients for the member", headline(recs as never, true) === "3 fractionals work with your kind of company. 1 is on Merlin.", headline(recs as never, true));
const h = fractionalsHead({ view: "same", scoped: true, rows: 417 } as never);
check("nor does its page's headline", h === "417 fractionals work with your kind of company.", h);
for (const f of ["app/post/ui3/work/community/new/Referrals3.tsx", "app/post/ui3/work/community/new/Partners3.tsx", "app/post/fractionals/FractionalsPage.tsx", "app/post/fractionalsModel.ts", "app/post/ui3/work/community/FractionalsView.tsx", "app/post/messages/m2/doors2.ts", "app/post/Messages.tsx", "lib/peers.ts"])
  check(`${f}: no line says "your clients" from an ideal client`, !/like your clients|same clients as you|clients like yours|same kind of clients? as you|serves the same kind/i.test(src(f)));
check("a contact Merlin can't grade is \"In your contacts\", never Cold", /\(w \? WARM_WORD\[w\] : "In your contacts"\)/.test(src("app/post/network/ConnectPanel.tsx")));
/* One age for one signal, morning and evening */
const D = (h: number) => new Date(2026, 11, 14, h, 5).getTime();
const ages = [1, 9, 13, 23].map((h) => [daysSince("2026-12-04", D(h)), agoWords("2026-12-04", D(h)), sigAgeDays("2026-12-04", "2026-12-14")]);
check("a signal is 10 days old at every hour of the day, on every page", ages.every(([a, b, c]) => a === 10 && b === "10 days ago" && c === 10), ages);
check("yesterday's is yesterday's all day", [1, 13, 23].every((h) => uiAgo("2026-12-13", D(h)) === "Yesterday" && agoWords("2026-12-13", D(h)) === "yesterday"));
check("a move's own words count the same way", /const d = daysSince\(/.test(src("lib/opportunity.ts")));
check("Companies, People and Seats each open on their own start: no filter, sort or view of the last one", /const freshList = [\s\S]{0,160}setFilters\(defaultsFor\(me\)\.f\);\s+setSort\(null\);\s+setTabPicked\("all"\);/.test(src("app/post/TradingPost.tsx")) && !/setTabPicked\(listTab\)/.test(src("app/post/TradingPost.tsx")));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
