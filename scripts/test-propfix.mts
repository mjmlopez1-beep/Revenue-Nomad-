/**
 * Regression checks for the Proposals safety hotfix (propfix): every defect the diagnosis confirmed.
 *
 *   npx tsx scripts/test-propfix.mts
 *
 * In process on a made-up seed (Jordan Avery and Sam Okafor on Close, Fred Free after his trial),
 * made-up calls and a made-up past proposal (Brightwell Analytics, Priya Raman), a fake AI API and a
 * fake email API (fetch replaced). Nothing leaves the machine; no real call, transcript or member.
 *
 *  1. P0  AI drafting starts by itself for a member who already said yes; once (read once, charged
 *         once); a timeout with Retry; plain words when it is off or fails, the manual path kept.
 *  2. P0  The send gate: Merlin's placeholder text, an empty section, a "?" value, an item to confirm,
 *         a learned template's starter text, the template's old client, no price or $0, a bad signer
 *         email: each refused at the server (the app, the Contracts flow and the connector), said exactly.
 *  3. P0  RN_UI3 off: the start sheet closing as the proposal opens no longer sends it back to the list.
 *  4. P0  A template from an uploaded proposal never carries the old client: names, people, emails,
 *         phones, fees and dates become labelled blanks; a draft that still names them is refused.
 *  5.     Templates: Use opens one; saving says so; an oversize or image-only PDF gets plain words.
 *  6.     A fee the call stated is never replaced by Merlin's rate; one it can't read is left to confirm.
 *  7.     Make a template from one you've sent asks for the AI's OK; the server records only one given.
 *  8.     A term the call stated is never the template's default; one it can't read is left to confirm.
 */
import { yesNow } from "../lib/policy/yeses";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-propfix-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const root = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");

