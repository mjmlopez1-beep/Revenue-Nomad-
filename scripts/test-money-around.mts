/**
 * Money and everything around it, on the real record and the real route: who a note to a client greets and whose voice it is in, a rate
 * nobody should see, what goes out with the page, Undo over a newer change in the Pipeline, a client who left found again two weeks
 * later, fifteen other places that must read the same to the letter with a member's Money and without it, the server's log, and one
 * busy member beside everyone else. Every expected answer is written by hand. Made-up names only.
 * No server, no browser. npx tsx scripts/test-money-around.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
type Any = any;
const say = console.log.bind(console);
const logged: string[] = [];
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++, say(`FAIL  ${name}${got === undefined ? "" : `: ${JSON.stringify(got)?.slice(0, 330)}`}`);
};
const RealDate = Date;
let clock = RealDate.UTC(2027, 0, 4, 15, 0);
class TestDate extends RealDate {
  constructor(...a: any[]) {
    if (a.length) super(...(a as [number]));
    else super(clock);
  }
  static now() {
    return clock;
  }
}
globalThis.Date = TestDate as DateConstructor;
const DAY = 86_400_000;
const iso = (ms = clock) => new RealDate(ms).toISOString();
const WHO: Record<string, string> = { VERA: "Vera Tran", DANA: "Dana Whitfield", ADMIN: "Ada Moneymade" };
const all = Object.keys(WHO);
const TOK = Object.fromEntries(all.map((k) => [k, `tok-money-${k.toLowerCase()}-0001`]));
const ID = Object.fromEntries(all.map((k) => [k, `mem_money_${k.toLowerCase()}`]));
const CO: Record<string, [string, string]> = { copper: ["c_mocoppervale", "Coppervale Health"], norwood: ["c_monorwooddnt", "Norwood Dental"], lark: ["c_molarkfield", "Larkfield Energy"], juniper: ["c_mojuniperfld", "Juniper Field"] };
const site = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;
const dir = mkdtempSync(path.join(tmpdir(), "rn-money-around-"));
writeFileSync(`${dir}/intel-seed.json`, JSON.stringify({ builtAt: iso(clock - 100 * DAY), members: all.map((k) => ({ id: ID[k], name: WHO[k], email: `money-${k.toLowerCase()}@example.com`, title: "Fractional CRO", token: TOK[k] })), companies: Object.values(CO).map(([id, name]) => ({ id, fields: { name, website: site(name), industry: "SaaS", employees: "51-200", hq: "Denver, CO" } })), engagements: [{ id: "e_mojuniper", companyId: CO.juniper[0], verified: true, fields: { source: "Member", operator: WHO.VERA, role: "Fractional CRO", function: "Sales", type: "Fractional", status: "Active", start: "2026-09", end: "Ongoing" } }], contacts: [] }));
const pro = { proUntil: "2029-01-01T00:00:00.000Z", paidSince: iso(clock - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(clock - 90 * DAY), trialEndsAt: iso(clock - 76 * DAY) };
writeFileSync(`${dir}/intel.json`, JSON.stringify({ ledger: [], values: {}, unlocks: {}, seen: Object.fromEntries(all.map((k) => [ID[k], iso(clock - DAY)])), profiles: Object.fromEntries(all.map((k) => [ID[k], { ...(k === "DANA" ? { function: "Marketing", title: "Fractional CMO" } : { function: "Sales", title: "Fractional CRO" }), onboarded: true, fractionals: true, icp: ICP }])), zones: Object.fromEntries(all.map((k) => [ID[k], "America/New_York"])), billing: { members: Object.fromEntries(all.map((k) => [ID[k], pro])), events: [], payments: [], ended: [] } }));
Object.assign(process.env, worldEnv(dir), { RN_ADMIN_EMAILS: "money-admin@example.com" });
for (const k of [...WORLD_UNSET, "RN_MONEY_SOW", "RN_MONEY_SKY"]) delete process.env[k];
process.env.RN_PIPE2 = process.env.RN_MONEY = "1";
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const T = await import("../lib/table");
const PA = await import("../lib/pipelineActions");
const S = await import("../lib/moneyStore");
const R = await import("../app/api/money/route");
const { NextRequest } = await import("next/server");
const I = T.tableInternals;
const tap = async (op: Any, who = "VERA"): Promise<Any> => S.moneyTap(TOK[who], op);
const ok = async (op: Any, who = "VERA"): Promise<Any> => {
  const r = await tap(op, who);
  if (!r?.ok) throw new Error(`${op.op} was refused: ${r?.say}`);
  return r;
};
const page = async (who = "VERA"): Promise<Any> => S.moneyFor(TOK[who], {});
const put = (book: Any, deals: Any[] = [], who = "VERA") =>
  I.mutate((s: Any) => {
    (s.money ??= {})[ID[who]] = JSON.parse(JSON.stringify(book));
    (s.pipeline ??= {})[ID[who]] = { entries: JSON.parse(JSON.stringify(deals)), intros: [] };
  });
const deal = (id: string, companyId: string, stage: string, to: Any, o: Any = {}, on = clock - 9 * DAY): Any => ({ id, companyId, stage, createdAt: iso(on - 9 * DAY), channel: "email", to, source: "record", dates: { sent: iso(on - 9 * DAY), [stage]: iso(on) }, via: { [stage]: "you" }, due: "2027-01-12", follow: 0, lastOut: iso(on), seen: { seats: [] }, notes: [], log: [], updatedAt: iso(on), ...o });
const entry = async (id: string) => (await T.loadState()).pipeline[ID.VERA].entries.find((e: Any) => e.id === id);
const norwood = (o: Any = {}) => ({ id: "c1", name: "Norwood Dental", companyId: CO.norwood[0], from: "typed", at: iso(clock - DAY), terms: [{ id: "t1", kind: "retainer", cents: 400_000, start: "2026-10-14", next: "2027-01-14", notice: 30 }], ...o });
const MARCUS = { name: "Marcus Bell", role: "CFO", decides: true };
const greets = async () => {
  const { plan } = await ok({ op: "renewalPlan", client: "c1", choice: "raise" });
  if (!plan.note) throw new Error("no note");
  return plan.note.body.split("\n")[0];
};

/* ---------- who a note greets ---------- */
await put({ clients: [norwood()] }, [deal("d_copper", CO.copper[0], "proposal", MARCUS)]);
check("a note to Norwood Dental never greets the buyer of another deal", !/Marcus/.test(await greets()), await greets());
await put({ clients: [norwood({ dealId: "d_nor" })] }, [deal("d_nor", CO.norwood[0], "won", { name: "Dana Whitfield", role: "Fractional CRO", memberId: ID.DANA })]);
check("...nor another fractional, who made the intro", !/Dana/.test(await greets()), await greets());
await put({ clients: [norwood({ dealId: "d_nor" })] }, [deal("d_nor", CO.norwood[0], "won", MARCUS)]);
check("...and it greets the one who decides there", /Marcus/.test(await greets()), await greets());

