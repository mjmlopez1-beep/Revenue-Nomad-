/**
 * Money's record and its one route (lib/moneyStore.ts and app/api/money, RN_MONEY), with no browser.
 *
 *   npx tsx scripts/test-money-store.mts      exits 1 on any failure
 *
 *   1   the approved case, typed in the way a member would: every number of the approved pictures
 *   2   every tap: what it says, what it changes, and Undo that puts the record back exactly
 *   2b  they are leaving: any day, changed again, put back, back later; past clients, many opt-outs, deals whose month passed
 *   2d  they renewed, a pause, a day picked, which cards come first, said yes and not signed
 *   3   a deal: signed, said yes, taken back in the Pipeline, won again, and a second one with a client they have
 *   4   what Merlin has already: the member's own seats and won deals, asked about once
 *   5   a company on file: linked when the member can see it, never hinted at when it is locked
 *   6   two tabs at once, a tap sent twice, an Undo too late or over a newer change
 *   7   what can't be read: one plain sentence, and nothing written
 *   8   300 made-up books counted a second way, one calendar day at a time
 *   9   every sentence: one and many, long names, the house rules
 *   10  private: other members, admin, the download, the connector, the server's log, an account closed, and what /privacy and /data say
 *   11  the switch off, and the route
 *   12  40 clients and 500 deals, in a few milliseconds
 *
 * In process, on a clock of its own (January 4, 2027, 10 AM in New York, the day of the approved pictures). Every company,
 * person and price is made up.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { dice } from "./dice.mjs";
import { ICP, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import type { MoneyDeal } from "../lib/money";
import type { BookClient, BookTerm, MoneyAnswer, MoneyBook, MoneyOp, MoneyPage } from "../lib/moneyTypes";
import type { PipelineEntry, Stage } from "../lib/pipeline";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
/** What the server logs is kept, so part 10 can read it. */
const logged: string[] = [];
const say = console.log.bind(console);
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" "));
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  say(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `: ${(typeof detail === "string" ? detail : JSON.stringify(detail))?.slice(0, 1500)}`}`);
};
const part = (name: string) => say(`\n${name}`);
/** The same facts, whatever order they were written in. */
const flat = (v: unknown): unknown => (Array.isArray(v) ? v.map(flat) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, flat(x)])) : v);
const text = (v: unknown) => JSON.stringify(flat(v)) ?? "undefined";
const eq = (name: string, got: unknown, want: unknown) => check(name, text(got) === text(want), `got ${text(got)}, want ${text(want)}`);

/* ---------- a clock of its own ---------- */

const RealDate = Date;
let clock = RealDate.UTC(2027, 0, 4, 15, 0);
class TestDate extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(clock);
  }
  static now() {
    return clock;
  }
}
globalThis.Date = TestDate as DateConstructor;
const DAY = 86_400_000;
const MIN = 60_000;
const later = (ms: number) => void (clock += ms);
const iso = (ms = clock) => new RealDate(ms).toISOString();
const TODAY = "2027-01-04";

/* ---------- a made-up world ---------- */

const WHO = { VERA: "Vera Tran", DANA: "Dana Whitfield", SEATS: "Avery Moneymade", MANY: "Jordan Moneymade", FREE: "Robin Moneymade", ADMIN: "Ada Moneymade" } as const;
type Who = keyof typeof WHO;
const all = Object.keys(WHO) as Who[];
const TOK = Object.fromEntries(all.map((k) => [k, `tok-money-${k.toLowerCase()}-0001`])) as Record<Who, string>;
const ID = Object.fromEntries(all.map((k) => [k, `mem_money_${k.toLowerCase()}`])) as Record<Who, string>;
const CO = {
  copper: ["c_mocoppervale", "Coppervale Health"],
  norwood: ["c_monorwooddnt", "Norwood Dental"],
  pine: ["c_mopinecrest", "Pinecrest Labs"],
  lark: ["c_molarkfield", "Larkfield Energy"],
  alder: ["c_moalderbrook", "Alderbrook Labs"],
  birch: ["c_mobirchwell", "Birchwell Software"],
  dunmere: ["c_modunmere", "Dunmere Freight"],
  harbor: ["c_moharborline", "Harborline Data"],
  juniper: ["c_mojuniperfld", "Juniper Field"],
  kestrel: ["c_mokestrelbio", "Kestrel Bio"],
  mill: ["c_momillbrook", "Millbrook AI"],
  harrow: ["c_moharrowfds", "Harrow Foods"],
} as const;
type Co = keyof typeof CO;
const site = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;
const many = (n: number): [string, string] => [`c_mox${String(n).padStart(4, "0")}`, `Quillmere ${n} Labs`];

const dir = mkdtempSync(path.join(tmpdir(), "rn-money-"));
{
  const co = ([id, name]: readonly [string, string]) => ({ id, fields: { name, website: site(name), industry: "SaaS", employees: "51-200", hq: "Denver, CO" } });
  const seat = (id: string, k: Co, role: string, fields: Record<string, string>) => ({ id, companyId: CO[k][0], verified: true, fields: { source: "Member", operator: WHO.SEATS, role, function: "Sales", type: "Fractional", ...fields } });
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(clock - 100 * DAY),
      members: all.map((k) => ({ id: ID[k], name: WHO[k], email: `money-${k.toLowerCase()}@example.com`, title: "Fractional CRO", token: TOK[k] })),
      companies: [...Object.values(CO).map(co), ...Array.from({ length: 500 }, (_, n) => co(many(n)))],
      engagements: [
        seat("e_modun", "dunmere", "Fractional CRO", { status: "Active", start: "2026-09", end: "Ongoing", rate: "$7,500/mo", pricing: "Monthly retainer", hours: "15" }),
        seat("e_mohar", "harbor", "Fractional VP Sales", { status: "Active", start: "2026-08", end: "Ongoing", rate: "$250/hr", pricing: "Hourly", hours: "6" }),
        seat("e_mokes", "kestrel", "Fractional CRO", { status: "Active", start: "2026-07", end: "Ongoing", rate: "$5,000-$8,000/mo", pricing: "Monthly retainer" }),
        seat("e_momil", "mill", "Fractional CRO", { status: "Active", start: "2026-06", end: "Ongoing" }),
        seat("e_mojun", "juniper", "Fractional CRO", { status: "Ended", start: "2024-01", end: "2025-06", rate: "$9,000/mo", pricing: "Monthly retainer" }),
        // One person's two seats, the second under another spelling of the name.
        ...(["FREE", "DANA"] as const).flatMap((k) =>
          [WHO[k], `${WHO[k][0]}. ${WHO[k].split(" ")[1]}`].map((operator, i) => ({
            ...seat(`e_mo${k.toLowerCase()}${i}`, i ? "alder" : "birch", "Fractional CRO", { operator, status: "Active", start: "2026-09", end: "Ongoing", rate: i ? "$8,888/mo" : "$5,500/mo", pricing: "Monthly retainer" }),
            holderKey: `hk_made_up_${k.toLowerCase()}`,
          })),
        ),
      ],
      contacts: [],
    }),
  );
  const pro = { proUntil: "2029-01-01T00:00:00.000Z", paidSince: iso(clock - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(clock - 90 * DAY), trialEndsAt: iso(clock - 76 * DAY) };
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {},
      seen: Object.fromEntries(all.map((k) => [ID[k], iso(clock - DAY)])),
      profiles: Object.fromEntries(all.map((k) => [ID[k], { function: "Sales", title: "Fractional CRO", onboarded: true, fractionals: true, icp: ICP }])),
      zones: Object.fromEntries(all.map((k) => [ID[k], "America/New_York"])),
      billing: { members: Object.fromEntries(all.map((k) => [ID[k], k === "FREE" ? { trialStartedAt: iso(clock - 40 * DAY), trialEndsAt: iso(clock - 26 * DAY) } : pro])), events: [], payments: [], ended: [] },
    }),
  );
}
Object.assign(process.env, worldEnv(dir), { RN_ADMIN_EMAILS: "money-admin@example.com" });
for (const k of [...WORLD_UNSET, "RN_PIPE2", "RN_MONEY", "RN_MONEY_SOW"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const P = await import("../lib/pipeline");
const PA = await import("../lib/pipelineActions");
const M = await import("../lib/money");
const L = await import("../lib/moneyLook");
const S = await import("../lib/moneyStore");
const { applyMoney } = await import("../lib/moneyBook");
const { moneyPage } = await import("../lib/moneyPage");
const { dollars: dollarsOf } = await import("../lib/moneyWords");
const R = await import("../app/api/money/route");
const { NextRequest } = await import("next/server");
const { setPlanShow } = await import("../lib/soon");
setPlanShow({ soon: ["proposals", "contracts"] as never });
const I = T.tableInternals;
const pub = I.pubId;

const ask = (url: string, init: { who?: Who | null; body?: unknown; raw?: string } = {}) => {
  const { who = "VERA", body, raw } = init;
  const post = body !== undefined || raw !== undefined;
  return new NextRequest(`https://post.example.com/api/money${url}`, { method: post ? "POST" : "GET", headers: { ...(who ? { cookie: `rn_table=${TOK[who]}` } : {}), "x-forwarded-for": "198.51.100.9", "content-type": "application/json" }, ...(post ? { body: raw ?? JSON.stringify(body) } : {}) });
};
const GET = R.GET as (r: unknown) => Promise<Response>;
const POST = R.POST as (r: unknown) => Promise<Response>;

/* ---------- 11. the switch off, before anything is on file ---------- */
part("The switch off");
{
  const before = text(await T.loadState());
  const view = async () => text(await PA.pipelineViewFor(TOK.VERA));
  const [g, p, plain] = [await GET(ask("")), await POST(ask("", { body: { op: "setGoal", amount: 20000 } })), await view()];
  check("nobody has a Money page: both answers are 404", g.status === 404 && p.status === 404, [g.status, p.status]);
  process.env.RN_MONEY = "1";
  check("...with RN_MONEY alone, without the new Pipeline, too", (await GET(ask(""))).status === 404 && !P.moneyOn());
  check("...and the Pipeline's own answer is the same to the letter", (await view()) === plain && !plain.includes('"money"'));
  check("nothing was written", text(await T.loadState()) === before && !("money" in (await T.loadState())));
}
process.env.RN_PIPE2 = "1";
process.env.RN_MONEY = "1";

/* ---------- acting as a member ---------- */

type Op = Record<string, unknown> & { op: MoneyOp["op"] };
type Done = Extract<MoneyAnswer, { ok: true }>;
const tap = async (op: Op, who: Who = "VERA"): Promise<MoneyAnswer> => (await S.moneyTap(TOK[who], op))!;
/** A tap that has to work. */
const ok = async (op: Op, who: Who = "VERA"): Promise<Done> => {
  const r = await tap(op, who);
  if (!r.ok) throw new Error(`${op.op} was refused: ${r.say} ${JSON.stringify(op)}`);
  return r;
};
const page = async (who: Who = "VERA", today?: string) => (await S.moneyFor(TOK[who], { today }))!;
const book = async (who: Who = "VERA"): Promise<MoneyBook | undefined> => (await T.loadState()).money?.[ID[who]];
/** What is on file but the taps kept for Undo, their keys and the day of the first one. */
const facts = async (who: Who = "VERA") => {
  const { taps: _taps, keys: _keys, since: _since, ...b } = (await book(who)) ?? { clients: [] };
  return text(b);
};
const entry = async (id: string, who: Who = "VERA") => (await T.loadState()).pipeline?.[ID[who]]?.entries.find((e) => e.id === id);
const put = (b: MoneyBook | null, deals: PipelineEntry[] | null = null, who: Who = "VERA") =>
  I.mutate((s) => {
    if (b) (s.money ??= {})[ID[who]] = JSON.parse(JSON.stringify(b));
    else if (s.money) delete s.money[ID[who]];
    if (deals) (s.pipeline ??= {})[ID[who]] = { entries: JSON.parse(JSON.stringify(deals)), intros: [] };
  });
/** The same without the note of when each client was last changed. */
const record = async (who: Who = "VERA") => {
  const { taps: _taps, keys: _keys, since: _since, ...b } = (await book(who)) ?? { clients: [] };
  return text({ ...b, clients: b.clients.map(({ changed: _c, ...c }) => c) });
};
/** One deal as the Pipeline keeps it. */
const deal = (id: string, companyId: string, stage: Stage, o: Record<string, unknown> = {}, on = clock - 9 * DAY): PipelineEntry =>
  ({ id, companyId, stage, channel: "email", to: { name: "Marcus Bell", role: "CFO", decides: true }, source: "record", dates: { sent: iso(on - 9 * DAY), [stage]: iso(on) }, via: { [stage]: "you" }, due: P.isOpen(stage) && stage !== "reach" ? "2027-01-12" : null, follow: 0, lastOut: iso(on), seen: { seats: [] }, notes: [], log: [], createdAt: iso(on - 9 * DAY), updatedAt: iso(on), ...o }) as unknown as PipelineEntry;
const larkfield = () => deal("mo_lark", CO.lark[0], "proposal", { value: { amount: 12000, per: "month" }, start: "2027-02", months: 6 });
const client = (p: MoneyPage, name: string) => p.clients.find((c) => c.face.name === name)!;
/** "12.5 8.5 0": a row of months in thousands of dollars. */
const k = (xs: number[]) => xs.map((c) => c / 100_000).join(" ");

/* ---------- 1. the approved case ---------- */
part("1. The approved case, typed in");
let golden: MoneyBook;
{
  await put(null, [larkfield()]);
  const empty = await page();
  check("a member with a proposal and no clients opens on it, not on the three ways in", !empty.empty && empty.clients.length === 0 && empty.sum.pipeline === 7_200_000 && empty.now.amount === "$0", [empty.empty, empty.sum, empty.head]);
  const a = await ok({ op: "addClient", name: "Coppervale Health", term: { amount: "$6,000", start: "2026-04", until: "2026-09-30", notice: 30, signed: "2026-03-20" } });
  const c1 = (await book())!.clients[0];
  check("added by name: said, on the list, and linked to the company on file", a.say === "Coppervale Health is on your list." && a.id === c1.id && c1.companyId === CO.copper[0] && c1.from === "typed" && client(a.page, "Coppervale Health").face.company === pub(CO.copper[0]), [a.say, c1]);
  await ok({ op: "addTerm", client: c1.id, set: { amount: "8,500", start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30, signed: "2026-09-22" } });
  const n = await ok({ op: "addClient", name: `www.${site(CO.norwood[1])}`, term: { amount: "4k", start: "2026-10-14", next: "2027-01-14", notice: 30, signed: "2026-10-14" } });
  check("added by website, in any form: the same company", n.say === "Norwood Dental is on your list." && (await book())!.clients[1].companyId === CO.norwood[0], n.say);
  await ok({ op: "addClient", name: "Pinecrest Labs", term: { kind: "project", amount: "15,000", until: "2027-02-26" } });
  const g = await ok({ op: "setGoal", amount: "$20,000" });
  check("the goal, said back", g.say === "Your goal is $20,000 a month.", g.say);
  const { taps: _taps, keys: _keys, ...kept } = (await book())!;
  golden = JSON.parse(JSON.stringify(kept)) as MoneyBook;

  const p = await page();
  eq("the answer to a tap is the very page a reload gives", (({ source: _s, ...x }) => x)(g.page), (({ source: _s, ...x }) => x)(p));
  eq("twelve months, January first", [p.today, p.months[0].month, p.months.length, p.months[11].month], [TODAY, "2027-01", 12, "2027-12"]);
  eq("Committed", k(p.months.map((m) => m.committed)), "12.5 8.5 8.5 0 0 0 0 0 0 0 0 0");
  eq("Renewals", k(p.months.map((m) => m.renewals)), "0 4 4 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5");
  eq("Pipeline", k(p.months.map((m) => m.pipeline)), "0 12 12 12 12 12 12 0 0 0 0 0");
  eq("signed, and everyone staying", k(p.months.map((m) => m.committed + m.renewals)), "12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5");
  eq("Best case: the proposal too", k(p.months.map((m) => m.best)), "12.5 24.5 24.5 24.5 24.5 24.5 24.5 12.5 12.5 12.5 12.5 12.5");
  eq("the project is beside them, in February", p.months.filter((m) => m.once).map((m) => [m.month, m.once]), [["2027-02", 1_500_000]]);
  eq("the year's sums", p.sum, { committed: 2_950_000, renewals: 12_050_000, pipeline: 7_200_000, best: 22_200_000, once: 1_500_000, onceMaybe: 0 });
  eq("four whole quarters", p.quarters.map((q) => [q.whole, q.best / 100, q.committed / 100]), [[true, 61500, 29500], [true, 73500, 0], [true, 49500, 0], [true, 37500, 0]]);
  eq("the headline and its one line", [p.head.title, p.head.line], ["You pass $20,000 in February if Larkfield signs.", "From August you're $7,500 short."]);
  eq("the goal's own card", p.goal.gap?.card, "You're $7,500 short of your goal in 6 of 12 months.");
  eq("three cards by their day: Norwood, Pinecrest, Coppervale", p.moves.map((m) => [m.label, m.title, m.buttons[0].label]), [
    ["11 days left", "Norwood Dental can opt out of the next month until January 15.", "Ask for 6 months"],
    ["Project ends Feb 26", "Turn the Pinecrest Labs project into a retainer.", "Draft retainer"],
    ["Contract ends March 31", "Talk to Coppervale Health before March 1.", "Plan the renewal"],
  ]);
  eq("each client's twelve months", ["Coppervale Health", "Norwood Dental", "Pinecrest Labs"].map((x) => ((c) => [c.committed / 100, c.best / 100, c.once / 100, c.committedTo?.words ?? null, c.optOut?.words ?? null])(client(p, x))), [
    [25500, 102000, 0, "March 31", "March 1"],
    [4000, 48000, 0, "February 13", "January 15"],
    [0, 0, 15000, "February 26", null],
  ]);
  eq("the numbers on top, and what they are for", p.tiles.map((t) => [t.label, t.value, t.line]).slice(0, 3), [["Committed for January", "$12,500", null], ["Up for renewal by April", "$12,500", "a month"], ["Proposals out", "$12,000", "a month"]]);
  const until = (name: string) => p.rows.find((r) => r.face.name === name)!.cells.map((x) => x.optOut?.replace("Can opt out until ", "") ?? null);
  eq("every month they could still drop says its own last day", [until("Coppervale Health"), until("Norwood Dental")], [
    [null, null, null, "Mar 1", "Apr 1", "May 2", "Jun 1", "Jul 2", "Aug 2", "Sep 1", "Oct 2", "Nov 1"],
    [null, "Jan 15", "Feb 12", "Mar 15", "Apr 14", "May 15", "Jun 14", "Jul 15", "Aug 15", "Sep 14", "Oct 15", "Nov 14"],
  ]);
  const sent = JSON.stringify(p);
  check("nothing internal is in the page", !Object.values(CO).some(([id]) => sent.includes(id)) && !/companyId|seatId|"taps"|mem_money/.test(sent), Object.values(CO).filter(([id]) => sent.includes(id)));
  const days = [];
  for (const day of ["2027-01-05", "2027-01-03", "2031-01-01", "soon"]) days.push((await page("VERA", day)).today);
  eq("the day on the member's own screen is the day it is read on; one that can't be a day anywhere now is not", days, ["2027-01-05", TODAY, TODAY, TODAY]);
}
const reset = () => put(golden, [larkfield()]);
const ids = Object.fromEntries(golden.clients.map((c) => [c.name.split(" ")[0], c.id])) as Record<"Coppervale" | "Norwood" | "Pinecrest", string>;
const terms = Object.fromEntries(golden.clients.map((c) => [c.name.split(" ")[0], c.terms.map((t) => t.id)])) as Record<string, string[]>;

/* ---------- 2. every tap ---------- */
part("2. Every tap, and Undo");
{
  const draft = { id: "dr1", at: iso(clock - DAY), from: "sow", file: "Juniper SOW.pdf", name: "Juniper Field", companyId: CO.juniper[0], key: "f1", term: { kind: "retainer", cents: 650000, start: "2027-02-01", until: "2027-07-31", then: "monthly", notice: 30 }, rows: [], asks: [] };
  const over: BookClient = { id: "mc_harrow", name: "Harrow Foods", site: site("Harrow Foods"), terms: [{ id: "mt_harrow", kind: "retainer", cents: 500000, start: "2026-07-01", until: "2026-12-31", then: "ends" }], from: "typed", at: iso(clock - 30 * DAY) };
  const waits: BookClient = { id: "mc_harbor", name: "Harborline Data", site: site("Harborline Data"), terms: [{ id: "mt_harbor", kind: "retainer", cents: 300000, start: "2027-03-01", until: "2027-08-31", then: "ends", unsigned: true }], from: "typed", at: iso(clock - 30 * DAY) };
  const base: MoneyBook = { ...golden, clients: [...golden.clients, over, waits], drafts: [draft as never] };
  const late = deal("mo_late", CO.alder[0], "proposal", { value: { amount: 9000, per: "month" }, start: "2026-11", months: 6 });
  const won = deal("mo_won", CO.birch[0], "won", { won: { pricing: "monthly", rate: 7000, hours: null, start: "2026-12", months: 6, merlin: true, at: iso(clock - 9 * DAY) } });
  // Won with a month and a length and no price: Money has to ask.
  const half = deal("mo_half", CO.kestrel[0], "won", { start: "2027-02", months: 3 });
  const more = deal("mo_more", CO.copper[0], "proposal", { value: { amount: 2000, per: "month" }, start: "2027-02", months: 6 });
  const [copper, norwood, pine] = [ids.Coppervale, ids.Norwood, ids.Pinecrest];
  /** Everything, proposals and all. */
  const best = (p: MoneyPage) => p.sum.best / 100;
  const of = (id: string, b: MoneyBook) => b.clients.find((c) => c.id === id)!;
  const cards = (p: MoneyPage) => [...p.moves, ...(p.more?.moves ?? [])];
  const TAPS: [string, Op, string, (p: MoneyPage, b: MoneyBook, was: MoneyPage) => unknown, PipelineEntry?][] = [
    ["one part of an agreement", { op: "setTerm", client: norwood, set: { notice: 60 } }, "Saved.", (p, b) => of(norwood, b).terms[0].notice === 60 && of(norwood, b).terms[0].cents === 400000 && client(p, "Norwood Dental").optOut?.day !== "2027-01-15"],
    ["a second agreement", { op: "addTerm", client: copper, set: { kind: "project", amount: "3,000", until: "2027-03-15" } }, "Saved.", (p, b) => of(copper, b).terms.length === 3 && p.months[2].once === 300000 && client(p, "Coppervale Health").type === "Retainer" && client(p, "Coppervale Health").pays === "$8,500 a month, $3,000 once" && client(p, "Coppervale Health").sub === "$8,500 a month to March 31"],
    ["an agreement taken off", { op: "dropTerm", client: copper, term: terms.Coppervale[0] }, "Contract removed.", (p, b, was) => of(copper, b).terms.length === 1 && of(copper, b).terms[0].replaces === undefined && best(p) === best(was)],
    ["a new name", { op: "rename", client: pine, name: "Pinecrest Laboratories" }, "Pinecrest Labs is now Pinecrest Laboratories.", (p, b) => of(pine, b).name === "Pinecrest Laboratories" && !!client(p, "Pinecrest Laboratories")],
    ["off the list", { op: "removeClient", client: copper }, "Coppervale Health removed.", (p, b, was) => b.clients.length === 4 && best(p) === best(was) - 102000 && !client(p, "Coppervale Health")],
    ["they are leaving", { op: "leaving", client: norwood, day: "2027-02-13" }, "Norwood Dental's last day is February 13.", (p, _b, was) => best(p) === best(was) - 44000 && client(p, "Norwood Dental").line === "Last day Feb 13"],
    ["still working with them", { op: "still", client: over.id, yes: true }, "Harrow Foods is staying.", (p, b) => of(over.id, b).terms[0].then === "monthly" && client(p, "Harrow Foods").best === 6_000_000],
    ["no, it ended", { op: "still", client: over.id, yes: false }, "Harrow Foods ended December 31.", (p, b) => of(over.id, b).leaving === "2026-12-31" && !p.moves.some((m) => m.kind === "still")],
    ["they renewed", { op: "renewed", client: copper, months: 6 }, "Coppervale Health renewed through September 30.", (p, b) => ((t) => t.start === "2027-04-01" && t.until === "2027-09-30" && t.cents === 850000 && t.replaces === terms.Coppervale[1])(of(copper, b).terms[2]) && p.months[8].committed === 850000],
    ["a new price", { op: "newPrice", client: copper, amount: "$9,350", from: "2027-04" }, "Coppervale Health pays $9,350 a month from April.", (p) => client(p, "Coppervale Health").best / 100 === 109650],
    ["on pause", { op: "pause", client: copper, from: "2027-02", to: "2027-03" }, "Coppervale Health is paused from February to March.", (p, b, was) => p.months[1].committed === was.months[1].committed - 850_000 && p.months[2].committed === was.months[2].committed - 850_000 && p.months[3].best === was.months[3].best && text(of(copper, b).pauses) === '[{"from":"2027-02","to":"2027-03"}]'],
    ["a goal that steps up", { op: "setGoal", amount: "20k", steps: [{ from: "2027-07", amount: 25000 }] }, "Your goal is $20,000 a month.", (p) => p.months[5].goal === 2_000_000 && p.months[6].goal === 2_500_000],
    ["no goal", { op: "clearGoal" }, "Your goal is cleared.", (p, b) => p.goal.cents === null && !b.goal && p.head.title === "Committed income falls to $7,000 in April."],
    ["another day for a card", { op: "later", move: `out:${norwood}`, day: "2027-01-08" }, "Back on your list January 8.", (p, _b, was) => cards(was).some((m) => m.id === `out:${norwood}`) && !cards(p).some((m) => m.id === `out:${norwood}`)],
    ["not a client", { op: "notClient", suggestion: "mo_half" }, "Kestrel Bio won't be suggested again.", (p, b, was) => was.needPay.some((x) => x.id === "mo_half") && text(b.not) === text([`mo_half|${half.dates.won}`]) && !p.needPay.some((x) => x.id === "mo_half")],
    ["still real", { op: "stillReal", deal: "mo_late" }, "Alderbrook Labs counts again.", (p, _b, was) => was.leftOut?.words === "1 deal left out" && !p.leftOut && best(p) === best(was) + 54000],
    ["several clients by name", { op: "addClients", clients: [{ name: "Kestrel Bio" }, { name: site("Millbrook AI") }, { name: "Norwood Dental, LLC" }] }, "2 clients added.", (p, b) => b.clients.length === 7 && p.needPayWords === "2 clients need a price" && b.clients.slice(-2).every((c) => c.companyId)],
    ["a draft that looks right", { op: "keepDraft", id: "dr1" }, "Juniper Field is on your list.", (p, b) => !b.drafts && b.clients.at(-1)!.from === "sow" && b.clients.at(-1)!.companyId === CO.juniper[0] && client(p, "Juniper Field").best / 100 === 6500 * 11],
    ["a draft dropped", { op: "dropDraft", id: "dr1" }, "Draft removed.", (p, b) => !b.drafts && !p.drafts.length],
    ["a won deal with its pay", { op: "addClient", suggestion: "mo_half", term: { amount: 7000, start: "2026-12", months: 6 } }, "Kestrel Bio is on your list.", (p, b) => ((c) => c.from === "won" && c.dealId === "mo_half" && c.terms[0].id === "mt_mo_half" && c.companyId === CO.kestrel[0])(b.clients.at(-1)!) && !p.needPay.length],
    ["a won deal that looks right", { op: "wonTerms", deal: "mo_won", signed: true }, "Birchwell Software is on your list.", (p, b, was) => client(was, "Birchwell Software").deal === "mo_won" && cards(was).some((m) => m.id === "won:mo_won") && !cards(p).some((m) => m.id === "won:mo_won") && b.clients.at(-1)!.terms[0].id === "mt_mo_won" && text(p.sum) === text(was.sum)],
    ["a won deal, changed", { op: "wonTerms", deal: "mo_won", signed: true, term: { amount: 7500 } }, "Saved.", (p, b, was) => b.clients.at(-1)!.terms[0].cents === 750_000 && p.months[1].committed === was.months[1].committed + 50_000 && !cards(p).some((m) => m.id === "won:mo_won")],
    ["signed at last", { op: "signed", client: waits.id }, "Harborline Data is signed.", (p, b, was) => !of(waits.id, b).terms[0].unsigned && p.sum.pipeline === was.sum.pipeline - 1_800_000 && p.sum.committed === was.sum.committed + 1_800_000],
    ["extra work, not instead", { op: "dealExtra", deal: "mo_more", extra: true }, "Coppervale Health pays both.", (p, b, was) => b.agreed?.mo_more?.extra === true && p.sum.pipeline === was.sum.pipeline + 1_200_000 && was.proposals.deals.find((d) => d.id === "mo_more")!.replaces?.words === "Replaces $8,500 a month" && !p.proposals.deals.find((d) => d.id === "mo_more")!.replaces, more],
    ["they signed", { op: "wonTerms", deal: "mo_lark", signed: true, term: { then: "monthly", notice: 30 } }, "Larkfield Energy is signed.", (p, b, was) => b.clients.at(-1)!.dealId === "mo_lark" && p.months[1].committed === was.months[1].committed + 1_200_000 && p.sum.pipeline === was.sum.pipeline - 7_200_000],
    ["they said yes, not signed", { op: "wonTerms", deal: "mo_lark", signed: false, term: { amount: "12,500" } }, "Larkfield Energy said yes.", (p, b, was) => b.clients.length === 5 && p.proposals.deals.find((d) => d.id === "mo_lark")!.saidYes && p.months[1].pipeline === was.months[1].pipeline + 50_000],
  ];
  for (const [name, op, want, good, extra] of TAPS) {
    await put(base, [larkfield(), late, won, half, ...(extra ? [extra] : [])]);
    const shown = await page();
    const deals = async () => text((await T.loadState()).pipeline![ID.VERA].entries.map(({ updatedAt: _u, markUndo: _m, ...e }) => e));
    const [was, pipe] = [await facts(), await deals()];
    const r = await tap(op);
    const b = (await book())!;
    check(`${name}: said, saved, and on the page at once`, r.ok && r.say === want && good(r.page, b, shown), r.ok ? [r.say, r.page.sum, b.clients.at(-1)] : r.say);
    if (!r.ok) continue;
    const u = await tap({ op: "undo", id: r.undo ?? "" });
    check("...Undo puts everything back as it was", u.ok && u.say === "Undone." && (await facts()) === was && (await deals()) === pipe && text((({ source: _s, ...x }) => x)(u.page)) === text((({ source: _s, ...x }) => x)(shown)), [r.undo, u.ok ? u.say : u.say, [was, await facts()], (await deals()) === pipe]);
    const again = await tap({ op: "undo", id: r.undo ?? "" });
    check("...tapped twice, it is undone once", again.ok && again.say === "Undone." && (await facts()) === was, again.ok || again.say);
  }
  const rest = ["addTerm", "addClient", "addClients", "setTerm", "dropTerm", "rename", "removeClient", "leaving", "still", "renewed", "newPrice", "pause", "setGoal", "clearGoal", "keepDraft", "dropDraft", "wonTerms", "later", "notClient", "stillReal", "signed", "dealExtra"];
  check("no tap is left out", rest.every((o) => TAPS.some(([, t]) => t.op === o)), rest.filter((o) => !TAPS.some(([, t]) => t.op === o)));

  await reset();
  const before = text(await book());
  const look = await ok({ op: "renewalPlan", client: copper });
  check("the choices alone: no note yet, and nothing is kept", look.plan!.note === null && look.plan!.choices.length === 3 && text(await book()) === before, look.plan);
  const plan = await ok({ op: "renewalPlan", client: copper, choice: "raise" });
  eq("What will you ask for? Three choices, the raise picked", plan.plan!.choices.map((c) => [c.title, c.line, c.amount, c.on]), [["Same terms", "6 more months", "$8,500", false], ["Raise your rate", "10% more", "$9,350", true], ["Add hours", "10 more a month", null, false]]);
  eq("...from what they paid at first to what they would", plan.plan!.facts.map((f) => `${f.label} ${f.value}`), ["You started at $6,000", "Now $8,500", "If they say yes $9,350"]);
  const note = plan.plan!.note!;
  check("...with a note that states it plainly, signed with the member's own first name, to no address", note.to === null && note.subject === "Our next 6 months" && /\$9,350 a month/.test(note.body) && /up from \$8,500/.test(note.body) && /\bVera\b/.test(note.body) && !/—|undefined|null/.test(note.body), note);
  const { later: put_, ...rest_ } = (await book())!;
  check("...nothing is sent, and its card has done its work: gone from the page, until the day after it would have", plan.undo === undefined && plan.say === "Nothing is sent until you send it." && text(rest_) === before && text(put_) === text({ [`renew:${copper}`]: "2027-03-02" }) && cards(await page()).length === 2 && !cards(plan.page).some((m) => m.id === `renew:${copper}`), [put_, cards(plan.page).map((m) => m.id)]);
  await reset();
  const dry = await ok({ op: "leaving", client: norwood, day: "2027-02-13", dry: true });
  check("After they leave: the page as it would be, and nothing is kept", dry.dry === true && best(dry.page) === 178000 && text(await book()) === before && !dry.undo, [best(dry.page)]);
  const none = await ok({ op: "leaving", client: norwood, day: null });
  check("a tap that changes nothing keeps nothing, not even an Undo", none.undo === undefined && text(await book()) === before, none.undo);
  const old = await tap({ op: "staying", client: norwood } as never);
  check("an old page's yes to a question Merlin no longer asks: said so, and nothing is kept", !old.ok && old.say === "That didn't go through. Refresh the page and try again." && text(await book()) === before, old.say);
}

