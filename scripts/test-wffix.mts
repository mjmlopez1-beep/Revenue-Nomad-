/**
 * Workflows launch fixes (scripts/test-wffix.mts), from an outside test of the live build:
 *
 *   1. An If, Filter or Switch with nothing to check is refused at save, publish and run, in plain words.
 *   2. Conditions in full: field, operator, value, All or Any, a Switch with several paths and Other.
 *   3. Test workflow runs the version on the screen, unsaved changes included, and says which.
 *   4. Free gets 1 live workflow and workflows that start free: on in one tap, a sample to see it work,
 *      and a second turn-on says the limit at that moment with the way through.
 *   5. Reconnect at the right time goes to the person who changed jobs only, with no automatic follow-up.
 *   6. Ultra and proposal templates say Coming soon; the call templates hide while call triggers are off.
 *   7. The new outcome templates run on existing triggers and steps, each on the plan it says.
 *
 * In process, on a made-up seed in a temporary data dir, fetch replaced. Run with RN_ULTRA and
 * RN_PROPOSALS on (test-all.sh) and off (production defaults): the checks that depend on them set
 * them themselves, so both pass.
 *
 *   npx tsx scripts/test-wffix.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-wffix-"));
const HOUR = 3_600_000;
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const ORIGIN = "https://post.example.com";
const FLAGS0 = { ultra: process.env.RN_ULTRA, proposals: process.env.RN_PROPOSALS };
const future = iso(t0 + 300 * DAY);
const seed = {
  builtAt: iso(t0 - 60 * DAY),
  members: [
    { id: "mem_free", name: "Frankie Free", email: "frankie@free.example", title: "Fractional CRO", token: "tok-free-00001" },
    { id: "mem_pro", name: "Pat Pro", email: "pat@pro.example", title: "Fractional CMO", token: "tok-pro-000001" },
  ],
  companies: [
    { id: "c_north", fields: { name: "Northwind Clinics", website: "northwind.example", industry: "Hospitals and Health Care", employees: "51-200", hq: "Denver, CO" } },
    { id: "c_ember", fields: { name: "Ember Analytics", website: "ember.example", industry: "Software Development", employees: "51-200", hq: "Chicago, IL" } },
  ],
  engagements: [{ id: "e_north_sales", companyId: "c_north", fields: { source: "Published engagement", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-01", status: "Active" } }],
  contacts: [{ id: "p_north_ceo", companyId: "c_north", fields: { name: "Dana Whit", title: "CEO", relationship: "Decision maker", email: "dana@northwind.example" } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const seen = iso(t0 - 2 * DAY);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_north.identity": ["mem_free", "mem_pro"], "c_ember.identity": ["mem_free", "mem_pro"] },
    seen: { mem_free: seen, mem_pro: seen },
    profiles: { mem_free: { function: "Sales", onboarded: true, ui3: true }, mem_pro: { function: "Marketing", onboarded: true, ui3: true } },
    follows: { mem_free: ["c_north"], mem_pro: ["c_north"] },
    // Frankie's trial ended two weeks ago: Free.
    billing: { members: { mem_pro: { tier: "pro", proUntil: future }, mem_free: { trialStartedAt: iso(t0 - 30 * DAY), trialEndsAt: iso(t0 - 16 * DAY) } }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "40", RN_PUBLIC_URL: ORIGIN, RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RN_BILLING: "1", RN_ID_SECRET: "test-id-secret-not-real", STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key", STRIPE_WEBHOOK_SECRET: "whsec_madeup", STRIPE_PRICE_MONTH: "price_month_madeup", STRIPE_PRICE_YEAR: "price_year_madeup", RESEND_API_KEY: "re_test_key", RN_EMAIL_FROM: "Merlin <alerts@merlin.example>" });
for (const k of ["RN_FREE_COMPANY", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_SEND", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RN_GOOGLE", "RN_GOOGLE_API_TEST", "RN_CALL_TRIGGERS", "RN_FUNDING", "RN_UI3", "RN_SOON"]) delete process.env[k];
const flags = (on: boolean) => {
  if (on) Object.assign(process.env, { RN_ULTRA: "on", RN_PROPOSALS: "on" });
  else for (const k of ["RN_ULTRA", "RN_PROPOSALS"]) delete process.env[k];
};

const calls: { url: string; raw: string }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  calls.push({ url, raw: typeof init?.body === "string" ? init.body : "" });
  return new Response(JSON.stringify({ id: "x", ok: true }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 1400)}`}`);
};
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

async function main() {
  const t = await import("../lib/table");
  const W = await import("../lib/workflows");
  const G = await import("../lib/workflows/graph");
  const GR = await import("../lib/workflows/graphRun");
  const SM = await import("../lib/workflows/simple");
  const ST = await import("../lib/workflows/starters");
  const CO = await import("../lib/workflows/conditions");
  const P = await import("../app/post/ui3/work/workflows/plan");
  const { FUNCTIONS } = await import("../lib/tableFields");
  const { DESK_PRESETS } = await import("../lib/workflows/desk");
  const n = await import("../lib/notify");
  const RUN = await import("../lib/workflows/run");
  const R = await import("../app/api/workflows2/route.ts");
  const { NextRequest } = await import("next/server");
  const T = t.tableInternals;
  const pub = T.pubId;
  const FREE = "tok-free-00001";
  const PRO = "tok-pro-000001";
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await n.settled();
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const route = async (tok: string, method: "GET" | "POST", body?: unknown, q = "") => {
    const req = new NextRequest(`${ORIGIN}/api/workflows2${q}`, { method, headers: { cookie: `rn_table=${tok}`, ...(method === "POST" ? { "content-type": "application/json", origin: ORIGIN } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const res = await (method === "POST" ? R.POST : R.GET)(req as never, undefined as never);
    return { status: res.status, j: (await res.json().catch(() => ({}))) as Record<string, any> };
  };
  const st = () => t.loadState();
  const graphs = async (mem: string) => (await st()).workflows?.[mem]?.graphs ?? [];
  const runsOf = async (mem: string, wf: string) => ((await st()).workflows?.[mem]?.graphRuns ?? []).filter((r) => r.wf === wf && !r.test);
  const bells = async (mem: string, re: RegExp) => ((await st()).inbox?.[mem] ?? []).filter((x) => re.test(x.line));
  const node = (id: string, type: string, name: string, settings: Record<string, unknown>, y: number) => ({ id, type, name, on: true, settings, pos: { x: 0, y } });
  const edge = (from: string, out: string, to: string) => ({ id: `e_${from}_${to}`, from, out, to });
  const ev = (mem: string, trigger: string, key: string, companyId: string | null, more: Record<string, unknown> = {}) => ({ memberId: mem, key, trigger, at: iso(Date.now()), companyId, line: `Made-up event ${key}`, href: companyId ? `/?c=${pub(companyId)}` : "/?p=alerts", lists: [], radar: false, follows: false, ...more }) as never;
  const page = src("app/post/ui3/work/workflows/WorkflowsPage.tsx");
  const canvas = src("app/post/ui3/work/workflows/Canvas.tsx");
  const condUi = src("app/post/ui3/work/workflows/Conditions.tsx");
  const plan = (paid: boolean) => ({ tier: paid ? "pro" : "free", paid, proposals: paid, evidence: paid });
  const prices = { company: 0, companyFull: 0, ballFree: true, opensLeft: 0, person: 0, detail: 1 };
  const sw = { funding: false, calls: false, send: false };

  /* ---------- 1. empty conditions ---------- */
  console.log("\n1. An If, Filter or Switch with nothing to check");
  check("the engine never treats no conditions as true", G.matchAll({ conditions: [], match: "all" }, { Function: "Sales" }) === false && G.matchAll({}, {}) === false && G.matchAll({ conditions: [], match: "any" }, {}) === false);
  const emptyIf = { nodes: [node("t", "trig.known", "Someone I know changes jobs", { scope: { kind: "contacts" } }, 0), node("i", "logic.if", "Check if", {}, 140), node("b", "notify.bell", "Tell me", { text: "It passed" }, 280)], edges: [edge("t", "main", "i"), edge("i", "yes", "b")] };
  const ver = (v: { nodes: unknown[]; edges: unknown[] }) => G.cleanVersion(v, 1, iso(t0));
  const c1 = G.checkGraph(ver(emptyIf), plan(true) as never, prices, sw, []);
  check("save's check refuses an If with no condition, in plain words", !c1.ok && c1.problems.some((p) => p === "Check if has no condition yet, so it can't pick a path. Add one, like Function is Sales."), c1.problems);
  const emptySwitch = { nodes: [node("t", "trig.known", "Someone I know changes jobs", { scope: { kind: "contacts" } }, 0), node("s", "logic.switch", "Pick by function", { field: "Function", cases: [] }, 140), node("b", "notify.bell", "Tell me", {}, 280)], edges: [edge("t", "main", "s"), edge("s", "other", "b")] };
  const c2 = G.checkGraph(ver(emptySwitch), plan(true) as never, prices, sw, []);
  check("…and a Switch with no paths, saying Other takes the rest", !c2.ok && c2.problems.some((p) => /Pick by function has no cases yet\. Add at least one, like Sales\. Anything else takes Other\./.test(p)), c2.problems);
  const noValue = { ...emptyIf, nodes: emptyIf.nodes.map((x) => (x.id === "i" ? { ...x, settings: { conditions: [{ field: "Function", op: "is", value: "" }] } } : x)) };
  check("…and a condition with no value to compare with", G.checkGraph(ver(noValue), plan(true) as never, prices, sw, []).problems.includes("Check if: give Function a value to compare with."));
  const notNum = { ...emptyIf, nodes: emptyIf.nodes.map((x) => (x.id === "i" ? { ...x, settings: { conditions: [{ field: "Ways in", op: "over", value: "lots" }] } } : x)) };
  check("…and more than a word that isn't a number", G.checkGraph(ver(notNum), plan(true) as never, prices, sw, []).problems.includes("Check if: Ways in more than needs a number."));
  const sv = await route(PRO, "POST", { op: "save", name: "Empty check", mode: "advanced", version: emptyIf });
  check("save refuses it with the same words (400)", sv.status === 400 && /has no condition yet/.test(sv.j.error ?? ""), sv);
  // Stored before this fix (or by hand): publish refuses it, and a run refuses at the step, whatever "If this step fails" says.
  await T.mutate((d) => {
    const w = RUN.wfIn(d, "mem_pro") as { graphs?: unknown[] };
    (w.graphs ??= []).push({ id: "wf_emptydraft", name: "Old empty check", on: false, live: null, draft: ver(emptyIf), versions: [], cap: null, warn: null, notifyOnFail: true, createdAt: iso(t0), updatedAt: iso(t0) });
    const skipIf = ver({ ...emptyIf, nodes: emptyIf.nodes.map((x) => (x.id === "i" ? { ...x, onError: "skip" } : x)) });
    w.graphs.push({ id: "wf_emptylive", name: "Old live empty check", on: true, live: skipIf, draft: null, versions: [], cap: null, warn: null, notifyOnFail: true, createdAt: iso(t0), updatedAt: iso(t0) });
  });
  const pb = await route(PRO, "POST", { op: "live", id: "wf_emptydraft" });
  check("publish refuses it, in plain words", pb.status === 400 && /has no condition yet/.test(pb.j.error ?? ""), pb);
  await W.runEvents([ev("mem_pro", "known", "known:empty1", "c_north", { fields: { Person: "Alex Rivera", Function: "Sales" } })]);
  await settle();
  const er = (await runsOf("mem_pro", "wf_emptylive"))[0];
  const ifRow = er?.nodes.find((x) => x.node === "i");
  check("a run refuses at the step, set to skip or not: failed, with the reason", !!ifRow && ifRow.status === "failed" && /has no condition yet/.test(ifRow.note) && !/Skipped, as set/.test(ifRow.note), er?.nodes);
  check("…and nothing after it ran: no Tell me, no bell", !er?.nodes.some((x) => x.node === "b") && !(await bells("mem_pro", /It passed/)).length);
  await T.mutate((d) => {
    const w = d.workflows!.mem_pro as { graphs?: { id: string }[] };
    w.graphs = (w.graphs ?? []).filter((g) => !["wf_emptydraft", "wf_emptylive"].includes(g.id));
  });
  check("the editor says why on the step, the moment it applies, and marks the step on the canvas", /conditionProblem\(cur\) && \([\s\S]{0,80}className="wf3-warn" role="alert"/.test(canvas) && /It can&apos;t be saved or go live until then\./.test(canvas) && /conditionProblem\(n\) && <span className="wf-pill warn">Needs a condition<\/span>/.test(canvas));

  /* ---------- 2. conditions in full ---------- */
  console.log("\n2. Field, operator, value, All or Any, Switch");
  const fnField = CO.COND_FIELDS.find((f) => f.name === "Function");
  check("Function lists every function on Merlin, not a sample", JSON.stringify(fnField?.choices?.map((c) => c.value)) === JSON.stringify(FUNCTIONS) && FUNCTIONS.length >= 10);
  check("Pipeline stage lists every stage in words", CO.fieldOf("Pipeline stage").choices?.map((c) => c.label).join(",") === "Target,Sent,Replied,Meeting,Proposal,Won,Lost,Not now,Went quiet");
  check("the operators fit the field: numbers compare, yes or no is a choice, text contains", CO.opsFor("number").includes("over") && !CO.opsFor("number").includes("contains") && CO.opsFor("yesno").join() === "is" && CO.opsFor("text").includes("contains") && !CO.opsFor("choice").includes("over"));
  check("a field Merlin doesn't list is still taken (Another field)", CO.fieldOf("Budget").kind === "text" && /Another field/.test(condUi) && CO.OTHER_FIELD === "Another field");
  check("conditions read aloud", CO.condsWords([{ field: "Function", op: "is", value: "Sales" }, { field: "Ways in", op: "over", value: "2" }], "all") === "Function is Sales and Ways in is more than 2" && CO.condWords({ field: "Pipeline stage", op: "is", value: "notnow" }) === "Pipeline stage is Not now");
  check("the limits are said at the moment: Pick up to 6", CO.MAX_WORDS.conditions === "Pick up to 6 conditions." && /MAX_WORDS\.conditions/.test(condUi) && /MAX_WORDS\.cases/.test(condUi) && /disabled=\{full\}/.test(condUi));
  check("a moved field keeps what fits and resets what doesn't", CO.withField({ field: "Function", op: "is", value: "Sales" }, "In my Crystal Ball").value === "yes" && CO.withField({ field: "Ways in", op: "over", value: "2" }, "Function").op === "is");
  const both = { conditions: [{ field: "Function", op: "is", value: "Sales" }, { field: "In my Crystal Ball", op: "is", value: "yes" }], match: "all" };
  check("All: every condition must hold (yes or no fields read yes and no)", G.matchAll(both, { Function: "Sales", "In my Crystal Ball": true }) && !G.matchAll(both, { Function: "Sales", "In my Crystal Ball": false }) && !G.matchAll(both, { Function: "Marketing", "In my Crystal Ball": true }));
  check("Any: one is enough", G.matchAll({ ...both, match: "any" }, { Function: "Marketing", "In my Crystal Ball": true }) && !G.matchAll({ ...both, match: "any" }, { Function: "Marketing", "In my Crystal Ball": false }));
  check("is not, contains, more than, less than, empty", G.matchAll({ conditions: [{ field: "Title", op: "contains", value: "sales" }, { field: "Ways in", op: "over", value: "1" }, { field: "Function", op: "isNot", value: "Finance" }, { field: "Decision", op: "hasNot", value: "" }] }, { Title: "VP of Sales", "Ways in": 3, Function: "Sales" }));
  // A Switch with three paths and Other, end to end through a test run.
  const sw3 = {
    nodes: [
      node("t", "trig.known", "Someone I know changes jobs", { scope: { kind: "contacts" } }, 0),
      node("s", "logic.switch", "By function", { field: "Function", cases: [{ value: "Sales" }, { value: "Marketing" }, { value: "Finance" }] }, 140),
      node("a", "notify.bell", "Sales path", { text: "Sales" }, 280),
      node("b", "notify.bell", "Marketing path", { text: "Marketing" }, 280),
      node("o", "notify.bell", "Other path", { text: "Other" }, 280),
    ],
    edges: [edge("t", "main", "s"), edge("s", "case:1", "a"), edge("s", "case:2", "b"), edge("s", "other", "o")],
  };
  check("a Switch has a path per case and Other", JSON.stringify(G.outsOf(ver(sw3).nodes[1])) === JSON.stringify(["case:1", "case:2", "case:3", "other"]) && G.checkGraph(ver(sw3), plan(true) as never, prices, sw, []).ok);
  const sws = await route(PRO, "POST", { op: "save", name: "Switch by function", mode: "advanced", version: sw3 });
  check("it saves", sws.status === 200, sws);
  const swId = String(sws.j.id);
  const pathOf = async (fn: string) => ((await route(PRO, "POST", { op: "test", id: swId, sample: { fields: { Function: fn } } })).j.run?.nodes ?? []).find((x: { node: string }) => x.node === "s")?.out;
  check("Marketing takes its own path; Operations takes Other", (await pathOf("Marketing")) === "case:2" && (await pathOf("Operations")) === "other" && (await pathOf("sales")) === "case:1");
  check("the canvas has the condition and Switch editors, and a step on each path", /<ConditionEditor/.test(canvas) && /<SwitchEditor/.test(canvas) && /Add a step on this path/.test(canvas) && /removeCase/.test(canvas) && /All of these/.test(condUi) && /Any of these/.test(condUi) && /Anything that matches no path takes Other\./.test(condUi));
  check("removing a Switch path moves the later paths up one, so no line points at the wrong case", /Number\(m\[1\]\) > i \+ 1 \? \{ \.\.\.e, out: `case:\$\{Number\(m\[1\]\) - 1\}` \}/.test(canvas));

  /* ---------- 3. test runs the screen ---------- */
  console.log("\n3. Test workflow runs what is on the screen");
  const ifSales = { nodes: [node("t", "trig.known", "Someone I know changes jobs", { scope: { kind: "contacts" } }, 0), node("i", "logic.if", "Sales only", { conditions: [{ field: "Function", op: "is", value: "Sales" }], match: "all" }, 140), node("b", "notify.bell", "Tell me", {}, 280)], edges: [edge("t", "main", "i"), edge("i", "yes", "b")] };
  const ts = await route(PRO, "POST", { op: "save", name: "Sales moves", mode: "advanced", version: ifSales });
  const tsId = String(ts.j.id);
  const sample = { fields: { Function: "Sales" } };
  const td = await route(PRO, "POST", { op: "test", id: tsId, sample });
  check("a draft: Testing your draft, not live yet", td.j.label === "Testing your draft, not live yet" && td.j.which === "draft" && td.j.run.nodes.find((x: { node: string }) => x.node === "i")?.out === "yes", td.j);
  const onScreen = { ...ifSales, nodes: ifSales.nodes.map((x) => (x.id === "i" ? { ...x, settings: { conditions: [{ field: "Function", op: "is", value: "Marketing" }], match: "all" } } : x)) };
  const tu = await route(PRO, "POST", { op: "test", id: tsId, sample, version: onScreen });
  check("unsaved changes on the screen: they are what runs, labeled Testing your unsaved changes", tu.j.label === "Testing your unsaved changes" && tu.j.run.nodes.find((x: { node: string }) => x.node === "i")?.out === "no" && /^Testing your unsaved changes\. Nothing was spent or sent\.$/.test(tu.j.message), tu.j);
  check("…and nothing was saved by the test", JSON.stringify((await graphs("mem_pro")).find((g) => g.id === tsId)?.draft?.nodes.find((x) => x.id === "i")?.settings) === JSON.stringify({ conditions: [{ field: "Function", op: "is", value: "Sales" }], match: "all" }));
  const tsame = await route(PRO, "POST", { op: "test", id: tsId, sample, version: ifSales });
  check("the screen the same as the draft: it says draft, not unsaved", tsame.j.label === "Testing your draft, not live yet", tsame.j);
  const tbad = await route(PRO, "POST", { op: "test", id: tsId, sample, version: emptyIf });
  check("an unsaved If with no condition: the test refuses at the step, in plain words", tbad.status === 200 && tbad.j.run.nodes.find((x: { node: string }) => x.node === "i")?.status === "failed" && /has no condition yet/.test(tbad.j.run.nodes.find((x: { node: string }) => x.node === "i")?.note), tbad.j.run?.nodes);
  await route(PRO, "POST", { op: "live", id: tsId });
  check("live: Testing the live version", (await route(PRO, "POST", { op: "test", id: tsId, sample })).j.label === "Testing the live version");
  await route(PRO, "POST", { op: "save", id: tsId, mode: "advanced", version: onScreen });
  check("changes saved, not published: Testing your changes, not published yet", (await route(PRO, "POST", { op: "test", id: tsId, sample })).j.label === "Testing your changes, not published yet");
  check("the page sends the canvas's version when it has unsaved changes, and the test sheet says which ran", /mode === "advanced" && screen\?\.dirty \? \{ version: \{ nodes: screen\.nodes, edges: screen\.edges \} \}/.test(page) && /onScreen=\{setScreen\}/.test(page) && /className="wf3-testwhich" role="status"/.test(page) && /onScreen\?\.\(\{ nodes, edges, dirty \}\)/.test(canvas));

  /* ---------- 4. Free: one live workflow that starts free ---------- */
  console.log("\n4. Free: on in a tap, see it work, the limit said at the moment");
  const lf = await route(FREE, "GET");
  check("Free's list: 1 live workflow", lf.status === 200 && lf.j.liveLimit === 1 && lf.j.plan.paid === false, { liveLimit: lf.j.liveLimit, plan: lf.j.plan });
  const freeGates = (await import("../lib/workflows/run")).planFor(await st(), "mem_free", Date.now());
  for (const s0 of ST.STARTERS) {
    const c = G.checkGraph(ver(s0.version()), freeGates as never, prices, sw, []);
    check(`${s0.t}: every step works on Free, and spends nothing`, s0.plan === "free" && c.ok && c.ceiling === 0, c.problems);
  }
  check("the two to start with are featured", ST.STARTERS.filter((x) => x.featured).map((x) => x.t).join("|") === "Tell me when someone I know changes jobs|My five best opportunities every Monday");
  const known = ST.starterByKey("known-tell")!;
  const k1 = await route(FREE, "POST", { op: "start", name: known.t, mode: "advanced", cap: null, warn: null, version: known.version() });
  const kId = String(k1.j.id);
  const kg = (await graphs("mem_free")).find((g) => g.id === kId);
  check("Turn it on: one tap makes it, publishes it and turns it on", k1.status === 200 && !!kg?.on && !!kg?.live && !kg?.draft && /is on\. Merlin watches for it now\.$/.test(k1.j.message), k1.j);
  const kt = await route(FREE, "POST", { op: "test", id: kId, sample: { line: known.sample, fields: known.fields } });
  const told = kt.j.run?.nodes.find((x: { type: string }) => x.type === "notify.tell");
  check("see it work: the sample says what Merlin would tell you, naming the made-up person", kt.status === 200 && /^A sample: Alex Rivera, someone you know, is a new Sales leader at Example Co$/.test(String(told?.output?.Line ?? "")) && told?.status === "done", kt.j.run?.nodes);
  await W.runEvents([ev("mem_free", "known", "known:free1", "c_north", { line: "Someone you know is a new Sales leader at Northwind Clinics", fields: { Person: "Alex Rivera" } })]);
  await settle();
  check("a real move: Merlin tells them in the bell", (await bells("mem_free", /Someone you know is a new Sales leader at Northwind Clinics/)).length === 1, (await st()).inbox?.mem_free);
  const best = ST.starterByKey("best-monday")!;
  const b1 = await route(FREE, "POST", { op: "start", name: best.t, mode: "advanced", cap: null, warn: null, version: best.version() });
  check("a second on Free: refused at that moment, saying the limit and the way through", b1.status === 409 && b1.j.code === "live_limit" && b1.j.error === `Free includes 1 live workflow. ${known.t} is on now. Turn it off to use this one, or see Pro for up to 10 live workflows.` && b1.j.other?.id === kId, b1.j);
  check("…and nothing changed: no second workflow made", (await graphs("mem_free")).length === 1);
  const b2 = await route(FREE, "POST", { op: "start", name: best.t, mode: "advanced", cap: null, warn: null, version: best.version(), swap: kId });
  const fg = await graphs("mem_free");
  check("Turn off the other and turn this on: one tap swaps them", b2.status === 200 && fg.find((g) => g.id === kId)?.on === false && fg.find((g) => g.id === b2.j.id)?.on === true, fg.map((g) => [g.name, g.on]));
  const back = await route(FREE, "POST", { op: "on", id: kId, on: true });
  check("the switch on Your workflows says the same limit (409, live_limit)", back.status === 409 && back.j.code === "live_limit" && /^Free includes 1 live workflow\./.test(back.j.error), back.j);
  // Mondays at 13:00 UTC: the next one after now, five minutes in.
  const d0 = new Date(t0);
  const daysTo = (1 - d0.getUTCDay() + 7) % 7 || 7;
  const monday = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate() + daysTo, 13, 5);
  await GR.graphTick(monday);
  await settle();
  const br = (await runsOf("mem_free", String(b2.j.id)))[0];
  const bestRow = br?.nodes.find((x) => x.type === "find.best");
  check("Monday: My five best opportunities runs, then tells them", !!bestRow && bestRow.status === "done" && br.nodes.some((x) => x.type === "notify.me" && x.status === "done") && (await bells("mem_free", /^Your five best opportunities this week: /)).length === 1, { nodes: br?.nodes, inbox: (await st()).inbox?.mem_free });
  check("…and only on Monday: a Tuesday tick runs nothing new", (await GR.graphTick(monday + DAY), await settle(), (await runsOf("mem_free", String(b2.j.id))).length) === 1);
  // Two on and live by any route (an old save, a plan that lapsed): only the first runs.
  await T.mutate((d) => {
    for (const g of (d.workflows!.mem_free as { graphs: { on: boolean }[] }).graphs) g.on = true;
  });
  const allowed = GR.liveAllowed(await st(), "mem_free", Date.now());
  check("the runner keeps to 1 live workflow on Free whatever is stored", allowed.size === 1);
  await T.mutate((d) => {
    for (const g of (d.workflows!.mem_free as { graphs: { id: string; on: boolean }[] }).graphs) g.on = g.id === kId;
  });
  check("the page: Start free, Turn it on, the sample, and the limit sheet with See Pro and Not now", /Start free/.test(page) && /"Turn it on"/.test(page) && /op: "start"/.test(page) && /function LiveLimitSheet/.test(page) && /Turn off \{limit\.other\.name\} and turn this on/.test(page) && /openPlans\("billing"\)\)\}>\s*See Pro: up to 10 live workflows/.test(page) && /Not now/.test(page) && /function SawItWork/.test(page));
  check("every turn-on on the page goes through the limit sheet: Your workflows, Make live, settings", (page.match(/onOff\.turn\(/g) ?? []).length >= 2 && /turn=\{onOff\.turn\}/.test(page) && (page.match(/\{onOff\.sheet\}/g) ?? []).length === 2);

  /* ---------- 5. Reconnect: to the person, no follow-up ---------- */
  console.log("\n5. Reconnect at the right time");
  check("the template: no pipeline update, no reply watch, no automatic follow-up, no warm path", /k: "reconnect"[^\n]*follow: \{ pipe: false, reply: false, replyDays: 4, followup: false \}/.test(page) && /k: "reconnect"[^\n]*way: false/.test(page));
  const reCfg = { ...SM.SIMPLE_DEFAULT, trigger: "known" as const, scope: { kind: "contacts" as const }, research: false, dm: false, way: false, follow: { pipe: false, reply: false, replyDays: 4, followup: false } };
  const reVer = SM.compileSimple(reCfg);
  check("compiled, it ends at your tap: nothing after Approve, then send", !reVer.nodes.some((x) => (["logic.waitreply", "act.move", "act.pipe", "act.followup"].includes(x.type) || (["find.dm", "find.way", "find.open"].includes(x.type) && x.on))) && reVer.nodes.filter((x) => x.type === "act.send").length === 1 && !reVer.edges.some((e) => e.from === reVer.nodes.find((x) => x.type === "act.send")!.id), reVer.nodes.map((x) => x.type));
  const rs = await route(PRO, "POST", { op: "save", name: "Reconnect at the right time", mode: "simple", cap: 60, version: reVer });
  const rId = String(rs.j.id);
  await route(PRO, "POST", { op: "live", id: rId });
  await route(PRO, "POST", { op: "on", id: rId, on: true });
  const sends0 = calls.length;
  await W.runEvents([ev("mem_pro", "known", "known:re1", "c_north", { line: "Someone you know is a new Sales leader at Northwind Clinics", fields: { Person: "Alex Rivera" } })]);
  await settle();
  const rr = (await runsOf("mem_pro", rId))[0];
  const sendRow = rr?.nodes.find((x) => x.type === "act.send");
  const draftRow = rr?.nodes.find((x) => x.output && typeof x.output["Draft body"] === "string");
  check("nothing was sent: the note waits as a draft for the member", !!sendRow && sendRow.out !== "sent" && /nothing was sent/.test(sendRow.note) && !calls.slice(sends0).some((c) => /gmail/.test(c.url)), sendRow);
  check("the note is to the person who changed jobs, never to who decides there", !!sendRow && sendRow.output?.To !== "dana@northwind.example" && !JSON.stringify(rr).includes("dana@northwind.example") && !JSON.stringify(rr).includes("Dana Whit") && sendRow.output?.["To name"] === "Alex Rivera", sendRow?.output);
  check("the draft reconnects with them: it says they started there", !!draftRow && /started at Northwind Clinics/.test(String(draftRow.output!["Draft body"])), draftRow?.output);
  const outbox = ((await st()) as unknown as { outbox?: Record<string, { items: { to: string; status: string }[] }> }).outbox?.mem_pro?.items ?? [];
  check("its outbox note isn't addressed to anyone else", outbox.every((i) => i.to !== "dana@northwind.example"), outbox);

  /* ---------- 6. template states ---------- */
  console.log("\n6. Coming soon, and the call templates hidden while call triggers are off");
  const prod = { proposalsSoon: true, ultra: false };
  const ready = { proposalsSoon: false, ultra: true };
  check("production defaults: the quiet proposal template says Coming soon, not a lock", P.templateGate(SM.SIMPLE_OPENED, plan(true), sw, prod).kind === "soon" && P.templateGate(SM.SIMPLE_OPENED, plan(false), sw, prod).label === "Coming soon");
  check("…Ultra on sale but proposals still soon: Coming soon too", P.templateGate(SM.SIMPLE_OPENED, plan(true), sw, { proposalsSoon: true, ultra: true }).kind === "soon");
  check("both out: the plan says it as before (Ultra, or Use template)", P.templateGate(SM.SIMPLE_OPENED, { paid: true, proposals: false }, sw, ready).kind === "close" && P.templateGate(SM.SIMPLE_OPENED, { paid: true, proposals: true }, sw, ready).kind === "ok");
  check("a Coming soon template is a plain disabled button with its reason, never a dead end", /gate\.kind === "off" \|\| gate\.kind === "soon"\)[\s\S]{0,160}disabled title=\{gate\.why\}/.test(page) && /\{gateOf\(t\)\.kind === "soon" && <span className="wf3-soon">Coming soon<\/span>\}/.test(page) && P.COMING_SOON.why === "Proposals and the deal desk are coming soon. This one opens when they do.");
  const deskSoon = DESK_PRESETS.filter((p) => !P.hiddenWhileCallsOff("", p.needs, false));
  check("five Ultra and proposal templates show Coming soon: the quiet proposal and four Deal desk", 1 + deskSoon.length === 5 && /if \(!list\.switches\?\.desk \|\| !ultraReady\(launch\)\) return COMING_SOON;/.test(page) && !/const desk = list\.switches\?\.desk \?/.test(page));
  check("the two call templates are hidden while call triggers are off, shown when on", P.hiddenWhileCallsOff("call", null, false) && P.hiddenWhileCallsOff("", "calls", false) && !P.hiddenWhileCallsOff("call", null, true) && DESK_PRESETS.filter((p) => P.hiddenWhileCallsOff("", p.needs, false)).length === 1 && /!hiddenWhileCallsOff\(t\.cfg\.trigger, null, calls\)/.test(page));
  // The list says whether Ultra is on sale, from the switch: Coming soon follows the real flags.
  flags(false);
  const lOff = await route(PRO, "GET");
  flags(true);
  const lOn = await route(PRO, "GET");
  if (FLAGS0.ultra === undefined) delete process.env.RN_ULTRA;
  else process.env.RN_ULTRA = FLAGS0.ultra;
  if (FLAGS0.proposals === undefined) delete process.env.RN_PROPOSALS;
  else process.env.RN_PROPOSALS = FLAGS0.proposals;
  check("RN_ULTRA and RN_PROPOSALS off: the list says Ultra isn't on sale and proposals are soon", lOff.j.ultra === false && lOff.j.plan.soon?.proposals === true, { ultra: lOff.j.ultra, soon: lOff.j.plan.soon });
  check("both on: Ultra on sale and proposals out", lOn.j.ultra === true && !lOn.j.plan.soon?.proposals, { ultra: lOn.j.ultra, soon: lOn.j.plan.soon });
  check("…and the page reads them for Coming soon", /const launch = \{ proposalsSoon: !!list\.plan\.soon\?\.proposals, ultra: !!list\.ultra \};/.test(page));

  /* ---------- 7. new outcome templates ---------- */
  console.log("\n7. Outcome templates on today's triggers and steps");
  check("When a target company posts a role, a warm path opens, and the 7-day follow-up reminder are there, each Free", ["role-target", "warm-target", "sent-remind"].every((k) => ST.starterByKey(k)?.plan === "free"));
  const warm = ST.starterByKey("warm-target")!;
  const wsv = await route(PRO, "POST", { op: "save", name: warm.t, mode: "advanced", version: warm.version() });
  const wId = String(wsv.j.id);
  const wIn = await route(PRO, "POST", { op: "test", id: wId, sample: { line: warm.sample, fields: warm.fields } });
  const wOut = await route(PRO, "POST", { op: "test", id: wId, sample: { line: warm.sample, fields: { ...warm.fields, "In my Crystal Ball": false } } });
  check("a warm path at a company I want: it finds my way in and tells me", wIn.j.run.nodes.find((x: { node: string }) => x.node === "f_target")?.out === "fits" && wIn.j.run.nodes.some((x: { type: string }) => x.type === "find.way") && wIn.j.run.nodes.some((x: { type: string }) => x.type === "notify.tell"), wIn.j.run.nodes);
  check("…at a company I don't want: it stops at the filter", wOut.j.run.nodes.find((x: { node: string }) => x.node === "f_target")?.out === "no" && !wOut.j.run.nodes.some((x: { type: string }) => x.type === "notify.tell"), wOut.j.run.nodes);
  const remind = ST.starterByKey("sent-remind")!;
  const rmv = await route(FREE, "POST", { op: "start", name: remind.t, mode: "advanced", cap: null, warn: null, version: remind.version(), swap: kId });
  check("Remind me 7 days after I mark a note sent: on, on Free (swapped in)", rmv.status === 200, rmv.j);
  const rem0 = ((await st()).workflows?.mem_free?.reminders ?? []).length;
  const { performPipeline } = await import("../lib/pipelineActions");
  await performPipeline(FREE, { type: "pipeline.sent", companyId: pub("c_ember"), from: "record", channel: "email", to: { name: "Rowan Vale", role: "CEO" }, mark: true } as never);
  await settle();
  const rems = (await st()).workflows?.mem_free?.reminders ?? [];
  const due = rems.slice(rem0).find((r) => r.wf === rmv.j.id);
  check("marking a note sent sets a reminder for 7 days later, in the bell", !!due && Math.abs(Date.parse(due.due) - (Date.now() + 7 * DAY)) < HOUR && /^Follow up: You sent a note to Ember Analytics$/.test(due.line), rems);
  const role = ST.starterByKey("role-target")!;
  check("When a target company posts a role: a role in my Crystal Ball, then Tell me", role.version().nodes[0].type === "trig.role" && (role.version().nodes[0].settings.scope as { kind: string }).kind === "radar" && role.version().nodes[1].type === "notify.tell");
  check("I mark a note sent is a trigger in the catalog, and My best opportunities a step", G.info("trig.marked" as never).trigger === "marked" && G.info("find.best" as never).name === "My best opportunities");

  /* ---------- copy ---------- */
  console.log("\nCopy");
  const files = ["lib/workflows/starters.ts", "lib/workflows/conditions.ts", "app/post/ui3/work/workflows/Conditions.tsx", "app/post/ui3/work/workflows/Canvas.tsx", "app/post/ui3/work/workflows/WorkflowsPage.tsx", "app/post/ui3/work/workflows/plan.ts"];
  const all = files.map(src).join("\n");
  check("no em or en dashes in the new words", !/[–—]/.test(all));
  check("no AI words", !/\b(AI|A\.I\.|artificial intelligence|LLM|GPT|machine learning)\b/.test(all.replace(/ai\.(write|agent|decide|extract)/g, "")));
  const words = [...ST.STARTERS.flatMap((x) => [x.t, x.say, ...x.shows, x.sample ?? ""]), ...CO.COND_FIELDS.map((f) => f.hint), P.COMING_SOON.why, ...Object.values((await import("../lib/workflows/v2")).TEST_WHICH)].join("\n");
  check("Merlin never says we", !/\b(we|we're|we'll|our|us)\b/i.test(words), words.match(/\b(we|we're|we'll|our|us)\b/gi));
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
