/**
 * The California rule, one everywhere (lib/california.ts, BUILD_PLAN part 8): a person's name and
 * email never show when the person is in California, judged by the person's own location, never
 * the company's. Checks the helper, and that each place that shows a person from outside members
 * uses it: the email finder on their own website (scripts/add-own-sites.mjs), seat holders' names
 * from public profiles (scripts/seat-import.mjs, so add-seat-names.mjs and add-past-seats.mjs),
 * ways in (lib/paths/ways.ts, which no longer reads the company's state) and leaders read from
 * company websites (lib/table.ts). The importers themselves run in test-names, test-pastseats and
 * test-ownsites; ways in in test-paths3; leaders in test-leaders-names.
 *
 * Then the people on a company's record, in a made-up world: someone whose record places them in
 * California is on nobody's page, connector answer or search, there or on another record of theirs,
 * with nothing to open; what a member typed about them shows to that member alone; what was paid to
 * open one came back at the start, once, with the counts in the log; everyone else reads as before.
 * Remove my name reaches the same people. A title, a degree or "Jr." on one record and not on another still makes them one
 * person, and never makes somebody else of that first or last name theirs. Every person, company and place here is made up.
 *
 *   npx tsx scripts/test-california.mts
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { californian, inCalifornia, nameMayShow } from "../lib/california";
import { inCalifornia as fromOwnSites } from "../lib/ownsites/types";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
};
const src = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

console.log("The helper");
const ca = ["San Francisco Bay Area", "Oakland, California, United States", "Los Angeles Metropolitan Area", "Irvine, CA", "Greater San Diego Area", "california"];
const notCa = ["Austin, Texas, United States", "Denver, Colorado", "Portland, Oregon", "Cary, NC", "Canada", "", null, undefined];
check("a location in California, by name, by ', CA' or by its cities", ca.every(inCalifornia), ca.filter((x) => !inCalifornia(x)));
check("anywhere else is not", notCa.every((x) => !inCalifornia(x)), notCa.filter((x) => inCalifornia(x)));
check("a person is a Californian by their own location, or the yes an import kept", californian({ location: "Oakland, California" }) && californian({ california: true }) && !californian({ location: "Austin, TX" }) && !californian({}) && !californian(null));
check("their name may show unless they are", nameMayShow({ location: "Denver, Colorado" }) && !nameMayShow({ location: "Palo Alto, California" }) && nameMayShow(null));
check("the own-site finder reads the same rule", fromOwnSites === inCalifornia);

console.log("\nEvery place uses it, by the person");
check("the email finder: a person's own location, through the helper", /californian\(\{ location: r\.person_location \}\)/.test(src("scripts/add-own-sites.mjs")));
const imp = src("scripts/seat-import.mjs");
check("seat holders' names from public profiles: never a Californian, and a rerun takes the name off", /export const inCa = \(r\) => californian\(\{ location: r\.person_location \}\)/.test(imp) && /if \(nameRowOk\(r\)\) continue;/.test(imp));
check("  both importers skip a Californian", /if \(inCa\(r\)\)/.test(src("scripts/add-seat-names.mjs")) && /if \(inCa\(r\)\)/.test(src("scripts/add-past-seats.mjs")));
const names = src("lib/seatName.ts"), ways = src("lib/paths/ways.ts"), net = src("lib/google/index.ts"), same = src("lib/paths/same.ts");
// Until the names already on file are checked again by the importers, ways in also keeps public names hidden at a company based in California (nothing hidden before starts to show).
check("ways in keeps public names hidden at a California company until names on file are re-checked", /region !== "California"/.test(names) && /function publicNameOk/.test(names) && [ways, net, same].every((x) => /from "\.\.\/seatName"/.test(x)));
check("leaders read from websites go through the helper", /const leaderMayShow = \(l: \{ california\?: true \}\) => nameMayShow\(/.test(src("lib/table.ts")));

/* ---------- people on a company's record, in a made-up world ---------- */

