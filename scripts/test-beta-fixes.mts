/**
 * The owner's beta walk (2026-12-03), fixed at the root. In process, no server.
 *  - an ideal client of SaaS meets the related software industries (Enterprise Software, Developer Tools…)
 *  - the strict rules stay: a size or country the ideal client doesn't have still leaves a company out
 *  - Crystal Ball says how many companies hire in the member's function outside their ideal client, with the way to them
 *  - the suggested ideal client carries how the client sells, and Yes adds it
 *  - set-up reads the new member's clients' websites at once (only with RN_ABOUT=1)
 */
import { readFileSync } from "node:fs";
import { criterion, crystalFits, icpSuggestWords } from "../lib/idealClient";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};
const icp = (o: Record<string, string[]>) => ({ industries: [], employees: [], revenue: [], countries: [], ...o }) as never;

check("SaaS meets Enterprise Software", criterion("industries", ["SaaS"], ["Enterprise Software"]) === true);
check("SaaS meets Deep Tech / AI and Developer Tools", criterion("industries", ["SaaS"], ["Deep Tech / AI"]) === true && criterion("industries", ["SaaS"], ["Developer Tools"]) === true);
check("SaaS does not meet Restaurants", criterion("industries", ["SaaS"], ["Restaurants"]) === false);
check("Crystal Ball takes an Enterprise Software company for a SaaS ideal client", crystalFits(icp({ industries: ["SaaS"] }), { industries: ["Enterprise Software"] }));
check("a size the ideal client doesn't have still leaves it out", !crystalFits(icp({ industries: ["SaaS"], revenue: ["$50M+"] }), { industries: ["Enterprise Software"], revenue: ["$1M–$5M"] }));
check("a country the ideal client doesn't have still leaves it out", !crystalFits(icp({ industries: ["SaaS"], countries: ["United States"] }), { industries: ["SaaS"], countries: ["Germany"] }));

const crystal = readFileSync("app/post/ui3/Crystal.tsx", "utf8");
check("Crystal Ball counts companies hiring in the member's function outside the ideal client", /openRole\(i, fn\)\?\.mine/.test(crystal) && /outside your ideal client/.test(crystal));
check("and opens them there, under Role posted (owner, Dec 22, 2026: Hiring now is Crystal Ball's filter)", /onClick=\{\(\) => setKind\("role"\)\}>\s*See them/.test(crystal));

const words = icpSuggestWords({ name: "Northwind", kind: "seat", industry: "SaaS", size: "51–200", country: "United States", sells: ["B2B", "Inside sales"] });
check("the suggested ideal client says how the client sells", /B2B/.test(words) && /Inside sales/.test(words), words);
const table = readFileSync("lib/table.ts", "utf8");
check("Yes adds how the client sells to the ideal client", /SUGGEST_SELL_KEYS\] as const\) if \(sug\.icp\[k\]/.test(table));

const route = readFileSync("app/api/table/route.ts", "utf8");
const run = readFileSync("lib/about/run.ts", "utf8");
// The read goes through lib/worker/dispatch.ts (in the worker when RN_WORKER=1, here otherwise), which calls readClientsNow.
check("set-up's end reads the member's clients' websites", /action\.type === "profile"\) void memberClientIds/.test(route) && /startJob\("about", \{ companyIds/.test(route) && /readClientsNow/.test(readFileSync("lib/worker/dispatch.ts", "utf8")));
check("only with RN_ABOUT=1, only those companies, at most 10", /if \(!aboutEnabled\(\) \|\| !companyIds\.length\) return;/.test(run) && /companyIds: companyIds\.slice\(0, 10\)/.test(run) && /want\.has\(t\.companyId\)/.test(run));

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
