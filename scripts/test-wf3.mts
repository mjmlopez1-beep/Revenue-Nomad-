/**
 * Workflows, the wf3 pass (scripts/test-wf3.mts): the Simple-mode audit's regressions and what was
 * added with it. In process, on a made-up seed in a temporary data dir, with fetch replaced (a fake
 * Gmail and a fake email API). Nothing real is used.
 *
 *   npx tsx scripts/test-wf3.mts      exits 1 on any failure
 */
import { growJoined } from "./policyOn.mts";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
// Ultra and the proposal builder (RN_ULTRA, RN_PROPOSALS) are off by default in code. This suite tests them as built, so it
// turns them on when they are unset, as scripts/test-all.sh does; the production defaults are checked in scripts/test-wffix.mts.
process.env.RN_ULTRA ??= "on";
process.env.RN_PROPOSALS ??= "on";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-wf3-"));
const HOUR = 3_600_000;
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const ORIGIN = "https://post.example.com";
const seed = {
  builtAt: iso(t0 - 60 * DAY),
  members: [{ id: "mem_c", name: "Casey Close", email: "casey@close.example", title: "Fractional COO", token: "tok-c-000000001" }],
  companies: [
    { id: "c_north", fields: { name: "Northwind Clinics", website: "northwind.example", industry: "Hospitals and Health Care", employees: "51-200", hq: "Denver, CO" } },
    { id: "c_cedar", fields: { name: "Cedar and Pine", website: "cedarpine.example", industry: "Software Development", employees: "11-50", hq: "Austin, TX" } },
    { id: "c_ember", fields: { name: "Ember Analytics", website: "ember.example", industry: "Software Development", employees: "51-200", hq: "Chicago, IL" } },
    { id: "c_fjord", fields: { name: "Fjord Health", website: "fjord.example", industry: "Hospitals and Health Care", employees: "201-500", hq: "Seattle, WA" } },
  ],
  engagements: [
    { id: "e_north_ops", companyId: "c_north", fields: { source: "Published engagement", role: "Fractional COO", function: "Operations", type: "Fractional", start: "2025-01", status: "Active" } },
    // Seats each company hired and ended: the true reason a drafted note rests on (lib/outreachStory.ts needs a trigger on file).
    { id: "e_north_past", companyId: "c_north", fields: { source: "Published engagement", role: "Fractional Head of Operations", function: "Operations", type: "Fractional", start: "2025-06", end: "2026-03", status: "Ended" } },
    { id: "e_ember_past", companyId: "c_ember", fields: { source: "Published engagement", role: "Fractional COO", function: "Operations", type: "Fractional", start: "2025-06", end: "2026-03", status: "Ended" } },
  ],
  contacts: [
    { id: "p_north_ceo", companyId: "c_north", fields: { name: "Dana Whit", title: "CEO", relationship: "Decision maker", email: "dana@northwind.example" } },
    { id: "p_ember_ceo", companyId: "c_ember", fields: { name: "Rowan Vale", title: "CEO", relationship: "Decision maker", email: "rowan@ember.example" } },
    { id: "p_fjord_coo", companyId: "c_fjord", fields: { name: "Sage Lind", title: "COO", relationship: "Decision maker", email: "sage@fjord.example" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const seen = iso(t0 - 2 * DAY);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ grow: growJoined(seed.members.map((m) => m.id)),
    ledger: [],
    values: {},
    unlocks: { "c_north.identity": ["mem_c"], "c_ember.identity": ["mem_c"] },
    seen: { mem_c: seen },
    profiles: { mem_c: { function: "Operations", onboarded: true, ui3: true } },
    follows: { mem_c: ["c_north", "c_ember"] },
    connector: { clients: [], grants: [], alerts: { mem_c: [{ id: "al_casey001", name: "Every company", createdAt: seen, place: "v=all&t=companies", alert: { on: false, triggers: ["role"], every: "instant", email: false, slack: false, bell: false } }] } },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "40", RN_PUBLIC_URL: ORIGIN, RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "1", RESEND_API_KEY: "re_test_key", RN_EMAIL_FROM: "Merlin <alerts@merlin.example>" });
for (const k of ["RN_BILLING", "RN_FREE_COMPANY", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_SEND", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RN_GOOGLE", "RN_GOOGLE_API_TEST", "RN_CALL_TRIGGERS", "RN_FUNDING", "RN_UI3"]) delete process.env[k];
const sendSwitch = (on: boolean) => {
  if (on) Object.assign(process.env, { RN_SEND: "1", GOOGLE_CLIENT_ID: "client-test.apps.example", GOOGLE_CLIENT_SECRET: "secret-test" });
  else for (const k of ["RN_SEND", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete process.env[k];
};

type Call = { url: string; body: Record<string, unknown>; raw: string };
const calls: Call[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const raw = typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : "";
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    body = {};
  }
  calls.push({ url, body, raw });
  if (/oauth2\.googleapis\.com\/token/.test(url)) return new Response(JSON.stringify({ access_token: "ya29.test-access", expires_in: 3600, scope: "https://www.googleapis.com/auth/gmail.send", token_type: "Bearer" }), { status: 200, headers: { "content-type": "application/json" } });
  if (/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/send/.test(url)) return new Response(JSON.stringify({ id: `gm${calls.length}`, threadId: `th${calls.length}` }), { status: 200, headers: { "content-type": "application/json" } });
  return new Response(JSON.stringify({ id: "x", ok: true }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const gmailSends = () => calls.filter((x) => /gmail\/v1\/users\/me\/messages\/send/.test(x.url));
/** What "Gmail" was handed, decoded: the raw message's headers, then its text (itself base64 in the message). */
const sentText = (c: Call) => {
  const [head, ...rest] = Buffer.from(String(c.body.raw ?? ""), "base64url").toString("utf8").split("\r\n\r\n");
  return `${head}\n\n${Buffer.from(rest.join(""), "base64").toString("utf8")}`;
};

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 1400)}`}`);
};
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

type Item = { id: string; key: string; status: string; kind: string; to: string; subject: string | null; body: string | null; sendAt?: string | null };

async function main() {
  const t = await import("../lib/table");
  const W = await import("../lib/workflows");
  const G = await import("../lib/workflows/graph");
  const GR = await import("../lib/workflows/graphRun");
  const SM = await import("../lib/workflows/simple");
  const S = await import("../lib/send");
  const { seal } = await import("../lib/google/crypto");
  const n = await import("../lib/notify");
  const R = await import("../app/api/workflows2/route.ts");
  const { NextRequest } = await import("next/server");
  const T = t.tableInternals;
  const pub = T.pubId;
  const C = "tok-c-000000001";
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await n.settled();
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const route = async (method: "GET" | "POST", body?: unknown, q = "") => {
    const req = new NextRequest(`${ORIGIN}/api/workflows2${q}`, { method, headers: { cookie: `rn_table=${C}`, ...(method === "POST" ? { "content-type": "application/json", origin: ORIGIN } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const res = await (method === "POST" ? R.POST : R.GET)(req as never, undefined as never);
    return { status: res.status, j: (await res.json().catch(() => ({}))) as Record<string, any> };
  };
  const st = () => t.loadState();
  const items = async () => ((await st()) as unknown as { outbox?: Record<string, { items: Item[] }> }).outbox?.mem_c?.items ?? [];
  const runsOf = async (wf: string) => ((await st()).workflows?.mem_c?.graphRuns ?? []).filter((r) => r.wf === wf && !r.test).sort((a, b) => b.at.localeCompare(a.at));
  const bells = async (re: RegExp) => ((await st()).inbox?.mem_c ?? []).filter((x) => re.test(x.line));
  const ev = (trigger: string, key: string, companyId: string | null, more: Record<string, unknown> = {}) => ({ memberId: "mem_c", key, trigger, at: iso(Date.now()), companyId, line: `Made-up event ${key}`, href: companyId ? `/?c=${pub(companyId)}` : "/?p=alerts", lists: [], radar: false, follows: false, ...more }) as never;
  // Each workflow under test watches its own place (Crystal Ball, the companies I follow, a saved list), so one event sets off one workflow.
  const RADAR = { radar: true };
  const FOLLOWS = { follows: true };
  const LIST = { lists: ["al_casey001"] };
  const mkSimple = async (name: string, cfg: import("../lib/workflows/simple").SimpleCfg, cap = 60) => {
    const s1 = await route("POST", { op: "save", name, mode: "simple", cap, version: SM.compileSimple(cfg) });
    if (s1.status !== 200) throw new Error(`save ${name}: ${s1.j.error}`);
    const id = String(s1.j.id);
    for (const b of [{ op: "live", id }, { op: "on", id, on: true }]) {
      const r = await route("POST", b);
      if (r.status !== 200) throw new Error(`${b.op} ${name}: ${r.j.error}`);
    }
    return id;
  };
  const SIMPLE = SM.SIMPLE_DEFAULT;
  const P = await import("../app/post/ui3/work/workflows/plan");
  const CM = await import("../app/post/ui3/work/workflows/canvasMath");
  const pageSrc = src("app/post/ui3/work/workflows/WorkflowsPage.tsx");
  const canvasSrc = src("app/post/ui3/work/workflows/Canvas.tsx");
  const close: import("../lib/workflows/graph").PlanGates = { tier: "close", paid: true, proposals: true, evidence: true };
  const pro: import("../lib/workflows/graph").PlanGates = { tier: "pro", paid: true, proposals: false, evidence: false };
  const prices = { company: 2, companyFull: 2, ballFree: false, opensLeft: 0, person: 1 };
  const grant = () =>
    T.mutate((d) => {
      const all = ((d as unknown as { outbox: Record<string, { grant?: unknown; items: Item[]; sent: string[] }> }).outbox ??= {});
      (all.mem_c ??= { items: [], sent: [] }).grant = { token: seal("REFRESH-test-send"), email: "casey@close.example", scopes: ["https://www.googleapis.com/auth/gmail.send"], connectedAt: iso(t0), status: "ok" };
    });
  const ungrant = () =>
    T.mutate((d) => {
      const b = (d as unknown as { outbox?: Record<string, { grant?: unknown }> }).outbox?.mem_c;
      if (b) delete b.grant;
    });

  /* ---------- 1. the audit's defects ---------- */
  console.log("1. Simple mode, the audit's defects");
  const lst = await route("GET");
  check("D1: the list says which of Merlin's switches are on (funding, calls, send) and the member's Gmail state", lst.status === 200 && lst.j.switches && lst.j.switches.funding === false && lst.j.switches.calls === false && lst.j.gmail && lst.j.gmail.on === false, { sw: lst.j.switches, gmail: lst.j.gmail });
  const gFund = P.templateGate({ ...SIMPLE, trigger: "funding" }, close, lst.j.switches);
  check("D1: Follow the money with funding filings off says Not available yet and why, instead of a button that answers with an error", gFund.kind === "off" && /Funding filings aren't switched on/.test(gFund.why), gFund);
  check("D1: with the switch on it is Use template; on Free it says On Pro", P.templateGate({ ...SIMPLE, trigger: "funding" }, close, { funding: true, calls: false }).kind === "ok" && P.templateGate(SIMPLE, { paid: false, proposals: false }, { funding: false, calls: false }).kind === "pro");
  check("D1: the card and the preview draw the gate (a disabled button with its reason)", /<TemplateUse gate=\{gateOf\(t\)\}/.test(pageSrc) && /<TemplateUse gate=\{gate\}/.test(pageSrc) && /gate\.kind === "off"[\s\S]{0,160}disabled title=\{gate\.why\}/.test(pageSrc));
  check("D2: Find their email is a stage 02 step in the test and a run's timeline (it read as stage 04)", SM.STAGE_OF.s_email === 2 && SM.STAGE_OF.s_send === 3 && SM.STAGE_OF.s_pipe === 4 && /const stageOf = \(id: string\): number => STAGE_OF\[id\] \?\? 2;/.test(pageSrc));

  // D3: Find their email paid for the address, but the note to approve had nobody in To.
  sendSwitch(true);
  await grant();
  // The member's own proof for a drafted note (lib/outreachStory.ts drafts only with a trigger and proof on file): one ready case with a result.
  await T.mutate((d) => {
    ((d as unknown as { evidence: Record<string, unknown[]> }).evidence ??= {}).mem_c = [{ id: "k_wf3", status: "ready", clientLabel: "A software company, 51 to 200 people", clientNamed: false, title: "A result on file", role: "", start: "", end: "", hours: "", motion: "", soldTo: "", problems: [], workType: [], workedWith: [], text: "", textBy: "member", showOnCard: false, usedIn: [], revenue: "", industry: "Data & Analytics", size: "51\u2013200", fn: "Operations", answers: { numbers: "", problem: "Orders shipped late every month because planning lived in three separate spreadsheets.", did: "I moved planning into one weekly operating review and gave each team lead a clear owner role." }, outcomes: [{ k: "on-time delivery", before: "70%", after: "95%" }], createdAt: iso(t0), updatedAt: iso(t0) }];
  });
  const wfEmail = await mkSimple("Email on", { ...SIMPLE, email: true, follow: { pipe: true, reply: true, replyDays: 4, followup: true } });
  await W.runEvents([ev("seat", "seat:e1", "c_ember", RADAR)]);
  await settle();
  const e1 = (await runsOf(wfEmail))[0];
  const e1note = (await items()).find((i) => i.id === e1?.wait?.outbox);
  check("D3: with Find their email on, the note waits addressed to who decides (the email the step opened)", e1?.status === "waiting" && e1.wait?.kind === "send" && e1note?.to === "rowan@ember.example" && e1note.status === "draft", { st: e1?.status, note: e1note, nodes: e1?.nodes.map((q) => [q.node, q.status, q.note]) });
  const wfNoEmail = await mkSimple("Email off", { ...SIMPLE, email: false, scope: { kind: "follows" } });
  await W.runEvents([ev("seat", "seat:e2", "c_north", FOLLOWS)]);
  await settle();
  const e2 = (await runsOf(wfNoEmail))[0];
  const e2note = (await items()).find((i) => i.id === e2?.wait?.outbox);
  check("D3: an email the member hasn't opened is never put in To: the note waits with no address", e2?.status === "waiting" && e2note?.to === "" && e2note.status === "draft", e2note);

  // D4: Undo after Approve and send left the run on the Sent path (pipeline, reply watch, a follow-up to a note that never went).
  const y1 = await route("POST", { op: "answer", run: e1.id, yes: true });
  await settle();
  const e1b = (await runsOf(wfEmail))[0];
  const q1 = (await items()).find((i) => i.id === e1note!.id)!;
  check("the tap approves: the note is queued for 30 seconds and the answer carries what Undo needs", y1.status === 200 && q1.status === "queued" && y1.j.outbox === q1.id && typeof y1.j.sendAt === "string" && Date.parse(y1.j.sendAt) > Date.now(), { y1: y1.j, q1 });
  check("…and the run carried on past the approval (the reply watch waits)", e1b.status === "waiting" && e1b.wait?.kind === "reply", { st: e1b.status, wait: e1b.wait });
  const sends0 = gmailSends().length;
  const undo = await S.cancel(C, q1.id);
  await settle();
  const e1c = (await runsOf(wfEmail))[0];
  check("D4: Undo says nothing was sent", undo.message === "Merlin didn't send it.", undo.message);
  check("D4: after Undo the run stops at the approval, with why: no reply watch, no follow-up", e1c.status === "stopped" && !e1c.wait && e1c.nodes.find((q) => q.node === "s_send")?.out === "skipped" && /undid it in time\. Nothing was sent/.test(e1c.nodes.find((q) => q.node === "s_send")?.note ?? "") && e1c.nodes.find((q) => q.node === "s_reply")?.status === "stopped", e1c.nodes.map((q) => [q.node, q.status, q.out, q.note]));
  await S.sendDue(Date.now() + 5 * 60_000);
  await GR.graphTick(Date.now() + 5 * DAY);
  await settle();
  check("D4: nothing goes to Gmail afterwards, and no follow-up is drafted later", gmailSends().length === sends0 && (await runsOf(wfEmail))[0].status === "stopped" && !(await items()).some((i) => i.key.startsWith(`wf:${e1.id}:s_fsend`)), { sends: gmailSends().length - sends0 });
  const sumUndo = P.runSummary((await runsOf(wfEmail))[0] as never, { s_send: "I approve" });
  check("D4: the run reads Stopped, and says the note was undone", sumUndo.state === "Stopped" && /undid it in time/.test(sumUndo.why) && sumUndo.ask === null, sumUndo);

  // D5: a refusal from lib/send at the tap (a bad address) reached the page as a server error.
  const bad = await route("POST", { op: "answer", run: e2.id, yes: true, to: "not an address" });
  check("D5: a bad address at the tap is refused in plain words (400), and nothing is queued", bad.status === 400 && /doesn't look right/.test(bad.j.error ?? "") && (await items()).find((i) => i.id === e2note!.id)?.status === "draft", bad);
  const none = await route("POST", { op: "answer", run: e2.id, yes: true });
  check("…and a tap with no address still sends to nobody: refused, the note stays a draft", none.status === 400 && /Add who it is to first/.test(none.j.error ?? "") && (await items()).find((i) => i.id === e2note!.id)?.status === "draft", none);

  /* ---------- 2. Approve, then send from the member's Gmail ---------- */
  console.log("\n2. Approve, then send");
  const view2 = await route("GET", undefined, `?id=${wfNoEmail}&run=${e2.id}`);
  const n2 = (view2.j.notes as { id: string; node: string; status: string; to: string; subject: string; body: string; expiresAt: string }[])?.[0];
  check("the run's page gets the note exactly as it would go: who it is to, the subject, the text, and until when", view2.status === 200 && n2?.id === e2note!.id && n2.node === "s_send" && n2.status === "draft" && n2.subject === e2note!.subject && n2.body === e2note!.body && !!n2.expiresAt, n2);
  check("…with the member's Gmail state (connected, the address it sends from) and each step's own name", view2.j.gmail?.on === true && view2.j.gmail.granted === true && view2.j.gmail.from === "casey@close.example" && view2.j.names?.s_send === "I approve", { gmail: view2.j.gmail, names: view2.j.names });
  await S.sendDue(Date.now() + 5 * 60_000);
  check("before the tap nothing goes, however long it waits", gmailSends().length === sends0);
  const locked = await route("POST", { op: "answer", run: e2.id, yes: true, to: "dana@northwind.example" });
  check("an address Merlin holds that the member hasn't opened can't be typed in either: refused, nothing queued", locked.status === 400 && /haven't opened on Merlin/.test(locked.j.error ?? "") && (await items()).find((i) => i.id === e2note!.id)?.status === "draft", locked);
  const typed = "dana.whit@client.example";
  const [t1, t2, t3] = await Promise.all([1, 2, 3].map(() => route("POST", { op: "answer", run: e2.id, yes: true, to: typed, subject: "A short hello from Casey", body: "Hi Dana,\n\nMy own words, edited at the tap.\n\nCasey" })));
  await settle();
  const after = (await items()).filter((i) => i.key === e2note!.key);
  check("one tap approves it to the address the member typed, with their edits; three taps at once still make one note", [t1, t2, t3].filter((r) => r.status === 200).length >= 1 && after.length === 1 && after[0].status === "queued" && after[0].to === typed && after[0].subject === "A short hello from Casey", { taps: [t1.status, t2.status, t3.status], after });
  await S.sendDue(Date.now() + 40_000);
  await S.sendDue(Date.now() + 40_000);
  await settle();
  const went = gmailSends().slice(sends0);
  check("it goes from the member's Gmail exactly once, to that address, with that subject and text", went.length === 1 && /To: .*dana\.whit@client\.example/i.test(sentText(went[0])) && /Subject: A short hello from Casey/.test(sentText(went[0])) && /My own words, edited at the tap\./.test(sentText(went[0])), went.map((c) => sentText(c).slice(0, 400)));
  const again = await route("POST", { op: "answer", run: e2.id, yes: true, to: typed });
  await S.sendDue(Date.now() + 80_000);
  check("a tap after it went sends nothing more", again.status === 400 && gmailSends().length === sends0 + 1, again);
  const view2b = await route("GET", undefined, `?id=${wfNoEmail}&run=${e2.id}`);
  check("the run then shows the note as sent", (view2b.j.notes as { status: string }[])?.[0]?.status === "sent", view2b.j.notes);

  // Gmail not connected for sending: the tap asks Google once; nothing is sent meanwhile; Open in Gmail stays.
  await ungrant();
  await W.runEvents([ev("seat", "seat:e3", "c_ember", RADAR)]);
  await settle();
  const e3 = (await runsOf(wfEmail))[0];
  const v3 = await route("GET", undefined, `?id=${wfEmail}&run=${e3.id}`);
  check("without Google's permission to send, the page is told so (on, not connected)", v3.j.gmail?.on === true && v3.j.gmail.granted === false && v3.j.gmail.from === null, v3.j.gmail);
  const y3 = await route("POST", { op: "answer", run: e3.id, yes: true });
  await S.sendDue(Date.now() + 5 * 60_000);
  check("…the tap answers with where Google asks for it, and nothing is sent", y3.status === 200 && /^\/api\/send\/connect\?d=/.test(y3.j.grant ?? "") && gmailSends().length === sends0 + 1, y3.j);
  // Stuck at Google's consent: approved, never sent. It must not follow through as sent.
  await GR.graphTick(Date.now() + HOUR);
  await settle();
  const e3s = (await runsOf(wfEmail)).find((r) => r.id === e3.id)!;
  check("stuck at Google's consent: the run waits at the approval, Not sent yet, however often the scheduler looks", e3s.status === "waiting" && e3s.wait?.kind === "send" && e3s.nodes.find((q) => q.node === "s_send")?.note === GR.NOT_SENT_YET, [e3s.status, e3s.wait, e3s.nodes.find((q) => q.node === "s_send")]);
  check("…nothing follows a note that never went: no pipeline update, no reply watch, no follow-up", !e3s.nodes.some((q) => ["s_pipe", "s_reply", "s_move", "s_fdraft", "s_fsend"].includes(q.node)) && !(await st()).pipeline?.mem_c?.entries.some((x: { stage: string; dates?: Record<string, string> }) => x.stage === "sent" && (x.dates?.sent ?? "") >= e3.at), e3s.nodes.map((q) => q.node));
  const sStuck = P.runSummary(e3s as never, { s_send: "I approve" });
  check("…the run reads Your move now: Not sent yet, finish connecting Gmail", sStuck.state === "Your move now" && sStuck.tone === "hot" && sStuck.ask === "send" && /^Not sent yet: finish connecting Gmail\./.test(sStuck.why), sStuck);
  const rowsStuck = await route("GET", undefined, `?id=${wfEmail}&runs=1`);
  check("…and the runs list marks it not sent, with Finish connecting Gmail", (rowsStuck.j.runs as { id: string; notSent: boolean }[]).find((r) => r.id === e3.id)?.notSent === true && /r\.notSent \? "Finish connecting Gmail" : "Review and approve"/.test(pageSrc) && /Your move now: not sent yet/.test(pageSrc) && /className="wf3-notsent"/.test(pageSrc));
  const mine3 = await route("POST", { op: "answer", run: e3.id, yes: true, myself: true });
  await settle();
  await S.sendDue(Date.now() + 5 * 60_000);
  const e3m = (await runsOf(wfEmail)).find((r) => r.id === e3.id)!;
  check("I sent it myself: Merlin sends nothing, drops its copy, and only then follows through", mine3.status === 200 && gmailSends().length === sends0 + 1 && (await items()).find((i) => i.id === y3.j.outbox)?.status === "cancelled" && e3m.nodes.find((q) => q.node === "s_send")?.out === "sent" && /sent it yourself/.test(e3m.nodes.find((q) => q.node === "s_send")?.note ?? "") && e3m.nodes.some((q) => q.node === "s_reply"), [mine3.j, e3m.nodes.map((q) => [q.node, q.status, q.out])]);
  check("the engine never takes Google's pending consent for a send", !/"replied", "grant"\]\.includes\(st\.status\)/.test(src("lib/workflows/graphRun.ts")) && /I sent it myself/.test(pageSrc));
  check("Open in Gmail is always there: Gmail's own compose window with the note filled in", P.gmailComposeUrl("dana@northwind.example", "Hello there", "Line one\nLine two") === "https://mail.google.com/mail/?view=cm&fs=1&to=dana%40northwind.example&su=Hello%20there&body=Line%20one%0ALine%20two" && !/&to=/.test(P.gmailComposeUrl("", "S", "B")));
  check("the approval on the page: From, To, Subject and Note, Approve and send, Skip, Open in Gmail, and the 30 seconds to undo", /<dt>From<\/dt>/.test(pageSrc) && /<dt>To<\/dt>/.test(pageSrc) && /"Approve and send" : stuck \? "Finish connecting Gmail" : "Connect Gmail and send"/.test(pageSrc) && /Open in Gmail <WIc n="ext" \/>/.test(pageSrc) && /You have 30 seconds to undo it\./.test(pageSrc) && /<WIc n="undo" \/> Undo/.test(pageSrc) && /Gmail isn&apos;t connected for sending yet\./.test(pageSrc));
  check("Undo goes through the outbox's own route, marked as a tap from Merlin's page", /fetch\("\/api\/send", \{ method: "POST", headers: \{[^}]*"x-rn-tap": "1"/.test(pageSrc) && /sendApi<\{ message: string \}>\(\{ op: "cancel", id: note\.id \}\)/.test(pageSrc));
  check("no auto-send: the engine still refuses any path to a send without the member's tap", G.unapprovedSend({ ...SM.compileSimple(SIMPLE), v: 1, savedAt: iso(t0) }) === null && !/auto.?send/i.test(src("lib/workflows/simple.ts")));
  // RN_SEND off (the default): the note is a draft, nothing waits to be sent, and the fallback is in the run.
  sendSwitch(false);
  await W.runEvents([ev("seat", "seat:e4", "c_north", FOLLOWS)]);
  await settle();
  const e4 = (await runsOf(wfNoEmail))[0];
  const s4 = e4.nodes.find((q) => q.node === "s_send");
  check("with sending off (the default) nothing waits to be sent: the note is a draft in Messages and the run says so", e4.status === "done" && s4?.status === "skipped" && /isn't switched on yet/.test(s4.note) && typeof s4.output?.["Draft body"] === "string", s4);
  check("…and the run's timeline offers Open in Gmail for that note", /Open in Gmail to send it yourself/.test(pageSrc) && /n\.type === "act\.send" && e\.status === "skipped"/.test(pageSrc));
  check("RN_SEND stays off unless it is exactly 1 and Google is set up", S.sendOn() === false && /process\.env\[SEND_ENV\] === "1" && googleConfigured\(\)/.test(src("lib/send/index.ts")));

  /* ---------- 3. the four new templates ---------- */
  console.log("\n3. Templates");
  const names = [...pageSrc.matchAll(/\{ k: "([a-z-]+)", t: "([^"]+)", say: "([^"]+)", goal: "([^"]+)", cfg: /g)].map((m) => ({ k: m[1], t: m[2], say: m[3], goal: m[4] }));
  // [signals] "Act on my signals" is the eleventh, shown only with My signals on (RN_SIGNALS).
  check("ten templates: the six before, and four more (and Act on my signals with RN_SIGNALS)", names.filter((x) => x.k !== "act-now").length === 10 && names.some((x) => x.k === "act-now") && ["follow-role", "follow-hire", "quiet-proposal", "call-recap"].every((k) => names.some((x) => x.k === k)), names.map((x) => x.k));
  check("every template card says what a run can cost before Use template (or why it can't be used yet)", /<span className="m-small">\{gateLine\(gateOf\(t\), t\.cfg, list\.prices\)\}<\/span>/.test(pageSrc) && /gate\.kind === "ok" \? capWords\(simpleCeiling\(prices, cfg, true\)\) : gate\.why/.test(pageSrc));
  const ver = (cfg: import("../lib/workflows/simple").SimpleCfg) => ({ ...SM.compileSimple(cfg), v: 1, savedAt: iso(t0) });
  const followRole = { ...SIMPLE, trigger: "role" as const, scope: { kind: "follows" as const } };
  const followHire = { ...SIMPLE, trigger: "hire" as const, scope: { kind: "follows" as const } };
  for (const [name, cfg, plan, sw] of [
    ["A company I follow is hiring", followRole, pro, { funding: false, calls: false, send: false }],
    ["A company I follow brings in a fractional", followHire, pro, { funding: false, calls: false, send: false }],
    ["Follow up on a quiet proposal", SM.SIMPLE_OPENED, close, { funding: false, calls: false, send: false }],
    ["Recap every pipeline call", SM.SIMPLE_CALL, pro, { funding: false, calls: true, send: false }],
  ] as const) {
    const v = ver(cfg);
    const chk = G.checkGraph(v, plan, prices, sw, []);
    check(`${name}: its four stages compile to a graph the engine accepts`, chk.ok, chk.problems);
    check(`${name}: reads back as the same four stages, and every send waits for the tap`, JSON.stringify(SM.parseSimple(v)) === JSON.stringify(cfg) && G.unapprovedSend(v) === null, SM.parseSimple(v));
    const st4 = P.planStages(cfg, prices, true);
    check(`${name}: the preview says all four stages in order, each step with its cost`, st4.map((x) => x.n).join() === "01,02,03,04" && st4[0].kicker === "When this happens" && st4[2].kicker === "I approve" && st4[1].steps.every((x) => !!x.cost) && st4[1].steps.length >= 2, st4);
    check(`${name}: the credits said before it goes live equal the engine's own ceiling`, P.simpleCeiling(prices, cfg, true) === chk.ceiling, { page: P.simpleCeiling(prices, cfg, true), engine: chk.ceiling });
  }
  check("the two company templates cost the company and who decides; the proposal and call templates cost nothing", P.simpleCeiling(prices, followRole, true) === 3 && P.simpleCeiling(prices, SM.SIMPLE_OPENED, true) === 0 && P.simpleCeiling(prices, SM.SIMPLE_CALL, true) === 0 && /no credits/.test(P.planSpendLine(SM.SIMPLE_CALL, prices, true)));
  check("stage 01 says what it watches: a company I follow, the days unanswered, a company in my pipeline", SM.triggerLine(followRole) === "A company posts a fractional role in my function I follow" && SM.triggerLine(SM.SIMPLE_OPENED) === "A client opens my proposal and doesn't answer in 3 days" && SM.triggerLine(SM.SIMPLE_CALL) === "A call ends with a company in my pipeline", [SM.triggerLine(followRole), SM.triggerLine(SM.SIMPLE_OPENED), SM.triggerLine(SM.SIMPLE_CALL)]);
  check("the quiet proposal template is Close (proposals are): Pro reads On Close", P.templateGate(SM.SIMPLE_OPENED, pro, { funding: false, calls: false }).kind === "close" && P.templateGate(SM.SIMPLE_OPENED, close, { funding: false, calls: false }).kind === "ok");
  check("the call template waits for call triggers: off, it says Not available yet; the engine refuses to save it too", P.templateGate(SM.SIMPLE_CALL, close, { funding: false, calls: false }).kind === "off" && !G.checkGraph(ver(SM.SIMPLE_CALL), close, prices, { funding: false, calls: false, send: false }, []).ok && P.templateGate(SM.SIMPLE_CALL, close, { funding: false, calls: true }).kind === "ok");
  const offSave = await route("POST", { op: "save", name: "Recap", mode: "simple", cap: 60, version: SM.compileSimple(SM.SIMPLE_CALL) });
  check("…with RN_CALL_TRIGGERS off the save is refused in plain words", offSave.status === 400 && /Calls aren't switched on/.test(offSave.j.error ?? ""), offSave);

  // Proposals is coming soon unless RN_PROPOSALS=on (lib/soon.ts, production's default): the quiet proposal template can't be saved, and says so.
  // The rest runs it as built, with Proposals on (CI runs this suite with both settings).
  if (!(await import("../lib/soon")).proposalsOn()) {
    const soonSave = await route("POST", { op: "save", name: "Follow up on a quiet proposal", mode: "simple", cap: 60, version: SM.compileSimple(SM.SIMPLE_OPENED) });
    check("Proposals coming soon: the quiet proposal template is refused in plain words, nothing saved", soonSave.status === 400 && /coming soon/.test(soonSave.j.error ?? "") && !((await st()).workflows?.mem_c?.graphs ?? []).some((g) => g.name === "Follow up on a quiet proposal"), soonSave);
    process.env.RN_PROPOSALS = "on";
  }
  // The quiet proposal, live: opened, three days, still unanswered, a follow-up to who signs, waiting for the tap.
  sendSwitch(true);
  await grant();
  const sendRec = (id: string, more: Record<string, unknown> = {}) => ({ id, version: 1, signer: { name: "Dana Whit", email: "dana.whit@client.example" }, doc: { title: "Fractional COO, three months", company: "Northwind Clinics" }, hash: "x", sentAt: iso(t0 - DAY), expiresAt: null, viewedAt: iso(t0), ...more });
  await T.mutate((d) => {
    const base = { memberId: "mem_c", companyId: "c_north", companyPub: pub("c_north"), companyName: "Northwind Clinics", templateId: null, blocks: [], fields: {}, sources: {}, notes: [], signerOnCall: null, signer: null, version: 1, createdAt: iso(t0 - 2 * DAY), updatedAt: iso(t0 - DAY) };
    (d as unknown as { proposals: unknown[] }).proposals = [
      { ...base, id: "pr_quiet", title: "Fractional COO, three months", sends: [sendRec("snd_quiet")] },
      { ...base, id: "pr_signed", title: "Fractional COO, six months", sends: [sendRec("snd_signed")] },
    ];
  });
  const wfQuiet = await mkSimple("Follow up on a quiet proposal", SM.SIMPLE_OPENED);
  await W.runEvents([ev("opened", "opened:snd_quiet", null, { title: "Fractional COO, three months" }), ev("opened", "opened:snd_signed", null, { title: "Fractional COO, six months" })]);
  await settle();
  const qRuns = await runsOf(wfQuiet);
  check("a proposal opened: each run waits its three days first, and nothing is drafted yet", qRuns.length === 2 && qRuns.every((r) => r.status === "waiting" && r.wait?.kind === "wait" && Date.parse(r.wait.due ?? "") - Date.parse(r.at) === 3 * DAY) && !(await items()).some((i) => qRuns.some((r) => i.key.startsWith(`wf:${r.id}:`))), qRuns.map((r) => [r.status, r.wait]));
  // In those three days one of them is signed.
  await T.mutate((d) => {
    const p = (d as unknown as { proposals: { id: string; sends: Record<string, unknown>[] }[] }).proposals.find((x) => x.id === "pr_signed")!;
    p.sends[0].signed = { name: "Dana Whit", at: iso(Date.now()), ip: "", ua: "", consent: "", consentVersion: "", hash: "", email: "dana@northwind.example" };
  });
  await GR.graphTick(Date.now() + 3 * DAY + HOUR);
  await settle();
  const qa = (await runsOf(wfQuiet)).find((r) => r.event.key === "opened:snd_quiet")!;
  const qb = (await runsOf(wfQuiet)).find((r) => r.event.key === "opened:snd_signed")!;
  const qNote = (await items()).find((i) => i.id === qa.wait?.outbox);
  check("three days on and still unanswered: a follow-up in the member's voice waits for the tap, addressed to who signs", qa.status === "waiting" && qa.wait?.kind === "send" && qNote?.status === "draft" && qNote.to === "dana.whit@client.example" && qNote.subject === "Following up: Fractional COO, three months" && /^Hi Dana,/.test(qNote.body ?? "") && /follow up on the proposal I sent: Fractional COO, three months\./.test(qNote.body ?? ""), { st: qa.status, wait: qa.wait, qNote, nodes: qa.nodes.map((q) => [q.node, q.status, q.note]) });
  check("…the follow-up adds no fact: no number, no date, no price", !/\d/.test((qNote?.body ?? "").replace("three months", "")), qNote?.body);
  check("the one signed in the meantime is left alone: checked, not unanswered, nothing drafted", qb.status === "done" && qb.nodes.find((q) => q.node === "s_still")?.out === "no" && /Signed, so there is nothing to follow up/.test(qb.nodes.find((q) => q.node === "s_check")?.note ?? "") && !qb.nodes.some((q) => q.node === "s_nudge") && !(await items()).some((i) => i.key.startsWith(`wf:${qb.id}:`)), qb.nodes.map((q) => [q.node, q.status, q.out, q.note]));
  check("…and neither run spent a credit", qa.spent === 0 && qb.spent === 0 && qa.quote === 0);
  const yq = await route("POST", { op: "answer", run: qa.id, yes: true });
  await settle();
  const qa2 = (await runsOf(wfQuiet)).find((r) => r.id === qa.id)!;
  check("after the tap Merlin follows through: a reminder in three days", yq.status === 200 && qa2.status === "done" && /reminder comes to your bell in 3 days/.test(qa2.nodes.find((q) => q.node === "s_remind")?.note ?? ""), qa2.nodes.map((q) => [q.node, q.status, q.note]));
  const tq = await route("POST", { op: "test", id: wfQuiet });
  const tqr = tq.j.run as import("../lib/workflows/graph").GraphRun;
  check("Test workflow on it: a sample proposal through every stage, with the draft to approve, nothing spent or sent", tq.status === 200 && tqr.test && tqr.spent === 0 && tqr.nodes.find((q) => q.node === "s_send")?.status === "done" && tqr.status === "done" && typeof tqr.nodes.find((q) => q.node === "s_nudge")?.output?.["Draft body"] === "string" && /^Test:/.test(tqr.nodes.find((q) => q.node === "s_check")?.note ?? ""), tqr?.nodes?.map((q) => [q.node, q.status, q.note]));

  // The call recap, live (RN_CALL_TRIGGERS on): a call with a company in the pipeline, and one with a company that isn't.
  process.env.RN_CALL_TRIGGERS = "1";
  const wfCall = await mkSimple("Recap every pipeline call", SM.SIMPLE_CALL);
  const CT = await import("../lib/calls/types");
  const callOf = (id: string, companyId: string | null, name: string | null, stage: string | null) => {
    const transcript = "Casey Close: Thanks for the time. I will send a proposal by Friday.\nDana Whit: Sounds good, send it over.";
    return { recorder: "granola", id, title: "Discovery call", startedAt: iso(Date.now() - HOUR), endedAt: iso(Date.now() - 10 * 60_000), minutes: 50, names: ["Dana Whit"], company: { id: companyId, pub: companyId ? pub(companyId) : null, name, label: name ?? "the company on your call", domain: null, stage }, ruled: "sales", transcript, reading: async () => ({ kind: "sales", via: "rules", agreed: CT.readByRules(transcript).agreed, summary: "", items: [], next: [], followup: null, deck: null, rules: CT.readByRules(transcript) }) };
  };
  await W.runEvents([
    ev("call", "call:granola:in", "c_north", { call: callOf("in", "c_north", "Northwind Clinics", "meeting"), fields: { "Pipeline stage": "meeting" } }),
    ev("call", "call:granola:out", "c_cedar", { call: callOf("out", "c_cedar", null, null), fields: { "Pipeline stage": null } }),
  ]);
  await settle();
  const cIn = (await runsOf(wfCall)).find((r) => r.event.key === "call:granola:in")!;
  const cOut = (await runsOf(wfCall)).find((r) => r.event.key === "call:granola:out")!;
  const cNote = (await items()).find((i) => i.id === cIn?.wait?.outbox);
  check("a call with a company in the pipeline ends: the recap is drafted from the call and waits for the tap", cIn?.status === "waiting" && cIn.wait?.kind === "send" && cIn.nodes.find((q) => q.node === "s_recap")?.status === "done" && cNote?.status === "draft" && cNote.subject === "Following up: Northwind Clinics" && /Thanks for the time today\./.test(cNote.body ?? ""), { st: cIn?.status, nodes: cIn?.nodes.map((q) => [q.node, q.status, q.out, q.note]), cNote });
  check("…the transcript is never in the run or the note", !JSON.stringify(cIn).includes("send it over") && !(cNote?.body ?? "").includes("send it over"));
  check("a call with a company that isn't in the pipeline is left alone: nothing drafted, nothing asked", cOut?.status === "done" && cOut.nodes.find((q) => q.node === "s_known")?.out === "no" && !cOut.nodes.some((q) => q.node === "s_recap") && !(await items()).some((i) => i.key.startsWith(`wf:${cOut.id}:`)), cOut?.nodes.map((q) => [q.node, q.status, q.out]));
  const tc = await route("POST", { op: "test", id: wfCall, sample: { fields: { "Pipeline stage": "meeting" } } });
  const tcr = tc.j.run as import("../lib/workflows/graph").GraphRun;
  check("Test workflow on it: a sample call through every stage, with a sample recap to approve", tc.status === 200 && tcr.test && tcr.nodes.find((q) => q.node === "s_send")?.status === "done" && tcr.status === "done" && typeof tcr.nodes.find((q) => q.node === "s_recap")?.output?.["Draft body"] === "string", tcr?.nodes?.map((q) => [q.node, q.status, q.note]));
  check("the call watch hands each run whether the company is in the pipeline", /fields: \{ "Pipeline stage": company\.stage \?\? null \}/.test(src("lib/calls/index.ts")));

  /* ---------- 4. the call watch, every minute ---------- */
  console.log("\n4. A call ends: the one-minute look");
  const CA = await import("../lib/calls");
  const SCH = await import("../lib/schedule");
  const SC = await import("../lib/scheduler");
  const J = await import("../lib/jobs");
  check("the fast timer looks once a minute; the full tick stays at five", SCH.FAST_TICK_MS === 60_000 && SCH.TICK_MS === 5 * 60_000);
  const now = 1_800_000_000_000;
  const p1 = CA.paceAfter(undefined, "empty", now);
  check("a recorder is asked again a minute later while calls are recent", p1.nextAt === now + 60_000 && p1.fails === 0);
  const p2 = CA.paceAfter({ nextAt: 0, fails: 0, activeAt: now - 3 * HOUR }, "empty", now);
  check("after two quiet hours it eases to every third minute", p2.nextAt === now + 3 * 60_000, p2);
  check("…and a call seen puts it back to every minute", CA.paceAfter(p2, "found", now + 1).nextAt === now + 1 + 60_000 && CA.paceAfter(p2, "found", now + 1).activeAt === now + 1);
  const f1 = CA.paceAfter(p1, "failed", now);
  const f2 = CA.paceAfter(f1, "failed", now);
  const f9 = [1, 2, 3, 4, 5, 6].reduce((p) => CA.paceAfter(p, "failed", now), f2);
  check("a recorder that doesn't answer is asked half as often each time, never less than every 15 minutes", f1.nextAt === now + 2 * 60_000 && f2.nextAt === now + 4 * 60_000 && f9.nextAt === now + 15 * 60_000 && CA.paceAfter(f9, "empty", now).fails === 0, [f1, f2, f9]);
  let fastN = 0;
  let slowN = 0;
  SC.stopScheduler();
  delete process.env.RN_CALL_TRIGGERS;
  SC.startScheduler({ everyMs: 10_000, firstMs: 10_000, tick: async () => void slowN++, fastMs: 15, fastTick: async () => void fastN++ });
  await new Promise((r) => setTimeout(r, 90));
  SC.stopScheduler();
  check("with RN_CALL_TRIGGERS off the fast timer is never started", fastN === 0 && SC.fastWanted() === false, { fastN });
  check("…and the fast look itself does nothing", (await J.fastTick()).calls === 0);
  process.env.RN_CALL_TRIGGERS = "1";
  SC.startScheduler({ everyMs: 10_000, firstMs: 10_000, tick: async () => void slowN++, fastMs: 15, fastTick: async () => void fastN++ });
  await new Promise((r) => setTimeout(r, 120));
  SC.stopScheduler();
  check("with it on the fast timer looks on its own cadence, apart from the five-minute tick", fastN >= 3 && slowN === 0, { fastN, slowN });
  check("with nobody's recorder connected the fast look reads the state and makes no call out", await (async () => {
    const before = calls.length;
    const r = await J.fastTick();
    return r.calls === 0 && calls.length === before;
  })());
  const routeSrc = src("app/api/table/jobs/route.ts");
  check("the fast look comes in through the timer's own key, and runs only the call watch", /if \(!fromTimer\(req\)\) return[\s\S]{0,300}searchParams\.get\("fast"\) === "1"\) return NextResponse\.json\(\{ fast: await fastTick\(\) \}/.test(routeSrc) && /callTick\(nowMs, s\.integrations\?\.origin \?\? undefined, \{ fast: true \}\)/.test(src("lib/jobs.ts")));
  check("each recorder keeps its own pace on the fast look; the five-minute tick always looks", /if \(o\.fast && \(paces\.get\(pk\)\?\.nextAt \?\? 0\) > nowMs\) continue;/.test(src("lib/calls/index.ts")));
  check("the words say a few minutes, not ten", /a few minutes after the call/.test((await import("../lib/workflows/types")).TRIGGERS.call.detail) && !/about 10 minutes/.test(src("lib/workflows/types.ts") + src("app/post/settings/FathomRow.tsx")));
  delete process.env.RN_CALL_TRIGGERS;

  /* ---------- 5. the Advanced canvas ---------- */
  console.log("\n5. The canvas: drag, pan, zoom, keyboard");
  const v0 = { x: 40, y: 40, k: 1 };
  const z = CM.zoomAt(v0, 1.5, 300, 200);
  check("zoom keeps the point under the pointer where it is", Math.abs((300 - z.x) / z.k - (300 - v0.x) / v0.k) < 1e-9 && Math.abs((200 - z.y) / z.k - (200 - v0.y) / v0.k) < 1e-9 && z.k === 1.5, z);
  check("zoom stays within its limits", CM.zoomAt(v0, 9, 0, 0).k === CM.ZOOM.max && CM.zoomAt(v0, 0.01, 0, 0).k === CM.ZOOM.min);
  const boxes = [{ x: -170, y: 0, w: 300, h: 88 }, { x: 170, y: 1260, w: 300, h: 88 }];
  const fv = CM.fitView(boxes, 900, 600);
  const inside = boxes.every((b) => b.x * fv.k + fv.x >= 0 && b.y * fv.k + fv.y >= 0 && (b.x + b.w) * fv.k + fv.x <= 900 && (b.y + b.h) * fv.k + fv.y <= 600);
  check("Fit to screen shows every step inside the canvas, never larger than life", inside && fv.k <= 1 && fv.k >= CM.ZOOM.min, fv);
  check("a small workflow fits at actual size, centered", CM.fitView([{ x: 0, y: 0, w: 300, h: 88 }], 900, 600).k === 1 && CM.fitView([{ x: 0, y: 0, w: 300, h: 88 }], 900, 600).x === 300);
  const sv0 = CM.startView(boxes, 900, 600);
  check("a tall workflow opens at a readable size on its first step, not shrunk to a speck", sv0.k >= CM.READABLE && boxes[0].y * sv0.k + sv0.y >= 0 && boxes[0].y * sv0.k + sv0.y < 200 && CM.startView([{ x: 0, y: 0, w: 300, h: 88 }], 900, 600).k === 1, sv0);
  const withEmail = SM.compileSimple({ ...SIMPLE, email: true }).nodes.filter((q) => q.pos.x === 0).sort((x, y) => x.pos.y - y.pos.y);
  check("D6: with Find their email on, no step overlaps another on the canvas (each has its own row)", withEmail.every((q, i) => i === 0 || q.pos.y - withEmail[i - 1].pos.y >= 120), withEmail.map((q) => [q.id, q.pos.y]));
  check("D7: steps only moved on the canvas keep it a Simple workflow with its limit; a Simple edit keeps where they were put", /const still = w\.mode === "simple" && !!parseSimple\(v\);/.test(pageSrc) && /mode: still \? "simple" : "advanced"/.test(pageSrc) && /const sameSteps = fresh\.nodes\.length === was\.size/.test(pageSrc));
  check("a drag on a zoomed canvas moves the step by the world distance, in whole pixels", CM.toWorld(30, 0.5) === 60 && CM.toWorld(31, 2) === 16);
  check("steps drag, the background pans, two pointers pinch", /data-node=\{n\.id\}/.test(canvasSrc) && /onPointerDown=\{onDown\}/.test(canvasSrc) && /kind: "pan"/.test(canvasSrc) && /pts\.current\.size === 2/.test(canvasSrc) && /addEventListener\("wheel", onWheel, \{ passive: false \}\)/.test(canvasSrc));
  check("zoom has buttons: Zoom out, Zoom in, actual size, Fit to screen", ["Zoom out", "Zoom in", "Fit to screen", "Actual size"].every((w) => canvasSrc.includes(`"${w}"`)));
  check("keyboard: the canvas takes focus (arrows pan, + and - zoom, 0 fits); a focused step moves with Alt and an arrow, and Enter opens it", /tabIndex=\{0\}/.test(canvasSrc) && /aria-label="Workflow canvas\. Arrow keys pan/.test(canvasSrc) && /if \(a && id && e\.altKey\)/.test(canvasSrc) && /onClick=\{\(e\) => e\.detail === 0 && setSel\(n\.id\)\}/.test(canvasSrc) && /role="status" aria-live="polite"/.test(canvasSrc));
  check("no new dependency: the canvas is the app's own code", !/reactflow|xyflow|d3-zoom|panzoom/.test(src("package.json")));
  // Positions are part of the graph: a moved step saves and reads back where it was dropped.
  const moved = SM.compileSimple(SIMPLE);
  moved.nodes.find((q) => q.id === "s_way")!.pos = { x: 412, y: 377 };
  const sv = await route("POST", { op: "save", name: "Moved", mode: "advanced", cap: 60, version: moved });
  const back = await route("GET", undefined, `?id=${sv.j.id}`);
  check("a moved step's position is saved with the workflow and read back", sv.status === 200 && JSON.stringify((back.j.workflow.draft.nodes as { id: string; pos: unknown }[]).find((q) => q.id === "s_way")?.pos) === JSON.stringify({ x: 412, y: 377 }), back.j.workflow?.draft?.nodes?.find((q: { id: string }) => q.id === "s_way"));
  check("…and moving steps never changes what the workflow does (it still reads as the same four stages)", JSON.stringify(SM.parseSimple(back.j.workflow.draft)) === JSON.stringify(SIMPLE));

  /* ---------- 6. a run's timeline ---------- */
  console.log("\n6. Run history");
  const nm = { s_trigger: "A fractional seat ends at a company", s_open: "Research the company", s_send: "I approve", s_draft: "Draft an introduction in my voice" };
  sendSwitch(true);
  await grant();
  await W.runEvents([ev("seat", "seat:e5", "c_ember", RADAR)]);
  await settle();
  const e3now = (await runsOf(wfEmail))[0];
  const s3 = P.runSummary(e3now as never, nm);
  check("a run waiting on a note: Waiting on you, what waits, and until when", s3.state === "Waiting on you" && s3.ask === "send" && /I approve: a note waits for your tap\. Nothing goes out without it, and it is skipped if you don't answer by /.test(s3.why), s3);
  const tl3 = P.runTimeline(e3now as never, nm);
  check("its timeline: every step in order, named, under its stage, with what it did and its credits", tl3.length === e3now.nodes.length && tl3[0].stage === 1 && tl3.find((x) => x.node === "s_send")?.stage === 3 && tl3.find((x) => x.node === "s_send")?.words === "Waiting on you" && tl3.find((x) => x.node === "s_open")?.name === "Research the company" && tl3.every((x) => !!x.at && typeof x.credits === "number"), tl3);
  check("credits: what was quoted and what was spent, in words", /^Quoted up to \d+ credits?, spent \d+ credits?\.$/.test(P.runSummary(e1c as never, nm).credits) && P.runSummary({ ...e3now, quote: 0, spent: 0 } as never, nm).credits === "No credits: nothing in this run cost any.", P.runSummary(e1c as never, nm).credits);
  // The monthly limit: a run that would pass it waits, and says what a yes spends.
  sendSwitch(false);
  const wfCap = await mkSimple("Capped", { ...SIMPLE, email: true, scope: { kind: "list", list: "al_casey001" } }, 1);
  await W.runEvents([ev("seat", "seat:cap1", "c_fjord", LIST)]);
  await settle();
  const cap1 = (await runsOf(wfCap))[0];
  const sc = P.runSummary(cap1 as never, nm);
  check("at the monthly limit: Waiting on you, paused at the limit, what a yes spends, and nothing spent", cap1.status === "waiting" && cap1.wait?.kind === "cap" && cap1.spent === 0 && sc.state === "Waiting on you" && sc.ask === "credits" && new RegExp(`A yes spends ${cap1.wait.credits} credits?; a no spends nothing`).test(sc.why), { cap1: [cap1.status, cap1.wait, cap1.spent], sc });
  const rowsCap = await route("GET", undefined, `?id=${wfCap}&runs=1`);
  check("the runs list carries what a waiting run asks (the credits) and when a tap runs out", (rowsCap.j.runs as { ask: number | null; waiting: string }[])[0].ask === cap1.wait?.credits && (rowsCap.j.runs as { waiting: string }[])[0].waiting === "cap", rowsCap.j.runs);
  const capNo = await route("POST", { op: "answer", run: cap1.id, yes: false });
  const cap1b = (await runsOf(wfCap))[0];
  check("…no spends nothing and the run ends", capNo.status === 200 && cap1b.spent === 0 && cap1b.status !== "waiting", [capNo.j, cap1b.status]);
  // A failed step: why it stopped, and Retry.
  const N = (id: string, type: string, settings: Record<string, unknown> = {}) => ({ id, type, name: id === "s" ? "Send the note" : id, on: true, settings, pos: { x: 0, y: 0 } });
  const failSave = await route("POST", { op: "save", name: "Fails", version: { nodes: [N("t", "trig.manual"), N("s", "act.send")], edges: [{ id: "e1", from: "t", out: "main", to: "s" }] } });
  const wfFail = String(failSave.j.id);
  await route("POST", { op: "live", id: wfFail });
  await route("POST", { op: "on", id: wfFail, on: true });
  await route("POST", { op: "run", id: wfFail });
  await settle();
  const fr = (await runsOf(wfFail))[0];
  const sf = P.runSummary(fr as never, { s: "Send the note" });
  check("a failed step: Failed, the step it stopped at and why, and Retry", fr.status === "failed" && sf.state === "Failed" && sf.ask === "retry" && /^Stopped at Send the note: There is no note to send/.test(sf.why) && /Retry carries on from that step\.$/.test(sf.why), sf);
  check("…the member is told in their in-app notifications", (await bells(/A workflow stopped at Send the note/)).length === 1);
  const rt = await route("POST", { op: "retry", id: wfFail, run: fr.id });
  check("Retry runs from the failed step and says when it fails again", rt.status === 200 && /failed again/.test(rt.j.message ?? ""), rt.j);
  // Paused: nothing runs.
  await route("POST", { op: "on", id: wfNoEmail, on: false });
  const nBefore = (await runsOf(wfNoEmail)).length;
  await W.runEvents([ev("seat", "seat:paused1", "c_north", FOLLOWS)]);
  await settle();
  check("a paused workflow runs nothing", (await runsOf(wfNoEmail)).length === nBefore);
  // Done without sending, and a finished filter.
  check("a run that ended without sending says so, with the reason", /^Finished without sending\. I approve: Sending from your Gmail isn't switched on yet/.test(P.runSummary(e4 as never, nm).why), P.runSummary(e4 as never, nm));
  check("a run that ended at a condition says it didn't match", /Finished at Only if it is still unanswered: it didn't match/.test(P.runSummary(qb as never, { s_still: "Only if it is still unanswered" }).why), P.runSummary(qb as never, {}));
  check("the page draws it: one state, why, credits, what waits on me, then every step under its stage", /<St tone=\{sum\.tone\}>\{sum\.state\}<\/St>/.test(pageSrc) && /className="wf3-run-why">\{sum\.why\}/.test(pageSrc) && /\{sum\.credits\}/.test(pageSrc) && /aria-label="The run, step by step"/.test(pageSrc) && /STAGE_HEAD\[e\.stage \?\? 0\]/.test(pageSrc) && /Retry from the step that failed/.test(pageSrc));

  /* ---------- copy ---------- */
  console.log("\nCopy");
  const AI = /\b(delve|leverage|seamless|robust|unlock the|elevate|supercharge|game.?changer|cutting.edge|harness|tapestry|synergy|empower)\b/i;
  for (const f of ["app/post/ui3/work/workflows/plan.ts", "app/post/ui3/work/workflows/canvasMath.ts", "app/post/ui3/work/workflows/Canvas.tsx", "app/post/ui3/work/workflows/WorkflowsPage.tsx", "lib/workflows/simple.ts", "scripts/test-wf3.mts"]) check(`${f}: no em or en dashes, no AI words`, !new RegExp("[\\u2014\\u2013]").test(src(f)) && (f.startsWith("scripts/") || !AI.test(src(f))));
}


main()
  .then(() => {
    console.log(`\n${passes} passed, ${failures} failed`);
    rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