const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.propfix@example.com`, title, token: `tok-${id.slice(4)}-propfix` });
const members = [member("mem_jor", "Jordan Avery", "Fractional CFO"), member("mem_sam", "Sam Okafor", "Fractional CRO"), member("mem_fre", "Fred Free", "Fractional VP Sales")];
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(-60 * DAY),
    members,
    companies: [
      { id: "c_hal", fields: { name: "Halcyon Freight", website: "halcyonfreight.example", industry: "Freight & Trucking", employees: "201–500", revenue: "$20M–$50M", hq: "Denver, CO" } },
      { id: "c_lum", fields: { name: "Lumen Dental Group", website: "lumendental.example", industry: "Healthcare", employees: "201–500", revenue: "$20M–$50M", hq: "Columbus, OH" } },
    ],
    engagements: [],
    contacts: [],
  }),
);
const bill = (live: boolean) => ({ trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(live ? 400 * DAY : -9 * DAY) });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_hal.identity": ["mem_jor", "mem_sam"], "c_lum.identity": ["mem_jor", "mem_sam"] },
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_jor: { function: "Finance", title: "Fractional CFO", onboarded: true }, mem_sam: { function: "Sales", title: "Fractional CRO", onboarded: true }, mem_fre: { function: "Sales", onboarded: true } },
    billing: { members: { mem_jor: bill(true), mem_sam: bill(true), mem_fre: bill(false) }, events: [], payments: [], ended: [] },
    // Jordan said yes to Merlin's AI before; Sam never did.
    aiDrafts: { mem_jor: yesNow(Date.now() - 5 * DAY) },
    // An earlier proposal of Jordan's with a 3-month term: it never stands in for a term a call stated.
    proposals: [
      { id: "pr_old0000000001", memberId: "mem_jor", companyId: null, companyPub: null, companyName: "Larkspur Learning", templateId: "fractional-sales-leader", title: "Old one", blocks: [], fields: { "term.initialMonths": "3", "pricing.monthlyFee": "$30,000" }, sources: {}, notes: [], signerOnCall: null, signer: null, version: 1, createdAt: iso(-30 * DAY), updatedAt: iso(-30 * DAY), sends: [] },
    ],
  }),
);

import { BRIEF, CALL, LEARNED } from "./brain-fixture.mts";

const AI_BASE = "http://127.0.0.1:7062/fake-anthropic";
const MAIL = "http://127.0.0.1:9/fake-email";
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-propfix",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_propfix",
  STRIPE_WEBHOOK_SECRET: "whsec_test_propfix",
  STRIPE_PRICE_MONTH: "price_month_propfix",
  STRIPE_PRICE_YEAR: "price_year_propfix",
  RESEND_API_KEY: "test-key-propfix",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: MAIL,
  RN_AI_DRAFTS: "1",
  ANTHROPIC_API_KEY: "sk-ant-test-fake",
  RN_AI_MODEL: "model-from-the-env",
  RN_AI_TEST_BASE_URL: AI_BASE,
  RN_PROPOSALS2: "1",
  RN_UI2: "on",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_EMAIL_REPLY_TO", "RN_SEAL_KEY"]) delete process.env[k];

let aiCalls = 0;
let aiFail = 0;
const mails: { to: string; text: string }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(AI_BASE)) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    aiCalls++;
    if (aiFail) return aiFail--, new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "x" } }), { status: 500, headers: { "content-type": "application/json" } });
    const answer = /reusable template/.test(body.system) ? LEARNED : BRIEF;
    return new Response(JSON.stringify({ id: "msg_fake", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 4000, output_tokens: 1500 } }), { status: 200, headers: { "content-type": "application/json", "request-id": "req_fake" } });
  }
  if (url.startsWith("http://127.0.0.1:9/")) {
    try {
      const b = JSON.parse(String(init?.body ?? "{}"));
      mails.push({ to: Array.isArray(b.to) ? b.to[0] : b.to, text: String(b.text ?? "") });
    } catch {}
    return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  }
  return realFetch(input, init);
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error & { status?: number }) => `${e.status ?? ""} ${e.message}`.trim());

const T = await import("../lib/table.ts");
const Q = await import("../lib/proposals/quick.ts");
const S = await import("../lib/proposals/store.ts");
const L = await import("../lib/proposals/library.ts");
const SC = await import("../lib/proposals/sendCheck.ts");
const SB = await import("../lib/proposals/scrub.ts");
const MN = await import("../lib/proposals/mine.ts");
const LR = await import("../lib/proposals/learn.ts");
const TP = await import("../lib/proposals/templateParse.ts");
const SCALL = await import("../lib/proposals/startCall.ts");
const PG = await import("../app/post/proposalsPage/progress.ts");
const HS = await import("../app/post/proposalsPage/historyStep.ts");
const C = await import("../lib/mcp/proposals.ts");
const OL = await import("../lib/proposals/operatorLib.ts");
const JOR = members[0].token;
const SAM = members[1].token;
const HAL = (await S.listProposals(JOR)).proposals.length >= 0 ? "c_hal" : "";
const usage = async (id: string) => ((await T.loadState()).aiUsage?.[id]?.log ?? []).length;
const signer = { name: "Hannah Bright", email: "hannah@lumendental.example", title: "CEO" };
/** A proposal ready to go, but for what each check breaks. */
const ready = (more: { title: string; body: string; blockId?: string }[] = []) => [
  { id: "c1", blockId: "cover", title: "Cover", body: "A finance lead for Lumen Dental Group\nPrepared for Hannah Bright, CEO" },
  { id: "c2", blockId: "what_we_heard", title: "What I heard", body: "- Month-end close takes twenty-five days\n- The bank wants a thirteen-week cash flow" },
  { id: "c3", blockId: "investment", title: "Investment", body: "$14,000 a month for 2 days a week." },
  ...more.map((m, i) => ({ id: `m${i}`, blockId: m.blockId ?? "custom", title: m.title, body: m.body })),
];
const draft = async (blocks: ReturnType<typeof ready>, fields: Record<string, string> = {}, tok = JOR) => S.createProposal(tok, { companyName: "Lumen Dental Group", title: "Finance lead", blocks, fields, signer }, "https://post.example.com");

/* ---------- 1. AI drafting starts by itself, once ---------- */
console.log("1. Merlin's AI starts by itself for a member who said yes, once");
{
  check("the editor starts the reading on open when the tap's state is ready (it no longer waits for Read the call)", PG.aiStartNow({ v2: true, readOnly: false, started: false, launchState: "ready", blocks: [] }));
  check("  and on a reopen still showing Merlin's reading line", PG.aiStartNow({ v2: true, readOnly: false, started: false, launchState: null, blocks: [{ body: SC.HEARD_WAIT }] }));
  check("  never without the member's OK, read only, or twice", !PG.aiStartNow({ v2: true, readOnly: false, started: false, launchState: "consent", blocks: [] }) && !PG.aiStartNow({ v2: true, readOnly: true, started: false, launchState: "ready", blocks: [] }) && !PG.aiStartNow({ v2: true, readOnly: false, started: true, launchState: "ready", blocks: [] }));
  const ed = src("app/post/Proposals.tsx");
  check("the editor's open runs it (useEffect -> aiStartNow -> runSections)", /useEffect\(\(\) => \{\s*if \(!aiStartNow\(\{[\s\S]{0,400}void runSections\(\);/.test(ed));
  check("a timeout with Retry: the job stopped after AI_TIMEOUT_MS, said plainly, Try again", PG.AI_TIMEOUT_MS >= 60_000 && /setTimeout\(\(\) => \{[\s\S]{0,200}live\.cancel\(\)[\s\S]{0,200}taking too long[\s\S]{0,80}retry: true[\s\S]{0,40}AI_TIMEOUT_MS/.test(ed));
  check("AI drafting off: said so, and writing the sections yourself works", /Merlin is off for drafting today\. Paste your notes and fill in each section yourself\./.test(ed));

  const r = await Q.quickProposal(JOR, { transcript: CALL, companyName: "Halcyon Freight" });
  check("a member who said yes: the tap's state is ready, What I heard waits for the reading", r.ai.state === "ready" && r.proposal.blocks.some((b) => b.body === SC.HEARD_WAIT));
  const a0 = aiCalls;
  const u0 = await usage("mem_jor");
  const first = await Q.writeSections(JOR, r.proposal.id, {});
  check("the reading runs and is charged once", first.ai.ran && aiCalls === a0 + 1 && (await usage("mem_jor")) === u0 + 1);
  const again = await Q.writeSections(JOR, r.proposal.id, {});
  check("a second start (a double open, a Retry) writes from the same brief: no new request, nothing charged", again.ai.ran && aiCalls === a0 + 1 && (await usage("mem_jor")) === u0 + 1 && again.sections.length === first.sections.length);

  const r2 = await Q.quickProposal(JOR, { transcript: CALL.replace("Halcyon Freight go-to-market", "Second call"), companyName: "Halcyon Freight" });
  aiFail = 2;
  const u1 = await usage("mem_jor");
  const failed = await Q.writeSections(JOR, r2.proposal.id, {});
  check("the AI fails: said plainly with Try again, nothing charged", !failed.ai.ran && failed.ai.miss?.code === "failed" && failed.ai.retry && (await usage("mem_jor")) === u1);
  aiFail = 0;
  delete process.env.RN_AI_DRAFTS;
  const off = await Q.quickProposal(JOR, { transcript: CALL, companyName: "Halcyon Freight" });
  const offOut = await Q.writeSections(JOR, off.proposal.id, {});
  process.env.RN_AI_DRAFTS = "1";
  check("AI off in config: the state says off, What I heard asks the member, the pass says why", off.ai.state === "off" && off.proposal.blocks.some((b) => b.body === SC.HEARD_MISS) && offOut.ai.miss?.code === "off");
  const sam = await Q.quickProposal(SAM, { transcript: CALL, companyName: "Halcyon Freight" });
  check("a member who never said yes is asked first (no reading starts by itself)", sam.ai.state === "consent" && !PG.aiStartNow({ v2: true, readOnly: false, started: false, launchState: sam.ai.state, blocks: sam.proposal.blocks }) && /428/.test((await refused(Q.writeSections(SAM, sam.proposal.id, {}))) ?? ""));
}

/* ---------- 2. the send gate ---------- */
console.log("\n2. Nothing broken goes to a client");
{
  const BASE = "https://post.example.com";
  const m0 = mails.length;
  const cases: [string, ReturnType<typeof ready>, Record<string, string>, RegExp][] = [
    ["Merlin's reading line left in", ready([{ title: "What I heard", body: SC.HEARD_WAIT }]), {}, /placeholder words/],
    ["Merlin's could-not-read line left in", ready([{ title: "Notes", body: SC.HEARD_MISS }]), {}, /placeholder words/],
    ["an empty section", ready([{ title: "Why now", body: "   " }]), {}, /Why now is empty/],
    ['a "?" value (The math\'s bridge)', ready([{ title: "The math: show the bridge", body: "We build it from your own numbers.\nBookings goal: ?\nMeeting rate: ?", blockId: "the_math" }]), {}, /left as "\?"/],
    ["an item marked to confirm", ready([{ title: "Terms", body: "First term: six months (to confirm)." }]), {}, /marked to confirm/],
    ["TBD", ready([{ title: "Start", body: "We start on TBD." }]), {}, /marked to confirm/],
  ];
  for (const [what, blocks, fields, want] of cases) {
    const p = await draft(blocks, fields);
    const e = await refused(S.sendProposal(JOR, p.id, {}, BASE));
    check(`refused at the server: ${what}, said which section`, !!e && want.test(e), e);
  }
  const noPrice = await draft([ready()[0], ready()[1]]);
  check("refused: no price anywhere", /no price in it yet/.test((await refused(S.sendProposal(JOR, noPrice.id, {}, BASE))) ?? ""));
  const zero = await draft([ready()[0], ready()[1], { id: "z", blockId: "investment", title: "Investment", body: "{{pricing.monthlyFee}} a month." }], { "pricing.monthlyFee": "$0" });
  check("refused: a price of $0", /price is \$0/.test((await refused(S.sendProposal(JOR, zero.id, {}, BASE))) ?? ""));
  const ok = await draft(ready());
  check("refused: a signer email that isn't one (the existing check, kept)", /email of the person who signs/.test((await refused(S.sendProposal(JOR, ok.id, { signer: { name: "Hannah Bright", email: "hannah@lumen" } }, BASE))) ?? ""));
  check("  and the pure check says so too", SC.sendProblems({ blocks: ok.blocks, fields: ok.fields, version: 1, signer: { name: "H", email: "not-an-email" } }).some((x) => x.kind === "signer"));
  check("  and with no signer email at all", SC.sendProblems({ blocks: ok.blocks, fields: ok.fields, version: 1, signer: null }).some((x) => x.kind === "signer" && /Add the email/.test(x.message)));
  check("blanks still refused first, as before", /Fill the/.test((await refused(S.sendProposal(JOR, (await draft(ready([{ title: "Start", body: "We start {{start.date}}." }]))).id, {}, BASE))) ?? ""));
  check("nothing above reached anyone", mails.length === m0, mails.slice(m0).map((m) => m.to));
  // The connector: the same gate, and its preview says what to fix.
  const ctx = { member: (await T.memberForToken(JOR))!, origin: BASE };
  const stuck = await draft(ready([{ title: "What I heard", body: SC.HEARD_WAIT }]));
  const ask = await C.sendForSignature(ctx, { proposal_id: stuck.id });
  check("send_proposal_for_signature without confirm lists what to fix, nothing sent", ask.confirmed === false && /placeholder words/.test(JSON.stringify((ask as { to_fix_first?: string[] }).to_fix_first)) && /can't go out yet/.test(String(ask.message)));
  check("  with confirm: refused at the server", /placeholder words/.test((await refused(C.sendForSignature(ctx, { proposal_id: stuck.id, confirm: true }))) ?? ""));
  check("  nothing sent", mails.length === m0);
  const sent = await S.sendProposal(JOR, ok.id, {}, BASE);
  check("a proposal with nothing broken still goes out (one email, to the signer)", sent.proposal.status === "sent" && mails.length === m0 + 1 && mails[m0].to === signer.email);
  check("the editor shows each problem as a chip and checks before the Send sheet", /data-fix=\{x\.kind\}/.test(src("app/post/Proposals.tsx")) && /const stop = sendProblems\(p\)/.test(src("app/post/Proposals.tsx")));
  check("the Contracts flow's proposal send goes through the same server send", /papi<\{ message: string \}>\(\{ op: "send"/.test(src("app/post/contracts/SendSheet.tsx")));
  check("the old checks stay: options and add-ons named and priced", /Give option \$\{i \+ 1\} a name first/.test(src("lib/proposals/store.ts")) && /Fill the \$\{blanks\.length === 1/.test(src("lib/proposals/store.ts")));
  check("a question in a Questions section is not a \"?\" value", SC.sendProblems({ blocks: [...ok.blocks, { id: "q", blockId: "questions", title: "Questions", body: "- Does this plan fit your planning calendar?" }], fields: ok.fields, version: 1, signer }).length === 0);
  check("standing words with \"to confirm priorities\" are not an item to confirm", SC.sendProblems({ blocks: [...ok.blocks, { id: "g", blockId: "governance", title: "Governance", body: "A committee meets every two weeks to confirm priorities and review progress." }], fields: ok.fields, version: 1, signer }).length === 0);
}

/* ---------- 3. RN_UI3 off: the draft button no longer lands back on the list ---------- */
console.log("\n3. The start sheet closing as the proposal opens");
{
  // A model of the browser's history, the sheet (ui.tsx Sheet: its entry, its cleanup) and Proposals' screen change.
  const run = (step: (st: Record<string, unknown>, deeper: boolean) => { op: string; state?: Record<string, unknown> }) => {
    const stack: { url: string; state: Record<string, unknown> }[] = [{ url: "/?p=proposals", state: {} }];
    let at = 0;
    let openId: string | null = null;
    const top = () => stack[at];
    // The paste sheet opens: its entry on top, the same address.
    stack.push({ url: top().url, state: { ...top().state, tpSheet: "s1" } }), (at = 1);
    // Draft: the proposal opens (Proposals' effect), then the sheet's cleanup runs.
    openId = "pr_1";
    const s = step(top().state, true);
    if (s.op === "push") stack.splice(at + 1), stack.push({ url: "/?p=proposals&pr=pr_1", state: s.state! }), (at = stack.length - 1);
    else if (s.op === "replace") stack[at] = { url: "/?p=proposals&pr=pr_1", state: s.state! };
    if (top().state.tpSheet === "s1") {
      at--; // history.back(), and its popstate: the address says which screen
      openId = /pr=([^&]+)/.exec(top().url)?.[1] ?? null;
    }
    // Then Back from the proposal.
    const back = at > 0 ? stack[at - 1].url : null;
    return { openId, url: top().url, back };
  };
  const before = run((st, deeper) => (deeper && !st.prSub ? { op: "push", state: { ...st, prSub: true } } : { op: "replace", state: st }));
  check("before: the open went back to the list (the 3 in 3 dead end, reproduced)", before.openId === null && before.url === "/?p=proposals");
  const after = run(HS.historyStep);
  check("after: the proposal stays open at its own address", after.openId === "pr_1" && after.url === "/?p=proposals&pr=pr_1", after);
  check("  and Back from it returns to the list", after.back === "/?p=proposals");
  check("with no sheet open, a screen still gets its own entry (push), and leaving goes back", HS.historyStep({}, true).op === "push" && HS.historyStep({ prSub: true }, false).op === "back");
  check("Proposals uses the step", /historyStep\(st, deeper\)/.test(src("app/post/Proposals.tsx")));
}

/* ---------- 4. a template never carries the old client ---------- */
console.log("\n4. A template from an uploaded proposal never carries the old client");
const OLD = `# Fractional Finance Proposal

