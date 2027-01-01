/**
 * A warm path opens the company (the owner's decision, 2026-12-10; lib/paths/opens.ts, lib/table.ts knownCompanies):
 *
 *   npx tsx scripts/test-warmopen.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, billing live with
 * made-up keys so Free, the trial and Pro are all here. Every person, company and file is made up.
 *
 *  1. Before any path: every company is locked to the Free member but the one they paid for.
 *  2. The file. A connection who is a person on Merlin's record at the company opens it (by name at that company, by
 *     profile link alone, a named seat holder), named in the table, the paged list, the company's own read, Warm Paths,
 *     the map and the connector, with the reason on the record. No credits move.
 *  3. The guard. A row matched by the company's name alone opens nothing and stays a count; a made-up file naming every
 *     company opens none of them; a seat holder's other seats open nothing (no chain from one open company); a pending
 *     invitation opens nothing.
 *  4. Fellow fractionals. One the member is connected with both ways opens the companies of their seats; one the member
 *     only referred a lead to does not, until they take it; one who keeps out of view never does. On the map a company
 *     still locked carries no fractional's id.
 *  5. Another Free member with no path sees every one of them locked. Pro and the trial read as before.
 *  6. When the path goes, the company locks again: the person set aside, the file deleted, the contacts file deleted,
 *     the connection gone. What they paid for stays. The paged list follows each time.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ym = (monthsAgo: number) => new Date(NOW - monthsAgo * 30.44 * DAY).toISOString().slice(0, 7);
const dir = mkdtempSync(path.join(tmpdir(), "rn-warmopen-"));

/* ---------- the made-up world ---------- */
const NAMES = ["Northwind Clinics", "Cedar and Pine", "Halcyon Freight", "Larkspur Learning", "Bluegate Systems", "Fernhill Software", "Quillmoor", "Kestrel Analytics", "Pinecrest Data", "Redwood Pay", "Sable Works", "Osprey Legal", "Tallgrass Foods", "Mesa Robotics"];
const IDS = NAMES.map((_, i) => `c_${String.fromCharCode(97 + i)}${String.fromCharCode(97 + i)}`);
const [NORTH, CEDAR, HALCYON, LARK, BLUE, FERN, QUILL, KESTREL, PINE, REDWOOD, SABLE, OSPREY, TALL, MESA] = IDS;
const companies = NAMES.map((name, i) => ({ id: IDS[i], fields: { name, website: `${name.toLowerCase().replace(/[^a-z]/g, "")}.example`, industry: i % 3 === 2 ? "Logistics" : "SaaS", employees: "51–200", hq: "Austin, TX" } }));
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end: string | null, more: Record<string, unknown> = {}) => ({
  id,
  companyId,
  fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional" },
  ...more,
});
const PAT = { holderFrom: "public profile", holderKey: "p_0123456789abcdef" };
const engagements = [
  seat("e_lark_rita", LARK, "Marketing", "Rita Okafor", ym(8), null),
  seat("e_osprey_rita", OSPREY, "Marketing", "Rita Okafor", ym(40), ym(20)),
  seat("e_blue_nell", BLUE, "Finance", "Nell Brooks", ym(20), null),
  seat("e_fern_hugo", FERN, "Sales", "Hugo Hiddenqa", ym(12), null),
  // Pat Sample is no member: one person across two companies through Merlin's own link (never a name).
  seat("e_quill_pat", QUILL, "Sales", "Pat Sample", ym(30), ym(10), PAT),
  seat("e_kestrel_pat", KESTREL, "Sales", "Pat Sample", ym(60), ym(40), PAT),
  seat("e_pine_x", PINE, "Sales", "Kim Sample", ym(30), null),
];
const person = (id: string, companyId: string, name: string, slug: string | null, relationship = "Decision maker") => ({ id, companyId, source: "Published engagement", fields: { name, title: "CEO", relationship, ...(slug ? { linkedin: `https://www.linkedin.com/in/${slug}` } : {}) } });
const member = (id: string, name: string) => ({ id, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`, title: "Fractional VP Sales", token: `tok-${id.slice(4)}-0001` });
const seed = {
  builtAt: ago(30),
  members: [member("mem_jo", "Jordan Avery"), member("mem_bo", "Bo Barely"), member("mem_pro", "Pat Proqa"), member("mem_tri", "Tia Trialqa"), member("mem_rita", "Rita Okafor"), member("mem_nell", "Nell Brooks"), member("mem_hugo", "Hugo Hiddenqa"), { id: "mem_ada", name: "Ada Admin", email: "ada.admin@example.com", title: "Admin", token: "tok-ada-0001" }],
  companies,
  engagements,
  contacts: [
    person("p_north", NORTH, "Dana Whitfield", "dana-whitfield-qa"),
    person("p_halcyon", HALCYON, "Cora Deciderqa", "cora-decider-qa"),
    person("p_sable", SABLE, "Lee Setaside", null),
    person("p_tall", TALL, "Ines Invitedqa", "ines-invited-qa"),
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const freeRec = { trialStartedAt: ago(40), trialEndsAt: ago(19) };
const state = {
  ledger: [{ memberId: "mem_jo", delta: -2, reason: "unlock", ref: `${REDWOOD}.identity`, at: ago(3) }],
  values: {},
  unlocks: { [`${REDWOOD}.identity`]: ["mem_jo"] },
  seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
  profiles: {
    ...Object.fromEntries(seed.members.map((m) => [m.id, { function: "Sales", onboarded: true, icp: { industries: ["SaaS", "Logistics"], employees: ["51–200"], revenue: [], countries: [] } }])),
    mem_rita: { function: "Marketing", fractionals: true, onboarded: true },
    mem_nell: { function: "Finance", fractionals: true, onboarded: true },
    mem_hugo: { function: "Sales", fractionals: false, onboarded: true },
  },
  names: {},
  connector: { alerts: {}, grants: [] },
  conversations: [],
  // Jordan and Rita have each other in their contacts (the sweep's pair); Jordan and Hugo too, but Hugo keeps out of view.
  grow: { cap: {}, invites: [], pairs: [{ a: "mem_jo", b: "mem_rita", at: ago(5), files: true }, { a: "mem_hugo", b: "mem_jo", at: ago(5), files: true }], noMail: [], offer: {}, swept: {}, mapSeen: {} },
  // Jordan referred Redwood (open to them) to Nell, who hasn't answered: one-sided.
  peers: { passes: [{ id: "ps_1", by: "mem_jo", to: "mem_nell", companyId: REDWOOD, from: "record", note: "", at: ago(2), status: "new" }], teams: [], invites: [], circles: [], mutes: {}, seen: {} },
  billing: {
    members: {
      mem_jo: freeRec,
      mem_bo: freeRec,
      mem_rita: freeRec,
      mem_nell: freeRec,
      mem_hugo: freeRec,
      mem_pro: { trialStartedAt: ago(60), trialEndsAt: ago(39), proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(39) },
      mem_tri: { trialStartedAt: ago(2), trialEndsAt: new Date(NOW + 19 * DAY).toISOString() },
    },
    events: [],
    payments: [],
    ended: [],
  },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_warmopen",
  STRIPE_WEBHOOK_SECRET: "whsec_test_warmopen",
  STRIPE_PRICE_MONTH: "price_month_warmopen",
  STRIPE_PRICE_YEAR: "price_year_warmopen",
  RN_SIGHT_BUDGET_MS: "5000",
});
for (const k of ["RN_GOOGLE", "RN_PATHS", "RN_SUGGEST", "RN_LOCKED_MATCHES", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN_TEST", "RN_MCP_TEST", "RN_EMAIL_API_URL", "RN_FREE_COMPANY", "RN_RADAR", "RN_INTEL_SEED_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const JO = "tok-jo-0001";
const BO = "tok-bo-0001";
const PRO = "tok-pro-0001";
const TRI = "tok-tri-0001";
const ORIGIN = "https://post.example.com";

// Dana by name at her company; Owen at a company with nobody of that name on record; Cora by her profile link alone;
// Lee by name at Sable (set aside later).
const CONNECTIONS = [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  `Dana,Whitfield,https://www.linkedin.com/in/dana-whitfield-qa,,${NAMES[0]},CEO,12 Mar 2021`,
  `Owen,Reyes,https://www.linkedin.com/in/owen-reyes-qa,,${NAMES[1]},COO,02 Jan 2024`,
  "Cora,Deciderqa,https://www.linkedin.com/in/cora-decider-qa,,,,05 May 2022",
  `Lee,Setaside,https://www.linkedin.com/in/lee-setaside-qa,,${NAMES[10]},CEO,05 May 2022`,
].join("\r\n");
const CONTACTS = `Name,Company,Title,Email\nPat Sample,${NAMES[6]},Fractional VP Sales,\n`;
// The cheap try: a file that names every company on the table, each with an invented person.
const MADE_UP = ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", ...NAMES.map((n, i) => `Fake${String.fromCharCode(65 + i)},Personqa,https://www.linkedin.com/in/fake-person-${i},,${n},CEO,01 Jan 2024`)].join("\r\n");

async function main() {
  const t = await import("../lib/table.ts");
  const T = t.tableInternals;
  const P = await import("../lib/paths/index.ts");
  const O = await import("../lib/paths/opens.ts");
  const W = await import("../lib/paths/ways.ts");
  const G = await import("../lib/grow.ts");
  const TP = await import("../lib/targetsPage.ts");
  const { targetsAsk } = await import("../app/post/ui3/targetsModel.ts");
  const tools = await import("../lib/mcp/tools.ts");
  const PT = await import("../lib/paths/types.ts");
  type View = Awaited<ReturnType<typeof t.buildView>>;
  type WarmView = import("../lib/paths/types.ts").WarmView;
  const pub = (id: string) => T.pubId(id);
  const co = (v: View, id: string) => v.companies.find((c) => c.id === pub(id))!;
  const openIn = (v: View) => IDS.filter((id) => !co(v, id).hidden).map((id) => NAMES[IDS.indexOf(id)]);
  const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");
  const names = (...ids: string[]) => ids.map((id) => NAMES[IDS.indexOf(id)]);
  const jo = (await t.memberForToken(JO))!;
  const ledgerOf = async (id: string) => (await t.loadState()).ledger.filter((l) => l.memberId === id);
  const paged = async (tok: string) => JSON.stringify(await TP.targetsPage(tok, targetsAsk({ tab: "all" }), 0, 200));
  const connector = async (tok: string, id: string) => JSON.stringify(await tools.getCompany({ member: (await t.memberForToken(tok))!, origin: ORIGIN }, { company: pub(id) }).catch((e: Error) => ({ error: e.message })));
  const search = async (tok: string) => JSON.stringify(await tools.searchCompanies({ member: (await t.memberForToken(tok))!, origin: ORIGIN }, { limit: 50 } as never).catch((e: Error) => ({ error: e.message })));
  const warm = async (tok: string) => (await W.warmView(tok, Date.now())) as WarmView;

  /* ---------- 1. before any path of their own file ---------- */
  console.log("\nBefore the file");
  const v0 = await t.buildView(JO);
  const credits0 = v0.me!.credits;
  const ledger0 = (await ledgerOf("mem_jo")).length;
  // Rita is connected both ways from the start: her two companies are open already. Everything else but the paid one is locked.
  check("Free, no file: open are the company they paid for and the two a connected fractional worked with", same(openIn(v0), names(REDWOOD, LARK, OSPREY)), openIn(v0));
  check("a locked company goes out with no name anywhere in the table", !JSON.stringify(v0).includes(NAMES[0]) && !JSON.stringify(v0).includes("northwindclinics.example"));

  /* ---------- 2. the file opens the companies where Merlin has the person on record ---------- */
  console.log("\nThe connections file");
  await P.importConnections(JO, CONNECTIONS);
  await P.importContacts(JO, CONTACTS);
  const v1 = await t.buildView(JO);
  check("a connection on Merlin's record at the company opens it: by name there, by profile link alone, a named seat holder", [NORTH, HALCYON, SABLE, QUILL].every((id) => !co(v1, id).hidden && co(v1, id).name === NAMES[IDS.indexOf(id)]), openIn(v1));
  check("it opens whole, like one of their own: website and logo domain too", co(v1, NORTH).cells.website?.s === "value" && !!JSON.stringify(co(v1, NORTH).cells.website).includes("northwindclinics.example"), co(v1, NORTH).cells.website);
  check("the record says why it is open", co(v1, NORTH).warm === "know" && co(v1, QUILL).warm === "know" && co(v1, LARK).warm === "fellow" && PT.WARM_OPEN_WORDS.know === "Open because you know someone here");
  check("a company they paid for carries no such line", co(v1, REDWOOD).warm === undefined && co(v1, REDWOOD).unlocked === true);
  check("no credits move, and nothing is written to the credit history", v1.me!.credits === credits0 && (await ledgerOf("mem_jo")).length === ledger0, { credits: v1.me!.credits, was: credits0 });
  const pg1 = await paged(JO);
  check("the paged list (Companies) names them", [NORTH, HALCYON, QUILL, LARK].every((id) => pg1.includes(NAMES[IDS.indexOf(id)])) && !pg1.includes(NAMES[1]) && !pg1.includes(NAMES[8]));
  const w1 = await warm(JO);
  const row = (w: WarmView, id: string) => w.rows.find((r) => r.id === pub(id));
  check("Warm Paths names the company and the person", row(w1, NORTH)?.name === NAMES[0] && !row(w1, NORTH)?.locked && JSON.stringify(row(w1, NORTH)).includes("Dana Whitfield"), row(w1, NORTH));
  const map1 = (await G.growMap(JO))!;
  const mapCo = (m: typeof map1, id: string) => m.cos.find((c) => c.id === pub(id));
  check("the map names them: the one from the file and the one through a connected fractional", mapCo(map1, NORTH)?.name === NAMES[0] && mapCo(map1, LARK)?.name === NAMES[3] && mapCo(map1, LARK)!.via.length === 1, [mapCo(map1, NORTH), mapCo(map1, LARK)]);
  const c1 = await connector(JO, NORTH);
  check("the connector's get_company names it, with nothing to unlock for the company", c1.includes(NAMES[0]) && !/"locked":true|Locked company/.test(c1), c1.slice(0, 400));
  check("the connector's search names it too", (await search(JO)).includes(NAMES[0]));
  const s1 = await t.loadState();
  const sd = await t.loadSeed();
  const found = P.foundFor(sd, s1, jo, Date.now());
  const fileOpens = [...O.warmOpensOf(sd, s1, jo).files];
  check("every company the file opens has a first-degree way in on Warm Paths (the same path model, no second matcher)", fileOpens.length === 4 && fileOpens.every((id) => (found.byCompany.get(id)?.first ?? 0) > 0), fileOpens.map((id) => [NAMES[IDS.indexOf(id)], found.byCompany.get(id)?.first]));
  const unlockTry = await t.perform(JO, { type: "unlock", entity: "company", id: pub(NORTH), field: "identity" }, ORIGIN).then((r) => r.message, (e: Error) => e.message);
  check("asking to unlock it spends nothing", (await t.buildView(JO)).me!.credits === credits0, unlockTry);

  /* ---------- 3. the guard ---------- */
  console.log("\nThe guard: a company name alone opens nothing");
  check("a row matched by the company's name alone stays locked", co(v1, CEDAR).hidden === true && co(v1, CEDAR).name !== NAMES[1]);
  check("...and is still counted, never named", w1.lockedWays >= 1 && !JSON.stringify(w1).includes(NAMES[1]) && !JSON.stringify(w1).includes("Owen Reyes"), w1.lockedWays);
  check("a seat holder's other seat opens nothing: one open company never chains to the next", co(v1, KESTREL).hidden === true);
  const world = (await import("../lib/paths/world.ts")).worldOf(sd, s1);
  check("personOpens: the name at the right company", same(O.personOpens(world, { nameKey: "dana whitfield", companyId: NORTH, slug: null }), [NORTH]));
  check("personOpens: the right name at another company is nothing", O.personOpens(world, { nameKey: "dana whitfield", companyId: CEDAR, slug: null }).length === 0);
  check("personOpens: a company with no person is nothing", O.personOpens(world, { nameKey: "fake personqa", companyId: NORTH, slug: null }).length === 0 && O.personOpens(world, { nameKey: null, companyId: NORTH, slug: null }).length === 0);
  check("personOpens: the profile link of a person on record there", same(O.personOpens(world, { nameKey: null, companyId: null, slug: "cora-decider-qa" }), [HALCYON]));
  // The made-up file replaces the real one: every company named, nobody Merlin has on record.
  await P.importConnections(JO, MADE_UP);
  const vFake = await t.buildView(JO);
  check("a made-up file naming every company opens none of them", same(openIn(vFake), names(REDWOOD, LARK, OSPREY, QUILL)), openIn(vFake));
  const wFake = await warm(JO);
  check("...they are counted as waiting at locked companies, which the page explains", wFake.lockedWays >= 8 && PT.LOCKED_WAYS_WHY.length > 0 && /on Merlin's record/.test(PT.LOCKED_WAYS_WHY), wFake.lockedWays);
  check("the daily upload limit still stands", PT.IMPORTS_DAILY === 3);
  // Back to the real file (the third upload of the day is the last one allowed).
  await T.mutate((s) => {
    const p = (s as unknown as { paths: Record<string, { imports?: string[] }> }).paths.mem_jo;
    p.imports = [];
  });
  await P.importConnections(JO, CONNECTIONS);
  // A pending invitation on LinkedIn to someone on record at Tallgrass: not a connection, opens nothing.
  await T.mutate((s) => {
    const p = (s as unknown as { paths: Record<string, { lix?: unknown }> }).paths.mem_jo;
    p.lix = { at: new Date().toISOString(), uses: ["know"], files: [], counts: { invites: 1 }, invites: [{ u: "ines-invited-qa", n: "Ines Invitedqa", out: true }] };
  });
  const vInv = await t.buildView(JO);
  check("an invitation still pending opens nothing", co(vInv, TALL).hidden === true, co(vInv, TALL).name);

  /* ---------- 4. fellow fractionals ---------- */
  console.log("\nFellow fractionals");
  check("a fractional connected both ways opens the companies of their seats, held now or before", !co(vInv, LARK).hidden && !co(vInv, OSPREY).hidden && co(vInv, OSPREY).warm === "fellow");
  check("one the member only referred a lead to opens nothing", co(vInv, BLUE).hidden === true);
  check("one who keeps out of view opens nothing", co(vInv, FERN).hidden === true);
  const map2 = (await G.growMap(JO))!;
  const blue = mapCo(map2, BLUE);
  check("on the map a company still locked carries no fractional's id, and still counts its way", !blue || (blue.locked && blue.name === null && blue.via.length === 0 && blue.ways >= 1), blue);
  check("...and no fractional lists a locked company as theirs", map2.frs.every((f) => f.cos.every((id) => !map2.cos.find((c) => c.id === id)?.locked)), map2.frs.map((f) => [f.name, f.cos.length]));
  await T.mutate((s) => {
    const q = s.peers!.passes.find((x) => x.id === "ps_1")!;
    q.status = "taken";
    q.answeredAt = new Date().toISOString();
  });
  const vTaken = await t.buildView(JO);
  check("once they take the lead, the two are connected and their company opens", !co(vTaken, BLUE).hidden && co(vTaken, BLUE).warm === "fellow");
  check("bothWays: a pair, a taken lead; not a lead nobody answered", O.bothWays(await t.loadState(), "mem_jo", "mem_rita") && O.bothWays(await t.loadState(), "mem_nell", "mem_jo") && !O.bothWays(s1, "mem_jo", "mem_nell") && !O.bothWays(s1, "mem_jo", "mem_bo"));

  /* ---------- 5. everyone else ---------- */
  console.log("\nAnother Free member, the trial and Pro");
  const vb = await t.buildView(BO);
  check("a Free member with no path sees every company locked", openIn(vb).length === 0 && !JSON.stringify(vb).includes(NAMES[0]), openIn(vb));
  check("...in the paged list, the connector and Warm Paths too", !(await paged(BO)).includes(NAMES[0]) && !(await connector(BO, NORTH)).includes(NAMES[0]) && !JSON.stringify(await warm(BO)).includes(NAMES[0]));
  check("...and Jordan's file is nowhere in their answers", !JSON.stringify(vb).includes("Dana Whitfield") || co(vb, NORTH).hidden === true);
  const vp = await t.buildView(PRO);
  check("Pro: every company open, as before, with no warm-path line", openIn(vp).length === IDS.length && vp.me!.openAll === true && vp.companies.every((c) => c.warm === undefined));
  const vt = await t.buildView(TRI);
  check("the trial: companies stay locked until opened, with all of today's opens left", IDS.every((id) => co(vt, id).hidden === true) && vt.me!.proOpens?.left === vt.me!.proOpens?.of && (vt.me!.proOpens?.of ?? 0) > 0, vt.me!.proOpens);
  const va = await t.buildView("tok-ada-0001");
  check("an admin sees every company, with no warm-path line", va.companies.every((c) => !c.hidden && c.warm === undefined));

  /* ---------- 6. the path goes, the company locks again ---------- */
  console.log("\nWhen the path goes");
  const kn = (await P.knownView(JO)) as import("../lib/paths/types.ts").KnownView;
  const lee = kn.people.find((x) => x.name === "Lee Setaside");
  check("Lee is listed among the people they know, at the company the file opened", !!lee && !co(vTaken, SABLE).hidden, lee);
  await P.setAway(JO, lee!.key, true);
  check("Not a relationship: that company locks again", co(await t.buildView(JO), SABLE).hidden === true);
  await P.setAway(JO, lee!.key, false);
  check("...and Undo opens it", !co(await t.buildView(JO), SABLE).hidden);
  check("the paged list has it while it is open", (await paged(JO)).includes(NAMES[0]));
  await P.deleteConnections(JO);
  const vDel = await t.buildView(JO);
  check("the file deleted: its companies lock again", [NORTH, HALCYON, SABLE].every((id) => co(vDel, id).hidden === true && co(vDel, id).warm === undefined), openIn(vDel));
  check("...the contacts file's company and the fractionals' stay", !co(vDel, QUILL).hidden && !co(vDel, LARK).hidden && !co(vDel, BLUE).hidden);
  const pgDel = await paged(JO);
  check("the paged list follows at once: no name left from the deleted file", !pgDel.includes(NAMES[0]) && !pgDel.includes(NAMES[2]) && pgDel.includes(NAMES[6]));
  check("the connector follows", !(await connector(JO, NORTH)).includes(NAMES[0]));
  check("Warm Paths and the map follow", !JSON.stringify(await warm(JO)).includes(NAMES[0]) && !JSON.stringify(await G.growMap(JO)).includes(NAMES[0]));
  await P.deleteContacts(JO);
  check("the contacts file deleted: its company locks again", co(await t.buildView(JO), QUILL).hidden === true);
  await T.mutate((s) => {
    s.grow!.pairs = s.grow!.pairs.filter((p) => !(p.a === "mem_rita" || p.b === "mem_rita"));
  });
  const vEnd = await t.buildView(JO);
  check("the connection gone: the fractional's companies lock again", co(vEnd, LARK).hidden === true && co(vEnd, OSPREY).hidden === true);
  check("what they paid for stays open, and the taken lead's fractional still opens theirs", !co(vEnd, REDWOOD).hidden && !co(vEnd, BLUE).hidden, openIn(vEnd));
  check("from start to end no credit moved and nothing was refunded", vEnd.me!.credits === credits0 && (await ledgerOf("mem_jo")).length === ledger0, { credits: vEnd.me!.credits, ledger: (await ledgerOf("mem_jo")).length });
  process.env.RN_PATHS = "off";
  check("with ways in switched off (RN_PATHS=off) no warm path opens anything", O.warmOpenIds(sd, await t.loadState(), jo).size === 0);
  delete process.env.RN_PATHS;

  /* ---------- 7. the words ---------- */
  console.log("\nThe incentive, said on Free where it applies");
  const src = (f: string) => readFileSync(path.join(import.meta.dirname, "..", f), "utf8");
  const words = [...Object.values(PT.WARM_OPENS), ...Object.values(PT.WARM_OPEN_WORDS), PT.LOCKED_WAYS_WHY];
  check("every line is plain: no em dash, no \"we\", no source named, and each says free or why", words.every((w) => !/[\u2014\u2013]|\bwe\b|\bour\b|linkedin|\bAI\b/i.test(w)) && Object.values(PT.WARM_OPENS).every((w) => /free/.test(w)), words);
  check("Warm Paths says it before the work, and why a matched company is still locked, on Free only", /freePlan && \([\s\S]{0,80}data-warm-opens[\s\S]{0,40}CONNECT_WHAT_FREE/.test(src("app/post/ui3/Warm.tsx")) && /It opens free\./.test(src("app/post/ui3/importModel.ts")) && /!free && \([\s\S]{0,60}data-locked-why[\s\S]{0,40}LOCKED_WAYS_WHY/.test(src("app/post/ui3/Warm.tsx")) && /const freePlan = !c\.me\.openAll && !c\.me\.proOpens;/.test(src("app/post/ui3/Warm.tsx")));
  check("the connect prompts say it (the picker and the panel)", /WARM_OPENS\.line/.test(src("app/post/ui3/ImportPicker.tsx")) && /src === "google" \? WARM_OPENS\.google : WARM_OPENS\.file/.test(src("app/post/network/ConnectPanel.tsx")));
  // Day 1's invite screen (owner, 2026-12-19: minimal text) says only the credit rule; the one-person invite still says it.
  check("the invite prompts say it", !/WARM_OPENS\.invite/.test(src("app/post/ui3/InviteKnown.tsx")) && /WARM_OPENS\.invite/.test(src("app/post/ui3/JourneyInvite.tsx")));
  check("a company opened this way says why on its page", /!hidden && i\.c\.warm \? \([\s\S]{0,120}WARM_OPEN_WORDS\[i\.c\.warm\]/.test(src("app/post/ui3/company/Cards.tsx")));
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${failed ? "FAILED" : "OK"}: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
