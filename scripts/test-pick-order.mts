/**
 * The order of the companies Merlin suggests (RN_NEED), one everywhere: whole picks, then two dated changes, then one, then what is
 * only true of a company, with no day. And what a row says of itself: one day for a job post, both days for a leader who is off the
 * page, and proof that is about the same problem at the same kind of buyer. In process, on made-up companies in a temporary folder.
 *
 *   npx tsx scripts/test-pick-order.mts        exits 1 on any failure
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { oneDay } from "./oneDay.mjs";

await oneDay(2);
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const same = (name: string, got: readonly string[], want: readonly string[]) => check(name, [...got].sort().join() === [...want].sort().join(), { got: [...got].sort(), want: [...want].sort() });

const dir = mkdtempSync(path.join(tmpdir(), "rn-pick-order-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dago = (d: number) => ago(d).slice(0, 10);

/* ---------- the made-up world ---------- */
const TOK = { vera: "tok-order-vera-01", marcus: "tok-order-marcus1", renee: "tok-order-renee-1" };
type Who = keyof typeof TOK;
const people: [Who, string, string][] = [["vera", "Vera Tran", "Sales"], ["marcus", "Marcus Bell", "Sales"], ["renee", "Renee Oduya", "Sales"]];
const companies: { id: string; fields: Record<string, string> }[] = [];
const co = (id: string, name: string, more: Record<string, string> = {}) => companies.push({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO", ...more } });
// Named so that the alphabet gives the wrong order.
co("c_state", "Alderbrook Labs", { about: "Alderbrook Labs was founded in 2006 and makes scheduling software." });
co("c_state2", "Birchwell Software", { about: "Birchwell Software was founded in 2004 and makes billing software." });
co("c_led", "Dunmere Freight");
co("c_role", "Harborline Data");
co("c_one", "Juniper Field");
co("c_quietone", "Kestrel Bio", { about: "Kestrel Bio was founded in 2003 and makes lab software." });
co("c_two", "Norwood Dental");
co("c_oldtwo", "Millbrook AI");
co("c_whole", "Pinecrest Labs");
// Renee's own ideal client: an industry where little happens that Crystal Ball has a signal for.
co("c_boss1", "Coppervale Health", { industry: "Logistics" });
co("c_boss2", "Lumenfold", { industry: "Logistics" });
co("c_boss3", "Fernhill Data", { industry: "Logistics" });
co("c_boss4", "Brindlecove", { industry: "Logistics" });
co("c_boss5", "Quillstone", { industry: "Logistics" });
co("c_left1", "Tarnbrook", { industry: "Logistics" });
co("c_left2", "Wexcombe", { industry: "Logistics" });
co("c_far", "Larkfield Energy", { industry: "Restaurants", employees: "1,001–5,000" });
const role = (t: string, f: string, d: number, more: Any = {}) => ({ t, u: `https://jobs.example/${encodeURIComponent(t)}/${d}`, s: dago(d), f, ...more });
const raise = (companyId: string, d: number) => ({ companyId, fileNum: `021-${companyId}`, accessions: [`acc-${companyId}`], filed: dago(d), lastFiled: dago(d), firstSale: dago(d + 2), sold: 6_000_000, offered: 6_000_000, band: "$5M–$20M", round: "equity", industry: "Other Technology", at: ago(d) });
const top = { name: "Pat Quillmade", title: "CEO", kind: "full-time", how: "team page", url: "https://team.example/team", seenAt: ago(4) };
const team = (functions: Any = {}) => ({ status: "found", checkedAt: ago(4), ok: true, hash: "h", hashAt: ago(40), team: true, teamAt: ago(4), readAt: ago(4), v: 99, functions, top });
const lead = { level: "VP", kind: "full-time", how: "team page", url: "https://team.example/team", seenAt: ago(4), title: "VP Sales" };
const icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] };
const kase = (id: string) => ({
  id, status: "ready", clientNamed: false, clientLabel: "A past client", title: "A first sales team", role: "Fractional VP Sales", fn: "Sales", start: "2024-02", end: "2024-12", hours: "12", size: "51–200", revenue: "$5M–$20M", motion: "", industry: "SaaS",
  soldTo: "", problems: ["Move off founder-led sales"], workType: [], outcomes: [{ k: "Win rate", before: "12%", after: "24%" }], workedWith: [], answers: { problem: "", did: "", numbers: "" }, text: "The founder was the only person selling.", textBy: "member",
  showOnCard: false, usedIn: [], createdAt: ago(20), updatedAt: ago(2),
});
const gone = (companyId: string, d: number, seen: number) => ({ companyId, fn: "Sales", kind: "full-time", level: "VP", at: ago(d), seenAt: ago(seen) });
const pro = (m: string) => ({ proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: `sub_${m}` });
const eng = (id: string, companyId: string) => ({ id, companyId, verified: false, fields: { source: "Job board", role: "Fractional VP of Sales", function: "Sales", type: "Fractional", status: "Open role", start: dago(2).slice(0, 7) } });
// The board dates the job 17 days back; Merlin found it 2 days ago.
const track = (id: string, companyId: string) => ({ engagementId: id, companyId, firstSeen: ago(2), lastSeen: ago(0.2), closedAt: null, url: `https://jobs.example/${id}`, source: "Greenhouse", postedAt: ago(17) });
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: ago(300),
    members: people.map(([k, name, fn]) => ({ id: `m_${k}`, name, email: `${k}@example.com`, title: `Fractional ${fn} leader`, token: TOK[k] })),
    companies, engagements: [eng("e_role", "c_role"), eng("e_far", "c_far")], contacts: [],
  }),
);
const all = companies.map((c) => c.id);
const state = {
  ledger: [], unlocks: {}, values: {} as Any,
  seen: Object.fromEntries(people.map(([k]) => [`m_${k}`, ago(1)])),
  profiles: Object.fromEntries(people.map(([k, , fn]) => [`m_${k}`, { function: fn, onboarded: true, icp: k === "renee" ? { ...icp, industries: ["Logistics"] } : icp }])),
  careerRoles: {
    c_whole: { at: ago(1), roles: [role("Account Executive", "Sales", 5, { c: { first: true, founder: true } })] },
    c_two: { at: ago(1), roles: [role("Account Executive", "Sales", 9), role("Sales Development Representative", "Sales", 7)] },
    c_oldtwo: { at: ago(1), roles: [role("Account Executive", "Sales", 45)] },
    c_quietone: { at: ago(1), roles: [role("Account Executive", "Sales", 12)] },
  },
  leaders: Object.fromEntries(all.map((id) => [id, team(id === "c_led" || id === "c_role" || id.startsWith("c_boss") ? { Sales: lead } : {})])),
  leaderDepartures: [gone("c_two", 20, 27), gone("c_one", 22, 29), gone("c_oldtwo", 60, 66), gone("c_left1", 5, 12), gone("c_left2", 6, 13)],
  leaderArrivals: [1, 2, 3, 4, 5].map((k) => ({ companyId: `c_boss${k}`, fn: "Executive", kind: "full-time", level: "C-level", at: ago(40 + k) })),
  scan: { lastRunAt: ago(0.2), sources: [], roles: { e_role: track("e_role", "c_role"), e_far: track("e_far", "c_far") } },
  funding: { lastRunAt: null, lastRunDay: null, days: {}, events: [], raises: [raise("c_whole", 12)] },
  evidence: Object.fromEntries(people.map(([k]) => [`m_${k}`, [kase(`ev_${k}`)]])),
  radar: { members: {} },
  billing: { members: { m_vera: pro("v"), m_marcus: pro("m"), m_renee: pro("r") }, events: [], payments: [], ended: [] },
  grow: { agreed: Object.fromEntries(people.map(([k]) => [`m_${k}`, { how: "join", v: "9.0", at: ago(2) }])) },
};
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "pick-order-test-id-secret", RN_PUBLIC_URL: "https://merlin.example", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_SCHEDULER: "0", RN_ADMIN_EMAILS: "vera@example.com",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_madeup", STRIPE_WEBHOOK_SECRET: "whsec_madeup", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", RN_EVIDENCE_SOON: "0", RN_NEED: "1",
});
for (const k of ["RN_NEWS", "RN_HISTORY", "RN_HOME3", "RN_SETUP3", "RN_FIRST_REPLY", "DATABASE_URL", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_VIEWS", "RN_LIST_INDEX", "RN_PLAN", "RN_PICK_LEARN", "RN_TIERS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

const T = await import("../lib/table");
const pid = (c: string) => T.tableInternals.leaderPersonId(c, "Pat Quillmade");
state.values[`${pid("c_whole")}.email`] = { value: "pat@whole.example", by: "starter", at: ago(3), status: "live" };
for (const c of companies) if (c.fields.about) state.values[`${c.id}.about`] = { value: c.fields.about, by: "starter", at: ago(3), status: "live" };
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
const NS = await import("../lib/needSigns");
const TP = await import("../lib/targetsPage");
const TM = await import("../app/post/ui3/targetsModel");
const MV = await import("../lib/movesView");
const J = await import("../lib/mcp/jobs");
const TL = await import("../lib/mcp/tools");
const M = await import("../lib/evidence/match");
const idOf = new Map(companies.map((c) => [T.tableInternals.pubId(c.id), c.id]));
const names = (xs: readonly string[]) => xs.map((x) => idOf.get(x) ?? x);
/** Where each kind of company stands, first to last. */
const TIER: Record<string, number> = { c_whole: 3, c_two: 2, c_oldtwo: 2, c_role: 1, c_one: 1, c_quietone: 1, c_state: 0, c_state2: 0, c_led: 0 };
const inOrder = (xs: readonly string[]) => xs.filter((x) => x in TIER).every((x, i, a) => !i || TIER[a[i - 1]] >= TIER[x]);

console.log("\n1. One order");
const need = (await NS.readNeed(TOK.marcus, NOW))!;
const found = async (a: Any = {}) => (await J.findClients({ member: (await T.memberForToken(TOK.marcus))!, origin: "https://merlin.example" } as Any, { limit: 10, ...a })) as Any;
const f = await found();
const asked = names(f.clients.map((c: Any) => c.company_id));
check("find_clients: whole, two changes, one, then what has no day", asked[0] === "c_whole" && asked.slice(1, 3).sort().join() === "c_oldtwo,c_two" && inOrder(asked) && ["c_role", "c_one", "c_state"].every((x) => asked.includes(x)), asked);
check("  a company their ideal client rules out is under the ones it doesn't", !asked.includes("c_far") || asked.indexOf("c_far") > asked.indexOf("c_state"), asked);
const opps = async () => names((await TP.targetsPage(TOK.marcus, TM.targetsAsk({ tab: "opps", f: {} }), 0, 200))!.targets.rows.map((r) => r.id));
const o = await opps();
check("Opportunities, the same", o[0] === "c_whole" && o.slice(1, 3).sort().join() === "c_oldtwo,c_two" && inOrder(o) && o.includes("c_state"), o);
process.env.RN_LIST_INDEX = "off";
TP.forgetTargets("m_marcus");
check("  and without the index", (await opps()).join() === o.join(), o);
delete process.env.RN_LIST_INDEX;
const mv = (await MV.movesFor(TOK.marcus, { nowMs: NOW }))!;
const home = names(mv.wire.list.map((x) => x.id));
check("Home, the same", home[0] === "c_whole" && home.length === 3 && inOrder(home), home);
check("two changes older than Crystal Ball's 30 days are in every list", [asked, o, home].every((x) => x.includes("c_oldtwo")), [asked, o, home]);
const line = (id: string) => need.said.get(T.tableInternals.pubId(id));
check("a state is said as one, and no day is put on it", !!line("c_state") && /years old/.test(line("c_state")!.line) && line("c_state")!.state === true, line("c_state"));
check("a company with a dated change says that change, not its age", !!line("c_quietone") && !/years old/.test(line("c_quietone")!.line) && !!line("c_quietone")!.at && !line("c_quietone")!.state, line("c_quietone"));
{
  const { newsOfFn, placeOf } = await import("../lib/picks/engine");
  const { needSign, noDay } = await import("../lib/need");
  const at = (k: string, d: number, src: string) => ({ k, ...(k.includes(":") ? { fn: k.split(":")[1] } : {}), on: dago(d), src: [src] });
  const n = (...facts: Any[]) => newsOfFn("Sales", { facts, know: () => ({ s: "none" }) } as Any, NOW).length;
  check("money alone, or a job in another function, is no change to count", n(at("raise", 9, "r")) === 0 && n(at("job:Marketing", 9, "j")) === 0 && n(at("raise", 9, "r"), at("gone:Sales", 20, "t")) === 2);
  check("two facts from one record are one change", n(at("gone:Sales", 20, "t"), at("job:Sales", 5, "t")) === 1);
  check("one change with every other part stands under two with fewer", placeOf({ changes: 1, parts: 5 }) < placeOf({ changes: 2, parts: 2 }) && placeOf({ changes: 0, parts: 5 }) < placeOf({ changes: 1, parts: 1 }) && placeOf({ changes: 2, parts: 6 }) < placeOf({ whole: 1, changes: 2, parts: 6 }));
  // Crystal Ball's own lines (lib/radar/wave1.ts).
  const still = ["is 20 years old with no sales leader listed", "Is 20 years old with no sales leader listed and about 3 sellers", "has been PE-owned since 2021, about the age of an exit. No RevOps leader is listed.", "names SOC 2 on its website", "is starting a partner program. No RevOps leader is listed."];
  const dated = ["is 20 years old with no sales leader listed, and its team page no longer lists its sales director (Nov 3)", "is 20 years old with a new CEO (Nov 3) and flat headcount", "raised in Nov and lists no sales leader", "no longer lists its sales leader (Nov 3)", "is starting a partner program and posted 3 sales roles. No RevOps leader is listed."];
  check("which lines have no day", still.every((line) => noDay({ line })) && !dated.some((line) => noDay({ line })), [still.filter((line) => !noDay({ line })), dated.filter((line) => noDay({ line }))]);
  const sig = (line: string) => ({ kind: "seat-need" as const, line, at: dago(1) });
  check("what happened is said before what is only true", needSign({ sigs: [sig(still[0]), sig(dated[2])] }, () => true)?.line === dated[2]);
}

console.log("\nA short list is filled up to five");
{
  const n = (await NS.readNeed(TOK.renee, NOW))!;
  const mine = names(n.ids);
  const r = (await J.findClients({ member: (await T.memberForToken(TOK.renee))!, origin: "https://merlin.example" } as Any, { limit: 10 })) as Any;
  const seen = names(r.clients.map((c: Any) => c.company_id));
  const opp = names((await TP.targetsPage(TOK.renee, TM.targetsAsk({ tab: "opps", f: {} }), 0, 200))!.targets.rows.map((x) => x.id));
  check("find_clients counts the others it has too, and stops at five", seen.length === 5 && seen.slice(0, 3).join() === "c_left1,c_left2,c_boss1", seen);
  for (const [where, xs] of [["what every list reads", mine], ["Opportunities", opp]] as [string, string[]][])
    check(`${where}: a new CEO fills it up to five, and no further, the newest first`, xs.length === 5 && ["c_left1", "c_left2", "c_boss1", "c_boss2", "c_boss3"].every((x) => xs.includes(x)), xs);
  const home2 = (await MV.movesFor(TOK.renee, { nowMs: NOW, pool: 20 }))!;
  const h = [...new Set(names([...home2.wire.list.map((x) => x.id), ...(home2.pool ?? []).map((x) => x.wire.id)]))];
  check("Home keeps its own floor: fewer pass, fewer show, and a new CEO alone never passes", h.join() === "c_left1,c_left2", h);
  check("  a list with five or more gets none", !names(need.ids).some((x) => x.startsWith("c_boss")) && need.ids.length >= 5, names(need.ids));
}

console.log("\n2. One day for one job");
const row = f.clients.find((c: Any) => idOf.get(c.company_id) === "c_role");
const text = JSON.stringify(row ?? {});
check("the row is there", !!row, asked);
check("it says nothing of how it ranks", !/ranks? low|alone ranks/i.test(JSON.stringify(f)), text);
check("its day is the day it was posted", row?.open_role?.listed_since === dago(17) && !text.includes(dago(2)), text);
{
  const DAYS = (d: number) => new Date(NOW - d * DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  check("  in its reason too", text.includes(DAYS(17)) && !text.includes(DAYS(2)), row?.reason);
  const roles = (await TL.listOpenRoles({ member: (await T.memberForToken(TOK.marcus))!, origin: "https://merlin.example" } as Any, { limit: 10 })) as Any;
  check("list_open_roles gives the same day", roles.roles.length > 0 && roles.roles.every((r: Any) => r.listed_since === dago(17)), roles.roles.map((r: Any) => [r.listed_since, r.posted]));
  check("  and says nothing of how it ranks", !/alone ranks low/.test(JSON.stringify(roles)));

  console.log("\n3. A leader who is off the page");
  const one = f.clients.find((c: Any) => idOf.get(c.company_id) === "c_one");
  check("the day it was gone, and the last day it was there", one?.reason.includes(DAYS(22)) && one.reason.includes(DAYS(29)), one?.reason);
}

console.log("\n4. Proof that is the same");
const base = { industry: "SaaS", size: "51–200", revenue: "", motion: "", founderLed: false, reasons: [] as string[], openFns: [] as string[], endedFns: [] as string[] };
const c0 = { industry: "SaaS", size: "51–200", revenue: "", motion: "", fn: "Sales", problems: ["Enter a new market"], workType: [] as string[] };
const label = (co: Any, c: Any = {}) => M.matchCase({ ...c0, ...c } as Any, { ...base, ...co }, true);
check("the same problem at the same kind of buyer", label({ reasons: ["Enter a new market"] }).label === "Same");
check("hiring in their function is no same problem", label({ openFns: ["Sales"] }).label === "Close", label({ openFns: ["Sales"] }));
check("  nor is a seat that ended", label({ endedFns: ["Sales"] }).label === "Close");
check("the same problem at another kind of buyer is close at most", label({ industry: "Restaurants", reasons: ["Enter a new market"] }).label !== "Same" && label({ size: "1,001–5,000", reasons: ["Enter a new market"] }).label !== "Same");
const weak = label({ industry: "", size: "", motion: "PLG to sales", openFns: ["Sales"] }, { motion: "Sales-led" });
check("hiring Sales, and moving to sales, is no reason a buyer would care", weak.label === "Different", weak);
const mid = label({ size: "", motion: "PLG to sales", openFns: ["Sales"] }, { motion: "Sales-led" });
check("  and where the industry is the same, it isn't said as something they share", !mid.same.some((x) => /Moving from|Hiring/.test(x)) && mid.same.includes("Same industry"), mid);
check("with the switch off nothing moves", M.matchCase(c0 as Any, { ...base, openFns: ["Sales"] }).label === "Same");

process.env.RN_NEED = "";
TP.forgetTargets("m_marcus");
const off = names((await found()).clients.map((c: Any) => c.company_id));
check("RN_NEED off: hiring now leads, as it did", off[0] === "c_role", off);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
