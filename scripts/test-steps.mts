/**
 * The steps members take (lib/steps, RN_EVENTS, Privacy 1.9), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-steps.mts
 *
 *  1. The list: 14 events, every field a fixed word or a yes or no; anything else refused whole; what a page may not say.
 *  2. Off (no flag, or no DATABASE_URL): no connection, no table, nothing kept in memory, the page told nothing.
 *  3. Who: stored only when the flag is on, it is January 1, 2027 or later (or they joined knowing) and their switch is on. Never a
 *     test or team account, a closed one, or a step from before the member's start.
 *  4. THE GATE: the switch off deletes the steps and the weekly totals, at once, with steps still waiting; with Postgres away
 *     the next look deletes them, with RN_EVENTS off too. Back on starts from nothing.
 *  5. Closing the account deletes them, whoever closes it.
 *  6. 180 days, then weekly totals, 25 months at most.
 *  7. In no State file, no backup download, no answer to a member. Never from a signing or public page.
 *     What came of a suggestion (Privacy 1.18): once 1.18 holds for the member, in the same tables, gone with the same switch.
 *  8. No request waits: an action's time with recording off, on, and on with a Postgres that never answers.
 *
 * Everyone is made up. Skips without RN_TEST_DATABASE_URL, except in CI (CI=true), where it fails.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import net, { type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { NextRequest } from "next/server";
import { ACTIONS, APPS, PLACES, STEPS, cleanStep, weekWord } from "../lib/steps/spec";
import { stepsOf } from "../lib/steps/actions";

const base = process.env.RN_TEST_DATABASE_URL ?? "";
if (!base) {
  console.log("RN_TEST_DATABASE_URL is not set, so the steps' store is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 700)}`}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- a database, a state and a clock of its own ---------- */
const dbName = `steps_${process.pid}_${Math.floor(performance.now())}`;
const admin = new pg.Client({ connectionString: base });
await admin.connect();
await admin.query(`CREATE DATABASE ${dbName}`);
const url = Object.assign(new URL(base), { pathname: `/${dbName}` }).toString();
const db = new pg.Client({ connectionString: url });
await db.connect();

const dir = mkdtempSync(path.join(tmpdir(), "rn-steprows-"));
let now = Date.parse("2027-02-01T15:00:00Z");
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a: unknown[]) {
    super(...((a.length ? a : [now]) as [number]));
  }
  static now = () => now;
} as DateConstructor;
const DAY = 86_400_000;
const M = (id: string, name: string) => ({ id, name, email: `${id}@merlin-people.co`, title: "Fractional CMO", token: `tok-${id}` });
const J = (id: string, name: string, more: object = {}) => ({ ...M(id, name), at: "2026-11-01T10:00:00Z", proven: true, ...more });
/** When the card Home once had about it was on their screen: it decides nothing now. */
const shown = (steps: string) => ({ shown: { steps } });
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({ builtAt: "2026-10-01T00:00:00Z", members: [M("m_admin", "Olive Owner")], companies: [], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {}, ledger: [], signals: [], referralPaid: [], reportLog: [], held: [], benchRates: [], notMine: {}, seen: {}, profiles: {}, tokens: {},
    members: [J("m_new", "Nia New"), J("m_due", "Dee Due"), J("m_soon", "Sol Soon"), J("m_quiet", "Quin Quiet"), J("m_sent", "Sam Sent"), J("m_eight", "Ed Eight"), J("m_off", "Ola Off"), J("m_mark", "Max Mark"), J("m_shut", "Shay Shut"), J("m_made", "Pat Probe", { test: { plan: "free", by: "m_admin" } }), J("m_two", "Tess Two"), J("m_three", "Theo Three")],
    testMarks: { m_mark: { at: "2026-12-01T00:00:00Z", by: "m_admin" } },
    closures: { m_shut: { at: "2027-01-30T00:00:00Z", purgeAt: "2027-03-01T00:00:00Z", by: "member" } },
    grow: {
      cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {},
      agreed: Object.fromEntries([...["m_new", "m_made", "m_mark", "m_shut", "m_two", "m_three"].map((id) => [id, { v: "1.9", at: "2027-01-02T00:00:00Z", how: "join" }]), ["m_eight", { v: "1.8", at: "2026-12-24T00:00:00Z", how: "join" }]]),
      changes: { m_due: shown("2027-01-04T06:00:00Z"), m_soon: shown("2027-01-26T06:00:00Z"), m_sent: { closed: { steps: "2027-01-04T06:00:00Z" } }, m_off: shown("2027-01-04T06:00:00Z") },
      steps: { off: { m_off: "2027-01-10T00:00:00Z" } },
    },
  }),
);
for (const k of Object.keys(process.env)) if (/^(RN_(?!TEST_DATABASE_URL)|DATABASE_URL|RESEND_)/.test(k)) delete process.env[k];
// The one-time removal of test records starts by itself after the load and saves a mark in its own time: no part of this suite.
Object.assign(process.env, { RN_TEST_CLEANUP: "off", RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "m_admin@merlin-people.co", RN_JOBS: "0", RN_PUBLIC_URL: "https://merlin.example.com" });

