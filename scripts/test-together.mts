/**
 * What two parts of Merlin say about one thing, on made-up data, in process: each check stands for a seam found on the walk of
 * the joined parts (Your first reply, the new Pipeline, Money).
 *
 *   npx tsx scripts/test-together.mts      exits 1 on any failure
 *
 *   1  a won deal's price: Money, Home, the closed list and the deal's own page say one number, also after it changes in Money
 *   2  with Money off, a won deal reads as it did before
 *   3  what Money keeps reaches the member's own pages and nothing else: no email and no connector reads it
 *   4  the prizes for signing up wait until the first note went out, and only for a member who has the plan
 *   5  "Yes, I sent it" from Your first reply, taken back with the new Pipeline's Undo: the note is asked about again
 *   6  a signed SOW wins the deal that waited for it, whatever stage it was at, in one tap and with one Undo; nothing else does
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ICP, WORLD_UNSET, deal, worldEnv } from "./homeLoopWorld.mts";
import type { MoneyOp } from "../lib/moneyTypes";
import type { PipelineRec, PipelineView } from "../lib/pipeline";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${(typeof detail === "string" ? detail : JSON.stringify(detail))?.slice(0, 1200)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const part = (name: string) => console.log(`\n${name}`);

/* ---------- a made-up world ---------- */

