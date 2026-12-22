/**
 * How long a member's Companies lists take from one shared line a company (the prototype for a stored `list.base`): numbers and dates
 * alone, made once from the shared records, then each member's order, marks and lists from those arrays. The same lists as
 * lib/list/targets.ts memberList, checked for every member timed. Every member has another ideal client, never asked before.
 *
 *   npx tsx scripts/bench-list-base.mts [--companies 24000] [--members 200]
 */
import { rmSync } from "node:fs";
import { loadavg } from "node:os";
import { gzipSync } from "node:zlib";
import { makeWorld, productionShape } from "./perf-world.mts";

const args = process.argv.slice(2);
const opt = (k: string, d: number) => ((i) => (i >= 0 ? Number(args[i + 1]) : d))(args.indexOf(k));
const N = opt("--companies", 24_000);
const MEMBERS = opt("--members", 200);
const KINDS = opt("--kinds", 0);
const W = makeWorld({ companies: N, history: true });
productionShape(W);
Object.assign(process.env, W.env("http://127.0.0.1:1"), { RN_DATA_DIR: W.dataDir, RN_SLOW: "off" });
process.once("exit", () => rmSync(W.dir, { recursive: true, force: true }));
const T = await import("../lib/table");
const L = await import("../lib/list/targets");
const { rankOf } = await import("../lib/list/names");
const PM = await import("../app/post/model");
const UM = await import("../app/post/ui3/model");
const CR = await import("../lib/countRules");
const IC = await import("../lib/idealClient");
const { roleGeoOk } = await import("../lib/roleLevel");
const { FUNCTIONS } = await import("../lib/tableFields");
type Me = import("../lib/tableTypes").Me;
type CompanyRec = import("../lib/tableTypes").CompanyRec;

