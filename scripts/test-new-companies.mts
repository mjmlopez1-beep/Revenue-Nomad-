/**
 * A company a scan brings in gets its public facts that day, before the backlog (lib/about/afterScan.ts), and an industry
 * from its own words when no label is on file (lib/industryMap.ts industryFromWords).
 *
 *   npx tsx scripts/test-new-companies.mts      exits 1 on any failure
 *
 * In process, on a made-up world in a temporary folder. Nothing leaves the machine.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-newco-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (days: number) => new Date(t0 - days * DAY).toISOString();
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 900)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got ?? null) === JSON.stringify(want ?? null), got ?? null);

const live = (value: string, by = "website", at = iso(20)) => ({ value, by, at, status: "live" });
const co = (id: string, name: string, extra = {}) => ({ id, fields: { name, website: `${id.slice(2)}.test`, ...extra } });
const seed = {
  builtAt: iso(200),
  members: [{ id: "m1", name: "Vera Tran", email: "vera@example.com", title: "Fractional CFO", token: "tok-vera" }],
  companies: [
    ...Array.from({ length: 12 }, (_, i) => co(`c_old${i}`, `Backlog Company ${i}`)),
    co("c_read", "Copperline"), co("c_typed", "Dunmere"), co("c_label", "Evergate", { industry: "SaaS" }), co("c_gone", "Fernhollow"), co("c_said", "Glenhollow"),
  ],
  engagements: [], contacts: [],
};
const freight = "Our trucking company moves steel and timber across four states, day and night.";
const role = (id: string, c: string) => ({ engagementId: id, companyId: c, firstSeen: iso(20), lastSeen: iso(0.2), closedAt: null, url: `https://board.test/${id}`, source: "board.test", postedAt: iso(21) });
const open = ["c_read", "c_typed", "c_label", "c_gone", "c_said"];
const state = {
  ledger: [], unlocks: {}, profiles: { m1: { function: "Finance", onboarded: true } }, seen: { m1: iso(1) },
  engagements: open.map((c, i) => ({ id: `e${i}`, companyId: c, by: "scan", at: iso(20), source: "Demand scan" })),
  scan: { roles: Object.fromEntries(open.map((c, i) => [`k${i}`, role(`e${i}`, c)])), boards: {}, log: [] },
  values: {
    ...Object.fromEntries(open.flatMap((c, i) => [[`e${i}.role`, live("Fractional CFO", "scan")], [`e${i}.function`, live("Finance", "scan")], [`e${i}.status`, live("Open role", "scan")], [`e${i}.type`, live("Fractional", "scan")]])),
    "c_read.about": live(freight), "c_typed.about": live(freight), "c_typed.industry": live("Restaurants", "m1"), "c_label.about": live(freight),
    "c_gone.about": live(freight), "c_gone.industry": { ...live("Freight & Trucking"), status: "removed" }, "c_said.about": live(freight, "m1"),
  },
  about: { companies: Object.fromEntries(open.map((c) => [c, { s: "filled", at: iso(20), hash: "h", host: `${c.slice(2)}.test`, sellsAt: iso(20), sellsOk: true }])) },
};
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "newco-test", RN_LOGO_LOOKUP: "off", RN_LEADERS: "off", RN_ABOUT: "1", RN_WEBSITES: "1", RN_SCAN_TEST: "1" });
for (const k of ["RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_SCAN", "RESEND_API_KEY", "RN_SITE_FACTS", "FIRECRAWL_API_KEY", "RN_TIERS", "DATABASE_URL", "RN_WORKER"]) delete process.env[k];
let paid = 0;
globalThis.fetch = (async (u: string | URL | Request) => {
  if (/firecrawl/.test(String(u instanceof Request ? u.url : u))) paid++;
  return new Response("{}", { status: 404 });
}) as typeof fetch;
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

/* ---------- 1. an industry from a company's own words ---------- */

