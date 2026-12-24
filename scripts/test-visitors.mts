/**
 * Companies looking at fractionals (lib/visitors, app/api/visitors, RN_VISITORS), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-visitors.mts
 *
 *  1. The rules by themselves: what a site may send, who is never looked up, whose network it is, the words, who sees what.
 *  2. The two sources: what is asked of each, what is read of their answers, and that the paid one's percentage is not.
 *  3. The line a website adds, run in a stand-in browser.
 *  4. Off by default: 404 and no table. On: only from the site's own page, small, with no cookie, never with Global Privacy Control or Do Not Track.
 *  5. The address: in no table, no log and no file, whatever goes wrong. California is never sent to the paid source.
 *  6. The limits on paid answers, the month's brake, and one question an address in 30 days.
 *  7. What the member sees, what others see, Wrong company, Off, Slack once a day, the scorecard, closing, 60 days, Postgres away.
 *
 * Every person, company and answer is made up; the addresses are the ones set aside for documents. Skips without RN_TEST_DATABASE_URL, except in CI.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import pg from "pg";
import { NextRequest } from "next/server";
import * as C from "../lib/visitors/core";
import * as W from "../lib/visitors/words";
import { firecrawl, sourcesNow, useSources, type Sources } from "../lib/visitors/sources";
import { visitorsScript } from "../lib/visitors/script";

const base = process.env.RN_TEST_DATABASE_URL ?? "";
if (!base) {
  console.log("RN_TEST_DATABASE_URL is not set, so companies looking at fractionals are not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const DAY = 86_400_000;
const NOW = Date.now();
const A = (n: number) => `203.0.113.${n}`;
const EASTERN = "America/New_York";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

/* ---------- 1. the rules ---------- */
const KEY = `v_${"k".repeat(24)}`;
check("a hit is a key, a page word or a profile, and a zone: anything else is dropped", JSON.stringify(C.cleanHit({ k: KEY, t: "pricing", z: EASTERN, url: "/secret", id: "x" })) === JSON.stringify({ key: KEY, slug: "", page: "pricing", zone: EASTERN }) && C.cleanHit({ k: KEY, p: "Jo-Doe" })?.slug === "jo-doe" && C.cleanHit({ k: KEY, t: "/clients/acme" })?.page === "other" && [null, [], "x", {}, { k: "nope" }, { k: KEY, p: "../x" }].every((x) => C.cleanHit(x) === null));
check("only the site's own page, over https", C.fromHost("https://www.jo.example", "jo.example") && !["http://jo.example", "https://jo.example.evil.com", "https://jo.example:8443", "null", null].some((o) => C.fromHost(o, "jo.example")));
check("Global Privacy Control and Do Not Track are a no", C.askedNotTo((n) => (n === "sec-gpc" ? "1" : null)) && C.askedNotTo((n) => (n === "dnt" ? "1" : null)) && !C.askedNotTo(() => null));
check("bots are told by their name, or by having none", ["Googlebot/2.1 (+http://www.google.com/bot.html)", "curl/8.0", "HeadlessChrome/140.0 Safari/537.36", "", null].every((u) => C.isBot(u)) && !C.isBot(UA));
check("a browser outside the United States' time zones is never looked up, nor one that does not say", ["America/New_York", "America/Indiana/Knox", "Pacific/Honolulu", "US/Pacific"].every(C.inUsZone) && !["Europe/London", "America/Toronto", "America/Sao_Paulo", "UTC", ""].some(C.inUsZone));
check("private and made-up addresses are none", ["10.0.0.1", "192.168.1.4", "127.0.0.1", "100.64.0.9", "169.254.1.1", "999.1.1.1", "local", "::1", "fe80::1", "fd00::1"].every((a) => C.publicAddress(a) === null) && C.publicAddress("::ffff:203.0.113.7") === A(7) && C.publicAddress("2001:DB8::1") === "2001:db8::1");
check("an IPv6 browser that changes its second half is the same visitor", C.networkOf("2001:db8:1:2:aaaa::1") === C.networkOf("2001:db8:1:2:bbbb:cccc:dddd:2") && C.networkOf("2001:db8:1:2::1") !== C.networkOf("2001:db8:1:3::1") && C.networkOf(A(4)) === A(4));