let r0 = 7;
const rnd = () => (r0 = (r0 * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const int = (n: number) => Math.floor(rnd() * n);
const pick = <X,>(xs: readonly X[]) => xs[int(xs.length)];
const some = <X,>(xs: readonly X[], n: number) => Array.from({ length: int(n + 1) }, () => pick(xs));
const cpu = () => process.threadCpuUsage?.() ?? process.cpuUsage();
const cpuMs = (a: NodeJS.CpuUsage) => ((b) => (b.user + b.system - a.user - a.system) / 1000)(cpu());
const pct = (x: number[], q: number) => [...x].sort((a, b) => a - b)[Math.min(x.length - 1, Math.ceil(q * x.length) - 1)];
const say = (what: string, wall: number[], c: number[]) => console.log(`${what}: wall p50 ${pct(wall, 0.5).toFixed(1)} p95 ${pct(wall, 0.95).toFixed(1)} max ${Math.max(...wall).toFixed(1)} ms; cpu p50 ${pct(c, 0.5).toFixed(1)} p95 ${pct(c, 0.95).toFixed(1)} ms`);

/* ---------- the shared line of each company: what would be stored ---------- */
const FNS: (string | null)[] = [null, ...(FUNCTIONS as readonly string[])];
interface Base { ids: string[]; facts: import("../lib/idealClient").FitFacts[]; fact: number[]; firm: number[]; /** By function: 0 no role, 1 another's, 2 a leader's of the function; +4 it counts as hiring. */ role: number[][]; /** By function: the role's title, as a number (the stored line would hold the place it names, nothing else). */ title: number[][]; titles: string[] }
function baseOf(cs: readonly CompanyRec[]): Base {
  const infos = PM.deriveAll(cs as CompanyRec[]);
  const at = new Map<string, number>();
  const facts: Base["facts"] = [];
  const fact = cs.map((c) => {
    const f = PM.coFitFacts(c);
    const k = JSON.stringify(f);
    let n = at.get(k);
    if (n === undefined) at.set(k, (n = facts.push(f) - 1));
    return n;
  });
  const role = FNS.map((fn) => infos.map((i) => ((o) => (o ? (o.mine ? 2 : 1) + (CR.hiringRole(i, { function: fn } as Me) ? 4 : 0) : 0))(UM.openRole(i, fn))));
  const titles: string[] = [""];
  const tAt = new Map<string, number>([["", 0]]);
  const title = FNS.map((fn) => infos.map((i) => {
    const x = PM.shown(UM.openRole(i, fn)?.e.cells.role) ?? "";
    let n = tAt.get(x);
    if (n === undefined) tAt.set(x, (n = titles.push(x) - 1));
    return n;
  }));
  // A world of few kinds would flatter the time: each kind again under numbers of its own, KINDS in all.
  const kinds = facts.length;
  if (KINDS > kinds) {
    for (let f = kinds; f < KINDS; f++) facts.push(facts[f % kinds]);
    fact.forEach((f, k) => (fact[k] = f + kinds * (k % Math.floor(KINDS / kinds))));
  }
  return { title, titles, ids: cs.map((c) => c.id), facts, fact, firm: cs.map((c) => (PM.isFirm(c) ? 1 : 0)), role };
}
/* ---------- a member's lists from it ---------- */
const [GOOD, HIRE, OWN, CLIENT, ROLE, FITS, FOLLOWED, HIDDEN, SAVED, OPEN, WAYS, WARM, LOCKED_WAY] = Array.from({ length: 13 }, (_, i) => 1 << i);
type Typed = { fact: Int32Array; firm: Uint8Array; role: Uint8Array[]; title: Int32Array[]; at: Map<string, number>; rank: Float64Array };
function lists(b: Base, t: Typed, me: Me, own: Set<string>, x: import("../lib/list/targets").ListInput, followed: Set<string>, locked: Uint8Array) {
  const n = b.ids.length;
  const order = new Int32Array(n);
  const marks = new Uint16Array(n);
  const counted = CR.countedFn(me.function ?? null);
  const fnAt = Math.max(0, FNS.indexOf(me.function ?? null));
  const role = t.role[fnAt];
  const title = t.title[fnAt];
  const geo = b.titles.map((x) => roleGeoOk(x || null, me.icp?.countries));
  const hasIcp = !PM.icpEmpty(me.icp);
  const nf = b.facts.length;
  const fOrder = new Int32Array(nf);
  const fBits = new Uint8Array(nf);
  for (let f = 0; f < nf; f++) {
    const pf = IC.practiceFit(me.icp, b.facts[f]);
    fOrder[f] = IC.fitOrder(pf);
    // Every criterion there is, met (icpMatch), and what the hiring rule asks of the facts (hiringFit).
    fBits[f] = (UM.isGoodFit({ band: pf.band, client: null }) ? 1 : 0) | (hasIcp && matchOf(me, f) ? 2 : 0) | (CR.hiringFit(me.icp, b.facts[f]) === "fit" ? 4 : 0);
  }
  for (let k = 0; k < n; k++) {
    const f = t.fact[k];
    const r = role[k];
    const p = fBits[f];
    let m = p & 1 ? GOOD : 0;
    if (p & 2 && !t.firm[k]) m |= FITS;
    if (r) {
      m |= ROLE;
      if (p & 4 && (!counted || (r & 3) === 2) && !t.firm[k] && r & 4 && geo[title[k]]) m |= HIRE;
    }
    order[k] = fOrder[f];
    marks[k] = m;
  }
  const mark = (ids: Iterable<string>, bit: number) => {
    for (const id of ids) {
      const k = t.at.get(id);
      if (k !== undefined) marks[k] |= bit;
    }
  };
  for (const c of me.clients ?? []) {
    const k = t.at.get(c.id);
    if (k !== undefined) (marks[k] = (marks[k] & ~GOOD) | CLIENT), (order[k] = -1);
  }
  mark(own, OWN);
  mark(followed, FOLLOWED);
  mark(me.ui3Hidden ?? [], HIDDEN);
  mark(me.ui3Saved ?? [], SAVED);
  mark(x.open, OPEN);
  for (const id in x.counts ?? {}) if (x.counts![id].n) mark([id], WAYS);
  for (const w of x.warm ?? []) if (UM.isWarm(w)) mark([w.id], WARM);
  for (const id of x.lockedAt ?? []) if (locked[t.at.get(id) ?? n]) mark([id], LOCKED_WAY);
  // One number a company says its whole place, so the sort compares numbers alone.
  const isOpp = (m: number) => !(m & (HIDDEN | CLIENT | OWN)) && (!!(m & HIRE) || (!!(m & GOOD) && !!(m & (WAYS | WARM | LOCKED_WAY))));
  const all: number[] = [];
  const opps: number[] = [];
  const saved: number[] = [];
  const watching: number[] = [];
  for (let k = 0; k < n; k++) {
    const m = marks[k];
    if (!(m & HIDDEN)) all.push(k);
    if (isOpp(m)) opps.push(k);
    if (m & OPEN || (m & SAVED && !(m & OWN))) saved.push(k);
    if (m & FOLLOWED) watching.push(k);
  }
  const rank = t.rank;
  const ways = (k: number) => (marks[k] & WAYS ? x.counts![b.ids[k]].n : 0);
  const sort = (xs: number[], by: (a: number, b: number) => number) => Uint32Array.from(xs.sort((p, q) => by(p, q) || p - q));
  return {
    order, marks,
    lists: {
      all: sort(all, (p, q) => order[q] - order[p] || (marks[q] & ROLE) - (marks[p] & ROLE) || rank[p] - rank[q]),
      opps: sort(opps, (p, q) => order[q] - order[p] || (marks[q] & HIRE) - (marks[p] & HIRE) || ways(q) - ways(p) || rank[p] - rank[q]),
      saved: Uint32Array.from(saved), watching: Uint32Array.from(watching),
    },
  };
}
let sample: CompanyRec[] = [];
const matchOf = (me: Me, f: number) => PM.icpMatch(me.icp, sample[f]) === "match";

const plans: [string, string][] = [];
const st = await T.loadState();
for (const m of W.ACTIVE) {
  const v = await T.buildView(m.token);
  const hidden = v.companies.filter((c) => c.hidden).length;
  if (!plans.some(([k]) => k === (hidden ? "locked" : "open"))) plans.push([hidden ? "locked" : "open", m.token]);
  if (plans.length === 2) break;
}
console.log(`${N} companies, ${MEMBERS} members a plan, load ${loadavg()[0].toFixed(1)}, node ${process.version}, writes ${st ? "ok" : ""}`);
for (const [plan, token] of plans) {
  const v = await T.buildView(token);
  const cs = v.companies;
  const infos = PM.deriveAll(cs);
  const own = new Set<string>([...infos.filter((i) => i.engs.some((e) => e.yours)).map((i) => i.c.id)]);
  const c0 = cpu();
  const b = baseOf(cs);
  const made = cpuMs(c0);
  sample = [];
  b.fact.forEach((f, k) => (sample[f] ??= cs[k]));
  // A copy each for the kinds made up above, so no answer kept with a record is shared between them.
  const real = sample.filter(Boolean);
  for (let f = 0; f < b.facts.length; f++) sample[f] ??= { ...real[f % real.length] };
  const text = JSON.stringify(b);
  const c1 = cpu();
  const back = JSON.parse(text) as Base;
  const t: Typed = { fact: Int32Array.from(back.fact), firm: Uint8Array.from(back.firm), role: back.role.map((x) => Uint8Array.from(x)), title: back.title.map((x) => Int32Array.from(x)), at: new Map(back.ids.map((id, k) => [id, k])), rank: rankOf(cs) };
  const read = cpuMs(c1);
  console.log(`== ${plan}: made ${made.toFixed(0)} ms, ${(text.length / 1e6).toFixed(2)} MB (${(gzipSync(text).length / 1e6).toFixed(2)} gzip), read back and ranked ${read.toFixed(0)} ms, ${b.facts.length} kinds of facts, ${cs.filter((c) => c.hidden).length} locked`);
  const followed = new Set(cs.filter((c) => c.following).map((c) => c.id));
  const locked = Uint8Array.from([...cs.map((c) => (c.hidden ? 1 : 0)), 0]);
  const wall: number[] = [];
  const c: number[] = [];
  let wrong = 0;
  for (let i = 0; i < MEMBERS; i++) {
    const o = (k: keyof typeof IC.ICP_OPTIONS) => some((IC.ICP_OPTIONS[k] ?? []) as string[], 4);
    const icp = { industries: o("industries"), employees: o("employees"), revenue: o("revenue"), countries: some(["United States", "Canada"], 2) } as unknown as Me["icp"];
    const ids = b.ids;
    const me: Me = { ...v.me!, function: pick(FUNCTIONS as readonly string[]), icp, ui3Saved: some(ids, 20), ui3Hidden: some(ids, 20), clients: some(ids, 5).map((id) => ({ ...(v.me!.clients?.[0] ?? {}), id })) } as Me;
    const inPipe = new Set(some(ids, 30));
    const x = { counts: Object.fromEntries(some(ids, 900).map((id) => [id, { n: int(4), first: 0 }])), warm: some(ids, 300).map((id) => ({ id, via: "Someone", src: "linkedin" })) as never, lockedAt: some(ids, 300), inPipe, open: new Set([...inPipe].filter(() => rnd() < 0.6)) };
    const mine = new Set([...own, ...(me.clients ?? []).map((q) => q.id)]);
    const w0 = performance.now();
    const cc = cpu();
    const got = lists(b, t, me, mine, x, followed, locked);
    wall.push(performance.now() - w0);
    c.push(cpuMs(cc));
    const want = L.memberList(cs, me, x, null);
    const same = (["all", "opps", "saved", "watching"] as const).every((k) => Buffer.from(got.lists[k].buffer).equals(Buffer.from(want.lists[k].buffer)));
    if (!same) {
      if (!wrong++) for (let k = 0; k < cs.length; k++) if (got.order[k] !== want.order[k] || got.marks[k] !== want.marks[k]) { console.log("  first difference", k, got.order[k], want.order[k], got.marks[k].toString(2), want.marks[k].toString(2)); break; }
    }
  }
  say("a member's lists", wall, c);
  console.log(`same lists as the page's index: ${MEMBERS - wrong} of ${MEMBERS}`);
}
process.exit(0);
