/**
 * Merlin's picks (lib/picks, RN_NEED): two changes that make one story, the work, the member's own proof, a person and a way in, or no
 * whole pick. In process, on made-up companies and people in a temporary folder; fetch is replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-picks.mts        exits 1 on any failure
 *
 * Covered: the table of rules (three working rows a function, every sign known), a moment, one member's picks and who is left out of
 * them, Opportunities, Home, Crystal Ball and find_clients in one order, what Free shows, what the night reads first, what is kept of
 * what came of a pick, and the admin's count.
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

const dir = mkdtempSync(path.join(tmpdir(), "rn-picks-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dago = (d: number) => ago(d).slice(0, 10);


/* ---------- the made-up world ---------- */
const TOK = { vera: "tok-picks-vera-01", marcus: "tok-picks-marcus1", dana: "tok-picks-dana-01", renee: "tok-picks-renee-1" };
type Who = keyof typeof TOK;
const people: [Who, string, string][] = [["vera", "Vera Tran", "Sales"], ["marcus", "Marcus Bell", "Sales"], ["dana", "Dana Whitfield", "RevOps"], ["renee", "Renee Oduya", "Sales"]];
const companies: { id: string; fields: Record<string, string> }[] = [];
const co = (id: string, name: string, more: Record<string, string> = {}) => companies.push({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO", ...more } });
co("c_whole", "Alderbrook Labs");
co("c_older", "Birchwell Software");
co("c_noteam", "Coppervale Health");
co("c_nomail", "Dunmere Freight");
co("c_nojobs", "Harborline Data");
co("c_raise", "Juniper Field");
co("c_oldjob", "Kestrel Bio");
co("c_led", "Larkfield Energy");
co("c_client", "Millbrook AI");
co("c_out", "Norwood Dental");
co("c_snooze", "Pinecrest Labs");
co("c_deal", "Halcyon Freight");
co("c_lost", "Vossbrook Supply");
co("c_retail", "Wrenfold Labs", { industry: "Retail" });
co("c_quiet1", "Quillmere Robotics");
co("c_quiet2", "Tallowby Systems");
co("c_quiet3", "Fernhill Data");
const WHOLE = ["c_whole", "c_noteam", "c_nomail", "c_led", "c_client", "c_out", "c_snooze", "c_deal", "c_lost", "c_retail"];
const role = (t: string, f: string, d: number, more: Any = {}) => ({ t, u: `https://jobs.example/${encodeURIComponent(t)}/${d}`, s: dago(d), f, ...more });
const raise = (companyId: string, d: number) => ({ companyId, fileNum: `021-${companyId}`, accessions: [`acc-${companyId}`], filed: dago(d), lastFiled: dago(d), firstSale: dago(d + 2), sold: 6_000_000, offered: 6_000_000, band: "$5M–$20M", round: "equity", industry: "Other Technology", at: ago(d) });
const top = { name: "Pat Quillmade", title: "CEO", kind: "full-time", how: "team page", url: "https://team.example/team", seenAt: ago(4) };
const team = (functions: Any = {}, more: Any = {}) => ({ status: "found", checkedAt: ago(4), ok: true, hash: "h", hashAt: ago(40), team: true, teamAt: ago(4), readAt: ago(4), v: 99, functions, top, ...more });
const lead = { level: "VP", kind: "full-time", how: "team page", url: "https://team.example/team", seenAt: ago(4), title: "VP Sales" };
const first = (d: number) => ({ at: ago(1), roles: [role("Account Executive", "Sales", d, { c: { first: true, founder: true } })] });
const icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] };
const kase = (id: string, more: Any = {}) => ({
  id, status: "ready", clientNamed: false, clientLabel: "A past client", title: "A first sales team", role: "Fractional VP Sales", fn: "Sales", start: "2024-02", end: "2024-12", hours: "12", size: "51–200", revenue: "$5M–$20M", motion: "", industry: "SaaS",
  soldTo: "", problems: ["Move off founder-led sales"], workType: [], outcomes: [{ k: "Win rate", before: "12%", after: "24%" }], workedWith: [], answers: { problem: "", did: "", numbers: "" }, text: "The founder was the only person selling.", textBy: "member",
  showOnCard: false, usedIn: [], createdAt: ago(20), updatedAt: ago(2), ...more,
});
const entry = (id: string, companyId: string, stage: string) => ({ id, companyId, stage, channel: "email", to: {}, source: "record", dates: { [stage]: ago(3) }, via: { [stage]: "you" }, seen: { seats: [] }, due: null, follow: 0, lastOut: null, notes: [], log: [], createdAt: ago(3), updatedAt: ago(3) });
const pro = (m: string) => ({ proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(40), subscriptionId: `sub_${m}` });

writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: ago(300),
    members: people.map(([k, name, fn]) => ({ id: `m_${k}`, name, email: `${k}@example.com`, title: `Fractional ${fn} leader`, token: TOK[k] })),
    companies,
    engagements: [{ id: "e_client", companyId: "c_client", verified: false, fields: { source: "Member success story", operator: "Marcus Bell", role: "Fractional CRO", function: "Sales", type: "Fractional", start: "2025-02", status: "Active" } }],
    contacts: [],
  }),
);
const state = {
  ledger: [], unlocks: {}, values: {} as Any,
  seen: Object.fromEntries(people.map(([k]) => [`m_${k}`, ago(1)])),
  profiles: {
    m_vera: { function: "Sales", onboarded: true, icp }, m_marcus: { function: "Sales", onboarded: true, icp }, m_renee: { function: "Sales", onboarded: true, icp },
    m_dana: { function: "RevOps", onboarded: true },
  },
  careerRoles: {
    ...Object.fromEntries(WHOLE.map((id) => [id, first(5)])),
    c_older: { at: ago(1), roles: [role("Account Executive", "Sales", 60), role("Account Executive, East", "Sales", 58)] },
    c_oldjob: first(200),
    c_raise: { at: ago(1), roles: [role("Office Coordinator", "Operations", 6)] },
  },
  leaders: Object.fromEntries(companies.filter((c) => c.id !== "c_noteam" && !c.id.startsWith("c_quiet")).map((c) => [c.id, team(c.id === "c_led" ? { Sales: lead } : {})])),
  leaderDepartures: [{ companyId: "c_older", fn: "Sales", kind: "full-time", level: "VP", at: ago(70), seenAt: ago(90) }],
  leaderArrivals: [],
  funding: { lastRunAt: null, lastRunDay: null, days: {}, events: [], raises: [...WHOLE, "c_raise", "c_oldjob", "c_nojobs"].map((id) => raise(id, 12)) },
  evidence: Object.fromEntries(["m_vera", "m_marcus", "m_renee"].map((m) => [m, [kase(`ev_${m}`)]])),
  pipeline: { m_marcus: { entries: [entry("pl1", "c_deal", "reach"), entry("pl2", "c_lost", "lost")], intros: [] } },
  moves: { m_marcus: { done: {}, snoozed: { c_snooze: new Date(NOW + 5 * DAY).toISOString() }, months: {} } },
  radar: { members: { m_marcus: { sent: {}, out: { c_out: { r: "notme", at: ago(0.01) } }, days: {} } } },
  billing: { members: { m_vera: pro("v"), m_marcus: pro("m"), m_dana: pro("d"), m_renee: { trialStartedAt: ago(30), trialEndsAt: ago(16) } }, events: [], payments: [], ended: [] },
  grow: { agreed: Object.fromEntries(people.map(([k]) => [`m_${k}`, { how: "join", v: "9.0", at: ago(2) }])) },
};
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "picks-test-id-secret", RN_PUBLIC_URL: "https://merlin.example", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_SCHEDULER: "0", RN_ADMIN_EMAILS: "vera@example.com",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_madeup", STRIPE_WEBHOOK_SECRET: "whsec_madeup", STRIPE_PRICE_MONTH: "price_m", STRIPE_PRICE_YEAR: "price_y", RN_EVIDENCE_SOON: "0", RN_NEED: "1",
});
for (const k of ["RN_NEWS", "RN_HISTORY", "RN_HOME3", "RN_SETUP3", "RN_FIRST_REPLY", "DATABASE_URL", "RESEND_API_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_INTEL_SEED_KEY", "RN_VIEWS", "RN_LIST_INDEX", "RN_PLAN", "RN_PICK_LEARN", "RN_TIERS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

const T = await import("../lib/table");
const pid = (c: string) => T.tableInternals.leaderPersonId(c, "Pat Quillmade");
// A work email on file for the CEO everywhere but at c_nomail.
for (const c of Object.keys(state.leaders)) if (c !== "c_nomail") state.values[`${pid(c)}.email`] = { value: `pat@${c.slice(2)}.example`, by: "starter", at: ago(3), status: "live" };
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

const ROWS = await import("../lib/picks/rows");
const E = await import("../lib/picks/engine");
const F = await import("../lib/picks/facts");
const NEAR = await import("../lib/picks/near");
const LEARN: Any = await import("../lib/picks/learn");
const NS = await import("../lib/needSigns");
const TP = await import("../lib/targetsPage");
const TM = await import("../app/post/ui3/targetsModel");
const MV = await import("../lib/movesView");
const J = await import("../lib/mcp/jobs");
const { FUNCTIONS } = await import("../lib/tableFields");
const { postingAbout } = await import("../lib/read/careers");
const pub = (id: string) => T.tableInternals.pubId(id);
const idOf = new Map(companies.map((c) => [pub(c.id), c.id]));
const names = (xs: readonly string[]) => xs.map((x) => idOf.get(x) ?? x);

console.log("\n1. The table");
const today = ROWS.rowsFor({ news: false, history: false });
const each = Object.fromEntries(FUNCTIONS.filter((f) => f !== "Other").map((f) => [f, today.filter((r) => r.fn === f).length]));
check("every function has three rows or more that work with what is read today", Object.values(each).every((n) => n >= 3), each);
check("  and only \"Other\" has none", ROWS.PICK_ROWS.every((r) => (FUNCTIONS as readonly string[]).includes(r.fn) && r.fn !== "Other") && Object.keys(each).length === FUNCTIONS.length - 1);
check("a row's id is its own", new Set(ROWS.PICK_ROWS.map((r) => r.id)).size === ROWS.PICK_ROWS.length);
const signs = ROWS.PICK_ROWS.flatMap((r) => [...r.first, ...ROWS.secondSigns(r), ...r.state]);
check("every sign a row names exists", signs.every((x) => ROWS.signName(x) in ROWS.SIGNS), signs.filter((x) => !(ROWS.signName(x) in ROWS.SIGNS)));
check("a row whose sign nothing reads is marked so, and is in no list that works", ROWS.PICK_ROWS.filter((r) => ROWS.rowReader(r) === "none").length > 0 && ROWS.rowsFor({ news: true, history: true }).every((r) => ROWS.rowReader(r) !== "none"));
check("every row has a kind of help and says how long it holds", ROWS.PICK_ROWS.every((r) => r.open.length + r.led.length > 0 && r.days >= 90 && r.who.length > 0));

console.log("\n2. A moment");
const row = (id: string) => ROWS.PICK_ROWS.find((r) => r.id === id)!;
const at = (k: string, d: number, src: string, state = false): Any => ({ k, ...(k.includes(":") ? { fn: k.split(":")[1] } : {}), on: state ? "" : dago(d), src: state ? [] : [src], ...(state ? { state: true } : {}) });
const world = (facts: Any[], s = "none"): Any => ({ facts, know: () => ({ s }) });
const m = (fn: string, facts: Any[], s?: string) => E.momentFor(fn, world(facts, s), NOW);
check("two changes of one story make one", m("Sales", [at("gone:Sales", 20, "a"), at("job:Sales", 5, "b")])?.row.id === "SA01");
check("one change alone never does", !m("Sales", [at("gone:Sales", 20, "a")]) && !m("Sales", [at("raise", 5, "r")]) && !m("Finance", [at("raise", 5, "r")]));
check("a raise and nothing else, for any function", FUNCTIONS.every((f) => !m(f, [at("raise", 5, "r"), at("raise-2", 5, "r")])));
check("two facts from one record are one change", !m("Sales", [at("gone:Sales", 20, "a"), at("job:Sales", 5, "a")]));
check("a state is never one of the two", !m("Sales", [at("first:Sales", 5, "a"), at("founder:Sales", 0, "", true), at("open:Sales", 0, "", true)]));
check("  and a row that asks for one waits for it", !E.rowHolds(row("SA04"), world([at("first:Sales", 5, "a"), at("raise", 9, "r")]), NOW) && !!E.rowHolds(row("SA04"), world([at("first:Sales", 5, "a"), at("raise", 9, "r"), at("founder:Sales", 0, "", true)]), NOW));
check("a row with one change and one state takes its second from the same story, in another row", ROWS.PICK_ROWS.filter((r) => r.state.length && r.second.length < 2).every((r) => ROWS.storySigns(r.fn, r.story).every((x) => ROWS.secondSigns(r).includes(x))));
check("past its days it is over", !m("Sales", [at("gone:Sales", 200, "a"), at("job:Sales", 190, "b")]));
check("a leader in place: a seat is never the work", !m("Sales", [at("gone:Sales", 20, "a"), at("job:Sales", 5, "b")], "full-time") && m("Sales", [at("boss:Sales", 20, "a"), at("job:Sales", 5, "b")], "full-time")!.kinds.every((k) => k !== "fractional" && k !== "interim"));
check("nobody looked at who leads it: the moment stands and the work is not known", m("Sales", [at("gone:Sales", 20, "a"), at("job:Sales", 5, "b")], "unknown")?.kinds.length === 0);
check("only kinds the member takes on", !E.momentFor("Sales", world([at("gone:Sales", 20, "a"), at("job:Sales", 5, "b")]), NOW, ["project"]));

console.log("\n3. What a posting says");
check("words in a posting, by what it is about", postingAbout("You will recruit and train resellers in the west").includes("reseller") && !postingAbout("Answer the phone and greet visitors").length, postingAbout("You will recruit and train resellers in the west"));

console.log("\n4. One member's picks");
const [seed, s] = await Promise.all([T.loadSeed(), T.loadState()]);
const who = (k: Who) => T.tableInternals.memberIndex(seed, s).byId.get(`m_${k}`)!;
const mine = (await E.picksOf(seed, s, who("marcus"), NOW))!;
const whole = mine.whole.map((r) => r.companyId);
same("the companies with all six parts", whole, ["c_whole", "c_older"]);
if (process.argv.includes("--why")) console.log(JSON.stringify([mine.parts("c_older"), (await E.pickEngine(seed, s, NOW)).at("c_older")]));
const why = (id: string) => mine.parts(id).has.join();
check("nobody looked at the team page: no pick, and that page is read next", !whole.includes("c_noteam") && mine.near.some((x) => x.read.companyId === "c_noteam" && x.needs === "team"), [why("c_noteam"), mine.near.map((x) => [x.read.companyId, x.needs])]);
check("no email and nobody they know: that email is looked for next", mine.near.some((x) => x.read.companyId === "c_nomail" && x.needs === "email"), why("c_nomail"));
check("a raise alone is no moment", !mine.parts("c_raise").has.includes("moment") && !mine.parts("c_nojobs").has.includes("moment"));
check("a job posted 200 days ago is no reason, with a raise beside it", !mine.parts("c_oldjob").has.includes("moment"), mine.parts("c_oldjob"));
check("a sales leader in place: no seat to fill", !mine.parts("c_led").has.includes("work"), mine.parts("c_led").moment?.row.id);
for (const [id, w] of [["c_client", "their own client"], ["c_out", "Not for me"], ["c_snooze", "Not now"], ["c_deal", "one in their pipeline"], ["c_lost", "a lost deal"], ["c_retail", "another ideal client"]]) check(`never ${w}`, !whole.includes(id) && !mine.near.some((x) => x.read.companyId === id));
check("their proof is the case about the same work at the same kind of company", mine.parts("c_whole").why === "same", mine.parts("c_whole").why);
const dana = (await E.picksOf(seed, s, who("dana"), NOW))!;
check("no ideal client and no proof: no pick", dana.whole.length === 0);

console.log("\n5. Opportunities");
const opps = async (k: Who) => names((await TP.targetsPage(TOK[k], TM.targetsAsk({ tab: "opps", f: {} }), 0, 200))!.targets.rows.map((r) => r.id));
const o = await opps("marcus");
check("whole picks lead", o.slice(0, 2).sort().join() === ["c_older", "c_whole"].join(), o);
const need = (await NS.readNeed(TOK.marcus, NOW))!;
check("one whose change is older than Crystal Ball's 30 days says what happened, in the approved words", need.said.get(pub("c_older"))?.line === "No longer lists a Sales leader" && !!need.said.get(pub("c_older"))?.at, need.said.get(pub("c_older")));
const rank = o.slice(2).map((id) => need.ranks[pub(id)] ?? 0);
check("under them, the most parts first", rank.every((n, i) => !i || rank[i - 1] >= n), rank);
check("never one they left out, put off or lost, not even to fill the list", ["c_out", "c_snooze", "c_lost", "c_client"].every((x) => !o.includes(x)), o);
{
  process.env.RN_LIST_INDEX = "off";
  TP.forgetTargets("m_marcus");
  const plain = await opps("marcus");
  delete process.env.RN_LIST_INDEX;
  TP.forgetTargets("m_marcus");
  check("the same list without the index", plain.join() === o.join(), [plain, o]);
}
{
  // Nothing else to show: the best fits, up to five.
  const v = await T.buildView(TOK.marcus);
  const PM = await import("../app/post/model");
  const fits = v.companies.filter((c) => (idOf.get(c.id) ?? "").startsWith("c_quiet"));
  const base = TM.baseRows(PM.deriveAll(fits), v.me!);
  const list = (picks: Any) => TM.targetLists(TM.targetRows(base, v.me!, { counts: null, warm: null, lockedAt: null, signs: [], picks, inPipe: new Set() })).opps.map((r) => idOf.get(r.i.c.id));
  same("nothing else to show: the best fits are there", list({}) as string[], ["c_quiet1", "c_quiet2", "c_quiet3"]);
  check("  but never one they put away", !list({ [pub("c_quiet1")]: -1 }).includes("c_quiet1"));
  check("  and nobody's list moves while RN_NEED is off", list(null).length === 0);
  const { memberList } = await import("../lib/list/targets");
  const idx = memberList(fits, v.me!, { counts: null, warm: null, lockedAt: null, signs: [], picks: {}, inPipe: new Set(), open: new Set() }, null);
  check("  the same from the index", idx.lists.opps.length === 3);
}
const freeNeed = (await NS.readNeed(TOK.renee, NOW))!;
const listed = names([...freeNeed.said.keys()]);
check("Free: its ranks are only of the companies its Crystal Ball lists", Object.entries(freeNeed.ranks).every(([id, n]) => n < 0 || freeNeed.said.has(id)) && !listed.includes("c_older"), [listed, freeNeed.ranks]);

console.log("\n6. Home, Crystal Ball and the connector");
const mv = (await MV.movesFor(TOK.marcus, { nowMs: NOW }))!;
check("Home's first card is the best whole pick", idOf.get(mv.wire.list[0]?.id) === whole[0], [names(mv.wire.list.map((x) => x.id)), whole]);
check("  the other whole pick is next", idOf.get(mv.wire.list[1]?.id) === whole[1], names(mv.wire.list.map((x) => x.id)));
const ball = names((await MV.crystalPage(TOK.marcus, null, "30d"))!.rows.map((r) => r.id));
check("Crystal Ball leads with the same two", ball.slice(0, 2).join() === whole.join(), ball);
const found = (await J.findClients({ member: (await T.memberForToken(TOK.marcus))!, origin: "https://merlin.example" } as Any, { limit: 10 })) as Any;
check("find_clients too", names(found.clients.map((c: Any) => c.company_id)).slice(0, 2).join() === whole.join(), names(found.clients.map((c: Any) => c.company_id)));
const sent = JSON.stringify([mv.wire, mv.companies, found, (await TP.targetsPage(TOK.marcus, TM.targetsAsk({ tab: "opps", f: {} }), 0, 200))]);
check("no kind of help, no rule and no part count is ever sent", !/"(?:kinds?_of_help|wish|parts|picks|ranks|whole)"|\bSA0\d\b/.test(sent), /"(?:kinds?_of_help|wish|parts|picks|ranks|whole)"|\bSA0\d\b/.exec(sent) && sent.slice(sent.search(/"(?:kinds?_of_help|wish|parts|picks|ranks|whole)"|\bSA0\d\b/) - 200).slice(0, 400));

console.log("\n6b. What a change reads as");
{
  const SAY = await import("../lib/picks/say");
  const W = await import("../app/post/ui3/companies/words");
  const FI = await import("../app/post/ui3/companies/filters");
  const jobs = [["Marketing Manager", "Marketing"], ["Account Manager for Vera Tran", "Sales"], ["Chief Executive Officer", "Executive"], ["General Manager", "Executive"], ["Salesforce Migration Lead", "RevOps"], ["Salesforce Administrator", "RevOps"], ["VP of Sales", "Sales"], ["Staff Accountant", "Finance"], ["GTM Engineer", "AI GTM"]].map(([t, f], i) => role(t, f, 3 + i));
  jobs.push(role("Founding Accountant", "Finance", 6, { c: { first: true } }), role("VP of Finance", "Finance", 100, { l: true }));
  const job = (t: string) => `job:${jobs.find((x) => x.t === t)!.u}`;
  const event = (k: string, more: Any = {}) => ({ k, on: dago(more.d ?? 9), about: `mark-${k}-${JSON.stringify(more).length}`, read: ago(1), ...more });
  const line = (k: string, o: { d?: number; src?: string; ev?: Any; ctx?: Any; locked?: boolean; hides?: boolean } = {}) => {
    const d = o.d ?? 9;
    const ctx = { s: { careerRoles: { c_x: { at: ago(1), roles: jobs } }, news: o.ev ? { c_x: { at: ago(1), ev: [o.ev] } } : {} }, nowMs: NOW, raises: new Map(), deals: new Map(), ...o.ctx } as Any;
    const f = { k, ...(k.includes(":") && !k.startsWith("news") && !k.startsWith("words") && !k.startsWith("sys") ? { fn: k.split(":")[1] } : {}), on: dago(d), src: [o.src ?? (o.ev ? `news:${o.ev.k}:${o.ev.about}` : "x")] };
    // The other change has no line of its own.
    return SAY.pickSign(ctx, "c_x", { a: f, b: { k: "moved", on: dago(400), src: ["y"] } } as Any, { locked: !!o.locked, company: () => (o.hides ? null : "Norwood Dental"), investor: () => (o.hides ? null : "Harborline Capital") }, NOW);
  };
  const raises = (...xs: [number, number | null][]) => ({ raises: new Map([["c_x", xs.map(([d, sold]) => ({ ...raise("c_x", d), firstSale: null, sold }))]]) });
  const deal = (more: Any, d = 9) => ({ deals: new Map([["c_x", [{ on: dago(d), add: false, by: "f1", owns: true, ...more }]]]) });
  const soft = (more: Any = {}) => ({ past: new Map([["c_x", [{ k: "soft", t: "Salesforce", f: dago(4), ...more }]]]) });
  // [what it is, the line, the line at a locked company], null where nothing is said.
  const table: [string, Parameters<typeof line>, string | null, string | null][] = [
    ["a raise", ["raise", { ctx: raises([9, 12_000_000]) }], "Raised $12 million", "Raised money"],
    ["  with no amount on file", ["raise", { ctx: raises([9, null]) }], "Raised money", "Raised money"],
    ["a second raise", ["raise-2", { ctx: raises([9, 4e6], [300, 3e6]) }], "Raised money again", "Raised money again"],
    ["  one raise that grew is no second one", ["raise-2", { ctx: raises([9, 7_500_000]) }], "Raised $7.5 million", "Raised money"],
    ["a new owner", ["owner", { ctx: deal({}) }], "Acquired by Harborline Capital", "Has a new owner"],
    ["  whose name is not theirs to see", ["owner", { ctx: deal({}), hides: true }], "Has a new owner", "Has a new owner"],
    ["  a stake only", ["owner", { ctx: deal({ owns: false }) }], "An investor just took a stake", "An investor just took a stake"],
    ["  a stake 61 days ago", ["owner", { d: 61, ctx: deal({ owns: false }, 61) }], "An investor took a stake", "An investor took a stake"],
    ["joined another company", ["joined", { ctx: deal({ add: true, into: "c_y" }) }], "Joined Norwood Dental", "Joined a larger company"],
    ["  one that is locked for them", ["joined", { ctx: deal({ add: true, into: "c_y" }), hides: true }], "Joined a larger company", "Joined a larger company"],
    ["it bought one", ["joined", { ev: event("joined", { side: "buyer", who: "Birchwell Software" }) }], "Just acquired Birchwell Software", "Just acquired a company"],
    ["  61 days ago", ["joined", { d: 61, ev: event("joined", { d: 61, side: "buyer", who: "Birchwell Software" }) }], "Acquired Birchwell Software", "Acquired a company"],
    ["  two that merged", ["joined", { ev: event("joined", { side: "merged" }) }], null, null],
    ["  a deal that is not closed", ["news:joined", { ev: event("joined", { side: "buyer", who: "Birchwell Software", signed: true }) }], null, null],
    ["hiring that jumped", ["hiring"], "Hiring a lot more people", "Hiring a lot more people"],
    ["one job", ["job:Marketing", { src: job("Marketing Manager") }], "Hiring a Marketing Manager", null],
    ["  a title with a name in it", ["job:Sales", { src: job("Account Manager for Vera Tran") }], null, null],
    ["what a post talks about", ["words:billing"], "Wants help with billing", "Wants help with billing"],
    ["  a topic with no plain name", ["words:ai"], null, null],
    ["one job where the post says it is the first", ["first:Finance", { src: job("Founding Accountant"), ctx: { s: { careerRoles: { c_x: { at: ago(1), roles: jobs.filter((x) => x.t === "Founding Accountant") } } } } }], "Making its first Finance hire", "Making its first Finance hire"],
    ["  the same post, with older jobs like it open there", ["first:Finance", { src: job("Founding Accountant") }], "Hiring a Founding Accountant", null],
    ["  one job, and nothing says it is the first", ["first:Finance", { src: job("Staff Accountant") }], "Hiring a Staff Accountant", null],
    ["two manager jobs", ["managers", { src: "m" }], "Hiring managers", "Hiring managers"],
    ["a GTM job", ["ai-job", { src: job("GTM Engineer") }], "Hiring a GTM engineer", "Hiring a GTM engineer"],
    ["a long search", ["search:Finance", { d: 40, src: job("VP of Finance") }], "Still hiring a Finance leader after 100 days", "Still hiring a Finance leader after 100 days"],
    ["a CEO search", ["search:Executive", { src: job("Chief Executive Officer") }], "Looking for a new CEO", "Looking for a new CEO"],
    ["  a general manager is no CEO", ["leader-job:Executive", { src: job("General Manager") }], null, null],
    ["a move to a system", ["sys:crm", { src: job("Salesforce Migration Lead") }], "Switching to a new CRM", "Switching to a new CRM"],
    ["  a job that only names one", ["sys:crm", { src: job("Salesforce Administrator") }], null, null],
    ["a new system, seen to come", ["sys:crm", { src: job("Salesforce Administrator"), ctx: soft() }], "Now using Salesforce", null],
    ["  one that was there at the first look", ["sys:crm", { src: job("Salesforce Administrator"), ctx: soft({ b: 1 }) }], null, null],
    ["new on its website", ["contact-sales"], "Added Contact sales to its website", null],
    ["  short names nobody can place", ["names"], null, null],
    ["its prices", ["price"], "Changed its prices", "Changed its prices"],
    ["its partner page", ["partner-menu"], "Added a partner page", "Added a partner page"],
    ["a new office", ["news:site", { ev: event("site", { site: "office", city: "new york" }) }], "Opening an office in New York", "Opening a new office"],
    ["  abroad, with no city", ["news:site", { ev: event("site", { site: "office", place: "Germany" }) }], "Opening an office in Germany", "Opening a new office"],
    ["  a plant", ["news:site", { ev: event("site", { site: "plant", city: "austin" }) }], null, null],
    ["a new market", ["news:market", { ev: event("market", { place: "Germany" }) }], "Entering Germany", null],
    ["a new product", ["news:launch", { ev: event("launch") }], "Launched a new product", "Launched a new product"],
    ["the end of one", ["news:ending", { ev: event("ending", { ends: dago(-60) }) }], null, null],
    ["job cuts", ["news:cut", { ev: event("cut") }], null, null],
    ["a CEO no longer listed", ["gone:Executive"], "No longer lists its CEO", "No longer lists its CEO"],
  ];
  for (const [what, [k, o], full, short] of table) {
    const [open, shut] = [line(k, o), line(k, { ...o, locked: true })];
    check(`${what}: ${full ?? "nothing is said"}${short === full ? "" : `; locked: ${short ?? "nothing"}`}`, (open?.line ?? null) === full && (shut?.line ?? null) === short && [open, shut].every((g) => !g || !!g.at), [open, shut]);
  }
  const said = table.flatMap(([, [k, o]]) => [line(k, o), line(k, { ...o, locked: true })]).filter((g) => !!g) as Any[];
  check("the line on the page is the same one, and it says nothing the locked one left out", said.every((g) => W.sigHead(g, NOW) === g.line) && table.every(([, [k, o]]) => !/Birchwell|Norwood|Harborline|\$|Germany|New York/.test(JSON.stringify(line(k, { ...o, locked: true })) ?? "")));
  check("a long search has the day it was first seen", line("search:Finance", { d: 40, src: job("VP of Finance") })?.at === dago(100), line("search:Finance", { d: 40, src: job("VP of Finance") }));
  same("what a job post talks about, in the approved words", Object.entries(W.HELP_WITH).map(([k, v]) => `${k}: ${v}`), ["segment: a new customer segment", "launch: a product launch", "board: board reporting", "billing: billing", "contracts: contracts", "bigger: selling to larger companies", "retention: renewals", "free: converting free users", "reseller: reseller training", "usage: usage-based pricing"]);
  check("a sign that opens to a company they lose is cut back to the short line", table.every(([, [k, o], , short]) => ((g) => !g || (SAY.bare(g).line || null) === short)(line(k, o))), table.map(([w, [k, o], , short]) => [w, ((g) => g && SAY.bare(g).line)(line(k, o)), short]).filter((x) => x[1] !== undefined && (x[1] || null) !== x[2]));
  check("no line names a person, and only the last 60 days are \"just\"", said.every((g) => !people.some(([, n]) => g.line.includes(n)) && !/Pat Quillmade/.test(g.line) && (!/\bjust\b/i.test(g.line) || Date.parse(g.at) >= NOW - 61 * DAY)));
  check("a merger is under Strong fit, never under Acquisitions", FI.sigOf(false, { kind: "news", say: { news: "joined", vague: 1 } }, true) === "fit" && FI.sigOf(false, { kind: "news", say: { news: "joined" } }, true) === "bought");
  {
    const { investorIn } = await import("../app/post/crystal/crystalModel");
    const { sawClause } = await import("../lib/moveNote");
    const g = line("joined", { ctx: deal({ add: true, into: "c_y" }) })!;
    const r = { id: "x", kinds: [g.kind], lines: [g.line], sigs: [g] };
    check("Crystal Ball's title says it joined one, never that an investor took a stake, and no note says so", investorIn(r) === "Joined Norwood Dental" && sawClause(r, "Fernhill Data") === null && investorIn({ lines: ["x"] }) === "An investor just took a stake");
  }
  check("amounts", [750_000, 999_900, 1_000_000, 2_530_000, 12_000_000, 1_240_000_000].map(SAY.moneySay).join() === "$750,000,$1 million,$1 million,$2.5 million,$12 million,$1.2 billion", [750_000, 999_900, 1_000_000, 2_530_000, 12_000_000, 1_240_000_000].map(SAY.moneySay));
}

console.log("\n7. What the night reads first");
NEAR.forgetNear();
const near = await NEAR.nearFirst(NOW);
check("a team page, by whose pick it would finish", near.at.team.has("c_noteam") && !near.at.team.has("c_whole"), [...near.at.team]);
check("an email, for the leader the pick writes to", near.people.get("c_nomail") === pid("c_nomail"));
check("near ones first in their own order, the rest as they were", NEAR.putFirst(["a", "b", "c", "d"], (x) => x, new Map([["d", 0], ["b", 1]])).join("") === "dbac");
const targets = await T.leadersTargets();
check("the team page reader takes it before every other", targets[0]?.companyId === "c_noteam", targets.map((t) => t.companyId));
delete process.env.RN_NEED;
const off = await T.leadersTargets();
check("  off: the same companies, in the order they had", off.length === targets.length && (await NEAR.nearFirst(NOW)).at.team.size === 0);
process.env.RN_NEED = "1";

console.log("\n8. What came of a pick");
const { RULE_IDS } = await import("../lib/picks/ids");
const { STEPS } = await import("../lib/steps/spec");
same("a count can name every rule, and nothing else", [...RULE_IDS].sort(), ROWS.PICK_ROWS.map((r) => r.id.toLowerCase()).sort());
const steps = () => (globalThis as Any).__merlinSteps;
/** What waits for the weekly totals, as "week|word": how many. */
const counted = (): Record<string, number> => Object.fromEntries(steps()?.weeks ?? []);
const queued = () => (steps()?.queue ?? []).filter((r: Any) => /suggestion/.test(JSON.stringify(r)));
const told = () => Object.entries(counted()).map(([k, n]) => `${k.split("|")[1]?.split(":")[1]} ${n}`).sort();
LEARN.noteDid("m_marcus", { type: "pipeline.sent", companyId: pub("c_whole") }, NOW);
check("off by default", !LEARN.learnOn() && !told().length);
process.env.RN_PICK_LEARN = "1";
check("  and off while steps are not recorded at all", !LEARN.learnOn());
Object.assign(process.env, { RN_EVENTS: "1", DATABASE_URL: "postgres://nobody@127.0.0.1:9/none" });
{
  const { countsSuggestions, countSuggestion, rememberShown } = await import("../lib/steps/store");
  const { POLICY } = await import("../lib/policy/core");
  const is = POLICY.version;
  Object.assign(POLICY, { version: "1.17" });
  const joined = { grow: { agreed: { x: { v: "1.17", how: "join" } } } } as never;
  rememberShown("m_marcus", [{ companyId: "c_whole", rule: "sa04" }]);
  await countSuggestion("m_marcus", "c_whole", "note", NOW);
  check("Privacy 1.18 not in the code: the switch does nothing, and nothing is counted by any other way", !LEARN.learnOn() && !told().length && !countsSuggestions(joined, "x", Date.parse("2030-01-01T00:00:00Z")), told());
  steps().shown.clear();
  // As it is once 1.18 is posted, for the rest.
  Object.assign(POLICY, { version: is === "1.17" ? "1.18" : is });
}
check("on with the switch, the steps and RN_NEED", LEARN.learnOn());
await LEARN.did("m_marcus", { what: "note", pub: pub("c_whole") }, NOW);
check("a whole pick they were never shown: nothing", !told().length && !queued().length, [told(), queued()]);
{
  // A page the member opens is what shows them.
  const { NextRequest } = await import("next/server");
  const { GET } = await import("../app/api/table/route");
  const open = (more: string) => (GET as Any)(new NextRequest("https://merlin.example/api/table?targets=1&tab=opps&n=200", { headers: { cookie: `rn_table=${TOK.marcus}${more}` } })) as Promise<Response>;
  const has = async (want: boolean) => { for (let i = 0; i < 40 && steps().shown?.has("m_marcus") !== want; i++) await new Promise((r) => setTimeout(r, 50)); return !!steps().shown?.has("m_marcus"); };
  await open("; rn_as_member=1");
  await new Promise((r) => setTimeout(r, 500));
  const asMember = !!steps().shown?.has("m_marcus");
  const page = await open("");
  const got = await has(true);
  const mine = [...(steps().shown?.get("m_marcus")?.keys() ?? [])];
  check("opening Companies shows them its whole picks, and those alone; an admin looking as a member shows nothing", page.status === 200 && !asMember && got && mine.includes("c_whole") && !mine.some((x: string) => ["c_client", "c_retail", "c_quiet1"].includes(x)), [page.status, asMember, mine]);
}
await LEARN.did("m_marcus", { what: "notnow", pub: pub("c_client") }, NOW);
await LEARN.did("m_marcus", { what: "reply", pub: pub("c_retail") }, NOW);
await LEARN.did("m_marcus", { what: "won", deal: "pl1" }, NOW);
await LEARN.did("m_marcus", { what: "note", pub: pub("c_quiet1") }, NOW);
check("their own client, one outside their ideal client, one in their pipeline already and one with no whole pick: nothing, even on the same page", !told().length && !queued().length, [told(), queued()]);
await LEARN.did("m_marcus", { what: "note", pub: pub("c_whole") }, NOW);
await LEARN.did("m_marcus", { what: "note", pub: pub("c_whole") }, NOW);
await LEARN.did("m_marcus", { what: "won", pub: pub("c_whole") }, NOW);
same("a whole pick they were shown: what came of it, once each", told(), ["note 1", "won 1"]);
check("  only a week, a rule and what came of it: no time, no visit, no member and no company", !queued().length && Object.keys(counted()).length === 2 && Object.keys(counted()).every((k) => /^\d{4}-\d\d-\d\d\|[a-z]{2}\d\d:[a-z]+$/.test(k) && new Date(`${k.slice(0, 10)}T00:00:00Z`).getUTCDay() === 1), [counted(), queued()]);
check("  and it is no step of theirs", !("suggestion" in STEPS));
check("what each action says", LEARN.outcomeOf({ type: "move", op: "snooze", id: "x" })?.what === "notnow" && LEARN.outcomeOf({ type: "pipeline.move", id: "d", stage: "meeting" })?.what === "meeting" && LEARN.outcomeOf({ type: "pipeline.won", id: "d" })?.what === "won" && LEARN.outcomeOf({ type: "unlock", id: "d" }) === null);
{
  const { countsSuggestions } = await import("../lib/steps/store");
  const { POLICY } = await import("../lib/policy/core");
  const start = Date.parse(`${POLICY.starts}T12:00:00Z`);
  const w = (v: string) => ({ grow: { agreed: { x: { v, how: "join" } } } }) as Any;
  check("joined with 1.18: from joining", countsSuggestions(w("1.18"), "x", start - 9 * DAY));
  check("joined before it: only once its days are over", !countsSuggestions(w("1.17"), "x", start - 1000) && countsSuggestions(w("1.17"), "x", start) && !countsSuggestions({} as Any, "x", start - 1000));
  await LEARN.shown?.(TOK.vera, [pub("c_whole")], NOW);
  await T.tableInternals.mutate((d: Any) => void (d.grow.agreed.m_vera.v = "1.17"));
  const n = JSON.stringify(counted());
  await LEARN.did("m_vera", { what: "note", pub: pub("c_whole") }, start - DAY);
  check("  and until then nothing even waits", JSON.stringify(counted()) === n && !queued().length);
}
await T.perform(TOK.marcus, { type: "settings", steps: false } as Any, "https://merlin.example");
{
  const n = JSON.stringify(counted());
  await LEARN.did("m_marcus", { what: "meeting", pub: pub("c_whole") }, NOW);
  check("\"Let Merlin record what I do\" off: nothing more is counted", JSON.stringify(counted()) === n && !queued().length, counted());
}
for (const k of ["RN_EVENTS", "DATABASE_URL", "RN_PICK_LEARN"]) delete process.env[k];

console.log("\n9. The admin's count");
const D = (await import("../lib/picks/dry")) as Any;
const { dryPicks } = await import("../lib/picks/dry");
const dry = await dryPicks("m_vera", NOW);
check("by function, and the admin's own best", dry.byFunction?.Sales?.members === 3 && dry.byFunction.Sales.whole >= 2 && dry.yours?.ten[0]?.parts === 6 && dry.yours.ten.length <= 10, dry);
{
  // A count that takes long: the page answers with their own best and how far it is, and the next one has the count.
  D.forgetCount?.();
  const quick = (await D.dryPicks("m_vera", NOW, 0)) as Any;
  const { dryHtml } = await import("../lib/picks/dryPage");
  check("a count not ready yet: their own best all the same, and the page opens again by itself", quick.byFunction === null && quick.counting?.of === 4 && quick.yours.ten.length > 0 && /http-equiv="refresh"/.test(dryHtml(quick)) && /Counting/.test(dryHtml(quick)), [quick.byFunction, quick.counting]);
  const then = (await D.dryPicks("m_vera", NOW)) as Any;
  const kept = (await D.dryPicks("m_vera", NOW + 59 * 60_000)) as Any;
  const later = (await D.dryPicks("m_vera", NOW + 61 * 60_000)) as Any;
  check("then the count, kept for an hour", !!then.byFunction && !then.counting && kept.countedAt === then.countedAt && later.countedAt !== then.countedAt, [then.countedAt, kept.countedAt, later.countedAt]);
  D.forgetCount?.();
}
const { NextRequest } = await import("next/server");
const { GET } = await import("../app/api/admin/picks/route");
const get = (k: Who, q = "") => (GET as Any)(new NextRequest(`https://merlin.example/api/admin/picks${q}`, { headers: { cookie: `rn_table=${TOK[k]}` } })) as Promise<Response>;
const opened = await get("vera");
const html = await opened.text();
const no = await get("marcus");
check("for admins alone, and a refusal is a page too", opened.status === 200 && no.status === 403 && /Only admins can see this/.test(await no.text()) && (await get("marcus", "?json")).status === 403);
check("a page to read, kept by nothing on the way", /text\/html/.test(opened.headers.get("content-type") ?? "") && opened.headers.get("cache-control") === "no-store" && /<h1>Your best companies today<\/h1>/.test(html));
const rawDry = await (await get("vera", "?json")).json();
check("?json is the same count as raw data", JSON.stringify(rawDry.byFunction) === JSON.stringify(dry.byFunction) && rawDry.yours.ten.length === dry.yours!.ten.length, rawDry);
const top1 = dry.yours!.ten[0];
const text = html.replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
check("a row: the company and its link, two dated changes with their pages, the work, their proof, the person and the way in",
  html.includes(`<a href="${top1.open}">${top1.company}</a>`) && top1.changes.length === 2 && top1.changes.every((c) => /^\d{4}-\d\d-\d\d$/.test(c.day) && text.includes(c.say) && !!c.link && html.includes(`>${c.from}</a>`)) &&
  /Likely work [A-Z][a-z, -]+ work in Sales/.test(text) && text.includes("Your closest case study: A first sales team") && /Win rate from 12% to 24%/i.test(text) && text.includes("Pat Quillmade, CEO") && /Way in (Write to them\. Their work email is on file\.|Go through|Somebody)/.test(text), { top1, text: text.slice(0, 1500) });
check("  the days and links are the ones on file", top1.changes.some((c) => c.say === "Raised about $6M" && c.day === dago(14) && /sec\.gov/.test(c.link ?? "")) && top1.changes.some((c) => /^Posted its first Sales job: Account Executive$/.test(c.say) && c.day === dago(5) && /^https:\/\/jobs\.example\//.test(c.link ?? "")), top1.changes);
check("fewer than ten: how many, and the part missing most often", new RegExp(`${dry.yours!.whole === 1 ? "1 company has" : `${dry.yours!.whole} companies have`} everything today\\. The part missing most often is `).test(text) && dry.yours!.whole < 10, text.slice(0, 400));
check("  a company with a part missing says which, under its own heading", dry.yours!.ten.length === dry.yours!.whole || /Almost there .*Still missing: /.test(text));
const { copyText, shortLine } = await import("../lib/picks/dryPage");
const copy = copyText(dry);
check("Copy: the count by function, with no company in it", /^Whole picks by function, /.test(copy) && /Sales: \d+ whole picks?, \d+ of 3 members with one/.test(copy) && !companies.some((c) => copy.includes(c.fields.name)) && html.includes('id="copy"'), copy);
check("ten or more: no such line", shortLine({ ...dry.yours!, whole: 10 }) === null);
check("no dash is used as a pause, and nothing on file is said wrong for being off", !/[\u2014\u2013]| - /.test(text) && /Not counted yet: company news, and changes to prices and menus\./.test(text), text.slice(-400));
check("somebody whose name nobody may see is no person to write to", E.personAt({ top } as Any, ["Executive"], NOW, () => true) === null && E.personAt({ top: { ...top, california: true } } as Any, ["Executive"], NOW) === null && !!E.personAt({ top } as Any, ["Executive"], NOW, () => false));
const before = JSON.stringify((await T.loadState()));
await get("vera");
check("opening it changes nothing on file", JSON.stringify(await T.loadState()) === before);
check("facts: a job past 180 days is not read at all", F.OLD_POSTING_DAYS === 180);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
