/**
 * Checks of Crystal Ball on a member's first day (owner audit, 2026-12-02), in process on a made-up seed:
 *   1. a member who finishes onboarding after the day's run sees companies at once (the open roles in their function at
 *      their ideal client, and the states still true today while nothing else is there), and a forced run then sends
 *      them one email, never a second;
 *   2. open roles count, first: the strongest signal, in Crystal Ball's rows and in "What Merlin watches";
 *   3. a change of function or ideal client changes the companies at once, and a seat in the member's own function that
 *      was filled recently is no opening ("An emerging Marketing opportunity" never shows for it);
 *   7. the trial names a locked company in the lists (CompanyRec.shownName); Free describes it.
 * Every company and person here is made up.
 *
 *   npx tsx scripts/test-crystal-day1.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-cbday1-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const monthAgo = (n: number) => {
  const d = new Date(t0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

const co = (id: string, name: string, industry: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry, employees: "51-200", hq: "Denver, CO" } });
const seat = (id: string, companyId: string, fields: Record<string, string>, addedAt?: string) => ({ id, companyId, fields, verified: false, ...(addedAt ? { addedAt } : {}) });
const SW = "Software Development";
const ROLE_COS = ["c_ra", "c_rb", "c_rc", "c_rd", "c_re", "c_rf"];
const seed = {
  // Built two months ago: every seat and role here came in well before the last 30 days (nothing is "new" on the calendar), and
  // the roles, dated from here, are inside the 180 days a posting counts as hiring now.
  builtAt: iso(t0 - 60 * DAY),
  members: [
    { id: "mem_new", name: "Nia Newcomer", email: "nia.new@example.com", title: "Fractional VP Sales", token: "tok-cbday1-new" },
    { id: "mem_free", name: "Fay Freeman", email: "fay.free@example.com", title: "Fractional VP Sales", token: "tok-cbday1-free" },
    { id: "mem_mkt", name: "Max Marketer", email: "max.mkt@example.com", title: "Fractional CMO", token: "tok-cbday1-mkt" },
  ],
  companies: [
    co("c_ra", "Alderpoint Software", SW),
    co("c_rb", "Brackenfield Apps", SW),
    co("c_rc", "Cobblestone Cloud", SW),
    co("c_rd", "Dunmore Systems", SW),
    co("c_re", "Eastwick Labs", SW),
    co("c_rf", "Fallowmere Tech", SW),
    co("c_hc", "Gorsebrook Clinics", "Hospitals and Health Care"),
    co("c_fill", "Hollowfen Data", SW),
  ],
  engagements: [
    // Six ideal-client companies with an open fractional Sales role, posted months ago.
    ...ROLE_COS.map((c, n) => seat(`e_${c}_open`, c, { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", status: "Open role", posting: `https://${c.slice(2)}.example/jobs/${n}` })),
    // One outside the ideal client (health care): not for a software-only member.
    seat("e_hc_open", "c_hc", { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", status: "Open role", posting: "https://hc.example/jobs/1" }),
    // Hollowfen's fractional Marketing seat was filled two months ago.
    seat("e_fill_mkt", "c_fill", { source: "Seat scan", operator: "Hugo Holder", role: "Fractional CMO", function: "Marketing", type: "Fractional", start: monthAgo(2), status: "Active", end: "Ongoing" }, iso(t0 - 60 * DAY)),
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const icp = { industries: ["SaaS"], employees: [], revenue: [], countries: [] };
const today = iso(t0).slice(0, 10);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_new: iso(t0 - 3600_000), mem_free: iso(t0 - DAY), mem_mkt: iso(t0 - DAY) },
    // Nia finishes onboarding below, after the day's run; Max is a Marketing member.
    profiles: { mem_new: { function: "Sales", onboarded: false }, mem_free: { function: "Sales", onboarded: true, icp }, mem_mkt: { function: "Marketing", onboarded: true, icp } },
    billing: { members: { mem_new: { trialStartedAt: iso(t0 - 3600_000), trialEndsAt: iso(t0 + 13 * DAY) }, mem_free: { trialStartedAt: iso(t0 - 40 * DAY), trialEndsAt: iso(t0 - 26 * DAY) }, mem_mkt: { trialStartedAt: iso(t0 - 3600_000), trialEndsAt: iso(t0 + 13 * DAY) } }, events: [], payments: [], ended: [] },
    // The day's run already went out (before Nia finished onboarding).
    radar: { lastRunAt: iso(t0 - 3600_000), lastRunDay: today, members: {}, stats: { runs: 1, sent: 0, emails: 0, slack: 0, instant: 0 } },
    // Hollowfen's Marketing leader left its website: a signal, but the seat is filled, so no opening for a Marketing member.
    leaderDepartures: [{ companyId: "c_fill", fn: "Marketing", kind: "full-time", level: "VP", at: iso(t0 - 3 * DAY), seenAt: iso(t0 - 3 * DAY - 60 * DAY) }],
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_ID_SECRET: "cbday1-test-id-secret",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_cbday1",
  STRIPE_WEBHOOK_SECRET: "whsec_test_cbday1",
  STRIPE_PRICE_MONTH: "price_month_cbday1",
  STRIPE_PRICE_YEAR: "price_year_cbday1",
  RESEND_API_KEY: "re_test_key",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "https://mail.test/emails",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_INTEL_SEED_KEY", "RN_GOOGLE", "RN_SIGNALS", "RN_PATHS", "RN_EMAIL_REPLY_TO"]) delete process.env[k];
const outbox: { url: string; to: string }[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  let to = "";
  try {
    to = (JSON.parse(String(init?.body ?? "{}")).to ?? [])[0] ?? "";
  } catch {
    /* not JSON */
  }
  outbox.push({ url, to });
  return url.startsWith("https://mail.test") ? new Response(JSON.stringify({ id: "m1" }), { status: 200 }) : new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

