/**
 * "Build it with Claude or ChatGPT" on Money's first step (RN_MONEY_BUILD, lib/moneyBuild.ts, the connector's draft_my_clients).
 *
 *   npx tsx scripts/test-money-build.mts                                       the first four parts, no build and no server
 *   npm run build && BUILD_PORT=4910 npx tsx scripts/test-money-build.mts      and the built app in a browser
 *
 *  1. What the tool takes: only what was said, read as Money's boxes read it. A part that can't be read is said back, never guessed.
 *  2. Drafts only: no total, chart, headline, client or company on Merlin has one of them before Keep, and Keep and Undo do what they say.
 *  3. Private: no other member, admin, export or log has a name or a price of it, and closing the account deletes it.
 *  4. The switch: off, no tool, page, answer or row; with "owner", the owner's alone. The words never ask an app to look anywhere.
 *  5. The screens, at 1440 and 390.
 *
 * Every person, company and price is made up.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const dir = mkdtempSync(path.join(tmpdir(), "rn-money-build-"));
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-28T15:00:00Z");
const TODAY = "2026-12-28";
const iso = (ms: number) => new Date(ms).toISOString();
const real = Date;
globalThis.Date = class extends real {
  constructor(...a: Any[]) {
    if (a.length) super(...(a as []));
    else super(NOW);
  }
  static now() {
    return NOW;
  }
} as DateConstructor;

const people = [
  { id: "mem_owner", name: "Priya Raman", email: "priya.build@example.com" },
  { id: "mem_vera", name: "Vera Tran", email: "vera@tranadvisory.example" },
  { id: "mem_renee", name: "Renee Oduya", email: "renee.build@example.com" },
].map((m) => ({ ...m, title: "Fractional CRO", token: `tok-${m.id}-build` }));
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(NOW - 60 * DAY), members: people, companies: [{ id: "c_nor", fields: { name: "Norwood Dental", website: "norwooddental.example", industry: "Health Care" } }], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {}, seen: {}, members: [],
    profiles: Object.fromEntries(people.map((m) => [m.id, { onboarded: true, function: "Sales", title: m.title }])),
    // Everyone's trial is long over: they are on Free.
    billing: { members: Object.fromEntries(people.map((m) => [m.id, { trialStartedAt: iso(NOW - 90 * DAY), trialEndsAt: iso(NOW - 69 * DAY) }])), events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ID_SECRET: "test-id-secret-moneybuild",
  RN_ADMIN_EMAILS: "priya.build@example.com", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_moneybuild", STRIPE_WEBHOOK_SECRET: "whsec_test_moneybuild", STRIPE_PRICE_MONTH: "price_month_build", STRIPE_PRICE_YEAR: "price_year_build",
  RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_MONEY_BUILD: "1",
});
for (const k of ["RN_MONEY_SOW", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_GOOGLE", "ANTHROPIC_API_KEY", "RN_AI_DRAFTS"]) delete process.env[k];

const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    if (!/^(?:PASS|FAIL| {5}saw)/.test(line)) logged.push(line);
    if (k === "log" || process.env.SHOW_LOG) was(...a);
  };
}
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, saw?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok && saw !== undefined) console.log(`     saw ${(typeof saw === "string" ? saw : JSON.stringify(saw))?.slice(0, 900)}`);
};
const is = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const { knownTold, readTold } = await import("../lib/moneyTold");
const own = { people: ["Vera Tran"], firms: ["Tran Advisory"] };

/* ---------- 1: what it takes ---------- */
{
  const one = (c: object) => readTold({ clients: [{ client: "Kestrel Bio", ...c }] }, { own, today: TODAY });
  const { id: _i, ...x } = one({ website: "www.kestrelbio.example/about", pays_a_month: "$2,500", signed_until: "2027-03-31", notice_days: 30, paying_since: "2026-04" }).drafts[0] as Any;
  is("all of it", x, { name: "Kestrel Bio", site: "kestrelbio.example", term: { kind: "retainer", cents: 250000, until: "2027-03-31", notice: 30, start: "2026-04-01" }, told: {}, rows: [], asks: [] });
  is("a name alone is a draft, with nothing filled in", one({}), { drafts: [{ name: "Kestrel Bio", term: { kind: "retainer" }, told: {}, rows: [], asks: [] }], amounts: [], left: [] });
  is("month to month, a month as its last day, no notice", [one({ signed_until: "Month to month" }).drafts[0].told, one({ signed_until: "2027-03" }).drafts[0].term.until, one({ notice_days: 0 }).drafts[0].term.notice], [{ monthly: true }, "2027-03-31", 0]);
  is("a price by the year is told by the month", one({ pays_a_month: "$30,000 a year" }).drafts[0].term.cents, 250000);
  for (const [what, c, words] of [
    ["another currency", { pays_a_month: "€2,500" }, /US dollars a month/],
    ["a price by the hour", { pays_a_month: "$200 an hour" }, /US dollars a month/],
    ["a day that has passed", { signed_until: "2026-06-30" }, /has passed\. Ask the member/],
    ["a day nobody can read", { signed_until: "soon" }, /can't be read/],
    ["a notice nobody can read", { notice_days: "a while" }, /number of days/],
  ] as const) {
    const r = one(c);
    check(`${what}: left out and said back, and the client is still a draft`, r.drafts.length === 1 && JSON.stringify(r.drafts[0].term) === '{"kind":"retainer"}' && r.left.length === 1 && words.test(r.left[0]), r);
  }
  is("the member is not their own client", readTold({ clients: [{ client: "Tran Advisory LLC" }] }, { own, today: TODAY }), { drafts: [], amounts: [], left: ["Tran Advisory: that is the member, not a client."] });
  is("one client twice is one draft, as it was said last", readTold({ clients: [{ client: "Kestrel Bio", pays_a_month: 1000 }, { client: "Kestrel Bio, Inc.", pays_a_month: 2000 }] }, { own, today: TODAY }).drafts.map((d) => d.term.cents), [200000]);
  // What was earned, month by month.
  const paid = (earned: object[], c: object = {}) => readTold({ clients: [{ client: "Kestrel Bio", ...c, earned }] }, { own, today: TODAY });
  const inv = { month: "2026-06", amount: "$750", source: "Invoice 1042" };
  is("an amount with its month and source, and no draft of a client", paid([inv]), { drafts: [], amounts: [{ name: "Kestrel Bio", month: "2026-06", cents: 75000, source: "Invoice 1042" }], left: [] });
  is("with what they pay now: both", ((x) => [x.drafts.length, x.amounts.length])(paid([inv], { pays_a_month: 2500 })), [1, 1]);
  is("$0 is an amount", paid([{ ...inv, amount: 0 }]).amounts.map((a) => a.cents), [0]);
  is("the same invoice sent twice is one amount, as it was sent last", paid([inv, { ...inv, amount: 900 }]).amounts.map((a) => a.cents), [90000]);
  is("two invoices in one month are both paid, and both named", paid([inv, { ...inv, amount: 900, source: "Invoice 1050" }]).amounts.map((a) => [a.cents, a.source]), [[165000, "Invoice 1042, Invoice 1050"]]);
  is("where a client's draft came from is kept with it; nothing said, nothing kept", [one({ source: "Agreement, March 2026" }).drafts[0].told, one({ source: " " }).drafts[0].told], [{ source: "Agreement, March 2026" }, {}]);
  for (const [what, e, words] of [
    ["no source", { ...inv, source: "  " }, /no source/],
    ["a month to come", { ...inv, month: "2027-01" }, /not started/],
    ["three years ago", { ...inv, month: "2024-06" }, /too long ago/],
    ["an amount nobody can read", { ...inv, amount: "a lot" }, /can't be read as US dollars/],
    ["a month nobody can read", { ...inv, month: "soon" }, /can't be read/],
  ] as const) {
    const x = paid([e]);
    check(`${what}: no amount, and said back`, !x.amounts.length && !x.drafts.length && x.left.length === 1 && words.test(x.left[0]), x);
  }
  for (const [what, e] of [["an unknown field", { ...inv, member: "mem_owner" }], ["no source at all", { month: "2026-06", amount: 750 }]] as const) {
    let no = "";
    try { paid([e]); } catch (x) { no = String((x as Error).message); }
    check(`${what} refuses the call`, /Nothing was saved/.test(no), no);
  }
  const on = [{ name: "Kestrel Bio, Inc.", terms: [{ id: "t", kind: "retainer" as const, cents: 250000, until: "2027-03-31", notice: 30 }] }];
  is("the same as on the list is known; another price is not", [{ pays_a_month: 2500 }, { pays_a_month: 2500, notice_days: 30 }, {}, { pays_a_month: 3000 }, { signed_until: "month to month" }].map((c) => knownTold(on, one(c).drafts[0])), [true, true, true, false, false]);
}

/* ---------- 2: drafts only ---------- */
const t = await import("../lib/table");
const Store = await import("../lib/moneyStore");
const { makeServer } = await import("../lib/mcp/server");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { NextRequest } = await import("next/server");
const T = t.tableInternals;
const tok = (id: string) => people.find((p) => p.id === id)!.token;
const agent = async (id: string, app = "Claude") => {
  const server = makeServer({ member: (await t.memberById(id))!, origin: "https://post.example.com", app });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "qa-money-build", version: "1" });
  await client.connect(a);
  const call = async (args: Record<string, unknown>, name = "draft_my_clients") => {
    const r = (await client.callTool({ name, arguments: args })) as Any;
    const text = r.content?.[0]?.text ?? "";
    let out: Any = {};
    try {
      out = JSON.parse(text);
    } catch {
      /* words */
    }
    return { text, out, isError: !!r.isError };
  };
  return { client, call, tools: (await client.listTools()).tools as Any[] };
};
const page = async (id = "mem_vera") => (await Store.moneyFor(tok(id), { today: TODAY }))! as Any;
const tap = async (op: object, id = "mem_vera") => (await Store.moneyTap(tok(id), { ...op, today: TODAY }))! as Any;
/** Everything on the page a number or a client can stand in: all of it but the drafts themselves. */
const counted = ({ told: _t, source, ...p }: Any) => JSON.stringify({ ...p, source: { ...source, drafts: 0 } });
const NAMES = /Norwood|Pinecrest|Kestrel|Quillfeather|7,?531|2,?460/;
const PAYS = [
  { client: "Norwood Dental", website: "norwooddental.example", pays_a_month: "$7,531", signed_until: "2027-03-31", notice_days: 30, source: "Agreement 88, Google Drive" },
  { client: "Pinecrest Labs", pays_a_month: 2460, signed_until: "month to month" },
  { client: "Quillfeather Works", notice_days: 60 },
];
const vera = await agent("mem_vera");
{
  await tap({ op: "addClient", name: "Coppervale Health", term: { kind: "retainer", amount: "$4,000", start: "2026-10-01", until: "2027-06-30", notice: 30 } });
  await tap({ op: "setGoal", amount: "$12,000" });
  const before = counted(await page());
  const cos = JSON.stringify((await t.loadState()).companies ?? null);
  const r = await vera.call({ clients: PAYS });
  check("three clients: three drafts, on Free, for no credits", !r.isError && r.out.saved_as_drafts === 3 && r.out.drafts[2].still_missing.join("|") === "what they pay a month|until when they are signed", r.text);
  check("...and the app is told that nothing counts yet", /Saved as drafts only.*Nothing counts until they do/.test(r.out.next), r.out.next);
  const p = await page();
  is("the page has them apart, with whom they are from", [p.told.words, p.told.drafts.map((d: Any) => [d.name, d.from, d.app]), p.drafts, p.draftsWords], ["3 drafts from Claude", PAYS.map((c) => [c.client, "app", "Claude"]), [], null]);
  check("before Keep: no number, month, client, headline or move has one of them", counted(p) === before && !NAMES.test(counted(p)), counted(p).slice(0, 400));
  is("...and no company is added to Merlin", JSON.stringify((await t.loadState()).companies ?? null), cos);
  const again = await vera.call({ clients: [{ ...PAYS[1], pays_a_month: 2500 }] });
  is("said again: it takes the place of its own draft", [again.out.saved_as_drafts, (await page()).told.drafts.map((d: Any) => [d.name, d.term.cents ?? 0])], [1, [["Norwood Dental", 753100], ["Quillfeather Works", 0], ["Pinecrest Labs", 250000]]]);

  const [nor, qui, pin] = (await page()).told.drafts;
  is("the draft says where it came from, on the page and to the app", [nor.told.source, r.out.drafts[0].source, r.out.drafts[1].source], ["Agreement 88, Google Drive", "Agreement 88, Google Drive", undefined]);
  const k = await tap({ op: "keepDraft", id: nor.id });
  const whence = async () => JSON.stringify(Object.values((await t.loadState()).money!).map((b: Any) => ({ ...b, taps: 0 }))).includes("Agreement 88");
  check("...and once it is kept nothing on file does, but the Undo of ten minutes", !(await whence()) && !JSON.stringify(k.page).includes("Agreement 88"));
  check("Keep: the client counts, from what was said", k.ok && k.page.clients.some((c: Any) => c.face.name === "Norwood Dental" && /\$7,531/.test(c.pays)) && k.page.told.drafts.length === 2, k.page.clients);
  const u = await tap({ op: "undo", id: k.undo });
  check("Undo: a draft again, in no number", u.ok && counted(u.page) === before && u.page.told.drafts.length === 3, counted(u.page).split(',').filter((x: string, i: number) => x !== before.split(',')[i]).slice(0, 5));
  const k2 = await tap({ op: "keepDraft", id: pin.id, set: { amount: "$2,600", until: "2027-05-31", notice: 15, start: "2026-06-01" } });
  const c2 = (await t.loadState()).money!.mem_vera.clients.find((c) => c.name === "Pinecrest Labs")!;
  is("changed in its boxes first: kept as changed", [k2.ok, c2.from, c2.terms.map((x) => [x.cents, x.until, x.notice, x.start])], [true, "app", [[260000, "2027-05-31", 15, "2026-06-01"]]]);
  const k3 = await tap({ op: "keepDraft", id: qui.id });
  check("no price yet: on the list by name, asked for its pay, and in no number", k3.ok && k3.page.needPay.some((s: Any) => s.face.name === "Quillfeather Works") && k3.page.sum.best === k2.page.sum.best, k3.say);
  {
    const of = async () => ((await page()).needPay.find((s: Any) => s.face.name === "Quillfeather Works") ?? {}).term;
    is("...with the notice that was said, on file, so a reload has it", [await of(), (await t.loadState()).money!.mem_vera.clients.find((c) => c.name === "Quillfeather Works")!.said], [{ notice: 60 }, { notice: 60 }]);
    await vera.call({ clients: [{ client: "Tamsin Rowe Studio", signed_until: "2027-08-31", notice_days: 45, paying_since: "2026-09" }, { client: "Oakhollow Press", signed_until: "month to month" }] });
    const [tam, oak] = ["Tamsin Rowe Studio", "Oakhollow Press"].map((n) => async () => (await page()).told.drafts.find((d: Any) => d.name === n));
    const a = await tap({ op: "keepDraft", id: (await tam()).id });
    const id = a.page.needPay.find((s: Any) => s.face.name === "Tamsin Rowe Studio").id;
    is("kept with no price: its end, notice and start are on file, and in no number", [a.page.needPay.find((s: Any) => s.id === id).term, a.page.sum.best], [{ start: "2026-09-01", until: "2027-08-31", notice: 45 }, k3.page.sum.best]);
    const u = await tap({ op: "undo", id: a.undo });
    check("...Undo: a draft again, all of it", !u.page.needPay.some((s: Any) => s.id === id) && (await tam()).term.until === "2027-08-31" && (await tam()).term.notice === 45);
    const b = await tap({ op: "keepDraft", id: (await tam()).id, set: { until: "2027-09-30" } });
    const c = b.page.needPay.find((s: Any) => s.face.name === "Tamsin Rowe Studio");
    is("...a box changed first is kept as changed", c.term, { start: "2026-09-01", until: "2027-09-30", notice: 45 });
    await vera.call({ clients: [{ client: "Tamsin Rowe Studio", pays_a_month: 1800 }] });
    const d = await tap({ op: "keepDraft", id: (await tam()).id });
    const on = (await t.loadState()).money!.mem_vera.clients.find((x) => x.name === "Tamsin Rowe Studio")!;
    is("...and a price kept later has them in its agreement", [d.ok, on.terms.map((x) => [x.cents, x.start, x.until, x.notice]), on.said], [true, [[180000, "2026-09-01", "2027-09-30", 45]], undefined]);
    await vera.call({ clients: [{ client: "Tamsin Rowe Studio", notice_days: 20 }] });
    await tap({ op: "keepDraft", id: (await tam()).id });
    is("a notice alone, for a client with a price: it goes on their agreement", (await t.loadState()).money!.mem_vera.clients.find((x) => x.name === "Tamsin Rowe Studio")!.terms.map((x) => [x.cents, x.until, x.notice]), [[180000, "2027-09-30", 20]]);
    const m = await tap({ op: "keepDraft", id: (await oak()).id });
    is("month to month is an end that was said too", m.page.needPay.find((s: Any) => s.face.name === "Oakhollow Press").term, { until: null });
    for (const n of ["Tamsin Rowe Studio", "Oakhollow Press"]) await tap({ op: "removeClient", client: (await t.loadState()).money!.mem_vera.clients.find((x) => x.name === n)!.id });
  }
  check("...its company is on Merlin only now, with nobody named beside it", !cos.includes("Quillfeather") && !/mem_vera|Vera/.test(JSON.stringify(((await t.loadState()).companies ?? []).filter((c: Any) => /Quillfeather/.test(JSON.stringify(c))))));
  const had = await vera.call({ clients: [{ client: "Coppervale Health", pays_a_month: 4000 }] });
  is("on the list with the same pay: not drafted again", [had.out.saved_as_drafts, had.out.on_their_list_already], [0, ["Coppervale Health"]]);
  await vera.call({ clients: [{ client: "Coppervale Health", pays_a_month: 5000 }] });
  const cop = (await page()).told.drafts.find((d: Any) => d.name === "Coppervale Health");
  check("another price for a client they have: the row says what it would take the place of", !!cop?.replaces?.words && cop.clientId, cop);
  const off = await tap({ op: "dropDraft", id: cop.id });
  check("Remove: gone, and what they pay is as it was", off.ok && !off.page.told?.drafts.some((d: Any) => d.id === cop.id) && off.page.clients.find((c: Any) => c.face.name === "Coppervale Health").pays.includes("$4,000"));
  const kept = JSON.stringify((await t.loadState()).money);
  for (const [name, args, words] of [
    ["a field for another member", { clients: [{ client: "Kestrel Bio", member: "mem_renee" }] }, /only these fields are taken/],
    ["an email address", { clients: [{ client: "Kestrel Bio", email: "x@example.com" }] }, /only these fields are taken/],
    ["no name", { clients: [{ client: " " }] }, /send the client's name/],
    ["nobody", { clients: [] }, /one entry for each client/],
    ["twenty-one at once", { clients: Array.from({ length: 21 }, (_, i) => ({ client: `Client ${i} Works` })) }, /up to 20 clients/i],
  ] as const) {
    const x = await vera.call(args as Any);
    check(`${name}: refused, and nothing is saved`, x.isError && words.test(x.text) && JSON.stringify((await t.loadState()).money) === kept, x.text);
  }
}

/* ---------- 3: private ---------- */
{
  const all3 = await vera.call({ clients: PAYS });
  is("the same notice again for a client kept with no price: nothing new, so no draft", all3.out.on_their_list_already, ["Quillfeather Works"]);
  await vera.call({ clients: [{ ...PAYS[2], notice_days: 75 }] });
  const s = await t.loadState();
  check("there is a draft to look for", NAMES.test(JSON.stringify(s.money!.mem_vera.drafts)));
  for (const id of ["mem_owner", "mem_renee"]) {
    const p = await page(id);
    const a = await agent(id);
    const tried = await Store.moneyTap(tok(id), { op: "keepDraft", id: s.money!.mem_vera.drafts![0].id, today: TODAY });
    const acc = await a.call({}, "my_account");
    check(`${id}: no page or answer has it, and they can't keep it`, !p.told && !NAMES.test(JSON.stringify(p)) && !tried!.ok && !NAMES.test(acc.text));
    await a.client.close();
  }
  const admin = await t.exportState(tok("mem_owner"));
  check("not in the admin export", !!admin && !/\b753100\b|Norwood Dental.*retainer|drafts/.test(JSON.stringify(admin)));
  const { rowsIn } = await import("../lib/mcp/log");
  const log = JSON.stringify(rowsIn(s, "mem_vera"));
  check("the log of what Claude did names no client and no pay", log.includes("draft_my_clients") && !NAMES.test(log), log);
  check("no line written to the server's log names one", !NAMES.test(logged.join("\n")), logged.filter((l) => NAMES.test(l)).slice(0, 2));
  const later = Store.pageOf(await t.loadSeed(), s, (await t.memberById("mem_vera"))!, NOW + 15 * DAY) as Any;
  check("a draft nobody checked is gone after 14 days", !later.told);
}

/* ---------- 3b: amounts for Earned ---------- */
{
  const ren = await agent("mem_renee");
  const pg = () => page("mem_renee");
  const act = (op: object) => tap(op, "mem_renee");
  await act({ op: "addClient", name: "Coppervale Health", term: { kind: "retainer", amount: "$4,000", start: "2026-10-01", until: "2027-06-30", notice: 30 } });
  const cop = (await pg()).clients[0].id;
  await act({ op: "setEarned", cells: [{ row: cop, month: "2026-11", amount: "4500" }] });
  const row = (p: Any, name: string) => p.earned.years[0].rows.find((r: Any) => (r.face?.name ?? "other") === name);
  const nums = ({ source: _s, earned: e, ...p }: Any) => JSON.stringify([p, e.cents, e.years.map((y: Any) => [y.cents, y.rows.filter((r: Any) => !r.unknown && (r.cents || r.payer)).map(({ heard: _h, ...r }: Any) => r)])]);
  const before = nums(await pg());
  const cos = JSON.stringify((await t.loadState()).companies ?? null);
  const at = (month: string, amount: number, source = "Invoice 1042") => ({ month, amount, source });
  const send = { clients: [{ client: "Coppervale Health", earned: [at("2026-08", 3_871), at("2026-10", 4_000), at("2026-11", 3_872), at("2026-12", 4_100)] }, { client: "Juniper Field", earned: [at("2026-01", 2_000), at("2026-02", 2_000)] }] };
  const r = await ren.call(send);
  check("six amounts saved as suggestions, and said back with where each is from", !r.isError && r.out.saved_as_suggested_amounts === 6 && r.out.saved_as_drafts === 0 && r.out.amounts[0].source === "Invoice 1042" && /Nothing counts until they do/.test(r.out.next), r.text);
  let p = await pg();
  check("none is in a number, a row of money or a month ahead", nums(p) === before && !p.told, nums(p).slice(0, 300));
  is("...and no company is added to Merlin", JSON.stringify((await t.loadState()).companies ?? null), cos);
  is("beside its month; the very amount that is there already is not asked about", row(p, "Coppervale Health").heard.map((h: Any) => h?.cents ?? null).slice(7), [387100, null, null, 387200, 410000]);
  is("a name on no list is a row of its own, to add or match", [row(p, "Juniper Field").unknown, row(p, "Juniper Field").cents], [true, 0]);
  is("one tap takes the ones that are sure: not a typed month, not a stranger", [p.earned.years[0].heard.words, p.earned.years[0].heard.use.length, p.earned.years[0].heard.all.length, p.earned.years[0].heard.app], ["4 suggested amounts", 2, 5, "Claude"]);
  check("no other member has them", !/Juniper|3872/.test(JSON.stringify(await page("mem_owner"))));
  check("no log names them", !/Juniper|3,?87[12]/.test(JSON.stringify((await t.loadState()).connector ?? {})) && !/Juniper|3,?87[12]/.test(logged.join("\n")));
  const all = p.earned.years[0].heard.all;
  const typed = row(p, "Coppervale Health").heard[10].id;
  let a = await act({ op: "useHeard", ids: all });
  is("Use these amounts: the typed month stays as typed", [a.ok, row(a.page, "Coppervale Health").typed.slice(7), row(a.page, "Coppervale Health").heard[10].cents], [true, [387100, null, null, 450000, 410000], 387200]);
  is("...no agreement and no price changed", [a.page.now, a.page.clients[0].pays], [JSON.parse(before)[0].now, JSON.parse(before)[0].clients[0].pays]);
  a = await act({ op: "undo", id: a.undo });
  check("Undo: suggestions again", a.ok && nums(a.page) === before && a.page.earned.years[0].heard.all.length === 5, a.say);
  a = await act({ op: "useHeard", ids: [typed], over: true });
  is("a typed month is replaced only by its own tap", row(a.page, "Coppervale Health").typed[10], 387200);
  const june = row(a.page, "Juniper Field").heard.flatMap((h: Any) => (h ? [h.id] : []));
  is("a stranger can't be used", (await act({ op: "useHeard", ids: june })).ok, false);
  a = await act({ op: "matchHeard", ids: june, row: cop });
  is("matched to a client: in that row, still only suggested", [row(a.page, "Juniper Field"), row(a.page, "Coppervale Health").heard.slice(0, 2).map((h: Any) => h.cents), row(a.page, "Coppervale Health").typed[0]], [undefined, [200000, 200000], null]);
  a = await act({ op: "undo", id: a.undo });
  {
    // Matched to a row that has an amount for that very month, the same one even: the page offers both together, and drops neither.
    const jun = { client: "Juniper Field", earned: [at("2026-11", 3_872, "Invoice 7"), at("2026-08", 129, "Invoice 8")] };
    await ren.call({ clients: [jun, { client: "Coppervale Health", earned: [at("2026-08", 3_871)] }] });
    const ids = (await t.loadState()).money!.mem_renee.heard!.filter((x) => x.name === "Juniper Field" && ["2026-08", "2026-11"].includes(x.month)).map((x) => x.id);
    const m = await act({ op: "matchHeard", ids, row: cop });
    const [aug, nov] = [7, 10].map((i) => row(m.page, "Coppervale Health").heard[i]);
    is("matched to a row with an amount for the same month: both together are offered", [nov.cents, nov.sum], [387200, 774400]);
    const twoIn = aug ? [aug.cents, aug.sum, aug.ids.length] : null;
    const u = await act({ op: "useHeard", ids: aug.ids });
    is("two suggestions for one month of one row are one amount, and one tap takes both", [u.ok, twoIn, row(u.page, "Coppervale Health").typed[7], u.say], [true, [row(m.page, "Coppervale Health").typed[7] === null ? 400000 : 12900, row(m.page, "Coppervale Health").typed[7] === null ? undefined : 400000, row(m.page, "Coppervale Health").typed[7] === null ? 2 : 1], row(m.page, "Coppervale Health").typed[7] === null ? 400000 : row(m.page, "Coppervale Health").typed[7], "1 amount added."]);
    await act({ op: "undo", id: u.undo });
    await act({ op: "undo", id: m.undo });
    await act({ op: "dropHeard", ids: (await t.loadState()).money!.mem_renee.heard!.filter((x) => x.source === "Invoice 7" || x.source === "Invoice 8" || (x.month === "2026-08" && x.cents === 387100)).map((x) => x.id) });
  }
  {
    // Matched to a client whose agreement has that month: "Use these amounts" leaves it for its own card, which offers both.
    await ren.call({ clients: [{ client: "Juniper Field", earned: [at("2026-12", 900, "Invoice 9"), at("2026-11", 40, "Invoice 9")] }] });
    const ids = (await t.loadState()).money!.mem_renee.heard!.filter((x) => x.source === "Invoice 9").map((x) => x.id);
    await act({ op: "dropHeard", ids: (await t.loadState()).money!.mem_renee.heard!.filter((x) => x.name !== "Juniper Field" && x.month === "2026-12").map((x) => x.id) });
    const total = (await pg()).earned.cents;
    const m = await act({ op: "matchHeard", ids, row: cop });
    const cell = row(m.page, "Coppervale Health").heard[11];
    is("matched beside an agreement: both together are offered, and the one tap for many has neither", [cell.cents, cell.sum, m.page.earned.years[0].heard.use.some((x: string) => ids.includes(x)), m.page.earned.cents], [90000, 490000, false, total]);
    const none = await act({ op: "useHeard", ids });
    is("...sent all the same, it takes none, and the year's total stays", [none.ok, (await pg()).earned.cents], [false, m.page.earned.cents]);
    const both = await act({ op: "setEarned", cells: [{ row: cop, month: "2026-12", amount: cell.sum / 100 }] });
    is("...its card, both: $4,900, and nothing left to ask there", [row(both.page, "Coppervale Health").typed[11], row(both.page, "Coppervale Health").heard?.[11] ?? null], [490000, null]);
    await act({ op: "undo", id: both.undo });
    const one = await act({ op: "useHeard", ids: cell.ids, over: true });
    is("...its card, that one instead: $900", row(one.page, "Coppervale Health").typed[11], 90000);
    await act({ op: "undo", id: one.undo });
    await act({ op: "undo", id: m.undo });
    await act({ op: "dropHeard", ids });
  }
  a = await act({ op: "addPayer", name: "Juniper Field" });
  is("added: a row that is no client, with its amounts to check", [row(a.page, "Juniper Field").payer, row(a.page, "Juniper Field").heard[1].cents, a.page.clients.length], [true, 200000, 1]);
  a = await act({ op: "dropHeard", ids: [june[0]] });
  is("one cell refused, the next stays", row(a.page, "Juniper Field").heard.slice(0, 2).map((h: Any) => h?.cents ?? null), [null, 200000]);
  a = await act({ op: "setEarned", cells: [{ row: row(a.page, "Juniper Field").id, month: "2026-02", amount: "1900" }] });
  is("typed over: the suggestion is answered", [row(a.page, "Juniper Field").heard, row(a.page, "Juniper Field").typed[1]], [undefined, 190000]);
  const again = await ren.call({ clients: [{ client: "Coppervale Health", earned: [at("2026-08", 3_900)] }] });
  is("sent again: in place of what waited for that month", [again.out.saved_as_suggested_amounts, (await t.loadState()).money!.mem_renee.heard!.filter((x) => x.month === "2026-08").map((x) => x.cents)], [1, [390000]]);
  delete process.env.RN_MONEY_BUILD;
  p = await pg();
  check("the switch off: none on the page", !p.earned.years[0].heard && !p.source.heard && !p.source.build);
  await act({ op: "setGoal", amount: "$9,000" });
  process.env.RN_MONEY_BUILD = "1";
  check("...and on again they are still there", !!(await pg()).earned.years[0].heard);
  const later = Store.pageOf(await t.loadSeed(), await t.loadState(), (await t.memberById("mem_renee"))!, NOW + 15 * DAY) as Any;
  check("gone after 14 days", !later.earned.years.some((y: Any) => y.heard));
  await ren.client.close();
}

/* ---------- 4: the switch, and the words ---------- */
{
  const { AGENT_TOOLS } = await import("../lib/mcp/agentTools");
  const { ROUTING } = await import("../lib/mcp/routing");
  const { BUILD } = await import("../lib/moneyWords");
  const tool = vera.tools.find((x) => x.name === "draft_my_clients");
  const words = [JSON.stringify(tool), BUILD.line, JSON.stringify(ROUTING.draft_my_clients)].join("\n");
  // The member's own request says where to look. The tool takes that, and never asks for it.
  const ASKED = "what the member told you or asked you to look up";
  check("the tool takes what the member told it or asked it to look up, with where it is from, asks only for what is missing, and only drafts", words.includes(`Send ${ASKED}`) && /say in source where it comes from/.test(words) && /Ask the member only for what is still missing/.test(words) && !/First ask/.test(words) && /never guess/.test(words) && /DRAFTS only/.test(words));
  const bare = words.replace(ASKED, "").replace("for what you looked up", "").replace("when the member asked you to look it up", "");
  check("...and never to look in memory, past chats, files, mail or a calendar", !/memor|histor|past chat|previous|earlier conversation|files?\b|document|SOW|email(?! address)|calendar|search|look (?:in|through|up)|what you (?:already )?know/i.test(bare), bare.match(/memor|histor|past chat|previous|files?\b|document|SOW|calendar|search|look (?:in|through|up)/i)?.[0]);
  check("no source, no amount: the tool says so", /never an amount with no source/.test(words) && /Never an estimate/.test(words));
  check("the member's own requests may name what they connected, and ask where each came from; the tool never names it", [BUILD.say, BUILD.fillSay(2026)].every((x) => /Google Drive and Granola/.test(x) && /where each (?:amount )?came from/.test(x) && /Save them as drafts/.test(x)) && !/Google Drive|Granola/.test(words));
  check("the request for the list asks the member only what is missing", /Ask me only what is missing\./.test(BUILD.say) && !/Ask me who/.test(BUILD.say));
  check("no em dash", !/[—–]/.test(words + BUILD.fillSay(2026)));
  is("not read only, not destructive, inside Merlin alone", [tool.annotations.readOnlyHint, tool.annotations.destructiveHint, tool.annotations.openWorldHint], [false, false, false]);
  check("on Agent access with its own switch", AGENT_TOOLS.some((x) => x.tool === "draft_my_clients" && x.group === "add" && x.needs === "build"));

  const { GET } = await import("../app/api/money/build/route");
  const agentRoute = await import("../app/api/agent/route");
  const get = async (h: Any, url: string, id: string | null) => {
    const r = await h(new NextRequest(`https://post.example.com${url}`, { headers: { ...(id ? { cookie: `rn_table=${tok(id)}` } : {}), "x-forwarded-for": "198.51.100.7" } }));
    return { status: r.status, body: (await r.json()) as Any };
  };
  is("the page asks which one is connected and what waits", await get(GET, "/api/money/build", "mem_vera"), { status: 200, body: { claude: false, chatgpt: false, amounts: null, drafts: 3, words: "3 drafts from Claude" } });
  is("signed out: nothing", (await get(GET, "/api/money/build", null)).status, 401);
  const sees = async (id: string) => {
    const a = await agent(id);
    const on = [a.tools.some((x) => x.name === "draft_my_clients"), (await get(agentRoute.GET, "/api/agent", id)).body.view.tools.some((x: Any) => x.key === "draft_my_clients"), (await get(GET, "/api/money/build", id)).status === 200];
    await a.client.close();
    return on;
  };
  is("on: the tool, its switch and the page", await sees("mem_vera"), [true, true, true]);
  delete process.env.RN_MONEY_BUILD;
  is("off: none of them", await sees("mem_vera"), [false, false, false]);
  const off = await page();
  check("...and a draft saved before is nowhere on the page", !off.told && !off.source.build && !off.start.ways.build && !(off.source.drafts as Any[]).length && !off.draftsWords);
  process.env.RN_MONEY_BUILD = "1";
  is("on again: it is still there", (await page()).told.drafts.length, 3);
  Object.assign(process.env, { RN_PIPE2: "owner", RN_MONEY: "owner", RN_BI: "owner", RN_MONEY_BUILD: "owner" });
  is("for the owner first: theirs", await sees("mem_owner"), [true, true, true]);
  is("...and no other member's", await sees("mem_vera"), [false, false, false]);
  Object.assign(process.env, { RN_PIPE2: "1", RN_MONEY: "1", RN_BI: "1", RN_MONEY_BUILD: "1" });
  await vera.client.close();
  await T.mutate((s, sd) => T.purgeMember(s, sd, "mem_vera", iso(NOW)));
  // The whole file, once the change is on the disk. The price as its own number: ids are random, and four digits of it turn up in one.
  await t.saved();
  const disk = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).money;
  check("closing the account deletes the drafts with the rest of Money", !(await t.loadState()).money?.mem_vera && !!disk.mem_renee && !disk.mem_vera && !/\b753100\b/.test(JSON.stringify(disk)), Object.keys(disk));
}
rmSync(dir, { recursive: true, force: true });
globalThis.Date = real;

/* ---------- 5: the screens ---------- */
const PORT = Number(process.env.BUILD_PORT);
if (PORT) {
  const { WORLDS, client } = await import("./moneyWorlds.mts");
  const { chromium, moneyApp } = await import("./moneyApp.mts");
  const { moneyMember } = await import("./moneyWorld.mts");
  const two = () => ({ ...WORLDS.bare(), today: TODAY, clients: [client("Coppervale Health", { cents: 400000, start: "2026-10-01", until: "2027-06-30", then: "monthly", notice: 30 })], goal: [{ from: "2026-12", cents: 1200000 }] });
  Object.assign(WORLDS, { buildone: two, buildtwo: two, buildnone: two, buildearn: two, buildearn2: two, buildkeep: two, buildmatch: two });
  const draft = (id: string, name: string, term: object, told: object = {}) => ({ id, at: `${TODAY}T14:00:00.000Z`, from: "app", app: "Claude", name, term: { kind: "retainer", ...term }, told, rows: [], asks: [] });
  const three = [draft("sd_a", "Norwood Dental", { cents: 250000, until: "2027-03-31", notice: 30 }, { source: "Agreement, March 2026, Google Drive" }), draft("sd_b", "Pinecrest Labs", { cents: 150000 }, { monthly: true }), draft("sd_c", "Kestrel Bio", {})];
  const br = await chromium().launch();
  const app = await moneyApp(br, PORT, TODAY, ["buildone", "buildtwo", "buildnone", "buildearn", "buildearn2", "buildkeep", "buildmatch"], { RN_BI: "1", RN_MONEY_BUILD: "1", RN_MONEY_SOW: "0" }, (d: string) => {
    const f = path.join(d, "intel.json");
    const s = JSON.parse(readFileSync(f, "utf8"));
    for (const k of ["buildone", "buildtwo"]) s.money[moneyMember(k)].drafts = three;
    const amount = (id: string, name: string, month: string, dollars: number) => ({ id, at: `${TODAY}T14:00:00.000Z`, app: "Claude", name, month, cents: dollars * 100, source: "Invoice 1042, Google Drive" });
    for (const k of ["buildearn", "buildearn2"]) {
      const b = s.money[moneyMember(k)];
      b.heard = [amount("sa_1", "Coppervale Health", "2026-08", 3750), amount("sa_2", "Coppervale Health", "2026-11", 3900), amount("sa_3", "Coppervale Health", "2026-12", 4100), amount("sa_4", "Coppervale Health", "2026-09", 3750), amount("sa_5", "Juniper Field", "2026-01", 2000)];
      b.got = { [`${b.clients[0].id}|2026-11`]: 450000 };
      (s.moneyAim ??= {})[moneyMember(k)] = { setup: { step: 3, done: true } };
    }
    s.money[moneyMember("buildkeep")].drafts = [draft("sd_d", "Tamsin Rowe Studio", { until: "2027-08-31", notice: 45, start: "2026-09-01" }), three[0]];
    s.money[moneyMember("buildmatch")].heard = [{ ...amount("sa_6", "Juniper Field", "2026-11", 900), row: s.money[moneyMember("buildmatch")].clients[0].id }];
    for (const k of ["buildkeep", "buildmatch"]) (s.moneyAim ??= {})[moneyMember(k)] = { setup: { step: 3, done: true } };
    // The first visit is over for the second member.
    (s.moneyAim ??= {})[moneyMember("buildtwo")] = { setup: { step: 3, done: true } };
    writeFileSync(f, JSON.stringify(s));
  });
  const shots = process.env.SHOTS;
  try {
    const money = async (k: string, w: number) => {
      const p = await app.open(k, w, { money: false });
      if (w > 600) await p.setViewportSize({ width: w, height: 900 });
      await p.waitForTimeout(900);
      const no = p.getByRole("button", { name: "Not now" });
      if (await no.isVisible()) await no.click();
      await p.locator('.u3-half[data-half="money"]:visible, .pn-tabs button[data-tab="money"]:visible, .bi-halves button:text-is("Money"):visible').first().click();
      await p.waitForTimeout(700);
      return p;
    };
    const shot = async (p: Any, n: string) => shots && (await p.waitForTimeout(300), await p.screenshot({ path: path.join(shots, `${n}.png`), fullPage: p.viewportSize()!.width < 600 }));
    const wide = async (p: Any, n: string) => check(`${n}: nothing wider than the page`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    for (const w of [1440, 390]) {
      const p = await money("buildnone", w);
      await p.getByRole("button", { name: "Add a client", exact: false }).first().click();
      await p.locator('[data-way="build"]').click();
      await p.getByRole("heading", { name: "Let Claude or ChatGPT start your list." }).waitFor();
      await p.getByText("Connect the one you use").waitFor();
      check(`${w}: what to say, word for word, and both to connect`, (await p.locator(".bi-say").innerText()) === "Help me add my active clients to Merlin. Look in my agreements, Google Drive and Granola for what I earn monthly from each, their start date, until when they are signed and their notice. Say where each came from. Ask me only what is missing. Save them as drafts in Merlin." && (await p.getByRole("button", { name: "Connect Claude" }).count()) === 1 && (await p.getByRole("button", { name: "Connect ChatGPT" }).count()) === 1);
      await shot(p, `build-say-${w}`);
      await wide(p, `the words at ${w}`);
      await p.context().close();
    }
    {
      const p = await money("buildtwo", 390);
      await p.locator("[data-told]").click();
      await p.locator('[data-drafts="3"]').waitFor();
      await shot(p, "build-drafts-390");
      await wide(p, "the drafts at 390");
      await p.context().close();
    }
    const p = await money("buildtwo", 1440);
    check("Money says what waits", /3 drafts from Claude/.test(await p.locator("[data-told]").innerText()));
    await shot(p, "build-home-1440");
    await p.locator("[data-told]").click();
    await p.locator('[data-drafts="3"]').waitFor();
    await shot(p, "build-drafts-1440");
    await wide(p, "the drafts at 1440");
    const chart = () => p.locator('[aria-label="Your next 12 months"]').innerText();
    check("the chart has none of them", !/Norwood|Pinecrest|Kestrel/.test(await chart()));
    const nor = p.locator('[data-draft="sd_a"] button.bi-who');
    await nor.hover();
    const from = p.locator("[data-from]");
    await from.waitFor();
    check("a draft says where it came from", /Agreement, March 2026, Google Drive\s*From Claude/.test(await from.innerText()), await from.innerText());
    await shot(p, "build-from-1440");
    await p.mouse.move(5, 5);
    await from.waitFor({ state: "detached" });
    await nor.focus();
    check("...with the keyboard too", (await from.count()) === 1);
    await nor.blur();
    check("...and one with nothing said has nothing to open", (await p.locator('[data-draft="sd_b"] button.bi-who').count()) === 0);
    const boxed = p.locator('[data-draft="sd_b"]');
    await boxed.locator("input").fill("$1,750");
    await boxed.getByRole("button", { name: "Keep Pinecrest Labs" }).click();
    await p.locator('[data-drafts="2"]').waitFor();
    check("a price changed in its box, then Keep: that price counts, and the rest still wait", /Pinecrest/.test(await chart()) && !/Norwood/.test(await chart()) && /\$1,750/.test(await chart()), await chart());
    await p.getByRole("button", { name: "Keep both" }).click();
    await p.locator("[data-drafts]").waitFor({ state: "detached" });
    // The page has both at once; the message comes with the server's answer, and until then the one before it (its Undo is Pinecrest's) stays.
    await p.getByText("2 clients added.").first().waitFor({ timeout: 15_000 }).catch(() => {});
    check("Keep both: both are clients, and Kestrel asks for its pay", /Norwood/.test(await chart()) && (await p.getByLabel("Earned monthly from Kestrel Bio").inputValue()) === "");
    check("...said once, with one Undo", (await p.getByRole("button", { name: "Undo" }).count()) === 1 && /2 clients added\./.test(await p.locator("body").innerText()), await p.getByText("2 clients added.").evaluateAll((all: Element[]) => all.map((x) => x.outerHTML.slice(0, 160))));
    await shot(p, "build-kept-1440");
    await p.getByRole("button", { name: "Undo" }).click();
    await p.locator('[data-drafts="2"]').waitFor();
    check("Undo: both are drafts again, in no number", !/Norwood/.test(await chart()));
    // One that can't be added: the other keeps its Undo, and the one that waits is named.
    await p.route("**/api/money", async (r: any) => ((r.request().postData() ?? "").includes('"keepDraft"') && r.request().postData().includes('"sd_c"') ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false, say: "Add a price first." }) }) : r.continue()));
    await p.getByRole("button", { name: "Keep both" }).click();
    await p.locator('[data-drafts="1"]').waitFor();
    const half = p.getByText("1 client added. ").first();
    await half.waitFor({ timeout: 8000 }).catch(() => {});
    check("Keep both, and one can't be added: it says which one waits", /^1 client added\. (Norwood Dental|Kestrel Bio) is still a draft\.$/.test((await half.innerText({ timeout: 2000 }).catch(() => "")).trim()), await p.locator("[role=status], [role=alert]").allInnerTexts());
    await shot(p, "build-half-1440");
    await p.unroute("**/api/money");
    await p.getByRole("button", { name: "Undo" }).click();
    await p.locator('[data-drafts="2"]').waitFor();
    check("...and Undo takes back the one that was", true);
    await p.getByRole("button", { name: "Remove all" }).click();
    await p.locator("[data-build]").waitFor();
    check("Remove all: the way in is there again", (await p.getByRole("button", { name: "Build it for me" }).count()) === 1);
    await shot(p, "build-card-1440");
    for (const w of [1440, 390]) {
      const p = await money(w > 600 ? "buildearn" : "buildearn2", w);
      check(`${w}: Money says what waits`, /4 suggested amounts/.test(await p.locator("[data-heard]").first().innerText()));
      await p.locator("button[data-heard]").click();
      await p.locator(".bi-earned").waitFor();
      const sum = async () => (await p.locator(".bi-earned header b").first().innerText()).trim();
      const was = await sum();
      is(`${w}: the two ways in, with their logos`, [await p.getByRole("button", { name: "Fill in with Claude" }).count(), await p.getByRole("button", { name: "Fill in with ChatGPT" }).count()], [1, 1]);
      await shot(p, `fill-grid-${w}`);
      await wide(p, `the sheet with suggestions at ${w}`);
      if (w > 600) {
        const cell = p.getByLabel("Coppervale Health, August");
        await cell.hover();
        const tip = p.locator("[data-tip]");
        await tip.waitFor();
        check("an amount says where it is from", /\$3,750[\s\S]*Invoice 1042[\s\S]*From Claude/.test(await tip.innerText()), await tip.innerText());
        await shot(p, "fill-tip-1440");
        await tip.getByRole("button", { name: "Remove", exact: true }).click();
        await p.locator('section[data-heard="4"]').waitFor();
        is("refused: gone, and the sum is as it was", [await cell.inputValue(), await sum()], ["", was]);
        await p.getByLabel("Coppervale Health, November").hover();
        check("a typed month shows its own amount, and can take the other", (await p.getByLabel("Coppervale Health, November").inputValue()) === "4,500" && (await tip.getByRole("button", { name: "Use $3,900" }).count()) === 1);
        await p.mouse.move(5, 5);
        await p.getByRole("button", { name: "Use these amounts" }).click();
        await p.waitForTimeout(500);
        check("used: in the sum, and the typed month stays", (await sum()) !== was && (await p.getByLabel("Coppervale Health, December").inputValue()) === "4,100" && (await p.getByLabel("Coppervale Health, November").inputValue()) === "4,500", await sum());
        await p.getByRole("button", { name: "Add or match" }).click();
        await p.locator("[data-who]").waitFor();
        await shot(p, "fill-who-1440");
        await p.getByRole("button", { name: "Add as new" }).click();
        await p.getByLabel("Juniper Field, January").and(p.locator("input")).waitFor();
        await p.getByRole("button", { name: "Use these amounts" }).click();
        await p.waitForTimeout(500);
        is("added, then used: a row like the others", await p.locator('tr:has-text("Juniper Field") td.t').innerText(), "$2,000");
        await p.getByRole("button", { name: "Fill in with ChatGPT" }).click();
        await p.getByRole("heading", { name: "Fill in with ChatGPT" }).waitFor();
        check("what to paste, for that one alone", /^Fill in what I earned in 2026 on Merlin\./.test(await p.locator(".bi-say").innerText()) && (await p.getByRole("button", { name: "Connect ChatGPT" }).count()) === 1 && (await p.getByRole("button", { name: "Connect Claude" }).count()) === 0);
        await shot(p, "fill-say-1440");
      } else {
        await p.locator('tr:has-text("Coppervale Health") .bi-who').click();
        await p.getByLabel("Coppervale Health, August").click();
        await p.locator("[data-tip]").waitFor();
        await shot(p, "fill-open-390");
        await wide(p, "a client's months with suggestions at 390");
      }
      await p.context().close();
    }
    {
      const boxes = (p: Any) => Promise.all(["Tamsin Rowe Studio contract end", "Notice Tamsin Rowe Studio gives to opt out", "Start date for Tamsin Rowe Studio"].map((l) => p.getByLabel(l).inputValue()));
      const open = async () => {
        const p = await money("buildkeep", 1440);
        await p.locator("[data-told]").click();
        await p.locator("[data-drafts]").waitFor();
        return p;
      };
      let p = await open();
      await p.getByRole("button", { name: "Keep Tamsin Rowe Studio" }).click();
      await p.locator('[data-draft="sd_d"]').waitFor({ state: "detached" });
      await p.context().close();
      p = await open();
      is("a draft kept with no price, on another visit: its end, notice and start are in its boxes", await boxes(p), ["2027-08-31", "45", "2026-09"]);
      await shot(p, "keep-noprice-1440");
      await p.getByLabel("Earned monthly from Tamsin Rowe Studio").fill("$1,800");
      await p.getByLabel("Earned monthly from Tamsin Rowe Studio").blur();
      await p.waitForTimeout(900);
      is("...and stay there once it has its price", await boxes(p), ["2027-08-31", "45", "2026-09"]);
      await p.context().close();
    }
    {
      const p = await money("buildmatch", 1440);
      await p.locator("button[data-heard]").click();
      await p.locator(".bi-earned").waitFor();
      const words = await p.locator("section[data-heard]").innerText();
      check("a matched amount beside an agreement: no one tap for it", (await p.getByRole("button", { name: "Use these amounts" }).count()) === 0, words);
      check("...and its line says it is for a month that has an amount", /1 suggestion for a month with an amount/.test(words), words);
      const cell = p.getByLabel("Coppervale Health, November");
      await cell.hover();
      const tip = p.locator("[data-tip]");
      await tip.waitFor();
      is("...its card offers both, and that one instead", [await tip.getByRole("button", { name: "Make it $4,900" }).count(), await tip.getByRole("button", { name: "Use $900" }).count()], [1, 1]);
      await shot(p, "match-card-1440");
      await tip.getByRole("button", { name: "Make it $4,900" }).click();
      await p.waitForTimeout(600);
      is("...both, tapped", await cell.inputValue(), "4,900");
      await p.context().close();
    }
    is("nothing broke in a page or on the server", app.errors, []);
  } catch (e) {
    check("the walk", false, String((e as Error).stack).slice(0, 900));
  } finally {
    await app.stop();
    await br.close();
  }
}
console.log(`${failed ? "FAIL" : "ok"} money-build: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