/* ---------- the calendar, counted here and not by lib/money.ts ---------- */

const D = 86_400_000;
const at = (day: string) => RealDate.parse(`${day}T12:00:00Z`);
const name = (t: number) => new RealDate(t).toISOString().slice(0, 10);
const nth = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const last = (n: number) => new RealDate(RealDate.UTC(Math.floor(n / 12), (n % 12) + 1, 0)).getUTCDate();
const back = (day: string, n: number) => name(at(day) - n * D);
const two = (n: number) => String(n).padStart(2, "0");
const monthName = (n: number) => `${Math.floor(n / 12)}-${two((n % 12) + 1)}`;

/** The same numbers every run. */
const seeded = (n: number): (() => number) => dice(n);

/* ---------- 2b. they are leaving ---------- */
/** The same record and page with no server: one tap after another on a day of its own. */
type Src = MoneyPage["source"];
let taps = 0;
const src = (today: string, clients: unknown[] = [], deals: unknown[] = [], more: Partial<Src> = {}): Src => ({ today, clients, deals, goal: [], suggestions: [], later: {}, drafts: [], ...more }) as unknown as Src;
const after = (s: Src, op: Op): Src => {
  const r = applyMoney(s, op as MoneyOp, { id: `t${++taps}`, at: `${s.today}T12:00:00.000Z` });
  if (!r.ok) throw new Error(`${op.op} was refused: ${r.say} ${JSON.stringify(op)}`);
  return r.source;
};
const onDay = (s: Src, today: string): Src => ({ ...s, today });
/** A client without the note of when it was last changed. */
const kept = (s: Src) => text(s.clients.map(({ changed: _c, ...c }) => c));
/** Committed, and everything with every proposal signed. */
const usd = (p: MoneyPage) => [p.sum.committed / 100, p.sum.best / 100];
const who = (p: MoneyPage, name: string) => [...p.clients, ...p.past].find((c) => c.face.name === name)!;
part("2a. Two deals at one company");
{
  const wait = (more: object = {}) => ({ id: "c1", name: "Pinecrest Labs", site: "pinecrestlabs.example", from: "typed", at: iso(), terms: [{ id: "t1", kind: "retainer", cents: 550000, start: "2026-10-01", unsigned: true, ...more }] });
  const open = (more: object = {}) => ({ id: "d1", name: "Pinecrest Labs", site: "pinecrestlabs.example", client: "c1", cents: 350000, start: "2026-10", ...more });
  const asks = (clients: unknown[], deals: unknown[]) => moneyPage(src("2027-01-15", clients, deals)).moves.map((m) => m.title).sort();
  eq("each question names its own pay", asks([wait()], [open()]), ["Is the $3,500 a month Pinecrest Labs deal still real?", "Is the $5,500 a month Pinecrest Labs deal still real?"]);
  eq("...paid once: the amount alone", asks([wait()], [open({ once: true, cents: 500000 })]), ["Is the $5,000 Pinecrest Labs deal still real?", "Is the $5,500 a month Pinecrest Labs deal still real?"]);
  eq("one deal alone is asked about by name", [asks([wait()], []), asks([], [open({ client: undefined })])], [["Is the Pinecrest Labs deal still real?"], ["Is the Pinecrest Labs deal still real?"]]);
  eq("the same pay twice: each names its month", asks([wait({ start: "2027-03-01" })], [open({ cents: 550000, start: "2027-02", saidYes: "2027-01-10" })]), ["Did Pinecrest Labs sign for $5,500 a month from February?", "Did Pinecrest Labs sign for $5,500 a month from March?"]);
}

