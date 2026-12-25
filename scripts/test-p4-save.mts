/**
 * Proposals save whole, or not at all (lib/proposals/store.ts, quick.ts, p3/server.ts).
 *
 *   npx tsx scripts/test-p4-save.mts
 *
 * In process on a made-up seed (Jordan Reyes, a fractional CRO; Sam Okafor), with a fake AI API and
 * a fake email API (fetch replaced). Nothing leaves the machine.
 *
 *  1. A stop between any two saves leaves nothing, or a whole proposal: never one that says it is "being built".
 *  2. What a proposal is saved with is what it was: company, cases, pitch, signer, the count, the bank's Used in.
 *  3. No request can hand createProposal a page of its own.
 *  4. A second tap on Sign shows the signed page: nothing recorded, moved or emailed again.
 *  5. One call, one draft: two at once and one after the other, the quick start and the rebuilt one.
 *  6. Who was on the call fills in the signer only when one outside person was.
 *  7. A build that fails leaves the outline, or the page, exactly as it was, and says what to do.
 *  8. The outline and the page change together: no words lost or moved, by the cases and by a random walk.
 *  9. Terms follow the fees while they are Merlin's own words; the member's stay, and a difference stops Share.
 * 10. What Merlin's answer makes up (a number, a name, a quote, a claim) is flagged and stops Share; what is on file, or typed, isn't.
 * 11. Pricing options, titles and refused figures in Merlin's words: checked, and never on trust.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-p4-save-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.p3@reyesandco.example`, title, token: `tok-${id.slice(4)}-p3` });
const members = [member("mem_jor", "Jordan Reyes", "Fractional CRO"), { ...member("mem_sam", "Sam Okafor", "Fractional CFO"), email: "sam.p3@okafor.example" }];
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(-60 * DAY),
    members,
    companies: [
      { id: "c_ald", fields: { name: "Alderbrook Labs", website: "alderbrooklabs.example", industry: "Software", employees: "201–500", revenue: "$20M–$50M", hq: "Austin, TX" } },
      { id: "c_bir", fields: { name: "Birchwell Software", website: "birchwell.example", industry: "Software", employees: "201–500", revenue: "$20M–$50M", hq: "Denver, CO" } },
    ],
    engagements: [],
    contacts: [],
  }),
);
const bill = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(400 * DAY) };
const ecase = (id: string, o: Record<string, unknown>) => ({ id, status: "ready", clientNamed: false, clientLabel: "A software company, $20M to $50M", title: "", role: "Fractional CRO", fn: "Sales", start: "2025-01", end: "2025-09", hours: "20", size: "201–500", revenue: "$20M–$50M", motion: "Sales-led", industry: "Software", soldTo: "Finance teams", problems: [], workType: [], outcomes: [], workedWith: [], answers: { problem: "", did: "", numbers: "" }, text: "", textBy: "member", showOnCard: false, usedIn: [], createdAt: iso(-30 * DAY), updatedAt: iso(-20 * DAY), ...o });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_ald.identity": ["mem_jor", "mem_sam"], "c_bir.identity": ["mem_jor"] },
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_jor: { function: "Sales", title: "Fractional CRO", onboarded: true }, mem_sam: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_jor: bill, mem_sam: bill }, events: [], payments: [], ended: [] },
    aiDrafts: { mem_jor: iso(-5 * DAY) },
    pipeline: { mem_jor: { entries: [{ id: "pe_1", companyId: "c_ald", stage: "meeting", pitch: "Interim head of sales", value: { amount: 9000, by: "you" }, to: {}, dates: { meeting: iso(-3 * DAY) }, via: { meeting: "you" }, log: [], createdAt: iso(-9 * DAY), updatedAt: iso(-3 * DAY) }] } },
    evidence: { mem_jor: [ecase("ev_forecast001", { title: "Forecast the board could trust", clientName: "Kestrel Bio", problems: ["Forecast accuracy"], outcomes: [{ k: "Forecast miss", before: "31%", after: "8%" }], text: "The forecast missed every quarter and pipeline reviews ran on instinct. I rebuilt the pipeline review and the forecast call, and coached the managers weekly. The forecast miss went from 31% to 8% in two quarters." }), ecase("ev_harbor00002", { title: "Referral desk rebuilt", clientNamed: true, clientName: "Harborline Data", clientLabel: "A health group", industry: "Healthcare", size: "51–200", revenue: "$5M–$10M", motion: "Channel", soldTo: "Patients", text: "Referral intake at Harborline Data was on paper. I moved it to one queue with a daily huddle, and answers the same day went from 40% to 95%." })] },
  }),
);

const AI_BASE = "http://127.0.0.1:7063/fake-anthropic";
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-p4-save",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_BRAND_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_p4",
  STRIPE_WEBHOOK_SECRET: "whsec_test_p4",
  STRIPE_PRICE_MONTH: "price_month_p4",
  STRIPE_PRICE_YEAR: "price_year_p4",
  RESEND_API_KEY: "test-key-p4",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
  RN_AI_DRAFTS: "1",
  ANTHROPIC_API_KEY: "sk-ant-test-fake",
  RN_AI_MODEL: "model-from-the-env",
  RN_AI_TEST_BASE_URL: AI_BASE,
  RN_UI2: "on",
  RN_CONTRACTS2: "1",
  RN_PROPOSALS: "on",
  RN_PROPOSALS2: "1",
  RN_PROPOSALS3: "1",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_EMAIL_REPLY_TO", "RN_SEAL_KEY", "RN_ADMIN_EMAILS", "RN_SEND"]) delete process.env[k];

const CALL = `[00:01:10] Marcus Bell: Thanks for making time, Jordan. Vera Tran, our CEO, signs anything like this, vera@alderbrooklabs.example. She could not join today.
[00:04:18] Marcus Bell: We hired eight account executives this year and bookings did not move.
[00:09:51] Marcus Bell: Every quarter the forecast is a guess until week ten, and pipeline reviews run on instinct.
[00:12:40] Jordan Reyes: My fee is eighteen thousand five hundred a month.
[00:13:30] Marcus Bell: A six-month term to start works, with thirty days notice either way.`;
/** The same talk with nobody named as the signer, and no address in it. */
const PLAIN = `Them: We hired eight account executives this year and bookings did not move.
Them: Every quarter the forecast is a guess until week ten.
Me: My fee is eighteen thousand five hundred a month, for a six-month term, with thirty days notice either way.`;
const OUTLINE = {
  title: "Fractional CRO for Alderbrook Labs",
  role: "",
  company: "Alderbrook Labs",
  signer: { name: "Vera Tran", title: "CEO", email: "vera@alderbrooklabs.example" },
  start: "",
  days_a_week: "",
  term_months: 6,
  notice_days: 30,
  sections: [
    { kind: "cover", title: "Cover", line: "A forecast you can call." },
    { kind: "heard", title: "What we heard", line: "Eight new reps, the same bookings." },
    { kind: "plan", title: "30/60/90 plan", line: "Diagnose, rebuild the review, coach." },
  ],
  money_rows: [{ label: "Monthly retainer", amount: 18500, cadence: "monthly", from_month: 0, to_month: 0, optional: false, default_on: false, credit: false, said_at: "00:12:40" }],
  quotes: [{ at: "09:51", who: "Marcus Bell", text: "Every quarter the forecast is a guess until week ten" }],
};
const page = (plan = "- Days 1 to 30: diagnose") => ({
  blocks: [
    { block_id: "cover", title: "Cover", body: "For Vera Tran.", heading: "A forecast you can call.", quotes: [] },
    { block_id: "heard", title: "What we heard", body: "The team hired eight account executives this year, and bookings did not move.", heading: "Eight new reps, the same bookings.", quotes: [{ text: "Every quarter the forecast is a guess until week ten", who: "Marcus" }] },
    { block_id: "plan", title: "30/60/90 plan", body: plan, heading: "The first 90 days", quotes: [] },
  ],
});
let outline: Record<string, unknown> = OUTLINE;
let build: Record<string, unknown> = page();
let aiFail = 0;
let aiStatus = 500;
let aiStop = "end_turn";
let onAi: null | (() => unknown) = null;
let aiCalls = 0;
const mails: { to: string; subject: string; text: string }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(AI_BASE)) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    aiCalls++;
    await new Promise((r) => setTimeout(r, 20));
    if (onAi) await onAi(), (onAi = null);
    if (aiFail) return aiFail--, new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "x" } }), { status: aiStatus, headers: { "content-type": "application/json" } });
    const answer = JSON.stringify(/^You plan a client proposal/.test(String(body.system)) ? outline : build);
    const msg = { id: "msg_fake", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: answer }], stop_reason: aiStop, stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 900 } };
    if (!body.stream) return new Response(JSON.stringify(msg), { status: 200, headers: { "content-type": "application/json", "request-id": "req_fake" } });
    const evs = [{ type: "message_start", message: { ...msg, content: [], stop_reason: null } }, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: answer } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: aiStop, stop_sequence: null }, usage: { output_tokens: 900 } }, { type: "message_stop" }];
    return new Response(evs.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
  }
  if (url.startsWith("http://127.0.0.1:9/")) {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: Array.isArray(b.to) ? b.to[0] : b.to, subject: String(b.subject ?? ""), text: String(b.text ?? "") });
    return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  }
  throw new Error("no network in this suite");
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};
const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error & { status?: number }) => `${e.status ?? ""} ${e.message}`.trim());

/** One section: a crash in it is one failed check, and the next sections still run, with the fakes as they started. */
const section = async (name: string, work: () => Promise<void>) => {
  console.log(name);
  // This file asks for more than a month's drafting: each section starts with a full allowance.
  await realMutate((s) => void Object.assign(s.aiUsage!.mem_jor, { usedMicros: 0, trialMicros: 0, propPack: 80, changes: {} }));
  await work().catch((e: Error) => check(`${name}: ran to its end`, false, e.stack?.slice(0, 500)));
  (outline = OUTLINE), (build = page()), (aiFail = 0), (aiStatus = 500), (aiStop = "end_turn"), (onAi = null);
  process.env.RN_AI_DRAFTS = "1";
};

