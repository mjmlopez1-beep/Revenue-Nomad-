/**
 * What a member's own import may and may not do, and the counts around it (outside test 2026-12-12):
 *
 *   npx tsx scripts/test-imported.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end. Every person,
 * company and file is made up.
 *
 *  1. Made-up contacts (lib/junkContact.ts): a Testcontact, a Democontact, a Placeholder, an example.com email or a
 *     555-01xx phone reads as made up; real names and ordinary addresses do not.
 *  2. An imported connection never fills a shared slot on its own (app/post/ui3/coIntel.ts): someone only in the
 *     member's contacts is never a leader, the likely hiring manager, who the role reports to, Top of the company or
 *     Decides. A record's leader is a leader by the record, never by the member's own title for them.
 *  3. No credit for junk: "Add them" for a made-up contact earns nothing and the pages offer none (addConfirmModel,
 *     personModel cardOf); a real contact still earns. An own email at example.com is never offered for a credit.
 *  4. Hiring now: the same opening twice at one company is one row, the newest; two roles stay two. A company with a
 *     warm path by Warm Paths' own count (WarmView.warmAt) carries the warm-path mark, whatever the map holds.
 *  5. Warm counts through an import and Open all: the count, the list and the locked part add up before and after, and
 *     nothing is dropped. The page's reads take only the newest answer, and opening a company reads them again.
 *  6. "Every way in" never says fit: fit is the ideal client's count.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-imported-"));
const NAMES = ["Northwind Clinicsqa", "Cedar and Pineqa", "Halcyon Freightqa", "Larkspur Learningqa", "Bluegate Systemsqa", "Fernhill Softwareqa", "Quillmoorqa", "Kestrel Analyticsqa", "Pinecrest Dataqa"];
const IDS = NAMES.map((_, i) => `c_${"abcdefghi"[i].repeat(2)}`);
const companies = NAMES.map((name, i) => ({ id: IDS[i], fields: { name, website: `${name.toLowerCase().replace(/[^a-z]/g, "")}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } }));
const person = (id: string, companyId: string, name: string) => ({ id, companyId, source: "Published engagement", fields: { name, title: "CEO", relationship: "Decision maker" } });
const member = (id: string, name: string) => ({ id, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`, title: "Fractional VP Sales", token: `tok-${id.slice(4)}-imp1` });
const seed = {
  builtAt: ago(30),
  members: [member("mem_tri", "Tia Trialqa")],
  companies,
  engagements: [],
  contacts: [person("p_a", IDS[0], "Dana Whitfieldqa"), person("p_b", IDS[1], "Owen Reyesqa"), person("p_c", IDS[2], "Cora Deciderqa")],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const icp = { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: [] };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: {},
    profiles: { mem_tri: { function: "Sales", onboarded: true, icp } },
    names: {},
    connector: { alerts: {}, grants: [] },
    conversations: [],
    billing: { members: { mem_tri: { trialStartedAt: ago(2), trialEndsAt: new Date(NOW + 19 * DAY).toISOString() } }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ID_SECRET: "imported-test-id-secret",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_imported",
  STRIPE_WEBHOOK_SECRET: "whsec_test_imported",
  STRIPE_PRICE_MONTH: "price_month_imported",
  STRIPE_PRICE_YEAR: "price_year_imported",
});
for (const k of ["RN_GOOGLE", "RN_PATHS", "RN_SUGGEST", "RN_LOCKED_MATCHES", "RN_SCAN", "RN_FREE_COMPANY", "RN_RADAR", "RN_INTEL_SEED_KEY", "RESEND_API_KEY", "RN_EMAIL_API_URL", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const TOK = "tok-tri-imp1";

async function main() {
  /* ---------- 1. made-up contacts ---------- */
  console.log("\n1. Made-up contacts");
  const J = await import("../lib/junkContact.ts");
  check("a placeholder surname reads as made up: Testcontact, Democontact, Placeholder, Sample, Test", ["Alex Testcontact", "Sam Democontact", "Kai Placeholder", "Jo Sample", "Pat Test", "Fake Person"].every((name) => J.junkContactWhy({ name }) === "name"));
  check("an email at example.com, example.org, example.net, test.com, .test or .invalid reads as made up", ["a@example.com", "b@EXAMPLE.org", "c@mail.example.net", "d@test.com", "e@acme.test", "f@acme.invalid"].every((email) => J.junkContactWhy({ name: "Rita Okaforqa", email }) === "email"));
  check("a 555-01xx phone reads as made up; another 555 number does not", J.junkContactWhy({ name: "Rita Okaforqa", phone: "(212) 555-0142" }) === "phone" && J.junkContactWhy({ name: "Rita Okaforqa", phone: "+1 212 555 1234" }) === null);
  check("real names and ordinary addresses do not (Testa, Demos, a surname that only starts with Sample)", ["Maria Testa", "Ana Demos", "Lee Samplesonqa", "Chris Fakhoury"].every((name) => !J.junkContact({ name, email: `${name.split(" ")[0].toLowerCase()}@acme.co` })));

  /* ---------- 2. never a shared slot on their own ---------- */
  console.log("\n2. An imported connection never fills a shared slot on its own");
  const CI = await import("../app/post/ui3/coIntel.ts");
  type KV = import("../lib/paths/types.ts").KnownPersonView;
  const kv = (o: Partial<KV>): KV => ({ key: "k0", name: "", title: null, company: "co1", src: ["linkedin"], warmth: null, why: "LinkedIn connection", last: null, lastKind: null, email: null, profile: null, record: null, member: null, away: false, ...o });
  const rec = (id: string, cells: Record<string, string>) => ({ p: { id, cells: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, { s: "value", v, ver: 0 }])) }, e: null }) as never;
  const co = { c: { id: "co1", hidden: false, cells: {}, name: "Larkspur Learningqa" }, people: [rec("p_ops", { name: "Omar Opsqa", title: "Operations Manager" }), rec("p_bare", { name: "Bea Bareqa", relationship: "Decision maker" })], engs: [] } as never;
  const known = [kv({ key: "k1", name: "Alex Testcontact", title: "CEO", email: "alex@example.com" }), kv({ key: "k2", name: "Rita Realqa", title: "VP of Sales" }), kv({ key: "k3", name: "Bea Bareqa", title: "Chief Executive Officer" })];
  const list = CI.coPeople(co, known);
  const only = list.filter((x) => !x.p);
  check("someone only in the member's contacts is listed, and never a leader", only.length === 2 && only.every((x) => !x.leader && !!x.k), list.map((x) => [x.key, x.leader]));
  const bea = list.find((x) => x.key === "r:p_bare")!;
  check("a record they know keeps its own standing: a decision maker on file is a leader, and the member's title for them is marked as theirs", bea.leader && bea.titleMine === true && bea.title === "Chief Executive Officer");
  const line = CI.reportLine(list, "Sales", "Fractional VP Sales", "51–200");
  check("who decides and who the role reports to come from the record only", !!line && line.top?.key === "r:p_bare" && (line.to === null || line.to.key === "r:p_bare"), line && { top: line.top?.key, to: line.to?.key });
  const hm = CI.hiringManager(list, "Sales", "51–200", true);
  check("the likely hiring manager is never someone only in the member's contacts (a CEO or a VP of Sales by their own file)", !hm.person || !!hm.person.p, hm.person?.key);
  const g = CI.pathsIn(list, line, [], "Sales");
  const tagsOf = (key: string) => g.warm.find((p) => p.x.key === key)?.tags ?? [];
  check("they are under People you know, tagged You know them only: never Decides, Top of the company or Your role reports here", ["k:k1", "k:k2"].every((k) => tagsOf(k).join() === "known"), g.warm.map((p) => [p.x.key, p.tags]));
  check("nobody from the member's own contacts alone is among the decision makers", g.direct.every((p) => !!p.x.p), g.direct.map((p) => p.x.key));
  const solo = CI.coPeople({ ...co, people: [] } as never, known.slice(0, 2));
  check("a company with only imported people on it: no leader, no reporting line, no likely hiring manager", CI.reportLine(solo, "Sales", "Fractional VP Sales", "51–200") === null && CI.hiringManager(solo, "Sales", "51–200", true).person === null);
  const ciS = src("app/post/ui3/coIntel.ts");
  check("in the code: the own contact is pushed with leader false, and who decides reads the record's title (recTitle)", /rel: null, leader: false,/.test(ciS) && /deciderRank\(recTitle\(x\) \|\| null/.test(ciS) && /TOP\.test\(recTitle\(x\)\)/.test(ciS));

  /* ---------- 3. no credit for junk ---------- */
  console.log("\n3. No credit, and no Add them, for a made-up contact");
  const AC = await import("../app/post/ui3/addConfirmModel.ts");
  const me = { earned24h: 0, earnCap: 25, earnResetsAt: null, sellEarnLeft: 5, waitCos: [] as string[] };
  const junk = AC.addWhoOf({ companyId: "co1", company: "Larkspur Learningqa", name: "Alex Testcontact", title: "CEO", tags: ["known"], known: { title: "CEO", email: "alex@example.com", profile: null, src: ["linkedin"] } })!;
  const real = AC.addWhoOf({ companyId: "co1", company: "Larkspur Learningqa", name: "Rita Realqa", title: "VP of Sales", tags: ["known"], known: { title: "VP of Sales", email: "rita@larkspur-learning.co", profile: null, src: ["linkedin"] } })!;
  const byMail = AC.addWhoOf({ companyId: "co1", company: "Larkspur Learningqa", name: "Jordan Plainqa", known: { title: null, email: "jordan@example.org", profile: null, src: ["csv"] } })!;
  check("a made-up contact is marked junk (by name, or by an example.com email); a real one is not", junk.junk === true && byMail.junk === true && real.junk === undefined);
  check("nothing about a made-up contact earns: every row shows no credit, the total is 0", AC.confirmRows(junk).every((r) => AC.rowEarn(me, junk, r.field) === null) && AC.confirmTotal(me, junk, AC.confirmRows(junk)).credits === 0);
  check("its button has no coin; a real contact's still does", AC.addThemLabel(me, junk).amt === null && (AC.addThemLabel(me, real).amt?.credits ?? 0) > 0, [AC.addThemLabel(me, junk), AC.addThemLabel(me, real)]);
  check("a record on file is never junk by the member's own file (its add follows the record's own rules)", AC.addWhoOf({ companyId: "co1", company: "x", name: "Alex Testcontact", known: { email: "a@example.com" }, rec: { id: "p1", cells: { name: { s: "value", v: "Alex Testcontact", ver: 0 }, title: { s: "empty" }, relationship: { s: "empty" }, email: { s: "empty" }, linkedin: { s: "empty" } } } as never })!.junk === undefined);
  const PM = await import("../app/post/ui3/personModel.ts");
  const cco = { id: "co1", words: "Larkspur Learningqa", locked: false, own: false } as never;
  const cardJunk = PM.cardOf({ me: me as never, co: cco, p: null, known: kv({ key: "k1", name: "Alex Testcontact", title: "CEO", email: "alex@example.com" }) });
  const cardReal = PM.cardOf({ me: me as never, co: cco, p: null, known: kv({ key: "k2", name: "Rita Realqa", title: "VP of Sales" }) });
  check("the person card offers no Add them for a made-up contact, and does for a real one", cardJunk.addThem === false && cardReal.addThem !== false, [cardJunk.addThem, cardReal.addThem]);
  const recCard = PM.cardOf({ me: me as never, co: cco, p: { id: "p9", cells: { name: { s: "value", v: "Omar Opsqa", ver: 0 }, email: { s: "empty" }, phone: { s: "empty" }, linkedin: { s: "empty" } } } as never, known: kv({ key: "k9", name: "Omar Opsqa", email: "omar@example.com" }) });
  check("their own email at example.com is shown as theirs and never offered to the record for a credit", recCard.email.k === "yours" && (recCard.email as { add: unknown }).add === false, recCard.email);
  const cpS = src("app/post/ui3/CompanyPeople.tsx");
  const cpg = src("app/post/company/CompanyPage.tsx");
  const pp = src("app/post/people/People.tsx");
  check("the pages hold back Add them for a made-up contact (company people, the full record's contacts, People's bubble)", /addThem\.junk\(addIn\) \? null :/.test(cpS) && /!junkContact\(\{ name: k\.name, email: k\.email \}\) && <button/.test(cpg) && /addThem\.junk\(addIn\(whoRow\)\)\s*\?\s*undefined/.test(pp));
  check("CompanyPeople's coin never falls back to a credit when the sheet's own total says none", /addThem\.words\(addIn\) \? addThem\.words\(addIn\)!\.amt : earnAmt\(addEarn\)/.test(cpS));

  /* ---------- 4. Hiring now ---------- */
  console.log("\n4. Hiring now");
  const M = await import("../app/post/model.ts");
  const HM = await import("../app/post/hiring/hiringModel.ts");
  const role = (id: string, coId: string, title: string, posted: string) => ({ key: id, i: { c: { id: coId, hidden: false, cells: {} }, engs: [] }, e: { id, cells: { role: { s: "value", v: title, ver: 0 } }, posted, opened: posted } }) as never;
  const rows = [role("e1", "co_sn", "Fractional VP of Sales (Remote)", "2026-12-01"), role("e2", "co_sn", "VP of Sales", "2026-12-08"), role("e3", "co_sn", "Head of Sales Development", "2026-12-02"), role("e4", "co_ot", "VP of Sales", "2026-12-03")];
  const one = M.oneRolePerOpening(rows).map((r: { key: string }) => r.key);
  check("the same opening twice at one company is one row, the newest; another role there and the same title elsewhere stay", one.join() === "e2,e3,e4", one);
  check("hireCounts lists each opening once (the one place every count reads)", /const all = oneRolePerOpening\(/.test(src("app/post/model.ts")));
  const ways = HM.waysWith([{ id: "co_map", via: "Casey Morganqa, from your LinkedIn", best: 60, locked: false }], ["co_map", "co_warm"]);
  const rowAt = (coId: string) => ({ key: "r", i: { c: { id: coId, hidden: false, cells: {} }, engs: [] }, e: null }) as never;
  const w1 = HM.wayOf(rowAt("co_warm"), ways);
  check("a company Warm Paths counts a warm path at carries the mark, though the map's best companies leave it out", w1.has && w1.text === "Through someone you know", w1);
  check("the map's own route still names who; a company with neither has no path", HM.wayOf(rowAt("co_map"), ways).text.startsWith("Casey") && !HM.wayOf(rowAt("co_none"), ways).has);
  check("Hiring now reads Warm Paths' own list for it (warmAt)", /waysWith\(getIn\.data\?\.rows \?\? null, warmData\?\.warmAt\)/.test(src("app/post/hiring/HiringNow.tsx")));

  /* ---------- 5. warm counts through an import and Open all ---------- */
  console.log("\n5. Warm counts through an import and Open all");
  const t = await import("../lib/table.ts");
  const P = await import("../lib/paths/index.ts");
  const W = await import("../lib/paths/ways.ts");
  const UM = await import("../app/post/ui3/model.ts");
  type WV = import("../lib/paths/types.ts").WarmView;
  // Ten people at seven companies: three on Merlin's record there by name, the rest at companies with nobody of that name on file.
  const people: [string, string, number][] = [["Dana", "Whitfieldqa", 0], ["Owen", "Reyesqa", 1], ["Cora", "Deciderqa", 2], ["Alex", "Testcontact", 3], ["Sam", "Democontact", 3], ["Kai", "Placeholder", 4], ["Lee", "Brookqa", 5], ["Ivy", "Stoneqa", 5], ["Max", "Fieldqa", 6], ["Zoe", "Hillqa", 0]];
  const CSV = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", ...people.map(([f, l, c], i) => `${f},${l},https://www.linkedin.com/in/qa-${i},${/contact/.test(l) ? `${f.toLowerCase()}@example.com` : ""},${NAMES[c]},VP Sales,01 Jan 2024`)].join("\r\n");
  const read = async () => {
    const w = (await W.warmView(TOK, Date.now())) as WV;
    return { w, list: UM.warmList(w).length, locked: UM.lockedWarm(w), total: UM.warmTotal(w) };
  };
  await P.importConnections(TOK, CSV);
  const a = await read();
  check("after the import: seven companies have a warm path, three open now and four waiting, and the list holds the three", a.total === 7 && a.list === 3 && a.locked === 4 && a.w.warmCount?.open === 3, { total: a.total, list: a.list, locked: a.locked });
  check("the parts add up: the list and the locked part make the count", a.list + a.locked === a.total);
  check("warmAt names every open company with a warm path (Hiring now's mark), never a locked one", (a.w.warmAt ?? []).length === 3 && (a.w.warmAt ?? []).every((id) => !(a.w.lockedAt ?? []).includes(id)), a.w.warmAt);
  for (const id of a.w.lockedAt ?? []) await t.perform(TOK, { type: "unlock", entity: "company", id, field: "identity" }, "https://post.example.com");
  const b = await read();
  check("after Open all: the same seven, all open and all listed, none dropped", b.total === 7 && b.list === 7 && b.locked === 0, { total: b.total, list: b.list, locked: b.locked });
  check("warmAt follows: every one of the seven", (b.w.warmAt ?? []).length === 7);
  const k = (await P.knownView(TOK)) as import("../lib/paths/types.ts").KnownView;
  check("all ten people stay the member's own, made-up names too: never refused", k.people.length === 10 && k.people.some((p) => p.name === "Alex Testcontact"));
  const dataS = src("app/post/ui3/data.ts");
  const upS = src("app/post/network/usePaths.ts");
  const warmS = src("app/post/ui3/Warm.tsx");
  const tpS = src("app/post/TradingPost.tsx");
  check("the page takes only the newest answer of each read (Warm Paths, who you know, ways in)", /if \(seq !== wSeq\) return;/.test(dataS) && /if \(seq === kSeq\) kset/.test(upS) && /if \(seq === pSeq\) set\(j\.view\)/.test(upS));
  check("Open all reads the list, the people and the ways in again", /void loadWarm\(true\);[\s\S]{0,200}void loadKnown\(true\);\s*void loadPaths\(true\);/.test(warmS));
  check("any company opened anywhere reads them again (TradingPost fires merlin:company-opened, usePaths listens)", /if \(opensCompany\(t\)\) companyOpened\(\);/.test(tpS) && /if \(items\.some\(opensCompany\)\) companyOpened\(\);/.test(tpS) && /window\.addEventListener\(COMPANY_OPENED/.test(upS) && /COMPANY_OPENED = "merlin:company-opened"/.test(upS));

  /* ---------- 6. one meaning of fit ---------- */
  console.log("\n6. Every way in never says fit");
  const R = await import("../lib/countRules.ts");
  check("Every way in counts the companies on the map, warm or not, never 'fit'", R.everyWayWords(689) === "Every way in: 689 companies on your map, warm or not" && !/\bfit/.test(R.everyWayWords(1)) && !/companies that fit you, warm or not/.test(src("app/post/network/WarmPaths.tsx")));
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
