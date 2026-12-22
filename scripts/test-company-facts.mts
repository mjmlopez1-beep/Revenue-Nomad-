/**
 * The company page's facts, put right where they show (owner, Dec 16, 2026), in process on a made-up seed in a temporary
 * data folder, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-company-facts.mts      exits 1 on any failure
 *
 * Covered:
 *  1. Key facts and the header: every filled value opens its fact sheet with a pencil beside it (FactTap), empty ones keep
 *     Add; the sheet's Edit works where there is no full record behind it; an admin's fix is the value for everyone at
 *     once, a member's still waits for a second member; the industry picker finds the closest industry from any words.
 *  2. Evidence Bank, Today, Crystal Ball and the network card: a company's logo and name open its page (CoLink).
 *  3. The widened industry map: 25 company descriptions under a generic tech label, the owner's own among them, and the
 *     corrected industry is what every reader of the graph sees (the view, the logo's domain).
 *  4. The website and LinkedIn on the header; the website takes a fix.
 *  5. A website that disagrees with the company's LinkedIn page reads as the verified domain, the old one kept as
 *     history; a company with no logo shows its initials on a brand tint, never the grey one.
 *  6. GET /api/admin/accuracy: admins only, the new counts, counts only.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const dir = mkdtempSync(path.join(tmpdir(), "rn-cofacts-"));
const BASE = "https://post.example.com";
const now = new Date().toISOString();
// Made-up companies only. Blinkhall stands in for the owner's report: a property-management software company our
// records label IT Services, on file at its .io domain while its LinkedIn page is blinkhall-com.
const BL_ABOUT = "Blinkhall is used in over 6,000 properties for efficient management, communication and an elevated resident experience.";
const co = (id: string, name: string, f: Record<string, string> = {}) => ({ id, fields: { name, ...f } });
const companies = [
  co("c_blink", "Blinkhall", { website: "https://blinkhall.io", linkedin: "https://www.linkedin.com/company/blinkhall-com", industry: "IT Services", employees: "51-200", revenue: "$5M–$20M", hq: "New York, NY", about: BL_ABOUT, sellsTo: "Property Management", businessModel: "B2B" }),
  co("c_msp", "Bluepeak IT", { website: "bluepeak.example", industry: "IT Services", about: "Bluepeak IT is a managed services provider offering IT support and help desk for small firms." }),
  co("c_listed", "Ferrow Labs", { website: "ferrow-old.example", linkedinWebsite: "https://www.ferrow.example/", industry: "SaaS" }),
  co("c_member", "Member Pick", { website: "memberpick.example", industry: "IT Services", about: "Member Pick is used by 400 clinics for patient scheduling." }),
  co("c_plain", "Plainfield Freight", { website: "plainfield.example", industry: "Freight & Trucking", hq: "Omaha, NE" }),
  ...Array.from({ length: 6 }, (_, k) => co(`c_n${k}`, `Filler ${k}`, { industry: "SaaS" })),
];
const members = [
  { id: "m_admin", name: "Ada Admin", email: "admin-facts@example.com", title: "Admin", token: "tok-admin" },
  { id: "m_sal", name: "Sal Sales", email: "sal-facts@example.com", title: "Fractional VP Sales", token: "tok-sal" },
  { id: "m_two", name: "Tove Two", email: "tove-facts@example.com", title: "Fractional CMO", token: "tok-two" },
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: now, members, companies, engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    members: [],
    profiles: { m_admin: { onboarded: true }, m_sal: { onboarded: true }, m_two: { onboarded: true } },
    values: {
      // A member set Member Pick's industry: never changed by the map.
      "c_member.industry": { value: "Health Care", by: "m_sal", at: now, status: "live" },
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_ADMIN_EMAILS: "admin-facts@example.com",
  RN_PUBLIC_URL: BASE,
  RN_LOGO_LOOKUP: "off",
  RN_STARTER_CREDITS: "25",
  // Every company open to a member, so the checks read the facts and not the company lock.
  RN_BILLING: "",
});
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RN_ABOUT_TEST_PORT", "RESEND_API_KEY", "STRIPE_SECRET_KEY"]) delete process.env[k];

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};

const IM = await import("../lib/industryMap");
const SC = await import("../lib/siteCheck");
const { companyInitials } = await import("../lib/initials");
const t = await import("../lib/table");

/* ---------- 3. the widened industry map ---------- */
console.log("\nThe industry from the company's own words, under a generic tech label");
const CASES: [string, string | null, Parameters<typeof IM.refineIndustry>[2]?][] = [
  [`Blinkhall ${BL_ABOUT}`, "SaaS"],
  ["Trusted by 2,500+ dental practices to run scheduling and billing.", "SaaS"],
  ["The resident portal and app for apartment communities.", "SaaS"],
  ["A platform for restaurants to manage online ordering.", "SaaS"],
  ["Practice management for veterinary clinics.", "SaaS"],
  ["Used by over 300 school districts for student information.", "SaaS"],
  ["Patient engagement and online booking for clinics.", "SaaS"],
  ["Fleet management for trucking companies.", "SaaS"],
  ["Powers 10,000 salons and spas with booking.", "SaaS"],
  ["HOA management app for boards and homeowners.", "SaaS"],
  ["Membership management for gyms and studios.", "SaaS"],
  ["Field service management for HVAC contractors.", "SaaS"],
  ["Church management and online giving.", "SaaS"],
  ["Book a demo of our inventory management dashboard.", "SaaS"],
  ["Property management software for HOAs.", "SaaS"],
  ["The payroll app small businesses love.", "SMB Software"],
  ["AI-powered analytics platform for retailers.", "Deep Tech / AI"],
  ["Bluepeak IT is a managed services provider offering help desk.", null],
  ["We are an IT consulting firm and systems integrator.", null],
  ["A nearshore software development agency.", null],
  ["Network services and IT support for law firms.", null],
  ["Cloud consulting and migration for mid-size companies.", null],
  ["Cybersecurity monitoring for community banks.", "Cybersecurity"],
  ["Data center and colocation provider.", "Data Centers & Colocation"],
  ["Acme Holdings", "SaaS", { sellsTo: "Property Management" }],
  ["Acme Holdings", "SaaS", { linkedinIndustry: "Software Development" }],
  ["Acme Holdings", null, { sellsTo: "IT Services" }],
  ["", null],
];
check(`at least 20 descriptions checked (${CASES.length})`, CASES.length >= 20);
for (const [about, want, sig] of CASES) {
  const got = IM.refineIndustry("IT Services", about, sig ?? {});
  check(`IT Services + "${about.slice(0, 60)}"${sig ? ` ${JSON.stringify(sig)}` : ""} -> ${want ?? "stays IT Services"}`, got === want, got);
}
check("the owner's company from a LinkedIn label reads as software too", IM.industryOf("IT Services and IT Consulting", `Blinkhall ${BL_ABOUT}`) === "SaaS", IM.industryOf("IT Services and IT Consulting", `Blinkhall ${BL_ABOUT}`));
check("readsAsSoftware: the owner's company yes, the MSP no", IM.readsAsSoftware(BL_ABOUT) && !IM.readsAsSoftware("Bluepeak IT is a managed services provider"));
check("a non-tech value is never moved by vertical words alone", IM.refineIndustry("Freight & Trucking", "Fleet management for 300 trucks") === null);

