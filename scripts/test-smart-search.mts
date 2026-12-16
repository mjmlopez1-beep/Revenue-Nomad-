/**
 * Checks of the plain-language company search (owner, 2026-12-16): the Companies search bar, Save as alert, and the
 * connector's search_companies and find_clients all read a member's sentence by the same rules (lib/ask.ts).
 *
 * The owner typed "digital marketing agencies doing $4M - $10M ARR" and got 1,563 rows of Deep Tech, SaaS and IT
 * Services companies ranked by their latest Marketing seat: "marketing" was read as a function and the industry and
 * revenue were missed. Here:
 *   1. 40 sentences to the filters they set: industries from the platform's list with their synonyms (an agency is the
 *      subject, never a Marketing filter), revenue in any phrasing, size, places (states, countries, the Bay Area),
 *      ownership, function hired, hiring now, repeat hirer, a seat that ended; words it can't use said back, key
 *      nouns never dropped.
 *   2. The chips in the member's words ("Industry: Advertising & Media Agencies", "Revenue: $4M to $10M"), one per
 *      kind, each coming off on its own; the range as asked survives a link and a saved alert, and the saved alert
 *      matches the same bands.
 *   3. End to end on made-up companies: the owner's sentence lists only agency rows whose revenue on file is within
 *      $4M to $10M, leaves out the ones with no revenue on file and counts them for "Show them" (which adds them).
 *   4. The connector: search_companies and find_clients read the same sentence in process, on a made-up seed in a
 *      temporary data dir, and say what they understood, what they didn't use and how many have no revenue on file.
 *   5. The screen: the chip row under the bar, its "Show them" line and "Didn't use" line, the copy rules.
 *
 *   npx tsx scripts/test-smart-search.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ask, revenueBands, type AskFilters } from "../lib/ask";
import type { Cell, CompanyRec, EngagementRec, Me } from "../lib/tableTypes";
import { GROUPS, RN_INDUSTRIES } from "../lib/tableFields";
import { EMPTY_FILTERS, applyFilters, criteriaOf, decodeFilters, deriveAll, encodeFilters, filterChips, rowsFor, shown, viewName, type Filters } from "../app/post/model";
import { filtersFromAsk } from "../app/post/find/findModel";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 700)}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const V = { myFn: "Marketing", hasIcp: true };
const OWNER = "digital marketing agencies doing $4M - $10M ARR";
const AG = "Advertising & Media Agencies";
const SOFTWARE = ["SaaS", "Enterprise Software", "SMB Software", "Developer Tools"];
const BAY = ["San Francisco", "Oakland", "San Jose", "Palo Alto", "Mountain View", "M\u0065nlo Park", "Berkeley", "Redwood City", "Sunnyvale", "Santa Clara", "San Mateo", "Fremont", "Cupertino", "Emeryville", "Burlingame"];
const R410 = { revenue: ["$1M–$5M", "$5M–$20M"], revenueMin: 4, revenueMax: 10 };

/* ---------- 1. sentences to filters ---------- */

