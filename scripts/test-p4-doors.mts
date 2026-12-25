/**
 * Every door into the rebuilt Proposals (RN_PROPOSALS3), and out to a signed contract.
 *
 *   npx tsx scripts/test-p4-doors.mts                                      the two doors on the server, in process
 *   npm run build && P4_DOORS_PORT=7421 npx tsx scripts/test-p4-doors.mts  and then the app, in Chromium at 390 and 1280
 *   P4_DOORS_SHOTS=<dir>                                                    pictures (made-up data)
 *
 *  1. A call that ended drafts a version 3 proposal: the call kept on it, once per call, by rules until the member agrees.
 *  2. A workflow's "Start a proposal" makes a version 3 page, and opens the one there already.
 *  3. Version 3 off: both doors make what they made before.
 *  4. In the app: a company, a deal and the Evidence Bank open the new builder on that company, deal or case; Granola's
 *     calls show, a build that fails offers Write it myself, and the picked call's id and people go with the start; an accepted proposal is countersigned there.
 *  5. Version 3 off: the same door opens the earlier start.
 *
 * Every company, person, call and token is made up. The AI, email and Granola are fakes; nothing leaves the machine.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import Module, { createRequire, register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.P4_DOORS_PORT ?? 0);
const SHOTS = process.env.P4_DOORS_SHOTS ?? "";
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

/* ---------- the made-up world ---------- */
const JOR = "tok-jor-p3";
const SAM = "tok-sam-p3";
const dir = mkdtempSync(path.join(tmpdir(), "rn-p4-doors-"));
const world = path.join(dir, "world");
mkdirSync(world);
const co = (id: string, name: string, website: string) => ({ id, fields: { name, website, industry: "Software", employees: "201–500", revenue: "$20M–$50M", hq: "Austin, TX" } });
writeFileSync(
  path.join(world, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(-60 * DAY),
    members: [
      { id: "mem_jor", name: "Jordan Reyes", email: "jor.p3@example.com", title: "Fractional CRO", token: JOR },
      { id: "mem_sam", name: "Sam Okafor", email: "sam.p3@example.com", title: "Fractional CFO", token: SAM },
    ],
    companies: [co("c_al", "Alderbrook Labs", "alderbrook.example"), co("c_bi", "Birchwell Software", "birchwell.example"), co("c_co", "Coppervale Health", "coppervale.example"), co("c_du", "Dunmere Freight", "dunmere.example"), co("c_ha", "Harborline Data", "harborline.example")],
    engagements: [],
    contacts: [],
  }),
);
const bill = { tier: "close", proUntil: iso(400 * DAY) };
const deal = (id: string, companyId: string, stage: string, more: object = {}) => ({ id, companyId, stage, channel: "email", to: {}, source: "record", dates: { reach: iso(-20 * DAY), sent: iso(-15 * DAY), [stage]: iso(-2 * DAY) }, via: {}, due: null, follow: 0, lastOut: iso(-2 * DAY), seen: {}, notes: [], log: [], pitch: "Fractional CRO", updatedAt: iso(-2 * DAY), ...more });
writeFileSync(
  path.join(world, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(["c_al", "c_bi", "c_co", "c_du", "c_ha"].map((c) => [`${c}.identity`, ["mem_jor", "mem_sam"]])),
    seen: { mem_jor: iso(-DAY), mem_sam: iso(-DAY) },
    profiles: { mem_jor: { function: "Sales", title: "Fractional CRO", onboarded: true }, mem_sam: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_jor: bill, mem_sam: bill }, events: [], payments: [], ended: [] },
    // Jordan said yes to Merlin reading calls. Sam hasn't.
    aiDrafts: { mem_jor: iso(-5 * DAY) },
    pipeline: { mem_jor: { entries: [deal("pl_du", "c_du", "meeting", { to: { name: "Marcus Bell", role: "CEO" } }), deal("pl_ha", "c_ha", "won")], intros: [] } },
    evidence: {
      mem_jor: [
        { id: "ev_forecast001", status: "ready", clientNamed: false, clientLabel: "A software company, $20M to $50M", title: "Forecast the board could trust", role: "Fractional CRO", fn: "Sales", start: "2025-01", end: "2025-09", hours: "20", size: "201–500", revenue: "$20M–$50M", motion: "Sales-led", industry: "Software", soldTo: "Finance teams", problems: ["Forecast accuracy"], workType: [], outcomes: [{ k: "Forecast miss", before: "31%", after: "8%" }], workedWith: [], answers: { problem: "The forecast missed every quarter.", did: "I rebuilt the pipeline review.", numbers: "31% to 8%" }, textBy: "member", showOnCard: false, usedIn: [], text: "The forecast missed every quarter. I rebuilt the pipeline review and the forecast call. Forecast miss went from 31% to 8%.", createdAt: iso(-40 * DAY), updatedAt: iso(-40 * DAY) },
      ],
    },
  }),
);
const AI = "http://127.0.0.1:7063/fake-anthropic";
const env = (data: string, base = "https://post.example.com"): Record<string, string> => ({
  RN_DATA_DIR: data, RN_INTEL_SEED: path.join(data, "intel-seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ID_SECRET: "test-id-secret-p4-doors", RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: base,
  RN_LOGO_LOOKUP: "off", RN_BRAND_LOOKUP: "off", RN_SCAN_TEST: "1", RN_FREE_COMPANY: "off", RN_DIGEST: "0", RN_SCHEDULER: "0", RN_BILLING: "1", RN_ULTRA: "on", RN_PROPOSALS: "on", RN_UI2: "on", RN_UI3: "on", RN_CONTRACTS2: "1", RN_CONTRACTS_OPEN: "1", RN_WORKFLOWS: "1",
  STRIPE_SECRET_KEY: "sk_test_p4", STRIPE_WEBHOOK_SECRET: "whsec_test_p4", STRIPE_PRICE_MONTH: "price_month_p4", STRIPE_PRICE_YEAR: "price_year_p4",
});
Object.assign(process.env, env(world), { RESEND_API_KEY: "test-key-p4", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email", RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "sk-ant-test-fake", RN_AI_MODEL: "model-from-the-env", RN_AI_TEST_BASE_URL: AI });
for (const k of ["RN_SCAN", "RN_SOON", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_EMAIL_REPLY_TO", "RN_SEAL_KEY", "RN_PROPOSALS3", "RN_PROPOSALS2", "RN_ADMIN_EMAILS", "RN_SEND"]) delete process.env[k];

const PEOPLE = [{ name: "Vera Tran", email: "vera@alderbrook.example" }];
const CALL = `Vera Tran: Thanks for making time, Jordan. I am the CEO and I sign anything like this, vera@alderbrook.example.
Vera Tran: We hired eight account executives this year and bookings did not move. Every quarter the forecast is a guess until week ten.
Jordan Reyes: My fee is twelve thousand dollars a month for six months, with thirty days notice either way.
Vera Tran: That works for us.
Jordan Reyes: I would be in two days a week, starting Monday, January 11. I'll send you a proposal by Friday.`;
let aiSigner: object | null = null;
const OUTLINE = (company: string) => ({
  title: company ? `Fractional CRO for ${company}` : "", role: "Fractional CRO", company, signer: aiSigner ?? { name: "Vera Tran", title: "CEO", email: "vera@alderbrook.example" }, start: "Monday, January 11", days_a_week: "two days a week", term_months: 6, notice_days: 30,
  sections: [{ kind: "cover", title: "Cover", line: "A forecast you can call." }, { kind: "heard", title: "What we heard", line: "Eight new reps, the same bookings." }, { kind: "plan", title: "30/60/90 plan", line: "Diagnose, rebuild, coach." }],
  money_rows: [{ label: "Monthly retainer", amount: 12000, cadence: "monthly", from_month: 1, to_month: 0, optional: false, default_on: false, credit: false, said_at: "" }], options: [], quotes: [],
});
const BUILD = { blocks: [
  { block_id: "cover", title: "Cover", body: "For Vera Tran. What we heard and the first 90 days.", heading: "A forecast you can call.", quotes: [] },
  { block_id: "heard", title: "What we heard", body: "Alderbrook hired eight account executives this year and bookings did not move.", heading: "Eight new reps, the same bookings.", quotes: [] },
  { block_id: "plan", title: "30/60/90 plan", body: "- Days 1 to 30: diagnose\n- Days 31 to 60: rebuild the review\n- Days 61 to 90: coach the managers", heading: "The first 90 days", quotes: [] },
] };
/** The earlier builder's draft, by Merlin. */
const DRAFT = {
  title: "A forecast for Alderbrook Labs",
  blocks: [{ block_id: "cover", title: "Cover", body: "A forecast you can call" }, { block_id: "what_we_heard", title: "What we heard", body: "- Bookings did not move." }, { block_id: "investment", title: "Investment", body: "$12,000 a month for two days a week." }],
  fields: { monthly_fee: "$12,000", step_down_fee: "", allocation: "two days a week", initial_months: "6", notice_days: "30", goal: "", call_date: "", next_step: "" }, signer: { name: "Vera Tran", title: "CEO" }, signer_on_call: "yes", notes: [], to_fix: [],
};
let aiCompany = "Alderbrook Labs";
let aiCalls = 0;
/** Done once while the next answer is being written: a tap in the middle of it. */
let whileWriting: (() => Promise<unknown>) | null = null;
const mails: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(AI)) {
    aiCalls++;
    const body = JSON.parse(String(init?.body ?? "{}"));
    const during = whileWriting;
    whileWriting = null;
    await during?.();
    const said = JSON.stringify(/^You write client proposals/.test(String(body.system)) ? DRAFT : /^You write the page/.test(String(body.system)) ? BUILD : OUTLINE(aiCompany));
    return new Response(JSON.stringify({ id: "msg_fake", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: said }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 100, output_tokens: 100 } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (url.startsWith("http://127.0.0.1:9/")) return mails.push(String(JSON.parse(String(init?.body ?? "{}")).text ?? "")), new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  return new Response("{}", { status: 404 });
}) as typeof fetch;

let acceptedId = "";
let outlineId = "";
let outline2 = "";
let pubOf: (id: string) => string = () => "";
async function inProcess() {
  const T = await import("../lib/table");
  const S = await import("../lib/proposals/store");
  const P3 = await import("../lib/proposals/p3/server");
  const CL = await import("../lib/proposals/p3/client");
  const CT = await import("../lib/calls/types");
  const C = await import("../lib/calls");
  const GR = await import("../lib/workflows/graphRun");
  const WT = await import("../lib/workflows/types");
  const O = "https://post.example.com";
  const pub = (pubOf = T.tableInternals.pubId);
  const mine = async (id: string) => ((await T.loadState()).proposals ?? []).filter((p) => p.memberId === id);
  const members = JSON.parse(JSON.stringify((await T.loadSeed()).members)) as import("../lib/table").Member[];
  /** A call that ended, through the call workflow's own steps. */
  const endedCall = async (who: "mem_jor" | "mem_sam", id: string, step: "proposal" | "sow" = "proposal", company: object = {}, transcript = CALL, people?: { name: string; email: string }[]) => {
    const rules = CT.readByRules(transcript);
    const run = { id: `run_${id}`, wf: "wf_1", at: iso(0), line: "Your call ended", href: "/", steps: [], estimate: 0, spent: 0 } as never as import("../lib/workflows/types").WfRun;
    const notes: { status: string; note: string }[] = [];
    await C.runCallFlow({
      m: members.find((m) => m.id === who)!, f: { id: "wf_1", name: "Calls", on: true, trigger: "call", scope: { kind: "calls" }, steps: [{ key: step }], call: { ...WT.CALL_DEFAULT, sales: false, agreed: [], template: "sprint-90" } } as never,
      call: { recorder: "granola", id, startedAt: iso(-DAY), endedAt: iso(-DAY + 1_800_000), minutes: 30, names: ["Vera Tran"], ...(people ? { people } : {}), company: { id: "c_al", pub: pub("c_al"), name: "Alderbrook Labs", label: "Alderbrook Labs", domain: "alderbrook.example", stage: null, ...company }, ruled: "sales", transcript, reading: async () => ({ kind: "sales", via: "rules", agreed: [step], summary: "", items: [], next: [], followup: null, deck: null, rules }) } as never,
      run, keys: [step], status: new Map(), put: (_k, status, note) => void notes.push({ status, note }), bells: [], origin: O, nowMs: Date.now(),
    });
    return { id: (run.built as Record<string, string> | undefined)?.[step], ...notes[0] };
  };
  const wfStart = async (who: string, company: string) => {
    const ver = { v: 1, at: iso(0), nodes: [{ id: "t", type: "trig.manual", name: "", on: true, settings: {}, x: 0, y: 0 }, { id: "p", type: "act.proposal", name: "", on: true, settings: {}, x: 0, y: 0 }], edges: [{ id: "e", from: "t", to: "p", out: "main" }] } as never as import("../lib/workflows/graph").GraphVersion;
    const r = await GR.startRun({ memberId: who, key: `k${Math.random()}`, trigger: "manual", at: iso(0), companyId: company, line: "News", href: "/" } as never, { id: "wf_g", name: "G", on: true, live: ver } as never, ver, { stored: false, origin: O, nowMs: Date.now() });
    const n = r?.nodes.find((x) => x.type === "act.proposal");
    return { id: r?.built?.proposal, status: n?.status, note: n?.note };
  };

  // This file starts more proposals than a month holds: Jordan has some from a pack. The count is checked in test-proposals.mts.
  const AU = await import("../lib/proposals/aiUsage");
  await T.tableInternals.mutate((d) => {
    AU.grantAiPackIn(d, "mem_jor", AU.PACK_MICROS, "qa-pack-p4-doors");
    Object.assign(d.aiUsage!.mem_jor, { propPack: 50, packMicros: 0, packs: [] });
  });

  console.log("\nVersion 3 off: the doors as they were");
  const off = await endedCall("mem_sam", "not_offcall0000001");
  const offP = (await mine("mem_sam")).find((p) => p.id === off.id);
  check("off: a call that ended drafts in the chosen template, as before", off.status === "done" && offP?.templateId === "sprint-90" && !offP.p3 && offP.fromCall?.id === "not_offcall0000001", [off, offP?.templateId]);
  const count = async (who: string, call: string) => (await mine(who)).filter((p) => p.fromCall?.id === call).length;
  const Q = await import("../lib/proposals/quick");
  const tapped = await Q.quickProposal(SAM, { call: { recorder: "granola", id: "not_offcall0000002" }, companyId: pub("c_al") }, O);
  const ticked = await endedCall("mem_sam", "not_offcall0000002");
  check("off: the member tapped the call first, then its workflow ran: one draft, the member's own", ticked.id === tapped.proposal.id && (await count("mem_sam", "not_offcall0000002")) === 1, [tapped.proposal.id, ticked]);
  const two = await Promise.all([endedCall("mem_sam", "not_offcall0000003"), endedCall("mem_sam", "not_offcall0000003")]);
  check("off: two workflows on one call at once: one draft", two[0].id === two[1].id && (await count("mem_sam", "not_offcall0000003")) === 1, two);
  const sowOff = await endedCall("mem_sam", "not_offcall0000004", "sow");
  const propOff = await endedCall("mem_sam", "not_offcall0000004");
  check("off: a statement of work never stands in for the call's proposal", !!sowOff.id && !!propOff.id && sowOff.id !== propOff.id && (await count("mem_sam", "not_offcall0000004")) === 2, [sowOff, propOff]);
  aiCompany = "Alderbrook Labs";
  const byAi = await endedCall("mem_jor", "not_offcall0000005");
  const byAi2 = await endedCall("mem_jor", "not_offcall0000005");
  check("off: with Merlin's reading on too, the same call has one draft, written by Merlin once", (await mine("mem_jor")).find((p) => p.id === byAi.id)?.title === DRAFT.title && !!byAi.id && byAi.id === byAi2.id && (await count("mem_jor", "not_offcall0000005")) === 1, [byAi, byAi2]);
  const offW = await wfStart("mem_sam", "c_bi");
  check("off: a workflow's Start a proposal makes the draft it made before", offW.status === "done" && !(await mine("mem_sam")).find((p) => p.id === offW.id)?.p3 && !!(await mine("mem_sam")).find((p) => p.id === offW.id)?.templateId, offW);

  // The member taps the call while Merlin is still writing it: only the save can see that one.
  let mid = "";
  whileWriting = async () => (mid = (await Q.quickProposal(JOR, { call: { recorder: "granola", id: "not_offcall0000006" }, companyId: pub("c_al") }, O)).proposal.id);
  const late = await endedCall("mem_jor", "not_offcall0000006");
  check("off: a tap while Merlin is writing: the save finds it, one draft", !!mid && late.id === mid && (await count("mem_jor", "not_offcall0000006")) === 1, [mid, late]);

  console.log("\nThe connector's draft from a Granola call");
  const MP = await import("../lib/mcp/proposals");
  let read = 0;
  MP.setGranolaTranscript(async () => (read++, { transcript: CALL, attendees: PEOPLE }));
  const viaTool = (note: string, more: object = {}) => MP.draftFromCall({ member: members.find((m) => m.id === "mem_sam")!, origin: O } as never, { granola_note_id: note, company_id: pub("c_du"), ...more });
  const m1 = await viaTool("not_toolcall000001");
  const m2 = await viaTool("not_toolcall000001");
  check("the call is kept, so the same call asked for again is the same draft, and the call isn't read twice", !!m1.proposal_id && m2.proposal_id === m1.proposal_id && m2.already_there === true && read === 1 && (await count("mem_sam", "not_toolcall000001")) === 1, [m1.proposal_id, m2.proposal_id, read]);
  const [m3, m4] = await Promise.all([viaTool("not_toolcall000002"), viaTool("not_toolcall000002")]);
  check("  asked for twice at once: one draft", m3.proposal_id === m4.proposal_id && (await count("mem_sam", "not_toolcall000002")) === 1);
  const tick = await endedCall("mem_sam", "not_toolcall000001");
  check("  and its workflow opens that draft too", tick.id === m1.proposal_id, tick);

  // The registered tools themselves, as the connector calls them (the made-up seed; no HTTP, no sign-in).
  const tools = new Map<string, (a: object) => Promise<any>>();
  const tool = (who: string, name: string, a: object): Promise<any> => {
    MP.registerProposalTools({ registerTool: (n: string, _o: unknown, f: (a: object) => Promise<any>) => tools.set(n, f) } as never, { member: members.find((m) => m.id === who)!, origin: O } as never, (async (_c: unknown, work: () => Promise<unknown>) => work().catch((e: Error) => ({ refused: e.message }))) as never);
    return tools.get(name)!(a);
  };
  const m5 = await tool("mem_sam", "draft_proposal_from_call", { granola_note_id: "not_toolcall000001", template: "sprint-90", company_id: pub("c_bi") });
  const kept = (await mine("mem_sam")).find((p) => p.id === m1.proposal_id)!;
  check("another template and company asked for on a call that has a draft: both are said not applied, each with how to change it", m5.proposal_id === m1.proposal_id && m5.not_applied?.length === 2 && /sprint-90.*create_or_update_proposal/.test(m5.not_applied[0]) && /company.*Dunmere Freight.*company_id/i.test(m5.not_applied[1]) && /Tell the member/.test(m5.next) && kept.companyId === "c_du", m5.not_applied);
  check("  asked for as it is, nothing is said to be missing", !m2.not_applied && /unchanged/.test(String(m2.next)), m2.not_applied);
  for (const said of ["dunmere.example", "https://www.dunmere.example/", "Dunmere Freight, Inc.", "dunmere freight"]) {
    const x = await tool("mem_sam", "draft_proposal_from_call", { granola_note_id: "not_toolcall000001", company_name: said });
    check(`  the same company said another way ("${said}") is the same company`, x.proposal_id === m1.proposal_id && !x.not_applied, x.not_applied);
  }
  const far = await tool("mem_sam", "draft_proposal_from_call", { granola_note_id: "not_toolcall000001", company_name: "birchwell.example" });
  check("  another one's website is another company, and said so", far.not_applied?.length === 1 && /birchwell\.example.*Dunmere Freight/.test(far.not_applied[0]), far.not_applied);
  const m6 = await tool("mem_sam", "create_or_update_proposal", { proposal_id: m1.proposal_id, title: "Changed by the tool" });
  check("  and a proposal of the earlier builder is still changed there", m6.saved === true && m6.title === "Changed by the tool", m6);
  // Withdrawn, then asked for again.
  await T.tableInternals.mutate((d) => {
    const p = d.proposals!.find((x) => x.id === m3.proposal_id)!;
    p.sends.push({ id: "s_withdrawn", version: p.version, signer: { name: "Vera Tran", email: "vera@alderbrook.example" }, doc: { title: p.title, blocks: [], from: { name: "Sam Okafor", title: "" } }, hash: "x", sentAt: iso(-DAY), expiresAt: null, voided: { at: iso(0), why: "member" }, events: [], views: 0 } as never);
  });
  const m7 = await viaTool("not_toolcall000002");
  check("a withdrawn draft opened again is not called unchanged", m7.proposal_id === m3.proposal_id && /withdrawn proposal is a draft again/.test(String(m7.next)) && !/unchanged/.test(String(m7.next)), m7.next);

  console.log("\nVersion 3 on for admins only");
  Object.assign(process.env, { RN_PROPOSALS3: "optin", RN_ADMIN_EMAILS: "jor.p3@example.com" });
  const p3Of = async (who: string, id?: string) => !!(await mine(who)).find((p) => p.id === id)?.p3;
  const [oj, os] = [await endedCall("mem_jor", "not_optin00000001"), await endedCall("mem_sam", "not_optin00000002")];
  check("a call: the admin's is version 3, the other member's is as before", (await p3Of("mem_jor", oj.id)) && !!os.id && !(await p3Of("mem_sam", os.id)), [oj, os]);
  const [wj, ws] = [await wfStart("mem_jor", "c_co"), await wfStart("mem_sam", "c_co")];
  check("a workflow's Start a proposal: the same", (await p3Of("mem_jor", wj.id)) && !!ws.id && !(await p3Of("mem_sam", ws.id)), [wj, ws]);
  delete process.env.RN_ADMIN_EMAILS;

  process.env.RN_PROPOSALS3 = "1";
  console.log("\nA call that ended, with version 3 on");
  const a = await endedCall("mem_jor", "not_doorcall000001");
  const pa = (await mine("mem_jor")).find((p) => p.id === a.id);
  check("the call's proposal is a version 3 outline for that company, written from the call", a.status === "done" && pa?.p3?.stage === "outline" && pa.p3.by === "merlin" && pa.companyId === "c_al" && pa.p3.money.rows.some((r) => r.amount === 12000), [a, pa?.templateId, !!pa?.p3]);
  check("  the call it came from is kept on it, and nothing was sent", pa?.fromCall?.recorder === "granola" && pa.fromCall.id === "not_doorcall000001" && !pa.sends.length, pa?.fromCall);
  outlineId = a.id ?? "";
  const pair = await Promise.all([endedCall("mem_jor", "not_doorcall000009"), endedCall("mem_jor", "not_doorcall000009")]);
  check("two workflows on one call at once: one draft", !!pair[0].id && pair[0].id === pair[1].id && (await count("mem_jor", "not_doorcall000009")) === 1, pair);
  const n1 = (await mine("mem_jor")).length;
  const ai1 = aiCalls;
  const again = await endedCall("mem_jor", "not_doorcall000001");
  check("the same call again opens that draft: no second one, and the call isn't read again", again.id === a.id && !!a.id && (await mine("mem_jor")).length === n1 && aiCalls === ai1 && /there already/.test(again.note ?? ""), again);
  const other = await endedCall("mem_jor", "not_doorcall000002");
  outline2 = other.id ?? "";
  check("another call with the same company is its own proposal", !!other.id && other.id !== a.id && (await mine("mem_jor")).length === n1 + 1);
  const s1 = await endedCall("mem_sam", "not_doorcall000003");
  const ps = (await mine("mem_sam")).find((p) => p.id === s1.id);
  check("a member who hasn't said yes to Merlin reading calls: a manual outline that says why, and nothing read", s1.status === "done" && ps?.p3?.by === "manual" && /haven't said yes/.test(ps.p3.manualWhy ?? "") && aiCalls === ai1 + 1, [s1, ps?.p3?.manualWhy]);
  const unknown = { id: null, pub: null, name: null, label: "juniperfield.example", domain: "juniperfield.example" };
  aiCompany = "Juniper Field";
  const u = await endedCall("mem_jor", "not_doorcall000004", "proposal", unknown);
  check("a company Merlin doesn't have: the name comes from the call", (await mine("mem_jor")).find((p) => p.id === u.id)?.companyName === "Juniper Field" && !!(await mine("mem_jor")).find((p) => p.id === u.id)?.p3, u);
  aiCompany = "";
  const u2 = await endedCall("mem_jor", "not_doorcall000005", "proposal", unknown);
  check("  and when the call doesn't say it, their own domain stands in: the draft is never lost", /juniperfield\.example/i.test((await mine("mem_jor")).find((p) => p.id === u2.id)?.companyName ?? ""), [u2, (await mine("mem_jor")).at(-1)?.companyName]);
  aiCompany = "Alderbrook Labs";
  const u3 = await endedCall("mem_jor", "not_doorcall000006", "proposal", { ...unknown, domain: null });
  check("  with no company known at all, the draft is still made, the earlier way", u3.status === "done" && !!u3.id, u3);
  const sow = await endedCall("mem_jor", "not_doorcall000001", "sow");
  check("a statement of work keeps its own template (version 3 has none), beside the proposal", sow.status === "done" && sow.id !== a.id && !(await mine("mem_jor")).find((p) => p.id === sow.id)?.p3, sow);

  console.log("\nA workflow's Start a proposal, with version 3 on");
  const w = await wfStart("mem_jor", "c_bi");
  const pw = (await mine("mem_jor")).find((p) => p.id === w.id);
  check("it makes a version 3 page for the company, nothing made up on it", w.status === "done" && pw?.p3?.stage === "page" && pw.companyId === "c_bi" && !pw.p3.money.rows.length && !pw.sends.length, w);
  const w2 = await wfStart("mem_jor", "c_bi");
  check("a second run opens the same draft and says so", !!w.id && w2.id === w.id && /there already/.test(w2.note ?? ""), w2);
  await P3.archive3(JOR, w.id!, true, O).catch(() => null);
  const w3 = await wfStart("mem_jor", "c_bi");
  check("one the member archived is never brought back: a new page", !!w3.id && w3.id !== w.id);
  const theirs = await wfStart("mem_sam", "c_bi");
  check("another member's draft for the same company is never opened: each their own", !!theirs.id && theirs.id !== w3.id && (await p3Of("mem_sam", theirs.id)), [w3.id, theirs]);
  const both = await Promise.all([wfStart("mem_jor", "c_ha"), wfStart("mem_jor", "c_ha")]);
  check("two workflows on one company at once: one draft", !!both[0].id && both[0].id === both[1].id && (await mine("mem_jor")).filter((p) => p.companyId === "c_ha" && p.p3).length === 1, both);
  // Who was on the call, with an email: the signer's address comes from there when the call doesn't say it.
  aiSigner = { name: "", title: "", email: "" };
  const quiet = CALL.replace(", vera@alderbrook.example", "").replaceAll("Vera Tran:", "Speaker 1:").replace("I am the CEO and I sign anything like this", "Good to see you");
  const one = await endedCall("mem_jor", "not_people00000001", "proposal", {}, quiet, [{ name: "Vera Tran", email: "vera@alderbrook.example" }]);
  check("the one person on the call signs, by the name and email the recorder gave", ((g) => g?.name === "Vera Tran" && g.email === "vera@alderbrook.example")((await mine("mem_jor")).find((p) => p.id === one.id)?.signer), (await mine("mem_jor")).find((p) => p.id === one.id)?.signer);
  const three = await endedCall("mem_jor", "not_people00000002", "proposal", {}, quiet, [{ name: "Vera Tran", email: "vera@alderbrook.example" }, { name: "Marcus Bell", email: "marcus@alderbrook.example" }]);
  check("  with two on it, nobody is guessed", !(await mine("mem_jor")).find((p) => p.id === three.id)?.signer?.email);
  aiSigner = null;

  console.log("\nThe connector and a version 3 proposal");
  const reads = read;
  const c1 = await tool("mem_jor", "draft_proposal_from_call", { granola_note_id: "not_connector00001", company_id: pub("c_al"), template: "sprint-90" });
  const pc = (await mine("mem_jor")).find((p) => p.id === c1.proposal_id);
  check("a call through the connector starts the outline every door makes, and says the template was not applied", !!pc?.p3 && pc.p3.stage === "outline" && pc.fromCall?.id === "not_connector00001" && c1.not_applied?.length === 1 && /sprint-90/.test(c1.not_applied[0]), c1);
  check("  the answer is its link and what to do, never an empty page's words", !("blocks" in c1) && !("blanks" in c1) && c1.edit_on_merlin === `${O}/?p=proposals&pr=${c1.proposal_id}` && /Open it in Merlin to finish it/.test(c1.next ?? ""), c1);
  const door1 = await endedCall("mem_jor", "not_connector00001");
  const door2 = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", call: { recorder: "granola", id: "not_connector00001" } }, O);
  const c2 = await tool("mem_jor", "draft_proposal_from_call", { granola_note_id: "not_doorcall000002" });
  check("one call, one draft, whichever door is first: the connector, the workflow or the app", door1.id === c1.proposal_id && door2.proposal.id === c1.proposal_id && c2.proposal_id === other.id && c2.already_there === true && read === reads + 1 && (await count("mem_jor", "not_connector00001")) === 1, [c1.proposal_id, door1.id, door2.proposal.id, c2.proposal_id, other.id]);
  const c3 = await tool("mem_jor", "draft_proposal_from_call", { transcript: CALL, company_name: "Kestrel Bio" });
  check("  a pasted call too, for a company Merlin doesn't have", !!(await mine("mem_jor")).find((p) => p.id === c3.proposal_id)?.p3 && c3.company === "Kestrel Bio", c3);
  const c6 = await tool("mem_jor", "draft_proposal_from_call", { transcript: CALL, company_name: "birchwell.example" });
  check("  a proposal just made has no word about its company, however it was named", c6.saved === true && !c6.already_there && !c6.not_applied && c6.company === "Birchwell Software", [c6.company, c6.not_applied]);
  const n4 = (await mine("mem_jor")).length;
  const c4 = await tool("mem_jor", "draft_proposal_from_call", { transcript: "Someone: We talked for a while about the forecast and the team, and agreed to speak again before the end of the month." });
  check("  with no company given or named, it asks, and makes nothing", /Pass the company/.test(c4.refused ?? "") && (await mine("mem_jor")).length === n4, c4);
  const was = JSON.stringify((await mine("mem_jor")).find((p) => p.id === c1.proposal_id));
  const plain = (x: { refused?: string }) => /changed and shared there/.test(x.refused ?? "") && (x.refused ?? "").includes(c1.proposal_id);
  const tries = [
    await tool("mem_jor", "create_or_update_proposal", { proposal_id: c1.proposal_id, title: "Written by the tool", blocks: [{ block_id: "cover", body: "Words that never show" }] }),
    await tool("mem_jor", "change_proposal", { proposal_id: c1.proposal_id, sections: [{ title: "Cover", body: "Words that never show" }], apply: true }),
    await tool("mem_jor", "change_proposal", { proposal_id: c1.proposal_id, instruction: "Make it two phases" }),
    await tool("mem_jor", "send_proposal_for_signature", { proposal_id: c1.proposal_id, signer_name: "Vera Tran", signer_email: "vera@alderbrook.example", my_signature: "none" }),
    await tool("mem_jor", "send_proposal_for_signature", { proposal_id: c1.proposal_id, signer_name: "Vera Tran", signer_email: "vera@alderbrook.example", my_signature: "none", confirm: true }),
  ];
  check("no tool writes or sends it: each refuses in plain words, with the link", tries.every(plain), tries);
  check("  and nothing about it changed, and nothing went out", JSON.stringify((await mine("mem_jor")).find((p) => p.id === c1.proposal_id)) === was);
  const c5 = await tool("mem_jor", "get_proposal", { proposal_id: c1.proposal_id });
  check("  read through the connector, it is its link too", !("blocks" in c5) && c5.edit_on_merlin === c1.edit_on_merlin, c5);
  const { NextRequest: NR } = await import("next/server");
  const PR = await import("../app/api/proposals/route");
  // An outline with a signer and words the earlier gate would let by: only the rule itself stops it.
  const viaApp = await PR.POST(new NR(`${O}/api/proposals`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${JOR}` }, body: JSON.stringify({ op: "send", id: outlineId, quiet: true, signer: { name: "Vera Tran", email: "vera@alderbrook.example" }, memberSign: "none" }) }));
  const said = await viaApp.json();
  check("the app's earlier send refuses it too, whatever the request says", viaApp.status === 409 && /tap Share/.test(said.error ?? "") && !(await mine("mem_jor")).find((p) => p.id === outlineId)!.sends.length, [viaApp.status, said.error]);
  const C2 = await import("../lib/documents/contracts2");
  const listed = (await C2.signingList(JOR, O)).proposals.filter((p) => pc && [outlineId, c1.proposal_id].includes(p.id));
  check("  and Contracts never offers it as ready to send: it opens on its page", listed.length > 0 && listed.every((p) => !p.ready), listed);

  console.log("\nWhat was asked for in the app is read, never taken");
  const g = globalThis as { window?: unknown; CustomEvent?: unknown };
  g.window = { location: { search: "" }, dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {} };
  const ACT = await import("../app/post/Activity");
  const WP = await import("../app/post/WriteProposal");
  const ui = { openPage: () => {} };
  ACT.openItem(ui, { pr: "pr_asked" });
  check("a proposal asked for is there however often the page is drawn, until it has opened", ACT.peekItem("pr") === "pr_asked" && ACT.peekItem("pr") === "pr_asked" && ACT.peekItem("dc") === null && (ACT.itemDone(), ACT.peekItem("pr") === null));
  ACT.openItem(ui, { dc: "dc_asked" });
  WP.proposalFor(ui, "co_asked");
  check("  the same for a company", WP.peekWantCompany() === "co_asked" && WP.peekWantCompany() === "co_asked");
  ACT.dropItem(), WP.dropWantCompany();
  check("  and once they are on another page, both are let go", ACT.peekItem("dc") === null && WP.peekWantCompany() === null);
  delete g.window;

  console.log("\nA fee that isn't there in month 1, or isn't monthly");
  const M3 = await import("../lib/proposals/p3/money");
  const { barWords } = await import("../app/sign/Client3");
  const cadences: [string, object, { price: number; words: string; bar: string; small?: string; total: number; rate: number; schedule: object[] }][] = [
    ["only quarterly", { cadence: "quarterly" }, { price: 9000, words: "$9,000 a quarter", bar: "$9,000 a quarter", total: 18000, rate: 3000, schedule: [] }],
    ["only yearly", { cadence: "annually" }, { price: 9000, words: "$9,000 a year", bar: "$9,000 a year", total: 9000, rate: 750, schedule: [] }],
    ["monthly from month 4", { cadence: "monthly", fromMonth: 4 }, { price: 9000, words: "Months 4 to 6: $9,000 a month", bar: "$9,000 a month", small: "from month 4", total: 27000, rate: 9000, schedule: [{ from: 4, to: 6, amount: 9000 }] }],
    ["monthly from month 1", { cadence: "monthly" }, { price: 9000, words: "$9,000 a month", bar: "$9,000 a month", total: 54000, rate: 9000, schedule: [{ from: 1, to: 6, amount: 9000 }] }],
  ];
  const sam = members.find((m) => m.id === "mem_sam")!.token;
  for (const [say, row, want] of cadences) {
    await T.tableInternals.mutate((d) => void (d.pipeline && delete d.pipeline.mem_sam));
    let q = await P3.start3(sam, { text: CALL, manual: true, companyId: pub("c_ha") }, O);
    q = await P3.build3(sam, q.proposal.id, {}, O);
    q = await P3.patch3(sam, q.proposal.id, { signer: { name: "Vera Tran", email: "vera@harborline.example" }, start: "January 11, 2027", money: { termMonths: 6, noticeDays: 30, rows: [{ id: "a", label: "Fee", amount: 9000, source: "member", ...row }] } } as never, O);
    for (const b of q.p3.blocks.filter((x) => !["investment", "accept", "terms", "proof"].includes(x.kind))) q = await P3.patch3(sam, q.proposal.id, { block: { id: b.id, heading: "The work", body: "A forecast the team can call." } } as never, O);
    const live = await P3.publish3(sam, q.proposal.id, {}, O).catch((e: Error) => e.message);
    if (typeof live === "string") {
      check(`a fee ${say} can be shared`, false, live);
      continue;
    }
    check(`a fee ${say} can be shared`, live.state === "live" && !!live.link);
    const sent = (await mine("mem_sam")).find((p) => p.id === q.proposal.id)!.sends[0].doc;
    const m = CL.moneyOfClient(sent.p3!.money);
    const bar = barWords(m, M3.defaultPick(m));
    const head = M3.headline(m);
    check("  the client's page says it: the amount and how often, in the bar, the price card and the schedule", bar.big === want.bar && (!want.small || bar.small.includes(want.small)) && head.amount === 9000 && head.cadence === (row as { cadence: string }).cadence && sent.blocks.some((b) => b.text.includes(want.words)) && !/\$0 (?:once|a )/.test(`${bar.big} ${bar.small}`), [bar, head]);
    check("  the signed record's price is that fee", sent.pricing!.options[0].price === want.price && sent.pricing!.options[0].included.some((l) => l === want.words), sent.pricing!.options[0]);
    const done = await P3.mark3(sam, q.proposal.id, { state: "accepted" }, O);
    const fees = done.p3.contract!.clauses.find((c) => c.title === "Fees")!.text;
    check("  the contract too", fees === `${want.words}.` && done.p3.contract!.clauses.some((c) => c.title === "Term" && c.text.includes(`$${want.total.toLocaleString("en-US")}`)), done.p3.contract!.clauses);
    const won = (await T.loadState()).pipeline?.mem_sam?.entries.find((e) => e.companyId === "c_ha");
    check("  and Won holds its month's worth, its schedule and the term's total", won?.stage === "won" && won.won?.rate === want.rate && won.won.total === want.total && JSON.stringify(won.won.schedule) === JSON.stringify(want.schedule) && won.won.months === 6, won?.won);
  }

  console.log("\nEvery place that names a price says how often it is billed");
  {
    const React = (await import("react")).default;
    (globalThis as { React?: unknown }).React = React;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { TotalWidget, QuoteView } = await import("../app/post/proposals3/quote/QuoteBlock");
    const { ProposalView } = await import("../app/sign/ProposalView");
    const { feeSaid, termsLine } = await import("../lib/close/renewal");
    const { NextRequest } = await import("next/server");
    const SIGN = await import("../app/api/sign/route");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdfWords = async (bytes: Uint8Array) => {
      const d = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
      const out: string[] = [];
      for (let i = 1; i <= d.numPages; i++) out.push(((await (await d.getPage(i)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(" "));
      return out.join(" ").replace(/\s+/g, " ");
    };
    const plain = (el: unknown) => renderToStaticMarkup(el as never).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    type Case = { say: string; money: object; choice?: { optionId: string; addOnIds: string[] }; pdf: string[]; copy: string[]; fee: string; not?: RegExp; won: null | number; value?: null | number; total?: string; due?: string };
    const r = (id: string, label: string, amount: number, cadence: string, more: object = {}) => ({ id, label, amount, cadence, source: "member", ...more });
    const three = {
      termMonths: 12, noticeDays: 30,
      options: [{ id: "core", name: "Core", recommended: true }, { id: "full", name: "Full" }, { id: "audit", name: "Audit" }],
      rows: [r("r1", "Core fee", 15000, "quarterly", { option: "core" }), r("r2", "Full fee", 90000, "annually", { option: "full" }), r("r3", "Audit fee", 8000, "one-time", { option: "audit" }), r("x1", "Board prep", 3000, "quarterly", { optional: true }), r("x2", "Coaching", 500, "monthly", { optional: true }), r("x3", "Planning day", 2500, "one-time", { optional: true }), r("x4", "Yearly review", 6000, "annually", { optional: true })],
    };
    const wrongOnce = /\$(?:15,000|90,000|3,000|6,000) once/;
    const cases: Case[] = [
      { say: "a quarterly option, every add-on taken", money: three, choice: { optionId: "core", addOnIds: ["x1", "x2", "x3", "x4"] }, pdf: ["Core $15,000 a quarter", "Board prep · $3,000 a quarter", "Coaching · $500 a month", "Planning day · $2,500 once", "Yearly review · $6,000 a year", "Also offered: Full ($90,000 a year); Audit ($8,000 once)"], copy: ["$15,000 a quarter", "$90,000 a year", "$8,000 once", "Board prep · $3,000 a quarter", "Yearly review · $6,000 a year"], fee: "$18,000 a quarter", not: wrongOnce, won: 500 + 6000 + 500 },
      { say: "a yearly option with a small monthly add-on", money: three, choice: { optionId: "full", addOnIds: ["x2"] }, pdf: ["Full $90,000 a year", "Coaching · $500 a month", "Also offered: Core ($15,000 a quarter); Audit ($8,000 once)"], copy: ["$90,000 a year", "Plus $500 a month"], fee: "$90,000 a year", not: wrongOnce, won: 8000 },
      { say: "a one-time option beside a yearly one", money: { ...three, options: [{ id: "full", name: "Full", recommended: true }, three.options[2]], rows: three.rows.filter((q) => q.id === "r2" || q.id === "r3") }, choice: { optionId: "audit", addOnIds: [] }, pdf: ["Audit $8,000 once", "Also offered: Full ($90,000 a year)"], copy: ["$8,000 once", "$90,000 a year"], fee: "$8,000 once", not: wrongOnce, won: null, value: null },
      { say: "a yearly fee from month 7", money: { termMonths: 12, noticeDays: 30, rows: [r("a", "Fee", 90000, "annually", { fromMonth: 7 })] }, pdf: ["$90,000 a year from month 7"], copy: ["$90,000 a year from month 7"], fee: "$90,000 a year from month 7", not: wrongOnce, won: 7500 },
      { say: "a plain monthly fee, its add-on left off", money: { termMonths: 6, noticeDays: 30, rows: [r("a", "Fee", 12000, "monthly"), r("b", "Coaching", 500, "monthly", { optional: true })] }, pdf: ["$12,000 a month $12,000 a month. Due at signing: $12,000", "No add-ons chosen."], copy: ["$12,000 a month", "Coaching · $500 a month"], fee: "$12,000 a month", not: / once/, won: 12000 },
      { say: "a plain one-time fee", money: { termMonths: 3, noticeDays: 30, rows: [r("a", "Audit", 8000, "one-time")] }, pdf: ["$8,000 once"], copy: ["$8,000 once"], fee: "$8,000 once", not: /a (?:month|quarter|year)\b/, won: null, value: null },
    ];
    // One accepted total: an option that isn't the default, add-ons, both, and a plain monthly fee.
    const depth = { termMonths: 6, noticeDays: 30, options: [{ id: "full", name: "Full seat", recommended: true }, { id: "light", name: "Light touch" }], rows: [r("f", "Full seat", 18000, "monthly", { option: "full" }), r("l", "Light touch", 6000, "monthly", { option: "light" }), r("b", "Coaching", 4000, "monthly", { optional: true })] };
    const single = { termMonths: 6, noticeDays: 30, rows: [r("a", "Retainer", 10000, "monthly"), r("b", "Coaching", 4000, "monthly", { optional: true })] };
    cases.push(
      { say: "the lighter option", money: depth, choice: { optionId: "light", addOnIds: [] }, pdf: ["Light touch $6,000 a month", "Also offered: Full seat ($18,000 a month)"], copy: ["$6,000 a month"], fee: "$6,000 a month", won: 6000, total: "$36,000", due: "$6,000" },
      { say: "an add-on taken", money: single, choice: { optionId: "base", addOnIds: ["b"] }, pdf: ["$10,000 a month", "Coaching · $4,000 a month"], copy: ["$10,000 a month", "Coaching · $4,000 a month"], fee: "$14,000 a month", won: 14000, total: "$84,000", due: "$14,000" },
      { say: "the lighter option with an add-on", money: depth, choice: { optionId: "light", addOnIds: ["b"] }, pdf: ["Light touch $6,000 a month", "Coaching · $4,000 a month"], copy: ["$6,000 a month"], fee: "$10,000 a month", won: 10000, total: "$60,000", due: "$10,000" },
      { say: "an add-on that was on, taken off", money: { ...single, rows: [single.rows[0], { ...single.rows[1], defaultOn: true }] }, choice: { optionId: "base", addOnIds: [] }, pdf: ["$10,000 a month", "No add-ons chosen."], copy: ["$10,000 a month"], fee: "$10,000 a month", won: 10000, total: "$60,000", due: "$10,000" },
    );
    Object.assign(cases[4], { total: "$72,000", due: "$12,000" });
    const said = (t: string, label: string) => [...new Set([...t.matchAll(new RegExp(`${label}: (\\$\\d[\\d,]*\\d)`, "g"))].map((m) => m[1]))].join();
    for (const c of cases) {
      await T.tableInternals.mutate((d) => void (d.pipeline && delete d.pipeline.mem_sam));
      let q = await P3.start3(sam, { text: CALL, manual: true, companyId: pub("c_ha") }, O);
      q = await P3.build3(sam, q.proposal.id, {}, O);
      q = await P3.patch3(sam, q.proposal.id, { signer: { name: "Vera Tran", email: "vera@harborline.example" }, start: "January 11, 2027", money: c.money } as never, O);
      for (const b of q.p3.blocks.filter((x) => !["investment", "accept", "terms", "proof"].includes(x.kind))) q = await P3.patch3(sam, q.proposal.id, { block: { id: b.id, heading: "The work", body: "A forecast the team can call." } } as never, O);
      const live = await P3.publish3(sam, q.proposal.id, {}, O).catch((e: Error) => e.message);
      if (typeof live === "string") {
        check(`${c.say}: shared`, false, live);
        continue;
      }
      const tk = live.link!.split("/sign/")[1];
      const them = { ip: "203.0.113.10", ua: "test-browser" };
      await S.requestCode(tk, them);
      await S.verifyCode(tk, [...mails].reverse().find((m) => /\b\d{6}\b/.test(m))!.match(/\b(\d{6})\b/)![1], them, O);
      const seen = await S.signerView(tk, them, O);
      const before = (await T.loadState()).pipeline?.mem_sam?.entries.find((e) => e.companyId === "c_ha")?.value?.amount ?? null;
      const res = await SIGN.POST(new NextRequest(`${O}/api/sign`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": them.ip }, body: JSON.stringify({ token: tk, op: "sign", name: "Vera Tran", consent: true, hash: seen.hash, ...(c.choice ? { choice: c.choice } : {}) }) }));
      await S.countersignProposal(sam, q.proposal.id, { method: "typed", typed: "Sam Okafor", consent: true, who: them }, O);
      const p = (await mine("mem_sam")).find((x) => x.id === q.proposal.id)!;
      const x = p.sends[0];
      const sealed = await S.ensureSeal(x.id, O);
      const words = sealed ? await pdfWords(sealed.bytes) : "";
      if (SHOTS && sealed) writeFileSync(path.join(SHOTS, `signed-${c.say.replace(/\W+/g, "-")}.pdf`), sealed.bytes);
      check(`${c.say}: the sealed PDF says it, in its own text`, res.status === 200 && c.pdf.every((w) => words.includes(w)) && !(c.not && c.not.test(words)), [res.status, c.pdf.filter((w) => !words.includes(w)), c.not?.exec(words)?.[0], words.slice(words.indexOf("02 "), words.indexOf("02 ") + 900)]);
      const ch = x.signed!.choice!;
      check("  the PDF prints the whole total, never cut at the box's edge", words.includes(`Your investment ${ch.total}`), words.slice(words.indexOf("Your investment"), words.indexOf("Your investment") + 260));
      const took = { optionId: ch.optionId, addOnIds: ch.addOns.map((a) => a.id) };
      const page = plain(React.createElement(ProposalView, { doc: x.doc, choice: took, accepted: true, sign: null } as never));
      if (c.total) {
        const [total, due] = ["Total scheduled fees for the term", "Due at signing"];
        check(`  one term total, ${c.total}, and one amount due, in the PDF`, said(words, total) === c.total && said(words, due) === c.due, [said(words, total), said(words, due)]);
        check("  and on the signed page", said(page, total) === c.total && said(page, due) === c.due, [said(page, total), said(page, due)]);
        const deal3 = p.p3!.contract!.clauses;
        check("  the contract's is the same", deal3.some((k) => k.title === "Term" && k.text.includes(`: ${c.total},`)) && deal3.some((k) => k.title === "Due at signing" && k.text.startsWith(c.due!)), deal3);
        check("  and the document that was signed is untouched: its hash still holds", S.hashDoc(x.doc) === x.hash && x.signed!.hash === x.hash && x.doc.blocks.some((b) => b.kind === "investment"));
      }
      if (c === cases[4]) {
        check("  a plain monthly PDF keeps its Investment section", /Investment Investment \$12,000 a month Due at signing: \$12,000 Initial term: 6 months, then 30 days' notice Total scheduled fees for the term: \$72,000, subject to the agreed termination provisions Optional: Coaching: \$500 a month/.test(words), words.slice(words.indexOf("Your investment"), words.indexOf("Your investment") + 700));
        const open = plain(React.createElement(ProposalView, { doc: x.doc, choice: took, onPick() {}, onAddOn() {}, sign: null } as never));
        check("  before anyone accepted, the page has it too", open.includes("Optional:") && said(open, "Total scheduled fees for the term") === "$72,000");
      }
      check("  the signed copy's page too", c.copy.every((w) => page.includes(w)) && !(c.not && c.not.test(page)), [c.copy.filter((w) => !page.includes(w)), page.slice(Math.max(0, (c.not?.exec(page)?.index ?? 0) - 200), (c.not?.exec(page)?.index ?? 0) + 60)]);
      check("  the alert and the renewal line name the fee that was accepted", feeSaid(p) === c.fee && termsLine(feeSaid(p), null) === `You're at ${c.fee}.`, feeSaid(p));
      const e = (await T.loadState()).pipeline?.mem_sam?.entries.find((y) => y.companyId === "c_ha");
      check("  Won holds what was accepted, a month, or nothing", e?.stage === "won" && (e.won?.rate ?? null) === c.won && (c.value === undefined || (e.value?.amount ?? null) === c.value), [before, e?.won, e?.value]);
    }

    const only = (rows: object[], termMonths = 12) => ({ rows, termMonths, noticeDays: 30 }) as never as import("../lib/proposals/p3/money").Money;
    for (const [cad, per] of [["quarterly", "quarter"], ["annually", "year"]] as const) {
      const m = only([r("a", "Fee", 9000, cad, { fromMonth: 7 })]);
      const bar = barWords(m, M3.defaultPick(m));
      check(`a fee billed every ${per} from month 7 says so: the schedule, the bar, the price card and the totals`, M3.scheduleLines(m).includes(`$9,000 a ${per} from month 7`) && bar.big === `$9,000 a ${per}` && bar.small.startsWith("from month 7 ") && plain(React.createElement(TotalWidget, { m, pick: M3.defaultPick(m) })).includes(`/ ${per} from month 7`) && plain(React.createElement(QuoteView, { m, role: "Fractional CFO", pick: M3.defaultPick(m) })).includes(`$9,000 / ${per} from month 7`), [M3.scheduleLines(m), bar]);
      const at1 = only([r("a", "Fee", 9000, cad)]);
      check("  and one from month 1 doesn't", !/from month/.test(M3.scheduleLines(at1).join() + barWords(at1, M3.defaultPick(at1)).small + plain(React.createElement(TotalWidget, { m: at1, pick: M3.defaultPick(at1) }))));
    }
    const PL = await import("../lib/pipeline");
    const kept = deal("pl_kept", "c_ha", "proposal", { value: { amount: 7500, per: "month", by: "proposal" } }) as never as import("../lib/pipeline").PipelineEntry;
    check("a member who saves the very figure Merlin filled in makes it theirs", PL.setDeal(kept, { value: { amount: 7500, per: "month" } }, Date.now()) && !kept.value?.by && kept.value?.amount === 7500, kept.value);
    const two = only([r("a", "Fee", 9000, "quarterly"), r("b", "Later", 2000, "quarterly", { fromMonth: 7 })]);
    check("two quarterly fees that start apart are never one figure", M3.scheduleLines(two).slice(0, 2).join("|") === "$9,000 a quarter|$2,000 a quarter from month 7" && M3.totals(two).termTotal === 9000 * 4 + 2000 * 2 && M3.totals(two).dueAtSigning === 9000, M3.scheduleLines(two));
    const add = only([r("a", "Fee", 90000, "annually"), r("b", "Coaching", 500, "monthly", { optional: true })]);
    const on = { optionId: null, on: ["b"] };
    check("a small monthly add-on never takes the yearly price's place", M3.headline(add, on).amount === 90000 && M3.headline(add, on).cadence === "annually" && barWords(add, on).big === "$90,000 a year", [M3.headline(add, on), barWords(add, on)]);
    const mix = only([r("a", "Retainer", 6000, "monthly"), r("b", "Board pack", 3000, "quarterly"), r("c", "Review", 12000, "annually")]);
    check("a month's worth adds the quarterly and yearly shares to the monthly fee", M3.pipelineValue(mix).monthly === 6000 + 1000 + 1000, M3.pipelineValue(mix));
    const pl = only([r("a", "Retainer", 12000, "monthly"), r("b", "Coaching", 500, "monthly", { optional: true })], 6);
    check("a plain monthly fee is as it was: its monthly add-on adds to it", M3.headline(pl, on).amount === 12500 && M3.headline(pl).amount === 12000 && M3.pipelineValue(pl, on).monthly === 12500 && barWords(pl, { optionId: null, on: [] }).small === "$12,000 due at signing · $72,000 for the term");

    // The member's own figure on the deal is theirs: an acceptance never takes it off.
    await T.tableInternals.mutate((d) => void (d.pipeline!.mem_sam = { entries: [deal("pl_own", "c_ha", "meeting", { value: { amount: 7500, per: "month" } })], intros: [] } as never));
    let q = await P3.start3(sam, { text: CALL, manual: true, companyId: pub("c_ha") }, O);
    q = await P3.build3(sam, q.proposal.id, {}, O);
    q = await P3.patch3(sam, q.proposal.id, { signer: { name: "Vera Tran", email: "vera@harborline.example" }, start: "January 11, 2027", money: cases[5].money } as never, O);
    for (const b of q.p3.blocks.filter((x) => !["investment", "accept", "terms", "proof"].includes(x.kind))) q = await P3.patch3(sam, q.proposal.id, { block: { id: b.id, heading: "The work", body: "A forecast the team can call." } } as never, O);
    await P3.publish3(sam, q.proposal.id, {}, O);
    await P3.mark3(sam, q.proposal.id, { state: "accepted" }, O);
    const own = (await T.loadState()).pipeline?.mem_sam?.entries.find((e) => e.companyId === "c_ha");
    check("a value the member typed stays theirs", own?.stage === "won" && own.value?.amount === 7500, [own?.stage, own?.value]);
  }

  console.log("\nAn accepted proposal, for the app");
  let v = await P3.start3(JOR, { text: CALL, kind: "call", companyId: pub("c_al"), call: { recorder: "granola", id: "not_shared00000001" } }, O);
  acceptedId = v.proposal.id;
  v = await P3.build3(JOR, acceptedId, { text: CALL }, O);
  v = await P3.publish3(JOR, acceptedId, {}, O).catch(async (e) => (console.log("not shared:", e.message, JSON.stringify((await P3.get3(JOR, acceptedId, O)).ready)), v));
  const live = [await endedCall("mem_jor", "not_shared00000001"), await wfStart("mem_jor", "c_al")];
  check("a proposal that is with the client is never opened as a draft: not by its call, not by its company", live.every((x) => x.status === "done" && !!x.id && x.id !== acceptedId), live);
  const tok = v.link!.split("/sign/")[1];
  const who = { ip: "203.0.113.9", ua: "test-browser" };
  await S.requestCode(tok, who);
  await S.verifyCode(tok, [...mails].reverse().find((m) => /\b\d{6}\b/.test(m))!.match(/\b(\d{6})\b/)![1], who, O);
  const { NextRequest } = await import("next/server");
  const SIGN = await import("../app/api/sign/route");
  const view = await S.signerView(tok, who, O);
  const signed = await SIGN.POST(new NextRequest(`${O}/api/sign`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": who.ip }, body: JSON.stringify({ token: tok, op: "sign", name: "Vera Tran", consent: true, hash: view.hash }) }));
  v = await P3.get3(JOR, acceptedId, O);
  check("the client accepted, and it waits for the member", signed.status === 200 && v.state === "awaiting_countersignature" && v.proposal.status === "client_signed", [signed.status, v.state, v.proposal.status]);
  // One more like it, for the audit trail in process.
  const again3 = (await T.loadState()).proposals!.find((p) => p.id === acceptedId)!;
  check("  its audit trail has no countersignature yet", !again3.p3!.audit.some((e) => e.kind === "countersigned"));
  await new Promise((r) => setTimeout(r, 1500));
}

/* ---------- the app ---------- */
type Page = any;
async function inBrowser() {
  globalThis.fetch = realFetch;
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return check("a build to serve (npm run build)", false);
  const BASE = `http://localhost:${PORT}`;
  const req = createRequire(import.meta.url);
  const { chromium } = ((): any => {
    try {
      return req("playwright");
    } catch {
      return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
    }
  })();
  const browser = await chromium.launch();
  const errors: string[] = [];
  const serve = async (name: string, more: Record<string, string>) => {
    const data = path.join(dir, name);
    cpSync(world, data, { recursive: true });
    const p: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...env(data, BASE), ...more } as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    p.stdout?.on("data", (x) => (log += x));
    p.stderr?.on("data", (x) => (log += x));
    process.on("exit", () => p.kill("SIGTERM"));
    let up = false;
    for (let i = 0; i < 80 && !up; i++) await new Promise((r) => setTimeout(r, 500)), (up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false));
    if (!up) check(`the server started on ${PORT}`, false, log.slice(-900));
    return async () => (p.kill("SIGTERM"), await new Promise((r) => p.once("exit", r)));
  };
  let last: Page | null = null;
  const WIDTHS = [390, 1280];
  const GCALL = { noteId: "not_pickedcall00001", when: iso(-DAY), minutes: 30, with: PEOPLE, more: 0 };
  let gcalls: (typeof GCALL)[] = [GCALL];
  const dayOf = (at: string) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const starts: Record<string, any>[] = [];
  /** A page at this address and width, with Granola a stub: connected, one call with Vera Tran. */
  const open = async (at: string, w: number, granola = false): Promise<Page> => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 800 }, timezoneId: "UTC", ...(w < 500 ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
    ctx.setDefaultTimeout(20_000);
    await ctx.addCookies([{ name: "rn_table", value: JOR, url: BASE }]);
    await ctx.addInitScript("window.__name = (f) => f;");
    if (granola) {
      const json = (r: any, body: unknown) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      await ctx.route("**/api/integrations/granola/status", (r: any) => json(r, { status: { on: true, connected: true, via: "oauth", canDraft: true } }));
      await ctx.route("**/api/integrations/granola/calls?**", (r: any) => json(r, { calls: gcalls, by: { kind: "recent" }, days: 30 }));
      await ctx.route("**/api/integrations/granola/transcript?**", (r: any) => json(r, { ...((c) => ({ noteId: c.noteId, when: c.when, attendees: c.with }))(gcalls.find((c) => r.request().url().includes(c.noteId))!), minutes: 30, text: CALL }));
    }
    const p = (last = await ctx.newPage());
    p.on("pageerror", (e: Error) => errors.push(`${at} ${w}: ${e.message}`));
    p.on("request", (r: any) => /\/api\/proposals\/live$/.test(r.url()) && r.method() === "POST" && starts.push(JSON.parse(r.postData() ?? "{}")));
    await p.goto(`${BASE}${at}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    return p;
  };
  /** On a phone, everything to tap is 44px tall at least. A tick box counts with its label. */
  const small = (p: Page, root: string): Promise<string[]> =>
    p.evaluate((q: string) => [...document.querySelectorAll<HTMLElement>(`${q} button, ${q} a, ${q} input, ${q} textarea`)].flatMap((e) => {
      const b = (e.closest("label") && (e as HTMLInputElement).type === "checkbox" ? e.closest("label")! : e).getBoundingClientRect();
      return b.width && (b.height < 43.5 || b.width < 43.5) ? [`${(e.innerText || e.getAttribute("aria-label") || e.tagName).slice(0, 30)} ${Math.round(b.width)}x${Math.round(b.height)}`] : [];
    }), root);
  const post3 = (p: Page, body: object): Promise<any> => p.evaluate(async (b: object) => (await fetch("/api/proposals3", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).json(), body);
  const shot = async (p: Page, name: string) => {
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`  ${name}: nothing runs off the side`, wide <= 0, wide);
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  };
  const seen = (p: Page, sel: string, ms = 20_000): Promise<boolean> => p.waitForSelector(sel, { timeout: ms }).then(() => true, () => false);
  const company = (p: Page): Promise<string> => p.inputValue("#pb-co").catch(() => "");
  const guard = async (name: string, f: () => Promise<void>) => f().catch(async (e: Error) => {
      check(name, false, e.message.split("\n")[0]);
      if (SHOTS && last) await last.screenshot({ path: path.join(SHOTS, `stuck-${name.replace(/\W+/g, "-")}.png`) }).catch(() => null);
    });
  const companyDoor = async (w: number) => {
    const p = await open(`/?c=${encodeURIComponent(pubOf("c_co"))}`, w, true);
    await p.click('button[aria-label*="More" i]:visible');
    await p.click('text="Write a proposal"');
    return p;
  };

  console.log("\nThe app, version 3 on");
  let stop = await serve("on", { RN_PROPOSALS3: "1", RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "sk-ant-test-fake", RN_AI_MODEL: "model-from-the-env", RN_AI_TEST_BASE_URL: "http://127.0.0.1:9/nobody" });
  for (const w of WIDTHS)
    await guard(`a company's Write a proposal, at ${w}`, async () => {
      const p = await companyDoor(w);
      check(`a company's Write a proposal opens the new builder on that company, at ${w}`, (await seen(p, ".pb-start")) && (await company(p)) === "Coppervale Health", await company(p));
      await shot(p, `door-company-${w}`);
      check("  Granola's calls are offered when it is connected", await seen(p, '.pb-chips button:has-text("Granola: Vera Tran")', 8000));
      if (w === 390) {
        await p.click('.pb-chips button:has-text("Granola: Vera Tran")');
        await seen(p, ".pb-file");
        const tiny = await small(p, ".pb-start");
        check("  on a phone, nothing to tap is under 44px", !tiny.length, tiny);
        return p.context().close();
      }
      await p.click('.pb-chips button:has-text("Granola: Vera Tran")');
      await seen(p, ".pb-file");
      await shot(p, `granola-picked-${w}`);
      await p.click(".pb-send");
      check("  the outline is made", await seen(p, ".pb-two"));
      const s = starts.at(-1);
      check("  the start carries the picked call: its id, and who was on it by name and email", s?.op === "start3" && s.companyId === pubOf("c_co") && s.call?.recorder === "granola" && s.call.id === "not_pickedcall00001" && JSON.stringify(s.call.people) === JSON.stringify(PEOPLE), s?.call);
      check("  and no one's name rides in its label", !/Vera/.test(String(s?.label)), s?.label);
      await p.waitForTimeout(600);
      check("  the ask is over: the address no longer says new, and the outline stays", !/new=1/.test(p.url()) && (await p.locator(".pb-two").count()) === 1, p.url());
      await p.click('[aria-label="Close"]:visible').catch(() => p.click(".pb-x"));
      check("  closing it goes to the list, not back to the start", (await seen(p, ".pl3")) && !(await p.locator(".pb-start").count()));
      const kept = await p.evaluate(async () => (await (await fetch("/api/proposals")).json()).proposals.find((x: any) => x.fromCall?.id === "not_pickedcall00001"));
      check("  the call is kept on the proposal", kept?.fromCall.recorder === "granola", kept?.fromCall);
      await p.reload();
      await p.goto(`${BASE}/?p=proposals&new=1`);
      await p.click('.pb-chips button:has-text("Granola: Vera Tran")');
      await seen(p, ".pb-file");
      await p.fill("#pb-co", "Coppervale Health");
      await p.click(".pb-send");
      await seen(p, ".pb-two");
      const all = await p.evaluate(async () => (await (await fetch("/api/proposals")).json()).proposals.filter((x: any) => x.fromCall?.id === "not_pickedcall00001").length);
      check("  the same call picked again opens that draft, not a second one, and says so", all === 1 && (await p.locator("text=draft was there already").count()) > 0, all);
      await p.context().close();
    });
  for (const w of WIDTHS)
    await guard(`a build that fails, at ${w}`, async () => {
      const p = await open(`/?p=proposals&pr=${outlineId}`, w);
      await seen(p, ".pb-two");
      check(`Write it myself isn't offered before a build has failed, at ${w}`, !(await p.locator('text="Write it myself"').count()));
      await p.click(".pb-build");
      check("  a build Merlin doesn't finish says so, with Try again and Write it myself", (await seen(p, 'text="Write it myself"', 60_000)) && (await p.locator('text="Try again"').count()) > 0 && (await p.locator(".pb-two").count()) === 1);
      check("  both in sight", await p.locator('text="Write it myself"').isVisible() && ((b) => !!b && b.y + b.height <= p.viewportSize().height)(await p.locator('text="Write it myself"').boundingBox()));
      await shot(p, `build-failed-${w}`);
      check("  the words name the button beside them", /Tap Try again, or Write it myself/.test(await p.locator(".pb-two .p3-err").innerText()));
      if (w === 390) {
        const tiny = await small(p, ".pb-two");
        check("  on a phone, nothing to tap is under 44px", !tiny.length, tiny);
        return p.context().close();
      }
      await p.click('text="Write it myself"');
      check("  Write it myself lays the sections out in the editor", await seen(p, ".pe-full"));
      const v = await p.evaluate(async (x: string) => (await fetch(`/api/proposals3?id=${x}`)).json(), outlineId);
      check("  as a page, with every section of the outline", v.p3?.stage === "page" && ["cover", "heard", "plan", "investment", "accept"].every((k) => v.p3.blocks.some((b: any) => b.kind === k)), v.p3?.blocks?.map((b: any) => b.kind));
      await p.context().close();
    });
  // A price heard on the call that nobody agreed to: one question on the outline, and one tap answers it.
  for (const w of WIDTHS)
    await guard(`Is this your price, at ${w}`, async () => {
      const p = await open("/?p=proposals", w);
      const text = `[00:04:18] Vera Tran: We hired eight account executives this year and bookings did not move.\n[00:12:10] Jordan Reyes: My fee is eighteen five a month.\n[00:12:40] Vera Tran: Okay, let me take that to the board.`;
      const v: any = await p.evaluate(async (b: object) => {
        const r = await (await fetch("/api/proposals/live", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).text();
        const last = JSON.parse(r.split("\n").filter((l) => l.startsWith("data: ")).at(-1)!.slice(6));
        return last.result ?? last;
      }, { op: "start3", text, kind: "call", companyName: `Pinecrest Labs ${w}`, manual: true });
      await p.goto(`${BASE}/?p=proposals&pr=${v.proposal?.id}`);
      check(`the outline asks once whether a price heard is theirs, at ${w}`, (await seen(p, ".pb-ask")) && (await p.locator('text="Is $18,500 a month your price?"').count()) === 1, v.error ?? v.p3?.src?.ask);
      const card = await p.locator(".pb-ask").innerText();
      check("  with the price, its words and the minute", /\$18,500 a month/.test(card) && /My fee is eighteen five a month/.test(card) && /12:10/.test(card), card);
      check("  and nothing beside it says no fee was stated", !/no fee (?:was|is) stated/i.test(await p.locator(".pb-two").innerText()));
      await p.locator(".pb-ask").scrollIntoViewIfNeeded();
      if (w === 390) check("  its buttons are 44px on a phone", !(await small(p, ".pb-ask")).length, await small(p, ".pb-ask"));
      await shot(p, `ask-price-${w}`);
      await p.click('text="Use this price"');
      await p.waitForSelector(".pb-ask", { state: "detached", timeout: 15_000 }).catch(() => null);
      const x = (await p.evaluate(async (i: string) => (await fetch(`/api/proposals3?id=${i}`)).json(), v.proposal?.id)).p3;
      check("  one tap makes it the price, and the question is gone", !(await p.locator(".pb-ask").count()) && x?.money.rows[0]?.amount === 18500 && x.money.rows[0].source === "call 00:12:10" && !x.src.ask, x?.money.rows);
      await p.context().close();
    });
  await guard("an outline changed in another tab", async () => {
    const p = await open(`/?p=proposals&pr=${outline2}`, 1280);
    await seen(p, ".pb-two");
    const v = await p.evaluate(async (x: string) => (await fetch(`/api/proposals3?id=${x}`)).json(), outline2);
    await post3(p, { op: "patch", id: outline2, rev: v.proposal.rev, title: "Changed in the other tab" });
    await p.click(".pb-build");
    check("an outline changed in another tab: the message, in sight, and the latest on the screen", (await seen(p, "text=changed in another tab")) && (await seen(p, 'h2:has-text("Changed in the other tab")')) && ((b) => !!b && b.y > 0 && b.y + b.height <= 800)(await p.locator(".pb-two .p3-err").boundingBox()));
    check("  with no button there that can't help", !(await p.locator('text="Write it myself"').count()));
    await p.click(".pb-build");
    check("  Build the page then builds the latest: no second refusal", (await seen(p, "text=didn't finish the page", 60_000)) && !(await p.locator("text=changed in another tab").count()));
    // The latest can't be loaded this time.
    const third = await p.evaluate(async (x: string) => (await fetch(`/api/proposals3?id=${x}`)).json(), outline2);
    await post3(p, { op: "patch", id: outline2, rev: third.proposal.rev, title: "Changed a third time" });
    await p.route("**/api/proposals3?id=**", (q: any) => q.abort());
    await p.click(".pb-build");
    check("  when the latest can't be loaded, the message doesn't say it was", (await seen(p, "text=Reload the page to see the latest")) && !(await p.locator("text=Merlin loaded the latest").count()));
    await p.context().close();
  });
  await guard("two calls alike, and a crowded one", async () => {
    const crowd = Array.from({ length: 8 }, (_, k) => ({ name: k ? `Guest Number${k}` : "Renee Oduya", email: `g${k}@birchwell.example` }));
    gcalls = [{ ...GCALL, noteId: "not_alike00000001" }, { ...GCALL, noteId: "not_alike00000002", when: iso(-4 * DAY) }, { ...GCALL, noteId: "not_crowd00000001", with: crowd, more: 3 }];
    const p = await open("/?p=proposals&new=1", 390, true);
    await seen(p, '.pb-chips button:has-text("Granola: Vera Tran")');
    const chips: string[] = await p.locator('.pb-chips button:has-text("Granola")').allInnerTexts();
    check("two calls with one person are told apart by their day", chips.length === 3 && chips[0].includes(dayOf(iso(-DAY))) && chips[1].includes(dayOf(iso(-4 * DAY))) && chips[0] !== chips[1], chips);
    check("  a crowded call names one and counts the rest", /Renee Oduya\s+and 10 more/.test(chips[2]), chips[2]);
    await p.click('.pb-chips button:has-text("Renee Oduya")');
    await seen(p, ".pb-file");
    await shot(p, "crowded-call-390");
    const lit = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pb-chips button")].filter((e) => getComputedStyle(e).borderColor !== getComputedStyle(document.querySelectorAll(".pb-chips button")[1]!).borderColor).map((e) => e.innerText));
    check("  the call that was picked is the one marked", lit.length === 1 && /Renee Oduya/.test(lit[0]), lit);
    const x = await p.locator('.pb-file button[aria-label="Remove it"]').boundingBox();
    const tag = await p.locator(".pb-file").boundingBox();
    check("  its remove button keeps its size, inside its tag", !!x && !!tag && x.width >= 43.5 && x.height >= 43.5 && x.x + x.width <= tag.x + tag.width + 1, [x, tag]);
    await p.fill("#pb-co", "Birchwell Software");
    await p.click(".pb-send");
    await seen(p, ".pb-two");
    check("  a list the recorder cut is not sent as if it were everyone", starts.at(-1)?.call?.id === "not_crowd00000001" && starts.at(-1)?.call.people.length === 0, starts.at(-1)?.call);
    await p.goto(`${BASE}/?p=proposals&new=1`);
    await p.click(`.pb-chips button:has-text("${dayOf(iso(-4 * DAY))}")`);
    await seen(p, ".pb-file");
    await p.click('text="Paste a call or notes"');
    check("  Paste a call or notes lets the picked call go: no tag, an empty box", !(await p.locator(".pb-file").count()) && (await p.inputValue(".pb-box textarea")) === "" && (await p.locator(".pb-box textarea").isEditable()));
    gcalls = [{ ...GCALL, noteId: "not_longname000001", with: crowd.map((x, k) => (k ? x : { ...x, name: "Bartholomew-Maximilian Featherstonehaugh-Cholmondeley" })), more: 22 }];
    await p.goto(`${BASE}/?p=proposals&new=1`);
    await seen(p, '.pb-chips button:has-text("Granola")');
    const long = p.locator('.pb-chips button:has-text("Granola") > u').last();
    check("  a very long first name never hides how many more", (await long.innerText()) === "and 29 more" && (await long.evaluate((e: HTMLElement) => ((a, b) => a.right <= b.right && a.width > 40)(e.getBoundingClientRect(), e.closest("button")!.getBoundingClientRect()))), await long.innerText());
    await shot(p, "long-name-390");
    gcalls = [GCALL];
    await p.context().close();
  });
  await guard("Granola in the builder at 390", async () => {
    const p = await open("/?p=proposals&new=1", 390, true);
    check("a reload at the start opens the new builder", await seen(p, ".pb-start"));
    await seen(p, '.pb-chips button:has-text("Granola: Vera Tran")', 8000);
    await shot(p, "granola-start-390");
    await p.context().close();
    const d = await open("/?p=proposals&new=1", 1280, true);
    await seen(d, '.pb-chips button:has-text("Granola: Vera Tran")', 8000);
    await shot(d, "granola-start-1280");
    await d.context().close();
  });
  await guard("a deal's Start a proposal", async () => {
    const p = await open("/?p=pipeline", 1280);
    await p.click('text="Dunmere Freight" >> visible=true');
    await p.click('button:has-text("Start a proposal"):visible');
    check("a deal's Start a proposal opens the new builder on that deal", (await seen(p, ".pb-start")) && (await company(p)) === "Dunmere Freight", await company(p));
    check("  linked to it", await seen(p, "text=Linked to your pipeline deal."));
    // Typed text is work: Back asks first.
    await p.fill(".pb-box textarea", "- For Dunmere Freight\n- The forecast is a guess");
    let asked = "";
    p.once("dialog", (d: any) => ((asked = d.message()), void d.dismiss()));
    await p.goBack();
    await p.waitForTimeout(500);
    check("  Back with something typed asks first, and stays", /Leave without drafting/.test(asked) && (await p.locator(".pb-start").count()) === 1, asked);
    await p.context().close();
  });
  await guard("walked away before Proposals loaded", async () => {
    const p = await open("/?p=pipeline", 1280);
    let free: () => void = () => {};
    const held = new Promise<void>((r) => (free = r));
    await p.route("**/api/proposals", async (r: any) => (r.request().method() === "GET" && (await held), r.continue()));
    await p.click('text="Dunmere Freight" >> visible=true');
    await p.click('button:has-text("Start a proposal"):visible');
    await p.waitForTimeout(600);
    const rail = (name: string) => p.evaluate((t: string) => ([...document.querySelectorAll<HTMLElement>("a,button")].find((e) => e.innerText.trim() === t && e.offsetParent)?.click()), name);
    await rail("Home");
    await p.waitForTimeout(600);
    free();
    await rail("Proposals");
    check("a company the member walked away from doesn't open later: Proposals is its list", (await seen(p, ".pl3")) && !(await p.waitForTimeout(800), await p.locator(".pb-start").count()));
    await p.context().close();
  });
  // A slower machine: React may drop its first drawing of the page and start again. The company asked for is still there (it was lost in 1 tap of 3).
  await guard("the same tap on slower machines", async () => {
    const got: string[] = [];
    for (const rate of [1, 3, 5, 7, 3, 5]) {
      const p = await open("/?p=pipeline", 1280);
      await (await p.context().newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate });
      await p.click('text="Dunmere Freight" >> visible=true');
      await p.click('button:has-text("Start a proposal"):visible');
      got.push((await seen(p, ".pb-start", 10_000)) ? await company(p) : "the list");
      await p.context().close();
    }
    check("  on slower machines too, every time", got.every((x) => x === "Dunmere Freight"), got);
  });
  await guard("a won deal's company", async () => {
    const p = await open(`/?c=${encodeURIComponent(pubOf("c_ha"))}`, 1280);
    await p.click('button[aria-label*="More" i]:visible');
    await p.click('text="Write a proposal"');
    check("a company whose deal is Won: a renewal is asked about, never assumed", await seen(p, "#pb-renew-q"));
    await p.context().close();
  });
  await guard("the Evidence Bank's Use in a proposal", async () => {
    const p = await open("/?p=evidence", 1280);
    await p.click('button:has-text("proposal"):visible');
    check("a case study's use in a proposal opens the new builder and says the case is in it", (await seen(p, ".pb-start")) && (await seen(p, "text=Proof starts with the case you picked.", 4000)));
    await p.fill("#pb-co", "Millbrook AI");
    await p.fill(".pb-box textarea", CALL);
    await p.click(".pb-send");
    await seen(p, ".pb-two");
    const id = await p.evaluate(async () => (await (await fetch("/api/proposals3", { method: "POST", headers: { "content-type": "application/json" }, body: '{"op":"list"}' })).json()).rows[0].id);
    const v = await p.evaluate(async (x: string) => (await fetch(`/api/proposals3?id=${x}`)).json(), id);
    check("  and Proof holds that case, picked by the member", v.p3?.proof.length === 1 && v.p3.proof[0].id === "ev_forecast001", v.p3?.proof);
    await p.context().close();
    // The call has a draft already, made in another tab since this page loaded, and the member took Proof off it.
    gcalls = [{ ...GCALL, noteId: "not_twotabs0000001" }];
    const q = await open("/?p=evidence", 1280, true);
    await q.click('button:has-text("Use in proposal"):visible');
    await seen(q, ".pb-start");
    const other = await q.evaluate(async (text: string) => {
      const r = await (await fetch("/api/proposals/live", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "start3", text, kind: "granola", companyName: "Millbrook AI", manual: true, call: { recorder: "granola", id: "not_twotabs0000001" } }) })).text();
      return JSON.parse(r.split("\n").filter((l) => l.startsWith("data: ")).at(-1)!.slice(6)).result;
    }, CALL);
    await post3(q, { op: "patch", id: other.proposal.id, rev: other.proposal.rev, proof: [] });
    await q.click('.pb-chips button:has-text("Granola: Vera Tran")');
    await seen(q, ".pb-file");
    await q.fill("#pb-co", "Millbrook AI");
    await q.click(".pb-send");
    await seen(q, ".pb-two");
    const now = await q.evaluate(async (x: string) => (await fetch(`/api/proposals3?id=${x}`)).json(), other.proposal.id);
    check("  a call's draft made in another tab opens, says so, and its Proof is left as it was", (await q.locator("text=draft was there already").count()) > 0 && now.p3.proof.length === 0, now.p3?.proof);
    gcalls = [GCALL];
    await p.context().close();
  });
  for (const w of WIDTHS)
    await guard(`countersigning at ${w}`, async () => {
      const p = await open(`/?p=proposals&pr=${acceptedId}`, w);
      check(`an accepted proposal is countersigned where it opens, at ${w}`, (await seen(p, ".p3-acc")) && (await seen(p, '.p3-acc [data-section="countersign"] .btn', 6000)));
      await p.locator(".p3-line .now").scrollIntoViewIfNeeded();
      await shot(p, `accepted-${w}`);
      if (w === 390) {
        const tiny = await small(p, ".p3-one");
        check("  on a phone, nothing to tap is under 44px", !tiny.length, tiny);
        await p.context().close();
        // The signature doesn't load: said, with a way on.
        const q = await open("/?p=proposals", w);
        let down = true;
        await q.route("**/api/proposals", (r: any) => (down && /signature_get/.test(r.request().postData() ?? "") ? r.abort() : r.continue()));
        await q.goto(`${BASE}/?p=proposals&pr=${acceptedId}`);
        const card = q.locator('.p3-acc [data-section="countersign"]');
        check("  a signature that doesn't load says so, with Try again and no dead button", (await seen(q, "text=Your signature didn't load.")) && (await card.locator("button").count()) === 1 && (await card.locator("button").innerText()) === "Try again");
        await q.locator(".p3-line .now").scrollIntoViewIfNeeded();
        await shot(q, "signature-failed-390");
        down = false;
        await card.locator("button").click();
        check("  Try again brings it", await seen(q, '[data-section="countersign"] .ms-consent'));
        return q.context().close();
      }
      const box = p.locator('.p3-acc [data-section="countersign"]');
      check("  nothing is signed until the member agrees", await box.locator(".btn").last().isDisabled());
      await box.locator('.ms-consent input[type="checkbox"]').check();
      await box.locator(".btn").last().click();
      check("  signed: the contract is executed, on the screen", await seen(p, 'li.done b:has-text("Contract executed")'));
      check("  and the button is gone", (await p.locator('[data-section="countersign"]').count()) === 0);
      await shot(p, `countersigned-${w}`);
      const v = await p.evaluate(async (x: string) => (await fetch(`/api/proposals3?id=${x}`)).json(), acceptedId);
      check("  and kept: fully signed by both, once", v.state === "executed" && v.proposal.status === "signed", [v.state, v.proposal?.status]);
      check("  the audit trail says who countersigned, once", v.p3.audit.filter((e: any) => /^Jordan Reyes countersigned/.test(e.note)).length === 1 && (await p.locator('.p3-audit:has-text("Jordan Reyes countersigned")').count()) === 1, v.p3.audit.at(-1));
      await p.reload();
      check("  still so after a reload", await seen(p, 'li.done b:has-text("Contract executed")'));
      await p.context().close();
    });
  await stop();

  console.log("\nThe app, version 3 off");
  stop = await serve("off", {});
  await guard("off: a company's Write a proposal", async () => {
    const p = await companyDoor(1280);
    check("off: a company's Write a proposal opens the earlier start, never the new builder", (await seen(p, "text=New proposal from a call")) && !(await p.locator(".pb-start, .ui3.p3").count()));
    await shot(p, "off-company-1280");
    await p.context().close();
  });
  await stop();
  check("no page threw", !errors.length, errors);
  await browser.close();
}

await inProcess();
if (PORT) await inBrowser();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
