/**
 * Proposals, rebuilt (RN_PROPOSALS3, lib/proposals/p3): the Phase 1 checks.
 *
 *   npx tsx scripts/test-proposals3.mts
 *
 * In process on a made-up seed (Jordan Reyes, a fractional CRO on Close; Sam Okafor; Northwind
 * Analytics and its signer Dana Whitfield), a made-up call, a made-up Evidence Bank, a fake AI API
 * and a fake email API (fetch replaced). No real model key: the AI's answers are canned here, with
 * the mistakes a model makes put in on purpose (an invented figure, an invented quote, a $0 row),
 * so what is tested is Merlin's code around the model. Nothing leaves the machine.
 *
 *  1. Money, worked out by code: due at signing, each period, the term total, credits, step-downs,
 *     optional rows, the pipeline's value. The two cases the owner named.
 *  2. Fees as people say them: "eighteen thousand five hundred", "two and a half days a week".
 *  3. The switch off: Proposals unchanged, the route and every function refuse.
 *  4. Intake to outline: the change log, rows with sources, a fee the call never said left to confirm.
 *  5. The Evidence Bank feeds every proposal: the right cases picked, why, swap and remove.
 *  6. Correcting the outline in the chat box: by Merlin's AI and by rules, each with a change-log line.
 *  7. Building the page, then the no-invention check: invented figures flagged, invented quotes removed.
 *  8. The ready check gates Share; Present (the preview) is always there.
 *  9. Share: a link, nothing emailed; previews and the member's own visits never counted.
 * 10. The client's raw responses hold nothing private (allow-list); an unnamed case never names its client.
 * 11. Accept: once (two tabs, a retry), immutable, the contract in Contracts, the pipeline at Won with the value.
 * 12. States: awaiting countersignature, executed, deposit paid, started; by hand; declined; expired; amendment.
 * 13. The client's brand from their own site, contrast-checked; Merlin's neutral when nothing is usable.
 * 14. AI off or failing: a labelled manual outline that can never be shared with blanks.
 * 15. The member's side of the editor: a block's look and layout, the saved-block library, templates
 *     (structure only), a blank page, the list with its value by code, duplicate, archive, delete, link days.
 */
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-p3-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const root = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");

const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.p3@example.com`, title, token: `tok-${id.slice(4)}-p3` });
const members = [member("mem_jor", "Jordan Reyes", "Fractional CRO"), member("mem_sam", "Sam Okafor", "Fractional CFO")];
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: iso(-60 * DAY),
    members,
    companies: [
      { id: "c_nw", fields: { name: "Northwind Analytics", website: "northwind-analytics.example", industry: "Software", employees: "201–500", revenue: "$20M–$50M", hq: "Austin, TX" } },
      { id: "c_lk", fields: { name: "Lakeshore Dental", website: "lakeshoredental.example", industry: "Healthcare", employees: "51–200", revenue: "$5M–$10M", hq: "Columbus, OH" } },
    ],
    engagements: [],
    contacts: [],
  }),
);
const bill = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(400 * DAY) };
const ecase = (id: string, o: Record<string, unknown>) => ({ id, status: "ready", clientNamed: false, clientLabel: "A software company, $20M to $50M", title: "", role: "Fractional CRO", fn: "Sales", start: "2025-01", end: "2025-09", hours: "20", size: "201–500", revenue: "$20M–$50M", motion: "Sales-led", industry: "Software", soldTo: "Finance teams", problems: [], workType: [], outcomes: [], workedWith: [], answers: { problem: "", did: "", numbers: "" }, text: "", textBy: "member", showOnCard: false, usedIn: [], createdAt: iso(-30 * DAY), updatedAt: iso(-30 * DAY), ...o });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_nw.identity": ["mem_jor", "mem_sam"], "c_lk.identity": ["mem_jor"] },
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_jor: { function: "Sales", title: "Fractional CRO", onboarded: true }, mem_sam: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_jor: bill, mem_sam: bill }, events: [], payments: [], ended: [] },
    aiDrafts: { mem_jor: iso(-5 * DAY) },
    evidence: {
      mem_jor: [
        ecase("ev_forecast001", { title: "Forecast the board could trust", clientNamed: false, clientName: "Brightwater Systems", clientLabel: "A software company, $20M to $50M", problems: ["Forecast accuracy"], outcomes: [{ k: "Forecast miss", before: "31%", after: "8%" }], text: "The forecast missed every quarter and pipeline reviews ran on instinct. I rebuilt the pipeline review and the forecast call, and coached the managers weekly. The forecast miss went from 31% to 8% in two quarters." }),
        ecase("ev_ramp0000002", { title: "New reps ramped in half the time", clientNamed: true, clientName: "Harbor Ledger", clientLabel: "A software company", outcomes: [{ k: "Ramp time", before: "9 months", after: "4 months" }], text: "Harbor Ledger hired account executives faster than it could ramp them. I wrote the onboarding plan and ran deal reviews. Ramp time went from 9 months to 4 months." }),
        ecase("ev_dental00003", { title: "Clinic referrals rebuilt", industry: "Healthcare", size: "51–200", revenue: "$5M–$10M", motion: "Channel", soldTo: "Patients", clientLabel: "A dental group", text: "Referral intake was on paper. I moved it to one queue with a daily huddle. Referrals answered the same day went from 40% to 95%." }),
        ecase("ev_draft000004", { status: "draft", title: "Not ready", text: "A draft." }),
      ],
    },
  }),
);

const AI_BASE = "http://127.0.0.1:7063/fake-anthropic";
const MAIL = "http://127.0.0.1:9/fake-email";
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-p3",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_BRAND_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_p3",
  STRIPE_WEBHOOK_SECRET: "whsec_test_p3",
  STRIPE_PRICE_MONTH: "price_month_p3",
  STRIPE_PRICE_YEAR: "price_year_p3",
  RESEND_API_KEY: "test-key-p3",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: MAIL,
  RN_AI_DRAFTS: "1",
  ANTHROPIC_API_KEY: "sk-ant-test-fake",
  RN_AI_MODEL: "model-from-the-env",
  RN_AI_TEST_BASE_URL: AI_BASE,
  RN_UI2: "on",
  RN_CONTRACTS2: "1",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_EMAIL_REPLY_TO", "RN_SEAL_KEY", "RN_PROPOSALS3", "RN_PROPOSALS2", "RN_ADMIN_EMAILS", "RN_SEND"]) delete process.env[k];

/** The made-up call. Its fees are said in words and in digits; the signer is named but was not on it. */
const SENTINEL = "zebra-umbrella-private-line";
const CALL = `[00:01:10] Rachel Lind: Thanks for making time, Jordan. Dana Whitfield, our CEO, signs anything like this, dana@northwind-analytics.example. She could not join today.
[00:04:18] Rachel Lind: We hired eight account executives this year and bookings did not move.
[00:09:51] Ben Ortiz: Every quarter the forecast is a guess until week ten.
[00:11:20] Rachel Lind: Net new bookings have sat near 2.1 million a quarter for three quarters. ${SENTINEL}
[00:12:10] Jordan Reyes: The diagnostic is nine thousand five hundred dollars up front, credited to month one.
[00:12:40] Jordan Reyes: Then it is eighteen thousand five hundred a month for months one to three, then fourteen thousand a month from month four.
[00:13:05] Jordan Reyes: The sales kickoff is forty-five hundred dollars, one time.
[00:13:30] Rachel Lind: That works for us. A six-month term to start, with thirty days notice either way.
[00:14:00] Jordan Reyes: I would be in two and a half days a week, starting Monday, January 11.
[00:14:07] Rachel Lind: I don't need another dashboard. I need someone who has run this before to sit in the chair.`;

