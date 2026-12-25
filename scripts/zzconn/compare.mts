/**
 * The same long list of connector calls in one copy of the code, every answer written down whole; diff.mjs compares two of them.
 *   cd <copy> && node --import tsx <this> --world <folder> --out <file.jsonl> [--n 700] [--seed 1]
 * The clock is a made-up one that moves by the script (the same in every run), and chance is seeded by the call.
 * Members on the trial, Pro and Ultra and an admin go through the real route; Free is refused there while billing is on, so
 * its answers are asked of the tools themselves too (what a Free member's lists say, with everything locked).
 */
import { createHash } from "node:crypto";
import cryptoCjs from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, arg, connWorld, openWorld, planOf, str } from "./world.mts";

const W = str("--world") ? await openWorld(str("--world")) : await connWorld({ companies: arg("--companies", 1500), heavy: 5, li: 3000, about: true });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
Object.assign(process.env, W.env, { RN_GOOGLE: "1", RN_GOOGLE_CLIENT_ID: "made-up", RN_GOOGLE_CLIENT_SECRET: "made-up", RN_GOOGLE_KEY: Buffer.from("made-up-google-key-0000000000001").toString("base64"), RN_KEPT_CHECK_MS: "0" }, JSON.parse(str("--env", "{}")));
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

/* ---------- a clock and dice that are the same in every run ---------- */
const RealDate = Date;
let clock = (W.at ?? RealDate.now()) + 3_600_000;
class ScriptDate extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(clock);
  }
  static now() {
    return clock;
  }
}
(globalThis as any).Date = ScriptDate;
let dice = 1;
/** One run of dice for each kind of draw, all begun again at each step of the script: what one draws never moves another. */
const runs = new Map<string, number>();
const reseed = (n: number) => ((dice = n), runs.clear());
const roll = (kind: string) => {
  let d = runs.get(kind) ?? (dice ^ (kind.length * 2654435761)) >>> 0;
  d = (Math.imul(d ^ (d >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
  runs.set(kind, d);
  return (d ^ (d >>> 17)) >>> 0;
};
Math.random = () => roll("m") / 4294967296;
const realBytes = cryptoCjs.randomBytes;
(cryptoCjs as any).randomBytes = (n: number, cb?: (e: Error | null, b: Buffer) => void) => {
  const b = Buffer.from(Array.from({ length: n }, () => roll("b".repeat(n + 1)) & 255));
  return cb ? cb(null, b) : b;
};
(cryptoCjs as any).randomUUID = () => {
  const h = Array.from({ length: 32 }, () => (roll("uuuu") & 15).toString(16)).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
void realBytes;
syncBuiltinESMExports();

const quiet = console.log;
console.log = (...a: unknown[]) => (/^(leaders:|kept passes|DISK|Fractional firms|state:|loop|slow)/.test(String(a[0])) ? undefined : quiet(...a));
const { connector } = await import("./calls.mts");
const C = await connector();
const L = (x: string) => import(path.join(ROOT, x));
const [T, F, Tools, Jobs, Peers, Ways, Ev, Props, Calls, Gran] = await Promise.all(["lib/table.ts", "lib/tableFields.ts", "lib/mcp/tools.ts", "lib/mcp/jobs.ts", "lib/mcp/peers.ts", "lib/mcp/ways.ts", "lib/mcp/evidence.ts", "lib/mcp/proposals.ts", "lib/mcp/calls.ts", "lib/mcp/granola.ts"].map(L));
await T.loadSeed();
await T.loadState();
const N = W.companies.length;
{
  const seed = JSON.parse(readFileSync(W.seedFile, "utf8"));
  W.peopleIds = seed.contacts.map((x: any) => x.id);
  W.peopleNames = seed.contacts.map((x: any) => x.fields.name);
  W.seatIds = seed.engagements.map((x: any) => x.id);
}
const pub = (id: string) => T.tableInternals.pubId(id) as string;

/* ---------- the calls ---------- */
let r32 = (arg("--seed", 1) * 2654435761) >>> 0;
const rnd = () => ((r32 = (Math.imul(r32 ^ (r32 >>> 13), 0x5bd1e995) + 0x6d2b79f5) >>> 0), (r32 ^ (r32 >>> 16)) >>> 0);
const pick = <T,>(xs: readonly T[]): T => xs[rnd() % xs.length];
const some = <T,>(xs: readonly T[], most = 3): T[] => Array.from(new Set(Array.from({ length: 1 + (rnd() % most) }, () => pick(xs))));
const maybe = (p: number) => rnd() % 100 < p;
const co = (k = rnd() % N) => pub(`c_pf${k}`);
const STATES = ["Texas", "CA", "New York", "Colorado", "Florida, US", "United States", "Austin, TX", "Town 12", "Nowhere at all", "Washington"];
const QUERIES = ["labs", "perfco 12", "Perfco 77 Labs", "sales", "marketing texas", "digital marketing agencies doing $4M - $10M ARR", "SaaS companies in Texas with 11 to 50 employees", "companies that hired a fractional CFO", "health", "zzzz nothing", "town 40", "b2b software", "fintech with 51-200 employees", "veterinary", "companies hiring a fractional CMO now", "fractional"];
const SORTS = ["fit", "newest", "name", "employees", "revenue", "recent_hire"];
const search = (): Record<string, unknown> => {
  const a: Record<string, unknown> = {};
  if (maybe(25)) a.query = pick(QUERIES);
  if (maybe(18)) a.function = pick(F.FUNCTIONS);
  if (maybe(10)) a.function_hired = pick(F.FUNCTIONS);
  if (maybe(14)) a.no_function_yet = pick(F.FUNCTIONS);
  if (maybe(12)) a.hired_function = maybe(50) ? pick(F.FUNCTIONS) : some(F.FUNCTIONS);
  if (maybe(12)) a.hired_within_months = pick([0, 3, 6, 12, 24, 7]);
  if (maybe(10)) a.fractional_friendly = maybe(90);
  if (maybe(10)) a.repeat_hirer = maybe(90);
  if (maybe(10)) a.hiring_now = maybe(90);
  if (maybe(20)) a.industry = some(F.RN_INDUSTRIES);
  if (maybe(8)) a.sells_to = some(F.RN_INDUSTRIES);
  if (maybe(18)) a.employees = some(F.RN_EMPLOYEES);
  if (maybe(20)) a.revenue = some(F.RN_REVENUE);
  if (maybe(12)) a.hq = pick(STATES);
  if (maybe(8)) a.country = pick(["United States", "UK", "Canada", "Atlantis"]);
  if (maybe(8)) a.region = pick(["Texas", "CA", "Ontario", "Narnia"]);
  if (maybe(8)) a.business_model = pick(F.BUSINESS_MODELS);
  if (maybe(5)) a.sales_motion = pick(F.RN_MOTIONS);
  if (maybe(6)) a.deal_size = pick(F.RN_DEAL_SIZES);
  if (maybe(5)) a.sales_cycle = pick(F.RN_SALES_CYCLES);
  if (maybe(5)) a.following = true;
  if (maybe(5)) a.unlocked = true;
  if (maybe(60)) a.sort = pick(SORTS);
  if (maybe(50)) a.limit = pick([1, 2, 3, 5, 10, 25, 40]);
  if (maybe(45)) a.offset = pick([0, 5, 10, 25, 50, 100, 400, 100000]);
  return a;
};
const roles = (): Record<string, unknown> => ({
  ...(maybe(45) ? { function: pick(F.FUNCTIONS) } : {}), ...(maybe(40) ? { since_days: pick([1, 7, 30, 60, 400]) } : {}), ...(maybe(25) ? { industry: some(F.RN_INDUSTRIES) } : {}), ...(maybe(25) ? { employees: some(F.RN_EMPLOYEES) } : {}),
  ...(maybe(20) ? { revenue: some(F.RN_REVENUE) } : {}), ...(maybe(20) ? { hq: pick(STATES) } : {}), ...(maybe(20) ? { fractional_friendly: true } : {}), ...(maybe(40) ? { limit: pick([1, 5, 15, 40]) } : {}),
});
/** The records of the world itself: never one made on the way, so the script asks for the same ones in every run. */
const people = Array.from({ length: 300 }, (_, i) => pub(W.peopleIds[(i * 7) % W.peopleIds.length])), seats = Array.from({ length: 300 }, (_, i) => pub(W.seatIds[(i * 11) % W.seatIds.length]));
/** The read tools, each with how to ask and how often. */
const READS: [string, number, () => unknown][] = [
  ["search_companies", 36, search],
  ["get_company", 9, () => ({ company: maybe(85) ? co() : pick(["Perfco 12 Labs", "perfco12.example", "nobody", ""]) })],
  ["list_open_roles", 9, roles],
  ["rate_benchmarks", 3, () => ({ ...(maybe(70) ? { function: pick(F.FUNCTIONS) } : {}), ...(maybe(40) ? { revenue: pick(["All", ...F.RN_REVENUE]) } : {}) })],
  ["my_account", 5, () => ({})],
  ["alerts", 4, () => ({ action: "list" })],
  ["my_network", 2, () => ({})],
  ["todays_moves", 3, () => ({})],
  ["my_pipeline", 2, () => ({})],
  ["my_voice", 1, () => ({})],
  ["list_peers", 2, () => ({})],
  ["leads_passed_to_me", 1, () => ({})],
  ["pass_lead", 2, () => ({ company_id: co() })],
  ["unlock", 3, () => (people.length && maybe(60) ? { entity: "person", id: pick(people), field: pick(["email", "phone", "name", "everything"]) } : seats.length && maybe(50) ? { entity: "seat", id: pick(seats), field: pick(["seat_holder", "rate", "posting"]) } : { entity: "company", id: co(), field: "identity" })],
  ["ways_in", 4, () => ({ company_id: co() })],
  ["prep_meeting", 3, () => ({ company: co() })],
  ["find_clients", 5, () => ({ ...(maybe(40) ? { function: pick(F.FUNCTIONS) } : {}), ...(maybe(25) ? { industry: some(F.RN_INDUSTRIES) } : {}), ...(maybe(20) ? { employees: some(F.RN_EMPLOYEES) } : {}), ...(maybe(15) ? { revenue: some(F.RN_REVENUE) } : {}), ...(maybe(15) ? { hq: pick(STATES) } : {}), ...(maybe(20) ? { query: pick(QUERIES) } : {}), ...(maybe(40) ? { limit: pick([1, 5, 10]) } : {}) })],
  ["draft_outreach", 3, () => (people.length && maybe(40) ? { person_id: pick(people) } : seats.length && maybe(40) ? { person_id: pick(seats) } : { company: co() })],
  ["weekly_changes", 2, () => ({})],
  ["list_evidence", 1, () => (maybe(50) ? {} : { status: pick(["ready", "draft", "all"]) })],
  ["match_evidence", 2, () => ({ company_id: co() })],
  ["find_company", 2, () => ({ name: pick(["Perfco 77 Labs", "perfco40.example", "Perfco", "Nobody Knows Inc", `Perfco ${rnd() % N} Labs`]) })],
  ["get_proposal_kit", 1, () => ({ company_id: co() })],
  ["list_proposal_templates", 1, () => ({})],
  ["get_proposal", 1, () => ({})],
  ["list_granola_calls", 1, () => ({})],
  ["get_call_pack", 1, () => ({})],
];
const WEIGHT = READS.reduce((n, [, w]) => n + w, 0);
const oneRead = (): [string, unknown] => {
  let k = rnd() % WEIGHT;
  for (const [t, w, f] of READS) if ((k -= w) < 0) return [t, f()];
  return ["my_account", {}];
};
/** Changes between the reads: the member's own through the connector, and somebody else's. */
const oneWrite = (): [string, unknown] =>
  pick<() => [string, unknown]>([
    () => ["follow_company", { company: co(), on: maybe(70) }],
    () => ["add_company_fact", { company: co(), field: pick(["customer_size", "sells_to", "business_model", "ownership"]), value: pick(["SMB", "Enterprise", "B2B", "Marketplace", "Bootstrapped"]) }],
    () => ["alerts", { action: "save", name: `List ${rnd() % 1000}`, function: pick(F.FUNCTIONS), ...(maybe(50) ? { employees: some(F.RN_EMPLOYEES) } : {}) }],
    () => ["unlock", { entity: "company", id: co(), field: "identity", confirm: true }],
    () => (people.length ? ["unlock", { entity: "person", id: pick(people), field: "email", confirm: true }] : ["follow_company", { company: co() }]),
    () => ["add_person", { company: co(), name: `Vera Tran${"abcdefghij"[rnd() % 10]}`, title: pick(["CEO", "VP Sales", "CFO"]), relationship: "Decision maker" }],
    () => ["save_my_network", { entries: [{ company: `perfco${rnd() % N}.example`, person_name: "Marcus Bell", person_title: "CEO", emails: 12, last_contact: "2026-12-01", both_ways: true }] }],
    () => ["save_evidence_case", { title: `Case ${rnd() % 1000}`, client_name: "Larkfield Energy", role: "Fractional VP Sales", function: "Sales", start: "2025-02", end: "2026-02", problem: "No pipeline", what_i_did: "Built the first sales team", numbers: "Win rate went from 22% to 31%.", industry: pick(F.RN_INDUSTRIES), ready: true }],
    // Somebody members never see, typed by hand under the name on file: it shows to that member alone.
    () => ((i) => ["add_person", { company: pub(`c_pf${i}`), name: W.peopleNames[i], title: "CEO", relationship: "Decision maker" }] as [string, unknown])(3 + 17 * (rnd() % Math.floor(N / 17 - 1))),
    () => ((i) => ["add_person", { company: pub(`c_pf${i}`), name: W.peopleNames[i], title: "CEO", relationship: "Decision maker" }] as [string, unknown])(9 + 23 * (rnd() % Math.floor(N / 23 - 1))),
    () => ["add_my_seat", { company: `Perfco ${rnd() % N} Labs`, function: "Sales", role: "Fractional VP Sales", start: "2025-03", status: "Active" }],
  ])();
const others = [
  (k: number) => (d: any) => void (d.values[`c_pf${(k * 37) % N}.customerSize`] = { value: ["SMB", "Mid-market"][k % 2], by: W.WRITER.id, at: new Date().toISOString(), status: "live" }),
  (k: number) => (d: any) => void (d.values[`c_pf${(k * 53) % N}.revenue`] = { value: F.RN_REVENUE[k % F.RN_REVENUE.length], by: W.WRITER.id, at: new Date().toISOString(), status: "live" }),
  (k: number) => (d: any) => void (d.seen[W.WRITER.id] = new Date().toISOString()),
  (k: number) => (d: any) => void ((d.follows ??= {})[W.WRITER.id] = [`c_pf${k % N}`]),
  (k: number) => (d: any) => void (d.values[`e_pfp${(k * 11) % 50}.rate`] = { value: `$${5 + (k % 9)},000/mo`, by: W.WRITER.id, at: new Date().toISOString(), status: "live" }),
];

/* ---------- asking ---------- */
const DIRECT: Record<string, (ctx: any, a: any) => Promise<unknown>> = {
  search_companies: Tools.searchCompanies, get_company: Tools.getCompany, list_open_roles: Tools.listOpenRoles, rate_benchmarks: Tools.rateBenchmarks, my_account: Tools.myAccount, alerts: Tools.alerts, my_network: Tools.myNetwork, todays_moves: Tools.todaysMoves,
  my_pipeline: Tools.myPipeline, my_voice: Tools.myVoice, unlock: Tools.unlock, find_company: Tools.findCompanyByName, follow_company: Tools.followCompany, add_company_fact: Tools.addCompanyFact, add_person: Tools.addPerson, add_my_seat: Tools.addMySeat, save_my_network: Tools.saveMyNetwork,
  list_peers: Peers.listPeers, leads_passed_to_me: Peers.leadsPassedToMe, pass_lead: Peers.passLead, ways_in: Ways.waysIn, prep_meeting: Jobs.prepMeeting, find_clients: Jobs.findClients, draft_outreach: Jobs.draftOutreach, weekly_changes: Jobs.weeklyChanges,
  list_evidence: Ev.listEvidenceTool, match_evidence: Ev.matchEvidenceTool, save_evidence_case: Ev.saveEvidenceTool, get_proposal_kit: Props.getProposalKit, list_proposal_templates: Props.listProposalTemplates, get_proposal: Props.getProposalTool, list_granola_calls: Gran.listGranolaCalls, get_call_pack: Calls.getCallPack,
};
const direct = async (m: any, tool: string, a: unknown): Promise<string> => {
  try {
    return JSON.stringify(await DIRECT[tool]({ member: await T.memberById(m.id), origin: "http://127.0.0.1:4760", app: "Claude", send: false }, a));
  } catch (e) {
    if (e instanceof Tools.ToolProblem) return JSON.stringify({ error: (e as Error).message });
    return `THREW ${(e as Error)?.name}: ${(e as Error)?.message}`;
  }
};
const via = async (m: any, tool: string, a: unknown): Promise<string> => {
  try {
    return (await C.call(m, tool, a)).text;
  } catch (e) {
    return `THREW ${(e as Error)?.message}`;
  }
};

const out = str("--out");
writeFileSync(out, "");
const total = arg("--n", 700);
/** Who asks: Free (through the tools), trial, Pro, Ultra (one with 4,000 contacts), an admin. */
const WHO: { m: any; plan: string; ask: (m: any, t: string, a: unknown) => Promise<string> }[] = [
  { m: W.ACTIVE[0], plan: "free", ask: direct }, { m: W.ACTIVE[3], plan: "free", ask: direct },
  { m: W.ACTIVE[1], plan: "trial", ask: via }, { m: W.ACTIVE[4], plan: "trial", ask: via },
  { m: W.ACTIVE[2], plan: "pro", ask: via }, { m: W.ACTIVE[8], plan: "pro", ask: via },
  { m: W.ACTIVE[5], plan: "ultra", ask: via }, { m: W.ACTIVE[14], plan: "ultra", ask: via },
  { m: W.ADMIN, plan: "admin", ask: via }, { m: W.ACTIVE[0], plan: "free, through the route", ask: via },
];
if (planOf(5) !== "ultra" || planOf(14) !== "ultra" || planOf(3) !== "free") throw new Error("plans moved");
const counts = new Map<string, number>();
const t0 = performance.now();
let k = 0;
/** What is asked together: mostly one at a time, now and then six side by side from different members. */
while (k < total) {
  clock += 700 + (rnd() % 9000);
  if (maybe(7)) clock += 20_000;
  const write = maybe(9), other = maybe(14), together = !write && maybe(8) ? 6 : 1;
  if (other) await T.tableInternals.mutate(others[rnd() % others.length](rnd()));
  const batch = Array.from({ length: together }, () => {
    const w = WHO[rnd() % (maybe(92) ? WHO.length - 1 : WHO.length)];
    const [tool, a] = write ? oneWrite() : oneRead();
    return { w, tool, a, at: k++ };
  });
  reseed((k * 7919 + 17) >>> 0);
  const got = await Promise.all(batch.map((b) => b.w.ask(b.w.m, b.tool, b.a)));
  batch.forEach((b, i) => {
    const text = got[i];
    counts.set(`${b.w.plan}: ${b.tool}`, (counts.get(`${b.w.plan}: ${b.tool}`) ?? 0) + 1);
    appendFileSync(out, `${JSON.stringify({ k: b.at, plan: b.w.plan, tool: b.tool, write, args: b.a, sha: createHash("sha256").update(text).digest("hex").slice(0, 16), n: text.length, text })}\n`);
  });
  // The big round of the clock's own timers never waits: give them a turn.
  if (k % 25 < together) await new Promise((r) => setTimeout(r, 5));
}
quiet(`${total} calls in ${((performance.now() - t0) / 1000).toFixed(0)} s on ${N} companies; ${[...counts].sort().map(([a, b]) => `${a} ${b}`).join(", ")}`);
process.exit(0);
