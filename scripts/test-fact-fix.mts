/**
 * Checks of fixing a company fact (lib/table.ts perform "fix" and "pickFix"), in process on a made-up seed in a
 * temporary data folder, so nothing leaves the machine.
 *
 *   npx tsx scripts/test-fact-fix.mts      exits 1 on any failure
 *
 * Covered: a fix shows for the member who made it right away (their view, every company record) and nobody else;
 * every other member sees the fact as it is with the fix to pick ("Which is right?"); neither the fixer nor the
 * member who added the fact can pick; the first other member to pick settles it: picking the fix makes it the value
 * for everyone, the fixer earns 1 then (never before), the member who picked earns 1, and the member who added the
 * old value loses its credit when it was earned within 90 days (kept when older); picking the fact as it is keeps it
 * and the fixer earns nothing; a settled fix can't be picked again; 5 fixes a UTC day, the 6th refused with its
 * plain words, changing your own fix not counted; a fixer changing their fix, and taking it back; the credit history
 * lines; the company lock unchanged: a locked company's website and HQ can't be fixed, and no fix leaks through its
 * HQ region; Nobody's shared table never carries a fix; the copy has no em dashes.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-factfix-"));
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const member = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
const seed = {
  builtAt: ago(2),
  members: [
    { id: "m0", name: "Ari Admin", email: "admin-qa@example.com", title: "Founder", token: "tok-m0" },
    member("m1", "Ada Adder", "Fractional CRO"),
    member("m2", "Finn Fixer", "Fractional VP Sales"),
    member("m3", "Aggie Agree", "Fractional CMO"),
    member("m4", "Otto Other", "Fractional CFO"),
    member("m5", "Lena Limit", "Fractional COO"),
    member("m6", "Fran Free", "Fractional CTO"),
  ],
  companies: [
    { id: "c_acme", fields: { name: "Acmewidget Health Software", website: "acmewidget.example", employees: "51-200", hq: "Austin, TX" } },
    { id: "c_old", fields: { name: "Oldfield Systems", website: "oldfield.example" } },
    { id: "c_keep", fields: { name: "Keepwell Labs", website: "keepwell.example", industry: "Freight & Trucking", revenue: "$1M–$5M" } },
    { id: "c_many", fields: { name: "Manyfacts Inc", website: "manyfacts.example", industry: "Retail", employees: "11-50", revenue: "$1M–$5M", motion: "Inside sales", ownership: "Founder-owned", customerSize: "SMB" } },
    { id: "c_lock", fields: { name: "Lockbox Analytics", website: "lockbox.example", hq: "Denver, CO", industry: "Data & Analytics" } },
  ],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// Oldfield's industry was added by Ada 100 days ago (past the 90-day rule), with the credit it earned then.
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], unlocks: {}, verifications: {}, members: [], profiles: {}, follows: {},
    referralPaid: [], reportLog: [], held: [], benchRates: [], signals: [], notMine: {}, seen: {},
    scan: { lastRunAt: null, sources: [], roles: {} }, digest: { lastSentAt: null, sent: 0, members: {} }, flags: {},
    values: { "c_old.industry": { value: "Health Care", by: "m1", at: ago(100), status: "live" } },
    ledger: [{ memberId: "m1", delta: 1, reason: "fill", ref: "c_old.industry", at: ago(100) }],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "admin-qa@example.com", RN_LOGO_LOOKUP: "off" });
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_SCAN", "RN_BILLING", "STRIPE_SECRET_KEY"]) delete process.env[k];

const table = await import("../lib/table");
const { FIX_LIMIT_SAY, FIX_DAILY_MAX, fixable } = await import("../lib/tableFields");

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const stateOnDisk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
const refused = async (tok: string, a: Parameters<typeof table.perform>[1]): Promise<string> => {
  try {
    await table.perform(tok, a);
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const view = (id: string) => table.buildView(`tok-${id}`);
const credits = async (id: string) => (await view(id)).me!.credits;
/** Each company's public id, read from an admin's view (an admin sees every name). */
const idByName = new Map<string, string>();
{
  const v = await table.buildView("tok-m0");
  for (const c of seed.companies) {
    const rec = v.companies.find((x) => x.name === c.fields.name);
    if (rec) idByName.set(c.id, rec.id);
  }
  check("every made-up company is in the view", seed.companies.every((c) => idByName.has(c.id)), [...idByName.keys()]);
}
const id = (k: string) => idByName.get(k)!;
const cellOf = async (who: string, co: string, field: string) => (await view(who)).companies.find((c) => c.id === id(co))?.cells[field];
const T = (co: string, field: string) => ({ entity: "company" as const, id: id(co), field });