{
  // Dana signs off "Cheers," with her full name. Vera has saved nothing: her note is the plain one, before and after.
  const body = async () => (await ok({ op: "renewalPlan", client: "c1", choice: "raise" })).plan.note.body as string;
  const plain = await body();
  const V = await import("../lib/voice");
  const dana = { ...V.NEUTRAL_VOICE, greeting: "Hello {first},", signoff: "Cheers,", name: "full", at: iso(), by: "you" };
  await I.mutate((s: Any) => void ((s.voice ??= {})[ID.DANA] = dana));
  check("a note is never written in another member's voice", (await body()) === plain && !/Cheers/.test(plain), (await body()).split("\n").slice(-3));
  await I.mutate((s: Any) => void (s.voice[ID.VERA] = { ...dana, signoff: "Warmly," }));
  check("...and in the member's own, once they saved one", /Warmly,\n+Vera Tran$/.test((await body()).trim()), (await body()).split("\n").slice(-3));
  await I.mutate((s: Any) => void (delete s.voice[ID.VERA], delete s.voice[ID.DANA]));
}

/* ---------- a seat of theirs, and a rate nobody should see ---------- */
{
  const rate = (value: Any) => I.mutate((s: Any) => void (value ? (s.values["e_mojuniper.rate"] = value) : delete s.values["e_mojuniper.rate"]));
  const offered = async () => ((await page()).needPay ?? []).find((x: Any) => x.face.name === "Juniper Field");
  check("a seat of theirs with no rate on file: asked about, with no pay offered", !!(await offered()) && !(await offered()).term?.amount, await offered());
  await rate({ value: "$9,000/mo", by: ID.DANA, at: iso(), status: "reported" });
  check("a rate members reported as wrong, hidden everywhere, is not offered as their pay", !(await offered()).term?.amount && !JSON.stringify(await page()).includes("9,000"), await offered());
  await rate({ value: "$9,000/mo", by: ID.DANA, at: iso(), status: "live" });
  check("...on file for everyone: it is", (await offered()).term?.amount === 9000, await offered());
  await rate(null);
}

