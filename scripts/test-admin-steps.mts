/**
 * What admins read of the steps members take (lib/steps/read.ts, lib/steps/words.ts, app/api/admin/people), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-admin-steps.mts
 *
 *  1. The words: every step of the list has its own, a problem is the same in SQL as on the page, and none has a percent.
 *  2. Who: only people whose steps may be seen now. The switch off takes someone out of every list and number at once, with
 *     their rows still on file; nobody untold, closed or a test account is ever in one.
 *  3. A person's visits, in order; the Product page's numbers worked out by hand; a problem's people and what they did next.
 *  4. Mark fixed: out of the list, back when it happens again, undone.
 *  5. A person's page adds up: their last visit is the newest visit listed, the last lit day, and what a problem's page says
 *     of them, by New York's days, whichever of the two places that know of a visit is behind; and their steps taken hold what a visit shows.
 *  6. Admins only, on every read and on the one write. Off: nothing. Postgres away: these say so, the rest of the admin answers.
 *
 * Everyone is made up. Skips without RN_TEST_DATABASE_URL, except in CI (CI=true), where it fails.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";
import pg from "pg";
import { diceInt } from "./dice.mjs";
import { NextRequest } from "next/server";
import { ACTIONS, STEPS } from "../lib/steps/spec";
import { ACT_WORDS, FEATURES, fixText, problemOf, problemWords, stepWords, visitWords, type Product, type Problem, type StepRow, type Visit } from "../lib/steps/words";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const base = process.env.RN_TEST_DATABASE_URL ?? "";
if (!base) {
  console.log("RN_TEST_DATABASE_URL is not set, so what admins read of the steps is not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 900)}`}`);
};
const dbName = `adsteps_${process.pid}_${Math.floor(performance.now())}`;
const admin = new pg.Client({ connectionString: base });
await admin.connect();
await admin.query(`CREATE DATABASE ${dbName}`);
const url = Object.assign(new URL(base), { pathname: `/${dbName}` }).toString();
const db = new pg.Client({ connectionString: url });
await db.connect();

const dir = mkdtempSync(path.join(tmpdir(), "rn-adsteps-"));
const DAY = 86_400_000;
const MIN = 60_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const J = (id: string, name: string, more: object = {}) => ({ id, name, email: `${id}@merlin-people.co`, title: "Fractional CMO", token: `tok-${id}`, at: ago(60), proven: true, ...more });
const TOLD = ["m_ana", "m_ben", "m_cat", "m_dan", "m_test", "m_shut", "m_off"];
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({ builtAt: ago(90), members: [{ id: "m_admin", name: "Olive Owner", email: "owner@merlin-people.co", title: "Fractional CRO", token: "tok-admin" }], companies: [], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {}, ledger: [], signals: [], referralPaid: [], reportLog: [], held: [], benchRates: [], notMine: {}, tokens: {},
    members: [J("m_ana", "Ana Told"), J("m_ben", "Ben Told"), J("m_cat", "Cat Told"), J("m_dan", "Dan Told"), J("m_new", "Nia Untold"), J("m_test", "Tess Probe", { test: { plan: "free", by: "m_admin" } }), J("m_shut", "Shay Shut"), J("m_off", "Ola Off")],
    seen: Object.fromEntries([...TOLD, "m_new"].map((id) => [id, ago(9)])),
    profiles: { m_ana: { onboarded: true }, m_ben: { onboarded: true }, m_cat: { onboarded: true } },
    closures: { m_shut: { at: ago(1), purgeAt: ago(-20), by: "member" } },
    grow: { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {}, agreed: Object.fromEntries(TOLD.map((id) => [id, { v: "1.9", at: ago(60), how: "join" }])), steps: { off: { m_off: ago(5), m_new: ago(5) } } },
  }),
);
for (const k of Object.keys(process.env)) if (/^(RN_(?!TEST_DATABASE_URL)|DATABASE_URL|RESEND_)/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "owner@merlin-people.co", RN_JOBS: "0", RN_ADMIN3: "1", RN_PUBLIC_URL: "https://merlin.example.com" });

type Row = [member: string, visit: string, daysAgo: number, minute: number, name: string, place: string, data: Record<string, string | boolean>, app?: string];
/** Noon in New York or near it, today: a visit here never runs past midnight, whenever this runs. */
const NOON = new Date(NOW).setUTCHours(17, 0, 0, 0);
const put = async (rows: Row[]) => {
  for (const [m, v, d, min, name, place, data, app] of rows)
    await db.query("INSERT INTO steps (at, member, visit, name, place, app, release, word, data) VALUES (to_timestamp($1 / 1000.0), $2, $3, $4, $5, $6, 'abc1234', '', $7)", [NOON - d * DAY + min * MIN, m, v, name, place, app ?? "computer", JSON.stringify(data)]);
};
const did = (action: string, ok = true, why?: string) => ({ action, ok, ...(why ? { why } : {}) });
const V = (m: string, n: number) => `${m.replace(/\W|_/g, "")}visit${String(n).padStart(6, "0")}`;

