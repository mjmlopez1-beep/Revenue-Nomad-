/**
 * A fractional's practice email on their own record (lib/practiceEmail.ts, owner, Dec 16, 2026).
 *
 * When a fractional signs up or signs in and the address they use is their practice email (their own
 * firm's domain), it replaces the email on file on their own person record, so the fractional email
 * other members unlock stays current. Never a client email. Checked here:
 *
 *   1. a practice domain replaces the email on their record (a seat they claimed ties them, and the
 *      same person's other seats by the person key); a firm website on file is a strong yes, even
 *      where that firm is on file as a company; their own LinkedIn profile link ties them too
 *   2. a client domain never does: a company where they hold or held a seat (a subdomain too), or any
 *      company on file
 *   3. a personal (free mail) address never does, nor a role mailbox
 *   4. a member tied by nothing but a name never is; an address nothing proved never is
 *   5. the old value is kept in history (admins only, never in a view), the new one marked verified
 *   6. a member who bought the old email sees the new one and is never charged again
 *   7. California and opted-out people are untouched
 *   8. idempotent: a second sign-in changes nothing; logs carry no name, email or domain
 *
 *   npx tsx scripts/test-practice-email.mts      exits 1 on any failure
 *
 * In process, on a made-up seed in a temporary data dir, no network. Every person and company here is made up.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-practice-"));
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}`}`);
}

/* ---------- the made-up seed ---------- */

const co = (id: string, name: string, website: string, hq = "Austin, TX") => ({ id, fields: { name, website, hq, industry: "Software", employees: "51–200" } });
const seat = (id: string, companyId: string, name: string, key: string) => ({
  id,
  companyId,
  holderKey: key,
  holderFrom: "public profile",
  fields: { source: "Seat scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Active", start: "2025-01", operator: name },
});
const LI = (slug: string) => `https://www.linkedin.com/in/${slug}`;

// One person each: [member id, name, email, two companies (the claimed seat's, the other seat's), proven]
const people: { id: string; name: string; email: string; cos: [string, string]; claim: boolean; proven: boolean; hq?: string }[] = [
  { id: "j_pia", name: "Pia Lane", email: "pia@lanepartners.test", cos: ["c_alpha", "c_beta"], claim: true, proven: true },
  { id: "j_cal", name: "Cal Moore", email: "cal@gamma.test", cos: ["c_gamma", "c_delta"], claim: true, proven: true },
  { id: "j_sub", name: "Sid Ubel", email: "sid@mail.kappa.test", cos: ["c_kappa", "c_lambda"], claim: true, proven: true },
  { id: "j_dee", name: "Dee Ash", email: "dee@zeta.test", cos: ["c_eps", "c_eta"], claim: true, proven: true },
  { id: "j_fay", name: "Fay Wolfe", email: "fay@fayworks.test", cos: ["c_theta", "c_iota"], claim: true, proven: true },
  { id: "j_gus", name: "Gus Penn", email: "gus.penn@gmail.com", cos: ["c_mu", "c_nu"], claim: true, proven: true },
  { id: "j_rol", name: "Rol Vance", email: "info@vancegroup.test", cos: ["c_xi", "c_omi"], claim: true, proven: true },
  { id: "j_ned", name: "Ned Norris", email: "ned@norrisgroup.test", cos: ["c_pi", "c_rho"], claim: false, proven: true },
  { id: "j_una", name: "Una Reyes", email: "una@reyesadvisory.test", cos: ["c_sig", "c_tau"], claim: true, proven: false },
  { id: "j_cia", name: "Cia Holt", email: "cia@holtgrowth.test", cos: ["c_ups", "c_phi"], claim: true, proven: true, hq: "San Jose, CA" },
  { id: "j_opt", name: "Opal Tate", email: "opal@tateco.test", cos: ["c_chi", "c_psi"], claim: true, proven: true },
];
const keyOf = (id: string) => `p_${id.slice(2)}00practicekey`;
const OLD = (id: string) => `${id.slice(2)}.old@formerfirm-${id.slice(2)}.test`;

