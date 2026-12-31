/**
 * Investors you work with (lib/investors): the member's own list of private equity and venture firms,
 * the firm field (a name or a website in any form, suggestions, an unknown firm added), the portfolio
 * reader on fixture pages, the diff (a new company is news, an unchanged page is none, the first read
 * is a baseline), the investor-new-company and investor-add-on signals (High for a follower above an
 * ordinary open role, capped and unnamed for anyone else), Free's lock rules (a locked company is
 * described, never named), the RevOps private equity path, the admin counts, the connector's fields
 * and the words. Every firm and company is made up. No network.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

const dir = mkdtempSync(path.join(tmpdir(), "rn-investors-"));
const seed = {
  builtAt: "2026-10-01T00:00:00.000Z",
  members: [
    { id: "m1", name: "Rita Revops", email: "rita@example.com", title: "Fractional VP RevOps", token: "tok-rita" },
    { id: "m2", name: "Nate Other", email: "nate@example.com", title: "Fractional VP RevOps", token: "tok-nate" },
  ],
  companies: [
    { id: "c_quill", fields: { name: "Quillfeather Analytics", website: "quillfeather.com", hq: "Austin, TX", industry: "SaaS" } },
    // A platform with its last Sales leader gone: the RevOps private equity path.
    { id: "c_marrow", fields: { name: "Marrowgate Labs", website: "marrowgatelabs.com", hq: "Boston, MA", industry: "SaaS" } },
  ],
  engagements: [
    { id: "e_quill", companyId: "c_quill", fields: { source: "Published engagement", operator: "Rita Revops", function: "RevOps", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } },
    { id: "e_marrow_sales", companyId: "c_marrow", fields: { source: "Published engagement", operator: "Pat Past", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-06", status: "Ended", end: "2026-10" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_INVESTORS"]) delete process.env[k];
console.error = process.env.INVESTORS_DEBUG ? console.error : () => {};
console.warn = () => {};
console.log = ((log) => (...a: unknown[]) => (/^(PASS|FAIL|\n|[0-9]+ passed)/.test(String(a[0])) ? log(...a) : undefined))(console.log);

const types = await import("../lib/investors/types");
const read = await import("../lib/investors/read");
const store = await import("../lib/investors/store");
const run = await import("../lib/investors/run");
const t = await import("../lib/table");
const sig = await import("../lib/radar/signals");
const match = await import("../lib/radar/match");
const present = await import("../lib/radar/present");
const rtypes = await import("../lib/radar/types");
const schedule = await import("../lib/schedule");

/* ---------- the firm field ---------- */

console.log("\nThe firm field: a name or a website, in any form");
const firms = [
  { id: "f1", name: "Northfield Capital", website: "northfieldcap.com" },
  { id: "f2", name: "Harbor & Pine Partners", website: "harborpine.com" },
  { id: "f3", name: "Lantern Ridge Equity", website: null },
];
eq("'north' suggests Northfield Capital", types.suggestFirms(firms, "north").map((f) => f.name), ["Northfield Capital"]);
eq("'www.northfieldcap.com/' resolves to the same firm", types.suggestFirms(firms, "www.northfieldcap.com/").map((f) => f.name), ["Northfield Capital"]);
eq("  and 'https://NorthfieldCap.com/portfolio' too", types.firmFor(firms, "https://NorthfieldCap.com/portfolio")?.id, "f1");
eq("'harbor and pine' finds Harbor & Pine Partners", types.suggestFirms(firms, "harbor and pine").map((f) => f.id), ["f2"]);
eq("one letter suggests nothing yet", types.suggestFirms(firms, "n"), []);
eq("a website alone names the firm from it", types.cleanFirmInput({ website: "www.brambleton-partners.com" }), { name: "Brambleton Partners", website: "brambleton-partners.com" });
check("an empty entry is the only one refused", types.cleanFirmInput({ name: "  " }) === null && types.cleanFirmInput({ name: "Q2" }) !== null);
eq("the short name", [types.shortFirm("Northfield Capital"), types.shortFirm("The Harbor Group"), types.shortFirm("Capital Partners")], ["Northfield", "Harbor", "Capital Partners"]);

/* ---------- the member's list ---------- */

console.log("\nThe member's list: added, never refused, private");
const add1 = await t.perform("tok-rita", { type: "investor", op: "add", name: "Northfield Capital", website: "northfieldcap.com", rel: "know" });
check("a firm Merlin never saw is added to Merlin", /Northfield Capital buys a company\.$/.test(add1.message) && !!add1.id, add1);
const nfId = add1.id!;
const again = await t.perform("tok-rita", { type: "investor", op: "add", name: "www.northfieldcap.com", rel: "placed" });
check("the same firm typed as a website is the same firm, with the new relationship", again.id === nfId && /on your list already/.test(again.message), again);
const add2 = await t.perform("tok-rita", { type: "investor", op: "add", website: "https://www.brambleton-partners.com/about", rel: "pitched" });
check("a website alone adds the firm by its name", /Brambleton Partners buys a company\.$/.test(add2.message), add2);
let s0 = await t.loadState();
eq("both firms are on Merlin", Object.values(s0.investors?.firms ?? {}).map((f) => [f.name, f.website]).sort(), [["Brambleton Partners", "brambleton-partners.com"], ["Northfield Capital", "northfieldcap.com"]]);
const ritaView = await t.buildView("tok-rita", { fresh: true });
eq("the member sees their own list, with how they know each", ritaView.me?.investors?.map((x) => [x.name, x.rel]), [["Northfield Capital", "placed"], ["Brambleton Partners", "pitched"]]);
const nateView = await t.buildView("tok-nate", { fresh: true });
eq("another member sees none of it", nateView.me?.investors ?? [], []);
const sugg = await t.firmMatches("tok-nate", "northf");
eq("the field suggests the firm on file to anyone, never who follows it", sugg, [{ id: nfId, name: "Northfield Capital", website: "northfieldcap.com" }]);
eq("  and nothing signed out", await t.firmMatches(null, "northf"), []);
const brId = Object.values((await t.loadState()).investors!.firms).find((f) => f.name === "Brambleton Partners")!.id;
const rm = await t.perform("tok-rita", { type: "investor", op: "remove", firmId: brId });
check("remove takes it off their list", /^Removed Brambleton Partners/.test(rm.message) && (await t.buildView("tok-rita", { fresh: true })).me?.investors?.length === 1, rm);
const bad = await t.perform("tok-rita", { type: "investor", op: "rel", firmId: nfId, rel: "best friends" }).catch((e: Error) => e);
check("a relationship that isn't offered is refused with the choices", bad instanceof Error, bad);

/* ---------- the portfolio reader ---------- */

