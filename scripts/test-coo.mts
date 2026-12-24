/**
 * Who decides when it is the COO (owner, Dec 23, 2026; lib/decidesTitle.ts cooDecides):
 *   up to 200 people on file    the COO decides for every function
 *   above 200, or no size       RevOps and Operations only
 * Checked on the rule itself, then on every place that says who decides: the company page, the paths, ways_in, get_company,
 * First win's count of deciders a member knows, Hiring now, Home, the notes and who a workflow's email goes to. They read
 * one rule and one size, so at one company they give one answer. Every name is invented.
 *
 *   npx tsx scripts/test-coo.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok && got !== undefined) console.log("      got", JSON.stringify(got)?.slice(0, 900));
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const D = await import("../lib/decidesTitle");
const { FUNCTIONS } = await import("../lib/tableFields");

console.log("The rule");
const SMALL = ["1–10", "11–50", "51–200", "1-10", "11-50", "51-200"];
const LARGE: (string | null | undefined)[] = ["201–500", "501–1,000", "1,001+", "201-500", "1001-5000", "10,001+", "200+", "", null, undefined];
const OWN = ["RevOps", "Operations"];
const fns = Object.keys(D.FN_HEADS);
const says = (title: string, fn: string | null, size?: string | null, co: string | null = "Larkspur") => [D.decidesByTitle(title, fn, co, size), D.mayDecide(title, fn, co, size), D.decidesFor({ cells: { title: { s: "value", v: title }, relationship: { s: "value", v: "Decision maker" } } }, fn, co, size)];
const all = (x: boolean[], want: boolean) => x.every((y) => y === want);
const bad = (list: [string, string | null | undefined, boolean][]) => list.filter(([fn, size, want]) => !all(says("COO", fn, size), want));
check("every function on the platform is checked", fns.length >= 15 && FUNCTIONS.filter((f) => !["Executive", "Other"].includes(f)).every((f) => fns.includes(f)), FUNCTIONS.filter((f) => !fns.includes(f)));
const small = SMALL.flatMap((z) => fns.map((f) => [f, z, true] as [string, string, boolean]));
check(`up to 200 people, in each band and either dash: the COO decides for all ${fns.length} functions`, !bad(small).length, bad(small));
const large = LARGE.flatMap((z) => fns.map((f) => [f, z, OWN.includes(f)] as [string, string | null | undefined, boolean]));
check("above 200, or with no size: for RevOps and Operations only", !bad(large).length, bad(large));
check("a caller that gives no size keeps the old rule", D.decidesByTitle("COO", "Sales") === false && D.decidesByTitle("COO", "Operations") === true && D.mayDecide("COO", "Sales") === false && D.deciderRank("COO", "Sales", true) === null);
const coos = ["COO", "Chief Operating Officer", "Chief Operating Officer & Co-lead", "CFO & COO", "COO, Larkspur"];
check("the COO in any of its titles", coos.every((x) => all(says(x, "Sales", "51–200"), true)), coos.filter((x) => !all(says(x, "Sales", "51–200"), true)));
const nots = ["Chief of Staff", "Chief of Staff to the COO", "Operations Manager", "Director of Operations", "Fractional COO", "Interim COO", "Assistant to the COO", "EA to the COO", "Office of the COO, Analyst", "Deputy COO", "Former COO", "COO, Zephyrline Inc", "COO at Zephyrline"];
check("not a Chief of Staff, an Operations Manager, a Fractional COO, someone who works for the COO, or another company's COO", nots.every((x) => all(says(x, "Sales", "51–200"), false)), nots.filter((x) => !all(says(x, "Sales", "51–200"), false)));
const pick = (titles: string[], size: string | null) => D.pickDecider(titles, (x) => x, "Sales", size);
check("the head of the function goes before the COO, and so does the CEO", pick(["COO", "VP Sales"], "51–200") === "VP Sales" && pick(["COO", "CEO"], "51–200") === "CEO" && pick(["COO", "CEO"], "11–50") === "CEO", [pick(["COO", "VP Sales"], "51–200"), pick(["COO", "CEO"], "51–200")]);
check("the COO goes before a head of something else, and alone is who decides", pick(["CTO", "COO"], "51–200") === "COO" && pick(["COO"], "11–50") === "COO" && pick(["COO"], "201–500") === null && pick(["COO"], null) === null);

/* ---------- every surface ---------- */