console.log("\n1. Sentences to filters");
/** A sentence, the filters it must set (exactly these keys), and the words it must say back. */
const CASES: [string, AskFilters, string[]?][] = [
  [OWNER, { industry: [AG], ...R410 }],
  ["Digital marketing agencies with $4M-$10M in revenue", { industry: [AG], ...R410 }],
  ["agencies doing 4m to 10m", { industry: [AG], ...R410 }],
  ["ad agencies $4-10M ARR", { industry: [AG], ...R410 }],
  ["marketing agencies between 4 and 10 million in revenue", { industry: [AG], ...R410 }],
  ["creative agencies, revenue of $4M to $10M", { industry: [AG], ...R410 }],
  ["agencies doing 4 million to 10 million", { industry: [AG], ...R410 }],
  ["agencies with revenue between $4 million and $10 million", { industry: [AG], ...R410 }],
  ["Advertising & Media Agencies with $4M – $10M revenue", { industry: [AG], ...R410 }],
  ["agencies 4m-10m arr", { industry: [AG], ...R410 }],
  ["PR firms under $10M", { industry: [AG], revenue: ["Under $1M", "$1M–$5M", "$5M–$20M"], revenueMin: 0, revenueMax: 10 }],
  ["marketing agencies sub $10M in revenue", { industry: [AG], revenue: ["Under $1M", "$1M–$5M", "$5M–$20M"], revenueMin: 0, revenueMax: 10 }],
  ["media agencies $4M+", { industry: [AG], revenue: ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M+"], revenueMin: 4, revenueMax: 0 }],
  ["agencies with at least $20M in revenue", { industry: [AG], revenue: ["$20M–$50M", "$50M+"], revenueMin: 20, revenueMax: 0 }],
  ["agencies with less than $1M revenue", { industry: [AG], revenue: ["Under $1M"], revenueMin: 0, revenueMax: 1 }],
  ["$500k to $2m ARR agencies", { industry: [AG], revenue: ["Under $1M", "$1M–$5M"], revenueMin: 0.5, revenueMax: 2 }],
  ["a $20M agency", { industry: [AG], revenue: ["$20M–$50M"], revenueMin: 20, revenueMax: 20 }],
  ["agencies doing around $12M a year", { industry: [AG], revenue: ["$5M–$20M"], revenueMin: 12, revenueMax: 12 }],
  ["SaaS companies with 50-200 employees", { industry: SOFTWARE, employees: ["51–200"], employeesMin: 50, employeesMax: 200 }],
  ["fintech under 50 people", { industry: ["Fintech"], employees: ["1–10", "11–50"], employeesMin: 0, employeesMax: 50 }],
  ["companies with 1,000+ employees", { employees: ["1,001+"], employeesMin: 1000, employeesMax: 0 }],
  ["between 11 and 500 employees in Texas", { employees: ["11–50", "51–200", "201–500"], employeesMin: 11, employeesMax: 500, country: ["United States"], region: ["Texas"] }],
  ["US-based agencies", { industry: [AG], country: ["United States"] }],
  ["Bay Area SaaS", { industry: SOFTWARE, hq: BAY }],
  ["advertising agencies in Austin with 10 to 50 people", { industry: [AG], employees: ["11–50"], employeesMin: 10, employeesMax: 50, hq: ["Austin"] }],
  ["agencies hiring a fractional CMO", { industry: [AG], fn: ["Marketing"], hiringNow: true }],
  ["who hired a fractional marketing leader in the last 6 months", { hiredFn: ["Marketing"], hiredWithin: 6 }],
  ["companies that need marketing help", { fn: ["Marketing"] }],
  ["repeat hirers in healthcare", { industry: ["Health Care"], repeatHirer: true }],
  ["VC-backed SaaS companies that are hiring", { industry: SOFTWARE, ownership: ["VC-backed"], hiringNow: true }],
  ["bootstrapped agencies in California", { industry: [AG], ownership: ["Bootstrapped"], country: ["United States"], region: ["California"] }],
  ["B2B marketing agencies in the UK", { industry: [AG], country: ["United Kingdom"] }],
  ["ecommerce brands doing $5M-$20M", { industry: ["E-Commerce"], revenue: ["$5M–$20M"], revenueMin: 5, revenueMax: 20 }, ["brands"]],
  ["deep tech companies hiring a fractional CFO under 200 employees", { industry: ["Deep Tech / AI"], fn: ["Finance"], hiringNow: true, employees: ["1–10", "11–50", "51–200"], employeesMin: 0, employeesMax: 200 }],
  ["recently raised fintech", { industry: ["Fintech"], raisedWithin: 12 }],
  ["agencies whose fractional CMO just left", { industry: [AG], fn: ["Marketing"], endedWithin: 3 }],
  ["nonprofits in New York", { industry: ["Nonprofit & Associations"], country: ["United States"], region: ["New York"] }],
  ["agencies doing quantum widgets", { industry: [AG] }, ["doing", "quantum", "widgets"]],
  ["martech companies $5M to $50M", { industry: ["Marketing Teams & CMOs"], revenue: ["$5M–$20M", "$20M–$50M"], revenueMin: 5, revenueMax: 50 }],
  ["SEO agencies with headcount of 11 to 50", { industry: [AG], employees: ["11–50"], employeesMin: 11, employeesMax: 50 }],
];
check(`at least 30 sentences (${CASES.length})`, CASES.length >= 30);
for (const [text, want, unknown = []] of CASES) {
  const p = ask(text, V);
  const got = p.filters as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(got), ...Object.keys(want)])];
  const diff = keys.filter((k) => !same(got[k], (want as Record<string, unknown>)[k]));
  check(`"${text}"`, p.page === "find" && p.kind === "companies" && !diff.length && same(p.unknown, unknown), { diff: Object.fromEntries(diff.map((k) => [k, { got: got[k], want: (want as Record<string, unknown>)[k] }])), unknown: p.unknown, page: p.page, kind: p.kind });
}