const T = await import("../lib/table.ts");
const S = await import("../lib/proposals/store.ts");
const P3 = await import("../lib/proposals/p3/server.ts");
const Q = await import("../lib/proposals/quick.ts");
const AU = await import("../lib/proposals/aiUsage.ts");
const { NextRequest } = await import("next/server");
const LIVE = await import("../app/api/proposals/live/route.ts");
const PROPS = await import("../app/api/proposals/route.ts");
const SIGN = await import("../app/api/sign/route.ts");
const TI = T.tableInternals as unknown as { mutate: typeof T.tableInternals.mutate };
const realMutate = TI.mutate;
const [JOR, SAM] = members.map((m) => m.token);
const O = "https://post.example.com";
const all = async () => (await T.loadState()).proposals ?? [];
const stored = async (id: string) => (await all()).find((p) => p.id === id)!;
const used = async (id: string) => ((await T.loadState()).evidence!.mem_jor[0].usedIn as string[]).includes(id);
const counted = async (id: string) => ((await T.loadState()).aiUsage?.mem_jor?.counted ?? []).filter((x) => x === id).length;
const post = (route: { POST: (r: InstanceType<typeof NextRequest>) => Promise<Response> }, url: string, body: unknown, cookie?: string) =>
  route.POST(new NextRequest(`${O}${url}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...(cookie ? { cookie: `rn_table=${cookie}` } : {}) }, body: JSON.stringify(body) }));
/** The last event of a live job, as the app reads it. */
const liveEnd = async (body: unknown, cookie: string) => {
  const t = await (await post(LIVE, "/api/proposals/live", body, cookie)).text();
  return t.split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6))).pop() as { t: string; message?: string; status?: number; result?: { proposal: { id: string } } };
};
/** Run it with Merlin stopping after `n` saves: every later save never happens. */
const stopAfter = async (n: number, work: () => Promise<unknown>) => {
  let left = n;
  TI.mutate = ((...a: Parameters<typeof realMutate>) => (left-- > 0 ? realMutate(...a) : Promise.reject(new Error("stopped")))) as typeof realMutate;
  try {
    return await refused(work());
  } finally {
    TI.mutate = realMutate;
  }
};
/** A proposal that says it is being built, with nothing behind it. */
const empty = (p: { p3?: unknown; blocks: { body: string }[] }) => !p.p3 && p.blocks.some((b) => /being built in Merlin/.test(b.body));

// This file starts more proposals than the trial counts.
await realMutate((s) => {
  AU.grantAiPackIn(s, "mem_jor", AU.PACK_MICROS, "qa-pack-p4");
  Object.assign(s.aiUsage!.mem_jor, { propPack: 80, packMicros: 0, packs: [] });
});

/* ---------- 1 and 2. saved whole ---------- */
/** The member says yes to the prices Merlin heard ("Is this your price?"). */
const sayYes = (v: Awaited<ReturnType<typeof P3.get3>>) => P3.patch3(JOR, v.proposal.id, { money: { ...v.p3.money, rows: v.p3.src.ask!.rows } }, O);
const acceptedDraft = async () => {
  const v = await sayYes(await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", manual: true }, O));
  await P3.build3(JOR, v.proposal.id, {}, O);
  return P3.mark3(JOR, v.proposal.id, { state: "accepted", note: "Signed on paper" }, O);
};
await section("1. A stop leaves nothing, or a whole proposal", async () => {
  const forAmend = await acceptedDraft();
  check("(the world: an accepted proposal)", !!forAmend.p3.accepted, forAmend.state);
  const ways: [string, () => Promise<unknown>][] = [
    ["start3 with Merlin", () => P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O)],
    ["start3 by hand", () => P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", manual: true }, O)],
    ["blank3", () => P3.blank3(JOR, { companyName: "Alderbrook Labs" }, O)],
    ["amend3", () => P3.amend3(JOR, forAmend.proposal.id, O)],
    ["duplicate3", () => P3.duplicate3(JOR, forAmend.proposal.id, O)],
  ];
  for (const [name, work] of ways) {
    const bad: string[] = [];
    let whole = 0;
    let n = 0;
    let last: string | null = null;
    for (; n < 8; n++) {
      const before = new Set((await all()).map((p) => p.id));
      const r = await stopAfter(n, work);
      for (const p of (await all()).filter((q) => !before.has(q.id))) {
        if (empty(p)) bad.push(`stopped after ${n}: ${p.title} is empty`);
        else if (name === "duplicate3" && p.p3?.accepted) bad.push(`stopped after ${n}: the copy still reads as accepted`);
        else if (name === "amend3" && !p.p3?.amends) bad.push(`stopped after ${n}: the amendment says nothing of what it amends`);
        else whole++;
      }
      last = r;
      if (r === null) break;
    }
    check(`${name}: stopped after any save, no empty proposal is left`, !bad.length && whole >= 1, { bad, whole, n, last });
  }
  const made = (await stored(forAmend.proposal.id)).p3!.amendedBy!;
  check("the accepted proposal names its amendment, once", !!(await stored(made.id))?.p3?.amends && (await all()).filter((p) => p.p3?.amends?.id === forAmend.proposal.id).length === 1);
  {
    // The fee rows changed on file after it was accepted (an older amendment, a hand edit): the accepted fees are the ones to start from.
    const f = await acceptedDraft();
    await realMutate((d) => void (d.proposals!.find((p) => p.id === f.proposal.id)!.p3!.money.rows[0].amount = 1));
    await P3.archive3(JOR, f.proposal.id, true, O);
    const am = await P3.amend3(JOR, f.proposal.id, O);
    check("  and is on the list, though the accepted one was set aside", !am.archived && !!am.p3.amends && am.p3.audit.map((e) => e.kind).join() === "amendment");
    check("an amendment starts from the fees that were accepted", am.p3.money.rows[0].amount === f.p3.accepted!.money.rows[0].amount && am.p3.money.rows[0].amount === 18500, am.p3.money.rows);
  }
  {
    const f = await acceptedDraft();
    const j = (await (await post(PROPS, "/api/proposals", { op: "duplicate", id: f.proposal.id }, JOR)).json()) as { id: string };
    const c = await stored(j.id);
    check("a copy by the older route carries no acceptance, contract or trail", !!c.p3 && !c.p3.accepted && !c.p3.contract && c.p3.audit.length === 1 && (await P3.get3(JOR, j.id, O)).state === "draft", c.p3 && Object.keys(c.p3));
  }
  const two = await acceptedDraft();
  const [a, b] = await Promise.all([P3.amend3(JOR, two.proposal.id, O), P3.amend3(JOR, two.proposal.id, O)]);
  check("two taps on Amend at once: one amendment, both open it", a.proposal.id === b.proposal.id && (await all()).filter((p) => p.p3?.amends?.id === two.proposal.id).length === 1);

  // The older editor's pairs: where the fee came from, and the agreement's brief.
  const ids = new Set((await all()).map((p) => p.id));
  await stopAfter(1, () => Q.quickProposal(JOR, { companyId: T.tableInternals.pubId("c_ald") }, O));
  const q = (await all()).find((p) => !ids.has(p.id));
  check("the quick start, stopped after its first save: the fee already says it came from the pipeline", q?.fields["pricing.monthlyFee"] === "$9,000" && q.sources["pricing.monthlyFee"] === "pipeline", q && { f: q.fields["pricing.monthlyFee"], s: q.sources["pricing.monthlyFee"] });
  const { briefByRules } = await import("../lib/proposals/brief.ts");
  await realMutate((d) => void (d.proposals!.find((p) => p.id === q!.id)!.brief = briefByRules(CALL, { ...members[0] } as never, { company: "Alderbrook Labs" })));
  const ids2 = new Set((await all()).map((p) => p.id));
  await stopAfter(1, () => Q.draftAgreement(JOR, q!.id, O));
  const ag = (await all()).find((p) => !ids2.has(p.id));
  check("the agreement, stopped after its first save: the call's reading is with it", !!ag?.brief, ag?.title);
});

await section("2. Saved with everything it had before", async () => {
  const v = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
  const p = await stored(v.proposal.id);
  check("the company typed is the one on Merlin", p.companyId === "c_ald" && p.companyName === "Alderbrook Labs" && v.p3.src.used.includes("Company facts"));
  check("the role is the pitch of the member's deal there", v.p3.role === "Interim head of sales", v.p3.role);
  check("the case that fits is in Proof, and the bank notes where it is used", v.p3.proof.map((c) => c.id).join() === "ev_forecast001" && p.proofCases?.join() === "ev_forecast001" && (await used(p.id)), { proof: v.p3.proof.map((c) => c.id), pc: p.proofCases, used: await used(p.id), usedIn: (await T.loadState()).evidence!.mem_jor[0].usedIn });
  check("the signer, as said on the call", v.proposal.signer?.name === "Vera Tran" && v.proposal.signer.email === "vera@alderbrooklabs.example" && v.proposal.signer.title === "CEO");
  check("counted once as a new proposal", (await counted(p.id)) === 1);
  check("the revision is as it was", p.rev === 2, p.rev);
  check("the brand is read and kept", v.p3.brand?.source === "neutral" && v.p3.site === "alderbrooklabs.example", v.p3.brand);
  const b = await P3.blank3(JOR, { companyId: T.tableInternals.pubId("c_ald") }, O);
  check("a blank page carries the pitch too", b.p3.role === "Interim head of sales" && b.p3.stage === "page" && b.p3.blocks.length >= 4 && (await stored(b.proposal.id)).rev === 2);
});

/* ---------- 3. nothing from outside ---------- */
await section("3. No request can hand in a page of its own", async () => {
  const evil = { v: 3, stage: "page", by: "merlin", accepted: { at: iso(0) }, blocks: [], outline: [] };
  const r = await post(PROPS, "/api/proposals", { op: "create", companyName: "Birchwell Software", title: "Mine", p3: evil, own: { p3: evil }, make: "x", already: "x", fromCall: { recorder: "granola", id: "not_evil" } }, JOR);
  const j = (await r.json()) as { id?: string };
  const p = await stored(String(j.id));
  check("a body with p3, own or fromCall in it: an ordinary draft, none of them kept", r.status === 200 && !!p && !p.p3 && !p.fromCall && !p.sends.length, j);
  const direct = await S.createProposal(JOR, { companyName: "Birchwell Software", p3: evil } as never, O);
  check("  the same through the arguments every caller fills (the connector, a pod)", !(await stored(direct.id)).p3);
});

/* ---------- 4. the signature ---------- */
await section("4. A second tap on Sign", async () => {
  const who = { ip: "203.0.113.9", ua: "test-browser" };
  const ready = async (company = "Alderbrook Labs", linkDays = 30) => {
    let v = await P3.start3(JOR, { text: CALL, companyName: company }, O);
    build = page();
    v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
    v = await P3.patch3(JOR, v.proposal.id, { start: "Monday, January 11" }, O);
    v = await P3.publish3(JOR, v.proposal.id, { linkDays }, O);
    return { id: v.proposal.id, tok: v.link!.split("/sign/")[1] };
  };
  const code = async (tok: string) => {
    await S.requestCode(tok, who);
    return S.verifyCode(tok, [...mails].reverse().find((m) => /\b\d{6}\b/.test(m.text))!.text.match(/\b(\d{6})\b/)![1], who, O);
  };
  const { id, tok } = await ready();
  const view = await code(tok);
  const body = { token: tok, op: "sign", name: "Vera Tran", consent: true, hash: view.hash };
  const m0 = mails.length;
  const first = await post(SIGN, "/api/sign", body);
  const one = (await first.json()) as Record<string, unknown>;
  await new Promise((r) => setTimeout(r, 80));
  const m1 = mails.length;
  const snap = JSON.stringify(await stored(id));
  const second = await post(SIGN, "/api/sign", { ...body, name: "Vera T. Tran", choice: { optionId: "x", addOnIds: ["y"] } });
  const two = (await second.json()) as Record<string, unknown>;
  await new Promise((r) => setTimeout(r, 80));
  check("the first tap signs, and emails go out", first.status === 200 && one.status === "signed" && m1 > m0, { s: first.status, one: one.error });
  check("the second tap shows the signed page, not an error", second.status === 200 && two.status === "signed" && two.signedAt === one.signedAt, two.error ?? two.status);
  check("  the name signed the first time stays, whatever is typed now", two.signedName === "Vera Tran", two.signedName);
  check("  nothing on record changed, and no email went out", JSON.stringify(await stored(id)) === snap && mails.length === m1, { mails: mails.length - m1 });
  check("  the signed page is the one the link already shows", JSON.stringify({ ...(await S.signerView(tok, who, O)) }) === JSON.stringify(await S.signProposal(tok, body, who, O).catch(() => null)));
  const stale = await refused(S.signProposal(tok, { ...body, hash: "0".repeat(view.hash.length) }, who, O));
  check("another document's stamp is still refused", /^409 /.test(stale ?? ""), stale);
  check("  and none at all", /^409 /.test((await refused(S.signProposal(tok, { ...body, hash: undefined }, who, O))) ?? ""));
  check("after the link's last day it is refused", /^409 /.test((await refused(S.signProposal(tok, body, who, O, Date.now() + 40 * DAY))) ?? ""));
  check("a link made up from this one is refused", /^404 /.test((await refused(S.signProposal(`${tok.slice(0, -1)}${tok.endsWith("A") ? "B" : "A"}`, body, who, O))) ?? ""));
  await realMutate((s) => void (s.proposals!.find((p) => p.id === id)!.sends[0].doc.title += " altered"));
  check("the document on file altered since: refused", /^409 /.test((await refused(S.signProposal(tok, body, who, O))) ?? ""));
  await realMutate((s) => void (s.proposals!.find((p) => p.id === id)!.sends[0].doc.title = view.doc.title));
  check("  as it was: the signed page again", (await S.signProposal(tok, body, who, O)).status === "signed");
  await realMutate((s) => void delete s.proposals!.find((p) => p.id === id)!.sends[0].codeVerifiedAt);
  check("without the email confirmed it is refused", /^4\d\d /.test((await refused(S.signProposal(tok, body, who, O))) ?? ""));

  const un = await ready("Birchwell Software");
  const uv = await S.signerView(un.tok, who, O);
  check("an unsigned link: no code, no signature", /^401 /.test((await refused(S.signProposal(un.tok, { ...body, hash: uv.hash }, who, O))) ?? ""));
  await code(un.tok);
  check("  expired: refused", /expired/.test((await refused(S.signProposal(un.tok, { ...body, hash: uv.hash }, who, O, Date.now() + 40 * DAY))) ?? ""));
  await S.voidProposal(JOR, un.id, O);
  check("  withdrawn: refused", /withdrew/.test((await refused(S.signProposal(un.tok, { ...body, hash: uv.hash }, who, O))) ?? ""));

  // Two taps at the same moment.
  const at = await ready("Alderbrook Labs");
  const av = await code(at.tok);
  const m2 = mails.length;
  const both = await Promise.all([1, 2].map(() => post(SIGN, "/api/sign", { ...body, token: at.tok, hash: av.hash })));
  await new Promise((r) => setTimeout(r, 80));
  const p = await stored(at.id);
  check("two taps at once: both see it signed, one signature, one set of emails", both.every((r) => r.status === 200) && p.sends[0].events.filter((e) => e.kind === "signed").length === 1 && p.p3!.audit.filter((e) => e.kind === "accepted").length === 1 && mails.length - m2 === m1 - m0, { s: both.map((r) => r.status), mails: mails.length - m2, first: m1 - m0 });
});

/* ---------- 5. one call, one draft ---------- */
await section("5. One call, one draft", async () => {
  const of = async (id: string) => (await all()).filter((p) => p.fromCall?.id === id);
  const quick = (id: string) => Q.quickProposal(JOR, { call: { recorder: "granola", id }, companyName: "Birchwell Software" }, O);
  const [a, b] = await Promise.all([quick("not_quick0001"), quick("not_quick0001")]);
  check("the quick start, two at once: one draft, and both open it", (await of("not_quick0001")).length === 1 && a.proposal.id === b.proposal.id && [a, b].filter((r) => r.opened).length === 1, { n: (await of("not_quick0001")).length, opened: [a.opened, b.opened] });
  const c = await quick("not_quick0001");
  check("  and one after the other", c.opened && c.proposal.id === a.proposal.id && (await of("not_quick0001")).length === 1);
  check("  another call has its own", (await quick("not_quick0002")).proposal.id !== a.proposal.id);

  const start = (id: string, more: Record<string, unknown> = {}) => P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", call: { recorder: "granola", id }, ...more }, O);
  const [x, y] = await Promise.all([start("not_new000001"), start("not_new000001")]);
  check("the rebuilt start, two at once: one draft, counted once, and both open it", x.proposal.id === y.proposal.id && (await of("not_new000001")).length === 1 && (await counted(x.proposal.id)) === 1, (await of("not_new000001")).length);
  const calls = aiCalls;
  const z = await start("not_new000001", { text: "" });
  check("  one after the other: the same draft, and Merlin isn't asked again", z.proposal.id === x.proposal.id && aiCalls === calls && z.p3.stage === "outline");
  check("  the call is kept on it, never its words", JSON.stringify((await stored(x.proposal.id)).fromCall) === JSON.stringify({ recorder: "granola", id: "not_new000001" }) && !JSON.stringify(await stored(x.proposal.id)).includes("Thanks for making time"));
  const mine = await P3.start3(SAM, { text: CALL, companyName: "Alderbrook Labs", manual: true, call: { recorder: "granola", id: "not_new000001" } }, O);
  check("  another member's start from the same call is their own", mine.proposal.id !== x.proposal.id);
  const old = await start("not_quick0001", { manual: true });
  check("  a draft of the call in the older editor doesn't stop a new one", old.p3.v === 3 && old.proposal.id !== a.proposal.id);
  await P3.mark3(JOR, x.proposal.id, { state: "declined" }, O);
  check("  one marked declined doesn't open again: a new draft", (await start("not_new000001", { manual: true })).proposal.id !== x.proposal.id);
  {
    // Shared, then taken back to draft.
    const R = await import("../lib/proposals/recent.ts");
    const ready = async (call: string) => R.draftOfCall(await T.loadState(), "mem_jor", "granola", call);
    let v = await start("not_back00001");
    v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
    await P3.patch3(JOR, v.proposal.id, { start: "Monday, January 11" }, O);
    await P3.publish3(JOR, v.proposal.id, {}, O);
    const id = v.proposal.id;
    check("a live one: not \"Draft ready\"", (await ready("not_back00001")) === null);
    await P3.mark3(JOR, id, { state: "draft" }, O);
    check("  taken back to draft: \"Draft ready\", and the same call opens it", (await ready("not_back00001")) === id && (await start("not_back00001", { manual: true })).proposal.id === id);
    const back = await S.getProposal(JOR, id, O);
    check("  its status is Draft, and its history says when it was withdrawn", back.status === "draft" && back.send === null && back.history.length === 1 && back.history[0].status === "void" && /^Withdrawn on [A-Z][a-z]+ \d+, \d{4}$/.test((await stored(id)).p3!.log.find((l) => /^Withdrawn/.test(l.text))?.text ?? ""));
    const again = await P3.publish3(JOR, id, {}, O);
    check("  shared again: a new link, and the withdrawn one stays dead", !!again.link && (await stored(id)).sends.length === 2 && !!(await stored(id)).sends[0].voided);
    const second = await start("not_back00001", { manual: true });
    check("  live again: a new start is a new draft", second.proposal.id !== id && (await ready("not_back00001")) === second.proposal.id);
    await P3.archive3(JOR, second.proposal.id, true, O);
    check("  archived: neither ready nor opened", (await ready("not_back00001")) === null);
    // A link that ran out unsigned.
    let x = await sayYes(await start("not_late00001", { manual: true }));
    x = await P3.build3(JOR, x.proposal.id, {}, O);
    for (const b of x.p3.blocks.filter((q) => !q.body)) if (!["investment", "accept", "proof"].includes(b.kind)) x = await P3.patch3(JOR, x.proposal.id, { block: { id: b.id, body: "Mine." } }, O);
    await P3.patch3(JOR, x.proposal.id, { start: "Monday, January 11", signer: { name: "Vera Tran", email: "vera@alderbrooklabs.example" } }, O);
    const l1 = (await P3.publish3(JOR, x.proposal.id, { linkDays: 14 }, O)).link;
    const late = Date.now() + 20 * DAY;
    const lateOne = await P3.start3(JOR, { text: "", call: { recorder: "granola", id: "not_late00001" } }, O, late);
    const l2 = (await P3.publish3(JOR, lateOne.proposal.id, { linkDays: 14 }, O, late)).link;
    check("a link that ran out unsigned: the same proposal opens, and shares again with a new link", lateOne.proposal.id === x.proposal.id && lateOne.state === "expired" && !!l2 && l2 !== l1, lateOne.state);
    // The older kind, withdrawn.
    const q0 = await quick("not_old000001");
    const wait = q0.proposal.id;
    await S.updateProposal(JOR, wait, { blocks: [{ id: "a", blockId: "cover", title: "Cover", body: "For Birchwell. The fee is $9,000 a month." }], setFields: { "pricing.monthlyFee": "$9,000" }, signer: { name: "Vera Tran", email: "vera@birchwell.example" } }, O);
    await S.sendProposal(JOR, wait, {}, O);
    await S.voidProposal(JOR, wait, O);
    check("an older proposal withdrawn: not \"Draft ready\" while it reads withdrawn", (await S.getProposal(JOR, wait, O)).status === "void" && (await ready("not_old000001")) === null);
    const q1 = await quick("not_old000001");
    const now1 = await S.getProposal(JOR, wait, O);
    check("  started again from the call: the same one, a draft everywhere, with the withdrawal in its history", q1.opened && q1.proposal.id === wait && q1.proposal.status === "draft" && now1.status === "draft" && now1.send === null && (await ready("not_old000001")) === wait && now1.history[0].status === "void" && /^Withdrawn on /.test(now1.versions?.[0].note ?? ""), { s: now1.status, v: now1.versions });
    const q2 = await quick("not_old000001");
    check("  and again: nothing more changes", q2.proposal.id === wait && q2.proposal.version === q1.proposal.version && (await stored(wait)).versions!.length === 1);
    const hand = await start("not_hand00001", { manual: true });
    await P3.build3(JOR, hand.proposal.id, {}, O);
    check("a page not shared yet is ready", (await ready("not_hand00001")) === hand.proposal.id);
    await P3.mark3(JOR, hand.proposal.id, { state: "accepted" }, O);
    check("  accepted by hand: no longer a draft", (await ready("not_hand00001")) === null);
  }
  const [m, n] = [await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", manual: true }, O), await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", manual: true }, O)];
  check("with no call passed, two starts are two drafts, as before", m.proposal.id !== n.proposal.id && !(await stored(m.proposal.id)).fromCall);
  for (const bad of [{ recorder: "Granola!", id: "a" }, { recorder: "granola", id: "../x" }, { recorder: "granola" }, "granola", [1]]) {
    const w = await start("ignored", { manual: true, call: bad });
    if ((await stored(w.proposal.id)).fromCall) check(`a call that doesn't read is left out: ${JSON.stringify(bad)}`, false);
  }
  const end = await liveEnd({ op: "start3", text: CALL, companyName: "Alderbrook Labs", manual: true, call: { recorder: "zoom", id: "live-1" } }, JOR);
  check("the app's own start passes the call through", end.t === "done" && (await of("live-1")).length === 1, end.message);
});

