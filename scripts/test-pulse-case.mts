/**
 * The new Evidence Bank, part 1 (RN_PULSE_CASE): case studies from the member's own Revenue Nomad profile page, the new case
 * study page, and a link for each buyer. Every person, company, number and sentence here is made up.
 *
 *   npx tsx scripts/test-pulse-case.mts      (PULSE_CASE_PORT=5894 by default; the served part needs `next build`)
 *   PULSE_CASE_HTTP=0                         the in-process part alone
 *   SHOTS_DIR=<dir>                           keeps a picture of each screen at 390 and 1280
 *
 *   1  Reading the page, pure: jobs and reviews by name only; a reviewer's address never comes out; a page that changed, a
 *      cut one, a hostile one and another person's card give nothing or only what is the member's.
 *   2  The rules that turn words into a result, a headline and a quote: what they read, and what they refuse.
 *   3  Off: no new field, no new operation, a link made while on still opens as it was sent, a case made while on says nothing new.
 *   4  Reading in process, against a local mock: only with the tap, only the sign-in email's own profile, ready and drafted,
 *      twice, a removed one, a client they wrote themselves, a new review, no answer.
 *   5  A buyer's link: its address, what counts, what never counts, time per part, Talk to, turned off, closed.
 *   6  Leaks: a reviewer's address, the member's address, admin's export, the log.
 *   7  Served: the same over HTTP and in Chromium, off and on.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { AI_NAMES, AI_WORD, EM_DASH } from "./copyRules.mts";
import { stopServer, untilUp } from "./testServer.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DAY = 86_400_000;
/** The clock of the in-process part: links are read hours later and must stay on one UTC day. */
const t0 = new Date().getUTCHours() >= 18 ? Date.now() - 8 * 3_600_000 : Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
let passes = 0;
let failures = 0;
const logged: string[] = [];
const say = console.log.bind(console);
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => (logged.push(a.map(String).join(" ")), say(...a));
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  say(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail !== undefined ? `\n     ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 900)}` : ""}`);
};
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const KEY = "0123456789abcdef".repeat(4); // made up

/* ---------- a made-up profile page, shaped as such pages are ---------- */

const SECRET_MAIL = "renee.private@larkfield.example";
const job = (id: string, company: string, more: Record<string, unknown>) => ({
  id: `eng-${id}`,
  is_company_anonymous: false,
  company_name: company,
  company_website: `https://${company.toLowerCase().replace(/\W+/g, "")}.example`,
  role_held: "Fractional VP Sales",
  role_title: null,
  industry_label: "SaaS",
  company_revenue_bucket: "1m_5m",
  start_date: "2025-03-01",
  end_date: "2025-12-31",
  is_currently_active: false,
  context: "Two founders sold every deal, with no written process. Nobody could say which deals would close.",
  actions_taken: "Wrote the sales process and set a weekly forecast. Hired the first two account executives.",
  outcomes: "",
  tag_labels: ["Sales process design"],
  verification_request: null,
  ...more,
});
const review = (id: string, name: string, title: string, words: string, more: Record<string, unknown> = {}) => ({
  review_request_id: id,
  reviewer_name: name,
  reviewer_title: title,
  reviewer_company: "x",
  reviewer_email: SECRET_MAIL,
  would_hire_again: true,
  overall_rating: 5,
  written_note: words,
  note_expertise: null,
  submitted_at: "$D2026-09-08T10:00:00.000Z",
  ...more,
});
const vr = (id: string) => ({ id, company_website: "https://alderbrook.example", completed_at: "2026-09-08", requester_email: SECRET_MAIL });
const QUOTE = "Vera moved us forward every week and built a team and a process that grow our business.";
const JOBS = () => [
  job("alder", "Alderbrook Labs", { outcomes: "Generated the first 20 inbound leads. Doubled the client base in 9 months. The goal is 40% growth next year.", verification_request: vr("rq-1") }),
  job("birch", "Birchwell Software", { start_date: "2024-07-01", end_date: "2025-01-31", outcomes: "Bookings rose 51% a month.", verification_request: vr("rq-2") }),
  job("copper", "Coppervale Health", { start_date: "2023-01-01", end_date: "2024-03-31", industry_label: "Health Care", outcomes: "Closed deals went from $6.1M to $9.4M." }),
  job("dun", "Dunmere Freight", { start_date: "2022-01-01", end_date: "2022-11-30", outcomes: "New business grew 41%. Call me at 415 555 0134 for the details." }),
  job("kest", "Kestrel Bio", { start_date: "2021-01-01", end_date: "2021-11-30", outcomes: "Win rate went from 22% to 31%.", verification_request: vr("rq-3") }),
  job("juni", "Juniper Field", { is_company_anonymous: true, outcomes: "Revenue doubled." }),
  job("pine", "Pinecrest Labs", { outcomes: "Revenue tripled." }),
];
const REVIEWS = () => [
  review("rq-1", "Renee Oduya", "COO", `We were lost at first, but that changed. ${QUOTE} Write to me at ${SECRET_MAIL}.`),
  review("rq-2", "Marcus Bell", "Founder", "Vera brought a clear process and doubled the pace of our sales team."),
  review("rq-3", "Dana Whitfield", "CEO", "Vera did the work and we parted as friends in the end.", { would_hire_again: false, overall_rating: 2 }),
];
/** The page: rows joined, with one long text in a row of its own (by its length in bytes) and a job that points into another row. */
function pageHtml(o: { jobs?: unknown[]; reviews?: unknown[]; other?: boolean; long?: string } = {}): string {
  const long = o.long ?? "Wrote the sales process and set a weekly forecast. Hired the first two account executives, and the team calls Monday's review “café time”.";
  const jobs = (o.jobs ?? JOBS()) as Record<string, unknown>[];
  if (jobs[0]?.actions_taken) jobs[0].actions_taken = "$1a";
  const rows = [
    `2:["$","div",null,{"children":"Hello"}]\n`,
    `1a:T${Buffer.byteLength(long, "utf8").toString(16)},${long}`,
    `1f:["$","$L20",null,{"operator":{"first":"Vera"},"engagements":${JSON.stringify(jobs)},"reviews":"$2b"}]\n`,
    `2b:${JSON.stringify(o.reviews ?? REVIEWS())}\n`,
    // Another person's card on the same page, with the same client among their jobs.
    ...(o.other === false ? [] : [`30:${JSON.stringify({ engagements: [job("zz", "Millbrook AI", { outcomes: "Revenue doubled." }), job("zy", "Norwood Dental", {})], reviews: [review("rq-1", "Someone Else", "CTO", "Another person did this work very well for our team.")] })}\n`]),
  ];
  const text = rows.join("");
  const cut = Math.floor(text.length / 3);
  const push = (t: string) => `<script>self.__next_f.push([1,${JSON.stringify(t).replace(/</g, "\\u003c")}])</script>`;
  return `<!DOCTYPE html><html><head><title>Vera Tran</title></head><body><h1>Vera Tran</h1><script>self.__next_f=[]</script><script>self.__next_f.push([0])</script>${push(text.slice(0, cut))}${push(text.slice(cut, 2 * cut))}${push(text.slice(2 * cut))}</body></html>`;
}

/* ---------- the mock of Revenue Nomad, on this machine ---------- */

