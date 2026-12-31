/**
 * The new Pipeline and Money for the owner's account first (RN_PIPE2=owner, RN_MONEY=owner, RN_BI=owner; lib/ownerFirst.ts).
 *
 *   npx tsx scripts/test-owner-first.mts      exits 1 on any failure
 *   OWNER_PORT=4920 OWNER_PAGES=1 npx tsx scripts/test-owner-first.mts     the same and part 6, in a browser (after npm run build)
 *
 *   1   who gets them: the owner and the test members the owner made (Admin, Test members), on their own pages, each their own; no link, header, cookie or "See what members see" opens them
 *   2   everything else as with the switches off, to the letter: Home, the bell, companies' records, the connector, the morning
 *       email, another admin and a member (three processes on the same made-up world: off, owner, and on for everyone)
 *   3   the owner's change and another member's at the same moment: each by their own rules
 *   4   owner, off, owner again: nothing the owner did is lost, and today's pages read it in between
 *   5   a made-up Google Calendar: a call booked, moved later and earlier, cancelled, with nobody from the pipeline, and a time zone away from home
 *   6   the screens: the owner's, another admin's, and the owner seeing Merlin as a member
 *
 * The owner is the first address in RN_ADMIN_EMAILS. Every person, company, price and calendar here is made up.
 */
import { spawnSync } from "node:child_process";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { CO, PID, PTOK, writePipeWorld } from "./pipe2World.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const ROOT = path.resolve(import.meta.dirname, "..");
const say = console.log.bind(console);
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, saw?: unknown) => {
  if (ok) passed++;
  else failed++;
  say(`${ok ? "PASS" : "FAIL"}  ${name}${ok || saw === undefined ? "" : `: ${(typeof saw === "string" ? saw : JSON.stringify(saw))?.slice(0, 1500)}`}`);
};
const is = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

/* ---------- a clock of its own: Monday, January 4, 2027, 10 AM in New York ---------- */
const RealDate = Date;
const MON = RealDate.UTC(2027, 0, 4, 15, 0);
let clock = MON;
class TestDate extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(clock);
  }
  static now() {
    return clock;
  }
}

const SWITCHES = ["RN_PIPE2", "RN_MONEY", "RN_BI"] as const;
/** A server reads its settings as it starts, so the answers it keeps for a few seconds (lib/readShare.ts) go with a change of them here. */
let restarted = () => {};
const set = (o: Record<string, string>) => (Object.assign(process.env, o), restarted());
const all3 = (v: string | null) => (SWITCHES.forEach((k) => (v === null ? delete process.env[k] : (process.env[k] = v))), restarted());
const OWNER = { token: PTOK.DAY, id: PID.DAY };
const ADMIN = { token: PTOK.PASSED, id: PID.PASSED };
/** Made in Admin, Test members: one by the owner, one by the other admin. */
const TEST = { token: "tok-pipe-test-of-owner", id: "mem_pipe_testowner" };
const TESTA = { token: "tok-pipe-test-of-admin", id: "mem_pipe_testadmin" };
const MEMBER = { token: PTOK.VERA, id: PID.VERA };
const ADMINS = "pipe-day@example.com, pipe-passed@example.com";
const NY = "America/New_York";
const REFRESH = "made-up-refresh";

function world(more?: (state: Any) => void): string {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-owner-"));
  writePipeWorld(dir, MON);
  const f = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(f, "utf8"));
  s.zones = Object.fromEntries([OWNER, ADMIN, MEMBER, TEST, TESTA].map((m) => [m.id, NY]));
  // Each has the other admin's deals under ids of their own: nothing of the owner's.
  for (const [m, by, k] of [[TEST, OWNER, "pt"], [TESTA, ADMIN, "pa"]] as const) {
    s.members = [...(s.members ?? []), { id: m.id, name: "Avery Ashgrove", email: `test+${k}@test.invalid`, title: "Fractional CRO", token: m.token, at: new RealDate(MON - 86_400_000).toISOString(), ipHash: "test", test: { plan: "pro", by: by.id } }];
    s.profiles[m.id] = structuredClone(s.profiles[ADMIN.id]);
    s.billing.members[m.id] = structuredClone(s.billing.members[ADMIN.id]);
    s.pipeline[m.id] = JSON.parse(JSON.stringify(s.pipeline[ADMIN.id]).replaceAll('"pp_', `"${k}_`));
  }
  more?.(s);
  writeFileSync(f, JSON.stringify(s));
  return dir;
}
function settings(dir: string, more: Record<string, string> = {}) {
  Object.assign(process.env, worldEnv(dir), { RN_ADMIN_EMAILS: ADMINS }, more);
  // Proposals and Contracts "Coming soon", as members have them now, whatever the run sets.
  for (const k of [...WORLD_UNSET, "RN_MONEY_SOW", "RN_PROPOSALS", "RN_CONTRACTS_OPEN", ...SWITCHES]) if (!(k in more)) delete process.env[k];
}

async function routes() {
  const { NextRequest } = await import("next/server");
  const T = await import("../lib/table");
  const [table, money, aim] = await Promise.all([import("../app/api/table/route"), import("../app/api/money/route"), import("../app/api/money/aim/route")]);
  const ask = async (h: unknown, url: string, token: string | null, o: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) => {
    const cookie = [token ? `rn_table=${token}` : "", o.cookie ?? ""].filter(Boolean).join("; ");
    const req = new NextRequest(`https://post.example.com${url}`, { method: o.body ? "POST" : "GET", headers: { ...(cookie ? { cookie } : {}), "x-forwarded-for": "198.51.100.9", "content-type": "application/json", ...o.headers }, ...(o.body ? { body: JSON.stringify(o.body) } : {}) });
    const r = await (h as (r: unknown) => Promise<Response>)(req);
    return { status: r.status, body: (await r.json().catch(() => null)) as Any };
  };
  type O = Parameters<typeof ask>[3];
  return {
    T,
    pipe: (token: string | null, o?: O, q = "") => ask(table.GET, `/api/table?pipeline=1${q}`, token, o),
    act: (token: string | null, action: Record<string, unknown>, o?: O) => ask(table.POST, "/api/table", token, { ...o, body: { action } }),
    money: (token: string | null, body?: unknown, o?: O, q = "") => ask(body ? money.POST : money.GET, `/api/money?today=2027-01-04${q}`, token, { ...o, ...(body ? { body } : {}) }),
    aim: (token: string | null, body?: unknown, o?: O) => ask(body ? aim.POST : aim.GET, "/api/money/aim", token, { ...o, ...(body ? { body } : {}) }),
  };
}
const parts = (v: Any) => [!!v?.pipe2, !!v?.money, !!v?.bi];

