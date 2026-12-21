/**
 * "Ask Claude or ChatGPT" (lib/icpPaste.ts, owner-approved mockups C1 to C3): the pasted answer read onto Merlin's own
 * picker values, hard. The mockup's answer exactly; markdown, bullets, tables and bold labels; missing lines; "Not sure"
 * left blank; ranges onto every bucket they touch; other languages; a sentence with no labels; junk, empty, huge and
 * hostile pastes. Then the page: one copy button, Open Claude and Open ChatGPT as plain links, one paste field, badges,
 * nothing saved until Looks right, and Connect Claude or ChatGPT kept second. In process, no server.
 *
 *   npx tsx scripts/test-icp-paste.mts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseIcpAnswer, pastedProfile, ICP_PROMPT, PASTE_FIELDS, type PastedIcp } from "../lib/icpPaste.ts";
import { FUNCTIONS, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES, RN_SALES_CYCLES } from "../lib/tableFields.ts";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const only = (p: PastedIcp) => {
  const { found: _f, ...rest } = p;
  return rest;
};
/** Every value the parser gave is a real picker value: never invented. */
function valid(p: PastedIcp): boolean {
  return (
    (p.fn === null || FUNCTIONS.includes(p.fn)) &&
    p.industries.every((x) => RN_INDUSTRIES.includes(x)) &&
    p.employees.every((x) => RN_EMPLOYEES.includes(x)) &&
    p.countries.every((x) => x === "United States") &&
    p.businessModel.every((x) => ["B2B", "B2C"].includes(x)) &&
    p.motion.every((x) => ["PLG", "Sales-led", "Channel"].includes(x)) &&
    p.customerSize.every((x) => ["SMB", "Mid-market", "Enterprise"].includes(x)) &&
    p.dealSize.every((x) => RN_DEAL_SIZES.includes(x)) &&
    p.salesCycle.every((x) => RN_SALES_CYCLES.includes(x)) &&
    p.before.length <= 3 &&
    p.before.every((x) => FUNCTIONS.includes(x) && x !== p.fn) &&
    p.found.every((f) => (PASTE_FIELDS as readonly string[]).includes(f))
  );
}

console.log("\nThe mockup's answer");
const MOCK = `Function: Sales
Title: Fractional VP Sales
Industries: SaaS
Company size (employees): 11 to 200
Where: United States
Sells to: B2B
How they sell: Sales-led
Customer segment: Mid-market
Deal size: $15K to $50K
Sales cycle: Not sure
Usually hired before me: Marketing, RevOps`;
const m = parseIcpAnswer(MOCK);
check("function Sales, title kept as typed", m.fn === "Sales" && m.title === "Fractional VP Sales", m);
check("SaaS", eq(m.industries, ["SaaS"]), m.industries);
check("11 to 200 is two chips: 11 to 50 and 51 to 200", eq(m.employees, ["11–50", "51–200"]), m.employees);
check("United States", eq(m.countries, ["United States"]));
check("B2B is Sells to: Businesses (B2B)", eq(m.businessModel, ["B2B"]));
check("Sales-led is Sales", eq(m.motion, ["Sales-led"]));
check("Mid-market", eq(m.customerSize, ["Mid-market"]));
check("$15K to $50K is the one deal size", eq(m.dealSize, ["$15K–$50K"]), m.dealSize);
check("Not sure stays blank, and reads Not in your answer", eq(m.salesCycle, []) && !m.found.includes("salesCycle"));
check("Marketing and RevOps hired before", eq(m.before, ["Marketing", "RevOps"]));
check("every other field is From your answer", eq(m.found, ["fn", "title", "industries", "employees", "countries", "businessModel", "motion", "customerSize", "dealSize", "before"]), m.found);
check("only picker values", valid(m));
const prof = pastedProfile(m);
check("the profile it would save holds the same picks (nothing saved here)", prof.function === "Sales" && eq(prof.icp.employees, m.employees) && eq(prof.before, ["Marketing", "RevOps"]) && eq(prof.icp.revenue, []));

console.log("\nMessy formatting");
const md = parseIcpAnswer(`Here is your ideal client:

**Function:** Marketing
- **Title:** Fractional CMO
* **Industries:** Fintech, Health care & Cybersecurity
1. Company size (employees) - 50-500
2. Where — USA
### How they sell: Product-led, with a sales team
> Deal size: 20k–60k
| Sales cycle | 3-6 months |
| Customer segment | SMB / mid market |

Hope that helps!`);
check("bold labels, bullets, numbering, headings, quotes and table rows all read", md.fn === "Marketing" && md.title === "Fractional CMO" && eq(md.countries, ["United States"]), md);
check("industries from a list with & and commas", eq(md.industries, ["Fintech", "Health Care", "Cybersecurity"]), md.industries);
check("50-500 touches three size chips", eq(md.employees, ["11–50", "51–200", "201–500"]), md.employees);
check("product-led with a sales team is PLG and Sales", eq(md.motion, ["PLG", "Sales-led"]), md.motion);
check("20k to 60k is two deal sizes", eq(md.dealSize, ["$15K–$50K", "$50K–$150K"]), md.dealSize);
check("3-6 months is one cycle", eq(md.salesCycle, ["3–6 months"]), md.salesCycle);
check("SMB / mid market", eq(md.customerSize, ["SMB", "Mid-market"]), md.customerSize);
check("a field not in the answer is not found (sells to)", !md.found.includes("businessModel") && !md.found.includes("before"));
check("only picker values (messy)", valid(md));