part("2b. They're leaving, whenever it is said");
{
  const on = (day: string) => void (clock = RealDate.parse(`${day}T16:00:00Z`));
  const N = "Norwood Dental";
  const choices = (p: MoneyPage, name = N) => who(p, name).lastDays.map((d) => `${d.words}: ${d.why}`);
  await reset();
  const [was, first] = [await record(), await page()];
  eq("January 4: the last day they can have told the member by December 15, and the one if they say so today", choices(first), ["January 13: They told you by December 15", "February 13: They tell you today"]);
  eq("...one choice for a client locked in, the end of it", choices(first, "Coppervale Health"), ["March 31: They tell you today"]);

  // The opt-out day goes by and nobody says a thing: February's pay is committed by itself.
  on("2027-01-20");
  let p = await page();
  const cards = (x: MoneyPage) => [...x.moves, ...(x.more?.moves ?? [])];
  check("January 20: the next month is committed by itself, and nobody is asked whether they stay", text([usd(p), k(p.months.slice(0, 4).map((m) => m.committed)), who(p, N).committedTo?.words]) === text([[33500, 222000], "12.5 12.5 8.5 0", "March 13"]) && !cards(p).some((m) => /staying/.test(m.title)), [usd(p), who(p, N).committedTo]);
  eq("...both days are ready: told in time, or told today", choices(p), ["February 13: They told you by January 15", "March 13: They tell you today"]);
  const gone = await ok({ op: "leaving", client: ids.Norwood, day: "2027-02-13" });
  p = gone.page;
  check("their last day is February 13 after all: out of Committed and Best case at once", gone.say === "Norwood Dental's last day is February 13." && text([usd(p), k(p.months.slice(0, 4).map((m) => m.committed)), who(p, N).line, who(p, N).leaving?.words, who(p, N).committedTo?.words]) === text([[29500, 178000], "12.5 8.5 8.5 0", "Last day Feb 13", "February 13", "February 13"]) && who(p, N).optOut === null && !cards(p).some((m) => m.client === ids.Norwood), [gone.say, usd(p), who(p, N)]);
  eq("...the same two days are there to change it to", choices(p), ["February 13: They told you by January 15", "March 13: They tell you today"]);
  const moved = await ok({ op: "leaving", client: ids.Norwood, day: "2027-03-13" });
  eq("changed to March 13", [moved.say, usd(moved.page)], ["Norwood Dental's last day is March 13.", [33500, 182000]]);
  const undone = await ok({ op: "undo", id: moved.undo! });
  eq("...Undo: February 13 again", [who(undone.page, N).leaving?.words, usd(undone.page)], ["February 13", [29500, 178000]]);
  const behind = await ok({ op: "leaving", client: ids.Norwood, day: "2027-01-13" });
  check("...or a day already past, before anything Merlin had them down for", behind.say === "Norwood Dental's last day was January 13." && text(usd(behind.page)) === text([25500, 174000]) && who(behind.page, N).over, [behind.say, usd(behind.page)]);
  const stays = await ok({ op: "leaving", client: ids.Norwood, day: null });
  check("They're staying: every total and the record as if nothing was said", stays.say === "Norwood Dental is staying." && (await record()) === was && text(usd(stays.page)) === text([33500, 222000]), [stays.say, usd(stays.page), await record(), was]);
  await ok({ op: "undo", id: stays.undo! });
  eq("...Undo of that too", [who(await page(), N).leaving?.words, (await page()).past.length], ["January 13", 1]);

  // Said late: it is April, and the last day was February 13.
  await reset();
  on("2027-04-02");
  p = await page();
  eq("April 2: committed to May 13 by itself", [usd(p), who(p, N).committedTo?.words, choices(p)], [[21000, 150000], "May 13", ["April 13: They told you by March 15", "May 13: They tell you today"]]);
  const late = await ok({ op: "leaving", client: ids.Norwood, day: "2027-02-13" });
  p = late.page;
  check("...their last day was February 13: April, May and the rest of the year are right at once", late.say === "Norwood Dental's last day was February 13." && text([usd(p), k(p.months.slice(0, 3).map((m) => m.committed)), k(p.months.slice(0, 3).map((m) => m.best))]) === text([[17000, 102000], "8.5 8.5 0", "8.5 8.5 8.5"]), [late.say, usd(p), p.months.slice(0, 3)]);
  eq("...they are under Past clients, with the day on file", [p.clients.map((c) => c.face.name), p.past.map((c) => [c.face.name, c.line, c.over, c.cents]), choices(p)], [["Coppervale Health"], [["Pinecrest Labs", "Project ended Feb 26", true, 1500000], [N, "Last day Feb 13", true, 400000]], ["February 13: On file now"]]);
  on("2028-06-01");
  p = await page();
  check("...more than a year on, still there to open", p.past.some((c) => c.face.name === N) && who(p, N).leaving?.words === "February 13, 2027", p.past.map((c) => [c.face.name, c.leaving]));
  on("2027-10-01");
  const never = moneyPage({ ...(await page()).source, clients: (await page()).source.clients.map((c) => ({ ...c, leaving: undefined })) });
  const long = await ok({ op: "leaving", client: ids.Norwood, day: null });
  check("...put back in October: what was there is there again, to the letter", (await record()) === was && text(usd(long.page)) === text(usd(never)) && who(long.page, N).over === false, [usd(long.page), usd(never)]);

  // What a last day does to a month already behind them: growth counts the clients they have.
  const grown = after(after(src("2027-03-10", [{ id: "c1", name: N, terms: [{ id: "t1", kind: "retainer", cents: 400000, start: "2026-06-01", notice: 30 }], from: "typed", at: iso() }]), { op: "newPrice", client: "c1", amount: 4500, from: "2027-03" }), { op: "leaving", client: "c1", day: "2027-02-28" });
  check("growth and the year forget a client who was already gone", moneyPage(grown).growth === null && moneyPage(after(grown, { op: "leaving", client: "c1", day: null })).growth?.words === "+$500" && moneyPage(grown).sum.best === 0, [moneyPage(grown).growth, moneyPage(after(grown, { op: "leaving", client: "c1", day: null })).growth]);

  // One client, $4,000 a month from February 1, on 30 days' notice: every case with numbers worked out by hand.
  const norwood = src("2027-01-04", [{ id: "c1", name: N, terms: [{ id: "t1", kind: "retainer", cents: 400000, next: "2027-02-01", notice: 30 }], from: "typed", at: iso() }]);
  const shown = (s: Src) => text({ ...moneyPage(s), source: null });
  const going = after(norwood, { op: "leaving", client: "c1", day: "2027-02-13" });
  eq("$48,000 best case; with a last day of February 13, January and February: $8,000, all committed", [usd(moneyPage(norwood))[1], usd(moneyPage(going))], [48000, [8000, 8000]]);
  check("They're staying: the very same page", shown(after(going, { op: "leaving", client: "c1", day: null })) === shown(norwood));
  eq("Change the last day to June 30: six months", usd(moneyPage(after(going, { op: "leaving", client: "c1", day: "2027-06-30" }))), [24000, 24000]);
  eq("a last day given as a month is that month's last", ((x) => [x.leaving?.day, usd(moneyPage(after(norwood, { op: "leaving", client: "c1", day: "2027-03" })))[1]])(who(moneyPage(after(norwood, { op: "leaving", client: "c1", day: "2027-03" })), N)), ["2027-03-31", 12000]);
  check("on the last day itself they still work there; the day after, they are a past client", ((a, b) => a.over === false && a.line === "Last day Feb 13" && b.over === true && b.sub === "$4,000 a month until February 13")(who(moneyPage(onDay(going, "2027-02-13")), N), who(moneyPage(onDay(going, "2027-02-14")), N)));
  check("leaving ends no agreement: its page says the last day, and the agreement what it said", text(going.clients[0].terms) === text(norwood.clients[0].terms) && who(moneyPage(going), N).facts.some((f) => f.label === "Last day" && f.value === "February 13") && who(moneyPage(going), N).committedTo?.day === "2027-02-13", who(moneyPage(going), N).facts);

  // They left, and came back later at another price: the old agreement stopped the day they left, and says so.
  const again = after(onDay(going, "2027-03-10"), { op: "addClient", name: N, term: { amount: "$6,000", start: "2027-04-01" } });
  const terms2 = again.clients[0].terms;
  check("back from April at $6,000: eleven months of the new pay, none of the old", moneyPage(again).sum.best === 6_600_000 && who(moneyPage(again), N).leaving === null && again.clients.length === 1 && terms2.length === 2 && text({ ...terms2[0], left: undefined }) === text(going.clients[0].terms[0]) && terms2[0].left === "2027-02-13", [moneyPage(again).sum, terms2]);
  check("...the first agreement's row says the day they left it", who(moneyPage(again), N).terms[0].rows.some((r) => r.label === "Last day" && r.value === "February 13, 2027"), who(moneyPage(again), N).terms[0].rows);
  const off = after(again, { op: "dropTerm", client: "c1", term: terms2[1].id });
  check("...that agreement taken off: they left on February 13, and They're staying puts all of it back", off.clients[0].leaving === "2027-02-13" && kept(off) === kept(onDay(going, "2027-03-10")) && kept(after(off, { op: "leaving", client: "c1", day: null })) === kept(norwood), off.clients[0]);
  const renewed = after(going, { op: "renewed", client: "c1", months: 6 });
  check("they were leaving, and renewed before that day: no last day, and nothing was left", usd(moneyPage(renewed))[1] === 48000 && who(moneyPage(renewed), N).leaving === null && !renewed.clients[0].terms.some((t) => t.left), [usd(moneyPage(renewed)), renewed.clients[0]]);
  const extra = after(going, { op: "addTerm", client: "c1", set: { kind: "project", amount: 3000, until: "2027-02-10" } });
  check("a project that ends before their last day changes nothing about it", extra.clients[0].leaving === "2027-02-13" && moneyPage(extra).months[1].once === 300_000, extra.clients[0]);

  // Any client at all: a last day, another one, then They're staying.
  const rnd = seeded(20270220);
  const int = (a: number, z: number) => a + Math.floor(rnd() * (z - a + 1));
  const pick = <V,>(...v: V[]): V => v[int(0, v.length - 1)];
  const near = (from: number, to: number) => back(TODAY, -int(from, to));
  const wrong: unknown[] = [];
  const said: string[] = [];
  let taken = 0;
  for (let i = 0; i < 400; i++) {
    const list = Array.from({ length: int(1, 3) }, (_, n) => {
      if (rnd() < 0.2) return { id: `t${n}`, kind: "project", cents: 1_500_000, until: near(-60, 300) };
      const start = rnd() < 0.8 ? near(-500, 60) : undefined;
      const until = rnd() < 0.6 ? near(-40, 400) : undefined;
      return JSON.parse(JSON.stringify({ id: `t${n}`, kind: "retainer", cents: int(1, 40) * 50000, every: rnd() < 0.2 ? 3 : undefined, start: until && start && start > until ? undefined : start, until, then: until ? pick("monthly", "renews", "ends") : undefined, next: until ? undefined : near(0, 30), notice: pick(0, 14, 30, 60), replaces: n && rnd() < 0.5 ? `t${n - 1}` : undefined }));
    });
    const at0 = src(pick(TODAY, "2027-01-31", "2027-03-15", "2027-12-31"), [{ id: "c1", name: N, terms: list, from: "typed", at: iso() }]);
    const own = who(moneyPage(at0), N);
    try {
      // Work that is over by its own terms can end earlier here; a later day is the next check.
      const days = [near(-400, 400), near(-400, 400)].map((d) => (own.over && d > own.lastDays[0].day ? own.lastDays[0].day : d));
      const one = after(at0, { op: "leaving", client: "c1", day: days[0] });
      const two = after(one, { op: "leaving", client: "c1", day: days[1] });
      const x = who(moneyPage(two), N);
      const stay = after(two, { op: "leaving", client: "c1", day: null });
      // Work that had ended by its own terms goes on by the month: they are at work, whatever the paper said.
      const mine = (s: Src) => (own.over ? kept({ ...s, clients: s.clients.map((c) => ({ ...c, terms: c.terms.map((t) => ({ ...t, then: undefined })) })) }) : kept(s));
      if (mine(stay) !== mine(at0) || (own.over ? list.some((t: { kind: string }) => t.kind !== "project") && who(moneyPage(stay), N).over : shown(stay) !== shown(at0)) || x.leaving?.day !== (x.over ? x.lastDays[0].day : days[1]) || x.over !== (own.over || days[1] < at0.today || x.lastDays[0].day < at0.today) || (x.committedTo && x.committedTo.day > days[1])) wrong.push([at0, days, x]);
      for (const c of [who(moneyPage(at0), N), x]) if (c.lastDays.length < 1 || c.lastDays.length > 2 || (c.lastDays[1] && c.lastDays[0].day >= c.lastDays[1].day) || (!c.over && c.lastDays.some((d) => d.day < at0.today))) wrong.push(["days", c.lastDays, at0]);
      taken++;
    } catch (e) {
      said.push(String(e));
    }
  }
  check(`${taken} clients of any kind: any two last days, and They're staying is the record and the page as they were`, taken === 400 && !wrong.length, [said[0], wrong.length, wrong[0]]);

  // A contract that ended December 31, and a last day a month later: they worked, and paid, until then.
  const harrow = src("2027-02-05", [{ id: "c1", name: "Harrow Foods", terms: [{ id: "t1", kind: "retainer", cents: 500000, start: "2026-07-01", until: "2026-12-31", then: "ends" }], from: "typed", at: iso() }]);
  const worked = after(harrow, { op: "leaving", client: "c1", day: "2027-01-31" });
  check("over by its own terms, and the last day was later: it ended then", who(moneyPage(harrow), "Harrow Foods").line === "Ended Dec 31, 2026" && who(moneyPage(worked), "Harrow Foods").line === "Ended Jan 31" && moneyPage(onDay(worked, "2027-01-10")).months[0].committed === 500_000 && worked.clients[0].leaving === undefined, [who(moneyPage(worked), "Harrow Foods").line, worked.clients[0]]);
  check("...and the last day was earlier: they left then", ((s) => s.clients[0].leaving === "2026-11-30" && s.clients[0].terms[0].until === "2026-12-31" && who(moneyPage(s), "Harrow Foods").line === "Last day Nov 30, 2026")(after(harrow, { op: "leaving", client: "c1", day: "2026-11-30" })));

  // Clients who can opt out in the same month: up to three are a card each, more of them are one.
  const loose = (n: number, day = 10) => src(TODAY, Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Quillmere ${i} Labs`, terms: [{ id: `t${i}`, kind: "retainer", cents: 100000 * (i + 1), next: `2027-01-${day + (n - i)}`, notice: 4 }], from: "typed", at: iso() })));
  const [three, four] = [moneyPage(loose(3)), moneyPage(loose(4))];
  check("three opt-outs in January are a card each: the soonest first, the others behind the line under it", three.moves.length === 1 && three.moves[0].client === "c2" && three.more!.moves.length === 2 && cards(three).every((m) => m.kind === "opt-out") && three.more!.words === "2 more can opt out by January.", [three.moves.map((m) => m.kind), three.more?.words]);
  const one = four.moves[0];
  eq("four of them are one card", [four.moves.length, one.kind, one.id, one.label, one.title, one.line, one.hot, one.buttons, four.more], [1, "opt-outs", "outs:2027-01", "First on January 7", "4 clients can opt out in January.", null, true, [{ label: "See them", act: "clients" }], null]);
  eq("...with everyone on it, the soonest first", one.clients!.map((c) => [c.id, c.pays, c.until]), [["c3", "$4,000 a month", "Can opt out until January 7"], ["c2", "$3,000 a month", "Can opt out until January 8"], ["c1", "$2,000 a month", "Can opt out until January 9"], ["c0", "$1,000 a month", "Can opt out until January 10"]]);
  check("...each client's own page still has its next step, and putting the card off puts all of them off", four.clients.every((c) => c.next?.label === "Ask for 6 months") && !moneyPage(after(loose(4), { op: "later", move: one.id, day: "2027-01-06" })).moves.length, [four.clients.map((c) => c.next)]);
  check("...on the day itself the first is today", moneyPage(onDay(loose(4), "2027-01-07")).moves[0].label === "First one today");

  // Deals whose month passed unsigned.
  const lark = { id: "d1", name: "Larkfield Energy", cents: 1_200_000, start: "2027-02", months: 6 };
  const card = (day: string, ...deals: unknown[]) => moneyPage(src(day, [], deals));
  const slip1 = card("2027-03-05", lark);
  eq("a deal whose month passed: its own card, They signed first, and it still counts", slip1.moves.map((m) => [m.label, m.title, m.line, m.buttons.map((b) => b.label)]).concat([usd(slip1) as never, slip1.leftOut as never]), [["Not signed in February", "Larkfield Energy moved to March.", "$12,000 a month now runs from March to August.", ["They signed", "Follow up", "Change date", "Deal is lost"]], [0, 72000], null]);
  const slip2 = card("2027-04-02", lark);
  eq("...a second time: out of Best case by itself, and said on its card", slip2.moves.map((m) => [m.label, m.title, m.line, m.buttons.map((b) => b.label)]).concat([usd(slip2) as never, slip2.leftOut!.words as never, slip2.leftOut!.deals.map((d) => d.out) as never]), [["Moved 2 times", "Is the Larkfield Energy deal still real?", "$72,000 doesn't count until you answer.", ["Still real", "They signed", "Change date", "Deal is lost"]], [0, 0], "1 deal left out", [true]]);
  const three3 = card("2027-04-02", lark, { id: "d2", name: "Birchwell Software", cents: 700_000, start: "2027-03", months: 6 }, { id: "d3", name: "Alderbrook Labs", cents: 1_500_000, once: true, start: "2027-03" });
  eq("several of them share one card, and each has its own behind it", [three3.moves.map((m) => [m.id, m.title, m.line, m.deals!.length, m.buttons.map((b) => b.label)]), three3.late.map((m) => [m.id, m.line])], [[["moved:all", "3 deals moved to April.", "$72,000 doesn't count until you answer.", 3, ["Go one by one", "Keep in April"]]], [["moved:d3", "$15,000 once now counts in April."], ["real:d1", "$72,000 doesn't count until you answer."], ["moved:d2", "$7,000 a month now runs from April to September."]]]);

  // "Still real" is one record, on the deal: the Pipeline asks no more either.
  on("2027-04-02");
  await put(golden, [larkfield()]);
  const inDoubt = async () => P.inDoubt((await entry("mo_lark"))!, "2027-04-02");
  const deal0 = async () => text((({ updatedAt: _u, markUndo: _m, ...e }) => e)((await entry("mo_lark"))! as unknown as Record<string, unknown>));
  const [asked, before] = [await inDoubt(), await deal0()];
  const real = await ok({ op: "stillReal", deal: "mo_lark" });
  const e = (await entry("mo_lark"))!;
  check("Still real: it counts from this month, and the Pipeline's own card is answered with it", asked && !(await inDoubt()) && e.start === "2027-04" && real.say === "Larkfield Energy counts again." && usd(real.page)[1] === 150000 + 72000 && !real.page.leftOut, [asked, e.start, usd(real.page)]);
  await ok({ op: "undo", id: real.undo! });
  check("...Undo: in doubt again, on both", (await inDoubt()) && (await deal0()) === before && !!(await page()).leftOut);
  await PA.performPipeline(TOK.VERA, { type: "pipeline.keep", ids: ["mo_lark"] } as never);
  check("...and said on the Pipeline's card, Money counts it again too", !(await page()).leftOut && usd(await page())[1] === 222000, usd(await page()));
  on(TODAY);
  await reset();
}

/* ---------- 2c. the day a month of pay starts on never changes ---------- */
part("2c. A new price and a new term, by the hour, the month, the quarter and the year");
{
  const at0 = "2027-01-04";
  const with1 = (name: string, term: object, today = at0) => after(src(today), { op: "addClient", name, term });
  const id = (s: Src) => s.clients[0].id;
  const facts = (s: Src) => moneyPage(s).clients[0].facts.map((f) => `${f.label}: ${f.value}`);
  const year = (s: Src) => usd(moneyPage(s));

  const cop = with1("Coppervale Health", { amount: 8500, start: "2026-10", until: "2027-03-15", then: "monthly", notice: 30 });
  check("locked in to March 15, then by the month: March is locked in for its first 15 days and pays in full, and the page's days agree", text(year(cop)) === text([17000 + 4113, 102000]) && text(facts(cop)) === text(["Last day to opt out: February 13", "Then month to month: March 16"]), [year(cop), facts(cop)]);

  const harbor = with1("Harborline Data", { kind: "hourly", amount: 200, hours: 20, start: "2026-10", months: 6, then: "monthly", notice: 30 });
  const dearer = after(harbor, { op: "newPrice", client: id(harbor), amount: "$250", from: "2027-04" });
  eq("$200 an hour, $250 from April: the same agreement, three months at the old price and nine at the new", [year(dearer), dearer.clients[0].terms.length, facts(dearer)], [[0, 57000], 1, ["Last day to opt out: March 1", "Then month to month: April 1", "New price in April: $250 an hour", "Usual hours: 20 a month"]]);
  const loose = with1("Harborline Data", { kind: "hourly", amount: 200, hours: 20, start: "2026-03", until: "2026-08-31", then: "monthly", notice: 30 });
  eq("...the same long after the locked time", year(after(loose, { op: "newPrice", client: id(loose), amount: 250, from: "2027-02" })), [0, 59000]);
  const twiceUp = after(dearer, { op: "newPrice", client: id(harbor), amount: 260, from: "2027-04" });
  eq("...changed again for the same month: the newest price, once", [year(twiceUp), twiceUp.clients[0].terms[0].steps], [[0, 12000 + 5200 * 9], [{ from: "2027-04-01", cents: 26000 }]]);
  check("...and paid by the month instead, an hour's later price goes", after(dearer, { op: "setTerm", client: id(harbor), term: dearer.clients[0].terms[0].id, set: { kind: "retainer", amount: 5000 } }).clients[0].terms[0].steps === undefined);

  const dun = with1("Dunmere Freight", { amount: 30000, every: 3, start: "2026-10", notice: 30 });
  const up = after(dun, { op: "newPrice", client: id(dun), amount: "36,000", from: "2027-02" });
  check("$30,000 a quarter, $36,000 from February: from February, and said as a quarter's", text(year(up)[1]) === "142000" && facts(up).includes("New price in February: $36,000 a quarter") && moneyPage(up).months[1].best === 1_200_000, [year(up), facts(up)]);
  const annual = with1("Dunmere Freight", { amount: 120000, every: 12, start: "2026-01-01", until: "2026-12-31", then: "monthly", notice: 30 }, "2026-12-10");
  const again = after(annual, { op: "renewed", client: id(annual), months: 6 });
  eq("$120,000 a year, renewed for 6 months: committed to June 30, and never more than a twelfth in a month", [year(again), moneyPage(again).months.every((m) => m.best === 1_000_000), moneyPage(again).clients[0].committedTo?.day], [[70000, 120000], true, "2027-06-30"]);
}

/* ---------- 2d. renewals, pauses, days put off ---------- */
part("2d. They renewed, a pause, a day picked, and who comes first");
{
  const T1 = (o: object) => ({ kind: "retainer", ...o });
  const C1 = (id: string, name: string, ...terms: object[]) => ({ id, name, terms, from: "typed", at: "2026-06-01T00:00:00.000Z" });
  const all = (s: Src) => ((p) => [...p.moves, ...(p.more?.moves ?? [])])(moneyPage(s));
  const card = (s: Src, id: string) => all(s).find((m) => m.id === id);
  const saying = (s: Src, op: Op) => ((r) => r.say)(applyMoney(s, op as MoneyOp, { id: `t${++taps}`, at: `${s.today}T12:00:00.000Z` }));
  const best = (s: Src) => k(moneyPage(s).months.map((m) => m.best));
  const one = (s: Src) => [...moneyPage(s).clients, ...moneyPage(s).past][0];
  const fact = (s: Src, label: string) => one(s).facts.find((f) => f.label === label)?.value ?? null;
  const renew = (months: number, more: object = {}): Op => ({ op: "renewed", client: "c1", months, ...more });
  const norwood = src(TODAY, [C1("c1", "Norwood Dental", T1({ id: "t1", cents: 400000, start: "2026-10-14", next: "2027-01-14", notice: 30 }))]);
  const copper = src(TODAY, [C1("c1", "Coppervale Health", T1({ id: "t1", cents: 850000, start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30 }))]);

  // "They renewed" goes on with what is on file.
  const six = after(norwood, renew(6));
  eq("Norwood renews for 6 months: from their next month, to July 13", [saying(norwood, renew(6)), usd(moneyPage(six)), all(six).length], ["Norwood Dental renewed through July 13.", [24000, 48000], 0]);
  const twelve = after(six, renew(12));
  eq("...12, not 6: the same renewal, put right", [saying(six, renew(12)), twelve.clients[0].terms.length, twelve.clients[0].terms[1].until], ["Norwood Dental renewed through January 13, 2028.", 2, "2028-01-13"]);
  check("...and told once more, nothing changes", saying(twelve, renew(12)) === "Norwood Dental renewed through January 13, 2028." && kept(after(onDay(twelve, "2027-01-20"), renew(12))) === kept(twelve), after(onDay(twelve, "2027-01-20"), renew(12)).clients[0].terms);
  const harbor = (then: string) => src("2027-10-05", [C1("c1", "Harborline Data", T1({ id: "t1", cents: 700000, start: "2026-10-01", until: "2027-09-30", then, notice: 30 }))]);
  for (const then of ["ends", "monthly"]) eq(`ended September 30 (${then}), told on October 5: the new six months are from October 1`, ((s) => [s.clients[0].terms[1].start, one(s).committedTo?.words, usd(moneyPage(s))[0], all(s).length])(after(harbor(then), renew(6))), ["2027-10-01", "March 31", 42000, 0]);
  // Told months later: still from the day after the old end. A term that would be over by now isn't meant.
  const late = (then: string) => onDay(harbor(then), "2028-01-05");
  for (const then of ["ends", "monthly"])
    eq(`...told on January 5 (${then}): six months from October 1 all the same, and three months would be over, so those start with their next one`, [renew(6), renew(3)].map((op) => ((s) => [s.clients[0].terms[1].start, s.clients[0].terms[1].until, usd(moneyPage(s))[0], all(s).map((m) => m.id).join()])(after(late(then), op))), [["2027-10-01", "2028-03-31", 21000, "renew:c1"], then === "ends" ? ["2028-01-01", "2028-03-31", 21000, "renew:c1"] : ["2028-02-01", "2028-04-30", 28000, "renew:c1"]]);
  const july = after(copper, { op: "newPrice", client: "c1", amount: 9350, from: "2027-07" });
  const firm = after(july, renew(12));
  eq("$9,350 from July was agreed; they renew for 12 months: that price stays, is said, and all of it is committed", [usd(moneyPage(july)), usd(moneyPage(firm)), fact(july, "New price in July"), fact(firm, "New price in July"), all(firm).length], [[25500, 107100], [107100, 107100], "$9,350 a month", "$9,350 a month", 0]);
  eq("...at another price: that one, from April on", [usd(moneyPage(after(july, renew(12, { amount: "9,000" })))), fact(after(july, renew(12, { amount: "9,000" })), "New price in April")], [[106500, 106500], "$9,000 a month"]);
  const gone = after(copper, { op: "leaving", client: "c1", day: "2026-12-20" });
  eq("they left December 20, then renewed for 6 months: no month in between is lost", [best(gone), best(after(gone, renew(6))), one(after(gone, renew(6))).committedTo?.words, one(after(gone, renew(6))).leaving], ["0 0 0 0 0 0 0 0 0 0 0 0", "8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5", "September 30", null]);
  check("...They're staying puts them back at work, and the contract as it was", kept(after(gone, { op: "leaving", client: "c1", day: null })) === kept(copper));
  const kestrel = src("2027-04-20", [C1("c1", "Kestrel Bio", T1({ id: "t1", cents: 600000, start: "2026-10-01", until: "2027-03-31", then: "ends" }))]);
  const stay = after(after(kestrel, { op: "leaving", client: "c1", day: "2027-03-31" }), { op: "leaving", client: "c1", day: null });
  eq("a contract that ended March 31, and They're staying: they are at work, by the month, never at $0", [saying(kestrel, { op: "leaving", client: "c1", day: null }), usd(moneyPage(stay))[1], one(stay).over, one(stay).line], ["Kestrel Bio is staying.", 72000, false, "Committed through Apr 30"]);
  eq("They renewed clears every card about the old end", [all(onDay(copper, "2027-02-20")).map((m) => m.id), all(after(onDay(copper, "2027-02-20"), renew(6))).map((m) => m.id)], [["renew:c1"], []]);

  // Work that ended by itself is asked about once, and both answers are taken.
  const two = src(TODAY, [C1("c1", "Dunmere Freight", T1({ id: "t1", cents: 900000, start: "2026-07-01", until: "2026-12-31", then: "ends" }), { id: "t2", kind: "hourly", cents: 15000, hours: 10, start: "2026-07-01", next: "2027-01-01", notice: 0 })]);
  const asks = card(two, "still:c1")!;
  eq("a $9,000 retainer ended beside work by the hour: the question is about that pay", [asks.title, asks.buttons.map((b) => b.label), usd(moneyPage(two))[1]], ["Does Dunmere Freight still pay $9,000 a month?", ["Yes, they do", "No, that ended"], 18000]);
  const [yes_, no_] = [after(two, { op: "still", client: "c1", yes: true }), after(two, { op: "still", client: "c1", yes: false })];
  eq("...yes, and it goes on by the month; no, and the hours go on alone", [usd(moneyPage(yes_))[1], card(yes_, "still:c1") ?? null, saying(two, { op: "still", client: "c1", yes: false }), usd(moneyPage(no_))[1], card(no_, "still:c1") ?? null], [126000, null, "Dunmere Freight's $9,000 a month ended December 31.", 18000, null]);
  const both = src(TODAY, [C1("c1", "Dunmere Freight", T1({ id: "t1", cents: 900000, start: "2026-07-01", until: "2026-12-31", then: "ends" }), T1({ id: "t2", cents: 100000, start: "2026-07-01", until: "2026-12-31", then: "ends" }))]);
  eq("two agreements that ended on one day: one question for both", [card(both, "still:c1")?.title, one(both).pays, usd(moneyPage(after(both, { op: "still", client: "c1", yes: true })))[1], one(after(both, { op: "still", client: "c1", yes: false })).line], ["Are you still working with Dunmere Freight?", "$10,000 a month", 120000, "Last day Dec 31, 2026"]);
  eq("away for ten months: a contract that ended meanwhile is still asked about", [card(onDay(both, "2027-10-20"), "still:c1")?.title ?? null, card(onDay(both, "2028-03-01"), "still:c1") ?? null], ["Are you still working with Dunmere Freight?", null]);

  // A pause is changed like a last day, and a second one never wipes the first.
  const feb = after(copper, { op: "pause", client: "c1", from: "2027-02", to: "2027-02" });
  const may = after(feb, { op: "pause", client: "c1", from: "2027-05", to: "2027-06" });
  eq("a pause in February, then one from May to June: both count", [best(feb), best(may)], ["8.5 0 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5 8.5", "8.5 0 8.5 8.5 0 0 8.5 8.5 8.5 8.5 8.5 8.5"]);
  const longer = after(may, { op: "pause", client: "c1", from: "2027-05", to: "2027-07", was: "2027-05" });
  eq("...the second one changed: the first stays", [best(longer), longer.clients[0].pauses], ["8.5 0 8.5 8.5 0 0 0 8.5 8.5 8.5 8.5 8.5", [{ from: "2027-02", to: "2027-02" }, { from: "2027-05", to: "2027-07" }]]);
  const march = onDay(longer, "2027-03-05");
  eq("March 5: February's is over, and that is the one asked about, not May's", [card(march, "back:c1")?.title, one(march).paused, fact(march, "Paused")], ["Did work start again at Coppervale Health?", { from: "2027-02", to: "2027-02", words: "Paused Feb" }, "May to July"]);
  const on_ = after(march, { op: "pause", client: "c1", from: null });
  check("...Yes, it did: not asked again, February stays at $0 and May to July stays off", !card(on_, "back:c1") && best(on_) === best(march) && text(on_.clients[0].pauses) === text([{ from: "2027-02", to: "2027-02", back: true }, { from: "2027-05", to: "2027-07" }]), on_.clients[0].pauses);
  eq("...asked until it is answered, for three months after the pause", ["2027-04-05", "2027-05-31", "2027-06-01"].map((d) => card(onDay(feb, d), "back:c1")?.title ?? null), ["Did work start again at Coppervale Health?", "Did work start again at Coppervale Health?", null]);
  const goes = after(march, { op: "pause", client: "c1", from: "2027-02", to: "2027-03", was: "2027-02" });
  eq("...it goes on until March: March is $0 too", [saying(march, { op: "pause", client: "c1", from: "2027-02", to: "2027-03", was: "2027-02" }), best(goes), one(goes).line], ["Coppervale Health is paused from February to March.", "0 8.5 0 0 0 8.5 8.5 8.5 8.5 8.5 8.5 8.5", "Paused through March"]);
  const open_ = onDay(after(copper, { op: "pause", client: "c1", from: "2027-02", to: null }), "2027-04-05");
  const again = after(open_, { op: "pause", client: "c1", from: null });
  eq("off since February with no end, and back on in April: those two months stay off", [usd(moneyPage(open_))[1], usd(moneyPage(again))[1], again.clients[0].pauses], [0, 102000, [{ from: "2027-02", to: "2027-03", back: true }]]);
  eq("a pause nobody has begun, called off: it never was", kept(after(feb, { op: "pause", client: "c1", from: null })), kept(copper));

  // "Pick a day" never passes the card's own last useful day.
  const put_ = (s: Src, move: string, day: string) => [saying(s, { op: "later", move, day }), applyMoney(s, { op: "later", move, day } as MoneyOp, { id: "x", at: `${s.today}T12:00:00.000Z` })] as const;
  eq("a day after the last day to opt out: the card is back the day before it, and that is what is said", ["2027-01-08", "2027-01-15", "2027-03-01"].map((d) => put_(norwood, "out:c1", d)[0]), ["Back on your list January 8.", "Back on your list January 14.", "Back on your list January 14."]);
  const last_ = onDay(norwood, "2027-01-15");
  eq("...on the last day itself there is no other day to pick", [card(last_, "out:c1")!.label, card(last_, "out:c1")!.buttons.map((b) => b.label), put_(last_, "out:c1", "2027-01-20")[0]], ["Last day", ["Ask for 6 months"], "Today is the last day to act on this."]);
  const lost: unknown[] = [];
  for (const base of [norwood, copper, two, feb, kestrel, harbor("ends")])
    for (let d = 0; d < 120; d += 3) {
      const s = onDay(base, back(base.today, -d));
      for (const m of all(s).filter((x) => x.buttons.some((b) => b.act === "pickDay")))
        for (const far of [1, 20, 200]) {
          const r = applyMoney(s, { op: "later", move: m.id, day: back(s.today, -far) } as MoneyOp, { id: "x", at: `${s.today}T12:00:00.000Z` });
          const day = r.ok ? r.source.later[m.id] : null;
          if (!day || !card(onDay(r.ok ? r.source : s, day), m.id) || (m.until && day > m.until)) lost.push([s.today, m.id, m.until, far, day]);
        }
    }
  check("...whatever card and whatever day: the card is there again on the day it said", !lost.length, [lost.length, lost[0]]);

  // "Up for renewal by April" is what could stop by then: never pay that is locked in, whatever it does meanwhile.
  const tile = (s: Src) => ((r) => [r.cents / 100, r.clients.length])(moneyPage(s).renewals);
  const locked_ = (o: object) => src(TODAY, [C1("c1", "Coppervale Health", T1({ id: "t1", cents: 850000, start: "2026-10-01", until: "2027-12-31", then: "monthly", notice: 30, ...o }))]);
  eq(
    "up for renewal by April: a lock that ends March 31 and a month to month client are; locked in all year, on pause in April, stepping down in April or by the hour are not; what ends March 31 is",
    [copper, norwood, locked_({}), after(locked_({}), { op: "pause", client: "c1", from: "2027-04", to: "2027-04" }), locked_({ steps: [{ from: "2027-04-01", cents: 700000 }] }), locked_({ kind: "hourly", cents: 25000, hours: 20, until: "2027-06-30" }), locked_({ until: "2027-03-31", then: "ends" }), locked_({ kind: "hourly", cents: 25000, hours: 20, until: "2027-03-31", then: "ends" })].map(tile),
    [[8500, 1], [4000, 1], [0, 0], [0, 0], [0, 0], [0, 0], [8500, 1], [5000, 1]],
  );

  // What ends comes before clients who pay from month to month.
  const month = (i: number, name: string, next: string) => C1(`m${i}`, name, T1({ id: `mt${i}`, cents: 300000 + i * 100000, next, notice: 5 }));
  const many_ = src(TODAY, [month(1, "Norwood Dental", "2027-01-12"), month(2, "Dunmere Freight", "2027-01-14"), month(3, "Harborline Data", "2027-01-20"), { ...copper.clients[0], id: "e1" }, C1("e2", "Kestrel Bio", T1({ id: "et2", cents: 600000, start: "2026-10-01", until: "2027-02-28", then: "ends" }))]);
  eq("three clients by the month and two contracts that end: one of the first, and both that end", ((p) => [p.moves.map((m) => m.id), p.more?.words])(moneyPage(many_)), [["out:m1", "renew:e2", "renew:e1"], "2 more can opt out by January."]);

  // They said yes and nobody signed: there is always a way on.
  const wait = src(TODAY, [C1("c1", "Harborline Data", T1({ id: "t1", cents: 300000, start: "2027-02-01", until: "2027-07-31", then: "ends", unsigned: true }))]);
  const sign = card(wait, "sign:c1")!;
  eq("said yes, not signed: its card, with They signed first, and the same button on its page", [sign.title, sign.line, sign.label, sign.buttons[0], one(wait).next, usd(moneyPage(wait))], ["Did Harborline Data sign?", "$3,000 a month from February for 6 months.", "Said yes", { label: "They signed", act: "signed" }, { label: "They signed", act: "signed" }, [0, 18000]]);
  const [slip1, slip2] = [onDay(wait, "2027-03-03"), onDay(wait, "2027-04-03")];
  eq("...the month passed: it moves to March with its end", [card(slip1, "sign:c1")?.label, usd(moneyPage(slip1)), best(slip1)], ["Not signed in February", [0, 18000], "3 3 3 3 3 3 0 0 0 0 0 0"]);
  eq("...a second time: out of Best case until the member answers", [card(slip2, "real:c1")?.title, card(slip2, "real:c1")?.line, card(slip2, "real:c1")?.buttons.map((b) => b.label), usd(moneyPage(slip2))], ["Is the Harborline Data deal still real?", "$18,000 doesn't count until you answer.", ["Still real", "They signed"], [0, 0]]);
  const real = after(slip2, { op: "stillReal", client: "c1" });
  eq("...Still real: counted again from April; signed: committed", [saying(slip2, { op: "stillReal", client: "c1" }), usd(moneyPage(real)), usd(moneyPage(after(slip2, { op: "signed", client: "c1" })))], ["Harborline Data counts again.", [0, 18000], [18000, 18000]]);

  // A line on a client's page says the same as the rest of it.
  const lines = (s: Src) => ((c) => [c.line, c.sub])(one(s));
  const hour = src(TODAY, [C1("c1", "Kestrel Bio", { id: "t1", kind: "hourly", cents: 25000, hours: 20, start: "2027-01-01", until: "2027-06-30", then: "monthly", notice: 30 })]);
  eq("by the hour and locked in: both lines say so", lines(hour), ["Contract ends Jun 30", "$250 an hour for about 20 hours a month to June 30"]);
  eq("leaving before the locked time is over: both lines say the last day", lines(after(copper, { op: "leaving", client: "c1", day: "2027-02-28" })), ["Last day Feb 28", "$8,500 a month"]);
  const next_ = src("2027-11-01", [C1("c1", "Alderbrook Labs", T1({ id: "t1", cents: 1_700_000, start: "2027-10-31", until: "2028-10-30", then: "ends" }))]);
  eq("a day eleven months ahead has its year", [lines(next_)[0], fact(next_, "Contract ends")], ["Contract ends Oct 30, 2028", "October 30, 2028"]);
  const ten = (until: string) => lines(src("2027-11-30", [C1("c1", "Coppervale Health", T1({ id: "t1", cents: 850000, start: "2027-10-01", until, then: "monthly", notice: 30 }))]));
  eq("...so has September 30 said on November 30, which was two months ago; May 31 is plain", [ten("2028-09-30"), ten("2028-05-31")], [["Contract ends Sep 30, 2028", "$8,500 a month to September 30, 2028"], ["Contract ends May 31", "$8,500 a month to May 31"]]);
  const mixed = src("2027-07-15", [C1("c1", "Kestrel Bio", T1({ id: "t1", cents: 900000, start: "2026-10-01", until: "2027-03-31", then: "ends" }), { id: "t2", kind: "project", cents: 500000, start: "2027-04-01", until: "2027-06-30" })]);
  eq("pay by the month ended March 31, a project June 30: the line gives that pay its own last day", lines(mixed), ["Ended Jun 30", "$9,000 a month until March 31"]);
  eq("$36,000 a quarter from February: the agreement's own row says a quarter too", one(src(TODAY, [C1("c1", "Dunmere Freight", T1({ id: "t1", cents: 3_000_000, every: 3, start: "2026-10-01", notice: 30, steps: [{ from: "2027-02-01", cents: 3_600_000 }] }))])).terms[0].rows.filter((r) => /36,000/.test(r.value)).map((r) => r.value), ["$36,000 a quarter from February"]);
  eq("a share both agreements have is said once", one(after(src(TODAY, [C1("c1", "Coppervale Health", T1({ id: "t1", cents: 850000, start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30, share: "2% of new revenue" }))]), renew(6))).facts.filter((f) => /2%/.test(f.value)).length, 1);
  // They may leave early, or no hours are sure: the card on Money and the client's page name the same day, or none.
  const early = src(TODAY, [C1("c1", "Coppervale Health", T1({ id: "t1", cents: 850000, start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30, early: 30 }))]);
  const unsureHours = src(TODAY, [C1("c1", "Kestrel Bio", { id: "t1", kind: "hourly", cents: 25000, hours: 20, start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30 })]);
  eq("locked in to March 31 with a way out on 30 days: the card and the page both say February 28", [card(early, "renew:c1")?.label, one(early).committedTo?.words, one(early).line, usd(moneyPage(early))[0]], ["Committed through February 28", "February 28", "Committed through Feb 28", 17000]);
  eq("by the hour with no fewest hours: nothing is committed, so the card doesn't say it is", [card(unsureHours, "renew:c1")?.label, one(unsureHours).committedTo, usd(moneyPage(unsureHours))[0]], ["56 days left", null, 0]);

  // "No, that ended" about one of two agreements, and it goes on after all.
  const own = (set: object): Op => ({ op: "setTerm", client: "c1", term: "t1", set });
  eq("No, that ended, and it goes on after all: said on the agreement's own form, or by a late Yes, it is there again", [own({ then: "monthly" }), { op: "still", client: "c1", yes: true } as Op, own({ until: "2027-06-30" }), own({ notice: 30 })].map((op) => usd(moneyPage(after(no_, op)))[1]), [126000, 126000, 18000 + 6 * 9000, 18000]);
  const older = src(TODAY, [C1("c1", "Dunmere Freight", T1({ id: "t0", cents: 200000, start: "2026-01-01", until: "2026-09-30", then: "ends", left: "2026-09-30" }), T1({ id: "t1", cents: 500000, start: "2026-07-01", until: "2026-12-31", then: "ends" }))]);
  const onward = after(older, { op: "still", client: "c1", yes: true });
  check("...a Yes about the newest one, sent twice, never brings back one that ended before it", usd(moneyPage(onward))[1] === 60000 && kept(after(onward, { op: "still", client: "c1", yes: true })) === kept(onward), onward.clients[0].terms);

  // Which work "They renewed" is about: the most they pay, also when that ran out a few days ago beside smaller work.
  const beside = src(TODAY, [C1("c1", "Harborline Data", T1({ id: "t1", cents: 150000, start: "2026-08-01", next: "2027-02-01", notice: 30 }), T1({ id: "t2", cents: 800000, start: "2026-07-01", until: "2026-12-20", then: "ends" }))]);
  eq("$8,000 a month ran out December 20 beside $1,500 that goes on: the renewal is of the $8,000, from December 21, and the sheet says so", [one(beside).renewsTerm, one(beside).renewsFrom.day, one(beside).renewsBeside, after(beside, renew(6)).clients[0].terms.map((t) => [t.cents / 100, t.start, t.until ?? null]).at(-1), usd(moneyPage(after(beside, renew(6))))], ["t2", "2026-12-21", "$1,500 a month for the other work stays the same.", [8000, "2026-12-21", "2027-06-20"], [43000, 18000 + 5 * 8000]]);
  const pine = src(TODAY, [C1("c1", "Pinecrest Labs", { id: "t1", kind: "project", cents: 1_500_000, until: "2027-02-26" })]);
  const kept6 = after(pine, renew(6, { amount: 5000 }));
  eq("after a one-time project, 6 months at $5,000, told twice, then 12: one agreement each time, the same one put right", [kept6, after(kept6, renew(6, { amount: 5000 })), after(kept6, renew(12)), after(kept6, renew(12, { amount: 5500 }))].map((s) => [s.clients[0].terms.length, s.clients[0].terms[1].until, usd(moneyPage(s))[0]]), [[2, "2027-08-26", 30000], [2, "2027-08-26", 30000], [2, "2028-02-26", 55000], [2, "2028-02-26", 60500]]);
  const like = { op: "addTerm", client: "c1", set: { kind: "project", amount: 15000, until: "2027-02-26" } } as Op;
  eq("a project just like the one on file: that is said, and nothing is added", [saying(pine, like), kept(after(pine, like)) === kept(pine)], ["That project is on the list already.", true]);

  // A pause that is over, and work is not back on.
  const quiet = onDay(feb, "2027-03-05");
  eq("a pause that is over: Yes, it did, or Not yet; with no end known, a day to pick", [card(quiet, "back:c1")?.buttons, card(onDay(after(copper, { op: "pause", client: "c1", from: "2027-02", to: null }), "2027-03-05"), "back:c1")?.buttons.map((b) => b.act)], [[{ label: "Yes, it did", act: "backOn" }, { label: "Not yet", act: "notYet" }], ["backOn", "pickDay"]]);
  const notYet = after(quiet, { op: "pause", client: "c1", from: one(quiet).paused!.from, to: "2027-03", was: one(quiet).paused!.from });
  eq("...Not yet: March is off too, one pause, and April asks again", [moneyPage(notYet).months[0].best, notYet.clients[0].pauses, !!card(notYet, "back:c1"), card(onDay(notYet, "2027-04-02"), "back:c1")?.label], [0, [{ from: "2027-02", to: "2027-03" }], false, "Paused through March"]);

  // A headline names everyone it depends on.
  const goal = { goal: [{ from: "2027-01", cents: 2_000_000 }] };
  const sure5 = C1("c0", "Coppervale Health", T1({ id: "t0", cents: 500000, start: "2026-10-01", until: "2028-03-31", then: "monthly", notice: 30 }));
  const waits = (id: string, name: string, cents: number) => C1(id, name, T1({ id: `t${id}`, cents, start: "2027-02-01", until: "2028-01-31", then: "ends", unsigned: true }));
  const offer = (id: string, name: string, cents: number) => ({ id, name, cents, start: "2027-02", months: 12 });
  const says = (clients: unknown[], deals: unknown[]) => moneyPage(src(TODAY, clients, deals, goal)).head.title.replace("You pass $20,000 in February ", "");
  eq(
    "$20,000 needs both, one who said yes and one proposal; three of them; or the larger of two alone",
    [says([sure5, waits("c1", "Pinecrest Labs", 800000)], [offer("d1", "Larkfield Energy", 800000)]), says([sure5, waits("c1", "Pinecrest Labs", 500000)], [offer("d1", "Larkfield Energy", 500000), offer("d2", "Birchwell Software", 500000)]), says([sure5, waits("c1", "Pinecrest Labs", 300000), waits("c2", "Kestrel Bio", 1500000)], []), says([sure5], [offer("d1", "Pinecrest Labs", 300000), offer("d2", "Larkfield Energy", 1500000)])],
    ["if Pinecrest and Larkfield sign.", "if three deals sign.", "if Kestrel signs.", "if Larkfield signs."],
  );
}

/* ---------- 3. a deal, from Proposal to a client ---------- */
part("3. A deal that is won");
{
  /** A tap on a deal, from a page that shows it as it is now: it says the stage, and the terms, that page showed. */
  const pipe = async (a: Record<string, unknown>, who: Who = "VERA") => {
    const e = (await T.loadState()).pipeline?.[ID[who]]?.entries.find((x) => x.id === a.id);
    const showed = a.type === "pipeline.move" || a.type === "pipeline.reopen" ? { from: e?.stage } : a.type === "pipeline.won" ? { seen: e?.won?.at } : {};
    // A won deal is opened again first: the Pipeline closes no deal that is won.
    if (a.type === "pipeline.move" && a.stage === "lost" && e?.stage === "won") {
      await PA.performPipeline(TOK[who], { type: "pipeline.move", id: a.id, stage: "proposal", from: "won" } as never);
      return PA.performPipeline(TOK[who], { ...a, from: "proposal" } as never);
    }
    return PA.performPipeline(TOK[who], { ...showed, ...a } as never);
  };
  /** What the page adds up to, and who is on it: [committed, best case, clients called this]. */
  const now = async (name = "Larkfield Energy") => ((p) => [...usd(p), [...p.clients, ...p.past].filter((c) => c.face.name === name).length])(await page());
  const cards = (p: MoneyPage) => [...p.moves, ...(p.more?.moves ?? [])];
  const card = async (id: string) => cards(await page()).find((m) => m.id === id);
  const filed = async () => (await book())!.clients.flatMap((c) => c.terms.filter((t) => t.deal).map((t) => [c.name, t.id, t.cents / 100, t.start, t.until ?? null]));
  const [PROPOSED, SIGNED, LOST] = [[29500, 222000, 0], [101500, 282000, 1], [29500, 150000, 0]];

  /* What happens after the months proposed: said once on the deal, and never asked again. */
  await reset();
  await pipe({ type: "pipeline.terms", id: "mo_lark", amount: 2000, per: "month", start: "2027-02", months: 3, then: "monthly" } as never);
  eq("3 months, then month to month: Best case has all eleven, the last eight marked as after", ((p) => [p.sum.pipeline / 100, p.sum.best / 100, p.rows.find((r) => r.id === "mo_lark")!.cells.map((c) => (c.after ?? 0) / 100)])(await page()), [22000, 172000, [0, 0, 0, 0, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000]]);
  await pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-02" });
  eq("...signed: 3 months committed, the rest a forecast, the same Best case", [await now(), client(await page(), "Larkfield Energy").terms[0].value.then, (await page()).needPay.length], [[35500, 172000, 1], "monthly", 0]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  eq("...and it is on file so", ((t) => [t.until, t.then])((await book())!.clients.at(-1)!.terms[0]), ["2027-04-30", "monthly"]);
  await reset();
  await pipe({ type: "pipeline.terms", id: "mo_lark", months: 4, then: "ends" } as never);
  eq("4 months, then it ends", ((p) => [p.sum.pipeline / 100, !!p.rows.find((r) => r.id === "mo_lark")!.cells.some((c) => c.after)])(await page()), [48000, false]);
  await pipe({ type: "pipeline.terms", id: "mo_lark", months: null } as never);
  eq("...ongoing after all: nothing comes after it", [(await entry("mo_lark"))!.months, (await entry("mo_lark"))!.then], [undefined, undefined]);

  await reset();
  const s = await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { amount: 11000, start: "2027-03", months: 12, then: "renews", renewMonths: 12, notice: 60 } });
  const c = (await book())!.clients.at(-1)!;
  const e = (await entry("mo_lark"))!;
  check("signed: a client on the terms that were signed, by its company", c.name === "Larkfield Energy" && c.companyId === CO.lark[0] && c.from === "won" && c.dealId === "mo_lark" && c.terms.length === 1 && c.terms[0].id === "mt_mo_lark" && c.terms[0].cents === 1_100_000 && c.terms[0].until === "2028-02-29" && c.terms[0].then === "renews" && s.id === c.id, c);
  check("...and Won in the Pipeline, in the same change, from the month work starts", e.stage === "won" && e.won?.start === "2027-03" && s.page.sum.pipeline === 0, e.won);
  check("...the price typed in Money stays in Money: the deal keeps the one typed on it, and its log names neither", e.won?.rate === 12000 && !/11,?000/.test(JSON.stringify(e)), [e.won, e.log]);
  const again = await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { amount: 11500 } });
  check("asked again: that client changes, and nobody is added", (await book())!.clients.length === 4 && (await book())!.clients.at(-1)!.terms[0].cents === 1_150_000 && again.say === "Larkfield Energy is signed." && !/11,?500/.test(JSON.stringify(await entry("mo_lark"))), (await book())!.clients.at(-1));

  /* Won on the Pipeline page. */
  await reset();
  eq("a proposal of $12,000 for 6 months from February", await now(), PROPOSED);
  await pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-02" });
  let p = await page();
  check("won in the Pipeline: it counts at once, as if it was signed here, and nothing is asked for", text(await now()) === text(SIGNED) && !p.needPay.length && p.sum.pipeline === 0 && (await book())!.clients.length === 3, [await now(), p.needPay]);
  const news = await card("won:mo_lark");
  eq("...said once, with the two things to tap", [news?.kind, news?.deal, news?.label, news?.title, news?.line, news?.buttons.map((b) => [b.label, b.act]), client(p, "Larkfield Energy").next], ["won", "mo_lark", "From your Pipeline", "Larkfield Energy is a client now.", "$12,000 a month from February for 6 months.", [["Looks right", "looksRight"], ["Change it", "changeIt"]], { label: "Looks right", act: "looksRight" }]);
  const right = await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  check("Looks right: on their list, and no total moves", right.say === "Larkfield Energy is on your list." && text(await now()) === text(SIGNED) && !(await card("won:mo_lark")) && text(await filed()) === text([["Larkfield Energy", "mt_mo_lark", 12000, "2027-02-01", "2027-07-31"]]), [right.say, await now(), await filed()]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  eq("...tapped again on an older page: still one client, one agreement", [await now(), (await filed()).length], [SIGNED, 1]);
  await reset();
  await pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-02" });
  const less = await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { amount: 11000, notice: 60 } });
  eq("Change it: six months at $11,000 committed, eleven in best case, and the deal keeps its own price", [less.say, await now(), (await entry("mo_lark"))!.won!.rate], ["Saved.", [95500, 271000, 1], 12000]);

  /* A signature taken back leaves nothing behind, and nothing of it comes back by itself. */
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "proposal" });
  eq("moved back to Proposal: a proposal again, counted once, and no client", await now(), PROPOSED);
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "lost" });
  eq("moved to Lost: in no total", await now(), LOST);
  later(11 * MIN);
  await ok({ op: "setTerm", client: ids.Norwood, set: { notice: 30, share: "2% of new revenue" } });
  check("...and gone from the record, the client with it", !(await facts()).includes("mt_mo_lark") && !(await facts()).includes("Larkfield") && (await book())!.clients.length === 3, await facts());
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "won" });
  p = await page();
  check("...won after all: by what the deal says, to look at once more, and the 60 days of before are gone", text(await now()) === text(SIGNED) && !!(await card("won:mo_lark")) && client(p, "Larkfield Energy").terms[0].value.notice === "unsure", [await now(), client(p, "Larkfield Energy")?.terms]);

  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { notice: 60 } });
  const whole = await facts();
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "proposal" });
  eq("moved back to Proposal by mistake: a proposal again, out of Committed", await now(), PROPOSED);
  await ok({ op: "setTerm", client: ids.Norwood, set: { notice: 30, share: "2% of new revenue" } });
  await pipe({ type: "pipeline.unsent", id: "mo_lark" });
  check("...and Undo in the Pipeline puts the agreement back whole, 60 days' notice and all, whatever else was saved since", text(await now()) === text(SIGNED) && client(await page(), "Larkfield Energy").terms[0].value.notice === 60 && !(await card("won:mo_lark")), [await now(), client(await page(), "Larkfield Energy")?.terms]);
  check("...to the letter", text(((b) => ({ ...b, clients: b.clients.slice(-1) }))(JSON.parse(await facts()) as MoneyBook).clients) === text((JSON.parse(whole) as MoneyBook).clients.slice(-1)), await facts());

  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "lost" });
  await pipe({ type: "pipeline.remove", id: "mo_lark" });
  check("signed by mistake, moved to Lost and taken out of the pipeline: in no total, and nothing of it is on file", text(await now()) === text(LOST) && !(await facts()).includes("Larkfield") && !(await facts()).includes("mo_lark"), [await now(), await facts()]);

  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  await ok({ op: "renewed", client: (await book())!.clients.at(-1)!.id, months: 6 });
  eq("renewed for 6 more: locked in to January 31, 2028, all twelve months of it", await now(), [29500 + 132000, 282000, 1]);
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "proposal" });
  eq("...the signature taken back: the renewal goes with it", await now(), PROPOSED);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  eq("...signed again: the six months once, nothing in a circle", [await now(), await filed()], [SIGNED, [["Larkfield Energy", "mt_mo_lark", 12000, "2027-02-01", "2027-07-31"]]]);

  /* The newest terms win, wherever they were typed. */
  await reset();
  await pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-02" });
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "proposal" });
  await pipe({ type: "pipeline.terms", id: "mo_lark", amount: 15000, start: "2027-04", months: 12 });
  await pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-04" });
  eq("taken back and signed again at $15,000 for 12 months from April: only that counts, and nothing is asked", [await now(), (await page()).needPay.length], [[29500 + 135000, 150000 + 135000, 1], 0]);
  await reset();
  await pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-02" });
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { notice: 60 } });
  await pipe({ type: "pipeline.won", id: "mo_lark", pricing: "monthly", rate: 15000, start: "2027-02", months: 6 });
  eq("the price changed on the won deal: Money has it at once, and the 60 days stay", [await now(), client(await page(), "Larkfield Energy").terms[0].value.notice], [[29500 + 90000, 150000 + 165000, 1], 60]);
  await ok({ op: "setTerm", client: (await book())!.clients.at(-1)!.id, set: { amount: 13000 } });
  eq("...changed in Money after that: Money's is the newest", [await now(), (await entry("mo_lark"))!.won!.rate], [[29500 + 78000, 150000 + 143000, 1], 15000]);
  await pipe({ type: "pipeline.won", id: "mo_lark", pricing: "monthly", rate: 15000, start: "2027-03", months: 6 });
  eq("...only its first month changed on the deal: the price stays, and so do the six months", [await now(), await filed()], [[29500 + 78000, 150000 + 130000, 1], [["Larkfield Energy", "mt_mo_lark", 13000, "2027-02-01", "2027-07-31"]]]);

  /* One deal is one client and one agreement, however it came in. */
  const LARK = { amount: 12000, start: "2027-02-01", until: "2027-07-31", then: "monthly", notice: 30 };
  const paper = { id: "dr3", at: iso(), from: "sow", file: "Larkfield SOW.pdf", name: "Larkfield Energy", companyId: CO.lark[0], key: "f3", term: { kind: "retainer", cents: 1_200_000, start: "2027-02-01", until: "2027-07-31", then: "monthly", notice: 30 }, rows: [], asks: [] };
  // A minute between one tap and the next.
  // An agreement that came on file signed has won the deal already: there is nothing left to tap.
  const sign = async () => (later(MIN), (await entry("mo_lark"))!.stage === "won" ? undefined : pipe({ type: "pipeline.signed", id: "mo_lark", start: "2027-02" }));
  const move = (stage: string) => (later(MIN), pipe({ type: "pipeline.move", id: "mo_lark", stage }));
  const typed = (term?: object) => (later(MIN), ok({ op: "addClient", name: "Larkfield Energy", ...(term ? { term } : {}) }));
  const WAYS: [string, () => Promise<unknown>][] = [
    ["typed by name with no pay, then won", async () => (await typed(), await sign())],
    ["...and its pay typed after that", async () => (await typed(), await sign(), await ok({ op: "setTerm", client: (await book())!.clients.at(-1)!.id, set: LARK }))],
    ["typed with its pay, then won", async () => (await typed(LARK), await sign())],
    ["...and Looks right on top", async () => (await typed(LARK), await sign(), await ok({ op: "wonTerms", deal: "mo_lark", signed: true }))],
    ["typed with its pay, not signed yet, then won", async () => (await typed({ ...LARK, unsigned: true }), await sign())],
    ["won, then typed with its pay", async () => (await sign(), await typed(LARK))],
    ["won, looked at, then typed with its pay", async () => (await sign(), await ok({ op: "wonTerms", deal: "mo_lark", signed: true }), await typed(LARK))],
    ["its SOW kept, then won", async () => (await ok({ op: "keepDraft", id: "dr3" }), await sign())],
    ["won, then its SOW kept", async () => (await sign(), await ok({ op: "keepDraft", id: "dr3" }))],
    ["signed in Money, then its SOW kept", async () => (await ok({ op: "wonTerms", deal: "mo_lark", signed: true }), await ok({ op: "keepDraft", id: "dr3" }))],
    ["won, looked at, back to Proposal, They signed in Money", async () => (await sign(), await ok({ op: "wonTerms", deal: "mo_lark", signed: true }), await move("proposal"), await ok({ op: "wonTerms", deal: "mo_lark", signed: true }))],
    ["signed in Money, back to Proposal, typed by name, won again", async () => (await ok({ op: "wonTerms", deal: "mo_lark", signed: true }), await move("proposal"), await typed(), await move("won"))],
    ["signed in Money, off the list, back to Proposal, won again", async () => (await ok({ op: "wonTerms", deal: "mo_lark", signed: true }), await ok({ op: "removeClient", client: (await book())!.clients.at(-1)!.id }), await move("proposal"), await move("won"))],
    ["signed in two tabs at once", () => Promise.all([ok({ op: "wonTerms", deal: "mo_lark", signed: true }), ok({ op: "wonTerms", deal: "mo_lark", signed: true })])],
  ];
  const off: unknown[] = [];
  for (const [how, go] of WAYS) {
    await put({ ...golden, drafts: [paper as never] }, [larkfield()]);
    try {
      await go();
      later(12 * MIN);
      const [got, on, q] = [await now(), await filed(), await page()];
      // Saved once more, so what is on file is what the page shows.
      await ok({ op: "setTerm", client: ids.Norwood, set: { share: "2% of new revenue" } });
      if (text(got) !== text(SIGNED) || text(await now()) !== text(SIGNED) || q.needPay.length || q.proposals.count || on.length > 1 || client(q, "Larkfield Energy").terms.length !== 1) off.push([how, got, on, q.needPay.map((x) => x.id), client(q, "Larkfield Energy")?.terms.length]);
    } catch (e) {
      off.push([how, String(e)]);
    }
  }
  check(`${WAYS.length} ways to the same signature: one client, one agreement, the same two totals`, !off.length, off);

  // The signed SOW says something else than the proposal did. It is kept first, the deal is won an hour later: the SOW is what was agreed.
  const MON = { kind: "retainer", cents: 1_200_000, start: "2027-02-01", until: "2027-07-31", then: "monthly", notice: 30 };
  const PAPERS: [string, object, number[]][] = [
    ["$12,500", { cents: 1_250_000 }, [104500, 287500, 1]],
    ["starts February 15", { start: "2027-02-15", until: "2027-08-14" }, [101500, 282000, 1]],
    ["starts in March", { start: "2027-03-01", until: "2027-08-31" }, [101500, 270000, 1]],
    ["runs 12 months", { until: "2028-01-31" }, [161500, 282000, 1]],
    ["is by the hour", { kind: "hourly", cents: 25000, hours: 48, minHours: 48 }, [101500, 282000, 1]],
    ["is $12,500, from March, for a year", { cents: 1_250_000, start: "2027-02-10", until: "2028-02-09" }, [167000, 287500, 1]],
  ];
  const lost: unknown[] = [];
  for (const [how, more, want] of PAPERS)
    for (const way of ["won on the Pipeline page", "They signed in Money", "nothing more"]) {
      await put({ ...golden, drafts: [{ ...paper, term: { ...MON, ...more } } as never] }, [larkfield()]);
      await ok({ op: "keepDraft", id: "dr3" });
      const [before, q0] = [await now(), await page()];
      if (way === "won on the Pipeline page") await sign();
      if (way === "They signed in Money") await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
      const [got, q] = [await now(), await page()];
      const terms = client(q, "Larkfield Energy")?.terms.length;
      if (text(before) !== text(want) || text(got) !== text(want) || q0.proposals.count || q.proposals.count || q.needPay.length || terms !== 1 || cards(q).some((m) => m.deal === "mo_lark")) lost.push([how, way, before, got, want, q0.proposals.count, q.proposals.count, q.needPay.length, terms, cards(q).map((m) => m.id)]);
      // The price is changed on the won deal after that: the newest one typed counts, for as long as before.
      if (way !== "won on the Pipeline page") continue;
      const was = client(q, "Larkfield Energy").terms[0].value;
      later(MIN);
      // The form opens with the month the deal says, which it has from the SOW.
      await pipe({ type: "pipeline.won", id: "mo_lark", pricing: "monthly", rate: 14000, start: (await entry("mo_lark"))!.start, months: 6 });
      const [on, x] = [client(await page(), "Larkfield Energy"), await filed()];
      if (on.pays !== "$14,000 a month" || on.terms.length !== 1 || text([on.terms[0].value.start, on.terms[0].value.until]) !== text([was.start, was.until]) || x.length !== 1) lost.push([how, "then $14,000 typed on the won deal", on.pays, on.terms.map((t) => t.value), x]);
    }
  check(`${PAPERS.length} SOWs that say something else than their proposal, kept before the deal was won: the SOW counts, once, and nothing is asked`, !lost.length, lost);
  /* The deal is won in the very tap that put its signed agreement on file, and only then (the joiner's seam: Pipeline and Money say the same). */
  const stage = async () => (await entry("mo_lark"))!.stage;
  await put({ ...golden, drafts: [paper as never] }, [larkfield()]);
  const kept0 = await ok({ op: "keepDraft", id: "dr3" });
  eq("a deal's signed SOW is kept: the deal is won in that tap, and the member hears it", [kept0.say, kept0.deals, await stage(), await now()], ["Larkfield Energy is on your list. The deal is marked won.", true, "won", SIGNED]);
  check("...its price stays in Money: the deal keeps its own, and learns only the month work starts", ((e) => e.start === "2027-02" && e.won?.rate === 12000 && !/Coppervale|SOW/.test(JSON.stringify(e)))((await entry("mo_lark"))!), (await entry("mo_lark"))!.won);
  later(MIN);
  await ok({ op: "undo", id: kept0.undo! });
  eq("...and one Undo takes back both", [await stage(), await filed(), await now(), (await page()).drafts.length], ["proposal", [], PROPOSED, 1]);
  await put(golden, [deal("mo_lark", CO.lark[0], "meeting")]);
  const byHand = await typed({ amount: 15000, start: "2027-02" });
  eq("a deal at Meeting with no price: typed by hand at $15,000 from February, it is won, and has no price of its own", [byHand.deals, await stage(), (await entry("mo_lark"))!.won?.rate ?? null, (await page()).needPay.length, client(await page(), "Larkfield Energy").pays], [true, "won", null, 0, "$15,000 a month"]);
  // What is no new agreement never wins a deal: a new price, a name, a last day, a pause, and going on with what they have already.
  const others: unknown[] = [];
  for (const [how, op] of [
    ["a new price", { op: "newPrice", client: ids.Coppervale, amount: 9000, from: "2027-02" }],
    ["They renewed", { op: "renewed", client: ids.Coppervale, months: 6 }],
    ["They renewed at another price", { op: "renewed", client: ids.Coppervale, months: 6, amount: "$9,350" }],
    ["a pause", { op: "pause", client: ids.Coppervale, from: "2027-02" }],
    ["They're leaving", { op: "leaving", client: ids.Coppervale, day: "2027-02-28" }],
    ["another name", { op: "rename", client: ids.Coppervale, name: "Coppervale Clinics" }],
  ] as [string, Op][]) {
    await put(golden, [deal("mo_new", CO.copper[0], "meeting", {}, clock - 3 * DAY)]);
    later(MIN);
    const r = await tap(op);
    if (!r.ok || r.deals || (await entry("mo_new"))!.stage !== "meeting") others.push([how, r.ok, r.say, (await entry("mo_new"))!.stage]);
  }
  check("a deal for new work with a client they have stays open through every change to what that client has already", !others.length, others);
  const offer = () => deal("mo_lark", CO.copper[0], "proposal", { value: { amount: 9350, per: "month" }, start: "2027-04", months: 6 }, clock - 3 * DAY);
  await put(golden, [offer()]);
  const plain = await ok({ op: "renewed", client: ids.Coppervale, months: 6 });
  eq("...nor does a renewal at the old price win the proposal for a higher one", [plain.deals ?? false, await stage(), (await page()).proposals.count], [false, "proposal", 1]);
  await put(golden, [offer()]);
  later(MIN);
  const renewed = await ok({ op: "renewed", client: ids.Coppervale, months: 6, amount: "$9,350" });
  eq("...but a proposal for that very renewal is won with it", [renewed.deals, await stage(), (await page()).proposals.count, client(await page(), "Coppervale Health").best / 100], [true, "won", 0, 3 * 8500 + 9 * 9350]);

  // An agreement that is not that deal's: what they paid before the proposal went out, and other work.
  await put({ ...golden, drafts: [{ ...paper, term: { ...MON, cents: 300_000 } } as never] }, [larkfield()]);
  await ok({ op: "keepDraft", id: "dr3" });
  eq("a SOW for $3,000 a month beside the $12,000 proposal is other work: the proposal goes on, and brings the difference", [(await page()).proposals.count, await now()], [1, [29500 + 18000, 150000 + 72000 + 5 * 3000, 1]]);
  await put(golden, [deal("mo_up", CO.norwood[0], "proposal", { value: { amount: 4500, per: "month" } })]);
  eq("what Norwood paid before the proposal went out is never taken for it", [(await page()).proposals.count, (await page()).uncounted?.deals.map((d) => d.id)], [0, ["mo_up"]]);

  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  await ok({ op: "removeClient", client: (await book())!.clients.at(-1)!.id });
  eq("off their list: in no total, and not suggested", [await now(), (await page()).needPay.length], [LOST, 0]);
  await move("proposal");
  eq("...back at Proposal, the proposal counts", await now(), PROPOSED);

  /* Something is missing: it is asked for, one thing at a time, and what the deal says is filled in. */
  await put(golden, [deal("mo_half", CO.kestrel[0], "won", { start: "2027-02", months: 3 }), deal("mo_none", CO.alder[0], "won", { value: { amount: 5000, per: "month" } }), deal("mo_once", CO.birch[0], "won", { once: 9000, start: "2027-03" })]);
  p = await page();
  eq("won with something missing: one question each", cards(p).filter((m) => m.kind === "won").map((m) => [m.deal, m.title, m.buttons.map((b) => [b.label, b.act])]).sort(), [
    ["mo_half", "What do you earn from Kestrel Bio?", [["Add price", "changeIt"]]],
    ["mo_none", "When does work start at Alderbrook Labs?", [["Add a start date", "changeIt"]]],
    ["mo_once", "When does the Birchwell Software project end?", [["Add the last day", "changeIt"]]],
  ]);
  eq("...what the deal says is ready to send, and a project already counts beside the months", [p.needPay.map((x) => [x.id, x.term]).sort(), p.months[2].onceMaybe + p.months[2].once, usd(p)], [[["mo_half", { kind: "retainer", start: "2027-02", months: 3 }], ["mo_none", { kind: "retainer", amount: 5000 }], ["mo_once", { kind: "project", amount: 9000, start: "2027-03" }]], 900000, [29500, 150000]]);
  await ok({ op: "wonTerms", deal: "mo_half", signed: true, term: { amount: 6000 } });
  await ok({ op: "wonTerms", deal: "mo_none", signed: true, term: { start: "2027-05" } });
  await ok({ op: "wonTerms", deal: "mo_once", signed: true, term: { until: "2027-03-31" } });
  p = await page();
  eq("...answered with that one thing: February to April at $6,000 locked in, $5,000 a month from May on, $9,000 once", [usd(p), p.months[2].once, p.needPay.length, cards(p).filter((m) => m.kind === "won").length], [[29500 + 18000, 150000 + 66000 + 40000], 900000, 0, 0]);

  // By the hour, to the cent: 43 hours a month at $187.50 is $8,062.50, not 43 at $188.
  await put(golden, [deal("mo_hour", CO.harbor[0], "won", { won: { pricing: "hourly", rate: 187.5, hours: 10, start: "2027-02", months: 6, merlin: true, at: iso(clock - DAY) } })]);
  await ok({ op: "wonTerms", deal: "mo_hour", signed: true });
  eq("a win at $187.50 an hour is $187.50 in Money, not $188", (await book())!.clients.flatMap((c) => c.terms.filter((t) => t.deal === "mo_hour").map((t) => [t.kind, t.cents, t.hours])), [["hourly", 18750, 43]]);

  // An accepted proposal whose fee changes over the term, with a first fee once.
  const plan = { pricing: "monthly", rate: 18500, hours: null, start: "2027-02", months: 6, schedule: [{ from: 1, to: 3, amount: 18500 }, { from: 4, to: 6, amount: 14000 }], once: 4500, total: 102000, merlin: true, at: iso(clock - DAY) };
  await put(golden, [deal("mo_plan", CO.harbor[0], "won", { won: plan })]);
  p = await page();
  const harbor = client(p, "Harborline Data");
  eq("an accepted proposal: three months at $18,500, three at $14,000 plus $4,500 once in the first", [harbor.committed / 100, harbor.once / 100, k(p.months.map((m) => m.committed)), p.months[1].once / 100], [97500, 4500, "12.5 27 27 18.5 14 14 14 0 0 0 0 0", 19500]);
  await ok({ op: "wonTerms", deal: "mo_plan", signed: true });
  eq("...the same once it was looked at", [client(await page(), "Harborline Data").committed / 100, client(await page(), "Harborline Data").once / 100, (await filed()).length], [97500, 4500, 2]);

  // It came with no start month. The form sends back all it shows: the later fees stay.
  await put(golden, [deal("mo_plan", CO.harbor[0], "won", { won: { ...plan, start: null } })]);
  eq("an accepted proposal with no start month: it is asked for", (await card("won:mo_plan"))?.title, "When does work start at Harborline Data?");
  await ok({ op: "wonTerms", deal: "mo_plan", signed: true, term: { kind: "retainer", amount: 18500, months: 6, start: "2027-02", then: "ends" } });
  eq("...signed from February with the same first fee: the later fees and the first one are there", [client(await page(), "Harborline Data").committed / 100, client(await page(), "Harborline Data").once / 100], [97500, 4500]);
  await put(golden, [deal("mo_plan", CO.harbor[0], "won", { won: { ...plan, start: null } })]);
  await ok({ op: "wonTerms", deal: "mo_plan", signed: true, term: { kind: "retainer", amount: 20000, months: 6, start: "2027-02", then: "ends" } });
  eq("...at another price: that is the price", [client(await page(), "Harborline Data").committed / 100, client(await page(), "Harborline Data").once / 100], [120000, 0]);

  /* A deal with a client they have: in place of what they pay by the month, unless it is extra work. */
  const more = (o: object = {}, stage: Stage = "proposal") => deal("mo_more", CO.norwood[0], stage, { value: { amount: 6000, per: "month" }, start: "2027-04", months: 12, ...o });
  await put(golden, [more()]);
  p = await page();
  eq("a proposal to a client they have: what they pay now stays where it is, and the proposal is only what it adds", [k(p.months.map((m) => m.renewals)), k(p.months.map((m) => m.pipeline)), usd(p)], ["0 4 4 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5 12.5", "0 0 0 2 2 2 2 2 2 2 2 2", [29500, 168000]]);
  check("...it says so, and the card about their next month goes on", p.proposals.deals[0].replaces?.words === "Replaces $4,000 a month" && p.proposals.deals[0].client === ids.Norwood && !!(await card(`out:${ids.Norwood}`)), [p.proposals.deals[0], cards(p).map((m) => m.id)]);
  const both = await ok({ op: "wonTerms", deal: "mo_more", signed: true });
  const nw = (await book())!.clients.find((x) => x.id === ids.Norwood)!;
  check("...signed in Money: one client, the new agreement in place of the first, the same best case", (await book())!.clients.length === 3 && nw.terms.length === 2 && nw.terms[1].replaces === nw.terms[0].id && nw.dealId === "mo_more" && usd(both.page)[1] === 168000, [nw, usd(both.page)]);
  await put(golden, [more()]);
  await pipe({ type: "pipeline.signed", id: "mo_more", start: "2027-04" });
  const terms_ = await card("won:mo_more");
  eq("...signed on the Pipeline page: the same total, and one other choice", [usd(await page()), terms_?.label, terms_?.title, terms_?.line, terms_?.buttons.map((b) => b.label)], [usd(both.page), "Replaces $4,000 a month", "Norwood Dental signed new terms.", "$6,000 a month from April for 12 months.", ["Looks right", "Change it", "It's extra work"]]);
  await ok({ op: "wonTerms", deal: "mo_more", signed: true, extra: true });
  eq("It's extra work: both count, $6,000 for nine months on top", usd(await page()), [usd(both.page)[0], 150000 + 54000]);
  await put(golden, [more()]);
  await ok({ op: "dealExtra", deal: "mo_more", extra: true });
  eq("...said while it was a proposal: all of it is on top", [usd(await page()), (await page()).proposals.deals[0].replaces], [[29500, 204000], null]);
  await pipe({ type: "pipeline.signed", id: "mo_more", start: "2027-04" });
  eq("...and still when it is signed", usd(await page())[1], 204000);
  await put(golden, [more()]);
  await ok({ op: "wonTerms", deal: "mo_more", signed: true });
  await pipe({ type: "pipeline.move", id: "mo_more", stage: "proposal" });
  p = await page();
  check("...taken back in the Pipeline: the client stays, on the first agreement, and the proposal counts again", client(p, "Norwood Dental").pays === "$4,000 a month" && client(p, "Norwood Dental").terms.length === 1 && p.proposals.count === 1 && usd(p)[1] === 168000, [client(p, "Norwood Dental"), usd(p)]);
  await ok({ op: "setTerm", client: ids.Norwood, set: { share: "2% of new revenue" } });
  await pipe({ type: "pipeline.unsent", id: "mo_more" });
  check("...and Undo of that, with a change to that client in between: both agreements are there again", ((x) => x.terms.length === 2 && x.terms.some((t) => t.id === "mt_mo_more" && t.replaces) && x.terms.some((t) => t.share))((await book())!.clients.find((x) => x.id === ids.Norwood)!) && usd(await page())[1] === 168000, (await book())!.clients.find((x) => x.id === ids.Norwood));
  // Another deal with the same client, after the first is on file, is new work and is asked about.
  await put(golden, [more({}, "won"), { ...more({ start: "2027-06", months: 6 }, "won"), id: "mo_more2", value: { amount: 1000, per: "month" } } as unknown as PipelineEntry]);
  p = await page();
  check("a second deal won with the same client is asked about too, never dropped", cards(p).filter((m) => m.kind === "won").length === 2 && client(p, "Norwood Dental").terms.length === 3, cards(p).map((m) => m.id));

  // Two deals with one client that start the same month: the newer one is what they pay, each keeps its own agreement, and neither is asked about again.
  for (const stage of ["won", "proposal"] as const) {
    await put(golden, [more({}, stage), { ...more({}, stage), id: "mo_more2", value: { amount: 7000, per: "month" } } as unknown as PipelineEntry]);
    await ok({ op: "wonTerms", deal: "mo_more", signed: true });
    await ok({ op: "wonTerms", deal: "mo_more2", signed: true });
    p = await page();
    eq(`two deals with one client from April, ${stage === "won" ? "won on the Pipeline page" : "signed in Money"}: $7,000 from then on, and both are on file`, [usd(p)[1], cards(p).filter((m) => m.kind === "won").length, (await book())!.clients.find((x) => x.id === ids.Norwood)!.terms.map((t) => t.deal ?? null)], [150000 + 27000, 0, [null, "mo_more", "mo_more2"]]);
  }

  // All of what they pay by the month together, the same on every way in.
  const two_ = async (deals: PipelineEntry[]) => {
    await put(golden, []);
    await ok({ op: "addTerm", client: ids.Coppervale, set: { amount: 3000, start: "2026-11", notice: 30 }, extra: true });
    await put((await book())!, deals);
    return usd(await page())[1] - 48000;
  };
  const twelve = (stage: Stage) => deal("mo_big", CO.copper[0], stage, { value: { amount: 12000, per: "month" }, start: "2027-04", months: 12 });
  eq("$8,500 and $3,000 a month: $138,000 a year", await two_([]), 138000);
  const as = [await two_([twelve("proposal")])];
  await ok({ op: "wonTerms", deal: "mo_big", signed: true });
  as.push(usd(await page())[1] - 48000, await two_([twelve("won")]));
  await two_([]);
  await ok({ op: "addClient", name: "Coppervale Health", term: { amount: 12000, start: "2027-04", months: 12 } });
  as.push(usd(await page())[1] - 48000);
  eq("...$12,000 from April in place of both: $142,500 as a proposal, signed in Money, won on the Pipeline page and typed by hand", as, [142500, 142500, 142500, 142500]);

  // A raise proposed never takes away what they pay today.
  await put(golden, [deal("mo_up", CO.copper[0], "proposal", { value: { amount: 9350, per: "month" }, start: "2027-04", months: 6 })]);
  p = await page();
  check("$8,500 with $9,350 for 6 months proposed: Coppervale's best case is $107,100, their page says what the proposal adds, and the card about March 31 stays", client(p, "Coppervale Health").best === 10_710_000 && usd(p)[1] === 155100 && !!(await card(`renew:${ids.Coppervale}`)), [client(p, "Coppervale Health").best, usd(p), cards(p).map((m) => m.id)]);

  // Proposed from February to a client whose signed pay starts in April: as a proposal it brings what it brings once it is signed.
  const ahead = { clients: [{ id: "c7", name: "Harborline Data", companyId: CO.harbor[0], terms: [{ id: "t7", kind: "retainer", cents: 850_000, start: "2027-04-01", notice: 30 }], from: "typed", at: iso(clock - DAY) }] } as unknown as MoneyBook;
  await put(ahead, [deal("mo_early", CO.harbor[0], "proposal", { value: { amount: 10000, per: "month" }, start: "2027-02" })]);
  p = await page();
  eq("a proposal from February to a client whose pay starts in April: two months of it, then the difference", [k(p.months.map((m) => m.pipeline)), usd(p)[1]], ["0 10 10 1.5 1.5 1.5 1.5 1.5 1.5 1.5 1.5 1.5", 110000]);
  await ok({ op: "wonTerms", deal: "mo_early", signed: true });
  eq("...signed: the same best case", [usd(await page())[1], client(await page(), "Harborline Data").pays], [110000, "$10,000 a month"]);

  // The month moved before any work began: signed for February, and the paper says March.
  await put({ ...golden, drafts: [{ ...paper, term: { ...MON, start: "2027-03-01", until: "2027-08-31" } } as never] }, [larkfield()]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  await ok({ op: "keepDraft", id: "dr3" });
  eq("signed for February, and its SOW says March: one agreement, from March", [await now(), await filed()], [[101500, 270000, 1], [["Larkfield Energy", "mt_mo_lark", 12000, "2027-03-01", "2027-08-31"]]]);

  /* They said yes, and nothing is signed. */
  await reset();
  const said = await ok({ op: "wonTerms", deal: "mo_lark", signed: false, term: { amount: 12500 } });
  let ask_ = await card("sign:mo_lark");
  check("said yes, not signed: still a proposal at what was agreed, and the deal's own price is as it was", said.say === "Larkfield Energy said yes." && usd(said.page)[1] === 225000 && (await entry("mo_lark"))!.value?.amount === 12000 && !/12,?500/.test(JSON.stringify(await entry("mo_lark"))) && !!(await entry("mo_lark"))!.saidYes, [usd(said.page), await entry("mo_lark")]);
  eq("...with a way on: They signed, first", [ask_?.kind, ask_?.title, ask_?.buttons.map((b) => b.label)], ["unsigned", "Did Larkfield Energy sign?", ["They signed", "Follow up", "Pick a day"]]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  eq("...They signed: at what was agreed", [await now(), await filed()], [[29500 + 75000, 150000 + 137500, 1], [["Larkfield Energy", "mt_mo_lark", 12500, "2027-02-01", "2027-07-31"]]]);
  const old_ = await tap({ op: "wonTerms", deal: "mo_lark", signed: false });
  const old2 = await tap({ op: "setTerm", client: (await book())!.clients.at(-1)!.id, set: { unsigned: true } });
  check("...an old page can't turn that back into not signed", !old_.ok && !old2.ok && old_.say === "Larkfield Energy signed already. Move the deal in Pipeline to change that." && old2.say === old_.say && text(await now()) === text([104500, 287500, 1]), [old_.say, old2.say]);

  // A yes after its month had passed is an answer: the deal starts this month, and moved once.
  await put(golden, [deal("mo_lark", CO.lark[0], "proposal", { value: { amount: 12000, per: "month" }, start: "2026-12", months: 6 })]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: false, term: { amount: 12500 } });
  const slid = (await entry("mo_lark"))!;
  eq("they said yes a month late: from January, moved once, and it counts", [usd(await page()), slid.start, slid.moved, !!(await card("sign:mo_lark"))], [[29500, 150000 + 75000], "2027-01", 1, true]);
  later(28 * DAY);
  const feb = await page();
  later(-28 * DAY);
  check("...and unsigned when February comes, it is out until they answer", feb.today === "2027-02-01" && feb.leftOut?.deals[0]?.id === "mo_lark" && feb.sum.pipeline === 0 && ((m) => m?.kind === "real")([...feb.moves, ...(feb.more?.moves ?? [])].find((m) => m.deal === "mo_lark")), [feb.today, feb.leftOut, feb.sum.pipeline, feb.moves.map((m) => [m.id, m.kind, m.title])]);

  // A signed copy of what waited for its signature is that agreement, from another month too. At another price it is one of its own.
  const waits = { kind: "retainer", amount: 6000, start: "2027-03", months: 6, unsigned: true };
  await put(golden, []);
  await ok({ op: "addClient", name: "Kestrel Bio", term: waits });
  await ok({ op: "addClient", name: "Kestrel Bio", term: { ...waits, start: "2027-04", unsigned: false } });
  eq("said yes from March, signed from April at the same price: one agreement, and no question left", [usd(await page())[1], (await book())!.clients.at(-1)!.terms.length, !!cards(await page()).find((m) => m.kind === "unsigned")], [150000 + 54000, 1, false]);
  await put(golden, []);
  await ok({ op: "addClient", name: "Kestrel Bio", term: waits });
  await ok({ op: "addClient", name: "Kestrel Bio", term: { ...waits, amount: 5000, start: "2027-02", unsigned: false } });
  eq("...signed from February at another price: that is what counts, and nothing asks about the other", [usd(await page())[1], !!cards(await page()).find((m) => m.kind === "unsigned")], [150000 + 55000, false]);

  /* Money the two pages say the same about. */
  await put(golden, [larkfield()]);
  const u = await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { kind: "hourly", amount: 250, hours: 25, minHours: 10 } });
  check("signed by the hour, for the six months proposed: ten hours a month are committed, and the deal's win keeps its own price", u.page.months[1].committed === 850000 + 250000 && (await entry("mo_lark"))!.won?.rate === 12000, (await entry("mo_lark"))!.won);
  await ok({ op: "undo", id: u.undo! });
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { kind: "project", amount: 30000, until: "2027-05-31" } });
  check("signed as a project: paid once, in the month it ends", (await page()).months[4].once === 3_000_000 && (await page()).sum.pipeline === 0 && !/30,?000/.test(JSON.stringify(await entry("mo_lark"))), (await page()).months[4]);
  check("a deal that is closed can't be signed here", ((r) => !r.ok && r.say === "That deal isn't open anymore.")(await tap({ op: "wonTerms", deal: "nope", signed: true })));
  const early = deal("mo_early", CO.alder[0], "replied", {});
  await put(golden, [early]);
  await ok({ op: "wonTerms", deal: "mo_early", signed: false, term: { amount: 5000, start: "2027-02", months: 3 } });
  const at = (await entry("mo_early"))!;
  check("a yes on a deal that never reached Proposal: there now, forecast at Money's price, and none on the deal", at.stage === "proposal" && !at.value && at.start === "2027-02" && !!at.saidYes && (await page()).sum.pipeline === 1_500_000, at);
  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: false, term: { kind: "project", amount: 600000, until: "2027-05-31" } });
  const big = (await page()).months.reduce((n, m) => n + m.onceMaybe, 0);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  eq("yes to a $600,000 project in place of $12,000 a month: Money has all of it, the deal its own price", [big / 100, (await page()).sum.once / 100 - 15000, (await entry("mo_lark"))!.value?.amount ?? (await entry("mo_lark"))!.won?.rate], [600000, 600000, 12000]);

  /* A raise that slipped twice: what its card says is what Best case lost. */
  await put(golden, [deal("mo_up", CO.copper[0], "proposal", { value: { amount: 9350, per: "month" }, start: "2026-11", months: 6 })]);
  const slipped = await card("real:mo_up");
  const [without, withIt] = [usd(await page())[1], usd((await ok({ op: "stillReal", deal: "mo_up" })).page)[1]];
  eq("$9,350 offered over $8,500, moved twice: $5,100 is out of Best case, and that is what comes back", [slipped?.line, withIt - without], ["$5,100 doesn't count until you answer.", 5100]);

  /* A price typed on the won deal after They signed: Undo in Money never takes it back. */
  await reset();
  const signed_ = await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  later(MIN);
  await pipe({ type: "pipeline.won", id: "mo_lark", pricing: "monthly", rate: 10000, start: "2027-02", months: 6 });
  const [deal1, sum1] = [text(await entry("mo_lark")), await now()];
  const late_ = await tap({ op: "undo", id: signed_.undo! });
  eq("They signed, then $10,000 typed on the deal: Undo of the signature says so, and nothing moves", [late_.ok, late_.say, text(await entry("mo_lark")) === deal1, await now(), (await entry("mo_lark"))!.won!.rate], [false, "That can't be undone anymore.", true, sum1, 10000]);
  await pipe({ type: "pipeline.unsent", id: "mo_lark" });
  eq("...and that price has an Undo of its own, on the deal", [(await entry("mo_lark"))!.stage, (await entry("mo_lark"))!.won!.rate, await now()], ["won", 12000, SIGNED]);

  /* "Not a client", and signed again later: a new signature is a new question. */
  await put(golden, [deal("mo_half", CO.kestrel[0], "won", { start: "2027-02", months: 6 })]);
  await ok({ op: "notClient", suggestion: "mo_half" });
  const never = [await now("Kestrel Bio"), (await page()).needPay.length];
  later(MIN);
  await pipe({ type: "pipeline.move", id: "mo_half", stage: "proposal" });
  await pipe({ type: "pipeline.terms", id: "mo_half", amount: 6000, start: "2027-02", months: 6 });
  later(MIN);
  await pipe({ type: "pipeline.signed", id: "mo_half", start: "2027-02" });
  eq("a win that was not a client, reopened and won again with a price: it counts at once", [never, await now("Kestrel Bio"), !!(await card("won:mo_half"))], [[[29500, 150000, 0], 0], [29500 + 36000, 150000 + 11 * 6000, 1], true]);

  // "Needs pay" and the card are two ways in to one win: the later fees and the first one come along on both.
  await put(golden, [deal("mo_plan", CO.harbor[0], "won", { won: { ...plan, start: null } })]);
  const asks = (await page()).needPay.find((x) => x.id === "mo_plan")!;
  await ok({ op: "addClient", suggestion: "mo_plan", term: { ...asks.term, start: "2027-02" } });
  eq("an accepted proposal answered under Needs pay: the later fees and the one paid once are there too", [client(await page(), "Harborline Data").committed / 100, client(await page(), "Harborline Data").once / 100, (await filed()).map((x) => x[1])], [97500, 4500, ["mt_mo_plan", "mt_mo_plan_2"]]);

  /* A signature that was taken back never counts again by itself, whatever becomes of its deal. */
  const HOUR = 60 * MIN;
  const others_ = Array.from({ length: P.PIPELINE_LIMITS.entries - 1 }, (_, i) => deal(`mo_m${i}`, many(i)[0], i % 2 ? "sent" : "lost", {}, clock - 2 * DAY));
  await put(golden, [larkfield(), ...others_]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  later(HOUR);
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "lost" });
  await I.mutate((s) => {
    for (const e of s.pipeline![ID.VERA].entries) if (e.id !== "mo_lark" && e.stage === "lost") e.updatedAt = iso(clock + HOUR);
    // The day to check back is over: until then the Pipeline keeps a closed deal.
    delete s.pipeline![ID.VERA].entries.find((e) => e.id === "mo_lark")!.backOn;
  });
  later(2 * HOUR);
  await pipe({ type: "pipeline.add", companyIds: [pub(CO.birch[0])] });
  eq("signed, moved to Lost, and its deal made room for a new one at the limit of 500: in no total", [!!(await entry("mo_lark")), await now()], [false, LOST]);
  await ok({ op: "setTerm", client: ids.Norwood, set: { share: "2% of new revenue" } });
  check("...and gone from the record with the next change", !(await facts()).includes("mo_lark"), await facts());

  await put(golden, [{ ...larkfield(), source: "gmail", via: { sent: "gmail", proposal: "you" }, start: undefined, months: undefined } as unknown as PipelineEntry]);
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { amount: 12000, start: "2027-01-01", next: "2027-02-01", notice: 30 } });
  later(33 * DAY);
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "proposal" });
  const taken = await now();
  // As when Google is forgotten, for a deal that came from there.
  await I.mutate((s) => void (s.pipeline![ID.VERA].entries = []));
  eq("signed, back to Proposal, then the deal itself gone: no month of it counts", [!!(await entry("mo_lark")), (await now())[0], (await now())[2]], [false, taken[0], 0]);
  later(-33 * DAY);

  // A deal that is gone and never was taken back says nothing: what was signed stays.
  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  await I.mutate((s) => void (s.pipeline![ID.VERA].entries = []));
  await ok({ op: "setTerm", client: ids.Norwood, set: { share: "2% of new revenue" } });
  eq("...a signed one whose deal is gone some other way goes on counting", await now(), SIGNED);

  // An Undo in Money of something else still works after the deal was moved, and brings nothing back that was taken back.
  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  const lark_ = (await book())!.clients.at(-1)!.id;
  const share = await ok({ op: "setTerm", client: lark_, set: { share: "2% of new revenue" } });
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "lost" });
  const back_ = await tap({ op: "undo", id: share.undo! });
  eq("a share typed, the deal moved to Lost, then Undo of the share: undone, and still in no total", [back_.ok, back_.say, await now()], [true, "Undone.", LOST]);

  // One company that was on file twice: its two deals become one, and Money keeps what was signed and what was not.
  const CM = await import("../lib/companyMerge");
  const copy = "c_molarkcopy1";
  const twin = (o: Record<string, unknown>, stage: Stage) =>
    I.mutate((s) => {
      s.companies.push({ id: copy, name: CO.lark[1], by: ID.DANA, at: iso(clock - 20 * DAY) } as never);
      s.values[`${copy}.website`] = { value: site(CO.lark[1]), status: "live", by: ID.DANA, at: iso(clock - 20 * DAY) } as never;
      s.pipeline![ID.VERA].entries.push(JSON.parse(JSON.stringify(deal("mo_lark2", copy, stage, o))));
    });
  const fold = async () => {
    await I.mutate((s, seed) => void CM.mergeDuplicateCompanies(s as never, seed as never, iso(), pub));
    const left = (await T.loadState()).pipeline![ID.VERA].entries.map((e) => [e.id, e.stage]);
    await I.mutate((s) => {
      s.companies = s.companies.filter((c) => c.id !== copy);
      delete s.values[`${copy}.website`];
    });
    return left;
  };
  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  later(MIN);
  await pipe({ type: "pipeline.move", id: "mo_lark", stage: "lost" });
  await twin({ value: { amount: 3000, per: "month" }, start: "2027-05", months: 2 }, "proposal");
  const [sumA, one_] = [await now(), await fold()];
  eq("a lost deal and a proposal at two copies of one company, made one: the signature that was taken back stays so", [one_.length, (await now())[0], sumA[0], (await now())[2]], [1, 29500, 29500, 0]);
  await reset();
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  later(MIN);
  await twin({ value: { amount: 3000, per: "month" }, start: "2027-05", months: 2 }, "won");
  await ok({ op: "wonTerms", deal: "mo_lark2", signed: true, extra: true });
  const two2 = usd(await page());
  const left2 = await fold();
  // The two copies were two clients of theirs, and stay on the list as the member has them.
  const theirs_ = async () => (await page()).clients.filter((c) => c.face.name === CO.lark[1]).flatMap((c) => c.terms.map((t) => t.value.amount as number)).sort((a, b) => a - b);
  eq("two signed deals at two copies of one company: both deals and both agreements stay, and no total moves", [left2.length, usd(await page()), await theirs_()], [2, two2, [3000, 12000]]);
  await pipe({ type: "pipeline.won", id: "mo_lark", pricing: "monthly", rate: 20000, start: "2027-02", months: 6 });
  eq("...a new price on one of them changes its own agreement alone", await theirs_(), [3000, 20000]);

  // Won on the Pipeline page, and never looked at in Money: at one copy, at both, or beside a client of theirs at the other copy.
  const won_ = (rate: number, start: string, months: number) => ({ won: { pricing: "monthly", rate, hours: null, start, months, merlin: true, at: iso(clock - DAY) }, start, months });
  for (const [what, first, looked] of [["neither was looked at", "won", null], ["one was", "won", "mo_lark"], ["the other was", "won", "mo_lark2"]] as const) {
    await put(golden, [deal("mo_lark", CO.lark[0], first, won_(12000, "2027-02", 6))]);
    await twin(won_(3000, "2027-05", 2), "won");
    if (looked) await ok({ op: "wonTerms", deal: looked, signed: true });
    const [was, prices] = [usd(await page()), await theirs_()];
    const left = await fold();
    const lark = (await page()).clients.filter((c) => c.face.name === CO.lark[1]);
    eq(`two won deals made one company, ${what}: each keeps its own terms on the one client, and no total moves`, [left.length, usd(await page()), await theirs_(), lark.length], [2, was, prices, 1]);
    await pipe({ type: "pipeline.won", id: "mo_lark2", pricing: "monthly", rate: 3500, start: "2027-05", months: 2 });
    eq("...and a price typed on one is that one's", await theirs_(), [3500, 12000]);
  }
  // What was typed on Earned for each of the two is all there on the one client.
  await put(golden, [deal("mo_lark", CO.lark[0], "won", won_(12000, "2027-02", 6))]);
  await twin(won_(3000, "2027-05", 2), "won");
  {
    const rows = async () => (await page()).earned.years.find((y) => y.year === 2026)?.rows.filter((r) => r.face?.name === CO.lark[1]) ?? [];
    const two = (await page()).clients.filter((c) => c.face.name === CO.lark[1]).map((c) => c.id);
    await ok({ op: "setEarned", cells: two.flatMap((row, i) => [{ row, month: "2026-11", amount: 1000 + i * 500 }, ...(i ? [{ row, month: "2026-12", amount: 700 }] : [])]) });
    const was = (await page()).earned.last.cents;
    await fold();
    eq("two rows of Earned made one: a month typed on both is the two together, and the year's total stays", [two.length, (await rows()).map((r) => r.typed.slice(10)), (await page()).earned.last.cents], [2, [[250000, 70000]], was]);
    await ok({ op: "setGoal", amount: 21000 });
    eq("...and it is so on file after the next tap", Object.values((await book())!.got!).sort((a, b) => a - b), [70000, 250000]);
  }
  // Every way two rows become one, with a month typed on one, on the other, on both or on neither: the year's total stays, and each Undo.
  {
    const totals = async () => ((p) => [p.earned.cents, p.earned.last.cents])(await page());
    const CASES = { neither: [[], []], "the first": [[["2026-11", 900]], []], "the second": [[], [["2026-11", 1300]]], both: [[["2026-11", 900]], [["2026-11", 1300]]], "each its own": [[["2026-11", 900]], [["2026-12", 1300], ["2026-10", 0]]] } as Record<string, [string, number][][]>;
    for (const [on, months] of Object.entries(CASES)) {
      const type = async (rows: string[]) => {
        const cells = rows.flatMap((row, i) => months[i].map(([month, amount]) => ({ row, month, amount })));
        return cells.length ? await ok({ op: "setEarned", cells }) : null;
      };
      for (const looked of [[], ["mo_lark"], ["mo_lark2"], ["mo_lark", "mo_lark2"]]) {
        await put(golden, [deal("mo_lark", CO.lark[0], "won", won_(12000, "2026-09", 9))]);
        await twin(won_(3000, "2026-10", 9), "won");
        for (const id of looked) await ok({ op: "wonTerms", deal: id, signed: true });
        const rows = (await page()).clients.filter((c) => c.face.name === CO.lark[1]).sort((a, b) => b.best - a.best).map((c) => c.id);
        const plain_ = await totals();
        const t = await type(rows);
        const was = await totals();
        await fold();
        const joined_ = await totals();
        // The month typed before they were one, taken back after.
        const u = t && (await tap({ op: "undo", id: t.undo! }));
        eq(`two records of one company made one, ${looked.length} looked at, typed on ${on}: the year's total stays, and Undo gives the agreements back`, [rows.length, joined_, u ? [u.ok, await totals()] : null], [2, was, u ? [true, plain_] : null]);
        const g = await ok({ op: "setGoal", amount: 21000 + months.length });
        eq("...and so it does after the next tap, and its Undo", [await totals(), (await ok({ op: "undo", id: g.undo! } as Op)).ok, await totals()], [u ? plain_ : was, true, u ? plain_ : was]);
      }
      await put(golden, []);
      const cop = (await page()).clients[0].id;
      const pay = (await ok({ op: "addPayer", name: "Thistle and Vale" } as Op)).id!;
      // The same one a second time, by another spelling with a website: two rows that go to one client.
      const pay2 = (await ok({ op: "addPayer", name: "Thistle Vale Group", site: "thistleandvale.example" } as Op)).id!;
      await type([cop, pay]);
      await ok({ op: "setEarned", cells: [{ row: pay2, month: "2026-11", amount: 70 }] });
      const was = await totals();
      const a = await ok({ op: "rename", client: cop, name: "Thistle and Vale", site: "thistleandvale.example" });
      const now_ = await totals();
      await ok({ op: "undo", id: a.undo! } as Op);
      eq(`a client renamed to two added payers, typed on ${on}: the year's total stays, and Undo`, [now_, await totals(), (await book())!.payers?.length], [was, was, 2]);
    }
  }
  // A client renamed so that Merlin knows the company, by a name the list does not take for one that is there: a note in brackets.
  // They were typed with no website: one with a website of their own is another company, and stays so.
  // That company's won deal has a client of its own. Two clients are never made one by a change of company (owner, Dec 30, 2026):
  // the member is told who is there, and nothing moves.
  for (const [on, months] of Object.entries({ neither: [[], []], "the renamed one": [[["2026-11", 900]], []], "the won one": [[], [["2026-11", 1300]]], both: [[["2026-11", 900]], [["2026-11", 1300]]] } as Record<string, [string, number][][]>)) {
    await put(golden, [deal("mo_lark", CO.lark[0], "won", won_(12000, "2026-10", 6))]);
    const own = (await ok({ op: "addClient", name: "Bramble Works", term: { kind: "retainer", amount: 2000, start: "2026-10", until: null } })).id!;
    const p0 = await page();
    const lark = p0.clients.find((c) => c.face.name === CO.lark[1])!.id;
    const cells = [own, lark].flatMap((row, i) => months[i].map(([month, amount]) => ({ row, month, amount })));
    if (cells.length) await ok({ op: "setEarned", cells });
    const sums = async () => ((p) => [p.earned.cents, p.earned.last.cents, usd(p), p.clients.length])(await page());
    const was = await sums();
    const no = await tap({ op: "rename", client: own, name: `${CO.lark[1]} (US)` });
    eq(`a client renamed to a company with a won deal, typed on ${on}: told who is there, and nothing is joined`, [no.ok, no.say.startsWith(`${CO.lark[1]} is on your list already.`), (await book())!.clients.find((c) => c.id === own)?.name, await sums()], [false, true, "Bramble Works", was]);
  }
  // Someone added on Earned, and a client who gets their name.
  for (const how of ["renamed", "added"] as const) {
    await put(golden, []);
    const cop = (await page()).clients[0].id;
    const pay = (await ok({ op: "addPayer", name: "Thistle and Vale" } as Op)).id!;
    if (how === "renamed") await ok({ op: "setEarned", cells: [{ row: cop, month: "2026-11", amount: 4000 }, { row: cop, month: "2026-10", amount: 900 }] });
    await ok({ op: "setEarned", cells: [{ row: pay, month: "2026-11", amount: 1500 }, { row: pay, month: "2026-12", amount: 800 }] });
    const had = structuredClone((await book())!.got);
    const total = (await page()).earned.last.cents;
    later(MIN);
    const a = await ok(how === "renamed" ? { op: "rename", client: cop, name: "Thistle and Vale" } : { op: "addClient", name: "Thistle and Vale" });
    const got = (await book())!.got!;
    const id = how === "renamed" ? cop : a.id!;
    eq(`a client ${how} to an added payer's name: every amount is on the one row, two for one month together`, [got[`${id}|2026-11`], got[`${id}|2026-12`], Object.keys(got).some((k) => k.startsWith(`${pay}|`)), !!(await book())!.payers], how === "renamed" ? [550000, 930000, false, false] : [150000, 80000, false, false]);
    if (how === "renamed") eq("...December, typed on one row and agreed on the other, is both together, so the year's total stays", (await page()).earned.last.cents, total);
    await ok({ op: "undo", id: a.undo! } as Op);
    eq("...Undo: two rows again, each with its own", [(await book())!.got, (await book())!.payers?.map((x) => x.id)], [had, [pay]]);
  }
  // A win with no price yet, beside one that has it: its card still asks.
  await put(golden, [deal("mo_lark", CO.lark[0], "won", won_(12000, "2027-02", 6))]);
  await twin({}, "won");
  const asked_ = (await page()).needPay.map((x) => x.id).concat((await page()).moves.map((m) => m.id)).filter((x) => /mo_lark2/.test(x)).length;
  const sum_ = usd(await page());
  await fold();
  eq("...a win with no price yet is still asked about", [(await page()).needPay.map((x) => x.id).concat((await page()).moves.map((m) => m.id)).filter((x) => /mo_lark2/.test(x)).length, usd(await page())], [asked_, sum_]);
  await reset();
}

