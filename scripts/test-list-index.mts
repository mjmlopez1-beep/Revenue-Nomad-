/**
 * Companies' lists from the index (lib/list/targets.ts) against the rules they were made from (app/post/ui3/targetsModel.ts,
 * worked out from every row): the same companies in the same order and the same counts, for random members and asks, while the
 * table changes under them and the index carries over what did not change. Then every field of the member and of a company,
 * generated from the types, one at a time: a field a rule starts to read can't be left out of the index silently.
 * And the page itself (lib/targetsPage.ts), index on and off. Made-up world, in process, no server.
 *
 *   npx tsx scripts/test-list-index.mts [--rounds 40]
 */
import { dice, seedOf } from "./dice.mjs";
import { rmSync } from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { makeWorld, productionShape } from "./perf-world.mts";
import { samples, typeIn, type Walk } from "./type-samples.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, more?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || more === undefined ? "" : `: ${JSON.stringify(more)?.slice(0, 900)}`}`);
};
const args = process.argv.slice(2);
const ROUNDS = Number(args[args.indexOf("--rounds") + 1]) || 40;
const rnd = dice(seedOf("LIST_SEED"));
const int = (n: number) => Math.floor(rnd() * n);
const pick = <T,>(xs: readonly T[]) => xs[int(xs.length)];
/** A name nobody else has. */
const r2 = (k: number) => `moved ${k}`;
const some = <T,>(xs: readonly T[], n: number) => Array.from({ length: int(n + 1) }, () => pick(xs));

const W = makeWorld({ companies: 1200, history: true });
productionShape(W);
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_DATA_DIR: W.dataDir, RN_SLOW: "off" });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
const T = await import("../lib/table");
const TM = await import("../app/post/ui3/targetsModel");
const L = await import("../lib/list/targets");
const CF = await import("../app/post/ui3/companies/filters");
const TP = await import("../lib/targetsPage");
const PM = await import("../app/post/model");
const { ICP_OPTIONS } = await import("../lib/idealClient");
const { FUNCTIONS } = await import("../lib/tableFields");
type Me = import("../lib/tableTypes").Me;
type CompanyRec = import("../lib/tableTypes").CompanyRec;
type ListInput = import("../lib/list/targets").ListInput;
type MemberList = import("../lib/list/targets").MemberList;
const tables = T.tableInternals;
/**
 * Crystal Ball's passes are this state's own from here on, and the pages asked for next are read off them. Passes from before may
 * stand in until their refresh (lib/radar/signals.ts staleFor), and a page from each side of it ranks ways in differently: which of
 * the two a page got was the machine's speed, and two pages that must be the same were not.
 */
const settled = async (at = Date.now()) => (await import("../lib/radar/signals")).freshPasses(await T.loadSeed(), await T.loadState(), at);

const asks = () => {
  const names = ["perfco 7", "labs", "saas", "austin", "zz no such", "11–50", "marketing", "a"];
  // Half the time as the new Companies page asks: its filters, its order, and what was hired.
  const f = rnd() < 0.5 ? undefined : {
    sig: rnd() < 0.7 ? undefined : pick(CF.SIGS), industry: rnd() < 0.8 ? undefined : some(["SaaS", "Fintech", "Healthcare"], 2), size: rnd() < 0.8 ? undefined : ["51–200"],
    know: rnd() < 0.8 ? undefined : pick(CF.KNOWS), sort: rnd() < 0.5 ? undefined : pick(CF.ORDERS), rev: rnd() < 0.3,
  };
  const hired = rnd() < 0.8 ? {} : { repeat: rnd() < 0.5 ? "1" : null, fn: rnd() < 0.5 ? null : pick(FUNCTIONS as readonly string[]), months: rnd() < 0.5 ? null : "12" };
  return TM.targetsAsk({ tab: pick(TM.TABS), tile: pick(TM.TILES), q: rnd() < 0.5 ? "" : pick(names), qf: rnd() < 0.5 ? null : pick(TM.QFS_KEYS), f, ...hired });
};
/** Where two answers part, each place by its path and what stands there on both sides: "targets.rows.3.warm.n: 2 | 3". At most `most`. */
function parts(a: unknown, b: unknown, most = 6, at = "", out: string[] = []): string[] {
  if (out.length >= most || JSON.stringify(a) === JSON.stringify(b)) return out;
  const both = a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b);
  const was = out.length;
  if (both) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) parts((a as never)[k], (b as never)[k], most, at ? `${at}.${k}` : k, out);
  // Not both of a kind, or the same fields in another order.
  if (out.length === was && out.length < most) out.push(`${at || "all"}: ${(JSON.stringify(a) ?? "nothing").slice(0, 90)} | ${(JSON.stringify(b) ?? "nothing").slice(0, 90)}`);
  return out;
}
/** Both ways, for one ask. Null when they are the same. */
function differ(list: MemberList, old: ReturnType<typeof TM.targetLists>, infos: ReturnType<typeof PM.deriveAll>, me: Me, ask: ReturnType<typeof asks>, now: number) {
  const o = TM.targetsList(old, ask, now);
  const oc = TM.targetsCounts(old, o.base, o.rows.length, infos, me, now, ask);
  const n = L.listAsk(list, me, ask, now);
  const ids = Array.from(n.rows, (k) => list.companies[k].id);
  const want = o.rows.map((r) => r.i.c.id);
  if (ids.join() !== want.join()) return { ask, rows: [ids.length, want.length], first: ids.findIndex((x, i) => x !== want[i]) };
  if (JSON.stringify([n.counts.sigs, n.counts.choices]) !== JSON.stringify([oc.sigs, oc.choices])) return { ask, sigs: [n.counts.sigs, oc.sigs], choices: [n.counts.choices, oc.choices] };
  if (JSON.stringify(n.counts, Object.keys(oc).sort()) !== JSON.stringify(oc, Object.keys(oc).sort()) || JSON.stringify(n.counts.qf) !== JSON.stringify(oc.qf) || JSON.stringify(n.counts.tabs) !== JSON.stringify(oc.tabs)) return { ask, counts: n.counts, want: oc };
  const at = n.rows.length ? int(n.rows.length) : -1;
  if (at >= 0) {
    const { wire } = L.rowAt(list, n.rows[at]);
    const w = o.rows[at];
    const same = JSON.stringify(wire) === JSON.stringify({ id: w.i.c.id, own: w.own, ways: w.ways, warm: w.warm, lockedWay: w.lockedWay, inPipe: w.inPipe, open: w.open });
    if (!same) return { ask, wire, want: w.i.c.id };
  }
  return null;
}
const oldLists = (infos: ReturnType<typeof PM.deriveAll>, me: Me, x: ListInput) => TM.targetLists(TM.targetRows(TM.baseRows(infos, me), me, x));

