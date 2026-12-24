/**
 * A made-up world for the company page and the menu (scripts/test-pages.mts, and by hand for pictures). Every company,
 * person and token here is invented.
 *
 * One rich company, Northwind Labs, seen by one member at each stage of a deal with it (NONE, TARGET, SENT, ASKED, REPLIED,
 * MEETING, PROPOSAL, WON, LOST, NOTNOW, all on Pro), and by a member on Free and one on the trial. Around it: a company the
 * member knows who decides at, one with a past holder only, and one with next to nothing on file.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
export const STAGED = { TARGET: "reach", SENT: "sent", ASKED: "reach", REPLIED: "replied", MEETING: "meeting", PROPOSAL: "proposal", WON: "won", LOST: "lost", NOTNOW: "notnow" } as const;
export const WHO = ["NONE", ...Object.keys(STAGED), "FREE", "TRIAL"] as const;
export type Who = (typeof WHO)[number];
export const TOK = Object.fromEntries(WHO.map((k) => [k, `tok-pages-${k.toLowerCase()}-00001`])) as Record<Who, string>;
export const ID = Object.fromEntries(WHO.map((k) => [k, `mem_pages_${k.toLowerCase()}`])) as Record<Who, string>;
export const CO = { north: "c_pgnorthwind", juniper: "c_pgjunipergr", bright: "c_pgbrightline", quiet: "c_pgquietfld", past: "c_pgharborly" } as const;
/** Names nothing sent to a Free member may hold: Northwind Labs and who is there, and the companies they have no way into. */
export const SECRET = ["Northwind", "Tom Marshmade", "Gale Suttermade", "Brightline", "Noa Lindmade", "Harborly"];
export const ICP = { industries: ["SaaS"], employees: ["11–50", "51–200"], revenue: ["$5M–$10M"], countries: ["United States"], businessModel: ["B2B"], motion: ["Sales-led"], customerSize: ["Mid-market"], salesCycle: ["30–90 days"] };
const NAMES: Record<Who, string> = { NONE: "Avery", TARGET: "Jordan", SENT: "Casey", ASKED: "Rowan", REPLIED: "Morgan", MEETING: "Quinn", PROPOSAL: "Reese", WON: "Skyler", LOST: "Parker", NOTNOW: "Emery", FREE: "Robin", TRIAL: "Sage" };

function deal(who: Who, stage: string, t0: number): Record<string, unknown> {
  const ago = stage === "reach" ? 0 : 6;
  const at = iso(t0 - ago * DAY);
  const LINE = ["reach", "sent", "replied", "meeting", "proposal", "won"];
  const dates: Record<string, string> = { [stage]: at };
  const via: Record<string, string> = { [stage]: "you" };
  if (LINE.indexOf(stage) > 1) (dates.sent = iso(t0 - 15 * DAY)), (via.sent = "note");
  const log = [{ at: iso(t0 - (stage === "reach" ? 0 : 16) * DAY), text: "Target: you added it from a list" }, ...(LINE.indexOf(stage) > 0 ? [{ at: dates.sent ?? at, text: "Sent by email" }] : []), ...(LINE.indexOf(stage) > 1 ? [{ at, text: stage === "replied" ? "They replied" : stage === "won" ? "Won" : stage === "meeting" ? "Meeting" : "Proposal sent" }] : []), ...(stage === "lost" ? [{ at, text: "Marked lost" }] : stage === "notnow" ? [{ at, text: "Marked not now" }] : [])];
  return {
    id: `pg${who.toLowerCase()}1`, companyId: CO.north, stage, channel: who === "ASKED" ? "intro" : "email", to: stage === "reach" ? {} : { name: "Tom Marshmade", role: "CEO" }, source: "record", dates, via,
    due: ["sent", "replied", "meeting", "proposal"].includes(stage) ? day(t0 + 2 * DAY) : null, follow: 0, lastOut: iso(t0 - 15 * DAY), seen: { seats: [] }, notes: [], log,
    ...(who === "PROPOSAL" ? { value: { amount: 9000, per: "month" } } : {}),
    ...(who === "ASKED" ? { introId: "pgi1" } : {}),
    createdAt: iso(t0 - 16 * DAY), updatedAt: at,
  };
}

