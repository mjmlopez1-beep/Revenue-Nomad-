/**
 * Checks of Pilot metrics' Usage and Data freshness (lib/funnel.ts, lib/visits.ts, the Health block
 * in app/post/AdminHealth.tsx). In process on made-up data: every number is checked exactly. No
 * server, no network.
 *
 *   npx tsx scripts/test-funnel.mts      exits 1 on any failure
 *
 * Covered: the visit counter (middleware.ts and lib/visits.ts): a public page view by a browser that
 * isn't signed in adds 1 to today's total, a signed-in browser, a prefetch, a background data
 * request, a POST and a crawler add nothing, and the file holds daily totals only (no address, no
 * browser, no page, no cookie); the usage funnel on a fixture with known counts (visits, sign-ups,
 * first open from every record of it, first pipeline add counted only after an open, trial to paid,
 * active on 2 or more days, active in the last 7 days; 7 days, 30 days and all time; a removed
 * member and a future day left out); freshness (newest and oldest fact, companies with a fact from
 * the last 90 days, open roles and the newest posting); and in lib/table.ts on a made-up seed: a
 * member's day on Merlin counted once a UTC day (touch), the first company open written once
 * (companyOpened, and a locked company's lockedView), the numbers in the admin's view, and no
 * Usage or Freshness for a member, for an admin seeing it as a member, or signed out; no name or
 * email anywhere in them; the Health block's markup.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// The admin page imports stylesheets: in this process a stylesheet is nothing.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const dir = mkdtempSync(path.join(tmpdir(), "rn-funnel-"));
const DAY = 24 * 60 * 60 * 1000;
const REAL_NOW = Date.now();
const ago = (days: number) => new Date(REAL_NOW - days * DAY).toISOString();

/* ---------- the made-up seed and state for lib/table.ts ---------- */

