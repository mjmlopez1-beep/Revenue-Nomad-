/**
 * Checks of how a company sells as its own website says it (lib/about/sells.ts, read by the daily
 * About read, lib/about/run.ts, and stored by lib/table.ts saveAbout): every rule on made-up
 * pages, positive and negative, the synonyms table, the cap of three, the pages read and
 * robots.txt, and the storage: system facts by "website", a member's own fact always wins, nobody
 * earns, and nothing is written while the switch is off.
 *
 *   SELLS_PORT=4953 npx tsx scripts/test-sells.mts
 *
 * Nothing leaves the machine: pages come from a mock server on localhost, and names resolve
 * through a table here. The storage checks run lib/table.ts in this process on a made-up seed in
 * a temporary data folder.
 */
import { createServer, type ServerResponse } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = Number(process.env.SELLS_PORT || 4953);
const dir = mkdtempSync(path.join(tmpdir(), "rn-sells-"));
const seed = {
  builtAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  members: [
    { id: "m1", name: "Ada Admin", email: "ada@example.com", title: "Founder", token: "tok-ada" },
    { id: "m2", name: "Sal Sales", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" },
    { id: "m3", name: "Mia Marketing", email: "mia@example.com", title: "Fractional CMO", token: "tok-mia" },
  ],
  companies: [
    { id: "c_health", fields: { name: "Clarus Test", website: "health.test", about: "Clarus Test makes the seed text about scheduling software, which stays as it is." } },
    { id: "c_plg", fields: { name: "Plugco", website: "plg.test" } },
    { id: "c_member", fields: { name: "Member Co", website: "member.test" } },
    { id: "c_seedsell", fields: { name: "Seedsell Co", website: "seedsell.test", sellsTo: "Restaurants", motion: "Channel" } },
    { id: "c_shop", fields: { name: "Shop Co", website: "shop.test" } },
    { id: "c_robots", fields: { name: "Robots Co", website: "robots.test" } },
    { id: "c_down", fields: { name: "Down Co", website: "down.test" } },
    { id: "c_noweb", fields: { name: "No Web Co" } },
  ],
  engagements: [{ id: "e_sal", companyId: "c_plg", fields: { source: "Published engagement", operator: "Sal Sales", function: "Sales" } }],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const T0 = new Date().toISOString();
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], unlocks: {}, verifications: {}, members: [], ledger: [], profiles: {}, follows: {},
    referralPaid: [], reportLog: [], held: [], benchRates: [], signals: [], notMine: {}, seen: {},
    scan: { lastRunAt: null, sources: [], roles: {} }, digest: { lastSentAt: null, sent: 0, members: {} }, flags: {},
    // A member's own answers at Member Co: the website never replaces them.
    values: {
      "c_member.sellsTo": { value: "Restaurants", by: "m3", at: T0, status: "live" },
      "c_member.motion": { value: "Channel", by: "m3", at: T0, status: "live" },
    },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "ada@example.com", RN_LOGO_LOOKUP: "off" });