console.log("\nThe portfolio reader (fixture pages, no network)");
const PORTFOLIO_1 = `
<html><body><nav><a href="/about">About</a><a href="https://www.linkedin.com/company/northfield">LinkedIn</a></nav>
<div class="co"><a href="https://quillfeather.com">Quillfeather Analytics</a><p>Investment date: March 2025</p></div>
<div class="co"><a href="https://www.cobaltreed.com/"><img src="x.png" alt="Cobalt Reed logo"></a></div>
<div class="co"><a href="/portfolio/tidewater-foods">Tidewater Foods</a></div>
</body></html>`;
const PORTFOLIO_2 = PORTFOLIO_1.replace(
  "</body>",
  `<div class="co"><a href="https://marrowgatelabs.com">Marrowgate Labs</a><p>Platform · Acquired Dec 12, 2026</p></div>
   <div class="co"><a href="https://fernhollow.com">Fernhollow Supply</a><p>Add-on to Marrowgate Labs</p></div></body>`,
);
const items = read.extractPortfolio(PORTFOLIO_1, "https://northfieldcap.com/portfolio", "northfieldcap.com");
eq("companies from a portfolio page: off-site links and own company pages, never social or menu links", items.map((x) => x.name), ["Quillfeather Analytics", "Cobalt Reed", "Tidewater Foods"]);
eq("  a stated month is kept as its first day", items[0].acquired, "2025-03-01");
const items2 = read.extractPortfolio(PORTFOLIO_2, "https://northfieldcap.com/portfolio", "northfieldcap.com");
eq("a platform and an add-on, only as the page states them", items2.slice(3).map((x) => [x.name, x.deal ?? null, x.addOnTo ?? null, x.acquired ?? null]), [["Marrowgate Labs", "platform", null, "2026-12-12"], ["Fernhollow Supply", "add-on", "Marrowgate Labs", null]]);
const pages: Record<string, string> = { "https://northfieldcap.com/": `<a href="/portfolio">Our portfolio</a>`, "https://northfieldcap.com/portfolio": PORTFOLIO_1 };
const asked: string[] = [];
const fake = (src: Record<string, string>) => ({
  fetchHome: async (domain: string) => ({ ok: true as const, url: `https://${domain}/`, host: domain, status: 200, html: src[`https://${domain}/`] ?? "", truncated: false }),
  fetchPage: async (url: string) => {
    asked.push(url);
    const html = src[url.replace(/\/+$/, "")] ?? src[url];
    return html ? { ok: true as const, url: url.replace(/\/+$/, ""), host: new URL(url).host, status: 200, html, truncated: false } : { ok: false as const, kind: "failed" as const, reason: "404" };
  },
});
const r1 = await read.readPortfolio("northfieldcap.com", fake(pages));
eq("the reader finds the portfolio page from the homepage's link", [r1.ok, r1.url, r1.items.length], [true, "https://northfieldcap.com/portfolio", 3]);
const r0 = await read.readPortfolio("emptyfirm.com", fake({ "https://emptyfirm.com/": "<p>Hello</p>" }));
check("no portfolio page: a miss, never a throw, and only the guessed pages tried", !r0.ok && asked.filter((u) => u.includes("emptyfirm")).length <= read.PAGE_CAP + 2, r0);
check("  each guess is one of the usual addresses", asked.filter((u) => u.includes("emptyfirm")).every((u) => read.PORTFOLIO_GUESSES.some((g) => u.endsWith(g))));

/* ---------- the portfolio reader: precision first ---------- */

console.log("\nThe portfolio reader: only the portfolio grid, real names, statuses, nothing guessed");
const NW = "northwindpartners.example";
const isoAt = (ms: number) => new Date(ms).toISOString();
const CHROME = `<header class="site-header"><nav><a href="/">Home</a><a href="/portfolio/">Portfolio</a>
  <a href="https://investors.fundadmin-portal.example/login">Investors</a>
  <a href="https://northwindpartners.sharepoint.com/sites/staff">Employees</a>
  <a href="https://careers.${NW}/">View Openings</a></nav></header>`;
const FOOTER = `<footer class="site-footer"><a href="https://www.linkedin.com/company/northwind">LinkedIn</a><a href="/privacy">Privacy</a>
  <a href="https://partnerco-supply.example/">Partnerco Supply</a></footer>
  <div class="cookie-consent"><ul><li><a href="https://cookie-vendor.example/a">Analytics cookie</a></li><li><a href="https://cookie-vendor.example/b">Ads cookie</a></li><li><a href="https://cookie-vendor.example/c">Video cookie</a></li></ul></div>`;
const fields = (o: Record<string, string>) => JSON.stringify(o).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
// A script-drawn grid (a WordPress theme): no links on the cards, the facts in a data- attribute.
const WP_GRID = `<html><body>${CHROME}<main><div class="companies-grid">
  <div class="grid-item" data-status="Current" data-fields="${fields({ title: "Acme Polymers", status: "Current", url: "https://www.acme-polymers.example/", investment_date: "2026-11-20" })}"><div class="grid-item--inner"><img src="/u/a.png" alt=""></div></div>
  <div class="grid-item status-hidden-item" data-status="Realized" data-fields="${fields({ title: "Bluegill Foods", status: "Realized", url: "https://www.lakeshore-holdings.example/" })}"><div class="grid-item--inner"><img src="/u/b.png" alt=""></div></div>
  <div class="grid-item" data-status="Current" data-fields="${fields({ title: "Cedar Ridge Tooling", status: "Current", url: "https://cedarridgetooling.example/", investment_date: "2025" })}"><div class="grid-item--inner"><img src="/u/c.png" alt=""></div></div>
  <div class="grid-item" data-status="Current" data-fields="${fields({ title: "Dunmore Valve", status: "Current", url: "" })}"><div class="grid-item--inner"><img src="/u/d.png" alt=""></div></div>
</div></main>${FOOTER}</body></html>`;
const wp = read.portfolioOf(WP_GRID, `https://www.${NW}/our-private-equity-portfolio/`, NW);
eq("a script-drawn grid: each card named from its own data, menu and footer links never read", wp.items.map((x) => x.name), ["Acme Polymers", "Bluegill Foods", "Cedar Ridge Tooling", "Dunmore Valve"]);
eq("  each card's status, as the grid states it", wp.items.map((x) => x.status), ["current", "realized", "current", "current"]);
eq("  a website kept only when it is the company's own (a buyer's site after an exit is not)", wp.items.map((x) => x.site ?? null), ["acme-polymers.example", null, "cedarridgetooling.example", null]);
eq("  a full date kept, a year alone never", wp.items.map((x) => x.acquired ?? null), ["2026-11-20", null, null, null]);
const junkWords = /investor|employee|opening|sharepoint|careers|linkedin|privacy|cookie|partnerco/i;
check("  no portal, file share, careers subdomain, footer or cookie link is a company", !wp.items.some((x) => junkWords.test(`${x.name} ${x.site ?? ""}`)), wp.items);
const onlyChrome = read.portfolioOf(`<html><body>${CHROME}<main><h1>Our portfolio</h1><p>Coming soon.</p></main>${FOOTER}</body></html>`, `https://${NW}/portfolio`, NW);
check("a page of only menu, door and footer links: no read, with a why", !onlyChrome.ok && !!onlyChrome.why && !onlyChrome.items.length, onlyChrome);
const doorsGrid = read.portfolioOf(`<html><body><main><ul class="links">
  <li><a href="https://investors.fundadmin-portal.example/">Investors</a></li><li><a href="https://northwindpartners.sharepoint.com/">Employees</a></li>
  <li><a href="https://careers.${NW}/">View Openings</a></li><li><a href="https://www.lp-login.example/login">LP Login</a></li></ul></main></body></html>`, `https://${NW}/portfolio`, NW);
check("a list made of doors (investor portal, file share, careers, a login): no read", !doorsGrid.ok && !doorsGrid.items.length, doorsGrid);

// A logo wall: each card a logo, a heading and a "Website" link; a strip of partner logos and a news grid beside it.
const wallCard = (name: string, host: string, extra = "") => `<div class="image-box"><div class="image-part"><img alt="Northwind Partners | ${name}" src="/l.png"></div><div class="content-box"><h4>${name}</h4><p>Maker of industrial parts for many markets around the world.</p>${extra}<p><a href="https://www.${host}/"><strong class="learn-more">Website</strong></a></p></div></div>`;
const news = (n: number) => `<article class="post-card"><img src="/n${n}.jpg" alt="Deal photo"><h3>Northwind closes fund ${n}</h3><a href="/news/fund-${n}/">Read more</a></article>`;
const WALL = `<html><body>${CHROME}<main>
  <section class="portfolio-grid">${wallCard("Elmstead Coatings, Inc.", "elmsteadcoatings.example", "<p>Platform · Acquired Dec 2, 2026</p>")}${wallCard("Foxglove Labs", "foxglovelabs.example", "<p>Add-on to Elmstead Coatings, Inc.</p>")}${wallCard("Granger Hydraulics", "renold-granger.example")}${wallCard("Hollis Packaging", "bigbuyer.example", "<span>Exited</span>")}</section>
  <section class="news-grid">${[1, 2, 3, 4, 5, 6].map(news).join("")}</section>
  <div class="partners"><a href="https://partner-one.example/"><img src="/p1.png" alt=""></a><a href="https://partner-two.example/"><img src="/p2.png" alt=""></a><a href="https://partner-three.example/"><img src="/p3.png" alt=""></a></div>
</main>${FOOTER}</body></html>`;
const wall = read.portfolioOf(WALL, `https://${NW}/portfolio/`, NW);
eq("a logo wall: names from each card's heading, never from a host", wall.items.map((x) => x.name), ["Elmstead Coatings, Inc.", "Foxglove Labs", "Granger Hydraulics", "Hollis Packaging"]);
eq("  websites kept where they agree with the name", wall.items.map((x) => x.site ?? null), ["elmsteadcoatings.example", "foxglovelabs.example", "renold-granger.example", null]);
eq("  platform, add-on, date and exit from the card's short labels only", wall.items.map((x) => [x.deal ?? null, x.addOnTo ?? null, x.acquired ?? null, x.status ?? null]), [["platform", null, "2026-12-02", null], ["add-on", "Elmstead Coatings, Inc.", null, null], [null, null, null, null], [null, null, null, "realized"]]);
check("  the news grid and the partner logos are not the portfolio", !wall.items.some((x) => /fund|partner/i.test(`${x.name} ${x.site ?? ""}`)), wall.items);
const descr = read.portfolioOf(WALL.replace("Maker of industrial parts for many markets around the world.", "A leading platform for add-on growth across many markets worldwide today."), `https://${NW}/portfolio/`, NW);
check("  a description that mentions a platform states no deal", descr.items[2]?.deal === undefined && descr.items[3]?.deal === undefined, descr.items);