export function writeWorld(dir: string, t0 = Date.now()): void {
  const facts = { industry: "SaaS", employees: "51-200", businessModel: "B2B", motion: "Inside sales", customerSize: "Mid-market", salesCycle: "30–90 days", hq: "Denver, CO", revenue: "$5M–$10M", website: "northwindlabs.example" };
  const co = (id: string, name: string, f: Record<string, string>) => ({ id, fields: { name, ...f } });
  const person = (id: string, companyId: string, name: string, title: string, more: Record<string, string> = {}) => ({ id, companyId, fields: { name, title, relationship: "Decision maker", ...more } });
  const seed = {
    builtAt: iso(t0 - 300 * DAY),
    members: [...WHO.map((k) => ({ id: ID[k], name: `${NAMES[k]} Pagesmade`, email: `pages-${k.toLowerCase()}@example.com`, title: "Fractional VP Sales", token: TOK[k] })), { id: "mem_pages_eli", name: "Eli Vossmade", email: "eli.pages@example.com", title: "Fractional CFO", token: "tok-pages-eli-00001" }],
    companies: [
      co(CO.north, "Northwind Labs", facts),
      co(CO.juniper, "Juniper Grid", { ...facts, website: "junipergrid.example" }),
      co(CO.bright, "Brightline Health", { ...facts, industry: "Healthcare", website: "brightline.example" }),
      co(CO.quiet, "Quietfield Works", { industry: "SaaS" }),
      co(CO.past, "Harborly Made", { ...facts, website: "harborly.example" }),
    ],
    engagements: [
      { id: "e_pgrole", companyId: CO.north, verified: false, fields: { source: "Demand scan", role: "Head of Sales", function: "Sales", type: "Fractional", status: "Open role", posting: "https://jobs.example/northwind-head-of-sales" } },
      { id: "e_pgcfo", companyId: CO.north, verified: true, fields: { source: "Member", operator: "Eli Vossmade", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" } },
      { id: "e_pgvp", companyId: CO.north, verified: true, fields: { source: "Member", operator: "Gale Suttermade", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2025-03", end: "2026-11", rate: "9500", hours: "15" } },
      { id: "e_pgbr", companyId: CO.bright, verified: true, fields: { source: "Member", operator: "Noa Lindmade", role: "Fractional CRO", function: "Sales", type: "Fractional", status: "Ended", start: "2024-03", end: "2025-02" } },
    ],
    contacts: [
      person("p_pgtom", CO.north, "Tom Marshmade", "CEO", { email: "tom@northwindlabs.example", phone: "+1 303 555 0142" }),
      person("p_pglena", CO.juniper, "Lena Ortizmade", "Chief Revenue Officer"),
    ],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

  const pro = { proUntil: iso(t0 + 20 * DAY), paidSince: iso(t0 - 76 * DAY), subscriptionId: "sub_made_up", interval: "month", trialStartedAt: iso(t0 - 90 * DAY), trialEndsAt: iso(t0 - 76 * DAY), notices: { trialEndedSeen: iso(t0), proWelcomeSeen: iso(t0) } };
  const profile = { function: "Sales", onboarded: true, icp: ICP, journey: { explore: iso(t0 - 9 * DAY), invite: iso(t0 - 9 * DAY), draft: iso(t0 - 8 * DAY), slackEmail: iso(t0 - 9 * DAY) } };
  const linkedin = { at: iso(t0 - 5 * DAY), skipped: 0, rows: [
    { f: "Priya", l: "Ramanmade", c: "Northwind Labs", p: "Account Manager", d: "2023-03-04", u: "priya-pages-made-up" },
    { f: "Lena", l: "Ortizmade", c: "Juniper Grid", p: "Chief Revenue Officer", d: "2022-06-11", u: "lena-pages-made-up" },
    { f: "Theo", l: "Ashbymade", c: "Nowhere Made Up", p: "Founder", d: "2020-02-02", u: "theo-pages-made-up" },
  ] };
  // The member met Priya and Lena: a LinkedIn connection alone is never in touch, and no warm path (owner, Dec 23, 2026).
  const met = (name: string, email: string, title?: string) => ({ domain: email.split("@")[1], meetings: 2, first: day(t0 - 90 * DAY), last: day(t0 - 60 * DAY), people: [{ key: email, email, name, ...(title ? { title } : {}), meetings: 2, months: 1, first: day(t0 - 90 * DAY), last: day(t0 - 60 * DAY), src: ["calendar"] }] });
  const cal = { at: iso(t0 - DAY), companies: { [CO.north]: met("Priya Ramanmade", "priya@northwindlabs.example"), [CO.juniper]: met("Lena Ortizmade", "lena@junipergrid.example", "Chief Revenue Officer") }, unmatched: 0, real: 0 };
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: {},
      seen: Object.fromEntries(WHO.map((k) => [ID[k], iso(t0 - DAY)])),
      profiles: { ...Object.fromEntries(WHO.map((k) => [ID[k], profile])), mem_pages_eli: { function: "Finance", onboarded: true, fractionals: true } },
      pipeline: Object.fromEntries((Object.entries(STAGED) as [Who, string][]).map(([k, s]) => [ID[k], { entries: [deal(k, s, t0)], intros: k === "ASKED" ? [{ id: "pgi1", companyId: CO.north, introducer: { name: "Priya Ramanmade", role: "Account Manager" }, status: "asked", askedAt: iso(t0 - 6 * DAY), entryId: "pgasked1" }] : [] }])),
      // Muted before the feature was removed (Dec 22, 2026): MEETING alone has one.
      peers: { passes: [], teams: [], invites: [], circles: [], mutes: { [ID.MEETING]: ["mem_pages_eli"] }, seen: {} },
      paths: Object.fromEntries(WHO.map((k) => [ID[k], { linkedin }])),
      // Only on the paid plans: someone the member met there opens the company on Free (lib/paths/opens.ts), and FREE and TRIAL are here to see it locked.
      network: Object.fromEntries(WHO.filter((k) => k !== "FREE" && k !== "TRIAL").map((k) => [ID[k], { found: iso(t0 - 5 * DAY), cal }])),
      billing: {
        members: {
          ...Object.fromEntries(WHO.filter((k) => k !== "FREE" && k !== "TRIAL").map((k) => [ID[k], pro])),
          [ID.FREE]: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY), notices: { trialEndedSeen: iso(t0) } },
          [ID.TRIAL]: { trialStartedAt: iso(t0 - 2 * DAY), trialEndsAt: iso(t0 + 12 * DAY), notices: { trialStartedSeen: iso(t0) } },
        },
        events: [], payments: [], ended: [],
      },
      radar: { lastRunAt: iso(t0 - 3_600_000), lastRunDay: day(t0), members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
      scan: { roles: { [CO.north]: { engagementId: "e_pgrole", companyId: CO.north, firstSeen: iso(t0 - 4 * DAY), lastSeen: iso(t0 - DAY / 4), closedAt: null, url: "https://jobs.example/northwind-head-of-sales", source: "board", postedAt: iso(t0 - 4 * DAY) } } },
    }),
  );
}

export const worldEnv = (dir: string, base = "https://post.example.com"): Record<string, string> => ({
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: base, RN_ID_SECRET: "pages-test-id-secret", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1",
  RN_DIGEST: "0", RN_SCHEDULER: "0", RN_UI2: "on", RN_UI3: "on", RN_PATHS: "on", RN_PODS: "on", RN_GOOGLE: "1", RN_FREE_COMPANY: "off", RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_pages", STRIPE_WEBHOOK_SECRET: "whsec_test_pages", STRIPE_PRICE_MONTH: "price_month_pages", STRIPE_PRICE_YEAR: "price_year_pages",
});
export const WORLD_UNSET = ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_SIGNALS", "RN_EMAIL_REPLY_TO", "RESEND_API_KEY", "ANTHROPIC_API_KEY", "RN_PROPOSALS", "RN_CONTRACTS_OPEN", "RN_ULTRA"];