const companies = [
  ...people.flatMap((p) => [co(p.cos[0], `${p.cos[0].slice(2)} Client`, `${p.cos[0].slice(2)}.test`, p.hq), co(p.cos[1], `${p.cos[1].slice(2)} Client`, `${p.cos[1].slice(2)}.test`, p.hq)]),
  // On file, nobody's client here: a company domain one member signs up with.
  co("c_zeta", "Zeta Works", "zeta.test"),
  // Fay's own firm, on file as a company (a firm kept on the table): her firm website on file says it is hers.
  co("c_fw", "Fayworks", "https://www.fayworks.test/"),
  co("c_lia1", "Lark Client", "larkclient.test"),
  co("c_lia2", "Wing Client", "wingclient.test"),
];
const engagements = [
  ...people.flatMap((p) => [seat(`e_${p.id.slice(2)}1`, p.cos[0], p.name, keyOf(p.id)), seat(`e_${p.id.slice(2)}2`, p.cos[1], p.name, keyOf(p.id))]),
  seat("e_lia1", "c_lia1", "Lia Lark", "p_lia00practicekey"),
];
const seed = {
  builtAt: iso(-3),
  members: [
    { id: "m_bo", name: "Bo Buyer", email: "bo-pe@example.com", title: "Fractional CRO", token: "tok-bo-pe" },
    { id: "m_kay", name: "Kay Viewer", email: "kay-pe@example.com", title: "Fractional CMO", token: "tok-kay-pe" },
    { id: "m_admin", name: "Ada Admin", email: "admin-pe@example.com", title: "Founder", token: "tok-admin-pe" },
  ],
  companies,
  engagements,
  contacts: [
    // Lia is on file at a client with her own profile link and an old address: her profile link ties her to it.
    { id: "p_liac", companyId: "c_lia2", engagementId: null, source: "Member", fields: { name: "Lia Lark", title: "Advisor", relationship: "Worked with", linkedin: LI("lia-lark-pe"), email: "lia@larkold.test" } },
  ],
  ownSites: { [keyOf("j_fay")]: { site: "fayworks.test", how: "known site" } },
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const values: Record<string, { value: string; by: string; at: string; status: string; memberId?: string }> = {};
const starterSeats: string[] = [];
for (const p of people) {
  const short = p.id.slice(2);
  // The seat they claimed: the holder's value links to them. Ned never claimed his.
  if (p.claim) values[`e_${short}1.operator`] = { value: p.name, by: p.id, at: iso(-20), status: "live", memberId: p.id };
  // Their other seat: the name from public profiles stands, with an email from the starter set on file.
  values[`p_starter_e_${short}2.email`] = { value: OLD(p.id), by: "starter", at: iso(-30), status: "live" };
  starterSeats.push(`e_${short}2`);
}
values["p_starter_e_lia1.email"] = { value: "lia@larkold.test", by: "starter", at: iso(-30), status: "live" };
values["p_starter_e_lia1.linkedin"] = { value: LI("lia-lark-pe"), by: "starter", at: iso(-30), status: "live" };
starterSeats.push("e_lia1");

writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values,
    starterSeats,
    // Bo opened Beta and the seat's holder before: the email he buys below is 3 credits, as anyone's.
    unlocks: { "c_beta.identity": ["m_bo"], "e_pia2.operator": ["m_bo"] },
    members: [
      ...people.map((p) => ({ id: p.id, name: p.name, email: p.email, title: "Fractional VP Sales", token: `tok-${p.id.slice(2)}-pe`, at: iso(-25), ...(p.proven ? { proven: true } : {}) })),
      { id: "j_lia", name: "Lia Lark", email: "lia@larkpartners.test", title: "Fractional CMO", token: "tok-lia-pe", at: iso(-25), proven: true },
    ],
    seen: { m_bo: iso(-1), m_kay: iso(-1) },
    profiles: {
      m_bo: { function: "Sales", onboarded: true },
      m_kay: { function: "Marketing", onboarded: true },
      j_lia: { function: "Marketing", onboarded: true, linkedin: LI("lia-lark-pe") },
    },
    // Fay's email from her firm's website, found before (the own-sites job).
    ownEmails: { [keyOf("j_fay")]: { email: "fay.wolfe@fayworks-legacy.test", page: "https://fayworks.test/team", at: iso(-40), how: "name match", site: "fayworks.test" } },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 9).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-pe@example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_STARTER", "FIRECRAWL_API_KEY", "RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RESEND_API_KEY", "RN_OWNSITES"]) delete process.env[k];
globalThis.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

/* Every log line the app writes is kept: no name, email or domain may be in one. */
const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map(String).join(" ");
    if (!/^(PASS|FAIL) /.test(line) && !line.startsWith("\n")) logged.push(line);
    orig(...a);
  };
}

