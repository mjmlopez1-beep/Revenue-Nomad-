/**
 * Made-up company pages for scripts/test-not-people.mts, in the shapes the live audit (Dec 2026) and other sites show:
 * who is on each page, by name, and what on it is not a person. Every name and company is invented.
 */
export interface PageShape {
  shape: string;
  url: string;
  html: string;
  /** The people a reader should find there with a title that leads something. */
  people: string[];
}
const S = "https://acme-robotics.test";
const wrap = (b: string) => `<!doctype html><html><head><title>Acme Robotics</title></head><body>${b}</body></html>`;
const cards = (rows: [string, string][], h = "h3", t = "p") => rows.map(([a, b]) => `<div class="card"><${h}>${a}</${h}><${t}>${b}</${t}></div>`).join("");
const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const TEAM: [string, string][] = [["Ivy Larkspur", "Chief Executive Officer"], ["Ned Okafor", "VP of Sales"], ["Lena Brandt", "Chief Financial Officer"]];
const NAMES = TEAM.map(([n]) => n);
const page = (shape: string, path: string, body: string, people: string[] = []): PageShape => ({ shape, url: S + path, html: wrap(body), people });

export const PAGES: PageShape[] = [
  // What is not a person.
  page("homepage, product menu with who each is for", "/", cards([["Tool Catalog", "VP Sales"], ["Scenario Planner", "For: VP Strategy, Chief of Staff, COO"], ["Board Reporting", "For: CFO, CEO"]])),
  page("homepage, role chips under features", "/", cards([["Deal Desk", "Chief Revenue Officer"], ["Cash Forecasting", "CFO"]], "h4", "span")),
  page("homepage, quotes from customers", "/", cards([["Dara Winslow", "CEO, Zephyrline"], ["Omar Pell", "VP Sales, Quillport Inc"]])),
  page("homepage in another language", "/de/", cards([["Unsere Lösungen", "Leiter Vertrieb"], ["Contenido Relacionado", "Director de Ventas"]])),
  page("product page, features by audience", "/product/planning", cards([["Headcount Plan", "VP Finance"], ["Risk Register", "COO"], ["Goal Setting", "Chief of Staff"]])),
  page("product page about teams", "/product/team-planning", cards([["Workforce Analytics", "Head of People"], ["Org Charts", "Chief People Officer"]])),
  page("solutions by role", "/solutions/for-cfos", cards([["Smart Search", "CFO"], ["Data Rooms", "VP Finance"]])),
  page("pricing page", "/pricing", cards([["Growth Engine", "VP Marketing"], ["Launch Pad", "Founder"]])),
  page("customer story", "/customers/zephyrline", cards([["Dara Winslow", "Chief Executive Officer"]])),
  page("blog post by a guest", "/blog/our-team-tips", cards([["Omar Pell", "VP of Marketing"], ["Related Content", "VP Sales"]])),
  page("webinar speakers", "/events/webinar", cards([["Omar Pell", "Chief Revenue Officer"], ["Dara Winslow", "CEO"]])),
  page("homepage, section headings as structured data", "/", ld({ "@type": "Person", name: "Related Content", jobTitle: "VP Sales" })),
  page("about page, structured data of a reviewer elsewhere", "/about", ld({ "@type": "Person", name: "Dara Winslow", jobTitle: "CEO", worksFor: { "@type": "Organization", name: "Zephyrline" } })),
  page("careers page headings", "/careers", cards([["Open Roles", "VP of Sales"], ["Life Here", "Head of People"]])),
  // Team pages with other things on them.
  page("team page, plain cards", "/team", cards(TEAM), NAMES),
  page("team page with headings among the cards", "/team", cards([["Related Content", "VP Sales"], ...TEAM, ["Tool Catalog", "Chief Marketing Officer"], ["Our Values", "COO"]]), NAMES),
  page("leadership page with who a product is for", "/company/leadership", cards([...TEAM, ["Scenario Planner", "For: VP Strategy, Chief of Staff, COO"]]), NAMES),
  page("team page in list items", "/our-team", `<ul>${TEAM.map(([n, t]) => `<li><strong>${n}</strong><br><em>${t}</em></li>`).join("")}</ul>`, NAMES),
  page("team page as structured data", "/about", TEAM.map(([name, jobTitle]) => ld({ "@type": "Person", name, jobTitle })).join(""), NAMES),
  page("about page with a team grid", "/about-us", `<h2>Our story</h2>${cards(TEAM)}`, NAMES),
  page("team page with an adviser who leads another company", "/team", cards([...TEAM, ["Dara Winslow", "CEO and co-founder, Zephyrline"]]), NAMES),
  page("team page, names that are words", "/team", cards([["Mark Price", "Chief Executive Officer"], ["Summer Day", "VP of Marketing"], ["Will Case", "Head of Sales"], ["Faith Page", "COO"]]), ["Mark Price", "Summer Day", "Will Case", "Faith Page"]),
  page("team page, names in other languages", "/equipo", cards([["José Ángel Núñez", "Chief Executive Officer"], ["Nguyễn Văn An", "VP of Sales"], ["Søren Ågård", "Head of Marketing"]]), ["José Ángel Núñez", "Nguyễn Văn An", "Søren Ågård"]),
  page("team page, two titles for one person", "/leadership", cards([["Ivy Larkspur", "President, CEO and Chairman"], ["Ned Okafor", "Executive Vice President, CFO and Treasurer"]]), ["Ivy Larkspur", "Ned Okafor"]),
];
