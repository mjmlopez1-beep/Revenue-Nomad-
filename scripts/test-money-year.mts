/**
 * Eight made-up fractionals over 14 months, day by day on a moving clock, against the real record (lib/moneyStore.ts, lib/pipelineActions.ts):
 * clients who leave early or were forgotten, renewals, new prices, pay by the hour, the quarter and the year, pauses, and proposals that slip.
 * No total of a month moves on a day nobody tapped, unless that day explains it: pay turns Committed, or on the 1st a proposal's month has
 * passed. What each month came to was worked out by hand from the taps. No server, no browser. Made-up names only.
 *
 *   npx tsx scripts/test-money-year.mts      exits 1 on any failure
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import type { MoneyAnswer, MoneyBook, MoneyOp, MoneyPage, ClientView } from "../lib/moneyTypes";
import type { PipelineEntry, Stage } from "../lib/pipeline";

const say = console.log.bind(console);
const logged: string[] = [];
for (const k of ["log", "info", "warn", "error"] as const) console[k] = (...a: unknown[]) => void logged.push(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : String(x))).join(" "));
const serverLog = logged;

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
const iso = (ms = clock) => new RealDate(ms).toISOString();
const setDay = (d: string) => void (clock = RealDate.parse(`${d}T15:00:00Z`));
const tick = (ms = 1000) => void (clock += ms);
const plus = (d: string, n: number) => new RealDate(RealDate.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

const WHO = { CMO: "Vera Moneymade", CFO: "Marcus Moneymade", CRO: "Renee Moneymade", OPS: "Dana Moneymade", TWICE: "Avery Moneymade", FORGET: "Jordan Moneymade", SLIP: "Robin Moneymade", PAUSE: "Ada Moneymade" } as const;
type Who = keyof typeof WHO;
const all = Object.keys(WHO) as Who[];
const TOK = Object.fromEntries(all.map((k) => [k, `tok-year-${k.toLowerCase()}-0001`])) as Record<Who, string>;
const ID = Object.fromEntries(all.map((k) => [k, `mem_year_${k.toLowerCase()}`])) as Record<Who, string>;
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
} as const;
type Co = keyof typeof CO;
const site = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;
const dir = mkdtempSync(path.join(tmpdir(), "rn-year-"));
const worldDir = dir;
{
  const co = ([id, name]: readonly [string, string]) => ({ id, fields: { name, website: site(name), industry: "SaaS", employees: "51-200", hq: "Denver, CO" } });
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(clock - 100 * DAY),
      members: all.map((k) => ({ id: ID[k], name: WHO[k], email: `year-${k.toLowerCase()}@example.com`, title: "Fractional CRO", token: TOK[k] })),
      companies: Object.values(CO).map(co),
      engagements: [],
      contacts: [],
    }),
  );
  const pro = { proUntil: "2030-01-01T00:00:00.000Z", paidSince: iso(clock - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(clock - 90 * DAY), trialEndsAt: iso(clock - 76 * DAY) };
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {},
      seen: Object.fromEntries(all.map((k) => [ID[k], iso(clock - DAY)])),
      profiles: Object.fromEntries(all.map((k) => [ID[k], { function: "Sales", title: "Fractional CRO", onboarded: true, fractionals: true, icp: ICP }])),
      zones: Object.fromEntries(all.map((k) => [ID[k], "America/New_York"])),
      billing: { members: Object.fromEntries(all.map((k) => [ID[k], pro])), events: [], payments: [], ended: [] },
    }),
  );
}
Object.assign(process.env, worldEnv(dir), { RN_PIPE2: "1", RN_MONEY: "1" });
for (const k of WORLD_UNSET) if (k !== "RN_PIPE2" && k !== "RN_MONEY") delete process.env[k];
process.env.RN_PIPE2 = "1";
process.env.RN_MONEY = "1";
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const P = await import("../lib/pipeline");
const PA = await import("../lib/pipelineActions");
const S = await import("../lib/moneyStore");
const { setPlanShow } = await import("../lib/soon");
setPlanShow({ soon: ["proposals", "contracts"] as never });
const I = T.tableInternals;

type Op = Record<string, unknown> & { op: MoneyOp["op"] };
type Done = Extract<MoneyAnswer, { ok: true }>;
let taps = 0;
const tap = async (op: Op, who: Who): Promise<MoneyAnswer> => (tick(120_000), (await S.moneyTap(TOK[who], { key: `k${++taps}`, ...op }))!);
const ok = async (op: Op, who: Who): Promise<Done> => {
  const r = await tap(op, who);
  if (!r.ok) throw new Error(`${op.op} was refused: ${r.say} ${JSON.stringify(op)}`);
  return r;
};
const page = async (who: Who): Promise<MoneyPage> => (await S.moneyFor(TOK[who], {}))!;
const book = async (who: Who): Promise<MoneyBook | undefined> => (await T.loadState()).money?.[ID[who]];
const putDeals = (deals: PipelineEntry[], who: Who) => I.mutate((s) => void ((s.pipeline ??= {})[ID[who]] = { entries: JSON.parse(JSON.stringify(deals)), intros: [] }));
const pipe = async (action: Record<string, unknown>, who: Who) => (tick(60_000), await PA.performPipeline(TOK[who], action as never));
const deal = (id: string, k: Co, stage: Stage, o: Record<string, unknown> = {}, on = clock - 9 * DAY): PipelineEntry =>
  ({ id, companyId: CO[k][0], stage, channel: "email", to: { name: "Marcus Bell", role: "CFO", decides: true }, source: "record", dates: { sent: iso(on - 9 * DAY), [stage]: iso(on) }, via: { [stage]: "you" }, due: P.isOpen(stage) && stage !== "reach" ? plus(iso(on).slice(0, 10), 17) : null, follow: 0, lastOut: iso(on), seen: { seats: [] }, notes: [], log: [], createdAt: iso(on - 9 * DAY), updatedAt: iso(on), ...o }) as unknown as PipelineEntry;
const client = (p: MoneyPage, name: string): ClientView | undefined => p.clients.find((c) => c.face.name.startsWith(name));
const cid = async (name: string, who: Who): Promise<string> => {
  const c = (await book(who))?.clients.find((x) => x.name.startsWith(name));
  if (!c) throw new Error(`no client ${name} for ${who}`);
  return c.id;
};
const START = "2027-01-04";
const END = "2028-03-06";
type Ev = { on: string; who: Who; what: string; go: () => Promise<unknown> };
const EV: Ev[] = [];
const at = (who: Who, on: string, what: string, go: () => Promise<unknown>) => void EV.push({ who, on, what, go });

/* 1. CMO: one big client who leaves early */
at("CMO", START, "sets up: Coppervale $18,000, Sept 1 to Aug 31, may leave with 30 days, renews 12 months, 60 days' notice; goal 18k; Birchwell proposal from May", async () => {
  await putDeals([deal("y_cmo_birch", "birch", "proposal", { value: { amount: 10000, per: "month" }, start: "2027-05", months: 6 })], "CMO");
  await ok({ op: "addClient", name: "Coppervale Health", term: { amount: "18,000", start: "2026-09-01", until: "2027-08-31", early: 30, then: "renews", renewMonths: 12, notice: 60 } }, "CMO");
  await ok({ op: "setGoal", amount: "18000" }, "CMO");
});
at("CMO", "2027-03-10", "they tell her they leave: takes the day offered (earliest)", async () => {
  const p = await page("CMO");
  const c = client(p, "Coppervale")!;
  return ok({ op: "leaving", client: c.id, day: c.lastDays[0].day }, "CMO");
});
at("CMO", "2027-03-24", "they agree on April 30 instead", async () => ok({ op: "leaving", client: await cid("Coppervale", "CMO"), day: "2027-04-30" }, "CMO"));
at("CMO", "2027-04-28", "Birchwell signs, as the page offers it", async () => won("CMO", "y_cmo_birch", true));
at("CMO", "2027-06-14", "Coppervale is back for a project: $12,000, June 21 to July 30", async () => ok({ op: "addTerm", client: await cid("Coppervale", "CMO"), set: { kind: "project", amount: "12,000", start: "2027-06-21", until: "2027-07-30", want: "retainer" } }, "CMO"));
at("CMO", "2027-08-09", "Coppervale takes a retainer again: $9,000 from Sept 1, month to month, 30 days", async () => ok({ op: "addTerm", client: await cid("Coppervale", "CMO"), set: { amount: "9000", start: "2027-09-01", until: null, notice: 30 } }, "CMO"));
at("CMO", "2027-10-18", "Birchwell renews for 6 months", async () => ok({ op: "renewed", client: await cid("Birchwell", "CMO"), months: 6 }, "CMO"));

