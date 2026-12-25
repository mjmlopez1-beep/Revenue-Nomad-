/**
 * Deal desk (RN_PROPOSALS3 with RN_WORKFLOWS and RN_WORKFLOWS_V2): tracking on the new Proposals'
 * client page, insights for the member, and the workflow pathways on what a client does.
 *
 *   npx tsx scripts/test-dealdesk.mts
 *
 * In process on a made-up seed (Jordan Reyes, a fractional CRO on the trial, which counts as Close;
 * Sam Okafor, the same with an empty Evidence Bank; Northwind Analytics and its signer Dana
 * Whitfield; Lakeshore Dental), made-up Evidence Bank cases, made-up beacons and a made-up call.
 * Email and every other request go to a fake (fetch replaced). Nothing leaves the machine.
 *
 *  1. Beacons on the new page: counted only for the client's link and browsers, by the page's own
 *     block ids and names; the member's own visits refused; ids the page doesn't have dropped.
 *  2. Readers: the signer, and someone new (another browser), never named.
 *  3. The member's Activity panel and the list row's line: facts in words, no scores or percentages.
 *  4. The client's raw responses carry no activity; previews and Present never send any.
 *  5. Workflow triggers: each fires once per proposal, at its own threshold (pricing twice, opened
 *     three times, someone new, an add-on unticked, not opened in 3 days, the accept form left 24 hours).
 *  6. Nudges are drafts, never sent: in Messages, pointed at the event; someone new gets no email.
 *  7. Nothing after acceptance; no automatic reminder email to a client of the new Proposals.
 *  8. The success stories email after a sales call: only ready cases, unnamed stays unnamed, an
 *     empty bank writes nothing (a bell line), a deal already accepted stops it.
 *  9. The five Deal desk templates save and check, and the builders offer the triggers.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";
// Ultra and the proposal builder (RN_ULTRA, RN_PROPOSALS) are off by default in code. This suite tests them as built, so it
// turns them on when they are unset, as scripts/test-all.sh does; the production defaults are checked in scripts/test-wffix.mts.
process.env.RN_ULTRA ??= "on";
process.env.RN_PROPOSALS ??= "on";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-dealdesk-"));
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const root = path.join(import.meta.dirname, "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");

const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.dd@example.com`, title, token: `tok-${id.slice(4)}-dealdesk` });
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
    unlocks: { "c_nw.identity": ["mem_jor", "mem_sam"], "c_lk.identity": ["mem_jor", "mem_sam"] },
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_jor: { function: "Sales", title: "Fractional CRO", onboarded: true }, mem_sam: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_jor: bill, mem_sam: bill }, events: [], payments: [], ended: [] },
    evidence: {
      mem_jor: [
        ecase("ev_forecast001", { title: "Forecast the board could trust", clientNamed: false, clientName: "Brightwater Systems", clientLabel: "A software company, $20M to $50M", outcomes: [{ k: "Forecast miss", before: "31%", after: "8%" }], text: "Brightwater Systems missed its forecast every quarter. I rebuilt the pipeline review and the forecast call." }),
        ecase("ev_ramp0000002", { title: "New reps ramped in half the time", clientNamed: true, clientName: "Harbor Ledger", clientLabel: "A software company", outcomes: [{ k: "Ramp time", before: "9 months", after: "4 months" }], text: "Harbor Ledger hired account executives faster than it could ramp them. I wrote the onboarding plan." }),
        ecase("ev_dental00003", { title: "Clinic referrals rebuilt", industry: "Healthcare", size: "51–200", revenue: "$5M–$10M", motion: "Channel", soldTo: "Patients", clientLabel: "A dental group", text: "Referral intake was on paper. I moved it to one queue with a daily huddle." }),
        ecase("ev_draft000004", { status: "draft", title: "A draft never shared", text: "Not ready yet." }),
      ],
    },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-dealdesk",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_BRAND_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_dd",
  STRIPE_WEBHOOK_SECRET: "whsec_test_dd",
  STRIPE_PRICE_MONTH: "price_month_dd",
  STRIPE_PRICE_YEAR: "price_year_dd",
  RESEND_API_KEY: "test-key-dd",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
  RN_PROPOSALS3: "1",
  RN_WORKFLOWS: "1",
  RN_WORKFLOWS_V2: "1",
  RN_CALL_TRIGGERS: "1",
  RN_CONTRACTS2: "1",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_GRANOLA", "RN_EMAIL_REPLY_TO", "RN_SEAL_KEY", "RN_PROPOSALS2", "RN_ADMIN_EMAILS", "RN_SEND", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_AI_TEST_BASE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete process.env[k];

const mails: { to: string; subject: string; text: string }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://127.0.0.1:9/")) {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: [].concat(b.to ?? []).join(","), subject: String(b.subject ?? ""), text: String(b.text ?? "") });
    return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  }
  return new Response("{}", { status: 404 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const refused = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return `${(e as { status?: number }).status ?? ""} ${e instanceof Error ? e.message : String(e)}`.trim();
  }
};

const T = await import("../lib/table.ts");
const S = await import("../lib/proposals/store.ts");
const P3 = await import("../lib/proposals/p3/server.ts");
const C = await import("../lib/close/server.ts");
const D = await import("../lib/close/desk.ts");
const WD = await import("../lib/workflows/desk.ts");
const G = await import("../lib/workflows/graph.ts");
const V2 = await import("../lib/workflows/v2.ts");
const GR = await import("../lib/workflows/graphRun.ts");
const W = await import("../lib/workflows/index.ts");
const WT = await import("../lib/workflows/types.ts");
const { TIER_NAME } = await import("../lib/billing/rules.ts");
const N = await import("../lib/notify/index.ts");
const { NextRequest } = await import("next/server");
const ROUTE3 = await import("../app/api/proposals3/route.ts");
const SIGN = await import("../app/api/sign/route.ts");
const ACT = await import("../app/api/sign/activity/route.ts");
const JOR = members[0].token;
const SAM = members[1].token;
const O = "https://post.example.com";
const client = { ip: "203.0.113.9", ua: "Mozilla/5.0 (Macintosh) test-browser" };
const tokenOf = (link: string) => link.split("/sign/")[1];
const st = () => T.loadState();
const stored = async (id: string) => (await st()).proposals!.find((p) => p.id === id)!;
const settle = async () => {
  await C.closeSettled();
  await N.settled();
};
const wfOf = async (memberId = "mem_jor") => (await st()).workflows?.[memberId];
const runsOf = async (wfId: string, memberId = "mem_jor") => ((await wfOf(memberId))?.graphRuns ?? []).filter((r) => r.wf === wfId && !r.test);

/** A page from Blank, filled and ready to share. */
async function readyPage(company: string, site: string, signer: { name: string; email: string }) {
  let v = await P3.blank3(JOR, { companyName: company, site }, O);
  const id = v.proposal.id;
  const cover = v.p3.blocks.find((b) => b.kind === "cover")!;
  const summary = v.p3.blocks.find((b) => b.kind === "summary")!;
  v = await P3.patch3(JOR, id, { block: { id: cover.id, heading: "Bookings growing again" } }, O);
  v = await P3.patch3(JOR, id, { block: { id: summary.id, heading: "What changes", body: "One pipeline review, one forecast call, and coaching in the room." } }, O);
  v = await P3.patch3(
    JOR,
    id,
    {
      signer: { ...signer, title: "CEO" },
      start: "Monday, January 11",
      money: {
        termMonths: 6,
        noticeDays: 30,
        options: [
          { id: "op_full", name: "Operating CRO" },
          { id: "op_lite", name: "Advisory" },
        ],
        rows: [
          { id: "r_full", label: "Operating retainer", amount: 18000, cadence: "monthly", option: "op_full", source: "typed" },
          { id: "r_lite", label: "Advisory retainer", amount: 9000, cadence: "monthly", option: "op_lite", source: "typed" },
          { id: "r_board", label: "Board reporting", amount: 4000, cadence: "monthly", optional: true, defaultOn: false, source: "typed" },
        ],
      },
    },
    O,
  );
  if (!v.canShare) console.log("not ready:", JSON.stringify(v.ready));
  v = await P3.publish3(JOR, id, {}, O);
  return v;
}