const table = await import("../lib/table");
const PE = await import("../lib/practiceEmail");
const types = await import("../lib/starter/types");
const T = table.tableInternals;
const BASE = "https://post.example.com";
const disk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
const flush = async () => {
  await T.mutate(() => {});
  await new Promise((r) => setTimeout(r, 400));
};
const view = (tok: string) => table.buildView(tok, { fresh: true });
type V = Awaited<ReturnType<typeof view>>;
const credits = async (tok: string) => (await view(tok)).me!.credits;
const recOf = (v: V, rawId: string) => {
  const id = T.pubId(rawId);
  for (const c of v.companies) {
    const p = (c.people ?? []).find((x) => x.id === id) ?? c.engagements.flatMap((e) => e.people).find((x) => x.id === id);
    if (p) return p;
  }
  return null;
};
const valueAt = async (k: string) => (await table.loadState()).values[k]?.value ?? null;
const signIn = (id: string, proven = false) => PE.practiceEmailAtSignIn(id, { proven });

/* ---------- the rule, on its own ---------- */
console.log("\nPractice or client (practiceVerdict)");
const onFile = (d: string) => ["zeta.test", "gamma.test"].includes(d);
const verdict = (email: string, clients: string[] = [], firms: string[] = []) => types.practiceVerdict(email, { clients, onFile, firms });
check("their own firm's domain is practice", verdict("ana@anaworks.test") === "practice");
check("free mail is personal", verdict("ana.lee@gmail.com") === "personal" && verdict("ana@yahoo.co.uk") === "personal" && verdict("ana@icloud.com") === "personal");
check("a client's domain (a seat's company) is client, a subdomain too", verdict("ana@acme.test", ["acme.test"]) === "client" && verdict("ana@eu.acme.test", ["acme.test"]) === "client");
check("a company on file is client, a subdomain of one too", verdict("ana@zeta.test") === "client" && verdict("ana@mail.gamma.test") === "client");
check("their firm's website on file is a strong yes over a company on file", verdict("ana@zeta.test", [], ["zeta.test"]) === "practice");
check("  but never over a company where they hold or held a seat", verdict("ana@zeta.test", ["zeta.test"], ["zeta.test"]) === "client");
check("a role mailbox is never theirs", verdict("info@anaworks.test") === "role mailbox");
check("not an address", verdict("ana at anaworks") === "not an address");

/* ---------- a prior buyer: Bo bought Pia's old email ---------- */
console.log("\nA member who bought the old email");
let bo = await view("tok-bo-pe");
const piaRec = recOf(bo, "p_starter_e_pia2");
check("Pia's record on her other seat shows to Bo, the email locked", !!piaRec && piaRec.cells.email?.s === "locked", piaRec?.cells.email);
const boBefore = await credits("tok-bo-pe");
await table.perform("tok-bo-pe", { type: "unlock", entity: "contact", id: piaRec!.id, field: "email" }, BASE);
bo = await view("tok-bo-pe");
check("Bo paid 3 credits and sees the old email", (await credits("tok-bo-pe")) === boBefore - 3 && (recOf(bo, "p_starter_e_pia2")?.cells.email as { v?: string }).v === OLD("j_pia"), recOf(bo, "p_starter_e_pia2")?.cells.email);
const boCredits = await credits("tok-bo-pe");
const boUnlocks = disk().ledger.filter((l: { memberId: string; reason: string }) => l.memberId === "m_bo" && l.reason === "unlock").length;

/* ---------- 1. a practice domain replaces ---------- */
console.log("\n1. A practice domain replaces the email on their own record");
const n1 = await signIn("j_pia");
await flush();
let st = disk();
const pv = st.values["p_starter_e_pia2.email"];
check("Pia's sign-up address replaced the email on her other seat's record (tied by the seat she claimed, then her person key)", n1 === 1 && pv?.value === "pia@lanepartners.test", { n1, pv });
check("  the record keeps its source, so the rules that show it still read it", pv?.by === "starter");
check("  her claimed seat's record had no email: none is added", !st.values["p_starter_e_pia1.email"]);
const nf = await signIn("j_fay");
await flush();
st = disk();
check(
  "Fay: her firm's website on file is a strong yes, though her firm is on file as a company",
  nf === 2 && st.values["p_starter_e_fay2.email"]?.value === "fay@fayworks.test" && st.ownEmails[keyOf("j_fay")]?.email === "fay@fayworks.test",
  { nf, v: st.values["p_starter_e_fay2.email"], own: st.ownEmails[keyOf("j_fay")] },
);
const nl = await signIn("j_lia");
await flush();
st = disk();
check(
  "Lia: her own LinkedIn profile link ties her to her seat holder record and to a person on file with that profile",
  nl === 2 && st.values["p_starter_e_lia1.email"]?.value === "lia@larkpartners.test" && st.values["p_liac.email"]?.value === "lia@larkpartners.test" && st.values["p_liac.email"]?.by === "j_lia",
  { nl, a: st.values["p_starter_e_lia1.email"], b: st.values["p_liac.email"] },
);