/* ---------- 6. who was on the call ---------- */
await section("6. Who was on the call", async () => {
  outline = { ...OUTLINE, signer: { name: "", title: "", email: "" } };
  let n = 0;
  const go = async (people: unknown, text = PLAIN) => (await P3.start3(JOR, { text, companyName: "Alderbrook Labs", call: { recorder: "granola", id: `not_people${n++}`, people } }, O)).proposal.signer;
  const me = { name: "Jordan Reyes", email: members[0].email };
  const vera = { name: "Vera Tran", email: "Vera@AlderbrookLabs.example" };
  let s = await go([me, vera]);
  check("one outside person: they are the signer, with their email", s?.name === "Vera Tran" && s.email === "vera@alderbrooklabs.example", s);
  s = await go([me, { name: "Renee Oduya", email: "renee@reyesandco.example" }, vera, vera]);
  check("  a colleague of the member's, and the same person twice, don't count", s?.name === "Vera Tran", s);
  s = await go([me, vera, { name: "Marcus Bell", email: "marcus@alderbrooklabs.example" }]);
  check("two outside people: nobody is guessed", !s, s);
  s = await go([vera, { name: "Marcus Bell" }]);
  check("  one of them with no email still counts", !s, s);
  s = await go([{ name: "", email: "vera@alderbrooklabs.example" }]);
  check("an email with no name: kept, the name left to fill in", s?.name === "" && s.email === "vera@alderbrooklabs.example", s);
  s = await go([{ name: "Vera Tran", email: "not an email <x>" }]);
  check("a name with a broken email: the name, the email left to confirm", s?.name === "Vera Tran" && s.email === "", s);
  s = await go([...Array.from({ length: 59 }, (_, i) => ({ name: `Colleague ${i}`, email: `c${i}@reyesandco.example` })), vera, { name: "Marcus Bell", email: "marcus@alderbrooklabs.example" }]);
  check("a list too long to read whole: nobody is guessed", !s, s);
  s = await go([me, { name: "Jordan" }, vera]);
  check("a Jordan with no more to go by, who may be the member or a client: nobody is guessed", !s, s);
  for (const [p, say] of [
    [{ name: "", email: "jordan.reyes@mail.example" }, "their full name in the address"],
    [{ name: "Jordan Reyes", email: "jr@other.example" }, "their name on it"],
    [{ name: "Jordan", email: "jordan.reyes7@mail.example" }, "a first name and the full address"],
    [{ name: "", email: "jreyes@mail.example" }, "an address like jreyes@"],
    [{ name: "Jordan", email: "jordan@mail.example" }, "a first name alone"],
  ] as const) {
    s = await go([p]);
    check(`the member's own second address is never the signer: ${say}`, !s, s);
  }
  for (const p of [{ email: "j.reyes@mail.example" }, { email: "reyesj@mail.example" }, { email: "jordanr@mail.example" }, { email: "reyes@mail.example" }, { email: "jordan.reyes@mail.example" }, { name: "J. Reyes" }, { name: "Reyes, Jordan", email: "x@mail.example" }, { name: "Jordy Reyes", email: "jordy@mail.example" }, { name: "Jordan's iPhone" }, { name: "Jordan R" }, {}, { phone: "+15550100" }, null]) {
    s = await go([p, vera]);
    if (s) check(`an entry that may be the member, or says nobody, beside one outside person: nobody is guessed: ${JSON.stringify(p)}`, false, s);
  }
  s = await go([{ name: "Jordan Reyes" }, vera]);
  check("the member by their full name, with one outside person: that person", s?.name === "Vera Tran", s);
  s = await go([{ name: "Jordan Blake", email: "jordan@alderbrooklabs.example" }]);
  check("  a client who shares only the first name is their own person", s?.name === "Jordan Blake", s);
  s = await go([vera, { email: "marcus at alderbrook" }]);
  check("someone whose entry doesn't read still counts: nobody is guessed", !s, s);
  for (const junk of ["x", { a: 1 }, [null], [me]]) if (await go(junk)) check(`junk gives nobody: ${JSON.stringify(junk)}`, false);
  outline = OUTLINE;
  s = await go([{ name: "Marcus Bell", email: "marcus@alderbrooklabs.example" }], CALL);
  check("the call names who signs: they stay, and the attendee's address isn't put on them", s?.name === "Vera Tran" && s.email === "vera@alderbrooklabs.example", s);
  outline = { ...OUTLINE, signer: { name: "Vera Tran", title: "CEO", email: "" } };
  s = await go([{ name: "Marcus Bell", email: "marcus@alderbrooklabs.example" }]);
  check("  named with no email, someone else on the call: the email is left to confirm", s?.name === "Vera Tran" && s.email === "", s);
  s = await go([{ name: "Vera", email: "vera@alderbrooklabs.example" }]);
  check("  named with no email, and they were the one on the call: their email", s?.name === "Vera Tran" && s.email === "vera@alderbrooklabs.example", s);
  outline = OUTLINE;
});

