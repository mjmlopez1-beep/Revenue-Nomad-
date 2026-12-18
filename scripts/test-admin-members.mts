/**
 * The Members list, for admins (lib/adminMembers.ts, app/api/admin/members, app/post/AdminMembers.tsx):
 *  - the route: 403 for a member who isn't an admin, signed out, and an admin seeing it as a member; no-store;
 *  - each row: name, email, joined, how they joined, plan (Free, Trial, Pro, Ultra), onboarding, last visit and status;
 *  - the status rules at their boundaries: New (joined under 7 days), Active (seen under 7 days), Quiet (7 to 30),
 *    Inactive (30 or more, or never), Churned (paid before, not on a paid plan now; a pause and a cancelled plan still
 *    running are not), Closed (the close date only);
 *  - test members left out; newest joined first;
 *  - the chips' counts match the Members card (View.admin.members);
 *  - nothing logged.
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
const dir = mkdtempSync(path.join(tmpdir(), "rn-adminmembers-"));
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const ahead = (ms: number) => new Date(t0 + ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");
const BASE = "https://post.example.com";

const M = (id: string, name: string) => ({ id, name, email: `${id}@example.com`, title: "Fractional CMO", token: `tok-${id}` });
// Seed members (the first member list).
const seedMembers = [
  M("mem_admin", "Ada Admin"),
  M("mem_ana", "Ana Ruiz"), // seen 7 days less a minute ago: Active
  M("mem_theo", "Theo Park"), // seen 7 days ago: Quiet
  M("mem_quinn", "Quinn Vale"), // seen 30 days less a minute ago: Quiet
  M("mem_rory", "Rory Lane"), // seen 30 days ago: Inactive
  M("mem_nell", "Nell Never"), // never seen: Inactive
  M("mem_cleo", "Cleo Gone"), // closed
];
seedMembers[0].email = "admin-mb@example.com";
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(60 * DAY), members: seedMembers, companies: [], engagements: [], contacts: [] }));

const J = (id: string, name: string, at: string, extra: Record<string, unknown> = {}) => ({ id, name, email: `${id}@example.com`, title: "Fractional COO", token: `tok-${id}`, at, ...extra });
const joined = [
  J("mem_jnew", "Jo New", ago(7 * DAY - MIN), { beta: { at: ago(7 * DAY - MIN), src: "pilot" } }), // New (joined just under 7 days)
  J("mem_jold", "Jay Older", ago(7 * DAY), { referredBy: "mem_ana" }), // joined 7 days ago: not New; seen today: Active
  J("mem_jchurn", "Cal Churn", ago(90 * DAY), { sentFrom: "proposal" }), // paid before, lapsed: Churned
  J("mem_jended", "Eve Ended", ago(80 * DAY)), // a paid plan that ended (billing.ended): Churned
  J("mem_jultra", "Uma Ultra", ago(70 * DAY)), // Ultra, seen 40 days ago: Inactive (never Churned while paid)
  J("mem_jcancel", "Cy Cancel", ago(60 * DAY)), // cancelled, still running to its end: Pro, not Churned
  J("mem_jpause", "Pia Pause", ago(50 * DAY)), // paused: not Churned
  J("mem_jtrial", "Tia Trial", ago(10 * DAY)), // on the trial
  J("mem_jtest", "Tess Test", ago(DAY), { test: { plan: "free", by: "mem_admin" } }), // a test member: left out
  J("mem_jclosed", "Clo Closed", ago(40 * DAY)), // closed
];
const prof = { onboarded: true };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, ledger: [], follows: {},
    members: joined,
    profiles: { mem_admin: prof, mem_ana: prof, mem_jnew: { onboarded: false }, mem_jold: prof, mem_jultra: prof, mem_jtest: prof, mem_jclosed: prof },
    seen: {
      mem_admin: ago(HOUR),
      mem_ana: ago(7 * DAY - MIN),
      mem_theo: ago(7 * DAY),
      mem_quinn: ago(30 * DAY - MIN),
      mem_rory: ago(30 * DAY),
      mem_jnew: ago(HOUR),
      mem_jold: ago(2 * HOUR),
      mem_jchurn: ago(45 * DAY),
      mem_jended: ago(60 * DAY),
      mem_jultra: ago(40 * DAY),
      mem_jcancel: ago(12 * DAY),
      mem_jpause: ago(3 * DAY),
      mem_jtrial: ago(2 * DAY),
      mem_jtest: ago(HOUR),
    },
    closures: {
      mem_cleo: { at: ago(5 * DAY), purgeAt: ahead(25 * DAY), by: "member" },
      mem_jclosed: { at: ago(2 * DAY), purgeAt: ahead(28 * DAY), by: "admin" },
      // A joined account closed long ago and purged: its member record is gone, the closure stays.
      mem_purged: { at: ago(40 * DAY), purgeAt: ago(10 * DAY), by: "member", purgedAt: ago(10 * DAY) },
    },
    billing: {
      members: {
        mem_jchurn: { paidSince: ago(80 * DAY), proUntil: ago(20 * DAY), tier: "pro", endedAt: ago(20 * DAY) },
        mem_jended: { trialStartedAt: ago(79 * DAY), trialEndsAt: ago(65 * DAY) },
        mem_jultra: { paidSince: ago(60 * DAY), proUntil: ahead(20 * DAY), tier: "close" },
        mem_jcancel: { paidSince: ago(50 * DAY), proUntil: ahead(5 * DAY), cancelAt: ago(DAY), tier: "pro" },
        mem_jpause: { paidSince: ago(40 * DAY), proUntil: ago(DAY), pausedUntil: ahead(30 * DAY), tier: "pro" },
        mem_jtrial: { trialStartedAt: ago(10 * DAY), trialEndsAt: ahead(4 * DAY) },
        mem_jtest: { paidSince: ago(9 * DAY), proUntil: ago(DAY) },
      },
      events: [], payments: [],
      ended: [{ memberId: "mem_jended", at: ago(64 * DAY) }],
    },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_ADMIN_EMAILS: "admin-mb@example.com",
  RN_PUBLIC_URL: BASE,
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_OWNSITES", "RESEND_API_KEY", "STRIPE_SECRET_KEY"]) delete process.env[k];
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

async function main() {
  const t = await import("../lib/table");
  const L = await import("../lib/adminMembers");
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/admin/members/route");
  const pub = t.tableInternals.pubId;
  const ADMIN = "tok-mem_admin";
  const get = async (o: { token?: string; asMember?: boolean } = {}) => {
    const r = await route.GET(
      new NextRequest(`${BASE}/api/admin/members`, {
        headers: { "x-forwarded-for": "203.0.113.9", cookie: [o.token ? `rn_table=${o.token}` : "", o.asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; ") },
      }),
    );
    return { status: r.status, cache: r.headers.get("cache-control"), j: (await r.json()) as Obj };
  };

  console.log("\nWho can see it");
  const logs: string[] = [];
  const log0 = console.log;
  const warn0 = console.warn;
  const err0 = console.error;
  console.log = console.warn = console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));
  const ok = await get({ token: ADMIN });
  const member = await get({ token: "tok-mem_ana" });
  const out = await get({});
  const asM = await get({ token: ADMIN, asMember: true });
  console.log = log0;
  console.warn = warn0;
  console.error = err0;
  check("an admin: 200, no-store", ok.status === 200 && ok.cache === "no-store" && Array.isArray(ok.j.rows), { s: ok.status, c: ok.cache });
  check("a member who isn't an admin: 403, an error only, no-store", member.status === 403 && Object.keys(member.j).join() === "error" && member.j.error === L.NOT_ADMIN_MEMBERS && member.cache === "no-store", member);
  check("signed out: the same 403", out.status === 403 && out.j.error === L.NOT_ADMIN_MEMBERS, out);
  check("an admin seeing it as a member: 403", asM.status === 403 && /as a member/.test(asM.j.error), asM);
  check("the lib refuses a member too", await L.membersList("tok-mem_ana").then(() => false, (e: Error) => e.message === L.NOT_ADMIN_MEMBERS));
  check("nothing logged: no name, no email", !logs.some((l) => /@example\.com|Ruiz|Churn|Ultra|Admin/.test(l)), logs);

  console.log("\nEach row");
  const s = await t.loadState();
  const seed = await t.loadSeed();
  const list = L.membersListOf(seed.members, s, t0);
  const by = (id: string) => list.rows.find((r) => r.id === pub(id));
  const jn = by("mem_jnew");
  check("name, email, joined, how, plan, onboarding, last visit", !!jn && jn.name === "Jo New" && jn.email === "mem_jnew@example.com" && jn.joined === ago(7 * DAY - MIN) && jn.via === "Beta link" && jn.plan === "Free" && jn.onboarded === false && jn.lastActive === ago(HOUR), jn);
  check("how they joined: first member list, beta link, invite, Sent with Merlin, signed up", [by("mem_ana")?.via, jn?.via, by("mem_jold")?.via, by("mem_jchurn")?.via, by("mem_jtrial")?.via].join() === "First member list,Beta link,Invite,Sent with Merlin,Signed up");
  check("a seed member has no join date", by("mem_ana")?.joined === null);
  check("plans: Free, Trial, Pro, Ultra, Paused", [by("mem_ana")?.plan, by("mem_jtrial")?.plan, by("mem_jcancel")?.plan, by("mem_jultra")?.plan, by("mem_jpause")?.plan].join() === "Free,Trial,Pro,Ultra,Paused");
  check("never seen: no last visit", by("mem_nell")?.lastActive === null);
  check("the route gives admins the same rows, emails included", JSON.stringify(ok.j.rows.map((r: Obj) => [r.id, r.status, r.email])) === JSON.stringify(L.membersListOf(seed.members, s, Date.now()).rows.map((r) => [r.id, r.status, r.email])));

  console.log("\nStatus at the boundaries");
  const st = (id: string) => by(id)?.status;
  check("joined 7 days less a minute ago: New", st("mem_jnew") === "new");
  check("joined 7 days ago, seen today: Active, not New", st("mem_jold") === "active");
  check("seen 7 days less a minute ago: Active", st("mem_ana") === "active");
  check("seen 7 days ago: Quiet", st("mem_theo") === "quiet");
  check("seen 30 days less a minute ago: Quiet", st("mem_quinn") === "quiet");
  check("seen 30 days ago: Inactive", st("mem_rory") === "inactive");
  check("never seen, on the first list: Inactive", st("mem_nell") === "inactive");
  check("paid before, lapsed: Churned", st("mem_jchurn") === "churned");
  check("a paid plan that ended (billing.ended): Churned", st("mem_jended") === "churned");
  check("on Ultra, not seen for 40 days: Inactive, never Churned", st("mem_jultra") === "inactive");
  check("cancelled but still running: not Churned (Quiet)", st("mem_jcancel") === "quiet");
  check("paused: not Churned (Active)", st("mem_jpause") === "active");
  check("on the trial, seen 2 days ago: Active", st("mem_jtrial") === "active");
  const sOf = (o: Partial<Parameters<typeof L.statusOf>[0]>) => L.statusOf({ joined: null, lastActive: null, paidBefore: false, paidNow: false, paused: false, ...o }, t0);
  check("statusOf: the edges one by one", [
    sOf({ joined: ago(7 * DAY - 1) }) === "new",
    sOf({ joined: ago(7 * DAY), lastActive: ago(7 * DAY) }) === "quiet",
    sOf({ lastActive: ago(7 * DAY - 1) }) === "active",
    sOf({ lastActive: ago(30 * DAY - 1) }) === "quiet",
    sOf({ lastActive: ago(30 * DAY) }) === "inactive",
    sOf({ paidBefore: true, lastActive: ago(HOUR) }) === "churned",
    sOf({ paidBefore: true, paidNow: true, lastActive: ago(HOUR) }) === "active",
    sOf({ paidBefore: true, paused: true, lastActive: ago(40 * DAY) }) === "inactive",
    sOf({ paidBefore: true, joined: ago(HOUR) }) === "churned",
  ].every(Boolean));

  console.log("\nClosed accounts and test members");
  const closed = list.rows.filter((r) => r.status === "closed");
  check("three closed accounts, purged one included, with the close date only", closed.length === 3 && closed.every((r) => r.closedAt && r.name === null && r.email === null && r.joined === null && r.plan === null && r.lastActive === null && r.via === null && r.onboarded === null), closed);
  check("a closed account is in no other group", !list.rows.some((r) => r.status !== "closed" && [pub("mem_cleo"), pub("mem_jclosed")].includes(r.id)));
  check("closed ones close to newest first", closed.map((r) => r.id).join() === [pub("mem_jclosed"), pub("mem_cleo"), pub("mem_purged")].join());
  check("a test member is left out", !by("mem_jtest") && !JSON.stringify(ok.j).includes("Tess"));
  const open = list.rows.filter((r) => r.status !== "closed");
  const joinedDates = open.filter((r) => r.joined).map((r) => r.joined!);
  check("newest joined first, the first member list after them, closed last", JSON.stringify(joinedDates) === JSON.stringify([...joinedDates].sort().reverse()) && open.findIndex((r) => !r.joined) === joinedDates.length && list.rows.slice(-3).every((r) => r.status === "closed"));

  console.log("\nThe chips match the Members card");
  const card = (await t.buildView(ADMIN, { fresh: true })).admin!.members;
  const c = ok.j.counts as Record<string, number>;
  check("every group adds up to All", c.all === list.rows.length && ["new", "active", "quiet", "inactive", "churned", "closed"].reduce((n, k) => n + c[k], 0) === c.all, c);
  // The admin is a test account (lib/table.ts testAccountsOf, owner Dec 17, 2026): left out, so Active is 4, not 5.
  check("the counts as given: New 1, Active 4, Quiet 3, Inactive 3, Churned 2, Closed 3 (the admin left out)", [c.new, c.active, c.quiet, c.inactive, c.churned, c.closed].join() === "1,4,3,3,2,3" && !list.rows.some((r) => r.name === "Ada Admin"), c);
  check("New + Active = the card's Active in the last 7 days", c.new + c.active === card.active7, { c, card });
  check("New + Active + Quiet = the card's Active in the last 30 days", c.new + c.active + c.quiet === card.active30, { c, card });
  const seenIn = (ms: number) => open.filter((r) => r.lastActive && t0 - Date.parse(r.lastActive) < ms).length;
  check("rows seen in 7 and 30 days, counted the card's way, equal the card", seenIn(7 * DAY) === card.active7 && seenIn(30 * DAY) === card.active30, { a7: seenIn(7 * DAY), a30: seenIn(30 * DAY), card });
  check("All = the card's Members in all, plus the closed accounts already deleted", c.all === card.total + 1, { c, card });
  check("Finished onboarding matches the card (open accounts plus closed ones still on file)", open.filter((r) => r.onboarded).length + 1 === card.onboarded, { open: open.filter((r) => r.onboarded).length, card: card.onboarded });

  console.log("\nThe panel");
  const ui = src("app/post/AdminMembers.tsx");
  const admin = src("app/post/Admin.tsx");
  check("below the Members card in Pilot metrics", /"members\.list": <MembersListCard onOpen=\{open\} flags=\{flags\} \/>/.test(admin) && /slots\["members\.list"\]/.test(src("app/post/admin2/Portal.tsx")));
  check("chips: All, New, Active, Quiet, Inactive, Churned, Closed, each with its count", ['label: "All"', 'label: "New"', 'label: "Active"', 'label: "Quiet"', 'label: "Inactive"', 'label: "Churned"', 'label: "Closed"'].every((x) => ui.includes(x)) && /data\.counts\[f\.key( as [^\]]+)?\]/.test(ui));
  check("a name or email search", ui.includes("Name or email") && /type="search"/.test(ui));
  check("25 at a time with Show more and Showing N of M: no silent cap", /MEMBERS_PAGE = 25/.test(ui) && ui.includes("Show more") && ui.includes("Showing {n0(page.length)} of {n0(rows.length)}"));
  check("a card each on a phone, a table on a wider screen", ui.includes("tp-mb-cards") && ui.includes("<table") && /@media \(min-width: 900px\)[\s\S]{0,120}\.tp-mb-cards \{\s*display: none/.test(src("app/post/pages.css")));
  check("pictures are the illustrated avatars or initials", ui.includes("<Avatar") && !/<img/.test(ui));
  check("no export or download", !/download|export\b|csv/i.test(ui.replace(/^export /gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
  check("no em dashes, and Merlin never says we", !/—/.test(ui) && !/\b[Ww]e\b/.test(ui.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
  check("the route never logs", !/console\./.test(src("app/api/admin/members/route.ts")) && !/console\./.test(src("lib/adminMembers.ts")));
  check("nothing was sent anywhere", sent.length === 0, sent);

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