/* ---------- 1. beacons on the new page ---------- */
console.log("1. Beacons on the new page: the client's link and browsers only");
const v1 = await readyPage("Northwind Analytics", "northwind-analytics.example", { name: "Dana Whitfield", email: "dana@northwind-analytics.example" });
const ID = v1.proposal.id;
const LINK = v1.link!;
const TOK = tokenOf(LINK);
const blocks = v1.p3.blocks;
const inv = blocks.find((b) => b.kind === "investment")!;
const cov = blocks.find((b) => b.kind === "cover")!;
const sum = blocks.find((b) => b.kind === "summary")!;
check("the page is live with a link, and Merlin emailed nobody", v1.state === "live" && !!LINK && !mails.length, v1.state);

// Proposals is coming soon unless RN_PROPOSALS=on (lib/soon.ts, production's default): the Deal desk's workflows watch
// proposals, so each one is refused, saying so, and nothing is saved. The rest of this suite is the Deal desk as built,
// with Proposals on (CI runs it with both settings).
if (!(await import("../lib/soon.ts")).proposalsOn()) {
  const said: Record<string, string> = {};
  for (const p of WD.DESK_PRESETS) {
    said[p.k] = await V2.save(JOR, { name: p.t, mode: "advanced", cap: null, warn: null, version: p.version() }).then(
      async (r) => (await V2.remove(JOR, r.id), "saved"),
      (e: Error) => e.message,
    );
  }
  // The four that watch a proposal; the case studies email after a sales call watches calls, and saves (it stops if a proposal was accepted).
  const onProposals = WD.DESK_PRESETS.filter((p) => p.needs !== "calls");
  check("Proposals coming soon: every Deal desk workflow on a proposal is refused, saying it is coming soon", onProposals.length === 4 && onProposals.every((p) => /coming soon/.test(said[p.k])), said);
  check("  the case studies email after a sales call still saves", WD.DESK_PRESETS.filter((p) => p.needs === "calls").every((p) => said[p.k] === "saved"), said);
  process.env.RN_PROPOSALS = "on";
}
// The member's Deal desk workflows, live before anything happens (v2 graphs, as the Templates tab saves them).
const made: Record<string, string> = {};
for (const p of WD.DESK_PRESETS) {
  const r = await V2.save(JOR, { name: p.t, mode: "advanced", cap: null, warn: null, version: p.version() });
  await V2.makeLive(JOR, r.id);
  await V2.setOn(JOR, r.id, true);
  made[p.k] = r.id;
}
const line = (trigger: string, steps: [string, string, Record<string, unknown>][], n?: number) => {
  const nodes = [{ id: "t", type: `trig.${trigger}`, name: trigger, on: true, settings: { scope: { kind: "proposals" }, ...(n ? { n } : {}) }, pos: { x: 0, y: 0 } }, ...steps.map(([id, type, settings], i) => ({ id, type, name: type, on: true, settings, pos: { x: 0, y: 140 * (i + 1) } }))];
  return { nodes, edges: nodes.slice(1).map((x, i) => ({ id: `e${i}`, from: nodes[i].id, out: "main", to: x.id })) };
};
for (const [k, ver] of [
  ["reopened", line("reopened", [["tell", "notify.tell", {}]])],
  ["addonoff", line("addonoff", [["nudge", "ai.nudge", {}], ["ask", "logic.ask", { question: "Send it?", days: 7 }]])],
  ["newnudge", line("newreader", [["nudge", "ai.nudge", {}], ["send", "act.send", { days: 7 }]])],
] as const) {
  const r = await V2.save(JOR, { name: `Test ${k}`, mode: "advanced", cap: null, warn: null, version: ver });
  await V2.makeLive(JOR, r.id);
  await V2.setOn(JOR, r.id, true);
  made[k] = r.id;
}
check("the five Deal desk templates and three more save, go live and turn on", Object.keys(made).length === 8 && (await wfOf())!.graphs!.filter((g) => g.on && g.live).length === 8);

