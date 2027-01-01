/**
 * Test members (lib/testMembers.ts, app/api/admin/test-members, app/post/AdminTestMembers.tsx):
 *  - the route: a member who isn't an admin gets 403, an admin seeing it as a member gets 403, signed out 403;
 *  - an admin makes Free, Trial and Pro test members: each gets a .invalid address, a one-time link
 *    that signs in once (through POST /api/table { signIn }) and lands on onboarding, and the right plan
 *    after onboarding (Free stays Free, the trial starts as a new member's does, Pro is a test comp);
 *  - a test member is on no list: not in the member index, Peers, the Fractionals directory, the weekly
 *    email or the admin metrics; no email goes to its address; it can't write to a real member; its
 *    invite code earns nothing;
 *  - New link, and Delete: the account and everything it added are gone, nothing left in the state;
 *  - real members untouched, and nothing sent anywhere.
 * In process, on a made-up seed, billing live with made-up Stripe settings, fetch replaced.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-testmembers-"));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const BASE = "https://post.example.com";

const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO" } });
const companies = [co("c_acme", "Acme Robotics"), co("c_birch", "Birchway Health")];
const engagements = [
  { id: "e_ana_acme", companyId: "c_acme", verified: false, fields: { source: "Member success story", operator: "Ana Ruiz", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-01", status: "Active", end: "Ongoing" } },
  { id: "e_theo_birch", companyId: "c_birch", verified: false, fields: { source: "Member success story", operator: "Theo Park", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2024-01", status: "Active", end: "Ongoing" } },
];
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
const members = [M("mem_ana", "Ana Ruiz", "Fractional VP Sales"), M("mem_theo", "Theo Park", "Fractional CMO"), M("mem_admin", "Ada Admin", "Admin")];
members[2].email = "admin-tm@example.com";
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] }));
const ICP = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] };
const prof = (fn: string, title: string) => ({ onboarded: true, function: fn, title, fractionals: true, icp: ICP });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_acme.identity": ["mem_ana", "mem_theo"], "c_birch.identity": ["mem_ana", "mem_theo"] },
    seen: { mem_ana: ago(HOUR), mem_theo: ago(HOUR), mem_admin: ago(HOUR) },
    profiles: { mem_ana: prof("Sales", "Fractional VP Sales"), mem_theo: prof("Marketing", "Fractional CMO"), mem_admin: { onboarded: true } },
    members: [],
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-tm@example.com",
  RN_PUBLIC_URL: BASE,
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST_ALL: "1",
  RESEND_API_KEY: "re_test_tm",
  RN_EMAIL_FROM: "Merlin <merlin@example.com>",
  RN_EMAIL_API_URL: "https://mail.example.test/emails",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key",
  STRIPE_WEBHOOK_SECRET: "whsec_madeup_test_secret",
  STRIPE_PRICE_MONTH: "price_month_test",
  STRIPE_PRICE_YEAR: "price_year_test",
  STRIPE_API_URL: "http://stripe.test",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_OWNSITES", "RN_DIGEST"]) delete process.env[k];

/** Every outside call, caught here: the checks expect none to a test member, and none at all from the tool. */
const sent: { url: string; body: string }[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  sent.push({ url: String(input instanceof Request ? input.url : input), body: typeof init?.body === "string" ? init.body : "" });
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

async function main() {
  const t = await import("../lib/table");
  const TM = await import("../lib/testMembers");
  const E = await import("../lib/email");
  const peers = await import("../lib/peers");
  const { fractionalsView } = await import("../lib/fractionals");
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/admin/test-members/route");
  const tableRoute = await import("../app/api/table/route");
  const ADMIN = "tok-mem_admin";
  const req = (method: "GET" | "POST", o: { token?: string; asMember?: boolean; body?: unknown } = {}) =>
    new NextRequest(`${BASE}/api/admin/test-members`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.7",
        cookie: [o.token ? `rn_table=${o.token}` : "", o.asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; "),
      },
      ...(o.body ? { body: JSON.stringify(o.body) } : {}),
    });
  const post = async (body: unknown, token = ADMIN, asMember = false) => {
    const r = await route.POST(req("POST", { token, body, asMember }));
    return { status: r.status, j: (await r.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  /** Sign in with a link through POST /api/table { signIn }: the session cookie's token, or the status. */
  const signIn = async (link: string) => {
    const r = await tableRoute.POST(new NextRequest(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.8" }, body: JSON.stringify({ signIn: link }) }));
    return { status: r.status, token: /rn_table=([^;]+)/.exec(r.headers.get("set-cookie") ?? "")?.[1] ?? null };
  };
  const adminView = async () => (await t.buildView(ADMIN, { fresh: true })).admin!;
  const before = await adminView();
  const stateBefore = await t.loadState();
  const realBefore = JSON.stringify({ p: stateBefore.profiles.mem_ana, q: stateBefore.profiles.mem_theo, l: stateBefore.ledger, u: stateBefore.unlocks });

  console.log("\nWho can use it");
  check("a member who isn't an admin: 403", (await post({ op: "create", plan: "free" }, "tok-mem_ana")).status === 403 && (await route.GET(req("GET", { token: "tok-mem_ana" }))).status === 403);
  check("signed out: 403", (await route.GET(req("GET"))).status === 403);
  const asMember = await post({ op: "create", plan: "free" }, ADMIN, true);
  check("an admin seeing it as a member: 403", asMember.status === 403 && /as a member/.test(asMember.j.error) && (await route.GET(req("GET", { token: ADMIN, asMember: true }))).status === 403, asMember);
  check("nothing was made by those", !(await t.loadState()).members.some((m) => m.test));
  check("a plan that isn't one is refused", (await post({ op: "create", plan: "gold" })).status === 400);

  const { holderNameOk } = await import("../lib/tableFields");
  console.log("\nMake one of each");
  const made: Record<string, { member: { memberId: string; name: string; email: string; plan: string }; link: string }> = {};
  for (const plan of ["free", "trial", "pro"] as const) {
    const r = await post({ op: "create", plan, ...(plan === "pro" ? { name: "Pat Pro Tester" } : {}) });
    made[plan] = r.j as (typeof made)[string];
    check(`${plan}: made, with a link to this site`, r.status === 200 && r.j.link.startsWith(`${BASE}/?k=o`) && r.j.member.plan === plan, r);
  }
  check("a default name is a made-up first and last name the name check takes, not the same twice", [made.free, made.trial].every((x) => holderNameOk(x.member.name)) && made.free.member.name !== made.trial.member.name && made.pro.member.name === "Pat Pro Tester");
  check("each has a .invalid address of its own", Object.values(made).every((x) => /^test\+[0-9a-f]{12}@test\.invalid$/.test(x.member.email)) && new Set(Object.values(made).map((x) => x.member.email)).size === 3);
  const s1 = await t.loadState();
  const rec = (plan: string) => s1.members.find((m) => m.email === made[plan].member.email)!;
  check("joined as a new sign-up: no title, not proven, no invite, marked test", ["free", "trial", "pro"].every((p) => rec(p).title === "" && !rec(p).proven && !rec(p).referredBy && rec(p).test?.plan === p && rec(p).test?.by === "mem_admin"));
  check("Pro is a test comp with no subscription; Free and Trial have no plan yet", s1.billing?.members[rec("pro").id]?.comp === "test" && !s1.billing.members[rec("pro").id].subscriptionId && !s1.billing.members[rec("free").id] && !s1.billing.members[rec("trial").id]);
  const list = (await (await route.GET(req("GET", { token: ADMIN }))).json()) as { members: { memberId: string; plan: string }[] };
  check("the list has all three", list.members.length === 3);

  console.log("\nSign in and onboard");
  const toks: Record<string, string> = {};
  for (const plan of ["free", "trial", "pro"] as const) {
    const a = await signIn(made[plan].link);
    toks[plan] = a.token ?? "";
    const me = (await t.buildView(a.token, { fresh: true })).me;
    check(`${plan}: the link signs in once and lands on onboarding`, a.status === 200 && !!a.token && me?.name === made[plan].member.name && me?.onboarded === false, { a, me: me && { name: me.name, onboarded: me.onboarded } });
    check(`${plan}:   the same link again does nothing`, (await signIn(made[plan].link)).status === 401);
    await t.perform(a.token!, { type: "profile", function: "Sales", clientCount: "1", looking: true }, BASE);
    const after = (await t.buildView(a.token, { fresh: true })).me!;
    check(`${plan}:   onboarded, on ${plan}`, after.onboarded === true && after.plan?.name === plan, after.plan);
  }
  const s2 = await t.loadState();
  check("the trial started at the end of onboarding, as a new member's does", !!s2.billing?.members[rec("trial").id]?.trialStartedAt);

  console.log("\nLeft out of everything");
  const idx = t.tableInternals.memberIndex(await t.loadSeed(), s2);
  const ids = Object.values(made).map((x) => s2.members.find((m) => m.email === x.member.email)!.id);
  check("not on any list (the member index), but works for itself", ids.every((id) => !idx.all.some((m) => m.id === id) && idx.byId.has(id)));
  const theoPeers = JSON.stringify(await peers.peersView("tok-mem_theo"));
  const theoDir = JSON.stringify(await fractionalsView("tok-mem_theo"));
  check("not in a real member's Peers or Fractionals directory", ![made.free, made.trial, made.pro].some((x) => theoPeers.includes(x.member.name) || theoDir.includes(x.member.name)) && theoDir.includes("Ana Ruiz"));
  check("no real members in a test member's Peers", !/Ana|Theo/.test(JSON.stringify(await peers.peersView(toks.pro))));
  const digest = await t.digestList(new Date().toISOString(), BASE);
  // The weekly email goes to the member index's list (digestList walks idx.all), which leaves them out (checked above).
  const digestSrc = src("lib/table.ts").slice(src("lib/table.ts").indexOf("export async function digestList"));
  check("not in the weekly email", !digest.some((d) => ids.includes(d.memberId)) && /for \(const m of idx\.all\)/.test(digestSrc.slice(0, 8000)), digest.map((d) => d.memberId));
  const mailsBefore = sent.length;
  check("no email goes to a test member's address", (await E.sendEmail(made.free.member.email, "x", "x", "<p>x</p>")) === false && sent.length === mailsBefore && E.isInvalidAddress(made.free.member.email) && !E.isInvalidAddress("ana@example.com"));
  const after = await adminView();
  check("the admin metrics don't count them", JSON.stringify(after.members) === JSON.stringify(before.members) && after.billing?.pro === before.billing?.pro && after.billing?.trial === before.billing?.trial && after.credits.median === before.credits.median, { before: before.members, after: after.members, b0: before.billing, b1: after.billing });
  check("the landing count leaves them out", (await t.buildView(null)).stats.members === 3);
  // Rae joins below, a real member: the count goes to 4 then.
  const j = await t.joinMember("Rae Real", "rae@example.com", t.inviteCode(ids[0]), "198.51.100.4");
  check("a test member's invite code earns nothing", !(j as { referredBy?: string }).referredBy && !(await t.loadState()).inviteJoins?.length);

  console.log("\nNew link and Delete");
  const nl = await post({ op: "link", memberId: made.free.member.memberId });
  check("New link signs in", nl.status === 200 && (await signIn(nl.j.link)).status === 200);
  check("a real member can't be deleted here", (await post({ op: "delete", memberId: t.tableInternals.pubId("mem_ana") })).status === 400 && !!(await t.memberForToken("tok-mem_ana")));
  for (const plan of ["free", "trial", "pro"] as const) {
    const d = await post({ op: "delete", memberId: made[plan].member.memberId });
    check(`${plan}: deleted`, d.status === 200 && /Deleted/.test(d.j.message), d);
  }
  const s3 = await t.loadState();
  const dump = JSON.stringify(s3);
  check("nothing of them is left in the state", !s3.members.some((m) => m.test) && ids.every((id) => !dump.includes(id)) && !dump.includes("test.invalid") && !s3.closures?.[ids[0]], ids.filter((id) => dump.includes(id)));
  check("their sessions stop working", (await t.memberForToken(toks.pro)) === null && (await t.memberForToken(toks.free)) === null);
  check("the list is empty", ((await (await route.GET(req("GET", { token: ADMIN }))).json()) as { members: unknown[] }).members.length === 0);
  const s4 = await t.loadState();
  check("real members untouched", JSON.stringify({ p: s4.profiles.mem_ana, q: s4.profiles.mem_theo, l: s4.ledger.filter((l) => l.memberId.startsWith("mem_")), u: s4.unlocks }) === realBefore);
  check("nothing was sent anywhere by the tool", !sent.some((x) => x.body.includes("test.invalid")) && !sent.some((x) => /stripe\.test/.test(x.url)), sent.map((x) => x.url));

  console.log("\nThe words");
  const words = src("app/post/AdminTestMembers.tsx") + src("lib/testMembers.ts") + src("app/api/admin/test-members/route.ts");
  check("no em dashes", !words.includes("—"));
}

main()
  .then(() => {
    console.log(`\n${passes} passed, ${failures} failed`);
    if (!failures) rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