// Company pages on the firm's own site, in a plain list: named by the card, else by the address.
const OWN = `<html><body>${CHROME}<main><ul class="portfolio-list">
  <li><a href="/portfolio/acme-polymers/"><img src="/a.png" alt=""></a></li>
  <li><a href="/portfolio/bluegill-foods/"><img src="/b.png" alt=""></a></li>
  <li><a href="/portfolio/cedar-ridge-tooling/"><span class="company-name">Cedar Ridge Tooling</span></a></li>
  <li><a href="/portfolio/dunmore-valve/"><img src="/d.png" alt="Dunmore Valve logo"></a></li>
</ul></main></body></html>`;
const own = read.portfolioOf(OWN, `https://${NW}/portfolio/`, NW);
eq("internal company pages are companies, named by the card or the address", own.items.map((x) => x.name), ["Acme Polymers", "Bluegill Foods", "Cedar Ridge Tooling", "Dunmore Valve"]);
check("  with no website guessed", own.items.every((x) => !x.site), own.items);

// Tabs: All, Current, Realized. A company under Realized is realized wherever else it shows.
const tile = (name: string) => `<div class="tile"><a href="https://${foldName(name)}.example/"><img src="/t.png" alt="${name}"></a></div>`;
function foldName(n: string) {
  return n.toLowerCase().replace(/[^a-z]+/g, "");
}
const TABS = `<html><body><main><div class="tabs"><button id="t1" role="tab">All Investments</button><button id="t2" role="tab">Current Portfolio</button><button id="t3" role="tab">Prior Investments</button>
  <div role="tabpanel" aria-labelledby="t1"><div class="row">${["Ivybridge Dental", "Juniper Cold Storage", "Kestrel Fabrication", "Larkspur Media"].map(tile).join("")}</div></div>
  <div role="tabpanel" aria-labelledby="t2"><div class="row">${["Ivybridge Dental", "Juniper Cold Storage"].map(tile).join("")}</div></div>
  <div role="tabpanel" aria-labelledby="t3"><div class="row">${["Kestrel Fabrication"].map(tile).join("")}</div><h3>Larkspur</h3><div class="row">${["Larkspur Media"].map(tile).join("")}</div></div>
</div></main></body></html>`;
const tabs = read.portfolioOf(TABS, `https://${NW}/portfolio`, NW);
eq("tabs: each company once, with the status of the tab it sits under", tabs.items.map((x) => [x.name, x.status ?? null]), [["Ivybridge Dental", "current"], ["Juniper Cold Storage", "current"], ["Kestrel Fabrication", "realized"], ["Larkspur Media", "realized"]]);
check("a realized company is never news, even dated this week", !types.isNewHolding({ firstSeen: isoAt(Date.now()), acquired: isoAt(Date.now()).slice(0, 10), status: "realized" }, Date.now()) && types.isNewHolding({ firstSeen: isoAt(Date.now()), acquired: isoAt(Date.now()).slice(0, 10), status: "current" }, Date.now()));
const stState = { investors: { firms: { fx: { id: "fx", name: "Northwind Partners", website: NW, by: "seed", at: isoAt(Date.now()), companies: [] as import("../lib/investors/types").PortfolioCo[] } } } };
const co = { find: () => null, create: (n: string) => `co_${foldName(n)}` };
store.savePortfolioRead(stState as never, "fx", { ok: true, url: `https://${NW}/portfolio`, items: tabs.items.slice(0, 2) }, isoAt(Date.now() - 86_400_000), co);
store.savePortfolioRead(stState as never, "fx", { ok: true, url: `https://${NW}/portfolio`, items: tabs.items }, isoAt(Date.now()), co);
const kept = stState.investors.firms.fx.companies;
eq("  kept with its status; a realized company added later is no news", kept.map((c) => [c.name, c.status ?? null, types.isNewHolding(c, Date.now())]), [["Ivybridge Dental", "current", false], ["Juniper Cold Storage", "current", false], ["Kestrel Fabrication", "realized", false], ["Larkspur Media", "realized", false]]);
store.savePortfolioRead(stState as never, "fx", { ok: true, url: `https://${NW}/portfolio`, items: [{ ...tabs.items[0], status: "realized" }, ...tabs.items.slice(1)] }, isoAt(Date.now()), co);
eq("  a current company the page later calls realized becomes realized", kept[0].status, "realized");

// Names only from hosts, too few, mostly doors: no read.
const HOSTS = `<html><body><main><div class="logos">${["aa-one", "bb-two", "cc-three", "dd-four"].map((h) => `<a class="logo" href="https://${h}.example/"><img src="/x.png" alt=""></a>`).join("")}</div></main></body></html>`;
const hosts = read.portfolioOf(HOSTS, `https://${NW}/portfolio`, NW);
check("a wall of bare logos (names only from hosts): no read", !hosts.ok && /names/.test(hosts.why ?? ""), hosts);
const MOSTLY = HOSTS.replace(/<a class="logo" href="https:\/\/(aa-one|bb-two|cc-three)\.example\/"><img src="\/x.png" alt="">/g, (_m, h: string) => `<a class="logo" href="https://${h}.example/"><img src="/x.png" alt="${h === "aa-one" ? "Acme Polymers" : h === "bb-two" ? "Bluegill Foods" : "Cedar Ridge Tooling"}">`);
const mostly = read.portfolioOf(MOSTLY, `https://${NW}/portfolio`, NW);
eq("most cards named: the one named only by its host is dropped", [mostly.ok, mostly.items.map((x) => x.name), mostly.stats.dropped], [true, ["Acme Polymers", "Bluegill Foods", "Cedar Ridge Tooling"], 1]);
const two = read.portfolioOf(`<html><body><main><div class="g">${wallCard("Acme Polymers", "acme-polymers.example")}${wallCard("Bluegill Foods", "bluegillfoods.example")}</div></main></body></html>`, `https://${NW}/portfolio`, NW);
check(`fewer than ${read.ITEMS_MIN} companies: no read, with a why`, !two.ok && /few|grid/.test(two.why ?? ""), two);
const TEAM = `<html><body><main><div class="team">${["Ana Wright", "Ben Ortiz", "Cy Ling", "Di Park"].map((n) => `<div class="member"><img src="/p.jpg" alt="${n}"><h4>${n}</h4><p>Managing Director</p></div>`).join("")}</div></main></body></html>`;
check("a grid of people is no portfolio", !read.portfolioOf(TEAM, `https://${NW}/portfolio`, NW).ok);

