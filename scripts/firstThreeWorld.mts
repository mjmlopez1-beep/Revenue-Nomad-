/**
 * A made-up world for Merlin's first three recommendations (scripts/test-first-three.mts, and by hand for timings):
 * a new fractional VP of Sales whose ideal client is US SaaS, 11 to 200 people, B2B, sales-led, mid-market, $15K to $50K
 * deals, 30 to 90 day cycles (8 parts), and ten companies, each built to test one rule of the first three:
 *
 *   c_ae     an Account Executive opening at a company where 3 of the 8 parts are on file      (supporting, thin fit)
 *   c_se     a "Sales Executive, UK&I" opening at a full-fit US company                         (supporting, outside the US)
 *   c_fc     a Field Sales Consultant opening at a full-fit company                             (supporting)
 *   c_vp     a Fractional VP Sales opening posted 12 days ago, full fit                         (leadership, in)
 *   c_need   a Sales Engineer, a BDR and an Account Executive opened in the last 60 days, no Sales leader  (leadership need, in)
 *   c_exp    a Head of Sales opening the last scan did not list                                 (unverified, out)
 *   c_gf     a "Fractional VP Sales, EMEA" opening at a full-fit company                        (outside the US, out)
 *   c_thin   a Fractional CRO opening where only the industry is on file                        (thin fit, out)
 *   c_int    an Interim Head of Sales opening posted 70 days ago, full fit                      (leadership, in)
 *   c_dir    a Director of Sales opening posted 3 days ago, 6 of 8 parts on file                (leadership, in)
 *
 * Every company, person and token here is made up. writeWorld(dir) writes intel-seed.json and intel.json there.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
export const VP_TOKEN = "tok-first3-vp";
export const VP_ID = "mem_first3";
export const ICP = {
  industries: ["SaaS"],
  employees: ["11–50", "51–200"],
  revenue: [] as string[],
  countries: ["United States"],
  businessModel: ["B2B"],
  motion: ["Sales-led"],
  customerSize: ["Mid-market"],
  dealSize: ["$15K–$50K"],
  salesCycle: ["30–90 days"],
};

export function writeWorld(dir: string, t0 = Date.now()): void {
  const iso = (ms: number) => new Date(ms).toISOString();
  const ago = (d: number) => iso(t0 - d * DAY);
  const full = { industry: "SaaS", employees: "51-200", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", dealSize: "$15K–$50K", salesCycle: "30–90 days" };
  const co = (id: string, name: string, f: Record<string, string>) => ({ id, fields: { name, website: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, ...f } });
  const role = (id: string, companyId: string, title: string) => ({ id, companyId, fields: { source: "Demand scan", role: title, function: "Sales", type: "Fractional", status: "Open role", posting: `https://jobs.example/${id}` }, verified: false });
  const seed = {
    builtAt: iso(t0 - 300 * DAY),
    members: [{ id: VP_ID, name: "Avery Placeholder", email: "avery.first3@example.com", title: "Fractional VP Sales", token: VP_TOKEN }],
    companies: [
      co("c_ae", "Aspenrow Apps", { industry: "SaaS", employees: "51-200", hq: "Denver, CO" }),
      co("c_se", "Birchmoor Cloud", { ...full, hq: "Austin, TX" }),
      co("c_fc", "Cedarline Software", { ...full, hq: "Raleigh, NC" }),
      co("c_vp", "Dovecote Systems", { ...full, hq: "Boston, MA" }),
      co("c_need", "Elmstead Labs", { ...full, hq: "Columbus, OH" }),
      co("c_exp", "Foxglove Data", { ...full, hq: "Portland, OR" }),
      co("c_gf", "Gorsefield Tech", { ...full, hq: "Chicago, IL" }),
      co("c_thin", "Hazelbank AI", { industry: "SaaS" }),
      co("c_int", "Ivybridge Works", { ...full, hq: "Atlanta, GA" }),
      co("c_dir", "Juniper Metrics", { industry: "SaaS", employees: "11-50", businessModel: "B2B", motion: "Enterprise sales", customerSize: "Mid-market", hq: "Seattle, WA" }),
    ],
    engagements: [
      role("e_ae", "c_ae", "Account Executive"),
      role("e_se", "c_se", "Sales Executive, UK&I"),
      role("e_fc", "c_fc", "Field Sales Consultant"),
      role("e_vp", "c_vp", "Fractional VP Sales"),
      role("e_need1", "c_need", "Sales Engineer"),
      role("e_need2", "c_need", "BDR"),
      role("e_need3", "c_need", "Account Executive"),
      role("e_exp", "c_exp", "Head of Sales"),
      role("e_emea", "c_gf", "Fractional VP Sales, EMEA"),
      role("e_thin", "c_thin", "Fractional CRO"),
      role("e_int", "c_int", "Interim Head of Sales"),
      role("e_dir", "c_dir", "Director of Sales"),
    ],
    contacts: [],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  const track = (e: string, c: string, posted: number, extra: Record<string, unknown> = {}) => ({ engagementId: e, companyId: c, firstSeen: ago(posted), lastSeen: ago(1), closedAt: null, url: `https://jobs.example/${e}`, source: "board", postedAt: ago(posted), ...extra });
  const roles = {
    ae: track("e_ae", "c_ae", 20),
    se: track("e_se", "c_se", 10),
    fc: track("e_fc", "c_fc", 15),
    vp: track("e_vp", "c_vp", 12),
    n1: track("e_need1", "c_need", 20),
    n2: track("e_need2", "c_need", 35),
    n3: track("e_need3", "c_need", 50),
    exp: track("e_exp", "c_exp", 25, { misses: 2, missAt: ago(2), absentAt: ago(2) }),
    emea: track("e_emea", "c_gf", 5),
    thin: track("e_thin", "c_thin", 8),
    int: track("e_int", "c_int", 70),
    dir: track("e_dir", "c_dir", 3),
  };
  const today = iso(t0).slice(0, 10);
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [],
      values: {},
      unlocks: {},
      seen: { [VP_ID]: ago(0.05) },
      profiles: { [VP_ID]: { function: "Sales", onboarded: false } },
      billing: { members: { [VP_ID]: { trialStartedAt: ago(0.05), trialEndsAt: iso(t0 + 13 * DAY) } }, events: [], payments: [], ended: [] },
      radar: { lastRunAt: ago(0.04), lastRunDay: today, members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
      scan: { roles },
    }),
  );
}

export const worldEnv = (dir: string) => ({
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "first3-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_first3",
  STRIPE_WEBHOOK_SECRET: "whsec_test_first3",
  STRIPE_PRICE_MONTH: "price_month_first3",
  STRIPE_PRICE_YEAR: "price_year_first3",
});
export const WORLD_UNSET = ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_SIGNALS", "RN_PATHS", "RN_EMAIL_REPLY_TO", "RESEND_API_KEY"];
