/**
 * Rows on file that are no company (lib/notCompanies.ts, lib/companyNet.ts; Dec 25, 2026): counted at every start, set aside
 * only with RN_NAMES_ASIDE=1. On a made-up list of 26,000 companies with 2,100 wrong ones (scripts/names-world.mts): what the
 * pass counts, how long it holds the thread, that it writes nothing of its own accord and that a second start changes no byte.
 * Then on a small one, each start a process of its own (this file, run again with NAMES_STEP): the list with the switch off,
 * on, on again and off again; what a member has at such a row; what is given back; what Add does with such a name.
 * No network, no server.
 *
 *   npx tsx scripts/test-names-aside.mts
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { namesWorld } from "./names-world.mts";

const SMALL = 0.05;
const sha = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
const step = process.env.NAMES_STEP;
/** Which row each member has something at, or paid for. The world is the same in every process, so its ids are too. */
function rowsOf(w: ReturnType<typeof namesWorld>) {
  const { round, sale, label, words, copy, standin, plain, line, unread } = w.at;
  return {
    followed: round[0], followedFree: round[1], noted: round[2], deal: round[3], dealFree: round[4], dealTrial: round[5], seat: round[6], person: round[7], fact: round[8], notFit: round[9],
    paidOnly: round[10], untouched: round[11],
    scanSeat: sale[0], buyersSite: sale[1], paidSale: sale[2],
    ownSite: label[0], future: label[1],
    wordsFollowed: words[0], wordsPaid: words[1],
    copyDeal: copy[0], copyFree: copy[1], copySite: copy[2],
    standinSeat: standin[0], standinOpened: standin[1], standinFree: standin[2],
    paidEmpty: plain[0], paidSeat: plain[1], paidFact: plain[2], paidBack: plain[3], openedFree: plain[4],
    line: line[0], unread: unread[0],
    // On an investor's page since two days ago.
    newPlain: plain[6], newWords: words[2], newSale: sale[3], newCopy: copy[3],
  };
}