// A grid drawn from JSON in the page.
const NEXT = `<html><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { portfolio: [
  { name: "Mapleton Freight", website: "https://mapletonfreight.example", status: "Active", investmentDate: "2026-12-01" },
  { name: "Northgate Clinics", website: "https://northgateclinics.example", status: "Exited" },
  { name: "Oakhurst Software", website: "https://oakhurstsoftware.example", status: "Active" },
], nav: [{ name: "About", url: "/about" }] } } })}</script></body></html>`;
const nx = read.portfolioOf(NEXT, `https://${NW}/portfolio`, NW);
eq("a grid drawn from the page's JSON is read from it", nx.items.map((x) => [x.name, x.site, x.status, x.acquired ?? null]), [["Mapleton Freight", "mapletonfreight.example", "current", "2026-12-01"], ["Northgate Clinics", "northgateclinics.example", "realized", null], ["Oakhurst Software", "oakhurstsoftware.example", "current", null]]);

// Finding the page: the menu's Portfolio link, on a sister site whose name carries the firm's own.
const SISTER = `https://northwindprivateequity.example/companies`;
const homeNav = `<header><nav><a href="/about">About</a><a href="https://news-wire.example/portfolio">Portfolio news</a><a href="https://unrelated-firm.example/portfolio">Portfolio</a><a href="${SISTER}">Portfolio</a></nav></header>`;
eq("the homepage's Portfolio link to a sister site is followed; another firm's never", read.portfolioLinks(homeNav, `https://${NW}/`, NW), [SISTER]);
eq("  a deeper page whose own name says portfolio is found too", read.portfolioLinks(`<a href="/our-firm/our-private-equity-portfolio/">Companies</a><a href="/portfolio/acme-polymers/">Acme</a>`, `https://${NW}/`, NW), [`https://${NW}/our-firm/our-private-equity-portfolio/`]);
const askedC: string[] = [];
const sisterPages: Record<string, string> = { [`https://${NW}/`]: homeNav, [SISTER]: WALL.replace(/https:\/\/careers\.northwindpartners\.example\//g, "https://careers.northwindprivateequity.example/") };
const rc = await read.readPortfolio(NW, {
  fetchHome: async (d: string) => ({ ok: true as const, url: `https://${d}/`, host: d, status: 200, html: sisterPages[`https://${d}/`] ?? "", truncated: false }),
  fetchPage: async (url: string) => {
    askedC.push(url);
    const html = sisterPages[url];
    return html ? { ok: true as const, url, host: new URL(url).host, status: 200, html, truncated: false } : { ok: false as const, kind: "failed" as const, reason: "404" };
  },
});
eq("  the reader reads the sister site's portfolio", [rc.ok, rc.url, rc.items.length], [true, SISTER, 4]);
check("  and asks that page first, before any guessed address", askedC[0] === SISTER, askedC);
const rBad = await read.readPortfolio("junkfirm.example", fake({ "https://junkfirm.example/": `<a href="/portfolio">Portfolio</a>`, "https://junkfirm.example/portfolio": `<html><body>${CHROME}</body></html>` }));
check("a portfolio page of only junk: a miss with its reason, nothing kept", !rBad.ok && !rBad.items.length && !!rBad.why, rBad);

console.log("\nA flood is a redesign, not deals: kept as a new baseline; a few new companies are still news");
const EIGHT = ["Acme Polymers", "Bluegill Foods", "Cedar Ridge Tooling", "Dunmore Valve", "Elmstead Coatings", "Foxglove Labs", "Granger Hydraulics", "Hollis Packaging"];
const pageA = (names: string[]) => `<html><body><main><section class="portfolio-grid">${names.map((n) => wallCard(n, `${foldName(n)}.example`)).join("")}</section></main></body></html>`;
// The redesign: new markup (a script-drawn grid), and every company now named with its legal suffix.
const pageB = (names: string[]) => `<html><body><main><div class="companies">${names.map((n) => `<div class="co-tile" data-fields="${fields({ title: `${n}, Inc.`, status: "Current" })}"><img src="/x.png" alt=""></div>`).join("")}</div></main></body></html>`;
const sigOf = async () => sig.detectSignals(await t.loadSeed(), await t.loadState(), Date.now() - 30 * 86_400_000, Date.now()).filter((x) => rtypes.isInvestorKind(x.kind));
const fresh = () => ({ investors: { firms: { fz: { id: "fz", name: "Northwind Partners", website: NW, by: "seed", at: isoAt(Date.now()), companies: [] as import("../lib/investors/types").PortfolioCo[], lastRead: undefined as undefined | { at: string; ok: boolean; rebased?: string; v?: number } } } } });
const readOf = (html: string) => {
  const r = read.portfolioOf(html, `https://${NW}/portfolio`, NW);
  return { ok: r.ok, url: `https://${NW}/portfolio`, items: r.items };
};
const fl = fresh();
const t0 = Date.now() - 3 * 86_400_000;
store.savePortfolioRead(fl as never, "fz", readOf(pageA(EIGHT)), isoAt(t0), co);
const redesign = readOf(pageB(EIGHT));
check("  the redesigned page still reads, with every company new by name", redesign.ok && redesign.items.length === 8 && types.diffPortfolio(fl.investors.firms.fz.companies, redesign.items).added.length === 8, redesign.items.map((x) => x.name).length);
const rd = store.savePortfolioRead(fl as never, "fz", redesign, isoAt(t0 + 86_400_000), co);
const newsNow = () => fl.investors.firms.fz.companies.filter((c) => types.isNewHolding(c, Date.now())).length;
eq(`more than ${types.REBASE_NEW_MAX} new at once: kept, marked re-baselined with a why, no news`, [rd.added, !!fl.investors.firms.fz.lastRead?.rebased, newsNow()], [8, true, 0]);
check("  the why says how many against how many", /^8 new companies at once against 8 on file$/.test(fl.investors.firms.fz.lastRead?.rebased ?? ""), fl.investors.firms.fz.lastRead);
const genuine = readOf(pageB([...EIGHT, "Ivybridge Dental", "Juniper Cold Storage"]));
const gd = store.savePortfolioRead(fl as never, "fz", genuine, isoAt(t0 + 2 * 86_400_000), co);
eq("a genuine two-company addition after it: both are news", [gd.added, newsNow(), fl.investors.firms.fz.lastRead?.rebased ?? null], [2, 2, null]);
const big = fresh();
const FORTY = Array.from({ length: 40 }, (_, i) => `Company ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))} Works`);
const SEVEN = ["Kestrel Fabrication", "Larkspur Media", "Mapleton Freight", "Northgate Clinics", "Oakhurst Software", "Pinecrest Optics", "Quarry Lane Stone"];
store.savePortfolioRead(big as never, "fz", { ok: true, url: `https://${NW}/portfolio`, items: FORTY.map((name) => ({ name })) }, isoAt(t0), co);
store.savePortfolioRead(big as never, "fz", { ok: true, url: `https://${NW}/portfolio`, items: [...FORTY, ...SEVEN].map((name) => ({ name })) }, isoAt(t0 + 86_400_000), co);
const bigNews = big.investors.firms.fz.companies.filter((c) => types.isNewHolding(c, Date.now()));
eq(`seven new against forty on file: no re-baseline, but at most ${types.SIGNALS_PER_READ_MAX} become news, the rest kept quiet`, [!!big.investors.firms.fz.lastRead?.rebased, bigNews.length, big.investors.firms.fz.companies.filter((c) => c.quiet).length], [false, 5, 2]);

/* ---------- a page's words are no company (lib/companyNet.ts) ---------- */

console.log("\nA page's words name no company: the 12 shapes that let them in, and the look-alikes that stay whole");
const net = await import("../lib/companyNet");
const made = await import("./portfolio-pages.mts");
const byName = (xs: readonly string[]) => [...xs].sort();
const took = (html: string) => read.portfolioOf(html, made.PAGE_AT, made.PAGE_FIRM);
eq("12 shapes of scrap, 20 hard pages", [made.SCRAP_PAGES.length, made.HARD_PAGES.length], [12, 20]);
for (const p of made.SCRAP_PAGES) {
  const r = took(p.html);
  eq(`${p.shape}: ${p.reads ? "its six companies, by name" : "left unread, as only websites could name them"}`, [r.ok, byName(r.items.map((x) => x.name))], p.reads ? [true, byName(made.SCRAP_NAMES)] : [false, []]);
}
for (const p of [...made.HARD_PAGES, ...made.MORE_PAGES]) eq(p.what, byName(took(p.html).items.map((x) => x.name)), byName(p.want));
{
  process.env.RN_PORTFOLIO_READER = "old";
  const rs = made.SCRAP_PAGES.map((p) => took(p.html));
  delete process.env.RN_PORTFOLIO_READER;
  check("RN_PORTFOLIO_READER=old reads as before: a page's words are taken for names again on all 12", rs.every((r) => r.items.some((x) => !made.SCRAP_NAMES.includes(x.name))) && rs.every((r) => !r.names && !r.changed && !r.before), rs.map((r) => r.items.length));
}

console.log("\nThe net: what is no company, what loses a page's words, what stays whole");
for (const [x, kind] of [
  ["Acquired by Bigbarn", "sale"], ["Freedonia Freedonia Freedonia ACQ. BY BIGBARN", "sale"], ["Seed, 1999 Acquired by Bigbarn", "round"], ["Series A, 1998", "round"], ["Series G Active", "round"],
  ["Payroll for seasonal crews. Jo Roe Seed Active", "round"], ["DESCRIPTION Software for dental clinics Company page", "label"], ["View company page", "label"], ["Website Investors Jo Roe", "label"],
  ["IPO: NYSE: BBRN", "ticker"], ["IPO: NASDAQ; Acquired by Bigbarn", "ticker"],
  ["Growth, 2024", "round"], ["Series A 1998", "round"], ["Pre-Seed 2021", "round"], ["NYSE: BBRN", "ticker"], ["HKG: 0700", "ticker"], ["NYSE: BB.A Acquired by Bigbarn", "ticker"], ["IPO: June 2019", "ticker"], ["Freedonia Freedonia Freedonia NSE: BBRN", "ticker"],
] as const)
  eq(`no company: "${x}"`, net.scrapKind(x), kind);
for (const x of ["View Alder Pump company page", "Alder Pump Image Thumbnail", "of Alder Pump with blue text", "Alder Pump * Website", "Alder Pump Alder Pump 2024", "Alder Pump (ACQUIRED)", "Alder Pump was acquired by Bigbarn", "Alder Pump, formerly Copperfen"])
  eq(`"${x}" is Alder Pump`, [net.withoutPageWords(x), net.scrapKind(x)], ["Alder Pump", null]);
for (const x of ["Seed 2000", "Growth 1999", "NSE: North Sea Energy", "Bright Thumbnail"]) eq(`"${x}" is a company, and keeps its whole name`, [net.scrapKind(x), net.withoutPageWords(x)], [null, x]);
for (const x of ["View Alder Pump Company Page \u2192", "View Alder Pump Site", "View Alder Pump profile", "View company page for Alder Pump", "Visit Alder Pump website", "Visit Alder Pump's website", "Visit the Alder Pump website", "Go to Alder Pump website", "Link to Alder Pump website", "Read more about Alder Pump", "Learn more about Alder Pump", "Learn more: Alder Pump", "Learn More - Alder Pump", "Find out more about Alder Pump", "Logo of Alder Pump", "Logo: Alder Pump", "Click here to visit Alder Pump website"])
  eq(`"${x}" is Alder Pump`, [net.withoutPageWords(x), net.scrapKind(x)], ["Alder Pump", null]);
const LONE = ["Alder Pump logo", "Alder Pump company logo", "Alder Pump Logo White", "Alder Pump website", "Alder Pump's Website", "Alder Pump homepage", "Alder Pump Home Page", "Alder Pump Site", "More about Alder Pump", "Visit Alder Pump", "Explore Alder Pump", "Open Alder Pump", "Go to Alder Pump"];
eq("one page word alone comes off when the website is the rest of the name", LONE.filter((x) => net.withoutPageWords(x, "https://www.alderpump.com/home") !== "Alder Pump"), []);
eq("  with no website it stays, and is one to look at", LONE.filter((x) => net.withoutPageWords(x) !== x || net.lonePageWord(x) !== "Alder Pump"), []);
eq("  a website that has only a part of the rest is not enough", LONE.filter((x) => ["alder.com", "alderpumps.com", "pump.com"].some((v) => net.withoutPageWords(x, v) !== x)), []);
eq("the full words anywhere in the website's address keep the name", ([["Explore Alder", "pumps.explorealder.com"], ["Trial Alder Site", "trialaldersitenews.com"], ["Smart Alder Site", "smartaldersitehq.com"], ["Pixel Alder Logo", "bigbarn.com/pixel-alder-logo"], ["Visit Alder Pump", "visitalderpump.com"]] as const).filter(([x, v]) => net.withoutPageWords(x, v) !== x || net.lonePageWord(x, v) !== null), []);
eq("a name whose first word is the page's kind of word keeps it when the website has it, and loses the page's last word", ["Visit Orlando website", "Visit Orlando's website", "Visit Orlando Site \u2192", "Visit Orlando homepage"].map((x) => net.withoutPageWords(x, "https://www.visitorlando.com/")), Array(4).fill("Visit Orlando"));
eq("  and with another website, or none, the page's words come off both ends", ["https://orlando.com", "https://alder.com", null].map((v) => net.withoutPageWords("Visit Orlando website", v)), Array(3).fill("Orlando"));
eq("a small word is never the match", ["the.com", "theview.com", "alder.com"].map((v) => net.withoutPageWords("View The Alder", v)), ["View The Alder", "View The Alder", "View The Alder"]);
{
  const grid = (cards: string[]) => took(`<html><body><main><div class="grid">${cards.join("")}</div></main></body></html>`).items.map((x) => x.name);
  const more = ["Copperfen", "Quarrel"].map((n) => `<div class="card"><img src="/a.svg"><h3>${n}</h3><a href="https://${n.toLowerCase()}.example.com">Visit</a></div>`);
  eq("a heading's own words stay: a logo studio, a website maker, a mobile brand", byName(grid([...["Copperfen Logo", "Fenholt Website", "Quarrow Home Page", "More About Alder"].map((n, i) => `<div class="card"><img src="/a.svg"><h3>${n}</h3><a href="/portfolio/no-${i}">Read more</a></div>`), ...more])), byName(["Copperfen Logo", "Fenholt Website", "Quarrow Home Page", "More About Alder", "Copperfen", "Quarrel"]));
  eq("a picture's logo is the page's word", byName(grid(["Alder Pump", "Copperfen", "Quarrel"].map((n, i) => `<div class="card"><a href="/portfolio/no-${i}"><img src="/a${i}.svg" alt="${n} logo"></a></div>`))), byName(["Alder Pump", "Copperfen", "Quarrel"]));
}
{
  const cards = ["Alder Pump", "Copperfen Labs", "Bigbarn Therapeutics", "Seafern Therapeutics", "Tidewell Therapeutics", "Quarrel"].map((n) => `<div class="card"><h3></h3><a class="over" href="https://${n.toLowerCase().replace(/[^a-z]/g, "")}.example.com" aria-label="View ${n} Site"></a><p>Backed since 2020</p></div>`);
  const r = took(`<html><body><main><div class="grid">${cards.join("")}</div></main></body></html>`);
  eq("cards whose link says View ... Site: each whole name, no more and no less", byName(r.items.map((x) => x.name)), byName(["Alder Pump", "Copperfen Labs", "Bigbarn Therapeutics", "Seafern Therapeutics", "Tidewell Therapeutics", "Quarrel"]));
}
const WHOLE = ["Acquired Taste Kitchens", "Acquire Robotics", "Seedling Foods", "Seed & Stone", "Series Eight Studio", "Growth Orchards", "Green Thumb Gardens", "Thumbprint Labs", "The Website People", "View Street Bakery", "Walla Walla Foods 1952", "NDA Marine", "Bank of the Freedonian Coast", "Fernholt College", "St. Brannock's Rowing Club", "Harbor Dental Austin", "Harbor Dental Dallas", "Harbor Dental Houston", "Kafka Labs", "Stealth Bikes", "Company of Wolves", "Visit Freedonia", "Explore Fenholt", "Open Road Foods", "More Than Bread", "Our Website", "The Logo", "Company Logo", "Site Seven", "Camp Site", "Learn Harbor", "Discover Tides", "About Faces", "Copperfen Logo", "Fenholt Website", "Make My Orchard Website", "Quarrow Home Page", "More About Orchards", "Open Alder", "Discover Fenholt", "View The Alder", "Smart Alder Site"];
eq("names that only look like it stay whole", WHOLE.filter((x) => net.withoutPageWords(x) !== x || net.scrapKind(x) || net.standInPhrase(x)), []);
eq("a sale note its own website says in full is a name", [net.scrapKind("Acquired by Design"), net.scrapKind("Acquired by Design", "https://www.acquiredbydesign.com/about")], ["sale", null]);
eq("a stand-in by exact phrase", ["Client Under an NDA", "Under NDA", "NDA (fintech)", "Mon propre compte", "Travailleur autonome", "NDA Marine", "NDA (Northern Dairy Alliance)", "Ind\u00e9pendant"].map(net.standInPhrase), [true, true, true, true, true, false, false, false]);
eq("one letter off a stand-in counts with no website alone", [net.nearStandIn("Self Employd"), net.nearStandIn("Self Employd", "selfemployd.com"), net.nearStandIn("Self Employed"), net.nearStandIn("Alder Pump")], [true, false, false, false]);

eq("the run's line: counts, never a name", run.readerLine({ firms: 3, read: 2, found: 0, failed: 1 }, { ...took(made.SCRAP_PAGES[0].html).names! }), "portfolio reader: firms 3, pages read 2, names taken 6, texts left out 6 (sale notes 6, rounds 0, labels 0, what it does 0, tickers 0), page words taken off 0, cards named by their page 0, by logo 6, by website 0, by nothing 0");

/* ---------- the diff and the signal ---------- */

console.log("\nThe diff: a new company is news, an unchanged page is none");
// A set day: the pages below state deals of December 2026, and a deal is news for 30 days.
const NOW = Date.parse("2026-12-30T15:00:00Z");
Date.now = () => NOW;
const iso = (ms: number) => new Date(ms).toISOString();
const first = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items }, iso(NOW - 3 * 86_400_000));
eq("the first read is the baseline: every company kept, none news", first.added, 3);
const since = NOW - 30 * 86_400_000;
const detect = async () => sig.detectSignals(await t.loadSeed(), await t.loadState(), since, NOW).filter((x) => rtypes.isInvestorKind(x.kind));
eq("  no signal from a first read", (await detect()).length, 0);
let st = await t.loadState();
const quill = st.investors!.firms[nfId].companies.find((c) => c.name === "Quillfeather Analytics")!;
eq("a company on file is linked, never made twice", quill.companyId, "c_quill");
const madeUp = st.investors!.firms[nfId].companies.find((c) => c.name === "Cobalt Reed")!;
check("a company Merlin didn't have is added to Merlin", !!madeUp.companyId && !!(await t.loadState()).companies.find((c) => c.id === madeUp.companyId));
const same = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items }, iso(NOW - 2 * 86_400_000));
eq("the same page again: nothing new", [same.added, (await detect()).length], [0, 0]);
const second = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items: items2 }, iso(NOW - 3_600_000));
eq("a new read with two more: both kept with their first-seen day", second.added, 2);
st = await t.loadState();
const marrow = st.investors!.firms[nfId].companies.find((c) => c.name === "Marrowgate Labs")!;
const fern = st.investors!.firms[nfId].companies.find((c) => c.name === "Fernhollow Supply")!;
eq("  the platform, its stated day and its source", [marrow.companyId, marrow.deal, marrow.acquired, marrow.source.kind], ["c_marrow", "platform", "2026-12-12", "portfolio"]);
eq("  the add-on, under its platform", [fern.deal, fern.platformOf], ["add-on", "c_marrow"]);
const found = await detect();
eq("each new company is a signal, and the stated add-on one at its platform", found.map((x) => [x.kind, x.companyId === "c_marrow" ? "marrow" : x.companyId === fern.companyId ? "fern" : x.companyId]).sort(), [["investor-add-on", "marrow"], ["investor-new-company", "fern"], ["investor-new-company", "marrow"]].sort());
const mSig = found.find((x) => x.kind === "investor-new-company" && x.companyId === "c_marrow")!;
eq("  dated by the day the page states", [mSig.happened, mSig.inv?.firm, mSig.inv?.deal], ["2026-12-12", "Northfield Capital", "platform"]);
eq("  and the Sales seat that ended rides along", mSig.inv?.sales, "left");
const gone = await t.saveInvestorRead(nfId, { ok: true, url: "https://northfieldcap.com/portfolio", items: items2.filter((x) => x.name !== "Tidewater Foods") }, iso(NOW - 1_800_000));
eq("a company gone from the page is marked gone, never news", [gone.gone, (await detect()).length], [1, 3]);
const failedRead = await t.saveInvestorRead(nfId, { ok: false, why: "blocked", items: [] }, iso(NOW - 600_000));
eq("a failed read changes nothing but the note", [failedRead.added, failedRead.gone, (await t.loadState()).investors!.firms[nfId].lastRead?.ok], [0, 0, false]);
const old = types.isNewHolding({ firstSeen: iso(NOW), acquired: "2024-05-01" }, NOW);
check("a company the page says was bought years ago is never news", !old);