const { industryFromWords } = await import("../lib/industryMap");
const { RN_INDUSTRIES } = await import("../lib/tableFields");
const says = (what: string, text: string, want: string | null) => eq(`words: ${what}`, industryFromWords("Alderbrook", text), want);
const titled = (what: string, title: string, want: string | null, text = "Careful work for families and farms across the whole of the county.") => eq(`words: ${what}`, industryFromWords("Alderbrook", text, title), want);
// What it says of itself: "we are a", "<name> is a", "our ... company", or its homepage's title.
says("we are a", "We are a family-owned, full-service trucking company serving nine states since 1980.", "Freight & Trucking");
says("its name is a", "Founded in 1990, Alderbrook is a boutique law firm for founders in Tulsa.", "Law Firms & Legal Departments");
says("its name with a legal ending", "Alderbrook, Inc. is an independent insurance agency based in Reno.", "Insurance & Health Plans");
eq("words: the first word of its name is a", industryFromWords("Kestrel Logistics Labs", "Kestrel is a freight brokerage in Ohio with nine desks."), "Freight & Trucking");
says("one of the", "Alderbrook is one of the oldest community bank groups. We are a community bank with nine branches.", "Banking & Credit Unions");
says("our ... company", "Our family trucking company moves steel and timber across four states, day and night.", "Freight & Trucking");
says("as a", "As a commercial roofing contractor in Ohio, we fix what the storm took off.", "Specialty Trades & Subcontractors");
says("care it gives", "Alderbrook is a virtual primary care practice for adults and families.", "Health Care");
says("whom it serves after what it is", "Alderbrook is a marketing agency for law firms and dental practices.", "Advertising & Media Agencies");
says("its own software", "Alderbrook is the leading trade finance software and solutions provider for banks.", "SaaS");
says("its own software, named with its name", "Streamline your builds with Alderbrook's jobsite management software. Connect every crew.", "SaaS");
says("software that uses AI is not an AI maker", "Alderbrook is payroll software for bakeries, with artificial intelligence that reads every invoice.", "SaaS");
says("a nonprofit", "We are a lakeside nonprofit that brings families together each summer.", "Nonprofit & Associations");
titled("a title with its trade", "Alderbrook | Commercial Roofing Contractor in Ohio", "Specialty Trades & Subcontractors");
titled("a title with its service", "Alderbrook - Home Loans in Tulsa", "Mortgage & Lending");
titled("a title with its product", "Alderbrook | Construction Management Software", "SaaS");
// Anything else gives nothing: blank beats wrong.
const TRICKY = [
  "The company makes ropes and rigging used in commercial construction and at sea.",
  "Bread and broth. The primary care your gut deserves, every single morning.",
  "Our founder left a private equity firm in 2012 to bake bread for the neighborhood.",
  "As seen in the New York newspaper of record, and loved by bakers everywhere.",
  "Free home loans of any mattress for thirty nights, and free returns after that.",
  "Alderbrook is a proud nonprofit sponsor and a maker of fine wool blankets.",
  "Alderbrook is a friend to every law firm in the county, and to their dogs.",
  "Alderbrook is a former insurance company building with forty sunny lofts.",
  "We are a favorite of every staffing agency in town for lunch on a Friday.",
  "We are not a law firm and do not give legal advice of any kind to anyone.",
  "Alderbrook is not a private lender. We print tickets for small theaters.",
  "If we are a law firm in your eyes, we have done our paperwork too well.",
  "\"We are a law firm in Ohio and Alderbrook saved us weeks,\" says a partner there.",
  "A law firm in Ohio saved twenty hours a week with help from Alderbrook.",
  "A community bank cut its costs by half. Read how the work was done.",
  "Our insurance company asked us for photos, so we built a better camera bag.",
  "Our clients include a credit union. We have worked with them since 1990.",
  "Our client is a law firm with nine offices and one very old printer.",
  "Case study: how a staffing agency doubled its placements with our coaching.",
  "Former law firm partners build better contracts for growing companies everywhere.",
  "We help law firms and accounting firms win more clients. Trusted by every law firm in town.",
  "We sell donation tools for nonprofit organizations. We make giving simple.",
  "We are a law firm and a staffing agency in one building, serving Ohio since 1990.",
  "We are a bakery and craft brewery on the corner of Main and Third.",
  "We are a craft brewery and restaurant on the corner of Main and Third.",
  "Our technology changes how a freight brokerage works, from the first call to the last mile.",
  "Alderbrook is a home care favorite: soap, brushes and a mop that lasts.",
  "Alderbrook is a law firm marketing company that also paints very large signs.",
  "Alderbrook is a private equity backed maker of garden chairs and tables.",
  "We are a charter school photography company with nine cameras and a van.",
  "We are a pet food brand made in small batches by people who love cats.",
  "Alderbrook is a mobile veterinary urgent care van for horses and their people.",
  "We are a car primary care shop: oil, brakes and a kind word for all.",
  "We are an IT consulting firm that keeps the lights on for nine towns.",
  "We are a food bank and community pantry open every day but Sunday.",
  "Works like a bridge lender for your weekend: borrow time now, pay it back Monday.",
  "Better than your insurance agency, kinder than your dentist, and open late.",
  "Trusted by a commercial real estate firm, a hotel group and two museums.",
  "Imagine we are a travel agency for your books: we send them on long trips.",
  "People think we are a funeral home. We build quiet rooms for loud offices.",
  "Our fabrics hang in a luxury hotel near you, and in a boutique hotel in Rome.",
  "Designed for the general contractor who has everything but a good pencil.",
  "Alderbrook is where a fitness studio buys its mats, bells and mirrors.",
  "Alderbrook is the pest control your garden never knew it wanted: ladybugs.",
  "We are a solar company supplier of brackets, bolts and long steel rails.",
  "The founders met at a venture studio and now grow mushrooms in a cellar.",
  "We print menus for a restaurant group, a brewery and a pizzeria downtown.",
  "It feels like a private school for your puppy, with naps and a report card.",
  "We were a trucking company once. Today we restore old wooden boats.",
  "Alderbrook, once a newspaper, prints wallpaper for very small rooms.",
  "We make things better for everyone, every single day of the year.",
  "Our law firm",
];
for (const t of TRICKY) says(`nothing from "${t.slice(0, 70)}"`, t, null);
for (const t of ["Best Law Firm Website Design", "How to Choose a Law Firm in Tulsa", "Find a Community Bank Near You", "Law Firm Marketing | Alderbrook", "Compare Home Loans in Minutes", "Top Staffing Agency Reviews", "Commercial Construction News", "Hotel Group Discounts", "Free Home Loans of Any Mattress"]) titled(`nothing from the title "${t}"`, t, null);
check("words: every value is on the list", ["Freight & Trucking", "Mortgage & Lending", "Health Care", "SaaS"].every((x) => RN_INDUSTRIES.includes(x)));
{
  const src = (await import("node:fs")).readFileSync(path.join(import.meta.dirname, "../lib/industryMap.ts"), "utf8");
  const table = src.slice(src.indexOf("const CALLED:"), src.indexOf("const NONPROFIT"));
  const values = [...table.matchAll(/, "([^"]+)"\],/g)].map((m) => m[1]);
  check(`words: all ${values.length} values of the table are on the list`, values.length > 35 && values.every((x) => RN_INDUSTRIES.includes(x)), values.filter((x) => !RN_INDUSTRIES.includes(x)));
  const long = "our our our law of a ".repeat(4000);
  const at = Date.now();
  industryFromWords("A".repeat(5000), long);
  check("words: a hostile text is read in no time", Date.now() - at < 200, Date.now() - at);
}