/* ---------- 4. what Merlin has already ---------- */
part("4. Their own seats and won deals");
{
  let p = await page("SEATS");
  check("nothing typed yet: the three ways in, and what is already on Merlin", p.empty && p.start.already === "4 already on Merlin" && p.start.private === "Prices you add here stay with you." && !p.start.ways.sow, p.start);
  eq("each of their own seats that is going, once, with its pay when it is on file", p.needPay.map((x) => [x.face.name, x.line, x.shared, x.term]), [
    ["Dunmere Freight", "Fractional CRO", true, { kind: "retainer", amount: 7500, start: "2026-09" }],
    ["Harborline Data", "Fractional VP Sales", true, { kind: "hourly", amount: 250, hours: 26, start: "2026-08" }],
    ["Kestrel Bio", "Fractional CRO", false, { kind: "retainer", start: "2026-07" }],
    ["Millbrook AI", "Fractional CRO", false, null],
  ]);
  const [dun, har] = p.needPay;
  await ok({ op: "addClient", suggestion: dun.id, term: dun.term }, "SEATS");
  p = await page("SEATS");
  check("one tap and its pay is in, linked to the company and the seat", client(p, "Dunmere Freight").best === 750000 * 12 && p.needPay.length === 3 && ((c) => c.companyId === CO.dunmere[0] && c.seatId === dun.id && c.from === "typed")((await book("SEATS"))!.clients[0]), (await book("SEATS"))!.clients[0]);
  await ok({ op: "addClient", name: "Harborline Data" }, "SEATS");
  p = await page("SEATS");
  check("typed by hand, it is that seat's client: one line, with what is on file", p.needPay.length === 3 && ((x) => x?.client && x.line === "Fractional VP Sales" && x.term?.amount === 250 && x.shared)(p.needPay.find((x) => x.face.name === "Harborline Data")) && p.needPayWords === "3 clients need a price", p.needPay);
  await ok({ op: "removeClient", client: (await book("SEATS"))!.clients[0].id }, "SEATS");
  await ok({ op: "removeClient", client: (await book("SEATS"))!.clients[0].id }, "SEATS");
  p = await page("SEATS");
  check("taken off the list, neither is suggested again", p.needPay.length === 2 && !p.needPay.some((x) => x.id === dun.id || x.id === har.id), p.needPay.map((x) => x.face.name));
  check("...and they can still be added by name", (await ok({ op: "addClient", name: "Dunmere Freight", term: { amount: 7500 } }, "SEATS")).say === "Dunmere Freight is on your list.");
  const kes = (won: object) => deal("mo_kes", CO.kestrel[0], "won", { won: { pricing: "monthly", hours: null, months: null, merlin: true, at: iso(clock - 100 * DAY), ...won } }, clock - 100 * DAY);
  await put(null, [kes({ rate: 6500, start: null })], "SEATS");
  p = await page("SEATS");
  check("a seat and a won deal at one company are one line, the deal's", p.needPay.filter((x) => x.face.name === "Kestrel Bio").length === 1 && ((x) => x?.from === "won" && x.line === "You won this in September" && x.term?.amount === 6500)(p.needPay.find((x) => x.face.name === "Kestrel Bio")), p.needPay);
  await put(null, [kes({ rate: 6500, start: "2026-07" })], "SEATS");
  p = await page("SEATS");
  check("...and once the deal says it all, one client, and the seat is not asked about beside it", !p.needPay.some((x) => x.face.name === "Kestrel Bio") && client(p, "Kestrel Bio").best === 650000 * 12 && client(p, "Kestrel Bio").deal === "mo_kes", [p.needPay.map((x) => x.face.name), p.clients.map((c) => [c.face.name, c.best])]);
  await put(null, [deal("mo_old", CO.alder[0], "won", { won: { pricing: "monthly", rate: 6500, hours: null, start: "2025-07", months: 6, merlin: true, at: iso(clock - 500 * DAY) } }, clock - 500 * DAY)], "SEATS");
  check("work that ended a year ago is not asked about", !(await page("SEATS")).needPay.some((x) => x.id === "mo_old"));
  await put(null, [], "SEATS");
}