/* 2. CFO: five month to month, one that ends and is renewed */
at("CFO", START, "sets up five month to month clients, and Dunmere to Aug 31 ('Ends')", async () => {
  await ok({ op: "addClient", name: "Norwood Dental", term: { amount: "4000", start: "2026-10-14", until: null, next: "2027-01-14", notice: 30 } }, "CFO");
  await ok({ op: "addClient", name: "Kestrel Bio", term: { amount: "5500", start: "2026-06-01", until: null, notice: 30 } }, "CFO");
  await ok({ op: "addClient", name: "Juniper Field", term: { amount: "3500", start: "2026-08-20", until: null, next: "2027-01-20", notice: 15 } }, "CFO");
  await ok({ op: "addClient", name: "Millbrook AI", term: { amount: "6000", start: "2026-05-07", until: null, next: "2027-01-07", notice: 60 } }, "CFO");
  await ok({ op: "addClient", name: "Harborline Data", term: { amount: "2500", until: null, notice: 0 } }, "CFO");
  await ok({ op: "addClient", name: "Dunmere Freight", term: { amount: "9000", start: "2026-09-01", until: "2027-08-31", then: "ends", early: null } }, "CFO");
  await ok({ op: "setGoal", amount: "30000" }, "CFO");
});
at("CFO", "2027-03-15", "Kestrel pays $6,000 from April", async () => ok({ op: "newPrice", client: await cid("Kestrel", "CFO"), amount: "6000", from: "2027-04" }, "CFO"));
at("CFO", "2027-05-03", "Juniper leaves: last day May 19", async () => ok({ op: "leaving", client: await cid("Juniper", "CFO"), day: "2027-05-19" }, "CFO"));
at("CFO", "2027-06-16", "Dunmere renewed for 12 months at $9,900", async () => ok({ op: "renewed", client: await cid("Dunmere", "CFO"), months: 12, amount: "9900" }, "CFO"));
at("CFO", "2027-09-13", "Millbrook signs 6 months", async () => ok({ op: "renewed", client: await cid("Millbrook", "CFO"), months: 6 }, "CFO"));
at("CFO", "2027-11-08", "Harborline says goodbye: last day Nov 30", async () => ok({ op: "leaving", client: await cid("Harborline", "CFO"), day: "2027-11-30" }, "CFO"));

