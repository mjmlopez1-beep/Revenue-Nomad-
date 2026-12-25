/**
 * Business model and sales motion in the ideal client (owner beta, 2026-12-03: "PLG to sales and B2B
 * business model on a record. Why wasn't that part of our ideal fit client?"). In process on a made-up
 * seed, nothing leaves the machine. Every company and person here is made up.
 *
 *   npx tsx scripts/test-icp-sells.mts      exits 1 on any failure
 *
 * Covered:
 *  1. Any (nothing picked, or a profile saved before the picks) changes nothing: the same fit, the same
 *     Crystal Ball, no words added to a reason;
 *  2. a B2C-only preference leaves out companies whose record says B2B, and keeps the ones whose record
 *     doesn't say (and a D2C brand, a kind of B2C), in Crystal Ball, the app's fit and the shared rule;
 *  3. onboarding asks both questions in plain words and saves the answers (Any clears them); the
 *     profile editors ask them too;
 *  4. the fit explanation names the matched facts: "fits your ideal client (B2B, PLG and sales)"
 *     in Crystal Ball's reason, the record's count and the connector.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-icpsells-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();

const co = (id: string, name: string, extra: Record<string, string>) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", hq: "Denver, CO", ...extra } });
const role = (c: string, n: number) => ({ id: `e_${c}_open`, companyId: c, verified: false, fields: { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", status: "Open role", posting: `https://${c.slice(2)}.example/jobs/${n}` } });
const COS = {
  c_plgs: { name: "Plumtree Cloud", f: { businessModel: "B2B", motion: "PLG to sales" } },
  c_ent: { name: "Entwhistle Systems", f: { businessModel: "B2B", motion: "Enterprise sales" } },
  c_cons: { name: "Coralbay Apps", f: { businessModel: "B2C", motion: "PLG" } },
  c_brand: { name: "Dapplewood Goods", f: { businessModel: "D2C" } },
  c_unk: { name: "Unmarked Labs", f: {} },
} as const;
const IDS = Object.keys(COS);
const seed = {
  // Two months ago: a role with no day of its own is dated from here, and one listed for more than 180 days is not hiring now.
  builtAt: iso(t0 - 60 * DAY),
  members: [
    { id: "mem_any", name: "Ada Anyfit", email: "ada@any.example", title: "Fractional VP Sales", token: "tok-icps-any" },
    { id: "mem_b2c", name: "Cal Consumer", email: "cal@b2c.example", title: "Fractional VP Sales", token: "tok-icps-b2c" },
    { id: "mem_plg", name: "Pia Productled", email: "pia@plg.example", title: "Fractional VP Sales", token: "tok-icps-plg" },
    { id: "mem_new", name: "Nell Newcomer", email: "nell@new.example", title: "Fractional VP Sales", token: "tok-icps-new" },
  ],
  companies: IDS.map((id) => co(id, COS[id as keyof typeof COS].name, COS[id as keyof typeof COS].f)),
  engagements: IDS.map((id, n) => role(id, n)),
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
// An ideal client saved before the new picks: the four lists only (Any for both).
const OLD = { industries: ["SaaS"], employees: [], revenue: [], countries: [] };
const trial = { trialStartedAt: iso(t0 - 3600_000), trialEndsAt: iso(t0 + 13 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_any: iso(t0 - DAY), mem_b2c: iso(t0 - DAY), mem_plg: iso(t0 - DAY), mem_new: iso(t0 - 3600_000) },
    profiles: {
      mem_any: { function: "Sales", onboarded: true, icp: OLD },
      mem_b2c: { function: "Sales", onboarded: true, icp: { ...OLD, businessModel: ["B2C"] } },
      mem_plg: { function: "Sales", onboarded: true, icp: { ...OLD, businessModel: ["B2B"], motion: ["PLG"] } },
      mem_new: { function: "Sales", onboarded: false },
    },
    billing: { members: { mem_any: trial, mem_b2c: trial, mem_plg: trial, mem_new: trial }, events: [], payments: [], ended: [] },
    radar: { lastRunAt: iso(t0 - 3600_000), lastRunDay: iso(t0).slice(0, 10), members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "icps-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_icps",
  STRIPE_WEBHOOK_SECRET: "whsec_test_icps",
  STRIPE_PRICE_MONTH: "price_month_icps",
  STRIPE_PRICE_YEAR: "price_year_icps",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_SIGNALS", "RN_PATHS", "RESEND_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const BASE = "https://post.example.com";

async function main() {
  const ic = await import("../lib/idealClient");
  const { cleanIcp } = await import("../lib/hunt");
  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const match = await import("../lib/radar/match");
  const model = await import("../app/post/model");
  const u3 = await import("../app/post/ui3/model");
  const P = (id: string) => t.tableInternals.pubId(id);
  const view = (tok: string) => radar.radarView(tok, null, new Date().toISOString(), "30d");
  const ids = (v: { rows: { id: string }[] } | null) => (v?.rows ?? []).map((r) => r.id).sort();
  const pubs = (xs: string[]) => xs.map(P).sort();
  const facts: Record<string, import("../lib/idealClient").FitFacts> = {
    c_plgs: { industries: ["SaaS"], businessModel: ["B2B"], motion: ["PLG to sales"] },
    c_ent: { industries: ["SaaS"], businessModel: ["B2B"], motion: ["Enterprise sales"] },
    c_cons: { industries: ["SaaS"], businessModel: ["B2C"], motion: ["PLG"] },
    c_brand: { industries: ["SaaS"], businessModel: ["D2C"] },
    c_unk: { industries: ["SaaS"] },
  };

  /* ---------- 1. Any changes nothing ---------- */
  console.log("\nAny, the default, changes nothing");
  {
    const anyIcp = { ...OLD, businessModel: [], motion: [] };
    const same = IDS.every((id) => ic.crystalFits(OLD, facts[id]) === ic.crystalFits(anyIcp, facts[id]) && eq(ic.practiceFit(OLD, facts[id]), ic.practiceFit(anyIcp, facts[id])));
    check("Any (empty) reads the same fit as a profile saved before the picks, company by company", same);
    check("every SaaS company fits a SaaS ideal client with Any", IDS.every((id) => ic.crystalFits(anyIcp, facts[id])));
    check("Any names no fact in a reason", IDS.every((id) => ic.sellsFitNote(anyIcp, facts[id]) === "" && !ic.matchedSellsFacts(OLD, facts[id]).length));
    const stored = cleanIcp(OLD)!;
    check("a stored profile without the picks loads as Any (no key added)", !("businessModel" in stored) && !("motion" in stored) && eq(ic.icpList(stored, "businessModel"), []), stored);
    check("the Any chip clears a pick", eq(ic.toggleSells(["B2B"], null, ic.MODEL_CHOICES), []));
    const v = await view("tok-icps-any");
    check("Crystal Ball for an Any member lists all five companies with an open Sales role", eq(ids(v), pubs(IDS)), ids(v));
    check("and its reasons add no business model or motion words", (v?.rows ?? []).every((r) => r.lines.every((l) => !/fits your ideal client \(/.test(l))), v?.rows.map((r) => r.lines));
    const infos = model.deriveAll((await t.buildView("tok-icps-any")).companies);
    check("the app's fit (fitsIcp) counts all five too", infos.filter((i) => model.fitsIcp(OLD, i.c)).length === 5);
  }

  /* ---------- 2. B2C only ---------- */
  console.log("\nA B2C-only preference");
  {
    const b2c = { ...OLD, businessModel: ["B2C"] };
    check("a company whose record says B2B is not a fit", !ic.crystalFits(b2c, facts.c_plgs) && !ic.crystalFits(b2c, facts.c_ent));
    check("a company whose record doesn't say stays a fit (missing data is never a miss)", ic.crystalFits(b2c, facts.c_unk));
    check("a B2C company fits, and a D2C brand (a kind of B2C) fits", ic.crystalFits(b2c, facts.c_cons) && ic.crystalFits(b2c, facts.c_brand));
    const v = await view("tok-icps-b2c");
    check("Crystal Ball leaves out the two B2B companies and keeps the unknown one", eq(ids(v), pubs(["c_cons", "c_brand", "c_unk"])), ids(v));
    const me = (await t.buildView("tok-icps-b2c")).me!;
    check("the member's ideal client carries the pick", eq(me.icp?.businessModel, ["B2C"]), me.icp);
    const infos = model.deriveAll((await t.buildView("tok-icps-b2c")).companies);
    const fit = infos.filter((i) => model.fitsIcp(me.icp, i.c)).map((i) => i.c.id).sort();
    check("the app's fit (Target companies, Home, the Your ideal client list) agrees with Crystal Ball", eq(fit, pubs(["c_cons", "c_brand", "c_unk"])), fit);
    const unk = infos.find((i) => i.c.id === P("c_unk"))!;
    check("the unknown company's business model shows as Not on file, never a miss", u3.fitFor(unk, me).traits.find((x) => x.key === "businessModel")?.unknown === true);
    const sig = { kind: "role", fn: "Sales", co: { name: "x", industry: "SaaS", employees: null, revenue: null, country: null, region: null, model: "B2B", fit: facts.c_ent }, hiredFns: [], holderId: null } as never;
    check("Crystal Ball's one rule (matchWhy) holds a known B2B company back", match.matchWhy(sig, { fn: "Sales", icp: b2c, memberId: "mem_b2c", before: [], any: false } as never) === null);
    check("Sales takes in Inside or Enterprise sales; a PLG-to-sales company fits either pick; a PLG-to-sales pick (older profiles) stays strict",
      ic.criterion("motion", [ic.SALES_LED], ["Enterprise sales"]) === true && ic.criterion("motion", ["PLG"], ["PLG to sales"]) === true && ic.criterion("motion", ["PLG to sales"], ["PLG"]) === false && ic.criterion("motion", [ic.SALES_LED], ["PLG to sales"]) === true);
  }

  /* ---------- 3. onboarding and the editors ---------- */
  console.log("\nOnboarding asks and saves the answers");
  {
    // The one set-up (owner, Dec 21, 2026): the ideal client by hand or from a pasted answer (AskApp.tsx IdealForm).
    const setup = src("app/onboard/AskApp.tsx");
    const hunt = src("app/post/Hunt.tsx");
    check("the ideal client step asks both questions in view: Sells to and How they sell, from the shared choices", /<Chips label="Sells to" all=\{MODEL_CHOICES\.map/.test(setup) && /<Chips label="How they sell" all=\{MOTION_CHOICES\.map/.test(setup));
    check("and asks each once", (setup.match(/label="Sells to"/g) ?? []).length === 1 && (setup.match(/label="How they sell"/g) ?? []).length === 1);
    check("the questions are plain words", /MODEL_Q = "Do your best clients sell to businesses or consumers\?"/.test(hunt) && /MOTION_Q = "How do they sell\?"/.test(hunt));
    check("the compact set is B2B, B2C or Either; a multi-pick of PLG and Sales, or Any (owner's words)", eq(ic.MODEL_CHOICES.filter((c) => c.short).map((c) => c.label), ["Businesses (B2B)", "Consumers (B2C)"]) && eq(ic.MOTION_CHOICES.filter((c) => c.short).map((c) => c.label), ["Product-led (PLG)", "Sales"]) && eq(ic.MOTION_CHOICES.filter((c) => c.short).map((c) => c.v), ["PLG", "Sales-led"]) && !ic.MOTION_CHOICES.some((c) => c.v === "PLG to sales") && /short \? "Either" : "Any"/.test(hunt));
    check("every pick stores a value of the record's own lists", [...ic.MODEL_CHOICES, ...ic.MOTION_CHOICES].every((c) => (ic.ICP_OPTIONS.businessModel as readonly string[]).includes(c.v) || (ic.ICP_OPTIONS.motion as readonly string[]).includes(c.v)));
    check("the profile editors (Settings, the profile sheet) ask them: SellFields leads with SellsPicks", /noModelMotion \? null : <SellsPicks value=\{value\} onChange=\{onChange\} headingClass=\{headingClass\} \/>/.test(hunt) && /<IcpFields value=\{d\.icp\}/.test(src("app/post/settings/SettingsPage.tsx")));
    check("no em dash in the new words", ![...ic.MODEL_CHOICES, ...ic.MOTION_CHOICES].some((c) => /—/.test(c.label)) && !/—/.test(Object.values(ic.SELLS_WORDS).join(" ")));
    // The taps as onboarding makes them: B2B, then both PLG and Sales for the motion.
    let icp = { ...OLD } as import("../lib/tableTypes").Icp;
    icp = { ...icp, businessModel: ic.toggleSells(icp.businessModel, "B2B", ic.MODEL_CHOICES) };
    icp = { ...icp, motion: ic.toggleSells(icp.motion, "PLG", ic.MOTION_CHOICES) };
    icp = { ...icp, motion: ic.toggleSells(icp.motion, ic.SALES_LED, ic.MOTION_CHOICES) };
    check("picks keep the choices' order", eq(icp.motion, ["PLG", "Sales-led"]), icp.motion);
    // Looks right sends the profile action with the ideal client.
    await t.perform("tok-icps-new", { type: "profile", function: "Sales", icp, setupLater: false } as never, BASE);
    const stored = (await t.exportState()).profiles.mem_new.icp!;
    // The server keeps each list in its pick list's order (RN_MOTIONS, then Sales-led).
    check("onboarding's answers are saved with the ideal client", eq(stored.businessModel, ["B2B"]) && eq(stored.motion, ["PLG", "Sales-led"]) && eq(stored.industries, ["SaaS"]), stored);
    const me = (await t.buildView("tok-icps-new")).me!;
    check("they read as what the member chose", eq(me.ideal?.stated?.businessModel, ["B2B"]) && eq(me.ideal?.stated?.motion, ["PLG", "Sales-led"]), me.ideal);
    const v = await view("tok-icps-new");
    check("and Crystal Ball follows at once: the B2B sales-led or product-led-to-sales companies, and the unknown one", eq(ids(v), pubs(["c_plgs", "c_ent", "c_unk"])), ids(v));
    await t.perform("tok-icps-new", { type: "profile", icp: { ...stored, businessModel: [], motion: [] } } as never, BASE);
    const back = (await t.exportState()).profiles.mem_new.icp!;
    check("Any saved clears them again", !back.businessModel && !back.motion, back);
  }

  /* ---------- 4. the explanation names the matched facts ---------- */
  console.log("\nThe fit says which facts matched");
  {
    const plg = { ...OLD, businessModel: ["B2B"], motion: ["PLG"] };
    check("the shared words: B2B, PLG and sales", eq(ic.matchedSellsFacts(plg, facts.c_plgs), ["B2B", "PLG and sales"]), ic.matchedSellsFacts(plg, facts.c_plgs));
    check("a fact not on file is not named", eq(ic.matchedSellsFacts({ ...OLD, businessModel: ["B2B"], motion: ["PLG"] }, { industries: ["SaaS"], businessModel: ["B2B"] }), ["B2B"]));
    const v = await view("tok-icps-plg");
    check("Crystal Ball for B2B + product-led: only the product-led-to-sales company (and the unknown one)", eq(ids(v), pubs(["c_plgs", "c_unk"])), ids(v));
    // Crystal Ball's reason for a signal (the email and Slack card's why), from the one rule.
    const sigOf = (f: import("../lib/idealClient").FitFacts) => ({ kind: "role", fn: "Sales", co: { name: "x", industry: "SaaS", employees: null, revenue: null, country: null, region: null, model: f.businessModel?.[0] ?? null, fit: f }, hiredFns: [], holderId: null }) as never;
    const prof = { fn: "Sales", icp: plg, memberId: "mem_plg", before: [], any: false } as never;
    const why = match.matchWhy(sigOf(facts.c_plgs), prof);
    check("its reason says why: fits your ideal client (B2B, PLG and sales)", why === "An open Sales role, at a company that fits your ideal client (B2B, PLG and sales)", why);
    const whyUnk = match.matchWhy(sigOf(facts.c_unk), prof);
    check("the unknown company's reason names nothing it doesn't know", whyUnk === "An open Sales role, at a company that fits your ideal client", whyUnk);
    const bv = await t.buildView("tok-icps-plg");
    const i = model.deriveAll(bv.companies).find((x) => x.c.id === P("c_plgs"))!;
    const f = u3.fitFor(i, bv.me!);
    // Changed (owner QA audit DATA-2): the one wording is "N of M parts match".
    check("the record's count names them: 3 of 3 parts match (B2B, PLG and sales)", u3.fitCountWhy(f) === "3 of 3 parts match (B2B, PLG and sales)", u3.fitCountWhy(f));
    check("the record and Crystal Ball's panel use it", /fitCountWhy\(fit3\)/.test(src("app/post/company/CompanyPage.tsx")) && /fitCountWhy\(fit\)/.test(src("app/post/ui3/Crystal.tsx")) && /What matches/.test(src("app/post/ui3/company/Cards.tsx")));
    check("the connector's fits_your_practice names them too", /how_it_sells_matched: f\.sells\.join\(", "\)/.test(src("lib/mcp/tools.ts")));
  }

  console.log(`\n${passes} passed, ${failures} failed`);
  rmSync(dir, { recursive: true, force: true });
  if (failures) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