/** Three companies in today's Crystal Ball for each member: up to 200 people, above it, and no size on file. */
const TODAY = [2, 3, 6];
const today = new Date().toISOString().slice(0, 10);
const ballOf = (m: string, fn: string) => ({ sent: {}, days: { [today]: TODAY.map((i) => ({ k: `t:${m}:c_${i}:f`, c: `c_${i}`, a: today, kind: "funding", l: `Raised a Series A · ${fn} usually comes next`, b: "High", w: `Series A raised 3 weeks ago · ${fn} usually follows in 2–6 months` })) } });

const dir = mkdtempSync(path.join(tmpdir(), "rn-coo-"));
const iso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const icp = { industries: ["SaaS"], employees: [], revenue: [], countries: [], motion: [] };
const NAMES = ["Larkspur Tools", "Quillmoor Labs", "Fernhill Works", "Brindlecove", "Pinecrest Kit", "Halcyon Dyes", "Wrenfield"];
const SIZES = ["1–10", "11–50", "51–200", "201–500", "501–1,000", "1,001+", null];
const FIRST = ["Ada", "Bea", "Cal", "Dov", "Eli", "Fay", "Gus"];
const ids = NAMES.map((_, i) => `c_${i}`);
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(30),
    members: [
      { id: "m_sal", name: "Sal Seller", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal" },
      { id: "m_ora", name: "Ora Ops", email: "ora@example.com", title: "Fractional VP Operations", token: "tok-ora" },
      { id: "m_nil", name: "Nil Nofunction", email: "nil@example.com", title: "Fractional", token: "tok-nil" },
    ],
    companies: NAMES.map((name, i) => ({ id: ids[i], fields: { name, website: `coo${i}.test`, industry: "SaaS", hq: "Austin, TX", ...(SIZES[i] ? { employees: SIZES[i] } : {}) } })),
    engagements: [],
    contacts: NAMES.map((_, i) => ({ id: `p_${i}`, companyId: ids[i], source: "Published engagement", fields: { name: `${FIRST[i]} Tarnlow`, title: "COO", relationship: "Decision maker", email: `${FIRST[i].toLowerCase()}@coo${i}.test` } })).concat(NAMES.map((_, i) => ({ id: `p_h${i}`, companyId: ids[i], source: "Published engagement", fields: { name: `${FIRST[i]} Wexcombe`, title: "Head of People", relationship: "Worked with", email: "" } }))),
  }),
);
const open = Object.fromEntries(ids.flatMap((id, i) => [[`${id}.identity`, ["m_sal", "m_ora", "m_nil"]], [`p_${i}.name`, ["m_sal", "m_ora", "m_nil"]], [`p_h${i}.name`, ["m_sal", "m_ora", "m_nil"]], [`p_${i}.email`, ["m_sal", "m_ora", "m_nil"]]]));
// Each member's own LinkedIn file has another COO at every company.
const rows = NAMES.map((c, i) => ({ f: `${FIRST[i]}a`, l: "Overbeck", c, p: "Chief Operating Officer", d: "2024-02-02", u: `overbeck-${i}-fake` }));
const li = { linkedin: { at: iso(1), rows } };
// The same COO, met last week, in the member's Google calendar: my_network counts only people they have been in touch with.
const day = (d: number) => iso(d).slice(0, 10);
const net = {
  google: { token: "sealed-made-up", email: "x@example.com", scopes: ["https://www.googleapis.com/auth/calendar.readonly"], connectedAt: iso(40), syncedAt: iso(0), status: "ok" },
  cal: { at: iso(0), unmatched: 0, real: NAMES.length, companies: Object.fromEntries(NAMES.map((_, i) => [ids[i], { domain: `coo${i}.test`, meetings: 3, last: day(7), people: [{ key: `overbeck@coo${i}.test`, email: `overbeck@coo${i}.test`, name: `${FIRST[i]}a Overbeck`, title: "Chief Operating Officer", meetings: 3, both: true, first: day(90), last: day(7), src: ["calendar"] }] }])) },
};
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: open, names: {}, conversations: [], connector: { alerts: {}, grants: [] },
    seen: { m_sal: iso(1), m_ora: iso(1), m_nil: iso(1) },
    profiles: { m_sal: { function: "Sales", title: "Fractional VP Sales", onboarded: true, icp }, m_ora: { function: "Operations", title: "Fractional VP Operations", onboarded: true, icp }, m_nil: { title: "Fractional", onboarded: true } },
    paths: { m_sal: li, m_ora: li },
    radar: { lastRunAt: null, lastRunDay: null, members: { m_sal: ballOf("m_sal", "Sales"), m_ora: ballOf("m_ora", "Operations"), m_nil: ballOf("m_nil", "Sales") }, seen: {}, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } },
    network: { m_sal: net, m_ora: net, m_nil: net },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "coo-test", RN_LOGO_LOOKUP: "off", RN_DIGEST: "0", RN_GOOGLE: "1", RN_PUBLIC_URL: "https://post.example.com" });
