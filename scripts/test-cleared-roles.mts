/**
 * ChatGPT gets open roles from cleared sources only (owner, Dec 28, 2026; lib/scan/cleared.ts).
 *
 *  - sourceCleared: a company's own job feed or site, We Work Remotely and Remote OK are cleared; every other board, and a
 *    role whose source is not known, is not;
 *  - a made-up world with cleared and uncleared roles, read through every read tool of the connector (and the ones that
 *    draft, look up, refer and unlock) as ChatGPT: no answer holds a title, link, rate or hours of an uncleared role;
 *  - the same calls in the same world with the uncleared roles taken off the file answer the same, word for word: so no
 *    count, label, order or reason hints that one was left out;
 *  - Claude gets them all, in the same answers, before and after ChatGPT asks;
 *  - the member's own deals, notes and seats stay as they are;
 *  - a posting on We Work Remotely or Remote OK carries the board's name beside its link.
 *
 *   npx tsx scripts/test-cleared-roles.mts
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_TOOLS } from "../lib/mcp/agentTools";
import { boardCredit, sourceCleared } from "../lib/scan/cleared";

type Answers = Record<string, string>;
const DAY = 86_400_000;
const NOW = Number(process.env.CLEARED_NOW) || Date.now();
const iso = (days: number) => new Date(NOW - days * DAY).toISOString();
const ago = (days: number) => iso(days).slice(0, 10);

/* ---------- the world ---------- */
/** Words only an uncleared role holds: its title, link, rate and hours. */
const TRACE = /quillmark|zephyrline|fractionaljobs|findfractionaljobs|remotive|unknown-board|9,?1\d\d|\b3[789]\b hours|37 hours|501/i;
interface Role {
  id: string;
  co: string;
  fn: string;
  title: string;
  source: string;
  url: string;
  cleared: boolean;
  rate?: string;
  closed?: boolean;
  /** Someone held the seat the listing was for. */
  holder?: string;
}
const NOT = { rate: "$9,123/mo" };
const COS: [string, string, Record<string, string | undefined>?][] = [
  ["c_ald", "Alderbrook Labs"], ["c_bir", "Birchwell Software"], ["c_cop", "Coppervale Health", { industry: "Health Care" }], ["c_dun", "Dunmere Freight"], ["c_har", "Harborline Data"],
  ["c_jun", "Juniper Field"], ["c_kes", "Kestrel Bio"], ["c_lar", "Larkfield Energy", { employees: undefined }], ["c_mil", "Millbrook AI"], ["c_nor", "Norwood Dental"], ["c_pin", "Pinecrest Labs"],
];
const site = (id: string) => `${id.slice(2)}-company.example`;
const ROLES: Role[] = [
  { id: "e_ald", co: "c_ald", fn: "Sales", title: "Fractional Head of Sales, Quillmark", source: "fractionaljobs", url: "https://www.fractionaljobs.io/jobs/e-ald", cleared: false },
  { id: "e_bir", co: "c_bir", fn: "Sales", title: "Fractional VP of Sales", source: "weworkremotely", url: "https://weworkremotely.com/remote-jobs/e-bir", cleared: true, rate: "$7,000/mo" },
  // Both kinds at one company, in the member's function.
  { id: "e_cop", co: "c_cop", fn: "Sales", title: "Fractional Sales Leader Zephyrline", source: "findfractionaljobs", url: "https://findfractionaljobs.com/e-cop", cleared: false },
  { id: "e_cop2", co: "c_cop", fn: "Sales", title: "Interim Head of Sales", source: "remoteok", url: "https://remoteok.com/remote-jobs/e-cop2", cleared: true, rate: "$8,000/mo" },
  // The seat an uncleared listing was for: somebody held it.
  { id: "e_dun", co: "c_dun", fn: "Marketing", title: "Fractional CMO Quillmark", source: "remotive", url: "https://remotive.com/e-dun", cleared: false, holder: "Renee Oduya", closed: true },
  { id: "e_har", co: "c_har", fn: "Sales", title: "Fractional Chief Revenue Officer", source: "careers:greenhouse", url: "https://boards.greenhouse.io/harborline/jobs/1", cleared: true },
  // From Merlin's own records: the link says it.
  { id: "e_jun", co: "c_jun", fn: "Sales", title: "Fractional Sales Director", source: "seed", url: `https://careers.${site("c_jun")}/sales`, cleared: true },
  { id: "e_kes", co: "c_kes", fn: "Sales", title: "Fractional Sales Director Zephyrline", source: "seed", url: "https://unknown-board.example/e-kes", cleared: false },
  { id: "e_lar", co: "c_lar", fn: "Sales", title: "Fractional Sales Lead Quillmark", source: "remotive", url: "https://remotive.com/e-lar", cleared: false, closed: true },
  { id: "e_mil", co: "c_mil", fn: "Sales", title: "Fractional Head of Sales Zephyrline", source: "seed", url: "", cleared: false },
  // At a company the member follows, and one they have a seat at.
  { id: "e_nor", co: "c_nor", fn: "Sales", title: "Fractional Sales Leader Quillmark", source: "freehire", url: "https://unknown-board.example/e-nor", cleared: false },
];
const SEATS = [
  { id: "s_ald", companyId: "c_ald", fields: { source: "Published engagement", role: "Fractional CFO", function: "Finance", type: "Fractional", operator: "Renee Oduya", start: "2025-02", end: "2026-10", status: "Ended" } },
  { id: "s_kes", companyId: "c_kes", fields: { source: "Published engagement", role: "Fractional CMO", function: "Marketing", type: "Fractional", operator: "Renee Oduya", start: "2026-06", status: "Active" } },
  // The member's own seat, and their words: a posting board's name in it is theirs to keep.
  { id: "s_nor", companyId: "c_nor", fields: { source: "Published engagement", role: "Fractional Sales Leader", function: "Sales", type: "Fractional", operator: "Marcus Bell", start: "2024-02", end: "2025-04", status: "Ended" } },
];
const CONTACTS = COS.map(([id]) => ({ id: `p_${id}`, companyId: id, fields: { name: "Vera Tran", title: "CEO", source: "Published engagement" } }));
/** The member's own words about a deal. */
const NOTE = "Found them on Remotive: the Quillmark role, $9,123 a month.";