const rows = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
const has = async (t: string) => (await rows("SELECT to_regclass($1) AS t", [t]))[0].t !== null;
const count = async (id: string, t = "steps") => Number((await rows(`SELECT count(*) AS n FROM ${t} WHERE member = $1`, [id]))[0].n);
const PAGE = { name: "page", place: "pipeline", data: { empty: false } };

try {
  /* 1. the list */
  const kinds = Object.values(STEPS).flatMap((s) => Object.values({ ...s.must, ...("may" in s ? s.may : {}) })) as (readonly string[] | "bool")[];
  check("14 events, and every field of every one is a yes or no or a fixed word of 1 to 20 plain letters", Object.keys(STEPS).length === 14 && kinds.length > 12 && kinds.every((k) => k === "bool" || k.every((w) => /^[a-z0-9_]{1,20}$/.test(w))));
  check("places and apps are fixed words, and none is a signing or public page", [...PLACES, ...APPS, ...ACTIONS].every((w) => /^[a-z0-9_]+$/.test(w)) && !PLACES.some((p) => /^sign(ed)?$|claim|share|landing|privacy|^c$|^s$/.test(p)));
  const good = cleanStep(PAGE, "page");
  check("a page opened is taken as it is", JSON.stringify(good) === JSON.stringify(PAGE), good);
  const bad: [string, unknown][] = [
    ["an unknown event", { name: "typed", place: "pipeline", data: {} }],
    ["an unknown field beside good ones", { ...PAGE, data: { empty: false, company: "Acme" } }],
    ["an unknown key on the row", { ...PAGE, note: "hello" }],
    ["a member's words in a listed field", { name: "search", place: "today", data: { found: "Acme Robotics" } }],
    ["a number where a word goes", { name: "slow", place: "today", data: { band: 7 } }],
    ["a place off the list", { ...PAGE, place: "/sign/abc" }],
    ["a field missing", { name: "page", place: "today", data: {} }],
    ["an object as a value", { ...PAGE, data: { empty: { a: 1 } } }],
    ["a name of Object's own", { name: "constructor", data: {} }],
    ["a field of Object's own", { ...PAGE, data: JSON.parse('{"empty":false,"__proto__":{"x":1}}') }],
    ["a list", [PAGE]],
  ];
  for (const [what, x] of bad) check(`refused whole: ${what}`, cleanStep(x, "page") === null && cleanStep(x, "server") === null, cleanStep(x, "page"));
  check("a page cannot say what only the server knows", ["did", "connect", "set_aside"].every((n) => (STEPS as Record<string, { server?: true }>)[n].server) && cleanStep({ name: "did", data: { action: "win_deal", ok: true } }, "page") === null && !!cleanStep({ name: "did", data: { action: "win_deal", ok: true } }, "server"));
  const acts = [
    { type: "unlock", companyId: "co_secret", from: "crystal" }, { type: "pipeline.add", companyIds: ["co_a", "co_b"] }, { type: "companyNote", op: "add", companyId: "co_secret", text: "They asked for a CFO" }, { type: "find", text: "Acme Robotics" },
    { type: "radarOut", op: "out", companyId: "co_secret", reason: "size" }, { type: "radarOut", op: "out", companyId: "co_secret", reason: "They were rude" }, { type: "pipeline.remove", id: "d1" }, { type: "move", op: "snooze", id: "x" }, { type: "message.send", text: "Hi Jo", to: "m_2" },
  ];
  const made = acts.flatMap((a) => stepsOf(a, true));
  check("an action makes only listed steps, and nothing of what it was done to", made.length === 10 && made.every((x) => cleanStep(x, "server")) && !/co_|Acme|CFO|rude|Hi Jo|m_2|d1/.test(JSON.stringify(made)), made);
  check("the switch itself is no step, nor an action nobody listed", !stepsOf({ type: "settings", steps: false }, true).length && !stepsOf({ type: "settings", changesShown: ["steps"] }, true).length && !stepsOf({ type: "adminRemove" }, true).length && !stepsOf({ type: "toString" }, true).length && !stepsOf(null, true).length);

  {
    // Seats on file under their name, an email or phone unlocked, and what a claim link opens.
    const of = (a: object) => stepsOf(a, true).map((x) => x.data);
    const F = { entity: "person", id: "ct_secret" };
    check("an email or phone unlocked says that alone: not which, whose or its price", JSON.stringify([of({ type: "unlock", ...F, field: "email", contactPrice: 3 }), of({ type: "unlockMany", items: [{ ...F, field: "email" }, { ...F, field: "phone" }], contactPrice: 3 })]) === '[[{"action":"open_contact","ok":true}],[{"action":"open_contact","ok":true,"count":"2to5"}]]', of({ type: "unlock", ...F, field: "email" }));
    check("a company opened still says so, and asking what it costs says nothing", of({ type: "unlock", entity: "company", id: "co_secret", field: "identity" })[0].action === "open_company" && of({ type: "unlockMany", items: [{ ...F, field: "email" }, { entity: "company", id: "co_secret", field: "identity" }] })[0].action === "open_company" && !of({ type: "unlockMany", quote: true, items: [{ ...F, field: "email" }] }).length);
    check("Are these yours: seats claimed are a claim, None are mine is not, and the code and who was asked are never a step", JSON.stringify(of({ type: "foundSeats", answer: "mine", skip: ["en_secret"] })) === '[{"action":"claim_seat","ok":true}]' && !of({ type: "foundSeats", answer: "notMine" }).length && ["send", "admin", "no"].every((op) => !of({ type: "seatAsk", op }).length) && !of({ type: "seatAsk", op: "code", code: "123456" }).length);
  }

  const t = await import("../lib/table");
  const S = await import("../lib/steps/store");
  const route = await import("../app/api/steps/route");
  const post = (id: string, steps: unknown, o: { referer?: string; origin?: string; body?: string } = {}) =>
    route.POST(
      new NextRequest("https://merlin.example.com/api/steps", {
        method: "POST",
        headers: { cookie: `rn_table=tok-${id}`, origin: o.origin ?? "https://merlin.example.com", ...(o.referer === undefined ? { referer: "https://merlin.example.com/?p=pipeline" } : { referer: o.referer }) },
        body: o.body ?? JSON.stringify({ visit: "abcdefghij0123456789", app: "phone", steps }),
      }),
    );
  const me = async (id: string) => (await t.buildView(`tok-${id}`)).me!.steps!;
  const conns = async () => Number((await rows("SELECT count(*) AS n FROM pg_stat_activity WHERE application_name = 'merlin-steps' AND datname = current_database()"))[0].n);

  /* 2. off */
  for (const env of [{ DATABASE_URL: url }, { RN_EVENTS: "1" }, { RN_EVENTS: "0", DATABASE_URL: url }]) {
    delete process.env.RN_EVENTS;
    delete process.env.DATABASE_URL;
    Object.assign(process.env, env);
    S.noteStep("m_new", PAGE);
    await S.flushSteps();
    await S.sweepSteps(now, 0);
    await S.wipeSteps("m_new");
    const r = await post("m_new", [PAGE]);
    check(`off (${Object.entries(env).map(([k, v]) => (k === "RN_EVENTS" ? `${k}=${v}` : k)).join(", ")}): 404, no connection, no table, no mark, and the page is not told to record`, r.status === 404 && (await conns()) === 0 && !(await has("steps")) && !existsSync(path.join(dir, "steps.on")) && S.stepsStatus() === null && !(await me("m_new")).rec);
  }

  /* 3. who */
  Object.assign(process.env, { RN_EVENTS: "1", DATABASE_URL: url });
  const everyone = ["m_new", "m_due", "m_soon", "m_quiet", "m_sent", "m_eight", "m_off", "m_mark", "m_shut", "m_made", "m_admin", "m_nobody"];
  for (const id of everyone) S.noteStep(id, PAGE);
  await S.flushSteps();
  const kept = (await rows("SELECT DISTINCT member FROM steps ORDER BY 1")).map((r) => r.member);
  const from = ["m_due", "m_eight", "m_new", "m_quiet", "m_sent", "m_soon"];
  check("past January 1, stored for the one who joined knowing and for every member from before, card or no card, and for nobody else", JSON.stringify(kept) === JSON.stringify(from), kept);
  check("...not switched off, test, team, made by an admin, closed or unknown", S.stepsStatus()!.notAllowed === everyone.length - from.length, S.stepsStatus());
  check("the page is told to record for them, and not for who switched it off", (await me("m_new")).rec === true && (await me("m_due")).rec === true && (await me("m_quiet")).rec === true && !(await me("m_off")).rec);
  S.noteStep("m_due", PAGE, { at: Date.parse("2027-01-01T11:59:00Z") });
  S.noteStep("m_due", PAGE, { at: Date.parse("2027-01-01T12:01:00Z") });
  await S.flushSteps();
  check("a step from before January 1 is not stored; one from after it is", (await count("m_due")) === 2);
  now = Date.parse("2027-02-09T13:00:00Z");
  S.noteStep("m_quiet", PAGE, { at: Date.parse("2026-12-31T20:00:00Z") });
  await S.flushSteps();
  check("nor one from before the day for who never saw a card", (await count("m_quiet")) === 1);
  const one = (await rows("SELECT * FROM steps WHERE member = 'm_new'"))[0];
  check("a row holds its listed fields and nothing more", Object.keys(one).sort().join() === "app,at,data,id,member,name,place,release,visit,word" && JSON.stringify(one.data) === '{"empty":false}' && one.visit === "" && one.release === "local", one);
  const cols = (await rows("SELECT column_name FROM information_schema.columns WHERE table_name IN ('steps','step_weeks')")).map((r) => r.column_name);
  check("no column for an address, an email, a company or a contact", !cols.some((c) => /ip|mail|company|contact|text|url/.test(c)), cols);

  /* the page's door */
  const before = await count("m_new");
  const version = t.stateVersion();
  const r1 = await post("m_new", [{ ...PAGE, ago: 4_000 }, { ...PAGE, data: { empty: false, company: "Acme" } }, { name: "did", data: { action: "win_deal", ok: true } }, { name: "search", place: "today", data: { found: "none" } }]);
  S.noteStep("m_new", { name: "did", data: { action: "add_deal", ok: true, count: "2to5" } });
  await S.flushSteps();
  const got = await rows("SELECT name, app, visit, word, at FROM steps WHERE member = 'm_new' ORDER BY id DESC LIMIT 3");
  check("steps stored are no save of the table: nobody's lists are made again for them", (await count("m_new")) > before && t.stateVersion() === version, [version, t.stateVersion()]);
  check("the page's good steps are stored, its others are not, and the server's own takes the same visit", r1.status === 204 && (await count("m_new")) === before + 3 && got.every((r) => r.app === "phone" && r.visit === "abcdefghij0123456789") && got.map((r) => r.word).sort().join() === ",add_deal,none", got);
  check("a step sent a moment later keeps its own time", got.some((r) => r.name === "page" && r.at.getTime() === now - 4_000), got);
  const no = await Promise.all([
    post("m_new", [PAGE], { referer: "https://merlin.example.com/sign/abc" }), post("m_new", [PAGE], { referer: "https://merlin.example.com/c/abc" }), post("m_new", [PAGE], { referer: "https://merlin.example.com/privacy" }), post("m_new", [PAGE], { origin: "https://elsewhere.example" }),
    post("m_ghost", [PAGE]), post("m_new", [], { body: "{" }), post("m_new", [], { body: `{"pad":"${"x".repeat(9_000)}"}` }), post("m_new", [], { body: JSON.stringify({ visit: "Nia New", app: "phone", steps: [PAGE] }) }),
  ]);
  await S.flushSteps();
  check("nothing from a signing page, a client's page, a public page, another site, nobody, or a body that is not one", no.map((r) => r.status).join() === "403,403,403,403,401,400,413,400" && (await count("m_new")) === before + 3, no.map((r) => r.status));

  /* 4. the gate: the switch deletes */
  const weeks = (id: string) => db.query("INSERT INTO step_weeks (member, week, name, place, word, n) VALUES ($1, '2027-01-25', 'page', 'pipeline', '', 4), ($1, '2027-02-08', 'did', '', 'add_deal', 2)", [id]);
  await weeks("m_new");
  await weeks("m_due");
  S.noteStep("m_new", PAGE);
  const off = await t.perform("tok-m_new", { type: "settings", steps: false } as never);
  check("GATE: the switch off deletes the steps and the weekly totals, before the answer", (await count("m_new")) === 0 && (await count("m_new", "step_weeks")) === 0 && /deleted/i.test(off.message), [await count("m_new"), await count("m_new", "step_weeks"), off.message]);
  S.noteStep("m_new", PAGE);
  await S.flushSteps();
  check("GATE: a step still waiting then, or taken after it, is not stored", (await count("m_new")) === 0);
  check("GATE: nobody else's go", (await count("m_due")) === 2 && (await count("m_due", "step_weeks")) === 2);
  now += 60_000;
  await t.perform("tok-m_new", { type: "settings", steps: true } as never);
  S.noteStep("m_new", PAGE, { at: now - 120_000 });
  S.noteStep("m_new", PAGE);
  await S.flushSteps();
  check("on again: recorded from that moment, nothing from before it", (await count("m_new")) === 1);

  // Postgres away as they turn it off: held by a server that takes the connection and never answers.
  const sockets = new Set<net.Socket>();
  const dead = net.createServer((s) => (sockets.add(s), s.on("error", () => {}), s.on("close", () => sockets.delete(s))));
  await new Promise<void>((r) => dead.listen(0, "127.0.0.1", () => r()));
  const deadUrl = `postgres://x:x@127.0.0.1:${(dead.address() as AddressInfo).port}/x`;
  S.noteStep("m_two", PAGE);
  await S.flushSteps();
  await weeks("m_two");
  process.env.DATABASE_URL = deadUrl;
  const t0 = performance.now();
  await t.perform("tok-m_two", { type: "settings", steps: false } as never);
  const waited = performance.now() - t0;
  process.env.DATABASE_URL = url;
  check("Postgres away: the switch still answers within 4 seconds, and the rows are still there", waited < 4_000 && (await count("m_two")) === 1, Math.round(waited));
  delete process.env.RN_EVENTS;
  await S.sweepSteps(now);
  check("GATE: the next look deletes both, with RN_EVENTS off too", (await count("m_two")) === 0 && (await count("m_two", "step_weeks")) === 0 && (await count("m_due")) === 2);
  process.env.RN_EVENTS = "1";
  // Off while Postgres was away and on again before the look: what was there when it went off still goes.
  S.noteStep("m_three", PAGE);
  await S.flushSteps();
  await weeks("m_three");
  await t.tableInternals.mutate((d) => void ((((d as any).grow.steps.back ??= {}).m_three = new Date(now + 30_000).toISOString()))); // eslint-disable-line @typescript-eslint/no-explicit-any
  now += 60_000;
  S.noteStep("m_three", PAGE);
  await S.flushSteps();
  await S.sweepSteps(now, 0);
  check("GATE: off and on again while Postgres was away: only what came after stays", (await count("m_three")) === 1 && (await count("m_three", "step_weeks")) === 0, [await count("m_three"), await count("m_three", "step_weeks")]);

  /* 5. closing */
  const A = await import("../lib/account");
  await weeks("m_new");
  S.noteStep("m_new", PAGE);
  await A.closeAccount("tok-m_new", { nowMs: now });
  await S.flushSteps();
  check("closing the account deletes both at once, and what waited is not stored", (await count("m_new")) === 0 && (await count("m_new", "step_weeks")) === 0);
  await A.closeAccount("tok-m_admin", { nowMs: now, memberId: t.tableInternals.pubId("m_three") });
  check("so does an admin closing it", (await count("m_three")) === 0);
  await db.query("INSERT INTO steps (at, member, visit, name, place, app, release, word, data) VALUES (now(), 'm_new', '', 'page', 'today', '', 'x', '', '{}')");
  now += 31 * DAY;
  await A.purgeDue(now);
  await S.sweepSteps(now, 0);
  check("30 days on, its personal data gone, nothing is left or left behind", (await count("m_new")) === 0);

  /* 6. how long */
  await db.query("DELETE FROM steps");
  await db.query("DELETE FROM step_weeks");
  const put = (ago: number, word = "add_deal") => db.query("INSERT INTO steps (at, member, visit, name, place, app, release, word, data) VALUES (to_timestamp($1 / 1000.0), 'm_due', '', 'did', '', '', 'x', $2, '{}')", [now - ago * DAY, word]);
  now = Date.parse("2028-03-15T12:00:00Z");
  for (const d of [1, 179, 181, 181, 182]) await put(d);
  await db.query("INSERT INTO step_weeks (member, week, name, place, word, n) VALUES ('m_due', '2026-01-05', 'page', 'today', '', 3), ('m_due', '2026-03-02', 'page', 'today', '', 3)");
  await S.sweepSteps(now, 0);
  const w = await rows("SELECT week::text, word, n FROM step_weeks ORDER BY week");
  check("past 180 days a step is a weekly total and no row; totals past 25 months go", (await count("m_due")) === 2 && w.reduce((n, r) => n + (r.word === "add_deal" ? r.n : 0), 0) === 3 && !w.some((r) => r.week === "2026-01-05") && w.some((r) => r.week === "2026-03-02"), w);
  await S.sweepSteps(now, 0);
  check("...and looking again changes nothing", JSON.stringify(await rows("SELECT week::text, word, n FROM step_weeks ORDER BY week")) === JSON.stringify(w));
  check("a weekly total's word is made of listed words", weekWord({ name: "did", data: { action: "add_deal", ok: false, why: "refused" } }) === "add_deal:failed" && weekWord({ name: "page", data: { empty: true } }) === "empty");

  /* what came of a suggestion */
  {
    const { POLICY } = await import("../lib/policy/core");
    const { suggestionCounts, SUGGESTION_PEOPLE, visitsFor } = await import("../lib/steps/read");
    const was = now;
    const start = Date.parse(`${POLICY.starts}T12:00:00Z`);
    const SAID = { name: "suggestion", data: { rule: "sa04", result: "reply" } };
    const kept = async (id: string) => (await rows("SELECT word, data FROM steps WHERE member = $1 AND name = 'suggestion'", [id])) as { word: string; data: object }[];
    now = start + 5 * DAY;
    await db.query("DELETE FROM steps");
    await db.query("DELETE FROM step_weeks");
    S.noteStep("m_due", SAID, { at: start - 60_000 });
    await S.flushSteps();
    check("a suggestion acted on before 1.18 holds for them is not stored", (await kept("m_due")).length === 0);
    S.noteStep("m_due", SAID, { at: start + 60_000, once: start });
    S.noteStep("m_due", SAID, { at: start + 70_000, once: start });
    await S.flushSteps();
    S.noteStep("m_due", SAID, { at: start + 80_000, once: start });
    S.noteStep("m_off", SAID);
    await S.flushSteps();
    const got = await kept("m_due");
    check("  after it, once: the rule and what came of it, and no company in the row", got.length === 1 && got[0].word === "sa04:reply" && Object.keys(got[0].data).sort().join() === "result,rule", got);
    check("  and never for who switched recording off", (await kept("m_off")).length === 0);
    check("  a count that fewer than 20 people make is not shown", SUGGESTION_PEOPLE === 20 && (await suggestionCounts(now)).length === 0);
    // Past the last look above, which was in March 2028.
    const later = Date.parse("2028-04-05T12:00:00Z");
    await db.query("DELETE FROM steps");
    now = later;
    S.noteStep("m_due", SAID);
    await S.flushSteps();
    const row = (await kept("m_due")).length;
    now = later + 179 * DAY;
    await S.sweepSteps(now, 0);
    check("  kept 180 days", row === 1 && (await kept("m_due")).length === 1);
    now = later + 181 * DAY;
    await S.sweepSteps(now, 0);
    const wk = await rows("SELECT word, n FROM step_weeks WHERE member = 'm_due' AND name = 'suggestion'");
    check("  past 180 days a weekly total", (await kept("m_due")).length === 0 && wk.length === 1 && wk[0].word === "sa04:reply" && wk[0].n === 1, wk);
    // Read as counts alone: 20 people or nothing, rows and weekly totals together, and never on one person's own page.
    const ids = Array.from({ length: 20 }, (_, i) => `m_many${i}`);
    await t.tableInternals.mutate((d) => void (d.members as object[]).push(...ids.map((id) => ({ id, name: `Vera Tran ${id}`, email: `${id}@merlin-people.co`, title: "Fractional CMO", token: `tok-${id}`, at: "2026-12-01T12:00:00Z", proven: true }))));
    for (const id of ids.slice(0, 18)) S.noteStep(id, SAID);
    await S.flushSteps();
    const few = await suggestionCounts(now);
    S.noteStep(ids[18], SAID);
    S.noteStep(ids[0], { name: "suggestion", data: { rule: "mk01", result: "won" } });
    await S.flushSteps();
    const many = await suggestionCounts(now);
    check("  19 people, one of them in a weekly total: no count; 20: the count, and still none for a rule one person used", few.length === 0 && JSON.stringify(many) === '[{"rule":"sa04","result":"reply","n":20}]', [few, many]);
    check("  and one person's own page in Admin never says it", (await visitsFor(t.tableInternals.pubId(ids[0]), now)).length === 0 && (await count(ids[0])) === 2);
    now = later + 1_000 * DAY;
    await S.sweepSteps(now, 0);
    check("  and past 25 months nothing", (await rows("SELECT 1 FROM step_weeks WHERE name = 'suggestion'")).length === 0);
    now = start + 5 * DAY;
    S.noteStep("m_sent", SAID);
    S.noteStep("m_quiet", SAID);
    await S.flushSteps();
    await db.query("INSERT INTO step_weeks (member, week, name, place, word, n) VALUES ('m_sent', '2027-01-04', 'suggestion', '', 'sa04:won', 1)");
    const had = (await kept("m_sent")).length + (await kept("m_quiet")).length;
    await t.perform("tok-m_sent", { type: "settings", steps: false } as never);
    check("  the switch off deletes them, weekly totals too, and nobody else's", had === 2 && (await count("m_sent")) + (await count("m_sent", "step_weeks")) === 0 && (await kept("m_quiet")).length === 1, had);
    await A.closeAccount("tok-m_quiet", { nowMs: now });
    check("  closing the account too", (await count("m_quiet")) === 0);
    await db.query("DELETE FROM steps");
    now = was;
  }

  /* 7. where it is not */
  S.noteStep("m_due", { name: "did", data: { action: "win_deal", ok: true } });
  await S.flushSteps();
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
  const out = JSON.stringify(await t.exportState("tok-m_admin")) + JSON.stringify(await t.buildView("tok-m_due"));
  check("in no state file, no backup download and no member's own answer", !/win_deal|abcdefghij0123456789/.test(files + out));
  const src = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");
  const walk = (d: string): string[] => readdirSync(path.join(import.meta.dirname, "..", d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
  const app = walk("app");
  const starts = app.filter((f) => f !== "app/post/recorder.ts" && /setRecording\(/.test(src(f)));
  check("only the app and set-up start the recorder", starts.sort().join() === "app/onboard/AutoSetup.tsx,app/post/TradingPost.tsx", starts);
  const quiet = app.filter((f) => /^app\/(sign|signed|c|s|i|l|claim|check|remove|privacy|terms|landing|rates|data|legal|founding|connector|oauth)\//.test(f) || /^app\/api\/(sign|c|claim|case-share|preview|share)\//.test(f));
  check("no signing or public page or its API knows of it", quiet.length > 20 && !quiet.some((f) => /recorder"|lib\/steps\//.test(src(f))), quiet.filter((f) => /recorder"|lib\/steps\//.test(src(f))));
  check("the shared pieces those pages use hold a hook only, set by nobody there", !/recorder/.test(src("app/ui/shared.tsx")) && app.filter((f) => /stepHook\.step =/.test(src(f))).join() === "app/post/recorder.ts");

  /* 8. no request waits */
  const T = await import("../app/api/table/route");
  const act = (n: number) =>
    T.POST(new NextRequest("https://merlin.example.com/api/table", { method: "POST", headers: { cookie: "rn_table=tok-m_due", "content-type": "application/json" }, body: JSON.stringify({ action: { type: "settings", digest: n % 2 === 0 } }) }));
  const run = async (n = 150) => {
    const ms: number[] = [];
    for (let i = 0; i < n; i++) {
      now += 1_000;
      const at = performance.now();
      const r = await act(i);
      if (r.status !== 200) throw new Error(`action ${r.status}: ${await r.text()}`);
      ms.push(performance.now() - at);
    }
    ms.sort((a, b) => a - b);
    return { p50: +ms[Math.floor(n / 2)].toFixed(2), p95: +ms[Math.floor(n * 0.95)].toFixed(2) };
  };
  await run(60);
  const times: Record<string, { p50: number; p95: number }[]> = { off: [], on: [], silent: [] };
  for (let i = 0; i < 3; i++) {
    delete process.env.RN_EVENTS;
    times.off.push(await run());
    process.env.RN_EVENTS = "1";
    times.on.push(await run());
    process.env.DATABASE_URL = deadUrl;
    times.silent.push(await run());
    process.env.DATABASE_URL = url;
  }
  const best = (k: string, p: "p50" | "p95") => Math.min(...times[k].map((x) => x[p]));
  console.log(`\nAn action's time in ms, best of 3 runs of 150 (p50 / p95):\n  recording off            ${best("off", "p50")} / ${best("off", "p95")}\n  recording on             ${best("on", "p50")} / ${best("on", "p95")}\n  on, Postgres silent      ${best("silent", "p50")} / ${best("silent", "p95")}`);
  check("an action takes no longer with recording on, or with a Postgres that never answers (within 2 ms at the middle)", best("on", "p50") - best("off", "p50") < 2 && best("silent", "p50") - best("off", "p50") < 2, times);
  const n = 20_000;
  process.env.DATABASE_URL = deadUrl;
  const a = performance.now();
  for (let i = 0; i < n; i++) S.noteStep("m_due", PAGE);
  const each = ((performance.now() - a) / n) * 1000;
  const st = S.stepsStatus()!;
  process.env.DATABASE_URL = url;
  console.log(`  putting one step aside   ${each.toFixed(1)} microseconds\n`);
  check("past 5,000 waiting, steps are dropped and counted, never kept", st.waiting <= S.STEPS_WAITING_MAX && st.dropped > 0 && each < 200, [st, each]);
  for (const s of sockets) s.destroy();
  dead.close();
} catch (e) {
  failed++;
  console.log("FAIL  the suite stopped:", e);
} finally {
  globalThis.Date = RealDate;
  await sleep(200);
  const { closePool } = await import("../lib/db/pool");
  await closePool();
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
  await admin.end();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