/* ---------- what goes out with a page ---------- */
await put({ clients: [norwood({ terms: [{ id: "t1", kind: "retainer", cents: 400_000, start: "2026-10-14", next: "2027-01-14", notice: 30, won: "inner-won-0001", saw: "inner-saw-0001", paper: "inner-paper-0001" }, { id: "mt_gone", deal: "gone", kind: "retainer", cents: 777_700, start: "2026-10-14", notice: 30, revoked: true }] })], drafts: [{ id: "dr1", at: iso(), from: "sow", companyId: CO.juniper[0], key: "secret-file-key-0001", file: "A signed SOW.pdf", name: "Juniper Field", term: { kind: "retainer", cents: 650_000, start: "2027-02-01" }, rows: [], asks: [] }] });
{
  const said = JSON.stringify(await page());
  check("no internal company id and no file key goes out with the page", said.includes("Juniper Field") && !Object.values(CO).some(([id]) => said.includes(id)) && !said.includes("secret-file-key-0001"), [Object.values(CO).filter(([id]) => said.includes(id)).map(([id]) => id), said.includes("secret-file-key-0001"), said.includes("Juniper Field")]);
  check("...nor a mark Money keeps for itself, nor an agreement whose signature was taken back", !/inner-|"revoked"|7,777|777700/.test(said), said.match(/.{40}(inner-|"revoked"|7,777|777700)/)?.[0]);
}

/* ---------- a deal signed, then changed in the Pipeline, then Undo ---------- */
await put({ clients: [] }, [deal("d_lark", CO.lark[0], "proposal", MARCUS, { value: { amount: 12000, per: "month" }, start: "2027-02", months: 6 })]);
{
  const signed = await ok({ op: "wonTerms", deal: "d_lark", signed: true, term: { then: "monthly", notice: 30 } });
  clock += 60_000;
  // The buyer asked for a lower price: changed on the deal's own page.
  await PA.performPipeline(TOK.VERA, { type: "pipeline.won", id: "d_lark", pricing: "monthly", rate: 10000, start: "2027-02", months: 6 } as never);
  clock += 60_000;
  const r = await tap({ op: "undo", id: signed.undo });
  const e = await entry("d_lark");
  check("Undo of 'They signed' never wipes a newer change to that deal", !r.ok && e.stage === "won" && e.won?.rate === 10_000, [r.ok, r.say, e.stage, e.won?.rate]);
}

/* ---------- They signed, then the paper itself comes back signed, then Undo ---------- */
await put({ clients: [] }, [deal("d_lark", CO.lark[0], "proposal", MARCUS, { value: { amount: 12000, per: "month" }, start: "2027-02", months: 6 })]);
{
  const { proposalToPipeline } = await import("../lib/proposals/pipelineHook.ts");
  const signed = await ok({ op: "wonTerms", deal: "d_lark", signed: true, term: { then: "monthly", notice: 30 } });
  clock += 60_000;
  await I.mutate((s: Any) => void proposalToPipeline(s, ID.VERA, CO.lark[0], "signed", new Date(clock).toISOString(), { document: { to: null } } as Any));
  clock += 60_000;
  const r = await tap({ op: "undo", id: signed.undo });
  check("Undo of 'They signed' never takes back a signature that arrived since", !r.ok && (await entry("d_lark")).stage === "won", [r.ok, r.say, (await entry("d_lark")).stage]);
}

/* ---------- They signed opens no company on Free ---------- */
await put({ clients: [] }, [deal("d_lark", CO.lark[0], "proposal", MARCUS, { value: { amount: 12000, per: "month" }, start: "2027-02", months: 6 })]);
{
  await ok({ op: "wonTerms", deal: "d_lark", signed: true });
  const { pipeline } = await T.loadState();
  const opens = (rec: Any) => T.wonCompanyIds({ pipeline, billing: { members: rec ? { [ID.VERA]: rec } : {} } } as Any, ID.VERA).has(CO.lark[0]);
  const trial = (ago: number) => ({ trialStartedAt: iso(clock - (ago + 14) * DAY), trialEndsAt: iso(clock - ago * DAY) });
  check("They signed, on Free: never on a plan, or a trial that ended ten days ago, opens nothing; in the trial it does", !opens(null) && !opens(trial(10)) && opens(trial(-3)), [opens(null), opens(trial(10)), opens(trial(-3))]);
}