/* ---------- 2. a client domain never does ---------- */
console.log("\n2. A client domain never replaces it");
for (const [id, why] of [
  ["j_cal", "Cal: his own seat's company"],
  ["j_sub", "Sid: a subdomain of his own seat's company"],
  ["j_dee", "Dee: a company on file, not hers"],
] as const) {
  const n = await signIn(id, true);
  check(`${why}: nothing written`, n === 0 && (await valueAt(`p_starter_e_${id.slice(2)}2.email`)) === OLD(id));
  check("  and the plan says client", PE.practicePlan(await table.loadSeed(), await table.loadState(), id).verdict === "client");
}

/* ---------- 3. free mail never does ---------- */
console.log("\n3. Personal and role addresses never replace it");
check("Gus (free mail): nothing written, his address stays admin-only", (await signIn("j_gus", true)) === 0 && (await valueAt("p_starter_e_gus2.email")) === OLD("j_gus"));
check("  the plan says personal", PE.practicePlan(await table.loadSeed(), await table.loadState(), "j_gus").verdict === "personal");
check("Rol (a role mailbox at his firm): nothing written", (await signIn("j_rol", true)) === 0 && (await valueAt("p_starter_e_rol2.email")) === OLD("j_rol"));
check("no free-mail address anywhere in the state's values", !JSON.stringify(disk().values).includes("gmail.com"));

/* ---------- 4. untied, unproven ---------- */
console.log("\n4. A member tied by nothing but a name, or an address nothing proved");
check("Ned shares the name on a seat he never claimed: nothing written", (await signIn("j_ned", true)) === 0 && (await valueAt("p_starter_e_ned2.email")) === OLD("j_ned"));
check("  the plan says untied", PE.practicePlan(await table.loadSeed(), await table.loadState(), "j_ned").verdict === "untied");
check("Una's address was never proven (personal link): nothing written", (await signIn("j_una", false)) === 0 && (await valueAt("p_starter_e_una2.email")) === OLD("j_una"));
check("  an emailed link proves it at sign-in: then it is written", (await signIn("j_una", true)) === 1 && (await valueAt("p_starter_e_una2.email")) === "una@reyesadvisory.test");

/* ---------- 5. history kept, marked verified ---------- */
console.log("\n5. The old value is kept, the new one marked verified");
await flush();
st = disk();
const h = st.emailHistory?.["p_starter_e_pia2.email"];
check("the old value is in history, with who it was from and when it was replaced", h?.length === 1 && h[0].value === OLD("j_pia") && h[0].by === "starter" && h[0].member === "j_pia" && !!h[0].until && h[0].why === "practice", h);
check("an own-site email's old value is kept too", st.emailHistory?.[`own:${keyOf("j_fay")}`]?.[0]?.value === "fay.wolfe@fayworks-legacy.test");
check("the new value is marked verified by the member's own sign-up", pv?.self?.memberId === "j_pia" && !!pv?.self?.at && !!st.confirms?.["p_starter_e_pia2.email"]?.at, { self: pv?.self, confirms: st.confirms?.["p_starter_e_pia2.email"] });
const kay = await view("tok-kay-pe");
const bo2 = await view("tok-bo-pe");
check("history is never in a member's view", !JSON.stringify(kay).includes(OLD("j_pia")) && !JSON.stringify(bo2).includes(OLD("j_pia")) && !JSON.stringify(kay).includes("emailHistory"));

/* ---------- 6. the prior buyer is not charged again ---------- */
console.log("\n6. A member who bought the old email");
const boRec = recOf(bo2, "p_starter_e_pia2");
check("Bo sees the new email, no unlock needed", boRec?.cells.email?.s === "value" && (boRec.cells.email as { v?: string }).v === "pia@lanepartners.test", boRec?.cells.email);
check("  and was charged nothing more", (await credits("tok-bo-pe")) === boCredits && disk().ledger.filter((l: { memberId: string; reason: string }) => l.memberId === "m_bo" && l.reason === "unlock").length === boUnlocks);
const kRec = recOf(kay, "p_starter_e_pia2");
check("Kay never bought it: the new email is locked for her, not in her view", (!kRec || kRec.cells.email?.s !== "value") && !JSON.stringify(kay).includes("pia@lanepartners.test"), kRec?.cells.email);