const PROFILE = "https://revenuenomad.com/operators/vera-tran-made-up";
const known = (url: string | null, jobs = JOBS().filter((j) => j.company_name !== "Pinecrest Labs")) => ({
  found: true,
  profile: { role_category: "sales", headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: null, profile_url: url },
  engagements: jobs.map((j) => ({ company: j.is_company_anonymous ? null : j.company_name, role: j.role_held, start_date: j.start_date, end_date: j.end_date, is_current: false })),
  review_summary: null,
});
let page: { status: number; body: string; robots?: string } = { status: 200, body: pageHtml() };
const hits: { path: string; key: string }[] = [];
const mock = createServer((req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  hits.push({ path: u.pathname, key: String(req.headers["x-api-key"] ?? "") });
  if (u.pathname === "/robots.txt") return void res.writeHead(200, { "content-type": "text/plain" }).end(page.robots ?? "User-agent: *\nAllow: /\n");
  if (u.pathname === "/api/v1/integrations/operators/lookup") {
    const email = (u.searchParams.get("email") ?? "").toLowerCase();
    const got = email.startsWith("vera") || email.startsWith("wes") ? known(PROFILE) : email.startsWith("evil") ? known("https://revenuenomad.com.evil.example/x") : null;
    return void res.writeHead(got ? 200 : 404, { "content-type": "application/json" }).end(JSON.stringify(got ?? { message: "not found" }));
  }
  if (u.pathname.startsWith("/operators/")) return void res.writeHead(page.status, { "content-type": "text/html; charset=utf-8" }).end(page.body);
  res.writeHead(404).end();
});
await new Promise<void>((r) => mock.listen(0, "127.0.0.1", () => r()));
const MOCK = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;

/* ---------- a made-up Merlin ---------- */

const IDS = ["vera", "wes", "evil", "none", "mine", "free"] as const;
const tok = (id: string) => `tok-mem_${id}-pulsecase-0001`;
const NAMES: Record<string, string> = { vera: "Vera Tran", wes: "Wes Hollow", evil: "Evan Ill", none: "Nia None", mine: "Mina Old", free: "Frankie Free" };
const own = (more: Record<string, unknown> = {}) => ({
  id: "ev_own_case",
  status: "ready",
  companyId: null,
  clientNamed: false,
  clientName: "Harborline Data",
  clientSite: "harborline.example",
  clientLabel: "A software company, $5M to $20M",
  title: "A forecast that holds",
  role: "Fractional VP Sales",
  fn: "Sales",
  start: "2025-02",
  end: "2025-12",
  hours: "",
  size: "",
  revenue: "$5M–$20M",
  motion: "",
  industry: "SaaS",
  soldTo: "",
  problems: [],
  workType: ["Forecast methodology"],
  outcomes: [{ k: "Win rate", before: "22%", after: "31%" }],
  workedWith: [],
  answers: { problem: "Four reps sold four ways at Harborline Data.", did: "Set one sales process and a weekly forecast.", numbers: "Win rate went from 22% to 31%." },
  took: "6 months",
  quote: null,
  text: "",
  textBy: "template",
  showOnCard: false,
  usedIn: [],
  createdAt: iso(-10 * DAY),
  updatedAt: iso(-10 * DAY),
  ...more,
});
function writeData(dir: string) {
  const members = IDS.map((id) => ({ id: `mem_${id}`, name: NAMES[id], email: `${id}.pulse@example.com`, title: id === "vera" ? "Fractional VP Sales" : "Fractional CRO", token: tok(id) }));
  const trial = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(9 * DAY) };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [{ id: "c_alder", fields: { name: "Alderbrook Labs", website: "alderbrook.example", hq: "Denver, CO", industry: "SaaS" } }], engagements: [], contacts: [] }));
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      values: {},
      unlocks: {},
      seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
      profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", title: m.title, onboarded: true }])),
      billing: { members: { ...Object.fromEntries(members.map((m) => [m.id, trial])), mem_free: { trialStartedAt: iso(-30 * DAY), trialEndsAt: iso(-9 * DAY) } }, events: [], payments: [], ended: [] },
      evidence: { mem_vera: [own()], mem_wes: [own({ id: "ev_wes_own", clientName: "Alderbrook Labs", clientSite: "", answers: { problem: "My own words on the problem.", did: "My own words on the work.", numbers: "Win rate went from 22% to 31%." } })] },
      // Found by an address other than the one they sign in with, before that rule: never read.
      rnlink: { mem_mine: { at: iso(-DAY), found: true, mine: true, imported: { at: iso(-2 * DAY), seats: 1, facts: 1 }, data: { fnRaw: null, headline: null, industries: [], rate: null, availability: null, reputation: null, profileUrl: PROFILE, engagements: [] } } },
    }),
  );
}
const ENV = {
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_pulsecase",
  STRIPE_WEBHOOK_SECRET: "whsec_test_pulsecase",
  STRIPE_PRICE_MONTH: "price_month_pulsecase",
  STRIPE_PRICE_YEAR: "price_year_pulsecase",
  RN_STARTER_CREDITS: "25",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_PLATFORM: "1",
  REVENUE_NOMAD_API_KEY: KEY,
  RN_PLATFORM_BASE: MOCK,
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-pulsecase-"));
writeData(dir);
Object.assign(process.env, ENV, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "test-id-secret-pulsecase", RN_PUBLIC_URL: "https://post.example.com" });
for (const k of ["RN_PULSE_CASE", "RN_PULSE_WINS", "RN_PULSE", "RN_PULSE_AUTO", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_INTEL_SEED_KEY", "ANTHROPIC_API_KEY", "RN_ABOUT_TEST_PORT"]) delete process.env[k];
const realFetch: typeof fetch = globalThis.fetch.bind(globalThis);
const strays: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = String(input instanceof Request ? input.url : input);
  if (u.startsWith(`${MOCK}/`)) return realFetch(input, init);
  strays.push(u.split("?")[0]);
  throw new Error("no outside calls in this test");
}) as typeof fetch;
const refused = async (p: Promise<unknown>): Promise<{ message: string; status: number } | null> => p.then(() => null, (e: { message: string; status?: number }) => ({ message: e.message, status: e.status ?? 0 }));
const WEB = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