/* ---------- a company taken off the record ---------- */
await put({ clients: [norwood({ companyId: "c_mogonegone" }), { ...norwood(), id: "c2", name: "Kestrel Bio", companyId: undefined, dealId: "d_none" }] }, []);
{
  const p = await page();
  check("a client whose company is no longer on file stays, by the name the member gave, and pays the same", p.clients.length === 2 && p.clients.map((c: Any) => c.face.name).sort().join() === "Kestrel Bio,Norwood Dental" && p.months.every((m: Any) => m.best === 800_000), [p.clients.map((c: Any) => c.face), p.months[0].best]);
  const before = JSON.stringify((await T.loadState()).money[ID.VERA]);
  await S.moneyTick(clock + 40 * DAY);
  check("...and the nightly clean-up leaves every client, price and goal as it was", JSON.stringify((await T.loadState()).money[ID.VERA]) === before, before);
}

/* ---------- they left, and it is changed after the fact, on the server ---------- */
await put({ clients: [norwood()] }, []);
{
  // The page a member sees, and the record (its website is written down on the first save).
  const facts = async () => {
    const { source: _s, ...p } = await page();
    return JSON.stringify([p, (await T.loadState()).money[ID.VERA].clients.map((c: Any) => [c.id, c.name, c.terms, c.leaving ?? null, c.companyId])]);
  };
  clock += 14 * DAY;
  const was = await facts();
  clock -= 14 * DAY;
  await ok({ op: "leaving", client: "c1", day: "2027-01-02" });
  // Two weeks later: far past the ten minutes of Undo.
  clock += 14 * DAY;
  const p2 = (await page()) as Any;
  const there = [...p2.clients, ...(p2.past ?? [])].find((c: Any) => c.id === "c1");
  await tap({ op: "leaving", client: "c1", day: "2027-02-28" });
  const moved = (await T.loadState()).money[ID.VERA].clients[0].leaving;
  await tap({ op: "leaving", client: "c1", day: null });
  check("a client who left can be found two weeks later, given another last day, and brought back as they were", there?.over === true && moved === "2027-02-28" && (await facts()) === was, [there?.over, moved, (await facts()) === was]);
  clock -= 14 * DAY;
}