{
  const p = ask(OWNER, V);
  check("the owner's sentence: no Marketing function or hire filter (agencies are the subject)", !p.filters.fn && !p.filters.hiredFn && !p.filters.notMine, p.filters);
  check("the owner's sentence: two chips in plain words", same(p.explain, ["Industry: Advertising & Media Agencies", "Revenue: $4M to $10M"]), p.explain);
  check("the owner's sentence: nothing left unused (\"doing\" is a revenue word)", !p.unknown.length, p.unknown);
  // Marketing reads as a function only in a hiring sentence.
  check("\"hiring a fractional CMO\" is the Marketing function, hiring now", same(ask("hiring a fractional CMO", V).filters, { fn: ["Marketing"], hiringNow: true }), ask("hiring a fractional CMO", V).filters);
  check("\"who hired marketing\" is a Marketing hire", same(ask("who hired marketing in the last year", V).filters.hiredFn, ["Marketing"]), ask("who hired marketing in the last year", V).filters);
  // Every industry on the platform reads by its own name.
  const misses = RN_INDUSTRIES.filter((x) => !(ask(x, V).filters.industry ?? []).includes(x));
  check("every industry on the platform reads by its own name", !misses.length, misses);
  // A bare number with no money or people word is said back, never guessed.
  const bare = ask("agencies 50", V);
  check("a bare number is said back, never guessed as revenue or size", !bare.filters.revenue && !bare.filters.employees && same(bare.unknown, ["50"]), bare);
  // Pre-revenue only by name.
  check("revenue bands never include Pre-revenue unless named", !revenueBands(0, 10).includes("Pre-revenue") && ask("pre-revenue agencies", V).filters.revenue?.[0] === "Pre-revenue");
  // Deterministic and fast: no network, the same plan every time, 1,000 reads well under a second each.
  const t0 = Date.now();
  for (let k = 0; k < 1000; k++) ask(OWNER, V);
  const ms = Date.now() - t0;
  check(`fast: 1,000 reads of the owner's sentence in ${ms} ms (under 3 ms each)`, ms < 3000);
  check("deterministic: the same sentence, the same plan", same(ask(OWNER, V), ask(OWNER, V)));
}

/* ---------- 2. chips, links and Save as alert ---------- */

