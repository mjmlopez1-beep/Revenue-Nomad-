/**
 * Checks of likeness by the new rule (lib/like.ts, RN_LIKE2), against the older count of shared traits, on 200 made-up
 * companies whose right answers are known: each is made from one of 20 kinds of business (what it sells, to whom), and a
 * company is truly like a client when both are of the same kind. Size, revenue and region are drawn at random, and facts go
 * missing at random, the way they do on file.
 *
 *   npx tsx scripts/test-like2.mts
 */
import type { Cell, CompanyRec, Me } from "../lib/tableTypes";
import { ANY, LIKE_RULE, NO_FACTS, like2On, likePoints, likeWhy, likeness, sameWhat, type LikeFacts } from "../lib/like";
import { EMPTY_FILTERS, applyFilters, decodeFilters, deriveAll, encodeFilters, likeFactsAt, likeParts, likeTest, rowsFor } from "../app/post/model";
import { like2Row, likeFilters, lookalikesFor, profileOf, rankLike, traitChips, withoutTrait } from "../app/post/find/lookalikes";
import { listAct, listsOf, starterLists } from "../app/post/find/lists";
import { likeStep } from "../app/onboard/setupModel";
import { sellsMoreOf, type Answer } from "../lib/sells2/types";
import { RN_INDUSTRIES } from "../lib/tableFields";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};

/* ---------- the rule, one case at a time ---------- */