async function main() {
  const t = await import("../lib/table");
  const radar = await import("../lib/radar");
  const T = t.tableInternals;
  const P = (id: string) => T.pubId(id);
  const NEW = "tok-cbday1-new";
  const MKT = "tok-cbday1-mkt";
  const view = (tok: string) => radar.radarView(tok, null, new Date().toISOString(), "30d");
  const ids = (v: { rows: { id: string }[] } | null) => (v?.rows ?? []).map((r) => r.id).sort();
  const want = ROLE_COS.map(P).sort();

  /* ---------- 1. day one ---------- */
  console.log("\nDay one: onboarding ends after the day's run");
  const before = await view(NEW);
  check("before onboarding (no ideal client yet), Crystal Ball reads any company with a role in Sales", (before?.rows.length ?? 0) > 0, before?.rows.length);
  // Onboarding ends: the profile action with the ideal client (as Looks right sends it).
  await t.perform(NEW, { type: "profile", function: "Sales", icp } as never, "https://post.example.com");
  const v1 = await view(NEW);
  check("right after onboarding: every ideal-client company with an open Sales role is in Crystal Ball (6)", ids(v1).join() === want.join(), ids(v1));
  check("the health care company with a Sales role is not (outside the ideal client)", !ids(v1).includes(P("c_hc")));
  check("Today counts them (the page's count is never 0 on day one)", (v1?.ranges ?? []).find((r) => r.range === "today")?.companies === 6, v1?.ranges);
  const ball = await radar.crystalPublicIds(NEW);
  check("each opens free from Crystal Ball (the server's own list has them)", want.every((x) => ball.has(x)), [...ball]);
  check("nothing was emailed at onboarding", outbox.filter((x) => x.url.startsWith("https://mail.test")).length === 0, outbox);
  const run1 = await radar.runRadar({ force: true });
  const mails1 = outbox.filter((x) => x.url.startsWith("https://mail.test") && x.to === "nia.new@example.com").length;
  check("a forced run sends the new member their first Crystal Ball email", mails1 === 1, [run1, mails1]);
  await radar.runRadar({ force: true });
  const mails2 = outbox.filter((x) => x.url.startsWith("https://mail.test") && x.to === "nia.new@example.com").length;
  check("and never a second one about the same companies", mails2 === 1, mails2);
  const v1b = await view(NEW);
  check("Crystal Ball still lists the six after the email", want.every((x) => ids(v1b).includes(x)), ids(v1b));

  /* ---------- 2. open roles count, first ---------- */
  console.log("\nOpen roles count, first");
  check("each row is a posted role, High", (v1?.rows ?? []).every((r) => r.kinds.includes("role") && r.band === "High"), v1?.rows.map((r) => [r.kinds, r.band]));
  const cs = src("app/post/ui3/Crystal.tsx");
  check("the page lists open roles (no longer stripped to Hiring now), so What Merlin watches counts them", !/predicted\(view\?\.rows/.test(cs) && /const feed = useMemo\(\(\) => view\?\.rows \?\? \[\], \[view\]\)/.test(cs));
  check("a company with an open role counts under Role posted, first", /group: row\.kinds\.includes\("role"\) \? "role"/.test(cs));
  const TU = await import("../lib/radar/tune");
  check("Role posted is the first kind Merlin watches", TU.TUNE_GROUPS[0].key === "role");
  const M = await import("../lib/radar/match");
  check("an open role is the strongest signal there is (ROLE_P = 1)", M.ROLE_P === 1 && M.ROLE_P > M.SEAT_P);

  /* ---------- 3. a change of function or ideal client, and a seat just filled ---------- */
  console.log("\nA new function or ideal client changes the list; a seat just filled is no opening");
  await t.perform(NEW, { type: "profile", function: "Sales", icp: { ...icp, industries: ["Healthcare Providers & Health Systems"] } } as never, "https://post.example.com");
  const v2 = await view(NEW);
  check("a new ideal client (health care): the health care company instead, at once", ids(v2).includes(P("c_hc")) && !ROLE_COS.some((c) => ids(v2).includes(P(c))), ids(v2));
  await t.perform(NEW, { type: "profile", function: "Marketing", icp } as never, "https://post.example.com");
  const v3 = await view(NEW);
  check("a new function (Marketing): none of the Sales roles, kept or not", !ROLE_COS.some((c) => ids(v3).includes(P(c))), ids(v3));
  check("and Hollowfen, whose Marketing seat was filled two months ago, is no Marketing opportunity", !ids(v3).includes(P("c_fill")), ids(v3));
  const vm = await view(MKT);
  check("the same for a Marketing member from the start", !ids(vm).includes(P("c_fill")), ids(vm));
  const sig = (await import("../lib/radar/signals")).detectSignals;
  const s = await t.loadState();
  const seedL = await t.loadSeed();
  const raw = sig(seedL, s, Date.now() - 30 * DAY, Date.now()).filter((x) => x.companyId === "c_fill");
  check("the departure there is a signal on file, with the seat filled noted", raw.some((x) => x.kind === "departure" && (x.filled ?? []).some((f) => f.fn === "Marketing")), raw.map((x) => [x.kind, x.filled]));
  const p = { memberId: "mem_mkt", fn: "Marketing", icp, before: [], beforeFromMember: false };
  check("matchWhy drops it for Marketing (seat filled), keeps it for Sales", raw.filter((x) => x.kind === "departure").every((x) => M.matchWhy(x, p) === null));
  check("only a function change re-judges the kept days too (the profile action stamps icpAt on a function change)", /if \(JSON\.stringify\(\[p\.function \?\? null, p\.icp \?\? null, p\.before \?\? null\]\) !== profileWas\) p\.icpAt/.test(src("lib/table.ts")));
  check("a kept row is judged by its function too, when its signal can't be read any more", /const fnFits = \(x: RadarSentRow\)/.test(src("lib/radar/index.ts")));

  /* ---------- 7. the trial names a locked company in the lists ---------- */
  console.log("\nThe trial names companies; Free describes them");
  const tv = await t.buildView(NEW);
  const locked = tv.companies.filter((c) => c.hidden);
  check("on the trial, a company not opened yet carries its name for the lists", locked.length > 0 && locked.every((c) => !!c.shownName && c.shownName !== "Locked company"), locked.map((c) => c.shownName));
  const fv = await t.buildView("tok-cbday1-free");
  check("on Free, a locked company carries no name", fv.companies.filter((c) => c.hidden).every((c) => !c.shownName));
  const tg = src("app/post/ui3/Targets.tsx");
  check("Companies names it on the trial, describes it on Free, and says Not opened yet", /i\.c\.shownName \?\? coTitle\(i\)/.test(tg) && /Not opened yet\. Open it/.test(tg) && /\? "Open free" : OPEN_FOR/.test(tg) && !/Open \$\{name\} free.*Locked company/.test(tg));
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
