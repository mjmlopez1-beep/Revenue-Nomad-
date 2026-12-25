/**
 * Checks of "Remove my name" where the person and the page write one name differently: a title ("Dr."), a degree ("Ph.D.",
 * "MBA") or "Jr." on one side only, or on the page this month and gone the next (lib/personName.ts plainNameKey,
 * nameKeys and removalKeys; lib/table.ts askedOff, the one place that says who asked to be taken off). Nobody else at the
 * company is touched by it, and it never makes two people one. What came back on file before the fix comes off at the next
 * start, once, with the credits back, and one line in the log with a count and no name.
 *
 * Nothing leaves the machine: lib/table.ts runs in this process, and in a second one for each start, on a made-up seed in a
 * temporary data folder. Every name here is made up.
 *
 *   npx tsx scripts/test-nameoff.mts
 */
import { spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* ---------- a start of its own: the state loads, one member's change is saved, what the check asks for is printed ---------- */

if (process.env.NAMEOFF_START) {
  const table = await import("../lib/table");
  await table.loadState();
  const T = table.tableInternals;
  const late = JSON.parse(process.env.NAMEOFF_LATER || "null") as { companyId: string; name: string } | null;
  // A night after this start: the page of a company names someone.
  if (late) await table.saveLeaders([outcome(late.companyId, { Sales: late.name })], null, new Date().toISOString());
  await T.mutate((s) => void (s.seen.m2 = new Date().toISOString()));
  process.exit(0);
}

/** One company's page as the nightly reader hands it over: who leads each function. */
function outcome(companyId: string, named: Record<string, string>) {
  const now = new Date().toISOString();
  const url = "https://larkfield.test/team";
  const functions = Object.fromEntries(Object.entries(named).map(([fn, name]) => [fn, { level: "C-level" as const, kind: "full-time" as const, how: "team page" as const, url, seenAt: now, name, title: `Chief ${fn} Officer` }]));
  return { companyId, status: "found" as const, pages: 1, team: true, teamUrl: url, shown: [url], functions };
}

const SECRET = "nameoff-made-up-secret";
const HERE = fileURLToPath(import.meta.url);
const ROOT = path.join(path.dirname(HERE), "..");
const top = mkdtempSync(path.join(tmpdir(), "rn-nameoff-"));
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail)?.slice(0, 700)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const has = (x: unknown, word: string) => JSON.stringify(x ?? null).toLowerCase().includes(word.toLowerCase());

/* ---------- the made-up world ---------- */