const f = (x: Partial<LikeFacts>): LikeFacts => ({ ...NO_FACTS, ...x });
const client = f({ sellsTo: ["Restaurants"], what: ["payroll software"], industry: ["SaaS"], customerSize: ["SMB"], model: ["B2B"], fns: ["Sales"], employees: ["51–200"], revenue: ["$5M–$20M"], region: ["Texas"] });
const is = (x: Partial<LikeFacts>, p = client) => likeness(p, f(x)).match;
check("size, revenue and region alone are never a match", !is({ employees: ["51–200"], revenue: ["$5M–$20M"], region: ["Texas"] }) && !is({ employees: ["51–200"], revenue: ["$5M–$20M"], region: ["Texas"], industry: ["Construction"] }));
check("nor with the function hired and the model besides", !is({ employees: ["51–200"], revenue: ["$5M–$20M"], region: ["Texas"], fns: ["Sales"], model: ["B2B"], customerSize: ["SMB"] }));
check("the same customers and something else are", is({ sellsTo: ["Restaurants"], customerSize: ["SMB"] }) && is({ sellsTo: ["Restaurants"], what: ["payroll platform for restaurants"] }));
check("the same industry and something else are", is({ industry: ["SaaS"], fns: ["Sales"] }) && is({ industry: ["SaaS"], employees: ["51–200"], revenue: ["$5M–$20M"] }));
check("the same industry alone is not", !is({ industry: ["SaaS"] }) && !is({ industry: ["SaaS"], region: ["Ohio"] }));
check("unknown is no miss: the same industry and size, with nothing else on file, still match", is({ industry: ["SaaS"], employees: ["51–200"] }));
check("  and stand lower than one with more shared", likeness(client, f({ industry: ["SaaS"], employees: ["51–200"] })).points < likeness(client, f({ industry: ["SaaS"], employees: ["51–200"], sellsTo: ["Restaurants"] })).points);
check("  and higher than one whose customers are known to differ", likeness(client, f({ industry: ["SaaS"], employees: ["51–200"] })).points > likeness(client, f({ industry: ["SaaS"], employees: ["51–200"], sellsTo: ["Government"] })).points);
check("known to sell to someone else: the industry and size are not enough", !is({ industry: ["SaaS"], employees: ["51–200"], revenue: ["$5M–$20M"], sellsTo: ["Government"] }));
check("selling to any business is neither the same nor different", (() => { const l = likeness(client, f({ industry: ["SaaS"], fns: ["Sales"], sellsTo: [ANY] })); return l.match && !l.shared.includes("sellsTo") && !l.missed.includes("sellsTo"); })());
{
  const [a, b] = [f({ sellsTo: [ANY], customerSize: ["SMB"], industry: ["SaaS"] }), f({ sellsTo: [ANY], customerSize: ["SMB"], industry: ["Construction"] })];
  check("any business is nobody's shared customer, and the why line never says it is", !likeness(a, b).match && !likeness(a, b).shared.includes("sellsTo") && likeness(a, a).match && likeWhy(likeness(a, a), a, a) === "Same industry and customers of the same size", likeWhy(likeness(a, a), a, a));
}
{
  // Alike by a Sales hire and an industry as wide as SaaS, and different in all else.
  const other = f({ sellsTo: ["Government"], what: ["parking permits"], industry: ["SaaS"], customerSize: ["Enterprise"], model: ["B2B"], fns: ["Sales"], employees: ["1,000+"], revenue: ["$100M+"], region: ["Ohio"] });
  const thin = f({ what: ["parking permits"], industry: ["SaaS"], fns: ["Sales"], customerSize: ["Enterprise"], employees: ["1,000+"], revenue: ["$100M+"], region: ["Ohio"] });
  check("a match is worth 3 points once the misses are off: one Sales hire in common is not enough", !likeness(client, other).match && likeness(client, thin).points < 3 && !likeness(client, thin).match, [likeness(client, other).points, likeness(client, thin).points]);
}
check("a related industry counts, for less, and leads to a match only with the same thing sold", !is({ industry: ["Enterprise Software"], employees: ["51–200"], revenue: ["$5M–$20M"] }) && is({ industry: ["Enterprise Software"], what: ["restaurant payroll"] }));
check("a client with industry and region alone on file still finds its like", is({ industry: ["SaaS"], region: ["Texas"] }, f({ industry: ["SaaS"], region: ["Texas"] })));
check("nothing on file on either side is never a match", !is({}) && !is({ industry: ["SaaS"] }, NO_FACTS));
check("what it sells is read by the words that say something", sameWhat("payroll software", "payroll for restaurants") && !sameWhat("payroll software", "billing software") && !sameWhat("commercial roofing", "commercial cleaning") && !sameWhat("software platform", "software platform"));
check("  the product, and not whom it is for", !sameWhat("Data analytics for hospitals", "data entry for hospitals") && !sameWhat("hospital data analytics", "hospital data entry") && !sameWhat("data tools", "data entry") && sameWhat("data analytics for hospitals", "data analytics for banks"));
const why = (x: Partial<LikeFacts>) => { const l = likeness(client, f(x)); return likeWhy(l, client, f(x)); };
check("the why line names the customers first", why({ sellsTo: ["Restaurants"], industry: ["SaaS"], employees: ["51–200"], region: ["Texas"] }) === "Also sells to Restaurants, same industry and same size", why({ sellsTo: ["Restaurants"], industry: ["SaaS"], employees: ["51–200"], region: ["Texas"] }));
check("  what it sells in its own words", why({ industry: ["SaaS"], what: ["payroll for cafes"] }) === "Also sells payroll for cafes and same industry", why({ industry: ["SaaS"], what: ["payroll for cafes"] }));
check("  and a related industry as one", why({ industry: ["Enterprise Software"], what: ["payroll for cafes"], fns: ["Sales"] }) === "Also sells payroll for cafes, a related industry and also hired Sales", why({ industry: ["Enterprise Software"], what: ["payroll for cafes"], fns: ["Sales"] }));
check("the switch is off by default", !like2On({}) && !like2On({ RN_LIKE2: "0" }) && like2On({ RN_LIKE2: "1" }));

/* ---------- 200 made-up companies ---------- */

