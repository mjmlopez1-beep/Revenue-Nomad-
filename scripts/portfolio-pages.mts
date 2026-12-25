/**
 * Made-up portfolio pages for the reader's checks (scripts/test-investor-follow.mts, scripts/test-invgraph.mts): the card
 * shapes that let a page's words in as company names (Dec 25, 2026), and the look-alikes that must come through whole.
 * Every firm and company is made up. Read as https://northfieldcap.com/portfolio, the page of northfieldcap.com.
 */
export const PAGE_AT = "https://northfieldcap.com/portfolio";
export const PAGE_FIRM = "northfieldcap.com";

type Co = readonly [name: string, site: string, says?: string];
const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const grid = (cards: readonly string[]) => `<html><body><main><div class="grid">${cards.join("")}</div></main></body></html>`;
const page = <T extends Co>(cos: readonly T[], card: (c: T, i: number) => string) => grid(cos.map(card));

/* ---------- the shapes that let scrap in ---------- */

const SIX: readonly Co[] = [["Alder Pump", "alderpump.com"], ["Birchline Foods", "birchline.com"], ["Copperfen", "copperfen.com"], ["Dunmarrow Labs", "dunmarrow.com"], ["Elmgate Rail", "elmgaterail.com"], ["Fernholt", "fernholt.com"]];
const SAYS = ["Software for dental clinics", "Robots that pick soft fruit", "Payroll for seasonal crews", "Harbour signage software", "Cloud cost management platform", "Timetables for small ferries"];
/** `reads`: the page names its companies; else it is left unread, since only their websites could. */
export const SCRAP_PAGES: readonly { shape: string; html: string; reads: boolean }[] = [
  { shape: "a sale note as the heading, the website linked", reads: true, html: page(SIX, ([n, d]) => `<div class="card"><a href="https://${d}"><img src="/l/${slug(n)}.png" alt=""></a><h4>Acquired by Bigbarn Holdings ${n[0]}</h4></div>`) },
  { shape: "a round and its year as the heading, the website linked", reads: true, html: page(SIX, ([n, d], i) => `<div class="card"><a href="https://${d}"><img src="/l/${slug(n)}.png" alt=""></a><h4>Series A, ${2010 + i}</h4></div>`) },
  { shape: "what it does as the heading, the website linked", reads: true, html: page(SIX, ([n, d], i) => `<div class="card"><a href="https://${d}"><img src="/l/${slug(n)}.png" alt="${n} logo"></a><h4>${SAYS[i]}</h4></div>`) },
  { shape: "what it does as the heading, its own page linked", reads: true, html: page(SIX, ([n], i) => `<div class="card"><a href="/companies/${slug(n)}"><img src="/l/${slug(n)}.png" alt=""></a><h4>${SAYS[i]}</h4></div>`) },
  { shape: "a link labeled View X company page", reads: true, html: page(SIX, ([n]) => `<div class="card"><a href="/companies/${slug(n)}" aria-label="View ${n} company page"><img src="/l/x.png" alt=""></a></div>`) },
  { shape: "a picture called X Image Thumbnail", reads: true, html: page(SIX, ([n, d]) => `<div class="card"><a href="https://${d}"><img src="/l/x.png" alt="${n} Image Thumbnail"></a></div>`) },
  { shape: "a picture described: Logo of X with blue text", reads: true, html: page(SIX, ([n, d]) => `<div class="card"><a href="https://${d}"><img src="/l/x.png" alt="Logo of ${n} with blue text"></a></div>`) },
  { shape: "one link: DESCRIPTION, what it does, Company page", reads: true, html: page(SIX, ([n], i) => `<div class="card"><a href="/companies/${slug(n)}"><span>DESCRIPTION</span> <span>${SAYS[i]}</span> <span>Company page</span></a><img src="/l/x.png" alt=""></div>`) },
  { shape: "one link: what it does, a partner, the round, its status", reads: true, html: page(SIX, ([n], i) => `<div class="card"><a href="/companies/${slug(n)}"><span>${SAYS[i]}.</span> <span>Jo Roe</span> <span>Seed</span> <span>Active</span></a></div>`) },
  { shape: "one link: the name twice and a year", reads: true, html: page(SIX, ([n], i) => `<div class="card"><a href="/companies/${slug(n)}"><span>${n}</span> <span>${n}</span> <span>${2020 + i}</span></a></div>`) },
  { shape: "Website Investors and a partner's name", reads: false, html: page(SIX, ([n, d]) => `<div class="card"><a href="https://${d}">Website</a> <h5>Website Investors Jo Roe ${n[0]}</h5></div>`) },
  { shape: "a place three times, then ACQ. BY", reads: false, html: page(SIX, ([n, d]) => `<div class="card"><a href="https://${d}"><img src="/l/x.png" alt=""></a><h4>Freedonia Freedonia Freedonia ACQ. BY BIGBARN ${n[0]}</h4></div>`) },
];
export const SCRAP_NAMES = SIX.map(([n]) => n);