/* ---------- everywhere else: the same with their Money and without it ---------- */
await put({ clients: [norwood({ terms: [{ id: "t1", kind: "retainer", cents: 1_333_700, notice: 30 }] })], goal: [{ from: "2027-01", cents: 2_000_000 }] }, [deal("d_lark", CO.lark[0], "proposal", MARCUS, { value: { amount: 12000, per: "month" }, start: "2027-02", months: 6 })]);
// Signed in Money at a price typed there.
await ok({ op: "wonTerms", deal: "d_lark", signed: true, term: { amount: "$15,551" } });
{
  const AP = await import("../lib/adminPortal");
  const AM = await import("../lib/adminMembers");
  const F = await import("../lib/fractionals");
  const PE = await import("../lib/peers");
  const X = await import("../lib/mcp/tools");
  const seed = await T.loadSeed();
  const ctx = (who: string) => ({ member: { id: ID[who], token: TOK[who], name: WHO[who] }, base: "https://post.example.com" });
  /** Whoever reads anything but this member's own Money page. A total is as private as the pay behind it, so no list of words will do. */
  const PLACES: [string, () => unknown][] = [
    ["Admin, this member's page", async () => AP.memberDetail(seed, await T.loadState(), ID.VERA)],
    ["Admin, the report", async () => AP.portalReport(seed, await T.loadState())],
    ["Admin, the list of members", async () => AM.membersListOf(seed.members, await T.loadState())],
    ["the admin's table", () => T.buildView(TOK.ADMIN, { fresh: true })],
    ["the download", () => T.exportState()],
    ["another member's table", () => T.buildView(TOK.DANA, { fresh: true })],
    ["another member's Peers", () => PE.peersView(TOK.DANA)],
    ["another member's directory", () => F.fractionalsView(TOK.DANA)],
    ["another member's Money", () => page("DANA")],
    ["the assistant: my account", () => X.myAccount(ctx("VERA"))],
    ["the assistant: my pipeline", () => X.myPipeline(ctx("VERA"))],
    ["the assistant: today's moves", () => X.todaysMoves(ctx("VERA"))],
    ["the assistant: my network", () => X.myNetwork(ctx("VERA"))],
    ["the assistant: my voice", () => X.myVoice(ctx("VERA"))],
    ["their follow-ups", () => PA.dueFollowUpsFor(ID.VERA)],
  ];
  const read = async () => {
    const out: string[] = [];
    // The version of the file goes up with every save: not a word about anyone.
    for (const [, f] of PLACES) out.push(JSON.stringify(await f()).replace(/"version":"[^"]*"/g, ""));
    return out;
  };
  const own = JSON.stringify(await page());
  const withMoney = await read();
  const again = await read();
  await I.mutate((s: Any) => void delete s.money[ID.VERA]);
  const without = await read();
  check("the member's own page says it", own.includes("13,337") && own.includes("15,551") && own.includes("Norwood Dental"));
  const peers = withMoney[PLACES.findIndex(([name]) => name === "another member's Peers")];
  check("...and this member's own card is on the other member's Peers page, so there is something to look at", peers.includes("Vera"), peers.slice(0, 200));
  for (const [i, [name]] of PLACES.entries()) {
    // Read twice the same, or the check itself is no use.
    const at = [...withMoney[i]].findIndex((ch, k) => ch !== without[i][k]);
    check(`${name}: the same to the letter with their Money and without it`, withMoney[i] === again[i] && withMoney[i] === without[i], withMoney[i] === again[i] ? [withMoney[i].slice(Math.max(0, at - 60), at + 60), without[i].slice(Math.max(0, at - 60), at + 60)] : "not the same twice");
  }
}

/* ---------- what the server writes in its log ---------- */
await put({ clients: [] });
{
  const send = (body: unknown) => R.POST(new NextRequest("https://post.example.com/api/money", { method: "POST", headers: { cookie: `rn_table=${TOK.VERA}`, "x-forwarded-for": "198.51.100.9", "content-type": "application/json" }, body: JSON.stringify(body) }));
  logged.length = 0;
  const said = [await send({ op: "addClient", name: "Juniper Field", term: { amount: 13337, notice: 30 } }), await send({ op: "setGoal", amount: 20000 }), await send({ op: "addClient", name: "Juniper Field", term: { amount: "a lot" } })].map((r) => r.status);
  await R.GET(new NextRequest("https://post.example.com/api/money", { headers: { cookie: `rn_table=${TOK.VERA}`, "x-forwarded-for": "198.51.100.9" } }));
  // Taps that work and one that is refused: not a line about any of them, whatever it would say.
  check("Money's taps and its page leave nothing in the server's log", !logged.length, [said, logged.slice(0, 3)]);
}

/* ---------- a busy member and everyone else ---------- */
{
  const post = (who: string) => R.POST(new NextRequest("https://post.example.com/api/money", { method: "POST", headers: { cookie: `rn_table=${TOK[who]}`, "x-forwarded-for": "198.51.100.9", "content-type": "application/json" }, body: JSON.stringify({ op: "clearGoal" }) }));
  let last = 0;
  for (let i = 0; i < 260 && last !== 429; i++) last = (await post("VERA")).status;
  const other = (await post("DANA")).status;
  check("hundreds of taps by one member never make another wait", last === 429 && other === 200, [last, other]);
  const get = async (who: string) => (await R.GET(new NextRequest("https://post.example.com/api/money", { headers: { cookie: `rn_table=${TOK[who]}`, "x-forwarded-for": "198.51.100.9" } }))).status;
  let read = 0;
  for (let i = 0; i < 260 && read !== 429; i++) read = await get("VERA");
  check("...nor do hundreds of page reads", read === 429 && (await get("DANA")) === 200, read);
  // Nobody says how long it is, and it never ends by itself: read to the limit, no further.
  let sent = 0;
  const endless = new ReadableStream({ pull: (c) => (sent > 400 ? c.close() : (sent++, c.enqueue(new Uint8Array(65_536).fill(120)))) }, { highWaterMark: 0 });
  const r = await R.POST(new NextRequest("https://post.example.com/api/money", { method: "POST", headers: { cookie: `rn_table=${TOK.DANA}`, "x-forwarded-for": "198.51.100.9", "content-type": "application/json" }, body: endless, duplex: "half" } as Any));
  check("26 MB with no stated length: refused after the first pieces, never held whole", r.status === 413 && sent < 20, [r.status, sent]);
}
await new Promise((r) => setTimeout(r, 60));
rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
say(`money-around: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
