/**
 * "See it as a member" is a look: an admin who sees Merlin as a member changes none of their own deals from that view, and
 * opening a page there doesn't move one either. In the admin's own view everything saves as before, and so does a member's.
 *
 *   npx tsx scripts/test-admin-look.mts      exits 1 on any failure
 *
 * No server and no network: the routes' own handlers run in process, in a temporary data dir. Everyone here is made up
 * (scripts/homeLoopWorld.mts).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, TOK, deal, worldEnv, writeWorld, WORLD_UNSET } from "./homeLoopWorld.mts";

const dir = mkdtempSync(path.join(tmpdir(), "rn-admin-look-"));
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
const t0 = Date.now();
writeWorld(dir, t0);
const file = path.join(dir, "intel.json");
const world = JSON.parse(readFileSync(file, "utf8"));
// One deal sent on Merlin 40 days ago with no answer: the next page that reads the pipeline moves it to Quiet.
const D = Object.fromEntries(DEALS.map(([id]) => [id.replace("c_lp", ""), id]));
const waits = (k: "LONG" | "CAL") => {
  const log = world.pipeline[ID[k]];
  log.entries = log.entries.filter((e: { companyId: string }) => e.companyId !== D.stonebrdg);
  log.entries.push(deal(`pl${k}old`, D.stonebrdg, "sent", t0, { ago: 40, due: 30, channel: "merlin", to: { name: "Ola Berg", role: "CEO" } }));
};
waits("LONG");
waits("CAL");
// A lead a fellow fractional passed to each, and one who asks each to team up: both wait for an answer.
const at = new Date(t0 - 86_400_000).toISOString();
const peers = (world.peers ??= { passes: [], teams: [], invites: [], circles: [], mutes: {}, seen: {} });
for (const k of ["LONG", "CAL"] as const) {
  peers.passes.push({ id: `pass${k}`, by: "mem_loop_maya", to: ID[k], companyId: "c_lpcobaltrob", from: "record", note: "They need sales help", at, status: "new" });
  peers.teams.push({ id: `team${k}`, by: "mem_loop_owen", with: ID[k], companyId: "c_lpfernhill", at, status: "invited", conversationId: "", draft: null });
}
writeFileSync(file, JSON.stringify(world));
const seed = JSON.parse(readFileSync(path.join(dir, "intel-seed.json"), "utf8")) as { members: { id: string; email: string }[] };
// The admin has LONG's year of deals. CAL has the same ones, and is no admin.
const BASE = "https://look.example.com";
Object.assign(process.env, worldEnv(dir, BASE), { RN_ADMIN_EMAILS: seed.members.find((m) => m.id === ID.LONG)!.email });
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, { RN_PROPOSALS: "on", RN_PROPOSALS3: "on", RN_CONTRACTS_OPEN: "on", RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <merlin@look.example.com>", RN_SEND: "1", RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "on", GOOGLE_CLIENT_ID: "made-up", GOOGLE_CLIENT_SECRET: "made-up" });
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};

const T = await import("../lib/table");
const { NextRequest } = await import("next/server");
const table = await import("../app/api/table/route");
const paths = await import("../app/api/paths/route");
const proposals = await import("../app/api/proposals/route");
const pages = await import("../app/api/proposals3/route");
const documents = await import("../app/api/documents/route");
const send = await import("../app/api/send/route");
const workflows = await import("../app/api/workflows2/route");
const PS = await import("../lib/proposals/store");
const P3 = await import("../lib/proposals/p3/server");
const DS = await import("../lib/documents/store");
const { PDFDocument, StandardFonts } = await import("pdf-lib");
const { looking } = await import("../lib/look");
const { wayIn } = await import("../lib/paths/ways");
const pub = T.tableInternals.pubId as (id: string) => string;
type Kept = { pipeline?: Record<string, { entries: { id: string; stage: string }[] }>; moves?: Record<string, unknown>; routes?: Record<string, unknown> };
const kept = async () => (await T.loadState()) as unknown as Kept;
/** Everything stored about this member's deals, today's moves and routes in. */
const theirs = async (id: string) => ((s) => JSON.stringify([s.pipeline?.[id], s.moves?.[id], s.routes?.[id]]))(await kept());
const stageOf = async (id: string, dealId: string) => (await kept()).pipeline?.[id]?.entries.find((e) => e.id === dealId)?.stage ?? null;
type Handler = (req: InstanceType<typeof NextRequest>) => Promise<Response>;
const headers = (token: string, look: boolean) => ({ cookie: `rn_table=${token}${look ? "; rn_as_member=1" : ""}`, "x-forwarded-for": "10.9.8.7", origin: BASE, "x-rn-tap": "1", "content-type": "application/json" });
const post = async (h: unknown, url: string, token: string, look: boolean, body: unknown) => {
  const r = await (h as { POST: Handler }).POST(new NextRequest(`${BASE}${url}`, { method: "POST", headers: headers(token, look), body: JSON.stringify(body) }));
  return { status: r.status, error: ((await r.json()) as { error?: string }).error ?? null };
};
const get = async (h: unknown, url: string, token: string, look: boolean) => (await (h as { GET: Handler }).GET(new NextRequest(`${BASE}${url}`, { headers: headers(token, look) }))).status;