/* ---------- 2. the scan, and what follows it ---------- */

const table = await import("../lib/table");
const { readAfterScan } = await import("../lib/about/afterScan");
const { aboutOne } = await import("../lib/about/run");
type S = Awaited<ReturnType<typeof table.loadState>>;
const val = async (k: string) => { const v = (await table.loadState()).values[k]; return v ? [v.value, v.by, v.status] : null; };
const idOf = (s: S, name: string) => s.companies.find((c) => c.name === name)!.id;

const posting = (company: string, title: string, domain: string | null) => ({ company, title, url: `https://board.test/${company.toLowerCase().replace(/\W+/g, "-")}`, domain, source: "board.test", type: "Fractional", function: "Finance", postedAt: iso(0) });
const roles = [posting("Harborline Freight", "Fractional CFO", "harborline.test"), posting("Juniper Legal", "Fractional CFO", "juniper.test"), posting("Kestrel Unknown", "Fractional CFO", null)];
await table.applyScan({ roles: roles as never, sources: [{ source: "board.test", fetched: 40, matched: 8 }], screenedOut: [] } as never, iso(0));

eq("scan: a company hiring now gets the industry its own words on file name", await val("c_read.industry"), ["Freight & Trucking", "website", "live"]);
eq("scan: an industry a member typed stays", await val("c_typed.industry"), ["Restaurants", "m1", "live"]);
eq("scan: a label in our records stays", await val("c_label.industry"), null);
eq("scan: one an admin took off is not put back", await val("c_gone.industry"), ["Freight & Trucking", "website", "removed"]);
eq("scan: a member's own words are not read as the company's", await val("c_said.industry"), null);

