/**
 * Funding from SEC Form D filings (lib/funding): the EDGAR listings and the Form D document parsed
 * from fixtures, the fair-access fetcher (User-Agent, spacing, backoff, stop on 403), each matching
 * rule with a positive and a negative case, SEC's quarterly data sets (a zip built here, its people
 * tables never opened), one raise per offering with its amendments, the daily run and the resumable
 * history backfill on a made-up seed (raises kept, never a person's name, never twice, never a new
 * company, counts by reason and rule, a dry run keeps nothing), Pilot metrics, the record's Funding
 * facts (exact for an open company, the band and month at a locked one), get_company, the filters
 * and the sort, the radar's funding source with RN_FUNDING=1 (dated by the raise, the 90-day rule,
 * the history cap) and the card's words. No network: every fetch is a fixture, and the runs are in
 * a temporary data folder.
 *
 *   npx tsx scripts/test-funding.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- a scratch table ---------- */

const dir = mkdtempSync(path.join(tmpdir(), "rn-funding-"));
const seed = {
  builtAt: "2026-10-01T00:00:00.000Z",
  members: [{ id: "m1", name: "Sal Sales", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" }],
  companies: [
    { id: "c_quill", fields: { name: "Quillfeather Analytics", website: "quillfeather.example.com", hq: "Austin, TX", industry: "SaaS" } },
    { id: "c_zorb", fields: { name: "Zorbix", website: "zorbix.example.com", hq: "Denver, Colorado", industry: "SaaS" } },
    { id: "c_nohq", fields: { name: "Plinkett", website: "plinkett.example.com", industry: "SaaS" } },
    { id: "c_twin1", fields: { name: "Marrowgate Labs", website: "marrowgate.example.com", hq: "Boston, MA" } },
    { id: "c_twin2", fields: { name: "Marrowgate Labs Inc", website: "marrowgate-labs.example.com", hq: "Chicago, IL" } },
    { id: "c_summit", fields: { name: "Summit", website: "summit.example.com", hq: "Austin, TX" } },
    { id: "c_kelp", fields: { name: "Kelpwise Software", website: "kelpwise.example.com", hq: "Portland, Oregon", industry: "SaaS" } },
    { id: "c_brine", fields: { name: "Brinestone Systems", website: "brinestone.example.com", hq: "Miami, FL", industry: "Enterprise Software" } },
    { id: "c_uk", fields: { name: "Thistledown Robotics", website: "thistledown.example.co.uk", hq: "London, United Kingdom", industry: "Hardware / IoT" } },
    // For the matching rules beyond the exact name (made-up names and websites).
    { id: "c_vant", fields: { name: "Vantoria", website: "vantoria.ai", hq: "Austin, TX", industry: "SaaS" } },
    { id: "c_glim", fields: { name: "Glimmerax", website: "glimmerhome.com", hq: "Denver, CO", industry: "SaaS" } },
    { id: "c_tor1", fields: { name: "Torvanta", website: "torvanta.com", industry: "SaaS" } },
    { id: "c_tor2", fields: { name: "Torvanta Labs", website: "torvantalabs.com", industry: "SaaS" } },
    { id: "c_orb", fields: { name: "Orbelyn", website: "orbelynrobotics.com", hq: "Boston, MA", industry: "Hardware / IoT" } },
    { id: "c_zing", fields: { name: "Pemberly Zing", website: "pemberlyzing.com", hq: "Chicago, IL", industry: "E-Commerce" } },
    { id: "c_quor", fields: { name: "Quorvane Health", website: "quorvane.com", hq: "Seattle, WA", industry: "Health Care" } },
    { id: "c_hadley", fields: { name: "Hadley & Crane", website: "hadleycrane.com", hq: "Portland, OR", industry: "Professional Services" } },
  ],
  engagements: [{ id: "e_quill", companyId: "c_quill", fields: { source: "Published engagement", operator: "Sal Sales", function: "Sales" } }],
  contacts: [],
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_FUNDING"]) delete process.env[k];
console.error = process.env.FUNDING_DEBUG ? console.error : () => {};
console.warn = () => {};
console.log = ((log) => (...a: unknown[]) => (/^(PASS|FAIL|\n|[0-9]+ passed)/.test(String(a[0])) ? log(...a) : undefined))(console.log);

const sec = await import("../lib/funding/sec");
const m = await import("../lib/funding/match");
const types = await import("../lib/funding/types");
const run = await import("../lib/funding/run");
const t = await import("../lib/table");
const radarFunding = await import("../lib/radar/sources/funding");
const sig = await import("../lib/radar/signals");
const present = await import("../lib/radar/present");

/* ---------- fixtures ---------- */

/** People a filing lists. None of these may ever reach the state, an event or a card. */
const PEOPLE = ["Execone Zzyzxalpha", "Directwo Zzyzxbeta", "Signthree Zzyzxgamma"];

const formD = (o: { name: string; state?: string; stateName?: string; industry?: string; amendment?: boolean; firstSale?: string | null; sold?: string; offered?: string; types?: string; combination?: boolean; fund?: string }) => `<?xml version="1.0"?>
<edgarSubmission>
  <schemaVersion>X0708</schemaVersion>
  <submissionType>${o.amendment ? "D/A" : "D"}</submissionType>
  <testOrLive>LIVE</testOrLive>
  <primaryIssuer>
    <cik>0009990001</cik>
    <entityName>${o.name}</entityName>
    <issuerAddress>
      <street1>1 Example Way</street1>
      <city>Somewhere</city>
      <stateOrCountry>${o.state ?? "TX"}</stateOrCountry>
      <stateOrCountryDescription>${o.stateName ?? "TEXAS"}</stateOrCountryDescription>
      <zipCode>00000</zipCode>
    </issuerAddress>
    <jurisdictionOfInc>DELAWARE</jurisdictionOfInc>
    <entityType>Corporation</entityType>
  </primaryIssuer>
  <relatedPersonsList>
    <relatedPersonInfo>
      <relatedPersonName><firstName>Execone</firstName><lastName>Zzyzxalpha</lastName></relatedPersonName>
      <relatedPersonRelationshipList><relationship>Executive Officer</relationship></relatedPersonRelationshipList>
    </relatedPersonInfo>
    <relatedPersonInfo>
      <relatedPersonName><firstName>Directwo</firstName><lastName>Zzyzxbeta</lastName></relatedPersonName>
      <relatedPersonRelationshipList><relationship>Director</relationship></relatedPersonRelationshipList>
    </relatedPersonInfo>
  </relatedPersonsList>
  <offeringData>
    <industryGroup><industryGroupType>${o.industry ?? "Other Technology"}</industryGroupType>${o.fund ?? ""}</industryGroup>
    <issuerSize><revenueRange>Decline to Disclose</revenueRange></issuerSize>
    <federalExemptionsExclusions><item>06b</item></federalExemptionsExclusions>
    <typeOfFiling>
      <newOrAmendment><isAmendment>${o.amendment ? "true" : "false"}</isAmendment></newOrAmendment>
      <dateOfFirstSale>${o.firstSale === null ? "<yetToOccur>true</yetToOccur>" : `<value>${o.firstSale ?? "2026-11-02"}</value>`}</dateOfFirstSale>
    </typeOfFiling>
    <typesOfSecuritiesOffered>${o.types ?? "<isEquityType>true</isEquityType>"}</typesOfSecuritiesOffered>
    <businessCombinationTransaction><isBusinessCombinationTransaction>${o.combination ? "true" : "false"}</isBusinessCombinationTransaction></businessCombinationTransaction>
    <offeringSalesAmounts>
      <totalOfferingAmount>${o.offered ?? "6000000"}</totalOfferingAmount>
      <totalAmountSold>${o.sold ?? "4500000"}</totalAmountSold>
      <totalRemaining>1500000</totalRemaining>
    </offeringSalesAmounts>
    <signatureBlock>
      <signature><issuerName>${o.name}</issuerName><signatureName>Signthree Zzyzxgamma</signatureName><nameOfSigner>Signthree Zzyzxgamma</nameOfSigner><signatureTitle>CEO</signatureTitle></signature>
    </signatureBlock>
  </offeringData>
</edgarSubmission>`;

const idxLine = (form: string, name: string, cik: string, day: string, acc: string) => `${form.padEnd(12)}${name.padEnd(62)}${cik.padEnd(12)}${day.replace(/-/g, "")}    edgar/data/${cik}/${acc}.txt`;
const indexText = (day: string, lines: string[]) => `Description:           Daily Index of EDGAR Dissemination Feed by Form Type
Last Data Received:    ${day}
Comments:              webmaster@sec.gov
Anonymous FTP:         ftp://ftp.sec.gov/edgar/




Form Type   Company Name                                                  CIK         Date Filed  File Name
---------------------------------------------------------------------------------------------------------------------------------------------
${idxLine("10-K", "QUILLFEATHER ANALYTICS INC", "9990001", day, "0009990001-26-000009")}
${lines.join("\n")}
`;

/* ---------- the listings ---------- */

console.log("\nEDGAR listings");
const sampleIdx = indexText("2026-11-17", [
  idxLine("D", "QUILLFEATHER ANALYTICS, INC.", "9990001", "2026-11-17", "0009990001-26-000001"),
  idxLine("D/A", "ZORBIX INC", "9990002", "2026-11-17", "0009990002-26-000001"),
  idxLine("D", "SUN VALLEY 708, LLC", "9990003", "2026-11-17", "0009990003-26-000001"),
]);
const listed = sec.parseFormIndex(sampleIdx);
eq("the daily index gives Form D and D/A lines only", listed.map((l) => [l.form, l.name, l.cik, l.filed, l.accession]), [
  ["D", "QUILLFEATHER ANALYTICS, INC.", "9990001", "2026-11-17", "0009990001-26-000001"],
  ["D/A", "ZORBIX INC", "9990002", "2026-11-17", "0009990002-26-000001"],
  ["D", "SUN VALLEY 708, LLC", "9990003", "2026-11-17", "0009990003-26-000001"],
]);
eq("  and nothing from text that isn't an index", sec.parseFormIndex("<html>Not found</html>"), []);
const efts = {
  hits: {
    total: { value: 2, relation: "eq" },
    hits: [
      { _id: "0009990001-26-000001:primary_doc.xml", _source: { ciks: ["0009990001"], display_names: ["Quillfeather Analytics, Inc.  (CIK 0009990001)"], file_date: "2026-11-17", form: "D", adsh: "0009990001-26-000001", biz_states: ["TX"] } },
      { _id: "0009990005-26-000002:primary_doc.xml", _source: { ciks: ["0009990005", "0009990006"], display_names: ["Fund IV, LP  (CIK 0009990005)", "Fund IV-A, LP  (CIK 0009990006)"], file_date: "2026-11-17", form: "D/A", adsh: "0009990005-26-000002", biz_states: ["VA", "VA"] } },
    ],
  },
};
const ep = sec.parseEfts(efts);
eq("full-text search gives one listing per issuer, with its state", ep?.listings.map((l) => [l.form, l.name, l.cik, l.state]), [["D", "Quillfeather Analytics, Inc.", "9990001", "TX"], ["D/A", "Fund IV, LP", "9990005", "VA"], ["D/A", "Fund IV-A, LP", "9990006", "VA"]]);
eq("  and its total", ep?.total, 2);
eq("  and null for anything else", sec.parseEfts({ error: "x" }), null);
eq("where things are", [sec.dayIndexUrl("2026-11-17"), sec.eftsUrl("2026-11-17", 100), sec.primaryDocUrl("0009990001", "0009990001-26-000001")], [
  "https://www.sec.gov/Archives/edgar/daily-index/2026/QTR4/form.20261117.idx",
  "https://efts.sec.gov/LATEST/search-index?forms=D&dateRange=custom&startdt=2026-11-17&enddt=2026-11-17&from=100",
  "https://www.sec.gov/Archives/edgar/data/9990001/000999000126000001/primary_doc.xml",
]);

/* ---------- one filing ---------- */

console.log("\nThe Form D document");
const fd = sec.parseFormD(formD({ name: "Quillfeather Analytics, Inc.", types: "<isOtherType>true</isOtherType><descriptionOfOtherType>Simple Agreement for Future Equity (SAFE)</descriptionOfOtherType>" }))!;
eq("the issuer and the offering are read", [fd.name, fd.stateCode, fd.stateName, fd.industry, fd.amendment, fd.firstSale, fd.offered, fd.sold, fd.isFund, fd.combination], ["Quillfeather Analytics, Inc.", "TX", "TEXAS", "Other Technology", false, "2026-11-02", 6000000, 4500000, false, false]);
check("no person in what is read", !PEOPLE.some((p) => JSON.stringify(fd).includes(p.split(" ")[1])), fd);
eq("a SAFE, equity, a convertible note, debt", [
  sec.roundOf(fd),
  sec.roundOf(sec.parseFormD(formD({ name: "X" }))!),
  sec.roundOf(sec.parseFormD(formD({ name: "X", types: "<isDebtType>true</isDebtType><isOptionToAcquireType>true</isOptionToAcquireType>" }))!),
  sec.roundOf(sec.parseFormD(formD({ name: "X", types: "<isDebtType>true</isDebtType>" }))!),
  sec.roundOf(sec.parseFormD(formD({ name: "X", types: "<isEquityType>true</isEquityType><isDebtType>true</isDebtType>" }))!),
], ["SAFE", "equity", "convertible note", "debt", null]);
const fundDoc = sec.parseFormD(formD({ name: "Y Fund", industry: "Pooled Investment Fund", fund: "<investmentFundInfo><investmentFundType>Venture Capital Fund</investmentFundType></investmentFundInfo>" }))!;
check("a pooled investment fund is a fund", fundDoc.isFund);
eq("an amendment, a merger, nothing sold yet, Indefinite", [
  sec.parseFormD(formD({ name: "X", amendment: true }))!.amendment,
  sec.parseFormD(formD({ name: "X", combination: true }))!.combination,
  sec.parseFormD(formD({ name: "X", firstSale: null }))!.firstSale,
  sec.parseFormD(formD({ name: "X", offered: "Indefinite" }))!.offered,
], [true, true, null, null]);
eq("not a Form D: null", [sec.parseFormD("<html></html>"), sec.parseFormD("")], [null, null]);
eq("amount bands", [100_000, 400_000, 4_500_000, 12_000_000, 30_000_000, 75_000_000, 250_000_000].map(sec.amountBand), ["Under $250K", "$250K–$1M", "$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M–$100M", "$100M+"]);
eq("about amounts", [450_000, 2_500_000, 4_500_000, 12_300_000, 1_200_000_000, 9_000].map(sec.aboutAmount), ["about $450K", "about $2.5M", "about $4.5M", "about $12M", "about $1.2B", "about $10K"]);
eq("the card's note", [types.fundingNote("2026-10-14"), types.fundingNote("bad")], ["SEC filing, Oct 2026", "SEC filing"]);

/* ---------- the fetcher ---------- */

console.log("\nFair access");
check("a User-Agent that says who we are, with the company's contact", sec.SEC_UA === "Merlin data bot admin@revenuenomad.com");
{
  const calls: number[] = [];
  const answers = [{ status: 429, text: "" }, { status: 503, text: "" }, { status: 200, text: "ok" }];
  const slept: number[] = [];
  const f = sec.secFetcher({
    gapMs: 30,
    raw: async () => (calls.push(Date.now()), answers.shift() ?? { status: 200, text: "ok" }),
    sleep: async (ms) => void slept.push(ms),
  });
  const r = await f("https://www.sec.gov/x");
  eq("429 and 503 are retried with backoff, then the answer comes", [r.status, r.text, calls.length, slept.filter((x) => x >= 1000)], [200, "ok", 3, [1000, 2000]]);
  const g = sec.secFetcher({ gapMs: 40, raw: async () => (calls.push(Date.now()), { status: 200, text: "" }) });
  calls.length = 0;
  await Promise.all([g("https://www.sec.gov/a"), g("https://www.sec.gov/b"), g("https://www.sec.gov/c"), g("https://www.sec.gov/d")]);
  const gaps = calls.slice(1).map((x, i) => x - calls[i]);
  check("one request at a time, spaced (never over 10 a second)", gaps.every((x) => x >= 35), gaps);
  const h = sec.secFetcher({ gapMs: 0, raw: async () => ({ status: 403, text: "Undeclared Automated Tool" }) });
  let refused = false;
  await h("https://www.sec.gov/z").catch((e) => (refused = e instanceof sec.SecRefused));
  check("403 stops: no retry", refused);
  const k = sec.secFetcher({ gapMs: 0, retries: 2, raw: async () => ({ status: 0, text: "" }), sleep: async () => {} });
  eq("a network error, after the retries, is status 0", (await k("https://www.sec.gov/y")).status, 0);
}


/* ---------- matching ---------- */

console.log("\nMatching, conservatively");
eq("legal suffixes, Holdings, Co and EDGAR's tags go", ["ACME ROBOTICS, INC.", "Acme Robotics Holdings, Inc.", "Acme Robotics Corp /DE/", "Acme Robotics, LLC", "Acme Robotics Co.", "The Acme Robotics PBC", "Acme Robotics Inc d/b/a Acmebot"].map(m.fundingKey), Array(7).fill("acmerobotics"));
check("  but a different name stays different", m.fundingKey("Acme Robotics Technologies Inc") !== m.fundingKey("Acme Robotics"));
eq("  \"&\" and \"and\" are one", [m.fundingKey("Hadley & Crane LLC"), m.fundingKey("HADLEY AND CRANE, INC."), m.fundingKey("Hadley&Crane")], ["hadleycrane", "hadleycrane", "hadleycrane"]);
check("  but \"and\" inside a word stays", m.fundingKey("Sandbar Inc") === "sandbar" && m.fundingKey("Andover Labs") === "andoverlabs");
eq("generic names", ["Summit", "Digital Solutions LLC", "Global Capital Partners, LP", "ABC Inc", "Stealth Startup", "Quillfeather Analytics", "Zorbix"].map(m.isGenericName), [true, true, true, true, true, false, false]);
eq("the trade name after d/b/a", [m.tradeName("HOLLOWAY LABS INC D/B/A PEMBERLY ZING"), m.tradeName("Holloway Labs Inc dba Pemberly Zing"), m.tradeName("Holloway Labs Inc"), m.tradeName("Holloway Labs Inc f/k/a Old Name")], ["PEMBERLY ZING", "Pemberly Zing", null, null]);
eq("the name without its tails", ["Vantoria AI, Inc.", "VANTORIA TECHNOLOGIES INC", "Vantoria.io", "The Vantoria Labs", "Vantoria HQ", "Orbelyn Robotics Inc", "AI Inc"].map(m.coreKey), ["vantoria", "vantoria", "vantoria", "vantoria", "vantoria", "orbelynrobotics", "ai"]);
eq("a website's name part", [m.siteStems("vantoria.ai"), m.siteStems("getvantoria.com"), m.siteStems("app.vantoria.co.uk"), m.siteStems("vantoriahq.com"), m.siteStems("linkedin.com/company/x"), m.siteStems(null)], [["vantoria"], ["getvantoria", "vantoria"], ["vantoria"], ["vantoriahq", "vantoria"], [], []]);
const targets = run.fundingTargets(await t.loadSeed(), await t.loadState());
check("the companies on file are the targets, with their websites", targets.length === seed.companies.length && targets.find((x) => x.id === "c_quill")?.region === "Texas" && targets.find((x) => x.id === "c_vant")?.domain === "vantoria.ai", targets.slice(0, 2));
const idx = m.fundingIndex(targets);
const cand = (n: string) => {
  const r = m.candidateFor(n, idx);
  return "skip" in r ? r.skip : r.company.id;
};
eq("a listing's name: one company, none, two, too common", [cand("QUILLFEATHER ANALYTICS, INC."), cand("NORTHWIND TRADERS LLC"), cand("MARROWGATE LABS, INC."), cand("SUMMIT INC")], ["c_quill", "no-company", "ambiguous", "generic-name"]);
const q = targets.find((x) => x.id === "c_quill")!;
const z = targets.find((x) => x.id === "c_zorb")!;
const nohq = targets.find((x) => x.id === "c_nohq")!;
const uk = targets.find((x) => x.id === "c_uk")!;
eq("the place and industry decide", [
  m.confirmMatch(q, { name: "Quillfeather Analytics Inc", stateName: "TEXAS", industry: "Other Technology" }),
  m.confirmMatch(q, { name: "Quillfeather Analytics Inc", stateName: "OHIO", industry: "Other Technology" }),
  m.confirmMatch(q, { name: "Quillfeather Analytics Inc", stateName: "TEXAS", industry: "Residential" }),
  m.confirmMatch(z, { name: "Zorbix Inc", stateName: "COLORADO", industry: "Other Technology" }),
  m.confirmMatch(nohq, { name: "Plinkett Inc", stateName: "CALIFORNIA", industry: null }),
  m.confirmMatch(uk, { name: "Thistledown Robotics Ltd", stateName: "UNITED KINGDOM", industry: "Manufacturing" }),
  m.confirmMatch(uk, { name: "Thistledown Robotics Ltd", stateName: "CALIFORNIA", industry: "Manufacturing" }),
], [null, "place", "industry", null, "place", null, "place"]);
const usOnly = (name: string) => ({ id: "x", name, country: "United States", region: null, industry: null });
eq("a one-word name with only the country on file: the same country and 5 letters or more", [
  m.confirmMatch(usOnly("Vexlio"), { name: "Vexlio Inc", stateName: "TEXAS", industry: null }),
  m.confirmMatch(usOnly("Pask"), { name: "Pask Inc", stateName: "TEXAS", industry: null }),
  m.confirmMatch(usOnly("Vexlio"), { name: "Vexlio Ltd", stateName: "UNITED KINGDOM", industry: null }),
  m.confirmMatch(usOnly("Vexlio"), { name: "Vexlio Inc", stateName: null, industry: null }),
], [null, "place", "place", "place"]);
const rule = (f: { name: string; previousNames?: string[]; stateName?: string | null; industry?: string | null }) => {
  const r = m.matchIssuer({ stateName: null, industry: null, ...f }, idx);
  return "skip" in r ? r.skip : `${r.company.id} by ${r.rule}`;
};
eq("each rule, and what it refuses", [
  // name
  rule({ name: "QUILLFEATHER ANALYTICS INC", stateName: "TEXAS" }),
  // trade-name: the brand after d/b/a; not after f/k/a
  rule({ name: "HOLLOWAY LABS INC D/B/A PEMBERLY ZING", stateName: "ILLINOIS" }),
  rule({ name: "HOLLOWAY LABS INC F/K/A PEMBERLY ZING", stateName: "ILLINOIS" }),
  // previous-name: a company renamed since Merlin knew it
  rule({ name: "NEWCO NAME INC", previousNames: ["Quorvane Health, Inc."], stateName: "WASHINGTON" }),
  rule({ name: "NEWCO NAME INC", previousNames: ["Summit Inc"], stateName: "WASHINGTON" }),
  // name-core: the tails go and the website agrees; one-word core: the country must agree
  rule({ name: "VANTORIA AI, INC.", stateName: "TEXAS" }),
  rule({ name: "VANTORIA TECHNOLOGIES INC", stateName: "TEXAS" }),
  rule({ name: "VANTORIA TECHNOLOGIES INC", stateName: "OHIO" }),
  rule({ name: "VANTORIA TECHNOLOGIES INC", stateName: null }),
  // the website says another name: no match
  rule({ name: "GLIMMERAX TECHNOLOGIES INC", stateName: "COLORADO" }),
  // two companies with the core: ambiguous
  rule({ name: "TORVANTA TECHNOLOGIES INC", stateName: "TEXAS" }),
  // website: a name of two words or more run together is the company's website
  rule({ name: "ORBELYN ROBOTICS, INC.", stateName: "MASSACHUSETTS", industry: "Manufacturing" }),
  rule({ name: "ORBELYNROBOTICS LLC", stateName: "MASSACHUSETTS" }),
  rule({ name: "ORBELYN ROBOTICS, INC.", stateName: "UNITED KINGDOM" }),
  rule({ name: "ORBELYN ROBOTICS, INC.", stateName: "MASSACHUSETTS", industry: "Residential" }),
  // & and and
  rule({ name: "HADLEY AND CRANE LLC", stateName: "OREGON" }),
], [
  "c_quill by name",
  "c_zing by trade-name",
  "no-company",
  "c_quor by previous-name",
  "no-company",
  "c_vant by name-core",
  "c_vant by name-core",
  "place",
  "place",
  "no-company",
  "ambiguous",
  "c_orb by website",
  "no-company",
  "place",
  "industry",
  "c_hadley by name",
]);
check("  the exact name still wins over the rest", ((r) => "company" in r && r.company.id === "c_tor1" && r.rule === "name")(m.candidateRule({ name: "TORVANTA INC" }, idx)));

/* ---------- SEC's quarterly data sets ---------- */

console.log("\nForm D data sets");
const ds = await import("../lib/funding/datasets");
const bf = await import("../lib/funding/backfill");
const raisesMod = await import("../lib/funding/raises");
const { deflateRawSync } = await import("node:zlib");
/** A zip of these files (method 8, or `method` for one that must never be opened). No CRC: the reader doesn't check it. */
function zipOf(files: { name: string; text: string; method?: number }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let off = 0;
  for (const f of files) {
    const raw = Buffer.from(f.text, "utf8");
    const method = f.method ?? 8;
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const name = Buffer.from(f.name, "utf8");
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(off, 42);
    locals.push(lh, name, data);
    centrals.push(ch, name);
    off += lh.length + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const SUB_H = "ACCESSIONNUMBER\tFILE_NUM\tFILING_DATE\tSIC_CODE\tSCHEMAVERSION\tSUBMISSIONTYPE\tTESTORLIVE\tOVER100PERSONSFLAG\tOVER100ISSUERFLAG";
const ISS_H = "ACCESSIONNUMBER\tIS_PRIMARYISSUER_FLAG\tISSUER_SEQ_KEY\tCIK\tENTITYNAME\tSTREET1\tSTREET2\tCITY\tSTATEORCOUNTRY\tSTATEORCOUNTRYDESCRIPTION\tZIPCODE\tISSUERPHONENUMBER\tJURISDICTIONOFINC\tISSUER_PREVIOUSNAME_1\tISSUER_PREVIOUSNAME_2\tISSUER_PREVIOUSNAME_3\tEDGAR_PREVIOUSNAME_1\tEDGAR_PREVIOUSNAME_2\tEDGAR_PREVIOUSNAME_3\tENTITYTYPE\tENTITYTYPEOTHERDESC\tYEAROFINC_TIMESPAN_CHOICE\tYEAROFINC_VALUE_ENTERED";
const OFF_H = "ACCESSIONNUMBER\tINDUSTRYGROUPTYPE\tINVESTMENTFUNDTYPE\tIS40ACT\tREVENUERANGE\tAGGREGATENETASSETVALUERANGE\tFEDERALEXEMPTIONS_ITEMS_LIST\tISAMENDMENT\tPREVIOUSACCESSIONNUMBER\tSALE_DATE\tYETTOOCCUR\tMORETHANONEYEAR\tISEQUITYTYPE\tISDEBTTYPE\tISOPTIONTOACQUIRETYPE\tISSECURITYTOBEACQUIREDTYPE\tISPOOLEDINVESTMENTFUNDTYPE\tISTENANTINCOMMONTYPE\tISMINERALPROPERTYTYPE\tISOTHERTYPE\tDESCRIPTIONOFOTHERTYPE\tISBUSINESSCOMBINATIONTRANS\tBUSCOMBCLARIFICATIONOFRESP\tMINIMUMINVESTMENTACCEPTED\tOVER100RECIPIENTFLAG\tTOTALOFFERINGAMOUNT\tTOTALAMOUNTSOLD\tTOTALREMAINING\tSALESAMTCLARIFICATIONOFRESP\tHASNONACCREDITEDINVESTORS\tNUMBERNONACCREDITEDINVESTORS\tTOTALNUMBERALREADYINVESTED\tSALESCOMM_DOLLARAMOUNT\tSALESCOMM_ISESTIMATE\tFINDERSFEE_DOLLARAMOUNT\tFINDERSFEE_ISESTIMATE\tFINDERFEECLARIFICATIONOFRESP\tGROSSPROCEEDSUSED_DOLLARAMOUNT\tGROSSPROCEEDSUSED_ISESTIMATE\tGROSSPROCEEDSUSED_CLAROFRESP\tAUTHORIZEDREPRESENTATIVE";
interface Fx { acc: string; file: string; filed: string; form?: "D" | "D/A"; name: string; city?: string; st?: string; stName?: string; prev?: string[]; industry?: string; fundType?: string; prevAcc?: string; sale?: string; yet?: boolean; eq?: boolean; debt?: boolean; option?: boolean; fund?: boolean; other?: string; comb?: boolean; offered?: string; sold?: string; live?: string }
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const sasDay = (d: string) => `${d.slice(8, 10)}-${MON[Number(d.slice(5, 7)) - 1]}-${d.slice(0, 4)}`;
const tf = (b?: boolean) => (b ? "true" : "false");
function tables(xs: Fx[]) {
  const sub = [SUB_H, ...xs.map((x) => [x.acc, `${x.file}   `, sasDay(x.filed), "", "X0708", x.form ?? "D", x.live ?? "LIVE", "", ""].join("\t"))].join("\n");
  const iss = [ISS_H, ...xs.map((x) => [x.acc, "YES", "101", "0009990100", x.name, "1 Example Way", "", x.city ?? "SOMEWHERE", x.st ?? "TX", x.stName ?? "TEXAS", "00000", "555-0100", "DELAWARE", x.prev?.[0] ?? "", x.prev?.[1] ?? "", "", "", "", "", "Corporation", "", "withinFiveYears", "2021"].join("\t"))].join("\n");
  const off = [OFF_H, ...xs.map((x) => [x.acc, x.industry ?? "Other Technology", x.fundType ?? "", "", "Decline to Disclose", "", "06b", tf(x.form === "D/A"), x.prevAcc ?? "", x.sale ?? "", x.yet ? "true" : "", "false", tf(x.eq ?? !x.debt), tf(x.debt), tf(x.option), "", tf(x.fund), "", "", tf(!!x.other), x.other ?? "", tf(x.comb), "", "0", "", x.offered ?? "5000000", x.sold ?? "1000000", "0", "", "false", "", "3", "0", "", "0", "", "", "0", "", "", "false"].join("\t"))].join("\n");
  return { sub, iss, off };
}
const PEOPLE_TSV = `ACCESSIONNUMBER\tRELATEDPERSON_SEQ_KEY\tFIRSTNAME\tMIDDLENAME\tLASTNAME\n0009990100-25-000001\t1\tExecone\t\tZzyzxalpha\n0009990100-25-000001\t2\tDirectwo\t\tZzyzxbeta`;
const zipFor = (q: string, xs: Fx[], peopleMethod = 99) => {
  const tb = tables(xs);
  return zipOf([
    { name: `${q.toUpperCase()}_d/SIGNATURES.tsv`, text: `ACCESSIONNUMBER\tSIGNATURENAME\n0009990100-25-000001\tSignthree Zzyzxgamma`, method: peopleMethod },
    { name: `${q.toUpperCase()}_d/FORMDSUBMISSION.tsv`, text: tb.sub },
    { name: `${q.toUpperCase()}_d/RELATEDPERSONS.tsv`, text: PEOPLE_TSV, method: peopleMethod },
    { name: `${q.toUpperCase()}_d/ISSUERS.tsv`, text: tb.iss },
    { name: `${q.toUpperCase()}_d/OFFERING.tsv`, text: tb.off },
  ]);
};
eq("SEC's dates", [ds.dataDay("30-SEP-2026"), ds.dataDay("1-JAN-2025"), ds.dataDay("2026-09-30"), ds.dataDay("soon")], ["2026-09-30", "2025-01-01", "2026-09-30", ""]);
eq("quarters", [ds.quarterOf("2026-11-25"), ds.quarterDays("2026q3"), ds.quarterDays("2024q1").to, ds.quartersBetween("2023-11-25", "2026-11-25").length, ds.quartersBetween("2025-12-01", "2026-02-01")], ["2026q4", { from: "2026-07-01", to: "2026-09-30" }, "2024-03-31", 13, ["2025q4", "2026q1"]]);
const listingHtml = `<a href="/files/datastandardsinnovation/data/form-d-data-sets/2026q3_d.zip">2026 Q3</a> <a href="/files/structureddata/data/form-d-data-sets/2026q1_d.zip">2026 Q1</a> <a href="https://evil.example.com/2025q4_d.zip">x</a>`;
eq("the listing page: each quarter's zip on SEC, wherever its folder is", [...ds.parseDatasetListing(listingHtml)], [
  ["2026q3", "https://www.sec.gov/files/datastandardsinnovation/data/form-d-data-sets/2026q3_d.zip"],
  ["2026q1", "https://www.sec.gov/files/structureddata/data/form-d-data-sets/2026q1_d.zip"],
]);
const Q1: Fx[] = [
  // One offering, its D and a D/A in the same quarter: the latest amount wins.
  { acc: "0009990100-25-000001", file: "021-000001", filed: "2025-10-30", name: "VANTORIA AI, INC.", sale: "2025-10-20", sold: "1000000" },
  { acc: "0009990100-25-000002", file: "021-000001", filed: "2025-12-01", form: "D/A", prevAcc: "0009990100-25-000001", name: "VANTORIA AI, INC.", sale: "2025-10-20", sold: "2500000" },
  { acc: "0009990101-25-000001", file: "021-000002", filed: "2025-11-03", name: "KELPWISE SOFTWARE FUND I LP", industry: "Pooled Investment Fund", fundType: "Venture Capital Fund", fund: true },
  { acc: "0009990102-25-000001", file: "021-000003", filed: "2025-11-04", name: "QUILLFEATHER ANALYTICS INC", comb: true },
  { acc: "0009990103-25-000001", file: "021-000004", filed: "2025-11-05", name: "ZORBIX INC", st: "CO", stName: "COLORADO", sale: "2022-01-05" },
  { acc: "0009990104-25-000001", file: "021-000005", filed: "2025-11-06", name: "NORTHWIND TRADERS LLC" },
  { acc: "0009990105-25-000001", file: "021-000006", filed: "2025-11-07", form: "D/A", prevAcc: "0009990105-21-000001", name: "UNHEARDOF WIDGETS INC", sale: "2025-06-01" },
  { acc: "0009990106-25-000001", file: "021-000007", filed: "2025-11-10", name: "ORBELYN ROBOTICS, INC.", st: "MA", stName: "MASSACHUSETTS", industry: "Manufacturing", sale: "2025-11-01", sold: "750000", debt: true, option: true, eq: false },
  { acc: "0009990107-25-000001", file: "021-000008", filed: "2025-11-11", name: "HOLLOWAY LABS INC D/B/A PEMBERLY ZING", st: "IL", stName: "ILLINOIS", sale: "2025-11-02", sold: "300000", other: "SAFE" },
  { acc: "0009990108-25-000001", file: "021-000009", filed: "2025-11-12", name: "NEWCO NAME INC", prev: ["Quorvane Health, Inc."], st: "WA", stName: "WASHINGTON", industry: "Other Health Care", sale: "2025-11-03", sold: "2000000" },
  { acc: "0009990109-25-000001", file: "021-000010", filed: "2025-11-13", name: "GLIMMERAX TECHNOLOGIES INC", st: "CO", stName: "COLORADO" },
  { acc: "0009990110-25-000001", file: "021-000011", filed: "2025-11-14", name: "TORVANTA TECHNOLOGIES INC" },
  { acc: "0009990111-25-000001", file: "021-000012", filed: "2025-11-17", name: "HADLEY AND CRANE LLC", st: "OR", stName: "OREGON", sale: "2025-11-15", sold: "0" },
  { acc: "0009990112-25-000001", file: "021-000013", filed: "2025-11-18", name: "QUILLFEATHER ANALYTICS INC", live: "TEST" },
];
const Q2: Fx[] = [
  // The same offering amended next quarter (renamed since): found by its file number, the amount updated.
  { acc: "0009990100-26-000001", file: "021-000001", filed: "2026-02-02", form: "D/A", prevAcc: "0009990100-25-000002", name: "VANTORIA HOLDINGS INC", sale: "2025-10-20", sold: "4750000" },
  // A D that sold nothing last quarter, then its D/A: a raise once something sold.
  { acc: "0009990111-26-000001", file: "021-000012", filed: "2026-02-10", form: "D/A", prevAcc: "0009990111-25-000001", name: "HADLEY AND CRANE LLC", st: "OR", stName: "OREGON", sale: "2025-11-15", sold: "900000" },
];
const zq1 = zipFor("2025q4", Q1);
let opened = true;
try {
  const files = ds.unzipSome(zq1, ds.wantTable);
  eq("only the three tables are inflated: the people tables never are (an entry no reader could open stays shut)", [...files.keys()].map((k) => k.split("/")[1]).sort(), ["FORMDSUBMISSION.tsv", "ISSUERS.tsv", "OFFERING.tsv"]);
} catch {
  opened = false;
}
check("  and the zip reads", opened);
const f1 = ds.readDatasetZip(zq1);
const vant = f1.find((x) => x.accession === "0009990100-25-000001")!;
eq("a filing as the data set gives it", [vant.fileNum, vant.filed, vant.form, vant.name, vant.city, vant.stateName, vant.firstSale, vant.sold, vant.offered, vant.industry, vant.isFund, vant.combination], ["021-000001", "2025-10-30", "D", "VANTORIA AI, INC.", "SOMEWHERE", "TEXAS", "2025-10-20", 1000000, 5000000, "Other Technology", false, false]);
eq("  the amendment, its previous accession; the fund; the merger; previous names", [f1[1].form, f1[1].amendment, f1[1].previousAccession, f1[2].isFund, f1[3].combination, f1.find((x) => x.name === "NEWCO NAME INC")!.previousNames], ["D/A", true, "0009990100-25-000001", true, true, ["Quorvane Health, Inc."]]);
check("  a test filing is left out", !f1.some((x) => x.accession === "0009990112-25-000001") && f1.length === Q1.length - 1);
check("  no person in what is read", !PEOPLE.some((p) => JSON.stringify(f1).includes(p.split(" ")[1])));

console.log("\nOne raise per offering");
const NOWB = "2026-11-25T12:00:00.000Z";
const raisesB: import("../lib/funding/types").FundingRaise[] = [];
const qc1 = bf.processQuarter(f1, idx, raisesB, Date.parse(NOWB), NOWB);
eq("a quarter's counts: offerings, matched by rule, unmatched by reason", [qc1.filings, qc1.offerings, qc1.matched, qc1.rules, qc1.unmatched], [
  13,
  12,
  4,
  { "name-core": 1, website: 1, "trade-name": 1, "previous-name": 1 },
  { fund: 1, "business-combination": 1, "old-sale": 1, "no-company": 2, amendment: 1, ambiguous: 1, "no-amount": 1 },
]);
const qc2 = bf.processQuarter(ds.readDatasetZip(zipFor("2026q1", Q2)), idx, raisesB, Date.parse(NOWB), NOWB);
eq("next quarter: the amendment updates the raise on file, and a D/A that sold makes one", [qc2.offerings, qc2.matched, qc2.rules, qc2.unmatched], [2, 2, { "name-core": 1, name: 1 }, {}]);
const rv = raisesB.find((r) => r.companyId === "c_vant")!;
eq("the raise: its file number, every filing, the first and latest filing, the first sale, the latest amounts, the band", [rv.fileNum, rv.accessions, rv.filed, rv.lastFiled, rv.firstSale, rv.sold, rv.offered, rv.band, rv.round, rv.rule, rv.via, rv.source], [
  "021-000001", ["0009990100-25-000001", "0009990100-25-000002", "0009990100-26-000001"], "2025-10-30", "2026-02-02", "2025-10-20", 4750000, 5000000, "$1M–$5M", "equity", "name-core", "history", "SEC filing",
]);
eq("the kind of security, when the filing says", ["c_orb", "c_zing", "c_quor", "c_hadley"].map((id) => raisesB.find((r) => r.companyId === id)?.round ?? null), ["convertible note", "SAFE", "equity", "equity"]);
const hadley = raisesB.find((r) => r.companyId === "c_hadley")!;
eq("  made from the D/A: the D that sold nothing, a quarter before, wasn't kept", hadley.accessions, ["0009990111-26-000001"]);
bf.processQuarter(f1, idx, raisesB, Date.parse(NOWB), NOWB);
eq("  reading that quarter again finds the D by its file number", raisesB.find((r) => r.companyId === "c_hadley")!.accessions, ["0009990111-26-000001", "0009990111-25-000001"]);
const before = JSON.stringify(raisesB);
bf.processQuarter(f1, idx, raisesB, Date.parse(NOWB), NOWB);
check("reading a quarter again changes nothing", JSON.stringify(raisesB) === before);
check("no company is created from a data set, and no person is kept", !JSON.stringify(raisesB).includes("Northwind") && !PEOPLE.some((p) => JSON.stringify(raisesB).includes(p.split(" ")[1])));

console.log("\nWhat the record says");
eq("amounts, short and exact", [4_750_000, 450_000, 12_300_000, 1_200_000_000, 800, 999_999, 125_400, 2_000_000].map(types.raiseAmount), ["$4.75M", "$450K", "$12.3M", "$1.2B", "$800", "$1M", "$125K", "$2M"]);
const NOWMS = Date.parse(NOWB);
const cf = types.companyFunding([rv], false)!;
eq("a raise as a fact", [cf, types.fundingLine(cf.raises[0]), types.lastRaiseWords(cf, NOWMS)], [
  { raises: [{ on: "2025-10-20", amount: "$4.75M", usd: 4750000, round: "equity", source: "SEC filing" }], last: "2025-10-20" },
  "Raised $4.75M (equity) · Oct 2025 · SEC filing",
  "Last raise 13 months ago",
]);
const cfl = types.companyFunding([rv], true)!;
eq("  at a locked company: the band and the month, never the exact amount or day", [cfl, types.fundingLine(cfl.raises[0])], [
  { raises: [{ on: "2025-10", amount: "$1M–$5M", round: "equity", source: "SEC filing" }], last: "2025-10" },
  "Raised $1M–$5M (equity) · Oct 2025 · SEC filing",
]);
const two = types.companyFunding([rv, { ...rv, firstSale: "2026-09-01", sold: 300_000, round: "SAFE" }], false)!;
eq("  newest first, a SAFE reads \"a SAFE\"", two.raises.map(types.fundingLine), ["Raised $300K (a SAFE) · Sep 2026 · SEC filing", "Raised $4.75M (equity) · Oct 2025 · SEC filing"]);
eq("how long ago", [types.raiseAgo("2026-11-20", NOWMS), types.raiseAgo("2026-11-02", NOWMS), types.raiseAgo("2025-11-25", NOWMS), types.raiseAgo("2024-06-01", NOWMS), types.raiseAgo("2026-10", NOWMS)], ["this week", "this month", "12 months ago", "2 years ago", "1 month ago"]);
eq("raised in the last 12 months, 3 years", [types.raisedWithin(cf, 12, NOWMS), types.raisedWithin(cf, 36, NOWMS), types.raisedWithin(two, 12, NOWMS), types.raisedWithin(undefined, 12, NOWMS)], [false, true, true, false]);

/* ---------- the daily run ---------- */

console.log("\nThe daily run");
const NOW = "2026-11-19T08:00:00.000Z";
const docs: Record<string, string> = {};
const urls: string[] = [];
const doc = (cik: string, acc: string, xml: string) => void (docs[sec.primaryDocUrl(cik, acc)] = xml);
const withPrev = (xml: string, prev: string) => xml.replace("<newOrAmendment>", `<newOrAmendment><previousAccessionNumber>${prev}</previousAccessionNumber>`);
// Mon 2026-11-16: an index; Tue 2026-11-17: the index can't be read, full-text search answers; Wed 2026-11-18: not posted yet (404, recent).
const day16 = indexText("2026-11-16", [
  idxLine("D", "QUILLFEATHER ANALYTICS, INC.", "9990001", "2026-11-16", "0009990001-26-000001"),
  idxLine("D/A", "ZORBIX INC", "9990002", "2026-11-16", "0009990002-26-000001"),
  idxLine("D", "NORTHWIND TRADERS LLC", "9990003", "2026-11-16", "0009990003-26-000001"),
  idxLine("D", "SUMMIT INC", "9990004", "2026-11-16", "0009990004-26-000001"),
  idxLine("D", "MARROWGATE LABS, INC.", "9990005", "2026-11-16", "0009990005-26-000001"),
  idxLine("D", "KELPWISE SOFTWARE HOLDINGS, INC.", "9990006", "2026-11-16", "0009990006-26-000001"),
  idxLine("D", "BRINESTONE SYSTEMS LLC", "9990007", "2026-11-16", "0009990007-26-000001"),
  idxLine("D", "ZORBIX INC", "9990002", "2026-11-16", "0009990002-26-000002"),
  idxLine("D", "PLINKETT INC", "9990008", "2026-11-16", "0009990008-26-000001"),
]);
doc("9990001", "0009990001-26-000001", formD({ name: "Quillfeather Analytics, Inc.", types: "<isOtherType>true</isOtherType><descriptionOfOtherType>SAFE</descriptionOfOtherType>" }));
// A D/A of an older Zorbix raise Merlin never read: the amendment says what it sold, and it is a raise of June 2025.
doc("9990002", "0009990002-26-000001", withPrev(formD({ name: "Zorbix Inc", state: "CO", stateName: "COLORADO", amendment: true, sold: "2000000", firstSale: "2025-06-01" }), "0009990002-25-000009"));
doc("9990006", "0009990006-26-000001", formD({ name: "Kelpwise Software Holdings, Inc.", state: "OR", stateName: "OREGON", industry: "Pooled Investment Fund" }));
doc("9990007", "0009990007-26-000001", formD({ name: "Brinestone Systems LLC", state: "FL", stateName: "FLORIDA", sold: "0" }));
doc("9990002", "0009990002-26-000002", formD({ name: "Zorbix Inc", state: "CO", stateName: "COLORADO", sold: "12300000", firstSale: "2026-11-03" }));
doc("9990008", "0009990008-26-000001", formD({ name: "Plinkett Inc", state: "CA", stateName: "CALIFORNIA" }));
const day17Efts = {
  hits: {
    total: { value: 1 },
    hits: [{ _id: "0009990009-26-000001:primary_doc.xml", _source: { ciks: ["0009990009"], display_names: ["Thistledown Robotics Ltd  (CIK 0009990009)"], file_date: "2026-11-17", form: "D", adsh: "0009990009-26-000001", biz_states: ["X0"] } }],
  },
};
doc("9990009", "0009990009-26-000001", formD({ name: "Thistledown Robotics Ltd", state: "X0", stateName: "UNITED KINGDOM", industry: "Manufacturing", sold: "800000", firstSale: "2023-01-10" }));
const fixtureFetch: import("../lib/funding/sec").SecFetch = async (u) => {
  urls.push(u);
  if (u === sec.dayIndexUrl("2026-11-16")) return { status: 200, text: day16 };
  if (u === sec.dayIndexUrl("2026-11-17")) return { status: 500, text: "" };
  if (u.startsWith(sec.eftsUrl("2026-11-17"))) return { status: 200, text: JSON.stringify(day17Efts) };
  if (u in docs) return { status: 200, text: docs[u] };
  return { status: 404, text: "" };
};
eq("the days due: the last five before today, oldest first", run.dueDays(types.emptyFunding(), Date.parse(NOW)), ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18"]);
check("tests never reach EDGAR without a fetch of their own", !(await run.runFunding({ now: NOW })).ran);
check("  nor the backfill", !(await run.runBackfill({ now: NOW })).ran);

const dry = await run.runFunding({ fetch: fixtureFetch, now: NOW, dryRun: true });
check("a dry run keeps nothing", dry.ran && dry.events.length === 3 && !(await t.loadState()).funding, dry.counts);

urls.length = 0;
const r1 = await run.runFunding({ fetch: fixtureFetch, now: NOW });
const c1 = r1.counts!;
eq("filings read, matched, and unmatched by reason", [c1.filings, c1.read, c1.matched, c1.unmatched], [
  10,
  7,
  3,
  { "no-company": 1, "generic-name": 1, ambiguous: 1, fund: 1, "no-amount": 1, place: 1, "old-sale": 1 },
]);
check("only a filing a rule finds one company for is fetched (a D/A too)", urls.filter((u) => u.endsWith("primary_doc.xml")).length === 7 && !urls.some((u) => /9990003|9990004|9990005/.test(u)), urls);
check("every request is to SEC", urls.every((u) => /^https:\/\/(?:www|efts)\.sec\.gov\//.test(u)));
const s1 = await t.loadState();
const ev = s1.funding!.raises!;
eq("one raise per offering: the days, the exact amount and its band, the security, the source", ev.map((e) => [e.companyId, e.filed, e.firstSale, e.sold, e.band, e.round, e.via, e.source]), [
  ["c_quill", "2026-11-16", "2026-11-02", 4500000, "$1M–$5M", "SAFE", "daily", "SEC filing"],
  ["c_zorb", "2026-11-16", "2025-06-01", 2000000, "$1M–$5M", "equity", "daily", "SEC filing"],
  ["c_zorb", "2026-11-16", "2026-11-03", 12300000, "$5M–$20M", "equity", "daily", "SEC filing"],
]);
eq("days read are kept; the day not posted yet is not", Object.keys(s1.funding!.days).sort(), ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"]);
const raw = readFileSync(path.join(dir, "intel.json"), "utf8");
check("no person's name anywhere in the state", !PEOPLE.some((p) => raw.includes(p) || raw.includes(p.split(" ")[1])));
check("no company is ever created from a filing", s1.companies.length === 0 && !raw.includes("NORTHWIND") && !raw.includes("Northwind"));

const r2 = await run.runFunding({ fetch: fixtureFetch, now: "2026-11-19T20:00:00.000Z" });
check("a second run reads only the day still due, and adds nothing twice", r2.counts!.days.length === 0 && (await t.loadState()).funding!.raises!.length === 3, r2.counts);
// The same raise filed again on a later day, as a new D with the same first sale; and a D/A of a raise on file.
const again = async (u: string) =>
  u === sec.dayIndexUrl("2026-11-18")
    ? { status: 200, text: indexText("2026-11-18", [idxLine("D", "ZORBIX INC", "9990002", "2026-11-18", "0009990002-26-000003"), idxLine("D/A", "QUILLFEATHER ANALYTICS INC", "9990001", "2026-11-18", "0009990001-26-000002")]) }
    : u === sec.primaryDocUrl("9990002", "0009990002-26-000003")
      ? { status: 200, text: formD({ name: "Zorbix Inc", state: "CO", stateName: "COLORADO", firstSale: "2026-11-03", sold: "12300000" }) }
      : u === sec.primaryDocUrl("9990001", "0009990001-26-000002")
        ? { status: 200, text: withPrev(formD({ name: "Quillfeather Analytics, Inc.", amendment: true, sold: "5250000", types: "<isOtherType>true</isOtherType><descriptionOfOtherType>SAFE</descriptionOfOtherType>" }), "0009990001-26-000001") }
        : { status: 404, text: "" };
const r3 = await run.runFunding({ fetch: again, now: "2026-11-20T08:00:00.000Z" });
eq("the same first sale filed again is a duplicate; a D/A updates its raise", [r3.counts!.matched, r3.counts!.unmatched.duplicate, r3.counts!.updated], [0, 1, 1]);
const s3 = await t.loadState();
const quillR = s3.funding!.raises!.find((r) => r.companyId === "c_quill")!;
eq("  the raise has the D/A's amount and both filings", [quillR.sold, quillR.accessions, quillR.lastFiled, s3.funding!.raises!.length], [5250000, ["0009990001-26-000001", "0009990001-26-000002"], "2026-11-18", 3]);
eq("totals add up over runs", [s3.funding!.totals.filings, s3.funding!.totals.matched], [12, 3]);
const refusing = async () => ({ status: 403, text: "" });
const r4 = await run.runFunding({ fetch: sec.secFetcher({ raw: refusing, gapMs: 0 }), now: "2026-11-24T08:00:00.000Z" });
check("SEC refusing stops the run and says so", !!r4.counts?.error && /403/.test(r4.counts.error), r4.counts);
// EDGAR answers 403 for a missing file: a weekend is never asked for, and a weekday whose index
// answers 403 is read through full-text search instead of stopping the run.
const asked: string[] = [];
const missingIndex = async (u: string) => {
  asked.push(u);
  if (u.includes("/daily-index/")) return { status: 403, text: "" };
  if (u.startsWith("https://efts.sec.gov/")) return { status: 200, text: JSON.stringify({ hits: { total: { value: 0 }, hits: [] } }) };
  return { status: 404, text: "" };
};
const r5 = await run.runFunding({ fetch: sec.secFetcher({ raw: missingIndex, gapMs: 0 }), now: "2026-12-01T08:00:00.000Z" });
check("a 403 on a day's index alone doesn't stop the run", !r5.counts?.error, r5.counts);
check("a weekend is never asked for", !asked.some((u) => /form\.2026112[89]\.idx/.test(u)), asked.filter((u) => u.includes("daily-index")));
check("a weekday with no index is searched instead", asked.some((u) => u.includes("efts.sec.gov") && u.includes("2026-11-30")), asked.length);

/* ---------- the history backfill ---------- */

console.log("\nThe history backfill (resumable, a quarter at a time)");
const BNOW = "2026-11-25T09:00:00.000Z";
const zips: Record<string, Buffer> = {
  "https://www.sec.gov/files/structureddata/data/form-d-data-sets/2026q2_d.zip": zipFor("2026q2", Q1),
  "https://www.sec.gov/files/datastandardsinnovation/data/form-d-data-sets/2026q3_d.zip": zipFor("2026q3", Q2),
};
const listing = `<a href="/files/datastandardsinnovation/data/form-d-data-sets/2026q3_d.zip">Q3</a><a href="/files/structureddata/data/form-d-data-sets/2026q2_d.zip">Q2</a><a href="/files/structureddata/data/form-d-data-sets/2019q1_d.zip">2019</a>`;
const bAsked: string[] = [];
const pages: import("../lib/funding/sec").SecFetch = async (u) => (bAsked.push(u), u === ds.DATASETS_PAGE ? { status: 200, text: listing } : { status: 404, text: "" });
const bytes: import("../lib/funding/sec").SecFetchBytes = async (u) => (bAsked.push(u), zips[u] ? { status: 200, body: zips[u] } : { status: 404, body: Buffer.alloc(0) });
const b1 = await run.runBackfill({ fetch: pages, bytes, now: BNOW, maxQuarters: 1 });
const sb1 = (await t.loadState()).funding!;
eq("one quarter now, the rest next time: what is wanted, read and left", [b1.wanted, Object.keys(b1.quarters), b1.left, b1.done, Object.keys(sb1.backfill!.quarters), !!sb1.backfill!.doneAt], [["2026q2", "2026q3"], ["2026q2"], ["2026q3"], false, ["2026q2"], false]);
check("  older than three years is never read", !bAsked.some((u) => u.includes("2019q1")));
check("  kept after the quarter: the raises from it are on file", sb1.raises!.some((r) => r.companyId === "c_vant" && r.sold === 2500000) && sb1.raises!.some((r) => r.companyId === "c_quill" && r.via === "daily"));
check("  and it is still due", run.backfillDue(sb1, Date.parse(BNOW) + 11 * 60_000));
const b2 = await run.runBackfill({ fetch: pages, bytes, now: BNOW });
const sb2 = (await t.loadState()).funding!;
eq("the next run reads the rest, then the days since the last quarter through the daily indexes", [Object.keys(b2.quarters), b2.left, b2.done, !!sb2.backfill!.doneAt, b2.gap ? b2.gap.at.slice(0, 10) : null], [["2026q3"], [], true, true, "2026-11-25"]);
check("  the days since: from Oct 1 to yesterday, never a weekend", bAsked.some((u) => u.endsWith("form.20261001.idx")) && bAsked.some((u) => u.endsWith("form.20261124.idx")) && !bAsked.some((u) => u.endsWith("form.20261003.idx")) && !bAsked.some((u) => u.endsWith("form.20261125.idx")));
eq("  the raise updated by the next quarter's amendment", sb2.raises!.find((r) => r.companyId === "c_vant")!.sold, 4750000);
check("  done: not due again until a week has passed (a new quarter)", !run.backfillDue(sb2, Date.parse(BNOW) + 6 * 86_400_000) && run.backfillDue(sb2, Date.parse(BNOW) + 8 * 86_400_000));
bAsked.length = 0;
const b3 = await run.runBackfill({ fetch: pages, bytes, now: "2026-11-25T10:00:00.000Z" });
check("a run with nothing left reads no zip again", b3.ran && !Object.keys(b3.quarters).length && !bAsked.some((u) => u.endsWith(".zip")), bAsked);
const broken = await run.runBackfill({ fetch: async () => ({ status: 200, text: "<html>moved</html>" }), bytes, now: "2026-12-05T10:00:00.000Z" });
check("a listing it can't read stops the step and says so; it tries again in 6 hours", !!broken.error && run.backfillDue((await t.loadState()).funding, Date.parse("2026-12-05T17:00:00Z")) && !run.backfillDue((await t.loadState()).funding, Date.parse("2026-12-05T12:00:00Z")), broken.error);
const raw2 = readFileSync(path.join(dir, "intel.json"), "utf8");
check("no person's name anywhere in the state after the backfill", !PEOPLE.some((p) => raw2.includes(p) || raw2.includes(p.split(" ")[1])));
check("no company created by the backfill", (await t.loadState()).companies.length === 0 && !raw2.includes("UNHEARDOF") && !raw2.includes("NEWCO"));
process.env.RN_FUNDING = "1";
const before2 = Date.now();
const started = await run.maybeFunding(Date.parse("2026-12-06T10:00:00Z"));
check("on a page load the backfill starts in the background, never waited on", started && Date.now() - before2 < 2000);
delete process.env.RN_FUNDING;

/* ---------- Pilot metrics ---------- */

console.log("\nPilot metrics");
const PNOW = Date.parse("2026-11-26T09:00:00Z");
const ps = types.fundingAdminStats((await t.loadState()).funding, PNOW);
check("counts only, with the switch", ps.enabled === false && !JSON.stringify(ps).includes("c_quill") && !JSON.stringify(ps).includes("Vantoria"), ps);
eq("companies with a raise in 12 months and 3 years, raises by rule, the backfill's progress", [ps.companies12m, ps.companies3y, ps.raises, ps.rules, ps.backfill?.quarters, !!ps.backfill?.doneAt], [2, 7, 8, { name: 4, "name-core": 1, website: 1, "trade-name": 1, "previous-name": 1 }, 2, true]);
check("  and they reach the admin view's stats type", "funding" in ({ funding: ps } as Partial<import("../lib/tableTypes").AdminStats>));

/* ---------- the record, the connector ---------- */

console.log("\nThe company record and the connector");
const view = await t.buildView("tok-sal", { fresh: true });
const pub = (id: string) => t.tableInternals.pubId(id);
const quillRec = view.companies.find((c) => c.id === pub("c_quill"))!;
const vantRec = view.companies.find((c) => c.id === pub("c_vant"))!;
eq("a company the member sees: each raise exact, newest first", quillRec.funding, { raises: [{ on: "2026-11-02", amount: "$5.25M", usd: 5250000, round: "SAFE", source: "SEC filing" }], last: "2026-11-02" });
eq("a locked company: free, the band and the month only", [vantRec.hidden, vantRec.funding], [true, { raises: [{ on: "2025-10", amount: "$1M–$5M", round: "equity", source: "SEC filing" }], last: "2025-10" }]);
check("  no exact amount or day of a locked company anywhere in the view", !JSON.stringify(vantRec).includes("4750000") && !JSON.stringify(vantRec).includes("2025-10-20"));
check("a company with no raise carries none", !view.companies.find((c) => c.id === pub("c_glim"))!.funding);
const tools = await import("../lib/mcp/tools");
const sal = (await t.memberForToken("tok-sal"))!;
const gq = await tools.getCompany({ member: sal, origin: "https://merlin.example.com" }, { company: pub("c_quill") });
// The filing is dated 2026-11-02, so how long ago it reads moves with the calendar: the list must match, the words only their shape.
eq("get_company carries the funding list", gq.funding, [{ line: "Raised $5.25M (a SAFE) · Nov 2026 · SEC filing", date: "2026-11-02", amount: "$5.25M", amount_usd: 5250000, security: "SAFE", source: "SEC filing" }]);
check("and says how long ago the last raise was", /^Last raise (this month|\d+ months? ago)$/.test(String(gq.last_raise)), gq.last_raise);
const gv = await tools.getCompany({ member: sal, origin: "https://merlin.example.com" }, { company: pub("c_vant") });
eq("  and at a locked company, the band and month", gv.funding, [{ line: "Raised $1M–$5M (equity) · Oct 2025 · SEC filing", date: "2025-10", amount: "$1M–$5M", security: "equity", source: "SEC filing" }]);
const sc = await tools.searchCompanies({ member: sal, origin: "https://merlin.example.com" }, {});
check("search_companies carries it too", JSON.stringify(sc).includes("Last raise"));

/* ---------- filters and the sort ---------- */

console.log("\nFilters: raised in the last 12 months, 3 years");
const M = await import("../app/post/model");
const rowOf = (key: string, last: string | null) => ({ key, i: { c: { id: key, name: key, funding: last ? { raises: [], last } : undefined, friendly: { score: 0 } } } }) as unknown as import("../app/post/model").Row;
const NOWF = Date.now();
const daysAgo = (d: number) => new Date(NOWF - d * 86_400_000).toISOString().slice(0, 10);
const rows = [rowOf("a", daysAgo(400)), rowOf("b", daysAgo(30)), rowOf("c", null), rowOf("d", daysAgo(1200)), rowOf("e", daysAgo(200).slice(0, 7))];
eq("the tests", [rows.filter(M.raisedTest(12)).map((r) => r.key), rows.filter(M.raisedTest(36)).map((r) => r.key)], [["b", "e"], ["a", "b", "e"]]);
eq("the words", [M.raisedLabel(12), M.raisedLabel(36), M.activeChips({ ...M.EMPTY_FILTERS, raisedWithin: 36 }).map((c) => c.label), M.activeCount({ ...M.EMPTY_FILTERS, raisedWithin: 12 })], ["Raised in the last 12 months", "Raised in the last 3 years", ["Raised in the last 3 years"], 1]);
eq("an address keeps it; a window not offered is none", [M.decodeFilters(M.encodeFilters({ ...M.EMPTY_FILTERS, raisedWithin: 12 })).raisedWithin, M.decodeFilters("raisedWithin:7").raisedWithin], [12, 0]);
eq("sorted by the latest raise, newest first, none last", M.sortRows(rows, "raised").map((r) => r.key), ["b", "e", "a", "d", "c"]);
check("  a sort the companies list offers", M.sortsFor("companies").some((s) => s.key === "raised"));

console.log("\nBuying signals (the new design)");
const U = await import("../app/post/ui3/model");
const coI = (funding: unknown) => ({ c: { id: "x", name: "x", funding, friendly: { fractional: 0, services: 0, functions: [] }, engagements: [], cells: {} }, engs: [], fnState: { hired: [], hiring: [], story: [] }, hiringFns: [] }) as unknown as import("../app/post/model").CoInfo;
const sigR = U.buyingSignals(coI({ raises: [{ on: daysAgo(40), amount: "$4.75M", usd: 4750000, round: "equity", source: "SEC filing" }], last: daysAgo(40) }), { function: "Sales" }).find((x) => x.key === "raised");
eq("a raise is a buying signal, said as a fact", [sigR?.label, sigR?.on, /^Raised \$4\.75M in [A-Z][a-z]{2} \d{4}$/.test(sigR?.value ?? "")], ["Raised in the last 12 months", true, true]);
check("  none on file: no raise signal", !U.buyingSignals(coI(undefined), { function: "Sales" }).some((x) => x.key === "raised"));
check("  no likely or odds words in the funding copy", !/likely|chance|%/i.test(String(sigR?.value) + U.SIGNAL_WORDS.raised));

/* ---------- the radar ---------- */

console.log("\nCrystal Ball's funding signal");
const since = Date.parse("2026-11-19T00:00:00Z");
const until = Date.parse("2026-11-19T13:00:00Z");
const companies = sig.fundingCompanies(await t.loadSeed(), await t.loadState());
check("off: the radar's source is none", radarFunding.fundingSource().name === "none" && (await radarFunding.fundingSource().events({ sinceMs: since, nowMs: until, companies })).length === 0);
process.env.RN_FUNDING = "1";
const fe = await radarFunding.fundingSource().events({ sinceMs: since, nowMs: until, companies });
eq("on: the raises recorded in the window that happened in the last 90 days, with the card's words", fe.map((e) => [e.companyId, e.on, e.amount, e.round, e.source, e.note, e.history]), [
  ["c_quill", "2026-11-02", "about $5.3M", "SAFE", "SEC filing", "SEC filing, Nov 2026", false],
  ["c_zorb", "2026-11-03", "about $12M", "equity", "SEC filing", "SEC filing, Nov 2026", false],
]);
check("  a raise of June 2025 recorded the same day is a fact, never news", !fe.some((e) => e.on === "2025-06-01"));
eq("  and none outside the window", (await radarFunding.fundingSource().events({ sinceMs: until, nowMs: until + 3600_000, companies })).length, 0);
const hist = await radarFunding.fundingSource().events({ sinceMs: Date.parse("2026-11-25T08:00:00Z"), nowMs: Date.parse("2026-11-26T08:00:00Z"), companies });
check("the backfill's raises are news only when they happened in the last 90 days (none here), and say they came from history", hist.length === 0);
const sigs = sig.detectSignals(await t.loadSeed(), await t.loadState(), since, until, fe);
const fs = sigs.filter((x) => x.kind === "funding");
eq("each becomes a funding signal dated by the day it happened", fs.map((x) => [x.key.split(":")[2], x.happened, x.fundNote]), [["2026-11-02", "2026-11-02", "SEC filing, Nov 2026"], ["2026-11-03", "2026-11-03", "SEC filing, Nov 2026"]]);
const histSig = sig.detectSignals(await t.loadSeed(), await t.loadState(), since, until, [{ ...fe[1], on: "2026-09-15", history: true }]).filter((x) => x.kind === "funding");
check("  a raise the backfill found: at its real date, marked as history", histSig.length === 1 && histSig[0].happened === "2026-09-15" && histSig[0].history === true, histSig);
const { capHistoryFunding } = await import("../lib/radar/index");
const mk = (k: string, history?: true) => ({ key: k, kind: k.startsWith("f") ? "funding" : "role", ...(history ? { history } : {}) });
eq("at most three history raises a member and run, best first; the day's raises and the rest untouched", capHistoryFunding([mk("f1", true), mk("r1"), mk("f2", true), mk("f3"), mk("f4", true), mk("f5", true), mk("f6", true)]).map((x) => x.key), ["f1", "r1", "f2", "f3", "f4"]);
eq("  the cap is FUNDING_HISTORY_MAX", types.FUNDING_HISTORY_MAX, 3);
const ms = { ...fs.find((x) => x.companyId === "c_zorb")!, why: "Money in usually means hiring" };
const ctx = { cardId: (x: string) => x, coId: (x: string) => x, url: "/x" };
eq("a card at a company the member knows", present.cardOf(ms, { ...ctx, visible: () => true }).headline, "Zorbix raised about $12M (equity, SEC filing, Nov 2026)");
eq("  and one they don't: no name", present.cardOf(ms, { ...ctx, visible: () => false }).headline, "A SaaS company raised about $12M (equity, SEC filing, Nov 2026)");
eq("the day's view line", present.viewLine({ ...ms, round: null }), "Raised about $12M (SEC filing, Nov 2026) · Money in usually means hiring");
check("a provider's own round still reads as before", present.viewLine({ ...ms, fundNote: null, round: "Series A", amount: "$12M" }) === "Raised a Series A ($12M) · Money in usually means hiring");
delete process.env.RN_FUNDING;

/* ---------- the words ---------- */

console.log("\nThe words");
const copy = [readFileSync("lib/funding/types.ts", "utf8"), readFileSync("app/post/company/sections/Funding.tsx", "utf8"), readFileSync("app/post/Admin.tsx", "utf8").match(/function FundingFilings[\s\S]*?\n}\n/)?.[0] ?? ""].join("\n");
check("no em dash in the funding copy", !copy.includes("\u2014"));
check("the source reads \"SEC filing\" everywhere", types.FUNDING_SOURCE === "SEC filing" && fe.every((e) => e.source === "SEC filing"));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
