/**
 * Checks of the competitive gaps closed on Dec 6 (audit competitive.md 1, 2, 3, 5, 6), privacy first:
 *
 *  1. The live landing page's preview (app/landing/skin/LandingPreview.tsx, GET /api/preview,
 *     lib/preview.ts describedPreview): every function a button, companies described by their free
 *     facts, never named, never a person, a domain, a role title, a posting or a rate; nothing asked
 *     of the server while the page draws.
 *  2. A shared company card (/s/<token>, lib/table.ts shareCompany and sharePage): an unguessable
 *     random token, the sharer's invite code reused, the day's limit, the card described and never
 *     named, no person, no rate; a token that is not one reads "gone"; signed out can't share.
 *  3. Public rate pages (/rates, /rates/<function>, lib/table.ts publicRatesFrom, lib/publicRates.ts):
 *     a function below the floor (PUBLIC_BENCH_MIN contributors) has no figure and no page; numbers
 *     only from the server's aggregates; in the sitemap; the owner's line.
 *  4. Source and age: a lock's source and month ("From a fellow fractional, Mar 2026", a rate the
 *     year only), "Checked N days ago" on a record, and "Not for me" with a reason on a referral.
 *
 * In process on a made-up seed in a temporary data dir (nothing leaves the machine). With BASE set
 * (scripts/test-all.sh serve), the same privacy checks over HTTP against that server, signed out.
 *
 *   npx tsx scripts/test-grow.mts            exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// Components import their stylesheets: in this process a stylesheet is nothing.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const HTTP_BASE = process.env.BASE ?? "";
const dir = mkdtempSync(path.join(tmpdir(), "rn-grow-"));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

/* ---------- the made-up seed ---------- */