const DANA = "danaBrowserCookie0000001";
const FWD = "forwardBrowserCookie0002";
const at = (ms: number) => t0 + ms;
const beacon = (cookie: string | null, events: unknown[], nowMs: number, memberToken: string | null = null, token = TOK) => C.recordBeacon({ token, events, cookie, ua: client.ua, memberToken }, nowMs);
/** One visit: open, then each block on screen in 15-second beacons. Returns when it ended. */
async function visit(cookie: string, start: number, plan: [string, number][], extra: unknown[] = []): Promise<number> {
  await beacon(cookie, [{ t: "open" }], start);
  let now = start;
  for (const [id, secs] of plan)
    for (let left = secs; left > 0; left -= 15) {
      now += 15_000;
      await beacon(cookie, [{ t: "sec", id, ms: Math.min(15, left) * 1000 }], now);
    }
  if (extra.length) await beacon(cookie, extra, (now += 2000));
  await settle();
  return now;
}

{
  const own = await beacon("memberOwnCookie000000001", [{ t: "open" }, { t: "sec", id: inv.id, ms: 4000 }], at(MIN), JOR);
  check("the member's own visit to their live link is refused (off) and nothing is kept", own.body.off === true && !(await st()).close?.items?.[ID]);
  let e = await visit(DANA, at(2 * MIN), [[cov.id, 30], [sum.id, 45], [inv.id, 60]]);
  const it = (await st()).close!.items[ID];
  check("the client's beacons are counted under the page's own block ids", !!it && it.readers.length === 1 && it.sections[inv.id]?.ms >= 50_000 && it.sections[sum.id]?.ms >= 40_000, it?.sections);
  check("  named from the page itself (the block's headline), not from what the browser said", it.sections[sum.id].label === "What changes" && it.sections[cov.id].label === "Bookings growing again");
  check("  the investment block is the pricing, whatever its title says", it.sections[inv.id].pricing === true && !it.sections[sum.id].pricing);
  check("  the first reader on the link is the signer, known by an HMAC of the cookie (never the cookie or an IP)", it.readers[0].signer && it.readers[0].dev !== DANA && !JSON.stringify(it).includes(DANA) && !JSON.stringify(it).includes(client.ip));
  const bad = await beacon(DANA, [{ t: "sec", id: "made-up-section", ms: 3000 }, { t: "opt", id: "op_nope", ms: 3000 }, { t: "addon", id: "r_full", on: true }], (e += 3000));
  const it2 = (await st()).close!.items[ID];
  check("an id the page doesn't have (a made-up section, plan or add-on) is dropped, not counted", bad.status === 200 && !it2.sections["made-up-section"] && !it2.options.op_nope && !it2.addons.r_full && it2.dropped >= 3, it2.dropped);
  const big = await beacon(DANA, [{ t: "sec", id: sum.id, ms: 60_000 }], (e += 1000));
  check("  a beacon can't carry more time than has passed", big.status === 200 && (await st()).close!.items[ID].sections[sum.id].ms - it2.sections[sum.id].ms <= 7000);
  // Plan cards, picks, an add-on ticked then unticked, the accept form.
  e = await visit(DANA, e + 2000, [], [{ t: "opt", id: "op_full", ms: 1500 }, { t: "pick", id: "op_lite" }, { t: "addon", id: "r_board", on: true }]);
  await beacon(DANA, [{ t: "addon", id: "r_board", on: false }], (e += 5000));
  await beacon(DANA, [{ t: "form" }], (e += 5000));
  await settle();
  const it3 = (await st()).close!.items[ID];
  check("a plan card picked, an add-on ticked then unticked, and the accept form opened are kept", it3.options.op_lite?.picks === 1 && it3.options.op_lite.label === "Advisory" && it3.addons.r_board?.on === 1 && it3.addons.r_board.off === 1 && !it3.addons.r_board.now && it3.addons.r_board.label === "Board reporting" && it3.form?.n === 1, { o: it3.options, a: it3.addons, f: it3.form });
  const viaRoute = await ACT.POST(new NextRequest(`${O}/api/sign/activity`, { method: "POST", headers: { "content-type": "text/plain", "x-forwarded-for": "203.0.113.50", cookie: `rn_table=${JOR}` }, body: JSON.stringify({ token: TOK, events: [{ t: "open" }] }) }));
  check("the beacon route refuses the member's own session too", viaRoute.status === 200 && (await viaRoute.json()).off === true && (await st()).close!.items[ID].readers.length === 1);
}