for (const k of ["RESEND_API_KEY", "RN_SCAN", "RN_BILLING", "RN_INTEL_SEED_KEY", "RN_EMAIL_API_URL"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const t = await import("../lib/table");
const { memberView } = await import("../lib/mcp/view");
const { bestBuyer, buildMove, knowFrom } = await import("../lib/moves");
const { wayOfMove } = await import("../lib/opportunity");
const { movesFor } = await import("../lib/movesView");
const CI = await import("../app/post/ui3/coIntel");
const W = await import("../lib/paths/ways");
const Ix = await import("../lib/paths/index");
const { waysIn } = await import("../lib/mcp/ways");
const { getCompany, myNetwork, todaysMoves } = await import("../lib/mcp/tools");
const { networkView } = await import("../lib/google");
const { firstWinInput } = await import("../lib/firstWinView");
const O = { origin: "https://post.example.com" };
const { hiringCompany } = await import("../lib/hiringNow");
const { deciderName, deciderContact } = await import("../lib/workflows/steps");
const seed = await t.loadSeed();
const s = await t.loadState();
const pub = (id: string) => t.tableInternals.pubId(id);

for (const who of [{ id: "m_sal", tok: "tok-sal", fn: "Sales", title: "Fractional VP Sales", want: [true, true, true, false, false, false, false] }, { id: "m_ora", tok: "tok-ora", fn: "Operations", title: "Fractional VP Operations", want: SIZES.map(() => true) }]) {
  console.log(`\nA fractional in ${who.fn}: ${SIZES.map((x) => x ?? "no size").join(", ")}`);
  const m = (await t.memberById(who.id))!;
  const mv = await memberView(m);
  const per = async (f: (id: string, k: number) => unknown) => Promise.all(ids.map(async (id, k) => !!(await f(id, k))));
  const at = (id: string) => mv.byId.get(pub(id))!;
  const size = (id: string) => D.sizeOnFile(at(id).c);
  const surface = async (name: string, f: (id: string, k: number) => unknown) => {
    const got = await per(f);
    check(name, same(got, who.want), got);
  };
  check("  the size each page reads is the one on file", same(ids.map(size), SIZES), ids.map(size));
  await surface("the company page: who hires there", (id, k) => CI.hiringManager(CI.coPeople(at(id), []), who.fn, size(id), false).person?.name === `${FIRST[k]} Tarnlow`);
  await surface("  and who is tagged Decides", (id) => {
    const l = CI.coPeople(at(id), []);
    return CI.pathsIn(l, null, [], who.fn, size(id)).direct.some((p) => p.tags.includes("decides"));
  });
  await surface("Home: who decides at the companies it leads with", (id, k) => CI.deciderOf(at(id), who.fn, who.title)?.name === `${FIRST[k]} Tarnlow`);
  await surface("Today's moves and the way in: the buyer", (id) => bestBuyer(at(id).c, who.fn));
  // With nobody who decides it lists the people there instead: here a Head of People, first on file, beside the COO.
  await surface("Hiring now: who decides", async (id) => {
    const c = (await hiringCompany(who.tok, pub(id)))!;
    return c.decides.rows.length === 1 && c.decides.rows[0].title === "COO";
  });
  await surface("the paths: the last person on a route", (id, k) => JSON.stringify(W.routesOf(seed, s, m, id)).includes(`${FIRST[k]} Tarnlow`));
  await surface("  and the COO they know there, from their own file", (id) => JSON.stringify(W.routesOf(seed, s, m, id)).includes("COO · decides") || JSON.stringify(W.routesOf(seed, s, m, id)).includes("Chief Operating Officer · decides"));
  await surface("Warm paths", async (id) => ((await Ix.companyPaths(who.tok, pub(id))) as { paths: { kind: string; via: { name: string } }[] }).paths.some((p) => p.kind === "leads" && /Overbeck/.test(p.via.name)));
  await surface("ways_in", async (id) => /Tarnlow/.test(JSON.stringify((await waysIn({ member: m, ...O } as never, { company_id: pub(id) })) as object)));
  await surface("get_company: decision_maker", async (id, k) => {
    const g = JSON.stringify(await getCompany({ member: m, ...O } as never, { company: pub(id) }));
    return new RegExp(`${FIRST[k]} Tarnlow[^{}]*"decision_maker":true`).test(g);
  });
  const known = (await myNetwork({ member: m, ...O } as never)) as unknown as { companies?: { company_id: string; people: number; decision_makers: number }[]; structuredContent?: { companies: { company_id: string; people: number; decision_makers: number }[] } };
  const listed = known.companies ?? known.structuredContent?.companies ?? [];
  check("my_network lists all seven, with the one person met at each", listed.length === ids.length && listed.every((c) => c.people === 1), listed);
  // The label: My Network's own list, and the same person on Google's list (Today's moves, find_clients and Paths read that one).
  const net1 = (await networkView(who.tok)) as { companies: { id: string; people: { name: string | null; title: string | null; dm: boolean }[] }[] };
  const met = (id: string, name: RegExp) => net1.companies.find((c) => c.id === pub(id))?.people.find((p) => name.test(p.name ?? ""));
  await surface("My Network: the COO is called a decision maker", (id) => CI.contactDecides("Chief Operating Officer", at(id), who.fn));
  await surface("  and so on the member's Google list", (id) => met(id, /Overbeck/)?.dm);
  // Home's move through the person they know there: the tag beside the name, the next step, and what the card's evidence says.
  type GP = Parameters<typeof knowFrom>[0][number];
  const moveAt = (id: string, title?: string) => {
    const ps = (net1.companies.find((c) => c.id === pub(id))?.people ?? []) as unknown as GP[];
    return buildMove(at(id).c, { id: pub(id), kinds: ["people"], lines: ["A new hire"] } as never, knowFrom(ps), mv.view.me as never);
  };
  await surface("Home's moves: the Decision maker tag", (id) => { const w = moveAt(id).way; return w.kind === "know" && w.person.dm; });
  await surface("  and the next step: a message, never an ask for an introduction", (id) => moveAt(id).do === "message");
  await surface("  and what the card's evidence says", (id) => { const w = wayOfMove(moveAt(id), mv.view.me as never); return w.kind === "know" && w.decides; });
  const wire = await movesFor(who.tok);
  const tm = (await todaysMoves({ member: m, ...O } as never)) as unknown as { moves?: { company_id: string; way_in: { kind: string; decision_maker?: boolean } }[]; structuredContent?: { moves: { company_id: string; way_in: { kind: string; decision_maker?: boolean } }[] } };
  const said = tm.moves ?? tm.structuredContent?.moves ?? [];
  const three = TODAY.map((i) => { const w = wire?.moves.find((x) => x.id === pub(ids[i]))?.way; const y = said.find((x) => x.company_id === pub(ids[i]))?.way_in; return [w?.kind === "know" ? w.person.dm : null, y?.decision_maker ?? null]; });
  check("  and as served today, on Home and as todays_moves' decision_maker: 51 to 200, above 200, no size", same(three, TODAY.map((i) => [who.want[i], who.want[i]])), three);
  // Two who hired there: the one whose title decides for the member goes first.
  const hirers = (id: string) => ({ ...at(id).c, engagements: [], people: ["Chief Technology Officer", "COO"].map((x, k) => ({ id: `h${k}`, engagementId: null, cells: { name: { s: "value", v: `Hirer ${k}` }, title: { s: "value", v: x }, relationship: { s: "value", v: "Hiring for the seat" } } })) });
  await surface("the buyer among two who hired there", (id) => bestBuyer(hirers(id) as never, who.fn)?.p.id === "h1");
  const other = await per((id) => CI.contactDecides("Chief Technology Officer", at(id), who.fn) || CI.contactDecides("Head of People", at(id), who.fn));
  check("  a leader of another function is not, at any size: their title alone", other.every((x) => !x), other);
  check("  and the head of the member's own function is, at every size", ids.every((id) => CI.contactDecides(who.title.replace("Fractional ", ""), at(id), who.fn) && CI.contactDecides("CEO", at(id), who.fn)));
  await surface("my_network: the count of who decides", (id) => listed.find((c) => c.company_id === pub(id))?.decision_makers === 1);
  const { x } = await firstWinInput(m, Date.now(), mv);
  await surface("the count of deciders they know in their network", (id) => x.decide.get(pub(id)));
  await surface("a note's greeting", (id) => deciderName(m, pub(id)));
  await surface("who a workflow's email goes to", (id) => deciderContact(m, pub(id)));
}
console.log("\nA member with no function set keeps today's reading of a leader's title");
{
  const mv = await memberView((await t.memberById("m_nil"))!);
  const co = (id: string) => mv.byId.get(pub(id))!;
  for (const fn of [null, "Other"]) {
    const yes = ["COO", "Chief Technology Officer", "VP People", "CEO"].filter((x) => !ids.every((id) => CI.contactDecides(x, co(id), fn)));
    const no = ["Operations Manager", "Fractional COO"].filter((x) => ids.some((id) => CI.contactDecides(x, co(id), fn)));
    check(`My Network, function ${fn ?? "not set"}: any leader's title at any size, never a manager or a fractional`, !yes.length && !no.length, { yes, no });
  }
  const v = (await networkView("tok-nil")) as { companies: { people: { dm: boolean }[] }[] };
  const co0 = (await networkView("tok-nil")) as unknown as { companies: { id: string; people: Parameters<typeof knowFrom>[0] }[] };
  const mvs = ids.map((id) => buildMove(co(id).c, { id: pub(id), kinds: ["people"], lines: ["A new hire"] } as never, knowFrom(co0.companies.find((c) => c.id === pub(id))!.people), mv.view.me as never));
  check("and on Home's moves: tagged, a message, and the evidence says so", mvs.every((x) => x.way.kind === "know" && x.way.person.dm && x.do === "message" && (wayOfMove(x, mv.view.me as never) as { decides?: boolean }).decides), mvs.map((x) => x.way));
  check("and the same on their Google list", v.companies.length === ids.length && v.companies.every((c) => c.people.every((p) => p.dm)), v.companies);
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "OK"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