// Each member opens the companies they work on (2 credits each): the company lock is checked on its own below.
for (const who of ["m1", "m2", "m3", "m4", "m5"]) for (const co of ["c_acme", "c_old", "c_keep", "c_many"]) {
  const r = await refused(`tok-${who}`, { type: "unlock", entity: "company", id: id(co), field: "identity" });
  if (r && !/already/i.test(r)) console.log(`      ${who} ${co}: ${r}`);
}
await table.perform("tok-m6", { type: "unlock", entity: "company", id: id("c_many"), field: "identity" });
check("company facts take a fix, a company's name and About don't, nor a seat's", fixable("company", "industry") && fixable("company", "website") && fixable("company", "hq") && !fixable("company", "name") && !fixable("company", "about") && !fixable("engagement", "function"));

/* ---------- a fix, visible to its maker only ---------- */
console.log("\nA fix shows for its maker only");
// Ada adds the industry (she earns 1). The company is a software company that sells to health care, so Finn fixes it.
const c1a = await credits("m1");
await table.perform("tok-m1", { type: "fill", ...T("c_acme", "industry"), value: "Health Care" });
eq("the adder earned 1 for adding it", (await credits("m1")) - c1a, 1);
const c2a = await credits("m2");
const fixed = await table.perform("tok-m2", { type: "fix", ...T("c_acme", "industry"), value: "SaaS" });
check("the fix says what happens next", /^Fixed the industry\. You see SaaS now\. Everyone else sees it once one more member agrees, and you earn 1 credit then\.$/.test(fixed.message ?? ""), fixed.message);
eq("  and its answer carries the fixer's cell", fixed.cells?.[0]?.cell, { s: "value", v: "SaaS", ver: 0, fix: { v: "SaaS", mine: true, was: "Health Care" } });
eq("the fixer sees the fix in their own view", await cellOf("m2", "c_acme", "industry"), { s: "value", v: "SaaS", ver: 0, fix: { v: "SaaS", mine: true, was: "Health Care" } });
eq("  and in the full view built whole (every page)", (await table.buildView("tok-m2", { fresh: true })).companies.find((c) => c.id === id("c_acme"))?.cells.industry, { s: "value", v: "SaaS", ver: 0, fix: { v: "SaaS", mine: true, was: "Health Care" } });
eq("a fix earns nothing before a second member agrees", (await credits("m2")) - c2a, 0);
const other = await cellOf("m4", "c_acme", "industry");
check("another member sees the old value, with the fix to pick", other?.s === "value" && other.v === "Health Care" && JSON.stringify(other.fix) === JSON.stringify({ v: "SaaS" }), other);
const adderCell = await cellOf("m1", "c_acme", "industry");
check("the adder sees their own value, with the fix beside it", adderCell?.s === "value" && adderCell.v === "Health Care" && !!adderCell.mine && adderCell.fix?.v === "SaaS" && !adderCell.fix.mine, adderCell);
eq("the stored value is unchanged", stateOnDisk().values["c_acme.industry"].value, "Health Care");
check("Nobody's shared table never carries it", !JSON.stringify((await table.buildView(null)).companies ?? []).includes("SaaS"));

/* ---------- who can't pick ---------- */
console.log("\nWho can't pick");
eq("the fixer can't agree with their own fix", await refused("tok-m2", { type: "pickFix", ...T("c_acme", "industry"), pick: "fix" }), "You fixed this one, so another member has to agree.");
eq("the adder can't pick on their own fact", await refused("tok-m1", { type: "pickFix", ...T("c_acme", "industry"), pick: "old" }), "You added this one, so another member has to pick.");
eq("nobody else can put in a second fix while one waits", await refused("tok-m4", { type: "fix", ...T("c_acme", "industry"), value: "Fintech" }), "Another member already fixed this. Pick which one is right.");
// Ada fixes two facts from Merlin's records (for the checks below): not hers, so each is a fix.
eq("a fact on file from Merlin's records takes a fix", [await refused("tok-m1", { type: "fix", ...T("c_keep", "industry"), value: "Retail" }), await refused("tok-m1", { type: "fix", ...T("c_acme", "employees"), value: "201-500" })], ["", ""]);
await table.perform("tok-m1", { type: "fill", ...T("c_old", "employees"), value: "11-50" });
eq("  their own fact is refused with Edit it", await refused("tok-m1", { type: "fix", ...T("c_old", "employees"), value: "51-200" }), "You added this one. Edit it instead.");
eq("a value the same as now is a Confirm", await refused("tok-m4", { type: "fix", ...T("c_old", "employees"), value: "11-50" }), "That's what it says already. If it's right, tap This is right.");

