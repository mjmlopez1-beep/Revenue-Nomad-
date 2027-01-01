/**
 * Blind confirms (owner rule, Dec 16, 2026): confirming earns a credit only BLIND, before the member can see the value.
 *
 *   1. A person's email or phone the member can see (bought, Pro, proven, any reason) is never confirmed: the server
 *      refuses Confirm on it, the cell carries no `pay`, and the card shows no Confirm.
 *   2. Before it shows, "Have their email?" (perform "proveContact"): the member types it. A match (an email without case
 *      or spaces, a phone by its digits) earns 1 credit under the confirm rules and the value shows. A miss earns nothing,
 *      shows nothing, says nothing about Merlin's value, and is saved for an admin to check. PROVE_TRIES misses a person a day.
 *   3. A fact the member paid credits to see (a company unlock, a bought fact) earns nothing on Confirm. A fact that was
 *      free to see still pays, as before.
 *   4. Every path goes through perform (the app, the connector and workflows), and no connector tool confirms a fact.
 *
 *   npx tsx scripts/test-blind-confirm.mts      exits 1 on any failure
 *
 * In process, on a made-up seed in a temporary data dir, billing live with made-up Stripe settings, fetch replaced.
 * Every person and company here is made up.
 */
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-blind-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();
const monthAgo = (n: number) => {
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};
const EMAIL = "wren.kestle@quarrylane.example";
const PHONE = "+1 (555) 010-4477";
const member = (id: string, name: string) => ({ id, name, email: `${id.slice(4)}.blind@example.com`, title: "Fractional CRO", token: `tok-${id.slice(4)}-blind` });
const members = [member("mem_aut", "Ada Author"), member("mem_bli", "Bo Blind"), member("mem_unl", "Cy Unlocker"), member("mem_pro", "Dee Pro"), member("mem_gue", "Gil Guesser"), member("mem_adm", "Ari Admin")];
const co = (id: string, name: string) => ({ id, fields: { name, website: `${name.split(" ")[0].toLowerCase()}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } });
const companies = [co("c_x", "Quarrylane Tools"), co("c_y", "Rookwood Labs"), co("c_z", "Saltmarsh Data")];
const engagements = companies.map((c) => ({ id: `e_${c.id.slice(2)}`, companyId: c.id, verified: false, fields: { source: "Member success story", function: "Sales", type: "Fractional", start: monthAgo(6), status: "Active", end: "Ongoing" } }));
const contacts = [{ id: "p_x", companyId: "c_x", engagementId: null, source: "Member", fields: { name: "Wren Kestle", title: "CEO", relationship: "Decision maker" } }];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements, contacts }));
const fact = (value: string) => ({ value, by: "mem_aut", at: iso(-10 * DAY), status: "live" });
const ended = { trialStartedAt: iso(-40 * DAY), trialEndsAt: iso(-19 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: { "p_x.email": fact(EMAIL), "p_x.phone": fact(PHONE), "e_x.role": fact("Fractional VP Sales"), "e_y.role": fact("Fractional CRO") },
    // Bo, Gil and Dee see Quarrylane (and Rookwood) open without paying for it (an open from before): only Cy pays.
    unlocks: { "c_x.identity": ["mem_bli", "mem_gue", "mem_pro"], "c_y.identity": ["mem_bli"] },
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-3_600_000)])),
    profiles: Object.fromEntries(members.map((m) => [m.id, { function: "Sales", title: m.title, onboarded: true }])),
    billing: {
      members: {
        mem_aut: ended,
        mem_bli: ended,
        mem_unl: ended,
        mem_gue: ended,
        mem_adm: ended,
        mem_pro: { trialStartedAt: iso(-130 * DAY), trialEndsAt: iso(-109 * DAY), proUntil: iso(20 * DAY), interval: "month", paidSince: iso(-100 * DAY), subscriptionId: "sub_pro_blind" },
      },
      events: [],
      payments: [],
      ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 9).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_blind",
  STRIPE_WEBHOOK_SECRET: "whsec_test_blind",
  STRIPE_PRICE_MONTH: "price_month_blind",
  STRIPE_PRICE_YEAR: "price_year_blind",
  RN_ADMIN_EMAILS: "adm.blind@example.com",
});
for (const k of ["RN_FREE_COMPANY", "RN_CLAY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};

async function main() {
  const T = await import("../lib/table.ts");
  const W = await import("../lib/confirmWords.ts");
  const PM = await import("../app/post/ui3/personModel.ts");
  const pub = T.tableInternals.pubId;
  const BASE = "https://post.example.com";
  const tok = (id: string) => `tok-${id.slice(4)}-blind`;
  const act = (id: string, a: Record<string, unknown>) => T.perform(tok(id), a as never, BASE);
  const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
  const view = (id: string) => T.buildView(tok(id), { asMember: true, fresh: true });
  const credits = async (id: string) => (await view(id)).me.credits;
  const person = async (id: string) => (await view(id)).companies.find((c) => c.id === pub("c_x"))?.people.find((p) => p.id === pub("p_x")) ?? null;
  const seat = async (id: string, e: string, c: string) => (await view(id)).companies.find((x) => x.id === pub(c))?.engagements.find((x) => x.id === pub(e)) ?? null;
  const state = () => JSON.parse(readFileSync(path.join(dir, readdirSync(dir).find((f) => f === "intel.json")!), "utf8"));
  const P = pub("p_x");
  const email = { entity: "contact", id: P, field: "email" };
  const phone = { entity: "contact", id: P, field: "phone" };
  const me = (await view("mem_bli")).me;

  /* ---------- 1. unlock, then confirm: earns 0 ---------- */
  await act("mem_unl", { type: "unlock", entity: "company", id: pub("c_z"), field: "identity" });
  const c0 = await credits("mem_unl");
  const u = await act("mem_unl", { type: "unlock", entity: "company", id: pub("c_x"), field: "identity" }).catch((e: Error) => ({ message: e.message }));
  const c1 = await credits("mem_unl");
  check("1 Cy pays credits to open Quarrylane (a company unlock)", c1 < c0, { c0, c1, u });
  await act("mem_unl", { type: "unlock", ...email });
  const c2 = await credits("mem_unl");
  const cyP = await person("mem_unl");
  check("1 Cy unlocked the email for 3 credits and sees it", c2 === c1 - 3 && cyP?.cells.email?.s === "value" && cyP.cells.email.v === EMAIL, { c1, c2, cell: cyP?.cells.email });
  check("1 the email Cy sees carries no confirm credit", cyP?.cells.email?.s === "value" && !cyP.cells.email.pay);
  const cyRef = await refused(act("mem_unl", { type: "verify", ...email }));
  check("1 unlock then confirm is refused for an email, in words", cyRef === W.CONTACT_SEEN_SAY.email, cyRef);
  check("1 unlock then confirm earned 0", (await credits("mem_unl")) === c2);
  const cyCard = PM.cardOf({ me: (await view("mem_unl")).me, co: { id: pub("c_x"), words: "Quarrylane Tools", locked: false }, p: cyP });
  check("1 the card shows Cy's email with no Confirm", cyCard.email.k === "value" && !("confirm" in cyCard.email && cyCard.email.confirm), cyCard.email);

  /* ---------- 3. a fact Cy paid credits to see (the company unlock) earns 0 on Confirm ---------- */
  const cySeat = await seat("mem_unl", "e_x", "c_x");
  check("3 Cy sees the role at the company Cy paid to open, with no confirm credit", cySeat?.cells.role?.s === "value" && !cySeat.cells.role.pay, cySeat?.cells.role);
  const before3 = await credits("mem_unl");
  const v3 = await act("mem_unl", { type: "verify", entity: "engagement", id: pub("e_x"), field: "role" });
  check("3 Cy's confirm of a company-unlock fact earns 0", (await credits("mem_unl")) === before3 && !/earned 1 credit/.test(v3.message), v3.message);
  check("3 no paid confirmation line for Cy", !state().ledger.some((l: { memberId: string; reason: string; delta: number }) => l.memberId === "mem_unl" && l.reason === "verify" && l.delta > 0));
  // A fact that was free to see still pays (as today): Bo opened Quarrylane without paying for it.
  const boSeat = await seat("mem_bli", "e_x", "c_x");
  check("3 Bo, who paid nothing to see it, is offered the confirm credit", boSeat?.cells.role?.s === "value" && boSeat.cells.role.pay === true, boSeat?.cells.role);
  const before3b = await credits("mem_bli");
  await act("mem_bli", { type: "verify", entity: "engagement", id: pub("e_x"), field: "role" });
  check("3 Bo's confirm of a fact free to see still earns 1", (await credits("mem_bli")) === before3b + 1);

  /* ---------- 2. blind: a miss earns 0 and shows nothing; a match earns 1 and shows it ---------- */
  const boP = await person("mem_bli");
  check("2 Bo's email is hidden and offers Have their email? with a credit", boP?.cells.email?.s === "locked" && boP.cells.email.prove === "credit" && !("v" in boP.cells.email), boP?.cells.email);
  const boCard = PM.cardOf({ me: (await view("mem_bli")).me, co: { id: pub("c_x"), words: "Quarrylane Tools", locked: false }, p: boP });
  const boState = PM.contactState(boCard, "email");
  check("2 the hidden-email card reads Have their email?, with no extra line", PM.contactHead(boState) === "Have their email?" && PM.contactSub(boState, "Wren") === "", { head: PM.contactHead(boState), sub: PM.contactSub(boState, "Wren") });
  const b0 = await credits("mem_bli");
  const miss = await act("mem_bli", { type: "proveContact", id: P, field: "email", value: "wren@quarrylane.example" });
  check("2 a miss says Saved, and nothing about Merlin's email", miss.message.startsWith(W.PROVE_MISS_SAY) && !miss.message.includes(EMAIL) && !JSON.stringify(miss).includes(EMAIL), miss);
  check("2 a miss earns 0", (await credits("mem_bli")) === b0);
  const afterMiss = await person("mem_bli");
  check("2 a miss reveals nothing: the email stays hidden", afterMiss?.cells.email?.s === "locked" && !JSON.stringify(afterMiss.cells).includes(EMAIL), afterMiss?.cells.email);
  const row = state().proves?.find((r: { memberId: string; hit: boolean }) => r.memberId === "mem_bli" && !r.hit);
  check("2 the miss is saved for an admin to check, as typed", row?.status === "open" && row.value === "wren@quarrylane.example" && row.ref === "p_x.email", row);
  const adm = await T.buildView("tok-adm-blind", { asMember: false, fresh: true });
  const chk = adm.admin?.proveChecks ?? [];
  check("2 the admin sees the try to check, with what is on file", chk.length === 1 && chk[0].typed === "wren@quarrylane.example" && chk[0].onFile === EMAIL && chk[0].field === "email", chk);
  const hit = await act("mem_bli", { type: "proveContact", id: P, field: "email", value: `  ${EMAIL.toUpperCase()} ` });
  check("2 a match (any case, spaces) says it matches and earns 1", /^That matches\./.test(hit.message) && (await credits("mem_bli")) === b0 + 1, hit.message);
  const boShown = await person("mem_bli");
  check("2 a match shows the email", boShown?.cells.email?.s === "value" && boShown.cells.email.v === EMAIL, boShown?.cells.email);
  check("2 a match spends nothing and is never a paid unlock", !state().ledger.some((l: { memberId: string; reason: string; ref: string }) => l.memberId === "mem_bli" && l.reason === "unlock" && l.ref === "p_x.email"));
  check("2 its credit is a confirmation's (reason verify, so the 90-day take-back reads it)", state().ledger.some((l: { memberId: string; reason: string; ref: string; delta: number }) => l.memberId === "mem_bli" && l.reason === "verify" && l.ref === "p_x.email" && l.delta === 1));
  check("2 once shown, Confirm on it is refused", (await refused(act("mem_bli", { type: "verify", ...email }))) === W.CONTACT_SEEN_SAY.email);
  check("2 once shown, a second try is refused too", (await refused(act("mem_bli", { type: "proveContact", id: P, field: "email", value: EMAIL }))) === W.CONTACT_SEEN_SAY.email);
  const ph = await act("mem_bli", { type: "proveContact", id: P, field: "phone", value: "555.010.4477" });
  check("2 a phone matches by its digits, with or without the leading 1, and earns 1", /^That matches\./.test(ph.message) && (await credits("mem_bli")) === b0 + 2, ph.message);
  check("2 a malformed entry is refused and never counts as a try", (await refused(act("mem_gue", { type: "proveContact", id: P, field: "email", value: "not an email" }))) !== null && !(state().proves ?? []).some((r: { memberId: string }) => r.memberId === "mem_gue"));

  /* ---------- guess limit ---------- */
  const g0 = await credits("mem_gue");
  for (const n of ["555 010 0001", "555 010 0002", "555 010 0003"]) await act("mem_gue", { type: "proveContact", id: P, field: "phone", value: n });
  const lim = await refused(act("mem_gue", { type: "proveContact", id: P, field: "phone", value: PHONE }));
  check(`guess limit: after ${W.PROVE_TRIES} misses on one person, even the right phone is refused`, lim === W.PROVE_LIMIT_SAY, lim);
  const gP = await person("mem_gue");
  check("guess limit: nothing earned, nothing shown", (await credits("mem_gue")) === g0 && gP?.cells.phone?.s === "locked", gP?.cells.phone);
  const gE = await act("mem_gue", { type: "proveContact", id: P, field: "email", value: EMAIL });
  check("guess limit: per field, so Gil's email can still be proven", /^That matches\./.test(gE.message));

  /* ---------- Pro: seeing an email can't confirm it ---------- */
  const dP = await person("mem_pro");
  check("Pro: Dee's email is hidden until opened, and can be proven", dP?.cells.email?.s === "locked" && !!dP.cells.email.prove, dP?.cells.email);
  await act("mem_pro", { type: "unlock", ...phone });
  const d0 = await credits("mem_pro");
  const dShown = await person("mem_pro");
  check("Pro: Dee sees the phone, with no confirm credit", dShown?.cells.phone?.s === "value" && !dShown.cells.phone.pay, dShown?.cells.phone);
  check("Pro: Dee's confirm of the phone is refused", (await refused(act("mem_pro", { type: "verify", ...phone }))) === W.CONTACT_SEEN_SAY.phone);
  check("Pro: and earns 0", (await credits("mem_pro")) === d0);

  /* ---------- the server owns it: the connector and workflows go through perform; no tool confirms ---------- */
  const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
  const mcp = ["lib/mcp/tools.ts", "lib/mcp/agentTools.ts", "lib/mcp/jobs.ts", "lib/mcp/server.ts"].map(src).join("\n");
  check("connector: no tool sends a verify (confirm) action", !/type:\s*"verify"/.test(mcp));
  check("connector: the instructions say confirming earns only blind", /Confirming earns only before the member can see the value/.test(src("lib/mcp/server.ts")));
  check("words: no em dash in the new words", !/—/.test(src("lib/confirmWords.ts")));
  const pc = src("app/post/ui3/PersonCard.tsx");
  const prove = pc.slice(pc.indexOf("function ProveIt"), pc.indexOf("/** \"Add the company's website\""));
  check("words: the hidden-email card's buttons are 2 to 4 words, with the +1 credit coin where a match earns", /earnMark\(earnAmt\("credit"\), "Add it"\)/.test(prove) && />\s*Check it\s*</.test(prove) && /className="add"[^\n]*\n\s*\+ Add it\n\s*<Plus n=\{earns \? earnAmt\("credit"\)\?\.credits : 0\} \/>/.test(prove), prove.slice(0, 300));
  void me;

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