/* ---------- who it is for ---------- */

console.log("\nHigh for the member who works with the firm, never for anyone else");
const seedNow = await t.loadSeed();
st = await t.loadState();
const pRita = match.profileOf(seedNow, st, "m1", "RevOps");
const pNate = { ...match.profileOf(seedNow, st, "m2", "RevOps"), any: true };
check("the member's profile carries their firms", pRita.investors?.get(nfId) === "placed");
const ritaS = match.scoreFor(mSig, { ...pRita, any: true }, { nowMs: NOW });
const nateS = match.scoreFor(mSig, pNate, { nowMs: NOW });
eq("the follower: High", ritaS?.band, "High");
check("  ranked above an ordinary open role, even at a Hot path", (ritaS?.score ?? 0) > match.ROLE_P * 1.6, ritaS?.score);
eq("  the warm path and who buys", ritaS?.why, "Northfield placed you before. Often bought through Northfield's operating team.");
check("anyone else: never High", !!nateS && nateS.band !== "High", nateS);
check("  and the firm is not named to them", !JSON.stringify([nateS?.why, nateS?.whyNow]).includes("Northfield"), nateS);
const noFn = match.scoreFor(mSig, { ...pRita, fn: null, any: true }, { nowMs: NOW });
check("no function set: nothing", noFn === null);

