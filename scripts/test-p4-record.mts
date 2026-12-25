/**
 * The record of a deal (job 1, lane "record"): what was accepted, what the contract says, when it
 * was signed, what a renewal starts from, and a call read whole with its minutes.
 *
 *   npx tsx scripts/test-p4-record.mts      exits 1 on any failure
 *
 * In process on a made-up seed (Jordan Reyes and Sam Okafor; made-up companies and people), with
 * fetch replaced by a fake Granola (its sign-in, MCP tools and REST API), a fake AI and a fake
 * email API. Nothing leaves the machine.
 *
 *  6. Won carries the start month of what was accepted, or none.
 *  7. "Contract executed" shows only once everyone has signed, at that time.
 *  8. The contract is made from the document that was sent, never the draft.
 *  9. A renewal starts as a draft: no acceptance, contract, marks or first signature.
 * 16. A call's minutes stay beside its text; a call still going waits and is read whole, once.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.RN_ULTRA ??= "on";
process.env.RN_PROPOSALS ??= "on";
const dir = mkdtempSync(path.join(tmpdir(), "rn-p4-record-"));
const MIN = 60_000;
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.p3@example.com`, title, token: `tok-${id.slice(4)}-p3` });
const members = [member("mem_jor", "Jordan Reyes", "Fractional CRO"), member("mem_sam", "Sam Okafor", "Fractional CFO")];
const COS: [string, string, string][] = [
  ["c_ald", "Alderbrook Labs", "alderbrook-labs.example"],
  ["c_bir", "Birchwell Software", "birchwell-software.example"],
  ["c_cop", "Coppervale Health", "coppervale-health.example"],
  ["c_dun", "Dunmere Freight", "dunmere-freight.example"],
  ["c_har", "Harborline Data", "harborline-data.example"],
  ["c_jun", "Juniper Field", "juniper-field.example"],
  ["c_kes", "Kestrel Bio", "kestrel-bio.example"],
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(t0 - 60 * DAY), members, companies: COS.map(([id, name, website]) => ({ id, fields: { name, website, industry: "Software", employees: "51-200", hq: "Austin, TX" } })), engagements: [], contacts: [] }));
const bill = { trialStartedAt: iso(t0 - 5 * DAY), trialEndsAt: iso(t0 + 400 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(COS.map(([id]) => [`${id}.identity`, ["mem_jor", "mem_sam"]])),
    seen: Object.fromEntries(members.map((m) => [m.id, iso(t0 - DAY)])),
    profiles: { mem_jor: { function: "Sales", title: "Fractional CRO", onboarded: true }, mem_sam: { function: "Finance", title: "Fractional CFO", onboarded: true } },
    billing: { members: { mem_jor: bill, mem_sam: bill }, events: [], payments: [], ended: [] },
  }),
);
const GB = "http://127.0.0.1:7061";
const GR = "http://127.0.0.1:7062";
const MAIL = "http://127.0.0.1:9/fake-email";
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_ID_SECRET: "test-id-secret-p4",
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
  RN_EMAIL_API_URL: MAIL,
  RN_PROPOSALS3: "1",
  RN_CONTRACTS2: "1",
  RN_WORKFLOWS: "1",
  RN_CALL_TRIGGERS: "1",
  RN_GRANOLA: "1",
  RN_GRANOLA_MCP_URL: `${GB}/mcp`,
  RN_GRANOLA_API_TEST: GR,
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_GOOGLE", "RN_FATHOM", "RN_EMAIL_REPLY_TO", "RN_SEAL_KEY", "RN_PROPOSALS2", "RN_ADMIN_EMAILS", "RN_SEND", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_AI_MODEL"]) delete process.env[k];

/* ---------- fetch, replaced ---------- */
const mails: { to: string; subject: string; text: string }[] = [];
const J = (status: number, body: unknown, h: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...h } });
type Answer = (tool: string, a: Record<string, unknown>) => string | { error: string };
let mcp: Answer = () => "<meetings></meetings>";
let rest: (p: URL) => unknown = () => null;
const tools: { tool: string; a: Record<string, unknown> }[] = [];
let strays = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const body = (() => {
    try {
      return JSON.parse(String(init?.body ?? "{}"));
    } catch {
      return {};
    }
  })();
  if (url.startsWith(MAIL)) {
    mails.push({ to: [body.to].flat()[0], subject: String(body.subject ?? ""), text: String(body.text ?? "") });
    return J(200, { id: "fake" });
  }
  if (url.startsWith(GR)) {
    const r = rest(new URL(url));
    return r ? J(200, r) : J(404, { code: "NOTE_NOT_FOUND" });
  }
  if (url.startsWith(GB)) {
    const p = new URL(url).pathname;
    if (p === "/.well-known/oauth-protected-resource/mcp") return J(200, { resource: `${GB}/mcp`, authorization_servers: [`${GB}/auth`], scopes_supported: ["meetings:read"] });
    if (p === "/.well-known/oauth-authorization-server/auth") return J(200, { issuer: `${GB}/auth`, authorization_endpoint: `${GB}/auth/authorize`, token_endpoint: `${GB}/auth/token`, registration_endpoint: `${GB}/auth/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] });
    if (p === "/auth/register") return J(201, { client_id: "cl_fake", token_endpoint_auth_method: "none", redirect_uris: body.redirect_uris });
    if (p === "/mcp") {
      if (body.method === "initialize") return J(200, { jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "granola-fake", version: "1" } } }, { "mcp-session-id": "sess_1" });
      if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
      const name = String(body.params?.name ?? "");
      const a = body.params?.arguments ?? {};
      tools.push({ tool: name, a });
      const r = mcp(name, a);
      return J(200, { jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: typeof r === "string" ? r : r.error }], isError: typeof r !== "string" } });
    }
    return J(404, {});
  }
  strays++;
  return J(200, {});
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};

const T = await import("../lib/table.ts");
const S = await import("../lib/proposals/store.ts");
const P3 = await import("../lib/proposals/p3/server.ts");
const CL = await import("../lib/proposals/p3/client.ts");
const RN = await import("../lib/close/renewal.ts");
const C = await import("../lib/close/server.ts");
const { mutate, pubId } = T.tableInternals;
const JOR = members[0].token;
const O = "https://post.example.com";
const who = { ip: "203.0.113.9", ua: "test-browser" };
const stored = async (id: string) => (await T.loadState()).proposals!.find((p) => p.id === id)!;
const deal = async (co: string) => (await T.loadState()).pipeline?.mem_jor?.entries.find((e) => e.companyId === co);
const tokenOf = (link: string) => link.split("/sign/")[1];
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

type Row = { id: string; label: string; amount: number; cadence: string; source: string; [k: string]: unknown };
const ROWS: Row[] = [{ id: "ret", label: "Retainer", amount: 12_000, cadence: "monthly", source: "call 12:40" }];
/** A page for a made-up company, ready to share. */
async function page(co: string, start: string | null, o: { rows?: Row[]; terms?: string; term?: number; cover?: string } = {}): Promise<string> {
  const v = await P3.blank3(JOR, { companyId: pubId(co) }, O);
  await mutate((s) => {
    const p = s.proposals!.find((x) => x.id === v.proposal.id)!;
    const x = p.p3!;
    p.signer = { name: "Vera Tran", title: "CEO", email: "vera@client.example" };
    x.role = "Fractional CRO";
    x.start = start;
    x.daysAWeek = "2 days a week";
    x.money = { rows: (o.rows ?? ROWS) as never, termMonths: o.term ?? 6, noticeDays: 30 };
    x.flags = [];
    for (const b of x.blocks) if (b.kind === "cover") (b.heading = "A forecast you can call"), (b.body = o.cover ?? "For Vera Tran.");
    x.blocks = x.blocks.filter((b) => b.kind !== "summary");
    x.blocks.splice(1, 0, { id: "btm", kind: "terms", title: "Terms", heading: "Terms", body: o.terms ?? "- Invoices are due in 15 days." });
  });
  return v.proposal.id;
}
const share = async (id: string) => (await P3.publish3(JOR, id, {}, O)).link!;
/** The client confirms their email and signs. */
async function sign(link: string, id: string, o: { choice?: unknown; nowMs?: number } = {}) {
  const tok = tokenOf(link);
  await S.requestCode(tok, who);
  const code = [...mails].reverse().find((m) => /\b\d{6}\b/.test(m.text))!.text.match(/\b(\d{6})\b/)![1];
  await S.verifyCode(tok, code, who, O);
  const x = (await stored(id)).sends.at(-1)!;
  return S.signProposal(tok, { name: "Vera Tran", consent: true, hash: x.hash, ...(o.choice ? { choice: o.choice } : {}) }, who, O, o.nowMs);
}
const countersign = (id: string, nowMs?: number) => S.countersignProposal(JOR, id, { method: "typed", typed: "Jordan Reyes", consent: true, who }, O, nowMs);

/* ---------- 6. the start month ---------- */
console.log("6. Won carries the start month of what was accepted");
{
  const at = "2026-12-28T15:00:00Z";
  const m = (t: string | null, a = at, w?: string) => RN.startSaid?.(t, a, w)?.month ?? null;
  const all = (rows: [string, string | null][], a = at) => rows.filter(([t, want]) => m(t, a) !== want).map(([t, want]) => [t, want, m(t, a)]);
  const yes = all([["January 6", "2027-01"], ["Jan 2027", "2027-01"], ["2027-01-06", "2027-01"], ["2027-01-06T09:00:00Z", "2027-01"], ["early February", "2027-02"], ["mid-January", "2027-01"], ["Monday, January 11", "2027-01"], ["6 January 2027", "2027-01"], ["the 6th of January", "2027-01"], ["Sept. 1, 2027", "2027-09"], ["January 6-10, 2027", "2027-01"], ["January 6 to June 30", "2027-01"], ["December 2026 to June 2027", "2026-12"], ["January 6 (a Wednesday), 2027", "2027-01"], ["Jan '27", "2027-01"], ["1/2027", "2027-01"], ["1/20/2027", "2027-01"], ["May 3", "2027-05"], ["May", "2027-05"], ["in March", "2027-03"], ["December 30", "2026-12"]]);
  check("6a a start is read as its month, however it was written, across the new year", !yes.length, yes);
  const no = all([["", null], ["As soon as you're ready", null], ["To confirm", null], ["TBD", null], ["next month", null], ["Q1 2027", null], ["January or February", null], ["between January and March", null], ["late January or mid-February", null], ["by March 1", null], ["two weeks after January 6", null], ["we may start 3 weeks in", null], ["1/6/2027", null], ["13/13/2027", null], ["January 2099", null], ["In two weeks", null]]);
  check("6b words that give no one month give none: never a guess, never today", !no.length, no);
  check("6c signed a few weeks late, it keeps the month it was sent with; words from long ago count from the acceptance", m("January 11", "2027-02-03T10:00:00Z", "2027-01-04T10:00:00Z") === "2027-01" && m("November 1", "2026-12-20T10:00:00Z", "2026-10-20T10:00:00Z") === "2026-11" && m("January 11", "2026-12-20T10:00:00Z", "2026-01-04T10:00:00Z") === "2027-01" && m("January 6", "2027-01-20T10:00:00Z") === "2027-01");

  const id = await page("c_ald", "2027-03-01");
  const link = await share(id);
  // The draft changed after it was sent: the client read March, so March it is.
  await mutate((s) => void (s.proposals!.find((p) => p.id === id)!.p3!.start = "2027-09-01"));
  await sign(link, id);
  const won = (await deal("c_ald"))?.won;
  check("6d an accepted proposal puts its start month on Won, from the sent page", won?.start === "2027-03" && won.rate === 12_000 && won.months === 6, won);
  const id2 = await page("c_bir", "Two weeks after you sign");
  await sign(await share(id2), id2);
  const won2 = (await deal("c_bir"))?.won;
  check("6e a start that names no month: Won has the fee and no start month", !!won2 && won2.start === null, won2);
  const id3 = await page("c_cop", "2027-04-05");
  await P3.mark3(JOR, id3, { state: "accepted" }, O);
  const won3 = (await deal("c_cop"))?.won;
  check("6f marked accepted by hand: the start month too", won3?.start === "2027-04", won3);

  // The earlier editor: the start field, when the signed document says it.
  const old = async (co: string, body: string) => {
    const p = await S.createProposal(JOR, { companyId: pubId(co), title: "The earlier way", blocks: [{ id: "a", blockId: "cover", title: "Cover", body: "For Marcus Bell" }, { id: "b", blockId: "investment", title: "Investment", body }], fields: { "pricing.monthlyFee": "$9,000", "start.date": "May 3, 2027" }, signer: { name: "Marcus Bell", email: "marcus@client.example" } }, O);
    await S.sendProposal(JOR, p.id, { memberSign: "none" }, O);
    const x = (await stored(p.id)).sends.at(-1)!;
    await sign(S.signLink(O, x), p.id);
    return (await deal(co))?.won;
  };
  const w4 = await old("c_dun", "{{pricing.monthlyFee}} a month, starting {{start.date}}.");
  check("6g the earlier editor: the start the signed document says", w4?.start === "2027-05" && w4.rate === 9000, w4);
  const w5 = await old("c_har", "{{pricing.monthlyFee}} a month.");
  check("6h   a start the document never says isn't put on Won", !!w5 && w5.start === null, w5);
}

/* ---------- 7. when a contract is executed ---------- */
console.log("7. Contract executed: once everyone signed, at that time");
{
  const send = (o: Record<string, unknown>) => ({ id: "s_1", version: 1, sentAt: "2026-12-01T10:00:00Z", expiresAt: null, events: [], ...o }) as never;
  const st = (sends: unknown[]) => CL.state3({ version: 1, sends: sends as never, p3: { marks: {}, accepted: { at: "2026-12-05T10:00:00Z", sendId: "s_1", by: "Vera Tran", how: "signed" } } as never }, t0);
  const signed = { at: "2026-12-05T10:00:00Z" };
  const now = send({ memberMode: "now", member: { at: "2026-12-01T10:00:00Z" }, signed });
  const none = send({ memberMode: "none", signed });
  const wait = send({ memberMode: "after", signed });
  const both = send({ memberMode: "after", signed, member: { at: "2026-12-07T09:00:00Z" } });
  const step = (x: unknown) => st([x]).steps[1];
  check("7a signed by the member when sending: executed at the client's signature, never the sending time", step(now).at === signed.at && step(now).label === "Contract executed", step(now));
  check("7b no signature from the member: executed at the client's", step(none).done && step(none).at === signed.at, step(none));
  check("7c still to countersign: nothing is executed", !step(wait).done && step(wait).at === null && st([wait]).state === "awaiting_countersignature", step(wait));
  check("7d countersigned: executed at the countersignature", step(both).at === "2026-12-07T09:00:00Z" && st([both]).state === "executed", step(both));
  check("7e the same time as the signing record's own rule, in every mode", [now, none, wait, both].every((x) => CL.signedByAllAt?.(x) === S.fullySignedAt(x)));

  // The activity panel: a download before the countersignature isn't the signed PDF yet.
  const id = await page("c_kes", "2027-01-06");
  await sign(await share(id), id);
  const sentAt = Date.parse((await stored(id)).sends[0].signed!.at);
  await mutate((s) => {
    const it = (((s.close ??= { items: {}, inbox: {}, prefs: {} } as never).items ??= {})[id] ??= { kind: "proposal", memberId: "mem_jor" } as never);
    (it as { downloads: unknown[] }).downloads = [{ at: iso(sentAt + MIN), r: "r1" }, { at: iso(sentAt + 9 * MIN), r: "r1" }];
  });
  await countersign(id, sentAt + 5 * MIN);
  const tl = (await C.activityView(JOR, id, O)).timeline.filter((x) => /downloaded/.test(x.text)).map((x) => x.text.replace(/^.* downloaded /, ""));
  check("7f a download between the two signatures isn't called the signed PDF", tl.join() === "the signed PDF,it", tl);
}

/* ---------- 8. the contract is what was sent ---------- */
console.log("8. The contract is made from what was sent");
{
  const id = await page("c_jun", "February 1, 2027", { rows: [...ROWS, { id: "add", label: "Board reporting", amount: 3_000, cadence: "monthly", source: "member", optional: true, defaultOn: false }] });
  const link = await share(id);
  await mutate((s) => {
    const p = s.proposals!.find((x) => x.id === id)!;
    const x = p.p3!;
    p.companyName = "Somebody Else";
    x.role = "Advisor";
    x.start = "June 1, 2027";
    x.daysAWeek = "5 days a week";
    x.money.rows[0].amount = 99_000;
    x.money.termMonths = 24;
    x.money.noticeDays = 90;
    x.blocks.find((b) => b.kind === "terms")!.body = "- Invoices are due in 90 days.";
  });
  await sign(link, id, { choice: { optionId: "base", addOnIds: ["add"] } });
  const p = await stored(id);
  const all = JSON.stringify(p.p3!.contract);
  check("8a the draft changed after it was sent: the contract is the sent page's", /acts as Fractional CRO, 2 days a week for Juniper Field, starting February 1, 2027/.test(all) && p.p3!.contract!.title === "Fractional CRO agreement · Juniper Field" && /due in 15 days/.test(all) && !/99,000|Advisor|Somebody Else|June 1|90 days|24 months/.test(all), p.p3!.contract);
  check("8b the money, the client's choice and the term as sent", /\$15,000 a month/.test(all) && p.p3!.accepted!.lines.includes("$15,000 a month") && p.p3!.accepted!.money.termMonths === 6 && p.p3!.accepted!.pick.on.join() === "add" && /\$90,000/.test(all), p.p3!.accepted);
  check("8c each kept row still knows where its figure came from, when it is the same figure", p.p3!.accepted!.money.rows.map((r) => r.source).join() === ",member", p.p3!.accepted!.money.rows);
  check("8d the signed record and the contract say the same schedule", p.sends[0].signed!.choice!.total === p.p3!.accepted!.lines.join(". "), [p.sends[0].signed!.choice!.total, p.p3!.accepted!.lines]);

  const h = await page("c_jun", "February 1, 2027");
  await share(h);
  await mutate((s) => void (s.proposals!.find((x) => x.id === h)!.p3!.money.rows[0].amount = 77_000));
  await P3.mark3(JOR, h, { state: "accepted" }, O);
  const hp = await stored(h);
  check("8e marked accepted by hand while the link is out: what the client holds, not the draft", hp.p3!.accepted!.how === "by hand" && hp.p3!.accepted!.lines.includes("$12,000 a month") && !JSON.stringify(hp.p3!.contract).includes("77,000"), hp.p3!.accepted?.lines);
  const b = await page("c_jun", "February 1, 2027");
  await share(b);
  await P3.mark3(JOR, b, { state: "draft" }, O);
  await mutate((s) => void (s.proposals!.find((x) => x.id === b)!.p3!.money.rows[0].amount = 8_000));
  await new Promise((r) => setTimeout(r, 5));
  await P3.mark3(JOR, b, { state: "accepted" }, O);
  check("8f taken back to draft, changed, then marked accepted: the offer as it stands", (await stored(b)).p3!.accepted!.lines.includes("$8,000 a month"), (await stored(b)).p3!.accepted?.lines);
}

/* ---------- 9. a renewal is a draft ---------- */
console.log("9. A renewal starts as a draft");
{
  const id = await page("c_kes", "Monday, January 11", { cover: "Starting January 11, for Vera Tran." });
  await sign(await share(id), id);
  await countersign(id);
  await P3.mark3(JOR, id, { state: "deposit_paid" }, O);
  await P3.mark3(JOR, id, { state: "started" }, O);
  await P3.mark3(JOR, id, { state: "case_later" }, O);
  await P3.archive3(JOR, id, true, O);
  await mutate((s) => {
    const p = s.proposals!.find((x) => x.id === id)!;
    p.fromCall = { recorder: "granola", id: "not_kestrel0000001" };
    p.versions = [{ version: 1, at: iso(t0), title: "x", blocks: [], fields: {}, note: "" } as never];
  });
  const before = JSON.stringify(await stored(id));
  const rec = await C.startRenewal(JOR, id, O);
  const r = await stored(rec.id);
  const v = await P3.get3(JOR, rec.id, O);
  check("9a it opens as a draft, not accepted", v.state === "draft" && v.steps.every((s) => !s.done) && rec.p3?.state === "draft", { state: v.state, steps: v.steps });
  check("9b nothing of the first one's life comes along", !["accepted", "contract", "amends", "amendedBy", "served", "archivedAt", "caseDraft"].some((k) => k in r.p3!) && !Object.keys(r.p3!.marks).length && r.p3!.audit.length === 1 && r.p3!.log.length === 1, r.p3);
  check("9c no signature, no earlier versions, no call, and the page and the fees do come", !r.sends.length && !r.versions && !r.fromCall && r.p3!.money.rows[0].amount === 12_000 && r.p3!.blocks.length === (await stored(id)).p3!.blocks.length, { sends: r.sends.length, v: r.versions, c: r.fromCall });
  const end = (await C.activityView(JOR, id, O)).renewal?.end;
  const y = new Date(Date.now()).getUTCMonth() === 0 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() + 1;
  check("9d the term ends six months after the start on the page, not after the signature", end === `${y}-07-11`, end);
  check("9e the renewal starts the day after, not on the first start", r.p3!.start === `July 12, ${y}`, r.p3!.start);
  check("9f a section that still says the first start is held for the member", v.ready.some((x) => x.label === "Cover: a figure to confirm") && !v.canShare && r.p3!.flags.some((f) => /January 11 was the first start/.test(f.text)) && r.p3!.blocks.find((b) => b.kind === "cover")!.body === "Starting [to confirm], for Vera Tran.", v.ready);
  check("9g it can be changed, as any draft", (await P3.patch3(JOR, rec.id, { daysAWeek: "3 days a week" }, O)).p3.daysAWeek === "3 days a week");
  const now2 = JSON.parse(JSON.stringify(await stored(id)));
  check("9h the signed one is unchanged", JSON.stringify(now2) === before);
  const c = CL.fresh3?.((await stored(id)).p3!, { at: iso(t0), log: "x", audit: "y" });
  const dup = (await stored((await P3.duplicate3(JOR, id, O)).proposal.id)).p3!;
  check("9i a copy and a renewal leave the same things behind", !!c && Object.keys(c).sort().join() === Object.keys(dup).sort().join(), [Object.keys(c ?? {}), Object.keys(dup)]);
  check("9j a date with no year is never read as 2001", RN.dayOfText("January 6") === null && RN.termEndOf({ "start.date": "January 6", "term.initialMonths": "6" }, "2026-12-20T00:00:00Z") === "2027-07-06" && RN.dayOfText("June 30, 2027") === "2027-06-30", RN.termEndOf({ "start.date": "January 6", "term.initialMonths": "6" }, "2026-12-20T00:00:00Z"));
  void PNG;
}

//CALLS//

check("nothing asked anything outside this machine", strays === 0, strays);
console.log(`\n${passes} passed, ${failures} failed`);
rmSync(dir, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
void readFileSync;