{
  // The table keeps a rate for Pro but on the seat they hold themselves. Money says no more than the table does.
  const rates = async (who: Who) => (await T.buildView(TOK[who], { fresh: true })).companies.flatMap((c) => c.engagements as unknown as { cells: Record<string, { s: string; v?: string }> }[]).map((e) => e.cells.rate).filter((c) => c.s === "locked" || /5,500|8,888/.test(c.v ?? ""));
  const offered = async (who: Who) => (await page(who)).needPay.map((x) => [x.face.name, x.term?.amount ?? null, x.shared]).sort((a, b) => Number(b[1]) - Number(a[1]));
  const [free, table] = [await offered("FREE"), await rates("FREE")];
  check("on Free, a seat of theirs under another spelling: its rate is locked in the table, and is not in Money", free.length === 2 && free[0][1] === 5500 && free[1][1] === null && free[1][2] === false && !JSON.stringify(await page("FREE")).match(/8888|8,888/) && table.some((c) => c.s === "locked") && !JSON.stringify(table).includes("8,888"), [free, table]);
  const pro = await offered("DANA");
  check("on Pro, where the table shows both, Money offers both", pro.length === 2 && pro[0][1] === 8888 && pro[1][1] === 5500, pro);
}

/* ---------- 5. a company on file, seen or locked ---------- */
part("5. Companies on Merlin");
{
  await put(null, [deal("mo_free", CO.copper[0], "proposal", { value: { amount: 5000, per: "month" }, start: "2027-02", months: 3 })], "FREE");
  let p = await page("FREE");
  check("a locked company's deal counts, and is a Locked company in every word", p.sum.pipeline === 1_500_000 && p.proposals.deals[0].face.name === "Locked company" && !JSON.stringify(p).includes("Coppervale") && !JSON.stringify(p).includes(site("Coppervale Health")), p.proposals.deals[0].face);
  const r = await ok({ op: "addClient", name: "Coppervale Health", term: { amount: 4000, notice: 30 } }, "FREE");
  const c = (await book("FREE"))!.clients[0];
  check("typed by name: added as typed, with nothing said about the company on file", c.name === "Coppervale Health" && !c.companyId && client(r.page, "Coppervale Health").face.company === null && client(r.page, "Coppervale Health").face.site === null && r.page.proposals.deals[0].client === null, [c, r.page.proposals.deals[0]]);
  const x = await ok({ op: "addClient", name: "Norwood Dental", company: pub(CO.norwood[0]) }, "FREE");
  check("...nor when a locked company's page id is sent along", !(await book("FREE"))!.clients[1].companyId && !JSON.stringify(x.page).includes(pub(CO.norwood[0])) && !JSON.stringify(x.page).includes(site("Norwood Dental")), (await book("FREE"))!.clients[1]);
  await put(null, [deal("mo_free", CO.copper[0], "proposal", { value: { amount: 5000, per: "month" }, start: "2027-02", months: 3 })], "FREE");
  await ok({ op: "wonTerms", deal: "mo_free", signed: true, term: { notice: 30 } }, "FREE");
  p = await page("FREE");
  check("signed while it is locked: a client all the same, still a Locked company", client(p, "Locked company")?.best / 100 === 5000 * 11 && (await book("FREE"))!.clients[0].companyId === CO.copper[0] && !JSON.stringify(p).includes("Coppervale"), p.clients.map((v) => [v.face, v.best]));
  {
    const { clientHead } = await import("../lib/moneyAim");
    const h = clientHead(client(p, "Locked company")!, p.today).title;
    check("its headline opens with a capital: This company", !/^this/.test(h) && !/^Locked/.test(h), h);
  }
  await I.mutate((s) => void (s.billing!.members[ID.FREE]!.proUntil = "2029-01-01T00:00:00.000Z"));
  p = await page("FREE");
  check("...and once it is open to them, it has its name, logo and page", client(p, "Coppervale Health")?.face.company === pub(CO.copper[0]) && client(p, "Coppervale Health").face.site === site("Coppervale Health"), p.clients.map((v) => v.face));
  await reset();
  const q = await ok({ op: "addClient", name: "Tallowby Systems", term: { amount: 3000 } });
  const s = await T.loadState();
  // Owner, Dec 29, 2026: a company named in Money goes on Merlin by its name and website, and nothing says who named it.
  const made = s.companies.filter((c) => c.name === "Tallowby Systems");
  check("a client who is not on Merlin is added by name alone, with nobody's name on it and only the day", client(q.page, "Tallowby Systems").pays === "$3,000 a month" && made.length === 1 && made[0].by === T.UNNAMED_MEMBER && /T00:00:00\.000Z$/.test(made[0].at) && text(Object.keys(made[0]).sort()) === text(["at", "by", "id", "name"]), made);
  const linked = { ...s, money: null, companies: s.companies.filter((c) => c.name !== "Tallowby Systems") };
  check("...no credit, no seat, no follow and nothing else in the whole record with its id or its name", !JSON.stringify(linked).includes("Tallowby") && !JSON.stringify(linked).includes(made[0].id), made);
  const nobody = JSON.stringify([q.page, (await page()).clients]);
  check("...and the page says nothing of the one who has no name", !nobody.includes(T.UNNAMED_MEMBER), nobody.length);
  await ok({ op: "addClient", name: "Fernhollow Works", site: "fernhollow.example", term: { amount: 3000 } });
  await ok({ op: "addClient", name: "Fernhollow Works", term: { amount: 3500 } }, "DANA");
  const two = (await T.loadState()).companies.filter((c) => c.name === "Fernhollow Works");
  check("...a second member's client of that name is the same company, not another one", two.length === 1 && two[0].by === T.UNNAMED_MEMBER, two);
  await I.mutate((d) => void delete d.money![ID.DANA]);
  for (const odd of ["Client A", "Test", "TBD"]) await ok({ op: "addClient", name: odd, term: { amount: 1000 } });
  check("a name that is no company stays with the member: their client, and not on Merlin", ((p) => ["Client A", "Test", "TBD"].every((n) => !!client(p, n)))(await page()) && !(await T.loadState()).companies.some((c) => ["Client A", "Test", "TBD"].includes(c.name)), (await T.loadState()).companies.slice(-4));
  const known = await ok({ op: "addClient", name: "alderbrook labs", site: "another-alderbrook.example" });
  check("the same name with another website is another company", !(await book())!.clients.at(-1)!.companyId && client(known.page, "alderbrook labs").face.site === "another-alderbrook.example");
  const named = await ok({ op: "rename", client: (await book())!.clients.at(-1)!.id, name: "Kestrel Bio", site: site("Kestrel Bio") });
  check("...renamed to one on file: linked to it", (await book())!.clients.at(-1)!.companyId === CO.kestrel[0] && named.say === "alderbrook labs is now Kestrel Bio.", (await book())!.clients.at(-1));
}

/* ---------- 5a. what a client's name may put on the list everyone sees ---------- */
part("5a. Names that are no company");
{
  const { looksLikePerson, sharedName, theirSite } = await import("../lib/clientNames");
  const people = ["Ava Reyes", "marcus bell", "Dr. Renee Oduya", "Dana J. Whitfield", "VERA TRAN", "Chloé Martin", "Ana de la Cruz", "Marcus"];
  const cos = ["Dunmere Freight", "Juniper Field", "Marcus Labs", "Dana Health", "Grant Thornton", "Norwood Dental", "Bell & Co", "Scott Brothers", "Morgan Stanley", "Mark43", "Vera Institute", "Pinecrest", "KVQ"];
  check("a person's name is told from a company's", people.every((n) => looksLikePerson(n)) && !cos.some((n) => looksLikePerson(n)), [people.filter((n) => !looksLikePerson(n)), cos.filter((n) => looksLikePerson(n))]);
  check("a name in any alphabet is a name", ["\u682a\u5f0f\u4f1a\u793e\u6843", "\u042f\u0431\u043b\u043e\u043a\u043e", "3M", "Project 44"].every((n) => sharedName(n, null) === n) && sharedName("Ava Reyes", "linkedin.com/in/avareyes") === null);
  const onList = async () => (await T.loadState()).companies.map((c) => c.name);
  await reset();
  const before = (await onList()).length;
  const odd = ["123", "https://", "http://www.", "Client 1", "client #12", "Client B", "42-17", "Ava Reyes"];
  for (const name of odd) {
    const r = await ok({ op: "addClient", name, term: { amount: 1000 } });
    check(`"${name}": their client in Money all the same`, r.page.clients.some((c) => c.face.name === name), r.page.clients.map((c) => c.face.name));
  }
  check("...and none of them is on the list everyone sees", (await onList()).length === before, (await onList()).slice(before));
  const id = async (name: string) => (await book())!.clients.find((c) => c.name === name)!.id;
  await ok({ op: "rename", client: await id("Ava Reyes"), site: "reyesgrowth.example" });
  const s = await T.loadState();
  const made = s.companies.filter((c) => (s.values[`${c.id}.website`]?.value ?? "").includes("reyesgrowth.example"));
  const theirs = (await book())!.clients.find((c) => c.site === "reyesgrowth.example");
  check("a person's website puts the company on the list, by the website's name and never theirs", made.length === 1 && made[0].name === "Reyesgrowth" && !(await onList()).some((n) => /ava/i.test(n)) && theirs?.companyId === made[0].id, [made, theirs]);
  await ok({ op: "rename", client: await id("Client 1"), site: "harrowmill.co.uk" });
  check("...and the same for a client with a number for a name", (await onList()).includes("Harrowmill") && !(await onList()).includes("Client 1"), (await onList()).slice(before));

  // A real company with its website goes on the list as typed, from Money too.
  await reset();
  for (const [name, site] of [["LinkedIn", "linkedin.com"], ["1871", "1871.com"], ["Link", "link.com"], ["500", "500.co"], ["Homepage", "homepage.com"], ["Kate Spade", "katespade.com"], ["Eli Lilly", "lilly.com"], ["Charles Schwab", "schwab.com"]]) {
    check(`"${name}" with ${site} is sharedName's as typed`, sharedName(name, site) === name && sharedName(name, `https://www.${site}/about`) === name, sharedName(name, site));
    const r = await ok({ op: "addClient", name, site, term: { amount: 1000 } });
    check(`"${name}": their client, and on the list as "${name}"`, r.page.clients.some((c) => c.face.name === name) && (await onList()).includes(name), (await onList()).slice(-2));
  }
  check("a company Merlin suggests needs no website", ["LinkedIn", "Charles Schwab", "Warby Parker"].every((n) => sharedName(n, null) === n));
  check("a person whose website doesn't spell their name goes by the website's name, whatever that is", sharedName("John Smith", "homepage.com") === "Homepage" && sharedName("John Smith", "1871.com") === "1871" && sharedName("Dana Whitfield", "dana.com") === "Dana");
  check("a mail provider is nobody's website, and neither is LinkedIn's front page", ["gmail.com", "outlook.com", "icloud.com", "proton.me", "linkedin.com", "facebook.com"].every((x) => sharedName("John Smith", x) === null && theirSite("Dunmere Freight", x) === null) && theirSite("Yahoo", "yahoo.com") === "yahoo.com" && theirSite("Dunmere Freight", "linkedin.com/company/dunmere") === "linkedin.com/company/dunmere");
  await ok({ op: "addClient", name: "John Smith", site: "gmail.com", term: { amount: 1000 } });
  const smith = (await book())!.clients.find((c) => c.name === "John Smith")!;
  check("John Smith with gmail.com is their client, on no list, with no website", !!smith && !smith.site && !(await onList()).some((n) => /smith|gmail/i.test(n)), smith);
  const no = await tap({ op: "rename", client: smith.id, site: "gmail.com" });
  check("...and gmail.com typed as his website is told what is needed", JSON.stringify(no).includes("Add the company's own website, like company.com."), no);

  // Undo of a client just added.
  await reset();
  const had = await onList();
  const add = await ok({ op: "addClient", name: "Quillmoor Systems", site: "quillmoor.example", term: { amount: 3000 } });
  check("a client who is a company is on the list", (await onList()).includes("Quillmoor Systems"));
  await ok({ op: "undo", id: add.undo! });
  const left = await T.loadState();
  check("Undo takes the client and the company off again, website and all", !left.money![ID.VERA].clients.some((c) => c.name === "Quillmoor Systems") && text(await onList()) === text(had) && !JSON.stringify(left.values).includes("quillmoor"), (await onList()).slice(had.length));
  const again = await ok({ op: "addClient", name: "Quillmoor Systems", site: "quillmoor.example", term: { amount: 3100 } });
  await ok({ op: "addClient", name: "Quillmoor Systems", term: { amount: 2000 } }, "DANA");
  await ok({ op: "undo", id: again.undo! });
  check("...but not once another member has it as a client", (await onList()).filter((n) => n === "Quillmoor Systems").length === 1);
  await I.mutate((d) => void delete d.money![ID.DANA]);
  await I.mutate((d) => void (d.companies = d.companies.filter((c) => c.name !== "Quillmoor Systems")));
  const followed = await ok({ op: "addClient", name: "Quillmoor Systems", term: { amount: 3200 } });
  await I.mutate((d) => void ((d.follows[ID.DANA] ??= []).push(d.companies.find((c) => c.name === "Quillmoor Systems")!.id as never)));
  await ok({ op: "undo", id: followed.undo! });
  check("...nor once another member follows it", (await onList()).includes("Quillmoor Systems"));
  await I.mutate((d) => void (delete d.follows[ID.DANA], (d.companies = d.companies.filter((c) => c.name !== "Quillmoor Systems"))));
  const file = await ok({ op: "addClient", name: "Kestrel Bio", term: { amount: 3000 } });
  await ok({ op: "undo", id: file.undo! });
  check("...and never a company that was there before", (await T.buildView(TOK.VERA, { fresh: true })).companies.some((c) => c.id === pub(CO.kestrel[0])));
  const list = await ok({ op: "addClient", name: "Quillmoor Systems", term: { amount: 3300 } });
  const wrong = await ok({ op: "rename", client: list.id!, name: "Tarnbrook Works", site: "tarnbrook.example" });
  await ok({ op: "undo", id: wrong.undo! });
  check("Undo of a new name leaves the client's first company", (await onList()).includes("Quillmoor Systems") && !(await onList()).includes("Tarnbrook Works"), (await onList()).slice(had.length));
  await reset();
}