/* ---------- RevOps and the private equity path ---------- */

console.log("\nRevOps: the private equity path reads whole");
check("a new platform with its Sales leader gone: the VP RevOps line", /as a platform on Dec 12, with its last Sales leader off the team page · a new platform usually hires its VP RevOps next$/.test(ritaS?.whyNow ?? ""), ritaS?.whyNow);
const openWay = match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12", deal: "platform", sales: "open" } }, "RevOps", true);
eq("  and with a Sales search open", openWay, "Joined Northfield Capital's portfolio as a platform on Dec 12, with a Sales leader search open · a new platform usually hires its VP RevOps next");
const plain = match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12", stake: "control" } }, "RevOps", true);
check("no platform or Sales search: a weaker line", plain.endsWith("new owners usually rebuild the revenue engine") && !plain.includes("VP RevOps"), plain);
const addOn = found.find((x) => x.kind === "investor-add-on")!;
const addS = match.scoreFor(addOn, { ...pRita, any: true }, { nowMs: NOW });
check("two brands merging: a VP RevOps job", /two brands to merge onto one revenue system, a VP RevOps job/.test(addS?.whyNow ?? ""), addS?.whyNow);
const mkt = match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12", deal: "platform", sales: "open" } }, "Marketing", true);
const bySaid = (inv: object, fn: string) => match.investorWhyNow({ kind: "investor-new-company", inv: { firmId: nfId, firm: "Northfield Capital", day: "2026-12-12", ...inv } }, fn, true);
check("no word of control: a new investor, never a new owner", [bySaid({}, "RevOps"), bySaid({}, "Marketing"), bySaid({ stake: "minority" }, "Sales")].every((x) => x.endsWith(" · new investors often want faster growth") && !/owner/.test(x)) && bySaid({ stake: "control" }, "Sales").endsWith("new owners usually bring in operators fast"), bySaid({}, "RevOps"));
const cardWhy = (inv: object) => match.scoreFor({ ...mSig, inv: { ...mSig.inv!, deal: undefined, stake: undefined, ...inv } }, { ...pNate, any: true }, { nowMs: NOW })?.why ?? "";
check("the card says the same", /^New investors often want faster growth/.test(cardWhy({})) && /^New owners usually bring in operators/.test(cardWhy({ stake: "control" })) && /^New owners usually/.test(cardWhy({ deal: "platform" })), [cardWhy({}), cardWhy({ stake: "control" })]);
check("another function: the general line", mkt.endsWith("new owners usually bring in operators fast"), mkt);
check("the why-now never names the company", !JSON.stringify([ritaS?.whyNow, addS?.whyNow]).includes("Marrowgate") && !JSON.stringify(addS?.whyNow).includes("Fernhollow"));