/* ---------- 7. a build that fails ---------- */
await section("7. A build that fails changes nothing", async () => {
  const v = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
  const id = v.proposal.id;
  const same = async (was: string) => JSON.stringify(await stored(id)) === was;
  let was = JSON.stringify(await stored(id));
  aiFail = 5;
  let e = await liveEnd({ op: "build3", id, rev: v.proposal.rev, text: CALL }, JOR);
  aiFail = 0;
  check("the first build fails: the outline stays, whole, and still Merlin's", (await same(was)) && (await stored(id)).p3!.stage === "outline" && (await stored(id)).p3!.by === "merlin");
  check("  the member reads what happened and what to tap", e.t === "error" && /outline is just as you left it/.test(e.message ?? "") && /Tap Try again, or Write it myself/.test(e.message ?? "") && !/—/.test(e.message ?? ""), e);
  build = { blocks: page().blocks.map((b) => ({ ...b, body: " ", heading: "" })) };
  e = await liveEnd({ op: "build3", id, text: CALL }, JOR);
  check("an answer with no words in it is a failed build too", e.t === "error" && (await same(was)), e.message ?? e.t);
  build = page();
  e = await liveEnd({ op: "build3", id, rev: v.proposal.rev, text: CALL }, JOR);
  check("trying again builds the page, with the same revision in hand", e.t === "done" && (await stored(id)).p3!.stage === "page" && (await stored(id)).p3!.by === "merlin", e.message);

  // A page the member has worked on.
  const heard = (await stored(id)).p3!.blocks.find((b) => b.kind === "heard")!;
  await P3.patch3(JOR, id, { block: { id: heard.id, body: "My own words about Alderbrook, with 42 calls read." } }, O);
  was = JSON.stringify(await stored(id));
  aiFail = 5;
  e = await liveEnd({ op: "build3", id, text: CALL }, JOR);
  aiFail = 0;
  check("a rebuild fails: the page is exactly as it was, and the member is told", (await same(was)) && e.t === "error" && /page stays as it was/.test(e.message ?? ""), e);
  process.env.RN_AI_DRAFTS = "0";
  e = await liveEnd({ op: "build3", id, text: CALL }, JOR);
  check("Merlin off, with a page there: the page stays, and the member is told", (await same(was)) && e.t === "error" && /page stays as it was/.test(e.message ?? ""), e);
  process.env.RN_AI_DRAFTS = "1";
  build = { blocks: page("- Days 1 to 30: a new plan").blocks.filter((b) => b.block_id !== "heard") };
  const re = await P3.build3(JOR, id, {}, O);
  check("a rebuild that leaves a section out keeps its words, and writes the rest", re.p3.blocks.find((b) => b.kind === "heard")?.body === "My own words about Alderbrook, with 42 calls read." && /a new plan/.test(re.p3.blocks.find((b) => b.kind === "plan")!.body) && re.p3.blocks.map((b) => b.kind).join() === re.p3.outline.map((o) => o.kind).join(), re.p3.blocks.map((b) => [b.kind, b.body]));
  build = page();

  // Two sections of one kind, and renamed ones.
  {
    const sections = [{ kind: "cover", title: "Cover", line: "" }, { kind: "heard", title: "What the board said", line: "" }, { kind: "heard", title: "What the team said", line: "" }, { kind: "custom", title: "Timeline", line: "" }, { kind: "custom", title: "Governance", line: "" }];
    outline = { ...OUTLINE, sections };
    const answer = sections.map((q) => ({ block_id: q.kind, title: q.title, heading: q.title, body: `Words for ${q.title}.`, quotes: [] }));
    build = { blocks: answer };
    let t = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    const tid = t.proposal.id;
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    const words = (v: typeof t) => v.p3.blocks.filter((b) => ["heard", "custom"].includes(b.kind)).map((b) => `${b.title}: ${b.body}`);
    const one = words(t);
    check("two sections of one kind each get their own words", one.join("|") === sections.slice(1).map((q) => `${q.title}: Words for ${q.title}.`).join("|"), one);
    build = { blocks: answer.slice(0, 1) };
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    check("a rebuild that leaves them all out keeps each one's own", words(t).join("|") === one.join("|"), words(t));
    build = { blocks: [answer[0], { ...answer[2], body: "New words for the team." }] };
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    check("  and one written again goes to its own section, not the first of its kind", words(t)[0] === one[0] && words(t)[1] === "What the team said: New words for the team.", words(t));
    const block = (v: typeof t, title: string) => v.p3.blocks.find((b) => b.title === title)!;
    t = await P3.patch3(JOR, tid, { block: { id: block(t, "Timeline").id, title: "Week by week" } }, O);
    check("a block renamed: the outline's title follows", t.p3.outline.map((q) => q.title).includes("Week by week") && !t.p3.outline.some((q) => q.title === "Timeline"));
    build = { blocks: answer.slice(0, 1) };
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    check("  and a rebuild keeps its words under the new name", words(t)[2] === "Week by week: Words for Timeline.", words(t));
    await realMutate((d) => void (d.proposals!.find((q) => q.id === tid)!.p3!.outline.find((q) => q.title === "Week by week" || q.title === "Timeline")!.title = "Timeline"));
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    check("  a page renamed before titles were kept in step loses nothing either", words(t)[2] === "Week by week: Words for Timeline.", words(t));
    const ord = t.p3.blocks.map((b) => b.id);
    t = await P3.patch3(JOR, tid, { order: [ord[0], ord[2], ord[1], ...ord.slice(3)] }, O);
    const moved = words(t);
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    check("two of a kind put in another order: a rebuild keeps both, in that order", moved[0].startsWith("What the team") && words(t).join("|") === moved.join("|"), { moved, now: words(t) });
    t = await P3.patch3(JOR, tid, { outline: t.p3.outline.filter((q) => q.title !== "What the team said").map((q) => (q.title === "Governance" ? { ...q, title: "Who decides" } : q)) }, O);
    check("one of the two removed from the outline, another section renamed there: the rest keep their own words", words(t).join("|") === "What the board said: Words for What the board said.|Week by week: Words for Timeline.|Who decides: Words for Governance.", words(t));
    (outline = OUTLINE), (build = page());
  }

  // A figure to confirm, in a section the next answer leaves out.
  {
    const f0 = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    build = { blocks: page().blocks.map((b) => (b.block_id === "heard" ? { ...b, body: "Bookings fell by $777,000." } : b)) };
    const f1 = await P3.build3(JOR, f0.proposal.id, { text: CALL }, O);
    const hid = f1.p3.blocks.find((b) => b.kind === "heard")!.id;
    build = { blocks: page().blocks.filter((b) => b.block_id !== "heard") };
    const f2 = await P3.build3(JOR, f0.proposal.id, { text: CALL }, O);
    check("a section kept on a rebuild keeps its figure to confirm", f1.p3.flags.some((f) => f.block === hid) && f2.p3.flags.filter((f) => f.block === hid).length === 1 && f2.p3.blocks.some((b) => b.id === hid) && f2.ready.some((q) => q.at === hid), { was: f1.p3.flags, now: f2.p3.flags });
    build = page();
  }

  // A page that is only a cover: its headline is the whole of it.
  {
    outline = { ...OUTLINE, sections: [OUTLINE.sections[0]] };
    build = { blocks: [{ ...page().blocks[0], body: "" }] };
    const c = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    const e3 = await liveEnd({ op: "build3", id: c.proposal.id, text: CALL }, JOR);
    check("an outline of a cover alone builds from its headline", e3.t === "done", e3.message);
    (outline = OUTLINE), (build = page());
  }

  // Trying again can't help.
  {
    const c = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    const cid = c.proposal.id;
    const say = async () => (await liveEnd({ op: "build3", id: cid, text: CALL }, JOR)).message ?? "";
    aiFail = 3;
    const soft = await say();
    aiFail = 0;
    check("a passing failure: try again, or write it myself", /Tap Try again, or Write it myself/.test(soft), soft);
    aiStop = "refusal";
    const no = await say();
    aiStop = "end_turn";
    check("Merlin turns the page down: no word of trying again, and Write it myself is named", /can't write this page/.test(no) && /Tap Write it myself/.test(no) && !/again/.test(no), no);
    (aiFail = 3), (aiStatus = 401);
    const key = await say();
    (aiFail = 0), (aiStatus = 500);
    check("  the same when Merlin's own key is refused", key === no && !!no, key);
    check("  the outline is still there, whole", (await stored(cid)).p3!.stage === "outline");
    await P3.build3(JOR, cid, { text: CALL }, O);
    aiStop = "refusal";
    const again = await say();
    aiStop = "end_turn";
    check("  with a page there: it stays, and the member edits it by hand", /page stays as it was\. Edit it by hand\.$/.test(again), again);
  }

  // Merlin off at the first build: by hand, and by hand from then on.
  {
    const c = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    process.env.RN_AI_DRAFTS = "0";
    const t = await P3.build3(JOR, c.proposal.id, {}, O);
    process.env.RN_AI_DRAFTS = "1";
    check("Merlin off at the first build: laid out by hand, saying so, with nothing more kept about it", t.p3.by === "manual" && t.p3.stage === "page" && /isn't available right now/.test(t.p3.manualWhy ?? "") && !/"waiting"|"mine"/.test(JSON.stringify(await stored(c.proposal.id))));
  }

  // Stopped by the member.
  {
    const LV = await import("../lib/proposals/live.ts");
    const stopNow = () => [...LV.liveInternals.jobs.values()].filter((j) => j.status === "running").forEach((j) => LV.cancelJob("mem_jor", j.id));
    const before = (await all()).length;
    const cnt = async () => ((await T.loadState()).aiUsage?.mem_jor?.counted ?? []).length;
    const c0 = await cnt();
    const settle = () => new Promise((r) => setTimeout(r, 250));
    /** The stop lands as each save is about to run. */
    const stopAtSave = () => void (TI.mutate = ((fn: (...a: unknown[]) => unknown, o?: never) => realMutate(((...a: unknown[]) => (stopNow(), fn(...a))) as never, o)) as typeof realMutate);
    onAi = stopNow;
    let e2 = await liveEnd({ op: "start3", text: CALL, companyName: "Alderbrook Labs" }, JOR);
    await settle();
    check("stopped while the outline is written: nothing saved, nothing counted", /before anything was saved/.test(e2.message ?? "") && (await all()).length === before && (await cnt()) === c0, { said: e2.message, more: (await all()).length - before });
    const mid = (await all()).length;
    stopAtSave();
    e2 = await liveEnd({ op: "start3", text: CALL, companyName: "Alderbrook Labs", manual: true }, JOR);
    await settle();
    TI.mutate = realMutate;
    check("  stopped as it is about to be saved: the same", /before anything was saved/.test(e2.message ?? "") && (await all()).length === mid, (await all()).length - mid);
    const b0 = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    const snap = JSON.stringify(await stored(b0.proposal.id));
    onAi = stopNow;
    e2 = await liveEnd({ op: "build3", id: b0.proposal.id, text: CALL }, JOR);
    await settle();
    check("stopped while the page is written: the outline as it was", e2.t === "error" && JSON.stringify(await stored(b0.proposal.id)) === snap, e2.message);
    stopAtSave();
    e2 = await liveEnd({ op: "build3", id: b0.proposal.id, manual: true }, JOR);
    await settle();
    TI.mutate = realMutate;
    /** The stop lands once the first save of a kind is done. */
    const stopAfterSave = () => void (TI.mutate = (async (...a: Parameters<typeof realMutate>) => { const v = await realMutate(...a); stopNow(); return v; }) as typeof realMutate);
    const had = (await all()).length;
    stopAfterSave();
    const e4 = await liveEnd({ op: "start3", text: CALL, companyName: "Alderbrook Labs", manual: true }, JOR);
    TI.mutate = realMutate;
    check("a stop just after it was saved is too late: the proposal opens, and nothing says it wasn't saved", e4.t === "done" && (await all()).length === had + 1 && !!(await stored(e4.result!.proposal.id)), e4.message);
    stopAfterSave();
    const e5 = await liveEnd({ op: "build3", id: e4.result!.proposal.id }, JOR);
    TI.mutate = realMutate;
    check("  the same for a page", e5.t === "done" && (await stored(e4.result!.proposal.id)).p3!.stage === "page", e5.message);
    check("  or as the page is about to be saved", e2.t === "error" && JSON.stringify(await stored(b0.proposal.id)) === snap, e2.message);
  }

  const h = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", manual: true }, O);
  const hp = await P3.build3(JOR, h.proposal.id, {}, O);
  check("a proposal written by hand still lays its sections out empty", hp.p3.stage === "page" && hp.p3.by === "manual" && hp.p3.blocks.filter((b) => ["heard", "plan"].includes(b.kind)).length === 2 && hp.p3.blocks.filter((b) => ["heard", "plan"].includes(b.kind)).every((b) => b.body === "") && !hp.canShare);
  const w = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
  const n = aiCalls;
  const wp = await P3.build3(JOR, w.proposal.id, { manual: true }, O);
  check("the member may choose to write Merlin's outline by hand", aiCalls === n && wp.p3.stage === "page" && wp.p3.by === "manual" && /You chose/.test(wp.p3.manualWhy ?? ""));
});

type V = Awaited<ReturnType<typeof P3.get3>>;
const FIXED = ["cover", "terms", "investment", "accept", "proof"];
const freeOf = <T extends { kind: string }>(xs: T[]) => xs.filter((x) => !FIXED.includes(x.kind));
const wordsIn = (v: V) => freeOf(v.p3.blocks).map((b) => `${b.title}: ${b.body}`).join(" | ");
/** A page with these sections, each block with words of its own (W1, W2, ...). */
const pageOf = async (secs: [string, string][]): Promise<V> => {
  let v = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
  const id = v.proposal.id;
  await realMutate((d) => {
    const x = d.proposals!.find((p) => p.id === id)!.p3!;
    x.outline = [x.outline.find((o) => o.kind === "cover")!, ...secs.map(([kind, title], i) => ({ id: `q${i}`, kind: kind as never, title, line: "" })), ...x.outline.filter((o) => ["terms", "investment", "accept", "proof"].includes(o.kind))];
  });
  build = { blocks: [{ ...page().blocks[0], body: "For the team." }, ...secs.map(([k, t]) => ({ block_id: k, title: t, body: "x", heading: "", quotes: [] }))] };
  v = await P3.build3(JOR, id, {}, O);
  let i = 0;
  for (const b of freeOf(v.p3.blocks)) v = await P3.patch3(JOR, id, { block: { id: b.id, body: `W${++i}` } }, O);
  build = page();
  return v;
};

await section("8. The outline and the page change together", async () => {
  const set = (v: V, outlineNow: unknown[]) => P3.patch3(JOR, v.proposal.id, { outline: outlineNow }, O);
  let v = await pageOf([["plan", "Plan"], ["plan", "Plan"]]);
  let o = v.p3.outline;
  v = await set(v, o.filter((q) => q.id !== freeOf(o)[0].id));
  check("the same title twice, the first removed: the second keeps its words", wordsIn(v) === "Plan: W2", wordsIn(v));
  v = await pageOf([["plan", "Plan"], ["plan", "Plan"]]);
  o = v.p3.outline;
  v = await set(v, [o[0], o[2], o[1], ...o.slice(3)]);
  check("the same title twice, swapped: the words swap too", wordsIn(v) === "Plan: W2 | Plan: W1", wordsIn(v));
  v = await pageOf([["plan", "Plan A"], ["heard", "Heard"]]);
  o = v.p3.outline;
  v = await set(v, [o[0], { kind: "plan", title: "Plan B", line: "" }, ...o.slice(2)]);
  check("one removed and another of its kind added in one save: the new one is empty", wordsIn(v) === "Plan B:  | Heard: W2", wordsIn(v));
  v = await pageOf([["custom", "Why now"]]);
  o = v.p3.outline;
  v = await set(v, [o[0], { kind: "custom", title: "Why now", line: "" }, ...o.slice(1)]);
  check("a new section with an existing one's title, put before it: the words stay with the old one", wordsIn(v) === "Why now:  | Why now: W1", wordsIn(v));
  v = await pageOf([["custom", "概要"], ["custom", "計画"]]);
  o = v.p3.outline;
  v = await set(v, o.filter((q) => q.title !== "概要"));
  check("titles not in Latin letters are told apart", wordsIn(v) === "計画: W2", wordsIn(v));
  v = await P3.patch3(JOR, v.proposal.id, { addBlock: { title: "概要", body: "N" } }, O);
  check("  and a new one keeps its own title", /概要: N/.test(wordsIn(v)) && !/copy/.test(wordsIn(v)), wordsIn(v));

  const edit = (sections: [string, string][]) => ({ role: "", start: "", days_a_week: "", term_months: 6, notice_days: 30, options: [], sections: [{ kind: "cover", title: "Cover", line: "" }, ...sections.map(([kind, title]) => ({ kind, title, line: "" }))], money_rows: OUTLINE.money_rows.map((m) => ({ ...m, option: "" })), changes: ["Renamed"] });
  v = await pageOf([["custom", "Why now"], ["heard", "Heard"]]);
  build = edit([["custom", "Why this quarter"], ["heard", "Heard"]]);
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "rename Why now to Why this quarter" }, O);
  check("Merlin renames a section as asked: its words go with it", wordsIn(v) === "Why this quarter: W1 | Heard: W2", wordsIn(v));
  for (const [from, ins, to, want] of [
    [[["custom", "Why now"], ["heard", "Heard"]], "remove Why now and add a section on risks", [["custom", "Risks"], ["heard", "Heard"]], "Risks:  | Heard: W2"],
    [[["custom", "First call"], ["heard", "Heard"]], "Remove the call section and add a section on risks", [["custom", "Risks"], ["heard", "Heard"]], "Risks:  | Heard: W2"],
    [[["custom", "Timeline"], ["heard", "Heard"]], "Swap Timeline for a section on risks", [["custom", "Risks"], ["heard", "Heard"]], "Risks:  | Heard: W2"],
    [[["custom", "Why now"], ["heard", "Heard"]], "Replace the title Why now with Why this quarter", [["custom", "Why this quarter"], ["heard", "Heard"]], "Why this quarter: W1 | Heard: W2"],
    [[["custom", "Why now"], ["heard", "Heard"]], "Change the heading Why now to Why this quarter and cut the line under it", [["custom", "Why this quarter"], ["heard", "Heard"]], "Why this quarter: W1 | Heard: W2"],
    [[["custom", "Why now"], ["custom", "Team"]], "Drop Why now and rename Team to Crew", [["custom", "Crew"]], "Crew: W2"],
    [[["custom", "Alpha"], ["custom", "Beta"]], "rename Alpha to One and Beta to Two, Two first", [["custom", "Two"], ["custom", "One"]], "Two: W2 | One: W1"],
    [[["custom", "Timeline"], ["heard", "Heard"]], "Call the timeline Roadmap", [["custom", "Roadmap"], ["heard", "Heard"]], "Roadmap: W1 | Heard: W2"],
  ] as [[string, string][], string, [string, string][], string][]) {
    v = await pageOf(from);
    build = edit(to);
    v = await P3.edit3(JOR, v.proposal.id, { instruction: ins }, O);
    check(`"${ins}": ${want}`, wordsIn(v) === want, wordsIn(v));
  }
  build = page();
  v = await pageOf([["custom", "New section"], ["custom", "Governance"]]);
  await realMutate((d) => void (d.proposals!.find((p) => p.id === v.proposal.id)!.p3!.blocks.find((b) => b.title === "New section")!.title = "Why now"));
  v = await P3.patch3(JOR, v.proposal.id, { money: v.p3.money }, O);
  check("a page on file with a block renamed before the two were kept in step, then fees saved: its words and its name stay", wordsIn(v) === "Why now: W1 | Governance: W2", wordsIn(v));

  // A page on file whose outline lost a section: its block comes back with it, whatever is done first.
  const lost = async () => {
    const l = await pageOf([["plan", "P one"], ["plan", "P two"], ["custom", "Why now"]]);
    await realMutate((d) => {
      const x = d.proposals!.find((p) => p.id === l.proposal.id)!.p3!;
      x.outline = x.outline.filter((q) => q.title !== "P two" && q.title !== "Why now");
    });
    return P3.get3(JOR, l.proposal.id, O);
  };
  const whole = "P one: W1 | P two: W2 | Why now: W3";
  for (const [name, act] of [
    ["the fees are saved", (l) => P3.patch3(JOR, l.proposal.id, { money: l.p3.money }, O)],
    ["the outline is saved as the app has it", (l) => set(l, l.p3.outline)],
    ["the blocks are put in order", (l) => P3.patch3(JOR, l.proposal.id, { order: l.p3.blocks.map((b) => b.id) }, O)],
    ["the page is built again", (l) => ((build = { blocks: [{ ...page().blocks[0], body: "For the team." }] }), P3.build3(JOR, l.proposal.id, {}, O))],
    ["the chat box changes the term", async (l) => {
      process.env.RN_AI_DRAFTS = "0";
      const e = await P3.edit3(JOR, l.proposal.id, { instruction: "term 9 months" }, O);
      process.env.RN_AI_DRAFTS = "1";
      return e;
    }],
  ] as [string, (l: V) => Promise<V>][]) {
    v = await act(await lost());
    check(`sections missing from the outline on file, then ${name}: every block stays, with its section back`, wordsIn(v) === whole && freeOf(v.p3.outline).map((q) => q.title).join() === "P one,P two,Why now", [wordsIn(v), v.p3.outline.map((q) => q.title)]);
  }
  v = await P3.patch3(JOR, v.proposal.id, { outline: v.p3.outline.filter((q) => q.title !== "P two") }, O);
  check("  and one the member takes out after that is gone", wordsIn(v) === "P one: W1 | Why now: W3", wordsIn(v));
  build = page();

  // A random walk, the same each run: whatever is done, each section keeps its own words and title.
  let seed = 20261225;
  const rnd = (n: number) => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) % n;
  const POOL = ["Plan", "Plan", "Scope", "概要", "計画", "Scope "];
  const wrong: string[] = [];
  let steps = 0;
  for (let run = 0; run < 16; run++) {
    await realMutate((d) => void (d.proposals = d.proposals!.slice(-20)));
    v = await pageOf([["plan", "Plan"], ["plan", "Plan"], ["heard", "Heard"], ["custom", "Scope"], ["custom", "概要"]]);
    const id = v.proposal.id;
    /** Each section's id with its block: by its place within its kind, as the page is laid out. */
    const now = () => {
      const seen: Record<string, number> = {};
      return new Map(v.p3.blocks.map((b) => [v.p3.outline.filter((s) => s.kind === b.kind)[(seen[b.kind] = (seen[b.kind] ?? -1) + 1)]?.id ?? `none-${b.id}`, b]));
    };
    let want = new Map([...now()].filter(([, b]) => !FIXED.includes(b.kind)).map(([k, b]) => [k, `${b.title.trim()}: ${b.body}`]));
    for (let i = 0; i < 14; i++) {
      const op = rnd(9);
      const at = [...now()].filter(([, b]) => !FIXED.includes(b.kind));
      const outlineNow = v.p3.outline;
      const [sid, b] = at[rnd(at.length)] ?? [];
      const t = POOL[rnd(POOL.length)];
      const known = new Set(outlineNow.map((s) => s.id));
      const gone = b ? `${b.title.trim()}: ${b.body}` : "";
      if (op === 0 && b) (v = await P3.patch3(JOR, id, { block: { id: b.id, title: t } }, O)), want.set(sid!, `${t.trim()}: ${b.body}`);
      if (op === 1 && b) (v = await set(v, outlineNow.map((s) => (s.id === sid ? { ...s, title: t } : s)))), want.set(sid!, `${t.trim()}: ${b.body}`);
      if (op === 2) v = await P3.patch3(JOR, id, { order: v.p3.blocks.map((q) => q.id).map((q) => [rnd(1000), q] as const).sort((m, n) => m[0] - n[0]).map((q) => q[1]) }, O);
      if (op === 3) v = await set(v, outlineNow.map((s) => [rnd(1000), s] as const).sort((m, n) => m[0] - n[0]).map((q) => q[1]));
      if (op === 4) v = await P3.patch3(JOR, id, { addBlock: { title: t, body: `A${run}-${i}`, after: v.p3.blocks[rnd(v.p3.blocks.length)].id } }, O);
      if (op === 5 && b && at.length > 2) (v = await P3.patch3(JOR, id, { removeBlock: b.id }, O)), want.delete(sid!);
      if (op === 6) (build = { blocks: [{ ...page().blocks[0], body: "For the team." }] }), (v = await P3.build3(JOR, id, {}, O));
      if (op === 7) v = await P3.patch3(JOR, id, { money: v.p3.money }, O);
      // One out and one in, in the same place, with a title already used.
      if (op === 8 && b && at.length > 2) (v = await set(v, outlineNow.map((s) => (s.id === sid ? { kind: s.kind, title: t, line: "" } : s)))), want.delete(sid!);
      steps++;
      const got = new Map([...now()].filter(([, q]) => !FIXED.includes(q.kind)).map(([k, q]) => [k, `${q.title.trim()}: ${q.body}`]));
      const fresh = [...got].filter(([k]) => !known.has(k) && !want.has(k));
      const lost = [...want].filter(([k, w]) => got.get(k) !== w);
      // A new section holds what it was given. One put in place of another comes empty, unless it has the same title: then it is that one, sent again without its id.
      const odd = fresh.filter(([, w]) => (op === 4 ? !w.endsWith(`: A${run}-${i}`) : op === 8 ? !w.endsWith(": ") && !(w === gone && w.startsWith(`${t.trim()}: `)) : true));
      if (lost.length || odd.length || got.size !== want.size + fresh.length) wrong.push(`run ${run} step ${i} op ${op}: ${JSON.stringify(lost)} ${JSON.stringify(odd)}`);
      want = got;
    }
  }
  check(`a random walk of ${steps} changes to the outline and the page, titles used twice included: no words lost or moved`, !wrong.length, wrong.slice(0, 4));
});

