/**
 * The new design's people and give-to-get (branch ux4): Clay for the owner first, the shared person
 * card, and the "Add · +1 credit" chips. lib/table.ts and lib/clay run in process on a made-up seed
 * in a temporary data dir, with fetch replaced, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-ux4.mts      exits 1 on any failure
 *
 * Covered:
 *   1. Clay's switch (lib/clay/types.ts): unset, 0 and other words are off; RN_CLAY=1 is everyone's;
 *      RN_CLAY=optin is the admins' only (RN_ADMIN_EMAILS), and everyone else gets exactly what off
 *      answers (status on: false, a lookup refused with code off, no sign-in started, a workflow's My
 *      Clay finds nothing), with no call to Clay for them.
 *   2. The person card's payload (app/post/ui3/personModel.ts cardOf) by the plan and the rules: a
 *      locked company is described, never named, and its people open with it; a name and title are
 *      one purchase; email and phone show, or cost 3 credits after the name; Pro's open names; Find
 *      with Clay only for a name the member sees at a company they see, not on file, Clay on for them
 *      (who is never sent, California, outside the US or unplaced, the server answers on the tap); Message on Merlin
 *      for a fellow member, a drafted note otherwise; the member's own contacts are theirs. And on a
 *      real view (buildView), a Free member's card at a locked company carries no name.
 *   3. Give to get (earnOf, rowGives, personGives) against what the server really pays: +1 where a
 *      fill earns, "credit after it's checked" where it waits for the member's seat to be confirmed
 *      (Me.waitCos, and the fill's ledger line says pending), nothing past the day's cap or the
 *      pick-list limit, at most two a row, the most valuable first, none at a locked company.
 *   4. Paid confirmations (lib/table.ts verify, confirmWindow): a fact another member added pays its
 *      first 3 confirmers 1 credit each, then counts as verified ("Verified <month year>") and pays
 *      nobody; your own fact is refused; one confirmation per member each time it is open; 12 months
 *      after it was verified it opens again for ONE paid confirmation, then closes again; the daily
 *      cap and the pending rule hold; and "Confirm · +1" chips show only where confirming pays.
 *   5. Proven wrong (an admin's review or removal): each member paid for confirming it in the last 90
 *      days gives the 1 credit back (89 days taken, 91 kept), never below 0 (the rest recorded as
 *      not taken), with a ledger line and a bell note; removed twice never takes twice.
 */
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-ux4-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const ADMIN = "owner-ux4@example.com";
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_own", name: "Olive Owner", email: ADMIN, title: "Fractional CRO", token: "tok-own-ux4" },
    { id: "mem_free", name: "Fran Freeman", email: "fran.ux4@example.org", title: "Fractional VP Sales", token: "tok-free-ux4" },
    ...[1, 2, 3, 4, 5].map((n) => ({ id: `mem_c${n}`, name: `Cora Checker${"ABCDE"[n - 1]}`, email: `cora${n}.ux4@example.org`, title: "Fractional COO", token: `tok-c${n}-ux4` })),
  ],
  companies: [
    { id: "c_open", fields: { name: "Juniper Freight", website: "juniperfreight.example", industry: "Logistics", employees: "51–200", hq: "Austin, TX" } },
    { id: "c_lock", fields: { name: "Quiet Harbor Labs", website: "quietharbor.example", industry: "SaaS", employees: "11–50", hq: "Denver, CO" } },
    { id: "c_wait", fields: { name: "Brand New Widgets", website: "brandnewwidgets.example", hq: "Columbus, OH" } },
  ],
  engagements: [{ id: "e_wait_own", companyId: "c_wait", verified: false, fields: { source: "Member", function: "Sales", role: "Fractional VP Sales", type: "Fractional", start: "2025-02", status: "Active", end: "Ongoing" } }],
  contacts: [
    { id: "p_open_dee", companyId: "c_open", engagementId: null, source: "Member", fields: { name: "Dee Decider", title: "CEO", relationship: "Decision maker" } },
    { id: "p_lock_lou", companyId: "c_lock", engagementId: null, source: "Member", fields: { name: "Lou Lockett", title: "COO", relationship: "Decision maker", email: "lou@quietharbor.example" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    // Cora E has earned today's 25 already (for the cap check).
    ledger: Array.from({ length: 25 }, (_, n) => ({ memberId: "mem_c5", delta: 1, reason: "fill", ref: `c_lock.x${n}`, at: ago(3_600_000) })),
    // Facts members added: Olive's revenue at Juniper Freight and industry at Brand New Widgets, and Fran's hours on her own waiting seat.
    values: {
      "c_open.revenue": { value: "$5M–$20M", by: "mem_own", at: ago(2 * DAY), status: "live" },
      "c_wait.industry": { value: "Manufacturing", by: "mem_own", at: ago(2 * DAY), status: "live" },
      "e_wait_own.hours": { value: "20", by: "mem_free", at: ago(DAY), status: "live" },
    },
    // Fran opened Juniper Freight and Dee's name; Quiet Harbor stays locked for her.
    unlocks: { "c_open.identity": ["mem_free", "mem_own", "mem_c1", "mem_c2", "mem_c3", "mem_c4", "mem_c5"], "p_open_dee.name": ["mem_free", "mem_own"], "p_open_dee.title": ["mem_free", "mem_own"], "c_wait.identity": ["mem_free", "mem_c1", "mem_c2"] },
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(3_600_000)])),
    profiles: { mem_own: { function: "Sales", onboarded: true }, mem_free: { function: "Sales", onboarded: true } },
    // Fran's own seat at a company new to Merlin waits to be confirmed: what she adds there pays once it is.
    engagements: [{ id: "e_wait_own", companyId: "c_wait", by: "mem_free", at: ago(DAY) }],
    pendingSeats: [{ memberId: "mem_free", engagementId: "e_wait_own", companyId: "c_wait", at: ago(DAY) }],
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: ADMIN,
  // Clay's server: a closed port on this machine, so a discovery attempt fails at once and nothing leaves it.
  RN_CLAY_MCP_URL: "http://127.0.0.1:9/v3/mcp",
  RN_CLAY_ISSUER: "http://127.0.0.1:9",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_CLAY", "CLAY_CLIENT_ID", "CLAY_CLIENT_SECRET", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY"]) delete process.env[k];
const calls: string[] = [];
globalThis.fetch = (async (u: unknown) => {
  calls.push(String(u));
  throw new Error("no network in this test");
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
async function problemMsg(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return String((e as { message?: string }).message ?? "thrown");
  }
}
async function problem(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return String((e as { code?: string }).code ?? "thrown");
  }
}