/* ---------- 5. the verified website ---------- */
console.log("\nThe website the company's LinkedIn page backs");
const v1 = SC.verifiedSite({ website: "https://blinkhall.io", linkedin: "https://www.linkedin.com/company/blinkhall-com" });
check("on file at .io, LinkedIn slug blinkhall-com: blinkhall.com, the .io kept as history", v1?.domain === "blinkhall.com" && v1.was === "blinkhall.io" && v1.from === "slug", v1);
check("the website the LinkedIn page lists wins", SC.verifiedSite({ website: "old.example", linkedinWebsite: "https://www.new.example/" })?.domain === "new.example");
check("acme-co is the name Acme Co, never a domain", SC.verifiedSite({ website: "acme.com", linkedin: "linkedin.com/company/acme-co" }) === null && SC.slugDomain("linkedin.com/company/acme-co") === null);
check("a slug with another name changes nothing", SC.verifiedSite({ website: "acme.io", linkedin: "linkedin.com/company/zenith-com" }) === null);
check("agreeing sites change nothing", SC.verifiedSite({ website: "www.acme.com", linkedin: "linkedin.com/company/acme-com", linkedinWebsite: "acme.com" }) === null);
check("a homepage that went to the same name on another ending: that domain", SC.verifiedSite({ website: "acme.io", reached: { host: "www.acme.com" } })?.domain === "acme.com");
check("a homepage that went to another company changes nothing", SC.verifiedSite({ website: "acme.io", reached: { host: "bigco.com" } }) === null);
check("a website that failed to load, with a slug that spells a domain: the slug's", SC.verifiedSite({ website: "acmeold.net", linkedin: "linkedin.com/company/acme-com", reached: { failed: true } })?.domain === "acme.com");
check("no website on file: nothing guessed", SC.verifiedSite({ website: "", linkedin: "linkedin.com/company/acme-com" }) === null);