const seed = {
  builtAt: ago(10),
  members: [
    { id: "m_admin", name: "Avery Admin", email: "admin-funnel@example.com", title: "Admin", token: "tok-admin-funnel" },
    { id: "m_bob", name: "Bobby Returner", email: "bob-funnel@example.com", title: "Fractional CFO", token: "tok-bob-funnel" },
  ],
  companies: [
    { id: "c_alpha", fields: { name: "Alphaquill Systems", website: "alphaquill.example", hq: "Austin, TX", industry: "SaaS" } },
    { id: "c_beta", fields: { name: "Betamoor Freight", website: "betamoor.example", hq: "Tulsa, OK", industry: "Logistics" } },
    { id: "c_gamma", fields: { name: "Gammaridge Labs", website: "gammaridge.example", hq: "Denver, CO" } },
  ],
  engagements: [
    { id: "e_alpha", companyId: "c_alpha", fields: { source: "Seat scan", function: "Finance", role: "Fractional CFO", type: "Fractional", status: "Active", start: "2025-03", end: "Ongoing" }, verified: false, addedAt: "2025-03-01T00:00:00.000Z" },
    { id: "e_beta_open", companyId: "c_beta", fields: { source: "Demand scan", function: "Marketing", role: "Fractional CMO", status: "Open role", posting: "https://betamoor.example/jobs/cmo" }, verified: false },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    members: [
      { id: "m_nora", name: "Nora Newcomer", email: "nora-funnel@example.com", title: "Fractional CMO", token: "tok-nora-funnel", at: ago(0.01) },
      { id: "m_olly", name: "Olly Oldtimer", email: "olly-funnel@example.com", title: "Fractional COO", token: "tok-olly-funnel", at: ago(40) },
    ],
    // Bob was on Merlin on 4 days, the last long ago: his next visit is his 5th day.
    ledger: [],
    visitDays: { m_bob: { n: 4, last: "2020-01-01" }, m_olly: { n: 2, last: ago(20).slice(0, 10) } },
    values: { "c_gamma.employees": { value: "11–50", by: "m_bob", at: ago(10), status: "live" } },
    profiles: { m_nora: { title: "Fractional CMO", onboarded: true }, m_olly: { title: "Fractional COO", onboarded: true }, m_bob: { title: "Fractional CFO", onboarded: true } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-funnel@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
});
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_BILLING"]) delete process.env[k];

async function main() {
  /* ---------- the visit counter ---------- */
  const V = await import("../lib/visits");
  const { middleware } = await import("../middleware");
  const { NextRequest } = await import("next/server");
  const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
  const IP = "203.0.113.77";
  const req = (p: string, headers: Record<string, string> = {}, method = "GET") => new NextRequest(`https://post.example.com${p}`, { method, headers: { "user-agent": BROWSER, "x-forwarded-for": IP, ...headers } });
  const today = new Date().toISOString().slice(0, 10);

  check("no visits file before anything is counted", !existsSync(V.visitsPath()));
  check("readVisits with no file: no days", same(await V.readVisits(), { days: {} }));
  // Counted: the landing page and a public page, by a browser that isn't signed in.
  middleware(req("/", { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" }));
  middleware(req("/rates/cmo?utm_source=newsletter", { referer: "https://news.example.com/a" }));
  // Not counted: signed in, a prefetch, a background data request, a POST, a crawler, no browser name.
  middleware(req("/", { cookie: "rn_table=tok-nora-funnel" }));
  middleware(req("/privacy", { "next-router-prefetch": "1" }));
  middleware(req("/privacy", { purpose: "prefetch" }));
  middleware(req("/terms", { rsc: "1" }));
  middleware(req("/terms?_rsc=1x2y3"));
  middleware(req("/rates", { "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" }));
  middleware(req("/rates", { accept: "text/x-component" }));
  middleware(req("/", {}, "POST"));
  middleware(req("/", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }));
  middleware(new NextRequest("https://post.example.com/", { headers: {} }));
  await V.flushVisits();
  const raw = readFileSync(V.visitsPath(), "utf8");
  check("two public page views counted for today", same(JSON.parse(raw), { days: { [today]: 2 } }), raw);
  // The decision itself, case by case.
  const pv = (h: Record<string, string>, signedIn = false, method = "GET") => V.isPublicPageView({ method, signedIn, header: (n) => h[n] ?? null });
  check("a browser that isn't signed in: a visit", pv({ "user-agent": BROWSER }));
  check("a page load the browser marks as a document: a visit", pv({ "user-agent": BROWSER, "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" }));
  check("a fetch from the page (sec-fetch-dest empty): not a visit", !pv({ "user-agent": BROWSER, "sec-fetch-dest": "empty" }));
  check("signed in: not a visit", !pv({ "user-agent": BROWSER }, true));
  check("a prefetch (sec-purpose): not a visit", !pv({ "user-agent": BROWSER, "sec-purpose": "prefetch;prerender" }));
  check("a background data request: not a visit", !pv({ "user-agent": BROWSER, rsc: "1" }));
  check("a background data request by its address (?_rsc=): not a visit", !V.isPublicPageView({ method: "GET", signedIn: false, rsc: true, header: (n) => (n === "user-agent" ? BROWSER : null) }));
  check("a HEAD request: not a visit", !pv({ "user-agent": BROWSER }, false, "HEAD"));
  check("a link preview: not a visit", !pv({ "user-agent": "Slackbot-LinkExpanding 1.0" }));

  // No personal data: only days and counts, nothing from the request.
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  check("the visits file has one key, days", same(Object.keys(parsed), ["days"]));
  check("every day key is a UTC day and every count a whole number", Object.entries(parsed.days as Record<string, unknown>).every(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isInteger(v)));
  for (const bit of [IP, "203.0.113", "Safari", "Mozilla", "rates", "cmo", "utm", "newsletter", "news.example.com", "tok-nora", "rn_table", "Googlebot"]) check(`the visits file holds nothing like "${bit}"`, !raw.includes(bit));
  // More counts on the same day add up; a day already on file keeps its count.
  V.countVisit();
  V.countVisit();
  V.countVisit(Date.parse("2026-01-05T23:59:59.000Z"));
  await V.flushVisits();
  check("counts add up by day", same((await V.readVisits()).days, { [today]: 4, "2026-01-05": 1 }));
  check("a flush with nothing waiting writes nothing new", (await V.flushVisits(), same((await V.readVisits()).days, { [today]: 4, "2026-01-05": 1 })));
  // A damaged entry is dropped when read, never shown.
  writeFileSync(V.visitsPath(), JSON.stringify({ days: { [today]: 4, "2026-01-05": 1, "not a day": 9, "2026-01-06": "x", "2026-01-07": -3 }, ip: IP }));
  check("readVisits keeps only days with whole counts", same((await V.readVisits()).days, { [today]: 4, "2026-01-05": 1 }));
  V.countVisit();
  await V.flushVisits();
  const rewritten = readFileSync(V.visitsPath(), "utf8");
  check("a write keeps daily totals only", same(JSON.parse(rewritten), { days: { [today]: 5, "2026-01-05": 1 } }) && !rewritten.includes(IP), rewritten);

  /* ---------- the usage funnel on a fixture with known counts ---------- */
  process.env.RN_BILLING = "1";
  const F = await import("../lib/funnel");
  const NOW = Date.parse("2026-12-07T12:00:00.000Z");
  const M = (id: string, at: string) => ({ id, name: `Name ${id}`, email: `${id}@example.com`, title: "Fractional CMO", token: `tok-${id}`, at });
  const fixture = {
    members: [M("a1", "2026-12-06T09:00:00.000Z"), M("a2", "2026-12-02T09:00:00.000Z"), M("a3", "2026-11-25T09:00:00.000Z"), M("a4", "2026-11-10T09:00:00.000Z"), M("a5", "2026-09-01T09:00:00.000Z"), M("a6", "2026-12-07T09:00:00.000Z"), M("a7", "2026-12-03T09:00:00.000Z")],
    ledger: [
      { memberId: "a3", delta: -2, reason: "unlock", ref: "c_x.identity", at: "2026-11-25T10:00:00.000Z" },
      // An unlock taken back is no open (it is still a day a7 did something).
      { memberId: "a7", delta: -2, reason: "unlock", ref: "c_y.identity", at: "2026-12-03T10:00:00.000Z", undone: true },
      // A paid seat fact is not a company open.
      { memberId: "a4", delta: -1, reason: "unlock", ref: "e_z.posting", at: "2026-12-05T08:00:00.000Z" },
    ],
    values: {},
    verifications: {},
    unlocks: {},
    signals: [{ memberId: "a3", name: "wall", where: "zero_credits", at: "2026-11-27T10:00:00.000Z" }],
    profiles: {},
    follows: {},
    referralPaid: [],
    reportLog: [],
    held: [],
    benchRates: [],
    notMine: {},
    seen: { a4: "2026-12-05T10:00:00.000Z" },
    firstOpen: { a1: "2026-12-06T10:00:00.000Z" },
    lockedViews: [{ memberId: "a2", companyId: "c_q", day: "2026-12-02" }],
    planOpens: { a5: { c_p: "2026-09-02T10:00:00.000Z" } },
    visitDays: { a1: { n: 3, last: "2026-12-06" }, a2: { n: 1, last: "2026-12-02" }, a5: { n: 5, last: "2026-11-01" } },
    pipeline: { a1: { entries: [{}], intros: [] }, a3: { entries: [{}], intros: [] }, a4: { entries: [{}], intros: [] }, a5: { entries: [{}, {}], intros: [] }, a2: { entries: [], intros: [] } },
    billing: {
      members: {
        a1: { trialStartedAt: "2026-11-20T00:00:00.000Z", trialEndsAt: "2026-12-04T00:00:00.000Z", paidSince: "2026-12-04T00:00:00.000Z", proUntil: "2027-01-04T00:00:00.000Z" },
        a2: { trialStartedAt: "2026-12-02T00:00:00.000Z", trialEndsAt: "2026-12-16T00:00:00.000Z" },
        a4: { trialStartedAt: "2026-11-10T00:00:00.000Z", trialEndsAt: "2026-11-24T00:00:00.000Z", paidSince: "2026-11-24T00:00:00.000Z", proUntil: "2026-11-30T00:00:00.000Z" },
        a5: { trialStartedAt: "2026-09-01T00:00:00.000Z", trialEndsAt: "2026-09-15T00:00:00.000Z", paidSince: "2026-09-15T00:00:00.000Z", proUntil: "2027-03-01T00:00:00.000Z" },
        a6: { trialStartedAt: "2026-12-07T00:00:00.000Z", trialEndsAt: "2026-12-21T00:00:00.000Z" },
      },
      events: [],
      payments: [],
      ended: [],
    },
    scan: { lastRunAt: null, sources: [], roles: {} },
    digest: { lastSentAt: null, sent: 0, members: {} },
    flags: {},
    companies: [],
    engagements: [],
    contacts: [],
  };
  const visits = { "2026-12-07": 10, "2026-12-01": 5, "2026-11-30": 1, "2026-11-20": 7, "2026-11-07": 4, "2026-10-01": 3, "2026-12-08": 99 };
  type FState = Parameters<typeof F.usageFunnel>[0]["s"];
  const u = F.usageFunnel({ s: fixture as unknown as FState, nowMs: NOW, isMember: (id) => id !== "a6", visits });
  check("windows start on the right UTC days", same(u.from, { d7: "2026-12-01", d30: "2026-11-08", all: null }), u.from);
  const row = (k: string) => u.rows.find((r) => r.key === k);
  const want: Record<string, [number, number, number, string | null]> = {
    visits: [15, 23, 30, null],
    signups: [3, 5, 6, "visits"],
    opened: [2, 3, 4, "signups"],
    pipeline: [1, 2, 3, "opened"],
    trial: [2, 3, 4, "signups"],
    paid: [1, 1, 2, "trial"],
    days2: [1, 2, 3, "signups"],
    active7: [3, 4, 4, "signups"],
  };
  check("the rows in order", same(u.rows.map((r) => r.key), Object.keys(want)), u.rows.map((r) => r.key));
  for (const [k, [d7, d30, all, of]] of Object.entries(want)) {
    const r = row(k);
    check(`${r?.label ?? k}: ${d7}, ${d30} and ${all}, out of ${of ?? "nothing"}`, !!r && same(r.n, { d7, d30, all }) && r.of === of, r);
  }
  check("the labels are plain", same(u.rows.map((r) => r.label), ["Visits", "Sign-ups", "Opened a company", "Added to the pipeline", "Started a trial", "On a paid plan", "Active on 2 or more days", "Active in the last 7 days"]));
  check("openedMembers: firstOpen, planOpens, a company unlock and a locked view, never an undone unlock or a seat's fact", same([...F.openedMembers(fixture as unknown as FState)].sort(), ["a1", "a2", "a3", "a5"]));
  check("no name, email or member id in the funnel", !/Name a|@example|"a\d"/.test(JSON.stringify(u)));
  // With billing off nobody is on a paid plan.
  delete process.env.RN_BILLING;
  const off = F.usageFunnel({ s: fixture as unknown as FState, nowMs: NOW, isMember: (id) => id !== "a6", visits });
  check("billing off: no paid plans", same(off.rows.find((r) => r.key === "paid")!.n, { d7: 0, d30: 0, all: 0 }));
  const empty = F.usageFunnel({ s: { ...fixture, members: [] } as unknown as FState, nowMs: NOW, isMember: () => true, visits: {} });
  check("an empty state: every count 0", empty.rows.every((r) => same(r.n, { d7: 0, d30: 0, all: 0 })));

  /* ---------- freshness ---------- */
  const fr = F.freshness({
    nowMs: NOW,
    companies: ["c1", "c2", "c3", "c4"],
    facts: [
      { companyId: "c1", at: "2026-12-01T00:00:00.000Z" },
      { companyId: "c2", at: "2026-06-01T00:00:00.000Z" },
      { companyId: "c2", at: "2025-01-15T00:00:00.000Z" },
      { companyId: null, at: "2026-12-05T00:00:00.000Z" },
      { companyId: "c9", at: "2026-12-02T00:00:00.000Z" },
      { companyId: "c3", at: "not a date" },
      { companyId: "c4", at: "2027-01-01T00:00:00.000Z" },
      { companyId: "c4", at: "2026-09-08T12:00:00.000Z" },
    ],
    openRoles: [{ posted: "2026-11-30T00:00:00.000Z" }, { posted: null }, { posted: "2026-12-06T08:00:00.000Z" }, { posted: "2027-02-01T00:00:00.000Z" }],
  });
  check("freshness: facts, newest, oldest, fresh companies, open roles and newest posting", same(fr, { facts: 6, newest: "2026-12-05T00:00:00.000Z", oldest: "2025-01-15T00:00:00.000Z", companies: 4, fresh90: 2, openRoles: 4, newestPosting: "2026-12-06T08:00:00.000Z" }), fr);
  check("freshness with nothing on file", same(F.freshness({ nowMs: NOW, companies: [], facts: [], openRoles: [] }), { facts: 0, newest: null, oldest: null, companies: 0, fresh90: 0, openRoles: 0, newestPosting: null }));

  /* ---------- lib/table.ts on the made-up seed ---------- */
  const T = await import("../lib/table");
  // Return visits: a member's day on Merlin counts once a UTC day.
  await T.touch("tok-nora-funnel");
  await T.touch("tok-nora-funnel");
  await T.touch("tok-bob-funnel");
  await T.touch("tok-bob-funnel");
  await T.touch("tok-nobody");
  let s = await T.loadState();
  check("a first visit: day 1", same(s.visitDays?.m_nora, { n: 1, last: today }), s.visitDays?.m_nora);
  check("a new day: one more day, counted once however often they come", same(s.visitDays?.m_bob, { n: 5, last: today }), s.visitDays?.m_bob);
  check("an unknown token counts nothing", Object.keys(s.visitDays ?? {}).sort().join() === "m_bob,m_nora,m_olly");

  // First open: written once a member, never changed by later opens.
  const noraView = await T.buildView("tok-nora-funnel");
  const pub = noraView.companies.map((c) => c.id);
  check("the member's table has the companies", pub.length === 3, pub);
  check("no first open before one", !s.firstOpen?.m_nora);
  await T.perform("tok-nora-funnel", { type: "companyOpened", companyId: pub[0] });
  s = await T.loadState();
  const first = s.firstOpen?.m_nora;
  check("companyOpened writes the first open", !!first && Date.now() - Date.parse(first) < 60_000, s.firstOpen);
  await T.perform("tok-nora-funnel", { type: "companyOpened", companyId: pub[1] });
  check("a second open changes nothing", (await T.loadState()).firstOpen?.m_nora === first);
  await T.perform("tok-bob-funnel", { type: "companyOpened", companyId: "no-such-company" });
  check("an id that names no company writes nothing", !(await T.loadState()).firstOpen?.m_bob);
  let refused = "";
  try {
    await T.perform(null, { type: "companyOpened", companyId: pub[0] });
  } catch (e) {
    refused = (e as Error).message;
  }
  check("signed out: refused", /signed out/i.test(refused), refused);
  // A locked company's record (lockedView) is an open too.
  await T.perform("tok-bob-funnel", { type: "lockedView", companyId: pub[2] });
  check("lockedView writes the first open", !!(await T.loadState()).firstOpen?.m_bob);

  // The admin's view: Usage and Data freshness. Nobody else gets them.
  const adminView = await T.buildView("tok-admin-funnel");
  const a = adminView.admin;
  check("the admin's view has Usage and Data freshness", !!a?.usageFunnel && !!a?.freshness);
  const ar = (k: string) => a?.usageFunnel?.rows.find((r) => r.key === k)?.n;
  check("admin: visits from the visits file", same(ar("visits"), { d7: 5, d30: 5, all: 6 }), ar("visits"));
  check("admin: sign-ups (Nora today, Olly 40 days ago)", same(ar("signups"), { d7: 1, d30: 1, all: 2 }), ar("signups"));
  check("admin: opened a company (Nora)", same(ar("opened"), { d7: 1, d30: 1, all: 1 }), ar("opened"));
  check("admin: active on 2 or more days (Olly)", same(ar("days2"), { d7: 0, d30: 0, all: 1 }), ar("days2"));
  check("admin: active in the last 7 days (Nora)", same(ar("active7"), { d7: 1, d30: 1, all: 1 }), ar("active7"));
  check("admin: billing off, no trials", same(ar("trial"), { d7: 0, d30: 0, all: 0 }));
  const x = a?.freshness;
  check("admin: freshness counts every company", x?.companies === 3, x);
  check("admin: the newest fact is the member's, the oldest the seat scan's", x?.newest === s.values["c_gamma.employees"]?.at && x?.oldest === "2025-03-01T00:00:00.000Z", x);
  check("admin: one company with a fact from the last 90 days", x?.fresh90 === 1 && x?.facts === 2, x);
  check("admin: open roles as the scan counts them", x?.openRoles === a?.scan.openNow && x?.openRoles === 1, { fr: x?.openRoles, scan: a?.scan.openNow });
  const shown = JSON.stringify({ u: a?.usageFunnel, x: a?.freshness });
  for (const bit of ["Nora", "Olly", "Bobby", "Avery", "@example.com", "m_nora", "m_olly", "m_bob", "tok-", "Alphaquill", "Betamoor", "Gammaridge"]) check(`Usage and Data freshness hold nothing like "${bit}"`, !shown.includes(bit));

  check("a member's view: no Usage or Data freshness", !noraView.admin && !(await T.buildView("tok-bob-funnel")).admin);
  check("a member's full build: no admin numbers", !(await T.buildView("tok-nora-funnel", { fresh: true })).admin);
  check("an admin seeing it as a member: none", !(await T.buildView("tok-admin-funnel", { asMember: true })).admin);
  check("signed out: none", !(await T.buildView(null)).admin);

  /* ---------- the Health block's markup ---------- */
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const H = await import("../app/post/AdminHealth");
  // The usage funnel's steps each have one home in the admin portal (owner, Dec 18, 2026): visits on Story's Site visits tile
  // (by the window picked there), active on 2 or more days on Growth's week two card; sign-ups, opens, pipeline, trial and
  // paid in the portal's own funnels. scripts/test-admin2.mts checks the tile.
  const portal = (await import("node:fs")).readFileSync(new URL("../app/post/admin2/Portal.tsx", import.meta.url), "utf8");
  check("Usage: visits on Story by window, 2 or more days on Growth", /rows\.find\(\(x\) => x\.key === "visits"\)\?\.n\[win\]/.test(portal) && /rows\.find\(\(x\) => x\.key === "days2"\)\?\.n\.all/.test(portal) && u.rows.some((r) => r.key === "visits") && u.rows.some((r) => r.key === "days2"));
  const fhtml = renderToStaticMarkup(React.createElement(H.Freshness, { x: fr }));
  check("Data freshness: the dates and the share", fhtml.includes("Dec 5, 2026") && fhtml.includes("Jan 15, 2025") && fhtml.includes("50% (2 of 4)") && fhtml.includes("Dec 6, 2026"), fhtml);
  const none = renderToStaticMarkup(React.createElement(H.Freshness, { x: F.freshness({ nowMs: NOW, companies: [], facts: [], openRoles: [] }) }));
  check("Data freshness with nothing on file: None yet", none.includes("None yet"));
  for (const [what, h] of [["Data freshness", fhtml]] as const) {
    const text = h.replace(/<[^>]+>/g, " ");
    check(`${what}: no em dash`, !text.includes("\u2014"));
    check(`${what}: never "we"`, !/\bwe\b/i.test(text));
    check(`${what}: no AI or tool words`, !/\b(AI|LLM|GPT|Claude|ChatGPT|bot|algorithm)\b/.test(text), text.match(/\b(AI|LLM|GPT|Claude|ChatGPT|bot|algorithm)\b/));
  }
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