/* 3. CRO: by quarter plus a share */
at("CRO", START, "sets up: Alderbrook $45,000 a quarter Nov 1 to Dec 31, 2027, renews 12 months, 90 days, 2% share; Harborline $60,000 a year", async () => {
  await ok({ op: "addClient", name: "Alderbrook Labs", term: { amount: "45,000", every: 3, start: "2026-11-01", until: "2027-12-31", then: "renews", renewMonths: 12, notice: 90, share: "2% of new revenue" } }, "CRO");
  await ok({ op: "addClient", name: "Harborline Data", term: { amount: "60000", every: 12, start: "2026-03-15", until: "2027-03-14", then: "renews", renewMonths: 12, notice: 60 } }, "CRO");
  await ok({ op: "setGoal", amount: "20000" }, "CRO");
});
at("CRO", "2027-04-19", "Alderbrook pays $51,000 a quarter from June", async () => ok({ op: "newPrice", client: await cid("Alderbrook", "CRO"), amount: "51000", from: "2027-06" }, "CRO"));
at("CRO", "2027-10-11", "Alderbrook renewed for 12 months", async () => ok({ op: "renewed", client: await cid("Alderbrook", "CRO"), months: 12 }, "CRO"));
at("CRO", "2028-01-10", "Harborline leaves: last day Feb 15", async () => ok({ op: "leaving", client: await cid("Harborline", "CRO"), day: "2028-02-15" }, "CRO"));