if (step) {
  const said: string[] = [];
  const say = console.log;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
  console.error = (...a: unknown[]) => void said.push(`ERROR ${a.join(" ")}`);
  const T = await import("../lib/table");
  const { pubId, graph } = T.tableInternals;
  const w = namesWorld(SMALL);
  const at = rowsOf(w);
  const seed = await T.loadSeed();
  const s0 = await T.loadState();
  const out: Record<string, unknown> = {};
  /** The state as it is served, without what every start writes of its own. */
  const plainState = (s: unknown) => {
    const { rev: _rev, ...rest } = s as Record<string, unknown>;
    return rest;
  };
  out.state = sha(plainState(s0));
  const g = graph(seed, s0);
  const list = [...g.companies.values()].map((c) => [c.id, c.name]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  out.list = sha(list);
  out.size = list.length;
  out.names = Object.fromEntries(Object.entries(at).map(([k, id]) => [k, g.companies.get(id)?.name ?? null]));
  out.kinds = Object.fromEntries(Object.entries(w.at).map(([k, ids]) => [k, ids.filter((id) => g.companies.has(id)).length]));
  out.dirty = Object.entries(w.clean).filter(([id, name]) => g.companies.has(id) && g.companies.get(id)!.name !== name).length;
  out.seats = g.engagements.size;
  {
    // An old link to a second row of a company (app/page.tsx), to a row that is no company, and to a company.
    const to = await T.realCompany(pubId(at.copyFree));
    out.links = [to ? [...g.companies.keys()].some((id) => pubId(id) === to) && !g.companies.has(at.copyFree) : null, await T.realCompany(pubId(at.untouched)), await T.realCompany(pubId(at.wordsPaid))];
  }
  const Gr = await import("../lib/investors/graph");
  const twin = (id: string) => [...g.companies.values()].find((c) => c.name === w.clean[id] || (s0.companies.find((x) => x.id === id)?.name ?? "").includes(` ${c.name} `))?.id;
  out.backers = { row: Gr.backersOf(s0.investors, at.copyFree).length, twin: Gr.backersOf(s0.investors, twin(at.copyFree) ?? "").length, untouched: Gr.backersOf(s0.investors, at.untouched).length };
  out.portfolio = Gr.portfolioSize?.(s0.investors) ?? null;
  const Sig = await import("../lib/radar/signals");
  const { isInvestorKind } = await import("../lib/radar/types");
  const nameById = new Map([...g.companies.values()].map((c) => [c.id, c.name]));
  out.deals = Sig.detectSignals(seed, s0, Date.now() - 7 * 86_400_000, Date.now()).filter((x) => isInvestorKind(x.kind)).map((x) => [Object.entries(at).find(([, id]) => id === x.companyId)?.[0] ?? x.companyId, nameById.get(x.companyId) === (w.clean[x.companyId] ?? nameById.get(x.companyId))]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
  out.credits = Object.fromEntries(seed.members.map((m) => [m.id, T.tableInternals.balance(s0, m.id)]));
  out.back = s0.ledger.filter((l) => l.reason === "refund" && l.why === "empty").map((l) => [l.memberId, Object.entries(at).find(([, id]) => l.ref.startsWith(`${id}.`))?.[0] ?? l.ref, l.delta]);
  out.unlocks = Object.fromEntries(Object.entries(at).map(([k, id]) => [k, s0.unlocks[`${id}.identity`] ?? []]));
  if (process.env.NAMES_TOUCH) {
    const did: Record<string, string> = {};
    const act = async (k: string, token: string, a: unknown) => {
      did[k] = await T.perform(token, a as never).then((r) => r.message || "ok", (e: Error) => `REFUSED ${e.message}`);
    };
    const [free, trial, pro] = ["tok-names-free-0001", "tok-names-trial-0001", "tok-names-pro-0001"];
    const nameOf = (id: string) => (s0.companies.find((c) => c.id === id) ?? { name: seed.companies.find((c) => c.id === id)!.fields.name! }).name!;
    const seat = (holder: string) => ({ newEngagement: true, operatorMemberId: "me", engagementFields: { operator: holder, role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2026-04", status: "Active" } });
    const [vera, marcus, renee] = seed.members.map((m) => m.name);
    /** On Free and the trial a company is opened before it goes on the list of targets. */
    const open = (id: string) => ({ type: "unlock", entity: "company", id: pubId(id), field: "identity" });
    await act("followed", pro, { type: "follow", companyId: pubId(at.followed), on: true });
    await act("followedFree", free, { type: "follow", companyId: pubId(at.followedFree), on: true });
    await act("noted", pro, { type: "companyNote", op: "add", companyId: pubId(at.noted), text: "Met them at the harbour show" });
    await act("deal", pro, { type: "pipeline.add", companyIds: [pubId(at.deal)] });
    await act("openFree", free, open(at.dealFree));
    await act("openTrial", trial, open(at.dealTrial));
    await act("dealFree", free, { type: "pipeline.add", companyIds: [pubId(at.dealFree)] });
    await act("dealTrial", trial, { type: "pipeline.add", companyIds: [pubId(at.dealTrial)] });
    await act("seat", trial, { type: "add", company: nameOf(at.seat), ...seat(marcus) });
    await act("person", pro, { type: "addPerson", companyId: pubId(at.person), person: { name: "Kim Poe", title: "CEO" } });
    await act("fact", pro, { type: "fill", entity: "company", id: pubId(at.fact), field: "industry", value: "SaaS" });
    await act("notFit", pro, { type: "radarOut", companyId: pubId(at.notFit), op: "out", reason: "size" });
    await act("buyersSite", pro, { type: "add", company: nameOf(at.buyersSite), ...seat(renee) });
    await act("ownSite", pro, { type: "add", company: nameOf(at.ownSite), ...seat(renee) });
    await act("wordsFollowed", pro, { type: "follow", companyId: pubId(at.wordsFollowed), on: true });
    await act("copyDeal", pro, { type: "pipeline.add", companyIds: [pubId(at.copyDeal)] });
    await act("standinSeat", pro, { type: "add", company: nameOf(at.standinSeat), ...seat(renee) });
    // A company of their own under words the net knows: taken as typed, and theirs.
    await act("addScrap", trial, { type: "add", company: "Growth, 2024", ...seat(marcus) });
    await act("addLabel", free, { type: "add", company: "Company profile", ...seat(vera) });
    await act("addNobody", pro, { type: "add", company: "Client under NDA", ...seat(renee) });
    out.did = did;
    // A part of the state nobody has thought of yet that names a row by its public id.
    await T.tableInternals.mutate((d) => void ((d as unknown as Record<string, unknown>).someNewPart = { mem_pro: { on: [`${pubId(at.future)}.tag`] } }), { durable: true });
  }
  if (process.env.NAMES_SAVE) {
    await T.tableInternals.mutate((d) => void (d.seen = { ...d.seen, mem_free: "2026-12-24T00:00:00.000Z" }), { durable: true });
    out.state = sha(plainState(await T.loadState()));
    out.whole = JSON.parse(readFileSync(path.join(process.env.RN_DATA_DIR!, "intel.json"), "utf8")).companies.length;
  }
  if (process.env.NAMES_ADD) {
    // With the switch on the scrap is off the list: a member who types that very name gets a company of their own.
    const r = await T.perform("tok-names-pro-0001", { type: "add", company: s0.companies.find((c) => c.id === at.untouched)!.name, newEngagement: true, operatorMemberId: "me", engagementFields: { operator: seed.members[2].name, role: "Fractional CMO", function: "Marketing", type: "Fractional", start: "2026-05", status: "Active" } } as never).then((x) => x.message || "ok", (e: Error) => `REFUSED ${e.message}`);
    const s1 = await T.loadState();
    out.added = [r.startsWith("REFUSED") ? r : "taken", s1.companies.filter((c) => c.name === s0.companies.find((x) => x.id === at.untouched)!.name).map((c) => c.by)];
    const g1 = graph(seed, s1);
    out.addedShown = [...g1.companies.values()].filter((c) => c.name === s0.companies.find((x) => x.id === at.untouched)!.name).length;
  }
  out.said = said.filter((l) => /^companies: not a company|names pass|ERROR/.test(l));
  say(JSON.stringify(out));
  process.exit(0);
}

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const { copyOf, lookSteps, namesLine, oddCounts, portfolioName, settle, unsettle } = await import("../lib/notCompanies");
type State = Parameters<typeof lookSteps>[1];
type Seed = Parameters<typeof lookSteps>[0];
const pub = (id: string) => `${id[0]}_${createHash("sha256").update(id).digest("hex").slice(0, 12)}`;
/** A look over a state, with the longest it held the thread. */
function look(seed: Seed, s: State) {
  const steps = lookSteps(seed, s, pub);
  let longest = 0;
  let slices = 0;
  const from = performance.now();
  for (;;) {
    const a = performance.now();
    const r = steps.next();
    longest = Math.max(longest, performance.now() - a);
    slices++;
    if (r.done) return { look: r.value, longest, slices, all: performance.now() - from };
  }
}
/** Any write anywhere below throws. */
function freeze<T>(x: T): T {
  if (x && typeof x === "object" && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) freeze(v);
  }
  return x;
}
const EMPTY = { members: [], engagements: [], contacts: [], unlocks: {}, ledger: [], flags: {}, values: {}, follows: {}, profiles: {} };
/** A world's state with what the checks add, as plain data. */
const stateOf = (w: ReturnType<typeof namesWorld>, more: object = {}) => ({ ...structuredClone(EMPTY), ...structuredClone(w.state), ...more }) as unknown as State;

/* ---------- 1. a list the size of the real one ---------- */

console.log("\n1. 26,000 rows, 2,100 of them wrong");
{
  const w = namesWorld();
  const seed = w.seed as unknown as Seed;
  const s = stateOf(w);
  const before = JSON.stringify(s);
  freeze(s);
  freeze(seed);
  const runs = [look(seed, s), look(seed, s), look(seed, s)];
  const l = runs[0].look;
  const longest = Math.min(...runs.map((r) => r.longest));
  console.log(`      ${(w.seed.companies.length + s.companies.length).toLocaleString("en-US")} rows; the look: ${Math.round(Math.min(...runs.map((r) => r.all)))} ms in ${runs[0].slices} slices, ${Math.round(longest)} ms the longest`);
  const { goes, there, kept } = oddCounts(l.rows);
  eq("each kind is counted, and nothing else", [goes.sale, goes.round, goes.label, goes.line, goes.ticker, goes.words, goes.copy, goes.standin, l.byOthers, there, kept], [w.want.sale, w.want.round, w.want.label, w.want.line, w.want.ticker, w.want.words, w.want.copy, w.want.standin, w.want.byOthers, 0, 0]);
  eq("  1,000 that are no company and 1,100 with a page's words", [goes.sale + goes.round + goes.label + goes.line + goes.ticker, goes.words + goes.copy], [1000, 1100]);
  const wrong = new Set(l.rows.map((r) => r.id));
  const right = [...w.at.plain, ...w.at.unread, ...w.at.others, ...w.seed.companies.map((c) => c.id).filter((id) => !w.at.standin.includes(id))];
  eq(`  none of the ${right.length.toLocaleString("en-US")} others is touched`, right.filter((id) => wrong.has(id)).length, 0);
  eq("  every name without the page's words is the company's own", l.rows.filter((r) => r.kind === "words" && r.now !== w.clean[r.id]).map((r) => [r.name, r.now]), []);
  check("looking writes nothing", JSON.stringify(s) === before);
  check("a slice holds the thread for less than 150 ms", longest < 150, longest);
  const live = JSON.parse(before) as State;
  const t0 = performance.now();
  const did = settle(live, l, "2026-12-25T00:00:00.000Z");
  const ms = performance.now() - t0;
  console.log(`      setting aside: ${Math.round(ms)} ms`);
  check("putting it into effect takes less than 150 ms", ms < 150, ms);
  eq("with the switch on 1,124 rows are set aside: 1,000 that are no company, 120 copies, 4 stand-ins", did.marked, 1124);
  eq("  and none is taken off the file", live.companies.length, s.companies.length);
  const after = JSON.stringify(live);
  const twice = settle(live, look(seed, live).look, "2026-12-26T00:00:00.000Z");
  check("a second start changes nothing, to the byte", JSON.stringify(live) === after && Object.values(twice).every((n) => n === 0), twice);
  check("taking the switch away leaves the state as it was, to the byte", unsettle(live) && JSON.stringify(live) === before);
  check("  and says nothing changed the time after", !unsettle(live));
  // What our own page reader wrote of a row is no member's. A client in a member's Money is.
  const round = l.rows.find((r) => r.kind === "round" && !r.stays)!.id;
  const staysWith = (more: object) => look(seed, stateOf(w, more)).look.rows.find((r) => r.id === round)?.stays ?? null;
  eq("a page fact at a row, or a name taken off, keeps nothing; a client in a member's Money does", [staysWith({ siteFacts: { [round]: {} }, namesOffIds: [round] }), staysWith({ money: { mem_free: { clients: [{ companyId: round }] } } })], [null, "there"]);
}

console.log("\n1b. A bad row beside the real company: what is there stays reachable, what was paid comes back");
{
  const real = "c_real0000001";
  const bad = "c_bad00000001";
  const row = (id: string, name: string, by = "portfolio") => ({ id, name, by, at: "2026-12-20T00:00:00.000Z" });
  const val = (value: string, by = "portfolio") => ({ value, by, at: "2026-12-20T00:00:00.000Z", status: "live" });
  const seed = { members: [{ id: "mem_a" }], companies: [{ id: real, fields: { name: "Alder Pump" } }], engagements: [], contacts: [] } as unknown as Seed;
  const run = (name: string, more: Record<string, unknown> = {}) => {
    const s = { ...structuredClone(EMPTY), companies: [row(bad, name)], ...more } as unknown as State;
    const did = settle(s, look(seed, s).look, "2026-12-28T00:00:00.000Z");
    const c = s.companies[0];
    const again = settle(s, look(seed, s).look, "2026-12-29T00:00:00.000Z");
    return { s, did, c, shown: portfolioName(c), again: again.marked + again.back + again.named + again.refunds };
  };
  for (const name of ["View Alder Pump company page", "Visit Alder Pump website", "Read more about Alder Pump", "Logo of Alder Pump", "Learn more: Alder Pump", "View Alder Pump Site"]) {
    const r = run(name);
    eq(`"${name}", nothing there: a copy of the real one, and a second start changes nothing`, [r.c.aside?.kind, r.c.aside?.to, r.again], ["copy", real, 0]);
    const there = {
      "a member's fact": { values: { [`${bad}.industry`]: val("SaaS", "mem_a") } },
      "a member's seat": { engagements: [{ id: "e_seat0000001", companyId: bad, by: "mem_a", at: "2026-12-20" }] },
      "a person": { contacts: [{ id: "p_kim00000001", companyId: bad, by: "mem_a", at: "2026-12-20" }] },
      "a pipeline entry": { pipeline: { mem_a: { deals: { [pub(bad)]: { stage: "target" } } } } },
    };
    const kept = Object.entries(there).map(([what, more]) => [what, run(name, more)] as const);
    eq("  with a fact, a seat, a person or a pipeline entry there: the row stays, as Alder Pump", kept.filter(([, x]) => x.c.aside || x.shown !== "Alder Pump" || x.again).map(([what, x]) => [what, x.c.aside, x.shown]), []);
    const paid = run(name, { unlocks: { [`${bad}.identity`]: ["mem_a"] }, ledger: [{ memberId: "mem_a", delta: -3, reason: "unlock", ref: `${bad}.identity`, at: "2026-12-21" }] });
    eq("  paid for: a copy, and its 3 credits are back, once", [paid.c.aside?.to, paid.did.credits, paid.s.ledger.reduce((n, l) => n + l.delta, 0), paid.again], [real, 3, 0, 0]);
  }
  const site = (name: string, value: string) => run(name, { values: { [`${bad}.website`]: val(value) } });
  eq("a name whose own website says it whole keeps it", ["visitalderpump.com", "alderpumplogo.com"].map((v, i) => site(["Visit Alder Pump", "Alder Pump Logo"][i], v)).map((x) => [x.c.aside, portfolioName(x.c, x.s.values[`${bad}.website`].value)]), [[undefined, "Visit Alder Pump"], [undefined, "Alder Pump Logo"]]);
  const lonely = ["Visit Alder Pump", "Open Alder Pump", "Discover Alder Pump", "Alder Pump Site", "Alder Pump Logo", "Alder Pump Website"];
  eq("one page word, no website, and the rest of the name on file: two companies, nothing written", lonely.map((n) => run(n)).filter((x, i) => x.c.aside || x.c.clean || x.shown !== lonely[i] || x.did.marked + x.did.named + x.did.refunds + x.again), []);
  const listed = look(seed, { ...structuredClone(EMPTY), companies: [row(bad, "Open Alder Pump")] } as unknown as State).look;
  eq("  it is only listed, for an admin, and the start's line counts it", [listed.rows, / left as they are for an admin to look at 1,/.test(namesLine(listed, true))], [[{ id: bad, name: "Open Alder Pump", kind: "words", now: "Alder Pump", stays: "unsure" }], true]);
  eq("  its website is the rest of the name: a copy", site("Visit Alder Pump", "alderpump.com").c.aside?.to, real);
  eq("  its website has the full name, or something else: the name stays", ["shop.openalderpump.com", "openalderpumphq.com", "alder.com", "bigbarn.com"].map((v) => site("Open Alder Pump", v)).filter((x) => x.c.aside || x.c.clean), []);
  eq("a link to the copy leads to the real one, and a link to any other row nowhere", (() => {
    const { s } = run("View Alder Pump company page");
    const at = [copyOf(s, (id) => id === bad), copyOf(s, (id) => id === real)];
    unsettle(s);
    return [...at, copyOf(s, (id) => id === bad)];
  })(), [real, null, null]);
  const lone = site("Copperfen Site", "copperfen.com");
  eq("  its website says who it is: that name, and no change the time after", [portfolioName(lone.c, "copperfen.com"), lone.c.aside, lone.again], ["Copperfen", undefined, 0]);
  unsettle(lone.s);
  eq("  the switch off: the row is under the name on file", [lone.c.name, !!lone.s.flags.namesAside], ["Copperfen Site", false]);
}

/* ---------- 2. the starts, each a process of its own ---------- */

console.log("\n2. The starts: off, on, on again, off again");
const dir = mkdtempSync(path.join(tmpdir(), "rn-names-"));
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const w = namesWorld(SMALL);
const at = rowsOf(w);
{
  const paid = (memberId: string, id: string, credits = 3) => ({ memberId, delta: -credits, reason: "unlock", ref: `${id}.identity`, at: ago(9) });
  const state = {
    ...w.state,
    engagements: [
      // A hire the scan read at a row that is a sale note: a seat is there, so the row stays.
      { id: "e_scan1x0001", companyId: at.scanSeat, by: "scan", at: ago(8) },
      { id: "e_scan2x0001", companyId: at.paidSeat, by: "scan", at: ago(8) },
    ],
    contacts: [],
    values: {
      ...(w.state.values as object),
      "e_scan1x0001.function": { value: "Marketing", by: "scan", at: ago(8), status: "live" }, "e_scan1x0001.status": { value: "Active", by: "scan", at: ago(8), status: "live" },
      "e_scan2x0001.function": { value: "Marketing", by: "scan", at: ago(8), status: "live" }, "e_scan2x0001.status": { value: "Active", by: "scan", at: ago(8), status: "live" },
      [`${at.paidFact}.industry`]: { value: "SaaS", by: "scan", at: ago(8), status: "live" },
      // The link on a sale note's card is the buyer's. The one on a label's card is the company's own.
      [`${at.buyersSite}.website`]: { value: "bigbarn.example", by: "portfolio", at: ago(8), status: "live" },
      [`${at.ownSite}.website`]: { value: "seafernkilns.example", by: "portfolio", at: ago(8), status: "live" },
    },
    unlocks: Object.fromEntries([
      ...[at.paidOnly, at.paidSale, at.paidEmpty, at.paidSeat, at.paidFact, at.paidBack, at.wordsPaid, at.openedFree].map((id) => [`${id}.identity`, ["mem_free"]]),
      [`${at.standinOpened}.identity`, ["mem_free"]],
    ]),
    ledger: [
      paid("mem_free", at.paidOnly), paid("mem_free", at.paidSale), paid("mem_free", at.paidEmpty), paid("mem_free", at.paidSeat), paid("mem_free", at.paidFact), paid("mem_free", at.wordsPaid), paid("mem_free", at.standinOpened),
      // Paid and given back once already, and opened for nothing.
      paid("mem_free", at.paidBack), { memberId: "mem_free", delta: 3, reason: "refund", ref: `${at.paidBack}.identity`, at: ago(4), why: "wrong" },
      { memberId: "mem_free", delta: 0, reason: "unlock", ref: `${at.openedFree}.identity`, at: ago(3), why: "free" },
      paid("mem_pro", at.paidSale),
      // Someone whose account is gone: nobody to give it to.
      paid("mem_gone", at.paidOnly),
    ],
    seen: Object.fromEntries(w.seed.members.map((m) => [m.id, ago(1)])),
    profiles: Object.fromEntries(w.seed.members.map((m) => [m.id, { function: "Marketing", onboarded: true }])),
    billing: {
      members: {
        mem_free: { trialStartedAt: ago(30), trialEndsAt: ago(16) },
        mem_trial: { trialStartedAt: ago(3), trialEndsAt: ago(-11) },
        mem_pro: { proUntil: ago(-20), interval: "month", paidSince: ago(40), subscriptionId: "sub_pro" },
      },
      events: [], payments: [], ended: [],
    },
  };
  for (const f of Object.values((w.state.investors as { firms: Record<string, { companies: { companyId: string; base?: true; firstSeen: string }[] }> }).firms))
    for (const h of f.companies) if ([at.newPlain, at.newWords, at.newSale, at.newCopy].includes(h.companyId)) delete h.base, (h.firstSeen = ago(2));
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(w.seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
}
type Start = {
  state: string; list: string; size: number; names: Record<string, string | null>; kinds: Record<string, number>; dirty: number; seats: number; links: unknown[]; backers: { row: number; twin: number; untouched: number };
  credits: Record<string, number>; back: [string, string, number][]; deals: [string, boolean][]; unlocks: Record<string, string[]>; did?: Record<string, string>; whole?: number; said: string[]; added?: unknown; addedShown?: number;
};
function start(name: string, env: Record<string, string> = {}): Start {
  const keep = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RN_|STRIPE_|DATABASE_URL|RESEND_)/.test(k)));
  const r = spawnSync("npx", ["tsx", new URL(import.meta.url).pathname], {
    encoding: "utf8",
    timeout: 180_000,
    env: {
      ...keep, NAMES_STEP: name, RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "names-aside-test-id-secret", RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0",
      RN_ADMIN_EMAILS: "dana@example.com", RN_PUBLIC_URL: "https://post.example.com", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_names", STRIPE_WEBHOOK_SECRET: "whsec_test_names", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", RN_INVESTORS: "1",
      ...env,
    } as NodeJS.ProcessEnv,
  });
  const last = r.stdout.trim().split("\n").at(-1) ?? "";
  if (!last.startsWith("{")) {
    console.log(`FAIL  the start "${name}" did not answer\n${r.stdout.slice(-1500)}\n${r.stderr.slice(-1500)}`);
    process.exit(1);
  }
  return JSON.parse(last) as Start;
}
const ON = { RN_NAMES_ASIDE: "1" };
const total = w.seed.companies.length + (w.state.companies as unknown[]).length;

const first = start("first", { NAMES_TOUCH: "1" });
eq("the switch off: every row is on the list, under the name it has on file", [first.size, first.names.untouched, first.names.wordsFollowed], [total, (w.state.companies as { id: string; name: string }[]).find((c) => c.id === at.untouched)!.name, (w.state.companies as { id: string; name: string }[]).find((c) => c.id === at.wordsFollowed)!.name]);
check("  the start says what it would do, in counts, and that it did nothing", first.said.length === 1 && /^companies: not a company set aside \d+ \(sale notes \d+, rounds \d+, labels \d+, what it does \d+, tickers \d+\), names tidied \d+, same company on file already \d+, kept because a seat or a member is there \d+, added by portfolio \d+, by others 2, credits given back 15; paid unlocks on rows set aside 3 \(9 credits\), on rows with nothing on file 2 \(6 credits\), stand-ins set aside 3, left as they are for an admin to look at 0, kept by an admin 0 \(counted only, nothing changed: RN_NAMES_ASIDE=1 sets them aside\)$/.test(first.said[0]), first.said);
check("  no name is in that line", !w.seed.companies.slice(0, 50).some((c) => first.said[0]?.includes(c.fields.name)) && !/Acquired by|Series|View/.test(first.said[0] ?? ""));
eq("every member's step went through", Object.entries(first.did ?? {}).filter(([, m]) => m.startsWith("REFUSED")), []);

const off = start("off", { NAMES_SAVE: "1" });
const on = start("on", { ...ON, NAMES_SAVE: "1" });
const onAgain = start("on again", ON);
const back = start("off again", { NAMES_SAVE: "1" });
const onFile = (id: string) => (w.state.companies as { id: string; name: string }[]).find((c) => c.id === id)?.name ?? w.seed.companies.find((c) => c.id === id)!.fields.name;
const asOnFile = (xs: readonly (keyof typeof at)[], r: Start) => xs.filter((k) => r.names[k] !== onFile(at[k]));

const count = on.said[0] ?? "";
check("the switch on: the line says what was set aside", on.said.length === 1 && !/counted only/.test(count) && /credits given back 15; paid unlocks on rows set aside 3 \(9 credits\), on rows with nothing on file 2 \(6 credits\)/.test(count), on.said);
const gone = off.size - on.size;
const said = (re: RegExp) => Number(re.exec(count)?.[1] ?? NaN);
eq("  its numbers are the rows that left the list", said(/set aside (\d+) \(sale/) + said(/on file already (\d+)/) + said(/stand-ins set aside (\d+)/), gone);
eq("no sale note, round, label, ticker or line nobody has anything at is on the list", [on.names.untouched, on.names.paidOnly, on.names.paidSale, on.names.line, on.names.copyFree, on.names.copySite, on.names.standinFree], [null, null, null, null, null, null, null]);
eq("  a line the reader has not gone over yet is still there", asOnFile(["unread"], on), []);
eq("no name on the list has a page's words", on.dirty, 0);
eq("  the companies nobody's words were on are all there", [on.kinds.plain, on.kinds.others], [w.at.plain.length, w.at.others.length]);
for (const [what, k] of [
  ["Pro, follows it", "followed"], ["Free, follows it", "followedFree"], ["noted it", "noted"], ["Pro, has a deal there", "deal"], ["Free, has a deal there", "dealFree"], ["on the trial, has a deal there", "dealTrial"],
  ["holds a seat there", "seat"], ["added a person there", "person"], ["added a fact there", "fact"], ["said it is not for them", "notFit"],
] as const)
  eq(`a member who ${what.replace(/^(Pro|Free|on the trial), /, "")}${/^(Pro|Free|on)/.test(what) ? ` (${/^on/.test(what) ? "trial" : what.split(",")[0]})` : ""} keeps the row, name and all`, asOnFile([k], on), []);
eq("a row named by a part of the state nobody has written yet stays too", asOnFile(["future"], on), []);
eq("a sale note a hire is filed under stays, for an admin to look at", asOnFile(["scanSeat"], on), []);
eq("  one a member holds a seat at, whose link is the buyer's: it stays, and the buyer's name is not put on it", asOnFile(["buyersSite"], on), []);
eq("a label with the company's own website and a member's seat takes the company's name in place", on.names.ownSite, "Seafernkilns");
eq("a followed company loses the page's words, and is followed as before", on.names.wordsFollowed, w.clean[at.wordsFollowed]);
eq("a second row of a company with a deal on it stays a company of its own, by its clean name", on.names.copyDeal, onFile(at.copyDeal).replace(/^View | company page$/g, ""));
eq("an old link to a second row leads to the company with the switch on, and any other link stays as it is", [off.links, on.links], [[null, null, null], [true, null, null]]);
check("a second row nobody touched goes, and its investor stands at the company", on.backers.row === 0 && on.backers.twin > 0 && off.backers.row === 1, [off.backers, on.backers]);
eq("  a row that is no company has no investor either", [off.backers.untouched, on.backers.untouched], [1, 0]);
eq("a stand-in goes with the hire our import filed under it; one a member holds a seat at or opened stays", [on.names.standinFree, asOnFile(["standinSeat", "standinOpened"], on), off.seats - on.seats], [null, [], 2]);
eq("news of a deal: none is new because of a name, and a sale note tells none", [off.deals.map((d) => d[0]), on.deals], [["newCopy", "newPlain", "newSale", "newWords"], [["newPlain", true], ["newWords", true]]]);

console.log("\n3. What was paid for nothing");
eq("each member has back what they paid for a row that went or has nothing on file, once each", on.back, [["mem_free", "paidOnly", 3], ["mem_free", "paidSale", 3], ["mem_free", "paidEmpty", 3], ["mem_free", "wordsPaid", 3], ["mem_pro", "paidSale", 3]]);
eq("  so their credits are up by just that", [on.credits.mem_free - off.credits.mem_free, on.credits.mem_pro - off.credits.mem_pro, on.credits.mem_trial - off.credits.mem_trial], [12, 3, 0]);
eq("  nothing for one with a seat or a fact, one given back before, one opened for nothing, or a stand-in that stays", on.back.filter(([, k]) => ["paidSeat", "paidFact", "paidBack", "openedFree", "standinOpened"].includes(k)), []);
eq("  what they opened stays open", [on.unlocks.paidEmpty, on.unlocks.wordsPaid], [["mem_free"], ["mem_free"]]);

console.log("\n4. Again, and back");
check("the same start again changes no byte", onAgain.state === on.state && onAgain.list === on.list, [on.state, onAgain.state]);
eq("  and gives nothing back a second time", [onAgain.back.length, onAgain.credits], [on.back.length, on.credits]);
check("  its line counts no credits left to give back", /credits given back 0; paid unlocks on rows set aside 0 \(0 credits\), on rows with nothing on file 0 \(0 credits\)/.test(onAgain.said[0] ?? ""), onAgain.said);
check("the switch taken away: the same rows under the same names as before it", back.list === off.list && back.size === off.size, [back.size, off.size]);
eq("  every row is on file all the time", [on.whole, back.whole], [off.whole, off.whole]);
eq("  what was given back stays with the member", back.credits, on.credits);

console.log("\n5. Add");
eq("the switch off or on, a member's own company is taken as they typed it", ["addScrap", "addLabel", "addNobody"].map((k) => /^REFUSED/.test(first.did?.[k] ?? "REFUSED")), [false, false, false]);
const added = start("add", { ...ON, NAMES_ADD: "1" });
eq("the very words of a row set aside, typed by a member: a company of their own, on the list", [added.added, added.addedShown], [["taken", ["portfolio", "mem_pro"]], 1]);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