/* ---------- the card: Free's lock rules ---------- */

console.log("\nThe card: a locked company described, never named");
const ctx = { cardId: (x: string) => x, coId: (x: string) => x, url: "/x" };
const ms = { ...ritaS!, why: ritaS!.why, whyNow: ritaS!.whyNow, follows: "placed" };
eq("seen: the firm adds the company, on the day", present.cardOf(ms, { ...ctx, visible: () => true }).headline, "Northfield Capital added Marrowgate Labs to its portfolio as a platform on Dec 12");
const locked = present.cardOf(ms, { ...ctx, visible: () => false });
check("locked: the company described, never named", !JSON.stringify(locked).includes("Marrowgate") && locked.headline.includes("Northfield Capital"), locked.headline);
const nateCard = present.cardOf({ ...nateS!, why: nateS!.why }, { ...ctx, visible: () => false });
check("  anyone else, locked: neither the company nor the firm", !/Marrowgate|Northfield/.test(JSON.stringify(nateCard)), nateCard.headline);
const addCardLocked = present.cardOf({ ...addS!, why: addS!.why, follows: "placed" }, { ...ctx, visible: (id: string) => id === "c_marrow" });
check("an add-on: the other company is named only where the member may see it", !JSON.stringify(addCardLocked).includes("Fernhollow") && addCardLocked.headline.includes("another company"), addCardLocked.headline);
eq("the day's view line", present.viewLine(ms), `Added to Northfield Capital's portfolio as a platform on Dec 12 · ${ms.why}`);
{
  const { investorIn } = await import("../app/post/crystal/crystalModel");
  const row = (q?: 1, l = present.viewLine(ms)) => present.rowsOf([{ c: "c1", kind: "investor-new-company", l, ...(q ? { q } : {}) }], (x) => x)[0];
  const said = [investorIn(row(1)), investorIn(row(1, "Added to a private equity or venture portfolio on Dec 12")), investorIn(row())];
  eq("the card's title: acquired only where the source says so, and the investor named only where the line names it", said, ["Just acquired by Northfield Capital", "Just acquired by an investor", "An investor just acquired a stake"]);
}

/* ---------- the job ---------- */

console.log("\nThe job: daily for followed firms, every 30 days for the rest, off unless switched on");
const lastRead = (ms: number, v: number | undefined = types.READER_V) => ({ lastRead: { at: iso(NOW - ms), ...(v ? { v } : {}) } });
eq("due: a followed firm after a day, another after 30", [types.firmDue(lastRead(2 * 86_400_000), true, NOW), types.firmDue(lastRead(2 * 86_400_000), false, NOW), types.firmDue(lastRead(31 * 86_400_000), false, NOW), types.firmDue({}, false, NOW)], [true, false, true, true]);
eq("  a firm the reader before this one read is due at once, followed or not", [types.firmDue({ lastRead: { at: iso(NOW - 60_000) } }, false, NOW), types.firmDue({ lastRead: { at: iso(NOW - 60_000), v: types.READER_V - 1 } }, true, NOW), types.firmDue(lastRead(60_000), false, NOW)], [true, true, false]);
check("a scheduled job like the others", (schedule.JOBS as readonly string[]).includes("investors"));
check("  off by default: the due check does nothing", (await run.maybeInvestors(NOW)) === false);
const said: string[] = [];
const log = console.log;
console.log = (...a: unknown[]) => void said.push(a.join(" "));
const runRes = await run.runInvestors({ nowMs: NOW + 2 * 86_400_000, delayMs: 0, read: fake({ "https://northfieldcap.com/": `<a href="/portfolio">Portfolio</a>`, "https://northfieldcap.com/portfolio": PORTFOLIO_2, "https://brambleton-partners.com/": "<p>No portfolio here</p>" }) });
const none = await run.runInvestors({ nowMs: NOW + 2 * 86_400_000, delayMs: 0, read: fake({}) });
console.log = log;
eq("each run says one line when it ends, a run with nothing due too: counts and seconds, never a name", said.filter((l) => /investor/i.test(l)).map((l) => l.replace(/\d+ s$/, "N s")), [`investors: 2 firms due, 1 read, 1 failed, ${runRes.found} companies added, N s`, `investors: ${none.firms} firms due, 0 read, ${none.failed} failed, 0 companies added, N s`]);
eq("a run reads each due firm, followed first, and counts", [runRes.firms, runRes.read, runRes.failed], [2, 1, 1]);
check("  and notes the run", !!(await t.loadState()).investors?.last);

/* ---------- admin and the connector ---------- */

console.log("\nAdmin counts and the connector");
const adm = store.investorAdminOf(await t.loadState(), NOW + 2 * 86_400_000);
eq("admin: firms members work with, and new portfolio companies in 7 days, the first read left out (counts only)", adm, { followed: 1, newCompanies7: 2 });
const tools = await import("../lib/mcp/tools");
const rita = (await t.memberForToken("tok-rita"))!;
const acct = (await tools.myAccount({ member: rita, origin: "https://merlin.example.com" })) as { investors?: unknown[] };
eq("my_account lists the member's investors", acct.investors, [{ investor_id: nfId, name: "Northfield Capital", website: "northfieldcap.com", relationship: "Placed me before", portfolio_companies_found: 5 }]);
const nate = (await t.memberForToken("tok-nate"))!;
eq("  and another member's none", ((await tools.myAccount({ member: nate, origin: "https://merlin.example.com" })) as { investors?: unknown[] }).investors, []);
const al = (await tools.alerts({ member: rita, origin: "https://merlin.example.com" }, { action: "list" } as never)) as { investor_alerts?: { signals: string[] } };
eq("alerts names the investor signals", al.investor_alerts?.signals, ["investor-new-company", "investor-add-on"]);
check("every surface knows the kinds", rtypes.RADAR_KINDS.includes("investor-new-company") && rtypes.RADAR_KINDS.includes("investor-add-on"));

/* ---------- the change of reader ---------- */