/* 4. RevOps: by the hour */
at("OPS", START, "sets up: Juniper $187.50/h 25h (10 at least) month to month, 14 days; Kestrel $150/h 40h locked to June 30, 30 days", async () => {
  await ok({ op: "addClient", name: "Juniper Field", term: { kind: "hourly", amount: "187.50", hours: 25, minHours: 10, until: null, next: "2027-01-10", notice: 14 } }, "OPS");
  await ok({ op: "addClient", name: "Kestrel Bio", term: { kind: "hourly", amount: "150", hours: 40, start: "2026-07-01", until: "2027-06-30", then: "monthly", notice: 30 } }, "OPS");
});
at("OPS", "2027-03-08", "Juniper pays $200 an hour from April", async () => ok({ op: "newPrice", client: await cid("Juniper", "OPS"), amount: "200", from: "2027-04" }, "OPS"));
at("OPS", "2027-05-10", "Juniper goes to 35 hours: fixes the detail", async () => {
  const p = await page("OPS");
  const c = client(p, "Juniper")!;
  const live = c.terms.filter((t) => !t.past);
  return ok({ op: "setTerm", client: c.id, term: live[0].id, set: { hours: 35 } }, "OPS");
});
at("OPS", "2027-08-16", "Kestrel stops: last day Aug 31", async () => ok({ op: "leaving", client: await cid("Kestrel", "OPS"), day: "2027-08-31" }, "OPS"));

/* 5. twice a year */
at("TWICE", START, "January: Kestrel $5,000 to Mar 31 (Ends), Norwood $4,000 month to month, a project at Pinecrest to Feb 26", async () => {
  await ok({ op: "addClient", name: "Kestrel Bio", term: { amount: "5000", start: "2026-10-01", until: "2027-03-31", then: "ends" } }, "TWICE");
  await ok({ op: "addClient", name: "Norwood Dental", term: { amount: "4000", start: "2026-10-14", until: null, next: "2027-01-14", notice: 30 } }, "TWICE");
  await ok({ op: "addClient", name: "Pinecrest Labs", term: { kind: "project", amount: "15000", until: "2027-02-26" } }, "TWICE");
});

/* 6. forgets that a client left */
at("FORGET", START, "sets up: Juniper $6,500 month to month, 30 days; Millbrook $8,000 to Dec 31, then month to month", async () => {
  await ok({ op: "addClient", name: "Juniper Field", term: { amount: "6500", start: "2026-06-01", until: null, notice: 30 } }, "FORGET");
  await ok({ op: "addClient", name: "Millbrook AI", term: { amount: "8000", start: "2027-01-01", until: "2027-12-31", then: "monthly", notice: 30 } }, "FORGET");
  await ok({ op: "setGoal", amount: "14000" }, "FORGET");
});
at("FORGET", "2027-08-02", "says it at last: Juniper's last day was April 30", async () => ok({ op: "leaving", client: await cid("Juniper", "FORGET"), day: "2027-04-30" }, "FORGET"));
at("FORGET", "2027-08-09", "no, it was May 15", async () => ok({ op: "leaving", client: await cid("Juniper", "FORGET"), day: "2027-05-15" }, "FORGET"));
at("FORGET", "2027-10-04", "Juniper is back after all: 'They are staying'", async () => tap({ op: "leaving", client: await cid("Juniper", "FORGET"), day: null }, "FORGET"));