console.log("\n2. Chips, links and Save as alert");
const ownerF: Filters = filtersFromAsk(ask(OWNER, V).filters, false);
{
  const chips = filterChips(ownerF);
  check("the table's chips: Industry and Revenue in the member's words", same(chips.map((c) => c.label), ["Industry: Advertising & Media Agencies", "Revenue: $4M to $10M"]), chips.map((c) => c.label));
  check("the revenue chip says what it matches on file (ranges), in its title", /Matching: \$1M to \$5M, \$5M to \$20M/.test(chips[1].title ?? ""), chips[1].title);
  const noRev = chips[1].clear(ownerF);
  check("the revenue chip's x takes off the range, its bands and its no-revenue choice", !noRev.revenue.length && !noRev.revenueMin && !noRev.revenueMax && !noRev.revenueUnknown && same(noRev.industry, [AG]));
  check("the industry chip's x leaves revenue as it was", same(chips[0].clear(ownerF).revenue, ownerF.revenue) && !chips[0].clear(ownerF).industry.length);
  const shown2 = filterChips({ ...ownerF, revenueUnknown: true });
  check("with Show them on, the revenue chip says so", shown2[1].label === "Revenue: $4M to $10M, or not on file", shown2[1].label);
  const edited = filterChips({ ...ownerF, revenue: ["$5M–$20M"] });
  check("a band changed in the filter panel: the chip says the bands, not the old words", edited[1].label === "Revenue: $5M to $20M", edited[1].label);
  const back = decodeFilters(encodeFilters(ownerF));
  check("the range as asked survives a link (encode, decode)", back.revenueMin === 4 && back.revenueMax === 10 && same(back.revenue, ownerF.revenue) && same(back.industry, [AG]), back);
  check("a link can't carry a negative or junk range", decodeFilters("revenueMin:-4~revenueMax:abc").revenueMin === 0 && decodeFilters("revenueMin:-4~revenueMax:abc").revenueMax === 0);
  // Save as alert: the weekly email matches the parsed filters, and the list is named in the member's words.
  const crit = criteriaOf(ownerF, null) as Record<string, unknown>;
  check("Save as alert keeps the parsed industry and revenue bands (no function)", same(crit.industry, [AG]) && same(crit.revenue, ["$1M–$5M", "$5M–$20M"]) && !crit.function && !crit.functions, crit);
  const name = viewName(ownerF, "all", "companies");
  check("the saved list's name says the range as asked", name === "Advertising & Media Agencies companies, $4M to $10M revenue", name);
  const size = filterChips(filtersFromAsk(ask("SaaS companies with 50-200 employees", V).filters, false));
  check("size reads as asked: Size: 50 to 200 people", size.some((c) => c.label === "Size: 50 to 200 people"), size.map((c) => c.label));
  const bay = filterChips(filtersFromAsk(ask("Bay Area SaaS", V).filters, false));
  check("a metro reads as its name: In: Bay Area", bay.some((c) => c.label === "In: Bay Area"), bay.map((c) => c.label));
}

/* ---------- 3. end to end on made-up companies ---------- */