/* ---------- the graph: every reader sees the corrected facts ---------- */
console.log("\nEvery reader sees the corrected facts");
const adminView = await t.buildView("tok-admin");
const recOf = (v: typeof adminView, name: string) => v.companies.find((c) => c.name === name);
const bl = recOf(adminView, "Blinkhall");
const cellV = (c: { cells: Record<string, unknown> } | undefined, f: string) => {
  const x = c?.cells[f] as { s?: string; v?: string } | undefined;
  return x?.s === "value" ? x.v : null;
};
check("the owner's company reads as SaaS in the view", cellV(bl, "industry") === "SaaS", bl?.cells.industry);
check("  and its website is the verified domain", cellV(bl, "website") === "blinkhall.com", bl?.cells.website);
check("  and its logo is read from that domain", bl ? (await t.logoDomain(bl.id)) === "blinkhall.com" : false);
check("the MSP stays IT Services", cellV(recOf(adminView, "Bluepeak IT"), "industry") === "IT Services");
check("the website its LinkedIn page lists replaces the one on file", cellV(recOf(adminView, "Ferrow Labs"), "website") === "ferrow.example", recOf(adminView, "Ferrow Labs")?.cells.website);
check("a member's own industry is never changed", cellV(recOf(adminView, "Member Pick"), "industry") === "Health Care");
check("a company with nothing to correct reads as before", cellV(recOf(adminView, "Plainfield Freight"), "industry") === "Freight & Trucking" && cellV(recOf(adminView, "Plainfield Freight"), "website") === "plainfield.example");
const before = await t.accuracyReport();
check("the report: a generic tech industry, 2 as on file (Blinkhall, the MSP), 1 as read now (the MSP)", before.genericIndustry.before === 2 && before.genericIndustry.after === 1, before.genericIndustry);
const seedOnDisk = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8"));
check("the seed file itself is never written", seedOnDisk.companies[0].fields.website === "https://blinkhall.io" && seedOnDisk.companies[0].fields.industry === "IT Services");