/** A member as the page has them, with a random profile and lists. */
function someone(me: Me, companies: readonly CompanyRec[]): Me {
  const ids = companies.map((c) => c.id);
  const opts = (k: keyof typeof ICP_OPTIONS) => some((ICP_OPTIONS[k] ?? []) as string[], 3);
  const icp = rnd() < 0.2 ? undefined : { industries: opts("industries"), employees: opts("employees"), revenue: opts("revenue"), countries: some(["United States", "Canada", "United Kingdom"], 2), ...(rnd() < 0.3 ? { sellsTo: opts("sellsTo") } : {}) };
  return { ...me, function: rnd() < 0.15 ? null : pick(FUNCTIONS as readonly string[]), icp, ui3Saved: some(ids, 6), ui3Hidden: some(ids, 8), clients: some(ids, 4).map((id) => ({ ...(me.clients?.[0] ?? {}), id })) } as unknown as Me;
}
function ways(companies: readonly CompanyRec[]): ListInput {
  const ids = companies.map((c) => c.id);
  const n = rnd() < 0.2 ? 0 : 120;
  const inPipe = new Set(some(ids, 12));
  const said = rnd() < 0.4 ? null : new Map(some(ids, n).map((id) => [id, { kind: pick(["leader-seat", "departure", "arrival", "sales-build", "migration", "plg"] as const), line: "A made-up sign", ...(rnd() < 0.8 ? { at: new Date(now - int(60) * 86_400_000).toISOString().slice(0, 10) } : {}) } as never]));
  return {
    counts: rnd() < 0.15 ? null : Object.fromEntries(some(ids, n).map((id) => [id, { n: int(4), first: int(3), ...(rnd() < 0.5 ? { at: 1 + int(2) } : {}) }])),
    warm: rnd() < 0.15 ? null : (some(ids, n).map((id) => ({ id, via: rnd() < 0.7 ? "Someone" : null, src: rnd() < 0.3 ? "direct" : "linkedin" })) as never),
    lockedAt: rnd() < 0.15 ? null : some(ids, n),
    signs: said && [...said.keys()],
    said,
    off: rnd() < 0.5 ? null : some(ids, 6),
    inPipe,
    open: new Set([...inPipe].filter(() => rnd() < 0.6)),
  };
}

const now = Date.now();
const seed = await T.loadSeed();
const g = tables.graph(seed, await T.loadState());
const engs = [...g.engagements.keys()];
/** One change to the table by somebody: a fact, a person's follow, a seat's end, an unlock, a leader. */
async function change(): Promise<void> {
  const co = pick(W.companies).id;
  const by = pick(W.ACTIVE).id;
  const at = new Date().toISOString();
  await tables.mutate((s) => {
    const live = (value: string) => ({ value, by, at, status: "live" }) as never;
    switch (int(6)) {
      case 0: s.values[`${co}.${pick(["industry", "employees", "revenue"])}`] = live(pick(["SaaS", "Fintech", "51–200", "$5M–$20M"])); break;
      case 1: s.values[`${co}.name`] = live(`Renamed ${int(1000)} ${pick(["Labs", "Works", "Ápex"])}`); break;
      case 2: s.follows = { ...s.follows, [by]: [...new Set([...(s.follows?.[by] ?? []), co])] }; break;
      case 3: s.values[`${pick(engs)}.status`] = live(pick(["Ended", "Active", "Open role"])); break;
      case 4: s.values[`${pick(engs)}.function`] = live(pick(FUNCTIONS as readonly string[])); break;
      default: s.unlocks = { ...s.unlocks, [`${co}.*`]: [...(s.unlocks[`${co}.*`] ?? []), by] } as never;
    }
  });
}