type Kind = { industry: string; to: string; what: string; size: string; model: string; fn: string };
const K = (industry: string, to: string, what: string, size: string, model: string, fn: string): Kind => ({ industry, to, what, size, model, fn });
const KINDS: Kind[] = [
  K("SaaS", "Restaurants", "shift scheduling software", "SMB", "B2B", "Sales"),
  K("SaaS", "Healthcare Providers & Health Systems", "patient intake software", "Enterprise", "B2B", "Marketing"),
  K("SaaS", "General Contractors & Builders", "job costing software", "Mid-market", "B2B", "Sales"),
  K("SaaS", "Law Firms & Legal Departments", "contract review software", "Mid-market", "B2B", "Marketing"),
  K("SaaS", "Banking & Credit Unions", "loan origination software", "Enterprise", "B2B", "Sales"),
  K("Cybersecurity", "Banking & Credit Unions", "fraud detection", "Enterprise", "B2B", "Marketing"),
  K("Cybersecurity", "Healthcare Providers & Health Systems", "device security monitoring", "Enterprise", "B2B", "Sales"),
  K("Fintech", "Restaurants", "card payment terminals", "SMB", "B2B", "Finance"),
  K("Fintech", "General Contractors & Builders", "invoice financing", "SMB", "B2B", "Finance"),
  K("Advertising & Media Agencies", "Healthcare Providers & Health Systems", "patient acquisition campaigns", "Mid-market", "B2B", "Sales"),
  K("Advertising & Media Agencies", "Law Firms & Legal Departments", "legal search advertising", "SMB", "B2B", "Sales"),
  K("Staffing & Recruiting", "Healthcare Providers & Health Systems", "travel nurse staffing", "Enterprise", "B2B", "Operations"),
  K("Staffing & Recruiting", "General Contractors & Builders", "skilled trades staffing", "Mid-market", "B2B", "Operations"),
  K("General Contractors & Builders", "Commercial Real Estate", "warehouse building", "Enterprise", "B2B", "Finance"),
  K("General Contractors & Builders", "State & Local Government", "bridge repair", "Enterprise", "B2B", "Operations"),
  K("Freight & Trucking", "Restaurants", "refrigerated freight", "Mid-market", "B2B", "Operations"),
  K("Freight & Trucking", "Brick & Mortar Retail", "parcel fulfilment", "SMB", "B2B", "Operations"),
  K("EdTech", "K-12 Schools & Districts", "classroom reading lessons", "Mid-market", "B2B", "Marketing"),
  K("Consumer Goods & CPG (Non-Food)", "", "outdoor clothing", "", "D2C", "Marketing"),
  K("Consumer Goods & CPG (Non-Food)", "", "pet food", "", "D2C", "Marketing"),
];
check("the made-up industries are on the platform's own list", KINDS.every((k) => RN_INDUSTRIES.includes(k.industry) && (!k.to || RN_INDUSTRIES.includes(k.to))));
let seedN = 7;
const rnd = () => ((seedN = (seedN * 48271) % 2147483647) / 2147483647);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const val = (v: string): Cell => ({ s: "value", v, ver: 0 }) as Cell;
const EMPTY: Cell = { s: "empty" };
const SIZES = ["11–50", "51–200", "201–500"];
const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M"];
const PLACES = ["Austin, TX", "Columbus, OH", "Denver, CO", "Boston, MA"];
/** `told`: how many companies have what they sell and to whom on file. `read`: by the second reader, who alone says what they sell. */
function world(told: number, read = true): { recs: CompanyRec[]; kind: Map<string, number> } {
  seedN = 7;
  const kind = new Map<string, number>();
  const recs = Array.from({ length: 200 }, (_, n) => {
    const at = n % KINDS.length;
    const k = KINDS[at];
    const id = `c_${n}`;
    kind.set(id, at);
    const mine = n < KINDS.length;
    const put = (v: string, p: number) => (rnd() < p && v ? val(v) : EMPTY);
    const own = mine || rnd() < told;
    const hired = mine || rnd() < 0.3;
    // Two in ten sell under the related name of their industry, and one in five hired another function.
    const ind = k.industry === "SaaS" && rnd() < 0.2 ? "Enterprise Software" : k.industry;
    const fn = rnd() < 0.8 ? k.fn : pick(["Sales", "Marketing", "Finance", "Operations"]);
    return {
      id,
      name: `Made-up ${n}`,
      iconDomain: null,
      cells: { website: EMPTY, industry: mine ? val(ind) : put(ind, 0.95), employees: mine ? val(pick(SIZES)) : put(pick(SIZES), 0.85), revenue: mine ? val(pick(REV)) : put(pick(REV), 0.6), hq: mine ? val(pick(PLACES)) : put(pick(PLACES), 0.9), sellsTo: own ? val(k.to || "") : EMPTY, customerSize: own ? put(k.size, 0.6) : EMPTY, businessModel: own ? val(k.model) : EMPTY },
      ...(own && read ? { sellsMore: { what: k.what } } : {}),
      friendly: { score: 30, tier: "Medium", fractional: 1, open: 0, functions: hired ? [fn] : [], operators: 0, recent: 0 },
      engagements: hired ? [{ id: `e_${n}`, source: "", verified: false, cells: { function: val(fn), status: val("Ended"), type: val("Fractional"), start: val("2025-09") }, people: [], ...(mine ? { yours: true } : {}) }] : [],
      people: [],
      following: false,
      facts: { known: 0, locked: 0, missing: 0 },
      updatedAt: null,
      mine: false,
    } as unknown as CompanyRec;
  });
  for (const r of recs) if ((r.cells.sellsTo as { v?: string }).v === "") r.cells.sellsTo = EMPTY;
  return { recs, kind };
}
const meOf = (two: boolean) => ({ id: "m1", function: "Sales", icp: null, savedViews: [], benchRates: [], earnCap: 25, ...(two ? { like2: true } : {}) }) as unknown as Me;
interface Score { listed: number; right: number; precision: number; recall: number; top5: number; empty: number }
function score(told: number, two: boolean, read = true): Score {
  const { recs, kind } = world(told, read);
  const infos = deriveAll(recs);
  const me = meOf(two);
  let listed = 0;
  let right = 0;
  let top = 0;
  let topOf = 0;
  for (let at = 0; at < KINDS.length; at++) {
    const { ranked } = lookalikesFor(infos, me, [`c_${at}`]);
    const hits = ranked.map((r) => kind.get(r.row.i.c.id) === at);
    listed += hits.length;
    right += hits.filter(Boolean).length;
    top += hits.slice(0, 5).filter(Boolean).length;
    topOf += 5;
  }
  // Every one of the 200 as somebody's one client: whose list has nobody on it.
  const empty = recs.filter((c) => !lookalikesFor(infos, me, [c.id]).ranked.length).length;
  const all = 200 - KINDS.length;
  return { empty, listed, right, precision: right / Math.max(1, listed), recall: right / all, top5: top / topOf };
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
const table: Record<string, { old: Score; now: Score }> = {};
for (const [told, read] of [[0.11, false], [0.11, true], [0.6, true], [0.9, true]] as const) {
  const [old, now] = [score(told, false, read), score(told, true, read)];
  table[read ? told : "today"] = { old, now };
  for (const [w, x] of [["old", old], ["new", now]] as const) console.log(`     ${pct(told)} of companies say who they sell to${read ? "" : ", and none what they sell"}, ${w} rule: ${x.listed} listed, ${pct(x.precision)} right; ${pct(x.recall)} of the right ones listed; ${pct(x.top5)} of the first five right; ${x.empty} of 200 clients get an empty list`);
}
check("before the second reader has read anything, more of what is listed is right than before", table.today.now.precision > table.today.old.precision && table.today.now.top5 >= table.today.old.top5, table.today);
check("the new rule leaves no more clients with an empty list than the older one", Object.values(table).every(({ old, now }) => now.empty <= old.empty), table);
for (const told of [0.11, 0.6, 0.9]) {
  const { old, now } = table[told];
  check(`with ${pct(told)} told, more of what is listed is right than before`, now.precision > old.precision, table[told]);
  check(`  and more of the first five are`, now.top5 > old.top5, table[told]);
}
check("once most companies say who they sell to, four of the first five are right", table[0.9].now.top5 >= 0.8, table[0.9].now);
check("  and nine in ten of the right ones the older rule lists are still listed", table[0.9].now.right >= 0.9 * table[0.9].old.right, table[0.9]);

/* ---------- the places that read it ---------- */

const { recs } = world(0.9);
const infos = deriveAll(recs);
const on = meOf(true);
const off = meOf(false);
const seed = infos[0];
const t2 = profileOf([seed], null, true);
const t1 = profileOf([seed]);
check("with the switch off, the profile is the one it was", !t1.some((t) => /^[acwbt]:/.test(t)) && !t1.includes(LIKE_RULE) && JSON.stringify(t2.filter((t) => !/^[acwbtk]:/.test(t))) === JSON.stringify(t1), { t1, t2 });
check("the older rule passes over the new tokens, so a list saved with them reads the same once it is off", (() => { const a = likeTest(t1); const b = likeTest(t2); return rowsFor("companies", infos).every((r) => a(r) === b(r)); })());
check("the page shows the same traits as before", JSON.stringify(traitChips(t1)) === JSON.stringify(traitChips(t2)) && JSON.stringify(likeParts(t1).traits) === JSON.stringify(likeParts(t2).traits));
check("the tokens keep their way through an address", JSON.stringify(decodeFilters(encodeFilters({ ...EMPTY_FILTERS, like: t2 })).like) === JSON.stringify(t2));
const none = withoutTrait(withoutTrait(t2, "sellsTo"), "industry");
const listOf = (tokens: string[], me: Me) => applyFilters(rowsFor("companies", infos), likeFilters(tokens), "all", "", me, true).rows.map((r) => r.i.c.id);
{
  const t0 = withoutTrait(withoutTrait(t1, "sellsTo"), "industry");
  check("with its customers and industry turned off the older rule reads it: never an empty list for that", listOf(none, on).length > 0 && JSON.stringify(listOf(none, on)) === JSON.stringify(listOf(t0, off)), [listOf(none, on).length, listOf(t0, off).length]);
  check("  and ranks it, with none of the new rule's marks", rankLike(applyFilters(rowsFor("companies", infos), likeFilters(none), "all", "", on, true).rows, none, [seed], true).every((r) => r.share === undefined && /^Same |repeat/.test(r.why)));
  const bare = deriveAll(recs.map((r) => ({ ...r, cells: { ...r.cells, industry: EMPTY, sellsTo: EMPTY } }) as CompanyRec));
  const same = bare.slice(0, 40).map((b) => [lookalikesFor(bare, on, [b.c.id]).ranked.length, lookalikesFor(bare, off, [b.c.id]).ranked.length]);
  check("  a client with neither on file gets the older rule's list", same.every(([a, b]) => a === b) && same.some(([a]) => a > 0), same);
}
check("a list saved before the switch stays as it was once it is on, and a new one is read by the new rule", JSON.stringify(listOf(t1, on)) === JSON.stringify(listOf(t1, off)) && JSON.stringify(listOf(t2, on)) !== JSON.stringify(listOf(t1, on)) && rankLike(rowsFor("companies", infos), t1, [seed], true).every((r) => r.share === undefined));
const ranked = lookalikesFor(infos, on, ["c_0"]).ranked;
check("the best match says why in plain words", /^Also sells to /.test(ranked[0]?.why ?? "") && ranked[0].like === "Made-up 0", ranked[0]?.why);
check("a match counts only the traits on file on both sides", ranked.every((r) => r.of !== undefined && r.shared.length <= r.of && r.of <= likeParts(t2).traits.length));
const step = likeStep(infos, on, ["c_0"]);
check("set-up's lookalikes are the same list", JSON.stringify(step.ranked.map((r) => r.row.i.c.id)) === JSON.stringify(ranked.map((r) => r.row.i.c.id)));
check("with the switch off no row carries the new rule's marks", rankLike(applyFilters(rowsFor("companies", infos), likeFilters(t1), "all", "", off, true).rows, t1, [seed]).every((r) => r.of === undefined && r.share === undefined));
check("a company with nothing shared has an empty why", like2Row({ key: "x", i: deriveAll([{ ...recs[5], id: "x", cells: { ...recs[5].cells, industry: EMPTY, employees: EMPTY, revenue: EMPTY, hq: EMPTY, sellsTo: EMPTY, customerSize: EMPTY, businessModel: EMPTY }, sellsMore: undefined, engagements: [], friendly: { ...recs[5].friendly, functions: [] } } as never])[0] }, t2).why === "");
{
  // Eight past clients: the quick points are the rule's own, and the client named is the one it is most like.
  const facts = infos.map((i) => likeFactsAt(i));
  check("the points alone are the rule's own points, for every pair", facts.slice(0, 60).every((a) => facts.every((b) => likePoints(a, b) === likeness(a, b).points)));
  const eight = lookalikesFor(infos, on, infos.slice(0, 8).map((i) => i.c.id));
  check("with eight clients each row names the first it is most like", eight.ranked.length > 0 && eight.ranked.every((r) => {
    const best = eight.seeds.map((x) => ({ n: x.c.name, p: likeness(likeFactsAt(x), likeFactsAt(r.row.i)).points })).sort((a, b) => b.p - a.p)[0];
    return r.like === best.n;
  }), eight.ranked.length);
}
{
  // The starter list: one, once, and never an empty one.
  const seat = (r: CompanyRec, bare: boolean, n = 0) => ({ ...r, id: `${r.id}s${n}`, name: `Client ${n}`, cells: bare ? { website: EMPTY, industry: EMPTY, employees: EMPTY, revenue: EMPTY, hq: EMPTY, sellsTo: EMPTY, customerSize: EMPTY, businessModel: EMPTY } : r.cells, sellsMore: bare ? undefined : r.sellsMore, friendly: { ...r.friendly, functions: [] }, engagements: [{ id: `es${n}`, source: "", verified: false, cells: { function: EMPTY, status: val("Ended"), type: val("Fractional") }, people: [], yours: true }] }) as unknown as CompanyRec;
  const bare = recs.map((r) => ({ ...r, engagements: r.engagements.map((e) => ({ ...e, yours: false })) }) as CompanyRec);
  const like = (me: Me, xs: CompanyRec[]) => starterLists(me, deriveAll([...xs, ...bare])).filter((x) => x.key === "like");
  check("a past client with nothing on file brings no starter list, with the switch on or off", !like(on, [seat(recs[0], true)]).length && !like(off, [seat(recs[0], true)]).length);
  const [first] = like(on, [seat(recs[0], false)]);
  check("a past client with facts on file brings one", !!first && first.name === "Like your past clients");
  const keep = { ...on, savedViews: [{ id: "v1", name: "like your past clients ", place: first.place, criteria: first.criteria, email: false, createdAt: "2026-12-01T00:00:00.000Z" }] } as Me;
  const more = [seat(recs[0], false), seat(recs[3], false, 1)];
  check("once saved it is not offered again, though a client added since would change it", like(on, more).length === 1 && like(on, more)[0].place !== first.place && like(keep, more).length === 0 && listsOf(keep).length === 1);
  check("  and it is saved under that name", (listAct({ op: "save", name: first.name, place: first.place, criteria: first.criteria }) as { name?: string }).name === "Like your past clients");
  const nobody = [seat(recs[0], false)];
  check("a profile no company is like brings no empty list", !starterLists(on, deriveAll(nobody)).some((x) => x.key === "like"));
}
const said = (v: string) => ({ v, q: "x", page: "/" });
const ans: Answer = { sellsTo: [said("SaaS")], any: said("yes"), team: [said("Finance")], what: said("payroll software") };
check("a hidden company's own words never leave the server", JSON.stringify(sellsMoreOf(ans, true)) === JSON.stringify({ sellsMore: { any: true, team: ["Finance"] } }) && sellsMoreOf(ans, false).sellsMore?.what === "payroll software" && !sellsMoreOf(undefined, false).sellsMore);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