const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
/** The month `n` months from now, and a day in it. */
const month = (n: number) => ((d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 7))(new Date(t0));
const TOK = { VERA: "tok-together-vera-1", ROBIN: "tok-together-robin1", AVERY: "tok-together-avery1" };
const ID = { VERA: "mem_tog_vera", ROBIN: "mem_tog_robin", AVERY: "mem_tog_avery" };
const CO: [string, string][] = [["c_tonorwood", "Norwood Dental"], ["c_tolarkfield", "Larkfield Energy"], ["c_tojuniper", "Juniper Field"], ["c_tomillbrook", "Millbrook AI"], ["c_tokestrel", "Kestrel Bio"]];
const dir = mkdtempSync(path.join(tmpdir(), "rn-together-"));
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(t0 - 100 * DAY),
    members: [["VERA", "Vera Tran"], ["ROBIN", "Robin Togethermade"], ["AVERY", "Avery Togethermade"]].map(([k, name]) => ({ id: ID[k as keyof typeof ID], name, email: `together-${k.toLowerCase()}@example.com`, title: "Fractional VP Sales", token: TOK[k as keyof typeof TOK] })),
    companies: CO.map(([id, name]) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, industry: "SaaS", employees: "51–200", hq: "Denver, CO", businessModel: "B2B" } })),
    engagements: [],
    contacts: [],
  }),
);
const won = (id: string, companyId: string, o: Record<string, unknown> = {}) => ({ ...(deal(id, companyId, "won", t0, { ago: 12, to: { name: "Nia Brandt", role: "CEO" } }) as Record<string, unknown>), ...o });
const pro = { proUntil: iso(t0 + 300 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY) };
const trial = { trialStartedAt: iso(t0 - 3_600_000), trialEndsAt: iso(t0 + 14 * DAY - 3_600_000) };
const prizes = { e: { founding: iso(t0 - 3_000_000), quill: iso(t0 - 2_000_000) }, r: 0 };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {},
    profiles: Object.fromEntries(Object.values(ID).map((id) => [id, { function: "Sales", title: "Fractional VP Sales", onboarded: true, fractionals: true, icp: ICP }])),
    billing: { members: { [ID.VERA]: pro, [ID.ROBIN]: pro, [ID.AVERY]: trial }, events: [], payments: [], ended: [] },
    pipeline: {
      [ID.VERA]: {
        intros: [],
        entries: [
          // Won with a word and nothing else; its pay is typed in Money.
          won("d_norwood", "c_tonorwood", { value: undefined }),
          // Won with its price, start and length.
          won("d_lark", "c_tolarkfield", { won: { pricing: "monthly", rate: 12000, hours: null, start: month(2), months: 6, merlin: false, at: iso(t0 - 12 * DAY) } }),
          // Won, and nothing on file anywhere.
          won("d_mill", "c_tomillbrook", { value: undefined }),
        ],
      },
    },
    money: {
      [ID.VERA]: {
        clients: [{ id: "mc_norwood", name: "Norwood Dental", companyId: "c_tonorwood", dealId: "d_norwood", from: "won", at: iso(t0 - 10 * DAY), terms: [{ id: "mt_norwood", kind: "retainer", cents: 400_000, start: `${month(-2)}-14`, notice: 30 }] }],
      },
    },
    keepsakes: { v: 0, at: iso(t0 - 1_000_000), since: iso(t0 - 80 * DAY), m: { [ID.AVERY]: prizes, [ID.ROBIN]: prizes } },
  }),
);
Object.assign(process.env, worldEnv(dir));
for (const k of [...WORLD_UNSET, "RN_PIPE2", "RN_MONEY", "RN_MONEY_SOW", "RN_FIRST_REPLY", "RN_KEEPSAKES"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const T = await import("../lib/table");
const { pipelineViewFor } = await import("../lib/pipelineActions");
const { homeDay } = await import("../lib/dayList");
const { stageMoney } = await import("../lib/dayTypes");
const today2 = await import("../lib/pipeToday");
const { moneyFor, moneyTap } = await import("../lib/moneyStore");
const { zoneOf } = T;
const { localDay } = await import("../lib/localDay");
const { monthLong } = await import("../lib/dealNext");

const ctx = async () => {
  const s = await T.loadState();
  const z = zoneOf(s, ID.VERA);
  return { today: localDay(Date.now(), z), day: (at: string) => localDay(Date.parse(at), z), money: true } as Parameters<typeof today2.dealCard>[1];
};
const recOf = (v: PipelineView, id: string): PipelineRec => v.entries.find((r) => r.id === id)!;
/** Home, worked out now: a day is kept by the state's version, and here the switches change under it. */
let asked = 0;
const home0 = async () => (await homeDay(TOK.VERA, "UTC", Date.now(), iso(t0 - 30 * DAY - ++asked * 1000)))!;
/** Every place that says what a won deal brings in, for one deal. */
const places = async (id: string) => {
  const v = (await pipelineViewFor(TOK.VERA))!;
  const x = await ctx();
  const r = recOf(v, id);
  const card = today2.dealCard(r, x);
  const day = await home0();
  const home = day.pipeline.find((s) => s.key === "won")!;
  return { title: card.title, taps: card.taps.map((t) => t.t), go: card.taps[0]?.go, closed: today2.closedLine(r, x), price: today2.priceOf(r), home: home.deals.find((d) => d.entry === id)!.value, line: stageMoney(home), pays: r.pays };
};
const tap = async (op: MoneyOp) => {
  const a = await moneyTap(TOK.VERA, { ...op, key: `together-${passed}-${failed}-${op.op}` });
  if (!a?.ok) console.log("  Money said no:", JSON.stringify(a)?.slice(0, 400));
  return a;
};

/* ---------- 1 ---------- */

part("1. A won deal's price is Money's");
process.env.RN_PIPE2 = "1";
process.env.RN_MONEY = "1";
{
  const page = (await moneyFor(TOK.VERA))!;
  const inMoney = (name: string) => page.clients.find((c) => c.face.name === name);
  const n = await places("d_norwood");
  check("Money has the client the deal became", !!inMoney("Norwood Dental"), page.clients.map((c) => c.face.name));
  eq("the deal's page says Money's price and since when", n.title, `$4,000 a month since ${monthLong(month(-2), (await ctx()).today)}.`);
  eq("...and leads to Money, never to a form for terms Money has", [n.taps[0], n.go], ["See in Money", "win"]);
  eq("the closed list says it", n.closed, "Won, $4,000 a month");
  eq("the price on the deal's page is the same", n.price, "$4,000");
  eq("Home counts it", n.home, 4000);
  check("the client it leads to is Money's own", n.pays?.client === inMoney("Norwood Dental")?.id, { pays: n.pays, id: inMoney("Norwood Dental")?.id });

  const l = await places("d_lark");
  eq("a deal won with its price and start says when it begins", l.title, `$12,000 a month from ${monthLong(month(2), (await ctx()).today)}.`);
  eq("...the same in the closed list", l.closed, "Won, $12,000 a month");
  check("...and its client is in Money", !!inMoney("Larkfield Energy") && l.pays?.client === inMoney("Larkfield Energy")!.id, { pays: l.pays });

  const m = await places("d_mill");
  eq("a deal with no pay anywhere still asks for it", [m.title, m.taps[0]], ["Add the terms and your seat.", "Add the terms"]);
  eq("Home says what is missing", m.line, "$16K a month, 1 without terms");

  check("a new price in Money", (await tap({ op: "newPrice", client: "mc_norwood", amount: "5000", from: month(0) }))?.ok);
  const up = await places("d_norwood");
  eq("...is the price everywhere at once", [up.price, up.closed, up.home], ["$5,000", "Won, $5,000 a month", 5000]);

  check("they left yesterday", (await tap({ op: "leaving", client: "mc_norwood", day: iso(t0 - 2 * DAY).slice(0, 10) }))?.ok);
  const off = await places("d_norwood");
  eq("...the deal says when it ended, and Home counts nothing for it", [/^Ended /.test(off.title), /^Won, ended /.test(off.closed), off.home], [true, true, 0]);
  check("they are staying after all", (await tap({ op: "leaving", client: "mc_norwood", day: null }))?.ok);
  eq("...and the price is back", (await places("d_norwood")).home, 5000);
}

/* ---------- 2 ---------- */

part("2. With Money off, a won deal reads as before");
delete process.env.RN_MONEY;
{
  const v = (await pipelineViewFor(TOK.VERA))!;
  check("nothing of Money is in the member's Pipeline", v.entries.every((r) => !("pays" in r)) && !("money" in v));
  const x = await ctx();
  eq("a deal without terms asks for them", [today2.dealCard(recOf(v, "d_norwood"), x).title, today2.dealCard(recOf(v, "d_norwood"), x).taps[0].t], ["Add the terms and your seat.", "Add the terms"]);
  eq("a deal with terms says them", [today2.dealCard(recOf(v, "d_lark"), x).title, today2.closedLine(recOf(v, "d_lark"), x)], [`$12,000 a month from ${monthLong(month(2), x.today)}, for 6 months.`, "Won, $12,000 a month"]);
  delete process.env.RN_PIPE2;
  eq("...and Home, the new Pipeline off too", stageMoney((await home0()).pipeline.find((s) => s.key === "won")!), "$12K a month, 2 without terms");
}

/* ---------- 3 ---------- */

part("3. Money stays on the member's own pages");
{
  const files = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const reads = [...files("lib"), ...files("app")].filter((f) => /\br\??\.pays\b|\bpays\.(?:says|monthly|client|over)\b/.test(readFileSync(path.join(ROOT, f), "utf8")) && !/^(?:lib\/money|app\/post\/ui3\/work\/money\/)/.test(f));
  eq("only the Pipeline's own pages and Home read it", reads.sort(), ["app/post/ui3/work/pipeline/new/Pipe2.tsx", "lib/dayList.ts", "lib/pipeToday.ts"]);
  const mail = [...files("lib/cadence"), ...files("lib/mcp"), "lib/digest.ts", "lib/inbox.ts"].filter((f) => /\b(?:stageMoney|wonWords|closedLine|dealCard)\(/.test(readFileSync(path.join(ROOT, f), "utf8")));
  eq("no email and no connector says one of the lines it is in", mail, []);
}

/* ---------- 4 ---------- */

part("4. The prizes wait for the first note");
process.env.RN_KEEPSAKES = "1";
{
  const fresh = async (k: keyof typeof TOK) => ((await T.buildView(TOK[k])).me as unknown as { keepsakes?: { fresh: { k: string }[]; items: unknown[] } }).keepsakes;
  eq("with Your first reply off, they pop at the first visit, as before", (await fresh("AVERY"))?.fresh.map((x) => x.k), ["founding", "quill"]);
  process.env.RN_FIRST_REPLY = "1";
  const wait = await fresh("AVERY");
  eq("on, a new member's plan comes first", [wait?.fresh.length, (wait?.items.length ?? 0) > 0], [0, true]);
  eq("a member who has no plan sees theirs at once", (await fresh("ROBIN"))?.fresh.map((x) => x.k), ["founding", "quill"]);
  await T.tableInternals.mutate((s) => {
    (s.pipeline ??= {})[ID.AVERY] = { intros: [], entries: [deal("d_kestrel", "c_tokestrel", "sent", t0, { ago: 0, to: { name: "Priya Raman", role: "COO" } }) as never] };
  });
  eq("the first note went out: the prizes come", (await fresh("AVERY"))?.fresh.map((x) => x.k), ["founding", "quill"]);
}

/* ---------- 5 ---------- */

part("5. A note sent, and taken back on the new Pipeline");
process.env.RN_PIPE2 = "1";
{
  const { performPipeline } = await import("../lib/pipelineActions");
  const act = (a: Record<string, unknown>) => performPipeline(TOK.AVERY, a as never) as Promise<{ message?: string; pipeline?: PipelineView; refused?: boolean }>;
  const log = async () => (await T.loadState()).pipeline![ID.AVERY];
  // A trial's company is opened first.
  await T.perform(TOK.AVERY, { type: "unlock", entity: "company", id: T.tableInternals.pubId("c_tojuniper"), field: "identity" } as never, "https://post.example.com");
  const id = T.tableInternals.pubId("c_tojuniper");
  const open = (o: Record<string, unknown> = {}) => act({ type: "pipeline.opened", companyId: id, to: { name: "Priya Raman", role: "COO" }, channel: "email", ...o });
  const kept = async () => ((await log()).opened ?? []).map((o) => [o.to.name ?? null, !!o.intro, !!o.follow]);
  const back = (v: PipelineView | undefined, company: string) => ((e) => act({ type: "pipeline.unsent", ids: [e!.id], at: e!.undoAt }))(v?.entries.find((e) => e.company === company));
  for (const [what, o, sent] of [
    ["a first note", {}, { to: { name: "Priya Raman", role: "COO" }, channel: "email" }],
    ["an ask for an introduction", { intro: true, channel: "intro" }, { to: { name: "Priya Raman", role: "COO" }, channel: "intro", intro: true }],
  ] as const) {
    await open(o);
    eq(`${what}: opened, it is kept to ask about`, await kept(), [["Priya Raman", "intro" in o, false]]);
    const yes = await act({ type: "pipeline.sent", companyId: id, from: "network", mark: true, ...sent });
    check(`${what}: sent, nothing is left to ask`, !yes.refused && !(await kept()).length, [yes.message, await kept()]);
    const u = await back(yes.pipeline, id);
    eq(`${what}: taken back, it is asked about again, by name, and the deal is out`, [u.refused ?? false, await kept(), (await log()).entries.filter((e) => e.companyId === "c_tojuniper").length], [false, [["Priya Raman", "intro" in o, false]], 0]);
  }
  // A follow-up on a deal that is there.
  await act({ type: "pipeline.sent", companyId: id, from: "network", mark: true, to: { name: "Priya Raman", role: "COO" }, channel: "email" });
  await T.tableInternals.mutate((s) => void ((e) => ((e.lastOut = iso(t0 - 4 * DAY)), delete e.markUndo))(s.pipeline![ID.AVERY].entries.find((x) => x.companyId === "c_tojuniper")!) as never);
  const e = (await log()).entries.find((x) => x.companyId === "c_tojuniper")!;
  await open({ follow: e.id });
  eq("a follow-up: opened, it is kept to ask about", await kept(), [["Priya Raman", false, true]]);
  const yes = await act({ type: "pipeline.followed", id: e.id });
  eq("...sent, it is counted and nothing is left to ask", [await kept(), (await log()).entries.find((x) => x.id === e.id)!.follow], [[], e.follow + 1]);
  await back(yes.pipeline, id);
  eq("...taken back, it is asked about again and the count is as it was", [await kept(), (await log()).entries.find((x) => x.id === e.id)!.follow], [[["Priya Raman", false, true]], e.follow]);
  // The switch turned off between the tap and its Undo.
  const again = await act({ type: "pipeline.followed", id: e.id });
  delete process.env.RN_PIPE2;
  const off = await act({ type: "pipeline.unsent", id: e.id });
  eq("the new Pipeline switched off meanwhile: Undo still takes it back, and asks again", [again.refused ?? false, off.refused ?? false, await kept(), (await log()).entries.find((x) => x.id === e.id)!.follow], [false, false, [["Priya Raman", false, true]], e.follow]);
}

/* ---------- 6 ---------- */

part("6. A signed SOW wins the deal that waited for it");
process.env.RN_PIPE2 = "1";
process.env.RN_MONEY = "1";
{
  const { performPipeline } = await import("../lib/pipelineActions");
  type Term = Record<string, unknown>;
  const START = `${month(2)}-01`;
  const TERM = { kind: "retainer", cents: 1_200_000, start: START, until: new Date(Date.parse(`${month(8)}-01T00:00:00Z`) - DAY).toISOString().slice(0, 10), then: "ends" };
  /** Vera's Pipeline with this deal at Larkfield (none: null), and their SOW, read and waiting to be saved. */
  const start = (stage: string | null, term: Term = {}, more: Record<string, unknown> = {}, clients: unknown[] = []) =>
    T.tableInternals.mutate((s) => {
      const e = stage && { ...(deal("d_lk", "c_tolarkfield", stage, t0, { ago: 6, to: { name: "Marcus Bell", role: "CRO" }, ...(stage === "proposal" ? { value: 12000 } : {}) }) as Record<string, unknown>), ...(stage === "proposal" ? { start: month(2), months: 6 } : {}), ...more };
      (s.pipeline ??= {})[ID.VERA] = { intros: [], entries: (e ? [e] : []) as never };
      (s.money ??= {})[ID.VERA] = { clients: clients as never, drafts: [{ id: "dr_lk", at: iso(t0), from: "sow", file: "Larkfield SOW.pdf", name: "Larkfield Energy", companyId: "c_tolarkfield", key: "f_lk", term: { ...TERM, ...term } as never, rows: [], asks: [] }] };
    });
  let n = 0;
  const go = async (op: MoneyOp) => (await moneyTap(TOK.VERA, { ...op, key: `together-six-${++n}` }))!;
  const at = async () => (await T.loadState()).pipeline![ID.VERA].entries.map((e) => e.stage);
  const entry = async () => (await T.loadState()).pipeline![ID.VERA].entries[0];
  const filed = async () => ((await T.loadState()).money?.[ID.VERA]?.clients ?? []).map((c) => c.terms.map((t) => [t.cents, !!t.unsigned, t.deal ?? null]));
  const seen = async () => ((p) => ({ clients: p.clients.filter((c) => c.face.name === "Larkfield Energy").length, best: p.sum.best, proposals: p.proposals.count, asks: p.needPay.length }))((await moneyFor(TOK.VERA))!);
  const keep = { op: "keepDraft", id: "dr_lk" } as MoneyOp;
  const said = (a: { ok: boolean; say?: string }) => a.say;
  const ONE = { clients: 1, best: 7_200_000, proposals: 0, asks: 0 };

  await start("proposal");
  const out = await seen();
  const a = await go(keep);
  eq("a proposal is out, its signed SOW is saved: the deal is won in that tap, and the member hears it", [a.ok, said(a), await at(), (a as { deals?: true }).deals], [true, "Larkfield Energy is on your list. Their deal is marked won.", ["won"], true]);
  eq("...Money has them once, at the SOW's pay, and asks nothing", await seen(), ONE);
  eq("...the deal knows the month work starts, and its own price is as it was", [(await entry()).start, (await entry()).value], [month(2), { amount: 12000, per: "month" }]);
  const day = await home0();
  eq("...Home counts one won deal at that price, and no proposal", [day.pipeline.find((s) => s.key === "won")?.deals.map((d) => d.value), day.pipeline.find((s) => s.key === "proposal")?.deals.length ?? 0], [[12000], 0]);
  const u = await go({ op: "undo", id: (a as { undo: string }).undo } as MoneyOp);
  eq("...one Undo takes back both: the deal is at Proposal, the SOW waits to be saved", [u.ok, await at(), (await T.loadState()).money![ID.VERA].drafts?.length, await filed(), (u as { deals?: true }).deals, await seen()], [true, ["proposal"], 1, [], true, out]);
  eq("...saved again after that, it is won again", [(await go(keep)).ok, await at(), await seen()], [true, ["won"], ONE]);

  for (const stage of ["meeting", "replied", "sent", "reach"]) {
    await start(stage);
    const k = await go(keep);
    eq(`the deal was still at ${stage}: won, once in Money, and Undo puts it back there`, [k.ok, await at(), await seen(), (await go({ op: "undo", id: (k as { undo: string }).undo } as MoneyOp)).ok, await at()], [true, ["won"], ONE, true, [stage]]);
  }

  await start("proposal", { unsigned: true });
  const w = await go(keep);
  eq("a SOW that is not signed yet: the deal stays where it is", [w.ok, said(w), await at(), await filed()], [true, "Larkfield Energy is on your list.", ["proposal"], [[[1_200_000, true, null]]]]);
  const y = await go({ op: "signed", client: (w as { id: string }).id } as MoneyOp);
  eq("...They signed: won with it", [y.ok, said(y), await at(), await seen()], [true, "Larkfield Energy is signed. Their deal is marked won.", ["won"], ONE]);
  eq("...and back with one Undo", [(await go({ op: "undo", id: (y as { undo: string }).undo } as MoneyOp)).ok, await at(), await filed()], [true, ["proposal"], [[[1_200_000, true, null]]]]);

  await start("proposal", { cents: 3_000_000 });
  await go(keep);
  eq("a SOW for more than twice as much is other work: the proposal stays open", await at(), ["proposal"]);

  await start("proposal");
  const k = await go(keep);
  const move = (stage: string) => performPipeline(TOK.VERA, { type: "pipeline.move", id: "d_lk", stage } as never) as Promise<{ refused?: boolean }>;
  await move("proposal");
  eq("moved back to Proposal by the member: the SOW's agreement stays on file, counted once, and nothing is asked", [await at(), await seen()], [["proposal"], ONE]);
  await go({ op: "setTerm", client: (k as { id: string }).id, term: (await T.loadState()).money![ID.VERA].clients[0].terms[0].id, set: { share: "2% of new revenue" } } as MoneyOp);
  eq("...and no later change to it marks the deal won again", await at(), ["proposal"]);

  await start(null);
  const none = await go(keep);
  eq("no deal with them at all: a client, and no deal is made up", [none.ok, said(none), await at(), (await seen()).clients, (none as { deals?: true }).deals], [true, "Larkfield Energy is on your list.", [], 1, undefined]);

  const first = { id: "mc_lk", name: "Larkfield Energy", companyId: "c_tolarkfield", dealId: "d_lk", from: "won", at: iso(t0 - 40 * DAY), terms: [{ id: "mt_d_lk", kind: "retainer", cents: 700_000, start: `${month(-1)}-01`, notice: 30, deal: "d_lk", won: iso(t0 - 40 * DAY) }] };
  await start("won", {}, { dates: { won: iso(t0 - 40 * DAY) }, won: { pricing: "monthly", rate: 7000, hours: null, start: month(-1), months: null, merlin: false, at: iso(t0 - 40 * DAY) }, value: undefined }, [first]);
  const before = JSON.stringify(await entry());
  const second = await go(keep);
  eq("a second SOW, the first deal won long ago: nothing in Pipeline moves", [second.ok, JSON.stringify(await entry()) === before, (second as { deals?: true }).deals, (await seen()).clients], [true, true, undefined, 1]);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