/* ---------- random members, asks and changes ---------- */
{
  const wrong: unknown[] = [];
  let n = 0;
  const held = new Map<string, { list: MemberList; me: Me; x: ListInput }>();
  for (let r = 0; r < ROUNDS; r++) {
    for (let k = int(4); k > 0; k--) await change();
    for (const m of [pick(W.ACTIVE), pick(W.ACTIVE)]) {
      const v = await T.buildView(m.token);
      const infos = PM.deriveAll(v.companies);
      const had = held.get(m.id);
      // Half the time the same member and lists as before (what the index carries over), else another profile.
      const me = had && rnd() < 0.5 ? ({ ...v.me!, function: had.me.function, icp: had.me.icp, clients: had.me.clients, ui3Saved: had.me.ui3Saved, ui3Hidden: had.me.ui3Hidden } as Me) : someone(v.me!, v.companies);
      const x = had && rnd() < 0.5 ? had.x : ways(v.companies);
      const list = L.memberList(v.companies, me, x, had?.list ?? null, now);
      held.set(m.id, { list, me, x });
      const old = oldLists(infos, me, x);
      for (let a = 0; a < 12; a++) {
        n++;
        const d = differ(list, old, infos, me, asks(), now);
        if (d) wrong.push({ member: m.id, round: r, ...d });
      }
    }
  }
  check(`${n} random asks over a changing table: the same rows in the same order, and the same counts`, !wrong.length, wrong.slice(0, 3));
}

/* ---------- a few records changed, one after another ---------- */
{
  // The index asks about the changed records alone when all else is as it was (memberList): the same as made from nothing.
  const wrong: unknown[] = [];
  let quick = 0;
  let n = 0;
  for (const m of W.ACTIVE.slice(0, 5)) {
    let v = await T.buildView(m.token);
    const me = someone(v.me!, v.companies);
    const x = ways(v.companies);
    let list = L.memberList(v.companies, me, x, null, now);
    L.listAsk(list, me, TM.targetsAsk({ tab: "all" }), now);
    for (let r = 0; r < 10; r++) {
      await change();
      v = await T.buildView(m.token);
      // Its own record of a change too: a follow, a name nobody else has, funding.
      const k = int(v.companies.length);
      const companies = v.companies.map((c, j) => (j === k ? ({ ...c, ...pick([{ following: !c.following }, { hidden: !c.hidden }, { funding: undefined }, { name: "Aaa Moved" }, { engagements: [] }]) } as CompanyRec) : c));
      const next = L.memberList(companies, me, { ...x, inPipe: new Set(x.inPipe), open: new Set(x.open) }, list, now);
      if (next.lists === list.lists) quick++;
      list = next;
      const old = oldLists(PM.deriveAll(companies), me, x);
      for (let a = 0; a < 6; a++) {
        n++;
        const d = differ(list, old, PM.deriveAll(companies), me, asks(), now);
        if (d) wrong.push({ member: m.id, round: r, ...d });
      }
    }
  }
  // How many stood is the dice's doing (a rename or a follow moves a company), so it is told and never judged: the next check is the one for that.
  check(`${n} asks as records change a few at a time (${quick} of 50 lists stood): the same as from nothing`, !wrong.length, wrong.slice(0, 3));
}

/* ---------- a change that moves nothing leaves the lists as they stand, every time ---------- */
{
  let stood = 0;
  let moved = 0;
  const wrong: unknown[] = [];
  for (const m of W.ACTIVE.slice(0, 5)) {
    const v = await T.buildView(m.token);
    const me = someone(v.me!, v.companies);
    const x = ways(v.companies);
    let list = L.memberList(v.companies, me, x, null, now);
    L.listAsk(list, me, TM.targetsAsk({ tab: "all" }), now);
    for (let r = 0; r < 10; r++) {
      // Up to 30 records made again with the same facts, as any write to the table does: nothing they say to the member is other.
      const again = new Set(Array.from({ length: 1 + int(30) }, () => int(v.companies.length)));
      const companies = list.companies.map((c, j) => (again.has(j) ? { ...c } : c));
      const next = L.memberList(companies, me, { ...x, inPipe: new Set(x.inPipe), open: new Set(x.open) }, list, now);
      if (next.lists === list.lists) stood++;
      list = next;
      const d = differ(list, oldLists(PM.deriveAll(companies), me, x), PM.deriveAll(companies), me, asks(), now);
      if (d) wrong.push({ member: m.id, round: r, ...d });
    }
    // And one that moves a company is never left standing: its name is another, so its place is.
    const k = int(v.companies.length);
    const renamed = L.memberList(list.companies.map((c, j) => (j === k ? { ...c, name: `Zz ${r2(k)}` } : c)), me, { ...x, inPipe: new Set(x.inPipe), open: new Set(x.open) }, list, now);
    if (renamed.lists !== list.lists) moved++;
  }
  check(`records made again with the same facts leave the lists standing (${stood} of 50), and a new name never does (${moved} of 5)`, stood === 50 && moved === 5 && !wrong.length, wrong.slice(0, 3));
}