/** No plans on at all, a member on Pro (every company and posting shows), and one in the trial. Agent access is on neither Free nor an ended trial. */
const PLANS = ["No plans", "Pro", "Trial"] as const;
type Plan = (typeof PLANS)[number];

function world(dir: string, without: boolean, plan: Plan) {
  const roles = ROLES.filter((r) => !without || r.cleared || r.holder);
  const engagements = [
    ...roles.map((r) => {
      const listing = !(without && !r.cleared);
      return {
        id: r.id,
        companyId: r.co,
        fields: {
          source: listing ? "Demand scan" : "Published engagement",
          function: r.fn,
          type: "Fractional",
          ...(listing ? { status: r.closed ? "Closed" : "Open role", role: r.title, ...(r.url ? { posting: r.url } : {}), rate: r.rate ?? (r.cleared ? "$6,000/mo" : NOT.rate), hours: r.cleared ? "10" : "37" } : {}),
          ...(r.holder ? { operator: r.holder, start: "2025-05", end: "2026-05", status: "Ended" } : {}),
        },
      };
    }),
    ...SEATS,
  ];
  const tracks = Object.fromEntries(
    roles
      .filter((r) => !(without && !r.cleared))
      .map((r) => [`scan:${r.id}`, { engagementId: r.id, companyId: r.co, firstSeen: iso(3), lastSeen: iso(0.2), closedAt: r.closed ? iso(2) : null, ...(r.closed ? { closedBy: "scan" } : {}), url: r.url, source: r.source, postedAt: iso(3) }]),
  );
  const seed = path.join(dir, "seed.json");
  writeFileSync(
    seed,
    JSON.stringify({
      builtAt: iso(30),
      members: [
        { id: "m1", name: "Marcus Bell", email: "marcus@example.com", title: "Fractional CRO", token: "tok-marcus" },
        { id: "m2", name: "Renee Oduya", email: "renee@example.com", title: "Fractional CMO", token: "tok-renee" },
        { id: "m9", name: "Dana Whitfield", email: "dana@example.com", title: "Founder", token: "tok-dana" },
      ],
      companies: COS.map(([id, name, more]) => ({ id, fields: { name, website: site(id), industry: "SaaS", employees: "51-200", revenue: "$5M–$20M", hq: "Austin, Texas, United States", ...more } })),
      engagements,
      contacts: CONTACTS,
    }),
  );
  const row = (k: string, c: string, kind: string, l: string, w: string) => ({ k, c, kind, l, b: "High", w, a: ago(1), h: [0, 1], s: 0.6 });
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      // What the listing said about its company.
      values: without ? {} : { "c_lar.employees": { value: "501-1000", by: "scan", at: iso(3), status: "live" }, "c_lar.about": { value: "Quillmark is what Larkfield Energy sells to 40 utilities in Texas.", by: "scan", at: iso(3), status: "live" } },
      unlocks: {}, verifications: {}, seen: {}, billing: { members: plan === "Pro" ? { m1: { trialStartedAt: iso(40), trialEndsAt: iso(19), proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: iso(19), subscriptionId: "sub_made_up" } } : { m1: { trialStartedAt: iso(2), trialEndsAt: new Date(NOW + 19 * DAY).toISOString() } } },
      profiles: { m1: { function: "Sales", icp: { industries: ["SaaS", "Health Care"], employees: [], revenue: [], countries: [] } }, m2: { function: "Marketing" } },
      follows: { m1: ["c_ald", "c_bir", "c_lar", "c_nor"] },
      scan: { lastRunAt: iso(0.2), lastOkAt: iso(0.2), sources: [], roles: tracks },
      peers: {
        teams: [], invites: [], circles: [], mutes: {}, seen: {},
        passes: [
          { id: "lp_1", by: "m2", to: "m1", companyId: "c_ald", ...(without ? {} : { roleId: "e_ald" }), from: "record", note: "A good one for you.", at: iso(1), status: "new" },
          { id: "lp_2", by: "m2", to: "m1", companyId: "c_bir", roleId: "e_bir", from: "record", note: "This too.", at: iso(1), status: "new" },
        ],
      },
      inbox: {
        m1: [
          ...(without ? [] : [
            { id: "roles:1", at: iso(1), kind: "roles", line: "New open role: Fractional Head of Sales, Quillmark", sub: "On your list Sales", href: "/?v=hiring", alert: "list:x" },
            { id: "fact:1", at: iso(1), kind: "fact", line: "New at Alderbrook Labs: a new open role and the job posting", sub: "A company you follow", href: "/?v=hiring", alert: "follows" },
          ]),
          { id: "hire:1", at: iso(1), kind: "hire", line: "A company on your list hired a Finance leader", sub: "On your list Sales", href: "/", alert: "list:x" },
        ],
      },
      radar: {
        lastRunAt: iso(0.1), lastRunDay: ago(0), stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 }, seen: {},
        members: {
          m1: {
            sent: {},
            days: {
              [ago(0)]: [
                ...(without ? [] : [
                  row("role:PUB:e_ald", "c_ald", "role", "New open role: Fractional Head of Sales, Quillmark", "Open now · a direct opening in Sales"),
                  row("role:PUB:e_mil", "c_mil", "role", "Open role: Fractional Head of Sales Zephyrline", "Open now · a direct opening in Sales"),
                  row("role:PUB:e_cop", "c_cop", "role", "New open role: Fractional Sales Leader Zephyrline", "Open now · a direct opening in Sales"),
                ]),
                row("role:PUB:e_cop2", "c_cop", "role", "New open role: Interim Head of Sales", "Open now · a direct opening in Sales"),
                row("role:PUB:e_bir", "c_bir", "role", "New open role: Fractional VP of Sales", "Open now · a direct opening in Sales"),
                { ...row("tenure:x", "c_kes", "adjacent", "Hired a fractional Marketing leader", "Fractional Marketing leader hired 6 months ago · Sales usually follows"), b: "Medium" },
              ],
            },
          },
        },
      },
    }),
  );
  return seed;
}

