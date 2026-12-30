/**
 * The new "Who's looking" page (RN_LOOK2: app/post/ui3/look2, lib/visitors/people.ts, read.ts), on the made-up world in
 * scripts/look2-world.mts and a real Postgres:
 *
 *   1. what shows for what is picked, as plain facts: the time, the place, the filters, the order, the headline, the chart, the address;
 *   2. what the server sends: nothing new while the switch is off, no name to Free, another member's link to nobody, day and month ends;
 *   3. a built server and a real browser at 390 and 1280: the list, the menus and the sheet by keyboard, the panel, Add all with its Undo,
 *      set-up with a website alone and with no profile, Home's card, and no word of a company in anything Free is sent.
 *
 *   RN_TEST_DATABASE_URL=postgres://… npm run build && npx tsx scripts/test-look2.mts     SHOTS=<folder> keeps a picture of each state
 */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import * as X from "./warm2-world.mts";
import { LOOK_ENV, MANY, SECRET, writeLook } from "./look2-world.mts";
import * as M from "../app/post/ui3/look2/model";
import type { LookingRow, LookingView } from "../lib/visitors/read";
import { dayOf } from "../lib/visitors/core";

const BASE = process.env.RN_TEST_DATABASE_URL ?? "";
if (!BASE) {
  console.log("RN_TEST_DATABASE_URL is not set, so the new Who's looking page is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
const ROOT = path.join(import.meta.dirname, "..");
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------- 1. what shows ---------- */
{
  const today = "2027-01-02";
  const back = (n: number) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
  const row = (key: string, days: [number, string[]][], more: object = {}): LookingRow => ({ key, id: key, name: key, website: `${key}.example`, locked: false, shut: false, client: null, about: {}, days: days.map(([d, pages]) => ({ day: back(d), pages })), latest: back(days[0][0]), dayCount: days.length, ...more }) as unknown as LookingRow;
  const who = (key: string, name: string, company: string | null, at: string | null, days: number[], others: number[] = []) => ({ key, name, company, row: at, opened: [{ study: "Dunmere Freight case study", days: days.map(back), others: others.map(back), forwarded: others.length ? "1 new reader: likely forwarded" : null }], write: null });
  const mine = [row("fern", [[0, ["pricing", "profile"]], [2, ["home"]], [9, ["profile"]]]), row("juniper", [[1, ["about"]]]), row("vault", [[5, ["profile"]], [6, ["profile"]]], { id: null, name: null, website: null, locked: true }), row("old", [[13, ["home"]]]), row("older", [[14, ["home"]]]), row("oldest", [[59, ["home"]]]), row("client", [[3, ["home"]]], { client: "client" })];
  const v = { mine, look2: { since: back(100), links: 3, people: [who("p1", "Renee Colemade", "Juniper", "juniper", [1, 4]), who("p2", "Ada Alonemade", null, null, [3]), who("p3", "Tom Harbormade", "Harborqa", null, [2])] } } as unknown as LookingView;
  const none = new Set<string>();
  const all = { fits: () => true, warm: (r: LookingRow) => r.key === "fern", known: (r: LookingRow) => r.key === "juniper" };
  const rows = M.rowsOf(v, none);
  const at = (s: Partial<M.Show>) => M.shownRows(rows, { ...M.START, ...s }, today, all);
  const keys = (s: Partial<M.Show>) => at(s).map((x) => x.key).join();
  check("the page opens on the last 14 days, the most days first", M.START.time === 14 && keys({}) === "fern,vault,juniper,p3,client,p2,old".replace("vault,juniper", "juniper,vault"), keys({}));
  check("7, 14, 30 and 60 days each hold exactly those days: the last day in is shown and the one before is not", keys({ time: 7 }) === "fern,juniper,vault,p3,client,p2" && !keys({}).includes("older") && keys({ time: 30 }).includes("older") && !keys({ time: 30 }).includes("oldest") && keys({ time: 60 }).includes("oldest"));
  check("a row counts days, never how often: two pages on one day are one", at({}).find((x) => x.key === "fern")!.n === 3 && at({}).find((x) => x.key === "juniper")!.n === 2);
  check("a place shows only what was looked at there, and counts only those days", at({ place: "site" }).find((x) => x.key === "fern")!.n === 2 && keys({ place: "case" }) === "juniper,p3,p2", keys({ place: "case" }));
  check("Latest puts the last day first", keys({ order: "latest" }).startsWith("fern,juniper,p3"), keys({ order: "latest" }));
  check("Fits me and Warm path never speak of a company with no name, and New to me leaves out the pipeline and the member's client", keys({ only: ["fits"] }) === "fern,juniper,client,old" && keys({ only: ["warm"] }) === "fern" && keys({ only: ["fresh"] }) === "fern,vault,p3,p2,old", [keys({ only: ["fits"] }), keys({ only: ["fresh"] })]);
  check("one row a company: a person joins the row the server named, a typed company has its own, and one with none stands alone", rows.length === 9 && rows.find((x) => x.key === "juniper")!.people.length === 1 && rows.filter((x) => !x.r).length === 2);
  check("a company marked Not a fit leaves the list, and the person who opened the member's link stays under the company they typed", (() => { const xs = M.rowsOf(v, new Set(["juniper"])); return !xs.some((x) => x.key === "juniper") && xs.some((x) => x.key === "p1" && !x.r); })());
  check("the headline counts the rows shown, companies and people apart", M.headWords(at({})) === "6 companies and 1 person looked at you." && M.headWords(at({ only: ["warm"] })) === "1 company looked at you." && M.showWords(at({ place: "case" })) === "Show 2 companies and 1 person" && M.showWords([]) === "Nothing to show", M.headWords(at({})));
  check("no word on the page counts visits", !/visit/i.test([M.headWords(at({})), M.noneWords(M.START), M.dayCount(6), M.dotWords(at({})[0].seen), M.sinceWords(back(3), M.START, today)].join(" ")));
  check("nobody shown says what was picked, or the time", M.noneWords({ ...M.START, place: "site" }) === "No company fits what you picked." && M.noneWords(M.START) === "No company Merlin could name in the last 14 days.");
  check("a member new for less than the time picked is told since when, and not once it is past", M.sinceWords(back(12), M.START, today) === "Merlin started looking Dec 21." && M.sinceWords(today, M.START, today) === "Merlin started looking today." && M.sinceWords(back(13), M.START, today) === null && M.sinceWords(back(13), { time: 30 }, today) !== null);
  const chart = M.chartOf(at({}), 14, today);
  check("the chart has a bar for each day picked, and its companies are the rows'", chart.length === 14 && chart[13].day === today && chart[13].n.site === 1 && chart[13].n.profile === 1 && chart[13].rows === 1 && chart.reduce((n, d) => n + d.rows, 0) === at({}).reduce((n, x) => n + x.n, 0));
  check("what they looked at counts each company once, the most first", same(M.readOf(at({})).slice(0, 2), [{ what: "Dunmere Freight case study", place: "case", n: 3 }, { what: "Home page", place: "site", n: 3 }]), M.readOf(at({})));
  for (const s of [M.START, { time: 30, place: "profile", only: ["fits", "fresh"], order: "latest" }, { time: 60, place: null, only: ["warm"], order: "days" }] as M.Show[]) check(`what is picked comes back from the address: "${M.lookCode(s)}"`, same(M.lookFrom(M.lookCode(s)), s));
  check("an address nobody made opens the page as it starts", same(M.lookFrom("9.nowhere.<b>"), M.START) && same(M.lookFrom(null), M.START) && M.lookCode(M.START) === "");
  check("Fits me and Warm path are not on Free at all, and Fits me needs an ideal client", same(M.extrasFor({ name: "free", used: 0, ultra: false }, true), ["fresh"]) && same(M.extrasFor({ name: "pro", used: 0, ultra: false }, false), ["warm", "fresh"]) && M.extrasFor(null, true).length === 3);
  const many = Array.from({ length: 40 }, (_, i) => row(`m${i}`, [[1, ["home"]]]));
  const full = M.shownRows(M.rowsOf({ mine: [...many, ...mine] } as unknown as LookingView, none), M.START, today, all);
  check("Add all takes only what shows, by name, new to the pipeline and not a client, 25 at the most", M.addable(full, none).length === 25 && same(M.addable(at({}), new Set(["fern"])), ["juniper", "old"]) && M.addable(at({ time: 7 }), none).length === 2, M.addable(at({}), new Set(["fern"])));
  const n = (k: number) => M.shownRows(M.rowsOf({ mine: Array.from({ length: k }, (_, i) => row(`z${i}`, [[1, ["home"]]])) } as unknown as LookingView, none), M.START, today, all);
  check("one company is one, and four are four", n(0).length === 0 && M.headWords(n(1)) === "1 company looked at you." && M.headWords(n(4)) === "4 companies looked at you.", [M.headWords(n(1)), M.headWords(n(4))]);
  const reads = ["lib", "app"].flatMap((d) => readdirSync(d, { recursive: true, encoding: "utf8" }).map((f) => `${d}/${f}`)).filter((f) => /\.tsx?$/.test(f) && /\b(peopleByLink|LinkPerson)\b|look2[!?]?\.people/.test(readFileSync(f, "utf8")));
  check("who opened a member's own link is read by this page alone: no Slack, email, admin or connector code has it", reads.length > 0 && reads.every((f) => /^lib\/visitors\/(read|people)\.ts$/.test(f) || f.startsWith("app/post/ui3/look2/")), reads);
  check("a person is named by what they opened, by their first name", M.lastWords(at({}).find((x) => x.key === "p2")!) === "Ada opened your Dunmere Freight case study" && M.openedWords({ name: "Ada", other: false }, "Case study") === "Ada opened your case study");
  const sent = M.shownRows(M.rowsOf({ mine: [], look2: { since: null, links: 2, people: [who("q1", "Renee Colemade", "Juniper", null, [4], [1]), who("q2", "Tom Harbormade", "Harborqa", null, [20], [2])] } } as unknown as LookingView, none), M.START, today, all);
  // A company that looked itself, whose link was opened by someone else too.
  const fwd = (time: M.Time) => M.shownRows(M.rowsOf({ mine: [row("juniper", [[2, ["pricing"]], [9, ["home"]]])], look2: { since: null, links: 1, people: [who("q3", "Renee Colemade", "Juniper", "juniper", [9], [1, 3, 5])] } } as unknown as LookingView, none), { ...M.START, time }, today, all);
  const [listed] = fwd(14), bars = M.chartOf(fwd(14), 14, today);
  check("a day someone else opened the link is no day of the company's: not in its number, its dots or the chart, and still in what it says", listed.n === 2 && M.dotWords(M.ownSeen(listed.seen)) === "Website 2 days, Case studies 1 day" && bars.filter((d) => d.rows).map((d) => d.day).join() === [back(9), back(2)].join() && listed.seen.filter((e) => e.who?.other).length === 3 && !!listed.r && M.readOf(fwd(14)).every((x) => x.n === 1), listed);
  const only = M.shownRows(M.rowsOf({ mine: [row("juniper", [[9, ["home"]]])], look2: { since: null, links: 1, people: [who("q4", "Renee Colemade", "Juniper", "juniper", [9], [1, 3])] } } as unknown as LookingView, none), { ...M.START, time: 7 }, today, all);
  check("with nothing else in the days picked the row is that reader's, never the company's", only.length === 1 && !only[0].r && M.byOther(only[0]) && only[0].n === 2 && M.headWords(only) === "1 person looked at you.", only);
  check("a forwarded link never puts the name on someone else's reading, in the row or in the company", M.lastWords(sent[0]) === "Someone with Renee's link opened your Dunmere Freight case study" && sent[0].seen.map((e) => `${e.who!.other}${e.who!.forwarded ? "+" : ""}`).join() === "true+,false" && !M.byOther(sent[0]) && sent[0].n === 1 && sent[1].n === 1 && M.byOther(sent[1]) && M.headWords(sent) === "1 company and 1 person looked at you.", sent);
}

/* ---------- 2. what the server sends ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-look2-"));
writeLook(dir);
const DB = `rn_look2_${process.pid}`;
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
Object.assign(process.env, { ...LOOK_ENV, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), DATABASE_URL: url, RN_PUBLIC_URL: "https://merlin.example.com" });

try {
  const t = await import("../lib/table");
  const S = await import("../lib/visitors/store");
  const R = await import("../lib/visitors/read");
  await S.syncProfiles();
  const key = (await S.profilesKey())!;
  const site = (await S.addWebsite("mem_jo", "www.jordanaverly.example")) as { key: string };
  const freeSite = (await S.addWebsite("mem_free", "fayellerton.example")) as { key: string };
  await db.query("UPDATE visitor_sites SET since = current_date - 40, heard = now()");
  await db.query("UPDATE visitor_pages SET since = current_date - 40");
  const put = (company: string, days: number[], page: string, k = key, slug = "jordan-avery-made", ms = Date.now()) =>
    db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT d::date, $2, $3, $4, 'Sales', $5 FROM unnest($1::text[]) AS d ON CONFLICT DO NOTHING", [days.map((d) => dayOf(ms, d)), company, k, slug, page]);
  const own = (company: string, days: number[], page: string) => put(company, days, page, site.key, "");
  await own("ha.example", [0, 1, 3, 6, 8, 10], "pricing");
  await own("ju.example", [1, 2], "about");
  await put("ju.example", [2, 5], "profile");
  await put("fe.example", [0, 4, 11], "profile");
  await own("ti.example", [5], "home");
  await put(SECRET.site, [1, 2], "profile");
  await own("lu.example", [2], "home");
  await put("br.example", [20, 22], "profile");
  for (const [c, days, page] of [["ha.example", [0, 1, 3], "pricing"], [SECRET.site, [1, 2, 5], "home"], ["ti.example", [2], "home"], ["br.example", [6], "home"], ["wr.example", [9], "about"]] as const) await put(c, [...days], page, freeSite.key, "");
  await put(SECRET.site, [3], "profile", key, "fay-view-made");

  const meOf = async (id: string) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return t.tableInternals.memberIndex(seed, s).byId.get(id)!; };
  const view = async (id: string, ms = Date.now()) => (await R.lookingView(await meOf(id), "https://merlin.example.com", ms))!;
  const me = async (k: string) => (await t.buildView(X.TOK(k))).me as Any;
  const meOn = await me("jo");
  delete process.env.RN_LOOK2;
  const off = await view("mem_jo");
  const meOff = await me("jo");
  check("off: the page, Home and the member's own record are sent nothing new", !("look2" in off) && !("look2" in meOff) && (await R.lookingHome(await meOf("mem_jo"), "x")) === null && !/Renee|Harborqa/.test(JSON.stringify(off)));
  process.env.RN_LOOK2 = "1";
  const pro = await view("mem_jo");
  check("on: the same companies, with the people who opened this member's own links beside them", !!meOn.look2 && same(pro.mine.map((r) => r.key), off.mine.map((r) => r.key)) && pro.look2!.people.map((p) => p.name).sort().join() === "Ada Alonemade,Renee Colemade,Tom Harbormade" && pro.look2!.links === 4, pro.look2);
  const juniper = pro.mine.find((r) => r.website === "ju.example")!;
  const by = (n: string) => pro.look2!.people.find((p) => p.name.startsWith(n))!;
  check("a person is on their company's row when it looked by name, and forwarding is said", by("Renee").row === juniper.key && by("Tom").row === null && by("Tom").opened[0].forwarded === "1 new reader: likely forwarded" && by("Tom").opened[0].days.join() === dayOf(Date.now(), 2) && by("Tom").opened[0].others.join() === dayOf(Date.now(), 1) && by("Renee").opened[0].others.length === 0 && by("Renee").opened[0].days.length === 2, pro.look2!.people);
  check("opening a link takes none of the month's names", pro.plan!.used === off.plan!.used);
  const everyone = await Promise.all(["mem_jo", "mem_free", "mem_li", "mem_go", "mem_none", "mem_au"].map(async (id) => JSON.stringify([await view(id), await R.lookingHome(await meOf(id), "x")])));
  check("another member's link reaches nobody", !everyone.some((x) => /Otherperson|Hiddenmade/.test(x)) && !everyone.slice(1).some((x) => /Renee|Harborqa|Ada Alone/.test(x)));
  const free = await view("mem_free");
  const lockedFree = free.mine.filter((r) => r.locked);
  // The name the member typed themselves is theirs to see. Everything else sent has no name, address or way to one.
  const bare = JSON.stringify({ ...free, look2: { ...free.look2, people: [] } });
  check("Free: days and kinds only: no name, no website, no logo's address, no id, and the person they wrote to is not tied to a row", lockedFree.length > 0 && lockedFree.every((r) => !r.id && !r.name && !r.website) && !/Selwick|lo\.example/i.test(bare) && free.look2!.people[0].row === null && free.look2!.people[0].name === "Vince Vaultmade", free.look2);
  check("Free: every day of a locked company is there to draw, as a day and a kind of page", lockedFree.some((r) => r.days.length === 4) && lockedFree.every((r) => r.days.every((d) => /^\d{4}-\d\d-\d\d$/.test(d.day))));
  const home = (await R.lookingHome(await meOf("mem_free"), "x"))!;
  check("Home's card for Free has no name either, and its number is the tab's", !/Selwick|lo\.example|Halcyon|Tidewell/i.test(JSON.stringify(home.rows.filter((r) => r.locked))) && home.n === (await R.lookingCount(await meOf("mem_free"))) && home.rows.length === 2, home);
  const homePro = (await R.lookingHome(await meOf("mem_jo"), "x"))!;
  check("Home's number for Pro is the tab's own 7 days", homePro.n === (await R.lookingCount(await meOf("mem_jo"))) && homePro.ready && homePro.n === 5, homePro.n);
  check("nobody looked and nothing set up: no number, and not ready", await (async () => { const h = (await R.lookingHome(await meOf("mem_none"), "x"))!; return h.n === 0 && !h.ready && h.rows.length === 0; })());

  /* Not a fit */
  const hide = (on: boolean) => t.tableInternals.mutate((d) => void ((d.profiles.mem_jo as Any).ui3Hidden = on ? [juniper.id] : undefined));
  const was = await R.lookingCount(await meOf("mem_jo"));
  await hide(true);
  check("Not a fit leaves the tab's number too, and Undo brings it back", (await R.lookingCount(await meOf("mem_jo"))) === was - 1 && (await hide(false), (await R.lookingCount(await meOf("mem_jo"))) === was));

  // Marked while it had a name, then a move to Free: the tab, Home and the list hold it alike.
  const proNow = structuredClone(((await t.loadState()) as Any).billing.members.mem_jo);
  const planTo = (b: object) => t.tableInternals.mutate((d) => void ((d as Any).billing.members.mem_jo = b));
  await planTo({ trialStartedAt: X.ago(40), trialEndsAt: X.ago(26) });
  const shutNow = (await view("mem_jo")).mine.find((r) => r.locked && r.dayCount && !r.client)!;
  const marked = pro.mine.find((r) => r.key === shutNow?.key)!.id!;
  await t.tableInternals.mutate((d) => void ((d.profiles.mem_jo as Any).ui3Hidden = [marked]));
  const [low, lowHome, lowTab] = [await view("mem_jo"), (await R.lookingHome(await meOf("mem_jo"), "x"))!, await R.lookingCount(await meOf("mem_jo"))];
  const lowList = M.rowsOf(low, new Set([marked])).filter((x) => x.r?.dayCount && !x.r.client).length;
  check("Not a fit and then a move to Free: the tab, Home and the list say the same number", low.plan!.name === "free" && lowTab === lowHome.n && lowTab === lowList && lowTab === was, [lowTab, lowHome.n, lowList, was]);
  await planTo(proNow);
  await hide(false);

  /* the days, at the ends of months and years, and through a clock change */
  for (const at of ["2026-12-25T15:00:00Z", "2026-12-28T04:30:00Z", "2026-12-31T23:30:00Z", "2027-01-01T04:59:00Z", "2027-01-01T18:00:00Z", "2027-03-14T12:00:00Z", "2027-11-07T12:00:00Z"]) {
    const ms = Date.parse(at);
    await db.query("DELETE FROM visitor_days WHERE slug = 'lin-view-made'");
    await put("wr.example", [0, 6, 7, 13, 14, 29, 30, 59], "profile", key, "lin-view-made", ms);
    const v = await view("mem_li", ms);
    const rows = M.rowsOf(v, new Set());
    const n = M.TIMES.map((time) => M.shownRows(rows, { ...M.START, time }, v.today, { fits: () => true, warm: () => true, known: () => false })[0]?.n ?? 0);
    check(`${at}: 7, 14, 30 and 60 days hold 2, 4, 6 and 8 days, and today is New York's`, same(n, [2, 4, 6, 8]) && v.today === dayOf(ms) && M.daysOf(60, v.today)[59] === v.today, [v.today, n]);
  }
  await db.query("DELETE FROM visitor_days WHERE slug = 'lin-view-made'");
  // 50 companies at Avery's profile, for a long list.
  for (const [i, c] of MANY.entries()) await put(c.site, [i % 6, ...(i % 3 ? [8] : [])], "profile", key, "avery-audit-made");
  await t.tableInternals.mutate((d) => void ((d as Any).profiles.mem_au.onboarded = true));
  const fifty = await view("mem_au");
  check("50 companies: 50 rows, all by name while the month's 50 last", fifty.mine.length === 50 && fifty.mine.every((r) => !r.locked) && fifty.plan!.used === 50, [fifty.mine.length, fifty.plan]);

  /* ---------- 3. a built server and a browser ---------- */
  /** Revenue Nomad's lookup, made up: it knows one sign-in email once `known` is set. */
  let known = false;
  const rn = createServer((_q, res) => (known ? (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify({ found: true, profile: { role_category: null, headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: null, profile_url: "https://revenuenomad.com/operators/nia-view-made" }, engagements: [] }))) : (res.writeHead(404), res.end())));
  await new Promise<void>((r) => rn.listen(0, "127.0.0.1", () => r()));
  const PORT = Number(process.env.LOOK2_PORT ?? outer.LOOK2_PORT ?? 7561);
  const U = `http://localhost:${PORT}`;
  const { cpSync } = await import("node:fs");
  const live = path.join(dir, "live");
  mkdirSync(live);
  for (const f of ["intel-seed.json", "intel.json"]) cpSync(path.join(dir, f), path.join(live, f));
  const next = async (env: Record<string, string>) => {
    let log = "";
    const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...outer, ...LOOK_ENV, RN_DATA_DIR: live, RN_INTEL_SEED: path.join(live, "intel-seed.json"), DATABASE_URL: url, RN_PUBLIC_URL: U, RN_SCAN_TEST: "1", RN_STRICT_PASSES: "log", RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: "made-up-key-for-this-suite", RN_PLATFORM_BASE: `http://127.0.0.1:${(rn.address() as AddressInfo).port}`, ...env } as unknown as NodeJS.ProcessEnv });
    children.push(p);
    p.stdout!.on("data", (d) => (log += d));
    p.stderr!.on("data", (d) => (log += d));
    for (let i = 0; i < 240 && !(await fetch(`${U}/api/health`).then((r) => r.ok, () => false)); i++) await sleep(250);
    return { log: () => log, stop: async () => { p.kill(); for (let i = 0; i < 40 && p.exitCode === null && p.signalCode === null; i++) await sleep(100); } };
  };
  const require = createRequire(import.meta.url);
  const pw = (() => { try { return require("playwright"); } catch { return require(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright")); } })() as typeof import("playwright");
  type Page = import("playwright").Page;
  const browser = await pw.chromium.launch();
  const problems: string[] = [];
  /** Everything the server sent a page, to look for a name in. */
  const sent = new Map<Page, string[]>();
  const open = async (k: string, w: number, to = "/?p=radar&look=1") => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, reducedMotion: "reduce", deviceScaleFactor: SHOTS ? 2 : 1, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.addInitScript("window.__name = (f) => f;");
    await ctx.addCookies([{ name: "rn_table", value: X.TOK(k), url: U }]);
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort());
    const p = await ctx.newPage();
    p.setDefaultTimeout(20_000);
    sent.set(p, []);
    p.on("response", (r) => void (/\/api\/|\/\?|\/$/.test(r.url()) && r.text().then((x) => sent.get(p)!.push(`${r.url()} ${x}`), () => {})));
    p.on("pageerror", (e) => problems.push(`${k} ${w}: ${e.message}`));
    p.on("console", (m) => m.type() === "error" && /Cannot update a component|Hydration|key" prop/.test(m.text()) && problems.push(`${k} ${w}: ${m.text().slice(0, 200)}`));
    // Merlin's own offer to invite, once a LinkedIn file is in, comes over any page.
    await p.addLocatorHandler(p.getByRole("dialog", { name: /in your network$/ }), async (d) => void (await d.getByRole("button", { name: "Close" }).click()));
    await p.goto(U + to, { waitUntil: "domcontentloaded" });
    return p;
  };
  const pipeSize = (j: Any): number => (j.pipeline ?? j).entries.length;
  const listed = async (p: Page) => (await p.locator("[data-look2] .l2-rows, [data-looking=setup]").first().waitFor(), await sleep(700));
  const h1 = (p: Page) => p.locator("[data-looking] h1").first().innerText().then((x) => x.replace(/\u00a0/g, " "));
  const names = (p: Page) => p.locator("[data-looking-row] .l2-t b").evaluateAll((xs) => xs.map((x) => (x.firstChild as Text).textContent!));
  const shot = async (p: Page, name: string, w: number, full = true) => {
    const o = await p.evaluate(() => {
      const root = document.querySelector(".l2-sheet") ?? document.querySelector("[data-looking], [data-home-look]") ?? document.body;
      const all = (q: string) => [...root.querySelectorAll<HTMLElement>(q)].filter((e) => e.offsetParent);
      return { over: document.documentElement.scrollWidth - innerWidth, cut: all(".m-btn, h1, h2, h3, .l2-pick, .l2-chip, .l2-t b, .l2-t small").filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText.slice(0, 40)), small: all("button, a.m-btn").filter((e) => e.getBoundingClientRect().height < 36 && !e.closest("p") && !e.matches("[role=switch]")).map((e) => `${e.className} ${e.innerText.slice(0, 30)}`), dash: /\u2014/.test(root.textContent ?? ""), visits: /\d+ visits?\b/i.test(root.textContent ?? "") };
    });
    check(`${name} at ${w}: nothing runs off the side, no cut words, buttons big enough, no count of visits`, o.over <= 0 && !o.cut.length && !o.small.length && !o.dash && !o.visits, o);
    if (!SHOTS) return;
    const bars = await p.addStyleTag({ content: "nav.m-tabbar, .m-tabbar, .toasts { display: none !important; } .ui3 header { position: static !important; }" });
    // The page scrolls inside itself: a taller window shows more of it.
    if (full) await p.setViewportSize({ width: w, height: w < 500 ? 1500 : 1250 });
    await sleep(250);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: full });
    if (full) await p.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
    await bars.evaluate((e) => (e as Element).remove());
  };

  const on = await next({});
  const file = await fetch(`${U}/api/paths`, { method: "POST", headers: { "content-type": "application/json", origin: U, cookie: `rn_table=${X.TOK("jo")}` }, body: JSON.stringify({ op: "import", csv: X.LINKEDIN }) });
  check("the member's LinkedIn file is in, for the warm paths", file.status === 200);
  for (const w of [Number(process.env.LOOK2_WIDE ?? 1280), 390]) {
    const phone = w < 500;
    console.log(`\n${w} wide`);
    const p = await open("jo", w);
    await listed(p);
    await p.getByRole("dialog", { name: /in your network$/ }).getByRole("button", { name: "Close" }).click({ timeout: 1500 }).catch(() => {});
    const all = await names(p);
    check("Pro: the headline counts the rows below it, companies and the person with none", (await h1(p)) === "8 companies and 1 person looked at you.".replace("8", String(all.length - 1)) && all.includes("Ada Alonemade") && all.includes("Harborqa Mills") && all[0] === "Halcyon Freight", [await h1(p), all]);
    check("Juniper's row says who opened the case study last, by the name typed", (await p.locator("[data-looking-row]", { hasText: "Juniper Grid" }).innerText()).includes("Renee opened your Dunmere Freight case study"));
    check("the chart is on a computer only", (await p.locator("[data-look-chart]").count()) === (phone ? 0 : 1));
    check("each row says its days for a screen reader", /Website 6 days/.test(await p.locator("[data-looking-row]").first().locator(".sr-only").innerText()));
    await shot(p, "pro-list", w);
    if (!phone) {
      const btn = p.getByRole("button", { name: /^Time: / });
      // Focus moves a frame after the menu shows or goes, so it is waited for, up to 3 seconds: it must come to this very one.
      const focused = (q: string) => p.waitForFunction((at) => !!document.activeElement?.matches(at), q, { timeout: 3000 }).then(() => true, () => false);
      const PICKED = '[role=menu][aria-label="Time"] [role=menuitemradio][aria-checked="true"]';
      await btn.focus();
      await p.keyboard.press("Enter");
      const menu = p.getByRole("menu", { name: "Time" });
      await menu.waitFor();
      check("the time menu opens by keyboard on what is picked", (await focused(PICKED)) && (await menu.getByRole("menuitemradio").count()) === 4 && (await p.locator(PICKED).count()) === 1);
      if (SHOTS) await shot(p, "pro-time", w, false);
      await p.keyboard.press("Escape");
      check("Escape closes it and gives the button back", (await focused('button[aria-haspopup=menu][aria-label^="Time: "]')) && (await menu.count()) === 0);
      await p.keyboard.press("Enter");
      await menu.waitFor();
      check("opened again, it is on what is picked again", await focused(PICKED));
      await p.keyboard.press("ArrowDown");
      await p.keyboard.press("Enter");
      await sleep(300);
    } else {
      await p.getByRole("button", { name: "Last 14 days" }).click();
      const sheet = p.locator("[data-look-sheet]");
      await sheet.waitFor();
      await sheet.getByRole("button", { name: "30 days" }).click();
      check("on a phone the sheet's button says how many will show, and nothing changed yet", /^Show \d+ companies and 1 person$/.test(await sheet.locator(".l2-go").innerText()) && same(await names(p), all));
      await shot(p, "pro-sheet", w, false);
      await p.keyboard.press("Escape");
      check("Escape closes the sheet with nothing picked", (await sheet.count()) === 0 && same(await names(p), all));
      await p.getByRole("button", { name: "Last 14 days" }).click();
      await sheet.getByRole("button", { name: "30 days" }).click();
      await sheet.locator(".l2-go").click();
      await sleep(300);
    }
    const month = await names(p);
    check("30 days shows one more, and the address keeps it", month.length === all.length + 1 && month.includes("Brightline") && /[?&]look=1/.test(p.url()) && /show=30/.test(p.url()), [month, p.url()]);
    await p.reload();
    await listed(p);
    check("a refresh opens it as it was", same(await names(p), month));
    // One company.
    await p.locator("[data-looking-row]", { hasText: "Halcyon Freight" }).click();
    const one = p.locator("[data-looking-one]");
    await one.locator("[data-look-main]").waitFor();
    await sleep(500);
    check("one company: a single main button, and beside it Add to targets, Not a fit and Wrong company", (await one.locator(".m-btn-primary").count()) === 1 && (await one.getByRole("button", { name: "Not a fit" }).count()) === 1 && (await one.getByRole("button", { name: "Wrong company" }).count()) === 1 && (await one.getByRole("button", { name: "Add to targets" }).count()) === 1, await one.innerText());
    check("the person beside it is never said to have looked", !/(Dana|Ruth)[^.]*(looked|visited|read your|opened)/i.test(await one.innerText()));
    await shot(p, "pro-company", w);
    if (phone) {
      await p.goBack();
      await sleep(300);
      check("Back from a company is the list, with 30 days still picked", same(await names(p), month) && /show=30/.test(p.url()));
    }
    check("on the page too, a forwarded link says someone with it, never the name", (await p.locator("[data-looking-row]", { hasText: "Harborqa Mills" }).innerText()).includes("Someone with Tom's link opened your Dunmere Freight case study"));
    // The second half of a double tap: the button at the same place now stands for the next company.
    const twice = async (which: string) => {
      const before = await names(p);
      const tapped = await p.evaluate(async (label) => {
        const btn = () => [...document.querySelectorAll<HTMLButtonElement>("[data-looking-one] .l2-no button")].find((b) => b.innerText === label);
        const head = () => document.querySelector("[data-looking-one] h2")?.textContent;
        const was = head();
        btn()!.click();
        for (let i = 0; i < 600 && head() === was; i++) await new Promise((r) => requestAnimationFrame(r));
        const next = head();
        btn()?.click();
        return [was, next, String(!!btn())];
      }, which);
      await sleep(1500);
      const left = await names(p);
      return { tapped, gone: before.filter((n) => !left.includes(n)) };
    };
    /** A row that was taken out is in the list again, waited for up to 3 seconds. */
    const back = (name: string) => p.locator("[data-looking-row]", { hasText: name }).waitFor({ timeout: 3000 }).then(async () => (await names(p)).includes(name), () => false);
    if (!phone) {
      for (const which of ["Not a fit", "Wrong company"]) {
        await p.locator("[data-looking-row]", { hasText: "Tidewell" }).click();
        await sleep(600);
        const x = await twice(which);
        check(`a quick double tap on ${which} takes out one company, never the next`, same(x.gone, ["Tidewell"]) && x.tapped[1]?.startsWith("Halcyon") && x.tapped[2] === "true", x);
        await p.locator(".toast").getByRole("button", { name: "Undo" }).first().click();
        check(`and Undo brings it back (${which})`, await back("Tidewell"));
        await sleep(600);
      }
    }
    // Not a fit, and its Undo.
    await p.locator("[data-looking-row]", { hasText: "Tidewell" }).click();
    await one.getByRole("button", { name: "Not a fit" }).click();
    await p.getByRole("button", { name: "Undo" }).first().waitFor();
    check("Not a fit takes the row out", !(await names(p)).includes("Tidewell"));
    await p.getByRole("button", { name: "Undo" }).first().click();
    check("and Undo puts it back", await back("Tidewell"), await names(p));
    // Taps are left alone for half a second after a row goes (useStill): no hand is this quick, the check is.
    await sleep(600);
    // Filters.
    const pick = async (chip: string) => {
      if (!phone) return p.locator(".l2-wide").getByRole("button", { name: chip }).click();
      await p.locator(".l2-phone .l2-pick").nth(1).click();
      await p.locator("[data-look-sheet]").getByRole("button", { name: chip }).click();
      await p.locator("[data-look-sheet] .l2-go").click();
    };
    await pick("Warm path");
    await sleep(900);
    const warm = await names(p);
    check("Warm path leaves the companies someone can open the door to, and the headline follows", warm.length > 0 && warm.length < month.length && !warm.includes("Ada Alonemade") && (await h1(p)) === `${warm.length} ${warm.length === 1 ? "company" : "companies"} looked at you.`, [warm, await h1(p)]);
    await pick("New to me");
    await pick("Fits me");
    await sleep(500);
    await p.goto(`${U}/?p=radar&look=1&show=7.case.warm.fits`);
    await p.locator("[data-look2]").waitFor();
    await sleep(900);
    if (!(await names(p)).length) {
      check("nothing fits what is picked: it says so, with one way out", (await h1(p)) === "No company fits what you picked." && (await p.getByRole("button", { name: "Clear filters" }).count()) === 1);
      await shot(p, "pro-none", w);
      await p.getByRole("button", { name: "Clear filters" }).click();
      await sleep(300);
      check("Clear filters shows the list again and keeps the time", (await names(p)).length > 0 && /show=7(&|$)/.test(p.url()), p.url());
    } else check("Juniper is warm, fits and opened a link", same(await names(p), ["Juniper Grid"]), await names(p));
    await p.context().close();

    // 50 companies, and Add all with its Undo.
    const big = await open("au", w);
    await listed(big);
    check("50 companies: the headline says 50, 25 rows are drawn and Show more brings the rest", (await h1(big)) === "50 companies looked at you." && (await names(big)).length === 25);
    await big.getByRole("button", { name: "Show more" }).click();
    check("all 50 rows", (await names(big)).length === 50);
    await shot(big, "pro-fifty", w, false);
    // Added on another screen since this page was read: it was there before Add all, so Undo leaves it.
    const other = (await (await fetch(`${U}/api/visitors/mine`, { headers: { cookie: `rn_table=${X.TOK("au")}` } })).json()) as LookingView;
    const act = (action: object) => fetch(`${U}/api/table`, { method: "POST", headers: { cookie: `rn_table=${X.TOK("au")}`, "content-type": "application/json", origin: U }, body: JSON.stringify({ action }) }).then((r) => r.json()) as Promise<Any>;
    const before = other.mine.find((r) => r.name === M.shownRows(M.rowsOf(other, new Set()), M.START, other.today, { fits: () => true, warm: () => true, known: () => false })[0].r!.name)!;
    const put1 = await act({ type: "pipeline.add", companyIds: [before.id] });
    await big.locator("[data-look-addall]:visible").click();
    const undo = big.locator(".toast").getByRole("button", { name: "Undo" });
    await undo.waitFor();
    const deals = async () => pipeSize((await (await fetch(`${U}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${X.TOK("au")}` } })).json()) as Any);
    const added = await deals();
    await undo.click();
    await sleep(900);
    const kept = (await (await fetch(`${U}/api/table?pipeline=1`, { headers: { cookie: `rn_table=${X.TOK("au")}` } })).json()) as Any;
    check("Add all adds 25 and one Undo takes out all of them, and leaves the target that was there before", added === 25 && put1.made?.length === 1 && same((kept.pipeline ?? kept).entries.map((e: Any) => e.id), put1.made), [added, await deals(), put1.made]);
    await act({ type: "pipeline.remove", id: put1.made?.[0] });
    await big.context().close();

    // Free.
    const f = await open("free", w);
    await listed(f);
    const fr = await names(f);
    check("Free: the same list, each company by its kind, with one way to the names", fr.length >= 5 && (await f.locator("[data-look2]").getByRole("button", { name: /with Pro$/ }).count()) >= 1, fr);
    check("Free: Warm path and Fits me are not offered", (await f.getByRole("button", { name: /^(Warm path|Fits me)$/ }).count()) === 0);
    await shot(f, "free-list", w);
    await f.locator("[data-looking-row]").first().click();
    await sleep(500);
    await shot(f, "free-company", w);
    // What the member typed themselves, their own link, is the one place its name may be.
    const words = sent.get(f)!.filter((x) => !/\/api\/(evidence|case)/.test(x)).map((x) => x.replace(/"people":\[.*?\],"links"/s, "")).join("\n");
    const tiles = await f.locator("[data-look2] img").evaluateAll((xs) => xs.map((x) => (x as HTMLImageElement).src));
    check("Free: the locked company's name and website are in nothing the server sent, and in no picture's address", !/Selwick|lo\.example/i.test(words) && !tiles.some((x) => /lo\.example|c_lo/.test(x)) && words.includes("/api/visitors/mine"), [words.match(/.{80}(Selwick|lo\.example).{40}/i)?.[0], tiles]);
    await f.context().close();

    // Home.
    await db.query("DELETE FROM visitor_sites WHERE member = 'mem_none'");
    for (const [k, name] of [["jo", "home-pro"], ["free", "home-free"], ["none", "home-new"]] as const) {
      const h = await open(k, w, "/");
      const card = h.locator("[data-home-look]");
      await card.waitFor();
      await sleep(900);
      const text = await card.innerText();
      if (k === "none") check("Home, nothing set up: one small card", /See which companies look at you\./.test(text) && /Not now/.test(text), text);
      else check(`Home for ${k}: this week's companies, two of them, and one main button`, /^\d+ compan(y|ies) looked at you this week\.$/m.test(text) && (await card.locator("li").count()) === 2 && (await card.locator(".m-btn-primary").count()) === 1 && (k !== "free" || !/Selwick/.test(text)), text);
      if (SHOTS) await h.locator("[data-home-look]").scrollIntoViewIfNeeded();
      await shot(h, name, w, false);
      if (k === "none" && !phone) {
        await card.getByRole("button", { name: "Not now" }).click();
        await sleep(700);
        await h.reload();
        await sleep(2500);
        check("Not now keeps it away after a refresh", (await card.count()) === 0);
        await fetch(`${U}/api/table`, { method: "POST", headers: { cookie: `rn_table=${X.TOK("none")}`, "content-type": "application/json", origin: U }, body: JSON.stringify({ action: { type: "settings", lookLater: false } }) });
      }
      await h.context().close();
    }

    // Set-up: nothing yet, a website alone, and no Revenue Nomad profile.
    const s = await open("none", w);
    await listed(s);
    check("set-up: a member with no profile and no website has the page, with a way in at each place", (await h1(s)) === "See which companies look at you." && (await s.getByRole("button", { name: "Add it" }).count()) === 1 && (await s.getByRole("link", { name: "Create it" }).getAttribute("href")) === "https://www.revenuenomad.com/signup" && (await s.getByRole("link", { name: "Create it" }).getAttribute("target")) === "_blank");
    await shot(s, "setup", w);
    await s.getByRole("button", { name: "I already have one" }).click();
    await s.locator("[data-look-find]").waitFor();
    check("I already have one looks at once: none there, and the card says which email was looked for, with its two buttons", (await s.locator("[data-look-find] :is(.lk-tab, h2, .l2-p, .l2-mail, .m-btn)").allInnerTexts()).join(" | ") === "Almost there | No public profile uses none@merlin-people-made-up.co. | Use that email on Revenue Nomad, then look again. | Find my profile | Finish on Revenue Nomad", await s.locator("[data-look-find]").innerText());
    await shot(s, "setup-profile", w);
    await s.getByRole("button", { name: "Find my profile" }).click();
    await sleep(1200);
    check("not there yet: it says so, and the page and its button stay", (await s.locator("[data-look-find]").count()) === 1 && (await s.getByRole("button", { name: "Find my profile" }).count()) === 1 && (await s.locator("[data-look-find] .l2-said").innerText()) === "Your profile isn't public there yet. Try again in 10 minutes." && (await s.getByRole("button", { name: "I already have one" }).count()) === 1);
    await s.getByRole("button", { name: "Add it" }).click();
    await s.locator("#lk-site").fill("www.ju.example");
    await s.getByRole("button", { name: "Add my website" }).click();
    const question = "Is Juniper Grid your own firm?";
    await s.getByText(question).first().waitFor();
    check("a company's website is asked about by its name, with two buttons and the rule, and nothing is added yet", (await s.locator("[data-look-firm]").innerText()).replace(/\s*\n\s*/g, " ").startsWith(`${question} Add only a website that is yours. Yes, it's mine`) && (await s.locator("[data-look-firm] button").allInnerTexts()).join("|") === "Yes, it's mine|Use another website" && (await s.locator("[data-look-line]").count()) === 0, await s.locator("[data-look-firm]").innerText());
    await shot(s, "setup-company", w);
    await s.getByRole("button", { name: "Use another website" }).click();
    check("another website: the form is back, empty, with the rule by its button", (await s.locator("#lk-site").inputValue()) === "" && (await s.locator("[data-look-site]").innerText()).includes("Add only a website that is yours."));
    await s.locator("#lk-site").fill("ju.example");
    await s.getByRole("button", { name: "Add my website" }).click();
    await s.getByRole("button", { name: "Yes, it's mine" }).click();
    await s.locator("[data-look-line]").waitFor();
    check("yes, it's mine: the line to paste is there for it", (await s.locator("[data-look-line]").innerText()).includes("ju.example"));
    await s.getByRole("button", { name: "Remove ju.example" }).click();
    await s.getByRole("button", { name: "Add it" }).click();
    await s.locator("#lk-site").fill("niaellerton.example");
    await s.getByRole("button", { name: "Add my website" }).click();
    await s.locator("[data-look-line]").waitFor();
    check("one card of steps at a time", (await s.locator("[data-look-find]").count()) === 0);
    const put = s.locator("[data-look-line]");
    check("a website alone is enough: the line to paste, and what the website is built with", (await h1(s)) === "Merlin starts once the line is on your website." && /What is your website built with\?/.test(await put.innerText()) && (await put.locator("[data-look-steps]").count()) === 0);
    check("the privacy words are a recommendation, closed until it is opened", (await put.getByRole("button", { name: "Privacy recommendation" }).getAttribute("aria-expanded")) === "false" && !/uses Merlin to see/.test(await put.innerText()));
    await shot(s, "setup-website", w);
    if (w >= 1100) {
      // Beside the places, at a computer's window: nothing to scroll for.
      const beside = () => s.evaluate(() => { const r = (q: string) => document.querySelector(q)!.getBoundingClientRect(); const [a, b, pick] = [r(".l2-set > :first-child"), r("[data-look-line]"), r(".l2-builtwith")]; const li = [...document.querySelectorAll("[data-look-line] li")].at(-1)?.getBoundingClientRect(); return { level: Math.abs(a.top - b.top) < 1, side: b.left > a.right, pick: pick.bottom, last: li?.bottom ?? 0, tall: innerHeight, at: document.activeElement?.closest("[data-look-line]") ? "card" : "" }; });
      const was = await beside();
      check(`the card of steps at ${w} stands beside the places, tops level, with the picker on the screen and the focus in it`, was.level && was.side && was.pick < was.tall && was.at === "card", was);
    }
    const picker = put.locator(".l2-builtwith");
    const refused = async (button: string, what: string, holds: string) => {
      await put.getByRole("button", { name: button, exact: true }).click();
      const box = s.locator("[data-look-ask=not]");
      await box.waitFor();
      await sleep(what === "line" ? 8000 : 300);
      const got = [await box.getByRole("heading").innerText(), await box.locator("textarea").inputValue(), await s.locator(".toast").count(), await box.locator("a").count()] as const;
      check(`${button} at ${w}, refused by the browser: the box with the words, and it stays`, got[0] === `The ${what} didn't copy.` && got[1].startsWith(holds) && !got[2] && !got[3], got);
      if (what === "line") {
        await shot(s, "setup-not-copied", w, false);
        await s.evaluate(() => { document.execCommand = () => true; });
        await box.getByRole("button", { name: "Try again" }).click();
        await box.waitFor({ state: "detached" });
        await s.locator(".toast", { hasText: "The line is copied." }).first().waitFor();
        check(`and once it copies at ${w}, the box goes and it says so`, true);
        await s.evaluate(() => { document.execCommand = () => false; });
        await s.locator(".toast").first().waitFor({ state: "detached" });
      } else {
        await s.keyboard.press("Escape");
        await box.waitFor({ state: "detached" });
      }
      await sleep(500);
    };
    await picker.click();
    check("what it is built with opens every choice at once, in its three groups", (await put.locator(".l2-every b").allInnerTexts()).join("|") === "Website builders|Built by chatting|Anything else" && (await put.locator(".l2-every .l2-chip:visible").count()) === 15);
    await shot(s, "setup-pick", w);
    await picker.focus();
    await s.keyboard.press("Escape");
    check("Escape closes the list with the focus on its own button", (await picker.getAttribute("aria-expanded")) === "false" && !(await put.locator(".l2-every").isVisible()) && (await picker.evaluate((e) => e === document.activeElement)));
    await picker.click();
    await put.getByRole("button", { name: "Lovable" }).click();
    check("a website built by chatting: copy the request, paste it there, publish", (await put.getByRole("button", { name: "Copy the request" }).isVisible()) && (await put.locator("[data-look-steps=lovable] li").nth(3).innerText()) === "Click Publish and then Publish changes.");
    await shot(s, "setup-lovable", w);
    await picker.click();
    await put.locator(".l2-every").getByRole("button", { name: "WordPress" }).click();
    check("WordPress: its own steps, one statement each, the last one to open the website", (await put.locator("[data-look-steps=wordpress] li").count()) === 5 && (await put.locator("li").last().innerText()) === "Open your website to check it works." && (await picker.innerText()).trim() === "WordPress" && !(await put.locator(".l2-every").isVisible()));
    if (w >= 1100) {
      const last = await put.locator("li").last().evaluate((e) => e.getBoundingClientRect().bottom);
      check(`all of WordPress's steps are on the screen at ${w} by 900, with no scrolling`, last < 900 && (await s.locator(".l2-set > :first-child").evaluate((e) => e.getBoundingClientRect().top)) > 0, last);
    }
    await shot(s, "setup-wordpress", w);
    await picker.click();
    await put.getByRole("button", { name: "Something else" }).click();
    check("Something else: paste it just before </head>, then publish", /just before <\/head>/.test(await put.locator("[data-look-steps=else]").innerText()) && /Publish your website\./.test(await put.locator("[data-look-steps=else]").innerText()));
    await shot(s, "setup-else", w);
    await put.getByRole("button", { name: "Line not working?" }).click();
    check("the plain line and the security policy are one tap away, at the end of the steps", (await put.getByRole("button", { name: "Copy the plain line" }).isVisible()) && /for scripts and connections if your website has a content security policy/.test(await put.innerText()) && (await put.innerText()).includes("Open your website for 5 seconds in a browser that allows tracking."));
    await put.getByRole("button", { name: "Line not working?" }).click();
    await put.getByRole("button", { name: "Privacy recommendation" }).click();
    check("the recommendation opens to what to do, the statement and its button", /Add this statement to your privacy page\.\s+This website uses Merlin to see which companies visit, /.test(await put.innerText()) && !/if you have one/.test(await put.innerText()) && (await put.getByRole("button", { name: "Copy the statement" }).isVisible()));
    await shot(s, "setup-privacy", w);
    await s.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await s.evaluate(() => navigator.clipboard.writeText("before"));
    await put.getByRole("button", { name: "Ask Claude or ChatGPT" }).click();
    const askBox = s.locator("[data-look-ask=copied]");
    await askBox.waitFor();
    const clip = await s.evaluate(() => navigator.clipboard.readText());
    check("Ask Claude or ChatGPT: the prompt is copied by the time the two links are there", clip.startsWith("Add one line to every page of niaellerton.example,") && clip.includes("## Webflow") && (await askBox.innerText()).includes("Paste it where your website is connected.") && (await askBox.getByRole("link").evaluateAll((xs) => xs.map((x) => `${x.getAttribute("href")} ${x.getAttribute("target")}`))).join("|") === "https://claude.ai/new _blank|https://chatgpt.com/ _blank", clip.slice(0, 200));
    await shot(s, "setup-ask", w, false);
    await s.keyboard.press("Escape");
    await s.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) }, configurable: true }); document.execCommand = () => false; });
    await put.getByRole("button", { name: "Ask Claude or ChatGPT" }).click();
    await s.locator("[data-look-ask=not]").waitFor();
    check("not copied: no link to open, and the words are there to copy by hand", (await s.locator("[data-look-ask] a").count()) === 0 && (await s.locator("[data-look-ask] textarea").inputValue()) === clip);
    await s.keyboard.press("Escape");
    await s.locator("[data-look-ask]").waitFor({ state: "detached" });
    await sleep(500);
    // Every other copy button, refused: the same box, and it stays.
    await put.getByRole("button", { name: "Line not working?" }).click();
    for (const [button, what, holds] of [["Copy the line", "line", "<script>(function"], ["Copy the plain line", "plain line", "<script async src="], ["Copy the statement", "statement", "This website uses Merlin"]] as const) await refused(button, what, holds);
    await picker.click();
    await put.getByRole("button", { name: "Lovable" }).click();
    await refused("Copy the request", "request", "Add this line once,");
    await picker.click();
    await put.getByRole("button", { name: "Something else" }).click();
    await s.reload();
    await listed(s);
    check("and it is there after a refresh, with what they picked", (await s.locator("[data-look-line]").count()) === 1 && (await s.locator("[data-look-steps=else]").count()) === 1);
    if (w >= 1100) {
      // The narrowest window with two cards, then a tap from far down the page.
      await s.setViewportSize({ width: 1100, height: 900 });
      await sleep(300);
      check("at 1100 the two cards are side by side", await s.evaluate(() => document.querySelector("[data-look-line]")!.getBoundingClientRect().left > document.querySelector(".l2-set > :first-child")!.getBoundingClientRect().right));
      await shot(s, "setup-else-narrow", 1100);
      await s.setViewportSize({ width: w, height: 600 });
      await s.getByRole("button", { name: "Change the website" }).scrollIntoViewIfNeeded();
      await s.getByRole("button", { name: "Change the website" }).click();
      await sleep(900);
      const field = await s.locator("[data-look-site]").evaluate((c) => { const h = c.querySelector("h2")!.getBoundingClientRect(); const top = document.elementFromPoint(h.left + 10, h.top + h.height / 2); return { seen: !!top && c.contains(top) && h.top > 0, focus: document.activeElement?.id }; });
      check(`Change the website, tapped from down the page at ${w}: its card is in view under the bar, with the field ready`, field.seen && field.focus === "lk-site", field);
      await s.setViewportSize({ width: w, height: 900 });
    }
    await db.query("UPDATE visitor_sites SET heard = now() WHERE member = 'mem_none'");
    await s.reload();
    await listed(s);
    check("the line was heard from: it says so, with the alerts to choose", (await h1(s)) === "Merlin will tell you when a company looks." && (await s.locator("[data-looking]").innerText()).includes("Your website is on") && (await s.getByRole("button", { name: "Choose alerts" }).count()) === 1, await s.locator("[data-looking]").innerText());
    const gap = await s.locator("[data-looking] .lk-tab + .lk-h1").evaluate((h) => h.getBoundingClientRect().top - h.previousElementSibling!.getBoundingClientRect().bottom);
    check("the tab label stands clear of the headline under it", gap >= 8, gap);
    await shot(s, "setup-on", w);
    // The website turned out to be a company's.
    await db.query("UPDATE visitor_sites SET host = 'ju.example' WHERE member = 'mem_none'");
    await s.reload();
    await listed(s);
    const stopped = await s.locator("[data-looking]").innerText();
    check("a website that is a company's now asks at its place if the firm is theirs, has no switch, and lets them add another", stopped.includes(question) && !stopped.includes("Your website is on") && (await s.getByRole("switch").count()) === 0 && (await s.getByRole("button", { name: "Add it" }).count()) === 1 && (await s.locator("[data-look-line]").count()) === 0, stopped);
    await shot(s, "setup-stopped", w);
    await s.getByRole("button", { name: "Yes, it's mine" }).click();
    await s.getByRole("switch").first().waitFor();
    check("and yes there turns it on again", !(await s.locator("[data-looking]").innerText()).includes(question) && (await db.query("SELECT own FROM visitor_sites WHERE member = 'mem_none'")).rows[0].own !== null);
    await db.query("UPDATE visitor_sites SET own = NULL WHERE member = 'mem_none'");
    await db.query("UPDATE visitor_sites SET host = 'niaellerton.example' WHERE member = 'mem_none'");
    await s.context().close();
  }
  {
    // A profile made there a minute after Merlin looked for it: the next tap links it.
    known = false;
    const d = await open("bea", 1280);
    await listed(d);
    const asked = await h1(d);
    await d.getByRole("button", { name: "I already have one" }).click();
    await d.locator("[data-look-find] [aria-busy=false]").waitFor();
    await sleep(61_000);
    known = true;
    await d.getByRole("button", { name: "I already have one" }).click();
    await d.getByText("Your profile is on", { exact: true }).waitFor();
    const row = d.locator("[data-look-profile]");
    known = false;
    check("found: its row says so and has its switch, on", (await row.innerText()).includes("Your Revenue Nomad profile is on Merlin now.") && (await row.getByRole("switch").getAttribute("aria-checked")) === "true" && (await row.getByRole("button", { name: "I already have one" }).count()) === 0, await row.innerText());
    check("a profile with the same email there is found a minute after it was not, and is on", asked === "See which companies look at you." && (await d.locator("[data-look-find]").count()) === 0 && (await h1(d)) === "Merlin will tell you when a company looks.", await d.locator("[data-looking]").innerText());
    await d.context().close();
  }
  check("no error on any page", problems.length === 0, problems.slice(0, 5));
  await on.stop();

  /* as it goes live: the new page on, and members' own websites not yet (RN_VISITORS_SITES off) */
  {
    await db.query("DELETE FROM visitor_sites WHERE member = 'mem_none'");
    // Avery has Slack, and hears there when a company looks (its first setting). The free member has none.
    const liveFile = path.join(live, "intel.json");
    const withSlack = (on: boolean) => {
      const s = JSON.parse(readFileSync(liveFile, "utf8")) as Any;
      s.integrations ??= { members: {} };
      s.integrations.members ??= {};
      if (on) s.integrations.members.mem_jo = { slack: { kind: "slack", url: "https://hooks.slack.com/services/T00/B00/made-up", addedAt: new Date().toISOString(), channel: "#made-up" } };
      else delete s.integrations.members.mem_jo;
      writeFileSync(liveFile, JSON.stringify(s));
    };
    withSlack(true);
    const srv = await next({ RN_VISITORS_SITES: "" });
    const shown = (p: Page, at: string) => p.locator(at).evaluateAll((xs) => xs.map((x) => `${(x as HTMLElement).innerText} ${[...x.querySelectorAll("[aria-label], [placeholder]")].map((e) => `${e.getAttribute("aria-label")} ${e.getAttribute("placeholder")}`).join(" ")}`).join("\n"));
    const refused = await fetch(`${U}/api/visitors/mine`, { method: "POST", headers: { "content-type": "application/json", origin: U, cookie: `rn_table=${X.TOK("none")}` }, body: JSON.stringify({ op: "site", website: "niaellerton.example" }) });
    check("live: the server takes no website yet, so nothing may offer it", refused.status === 400 && /comes later/.test(await refused.text()), refused.status);
    for (const w of [1280, 390]) {
      const h = await open("none", w, "/");
      const card = h.locator("[data-home-look]");
      await card.waitFor();
      check(`live at ${w}: Home offers it, and says nothing of a website`, /See which companies look at you\./.test(await card.innerText()) && !/website/i.test(await shown(h, "[data-home-look]")));
      await card.getByRole("button", { name: "Set it up" }).click();
      await h.locator("[data-looking=setup]").waitFor();
      await sleep(700);
      const says = await shown(h, "[data-looking=setup]");
      check(`live at ${w}: Set it up opens the page with the profile and the case studies to start with, and no website`, !/website|Add it/i.test(says) && (await h.locator("#lk-site, [data-look-site], [data-look-line]").count()) === 0 && (await h.getByRole("link", { name: "Create it" }).count()) === 1 && (await h.locator("[data-looking=setup] .m-btn-primary").innerText()) === "Create it", says);
      await shot(h, "live-setup", w);
      await h.getByRole("button", { name: "I already have one" }).click();
      await h.locator("[data-look-find]").waitFor();
      check(`live at ${w}: nor on the card that finds their profile`, !/website/i.test(await shown(h, "[data-looking=setup]")));
      await h.context().close();
      // One with companies: where Merlin looks, and Home.
      for (const k of ["jo", "free"]) {
        const p = await open(k, w);
        await listed(p);
        await p.getByRole("dialog", { name: /in your network$/ }).getByRole("button", { name: "Close" }).click({ timeout: 1500 }).catch(() => {});
        await p.getByRole("button", { name: "Where Merlin looks" }).click();
        await p.locator("[data-looking=setup]").waitFor();
        await sleep(400);
        const places = await shown(p, "[data-looking=setup]");
        check(`live at ${w}: Where Merlin looks, for ${k}, has their profile and no website`, /Revenue Nomad profile/.test(places) && !/website|Add it/i.test(places), places);
        const row = p.locator("article", { has: p.locator(`[data-look-alerts=${k === "jo" ? "slack" : "none"}]`) });
        await row.waitFor({ timeout: 8000 }).catch(() => {});
        const rowSays = (await row.allInnerTexts()).join(" ").replace(/\s+/g, " ").trim();
        check(`live at ${w}: ${k === "jo" ? "with Slack connected the row says Slack is on, with Change" : "with no Slack the row offers to choose alerts"}`, k === "jo" ? rowSays === "Slack is on. Change" : /Choose alerts$/.test(rowSays), rowSays);
        if (k === "jo") await shot(p, "live-slack-on", w);
        await p.context().close();
      }
    }
    check("live: no error on any page", problems.length === 0, problems.slice(0, 5));
    await srv.stop();
    withSlack(false);
  }

  /* revenuenomad.com has not reported in yet: the page leads with the member's own website and promises nothing from a profile */
  const heardIs = (v: boolean) => {
    const f = path.join(live, "intel.json");
    const s = JSON.parse(readFileSync(f, "utf8")) as Any;
    if (v) s.flags.siteHeard = true;
    else delete s.flags.siteHeard;
    writeFileSync(f, JSON.stringify(s));
  };
  heardIs(false);
  await db.query("DELETE FROM visitor_sites WHERE member = 'mem_none'");
  const early = await next({});
  for (const w of [Number(process.env.LOOK2_WIDE ?? 1280), 390]) {
    const p = await open("none", w);
    await listed(p);
    const said = await p.locator("[data-looking]").innerText();
    check("before Revenue Nomad reports in: the website comes first, with the one main button, and the profile says its visits come soon", (await h1(p)) === "See which companies look at your website." && /Your website[\s\S]*Add your website[\s\S]*Revenue Nomad profile[\s\S]*Visits to it come to Merlin soon/.test(said) && !/buyers find you there|first visit/.test(said) && (await p.locator("[data-looking] .m-btn-primary").allInnerTexts()).join() === "Add your website", said);
    const row = await p.locator(".l2-places li", { hasText: "Your website" }).evaluate((li) => { const [b, d, r] = [li.querySelector("button")!, li.querySelector("div")!, li].map((e) => e.getBoundingClientRect()); return { below: b.top >= d.bottom - 1, wide: b.width >= r.width - 1, words: Math.round(d.width) }; });
    check(`Add your website at ${w}: ${w < 500 ? "the button has its own line, and the words the row's width" : "the button stands beside its words"}`, w < 500 ? row.below && row.wide && row.words > 220 : !row.below && !row.wide, row);
    await shot(p, "early", w);
    await p.context().close();
    const h = await open("none", w, "/");
    await h.locator("[data-home-look]").waitFor();
    check("and Home's card speaks of the website alone", (await h.locator("[data-home-look] h2").innerText()).replace(/\s+/g, " ") === "See which companies look at your website.");
    await h.context().close();
  }
  {
    const mine = (await (await fetch(`${U}/api/visitors/mine?home=1`, { headers: { cookie: `rn_table=${X.TOK("li")}` } })).json()) as Any;
    check("a linked profile alone is no place set up yet", mine.rn === false, mine);
    const text = async (at: string) => (await (await fetch(`${U}${at}`)).text()).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
    const [pr, da, te, p19, p110] = await Promise.all(["/privacy", "/data", "/terms", "/privacy?v=1.9", "/privacy?v=1.10"].map(text));
    const V = await import("../lib/policy/visitors");
    const { POLICY: P, dayWords, policyStarted } = await import("../lib/policy/core");
    const part = V.visitorsPart(undefined, true, true);
    check("with members' own websites on, /privacy has every word of the part, and its day; 1.10 says it starts once a website is added", [...part.lines, part.cookies, V.visitorsChange(true)].every((x) => pr.includes(x)) && new RegExp(`${policyStarted() ? "Effective" : "Starts"}\\s+${dayWords(P.starts, true)}`).test(pr) && p110.includes("or you add your own website"));
    check("/data says for which visits an address is looked up, and the Terms that the website must be yours", da.includes(V.visitorsServices(true)[0].when!) && te.includes("Add only a website that is yours, and say on its privacy page what the line does"));
    check("version 1.9 is as it was published", !p19.includes("add your own website") && !p19.includes("Railway, which runs Merlin's server, keeps its own log"));
  }
  await early.stop();
  heardIs(true);

  /* a website that can't be theirs: said in words under the field, on a phone too, and revenuenomad.com is an admin's to add */
  {
    heardIs(true);
    const own = await next({ RN_ADMIN_EMAILS: "go@merlin-people-made-up.co" });
    const REAL = "revenuenomad.com is Revenue Nomad's website. Add your profile there instead.";
    const CASES: [string, string, string][] = [
      ["rn", "revenuenomad.com", REAL],
      ["merlin", "merlin.revenuenomad.com", "merlin.revenuenomad.com is Merlin's website. Type a website of your own."],
      ["shared", "linkedin.com/in/renee-oduya", "linkedin.com is shared by many people. Type a website of your own."],
      ["mail", "gmail.com", "gmail.com is an email provider. Type your own website's address."],
      ["builder", "carrd.co", "carrd.co belongs to a website builder. Type your own website's address."],
      ["typed", "vera tran", "Your website needs its whole address, like yourname.com."],
    ];
    for (const w of [Number(process.env.LOOK2_WIDE ?? 1280), 390]) {
      await db.query("DELETE FROM visitor_sites WHERE member IN ('mem_none', 'mem_go')");
      const p = await open("none", w);
      await listed(p);
      await p.locator(".l2-places button", { hasText: /^(Add it|Add your website)$/ }).click();
      const card = p.locator("[data-look-site]");
      const field = p.locator("#lk-site");
      check(`the card at ${w} asks once: a headline, and a name for the field that only a screen reader says`, (await card.innerText()).replace(/\s*\n\s*/g, " | ") === "What is your website? | Add my website | Add only a website that is yours." && (await field.getAttribute("aria-label")) === "Your website", await card.innerText());
      await shot(p, "own-ask", w);
      const none: unknown[] = [];
      for (const [name, typed, says] of CASES) {
        await field.fill(typed);
        await p.keyboard.press("Enter");
        await p.locator("#lk-site-no", { hasText: says }).waitFor();
        await sleep(300);
        const at = await card.evaluate((c) => {
          const r = (e: Element) => e.getBoundingClientRect();
          const [input, no, go] = [c.querySelector("#lk-site")!, c.querySelector("#lk-site-no")!, c.querySelector("button[type=submit]")!];
          const mid = r(go);
          const top = document.elementFromPoint(mid.left + mid.width / 2, mid.top + mid.height / 2);
          return { under: r(no).top >= r(input).bottom && r(no).bottom <= r(go).top, free: !!top && go.contains(top), alert: no.getAttribute("role"), points: input.getAttribute("aria-describedby") === no.id && input.getAttribute("aria-invalid") === "true", focus: document.activeElement === input, notes: [...document.querySelectorAll(".toast")].filter((e) => (e as HTMLElement).offsetParent).length };
        });
        const ok = at.under && at.free && at.alert === "alert" && at.points && at.focus && !at.notes && (await field.inputValue()) === typed && (await card.getByRole("button", { name: "Add my profile" }).count()) === (name === "rn" ? 1 : 0);
        check(`"${typed}" at ${w}: why is under the field, over no button, and what was typed stays`, ok, at);
        await shot(p, `own-${name}`, w);
        await field.press("End");
        await field.pressSequentially("x");
        none.push(await p.locator("#lk-site-no").innerText());
      }
      check(`typing again at ${w} takes the words away`, none.every((x) => x === ""), none);
      await field.fill("www.revenuenomad.com");
      await p.keyboard.press("Enter");
      await card.getByRole("button", { name: "Add my profile" }).click();
      await p.locator("[data-look-find]").waitFor();
      check(`Add my profile at ${w} opens the profile's own step`, (await card.count()) === 0 && (await p.getByRole("button", { name: "Find my profile" }).count()) === 1);
      await shot(p, "own-profile", w);
      await p.context().close();

      const a = await open("go", w);
      await listed(a);
      if (!(await a.locator("[data-looking=setup]").count())) await a.getByRole("button", { name: "Where Merlin looks" }).click();
      await a.locator(".l2-places button", { hasText: /^(Add it|Add your website)$/ }).click();
      await a.locator("#lk-site").fill("www.revenuenomad.com");
      await a.getByRole("button", { name: "Add my website" }).click();
      await a.locator("[data-look-line]").waitFor();
      check(`an admin adds revenuenomad.com at ${w}, and has the line to paste, with nothing asked`, (await a.locator("[data-look-line] h2").innerText()).replace(/\s+/g, " ") === "Put this line on every page of revenuenomad.com." && (await a.locator("[data-look-firm]").count()) === 0);
      await shot(a, "own-admin", w);
      await a.context().close();
    }
    // Every tap that opens a card below, on a phone: what is on the screen then, with nobody scrolling.
    for (const w of [390, 320]) {
      await db.query("DELETE FROM visitor_sites WHERE member = 'mem_none'");
      const p = await open("none", w);
      await p.setViewportSize({ width: w, height: w === 320 ? 568 : 700 });
      await listed(p);
      /** The words and buttons in the card (or row) a thumb can reach now, none under a bar. */
      const seen = async (at: string) => (await sleep(500), p.locator(at).evaluate((c) => [...c.querySelectorAll<HTMLElement>("h2, .l2-p, .l2-mail, .lk-no, small, input, button, a.m-btn")].filter((e) => {
        const r = e.getBoundingClientRect();
        if (!r.width || r.top < 0 || r.bottom > innerHeight) return false;
        const top = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2);
        return !!top && (e.contains(top) || top.contains(e));
      }).map((e) => (e instanceof HTMLInputElement ? `[${e.value || e.placeholder}]` : e.innerText.trim())).filter(Boolean)));
      const on = async (name: string, at: string, need: string[], focus: string) => {
        const got = await seen(at);
        const where = await p.evaluate(() => (document.activeElement as HTMLElement).id || (document.activeElement as HTMLElement).innerText);
        console.log(`  ${w} ${name}: ${got.join(" | ")}`);
        check(`${name} at ${w}: its card is on the screen with nobody scrolling, and focus is on it`, need.every((x) => got.some((g) => g.replace(/\s+/g, " ").includes(x))) && where.replace(/\s+/g, " ").includes(focus), { got, where });
        if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `tap-${name.toLowerCase().replace(/[^a-z]+/g, "-")}-${w}.png`) });
      };
      const NONE = "No public profile uses none@merlin-people-made-up.co.";
      const row = p.locator("[data-look-profile]");
      const have = row.getByRole("button", { name: "I already have one" });
      // Slow, then no answer, then one that didn't go through.
      const posts: string[] = [];
      let say: "later" | "failed" | "gone" = "later";
      await p.route("**/api/rnlink", async (q) => {
        posts.push(q.request().postData() ?? "");
        await sleep(900);
        if (say === "gone") return q.abort();
        return say === "later" ? q.fulfill({ json: { rnlink: { on: true, status: "later", linked: false, review: null } } }) : q.fulfill({ status: 429, json: { error: "That's a lot at once. Give it a few minutes." } });
      });
      for (const [what, words] of [["later", "Revenue Nomad didn't answer. Try again in 10 minutes."], ["failed", "That's a lot at once. Give it a few minutes."], ["gone", "That didn't go through. Try again."]] as const) {
        say = what;
        await have.click();
        await sleep(300);
        const busy = await row.locator("small").innerText();
        await row.getByText(words).waitFor();
        await sleep(400);
        const got = await seen("[data-look-profile]");
        check(`I already have one at ${w}, ${what}: the row says it is looking, then what came of it, and stays as it was to tap again`, busy === "Looking for it" && got.includes(words) && got.includes("I already have one") && !(await p.locator(".toast").count()) && !(await p.locator("[data-look-card]").count()), { busy, got });
        if (SHOTS && what === "later") await p.screenshot({ path: path.join(SHOTS, `tap-no-answer-${w}.png`) });
      }
      check(`only the member's own sign-in email is looked up: nothing is sent but the word find (${w})`, posts.length === 3 && posts.every((x) => x === '{"op":"find"}'), posts);
      await p.unroute("**/api/rnlink");
      await have.click();
      await p.locator("[data-look-find]").waitFor();
      await on("I already have one", "[data-look-find]", [NONE, "Find my profile"], NONE);
      await have.click();
      await sleep(1200);
      await on("I already have one, again", "[data-look-find]", [NONE, "Find my profile"], NONE);
      await p.locator(".l2-places button", { hasText: /^(Add it|Add your website)$/ }).click();
      await on("Add it", "[data-look-site]", ["What is your website?", "[yourname.com]", "Add my website"], "lk-site");
      await p.locator("#lk-site").fill("gmail.com");
      await p.keyboard.press("Enter");
      await p.locator("#lk-site-no", { hasText: "gmail.com" }).waitFor();
      await on("A website refused", "[data-look-site]", ["[gmail.com]", "gmail.com is an email provider.", "Add my website"], "lk-site");
      await p.locator("#lk-site").fill("ju.example");
      await p.getByRole("button", { name: "Add my website" }).click();
      await p.locator("[data-look-firm]").waitFor();
      await on("The own firm question", "[data-look-card]", ["Is Juniper Grid your own firm?", "Yes, it's mine", "Use another website"], "Is Juniper Grid your own firm?");
      await p.getByRole("button", { name: "Use another website" }).click();
      await on("Use another website", "[data-look-site]", ["What is your website?", "Add my website"], "lk-site");
      await p.locator("#lk-site").fill("niaellerton.example");
      await p.getByRole("button", { name: "Add my website" }).click();
      await p.locator("[data-look-line]").waitFor();
      await on("Add my website", "[data-look-line]", ["Put this line on every page of niaellerton.example.", "Copy the line"], "Put this line");
      await p.getByRole("button", { name: "Change the website" }).click();
      await on("Change the website", "[data-look-site]", ["What is your website?", "[niaellerton.example]", "Save my website"], "lk-site");
      await p.getByRole("link", { name: "Create it" }).evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
      await p.getByRole("link", { name: "Create it" }).click();
      await on("Create it", "[data-look-find]", ["Find my profile"], NONE);
      await p.context().close();
    }
    check("no error on any page of these", problems.length === 0, problems.slice(0, 5));
    await own.stop();
  }

  /* off, on the same world */
  const offSrv = await next({ RN_LOOK2: "" });
  const o = await open("jo", 1280);
  await o.locator("[data-looking]").first().waitFor();
  check("off: today's page, and Home asks for nothing new", (await o.locator("[data-look2]").count()) === 0 && (await fetch(`${U}/api/visitors/mine?home=1`, { headers: { cookie: `rn_table=${X.TOK("jo")}` } })).status === 404);
  {
    // Today's page has the same words under its field.
    await db.query("DELETE FROM visitor_sites WHERE member = 'mem_none'");
    const p = await open("none", 390);
    await p.locator("#lk-site").fill("revenuenomad.com");
    await p.getByRole("button", { name: "Add my website" }).click();
    await p.locator("#lk-site-no", { hasText: "Add your profile there instead." }).waitFor();
    check("off: why a website can't be theirs is under the field there too, and what was typed stays", (await p.locator("#lk-site").inputValue()) === "revenuenomad.com" && (await p.locator(".toast").count()) === 0 && (await p.getByText("Your website", { exact: true }).count()) === 1);
    await shot(p, "own-today", 390);
    await p.context().close();
  }
  {
    // Today's page has the same half second: the company that comes up under a double tap on "Wrong company?" stays.
    const rows = () => o.locator("[data-looking] .lk-card-n b").allInnerTexts();
    await o.getByRole("button", { name: "Wrong company?" }).waitFor();
    await sleep(700);
    const before = await rows();
    const posts: string[] = [];
    o.on("request", (r) => void (r.method() === "POST" && /"op":"wrong"/.test(r.postData() ?? "") && posts.push(r.postData()!)));
    const tapped = await o.evaluate(async () => {
      const btn = () => [...document.querySelectorAll<HTMLButtonElement>("[data-looking-one] button")].find((b) => b.innerText === "Wrong company?");
      const first = btn();
      first!.click();
      for (let i = 0; i < 600 && (btn() === first || !btn()); i++) await new Promise((r) => requestAnimationFrame(r));
      const second = btn();
      second?.click();
      return !!second && second !== first && !second.disabled;
    });
    await sleep(1500);
    const left = await rows();
    check("off: a quick double tap on Wrong company? hides one company, never the next", tapped && posts.length === 1 && left.length === before.length - 1, [tapped, posts, before, left]);
    await o.getByRole("button", { name: "Wrong company?" }).click();
    await sleep(1200);
    check("off: and half a second later the next one can be hidden too", posts.length === 2 && (await rows()).length === before.length - 2, posts);
  }
  await o.context().close();
  await offSrv.stop();
  await browser.close();
  rn.close();
} catch (e) {
  check("the suite ran to its end", false, e instanceof Error ? e.stack : e);
}
children.forEach((c) => c.kill("SIGKILL"));
await db.end().catch(() => {});
await sleep(300);
await adminDb.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`).catch(() => {});
await adminDb.end();
rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
