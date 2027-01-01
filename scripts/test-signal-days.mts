/**
 * One way to count days (lib/localDay.ts daysSince), in the member's time zone: the same signal read 10 days on Home and 11 in
 * Crystal Ball (owner's outside audit, Dec 30, 2026). It is evening in New York here, and UTC is already on the next day. Home,
 * Crystal Ball, Role posted, the company's page and its opportunity say the same number.
 *
 * Made-up companies in a scratch folder. No network.
 *
 *   npx tsx scripts/test-signal-days.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const log = console.log;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `\n     got ${JSON.stringify(detail)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

/** The page's own words are worked out in the browser: a browser in New York. */
process.env.TZ = "America/New_York";
const DAY = 86_400_000;
const utc = (n: number, from = Date.now()) => new Date(from - n * DAY).toISOString().slice(0, 10);
/** The evening in New York, winter or summer: UTC's day is `utc(0)`, New York's the one before. */
const NOW = Date.parse(`${utc(0)}T01:30:00Z`);
const here = utc(1);
const iso = (days: number) => new Date(NOW - days * DAY).toISOString();
/** The company, and how many of UTC's days ago its role was posted. New York counts one fewer, and the newest is today's. */
const ROLES: [string, string, string, string, number][] = [
  ["Alderbrook Labs", "Fractional VP of Sales", "Fractional", "", 0],
  ["Birchwell Software", "Fractional Head of Sales", "Fractional", "", 1],
  ["Coppervale Health", "Fractional CRO", "Fractional", "", 11],
];
const SAID = ["today", "today", "10 days ago"];
const dir = mkdtempSync(path.join(tmpdir(), "rn-role-work-"));
const seedFile = path.join(dir, "seed.json");
const at = (n: number) => `e_${n}`;
writeFileSync(
  seedFile,
  JSON.stringify({
    builtAt: iso(20),
    members: [{ id: "m1", name: "Marcus Bell", email: "marcus@example.com", title: "Fractional VP of Sales", function: "Sales", token: "tok-marcus" }],
    companies: ROLES.map(([name], n) => ({ id: `c_${n}`, fields: { name, website: `c-${n}.example`, industry: "Software", employees: "51-200", hq: "Austin, Texas, United States" } })),
    engagements: ROLES.map(([, role, type], n) => ({ id: at(n), companyId: `c_${n}`, fields: { source: "Demand scan", status: "Open role", role, function: "Sales", type, posting: `https://jobs.example/${n}` } })),
    contacts: [],
  }),
);
const roles = Object.fromEntries(ROLES.map(([, , , , d], n) => [`scan:${n}`, { engagementId: at(n), companyId: `c_${n}`, firstSeen: iso(d), lastSeen: iso(0), closedAt: null, url: `https://jobs.example/${n}`, source: "fractionaljobs", postedAt: iso(d) }]));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({ ledger: [], values: {}, unlocks: {}, verifications: {}, seen: {}, billing: { members: { m1: { paidSince: iso(30), proUntil: iso(-20), subscriptionId: "sub_1" } }, events: [], payments: [], ended: [] }, profiles: { m1: { function: "Sales", any: true } }, engagements: [], companies: [], contacts: [], seatInvites: [], conversations: [], pipeline: {}, network: {}, personDrafts: {}, scan: { lastRunAt: iso(0), lastOkAt: iso(0), sources: [], roles } }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: seedFile, RN_PUBLIC_URL: "https://merlin.example", RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_roles", STRIPE_WEBHOOK_SECRET: "whsec_test_roles", STRIPE_PRICE_MONTH: "price_month_roles", STRIPE_PRICE_YEAR: "price_year_roles" });
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN", "DATABASE_URL"]) delete process.env[k];
console.log = () => {};
console.warn = () => {};

process.env.RN_RADAR = "1";
try {
  const t = await import("../lib/table");
  const hn = await import("../lib/hiringNow");
  const radar = await import("../lib/radar");
  const moves = await import("../lib/movesView");
  const ui3 = await import("../app/post/ui3/model");
  const cm = await import("../app/post/crystal/crystalModel");
  const { sigAgeDays } = await import("../lib/radar/types");
  const O = await import("../lib/opportunity");
  const M = await import("../app/post/model");
  const dates = await import("../lib/roleDates");
  await t.keepZone("tok-marcus", "America/New_York");
  const day = (n: number) => utc(ROLES[n][4]);
  const view = await t.buildView("tok-marcus");
  const idOf = (n: number) => view.companies.find((c) => c.name === ROLES[n][0])!.id;
  const words = (at: string | null | undefined, today: string) => ((n) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`))(sigAgeDays(at, today));

  await radar.runRadar({ now: new Date(NOW).toISOString(), force: true });
  const ball = (await radar.radarView("tok-marcus", null, new Date(NOW).toISOString(), "30"))!;
  const sig = (n: number) => ball.rows.find((r) => r.id === idOf(n))?.sigs?.find((g) => g.at);
  eq("Crystal Ball's today is the member's", ball.today, here);
  const mv = (await moves.movesFor("tok-marcus", { nowMs: NOW, pool: 10 }))!;
  const page = (await hn.hiringPage("tok-marcus", { q: "", fns: ["Sales"], sort: "newest", chips: [] } as never, 0, 40, { nowMs: NOW }))!;
  /** The five parts Home's card shows, worked out from what Home was sent, on the server (tz) and in the browser. */
  const timing = (n: number, tz?: string) => {
    const w = mv.picks.find((x) => x.wire.id === idOf(n))?.wire;
    const rec = mv.recs.find((x) => x.id === idOf(n));
    if (!w || !rec) return null;
    return O.opportunity({ c: rec, facts: M.coFitFacts(rec), row: w.row, way: { kind: "none" }, me: { function: "Sales", icp: null, proof: null, clients: null }, name: rec.name, now: NOW, ...(tz ? { tz } : {}) } as never).parts.find((x) => x.key === "timing")?.reason;
  };
  // New Year: ten days back is still "Dec 21", and only what is over six months back says its year.
  eq("in January, a day in December is said as a day", [cm.dateWords("2026-12-21", "2027-01-01"), cm.dateWords("2026-08-02", "2027-01-15"), cm.dateWords("2026-06-20", "2027-01-15"), cm.dateWords("2026-02-03", "2026-12-30")], ["Dec 21", "Aug 2", "Jun 2026", "Feb 3"]);
  ROLES.forEach(([name], n) => {
    log(`\n${name}, posted ${day(n)}: ${SAID[n]}`);
    eq("Crystal Ball", words(sig(n)?.at, ball.today), SAID[n]);
    eq("  is it new this week", cm.leadSig([sig(n)!], ball.today) !== null && sigAgeDays(sig(n)!.at, ball.today)! >= 0, true);
    eq("Role posted, from the server", page.rows.find((r) => JSON.stringify(r).includes(name))?.posted, n < 2 ? "Today" : cm.dateWords(day(n), here));
    eq("the company's page and Home, from the browser", [dates.agoWords(day(n), NOW), ui3.agoWords(day(n), NOW)], [SAID[n], n < 2 ? "Today" : "1 week ago"]);
    eq("Home's card, from the browser and from the server", [timing(n), timing(n, "America/New_York")], Array(2).fill(`The role was posted ${SAID[n]}.`));
  });
  log("");
  const today = (await radar.radarView("tok-marcus", null, new Date(NOW).toISOString(), "today"))!;
  eq("Today holds what is dated today, by the member's calendar", cm.todayOnly(today.rows, today.today).rows.map((r) => r.id).sort(), [idOf(0), idOf(1)].sort());
  check("nothing is dated tomorrow", !ball.rows.some((r) => r.sigs?.some((g) => (g.at ?? "") > here || (g.checked ?? "") > here)));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