const net = (org: string | null, hostname: string | null = null, region = "Ohio", country: string | null = "US") => ({ org, hostname, country, region });
const file = (k: string) => (k === "fernhill data" ? "fernhill.example" : null);
const read = (n: C.Network, a = A(1)) => C.readNetwork(n, a, file);
const why = (v: C.Verdict) => (v.s === "ruled" ? v.why : v.s);
check("an address called by a company's own website is that company's", JSON.stringify(read(net("AS64500 Some Fiber Internet", "gw.office.larkspur.example"))) === JSON.stringify({ s: "company", host: "larkspur.example" }));
check("a network owner that is one company on file is that company", JSON.stringify(read(net("AS64500 Fernhill Data, Inc."))) === JSON.stringify({ s: "company", host: "fernhill.example" }));
check("a business Merlin can't place is asked about, and only that", why(read(net("AS64501 Northwind Labs LLC"))) === "ask");
check(
  "homes, phones, hosting, VPNs, universities, government, abroad and Revenue Nomad are never a company",
  why(read(net("AS64502 Comcast Cable Communications, LLC", "c-203-0-113-1.hsd1.oh.comcast.net"))) === "home" && why(read(net("AS64502 T-Mobile USA, Inc."))) === "home" && why(read(net("AS64503 Amazon.com, Inc.", "ec2.compute-1.amazonaws.com"))) === "hosting" &&
    why(read(net("AS64504 Zscaler, Inc."))) === "vpn" && why(read(net("AS64505 Ohio Example University"))) === "public" && why(read(net("AS64506 Example County"))) === "public" && why(read(net("AS64507 Harbor Ltd", null, "Leeds", "GB"))) === "abroad" && why(read(net("AS64508 Some Org", "x.revenuenomad.com"))) === "ours" && why(read(net(null, null, "", null))) === "unknown",
);
check("a cloud's customer is not named by what its server is called", why(read(net("AS64503 DigitalOcean, LLC", "mail.larkspur.example"))) === "hosting");
check("a line a provider names by its number is a home, not the provider", [read(net("AS64509 Valley Line Internet", "203-0-113-1.valleyline.example")), read(net("AS64509 Valley Line Internet", "pool-12.valleyline.example")), read(net("AS64509 Valley Line Internet", "1.113.0.203.valleyline.example"))].every((v) => why(v) === "home"));
check("an address the free source places in California is never asked about again", why(read(net("AS64501 Northwind Labs LLC", null, "California"))) === "california");
check("the second source must name the network's owner: anything else is unconfirmed", C.agreed("Northwind Labs LLC", ["northwindlabs.example", "other.example"]) === "northwindlabs.example" && C.agreed("Northwind Labs LLC", ["other.example"]) === null && C.agreed("Northwind Labs LLC", []) === null && C.agreed("Comcast", ["comcast.com"]) === null);
check("a name shorter than a name is no match", !C.nameIsSite("HP Harbor", "hp.example") && C.nameIsSite("Fernhill Data, Inc.", "fernhilldata.example") && !C.nameIsSite("Data Fernhill", "fernhill-other.example"));

const T0 = C.dayOf(NOW);
const back = (n: number) => C.dayOf(NOW, n);
check("an evening visit in the United States is that evening's, not tomorrow's", C.dayOf(Date.parse("2026-12-25T02:00:00Z")) === "2026-12-24" && C.dayOf(Date.parse("2026-12-25T02:00:00Z"), 1) === "2026-12-23");
const row = (company: string, person: string, o: Partial<C.DayRow> = {}): C.DayRow => ({ day: T0, company, person, fn: "Finance", page: "home", n: 1, counts: true, ...o });
const none = new Set<string>();
check("2 different fractionals show nobody else anything; 3 do, with how many and nothing more", C.pooled([row("a.example", "p1"), row("a.example", "p2")], none, NOW).length === 0 && JSON.stringify(C.pooled([row("a.example", "p1"), row("a.example", "p2"), row("a.example", "p3")], none, NOW)) === JSON.stringify([{ company: "a.example", fn: "Finance", people: 3 }]));
check("one person with several places, pages and days counts once", C.pooled([row("a.example", "p1", { page: "home" }), row("a.example", "p1", { page: "profile" }), row("a.example", "p1", { day: back(1), n: 20 }), row("a.example", "p2")], none, NOW).length === 0);
check("3 in different functions, or over 7 days ago, are not 3", C.pooled([row("a.example", "p1"), row("a.example", "p2"), row("a.example", "p3", { fn: "Sales" })], none, NOW).length === 0 && C.pooled([row("a.example", "p1"), row("a.example", "p2"), row("a.example", "p3", { day: back(7) })], none, NOW).length === 0);
check("a place that is off, or too new, does not count for others", C.pooled([row("a.example", "p1"), row("a.example", "p2"), row("a.example", "p3", { counts: false })], none, NOW).length === 0);
check("a company reading the whole directory in a day is left out that day, and a member's own firm always", C.pooled(Array.from({ length: C.READER_DAILY + 1 }, (_, i) => row("a.example", `p${i}`)), none, NOW).length === 0 && C.pooled([1, 2, 3].map((i) => row("a.example", `p${i}`)), new Set(["a.example"]), NOW).length === 0);
const own = C.ownVisitors([row("a.example", "me", { page: "pricing" }), row("a.example", "me", { day: back(2), page: "about" }), row("a.example", "me", { day: back(4) }), row("b.example", "me", { day: back(1), page: "profile" }), row("c.example", "you"), row("d.example", "me", { day: back(20) })], "me", none, NOW);
check("a member sees each company at their own places this week: its days, the pages and whether it came back", own.length === 2 && own[0].company === "a.example" && own[0].dayCount === 3 && own[0].back && own[0].days.map((d) => d.pages.join()).join("|") === "pricing|about|home" && !own[1].back, own);
check("back again counts from as far back as days are kept", C.ownVisitors([row("a.example", "me"), row("a.example", "me", { day: back(30) })], "me", none, NOW)[0].back);
check("an alert is for a first visit, one that came back, or pricing, and once a day", C.deservesAlert(own[0], T0, null) === "pricing" && C.deservesAlert({ ...own[1], latest: T0 }, T0, back(1)) === "first" && C.deservesAlert(own[0], T0, T0) === null && C.deservesAlert(own[1], T0, null) === null);
check("the words name the company and say only what happened", W.lookedWords("Fernhill Data", own[0]) === "Fernhill Data came back and read your pricing." && W.lookedWords("Larkspur", own[1]) === "Larkspur looked at you." && W.whereWords(own[0]) === "Your website, 3 days this week" && W.whereWords(own[1]) === "Your Revenue Nomad profile" && W.nthDay(own[0]) === "Third day this week." && W.trailOf(own[0], T0)[0].page === "Pricing page" && W.trailOf(own[0], T0)[0].day === "Today" && W.countWords(1, "you") === "1 company looked at you this week.");
const way = (kind: "know" | "intro" | "write", label: string, role: "decides" | "via", head: string) => ({ wayIn: { kind, nodes: [{ label: "You", sub: null, role: "you" }, { label, sub: null, role }], head, button: "", route: null } }) as unknown as Parameters<typeof W.wayTag>[0];
check("a card names who they know or who can introduce them, and nobody else", W.wayTag(way("know", "Omar Haddad", "decides", "You know the CEO directly.")) === "You know Omar" && W.wayTag(way("intro", "Lena Fischer", "via", "Lena Fischer can introduce you.")) === "Lena can introduce you" && W.wayTag(way("intro", "Lena Fischer", "via", "Lena Fischer works there now.")) === null && W.wayTag(way("write", "Omar Haddad", "decides", "Omar Haddad decides there.")) === null && W.wayTag(null) === null);
check("a place works, waits for its line, or is off", C.placeStatus(true, NOW - DAY, NOW) === "working" && C.placeStatus(true, null, NOW) === "waiting" && C.placeStatus(true, NOW - 15 * DAY, NOW) === "waiting" && C.placeStatus(false, NOW, NOW) === "off");