/* ---------- 5b. a company a member makes here, and "Change company" ---------- */
part("5b. A company made here, and Change company");
{
  // Owner, Dec 30, 2026: a client typed in Money was not in their own search. An admin's own account was taken for a made-up one.
  const { ownNamesFor } = await import("../lib/ownNames");
  const onList = async (name: string) => (await T.loadState()).companies.filter((c) => c.name === name);
  const row = async (name: string, who: Who = "VERA") => (await book(who))!.clients.find((c) => c.name === name)!;
  const own = async (name: string, who: Who = "VERA") => (await ownNamesFor(TOK[who], clock))!.find((x) => x.name === name);
  const drop = (...names: string[]) => I.mutate((d) => void (d.companies = d.companies.filter((c) => !names.includes(c.name))));
  await reset();
  await put(null, [], "ADMIN");
  for (const who of ["VERA", "FREE", "ADMIN"] as const) {
    const name = { VERA: "KVQ", FREE: "KVR", ADMIN: "KVZ" }[who];
    const r = await ok({ op: "addClient", name, term: { amount: 3000 } }, who);
    const [on, b] = [await onList(name), await row(name, who)];
    check(`${who}: a company they name goes on Merlin`, on.length === 1, on);
    check("...its row opens that record", !!on[0] && b.companyId === on[0].id && client(r.page, name).face.company === pub(on[0].id), [b, client(r.page, name).face]);
    const v = await T.buildView(TOK[who]);
    check("...it is in their own list of companies, by its name", v.companies.some((c) => c.id === pub(on[0].id) && c.name === name), v.companies.length);
    check("...and their own search has it", (await own(name, who))?.company === pub(on[0].id), await own(name, who));
    check("...while nothing on the page says which company was made by them", !JSON.stringify([r.page, await page(who)]).includes('"made"'));
  }
  await ok({ op: "addClient", name: "Client A", term: { amount: 1000 } });
  check("a name that is no company is in their own search all the same, and opens their client", ((x) => !!x?.client && !x.company)(await own("Client A")), await own("Client A"));
  check("...nobody else's search has it", !(await own("Client A", "DANA")) && (await ownNamesFor("nobody", clock)) === null);
  await ok({ op: "addPayer", name: "KVX" });
  check("someone who paid them is on Merlin and theirs to open too", (await onList("KVX")).length === 1 && (await book())!.payers?.at(-1)?.made === (await onList("KVX"))[0].id, (await book())!.payers);

  // The wrong name, on a company only they use.
  await reset();
  await drop("KVQ", "KVR", "KVZ", "KVX");
  await ok({ op: "addClient", name: "KVQ Solutions", site: "kvqsolutions.example", term: { amount: 4000, notice: 60 } });
  const wrong = await row("KVQ Solutions");
  await ok({ op: "setTerm", client: wrong.id, set: { amount: 4500 } });
  const [before, listed] = [await row("KVQ Solutions"), (await T.loadState()).companies.length];
  const sum = (await page()).sum;
  const r1 = await ok({ op: "rename", client: wrong.id, name: "KVQ Digital", site: "kvqdigital.example" });
  let [s, now] = [await T.loadState(), await row("KVQ Digital")];
  check("Change company: the wrong name was theirs alone, so the company takes the right one", s.companies.length === listed && s.companies.find((c) => c.id === wrong.companyId)?.name === "KVQ Digital" && s.values[`${wrong.companyId}.website`]?.value.includes("kvqdigital.example"), s.companies.filter((c) => c.name.startsWith("KVQ")));
  check("...its row opens it still, with the same money, dates and history", now.companyId === wrong.companyId && text(now.terms) === text(before.terms) && text((await page()).sum) === text(sum), [now, before]);
  check("...and it says so", r1.say === "KVQ Solutions is now KVQ Digital.", r1.say);
  await ok({ op: "undo", id: r1.undo! });
  s = await T.loadState();
  check("...Undo puts the client and the company back", (await row("KVQ Solutions"))?.companyId === wrong.companyId && s.companies.find((c) => c.id === wrong.companyId)?.name === "KVQ Solutions" && s.values[`${wrong.companyId}.website`]?.value.includes("kvqsolutions.example"), s.companies.filter((c) => c.name.startsWith("KVQ")));

  const r2 = await ok({ op: "rename", client: wrong.id, name: "Kestrel Bio", company: pub(CO.kestrel[0]) });
  s = await T.loadState();
  now = await row("Kestrel Bio");
  check("the right company is on file already: the client moves there and the wrong one goes", now.companyId === CO.kestrel[0] && !now.made && text(now.terms) === text(before.terms) && !s.companies.some((c) => c.id === wrong.companyId) && !Object.keys(s.values).some((k) => k.startsWith(`${wrong.companyId}.`)), [now, s.companies.filter((c) => c.name.startsWith("KVQ"))]);
  await ok({ op: "undo", id: r2.undo! });
  s = await T.loadState();
  check("...Undo brings it back whole", (await row("KVQ Solutions"))?.companyId === wrong.companyId && s.companies.find((c) => c.id === wrong.companyId)?.name === "KVQ Solutions" && !!s.values[`${wrong.companyId}.website`], await row("KVQ Solutions"));

  // Somebody else uses it.
  for (const [how, use, undo] of [
    ["another member's client of that name", async () => void (await ok({ op: "addClient", name: "KVQ Solutions", term: { amount: 100 } }, "DANA")), () => I.mutate((d) => void delete d.money![ID.DANA])],
    ["another member follows it", () => I.mutate((d) => void (d.follows[ID.DANA] = [wrong.companyId!])), () => I.mutate((d) => void delete d.follows[ID.DANA])],
    ["another member's fact on it", () => I.mutate((d) => void (d.values[`${wrong.companyId}.industry`] = { value: "Freight", by: ID.DANA, at: iso(clock), status: "live" } as never)), () => I.mutate((d) => void delete d.values[`${wrong.companyId}.industry`])],
  ] as const) {
    await use();
    const r = await ok({ op: "rename", client: wrong.id, name: "KVQ Digital", site: "kvqdigital.example", key: `kvq-${how}`.replace(/[^a-z-]/g, "") });
    s = await T.loadState();
    now = await row("KVQ Digital");
    check(`${how}: the old company keeps its name, and only their client moves`, s.companies.find((c) => c.id === wrong.companyId)?.name === "KVQ Solutions" && !!now.companyId && now.companyId !== wrong.companyId && s.companies.find((c) => c.id === now.companyId)?.name === "KVQ Digital", [now, s.companies.filter((c) => c.name.startsWith("KVQ"))]);
    await ok({ op: "undo", id: r.undo! });
    await undo();
    await drop("KVQ Digital");
  }
  const no = await tap({ op: "rename", client: wrong.id, name: "Norwood Dental", company: pub(CO.norwood[0]) });
  check("a client of theirs is there already: refused in one line that says so, and nothing moves", !no.ok && no.say.startsWith("Norwood Dental is on your list already.") && (await row("KVQ Solutions")).companyId === wrong.companyId, no);
  const site1 = await ok({ op: "rename", client: wrong.id, site: "kvq.example" });
  check("its website alone changes nothing about who it is", (await row("KVQ Solutions")).companyId === wrong.companyId && client(site1.page, "KVQ Solutions").face.site === "kvq.example", await row("KVQ Solutions"));

  // A client that came with a won deal: the deal goes with it, the signed paper does not change.
  await reset();
  await put(null, [deal("mo_kvq", CO.lark[0], "won", { won: { pricing: "monthly", rate: 5000, hours: null, start: "2027-02", months: 6, merlin: true, at: iso(clock - DAY) }, start: "2027-02", months: 6 })]);
  const w = (await page()).clients.find((c) => c.face.name === "Larkfield Energy")!;
  const r3 = await ok({ op: "rename", client: w.id, name: "Kestrel Bio", company: pub(CO.kestrel[0]) });
  check("a client that came with a won deal: the deal moves with them, dates and all", (await entry("mo_kvq"))!.companyId === CO.kestrel[0] && !!client(r3.page, "Kestrel Bio") && !client(r3.page, "Larkfield Energy"), [(await entry("mo_kvq"))?.companyId, r3.page.clients.map((c) => c.face.name)]);
  await ok({ op: "undo", id: r3.undo! });
  check("...and Undo moves both back", (await entry("mo_kvq"))!.companyId === CO.lark[0] && !!client(await page(), "Larkfield Energy"), (await page()).clients.map((c) => c.face.name));

  // The same on a deal itself, in Pipeline.
  {
    const change = (a: Record<string, unknown>) => PA.performPipeline(TOK.VERA, { type: "pipeline.company", id: "mo_open", ...a } as never) as Promise<{ message: string; tap?: { at: string; ids: string[] } }>;
    const no = (a: Record<string, unknown>) => change(a).then(() => "", (e: Error) => e.message);
    const undo = (t?: { at: string; ids: string[] }) => PA.performPipeline(TOK.VERA, { type: "pipeline.unsent", ...t } as never);
    await reset();
    await drop("KVQ Solutions", "KVQ Digital");
    const { id: made } = (await T.perform(TOK.VERA, { type: "add", company: "KVQ Solutions", website: "kvqsolutions.example" } as never)) as unknown as { id: string };
    const wrongId = (await onList("KVQ Solutions"))[0].id;
    check("a deal's company is added as Add a deal adds it", made === pub(wrongId));
    await put(null, [deal("mo_open", wrongId, "proposal", { value: { amount: 4000, per: "month" }, start: "2027-03", months: 4, then: "monthly", notes: [{ id: "n1", at: iso(clock), text: "Asked for March" }], people: [{ id: "p1", role: "CEO", name: "Dana Whitfield" }] }), deal("mo_twin", CO.lark[0], "meeting", {})]);
    const rest = async () => text({ ...(await entry("mo_open")), companyId: 0, markUndo: 0, updatedAt: 0, made: 0 });
    const kept = await rest();
    const d1 = await change({ name: "KVQ Digital", site: "kvqdigital.example" });
    s = await T.loadState();
    check("a deal: Change company gives the wrong company the right name", d1.message === "KVQ Solutions is now KVQ Digital." && s.companies.find((c) => c.id === wrongId)?.name === "KVQ Digital" && (await rest()) === kept, [d1.message, await entry("mo_open")]);
    check("...Money has it by that name, with the same numbers", (await page()).proposals.deals.some((x) => x.face.name === "KVQ Digital" && x.amount.includes("4,000")), (await page()).proposals.deals);
    await undo(d1.tap);
    s = await T.loadState();
    check("...and Undo puts it back", s.companies.find((c) => c.id === wrongId)?.name === "KVQ Solutions" && (await rest()) === kept, s.companies.find((c) => c.id === wrongId));
    for (const [name, site] of [["LinkedIn", "linkedin.com"], ["1871", "1871.com"], ["Kate Spade", "katespade.com"], ["Eli Lilly", "lilly.com"], ["Link", "link.com"], ["500", "500.co"], ["Homepage", "homepage.com"], ["Charles Schwab", "schwab.com"]]) {
      const goes = async (which: string) => {
        const d = await change({ name, site }).catch((e: Error) => ({ message: e.message, tap: undefined }));
        s = await T.loadState();
        const at = (await entry("mo_open"))!.companyId;
        check(`a deal: Change company takes "${name}" as typed, ${which}`, s.companies.find((c) => c.id === at)?.name === name, d.message);
        if (d.tap) await undo(d.tap);
      };
      await goes("on file already");
      const on = s.companies.filter((c) => c.name === name).map((c) => c.id);
      await I.mutate((d) => {
        for (const id of on) delete d.values[`${id}.website`];
      });
      await goes("on file with no website");
      await I.mutate((d) => {
        d.companies = d.companies.filter((c) => !on.includes(c.id));
        for (const id of on) delete d.values[`${id}.website`];
      });
      await goes("new to Merlin");
    }
    check("a deal: gmail.com is nobody's website", (await no({ name: "John Smith", site: "gmail.com" })) === "Add the company's own website, like company.com.", await no({ name: "John Smith", site: "gmail.com" }));
    const d2 = await change({ name: "Kestrel Bio", company: pub(CO.kestrel[0]) });
    s = await T.loadState();
    check("a deal: the right company is on file, so the deal moves and the wrong one goes", (await entry("mo_open"))!.companyId === CO.kestrel[0] && !s.companies.some((c) => c.id === wrongId) && (await rest()) === kept, [d2.message, await entry("mo_open")]);
    await undo(d2.tap);
    s = await T.loadState();
    check("...and Undo brings both back", (await entry("mo_open"))!.companyId === wrongId && s.companies.find((c) => c.id === wrongId)?.name === "KVQ Solutions" && s.values[`${wrongId}.website`]?.value.includes("kvqsolutions"), await entry("mo_open"));
    check("a deal: a company with an open deal of theirs is said, and nothing moves", /Larkfield Energy has an open deal already/.test(await no({ name: "Larkfield Energy", company: pub(CO.lark[0]) })) && (await entry("mo_open"))!.companyId === wrongId, await no({ name: "Larkfield Energy" }));
    await I.mutate((d) => void (d.follows[ID.DANA] = [wrongId]));
    await change({ name: "KVQ Digital" });
    s = await T.loadState();
    check("a deal: a company someone else uses keeps its name, and only the deal moves", s.companies.find((c) => c.id === wrongId)?.name === "KVQ Solutions" && (await entry("mo_open"))!.companyId === (await onList("KVQ Digital"))[0].id, await entry("mo_open"));
    check("...and the new one is theirs to open", (await T.buildView(TOK.VERA)).companies.some((c) => c.name === "KVQ Digital"));
    await I.mutate((d) => void delete d.follows[ID.DANA]);
    await drop("KVQ Solutions", "KVQ Digital");

    // A won deal: its client in Money goes with it, and a signed paper stays on the deal.
    await reset();
    await put(null, [deal("mo_open", CO.lark[0], "won", { won: { pricing: "monthly", rate: 5000, hours: null, start: "2027-02", months: 6, merlin: true, at: iso(clock - DAY) }, start: "2027-02", months: 6 })]);
    const cl = (await page()).clients.find((c) => c.face.name === "Larkfield Energy")!;
    await ok({ op: "setTerm", client: cl.id, term: cl.terms[0].id, set: { notice: 45 } });
    const w1 = await change({ name: "Kestrel Bio", company: pub(CO.kestrel[0]) });
    check("a won deal: its client in Money goes with it, with its own agreement", ((c) => !!c && c.terms[0].value.notice === 45)(client(await page(), "Kestrel Bio")) && !(await page()).clients.some((c) => c.face.name === "Larkfield Energy"), (await page()).clients.map((c) => c.face.name));
    await undo(w1.tap);
    check("...and Undo moves both back", !!client(await page(), "Larkfield Energy") && !(await page()).clients.some((c) => c.face.name === "Kestrel Bio"), (await page()).clients.map((c) => c.face.name));
    await reset();
  }

  // The ones already lost: at the next start, once.
  await reset();
  await I.mutate((d) => { delete d.money![ID.ADMIN]; delete d.flags.lostNamed; });
  check("a start with no admin's list to put right writes nothing", (await S.nameLost(clock)) === 0 && !(await T.loadState()).flags.lostNamed);
  const lost = { id: "mc_lost1", name: "KVY", terms: [], at: iso(clock) } as unknown as MoneyBook["clients"][number];
  await I.mutate((d) => {
    ((d.money ??= {})[ID.ADMIN] ??= { clients: [] } as unknown as MoneyBook).clients = [JSON.parse(JSON.stringify(lost)), { ...JSON.parse(JSON.stringify(lost)), id: "mc_lost2", name: "TBD" }];
    delete d.flags.lostNamed;
  });
  const lines: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void lines.push(a.join(" "));
  const n = await S.nameLost(clock);
  console.log = log;
  const back = (await book("ADMIN"))!.clients;
  check("a client saved without its record gets it at the next start", n === 1 && back[0].companyId === (await onList("KVY"))[0]?.id && !back[1].companyId, [n, back]);
  check("...nothing else of them changes", text({ ...back[0], companyId: undefined, made: undefined }) === text(lost), back[0]);
  check("...the log has a count and no name", lines.length === 1 && lines[0].includes("1 added") && !lines[0].includes("KVY"), lines);
  await drop("KVY");
  check("...and it runs once, so one taken off since stays off", (await S.nameLost(clock)) === 0 && !(await onList("KVY")).length);
  // What the start never puts on the shared list: only an admin's own Money clients typed since Merlin began to share them do.
  const casesFlag = process.env.RN_CASES;
  process.env.RN_CASES = "1";
  const caseOf = (id: string, clientName: string, clientNamed: boolean) => ({ id, status: "ready", clientName, clientNamed, at: iso(clock), createdAt: iso(clock), updatedAt: iso(clock) }) as never;
  const typedAt = (id: string, name: string, at: string) => ({ ...JSON.parse(JSON.stringify(lost)), id, name, at });
  await I.mutate((d) => {
    ((d.money ??= {})[ID.ADMIN] ??= { clients: [] } as unknown as MoneyBook).clients = [
      typedAt("mc_early", "KVA Early", "2026-12-28T20:00:00.000Z"),
      typedAt("mc_hidden", "KVB Hidden", iso(clock)),
      typedAt("mc_known", "Kestrel Bio", "2026-12-28T20:00:00.000Z"),
      typedAt("mc_since", "KVD Since", "2026-12-29T18:00:00.000Z"),
    ];
    (d.evidence ??= {})[ID.ADMIN] = [caseOf("ev_hidden", "KVB Hidden", false), caseOf("ev_told", "KVC Case", true)];
    (d.money[ID.VERA] ??= { clients: [] } as unknown as MoneyBook).clients.push(typedAt("mc_vera", "KVE Member", iso(clock)));
    delete d.flags.lostNamed;
  });
  await S.nameLost(clock);
  const adminNow = async (name: string) => (await book("ADMIN"))!.clients.find((c) => c.name === name)!;
  check("the start adds no client typed before Merlin began to share them", !(await onList("KVA Early")).length && !(await adminNow("KVA Early")).companyId);
  check("...none whose name is hidden in a case study", !(await onList("KVB Hidden")).length && !(await adminNow("KVB Hidden")).companyId);
  check("...none from a case study", !(await onList("KVC Case")).length);
  check("...none of anyone who is not an admin", !(await onList("KVE Member")).length);
  check("...and the one typed since then is added", (await onList("KVD Since")).length === 1 && !!(await adminNow("KVD Since")).companyId);
  const face = (await page("ADMIN")).clients.concat((await page("ADMIN")).needPay as never).find((c) => c.face.name === "Kestrel Bio")?.face;
  check("one typed before whose company is on file already opens it, when it is certain", face?.company === pub(CO.kestrel[0]), face);

  // Hidden in a case study: a tap keeps it theirs too, by name or by website.
  await reset();
  await I.mutate((d) => void ((d.evidence ??= {})[ID.VERA] = [{ ...(caseOf("ev_v", "KVF Hidden", false) as object), clientSite: "kvfhidden.example" } as never, caseOf("ev_w", "KVF Second", false)]));
  const h1 = await ok({ op: "addClient", name: "KVF Hidden", term: { amount: 2000 } });
  await ok({ op: "addClient", name: "KVF Group", site: "kvfhidden.example", term: { amount: 1000 } });
  await ok({ op: "addPayer", name: "KVF Hidden" });
  check("a client hidden in a case study is kept in Money and never goes on Merlin", !!client(h1.page, "KVF Hidden") && !(await onList("KVF Hidden")).length && !(await onList("KVF Group")).length, (await T.loadState()).companies.filter((c) => c.name.startsWith("KVF")));
  check("...their own search still has it", !!(await own("KVF Hidden"))?.client && !(await own("KVF Hidden"))?.company);
  const h2 = await ok({ op: "addClient", name: "KVG Wrong", term: { amount: 1000 } });
  await ok({ op: "rename", client: h2.id!, name: "KVF Second" });
  check("...nor does Change company put it there", !(await T.loadState()).companies.some((c) => c.name.startsWith("KVF")));
  const says = await PA.performPipeline(TOK.VERA, { type: "pipeline.company", id: "mo_lark", name: "KVF Hidden" } as never).then(() => "", (e: Error) => e.message);
  check("...and on a deal it says why, and nothing changes", says === "You hid KVF Hidden in a case study. Show the name there first." && !(await onList("KVF Hidden")).length, says);
  await I.mutate((d) => { delete d.evidence; delete d.money![ID.ADMIN]; });

  // A made-up account (a test member, or one marked by hand): a deal's Change company puts no name on the list every member sees, as in Money.
  await reset();
  await put(null, [deal("mo_test", CO.lark[0], "proposal", { value: { amount: 4000, per: "month" }, start: "2027-03", months: 4 })]);
  const onDeal = (a: Record<string, unknown>) => PA.performPipeline(TOK.VERA, { type: "pipeline.company", id: "mo_test", ...a } as never).then(() => "", (e: Error) => e.message);
  await I.mutate((d) => void ((d.testMarks ??= {})[ID.VERA] = { by: ID.ADMIN, at: iso(clock) } as never));
  const no1 = await onDeal({ name: "KVH Test" });
  check("a test member's Change company on a deal adds nothing to the list every member sees, and says why", !(await onList("KVH Test")).length && /already on Merlin/.test(no1) && (await entry("mo_test"))!.companyId === CO.lark[0], no1);
  const no2 = await onDeal({ name: "Kestrel Bio", company: pub(CO.kestrel[0]) });
  check("...and the deal still moves to a company on Merlin", no2 === "" && (await entry("mo_test"))!.companyId === CO.kestrel[0], no2);
  await I.mutate((d) => void delete d.testMarks![ID.VERA]);
  await onDeal({ name: "KVH Test" });
  check("...any other member's goes on it, as before", (await onList("KVH Test")).length === 1);
  await drop("KVH Test");
  await drop("KVD Since", "KVG Wrong");
  if (casesFlag === undefined) delete process.env.RN_CASES;
  else process.env.RN_CASES = casesFlag;
  await reset();
}

/* ---------- 5c. a client is never a target ---------- */
part("5c. A client on Money is never a target");
{
  const X = await import("../lib/mcp/tools");
  const { topOf } = await import("../app/post/ui3/company/pageModel");
  const { profileOf } = await import("../lib/radar/match");
  const own = async (k: Co, who: Who = "VERA") => T.memberOwnCompanyIds(await T.loadSeed(), await T.loadState(), ID[who]).has(CO[k][0]);
  const mark = async (k: Co, who: Who = "VERA") => (await T.buildView(TOK[who], { fresh: true })).me!.clients?.find((c) => c.id === pub(CO[k][0]));
  const card = async (k: Co) => topOf({ name: CO[k][1], locked: false, record: { status: { key: "none", word: "", line: "", at: null, ask: null }, wayIn: { kind: "find", nodes: [], head: "", button: "", route: null }, nextStep: { key: "add", label: "Add to pipeline", due: null, late: 0 } } as never, deal: null, client: await mark(k), daysSince: () => 0 });
  await reset();
  check("before: a company that is nobody's client is offered", !(await own("kestrel")) && (await card("kestrel")).head === "Add Kestrel Bio to your pipeline.");
  const icp = async () => text((await T.buildView(TOK.VERA, { fresh: true })).me!.ideal);
  const ideal = await icp();
  const r = await ok({ op: "addClient", name: "Kestrel Bio", company: pub(CO.kestrel[0]), term: { amount: 4000, start: "2026-09-10", notice: 30 } });
  check("their client on Money: Home, Companies and Crystal Ball leave it out", (await own("kestrel")) && !!profileOf(await T.loadSeed(), await T.loadState(), ID.VERA, "Sales").clients?.has(CO.kestrel[0]));
  const m = await mark("kestrel");
  check("...marked theirs, and since when", !!m?.current && m.words === "Your client since Sep 2026" && m.money === r.id, m);
  const t = await card("kestrel");
  eq("...its page says they are a client, with the way to Money", [t.tab, t.head, t.button], ["Your client", "Kestrel Bio has been your client since Sep 2026.", "Open in Money"]);
  check("...nobody else sees it as theirs or anybody's", !(await own("kestrel", "DANA")) && !(await mark("kestrel", "DANA")));
  check("...their own connector is not told", !JSON.stringify(await X.myAccount({ member: { id: ID.VERA, token: TOK.VERA, name: WHO.VERA }, base: "https://post.example.com" } as never)).includes(pub(CO.kestrel[0])));
  check("...and their ideal client learns nothing from it", (await icp()) === ideal);
  await ok({ op: "addClient", name: "Millbrook AI", company: pub(CO.mill[0]), term: { amount: 4000, start: "2027-03-01", notice: 30 } });
  check("one who starts in a later month is a client, with no since", (await mark("mill"))?.words === "Your client", await mark("mill"));
  await ok({ op: "leaving", client: r.id!, day: "2026-12-20" } as never);
  check("one who left is no client now", !(await mark("kestrel"))?.current && (await card("kestrel")).tab === "Not a target yet", await mark("kestrel"));
  await reset();
}