await section("9. Terms and the fees", async () => {
  const terms = (v: V) => v.p3.blocks.find((b) => b.kind === "terms")!;
  const fees = (v: V, m: Record<string, unknown>) => P3.patch3(JOR, v.proposal.id, { money: { ...v.p3.money, ...m } }, O);
  const clash = (v: V) => v.ready.filter((r) => /^Terms say/.test(r.label)).map((r) => r.label);
  const built = async () => {
    build = page();
    const s = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    const b = await P3.build3(JOR, s.proposal.id, { text: CALL }, O);
    return P3.patch3(JOR, b.proposal.id, { start: "Monday, January 11" }, O);
  };
  let v = await built();
  check("(the world: a page ready to share, its Terms from the fees)", v.canShare && /Initial term of 6 months/.test(terms(v).body) && /30 days' written notice/.test(terms(v).body), v.ready);
  v = await fees(v, { termMonths: 12, noticeDays: 60 });
  check("the term and notice change in the fees: Terms say the new ones, and Share stays open", /Initial term of 12 months/.test(terms(v).body) && /60 days' written notice/.test(terms(v).body) && !/\b6 months|30 days/.test(terms(v).body) && v.canShare, terms(v).body);
  process.env.RN_AI_DRAFTS = "0";
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "term 9 months" }, O);
  process.env.RN_AI_DRAFTS = "1";
  check("  changed in the chat box too", /Initial term of 9 months/.test(terms(v).body), terms(v).body);
  await realMutate((d) => void delete d.proposals!.find((p) => p.id === v.proposal.id)!.p3!.termsText);
  v = await fees(v, { termMonths: 4 });
  check("  and on a page from before Merlin kept what it wrote", /Initial term of 4 months/.test(terms(v).body), terms(v).body);

  const typed = `${terms(v).body}\n- Travel is billed at cost.`;
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: terms(v).id, body: typed } }, O);
  v = await fees(v, { termMonths: 12 });
  check("Terms the member changed stay theirs", terms(v).body === typed);
  check("  and state another term than the fees: Share stops, naming both", clash(v).join() === "Terms say 4 months, the fees say 12 months. Make them match" && !v.canShare && /^409 .*Terms say 4 months, the fees say 12 months. Make them match/.test((await refused(P3.publish3(JOR, v.proposal.id, {}, O))) ?? ""), v.ready);
  v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
  check("  a rebuild leaves them too", terms(v).body === typed);
  const says = async (body: string) => clash((v = await P3.patch3(JOR, v.proposal.id, { block: { id: terms(v).id, body } }, O)));
  v = await fees(v, { termMonths: 12, noticeDays: 30 });
  const both = "Initial term of 6 months. Either side may end with 30 days' written notice.";
  v = await fees(v, { termMonths: 6, noticeDays: 30 });
  const T12 = "Terms say 12 months, the fees say 6 months. Make them match";
  const N60 = "Terms say 60 days' notice, the fees say 30 days. Make them match";
  for (const [body, want] of [
    // Honest Terms: another number is about something else, or the fees' own is there too.
    [both, ""],
    [`${both} After month three, 60 days' notice.`, ""],
    [`${both} For cause, either side may end on 10 days' written notice.`, ""],
    ["For cause, either side may end on 10 days' written notice.", ""],
    [`${both} I give 14 days' notice of planned time off.`, ""],
    ["I give 14 days' notice of planned time off.", ""],
    [`${both} Confidentiality lasts for a term of 24 months.`, ""],
    ["Confidentiality lasts for a term of 24 months.", ""],
    [`${both} The non-solicitation commitment lasts 12 months.`, ""],
    ["The non-solicitation commitment lasts 12 months.", ""],
    ["Six-month term. Four weeks' notice either way.", ""],
    ["Either side may end this on one month's notice.", ""],
    ["Either side may end this with 31 days' notice.", ""],
    ["6 month term, 30 days' notice. It then becomes a one-month term, month to month.", ""],
    [`${both} Your current CRM contract is for 24 months.`, ""],
    ["Your current CRM contract is for 24 months.", ""],
    [`${both} The first 3 month commitment is fixed.`, ""],
    [`${both} Data is deleted within 30 days of the end.`, ""],
    ["Audits need 5 days' notice.", ""],
    ["Scope changes need 7 days' written notice.", ""],
    ["Clients may terminate for nonpayment after 10 days' notice.", ""],
    ["This is a 180-day engagement: 6 months, 30 days' notice.", ""],
    ["Half-year term.", ""],
    ["An initial term of 6 months, renewing for 12-month terms.", ""],
    ["Late invoices: 10 days' notice before work stops.", ""],
    ["We don't work with a competitor for 12 months.", ""],
    ["Reports cover the last 12 months.", ""],
    ["A minimum of 12 months of data is needed.", ""],
    ["You own the work for 12 months of use and after.", ""],
    // Plainly another term, or another notice.
    ["Initial term of 12 months.", T12],
    ["The initial term is twelve (12) months.", T12],
    ["This is a twelve-month engagement.", T12],
    ["The agreement runs for 12 months.", T12],
    ["This agreement continues for 12 months.", T12],
    ["The engagement will last 12 months.", T12],
    ["The engagement is for a period of twelve (12) months.", T12],
    ["Minimum engagement: 12 months.", T12],
    ["Term: 12 months", T12],
    ["The term is one year.", T12],
    ["12 months minimum.", T12],
    ["We work together for 12 months from the start date.", T12],
    ["Either party may end it with sixty days’ written notice.", N60],
    ["Either party may cancel with sixty (60) days' written notice.", N60],
    ["You can cancel with 90 days written notification.", "Terms say 90 days' notice, the fees say 30 days. Make them match"],
    ["Notice period: 14 days.", "Terms say 14 days' notice, the fees say 30 days. Make them match"],
    ["Either side may leave on two weeks' notice.", "Terms say 14 days' notice, the fees say 30 days. Make them match"],
    ["Notice: 60 days.", N60],
  ] as const) {
    const got = (await says(body)).join("; ");
    if (got !== want) check(`Terms that read "${body}": ${want || "Share isn't stopped"}`, false, { got });
  }
  // The review's list: each honest clause alone and beside the fees' own words, then each plain contradiction.
  const HONEST = [
    "Calls cancelled with less than 2 days' notice count as used.", "I give 14 days' notice of planned leave.", "Workshops can be cancelled on 3 days' notice.", "Travel can be cancelled with 7 days' notice.", "Either party may end this agreement with 10 days' notice if the other files for bankruptcy.", "Either party may terminate on 5 days' written notice for material default.", "If you are acquired, you may end this on 15 days' notice.", "During the final month, 7 days' notice is enough to end it.",
    "Any follow-on project is a three-month engagement.", "My usual engagement lasts 12 months; this one is shorter.", "Most clients choose a nine-month term.", "It rolls into one-month terms when it ends.", "Each renewal is a 3 month term.", "The agreement renews for 12 month terms.", "Month to month after that, with a 1 month commitment each time.", "The add-on carries a 2 month commitment.", "You can end the add-on with 14 days' notice.", "The add-on can be stopped with 10 days' notice.",
    "Your lease agreement runs for 36 months.", "The HubSpot contract runs for 12 months.", "New hires sign a 24-month agreement.", "Sales reps are on a 3 month contract.", "Either side may ask for a new start date with 5 days' notice.", "I may bring in a colleague on 10 days' notice.", "Work product stays yours for ever.", "Records are kept for 24 months.", "Records are kept for a term of 24 months.", "Indemnities survive for a term of 24 months.", "The liability cap applies for 12 months.", "Referral fees run for 12 months.",
    "Hiring my team directly within 12 months of the end carries a fee.", "Half a year, then month to month.", "Twenty-six weeks.", "Six (6) months. Thirty (30) days' notice.", "26-week term, one month's notice.", "Four weeks' notice from either side.", "One calendar month notice.", "Term: half a year.", "I am out two weeks in August, with 30 days' notice.", "Office access ends on 1 day's notice.", "Either side may end a statement of work with 15 days' notice.", "The kickoff can be moved with 3 days' notice.", "If fees are not paid I may stop work on 5 days' notice.", "I may stop work with 5 days' notice when expenses are not reimbursed.", "Interviews cancelled with 1 day's notice are billed.", "You may leave the reference program with 10 days' notice.", "We will meet weekly for 6 months.", "The board seat has a 12 month term.", "The engagement is 2 days a week for 6 months.", "Exclusivity is a 12-month commitment.",
  ];
  const PLAIN = [
    "This engagement runs for 9 months.", "The contract lasts one year.", "Initial term: 12 months.", "- Initial term of 3 months.", "The agreement will run for twelve months.", "Fixed term of 9 months.", "This is a 12-month engagement.", "A three-month contract from January 11.", "The term is 12 months.", "The initial term is nine (9) months.", "Our agreement is for an initial period of 12 months.", "Commitment: 12 months.", "Either side may end this agreement with 60 days' written notice.", "Either party can terminate on 90 days' notice.", "Notice period: 60 days.", "60 days' notice either way.", "You may cancel at any time with two weeks' notice.", "To end the engagement, give 14 days' notice.", "Termination requires ninety (90) days written notice.", "Ending early takes three months' notice.", "Notice of 45 days ends this agreement.", "The engagement shall continue for a period of 18 months.", "We will work together for 9 months.", "Minimum term of 12 months.",
    "The term of this agreement is 12 months.", "This agreement has a term of 12 months."
  ];
  const stops: string[] = [];
  for (const own of ["", `${both} `]) for (const c of HONEST) if ((await says(`${own}${c}`)).length) stops.push(`${own}${c}`);
  check(`${HONEST.length} honest clauses, alone and beside the fees' own: Share isn't stopped`, !stops.length, stops);
  const missed: string[] = [];
  for (const c of [...PLAIN, "Initial term of 12 months. The first review is after 6 months.", "Initial term of 12 months. Your CRM contract is for 6 months.", "Either side may end with 90 days' notice. Audits need 30 days' notice.", "Twelve-month term, 60 days' notice."]) if (!(await says(c)).length) missed.push(c);
  check(`${PLAIN.length} plain contradictions stop it, and another number doesn't hide one`, !missed.length, missed);
  v = await fees(v, { termMonths: 1, noticeDays: 30 });
  check("one month reads as one month", (await says("An initial term of 6 months.")).join() === "Terms say 6 months, the fees say 1 month. Make them match");
});