/* ---------- when a member's kept lists are served as they are, and when they are worked out again ---------- */
{
  const [m, other] = W.ACTIVE;
  const ask = TM.targetsAsk({ tab: "all" });
  const { forgetReads } = await import("../lib/readShare");
  const strip = (a: unknown) => JSON.stringify(a);
  await TP.targetsPage(m.token, ask);
  /** The page asked for, and whether the kept lists gave it or it was worked out again for the ask. */
  const asked = async () => {
    // What never waits in the view queue (targetsKept): the kept lists' own page, and never one when they may not be served.
    const beside = await TP.targetsKept(m.token, ask);
    const a = TP.targetsStats();
    const page = await TP.targetsPage(m.token, ask);
    const b = TP.targetsStats();
    const kept = b.kept - a.kept === 1;
    const made = b.kept === a.kept && b.made > a.made;
    return { page, kept: kept && strip(beside) === strip(page), again: made && beside === "again", first: made && beside === null };
  };
  const first = await TP.targetsPage(m.token, ask);
  const ready = await asked();
  check("lists that are ready answer the very page", ready.kept && !!ready.page && strip(ready.page) === strip(first));
  check("and nobody's token gets none", (await TP.targetsPage("nobody", ask)) === null && (await TP.targetsPage(null, ask)) === null && (await TP.targetsKept("nobody", ask)) === null && (await TP.targetsKept(null, ask)) === null);
  // Somebody else's, to a fact on their list: they may stand 3 seconds after it, then they are made again from the ones before.
  await tables.mutate((s) => void (s.values[`${W.companies[9].id}.industry`] = { value: "Fintech", by: W.WRITER.id, at: new Date().toISOString(), status: "live" } as never));
  await new Promise((r) => setTimeout(r, 3100));
  check("3 seconds after somebody else's change they are made again from the ones before", (await asked()).again);
  await TP.targetsPage(m.token, ask);
  await T.tableInternals.mutate((s: any) => void (s.follows = { ...s.follows, [m.id]: [W.companies[3].id] }));
  // As every write of theirs does, through the app or their assistant (lib/apiGuard.ts, app/api/mcp).
  forgetReads(m.id);
  // Every way in is worked out anew for the next three, as long as a first list: they stand in line like one (never "again").
  check("after the member's own change they are not ready", (await asked()).first);
  await TP.targetsPage(m.token, ask);
  await T.tableInternals.mutate((s: any) => void (s.blocks = { ...(s.blocks ?? {}), [other.id]: [m.id] }));
  check("nor after one that gates privacy for them", (await asked()).first);
  await TP.targetsPage(m.token, ask);
  await new Promise((r) => setTimeout(r, 5));
  forgetReads(m.id);
  check("nor after a write of theirs the state does not show", (await asked()).first);
  await TP.targetsPage(m.token, ask);
  const kept = await TP.targetsKept(m.token, ask);
  process.env.RN_LIST_INDEX = "off";
  const off = await TP.targetsKept(m.token, ask);
  delete process.env.RN_LIST_INDEX;
  check("with RN_LIST_INDEX=off the kept ones are not used", !!kept && kept !== "again" && off === null, [typeof kept, off]);
  TP.forgetTargets(m.id);
  check("nor before they were ever made", (await asked()).first);
}

/* ---------- every field there is ---------- */
{
  const m = W.ACTIVE[2];
  const v = await T.buildView(m.token);
  const co = v.companies.slice(0, 60);
  const me0 = someone(v.me!, co);
  const x = ways(co);
  const all = TM.TABS.flatMap((tab) => [null, ...TM.QFS_KEYS].map((qf) => TM.targetsAsk({ tab, qf })));
  /** Null: the same; undefined: the old rules can't read this value either. */
  const same = (companies: CompanyRec[], me: Me, was: MemberList | null) => {
    let old: ReturnType<typeof oldLists>;
    const infos = (() => {
      try {
        const i = PM.deriveAll(companies);
        old = oldLists(i, me, x);
        for (const a of all) TM.targetsCounts(old, TM.targetsList(old, a, now).base, 0, i, me, now);
        return i;
      } catch {
        return null;
      }
    })();
    if (!infos) return undefined;
    const list = L.memberList(companies, me, x, was, now);
    for (const a of all) {
      const d = differ(list, old!, infos, me, a, now);
      if (d) return d;
    }
    return null;
  };
  const walk = (type: string, one: (field: string, value: unknown) => ReturnType<typeof same>) => {
    const { checker, type: t } = typeIn(path.resolve("lib/tableTypes.ts"), type);
    const wrong: unknown[] = [];
    let tried = 0;
    let unread = 0;
    const fields = checker.getPropertiesOfType(t).map((p) => p.name);
    for (const p of checker.getPropertiesOfType(t)) {
      const w: Walk = { names: new Set(), bad: [] };
      const xs = samples(checker, checker.getTypeOfSymbol(p), w, p.name).slice(0, 40);
      for (const value of [undefined, ...xs]) {
        const d = one(p.name, value);
        if (d === undefined) unread++;
        else tried++;
        if (d) wrong.push({ field: p.name, ...d });
      }
    }
    return { wrong, tried, unread, fields };
  };
  const was = L.memberList(co, me0, x, null, now);
  const mine = walk("Me", (f, value) => same(co, { ...me0, [f]: value } as Me, was));
  check(`every field of the member at its other values, one at a time (${mine.fields.length} fields, ${mine.tried} values): the lists never keep an answer from before`, mine.fields.length > 40 && mine.tried > 200 && !mine.wrong.length, mine.wrong.slice(0, 3));
  const rec = walk("CompanyRec", (f, value) => same([{ ...co[0], [f]: value } as CompanyRec, ...co.slice(1)], me0, was));
  check(`every field of a company at its other values (${rec.fields.length} fields, ${rec.tried} values)`, rec.fields.length > 15 && rec.tried > 60 && !rec.wrong.length, rec.wrong.slice(0, 3));
  // Again for a member whose ideal client and function are that company's own, where one field is all that parts a fit from none.
  const c0 = co.find((c) => PM.deriveAll([c])[0].engs.some((e) => e.source === "Demand scan" && !e.closed)) ?? co[0];
  const f0 = PM.coFitFacts(c0);
  const fn0 = PM.deriveAll([c0])[0].fnState.hiring[0] ?? null;
  const me1 = { ...me0, function: fn0, icp: { industries: f0.industries, employees: f0.employees, revenue: f0.revenue, countries: f0.countries }, clients: [], ui3Hidden: [] } as unknown as Me;
  const rest = co.filter((c) => c !== c0);
  const l1 = L.memberList([c0, ...rest], me1, x, null, now);
  const fitN = L.listAsk(l1, me1, TM.targetsAsk({ tab: "all" }), now).counts.fit;
  const rec1 = walk("CompanyRec", (f, value) => same([{ ...c0, [f]: value } as CompanyRec, ...rest], me1, l1));
  check(`the same for a member the company fits in every part (${fitN} fit)`, !!fitN && !rec1.wrong.length, rec1.wrong.slice(0, 3));
  // Fields a rule reads of a company that its type does not name (read through a cast): found by reading, and tried the same way.
  const cast = new Set<string>();
  const seen = new Proxy(c0 as object, { get: (o, k, r) => (typeof k === "string" && cast.add(k), Reflect.get(o, k, r)) }) as CompanyRec;
  oldLists(PM.deriveAll([seen]), me1, x);
  TM.targetsCounts(oldLists(PM.deriveAll([seen]), me1, x), [], 0, PM.deriveAll([seen]), me1, now);
  const extra = [...cast].filter((k) => !rec.fields.includes(k));
  const odd = extra.flatMap((k) => [true, false, "x", 1].map((v) => ({ field: k, d: same([{ ...c0, [k]: v } as CompanyRec, ...rest], me1, l1) }))).filter((o) => o.d);
  check(`and the fields read without the type naming them (${extra.join(", ") || "none"})`, cast.size > 5 && !odd.length, odd.slice(0, 2));
  // What the rules read of the member is what the index keys on.
  const read = new Set<string>();
  const spy = new Proxy(me0 as object, { get: (t, k, r) => (typeof k === "string" && read.add(k), Reflect.get(t, k, r)), has: (t, k) => (typeof k === "string" && read.add(k), Reflect.has(t, k)) }) as Me;
  const infos = PM.deriveAll(co);
  const old = oldLists(infos, spy, x);
  TM.targetsCounts(old, old.all, old.all.length, infos, spy, now);
  const known = new Set<string>([...L.PRACTICE_FIELDS, ...L.LIST_FIELDS]);
  check("the rules read nothing of the member that the index does not key on", read.size >= 4 && [...read].every((k) => known.has(k)), [...read].filter((k) => !known.has(k)));
}

