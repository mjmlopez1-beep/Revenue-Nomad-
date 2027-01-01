/**
 * A member's own website on Visitors (RN_LOOK_SITE, off: lib/visitors/{live,made,siteFor,liveView}.ts, app/post/ui3/look2/site), on the
 * made-up world in scripts/look2-world.mts and a real Postgres. The websites are pages on this machine.
 *
 *   1. who it is on for, what a homepage was made with, the steps for every builder;
 *   2. the times of visits: in memory only, gone when the day ends; what is counted, by whom, and when it is deleted;
 *   3. a built server and a browser at 1440 and 390: from the builder to Verified to the live page, and off.
 *
 *   RN_TEST_DATABASE_URL=postgres://… npm run build && npx tsx scripts/test-look-site.mts     SHOTS=<folder> keeps the pictures
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import * as X from "./warm2-world.mts";
import { LOOK_ENV, MANY, PRO, writeLook } from "./look2-world.mts";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so a member's own website is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
const ROOT = path.join(import.meta.dirname, "..");
// On GitHub, a try (scripts/try-suites.sh) keeps the pictures beside its logs. Everything on them is made up.
const SHOTS = process.env.SHOTS ?? (process.env.CI_OUT && /^agent-try-/.test(process.env.GITHUB_REF_NAME ?? "") ? path.join(process.env.CI_OUT, "pictures") : undefined);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let passed = 0;
let failed = 0;
let lastPage: { screenshot: (o: object) => Promise<unknown>; url: () => string } | null = null;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const DAY = 86_400_000;

/* ---------- the members' websites ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-looks-"));
writeLook(dir);
{
  // Nobody opened a private link here: what is on the page came from the website alone.
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  delete s.caseShare;
  writeFileSync(f, JSON.stringify(s));
  // Four kinds of company, and at some of them an open role and somebody to write to.
  const g = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(g, "utf8"));
  MANY.forEach((m, i) => {
    seed.companies.find((c: { id: string }) => c.id === m.id).fields.industry = ["Healthcare Providers & Health Systems", "SaaS", "Renewable Energy & Cleantech", "Freight & Trucking"][i % 4];
    if (i % 4 !== 1 || i > 25) return;
    seed.engagements.push({ ...structuredClone(seed.engagements.find((e: { id: string }) => e.id === "e_ha_r")), id: `e_z${i}_r`, companyId: m.id });
    seed.contacts = [...(seed.contacts ?? []), { id: `p_z${i}`, companyId: m.id, fields: { name: `Quillan ${String.fromCharCode(65 + i)}secretmade`, title: "Chief Executive Officer" } }];
  });
  writeFileSync(g, JSON.stringify(seed));
}
const HOST = "veratran-made-up.example";
const PLAIN = "plain-made-up.example";
const pages: Record<string, string> = {
  [HOST]: '<html><head><link rel="stylesheet" href="https://static1.squarespace.com/x.css"></head><body><h1>Vera Tran</h1></body></html>',
  [PLAIN]: "<html><head><title>Plain</title></head><body><h1>We moved from wp-content, webflow and Wix.com</h1></body></html>",
};
const web = createServer((q, res) => {
  const h = pages[(q.headers.host ?? "").split(":")[0]];
  res.writeHead(h ? 200 : 404, { "content-type": "text/html" });
  res.end(h ?? "none");
});
await new Promise<void>((r) => web.listen(0, "127.0.0.1", () => r()));
const WEB = String((web.address() as AddressInfo).port);
const dns = path.join(dir, "dns.cjs");
writeFileSync(dns, `const d = require("node:dns/promises"); const was = d.lookup; d.lookup = (h, o) => (/made-up\\.example$/.test(h) ? Promise.resolve(o && o.all ? [{ address: "127.0.0.1", family: 4 }] : { address: "127.0.0.1", family: 4 }) : was(h, o)); require("node:module").syncBuiltinESMExports();`);
createRequire(import.meta.url)(dns);
/** A server on another day: its clock starts at CLOCK_AT. */
const clock = path.join(dir, "clock.cjs");
writeFileSync(clock, `const at = Date.parse(process.env.CLOCK_AT || ""); if (at) { const R = Date, real = R.now, by = at - real(); R.now = () => real() + by; globalThis.Date = new Proxy(R, { construct: (d, a, n) => Reflect.construct(d, a.length ? a : [R.now()], n) }); }`);

const DB = `rn_looks_${process.pid}`;
const adminDb = new pg.Client({ connectionString: BASE });
await adminDb.connect();
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
await adminDb.query(`CREATE DATABASE ${DB}`);
const url = (() => { const u = new URL(BASE); u.pathname = `/${DB}`; return u.toString(); })();
const db = new pg.Pool({ connectionString: url, max: 3 });
const children: ChildProcess[] = [];
const outer: Record<string, string> = {};
for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|DATABASE_URL|GOOGLE_|RESEND_|STRIPE_|FIRECRAWL)/.test(k)) outer[k] = v;
for (const k of Object.keys(process.env)) if (!(k in outer)) delete process.env[k];
const ON: Record<string, string> = { ...LOOK_ENV, RN_LOOK_HOME: "1", RN_LOOK_CONNECT: "1", RN_LOOK_SITE: "1", RN_SCAN_TEST: "1", RN_ABOUT_TEST_PORT: WEB, DATABASE_URL: url, SLACK_CLIENT_ID: "made-up", SLACK_CLIENT_SECRET: "made-up" };
const live = path.join(dir, "live");
mkdirSync(live);
for (const f of ["intel-seed.json", "intel.json"]) cpSync(path.join(dir, f), path.join(live, f));
Object.assign(process.env, ON, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_PUBLIC_URL: "https://merlin.example.com" });