await section("10. What Merlin's answer makes up", async () => {
  const facts = "Vera Tran signs for Alderbrook Labs.";
  outline = { ...OUTLINE, sections: OUTLINE.sections.map((s) => ({ ...s, line: s.kind === "heard" ? "Priya Raman wants 3 new pods." : s.line })) };
  const plant = `${facts} The team hired eight account executives this year. They lost 4 managers. Priya Raman runs the desk. The desk is \"badly run\". We are an award-winning team.`;
  const flagsOf = (v: V, block: string) => v.p3.flags.filter((f) => f.block === block);
  const planted = (v: V, block: string) => {
    const fs = flagsOf(v, block);
    return { kinds: [...new Set(fs.map((f) => f.kind))].sort().join(), words: fs.map((f) => f.words) };
  };
  build = { blocks: page().blocks.map((b) => (b.block_id === "heard" ? { ...b, body: plant } : b)) };
  let v = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
  const id = v.proposal.id;
  v = await P3.build3(JOR, id, { text: CALL }, O);
  await P3.patch3(JOR, id, { start: "Monday, January 11" }, O);
  let heard = v.p3.blocks.find((b) => b.kind === "heard")!;
  const p1 = planted(v, heard.id);
  check("a page: the made-up number, name, quote and claim are each flagged, though the outline said two of them", p1.kinds === "claim,figure,name,quote" && !/Priya|\b4 managers|badly run|award-winning/.test(heard.body), { p1, body: heard.body });
  check("  the client, the signer and what the call said are left alone", heard.body.startsWith(`${facts} The team hired eight account executives this year.`), heard.body);
  check("  Share is stopped", !v.canShare && /^409 .*What we heard/.test((await refused(P3.publish3(JOR, id, {}, O))) ?? ""));
  outline = OUTLINE;

  const mine = "Priya Raman told me they lost 4 managers. We are an award-winning team, and \"badly run\" is how I would put it.";
  v = await P3.patch3(JOR, id, { block: { id: heard.id, body: mine } }, O);
  check("the member types the same words: nothing is flagged, and Share opens", v.p3.blocks.find((b) => b.id === heard.id)!.body === mine && !flagsOf(v, heard.id).length && v.canShare, { f: v.p3.flags, r: v.ready });
  const plan = v.p3.blocks.find((b) => b.kind === "plan")!;
  build = { heading: "The first 90 days", body: "Priya Raman joins the weekly review, with the 4 managers they lost in mind." };
  v = await P3.ask3(JOR, id, { block: plan.id, instruction: "Bring Priya in" }, O);
  check("  and Merlin may use them after that", !flagsOf(v, plan.id).length, flagsOf(v, plan.id));

  await realMutate((d) => void (d.proposals!.find((p) => p.id === id)!.fields["provider.company"] = "Reyes Growth"));
  build = { heading: "The first 90 days", body: "Jordan Reyes of Reyes Growth works with Vera Tran at Alderbrook Labs. Harborline Data had the same start. They closed 7 offices. Tomas Lindqvist agreed. The plan is \"moon shaped\". Results are guaranteed." };
  v = await P3.ask3(JOR, id, { block: plan.id, instruction: "Say who is involved" }, O);
  const after = v.p3.blocks.find((b) => b.id === plan.id)!;
  const p2 = planted(v, plan.id);
  check("Ask Merlin: the same four are flagged and stop Share", p2.kinds === "claim,figure,name,quote" && !/7 offices|Lindqvist|moon shaped|guaranteed/.test(after.body) && !v.canShare, { p2, body: after.body });
  check("  the member, their firm, the client, the signer and a case's client are left alone", after.body.startsWith("Jordan Reyes of Reyes Growth works with Vera Tran at Alderbrook Labs. Harborline Data had the same start."), after.body);
  heard = v.p3.blocks.find((b) => b.id === heard.id)!;
  check("  the member's own block isn't touched", heard.body === mine && !flagsOf(v, heard.id).length);
  v = await P3.patch3(JOR, id, { block: { id: plan.id, title: "Weeks with Tomas Lindqvist", body: "Tomas Lindqvist closes 7 offices with me." } }, O);
  build = { blocks: page().blocks.filter((b) => b.block_id !== "plan") };
  v = await P3.build3(JOR, id, { text: CALL }, O);
  check("a title and words the member typed aren't flagged by a later build", !v.p3.flags.length && v.canShare, { f: v.p3.flags, r: v.ready });
});