/* ---------- 7. privacy ---------- */
console.log("\n7. California and opted-out people are untouched");
check("Cia (a California company): nothing written", (await signIn("j_cia", true)) === 0 && (await valueAt("p_starter_e_cia2.email")) === OLD("j_cia"));
check("  the plan counts the record as kept", PE.practicePlan(await table.loadSeed(), await table.loadState(), "j_cia").kept === 1);
await table.nameOffByName("Opal Tate", "psi Client");
const optBefore = await valueAt("p_starter_e_opt2.email");
check("Opal (Remove my name at her other seat's company): nothing written", (await signIn("j_opt", true)) === 0 && (await valueAt("p_starter_e_opt2.email")) === optBefore && optBefore !== "opal@tateco.test");

/* ---------- 8. idempotent ---------- */
console.log("\n8. Idempotent");
const again = await Promise.all(["j_pia", "j_fay", "j_lia", "j_una"].map((id) => signIn(id, true)));
await flush();
st = disk();
check("a second sign-in changes nothing", again.every((n) => n === 0), again);
check("  history holds one row each, and the value its first replacement's", st.emailHistory?.["p_starter_e_pia2.email"]?.length === 1 && st.values["p_starter_e_pia2.email"]?.at === pv?.at);

/* ---------- where it runs: the sign-up and sign-in paths, on the server ---------- */
console.log("\nThe sign-up and sign-in paths");
const route = readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "../app/api/table/route.ts"), "utf8");
const names = readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "../app/api/table/names/route.ts"), "utf8");
check(
  "sign-in by link, by code and by the waiting browser, and joining, each run it (a link or code from an email proves the address)",
  route.includes("await practiceAtSignIn(m.id, !!used);") && (route.match(/await practiceAtSignIn\(m\.id, true\);/g) ?? []).length === 2 && route.includes("await practiceAtSignIn(m.id, false);"),
);
check("a seat claimed in the app, and joining or signing in through a claim link, run it", /claimSeat" \|\| action\.type === "foundSeats"\) await practiceAtSignIn/.test(route) && (names.match(/await practiceAtClaim\(/g) ?? []).length === 3);

/* ---------- logs ---------- */
const words = [...people.flatMap((p) => [p.name, p.email, p.email.split("@")[1], OLD(p.id)]), "Lia Lark", "lia@larkpartners.test", "larkpartners.test"];
const leaked = logged.filter((l) => words.some((w) => l.toLowerCase().includes(w.toLowerCase())));
check("logs carry counts only: no name, email or domain", leaked.length === 0, leaked.slice(0, 3));
check("  and say what changed, as a count", logged.some((l) => /^practice email: \d+ records? updated$/.test(l)));

/* ---------- their account's data deleted (owner, Dec 28, 2026) ---------- */
{
  console.log("\nClosing the account takes the address back off (purgeMember)");
  const A = await import("../lib/account");
  const before = await table.loadState();
  const mine = Object.entries(before.values).filter(([, v]) => v.self?.memberId === "j_pia").map(([k]) => k);
  const was = Object.fromEntries(mine.map((k) => [k, before.emailHistory?.[k]?.find((r) => r.member === "j_pia")?.value ?? null]));
  const own = keyOf("j_fay");
  const ownWas = before.emailHistory?.[`own:${own}`]?.[0]?.value;
  check("  Pia's address stands on a record of theirs, and the old one is in history", mine.length > 0 && mine.every((k) => before.values[k].value === "pia@lanepartners.test") && Object.values(was).some(Boolean), was);
  await T.mutate((s: any) => {
    s.closures = { ...(s.closures ?? {}), ...Object.fromEntries(["j_pia", "j_fay"].map((id) => [id, { at: iso(-31), purgeAt: iso(-1), by: "member", restore: "x" }])) };
  });
  await A.purgeDue(Date.now());
  const s = (await table.loadState()) as any;
  check("  gone from every record, and the old one is back where there was one", !JSON.stringify(s.values).includes("pia@lanepartners.test") && mine.every((k) => (s.values[k]?.value ?? null) === was[k] && !s.values[k]?.self), mine.map((k) => s.values[k]));
  check("  the same for an address read from their own website", !!ownWas && s.ownEmails[own].email === ownWas && !s.ownEmails[own].self, s.ownEmails[own]);
  check("  nobody else's address moved", s.values["p_starter_e_lia1.email"].value === "lia@larkpartners.test", s.values["p_starter_e_lia1.email"]);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