/* 7. proposals that keep slipping */
at("SLIP", START, "Harborline pays $8,500 (to Mar 31, then month to month, 30 days). Three proposals: Larkfield $12,000 Feb 6 months; Alderbrook $9,000 Mar 12 months; Birchwell $20,000 once in March; and Harborline: $3,000 more a month from April", async () => {
  await ok({ op: "addClient", name: "Harborline Data", term: { amount: "8500", start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30 } }, "SLIP");
  await putDeals([
    deal("y_lark", "lark", "proposal", { value: { amount: 12000, per: "month" }, start: "2027-02", months: 6 }),
    deal("y_alder", "alder", "proposal", { value: { amount: 9000, per: "month" }, start: "2027-03", months: 12 }),
    deal("y_birch", "birch", "proposal", { start: "2027-03", once: 20000 }),
    deal("y_harbor", "harbor", "proposal", { value: { amount: 3000, per: "month" }, start: "2027-04" }),
  ], "SLIP");
  await ok({ op: "setGoal", amount: "20000" }, "SLIP");
});
at("SLIP", "2027-05-10", "Larkfield says yes, not signed", async () => won("SLIP", "y_lark", false));
at("SLIP", "2027-07-12", "Larkfield signs", async () => won("SLIP", "y_lark", true));
at("SLIP", "2027-06-07", "Harborline signs the extra work", async () => won("SLIP", "y_harbor", true, { extra: true }));
at("SLIP", "2027-08-09", "keeps Alderbrook in August", async () => pipe({ type: "pipeline.keep", ids: ["y_alder"] }, "SLIP"));
at("SLIP", "2027-09-20", "Birchwell is lost", async () => pipe({ type: "pipeline.lose", id: "y_birch", reason: "budget" }, "SLIP"));

/* 8. on a pause */
at("PAUSE", START, "Harborline $7,000 month to month, 30 days; Dunmere $5,000 to Dec 31, renews 12 months, 60 days", async () => {
  await ok({ op: "addClient", name: "Harborline Data", term: { amount: "7000", start: "2026-06-01", until: null, notice: 30 } }, "PAUSE");
  await ok({ op: "addClient", name: "Dunmere Freight", term: { amount: "5000", start: "2027-01-01", until: "2027-12-31", then: "renews", renewMonths: 12, notice: 60 } }, "PAUSE");
  await ok({ op: "setGoal", amount: "10000" }, "PAUSE");
});
at("PAUSE", "2027-02-15", "Harborline pauses from March to May", async () => ok({ op: "pause", client: await cid("Harborline", "PAUSE"), from: "2027-03", to: "2027-05" }, "PAUSE"));
at("PAUSE", "2027-09-06", "Dunmere pauses from October, no end known", async () => ok({ op: "pause", client: await cid("Dunmere", "PAUSE"), from: "2027-10", to: null }, "PAUSE"));
at("PAUSE", "2028-01-17", "Dunmere: work is back on", async () => ok({ op: "pause", client: await cid("Dunmere", "PAUSE"), from: null }, "PAUSE"));

/** "Did Larkfield Energy sign?", exactly as the screen sends it (app/post/ui3/work/money/Plan.tsx useDeal and Won): the deal's price, its month as the page counts it now, and its length. */
async function won(who: Who, id: string, signed: boolean, more: object = {}) {
  const p = await page(who);
  const d = p.proposals.deals.find((x) => x.id === id) ?? p.leftOut?.deals.find((x) => x.id === id) ?? null;
  const src = p.source.deals.find((x) => x.id === id)!;
  const term = { kind: src.once ? "project" : "retainer", ...(src.cents ? { amount: src.cents / 100 } : {}), ...(src.noStart ? {} : { start: d?.start ?? src.start }), ...(src.months ? { months: src.months } : {}) };
  return ok({ op: "wonTerms", deal: id, signed, term, ...more }, who);
}

