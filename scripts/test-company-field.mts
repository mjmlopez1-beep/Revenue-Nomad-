/**
 * The company field (app/ui/CompanyField.tsx, lib/companyDirectory.ts) and what set-up does with a
 * company the member gives (app/onboard/audit.ts). In process, no server.
 *  - typing part of a name suggests the company and its website ("sale" → Salesforce, salesforce.com)
 *  - a website in any form ("www.salesforce.com", "https://salesforce.com/x") meets the same company
 *  - a website nobody lists still becomes a company with a readable name
 *  - a company Merlin has never seen is added with the website the member gave (never refused)
 */
import { readFileSync } from "node:fs";
import { hostOf, nameFromHost, suggestCompanies, DIRECTORY } from "../lib/companyDirectory";
import { cleanRoles, confirmPlan, auditProposal } from "../app/onboard/audit";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
};

const first = (q: string) => suggestCompanies(q)[0];
check("'sale' suggests Salesforce first, with salesforce.com", first("sale")?.name === "Salesforce" && first("sale")?.domain === "salesforce.com", first("sale"));
check("'Salesforce' suggests Salesforce", first("Salesforce")?.name === "Salesforce");
check("'www.salesforce.com' meets Salesforce", first("www.salesforce.com")?.name === "Salesforce");
check("'https://salesforce.com/products' meets Salesforce", first("https://salesforce.com/products")?.name === "Salesforce");
check("'not' suggests Notion", suggestCompanies("not").some((c) => c.name === "Notion"));
check("'monday com' meets Monday.com", first("monday com")?.name === "Monday.com", first("monday com"));
check("one letter suggests nothing (no noise)", suggestCompanies("s").length === 0);
check("hostOf reads any website shape", hostOf("HTTPS://WWW.Acme-Widgets.io/about?x=1") === "acme-widgets.io" && hostOf("Acme Widgets") === null);
check("a website nobody lists still gets a readable name", nameFromHost("acme-widgets.io") === "Acme Widgets");
check("every directory entry has a bare host", DIRECTORY.every((c) => hostOf(c.domain) === c.domain), DIRECTORY.find((c) => hostOf(c.domain) !== c.domain));
const words = readFileSync("lib/companyDirectory.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
check("the directory names no model's maker or tool the copy guard keeps out", !/claude|anthropic|openai|\bclay\b/i.test(words), words.match(/claude|anthropic|openai|\bclay\b/i)?.[0]);

// A company Merlin has never seen, given with its website: kept through cleanRoles, proposed as an add, sent with the website.
const roles = cleanRoles([{ company: "Acme Widgets", title: "", website: "acme-widgets.io" }, { company: "Bad", title: "", website: "not a site" }]);
check("cleanRoles keeps a real website and drops a broken one", roles[0]?.website === "acme-widgets.io" && !("website" in (roles[1] ?? {})), roles);
const me = { id: "m1", name: "Test Member", email: "t@example.com", foundSeats: [], benchRates: [] } as never;
const pr = auditProposal([], me, { fn: "Sales", roles, named: [], link: "", country: "United States" }, {});
const add = pr.clients.find((c) => c.company === "Acme Widgets");
check("a company new to Merlin is proposed as an add, with its website", add?.kind === "add" && add.website === "acme-widgets.io", add);
const plan = confirmPlan([], me, pr, {});
const sent = plan.seats.find((a) => a.type === "add" && (a as { company: string }).company === "Acme Widgets") as { website?: string } | undefined;
check("Looks right sends the add with the website, so the new company carries it", sent?.website === "acme-widgets.io", sent);

const auto = readFileSync("app/onboard/AutoSetup.tsx", "utf8");
check("set-up never refuses a website it doesn't know", !/has no company with the website/.test(auto));
check("the function question offers every function as a button", /fns\.map/.test(auto) && /as-fn-grid/.test(auto));
check("the limit on who is hired before you is said where it applies", /Pick up to \{BEFORE_MAX\}/.test(auto));

console.log(failures ? `\n${failures} failed` : "\nok");
process.exit(failures ? 1 : 0);