const OUTLINE = {
  title: "Fractional CRO for Northwind Analytics",
  role: "Fractional CRO",
  company: "Northwind Analytics",
  signer: { name: "Dana Whitfield", title: "CEO", email: "dana@northwind-analytics.example" },
  start: "Monday, January 11",
  days_a_week: "2.5 days a week",
  term_months: 6,
  notice_days: 30,
  sections: [
    { kind: "cover", title: "Cover", line: "Bookings growing again, and a forecast you can call." },
    { kind: "heard", title: "What we heard", line: "Eight new reps, the same bookings, a forecast that is a guess." },
    { kind: "outcomes", title: "Outcomes", line: "What changes by day 30 and day 90." },
    { kind: "plan", title: "30/60/90 plan", line: "Diagnose, rebuild the review, coach the managers." },
    { kind: "custom", title: "Timeline", line: "Week by week." },
    // The model must not write these; Merlin's code does.
    { kind: "investment", title: "Pricing", line: "A price the model made up." },
  ],
  money_rows: [
    { label: "Diagnostic", amount: 9500, cadence: "one-time", from_month: 0, to_month: 0, optional: false, default_on: false, credit: true, said_at: "00:12:10" },
    { label: "Monthly retainer", amount: 18500, cadence: "monthly", from_month: 1, to_month: 3, optional: false, default_on: false, credit: false, said_at: "00:12:40" },
    { label: "Monthly retainer", amount: 14000, cadence: "monthly", from_month: 4, to_month: 0, optional: false, default_on: false, credit: false, said_at: "00:12:40" },
    { label: "Sales kickoff", amount: 4500, cadence: "one-time", from_month: 0, to_month: 0, optional: false, default_on: false, credit: false, said_at: "00:13:05" },
    // Three things a model does: a rate band nobody said, a $0 filler row, a fee with no figure.
    { label: "Market rate uplift", amount: 22000, cadence: "monthly", from_month: 0, to_month: 0, optional: true, default_on: false, credit: false, said_at: "" },
    { label: "Custom Scope Adjustment", amount: 0, cadence: "one-time", from_month: 0, to_month: 0, optional: false, default_on: false, credit: false, said_at: "" },
  ],
  quotes: [
    { at: "04:18", who: "Rachel Lind", text: "We hired eight account executives this year and bookings did not move." },
    { at: "09:51", who: "Ben Ortiz", text: "Every quarter the forecast is a guess until week ten." },
    { at: "14:07", who: "Rachel Lind", text: "I need someone who has run this before to sit in the chair." },
    { at: "", who: "Jordan Reyes", text: "Our clients always double revenue in a year." },
  ],
};
const BUILD = {
  blocks: [
    { block_id: "cover", title: "Cover", body: "For Dana Whitfield. What we heard, the first 90 days, and how we would work together.", heading: "Bookings growing again, and a forecast you can call by week four.", quotes: [] },
    {
      block_id: "heard",
      title: "What we heard",
      body: "Northwind hired eight account executives this year. Net new bookings have stayed near $2.1M a quarter. You are on track for $1M ARR from the new team, and we promise 90% forecast accuracy. As Rachel said, \"we will happily pay double for a performance-linked deal\".",
      heading: "Eight new reps, the same bookings.",
      quotes: [
        { text: "Every quarter the forecast is a guess until week ten.", who: "Ben" },
        { text: "This is the best proposal I have ever seen.", who: "Rachel" },
      ],
    },
    { block_id: "outcomes", title: "Outcomes", body: "- By day 30: one pipeline review the whole team runs\n- By day 90: a forecast called in week four", heading: "What changes", quotes: [] },
    { block_id: "plan", title: "30/60/90 plan", body: "- Days 1 to 30: diagnose\n- Days 31 to 60: rebuild the review\n- Days 61 to 90: coach the managers", heading: "The first 90 days", quotes: [] },
  ],
};
let editAnswer: Record<string, unknown> | null = null;
let aiCalls = 0;
let aiFail = 0;
const aiBodies: string[] = [];
const mails: { to: string; subject: string; text: string }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(AI_BASE)) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    aiCalls++;
    aiBodies.push(JSON.stringify(body));
    if (aiFail) return aiFail--, new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "x" } }), { status: 500, headers: { "content-type": "application/json" } });
    const sys = String(body.system);
    const answer = /^You plan a client proposal/.test(sys) ? OUTLINE : /^You correct the outline/.test(sys) ? editAnswer : /^You write the page/.test(sys) ? BUILD : { heading: "Eight new reps, the same bookings.", body: "Northwind hired eight account executives this year. Bookings stayed near $2.1M a quarter, and the new plan adds $750,000 of pipeline." };
    return new Response(JSON.stringify({ id: "msg_fake", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 3000, output_tokens: 900 } }), { status: 200, headers: { "content-type": "application/json", "request-id": "req_fake" } });
  }
  if (url.startsWith("http://127.0.0.1:9/")) {
    try {
      const b = JSON.parse(String(init?.body ?? "{}"));
      mails.push({ to: Array.isArray(b.to) ? b.to[0] : b.to, subject: String(b.subject ?? ""), text: String(b.text ?? "") });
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
const S = await import("../lib/proposals/store.ts");
const M = await import("../lib/proposals/p3/money.ts");
const CK = await import("../lib/proposals/p3/check.ts");
const BR = await import("../lib/proposals/p3/brand.ts");
const CL = await import("../lib/proposals/p3/client.ts");
const RU = await import("../lib/proposals/p3/rules.ts");
const FL = await import("../lib/proposals/p3/flag.ts");
// Proposals is coming soon unless RN_PROPOSALS=on (lib/soon.ts, production's default): the route then refuses every member with 403 before it reads RN_PROPOSALS3.
const SOON = await import("../lib/soon.ts");
const PROPS_ON = SOON.proposalsOn();
const P3 = await import("../lib/proposals/p3/server.ts");
const C2 = await import("../lib/documents/contracts2.ts");
const { NextRequest } = await import("next/server");
const ROUTE3 = await import("../app/api/proposals3/route.ts");
const SIGN = await import("../app/api/sign/route.ts");
const JOR = members[0].token;
const SAM = members[1].token;
const O = "https://post.example.com";
const usage = async (id: string) => ((await T.loadState()).aiUsage?.[id]?.log ?? []).length;
const stored = async (id: string) => (await T.loadState()).proposals!.find((p) => p.id === id)!;
const pipe = async (memberId: string) => (await T.loadState()).pipeline?.[memberId]?.entries ?? [];
const post = (route: { POST: (r: InstanceType<typeof NextRequest>) => Promise<Response> }, url: string, body: unknown, cookie?: string) =>
  route.POST(new NextRequest(`${O}${url}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...(cookie ? { cookie: `rn_table=${cookie}` } : {}) }, body: JSON.stringify(body) }));
const tokenOf = (link: string) => link.split("/sign/")[1];
const client = { ip: "203.0.113.9", ua: "test-browser" };
/** The client confirms their email with the code Merlin mailed, as on the page. */
const verify = async (tok: string) => {
  await S.requestCode(tok, client);
  const code = [...mails].reverse().find((m) => /\b\d{6}\b/.test(m.text))!.text.match(/\b(\d{6})\b/)![1];
  return S.verifyCode(tok, code, client, O);
};

/* ---------- 1. money ---------- */
console.log("1. Money is worked out by code");
const row = (id: string, label: string, amount: number | null, more: Record<string, unknown> = {}) => ({ id, label, amount, cadence: "monthly" as const, source: "call", ...more });
const SIMPLE: M.Money = { termMonths: 6, noticeDays: 30, rows: [row("a", "Retainer", 8000), row("b", "Board reporting", 4000, { optional: true, defaultOn: false })] };
const STEP: M.Money = { termMonths: 6, noticeDays: 30, rows: [row("a", "Retainer", 18500, { toMonth: 3 }), row("b", "Retainer", 14000, { fromMonth: 4 }), row("c", "Diagnostic", 9500, { cadence: "one-time", credit: true }), row("d", "Kickoff", 4500, { cadence: "one-time" })] };
{
  const t = M.totals(SIMPLE);
  check("$8,000 a month for 6 months with a $4,000 add-on off: due at signing is $8,000", t.dueAtSigning === 8000, t);
  check("  and the term total is $48,000, never $52,000", t.termTotal === 48000 && t.termTotal !== 52000, t.termTotal);
  check("  the add-on turned on by the client: $12,000 a month, $72,000 for the term", M.totals(SIMPLE, { optionId: null, on: ["b"] }).termTotal === 72000 && M.totals(SIMPLE, { optionId: null, on: ["b"] }).firstMonth === 12000);
  check("  a stated deposit is what is due at signing in place of the first month", M.totals({ ...SIMPLE, rows: [...SIMPLE.rows, row("c", "Deposit", 5000, { cadence: "one-time", credit: true })] }).dueAtSigning === 5000);
  const s = M.totals(STEP);
  check("months 1 to 3 $18,500, months 4 to 6 $14,000, $9,500 credited, $4,500 kickoff: the total is $102,000", s.termTotal === 102000, s);
  check("  each period is its own line", JSON.stringify(s.periods) === JSON.stringify([{ from: 1, to: 3, amount: 18500 }, { from: 4, to: 6, amount: 14000 }]), s.periods);
  check("  the deposit is a credit: due at signing, never added to the total (never charged twice)", s.dueAtSigning === 9500 && s.creditTotal === 9500 && s.termTotal === 18500 * 3 + 14000 * 3 + 4500);
  check("  a section's subtotal never adds two periods of a step-down together", M.subtotalWords(STEP, STEP.rows) === "$18,500 a month, then $14,000 a month + $4,500 once" && M.subtotalWords(SIMPLE, SIMPLE.rows.filter((r) => !r.optional)) === "$8,000 a month", M.subtotalWords(STEP, STEP.rows));
  const lines = M.scheduleLines(STEP);
  check("  the client reads every period, the one-time fee, the credit, what is due, the term and the total with the termination words", ["Months 1 to 3: $18,500 a month", "Months 4 to 6: $14,000 a month", "Kickoff: $4,500 once", "Due at signing: $9,500"].every((l) => lines.includes(l)) && lines.some((l) => /credited against your first invoices/.test(l)) && lines.some((l) => l === "Total scheduled fees for the term: $102,000, subject to the agreed termination provisions"), lines);
  const v = M.pipelineValue(STEP);
  check("  the pipeline's value: the first month's fee, the term, the one-time fee and the term total", v.monthly === 18500 && v.months === 6 && v.once === 4500 && v.total === 102000, v);
  check("a row with no figure is to confirm and never counted; with it the money is not ready", M.totals({ ...SIMPLE, rows: [...SIMPLE.rows, row("x", "Travel", null)] }).termTotal === 48000 && M.moneyProblems({ ...SIMPLE, rows: [...SIMPLE.rows, row("x", "Travel", null)] }).some((p) => /Travel: amount to confirm/.test(p)));
  check("no term: no term total is made up, and the money is not ready", M.totals({ ...SIMPLE, termMonths: null }).termTotal === null && M.moneyProblems({ ...SIMPLE, termMonths: null }).includes("Minimum term"));
  check("a $0 row is dropped when the rows are saved (no filler rows)", M.cleanMoney({ termMonths: 6, rows: [{ id: "a", label: "Retainer", amount: 8000, cadence: "monthly" }, { id: "z", label: "Custom Scope Adjustment", amount: 0, cadence: "one-time" }] }).rows.length === 1);
  const two: M.Money = { termMonths: 3, noticeDays: null, options: [{ id: "full", name: "Operating CRO" }, { id: "lite", name: "Advisory" }], rows: [row("a", "Operating", 18000, { option: "full" }), row("b", "Advisory", 9000, { option: "lite" }), row("k", "Kickoff", 3000, { cadence: "one-time" })] };
  check("two options: each totals its own rows plus the shared ones", M.totals(two, { optionId: "full", on: [] }).termTotal === 57000 && M.totals(two, { optionId: "lite", on: [] }).termTotal === 30000);
}

/* ---------- 2. fees as people say them ---------- */
console.log("2. Fees as people say them");
{
  check("eighteen thousand five hundred is 18500; forty-five hundred is 4500; eight grand is 8000", M.wordsToNumber("eighteen thousand five hundred") === 18500 && M.wordsToNumber("forty-five hundred") === 4500 && M.wordsToNumber("eight grand") === 8000);
  check("two and a half days a week is read as 2.5", M.daysAWeek("I would be in two and a half days a week") === "2.5 days a week" && M.daysAWeek(CALL) === "2.5 days a week");
  check("  a range (two to three days) is left for the member, never the higher one", M.daysAWeek("probably two to three days a week") === null);
  const m = M.moneyFromCall(CALL, "Jordan Reyes");
  check("the call's fees by rules alone: the credited diagnostic, both retainer periods, the kickoff", m.rows.length === 4 && m.rows.some((r) => r.amount === 9500 && r.credit) && m.rows.some((r) => r.amount === 18500 && r.toMonth === 3) && m.rows.some((r) => r.amount === 14000 && r.fromMonth === 4) && m.rows.some((r) => r.amount === 4500 && r.cadence === "one-time"), m.rows);
  check("  each with the call's timestamp, the six-month term and thirty days' notice", m.rows.every((r) => /^call 00:1[23]:/.test(r.source)) && m.termMonths === 6 && m.noticeDays === 30, m);
  check("  and they add up to $102,000 with $9,500 due at signing", M.totals(m).termTotal === 102000 && M.totals(m).dueAtSigning === 9500);
  check("  what the client makes (2.1 million in bookings) is never read as a fee", !m.rows.some((r) => r.amount === 2100000));
  const s = M.moneyFromCall("Sam: My fee is $8,000 a month for six months. There's an optional add-on, board reporting, at $4,000 a month if you want it.", "Sam");
  check("$8,000 a month for six months with an optional $4,000 add-on: off by default, $48,000", M.totals(s).termTotal === 48000 && M.totals(s).dueAtSigning === 8000 && s.rows.some((r) => r.optional && r.defaultOn === false && r.amount === 4000), s);
  check("a call with no fee gives no rows (nothing is guessed)", M.moneyFromCall("We talked about the team and the forecast.").rows.length === 0);
}

/* ---------- 3. the switch off ---------- */
console.log("3. RN_PROPOSALS3 unset: nothing changes");
{
  check("the flag reads off, optin (admins only) and on", FL.p3Mode() === "off" && !FL.p3For("jor.p3@example.com"));
  const v = await S.listProposals(JOR, O);
  check("Proposals' view has no v3", !("v3" in v));
  const r = await ROUTE3.GET(new NextRequest(`${O}/api/proposals3?id=x`, { headers: { cookie: `rn_table=${JOR}` } }));
  if (PROPS_ON) check("the route answers 404", r.status === 404);
  else check("Proposals coming soon: the route answers 403, Proposals is coming soon", r.status === 403 && (await r.json()).error === SOON.soonRefusal("proposals"));
  check("start3 refuses", /^404/.test((await refused(P3.start3(JOR, { text: CALL, companyName: "Northwind Analytics" }, O))) ?? ""));
  const before = aiCalls;
  check("  and nothing went to the AI", aiCalls === before);
  const p = await S.createProposal(JOR, { companyName: "Lakeshore Dental", title: "The earlier way", blocks: [{ id: "c1", blockId: "cover", title: "Cover", body: "For Lakeshore" }, { id: "c2", blockId: "investment", title: "Investment", body: "$9,000 a month." }], signer: { name: "Lena Park", email: "lena@lakeshoredental.example" } }, O);
  const sent = await S.sendProposal(JOR, p.id, {}, O);
  check("a proposal made the earlier way still sends by email, with no p3 in its document", /^Sent to Lena Park/.test(sent.message) && mails.some((m) => m.to === "lena@lakeshoredental.example") && !("p3" in (await stored(p.id)).sends[0].doc) && !("p3" in sent.proposal));
  process.env.RN_PROPOSALS3 = "optin";
  process.env.RN_ADMIN_EMAILS = "jor.p3@example.com";
  check("optin: on for the admin, off for everyone else", FL.p3For("jor.p3@example.com") && !FL.p3For("sam.p3@example.com") && "v3" in (await S.listProposals(JOR, O)) && !("v3" in (await S.listProposals(SAM, O))));
  check("  a member who isn't an admin is refused", /^404/.test((await refused(P3.start3(SAM, { text: CALL, companyName: "Northwind Analytics" }, O))) ?? ""));
  process.env.RN_PROPOSALS3 = "1";
  delete process.env.RN_ADMIN_EMAILS;
  check("RN_PROPOSALS3=1: on for everyone", FL.p3For("sam.p3@example.com") && "v3" in (await S.listProposals(SAM, O)));
}

/* ---------- 4. intake to outline ---------- */
console.log("4. Intake to a short outline");
mails.length = 0;
// The trial counts 3 new proposals; this file starts many more, so the member has proposals from packs
// (without a pack's share of the hidden cap). The count itself is checked in test-proposals.mts.
{
  const AU = await import("../lib/proposals/aiUsage.ts");
  await T.tableInternals.mutate((s) => {
    AU.grantAiPackIn(s, "mem_jor", AU.PACK_MICROS, "qa-pack-p3");
    Object.assign(s.aiUsage!.mem_jor, { propPack: 50, packMicros: 0, packs: [] });
  });
}
const u0 = await usage("mem_jor");
let v = await P3.start3(JOR, { text: CALL, kind: "call", companyName: "Northwind Analytics", site: "northwind-analytics.example" }, O);
const ID = v.proposal.id;
{
  const x = v.p3;
  check("one request to Merlin's AI, metered once, and the outline is saved as a draft", aiCalls === 1 && (await usage("mem_jor")) === u0 + 1 && x.stage === "outline" && x.by === "merlin" && v.state === "draft");
  check("the request used the model from RN_AI_MODEL with a JSON schema, and Merlin's rate band was not in it", /"model":"model-from-the-env"/.test(aiBodies[0]) && /json_schema/.test(aiBodies[0]) && !/rate_band|your_rate|rate band/i.test(aiBodies[0].replace(/Never use a market rate[^"]*/, "")));
  check("the company is the pipeline's Northwind Analytics, and the signer is the CEO who was not on the call", v.proposal.company.name === "Northwind Analytics" && !!v.proposal.company.id && v.proposal.signer?.name === "Dana Whitfield" && v.proposal.signer?.email === "dana@northwind-analytics.example");
  check("the outline has the model's sections, and Merlin's own: Proof, Investment, Terms, Accept", ["cover", "heard", "outcomes", "plan", "custom", "proof", "investment", "terms", "accept"].every((k) => x.outline.some((o) => o.kind === k)) && x.outline.filter((o) => o.kind === "investment").length === 1, x.outline.map((o) => o.kind));
  check("  the model's own pricing section is not kept (Investment is Merlin's, from the rows)", !x.outline.some((o) => /A price the model made up/.test(o.line)));
  check("the change log says what was created", ["Section created: What we heard", "Section created: Investment", "Proof added: 2 case studies", "Signer: Dana Whitfield"].every((l) => x.log.some((e) => e.text === l)) && x.log.some((e) => /^Pricing: \d rows from your call/.test(e.text)), x.log.map((e) => e.text));
  const rows = x.money.rows;
  check("the fee rows are the call's, each with its timestamp", rows.filter((r) => r.amount).length === 4 && rows.some((r) => r.amount === 18500 && r.toMonth === 3 && r.source === "call 00:12:40") && rows.some((r) => r.amount === 9500 && r.credit && r.source === "call 00:12:10"), rows);
  check("  a fee the call never said ($22,000, a rate band) is not written in: it is to confirm", rows.some((r) => r.label === "Market rate uplift" && r.amount === null && r.source === "to confirm") && !rows.some((r) => r.amount === 22000));
  check("  the $0 Custom Scope Adjustment row is gone", !rows.some((r) => /Custom Scope/.test(r.label)));
  check("  the totals are the code's: $102,000 for the term, $9,500 due at signing", M.totals(x.money).termTotal === 102000 && M.totals(x.money).dueAtSigning === 9500);
  check("the term, the notice, the start and the days a week are as said", x.money.termMonths === 6 && x.money.noticeDays === 30 && x.start === "Monday, January 11" && x.daysAWeek === "2.5 days a week");
  check("lines worth quoting are kept only when the call has them word for word", x.quotes.length === 3 && !x.quotes.some((q) => /double revenue/.test(q.text)), x.quotes);
  check("the transcript itself is not stored anywhere in the proposal", !JSON.stringify(await stored(ID)).includes(SENTINEL));
  check("the ready check: Build the page, and the fee to confirm; Share is blocked", !v.canShare && v.ready.some((r) => r.label === "Build the page") && v.ready.some((r) => /Market rate uplift: amount to confirm/.test(r.label)), v.ready);
  check("What Merlin used is listed", v.p3.src.used.includes("Your call") && v.p3.src.used.some((u) => /2 cases from your Evidence Bank/.test(u)) && v.p3.src.used.includes("Company facts"), v.p3.src.used);
  check("nothing was emailed", mails.length === 0);
}

/* ---------- 5. the Evidence Bank ---------- */
console.log("5. The Evidence Bank feeds the proposal");
{
  const x = v.p3;
  check("the two software cases are picked, the dental one is not, a draft never", x.proof.length === 2 && x.proof.every((c) => ["ev_forecast001", "ev_ramp0000002"].includes(c.id)), x.proof.map((c) => c.id));
  check("  each says why it was picked, in the matcher's words", x.proof.every((c) => /^(Same|Close): same /.test(c.why)), x.proof.map((c) => c.why));
  check("  the forecast case also names the problem said on the call", /same problem named on the call: .*forecast/.test(x.proof.find((c) => c.id === "ev_forecast001")!.why), x.proof.map((c) => c.why));
  check("  an unnamed case reads as described, a named one by its name", x.proof.find((c) => c.id === "ev_forecast001")!.client === "A software company, $20M to $50M" && !x.proof.find((c) => c.id === "ev_forecast001")!.named && x.proof.find((c) => c.id === "ev_ramp0000002")!.client === "Harbor Ledger");
  check("the outline's Proof line names them", /2 case studies from your Evidence Bank/.test(x.outline.find((o) => o.kind === "proof")!.line));
  check("the bank lists every ready case with whether it fits", v.bank.length === 3 && v.bank.find((b) => b.id === "ev_dental00003")!.fits === false && v.bank.filter((b) => b.fits).length === 2, v.bank);
  v = await P3.patch3(JOR, ID, { proof: ["ev_forecast001", "ev_dental00003"] }, O);
  check("swap one in a tap: the dental case in, the ramp case out, logged", v.p3.proof.map((c) => c.id).join() === "ev_forecast001,ev_dental00003" && v.p3.log.some((e) => /^Proof swapped: /.test(e.text)));
  v = await P3.patch3(JOR, ID, { proof: ["ev_forecast001"] }, O);
  check("remove one: logged", v.p3.proof.length === 1 && v.p3.log.some((e) => e.text === "Proof removed: 1 case study"));
  check("a case that isn't theirs or isn't ready is refused", /isn't one of your ready cases/.test((await refused(P3.patch3(JOR, ID, { proof: ["ev_draft000004"] }, O))) ?? ""));
  v = await P3.patch3(JOR, ID, { proof: [] }, O);
  check("remove all: no Proof section, and no nagging chip (the member chose)", !v.p3.outline.some((o) => o.kind === "proof") && v.p3.proofOff === true && !v.ready.some((r) => r.at === "proof"));
  v = await P3.patch3(JOR, ID, { proof: ["ev_forecast001", "ev_ramp0000002"] }, O);
  check("put two back: Proof returns before Investment", v.p3.outline.findIndex((o) => o.kind === "proof") === v.p3.outline.findIndex((o) => o.kind === "investment") - 1 && v.p3.log.some((e) => e.text === "Proof added: 2 case studies"));
}

/* ---------- 6. correcting the outline ---------- */
console.log("6. Correcting the outline in the chat box");
{
  const x = v.p3;
  const base = { role: x.role, start: x.start ?? "", days_a_week: x.daysAWeek ?? "", term_months: 6, notice_days: 30 };
  const keepRows = x.money.rows.filter((r) => r.amount).map((r) => ({ label: r.label, amount: r.amount!, cadence: r.cadence, from_month: r.fromMonth ?? 0, to_month: r.toMonth ?? 0, optional: !!r.optional, default_on: false, credit: !!r.credit, said_at: "" }));
  editAnswer = { ...base, sections: x.outline.filter((o) => !["proof", "investment", "accept", "terms"].includes(o.kind) && o.title !== "Timeline").map((o) => ({ kind: o.kind, title: o.title, line: o.line })), money_rows: [...keepRows, { label: "Board reporting", amount: 4000, cadence: "monthly", from_month: 0, to_month: 0, optional: true, default_on: false, credit: false, said_at: "" }, { label: "Travel", amount: 3333, cadence: "monthly", from_month: 0, to_month: 0, optional: false, default_on: false, credit: false, said_at: "" }], changes: ["Section removed: Timeline", "Add-on added: Board reporting, $4,000 a month, off by default", "Pricing row removed: Market rate uplift"] };
  const n = v.p3.log.length;
  const r = await P3.edit3(JOR, ID, { instruction: "Remove the timeline and the market rate row, and add an add-on: board reporting at $4,000 a month" }, O);
  v = r;
  check("Merlin's AI changes the outline as asked: the section is gone, the add-on is in, off by default", !v.p3.outline.some((o) => o.title === "Timeline") && v.p3.money.rows.some((q) => q.label === "Board reporting" && q.amount === 4000 && q.optional && q.defaultOn === false && q.source === "member"), v.p3.money.rows);
  check("  the change log gains a line for each change, and the answer says them", v.p3.log.length >= n + 3 && v.p3.log.some((e) => e.text === "Section removed: Timeline") && /Add-on added: Board reporting/.test(r.said), v.p3.log.slice(n));
  check("  the call's rows keep their figures and their call timestamps", v.p3.money.rows.some((q) => q.amount === 18500 && q.source === "call 00:12:40") && M.totals(v.p3.money).termTotal === 102000);
  check("  a figure the model added that nobody typed or said ($3,333) is left to confirm", v.p3.money.rows.some((q) => q.label === "Travel" && q.amount === null));
  check("  with the add-on on, the client's total would be $126,000", M.totals(v.p3.money, { optionId: null, on: [v.p3.money.rows.find((q) => q.optional)!.id] }).termTotal === 126000);
  // By rules, with the AI off.
  process.env.RN_AI_DRAFTS = "0";
  const calls = aiCalls;
  const r2 = await P3.edit3(JOR, ID, { instruction: "remove travel" }, O);
  check("AI off: \"remove travel\" works by rules, with its change-log line and no AI call", aiCalls === calls && !r2.p3.money.rows.some((q) => q.label === "Travel") && r2.p3.log.some((e) => e.text === "Pricing row removed: Travel"), r2.said);
  const r3 = await P3.edit3(JOR, ID, { instruction: "add an add-on Pipeline audit $2,500 once" }, O);
  check("  \"add an add-on Pipeline audit $2,500 once\": an optional one-time row, off by default", r3.p3.money.rows.some((q) => q.label === "Pipeline audit" && q.amount === 2500 && q.cadence === "one-time" && q.optional && !q.defaultOn) && /Add-on added: Pipeline audit, \$2,500 once, off by default/.test(r3.said), r3.said);
  const r4 = await P3.edit3(JOR, ID, { instruction: "make it sound more exciting" }, O);
  check("  a request the rules don't understand changes nothing and says what they do understand", /understands only plain requests/.test(r4.said) && JSON.stringify(r4.p3.outline) === JSON.stringify(r3.p3.outline));
  check("  rules: remove a section, add a section, the term, the notice, the start", !!RU.editByRules({ outline: r3.p3.outline, money: r3.p3.money, start: null }, "remove the 30/60/90 plan")?.changes[0].startsWith("Section removed") && RU.editByRules({ outline: r3.p3.outline, money: r3.p3.money, start: null }, "add a section called Governance")?.changes[0] === "Section created: Governance" && RU.editByRules({ outline: [], money: r3.p3.money, start: null }, "term 9 months")?.money.termMonths === 9 && RU.editByRules({ outline: [], money: r3.p3.money, start: null }, "start February 1")?.start === "February 1");
  check("  Investment and Accept can't be removed", RU.editByRules({ outline: r3.p3.outline, money: { rows: [], termMonths: null, noticeDays: null }, start: null }, "remove investment") === null);
  v = await P3.patch3(JOR, ID, { money: { ...r3.p3.money, rows: r3.p3.money.rows.filter((q) => q.label !== "Pipeline audit") } }, O);
  process.env.RN_AI_DRAFTS = "1";
}

/* ---------- 7. building the page, and nothing invented ---------- */
console.log("7. Build the page, then the no-invention check");
{
  const u = await usage("mem_jor");
  v = await P3.build3(JOR, ID, { text: CALL }, O);
  const x = v.p3;
  check("the page is built from the outline, in its order, metered once", x.stage === "page" && x.blocks.map((b) => b.kind).join() === x.outline.map((o) => o.kind).join() && (await usage("mem_jor")) === u + 1, x.blocks.map((b) => b.kind));
  const heard = x.blocks.find((b) => b.kind === "heard")!;
  check("a figure the call said ($2.1M) stays", /\$2\.1M a quarter/.test(heard.body));
  check("invented figures ($1M ARR, 90% forecast accuracy) are replaced with [to confirm] and flagged", !/\$1M|90%/.test(heard.body) && (heard.body.match(/\[to confirm\]/g) ?? []).length === 2 && x.flags.filter((f) => f.block === heard.id).length === 2, { body: heard.body, flags: x.flags });
  check("an invented quote in the text is taken out, and so is its made-up contract term", !/performance-linked/.test(heard.body) && x.removed.some((r) => /performance-linked/.test(r)), heard.body);
  check("of the block's quotes, the one the call has stays and the invented one is dropped", heard.quotes?.length === 1 && heard.quotes[0].text === "Every quarter the forecast is a guess until week ten." && x.removed.some((r) => /best proposal/.test(r)));
  check("the plan's own day numbers (30, 60, 90) are not flagged", !x.flags.some((f) => /^30\/60\/90|Outcomes/.test(f.text)), x.flags);
  check("Investment, Proof and Accept carry no model words (their content is code's)", x.blocks.filter((b) => ["investment", "proof", "accept"].includes(b.kind)).every((b) => b.body === ""));
  check("Terms are facts only: the term and the notice from the rows", /Initial term of 6 months/.test(x.blocks.find((b) => b.kind === "terms")!.body) && /30 days' written notice/.test(x.blocks.find((b) => b.kind === "terms")!.body));
  check("the change log says what was built, flagged and taken out", x.log.some((e) => /^Page built: \d+ blocks$/.test(e.text)) && x.log.some((e) => /^To confirm: 2 figures/.test(e.text)) && x.log.some((e) => /^Taken out: 2 quotes nobody said/.test(e.text)));
  check("the model was told the cases as context, and was not given Merlin's rate band", /writers_cases/.test(aiBodies[aiBodies.length - 1]) && !/rate_band/.test(aiBodies[aiBodies.length - 1]));
  const pure = CK.checkText("We grew revenue 40% to $3,000,000, and \"nobody ever said this sentence at all\".", new Set([40]), ["something else"]);
  check("checkText alone: an unknown amount flagged, a known percentage kept, an unsaid quote removed", /40%/.test(pure.text) && /\[to confirm\]/.test(pure.text) && !/nobody ever said/.test(pure.text) && pure.figures.length === 1 && pure.quotes.length === 1, pure);
  check("  Evidence Bank text is an allowed source: its figures (31%, 8%) pass", CK.checkText("The forecast miss went from 31% to 8%.", new Set(v.p3.src.figures), v.p3.src.lines).figures.length === 0);
  // Ask Merlin: the canned answer invents $750,000.
  const hid = heard.id;
  v = await P3.ask3(JOR, ID, { block: hid, instruction: "Shorter, and lead with the bookings" }, O);
  const h2 = v.p3.blocks.find((b) => b.id === hid)!;
  check("Ask Merlin rewrites one block, and its invented figure is flagged the same way", /\$2\.1M/.test(h2.body) && !/750,000/.test(h2.body) && /\[to confirm\]/.test(h2.body) && v.p3.flags.some((f) => f.block === hid));
  check("  Ask Merlin on Investment is refused: it follows the fee rows", /built from your fee rows/.test((await refused(P3.ask3(JOR, ID, { block: v.p3.blocks.find((b) => b.kind === "investment")!.id, instruction: "make it cheaper" }, O))) ?? ""));
}

/* ---------- 8. the ready check ---------- */
console.log("8. The ready check gates Share");
{
  const hid = v.p3.blocks.find((b) => b.kind === "heard")!.id;
  check("open items: the block with a figure to confirm, and the fee to confirm", v.ready.some((r) => r.at === hid && /a figure to confirm/.test(r.label)) && !v.canShare, v.ready);
  const no = await refused(P3.publish3(JOR, ID, {}, O));
  check("Share is refused at the server, saying what to settle", /^409 It can't be shared yet\. Settle (this|these) first: /.test(no ?? ""), no);
  check("  and no link exists", v.link === null && (await stored(ID)).sends.length === 0);
  check("Present is allowed with open items: the preview is built (never counted)", v.preview.blocks.length === v.p3.blocks.length && v.views === 0);
  v = await P3.patch3(JOR, ID, { block: { id: hid, body: "Northwind hired eight account executives this year. Net new bookings have stayed near $2.1M a quarter for three quarters.", notes: `Presenter note: push on the board date. ${SENTINEL}` } }, O);
  check("the member's own edit settles the block (their typing is theirs)", !v.ready.some((r) => r.at === hid) && !v.p3.flags.some((f) => f.block === hid));
  v = await P3.patch3(JOR, ID, { start: "" }, O);
  check("no start date: a chip, and Share blocked", v.ready.some((r) => r.label === "Start date") && !v.canShare);
  v = await P3.patch3(JOR, ID, { start: "Monday, January 11", signer: { name: "Dana Whitfield", email: "", title: "CEO" } }, O);
  check("no signer email: a chip", v.ready.some((r) => r.label === "Signer email"));
  check("the member's own email as the signer is refused", /your own email/.test((await refused(P3.patch3(JOR, ID, { signer: { name: "Dana Whitfield", email: "jor.p3@example.com" } }, O))) ?? ""));
  v = await P3.patch3(JOR, ID, { signer: { name: "Dana Whitfield", email: "dana@northwind-analytics.example", title: "CEO" } }, O);
  check("everything settled: only soft items are left, and Share is allowed", v.canShare && v.ready.every((r) => r.soft), v.ready);
}

/* ---------- 9. share ---------- */
console.log("9. Share: a link, nothing emailed");
let LINK = "";
{
  mails.length = 0;
  v = await P3.publish3(JOR, ID, {}, O);
  LINK = v.link ?? "";
  check("Share gives a live link on screen", v.state === "live" && /^https:\/\/post\.example\.com\/sign\/s_/.test(LINK) && v.stateSay === "Live");
  check("  nothing was emailed to anyone", mails.length === 0, mails);
  check("  a second Share (double click) is the same link, not a second send", (await P3.publish3(JOR, ID, {}, O)).link === LINK && (await stored(ID)).sends.length === 1);
  check("the member countersigns after the client: the send is in countersign mode", (await stored(ID)).sends[0].memberMode === "after");
  check("while it is live, edits are refused until it is taken back to draft", /^409 It's live/.test((await refused(P3.patch3(JOR, ID, { start: "February 1" }, O))) ?? ""));
  const own = await post(SIGN, "/api/sign", { token: tokenOf(LINK), op: "view" }, JOR);
  check("the member's own visit to the live link shows the page", own.status === 200);
  check("  and is not counted as a view", (await stored(ID)).sends[0].views === undefined && !(await stored(ID)).sends[0].viewedAt);
  check("  Preview as the client is the same payload from the member's side, never counted", JSON.stringify((await P3.get3(JOR, ID, O)).preview) === JSON.stringify((await stored(ID)).sends[0].doc.p3) && (await P3.get3(JOR, ID, O)).views === 0);
  const ui = [src("app/post/proposals3/Proposals3.tsx"), ...readdirSync(path.join(root, "app/post/proposals3"), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !/^(quote|accept)[\\/]/.test(f) && f !== "Proposals3.tsx").sort().map((f) => src(`app/post/proposals3/${f}`))].join("\n");
  check("  the editor labels it Preview as the client, and says it is not counted", /Preview as the client/.test(ui) && /not counted/i.test(ui));
  check("  Send from your Gmail shows only with RN_SEND, and only sends on the member's tap", /v\.gmail &&/.test(ui) && /Send from your Gmail/.test(ui) && v.gmail === false);
}

/* ---------- 10. what the client gets ---------- */
console.log("1b. The quote: plans, sections, quantity, discounts, billing frequency, hidden columns");
{
  // The owner's case as a quote: $8,000 a month, a 6 month term, an optional add-on section left off.
  const q = M.cleanMoney({ termMonths: 6, noticeDays: 30, sections: [{ id: "fees", title: "Fees" }, { id: "addons", title: "Optional add-ons", optional: true }], rows: [{ id: "a", label: "Fractional VP of Sales", amount: 8000, cadence: "monthly", qty: 6, section: "fees" }, { id: "b", label: "Fractional RevOps lead", amount: 4000, cadence: "monthly", section: "addons" }, { id: "z", label: "Custom scope adjustment", amount: 0, cadence: "one-time", section: "addons" }] });
  const t = M.totals(q);
  check("quantity 6 on a monthly fee is refused: the fee stays $8,000 a month, never $48,000 a month", q.rows[0].qty === undefined && M.headline(q).amount === 8000 && M.headline(q).per === "/ month" && t.firstMonth === 8000, q.rows[0]);
  check("  and it is explained: use the term for months", /Use the term for months/.test(M.qtyProblem("monthly", 6) ?? "") && M.qtyProblem("one-time", 6) === null && M.qtyProblem("monthly", 1) === null);
  check("  $8,000 due at signing and $48,000 for the term, with the add-on section off", t.dueAtSigning === 8000 && t.termTotal === 48000 && !M.defaultPick(q).on.length, t);
  check("  no $0 row is saved in a section", q.rows.length === 2 && !q.rows.some((r) => r.label === "Custom scope adjustment"));
  check("an optional section is never pre-selected unless the member turns selected by default on", M.defaultPick({ ...q, sections: [q.sections![0], { ...q.sections![1], defaultOn: true }] }).on.join() === "addons" && M.cleanMoney({ ...q, sections: [{ id: "fees", title: "Fees" }, { id: "addons", title: "Optional add-ons", optional: true }] }).sections![1].defaultOn === false);
  const on = M.totals(q, { optionId: null, on: ["addons"] });
  check("the client selects the section: $12,000 a month, $12,000 at signing, $72,000 for the term", on.firstMonth === 12000 && on.dueAtSigning === 12000 && on.termTotal === 72000, on);
  check("  a pick keeps only real optional sections and rows", M.cleanPick(q, { optionId: null, on: ["addons", "fees", "a", "nope"] }).on.join() === "addons");
  check("an optional row inside a section needs its own tick", M.totals({ ...q, sections: [q.sections![0], { id: "addons", title: "Optional add-ons" }], rows: [q.rows[0], { ...q.rows[1], optional: true, defaultOn: false }] }).termTotal === 48000);
  const hidden = M.cleanMoney({ ...q, hide: ["item", "qty", "nonsense"] });
  check("hidden columns change how it looks only: every total is the same", hidden.hide!.join() === "item,qty" && JSON.stringify(M.totals(hidden)) === JSON.stringify(t) && JSON.stringify(M.scheduleLines(hidden)) === JSON.stringify(M.scheduleLines(q)));
  check("the step-down case as a quote still totals $102,000 with $9,500 at signing", M.totals(M.cleanMoney({ ...STEP, sections: [{ id: "fees", title: "Fees" }] })).termTotal === 102000 && M.totals(M.cleanMoney({ ...STEP, sections: [{ id: "fees", title: "Fees" }] })).dueAtSigning === 9500 && M.headline(STEP).amount === 18500);
  // Quantity on a one-time fee.
  const w = M.cleanMoney({ termMonths: 6, rows: [{ id: "a", label: "Retainer", amount: 8000, cadence: "monthly" }, { id: "w", label: "Workshop", amount: 3000, cadence: "one-time", qty: 2 }] });
  check("a one-time fee takes a quantity: two workshops at $3,000 are $6,000 once", w.rows[1].qty === 2 && M.totals(w).onceTotal === 6000 && M.totals(w).dueAtSigning === 14000 && M.totals(w).termTotal === 54000, M.totals(w));
  // Discounts.
  const d1 = M.totals(M.cleanMoney({ ...w, rows: [{ ...w.rows[0], discount: { kind: "percent", value: 10 } }, w.rows[1]] }));
  check("10% off a row: $7,200 a month, $49,200 for the term", d1.firstMonth === 7200 && d1.termTotal === 7200 * 6 + 6000, d1);
  const d2 = M.totals(M.cleanMoney({ ...w, rows: [{ ...w.rows[0], discount: { kind: "amount", value: 500 } }, w.rows[1]] }));
  check("$500 off a row comes off each billing: $7,500 a month", d2.firstMonth === 7500 && d2.termTotal === 7500 * 6 + 6000, d2);
  const d3 = M.totals(M.cleanMoney({ ...q, sections: [{ id: "fees", title: "Fees", discount: { kind: "percent", value: 25 } }, q.sections![1]] }), { optionId: null, on: ["addons"] });
  check("25% off a section touches only that section: $6,000 + $4,000 a month", d3.firstMonth === 10000 && d3.termTotal === 60000, d3);
  const d4m = M.cleanMoney({ ...w, discount: { kind: "amount", value: 2000 } });
  const d4 = M.totals(d4m);
  check("$2,000 off the total comes off once: $12,000 at signing, $52,000 for the term, and the schedule says so", d4.dueAtSigning === 12000 && d4.termTotal === 52000 && d4.discountTotal === 2000 && M.scheduleLines(d4m).includes("Discount: $2,000 off, once"), M.scheduleLines(d4m));
  const d5 = M.totals(M.cleanMoney({ ...w, discount: { kind: "percent", value: 50 } }));
  check("50% off the total halves every fee: $4,000 a month and $3,000 once", d5.firstMonth === 4000 && d5.onceTotal === 3000 && d5.termTotal === 27000, d5);
  check("a discount can never push a total below zero, and a 0 or wild discount is dropped", M.totals(M.cleanMoney({ ...w, discount: { kind: "amount", value: 9_000_000 } })).termTotal === 0 && M.cleanMoney({ ...w, discount: { kind: "percent", value: 0 } }).discount === undefined && M.cleanMoney({ ...w, discount: { kind: "percent", value: 140 } }).discount === undefined);
  // Billing frequency.
  const qm = M.cleanMoney({ termMonths: 12, rows: [{ id: "a", label: "Advisory", amount: 9000, cadence: "quarterly" }, { id: "k", label: "Kickoff", amount: 2000, cadence: "one-time" }] });
  const qt = M.totals(qm);
  check("quarterly: $9,000 a quarter over 12 months is four bills, $38,000 for the term, $11,000 at signing", qt.every[0].cadence === "quarterly" && qt.every[0].total === 36000 && qt.termTotal === 38000 && qt.dueAtSigning === 11000 && M.headline(qm).per === "/ quarter" && M.scheduleLines(qm)[0] === "$9,000 a quarter", qt);
  check("  over 6 months it is two bills, over 7 three", M.totals({ ...qm, termMonths: 6 }).every[0].total === 18000 && M.totals({ ...qm, termMonths: 7 }).every[0].total === 27000);
  const am = M.cleanMoney({ termMonths: 12, rows: [{ id: "a", label: "Retainer", amount: 5000, cadence: "monthly" }, { id: "y", label: "Planning offsite", amount: 12000, cadence: "annually" }] });
  check("annually beside monthly: $17,000 at signing, $72,000 for the term, never $12,000 times twelve", M.totals(am).dueAtSigning === 17000 && M.totals(am).termTotal === 72000 && M.scheduleLines(am).includes("$12,000 a year"), M.totals(am));
  check("  the pipeline reads a quarterly fee as its monthly worth", M.pipelineValue(qm).monthly === 3000 && M.pipelineValue(qm).total === 38000);
  // Plans.
  const pl = M.cleanMoney({ termMonths: 6, options: [{ id: "x", name: "Advisory", features: ["One day a week", ""] }, { id: "y", name: "Operating", recommended: true }, { id: "z", name: "Embedded", recommended: true }], rows: [{ id: "1", label: "Advisory", amount: 5000, cadence: "monthly", option: "x" }, { id: "2", label: "Operating", amount: 8000, cadence: "monthly", option: "y" }, { id: "3", label: "Embedded", amount: 12000, cadence: "monthly", option: "z" }] });
  check("three plans, one Recommended at most, and the page opens on it", pl.options!.filter((o) => o.recommended).length === 1 && M.defaultPick(pl).optionId === "y" && pl.options![0].features!.join() === "One day a week" && M.headline(pl, { optionId: "z", on: [] }).amount === 12000);
  // Sections fall back to Fees and Optional add-ons, and the sources stay with the rows.
  const sv = M.sectionsOf(SIMPLE);
  check("fee rows from a call map onto the quote: Fees and Optional add-ons, each row with its source", sv.map((x) => x.title).join() === "Fees,Optional add-ons" && sv[1].rows[0].source === "call" && M.subtotalWords(SIMPLE, sv[1].rows) === "$4,000 a month");
  check("  saving the quote keeps a row's source while its figure is the same, and marks a changed one as the member's", M.cleanMoney({ ...SIMPLE, sections: [{ id: "fees", title: "Fees" }], rows: [{ ...SIMPLE.rows[0], source: "x" }, { ...SIMPLE.rows[1], amount: 4500 }] }, { ...SIMPLE, rows: [{ ...SIMPLE.rows[0], source: "call 12:31" }, SIMPLE.rows[1]] }).rows.map((r) => r.source).join() === "call 12:31,member");
  // The client's payload: the quote without sources, the accept block without an email.
  const C3 = await import("../lib/proposals/p3/client.ts");
  const page = C3.client3({ companyName: "Northwind Analytics", fields: {}, p3: { v: 3, stage: "page", by: "merlin", role: "Fractional CRO", outline: [], log: [], money: { ...d4m, rows: d4m.rows.map((r) => ({ ...r, source: "call 12:31" })), sections: [{ id: "fees", title: "Fees" }], hide: ["qty"] }, start: null, daysAWeek: null, blocks: [{ id: "t", kind: "terms", title: "Terms", heading: "", body: "Net 15." }], proof: [], quotes: [], src: { figures: [], lines: [], used: [], from: "" }, flags: [], removed: [], brand: null, site: null, marks: {}, audit: [], acceptCfg: { others: [{ name: "Priya Nair", email: "priya.private@example.com" }], agreeTerms: true } } as never }, { name: "Jordan Reyes", title: "Fractional CRO" });
  const raw = JSON.stringify(page);
  check("the client's payload carries the quote (sections, discount, hidden columns, quantity) and no source", !raw.includes("12:31") && !raw.includes("\"source\":\"call") && page.money.rows.every((r) => !("source" in r)) && page.money.discount?.value === 2000 && page.money.hide?.join() === "qty" && page.money.rows[1].qty === 2 && Object.keys(page.money).sort().join() === "discount,hide,noticeDays,rows,sections,termMonths", Object.keys(page.money));
  check("  and the accept block names who else is on the agreement, never their email", page.accept!.also.join() === "Priya Nair" && page.accept!.agreeTerms === true && page.accept!.hasTerms === true && !raw.includes("priya.private"));
  check("  the signed record offers an optional section as one add-on", C3.legacyPricing(q, "Fractional CRO").addOns.some((a) => a.id === "addons" && a.price === 4000 && a.billing === "month") && C3.pickOfChoice(q, { optionId: "base", addOnIds: ["addons"] }).on.join() === "addons");
}

console.log("10. The client's raw responses");
let RAW = "";
{
  const r = await post(SIGN, "/api/sign", { token: tokenOf(LINK), op: "view" });
  RAW = await r.text();
  const j = JSON.parse(RAW);
  check("the client's page loads from the link alone, and now it is counted once", r.status === 200 && (await stored(ID)).sends[0].views === 1 && !!(await stored(ID)).sends[0].viewedAt);
  await post(SIGN, "/api/sign", { token: tokenOf(LINK), op: "view" });
  check("  a second open counts again (a view count), and the member sees 2", (await P3.get3(JOR, ID, O)).views === 2);
  const banned = [SENTINEL, "Presenter note", "push on the board date", "call 00:12", "to confirm", "Market rate", "same problem named", "\"why\"", "\"src\"", "\"quotes\":[{\"at\"", "\"log\"", "\"audit\"", "\"notes\"", "\"flags\"", "\"removed\"", "\"source\":\"call", "\"source\":\"member", "Brightwater", "rate_band", "your_rate"];
  const leaks = banned.filter((b) => RAW.includes(b));
  check("the raw response holds no presenter notes, transcript, sources, change log, flags, reasons or rate hints", leaks.length === 0, leaks);
  check("  the page is the allow-list: exactly these keys", Object.keys(j.doc.p3).sort().join() === "accept,author,blocks,brand,company,daysAWeek,money,proof,role,start,v" && Object.keys(j.doc.p3.accept).sort().join() === "agreeTerms,also,hasTerms" && j.doc.p3.blocks.every((b: object) => Object.keys(b).every((k) => ["body", "heading", "id", "kind", "layout", "quotes", "style", "title"].includes(k))) && Object.keys(j.doc.p3.blocks[0]).sort().join() === "body,heading,id,kind,layout,quotes,title" && Object.keys(j.doc.p3.money.rows[0]).every((k) => ["id", "label", "amount", "cadence", "fromMonth", "toMonth", "optional", "defaultOn", "credit", "option", "qty", "discount", "section"].includes(k)), Object.keys(j.doc.p3));
  check("  the member's own email is there once, as the author's (the mail icon on the sender card), and nowhere else", j.doc.p3.author.email === "jor.p3@example.com" && RAW.split("jor.p3@example.com").length === 2 && Object.keys(j.doc.p3.author).sort().join() === "email,firm,initials,name,title", Object.keys(j.doc.p3.author));
  check("  the member is the author: name, title, initials", j.doc.p3.author.name === "Jordan Reyes" && j.doc.p3.author.title === "Fractional CRO" && j.doc.p3.author.initials === "JR");
  check("  success stories use only what the case holds; the unnamed client is described, never named", j.doc.p3.proof.length === 2 && j.doc.p3.proof.some((p: { client: string }) => p.client === "A software company, $20M to $50M") && j.doc.p3.proof.some((p: { client: string }) => p.client === "Harbor Ledger") && !RAW.includes("Brightwater Systems") && j.doc.p3.proof[0].outs[0].was === "31%" && j.doc.p3.proof[0].outs[0].now === "8%");
  check("  the money rows are there in full so the page shows every period before acceptance", M.scheduleLines(CL.moneyOfClient(j.doc.p3.money)).some((l) => /Total scheduled fees for the term: \$102,000/.test(l)) && j.doc.p3.money.rows.some((q: { optional?: boolean }) => q.optional));
  // [fix4] The signer's name (lib/signerName.ts): any real name signs, on the proposal's page and on a contract's alike.
  {
    const N = await import("../lib/signerName.ts");
    const fine = ["Dana Whitfield", "Madonna", "毛泽东", "Nguyễn Thị Minh Khai", "José María d’Alembert-Núñez", "Seán O'Brien", "Martin Luther King, Jr.", "John Smith 3rd", "Иван Петров", "محمد بن سلمان", "राजेश कुमार", "Zoë", "Li", "X Æ A-12"];
    check("[fix4] any real name signs: one word, every script, marks, digits, comma, dot, both apostrophes, hyphen", fine.every((n) => N.signerNameProblem(n) === null), fine.filter((n) => N.signerNameProblem(n)).map((n) => [n, N.signerNameProblem(n)]));
    check("[fix4]   combining marks: the same name typed either way is kept as one (NFC)", N.tidySignerName("Jose\u0301 Nun\u0303ez") === "Jos\u00e9 Nu\u00f1ez" && N.signerNameProblem("Jose\u0301 Nun\u0303ez") === null && N.signerNameProblem("नरेंद्र मोदी") === null);
    check("[fix4]   control and bidi characters are still taken out, and spaces made one", N.tidySignerName("  Dana\u202E\u0007  \tWhit\u200Bfield\uFEFF ") === "Dana Whitfield");
    check("[fix4]   refused with why: nothing, one letter, digits only", N.signerNameProblem("") === "Type your name." && N.signerNameProblem("D") === "Type at least 2 letters of your name." && N.signerNameProblem("12345") === "Type at least 2 letters of your name." && N.signerNameProblem("", "their") === "Type their name.");
    check("[fix4]   refused with why: a character no name has, named", /Take out @ ! and it will work\.$/.test(N.signerNameProblem("Dana@Whit!field") ?? "") && /letters, digits, spaces, commas, dots, apostrophes and hyphens/.test(N.signerNameProblem("<b>Dana</b>") ?? ""));
    check("[fix4]   the length is as before (100), and one too long is told its count, never cut in silence", N.SIGNER_NAME_MAX === 100 && N.signerNameProblem("Ab".repeat(50)) === null && N.signerNameProblem("Ab".repeat(50) + "c") === "Keep the name to 100 characters. This one has 101.");
    const noDash = (s: string | null) => !s || !/—/.test(s);
    check("[fix4]   the words: no em dash, no 'we'", ["", "D", "a@b", "x".repeat(200)].every((n) => noDash(N.signerNameProblem(n)) && !/\bwe\b/i.test(N.signerNameProblem(n) ?? "")));
    const pages = { c3: src("app/sign/Client3.tsx"), sign: src("app/sign/Sign.tsx"), d1: src("app/sign/DocSign.tsx"), d2: src("app/sign/DocSign2.tsx") };
    check("[fix4] every signing page reads the one rule, and has no rule of its own", Object.values(pages).every((t) => /from "@\/lib\/signerName"/.test(t) && /NAME_RE = \{ test: signerNameOk \}/.test(t) && !/\\p\{L\}/.test(t)) && /signerNameProblem\(name\)/.test(src("lib/proposals/store.ts")) && /signerNameProblem\(name\)/.test(src("lib/documents/store.ts")));
    check("[fix4]   a refused name says why next to the field (role=alert, tied to the input) on each", Object.values(pages).every((t) => /data-name-why/.test(t) && /aria-invalid=\{!!nameNo\}/.test(t) && /role="alert" data-name-why>\s*\{nameNo\}/.test(t)));
    check("[fix4]   and a button that is off says what is missing, beside it", Object.values(pages).every((t) => /data-why-not/.test(t)) && /disabled=\{busy \|\| !ready\} aria-describedby=\{whyNot \? "c3-why" : undefined\}/.test(pages.c3));
    check("[fix4]   nobody is asked for a first and last name to sign", ![...Object.values(pages), src("lib/proposals/store.ts"), src("lib/documents/store.ts")].some((t) => /first and last/.test(t)));
    check("[fix4] Enter in the 6-digit code field submits: the proposal's page by key, the others by their form", (pages.c3.match(/onKeyDown=\{\(e\) => codeEnter\(e,/g) ?? []).length === 2 && /e\.key !== "Enter"/.test(pages.c3) && [pages.sign, pages.d1, pages.d2].every((t) => /<form[\s\S]{0,400}op: "verify", code[\s\S]{0,900}autoComplete="one-time-code"[\s\S]{0,900}type="submit"/.test(t)));
  }
  const pg = src("app/sign/Client3.tsx") + src("app/post/proposals3/quote/QuoteBlock.tsx");
  check("  the page shows the schedule, the amount due at signing and the total with the termination words before Accept", /scheduleLines|totals\(/.test(pg) && /Due at signing/.test(pg) && /TERMINATION/.test(pg));
  {
    // The look and layout the member set reach the client through the allow-list, field by field, and nothing else rides along.
    const sp = structuredClone(await stored(ID)) as Awaited<ReturnType<typeof stored>> & { p3: NonNullable<Awaited<ReturnType<typeof stored>>["p3"]> };
    const PIC = "data:image/png;base64,iVBORw0KGgo=";
    const [b1, b2, b3] = sp.p3.blocks.filter((b) => !["cover", "investment", "proof", "accept"].includes(b.kind));
    Object.assign(b1, { layout: "timeline", style: { bg: "image", image: PIC, width: "wide", space: "l", note: SENTINEL }, notes: `Presenter note ${SENTINEL}`, src: "call 00:12" });
    Object.assign(b2, { style: { bg: "image", image: "https://elsewhere.example/x.png", width: "sideways" } });
    Object.assign(b3, { style: { bg: "accent", image: PIC } });
    sp.p3.acceptCfg = { others: [{ name: "Priya Shah", email: "priya.other@northwind-analytics.example" }], agreeTerms: true };
    const c = CL.client3(sp, { name: "Jordan Reyes", title: "Fractional CRO", email: "jor.p3@example.com" });
    const raw = JSON.stringify(c);
    const at = (id: string) => c.blocks.find((b) => b.id === id)!;
    check("  a block's look and layout reach the client as set: the picture, wide, roomy, a timeline", at(b1.id).layout === "timeline" && JSON.stringify(at(b1.id).style) === JSON.stringify({ bg: "image", image: PIC, width: "wide", space: "l" }), at(b1.id).style);
    check("  only the fixed choices pass: a picture that is not the member's upload, an unknown width and a stray picture are dropped", at(b2.id).style === undefined && JSON.stringify(at(b3.id).style) === JSON.stringify({ bg: "accent" }), [at(b2.id).style, at(b3.id).style]);
    check("  every block carries a layout from the fixed list, so the client's page lays it out as the editor does", c.blocks.every((b) => ["text", "title", "timeline", "bio", "features"].includes(b.layout ?? "")));
    check("  nothing rides along with the look: no notes, sources, transcript or rate hints", banned.filter((b) => raw.includes(b)).length === 0, banned.filter((b) => raw.includes(b)));
    check("  someone named beside the signer is a name only: their email never leaves the server", c.accept!.also.join() === "Priya Shah" && !raw.includes("priya.other@") && !raw.includes(sp.signer?.email ?? "nobody@"), raw.match(/[\w.]+@[\w.-]+/g));
    const ed = src("app/post/proposals3/editor/Editor.tsx");
    const cv = src("app/post/proposals3/editor/Canvas.tsx");
    check("  Preview as the client, Present and the live link are one component (BuyerPage), drawn from the client payload", /<BuyerPage /.test(ed) && /buyer\("c3-present"\)/.test(ed) && /!edit \? buyer\("c3-embed"\)/.test(ed) && /c=\{v\.preview\}/.test(ed) && (pg.match(/<BuyerPage /g) ?? []).length === 1 && /export function BuyerPage/.test(pg));
    check("  the client's page shows the marks as the editor does (bold, italic, links, subheads) and the editor draws its fees and Accept through the same block", /import \{ Rich, inline, itemsOf \} from "..\/post\/proposals3\/rich"/.test(pg) && /<Rich text=\{b\.body\} \/>/.test(pg) && /<BlockBody /.test(cv) && /blockLook\(b\)/.test(cv) && !/MoneyEditor/.test(ed + cv + src("app/post/proposals3/builder/Builder.tsx")));
  }
  {
    const evs = [src("app/post/evidence/Evidence.tsx"), src("app/post/ui3/work/evidence/EvidencePage.tsx")];
    const p3 = src("app/post/proposals3/Proposals3.tsx");
    check("  a case saved from a proposal's hand-off goes back to that proposal (both Evidence pages), which offers it in Proof and adds nothing without a tap", evs.every((t) => /backToProposal\(handoff\.back, [xy]\)/.test(t)) && /rn_p3_newcase/.test(src("app/post/evidence/open.ts")) && /newCaseFor\(initial\)/.test(p3) && /Add to Proof/.test(p3) && /onClick=\{\(\) => void add\(\)\}/.test(p3));
  }
  for (const op of ["code"]) {
    const rr = await post(SIGN, "/api/sign", { token: tokenOf(LINK), op });
    const t = await rr.text();
    check(`  the "${op}" response is clean too`, rr.status === 200 && banned.filter((b) => t.includes(b)).length === 0, t.slice(0, 200));
  }
}

/* ---------- 11. accept ---------- */
console.log("11. Accept, once");
const TOK = tokenOf(LINK);
{
  const addOn = (await stored(ID)).p3!.money.rows.find((q) => q.optional)!.id;
  const code = [...mails].reverse().find((m) => /\b\d{6}\b/.test(m.text))!.text.match(/\b(\d{6})\b/)![1];
  const ver = await post(SIGN, "/api/sign", { token: TOK, op: "verify", code });
  check("the client confirms their email with the code (the existing signing)", ver.status === 200 && JSON.parse(await ver.text()).codeVerified === true);
  const view = await S.signerView(TOK, client, O);
  const ch = await post(SIGN, "/api/sign", { token: TOK, op: "choose", choice: { optionId: "base", addOnIds: [addOn] } });
  check("the client turns the add-on on: the pick is kept", ch.status === 200 && JSON.parse(await ch.text()).choice.addOnIds[0] === addOn);
  mails.length = 0;
  const body = { token: TOK, op: "sign", name: "Dana Whitfield", consent: true, hash: view.hash, choice: { optionId: "base", addOnIds: [addOn] } };
  // Two tabs at once, then a retry.
  const [a, b] = await Promise.all([post(SIGN, "/api/sign", body), post(SIGN, "/api/sign", body)]);
  const c = await post(SIGN, "/api/sign", body);
  const codes = [a.status, b.status, c.status].sort().join();
  const same3 = (await Promise.all([a, b, c].map((r) => r.json()))) as { status: string; signedAt: string }[];
  check("two tabs and a retry: one acceptance, and each tap shows the signed page", codes === "200,200,200" && same3.every((r) => r.status === "signed" && r.signedAt === same3[0].signedAt), { codes, same3: same3.map((r) => r.signedAt) });
  const p = await stored(ID);
  check("  one contract, one accepted record", !!p.p3!.accepted && !!p.p3!.contract && p.p3!.audit.filter((e) => e.kind === "contract").length === 1 && p.p3!.audit.filter((e) => e.kind === "accepted").length === 1);
  check("the accepted record holds the pick and the whole schedule: $126,000 with the add-on, $9,500 due at signing", p.p3!.accepted!.pick.on[0] === addOn && p.p3!.accepted!.lines.includes("Total scheduled fees for the term: $126,000, subject to the agreed termination provisions") && p.p3!.accepted!.lines.includes("Due at signing: $9,500"), p.p3!.accepted!.lines);
  check("  the signed record's total is the schedule, never one month times the term", /Months 1 to 3: \$22,500 a month/.test(p.sends[0].signed!.choice!.total) && /\$126,000/.test(p.sends[0].signed!.choice!.total) && p.sends[0].signed!.choice!.monthly === 22500, p.sends[0].signed!.choice);
  const ct = p.p3!.contract!;
  check("the contract is built from the accepted option and terms", /^Fractional CRO agreement · Northwind Analytics$/.test(ct.title) && ct.clauses.some((x) => x.title === "Fees" && /Months 4 to 6: \$18,000 a month/.test(x.text) && /Board reporting|\$22,500/.test(x.text)) && ct.clauses.some((x) => x.title === "Due at signing" && /\$9,500, credited against the first invoices\. It is not charged again\./.test(x.text)) && ct.clauses.some((x) => x.title === "Services" && /2\.5 days a week/.test(x.text) && /starting Monday, January 11/.test(x.text)), ct.clauses);
  const rows = C2.rowsOf(await T.loadState(), "mem_jor", Date.now(), O);
  check("it is in Contracts, awaiting the member's countersignature", rows.filter((r) => r.id === ID).length === 1 && rows.find((r) => r.id === ID)!.words === "Awaiting you" && rows.find((r) => r.id === ID)!.action === "sign" && rows.find((r) => r.id === ID)!.title === ct.title, rows.find((r) => r.id === ID));
  const e = (await pipe("mem_jor")).filter((x) => x.companyId === "c_nw");
  check("the pipeline moved to Won, once, with the right value: $22,500 a month for 6 months", e.length === 1 && e[0].stage === "won" && e[0].won?.rate === 22500 && e[0].won?.months === 6 && e[0].won?.pricing === "monthly", e[0]);
  check("  the pipeline entry holds the schedule, the one-time fee and the total for the term ($126,000), not just one month", JSON.stringify(e[0].won?.schedule) === JSON.stringify([{ from: 1, to: 3, amount: 22500 }, { from: 4, to: 6, amount: 18000 }]) && e[0].won?.once === 4500 && e[0].won?.total === 126000, e[0].won);
  const PL = await import("../lib/pipeline.ts");
  check("  its words for the card: Total for the term, with each period and the one-time fee", PL.termTotalWords(e[0].won) === "Total for the term: $126,000 (months 1 to 3 $22,500, months 4 to 6 $18,000, $4,500 once)" && PL.termTotalWords({ }) === null && PL.monthlyValue(e[0].won) === 22500, PL.termTotalWords(e[0].won));
  check("  the pipeline's card, the deal's drawer and my_pipeline show it; an entry with typed terms keeps its one monthly figure", /termTotalWords\(rec\.won\)/.test(src("app/post/PipelineBlock.tsx")) && /termTotalWords\(r\.won\)/.test(src("app/post/pipeline/DealDrawer.tsx")) && /total_for_term/.test(src("lib/mcp/tools.ts")));
  v = await P3.get3(JOR, ID, O);
  check("the state: proposal accepted, contract awaiting countersignature", v.state === "awaiting_countersignature" && v.steps[0].done && v.steps[0].label === "Proposal accepted" && !v.steps[1].done && v.steps[1].label === "Contract awaiting countersignature");
  check("the accepted version is immutable: the page, the fees, the signer and the cases all refuse", (await Promise.all([refused(P3.patch3(JOR, ID, { start: "March 1" }, O)), refused(P3.patch3(JOR, ID, { money: SIMPLE }, O)), refused(P3.edit3(JOR, ID, { instruction: "remove proof" }, O)), refused(P3.build3(JOR, ID, {}, O)), refused(P3.publish3(JOR, ID, {}, O)), refused(S.updateProposal(JOR, ID, { title: "Changed" }, O))])).every((r) => /accepted|signed/.test(r ?? "")));
  check("  and the frozen document still hashes to what was signed", S.hashDoc(p.sends[0].doc) === p.sends[0].hash && p.sends[0].signed!.hash === p.sends[0].hash);
  check("the audit trail has each step in order", ["created", "built", "live", "accepted", "contract"].every((k) => p.p3!.audit.some((x) => x.kind === k)) && p.sends[0].events.some((x) => x.kind === "signed"));
  const after = await post(SIGN, "/api/sign", { token: TOK, op: "view" });
  const t = await after.text();
  check("the client's page after accepting: signed, awaiting the member, still nothing private", JSON.parse(t).status === "signed" && JSON.parse(t).awaitingMember === true && !t.includes(SENTINEL) && !t.includes("Presenter note"));
  check("accepting offers (never does by itself) saving a case study for later", !p.p3!.marks.caseLater && (await P3.mark3(JOR, ID, { state: "case_later" }, O)).p3.marks.caseLater !== undefined && ((await T.loadState()).evidence?.mem_jor ?? []).length === 4);
}

/* ---------- 12. the other states ---------- */
console.log("12. States");
{
  check("deposit and start can't be marked before... they can now: deposit paid", (await P3.mark3(JOR, ID, { state: "deposit_paid", note: "Wire received" }, O)).steps.find((s) => s.key === "deposit")!.done);
  const sigSet = await import("../lib/proposals/memberSig.ts");
  await sigSet.setMySignature(JOR, { method: "typed", typed: "Jordan Reyes", consent: true }, O);
  await S.countersignProposal(JOR, ID, { method: "saved", who: client }, O);
  await S.countersignProposal(JOR, ID, { method: "saved", who: client }, O);
  v = await P3.get3(JOR, ID, O);
  check("the member countersigns in Contracts (twice does it once): contract executed", v.steps[1].done && v.steps[1].label === "Contract executed" && (await stored(ID)).sends[0].events.filter((e) => e.kind === "countersigned").length === 1);
  check("  the state is the furthest step reached: deposit paid", v.state === "deposit_paid" && v.stateSay === "Deposit paid");
  check("  the pipeline was not moved or revalued a second time", (await pipe("mem_jor")).filter((x) => x.companyId === "c_nw").length === 1 && (await pipe("mem_jor")).find((x) => x.companyId === "c_nw")!.won?.rate === 22500);
  check("  Contracts shows it completed, once", C2.rowsOf(await T.loadState(), "mem_jor", Date.now(), O).filter((r) => r.id === ID).map((r) => r.words).join() === "Completed");
  v = await P3.mark3(JOR, ID, { state: "started" }, O);
  v = await P3.mark3(JOR, ID, { state: "started" }, O);
  check("engagement started, marked twice, recorded once", v.state === "started" && v.p3.audit.filter((e) => e.kind === "started").length === 1);
  v = await P3.mark3(JOR, ID, { state: "deposit_unpaid" }, O);
  check("a mark can be taken back by hand", !v.steps.find((s) => s.key === "deposit")!.done && v.state === "started");
  // An amendment.
  const am = await P3.amend3(JOR, ID, O);
  const am2 = await P3.amend3(JOR, ID, O);
  check("a later change is an amendment: a new draft that says what it amends; asked twice, one draft", am.proposal.id !== ID && am.p3.amends?.id === ID && !am.p3.accepted && am.state === "draft" && am2.proposal.id === am.proposal.id);
  check("  the accepted one is unchanged, with the amendment on its audit trail", (await stored(ID)).p3!.audit.some((e) => e.kind === "amendment") && (await stored(ID)).p3!.accepted!.lines.includes("Due at signing: $9,500") && S.hashDoc((await stored(ID)).sends[0].doc) === (await stored(ID)).sends[0].hash);
  const amv = await P3.patch3(JOR, am.proposal.id, { money: { ...am.p3.money, termMonths: 9 } }, O);
  check("  the amendment can change (a 9 month term), and shares as its own version", amv.p3.money.termMonths === 9 && amv.canShare);

  // Declined by the client, expired, and by hand.
  const mk = async (name: string, site?: string) => {
    let w = await P3.start3(JOR, { text: CALL.replace(/Northwind/g, name), kind: "notes", companyName: name === "Northwind" ? "Northwind Analytics" : name, ...(site ? { site } : {}) }, O);
    const id = w.proposal.id;
    const drop = w.p3.money.rows.filter((r) => r.amount);
    w = await P3.patch3(JOR, id, { money: { ...w.p3.money, rows: drop }, outline: w.p3.outline.filter((o) => o.title !== "Timeline") }, O);
    w = await P3.build3(JOR, id, { text: CALL }, O);
    const hid = w.p3.blocks.find((b) => b.kind === "heard")!.id;
    w = await P3.patch3(JOR, id, { block: { id: hid, body: "Bookings have stayed flat." }, signer: { name: "Dana Whitfield", email: "dana@northwind-analytics.example" } }, O);
    return w;
  };
  let d = await mk("Quillfeather Labs");
  check("a second proposal for a company not on Merlin still builds and is ready", d.canShare && d.proposal.company.name === "Quillfeather Labs", d.ready);
  d = await P3.publish3(JOR, d.proposal.id, {}, O);
  const dt = tokenOf(d.link!);
  await S.signerView(dt, client, O);
  await verify(dt);
  await S.declineProposal(dt, { reason: "Not this quarter" }, client, O);
  d = await P3.get3(JOR, d.proposal.id, O);
  check("the client declines: Declined, no contract, and it can be taken back to draft", d.state === "declined" && !d.p3.contract && d.link === null);
  check("  a declined link can't be accepted", /^409/.test((await refused(S.signProposal(dt, { name: "Dana Whitfield", consent: true, hash: (await stored(d.proposal.id)).sends[0].hash }, client, O))) ?? ""));

  let e = await mk("Pinecrest Robotics");
  e = await P3.publish3(JOR, e.proposal.id, { linkDays: 14 }, O);
  const later = Date.now() + 15 * DAY;
  check("after the link's last day: Expired, for the member and the client, and it can't be accepted", (await P3.get3(JOR, e.proposal.id, O, later)).state === "expired" && (await S.signerView(tokenOf(e.link!), client, O, later)).status === "expired" && /^409/.test((await refused(S.signProposal(tokenOf(e.link!), { name: "Dana Whitfield", consent: true, hash: "x" }, client, O, later))) ?? ""));
  e = await P3.mark3(JOR, e.proposal.id, { state: "draft" }, O);
  check("a live link taken back to draft by hand stops working, and the draft can change again", e.state === "draft" && e.link === null && (await S.signerView(tokenOf((await stored(e.proposal.id)).sends.length ? S.signLink(O, (await stored(e.proposal.id)).sends[0]) : ""), client, O)).status === "void" && (await P3.patch3(JOR, e.proposal.id, { start: "February 1" }, O)).p3.start === "February 1");
  e = await P3.publish3(JOR, e.proposal.id, {}, O);
  const liveTok = tokenOf(e.link!);
  e = await P3.mark3(JOR, e.proposal.id, { state: "accepted", note: "Signed their paper" }, O);
  e = await P3.mark3(JOR, e.proposal.id, { state: "accepted" }, O);
  check("accepted by hand (closed off Merlin), twice: one acceptance, one contract record, marked by hand", e.state === "accepted" && e.p3.accepted?.how === "by hand" && e.p3.audit.filter((x) => x.kind === "accepted").length === 1 && e.p3.marks.hand?.note === "Signed their paper");
  check("  the live link is closed so the client can't also sign it", (await S.signerView(liveTok, client, O)).status === "void");
  check("  deposit paid and started follow by hand", (await P3.mark3(JOR, e.proposal.id, { state: "deposit_paid" }, O)).state === "deposit_paid");
  let h = await mk("Thistledown Freight");
  h = await P3.mark3(JOR, h.proposal.id, { state: "declined", note: "Went with an agency" }, O);
  check("declined by hand, then back to draft", h.state === "declined" && (await P3.mark3(JOR, h.proposal.id, { state: "draft" }, O)).state === "draft");
  check("deposit paid before acceptance is refused", /^409 That comes after the proposal is accepted/.test((await refused(P3.mark3(JOR, h.proposal.id, { state: "deposit_paid" }, O))) ?? ""));
  check("the list shows each proposal's state", (await S.listProposals(JOR, O)).proposals.filter((p) => p.p3).map((p) => p.p3!.say).sort().join() === ["Declined", "Deposit paid", "Draft", "Draft", "Engagement started"].join(), (await S.listProposals(JOR, O)).proposals.filter((p) => p.p3).map((p) => p.p3!.say));
  check("another member can't read or change any of it", /^404/.test((await refused(P3.get3(SAM, ID, O))) ?? "") && /^404/.test((await refused(P3.mark3(SAM, ID, { state: "started" }, O))) ?? ""));
}

/* ---------- 12b. the Evidence Bank as the one source, with a record of what was served ---------- */
console.log("12b. Approved cases only, and a record of what was served");
{
  const p = await stored(ID);
  const bankNow = (await T.loadState()).evidence!.mem_jor;
  const ver = (id: string) => bankNow.find((c) => c.id === id)!.updatedAt;
  check("only cases marked ready are routed in: the draft case was never offered, picked, given or shown", !v.bank.some((b) => b.id === "ev_draft000004") && !JSON.stringify(p.p3).includes("ev_draft000004") && !aiBodies.some((b) => b.includes("Not ready")));
  check("the proposal records which cases were given to Merlin, each with the case's version", p.p3!.served!.given.map((c) => c.id).sort().join() === "ev_forecast001,ev_ramp0000002" && p.p3!.served!.given.every((c) => c.version === ver(c.id)), p.p3!.served);
  check("  and which were shown to the client", p.p3!.served!.shown.map((c) => c.id).sort().join() === "ev_forecast001,ev_ramp0000002" && p.p3!.served!.shown.every((c) => c.version === ver(c.id)));
  check("  the record never reaches the client", !RAW.includes("served") && !RAW.includes("ev_forecast001"));
  check("the Evidence Bank's own Used in list has this proposal on both cases, and not on the dental one", bankNow.find((c) => c.id === "ev_forecast001")!.usedIn.includes(ID) && bankNow.find((c) => c.id === "ev_ramp0000002")!.usedIn.includes(ID) && !bankNow.find((c) => c.id === "ev_dental00003")!.usedIn.includes(ID), bankNow.map((c) => c.usedIn));
  // The member edits the case later.
  const frozen = JSON.stringify(p.sends[0].doc.p3!.proof);
  await T.tableInternals.mutate((s) => {
    const c = s.evidence!.mem_jor.find((q) => q.id === "ev_forecast001")!;
    c.text = "Rewritten later with a different number: 99%.";
    c.updatedAt = iso(DAY);
  });
  const after = await P3.get3(JOR, ID, O);
  check("editing a case later does not change the accepted proposal, its client page or its record", JSON.stringify((await stored(ID)).sends[0].doc.p3!.proof) === frozen && !JSON.stringify(after.preview).includes("99%") && !JSON.stringify(after.p3.proof).includes("99%") && after.p3.served!.shown.find((c) => c.id === "ev_forecast001")!.version !== iso(DAY));
  check("on Won, the case study offer is prefilled from the accepted proposal with results left blank, and nothing is in the bank", after.p3.caseDraft?.client === "Northwind Analytics" && /Northwind hired eight/.test(after.p3.caseDraft!.problem) && /Initial term: 6 months/.test(after.p3.caseDraft!.term) && after.p3.caseDraft!.results === "" && bankNow.length === 4, after.p3.caseDraft);
}

/* ---------- 12c. picking the deal ---------- */
console.log("12c. The pipeline deal picker");
{
  const d = await P3.deals3(JOR, CALL);
  check("the member's pipeline deals are offered, with their stage", d.deals.some((x) => x.name === "Northwind Analytics" && x.stage === "Won") && d.deals.every((x) => !!x.companyId && x.companyId !== "c_nw" && x.companyId !== "c_lk"), d.deals);
  check("  the best match is suggested from the call's text, saying why", d.deals.find((x) => x.companyId === d.best)?.name === "Northwind Analytics" && /Northwind Analytics is named/.test(d.why ?? ""), d);
  check("  a call that names none of them suggests nothing", (await P3.deals3(JOR, "We talked for an hour about a bakery in Lisbon and its ovens, nothing else at all.")).best === null);
  check("  another member sees only their own", !(await P3.deals3(SAM, CALL)).deals.some((x) => x.name === "Northwind Analytics" && x.stage === "Won"));
  const w = await P3.start3(JOR, { text: CALL, kind: "notes", companyId: d.best, manual: true }, O);
  check("a proposal started from the picked deal is linked to that company (no name typed)", w.proposal.company.name === "Northwind Analytics" && w.proposal.company.id === d.best);
  // [p1flow] A Won deal: marked so the picker asks first, and a proposal there (a renewal) is attached to it, which stays Won.
  check("  a Won deal is marked won, so the picker never offers it silently as new", d.deals.find((x) => x.name === "Northwind Analytics")?.won === true && d.deals.filter((x) => x.name === "Northwind Analytics").length === 1 && d.deals.filter((x) => x.stage !== "Won").every((x) => !x.won));
  const before = (await pipe("mem_jor")).filter((x) => x.companyId === "c_nw");
  const PHk = await import("../lib/proposals/pipelineHook.ts");
  await T.tableInternals.mutate((s) => PHk.pipelineEvent(s, "mem_jor", "c_nw", "proposal_sent", new Date().toISOString()));
  const after = (await pipe("mem_jor")).filter((x) => x.companyId === "c_nw");
  check("  the renewal goes live: no second deal at Proposal, the won deal stays Won with its value", before.length === 1 && after.length === 1 && after[0].stage === "won" && after[0].id === before[0].id && after[0].won?.rate === 22500, after.map((x) => [x.stage, x.value, x.won?.rate]));
  const B = src("app/post/proposals3/builder/Builder.tsx");
  check("  the picker asks \"This deal is Won. Start a renewal proposal?\" and only a yes links it, never Merlin's suggestion alone", /This deal is Won\. Start a renewal proposal\?/.test(B) && /d\.won \? \(setRenew\(d\)/.test(B) && /b && !b\.won && !deal/.test(B));
  // The proposal's monthly value fills the deal's own value when the member typed none (never a guess).
  const st = { pipeline: {}, proposals: [{ id: "p_v", memberId: "mem_v", companyId: "c_v", p3: { money: STEP }, sends: [{ sentAt: "2026-11-02T10:00:00.000Z" }], signer: { name: "Rae Value", email: "rae@v.example" }, updatedAt: "2026-11-02T10:00:00.000Z" }] } as never;
  const ev = PHk.proposalToPipeline(st, "mem_v", "c_v", "proposal_sent", "2026-11-02T10:00:00.000Z");
  check("  a proposal sent at a deal with no value: the deal's value is the proposal's monthly value ($18,500), from code", ev.stage === "proposal" && ev.value?.amount === M.pipelineValue(STEP).monthly && ev.value.amount === 18500, ev.value);
  (ev as { value?: unknown }).value = { amount: 9000, per: "month" };
  check("  a value the member typed is never replaced", PHk.proposalToPipeline(st, "mem_v", "c_v", "proposal_sent", "2026-11-03T10:00:00.000Z").value?.amount === 9000);
}

/* ---------- 12d. priced options ---------- */
console.log("12d. Two or three priced options");
{
  let w = await P3.start3(JOR, { text: CALL, kind: "call", companyName: "Verdant Loop" }, O);
  const id = w.proposal.id;
  check("one way to work on the call: no options, no picker", !w.p3.money.options && !w.preview.money.options);
  const keep = w.p3.money.rows.filter((r) => r.amount).map((r) => ({ label: r.label, amount: r.amount!, cadence: r.cadence, from_month: r.fromMonth ?? 0, to_month: r.toMonth ?? 0, optional: false, default_on: false, credit: !!r.credit, said_at: "", option: r.cadence === "monthly" ? "Operating CRO" : "" }));
  editAnswer = { role: w.p3.role, start: w.p3.start ?? "", days_a_week: w.p3.daysAWeek ?? "", term_months: 6, notice_days: 30, sections: w.p3.outline.filter((o) => !["proof", "investment", "accept", "terms"].includes(o.kind) && o.title !== "Timeline").map((o) => ({ kind: o.kind, title: o.title, line: o.line })), options: [{ name: "Operating CRO", about: "In the chair, 2.5 days a week" }, { name: "Advisory", about: "A weekly session and review" }], money_rows: [...keep, { label: "Advisory retainer", amount: 7777, cadence: "monthly", from_month: 0, to_month: 0, optional: false, default_on: false, credit: false, said_at: "", option: "Advisory" }], changes: ["Option added: Advisory"] };
  w = await P3.edit3(JOR, id, { instruction: "Add a lighter option" }, O);
  const adv = w.p3.money.options?.find((o) => o.name === "Advisory");
  check("asked in the chat box: two options, most complete first", w.p3.money.options?.map((o) => o.name).join() === "Operating CRO,Advisory" && w.p3.log.some((e) => e.text === "Option added: Advisory"), w.p3.money.options);
  check("  the new option's price was never said, so the model's figure ($7,777) is not written in: to confirm", w.p3.money.rows.some((r) => r.option === adv?.id && r.amount === null && r.source === "to confirm") && !w.p3.money.rows.some((r) => r.amount === 7777), w.p3.money.rows);
  check("  and that blocks sharing, naming the option", w.ready.some((r) => /Advisory/.test(r.label)) && !w.canShare, w.ready);
  w = await P3.patch3(JOR, id, { money: { ...w.p3.money, rows: w.p3.money.rows.map((r) => (r.option === adv!.id ? { ...r, amount: 9000 } : r)) } }, O);
  const full = w.p3.money.options![0].id;
  check("the member types the price: each option totals its own rows plus the shared ones", M.totals(w.p3.money, { optionId: full, on: [] }).termTotal === 102000 && M.totals(w.p3.money, { optionId: adv!.id, on: [] }).termTotal === 9000 * 6 + 4500 && M.totals(w.p3.money, { optionId: adv!.id, on: [] }).dueAtSigning === 9500);
  w = await P3.build3(JOR, id, { text: CALL }, O);
  const hid = w.p3.blocks.find((b) => b.kind === "heard")!.id;
  w = await P3.patch3(JOR, id, { block: { id: hid, body: "Bookings have stayed flat." }, signer: { name: "Dana Whitfield", email: "dana@northwind-analytics.example" } }, O);
  w = await P3.publish3(JOR, id, {}, O);
  const tok = tokenOf(w.link!);
  const sv = await S.signerView(tok, client, O);
  check("the client's page gets both options for its picker, with no sources", sv.doc.p3!.money.options?.length === 2 && sv.doc.pricing?.options.length === 2 && sv.doc.pricing!.options[0].recommended === true && /Client3|c3-options/.test(src("app/sign/Client3.tsx")) && !JSON.stringify(sv.doc.p3).includes("to confirm"));
  await verify(tok);
  await S.signProposal(tok, { name: "Dana Whitfield", consent: true, hash: sv.hash, choice: { optionId: adv!.id, addOnIds: [] } }, client, O);
  const p = await stored(id);
  check("the client picks the lighter option and accepts: the record, the contract and the pipeline carry that option's schedule", p.p3!.accepted!.pick.optionId === adv!.id && p.p3!.accepted!.lines.includes("Total scheduled fees for the term: $58,500, subject to the agreed termination provisions") && p.sends[0].signed!.choice!.option === "Advisory" && p.sends[0].signed!.choice!.monthly === 9000 && /acts as Advisory/.test(p.p3!.contract!.clauses[0].text), p.p3!.accepted);
  const r = RU.editByRules({ outline: [], money: { rows: [{ id: "a", label: "Retainer", amount: 8000, cadence: "monthly", source: "call" }], termMonths: 6, noticeDays: null }, start: null }, "add a lighter option");
  check("AI off: \"add a lighter option\" by rules makes a second option with its fee to confirm (never a made-up price)", r?.money.options?.length === 2 && r.money.rows.some((x) => x.option === r.money.options![1].id && x.amount === null) && r.money.rows.find((x) => x.amount === 8000)!.option === r.money.options![0].id && r.changes[0] === "Option added: Lighter option, fee to confirm", r?.money);
}

/* ---------- 13. the client's brand ---------- */
console.log("13. The client's brand");
{
  const html = `<html><head><meta name="theme-color" content="#1f2a44"><link rel="manifest" href="/site.webmanifest"><style>:root{--brand-primary:#b5533a;--text:#222;--color-accent: rgb(47, 138, 122);}</style></head><body></body></html>`;
  const found = BR.brandColors(html, [":root{--primary:#ffffff}"], { theme_color: "#1f2a44", background_color: "#ffffff" }, [181, 83, 58]);
  check("colours are read from theme-color, the manifest, CSS variables and the logo", found.colors[0].hex === "#1f2a44" && found.colors.some((c) => c.hex === "#b5533a" && c.from === "CSS variables") && found.colors.some((c) => c.hex === "#2f8a7a") && found.colors.some((c) => c.hex === "#ffffff"), found.colors);
  const b = BR.pickBrand(found)!;
  check("the cover is the client's navy, the accent their second colour", BR.contrast(b.cover, "#1f2a44") < 1.6 && b.accent !== b.cover, b);
  check("every pair used together passes contrast (4.5 to 1 for words, 3 to 1 for the accent on paper)", BR.brandReads(b) && BR.contrast(b.cover, b.onCover) >= 4.5 && BR.contrast(b.accent, b.onAccent) >= 4.5, b);
  const pale = BR.pickBrand(BR.brandColors(`<meta name="theme-color" content="#ffe45c">`))!;
  check("a pale brand colour (yellow) is taken dark enough for the cover's words to read", BR.brandReads(pale) && BR.luminance(BR.parseColor(pale.cover)!) < 0.2, pale);
  check("only greys, white or black: no brand, so Merlin's neutral", BR.pickBrand(BR.brandColors(`<meta name="theme-color" content="#ffffff"><style>:root{--primary:#111111}</style>`)) === null && BR.brandReads(BR.NEUTRAL));
  check("colour formats: #rgb, rgb(), hsl(); a variable or gradient is ignored", BR.toHex(BR.parseColor("#0af")!) === "#00aaff" && BR.toHex(BR.parseColor("rgb(31 42 68)")!) === "#1f2a44" && BR.toHex(BR.parseColor("hsl(0, 100%, 50%)")!) === "#ff0000" && BR.parseColor("var(--x)") === null && BR.parseColor("linear-gradient(red, blue)") === null);
  check("the site as typed becomes its domain; nonsense is refused", BR.domainOf("https://www.Northwind-Analytics.example/about") === "northwind-analytics.example" && BR.domainOf("not a site") === null);
  const off = await BR.readBrand("northwind-analytics.example");
  check("with the lookup off (as here), the page is Merlin's neutral and nothing is fetched", off.source === "neutral" && off.logo === null && v.preview.brand.source === "neutral");
  const code = src("lib/proposals/p3/brand.ts");
  check("reading goes through the existing safe fetch, the client's own site only", /about\/fetch/.test(code) && /sameSite: true/.test(code) && /registrable\(new URL\(u\)\.hostname\) === F\.registrable\(domain\)/.test(code) && !/fetch\(["'`]https?:/.test(code));
  check("the client's brand leads the page, and the member is the author", /c\.brand\.cover/.test(src("app/sign/Client3.tsx")) && /c\.author\.name/.test(src("app/sign/Client3.tsx")));
}

/* ---------- 14. AI off or failing ---------- */
console.log("14. AI off or failing: a labelled manual outline");
{
  process.env.RN_AI_DRAFTS = "0";
  const calls = aiCalls;
  let w = await P3.start3(JOR, { text: CALL, kind: "call", companyName: "Lakeshore Dental" }, O);
  check("AI off: a manual outline, labelled, with no AI call", aiCalls === calls && w.p3.by === "manual" && /off for drafting today/.test(w.p3.manualWhy ?? "") && w.ai === "off");
  check("  the fees heard on the call are asked about (read by rules), never a rate band", w.p3.src.ask?.rows.length === 4 && M.totals({ ...w.p3.money, rows: w.p3.src.ask.rows }).termTotal === 102000 && !w.p3.money.rows.some((r) => r.amount));
  check("  for a dental group, the dental case is the one that fits by the company's facts", w.p3.proof.some((c) => c.id === "ev_dental00003"), w.p3.proof.map((c) => `${c.id}: ${c.why}`));
  w = await P3.build3(JOR, w.proposal.id, { text: CALL }, O);
  check("  Build lays the sections out empty, yours to write", w.p3.stage === "page" && w.p3.blocks.filter((b) => ["heard", "outcomes", "plan", "how"].includes(b.kind)).every((b) => b.body === ""));
  check("  it can never be shared with blanks: each empty section is a blocking chip", !w.canShare && w.ready.filter((r) => /: write it$/.test(r.label)).length >= 4 && /^409 It can't be shared yet/.test((await refused(P3.publish3(JOR, w.proposal.id, {}, O))) ?? ""), w.ready);
  process.env.RN_AI_DRAFTS = "1";
  aiFail = 5;
  const f = await P3.start3(JOR, { text: CALL.replace(/Northwind/g, "Ashgrove"), kind: "call", companyName: "Ashgrove Outdoor" }, O);
  aiFail = 0;
  check("the AI failing gives the same manual outline, saying why, and charges nothing", f.p3.by === "manual" && /didn't answer/.test(f.p3.manualWhy ?? "") && f.p3.src.ask?.rows.length === 4);
  check("  a company Merlin has no facts on: cases are picked only by the problem named on the call, and say so", f.p3.proof.length >= 1 && f.p3.proof.every((c) => /^Same problem named on the call: /.test(c.why)) && !f.p3.proof.some((c) => c.id === "ev_dental00003"), f.p3.proof.map((c) => c.why));
  const s2 = await P3.start3(SAM, { text: "- For Ashgrove Outdoor\n- Close is slow, 25 days\n- $8,000 a month for six months\n- Optional add-on: board pack at $4,000 a month\n- Start in March", kind: "bullets", companyName: "Ashgrove Outdoor", manual: true }, O);
  check("five bullets, by hand, for a member with no cases: $48,000, $8,000 due at signing, no proof block", s2.p3.by === "manual" && M.totals(s2.p3.money).termTotal === 48000 && M.totals(s2.p3.money).dueAtSigning === 8000 && s2.p3.proof.length === 0 && !s2.preview.blocks.some((b) => b.kind === "proof") && s2.preview.proof.length === 0, s2.p3.money);
  const s3 = await P3.build3(SAM, s2.proposal.id, {}, O);
  check("  an empty bank: no Proof block is faked on the page, and a soft chip (never blocking) offers to add one", !s3.p3.outline.some((o) => o.kind === "proof") && !s3.preview.blocks.some((b) => b.kind === "proof") && s3.ready.some((r) => r.soft && r.label === "No case study yet. Add one") && !CK.blocking(s3.ready).some((r) => r.at === "proof"), s3.ready);
  check("a member who never said yes to Merlin's AI is asked first (428), and nothing is sent to it", /^428/.test((await refused(P3.start3(SAM, { text: CALL, companyName: "Northwind Analytics" }, O))) ?? ""));
  check("too little to work from is said plainly", /Paste the call or your notes first/.test((await refused(P3.start3(JOR, { text: "hi", companyName: "X" }, O))) ?? "") && /Which company is this for/.test((await refused(P3.start3(JOR, { text: CALL.replace(/Northwind Analytics|northwind-analytics\.example/g, "it"), manual: true }, O))) ?? ""));
  const words = [[src("app/post/proposals3/Proposals3.tsx"), ...readdirSync(path.join(root, "app/post/proposals3"), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !/^(quote|accept)[\\/]/.test(f) && f !== "Proposals3.tsx").sort().map((f) => src(`app/post/proposals3/${f}`))].join("\n"), src("app/sign/Client3.tsx"), src("app/post/proposals3/quote/QuoteBlock.tsx"), src("app/post/proposals3/accept/AcceptBlock.tsx"), src("lib/proposals/p3/server.ts").replace(/\/\*[\s\S]*?\*\//g, ""), src("lib/proposals/p3/check.ts").replace(/\/\*[\s\S]*?\*\//g, "")];
  check("what a member or client reads says Merlin, never Claude; no em dashes", words.every((t) => !/["'`>][^"'`<\n]*\bClaude\b/.test(t) && !/["'`>][^"'`<\n]*—/.test(t)));
  check("the product words are there: Drafted by Merlin, Ask Merlin, What Merlin used", /Drafted by Merlin/.test(words[0]) && /Ask Merlin/.test(words[0]) && /What Merlin used/.test(words[0]));
}

/* ---------- 15. the editor's own server side ---------- */
console.log("15. Block looks, the library, templates, the list, duplicate, archive, delete");
{
  let w = await P3.start3(JOR, { text: CALL, kind: "call", companyName: "Quillfeather Labs" }, O);
  w = await P3.build3(JOR, w.proposal.id, { text: CALL }, O);
  const id = w.proposal.id;
  const plan = w.p3.blocks.find((b) => !["cover", "investment", "accept", "proof"].includes(b.kind))!;
  check("the page's value comes from the server's money maths: $102,000 over 6 months", w.value.amount === 102000 && w.value.words === "over 6 months" && w.value.amount === M.totals(w.p3.money).termTotal, w.value);
  w = await P3.patch3(JOR, id, { block: { id: plan.id, style: { bg: "accent", width: "wide", space: "l", junk: 1 }, layout: "features" } }, O);
  let b = w.p3.blocks.find((q) => q.id === plan.id)!;
  check("a block's look is saved from the fixed choices only", JSON.stringify(b.style) === JSON.stringify({ bg: "accent", width: "wide", space: "l" }) && b.layout === "features", b);
  w = await P3.patch3(JOR, id, { block: { id: plan.id, style: { bg: "purple", width: "huge" }, layout: "nope" } }, O);
  b = w.p3.blocks.find((q) => q.id === plan.id)!;
  check("  an unknown look or layout is dropped, not stored", b.style === undefined && b.layout === undefined);
  check("  an uploaded picture must be a real image type, and small", /PNG, JPEG or WebP/.test((await refused(P3.patch3(JOR, id, { block: { id: plan.id, style: { bg: "image", image: "data:text/html;base64,PHNjcmlwdD4=" } } }, O))) ?? "") && /too big/.test((await refused(P3.patch3(JOR, id, { block: { id: plan.id, style: { bg: "image", image: `data:image/png;base64,${"A".repeat(600_100)}` } } }, O))) ?? ""));
  w = await P3.patch3(JOR, id, { block: { id: plan.id, style: { bg: "image", image: "data:image/png;base64,iVBORw0KGgo=" } } }, O);
  check("  a small PNG is kept as the block's background", w.p3.blocks.find((q) => q.id === plan.id)!.style?.bg === "image");
  const inv = w.p3.blocks.find((q) => q.kind === "investment")!;
  check("the fees block can't be saved to the library (it is built by code)", /nothing to save/.test((await refused(P3.saveBlock3(JOR, id, { block: inv.id }))) ?? ""));
  w = await P3.patch3(JOR, id, { block: { id: plan.id, heading: "How the first ninety days run", body: "- **Weeks 1 to 4**: listen and map\n- Weeks 5 to 12: rebuild the forecast", style: { bg: "dark" }, layout: "timeline" } }, O);
  let lib = await P3.saveBlock3(JOR, id, { block: plan.id, name: "My ninety days" });
  check("a block is saved to the member's library with its words, layout and look", lib.blocks.length === 1 && lib.blocks[0].name === "My ninety days" && lib.blocks[0].layout === "timeline" && lib.blocks[0].style?.bg === "dark" && /rebuild the forecast/.test(lib.blocks[0].body));
  check("  another member's library is their own", (await P3.library3(SAM)).blocks.length === 0);
  const n0 = w.p3.blocks.length;
  w = await P3.insertSaved3(JOR, id, { saved: lib.blocks[0].id, after: plan.id }, O);
  const put = w.p3.blocks[w.p3.blocks.findIndex((q) => q.id === plan.id) + 1];
  check("  a saved block goes into the page right after the block named, as a new block", w.p3.blocks.length === n0 + 1 && put.heading === "How the first ninety days run" && put.layout === "timeline" && put.style?.bg === "dark" && put.id !== plan.id);
  check("  a saved block that is gone is refused plainly", /isn't in your library/.test((await refused(P3.insertSaved3(JOR, id, { saved: "lb_nope" }, O))) ?? ""));
  check("a template can't carry the client's name", /Leave the client's name out/.test((await refused(P3.saveTemplate3(JOR, id, { name: "Quillfeather Labs layout" }))) ?? "") && /Give the template a name/.test((await refused(P3.saveTemplate3(JOR, id, { name: " " }))) ?? ""));
  lib = await P3.saveTemplate3(JOR, id, { name: "CRO retainer" });
  const tpl = lib.templates[0];
  check("a template keeps structure only: kinds, labels, layouts and looks", tpl.blocks.length === w.p3.blocks.length && tpl.blocks.every((t) => Object.keys(t).every((k) => ["kind", "title", "layout", "style"].includes(k))));
  // Its own id and time are left out of the search: made anew each run, they say "102" once in some hundred runs.
  const kept = JSON.stringify({ ...tpl, id: "", at: "" });
  check("  no client name, words, figure or picture is in it", !/Quillfeather|Dana|ninety|18,?500|102|base64/i.test(kept), kept);
  const calls0 = aiCalls;
  let t = await P3.blank3(JOR, { companyName: "Ashgrove Outdoor", template: tpl.id }, O);
  check("a page from a template: the same shape, empty, manual, no AI call, nothing invented", aiCalls === calls0 && t.p3.stage === "page" && t.p3.by === "manual" && t.p3.blocks.filter((q) => !["investment", "accept"].includes(q.kind)).every((q) => q.body === "" && q.heading === "") && t.p3.money.rows.length === 0 && t.value.amount === null && t.proposal.company.name === "Ashgrove Outdoor", t.p3.blocks.map((q) => q.kind));
  check("  one fees block and one Accept, and it can't be shared with blanks", t.p3.blocks.filter((q) => q.kind === "investment").length === 1 && t.p3.blocks.filter((q) => q.kind === "accept").length === 1 && !t.canShare);
  const bl = await P3.blank3(JOR, { companyName: "Ashgrove Outdoor" }, O);
  check("a blank page: cover, a summary to write, the fees and Accept", bl.p3.blocks.map((q) => q.kind).join() === "cover,summary,investment,accept" && /Which company/.test((await refused(P3.blank3(JOR, {}, O))) ?? ""));
  w = await P3.patch3(JOR, id, { linkDays: 60 }, O);
  check("the link's life is the member's choice from the fixed list", w.linkDays === 60 && /14, 30, 60 or 90 days/.test((await refused(P3.patch3(JOR, id, { linkDays: 7 }, O))) ?? ""));
  const d = await P3.duplicate3(JOR, id, O);
  check("duplicate: the page and fees carry over as a draft with its own id", d.proposal.id !== id && d.state === "draft" && d.p3.blocks.length === w.p3.blocks.length && d.value.amount === 102000 && d.p3.audit.length === 1 && d.link === null);
  let rows = (await P3.list3(JOR)).rows;
  const row = rows.find((r) => r.id === id)!;
  check("the list: each page with its client, state, value by code, views and last viewed", !!row && row.client === "Quillfeather Labs" && row.say === "Draft" && row.value.amount === 102000 && row.views === 0 && row.lastViewed === null && rows.every((r) => typeof r.updatedAt === "string"), row);
  check("  only the member's own pages are listed", !(await P3.list3(SAM)).rows.some((r) => r.id === id));
  const before = (await stored(id)).updatedAt;
  let a = await P3.archive3(JOR, id, true, O);
  check("archive sets it aside without touching anything else, and it comes back", a.archived && (await stored(id)).updatedAt === before && (await P3.list3(JOR)).rows.find((r) => r.id === id)!.archived && !(await P3.archive3(JOR, id, false, O)).archived);
  check("delete: a draft goes for good", (await P3.delete3(JOR, d.proposal.id)).deleted && !(await P3.list3(JOR)).rows.some((r) => r.id === d.proposal.id));
  const acc = (await P3.list3(JOR)).rows.find((r) => ["accepted", "awaiting_countersignature", "executed", "deposit_paid", "started"].includes(r.state));
  check("  an accepted proposal is never deleted: it is the record", !!acc && !acc.canDelete && /^409 An accepted proposal is kept/.test((await refused(P3.delete3(JOR, acc.id))) ?? ""), acc?.state);
  check("  another member can't archive, duplicate or delete it", !!(await refused(P3.archive3(SAM, id, true, O))) && !!(await refused(P3.duplicate3(SAM, id, O))) && !!(await refused(P3.delete3(SAM, id))));
  lib = await P3.dropSaved3(JOR, { saved: tpl.id });
  check("a saved template or block is removed from the library", lib.templates.length === 0 && lib.blocks.length === 1);
  check("the sealed copy's plain sections drop the editor's marks", P3.plainOf("- **Weeks 1 to 4**: *listen* and [map](https://example.com/x)\n## Then") === "- Weeks 1 to 4: listen and map (https://example.com/x)\nThen");
  const post = (body: unknown, tok = JOR) => ROUTE3.POST(new NextRequest("https://post.example.com/api/proposals3", { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${tok}` }, body: JSON.stringify(body) }));
  if (!PROPS_ON) {
    const soonR = await post({ op: "list" });
    check("Proposals coming soon: the route refuses list with 403, Proposals is coming soon", soonR.status === 403 && (await soonR.json()).error === SOON.soonRefusal("proposals"));
  }
  // The route as it works once Proposals is on.
  const propsWas = process.env.RN_PROPOSALS;
  process.env.RN_PROPOSALS = "on";
  const lr = await post({ op: "list" });
  check("the route answers list for the signed-in member", lr.status === 200 && Array.isArray((await lr.json()).rows));
  process.env.RN_PROPOSALS3 = "";
  check("with the switch off, the new operations refuse like the rest", (await post({ op: "list" })).status === 404 && /^404/.test((await refused(P3.list3(JOR))) ?? "") && /^404/.test((await refused(P3.blank3(JOR, { companyName: "X" }, O))) ?? "") && /^404/.test((await refused(P3.library3(JOR))) ?? ""));
  process.env.RN_PROPOSALS3 = "1";
  if (propsWas === undefined) delete process.env.RN_PROPOSALS;
  else process.env.RN_PROPOSALS = propsWas;
}

// Phase 2: the signer's panel saves what was typed when focus leaves it, and warns before the page is left with it unsaved.
{
  const F = src("app/post/proposals3/editor/Fees.tsx");
  check("the signer's panel saves on blur (focus leaving its fields), once per change", /onBlur=\{\(e\) => \{[\s\S]{0,200}if \(!e\.currentTarget\.contains\(e\.relatedTarget as Node \| null\)\) save\(\);/.test(F) && /if \(!dirty\) return;\s*saved\.current = now;/.test(F));
  check("closed another way it still saves, and leaving the page unsaved warns", /useEffect\(\(\) => \(\) => saveRef\.current\(\), \[\]\)/.test(F) && /beforeunload/.test(F) && /SIGNER_UNSAVED = "Save the signer before you go\."/.test(F));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