/* ---------- 1. fix it, right where the fact shows ---------- */
console.log("\nFix it from Key facts and the header");
const T = (field: string) => ({ entity: "company" as const, id: bl!.id, field });
const salCell = async (tok: string, f: string) => (await t.buildView(tok)).companies.find((c) => c.id === bl!.id)?.cells[f] as { s: string; v?: string; fix?: { v: string; mine?: true } } | undefined;
const fixedBySal = await t.perform("tok-sal", { type: "fix", ...T("revenue"), value: "$20M–$50M" });
check("a member's fix waits for a second member", /Everyone else sees it once one more member agrees/.test(fixedBySal.message ?? ""), fixedBySal.message);
check("  the fixer sees it, another member sees the old value with the fix to pick", (await salCell("tok-sal", "revenue"))?.v === "$20M–$50M" && (await salCell("tok-two", "revenue"))?.v === "$5M–$20M" && (await salCell("tok-two", "revenue"))?.fix?.v === "$20M–$50M");
const fixedByAdmin = await t.perform("tok-admin", { type: "fix", ...T("industry"), value: "Property Management" });
check("an admin's fix says it changed for everyone", /reads Property Management for everyone now/.test(fixedByAdmin.message ?? ""), fixedByAdmin.message);
check("  and every member sees it at once, with nothing to pick", (await salCell("tok-two", "industry"))?.v === "Property Management" && !(await salCell("tok-two", "industry"))?.fix);
const back = await t.perform("tok-admin", { type: "fix", ...T("industry"), value: "SaaS" });
check("  an admin fixes their own fix again", /reads SaaS for everyone now/.test(back.message ?? "") && (await salCell("tok-sal", "industry"))?.v === "SaaS", back.message);
const settled = await t.perform("tok-admin", { type: "fix", ...T("revenue"), value: "$5M–$20M" });
check("  an admin's fix settles a member's open one", /for everyone now/.test(settled.message ?? "") && !(await salCell("tok-two", "revenue"))?.fix && (await salCell("tok-sal", "revenue"))?.v === "$5M–$20M", [settled.message, await salCell("tok-sal", "revenue")]);
await t.perform("tok-two", { type: "unlock", entity: "company", id: bl!.id, field: "identity" });
const siteFix = await t.perform("tok-two", { type: "fix", ...T("website"), value: "blinkhall.net" });
check("the website takes a fix like any fact", /Fixed the website/.test(siteFix.message ?? ""), siteFix.message);

console.log("\nThe page's own code");
const keyFacts = src("app/post/ui3/company/Cards.tsx");
const company = src("app/post/ui3/Company.tsx");
const factTap = src("app/post/ui3/FactTap.tsx");
const facts = src("app/post/company/sections/Facts.tsx");
const ui = src("app/post/ui.tsx");
check("Company facts: every filled value is a FactTap with a pencil, every empty one keeps Add (FactCell)", /<FactTap companyId=\{i\.c\.id\} field=\{k\} cell=\{cell\} pencil="hover">[\s\S]*<FactCell t=\{t\} cell=\{cell\} \/>/.test(keyFacts));
check("the header is one plain line; each of its facts is put right in Company facts, once", !/<FactTap/.test(company) && ["industry", "hq", "employees", "revenue", "website", "linkedin"].every((k) => new RegExp(`PAGE_FACTS = \\[[^\\]]*"${k}"`).test(keyFacts)));
check("FactTap draws the pencil and names the fix", /pencil && <Ic n="pencil" \/>/.test(factTap) && /title=\{`Fix \$\{def\.label\.toLowerCase\(\)\}`\}/.test(factTap));
check("an admin may fix every company fact they see, their own included", /const adminFix = !!v && ui\.me\.admin && fixable\(t\.entity, t\.field\)/.test(facts) && /tappable: !!v && \([^)]*adminFix/.test(facts));
check("Edit in a sheet with no full record behind it edits right there (never closes doing nothing)", /if \(!anchor\) return \(setErr\(null\), setDraft\(cell\.v\), setEditing\(true\), setStep\("fix"\)\)/.test(facts) && /type: "fill", entity: t\.entity/.test(facts));
check("the industry picker lists every industry and finds the closest one from any words", /f\.options === RN_INDUSTRIES \? industryOf\(q\) : null/.test(ui) && /f\.options\.filter\(\(o\) => o\.toLowerCase\(\)\.includes\(q\.toLowerCase\(\)\)\)/.test(ui));
check("industryOf finds an industry from a member's own words", IM.industryOf("property management software") === "SaaS" && IM.industryOf("dentists") === "Healthcare Providers & Health Systems");