/* ---------- 6. two tabs, a tap twice, an Undo that comes late ---------- */
part("6. Two tabs at once");
{
  await reset();
  await Promise.all(Array.from({ length: 12 }, (_, i) => ok({ op: "addClient", name: `Made Up ${i + 1}`, term: { amount: 1000 + i } })));
  await Promise.all([ok({ op: "setTerm", client: ids.Norwood, set: { notice: 60 } }), ok({ op: "setTerm", client: ids.Norwood, set: { amount: 4500 } }), ok({ op: "pause", client: ids.Norwood, from: "2027-06", to: "2027-06" }), ok({ op: "setGoal", amount: 30000 })]);
  const b = (await book())!;
  const n = b.clients.find((c) => c.id === ids.Norwood)!;
  check("sixteen saves at the same moment: every one is kept", b.clients.length === 15 && new Set(b.clients.map((c) => c.id)).size === 15 && n.terms[0].notice === 60 && n.terms[0].cents === 450000 && n.pauses?.[0].from === "2027-06" && b.goal?.[0].cents === 3_000_000, n);

  await reset();
  const op = { op: "addTerm", client: ids.Norwood, set: { kind: "project", amount: 2000, until: "2027-03-31" } } as const;
  const twice = await Promise.all([ok({ ...op, key: "tap-aaaaaaaa" }), ok({ ...op, key: "tap-aaaaaaaa" }), ok({ ...op, key: "tap-aaaaaaaa" })]);
  const terms2 = async () => (await book())!.clients.find((c) => c.id === ids.Norwood)!.terms;
  check("one tap that arrives three times is done once, and answered the same", (await terms2()).length === 2 && new Set(twice.map((r) => r.undo)).size === 1 && new Set(twice.map((r) => r.say)).size === 1 && (await terms2())[1].id === "mt_tap-aaaaaaaa", await terms2());
  await ok({ ...op, set: { ...op.set, amount: 2500 }, key: "tap-bbbbbbbb" });
  check("...another tap is another agreement", (await terms2()).length === 3);
  const pine = async () => (await book())!.clients.find((c) => c.id === ids.Pinecrest)!.terms;
  await Promise.all([ok({ op: "addTerm", client: ids.Pinecrest, set: { amount: 700 }, extra: true }), ok({ op: "addTerm", client: ids.Pinecrest, set: { amount: 700 }, extra: true })]);
  check("a double tap with no name of its own is one tap too", (await pine()).length === 2);
  later(2 * MIN);
  await ok({ op: "addTerm", client: ids.Pinecrest, set: { amount: 700 }, extra: true });
  check("...and so is the very same work two minutes later: a lost answer, tapped again", (await pine()).length === 2);
  later(11 * MIN);
  await ok({ op: "addTerm", client: ids.Pinecrest, set: { amount: 700 }, extra: true });
  check("...a quarter of an hour later it is other work at the same price", (await pine()).length === 3);
  const same = await Promise.all([tap({ op: "addClient", name: "Kestrel Bio", term: { amount: 900 } }), tap({ op: "addClient", name: "kestrel bio inc" })]);
  check("one client typed in two tabs is one client", (await book())!.clients.filter((c) => /kestrel/i.test(c.name)).length === 1 && same[0].ok && same[1].ok && same[0].id === same[1].id, same.map((r) => [r.ok && r.id, r.say]));

  await reset();
  const gone = await ok({ op: "removeClient", client: ids.Coppervale });
  const goal = await ok({ op: "setGoal", amount: 40000 });
  await ok({ op: "undo", id: gone.undo! });
  check("an Undo takes back its own tap and nothing else: the client is back in its place, and the goal set since stays", (await book())!.clients[0].id === ids.Coppervale && (await book())!.goal![0].cents === 4_000_000);
  const price = await ok({ op: "newPrice", client: ids.Coppervale, amount: 9000, from: "2027-04" });
  await ok({ op: "setTerm", client: ids.Coppervale, set: { notice: 90 } });
  const no = await tap({ op: "undo", id: price.undo! });
  check("the same client changed since: Undo says so and changes nothing", !no.ok && no.say === "That can't be undone anymore." && !!no.page && (await book())!.clients[0].terms[1].steps?.length === 1, no.say);
  later(11 * MIN);
  const old = await tap({ op: "undo", id: goal.undo! });
  check("after 10 minutes it is over, and says so", !old.ok && old.say === "Undo works for 10 minutes.", old.say);
  await page();
  await new Promise((r) => setTimeout(r, 30));
  check("...and the copies it kept are gone at the next look", !JSON.stringify(await book()).includes('"prev"'), (await book())!.taps?.length);
  await put({ ...golden, drafts: [{ id: "dr2", at: iso(clock - 15 * DAY), from: "sow", name: "Secretmade Labs", term: {}, rows: [], asks: [] }] } as MoneyBook);
  const p = await page();
  await new Promise((r) => setTimeout(r, 30));
  check("a draft nobody checked is gone after 14 days, off the page and off the record", !p.drafts.length && !JSON.stringify(await book()).includes("Secretmade"));

  // A client one tab removed, while the other still shows it.
  await reset();
  await ok({ op: "removeClient", client: ids.Norwood });
  const lost = await tap({ op: "setTerm", client: ids.Norwood, set: { amount: 5000 } });
  check("removed in the other tab: said, with the page as it is now", !lost.ok && lost.say === "That client isn't on your list anymore." && lost.page?.clients.length === 2, lost.say);

  // The same request sent once more, long after its answer was lost: by its key it is known for a day, by what it made for good.
  await reset();
  const lateKey = { ...op, key: "tap-cccccccc" };
  const first = await ok(lateKey);
  later(11 * MIN);
  const again1 = await ok(lateKey);
  check("the same request 11 minutes later: one agreement, and the same client in the answer", (await terms2()).length === 2 && again1.id === first.id, [again1.say, await terms2()]);
  for (let i = 0; i < 21; i++) await ok({ op: "setGoal", amount: 21000 + i });
  await ok(lateKey);
  check("...and after 21 other taps", (await terms2()).length === 2 && (await book())!.goal![0].cents === 2_102_000, await terms2());
  later(3 * DAY);
  await ok(lateKey);
  check("...and three days later", (await terms2()).length === 2, await terms2());
  clock = RealDate.parse(`${TODAY}T17:00:00Z`);

  // Undo never makes a second client, nor a second open deal at one company.
  await reset();
  const off = await ok({ op: "removeClient", client: ids.Norwood });
  later(MIN);
  await ok({ op: "addClient", name: "norwood dental", term: { amount: 4200 } });
  const typed = await facts();
  const no1 = await tap({ op: "undo", id: off.undo! });
  check("off the list, then typed in again: Undo says so, and changes nothing", !no1.ok && no1.say === "That can't be undone. Norwood Dental is on your list again." && (await facts()) === typed, no1.ok || no1.say);
  // The same client under another way of writing it: by website, or an entry renamed to it.
  for (const again of ["website", "rename"]) {
    await reset();
    const gone = await ok({ op: "removeClient", client: ids.Norwood });
    later(MIN);
    if (again === "website") await ok({ op: "addClient", name: `https://www.${site(CO.norwood[1])}/about`, term: { amount: 4200 } });
    else {
      await ok({ op: "addClient", name: "Quillmere Labs", term: { amount: 4200 } });
      await ok({ op: "rename", client: (await book())!.clients.at(-1)!.id, name: "NORWOOD Dental" });
    }
    const then = await facts();
    const no = await tap({ op: "undo", id: gone.undo! });
    check(`...the same when it came back by ${again === "website" ? "its website" : "a new name on another entry"}`, !no.ok && (await facts()) === then, no.ok || no.say);
  }
  // A card nobody showed: put off, it would stay in the record for good.
  await reset();
  const book0 = await facts();
  for (const move of ["renew:" + "x".repeat(140), "renew:mc_nobody", "nonsense", ""]) {
    const r = await tap({ op: "later", move, day: "2027-01-20" });
    if (r.ok || (await facts()) !== book0) check(`a made-up card is never put off: ${move.slice(0, 20)}`, false, r);
  }
  eq("a made-up card is never put off: that is said, and nothing is kept", [(await tap({ op: "later", move: "renew:mc_nobody", day: "2027-01-20" })).say, (await facts()) === book0, Object.keys((await book())!.later ?? {}).length], ["That card is gone already.", true, 0]);
  await reset();
  const won1 = await ok({ op: "wonTerms", deal: "mo_lark", signed: true });
  later(MIN);
  await I.mutate((s) => void s.pipeline![ID.VERA].entries.push(JSON.parse(JSON.stringify(deal("mo_lark2", CO.lark[0], "proposal", { value: { amount: 3000, per: "month" }, start: "2027-04", months: 3 })))));
  const [open1, open2] = [await facts(), text(await entry("mo_lark"))];
  const no2 = await tap({ op: "undo", id: won1.undo! });
  check("signed, then a new deal with them: Undo of the signature says so, and changes nothing", !no2.ok && no2.say === "That can't be undone. Larkfield Energy has another open deal now." && (await facts()) === open1 && text(await entry("mo_lark")) === open2, no2.ok || no2.say);
  await reset();
  const start1 = await facts();
  const steps1: string[] = [];
  for (let i = 0; i < 50; i++) {
    later(5000);
    steps1.push((await ok(i % 2 ? { op: "setGoal", amount: 21000 + i } : { op: "setTerm", client: ids.Norwood, set: { amount: 4001 + i } })).undo!);
  }
  for (const id of steps1.reverse()) await ok({ op: "undo", id });
  check("fifty taps in a few minutes: every one can be undone, the newest first, back to the very start", (await facts()) === start1);
  clock = RealDate.parse(`${TODAY}T17:00:00Z`);

  // The same SOW is known again, and a signed copy signs the one that waits.
  const sow = (id: string, key: string, co: Co, term: object) => ({ id, at: iso(), from: "sow", file: `${id}.pdf`, name: CO[co][1], companyId: CO[co][0], key, term: { kind: "retainer", ...term }, rows: [], asks: [] });
  const give = (...drafts: object[]) => I.mutate((s) => void (s.money![ID.VERA].drafts = JSON.parse(JSON.stringify(drafts))));
  const theirs = async (co: Co) => (await book())!.clients.filter((c) => c.name === CO[co][1]).flatMap((c) => c.terms);
  const june = { cents: 650000, start: "2027-02-01", until: "2027-07-31", then: "monthly", notice: 30 };
  await reset();
  await give(sow("dr1", "f-one", "juniper", june));
  const kept1 = await ok({ op: "keepDraft", id: "dr1" });
  await ok({ op: "setTerm", client: kept1.id, set: { notice: 60 } });
  await ok({ op: "newPrice", client: kept1.id, amount: 7000, from: "2027-05" });
  await ok({ op: "renewed", client: kept1.id, months: 6 });
  const [was1, sum1] = [await record(), usd(await page())];
  later(20 * MIN);
  await give(sow("dr2", "f-one", "juniper", june));
  const same1 = await ok({ op: "keepDraft", id: "dr2" });
  check("the same SOW after its client changed, got a new price and renewed: known again, nothing is added", same1.say === "Juniper Field is on your list already." && same1.id === kept1.id && (await record()) === was1 && text(usd(same1.page)) === text(sum1), [same1.say, sum1, usd(same1.page)]);
  await reset();
  await give(sow("dr3", "f-two", "kestrel", { cents: 500000, notice: 30 }));
  await ok({ op: "keepDraft", id: "dr3" });
  later(30 * DAY);
  await give(sow("dr4", "f-two", "kestrel", { cents: 500000, notice: 30 }), sow("dr5", "f-three", "kestrel", { cents: 500000, notice: 30 }));
  const same2 = [await ok({ op: "keepDraft", id: "dr4" }), await ok({ op: "keepDraft", id: "dr5" })];
  check("...one that says no start date, 30 days later, and another scan of it: still one agreement", same2.every((r) => r.say === "Kestrel Bio is on your list already.") && (await theirs("kestrel")).length === 1, [same2.map((r) => r.say), await theirs("kestrel")]);
  clock = RealDate.parse(`${TODAY}T17:00:00Z`);
  await reset();
  const half = { cents: 800000, start: "2027-02-01", until: "2027-07-31", then: "ends" };
  await give(sow("dr6", "f-four", "harbor", { ...half, unsigned: true }));
  await ok({ op: "keepDraft", id: "dr6" });
  const waits1 = client(await page(), "Harborline Data");
  await give(sow("dr7", "f-five", "harbor", { ...half, signed: "2027-01-04" }));
  await ok({ op: "keepDraft", id: "dr7" });
  const signs1 = client(await page(), "Harborline Data");
  check("an unsigned SOW, then its signed copy: one agreement, signed", text([waits1.committed, waits1.best, waits1.title, signs1.committed, signs1.best]) === text([0, 4_800_000, "$48,000 if they sign.", 4_800_000, 4_800_000]) && (await theirs("harbor")).length === 1, [waits1, signs1.best, await theirs("harbor")]);
}

/* ---------- 7. what can't be read ---------- */