console.log("\n3. End to end on made-up companies");
const val = (v: string): Cell => ({ s: "value", v, ver: 0 }) as Cell;
const EMPTY: Cell = { s: "empty" };
let n = 0;
function eng(fn: string, start = "2025-06"): EngagementRec {
  const all: Record<string, Cell> = {};
  for (const f of GROUPS.find((g) => g.entity === "engagement")!.fields) if (!f.system) all[f.key] = EMPTY;
  return { id: `e${++n}`, source: "Seat scan", verified: false, cells: { ...all, function: val(fn), role: val(`Fractional ${fn} Lead`), status: val("Active"), type: val("Fractional"), start: val(start) }, people: [], updatedAt: null, yours: false } as unknown as EngagementRec;
}
function co(name: string, f: { industry?: string; revenue?: string; hq?: string; fns?: string[] }): CompanyRec {
  const engs = (f.fns ?? []).map((fn) => eng(fn));
  return {
    id: `c_${name.toLowerCase().replace(/\W+/g, "_")}`,
    name,
    iconDomain: null,
    cells: { website: EMPTY, industry: f.industry ? val(f.industry) : EMPTY, employees: val("11–50"), revenue: f.revenue ? val(f.revenue) : EMPTY, hq: f.hq ? val(f.hq) : EMPTY, linkedin: EMPTY, about: EMPTY },
    friendly: { score: 40, tier: "Medium", fractional: engs.length, open: 0, functions: f.fns ?? [], operators: 0, recent: 0 },
    engagements: engs,
    people: [],
    following: false,
    facts: { known: 0, locked: 0, missing: 0 },
    updatedAt: null,
    mine: false,
  } as unknown as CompanyRec;
}
const FIXTURE = [
  co("Bramblewick Media Qa", { industry: AG, revenue: "$1M–$5M", fns: ["Sales"] }),
  co("Copperfinch Creative Qa", { industry: AG, revenue: "$5M–$20M", fns: ["Finance"] }),
  co("Larkhollow Studio Qa", { industry: AG, revenue: "$5M–$20M" }),
  co("Tidemere Agency Qa", { industry: AG, revenue: "$20M–$50M", fns: ["Marketing"] }),
  co("Foxbriar Digital Qa", { industry: AG, revenue: "Under $1M" }),
  co("Saltmarrow Ads Qa", { industry: AG }),
  co("Wrenvale Brand Qa", { industry: AG, fns: ["Marketing"] }),
  // The companies the old reading listed: other industries, ranked by a Marketing seat.
  co("Quillstone Robotics Qa", { industry: "Deep Tech / AI", revenue: "$5M–$20M", fns: ["Marketing"] }),
  co("Ashgrove Cloud Qa", { industry: "SaaS", revenue: "$1M–$5M", fns: ["Marketing"] }),
  co("Ironbark Systems Qa", { industry: "IT Services", revenue: "$5M–$20M", fns: ["Marketing"] }),
  co("Hollowell Devices Qa", { industry: "Hardware / IoT", revenue: "$5M–$20M", fns: ["Marketing"] }),
  co("Pinecrest Pay Qa", { industry: "Fintech", revenue: "$5M–$20M", fns: ["Marketing"] }),
  co("Marigold Press Qa", { industry: "Media & Content", revenue: "$5M–$20M", fns: ["Marketing"] }),
];
const infos = deriveAll(FIXTURE);
const me = { id: "m_qa", function: "Marketing", icp: null, savedViews: [], benchRates: [], earnCap: 25 } as unknown as Me;
{
  const { rows, facets } = applyFilters(rowsFor("companies", infos), ownerF, "all", "", me);
  const names = rows.map((r) => r.i.c.name).sort();
  check("the owner's sentence lists only agency rows within $4M to $10M on file", same(names, ["Bramblewick Media Qa", "Copperfinch Creative Qa", "Larkhollow Studio Qa"]), names);
  check("every row is in the agency industry", rows.every((r) => shown(r.i.c.cells.industry) === AG));
  check("every row's revenue on file overlaps $4M to $10M", rows.every((r) => ["$1M–$5M", "$5M–$20M"].includes(shown(r.i.c.cells.revenue) ?? "")));
  check("none of the old reading's rows (other industries with a Marketing seat)", !rows.some((r) => ["Deep Tech / AI", "SaaS", "IT Services", "Hardware / IoT", "Fintech", "Media & Content"].includes(shown(r.i.c.cells.industry) ?? "")));
  check("the companies with no revenue on file are left out and counted (2)", facets.revenueBlank === 2, facets.revenueBlank);
  const all = applyFilters(rowsFor("companies", infos), { ...ownerF, revenueUnknown: true }, "all", "", me, true).rows.map((r) => r.i.c.name).sort();
  check("Show them adds exactly those (5 rows)", same(all, ["Bramblewick Media Qa", "Copperfinch Creative Qa", "Larkhollow Studio Qa", "Saltmarrow Ads Qa", "Wrenvale Brand Qa"]), all);
  const old = applyFilters(rowsFor("companies", infos), { ...EMPTY_FILTERS, fn: ["Marketing"], revenue: ["$1M–$5M", "$5M–$20M"] }, "all", "", me, true).rows.length;
  check(`the old reading (Marketing function plus bands) listed ${old} rows, mostly other industries`, old === 6);
  check("no revenue filter, no count: nothing to say", applyFilters(rowsFor("companies", infos), { ...EMPTY_FILTERS, industry: [AG] }, "all", "", me).facets.revenueBlank === 2 && filterChips({ ...EMPTY_FILTERS, industry: [AG] }).length === 1);
}

/* ---------- 4. the connector ---------- */