console.log("\nMissing lines and blanks");
const few = parseIcpAnswer("Function: RevOps\nWhere: Anywhere\nDeal size: N/A\nSales cycle: ?\nUsually hired before me: Not sure");
check("Anywhere counts as answered, with no country", eq(few.countries, []) && few.found.includes("countries"));
check("N/A, ? and Not sure stay blank", eq(few.dealSize, []) && eq(few.salesCycle, []) && eq(few.before, []) && !few.found.includes("dealSize") && !few.found.includes("before"));
check("only what was said is found", eq(few.found, ["fn", "countries"]), few.found);
const titleOnly = parseIcpAnswer("Title: Fractional CFO\nIndustries: Not sure");
check("no function line: the function comes from the title", titleOnly.fn === "Finance" && titleOnly.found.includes("fn"), titleOnly);
const sameBefore = parseIcpAnswer("Function: Sales\nUsually hired before me: Sales, Marketing, RevOps, Finance, People");
check("hired before never lists the member's own function, and keeps 3 at most", eq(sameBefore.before, ["Marketing", "RevOps", "Finance"]), sameBefore.before);
const ranges = parseIcpAnswer("Company size: under 50\nDeal size: $150K+\nSales cycle: 2 weeks");
check("under 50, $150K+ and 2 weeks", eq(ranges.employees, ["1–10", "11–50"]) && eq(ranges.dealSize, ["$150K+"]) && eq(ranges.salesCycle, ["5–30 days"]), only(ranges));
const big = parseIcpAnswer("Company size: 1,000+ employees\nDeal size: 15-50\nSales cycle: over a year (12-18 months)");
check("1,000+ and a deal size with no unit read as thousands", eq(big.employees, ["501–1,000", "1,001+"]) || eq(big.employees, ["1,001+"]), big.employees);
check("15-50 deal size is $15K to $50K", eq(big.dealSize, ["$15K–$50K"]), big.dealSize);
check("12-18 months is 12+ months (a year is the edge, not inside 6 to 12)", eq(big.salesCycle, ["12+ months"]), big.salesCycle);
const both = parseIcpAnswer("Sells to: Both\nHow they sell: Hybrid");
check("both is B2B and B2C; hybrid is PLG and Sales", eq(both.businessModel, ["B2B", "B2C"]) && eq(both.motion, ["PLG", "Sales-led"]), only(both));

console.log("\nOther languages");
const es = parseIcpAnswer("Función: Ventas\nTítulo: VP de Ventas fraccional\nIndustrias: SaaS y Fintech\nTamaño de la empresa: 11 a 200 empleados\nDónde: Estados Unidos\nVende a: Empresas (B2B)\nCiclo de ventas: 30 a 90 días\nContratado antes que yo: Marketing\nTamaño del trato: No sé");
check("Spanish: Ventas is Sales, Estados Unidos, SaaS y Fintech", es.fn === "Sales" && eq(es.countries, ["United States"]) && eq(es.industries, ["SaaS", "Fintech"]), only(es));
check("Spanish: 11 a 200, 30 a 90 días, No sé stays blank", eq(es.employees, ["11–50", "51–200"]) && eq(es.salesCycle, ["30–90 days"]) && eq(es.dealSize, []) && eq(es.before, ["Marketing"]), only(es));
const fr = parseIcpAnswer("Fonction : Marketing\nSecteur : Santé, SaaS\nTaille : 51-200 employés\nOù : États-Unis\nCycle de vente : 3 à 6 mois\nVend à : entreprises");
check("French: Santé is Health Care, 3 à 6 mois, entreprises is B2B", fr.fn === "Marketing" && eq(fr.industries, ["Health Care", "SaaS"]) && eq(fr.salesCycle, ["3–6 months"]) && eq(fr.businessModel, ["B2B"]) && eq(fr.countries, ["United States"]), only(fr));
const de = parseIcpAnswer("Funktion: Vertrieb\nBranche: SaaS\nMitarbeiter: 50 bis 200\nWo: weltweit\nVerkaufszyklus: 2-4 Monate\nKundensegment: Mittelstand");
check("German: Vertrieb is Sales, weltweit is Anywhere, 2-4 Monate, Mittelstand", de.fn === "Sales" && eq(de.employees, ["11–50", "51–200"]) && de.found.includes("countries") && eq(de.countries, []) && eq(de.salesCycle, ["30–90 days", "3–6 months"]) && eq(de.customerSize, ["Mid-market"]), only(de));
const pt = parseIcpAnswer("Função: Marketing\nSetor: Fintech\nPorte: 11-50 funcionários\nOnde: EUA\nCiclo de vendas: Não sei");
check("Portuguese: EUA, Não sei blank", pt.fn === "Marketing" && eq(pt.countries, ["United States"]) && eq(pt.employees, ["11–50"]) && eq(pt.salesCycle, []), only(pt));

