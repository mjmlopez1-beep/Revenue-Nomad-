/**
 * An admin looking as a member ("See what members see", the rn_as_member cookie; lib/table.ts asPlain, perform) has a member's
 * rights and nothing more. The routes' own handlers run in process on a made-up seed, with billing live on made-up keys.
 *
 *   npx tsx scripts/test-as-member.mts      exits 1 on any failure
 *
 *  1. every action only an admin has is refused in one plain line, and changes nothing; so are closing and restoring another
 *     member's account, sending Crystal Ball and the automatic jobs. The list is checked against the code itself;
 *  2. a fix to another member's fact is a member's fix: the fact stays as it was for everyone else;
 *  3. what unlocks cost, and what the table opens, is what a member on that very plan gets;
 *  4. their own unlocks, follows and saves still work, on their own account, and touch no one else's;
 *  5. in the normal admin view all of it works as before;
 *  6. what Hiring now as a member works out is never their own pages' answer: their own Ways in and Warm paths open every company after it.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-as-member-"));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const on = (d: number) => new Date(NOW + d * DAY).toISOString();
const N = 40;
const FNS = ["Sales", "Marketing", "Finance", "RevOps"];
const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Chicago, IL"];
const plan = {
  pro: { proUntil: on(200), tier: "pro", comp: "test" },
  close: { proUntil: on(200), tier: "close", comp: "test" },
  trial: { trialStartedAt: ago(3), trialEndsAt: on(11) },
  free: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
  none: undefined,
};
type Plan = keyof typeof plan;
const PLANS = Object.keys(plan) as Plan[];
const WORDS: Record<Plan, string> = { pro: "Prolan", close: "Closlan", trial: "Trilan", free: "Freelan", none: "Nolan" };
const person = (who: "adm" | "mem", p: Plan, i: number) => ({ id: `m_${who}_${p}`, name: `${who === "adm" ? "Ada" : "Mel"} ${WORDS[p]}`, email: `${who}-${p}@example.com`, title: `Fractional ${FNS[i % 4]} Lead`, token: `tok-${who}-${p}-0001` });
const admins = PLANS.map((p, i) => person("adm", p, i));
const mems = PLANS.map((p, i) => person("mem", p, i));
const members = [...admins, ...mems];
const NAME = (i: number) => `Zorbleco ${i} Works`;
const seed = {
  builtAt: ago(10),
  members,
  companies: Array.from({ length: N }, (_, i) => ({ id: `c_t${i}`, fields: { name: NAME(i), website: `zorbleco${i}.example`, linkedin: `linkedin.com/company/zorbleco${i}`, about: `Company number ${i} makes made-up things.`, hq: HQ[i % 4], industry: i % 2 ? "SaaS" : "Fintech", employees: "11–50" } })),
  engagements: Array.from({ length: N }, (_, i) => [
    {
      id: `e_t${i}`, companyId: `c_t${i}`, verified: false,
      fields: { source: i % 5 === 0 ? "Member success story" : "Seat scan", function: FNS[i % 4], role: `Fractional ${FNS[i % 4]} Lead`, type: "Fractional", status: i % 2 ? "Active" : "Ended", start: "2025-02", ...(i % 2 ? {} : { end: "2025-11" }), rate: "$9k a month", operator: i < members.length ? members[i].name : `Hol Derqt${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcd"[i % 4]}` },
    },
    ...(i % 4 === 1 ? [{ id: `e_o${i}`, companyId: `c_t${i}`, verified: false, fields: { source: "Demand scan", function: FNS[i % 4], role: `Fractional ${FNS[i % 4]}`, status: "Open role", posting: `https://jobs.example/${i}`, rate: "$8k a month" } }] : []),
  ]).flat(),
  contacts: Array.from({ length: N }, (_, i) => ({ id: `p_t${i}`, companyId: `c_t${i}`, fields: { name: `Gil Deciderqt${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcd"[i % 4]}`, title: "CEO", relationship: "Decision maker", email: `gil@zorbleco${i}.example` } })),
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {},
    seen: Object.fromEntries(members.map((m) => [m.id, ago(1)])),
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, function: FNS[(i % 5) % 4] }])),
    billing: { members: Object.fromEntries([...admins, ...mems].flatMap((m, i) => { const b = plan[PLANS[i % PLANS.length]]; return b ? [[m.id, b]] : []; })), events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: admins.map((a) => a.email).join(","),
  RN_PUBLIC_URL: "https://as-member.example.com", RN_ID_SECRET: "as-member-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_SLOW: "off", RN_SCHEDULER: "0", RN_UI3: "on",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_as_member", STRIPE_WEBHOOK_SECRET: "whsec_test_as_member", STRIPE_PRICE_MONTH: "price_month_at", STRIPE_PRICE_YEAR: "price_year_at",
  // A made-up seed key, for claim links (Invite to connect). The seed is the JSON above: nothing is ever opened with it.
  RN_INTEL_SEED_KEY: Buffer.from("made-up-as-member-claim-key-01").toString("base64"),
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_FREE_COMPANY", "RESEND_API_KEY", "RN_GOOGLE", "RN_VIEW_SLICE_MS", "RN_VIEWER_PARTS", "RN_OPEN_PART"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
// The clock and the disk held still, so any difference between two answers is one of the answers'.
const realNow = Date.now.bind(Date);
let skew = 0;
Date.now = () => realNow() + skew;
{
  const { promises: disk } = await import("node:fs");
  const lstat = disk.lstat.bind(disk);
  disk.lstat = (async (p: string, ...a: []) => {
    const st = await lstat(p, ...a);
    if (String(p).startsWith(dir) && st.isFile()) st.size = 0;
    return st;
  }) as typeof disk.lstat;
  disk.statfs = (async () => ({ blocks: 1000, bfree: 500, bavail: 500, bsize: 4096 })) as unknown as typeof disk.statfs;
}
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};

async function main() {
  const t = await import("../lib/table");
  const { NextRequest } = await import("next/server");
  const tableRoute = await import("../app/api/table/route");
  const accountRoute = await import("../app/api/account/route");
  const radarRoute = await import("../app/api/radar/route");
  const { ui3Action } = await import("../lib/ui3");
  const jobsRoute = await import("../app/api/table/jobs/route");
  const pub = t.tableInternals.pubId;
  const BASE = "https://as-member.example.com";
  type S = Awaited<ReturnType<typeof t.loadState>>;
  const mutate = (f: (s: S) => void) => t.tableInternals.mutate(f as never);
  const state = async () => JSON.parse(JSON.stringify(await t.loadState())) as S;
  const send = async (post: (r: never) => Promise<Response>, at: string, tok: string, body: unknown, as: boolean) => {
    const r = await post(new NextRequest(`${BASE}${at}`, { method: "POST", headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": "203.0.113.77", cookie: `rn_table=${tok}${as ? "; rn_as_member=1" : ""}` }, body: JSON.stringify(body) }) as never);
    return { status: r.status, j: (await r.json().catch(() => ({}))) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const act = (tok: string, a: unknown, as: boolean) => send(tableRoute.POST as never, "/api/table", tok, { action: a }, as);
  const tok = (who: "adm" | "mem", p: Plan) => members.find((m) => m.id === `m_${who}_${p}`)!.token;
  const ADMIN = tok("adm", "pro");
  const fact = (i: number, f = "industry") => ({ entity: "company", id: pub(`c_t${i}`), field: f });
  const put = (i: number, by: string, value = "Software") => mutate((s) => void (s.values[`c_t${i}.industry`] = { value, by, at: ago(2), status: "live" } as never));

  /* 1. an admin's own actions, looking as a member */
  const src = readFileSync(new URL("../lib/table.ts", import.meta.url), "utf8") + readFileSync(new URL("../lib/messages.ts", import.meta.url), "utf8");
  const asked = new Set<string>();
  let last = "";
  for (const line of src.slice(src.indexOf("export async function perform(")).split("\n")) {
    last = /^\s*case "([^"]+)": \{/.exec(line)?.[1] ?? /^ {2}if \(a\?\.type === "([^"]+)"\)/.exec(line)?.[1] ?? last;
    if (line.includes('new AdminOnlyError("')) asked.add(last);
  }
  check("every action that asks for an admin is on the list, and nothing else", asked.size >= 10 && [...asked].sort().join() === [...t.ADMIN_ACTIONS].sort().join(), [[...asked].sort(), [...t.ADMIN_ACTIONS].sort()]);
  for (const i of [1, 2, 3, 4, 5, 6]) await put(i, "m_mem_pro");
  await mutate((s) => void (s.values["c_t2.industry"].status = "reported", s.values["c_t2.industry"].reporters = ["m_mem_trial"]));
  const others = (s: S) => JSON.stringify({ values: s.values, ledger: s.ledger.filter((x) => !x.memberId.startsWith("m_adm")), unlocks: Object.fromEntries(Object.entries(s.unlocks).map(([k, v]) => [k, v.filter((x) => !x.startsWith("m_adm"))]).filter(([, v]) => v.length)), follows: Object.fromEntries(Object.entries(s.follows).filter(([k]) => k.startsWith("m_mem"))), names: s.names, closures: s.closures, members: s.members });
  const before = await state();
  const bodies: Record<string, unknown> = {
    review: { ...fact(2), decision: "remove" }, adminRemove: fact(1), adminRemoveMember: { memberId: pub("m_mem_pro") }, names: { op: "show", on: false },
    adminLeaderBack: { companyId: pub("c_t1") }, confirmSeat: { engagementId: pub("e_t1") }, proveCheck: { key: "x" }, "message.review": { reportId: "x", decision: "remove" },
  };
  for (const type of t.ADMIN_ACTIONS) {
    const r = await act(ADMIN, { type, ...(bodies[type] as object) }, true);
    check(`${type}: refused as a member, in one plain line`, r.status === 403 && r.j.error === t.AS_MEMBER_SAY, r);
    const m = await act(tok("mem", "pro"), { type, ...(bodies[type] as object) }, true);
    check(`${type}: a member with the same cookie hears what they always did`, m.status === 403 && /^Only admins/.test(m.j.error), m);
  }
  const acc = (body: unknown, as: boolean) => send(accountRoute.POST as never, "/api/account", ADMIN, body, as);
  for (const [name, r] of [
    ["closing another member's account", await acc({ op: "close", confirm: true, memberId: pub("m_mem_none") }, true)],
    ["restoring one", await acc({ op: "restore", memberId: pub("m_mem_none") }, true)],
    ["sending Crystal Ball", await send(radarRoute.POST as never, "/api/radar", ADMIN, { op: "send" }, true)],
    ["changing an automatic job", await send(jobsRoute.POST as never, "/api/table/jobs", ADMIN, { op: "cadence", job: "x" }, true)],
  ] as const) check(`${name}: refused as a member`, r.status === 403 && r.j.error === t.AS_MEMBER_SAY, r);
  check("none of it changed anything", JSON.stringify(await state()) === JSON.stringify(before));

  /* 2. a fix */
  const fixed = await act(ADMIN, { type: "fix", ...fact(3), value: "Fintech" }, true);
  let s = await state();
  check("a fix as a member waits for one more member: the fact stands for everyone else", fixed.status === 200 && s.values["c_t3.industry"].value === "Software" && s.values["c_t3.industry"].by === "m_mem_pro" && s.fixes?.["c_t3.industry"]?.status === "open" && s.fixes["c_t3.industry"].by === "m_adm_pro", [fixed, s.fixes]);
  check("  and it says so", /once one more member agrees/.test(fixed.j.message), fixed.j.message);

  /* 3. the plan's own prices */
  const items = Array.from({ length: 12 }, (_, i) => [
    { entity: "company", id: pub(`c_t${i + 10}`), field: "identity" }, { entity: "contact", id: pub(`p_t${i + 10}`), field: "email" }, { entity: "engagement", id: pub(`e_t${i + 10}`), field: "rate" },
    { entity: "engagement", id: pub(`e_t${i + 10}`), field: "operator" }, { entity: "engagement", id: pub(`e_t${i + 10}`), field: "end" },
  ]).flat();
  // A company each already unlocked: everything on it but rates is open on Free.
  await mutate((x) => { for (const p of PLANS) for (const i of [10, 11, 12]) x.unlocks[`c_t${i}.identity`] = [...new Set([...(x.unlocks[`c_t${i}.identity`] ?? []), `m_adm_${p}`, `m_mem_${p}`])]; });
  const one = async (k: string, it: unknown, as: boolean) => { const r = await act(k, { type: "unlockMany", items: [it], quote: true }, as); return JSON.stringify([r.status, r.j.error, r.j.quote]); };
  let differs = 0;
  for (const p of PLANS) {
    const off: unknown[] = [];
    for (const it of items) {
      const [a, m, whole] = [await one(tok("adm", p), it, true), await one(tok("mem", p), it, false), await one(tok("adm", p), it, false)];
      if (a !== m) off.push([it, a, m]);
      if (whole !== m) differs++;
    }
    check(`${p}: every price as a member is that member's price (${items.length})`, !off.length, off.slice(0, 2));
    // Locked or open, fact by fact (never the words: a seat one of the two holds reads differently to its holder).
    const own = new Set(seed.engagements.filter((e) => [`Ada ${WORDS[p]}`, `Mel ${WORDS[p]}`].includes(String((e.fields as Record<string, unknown>).operator))).map((e) => pub(e.companyId)));
    const cells = async (k: string, as: boolean) => {
      const v = await t.buildView(k, { asMember: as, fresh: true });
      const how = (c: object) => Object.entries(c).map(([f, x]) => `${f}:${(x as { s: string }).s}`);
      return [...v.companies].filter((c) => !own.has(c.id)).sort((x, y) => (x.id < y.id ? -1 : 1)).map((c) => JSON.stringify([c.id, c.hidden, how(c.cells), c.engagements.map((e) => [e.id, how(e.cells)]), c.people.map((x) => [x.id, how(x.cells)])]));
    };
    // Company 3 aside: the admin on Pro left a fix on it above, theirs alone to see until one more agrees.
    if (p !== "pro") {
      const [a, m] = [await cells(tok("adm", p), true), await cells(tok("mem", p), false)];
      check(`${p}: and the table opens what that member's opens (${a.length} companies)`, a.length > 20 && a.join() === m.join(), a.map((x, i) => [x, m[i]]).filter(([x, y]) => x !== y).slice(0, 1));
    }
  }
  // The other ways a record is read: one company sent after an action, the About texts, and Hiring now's own records.
  const parts = async (k: string, as: boolean) => {
    const ids = seed.companies.slice(20, 28).map((c) => pub(c.id));
    const how = (c: { id: string; hidden?: boolean; cells: object; engagements: { id: string; cells: object }[] }) => { const st = (x: object) => Object.entries(x).map(([f, y]) => `${f}:${(y as { s: string }).s}`); return [c.id, !!c.hidden, st(c.cells), c.engagements.map((e) => [e.id, st(e.cells)])]; };
    const sent = (await t.viewPatch(k, ids, { asMember: as }))!;
    const about = (await t.aboutCells(k, ids, { asMember: as }))!.about;
    const recs = (await t.memberRecs(k, { asMember: as }))!;
    const list = [...recs.base].map(([id, rec]) => recs.own.get(id) ?? recs.shown(id, rec));
    return { sent: JSON.stringify([!!sent.me.admin, "reported" in sent, sent.companies.map(how)]), about: JSON.stringify(ids.map((id) => [id, about[id]?.s])), recs: JSON.stringify([recs.free, recs.named, list.filter((c) => ids.includes(c.id)).map(how)]) };
  };
  const [pa, pm, pw] = [await parts(tok("adm", "free"), true), await parts(tok("mem", "free"), false), await parts(tok("adm", "free"), false)];
  for (const k of ["sent", "about", "recs"] as const) check(`free: ${{ sent: "what an action sends back", about: "the About texts", recs: "Hiring now's records" }[k]} as a member are that member's`, pa[k] === pm[k], [pa[k].slice(0, 300), pm[k].slice(0, 300)]);
  check("the check can tell: the admin view's own differ", pw.sent !== pm.sent && pw.recs !== pm.recs, [pw.sent.slice(0, 200), pw.recs.slice(0, 200)]);
  check("the check can tell: the admin view's prices are its own", differs > 0, differs);

  /* 4. their own account, as a member */
  const b4 = await state();
  const own = tok("adm", "free");
  const mine = await act(own, { type: "unlock", entity: "company", id: pub("c_t20"), field: "identity" }, true);
  const fol = await act(own, { type: "follow", companyId: pub("c_t20"), on: true }, true);
  const save = await act(own, ui3Action({ ui3Save: { id: pub("c_t21"), on: true } }), true);
  s = await state();
  const spent = (x: S, id: string) => x.ledger.filter((l) => l.memberId === id).reduce((n, l) => n + l.delta, 0);
  check("their own unlock works, and they pay for it as a member does", mine.status === 200 && s.unlocks["c_t20.identity"]?.includes("m_adm_free") && spent(b4, "m_adm_free") - spent(s, "m_adm_free") === 3, [mine.j.message ?? mine.j.error, spent(b4, "m_adm_free") - spent(s, "m_adm_free")]);
  check("their own follow works", fol.status === 200 && s.follows["m_adm_free"]?.includes("c_t20"), fol.j.error);
  check("their own save works", save.status === 200 && JSON.stringify(s.profiles["m_adm_free"]).includes(pub("c_t21")), save.j);
  check("no one else's credits, unlocks, follows or facts moved", others(s) === others(b4));

  /* 5. the admin view, as before */
  const go = async (name: string, a: unknown, ok: (x: S) => boolean) => { const r = await act(ADMIN, a, false); check(`admin view: ${name}`, r.status === 200 && ok(await state()), r.j.error ?? r.j.message); };
  await go("a fix is the value for everyone at once", { type: "fix", ...fact(4), value: "Fintech" }, (x) => x.values["c_t4.industry"].value === "Fintech" && x.values["c_t4.industry"].by === "m_adm_pro");
  await go("a report settled", { type: "review", ...fact(2), decision: "remove" }, (x) => x.values["c_t2.industry"]?.status !== "reported");
  await go("a fact taken off", { type: "adminRemove", ...fact(1) }, (x) => x.values["c_t1.industry"]?.status !== "live");
  await go("names switched off", { type: "names", op: "show", on: false }, (x) => !!x.names?.hide);
  await go("everything a member added taken off", { type: "adminRemoveMember", memberId: pub("m_mem_pro") }, (x) => x.values["c_t5.industry"]?.status !== "live" && x.values["c_t6.industry"]?.status !== "live");
  const jobs = await send(jobsRoute.POST as never, "/api/table/jobs", ADMIN, { op: "cadence", job: "x" }, false);
  const radar = await send(radarRoute.POST as never, "/api/radar", ADMIN, { op: "x" }, false);
  check("admin view: the automatic jobs and Crystal Ball's send are reached", jobs.status === 400 && radar.status === 400, [jobs, radar]);
  const closed = await acc({ op: "close", confirm: true, memberId: pub("m_mem_none") }, false);
  check("admin view: another member's account closes", closed.status === 200 && !!(await state()).closures?.["m_mem_none"], closed);
  const back = await acc({ op: "restore", memberId: pub("m_mem_none") }, false);
  check("admin view: and comes back", back.status === 200 && !(await state()).closures?.["m_mem_none"], back);

  /* 6. their own ways in, before and after Hiring now as a member */
  const paths = await import("../lib/paths");
  const ways = await import("../lib/paths/ways");
  const hiringRoute = await import("../app/api/hiring/route");
  // The same file of thirty connections for the admin and the member on Free: people Merlin has no record of, at companies locked on that plan.
  const file = Array.from({ length: 30 }, (_, i) => ({ f: "Conn", l: `Ownmade${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcd"[Math.floor(i / 26)]}`, c: NAME(i), p: ["CEO", "VP Sales", "CFO"][i % 3], d: ago(100).slice(0, 10), u: `conn-own-${i}` }));
  await mutate((x) => void ((x as unknown as { paths: unknown }).paths = Object.fromEntries(["m_adm_free", "m_mem_free"].map((id) => [id, { linkedin: { at: ago(5), skipped: 0, rows: file } }]))));
  const get = async (k: string, at: string, as: boolean) => (await hiringRoute.GET(new NextRequest(`${BASE}${at}`, { headers: { "x-forwarded-for": "203.0.113.77", cookie: `rn_table=${k}${as ? "; rn_as_member=1" : ""}` } }) as never)).json();
  const seen = async (k: string, as: boolean) => {
    const page = (await get(k, "/api/hiring?n=50", as)) as { rows: { co: { id: string }; warm: number }[] };
    const role = (await get(k, `/api/hiring?company=${pub("c_t1")}`, as)) as { ways: { n: number; rows: unknown[] } };
    return { rows: page.rows.length, warm: page.rows.filter((r) => r.warm > 0).map((r) => r.co.id).sort(), role: [role.ways.n, role.ways.rows.length] };
  };
  const mineNow = async () => {
    const p = (await paths.pathsView(own)) as { counts: object; lockedWays: number };
    const w = (await ways.warmView(own)) as { rows: { name: string | null }[]; lockedWays: number };
    return { "ways in": Object.keys(p.counts).length, held: p.lockedWays, companies: w.rows.length, named: w.rows.filter((r) => r.name).length, "held on Warm paths": w.lockedWays };
  };
  const like = await seen(tok("mem", "free"), false);
  const asOne = await seen(own, true);
  const first = await mineNow();
  check("Hiring now as a member reads the ways in of every company on it", like.rows > 5 && asOne.rows === like.rows && asOne.warm.length > 5 && asOne.role[0] > 0, [asOne, like]);
  check("then their own Ways in and Warm paths are theirs: every company named, nothing held back", first["ways in"] > 25 && !first.held && first.companies > 25 && first.named === first.companies && !first["held on Warm paths"], first);
  // Another member's save: what is carried on to the newer state is still theirs.
  await mutate((x) => void (x.follows = { ...x.follows, m_mem_trial: ["c_t9"] }));
  check("  and so they stay after another member's save", JSON.stringify(await mineNow()) === JSON.stringify(first), first);
  // The other way round: their own pages read first, on a state nobody has asked about.
  await put(7, "m_mem_trial");
  const again = await mineNow();
  await seen(own, true);
  check("their own pages first, then Hiring now as a member, then their own again: the same", JSON.stringify(again) === JSON.stringify(first) && JSON.stringify(await mineNow()) === JSON.stringify(first), again);
  check("the check can tell: their own view of Hiring now opens more", JSON.stringify((await seen(own, false)).role) !== JSON.stringify(like.role), like.role);
}

main()
  .catch((e) => { failures++; console.log(`FAIL threw: ${e?.stack ?? e}`); })
  .finally(() => { rmSync(dir, { recursive: true, force: true }); console.log(`\n${passes} passed, ${failures} failed`); process.exit(failures ? 1 : 0); });
