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
    evidence: { mem_jor: [ecase("ev_forecast001", { title: "Forecast the board could trust", clientName: "Kestrel Bio", problems: ["Forecast accuracy"], outcomes: [{ k: "Forecast miss", before: "31%", after: "8%" }], text: "The forecast missed every quarter and pipeline reviews ran on instinct. I rebuilt the pipeline review and the forecast call, and coached the managers weekly. The forecast miss went from 31% to 8% in two quarters." })] },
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
[00:12:40] Jordan Reyes: It is eighteen thousand five hundred a month.
[00:13:30] Marcus Bell: A six-month term to start works, with thirty days notice either way.`;
/** The same talk with nobody named as the signer, and no address in it. */
const PLAIN = `Them: We hired eight account executives this year and bookings did not move.
Them: Every quarter the forecast is a guess until week ten.
Me: It is eighteen thousand five hundred a month, for a six-month term, with thirty days notice either way.`;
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
    { block_id: "heard", title: "What we heard", body: "Alderbrook hired eight account executives this year, and bookings did not move.", heading: "Eight new reps, the same bookings.", quotes: [{ text: "Every quarter the forecast is a guess until week ten", who: "Marcus" }] },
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
const acceptedDraft = async () => {
  const v = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs", manual: true }, O);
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
    await P3.publish3(JOR, id, {}, O);
    const second = await start("not_back00001", { manual: true });
    check("  live again: a new start is a new draft", second.proposal.id !== id && (await ready("not_back00001")) === second.proposal.id);
    await P3.archive3(JOR, second.proposal.id, true, O);
    check("  archived: neither ready nor opened", (await ready("not_back00001")) === null);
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
  s = await go([{ name: "Vera Tran", email: "not an email <x>" }, 5, null]);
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
  s = await go([{ name: "", email: "jordan.reyes@mail.example" }, vera]);
  check("  and beside it, the one outside person still is", s?.name === "Vera Tran", s);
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
  check("  the member reads what happened and what to tap", e.t === "error" && /outline is just as you left it/.test(e.message ?? "") && /Build the page/.test(e.message ?? "") && !/—/.test(e.message ?? ""), e);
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
    check("  a page renamed before titles were kept in step loses nothing either", words(t)[2] === "Timeline: Words for Timeline.", words(t));
    const ord = t.p3.blocks.map((b) => b.id);
    t = await P3.patch3(JOR, tid, { order: [ord[0], ord[2], ord[1], ...ord.slice(3)] }, O);
    const moved = words(t);
    t = await P3.build3(JOR, tid, { text: CALL }, O);
    check("two of a kind put in another order: a rebuild keeps both, in that order", moved[0].startsWith("What the team") && words(t).join("|") === moved.join("|"), { moved, now: words(t) });
    t = await P3.patch3(JOR, tid, { outline: t.p3.outline.filter((q) => q.title !== "What the team said").map((q) => (q.title === "Governance" ? { ...q, title: "Who decides" } : q)) }, O);
    check("one of the two removed from the outline, another section renamed there: the rest keep their own words", words(t).join("|") === "What the board said: Words for What the board said.|Timeline: Words for Timeline.|Who decides: Words for Governance.", words(t));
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
    check("a passing failure: try again, or write it myself", /Tap Build the page to try again, or Write it myself/.test(soft), soft);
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

  // Merlin off at the first build, then back.
  {
    const c = await P3.start3(JOR, { text: CALL, companyName: "Alderbrook Labs" }, O);
    const cid = c.proposal.id;
    process.env.RN_AI_DRAFTS = "0";
    let t = await P3.build3(JOR, cid, {}, O);
    check("Merlin off at the first build: laid out by hand, saying so", t.p3.by === "manual" && t.p3.stage === "page" && /isn't available right now/.test(t.p3.manualWhy ?? ""));
    const of = (v: typeof t, k: string) => v.p3.blocks.find((b) => b.kind === k)!;
    t = await P3.patch3(JOR, cid, { block: { id: of(t, "heard").id, body: "What I heard, in my words.", notes: "Say this slowly." } }, O);
    t = await P3.patch3(JOR, cid, { block: { id: of(t, "terms").id, body: "My own terms." } }, O);
    t = await P3.patch3(JOR, cid, { block: { id: of(t, "plan").id, notes: "Ask about the board date." } }, O);
    process.env.RN_AI_DRAFTS = "1";
    const n = aiCalls;
    t = await P3.build3(JOR, cid, { text: CALL }, O);
    check("Merlin back: a build writes what was empty, and it is Merlin's again", aiCalls === n + 1 && t.p3.by === "merlin" && !t.p3.manualWhy && /diagnose/.test(of(t, "plan").body), { by: t.p3.by, plan: of(t, "plan") });
    check("  every word the member typed is as it was, their notes too", of(t, "heard").body === "What I heard, in my words." && of(t, "heard").notes === "Say this slowly." && of(t, "terms").body === "My own terms." && of(t, "plan").notes === "Ask about the board date.", t.p3.blocks);
    t = await P3.build3(JOR, cid, { text: CALL }, O);
    check("  and the next build leaves them too", of(t, "heard").body === "What I heard, in my words." && of(t, "terms").body === "My own terms.");
    check("  none of this is in the client's page", !/"mine"|"waiting"/.test(JSON.stringify(t.preview)));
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
    check("stopped while the outline is written: nothing saved, nothing counted", /Nothing was saved/.test(e2.message ?? "") && (await all()).length === before && (await cnt()) === c0, { said: e2.message, more: (await all()).length - before });
    const mid = (await all()).length;
    stopAtSave();
    e2 = await liveEnd({ op: "start3", text: CALL, companyName: "Alderbrook Labs", manual: true }, JOR);
    await settle();
    TI.mutate = realMutate;
    check("  stopped as it is about to be saved: the same", /Nothing was saved/.test(e2.message ?? "") && (await all()).length === mid, (await all()).length - mid);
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

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
