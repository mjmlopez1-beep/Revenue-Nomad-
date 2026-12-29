/**
 * The admin portal (owner, Dec 17, 2026, the approved mockups; lib/adminPortal.ts, lib/table.ts testAccountsOf,
 * app/api/admin/portal, app/api/admin/test-accounts, app/post/admin2):
 *  - the one test-account rule, each reason on its own: made as a test member, an address that can't receive mail, the
 *    owner's and the team's (admin) accounts, and marked by hand;
 *  - the owner's account is left out of every number: the portal's report and Pilot metrics' block are the same with
 *    and without everything the owner did;
 *  - marking leaves every number at once, unmarking brings it back, and neither changes what the product shows (the
 *    member index, Peers' test rule) for that account; an admin is never hidden from members' lists;
 *  - each number on a made-up state, worked out by hand;
 *  - admins only: 403 for a member, signed out and "See it as a member", on the report and on the mark;
 *  - no invented number: on an empty state every section says No data yet, Not tracked yet or 0, and nothing else;
 *  - the smooth gradient funnel draws, and draws nothing over an empty first step.
 * In process, on a made-up seed. Every person here is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-admin2-"));
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const BASE = "https://post.example.com";

const M = (id: string, name: string, email = `${id}@example.com`) => ({ id, name, email, title: "Fractional CMO", token: `tok-${id}` });
// The first member list: the owner (an admin), Ana (opened, two deals), Bo (never seen).
const seedMembers = [M("mem_owner", "Olive Owner", "owner-a2@example.com"), M("mem_ana", "Ana Ruiz"), M("mem_bo", "Bo Quiet")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(90 * DAY), members: seedMembers, companies: [], engagements: [], contacts: [] }));

const J = (id: string, name: string, at: string, extra: Record<string, unknown> = {}) => ({ id, name, email: `${id}@example.com`, title: "Fractional COO", token: `tok-${id}`, at, ...extra });
const JOIN = { j1: 3 * DAY, j2: 15 * DAY, j3: 20 * DAY, jmark: 5 * DAY, jtest: DAY, jnomail: 2 * DAY, jteam: 4 * DAY };
const joined = [
  J("mem_j1", "Jo One", ago(JOIN.j1)),
  J("mem_j2", "Kit Two", ago(JOIN.j2)),
  J("mem_j3", "Lou Three", ago(JOIN.j3)),
  J("mem_jmark", "Max Mark", ago(JOIN.jmark)),
  J("mem_jtest", "Pat Probe", ago(JOIN.jtest), { test: { plan: "free", by: "mem_owner" } }),
  { ...J("mem_jnomail", "Ned Mail", ago(JOIN.jnomail)), email: "ned@mail.invalid" },
  { ...J("mem_jteam", "Tam Team", ago(JOIN.jteam)), email: "team-a2@example.com" },
];
const entry = (id: string, created: number, dates: Record<string, number> = {}) => ({
  id,
  companyId: `co_${id}`,
  stage: dates.replied !== undefined ? "replied" : dates.sent !== undefined ? "sent" : "reach",
  channel: "email",
  to: {},
  source: "you",
  dates: Object.fromEntries([["reach", ago(created)], ...Object.entries(dates).map(([k, v]) => [k, ago(v)])]),
  via: {},
  due: null,
  follow: 0,
  lastOut: ago(created),
  seen: {},
  notes: [],
  log: [],
  createdAt: ago(created),
  updatedAt: ago(created),
});
const pipe = (...entries: unknown[]) => ({ entries, intros: [] });
const busy = (id: string) => ({ entries: [entry(`${id}-d`, DAY, { sent: DAY, replied: DAY, meeting: DAY })], intros: [{ id: `${id}-i`, companyId: null, introducer: { name: "X" }, status: "made", askedAt: ago(DAY) }] });
const invite = (id: string, by: string, joinedId?: string) => ({ id, by, to: `h-${id}`, src: "one", at: ago(2 * DAY), path: "/", ...(joinedId ? { joined: joinedId, joinedAt: ago(DAY) } : {}) });
const state = {
  companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {},
  members: joined,
  profiles: { mem_ana: { onboarded: true }, mem_j1: { onboarded: true }, mem_owner: { onboarded: true } },
  seen: {
    mem_owner: ago(HOUR),
    mem_ana: ago(2 * DAY),
    mem_j1: ago(DAY),
    mem_j2: ago(7 * DAY + HOUR),
    mem_j3: ago(JOIN.j3),
    mem_jmark: ago(DAY),
    mem_jtest: ago(HOUR),
    mem_jnomail: ago(HOUR),
    mem_jteam: ago(HOUR),
  },
  firstOpen: {
    mem_owner: ago(30 * DAY),
    mem_ana: ago(10 * DAY),
    mem_j1: ago(JOIN.j1 - 5 * MIN),
    mem_j2: ago(JOIN.j2 - 20 * MIN),
    mem_jmark: ago(JOIN.jmark - 2 * MIN),
    mem_jtest: ago(JOIN.jtest - MIN),
    mem_jnomail: ago(JOIN.jnomail - MIN),
    mem_jteam: ago(JOIN.jteam - MIN),
  },
  pipeline: {
    mem_ana: pipe(entry("a1", 3 * DAY, { sent: 2 * DAY }), entry("a2", 40 * DAY, { sent: 40 * DAY })),
    mem_j1: pipe(entry("j1", 2 * DAY, { sent: 2 * DAY, replied: DAY })),
    mem_jmark: pipe(entry("jm", 5 * DAY)),
    mem_owner: busy("ow"),
    mem_jtest: busy("jt"),
    mem_jnomail: busy("jn"),
    mem_jteam: busy("tm"),
  },
  ledger: [
    { memberId: "mem_j2", delta: 1, reason: "fill", ref: "co_x.industry", at: ago(JOIN.j2 - 8 * DAY) },
    { memberId: "mem_j1", delta: -3, reason: "unlock", ref: "co_y.identity", at: ago(DAY) },
    { memberId: "mem_owner", delta: 1, reason: "fill", ref: "co_z.industry", at: ago(HOUR) },
    { memberId: "mem_owner", delta: -3, reason: "unlock", ref: "co_w.identity", at: ago(HOUR) },
    { memberId: "mem_owner", delta: -1, reason: "unlock", ref: "p_w.email", at: ago(HOUR) },
    { memberId: "mem_jteam", delta: 1, reason: "fill", ref: "co_v.industry", at: ago(HOUR) },
  ],
  signals: [
    { memberId: "mem_j2", name: "wall", where: "company", at: ago(JOIN.j2 - DAY) },
    { memberId: "mem_owner", name: "wall", where: "company", at: ago(HOUR) },
  ],
  grow: {
    // Their steps are not theirs to show on any day this runs (lib/policy/steps.ts).
    steps: { off: { mem_jmark: ago(DAY) } },
    cap: {}, pairs: [{ a: "mem_j1", b: "mem_jmark", at: ago(DAY), files: true }, { a: "mem_owner", b: "mem_j1", at: ago(DAY), files: true }], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {},
    invites: [invite("i1", "mem_j1", "mem_jmark"), invite("i2", "mem_j1"), invite("i3", "mem_jmark"), invite("i4", "mem_owner"), invite("i5", "mem_owner", "mem_j3")],
  },
  reportLog: [{ memberId: "mem_ana", ref: "co_x.industry", at: ago(DAY) }, { memberId: "mem_owner", ref: "co_x.hq", at: ago(DAY) }],
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_ADMIN_EMAILS: "owner-a2@example.com, team-a2@example.com",
  RN_PUBLIC_URL: BASE,
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_OWNSITES", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "RN_BILLING", "RN_PODS"]) delete process.env[k];
const sent: string[] = [];
globalThis.fetch = (async (url: unknown) => {
  sent.push(String(url));
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const t = await import("../lib/table");
  const P = await import("../lib/adminPortal");
  const L = await import("../lib/adminMembers");
  const links = await import("../lib/paths/links");
  const { NextRequest } = await import("next/server");
  const portalRoute = await import("../app/api/admin/portal/route");
  const markRoute = await import("../app/api/admin/test-accounts/route");
  const T = t.tableInternals;
  const pub = T.pubId;
  const OWNER = "tok-mem_owner";
  const TEAM = "tok-mem_jteam";
  const cookie = (o: { token?: string; asMember?: boolean }) => [o.token ? `rn_table=${o.token}` : "", o.asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; ");
  const getPortal = async (o: { token?: string; asMember?: boolean; q?: string } = {}) => {
    const r = await portalRoute.GET(new NextRequest(`${BASE}/api/admin/portal${o.q ?? ""}`, { headers: { "x-forwarded-for": "203.0.113.8", cookie: cookie(o) } }));
    return { status: r.status, cache: r.headers.get("cache-control"), j: (await r.json()) as Obj };
  };
  const postMark = async (o: { token?: string; asMember?: boolean; body: unknown }) => {
    const r = await markRoute.POST(new NextRequest(`${BASE}/api/admin/test-accounts`, { method: "POST", headers: { "x-forwarded-for": "203.0.113.8", "content-type": "application/json", cookie: cookie(o) }, body: JSON.stringify(o.body) }));
    return { status: r.status, j: (await r.json()) as Obj };
  };

  /* ---------- 1. the rule ---------- */
  console.log("\n1. The test-account rule, each reason");
  const seed = await t.loadSeed();
  let s = await t.loadState();
  const tests = t.testAccountsOf(seed.members, s);
  check("made in Admin as a test member: created", same(tests.get("mem_jtest"), ["created"]), tests.get("mem_jtest"));
  check("an address that can't receive mail (.invalid): noMail", same(tests.get("mem_jnomail"), ["noMail"]), tests.get("mem_jnomail"));
  check("the owner (RN_ADMIN_EMAILS, a seed member): team", same(tests.get("mem_owner"), ["team"]), tests.get("mem_owner"));
  check("a team member who joined (an admin): team", same(tests.get("mem_jteam"), ["team"]));
  check("nobody else: four test accounts", tests.size === 4 && !tests.has("mem_jmark") && !tests.has("mem_ana") && !tests.has("mem_j1"), [...tests.keys()]);
  check("isAdmin agrees for the team reason", t.isAdmin(seed.members[0]) && !t.isAdmin(seed.members[1]));
  const noMailRules = await import("../lib/peersCore");
  check("the no-mail reason is lib/peersCore's looksLikeTestAccount (.invalid, .test, a test address)", [noMailRules.looksLikeTestAccount({ name: "Ana", email: "a@x.invalid" }), noMailRules.looksLikeTestAccount({ name: "Ana", email: "a@x.test" }), noMailRules.looksLikeTestAccount({ name: "Ana", email: "test@acme.com" }), !noMailRules.looksLikeTestAccount({ name: "Ana", email: "ana@acme.com" })].every(Boolean));

  /* ---------- 2. the numbers, by hand ---------- */
  console.log("\n2. Each number on a made-up state, worked out by hand");
  const r = P.portalReport(seed, s, t0);
  check("counted: Ana, Bo, Jo, Kit, Lou, Max (6); 2 on the first list; 4 test accounts", r.members.total === 6 && r.members.firstList === 2 && r.testCount === 4, { m: r.members, tc: r.testCount });
  check("site sign-ups: 2 in 7 days, 4 in 30 days, 4 all time", r.windows.d7.funnel.signups === 2 && r.windows.d30.funnel.signups === 4 && r.windows.all.funnel.signups === 4, r.windows);
  check("all time funnel: 4 signed up, 3 opened, 2 in pipeline", same(r.windows.all.funnel, { signups: 4, opened: 3, pipeline: 2 }), r.windows.all.funnel);
  check("7-day funnel: 2, 2, 2", same(r.windows.d7.funnel, { signups: 2, opened: 2, pipeline: 2 }), r.windows.d7.funnel);
  check("7 days: 3 deals, 2 sent, 1 reply, 0 meetings, 3 advancing", [r.windows.d7.deals, r.windows.d7.sent, r.windows.d7.replies, r.windows.d7.meetings, r.windows.d7.advancing].join() === "3,2,1,0,3", r.windows.d7);
  check("all time: Ana's 40-day-old deal too: 4 deals, 3 sent; 30 days: 3 deals", r.windows.all.deals === 4 && r.windows.all.sent === 3 && r.windows.d30.deals === 3, { all: r.windows.all, d30: r.windows.d30 });
  check("north star: 3 of 3 active members advanced a deal this week", r.northStar.advancing === 3 && r.northStar.active === 3 && !!r.northStar.since, r.northStar);
  check("the gap: 1 of 4 who opened never added one, and that 1 hit a wall", same(r.gap, { opened: 4, noPipeline: 1, walled: 1 }), r.gap);
  const steps = Object.fromEntries(r.activation.steps.map((x) => [x.key, x.n]));
  check("first actions over 5 signed-in members: 3 pipeline, 1 fact, 1 unlock, 1 invite step", r.activation.of === 5 && steps.pipeline === 3 && steps.fact === 1 && steps.unlock === 1, { of: r.activation.of, steps });
  check("minutes to the first open: 2, 5, 20: typical 5, slowest 20, 2 under 10", same(r.activation.firstOpen, { n: 3, median: 5, slowest: 20, under10: 2 }), r.activation.firstOpen);
  check("week two: 1 of 2 who joined 14+ days ago came back", same(r.retention.week2, { back: 1, of: 2 }), r.retention.week2);
  check("invites: 3 sent by counted members, 1 accepted, 1 invited back (the owner's 2 left out)", same(r.network.invites, { invited: 3, accepted: 1, invitedBack: 1 }), r.network.invites);
  check("top inviters: Jo (2 sent, 1 joined), then Max", r.network.inviters.map((x) => `${x.name}:${x.sent}:${x.joined}`).join() === "Jo One:2:1,Max Mark:1:0", r.network.inviters);
  // The invite list: every invitation, the owner's (a test account) too, marked; who was invited and whether they joined.
  const il = r.network.inviteLog;
  check("invite list: all 5 invitations, newest first", il.length === 5 && il.every((x, i) => !i || il[i - 1].at >= x.at), il.map((x) => x.at));
  check("invite list: names who sent each and to whom", il.every((x) => !!x.by && !!x.to && !!x.how && !!x.status), il);
  check("invite list: never shows an address hash (a sent invite whose address is gone reads as a person)", il.every((x) => !/\b[0-9a-f]{20,}\b/i.test(x.to)), il.map((x) => x.to));
  check("invite list: a row stacks who, how and the tags, so a phone never overlaps them", ((src) => src.includes("ap-inv-who") && src.includes("ap-inv-tags"))(readFileSync(path.join(process.cwd(), "app/post/admin2/Portal.tsx"), "utf8")));
  check("invite list: the owner's 2 are marked Test, the members' 3 are not", il.filter((x) => x.byTest).length === 2, il.map((x) => x.byTest));
  check("invite list: the one accepted names who they joined as", il.filter((x) => x.joined).length >= 1 && il.filter((x) => x.joined).every((x) => x.status === "Joined" && !!x.joinedId), il.filter((x) => x.joined));
  check("invite list: the portal draws it (data-invite-row, Show all past 8)", ((src) => src.includes("data-invite-row") && src.includes("slice(0, 8)"))(readFileSync(path.join(process.cwd(), "app/post/admin2/Portal.tsx"), "utf8")));
  check("fractionals connected: 1 pair (the owner's pair left out); intros: none from counted members", r.network.pairs === 1 && same(r.network.intros, { asked: 0, made: 0 }), r.network);
  check("credits: 1 company unlock, 0 contact unlocks, 1 wall (the owner's left out)", same(r.revenue.spend, { companyUnlocks: 1, contactUnlocks: 0, walls: 1 }), r.revenue.spend);
  check("billing off: no revenue figure, funnel 4 sign-ups, 0 trials", !r.revenue.billing && r.revenue.mrrCents === 0 && same(r.revenue.funnel, { members: 4, trial: 0, paid: 0 }), r.revenue);
  check("wrong or outdated reports, 30 days: 1 (the owner's left out)", r.data.reports30 === 1, r.data);
  const att = Object.fromEntries(r.attention.map((x) => [x.memberId, x.kind]));
  check("needs attention: Kit hit a wall, Lou never opened", att[pub("mem_j2")] === "wall" && att[pub("mem_j3")] === "nothingOpened" && !att[pub("mem_owner")], att);
  const weekSum = (k: "signups" | "advancing") => r.weeks.reduce((n, w) => n + w[k], 0);
  check("weeks: every site sign-up in one week", weekSum("signups") === 4, r.weeks.slice(-5));
  check("weeks: credits earned 1 and spent 3 in all (counted members only)", r.weeks.reduce((n, w) => n + w.earned, 0) === 1 && r.weeks.reduce((n, w) => n + w.spent, 0) === 3);
  check("test accounts listed with why, emails for the admin", r.testAccounts.rows.length === 4 && r.testAccounts.rows.every((x) => x.reasons.length && x.email), r.testAccounts.rows);
  check("test accounts' own funnel: 3 joined, 3 opened, 3 in pipeline", same(r.testAccounts.funnel, { signups: 3, opened: 3, pipeline: 3 }), r.testAccounts.funnel);

  /* ---------- 3. the owner's account in no number ---------- */
  console.log("\n3. The owner's account is left out of every number");
  const strip = (st: Obj, id: string) => {
    const x = JSON.parse(JSON.stringify(st)) as Obj;
    delete x.pipeline[id];
    delete x.seen[id];
    delete x.firstOpen[id];
    delete x.profiles[id];
    x.ledger = x.ledger.filter((l: Obj) => l.memberId !== id);
    x.signals = x.signals.filter((l: Obj) => l.memberId !== id);
    x.reportLog = x.reportLog.filter((l: Obj) => l.memberId !== id);
    x.grow.invites = x.grow.invites.filter((l: Obj) => l.by !== id);
    x.grow.pairs = x.grow.pairs.filter((l: Obj) => l.a !== id && l.b !== id);
    return x as typeof s;
  };
  const without = P.portalReport(seed, strip(s, "mem_owner"), t0);
  // Test accounts show in the invite list on purpose (marked Test), as in testAccounts: compare the members' rows only.
  const drop = (x: Obj) => ({ ...x, testAccounts: null, at: null, network: { ...x.network, inviteLog: x.network.inviteLog.filter((l: Obj) => !l.byTest) } });
  check("the portal's report: the same with and without everything the owner did", same(drop(r), drop(without)), { a: drop(r), b: drop(without) });
  const pick = async () => {
    const a = (await t.buildView(TEAM, { fresh: true })).admin!;
    return { members: a.members, credits: a.credits, activity: a.activity, walls: a.walls, funnel: (a as Obj).usageFunnel, beta: (a as Obj).beta };
  };
  const keep = JSON.parse(JSON.stringify(s)) as Obj;
  const withOwner = await pick();
  await T.mutate((d) => {
    const x = strip(d as never, "mem_owner") as Obj;
    for (const k of ["pipeline", "seen", "firstOpen", "profiles", "ledger", "signals", "reportLog", "grow"]) (d as Obj)[k] = x[k];
  });
  const noOwner = await pick();
  await T.mutate((d) => {
    for (const k of ["pipeline", "seen", "firstOpen", "profiles", "ledger", "signals", "reportLog", "grow"]) (d as Obj)[k] = JSON.parse(JSON.stringify(keep[k]));
  });
  check("Pilot metrics' block: the same with and without the owner's activity", same(withOwner, noOwner), { withOwner, noOwner });
  check("Pilot metrics' members: 6 in all, 4 site sign-ups (owner, team, no-mail and test left out)", withOwner.members.total === 6 && withOwner.members.joined === 4, withOwner.members);
  check("Pilot metrics: 1 fact added (Kit's), the owner's and the team's left out", withOwner.activity.adds === 1, withOwner.activity);
  s = await t.loadState();
  const list = L.membersListOf(seed.members, s, t0);
  check("the Members list leaves out the owner, the team, the no-mail and the test member", !list.rows.some((x) => [pub("mem_owner"), pub("mem_jteam"), pub("mem_jnomail"), pub("mem_jtest")].includes(x.id)) && list.rows.length === 6, list.rows.map((x) => x.name));

  /* ---------- 4. who can see and mark ---------- */
  console.log("\n4. Admins only");
  const logs: string[] = [];
  const log0 = console.log;
  console.log = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  const ok = await getPortal({ token: OWNER });
  const member = await getPortal({ token: "tok-mem_ana" });
  const out = await getPortal({});
  const asM = await getPortal({ token: OWNER, asMember: true });
  const detailM = await getPortal({ token: "tok-mem_ana", q: `?member=${pub("mem_j1")}` });
  const markM = await postMark({ token: "tok-mem_ana", body: { memberId: pub("mem_jmark"), mark: true } });
  const markOut = await postMark({ body: { memberId: pub("mem_jmark"), mark: true } });
  const markAs = await postMark({ token: OWNER, asMember: true, body: { memberId: pub("mem_jmark"), mark: true } });
  console.log = log0;
  check("an admin: 200, no-store, the report and the site's health", ok.status === 200 && ok.cache === "no-store" && !!ok.j.report && typeof ok.j.up === "boolean", { s: ok.status });
  check("a member: 403 with an error only", member.status === 403 && Object.keys(member.j).join() === "error", member);
  check("signed out: 403", out.status === 403 && Object.keys(out.j).join() === "error", out);
  check("an admin seeing it as a member: 403", asM.status === 403 && /as a member/.test(asM.j.error), asM);
  check("one member's page: 403 for a member", detailM.status === 403 && !JSON.stringify(detailM.j).includes("@"), detailM);
  check("mark: 403 for a member, signed out and as a member", markM.status === 403 && markOut.status === 403 && markAs.status === 403, [markM, markOut, markAs]);
  check("nothing logged", logs.length === 0, logs);
  const s1 = await t.loadState();
  check("a refused mark changed nothing", !s1.testMarks, s1.testMarks);

  /* ---------- 5. mark and unmark ---------- */
  console.log("\n5. Marking leaves every number, unmarking brings it back");
  // The product's one-time test-records cleanup (lib/testCleanup.ts) starts on its own at load and runs through actions
  // that wait their turn: finished first, so "before" and "after" differ by the mark alone.
  await (await import("../lib/testCleanup")).runTestCleanup();
  const before = P.portalReport(seed, await t.loadState(), t0);
  const idxBefore = T.memberIndex(seed, await t.loadState());
  const marked = await postMark({ token: OWNER, body: { memberId: pub("mem_jmark"), mark: true } });
  check("marked: 200, the member now not counted, reason marked", marked.status === 200 && marked.j.member.counted === false && same(marked.j.member.reasons, ["marked"]) && marked.j.member.marked === true, marked);
  const sM = await t.loadState();
  check("kept in the state with when and which admin", !!sM.testMarks?.mem_jmark?.at && sM.testMarks.mem_jmark.by === "mem_owner", sM.testMarks);
  const after = P.portalReport(seed, sM, t0);
  // (The product's one-time test-records cleanup, lib/testCleanupCore.ts, removed the made-in-Admin test member on the first change.)
  check("left out at once: one more test account, 5 counted, 3 site sign-ups, 3 deals all time", after.testCount === before.testCount + 1 && after.members.total === 5 && after.windows.all.funnel.signups === 3 && after.windows.all.deals === 3, { tc: after.testCount, m: after.members, f: after.windows.all });
  check("its invite counts went with it: 2 invited, 0 accepted", same(after.network.invites, { invited: 2, accepted: 0, invitedBack: 0 }), after.network.invites);
  const view1 = (await t.buildView(TEAM, { fresh: true })).admin!;
  check("Pilot metrics too: 3 site sign-ups", view1.members.joined === 3, view1.members);
  const idxM = T.memberIndex(seed, sM);
  check("the product is unchanged for it: still in the member index's lists", idxM.all.some((m) => m.id === "mem_jmark") && idxBefore.all.some((m) => m.id === "mem_jmark"));
  check("and Peers' test rule doesn't see it as a test account", !links.isTest(seed, sM, "mem_jmark"));
  check("admins are never hidden from members' lists", idxM.all.some((m) => m.id === "mem_owner") && idxM.all.some((m) => m.id === "mem_jteam"));
  const detail = await getPortal({ token: OWNER, q: `?member=${pub("mem_jmark")}` });
  check("its page: Counted no, marked, what it did (joined, a first open), and no deal of theirs (lib/adminPromise.ts)", detail.status === 200 && detail.j.member.counted === false && detail.j.member.marked && !detail.j.member.timeline.some((e: Obj) => /pipeline|outreach|reply|meeting|Won/.test(e.what)) && detail.j.member.timeline.some((e: Obj) => e.what === "Joined Merlin"), detail.j);
  const unmarked = await postMark({ token: OWNER, body: { memberId: pub("mem_jmark"), mark: false } });
  const sU = await t.loadState();
  check("unmarked: counted again, the mark deleted", unmarked.status === 200 && unmarked.j.member.counted === true && !sU.testMarks, { j: unmarked.j, m: sU.testMarks });
  const back = P.portalReport(seed, sU, t0);
  check("every number back as it was", same(drop(back), drop(before)), { back: drop(back).windows, before: drop(before).windows });
  const ownerMark = await postMark({ token: OWNER, body: { memberId: pub("mem_owner"), mark: false } });
  check("unmarking the owner can't count them: still a test account (team)", ownerMark.status === 200 && ownerMark.j.member.counted === false && same(ownerMark.j.member.reasons, ["team"]), ownerMark.j);
  const nobody = await postMark({ token: OWNER, body: { memberId: "nobody", mark: true } });
  check("an unknown member: 400, nothing kept", nobody.status === 400 && !(await t.loadState()).testMarks, nobody);

  /* ---------- 6. no invented number ---------- */
  console.log("\n6. No invented numbers, and empty states");
  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const UI = await import("../app/post/admin2/Portal");
  const F = await import("../app/post/admin2/Funnel");
  const emptyState = { ...JSON.parse(JSON.stringify(state)), members: [], pipeline: {}, seen: {}, firstOpen: {}, ledger: [], signals: [], reportLog: [], grow: { ...state.grow, invites: [], pairs: [] } } as typeof s;
  const empty = P.portalReport({ members: [] }, emptyState, t0);
  const a0 = {
    members: { total: 0, joined: 0, onboarded: 0, active7: 0, active30: 0 }, credits: { atZero: 0, low: 0, median: 0 }, activity: { adds: 0, unlocks: 0, adds7: 0, unlocks7: 0 },
    walls: { members: 0, hits: 0 }, pro: { interested: 0, views: 0, byWhere: {} }, topUnlocked: [], topAdded: [], scan: { lastRunAt: null, openNow: 0, opened7: 0, closed30: 0, sources: [] },
    digest: { enabled: false, lastSentAt: null, sent: 0, optedOut: 0 }, seats: { linkedMembers: 0, factsMissing: 0 }, benchmarks: { memberRates: 0, privateRates: 0, indexRates: 0 },
  } as never;
  const noop = () => {};
  const S = UI.PORTAL_SECTIONS;
  const el = React.createElement;
  const html = [
    el(S.Story, { r: empty, a: a0, up: true, go: noop, win: "all", setWin: noop }),
    el(S.Growth, { r: empty, a: a0, slots: {} }),
    el(S.Members, { r: empty, open: noop, focus: null, slots: {}, go: noop, view: "members", setView: noop }),
    el(S.Members, { r: empty, open: noop, focus: null, slots: {}, go: noop, view: "test", setView: noop }),
    el(S.DataQuality, { r: empty, a: a0, slots: {} }),
    el(S.SystemHealth, { a: a0, up: true }),
    el(S.Tools, { slots: {} }),
  ].map((x) => renderToStaticMarkup(x as never));
  const text = html.join("\n").replace(/<svg[\s\S]*?<\/svg>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  // Fixed words that hold a digit (a window, a goal, a step, the habit bands); every other figure must be 0 on an empty state.
  const FIXED = /7 days|30 days|4 weeks|12 weeks|8 weeks|All time|Week 0|Wk [1-4]|10 minutes|8 in 10|7 to 14 days|14 days|0 credits|1 to 2 days|3 to 4 days|5\+ days|Last 5 minutes|last 5 minutes|10 days|Last 7 days|week one|1 credit|1 to 3|20 members/g;
  // The journey's step numbers, 1 to 7, each right before its step's name.
  const stepNames = empty.activation.steps.map((x) => x.label);
  const unstepped = stepNames.reduce((x, l, i) => x.replace(`${i + 1} ${l}`, l), text);
  check("the seven steps are numbered in the journey's order", stepNames.every((l, i) => text.includes(`${i + 1} ${l}`)));
  const left = [...unstepped.replace(FIXED, " ").matchAll(/\$?\d[\d,.]*%?/g)].map((m) => m[0]).filter((x) => !/^\$?0%?$/.test(x));
  check("an empty state shows no figure but 0", left.length === 0, { left, text: text.slice(0, 600) });
  check("every funnel over an empty first step says No data yet, with no shape", (text.match(/No data yet/g) ?? []).length >= 3 && !html.join("").includes("data-funnel-svg"), (text.match(/No data yet/g) ?? []).length);
  const nm = html.join("").match(/data-not-measured="/g) ?? [];
  check("what has no source sits in one closed Not measured yet list per tab, never a card", nm.length >= 7 && (html.join("").match(/data-ap-card="not-measured"/g) ?? []).length === 2 && !html.join("").includes('data-ap-card="not-tracked"') && ["Where people stop", "Release markers", "Reach together", "Slow pages", "Ultra interest"].every((x) => text.includes(x)), nm.length);
  check("empty states say so plainly", ["No invitations sent yet", "Billing is not live yet.", "No member has reached week two yet", "No new member has opened a company yet", "No test accounts yet.", "Nobody has opened a company yet"].every((x) => text.includes(x)), text.slice(0, 1200));
  check("no vacuous win: nobody opened a company, so the headline never says every member who opened one added one", !text.includes("Every member who opened a company added one"));
  check("Site signups is Joined on their own, with the first list beside it", text.includes("Joined on their own") && !/Site signups/.test(text) && /on the first list/.test(text));
  check("every card that explains a count does it behind How this works", (html.join("").match(/class="how-this-b"/g) ?? []).length >= 6);
  // Every number has one home: the six tabs drawn on the hand-made report, every card once, and the numbers that used to
  // show in two or three places (credits earned and spent, the waitlists, the invite loop) in exactly one.
  const full = [
    el(S.Story, { r, a: a0, up: true, go: noop, win: "all", setWin: noop }),
    el(S.Growth, { r, a: a0, slots: {} }),
    el(S.Members, { r, open: noop, focus: null, slots: {}, go: noop, view: "members", setView: noop }),
    el(S.DataQuality, { r, a: a0, slots: {} }),
    el(S.SystemHealth, { a: a0, up: true }),
    el(S.Tools, { slots: {} }),
  ]
    .map((x) => renderToStaticMarkup(x as never))
    .join("\n");
  const cards = [...full.matchAll(/data-ap-card="([^"]+)"/g)].map((m) => m[1]);
  const dup = cards.filter((x, i) => cards.indexOf(x) !== i && x !== "not-measured");
  check("every card is on one tab, once", dup.length === 0, dup);
  const once = (re: RegExp) => (full.match(re) ?? []).length === 1;
  check("credits earned and spent, the Pro and beta waitlists and the invite loop: one home each", once(/>Credits earned and spent</g) && once(/>Pro waitlist</g) && once(/>Beta waitlist</g) && once(/invitations? (was|were) accepted/g) && once(/data-ap-card="spend"/g), { credits: (full.match(/>Credits earned and spent</g) ?? []).length });
  check("with members who opened a company: the gap says how many never added one, once, with who hit a wall", once(/1 of 4 who opened a company never added one/g) && full.includes("1 of them hit 0 credits at an unlock."));
  const mock = src("app/post/admin2/Portal.tsx");
  check("none of the mockups' example figures is in the portal's code", !/\b(278|284|1,000|Avery|Morgan|Jordan|Riley|\$59)\b/.test(mock));

  /* ---------- 7. the funnel ---------- */
  console.log("\n7. The smooth gradient funnel");
  const fhtml = renderToStaticMarkup(el(F.Funnel, { label: "From signup to pipeline", steps: [{ label: "Site signups", n: 6 }, { label: "Opened a company", n: 4 }, { label: "Added to pipeline", n: 1 }], foot: "25% of openers" }) as never);
  check("draws an svg with a gradient, the path and two step marks", /<svg[^>]*role="img"/.test(fhtml) && /<linearGradient/.test(fhtml) && /<path d="M0 8 H40 C85 8 100 /.test(fhtml) && (fhtml.match(/<line /g) ?? []).length === 2, fhtml.slice(0, 600));
  check("each step's count and share", fhtml.includes(">6<") && fhtml.includes(">4<") && fhtml.includes("67%") && fhtml.includes("17%") && fhtml.includes("25% of openers"));
  check("the aria label says every step's number", /aria-label="From signup to pipeline: 6 site signups, 4 opened a company, 1 added to pipeline"/.test(fhtml));
  const fp = F.funnelPath([{ label: "a", n: 6 }, { label: "b", n: 4 }, { label: "c", n: 1 }]);
  const ys = [...fp.d.matchAll(/C\S+ (\S+) \S+ (\S+) \S+ (\S+)/g)].map((m) => Number(m[3]));
  check("the mockup's shape: 100% at 8, 67% near 40, 17% near 92", fp.d.startsWith("M0 8 ") && Math.abs(ys[0] - 42) < 3 && Math.abs(ys[1] - 93) < 3, { d: fp.d, ys });
  check("one Funnel component for Overview, Revenue, Network and the test accounts", (mock.match(/<Funnel\b/g) ?? []).length === 4);
  const zero = renderToStaticMarkup(el(F.Funnel, { label: "x", steps: [{ label: "a", n: 0 }, { label: "b", n: 0 }, { label: "c", n: 0 }] }) as never);
  check("a first step of 0: No data yet, no svg", zero.includes("No data yet") && !zero.includes("<svg"));

  /* ---------- 8. the shell and the old tools ---------- */
  console.log("\n8. The shell, and every earlier tool still there");
  const admin = src("app/post/Admin.tsx");
  check("six tabs: Story, Growth, Members, Data, Health, Tools", UI.SECTIONS.map((x) => x.label).join() === "Story,Growth,Members,Data,Health,Tools");
  check("every old tab key lands on its new tab (a remembered tab, an old link)", ["overview", "trends", "activation", "retention", "revenue", "network", "members", "data", "health", "tools"].map((k) => UI.sectionOf(k)).join() === "story,growth,growth,growth,growth,growth,members,data,health,tools" && UI.sectionOf("nope") === null && UI.sectionOf("growth") === "growth");
  check("the remembered tab is read through the old keys too", /sectionOf\(sessionStorage\.getItem\(TAB_KEY\)\)/.test(mock));
  check("no earlier block under the tabs: every number is in the grid", !/ap-legacy|Every count from before|More counts|legacySlots/.test(mock + admin));
  check("the test accounts chip opens Members, Test accounts", /data-test-chip/.test(mock) && /go\("members", undefined, true\)\} data-test-chip/.test(mock));
  for (const [what, re] of [
    ["Claim your seat and starter emails (their Send gate is in AdminStarter)", /<StarterEmails \/>/],
    ["test members", /<TestMembers \/>/],
    ["close an account", /<CloseAccounts \/>/],
    ["data accuracy", /<DataAccuracy \/>/],
    ["the jobs", /<AutoJobs refresh=\{refresh\} \/>/],
    ["the requests: pending seats, names, claims", /<PendingSeats [\s\S]*<PublicNames [\s\S]*<RoleClaims /],
    ["each data job's card", /<Scan [\s\S]*<AboutFill [\s\S]*<LeadersRead [\s\S]*<FundingFilings [\s\S]*<InvestorPortfolios /],
    ["who added the most, with Remove", /<RecentAdds rows=/],
    ["the members list, opening a member's page", /<MembersListCard onOpen=\{open\}/],
  ] as const)
    check(`still reachable: ${what}`, re.test(admin));
  check("one members list, not two", (admin.match(/<MembersListCard\b/g) ?? []).length === 1);
  check("still reachable: the backup (Tools)", /\/api\/table\?export=1/.test(mock));
  check("still reachable: closed accounts to restore (Close an account lists them with Restore)", /Restore/.test(src("app/post/AdminCloseAccount.tsx")));
  check("still reachable: retention signals, top of Growth", /function Growth[\s\S]{0,3000}<div className="ap-grid">\s*\{h\?\.retention \? (?:<Whole>)?<RetentionSignalsCard/.test(mock));
  check("each slot is placed in a tab", ["growth.network", "members.list", "members.adds", "data.accuracy", "data.requests", "data.jobs", "tools.starter", "tools.tests", "tools.close", "tools.jobs"].every((k) => mock.includes(`slots["${k}"]`) && admin.includes(`"${k}"`)));
  const starter = src("app/post/AdminStarter.tsx");
  const jobs = src("app/post/AdminJobs.tsx");
  check("Tools: starting a run asks in the page, saying what it spends, before anything starts", /data-starter-confirm/.test(starter) && /provider credits\. Nobody is emailed\./.test(starter) && !/onClick=\{\(\) => void start\(/.test(starter) && /void start\(body\)/.test(starter));
  check("Tools: Send asks again in the page, saying how many go out", /data-claim-confirm/.test(starter) && /Yes, send \{n0\(count\)\}/.test(starter) && /onClick=\{\(\) => setSure\(true\)\} data-claim-send/.test(starter));
  check("Tools: Run now asks first for a job that sends email (the scan, Crystal Ball)", /data-job-confirm/.test(jobs) && /scan: "Run the open roles scan now\?/.test(jobs) && /radar: "Send Crystal Ball now\?/.test(jobs));
  check("Tools: the credit caps start empty, with a placeholder", /const \[cap, setCap\] = useState\(""\)/.test(starter) && /const \[frCap, setFrCap\] = useState\(""\)/.test(starter) && (starter.match(/const \[cap, setCap\] = useState\(""\)/g) ?? []).length === 2 && (starter.match(/placeholder="For example, /g) ?? []).length === 3);
  check("no window.confirm anywhere in the admin pages", !/window\.confirm|\bconfirm\(/.test(["app/post/Admin.tsx", "app/post/AdminStarter.tsx", "app/post/AdminJobs.tsx", "app/post/AdminTestMembers.tsx", "app/post/AdminCloseAccount.tsx", "app/post/admin2/Portal.tsx"].map(src).join("\n").replace(/const confirm = async|void confirm\(/g, "")));
  const css = src("app/post/admin2/admin2.css");
  check("the Send gate is untouched: claim-send only from the preview's Send", /op: "claim-send", keys: preview\.items/.test(src("app/post/AdminStarter.tsx")));
  check("one content width and a grid: 1 card a row on a phone, 2 then 3 wider", /max-width: 1152px/.test(css) && /\.ap-grid \{\s*display: grid;\s*grid-template-columns: minmax\(0, 1fr\)/.test(css) && /repeat\(3, minmax\(0, 1fr\)\)/.test(css));
  check("the members table: name and email one line each, cut short with the full text on hover", /\.ap \.tp-mb-table \.tp-mb-line \{[\s\S]{0,200}text-overflow: ellipsis/.test(css) && /title=\{r\.email \?\? undefined\}/.test(src("app/post/AdminMembers.tsx")));
  check("type sizes are the six tokens only", [...css.matchAll(/font-size:\s*([^;]+);/g)].every((m) => /^var\(--m-fs-(12|14|16|20|28|40)\)$/.test(m[1].trim())));
  check("the weekly bars: any week's numbers by tap, drag or arrow key, in words under them, and a week with none has no bar", ((bars) => /role="slider"/.test(bars) && /onPointerDown=\{near\}/.test(bars) && /ArrowLeft/.test(bars) && /aria-valuetext=/.test(bars) && /className="ap-pick"/.test(bars) && /n \? "" : " none"/.test(bars))(mock.slice(mock.indexOf("function WeekBars("), mock.indexOf("function SmallTable("))) && /\.ap-bars \.ap-bar\.none,/.test(css));
  check("no em dash in the portal's words", !/—/.test(mock) && !/—/.test(src("app/post/admin2/Funnel.tsx")));
  check("the new routes never log", !/console\./.test(src("app/api/admin/portal/route.ts")) && !/console\./.test(src("app/api/admin/test-accounts/route.ts")) && !/console\./.test(src("lib/adminPortal.ts")));
  check("nothing was sent anywhere", sent.length === 0, sent);

  /* ---------- 9. caches kept by state, and production's size ---------- */
  console.log("\n9. The test-account rule keeps every cache kept by state, and the portal at production's size");
  {
    // Production 2026-12-17: with the owner and team always test accounts, metricsState made a new copy on every call, every
    // cache kept by state missed, and Pilot metrics rebuilt the whole graph once a member (121 s in one piece, then a restart).
    const s9 = await t.loadState();
    check("one metrics copy and one test-id set per committed state", t.metricsState(s9, seed.members) === t.metricsState(s9, seed.members) && t.testAccountIds(seed.members, s9) === t.testAccountIds(seed.members, s9) && t.metricsState(s9, seed.members) !== s9);
    await t.buildView(OWNER);
    await P.portalFor(OWNER);
    const c0 = { admin: t.adminBlockStats().counts, portal: P.portalReportStats().counts, graphs: t.graphBuildStats().builds };
    for (let i = 0; i < 3; i++) {
      await t.buildView(OWNER);
      await P.portalFor(OWNER);
      await getPortal({ token: OWNER });
    }
    const c1 = { admin: t.adminBlockStats().counts, portal: P.portalReportStats().counts, graphs: t.graphBuildStats().builds };
    check("an admin's table and the portal again on one state: nothing counted again, no graph built", same(c0, c1) && (await t.loadState()) === s9, { c0, c1 });
    const tc0 = (await getPortal({ token: OWNER })).j.report.testCount;
    const marked = await postMark({ token: OWNER, body: { memberId: pub("mem_ana"), mark: true } });
    const tc1 = (await getPortal({ token: OWNER })).j.report.testCount;
    check("a mark makes a new state: the report is counted again at once", marked.status === 200 && P.portalReportStats().counts === c1.portal + 1 && tc1 === tc0 + 1, { status: marked.status, counts: P.portalReportStats().counts - c1.portal, tc0, tc1 });
    await postMark({ token: OWNER, body: { memberId: pub("mem_ana"), mark: false } });
    // The made-up world at production's size (scripts/admin-perf-world.mts), in a process of its own: time, the longest
    // stretch the thread is held, and the caches reused on a second ask. Generous bounds, so a slower machine passes.
    const { spawnSync } = await import("node:child_process");
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/^(RN_|STRIPE_|RESEND_|NODE_OPTIONS)/.test(k)) env[k] = v;
    const run = spawnSync("npx", ["tsx", "scripts/bench-admin.mts"], { cwd: ROOT, env: { ...env, ADMIN_PERF_CHECK: "1", NODE_OPTIONS: "--max-old-space-size=2048" }, encoding: "utf8", timeout: 600_000 });
    const out = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    for (const line of out.split("\n")) if (/^(world|admin table|portal report|member detail|members list|rss)/.test(line.trim()) || /^ +(companies|people|seedMembers|joined|ledger):/.test(line)) console.log(`  ${line.trim()}`);
    const lines = out.split("\n").filter((l) => /^(PASS|FAIL) /.test(l) && !/^(PASS|FAIL) admin perf:/.test(l));
    for (const l of lines) check(`at production's size: ${l.slice(5)}`, l.startsWith("PASS"));
    check("the production-size check ran to the end", run.status === 0 && lines.length >= 7, { status: run.status, signal: run.signal, tail: out.slice(-1500) });
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  done(failures ? 1 : 0);
}

function done(code: number): never {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  process.exit(code);
}

main().catch((e) => {
  console.error(e);
  done(1);
});