/** The second start (below): the same data folder, opened by a process of its own. */
const AGAIN = process.env.CALIFORNIA_AGAIN;
const dir = AGAIN ?? mkdtempSync(path.join(tmpdir(), "rn-california-"));
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_ID_SECRET: "test-id-secret-california",
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "ada@example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: "https://post.example.com",
});
for (const k of ["RN_LEADERS", "RN_ABOUT", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_INTEL_SEED_KEY", "DATABASE_URL", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_GOOGLE", "RN_RADAR", "RN_NAMES"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
const logged: string[] = [];
const say = console.log;
console.log = (...x: unknown[]) => {
  logged.push(x.map(String).join(" "));
  say(...x);
};
const counts = () => logged.find((l) => l.startsWith("People on file no member sees:")) ?? "";

/** Someone in California, the same person as another place writes them, and somebody else at that company. */
const TITLED = [
  ["Marcus Bell", "Marcus Bell, MBA", "Marcus Green, MBA"],
  ["Renee Oduya PhD", "Renee Oduya", "Renee Whitfield PhD"],
  ["Dr. Vera Tran", "Vera Tran", "Dr. Nina Tran"],
  ["Paul Whitlock", "Dr. Paul Whitlock", "Dr. Ruth Whitlock"],
  ["Omar Reyes Jr.", "Omar Reyes", "Omar Lind Jr."],
  ["Kit Arlen", "Kit Arlen Jr.", "Kit Mercer Jr."],
];
if (!AGAIN) {
  const person = (id: string, companyId: string, name: string, fields: Record<string, string>, seat?: string) => ({
    id,
    companyId,
    ...(seat ? { engagementId: seat } : {}),
    fields: { name, title: "Chief Revenue Officer", linkedin: `https://www.linkedin.com/in/${name.toLowerCase().replace(/[^a-z]+/g, "-")}`, email: `${name.split(" ")[0].toLowerCase()}@${companyId.slice(2)}.test`, ...fields },
  });
  const seat = (id: string, companyId: string, operator: string, holderKey: string) => ({
    id,
    companyId,
    holderFrom: "public profile",
    holderKey,
    fields: { source: "Seat scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Active", start: "2025-02", end: "Ongoing", operator },
  });
  const company = (id: string, name: string, hq: string) => ({ id, fields: { name, website: `${id.slice(2)}.test`, industry: "Software", hq } });
  writeFileSync(
    path.join(dir, "intel-seed.json"),
    JSON.stringify({
      builtAt: iso(-2),
      members: [
        { id: "m_ada", name: "Ada Admin", email: "ada@example.com", title: "Founder", token: "tok-ada-ca" },
        { id: "m_sal", name: "Sal Seller", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-sal-ca" },
        { id: "m_mo", name: "Mo Marketer", email: "mo@example.com", title: "Fractional CMO", token: "tok-mo-ca" },
        // Shares a first name and a degree with someone in California.
        { id: "m_grant", name: "Marcus Grant MBA", email: "grant@example.com", title: "Fractional COO", token: "tok-grant-ca" },
        { id: "m_nia", name: "Nia Newcomer", email: "nia@example.com", title: "Fractional CFO", token: "tok-nia-ca" },
      ],
      companies: [
        company("c_alderbrook", "Alderbrook Labs", "Austin, TX"),
        company("c_birchwell", "Birchwell Software", "Denver, CO"),
        company("c_coppervale", "Coppervale Health", "San Francisco, CA"),
        company("c_dunmere", "Dunmere Freight", "Chicago, IL"),
        company("c_kestrel", "Kestrel Bio", "Boston, MA"),
      ],
      engagements: [
        seat("e_lena", "c_alderbrook", "Lena Fogarty", "pk_lena"),
        seat("e_lena2", "c_coppervale", "Lena Fogarty", "pk_lena"),
        seat("e_otis", "c_birchwell", "Otis Lark", "pk_otis"),
        seat("e_bell", "c_kestrel", "Marcus Bell MBA", "pk_bell"),
        seat("e_green", "c_kestrel", "Marcus Green MBA", "pk_green"),
      ],
      contacts: [
        // In California, each by one of the ways the research writes it down.
        person("p_lena", "c_alderbrook", "Lena Fogarty", { location: "Oakland, California, United States" }),
        person("p_piotr", "c_birchwell", "Piotr Vance", { person_location: "San Diego, CA" }),
        person("p_yara", "c_dunmere", "Yara Colt", { california: "yes" }),
        // The same people on a record that says nothing of where they are: one by their profile, one by their name there.
        person("p_lena2", "c_dunmere", "Lena Fogarty", {}),
        person("p_piotr2", "c_birchwell", "Piotr A. Vance", { linkedin: "" }),
        // Everyone else: another state, a company in California, no place on file, a no.
        person("p_tessa", "c_alderbrook", "Tessa Holm", { location: "Austin, Texas, United States" }),
        person("p_cole", "c_coppervale", "Cole Barton", { location: "Reno, Nevada" }),
        person("p_nils", "c_birchwell", "Nils Arden", {}),
        person("p_nora", "c_dunmere", "Nora Quist", { california: "no" }),
        // A degree, a title and "Jr.": in California, the same person written without or with it, and somebody else who has it too.
        ...TITLED.flatMap(([ca, same, other], i) => [person(`p_ca${i}`, "c_kestrel", ca, { location: "Fresno, California" }), person(`p_same${i}`, "c_kestrel", same, {}), person(`p_other${i}`, "c_kestrel", other, { location: "Austin, Texas" })]),
      ],
    }),
  );
  const typed = (value: string, by: string) => ({ value, by, at: iso(-3), status: "live" });
  const paid = (memberId: string, ref: string, delta: number) => ({ memberId, delta, reason: "unlock", ref, at: iso(-4) });
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [paid("m_sal", "p_lena.email", -3), paid("m_mo", "p_piotr.email", -1), paid("m_mo", "e_lena.operator", -1), paid("m_sal", "p_tessa.email", -3), ...TITLED.map((_, i) => paid("m_sal", `p_other${i}.email`, -1)), { memberId: "m_mo", delta: 1, reason: "fill", ref: "p_lena.phone", at: iso(-3) }],
      contacts: [
        // Sal added Piotr by hand, and Mo added someone nobody knows more about.
        { id: "p_hand", companyId: "c_birchwell", engagementId: null, by: "m_sal", at: iso(-3) },
        { id: "p_hana", companyId: "c_dunmere", engagementId: null, by: "m_mo", at: iso(-3) },
      ],
      values: {
        "p_lena.phone": typed("+1 512 555 0147", "m_mo"),
        "p_hand.name": typed("Piotr Vance", "m_sal"),
        "p_hand.email": typed("piotr.by.hand@birchwell.test", "m_sal"),
        "p_hana.name": typed("Hana Bright", "m_mo"),
        "p_hana.email": typed("hana@dunmere.test", "m_mo"),
      },
      unlocks: {
        ...Object.fromEntries(["c_alderbrook", "c_birchwell", "c_coppervale", "c_dunmere", "c_kestrel"].map((c) => [`${c}.identity`, ["m_sal", "m_mo", "m_nia"]])),
        "p_lena.email": ["m_sal"],
        "p_piotr.email": ["m_mo"],
        "e_lena.operator": ["m_mo"],
        "p_tessa.email": ["m_sal"],
        "p_nils.email": [],
        ...Object.fromEntries(TITLED.map((_, i) => [`p_other${i}.email`, ["m_sal"]])),
      },
      leaders: {
        c_alderbrook: {
          status: "found",
          checkedAt: iso(-1),
          ok: true,
          functions: { Sales: { level: "VP", kind: "full-time", how: "text", url: "https://alderbrook.test/team", seenAt: iso(-1), name: "Lena Fogarty", title: "VP Sales" } },
        },
      },
      seen: { m_sal: iso(-1), m_mo: iso(-1), m_nia: iso(-1) },
      profiles: { m_sal: { function: "Sales", onboarded: true }, m_mo: { function: "Marketing", onboarded: true }, m_nia: { function: "Finance", onboarded: true } },
    }),
  );
}