async function main() {
  const TY = await import("../lib/clay/types.ts");
  const C = await import("../lib/clay/index.ts");
  const T = await import("../lib/table.ts");
  const own = (await T.memberForToken("tok-own-ux4"))!;
  const fran = (await T.memberForToken("tok-free-ux4"))!;
  const OPEN = T.tableInternals.pubId("c_open");
  const LOCK = T.tableInternals.pubId("c_lock");
  const WAIT = T.tableInternals.pubId("c_wait");
  const DEE = T.tableInternals.pubId("p_open_dee");

  /* ---------- 1. Clay's switch ---------- */
  console.log("\nClay: off, 1 and optin");
  const modes: [string | undefined, string][] = [[undefined, "off"], ["0", "off"], ["", "off"], ["on", "off"], ["true", "off"], ["1", "on"], ["optin", "optin"], [" OPTIN ", "optin"]];
  for (const [v, want] of modes) {
    if (v === undefined) delete process.env.RN_CLAY;
    else process.env.RN_CLAY = v;
    check(`RN_CLAY=${v === undefined ? "(unset)" : JSON.stringify(v)} reads as ${want}`, TY.clayMode() === want, TY.clayMode());
  }
  process.env.RN_CLAY = "optin";
  check("optin: on for an admin, by their email in any case", TY.clayOn(ADMIN) && TY.clayOn(ADMIN.toUpperCase()));
  check("optin: off for a member who is not an admin, and with no email", !TY.clayOn("fran.ux4@example.org") && !TY.clayOn(null) && !TY.clayOn());
  process.env.RN_CLAY = "1";
  check("1: on for everyone", TY.clayOn("fran.ux4@example.org") && TY.clayOn(ADMIN) && TY.clayOn());
  delete process.env.RN_CLAY;
  check("unset: off for everyone, admins too", !TY.clayOn(ADMIN) && !TY.clayOn("fran.ux4@example.org"));

  // In process: what each member gets from lib/clay under each switch.
  delete process.env.RN_CLAY;
  const offAdmin = await C.clayStatus("tok-own-ux4");
  check("off: the admin's status says off", offAdmin?.status.on === false && JSON.stringify(offAdmin.mine) === "{}", offAdmin);
  check("off: the admin's lookup is refused (code off)", (await problem(C.findWithClay(own, { kind: "p", id: DEE, field: "email" }))) === "off");
  process.env.RN_CLAY = "optin";
  calls.length = 0;
  const optFran = await C.clayStatus("tok-free-ux4");
  check("optin: a member who is not an admin sees it off, with nothing of Clay", optFran?.status.on === false && optFran.status.connected === false && JSON.stringify(optFran.mine) === "{}", optFran);
  check("optin: their lookup is refused as off", (await problem(C.findWithClay(fran, { kind: "p", id: DEE, field: "email" }))) === "off");
  check("optin: their result is refused as off", (await problem(C.clayResult(fran, { key: `p:${DEE}`, field: "email" }))) === "off");
  check("optin: their route's find and result answer off (findForToken, resultForToken)", (await problem(C.findForToken("tok-free-ux4", { kind: "p", id: DEE, field: "email" }))) === "off" && (await problem(C.resultForToken("tok-free-ux4", { key: `p:${DEE}`, field: "email" }))) === "off");
  const startFran = await C.startSignIn("tok-free-ux4", "/");
  check("optin: Connect Clay never starts for them", startFran.ok === false && startFran.why === "off", startFran);
  const wfFran = await C.clayEmailForWorkflow(fran, DEE, { test: false });
  check("optin: a workflow's My Clay finds nothing for them", "why" in wfFran && /isn't switched on/.test(wfFran.why), wfFran);
  check("optin: their own drafts and invites read nothing of Clay (clayValue, by id or by member)", (await C.clayValue("mem_free", "p", DEE, "email")) === null && (await C.clayValue(fran, "p", DEE, "email")) === null);
  check("optin: nothing was asked of Clay for them", calls.length === 0, calls);
  const optOwn = await C.clayStatus("tok-own-ux4");
  check("optin: the admin sees it on, not connected", optOwn?.status.on === true && optOwn.status.connected === false, optOwn);
  check("optin: the admin's lookup runs the normal rules (not connected: Connect Clay first)", (await C.findWithClay(own, { kind: "p", id: DEE, field: "email" })).state === "not_connected");
  check("optin: a signed-out visitor gets no status", (await C.clayStatus("nobody")) === null);
  process.env.RN_CLAY = "1";
  const oneFran = await C.clayStatus("tok-free-ux4");
  check("1: on for a member who is not an admin too", oneFran?.status.on === true, oneFran);
  check("1: their lookup runs the normal rules", (await C.findWithClay(fran, { kind: "p", id: DEE, field: "email" })).state === "not_connected");
  const route = read("app/api/integrations/clay/[op]/route.ts");
  check("the route reads the switch through lib/clay only (no RN_CLAY of its own)", !/RN_CLAY\s*===|process\.env\.RN_CLAY/.test(route));
  const idx = read("lib/clay/index.ts");
  check("every switch check in lib/clay names the member (no clayOn() without one)", !/clayOn\(\)/.test(idx));
  delete process.env.RN_CLAY;

  /* ---------- 2. the person card's payload ---------- */
  console.log("\nThe person card");
  const PM = await import("../app/post/ui3/personModel.ts");
  const RULES = await import("../lib/clay/rules.ts");
  type Cell = import("../lib/tableTypes.ts").Cell;
  const v = (x: string): Cell => ({ s: "value", v: x, ver: 1 });
  const L: Cell = { s: "locked", ver: 1 };
  const E: Cell = { s: "empty" };
  const rec = (cells: Record<string, Cell>) => ({ id: "p_test", engagementId: null, source: "Member", cells });
  const me = { earned24h: 0, earnCap: 25, earnResetsAt: null, sellEarnLeft: 5 };
  const coOpen = { id: "c1", words: "Juniper Freight", locked: false, country: "United States", region: "Texas" };
  const coLocked = { id: "c2", words: "A SaaS company", locked: true, country: "United States", region: "Colorado" };
  const clayOn = { on: true };

  const free1 = PM.cardOf({ me, co: coLocked, p: rec({ name: L, title: L, relationship: v("Decision maker"), email: L, phone: L, linkedin: L }), clay: clayOn });
  check("Free, locked company: no name, the company described (never named), described as what they are", !free1.named && free1.label === "Decision maker at a locked company" && free1.co?.words === "A SaaS company" && !JSON.stringify(free1).includes("Quiet Harbor"), free1);
  check("Free, locked company: email, phone and LinkedIn open with the company, nothing to buy here", free1.email.k === "after" && (free1.email as { what: string }).what === "company" && free1.phone.k === "after" && free1.linkedin.k === "after" && !free1.nameLock);
  check("Free, locked company: no Clay, no message, no pipeline; the company opens (to see what opens it)", !free1.clay.email && !free1.clay.phone && free1.acts.message === null && !free1.acts.pipeline && free1.acts.openCo);

  const free2 = PM.cardOf({ me, co: coOpen, p: rec({ name: L, title: L, relationship: v("Decision maker"), email: L, phone: E, linkedin: L }), clay: clayOn });
  check("Free, open company, name locked: described at the company, one purchase opens name and title (1 credit)", !free2.named && free2.label === "Decision maker at Juniper Freight" && free2.nameLock?.price === 1, free2);
  check("Free, name locked: email and LinkedIn open after the name; a missing phone can't be added or found yet", free2.email.k === "after" && (free2.email as { what: string }).what === "name" && free2.phone.k === "none" && !free2.clay.phone && free2.linkedin.k === "after");
  check("Free, name locked: no note to draft to someone the member can't name", free2.acts.message === null && free2.acts.pipeline);

  const free3 = PM.cardOf({ me, co: coOpen, p: rec({ name: v("Dee Decider"), title: v("CEO"), relationship: v("Decision maker"), email: L, phone: E, linkedin: E }), clay: clayOn });
  check("Free, name open: name and title show, email costs 3 credits, a missing phone is Add it · +3 credits", free3.named && free3.label === "Dee Decider" && free3.title === "CEO" && free3.email.k === "locked" && (free3.email as { price: number }).price === 3 && free3.phone.k === "add" && (free3.phone as { earn: string }).earn === "credit", free3);
  check("Free, name open: the email is on Merlin, locked (\"Merlin has their email\"); a missing phone never offers Clay (email only)", !free3.clay.phone && !free3.clay.email && PM.contactState(free3, "email", { clay: { on: true, connected: true }, site: true }).k === "unlock" && PM.contactHead(PM.contactState(free3, "phone", { clay: { on: true, connected: true }, site: true })) === "No phone yet");
  check("Free, name open: Draft a note, Add to pipeline, Open the company", free3.acts.message === "draft" && free3.acts.pipeline && free3.acts.openCo);

  // Pro (openAll): the server sends the name, title and LinkedIn as values, email and phone still 3 credits each.
  const pro = PM.cardOf({ me, co: coOpen, p: rec({ name: v("Dee Decider"), title: v("CEO"), relationship: v("Decision maker"), email: L, phone: L, linkedin: { s: "value", v: "https://www.linkedin.com/in/example-dee", ver: 1, system: true } }), clay: clayOn });
  check("Pro: the name, title and LinkedIn show; email and phone are 3 credits each", pro.named && pro.linkedin.k === "value" && pro.email.k === "locked" && pro.phone.k === "locked" && !pro.nameLock, pro);
  check("Pro: no Clay where the email and phone are on file (they open for a credit)", !pro.clay.email && !pro.clay.phone);
  check("a value from Merlin's own records is not offered to confirm", pro.linkedin.k === "value" && !(pro.linkedin as { confirm?: boolean }).confirm);
  const shared = PM.cardOf({ me, co: coOpen, p: rec({ name: v("Dee Decider"), title: v("CEO"), email: { s: "value", v: "dee@juniper.example", ver: 1, paid: true }, phone: { s: "value", v: "555-0100", ver: 1, mine: true } }) });
  // Blind confirms (owner rule, Dec 16, 2026): an email or phone the member sees is never confirmed, bought or their own.
  check("an email or phone the member sees is never offered to confirm (bought, or their own)", !(shared.email as { confirm?: string }).confirm && !(shared.phone as { confirm?: string }).confirm);

  const people = { name: v("Dee Decider"), title: v("CEO"), email: E, phone: E };
  const at = (country: string | null, region: string | null) => PM.cardOf({ me, co: { ...coOpen, country, region }, p: rec(people), clay: clayOn });
  check("Clay: offered at a US company outside California, for the email only", at("United States", "Texas").clay.email && !at("United States", "Texas").clay.phone);
  // The button is the same as the full record's wherever the person is named at an open company: who is never sent
  // (California, outside the US, can't be placed, opted out) is the server's answer on the tap, from the person's own
  // location before the HQ, and nothing goes to Clay (scripts/test-clay.mts, "Never sent").
  check("Clay: the same button at a company in California, outside the US or unplaced (the tap is refused on the server)", at("United States", "California").clay.email && at("United Kingdom", null).clay.email && at(null, null).clay.email);
  check("Clay: the server's rule refuses them (lib/clay/rules.ts neverWhy)", (() => {
    const R = RULES;
    return R.neverWhy({ companyCountry: "United States", companyRegion: "California" }) === "california" && R.neverWhy({ companyCountry: "United Kingdom" }) === "abroad" && R.neverWhy({ companyCountry: null }) === "abroad";
  })());
  // Owner beta, Dec 2026: the find-email button shows with Clay off too; tapping it says how to connect Clay.
  check("Clay: the button shows when Clay is off for the member too (RN_CLAY off, or optin and not an admin)", PM.cardOf({ me, co: coOpen, p: rec(people), clay: { on: false } }).clay.email && PM.cardOf({ me, co: coOpen, p: rec(people), clay: null }).clay.email);
  check("Clay: not for a name the member can't see", !PM.cardOf({ me, co: coOpen, p: rec({ ...people, name: L, title: L }), clay: clayOn }).clay.email);
  check("Clay: not at a locked company", !PM.cardOf({ me, co: coLocked, p: rec(people), clay: clayOn }).clay.email);

  const known = { key: "k1", name: "Casey Morgan", title: "VP Sales", company: "c1", src: ["linkedin" as const], warmth: null, why: "LinkedIn connection since 2021", last: null, lastKind: null, email: "casey@own-file.example", profile: null, record: null, member: "m_casey", away: false };
  const mate = PM.cardOf({ me, co: coOpen, known });
  check("someone the member knows: their own name and email (theirs), how they know them", mate.named && mate.label === "Casey Morgan" && mate.email.k === "yours" && mate.how.includes("LinkedIn connection since 2021"), mate);
  check("a fellow member on Merlin: Message on Merlin", mate.acts.message === "merlin" && mate.member === "m_casey");
  check("no record of them at an open company: Add them, and what it earns", mate.addThem === "credit");
  const notMember = PM.cardOf({ me, co: null, known: { ...known, member: null, company: null } });
  check("someone known at no company on Merlin with an email: Open in my Gmail as a draft", notMember.acts.message === "gmail" && !notMember.acts.pipeline && !notMember.acts.openCo);
  const pathLocked = PM.cardOf({ me, co: null, label: "Their fractional Sales lead", named: false, sub: "Peer on Merlin" });
  check("a locked person on a path: described, never named", !pathLocked.named && pathLocked.label === "Their fractional Sales lead");

  // On a real view: the cells as the server sends them to Fran (Free).
  const view = await T.buildView("tok-free-ux4", { asMember: true });
  const { deriveAll } = await import("../app/post/model.ts");
  const infos = deriveAll(view.companies);
  const lockI = infos.find((x) => x.c.id === LOCK)!;
  const openI = infos.find((x) => x.c.id === OPEN)!;
  const lou = lockI?.people[0]?.p;
  const card1 = PM.cardOf({ me: view.me, co: { id: LOCK, words: "A SaaS company", locked: !!lockI?.c.hidden }, p: lou, clay: clayOn });
  check("a real view: Quiet Harbor is locked for Fran, its person's card carries no name, title or email", !!lockI?.c.hidden && !!lou && !card1.named && !JSON.stringify(card1).match(/Lou|Lockett|quietharbor|COO/), card1);
  const dee = openI?.people.find((x) => x.p.cells.name?.s === "value")?.p;
  const card2 = PM.cardOf({ me: view.me, co: { id: OPEN, words: openI.c.name, locked: false, country: "United States", region: "Texas" }, p: dee, clay: clayOn });
  check("a real view: Dee's name opened at Juniper Freight shows, and her missing email earns +1 credit", !!dee && card2.label === "Dee Decider" && card2.email.k === "add" && (card2.email as { earn: string }).earn === "credit", card2);

  /* ---------- 3. give to get, against what the server pays ---------- */
  console.log("\nGive to get");
  check("earnOf: +1 credit where a fill earns", PM.earnOf(me, { entity: "contact", field: "email", companyId: "c1" }) === "credit");
  check("earnOf: nothing past the day's cap", PM.earnOf({ ...me, earned24h: 25 }, { entity: "contact", field: "email", companyId: "c1" }) === null && PM.earnOf({ ...me, earnResetsAt: ago(-3_600_000) }, { entity: "company", field: "website", companyId: "c1" }) === null);
  check("earnOf: a pick-list answer past the day's 5 earns nothing, except at the member's own company", PM.earnOf({ ...me, sellEarnLeft: 0 }, { entity: "company", field: "industry", companyId: "c1" }) === null && PM.earnOf({ ...me, sellEarnLeft: 0 }, { entity: "company", field: "industry", companyId: "c1", own: true }) === "credit" && PM.earnOf({ ...me, sellEarnLeft: 0 }, { entity: "company", field: "website", companyId: "c1" }) === "credit");
  // EARN_WORDS stays for sentences and tooltips; the buttons name the action and carry a +1 credit coin (owner 2026-12-05).
  check("earnOf: at a company where the member's own seat waits, credit after it's checked", PM.earnOf({ ...me, waitCos: ["c1"] }, { entity: "company", field: "website", companyId: "c1" }) === "later" && PM.EARN_WORDS.later === "earn 1 credit once it's checked" && PM.EARN_WORDS.credit === "earn 1 credit");

  check("Me.waitCos names the company where Fran's own new seat waits, and only there", JSON.stringify(view.me.waitCos) === JSON.stringify([WAIT]), view.me.waitCos);
  const owner = await T.buildView("tok-own-ux4", { asMember: true });
  check("another member's Me has no waitCos", owner.me.waitCos === undefined);
  // What the server really pays for the two kinds of chip.
  const wait1 = await T.perform("tok-free-ux4", { type: "fill", entity: "company", id: WAIT, field: "linkedin", value: "https://www.linkedin.com/company/brand-new-widgets" } as never);
  const st1 = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as { ledger: { memberId: string; delta: number; why?: string; ref: string }[] };
  const l1 = st1.ledger.find((l) => l.memberId === "mem_free" && l.ref.endsWith(".linkedin"));
  check("the server: a fact at that company earns nothing now and waits (pending), as the chip says", !!l1 && l1.delta === 0 && l1.why === "pending" && /when confirmed/.test(wait1.message), { l1, m: wait1.message });
  const fill2 = await T.perform("tok-free-ux4", { type: "fill", entity: "contact", id: DEE, field: "phone", value: "+1 512 555 0199" } as never);
  const st2 = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as typeof st1;
  const l2 = st2.ledger.find((l) => l.memberId === "mem_free" && l.ref.endsWith(".phone"));
  check("the server: Dee's phone earned 3 credits, as the chip said", !!l2 && l2.delta === 3 && /earned 3 credits/.test(fill2.message), { l2, m: fill2.message });

  const giveCo = (o: Partial<import("../app/post/ui3/personModel.ts").GiveCo> = {}) => ({
    id: "c1",
    hidden: false,
    cells: { website: E, hq: E, industry: v("SaaS"), revenue: E, employees: v("11–50"), motion: E },
    people: [{ p: rec({ name: v("Ana Other"), relationship: v("Former employee"), email: E }) }, { p: { ...rec({ name: v("Dee Decider"), relationship: v("Decision maker"), email: E, phone: E }), id: "p_dee" } }],
    fitMissing: ["motion"],
    ...o,
  });
  const g1 = PM.rowGives(me, giveCo());
  check("rowGives: at most two, who decides' email first, then a fact the fit is missing", g1.length === 2 && g1[0].label === "Add Dee's email" && g1[0].t.id === "p_dee" && g1[1].label === "Add Dee's phone", g1);
  const g2 = PM.rowGives(me, giveCo({ people: [] }));
  check("rowGives: with nobody named, the fit's missing fact first, then the website", g2.map((g) => g.t.field).join() === "motion,website", g2);
  check("rowGives: none at a locked company", PM.rowGives(me, giveCo({ hidden: true })).length === 0);
  check("rowGives: none past the day's cap (it can still be added in the record, for no credit)", PM.rowGives({ ...me, earned24h: 25 }, giveCo()).length === 0);
  check("rowGives: past the pick-list limit, only facts that still earn", PM.rowGives({ ...me, sellEarnLeft: 0 }, giveCo({ people: [] })).map((g) => g.t.field).join() === "website,hq");
  check("rowGives: at a waiting company, every chip says credit after it's checked", PM.rowGives({ ...me, waitCos: ["c1"] }, giveCo()).every((g) => g.earn === "later"));
  check("rowGives: never a name the member can't see", PM.rowGives(me, giveCo({ people: [{ p: rec({ name: L, relationship: v("Decision maker"), email: E }) }] })).every((g) => g.t.entity === "company"));
  const pg = PM.personGives(me, coOpen, rec({ name: v("Dee Decider"), email: E, phone: E, linkedin: E, title: E }));
  check("personGives: their own missing details, two at most", pg.length === 2 && pg[0].label === "Add Dee's email" && pg[1].label === "Add Dee's phone", pg);
  check("personGives: none before their name opens, none at a locked company", PM.personGives(me, coOpen, rec({ name: L, email: E })).length === 0 && PM.personGives(me, coLocked, rec({ name: v("Dee Decider"), email: E })).length === 0);

  // The pages: chips come from these rules only, and nothing offers a credit for confirming.
  const ui3Files = readdirSync(path.join(root, "app/post/ui3")).filter((f) => /\.(tsx|ts)$/.test(f));
  const all = ui3Files.map((f) => read(`app/post/ui3/${f}`)).join("\n");
  check("Confirm chips come from the server's pay flag only (confirmEarnOf reads Cell.pay)", /confirmEarnOf\(me, companyId, cell\)/.test(read("app/post/ui3/personModel.ts")) && /cell\.pay/.test(read("app/post/ui3/personModel.ts")) && /earnMark\(earnAmt\(v\.confirm === "later" \? "later" : "credit"\), "Confirm it"\)/.test(all)); // owner audit 2026-12-03: "Confirm it, earn 1 credit"; owner 2026-12-05: "Confirm it" with a +1 credit coin

  /* ---------- 4. paid confirmations ---------- */
  console.log("\nPaid confirmations");
  const REV = `c_open.revenue`;
  const st = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as { ledger: { memberId: string; delta: number; reason: string; why?: string; ref: string }[]; confirms?: Record<string, { at?: string; win: string[]; re?: boolean }> };
  const flush = () => T.tableInternals.mutate(() => {});
  const paidTo = async (m: string, ref = REV) => (await flush(), st().ledger.filter((l) => l.memberId === m && l.reason === "verify" && l.ref === ref));
  const revCell = async (tok: string) => {
    const vw = await T.buildView(tok, { asMember: true, fresh: true });
    return vw.companies.find((c) => c.id === OPEN)?.cells.revenue;
  };
  const verify = (tok: string, entity = "company", id = OPEN, field = "revenue") => T.perform(tok, { type: "verify", entity, id, field } as never);
  const c1 = await revCell("tok-c1-ux4");
  check("a fact another member added: confirming pays this member (Cell.pay), not yet verified", c1?.s === "value" && c1.pay === true && !c1.vat, c1);
  const ownCell = await revCell("tok-own-ux4");
  check("the member who added it is never offered a paid confirmation", ownCell?.s === "value" && !ownCell.pay, ownCell);
  check("your own fact is refused", /You added this one/.test((await problemMsg(verify("tok-own-ux4"))) ?? ""));
  const m1 = await verify("tok-c1-ux4");
  check("1st confirmation: +1 credit, said so", (await paidTo("mem_c1")).map((l) => l.delta).join() === "1" && /You earned 1 credit/.test(m1.message), m1.message);
  const again = await verify("tok-c1-ux4");
  check("one confirmation per member: a second tap earns nothing", /already confirmed/.test(again.message) && (await paidTo("mem_c1")).length === 1, again.message);
  await verify("tok-c2-ux4");
  const m3 = await verify("tok-c3-ux4");
  check("2nd and 3rd confirmations: +1 each, and the 3rd makes it verified", (await paidTo("mem_c2")).map((l) => l.delta).join() === "1" && (await paidTo("mem_c3")).map((l) => l.delta).join() === "1" && /counts as verified/.test(m3.message), m3.message);
  const c4 = await revCell("tok-c4-ux4");
  const ym = new Date().toISOString().slice(0, 7);
  check("verified: it shows Verified with the month, and confirming no longer pays", c4?.s === "value" && c4.vat === ym && !c4.pay, c4);
  const { verifiedWords } = await import("../lib/confirmWords.ts");
  check("Verified <month year> words", verifiedWords("2026-11") === "Verified Nov 2026" && verifiedWords(undefined) === null);
  const m4 = await verify("tok-c4-ux4");
  check("a 4th member's confirmation counts but earns nothing", (await paidTo("mem_c4")).length === 0 && /already verified/.test(m4.message), m4.message);
  // Olive (the adder) earned her author bonus once two others confirmed, as before.
  await flush();
  check("the adder's own rule stands: +1 once two other members confirm (once)", st().ledger.filter((l) => l.memberId === "mem_own" && l.reason === "confirm" && l.ref === REV).length === 1);
  // 12 months on: it opens for one more paid confirmation.
  const back = (months: number) => T.tableInternals.mutate((s) => {
    const r = (s as { confirms?: Record<string, { at?: string }> }).confirms![REV];
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() - months);
    r.at = d.toISOString();
  });
  await back(11);
  check("11 months after: still closed", !(await revCell("tok-c5-ux4"))?.pay && !(await revCell("tok-c1-ux4"))?.pay);
  await back(12);
  const re1 = await revCell("tok-c4-ux4");
  check("12 months after: it opens again, for a member who confirmed before too", re1?.s === "value" && re1.pay === true && !!re1.vat, re1);
  const r4 = await verify("tok-c4-ux4");
  check("re-verification: the first member is paid 1 credit and it counts as verified again", (await paidTo("mem_c4")).map((l) => l.delta).join() === "1" && /counts as verified/.test(r4.message), r4.message);
  await flush();
  check("re-verification closes after ONE paid confirmation (a re window)", st().confirms?.[REV]?.win.length === 1 && st().confirms?.[REV]?.re === true && !(await revCell("tok-c2-ux4"))?.pay);
  const r2 = await verify("tok-c2-ux4");
  check("a second re-verifier earns nothing", (await paidTo("mem_c2")).length === 1 && /already/.test(r2.message), r2.message);
  await back(13);
  const r1 = await verify("tok-c1-ux4");
  check("another 12 months: one member again (a member who confirmed in an earlier window may)", (await paidTo("mem_c1")).map((l) => l.delta).join() === "1,1" && /You earned 1 credit/.test(r1.message), r1.message);
  // The cap: Cora E has earned 25 today.
  await back(13);
  const capCell = await revCell("tok-c5-ux4");
  const capView = await T.buildView("tok-c5-ux4", { asMember: true, fresh: true });
  check("at the cap: the server still marks it paying, the page's chip says nothing (confirmEarnOf is null)", capCell?.s === "value" && capCell.pay === true && PM.confirmEarnOf(capView.me, OPEN, capCell) === null, { me: capView.me.earned24h });
  const cp = await verify("tok-c5-ux4");
  check("at the cap: the confirmation counts, earns 0 and says why", (await paidTo("mem_c5")).map((l) => l.delta).join() === "0" && /earned today's 25/.test(cp.message), cp.message);
  // Pending: Fran confirms a fact at Brand New Widgets, where her own new seat waits to be confirmed.
  const fv = await T.buildView("tok-free-ux4", { asMember: true, fresh: true });
  const ind = fv.companies.find((c) => c.id === WAIT)?.cells.industry;
  check("pending: the chip says credit after it's checked there", PM.confirmEarnOf(fv.me, WAIT, ind) === "later", ind);
  const pv = await verify("tok-free-ux4", "company", WAIT, "industry");
  const pend = await paidTo("mem_free", "c_wait.industry");
  check("pending: her confirmation waits (0, pending) and says +1 when confirmed", pend.length === 1 && pend[0].delta === 0 && pend[0].why === "pending" && /when confirmed/.test(pv.message), { pend, m: pv.message });
  // Another member confirms a fact on her waiting seat: the seat is confirmed, and her confirmation is paid.
  await verify("tok-c1-ux4", "engagement", T.tableInternals.pubId("e_wait_own"), "hours");
  const paidLater = await paidTo("mem_free", "c_wait.industry");
  check("pending: paid once her seat is confirmed", paidLater.length === 1 && paidLater[0].delta === 1 && !paidLater[0].why, paidLater);

  // The chips.
  const v1 = (x: string, more: Record<string, unknown> = {}): Cell => ({ s: "value", v: x, ver: 1, ...more }) as Cell;
  check("confirmEarnOf: +1 credit where it pays, nothing where it doesn't", PM.confirmEarnOf(me, "c1", v1("$5M–$20M", { pay: true })) === "credit" && PM.confirmEarnOf(me, "c1", v1("$5M–$20M")) === null && PM.confirmEarnOf(me, "c1", E) === null);
  const cg = PM.rowGives(me, giveCo({ people: [], fitMissing: [], cells: { website: v1("a.example", { pay: true }), hq: v1("Austin, TX"), revenue: v1("$5M–$20M", { pay: true }), industry: v1("SaaS", { pay: true }) } }));
  check("rowGives: Confirm chips where it pays, at most two, with the value on the chip", cg.length === 2 && cg.every((g) => g.kind === "confirm") && cg[0].label === "Confirm website: a.example" && cg[1].t.field === "industry", cg);
  check("rowGives: no Confirm chip past the cap", PM.rowGives({ ...me, earned24h: 25 }, giveCo({ people: [], fitMissing: [], cells: { revenue: v1("$5M–$20M", { pay: true }) } })).length === 0);
  check("rowGives: no Confirm chip where it doesn't pay (verified, own, or from our records)", PM.rowGives(me, giveCo({ people: [], fitMissing: [], cells: { revenue: v1("$5M–$20M", { vat: "2026-11" }), hq: v1("Austin", { mine: true }), industry: v1("SaaS", { from: "records" }) } })).length === 0);
  const pc = PM.cardOf({ me, co: coOpen, p: rec({ name: v("Dee Decider"), email: v1("dee@x.example", { pay: true, paid: true }), phone: v1("555-0100", { vat: "2026-03" }) }) });
  check("the card: no Confirm on an email or phone it shows (blind confirms), Verified kept on a verified phone", !(pc.email as { confirm?: string }).confirm && (pc.phone as { vat?: string }).vat === "2026-03" && !(pc.phone as { confirm?: string }).confirm, pc);
  const pg2 = PM.personGives(me, coOpen, rec({ name: v("Dee Decider"), email: v1("dee@x.example", { pay: true }), phone: E }));
  check("personGives: never Confirm their email (blind confirms); add their phone", pg2.map((g) => `${g.kind}:${g.t.field}`).join() === "add:phone", pg2);
  /* ---------- 5. a fact proven wrong takes its confirmation credits back (within 90 days) ---------- */
  console.log("\nProven wrong");
  const LI = "c_open.linkedin";
  await T.tableInternals.mutate((x) => {
    (x as { values: Record<string, unknown> }).values[LI] = { value: "https://www.linkedin.com/company/juniper-wrong", by: "mem_own", at: ago(DAY), status: "live" };
  });
  for (const tok of ["tok-c1-ux4", "tok-c2-ux4", "tok-c3-ux4"]) await verify(tok, "company", OPEN, "linkedin");
  check("three members were paid for confirming it", ["mem_c1", "mem_c2", "mem_c3"].every((m) => st().ledger.some((l) => l.memberId === m && l.reason === "verify" && l.ref === LI && l.delta === 1)));
  // Cora A was paid 89 days ago, Cora B 91 days ago; Cora C has nothing left (balance 0).
  await T.tableInternals.mutate((x) => {
    const led = (x as { ledger: { memberId: string; reason: string; ref: string; at: string; delta: number }[] }).ledger;
    led.find((l) => l.memberId === "mem_c1" && l.reason === "verify" && l.ref === LI)!.at = ago(89 * DAY);
    led.find((l) => l.memberId === "mem_c2" && l.reason === "verify" && l.ref === LI)!.at = ago(91 * DAY);
  });
  const balOf = async (tok: string) => (await T.buildView(tok, { asMember: true, fresh: true })).me.credits;
  const c3Bal = await balOf("tok-c3-ux4");
  await T.tableInternals.mutate((x) => {
    (x as { ledger: unknown[] }).ledger.push({ memberId: "mem_c3", delta: -c3Bal, reason: "adjust", ref: "test.zero", at: new Date().toISOString() });
  });
  const b1 = await balOf("tok-c1-ux4");
  const b2 = await balOf("tok-c2-ux4");
  check("Cora C's balance is 0 before", (await balOf("tok-c3-ux4")) === 0);
  const rm = await T.perform("tok-own-ux4", { type: "adminRemove", entity: "company", id: OPEN, field: "linkedin" } as never);
  await flush();
  const backs = (m: string) => st().ledger.filter((l) => l.memberId === m && l.reason === "reversal" && l.ref === LI && l.why === "wrong");
  check("proven wrong: a member paid 89 days ago loses that 1 credit, with its ledger line", /Anyone who unlocked it got their credit back\./.test(rm.message) && backs("mem_c1").length === 1 && backs("mem_c1")[0].delta === -1 && (await balOf("tok-c1-ux4")) === b1 - 1, { m: rm.message, rows: backs("mem_c1") });
  check("a member paid 91 days ago keeps it", backs("mem_c2").length === 0 && (await balOf("tok-c2-ux4")) === b2);
  check("at 0 the balance never goes below 0: nothing taken, the rest recorded as not taken", backs("mem_c3").length === 1 && backs("mem_c3")[0].delta === 0 && (backs("mem_c3")[0] as { short?: number }).short === 1 && (await balOf("tok-c3-ux4")) === 0, backs("mem_c3"));
  const hist = (await T.buildView("tok-c1-ux4", { asMember: true, fresh: true })).ledger.find((l) => /Confirmed a fact that was wrong/.test(l.reason));
  check("the credit history says Confirmed a fact that was wrong: -1", !!hist && /Confirmed a fact that was wrong: -1/.test(hist.reason) && hist.delta === -1, hist);
  const inbox = (tok: string) => (JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")) as { inbox?: Record<string, { id: string; line: string; kind: string }[]> }).inbox?.[tok] ?? [];
  check("a bell note in plain words, to each member it took from (and to the one at 0, saying nothing was taken)", inbox("mem_c1").some((e) => e.kind === "credits" && /proven wrong/.test(e.line) && /taken back/.test(e.line)) && inbox("mem_c3").some((e) => /nothing was taken/.test(e.line)) && !inbox("mem_c2").some((e) => /proven wrong/.test(e.line)));
  check("the adder is never charged as a confirmer (her own rules run as before)", !st().ledger.some((l) => l.memberId === "mem_own" && l.why === "wrong"));
  // Removed again (it came back and an admin removed it a second time): never taken twice.
  await T.tableInternals.mutate((x) => {
    const vals = (x as { values: Record<string, { status: string }> }).values;
    vals[LI].status = "live";
  });
  await T.perform("tok-own-ux4", { type: "adminRemove", entity: "company", id: OPEN, field: "linkedin" } as never);
  await flush();
  check("idempotent: a fact removed twice never takes back twice", backs("mem_c1").length === 1 && backs("mem_c3").length === 1 && backs("mem_c2").length === 0 && inbox("mem_c1").filter((e) => /proven wrong/.test(e.line)).length === 1);
  const { CONFIRM_WRONG_RULE, CONFIRM_CLAWBACK_DAYS } = await import("../lib/confirmWords.ts");
  check("the words: within 90 days, on the FAQ, credits page, Terms and connector", CONFIRM_CLAWBACK_DAYS === 90 && CONFIRM_WRONG_RULE === "If a fact you confirmed is proven wrong within 90 days, that credit is taken back." && ["app/post/Credits.tsx", "app/post/credits/CreditsUsage.tsx"].every((f) => read(f).includes(CONFIRM_WRONG_RULE)) && /CONFIRM_RULE/.test(read("app/landing/faq.ts")) && /CONFIRM_WRONG_RULE/.test(read("app/terms/Terms.tsx")) && /proven wrong within 90 days/.test(read("lib/mcp/server.ts")));

  // The words, the same everywhere.
  const words = ["app/landing/faq.ts", "app/terms/Terms.tsx", "app/post/credits/creditsModel.ts", "app/post/Credits.tsx", "app/post/credits/CreditsUsage.tsx", "lib/mcp/server.ts", "lib/mcp/tools.ts"]; // the old classic set-up said it too; it is gone with the one set-up (Dec 21, 2026)
  for (const f of words) check(`${f} says confirming earns`, /CONFIRM_RULE|CONFIRM_FIRST|confirm a fact another member added|Confirming a fact another member added|confirm what other members added/i.test(read(f)));
  check("Companies' rows take their chips from rowGives", /rowGives\(c\.me/.test(read("app/post/ui3/Targets.tsx")) && /<GiveChips gives=\{gives\}/.test(read("app/post/ui3/Targets.tsx")));
  check("My Network's rows take their chips from personGives", /personGives\(me/.test(read("app/post/ui3/Network.tsx")));
  check("every person avatar on My Network, Companies, Warm Paths, Crystal Ball and the company page opens the card", ["Network", "Targets", "Warm", "Crystal", "company/Top", "company/People"].every((f) => /<PersonBtn /.test(read(`app/post/ui3/${f}.tsx`)) || (/<RelMap/.test(read(`app/post/ui3/${f}.tsx`)) && /<PersonBtn /.test(read("app/post/ui3/RelMap.tsx")))));
  const card = read("app/post/ui3/PersonCard.tsx");
  check("the card spends only through the record's own unlock (it asks first and offers Undo)", /ui\.unlock\(/.test(card) && !/type: "unlock"/.test(card));
  check("the card never sends by itself: Message on Merlin waits for Send, Gmail opens a draft", /Send on Merlin/.test(card) && /gmailLink\(/.test(card) && !/message\.send"/.test(card));
  check("Enrich with Clay (the shared button, its words) and Connect Clay in Settings are on the card, not only a mark", /<ClayButton f=\{f\}/.test(card) && /Connect Clay in Settings/.test(card));

  // [p1flow] Your profile: Done at the top saves what was changed (as Save does); the title opens as stored or as set-up showed it.
  const sheet = read("app/post/ui.tsx");
  const hunt = read("app/post/Hunt.tsx");
  check("the sheet's top Done can do the form's own Done (onDone), else it closes", /onDone\?: \(\) => void;/.test(sheet) && /aria-label="Done" onClick=\{onDone \?\? onClose\}/.test(sheet));
  check("Your profile's Done saves the changes, and closes as before with none", /onDone=\{\(\) => void \(dirty \? save\(\) : onClose\(\)\)\}/.test(hunt) && /const dirty = t\.trim\(\) !== title\.trim\(\)/.test(hunt));
  check("Your title opens with the stored title, else the one set-up showed (never empty after onboarding, so Save never wipes it)", /title=\{me\.title \|\| \(me\.onboarded && me\.function \? `Fractional \$\{namedFn\(me\.function\) \?\? me\.function\}` : ""\)\}/.test(read("app/post/TradingPost.tsx")));
  const AU = await import("../app/onboard/audit.ts");
  check("set-up saves the title it shows: theirs, else Fractional <function>", AU.shownTitle({ title: "", fn: "Sales" }) === "Fractional Sales" && AU.shownTitle({ title: "Fractional CRO", fn: "Sales" }) === "Fractional CRO" && AU.shownTitle({ title: "", fn: null }) === "" && /shownTitle\(pr\) && !realTitle\(me\.title\) \? \{ title: shownTitle\(pr\) \}/.test(read("app/onboard/audit.ts")) && /<strong>\{shownTitle\(pr\)\}<\/strong>/.test(read("app/onboard/AutoSetup.tsx")));
  // The You won sheet: the deal's saved monthly value, not a placeholder; the heading keeps whole words.
  const won = read("app/post/WonSheet.tsx");
  check("You won: the rate starts at the deal's saved monthly value, and no 9000 placeholder", /useState\(w \? rateText\(w\.rate\) : (?:rec\.once \|\| )?rec\.value \? String\((?:rec\.once \?\? )?rec\.value\) : ""\)/.test(won) && !/"9000"/.test(won));
  check("You won: the heading wraps by whole words beside Done, never one word a line", /\.pl-won-sheet \.tp-sheet-title \{[^}]*min-width: min\(14em/.test(read("app/post/pipeline.css")));
  // Owner audit (2026-12-02): a decider whose name is locked is "whoever decides", never "Write to Their".
  const UM = await import("../app/post/ui3/model.ts");
  check("the company page's button to a locked decider says Write to whoever decides", UM.writeToWords({ label: "Their decision maker", locked: true }) === "Write to whoever decides" && UM.writeToWords({ label: "Their CFO" }) === "Write to whoever decides");
  check("a named decider is written to by first name", UM.writeToWords({ label: "Dana Whitfield" }) === "Write to Dana");
  const { readFileSync: rf } = await import("node:fs");
  const ways = rf("lib/paths/ways.ts", "utf8");
  check("the note's dialog says To whoever decides, never To Their decision maker", /first: "whoever decides", phrase: "whoever decides"/.test(ways) && /to: t\.startsWith\("whoever"\) \? t : T0/.test(ways));
  // Owner beta notes 2026-12-04: the company page's top button opens the draft right there, so it says what it does
  // ("Draft a note to Dana", "Draft a note" to whoever decides), the same words as the Draft a note lower down.
  check("the company page's top button is the record's one next step, by first name (\"Write to Dana\", \"Ask Priya\": lib/company/record.ts)", /button: nextStep\.label/.test(rf("app/post/ui3/company/pageModel.ts", "utf8")) && /button: `Write to \$\{firstName/.test(rf("lib/company/record.ts", "utf8")));

  // Phase 2 (p2nav): Your seats has its own place in the sidebar (under Work), and the add sheet names it as the sidebar does.
  {
    const ng = read("app/post/ui3/navGroups.ts");
    const am = read("app/post/AddModal.tsx");
    check("P2.1 Your seats is in Settings, by its page's name (owner, Dec 22, 2026)", /yourseats: "settings"/.test(ng) && /yourseats: "Your seats"/.test(ng));
    check("P2.1 Add what you know says where a seat goes by the same name (no 'your Seats page')", /It goes on Your seats\./.test(am) && !/your Seats page/.test(am));
  }
}

try {
  await main();
} catch (e) {
  failures++;
  console.log(`FAIL the checks threw: ${e instanceof Error ? e.stack : String(e)}`);
}
// Phase 2: Companies is a table to assistive technology; small targets get 44 by 44; phone clipping.
{
  const TG = read("app/post/ui3/Targets.tsx");
  check("Companies: role=table with a label, a header row of columnheaders, rows of cells", /className="m-table tg" role="table" aria-label=/.test(TG) && /className="m-thead" role="row"/.test(TG) && (TG.match(/role="columnheader"/g) ?? []).length === 6 && /className=\{`m-tr\$\{opened \? " tg-opened" : ""\}\$\{flashing \? " row-flash" : ""\}`\} role="row"/.test(TG) && (TG.match(/role="cell"/g) ?? []).length >= 6);
  check("the pipeline table's actions column is a cell too", /className="m-rowact w-racts m-ph-z" role="cell"/.test(read("app/post/ui3/work/pipeline/PipelinePage.tsx")));
  const FX = read("app/post/ui3/fixes.css");
  check("44px targets: links and menus in Work pages, Workflows' checks, names, chips, switches and buttons", /\.ui3 \.w3 \.w-link::after \{ content: ""; position: absolute; inset: min\(0px, calc\(50% - 22px\)\); \}/.test(FX) && /\.ui3 \.w3 \.m-more::after \{ content: ""; position: absolute; inset: min\(0px, calc\(50% - 22px\)\); \}/.test(FX) && /\.ui3 \.w3-wf button\.al-check, \.ui3 \.w3-wf button\.al-check\.on \{ width: 44px; height: 44px;/.test(FX) && /\.ui3 \.w3-wf \.al-name \{ min-height: 44px;/.test(FX) && /min-height: 44px; \}/.test(FX));
  check("Workflows' trigger words wrap instead of being cut", /\.ui3 \.w3-wf \.al-trig, \.ui3 \.w3-wf \.al-trig-b \{ white-space: normal;/.test(FX));
  check("phones: Targets' quick filters and the credits tabs wrap; the breadcrumb keeps the page's name", /\.m-fchips\.tg-qf \{ flex-wrap: wrap;/.test(FX) && /\.ui3 \.m-crumb b \{ flex: 0 1 auto; min-width: min\(9em, 100%\); \}/.test(FX) && /\.cnu-tabs \{\s*flex-wrap: wrap;\s*overflow: visible;/.test(read("app/post/credits/credits.css")));
  // Owner audit 2026-12-03: the credit rules on Fractionals sit behind one How credits work link, so the invite
  // button carries the full rule as its title and How credits work says it, never a chip beside the button.
  check("the invite button on Fractionals keeps the full rule on hover and in How credits work (never a bare +10)", /onClick=\{\(\) => setInvite\(true\)\} title=\{INVITE_EARN_RULE\}>/.test(read("app/post/ui3/work/community/FractionalsView.tsx")) && /<li>Invite a fractional\. \{INVITE_EARN_RULE\}<\/li>/.test(read("app/post/ui3/work/community/pieces.tsx")) && !/\+\{REFERRAL_BONUS\} credits/.test(read("app/post/ui3/work/community/FractionalsView.tsx")));
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