console.log("\nNo labels at all");
const prose = parseIcpAnswer("You're a fractional CMO who works best with B2B SaaS companies of 50-200 employees in the US, mostly product-led and mid-market.");
check("a sentence: title, function, SaaS, size, US, B2B, PLG, mid-market", prose.title === "Fractional CMO" && prose.fn === "Marketing" && prose.industries.includes("SaaS") && eq(prose.employees, ["11–50", "51–200"]) && eq(prose.countries, ["United States"]) && eq(prose.businessModel, ["B2B"]) && eq(prose.motion, ["PLG"]) && eq(prose.customerSize, ["Mid-market"]), only(prose));
check("only picker values (prose)", valid(prose));

console.log("\nJunk");
for (const [name, junk] of [
  ["empty", ""],
  ["spaces", "   \n\t  "],
  ["lorem", "Lorem ipsum dolor sit amet, consectetur adipiscing elit."],
  ["emoji", "🙂🙂🙂 👍"],
  ["refusal", "I'm sorry, I don't have any information about your work. Could you tell me more?"],
  ["html", "<script>alert(1)</script><img src=x onerror=alert(2)>"],
  ["numbers", "42 17 99 1000000"],
] as const) {
  const j = parseIcpAnswer(junk);
  check(`junk (${name}) finds nothing`, j.found.length === 0 && valid(j), j);
}
const huge = parseIcpAnswer(`${"x".repeat(50_000)}\nFunction: Sales`);
check("a huge paste is cut, never hangs, and finds nothing past the limit", huge.found.length === 0);
const t0 = Date.now();
parseIcpAnswer(`Deal size: ${"1".repeat(5000)}-${"9,".repeat(5000)}\nCompany size: ${"to ".repeat(3000)}`);
check("a hostile paste returns fast", Date.now() - t0 < 500, Date.now() - t0);
const tricky = parseIcpAnswer("Industries: Underwater basket weaving, Quantum yodeling\nWhere: Mars");
check("an industry or place Merlin has no chip for is left out, never invented", eq(tricky.industries, []) && eq(tricky.countries, []) && tricky.found.length === 0, tricky);
const titleHtml = parseIcpAnswer("Title: <b>Fractional</b> VP Sales\nFunction: Sales");
check("a title keeps the member's words (the page escapes it), within 80 characters", titleHtml.title!.length <= 80);

console.log("\nThe prompt");
check("the prompt names every line the parser reads, and asks for Not sure", ["Function", "Title", "Industries", "Company size (employees)", "Where", "Sells to", "How they sell", "Customer segment", "Deal size", "Sales cycle", "Usually hired before me", '"Not sure"'].every((w) => ICP_PROMPT.includes(w)));
check("the prompt never says AI", !/\bAI\b/.test(ICP_PROMPT));

console.log("\nThe page");
const root = path.join(import.meta.dirname, "..");
let page = "";
try {
  page = readFileSync(path.join(root, "app/onboard/AskApp.tsx"), "utf8");
} catch {}
check("the screens live in app/onboard/AskApp.tsx", page.length > 0);
check("one Copy the prompt button (navigator.clipboard), with Prompt copied after", /navigator\.clipboard/.test(page) && /Copy the prompt/.test(page) && /Prompt copied/.test(page));
check("Open Claude and Open ChatGPT are plain links (<a href>), never a fetch", /<a[^>]*href=\{CLAUDE_URL\}[\s\S]*?Open Claude/.test(page) && /<a[^>]*href=\{CHATGPT_URL\}[\s\S]*?Open ChatGPT/.test(page) && !/fetch\(/.test(page));
check("one paste field", (page.match(/<textarea/g) ?? []).length === 1);
check("badges: From your answer and Not in your answer", /From your answer/.test(page) && /Not in your answer/.test(page));
check("nothing saved until Looks right: the only save is in onLooksRight", (page.match(/act\(/g) ?? []).length === 0 && /Looks right/.test(page));
check("Connect Claude or ChatGPT is kept as the second option", /Connect Claude or ChatGPT/.test(page) && page.indexOf("Ask Claude or ChatGPT") < page.indexOf("Connect Claude or ChatGPT"));
check("Paste again goes back to the paste field", /Paste again/.test(page));

console.log(`\n${fail ? "FAILED" : "ok"}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