const table = await import("../lib/table");
const T = table.tableInternals;
const BASE = "https://post.example.com";
const view = (tok: string) => table.buildView(tok, { fresh: true });
type V = Awaited<ReturnType<typeof view>>;
const credits = async (tok: string) => (await view(tok)).me!.credits;
const peopleOf = (v: V, co: string) => {
  const c = v.companies.find((x) => x.id === T.pubId(co))!;
  return [...new Map([...(c.people ?? []), ...c.engagements.flatMap((e) => e.people)].map((p) => [p.id, p])).values()];
};
const recOf = (v: V, id: string) => v.companies.flatMap((c) => peopleOf(v, ["c_alderbrook", "c_birchwell", "c_coppervale", "c_dunmere", "c_kestrel"].find((x) => T.pubId(x) === c.id)!)).find((p) => p.id === T.pubId(id));
const cell = (c: unknown) => (c as { s: string; v?: string } | undefined) ?? { s: "none" };
const refused = async (tok: string, a: Record<string, unknown>): Promise<string> => {
  try {
    await table.perform(tok, a as never, BASE);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
const ledgerOf = async (who: string, ref: string) => (await table.loadState()).ledger.filter((l) => l.memberId === who && l.ref === ref);

if (AGAIN) {
  // A second start on what the first one saved: the same counts, nothing given back again.
  const s = await table.loadState();
  say(`AGAIN ${JSON.stringify({ line: counts(), refunds: s.ledger.filter((l) => l.reason === "refund").length })}`);
  process.exit(0);
}

console.log("\nPeople on a company's record");
const HIDDEN = ["Fogarty", "Vance", "Colt"];
const GONE = ["p_lena", "p_piotr", "p_yara", "p_lena2", "p_piotr2"];
const leaks = (x: unknown) => {
  const text = JSON.stringify(x) ?? "";
  return [...HIDDEN, "lena@", "piotr", "yara@", "lena-fogarty", "512 555", ...GONE.map((id) => T.pubId(id))].filter((w) => text.toLowerCase().includes(w.toLowerCase()));
};
const nia = await view("tok-nia-ca");
check("someone in California by the place on their record is nowhere in a member's table: no name, email, profile or record", leaks(nia).length === 0, leaks(nia));
check("  each company lists and counts everyone else alone", ["c_alderbrook", "c_birchwell", "c_coppervale", "c_dunmere"].map((c) => peopleOf(nia, c).length).join() === "1,1,1,2", ["c_alderbrook", "c_birchwell", "c_coppervale", "c_dunmere"].map((c) => peopleOf(nia, c).length));
check("  an admin's table neither", leaks((await view("tok-ada-ca")).companies).length === 0, leaks((await view("tok-ada-ca")).companies));
const shown = ["p_tessa", "p_cole", "p_nils", "p_nora"].map((id) => cell(recOf(nia, id)?.cells.email).s);
check("someone in another state, at a company in California, with no place on file, or with a no: on the record, the email theirs to open", shown.every((x) => x === "locked"), shown);
const seatOf = (v: V, id: string) => v.companies.flatMap((c) => c.engagements).find((e) => e.id === T.pubId(id));
check("a seat under their name from public profiles names nobody, there and at their other companies", ["e_lena", "e_lena2"].every((id) => cell(seatOf(nia, id)?.cells.operator).s === "empty"), ["e_lena", "e_lena2"].map((id) => seatOf(nia, id)?.cells.operator));
check("  another holder's seat keeps its name", cell(seatOf(nia, "e_otis")?.cells.operator).s !== "empty", seatOf(nia, "e_otis")?.cells.operator);

console.log("\nA degree, a title or Jr. on one side only");
const kestrel = peopleOf(nia, "c_kestrel").map((p) => p.id);
const still = (k: string) => TITLED.map((x, i) => ({ who: x[k === "p_ca" ? 0 : k === "p_same" ? 1 : 2], on: kestrel.includes(T.pubId(`${k}${i}`)) }));
check("someone in California is on nobody's record, whichever way another place writes them", [...still("p_ca"), ...still("p_same")].every((x) => !x.on), [...still("p_ca"), ...still("p_same")].filter((x) => x.on));
check("somebody else with the same degree, title or Jr., and the same first or last name, stays on theirs", still("p_other").every((x) => x.on), still("p_other").filter((x) => !x.on));
{
  const s = await table.loadState();
  const kept = TITLED.map((x, i) => [x[2], (s.unlocks[`p_other${i}.email`] ?? []).includes("m_sal") && !s.ledger.some((l) => l.reason === "refund" && l.ref === `p_other${i}.email`)] as const);
  check("  and what was paid to open them stays open, nothing given back", kept.every((x) => x[1]), kept.filter((x) => !x[1]));
  const seatWords = ["e_bell", "e_green"].map((id) => cell(seatOf(nia, id)?.cells.operator).s);
  check("  the seat of the one in California names nobody, though a member has that first name and degree; the other seat keeps its name", seatWords[0] === "empty" && seatWords[1] !== "empty", seatWords);
}

console.log("\nNothing to open or pay for");
const never = await refused("tok-nia-ca", { type: "unlock", entity: "contact", id: T.pubId("p_never_there"), field: "email" });
const niaHad = await credits("tok-nia-ca");
const tries = await Promise.all(GONE.map((id) => refused("tok-nia-ca", { type: "unlock", entity: "contact", id: T.pubId(id), field: "email" })));
check("opening their email answers as for a record that was never there", !!never && tries.every((x) => x === never), { never, tries });
await refused("tok-nia-ca", { type: "unlockMany", items: GONE.flatMap((id) => ["name", "email"].map((field) => ({ entity: "contact", id: T.pubId(id), field }))) });
const opened = Object.entries((await table.loadState()).unlocks).filter(([k, who]) => GONE.some((id) => k.startsWith(`${id}.`)) && who.length);
check("  nor do several at once: no credit moves and nothing opens", (await credits("tok-nia-ca")) === niaHad && !opened.length, { opened, credits: await credits("tok-nia-ca") });

console.log("\nWhat was paid comes back");
const back = async (who: string, ref: string) => (await ledgerOf(who, ref)).filter((l) => l.reason === "refund").reduce((n, l) => n + l.delta, 0);
check("the 3 credits Sal paid for an email, and the 1 and 1 Mo paid for another and for the name on the seat", (await back("m_sal", "p_lena.email")) === 3 && (await back("m_mo", "p_piotr.email")) === 1 && (await back("m_mo", "e_lena.operator")) === 1, [await back("m_sal", "p_lena.email"), await back("m_mo", "p_piotr.email"), await back("m_mo", "e_lena.operator")]);
const sal = await view("tok-sal-ca");
check("  what Sal opened closed with it, and the email of someone outside California stays open", !recOf(sal, "p_lena") && cell(recOf(sal, "p_tessa")?.cells.email).v === "tessa@alderbrook.test" && (await back("m_sal", "p_tessa.email")) === 0, recOf(sal, "p_tessa")?.cells.email);
check("  the credit history says where they came from", sal.ledger.some((l) => l.delta === 3 && l.reason === "refund" && l.company === "Alderbrook Labs"), sal.ledger);
check("one line at the start, with counts and no name", /^People on file no member sees: 18 in California by their own location, 0 who asked for their name to go, and 3 seats without the name of one in California\. Opened for credits before: 3 of them\. Credits given back: 5, 5 at this start\.$/.test(counts()), counts());

console.log("\nWhat a member typed is theirs alone");
const mo = await view("tok-mo-ca");
const mine = recOf(mo, "p_lena");
check("Mo still sees the phone Mo added, and nothing else on that record", cell(mine?.cells.phone).v === "+1 512 555 0147" && ["name", "title", "linkedin", "email"].every((f) => cell(mine?.cells[f as "name"]).s === "empty"), mine?.cells);
const byHand = recOf(sal, "p_hand");
check("Sal still sees the person Sal added by hand, email and all", cell(byHand?.cells.name).v === "Piotr Vance" && cell(byHand?.cells.email).v === "piotr.by.hand@birchwell.test", byHand?.cells);
check("  nobody else does", !recOf(mo, "p_hand") && !recOf(nia, "p_hand") && !recOf(sal, "p_lena"));
check("  the credit Mo earned for it stays", (await ledgerOf("m_mo", "p_lena.phone")).reduce((n, l) => n + l.delta, 0) === 1);

console.log("\nThe connector, and a note to them");
const { makeServer } = await import("../lib/mcp/server");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const server = makeServer({ member: (await table.memberById("m_nia"))!, origin: BASE, app: "claude" } as never);
const [a, b] = InMemoryTransport.createLinkedPair();
await server.connect(b);
const client = new Client({ name: "qa-california", version: "1" });
await client.connect(a);
const call = async (name: string, args: Record<string, unknown> = {}) => ((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content?.[0]?.text ?? "";
const answers = [
  ...(await Promise.all(["c_alderbrook", "c_birchwell", "c_dunmere"].map((c) => call("get_company", { company: T.pubId(c) })))),
  await call("prep_meeting", { company: T.pubId("c_dunmere") }),
  await call("find_clients", {}),
  await call("search_companies", { query: "chief revenue officer in software" }),
];
const people = (JSON.parse(answers[0]) as { people?: { id: string }[] }).people ?? [];
check("get a company, prep a meeting, find clients and search name none of them, nor say anyone more is there", people.length === 1 && people[0].id === T.pubId("p_tessa") && !answers.some((x) => leaks(x).length), { people, leaks: answers.map(leaks) });
const drafts = await Promise.all(["p_piotr", "p_never_there"].map((id) => call("draft_outreach", { person_id: T.pubId(id) })));
check("a note to one of them answers as for a record that was never there", drafts[0].replace(T.pubId("p_piotr"), "") === drafts[1].replace(T.pubId("p_never_there"), ""), drafts);
const { addressProblem } = await import("../lib/send");
const [seedNow, stateNow] = await Promise.all([table.loadSeed(), table.loadState()]);
const niaM = (await table.memberById("m_nia"))!;
const words = ["lena@alderbrook.test", "piotr@birchwell.test", "yara@dunmere.test"].map((m) => addressProblem(seedNow, stateNow, niaM, m));
check("Merlin sends to none of their addresses, whichever way the record says California", !!words[0] && words.every((w) => w === words[0]) && addressProblem(seedNow, stateNow, niaM, "nils@birchwell.test") !== words[0], words);

const added = await table.perform("tok-nia-ca", { type: "addPerson", companyId: T.pubId("c_dunmere"), engagementId: null, person: { name: "Yara Colt", email: "yara.typed@dunmere.test" } } as never, BASE);
check("a member who adds one of them by hand sees what they typed, and nobody else does", !/already/i.test(added.message) && /yara\.typed@/.test(JSON.stringify(await view("tok-nia-ca"))) && !/yara/i.test(JSON.stringify(await view("tok-sal-ca"))), added.message);

console.log("\nRemove my name, for anyone on file");
const salHad = await credits("tok-sal-ca");
await table.perform("tok-sal-ca", { type: "unlock", entity: "contact", id: T.pubId("p_nils"), field: "name" } as never, BASE).catch(() => undefined);
await table.perform("tok-sal-ca", { type: "unlock", entity: "contact", id: T.pubId("p_nils"), field: "email" } as never, BASE);
check("Sal opens an email on the record", cell(recOf(await view("tok-sal-ca"), "p_nils")?.cells.email).v === "nils@birchwell.test" && (await credits("tok-sal-ca")) < salHad);
const off = await table.nameOffByName("Nils Arden", "Birchwell Software");
check("they ask for their name to go: off everyone's table, the credits back", off === 1 && !JSON.stringify(await view("tok-sal-ca")).toLowerCase().includes("nils") && (await credits("tok-sal-ca")) === salHad, { off, credits: await credits("tok-sal-ca"), salHad });
check("  asked twice, it finds nobody more and gives nothing more", (await table.nameOffByName("Nils Arden", "Birchwell Software")) === 0 && (await credits("tok-sal-ca")) === salHad);
await table.nameOffByName("Hana Bright", "Dunmere Freight");
check("someone a member added by hand: off for everyone but the member who typed them", !/hana/i.test(JSON.stringify(await view("tok-sal-ca"))) && cell(recOf(await view("tok-mo-ca"), "p_hana")?.cells.email).v === "hana@dunmere.test");

console.log("\nThe next start");
await new Promise((r) => setTimeout(r, 400));
const refunds = (await table.loadState()).ledger.filter((l) => l.reason === "refund").length;
const r = spawnSync(process.execPath, ["--import", "tsx", new URL(import.meta.url).pathname], { cwd: process.cwd(), env: { ...process.env, CALIFORNIA_AGAIN: dir }, encoding: "utf8", maxBuffer: 1 << 26 });
const again = JSON.parse(/^AGAIN (.*)$/m.exec(r.stdout)?.[1] ?? "{}") as { line?: string; refunds?: number };
check("nothing is given back twice, and the line says so", again.refunds === refunds && /Credits given back: \d+, 0 at this start\.$/.test(again.line ?? ""), { again, refunds, err: r.stderr.slice(-300) });
await client.close();
rmSync(dir, { recursive: true, force: true });

say(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