await section("11. Options, titles and refused figures", async () => {
  const ready = async (p: Promise<V>) => {
    let v = await p;
    build = page();
    v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
    return P3.patch3(JOR, v.proposal.id, { start: "Monday, January 11" }, O);
  };
  const two = (a: { name: string; about: string }, b: { name: string; about: string }) => ({ ...OUTLINE, options: [a, b], money_rows: [{ ...OUTLINE.money_rows[0], option: a.name }, { ...OUTLINE.money_rows[0], label: "Advisory", option: b.name }] });
  const start = () => P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
  outline = two({ name: "The Tomas Lindqvist way", about: "Used by Globex Holdings, 41% faster" }, { name: "Advisory", about: "One call a week with Vera Tran" });
  let v = await ready(start());
  let opts = v.p3.money.options!;
  check("an option's made-up name becomes a plain one, with a flag, and a made-up description is left out", opts[0].name === "Option 1" && !opts[0].about && v.p3.flags.some((f) => f.at === "option" && f.block === opts[0].id) && v.p3.money.rows.some((r) => r.option === opts[0].id && r.amount === 18500), { opts, f: v.p3.flags });
  check("  an honest one stays as written", opts[1].name === "Advisory" && opts[1].about === "One call a week with Vera Tran", opts[1]);
  check("  Share waits for the name, and nothing of it is on the client's page", !v.canShare && v.ready.some((r) => r.label === "Option 1: name to confirm") && !/Lindqvist|Globex/.test(JSON.stringify(v.preview)), v.ready);
  v = await P3.patch3(JOR, v.proposal.id, { money: { ...v.p3.money, noticeDays: 30 } }, O);
  check("  saving the fees without naming it changes nothing", !v.canShare);
  v = await P3.patch3(JOR, v.proposal.id, { money: { ...v.p3.money, options: opts.map((o, i) => (i ? o : { ...o, name: "The Tomas Lindqvist way" })) } }, O);
  check("  the member names it, in any words: no flag, and Share opens", v.p3.money.options![0].name === "The Tomas Lindqvist way" && !v.p3.flags.length && v.canShare, { f: v.p3.flags, r: v.ready });

  outline = OUTLINE;
  v = await ready(start());
  const m = v.p3.money;
  build = { role: "", start: "", days_a_week: "", term_months: 6, notice_days: 30, options: [{ name: "Lead", about: "Trusted by Globex Holdings" }, { name: "The Globex Holdings plan", about: "" }], sections: OUTLINE.sections, money_rows: [{ ...OUTLINE.money_rows[0], option: "Lead" }, { ...OUTLINE.money_rows[0], label: "Advisory", amount: 0, option: "The Globex Holdings plan" }], changes: ["Option added"] };
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "offer two ways to work" }, O);
  opts = v.p3.money.options!;
  check("options added in the chat box are checked the same way", m.rows.length === 1 && opts[0].name === "Lead" && !opts[0].about && opts[1].name === "Option 2" && v.p3.flags.some((f) => f.at === "option"), { opts, f: v.p3.flags });
  // A page whose options were never checked: their words are no source.
  await realMutate((d) => void (d.proposals!.find((p) => p.id === v.proposal.id)!.p3!.money.options![0].about = "Used by Initech Partners, 41% faster"));
  const plan = v.p3.blocks.find((b) => b.kind === "plan")!;
  build = { heading: "The first 90 days", body: "Initech Partners got 41% faster this way." };
  v = await P3.ask3(JOR, v.proposal.id, { block: plan.id, instruction: "Say why" }, O);
  check("an option's unchecked words don't make the page's words true", !/Initech|41%/.test(v.p3.blocks.find((b) => b.id === plan.id)!.body), v.p3.blocks.find((b) => b.id === plan.id)!.body);

  // Only what the member changed is theirs, however much of the page comes with it.
  const FALSE = "Globex cut misses 41% in 5 weeks with Tomas Lindqvist.";
  const how = { kind: "how", title: "How we work", line: "" };
  outline = { ...OUTLINE, role: "Fractional CRO to Globex", sections: [...OUTLINE.sections.map((q) => (q.kind === "plan" ? { ...q, title: "The Globex playbook", line: FALSE } : q)), how], money_rows: [{ ...OUTLINE.money_rows[0], label: "Globex retainer" }] };
  const lie = { blocks: [...page().blocks.map((b) => (b.block_id === "plan" ? { ...b, title: "The Globex playbook", body: FALSE } : b)), { block_id: "how", title: "How we work", body: "Weekly calls.", heading: "How", quotes: [] }] };
  const about = (l: V) => l.p3.flags.filter((f) => /Globex/.test(f.words ?? "")).length;
  for (const [name, act] of [
    ["another section removed", (l) => P3.patch3(JOR, l.proposal.id, { outline: l.p3.outline.filter((q) => q.kind !== "how") }, O)],
    ["the outline sent back as it was, without ids", (l) => P3.patch3(JOR, l.proposal.id, { outline: l.p3.outline.map(({ id: _i, ...q }) => q) }, O)],
    ["the fees sent back as they were", (l) => P3.patch3(JOR, l.proposal.id, { money: l.p3.money }, O)],
    ["the title, role and start sent back as they were", (l) => P3.patch3(JOR, l.proposal.id, { title: l.proposal.title, role: l.p3.role, start: l.p3.start ?? "" }, O)],
  ] as [string, (l: V) => Promise<V>][]) {
    v = await act(await start());
    build = lie;
    v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
    check(`${name}: what Merlin made up is still flagged`, about(v) >= 2 && !/41%|Lindqvist/.test(v.p3.blocks.find((b) => b.kind === "plan")!.body), { f: v.p3.flags.map((f) => f.words), b: v.p3.blocks.find((b) => b.kind === "plan")!.body });
  }
  const lied = v.p3.blocks.find((b) => b.kind === "plan")!;
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: lied.id, title: lied.title, heading: lied.heading, body: "- Days 1 to 30: listen" }, start: "Monday, January 11" }, O);
  check("  a whole block sent with only its words changed: its title is still to settle", !v.canShare && v.p3.flags.some((f) => f.at === "title"), v.p3.flags);
  v = await P3.patch3(JOR, v.proposal.id, { addBlock: { title: lied.title, body: lied.body } }, O);
  build = { heading: "H", body: "Like Globex, calls every week." };
  v = await P3.ask3(JOR, v.proposal.id, { block: v.p3.blocks.find((b) => b.kind === "how")!.id, instruction: "Say why" }, O);
  check("  copying the block doesn't make its title true elsewhere", !/Globex/.test(v.p3.blocks.find((b) => b.kind === "how")!.body), v.p3.blocks.find((b) => b.kind === "how")!.body);
  v = await start();
  v = await P3.patch3(JOR, v.proposal.id, { outline: v.p3.outline.map((q) => (q.kind === "plan" ? { ...q, title: "The Globex playbook, mine" } : q)) }, O);
  build = { blocks: lie.blocks.map((b) => (b.block_id === "plan" ? { ...b, body: "The Globex playbook, week by week." } : b)) };
  v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
  check("  a title the member did change is theirs", !about(v) && /Globex playbook/.test(v.p3.blocks.find((b) => b.kind === "plan")!.body), v.p3.flags);

  // The role, the start and the fees' names in Merlin's words.
  const dressed = (role: string, startOn: string, label: string, once: string) => ({ ...OUTLINE, role, start: startOn, money_rows: [{ ...OUTLINE.money_rows[0], label }, { ...OUTLINE.money_rows[0], label: once, cadence: "one-time" }] });
  const worn = (l: V) => [l.p3.role, l.p3.start, ...l.p3.money.rows.map((q) => q.label)].join(" | ");
  outline = dressed("CRO, as at Globex", "Monday, March 9", "Globex retainer", "The Tomas Lindqvist kickoff");
  v = await start();
  check("a role, a start and fee names nobody said: the member's own title, a start to confirm, plain names", worn(v) === "Fractional CRO |  | Monthly fee | One-time fee" && !/Globex|Lindqvist|March/.test(JSON.stringify(v.preview) + JSON.stringify(v.p3.outline)), worn(v));
  outline = dressed("Interim sales leader", "As soon as the board meets", "Monthly retainer", "Kickoff");
  v = await start();
  check("  a start in words nobody said is to confirm too, and honest names stay", worn(v) === "Interim sales leader |  | Monthly retainer | Kickoff", worn(v));
  outline = dressed("Fractional CRO", "Monday, January 11", "Monthly retainer", "Kickoff");
  v = await P3.start3(JOR, { text: `${CALL}\nJordan Reyes: I can start Monday, January 11.`, companyName: "Alderbrook Labs" }, O);
  check("  a start the call said stays", worn(v) === "Fractional CRO | Monday, January 11 | Monthly retainer | Kickoff", worn(v));
  const startsAs: string[] = [];
  const next = (md: string) => new Date([0, 1].map((y) => Date.parse(`${md}, ${new Date().getUTCFullYear() + y} UTC`)).find((q) => q >= Date.now() - DAY)!);
  const weekday = (off: number) => new Date(next("January 11").getTime() + off * DAY).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  for (const [said, wrote, want] of [
    ["the eleventh of January", "January 11", "January 11"],
    ["the eleventh of January", "the eleventh of January", "the eleventh of January"],
    ["January eleventh", `${weekday(0)}, January 11`, `${weekday(0)}, January 11`],
    ["January the eleventh", "January 11th", "January 11th"],
    ["January 11", "January eleventh", "January eleventh"],
    ["January eleventh", `${weekday(1)}, January 11`, ""],
    ["Monday the 11th of January", "Monday, January 11", "Monday, January 11"],
    ["the twenty-first of February", "February 21", "February 21"],
    ["February thirty first", "February thirty-first", "February thirty-first"],
    ["the first of March", "March 1", "March 1"],
    ["the eleventh of January", "January 12", ""],
    ["the eleventh of January", "February eleventh", ""],
    ["the twenty-first of February", "February 1", ""],
    ["the first of March", "March twenty-first", ""],
  ]) {
    outline = { ...OUTLINE, start: wrote };
    const l = await P3.start3(JOR, { text: `${CALL}\nJordan Reyes: I can start on ${said}.`, companyName: "Alderbrook Labs" }, O);
    if ((l.p3.start ?? "") !== want) startsAs.push(`${said} / ${wrote}: ${l.p3.start}`);
  }
  check("  a day said or written in words is that day, and another day isn't", !startsAs.length, startsAs);
  outline = { ...OUTLINE, money_rows: ["Globex retainer", "Tomas Lindqvist hours", "Initech days"].map((label, i) => ({ ...OUTLINE.money_rows[0], label, from_month: i ? 4 : 0 })) };
  const three = await start();
  check("  fee names that all fail are told apart", three.p3.money.rows.map((q) => q.label).join() === "Monthly fee,Monthly fee 2,Monthly fee 3", worn(three));
  v = await sayYes(v);
  v = await P3.patch3(JOR, v.proposal.id, { role: "CRO, the Initech way", start: "After the Initech offsite", money: { ...v.p3.money, rows: v.p3.money.rows.map((q, i) => (i ? q : { ...q, label: "Initech retainer" })) } }, O);
  const askFor = (role: string, startOn: string, labels: string[]) => ({ role, start: startOn, days_a_week: "", term_months: 6, notice_days: 30, options: [], sections: OUTLINE.sections, money_rows: v.p3.money.rows.map((q, i) => ({ ...OUTLINE.money_rows[0], label: labels[i], amount: q.amount ?? 0, cadence: q.cadence })), changes: ["x"] });
  build = askFor(v.p3.role, v.p3.start!, ["Initech retainer", "Globex kickoff"]);
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "tidy it up" }, O);
  check("in the chat box: what the member typed stays, a made-up fee name is a plain one", worn(v) === "CRO, the Initech way | After the Initech offsite | Initech retainer | One-time fee", worn(v));
  build = askFor(v.p3.role, v.p3.start!, ["Travel expenses", "Copywriting"]);
  const everyday = await P3.edit3(JOR, v.proposal.id, { instruction: "tidy it up" }, O);
  check("  everyday fee names stay", everyday.p3.money.rows.map((q) => q.label).join() === "Travel expenses,Copywriting", worn(everyday));
  await P3.patch3(JOR, v.proposal.id, { money: v.p3.money }, O);
  build = askFor("CRO for Globex", "Monday, March 9", ["Initech retainer", "One-time fee"]);
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "make it stronger" }, O);
  check("  a made-up role and start over the member's: theirs stay", worn(v) === "CRO, the Initech way | After the Initech offsite | Initech retainer | One-time fee", worn(v));
  build = askFor("CRO, the Initech way", "Monday, March 9", ["Initech retainer", "Discovery sprint"]);
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "start Monday, March 9 and call the one-time fee Discovery sprint" }, O);
  check("  and what they ask for there is theirs", worn(v) === "CRO, the Initech way | Monday, March 9 | Initech retainer | Discovery sprint", worn(v));

  // A deleted block, put back.
  outline = { ...OUTLINE, sections: OUTLINE.sections.map((q) => (q.kind === "plan" ? { ...q, title: "The Globex playbook" } : q)) };
  v = await start();
  build = { blocks: page().blocks.map((b) => (b.block_id === "plan" ? { ...b, title: "The Globex playbook" } : b)) };
  v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
  v = await P3.patch3(JOR, v.proposal.id, { start: "Monday, January 11" }, O);
  const goneOne = v.p3.blocks.find((b) => b.kind === "plan")!;
  v = await P3.patch3(JOR, v.proposal.id, { removeBlock: goneOne.id }, O);
  v = await P3.patch3(JOR, v.proposal.id, { addBlock: { title: goneOne.title, heading: goneOne.heading, body: goneOne.body } }, O);
  check("a deleted block put back: its made-up title is still to settle", !v.canShare && v.ready.some((q) => q.label === "Section title: Globex to confirm"), v.ready);
  const backId = v.p3.blocks.find((b) => b.title === goneOne.title)!.id;
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: backId, title: goneOne.title } }, O);
  check("  typed by the member, it is theirs", v.canShare, v.ready);
  const libr = await P3.saveBlock3(JOR, v.proposal.id, { block: backId, name: "Playbook" });
  outline = OUTLINE;
  v = await start();
  build = page();
  v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
  v = await P3.insertSaved3(JOR, v.proposal.id, { saved: libr.blocks[0].id }, O);
  check("  and a block from their own library keeps its title", !v.p3.flags.length, v.p3.flags);

  // A title nobody said.
  outline = { ...OUTLINE, sections: OUTLINE.sections.map((q) => (q.kind === "plan" ? { ...q, title: "The Globex playbook" } : q)) };
  v = await start();
  build = { blocks: page().blocks.map((b) => (b.block_id === "plan" ? { ...b, title: "The Globex playbook" } : b)) };
  v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
  v = await P3.patch3(JOR, v.proposal.id, { start: "Monday, January 11" }, O);
  const titled = () => v.p3.blocks.find((b) => b.kind === "plan")!;
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: titled().id, body: "- Days 1 to 30: listen" } }, O);
  check("a made-up name in a section's title: editing the words under it leaves it to settle", !v.canShare && v.ready.some((r) => r.label === "Section title: Globex to confirm"), v.ready);
  const kept = v;
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: titled().id, title: "The Globex playbook" } }, O);
  check("  the member types the same title: it is theirs", v.canShare, v.ready);
  void kept;
  outline = OUTLINE;
  v = await start();
  // One made before the title itself was checked.
  await realMutate((d) => void (d.proposals!.find((p) => p.id === v.proposal.id)!.title = "Grow 340% the way Globex did"));
  v = await P3.build3(JOR, v.proposal.id, { manual: true }, O);
  const cover = v.p3.blocks.find((b) => b.kind === "cover")!;
  check("a page laid out by hand doesn't take Merlin's own title on trust", !/340|Globex/.test(cover.heading) && v.p3.flags.some((f) => f.block === cover.id), cover);
  v = await start();
  await P3.patch3(JOR, v.proposal.id, { title: "Grow 340% the way Globex did, my words" }, O);
  v = await P3.build3(JOR, v.proposal.id, { manual: true }, O);
  check("  a title the member typed stays", /340% the way Globex did, my words/.test(v.p3.blocks.find((b) => b.kind === "cover")!.heading) && !v.p3.flags.length, v.p3.flags);

  outline = { ...OUTLINE, title: "Grow 340% the way Globex did" };
  v = await start();
  check("a proposal's own title with a made-up name or number in it: the plain one, and the log says so", v.proposal.title === "Proposal for Alderbrook Labs" && v.preview && !/340|Globex/.test(JSON.stringify(v.preview)) && v.p3.log.some((l) => /^Title /.test(l.text)) && !v.p3.flags.length, { t: v.proposal.title, l: v.p3.log.map((l) => l.text) });
  outline = OUTLINE;
  v = await start();
  check("  an honest one stays", v.proposal.title === OUTLINE.title && !v.p3.log.some((l) => /^Title /.test(l.text)), v.proposal.title);

  // A budget is not a price.
  const T1 = `Marcus Bell: Our budget is twelve thousand a month, that is all we have.
Jordan Reyes: I can't do twelve. My fee is eighteen thousand five hundred a month.
Marcus Bell: Let me think about it. A six-month term, thirty days notice.
Marcus Bell: Every quarter the forecast is a guess until week ten.`;
  const row = [{ ...OUTLINE.money_rows[0], said_at: "", amount: 12000 }];
  outline = { ...OUTLINE, money_rows: row };
  v = await P3.start3(JOR, { text: T1, companyName: "Alderbrook Labs" }, O);
  const answer = { role: "", start: "", days_a_week: "", term_months: 6, notice_days: 30, options: [], sections: OUTLINE.sections.slice(0, 2), money_rows: row, changes: ["Plan removed"] };
  build = answer;
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "remove the plan" }, O);
  check("a budget the call named doesn't become the fee on an unrelated change", !v.p3.money.rows.some((r) => r.amount === 12000), v.p3.money.rows);
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "make it $12,000 a month after all" }, O);
  check("  it does when the member types it", v.p3.money.rows.some((r) => r.amount === 12000), v.p3.money.rows);
});

