/**
 * What the jobs count of a company's size, sales team, teams and departments shows as a signal in the very next answer, with
 * the passes of the state before already kept: Crystal Ball, Home (Today and its moves), and Hiring now as it is worked out anew.
 * In process, on a made-up world. Every company and person here is made up.
 *
 *   npx tsx scripts/test-rises-now.mts      exits 1 on any failure
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-rises-"));
process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const RISES = ["c_size", "c_sales", "c_team", "c_dept"] as const;
const co = (id: string, i: number) => ({ id, fields: { name: `Riseco ${id.slice(2)} ${i}`, website: `riseco${i}.example`, industry: "Software Development", employees: "11–50", hq: "Denver, CO" } });
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({
  // The role below has no day of its own, so it is dated from here: inside the 180 days a posting counts as hiring now.
  builtAt: iso(t0 - 60 * DAY),
  members: [
    { id: "m_sal", name: "Sal Seller", email: "sal@example.com", title: "Fractional VP Sales", token: "tok-rises-sal" },
    { id: "m_mkt", name: "Mia Marketer", email: "mia@example.com", title: "Fractional CMO", token: "tok-rises-mkt" },
    { id: "m_ppl", name: "Pia People", email: "pia@example.com", title: "Fractional CHRO", token: "tok-rises-ppl" },
  ],
  companies: [...RISES, "c_role", "c_quiet"].map(co),
  engagements: [{ id: "e_role", companyId: "c_role", verified: false, fields: { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", status: "Open role", posting: "https://riseco4.example/jobs/1" } }],
  contacts: [],
}));
const icp = { industries: ["SaaS"], employees: [], revenue: [], countries: [] };
const trial = { trialStartedAt: iso(t0 - 3_600_000), trialEndsAt: iso(t0 + 13 * DAY) };
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
  ledger: [], values: {}, unlocks: {},
  seen: { m_sal: iso(t0 - DAY), m_mkt: iso(t0 - DAY), m_ppl: iso(t0 - DAY) },
  profiles: { m_sal: { function: "Sales", onboarded: true, icp }, m_mkt: { function: "Marketing", onboarded: true, icp }, m_ppl: { function: "People", onboarded: true, icp } },
  billing: { members: { m_sal: trial, m_mkt: trial, m_ppl: trial }, events: [], payments: [], ended: [] },
  // As the reads before left them: nothing has risen.
  headcount: { c_size: [{ band: "11–50", at: iso(t0 - 90 * DAY) }] },
}));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "rises-test", RN_LOGO_LOOKUP: "off", RN_OWNSITES: "1", RN_FREE_COMPANY: "off", RN_SCAN_TEST: "1", RN_ADMIN_EMAILS: "nobody@example.com" });
for (const k of ["DATABASE_URL", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN", "RN_REQUIRE_SEED", "RN_RADAR", "RN_VIEWS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};

async function main() {
  const T = await import("../lib/table");
  const Sg = await import("../lib/radar/signals");
  const M = await import("../lib/movesView");
  const Today = await import("../lib/today");
  const H = await import("../lib/hiringNow");
  const { NO_ASK } = await import("../app/post/hiring/hireList");
  const pub = T.tableInternals.pubId;
  const tok = { m_sal: "tok-rises-sal", m_mkt: "tok-rises-mkt", m_ppl: "tok-rises-ppl" };
  type Who = keyof typeof tok;
  const kindsAt = async (w: Who, id: string) => {
    const [ball, day, home, moves, hiring] = [await M.crystalPage(tok[w], null, "auto"), await M.crystalPage(tok[w]), await Today.todayView(tok[w]), await M.movesFor(tok[w]), await H.hiringPage(tok[w], NO_ASK, 0, 100)];
    const has = (x: unknown) => JSON.stringify(x ?? null).includes(`"${pub(id)}"`);
    return { ball: has(ball?.rows), day: has(day?.rows), home: has(home) || has(moves?.wire), hiring: JSON.stringify({ rows: (hiring as { rows?: unknown } | null)?.rows }) };
  };
  const at = iso(t0 - 60_000);
  // A department read counts from the pass's own moment (asOfOf), as it always has, so this one is from the pass before.
  const hourAgo = iso(t0 - 3_600_000);
  const rises: [(typeof RISES)[number], string, Who, string, unknown][] = [
    ["c_size", "headcount", "m_ppl", "headcount", [{ band: "11–50", at: iso(t0 - 90 * DAY) }, { band: "51–200", at }]],
    ["c_sales", "salesBuild", "m_sal", "sales-build", { n: 4, at, rises: [{ at, from: 0, to: 4 }], hist: [] }],
    ["c_team", "teamBuild", "m_mkt", "team-build", { Marketing: { n: 4, at, rises: [{ at, from: 1, to: 4 }], hist: [] } }],
    ["c_dept", "deptHeadcount", "m_sal", "", { dept: { sales: 12 }, total: 45, recentHiresByDept: { sales: 5 }, readAt: hourAgo, source: "test" }],
  ];
  for (const [id, part, who, kind, value] of rises) {
    // Everyone's pages read first, so the passes are kept for the state the rise lands on.
    const was = await kindsAt(who, id);
    const keptBefore = Sg.passStats().builds;
    await kindsAt(who, id);
    check(`${part}: before the rise its company is on none of the pages, and the passes read are the kept ones`, !was.ball && !was.day && !was.home && Sg.passStats().builds === keptBefore, { ...was, hiring: undefined, builds: Sg.passStats().builds - keptBefore });
    await T.tableInternals.mutate((s) => {
      const x = s as unknown as Record<string, Record<string, unknown>>;
      (x[part] ??= {})[id] = value;
    });
    const [seed, s] = [await T.loadSeed(), await T.loadState()];
    const now = Date.now();
    const sigs = [...Sg.detectSignals(seed, s, now - 31 * DAY, now), ...Sg.standingSignals(seed, s, now)].filter((x) => x.companyId === id);
    check(`${part}: the rise is a signal at once`, sigs.length > 0 && (!kind || sigs.some((x) => x.kind === kind)), sigs.map((x) => x.kind));
    const is = await kindsAt(who, id);
    check(`${part}: its company is in Crystal Ball in the next answer`, is.ball, { ...is, hiring: undefined });
    check(`${part}: and on Home`, is.home, { ...is, hiring: undefined });
    check(`${part}: Hiring now, which lists open roles, reads the same as before`, is.hiring === was.hiring && is.hiring.length > 40, is.hiring.slice(0, 200));
  }
  console.log(`${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}
void main();