/* ---------- one world, asked as one process (a child of this script) ---------- */
async function child(dir: string, seed: string, out: string) {
  Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seed, RN_ADMIN_EMAILS: "dana@example.com", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "test-id-secret-not-real", RN_PATHS: "1", RN_GOOGLE: "1", RN_MCP_OPENAI_UNLOCK: "1", NODE_ENV: "test" });
  if (process.env.CLEARED_PLAN !== "No plans")
    Object.assign(process.env, { RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_made_up", STRIPE_WEBHOOK_SECRET: "whsec_made_up", STRIPE_PRICE_MONTH: "a", STRIPE_PRICE_YEAR: "b", STRIPE_PRICE_CLOSE_MONTH: "c", STRIPE_PRICE_CLOSE_YEAR: "d", STRIPE_PRICE_TOPUP: "e", STRIPE_PRICE_AIPACK: "f" });
  for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ABOUT", "RN_SCAN", "DATABASE_URL"]) delete process.env[k];
  console.log = console.warn = () => {};
  if (!process.env.CLEARED_KEEP) console.error = () => {};
  const t = await import("../lib/table");
  const S = await import("../lib/mcp/server");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const T = t.tableInternals;
  // The Crystal Ball rows name a role by its public id, which only the server can work out.
  await T.mutate((s) => {
    for (const x of Object.values(s.radar!.members.m1.days ?? {}).flat()) x.k = x.k.replace(/PUB:(\w+)/, (_, id: string) => T.pubId(id));
  });
  const pub = (id: string) => T.pubId(id);
  // A member has 60 calls a minute: a minute passes after every 50.
  const real = Date.now;
  let asked = 0;
  let later = 0;
  Date.now = () => real() + later;
  const pace = () => void (++asked % 50 === 0 && (later += 61_000));
  const listed: string[] = [];
  const connect = async (openai: boolean) => {
    const server = S.makeServer({ member: (await t.memberById("m1"))!, origin: "https://merlin.example", app: openai ? "ChatGPT" : "Claude", openai });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "qa", version: "1" });
    await client.connect(a);
    if (openai) listed.push(...(await client.listTools()).tools.map((x) => x.name));
    return async (name: string, args: Record<string, unknown> = {}) => {
      pace();
      const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[] };
      return r.content.map((x) => x.text).join("\n");
    };
  };
  const claude = await connect(false);
  const gpt = await connect(true);
  const made: Answers = {};
  // What the member has of their own: a network, a deal with a note, a case study and a saved search.
  made["save_my_network"] = await claude("save_my_network", { member_agreed: true, entries: COS.map(([id], k) => ({ company: site(id), person_name: `Vera Tran`, person_title: "CEO", emails: 20 + k, both_ways: true, last_contact: ago(20) })) });
  await claude("alerts", { action: "save", name: "Sales roles", function: "Sales" });
  await t.perform("tok-marcus", { type: "unlock", entity: "company", id: pub("c_ald"), field: "identity" } as never, "https://merlin.example").catch(() => {});
  await t.perform("tok-marcus", { type: "pipeline.sent", companyId: pub("c_ald"), channel: "email", mark: true } as never, "https://merlin.example");
  made["note"] = await claude("update_pipeline", { company_id: pub("c_ald"), action: "note", note: NOTE });
  await claude("save_evidence_case", { title: "Pipeline rebuilt", problem: "No steady pipeline.", what_i_did: "Set up one weekly review.", numbers: "Meetings went from 4 to 9 a month." });
  const calls: [string, string, Record<string, unknown>?][] = [
    ["search_companies", "search_companies", { limit: 25 }],
    ["search_companies, Sales", "search_companies", { function: "Sales", limit: 25 }],
    ["search_companies, hiring now", "search_companies", { hiring_now: true, limit: 25 }],
    ["search_companies, fractional friendly", "search_companies", { fractional_friendly: true, limit: 25 }],
    ["search_companies, in words", "search_companies", { query: "SaaS companies hiring a fractional Sales leader", limit: 25 }],
    ["list_open_roles", "list_open_roles", { limit: 40 }],
    ["list_open_roles, Sales", "list_open_roles", { function: "Sales", limit: 40 }],
    ["find_clients", "find_clients", { limit: 10 }],
    ["find_clients, Marketing", "find_clients", { function: "Marketing", limit: 10 }],
    ["find_company", "find_company", { name: "Alderbrook Labs" }],
    ["my_account", "my_account"],
    ["my_saved_searches", "my_saved_searches"],
    ["my_network", "my_network"],
    ["my_voice", "my_voice"],
    ["my_pipeline", "my_pipeline"],
    ["todays_moves", "todays_moves"],
    ["weekly_changes", "weekly_changes"],
    ["rate_benchmarks", "rate_benchmarks", { function: "Sales" }],
    ["list_peers", "list_peers"],
    ["leads_passed_to_me", "leads_passed_to_me"],
    ["list_evidence", "list_evidence"],
  ];
  for (const [id, name] of COS)
    calls.push(
      [`get_company, ${name}`, "get_company", { company: pub(id) }],
      [`prep_meeting, ${name}`, "prep_meeting", { company: pub(id) }],
      [`draft_outreach, ${name}`, "draft_outreach", { company: pub(id) }],
      [`ways_in, ${name}`, "ways_in", { company_id: pub(id) }],
      [`match_evidence, ${name}`, "match_evidence", { company_id: pub(id) }],
      [`pass_lead, ${name}`, "pass_lead", { company_id: pub(id) }],
      [`unlock, ${name}`, "unlock", { entity: "company", id: pub(id), field: "everything" }],
    );
  const all = async (ask: typeof gpt) => {
    const got: Answers = {};
    for (const [key, name, args] of calls) got[key] = await ask(name, args);
    return got;
  };
  const before = await all(claude);
  const chatgpt = await all(gpt);
  const after = await all(claude);
  // By the role itself: its id is one ChatGPT was never given.
  const direct: Answers = { unlock: await gpt("unlock", { entity: "seat", id: pub("e_ald"), field: "role" }), pass: await gpt("pass_lead", { company_id: pub("c_ald"), peer_id: pub("m2"), role_id: pub("e_ald") }) };
  // Ids Merlin makes up as it goes (a deal's, a case's, a saved search's) are never the same twice.
  const plain = (a: Answers): Answers => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.replace(/"(pl|al_|ev_)[\w-]{8,}"/g, '"$1"')]));
  writeFileSync(out, JSON.stringify({ listed, made, claude: plain(before), chatgpt: plain(chatgpt), after: plain(after), direct, ids: Object.fromEntries(ROLES.map((r) => [r.id, pub(r.id)])) }));
}