part("7. What can't be read");
{
  await reset();
  const [c, was] = [ids.Coppervale, text(await book())];
  const BAD: [Op, string | null, string][] = [
    [{ op: "addClient" }, "name", "Type the client's name or website."],
    [{ op: "addClient", name: "x".repeat(300) }, "name", "Type a shorter name, up to 120 letters."],
    [{ op: "addClient", name: "Kestrel Bio", term: { amount: "lots" } }, "amount", "Type what you earn from Kestrel Bio, like $8,500."],
    [{ op: "addClient", name: "Kestrel Bio", term: { amount: "€7,500" } }, "amount", "Merlin counts in US dollars. Type the amount in dollars."],
    [{ op: "addClient", name: "Kestrel Bio", term: { amount: "8,000 to 9,000" } }, "amount", "Type one amount, like $8,500."],
    [{ op: "addClient", name: "Kestrel Bio", term: { kind: "hourly", amount: 250 } }, "hours", "Type the hours in a usual month, like 25."],
    [{ op: "addClient", name: "Kestrel Bio", term: { kind: "project", amount: 5000 } }, "until", "Pick the day the project ends."],
    [{ op: "rename", client: c, name: "Norwood Dental" }, "name", "Norwood Dental is on your list already. Open it to change what they pay."],
    [{ op: "addClient", suggestion: "gone" }, "name", "That suggestion is gone. Type the client's name."],
    [{ op: "setTerm", client: c, set: { amount: -5 } }, "amount", "Type what you earn from Coppervale Health, like $8,500."],
    [{ op: "setTerm", client: c, term: terms.Coppervale[1], set: { until: "2020-01-01" } }, "until", "Pick a day after October 1."],
    [{ op: "setTerm", client: c, set: { notice: "a while" } }, "notice", "Type the notice in days, like 30."],
    [{ op: "setTerm", client: c, term: "nope", set: { amount: 5 } }, null, "That contract isn't there anymore."],
    [{ op: "leaving", client: c, day: "soon" }, "day", "Pick a day, like March 31."],
    [{ op: "renewed", client: c, months: 500 }, "months", "Type 120 months or fewer."],
    [{ op: "newPrice", client: c, amount: 9000, from: "" }, "from", "Pick the month the new price starts."],
    [{ op: "pause", client: c, from: "2027-05", to: "2027-02" }, "to", "Pick May or a later month."],
    [{ op: "setGoal", amount: "none" }, "goal", "Type your goal for a month, like $20,000."],
    [{ op: "later", move: `renew:${c}`, day: TODAY }, "day", "Pick a day from tomorrow on, up to a year ahead."],
    [{ op: "keepDraft", id: "nope" }, null, "That draft is gone. Upload the file again."],
    [{ op: "undo", id: "nope" }, null, "Undo works for 10 minutes."],
    [{ op: "explode" as never }, null, "That didn't go through. Refresh the page and try again."],
  ];
  for (const [op, field, want] of BAD) {
    const r = await tap(op);
    check(`${op.op}: ${want}`, !r.ok && r.say === want && (r.field ?? null) === field && !!r.page && text(await book()) === was, r.ok ? "it was taken" : [r.field, r.say]);
  }
  // Every limit: the most there can be is taken, one more is refused in words.
  const h = { kind: "hourly", amount: 250 };
  const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ from: monthName(nth("2027-02") + i), amount: 5000 + i }));
  const EDGES: [string, Op, Op, string][] = [
    ["letters in a name", { op: "addClient", name: "K".repeat(120) }, { op: "addClient", name: "K".repeat(121) }, "Type a shorter name, up to 120 letters."],
    ["dollars", { op: "setTerm", client: ids.Norwood, set: { amount: 99_999_999 } }, { op: "setTerm", client: ids.Norwood, set: { amount: 100_000_001 } }, "Type an amount under $100,000,000."],
    ["hours in a month", { op: "setTerm", client: ids.Norwood, set: { ...h, hours: 744 } }, { op: "setTerm", client: ids.Norwood, set: { ...h, hours: 745 } }, "Type 744 hours or fewer."],
    ["the fewest hours", { op: "setTerm", client: ids.Norwood, set: { ...h, hours: 25, minHours: 25 } }, { op: "setTerm", client: ids.Norwood, set: { ...h, hours: 25, minHours: 26 } }, "Type 25 hours or fewer."],
    ["days of notice", { op: "setTerm", client: ids.Norwood, set: { notice: 365 } }, { op: "setTerm", client: ids.Norwood, set: { notice: 366 } }, "Type 365 days or fewer."],
    ["months of an agreement", { op: "renewed", client: c, months: 120 }, { op: "renewed", client: c, months: 121 }, "Type 120 months or fewer."],
    ["letters about a share or a bonus", { op: "setTerm", client: ids.Norwood, set: { share: "s".repeat(120) } }, { op: "setTerm", client: ids.Norwood, set: { share: "s".repeat(121) } }, "Type it in 120 letters or fewer."],
    ["price changes", { op: "setTerm", client: ids.Norwood, set: { steps: steps(24) } }, { op: "setTerm", client: ids.Norwood, set: { steps: steps(25) } }, "Merlin keeps up to 24 price changes for one contract."],
  ];
  for (const [name, most, over, want] of EDGES) {
    await reset();
    const [a, b] = [await tap(most), await tap(over)];
    check(`${name}: the most is taken, one more is refused in words`, a.ok && !b.ok && b.say === want, [a.ok || a.say, b.say]);
  }
  await put({ ...golden, clients: Array.from({ length: 499 }, (_, i) => ({ id: `mc_n${i}`, name: `Quillmere ${i} Labs`, terms: i ? [] : Array.from({ length: 39 }, (_, j) => ({ id: `mt_n${j}`, kind: "project" as const, cents: 100000, until: "2027-03-31" })), from: "typed" as const, at: iso() })) });
  const full = [await tap({ op: "addClient", name: "Kestrel Bio" }), await tap({ op: "addClient", name: "Millbrook AI" }), await tap({ op: "addTerm", client: "mc_n0", set: { amount: 100 } }), await tap({ op: "addTerm", client: "mc_n0", set: { amount: 200 } })];
  check("500 clients and 40 agreements are kept, and one more of either is refused in words", full[0].ok && !full[1].ok && full[1].say === "Merlin keeps up to 500 clients. Remove one to add another." && full[2].ok && !full[3].ok && full[3].say === "Merlin keeps up to 40 contracts for one client.", full.map((r) => r.say));
  await reset();

  // Anything at all: never an error, never a word that is not a sentence, and what was refused wrote nothing.
  const odd = [null, "", 0, -1, 1e15, NaN, "2027-13-45", "constructor", "__proto__", [], {}, { amount: {} }, [[]], true, "x".repeat(9000), "\u0000", "Coppervale Health"];
  const KEYS = ["client", "term", "set", "name", "site", "company", "suggestion", "clients", "day", "yes", "months", "amount", "start", "from", "to", "steps", "id", "answers", "deal", "signed", "move", "choice", "hours", "key", "today", "dry", "extra", "was", "answers"];
  const OPS = ["signed", "dealExtra", "addClient", "addClients", "setTerm", "addTerm", "dropTerm", "rename", "removeClient", "leaving", "staying", "still", "renewed", "newPrice", "pause", "setGoal", "keepDraft", "dropDraft", "wonTerms", "renewalPlan", "later", "notClient", "stillReal", "undo", "addClient", "", null];
  const rnd = seeded(7);
  const bad: unknown[] = [];
  let refused = 0;
  for (let i = 0; i < 600; i++) {
    const body: Record<string, unknown> = { op: OPS[i % OPS.length] };
    for (const key of KEYS) if (rnd() < 0.35) body[key] = key === "client" && rnd() < 0.7 ? c : odd[Math.floor(rnd() * odd.length)];
    const before = text(await book());
    const r = await tap(body as Op).catch((e: Error) => e);
    if (r instanceof Error) bad.push([body, r.stack]);
    else if (!r.ok) {
      refused++;
      if (!/^[A-Z][^\n]*[.?]$/.test(r.say) || /undefined|null|NaN|\[object/.test(r.say) || text(await book()) !== before) bad.push([body, r.say]);
    } else if (/undefined|null|NaN|\[object/.test(r.say)) bad.push([body, r.say]);
    if (i % 60 === 59) await reset();
  }
  check(`600 requests of anything at all: ${refused} refused in a sentence, none broke anything`, !bad.length && refused > 200, bad.slice(0, 4));
}

/* ---------- 8. counted a second way ---------- */

type Sums = { committed: number; renewals: number; pipeline: number; once: number; onceMaybe: number };
interface CalDay {
  day: string;
  /** Its month, counted from year 0, its number, and the last number of that month. */
  n: number;
  d: number;
  last: number;
}
/** From 13 months before this month to the end of the 12 ahead. */
const calendars = new Map<string, CalDay[]>();
const calendar = (today: string): CalDay[] => {
  const key = today.slice(0, 7);
  if (!calendars.has(key)) {
    const out: CalDay[] = [];
    const now = nth(today);
    for (let n = now - 13; n < now + 12; n++) for (let d = 1, l = last(n); d <= l; d++) out.push({ day: `${monthName(n)}-${two(d)}`, n, d, last: l });
    calendars.set(key, out);
  }
  return calendars.get(key)!;
};
/**
 * A second counter, written from the approved rules and not from lib/money.ts: it walks the calendar one day at a time and asks
 * of each day whether a month of a client's pay starts on it, what that month pays, and whether the client could still drop it.
 * The day of the month never changes. Pay by the quarter or the year is an equal share in each month, and what comes after the
 * end of a term, or after the client's last day, is not part of it. A month is whole dollars, and the months of one bill add up
 * to the bill: each one is the bill so far, less the bill so far a month before.
 */
function diary(b: MoneyBook, deals: MoneyDeal[], today: string): Sums[] {
  const now = nth(today);
  const most = (a: string, b?: string) => (b && b > a ? b : a);
  const out = Array.from({ length: 12 }, () => ({ committed: 0, renewals: 0, pipeline: 0, once: 0, onceMaybe: 0 }));
  /** Months from `from` to a day when it is the same day of the month (or that month's last), else null. */
  const step = (from: string, c: CalDay) => (c.d === Math.min(Number(from.slice(8)), c.last) ? c.n - nth(from) : null);
  /** What each client pays by the month, committed or not. */
  const pays = new Map<string, number[]>();
  for (const c of b.clients) {
    const mine = Array<number>(12).fill(0);
    pays.set(c.id, mine);
    const news: { t: BookTerm; m: number; cents: number }[] = [];
    for (const written of c.terms) {
      // Not signed, and the month work was to start has passed: so many months later, all of it. The second time it is in no total.
      const late = written.unsigned && written.start && !written.begun ? Math.max(0, now - nth(written.start)) : 0;
      if (late && late + (written.moved ?? 0) >= 2) continue;
      // They left and never signed it.
      if (written.unsigned && c.leaving && c.leaving < today) continue;
      const moved = (day: string) => `${monthName(nth(day) + late)}-${two(Math.min(Number(day.slice(8)), last(nth(day) + late)))}`;
      const t: BookTerm = late ? { ...written, start: moved(written.start!), ...(written.until ? { until: back(moved(back(written.until, -1)), 1) } : {}), ...(written.next ? { next: moved(written.next) } : {}), ...(written.steps ? { steps: written.steps.map((x) => ({ ...x, from: moved(x.from) })) } : {}) } : written;
      const heirs = c.terms.filter((x) => x.replaces === t.id && x !== t && !x.unsigned).map((x) => nth(x.start ?? x.next ?? "9999-12-01"));
      const until = heirs.length ? Math.min(...heirs) : Infinity;
      if (t.kind === "project") {
        const paid = Array.isArray(t.payments) ? t.payments : t.payments === "start" ? [{ on: t.start!, cents: t.cents }] : t.payments === "half" ? [{ on: t.start!, cents: Math.round(t.cents / 200) * 100 }, { on: t.until!, cents: t.cents - Math.round(t.cents / 200) * 100 }] : [{ on: t.until!, cents: t.cents }];
        for (const { on, cents } of paid) {
          const m = nth(on) - now;
          if (m >= 0 && m < 12 && m + now < until && (!c.leaving || on <= c.leaving || on <= today)) out[m].once += cents;
        }
        continue;
      }
      // A part of a month before the full ones is one more payment, on the first day of work.
      const open = t.first?.full ? t.first : undefined;
      if (open) {
        const [m, day] = [nth(t.start!) - now, t.start!];
        t.start = open.full;
        const off = c.pauses?.some((p) => monthName(nth(day)) >= p.from && (!p.to || monthName(nth(day)) <= p.to));
        if (m >= 0 && m < 12 && m + now < until && !off && !(c.leaving && day >= c.leaving)) {
          const way = !t.until ? back(day, t.notice ?? 0) : t.optOut ? (day > t.optOut ? t.optOut : null) : t.early === undefined || (t.earlyFrom && back(day, t.early) < t.earlyFrom) ? null : back(day, t.early);
          const held = !!c.leaving || ((way === null || today > way || day <= today) && (t.cut === undefined || today > back(day, t.cut)));
          (held ? (out[m].committed += open.cents) : (out[m].renewals += open.cents)), (mine[m] += open.cents);
          if (t.shareCents) out[m].renewals += t.shareCents;
        }
        // The day a month starts on is the full months' own.
        if (!t.until) delete t.next;
      }
      const every = t.kind === "retainer" ? (t.every ?? 1) : 1;
      const next = t.until ? back(t.until, -1) : null;
      const long = t.renewMonths || (t.start && t.until ? nth(next!) - nth(t.start) : 12) || 12;
      const lock = Math.max(every, long);
      const notice = t.notice ?? 0;
      const early = (day: string) => (t.optOut ? (day > t.optOut ? t.optOut : null) : t.early === undefined || (t.earlyFrom && back(day, t.early) < t.earlyFrom) ? null : back(day, t.early));
      const anchor = t.until ? (t.start ?? next!) : (t.next ?? t.start!);
      /** The day the month of pay number `s` starts on, and the number of its bill. */
      const on = (s: number, from = anchor) => `${monthName(nth(from) + s)}-${two(Math.min(Number(from.slice(8)), last(nth(from) + s)))}`;
      const bill = (s: number) => Math.floor(s / every);
      /** The day of the first payment. */
      const opens = t.start ? Array.from({ length: 81 }, (_, i) => on(i - 40)).find((day) => day >= t.start!) : undefined;
      /** The first month of pay after the locked time. */
      let free = 0;
      if (t.until && t.start) for (free = 1; on(free) < t.until; ) free++;
      /** The renewed time a day is in, the first being number 0. */
      const round = (day: string) => {
        let r = 0;
        while (on((r + 1) * lock, next!) <= day) r++;
        return r;
      };
      for (const cal of calendar(today)) {
        const { day } = cal;
        if (c.leaving && day >= c.leaving) break;
        const s = step(anchor, cal);
        if (s === null || (t.start && day < t.start)) continue;
        /** The first month of the same bill they would drop together with this one. */
        let first = bill(s) * every;
        // Month to month, no bill is older than the work.
        if (!t.until && t.start && on(first) < t.start) continue;
        /** The last day they can drop it. Null: they can't. */
        let drop: string | null;
        if (!t.until) drop = back(on(first), notice);
        else if (s < free) drop = early(on(first));
        else if (t.then === "ends") break;
        else if (t.then === "renews") {
          const r = round(day);
          while (first < free || round(on(first)) !== r) first++;
          const no = r === 0 ? most(back(t.until, notice), t.optOut) : back(on(r * lock, next!), notice + 1);
          const way = early(on(first));
          drop = way !== null && way > no ? way : no;
        } else {
          drop = bill(s) === bill(free) ? most(back(t.until, notice), t.optOut) : back(on(first), notice);
          if (first < free) first = free;
        }
        const m = cal.n - now;
        if (m < 0 || cal.n >= until) continue;
        if (c.pauses?.some((p) => monthName(cal.n) >= p.from && (!p.to || monthName(cal.n) <= p.to))) continue;
        const price = [...(t.steps ?? [])].filter((x) => x.from <= day).sort((x, y) => (x.from < y.from ? 1 : -1))[0]?.cents ?? t.cents;
        const usd = (n: number) => Math.round(n / 100) * 100;
        const part = s - bill(s) * every;
        const share = usd((price / every) * (part + 1)) - usd((price / every) * part);
        const month = (h = 0) => (t.hoursPer === "week" ? Math.round((h * 52 * 100) / 12) / 100 : h);
        const [whole, sure] = t.kind === "hourly" ? [Math.max(usd(price * month(t.hours)), usd(price * month(t.minHours))), usd(price * month(t.minHours))] : t.first && !t.first.full && day === opens ? [t.first.cents, t.first.cents] : [share, share];
        const held = !!c.leaving || ((drop === null || today > drop || on(first) <= today) && (t.cut === undefined || today > back(on(first), t.cut)));
        if (t.shareCents) out[m].renewals += t.shareCents;
        if (t.unsigned) news.push({ t, m, cents: whole });
        else (out[m].committed += held ? sure : 0), (out[m].renewals += held ? whole - sure : whole), (mine[m] += whole);
      }
    }
    // Not signed yet: on top of what is, and one that takes the place of theirs adds only the difference.
    for (const m of new Set(news.map((x) => x.m))) {
      const here = news.filter((x) => x.m === m);
      const sum = (l: typeof here) => l.reduce((n, x) => n + x.cents, 0);
      // One that waits for a signature and takes the place of another that waits: only one of the two will be paid.
      const [first, instead] = [sum(here.filter((x) => !x.t.replaces)), here.filter((x) => x.t.replaces)];
      const waiting = sum(here.filter((x) => instead.some((y) => y.t.replaces === x.t.id)));
      const more = first + Math.max(0, sum(instead) - mine[m] - waiting);
      out[m].pipeline += more;
      mine[m] += more;
    }
  }
  /** Proposals that would take the place of what a client pays: of several, only one can be signed. */
  const instead = new Map<string, number[]>();
  for (const d of deals) {
    // A deal whose month passed twice is in no total until "Still real".
    if (!(d.cents > 0) || (nth(d.start) < now && now - nth(d.start) + (d.moved ?? 0) >= 2)) continue;
    const from = Math.max(0, nth(d.start) - now);
    for (let m = from; m < Math.min(12, d.once ? from + 1 : from + (d.months ?? 99)); m++) {
      if (d.once) out[m].onceMaybe += d.cents;
      else if (d.replaces && pays.has(d.replaces)) {
        const most = instead.get(d.replaces) ?? instead.set(d.replaces, Array<number>(12).fill(0)).get(d.replaces)!;
        most[m] = Math.max(most[m], d.cents);
      } else out[m].pipeline += d.cents;
    }
  }
  for (const [id, most] of instead) most.forEach((cents, m) => (out[m].pipeline += Math.max(0, cents - pays.get(id)![m])));
  return out;
}

const pages: MoneyPage[] = [];
part("8. 900 made-up books, counted a second way");
{
  let rnd = seeded(2027);
  const pick = <V,>(...v: V[]): V => v[Math.floor(rnd() * v.length)];
  const int = (a: number, z: number) => a + Math.floor(rnd() * (z - a + 1));
  const maybe = <V,>(p: number, v: () => V): V | undefined => (rnd() < p ? v() : undefined);
  const near = (from: number, to: number, base = TODAY) => back(base, -int(from, to));
  const clean = <V extends object>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
  const names = Object.values(CO).map((x) => x[1]);
  const steady = (id: string, today: string): BookTerm => {
    const hourly = rnd() < 0.2;
    const every = hourly ? 1 : pick(1, 1, 1, 1, 3, 3, 6, 12);
    const start = maybe(0.85, () => near(-540, 150, today));
    const until = maybe(0.65, () => (start ? pick(back(M.sameDay(start, every * int(1, 6)), 1), back(M.sameDay(start, int(1, 18)), 1), near(int(5, 90), 500, start)) : near(-60, 300, today)));
    const then = until ? pick<BookTerm["then"]>("monthly", "renews", "ends", undefined) : undefined;
    const early = until ? maybe(0.25, () => pick(0, 30, 60)) : undefined;
    return clean({
      id, kind: hourly ? "hourly" : "retainer", cents: hourly ? int(80, 500) * 100 : int(10, 300) * 5000,
      ...(hourly ? { hours: int(5, 60), minHours: maybe(0.5, () => int(1, 20)) } : { every: every === 1 ? undefined : every }),
      steps: maybe(0.3, () => Array.from({ length: int(1, 3) }, () => ({ from: near(-200, 330, today), cents: pick(0, hourly ? int(80, 500) * 100 : int(10, 300) * 5000) })).sort((a, b) => (a.from < b.from ? -1 : 1)).filter((x, i, l) => x.from !== l[i + 1]?.from)),
      start, until, then, renewMonths: then === "renews" ? maybe(0.6, () => pick(every * int(1, 4), int(1, 15))) : undefined,
      notice: maybe(0.8, () => pick(0, 14, 30, 45, 60, 90)), early, earlyFrom: early !== undefined ? maybe(0.4, () => near(0, 200, start ?? today)) : undefined,
      next: until ? undefined : start ? maybe(0.4, () => near(0, 60, start)) : near(-20, 40, today), ...(rnd() < 0.12 ? { unsigned: true, begun: maybe(0.3, () => true) } : {}),
    }) as BookTerm;
  };
  const bad: unknown[] = [];
  const outs: unknown[] = [];
  const sums: unknown[] = [];
  const printed: unknown[] = [];
  const days: unknown[] = [];
  let [clients, agreements, cents] = [0, 0, 0];
  const start = RealDate.now();
  /** The third 300 have what real contracts have besides a price and a length. */
  const more = (t: BookTerm): BookTerm => {
    if (t.kind === "project") return clean({ ...t, start: back(t.until!, int(20, 200)), payments: pick<BookTerm["payments"]>(undefined, "start", "half", [{ on: back(t.until!, int(0, 90)), cents: 300_000 }, { on: back(t.until!, -int(0, 60)), cents: t.cents - 300_000 }]) });
    const out: BookTerm = { ...t };
    if (t.start && t.until && rnd() < 0.3) (out.optOut = back(t.until, int(0, 120))), delete out.early, delete out.earlyFrom;
    if (rnd() < 0.2) out.cut = pick(0, 14, 30);
    if (!t.unsigned && rnd() < 0.3) (out.share = "5% of revenue"), (out.shareCents = int(1, 40) * 5000);
    if (t.kind === "hourly" && rnd() < 0.5) out.hoursPer = "week";
    if (!t.unsigned && t.start && t.kind === "retainer" && !t.every && rnd() < 0.3) {
      out.first = { cents: int(1, 40) * 10000, ...(rnd() < 0.5 ? { full: back(t.start, -int(1, 27)) } : {}) };
      if (out.first.full) delete out.next;
      if (out.first.full && t.until && back(t.until, 40) < out.first.full) delete out.first;
    }
    return out;
  };
  for (let n0 = 0; n0 < 900; n0++) {
    if (n0 === 600) rnd = seeded(Number(process.env.BOOKS) || 31);
    // The second 300 are a set that once had two questions about one company in the same words.
    if (n0 === 300) rnd = seeded(Number(process.env.BOOKS) || 12);
    const i = n0 % 300;
    const today = pick(TODAY, TODAY, "2027-01-31", "2027-02-28", "2027-01-01", "2026-12-31", "2027-01-15");
    clock = RealDate.parse(`${today}T17:00:00Z`);
    const list: BookClient[] = Array.from({ length: int(0, 5) }, (_, n) => {
      const first: BookTerm = rnd() < 0.15 ? { id: `t${n}a`, kind: "project", cents: int(10, 400) * 10000, until: near(-40, 400, today) } : steady(`t${n}a`, today);
      const second = maybe(0.4, () => ({ ...(rnd() < 0.25 ? { id: `t${n}b`, kind: "project" as const, cents: int(10, 400) * 10000, until: near(-40, 400, today) } : steady(`t${n}b`, today)), ...(rnd() < 0.6 ? { replaces: `t${n}a` } : {}) }));
      const from = monthName(nth(today) + int(-1, 8));
      return clean({ id: `c${n}`, name: names[n], site: site(names[n]), terms: [first, ...(second ? [second] : [])].map((t) => (n0 < 600 ? t : more(t))), from: "typed", at: iso(clock - 40 * DAY), leaving: maybe(0.12, () => near(-30, 250, today)), pauses: maybe(0.12, () => clean([{ from, to: maybe(0.7, () => monthName(nth(from) + int(0, 5))) }])) }) as BookClient;
    });
    const deals = Array.from({ length: int(0, 3) }, (_, n) => {
      const [once, price] = [rnd() < 0.2, rnd() < 0.1 ? 0 : int(1, 60) * 500];
      // One in three is to a client they have.
      const co = rnd() < 0.33 && list.length ? Object.values(CO)[int(0, list.length - 1)][0] : many((i * 3 + n) % 500)[0];
      return deal(`d${n}`, co, "proposal", clean({ ...(price ? (once ? { once: price } : { value: { amount: price, per: "month" } }) : {}), start: monthName(nth(today) + int(-3, 13)), months: maybe(0.7, () => int(1, 15)) }), clock - DAY);
    }).filter((d, n, l) => l.findIndex((x) => x.companyId === d.companyId) === n);
    const goal = maybe(0.6, () => [{ from: monthName(nth(today) + int(-3, 4)), cents: int(5, 60) * 100000 }, ...(rnd() < 0.4 ? [{ from: monthName(nth(today) + int(5, 9)), cents: int(5, 90) * 100000 }] : [])]);
    const b: MoneyBook = clean({ clients: list, ...(goal ? { goal } : {}) });
    await put(b, deals);
    const p = await page("VERA", today);
    pages.push(p);
    (clients += list.length), (agreements += list.reduce((n, c) => n + c.terms.length, 0)), (cents += p.sum.best);
    const want = diary(b, p.source.deals, today);
    const got = p.months.map(({ committed, renewals, pipeline, once, onceMaybe }) => ({ committed, renewals, pipeline, once, onceMaybe }));
    if (text(got) !== text(want)) bad.push({ i, today, month: got.findIndex((m, j) => text(m) !== text(want[j])), got: got.find((m, j) => text(m) !== text(want[j])), want: want.find((m, j) => text(m) !== text(got[j])), book: b, deals: p.source.deals });
    for (const c of p.source.clients) {
      const [one, two] = [L.optOutOf(L.lookAt(c, today), today), M.nextOptOut(L.engineClient(c, today), today)];
      if ((one ? `${one.by} ${one.from}` : null) !== (two ? `${two.by} ${two.from}` : null)) outs.push([today, c, one, two]);
    }
    const rows = p.rows.reduce((n, r) => [n[0] + r.committed, n[1] + r.sum, n[2] + r.once], [0, 0, 0]);
    if (text(rows) !== text([p.sum.committed, p.sum.best, p.sum.once + p.sum.onceMaybe]) || p.months.some((m) => m.best !== m.committed + m.renewals + m.pipeline)) sums.push([i, rows, p.sum]);
    // As printed: what a member adds up by hand is the total beside it.
    const said = (n: number) => Number(dollarsOf(n).replace(/[$,]/g, ""));
    const added = (list: number[]) => list.reduce((n, x) => n + said(x), 0);
    if (added(p.months.map((m) => m.best)) !== said(p.sum.best) || added(p.quarters.map((q) => q.best)) !== said(p.sum.best) || added(p.rows.map((r) => r.sum)) !== said(p.sum.best) || added(p.months.map((m) => m.best)) !== said(p.sum.best) || added(p.months.map((m) => m.committed)) !== said(p.sum.committed) || p.months.some((m, k) => added(p.rows.map((r) => r.cells[k].committed + r.cells[k].forecast)) !== said(m.best) || (m.goal !== null && m.over !== null && Math.abs(said(m.goal) - said(m.best) + m.over / 100) > p.source.clients.length * 2))) printed.push([i, p.sum, p.quarters]);
    // Each month a client could still drop says its own day: the same as when that month is the first one asked about.
    for (const r of p.rows) for (const [k, x] of r.cells.entries()) if (r.kind === "client" && x.optOut && !(x.forecast > (x.signs ?? 0))) days.push([i, r.id, k, x]);
  }
  clock = RealDate.parse(`${TODAY}T16:00:00Z`);
  check(`all ${pages.length} say the same month by month (${clients} clients, ${agreements} agreements, $${Math.round(cents / 100).toLocaleString("en-US")} in all)`, !bad.length && clients > 500, { wrong: bad.length, first: bad[0] });
  check("...the last day to opt out is the same wherever it is read", !outs.length, [outs.length, outs[0]]);
  check("...and the rows of every page add up to its totals", !sums.length, [sums.length, sums[0]]);
  check("...as printed too: months, quarters and clients, in whole dollars, come to the total beside them", !printed.length, [printed.length, printed[0]]);
  check("...and only a month that can still be dropped says until when", !days.length, [days.length, days[0]]);
  say(`      ${RealDate.now() - start} ms for 300 books, saved and read`);
}

/* ---------- 9. every sentence ---------- */
part("9. Every sentence");
{
  const LONG = "The Extraordinarily Long Winded Holding Company of Greater Alderbrook and Birchwell Consolidated Partners International";
  await put({ clients: [{ id: "c1", name: LONG, terms: [{ id: "t1", kind: "retainer", cents: 123_456_700, start: "2026-10-31", until: "2027-01-30", then: "renews", notice: 1 }], from: "typed", at: iso() }, { id: "c2", name: "Norwood's & Sons", terms: [{ id: "t2", kind: "hourly", cents: 25050, hours: 1, minHours: 1, next: "2027-01-31", notice: 1 }], from: "typed", at: iso() }], goal: [{ from: "2027-01", cents: 100 }] }, [deal("d1", CO.lark[0], "proposal", { value: { amount: 1, per: "month" }, start: "2026-10", months: 1 })]);
  pages.push(await page());
  await put({ clients: Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: `Quillmere ${i} Labs`, terms: i < 2 ? [] : [{ id: `t${i}`, kind: "retainer" as const, cents: 100000 * i, next: `2027-01-${10 + i}`, notice: 0 }], from: "typed" as const, at: iso() })) }, Array.from({ length: 4 }, (_, i) => deal(`d${i}`, many(20 + i)[0], "proposal", { ...(i ? { value: { amount: 1000 * i, per: "month" } } : {}), start: "2026-12", months: 2 })));
  pages.push(await page());
  await reset();
  for (const [op, v] of [["leaving", { client: ids.Coppervale, day: "2027-01-31" }], ["pause", { client: ids.Norwood, from: "2027-01", to: "2027-01" }], ["pause", { client: ids.Norwood, from: "2027-01", to: null }]] as const) pages.push((await ok({ op, ...v } as Op)).page);

  const lines: { at: string; s: string }[] = [];
  const seen = new Set<string>();
  const SKIP = new Set(["source", "id", "client", "deal", "company", "site", "kind", "act", "k", "from", "to", "start", "last", "day", "month", "quarter", "field", "drafts", "today", "gap"]);
  const walk = (v: unknown, at: string) => {
    if (typeof v === "string") {
      if (!v || seen.has(`${at}|${v}`)) return;
      seen.add(`${at}|${v}`);
      lines.push({ at, s: v });
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, at));
    else if (v && typeof v === "object") for (const [key, x] of Object.entries(v)) if (!SKIP.has(key) || (key === "gap" && x && typeof x === "object")) if (!(key === "value" && typeof x !== "string")) walk(x, key);
  };
  pages.forEach((p) => walk(p, "page"));
  const none = (name: string, re: RegExp, but?: RegExp, at?: string) => ((w) => check(name, !w.length, w))(lines.filter((l) => re.test(l.s) && !but?.test(l.s) && l.at !== at).slice(0, 5));
  check(`${lines.length} different lines on ${pages.length} pages`, lines.length > 1500, lines.length);
  none("no word that is not one", /undefined|null|NaN|Infinity|\[object|Invalid/);
  none("no em dash, no double space, no space before a mark", /—|–| {2}| [.,?!]|\.\.|,\./);
  none("one is one", /(?<![\d,.$-])1 (?:clients|months|days|proposals|deals|hours|years|contracts)\b/);
  none("two and more are many", /(?<![\d,.$])(?!1\b)\d[\d,]* (?:client|month|day|proposal|deal|hour|year|contract)\b(?!')/);
  none("no headline and no line opens with a bare It, This or They", /^(?:It|It's|This is|This needs|They)\b/, /^They tell you today$|^They told you by /, "label");
  none("no word about machines", /\b(?:AI|LLM|GPT|model|token|prompt|algorithm)\b/, /Millbrook AI/);
  none("every amount is whole dollars, but an hour's", /\$[\d,]*\.\d/, /hour/, "amount");
  const cards = pages.flatMap((p) => [...p.moves, ...(p.more?.moves ?? [])]);
  const buttons = new Set(cards.flatMap((m) => m.buttons.map((x) => x.label)).concat(pages.flatMap((p) => p.clients.flatMap((c) => c.next?.label ?? []))));
  check(`${buttons.size} buttons, each in 2 to 4 words`, [...buttons].every((x) => ((n) => n >= 2 && n <= 4)(x.split(" ").length)), [...buttons]);
  const under = [...pages.map((p) => p.head.line), ...cards.map((m) => m.line)].filter((x): x is string => !!x);
  check("the one line under a headline is 12 words at most", under.every((x) => x.split(" ").length <= 12), under.find((x) => x.split(" ").length > 12));
  const titles = [...pages.flatMap((p) => [p.head.title, p.head.line]), ...cards.flatMap((m) => [m.title, m.line])].filter((x): x is string => !!x);
  check("every headline, and the line under it, is a sentence", titles.every((x) => /^[A-Z$0-9].*[.?]$/.test(x)), titles.find((x) => !/^[A-Z$0-9].*[.?]$/.test(x)));
  const twice = pages.flatMap((p) => ((l) => l.filter((x, i) => l.indexOf(x) !== i))([p.head.title, p.head.line, ...p.moves.flatMap((m) => [m.title, m.line])].filter(Boolean)));
  check("never the same sentence twice on one page", !twice.length, twice);
  const [soon, open_] = [(l: MoneyPage["moves"]) => l.every((m, i) => !i || l[i - 1].day <= m.day), (m: MoneyPage["moves"][number]) => m.kind === "opt-out" || m.kind === "opt-outs"];
  const off = pages.filter((p) => p.moves.length > 3 || !soon(p.moves) || !soon(p.more?.moves ?? []) || (p.more?.count ?? 0) !== (p.more?.moves.length ?? 0) || (p.moves.length < 3 && p.more?.moves.some((m) => !open_(m))));
  check("at most three cards, by their day, and the rest are counted", !off.length, off.slice(0, 1).map((p) => [p.moves.map((m) => [m.id, m.day]), p.more]));
  // What ends is never made to wait by clients who pay from month to month.
  const wait = pages.filter((p) => p.moves.filter(open_).length > 1 || (p.moves.some(open_) && p.more?.moves.some((m) => !open_(m)) && p.moves.filter((m) => !open_(m)).length < 2));
  check("...clients who pay from month to month take one of the three places at most", !wait.length && pages.some((p) => p.moves.some(open_) && p.more?.moves.some(open_)), wait.slice(0, 1).map((p) => [p.moves.map((m) => [m.id, m.day]), p.more]));
}

/* ---------- 10. private ---------- */
part("10. What stays private");
{
  const SECRET = ["Zebulon Quarrymade Dental", "zebulonquarrymade", "1333700", "13,337", "13337", "13.3K", "sapphire share"];
  await reset();
  // On a deal that has a price of its own: what is agreed in Money stays in Money.
  await ok({ op: "wonTerms", deal: "mo_lark", signed: true, term: { amount: "$13,337", start: "2027-02", months: 6 } });
  await ok({ op: "addClient", name: SECRET[0], site: `${SECRET[1]}.example`, term: { amount: "$13,337", share: SECRET[4], notice: 30 } });
  await tap({ op: "addClient", name: SECRET[0], term: { amount: "a lot" } });
  const s = await T.loadState();
  const seed = await T.loadSeed();
  check("it is in the member's own page and record", JSON.stringify(s.money).includes("1333700") && client(await page(), "Larkfield Energy").pays === "$13,337 a month" && JSON.stringify(await page()).includes("13,337") && JSON.stringify(await page()).includes(SECRET[0]));
  const AP = await import("../lib/adminPortal");
  const AM = await import("../lib/adminMembers");
  const F = await import("../lib/fractionals");
  const PE = await import("../lib/peers");
  const X = await import("../lib/mcp/tools");
  const ctx = (who: Who) => ({ member: { id: ID[who], token: TOK[who], name: WHO[who] }, base: "https://post.example.com" }) as never;
  const PLACES: [string, () => Promise<unknown> | unknown][] = [
    ["another member's Money", () => page("DANA")],
    ["another member's table, Peers and the directory", async () => [await T.buildView(TOK.DANA, { fresh: true }), await PE.peersView(TOK.DANA), await F.fractionalsView(TOK.DANA)]],
    ["the admin's table, as an admin and as members see it", async () => [await T.buildView(TOK.ADMIN, { fresh: true }), await T.buildView(TOK.ADMIN, { fresh: true, asMember: true })]],
    ["the admin's own Money", () => page("ADMIN")],
    ["Admin: the report, the list of members and this member's page", () => [AP.portalReport(seed, s), AP.memberDetail(seed, s, ID.VERA), AM.membersListOf(seed.members, s)]],
    ["the deal itself, with everything written on it", async () => entry("mo_lark")],
    ["the download", async () => T.exportState()],
    ["the connector, for this member too", async () => [await X.myPipeline(ctx("VERA")), await X.myAccount(ctx("VERA")), await X.todaysMoves(ctx("VERA")), await X.myNetwork(ctx("VERA")), await X.myVoice(ctx("VERA"))]],
    ["their pipeline and follow-ups", async () => [await PA.pipelineViewFor(TOK.VERA), await PA.dueFollowUpsFor(ID.VERA)]],
  ];
  // Its name and website are on Merlin as a company nobody is named for: only where every company is listed, and with no more than that.
  const LISTS = new Set(["another member's table, Peers and the directory", "the admin's table, as an admin and as members see it", "the download"]);
  for (const [name, read] of PLACES) {
    const said = JSON.stringify(await read());
    const kept = LISTS.has(name) ? SECRET.slice(2) : SECRET;
    check(`not in ${name}`, said.length > 20 && !kept.some((w) => said.includes(w)), [said.length, kept.filter((w) => said.includes(w))]);
  }
  for (const who of ["DANA", "ADMIN"] as const) {
    const v = (await T.buildView(TOK[who], { fresh: true })) as unknown as { companies: { name: string }[]; feed?: unknown };
    const own = v.companies.filter((c) => c.name === SECRET[0]);
    check(`${who === "DANA" ? "another member" : "an admin"} sees a company, and nothing about who named it`, own.length === 1 && !JSON.stringify(own).includes(ID.VERA) && !JSON.stringify(own).includes(WHO.VERA) && !JSON.stringify(own).includes(T.UNNAMED_MEMBER) && !JSON.stringify({ ...v, companies: null }).includes(SECRET[0]), own);
  }
  /* Admin's dollars come from what members typed on deals, never from Money, and never say what one person is paid. */
  const H = await import("../lib/health");
  eq("Admin's sum of won deals has the deal's own price, not the one agreed in Money", P.outcomeStats({ pipeline: { [ID.VERA]: s.pipeline![ID.VERA] } }, clock).monthlyValue, 12000);
  const wins = (n: number) => H.outcomeRows(P.outcomeStats({ pipeline: Object.fromEntries(Array.from({ length: n }, (_, i) => [`m${i}`, { entries: [deal(`w${i}`, CO.lark[0], "won", { won: { pricing: "monthly", rate: 4321, hours: null, start: "2027-02", months: 6, merlin: i % 2 === 0, at: iso() } })], intros: [] }])) }, clock));
  const sums = (n: number) => wins(n).filter((r) => r.unit === "$").map((r) => [r.label, r.n]);
  eq("...it shows from five members on, to the nearest $1,000; how many were won always shows", [sums(1), sums(4), sums(5), sums(9), wins(1).find((r) => r.label === "Won")?.n], [[], [], [["Won, a month", 22000]], [["Won, a month", 39000], ["Won through Merlin, a month", 22000]], 1]);
  delete process.env.RN_MONEY;
  eq("...and the same with Money off", [sums(1), sums(4), sums(5)], [[], [], [["Won, a month", 22000]]]);
  process.env.RN_MONEY = "owner";
  eq("...and with Money for the owner alone", [sums(1), sums(4), sums(5)], [[], [], [["Won, a month", 22000]]]);
  process.env.RN_MONEY = "1";

  check("the download names no Money at all", !("money" in ((await T.exportState()) as object)));
  check("nothing about it is in the server's log, in this whole run", !logged.some((l) => SECRET.some((w) => l.includes(w)) || /Coppervale|Norwood|8,500/.test(l)), logged.find((l) => /Coppervale|Norwood|8,500/.test(l)));
  // Nobody else reads it: the record is named in a few places of the whole app (lib/companyFix.ts: only whether another member typed the same company; lib/policy/yeses.ts: only whether they said yes to reading SOWs; lib/moneyBuild.ts: only the drafts the member's own Claude or ChatGPT sent, scripts/test-money-build.mts).
  const files = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const readers = [...files("lib"), ...files("app")].filter((f) => /\b(?:s|d|st|state|draft|served|now|cur|next)\??\.money\b(?!\s*:)/.test(readFileSync(path.join(ROOT, f), "utf8").replace(/^\s*(?:\*|\/\/).*$/gm, "")));
  check("only Money itself and the account's own list of records read it", readers.length > 1 && readers.every((f) => /^lib\/(?:moneyStore|companyFix|dealCompany|moneyBuild|moneyWins|table|policy\/yeses)\.ts$|^lib\/moneySow\//.test(f)), readers);
  const other = [await tap({ op: "removeClient", client: ids.Coppervale }, "DANA"), await tap({ op: "wonTerms", deal: "mo_lark", signed: true }, "DANA"), await tap({ op: "undo", id: (await book())!.taps!.at(-1)!.id }, "DANA")];
  check("another member can't touch it, and learns nothing by trying", other.every((r) => !r.ok) && !JSON.stringify(other).includes("Coppervale") && !(await book("DANA")) && (await book())!.clients.length === 5, other.map((r) => r.say));

  /* What was removed is gone the same day, whether the member comes back or not. */
  {
    const gone = ["Quenbury Vanemade Foods", "quenburyvanemade", "987600"];
    const said = async () => { const st = await T.loadState(); const x = JSON.stringify({ ...st, companies: null, values: null }); return [...gone.filter((w) => x.includes(w)), ...((await entry("mo_lark"))!.markUndo ? ["the deal's Undo"] : [])]; };
    const q = await ok({ op: "addClient", name: gone[0], site: `${gone[1]}.example`, term: { amount: "$9,876" } });
    await ok({ op: "removeClient", client: q.id! });
    await I.mutate((d) => void (d.money![ID.VERA].drafts = [{ id: "drq", at: iso(clock - 15 * DAY), from: "sow", file: "Vanemade.pdf", name: gone[0], key: "fq", term: { kind: "retainer", cents: 987600 }, rows: [], asks: [] } as never]));
    await PA.performPipeline(TOK.VERA, { type: "pipeline.won", id: "mo_lark", pricing: "monthly", rate: 12500, start: "2027-02", months: 6 } as never);
    await S.moneyTick(clock);
    const first = (await said()).length;
    later(11 * MIN);
    // Looked at once an hour at most.
    const soon = [await S.moneyTick(clock), (await said()).length];
    later(DAY);
    // Money and the new Pipeline are switched off meanwhile.
    delete process.env.RN_MONEY;
    delete process.env.RN_PIPE2;
    const [n, left] = [(await S.moneyTick(clock)) > 0, await said()];
    process.env.RN_PIPE2 = "1";
    process.env.RN_MONEY = "1";
    eq("a client taken off, a draft past its days and a deal's old price: on file for Undo, and gone by the clock's next look a day later, Money off, nobody back", [first, soon, n, left], [4, [0, 4], true, []]);
    // The company itself is on Merlin by then, as one added on its own page is: what was the member's is what goes.

    check("...nothing that counts went with them", client(await page(), "Larkfield Energy").pays === "$12,500 a month" && JSON.stringify(await page()).includes(SECRET[0]) && (await S.moneyTick(clock)) === 0, client(await page(), "Larkfield Energy").pays);
    check("...and the clock does look (lib/jobs.ts)", /part\("money", async \(\) => \(await import\("\.\/moneyStore"\)\)\.moneyTick\(nowMs\)\)/.test(readFileSync(path.join(ROOT, "lib/jobs.ts"), "utf8")));
    clock -= DAY + 11 * MIN;
  }

  const A = await import("../lib/account");
  await ok({ op: "addClient", name: "Danamade Foods", term: { amount: 100 } }, "DANA");
  await A.closeAccount(TOK.VERA, { origin: "https://post.example.com" });
  check("an account closed: signed out of Money at once", (await S.moneyFor(TOK.VERA)) === null && (await S.moneyTap(TOK.VERA, { op: "clearGoal" })) === null && (await GET(ask(""))).status === 401);
  clock += 31 * DAY;
  await A.purgeDue(clock);
  const left = await T.loadState();
  check("...and 30 days later the record is gone, and another member's is untouched", !left.money?.[ID.VERA] && !SECRET.some((w) => JSON.stringify({ ...left, companies: null, values: null }).includes(w)) && left.companies.filter((c) => c.name === SECRET[0]).every((c) => c.by === T.UNNAMED_MEMBER) && left.money?.[ID.DANA]?.clients.length === 1, Object.keys(left.money ?? {}));
  clock = RealDate.parse(`${TODAY}T17:00:00Z`);
}

/* ---------- 10. what the public pages say about it ---------- */

{
  const React = await import("react");
  const { renderToString } = await import("react-dom/server");
  (globalThis as { React?: unknown }).React = React;
  const { PrivacyView } = await import("../app/privacy/Privacy");
  const { DataFlows } = await import("../app/data/DataFlows");
  const pages = () => [React.createElement(PrivacyView, { support: null }), React.createElement(PrivacyView, { support: null, next: false }), React.createElement(DataFlows, {})].map((x) => renderToString(x).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " "));
  const on = pages();
  const own = process.env.RN_MONEY;
  delete process.env.RN_MONEY;
  const off = pages();
  process.env.RN_MONEY = own;
  check("Money off: 1.7 doesn't say a word about it; today's policy and the data page say the same as with it on, and when it starts", off.every((x) => x.length > 20_000) && !/\bMoney\b/.test(off[1]) && [0, 2].every((i) => off[i] === on[i] && off[i].includes("This starts once Money is on Your pipeline.")));
  check("Money on: each says what is kept, that only the member sees it, and that closing the account deletes it", on.every((x) => /your clients: what each one pays|your clients, what each one pays/.test(x) && /Only you see (it|your clients)/.test(x)) && /all you keep in Money/.test(on[0]) && /closing your account deletes all of it/.test(on[1]) && /Closing your account deletes all of it/.test(on[2]));
  const was = (x: string) => x.slice(x.indexOf("Everything below is version 1.7"));
  check("1.7 as it was published is the same with Money on, and no page has an em dash", was(on[1]).length > 20_000 && was(on[1]) === was(off[1]) && !on.some((x) => x.includes("\u2014")));
}

/* ---------- 11. the route ---------- */
part("11. The route");
{
  const j = async (r: Response) => ({ status: r.status, cache: r.headers.get("cache-control"), body: (await r.json()) as Record<string, unknown> });
  const g = await j(await GET(ask("?today=2027-01-05", { who: "DANA" })));
  check("GET is the page, for the day on the member's screen, and nobody keeps a copy", g.status === 200 && g.body.today === "2027-01-05" && g.cache === "no-store" && Array.isArray(g.body.months), [g.status, g.cache, g.body.today]);
  const p = await j(await POST(ask("", { who: "DANA", body: { op: "setGoal", amount: "$5,000", key: "route-key-01", today: "2027-01-05" } })));
  check("POST is one tap", p.status === 200 && p.body.ok === true && p.body.say === "Your goal is $5,000 a month." && (p.body.page as MoneyPage).today === "2027-01-05" && typeof p.body.undo === "string", p.body.say);
  const r = await j(await POST(ask("", { who: "DANA", body: { op: "setGoal", amount: "?" } })));
  check("refused in words is an answer, not an error", r.status === 200 && r.body.ok === false && r.body.say === "Type your goal for a month, like $20,000." && !!r.body.page);
  const says = [await j(await GET(ask("", { who: null }))), await j(await POST(ask("", { who: null, body: { op: "clearGoal" } }))), await j(await POST(ask("", { who: "DANA", raw: "{nope" }))), await j(await POST(ask("", { who: "DANA", raw: "[1]" }))), await j(await POST(ask("", { who: "DANA", raw: JSON.stringify({ op: "addClient", name: "x".repeat(300_000) }) })))];
  check("signed out, not JSON, too much: a code and a plain sentence", text(says.map((x) => x.status)) === "[401,401,400,400,413]" && says.every((x) => /^[A-Z].*\.$/.test(String(x.body.error))), says.map((x) => [x.status, x.body.error]));
  // "See what members see": an admin's own Money shows, and nothing changes from it.
  const look = (who: Who, body?: unknown) => new NextRequest("https://post.example.com/api/money", { method: body ? "POST" : "GET", headers: { cookie: `rn_table=${TOK[who]}; rn_as_member=1`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const as = [await j(await GET(look("ADMIN"))), await j(await POST(look("ADMIN", { op: "setGoal", amount: "$9,000" }))), await j(await POST(look("DANA", { op: "setGoal", amount: "$6,000" })))];
  check("an admin who looks as a member: their own page, and a tap is refused in words; for a member the cookie means nothing", as[0].status === 200 && Array.isArray(as[0].body.months) && as[1].status === 403 && as[1].body.error === T.AS_MEMBER_SAY && !(await book("ADMIN"))?.goal && as[2].status === 200 && as[2].body.ok === true, as.map((x) => [x.status, x.body.error ?? x.body.say]));
  let end = { status: 0, cache: null as string | null, body: {} as Record<string, unknown> };
  for (let i = 0; i < 260 && end.status !== 429; i++) end = await j(await POST(ask("", { who: "ADMIN", body: { op: "clearGoal" } })));
  check("hundreds of taps in a minute: asked to wait, in words", end.status === 429 && /^[A-Z].*\.$/.test(String(end.body.error)), end);
}

/* ---------- 12. speed ---------- */
part("12. 40 clients and 500 deals");
{
  const STAGES: Stage[] = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost"];
  const deals = Array.from({ length: 500 }, (_, i) => {
    const stage = STAGES[i % STAGES.length];
    // The first forty wins are what the clients came from; of the others nobody knows yet when work started.
    return deal(`dm${i}`, many(i)[0], stage, { ...(i % 3 ? { value: { amount: 3000 + i, per: "month" } } : {}), ...(stage !== "won" ? { start: monthName(nth("2026-12") + (i % 9)) } : {}), months: 3 + (i % 10), ...(stage === "won" ? { won: { pricing: "monthly", rate: 4000, hours: null, start: i < 7 * 40 ? "2026-11" : null, months: null, merlin: true, at: iso(clock - 30 * DAY) } } : {}) });
  });
  const list: BookClient[] = Array.from({ length: 40 }, (_, i) => ({ id: `cm${i}`, name: many(i * 7 + 5)[1], companyId: many(i * 7 + 5)[0], dealId: `dm${i * 7 + 5}`, from: "won", at: iso(), terms: [{ id: `tm${i}`, deal: `dm${i * 7 + 5}`, kind: "retainer", cents: 100000 * (i + 2), start: "2026-05-15", ...(i % 2 ? { until: "2027-04-14" } : {}), ...(i % 4 === 1 ? { then: "renews" } : {}), notice: 30 }] }) as BookClient);
  await put({ clients: list, goal: [{ from: "2027-01", cents: 5_000_000 }] }, deals, "MANY");
  await page("MANY");
  // The work itself, not the wait for a busy machine.
  const time = async (n: number, run: (i: number) => Promise<unknown>) => {
    const t = process.cpuUsage();
    for (let i = 0; i < n; i++) await run(i);
    const { user, system } = process.cpuUsage(t);
    return (user + system) / 1000 / n;
  };
  /** A fixed piece of plain work, none of Merlin's code in it: text, numbers, a map and a sort. */
  const fixed = async () => {
    const m = new Map<string, number>();
    for (let i = 0; i < 9000; i++) {
      const key = `${2000 + (i % 40)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`;
      m.set(key, (m.get(key) ?? 0) + Number(key.slice(5, 7)));
    }
    return JSON.stringify([...m].sort((a, b) => a[0].localeCompare(b[0]))).length;
  };
  /** How many such pieces it takes, the lowest of five rounds: a slow or busy machine is slow at both. */
  const pieces = async (n: number, run: (i: number) => Promise<unknown>) => {
    let [least, ms] = [Infinity, Infinity];
    for (let r = 0; r < 5; r++) {
      const a = await time(12, fixed);
      const it = await time(n, (i) => run(r * n + i));
      const b = await time(12, fixed);
      [least, ms] = [Math.min(least, (2 * it) / (a + b)), Math.min(ms, it)];
    }
    return { least, ms };
  };
  await time(30, fixed);
  const read = await pieces(12, () => page("MANY"));
  const sent = await pieces(6, async () => (await GET(ask("", { who: "MANY" }))).text());
  const save = await pieces(8, (i) => ok({ op: "setTerm", client: `cm${i}`, set: { amount: 5000 + i } }, "MANY"));
  const p = await page("MANY");
  const words_ = (x: { least: number; ms: number }) => `${x.ms.toFixed(1)} ms (${x.least.toFixed(1)})`;
  say(`      read ${words_(read)}, the whole answer ${words_(sent)} of ${Math.round(JSON.stringify(p).length / 1024)} KB, a save ${words_(save)}; in brackets how many pieces of a fixed work of 3 to 5 ms`);
  check("a page takes milliseconds", read.least < 14, read);
  check("a save takes milliseconds too", save.least < 14, save);
  check("every proposal and every client is on it", p.clients.length === 40 && p.proposals.count + (p.uncounted?.deals.length ?? 0) === deals.filter((d) => d.stage === "proposal").length && p.moves.length === 3 && p.needPay.length === 31, [p.clients.length, p.proposals.count, p.uncounted?.deals.length, p.moves.length, p.needPay.length]);
  check("no list is rebuilt from cold inside a request", !logged.some((l) => l.includes("COLD PASS")), logged.find((l) => l.includes("COLD PASS")));
}

await new Promise((r) => setTimeout(r, 50));
rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
say(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