/* ---------- agreeing flips it for everyone ---------- */
console.log("\nA second member agrees");
const [b1, b2, b3] = [await credits("m1"), await credits("m2"), await credits("m3")];
const agreed = await table.perform("tok-m3", { type: "pickFix", ...T("c_acme", "industry"), pick: "fix" });
eq("the picker is told it changed for everyone, and what they earned", agreed.message, "Thanks. The industry reads SaaS for everyone now. You earned 1 credit.");
for (const who of ["m1", "m2", "m3", "m4"]) {
  const c = await cellOf(who, "c_acme", "industry");
  check(`  ${who} sees SaaS, with no fix waiting`, c?.s === "value" && c.v === "SaaS" && !c.fix, c);
}
const st1 = stateOnDisk();
eq("the fix is the value, in the fixer's name", [st1.values["c_acme.industry"].value, st1.values["c_acme.industry"].by], ["SaaS", "m2"]);
eq("credits: the adder -1 (within 90 days), the fixer +1, the picker +1", [(await credits("m1")) - b1, (await credits("m2")) - b2, (await credits("m3")) - b3], [-1, 1, 1]);
check("  the fixer's credit is a fact's (taken back if theirs is removed later)", st1.ledger.some((l: { memberId: string; reason: string; ref: string; why?: string; delta: number }) => l.memberId === "m2" && l.reason === "fill" && l.ref === "c_acme.industry" && l.why === "fixed" && l.delta === 1));
const hist2 = (await view("m2")).ledger.find((l) => /^Fixed /.test(l.reason));
const hist1 = (await view("m1")).ledger.find((l) => /^Credit taken back: members fixed/.test(l.reason));
check("credit history: the fixer's line", !!hist2 && hist2.reason === "Fixed the industry" && hist2.delta === 1, hist2);
check("credit history: the adder's line", !!hist1 && hist1.reason === "Credit taken back: members fixed the industry" && hist1.delta === -1, hist1);
eq("a settled fix can't be picked again", await refused("tok-m4", { type: "pickFix", ...T("c_acme", "industry"), pick: "old" }), "That fix is settled already. Refresh to see what it says now.");

console.log("\nPast the 90-day rule, the adder keeps their credit");
await table.perform("tok-m2", { type: "fix", ...T("c_old", "industry"), value: "SaaS" });
const o1 = await credits("m1");
await table.perform("tok-m4", { type: "pickFix", ...T("c_old", "industry"), pick: "fix" });
eq("the adder of a fact from 100 days ago loses nothing", (await credits("m1")) - o1, 0);
eq("  and the fix is the value", stateOnDisk().values["c_old.industry"].value, "SaaS");

/* ---------- picking the fact as it is ---------- */
console.log("\nPicking the fact as it is");
// Ada's fix at Keepwell (Freight & Trucking to Retail): Otto picks Freight & Trucking.
const [k1, k4] = [await credits("m1"), await credits("m4")];
const kept = await table.perform("tok-m4", { type: "pickFix", ...T("c_keep", "industry"), pick: "old" });
eq("the picker is told it stays", kept.message, "Thanks. The industry stays Freight & Trucking. You earned 1 credit.");
const keptCell = await cellOf("m1", "c_keep", "industry");
check("the fixer sees the fact as it is again, with no fix", keptCell?.s === "value" && keptCell.v === "Freight & Trucking" && !keptCell.fix, keptCell);
eq("the fixer earns nothing, the picker 1", [(await credits("m1")) - k1, (await credits("m4")) - k4], [0, 1]);
check("  and the pick counts as a confirmation", (stateOnDisk().verifications["c_keep.industry"] ?? []).includes("m4"));

/* ---------- changing and taking back your own fix ---------- */
console.log("\nChanging your own fix");
// Ada's fix of Acmewidget's employees (51-200 to 201-500) waits.
const chg = await table.perform("tok-m1", { type: "fix", ...T("c_acme", "employees"), value: "501-1,000" });
check("the fixer changes their fix", /^Changed your fix\. You see 501–1,000 now\./.test(chg.message ?? ""), chg.message);
eq("  everyone else still sees the old value", (await cellOf("m4", "c_acme", "employees")) as unknown, { s: "value", v: "51–200", mine: false, ver: 0, iv: false, from: "records", fix: { v: "501–1,000" } });
const back = await table.perform("tok-m1", { type: "fix", ...T("c_acme", "employees"), value: "51-200" });
eq("the fact's own value takes the fix back", back.message, "Your fix is taken back. The employee count reads 51–200 again.");
check("  and nobody sees a fix there now", !(await cellOf("m4", "c_acme", "employees") as { fix?: unknown })?.fix);