/* ---------- 4. website and LinkedIn on the header ---------- */
console.log("\nThe website and LinkedIn on the header");
check("the website: its domain, a link that opens a new tab", /<a href=\{`https:\/\/\$\{site\}`\} target="_blank" rel="noopener noreferrer" data-head-site>/.test(company));
check("  with its fix in Company facts", /"ownership", "website", "linkedin"\]/.test(keyFacts));
check("the LinkedIn page, when on file, opens in a new tab", /<a href=\{`https:\/\/www\.\$\{li\}`\} target="_blank" rel="noopener noreferrer" data-head-linkedin>/.test(company));
check("neither on a locked company", /const w = i\.c\.hidden \? null : shown\(i\.c\.cells\.website\)/.test(company) && /const li = i\.c\.hidden \? null :/.test(company));

/* ---------- 2. logos and names open the company ---------- */
console.log("\nA logo and a name open the company");
const ev = src("app/post/evidence/Evidence.tsx");
check("Evidence Bank: the logo opens the company", /<CoLink id=\{r\.name \? r\.logoId : null\} label=\{`Open \$\{companyName\(r\)\}`\} className="ev-co-logo">\s*<CompanyLogo/.test(ev));
check("Evidence Bank: the name opens the company", /<strong className="ev-co-name">\s*<CoLink id=\{r\.name \? r\.logoId : null\}>\{companyName\(r\)\}<\/CoLink>/.test(ev));
check("  never for a company it can't name", /id=\{r\.name \? r\.logoId : null\}/.test(ev));
const ev3 = src("app/post/ui3/work/evidence/EvidencePage.tsx");
check("Evidence Bank (the new page): every row, the case's drawer and the closest-case rows link logo and name", (ev3.match(/<CoLink id=/g) ?? []).length >= 6, (ev3.match(/<CoLink id=/g) ?? []).length);
const { coKey } = await import("../app/post/ui3/work/parts").catch(() => ({ coKey: null as null | ((s: string) => string) }));
const coKeySrc = src("app/post/ui3/work/parts.tsx");
check("a client typed by name finds its company however it was written, never a locked one", /!i\.c\.hidden && coKey\(i\.c\.name\) === nm/.test(coKeySrc) && (!coKey || (coKey("BuildingLink, Inc.") === coKey("Buildinglink") && coKey("Acme Co") === "acme")));
check("Today's lead card: logo and name", /<CoLink id=\{c\.id\}[^>]*>\s*<CompanyLogo/.test(src("app/post/Today.tsx")) && /<CoLink id=\{c\.id\}>\{name \?\? <LockedName/.test(src("app/post/Today.tsx")));
check("Crystal Ball's rows: the logo is part of the name's own button", /className="m-co op-hit" onClick=\{onExplore\}[^>]*>\s*<CoLogo i=\{i\} s=\{48\}/.test(src("app/post/ui3/Crystal.tsx")));
check("the network's target companies: logo and name", /<CoLink id=\{x\.i\.c\.id\}[^>]*>\s*<CoLogo/.test(src("app/post/ui3/Network.tsx")) && /<CoLink id=\{x\.i\.c\.id\}>\{coName\(x\.i\)\}<\/CoLink>/.test(src("app/post/ui3/Network.tsx")));
const coLink = src("app/post/CoLink.tsx");
check("CoLink carries only the public id (a locked company is never named by its link)", /href=\{`\?c=\$\{encodeURIComponent\(id\)\}`\}/.test(coLink));

/* ---------- 5. the lettered tile ---------- */
console.log("\nNo logo: the company's initials on a brand tint");
check("BuildingLink-style names give two letters", companyInitials("Blinkhall") === "B" && companyInitials("BuildingLink") === "BL" && companyInitials("HubSpot") === "HS" && companyInitials("Acme Health") === "AH" && companyInitials("") === "?", [companyInitials("BuildingLink"), companyInitials("HubSpot")]);
const shared = src("app/ui/shared.tsx");
check("the tile is a brand tint, never the plain grey (the last tint)", /export const coTint = \(s: string\): MonoTint => MONO_TINTS\[monoIndex\(s\) % \(MONO_TINTS\.length - 1\)\]/.test(shared) && /\{ background: "var\(--ink-6\)", color: "var\(--ink\)" \},\s*\] as const;/.test(shared));
check("the logo's tile uses it, with the company's initials", /data-co-initials style=\{\{ \.\.\.coTint\(name\)/.test(shared) && /companyInitials\(name\)/.test(shared));
check("the tile shows tinted while the picture loads too", /"--mt-bg": coTint\(shown!\)\.background/.test(src("app/post/ui3/parts.tsx")) && /background: var\(--mt-bg, transparent\)/.test(src("app/post/ui3/shell.css")));

/* ---------- 6. the accuracy report ---------- */
console.log("\nGET /api/admin/accuracy");
const { NextRequest } = await import("next/server");
const route = await import("../app/api/admin/accuracy/route");
const get = async (o: { token?: string; asMember?: boolean } = {}) => {
  const r = await route.GET(new NextRequest(`${BASE}/api/admin/accuracy`, { headers: { "x-forwarded-for": "203.0.113.10", cookie: [o.token ? `rn_table=${o.token}` : "", o.asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; ") } }));
  return { status: r.status, j: (await r.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
check("signed out: 401", (await get()).status === 401);
check("a member: 403", (await get({ token: "tok-sal" })).status === 403);
check("an admin seeing it as a member: 403", (await get({ token: "tok-admin", asMember: true })).status === 403);
const ok = await get({ token: "tok-admin" });
const rep = ok.j.report;
check("an admin: 200 with the new counts", ok.status === 200 && !!rep?.genericIndustry && !!rep?.logo && !!rep?.onFile && typeof rep?.websiteDisagrees === "number", ok.j);
check("companies counted", rep.companies === companies.length, rep.companies);
// As on file: Blinkhall and the MSP are IT Services (Member Pick's is a member's Health Care). Now: Blinkhall was fixed to SaaS above.
// An admin set Blinkhall's industry above, so as on file it is SaaS now too: only the MSP is generic either way.
check("generic tech industry after the admin's fix: 1 as on file, 1 now (the MSP)", rep.genericIndustry.before === 1 && rep.genericIndustry.after === 1, rep.genericIndustry);
check("websites that disagree with LinkedIn: 2 (Blinkhall's slug, Ferrow's listed site), both read as the verified one (a member's fix waits)", rep.websiteDisagrees === 2 && rep.websiteCorrected === 2, [rep.websiteDisagrees, rep.websiteCorrected]);
check("logos: no website 6 (the fillers), the rest not looked up yet (lookups are off here)", rep.logo.noWebsite === 6 && rep.logo.notYet === 5 && rep.logo.found === 0 && rep.logo.none === 0, rep.logo);
check("key facts on file", rep.onFile.industry === companies.length && rep.onFile.website === 5 && rep.onFile.linkedin === 1 && rep.onFile.about === 3 && rep.onFile.sellsTo === 1 && rep.onFile.hq === 2 && rep.onFile.revenue === 1 && rep.onFile.employees === 1, rep.onFile);
const text = JSON.stringify(ok.j);
const leaks = companies.flatMap((c) => [c.fields.name, (c.fields as Record<string, string>).website, (c.fields as Record<string, string>).about].filter(Boolean) as string[]).filter((w) => text.includes(w));
check("counts only: no company name, website or About in the answer", leaks.length === 0, leaks);
const panel = src("app/post/AdminAccuracy.tsx");
check("Pilot metrics has a Data accuracy panel with plain labels", />Data accuracy<\/h2>/.test(panel) && /Website disagrees with LinkedIn/.test(panel) && /"data\.accuracy": <DataAccuracy \/>/.test(src("app/post/Admin.tsx")));

console.log("\nThe words");
const words = [panel, src("lib/siteCheck.ts"), keyFacts, factTap, company.slice(company.indexOf("data-head-site") - 400, company.indexOf("data-head-linkedin") + 300)].join("\n");
check("no em dashes in the new words", !/—/.test(words));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