check("Back on pricing twice: no run after the first pricing visit", (await runsOf(made["desk-pricing"])).length === 0);

/* ---------- 2. readers ---------- */
console.log("2. Someone new: another browser, never named");
let e2 = at(40 * MIN);
{
  e2 = await visit(FWD, e2, [[cov.id, 20], [inv.id, 30]]);
  const it = (await st()).close!.items[ID];
  check("another browser on the same link is a new reader, not the signer", it.readers.length === 2 && !it.readers[1].signer);
}

/* ---------- 5 and 6. the triggers ---------- */
console.log("5. Each trigger fires once per proposal, at its own threshold");
{
  const nr = await runsOf(made["desk-newreader"]);
  check("Opened by someone new: one run, Tell me only", nr.length === 1 && nr[0].status === "done" && nr[0].nodes.some((x) => x.type === "notify.tell" && x.status === "done"), nr.map((r) => r.status));
  const nn = await runsOf(made.newnudge);
  check("  a nudge on someone new drafts no email (a note for the member), and its Approve, then send has nothing to send", nn.length === 1 && nn[0].nodes.some((x) => x.type === "ai.nudge" && x.status === "skipped" && /never writes to someone it doesn't know/.test(x.note)) && nn[0].nodes.some((x) => x.type === "act.send" && x.status === "skipped") && !nn[0].item.Email, nn[0]?.nodes);
  const ao = await runsOf(made.addonoff);
  check("An add-on ticked then unticked: one run, the follow-up drafted, then Ask me waits", ao.length === 1 && ao[0].status === "waiting" && ao[0].wait?.kind === "ask" && /Board reporting ticked, then unticked/.test(ao[0].line), ao[0]);
  // Pricing: the first visit's pricing time counted once; the second visit makes twice.
  const pr1 = await runsOf(made["desk-pricing"]);
  check("Back on pricing twice: one run once the pricing is read in a second visit (the new reader's)", pr1.length === 1 && /Back on the pricing twice/.test(pr1[0].line), pr1.map((r) => r.line));
  e2 = await visit(DANA, at(2 * HOUR), [[inv.id, 30]]);
  check("  it told the member, drafted a note offering a call about the price, and asks before anything goes", pr1[0]?.nodes.some((x) => x.type === "notify.tell" && x.status === "done") && /talk the pricing through/.test(String(pr1[0]?.item["Draft body"])) && pr1[0]?.status === "waiting" && pr1[0]?.wait?.kind === "ask");
  const ro1 = await runsOf(made.reopened);
  check("Opened 3 times: one run on the third visit (the signer's two and the new reader's one)", ro1.length === 1 && /Opened 3 times/.test(ro1[0].line), ro1.map((r) => r.line));
  e2 = await visit(DANA, at(4 * HOUR), [[inv.id, 30], [sum.id, 15]]);
  await beacon(DANA, [{ t: "addon", id: "r_board", on: true }], (e2 += 3000));
  await beacon(DANA, [{ t: "addon", id: "r_board", on: false }], (e2 += 3000));
  e2 = await visit("thirdBrowserCookie000003", at(5 * HOUR), [[cov.id, 15]]);
  await settle();
  check("  a third pricing visit, a fourth open, a second untick and a third reader: still one run each", (await runsOf(made["desk-pricing"])).length === 1 && (await runsOf(made.reopened)).length === 1 && (await runsOf(made.addonoff)).length === 1 && (await runsOf(made["desk-newreader"])).length === 1);
  // The accept form left unfinished: the 24-hour threshold.
  const formAt = Date.parse((await st()).close!.items[ID].form!.at);
  await C.deskTick(O, formAt + 2 * HOUR);
  check("Accept form not finished: nothing 2 hours later (the threshold is 24 hours)", (await runsOf(made["desk-stalled"])).length === 0);
  await C.deskTick(O, formAt + 25 * HOUR);
  await C.deskTick(O, formAt + 30 * HOUR);
  const sr = await runsOf(made["desk-stalled"]);
  check("  one run 25 hours later: a reminder for tomorrow, and a second tick adds none", sr.length === 1 && sr[0].nodes.some((x) => x.type === "act.remind" && x.status === "done"), sr.map((r) => r.nodes));
  check("  Not opened never fired for a proposal the client opened", (await runsOf(made["desk-unopened"])).length === 0);
}

/* ---------- 6. nudges are drafts ---------- */
console.log("6. Every nudge is a draft for the member");
{
  const w = (await wfOf())!;
  const drafts = w.drafts.filter((d) => d.key?.startsWith("wf:nudge:"));
  check("the pricing and add-on nudges wait in Messages as drafts, in the member's voice, signed with their name", drafts.length === 2 && drafts.some((d) => /talk the pricing through/.test(d.body)) && drafts.some((d) => /leave something out/.test(d.body)) && drafts.every((d) => /^Hi Dana,/.test(d.body) && /Jordan$/.test(d.body.trim())), drafts.map((d) => d.body));
  check("  no nudge says how the member knows (no tracking words)", drafts.every((d) => !/saw you|noticed you|you looked|you viewed|you opened|tracking/i.test(d.body)));
  check("nothing was emailed to the client or to the new reader, and nothing is in the outbox", !mails.some((m) => /dana@|northwind/i.test(m.to)) && !((await st()) as unknown as { send?: { outbox?: Record<string, unknown[]> } }).send?.outbox?.mem_jor?.length);
  check("no copy, writing or Merlin AI wording names Claude", ![...drafts.map((d) => d.body), ...w.graphRuns!.map((r) => r.nodes.map((x) => x.note).join(" "))].some((t) => /claude|anthropic/i.test(t)));
  check("  and no em dash in any of it", ![...drafts.map((d) => d.body), ...w.graphRuns!.map((r) => r.nodes.map((x) => x.note).join(" "))].some((t) => t.includes("—")));
}

/* ---------- 3. the member's view ---------- */
console.log("3. The Activity panel and the list row");
{
  const a = await P3.activity3(JOR, ID, at(6 * HOUR));
  check("opens and readers: the signer by first name, the others as someone new", a.opened && a.opens === 5 && a.readers.length === 3 && a.readers[0].who === "Dana" && a.readers.slice(1).every((r) => r.isNew && /^Someone new/.test(r.who)), a.readers);
  check("time per section, the most read first, in words", a.sections[0].label === inv.title || a.sections[0].pricing, a.sections);
  check("  in minutes and seconds, never a percentage or a score", a.sections.every((x) => /\d+(\.5)? (minutes?|seconds)$/.test(x.time)) && !/%|score|odds|likely|chance/i.test(JSON.stringify(a)), a.sections);
  check("pricing visits, the plans looked at and picked, the add-on ticked and unticked, the form", a.pricing === "Back on the pricing 4 times" && a.plans.some((p) => p.label === "Advisory" && /picked once/.test(p.words)) && a.addons.some((x) => x.label === "Board reporting" && x.words === "Ticked, then unticked") && /^Accept form opened .*, not finished$/.test(a.form ?? ""), { p: a.pricing, plans: a.plans, addons: a.addons, f: a.form });
  check("  the strongest fact first: the accept form left unfinished", a.line === "Opened the accept form, not finished");
  check("  the disclosure the client was shown, and nothing that names a reader", a.disclosure === (await import("../lib/close/types.ts")).disclosureText("Jordan Reyes") && !/"dev":|"link":|"r\d":/.test(JSON.stringify(a)));
  const row = (await P3.list3(JOR, at(6 * HOUR))).rows.find((r) => r.id === ID)!;
  check("the list row: last opened in words and the strongest fact", !!row.desk && /^Opened (just now|\d+ hours? ago)$/.test(row.desk.last) && row.desk.line === "Opened the accept form, not finished", row.desk);
  check("another member can't read it", /^404|isn't yours|not found|That proposal/i.test((await refused(P3.activity3(SAM, ID))) ?? ""));
  const r = await ROUTE3.POST(new NextRequest(`${O}/api/proposals3`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${JOR}` }, body: JSON.stringify({ op: "activity", id: ID }) }));
  check("the route answers activity for the member", r.status === 200 && (await r.json()).opened === true);
  // The words, pure.
  const pure = D.deskViewOf(null, { signer: "Dana Whitfield", done: false, nowMs: t0 });
  check("not opened yet reads so, with no line for the list", !pure.opened && pure.last === "Not opened yet" && D.deskLineOf(null, { done: false, nowMs: t0 }) === null);
}

/* ---------- 4. the client's raw responses ---------- */
console.log("4. The client's raw responses carry no activity");
{
  const res = await SIGN.POST(new NextRequest(`${O}/api/sign`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify({ token: TOK, op: "view" }) }));
  const raw = await res.text();
  check("the signing view's raw JSON holds no readers, sections time, pricing visits, form, alerts or workflow words", res.status === 200 && !/"readers"|"sections"|"visits"|"form":|"alerts"|Back on|Someone new|Opened by|desk|pricing visits/i.test(raw) && /"p3"/.test(raw), raw.slice(0, 200));
  const view = await S.signerView(TOK, client, O);
  check("  the client page's payload is still the allow-listed Client3 (its keys only)", JSON.stringify(Object.keys(view.doc.p3!).sort()) === JSON.stringify(["accept", "author", "blocks", "brand", "company", "daysAWeek", "money", "proof", "role", "start", "v"]), Object.keys(view.doc.p3!));
  const c3 = src("app/sign/Client3.tsx");
  check("only the live link's page reads activity: BuyerPage, Page3 and the editor's Preview and Present send nothing", /function ClientPage[\s\S]*useProposalActivity\(token/.test(c3) && !/export function BuyerPage[\s\S]*?useProposalActivity[\s\S]*?\n}\n/.test(c3.slice(c3.indexOf("export function BuyerPage"), c3.indexOf("export function AcceptButton"))) && !/useProposalActivity|api\/sign\/activity/.test(src("app/post/proposals3/editor/Editor.tsx")));
  check("the page shows the plain notice near its foot, from the existing ActivityNotice", /notice=\{open \? <ActivityNotice sender=\{c\.author\.name\} \/>/.test(c3) && /data-section=\{b\.id\}/.test(c3) && /"data-option": p\.id/.test(src("app/post/proposals3/quote/QuoteBlock.tsx")));
}

/* ---------- 5b. not opened ---------- */
console.log("5b. Not opened in 3 days");
let v2id = "";
let link2 = "";
{
  const v = await readyPage("Lakeshore Dental", "lakeshoredental.example", { name: "Lena Park", email: "lena@lakeshoredental.example" });
  v2id = v.proposal.id;
  link2 = v.link!;
  const sentAt = Date.parse((await stored(v2id)).sends[0].sentAt);
  await C.deskTick(O, sentAt + 1 * DAY + MIN);
  await C.deskTick(O, sentAt + 2 * DAY + MIN);
  check("no run on day 1 or 2", (await runsOf(made["desk-unopened"])).length === 0);
  await C.deskTick(O, sentAt + 3 * DAY + MIN);
  await C.deskTick(O, sentAt + 4 * DAY + MIN);
  const u = await runsOf(made["desk-unopened"]);
  check("one run on day 3, and none again on day 4", u.length === 1 && /Not opened yet: .*shared 3 days ago/.test(u[0].line), u.map((r) => r.line));
  const d = (await wfOf())!.drafts.find((x) => x.key?.startsWith(`wf:nudge:${u[0]?.id}`));
  check("  a short re-send with the live link, in Messages, waiting on Ask me", !!d && /Sending this again/.test(d.body) && d.body.includes(v.link!) && u[0].status === "waiting" && u[0].wait?.kind === "ask", d?.body);
  check("  no automatic reminder email went to the client of the new Proposals (the old day 2 reminder)", (await C.closeTick(O, sentAt + 2 * DAY + 2 * HOUR)).reminders === 0 && !mails.some((m) => /lena@/.test(m.to)));
  check("  the Ask me tap answers nothing to the client either", mails.every((m) => !/lena@|dana@/.test(m.to)));
}

/* ---------- 7. after acceptance ---------- */
console.log("7. Nothing after acceptance");
{
  await P3.mark3(JOR, v2id, { state: "accepted" }, O);
  const before = (await wfOf())!.graphRuns!.length;
  const n = await C.deskFire("mem_jor", v2id, [{ trigger: "pricing", n: 9 }, { trigger: "reopened", n: 9 }], O, at(DAY));
  check("an accepted proposal sets nothing off", n === 0 && (await wfOf())!.graphRuns!.length === before);
  const it = (await st()).close?.items?.[v2id];
  check("  and its page takes no more beacons", (await beacon("lateCookie00000000000001", [{ t: "open" }], at(DAY), null, tokenOf(link2))).status !== 500 && !(it?.readers.length));
}

/* ---------- 8. the success stories email ---------- */
console.log("8. The success stories email after a sales call");
const callEvent = (memberId: string, companyId: string, label: string, id: string, ruled = "sales") => ({
  memberId,
  key: `call:granola:${id}`,
  trigger: "call" as const,
  at: iso(0),
  companyId,
  line: `Your call with ${label} ended`,
  href: "/?p=alerts",
  call: { recorder: "granola", id, startedAt: iso(-HOUR), endedAt: iso(0), minutes: 45, names: ["Jordan Reyes", "Rachel Lind", "Ben Ortiz"], company: { id: companyId, pub: T.tableInternals.pubId(companyId), name: label, label, domain: null, stage: "meeting" }, ruled, transcript: "made-up", reading: async () => ({}) },
  fields: { "Pipeline stage": "meeting" },
});
{
  const st0 = made["desk-stories"];
  await W.runEvents([callEvent("mem_jor", "c_nw", "Northwind Analytics", "call1") as never], O, t0);
  let r = await runsOf(st0);
  check("the call starts one run that waits 2 days", r.length === 1 && r[0].status === "waiting" && r[0].wait?.kind === "wait", r[0]);
  check("  nothing is drafted before the wait is over", !(await wfOf())!.drafts.some((d) => d.key?.startsWith("wf:stories:")));
  await GR.graphTick(t0 + 2 * DAY + MIN, O);
  r = await runsOf(st0);
  const d = (await wfOf())!.drafts.find((x) => x.key?.startsWith(`wf:stories:${r[0].id}`));
  check("two days later: a draft in Messages for the people on the call, then Ask me", !!d && /^Hi Rachel and Ben,/.test(d.body) && r[0].status === "waiting" && r[0].wait?.kind === "ask", { body: d?.body, nodes: r[0]?.nodes, st: r[0]?.status });
  check("  the closest ready cases only: the two software cases, never the draft case or the dental group's", !!d && /Forecast the board could trust/.test(d.body) && /New reps ramped in half the time/.test(d.body) && !/never shared|Not ready yet|Clinic referrals/.test(d.body), d?.body);
  check("  an unnamed case stays unnamed (its label, never its client's name, even in its own words); a named case keeps its name", !!d && !/Brightwater/.test(d.body) && /\(A software company, \$20M to \$50M\)/.test(d.body) && /\(Harbor Ledger\)/.test(d.body), d?.body);
  check("  every line from the member's own cases: nothing invented, no em dash, no AI words", !!d && !d.body.includes("\u2014") && !/claude|anthropic|\bAI\b|leverage|delve/i.test(d.body));
  check("  nothing was sent", !mails.some((m) => /northwind|rachel|ben/i.test(m.to)));
  // An empty bank: Sam.
  const sp = WD.DESK_PRESETS.find((p) => p.k === "desk-stories")!;
  const sr = await V2.save(SAM, { name: sp.t, mode: "advanced", cap: null, warn: null, version: sp.version() });
  await V2.makeLive(SAM, sr.id);
  await V2.setOn(SAM, sr.id, true);
  await W.runEvents([callEvent("mem_sam", "c_lk", "Lakeshore Dental", "call3") as never], O, t0);
  await GR.graphTick(t0 + 2 * DAY + MIN, O);
  const s3 = await runsOf(sr.id, "mem_sam");
  const bell = ((await st()) as unknown as { inbox?: Record<string, { line: string; href: string }[]> }).inbox?.mem_sam ?? [];
  check("an empty Evidence Bank writes no email: the run stops, and the bell says Add a case", s3.length === 1 && s3[0].status === "done" && s3[0].nodes.some((x) => x.type === "ai.stories" && x.status === "stopped") && !(await wfOf("mem_sam"))?.drafts.length && bell.some((b) => /^Add a case/.test(b.line) && /evidence/.test(b.href)), { s3: s3[0]?.nodes, bell });
  // Accepted: Lakeshore's proposal was accepted (7.); a Lakeshore call stops.
  const p = await stored(v2id);
  await W.runEvents([callEvent("mem_jor", "c_lk", "Lakeshore Dental", "call4") as never], O, t0 + 2 * MIN);
  await GR.graphTick(t0 + 5 * DAY, O);
  const r4 = (await runsOf(st0)).find((x) => x.event.key === "call:granola:call4")!;
  check("a deal whose proposal was already accepted: it stops, and drafts nothing", !!p.companyId && r4?.nodes.some((x) => x.type === "ai.stories" && x.status === "stopped" && /already accepted/.test(x.note)) && !(await wfOf())!.drafts.some((x) => x.key?.startsWith(`wf:stories:${r4?.id}`)), { co: p.companyId, nodes: r4?.nodes });
  await W.runEvents([callEvent("mem_jor", "c_lk", "Lakeshore Dental", "call5", "client") as never], O, t0 + 3 * MIN);
  await GR.graphTick(t0 + 6 * DAY, O);
  const r5 = (await runsOf(st0)).find((x) => x.event.key === "call:granola:call5")!;
  check("  a client's call (not a sales call) gets no success stories either", r5?.nodes.some((x) => x.type === "ai.stories" && x.status === "stopped" && /Not a sales call/.test(x.note)));
  check("  the stories step is Close only", G.info("ai.stories").plan === "close");
}

/* ---------- 9. the templates and the builders ---------- */
console.log("9. The templates and the builders");
{
  const plan = { tier: "close" as const, paid: true, proposals: true, evidence: true };
  const prices = { company: 0, companyFull: 0, ballFree: true, opensLeft: 0, person: 0, detail: 1 };
  const on = { funding: false, calls: true, send: false, desk: true };
  check("the five Deal desk templates pass the save checks, spend no credits, and none sends without a tap", WD.DESK_PRESETS.length === 5 && WD.DESK_PRESETS.every((p) => { const c = G.checkGraph({ v: 1, savedAt: iso(0), ...p.version() }, plan, prices, on); return c.ok && c.ceiling === 0; }));
  check("  with the new Proposals off, a proposal trigger says so and doesn't save", !G.checkGraph({ v: 1, savedAt: iso(0), ...WD.DESK_PRESETS[0].version() }, plan, prices, { ...on, desk: false }).ok);
  check("  on Pro, the proposal triggers are part of Close", G.checkGraph({ v: 1, savedAt: iso(0), ...WD.DESK_PRESETS[1].version() }, { ...plan, tier: "pro", proposals: false, evidence: false }, prices, on).problems.some((p) => p.toLowerCase().includes(`part of ${TIER_NAME.close.toLowerCase()}`)));
  check("each threshold is kept inside its bounds, with its default", WD.deskN("unopened", undefined) === 3 && WD.deskN("pricing", "") === 2 && WD.deskN("stalled", 9999) === 168 && WD.deskN("reopened", 1) === 2 && G.cleanSettings("trig.pricing", { n: 5, junk: 1 }).n === 5 && !("junk" in G.cleanSettings("trig.pricing", { n: 5, junk: 1 })));
  check("the v1 builder knows the new triggers (Close, proposals) and says them with their threshold", WT.WF_TRIGGERS.includes("pricing") && WT.TRIGGERS.pricing.plan === TIER_NAME.close && WT.TRIGGERS.pricing.desk === true && WT.sayFlow({ trigger: "pricing", scope: { kind: "proposals" }, steps: [{ key: "tell" }], n: 2 }) === "When a client is back on the pricing twice and hasn't accepted, tell me." && WT.cleanFlow({ trigger: "unopened", scope: { kind: "proposals" }, steps: [{ key: "remind", days: 1 }], n: 4 }).n === 4);
  const lin = G.fromLinear({ id: "wf_x", name: "x", on: true, trigger: "stalled", scope: { kind: "proposals" }, steps: [{ key: "remind", days: 1 }], cap: null, warn: null, n: 12, createdAt: iso(0), updatedAt: iso(0) });
  check("  a v1 Deal desk workflow converts to a graph and back with its threshold", G.toLinear(lin.live!)?.n === 12 && lin.live!.nodes[0].type === "trig.stalled");
  const view = await W.workflowsFor(JOR);
  check("  the v1 Workflows view offers them while the new Proposals are on for the member", !!view && "desk" in view && view.desk === true);
  const lst = await V2.list(JOR);
  check("the v2 list says the new Proposals are on for this member, and the catalog has the triggers and the stories step", lst.switches.desk === true && ["trig.unopened", "trig.reopened", "trig.pricing", "trig.newreader", "trig.addonoff", "trig.stalled", "ai.stories"].every((t) => lst.catalog.some((c) => c.type === t)));
  const copy = [...WD.DESK_PRESETS.flatMap((p) => [p.t, p.say]), ...Object.values(WD.DESK_INFO).flatMap((x) => [x.name, x.detail]), src("app/post/proposals3/editor/Activity.tsx"), src("lib/close/desk.ts")].join("\n");
  check("the copy is plain: no em dash, no Claude, no percentages or scores", !copy.includes("—") && !/claude/i.test(copy) && !/\d+ ?%|\bscore\b|\bodds\b/i.test(copy.replace(/No scores, no odds\.|no scores or odds|no scores, no odds|\(no scores, no odds\)|No scores or odds/gi, "")));
}

/* ---------- the switch off ---------- */
console.log("RN_PROPOSALS3 off: nothing here runs");
{
  process.env.RN_PROPOSALS3 = "";
  const n = await C.deskFire("mem_jor", ID, [{ trigger: "newreader", n: 1 }], O, at(DAY));
  check("Deal desk events set nothing off, and the activity op refuses", n === 0 && /^404/.test((await refused(P3.activity3(JOR, ID))) ?? ""));
  process.env.RN_PROPOSALS3 = "1";
}

await settle();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