/** The first way into this company, as the page offers it. */
const routeAt = async (token: string, companyId: string) => {
  const v = (await wayIn(token, pub(companyId))) as unknown as { routes?: { id: string }[] } | null;
  return v?.routes?.[0]?.id ?? "";
};
const SIGNER = { name: "Dana Whitfield", email: "dana@client.example", title: "COO" };
/** A proposal ready to go, one out with no company picked yet, a proposal's page ready to share, and a document ready to go: made in the member's own view. */
const papers: Record<string, { ready: string; loose: string; page: string; doc: string }> = {};
for (const token of [TOK.LONG, TOK.CAL]) {
  const blocks = ["Summary", "Your situation", "First 90 days", "Pricing", "Terms"].map((title, i) => ({ id: `s${i}`, blockId: "custom", title, body: title === "Pricing" ? "$12,000 a month." : "A plan for the next 90 days." }));
  const made = { title: "Fractional VP Sales", blocks, fields: { "pricing.monthlyFee": "$12,000", "term.initialMonths": "6" } };
  const ready = await PS.createProposal(token, { ...made, companyId: pub("c_lpnorthwind") } as never, BASE);
  const loose = await PS.createProposal(token, { ...made, companyName: "Mapleton" } as never, BASE);
  await PS.sendProposal(token, loose.id, { signer: SIGNER, memberSign: "none" }, BASE);
  const blank = await P3.blank3(token, { companyId: pub("c_lpoakhaven") }, BASE);
  const page = blank.proposal.id;
  for (const [kind, words] of [["cover", { heading: "A steadier forecast" }], ["summary", { heading: "What changes", body: "One pipeline review and one forecast call a week." }]] as const)
    await P3.patch3(token, page, { block: { id: blank.p3.blocks.find((b) => b.kind === kind)!.id, ...words } }, BASE);
  const filled = await P3.patch3(token, page, { signer: SIGNER, start: "Next month", money: { termMonths: 6, noticeDays: 30, options: [], rows: [{ id: "r1", label: "Monthly retainer", amount: 12000, cadence: "monthly", source: "typed" }] } }, BASE);
  if (!filled.canShare) throw new Error(`the page is not ready to share: ${JSON.stringify(filled.ready)}`);
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]).drawText("Consulting agreement", { x: 54, y: 730, size: 14, font: await pdf.embedFont(StandardFonts.Helvetica) });
  const up = await DS.uploadDocument(token, "Agreement.pdf", await pdf.save(), BASE);
  const named = await DS.updateDocument(token, up.id, { companyId: pub("c_lphalcyon"), signers: [{ id: "new_dana", ...SIGNER }] } as never, BASE);
  const signer = named.signers.find((x) => x.email === SIGNER.email)!.id;
  const placed = await DS.updateDocument(token, up.id, { fields: [{ id: "sig1", page: 0, x: 0.1, y: 0.7, w: 0.3, h: 0.05, kind: "signature", signer, required: true }] } as never, BASE);
  papers[token] = { ready: ready.id, loose: loose.id, page, doc: placed.id };
}
/** The doors that send a note or run a workflow by hand: what each is asked for isn't there, so only an admin's look says SAYS. */
const doors: [string, unknown, string, unknown][] = [
  ["a note to send", send, "/api/send", { op: "approve", draft: {} }],
  ["a note that went", send, "/api/send", { op: "answer", id: "none", went: true }],
  ["a workflow run by hand", workflows, "/api/workflows2", { op: "run", id: "none" }],
  ["a workflow's step said yes to", workflows, "/api/workflows2", { op: "answer", run: "none", yes: true }],
];
const SAYS = "You're seeing Merlin as a member. Switch back to the admin view first.";
/** What a page does to a deal, on one member's deals. */
const taps = async (p: string, token: string): Promise<[string, unknown, string, unknown][]> => [
  ["a deal's price", table, "/api/table", { action: { type: "pipeline.value", id: `pl${p}s1`, value: "9500" } }],
  ["a stage moved by hand", table, "/api/table", { action: { type: "pipeline.move", id: `pl${p}r1`, stage: "meeting" } }],
  ["a deal added", table, "/api/table", { action: { type: "pipeline.deal", companyId: pub("c_lpmapleton"), stage: "reach", value: "4000" } }],
  ["a note", table, "/api/table", { action: { type: "pipeline.note", id: `pl${p}m1`, text: "Call went well" } }],
  ["one of today's moves marked as sent", table, "/api/table", { action: { type: "move", id: pub("c_lpbrightline"), op: "sent", to: { name: "Ivo Brandmade" } } }],
  ["a message about a seat", table, "/api/table", { action: { type: "message.start", engagementId: pub("e_loop_owen0"), text: "How was it there?" } }],
  ["a passed lead taken", table, "/api/table", { action: { type: "peer.answer", id: `pass${p === "l" ? "LONG" : "CAL"}`, take: true } }],
  ["a team joined", table, "/api/table", { action: { type: "peer.teamAnswer", id: `team${p === "l" ? "LONG" : "CAL"}`, join: true } }],
  ["a proposal sent", proposals, "/api/proposals", { op: "send", id: papers[token].ready, signer: SIGNER, memberSign: "none" }],
  ["a sent proposal linked to a company", proposals, "/api/proposals", { op: "link", id: papers[token].loose, companyId: pub("c_lpmapleton") }],
  ["a proposal's page shared", pages, "/api/proposals3", { op: "publish", id: papers[token].page }],
  ["a document sent to sign", documents, "/api/documents", { op: "send", id: papers[token].doc }],
  ["a way in picked", paths, "/api/paths", { op: "way", company: pub("c_lpjunipergr"), do: "go", route: await routeAt(token, "c_lpjunipergr") }],
];