/* ---------- the quiet daily limit ---------- */
console.log("\nFive fixes a day");
const opts = await import("../lib/tableFields");
/** A value on the field's list other than these (what is on file, a fix already made). */
const other_ = (field: string, ...not: (string | undefined)[]) => (opts.fieldDef("company", field)!.options ?? []).find((o) => !not.includes(o))!;
const onFile = async (field: string) => {
  const c = await cellOf("m4", "c_many", field);
  return c?.s === "value" ? c.v : undefined;
};
let made = 0;
for (const field of ["industry", "employees", "revenue", "motion", "ownership"]) {
  const r = await refused("tok-m5", { type: "fix", ...T("c_many", field), value: other_(field, await onFile(field)) });
  if (!r) made++;
  else console.log(`      ${field}: ${r}`);
}
eq(`${FIX_DAILY_MAX} fixes in a day go through`, made, FIX_DAILY_MAX);
// Changing one of them again doesn't count as a new fix.
const again = await refused("tok-m5", { type: "fix", ...T("c_many", "industry"), value: other_("industry", await onFile("industry"), other_("industry", await onFile("industry"))) });
eq("  changing your own fix is not a new one", again, "");
const sixth = await refused("tok-m5", { type: "fix", ...T("c_many", "customerSize"), value: other_("customerSize", await onFile("customerSize")) });
eq("the 6th is refused, in plain words", sixth, "You've fixed 5 facts today. You can fix more tomorrow.");
eq("  the words the app shows", FIX_LIMIT_SAY, "You've fixed 5 facts today. You can fix more tomorrow.");
check("  and nothing was saved for it", !(stateOnDisk().fixes?.["c_many.customerSize"]));
check("another member's day is their own", (await refused("tok-m6", { type: "fix", ...T("c_many", "customerSize"), value: other_("customerSize", await onFile("customerSize")) })) === "");

/* ---------- Free: the company lock is unchanged ---------- */
console.log("\nThe company lock is unchanged");
const lockedView = (await view("m6")).companies.find((c) => c.id === id("c_lock"))!;
check("a member who hasn't opened the company sees it locked", !!lockedView.hidden && lockedView.cells.website?.s === "locked", lockedView.cells.website);
eq("  its website can't be fixed", await refused("tok-m6", { type: "fix", ...T("c_lock", "website"), value: "elsewhere.example" }), "There's nothing here to fix. You can only fix a fact you can see.");
eq("  nor its HQ", await refused("tok-m6", { type: "fix", ...T("c_lock", "hq"), value: "Boulder, CO" }), "There's nothing here to fix. You can only fix a fact you can see.");
// Finn opens it and fixes its HQ: the locked member's region says no more than it did.
await table.perform("tok-m2", { type: "unlock", ...T("c_lock", "identity") });
await table.perform("tok-m2", { type: "fix", ...T("c_lock", "hq"), value: "Boulder, CO" });
const hq6 = (await view("m6")).companies.find((c) => c.id === id("c_lock"))!.cells.hq;
eq("  a locked member's HQ is its region, with no fix in it", hq6, { s: "value", v: "CO", mine: false, ver: 0, iv: false, from: "records" });
check("  and nothing in their view names the fix", !JSON.stringify((await view("m6")).companies.find((c) => c.id === id("c_lock"))).includes("Boulder"));
eq("  nor can they pick on it", await refused("tok-m6", { type: "pickFix", ...T("c_lock", "hq"), pick: "fix" }), "There's nothing here to pick. You can only pick on a fact you can see.");
const freeInd = (await view("m6")).companies.find((c) => c.id === id("c_lock"))!.cells.industry;
check("  a free fact at a locked company shows as before", freeInd?.s === "value" && freeInd.v === "Data & Analytics", freeInd);
eq("  unlocking still costs what it did", await (async () => {
  const c0 = await credits("m6");
  await table.perform("tok-m6", { type: "unlock", ...T("c_lock", "identity") });
  return c0 - (await credits("m6"));
})(), 3);
const hqOpen = (await view("m6")).companies.find((c) => c.id === id("c_lock"))!.cells.hq;
check("  once opened, the full HQ with the fix to pick", hqOpen?.s === "value" && hqOpen.v === "Denver, CO" && hqOpen.fix?.v === "Boulder, CO", hqOpen);

/* ---------- the words ---------- */
console.log("\nThe words");
const src = ["lib/tableFields.ts", "app/post/company/sections/Facts.tsx", "app/post/ui3/FactTap.tsx"].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8")).join("\n");
const tableSrc = readFileSync(new URL("../lib/table.ts", import.meta.url), "utf8");
const fixCase = tableSrc.slice(tableSrc.indexOf('case "fix":'), tableSrc.indexOf('case "review": {'));
check("no em dashes in the fix code's words", !/—/.test(fixCase) && !/—/.test(src.slice(src.indexOf("FIX_DAILY_MAX"))));
check("the sheet offers This is right, Fix it and Which is right?", /This is right · /.test(src) && />\s*\{f\.fixMine && !f\.adminFix \? "Change your fix" : "Fix it"\}/.test(src) && /Which is right\?/.test(src));
check("Merlin never says we in it", !/\bwe\b/i.test(fixCase.replace(/\/\/.*$/gm, "")));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