/* ---------- 2, in a process of its own: all that is not the owner's Pipeline and Money ---------- */
async function surfaces() {
  const v = process.env.OWNER_CHILD!;
  const dir = process.env.RN_DATA_DIR!;
  globalThis.Date = TestDate as DateConstructor;
  const mails: Any[] = [];
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (String(url).includes("api.resend.com") && init?.body) mails.push(JSON.parse(init.body));
    return new Response('{"id":"made-up"}', { status: 200 });
  }) as typeof fetch;
  for (const k of ["log", "info", "warn", "error"] as const) console[k] = () => {};
  settings(dir, { RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", ...(v === "off" ? {} : Object.fromEntries(SWITCHES.map((k) => [k, v]))) });
  const R = await routes();
  const { T } = R;
  const { homeDay } = await import("../lib/dayList");
  const { inboxFor, alertsFor } = await import("../lib/inbox");
  const { companyRecords } = await import("../lib/company/records");
  const { dueFollowUpsFor, pipelineStagesFor } = await import("../lib/pipelineActions");
  const tools = await import("../lib/mcp/tools");
  const { prepMeeting, weeklyChanges } = await import("../lib/mcp/jobs");
  const { runRadar } = await import("../lib/radar");
  const { aimTick } = await import("../lib/moneyAimStore");
  const pub = T.tableInternals.pubId;
  const out: Record<string, unknown> = {};
  /** The owner's own, by the clock: as when it is on for everyone. */
  const own: Record<string, unknown> = {};
  for (const [who, m] of [["owner", OWNER], ["another admin", ADMIN], ["a member", MEMBER], ["the owner's test member", TEST], ["another admin's test member", TESTA]] as const) {
    const ctx = { member: (await T.memberForToken(m.token))!, origin: "https://post.example.com" } as never;
    out[`${who}: Home`] = await homeDay(m.token, NY);
    out[`${who}: the bell`] = [await inboxFor(m.token), await alertsFor(m.token, null)];
    out[`${who}: companies' records`] = [...(await companyRecords(m.token, [CO.kestrel, CO.harbor, CO.mill, CO.lark].map(([id]) => pub(id)), { tz: NY }))];
    out[`${who}: lists' stages`] = await pipelineStagesFor(m.id);
    out[`${who}: the connector's my_pipeline`] = await tools.myPipeline(ctx);
    out[`${who}: the connector's todays_moves`] = await tools.todaysMoves(ctx);
    out[`${who}: the connector's prep_meeting`] = await prepMeeting(ctx, { company: pub(CO.kestrel[0]) }).catch((e: Error) => e.message);
    out[`${who}: the connector's weekly_changes`] = await weeklyChanges(ctx).catch((e: Error) => e.message);
    out[`${who}: follow-ups for the emails and Slack`] = [await dueFollowUpsFor(m.id, clock, "merlin"), await dueFollowUpsFor(m.id)];
    // The door the connector and workflows act by: a tap only the new Pipeline has.
    const id = (await T.loadState()).pipeline![m.id].entries.find((e) => e.companyId === CO.kestrel[0])!.id;
    out[`${who}: a new tap from outside the page`] = await T.perform(m.token, { type: "pipeline.remind", id, day: "2027-01-11", text: "Made up" } as never, "https://post.example.com").then((r) => r.message, (e: Error) => e.message);
  }
  const asMember = { cookie: "rn_as_member=1" };
  out["the owner as a member: Pipeline and Money"] = [await R.pipe(OWNER.token, asMember), await R.money(OWNER.token, undefined, asMember), await R.aim(OWNER.token, undefined, asMember)];
  for (const [who, m] of [["another admin", ADMIN], ["a member", MEMBER], ["another admin's test member", TESTA]] as const) out[`${who}: Pipeline and Money`] = [await R.pipe(m.token), await R.money(m.token), await R.aim(m.token)];
  // By the clock, with no page behind it: whose reminder rang, and what is in their bell.
  await aimTick(clock);
  const rang = async (m: { id: string }) => ((x) => [!!x.money?.[m.id]?.aim?.rang, (x.inbox?.[m.id] ?? []).filter((i) => i.id.startsWith("start:")).map((i) => i.line)])((await T.loadState()) as Any);
  out["a member: the reminder that rang"] = await rang(MEMBER);
  out["another admin's test member: the reminder that rang"] = await rang(TESTA);
  own["the reminder that rang"] = await rang(OWNER);
  own["the test member's reminder that rang"] = await rang(TEST);
  await runRadar({ now: new TestDate().toISOString(), force: true, origin: "https://post.example.com" });
  const mail = (yes: boolean) => mails.filter((m) => JSON.stringify(m.to).includes("pipe-day@") === yes).map((m) => [m.to, m.subject, m.text]).sort();
  out["everyone else's morning emails"] = mail(false);
  own["follow-ups in the morning email"] = mail(true).map((m) => (/FOLLOW[\s\S]*/i.exec(m[2])?.[0] ?? m[2]).replace(/https?:\S+/g, "(link)"));
  const s = await T.loadState();
  out["what is on file for each member's deals"] = [OWNER, ADMIN, MEMBER, TEST, TESTA].map((m) => s.pipeline![m.id]);
  writeFileSync(process.env.OWNER_OUT!, JSON.stringify({ ...out, OWN: own }));
  process.exit(0);
}
if (process.env.OWNER_CHILD) await surfaces();

/* ---------- a made-up Google Calendar ---------- */
const events: Any[] = [];
const google = createServer((req, res) => {
  const p = new URL(req.url ?? "/", "http://x").pathname;
  const send = (v: unknown) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify(v)));
  if (p === "/oauth2/token") return send({ access_token: "made-up-access", expires_in: 3600 });
  if (p.endsWith("/calendarList")) return send({ items: [{ id: "primary", primary: true, accessRole: "owner" }] });
  if (p.endsWith("/events")) return send({ items: events });
  return send({ connections: [], otherContacts: [] });
});
await new Promise<void>((r) => google.listen(0, "127.0.0.1", r));
const GOOGLE = `http://127.0.0.1:${(google.address() as AddressInfo).port}`;
/** A call, as Google writes it: its own time with its own offset. */
const call = (id: string, at: string, email: string, status = "confirmed") => ({ id, status, start: { dateTime: at }, attendees: [{ email: "pipe-day@example.com", self: true, responseStatus: "accepted" }, { email, displayName: "Priya Raman", responseStatus: "needsAction" }] });
const site = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;