/* ---------- 2. the sources ---------- */
{
  const sent: { alexandria: { provider: string; capability: string; options: Record<string, string> } }[] = [];
  let next: () => Response = () => new Response("{}");
  const fake = (async (_u: unknown, init?: RequestInit) => (sent.push(JSON.parse(String(init?.body))), next())) as typeof fetch;
  const src = firecrawl("fc-test", { fetch: fake });
  const says = (data: unknown, more: object = {}) => () => Response.json({ success: true, data: { alexandria: [{ data, ...more }] } });
  next = says({ ip: A(9), org: "AS64501 Northwind Labs LLC", hostname: "gw.northwindlabs.example", country: "US", region: "Ohio", city: "Columbus", loc: "1,2" });
  const n = await src.network(A(9));
  check("the free source is sent the address alone, and only the owner, the name and the place are read", JSON.stringify(sent[0].alexandria) === JSON.stringify({ provider: "ipinfo-io", capability: "network-intelligence/lookup_ip", options: { ip: A(9) } }) && JSON.stringify(n) === JSON.stringify({ org: "AS64501 Northwind Labs LLC", hostname: "gw.northwindlabs.example", country: "US", region: "Ohio" }), [sent[0], n]);
  next = says({ status: "ok", results: { companies: [{ domain: "northwindlabs.example", percentage: 100 }, { domain: "other.example", percentage: 3 }] } });
  const c = await src.company(A(9));
  check("the paid source is sent the address alone; its percentage is not read", JSON.stringify(sent[1].alexandria) === JSON.stringify({ provider: "moltsets", capability: "companies/ip", options: { ip_address: A(9) } }) && c?.sites.join() === "northwindlabs.example,other.example" && c.credits > 0 && !JSON.stringify(c).includes("100"), c);
  next = says({ status: "ok", results: { companies: [] } });
  check("a miss costs nothing", (await src.company(A(9)))?.credits === 0);
  next = () => new Response("no", { status: 500 });
  check("a source that fails is no answer, never an error", (await src.network(A(9))) === null && (await src.company(A(9))) === null);
  next = () => new Response('{"data":{"alexandria":[{"data":{"__proto__":{"org":"x"},"country":"US"}}]}}');
  check("an answer's keys are its own", (await src.network(A(9)))?.org === null);
  check("with no key nothing is asked", sourcesNow({}) === null && !!sourcesNow({ FIRECRAWL_API_KEY: "fc-x" }));
}

/* ---------- 3. the line ---------- */
{
  const run = (o: { path?: string; profiles?: string; nav?: object; seen?: string }) => {
    const posts: { url: string; init: RequestInit }[] = [];
    let tick = () => {};
    const document = { currentScript: { getAttribute: (k: string) => (k === "data-site" ? KEY : (o.profiles ?? null)) }, visibilityState: o.seen ?? "visible" };
    const location = { pathname: o.path ?? "/" };
    const ctx = vm.createContext({ document, navigator: { ...o.nav }, window: {}, location, Intl, setInterval: (f: () => void) => void (tick = f), fetch: (url: string, init: RequestInit) => (posts.push({ url, init }), Promise.resolve()) });
    vm.runInContext(visitorsScript("https://merlin.example.com"), ctx);
    return { posts, go: (n: number) => { for (let i = 0; i < n; i++) tick(); }, location };
  };
  const a = run({ path: "/pricing/enterprise-for-acme" });
  a.go(2);
  const early = a.posts.length;
  a.go(5);
  const body = JSON.parse(String(a.posts[0]?.init.body));
  check("the line sends one word for the page after 3 seconds, once, with no cookie, and never the page's address", early === 0 && a.posts.length === 1 && a.posts[0].url === "https://merlin.example.com/api/visitors" && Object.keys(body).sort().join() === "k,t,z" && body.t === "pricing" && a.posts[0].init.credentials === "omit" && !JSON.stringify(a.posts).includes("acme"), a.posts);
  a.location.pathname = "/about";
  a.go(4);
  check("another page of the same visit is another view", a.posts.length === 2 && JSON.parse(String(a.posts[1].init.body)).t === "about");
  const p = run({ path: "/operators/jo-doe/", profiles: "/operators/" });
  p.go(4);
  const q = run({ path: "/blog/hiring", profiles: "/operators/" });
  q.go(4);
  check("on Revenue Nomad only a profile's own page is sent, by its name in the address", JSON.parse(String(p.posts[0]?.init.body)).p === "jo-doe" && q.posts.length === 0);
  check("Global Privacy Control, Do Not Track, a robot and a tab nobody looks at send nothing", [run({ nav: { globalPrivacyControl: true } }), run({ nav: { doNotTrack: "1" } }), run({ nav: { webdriver: true } }), run({ seen: "hidden" })].every((r) => (r.go(9), r.posts.length === 0)));
  check("the line keeps nothing in the browser", !/cookie|localStorage|sessionStorage|indexedDB|referrer[^P]|userAgent/.test(visitorsScript("https://merlin.example.com")));
}