async function inProcess() {
  const P = await import("../lib/rnlink/page");
  const Q = await import("../lib/rnlink/stories");
  const M = await import("../lib/rnlink/model");

  say("\n1. Reading the page");
  const got = P.readRnPage(pageHtml());
  const all = JSON.stringify(got);
  check("both lists on the page are read, the member's and the other person's card", got.length === 2, got.length);
  const v = got.find((b) => b.jobs.some((j) => j.company === "Alderbrook Labs"))!;
  check("the jobs, without the client the profile hides", v.jobs.length === 6 && !all.includes("Juniper"), v.jobs.map((j) => j.company));
  check("a long text in a row of its own, whole, accents and quotes as written", v.jobs[0].did.endsWith("“café time”."), v.jobs[0].did);
  check("a review joined by its request, with its day and whether they would hire again", v.reviews[0].request === "rq-1" && v.reviews[0].on === "2026-09-08" && v.reviews[0].again === true, v.reviews[0]);
  check("only the fields named here come out", JSON.stringify(Object.keys(v.reviews[0]).sort()) === JSON.stringify(["again", "name", "on", "request", "stars", "title", "words"]) && !all.includes("reviewer_") && !all.includes("requester"));
  const mailName = P.readRnPage(pageHtml({ reviews: [review("rq-1", SECRET_MAIL, "COO", QUOTE), review("rq-2", "Marcus Bell", `Founder ${SECRET_MAIL}`, QUOTE)] })).flatMap((b) => b.reviews.filter((r) => r.request !== "rq-1" || r.name !== "Someone Else"));
  check("an address where a name or title should be: that review, or that title, is left out", mailName.length === 1 && mailName[0].title === "", mailName);
  check("a job that no longer says whether its client is hidden is not read", P.readRnPage(pageHtml({ other: false, jobs: JOBS().map((j) => ({ ...j, is_company_anonymous: undefined })) })).length === 0);
  const readable = (x: Record<string, unknown>) => P.readRnPage(pageHtml({ other: false, reviews: [{ ...review("rq-1", "Renee Oduya", "COO", QUOTE), ...x }] })).flatMap((b) => b.reviews).length;
  check("a review taken down, or not up yet, is not read", readable({}) === 1 && readable({ removed: true }) === 0 && readable({ published_at: null }) === 0 && readable({ published_at: "2026-11-02" }) === 1);
  check("renamed fields: nothing found, never a wrong case", P.readRnPage(pageHtml({ other: false }).replace(/engagements/g, "jobs2")).length === 0);
  const whole = pageHtml();
  check("a page cut at any point never throws, and gives only whole jobs", Array.from({ length: 60 }, (_, i) => P.readRnPage(whole.slice(0, Math.floor((whole.length * i) / 60)))).every((b) => b.every((x) => x.jobs.every((j) => !!j.id && !!j.company))));
  for (const [name, html] of [
    ["nothing at all", ""],
    ["a page of brackets", `<script>self.__next_f.push([1,${JSON.stringify(`1:${"[".repeat(50_000)}\n`)}])</script>`],
    ["rows that point at each other", `<script>self.__next_f.push([1,${JSON.stringify('1:{"engagements":"$2","reviews":"$1"}\n2:"$3"\n3:"$2"\n')}])</script>`],
    ["a length that is a lie", `<script>self.__next_f.push([1,${JSON.stringify("1:Tfffffff,short")}])</script>`],
    ["a piece that never closes", '<script>self.__next_f.push([1,"' + "a".repeat(200_000)],
    ["names that reach into an object's own parts", `<script>self.__next_f.push([1,${JSON.stringify('1:{"__proto__":{"engagements":[]},"constructor":1}\n2:{"engagements":"$1:constructor:prototype","reviews":[]}\n')}])</script>`],
  ] as const) {
    // Its own processor time, not the clock: the suite beside this one can't slow it.
    const t = process.cpuUsage();
    let r: unknown = "threw";
    try {
      r = P.readRnPage(html);
    } catch {}
    check(`${name}: nothing found, and quickly`, Array.isArray(r) && r.length === 0 && process.cpuUsage(t).user < 1_500_000, r);
  }

  say("\n2. The rules");
  const knownJobs = M.readLookup(known(PROFILE))!.engagements;
  const st = Q.storiesOf(got, knownJobs, "Vera");
  check("only jobs Revenue Nomad also gave for the sign-in email, in the page's order", st.map((x) => x.job.company).join() === "Alderbrook Labs,Birchwell Software,Coppervale Health,Dunmere Freight,Kestrel Bio", st.map((x) => x.job.company));
  check("another person's page: nothing", Q.storiesOf(got, [{ company: "Larkfield Energy", role: null, start: "2025-03", end: null, current: true, anon: false }] as never, "Vera").length === 0);
  check("the same client at another time is not the same job", Q.storiesOf(got, [{ company: "Alderbrook Labs", role: null, start: "2019-01", end: null, current: true, anon: false }] as never, "Vera").length === 0);
  const [a, b, c0, d, k] = st;
  check("Alderbrook's headline", a.title === "Alderbrook Labs doubled its client base and got its first 20 inbound leads.", a.title);
  check("its numbers, and nothing from the sentence about a goal", JSON.stringify(a.told.big.map((x) => [x.n, x.k])) === JSON.stringify([["20", "first inbound leads"], ["2×", "client base"]]) && !JSON.stringify(a.told).includes("40"), a.told);
  check("its quote is one whole sentence, as written", a.review?.text === QUOTE && a.review.by === "Renee Oduya" && a.review.again, a.review);
  check("Birchwell keeps how often: 51% a month", b.title === "At Birchwell Software, bookings rose 51% a month.", b.title);
  check("Coppervale: before and after, no review", c0.title === "At Coppervale Health, closed deals went from $6.1M to $9.4M." && !c0.review && !c0.reviewed && c0.told.pairs.length === 1, c0.told);
  check("a sentence with a phone number is left out", !JSON.stringify([d.numbers, d.title, d.told]).includes("0134") && d.numbers === "New business grew 41%.", d.numbers);
  check("a review from a client who would not hire again is never quoted", k.reviewed && k.review === null);
  const read = (t: string) => Q.readResults(t);
  for (const t of ["The goal is to go from 10 to 50 clients.", "Did not go from 10 to 20.", "We were on track for 40% growth.", "Worked there from 2019 to 2021.", "Led the first 90 days.", "Nearly doubled the pipeline.", "Doubled down on outbound.", "We went from 3 to 10.", "Cut onboarding from 3 weeks to 2 days.", "Took it from $2M to 40%.", "Expected revenue to rise 30%.", "Closed the first 30 days early."]) check(`no result read from: ${t}`, read(t).heads.length === 0 && !read(t).pairs.length && !read(t).big.length, read(t));
  check("a time keeps its unit on both sides", JSON.stringify(read("Sales cycle dropped from 74 days to 51 days.").pairs) === JSON.stringify([{ k: "Sales cycle", before: "74 days", after: "51 days" }]) && read("Ramp time fell from 6 to 3 months.").pairs[0].before === "6 months");
  const R1 = (w: string, more = {}) => ({ request: "r", name: "Renee Oduya", title: "COO", on: "", again: true, stars: 5, words: [w], ...more });
  for (const w of ["Vera is great but the first month was hard for our team.", "Vera never missed a forecast call with the team.", `Ask me about Vera at ${SECRET_MAIL} any time you like.`, "Great.", "vera grew our sales team with no capital letter here."]) check(`never quoted: ${w.slice(0, 40)}`, Q.quoteOf(R1(w), "Vera") === "", Q.quoteOf(R1(w), "Vera"));
  check("no words: no quote", Q.quoteOf(R1(""), "Vera") === "");

  const { reaches } = await import("../lib/rnlink/page");
  for (const x of ["Call +1 (415) 555-0134 any time", "415 - 555 - 0134", "4155550134", "linkedin.com/in/renee", "See larkfield.example/renee", "larkfield.example", "(larkfield.io)", "LarkField.COM.", "mail renee@larkfield.example", "https://x.example", "sub.larkfield.co.uk"]) check(`a way to reach someone: ${x}`, reaches(x));
  for (const x of ["Pipeline grew 3.5x in 2025", "From $1.2M to $2.4M, 40% up", "e.g. a sales process", "Built it in Node.js and HubSpot", "Went from 12 to 30 meetings, 2024 to 2025", "The team grew. Then it doubled.", "Hired 2 reps in Q3 2025/26", "Fractional VP Sales, U.S. market", "sales/marketing at 9.5/10", "20 clients to 40 clients"]) check(`only words: ${x}`, !reaches(x));

  const T = await import("../lib/table");
  const E = await import("../lib/evidence/store");
  const F = await import("../lib/evidence/fromRn");
  const S = await import("../lib/caseShare/store");
  const Ty = await import("../lib/caseShare/types");
  const flags = await import("../lib/pulse/flags");
  const { NextRequest } = await import("next/server");
  const ER = await import("../app/api/evidence/route");
  const SR = await import("../app/api/case-share/route");
  const CR = await import("../app/api/c/route");
  const PR = await import("../app/api/c/photo/[token]/route");
  const call = async (h: unknown, body: unknown, cookie = "", ua = WEB) => {
    const res = await (h as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest("https://post.example.com/api/x", { method: "POST", headers: { "content-type": "application/json", origin: "https://post.example.com", cookie, "user-agent": ua }, body: JSON.stringify(body) }), undefined);
    return { status: res.status, text: await res.text(), cookies: res.headers.get("set-cookie") ?? "" };
  };
  const V = tok("vera");
  const NOW = t0;

  say("\n3. Off");
  check("the switches: each needs the one before it", (() => {
    process.env.RN_PULSE = "1";
    process.env.RN_PULSE_AUTO = "1";
    const none = !flags.pulseCaseOn() && !flags.pulseWinsOn() && !flags.pulseOn() && !flags.pulseAutoOn();
    delete process.env.RN_PULSE;
    delete process.env.RN_PULSE_AUTO;
    return none;
  })());
  const bankOff = await E.listEvidence(V, { reveal: true }, NOW);
  check("the bank's answer has no new field", !("kit" in bankOff) && !JSON.stringify(bankOff).includes('"rn"'), Object.keys(bankOff));
  const unknown = await call(ER.POST, { op: "nothing-like-this" }, `rn_table=${V}`);
  const rnOff = await call(ER.POST, { op: "readRn" }, `rn_table=${V}`);
  check("readRn answers as an operation that doesn't exist", rnOff.status === unknown.status && rnOff.text === unknown.text, rnOff);
  check("and so does the preview", (await call(SR.POST, { op: "page", caseId: "ev_own_case" }, `rn_table=${V}`)).text === (await call(SR.POST, { op: "nothing-like-this" }, `rn_table=${V}`)).text);
  check("nothing was asked of Revenue Nomad", hits.length === 0 && (await refused(F.readFromRn(V, {}, NOW)))?.message === F.RN_READ_WORDS.off);
  const oldLink = await S.createLink(V, { caseId: "ev_own_case", name: "Marcus Bell", company: "Birchwell Software" }, {}, NOW);
  check("a link is made as today: a 32 character address, no new field", /\/c\/[A-Za-z0-9_-]{32}$/.test(oldLink.url) && !("parts" in oldLink) && !("askedAt" in oldLink), oldLink);
  const oldTok = oldLink.url.split("/c/")[1];
  const pageOff = await S.casePage(oldTok, NOW);
  check("the page's facts are today's", pageOff.status === "ok" && !("kit" in pageOff.case!) && !("photo" in pageOff.from!));
  check("a short address nobody was sent opens nothing, and a link of today has no picture", (await S.casePage("harborline-dana-abcdefghjkmn", NOW)).status === "off" && (await S.pagePhoto(oldTok, NOW)) === null);

  process.env.RN_PULSE_CASE = "1";
  say("\n4. Case studies from Revenue Nomad");
  const list = async (id: string) => (await E.listEvidence(tok(id), { reveal: true }, NOW)) as Awaited<ReturnType<typeof E.listEvidence>>;
  const before = await list("vera");
  check("on: the page learns the profile can be read, and nothing is read by looking", before.kit?.rn.can === true && before.kit.rn.readAt === null && hits.length === 0, before.kit);
  const r1 = await F.readFromRn(V, {}, NOW);
  const bank = await list("vera");
  const of = (n: string) => bank.cases.find((x) => x.client.name === n)!;
  check("one tap: five case studies, and the one they had is as it was", r1.ids.length === 5 && r1.line === null && bank.cases.length === 6 && of("Harborline Data").status === "ready", r1);
  check("asked with the sign-in email's own lookup, then robots.txt, then that one page; the key never goes to the page", hits.map((h) => h.path).join() === `/api/v1/integrations/operators/lookup,/robots.txt,/operators/vera-tran-made-up` && !hits[2].key, hits.map((h) => h.path));
  check("a review and a result: ready", of("Alderbrook Labs").status === "ready" && of("Birchwell Software").status === "ready");
  check("no review, or none to quote: a draft", ["Coppervale Health", "Dunmere Freight", "Kestrel Bio"].every((n) => of(n).status === "draft"), bank.cases.map((x) => [x.client.name, x.status]));
  const al = of("Alderbrook Labs");
  check("Reviewed by Renee Oduya, and the quote word for word", al.rn?.review?.by === "Renee Oduya" && al.rn.review.title === "COO" && al.quote?.text === QUOTE && al.quote.by === "Renee Oduya", al.rn);
  check("the facts from the profile: role, months, industry, revenue as Merlin's own ranges", al.role === "Fractional VP Sales" && al.start === "2025-03" && al.end === "2025-12" && (await T.loadState()).evidence!.mem_vera.find((x) => x.id === al.id)!.clientSite === "alderbrook.example" && al.industry === "SaaS" && al.revenue === "$1M–$5M", [al.role, al.start, al.end, al.industry, al.revenue]);
  check("the client stays hidden in proposals until the member names it", al.client.named === false);
  const r2 = await F.readFromRn(V, {}, NOW + 1000);
  check("read again: nothing twice", r2.ids.length === 0 && r2.line === "Your case studies are up to date." && (await list("vera")).cases.length === 6, r2);
  await E.removeCase(V, of("Dunmere Freight").id);
  await F.readFromRn(V, {}, NOW + 2000);
  check("a case study they removed stays removed", !(await list("vera")).cases.some((x) => x.client.name === "Dunmere Freight"));
  page = { status: 200, body: pageHtml({ jobs: JOBS().map((j) => (j.id === "eng-copper" ? { ...j, verification_request: vr("rq-4"), outcomes: "Everything is different now, 99% of it." } : j)), reviews: [...REVIEWS(), review("rq-4", "Dana Whitfield", "CEO", "Vera gave our sales team a process that new people learn in a week.")] }) };
  const r3 = await F.readFromRn(V, {}, NOW + 3000);
  const cop = (await list("vera")).cases.find((x) => x.client.name === "Coppervale Health")!;
  check("a new review joins the draft; the member's words stay as they were", r3.ids.length === 1 && cop.rn?.review?.by === "Dana Whitfield" && cop.answers.numbers === "Closed deals went from $6.1M to $9.4M." && cop.status === "draft", cop);
  await E.saveCase(V, { id: al.id, quote: { ...al.quote!, text: "Vera grew our business." } });
  check("a quote the member changes is no longer Reviewed by", (await list("vera")).cases.find((x) => x.id === al.id)!.rn!.review === null);
  await E.saveCase(V, { id: al.id, quote: { ...al.quote! } });
  check("put back word for word, it is again", (await list("vera")).cases.find((x) => x.id === al.id)!.rn!.review?.by === "Renee Oduya");
  page = { status: 200, body: pageHtml() };
  process.env.RN_CASES = "1";
  const w = await F.readFromRn(tok("wes"), {}, NOW);
  delete process.env.RN_CASES;
  const named = (await T.loadState()).evidence!.mem_wes;
  check("with the two-page case studies on (RN_CASES), a client the profile shows is named; one they wrote about themselves stays as they set it", named.filter((x) => x.id !== "ev_wes_own").every((x) => x.clientNamed) && !named.find((x) => x.id === "ev_wes_own")!.clientNamed, named.map((x) => [x.clientName, x.clientNamed]));
  const wes = (await list("wes")).cases.filter((x) => x.client.name === "Alderbrook Labs");
  check("a client they wrote about themselves: one case study, their words, the review added", w.ids.length === 5 && wes.length === 1 && wes[0].id === "ev_wes_own" && wes[0].answers.did === "My own words on the work." && wes[0].quote?.text === QUOTE && wes[0].title === "A forecast that holds", wes);
  for (const [name, p2, line] of [
    ["a page that changed", { status: 200, body: "<html><body>New design</body></html>" }, F.RN_READ_WORDS.nothing],
    ["a page that is gone", { status: 404, body: "" }, F.RN_READ_WORDS.nothing],
    ["Revenue Nomad down", { status: 503, body: "" }, F.RN_READ_WORDS.later],
    ["a page robots.txt closes", { status: 200, body: pageHtml(), robots: "User-agent: *\nDisallow: /operators/\n" }, F.RN_READ_WORDS.nothing],
    ["a page over 2 MB", { status: 200, body: pageHtml() + " ".repeat(2_200_000) }, F.RN_READ_WORDS.nothing],
  ] as const) {
    const was = JSON.stringify((await T.loadState()).evidence!.mem_wes);
    page = p2;
    const r = await F.readFromRn(tok("wes"), {}, NOW + 5000);
    check(`${name}: "${line}", and nothing changes`, r.ids.length === 0 && r.line === line && JSON.stringify((await T.loadState()).evidence!.mem_wes) === was, r);
  }
  page = { status: 200, body: pageHtml() };
  const asked = hits.length;
  check("no profile for their sign-in email: says so", (await F.readFromRn(tok("none"), {}, NOW)).line === F.RN_READ_WORDS.none);
  check("a profile found by another address is never read, nor offered", (await F.readFromRn(tok("mine"), {}, NOW)).line === F.RN_READ_WORDS.none && (await list("mine")).kit?.rn.can === false);
  check("an address that only looks like Revenue Nomad's is never read", (await F.readFromRn(tok("evil"), {}, NOW)).line === F.RN_READ_WORDS.none && !hits.slice(asked).some((h) => h.path.startsWith("/operators/") || h.path === "/x"));
  check("Free: the plan's words, and nothing asked", (await refused(F.readFromRn(tok("free"), {}, NOW)))?.status === 403);
  check("signed out: refused", !!(await refused(F.readFromRn(null, {}, NOW))));

  say("\n5. A link for each buyer");
  check("who it is for, from one field", JSON.stringify([Ty.whoFor("Dana, Larkfield Energy"), Ty.whoFor("Dana Whitfield at Larkfield Energy"), Ty.whoFor("  Dana ")]) === JSON.stringify([{ name: "Dana", company: "Larkfield Energy" }, { name: "Dana Whitfield", company: "Larkfield Energy" }, { name: "Dana", company: "" }]));
  const dana = await S.createLink(V, { caseId: al.id, name: "Dana Whitfield", company: "Larkfield Energy" }, {}, NOW);
  const slug = dana.url.split("/c/")[1];
  check("its address names the client, never the buyer, and ends in 12 random characters", /^alderbrook-labs-[a-hjkmnp-z2-9]{12}$/.test(slug), slug);
  check("no address of the buyer is asked or kept", !("email" in dana.to));
  const hid = await S.createLink(V, { caseId: al.id, name: "Marcus Bell", hideClient: true }, {}, NOW);
  check("hidden: the client is not in the address either", /\/c\/[a-hjkmnp-z2-9]{12}$/.test(hid.url), hid.url);
  check("  one sent with the buyer's first name in it, before Dec 31, still opens", (await S.casePage(`alderbrook-labs-dana-${slug.slice(-12)}`, NOW)).status === "ok");
  check("the random part alone is the key; other words before it change nothing, one letter wrong opens nothing", (await S.casePage(`x-${slug.slice(-12)}`, NOW)).status === "ok" && (await S.casePage(slug.slice(0, -1) + (slug.endsWith("a") ? "b" : "a"), NOW)).status === "off");
  check("an address made before the switch still works, on the new page", !!(await S.casePage(oldTok, NOW)).case?.kit);
  const pg = await S.casePage(slug, NOW);
  check("the page: numbers, the review, who sent it", pg.case?.kit?.big.map((x) => x.n).join() === "20,2×" && pg.case.kit.review?.by === "Renee Oduya, COO" && pg.from?.first === "Vera", pg.case?.kit);
  const hp = JSON.stringify(await S.casePage(hid.url.split("/c/")[1], NOW));
  check("hidden: neither the client nor the reviewer is named anywhere on it", !/Alderbrook|Renee|alderbrook/.test(hp), hp);
  check("the preview is the page", JSON.stringify((await S.pagePreview(V, { caseId: al.id }, {}, NOW)).case) === JSON.stringify(pg.case) && !!(await refused(S.pagePreview(tok("wes"), { caseId: al.id }, {}, NOW))));
  const beat = (events: unknown[], at: number, more: Record<string, unknown> = {}) => S.recordBeacon({ token: slug, events, cookie: null, ua: WEB, memberToken: null, ...more } as never, at);
  const view = async () => (await S.listLinks(V, al.id, {}, NOW + 7_200_000)).links.find((l) => l.id === dana.id)!;
  for (const ua of ["", "Slackbot-LinkExpanding 1.0", "facebookexternalhit/1.1", "Mozilla/5.0 (compatible; Barracuda Sentinel scan)", "python-requests/2.31", "Mozilla/5.0 HeadlessChrome/120.0", "curl/8.0"]) await beat([{ t: "open" }, { t: "sec", ms: 9000 }], NOW, { ua });
  check("link previews, mail scanners, scripts and an empty browser name never count", (await view()).opens === 0);
  const mine = await beat([{ t: "open" }], NOW, { memberToken: V });
  check("the member's own visit never counts, and marks their browser", (await view()).opens === 0 && !!mine.own && mine.body.own === true);
  await beat([{ t: "open" }, { t: "sec", ms: 9000 }], NOW, { own: mine.own });
  check("the same browser signed out still never counts", (await view()).opens === 0);
  const o1 = await beat([{ t: "open" }], NOW + 1000);
  await beat([{ t: "sec", ms: 30_000 }, { t: "part", id: "did", ms: 20_000 }, { t: "part", id: "quote", ms: 10_000 }, { t: "reach", id: "did" }], NOW + 31_000, { cookie: o1.cookie });
  let l = await view();
  check("one visit, and the seconds of each part", l.opens === 1 && l.secs === 30 && JSON.stringify(l.parts) === JSON.stringify([{ id: "did", secs: 20 }, { id: "quote", secs: 10 }]), l);
  await beat([{ t: "sec", ms: 60_000 }, { t: "part", id: "did", ms: 60_000 }, { t: "part", id: "problem", ms: 60_000 }, { t: "part", id: "nope", ms: 60_000 }], NOW + 39_000, { cookie: o1.cookie });
  l = await view();
  check("parts never add up to more than the time that passed", l.secs === 40 && Math.abs(l.parts!.reduce((n, x) => n + x.secs, 0) - 40) <= 1, l);
  await beat([{ t: "open" }], NOW + 3_600_000, { cookie: o1.cookie });
  l = await view();
  check("opened again: the card says so", l.opens === 2 && l.returns === 1 && Ty.buyerHead(l, NOW + 3_600_000).startsWith("Dana's link was opened again ") && Ty.buyerLine(l) === "Larkfield Energy · 2 visits · under a minute", [Ty.buyerHead(l, NOW), Ty.buyerLine(l)]);
  check("the bars: named as the page names them, longest first", Ty.partBars(l.parts, "Vera", "Renee").map((x) => x.name).join() === "What Vera did,Renee's review,Before", Ty.partBars(l.parts, "Vera", "Renee"));
  await beat([{ t: "talk" }], NOW + 3_601_000, { cookie: o1.cookie });
  await beat([{ t: "talk" }], NOW + 3_602_000, { cookie: o1.cookie });
  l = await view();
  const st2 = await T.loadState();
  const bell = JSON.stringify(st2.inbox?.mem_vera ?? []);
  check("Talk to Vera: the card, one bell line, and first on Home", !!l.askedAt && Ty.buyerHead(l, NOW) === "Dana wants to talk" && (bell.match(/Dana Whitfield wants to talk/g) ?? []).length === 1 && (await S.shareMoves(V, NOW + 3_700_000)).moves.some((m) => m.asked && Ty.moveHead(m) === "Dana Whitfield wants to talk."), bell);
  await S.changeLink(V, dana.id, { done: true }, {}, NOW + 3_800_000);
  check("Mark done clears it", (await view()).askedAt === null && !(await S.shareMoves(V, NOW + 3_900_000)).moves.length);
  const kept = JSON.stringify((await T.loadState()).caseShare);
  check("what is kept of a reader: a scrambled key and times, no browser name, no address", !/Safari|Mozilla|127\.0|cookie/.test(kept) && !kept.includes(o1.cookie!));
  // Over the routes: the cookies, and a page address that is not one.
  const br = await call(CR.POST, { token: slug, events: [{ t: "open" }] }, `rn_table=${V}`);
  check("the route sets the member's own mark, for this path only and out of a script's reach", /rn_cvo=[\w-]{16}/.test(br.cookies) && /HttpOnly/i.test(br.cookies) && /Path=\/api\/c/i.test(br.cookies), br.cookies);
  check("the route refuses what is no page address", (await call(CR.POST, { token: "../../etc", events: [{ t: "open" }] })).status === 404);
  // The headshot: only while the page is on.
  const pic = await import("../lib/picture");
  const { photoFile } = pic;
  mkdirSync(path.dirname(photoFile("mem_vera")), { recursive: true });
  writeFileSync(photoFile("mem_vera"), Buffer.from("RIFF0000WEBPmade-up"));
  const photo = async (key: string) => (await (PR.GET as unknown as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest(`https://post.example.com/api/c/photo/${key}`), { params: Promise.resolve({ token: key }) })).status;
  check("no headshot chosen: none served, and the page shows initials", (await photo(slug)) === 404 && !(await S.casePage(slug, NOW)).from?.photo);
  await T.tableInternals.mutate((s) => void (s.profiles.mem_vera = { ...s.profiles.mem_vera, picture: { kind: "photo", v: "v1" } }));
  const withPic = (await S.casePage(slug, NOW)).from?.photo ?? "";
  check("a headshot: served for this page's address, which says nothing of who they are", (await photo(slug)) === 200 && withPic.startsWith(`/api/c/photo/${slug}`) && !withPic.includes("mem_"), withPic);

  say("\n5b. Hiding the client later, and names that may not be printed");
  const lee = await S.createLink(V, { caseId: al.id, name: "Marcus Bell" }, {}, NOW);
  const leeOld = lee.url.split("/c/")[1];
  const leeHid = await S.changeLink(V, lee.id, { hideClient: true }, {}, NOW);
  const leeNew = leeHid.url.split("/c/")[1];
  check("the address with the client's name in it ends, and the link has a new one without it", /^alderbrook-labs-[a-hjkmnp-z2-9]{12}$/.test(leeOld) && /^[a-hjkmnp-z2-9]{12}$/.test(leeNew) && leeOld.slice(-12) !== leeNew.slice(-12) && (await S.casePage(leeOld, NOW)).status === "off" && (await S.casePage(leeNew, NOW)).status === "ok", [leeOld, leeNew]);
  check("  other words before the old end open nothing", (await S.casePage(`marcus-${leeOld.slice(-12)}`, NOW)).status === "off");
  check("  the member is told in one sentence which buyer needs it", leeHid.resend === true && Ty.buyerHead(leeHid, NOW) === "Marcus needs the new link", Ty.buyerHead(leeHid, NOW));
  await S.changeLink(V, lee.id, { hideClient: true }, {}, NOW);
  check("  hiding it again changes nothing", (await S.listLinks(V, al.id, {}, NOW)).links.find((x) => x.id === lee.id)!.url === leeHid.url);
  await S.recordBeacon({ token: leeNew, events: [{ t: "open" }], cookie: null, ua: WEB, memberToken: null } as never, NOW);
  check("  until the buyer opens the new one", !("resend" in (await S.listLinks(V, al.id, {}, NOW)).links.find((x) => x.id === lee.id)!));
  check("a link hidden from the start keeps its address", !("resend" in hid) && (await S.changeLink(V, hid.id, { hideClient: true }, {}, NOW)).url === hid.url);
  const oldId = oldLink.id;
  const oldHid = await S.changeLink(V, oldId, { hideClient: true }, {}, NOW);
  check("a long address never had the name, so it stays", oldHid.url === oldLink.url && !("resend" in oldHid));
  await S.changeLink(V, oldId, { hideClient: false }, {}, NOW);
  const pg2 = await S.casePage(slug, NOW);
  const off = await T.nameOffByName("Renee Oduya", "Alderbrook Labs");
  const pOff = (await S.casePage(slug, NOW)).case!;
  check("the reviewer took their name off there: the title only, on the page and in the preview", off !== null && !JSON.stringify(pOff).includes("Renee") && pOff.kit?.review?.by === "The COO" && pOff.kit.review.first === "" && JSON.stringify((await S.pagePreview(V, { caseId: al.id }, {}, NOW)).case) === JSON.stringify(pOff), pOff);
  await T.tableInternals.mutate((x) => void delete x.leadersRemoved);
  check("  asked each time the page opens", (await S.casePage(slug, NOW)).case?.kit?.review?.by === "Renee Oduya, COO");

  say("\n6. Off again, turned off, and leaks");
  const st3 = JSON.stringify(await T.loadState());
  check("a reviewer's address is nowhere in what Merlin keeps", !st3.includes("larkfield.example") && !st3.includes("renee.private"));
  check("nor in the log, which has one word about each read", !logged.some((x) => /larkfield|renee|vera-tran|operators\//i.test(x)) && logged.some((x) => x === "rnpage outcome=read"), logged.filter((x) => /rnpage/.test(x)).slice(0, 3));
  const { rnlink: _was, ...rest } = await T.exportState(); // the lookup's own answer leaves as it did before
  const exp = JSON.stringify(rest);
  check("the admin export has no case study, link or profile of a member", !exp.includes("Renee Oduya") && !exp.includes("Alderbrook") && !exp.includes(slug.slice(-12)));
  const pub = JSON.stringify(pg) + JSON.stringify(await S.casePage(slug, NOW));
  check("the page never holds the member's address, the buyer, or an id", !/@example\.com|Whitfield|Larkfield|mem_vera|ev_|eng-|rq-/.test(pub), pub.slice(0, 300));
  delete process.env.RN_PULSE_CASE;
  const offBank = JSON.stringify(await E.listEvidence(V, { reveal: true }, NOW));
  check("switched off: a case made while on carries no new field for the member", !offBank.includes('"rn"') && !offBank.includes('"kit"'));
  const sentPage = await S.casePage(slug, NOW);
  check("a link already sent keeps its address, its page and its picture", sentPage.status === "ok" && JSON.stringify(sentPage) === JSON.stringify(pg2) && (await photo(slug)) === 200, sentPage);
  const opensThen = (await T.loadState()).caseShare!.mem_vera.find((x) => x.id === dana.id)!.opens.length;
  await S.recordBeacon({ token: slug, events: [{ t: "open" }], cookie: null, ua: WEB, memberToken: null } as never, NOW + 5 * DAY);
  check("  and still counts who opens it", (await T.loadState()).caseShare!.mem_vera.find((x) => x.id === dana.id)!.opens.length === opensThen + 1);
  const off2 = (await S.listLinks(V, al.id, {}, NOW)).links.find((x) => x.id === dana.id)!;
  check("  and the member still copies the address they sent", off2.url === dana.url && !("parts" in off2), off2.url);
  const offNew = await S.createLink(V, { caseId: al.id, name: "Dana Whitfield" }, {}, NOW);
  const offPage = await S.casePage(offNew.url.split("/c/")[1], NOW);
  check("a link made now is today's: the long address and today's page", /\/c\/[A-Za-z0-9_-]{32}$/.test(offNew.url) && offPage.status === "ok" && !("kit" in offPage.case!) && (await S.pagePhoto(offNew.url.split("/c/")[1], NOW)) === null);
  process.env.RN_PULSE_CASE = "1";
  await S.changeLink(V, dana.id, { on: false }, {}, NOW);
  check("turned off: the page, its picture and its counting stop at once", (await S.casePage(slug, NOW)).status === "off" && (await photo(slug)) === 404 && (await beat([{ t: "open" }], NOW)).status === 410);
  check("Free can still turn a link off, and nothing else", !!(await refused(S.createLink(tok("free"), { caseId: "x", name: "Dana" }, {}, NOW))));
  await T.tableInternals.mutate((s, sd) => void T.tableInternals.purgeMember(s, sd, "mem_vera", new Date(NOW).toISOString()));
  const gone = await T.loadState();
  check("closing the account deletes the case studies, the links and what was read", !gone.evidence?.mem_vera && !gone.caseShare?.mem_vera && !gone.rnlink?.mem_vera, Object.keys(gone));
  check("nothing outside this machine was called", strays.length === 0, strays);

  say("\nThe words");
  const files = ["app/post/ui3/work/evidence/RnCard.tsx", "app/post/ui3/work/evidence/share/BuyerSheet.tsx", "app/c/CaseDoc.tsx", "app/c/KitTracker.tsx"].map((f) => src(f).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/[^\n]*/gm, ""));
  check("no em dash, no tool words", files.every((f) => !EM_DASH.test(f) && !AI_WORD.test(f) && !AI_NAMES.test(f)));
  const heads = files.flatMap((f) => [...f.matchAll(/<h[23][^>]*>\s*([^<{][^<{]*?)\s*<\/h/g)].map((m) => m[1]));
  check("every headline is one plain sentence with no twist (owner, Dec 25)", heads.length >= 4 && heads.every((h) => !/[.!?]\s+\S/.test(h)), heads);
  const toasts = [...Object.values(F.RN_READ_WORDS).filter((x) => x !== F.RN_READ_WORDS.off), ...Ty.TOLD_BY("Vera"), Ty.buyerHead(l, NOW)];
  check("and so is every line", toasts.every((x) => !/[.!?]\s+\S/.test(x)), toasts);
}

/* ---------- 7. served ---------- */

function findPlaywright(): typeof import("playwright") | null {
  const require = createRequire(import.meta.url);
  const tries = ["playwright", ...(process.env.NODE_PATH ?? "").split(path.delimiter).filter(Boolean).map((p) => path.join(p, "playwright"))];
  try {
    const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
    if (g) tries.push(path.join(g, "playwright"));
  } catch {}
  for (const p of tries) {
    try {
      return require(p);
    } catch {}
  }
  return null;
}

async function served() {
  say("\n7. Served");
  const PORT = Number(process.env.PULSE_CASE_PORT || process.env.PORT || 5894);
  const BASE = `http://127.0.0.1:${PORT}`;
  const sdir = mkdtempSync(path.join(tmpdir(), "rn-pulsecase-http-"));
  writeData(sdir);
  page = { status: 200, body: pageHtml() };
  const start = async (on: boolean) => {
    const env: NodeJS.ProcessEnv = { ...process.env, ...ENV, RN_DATA_DIR: sdir, RN_INTEL_SEED: path.join(sdir, "intel-seed.json"), RN_PUBLIC_URL: "", RN_SCHEDULER: "0", RN_UI2: "on", RN_UI3: "on" };
    if (on) env.RN_PULSE_CASE = "1";
    else delete env.RN_PULSE_CASE;
    const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    server.stdout.on("data", (x) => (log += x));
    server.stderr.on("data", (x) => (log += x));
    await untilUp(server, `${BASE}/api/health`, () => log, { get: realFetch });
    check(`the server is up, the switch ${on ? "on" : "off"}`, true);
    return { log: () => log, stop: () => stopServer(server) };
  };
  const V = tok("vera");
  const post = (p: string, body: unknown) => realFetch(`${BASE}${p}`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${V}` }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, j: (await r.json()) as Record<string, never> }));
  let srv = await start(false);
  let oldUrl = "";
  try {
    const link = await post("/api/case-share", { op: "create", caseId: "ev_own_case", name: "Marcus Bell" });
    oldUrl = String((link.j as { url: string }).url);
    const html = await realFetch(oldUrl).then((r) => r.text());
    check("off: today's page, none of the new one", html.includes("Case study") && html.includes('class="cs-hero"') && !html.includes('class="cd"') && !html.includes("cd-talk"));
    check("off: the picture's address and readRn answer as if they weren't there", (await realFetch(`${BASE}/api/c/photo/${oldUrl.split("/c/")[1]}`)).status === 404 && (await post("/api/evidence", { op: "readRn" })).status === 400);
  } finally {
    await srv.stop();
  }
  srv = await start(true);
  const pw = findPlaywright();
  check("Playwright is here", !!pw);
  const shots = process.env.SHOTS_DIR;
  if (shots) mkdirSync(shots, { recursive: true });
  try {
    if (!pw) throw new Error("no browser");
    const browser = await pw.chromium.launch();
    try {
      for (const width of [390, 1280]) {
        const phone = width === 390;
        const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 800 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
        await ctx.addCookies([{ name: "rn_table", value: V, url: BASE }]);
        const p = await ctx.newPage();
        const errs: string[] = [];
        p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
        p.on("pageerror", (e) => errs.push(String(e)));
        const shot = async (name: string, sel?: string) => {
          if (!shots) return;
          await p.waitForTimeout(350);
          await (sel ? p.locator(sel).first() : p).screenshot({ path: path.join(shots, `${name}-${width}.png`), ...(sel ? {} : { fullPage: false }) });
        };
        const flat = async (name: string) => check(`${name} at ${width}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        await p.goto(`${BASE}/?p=evidence`);
        if (phone) {
          await p.locator("[data-rn-read]").waitFor({ timeout: 30_000 });
          await flat("the card that asks to read");
          await shot("1-read");
          await p.locator("[data-rn-read] button.m-btn-primary").click();
        }
        await p.locator("[data-rn-made]").waitFor({ timeout: 30_000 });
        const made = await p.locator("[data-rn-made]").innerText();
        check(`the cards at ${width}: two ready, three drafted, who reviewed`, /2 new case studies are ready/.test(made) && /3 more case studies are drafted/.test(made) && /Reviewed by Renee Oduya, COO/.test(made), made);
        await p.locator("[data-rn-made]").scrollIntoViewIfNeeded();
        await flat("the ready case studies");
        await shot("2-ready", phone ? undefined : ".w3-ev");
        await p.locator("[data-rn-made] button.m-btn-primary").click();
        const drawer = p.locator(".w-drawer");
        await drawer.locator("[data-share-new]").waitFor();
        await drawer.locator("[data-share-new] input").fill(phone ? "Dana at Larkfield Energy" : "Marcus, Millbrook AI");
        await shot("3-new-link");
        await drawer.getByRole("button", { name: "See the page" }).click();
        await p.locator("[data-page-preview] .cd h1").waitFor();
        check(`the preview at ${width} is the page`, /Alderbrook Labs doubled its client base/.test(await p.locator("[data-page-preview]").innerText()));
        await shot("4-preview");
        await p.getByRole("button", { name: "Back to links" }).click();
        await drawer.getByRole("button", { name: phone ? "Copy Dana's link" : "Copy Marcus's link" }).click();
        const head = drawer.locator("[data-link] [data-opens]").first();
        // The new link comes first; at 1280 the one from 390 is already on the list.
        await head.filter({ hasText: phone ? "Dana" : "Marcus" }).waitFor();
        check(`a link at ${width}: made, copied and not opened yet`, /link is not opened yet/.test(await head.innerText()), await head.innerText());
        const url = await p.evaluate(() => navigator.clipboard.readText());
        check("the copied address names the client and the buyer", new RegExp(`/c/alderbrook-labs-${phone ? "dana" : "marcus"}-[a-z2-9]{12}$`).test(url), url);
        await flat("the links");

        // A buyer, in a browser of their own that says it is a person's.
        const bctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 800 }, deviceScaleFactor: 2, userAgent: WEB });
        const auto = await bctx.newPage();
        const sent: string[] = [];
        bctx.on("request", (r) => sent.push(`${r.method()} ${r.url()}`));
        const said: string[] = [];
        bctx.on("response", (r) => void (r.url().endsWith("/api/c") && said.push(`${r.status()} ${r.request().postData()}`)));
        await auto.goto(url);
        await auto.waitForTimeout(3500);
        check("a browser a program drives sends nothing", !sent.some((x) => x.startsWith("POST")), sent.filter((x) => x.startsWith("POST")));
        await auto.close();
        await bctx.addInitScript({ content: 'Object.defineProperty(Navigator.prototype, "webdriver", { get() { return false; } })' });
        const quick = await bctx.newPage();
        await quick.goto(url);
        await quick.waitForTimeout(700);
        await quick.close();
        check("a visit under 2 seconds sends nothing", !sent.some((x) => x.startsWith("POST")));
        const b = await bctx.newPage();
        b.on("pageerror", (e) => errs.push(String(e)));
        await b.goto(url);
        const text = await b.locator("main.cd").innerText();
        check(`the public page at ${width}: the review, the numbers, who told them, one button`, text.includes("Reviewed by Renee Oduya, COO, September 8, 2026") && text.includes("Would hire Vera again") && text.includes("first inbound leads") && text.includes("Results as told by Vera") && text.includes("Vera can see when this page is opened") && text.includes("Talk to Vera"), text);
        const html = await b.content();
        check("never an address, the buyer's name, or an id in its source", !/@example\.com|larkfield\.example|Whitfield|mem_vera|ev_[a-z0-9]{6}/i.test(html));
        check("kept out of search", /<meta name="robots" content="noindex, nofollow/.test(html));
        check(`the public page at ${width}: no sideways scroll`, await b.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        if (shots) await b.screenshot({ path: path.join(shots, `5-page-${width}.png`), fullPage: true });
        await b.waitForTimeout(3200);
        await b.locator('[data-sec="did"]').scrollIntoViewIfNeeded();
        await b.mouse.wheel(0, 2000);
        await b.waitForTimeout(3200);
        await b.getByRole("button", { name: "Talk to Vera" }).click();
        await b.locator('[data-talk="done"]').waitFor({ timeout: 12_000 }).catch(() => null);
        const talkSaid = await b.locator("[data-talk]").innerText();
        check("a tap on Talk to Vera says what happens next", talkSaid === "Vera will see that you want to talk", [talkSaid, said, errs]);
        if (shots) await b.screenshot({ path: path.join(shots, `6-talk-${width}.png`) });
        await b.waitForTimeout(1500);
        await b.goto("about:blank");
        await b.waitForTimeout(400);
        check("only Merlin was called from the page", sent.every((x) => x.includes(BASE) || x.includes("about:blank") || x.includes(" data:")), sent.filter((x) => !x.includes(BASE)).slice(0, 3));
        await bctx.close();
        const links = (await post("/api/case-share", { op: "nothing" })).status === 400 ? ((await realFetch(`${BASE}/api/case-share`, { headers: { cookie: `rn_table=${V}` } }).then((r) => r.json())) as { links: { url: string; opens: number; secs: number; parts: { id: string; secs: number }[]; askedAt: string | null }[] }).links : [];
        const lk = links.find((x) => x.url === url);
        check(`counted at ${width}: one visit, its seconds by part, and the ask`, lk?.opens === 1 && lk.secs >= 4 && lk.secs <= 14 && lk.parts.filter((x) => x.id !== "end").length >= 2 && !lk.parts.some((x) => x.id === "end") && !!lk.askedAt, lk);

        await p.goto(`${BASE}/`);
        const mv = p.locator('[data-follow="case"], [data-case-opens]').first();
        await mv.waitFor({ timeout: 30_000 }).catch(() => null);
        check(`Home at ${width} says who wants to talk`, /wants to talk/.test(await mv.innerText().catch(() => "")), await mv.innerText().catch(() => "none"));
        await p.goto(`${BASE}/?p=evidence`);
        await p.locator("[data-rn-made] button.m-btn-primary").click();
        await p.locator("[data-link] .by-bars").first().waitFor();
        await p.locator("[data-link]").first().scrollIntoViewIfNeeded();
        await shot("7-opened");
        const card = await p.locator("[data-link]").first().innerText();
        check(`the buyer's card at ${width}: wants to talk, visits, time by part, Write to`, /wants to talk/i.test(card) && /1 visit/.test(card) && /(Results|What Vera did|Before|Renee's review)/.test(card) && /Write to (Dana|Marcus)/.test(card), card);
        // Taps are big enough for a thumb (an icon button takes its 44 by 44 around it: ui3.css).
        const small = await p.locator(".w-drawer .by-card button, .w-drawer .by-card a").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && !e.closest(".how-this") && e.getBoundingClientRect().height < 40 && !e.matches("[role=switch], .m-iconbtn, .m-more")).map((e) => (e.textContent || e.getAttribute("aria-label") || "").trim()));
        check(`every button in the links at ${width} is tall enough to tap`, small.length === 0, small);
        await p.locator("[data-link]").first().getByRole("button", { name: /More for/ }).click();
        await p.getByText("Hide the client's name").click();
        const who = phone ? "Dana" : "Marcus";
        await p.locator("[data-link] [data-opens]").first().filter({ hasText: `${who} needs the new link` }).waitFor();
        const told = await p.locator(".toasts").innerText().catch(() => "");
        check(`the client hidden at ${width}: which buyer needs the new link, in one sentence`, told.includes(`${who} needs the new link`) && !/[.!?]\s+\S/.test(told.trim()), told);
        await shot("8-new-address");
        await p.locator("[data-link]").first().getByRole("button", { name: "Copy the link" }).click();
        const moved = await p.waitForFunction((u) => navigator.clipboard.readText().then((x) => x !== u && x), url).then((h) => h.jsonValue() as Promise<string>);
        const [oldPage, newPage] = await Promise.all([url, moved].map((u) => realFetch(u).then((r) => r.text())));
        check(`  the old address has ended and the new one doesn't name the client`, oldPage.includes("no longer shared") && !/alderbrook/i.test(moved) && newPage.includes('class="cd"') && !/alderbrook|renee/i.test(newPage), moved);
        await flat("the link with its new address");
        await p.locator("[data-link]").first().getByRole("button", { name: /More for/ }).click();
        await p.getByText("Turn off the link").click();
        await p.waitForTimeout(500);
        check("turned off: the address says so at once", (await realFetch(moved).then((r) => r.text())).includes("no longer shared"));
        const real = errs.filter((e) => !/favicon|Failed to load resource/.test(e));
        check(`no error in the browser at ${width}`, real.length === 0, real.slice(0, 3));
        await ctx.close();
      }
      check("on: the address made before the switch opens the new page", (await realFetch(oldUrl).then((r) => r.text())).includes('class="cd"'));
      const kept = String(((await post("/api/case-share", { op: "create", caseId: "ev_own_case", name: "Dana Whitfield" })).j as { url: string }).url);
      await srv.stop();
      srv = await start(false);
      const keptPage = await realFetch(kept);
      check("off again: a link sent while it was on still opens the page it was sent with", /\/c\/[a-z-]+-[a-z2-9]{12}$/.test(kept) && !/dana/.test(kept) && keptPage.status === 200 && (await keptPage.text()).includes('class="cd"'), kept);
      check("the server's log names no one", !/larkfield\.example|renee|vera-tran/i.test(srv.log()));
    } finally {
      await browser.close();
    }
  } finally {
    await srv.stop();
    rmSync(sdir, { recursive: true, force: true });
  }
}

try {
  await inProcess();
  if (process.env.PULSE_CASE_HTTP !== "0") await served();
} catch (e) {
  failures++;
  say(`FAIL the run threw: ${(e as Error).stack ?? e}`);
} finally {
  mock.close();
  rmSync(dir, { recursive: true, force: true });
}
say(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