try {
  const t = await import("../lib/table");
  const R = await import("../lib/steps/read");
  const S = await import("../lib/steps/store");
  const C = await import("../lib/steps/clock");
  const route = await import("../app/api/admin/people/route");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const req = (tok: string | null, q: string, more = "", body?: object) => new NextRequest(`https://merlin.example.com/api/admin/people${q}`, { method: body ? "POST" : "GET", headers: { ...(tok ? { cookie: `rn_table=${tok}${more}` } : {}), "content-type": "application/json", origin: "https://merlin.example.com" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const get = async (q = "", tok: string | null = "tok-admin", more = "") => { const r = await route.GET(req(tok, q, more)); return { status: r.status, j: (await r.json()) as any }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const post = async (body: object, tok: string | null = "tok-admin", more = "") => (await route.POST(req(tok, "", more, body))).status;
  const product = async (now = Date.now()): Promise<Product> => R.productFor(now);

  /* 1. the words */
  const every: StepRow[] = [];
  for (const [name, shape] of Object.entries(STEPS) as [StepRow["name"], { must: Record<string, readonly string[] | "bool">; may?: Record<string, readonly string[] | "bool"> }][]) {
    let all: Record<string, string | boolean>[] = [{}];
    for (const [k, vals] of Object.entries(shape.must)) all = all.flatMap((o) => (vals === "bool" ? [true, false] : vals).map((v) => ({ ...o, [k]: v as string | boolean })));
    for (const [k, vals] of Object.entries(shape.may ?? {})) all = [...all, ...(vals === "bool" ? [true, false] : vals).map((v) => ({ ...all[all.length - 1], [k]: v as string | boolean }))];
    for (const data of all) every.push({ at: ago(1), name, place: "pipeline", data });
  }
  const words = every.map((r) => stepWords(r));
  check("every step the list allows has words of its own", every.length > 100 && words.every((w) => w.title && !/Did something|undefined|A step|Something got/.test(w.title)) && ACTIONS.every((a) => ACT_WORDS[a]?.length === 2), words.filter((w) => /Did something|undefined|A step|Something/.test(w.title)).slice(0, 3));
  check("no percent, no em dash", !/%|\u2014/.test(JSON.stringify(words)));
  const allDid = new Set<string>([...ACTIONS, "connect_google", "connect_linkedin", "connect_contacts_file", "aside_warm", "aside_crystal"]);
  check("every step a feature counts is one that is recorded, in one feature alone", FEATURES.every((f) => f.does.every((d) => allDid.has(d))) && new Set(FEATURES.flatMap((f) => [...f.does])).size === FEATURES.flatMap((f) => [...f.does]).length);

  /* off */
  check("off: nothing is said of steps, and no table is made", (await get()).j.steps === null && (await get(`?visits=${pub("m_ana")}`)).j.visits.length === 0 && (await get("?product=1")).j.product.since === null && (await db.query("SELECT to_regclass('steps') AS t")).rows[0].t === null);
  Object.assign(process.env, { RN_EVENTS: "1", DATABASE_URL: url });
  check("on, with nothing recorded: still nothing", (await get()).j.steps === null);
  S.noteStep("m_ana", { name: "page", place: "pipeline", data: { empty: false } }, { visit: V("m_ana", 9), app: "phone", at: NOW });
  await S.flushSteps();
  check("a real step reaches the page", (await R.visitsFor(pub("m_ana"))).length === 1);
  await db.query("DELETE FROM steps");

  const sql = await db.query(`SELECT ${R.problemSql()} AS k FROM jsonb_array_elements($1::jsonb) AS x, LATERAL (SELECT x->>'name' AS name, x->>'place' AS place, x->'data' AS data) r`, [JSON.stringify(every)]);
  check("a problem is the same in SQL as on the page", sql.rows.every((x, i) => x.k === problemOf(every[i])) && sql.rows.some((x) => x.k) && sql.rows.filter((x) => x.k).every((x) => R.isProblemKey(x.k)), sql.rows.map((x, i) => [x.k, problemOf(every[i])]).filter((x) => x[0] !== x[1]).slice(0, 3));

  /* 2 and 3 */
  const connect = (result: string, why?: string) => ({ what: "google", result, ...(why ? { why } : {}) });
  await put([
    // Ana: pipeline on two days, Google failed then connected the next day.
    ["m_ana", V("m_ana", 1), 6, 0, "session_start", "", { via: "crystal_email" }],
    ["m_ana", V("m_ana", 1), 6, 1, "page", "pipeline", { empty: false }],
    ["m_ana", V("m_ana", 1), 6, 2, "did", "", did("add_deal")],
    ["m_ana", V("m_ana", 1), 6, 5, "connect", "", connect("started")],
    ["m_ana", V("m_ana", 1), 6, 6, "connect", "", connect("failed", "denied")],
    ["m_ana", V("m_ana", 2), 5, 0, "session_start", "", { via: "straight" }],
    ["m_ana", V("m_ana", 2), 5, 1, "did", "", did("move_deal")],
    ["m_ana", V("m_ana", 2), 5, 2, "connect", "", connect("done")],
    // Ben: Google failed twice in one visit, then left and never came back.
    ["m_ben", V("m_ben", 1), 4, 0, "session_start", "", { via: "straight" }, "phone"],
    ["m_ben", V("m_ben", 1), 4, 1, "connect", "", connect("failed", "denied"), "phone"],
    ["m_ben", V("m_ben", 1), 4, 3, "connect", "", connect("failed", "expired"), "phone"],
    // Cat: opened the pipeline and used it once; a search found nothing and she went on; asked from Claude, no visit.
    ["m_cat", V("m_cat", 1), 3, 0, "page", "pipeline", { empty: true }],
    ["m_cat", V("m_cat", 1), 3, 1, "did", "", did("add_deal")],
    ["m_cat", V("m_cat", 1), 3, 2, "search", "table", { found: "none" }],
    ["m_cat", V("m_cat", 1), 3, 3, "page", "evidence", { empty: true }],
    ["m_cat", V("m_cat", 1), 3, 4, "set_aside", "", { from: "crystal", reason: "notnow" }],
    ["m_cat", "", 2, 0, "did", "", did("agent_call"), "connector"],
    ["m_cat", "", 2, 5, "did", "", did("agent_call"), "connector"],
    ["m_cat", "", 2, 90, "did", "", did("agent_call"), "connector"],
    // Dan: left set-up in the middle.
    ["m_dan", V("m_dan", 1), 3, 0, "setup", "setup", { step: "start" }],
    ["m_dan", V("m_dan", 1), 3, 2, "setup", "setup", { step: "review" }],
    // Not to be seen by anyone: a test account, a closed one, one who turned it off, one never told.
    ...["m_test", "m_shut", "m_off", "m_new"].flatMap((m): Row[] => [[m, V(m, 1), 2, 0, "page", "pipeline", { empty: false }], [m, V(m, 1), 2, 1, "connect", "", connect("failed", "denied")], [m, V(m, 1), 2, 2, "did", "", did("add_deal", false, "server")]]),
  ]);
  const hidden = ["m_test", "m_shut", "m_off", "m_new"].map(pub);
  const d = await product();
  const f = (k: string) => { const x = d.features.find((y) => y.key === k)!; return [x.found, x.tried, x.again].map((y) => y.length).join(); };
  check("found, tried, used again, worked out by hand", f("pipeline") === "2,2,1" && f("warm") === "1,1,0" && f("crystal") === "1,1,0" && f("agent") === "1,1,0" && f("messages") === "0,0,0" && d.features[0].key === "pipeline", d.features.map((x) => [x.key, f(x.key)]));
  check("nobody whose steps may not be seen is in any of it", !hidden.some((h) => JSON.stringify(d).includes(h)) && d.of.recorded === 4 && d.of.all === 6, d.of);
  const p = (k: string, x = d) => x.problems.find((y) => y.key === k);
  check("the problems: who and how often", p("connect:google")?.who.length === 2 && p("connect:google")?.times === 3 && p("search")?.times === 1 && p("setup")?.who.join() === pub("m_dan") && !p("did:add_deal") && d.problems[0].key === "connect:google", d.problems);
  check("opened alone, and why companies were set aside", d.opened.length === 1 && d.opened[0].place === "evidence" && JSON.stringify(d.aside) === JSON.stringify([{ reason: "notnow", n: 1 }]), [d.opened, d.aside]);

  const visits = async (id: string): Promise<Visit[]> => R.visitsFor(pub(id));
  const [ana, ben, cat] = [await visits("m_ana"), await visits("m_ben"), await visits("m_cat")];
  check("visits, newest first, each with its steps in order", ana.length === 2 && ana[0].via === "straight" && ana[1].via === "crystal_email" && ana[1].rows.map((r) => r.name).join() === "session_start,page,did,connect,connect");
  check("a visit in one sentence", visitWords(ben[0]) === "Google didn't connect, twice, then left." && visitWords(ana[0]) === "Moved a deal and connected Google.", [ben, ana].map((v) => visitWords(v[0])));
  check("steps with no visit go together until 30 quiet minutes", cat.length === 3 && cat.filter((v) => v.app === "connector").map((v) => v.rows.length).join() === "1,2" && new Set(cat.map((v) => v.id)).size === 3, cat.map((v) => [v.id, v.rows.length]));
  check("no visits for anyone whose steps may not be seen, by any id", (await Promise.all([...hidden, "m_ana", "nobody"].map((h) => R.visitsFor(h)))).every((v) => !v.length));

  const g: Problem = await R.problemFor("connect:google");
  const w = (id: string) => g.who.find((x) => x.id === pub(id));
  check("after it: got through later and came back, or left and did not", w("m_ana")?.next === "through" && w("m_ana")?.back === true && w("m_ben")?.next === "left" && w("m_ben")?.back === false && w("m_ben")?.n === 2 && g.who.length === 2, g.who);
  check("after it: went on with something else", (await R.problemFor("search")).who[0].next === "on");
  check("by week, and why", g.weeks.length === C.PROBLEM_WEEKS && g.weeks.reduce((n, x) => n + x.n, 0) === 3 && g.whys[0].why === "denied" && g.whys[0].n === 2);
  const copy = fixText(g);
  check("the copy for a fix names nobody", copy.startsWith("Google didn't connect") && /3 times, 2 people/.test(copy) && !/Ana|Ben|m_ana|merlin-people/.test(copy) && ![pub("m_ana"), pub("m_ben")].some((x) => copy.includes(x)), copy);
  const dirty = JSON.stringify([d, g, ana, ben, cat]);
  check("no member's own id, email or name is in an answer about steps", !/m_ana|m_ben|m_cat|m_dan|@|Told/.test(dirty));

  /* the switch */
  await t.tableInternals.mutate((s) => void (((s.grow!.steps ??= {}).off ??= {}).m_ben = new Date().toISOString()));
  const d2 = await product();
  check("the switch off: out of every number and list at once, with their rows still on file", !JSON.stringify(d2).includes(pub("m_ben")) && p("connect:google", d2)?.times === 1 && !(await visits("m_ben")).length && !(await R.problemFor("connect:google")).who.some((x) => x.id === pub("m_ben")) && Number((await db.query("SELECT count(*) AS n FROM steps WHERE member = 'm_ben'")).rows[0].n) === 3);
  await t.tableInternals.mutate((s) => { const st = s.grow!.steps!; delete st.off!.m_ben; (st.back ??= {}).m_ben = new Date(NOW - 1 * DAY).toISOString(); });
  check("...and back on, nothing from before is shown", !(await visits("m_ben")).length && !JSON.stringify(await product()).includes(pub("m_ben")));

  /* 4. mark fixed */
  check("mark fixed: out of the list, kept apart", (await post({ problem: "search", fixed: true })) === 200 && !p("search", await product()) && (await product()).fixed.map((x) => x.key).join() === "search");
  await db.query("INSERT INTO steps (at, member, visit, name, place, app, release, word, data) VALUES (now() + interval '1 second', 'm_cat', 'x', 'search', 'table', 'computer', 'abc1234', '', '{\"found\":\"none\"}')");
  const again = await product(Date.now() + 120_000);
  check("it happened again: back in the list, and it says so", p("search", again)?.times === 1 && !!p("search", again)?.back && !again.fixed.length, again.problems);
  check("undone: every time counts again", (await post({ problem: "search", fixed: false })) === 200 && p("search", await product())?.times === 2);
  check("only a problem the list can hold", (await post({ problem: "Acme Robotics", fixed: true })) === 400 && (await post({ problem: "did:'; DROP TABLE steps", fixed: true })) === 400 && (await post({ problem: "search" })) === 400 && (await get("?problem=nope")).status === 400);

  /* 5. one person's page adds up */
  const A = await import("../lib/admin3");
  const U = await import("../app/post/admin3/Steps3");
  const at = (day: number, clock: string) => Date.parse(`${C.daysBefore(C.dayKey(NOW), day)}T00:00:00Z`) + (Number(clock.split(":")[0]) * 60 + Number(clock.split(":")[1])) * MIN;
  /** Gus's steps, each [ms, visit, name, data, app], and when they were last seen. New York is 4 or 5 hours behind UTC: times are given in UTC. */
  let asked = 0;
  const gus = async (rows: [number, string, string, object, string?][], seen: number) => {
    await db.query("DELETE FROM steps WHERE member = 'm_gus'");
    for (const [ms, visit, name, data, app] of rows) await db.query("INSERT INTO steps (at, member, visit, name, place, app, release, word, data) VALUES (to_timestamp($1 / 1000.0), 'm_gus', $2, $3, '', $4, 'abc1234', '', $5)", [ms, visit && V("m_gus", Number(visit)), name, app ?? "computer", JSON.stringify(data)]);
    await t.tableInternals.mutate((s) => void (s.seen.m_gus = new Date(seen).toISOString()));
    const now = NOW + ++asked;
    const [p, list] = [await A.personFor("tok-admin", pub("m_gus"), now), await R.visitsFor(pub("m_gus"), now)];
    const bad = rows.some((r) => (r[3] as { result?: string }).result === "failed") ? (await R.problemFor("connect:google", now)).who.find((x) => x.id === pub("m_gus")) : undefined;
    const strip = U.dayStrip(list, now);
    const after = list.filter((v) => bad && Date.parse(v.from) > Date.parse(bad.last)).length > 0;
    return { p, list, bad, strip, says: C.when(p.seen, now), ok: p.seen === list[0]?.from && C.when(p.seen, now) === C.when(list[0].from, now) && strip.filter((d) => d.came).at(-1)?.key === C.dayKey(p.seen!) && (!bad || bad.back === after) };
  };
  await t.tableInternals.mutate((s) => { s.members.push(J("m_gus", "Gus Told") as never); s.grow!.agreed!.m_gus = { v: "1.9", at: ago(60), how: "join" } as never; });
  const no = connect("failed", "denied");
  const same = await gus([[at(4, "17:00"), "1", "connect", no], [at(1, "17:00"), "2", "session_start", { via: "straight" }], [at(1, "17:05"), "2", "connect", no], [at(1, "17:09"), "2", "connect", no]], at(1, "12:00"));
  check("last visit, the newest visit, the lit days and the problem's page agree: last seen kept hours before the visit", same.ok && same.says === "Yesterday" && same.bad?.back === false && same.bad.n === 3 && same.strip.filter((d) => d.came).length === 2 && same.strip.at(-1)?.came === false, same);
  const later = await gus([[at(2, "17:00"), "1", "connect", no]], at(1, "17:00"));
  check("...seen again later with nothing recorded: that is a visit too, everywhere", later.ok && later.list.length === 2 && visitWords(later.list[0]) === "Opened Merlin. No steps recorded." && later.bad?.back === true && later.says === "Yesterday", later);
  const night = await gus([[at(1, "03:50"), "1", "session_start", { via: "straight" }], [at(1, "05:20"), "1", "connect", no]], at(1, "05:21"));
  check("...a visit past midnight in New York belongs to the day it started", night.ok && night.list.length === 1 && C.dayKey(night.p.seen!) === C.daysBefore(C.dayKey(NOW), 2) && night.strip.length === 3, night);
  const claude = await gus([[at(3, "17:00"), "1", "connect", no], [at(1, "17:00"), "", "did", did("agent_call"), "connector"], [at(1, "17:20"), "", "did", did("agent_call"), "connector"]], at(1, "17:00"));
  check("...and asking from Claude or ChatGPT is a visit", claude.ok && claude.list.length === 2 && claude.bad?.back === true && claude.says === "Yesterday", claude);
  const rnd = diceInt(11);
  const odd = [];
  for (let i = 0; i < 25; i++) {
    // Visits of up to 3 hours, at any time of day, some at once: a page visit has its own id, a connector's steps have none.
    const start = [0, 1, 2, 3].map(() => at(1 + rnd(3), "00:00") + rnd(1430) * MIN);
    const rows = Array.from({ length: 2 + rnd(9) }, (): [number, string, string, object, string?] => { const v = rnd(4); return [start[v] + rnd(180) * MIN, v ? String(v) : "", ...(rnd(3) ? (["page", { empty: false }] as const) : (["connect", no] as const)), v ? "computer" : "connector"]; });
    const x = await gus(rows, at(2, "02:00") + rnd(2700) * MIN);
    if (!x.ok) odd.push([rows, x.p.seen, x.list.map((v) => [v.id, v.from, v.to]), x.bad]);
  }
  check("...for 25 made-up weeks more, in any order", !odd.length, odd[0]);
  const looked = await gus([[at(1, "17:00"), "1", "connect", no], [at(1, "17:01"), "1", "page", { empty: false }]], at(1, "17:00"));
  const went = await gus([[at(1, "17:00"), "1", "connect", no], [at(1, "17:01"), "1", "did", did("add_deal")]], at(1, "17:00"));
  check("a visit that ends \"then left\" reads as left on the problem's page too", /, then left\.$/.test(visitWords(looked.list[0])) && looked.bad?.next === "left" && !/left/.test(visitWords(went.list[0])) && went.bad?.next === "on", [visitWords(looked.list[0]), looked.bad, visitWords(went.list[0]), went.bad]);
  const line = (ms: number[]) => U.timesWhen({ n: ms.length, first: new Date(Math.min(...ms)).toISOString(), last: new Date(Math.max(...ms)).toISOString() }, NOW);
  check("how often, in words: last only when the times are on several days", line([at(1, "17:00"), at(1, "18:00"), at(4, "17:00")]) === "3 times, last yesterday" && line([at(1, "17:00"), at(1, "18:00")]) === "2 times, yesterday" && line([at(1, "17:00")]) === "Once, yesterday" && /^2 times, last \w{3}, \w{3} \d+$/.test(line([at(3, "17:00"), at(4, "17:00")])));
  check("a problem's bars in words: this week beside last week, and none is said", U.weekSay([{ n: 0 }, { n: 2 }, { n: 4 }]) === "4 times this week, 2 last week." && U.weekSay([{ n: 1240 }, { n: 1 }]) === "Once this week, 1,240 last week." && U.weekSay([{ n: 0 }, { n: 0 }]) === "None this week, none last week.");
  check("...and read out, every week has its count, a zero too", U.weeksSay([{ week: "2026-11-30", n: 0 }, { week: "2026-12-07", n: 1240 }]) === "Week of Nov 30: 0, This week: 1,240", U.weeksSay([{ week: "2026-11-30", n: 0 }, { week: "2026-12-07", n: 1240 }]));
  check("the days they came, read out", U.daysSay([{ key: "2026-12-01", came: true }, { key: "2026-12-02", came: false }, { key: "2026-12-03", came: true }]) === "Visited Dec 1, Dec 3" && U.daysSay([{ key: "2026-12-01", came: false }]) === "No visit since Dec 1", U.daysSay([{ key: "2026-12-01", came: true }]));
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const drawn = (features: object[]) => renderToStaticMarkup(React.createElement(U.ProductPage as never, { by: new Map(), product: { since: null, of: { recorded: 3, all: 3 }, features, time: { today: null, week: null, month: null, who: [] }, problems: [], aside: [], trust: [], opened: [], fixed: [] }, set: () => {}, now: NOW } as never));
  check("no feature opened yet: its card says so, and is never empty", drawn([]).includes("No one has opened a feature yet.") && !drawn([]).includes("a3-ft"));
  check("a feature nobody tried: a 0 on the same line as the rest, and no bar", (drawn([{ key: FEATURES[0].key, found: ["a", "b", "c"], tried: [], again: [] }]).match(/width:0%;min-width:0"/g) ?? []).length === 2);
  const did1 = await gus([[at(2, "17:00"), "1", "connect", { what: "linkedin", result: "done" }]], at(2, "17:00"));
  const now1 = U.stepsTaken(did1.p, did1.list);
  await t.tableInternals.mutate((s) => void (((s as never as { paths: Record<string, object> }).paths ??= {}).m_gus = { linkedin: { at: new Date(at(2, "17:00")).toISOString(), rows: [], skipped: 0 } }));
  const kept1 = U.stepsTaken(await A.personFor("tok-admin", pub("m_gus"), NOW + ++asked), did1.list).done.filter((x) => x.key === "linkedin");
  check("connected LinkedIn in a visit: in Steps taken with its day, and said to be removed when it was", now1.done.some((x) => x.key === "linkedin" && x.off && x.at === did1.list[0].from) && !now1.todo.includes("linkedin") && kept1.length === 1 && !kept1[0].off && kept1[0].at === did1.list[0].from, [now1, kept1]);
  const [list5, page5] = [p("connect:google", await product()), await R.problemFor("connect:google")];
  check("a problem has the same people and times on the Product page and on its own, and its weeks add up to them", list5?.times === page5.times && [...list5!.who].sort().join() === page5.who.map((x) => x.id).sort().join() && page5.weeks.reduce((n, x) => n + x.n, 0) === page5.times, [list5, page5.times, page5.weeks]);

  /* 5b. time in Merlin, and what they use */
  const WD = await import("../lib/steps/words");
  await db.query("DELETE FROM step_weeks");
  const one1 = await gus([[at(0, "05:01"), "1", "page", { empty: false }]], at(0, "05:01"));
  const t1 = await R.timeFor(pub("m_gus"), Math.max(NOW, at(0, "05:02")));
  check("one step alone has no length, and nobody reads 0 minutes", C.visitTime(one1.list[0]) === null && t1?.today === 0 && t1.all === null && !/\b0 min/.test(C.aboutWords(1)) && C.aboutWords(1) === "Under a minute", t1);
  // Two steps 2 minutes apart, a tab left open for 25, one more step; then a connector's hour, which is no time in Merlin.
  const D3: [number, string, string, object, string?][] = [[at(1, "17:00"), "1", "session_start", { via: "straight" }], [at(1, "17:02"), "1", "page", { empty: false }], [at(1, "17:27"), "1", "did", did("add_deal")], [at(1, "19:00"), "", "did", did("agent_call"), "connector"], [at(1, "19:20"), "", "did", did("agent_call"), "connector"]];
  const g3 = await gus(D3, at(1, "17:00"));
  const t3 = await R.timeFor(pub("m_gus"), NOW);
  check("time is the stretches between steps, 5 minutes each at most; a tab left open and Claude add nothing more", t3?.all === 7 * MIN && t3.today === null && g3.list.reduce((n, v) => n + (C.visitTime(v) ?? 0), 0) === 7 * MIN && C.aboutWords(t3.all) === "About 7 minutes", t3);
  const wrong: unknown[] = [];
  for (let i = 0; i < 25; i++) {
    const rows = [1, 2, 3].flatMap((v): [number, string, string, object][] => { let m = at(v * 2, "15:00") + rnd(300) * MIN; return Array.from({ length: 1 + rnd(8) }, (_, k): [number, string, string, object] => [(m += k ? rnd(29 * 60) * 1000 : 0), String(v), k ? "page" : "session_start", k ? { empty: false } : { via: "straight" }]); });
    const x = await gus(rows, at(7, "02:00"));
    const say = (await R.timeFor(pub("m_gus"), NOW))?.all ?? 0;
    const sum = x.list.reduce((n, v) => n + (C.visitTime(v) ?? 0), 0);
    if (Math.abs(say - sum) > 1) wrong.push([say, sum]);
  }
  check("...the same in SQL as visit by visit, for 25 made-up weeks", !wrong.length, wrong);
  await gus([[at(60, "17:00"), "1", "page", { empty: false }], [at(60, "17:03"), "1", "page", { empty: false }], [at(1, "17:00"), "2", "page", { empty: false }], [at(1, "17:04"), "2", "page", { empty: false }]], at(1, "17:00"));
  await t.tableInternals.mutate((s) => void (s.grow!.agreed!.m_gus = { v: "1.9", at: ago(400), how: "join" } as never));
  const before = await R.timeFor(pub("m_gus"), NOW + 1);
  // A clean-up that falls in the middle of the old visit, then one past it.
  for (const m of ["17:01", "17:30"]) await S.sweepSteps(at(60, m) + 180 * DAY, 0);
  const left = (await db.query("SELECT count(*)::int AS n FROM steps WHERE member = 'm_gus'")).rows[0].n;
  const kept = (await db.query("SELECT sum(n)::int AS n FROM step_weeks WHERE member = 'm_gus' AND name = 'time'")).rows[0].n;
  const after = await R.timeFor(pub("m_gus"), NOW + 2);
  check("the time outlives the clean-up into weekly totals, a visit cut in two included", before?.all === 7 * MIN && left === 2 && kept === 180 && after?.all === 7 * MIN, { before, after, left, kept });
  const all1 = (await product()).time;
  // This month's time is empty while every step here is still last month's, in its first days.
  check("everyone's time is the sum of theirs, and only of those whose steps may show", (all1.month !== null || new Date(NOW).getUTCDate() <= 8) && all1.who.every((x) => x.ms > 0) && !hidden.some((h) => JSON.stringify(all1).includes(h)) && (all1.week ?? 0) === all1.who.reduce((n, x) => n + x.ms, 0), all1);
  await t.tableInternals.mutate((s) => void ((((s.grow!.steps ??= {}).off ??= {})).m_gus = new Date().toISOString()));
  check("the switch off: no time and no visits", (await R.timeFor(pub("m_gus"))) === null && (await get(`?visits=${pub("m_gus")}`)).j.time === null);
  const V3 = (rows: [string, string, string, object][]): Visit[] => [...new Set(rows.map((r) => r[0]))].map((v) => ({ id: v, from: ago(1), to: ago(1), app: "computer", via: null, rows: rows.filter((r) => r[0] === v).map((r) => ({ at: ago(1), name: r[1], place: r[2], data: r[3] })) }) as Visit);
  const U3 = WD.usesOf(V3([["a", "page", "pipeline", {}], ["a", "page", "pipeline", {}], ["a", "did", "", did("move_deal")], ["b", "page", "pipeline", {}], ["b", "did", "", did("move_deal", false, "server")], ["b", "page", "rates", { empty: false }]]));
  const pipe = U3.uses.find((x) => x.key === "pipeline")!;
  check("opened apart from used, by visit; a step that failed is no use", pipe.opened === 2 && pipe.used === 1 && U3.uses[0] === pipe && U3.uses.length === 2 && U3.uses[1].opened === 1 && !U3.uses[1].used && U3.never.length > 3 && new Set([...U3.uses.map((x) => x.title), ...U3.never]).size === U3.uses.length + U3.never.length, U3);

  /* 5c. Your first reply: how many people reached each step, in counts */
  process.env.RN_FIRST_REPLY = "1";
  check("nobody has seen the plan: no card", !("plan" in (await product())));
  for (const [m, steps] of [["m_ana", ["shown", "shown", "note", "sent"]], ["m_ben", ["shown"]]] as const) for (const step of steps) S.noteStep(m, { name: "first_reply", data: { step } }, { at: NOW });
  await S.flushSteps();
  await t.tableInternals.mutate((s) => void (s.seen.m_ana = new Date(NOW).toISOString()));
  const plan = (await product(NOW + 90_000)).plan ?? [];
  check("the plan's steps are counted by person, a step twice once, in the plan's order", plan.map((x) => `${x.step} ${x.n}`).join() === "shown 2,note 1,sent 1,follow 0,reply 0,call 0", plan);
  delete process.env.RN_FIRST_REPLY;
  await t.tableInternals.mutate((s) => void (s.seen.m_ana = new Date(NOW + 1).toISOString()));
  check("the plan switched off: the page's answer has nothing of it", !("plan" in (await product(NOW + 180_000))));
  // Told once a trial (`once`), whatever restarted in between: a step on file from before the trial doesn't count, one since does.
  const told = async (step: string, once?: number) => (S.noteStep("m_cat", { name: "first_reply", data: { step } }, { at: NOW, once }), S.flushSteps());
  const rowsOf = async () => (await db.query("SELECT data->>'step' AS step, count(*)::int AS n FROM steps WHERE member = 'm_cat' AND name = 'first_reply' GROUP BY 1 ORDER BY 1")).rows.map((r) => `${r.step} ${r.n}`).join();
  S.noteStep("m_cat", { name: "first_reply", data: { step: "sent" } }, { at: NOW - 20 * DAY });
  await S.flushSteps();
  const written = S.stepsStatus()!.written;
  for (let k = 0; k < 3; k++) await told("sent", NOW - 14 * DAY);
  const [first, one1st] = [await rowsOf(), S.stepsStatus()!.written - written];
  await told("reply", NOW - 14 * DAY);
  await told("sent");
  check("a step told once a trial is one row whatever restarts, beside one from before the trial; another step, or one with no such rule, is its own", first === "sent 2" && one1st === 1 && (await rowsOf()) === "reply 1,sent 3", [first, one1st, await rowsOf()]);
  await db.query("DELETE FROM steps WHERE member = 'm_cat' AND name = 'first_reply'");

  /* 6. who may ask */
  const asks = ["", `?visits=${pub("m_ana")}`, "?product=1", "?problem=search", `?id=${pub("m_ana")}`];
  const codes = (await Promise.all(asks.flatMap((q) => [get(q, "tok-m_ana"), get(q, null), get(q, "tok-admin", "; rn_as_member=1")]))).map((x) => x.status);
  check("admins only: every read, and the write", codes.every((c) => c === 403) && (await post({ problem: "search", fixed: true }, "tok-m_ana")) === 403 && (await post({ problem: "search", fixed: true }, null)) === 403 && (await post({ problem: "search", fixed: true }, "tok-admin", "; rn_as_member=1")) === 403, codes);
  check("on, with steps on file: since when", Date.parse((await get()).j.steps) <= NOW, (await get()).j.steps);
  const one = async (q: string) => (await get(q)).status;
  check("every page of it answers an admin", (await Promise.all(asks.map(one))).every((s) => s === 200));
  delete process.env.RN_ADMIN3;
  check("RN_ADMIN3 off: not there", (await get("?product=1")).status === 404 && (await post({ problem: "search", fixed: true })) === 404);
  process.env.RN_ADMIN3 = "1";

  /* Postgres away */
  await (await import("../lib/db/pool")).closePool();
  process.env.DATABASE_URL = "postgres://postgres@127.0.0.1:1/none";
  await t.tableInternals.mutate((s) => void (s.seen.m_ana = new Date().toISOString()));
  const from = performance.now();
  const main = await get();
  const took = performance.now() - from;
  const vis = await get(`?visits=${pub("m_ana")}`);
  const pro = await get("?product=1");
  check("Postgres away: the rest of the admin answers soon, and these say so plainly", main.status === 200 && main.j.all.people.length > 3 && took < 4_000 && vis.status === 400 && /didn't load/.test(vis.j.error) && pro.status === 400 && !/ECONN|postgres/i.test(vis.j.error + pro.j.error), [main.status, Math.round(took), vis.j, pro.j]);
  void problemWords;
} catch (e) {
  failed++;
  console.log("FAIL  the suite stopped:", e);
} finally {
  await (await import("../lib/db/pool")).closePool().catch(() => {});
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
  await admin.end().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