/* ---------- the checks ---------- */
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     got ${typeof detail === "string" ? detail : JSON.stringify(detail, null, 1)}`}`);
}
/** The first place two answers differ, with a little of each. */
function differs(a: string, b: string): string {
  let k = 0;
  while (k < a.length && a[k] === b[k]) k++;
  return `...${a.slice(Math.max(0, k - 120), k + 160)}\n     not ...${b.slice(Math.max(0, k - 120), k + 160)}`;
}

function rules() {
  console.log("\nWhich source is cleared");
  const own = "harborline.example";
  for (const [what, role, want] of [
    ["the company's own Greenhouse feed", { source: "careers:greenhouse", url: "https://boards.greenhouse.io/harborline/jobs/1" }, true],
    ["the same feed by its other name", { source: "greenhouse", url: "https://job-boards.greenhouse.io/harborline/jobs/1" }, true],
    ["a Lever feed", { source: "careers:lever", url: "https://jobs.lever.co/harborline/1" }, true],
    ["a feed whose jobs open on the company's own site", { source: "careers:greenhouse", url: "https://careers.harborline.example/jobs?gh_jid=1", site: own }, true],
    ["We Work Remotely", { source: "weworkremotely", url: "https://weworkremotely.com/remote-jobs/x" }, true],
    ["Remote OK", { source: "remoteok", url: "https://remoteok.com/remote-jobs/1" }, true],
    ["fractionaljobs.io", { source: "fractionaljobs", url: "https://www.fractionaljobs.io/jobs/x" }, false],
    ["  even when it links to the company's own feed", { source: "fractionaljobs", url: "https://jobs.lever.co/harborline/1" }, false],
    ["findfractionaljobs.com", { source: "findfractionaljobs", url: "https://findfractionaljobs.com/x" }, false],
    ["Remotive", { source: "remotive", url: "https://remotive.com/x" }, false],
    ["a board nobody has cleared", { source: "freehire", url: "https://freehire.me/x" }, false],
    ["a source with a new name", { source: "careers:somethingnew", url: "https://boards.greenhouse.io/harborline/jobs/1" }, false],
    ["a cleared board, with a link on one that is not", { source: "remoteok", url: "https://remoteok.com/remote-jobs/1", urls: ["https://remotive.com/x"] }, false],
    ["no source said, on the company's own site", { source: "seed", url: "https://www.harborline.example/careers/1", site: `https://${own}` }, true],
    ["no source said, on a job feed", { url: "https://jobs.ashbyhq.com/harborline/1" }, true],
    ["no source said, on another site", { source: "seed", url: "https://jobs.example/1", site: own }, false],
    ["no source said, on a site that only ends like the company's", { url: "https://notharborline.example/1", site: own }, false],
    ["no source said, on a board on file as the company's website", { url: "https://www.fractionaljobs.io/x", site: "fractionaljobs.io" }, false],
    ["no source and no link", { source: "seed", url: "", site: own }, false],
    ["nothing at all", {}, false],
  ] as const) check(`${want ? "cleared" : "not cleared"}: ${what}`, sourceCleared(role) === want);
  check("Remote OK and We Work Remotely are credited by name, and nothing else is", boardCredit("https://remoteok.com/remote-jobs/1") === "Remote OK" && boardCredit("https://weworkremotely.com/x") === "We Work Remotely" && boardCredit("https://boards.greenhouse.io/x") === null && boardCredit("https://notremoteok.com/x") === null && boardCredit(null) === null);
}