const PUB = "public profile";
const seed = {
  builtAt: iso(-2),
  members: [
    { id: "m1", name: "Vera Tran", email: "vera@example.com", title: "Fractional CFO", token: "tok-vera" },
    { id: "m2", name: "Dana Whitfield", email: "dana@example.com", title: "Fractional VP Sales", token: "tok-dana" },
    // A member who keeps herself out of view, and one whose name carries a degree.
    { id: "m3", name: "Renee Oduya", email: "renee@example.com", title: "Fractional CMO", token: "tok-renee" },
    { id: "m4", name: "Theo Marlow MBA", email: "theo@example.com", title: "Fractional COO", token: "tok-theo" },
  ],
  // Large ones: a small company with this many fractionals reads as a firm (lib/firms.ts).
  companies: [
    { id: "c_lark", fields: { name: "Larkfield Energy", website: "larkfield.test", industry: "Energy", employees: "1,001+", hq: "Denver, CO" } },
    { id: "c_harb", fields: { name: "Harborline Data", website: "harborline.test", industry: "Software", employees: "1,001+", hq: "Austin, TX" } },
    { id: "c_kes", fields: { name: "Kestrel Bio", website: "kestrel.test", industry: "Biotechnology", employees: "1,001+", hq: "Boston, MA" } },
    { id: "c_pine", fields: { name: "Pinecrest Labs", website: "pinecrest.test", industry: "Software", employees: "1,001+", hq: "Denver, CO" } },
    { id: "c_nor", fields: { name: "Norwood Dental", website: "norwood.test", industry: "Healthcare", employees: "1,001+", hq: "Denver, CO" } },
    { id: "c_jun", fields: { name: "Juniper Field", website: "juniper.test", industry: "Software", employees: "1,001+", hq: "Chicago, IL" } },
  ],
  engagements: [
    { id: "e_plain", companyId: "c_lark", holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", operator: "Marcus Bell" } },
    { id: "e_caps", companyId: "c_lark", holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional CMO", function: "Marketing", operator: "MARCUS BELL MBA" } },
    { id: "e_other", companyId: "c_lark", holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional COO", function: "Operations", operator: "Marcus Green" } },
    { id: "e_sure", companyId: "c_lark", holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional CRO", function: "Sales", operator: "Marcus Bell" } },
    { id: "e_away", companyId: "c_harb", holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", operator: "Marcus Bell" } },
  ],
  contacts: [] as unknown[],
  ownSiteProspects: { p_prospect: { name: "Marcus Bell", site: "bellworks.test", firm: "Bellworks Advisory", how: "known site" } },
};
/** What somebody typed, somebody else it could be taken for, and the person themselves as a record writes them. */
const PAIRS = [
  // What was typed, somebody else, the person as a record writes them when it is typed today, and as it stood when the old mark was made.
  ["Marcus Bell, MBA", "Marcus Green MBA", "Marcus Bell", "Marcus Bell MBA"],
  ["Dr. Marcus Bell", "Dr. Anna Bell", "Marcus Bell PhD", "Dr. Marcus Bell"],
  ["Marcus Bell Jr.", "Marcus Reed Jr.", "Marcus Bell", "Marcus Bell Jr."],
  ["Marcus Bell MA", "Marcus Ma", "Marcus Bell MA", "Marcus Bell MA"],
  ["marcus bell mba", "Marcus Mba", "Marcus Bell MBA", "Marcus Bell MBA"],
  ["Marcus Ma", "Marcus Bell MA", "Marcus Ma", "Marcus Ma"],
  ["Marcus Mba", "Marcus Bell MBA", "Marcus Mba", "Marcus Mba"],
];
/** One person taken off before the fix, each at a company of their own, on file under exactly the name they typed. */
const ALONE = [
  ...["MBA", "PhD", "Ph.D.", "CPA", "MD", "JD", "CFA", "PMP", "MA", "MSc", "BSc", "EdD", "DBA", "PE", "SHRM-SCP", "Esq.", "Jr.", "Jr", "Sr.", "II", "III", "IV"].map((x) => `Marcus Bell ${x}`),
  ...["MBA", "PhD", "CPA", "Jr.", "MBA, CPA"].map((x) => `Marcus Bell, ${x}`),
  ...["Dr.", "Dr", "Prof.", "Professor", "Mr.", "Mrs.", "Ms.", "Rev.", "Sir", "Hon."].map((x) => `${x} Marcus Bell`),
  "Dr. Marcus Q. Bell MBA", "Marcus Q. Bell MBA", "marcus bell phd", "Marcus Ma",
];
/** Names as other scripts write them: one word or two, a letter a word, the dot between two names, a degree behind. */
const SCRIPTS = [
  ["\u738b\u4f1f", "\u738b\u4f1f\u660e", "\u738b\u4f1f"],
  ["\u041c\u0430\u0440\u043a \u0411\u0435\u043b\u043e\u0432", "\u041c\u0430\u0440\u043a \u0413\u0440\u0438\u043d", "\u041c\u0410\u0420\u041a \u0411\u0415\u041b\u041e\u0412, MBA"],
  ["\u30de\u30fc\u30ab\u30b9\u30fb\u30d9\u30eb", "\u30de\u30fc\u30ab\u30b9\u30fb\u30ea\u30fc\u30c9", "\u30de\u30fc\u30ab\u30b9 \u30d9\u30eb"],
];
// For each of them, a seat from public profiles and a person on file by research, at a company of its own.
[...PAIRS, ...SCRIPTS].forEach(([, other, them], i) => {
  for (const c of ["c_pine", "c_nor"])
    [other, them].forEach((name, k) => {
      const co = `${c}_${i}`;
      if (c === "c_pine" && k && PAIRS[i]) name = PAIRS[i][3];
      if (!k) (seed.companies as unknown[]).push({ id: co, fields: { name: `${c === "c_pine" ? "Pinecrest Labs" : "Norwood Dental"} ${"ABCDEFGHIJKLM"[i]}works`, website: `${c.slice(2)}${i}.test`, industry: "Software", employees: "1,001+", hq: "Denver, CO" } });
      seed.engagements.push({ id: `e_${co}_${k}`, companyId: co, holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional CFO", function: k ? "Finance" : "Sales", operator: name } });
      seed.contacts.push({ id: `p_${co}_${k}`, companyId: co, engagementId: null, fields: { name, title: "Chief Executive Officer", email: `p${i}${k}@${c.slice(2)}${i}.test` } });
    });
});
ALONE.forEach((name, i) => {
  (seed.companies as unknown[]).push({ id: `c_one_${i}`, fields: { name: `Harborline ${i} works`, website: `one${i}.test`, industry: "Software", employees: "1,001+", hq: "Denver, CO" } });
  // Beside them somebody with the same first name and no degree, whom the mark doesn't fit.
  seed.engagements.push({ id: `e_one_${i}`, companyId: `c_one_${i}`, holderFrom: PUB, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", operator: name } });
  seed.contacts.push({ id: `p_one_${i}`, companyId: `c_one_${i}`, engagementId: null, fields: { name, title: "Chief Executive Officer", email: `one@one${i}.test` } }, { id: `p_two_${i}`, companyId: `c_one_${i}`, engagementId: null, fields: { name: "Marcus Green", title: "Chief Financial Officer" } });
});
const folder = (name: string, state: Record<string, unknown>) => {
  const dir = path.join(top, name);
  mkdirSync(dir);
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
  return dir;
};
const base = () => ({
  ledger: [] as unknown[],
  contacts: [] as unknown[],
  values: {} as Record<string, unknown>,
  unlocks: Object.fromEntries(["c_lark", "c_harb", "c_kes", "c_jun"].map((c) => [`${c}.identity`, ["m1", "m2"]])) as Record<string, string[]>,
  seen: { m1: iso(-1), m2: iso(-1), m3: iso(-1), m4: iso(-1) },
  profiles: {
    m1: { function: "Finance", title: "Fractional CFO", onboarded: true },
    m2: { function: "Sales", title: "Fractional VP Sales", onboarded: true },
    m3: { function: "Marketing", title: "Fractional CMO", onboarded: true, fractionals: false },
    m4: { function: "Operations", title: "Fractional COO", onboarded: true, fractionals: false },
  },
});
const env = (dir: string): Record<string, string> => ({
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_ID_SECRET: SECRET,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "vera@example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: "https://post.example.com",
});
const dir = folder("here", base());
Object.assign(process.env, env(dir));
for (const k of ["RN_LEADERS", "RN_ABOUT", "RN_SCAN", "RN_SCAN_TEST", "RN_MCP_TEST", "RN_EMAIL_API_URL", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_INTEL_SEED_KEY", "RN_WORKER", "RN_MERGE_DUPES", "RN_OWNSITES", "RN_DB_MIRROR", "DATABASE_URL"]) delete process.env[k];

const names = (await import("../lib/personName")) as unknown as {
  nameKey: (n: string) => string;
  sameName: (a: string, b: string) => boolean;
  plainNameKey?: (n: string, loose?: boolean) => string;
  removalCovers?: (asked: string, onFile: string) => boolean;
};
const { nameKey, sameName } = names;
const plain = names.plainNameKey ?? (() => "(no plain key)");
const covers = names.removalCovers ?? sameName;
/** A removal's mark as every one was made before Dec 25, 2026: from the name as it was typed. */
const oldMark = (companyId: string, name: string) => createHmac("sha256", SECRET).update(`leader:${companyId}:${nameKey(name)}`).digest("base64url").slice(0, 20);
const recordId = (companyId: string, name: string) => `p_site_${oldMark(companyId, name)}`;

/* ---------- the plain name, by itself ---------- */
console.log("\nThe plain name");

const BELL = ["Marcus Bell", "marcus bell", "MARCUS BELL", "Marcus Q. Bell", "Marcus Bell Ph.D.", "Marcus Bell Ph. D.", "Marcus Bell PhD", "marcus bell phd", "Dr. Marcus Bell", "Dr.Marcus Bell", "DR. MARCUS BELL", "Prof. Dr. Marcus Bell", "Marcus Bell, MBA", "Marcus Bell, MBA, CPA", "Marcus Bell MBA", "Marcus Bell MBA/PhD", "Marcus Bell CPA, CFA", "Marcus Bell M.D.", "Marcus Bell DDS", "Marcus Bell Jr.", "Marcus Bell, Jr.", "Marcus Bell Jr., CPA", "Marcus Bell Sr", "Marcus Bell II", "Marcus Bell III", "Marcus Bell IV", "Marcus Bell the 3rd", "Marcus Bell (he/him)", "Marcus Bell he/him", "Marcus \u201cMarc\u201d Bell", "Marcus Bell | Fractional CFO", "Marcus Bell - CFO", "Marcus Bell Esq."];
eq("a title, degrees, letters after the name, a note and Jr., Sr., II and III drop: one plain first and last name", BELL.filter((n) => plain(n) !== "marcus bell"), []);
eq("accents and a page's curled apostrophe read as before", [plain("Ren\u00e9e Od\u00faya, Ph.D."), plain("Marcus O\u2019Bell") === plain("Marcus O'Bell, CPA"), plain("Marcus Bell-Oduya PhD")], ["renee oduya", true, "marcus bell-oduya"]);
eq("one word, or nothing left after dropping, is no plain name", ["Bell", "Dr. Bell", "Marcus MBA", "MBA", "", "Marcus B.", "Dr. PhD"].map((n) => plain(n)), ["", "", "", "", "", "", ""]);
eq("what is a surname too stays one: Ma, Do and Ba", [plain("Renee Ma"), plain("Renee Dana Ma"), plain("Dana Do"), plain("Dana Ba"), plain("RENEE MA")], ["renee ma", "renee ma", "dana do", "dana ba", "renee ma"]);
{
  const t = performance.now();
  for (const x of ["Dr. ", "(", "a ", "\u201c", "he/", "A.", " - ", "Ph. D. ", "MBA "]) plain(x.repeat(60_000));
  check("a page's endless line instead of a name takes no time", performance.now() - t < 1500 && plain("Marcus Bell") === "marcus bell", `${Math.round(performance.now() - t)} ms`);
}

/* ---------- which removal takes off which name ---------- */
console.log("\nWho a removal takes off");

const ASKED = ["Marcus Bell", "marcus bell", "Marcus Q. Bell", "Marcus Bell Ph.D.", "Dr. Marcus Bell", "Marcus Bell, MBA", "marcus bell mba", "MARCUS BELL MBA", "Marcus Bell Jr."];
const ON_PAGE = ["Marcus Bell", "Marcus Bell Ph.D.", "Marcus Bell PhD", "Dr. Marcus Bell", "Marcus Bell MBA", "MARCUS BELL MBA", "Marcus Bell Jr.", "Marcus Bell III"];
const OTHERS = ["Marcus Green MBA", "Marcus Green Ph.D.", "Dr. Renee Bell", "Marcus Bellamy", "Theo Green Jr."];
eq("whichever way it was typed, it takes off the name whichever way the page writes it", ASKED.flatMap((a) => ON_PAGE.filter((p) => !covers(a, p)).map((p) => `${a} > ${p}`)), []);
eq("  and nobody else: another surname, another first name, the same degree", ASKED.flatMap((a) => OTHERS.filter((p) => covers(a, p)).map((p) => `${a} > ${p}`)), []);
eq("a person whose surname is Mba is still found, whichever way it is written", ["Renee Mba", "RENEE MBA", "renee mba", "Dr. Renee Mba"].flatMap((a) => ["Renee Mba", "RENEE MBA", "Renee D. Mba"].filter((p) => !covers(a, p)).map((p) => `${a} > ${p}`)), []);

{
  const { removableName } = await import("../lib/removeForm");
  eq("the form takes a first and last name, and a whole name another script writes as one word", ["Marcus Bell", "\u738b\u4f1f", "\u30de\u30fc\u30ab\u30b9\u30fb\u30d9\u30eb", "\u041c\u0430\u0440\u043a \u0411\u0435\u043b\u043e\u0432", "Marcus", "\u738b", ""].map((n) => removableName(n)), [true, true, true, true, false, false, false]);
}

/* ---------- on the table ---------- */

const table = await import("../lib/table");
const T = table.tableInternals;
const BASE = "https://post.example.com";
type Fns = Record<string, string>;
const disk = (d = dir) => JSON.parse(readFileSync(path.join(d, "intel.json"), "utf8"));
const url = "https://larkfield.test/team";
const record = (named: Fns, top?: string) => ({
  status: "found",
  checkedAt: iso(-3),
  readAt: iso(-3),
  teamAt: iso(-3),
  teamUrl: url,
  ok: true,
  v: 6,
  by: 6,
  team: true,
  pages: 1,
  functions: Object.fromEntries(Object.entries(named).map(([fn, name]) => [fn, { level: "C-level", kind: "full-time", how: "team page", url, seenAt: iso(-3), name, title: `Chief ${fn} Officer` }])),
  ...(top ? { top: { level: "C-level", kind: "full-time", how: "team page", url, seenAt: iso(-3), name: top, title: "Chief Executive Officer", rank: 0 } } : {}),
});
const put = (companyId: string, rec: unknown, marks: string[] = []) =>
  T.mutate((s) => {
    ((s.leaders ??= {}) as Record<string, unknown>)[companyId] = rec;
    (s.leadersRemoved ??= {})[companyId] = [...marks];
  });
const namedAt = (companyId: string): string[] => {
  const r = disk().leaders?.[companyId];
  return [...Object.values((r?.functions ?? {}) as Record<string, { name?: string }>).flatMap((l) => (l.name ? [l.name] : [])), ...(r?.top?.name ? [r.top.name] : [])].sort();
};
const FNS = ["Sales", "Marketing", "RevOps", "Customer Success", "Technology", "Finance", "Operations", "People", "Product", "Legal"];
const as = (list: string[]): Fns => Object.fromEntries(list.map((n, i) => [FNS[i], n]));
const night = (companyId: string, list: string[]) => table.saveLeaders([outcome(companyId, as(list))], null, new Date().toISOString());

console.log("\nA leader read from the company's website");

{
  const stays = ["Marcus Bellamy", "Marcus Green MBA"];
  const missed: string[] = [];
  const back: string[] = [];
  const wrong: string[] = [];
  for (const asked of ASKED) {
    await put("c_jun", record(as([...ON_PAGE, ...stays])));
    await table.nameOffByName(asked, "Juniper Field");
    let left = namedAt("c_jun");
    missed.push(...left.filter((n) => !stays.includes(n)).map((n) => `${asked} > ${n}`));
    wrong.push(...stays.filter((n) => !left.includes(n)).map((n) => `${asked} > ${n}`));
    // The nights after: the page writes the name another way each time.
    await night("c_jun", [...ON_PAGE, ...stays]);
    left = namedAt("c_jun");
    back.push(...left.filter((n) => !stays.includes(n)).map((n) => `${asked} > ${n}`));
    wrong.push(...stays.filter((n) => !left.includes(n)).map((n) => `${asked} > ${n}, at night`));
  }
  eq("typed 9 ways, the name comes off at once whichever of 8 ways the page writes it", missed, []);
  eq("  and stays off on the next read of the page, written any of the 8 ways", back, []);
  eq("  the others there stay, with the same first name or the same degree too", wrong, []);
}

/** What stands on file after nights that write one name another way each time, the removal kept as it was before the fix. */
async function nightsAfter(asked: string, pages: string[]): Promise<string[]> {
  await put("c_jun", record({}), [oldMark("c_jun", asked)]);
  const kept: string[] = [];
  for (const p of pages) {
    await night("c_jun", [p]);
    if (namedAt("c_jun").length) kept.push(p);
  }
  return kept;
}
eq("a removal already on file for the plain name holds when the page adds MBA, Dr., Ph.D. or Jr. later", await nightsAfter("Marcus Bell", ["Marcus Bell", "Marcus Bell MBA", "Dr. Marcus Bell", "Marcus Bell Ph.D.", "Marcus Bell Jr."]), []);
eq("a removal on file for the name with its degree holds as long as the page writes the degree", await nightsAfter("Marcus Bell Ph.D.", ["Marcus Bell Ph.D.", "Marcus Q. Bell Ph.D."]), []);
// What it keeps is one-way and holds no surname, so nothing can tell whose it is once the degree is gone. An admin asks again for those.
eq("  and is never passed on to the plain name of whoever it fits", await (async () => {
  await put("c_jun", record({}), [oldMark("c_jun", "Marcus Bell MBA")]);
  await night("c_jun", ["Marcus Green MBA"]);
  await night("c_jun", ["Marcus Green"]);
  return [namedAt("c_jun"), disk().leadersRemoved.c_jun.length];
})(), [["Marcus Green"], 1]);
eq("somebody else on that page is kept, night after night", await nightsAfter("Marcus Bell", ["Marcus Green MBA", "Renee Bell", "Marcus Bellamy"]), ["Marcus Green MBA", "Renee Bell", "Marcus Bellamy"]);

await T.mutate((s) => void (s.leadersRemoved = {}));
await put("c_jun", record(as(["Marcus Bell", "Marcus Green"])));
const nobody = [await table.nameOffByName("Bell", "Juniper Field"), await table.nameOffByName("Marcus", "Juniper Field")];
eq("one word is nobody's name: nothing comes off, and nothing is kept", [nobody, namedAt("c_jun"), disk().leadersRemoved?.c_jun ?? []], [[0, 0], ["Marcus Bell", "Marcus Green"], []]);
await table.nameOffByName("Dr. Marcus Bell", "Juniper Field");
await put("c_harb", record(as(["Marcus Bell"])));
await night("c_harb", ["Marcus Bell"]);
eq("a removal is for one company: the same name at another stays", namedAt("c_harb"), ["Marcus Bell"]);
{
  const kept = JSON.stringify(disk().leadersRemoved);
  check("what is kept is a one-way mark, never the name", !/marcus|bell/i.test(kept) && /^\{"c_jun":\["[A-Za-z0-9_-]{20}"\]/.test(kept), kept);
}

/* ---------- credits, and everything else that holds the name ---------- */
console.log("\nCredits, seats, and the other places a name stands");

{
  await put("c_jun", record(as(["Marcus Bell MBA", "Marcus Green"])));
  const v = await table.buildView("tok-dana");
  const there = v.companies.find((c) => c.name === "Juniper Field")!.people;
  const him = T.pubId(recordId("c_jun", "Marcus Bell MBA"));
  check("before: his record from the company's website is there, as the page writes it", there.some((p) => p.id === him) && there.length === 2, there.map((p) => p.id));
  const c0 = v.me!.credits;
  await table.perform("tok-dana", { type: "unlock", entity: "contact", id: him, field: "name" }, BASE);
  const c1 = (await table.buildView("tok-dana")).me!.credits;
  await table.nameOffByName("Marcus Bell", "Juniper Field");
  const after = await table.buildView("tok-dana");
  const left = after.companies.find((c) => c.name === "Juniper Field")!.people;
  eq("typed without the degree the page has, the record goes, and whoever paid for it has the credit back", [left.some((p) => p.id === him), left.length, c0 - c1, after.me!.credits - c1], [false, 1, 1, 1]);
}
{
  await T.mutate((s) => {
    s.leaders = {};
    s.leadersRemoved = {};
    (s.names ??= { claims: [], verified: {}, removed: {} } as never).verified = { ...(s.names as { verified?: Record<string, string> }).verified, e_sure: iso(-1) };
    s.unlocks["e_plain.operator"] = ["m2"];
    s.ledger.push({ memberId: "m2", delta: -1, reason: "unlock", ref: "e_plain.operator", at: iso(-1) } as never);
  });
  const n = await table.nameOffByName("Dr. Marcus Bell", "Larkfield Energy");
  const s = disk();
  const off = (id: string) => s.values[`${id}.operator`]?.status === "removed";
  eq("a seat's name from public profiles comes off too, typed with a title it doesn't have", [n, off("e_plain"), off("e_caps")], [2, true, true]);
  eq("  with the credit back", s.ledger.filter((l: { reason: string; ref: string }) => l.reason === "refund" && l.ref === "e_plain.operator").length, 1);
  eq("  another fractional's seat there, one an admin verified and a seat at another company stay", [off("e_other"), off("e_sure"), off("e_away")], [false, false, false]);
}
{
  const people = (name: string, via: string, id: string) => ({ contact: { id, engagementId: null, companyId: "c_kes", by: "m2", at: iso(-1), ...(via ? { via } : {}) }, name });
  const rows = [people("Marcus Bell, CPA", "suggest", "p_sug"), people("Marcus Green, CPA", "suggest", "p_sug2")];
  await T.mutate((s) => {
    for (const r of rows) {
      s.contacts.push(r.contact as never);
      s.values[`${r.contact.id}.name`] = { value: r.name, by: "m2", at: iso(-1), status: "live" } as never;
    }
    s.peopleSeen = [
      { k: "marcus bell", n: "Marcus Bell MBA", companyId: "c_kes", seenAt: iso(-60), goneAt: iso(-20) },
      { k: "marcus green", n: "Marcus Green MBA", companyId: "c_kes", seenAt: iso(-60), goneAt: iso(-20) },
      { k: "marcus bell", n: "Marcus Bell", companyId: "c_harb", seenAt: iso(-60), goneAt: iso(-20) },
    ] as never;
  });
  await table.nameOffByName("Marcus Bell", "Kestrel Bio");
  const s = disk();
  eq("someone suggested from a member's connections comes off, and only they", rows.map((r) => !!s.values[`${r.contact.id}.name`]), [false, true]);
  eq("the people a page listed before (people moves) keep no name that was taken off there", s.peopleSeen.map((r: { n: string; companyId: string }) => `${r.n}, ${r.companyId}`), ["Marcus Green MBA, c_kes", "Marcus Bell, c_harb"]);
}
{
  await T.mutate((s) => void (s.ownEmails = { p_prospect: { email: "marcus@bellworks.test", at: iso(-1), prospect: true } } as never));
  const asked = await table.forgetAsk("Marcus Bell PhD", "Bellworks Advisory", "marcus@bellworks.test");
  check("their own address on file confirms it, typed with a degree the file doesn't have", !!asked.confirm, asked);
  await table.nameOffByName("Marcus Bell PhD", "Bellworks Advisory");
  const s = disk();
  eq("  and a fractional read from their own site comes off for good", [!!s.ownEmails?.p_prospect, s.ownSitesJob?.people?.p_prospect?.s ?? null], [false, "removed"]);
}
{
  for (const n of ["Marcus Bell MBA", "Marcus Green MBA", "Marcus Bell MBA"]) await table.forgetAsk(n, "Juniper Field", "");
  eq("two people with one first name and one degree are two requests for an admin, and asking twice is one", (disk().forgets?.queue ?? []).filter((x: { status: string }) => x.status === "pending").map((x: { name: string }) => x.name), ["Marcus Bell MBA", "Marcus Green MBA"]);
}
{
  await put("c_kes", record({}), [oldMark("c_kes", "Marcus Bell")]);
  const pub = T.pubId("c_kes");
  eq("Enrich with Clay asks the same: never for someone taken off, however the name is written now", [(await table.clayNameAt(pub, "Marcus Bell MBA")).optedOut, (await table.clayNameAt(pub, "Dr. Marcus Bell")).optedOut, (await table.clayNameAt(pub, "Marcus Green MBA")).optedOut, (await table.clayNameAt(pub, "")).optedOut], [true, true, false, false]);
}

/* ---------- a member's own choice ---------- */
console.log("\nA member who keeps out of view");

await put("c_harb", record({}));
await night("c_harb", ["Renee Oduya", "Renee Oduya CPA", "Dr. Renee Oduya", "Theo Marlow", "Theo Marlow, PhD", "Theo Green MBA", "Renee Ruiz CPA"]);
eq("is not named from a website, with a degree there or on their own profile, and nobody else goes", namedAt("c_harb"), ["Renee Ruiz CPA", "Theo Green MBA"]);

/* ---------- what came back before the fix ---------- */
{
  const w: string[] = [];
  for (const [a, f] of [["Bell, Marcus", "Marcus Bell"], ["Bell, Marcus", "Dr. Marcus Bell PhD"], ["Bell, Marcus, MBA", "Marcus Bell"], ["Bell Jr., Marcus", "Marcus Bell"], ["Bell, Dr. Marcus Q.", "Marcus Bell"], ["van der Berg, Theo", "Theo van der Berg"], ["Marcus Bell", "Bell, Marcus"]]) if (!covers(a, f)) w.push(`${a} > ${f}`);
  for (const [a, f] of [["Bell, Marcus", "Marcus Green"], ["Bell, Marcus", "Renee Bell"], ["Marcus Bell, Finance", "Finance Bell"], ["Bell, MBA", "Marcus Bell"], ["Marcus Bell, CPA", "Marcus Green CPA"]]) if (covers(a, f)) w.push(`not ${a} > ${f}`);
  eq("a last name typed first, with a comma, is the same person", w, []);
}
console.log("\nThe next start");

const started = (d: string, more: Record<string, string> = {}) => {
  const run = spawnSync("npx", ["tsx", HERE], { cwd: ROOT, env: { ...process.env, ...env(d), NAMEOFF_START: "1", ...more }, encoding: "utf8", timeout: 100_000 });
  const line = `${run.stdout}\n${run.stderr}`.split("\n").find((l) => l.startsWith("Names taken off again at start")) ?? null;
  return { ok: run.status === 0, line, said: `${run.stdout}${run.stderr}` };
};
const his = recordId("c_lark", "Marcus Bell MBA");
const old = {
  ...base(),
  leaders: { c_lark: record({ Sales: "Marcus Bell MBA", Marketing: "Marcus Green MBA", Legal: "Vera Lindqvist" }, "Dr. Marcus Bell"), c_harb: record({ Finance: "Theo Ruiz Jr." }), c_jun: record({ Sales: "Marcus Bell MBA" }) },
  leadersRemoved: { c_lark: [oldMark("c_lark", "Marcus Bell")], c_harb: [oldMark("c_harb", "Theo Ruiz")] },
  peopleSeen: [{ k: "marcus bell", n: "Marcus Bell PhD", companyId: "c_lark", seenAt: iso(-60), goneAt: iso(-20) }],
  contacts: [{ id: "p_sug", engagementId: null, companyId: "c_lark", by: "m1", at: iso(-1), via: "suggest" }],
};
Object.assign(old.values, {
  [`${his}.email`]: { value: "mbell@larkfield.test", by: "m1", at: iso(-1), status: "live" },
  "p_sug.name": { value: "Marcus Bell, CPA", by: "m1", at: iso(-1), status: "live" },
  "e_plain.operator": { value: "", by: "seed", at: iso(-9), status: "removed" },
  "e_sure.operator": { value: "", by: "seed", at: iso(-9), status: "removed" },
});
old.unlocks[`${his}.name`] = ["m2"];
old.unlocks["e_caps.operator"] = ["m2"];
old.ledger.push(
  { memberId: "m2", delta: -1, reason: "unlock", ref: `${his}.name`, at: iso(-1) },
  { memberId: "m2", delta: -1, reason: "unlock", ref: "e_caps.operator", at: iso(-1) },
);
const back = folder("back", old);
const first = started(back);
{
  const s = disk(back);
  const rest = { ...s, leaders: { c_lark: s.leaders.c_lark, c_harb: s.leaders.c_harb } };
  check("the start came up, and the state was saved", first.ok, first.said.slice(-600));
  check("a name back on file under another form is off again: the leader, the top leader, the seat, the suggested person", !has(rest, "marcus bell") && !has(rest, "mbell@") && s.values["e_caps.operator"]?.status === "removed", { sales: s.leaders.c_lark.functions.Sales, top: s.leaders.c_lark.top, seat: s.values["e_caps.operator"] });
  eq("  with every credit back that was paid for them, once", s.ledger.filter((l: { reason: string }) => l.reason === "refund").map((l: { ref: string; delta: number; why?: string }) => [l.ref === `${his}.name` ? "name" : l.ref, l.delta, l.why]).sort(), [["e_caps.operator", 1, "name"], ["name", 1, "name"]]);
  eq("  who leads the function stays on file, unnamed", [s.leaders.c_lark.functions.Sales?.level, "name" in (s.leaders.c_lark.functions.Sales ?? {}), "title" in (s.leaders.c_lark.functions.Sales ?? {})], ["C-level", false, false]);
  eq("  the others there stay, and the same name at a company nobody asked about", [s.leaders.c_lark.functions.Marketing?.name, s.leaders.c_lark.functions.Legal?.name, s.leaders.c_jun.functions.Sales === undefined ? null : "still a leader there"], ["Marcus Green MBA", "Vera Lindqvist", "still a leader there"]);
  eq("one line in the log, a count of people and no name", [first.line, /marcus|bell|ruiz/i.test(first.said)], ["Names taken off again at start: 2", false]);
}
const second = started(back);
eq("the start after that finds nobody, and pays nobody twice", [second.line, disk(back).ledger.filter((l: { reason: string }) => l.reason === "refund").length], ["Names taken off again at start: 0", 2]);
const none = started(folder("none", base()));
check("with nobody ever taken off there is nothing to say", none.ok && none.line === null && !!names.plainNameKey, none.line);

/* ---------- somebody else whose name an old removal fits ---------- */
console.log("\nSomebody else");

/** Who is off at each made-up company: seat and person, first somebody else and then the person who asked. */
const offAt = (s: any, hidden: (id: string) => boolean, c: string, i: number) =>
  [0, 1].map((k) => [s.values[`e_${c}_${i}_${k}.operator`]?.status === "removed" ? "seat off" : "seat", hidden(`p_${c}_${i}_${k}`) ? "person off" : "person"].join(", "));
const STAYS = "seat, person", GOES = "seat off, person off";
{
  // As the live code kept them: from the name as it was typed. A member paid to open each person, and a member suggested the other one too.
  const s: any = base();
  s.leadersRemoved = {};
  s.leaders = {};
  PAIRS.forEach(([typed, other], i) => {
    const c = `c_pine_${i}`;
    s.leadersRemoved[c] = [oldMark(c, typed)];
    s.leaders[c] = record({ Sales: other });
    s.contacts.push({ id: `p_s${i}`, engagementId: null, companyId: c, by: "m1", at: iso(-1), via: "suggest" });
    s.values[`p_s${i}.name`] = { value: other, by: "m1", at: iso(-1), status: "live" };
    s.unlocks[`e_${c}_0.operator`] = ["m2"];
    s.unlocks[`p_${c}_0.email`] = ["m2"];
    s.ledger.push({ memberId: "m2", delta: -1, reason: "unlock", ref: `e_${c}_0.operator`, at: iso(-1) }, { memberId: "m2", delta: -1, reason: "unlock", ref: `p_${c}_0.email`, at: iso(-1) });
  });
  const d = folder("else", s);
  const run = started(d);
  const after = disk(d);
  // The old mark is a first and a last word: "marcus ma" is all of Marcus Ma's name, so his it is. Of any two others nobody can say, and an admin is asked.
  const off = PAIRS.flatMap(([, other, , them], i) => [other, them].filter((_, k) => after.values[`e_c_pine_${i}_${k}.operator`]?.status === "removed"));
  eq("an old mark that fits two people there takes neither's seat at the next start, only one whose whole name it is", off, ["Marcus Ma", "Marcus Mba", "Marcus Ma", "Marcus Mba"]);
  eq("  the same for a suggested person", PAIRS.map((_, i) => !!after.values[`p_s${i}.name`]), [true, true, true, false, false, true, true]);
  eq("  nobody else's credits come back, and what was opened on them stays open", [run.ok, after.ledger.filter((l: { reason: string }) => l.reason === "refund").map((l: { ref: string }) => l.ref).sort(), PAIRS.map((_, i) => [`e_c_pine_${i}_0.operator`, `p_c_pine_${i}_0.email`].filter((k) => after.unlocks[k]).length)],
    [true, ["e_c_pine_3_0.operator", "e_c_pine_4_0.operator", "p_c_pine_3_0.email", "p_c_pine_4_0.email"], [2, 2, 2, 0, 0, 2, 2]]);
  const asked = after.forgets.queue.map((x: { name: string; old?: string; status: string }) => `${x.old?.slice(7)} ${x.name} ${x.status}`).sort();
  eq("  an admin gets each name nobody can say it of, once", asked, ["0 Marcus Bell MBA pending", "0 Marcus Green MBA pending", "1 Dr. Anna Bell pending", "1 Dr. Marcus Bell pending", "2 Marcus Bell Jr. pending", "2 Marcus Reed Jr. pending", "3 Marcus Bell MA pending", "4 Marcus Bell MBA pending", "5 Marcus Bell MA pending", "6 Marcus Bell MBA pending"]);
  const said = run.said.split("\n").find((l) => l.startsWith("Old requests to take a name off"));
  eq("  and the log a count, no name", [said, /marcus|anna|bell|green/i.test(run.said)], ["Old requests to take a name off, settled at start: 4 people. Waiting for an admin: 10.", false]);
  eq("  a leader the website names is unnamed for either, as before", PAIRS.map((_, i) => after.leaders[`c_pine_${i}`].functions.Sales?.name ?? null).filter((n, i) => n && [0, 1, 2].includes(i)), []);
  eq("  and the next start changes nothing, and asks nobody twice", [started(d).line, disk(d).ledger.length, disk(d).forgets.queue.length], ["Names taken off again at start: 0", after.ledger.length, 10]);
}
{
  // One person alone fits the old mark: a start later they are off for good, their seat too, and the plain name is kept.
  const s: any = base();
  s.leadersRemoved = Object.fromEntries(ALONE.map((name, i) => [`c_one_${i}`, [oldMark(`c_one_${i}`, name)]]));
  ALONE.forEach((_, i) => {
    s.unlocks[`p_one_${i}.email`] = ["m2"];
    s.ledger.push({ memberId: "m2", delta: -1, reason: "unlock", ref: `p_one_${i}.email`, at: iso(-1) });
  });
  const d = folder("alone", s);
  const run = started(d);
  const after = disk(d);
  const newMark = (c: string, k: string) => createHmac("sha256", SECRET).update(`leader:${c}:${k}`).digest("base64url").slice(0, 20);
  eq(`an old removal typed with a title, a degree or Jr. holds, ${ALONE.length} ways: the seat and the record are off at the next start, the credit back`, [run.ok, ALONE.filter((_, i) => after.values[`e_one_${i}.operator`]?.status !== "removed" || after.unlocks[`p_one_${i}.email`])], [true, []]);
  eq("  the plain name is kept, so it holds however the name is written later", ALONE.filter((n, i) => !after.leadersRemoved[`c_one_${i}`].includes(newMark(`c_one_${i}`, n === "Marcus Ma" ? "marcus ma =" : "marcus bell"))), []);
  eq("  nobody else there goes, and no admin is asked", [(after.forgets?.queue ?? []).length, after.ledger.filter((l: { reason: string }) => l.reason === "refund").length], [0, ALONE.length]);
}
{
  // The table by itself, before any start has looked: the same people are on nobody's record.
  const graph = async () => T.graph(await table.loadSeed(), await table.loadState());
  await T.mutate((s: any) => void (ALONE.forEach((name, i) => (s.leadersRemoved[`c_one_${i}`] = [oldMark(`c_one_${i}`, name)])), PAIRS.forEach(([typed], i) => (s.leadersRemoved[`c_pine_${i}`] = [oldMark(`c_pine_${i}`, typed)]))));
  const now = await graph();
  eq("as the table is built, someone whose old removal fits nobody else there is on nobody's record", ALONE.filter((_, i) => now.contacts.has(`p_one_${i}`) || !now.contacts.has(`p_two_${i}`)), []);
  eq("  and of two it fits, neither goes on a guess", PAIRS.map((_, i) => [0, 1].filter((k) => now.hidden.has(`p_c_pine_${i}_${k}`))), [[], [], [], [0], [0], [1], [1]]);
  // Somebody new comes on file where one mark fits two: an admin is asked about them too, and says who it is.
  await T.mutate((s: any) => {
    s.contacts.push({ id: "p_new", engagementId: null, companyId: "c_pine_0", by: "m1", at: iso(0) });
    s.values["p_new.name"] = { value: "Marcus Reed MBA", by: "m1", at: iso(0), status: "live" };
    // And where nobody was on file yet, the first who fits the mark is the one.
    s.leadersRemoved.c_kes = [oldMark("c_kes", "Marcus Bell MBA")];
    s.contacts.push({ id: "p_first", engagementId: null, companyId: "c_kes", by: "m1", at: iso(0) });
    s.values["p_first.name"] = { value: "Marcus Bell MBA", by: "m1", at: iso(0), status: "live" };
  });
  await T.mutate((s: any) => {
    s.contacts.push({ id: "p_later", engagementId: null, companyId: "c_kes", by: "m1", at: iso(0) });
    s.values["p_later.name"] = { value: "Marcus Green MBA", by: "m1", at: iso(0), status: "live" };
  });
  const g2 = await graph();
  eq("somebody new on file: the first an old mark fits is theirs, and stays off when another comes later", [g2.hidden.has("p_first"), g2.contacts.has("p_later")], [true, true]);
  const queue = () => disk().forgets.queue.filter((x: { old?: string; status: string }) => x.old === "c_pine_0" && x.status === "pending") as { id: string; name: string }[];
  await T.saved?.();
  eq("  where it fits more, each waits for an admin", queue().map((x) => x.name).sort(), ["Marcus Bell MBA", "Marcus Green MBA", "Marcus Reed MBA"]);
  const q = (n: string) => queue().find((x) => x.name === n)!.id;
  await table.perform("tok-vera", { type: "names", op: "forgetDismiss", id: q("Marcus Green MBA") });
  await table.perform("tok-vera", { type: "names", op: "forgetRemove", id: q("Marcus Bell MBA") });
  await T.saved?.();
  const g3 = await graph();
  eq("  an admin's word takes the one off and leaves the other", [g3.hidden.has("p_c_pine_0_1"), g3.contacts.has("p_c_pine_0_0"), g3.contacts.has("p_new")], [true, true, true]);
}
{
  const wrong: string[] = [];
  for (const [i, [typed]] of [...PAIRS, ...SCRIPTS].entries()) {
    const n = await table.nameOffByName(typed, `nor${i}.test`);
    const now = T.graph(await table.loadSeed(), await table.loadState());
    const got = offAt(disk(), (id) => now.hidden.has(id) && !now.contacts.has(id), "c_nor", i);
    if (JSON.stringify(got) !== JSON.stringify([STAYS, GOES]) || n < 2) wrong.push(`${typed}: ${got.join(" / ")}, ${n}`);
  }
  eq("asked for today, the person's seat and their record go and nobody else's, in any script", wrong, []);
  eq("two requests in another script for one name are one for an admin, and another name is another", await (async () => {
    const before = (disk().forgets?.queue ?? []).length;
    for (const n of [SCRIPTS[0][0], SCRIPTS[0][0], SCRIPTS[0][1]]) await table.forgetAsk(n, "Kestrel Bio", "");
    return disk().forgets.queue.length - before;
  })(), 2);
}

/* ---------- two records of one company made one ---------- */
{
  const copy = base();
  const d = folder("copy", {
    ...copy,
    companies: [{ id: "co_copy", name: "Kestrel Bio", by: "m1", at: iso(-5) }],
    values: { "co_copy.website": { value: "https://kestrel.test", by: "m1", at: iso(-5), status: "live" } },
    leadersRemoved: { co_copy: [oldMark("co_copy", "Marcus Bell")] },
  });
  const run = started(d, { RN_MERGE_DUPES: "1", NAMEOFF_LATER: JSON.stringify({ companyId: "c_kes", name: "Marcus Bell" }) });
  const s = disk(d);
  check("a removal asked for at a member's copy of a company holds once the two are one record", run.ok && s.companies.length === 0 && !!s.leaders?.c_kes?.functions.Sales && !has(s.leaders, "marcus bell"), { merged: s.companies.length === 0, sales: s.leaders?.c_kes?.functions.Sales, said: run.ok ? "" : run.said.slice(-400) });
}

/* ---------- one place to ask ---------- */
console.log("\nOne place to ask");

{
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(path.join(ROOT, d), { withFileTypes: true }))
      if (e.isDirectory()) walk(`${d}/${e.name}`);
      else if (/\.tsx?$/.test(e.name)) files.push(`${d}/${e.name}`);
  };
  walk("lib");
  walk("app");
  const lines = files.flatMap((f) => readFileSync(path.join(ROOT, f), "utf8").split("\n").map((l) => ({ f, l })));
  eq("no file compares a name with the members out of view by itself (keepsOut does)", lines.filter((x) => /\b(?:priv|hidden)\.has\((?:nameKey\(|\w+\.nameKey)/.test(x.l)).map((x) => x.f), []);
  eq("no file but lib/table.ts reads the marks of a removal (askedOff does)", [...new Set(lines.filter((x) => /leadersRemoved\s*[?!.[]/.test(x.l) && !/^\s*(?:\*|\/\/)/.test(x.l)).map((x) => x.f))], ["lib/table.ts"]);
}

rmSync(top, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "passed"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