/** Everything that names a company or a person: none of it may reach a signed-out answer. */
const CO = {
  quill: { id: "c_quillor", name: "Quillorian Analytics", site: "quillorian.example", hq: "Austin, TX", industry: "SaaS", revenue: "$5M–$20M", employees: "51–200" },
  bram: { id: "c_brambly", name: "Bramblewick Software", site: "bramblewick.example", hq: "Denver, CO", industry: "SaaS", revenue: "$1M–$5M", employees: "11–50" },
  cope: { id: "c_copperl", name: "Copperleaf Logistics", site: "copperleaf-logi.example", hq: "Tulsa, OK", industry: "Logistics", revenue: "$20M–$50M", employees: "201–500" },
  dune: { id: "c_dunewyn", name: "Dunewynd Health", site: "dunewynd.example", hq: "Miami, FL", industry: "Healthcare", revenue: "$5M–$20M", employees: "51–200" },
};
const PEOPLE = ["Paulina Pastholder", "Oscar Ottersley", "Hester Holdsworthy", "Gwendolyn Granitehead"];
const seat = (id: string, companyId: string, fields: Record<string, string>) => ({ id, companyId, fields, verified: false });
const seed = {
  builtAt: ago(40),
  members: [
    { id: "m_ana", name: "Ana Sharewell", email: "ana@example.com", title: "Fractional VP Sales", token: "tok-ana-grow" },
    { id: "m_ben", name: "Ben Benchley", email: "ben@example.com", title: "Fractional CMO", token: "tok-ben-grow" },
    { id: "m_cat", name: "Cat Capwell", email: "cat@example.com", title: "Fractional CRO", token: "tok-cat-grow" },
  ],
  companies: Object.values(CO).map((c) => ({ id: c.id, fields: { name: c.name, website: c.site, hq: c.hq, industry: c.industry, revenue: c.revenue, employees: c.employees } })),
  engagements: [
    seat("e_quill_sales", CO.quill.id, { source: "Member success story", function: "Sales", role: "Fractional VP Sales", type: "Fractional", status: "Ended", start: "2025-02", end: "2025-11", operator: PEOPLE[0], rate: "$8k/mo" }),
    seat("e_quill_mkt", CO.quill.id, { source: "Seat scan", function: "Marketing", role: "Fractional CMO", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" }),
    seat("e_bram_open", CO.bram.id, { source: "Demand scan", function: "Sales", role: "Head of Sales at Bramblewick Software", status: "Open role", posting: "https://bramblewick.example/jobs/sales", rate: "$10k/mo" }),
    seat("e_cope_sales", CO.cope.id, { source: "Seat scan", function: "Sales", role: "Fractional CRO", type: "Fractional", status: "Active", start: "2025-09", end: "Ongoing", operator: PEOPLE[2] }),
    seat("e_dune_fin", CO.dune.id, { source: "Seat scan", function: "Finance", role: "Fractional CFO", type: "Fractional", status: "Active", start: "2025-04", end: "Ongoing" }),
  ],
  contacts: [{ id: "p_cope_ceo", companyId: CO.cope.id, fields: { name: PEOPLE[3], title: "CEO", relationship: "Decision maker", email: "gwen@copperleaf-logi.example" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// Ben added a rate and the holder's role at Copperleaf in March 2026: facts from a fellow fractional, dated.
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    values: {
      "e_cope_sales.rate": { value: "$9k/mo", by: "m_ben", at: "2026-03-14T10:00:00.000Z", status: "live" },
      "e_cope_sales.hours": { value: "20", by: "m_ben", at: "2026-03-14T10:00:00.000Z", status: "live" },
    },
    ledger: [],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_DIGEST", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BILLING", "BASE"]) delete process.env[k];
const realFetch = globalThis.fetch;
globalThis.fetch = (async () => new Response("ok", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
/** Every name, website and person of the seed found in `out`: none is the pass. */
const IDENTITY = [...Object.values(CO).flatMap((c) => [c.name, c.name.split(" ")[0], c.site, c.site.split(".")[0]]), ...PEOPLE, ...PEOPLE.map((p) => p.split(" ")[1]), "gwen@", "$8k", "$9k", "$10k", "bramblewick.example/jobs"];
const leaks = (out: unknown) => {
  const text = (typeof out === "string" ? out : JSON.stringify(out)).toLowerCase();
  return IDENTITY.filter((x) => text.includes(x.toLowerCase()));
};
/** Copy rules for member-facing words: no em dash, no "AI" word of the app's own, no "we". */
const copyBad = (s: string) => /—|\bwe\b|\bAI\b|tokens?\b/i.test(s.replace(/AI GTM/g, ""));

async function inProcess() {
  const T = await import("../lib/table");
  const P = await import("../lib/preview");
  const R = await import("../lib/publicRates");
  const V = await import("../lib/provenance");
  const SW = await import("../app/s/shareWords");
  const PC = await import("../lib/peersCore");
  const pub = T.tableInternals.pubId;

  /* ---------- 1. the landing preview, described ---------- */
  console.log("1. The landing preview");
  for (const fn of ["Sales", "Marketing", "Finance"]) {
    const a = await P.describedPreview(fn);
    check(`${fn}: no company name, website, person, posting or rate in the answer`, leaks(a).length === 0, leaks(a));
    const keys = new Set(a.rows.flatMap((r) => Object.keys(r)));
    const allowed = new Set(["key", "kind", "industry", "employees", "revenue", "region", "hired", "openRoles", "when"]);
    check(`${fn}: each row carries only free facts (no name, domain, logo, title or seed)`, [...keys].every((k) => allowed.has(k)), [...keys]);
    check(`${fn}: the counts are the full preview's`, a.counts.all === (await P.preview({ fn })).counts.all);
  }
  const sales = await P.describedPreview("Sales");
  check("Sales: the open role and both seats are described, open role first", sales.rows.length === 3 && sales.rows[0].kind === "open" && sales.rows[0].openRoles === 1, sales.rows);
  check("a row says where, how big and what it hired, by its free facts", sales.rows.some((r) => r.region === "Texas" && r.employees === "51–200" && r.hired.includes("Sales") && r.hired.includes("Marketing")), sales.rows);
  const again = await P.describedPreview("Marketing");
  check("a row's key is made per answer, so two answers can't be matched up", !sales.rows.some((r) => again.rows.some((x) => x.key === r.key)));
  check("every function a visitor can pick is in the answer", sales.functions.length === P.PREVIEW_FUNCTIONS.length && !sales.functions.includes("Other"));
  let refused = false;
  try {
    await P.describedPreview("Bogus");
  } catch (e) {
    refused = e instanceof P.PreviewError;
  }
  check("a function not on the list is refused", refused);

  // The section as the server draws it: every function a button, nothing asked yet, no company.
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: LandingPreview, describedHead, describedWhat } = await import("../app/landing/skin/LandingPreview");
  const html = renderToStaticMarkup(React.createElement(LandingPreview, { onJoin: () => {} }));
  const F = await import("../lib/tableFields");
  const fns = F.FUNCTIONS.filter((f) => f !== "Other");
  check("the section shows every function as a button (never a sample)", fns.every((f) => html.includes(`>${f.replace("&", "&amp;")}</button>`)), fns.filter((f) => !html.includes(`>${f}</button>`)));
  check("the section's heading and the join button's words", html.includes("Who hires a fractional in your function?") && html.includes("Find your way in"));
  check("the first draw holds no company rows (they load once the section nears the screen)", !html.includes("data-pv-row") && leaks(html).length === 0);
  check("a described row reads by its facts", describedHead({ industry: "SaaS", region: "Texas" }) === "A SaaS company in Texas" && describedHead({ industry: "Edtech", region: null }) === "An Edtech company");
  check("an open row says when it was posted, a seat when it started", /^Hiring a fractional sales leader · Posted/.test(describedWhat({ kind: "open", when: ago(3).slice(0, 10) }, "Sales")) && describedWhat({ kind: "hired", when: "2025-03" }, "Marketing") === "Fractional CMO seat since Mar 2025");
  const landing = readFileSync("app/landing/skin/SkinLanding.tsx", "utf8");
  check("the landing page draws the preview from its own file", landing.includes('import LandingPreview from "./LandingPreview";') && landing.includes("<LandingPreview onJoin={toJoin} cta={cta} />"));
  check("the owner's lines stay on the landing page", ["The fractional world. Connected.", "Real rates, shared."].every((l) => landing.includes(l)));
  const pvSrc = readFileSync("app/landing/skin/LandingPreview.tsx", "utf8");
  check("the preview asks the server only once near the screen (IntersectionObserver)", pvSrc.includes("IntersectionObserver") && pvSrc.includes("/api/preview"));

  /* ---------- 2. a shared company card ---------- */
  console.log("2. A shared company card");
  const s1 = await T.shareCompany("tok-ana-grow", pub(CO.cope.id));
  check("the link is /s/<22 random characters> with the sharer's invite code", /^\/s\/[A-Za-z0-9_-]{22}\?ref=[A-Za-z0-9_-]{8}$/.test(s1.path) && s1.path.endsWith(`ref=${T.inviteCode("m_ana")}`), s1.path);
  check("the token names nobody: not the member's id, the company's id or its public id", ![ "m_ana", CO.cope.id, pub(CO.cope.id)].some((x) => s1.token.includes(x)));
  const s1b = await T.shareCompany("tok-ana-grow", pub(CO.cope.id));
  check("sharing the same company again gives the same link", s1b.token === s1.token);
  const s2 = await T.shareCompany("tok-ben-grow", pub(CO.cope.id));
  check("another member's share is another token", s2.token !== s1.token);
  const card = await T.sharePage(s1.token);
  check("the card works signed out and names the sharer by first name", card.status === "ok" && card.inviter === "Ana" && card.ref === T.inviteCode("m_ana"), card);
  check("the card describes the company: industry, size, revenue, region, what it hired, open roles", !!card.company && card.company.industry === "Freight & Trucking" && card.company.employees === "201–500" && card.company.region === "Oklahoma" && card.company.hired.includes("Sales") && card.company.openRoles === 0, card.company);
  check("the card never names the company, a person, a rate or the sharer's other facts", leaks(card).length === 0 && !JSON.stringify(card).includes("Sharewell"), leaks(card));
  const cardKeys = Object.keys(card.company ?? {});
  check("the card carries only free facts", cardKeys.every((k) => ["industry", "employees", "revenue", "region", "hired", "openRoles", "openFns"].includes(k)), cardKeys);
  const openCard = await T.sharePage((await T.shareCompany("tok-ana-grow", pub(CO.bram.id))).token);
  check("an open role is counted, its title and posting are not shown", openCard.company?.openRoles === 1 && openCard.company.openFns.includes("Sales") && leaks(openCard).length === 0, openCard);
  check("a token that is not one, or unknown, reads gone", (await T.sharePage("nope")).status === "gone" && (await T.sharePage("A".repeat(22))).status === "gone" && (await T.sharePage("../../etc")).status === "gone");
  let signedOut = "";
  try {
    await T.shareCompany(null, pub(CO.cope.id));
  } catch (e) {
    signedOut = (e as Error).message;
  }
  check("signed out can't share", /signed out/.test(signedOut), signedOut);
  // The day's limit: Cat shares SHARE_DAILY companies (some twice), the next new one is refused with the reason.
  const ids = Object.values(CO).map((c) => c.id);
  const st = await T.loadState();
  for (let k = 0; k < T.SHARE_DAILY; k++) (st.shares ??= {})[`x${String(k).padStart(21, "0")}`] = { by: "m_cat", companyId: `c_gone${k}`, at: new Date().toISOString() };
  let capped = "";
  try {
    await T.shareCompany("tok-cat-grow", pub(ids[0]));
  } catch (e) {
    capped = (e as Error).message;
  }
  check(`past ${T.SHARE_DAILY} new links a day the member is told when more open`, capped === `You've shared ${T.SHARE_DAILY} companies today, and you can share more tomorrow.`, capped);
  check("the shared card's words are the free facts", SW.shareHead({ industry: "Logistics", region: "Oklahoma" }) === "A Logistics company in Oklahoma" && SW.shareFacts(card.company!).join(" | ") === "201–500 people | Revenue $20M–$50M | Hired fractional Sales | No open roles now", SW.shareFacts(card.company!));
  const robots = readFileSync("app/robots.ts", "utf8");
  check("shared links stay out of search (robots.txt and the page's noindex)", robots.includes('"/s/"') && readFileSync("app/s/[token]/page.tsx", "utf8").includes("index: false"));
  check("the company page has the one-tap share, as Copy link in its More menu", /useShareCompany\(id\)/.test(readFileSync("app/post/ui3/Company.tsx", "utf8")) && /label: "Copy link"[^\n]*shareLink\.share\(\)/.test(readFileSync("app/post/ui3/Company.tsx", "utf8")));

  /* ---------- 3. public rate pages ---------- */
  console.log("3. Public rate pages");
  const stat = (n: number, median?: number, p25?: number, p75?: number) => ({ n, min: 20, ...(median !== undefined ? { median, p25, p75 } : {}) });
  const row = (fn: string, m: ReturnType<typeof stat>, h = stat(0)) => ({ function: fn, revenue: "All", indexed: false, monthly: m, hourly: h });
  const bench = {
    minN: 5,
    total: 100,
    rows: [row("Sales", stat(20, 7600, 5200, 10300), stat(20, 196)), row("Marketing", stat(19, 8000, 6000, 11000)), row("Finance", stat(4, 9000)), row("Other", stat(40, 5000, 4000, 6000))],
  };
  const pr = T.publicRatesFrom(bench as never, "2026-12-06T00:00:00.000Z");
  check("only a function at the floor or above has a figure (19 contributors: none)", pr.map((b) => b.function).join() === "Sales", pr.map((b) => [b.function, b.n]));
  check("the floor is the public one (20)", T.PUBLIC_BENCH_MIN === 20 && pr.every((b) => b.n >= T.PUBLIC_BENCH_MIN));
  check("the numbers are the server's, rounded as the landing rounds them", pr[0].median === 7500 && pr[0].p25 === 5000 && pr[0].p75 === 10500 && pr[0].hourly?.median === 195, pr[0]);
  check("the page's lines say only those numbers", R.rateLines(pr[0]).join(" ") === "Half charge $7,500 a month or more. The middle half charge $5,000 to $10,500 a month. By the hour, half charge $195 or more. Based on 20 fractionals, December 2026.", R.rateLines(pr[0]));
  const live = await T.publicRates();
  check("on the seed (one rate per function) no function reaches the floor, so no page", live.length === 0, live);
  check("each function's address and back", R.RATE_PAGE_FUNCTIONS.every((f) => R.fnOfSlug(R.rateSlug(f)) === f) && R.rateSlug("Customer Success") === "customer-success" && R.rateSlug("AI GTM") === "ai-gtm" && R.fnOfSlug("other") === null);
  check("the heading names the seat", R.rateTitle("Marketing") === "What a fractional CMO charges" && R.rateTitle("Sales") === "What a fractional sales leader charges");
  const shell = readFileSync("app/rates/RatesShell.tsx", "utf8");
  check("the owner's line and the join button on the rate pages", shell.includes('"Real rates, shared."') && shell.includes('"Find your way in"'));
  check("/rates is a public page for the sitemap, and the sitemap adds each function's page", (await import("../lib/site")).PUBLIC_PAGES.includes("/rates" as never) && readFileSync("app/sitemap.ts", "utf8").includes("publicRates()"));
  check("the rate pages' words follow the copy rules", ![...R.rateLines(pr[0]), R.floorLine(20), R.rateDescription(pr[0])].some(copyBad));

  /* ---------- 4. source and age ---------- */
  console.log("4. Source and age");
  const vw = await T.buildView("tok-cat-grow");
  const cope = vw.companies.find((c) => c.id === pub(CO.cope.id))!;
  const eng = cope.engagements.find((e) => e.cells.rate?.s === "locked" || e.cells.hours?.s === "locked");
  const rate = eng?.cells.rate;
  const hours = eng?.cells.hours;
  check("a fellow fractional's rate says only the year on its lock", rate?.s === "locked" && rate.mon === "2026" && V.lockSource(rate) === "From a fellow fractional, 2026", rate);
  check("a fellow fractional's other fact says the month", hours?.s !== "locked" || (hours.mon === "2026-03" && V.lockSource(hours) === "From a fellow fractional, Mar 2026"), hours);
  check("the lock's words name the kind of source, never who", V.lockSource({ from: "posting", mon: "2026-11" }) === "From the job posting, Nov 2026" && V.lockSource({ from: "records" }) === "From Merlin's own research" && V.lockSource({}) === "From a fellow fractional. Date not on file");
  check("the record carries when Merlin last checked it", cope.checkedAt === "2026-03-14T10:00:00.000Z", cope.checkedAt);
  check("Checked N days ago, and past 90 days the month", V.checkedWords(ago(0)) === "Checked today" && V.checkedWords(ago(1)) === "Checked yesterday" && V.checkedWords(ago(12)) === "Checked 12 days ago" && V.checkedWords("2026-03-14T10:00:00.000Z", Date.parse("2026-12-06T00:00:00Z")) === "Not checked since Mar 2026" && V.checkedWords(null) === null);
  const ui = readFileSync("app/post/ui.tsx", "utf8");
  check("every lock on a fact says its source and month (tooltip, name and under the lock)", ui.includes("lockSource(cell)") && ui.includes("data-lock-src"));
  check("the company page says when it was checked", readFileSync("app/post/ui3/company/Cards.tsx", "utf8").includes("checkedWords(i.c.checkedAt)"));
  check("Not for me offers a reason for every referral card", ["app/post/Peers.tsx", "app/post/HomePeers.tsx", "app/post/fractionals/FractionalsPage.tsx", "app/post/messages/cards.tsx", "app/post/ui3/work/community/ReferralsView.tsx"].every((f) => readFileSync(f, "utf8").includes("<NotForMe ")));
  check("the reasons are one tap each and follow the copy rules", PC.DECLINE_WHYS.length === 5 && PC.DECLINE_WHYS.every((w) => PC.DECLINE_WORDS[w] && !copyBad(PC.DECLINE_WORDS[w])));
}

/** The same privacy over HTTP, signed out, against the server test-all.sh started (its seed may be the private one: only shapes are checked, nothing printed). */
async function overHttp() {
  console.log("Over HTTP, signed out");
  const get = (p: string, init?: RequestInit) => realFetch(`${HTTP_BASE}${p}`, { redirect: "manual", ...init });
  const allowed = new Set(["key", "kind", "industry", "employees", "revenue", "region", "hired", "openRoles", "when"]);
  const F = await import("../lib/tableFields");
  const fns = F.FUNCTIONS.filter((f) => f !== "Other");
  let bad: string[] = [];
  for (const fn of fns) {
    const r = await get(`/api/preview?fn=${encodeURIComponent(fn)}`);
    if (r.status !== 200) {
      bad.push(`${fn}: ${r.status}`);
      continue;
    }
    const a = (await r.json()) as { rows: Record<string, unknown>[] };
    // A company's revenue band ("$10M to $50M") is a free fact; every other field must hold no address, link or amount.
    const text = JSON.stringify(a.rows.map(({ revenue: _r, ...x }) => x));
    if (a.rows.some((x) => Object.keys(x).some((k) => !allowed.has(k)))) bad.push(`${fn}: a field that is not a free fact`);
    if (/@|https?:|www\.|\$\d/.test(text)) bad.push(`${fn}: an address, link or amount`);
  }
  check("GET /api/preview for every function: free facts only, no address, link or amount", bad.length === 0, bad);
  check("GET /api/preview with a function not on the list is 400", (await get("/api/preview?fn=Bogus")).status === 400);
  check("POST /api/share signed out is 401", (await get("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ company: "c_x" }) })).status === 401);
  const gone = await get(`/s/${"A".repeat(22)}`);
  const goneHtml = await gone.text();
  check("/s/<unknown token> answers 404 and reads that the link ended, not in search", gone.status === 404 && goneHtml.includes("This link has ended") && /noindex/.test(goneHtml));
  const idx = await get("/rates");
  const idxHtml = await idx.text();
  check("/rates is served with its heading and the join button", idx.status === 200 && idxHtml.includes("Fractional rates by function") && idxHtml.includes("Find your way in"));
  const listed = [...idxHtml.matchAll(/href="(\/rates\/[a-z0-9-]+)"/g)].map((m) => m[1]);
  bad = [];
  for (const p of listed) {
    const h = await (await get(p)).text();
    if (!h.includes("Real rates, shared.") || !/Based on [\d,]+ fractionals/.test(h)) bad.push(p);
    const n = Number(/Based on ([\d,]+) fractionals/.exec(h)?.[1]?.replace(/,/g, "") ?? 0);
    if (n < 20) bad.push(`${p}: ${n} below the floor`);
  }
  check("each listed function's page has its figure at or above the floor, and the owner's line", bad.length === 0, bad);
  const R = await import("../lib/publicRates");
  const hidden = R.RATE_PAGE_FUNCTIONS.map(R.ratePath).filter((p) => !listed.includes(p));
  bad = [];
  for (const p of hidden) if ((await get(p)).status !== 404) bad.push(p);
  check("a function below the floor has no page (404)", bad.length === 0, bad);
  const sm = await (await get("/sitemap.xml")).text();
  check("the sitemap lists /rates and every function page that shows, and no other", sm.includes("/rates</loc>") && listed.every((p) => sm.includes(`${p}</loc>`)) && hidden.every((p) => !sm.includes(`${p}</loc>`)));
  check("robots.txt keeps shared links out of search", (await (await get("/robots.txt")).text()).includes("Disallow: /s/"));
}

async function main() {
  await inProcess();
  if (HTTP_BASE) await overHttp();
  console.log(`\n${passes} passed, ${failures} failed`);
  rmSync(dir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