let dir = "";
const dirs: string[] = [];
try {
  /* ---------- 2 ---------- */
  say("\nEverything but the owner's Pipeline and Money");
  const seen: Record<string, Record<string, unknown>> = {};
  for (const v of ["off", "owner", "1"]) {
    // The owner and a member asked to be reminded in Money, and that day has come.
    const d = world((s) => void (s.money = Object.fromEntries([OWNER, MEMBER, TEST, TESTA].map((m) => [m.id, { clients: [], aim: { months: 3, remind: "2027-01-04" } }]))));
    dirs.push(d);
    const file = path.join(d, "out.json");
    const r = spawnSync(process.execPath, ["--import", "tsx", path.join(ROOT, "scripts/test-owner-first.mts")], { cwd: ROOT, env: { ...process.env, OWNER_CHILD: v, OWNER_OUT: file, RN_DATA_DIR: d }, encoding: "utf8", maxBuffer: 1 << 28 });
    try {
      seen[v] = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      seen[v] = {};
      check(`the pages with the switches ${v} were read`, false, r.stderr.slice(-1200));
    }
  }
  const owns = Object.fromEntries(Object.entries(seen).map(([v, x]) => [v, x.OWN as Record<string, Any>]));
  for (const x of Object.values(seen)) delete x.OWN;
  is("\"Remind me\" on Money rings for the owner while the switches say owner, with what to add", [owns.owner["the reminder that rang"][0], owns.owner["the reminder that rang"][1].length, owns.off["the reminder that rang"]], [true, 1, [false, []]]);
  is("...as it rings with them on for everyone", owns.owner["the reminder that rang"], owns["1"]["the reminder that rang"]);
  is("...and for a test member the owner made, the same", [owns.owner["the test member's reminder that rang"], owns.off["the test member's reminder that rang"]], [owns["1"]["the test member's reminder that rang"], [false, []]]);
  // On for everyone, the door above took the reminder off: so the owner's own is looked for, not compared with that.
  const reminded = (v: string) => /Your reminder about Kestrel Bio/.test(String(owns[v]["follow-ups in the morning email"]));
  is("the follow-ups in the owner's morning email are their own Pipeline's: the reminder they set is there, and with the switches off it is not", [reminded("owner"), reminded("off")], [true, false]);
  check("...and there are some to compare", owns.owner["follow-ups in the morning email"].length === 1, owns.owner);
  const kinds = Object.keys(seen.off);
  check("there is something to compare", kinds.length > 30, kinds.length);
  for (const k of kinds) {
    const [a, b] = [JSON.stringify(seen.off[k]), JSON.stringify(seen.owner[k])];
    let i = 0;
    while (i < a.length && a[i] === b?.[i]) i++;
    check(`${k}: as with the switches off`, a === b, `off ${a.slice(Math.max(0, i - 80), i + 200)} | owner ${b?.slice(Math.max(0, i - 80), i + 200)}`);
  }
  const differs = kinds.filter((k) => JSON.stringify(seen.off[k]) !== JSON.stringify(seen["1"][k]));
  check("on for everyone, the same reads do differ: the check sees the new parts", ["a member: the reminder that rang", "owner: a new tap from outside the page", "owner: Home", "a member: Pipeline and Money", "the owner as a member: Pipeline and Money"].every((k) => differs.includes(k)), differs);

  /* ---------- the world for the rest ---------- */
  dir = world((s) => {
    s.network = {};
    // Two notes sent, for the calls to be about.
    const like = s.pipeline[PID.VERA].entries.find((e: Any) => e.id === "pv_s1");
    for (const k of ["juniper", "norwood"] as const) s.pipeline[PID.DAY].entries.push({ ...structuredClone(like), id: `pd_${k}`, companyId: CO[k][0], to: { name: "Priya Raman", role: "COO" } });
    s.pipeline[PID.PASSED].entries.push({ ...structuredClone(like), id: "pp_juniper", companyId: CO.juniper[0] });
  });
  dirs.push(dir);
  settings(dir, { RN_GOOGLE_API_TEST: GOOGLE, GOOGLE_CLIENT_ID: "client-test.apps.example", GOOGLE_CLIENT_SECRET: "secret-test" });
  globalThis.Date = TestDate as DateConstructor;
  for (const k of ["log", "info", "warn"] as const) console[k] = () => {};
  const R = await routes();
  const { T } = R;
  restarted = (await import("../lib/readShare")).readShareReset;
  const P = await import("../lib/pipeline");
  const { asOwner, everyones } = await import("../lib/ownerFirst");
  const { moneySowOn } = await import("../lib/moneySow/flag");
  const stored = async (id: string, who = OWNER.id) => structuredClone((await T.loadState()).pipeline![who].entries.find((e) => e.id === id)) as Any;

  /* ---------- 1 ---------- */
  say("\nWho gets them");
  const three = async (token: string | null, o?: Any, q?: string) => {
    const [p, m, a] = [await R.pipe(token, o, q), await R.money(token, undefined, o, q), await R.aim(token, undefined, o)];
    return [...parts(p.body), m.status, a.status];
  };
  const none = [false, false, false, 404, 404];
  all3(null);
  is("off: nobody, the owner neither", await three(OWNER.token), none);
  all3("owner");
  is("owner: the owner has the new Pipeline, its look, and Money", await three(OWNER.token), [true, true, true, 200, 200]);
  is("...a member has today's", await three(MEMBER.token), none);
  is("...another admin has today's", await three(ADMIN.token), none);
  is("...a test member the owner made has what the owner has", await three(TEST.token), [true, true, true, 200, 200]);
  is("...with a cookie an admin's own visit left behind too: a test member is nobody's admin", await three(TEST.token, { cookie: "rn_as_member=1" }), [true, true, true, 200, 200]);
  is("...another admin's test member has today's", await three(TESTA.token), none);
  {
    const mine = async (m: { token: string }) => (await R.pipe(m.token)).body.entries.map((e: Any) => e.id).sort();
    const [t, o] = [await mine(TEST), await mine(OWNER)];
    check("...their deals are theirs, and the owner's are the owner's", t.length > 0 && t.every((x: string) => x.startsWith("pt_")) && o.every((x: string) => !x.startsWith("pt_")), [t, o]);
    const had = JSON.stringify([(await T.loadState()).pipeline![OWNER.id], (await T.loadState()).money?.[OWNER.id] ?? null]);
    const tap = await R.act(TEST.token, { type: "pipeline.remind", id: "pt_m1", day: "2027-01-11", text: "Made up" });
    const goal = await R.money(TEST.token, { op: "setGoal", amount: "20,000" });
    const client = await R.money(TEST.token, { op: "addClient", name: "Birchwell Software", term: { amount: "5000" } });
    const s = await T.loadState();
    check("...what they save is theirs alone", tap.status === 200 && goal.body?.ok && client.body?.ok && (await stored("pt_m1", TEST.id)).remind?.text === "Made up" && s.money?.[TEST.id]?.clients.length === 1 && JSON.stringify([s.pipeline![OWNER.id], s.money?.[OWNER.id] ?? null]) === had, [tap, goal.body?.say, client.body?.say]);
    const x = await R.act(TEST.token, { type: "pipeline.remind", id: "pd_s1", day: "2027-01-11", text: "Made up" });
    check("...and the owner's deals are not theirs to change", x.status >= 400 && !(await stored("pd_s1")).remind, x);
    const no3 = await R.act(TESTA.token, { type: "pipeline.remind", id: "pa_m1", day: "2027-01-11", text: "Made up" });
    check("...another admin's test member's tap is refused", no3.status >= 400 && !(await stored("pa_m1", TESTA.id)).remind && (await R.money(TESTA.token, { op: "setGoal", amount: "20,000" })).status === 404, no3);
  }
  {
    // What reads real files, a real assistant or other members stays the owner's: Google Drive, "Build it with Claude or ChatGPT", the new Messages.
    set({ RN_GDRIVE: "owner", RN_MONEY_BUILD: "owner", RN_MSG2: "owner", RN_UI3: "on", RN_COMM3: "1", RN_PIPE_START: "owner" });
    const { driveOn } = await import("../lib/gdrive/types");
    const { driveFor } = await import("../lib/gdrive/who");
    const { buildFor } = await import("../lib/moneyBuild");
    const { ownerPage } = await import("../lib/ownerFirst");
    const { msg2On } = await import("../lib/ui3");
    const has = async (m: { id: string; token: string }) => {
      const me = (await T.memberForToken(m.token))!;
      const inside = await ownerPage(new Request("https://post.example.com/", { headers: { cookie: `rn_table=${m.token}` } }), async () => [P.pipe2On(), P.moneyOn(), P.biOn(), driveOn(), P.moneyBuildOn(), msg2On()]);
      return [...inside, buildFor(me), T.msg2For(me), driveFor({}, m.id, T.isOwner(me), Date.UTC(2027, 1, 1)), !!(await T.buildView(m.token)).me?.pipeStart];
    };
    is("Drive, the build with Claude and the new Messages are the owner's alone; the start pages are their test member's too", [await has(OWNER), await has(TEST), await has(TESTA), await has(ADMIN), await has(MEMBER)], [Array(10).fill(true), [true, true, true, false, false, false, false, false, false, true], Array(10).fill(false), Array(10).fill(false), Array(10).fill(false)]);
    for (const k of ["RN_GDRIVE", "RN_MONEY_BUILD", "RN_MSG2", "RN_UI3", "RN_COMM3", "RN_PIPE_START"]) delete process.env[k];
    restarted();
  }
  is("...the owner has today's while they see Merlin as a member", await three(OWNER.token, { cookie: "rn_as_member=1" }), none);
  is("...and in a page that asks as a member", (await three(OWNER.token, {}, "&as=member")).slice(0, 4), none.slice(0, 4));
  is("...nobody signed in: refused as ever", [(await R.pipe(null)).status, (await R.money(null)).status, (await R.aim(null)).status], [401, 404, 404]);
  const tricks = { cookie: "RN_PIPE2=1; rn_owner=1; RN_BI=owner; rn_pipe2=1", headers: { "x-rn-owner": "1", "x-merlin-owner": OWNER.id } };
  is("...no link, cookie or header opens them", await three(MEMBER.token, tricks, "&RN_PIPE2=1&pipe2=1&bi=1&owner=1&k=" + OWNER.id), none);
  const id = "pp_m1";
  const no = await R.act(ADMIN.token, { type: "pipeline.remind", id, day: "2027-01-11", text: "Made up" });
  check("...another admin's tap on something only the new Pipeline has is refused, and nothing is saved", no.status >= 400 && !(await stored(id, ADMIN.id)).remind, no);
  const no2 = await R.act(OWNER.token, { type: "pipeline.remind", id: "pd_s1", day: "2027-01-11", text: "Made up" }, { cookie: "rn_as_member=1" });
  check("...and so is the owner's as a member", no2.status >= 400 && !(await stored("pd_s1")).remind, no2);
  is("...Money takes nothing from anyone else", [(await R.money(MEMBER.token, { op: "setGoal", amount: "20,000" })).status, (await R.money(ADMIN.token, { op: "setGoal", amount: "20,000" })).status, (await R.money(OWNER.token, { op: "setGoal", amount: "20,000" }, { cookie: "rn_as_member=1" })).status], [404, 404, 404]);
  check("...and has no record of anyone", !(await T.loadState()).money?.[MEMBER.id] && !(await T.loadState()).money?.[ADMIN.id]);
  process.env.RN_MONEY_SOW = "1";
  check("...reading agreements stays off, for the owner too", asOwner(OWNER.id, () => !moneySowOn()));
  delete process.env.RN_MONEY_SOW;
  set({ RN_ADMIN_EMAILS: "pipe-passed@example.com, pipe-day@example.com" });
  is("the owner is the first address in RN_ADMIN_EMAILS: with another one first, it is them", [parts((await R.pipe(ADMIN.token)).body), parts((await R.pipe(OWNER.token)).body)], [[true, true, true], [false, false, false]]);
  set({ RN_ADMIN_EMAILS: "" });
  is("...and with none set, nobody", parts((await R.pipe(OWNER.token)).body), [false, false, false]);
  set({ RN_ADMIN_EMAILS: ADMINS });
  for (const bad of ["yes", "Owner", "true", "owner ", "0"]) {
    all3(bad);
    is(`"${bad}" is off`, await three(OWNER.token), none);
  }
  {
    // The older policy, for members who joined before: it names Money once members have it, so never while Money is the owner's.
    (globalThis as { React?: unknown }).React = React;
    const { PrivacyView } = await import("../app/privacy/Privacy");
    const named = (v: string | null) => (all3(v), /Money, on Your pipeline/.test(renderToStaticMarkup(createElement(PrivacyView, { support: null, next: false }))));
    is("the 1.7 policy names Money with the switches at 1, and not off or for the owner", [named("1"), named(null), named("owner")], [true, false, false]);
  }
  // The day Pipeline is everyone's and Money still the owner's.
  set({ RN_PIPE2: "1", RN_BI: "1", RN_MONEY: "owner" });
  is("Pipeline on for everyone and Money for the owner: the owner has both", await three(OWNER.token), [true, true, true, 200, 200]);
  is("...a member and another admin have Pipeline and no Money", [await three(MEMBER.token), await three(ADMIN.token)], [[true, false, true, 404, 404], [true, false, true, 404, 404]]);
  is("...and the owner as a member sees what a member sees", (await three(OWNER.token, { cookie: "rn_as_member=1" })), [true, false, true, 404, 404]);
  set({ RN_PIPE2: "owner", RN_BI: "1", RN_MONEY: "1" });
  is("Pipeline for the owner alone holds the other two back from everyone else", [await three(OWNER.token), await three(MEMBER.token)], [[true, true, true, 200, 200], none]);
  all3("1");
  is("on: everyone", await three(MEMBER.token), [true, true, true, 200, 200]);
  // Where the owner's rules may start: these files and no other. A new one is a decision, not an accident.
  const files = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  is("the owner's rules start in these places only", [...files("app"), ...files("lib")].filter((f) => f !== "lib/ownerFirst.ts" && /\b(asOwner|ownerPage|ownerRules|byTheirRules)\(/.test(readFileSync(path.join(ROOT, f), "utf8"))).sort(), ["app/api/integrations/google/callback/route.ts", "app/api/integrations/google/drive/page/route.ts", "app/api/integrations/google/drive/route.ts", "app/api/integrations/google/drive/script/route.ts", "app/api/integrations/google/drive/start/route.ts", "app/api/money/aim/route.ts", "app/api/money/build/route.ts", "app/api/money/route.ts", "app/api/table/own/route.ts", "app/api/table/route.ts", "lib/gdrive/who.ts", "lib/moneyAimStore.ts", "lib/moneyBuild.ts", "lib/moneyStore.ts", "lib/pipelineActions.ts", "lib/radar/index.ts", "lib/send/index.ts", "lib/table.ts", "lib/workflows/graphRun.ts", "lib/workflows/steps.ts"]);

  /* ---------- 3 ---------- */
  say("\nAt the same moment");
  all3("owner");
  {
    const saw: string[] = [];
    const note = (who: string) => T.tableInternals.mutate(() => void saw.push(`${who} ${P.pipe2On()} ${P.moneyOn()} ${P.biOn()}`));
    const jobs: Promise<unknown>[] = [];
    // Whoever comes first starts the one writer, which then does everyone's.
    for (let n = 0; n < 20; n++) jobs.push(n % 2 ? note("other") : asOwner(OWNER.id, () => note("owner")));
    for (let n = 0; n < 20; n++) jobs.push(n % 2 ? asOwner(OWNER.id, () => note("owner")) : note("other"));
    await Promise.all(jobs);
    check("40 changes queued together: the owner's by the new rules, everyone else's by today's", saw.length >= 40 && saw.every((x) => x === "owner true true true" || x === "other false false false"), saw);
    check("work for everyone that the owner's request starts is done as for everyone", asOwner(OWNER.id, () => P.pipe2On() && everyones(() => !P.pipe2On()) && P.pipe2On()) && !P.pipe2On());
    const mixed = await Promise.all(Array.from({ length: 40 }, (_, n) => R.pipe([OWNER, ADMIN, MEMBER, OWNER][n % 4].token, n % 4 === 3 ? { cookie: "rn_as_member=1" } : {}).then((r) => [n % 4, ...parts(r.body)])));
    check("40 pages opened together, the owner's as a member among them: each their own", mixed.every(([w, ...p]) => p.every((x) => x === (w === 0))), mixed);
    const taps = await Promise.all([R.act(OWNER.token, { type: "pipeline.remind", id: "pd_s1", day: "2027-01-12", text: "Ask about the budget" }), R.act(ADMIN.token, { type: "pipeline.remind", id: "pp_m1", day: "2027-01-12", text: "Made up" }), R.act(OWNER.token, { type: "pipeline.note", id: "pd_s1", text: "They like the plan." })]);
    check("two taps of the owner's and one of another admin's together: the owner's are saved, the other is refused", taps[0].status === 200 && taps[1].status >= 400 && taps[2].status === 200 && (await stored("pd_s1")).remind?.text === "Ask about the budget" && !(await stored("pp_m1", ADMIN.id)).remind, taps.map((t) => [t.status, t.body?.error]));
  }

  /* ---------- a proposal sent and signed outside the Pipeline page ---------- */
  say("\nA proposal of the owner's, sent and signed outside the Pipeline page");
  {
    const { pipelineEvent } = await import("../lib/proposals/pipelineHook");
    const row = (id: string, cadence: string, amount: number) => ({ id, label: id, amount, cadence, optional: false, by: "member" });
    const monthly = { termMonths: 6, rows: [row("retainer", "monthly", 9000)] };
    const once = { termMonths: null, rows: [row("audit", "one-time", 15000)] };
    const at = (n: number) => new RealDate(MON - n * 60_000).toISOString();
    /** What each member's deal has once a proposal of theirs was sent, then signed, by a request that is nobody's own page. */
    const NONE = { value: undefined, once: undefined, months: undefined, start: undefined, stage: "sent" };
    const run = async (who: string, co: string, money: unknown, typed: Any = {}) => {
      const say2: Any[] = [];
      for (const [kind, n] of [["proposal_sent", 30], ["signed", 10]] as const)
        await T.tableInternals.mutate((s: Any) => {
          const id = `prop-${who}-${co}`;
          s.proposals = [...(s.proposals ?? []).filter((p: Any) => p.id !== id), { id, memberId: who, companyId: co, p3: { money }, sends: [{ sentAt: at(30), ...(kind === "signed" ? { signed: { at: at(10) } } : {}) }], signer: { name: "Priya Raman", email: "priya@example.com" }, updatedAt: at(n) }];
          if (kind === "proposal_sent") Object.assign(s.pipeline[who].entries.find((e: Any) => e.companyId === co) ?? {}, NONE, typed);
          pipelineEvent(s, who, co, kind, at(n));
          const e = s.pipeline[who].entries.filter((x: Any) => x.companyId === co).at(-1);
          say2.push([e.stage, e.value?.amount ?? null, e.once ?? null, e.months ?? null]);
        });
      // As it was: these deals are other parts' too.
      return say2;
    };
    const before = structuredClone((await T.loadState()) as Any);
    const [a, b, c] = [CO.juniper[0], CO.norwood[0], CO.kestrel[0]];
    is("one paid monthly: the deal has its price and how long it runs, from the day it is sent", await run(OWNER.id, a, monthly), [["proposal", 9000, null, 6], ["won", 9000, null, 6]]);
    is("one paid once: the deal has that fee", await run(OWNER.id, b, once), [["proposal", null, 15000, null], ["won", null, 15000, null]]);
    is("a price the owner typed is never replaced", (await run(OWNER.id, c, monthly, { value: { amount: 4000, per: "month" } }))[0], ["proposal", 4000, null, null]);
    is("a test member's of the owner's: as the owner's", [await run(TEST.id, a, monthly), await run(TEST.id, b, once)], [[["proposal", 9000, null, 6], ["won", 9000, null, 6]], [["proposal", null, 15000, null], ["won", null, 15000, null]]]);
    is("...and another admin's test member's does as today", await run(TESTA.id, a, monthly), [["proposal", 9000, null, null], ["won", 9000, null, null]]);
    is("another admin's proposal does as today: its price alone", await run(ADMIN.id, a, monthly), [["proposal", 9000, null, null], ["won", 9000, null, null]]);
    is("...and a fee paid once stays off a member's deal", (await run(MEMBER.id, a, once)).map((x) => x.slice(2)), [[null, null], [null, null]]);
    await asOwner(OWNER.id, async () => is("...even when the owner's own request is what moves it", await run(MEMBER.id, b, monthly), [["proposal", 9000, null, null], ["won", 9000, null, null]]));
    all3("1");
    is("on for everyone, a member's has both", (await run(MEMBER.id, c, monthly))[0], ["proposal", 9000, null, 6]);
    all3("owner");
    await T.tableInternals.mutate((s: Any) => {
      for (const m of [OWNER, ADMIN, MEMBER, TEST, TESTA]) s.pipeline[m.id] = structuredClone(before.pipeline[m.id]);
      if (before.proposals) s.proposals = structuredClone(before.proposals);
      else delete s.proposals;
    });
  }

  /* ---------- what the clock does ---------- */
  say("\nBy the clock, with no page behind it");
  {
    const before = structuredClone((await T.loadState()) as Any);
    const back = () => T.tableInternals.mutate((s: Any) => void [OWNER, ADMIN, TEST, TESTA].forEach((m) => (s.pipeline[m.id] = structuredClone(before.pipeline[m.id]))));
    const { moneyTick } = await import("../lib/moneyStore");
    // A copy for Undo, long past its ten minutes, as a tap on the new Pipeline keeps it.
    const old = { at: new RealDate(clock - 3 * 3_600_000).toISOString(), prev: "{}" };
    await T.tableInternals.mutate((s: Any) => void [OWNER, ADMIN, TEST, TESTA].forEach((m) => (s.pipeline[m.id].entries.find((e: Any) => /_m1$/.test(e.id)).markUndo = { ...old })));
    await moneyTick(clock + 3 * 3_600_000);
    is("an Undo past its minutes is deleted for the owner; another admin's waits for the daily look, as today", [!!(await stored("pd_m1")).markUndo, !!(await stored("pp_m1", ADMIN.id)).markUndo], [false, true]);
    is("...the same for each one's test member", [!!(await stored("pt_m1", TEST.id)).markUndo, !!(await stored("pa_m1", TESTA.id)).markUndo], [false, true]);
    await back();
    // A workflow's step adds a company they closed: on the new Pipeline that deal wakes up as a target of its own.
    const { stepPipe } = await import("../lib/workflows/steps");
    const add = async (m: { id: string; token: string }) => {
      await stepPipe((await T.memberForToken(m.token))!, T.tableInternals.pubId(CO.mill[0]));
      return (await T.loadState()).pipeline![m.id].entries.filter((e) => e.companyId === CO.mill[0]).map((e) => e.stage).sort();
    };
    const mine = await add(OWNER);
    await back();
    const as1 = await (async () => (all3("1"), add(OWNER)))();
    await back();
    all3("owner");
    is("a workflow's step adds a deal as the owner's own page would", mine, as1);
    {
      const { ownerRules } = await import("../lib/ownerFirst");
      const by = async (m: { token: string }) => ownerRules((await T.memberForToken(m.token))!, async () => P.pipe2On() && P.moneyOn());
      is("work done for a member (a workflow, a note at its time, their calendar): the owner's and their test member's by the new rules, nobody else's", await Promise.all([OWNER, TEST, TESTA, ADMIN, MEMBER].map(by)), [true, true, false, false, false]);
      is("...even when the owner's request starts it", await asOwner(OWNER.id, () => by(TESTA)), false);
    }
    check("a won deal of the owner's is not moved back by a workflow, and the step asks by the owner's rules", /const moved = await ownerRules\(m, async \(\) => \{\s+if \(pipe2On\(\) && e\.stage === "won"/.test(readFileSync(path.join(ROOT, "lib/workflows/graphRun.ts"), "utf8")));
    check("a note that goes at its time counts on the deal by the member's own rules", /ownerRules\(me, \(\) => perform\(token, a\)\)/.test(readFileSync(path.join(ROOT, "lib/send/index.ts"), "utf8")));
  }

  /* ---------- 4 ---------- */
  say("\nOwner, off, owner again");
  {
    const ok = async (a: Record<string, unknown>) => {
      const r = await R.act(OWNER.token, a);
      if (r.status !== 200) check(`${a.type} is taken`, false, r);
      clock += 1000;
      return r;
    };
    await ok({ type: "pipeline.meet", id: "pd_m1", day: "2027-01-07", time: "14:00" });
    await ok({ type: "pipeline.person", id: "pd_m1", name: "Tom Ashby", role: "CEO" });
    await ok({ type: "pipeline.note", id: "pd_m1", text: "Wants two days a week." });
    await ok({ type: "pipeline.move", id: "pd_s1", stage: "proposal", from: "sent" });
    await ok({ type: "pipeline.terms", id: "pd_s1", amount: 7000, per: "month", start: "2027-02", months: 6 });
    const m = async (body: unknown) => {
      const r = await R.money(OWNER.token, body);
      if (!r.body?.ok) check(`Money took ${JSON.stringify(body)}`, false, r);
      clock += 1000;
    };
    await m({ op: "addClient", name: "Coppervale Health", term: { amount: "$6,000", start: "2026-10", until: "2027-06-30", notice: 30 } });
    await m({ op: "setGoal", amount: "$20,000" });
    clock += 20 * 60_000; // the few minutes an Undo lasts are over
    const page = async () => {
      const [p, mo] = [(await R.pipe(OWNER.token)).body, (await R.money(OWNER.token)).body];
      return { p, mo };
    };
    const before = await page();
    const file = async () => ((s) => JSON.stringify([s.pipeline![OWNER.id], s.money?.[OWNER.id]]))(await T.loadState());
    const filed = await file();
    check("the owner's work is there: a call with its time, a second person, a note, a start month, a client and a goal", ((k, h) => k.meet?.time === "14:00" && k.people?.length === 1 && k.notes.length === 1 && h.stage === "proposal" && h.start === "2027-02" && h.months === 6)(await stored("pd_m1"), await stored("pd_s1")) && before.mo.clients?.length === 1 && !!before.mo.goal?.cents, [await stored("pd_m1"), await stored("pd_s1")]);
    all3(null);
    const old = (await R.pipe(OWNER.token)).body;
    const pick = (v: Any) => v.entries.map((e: Any) => [e.id, e.stage, e.due, e.value, e.to?.name, e.notes.map((n: Any) => n.text), e.dates]).sort();
    is("off: today's Pipeline has the same deals, stages, days, prices, people and notes", pick(old), pick(before.p));
    check("off: and nothing it does not know", !JSON.stringify(old).includes("Tom Ashby") && !("pipe2" in old) && !old.entries.some((e: Any) => "meet" in e || "remind" in e || "start" in e), old.entries[0]);
    is("off: Money is gone from the owner too", (await R.money(OWNER.token)).status, 404);
    check("off: reading today's pages changed nothing on file", (await file()) === filed);
    all3("owner");
    const after = await page();
    is("owner again: Pipeline and Money are as they were, to the letter", [after.p, after.mo], [before.p, before.mo]);
    // A day of work on today's pages in between.
    all3(null);
    await ok({ type: "pipeline.note", id: "pd_m1", text: "Called from the road." });
    await ok({ type: "pipeline.move", id: "pd_t1", stage: "sent", from: "reach" });
    await ok({ type: "pipeline.move", id: "pd_s1", stage: "won", from: "proposal" });
    all3("owner");
    const [k, h, t] = [await stored("pd_m1"), await stored("pd_s1"), await stored("pd_t1")];
    check("work done on today's pages in between is there, with what the new ones had", k.meet?.time === "14:00" && k.people?.length === 1 && k.notes.length === 2 && h.stage === "won" && h.start === "2027-02" && t.stage === "sent", [k, h, t]);
    const mo = (await page()).mo;
    check("a deal won on today's pages reaches Money", mo.clients.some((c: Any) => c.face.name === "Harborline Data") || mo.suggestions?.some((s: Any) => s.face?.name === "Harborline Data"), mo.clients?.map((c: Any) => c.face.name));
    // Two records of one company become one: a second agreement of the owner's is theirs to keep, though Money is not on for everyone.
    check("for work on everyone's records, Money counts as on for who keeps a Money book, and for nobody else", P.moneyKept(true) && !P.moneyKept(false));
    all3(null);
    check("...and off is off", !P.moneyKept(true));
    all3("owner");
  }

  /* ---------- 5 ---------- */
  say("\nA made-up Google Calendar");
  {
    clock = MON + 60 * 60_000;
    const { seal } = await import("../lib/google/crypto");
    const { syncMember } = await import("../lib/google");
    const { stepCard, factsOf } = await import("../lib/dealNext");
    const { openRows } = await import("../lib/pipeBi");
    const { localDay, localMinutes } = await import("../lib/localDay");
    const link = () => ({ token: seal(REFRESH), email: "pipe-day@example.com", scopes: ["https://www.googleapis.com/auth/calendar.events.readonly", "https://www.googleapis.com/auth/calendar.calendarlist.readonly"], connectedAt: new Date(clock - 5 * 86_400_000).toISOString(), status: "ok" });
    await T.tableInternals.mutate((s) => void (s.network = { [OWNER.id]: { google: link() }, [ADMIN.id]: { google: { ...link(), email: "pipe-passed@example.com" } } } as never));
    /** "Read again now" (Settings), then Pipeline: what the deal's card says. The read itself is a job, with no page behind it. */
    const read = async (who = OWNER) => {
      clock += 60_000;
      const r = await syncMember(who.id);
      if (!r.ok) check("the made-up calendar was read", false, r);
      await new Promise((r2) => setTimeout(r2, 60));
    };
    /** Its row in the list of open deals, and the card beside it: what the owner reads. */
    const screen = async (id: string, zone = NY) => {
      const v = (await R.pipe(OWNER.token, {}, `&tz=${encodeURIComponent(zone)}`)).body;
      const w = openRows(v.entries, { today: localDay(clock, zone), min: localMinutes(clock, zone), day: (iso) => localDay(Date.parse(iso), zone), money: true }).rows.find((x) => x.rec.id === id)!;
      return [w.stage, w.act, w.line, w.card.title];
    };
    const deal = async (deal: string, zone = NY) => {
      const v = (await R.pipe(OWNER.token, {}, `&tz=${encodeURIComponent(zone)}`)).body;
      const e = v.entries.find((x: Any) => x.id === deal);
      const today = localDay(clock, zone);
      return { stage: e.stage, due: e.due, booked: e.booked ?? null, card: stepCard(factsOf(e, { today, min: localMinutes(clock, zone) }), e.name).title };
    };
    const count = async () => (await R.pipe(OWNER.token)).body.entries.length;
    const n = await count();
    events.push(call("a", "2027-01-08T14:00:00-05:00", `priya@${site(CO.juniper[1])}`), call("b", "2027-01-06T11:00:00-05:00", "sam@nobody-here.example"), call("c", "2027-01-06T12:00:00-05:00", "friend@gmail.com"));
    const had = JSON.stringify((await T.loadState()).pipeline![OWNER.id].entries.filter((e) => e.id !== "pd_juniper"));
    await read();
    is("a call booked for Friday with a company at Sent: Meeting, its day is the deal's day, and the card says when", await deal("pd_juniper"), { stage: "meeting", due: "2027-01-08", booked: "2027-01-08", card: "Call with Priya at Juniper Field, Friday." });
    is("...the list and the card beside it", await screen("pd_juniper"), ["Meeting", "Call with Priya", "Call Fri", "Call with Priya, Friday."]);
    check("calls with a company that is in no deal, and with a friend: no new deal, no other deal changed", (await count()) === n && JSON.stringify((await T.loadState()).pipeline![OWNER.id].entries.filter((e) => e.id !== "pd_juniper")) === had);
    events[0] = call("a", "2027-01-11T10:00:00-05:00", `priya@${site(CO.juniper[1])}`);
    await read();
    is("moved to next Monday: the card moves with it", await deal("pd_juniper"), { stage: "meeting", due: "2027-01-11", booked: "2027-01-11", card: "Call with Priya at Juniper Field, Jan 11." });
    is("...on the screen", await screen("pd_juniper"), ["Meeting", "Call with Priya", "Call Jan 11", "Call with Priya, Jan 11."]);
    events[0] = call("a", "2027-01-05T10:00:00-05:00", `priya@${site(CO.juniper[1])}`);
    await read();
    is("moved to tomorrow, earlier than before", await deal("pd_juniper"), { stage: "meeting", due: "2027-01-05", booked: "2027-01-05", card: "Call with Priya at Juniper Field, tomorrow." });
    events[0] = call("a", "2027-01-05T10:00:00-05:00", `priya@${site(CO.juniper[1])}`, "cancelled");
    await read();
    const off = await deal("pd_juniper");
    check("cancelled: no call is spoken of, and the deal stays at Meeting with a next step", off.booked === null && off.stage === "meeting" && !/Call/.test(off.card), off);
    events.splice(0);
    await read();
    is("...the same when Google leaves it out altogether", await deal("pd_juniper"), off);
    is("...on the screen", await screen("pd_juniper"), ["Meeting", "Draft follow-up", "Tomorrow", "Follow up with Priya tomorrow."]);
    {
      const { planShow, setPlanShow } = await import("../lib/soon");
      const was = { ...planShow() };
      setPlanShow({ ...was, soon: [] });
      is("...and once Proposals is open to members, a proposal is what comes after a meeting", await screen("pd_juniper"), ["Meeting", "Draft a note", "Tomorrow", "Send Priya a proposal tomorrow."]);
      setPlanShow(was);
    }
    // Away: the calendar is New York's, the computer is in Tokyo.
    events.push(call("d", "2027-01-05T16:30:00-05:00", `priya@${site(CO.norwood[1])}`));
    await read();
    const home = await deal("pd_norwood");
    is("a call at 4:30 PM tomorrow in New York, read at home", home, { stage: "meeting", due: "2027-01-05", booked: "2027-01-05", card: "Call with Priya at Norwood Dental, tomorrow." });
    clock = RealDate.UTC(2027, 0, 4, 22, 0); // 5 PM Monday in New York, 7 AM Tuesday in Tokyo
    is("the same call on a computer in Tokyo, where it is Tuesday already: the calendar's own day, so today", await deal("pd_norwood", "Asia/Tokyo"), { ...home, card: "Call with Priya at Norwood Dental, today." });
    is("...on the screen there", await screen("pd_norwood", "Asia/Tokyo"), ["Meeting", "Call with Priya", "Call today", "Call with Priya, today."]);
    is("...and back home it is tomorrow again", await deal("pd_norwood"), home);
    // The Google read is a job with no page of the owner's behind it, and another member's stays by today's rules.
    events.splice(0, 9, call("e", "2027-01-08T10:00:00-05:00", `priya@${site(CO.juniper[1])}`));
    await read(ADMIN);
    const [mine, theirs] = [await stored("pd_juniper"), await stored("pp_juniper", ADMIN.id)];
    check("the same read for another admin: today's rules, the follow-up day as ever", theirs.stage === "meeting" && theirs.due !== "2027-01-08" && mine.stage === "meeting", theirs);
    // Off, and on again: the call's day is still there.
    await read();
    const now = await deal("pd_juniper");
    all3(null);
    await read();
    const v = (await R.pipe(OWNER.token)).body.entries.find((e: Any) => e.id === "pd_juniper");
    is("off: today's Pipeline has the deal at Meeting on the call's day", [v.stage, v.due], ["meeting", "2027-01-08"]);
    all3("owner");
    is("owner again: the card is as it was", await deal("pd_juniper"), now);
  }

  /* ---------- 6 ---------- */
  if (process.env.OWNER_PAGES === "1") {
    say("\nThe screens");
    all3(null);
    globalThis.Date = RealDate;
    const { chromium, moneyApp } = await import("./moneyApp.mts");
    const { BI_DAY } = await import("./biWorld.mts");
    const { moneyToken } = await import("./moneyWorld.mts");
    const br = await chromium().launch();
    const app = await moneyApp(br, Number(process.env.OWNER_PORT || 4920), BI_DAY, ["bi", "goal", "golden"], { RN_PIPE2: "owner", RN_MONEY: "owner", RN_BI: "owner", RN_MONEY_SOW: "0", RN_ADMIN_EMAILS: "moneyui-bi@example.com,moneyui-goal@example.com" });
    try {
      const MONEY = '.u3-half[data-half="money"], .bi-halves button:text-is("Money"), .pn-tabs button[data-tab="money"], .pn-top button:text-is("Money")';
      const look = async (key: string, as = false) => {
        const ctx = await br.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
        await ctx.addCookies([{ name: "rn_table", value: moneyToken(key), url: app.base }, ...(as ? [{ name: "rn_as_member", value: "1", url: app.base }] : [])]);
        await ctx.route((u: URL) => !u.href.startsWith(app.base) && !/^(data|blob):/.test(u.href), (r: Any) => r.abort());
        const p = await ctx.newPage();
        await p.goto(`${app.base}/?p=pipeline`, { waitUntil: "domcontentloaded" });
        await p.waitForSelector(".bi-page, .w3-pl .pl-band, .w3-plpage", { timeout: 40_000 });
        await p.waitForTimeout(1500);
        const r = { bi: await p.locator(".bi-page").count(), today: await p.locator(".w3-pl .pl-band, .w3-plpage").count(), money: await p.locator(MONEY).count() };
        await ctx.close();
        return r;
      };
      const [o, a, m, as] = [await look("bi"), await look("goal"), await look("golden"), await look("bi", true)];
      check("the owner's page is the new one, with Money", o.bi > 0 && o.money > 0 && !o.today, o);
      check("another admin's, a member's and the owner's as a member are today's, with no Money", [a, m, as].every((x) => !x.bi && !x.money && x.today > 0), [a, m, as]);
      const p = await app.open("bi", 1280, { money: false });
      await p.locator(MONEY).locator("visible=true").first().click();
      await p.waitForSelector(".mo h1", { timeout: 20_000 });
      check("Money opens for the owner", (await p.locator(".mo h1").count()) === 1);
      const page = async (cookie: string, path = "/privacy?v=1.7") => (await (await fetch(app.base + path, { headers: { accept: "text/html", ...(cookie ? { cookie } : {}) } })).text()).replace(/<script[\s\S]*?<\/script>/gi, "");
      const seen = await Promise.all(["", ...["bi", "goal", "golden"].map((k) => `rn_table=${moneyToken(k)}`)].map((c) => page(c)));
      check("the public 1.7 policy doesn't name Money: signed out, the owner, another admin and a member", seen.every((x) => /Version 1\.7/.test(x.replace(/<[^>]*>/g, "")) && !/Money, on Your pipeline/.test(x)), seen.map((x) => [x.length, /Money, on/.test(x)]));
      is("nothing broke", app.errors, []);
    } finally {
      await app.stop();
      await br.close();
    }
  }
} catch (e) {
  check("the suite ran to its end", false, e instanceof Error ? e.stack : String(e));
} finally {
  google.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
}
say(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