console.log("\n4. The connector (search_companies, find_clients)");
const dir = mkdtempSync(path.join(tmpdir(), "rn-search-"));
try {
  const seed = {
    builtAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    members: [{ id: "m_qa_search", name: "Sela Searchqa", email: "sela.search@example.com", title: "Fractional CFO", token: "tok-search-qa-0001" }],
    companies: [
      ...FIXTURE.map((c, k) => ({
        id: `c_sq${k}`,
        fields: { name: c.name, website: `sq${k}.example`, ...(shown(c.cells.industry) ? { industry: shown(c.cells.industry)! } : {}), ...(shown(c.cells.revenue) ? { revenue: shown(c.cells.revenue)! } : {}), employees: "11–50", hq: "Austin, TX" },
      })),
    ],
    engagements: FIXTURE.flatMap((c, k) =>
      c.engagements.map((e, j) => ({ id: `e_sq${k}_${j}`, companyId: `c_sq${k}`, verified: false, fields: { source: "Seat scan", function: shown(e.cells.function)!, role: `Fractional ${shown(e.cells.function)} Lead`, type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" } })),
    ),
    contacts: [],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "qa-search-made-up-secret" });
  for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_BILLING"]) delete process.env[k];
  const T = await import("../lib/table");
  const tools = await import("../lib/mcp/tools");
  const jobs = await import("../lib/mcp/jobs");
  const member = (await T.memberForToken("tok-search-qa-0001"))!;
  const ctx = { member, origin: "https://post.example.com" };
  const out = (await tools.searchCompanies(ctx, { query: OWNER, limit: 25 })) as Record<string, unknown>;
  const cos = (out.companies as Record<string, unknown>[]) ?? [];
  check("search_companies reads the owner's sentence: 3 companies", cos.length === 3 && out.total === 3, { total: out.total, n: cos.length });
  check("search_companies says what it understood", same(out.understood, ["Industry: Advertising & Media Agencies", "Revenue: $4M to $10M"]), out.understood);
  check("search_companies counts the companies with no revenue on file", out.no_revenue_on_file === 2, out.no_revenue_on_file);
  check("search_companies lists only agencies within the range", cos.every((c) => JSON.stringify(c).includes(AG)), cos.map((c) => c.id));
  const words = (await tools.searchCompanies(ctx, { query: "agencies doing quantum widgets" })) as Record<string, unknown>;
  check("search_companies says back the words it didn't use", same(words.not_used, ["doing", "quantum", "widgets"]), words.not_used);
  const name = (await tools.searchCompanies(ctx, { query: "Bramblewick" })) as Record<string, unknown>;
  check("a word that names no filter stays a text search", !name.understood, name.understood);
  const fc = (await jobs.findClients(ctx, { query: OWNER, function: "Finance", limit: 10 })) as Record<string, unknown>;
  const fcText = JSON.stringify(fc);
  check("find_clients narrows by the same sentence (no company outside the agencies)", !/Deep Tech|IT Services|Hardware|Fintech|Media & Content|"SaaS"/.test(fcText), fcText.slice(0, 400));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/* ---------- 5. the screen ---------- */

console.log("\n5. The screen");
{
  const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const chipsTsx = src("app/post/workbench/FilterChips.tsx");
  const wb = src("app/post/workbench/CompaniesWorkbench.tsx");
  check("the chip row sits under the search bar, on the phone and the desktop", (wb.match(/\{chipRow\}/g) ?? []).length === 2 && /\{askTop\}\s*\{chipRow\}/.test(wb));
  check("the toolbar no longer says Filter · N where the chips show", /filterCount=\{false\}/.test(wb));
  check("each chip opens the filter panel and has its own x", /aria-haspopup="dialog"/.test(chipsTsx) && /Take off \$\{c\.label\}/.test(chipsTsx));
  check("the no-revenue line uses the real count and a Show them button", /facets\.revenueBlank/.test(chipsTsx) && />\s*Show them\s*</.test(chipsTsx) && /no revenue on file/.test(chipsTsx));
  check("the unused words line names the words", /Didn&apos;t use: /.test(chipsTsx));
  const css = src("app/post/workbench/workbench.css");
  check("big taps: the chip, its x and the button are 44px tall", /\.wb-fchip-t \{[^}]*min-height: 44px/.test(css) && /\.wb-fchip-x \{[^}]*min-height: 44px/.test(css) && /\.wb-fchips-btn \{[^}]*min-height: 44px/.test(css));
  const touched = [chipsTsx, src("app/post/askMemory.ts"), src("lib/ask.ts"), src("app/post/AskBar.tsx")].join("\n");
  check("copy: no em dashes in the touched files", !/\u2014/.test(touched));
  check("copy: no AI words in the chip row", !/\bAI\b|artificial intelligence|\bLLM\b|\bGPT\b/.test(chipsTsx));
}

console.log(`\n${failed ? "FAIL" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