await section("12. What the check and the price reader are told", async () => {
  const NAMES = { companyName: "Alderbrook Labs" };
  const heardIn = (v: V) => v.p3.blocks.find((b) => b.kind === "heard")!;
  const withHeard = (body: string, o: Record<string, unknown> = {}) => ({ blocks: page().blocks.map((b) => (b.block_id === "heard" ? { ...b, body, ...o } : b)) });

  // Who the member is: another speaker's own fee is not theirs, in the start and in the guess before it.
  const NOT_MINE = `Marcus Bell: My fee is nine thousand a month, that's what our own customers pay.
Jordan Reyes: Understood. Tell me about the team, and what the forecast looks like today.
Marcus Bell: Every quarter the forecast is a guess until week ten.`;
  let v = await P3.start3(JOR, { text: NOT_MINE, manual: true, ...NAMES }, O);
  check("someone else's own fee on the call is no fee row", !v.p3.money.rows.some((r) => r.amount), v.p3.money.rows);
  check("  nor in the guess before anything is saved", !(await P3.peek3(JOR, NOT_MINE)).fees.length, (await P3.peek3(JOR, NOT_MINE)).fees);

  // Not sure enough for a row: the member is asked, and nothing uses the figure until they answer.
  const COOL = `[00:01:10] Marcus Bell: Every quarter the forecast is a guess until week ten, and reviews run on instinct.
[00:22:10] Jordan Reyes: My fee is eighteen five a month.
[00:22:20] Marcus Bell: Yikes.`;
  const asks = (x: V) => (x.p3.src.ask ? [`${x.p3.src.ask.quote} @${x.p3.src.ask.at}: ${x.p3.src.ask.rows.map((r) => `${r.amount} ${r.cadence}`).join()}`] : []);
  v = await P3.start3(JOR, { text: COOL, manual: true, ...NAMES }, O);
  check("a price nobody said yes to is asked about, with its words and when it was said", asks(v).join() === "My fee is eighteen five a month @00:22:10: 18500 monthly" && v.p3.log.some((l) => l.text === "Pricing: $18,500 a month was heard, for you to confirm") && !v.p3.money.rows.some((r) => r.amount), v.p3.log.map((l) => l.text));
  outline = OUTLINE;
  v = await P3.start3(JOR, { text: COOL, ...NAMES }, O);
  check("  Merlin's own row with that figure is to confirm", v.p3.money.rows.length === 1 && v.p3.money.rows[0].amount === null && asks(v).length === 1, v.p3.money.rows);
  build = withHeard("The work is $18,500 a month.");
  v = await P3.build3(JOR, v.proposal.id, { text: COOL }, O);
  check("  and Merlin can't write it on the page either", !/18,500/.test(heardIn(v).body) && v.p3.flags.some((f) => f.words === "$18,500"), { b: heardIn(v).body, f: v.p3.flags });
  v = await P3.patch3(JOR, v.proposal.id, { money: { ...v.p3.money, termMonths: 6, rows: [{ id: "r1", label: "Monthly retainer", amount: 18500, cadence: "monthly" }] } }, O);
  build = { heading: "What we heard", body: "The work is $18,500 a month." };
  v = await P3.ask3(JOR, v.proposal.id, { block: heardIn(v).id, instruction: "Say the price" }, O);
  check("  once the member sets it, it may be used", /18,500/.test(heardIn(v).body), heardIn(v).body);
  v = await P3.start3(JOR, { text: CALL, ...NAMES }, O);
  check("  a price Merlin's reading and the rules agree on asks nothing", !asks(v).length && v.p3.money.rows[0]?.amount === 18500, v.p3.log.map((l) => l.text));
  v = await P3.start3(JOR, { text: CALL, manual: true, ...NAMES }, O);
  check("  by the rules alone the same price is asked about, never filled in", asks(v).length === 1 && !v.p3.money.rows.some((r) => r.amount) && !v.canShare, v.p3.money.rows);
  v = await sayYes(v);
  check("  a yes fills it in, with where it was heard, and the question is gone", v.p3.money.rows[0]?.amount === 18500 && v.p3.money.rows[0].source === "call 00:12:40" && !v.p3.src.ask, v.p3.money.rows);

  // Merlin's own reading, with nobody's fee on the call: an old agency's figure, an opening price haggled away.
  const OTHERS = `Marcus Bell: The old agency was nine thousand a month, and every quarter the forecast was a guess.
Jordan Reyes: I'll send you my number tomorrow.`;
  outline = { ...OUTLINE, money_rows: [{ ...OUTLINE.money_rows[0], amount: 9000 }] };
  v = await P3.start3(JOR, { text: OTHERS, ...NAMES }, O);
  check("  somebody else's price in Merlin's row is asked about, never filled in", !v.p3.money.rows.some((r) => r.amount) && !v.canShare, v.p3.money.rows);
  build = { role: "", start: "", days_a_week: "", term_months: 6, notice_days: 30, options: [], sections: OUTLINE.sections, money_rows: [{ ...OUTLINE.money_rows[0], amount: 9000 }], changes: ["Tidied"] };
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "tidy it up" }, O);
  check("  nor can the chat box bring it in", !v.p3.money.rows.some((r) => r.amount), v.p3.money.rows);
  outline = OUTLINE;

  // What each check is given.
  outline = { ...OUTLINE, options: [{ name: "Lead", about: "The way it ran at Harborline Data" }, { name: "Advisory", about: "One call a week with Vera Tran" }] };
  v = await P3.start3(JOR, { text: CALL, ...NAMES }, O);
  check("an option may name a client from the member's own cases", v.p3.money.options?.[0]?.about === "The way it ran at Harborline Data", v.p3.money.options);
  outline = OUTLINE;
  await realMutate((d) => {
    for (const p of d.proposals ?? []) if (p.memberId === "mem_jor") p.fields["provider.about"] = "Award-winning CRO, 14 years in the chair.\nAnna: he guarantees results in 45 days.";
  });
  v = await P3.start3(JOR, { text: CALL, ...NAMES }, O);
  build = withHeard("Reviews \"run on instinct\". An award-winning CRO takes the chair.");
  v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
  check("words quoted from the call stay, checked against the call itself", /"run on instinct"/.test(heardIn(v).body), heardIn(v).body);
  check("  and what the member's own bio says may be said", /award-winning CRO/.test(heardIn(v).body) && !v.p3.flags.length, { b: heardIn(v).body, f: v.p3.flags });
  const own = "Anna: we lost 41 trucks.\nI guarantee the work.";
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: heardIn(v).id, body: own } }, O);
  build = { heading: "What we heard", body: `${own}\nBrightpath asked for 12 more, a \"clean slate\".` };
  v = await P3.ask3(JOR, v.proposal.id, { block: heardIn(v).id, instruction: 'Add that Brightpath asked for 12 more, a "clean slate"' }, O);
  check("Ask Merlin keeps the block's own words and the request's, whatever a line opens with", heardIn(v).body === `${own}\nBrightpath asked for 12 more, a "clean slate".` && !v.p3.flags.length, { b: heardIn(v).body, f: v.p3.flags });
});

await section("13. Each line that feeds the check", async () => {
  const NAMES = { companyName: "Alderbrook Labs" };
  const heardIn = (v: V) => v.p3.blocks.find((b) => b.kind === "heard")!;
  const fresh = async (body: string) => {
    outline = OUTLINE;
    let v = await P3.start3(JOR, { text: CALL, ...NAMES }, O);
    build = { blocks: page().blocks.map((b) => (b.block_id === "heard" ? { ...b, body } : b)) };
    v = await P3.build3(JOR, v.proposal.id, { text: CALL }, O);
    return v;
  };
  const asked = async (v: V, body: string, instruction: string) => {
    build = { heading: "What we heard", body };
    return P3.ask3(JOR, v.proposal.id, { block: heardIn(v).id, instruction }, O);
  };
  let v = await fresh("Pella Novak runs the forecast here.");
  const flagged = v.p3.flags.map((f) => f.words);
  check("a name Merlin made up is flagged", flagged.includes("Pella Novak"), v.p3.flags);
  v = await asked(v, "Pella Novak runs the forecast.", "Make it shorter");
  check("  and the change log says so in plain words", v.p3.log.some((l) => l.text === "To confirm: 1 name Merlin couldn't find in your sources"), v.p3.log.map((l) => l.text));
  check("  and rewriting the block doesn't clear it", v.p3.flags.some((f) => f.words === "Pella Novak"), { b: heardIn(v).body, f: v.p3.flags });
  v = await asked(v, "Tomas Ilves runs the forecast.", "Say that Tomas Ilves runs the forecast");
  check("a name in the request may be written", !v.p3.flags.length && /Tomas Ilves/.test(heardIn(v).body), v.p3.flags);

  v = await fresh("The forecast is a guess.");
  v = await P3.patch3(JOR, v.proposal.id, { block: { id: v.p3.blocks.find((b) => b.kind === "plan")!.id, body: "Pella Novak lost 8 trailers." } }, O);
  v = await asked(v, "Pella Novak lost 8 trailers.", "Use what I wrote in the plan");
  check("what the member typed in one block may be used in another", !v.p3.flags.length && /8 trailers/.test(heardIn(v).body), v.p3.flags);
  v = await P3.patch3(JOR, v.proposal.id, { signer: { name: "Ines Okafor", email: "ines@alderbrook.example", title: "CFO" } }, O);
  v = await asked(v, "Ines Okafor signs.", "Say who signs");
  check("the signer set after the page was written may be named", !v.p3.flags.length && /Ines Okafor/.test(heardIn(v).body), v.p3.flags);

  await realMutate((d) => {
    const p = (d.proposals ?? []).find((q) => q.id === v.proposal.id)!;
    p.fields["provider.company"] = "Tidewell Ridge Partners";
    // The days to pay are the member's standing ones: what their other proposals say.
    for (const q of d.proposals ?? []) if (q.memberId === "mem_jor" && q !== p) q.fields["billing.dueDays"] = "21";
  });
  v = await P3.patch3(JOR, v.proposal.id, { start: "September 14" }, O);
  const facts = "The first day is September 14. Tidewell Ridge Partners sends the invoice. Invoices are due in 21 days.";
  v = await asked(v, facts, "Put the facts in");
  check("the start, the member's firm and the days to pay may be written", !v.p3.flags.length && heardIn(v).body === facts, { b: heardIn(v).body, f: v.p3.flags });

  // The same number of something else was said ("eight account executives"), so only these words make it true.
  v = await fresh("The forecast is a guess.");
  v = await asked(v, "The team runs 8 forklifts.", "Say the team runs 8 forklifts");
  check("a count in the request is good for what the request counts", !v.p3.flags.length && /8 forklifts/.test(heardIn(v).body), v.p3.flags);
  v = await asked(v, "The team runs 8 pallets.", "Make it shorter");
  check("  and for nothing else", v.p3.flags.some((f) => f.words?.startsWith("8")), { b: heardIn(v).body, f: v.p3.flags });
  v = await fresh("The forecast is a guess.");
  await realMutate((d) => {
    const x = (d.proposals ?? []).find((p) => p.id === v.proposal.id)!.p3!;
    x.blocks.find((b) => b.kind === "heard")!.body = "The team runs 8 forklifts.";
  });
  v = await asked(v, "The team runs 8 forklifts today.", "Make it warmer");
  check("a block from before its counts were kept can still be rewritten", !v.p3.flags.length && /8 forklifts/.test(heardIn(v).body), v.p3.flags);

  outline = { ...OUTLINE, title: 'Past "run on instinct"', options: [{ name: "Lead", about: "The way the miss went to 8%" }, { name: "Advisory", about: "One call a week with Vera Tran" }] };
  v = await P3.start3(JOR, { text: CALL, ...NAMES }, O);
  check("a title may quote the call", v.proposal.title === 'Past "run on instinct"', v.proposal.title);
  check("an option may use a number from the member's own case", v.p3.money.options?.[0]?.about === "The way the miss went to 8%", v.p3.money.options);
  build = { role: "", start: "", days_a_week: "", term_months: 6, notice_days: 30, options: [{ name: "Lead", about: "The team of 8 forklifts" }, { name: "Advisory", about: "One call a week with Vera Tran" }], sections: OUTLINE.sections, money_rows: OUTLINE.money_rows, changes: ["Option changed"] };
  v = await P3.edit3(JOR, v.proposal.id, { instruction: "make the first option about their 8 forklifts" }, O);
  check("  or one from the request", v.p3.money.options?.[0]?.about === "The team of 8 forklifts", v.p3.money.options);

  const CHARGES = `Marcus Bell: I charge nine thousand a month.
Jordan Reyes: Okay.
Marcus Bell: Every quarter the forecast is a guess until week ten.`;
  check("what another speaker charges is no fee in the guess", !(await P3.peek3(JOR, CHARGES)).fees.length, (await P3.peek3(JOR, CHARGES)).fees);
  v = await P3.start3(JOR, { text: CHARGES, manual: true, ...NAMES }, O);
  check("  nor a fee row", !v.p3.money.rows.some((r) => r.amount), v.p3.money.rows);
  outline = OUTLINE;
});

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