/* ---------- the policy, drafted ---------- */
{
  const P = await import("../lib/policy/visitors");
  const { POLICY } = await import("../lib/policy/core");
  const words = [P.VISITORS_PART.intro, ...P.VISITORS_PART.lines, P.VISITORS_PART.cookies, P.VISITORS_CHANGE, ...P.VISITORS_SERVICES.map((x) => x.gets)].join(" ");
  check("Privacy 1.10 is a draft until its version is set in one place", !P.visitorsInPolicy() && POLICY.version === "1.9" && P.visitorsInPolicy("1.10") && !P.visitorsInPolicy("1.9"));
  check("its words say the code's own numbers", words.includes("up to 30 days") && words.includes(`after ${C.VISITORS_KEEP_DAYS} days`) && words.includes(`${C.POOL_PEOPLE} or more fractionals`) && !/\u2014|\bAI\b/.test(words), words);
}

/* ---------- the server ---------- */
const dbName = `visitors_${process.pid}_${Math.floor(performance.now())}`;
const admin = new pg.Client({ connectionString: base });
await admin.connect();
await admin.query(`CREATE DATABASE ${dbName}`);
const url = Object.assign(new URL(base), { pathname: `/${dbName}` }).toString();
const db = new pg.Client({ connectionString: url });
await db.connect();
const dir = mkdtempSync(path.join(tmpdir(), "rn-visitors-"));
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const M = (id: string, name: string, more: object = {}) => ({ id, name, email: `${id.slice(2)}@${id.slice(2)}firm-made-up.co`, title: "Fractional CFO", token: `tok-${id}`, at: ago(60), ...more });
const PEOPLE = ["m_ana", "m_ben", "m_cat", "m_dan"];
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({
  builtAt: ago(90),
  members: [M("m_ana", "Ana Asks"), M("m_ben", "Ben Books"), M("m_cat", "Cat Counts"), M("m_dan", "Dan Deals", { title: "Fractional CMO" }), M("m_own", "Olive Owner", { email: "owner@merlin-people.co" })],
  companies: [
    { id: "c_fern", fields: { name: "Fernhill Data", website: "fernhill.example", industry: "SaaS" } },
    { id: "c_lark", fields: { name: "Larkspur Learning", website: "larkspur.example", industry: "Education" } },
  ],
  engagements: [], contacts: [],
}));
const link = (slug: string) => ({ at: ago(3), found: true, imported: { at: ago(3), seats: 0, facts: 0 }, kept: { url: `https://www.revenuenomad.com/operators/${slug}` } });
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
  ledger: [], values: {}, seen: Object.fromEntries([...PEOPLE, "m_own"].map((id) => [id, ago(9)])),
  unlocks: { "c_fern.identity": ["m_ana", "m_ben"] },
  profiles: { m_ana: { function: "Finance", onboarded: true }, m_ben: { function: "Finance", onboarded: true }, m_cat: { function: "Finance", onboarded: true }, m_dan: { function: "Marketing", onboarded: true } },
  rnlink: { m_ana: link("ana-asks"), m_ben: link("ben-books"), m_cat: link("cat-counts") },
  integrations: { members: { m_ana: { slack: { kind: "slack", url: "https://hooks.slack.com/services/T000/B000/madeup", addedAt: ago(5) } } }, stats: { sent: {}, failed: 0, connects: 1, removes: 0 } },
}));
for (const k of Object.keys(process.env)) if (/^(RN_(?!TEST_DATABASE_URL)|DATABASE_URL|RESEND_|FIRECRAWL|STRIPE)/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "owner@merlin-people.co", RN_JOBS: "0", RN_PUBLIC_URL: "https://merlin.example.com", RN_LOGO_LOOKUP: "off", RN_LOG_IP_HEADERS: "1" });

const slack: { text: string; raw: string }[] = [];
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  if (!String(u).startsWith("https://hooks.slack.com/")) throw new Error("nothing else may leave");
  slack.push({ text: JSON.parse(String(init?.body)).text, raw: String(init?.body) });
  return new Response("ok");
}) as typeof fetch;
const said: string[] = [];
for (const k of ["log", "warn", "error", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const s = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    if (!/^(PASS|FAIL)  /.test(s)) said.push(s);
    else was(...a);
  };
}