/* ---------- the year ---------- */
let passed = 0;
const failures: string[] = [];
const check = (name: string, good: unknown, got?: unknown) => void (good ? passed++ : failures.push(`FAIL  ${name}${got === undefined ? "" : `: ${JSON.stringify(got)?.slice(0, 700)}`}`));
EV.sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
const before = {} as Record<Who, MoneyPage>;
/** What each month came to, as the page said on its last day. */
const came = Object.fromEntries(all.map((w) => [w, [] as number[]])) as Record<Who, number[]>;
const refused: string[] = [];
const jumps: string[] = [];
const odd: string[] = [];
let looked = 0;
for (let d = START; d <= END; d = plus(d, 1)) {
  setDay(d);
  const tapped = new Set<Who>();
  for (const e of EV.filter((x) => x.on === d)) {
    tapped.add(e.who);
    const r = (await e.go().catch((x) => ({ ok: false, say: (x as Error).message }))) as { ok?: boolean; say?: string } | undefined;
    if (r?.ok === false) refused.push(`${e.who} ${d} ${e.what}: ${r.say}`);
  }
  for (const who of all) {
    setDay(d);
    const p = await page(who);
    looked++;
    if (/undefined|NaN|null|Infinity/.test(JSON.stringify([p.head.title, p.head.line ?? "", p.moves.map((m) => [m.label, m.title, m.line ?? ""]), p.clients.map((c) => [c.pays, c.line, c.title])]))) odd.push(`${who} ${d}`);
    const old = before[who];
    if (old && !tapped.has(who)) {
      // On the 1st, a proposal that was to start last month moves on, or out of the totals.
      const passedBy = d.endsWith("-01") && old.source.deals.some((x) => x.start.slice(0, 7) < d.slice(0, 7));
      for (const m of p.months) {
        const o = old.months.find((x) => x.month === m.month);
        if (!o) continue;
        for (const f of ["all", "best", "committed", "once", "onceMaybe"] as const) if (m[f] !== o[f] && !(f === "committed" && m[f] > o[f]) && !(passedBy && (f === "all" || f === "onceMaybe"))) jumps.push(`${who} ${d}: ${m.month} ${f} ${o[f] / 100} to ${m[f] / 100}`);
      }
    }
    before[who] = p;
    if (plus(d, 1).endsWith("-01")) came[who].push(p.months[0].all / 100);
  }
}
check("every tap of the year was taken", !refused.length, refused);
check(`${looked} pages, one a day for each of the eight: no month's total moved without a tap, or a day that explains it`, looked === 8 * 428 && !jumps.length, [looked, jumps.length, jumps.slice(0, 6)]);
check("...and no page said something empty", !odd.length, odd.slice(0, 6));
// January 2027 to February 2028.
const WANT: Record<Who, [number, number][]> = {
  CMO: [[4, 18000], [4, 10000], [6, 19000]],
  CFO: [[3, 30500], [1, 31000], [4, 27500], [3, 28400], [3, 25900]],
  CRO: [[5, 20000], [8, 22000], [1, 17000]],
  OPS: [[3, 10688], [1, 11000], [4, 13000], [6, 7000]],
  TWICE: [[3, 9000], [11, 4000]],
  FORGET: [[7, 14500], [2, 8000], [5, 14500]],
  // Larkfield's six months end December 31. A signed deal then goes on by the month in Best case, as in the approved pictures.
  SLIP: [[1, 8500], [1, 20500], [1, 29500], [1, 17500], [1, 20500], [1, 11500], [1, 23500], [1, 32500], [6, 23500]],
  PAUSE: [[2, 12000], [3, 5000], [4, 12000], [3, 7000], [2, 12000]],
};
for (const who of all) {
  const want = WANT[who].flatMap(([n, x]) => Array(n).fill(x) as number[]);
  check(`${who}: every month came to what was agreed`, JSON.stringify(came[who]) === JSON.stringify(want), { got: came[who], want });
}
check("nobody's Money is in the server's log", !serverLog.some((l) => /Moneymade|Coppervale|18,?000/.test(l)), serverLog.find((l) => /Moneymade|Coppervale/.test(l)));
await new Promise((r) => setTimeout(r, 60));
rmSync(worldDir, { recursive: true, force: true, maxRetries: 3 });
for (const f of failures) say(f);
say(`money-year: ${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