/* ---------- the look-alikes, and the pages that are hard to read ---------- */

const named = ([n, d]: Co) => `<div class="card"><a href="https://${d}"><img src="/l/${slug(n)}.png" alt="${n} logo"></a><h4>${n}</h4></div>`;
const WORDS: readonly Co[] = [
  ["Acquired Taste Kitchens", "acquiredtaste.com"], ["Acquire Robotics", "acquirerobotics.com"], ["Seedling Foods", "seedlingfoods.com"], ["Seed & Stone", "seedandstone.com"], ["Series Eight Studio", "serieseight.com"],
  ["Green Thumb Gardens", "greenthumb.com"], ["Thumbprint Labs", "thumbprint.io"], ["The Website People", "websitepeople.com"], ["Stealth Bikes", "stealthbikes.com"], ["Walla Walla Foods 1952", "wallawallafoods.com"],
  ["Property Management Software Ltd", "pmsoft.com"], ["Company of Wolves", "companyofwolves.com"], ["View Street Bakery", "viewstreet.com"], ["Page Field School", "pagefield.org"], ["Open Road Cider", "openroad.com"],
  ["Growth Orchards", "growthorchards.com"], ["NDA Marine", "ndamarine.com"], ["Kafka Labs", "kafkalabs.com"],
];
const LONG: readonly Co[] = [
  ["Bank of the Freedonian Coast", "bofc.com"], ["Center for Freedonian Public Health", "cfph.org"], ["Museum of Small Things", "smallthings.org"], ["Society for the Study of Tides", "tides.org"],
  ["Alder Pump", "alderpump.com"], ["Copperfen", "copperfen.com"], ["St. Brannock's Rowing Club", "stbrannocks.org"], ["Fernholt College", "fernholt.edu"],
];
const ROLL: readonly Co[] = [
  ["Harbor Dental Austin", "harbordental.com"], ["Harbor Dental Dallas", "harbordentaldallas.com"], ["Harbor Dental Houston", "harbordentalhouston.com"], ["Copperfen", "copperfen.com"],
  ["Elmgate Rail", "elmgaterail.com"], ["Fernholt Health", "fernholthealth.com"], ["Dunmarrow Health", "dunmarrow.com"], ["Alder Health", "alderhealth.com"],
];
const EXITS: readonly Co[] = [["Alder Pump", "bigbarn.com"], ["Birchline Foods", "grandmill.com"], ["Copperfen", "oldharbour.com"], ["Dunmarrow Labs", "northquay.com"], ["Elmgate Rail", "bigbarn.com"], ["Fernholt", "grandmill.com"]];
const MORE: readonly Co[] = [["Oakmere", "oakmere.com"], ["Pinlow", "pinlow.com"], ["Quayside Ice", "quaysideice.com"]];
const SHARES: readonly Co[] = [
  ["Harvestpayroll", "harvestpayroll.com", "Payroll for seasonal crews"], ["Softfruitbots", "softfruitbots.com", "Robots that pick soft fruit"], ["Dentaldesk", "dentaldesk.com", "Software for dental clinics"],
  ["Portcloud", "portcloud.com", "Cloud cost management for ports"], ["Cranecall", "cranecall.com", "Cloud-Based Crane Scheduling Software"], ["Ferryworks", "ferryworks.com", "Managed Ferry Service Provider Network"],
];
const SHORT = ["Harbour signage software", "Association Software", "Payroll for seasonal crews", "Robots that pick soft fruit", "Compliance Suite", "Marketing Platform", "Cloud cost management for ports", "Workforce Tools"];
const names = (cos: readonly Co[]) => cos.map(([n]) => n);
const EIGHT = WORDS.slice(0, 8);
const ODD: readonly Co[] = [["Seed 2000", "seedtwothousand.com"], ["Growth 1999", "growthnineteen.com"], ["NSE: North Sea Energy", "northseaenergy.com"], ["Bright Thumbnail", "brightthumb.com"], ...EXITS.slice(0, 3)];
/** `want`: exactly these companies, in any order. None: the page is left unread. */
export const HARD_PAGES: readonly { what: string; html: string; want: readonly string[] }[] = [
  { what: "everyday words in real names", html: page(WORDS, named), want: names(WORDS) },
  { what: "real names shaped like a round, a ticker and a picture's label", html: page(ODD, named), want: names(ODD) },
  { what: "the same, and no website or logo backs them", html: page(ODD, ([n], i) => `<div class="card"><a href="/companies/cv-${600 + i}"><img src="/l/x.png" alt=""><h4>${n}</h4></a></div>`), want: names(ODD) },
  { what: "long names of schools, clubs and public bodies", html: page(LONG, named), want: names(LONG) },
  { what: "long names, and nothing else on the card says who it is", html: page(LONG, ([n], i) => `<div class="card"><a href="/companies/cv-${200 + i}"><img src="/l/x.png" alt=""><h4>${n}</h4></a></div>`), want: names(LONG) },
  { what: "a roll-up: three names that start the same, three that end the same", html: page(ROLL, named), want: names(ROLL) },
  { what: "exits: every link goes to the buyer", html: page(EXITS, ([n, d]) => `<div class="card"><a href="https://${d}"><img src="/l/x1.png" alt=""></a><h4>${n}</h4></div>`), want: names(EXITS) },
  { what: "a name in two pieces", html: page(EXITS, ([n]) => `<div class="card"><a href="/companies/${slug(n)}"><h4><b>${n.split(" ")[0]}</b> ${n.split(" ").slice(1).join(" ")}</h4></a><img src="/l/x.png" alt=""></div>`), want: names(EXITS) },
  { what: "a page address that says nothing", html: page(EXITS, ([n], i) => `<div class="card"><a href="/companies/cv-${118 + i}"><h4>${n}</h4></a><img src="/l/x.png" alt=""></div>`), want: names(EXITS) },
  { what: "the name, then its sector, in one link", html: page(EXITS, ([n]) => `<div class="card"><a href="/companies/${slug(n)}"><span>${n}</span> <span>Healthcare IT</span></a></div>`), want: names(EXITS) },
  { what: "a name with its sale note", html: page(WORDS.slice(1, 7), ([n, d]) => `<div class="card"><a href="https://${d}"><img src="/l/x.png" alt=""></a><h4>${n} Acquired by Bigbarn</h4></div>`), want: names(WORDS.slice(1, 7)) },
  { what: "a sale note, the link goes to the buyer, the logo's file names it", html: page(EXITS, ([n]) => `<div class="card"><a href="https://bigbarn.com"><img src="/l/${slug(n)}.png" alt=""></a><h4>Acquired by Bigbarn</h4></div>`), want: names(EXITS) },
  {
    what: "a sale note, the link goes to the buyer, nothing names it: left out",
    html: page([...EXITS, ...MORE], ([n, d], i) => (i < 3 ? `<div class="card"><a href="https://bigbarn.com"><img src="/l/x.png" alt=""></a><h4>Acquired by Bigbarn</h4></div>` : `<div class="card"><a href="https://${d}"><img src="/l/x.png" alt=""></a><h4>${n}</h4></div>`)),
    want: names([...EXITS.slice(3), ...MORE]),
  },
  { what: "what each firm does, some of it short, and no name in words", html: page(EIGHT, ([n], i) => `<div class="card"><a href="/companies/${slug(n)}"><img src="/l/x.png" alt=""></a><h4>${SHORT[i]}</h4></div>`), want: names(EIGHT).map((n) => slug(n).split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")) },
  { what: "lines that share a word with the website: only the website names them, so the page is left unread", html: page(SHARES, ([, d, x]) => `<div class="card"><a href="https://${d}"><img src="/l/x.png" alt=""></a><h4>${x}</h4></div>`), want: [] },
  { what: "labels around a line that shares a word with the website: left unread too", html: page(SHARES, ([, d, x]) => `<div class="card"><a href="https://${d}"><span>DESCRIPTION</span> <span>${x}</span> <span>Company page</span></a></div>`), want: [] },
  {
    what: "a real name that reads as a sale note, among real sale notes",
    html: page([["Acquired by Design", "acquiredbydesign.com"], ...EXITS.slice(0, 3), ...MORE], ([n, d], i) => (i > 0 && i < 4 ? `<div class="card"><a href="/companies/acquired-by-${d.split(".")[0]}"><img src="/l/${slug(n)}.png" alt=""></a><h4>Acquired by ${d.split(".")[0]}</h4></div>` : named([n, d]))),
    want: ["Acquired by Design", ...names(EXITS.slice(0, 3)), ...names(MORE)],
  },
  { what: "one line among names, only the page's address and the logo's file say who it is", html: page(EIGHT, (c, i) => (i === 3 ? `<div class="card"><a href="/companies/copperfen"><img src="/l/copperfen.png" alt=""></a><h4>Software for dental clinics</h4></div>` : named(c))), want: names(EIGHT).map((n, i) => (i === 3 ? "Copperfen" : n)) },
  { what: "one line among names, nothing says who it is: left out", html: page(EIGHT, (c, i) => (i === 3 ? `<div class="card"><a href="/companies/cv-204"><img src="/l/x.png" alt=""></a><h4>Software for dental clinics</h4></div>` : named(c))), want: names(EIGHT).filter((_, i) => i !== 3) },
  { what: "one line among names, the logo's text says who it is", html: page(EIGHT, (c, i) => (i === 3 ? `<div class="card"><a href="https://copperfen.com"><img src="/l/copperfen.png" alt="Copperfen logo"></a><h4>Software for dental clinics</h4></div>` : named(c))), want: names(EIGHT).map((n, i) => (i === 3 ? "Copperfen" : n)) },
];
/** More of the same kind, found while building: pictures and addresses that say nothing must not name anyone. */
export const MORE_PAGES: typeof HARD_PAGES = [
  {
    what: "a sale note, and every logo's file is called the same",
    html: page([...EXITS.slice(0, 4), ...MORE], ([n, d], i) => (i < 4 ? `<div class="card"><a href="/go/company?id=${i}"><img src="/l/hero-logo-white.png" alt=""></a><h4>Acquired by Bigbarn</h4></div>` : named([n, d]))),
    want: names(MORE),
  },
  {
    what: "a logo's file with the words every file has, an id, and a picture drawn in the page",
    html: page([...EXITS.slice(0, 3), ...MORE], ([n, d], i) =>
      i === 0 ? `<div class="card"><a href="https://bigbarn.com"><img src="/a/5e7a1c2b3d4e5f6a7b8c9d0e_Alder-Pump-Logo-White-2048x1024.png" alt=""></a><h4>Acquired by Bigbarn</h4></div>`
      : i === 1 ? `<div class="card"><a href="https://grandmill.com"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" data-src="/a/logo_BirchlineFoods@2x.png" alt=""></a><h4>Acquired by Grandmill</h4></div>`
      : i === 2 ? `<div class="card"><a href="https://oldharbour.com"><img src="/a/IMG_4417.png" alt=""></a><h4>Acquired by Oldharbour</h4></div>`
      : named([n, d])),
    want: ["Alder Pump", "Birchline Foods", ...names(MORE)],
  },
  {
    what: "a page address made from the line itself",
    html: page([...EXITS.slice(0, 3), ...MORE], ([n, d], i) => (i < 3 ? `<div class="card"><a href="/companies/${slug(SAYS[i])}"><img src="/l/x.png" alt=""></a><h4>${SAYS[i]}</h4></div>` : named([n, d]))),
    want: names(MORE),
  },
  {
    what: "names that start with a page's word, three on one page",
    html: page([["View Street Bakery", "viewstreet.com"], ["View Point Optics", "viewpointoptics.com"], ["View North Travel", "viewnorth.com"], ["Seed Harbor", "seedharbor.com"], ["Seed Row Farms", "seedrow.com"], ["Seed Ledger", "seedledger.com"], ["Alder Company", "aldercompany.com"], ["Pinlow Company", "pinlow.com"], ["Oakmere Company", "oakmere.com"]], named),
    want: ["View Street Bakery", "View Point Optics", "View North Travel", "Seed Harbor", "Seed Row Farms", "Seed Ledger", "Alder Company", "Pinlow Company", "Oakmere Company"],
  },
  {
    what: "three long sale notes among names nothing else backs",
    html: page([...EXITS.slice(0, 3), ...MORE, ["Dunmarrow Labs", ""], ["Elmgate Rail", ""], ["Fernholt", ""], ["Hollowbrook Tea", ""]], ([n], i) => `<div class="card"><a href="/companies/cv-${300 + i}"><img src="/l/x.png" alt=""></a><h4>${i < 3 ? `Acquired by Bigbarn Holdings of Freedonia ${n[0]}` : n}</h4></div>`),
    want: [...names(MORE), "Dunmarrow Labs", "Elmgate Rail", "Fernholt", "Hollowbrook Tea"],
  },
  {
    what: "links labeled View X company page, and an address that says nothing",
    html: page(EXITS, ([n], i) => `<div class="card"><a href="/companies/cv-${400 + i}" aria-label="View ${n} company page"><img src="/l/x.png" alt=""></a></div>`),
    want: names(EXITS),
  },
  {
    what: "a firm that says it bought them itself: named, and not sold",
    html: page(EXITS, ([n], i) => `<div class="card"><a href="/companies/cv-${500 + i}"><img src="/l/x.png" alt=""></a><h4>${n}</h4><p>Acquired by Northfield Capital</p></div>`),
    want: names(EXITS),
  },
  { what: "an address written wrong never stops the page", html: page([...EXITS.slice(0, 3), ...MORE], ([n, d], i) => (i === 0 ? `<div class="card"><a href="/companies/%E0%A4%A"><img src="/l/%E0%A4%A.png" alt=""></a><h4>${n}</h4></div>` : named([n, d]))), want: names([...EXITS.slice(0, 3), ...MORE]) },
];

/* ---------- one page, before and after the reader changed ---------- */

const TWELVE: readonly Co[] = [
  ["Alder Pump", "alderpump.com"], ["Birchline Foods", "birchline.com"], ["Copperfen", "copperfen.com"], ["Dunmarrow Labs", "dunmarrow.com"], ["Elmgate Rail", "elmgaterail.com"], ["Fernholt", "fernholt.com"],
  ["Oakmere", "oakmere.com"], ["Pinlow", "pinlow.com"], ["Quayside Ice", "quaysideice.com"], ["Rushford Tea", "rushfordtea.com"], ["Saltmarsh Toys", "saltmarshtoys.com"], ["Thornbury Clocks", "thornburyclocks.com"],
];
/** What the reader before Dec 25, 2026 called the first four of the twelve. */
export const TWELVE_WAS = ["Acquired by Bigbarn", "Series A, 2012", "Software for dental clinics", "View Dunmarrow Labs company page"];
export const TWELVE_ARE = names(TWELVE);
/** Twelve companies, four of them under a sale note, a round, what they do and a link's label. `later`: the same page once a company joined it and the last one left. */
export const twelvePage = (later = false): string =>
  page(later ? [...TWELVE.slice(0, 11), ["Underhill Kites", "underhillkites.com"] as Co] : TWELVE, ([n, d], i) =>
    i === 0 ? `<div class="card"><a href="https://bigbarn.com"><img src="/l/${slug(n)}.png" alt=""></a><h4>${TWELVE_WAS[0]}</h4></div>`
    : i === 1 ? `<div class="card"><a href="https://${d}"><img src="/l/${slug(n)}.png" alt=""></a><h4>${TWELVE_WAS[1]}</h4></div>`
    : i === 2 ? `<div class="card"><a href="https://${d}"><img src="/l/${slug(n)}.png" alt="${n} logo"></a><h4>${TWELVE_WAS[2]}</h4></div>`
    : i === 3 ? `<div class="card"><a href="/companies/${slug(n)}" aria-label="${TWELVE_WAS[3]}"><img src="/l/x.png" alt=""></a></div>`
    : named([n, d]),
  );