console.log("\nThe first read by this reader is quiet: what only it reads better is no deal");
{
  const HP = "harborpine.com";
  const hp = (await t.perform("tok-rita", { type: "investor", op: "add", name: "Harbor Pine Partners", website: HP, rel: "know" })).id!;
  const readPage = (html: string) => read.readPortfolio(HP, fake({ [`https://${HP}/`]: `<a href="/portfolio">Portfolio</a>`, [`https://${HP}/portfolio`]: html }));
  const day = 86_400_000;
  const at = (daysAgo: number) => isoAt(Date.now() - daysAgo * day);
  process.env.RN_PORTFOLIO_READER = "old";
  const before = await readPage(made.twelvePage());
  await t.saveInvestorRead(hp, before, at(9));
  delete process.env.RN_PORTFOLIO_READER;
  const firm = async () => (await t.loadState()).investors!.firms[hp];
  const row = async (name: string) => (await t.loadState()).companies.find((c) => c.name === name);
  eq("the reader before this one took 12 names, 4 of them the page's words", [before.items.length, (await firm()).companies.map((c) => c.name).filter((n) => made.TWELVE_WAS.includes(n)).length, (await firm()).readBy ?? null], [12, 4, null]);
  const was = (await firm()).companies.find((c) => c.name === "View Dunmarrow Labs company page")!.companyId;
  const rowsBefore = (await t.loadState()).companies.length;
  // A failed fetch says nothing of any name.
  await t.saveInvestorRead(hp, { ok: false, why: "blocked", items: [] }, at(8));
  eq("a page that did not come marks nothing", [(await firm()).companies.filter((c) => c.scrap || c.goneAt).length, (await firm()).readBy ?? null], [0, null]);
  const now = await readPage(made.twelvePage(true));
  await t.saveInvestorRead(hp, now, at(1));
  const f = await firm();
  const news = f.companies.filter((c) => types.isNewHolding(c, Date.now())).map((c) => c.name);
  eq("a company that did join the page since is news, and it alone", news, ["Underhill Kites"]);
  const told = (await sigOf()).filter((x) => x.inv?.firmId === hp);
  eq("  and the one signal", told.map((x) => x.kind), ["investor-new-company"]);
  eq("every company of the page is held under its own name", byName(f.companies.filter((c) => !c.goneAt && !c.scrap).map((c) => c.name)), byName([...made.TWELVE_ARE.slice(0, 11), "Underhill Kites"]));
  eq("one gone from the page is an exit, never a mistake of the reader's", f.companies.filter((c) => c.goneAt).map((c) => [c.name, !!c.scrap]), [["Thornbury Clocks", false]]);
  eq("a sale note, a round and a line are marked as what they are, and no buyer is held", [f.companies.filter((c) => c.scrap).map((c) => [c.name, c.scrap!.kind]), f.companies.some((c) => /^bigbarn/i.test(c.name))], [[["Acquired by Bigbarn", "sale"], ["Series A, 2012", "round"], ["Software for dental clinics", "line"]], false]);
  eq("a page's words come off a name on its own row, with no second row made", [(await row("View Dunmarrow Labs company page"))?.clean, f.companies.find((c) => c.name === "Dunmarrow Labs")?.companyId === was, await row("Dunmarrow Labs")], ["Dunmarrow Labs", true, undefined]);
  eq("  the companies nothing had named are added, and the one that joined", (await t.loadState()).companies.slice(rowsBefore).map((c) => c.name), ["Alder Pump", "Birchline Foods", "Copperfen", "Underhill Kites"]);
  const again = await readPage(made.twelvePage(true));
  const state1 = JSON.stringify((await firm()).companies);
  const r2 = await t.saveInvestorRead(hp, again, at(0.5));
  eq("the same page read again: nothing new, nothing gone, nothing changed", [r2.added, r2.gone, JSON.stringify((await firm()).companies) === state1], [0, 0, true]);
  await t.perform("tok-rita", { type: "investor", op: "remove", firmId: hp });

  // Lines only a website could name: the page stays unread, and what the reader before took from it is marked all the same.
  const lines = made.SCRAP_PAGES.find((p) => !p.reads)!;
  const st = fresh();
  process.env.RN_PORTFOLIO_READER = "old";
  store.savePortfolioRead(st as never, "fz", { ...took(lines.html), url: made.PAGE_AT }, at(9), co);
  delete process.env.RN_PORTFOLIO_READER;
  const held = st.investors.firms.fz.companies.length;
  store.savePortfolioRead(st as never, "fz", { ...took(lines.html), url: made.PAGE_AT }, at(1), co);
  eq("a page left unread still says which of its names were none", [held > 0, st.investors.firms.fz.companies.filter((c) => c.scrap?.kind === "label").length === held, st.investors.firms.fz.lastRead?.ok], [true, true, false]);
  eq("  and they count nowhere", store.investorViewsOf({ investors: st.investors, profiles: { m1: { investors: [{ firmId: "fz", rel: "know", at: at(9) }] } } } as never, "m1")[0].companies, 0);
}
{
  // The reader before this one kept a card's website on some: the row under those words is that company's, and it takes the name.
  const renamed: string[] = [];
  const by = { find: () => null, create: (n: string) => `co_${foldName(n)}`, rename: (id: string, w: string, n: string) => (renamed.push(`${id}: ${w} > ${n}`), true) };
  const st = fresh();
  st.investors.firms.fz.companies = [{ companyId: "co_line", name: "Payroll for seasonal crews", site: "harvestpayroll.com", firstSeen: isoAt(Date.now() - 9e8), source: { kind: "portfolio", url: "" }, base: true }];
  st.investors.firms.fz.lastRead = { at: isoAt(Date.now() - 9e8), ok: true };
  const page = { ok: true, url: made.PAGE_AT, items: [{ name: "Harvest Payroll", site: "harvestpayroll.com" }], changed: [{ was: "Payroll for seasonal crews", now: "Harvest Payroll", kind: "line" as const }], before: [{ name: "Payroll for seasonal crews", site: "harvestpayroll.com" }] };
  store.savePortfolioRead(st as never, "fz", page, isoAt(Date.now()), by);
  const h = st.investors.firms.fz.companies;
  eq("a line with the company's own website on its card: the same row, by its name, and no news", [h.map((c) => [c.companyId, c.name, c.was, !!c.scrap, types.isNewHolding(c, Date.now())]), renamed.at(-1)], [[["co_line", "Harvest Payroll", "Payroll for seasonal crews", false, false]], "co_line: Payroll for seasonal crews > Harvest Payroll"]);
  eq("a press release's sale note adds nobody, and a page's words come off its company", [
    store.savePressHolding(st as never, "fz", { name: "Acquired by Bigbarn", url: "https://x.example/1" }, isoAt(Date.now()), by),
    store.savePressHolding(st as never, "fz", { name: "Pinlow (acquired by Bigbarn)", url: "https://x.example/2" }, isoAt(Date.now()), by), st.investors.firms.fz.companies.at(-1)!.name,
  ], [false, true, "Pinlow"]);
}

console.log("\nWhat a member types about their own work is never held to these patterns");
for (const name of ["Acquired by Grandmill", "Series A, 1998", "Under NDA", "View Alder Pump company page", "Self Employd"]) {
  const r = await t.perform("tok-nate", { type: "add", company: name } as never).catch((e: Error) => e);
  const co = (await t.loadState()).companies.find((c) => c.name === name);
  check(`Add takes "${name}" as typed`, !(r instanceof Error) && co?.by === "m2", r instanceof Error ? r.message : co);
}

/* ---------- the words ---------- */

console.log("\nThe words");
const files = ["lib/investors/types.ts", "lib/investors/store.ts", "app/post/InvestorsCard.tsx"].map((f) => readFileSync(f, "utf8"));
check("no em dashes", files.every((x) => !x.includes("\u2014")));
const card = files[2];
const buttons = [...card.matchAll(/<button[\s\S]*?>\s*([A-Z][^<{]*?)\s*<\/button>/g)].map((m) => m[1].trim()).filter(Boolean);
check("the card's buttons say 2 to 4 words", buttons.length >= 2 && buttons.every((b) => b.split(/\s+/).length >= 2 && b.split(/\s+/).length <= 4), buttons);
check("the relationship choices say 2 to 4 words", Object.values(types.INVESTOR_REL_WORDS).every((w) => w.split(/\s+/).length >= 2 && w.split(/\s+/).length <= 4));
const lines = [types.INVESTORS_TITLE, types.INVESTORS_LINE, types.INVESTOR_FIELD_LABEL, types.INVESTORS_MAX_SAY, add1.message, rm.message, types.warmWords("know", "Northfield Capital"), types.whoBuysWords("Northfield Capital"), ritaS!.whyNow ?? "", nateS!.whyNow ?? ""];
check("no line opens with a bare It or This", lines.every((l) => !/^(It|This)\b/.test(l)), lines);
check("the supporting line is 12 words or fewer", types.INVESTORS_LINE.split(/\s+/).length <= 12);
check("no tool or AI words", lines.every((l) => !/\b(AI|scrap|crawl|bot|LLM)\b/i.test(l)));
eq("the warm path in the owner's words", types.warmWords("know", "Northfield Capital"), "You know Northfield's team.");
check("card font sizes are tokens only", !/font-size:\s*\d/.test(readFileSync("app/post/investors.css", "utf8")));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