/* ---------- the page, both ways ---------- */
{
  const wrong: unknown[] = [];
  let n = 0;
  for (let r = 0; r < 12; r++) {
    if (r % 2) await change();
    // One moment for both answers, and the passes of this very state: a refresh that lands between the two moves a company's place on the map a hair (62.1, then 62).
    const at = Date.now();
    await settled(at);
    const m = W.ACTIVE[r % 9];
    for (let k = 0; k < 4; k++) {
      const a = asks();
      const from = pick([0, 0, 50, 900]);
      const size = pick([50, 50, 200, 7]);
      TP.forgetTargets(m.id);
      process.env.RN_LIST_INDEX = "off";
      const x = await TP.targetsPage(m.token, a, from, size, at);
      delete process.env.RN_LIST_INDEX;
      const y = await TP.targetsPage(m.token, a, from, size, at);
      n++;
      if (JSON.stringify(x) !== JSON.stringify(y)) wrong.push({ m: m.id, a, from, differ: parts(x, y) });
    }
  }
  check(`${n} pages: byte for byte the answer worked out from every row`, !wrong.length, wrong.slice(0, 2));
  // Free never gets a locked company's name, asked straight after a member who sees it.
  const bodies = new Map<string, string>();
  for (const m of W.ACTIVE.slice(0, 6)) bodies.set(m.id, JSON.stringify(await TP.targetsPage(m.token, TM.targetsAsk({ tab: "all" }), 0, 200)));
  const lockedNames: string[] = [];
  for (const m of W.ACTIVE.slice(0, 6)) {
    const v = await T.buildView(m.token);
    const gg = tables.graph(seed, await T.loadState());
    const byPub = new Map([...gg.companies.values()].map((c) => [tables.pubId(c.id), c.name]));
    for (const c of v.companies) if (c.hidden && !c.shownName && byPub.get(c.id) && bodies.get(m.id)!.includes(`"${byPub.get(c.id)}"`)) lockedNames.push(c.id);
  }
  check("no page carries the name of a company locked for its member", !lockedNames.length, lockedNames.slice(0, 5));
}
/* ---------- kept for everyone who asks ---------- */
{
  const s0 = TP.targetsStats();
  for (let k = 0; k < 2; k++) for (const m of W.ACTIVE) await TP.targetsPage(m.token, TM.targetsAsk({ tab: "all" }));
  const s1 = TP.targetsStats();
  check("25 members' lists are all kept: a second round works none out", s1.members >= 25 && s1.kept - s0.kept >= 25 && s1.made - s0.made <= 25, [s0, s1]);
  // A member's own change is in their next answer.
  const m = W.ACTIVE[4];
  const v = await T.buildView(m.token);
  const c = v.companies.find((x) => !x.following && !x.hidden) ?? v.companies.find((x) => !x.following)!;
  const before = (await TP.targetsPage(m.token, TM.targetsAsk({ tab: "watching" }), 0, 200))!;
  await T.perform(m.token, { type: "follow", companyId: c.id, on: true } as never, "http://127.0.0.1:1");
  (await import("../lib/readShare")).forgetReads(m.id);
  const after = (await TP.targetsPage(m.token, TM.targetsAsk({ tab: "watching" }), 0, 200))!;
  check("a member's own change is in their very next answer", !before.companies.some((x) => x.id === c.id) && after.companies.some((x) => x.id === c.id));
  // A save while the member's list is being worked out: whoever asks after it never gets the one begun before.
  const S = await import("../lib/radar/steps");
  const { forgetReads } = await import("../lib/readShare");
  const watching = () => TP.targetsPage(m.token, TM.targetsAsk({ tab: "watching" }), 0, 200);
  const has = (p: Awaited<ReturnType<typeof watching>>, id: string) => !!p && p.companies.some((x) => x.id === id);
  const d = v.companies.find((x) => !x.following && x.id !== c.id && x.hidden === c.hidden)!;
  TP.forgetTargets(m.id);
  process.env.RN_SLICE_MS = "0.001";
  let on = true;
  let hold = () => {};
  const gate = new Promise<void>((r) => (hold = r));
  // A list that came before theirs, and takes every turn the lists have once the gate opens: theirs stands still, half made.
  const ahead = S.inOrder(async () => {
    await gate;
    while (on) await S.inTurn();
  });
  S.stretchReset();
  let done = false;
  const begun = watching().finally(() => void (done = true));
  while (!Object.values(S.stretchStats()).some((x) => x.n > x.runs)) await S.handBack();
  hold();
  await T.perform(m.token, { type: "follow", companyId: d.id, on: true } as never, "http://127.0.0.1:1");
  forgetReads(m.id);
  const half = !done;
  const asked = watching();
  on = false;
  const [, second] = await Promise.all([begun, asked, ahead]);
  delete process.env.RN_SLICE_MS;
  check("a save while their list is being worked out is in the next answer, and in the ones after", half && has(second, d.id) && has(await watching(), d.id), [half, has(second, d.id)]);
}
/* ---------- many searches at once from kept lists ---------- */
{
  // Each is a piece of its own on a big table: nobody waits for all of them.
  const S = await import("../lib/radar/steps");
  const m = W.ACTIVE[1];
  await TP.targetsPage(m.token, TM.targetsAsk({ tab: "all" }));
  let turn = 0;
  let on = true;
  const clock = (async () => { for (; on; turn++) await S.handBack(); })();
  const at: number[] = [];
  const found = await Promise.all(["labs", "saas", "austin", "perfco 7", "marketing", "a", "e", "co 1", "fintech", "zz"].map((q) => TP.targetsKept(m.token, TM.targetsAsk({ tab: "all", q })).then((x) => (at.push(turn), x))));
  on = false;
  await clock;
  check("many searches at once each take a turn of their own", found.every((x) => x && x !== "again") && new Set(at).size === at.length, at);
}
/* ---------- the first rows of a long list ---------- */
{
  // Taken without sorting the rest (lib/stepping.ts firstOf): the same rows in the same order as the whole list sorted.
  const F = await import("../lib/firstPage");
  const PL = await import("../app/post/place");
  const { unpackView } = await import("../lib/viewWire");
  const wrong: unknown[] = [];
  let n = 0;
  let long = 0;
  for (const m of W.ACTIVE.slice(0, 3)) {
    const full = await T.buildView(m.token, { metrics: false });
    const infos = PM.deriveAll(full.companies);
    for (const place of ["?p=table", "?v=hiring&t=seats", "?t=people", "?v=repeat", "?q=labs", "?q=perfco%2012", "?f=-&s=name", "?f=-&s=new", "?f=-&s=friendly", "?f=-&s=fit"]) {
      const p = PL.parsePlace(full.me!, place, new Set());
      const keys = (rows: { key: string }[]) => rows.slice(0, PL.FIRST_ROWS).map((r) => r.key).join();
      const whole = PL.listAt(infos, full.me!, p, new Set());
      const ans = (await F.firstPage(m.token, place)) as { view: typeof full };
      const part = PL.listAt(PM.deriveAll(unpackView(JSON.parse(JSON.stringify(ans.view))).companies), full.me!, p, new Set());
      n++;
      if (whole.rows.length > 500) long++;
      if (keys(part.rows) !== keys(whole.rows)) wrong.push({ member: m.id, place, rows: whole.rows.length });
    }
  }
  check(`${n} first pages of ${W.companies.length} companies (${long} from lists of more than 500 rows): the whole list's first ${PL.FIRST_ROWS} rows, in its order`, long >= 9 && !wrong.length, wrong.slice(0, 5));
}
/* ---------- ways in from before are replaced on the same visit ---------- */
{
  const PG = await import("../app/post/ui3/targetsPages");
  const all = TM.targetsAsk({ tab: "all" });
  const real = Date.now;
  let off = 0;
  // The ways in are a day's: minutes before midnight, the whole of this is run on the other side of it.
  const past = 86_400_000 - (real() % 86_400_000) < 900_000 ? 900_000 : 0;
  Date.now = () => real() + past + off;
  const m = W.ACTIVE[6];
  // The ways in kept two minutes ago, and a change by somebody else since: a person who decides, at a company.
  await settled();
  TP.forgetTargets(m.id);
  await TP.targetsPage(m.token, all, 0, 50, Date.now());
  const co = W.companies[7].id;
  await tables.mutate((s) => void (s.values[`${co}.industry`] = { value: "Fintech", by: W.WRITER.id, at: new Date().toISOString(), status: "live" } as never));
  off = 120_000;
  const visit = Date.now();
  const first = (await TP.targetsPage(m.token, all, 0, 50, Date.now()))!;
  check("ways in from before the visit say so in its first answer", PG.waysFromBefore(first.targets.waysAge, Date.now() - visit), first.targets.waysAge);
  let now2 = first;
  let asks2 = 0;
  // As the page does: again after each wait, until the ways in it has were worked out on this visit.
  for (const wait of PG.WAYS_WAITS_MS) {
    if (!PG.waysFromBefore(now2.targets.waysAge, Date.now() - visit)) break;
    await new Promise((r) => setTimeout(r, 1500));
    off += wait - 1500;
    asks2++;
    now2 = (await TP.targetsPage(m.token, all, 0, 50, Date.now()))!;
  }
  check(`and the page asking behind them has this visit's (${asks2} asks)`, asks2 > 0 && !PG.waysFromBefore(now2.targets.waysAge, Date.now() - visit), [asks2, now2.targets.waysAge]);
  TP.forgetTargets(m.id);
  const clean = (await TP.targetsPage(m.token, all, 0, 50, Date.now()))!;
  check("which are the ones worked out from nothing", JSON.stringify(clean.targets.rows) === JSON.stringify(now2.targets.rows) && JSON.stringify(clean.targets.counts) === JSON.stringify(now2.targets.counts));
  check("the page's waits outlast the server's minute between two of a member's", PG.WAYS_WAITS_MS.reduce((a, b) => a + b, 0) > 60_000 + 10_000);
  Date.now = real;
}
/* ---------- a cap on the memory ---------- */
{
  const all = TM.targetsAsk({ tab: "all" });
  for (const m of W.ACTIVE) await TP.targetsPage(m.token, all);
  const full = TP.targetsStats();
  const cap = full.bytes * 0.4;
  process.env.RN_LIST_MB = String(cap / 1e6);
  let most = 0;
  for (let k = 0; k < 2; k++)
    for (const m of W.ACTIVE) {
      TP.forgetTargets(m.id);
      await TP.targetsPage(m.token, all);
      most = Math.max(most, TP.targetsStats().bytes);
    }
  const s = TP.targetsStats();
  check("the lists of everyone together stay under their cap in bytes, the last ones here kept", full.members >= 25 && most <= cap && s.members >= 5 && s.members < 15, { full, cap, most, s });
  const s0 = TP.targetsStats().made;
  await TP.targetsPage(W.ACTIVE.at(-1)!.token, all);
  check("and whoever asked last is among them", TP.targetsStats().made === s0);
  delete process.env.RN_LIST_MB;
}
/* ---------- and the cap counts what the lists really hold: the heap says so ---------- */
{
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc") as () => void;
  const inUse = async () => {
    // What a member's lists held is freed a moment later than the lists are let go: read once two readings in a row agree.
    let was = Infinity;
    for (let k = 0; k < 60; k++) {
      gc();
      await new Promise((r) => setTimeout(r, 50));
      const now = process.memoryUsage().heapUsed;
      if (k > 2 && Math.abs(was - now) < 100_000) return now;
      was = now;
    }
    return was;
  };
  const all = TM.targetsAsk({ tab: "all" });
  // One on Free, one in the trial and one on Pro follow 600 companies each: as many records are built for each of them alone.
  const three = W.ACTIVE.slice(3, 6);
  // Three rounds, and each member is judged by the middle one: something else let go of at that moment is in one round, not in two.
  const rounds: { member: string; counted: number; held: number }[][] = [];
  await tables.mutate((s) => void (s.follows = { ...s.follows, ...Object.fromEntries(three.map((m) => [m.id, W.companies.slice(0, 600).map((c) => c.id)])) }));
  for (let round = 0; round < 3; round++) {
    // The others' after theirs: nothing else holds on to a table of these three.
    for (const m of [...three, ...W.ACTIVE.slice(6, 10)]) {
      TP.forgetTargets(m.id);
      await TP.targetsPage(m.token, all);
    }
    await new Promise((r) => setTimeout(r, 500));
    const seen: { member: string; counted: number; held: number }[] = [];
    let was = await inUse();
    for (const m of three) {
      const counted = TP.targetsStats().bytes;
      TP.forgetTargets(m.id);
      const now = await inUse();
      seen.push({ member: m.id, counted: counted - TP.targetsStats().bytes, held: was - now });
      was = now;
    }
    rounds.push(seen);
  }
  const seen = three.map((_, i) => rounds.map((r) => r[i]).sort((a, b) => a.held - b.held)[1]);
  const mb = (n: number) => (n / 1e6).toFixed(1);
  check(`a member's lists count toward the cap at what the heap gives back without them (${seen.map((x) => `${mb(x.counted)} counted, ${mb(x.held)} MB held`).join("; ")})`, seen.every((x) => x.held > 2e6 && x.counted > x.held * 0.7 && x.counted < x.held * 1.5), rounds);
}
// The lists made ahead after a start (lib/warm.ts): a page always goes first.
{
  const { behindPages } = await import("../lib/warm");
  // Its waits never hold a process open, so the check does.
  const open = setInterval(() => {}, 1000);
  let busy = false;
  let started = 0;
  let beside = 0;
  let next = 0;
  let quietAt = 0;
  let soon = 0;
  const piece = async () => {
    started++;
    if (busy) beside++;
    // It looks every 50 ms.
    if (Date.now() - quietAt < 45) soon++;
    // A page comes during every second piece, and is drawn for a while after it.
    if (++next % 2 === 0) {
      busy = true;
      setTimeout(() => ((busy = false), (quietAt = Date.now())), 150);
    }
    await new Promise((r) => setTimeout(r, 10));
    if (next === 3) throw new Error("one that fails");
  };
  const did = await behindPages(Array.from({ length: 8 }, () => piece), () => busy, 100);
  check("lists made ahead: no piece starts while a page is drawn, or right after one, and one that fails stops nothing", did === 8 && started === 8 && beside === 0 && soon === 0, { did, started, beside, soon });
  const never = await behindPages([piece], () => true, 100, 300);
  check("and with pages asked for all the time, none is made", never === 0 && started === 8, { never, started });
  clearInterval(open);
}
/* ---------- a page from kept lists never waits behind the tables being built ---------- */
// Last: the route starts the jobs that are due, which change the table under whatever runs beside them.
{
  process.env.RN_RADAR = "0";
  const { GET } = await import("../app/api/table/route");
  const { NextRequest } = await import("next/server");
  const Q = await import("../lib/viewQueue");
  const { forgetReads } = await import("../lib/readShare");
  const [, , back, first, saver] = W.ACTIVE;
  const get = async (who: { token: string }) => {
    const r = await GET(new NextRequest("http://127.0.0.1:1/api/table?targets=1&tab=all", { headers: { cookie: `rn_table=${who.token}`, "x-forwarded-for": "10.7.7.7" } }));
    const text = await r.text();
    return { status: r.status, retry: r.headers.get("retry-after"), body: text.startsWith("{") ? JSON.parse(text) : text, queue: Number(/queue;dur=([\d.]+)/.exec(r.headers.get("server-timing") ?? "")?.[1] ?? NaN) };
  };
  const page = (x: Awaited<ReturnType<typeof get>>) => JSON.stringify([x.body.targets?.rows, x.body.targets?.counts, x.body.companies]);
  const within = <X,>(p: Promise<X>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
  const until = async (ok: () => boolean, ms: number) => {
    for (const t0 = Date.now(); !ok() && Date.now() - t0 < ms; ) await new Promise((r) => setTimeout(r, 10));
    return ok();
  };
  // All have been here today, so what a visit notes about them is saved.
  await get(first);
  await get(saver);
  await settled();
  TP.forgetTargets(back.id);
  const was = await get(back);
  await until(() => Q.viewLoad() === 0, 20_000);
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  let open1!: () => void;
  const gate1 = new Promise<void>((r) => (open1 = r));
  const builds = Array.from({ length: Q.MAX_ACTIVE + 6 }, (_, i) => Q.inSlot(() => (i ? gate : gate1)));
  const load = Q.viewLoad();
  const now = await within(get(back), 20_000);
  check("with every slot taken and more in line, a member whose lists are kept has their page, the same one, with no wait", was.status === 200 && was.body.targets.rows.length > 0 && now?.status === 200 && now.queue === 0 && page(now) === page(was), [was.status, now?.status, now?.queue]);
  process.env.RN_LIST_ORDER = "off";
  const mixed = get(back);
  check("with RN_LIST_ORDER=off it stands in line too, as before", (await until(() => Q.viewLoad() === load + 1, 20_000)) && (await within(mixed, 100)) === null, [load, Q.viewLoad()]);
  delete process.env.RN_LIST_ORDER;
  // Somebody else's change, 3 seconds on: their lists are made again from the ones before.
  await tables.mutate((s) => void (s.values[`${W.companies[11].id}.industry`] = { value: "Fintech", by: W.WRITER.id, at: new Date().toISOString(), status: "live" } as never));
  await new Promise((r) => setTimeout(r, 3100));
  const againPage = get(back);
  check("one whose lists are made again waits for a slot too", (await until(() => Q.viewLoad() === load + 2, 20_000)) && (await within(againPage, 100)) === null, [load, Q.viewLoad()]);
  TP.forgetTargets(first.id);
  const firstPage = get(first);
  check("one whose lists must be worked out stands in line", (await until(() => Q.viewLoad() === load + 3, 20_000)) && (await within(firstPage, 100)) === null, [load, Q.viewLoad()]);
  // After a save of the member's own every way in is worked out anew: as long as a first list, never in the short line.
  forgetReads(saver.id);
  const savedPage = get(saver);
  check("one whose member has just saved something stands in line with those", (await until(() => Q.viewLoad() === load + 4, 20_000)) && (await within(savedPage, 100)) === null, [load, Q.viewLoad()]);
  let seen = 0;
  await Q.besideSlots(async () => void (seen = Q.viewLoad()));
  await Q.besideSlots(async () => { throw new Error("x"); }).catch(() => {});
  check("a page beside the slots counts as one being drawn, until it is done or fails", seen === load + 5 && Q.viewLoad() === load + 4, [seen, load, Q.viewLoad()]);
  // One slot free, the others still held: it goes to the short piece of work, past the 6 tables and the pages in line before it.
  open1();
  const soon = await within(againPage, 20_000);
  check("a slot that comes free goes to the lists made again, not to the tables in line before them", soon?.status === 200 && (await within(firstPage, 0)) === null && (await within(savedPage, 0)) === null && Q.viewLoad() >= load, [soon?.status, load, Q.viewLoad()]);
  // Beside the slots there is room for as many as may stand in line.
  const many = Array.from({ length: Q.MAX_WAITING }, () => Q.besideSlots(() => gate));
  const over = await get(back);
  check(`with ${Q.MAX_WAITING} pages being answered beside the slots the next one is told to come back`, over.status === 503 && Number(over.retry) > 0, [over.status, over.retry]);
  open();
  await Promise.all([...builds, ...many]);
  const theirs = await firstPage;
  await savedPage;
  const waited = await mixed;
  TP.forgetTargets(back.id);
  const clean = page(await get(back));
  check("both pages are the one worked out from nothing", soon !== null && page(soon) === clean && page(waited) === clean);
  check("and has theirs once a slot is free, its wait told", theirs.status === 200 && theirs.queue > 0 && (await until(() => Q.viewLoad() === 0, 20_000)), [theirs.status, theirs.queue, Q.viewLoad()]);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