for (const k of ["RN_ABOUT", "RN_ABOUT_SELLS", "RN_SCAN_TEST", "RN_ABOUT_TEST_PORT", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_SCAN"]) delete process.env[k];

const { readSells, sellLinks, sellValue, EXTRA_PAGES } = await import("../lib/about/sells");
const { RN_INDUSTRIES, RN_MOTIONS, BUSINESS_MODELS, CUSTOMER_SIZES } = await import("../lib/tableFields");
const { sellsEnabled } = await import("../lib/about/types");

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const doc = (body: string, head = "<title>Home</title>") => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const home = (body: string, head?: string) => [{ kind: "home" as const, url: "https://acme.test/", html: doc(body, head) }];
const read = (body: string, head?: string) => readSells(home(body, head));
const HEALTH = "Healthcare Providers & Health Systems";
const PHARMA = "Pharma & Biotech";
const BANKS = "Banking & Credit Unions";
const INSURE = "Insurance & Health Plans";

/* ---------- who it sells to ---------- */
console.log("\nSells to");

eq("a heading names the customers: for health systems", read("<h1>Scheduling software for health systems</h1>").sellsTo, [HEALTH]);
eq("a customer-logo heading: trusted by hospitals", read("<h1>One inbox</h1><h2>Trusted by leading hospitals</h2><img alt='logo'>").sellsTo, [HEALTH]);
eq("the title counts as a heading", read("<p>Hello.</p>", "<title>Acme | The CRM built for credit unions</title>").sellsTo, [BANKS]);
eq("Solutions > Healthcare in the nav", read(`<nav><a href="/solutions/healthcare">Healthcare</a><a href="/solutions/analytics">Analytics</a></nav>`).sellsTo, [HEALTH]);
eq("an industries menu by its address", read(`<a href="/industries/life-sciences">Life Sciences</a><a href="/industries/insurance">Insurance</a>`).sellsTo, [INSURE, PHARMA]);
eq("an industries menu by its heading, whatever the links' addresses", read(`<div>Industries</div><ul><li><a href="/a">Banking</a></li><li><a href="/b">Legal</a></li></ul>`).sellsTo, [BANKS, "Law Firms & Legal Departments"]);
eq("a slug says it when the link's words don't", read(`<a href="/industries/financial-services"><img alt=""></a>`).sellsTo, [BANKS]);
// "<industry> software" as the company's own words (owner, 2026-12-14): one strong signal in the description, title or a heading.
eq("an About that says 'residential property management software' sells to Property Management", read("<p>Welcome.</p>", `<title>BuildingLink</title><meta name="description" content="Online residential property management software for condos and HOAs.">`).sellsTo, ["Property Management"]);
eq("a heading that says 'HOA software'", read("<h2>HOA software your board will love</h2>").sellsTo, ["Property Management"]);
eq("a title that says 'restaurant POS software'", read("<p>Hi.</p>", "<title>Tablewise | Restaurant POS software</title>").sellsTo, ["Restaurants"]);
eq("a 'dental practice software' description", read("<p>Hi.</p>", `<title>Brightsmile</title><meta name="description" content="Dental practice software that fills your schedule.">`).sellsTo, [HEALTH]);
eq("one such line in running text alone is not enough (two signals for prose)", read("<p>Our team once built dental practice software for a friend.</p>").sellsTo, []);
eq("a software development agency names no customer", read("<h1>A software development agency for startups</h1>").sellsTo, []);
eq("two independent mentions in the text", read("<p>We build tools for hospitals of every kind.</p><section><p>Our support team is trusted by health systems in 12 states.</p></section>").sellsTo, [HEALTH]);
eq("one mention in the text is not enough", read("<p>We build tools for hospitals of every kind.</p>").sellsTo, []);
eq("the same sentence twice (header and footer) is one mention", read("<p>Built for hospitals everywhere.</p><footer><p>Built for hospitals everywhere.</p></footer>").sellsTo, []);
eq("the meta description is one mention, and the text a second", read("<p>Helping insurers settle claims in days.</p>", `<title>Home</title><meta name="description" content="Claims software for insurers and brokers.">`).sellsTo, [INSURE]);
eq("two pages each saying it once are two mentions", readSells([...home("<p>Software for law firms that bill by the hour.</p>"), { kind: "customers", url: "https://acme.test/customers", html: doc("<p>Used by attorneys across the country.</p>") }]).sellsTo, ["Law Firms & Legal Departments"]);
eq("a noun with no customer wording says nothing", read("<h1>Connect your bank account in seconds</h1><h2>Hospitals near you</h2><p>We love restaurants.</p><p>Our founders met at universities.</p>").sellsTo, []);
eq("partners and data sources are not customers", read("<h2>Connects to 10,000 banks for instant payouts</h2><h2>We partner with insurers to cover every order</h2>").sellsTo, []);
eq("a label outside an industries menu says nothing", read(`<nav><a href="/blog/healthcare">Healthcare</a><a href="/products/retail">Retail</a><a href="/sales">Sales</a></nav>`).sellsTo, []);
eq("a list shares the wording of its first item", read("<h1>Core banking for banks, credit unions and insurers</h1>").sellsTo, [INSURE, BANKS]);
eq("food banks are not banks, and vet clinics are not health systems", read("<h1>Software for food banks</h1><h2>Built for veterinary clinics</h2>").sellsTo, ["Veterinary & Animal Health"]);
eq("insurance agencies are not ad agencies", read("<h1>The CRM for insurance agencies</h1>").sellsTo, [INSURE]);

console.log("\nSynonyms");
const syn: [string, string][] = [
  ["health systems", HEALTH], ["hospitals", HEALTH], ["healthcare providers", HEALTH], ["physician groups", HEALTH], ["clinics", HEALTH],
  ["pharma companies", PHARMA], ["biotechs", PHARMA], ["life sciences companies", PHARMA], ["clinical trial sponsors", PHARMA],
  ["banks", BANKS], ["credit unions", BANKS], ["community banks", BANKS],
  ["insurers", INSURE], ["health plans", INSURE], ["payers", INSURE], ["insurance carriers", INSURE],
  ["wealth managers", "Wealth Management & Advisory"], ["mortgage lenders", "Mortgage & Lending"], ["accounting firms", "Accounting & Tax"],
  ["restaurants", "Restaurants"], ["hotels", "Hotels & Resorts"], ["law firms", "Law Firms & Legal Departments"], ["school districts", "K-12 Schools & Districts"],
  ["universities", "Higher Education"], ["retailers", "Brick & Mortar Retail"], ["e-commerce brands", "E-Commerce & D2C"], ["manufacturers", "Industrial Manufacturing"],
  ["general contractors", "General Contractors & Builders"], ["property managers", "Property Management"], ["auto dealers", "Auto Dealerships"],
  ["nonprofits", "Nonprofit & Associations"], ["staffing agencies", "Staffing & Recruiting"], ["freight brokers", "Freight & Trucking"],
  ["marketing teams", "Marketing Teams & CMOs"], ["sales teams", "Sales Organizations & CROs"], ["municipalities", "State & Local Government"],
  ["federal agencies", "Federal Government"], ["senior living operators", "Senior Living & Assisted Living"], ["veterinary practices", "Veterinary & Animal Health"],
];
for (const [words, ind] of syn) eq(`${words} -> ${ind}`, read(`<h1>The platform built for ${words}</h1>`).sellsTo, [ind]);
check("every industry the table maps to is on the list", syn.every(([, ind]) => RN_INDUSTRIES.includes(ind)));
eq("CROs beside pharma words are contract research organizations", read("<h1>Trial software for sponsors and CROs</h1>").sellsTo, [PHARMA]);
eq("CROs beside sales words are chief revenue officers", read("<h1>Pipeline forecasting for CROs</h1>").sellsTo, ["Sales Organizations & CROs"]);
eq("nav labels: Healthcare, Life Sciences, Financial Services, Insurance, Retail, Manufacturing", read(
  `<a href="/industries/healthcare">Healthcare</a><a href="/industries/x">Life Sciences</a><a href="/industries/y">Financial Services</a>`,
).sellsTo, [HEALTH, PHARMA, BANKS]);

console.log("\nThe cap");
const three = read("<h1>For hospitals</h1><h2>For banks</h2><h2>For law firms</h2>").sellsTo;
eq("three industries, in the list's order", three, [HEALTH, BANKS, "Law Firms & Legal Departments"]);
const lots = read(`<div>Industries</div><ul>${["Healthcare", "Banking", "Insurance", "Legal", "Retail", "Manufacturing", "Construction", "Hospitality"].map((l) => `<li><a href="/i">${l}</a></li>`).join("")}</ul>`).sellsTo;
eq("a site that lists eight industries alike sells to everyone: nothing", lots, []);
const ahead = read(`<h1>The bank and credit union platform, built for banks</h1><h2>Trusted by community banks</h2><p>Made for credit unions of any charter.</p><div>Industries</div><ul>${["Banking", "Insurance", "Legal", "Retail", "Manufacturing"].map((l) => `<li><a href="/i">${l}</a></li>`).join("")}</ul>`).sellsTo;
eq("more than three: only the ones clearly ahead", ahead, [BANKS]);
check("never more than three", [three, lots, ahead].every((x) => x.length <= 3));
eq("the stored value joins them as the field does", sellValue({ sellsTo: ["Restaurants", HEALTH], customerSize: null, businessModel: null, motion: null }, "sellsTo"), `${HEALTH}; Restaurants`);

/* ---------- customer size ---------- */
console.log("\nCustomer size");
eq("small business wording in the heading", read("<h1>Payroll built for small businesses</h1>").customerSize, "SMB");
eq("SMBs, twice in the text", read("<p>Accounting for SMBs that hate accounting.</p><p>Trusted by 20,000 small business owners.</p>").customerSize, "SMB");
eq("mid-market", read("<h1>The ERP for mid-market companies</h1>").customerSize, "Mid-market");
eq("enterprise", read("<h1>Identity for the enterprise</h1>").customerSize, "Enterprise");
eq("Fortune 500, twice", read("<p>Trusted by Fortune 500 companies worldwide.</p><p>We help large enterprises move faster.</p>").customerSize, "Enterprise");
eq("small and mid-sized businesses is SMB", read("<h1>HR software for small and mid-sized businesses</h1>").customerSize, "SMB");
eq("enterprise-grade security and an Enterprise plan say nothing", read("<h1>Enterprise-grade security</h1><h2>Enterprise</h2><p>Enterprise plan: contact us.</p><a href='/enterprise'>Enterprise</a>").customerSize, null);
eq("one mention in the text is not enough", read("<p>Great for small businesses.</p>").customerSize, null);
eq("two sizes named is everyone", read("<h1>For small businesses</h1><h2>Built for the enterprise</h2>").customerSize, null);
eq("businesses of all sizes is everyone", read("<h1>For small businesses</h1><p>Trusted by teams of all sizes.</p>").customerSize, null);
eq("from startups to the enterprise is everyone", read("<h1>For startups and enterprises alike</h1><p>Built for enterprises that care.</p>").customerSize, null);

/* ---------- motion ---------- */
console.log("\nSales motion");
eq("Start free is PLG", read("<a href='/signup'>Start free</a>").motion, "PLG");
eq("Sign up free, Try it free, Get started for free, Start your free trial", ["Sign up free", "Try it free", "Get started for free", "Start your 14-day free trial", "Try Acme for free", "Start for free →"].map((t) => read(`<a href='/x'>${t}</a>`).motion), Array(6).fill("PLG"));
eq("a button counts like a link", read("<button>Start free trial</button>").motion, "PLG");
eq("Book a demo is sales-led: Inside sales without enterprise wording", read("<a href='/demo'>Book a demo</a>").motion, "Inside sales");
eq("Contact sales, Request a demo, Talk to sales, Get a quote", ["Contact sales", "Request a demo", "Talk to sales", "Get a quote", "Schedule a demo"].map((t) => read(`<a href='/x'>${t}</a>`).motion), Array(5).fill("Inside sales"));
eq("sales-led beside enterprise wording is Enterprise sales", read("<h1>Identity for the enterprise</h1><a href='/demo'>Request a demo</a>").motion, "Enterprise sales");
eq("both is PLG to sales", read("<a href='/signup'>Start for free</a><a href='/sales'>Contact sales</a>").motion, "PLG to sales");
eq("the pricing page's buttons count", readSells([...home("<h1>Hello</h1>"), { kind: "pricing", url: "https://acme.test/pricing", html: doc("<a href='/signup'>Start free</a><a href='/sales'>Talk to sales</a>") }]).motion, "PLG to sales");
eq("a sales button beside a bare Sign up may be either: nothing", read("<a href='/register'>Start now</a><a href='/sales'>Contact sales</a>").motion, null);
eq("a bare Sign up says nothing", read("<a href='/signup'>Sign up</a>").motion, null);
eq("a bare Sign up beside No credit card required is PLG", read("<a href='/signup'>Sign up</a><p>No credit card required to begin.</p>").motion, "PLG");
eq("Get started, Learn more, Contact us, Watch demo, Log in say nothing", read("<a href='/a'>Get started</a><a href='/b'>Learn more</a><a href='/c'>Contact us</a><a href='/d'>Watch demo</a><a href='/e'>Log in</a>").motion, null);
eq("free in running text is not a button", read("<p>Start for free whenever you like, it is on us and always will be.</p>").motion, null);
eq("a shop's buttons give no motion", read("<a href='/cart'>Cart</a><button>Add to cart</button><a href='/x'>Sign up free</a><p>Free shipping on orders over $50.</p>").motion, null);
check("every motion written is on the list", ["PLG", "PLG to sales", "Inside sales", "Enterprise sales"].every((m) => RN_MOTIONS.includes(m)));

/* ---------- business model ---------- */
console.log("\nBusiness model");
eq("B2B said in a heading", read("<h1>The B2B payments platform</h1>").businessModel, "B2B");
eq("for teams and a sales button", read("<h1>The wiki for teams</h1><a href='/d'>Book a demo</a>").businessModel, "B2B");
eq("for your business, twice", read("<p>Banking for your business, done right.</p><p>Built for businesses that move fast.</p>").businessModel, "B2B");
eq("named customer industries and a demo button", read("<h1>Scheduling for health systems</h1><a href='/d'>Request a demo</a>").businessModel, "B2B");
eq("one business word alone is not enough", read("<p>Built for teams.</p>").businessModel, null);
eq("a shop of its own is D2C", read("<a href='/cart'>Cart</a><button>Add to cart</button><p>Free shipping on orders over $50.</p>").businessModel, "D2C");
eq("a Shopify storefront with a Shop now button is D2C", read(`<a href="/collections/all">Shop now</a><script src="https://cdn.shopify.com/s/x.js"></script>`).businessModel, "D2C");
eq("a payments product called Checkout is not a shop", read(`<h1>Payments for the internet</h1><a href="/payments/checkout">Checkout</a><a href="/contact/sales">Contact sales</a>`).businessModel, null);
eq("naming the industries it sells to is enough for B2B", read(`<a href="/solutions/credit-unions">Credit Unions</a>`).businessModel, "B2B");
eq("one shop sign is not enough", read("<a href='/x'>Shop now</a>").businessModel, null);
eq("a shop that also sells to businesses says nothing", read("<h1>The B2B wholesale platform</h1><a href='/cart'>Cart</a><button>Add to cart</button>").businessModel, null);
eq("software for D2C brands is B2B, and sells to them", [read("<h1>Retention software for D2C brands</h1><a href='/d'>Book a demo</a>").businessModel, read("<h1>Retention software for D2C brands</h1>").sellsTo], ["B2B", ["E-Commerce & D2C"]]);
eq("a consumer app is B2C", read(`<h1>Budgeting for families</h1><a href="https://apps.apple.com/app/x">App Store</a>`).businessModel, "B2C");
eq("an app store link alone says nothing", read(`<h1>Work chat</h1><a href="https://apps.apple.com/app/x">App Store</a>`).businessModel, null);
eq("a marketplace that says so in its title", read("<h1>Hire fast</h1>", "<title>Gigly | The marketplace for freelance designers</title>").businessModel, "Marketplace");
eq("an app marketplace link is not a marketplace", read("<h1>The wiki for teams</h1><a href='/marketplace'>App Marketplace</a><h2>Visit the integrations marketplace</h2>").businessModel, null);
eq("B2B2C said outright", read("<h1>The B2B2C benefits platform</h1>").businessModel, "B2B2C");
check("every model and size written is on its list", ["B2B", "B2C", "D2C", "B2B2C", "Marketplace"].every((m) => BUSINESS_MODELS.includes(m)) && ["SMB", "Mid-market", "Enterprise"].every((m) => CUSTOMER_SIZES.includes(m)));

console.log("\nNever guessed");
const big = read("<h1>Software for hospitals</h1><p>Contracts from $150K a year, with a 9 month sales cycle.</p><a href='/d'>Book a demo</a>");
eq("deal size and sales cycle are never read", Object.keys(big).sort(), ["businessModel", "customerSize", "motion", "sellsTo"]);
eq("an empty or scripted page gives nothing", [readSells([]), read(`<div id="root"></div><script>var x = "for hospitals and banks, Start free, Book a demo";</script>`)], Array(2).fill({ sellsTo: [], customerSize: null, businessModel: null, motion: null }));

/* ---------- which pages ---------- */
console.log("\nPages read");
const same = (u: URL) => u.hostname.endsWith("acme.test");
const links = sellLinks(doc(`<a href="/pricing">Pricing</a><a href="/customers">Customers</a><a href="/industries">Industries</a><a href="https://other.test/pricing">Pricing</a><a href="/blog">Blog</a><a href="/careers">Careers</a>`), "https://acme.test/", same);
eq("a pricing page and an industries page (before customers), same site only", links, [{ url: "https://acme.test/pricing", kind: "pricing" }, { url: "https://acme.test/industries", kind: "industries" }]);
eq("customers when there is no industries page", sellLinks(doc(`<a href="/case-studies">Stories</a>`), "https://acme.test/", same), [{ url: "https://acme.test/case-studies", kind: "customers" }]);
eq("no guessed addresses: nothing linked, nothing read", sellLinks(doc(`<a href="/blog">Blog</a>`), "https://acme.test/", same), []);
check("at most two pages besides the homepage", EXTRA_PAGES === 2 && links.length <= EXTRA_PAGES);

/* ---------- the read and storage ---------- */
console.log("\nThe daily read (mock server on localhost)");

const seen: { host: string; path: string }[] = [];
const sites: Record<string, Record<string, string>> = {
  "health.test": {
    "/": doc(`<h1>Scheduling software for health systems</h1><nav><a href="/pricing">Pricing</a><a href="/customers">Customers</a></nav><p>Trusted by hospitals in 30 states.</p>`, `<title>Clarus Test</title><meta name="description" content="Clarus Test is scheduling software that health systems use to fill every appointment slot.">`),
    "/pricing": doc(`<h1>Pricing</h1><a href="/demo">Book a demo</a>`),
    "/customers": doc(`<h1>Customers</h1><p>Built for the enterprise, from day one.</p><h1>Made for large enterprises</h1>`),
  },
  "plg.test": {
    "/": doc(`<h1>The wiki for teams</h1><a href="/signup">Start for free</a><a href="/sales">Contact sales</a><a href="/pricing">Pricing</a><p>Plugco is the wiki that engineering groups reach for when the docs get out of hand, every day.</p>`),
    "/pricing": doc(`<h1>Pricing</h1><p>Loved by small businesses.</p><p>The Team plan is built for SMBs.</p>`),
  },
  "member.test": { "/": doc(`<h1>Core banking for banks, built for the enterprise</h1><a href="/demo">Book a demo</a><p>Member Co runs the core ledger for regional lenders and has done so since 2011, quietly.</p>`) },
  "seedsell.test": { "/": doc(`<h1>Ordering for law firms</h1><h2>Made for your business</h2><a href="/signup">Start free</a><p>Seedsell Co sells an ordering tool and wrote this paragraph so the reader finds a description.</p>`) },
  "shop.test": { "/": doc(`<h1>Socks worth wearing</h1><a href="/cart">Cart</a><button>Add to cart</button><p>Free shipping on orders over $40, and returns are always on us.</p>`) },
  "robots.test": { "/": doc(`<h1>Software for hospitals</h1>`) },
};
function send(r: ServerResponse, body: string, status = 200, type = "text/html; charset=utf-8") {
  r.writeHead(status, { "content-type": type });
  r.end(body);
}
const server = createServer((req, res) => {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  const p = (req.url ?? "/").replace(/\?.*$/, "");
  seen.push({ host, path: p });
  if (p === "/robots.txt") {
    if (host === "robots.test") return send(res, "User-agent: *\nDisallow: /\n", 200, "text/plain");
    if (host === "health.test") return send(res, "User-agent: *\nDisallow: /customers\n", 200, "text/plain");
    return send(res, "not here", 404, "text/plain");
  }
  if (host === "down.test") return send(res, "oops", 500, "text/plain");
  const page = sites[host]?.[p];
  return page ? send(res, page) : send(res, "no such page", 404, "text/plain");
});
await new Promise<void>((ok) => server.listen(PORT, "127.0.0.1", ok));
const fo = { resolve: async () => ["127.0.0.1"], allow: { loopback: true, port: PORT }, timeoutMs: 800 };

const table = await import("../lib/table");
const { runAbout, aboutOne } = await import("../lib/about/run");
const stateOnDisk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
const NOW0 = Date.now();
const at = (days: number) => () => new Date(NOW0 + days * 86_400_000).toISOString();
const SELL_KEYS = ["sellsTo", "customerSize", "businessModel", "motion"];
const siteValues = (st: { values: Record<string, { by: string }> }) => Object.entries(st.values).filter(([k, v]) => v.by === "website" && SELL_KEYS.includes(k.split(".")[1])).map(([k]) => k).sort();

// The switch off: the read is for About texts only, as before.
eq("the switch is off without RN_ABOUT=1, and with RN_ABOUT_SELLS=0", [sellsEnabled({}), sellsEnabled({ RN_ABOUT: "1" }), sellsEnabled({ RN_ABOUT: "1", RN_ABOUT_SELLS: "0" })], [false, true, false]);
const off = await table.aboutTargets(at(0)());
eq("off: only companies with no About are read, none for how they sell", [off.map((t) => t.companyId).sort(), off.some((t) => t.sells)], [["c_down", "c_member", "c_plg", "c_robots", "c_seedsell", "c_shop"], false]);
const runOff = await runAbout({ fetch: fo, delayMs: 0, now: at(0) });
let st = stateOnDisk();
eq("off: no fact about how a company sells is written", [runOff.total, siteValues(st)], [6, []]);
check("off: only homepages were read", seen.every((x) => x.path === "/" || x.path === "/robots.txt"), seen.filter((x) => x.path !== "/" && x.path !== "/robots.txt"));
check("off: no status says a site was read for it", Object.values(st.about.companies as Record<string, { sellsAt?: string }>).every((v) => !v.sellsAt));
// A direct save while off writes nothing either.
await table.saveAbout([{ companyId: "c_plg", s: "skipped", why: "x", sellsTried: true, sells: { sellsTo: [HEALTH], customerSize: "SMB", businessModel: "B2B", motion: "PLG" } }], null, at(0)());
eq("off: a save carrying facts writes none", siteValues(stateOnDisk()), []);

// The switch on.
process.env.RN_ABOUT = "1";
seen.length = 0;
const on = await table.aboutTargets(at(1)());
eq("on: every company with a website of its own is read for how it sells (a seed About or not), the unreachable one after its retry days", on.filter((t) => t.sells).map((t) => t.companyId).sort(), ["c_health", "c_member", "c_plg", "c_seedsell", "c_shop"]);
const run1 = await runAbout({ fetch: fo, delayMs: 0, now: at(1) });
st = stateOnDisk();
const val = (k: string) => st.values[k] as { value: string; by: string; at: string; status: string } | undefined;
eq("on: the run reads them", run1.total, 5);
eq("Clarus Test: SaaS for health systems, sales-led", [val("c_health.sellsTo"), val("c_health.motion")?.value, val("c_health.businessModel")?.value], [{ value: HEALTH, by: "website", at: at(1)(), status: "live" }, "Inside sales", "B2B"]);
check("its seed About stays, and no website About is written over it", !val("c_health.about"));
eq("the pricing page was read, the customers page robots.txt disallows was not", [seen.some((x) => x.host === "health.test" && x.path === "/pricing"), seen.some((x) => x.host === "health.test" && x.path === "/customers")], [true, false]);
check("  so its enterprise wording was never seen", !val("c_health.customerSize"), val("c_health.customerSize"));
check("at most two pages besides the homepage, and never a guessed address", ["health.test", "plg.test", "member.test", "shop.test", "seedsell.test"].every((h) => seen.filter((x) => x.host === h && x.path !== "/robots.txt").length <= 3) && !seen.some((x) => ["/industries", "/customers", "/about", "/plans"].includes(x.path) && x.host !== "health.test"), seen);
eq("Plugco: PLG to sales, B2B, SMB from its pricing page", [val("c_plg.motion")?.value, val("c_plg.businessModel")?.value, val("c_plg.customerSize")?.value, val("c_plg.sellsTo")], ["PLG to sales", "B2B", "SMB", undefined]);
eq("Shop Co: D2C, and no motion from a shop's buttons", [val("c_shop.businessModel")?.value, val("c_shop.motion")], ["D2C", undefined]);
// A member's fact wins.
eq("Member Co: the member's own answers stay", [val("c_member.sellsTo"), val("c_member.motion")], [{ value: "Restaurants", by: "m3", at: T0, status: "live" }, { value: "Channel", by: "m3", at: T0, status: "live" }]);
eq("  and only what nobody said is filled", [val("c_member.businessModel")?.by, val("c_member.customerSize")?.value], ["website", "Enterprise"]);
eq("Seedsell Co: our records' answers stay, the rest is filled", [val("c_seedsell.sellsTo"), val("c_seedsell.motion"), val("c_seedsell.businessModel")?.value], [undefined, undefined, "B2B"]);
check("robots.txt keeps a whole site out", !siteValues(st).some((k) => k.startsWith("c_robots.")) && !seen.some((x) => x.host === "robots.test" && x.path === "/"));
eq("no ledger rows: nobody earns credits", st.ledger.length, 0);
eq("each status says when the site was read for it", ["c_health", "c_plg", "c_member", "c_shop"].map((c) => [st.about.companies[c].sellsAt === at(1)(), st.about.companies[c].sellsOk]), Array(4).fill([true, true]));

// What a member sees.
for (const tok of ["tok-sal", "tok-mia"]) {
  const named = (await table.buildView("tok-ada")).companies;
  const mine = (await table.buildView(tok)).companies;
  for (const n of ["Clarus Test", "Plugco"]) {
    const id = named.find((c) => c.name === n)!.id;
    if (mine.find((c) => c.id === id)?.hidden) await table.perform(tok, { type: "unlock", entity: "company", id, field: "identity" });
  }
}
let view = await table.buildView("tok-sal");
const co = () => view.companies.find((c) => c.name === "Clarus Test")!;
const cellNow = co().cells.sellsTo as { s: string; v: string; from?: string; checked?: string; mine?: boolean };
eq("the fact shows as a value from the company's website, with the day it was checked", [cellNow.s, cellNow.v, cellNow.from, cellNow.checked, !!cellNow.mine], ["value", HEALTH, "website", at(1)(), false]);
check("it is not the member's fact", view.me?.added === 0, view.me?.added);
const { websiteSourceWords } = await import("../lib/leaders/types");
check("its source line: From the company's website, checked <day>", /^From the company's website, checked [A-Z][a-z]{2} \d{1,2}$/.test(websiteSourceWords(cellNow.checked, new Date(cellNow.checked!))), websiteSourceWords(cellNow.checked));
const factsSrc = readFileSync(new URL("../app/post/company/sections/Facts.tsx", import.meta.url), "utf8");
check("the record says so, and lets a member put their own answer in its place", factsSrc.includes("websiteSourceWords(v.checked)") && /fromSite = !!v && t\.entity === "company" && v\.from === "website"/.test(factsSrc) && /canEdit = \(.*fromSite\)/.test(factsSrc));

// Confirm and report as usual, and nobody earns.
const credits0 = [(await table.buildView("tok-sal")).me?.credits, (await table.buildView("tok-mia")).me?.credits];
const conf = await table.perform("tok-sal", { type: "verify", entity: "company", id: co().id, field: "motion" });
check("a member confirms it", /Confirmed/.test(conf.message ?? ""), conf.message);
await table.perform("tok-mia", { type: "verify", entity: "company", id: co().id, field: "motion" });
st = stateOnDisk();
eq("two confirmations earn nobody a credit", [st.ledger.filter((l: { reason: string }) => l.reason === "confirm").length, (await table.buildView("tok-sal")).me?.credits, (await table.buildView("tok-mia")).me?.credits], [0, ...credits0]);
let same1 = "";
try {
  await table.perform("tok-sal", { type: "fill", entity: "company", id: co().id, field: "sellsTo", value: HEALTH });
} catch (e) {
  same1 = e instanceof Error ? e.message : String(e);
}
check("the same answer again is a Confirm, not a new fact", /already there/.test(same1), same1);
const over = await table.perform("tok-sal", { type: "fill", entity: "company", id: co().id, field: "sellsTo", value: `${PHARMA}; ${HEALTH}` });
st = stateOnDisk();
eq("a member's different answer replaces the website's", [st.values["c_health.sellsTo"].by, st.values["c_health.sellsTo"].value], ["m2", `${HEALTH}; ${PHARMA}`]);
check("  for no credit (it is an edit)", /Updated/.test(over.message ?? "") && !/earned/.test(over.message ?? "") && st.ledger.filter((l: { reason: string }) => l.reason === "fill").length === 0, over.message);
view = await table.buildView("tok-mia");
const seenByMia = co().cells.sellsTo;
check("  and shows as a member's fact from then on", seenByMia?.s === "value" && !seenByMia.from && seenByMia.v === `${HEALTH}; ${PHARMA}`, seenByMia);
// (Reporting opens once a member has added a fact of their own.)
await table.perform("tok-sal", { type: "fill", entity: "company", id: co().id, field: "hq", value: "Austin, TX" });
await table.perform("tok-mia", { type: "fill", entity: "company", id: co().id, field: "revenue", value: "$1M–$5M" });
await table.perform("tok-sal", { type: "report", entity: "company", id: co().id, field: "businessModel" });
await table.perform("tok-mia", { type: "report", entity: "company", id: co().id, field: "businessModel" });
eq("two reports hide a website fact for everyone, as any fact", stateOnDisk().values["c_health.businessModel"].status, "reported");

// The next reads.
eq("nothing is due the next day", (await table.aboutTargets(at(2)())).filter((t) => t.sells).length, 0);
sites["health.test"]["/"] = sites["health.test"]["/"].replace("Scheduling software for health systems", "Scheduling software for banks").replace("Trusted by hospitals", "Trusted by credit unions");
sites["health.test"]["/pricing"] = doc(`<h1>Pricing</h1><a href="/signup">Start free</a>`);
sites["plg.test"]["/"] = doc(`<h1>Hello there</h1><p>Plugco is the wiki that engineering groups reach for when the docs get out of hand, every day.</p>`);
const due = (await table.aboutTargets(at(92)())).filter((t) => t.sells).map((t) => t.companyId).sort();
eq("every site is read again after 90 days (and the two that were not reached, due again after 30)", due, ["c_down", "c_health", "c_member", "c_plg", "c_robots", "c_seedsell", "c_shop"]);
await runAbout({ fetch: fo, delayMs: 0, now: at(92) });
st = stateOnDisk();
eq("a changed site replaces the website's own value and drops its confirmations", [st.values["c_health.motion"].value, st.values["c_health.motion"].at, st.verifications["c_health.motion"]], ["PLG", at(92)(), undefined]);
eq("  never the member's, and never one under review", [st.values["c_health.sellsTo"].by, st.values["c_health.businessModel"].status], ["m2", "reported"]);
eq("a page that no longer says it keeps what is on file", [st.values["c_plg.motion"].value, st.values["c_plg.motion"].at], ["PLG to sales", at(1)()]);
view = await table.buildView("tok-sal");
const plg = view.companies.find((c) => c.name === "Plugco")!.cells.motion;
check("  and says the later day it was checked", plg?.s === "value" && plg.checked === at(92)(), plg);
eq("an unchanged value keeps its first time", st.values["c_shop.businessModel"].at, at(1)());
eq("still no ledger rows from any read", st.ledger.filter((l: { memberId: string }) => !["m2", "m3"].includes(l.memberId)).length, 0);

// One company, read alone: the outcome carries what the pages say.
const one = await aboutOne({ companyId: "c_member", name: "Member Co", domain: "member.test", prev: null, sells: true }, fo, undefined, 0);
eq("aboutOne carries the facts with the About outcome", [one.s, one.sellsTried, one.sells], ["filled", true, { sellsTo: [BANKS], customerSize: "Enterprise", businessModel: "B2B", motion: "Enterprise sales" }]);
const down = await aboutOne({ companyId: "c_down", name: "Down Co", domain: "down.test", prev: null, sells: true }, fo, undefined, 0);
eq("a site that can't be read carries none", [down.s, down.sellsTried, down.sells], ["failed", true, undefined]);

// Pilot metrics.
const a = (await table.buildView("tok-ada")).admin?.about?.sells;
check("Pilot metrics: companies with each fact from a website", !!a && a.enabled && a.sellsTo === 0 && a.businessModel === 4 && a.motion === 2 && a.customerSize === 2 && a.any === 5 && a.read === 5 && a.withWebsite === 7, a);
check("Pilot metrics: days for one full pass at 500 a day", !!a && a.perDay === 500 && a.daysForAll === 1 && Math.ceil(20_000 / a.perDay) === 40, a);
check("no admin block for a member", !(await table.buildView("tok-sal")).admin);
process.env.RN_ABOUT_SELLS = "0";
eq("RN_ABOUT_SELLS=0: no company is read for it any more", (await table.aboutTargets(at(400)())).filter((t) => t.sells).length, 0);
delete process.env.RN_ABOUT_SELLS;

server.close();
server.closeAllConnections?.();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