try {
  const t = await import("../lib/table");
  const S = await import("../lib/visitors/store");
  const R = await import("../lib/visitors/read");
  const Tick = await import("../lib/visitors/tick");
  const Env = await import("../lib/visitors/env");
  const { settled } = await import("../lib/notify");
  const hitRoute = await import("../app/api/visitors/route");
  const lineRoute = await import("../app/api/visitors/script/route");
  const mineRoute = await import("../app/api/visitors/mine/route");
  let nth = 0;
  const hit = (body: unknown, o: { origin?: string | null; ip?: string; headers?: Record<string, string> } = {}) =>
    hitRoute.POST(new NextRequest("https://merlin.example.com/api/visitors", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "user-agent": UA, "x-forwarded-for": o.ip ?? `198.51.100.${++nth % 250}`, ...(o.origin === null ? {} : { origin: o.origin ?? "https://www.revenuenomad.com" }), ...o.headers } })).then((r) => r.status);
  const mine = async (tok: string | null, body?: object) => {
    const r = await (body ? mineRoute.POST : mineRoute.GET)(new NextRequest("https://merlin.example.com/api/visitors/mine", { method: body ? "POST" : "GET", headers: { ...(tok ? { cookie: `rn_table=${tok}` } : {}), "content-type": "application/json", origin: "https://merlin.example.com" }, ...(body ? { body: JSON.stringify(body) } : {}) }), undefined as never);
    return { status: r.status, j: (r.status === 404 ? null : await r.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const me = async (id: string) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return t.tableInternals.memberIndex(seed, s).byId.get(id)!; };
  const rows = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any

  /* 4. off, then on */
  const offLine = await lineRoute.GET(new NextRequest("https://merlin.example.com/api/visitors/script"));
  check("off by default: every address answers 404, no table is made and nothing is said of it", (await hit({ k: KEY, p: "ana-asks", z: EASTERN })) === 404 && offLine.status === 404 && (await mine("tok-m_ana")).status === 404 && (await Tick.visitorsTick()) === 0 && (await R.visitorFacts(await me("m_ana"))) === null && (await R.lookingReasons()).size === 0);
  Object.assign(process.env, { DATABASE_URL: url });
  check("a database alone does not turn it on, nor does the build or the worker", !Env.visitorsOn() && !Env.visitorsOn({ RN_VISITORS: "1", DATABASE_URL: url, NEXT_PHASE: "phase-production-build" }) && !Env.visitorsOn({ RN_VISITORS: "1", DATABASE_URL: url, RN_ROLE: "worker" }) && (await Tick.visitorsTick()) === 0 && (await rows("SELECT to_regclass('visitor_days') AS t"))[0].t === null);
  process.env.RN_VISITORS = "1";

  /** What the fake sources say of each address, and what they were asked. */
  const nets = new Map<string, C.Network | null>();
  const firms = new Map<string, { sites: string[]; credits: number } | null>();
  const asked = { net: [] as string[], paid: [] as string[] };
  const fake: Sources = {
    network: async (a) => (asked.net.push(a), nets.has(a) ? nets.get(a)! : net("AS64502 Comcast Cable")),
    company: async (a) => (asked.paid.push(a), firms.has(a) ? firms.get(a)! : { sites: [], credits: 0 }),
  };
  useSources(fake);
  nets.set(A(1), net("AS64500 Fernhill Data, Inc."));
  nets.set(A(2), net("AS64501 Northwind Labs LLC"));
  firms.set(A(2), { sites: ["northwindlabs.example"], credits: 5 });
  nets.set(A(3), net("AS64510 Harbor Works LLC"));
  firms.set(A(3), { sites: ["someoneelse.example"], credits: 5 });
  nets.set(A(4), net("AS64511 Coastline Tools Inc", null, "California"));
  nets.set(A(5), net("AS64512 Line", "office.benfirm-made-up.co"));
  nets.set(A(6), net("AS64513 Line", "gw.larkspur.example"));

  const early = await mine("tok-m_cat");
  const offEarly = await mine("tok-m_cat", { op: "place", id: "profile", on: false });
  check("a profile linked a moment ago shows on, and can be turned off at once", early.j.places[0].on === true && early.j.places[0].status === "waiting" && offEarly.status === 200 && offEarly.j.places[0].status === "off", [early, offEarly]);
  await mine("tok-m_cat", { op: "place", id: "profile", on: true });
  await S.syncProfiles();
  const key = (await S.profilesKey())!;
  const site = (await S.siteByKey(key))!;
  check("the profiles that count are those members linked to Merlin themselves", (await rows("SELECT slug, fn FROM visitor_pages ORDER BY slug")).map((r) => `${r.slug}:${r.fn}`).join() === "ana-asks:Finance,ben-books:Finance,cat-counts:Finance");
  const H = (slug: string, zone = EASTERN) => ({ k: key, p: slug, z: zone });
  const line = await lineRoute.GET(new NextRequest("https://merlin.example.com/api/visitors/script"));
  check("on, the line's script is served to any site", line.status === 200 && /javascript/.test(line.headers.get("content-type") ?? "") && line.headers.get("cross-origin-resource-policy") === "cross-origin");
  check("only the registered site may send: another page, no page, a made-up key are refused", (await hit(H("ana-asks"), { origin: "https://evil.example" })) === 403 && (await hit(H("ana-asks"), { origin: null })) === 403 && (await hit({ ...H("ana-asks"), k: KEY })) === 403);
  check("a big or broken body is refused", (await hit("x".repeat(C.BODY_MAX + 1))) === 413 && (await hit("{")) === 400 && (await hit("[]")) === 400);
  const before = asked.net.length;
  check("Global Privacy Control, Do Not Track and bots get the same quiet answer, and nothing is asked", (await hit(H("ana-asks"), { headers: { "sec-gpc": "1" } })) === 204 && (await hit(H("ana-asks"), { headers: { dnt: "1" } })) === 204 && (await hit(H("ana-asks"), { headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" } })) === 204 && asked.net.length === before);
  let last = 0;
  for (let i = 0; i < 31; i++) last = await hit(H("ana-asks", "Europe/London"), { ip: "198.51.100.254" });
  check("one address is held to 30 views a minute", last === 429);
  const cors = await hitRoute.POST(new NextRequest("https://merlin.example.com/api/visitors", { method: "POST", body: JSON.stringify(H("ana-asks")), headers: { "user-agent": UA, "x-forwarded-for": A(1), origin: "https://revenuenomad.com" } }));
  check("a real view from the site's own page is taken, and the answer says nothing", cors.status === 204 && (await cors.text()) === "" && cors.headers.get("set-cookie") === null);
  for (let i = 0; i < 50 && !asked.net.includes(A(1)); i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 50));
  await S.flushVisitors();
  check("it is kept as a company, a page and a day", JSON.stringify((await rows("SELECT day::text AS day, company, slug, fn, page, n FROM visitor_days"))) === JSON.stringify([{ day: T0, company: "fernhill.example", slug: "ana-asks", fn: "Finance", page: "profile", n: 1 }]), await rows("SELECT * FROM visitor_days"));

  /* 5. the address */
  const visit = async (a: string, slug: string, at = NOW, zone = EASTERN) => S.noteVisit(site, { key, slug, page: "profile", zone }, a, at);
  const count = async (what: string) => (await S.flushVisitors(), Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = $1", [what]))[0].n));
  const zones = asked.net.length;
  await visit(A(20), "ana-asks", NOW, "Europe/Paris");
  await visit("10.1.2.3", "ana-asks");
  await visit(A(21), "nobody-here");
  check("outside the United States, a private address and a profile Merlin does not know are never looked up", asked.net.length === zones);
  await visit(A(4), "ana-asks");
  check("an address in California is never sent to the paid source", asked.net.includes(A(4)) && !asked.paid.includes(A(4)) && (await count("ruled:california")) === 1);
  await visit(A(3), "ana-asks");
  check("a paid answer on its own is counted as unconfirmed and shown to nobody", asked.paid.includes(A(3)) && (await count("unconfirmed")) === 1 && (await rows("SELECT 1 FROM visitor_days WHERE company LIKE 'someone%'")).length === 0);
  await visit(A(2), "ana-asks");
  check("both sources agreeing is a company", (await S.flushVisitors(), (await rows("SELECT 1 FROM visitor_days WHERE company = 'northwindlabs.example'")).length) === 1);
  await visit(A(5), "ana-asks");
  check("another member's firm is a peer looking, never a client", (await count("ruled:peer")) === 1 && (await rows("SELECT 1 FROM visitor_days WHERE company LIKE 'benfirm%'")).length === 0);
  const askedOf = (a: string) => asked.net.filter((x) => x === a).length;
  await visit(A(2), "ben-books");
  check("one address is asked about once", askedOf(A(2)) === 1 && asked.paid.filter((x) => x === A(2)).length === 1);
  nets.set("2001:db8:5:6::1", net("AS64514 Office Example LLC"));
  await visit("2001:db8:5:6::1", "ana-asks");
  check("an IPv6 address is asked of the free source alone", asked.net.includes("2001:db8:5:6::1") && !asked.paid.some((a) => a.includes(":")));
  useSources({ network: async (a) => { throw new Error(`no answer for ${a}`); }, company: async () => null });
  await visit(A(30), "ana-asks", NOW - 20 * 60_000);
  useSources(fake);
  await visit(A(31), "ana-asks", NOW - 19 * 60_000);
  check("a source that breaks rests for 10 minutes, and the visit is dropped", !asked.net.includes(A(31)) && (await count("later")) === 2);
  await visit(A(31), "ana-asks", NOW - 8 * 60_000);
  check("then it is asked again", asked.net.includes(A(31)));
  const everything: string[] = [];
  for (const { table_name } of await rows("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")) everything.push(JSON.stringify(await rows(`SELECT * FROM "${table_name}"`)));
  const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? files(path.join(d, f)) : [path.join(d, f)]));
  for (const f of files(dir)) everything.push(readFileSync(f, "latin1"));
  const leak = /203\.0\.113|198\.51\.100|2001:db8/;
  check("the address is in no table and no file", !leak.test(everything.join("\n")));
  check("and in no log line, with RN_LOG_IP_HEADERS on and a source that throws it back", !leak.test(said.join("\n")), said.filter((x) => leak.test(x)).slice(0, 2));

  /* 6. limits */
  const later = NOW;
  const paid0 = asked.paid.length;
  const used = Number((await rows("SELECT n FROM visitor_counts WHERE what = 'hits' AND day = $1", [T0]))[0].n);
  check("a hit counts as one, a miss as none", used === 2 && (await count("credits")) === 10, used);
  for (const [i, a] of [40, 41, 42].entries()) (nets.set(A(a), net(`AS6460${i} Example Maker ${i} LLC`)), firms.set(A(a), { sites: [`examplemaker${i}.example`], credits: 5 }));
  process.env.RN_VISITORS_HITS_DAY = "3";
  await Promise.all([visit(A(40), "ana-asks", later), visit(A(41), "ana-asks", later), visit(A(42), "ana-asks", later)]);
  check("the day's limit on paid answers holds, with three asked at once", asked.paid.length === paid0 + 1);
  process.env.RN_VISITORS_HITS_DAY = "50";
  process.env.RN_VISITORS_HITS_MONTH = "3";
  await visit(A(41), "ana-asks", later);
  check("so does the month's", asked.paid.length === paid0 + 1);
  delete process.env.RN_VISITORS_HITS_DAY;
  delete process.env.RN_VISITORS_HITS_MONTH;
  check("unset, they are 20 a day and 200 a month: 1,000 credits", JSON.stringify(S.paidLimits({})) === JSON.stringify({ day: 20, month: 200 }) && S.paidLimits({ RN_VISITORS_HITS_DAY: "0" }).day === 0 && S.paidLimits({ RN_VISITORS_HITS_DAY: "lots" }).day === 20);
  const month = new Date(later).toISOString().slice(0, 7);
  await t.tableInternals.mutate((d) => void ((d as { spend?: unknown }).spend = { months: { [month]: { runs: { r1: 9_999 } } } }));
  await visit(A(41), "ana-asks", later);
  check("when the month's brake on paid lookups has stopped, this stops too", asked.paid.length === paid0 + 1);
  await t.tableInternals.mutate((d) => void delete (d as { spend?: unknown }).spend);
  await visit(A(41), "ana-asks", later);
  check("and goes on when it lifts", asked.paid.length === paid0 + 2);
  const firstAsk = askedOf(A(1));
  await visit(A(1), "ana-asks", NOW + 29 * DAY);
  const at29 = askedOf(A(1));
  await visit(A(1), "ana-asks", NOW + 31 * DAY);
  check("an answer is used for 30 days, then asked anew", S.ASK_AGAIN_DAYS === 30 && at29 === firstAsk && askedOf(A(1)) === firstAsk + 1);
  await S.flushVisitors();
  await db.query("DELETE FROM visitor_days WHERE day > $1::date", [T0]);
  await db.query("DELETE FROM visitor_days WHERE company LIKE 'examplemaker%'");

  /* 7. who sees what */
  await visit(A(1), "ben-books");
  await visit(A(6), "ana-asks");
  await S.flushVisitors();
  const v1 = (await mine("tok-m_ana")).j;
  const by = (v: any, name: string) => v.mine.find((r: any) => r.name === name); // eslint-disable-line @typescript-eslint/no-explicit-any
  check("the member sees who looked at their own profile", by(v1, "Fernhill Data")?.website === "fernhill.example" && !!by(v1, "Fernhill Data")?.id && v1.mine.length === 3 && v1.places[0].status === "working" && v1.places[0].linked, v1);
  const locked = v1.mine.find((r: any) => r.locked); // eslint-disable-line @typescript-eslint/no-explicit-any
  check("a company locked for them is sent with no name and no website", !!locked && locked.name === null && locked.website === null && !JSON.stringify(v1).toLowerCase().includes("larkspur"), locked);
  check("two fractionals looked at: nobody else is told", (await mine("tok-m_cat")).j.others.length === 0 && (await R.lookingReasons()).size === 0);
  await visit(A(1), "cat-counts");
  await S.flushVisitors();
  const cat = (await mine("tok-m_cat")).j;
  const danView = (await mine("tok-m_dan")).j;
  check("the third one tells every fractional of that function how many, and never whose pages", v1.others.length === 0 && cat.others.length === 1 && cat.others[0].people === 3 && !/ana|ben|slug|m_/.test(JSON.stringify(cat.others)) && danView.others.length === 0, [cat.others, danView.others]);
  check("the reason for Crystal Ball is there, by function and count", JSON.stringify([...(await R.lookingReasons())]) === JSON.stringify([["c_fern", [{ fn: "Finance", people: 3, days: 7 }]]]));
  check("signed out, nobody sees anything", (await mine(null)).status === 401);

  const told = await Tick.visitorsTick(NOW);
  await settled();
  const post = slack.find((x) => /Fernhill/.test(x.text));
  check("Slack: one post for each company they can see, to the member who connected Slack", told === 2 && slack.length === 2 && !!post && /Fernhill Data looked at you\./.test(post.text) && /look=/.test(post.raw) && /Write a note/.test(post.raw), slack.map((x) => x.text));
  check("a locked company is never named in Slack, and neither is a person", !/larkspur/i.test(JSON.stringify(slack)) && !/Ben Books|Cat Counts|ben-books/.test(JSON.stringify(slack)));
  check("the same company is told once a day", (await Tick.visitorsTick(NOW + 60_000)) === 0 && slack.length === 2);

  check("Wrong company is only for one that was shown", (await mine("tok-m_ana", { op: "wrong", website: "never.example" })).status === 400);
  const w = await mine("tok-m_ana", { op: "wrong", website: "fernhill.example" });
  check("Wrong company hides it for that member, and for them alone", w.status === 200 && !by(w.j, "Fernhill Data") && !!by((await mine("tok-m_ben")).j, "Fernhill Data"));
  const n1 = askedOf(A(1));
  await visit(A(1), "ana-asks");
  check("and that answer is not used again", (await rows("SELECT n FROM visitor_days WHERE company = 'fernhill.example' AND slug = 'ana-asks' AND day = $1", [T0]))[0].n === 1 && askedOf(A(1)) === n1);

  const benAt = async () => (await rows("SELECT coalesce(sum(n), 0)::int AS n FROM visitor_days WHERE slug = 'ben-books' AND company = 'northwindlabs.example'"))[0].n;
  const ben0 = await benAt();
  await visit(A(2), "ben-books");
  const offNow = await mine("tok-m_ben", { op: "place", id: "profile", on: false });
  await visit(A(2), "ben-books");
  await S.flushVisitors();
  check("Off stops at once, a visit on its way included, and no longer counts for others", offNow.j.places[0].status === "off" && (await benAt()) === ben0 && (await mine("tok-m_cat")).j.others.length === 0);
  await S.syncProfiles();
  check("the list of profiles made again leaves Off off", (await mine("tok-m_ben")).j.places[0].status === "off");
  await mine("tok-m_ben", { op: "place", id: "profile", on: true });

  check("a member's own website waits for its own switch", (await mine("tok-m_ana", { op: "site", website: "anaasks.example" })).status === 400 && !(await mine("tok-m_ana")).j.sites);
  process.env.RN_VISITORS_SITES = "1";
  const s1 = await mine("tok-m_ana", { op: "site", website: "https://www.AnaAsks.example/home" });
  const placeA = s1.j.places.find((p: any) => p.kind === "website"); // eslint-disable-line @typescript-eslint/no-explicit-any
  check("on, any form of the website is taken, once, with its line to paste", placeA?.website === "anaasks.example" && placeA.status === "waiting" && placeA.line === `<script async src="https://merlin.example.com/api/visitors/script" data-site="${placeA.id}"></script>` && (await mine("tok-m_ana", { op: "site", website: "anaasks.example" })).j.places.length === 2);
  check("Revenue Nomad's site is nobody's own, and the limit of 3 is said", (await mine("tok-m_ana", { op: "site", website: "revenuenomad.com" })).status === 400 && (await mine("tok-m_ana", { op: "site", website: "two.example" })).status === 200 && (await mine("tok-m_ana", { op: "site", website: "three.example" })).status === 200 && (await mine("tok-m_ana", { op: "site", website: "four.example" })).j.error === `You can add up to ${C.SITES_MAX} websites.`);
  check("Undo brings a company back", !!by((await mine("tok-m_ana", { op: "right", website: "fernhill.example" })).j, "Fernhill Data"));
  await mine("tok-m_ana", { op: "wrong", website: "fernhill.example" });
  check("nobody turns another member's website off", (await mine("tok-m_ben", { op: "place", id: placeA.id, on: false })).status === 400);
  const own1 = (await S.siteByKey(placeA.id))!;
  for (const [d, page] of [[4, "home"], [2, "about"], [0, "pricing"]] as const) await S.noteVisit(own1, { key: own1.key, slug: "", page, zone: EASTERN }, A(6), NOW - d * DAY);
  await S.flushVisitors();
  const an = (await mine("tok-m_ana")).j.mine.find((r: any) => r.locked); // eslint-disable-line @typescript-eslint/no-explicit-any
  check("the website and the profile of one member are one trail", an.dayCount === 3 && an.back === true && an.days[0].pages.join() === "profile,pricing", an);
  check("a new website counts for its owner at once and for others only after a week", !R.siteLine("o", "k").includes("undefined") && (await rows("SELECT 1 FROM visitor_days WHERE key = $1", [own1.key])).length === 3 && (await R.lookingReasons()).get("c_lark") === undefined);

  await S.flushVisitors();
  const card = (await S.visitorCounts(30, NOW)).find((d) => d.day === T0)!;
  check("the scorecard counts visits, why one named nobody, confirmed, unconfirmed and credits", card.visits > 10 && card.confirmed > 4 && card.unconfirmed === 1 && card.ruled.california === 1 && card.ruled.peer === 1 && card.credits === 25 && card.hits === 5, card);
  const adminRoute = await import("../app/api/admin/visitors/route");
  const adm = async (tok: string, more = "") => { const r = await adminRoute.GET(new NextRequest("https://merlin.example.com/api/admin/visitors", { headers: { cookie: `rn_table=${tok}${more}` } }), undefined as never); return { status: r.status, text: await r.text() }; };
  const sc = await adm("tok-m_own");
  check("the admin's scorecard holds counts and the site's line, and no company or member", sc.status === 200 && JSON.parse(sc.text).days.length > 0 && JSON.parse(sc.text).line.includes('data-profiles="/operators/"') && !/fernhill|larkspur|m_ana/.test(sc.text) && (await adm("tok-m_ana")).status === 403 && (await adm("tok-m_own", "; rn_as_member=1")).status === 403, sc);
  said.length = 0;
  await S.sayVisitorDay(NOW + DAY);
  await S.sayVisitorDay(NOW + DAY);
  check("and says the day in one log line, once, naming no company and no member", said.length === 1 && /^visitors day=.* visits=\d+ confirmed=\d+ unconfirmed=1 .*credits=25$/.test(said[0]) && !/example|m_/.test(said[0]), said);

  check("closing an account takes its websites, their days and its answers at once", (await S.wipeVisitors("m_ana")) && (await rows("SELECT 1 FROM visitor_sites WHERE member = 'm_ana' UNION ALL SELECT 1 FROM visitor_wrong WHERE member = 'm_ana' UNION ALL SELECT 1 FROM visitor_told WHERE member = 'm_ana'")).length === 0 && (await rows("SELECT 1 FROM visitor_days WHERE key = $1", [own1.key])).length === 0);
  await db.query("INSERT INTO visitor_days SELECT $1::date, 'old.example', key, slug, fn, page, n FROM visitor_days WHERE company = 'larkspur.example' LIMIT 1", [back(60)]);
  await db.query("INSERT INTO visitor_days SELECT $1::date, 'kept.example', key, slug, fn, page, n FROM visitor_days WHERE company = 'larkspur.example' LIMIT 1", [back(59)]);
  await db.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ('v_gone', 'website', 'm_nobody', 'gone.example', now())");
  delete process.env.RN_VISITORS;
  await S.sweepVisitors(NOW, 0);
  check("with the switch off again, what is past 60 days or belongs to nobody still goes", (await rows("SELECT company FROM visitor_days WHERE company IN ('old.example', 'kept.example')")).map((r) => r.company).join() === "kept.example" && (await rows("SELECT 1 FROM visitor_sites WHERE key = 'v_gone'")).length === 0);
  check("and the page, the line and the visits answer 404", (await mine("tok-m_ana")).status === 404 && (await hit(H("ana-asks"))) === 404);
  process.env.RN_VISITORS = "1";
  process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
  said.length = 0;
  check("Postgres away: a visit is dropped, the page says try again, and nothing throws", [403, 204].includes(await hit(H("ana-asks"))) && (await mine("tok-m_ana")).status === 503 && (await Tick.visitorsTick(NOW + 2 * DAY)) === 0 && !leak.test(said.join("\n")));
} finally {
  useSources(null);
  process.env.DATABASE_URL = "";
  await (await import("../lib/db/pool")).closePool();
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
  await admin.end();
  rmSync(dir, { recursive: true, force: true });
}
process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