try {
  const t = await import("../lib/table");
  const S = await import("../lib/visitors/store");
  const L = await import("../lib/visitors/live");
  const V = await import("../lib/visitors/liveView");
  const R = await import("../lib/visitors/read");
  const F = await import("../lib/visitors/siteFor");
  const M = await import("../lib/visitors/made");
  const W = await import("../lib/visitors/siteSteps");
  const J = await import("../lib/visitors/script");
  const N = await import("../lib/visitors/words");
  const E = await import("../lib/visitors/env");
  const P = await import("../app/post/ui3/look2/site/model");
  const { dayOf } = await import("../lib/visitors/core");
  // Postgres says the day in UTC. Merlin's starts at 5 am in New York.
  const sql = db.query.bind(db) as Any;
  (db as Any).query = (q: Any, ...rest: Any[]) => sql(typeof q === "string" ? q.replaceAll("current_date", `'${dayOf(Date.now())}'::date`) : q, ...rest);
  const { useSources } = await import("../lib/visitors/sources");

  /* ---------- 1. who, what, and how ---------- */
  const REAL = { ...ON, RN_VISITORS_POLICY: "" };
  const who = (o: object = {}) => ({ owner: false, ownersTest: false, agreed: { v: "1.15", how: "join" }, ...o });
  check("off by default, and it needs Visitors on Home and members' own websites", !E.lookSiteEnv({ ...ON, RN_LOOK_SITE: "" }) && !E.lookSiteEnv({ ...ON, RN_LOOK_SITE: "yes" }) && !E.lookSiteEnv({ ...ON, RN_LOOK_HOME: "" }) && !E.lookSiteEnv({ ...ON, RN_VISITORS_SITES: "" }) && E.lookSiteEnv(ON) === "1");
  check("a member who joined before 1.16 waits for it; one who joined with it does not", !F.siteOpen(who(), REAL, Date.parse("2026-01-01")) && F.siteOpen(who({ agreed: { v: "1.16", how: "join" } }), REAL, Date.parse("2026-01-01")));
  check("turning on names in pods that day is not a yes to this", !F.siteOpen(who({ agreed: { v: "1.16", how: "switch" } }), REAL, Date.parse("2026-01-01")));
  check("a test member the owner made does not wait", F.siteOpen(who({ ownersTest: true }), REAL, Date.parse("2026-01-01")));
  check("on for the owner alone: nobody else", !F.siteOpen(who({ agreed: { v: "1.16", how: "join" } }), { ...REAL, RN_LOOK_SITE: "owner" }) && F.siteOpen(who({ owner: true, agreed: { v: "1.16", how: "join" } }), { ...REAL, RN_LOOK_SITE: "owner" }) && F.siteOpen(who({ ownersTest: true }), { ...REAL, RN_LOOK_SITE: "owner" }));
  const SIGNS: [string, string][] = [
    ["wordpress", '<link href="/wp-content/themes/a.css">'], ["webflow", '<html data-wf-site="1">'], ["wix", '<img src="https://static.wixstatic.com/a.png">'], ["squarespace", pages[HOST]],
    ["framer", '<script src="https://framerusercontent.com/a.js">'], ["hubspot", '<meta content="HubSpot" name="generator">'], ["godaddy", '<img src="//img1.wsimg.com/a.png">'], ["code", '<script src="/_next/static/a.js">'],
  ];
  check("what a page was made with comes from its own code", SIGNS.every(([k, h]) => M.madeWith(h) === k), SIGNS.map(([k, h]) => [k, M.madeWith(h)]));
  check("and never from its words", M.madeWith(pages[PLAIN]) === null);
  const bad = W.BUILDERS.flatMap((b) => { const g = W.guideOf(b.key); return !g ? (b.cant ? [] : [b.key]) : g.at(-1)!.is === "test" && g.some((s) => s.is === "copy") && g.some((s) => s.is === "paste") && g.every((s) => s.h.endsWith(".") && s.go) ? [] : [b.key]; });
  check("every builder has steps from copy to test, or says it can't be done", !bad.length, bad);
  check("no step says AI, and none is longer than a headline", W.BUILDERS.every((b) => (W.guideOf(b.key) ?? []).every((s) => !/\bAI\b/.test(`${s.h} ${s.p ?? ""}`) && s.h.length <= 60 && (s.p ?? "").split(" ").length <= 12)), W.BUILDERS.flatMap((b) => (W.guideOf(b.key) ?? []).filter((s) => s.h.length > 60 || (s.p ?? "").split(" ").length > 12)));
  const off = J.visitorsScript("https://m.example");
  check("off, a website is served the script as it was", !off.includes("merlin=") && off.includes("function send(){") && J.visitorsScript("https://m.example", true).includes("#merlin="));
  for (const s of [off, J.visitorsScript("https://m.example", true)]) new Function(s);

  /* ---------- 2. the server ---------- */
  const NOW = Date.now();
  const meOf = async (id: string) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return t.tableInternals.memberIndex(seed, s).byId.get(id)!; };
  const jo = await meOf("mem_jo");
  const bea = await meOf("mem_bea");
  const add = async (m: Any, h: string) => { const r = (await S.addWebsite(m.id, h)) as Any; if (r.ok) await V.siteAdded(m, r.key); return r.key as string; };
  const key = await add(jo, HOST);
  const other = await add(bea, PLAIN);
  const place = async (m: Any, k: string) => (await R.lookingView(m, "https://merlin.example.com", Date.now()))!.places.find((p) => p.id === k)! as Any;
  check("adding a website: Merlin opens it and sees what it is built with", (await place(jo, key)).built === "squarespace");
  check("a page that says nothing about it: nothing is guessed", (await place(bea, other)).built === null);
  check("the statement they get names the counts, so they are not told again", (await place(jo, key)).told === true && N.noticeWords(true).includes(N.NOTICE_COUNTS));
  check("the member's own word", (await V.saidBuilt(jo, key, "webflow")) && (await place(jo, key)).built === "webflow" && (await V.saidBuilt(jo, key, null)) && (await place(jo, key)).built === null && !(await V.saidBuilt(jo, key, "<b>")));
  check("nobody else's website answers", (await V.liveView(bea, key)) === null && !(await V.saidBuilt(bea, key, "wix")) && !(await V.startTest(bea, key, "m".repeat(24))));

  const mark = "a".repeat(24);
  check("a test needs a mark nobody could guess", !(await V.startTest(jo, key, "short")) && (await V.startTest(jo, key, mark)));
  const site = async (k = key) => (await S.siteByKey(k))!;
  await S.noteTest(await site(), "b".repeat(24));
  check("another mark proves nothing", !(await V.liveView(jo, key))!.heard);
  for (let i = 0; i < 40 && !(await V.liveView(jo, key))!.look; i++) await sleep(50);
  check("the server's own look says the code isn't there yet", (await V.liveView(jo, key))!.look === "off");
  await S.noteTest(await site(), mark);
  const first = (await V.liveView(jo, key))!;
  check("the mark proves it, and a test is never a visit", first.heard && !first.rows.length && P.totalOf(first) === 0);
  const m2 = "c".repeat(24);
  L.markFor(other, m2);
  check("a mark works once, for its own website, for 10 minutes", !L.takeMark(m2, key) && L.takeMark(m2, other) && !L.takeMark(m2, other) && (L.markFor(other, m2), !L.takeMark(m2, other, Date.now() + L.MARK_MS + 1)));

  const nets: Record<string, string> = { "192.0.2.2": "AS64501 Harborqa Mills LLC" };
  const joSites = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")).companies as Any[];
  const known = joSites.find((c) => c.id === X.CO.warm ?? "") ?? joSites.find((c) => c.fields.website === "ha.example");
  nets["192.0.2.2"] = `AS64501 ${known.fields.name} LLC`;
  useSources({
    network: async (a: string) => ({ org: nets[a] ?? "AS64502 Comcast Cable", hostname: null, country: "US", region: "Ohio" }),
    kind: async () => ({ kind: "business", site: null, credits: 1 }),
    pointsBack: async () => false,
    company: async (a: string) => ({ sites: nets[a] ? [known.fields.website] : [], credits: 1 }),
  } as Any);
  const visit = async (ip: string, page: string, at = NOW, k = key) => S.noteVisit(await site(k), { key: k, slug: "", page, zone: "America/New_York" } as Any, ip, at);
  const now = async (at = Date.now()) => (await V.liveView(jo, key, at))!;
  const counts = async () => (await db.query<{ page: string; n: number }>("SELECT page, n FROM visitor_kinds WHERE key = $1 ORDER BY page", [key])).rows.map((r) => `${r.page} ${r.n}`).join();

  await visit("192.0.2.7", "pricing");
  let v = await now();
  check("a visit shows at once, with the kind of page, though no company could be named", v.rows.length === 1 && v.rows[0].who === "someone" && v.rows[0].page === "pricing" && P.totalOf(v) === 1 && !JSON.stringify(v).includes("192.0.2"), v);
  await visit("192.0.2.7", "pricing", NOW + 60_000);
  await visit("192.0.2.7", "about", NOW + 61_000);
  v = await now(NOW + 62_000);
  check("the same one on the same page again is one visit; another page is another", P.totalOf(v) === 2 && v.rows.length === 2, v.rows);
  await visit("192.0.2.2", "home");
  v = await now(NOW + 62_000);
  const co = v.rows.find((r) => r.page === "home")!;
  check("a company Merlin could name is a company in the list, by name only where the member may see it", co.who === "company" && (co.name === undefined || co.name === known.fields.name), co);
  await visit("192.0.2.9", "home");
  S.noteOwn("mem_jo", "192.0.2.9");
  v = await now(NOW + 62_000);
  check("the member's own visit, found out later: shown as theirs and taken back out of the numbers", v.rows.some((r) => r.who === "you") && P.totalOf(v) === 3, [v.rows, v.days]);
  await visit("192.0.2.9", "pricing");
  check("and from then on never counted", P.totalOf(await now(NOW + 62_000)) === 3);
  await S.flushVisitors();
  check("only numbers are written: the day, the kind of page and how many", (await counts()) === "about 1,home 1,pricing 1", await counts());
  await S.flushVisitors();
  check("and once", (await counts()) === "about 1,home 1,pricing 1" && P.totalOf(await now(NOW + 62_000)) === 3);
  const kept = JSON.stringify((await db.query("SELECT * FROM visitor_kinds")).rows) + JSON.stringify((await db.query("SELECT * FROM visitor_built")).rows) + JSON.stringify(await t.loadState());
  check("no time of a visit is written anywhere", !/T\d\d:\d\d.*"n"/.test(JSON.stringify((await db.query("SELECT day::text, key, page, n FROM visitor_kinds")).rows)) && !kept.includes("192.0.2"));
  const tomorrow = NOW + DAY;
  const next1 = await now(tomorrow);
  check("when the day ends every time is gone, and the numbers stay", !next1.rows.length && P.totalOf(next1) === 3 && L.liveHeld().sites === 0 && next1.days.length === 2, next1);
  await visit("192.0.2.7", "home", tomorrow);
  check("the next day counts anew", P.totalOf(await now(tomorrow)) === 4);
  await S.flushVisitors();
  await db.query("INSERT INTO visitor_kinds (day, key, page, n) VALUES ($1::date, $2, 'home', 5), ($3::date, $2, 'home', 6)", [dayOf(NOW, 60), key, dayOf(NOW, 59)]);
  await S.sweepVisitors(NOW, 0);
  check("a day is deleted after 60 days", (await db.query("SELECT 1 FROM visitor_kinds WHERE n = 5")).rowCount === 0 && (await db.query("SELECT 1 FROM visitor_kinds WHERE n = 6")).rowCount === 1);
  await visit("192.0.2.7", "home", NOW, other);
  await S.flushVisitors();
  await S.removeWebsite("mem_jo", key);
  check("a website removed takes its counts and what Merlin knew of it along, and nobody else's", (await counts()) === "" && (await db.query("SELECT 1 FROM visitor_built WHERE key = $1", [key])).rowCount === 0 && (await db.query("SELECT 1 FROM visitor_kinds WHERE key = $1", [other])).rowCount === 1);
  await S.wipeVisitors("mem_bea");
  check("so does an account closed", (await db.query("SELECT 1 FROM visitor_kinds")).rowCount === 0 && (await db.query("SELECT 1 FROM visitor_built")).rowCount === 0);
  {
    // The visits by day (visitor_views) start for a member with Privacy 1.16, not before.
    process.env.RN_VISITORS_POLICY = "";
    const early = Date.parse("2026-12-31T15:00:00Z");
    const later = Date.parse("2027-01-04T15:00:00Z");
    const k = ((await S.addWebsite("mem_jo", HOST)) as Any).key;
    const views = async () => (await db.query("SELECT 1 FROM visitor_views WHERE member = 'mem_jo'")).rowCount;
    check("a member from before 1.16 is not counted by day until their 3 days are over; a new one is", !F.countsOpen(who(), REAL, early) && F.countsOpen(who(), REAL, later) && F.countsOpen(who({ agreed: { v: "1.16", how: "join" } }), REAL, early) && F.countsOpen(who({ ownersTest: true }), REAL, early));
    const P17 = (await import("../lib/policy/core")).POLICY_117;
    const noon17 = Date.parse(`${P17.starts}T12:00:00Z`);
    check("their own network is kept once Privacy 1.17 holds for them, not a minute before; for who joins with it and the owner's test members at once", !F.ownOpen(who({ agreed: { v: "1.16", how: "join" } }), REAL, noon17 - 60_000) && !F.ownOpen(who(), REAL, noon17 - 60_000) && F.ownOpen(who(), REAL, noon17) && F.ownOpen(who({ agreed: { v: "1.17", how: "join" } }), REAL, early) && F.ownOpen(who({ ownersTest: true }), REAL, early) && !(await F.ownFor(jo, noon17 - 60_000)) && (await F.ownFor(jo, noon17)));
    await S.noteVisit(await site(k), { key: k, slug: "", page: "home", zone: "America/New_York" } as Any, "192.0.2.7", early);
    await S.flushVisitors();
    check("  nothing about them is written by day", (await views()) === 0, await views());
    await S.noteVisit(await site(k), { key: k, slug: "", page: "home", zone: "America/New_York" } as Any, "192.0.2.7", later);
    await S.flushVisitors();
    check("  and from then on it is, by itself", (await views()) === 1, await views());
    process.env.RN_VISITORS_POLICY = "draft";
    await S.wipeVisitors("mem_jo");
  }
  {
    // A website from before the switch.
    process.env.RN_LOOK_SITE = "";
    const k = ((await S.addWebsite("mem_jo", HOST)) as Any).key;
    await V.siteAdded(jo, k);
    await visit("192.0.2.7", "home", tomorrow, k);
    await S.flushVisitors();
    const was = await place(jo, k);
    check("off: nothing is opened, counted, kept or sent", !("built" in was) && !("told" in was) && (await V.liveView(jo, k)) === null && !(await V.startTest(jo, k, mark)) && (await db.query("SELECT 1 FROM visitor_kinds")).rowCount === 0 && !(await R.lookingView(jo, "https://m.example"))!.look2?.site && !L.liveHeld().sites);
    // The day before the switch: three visits on Home's count, one of them a company's.
    await db.query("INSERT INTO visitor_views (day, member, place, n) VALUES ($1::date, 'mem_jo', 'site', 3) ON CONFLICT (day, member, place) DO UPDATE SET n = 3", [dayOf(NOW)]);
    await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, 'ha.example', $2, '', 'Sales', 'pricing')", [dayOf(NOW), k]);
    process.env.RN_LOOK_SITE = "1";
    const mineAt = async (at: number) => (await V.liveView(jo, k, at))!;
    const old = await mineAt(tomorrow);
    check("a website from before opens with the visits Merlin already had, never at zero", old.heard && old.days.map((d) => [d.n.join(), d.was ?? 0].join("+")).join(" ") === "0,1,0,0+2 0,0,0,0+1" && P.totalOf(old) === 4, old);
    await visit("192.0.2.11", "about", tomorrow, k);
    check("and a visit from then on is in the chart by its page", ((x) => x.days.at(-1)!.n.join() === "0,0,1,0" && P.totalOf(x) >= 4)(await mineAt(tomorrow)), await mineAt(tomorrow));
    await db.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ('v_jo_second_made_up_1', 'website', 'mem_jo', 'second-made-up.example', current_date)");
    check("with two websites, Home's one number is given to neither", (await mineAt(tomorrow)).days.map((d) => d.was ?? 0).join() === "0,0", await mineAt(tomorrow));
    await db.query("DELETE FROM visitor_sites WHERE key = 'v_jo_second_made_up_1'");
    check("a website from before is told the statement's new sentence, until they have it", (await place(jo, k)).told === false && (await V.saidTold(jo, k)) && (await place(jo, k)).told === true);
    await S.removeWebsite("mem_jo", k);
  }

  /* the page's own words */
  const lv = (days: number, n: number, rows: Any[] = []): Any => ({ today: "2026-12-30", heard: true, look: null, rows, days: Array.from({ length: days }, (_, i) => ({ day: new Date(Date.parse("2026-12-30") - (days - 1 - i) * DAY).toISOString().slice(0, 10), n: [i === days - 1 ? n : 0, 0, 0, 0] })) });
  check("the first day already draws 14 days, the days to come empty", P.colsOf(lv(1, 0)).length === 14 && P.colsOf(lv(1, 0)).filter((c) => c.n).length === 1 && P.colsOf(lv(1, 0))[0].label === "Today" && P.colsOf(lv(14, 2)).length === 14);
  check("the headline says what happened, and never a visit that didn't", [P.heroWords(lv(1, 0), false).h, P.heroWords(lv(1, 1), false).h, P.heroWords(lv(2, 0), false).h, P.heroWords(lv(2, 7), false).h].join("|") === "Your website is live in Merlin.|Your first visitor is here.|No visitors yet.|7 visits to your website so far.");
  check("today's visits whose times are gone are counted by kind of page, never when the visits can be listed", P.countedToday(lv(3, 4)).map((x: Any) => `${x.page} ${x.n}`).join() === "home 4" && P.countedToday(lv(3, 4, [{ who: "someone", page: "home", ago: 3 }])).length === 0 && P.countedToday(lv(3, 4, [{ who: "you", page: "home", ago: 3 }])).length === 1 && P.countedToday(lv(3, 0)).length === 0);
  const pick = (co: Any, head: string, more: Any = {}): Any => ({ co, head, ...more });
  check("a card says what the company is and why, never the name twice or a name it can't show", [P.sendWhy(pick({ name: "Larkfield Energy" }, "Larkfield Energy is hiring a fractional CRO.")), P.sendWhy(pick({ name: null }, "This company is hiring a fractional CFO.")), P.sendKind({ facts: "SaaS · 51–200 people · Texas" }), P.sendKind({ facts: "51–200 people" })].join("|") === "Hiring a fractional CRO|Hiring a fractional CFO|Software company|Locked company");
  check("where they were is read back, and nonsense starts at the beginning", P.atFrom('{"on":"guide","n":2}').on === "guide" && P.atFrom("{x").on === "found" && P.atFrom('{"on":"guide","n":-1}').on === "found");

  /* ---------- 3. in a browser ---------- */
  const PORT = Number(outer.LOOKS_PORT ?? 7583);
  const U = `http://localhost:${PORT}`;
  const start = async (env: Record<string, string>) => {
    const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...outer, ...ON, RN_DATA_DIR: live, RN_INTEL_SEED: path.join(live, "intel-seed.json"), RN_PUBLIC_URL: U, NODE_OPTIONS: `${outer.NODE_OPTIONS ?? ""} --require ${dns} --require ${clock}`.trim(), NODE_ENV: "production", ...env } as Any });
    children.push(p);
    let log = "";
    for (const o of [p.stdout!, p.stderr!]) o.on("data", (d) => (log = (log + d).slice(-3000)));
    let up = false;
    for (let i = 0; i < 480 && !up && p.exitCode === null; i++) (up = await fetch(`${U}/api/health`).then((r) => r.ok, () => false)) || (await sleep(250));
    if (!up) throw new Error(`the server did not start: ${log}`);
    return async () => { p.kill(); for (let i = 0; i < 60 && p.exitCode === null && p.signalCode === null; i++) await sleep(100); };
  };
  const require = createRequire(import.meta.url);
  const pw = (() => { try { return require("playwright"); } catch { return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); } })() as typeof import("playwright");
  const browser = await pw.chromium.launch();
  type Page = import("playwright").Page;
  const errors: string[] = [];
  const open = async (k: string, w: number) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: X.TOK(k), url: U }]);
    // Their website and the two apps, as pages of this machine. Nothing else is reached.
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => { const h = new URL(r.request().url()).host; const body = pages[h] ?? (/^(claude\.ai|chatgpt\.com)$/.test(h) ? "<html><body>app</body></html>" : null); return body ? r.fulfill({ contentType: "text/html", body }) : r.abort(); });
    const p = await ctx.newPage();
    lastPage = p;
    p.setDefaultTimeout(20_000);
    p.on("pageerror", (e) => errors.push(`${k} ${w}: ${e.message}`));
    await p.goto(`${U}/?p=radar&look=1`, { waitUntil: "domcontentloaded" });
    return p;
  };
  const shot = async (p: Page, name: string, w: number) => {
    await p.evaluate(() => scrollTo(0, 0));
    await sleep(300);
    const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll<HTMLElement>("[data-looking] h1, [data-looking] h2, [data-looking] .m-btn, [data-looking] .sl-c b, [data-looking] .sl-c small")].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText), small: [...document.querySelectorAll<HTMLElement>(":is([data-site-step], [data-site-page], [data-look2]) :is(button, a.m-btn, a.sl-q)")].filter((e) => e.offsetParent && e.offsetHeight < 40).map((e) => e.innerText), lime: document.querySelectorAll("[data-site-step] .m-btn-primary").length }));
    check(`${name} at ${w}: nothing runs off the side, no cut words, no small buttons`, o.over <= 0 && !o.cut.length && !o.small.length, o);
    // The live page in one picture: the companies are under the chart.
    if (SHOTS && w > 500 && /^(1[2-6]|2\d)-/.test(name)) await p.setViewportSize({ width: w, height: 1420 }), await sleep(300);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: true });
  };
  const step = async (p: Page, s: string) => {
    const x = p.locator(`[data-site-step="${s}"]`);
    await x.waitFor();
    const made = /Example|Larkfield|Birchwell|Renee|Harborline|Coppervale|Dunmere/.exec(await x.innerText());
    if (made) check(`${s}: no made-up company beside the step`, false, made[0]);
  };
  const tap = (p: Page, n: string) => p.getByRole("button", { name: n, exact: true }).click();
  const tabOf = async (p: Page, n: string) => { const [x] = await Promise.all([p.context().waitForEvent("page"), p.getByRole("link", { name: n, exact: true }).click()]); await x.waitForLoadState().catch(() => {}); return x; };
  const h1 = (p: Page) => p.locator("[data-looking] h1").first().innerText();
  await db.query("DELETE FROM visitor_sites");
  let stop = await start({});
  const SQ = pages[HOST];
  const lineIn = (k: string) => SQ.replace("</head>", `${J.siteLine(U, k)}</head>`);
  for (const w of [1440, 390]) {
    pages[HOST] = SQ;
    await db.query("DELETE FROM visitor_sites WHERE member = 'mem_go'");
    const p = await open("go", w);
    await p.locator("#lk-site").fill(HOST);
    await tap(p, "Add your website");
    await step(p, "found");
    check(`at ${w}: the website is added, and Merlin says what it is built with`, (await h1(p)) === "Your website is built with Squarespace.");
    await shot(p, "01-found", w);
    await tap(p, "Not Squarespace?");
    await step(p, "pick");
    await shot(p, "02-pick", w);
    await tap(p, "I don't know");
    await step(p, "help");
    await shot(p, "03-help", w);
    await tap(p, "Back");
    await tap(p, "GoDaddy");
    await step(p, "cant");
    await shot(p, "04-cant", w);
    await tap(p, "Not GoDaddy?");
    await tap(p, "Squarespace");
    await step(p, "found");
    await tap(p, "Show me how");
    await step(p, "guide-1");
    await shot(p, "05-guide-1", w);
    await tap(p, "Copy code");
    await step(p, "guide-2");
    check(`at ${w}: one tap copies the code and goes on`, (await p.evaluate(() => navigator.clipboard.readText())).includes("/api/visitors/script"));
    check(`at ${w}: the new screen starts at its headline`, await p.evaluate(() => document.activeElement?.tagName === "H1"));
    await shot(p, "06-guide-2", w);
    await p.reload();
    await step(p, "guide-2");
    check(`at ${w}: a reload keeps the step`, true);
    await tap(p, "I found it");
    await step(p, "guide-3");
    await shot(p, "07-guide-3", w);
    await tap(p, "I pasted it");
    await step(p, "guide-4");
    await shot(p, "08-test", w);
    const tab = await tabOf(p, "Test connection");
    await step(p, "testing");
    await shot(p, "09-testing", w);
    check(`at ${w}: the test opens their own website in a new tab`, new URL(tab.url()).host === HOST);
    await step(p, "not-found");
    await shot(p, "10-not-found", w);
    await tab.close();
    const k = (await db.query("SELECT key FROM visitor_sites WHERE member = 'mem_go'")).rows[0].key as string;
    // The code is on their website now.
    pages[HOST] = lineIn(k);
    const tab2 = await tabOf(p, "Test again");
    await step(p, "verified");
    await shot(p, "11-verified", w);
    await tab2.close();
    await p.locator("[data-site-page]").waitFor();
    check(`at ${w}: Verified, and the page moves on to the live page by itself`, (await h1(p)) === "Your website is live in Merlin.");
    await p.locator("[data-site-chart] li.now").waitFor();
    await p.locator("[data-site-send] li").first().waitFor();
    const sent = await p.locator("[data-site-send]").innerText();
    const page = await p.locator("[data-looking]").innerText();
    check(`at ${w}: once verified, nothing made up is left: companies of their own in its place, each with a reason and one button`, !/Example|Larkfield|Renee|Birchwell/.test(page) && /^Send your website to /.test(sent) && (await p.locator("[data-site-send] li").count()) <= 3 && (await p.locator("[data-site-send] li").evaluateAll((xs) => xs.every((x) => x.querySelectorAll(".sl-tb").length === 1 && !!x.querySelector("b")?.textContent && !!x.querySelector("b + span")?.textContent))), sent);
    await shot(p, "12-live", w);
    const write = p.locator("[data-send-write]").first();
    if (await write.count()) {
      await write.click();
      const words = p.getByRole("dialog").locator("textarea").last();
      await words.waitFor();
      check(`at ${w}: the note opens with their website under their name`, (await words.inputValue()).trimEnd().endsWith(`\n${HOST}`), await words.inputValue());
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `12b-note-${w}.png`) });
      await p.keyboard.press("Escape");
      await p.getByRole("dialog").waitFor({ state: "detached" });
    } else check(`at ${w}: a company to write to`, false, sent);
    const post = async (ip: string, page: string) => { const r = await fetch(`${U}/api/visitors`, { method: "POST", headers: { origin: `https://${HOST}`, "x-forwarded-for": ip, "content-type": "text/plain", "user-agent": "Mozilla/5.0 (Macintosh) Chrome/140" }, body: JSON.stringify({ k, t: page, z: "America/New_York" }) }); check(`at ${w}: a visit from ${ip} is taken`, r.status === 204, r.status); };
    await fetch(`${U}/api/visitors/mine`, { headers: { cookie: `rn_table=${X.TOK("go")}`, "x-forwarded-for": "192.0.2.50" } });
    await post("192.0.2.50", "home");
    await p.locator('[data-site-feed] [data-who="you"]').waitFor();
    check(`at ${w}: their own visit arrives by itself, and is not counted`, (await p.locator("[data-site-chart] li.now b").innerText()) === "0" && (await p.locator("[data-site-page]").innerText()).includes("Your own visits show up here"));
    await shot(p, "13-your-visit", w);
    await post("192.0.2.51", "pricing");
    await p.getByText("Your first visitor is here.").waitFor();
    check(`at ${w}: the first visitor`, (await p.locator("[data-site-chart] li.now b").innerText()) === "1");
    await shot(p, "14-first-visitor", w);
    check(`at ${w}: Slack connects from here, and comes back here`, (await p.getByRole("link", { name: "Connect Slack" }).getAttribute("href")) === "/api/integrations/slack/start?from=look");
    await tap(p, "Where Merlin looks");
    await p.locator("[data-looking=setup]").waitFor();
    check(`at ${w}: the places are one tap away, and so is the way back`, (await p.getByText(HOST).count()) > 0);
    // The page puts its step on the history just after it is drawn.
    await p.waitForFunction(() => !!(history.state as { tpSheet?: string } | null)?.tpSheet);
    await p.goBack();
    await p.locator("[data-site-page]").waitFor();
    // Four days on, with no more visits than that and some.
    await db.query("INSERT INTO visitor_kinds (day, key, page, n) SELECT current_date - d, $1, x, 1 + (d * 7 + length(x)) % 4 FROM generate_series(1, 12) d, unnest(ARRAY['home','pricing','about','other']) x ON CONFLICT DO NOTHING", [k]);
    await p.locator("[data-site-chart]").getByText(/visits in 13 days/).waitFor();
    await shot(p, "15-two-weeks", w);
    await db.query("UPDATE visitor_built SET told = NULL WHERE key = $1", [k]);
    await p.reload();
    await p.locator("[data-site-told]").waitFor();
    await shot(p, "16-told", w);
    await tap(p, "Copy sentence");
    await p.locator("[data-site-told]").waitFor({ state: "detached" });
    check(`at ${w}: the new sentence is copied, and said once`, (await p.evaluate(() => navigator.clipboard.readText())) === N.NOTICE_COUNTS);
    await p.context().close();

    // Their own Claude does it.
    await db.query("DELETE FROM visitor_sites WHERE member = 'mem_none'");
    pages[HOST] = SQ;
    const c = await open("none", w);
    await c.locator("#lk-site").fill(PLAIN);
    await tap(c, "Add your website");
    await step(c, "pick");
    check(`at ${w}: a page that doesn't say what it is built with: the member is asked`, (await h1(c)) === "What's your website built with?");
    await tap(c, "Lovable");
    await step(c, "found");
    await shot(c, "17-found-lovable", w);
    const cl = await tabOf(c, "Ask Claude");
    const asked = new URL(cl.url());
    check(`at ${w}: Claude opens with the request in it, and the request is copied too`, asked.host === "claude.ai" && asked.searchParams.get("q")!.includes(PLAIN) && (await c.evaluate(() => navigator.clipboard.readText()).catch(() => asked.searchParams.get("q"))) === asked.searchParams.get("q"));
    await cl.close();
    await step(c, "asked");
    await shot(c, "18-asked", w);
    const nk = (await db.query("SELECT key FROM visitor_sites WHERE member = 'mem_none'")).rows[0].key as string;
    const was = pages[PLAIN];
    pages[PLAIN] = was.replace("</head>", `${J.siteLine(U, nk)}</head>`);
    const t3 = await tabOf(c, "Claude is done");
    await step(c, "after");
    await t3.close();
    check(`at ${w}: once it worked, Merlin in their Claude is offered`, (await h1(c)) === "Ask Claude who visited your website.");
    await shot(c, "19-after", w);
    await tap(c, "Not now");
    await c.locator("[data-site-page]").waitFor();
    pages[PLAIN] = was;
    await c.context().close();
  }
  {
    // Companies came, on Pro (Jo) and on Free (Fay): the first one is the page, then the chart and the feed over the list.
    const SECRETS = /zebrano|quillan|secretmade/i;
    /** The parts of the page and where each is, without a word of what they say. */
    const parts = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-looking] .sl-hero, .sl-hero h1, .sl-hero .m-btn-primary, [data-site-chart], [data-site-feed], .sl-rows, .sl-co-row, .sl-co, .sl-co > div, .sl-co .m-btn-primary, [data-site-alerts]")].filter((x) => x.checkVisibility()).map((x) => { const r = x.getBoundingClientRect(); const s = getComputedStyle(x); return [x.className.replace(/ (on|picked)$/, "").split(" ").slice(0, 3).join("."), Math.round(r.left / 8), Math.round(r.width / 24) * (x.matches(".m-btn") ? 0 : 1), s.backgroundColor === "rgba(0, 0, 0, 0)" ? "" : s.backgroundColor].join(" "); }));
    const drawn: Record<string, string[]> = {};
    for (const k of ["jo", "free"] as const) {
      const key = `v_${k}_made_up_key_0001`;
      const free = k === "free";
      await db.query("DELETE FROM visitor_days");
      await db.query(`DELETE FROM visitor_sites WHERE member = 'mem_${k}'`);
      await db.query("INSERT INTO visitor_sites (key, kind, member, host, since, heard) VALUES ($1, 'website', $2, $3, current_date - 20, now())", [key, `mem_${k}`, HOST]);
      await db.query("INSERT INTO visitor_built (key, told) VALUES ($1, current_date) ON CONFLICT DO NOTHING", [key]);
      const saw = (c: string, d: number, page: string) => db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES (current_date - $2::int, $1, $4, '', 'Sales', $3) ON CONFLICT DO NOTHING", [c, d, page, key]);
      if (free) {
        for (const w of [1440, 390]) {
          const p = await open(k, w);
          await p.locator("[data-site-page]").waitFor();
          await p.locator("[data-site-send] li").first().waitFor();
          const page = await p.locator("[data-looking]").innerText();
          check(`Free at ${w}: before any company, the same page as on Pro: no name, nothing made up and no plan asked for by the visits`, !SECRETS.test(await p.locator("[data-site-live]").innerText()) && !/Example|Larkfield/.test(page) && !/with Pro|credit/i.test(page), page);
          check(`Free at ${w}: the companies to write to unlock free or for 3 credits, there on their cards`, (await p.locator("[data-site-send] .sl-tb").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()).join() === "Unlock free,Unlock 3,Unlock 3", await p.locator("[data-site-send]").innerText());
          await shot(p, "21-free-live", w);
          await p.context().close();
        }
      }
      await db.query("INSERT INTO visitor_kinds (day, key, page, n) SELECT current_date - d, $1, x, 1 + (d + length(x)) % 5 FROM generate_series(0, 3) d, unnest(ARRAY['home','pricing','about']) x", [key]);
      const FIRST = free ? "zebrano9.example" : "ha.example";
      // Four visits today, so what happened is under the row that waits.
      for (const [n, pg_] of (["home", "about", "home", "pricing"] as const).entries()) await fetch(`${U}/api/visitors`, { method: "POST", headers: { origin: `https://${HOST}`, "x-forwarded-for": `198.51.100.${(free ? 40 : 20) + n}`, "content-type": "text/plain", "user-agent": "Mozilla/5.0 (Macintosh) Chrome/140" }, body: JSON.stringify({ k: key, t: pg_, z: "America/New_York" }) });
      await saw(FIRST, 0, "pricing");
      await saw(FIRST, 1, "about");
      for (const w of [1440, 390]) {
        const p = await open(k, w);
        await p.locator("[data-looking=list] [data-looking-one]").waitFor();
        const head = await h1(p);
        const page = await p.locator("[data-looking]").innerText();
        const lime = await p.locator("[data-looking] .sl-hero .m-btn-primary, [data-looking] .lk-one .m-btn-primary").evaluateAll((xs) => xs.filter((x) => x.checkVisibility()).map((x) => x.textContent!.trim()));
        check(`${k} at ${w}: the first company is the page, its headline the fact`, / read your pricing page\.$/.test(head) && (await p.locator("[data-site-send]").count()) === 0 && (free ? /^An? /.test(head) : page.includes("This is the first company Merlin could name.")), head);
        if (free) check(`Free at ${w}: no name anywhere, and the way to it`, !/credit/i.test(page) && !SECRETS.test(await p.locator("[data-looking]").innerHTML()) && /Best person to write to/.test(page) && lime.join() === "See who it is with Pro,See who it is with Pro", [lime, page]);
        drawn[`first ${k} ${w}`] = await parts(p);
        await shot(p, free ? "22-free-first" : "20-first", w);
        await p.context().close();
      }
      await db.query("INSERT INTO visitor_kinds (day, key, page, n) SELECT current_date - d, $1, x, 1 + (d + length(x)) % 5 FROM generate_series(4, 13) d, unnest(ARRAY['home','pricing','about']) x", [key]);
      for (const [c, d, pg_] of [[free ? "zebrano13.example" : "ju.example", 1, "about"], [free ? "zebrano5.example" : "ti.example", 5, "home"], ["zebrano1.example", 2, "pricing"], ["zebrano2.example", 6, "home"], ["zebrano3.example", 9, "about"]] as const) await saw(c, d, pg_);
      for (const w of [1440, 390]) {
        const p = await open(k, w);
        await p.locator("[data-look2] [data-site-chart]").waitFor();
        await p.locator("[data-look2] .sl-rows li").first().waitFor();
        // Whose network it is, is never asked from here: the visit gets the company the server's own list has for today, as this plan sees it.
        await p.route("**/api/visitors/mine?live=*", async (r) => {
          const [res, list] = [await r.fetch(), await p.request.get(`${U}/api/visitors/mine`).then((x) => x.json())];
          const v = await res.json();
          const co = (list.view ?? list).mine[0];
          if (v.view?.rows?.length || v.rows?.length) Object.assign((v.view ?? v).rows[0], { who: "company", key: co.key, ...(co.locked ? { about: co.about } : { name: co.name, website: co.website, id: co.id }) });
          await r.fulfill({ json: v });
        });
        await p.reload();
        await p.locator('[data-site-feed] [data-who="company"]').waitFor();
        check(`${k} with companies at ${w}: today's visits are under the row that waits, four at most`, (await p.locator("[data-site-feed] li.ghost").count()) === 1 && (await p.locator("[data-site-feed] li:not(.ghost)").count()) === 4, await p.locator("[data-site-feed]").innerText());
        check(`${k} with companies at ${w}: their visits by day, what happens now, and the list under it`, (await p.locator("[data-site-feed]").count()) === 1);
        if (free) {
          const page = await p.locator("[data-looking]").innerText();
          const lime = await p.locator("[data-looking] .sl-hero .m-btn-primary, [data-looking] .lk-one .m-btn-primary").evaluateAll((xs) => xs.filter((x) => x.checkVisibility()).map((x) => x.textContent!.trim()));
          check(`Free with companies at ${w}: no name, one button to all of them and one on the card`, / companies looked at you\.$/.test(await h1(p)) && !SECRETS.test(page) && !/credit/i.test(page) && lime.join() === "See their names with Pro,See who it is with Pro", [lime, page]);
        }
        drawn[`weeks ${k} ${w}`] = await parts(p);
        await shot(p, free ? "23-free-weeks" : "20-companies", w);
        if (free) {
          await p.locator("[data-looking-row]").nth(2).click();
          check(`Free at ${w}: a tap on a company without a name opens it in the card, with the way to its name`, (await p.locator("[data-looking-one]").getByRole("button", { name: "See who it is with Pro" }).isVisible()));
        }
        await p.context().close();
      }
    }
    for (const s of ["first", "weeks"]) for (const w of [1440, 390]) {
      const [a, b] = ["jo", "free"].map((k) => drawn[`${s} ${k} ${w}`].map((x) => (/m-btn/.test(x) ? x.replace(/ \d+ /, " ") : x)));
      check(`${s} at ${w}: Pro and Free draw the same parts in the same places`, a.join("\n") === b.join("\n"), [a, b]);
    }
    {
      // Free buys Pro from there: Stripe sends them back to the same page, and the names are on it.
      await stop();
      const f = path.join(live, "intel.json");
      const s = JSON.parse(readFileSync(f, "utf8"));
      s.billing.members.mem_free = PRO;
      writeFileSync(f, JSON.stringify(s));
      stop = await start({});
      const p = await open("free", 1440);
      await p.goto(`${U}/?p=radar&look=1&paid=1&plan=pro`, { waitUntil: "domcontentloaded" });
      await p.locator("[data-look2] .sl-rows li").first().waitFor();
      await p.waitForFunction(() => !location.search.includes("paid"));
      const page = await p.locator("[data-looking]").innerText();
      check("back from paying: the same page, with the names, and nothing left in the address", new URL(p.url()).searchParams.get("p") === "radar" && (await p.locator("[data-looking=list]").count()) === 1 && /Zebrano/.test(page) && !/with Pro/.test(page), page);
      await shot(p, "24-after-paying", 1440);
      await p.context().close();
    }
  }
  await stop();
  {
    // The day it goes on for everyone (RN_LOOK_SITE and RN_LOOK_CONNECT, no RN_LOOK_EMAIL), for members who joined before Privacy 1.16: the page
    // of today until noon UTC of its start, then the live page with what Merlin already had, with nothing to set up again.
    const { POLICY_116 } = await import("../lib/policy/core");
    const noon = Date.parse(`${POLICY_116.starts}T12:00:00Z`);
    const day = (back: number) => dayOf(noon, back);
    const LATE = { RN_VISITORS_POLICY: "", CLOCK_AT: new Date(noon - 30 * 60_000).toISOString() };
    const ON_DAY = { RN_VISITORS_POLICY: "", CLOCK_AT: new Date(noon + 60_000).toISOString() };
    for (const x of ["visitor_days", "visitor_kinds", "visitor_built", "visitor_views", "visitor_sites"]) await db.query(`DELETE FROM ${x}`);
    // Jo's website had companies, Go's had visits Merlin couldn't name, Vera has none yet.
    for (const [m, h] of [["jo", HOST], ["go", PLAIN]]) await db.query("INSERT INTO visitor_sites (key, kind, member, host, since, heard) VALUES ($1, 'website', $2, $3, $4::date, $5::date)", [`v_${m}_from_before_0001`, `mem_${m}`, h, day(12), day(0)]);
    for (const [c, d, pg_] of [["ha.example", 1, "pricing"], ["ha.example", 2, "home"], ["ju.example", 4, "about"], ["ti.example", 8, "home"]] as const) await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, $2, 'v_jo_from_before_0001', '', 'Sales', $3)", [day(d), c, pg_]);
    for (const m of ["jo", "go"]) await db.query("INSERT INTO visitor_views (day, member, place, n, named) SELECT $1::date - d, $2, 'site', 2 + d % 4, 0 FROM generate_series(0, 10) d", [day(0), `mem_${m}`]);
    const ready = (p: Page) => p.locator("[data-looking]").first().waitFor();
    // The way in and the counts come after the page: read once nothing has moved for 1.5 seconds.
    const settled = async (p: Page) => { let last = ""; for (let i = 0, same = 0; i < 80 && same < 6; i++) { const now = await p.locator("[data-looking]").innerText(); same = now === last ? same + 1 : 0; last = now; await sleep(250); } };
    const reads = async (k: string) => { const p = await open(k, 1440); await ready(p); await settled(p); const o = { page: await p.locator("[data-looking]").innerText(), view: await p.request.get(`${U}/api/visitors/mine`).then((r) => r.json()) }; await p.context().close(); return JSON.stringify(o); };
    const three = ["jo", "go", "none"] as const;
    stop = await start({ ...LATE, RN_LOOK_SITE: "" });
    const was: string[] = [];
    for (const k of three) was.push(await reads(k));
    await stop();
    stop = await start(LATE);
    const until: string[] = [];
    for (const k of three) until.push(await reads(k));
    check("on, before noon of its start: a member from before sees today's page, word for word, with and without a website", until.join() === was.join(), three.map((_, i) => { const n = [...was[i]].findIndex((x, j) => x !== until[i][j]); return n < 0 ? was[i].length === until[i].length : [was[i].slice(Math.max(0, n - 80), n + 120), until[i].slice(Math.max(0, n - 80), n + 120)]; }));
    for (const w of [1440, 390]) for (const k of ["jo", "go"] as const) {
      const p = await open(k, w);
      await ready(p);
      check(`before noon at ${w}: ${k}'s page has nothing of the new one`, (await p.locator("[data-site-page], [data-site-live], [data-site-step], [data-site-told]").count()) === 0);
      if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `30-before-${k}-${w}.png`), fullPage: true });
      await p.context().close();
    }
    // Tabs left open over noon.
    const tabs = { jo: await open("jo", 1440), go: await open("go", 1440), none: await open("none", 1440) };
    for (const k of three) await ready(tabs[k]);
    await tabs.none.locator("#lk-site").waitFor();
    await stop();
    stop = await start(ON_DAY);
    await tabs.jo.locator("[data-looking-row]").nth(1).click();
    check("a tab from before noon: its list still opens a company", await tabs.jo.locator("[data-looking-one]").isVisible());
    const sw = tabs.go.getByRole("switch", { name: PLAIN });
    await sw.click();
    await tabs.go.waitForFunction((n) => document.querySelector(`[role="switch"][aria-label="${n}"]`)?.getAttribute("aria-checked") !== "true", PLAIN);
    check("  its switch still works", (await db.query("SELECT live FROM visitor_sites WHERE member = 'mem_go'")).rows[0].live === false);
    await tabs.go.getByRole("switch", { name: PLAIN }).click();
    await tabs.go.locator("[data-site-page]").waitFor();
    check("  and on again, it is the live page, with its visits", /visits in 11 days/.test(await tabs.go.locator("[data-site-chart]").innerText()), await tabs.go.locator("[data-site-chart]").innerText());
    pages["third-made-up.example"] = SQ;
    await tabs.none.locator("#lk-site").fill("third-made-up.example");
    await tap(tabs.none, "Add your website");
    await step(tabs.none, "found");
    check("  a website added from it goes on with the steps", (await h1(tabs.none)) === "Your website is built with Squarespace.");
    // Their phone does the rest: this tab follows by itself.
    const phone = await open("none", 390);
    await step(phone, "found");
    check("another device has the website, at its first step", (await h1(phone)) === "Your website is built with Squarespace.");
    await db.query("UPDATE visitor_sites SET heard = $1::date WHERE member = 'mem_none'", [day(0)]);
    for (const p of [phone, tabs.none]) await p.locator("[data-site-page]").waitFor();
    check("connected on one, the other moves to the live page by itself", (await h1(tabs.none)) === "Your website is live in Merlin.");
    const id = (await db.query("SELECT key FROM visitor_sites WHERE member = 'mem_none'")).rows[0].key;
    await phone.request.post(`${U}/api/visitors/mine`, { data: { op: "unsite", id }, headers: { origin: U } });
    await tabs.none.locator("#lk-site").waitFor();
    check("removed on one, the other asks for a website again, and never says it didn't load", !/didn't load/.test(await tabs.none.locator("[data-looking]").innerText()));
    for (const p of [phone, ...Object.values(tabs)]) await p.context().close();
    for (const w of [1440, 390]) for (const k of ["jo", "go"] as const) {
      const p = await open(k, w);
      await p.locator("[data-site-chart]").getByText(/visits in 11 days/).waitFor();
      const page = await p.locator("[data-looking]").innerText();
      check(`from noon at ${w}: ${k} opens the live page with the visits from before, and nothing to set up`, (await p.locator("[data-site-step], #lk-site").count()) === 0 && page.includes("Earlier visits") && !/Example|0 visits/.test(page) && (k === "jo" ? / companies looked at you\.$/ : / visits to your website so far\.$/).test(await h1(p)), page);
      await shot(p, `31-after-${k}`, w);
      await p.context().close();
    }
    await stop();
  }
  stop = await start({ RN_LOOK_SITE: "" });
  {
    await db.query("DELETE FROM visitor_sites WHERE member = 'mem_go'");
    const p = await open("go", 1440);
    await p.locator("#lk-site").fill(HOST);
    await tap(p, "Add your website");
    await p.locator("[data-look-line]").waitFor();
    const s = await fetch(`${U}/api/visitors/script`).then((r) => r.text());
    const k = (await db.query("SELECT key FROM visitor_sites WHERE member = 'mem_go'")).rows[0].key;
    const l = await p.request.get(`${U}/api/visitors/mine?live=${k}`);
    check("off: the steps as they were, the script as it was, and no live answer", (await p.locator("[data-site-step]").count()) === 0 && s === J.visitorsScript(U) && l.status() === 404, [l.status()]);
    await p.context().close();
  }
  await stop();
  /* Crystal Ball's three pages in the menu, as Deals and Money are under Pipeline (RN_CRYSTAL_MENU) */
  stop = await start({ RN_CRYSTAL_MENU: "1", RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_COMM3: "1" });
  {
    const p = await open("jo", 1440);
    const menu = p.locator("aside.m-nav");
    const line = (k: string) => menu.locator(`[data-crystal-line="${k}"]`);
    const tabsOn = () => p.locator("[data-crystal-views]").filter({ visible: true }).count();
    const now = () => menu.locator(".u3-half[aria-current]").allInnerTexts().then((x) => x.map((t) => t.split("\n")[0]).join());
    const pic = async (n: string, w = 1440) => { await sleep(500); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${n}-${w}.png`) }); };
    await p.locator("[data-looking]").waitFor();
    await menu.locator('[data-half="money"]').waitFor();
    const read = await menu.locator("[data-nav], .u3-half").evaluateAll((l) => l.map((e) => e.querySelector(".u3-nl")!.textContent));
    check("the menu: Signals, Lookalikes and Visitors under Crystal Ball, Deals and Money under Pipeline", /Crystal Ball,Signals,Lookalikes,Visitors,/.test(read.join()) && /Pipeline,Deals,Money/.test(read.join()), read);
    check("both open fit a 1440 by 900 screen with nothing to scroll", await menu.locator(".u3-navlist").evaluate((e) => e.scrollHeight <= e.clientHeight), await menu.locator(".u3-navlist").evaluate((e) => [e.scrollHeight, e.clientHeight]));
    check("opened from a link, Visitors is the marked one, and the page has no tabs of its own", (await now()) === "Visitors" && (await tabsOn()) === 0, await now());
    check("a number stands at its own page, never at Crystal Ball too", (await menu.locator('[data-nav="radar"] .m-badge').count()) === 0 && (await line("lookalikes").locator(".m-badge").count()) === 0, await menu.innerText());
    await line("looking").locator(".m-badge").waitFor();
    check("the number at Visitors is read out as what it counts", / compan(y|ies) looked at you$/.test((await line("looking").locator(".m-badge").getAttribute("aria-label")) ?? ""));
    await pic("40-menu-visitors");
    await line("signals").click();
    await p.locator("[data-looking]").waitFor({ state: "detached" });
    check("a tap on Signals opens it and marks it", (await now()) === "Signals" && (await tabsOn()) === 0, await now());
    await pic("41-menu-signals");
    await line("lookalikes").click();
    await p.getByRole("heading", { name: /lookalikes|like/i }).first().waitFor();
    check("a tap on Lookalikes opens it and marks it", (await now()) === "Lookalikes" && (await tabsOn()) === 0, await now());
    await pic("42-menu-lookalikes");
    await menu.locator('[data-half="deals"]').click();
    await menu.locator('[data-half][aria-current]').waitFor();
    // With no deal yet, a first visit to Pipeline starts with Money's set-up. Deals is one more tap.
    await sleep(800);
    if ((await now()) !== "Deals") await menu.locator('[data-half="deals"]').click();
    await menu.locator('[data-half="deals"][aria-current]').waitFor();
    await p.locator("#tp-page").getByRole("button").first().waitFor();
    check("in Pipeline, Deals is marked and nothing of Crystal Ball", (await now()) === "Deals", await now());
    await pic("43-menu-pipeline");
    await menu.locator('[data-nav="community"]').click();
    await menu.locator("[data-line]").first().waitFor();
    const room = await menu.evaluate((e) => { const l = e.querySelector(".u3-navlist")!; return { all: l.scrollHeight, seen: l.clientHeight, left: e.querySelector(".m-account")!.getBoundingClientRect().top - l.lastElementChild!.getBoundingClientRect().bottom }; });
    check("in Community too, with all three groups open, nothing scrolls", room.all <= room.seen, room);
    console.log("     the menu's room at 900 high:", JSON.stringify(room));
    await pic("43b-menu-community");
    await line("looking").click();
    await p.locator("[data-looking]").waitFor();
    check("from another page, a tap on Visitors goes straight there", (await now()) === "Visitors", await now());
    await menu.getByRole("button", { name: "Collapse the sidebar" }).click();
    await line("looking").waitFor({ state: "detached" });
    check("folded to its icons, the menu has no lines and the page has its tabs back", (await tabsOn()) === 1 && (await menu.locator(".u3-half").count()) === 0);
    await pic("44-menu-folded");
    await menu.getByRole("button", { name: "Expand the sidebar" }).click();
    await line("looking").waitFor();
    await p.context().close();
    const m = await open("jo", 390);
    await m.locator("[data-looking]").waitFor();
    check("the phone keeps its tabs", (await m.locator("[data-crystal-views]").filter({ visible: true }).innerText()).replace(/\s*\d+\s*/g, "").split(/\n+/).join() === "Signals,Lookalikes,Visitors", await m.locator("[data-crystal-views]").innerText());
    await sleep(500);
    if (SHOTS) await m.screenshot({ path: path.join(SHOTS, "45-phone-390.png") });
    await m.context().close();
  }
  await stop();
  await browser.close();
  check("no page threw", !errors.length, errors);
} catch (e) {
  if (SHOTS) await lastPage?.screenshot({ path: path.join(SHOTS, "zz-last.png") }).catch(() => {});
  check("the suite ran to its end", false, [lastPage?.url(), e instanceof Error ? e.stack : e]);
}
children.forEach((c) => c.kill("SIGKILL"));
web.close();
await db.end().catch(() => {});
await sleep(300);
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
await adminDb.end().catch(() => {});
rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