const targets = await table.aboutTargets(iso(0));
eq("the read after a scan starts with the companies it brought in", new Set(targets.slice(0, 2).map((t) => t.name)).size === 2 && targets.slice(0, 2).map((t) => t.name).sort(), ["Harborline Freight", "Juniper Legal"]);
check("  and the backlog follows", targets.slice(2).filter((t) => t.name.startsWith("Backlog")).length === 12, targets.map((t) => t.name));
process.env.RN_TIERS = "1";
eq("  with the refresh tiers on too", (await table.aboutTargets(iso(0))).slice(0, 2).map((t) => t.name).sort(), ["Harborline Freight", "Juniper Legal"]);
delete process.env.RN_TIERS;

const asked: string[] = [];
const html = (title: string, words: string) => `<!doctype html><html><head><title>${title}</title><meta name="description" content="${words}"></head><body><h1>${title}</h1><p>${words}</p></body></html>`;
const fetchPage = async (domain: string) => {
  asked.push(domain);
  const [title, words] = domain === "harborline.test" ? ["Harborline Freight", "Harborline Freight is a trucking company moving steel, timber and grain across four states since 1990."]
    : domain === "juniper.test" ? ["Juniper Legal | Law Firm in Tulsa", "Three generations of careful counsel for families and farms across the whole of the county."]
    : ["Backlog", "A quiet company that has made the same good things in the same good town for many years now."];
  return { ok: true as const, url: `https://${domain}/`, host: domain, html: html(title, words) };
};
const looked: string[] = [];
const sites = { delayMs: 0, find: { resolve: async (h: string) => { looked.push(h); throw Object.assign(new Error("no such name"), { code: "ENOTFOUND" }); } } };
await readAfterScan(4, { about: { fetchPage: fetchPage as never, delayMs: 0, concurrency: 1 }, websites: sites as never });
const s = await table.loadState();
eq("after a scan: its companies are read first, the rest of the limit goes to the backlog", [asked.slice(0, 2).sort(), asked.length], [["harborline.test", "juniper.test"], 4]);
eq("  the industry from its own words, that day", await val(`${idOf(s, "Harborline Freight")}.industry`), ["Freight & Trucking", "website", "live"]);
eq("  and from its page's title", await val(`${idOf(s, "Juniper Legal")}.industry`), ["Law Firms & Legal Departments", "website", "live"]);
check("  a website is looked for only for the scan's company without one", looked.length > 0 && looked.every((h) => h.includes("kestrel")), looked);
eq("  no paid page is asked for", paid, 0);
const again = await table.aboutTargets(iso(0));
check("  the next read does not take them again", !again.some((t) => /Harborline|Juniper/.test(t.name)));

// Read again after 90 days: the industry its title named stands while the title says so.
const later = iso(-91);
const jid = idOf(s, "Juniper Legal");
const t2 = (await table.aboutTargets(later)).find((t) => t.companyId === jid)!;
await table.saveAbout([await aboutOne(t2, {}, fetchPage as never, 0)], null, later);
eq("a later read keeps it", await val(`${jid}.industry`), ["Law Firms & Legal Departments", "website", "live"]);
const changed = async (domain: string) => ({ ok: true as const, url: `https://${domain}/`, host: domain, html: html("Juniper", "We now do something altogether different from what we did before, and we like it a great deal.") });
await table.saveAbout([await aboutOne(t2, {}, changed as never, 0)], null, iso(-92));
eq("  and lets it go when the site no longer says it", await val(`${jid}.industry`), null);

/* ---------- 3. where it is and how many work there, with RN_SITE_FACTS ---------- */

process.env.RN_SITE_FACTS = "1";
const f1 = await table.aboutTargets(iso(0));
check("with the company facts on, companies hiring now that were read without them come first, once", f1.slice(0, 5).every((t) => open.includes(t.companyId) || /Harborline|Juniper/.test(t.name)) && open.every((c) => f1.some((t) => t.companyId === c)), f1.map((t) => t.name));
await table.saveAbout([{ companyId: "c_read", s: "failed", why: "timeout" }], null, iso(0));
check("  a site that did not answer waits its turn like any other", !(await table.aboutTargets(iso(0))).some((t) => t.companyId === "c_read"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