console.log("\nAn admin who sees Merlin as a member");
{
  const was = await theirs(ID.LONG);
  for (const url of ["/api/table?home=1&tz=UTC", "/api/table?pipeline=1", "/api/table?inbox=1", "/api/table?targets=1", "/api/table?first=1&place=", `/api/table?record=${encodeURIComponent(pub(D.stonebrdg))}&tz=UTC`]) {
    const status = await get(table, url, TOK.LONG, true);
    check(`opening ${/\?(\w+)/.exec(url)![1]} there moves no deal`, status === 200 && (await theirs(ID.LONG)) === was, status);
  }
  for (const [what, h, url, body] of await taps("l", TOK.LONG)) {
    const r = await post(h, url, TOK.LONG, true, body);
    check(`${what} isn't saved there, and the page says why`, r.status === 403 && r.error === SAYS && (await theirs(ID.LONG)) === was, r);
  }
  for (const [what, h, url, body] of doors) {
    const r = await post(h, url, TOK.LONG, true, body);
    check(`${what} is refused there`, r.status === 403 && r.error === SAYS, r);
  }
}

console.log("\nThe same admin in their own view");
{
  check("opening Pipeline moves the deal nobody answered to Quiet", (await get(table, "/api/table?pipeline=1", TOK.LONG, false)) === 200 && (await stageOf(ID.LONG, "plLONGold")) === "quiet", await stageOf(ID.LONG, "plLONGold"));
  for (const [what, h, url, body] of await taps("l", TOK.LONG)) {
    const was = await theirs(ID.LONG);
    // Another tab of theirs still looks as a member and keeps writing: writes share one queue, and its look is not this one's.
    let done = false;
    const tab = looking(ID.LONG, async () => {
      while (!done) await Promise.all([1, 2, 3].map(() => T.tableInternals.mutate(() => undefined)));
    });
    const r = await post(h, url, TOK.LONG, false, body).finally(() => (done = true));
    await tab;
    check(`${what} is saved`, r.status === 200 && (await theirs(ID.LONG)) !== was, r);
  }
  for (const [what, h, url, body] of doors) {
    const r = await post(h, url, TOK.LONG, false, body);
    check(`${what} gets its own answer`, !!r.error && r.error !== SAYS && r.error !== "Not found.", r);
  }
}

console.log("\nA member, whatever that switch says in their browser");
{
  check("opening Pipeline moves the deal nobody answered to Quiet", (await get(table, "/api/table?pipeline=1", TOK.CAL, true)) === 200 && (await stageOf(ID.CAL, "plCALold")) === "quiet", await stageOf(ID.CAL, "plCALold"));
  for (const [what, h, url, body] of await taps("c", TOK.CAL)) {
    const was = await theirs(ID.CAL);
    const r = await post(h, url, TOK.CAL, true, body);
    check(`${what} is saved`, r.status === 200 && (await theirs(ID.CAL)) !== was, r);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
