/**
 * An admin's table put together from shared records (lib/table.ts partsFor, ADMIN_PARTS, openView), and the Pilot metrics
 * read by their own page (GET /api/admin/metrics). No server: the routes' own handlers run in process on a made-up seed
 * in a temporary data dir, with billing live (made-up keys, nothing is ever sent).
 *
 *   npx tsx scripts/test-admin-table.mts      exits 1 on any failure
 *
 *  1. every admin's table (on Pro, on Close, in the trial, on Free, on no plan), as an admin and looking as a member, is the
 *     one built whole for them alone (buildView's `fresh`), after random things done by random members and admins;
 *  2. nothing built for an admin reaches a member: whoever asks first, every member's table is the one built whole for
 *     them, holds no company's name they may not see, and no record of the admins' part;
 *  3. and the other way: a member's table asked first changes nothing an admin sees, and no admin gets a locked record;
 *  4. an admin looking as a member gets a member's table: locks, no review list, no metrics, and leaves nothing behind;
 *  5. the metrics answer admins alone, the same block the table used to carry, and no table a page asks for has it.
 */
import { diceInt } from "./dice.mjs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const dir = mkdtempSync(path.join(tmpdir(), "rn-admin-table-"));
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
const mems = PLANS.map((p, i) => person("mem", p, i + 1));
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
    profiles: Object.fromEntries(members.map((m, i) => [m.id, { onboarded: true, function: FNS[i % 4] }])),
    billing: { members: Object.fromEntries([...admins, ...mems].flatMap((m, i) => { const b = plan[PLANS[i % PLANS.length]]; return b ? [[m.id, b]] : []; })), events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: admins.map((a) => a.email).join(","),
  RN_PUBLIC_URL: "https://admin-table.example.com", RN_ID_SECRET: "admin-table-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_SLOW: "off", RN_SCHEDULER: "0",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_admin_table", STRIPE_WEBHOOK_SECRET: "whsec_test_admin_table", STRIPE_PRICE_MONTH: "price_month_at", STRIPE_PRICE_YEAR: "price_year_at",
  // A made-up seed key, for claim links (Invite to connect). The seed is the JSON above: nothing is ever opened with it.
  RN_INTEL_SEED_KEY: Buffer.from("made-up-admin-table-claim-key-01").toString("base64"),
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
  const { packedViewGzip } = await import("../lib/viewGzip");
  const { unpackView } = await import("../lib/viewWire");
  const { NextRequest } = await import("next/server");
  const metricsRoute = await import("../app/api/admin/metrics/route");
  const tableRoute = await import("../app/api/table/route");
  type V = Awaited<ReturnType<typeof t.buildView>>;
  const pub = t.tableInternals.pubId;
  const act = (tok: string, a: unknown) => t.perform(tok, a as Parameters<typeof t.perform>[1], "https://admin-table.example.com").then(() => true, () => false);
  const mutate = (f: (s: Record<string, unknown>) => void) => t.tableInternals.mutate(f as never);
  const text = (v: unknown) => JSON.stringify(v);
  /** The table as answered, and built whole for that viewer alone, on one state. `metrics` false as every page asks. */
  const pair = async (tok: string, asMember = false, metrics = true): Promise<[V, V]> => {
    for (let i = 0; ; i++) {
      const v = await t.buildView(tok, { asMember, metrics });
      const w = await t.buildView(tok, { asMember, fresh: true });
      if (v.version === w.version || i >= 5) {
        if (!metrics) delete w.admin;
        return [v, w];
      }
    }
  };
  const apart = (v: unknown, w: unknown, at = ""): string => {
    if (!v || !w || typeof v !== "object" || typeof w !== "object") return `${at} ${text(v)?.slice(0, 160)} <> ${text(w)?.slice(0, 160)}`;
    const [a, b] = [v, w] as Record<string, unknown>[];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (text(a[k]) !== text(b[k])) return apart(a[k], b[k], `${at}.${k}`);
    return `${at}: another order`;
  };
  /** The names of companies a table keeps locked, found anywhere in its text but where the trial names them (shownName). */
  const leaked = (v: V, mayName: boolean): string[] => {
    const s = JSON.stringify(v, (k, x) => (mayName && k === "shownName" ? undefined : x));
    return v.companies.filter((c) => c.hidden).flatMap((c) => { const i = idx.get(c.id)!; return s.includes(`${NAME(i)}"`) || s.includes(`zorbleco${i}.example`) || s.includes(`company/zorbleco${i}"`) ? [NAME(i)] : []; });
  };
  const idx = new Map(Array.from({ length: N }, (_, i) => [pub(`c_t${i}`), i] as const));

  /**
   * Where the table answered differs from the one it should be, or null. An admin looking as a member, on a plan that locks: the table
   * built whole for them alone still knows them as an admin in two places (planSees and seatCompanySeen ask identityHidden, which
   * hides nothing from an admin), so a locked company's role can read open there. Their table has always kept it locked, as the same
   * person's does without the admin's rights: each company is that one's, or the one built whole's.
   */
  const off = async (tok: string, asMember: boolean, v: V, w: V): Promise<string | null> => {
    if (text(v) === text(w)) return null;
    if (!asMember) return apart(v, w);
    const list = process.env.RN_ADMIN_EMAILS;
    process.env.RN_ADMIN_EMAILS = "";
    const plain = await t.buildView(tok, { fresh: true });
    process.env.RN_ADMIN_EMAILS = list;
    if (plain.me?.admin || plain.me?.asMember) return "still an admin";
    const by = (x: V) => new Map(x.companies.map((c) => [c.id, text(c)]));
    const [a, b] = [by(w), by(plain)];
    const c = v.companies.find((x) => text(x) !== a.get(x.id) && text(x) !== b.get(x.id));
    if (c) return apart(c, w.companies.find((x) => x.id === c.id));
    // The counts and the order follow the records: all else is the same.
    const rest = ({ companies: _c, stats: _s, ...x }: V) => x;
    return v.companies.length === w.companies.length && text(rest(v)) === text(rest(w)) ? null : apart(rest(v), rest(w));
  };
  /** Every viewer's table against the one built whole, in the order given; and what no one but an admin may get. */
  const sweep = async (label: string, order: { tok: string; asMember: boolean }[]) => {
    const bad: string[] = [];
    const adminRecs = new Set<object>();
    const others = new Set<object>();
    for (const { tok, asMember } of order) {
      const who = `${tok}${asMember ? " as a member" : ""}`;
      const isAdm = tok.startsWith("tok-adm") && !asMember;
      const metrics = order.indexOf(order.find((x) => x.tok === tok && x.asMember === asMember)!) % 2 === 0;
      const [v, w] = await pair(tok, asMember, metrics);
      const why = await off(tok, asMember, v, w);
      if (why) bad.push(`${who}: ${why}`);
      if (isAdm) {
        if (v.companies.some((c) => c.hidden)) bad.push(`${who}: a locked company in an admin's table`);
        if (!!v.admin !== metrics) bad.push(`${who}: metrics ${metrics ? "missing" : "sent"}`);
        if (/-(free|none)-/.test(tok)) for (const c of v.companies) adminRecs.add(c);
      } else {
        for (const c of v.companies) others.add(c);
        if (v.admin || v.reported.length || v.reportedMessages || v.me?.admin) bad.push(`${who}: something only an admin sees`);
        const names = leaked(v, tok.includes("-trial-"));
        if (names.length) bad.push(`${who}: names ${names.slice(0, 3).join(", ")}`);
        if (/-(free|none)-/.test(tok) && !v.companies.some((c) => c.hidden)) bad.push(`${who}: nothing locked`);
      }
      // As the page gets it: packed from shared blocks, each invite with the viewer's own code.
      const c = await t.buildView(tok, { asMember, metrics: false, sharedCodes: true });
      const got = unpackView(JSON.parse(gunzipSync((await packedViewGzip(c)).body).toString("utf8"))) as unknown as V;
      const { admin: _a, ...plain } = w;
      if (text(JSON.parse(text(unpackView(got as never) ?? got))).length < 100) bad.push(`${who}: empty`);
      const inv = (x: V) => x.companies.map((y) => [y.id, y.name, y.hidden, y.engagements.map((e) => e.invite?.path ?? null)]);
      if (c.version === w.version && text(inv(got)) !== text(inv(plain as V))) bad.push(`${who}: packed ${apart(inv(got), inv(plain as V))}`);
      if (text(got).includes("\\u0000")) bad.push(`${who}: the shared viewer's own id in the answer`);
    }
    const both = [...adminRecs].filter((r) => others.has(r)).length;
    if (both) bad.push(`${both} records are in both an admin's own part and a member's table`);
    check(label, !bad.length, bad.slice(0, 6));
  };
  const A = admins.map((m) => ({ tok: m.token, asMember: false }));
  const AM = admins.map((m) => ({ tok: m.token, asMember: true }));
  const M = mems.map((m) => ({ tok: m.token, asMember: false }));

  await sweep("admins ask first: theirs, then every member's, are the tables built whole, and no locked name reaches a member", [...A, ...AM, ...M]);
  await mutate((s) => void ((s.follows as Record<string, string[]>)[mems[0].id] = ["c_t3"]));
  await sweep("members ask first: the same", [...M, ...AM, ...A]);

  /* ---------- whose records are whose ---------- */
  {
    const st = () => ({ open: t.openViewStats(), admin: t.adminViewStats(), shared: t.sharedViewStats(), viewer: t.viewerViewStats() });
    const n = (x: { builds: number; patches: number }) => x.builds + x.patches;
    /** The records made again in the background after a change (warmShared) are done: nothing has moved for a second. */
    const rest = async () => {
      for (let was = ""; was !== text(st()); ) { was = text(st()); await new Promise((r) => setTimeout(r, 1200)); }
      return st();
    };
    const c0 = await rest();
    await act(mems[1].token, { type: "fill", entity: "company", id: pub("c_t9"), field: "ownership", value: "Bootstrapped" });
    let a = await rest();
    check("after a change each kind of records is made again once in the background, from the ones before", n(a.admin) === n(c0.admin) + 1 && n(a.open) === n(c0.open) + 1 && n(a.shared) === n(c0.shared) + 1 && a.admin.builds === c0.admin.builds && a.open.builds === c0.open.builds, [c0, a]);
    for (const m of members) await t.buildView(m.token);
    let b = st();
    check("and every member's and admin's table is put together from them, with none built for one person alone", text(a) === text(b), [a, b]);
    a = st();
    for (const m of admins) await t.buildView(m.token, { asMember: true });
    b = st();
    check("an admin looking as a member reads members' records and builds none", text(a) === text(b), [a, b]);
    // An admin by their address alone: a member who takes the shared viewer's id or email is none.
    check("nobody signs in as the shared viewers", !t.isAdmin({ id: "\u0000admin", name: "\u0000", email: "", title: "", token: "\u0000admin" }) && (await t.memberForToken("\u0000admin")) === null && (await t.memberForToken("\u0000open")) === null && (await t.buildView("\u0000admin")).me === null);
  }

  /* ---------- the routes ---------- */
  {
    const ask = async (h: { GET: (q: InstanceType<typeof NextRequest>) => Promise<Response> }, url: string, tok: string | null, asMember = false) => {
      const cookie = [tok ? `rn_table=${tok}` : "", asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; ");
      const r = await h.GET(new NextRequest(`https://admin-table.example.com${url}`, { headers: { ...(cookie ? { cookie } : {}), "x-forwarded-for": "10.9.8.7" } }));
      const raw = Buffer.from(await r.arrayBuffer());
      const body = raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
      return { status: r.status, cache: r.headers.get("cache-control") ?? "", text: body.toString("utf8"), json: JSON.parse(body.toString("utf8")) as Record<string, unknown> };
    };
    const mr = metricsRoute as unknown as Parameters<typeof ask>[0];
    const tr = tableRoute as unknown as Parameters<typeof ask>[0];
    const [adm, free] = [admins[3].token, mems[3].token];
    // What is live in the process moves between two answers: when each was asked, and how busy it was.
    const still = (x: unknown) => JSON.stringify(x, (k, y) => (k === "usage" || k === "heavy" || k === "errors" || k === "storage" ? undefined : y));
    const m1 = await ask(mr, "/api/admin/metrics", adm);
    const whole = await t.buildView(adm, { fresh: true });
    check("the metrics are the block the table carried", m1.status === 200 && still(m1.json.admin) === still(JSON.parse(text(whole.admin))) && Object.keys(m1.json.admin as object).join() === Object.keys(whole.admin!).join() && m1.json.version === whole.version, apart(m1.json.admin, JSON.parse(text(whole.admin))));
    check("and are never kept by a browser or a proxy", /no-store/.test(m1.cache), m1.cache);
    const others = [await ask(mr, "/api/admin/metrics", free), await ask(mr, "/api/admin/metrics", mems[0].token), await ask(mr, "/api/admin/metrics", null), await ask(mr, "/api/admin/metrics", adm, true), await ask(mr, "/api/admin/metrics?as=member", adm), await ask(mr, "/api/admin/metrics", "\u0001admin")];
    check("members, a visitor and an admin looking as a member are refused, with nothing but why", others.every((x) => x.status === 403 && Object.keys(x.json).join() === "error"), others.map((x) => [x.status, x.text.slice(0, 80)]));
    check("and right after an admin's answer a member's is still refused", (await ask(mr, "/api/admin/metrics", adm)).status === 200 && (await ask(mr, "/api/admin/metrics", free)).status === 403);
    for (const c of ["1", "2"]) {
      const url = `/api/table?compact=${c}`;
      const a1 = await ask(tr, url, adm);
      const f1 = await ask(tr, url, free);
      const a2 = await ask(tr, url, adm, true);
      const a3 = await ask(tr, url, adm);
      const f2 = await ask(tr, url, free);
      const locked = (await t.buildView(free)).companies.filter((x) => x.hidden).map((x) => NAME(idx.get(x.id)!));
      const lockedAsMember = (await t.buildView(adm, { asMember: true })).companies.filter((x) => x.hidden).map((x) => NAME(idx.get(x.id)!));
      const says = (x: { text: string }, names: string[]) => names.filter((n) => x.text.includes(`"${n}"`));
      check(`compact=${c}: an admin's table names every company, with no metrics in it`, a1.status === 200 && says(a1, Array.from({ length: N }, (_, i) => NAME(i))).length === N && !("admin" in a1.json) && !("admin" in a3.json));
      check(`compact=${c}: a member on Free asking between two admins gets no locked name`, locked.length > 10 && !says(f1, locked).length && !says(f2, locked).length && !("admin" in f1.json), says(f1, locked));
      check(`compact=${c}: and neither does the admin looking as a member`, lockedAsMember.length > 10 && !says(a2, lockedAsMember).length && !("admin" in a2.json), says(a2, lockedAsMember));
    }
    // The first screen keeps its table for the page's next ask: never without the metrics for the one that wants them all.
    await ask(tr, `/api/table?first=1&place=${encodeURIComponent("?p=table")}`, adm);
    check("the whole table asked for plainly still has the metrics, after a first screen that left them out", "admin" in (await ask(tr, "/api/table", adm)).json);
  }

  /* ---------- random things by random members and admins ---------- */
  const SEED = Number(process.env.ADMIN_TABLE_SEED ?? Date.now() % 1_000_000);
  const rnd = diceInt(SEED);
  const all = [...A, ...AM, ...M];
  const wrong: string[] = [];
  let done = 0;
  const STEPS = 90;
  for (let i = 0; i < STEPS; i++) {
    const tok = members[rnd(members.length)].token;
    const c = pub(`c_t${rnd(N)}`);
    const other = members[rnd(members.length)].id;
    const me = members.find((m) => m.token === tok)!.id;
    const when = new Date().toISOString();
    const kinds: [string, () => Promise<unknown>][] = [
      ["unlock a company", () => act(tok, { type: "unlock", entity: "company", id: c, field: "identity" })],
      ["add a fact", () => act(tok, { type: "fill", entity: "company", id: c, field: "ownership", value: ["VC-backed", "Bootstrapped", "PE-backed"][rnd(3)] })],
      ["follow", () => act(tok, { type: "follow", companyId: c, on: rnd(3) > 0 })],
      ["confirm", () => act(tok, { type: "verify", entity: "company", id: c, field: rnd(2) ? "industry" : "ownership" })],
      ["report", () => act(tok, { type: "report", entity: "company", id: c, field: rnd(2) ? "industry" : "ownership" })],
      ["buy a seat's fact", () => act(tok, { type: "unlock", entity: "engagement", id: pub(`e_t${rnd(N)}`), field: rnd(2) ? "rate" : "operator" })],
      ["buy an email", () => act(tok, { type: "unlock", entity: "contact", id: pub(`p_t${rnd(N)}`), field: "email" })],
      ["add a person", () => act(tok, { type: "addPerson", companyId: c, person: { name: `Ann Tableq${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + rnd(26))}`, title: "VP Sales" } })],
      ["block", () => mutate((s) => void ((s.blocks ??= {}) as Record<string, string[]>)[me] === undefined && (((s.blocks as Record<string, string[]>)[me]) = [other]))],
      ["open in the trial", () => mutate((s) => { const p = (s.planOpens ??= {}) as Record<string, Record<string, string>>; p[me] = { ...(p[me] ?? {}), [`c_t${rnd(N)}`]: when }; })],
      ["find an email", () => mutate((s) => { const p = (s.finds ??= {}) as Record<string, Record<string, unknown>>; p[me] = { ...(p[me] ?? {}), [`p_t${rnd(N)}`]: { at: when, email: "found@example.com" } }; })],
      ["hide a name", () => act(tok, { type: "settings", nameHidden: rnd(2) === 0 })],
      ["change a plan", () => mutate((s) => { const b = (s.billing as { members: Record<string, unknown> }).members; const p = plan[PLANS[rnd(5)]]; if (p) b[me] = { ...p }; else delete b[me]; })],
      ["time passing", async () => void (skew += 40_000)],
    ];
    const [what, f] = kinds[rnd(kinds.length)];
    if ((await f()) !== false) done++;
    // Asked in an order of its own each time: whoever comes first builds the shared records.
    const order = all.map((x) => [rnd(1_000_000), x] as const).sort((x, y) => x[0] - y[0]).map(([, x]) => x);
    for (const x of order) {
      const [v, w] = await pair(x.tok, x.asMember, rnd(2) === 0 || !x.tok.startsWith("tok-adm"));
      if (!v.admin) delete w.admin;
      const why = await off(x.tok, x.asMember, v, w);
      if (why) wrong.push(`step ${i} (${what} by ${tok}), ${x.tok}${x.asMember ? " as a member" : ""}: ${why}`);
      if (!v.me?.admin && leaked(v, true).length) wrong.push(`step ${i} (${what}), ${x.tok}: a locked name`);
    }
  }
  check(`after each of ${STEPS} random things, every admin's and member's table is the one built whole for them (ADMIN_TABLE_SEED=${SEED})`, !wrong.length && done > STEPS / 2, { done, wrong: wrong.slice(0, 5), n: wrong.length });

  /* ---------- the switch ---------- */
  process.env.RN_OPEN_PART = "0";
  const bad: string[] = [];
  for (const x of [...A, ...AM]) { const [v, w] = await pair(x.tok, x.asMember); const why = await off(x.tok, x.asMember, v, w); if (why) bad.push(`${x.tok}${x.asMember ? " as a member" : ""}: ${why}`); }
  delete process.env.RN_OPEN_PART;
  check("with RN_OPEN_PART=0 each admin's records are their own again, and the tables the same", !bad.length, bad.slice(0, 3));
}
main()
  .catch((e) => check("ran to the end", false, String((e as Error)?.stack ?? e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