interface Got { listed: string[]; made: Answers; claude: Answers; chatgpt: Answers; after: Answers; direct: Answers; ids: Record<string, string> }
function ask(without: boolean, plan: Plan): Got {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-cleared-"));
  try {
    const seed = world(dir, without, plan);
    const out = path.join(dir, "answers.json");
    const r = spawnSync("npx", ["tsx", fileURLToPath(import.meta.url), "--world", dir, seed, out], { encoding: "utf8", env: { ...process.env, CLEARED_NOW: String(NOW), CLEARED_PLAN: plan }, timeout: 280_000 });
    if (r.status !== 0) throw new Error(`the world could not be read: ${(r.stderr || r.stdout || String(r.error)).slice(-2000)}`);
    // CLEARED_KEEP=dir: the answers and what the server said, to read.
    if (process.env.CLEARED_KEEP) {
      const name = `${plan.replace(" ", "")}-${without ? "without" : "with"}`;
      writeFileSync(path.join(process.env.CLEARED_KEEP, `${name}.json`), readFileSync(out));
      writeFileSync(path.join(process.env.CLEARED_KEEP, `${name}.log`), r.stderr);
    }
    return JSON.parse(readFileSync(out, "utf8")) as Got;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--world") {
  await child(process.argv[3], process.argv[4], process.argv[5]);
  process.exit(0);
}
rules();
function read(plan: Plan) {
  const got = ask(false, plan);
  const clean = ask(true, plan);

  console.log(`\n${plan}: the world itself`);
  const OK = (t: string) => t.trim().startsWith("{") && !t.startsWith('{"error"');
  const failedCalls = Object.entries(got.chatgpt).filter(([, a]) => !OK(a)).map(([k, a]) => `${k}: ${a.slice(0, 160)}`);
  check(`every one of the ${Object.keys(got.chatgpt).length} calls answers ChatGPT`, failedCalls.length === 0, failedCalls);
  const roleOf = (t: string) => new Set(((JSON.parse(t).roles ?? []) as { seat_id: string }[]).map((r) => r.seat_id));
  const openNow = ROLES.filter((r) => !r.closed);
  check("Claude lists every open role", openNow.every((r) => roleOf(got.claude.list_open_roles).has(got.ids[r.id])), [...roleOf(got.claude.list_open_roles)]);
  const seen = Object.entries(got.claude).filter(([, a]) => TRACE.test(a)).map(([k]) => k);
  for (const k of ["list_open_roles", "find_clients", "get_company, Alderbrook Labs", "prep_meeting, Alderbrook Labs", "todays_moves", "weekly_changes"]) check(`Claude is told of an uncleared role by ${k}`, seen.includes(k), seen);

  check("  and of a fact read from one", /501/.test(got.claude["get_company, Larkfield Energy"]), got.claude["get_company, Larkfield Energy"].slice(0, 500));
  if (plan === "Pro") check("  and by leads_passed_to_me", seen.includes("leads_passed_to_me"), got.claude.leads_passed_to_me.slice(0, 300));
  // Proposals, Granola calls and prepared calls are behind their own switches, and off here.
  const held = new Set(["get_proposal_kit", "list_proposal_templates", "get_proposal", "list_granola_calls", "get_call_prep"]);
  const asked = new Set(Object.keys(got.chatgpt).map((k) => k.split(",")[0]));
  const missed = got.listed.filter((n) => AGENT_TOOLS.some((x) => x.tool === n && x.group === "read") && !asked.has(n) && !held.has(n));
  check("every read tool ChatGPT is offered is asked", got.listed.length > 20 && missed.length === 0, missed);

  console.log(`\n${plan}: ChatGPT`);
  const wantRoles = openNow.filter((r) => r.cleared).map((r) => got.ids[r.id]).sort();
  check("list_open_roles gives the cleared ones, and counts them alone", JSON.stringify([...roleOf(got.chatgpt.list_open_roles)].sort()) === JSON.stringify(wantRoles) && JSON.parse(got.chatgpt["list_open_roles, Sales"]).total === wantRoles.length, [...roleOf(got.chatgpt.list_open_roles)]);
  for (const [k, a] of Object.entries(got.chatgpt)) {
    // The member's own note comes back as they wrote it: my_pipeline is checked below.
    const words = a.split(JSON.stringify(NOTE).slice(1, -1)).join("");
    const hit = TRACE.exec(words);
    const id = ROLES.find((r) => !r.cleared && !r.holder && words.includes(got.ids[r.id]));
    if (hit || id) check(`${k}: no trace of an uncleared role`, false, hit ? words.slice(Math.max(0, hit.index - 200), hit.index + 160) : id);
    else passed++;
    const want = clean.chatgpt[k];
    if (a !== want) check(`${k}: the same as where the role was never on file`, false, differs(a, want));
    else passed++;
  }
  check("no answer to ChatGPT holds a trace of an uncleared role, and each is the same as where it was never on file", failed === 0);
  check("unlock does not know the role", !OK(got.direct.unlock) && !TRACE.test(got.direct.unlock), got.direct.unlock.slice(0, 300));
  check("pass_lead does not take the role", !TRACE.test(got.direct.pass) && !/about_open_role/.test(got.direct.pass), got.direct.pass.slice(0, 300));
  check("the member's own note is there word for word", got.chatgpt.my_pipeline.includes(JSON.stringify(NOTE).slice(1, -1)), got.chatgpt.my_pipeline.slice(0, 300));
  check("their own seat is there", /"yours":\s*true/.test(got.chatgpt["get_company, Norwood Dental"]), got.chatgpt["get_company, Norwood Dental"].slice(0, 300));
  if (plan === "Pro") check("who held the seat an uncleared listing was for is there, without the listing", /"seat_holder":\s*"Renee/.test(got.chatgpt["get_company, Dunmere Freight"]), got.chatgpt["get_company, Dunmere Freight"].slice(0, 600));

  if (plan === "Pro") console.log(`\n${plan}: the boards' names`);
  // Only where the plan shows the postings.
  if (plan === "Pro") for (const [who, a] of [["Claude", got.claude], ["ChatGPT", got.chatgpt]] as const) {
    const src = new Map(((JSON.parse(a.list_open_roles).roles ?? []) as { seat_id: string; source?: string }[]).map((r) => [r.seat_id, r.source]));
    check(`${who}: Remote OK and We Work Remotely are named beside their postings, a company's own feed is not`, src.get(got.ids.e_cop2) === "Remote OK" && src.get(got.ids.e_bir) === "We Work Remotely" && src.get(got.ids.e_har) === undefined, [...src]);
    check(`${who}: on the company's record too`, /"source":\s*"Remote OK"/.test(a["get_company, Coppervale Health"]), a["get_company, Coppervale Health"].slice(0, 400));
  }

  console.log(`\n${plan}: Claude after ChatGPT asked`);
  const moved = Object.keys(got.claude).filter((k) => got.claude[k] !== got.after[k]);
  check("every answer is the one it had before", moved.length === 0, moved.map((k) => `${k}: ${differs(got.after[k], got.claude[k])}`));
}
for (const plan of PLANS) read(plan);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