Prepared for Priya Raman, CEO, Brightwell Analytics · Prepared by Jordan Avery · October 14, 2026

## Executive Summary
Brightwell has grown to $9.2M ARR. Priya asked for a plan the board can trust. Reach Priya at priya@brightwell.example or 614-555-0142.

## Investment
Monthly retainer: $12,500 a month for two days a week. Diagnostic: $15,000 fixed.

## Next Steps
Sign by November 2, 2026 and we start November 9, 2026.
`;
let tplId = "";
{
  const t = await MN.uploadTemplate(JOR, "brightwell.md", Buffer.from(OLD));
  tplId = t.id;
  const all = JSON.stringify(t);
  check("uploaded: no old company, people, email, phone, fee or date kept in its text", !/Brightwell|Priya|priya@|614-555|\$12,500|\$15,000|\$9\.2M|October 14|November 2|November 9/.test(JSON.stringify(t.blocks)) && !/Brightwell|Priya/.test(t.title), t.blocks);
  check("  each in its place a labelled blank", /\{\{client\.companyName\}\}/.test(all) && /\{\{client\.signerName\}\}/.test(all) && /\{\{client\.signerEmail\}\}/.test(all) && /\{\{client\.phone\}\}/.test(all) && /\{\{pricing\.monthlyFee\}\} a month/.test(all) && /\{\{template\.amount\d\}\}/.test(all) && /\{\{template\.date\d\}\}/.test(all));
  check("  the blanks read as words to the member", L.fieldLabel("template.amount2") === "Amount 2 from your template" && L.fieldLabel("template.date1") === "Date 1 from your template" && L.fieldLabel("client.phone") === "Phone");
  check("  the old client kept with it for the guard", (t.source?.names ?? []).includes("Brightwell Analytics") && (t.source?.names ?? []).includes("Brightwell") && (t.source?.names ?? []).includes("Priya Raman"));
  const q = await Q.quickProposal(JOR, { companyName: "Lumen Dental Group", templateId: t.id });
  check("a proposal from it for a new client names only the new client", !/Brightwell|Priya/.test(JSON.stringify(q.proposal.blocks) + q.proposal.title) && /\{\{client\.companyName\}\}/.test(JSON.stringify(q.proposal.blocks)));
  // A template saved before this fix (no source kept) is cleaned as it is used.
  await T.tableInternals.mutate((s) => {
    s.myTemplates!.mem_jor.push({ id: "mt_legacy000001", title: "Proposal for Brightwell Analytics", fileName: "old.docx", kind: "docx", blocks: [{ blockId: "cover", title: "Cover", body: "Prepared for Priya Raman, CEO, Brightwell Analytics" }, { blockId: "investment", title: "Investment", body: "$12,500 a month." }], createdAt: iso(-DAY) });
  });
  const leg = await S.createProposal(JOR, { templateId: "mt_legacy000001", companyName: "Lumen Dental Group" });
  check("a template saved before the fix is cleaned as it is used", !/Brightwell|Priya|\$12,500/.test(JSON.stringify(leg.blocks) + leg.title), [leg.title, leg.blocks]);
  // The guard at fill time: a template whose text still names its old client is refused, said which.
  await T.tableInternals.mutate((s) => {
    s.myTemplates!.mem_jor.push({ id: "mt_dirty0000001", title: "Finance proposal", fileName: "dirty.docx", kind: "docx", blocks: [{ blockId: "custom", title: "Summary", body: "Brightwell needs a forecast." }], createdAt: iso(-DAY), source: { names: ["Brightwell"] } });
  });
  const guard = await refused(S.createProposal(JOR, { templateId: "mt_dirty0000001", companyName: "Lumen Dental Group" }));
  check("fill time: a draft that still names the template's old client is refused", /still names Brightwell/.test(guard ?? ""), guard);
  check("  the quick start too", /still names Brightwell/.test((await refused(Q.quickProposal(JOR, { companyName: "Lumen Dental Group", templateId: "mt_dirty0000001" }))) ?? ""));
  const sw = await Q.quickProposal(JOR, { companyName: "Lumen Dental Group" });
  check("  and switching a draft to it, nothing changed", /still names Brightwell/.test((await refused(Q.retemplate(JOR, sw.proposal.id, { templateId: "mt_dirty0000001" }))) ?? "") && (await S.getProposal(JOR, sw.proposal.id)).templateId === sw.proposal.templateId);
  check("  a proposal for that same client again is not refused", !(await refused(S.createProposal(JOR, { templateId: "mt_dirty0000001", companyName: "Brightwell" }))));
  check("the send gate also refuses the old client's name typed back in", SC.sendProblems({ blocks: [{ id: "a", blockId: "investment", title: "Investment", body: "$9,000 a month, as Brightwell agreed." }], fields: {}, version: 1, signer }, { oldNames: ["Brightwell"], clientName: "Lumen Dental Group" }).some((x) => x.kind === "oldclient"));
  const learned = { title: "Brightwell proposal", sections: [{ title: "About Brightwell", blockId: "custom", purpose: "", body: "Priya Raman runs Brightwell. Fee: $12,500 a month." }], agreement: [], voice: {}, files: ["b.pdf"], source: ["Brightwell", "Priya Raman"] };
  const saved = await LR.saveLearned(JOR, learned);
  check("a learned template is cleaned again as saved, its old client kept for the guard", !/Brightwell|Priya|\$12,500/.test(JSON.stringify(saved[0].blocks)) && (saved[0].source?.names ?? []).includes("Brightwell"));
  const K = await import("../lib/proposals/kit.ts");
  const kit = await K.proposalKit(JOR, { templateId: "mt_legacy000001", companyName: "Lumen Dental Group" });
  check("the kit for a template (the connector's drafts) carries it cleaned", !/Brightwell|Priya|\$12,500/.test(JSON.stringify(kit.template)), kit.template);
  const D = SB.scrubTemplate("Northwind SOW", [{ title: "Background", body: "Northwind grew fast." }]);
  check("a title named for the client (Northwind SOW) is read as the client", D.names.includes("Northwind") && D.sections[0].body === "{{client.companyName}} grew fast.");
}

/* ---------- 5. templates: open and use, saving says so, plain words for a PDF ---------- */
console.log("\n5. Templates");
{
  const ed = src("app/post/Proposals.tsx");
  check("each template in the list has Use, which opens a new proposal from it", /aria-label=\{`Start a proposal from \$\{t\.title\}`\}/.test(ed) && /onUse=\{startFromTemplate\}/.test(ed) && /op: "quick", templateId/.test(ed));
  const q = await Q.quickProposal(JOR, { templateId: tplId });
  check("  what Use asks the server for opens a proposal in that template", q.proposal.templateId === tplId && q.proposal.blocks.length > 0);
  check("Merlin's own templates are listed with Use too (the sheet said they were there)", /Merlin&#39;s templates/.test(ed) && /ours\.map/.test(ed));
  const t1 = await Q.quickProposal(JOR, { companyName: "Lumen Dental Group", templateId: "fractional-sales-leader" });
  const t2 = await Q.retemplate(JOR, t1.proposal.id, { templateId: tplId });
  check("switching template: the title it gave follows the new one (never the old template's)", t1.proposal.title !== t2.title && t2.title.endsWith("for Lumen Dental Group") && !/Brightwell/.test(t2.title), [t1.proposal.title, t2.title]);
  await S.updateProposal(JOR, t2.id, { title: "My own title" });
  check("  a title the member wrote stays", (await Q.retemplate(JOR, t2.id, { templateId: "fractional-sales-leader" })).title === "My own title");
  check("saving a learned template says so", /Saved \$\{ts\[0\]\.title\} to your templates\./.test(ed));
  const PS = src("app/post/ProposalStart.tsx");
  const big = await import("../app/post/ProposalStart.tsx").catch(() => null);
  const words = big ? big.tooBigWords(8.7 * 1024 * 1024) : "";
  check("an 8.7 MB file: said with its size and the limit, before any upload", /^That file is 8\.7 MB\. The most Merlin reads is 5 MB\./.test(words) && /if \(f\.size > TEMPLATE_LIMIT_BYTES\) return \{ error: tooBigWords/.test(PS), words);
  check("  a 413 from anywhere still reads as the size, never a raw error", /r\.status === 413\) return \{ error:/.test(PS) && /TOO_BIG, 413/.test(src("app/api/proposals/template/route.ts")) && /over 5 MB, the most Merlin reads/.test(TP.TOO_BIG));
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawRectangle({ x: 50, y: 50, width: 200, height: 100 });
  const imgPdf = Buffer.from(await doc.save());
  check("an image-only PDF: \"this PDF is images only, we can't read its text\"", /images only, so Merlin can't read its text/.test((await refused(TP.parseTemplateFile("deck.pdf", imgPdf))) ?? ""));
  check("  through the upload too, in words", /images only/.test((await refused(MN.uploadTemplate(JOR, "deck.pdf", imgPdf))) ?? ""));
  aiFail = 2;
  const learnErr = await LR.learnTemplate(JOR, [{ name: "deck.pdf", bytes: imgPdf }], {}).then(() => null, (e: Error & { status?: number }) => e);
  aiFail = 0;
  check("Make a template from an image-only PDF when the AI fails: plain words, never a 5xx", !!learnErr && (learnErr.status ?? 400) < 500 && /images only/.test(learnErr.message), learnErr && { s: learnErr.status, m: learnErr.message });
}

/* ---------- 6. a fee the call stated is never Merlin's rate ---------- */
console.log("\n6. The fee the call stated");
const CFO = `Date: November 24, 2026
Jordan Avery: Thanks for the time, Hannah. Tell me about the close and the bank.
Hannah Bright: Month-end close takes twenty-five days and the bank wants a thirteen-week cash flow.
Jordan Avery: Two days a week is fourteen thousand a month. One and a half days is ten thousand five hundred. Six-month initial term, then month to month with thirty days' notice.
Hannah Bright: That works for us. Send it over.`;
{
  const r = await Q.quickProposal(JOR, { transcript: CFO, companyId: "c_lum", rate: { fee: 12000, allocation: "" } });
  const p = r.proposal;
  check("said in words and not read: the fee is left to confirm, never Merlin's $12,000", !p.fields["pricing.monthlyFee"] && !JSON.stringify(p.blocks).includes("12,000") && L.blanksOf(p.blocks, L.docFields(p)).includes("pricing.monthlyFee"), p.fields["pricing.monthlyFee"]);
  check("  the member is told, privately", p.notes.some((n) => n.key === "confirm.fee" && /Type the fee you agreed/.test(n.text)));
  check("  and it can't be sent until they do", /Fill the/.test((await refused(S.sendProposal(JOR, p.id, { signer }, "https://post.example.com"))) ?? ""));
  const d = await Q.quickProposal(JOR, { transcript: CFO.replace("fourteen thousand a month", "$14,000 a month"), companyId: "c_lum", rate: { fee: 12000, allocation: "" } });
  check("said in digits: the call's $14,000, marked as the call's, never the rate's $12,000", d.proposal.fields["pricing.monthlyFee"] === "$14,000" && d.proposal.sources["pricing.monthlyFee"] === "call", [d.proposal.fields["pricing.monthlyFee"], d.proposal.sources["pricing.monthlyFee"]]);
  const co = await Q.quickProposal(JOR, { companyId: "c_hal", rate: { fee: 12000, allocation: "" } });
  check("a company tap with no call still starts from Merlin's rate, as designed", co.proposal.fields["pricing.monthlyFee"] === "$12,000" && co.proposal.sources["pricing.monthlyFee"] === "rate");
  check("the rail's days never set a call proposal's fee from the rate", !PG.rateMayFill(d.proposal) && !PG.rateMayFill(p) && PG.rateMayFill(co.proposal));
  check("the editor's reading never prices the fee with the rate", !/proposalRate\(/.test(src("app/post/Proposals.tsx").match(/const runSections = [\s\S]*?\n {2}\};/)?.[0] ?? "proposalRate("));
  check("statedTerms: a fee in words is a fee; small talk is not", SCALL.statedTerms("Two days a week is fourteen thousand a month.").fee && !SCALL.statedTerms("We have fourteen offices now.").fee);
}

/* ---------- 7. Make a template asks for the AI's OK ---------- */
console.log("\n7. Make a template from one you've sent");
{
  const md = { name: "past.md", bytes: Buffer.from("# Proposal\n\n## Approach\nWe start with the numbers.\n\n## Fees\n$9,000 a month.\n") };
  const a0 = aiCalls;
  const r = await LR.learnTemplate(SAM, [md], {});
  const st = await T.loadState();
  check("without the member's OK: no consent recorded, no AI request, headings only, said why", !st.aiDrafts?.mem_sam && aiCalls === a0 && r.by === "rules" && /needs your OK/.test(r.note ?? ""));
  const r2 = await LR.learnTemplate(SAM, [md], { agree: true });
  check("with the OK the member gave: recorded, read by the AI", !!(await T.loadState()).aiDrafts?.mem_sam && r2.by === "ai" && aiCalls === a0 + 1);
  const LT = src("app/post/proposalsPage/LearnTemplate.tsx");
  const LTM = await import("../app/post/proposalsPage/LearnTemplate.tsx");
  check("the app sends the OK only when the member ticked it (never agree: true by default)", !/agree: true \}\)/.test(LT.replace("...(agreeNow ? { agree: true } : {})", "")) && !("agree" in LTM.learnBody([], false)) && LTM.learnBody([], true).agree === true && /learnBody\(files, !aiAgreed && agree\)/.test(LT) && /type="checkbox" checked=\{agree\}/.test(LT));
  check("  both homes tell it whether the member said yes before", /LearnTemplate aiAgreed=\{data\.aiAgreed\}/.test(src("app/post/proposalsPage/Home2.tsx")) && /LearnTemplate aiAgreed=\{data\.aiAgreed\}/.test(src("app/post/ui3/work/proposals/ProposalsHome.tsx")));
}

/* ---------- 8. a term the call stated is never the template's default ---------- */
console.log("\n8. The term the call stated");
{
  const r = await Q.quickProposal(JOR, { transcript: CFO, companyId: "c_lum" });
  check("\"Six-month initial term\": 6 months, not the template's 3 or the last proposal's 3", r.proposal.fields["term.initialMonths"] === "6", r.proposal.fields["term.initialMonths"]);
  const vague = await Q.quickProposal(JOR, { transcript: CFO.replace("Six-month initial term, then month to month with thirty days' notice.", "The initial term is something we can settle next week."), companyId: "c_lum", templateId: OL.SENIOR_OPERATOR });
  check("a term talked about but not readable: left to confirm, never the default or the last proposal's", !vague.proposal.fields["term.initialMonths"] && vague.proposal.notes.some((n) => n.key === "confirm.term") && L.blanksOf(vague.proposal.blocks, L.docFields(vague.proposal)).includes("term.initialMonths"), [vague.proposal.fields["term.initialMonths"], vague.proposal.notes, L.blanksOf(vague.proposal.blocks, L.docFields(vague.proposal))]);
  const none = await Q.quickProposal(JOR, { transcript: CFO.replace("Six-month initial term, then month to month with thirty days' notice.", "Let's talk soon."), companyId: "c_lum" });
  check("no term said at all: the standing term as before", none.proposal.fields["term.initialMonths"] === "3");
  check("readTerms reads \"six-month initial term\"", SCALL.readTerms("We'd do a six-month initial term.").fields["term.initialMonths"] === "6");
}

/* ---------- copy ---------- */
console.log("\nCopy");
{
  const files = ["lib/proposals/sendCheck.ts", "lib/proposals/scrub.ts", "app/post/proposalsPage/progress.ts", "app/post/proposalsPage/historyStep.ts", "app/post/proposalsPage/LearnTemplate.tsx", "app/post/ProposalStart.tsx", "lib/proposals/templateParse.ts"];
  check("no em dashes in the new words", files.every((f) => !src(f).includes("—")));
  // The line beside a yes says who gets the words (Dec 28, 2026): "to Anthropic to write", and nowhere else.
  check("Merlin's AI, never a model's name, in what the member reads", files.every((f) => !/\b(Claude|Anthropic|GPT)\b/.test(src(f).replace(/^\s*(\/\/|\*).*$/gm, "").replace(/ to Anthropic(?= to (write|learn|make) )/g, ""))));
}

void HAL;
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
