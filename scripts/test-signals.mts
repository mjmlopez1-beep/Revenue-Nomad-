/**
 * Checks of My signal engine (RN_SIGNALS, lib/signals): My signals saved and cleaned (presets, each
 * kind's switch and fresh days, the rules); the rules (the fit band, at least N signals, freshness,
 * only where I have a way in, what is left out: clients, the pipeline past Target, hidden
 * companies, Not now and Not a fit); locked companies stay unnamed in the list, the API and the
 * workflow's bell and email lines; "A company enters my Act now list" fires once per entry and again
 * only after it left and a new signal brought it back; the weekly summary; the switch off is a 404
 * and changes nothing (optin: admins only); plan gating. In process, on a made-up seed in a temporary
 * data dir, with fetch replaced: nothing leaves the machine.
 *
 *   npx tsx scripts/test-signals.mts      exits 1 on any failure
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-signals-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const day = (ms: number) => iso(ms).slice(0, 10);
const ym = (ms: number) => iso(ms).slice(0, 7);

// Made-up people and companies. Jordan (Sales, Pro) and Frankie (Sales, Free). Nobody here is real.
const seed = {
  builtAt: iso(t0 - 200 * DAY),
  members: [
    { id: "mem_jordan", name: "Jordan Avery", email: "jordan.avery@example.com", title: "Fractional VP Sales", token: "tok-jordan-0001" },
    { id: "mem_free", name: "Frankie Free", email: "frankie.free@example.com", title: "Fractional VP Sales", token: "tok-free-0001" },
  ],
  companies: [
    { id: "c_north", fields: { name: "Northwind Clinics", website: "northwind.example", industry: "Software Development", employees: "51-200", hq: "Denver, CO" } },
    { id: "c_cedar", fields: { name: "Cedar and Pine", website: "cedarpine.example", industry: "Software Development", employees: "51-200", hq: "Austin, TX" } },
    { id: "c_halcyon", fields: { name: "Halcyon Freight", website: "halcyon.example", industry: "Truck Transportation", employees: "1001-5000", hq: "Dallas, TX" } },
    { id: "c_lark", fields: { name: "Larkspur Learning", website: "larkspur.example", industry: "Software Development", employees: "51-200", hq: "Boston, MA" } },
    { id: "c_pine", fields: { name: "Pinecrest Analytics", website: "pinecrest.example", industry: "Software Development", employees: "51-200", hq: "Portland, OR" } },
    { id: "c_maple", fields: { name: "Maple Harbor", website: "mapleharbor.example", industry: "Software Development", employees: "51-200", hq: "Chicago, IL" } },
    { id: "c_quill", fields: { name: "Quillstone Labs", website: "quillstone.example", industry: "Software Development", employees: "51-200", hq: "Raleigh, NC" } },
  ],
  engagements: [
    // A fractional Sales seat at Northwind that ended last month (recorded two days ago, below).
    { id: "e_north_sales", companyId: "c_north", fields: { source: "Published engagement", role: "Fractional VP Sales", function: "Sales", type: "Fractional", start: "2025-01", status: "Active" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const seen = iso(t0 - 30 * DAY);
const future = iso(t0 + 40 * DAY);
const twoDays = iso(t0 - 2 * DAY);
const entry = (id: string, companyId: string, stage: string) => ({ id, companyId, stage, channel: "email", to: null, source: "merlin", dates: { [stage]: seen }, via: {}, due: null, follow: 0, lastOut: seen, seen: {}, notes: [], log: [] });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {
      // The Northwind seat ended last month: recorded two days ago.
      "e_north_sales.end": { value: ym(t0 - 31 * DAY), by: "mem_jordan", at: twoDays, status: "live" },
      "e_north_sales.status": { value: "Ended", by: "mem_jordan", at: twoDays, status: "live" },
    },
    // Jordan has opened Northwind. Everything else stays locked for both.
    unlocks: { "c_north.identity": ["mem_jordan", "mem_free"] },
    seen: { mem_jordan: seen, mem_free: seen },
    profiles: {
      mem_jordan: { function: "Sales", onboarded: true, icp: { industries: ["Software Development"], employees: ["51-200"], revenue: [], countries: ["United States"] } },
      mem_free: { function: "Sales", onboarded: true, icp: { industries: ["Software Development"], employees: ["51-200"], revenue: [], countries: ["United States"] } },
    },
    follows: {},
    connector: { clients: [], grants: [], alerts: {} },
    billing: { members: { mem_jordan: { tier: "pro", proUntil: future }, mem_free: { tier: "free", trialEnds: iso(t0 - 20 * DAY) } }, events: [], payments: [], ended: [] },
    // A Sales leader gone from the website at Cedar and Pine (locked), Halcyon (outside the ideal client), Larkspur (Jordan's client), Pinecrest (in his pipeline at Meeting), Maple Harbor (at Target).
    leaderDepartures: [
      { companyId: "c_cedar", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 3 * DAY), seenAt: iso(t0 - 3 * DAY - 60 * DAY) },
      { companyId: "c_halcyon", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 4 * DAY), seenAt: iso(t0 - 4 * DAY - 60 * DAY) },
      { companyId: "c_lark", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 5 * DAY), seenAt: iso(t0 - 5 * DAY - 60 * DAY) },
      { companyId: "c_pine", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 6 * DAY), seenAt: iso(t0 - 6 * DAY - 60 * DAY) },
      { companyId: "c_maple", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - 40 * DAY), seenAt: iso(t0 - 40 * DAY - 60 * DAY) },
    ],
    // A raise at Northwind (open for Jordan), from an SEC filing, as lib/funding keeps it.
    funding: {
      lastRunAt: twoDays, lastRunDay: day(t0 - 2 * DAY), days: {}, last: null, totals: { filings: 1, read: 1, matched: 1, unmatched: {} },
      events: [{ companyId: "c_north", at: iso(t0 - 10 * DAY), filed: day(t0 - 10 * DAY), firstSale: null, band: "$5M–$20M", about: "about $8M", round: "equity", source: "SEC filing", accession: "0000000000-26-000301" }],
    },
    pipeline: {
      mem_jordan: { entries: [entry("pl_lark", "c_lark", "won"), entry("pl_pine", "c_pine", "meeting")], intros: [] },
    },
    alertWatch: { at: iso(t0 - 20 * 60_000), members: {} },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FUNDING: "1",
  RN_WORKFLOWS: "1",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key",
  STRIPE_WEBHOOK_SECRET: "whsec_madeup",
  STRIPE_PRICE_MONTH: "price_month_madeup",
  STRIPE_PRICE_YEAR: "price_year_madeup",
  RESEND_API_KEY: "re_test_key",
  RN_EMAIL_FROM: "Merlin <alerts@merlin.example>",
});
for (const k of ["RN_FREE_COMPANY", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_AI_DRAFTS", "RN_SIGNALS", "RN_WORKFLOWS_V2", "RN_PATHS"]) delete process.env[k];

type Sent = { url: string; body: Record<string, unknown> };
const outbox: Sent[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(String(init?.body ?? "{}"));
  } catch {
    body = {};
  }
  outbox.push({ url: String(input), body });
  return new Response(JSON.stringify({ id: "x" }), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 900)}`}`);
};
const NAMES = ["Northwind", "Cedar and Pine", "Halcyon", "Larkspur", "Pinecrest", "Maple Harbor", "Quillstone"];
const named = (text: string, name: string) => text.includes(name);

async function main() {
  const t = await import("../lib/table");
  const S = await import("../lib/signals");
  const ST = await import("../lib/signals/types");
  const F = await import("../lib/signals/flag");
  const WT = await import("../lib/workflows/types");
  const G = await import("../lib/workflows/graph");
  const SI = await import("../lib/workflows/simple");
  const n = await import("../lib/notify");
  const { NextRequest } = await import("next/server");
  const ROUTE = await import("../app/api/signals/route.ts");
  const T = t.tableInternals;
  const pub = T.pubId;
  const J = "tok-jordan-0001";
  const FR = "tok-free-0001";
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await n.settled();
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  const refused = async (p: Promise<unknown>) => {
    try {
      await p;
      return "";
    } catch (e) {
      return e instanceof Error ? `${e.message}${(e as { status?: number }).status ? ` (${(e as { status?: number }).status})` : ""}` : String(e);
    }
  };
  const get = (tok: string) => ROUTE.GET(new NextRequest("https://post.example.com/api/signals", { headers: { cookie: `rn_table=${tok}` } }));
  const postR = (tok: string, body: unknown) => ROUTE.POST(new NextRequest("https://post.example.com/api/signals", { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${tok}` }, body: JSON.stringify(body) }));
  const today = day(t0);

  /* ---------- the pure parts ---------- */
  console.log("\nThe words and the rules");
  const d0 = ST.DEFAULT_PREFS();
  check("every kind has a plain name and a default freshness", ST.SIGNAL_KINDS.length === 14 && ST.SIGNAL_KINDS.every((k) => ST.SIGNAL_NAMES[k].name && ST.FRESH_DEFAULT[k] > 0));
  check("the defaults: every signal on, Good opportunity or better, 1 signal, no way-in rule, pipeline and hidden left out, and no clients switch (own clients are always left out, owner 2026-12-08)", ST.SIGNAL_KINDS.every((k) => d0.kinds[k].on) && d0.fit === "good" && d0.min === 1 && !d0.wayIn && !("clients" in d0.exclude) && d0.exclude.pipeline && d0.exclude.hidden && d0.preset === "all");
  check("the defaults' freshness comes from Crystal Ball's windows: a role 14 days, an ended seat 180", d0.kinds.role.days === 14 && d0.kinds.seat.days === 180);
  check("the four presets are there, by their plain names", ["Seat just opened", "New money", "New leader", "Everything"].every((x) => ST.PRESETS.some((p) => p.name === x)));
  const money = ST.cleanPrefs({ preset: "money" });
  check("a preset sets the kinds it names and turns the rest off", money.kinds.funding.on && money.kinds["sales-build"].on && !money.kinds.seat.on && money.preset === "money", money);
  const cleaned = ST.cleanPrefs({ kinds: { seat: { on: false, days: 9999 }, role: { days: -4 }, bogus: { on: true } }, fit: "great", min: 40, wayIn: "yes", exclude: { clients: false }, weekly: true, extra: 1 });
  check("prefs are cleaned: days clamped to 1..365, an unknown fit falls back, min to 1..5, unknown keys gone", cleaned.kinds.seat.days === 365 && !cleaned.kinds.seat.on && cleaned.kinds.role.days === 1 && cleaned.fit === "good" && cleaned.min === 5 && cleaned.wayIn === false && !("bogus" in cleaned.kinds) && !("extra" in cleaned), cleaned);
  check("a kind changed by hand leaves the preset", cleaned.preset === null);
  check("exclusions kept or set one by one; a saved clients switch from before is dropped", !("clients" in cleaned.exclude) && cleaned.exclude.pipeline === true && cleaned.weekly === true);
  check("dates in words: 3 weeks ago, on Nov 12 style, a month", ST.whenWords("2026-11-09", "2026-11-30") === "3 weeks ago" && ST.whenWords("2026-10-12", "2026-11-30") === "on Oct 12" && ST.whenWords("2026-10-01", "2026-11-30", true) === "in Oct" && ST.whenWords("2026-11-29", "2026-11-30") === "yesterday");
  check("a chip says what happened and when", ST.chipWords({ kind: "seat", fn: "Sales", at: "2026-11-09" }, "2026-11-30") === "Sales seat ended 3 weeks ago" && ST.chipWords({ kind: "funding", at: "2026-11-12" }, "2026-11-30") === "Raised a round on Nov 12");
  check("the why line: fit, the newest signal, a way in", ST.whyLine("Good opportunity", false, "Sales seat ended 3 weeks ago", { n: 1, first: 1, strength: "Strong" }) === "Good opportunity, sales seat ended 3 weeks ago, a contact or connection is there"); // a connection never in touch counts too: never "you know someone" (owner, Dec 23, 2026)
  const sig = (k: string, kind: Parameters<typeof ST.chipWords>[0]["kind"], at: string) => ({ key: k, kind, at });
  const base = { signals: [sig("a", "departure", "2026-11-25")], band: "Good opportunity" as const, client: false, stage: null, hiddenByMember: false, ways: 0 };
  const P = ST.DEFAULT_PREFS();
  check("rule: a fresh chosen signal and Good fit passes", ST.ruleMiss(base, P, "2026-11-30") === null);
  check("rule: Worth watching fails Good or better, passes Any", ST.ruleMiss({ ...base, band: "Worth watching" }, P, "2026-11-30") === "fit" && ST.ruleMiss({ ...base, band: "Worth watching" }, { ...P, fit: "any" }, "2026-11-30") === null);
  check("rule: Strong only", ST.ruleMiss(base, { ...P, fit: "strong" }, "2026-11-30") === "fit" && ST.ruleMiss({ ...base, band: "Strong opportunity" }, { ...P, fit: "strong" }, "2026-11-30") === null);
  check("rule: at least N signals at once", ST.ruleMiss(base, { ...P, min: 2 }, "2026-11-30") === "too few signals" && ST.ruleMiss({ ...base, signals: [...base.signals, sig("b", "funding", "2026-11-20")] }, { ...P, min: 2 }, "2026-11-30") === null);
  check("rule: freshness by kind (a departure 30 days)", ST.ruleMiss({ ...base, signals: [sig("a", "departure", "2026-10-20")] }, P, "2026-11-30") === "no fresh signal" && ST.ruleMiss({ ...base, signals: [sig("a", "departure", "2026-10-20")] }, ST.cleanPrefs({ kinds: { departure: { days: 60 } } }, P), "2026-11-30") === null);
  check("rule: a kind turned off doesn't count", ST.ruleMiss(base, ST.cleanPrefs({ kinds: { departure: { on: false } } }, P), "2026-11-30") === "no fresh signal");
  check("rule: only where I have a way in", ST.ruleMiss(base, { ...P, wayIn: true }, "2026-11-30") === "no way in" && ST.ruleMiss({ ...base, ways: 2 }, { ...P, wayIn: true }, "2026-11-30") === null);
  check("rule: my client is always left out (and never scored), Any fit and an old clients: false included", ST.ruleMiss({ ...base, client: true }, P, "2026-11-30") === "your client" && ST.ruleMiss({ ...base, client: true }, { ...P, exclude: { ...P.exclude, clients: false } as never }, "2026-11-30") === "your client" && ST.ruleMiss({ ...base, client: true, band: "Worth watching" }, { ...P, fit: "any", exclude: { ...P.exclude, clients: false } as never }, "2026-11-30") === "your client");
  check("Act now's settings have no Leave out my clients switch", !/Leave out my clients/.test(readFileSync("app/post/ui3/ActNow.tsx", "utf8")));
  check("rule: the pipeline past Target is left out, Target stays", ST.ruleMiss({ ...base, stage: "meeting" }, P, "2026-11-30") === "in your pipeline" && ST.ruleMiss({ ...base, stage: "reach" }, P, "2026-11-30") === null && ST.ruleMiss({ ...base, stage: "meeting" }, { ...P, exclude: { ...P.exclude, pipeline: false } }, "2026-11-30") === null);
  check("rule: a company I hid is left out", ST.ruleMiss({ ...base, hiddenByMember: true }, P, "2026-11-30") === "hidden");
  check("rule: Not a fit holds; an older Not now holds until its day or a new signal", ST.ruleMiss({ ...base, hide: { r: "nofit", at: "x" } }, P, "2026-11-30") === "not a fit" && ST.ruleMiss({ ...base, hide: { r: "notnow", at: "x", until: "2026-12-20", keys: ["a"] } }, P, "2026-11-30") === "not now" && ST.ruleMiss({ ...base, signals: [...base.signals, sig("c", "funding", "2026-11-29")], hide: { r: "notnow", at: "x", until: "2026-12-20", keys: ["a"] } }, P, "2026-11-30") === null && ST.ruleMiss({ ...base, hide: { r: "notnow", at: "x", until: "2026-11-29", keys: ["a"] } }, P, "2026-11-30") === null);
  check("Not now is for good: no day and no new signal ends it", ST.ruleMiss({ ...base, signals: [...base.signals, sig("c", "funding", "2026-11-29")], hide: { r: "notnow", at: "x", gone: true } }, P, "2026-11-30") === "not now" && ST.notNowHolds({ r: "notnow", at: "x", gone: true }, [], "2036-11-30"));

  /* ---------- the switch off ---------- */
  console.log("\nRN_SIGNALS unset: nothing changes");
  const before = JSON.stringify(await t.loadState());
  check("off: the API is a 404 for everyone", (await get(J)).status === 404 && (await postR(J, { op: "prefs", prefs: { fit: "any" } })).status === 404);
  check("off: the server's calls refuse with a 404", /\(404\)/.test(await refused(S.actNowView(J))));
  check("off: the member's view has no signals flag", !("signals" in ((await t.buildView(J)).me ?? {})));
  check("off: the tick does nothing", JSON.stringify(await S.signalsTick(t0, undefined, true)) === JSON.stringify({ looked: 0, entered: 0, runs: 0, weekly: 0 }));
  check("off: an Act now workflow is refused", /switched on/.test(await refused(t.perform(J, { type: "workflow.save", trigger: "actnow", scope: { kind: "radar" }, steps: [{ key: "tell" }] } as never))));
  const W = await import("../lib/workflows");
  const wv = (await W.workflowsFor(J)) as { signals?: boolean };
  check("off: the workflows page offers no Act now trigger", !wv.signals);
  check("off: the state is untouched", JSON.stringify(await t.loadState()) === before);
  process.env.RN_WORKFLOWS_V2 = "1";
  const V2 = await import("../lib/workflows/v2");
  const l0 = await V2.list(J);
  check("off: the new design's catalog has no Act now trigger, and its switches say so", !l0.catalog.some((x) => x.type === "trig.actnow") && l0.switches.signals === false);
  check("off: a v2 Act now workflow doesn't save", /switched on/.test(await refused(V2.save(J, { name: "x", mode: "advanced", cap: 10, version: SI.compileSimple({ ...SI.SIMPLE_DEFAULT, trigger: "actnow", scope: { kind: "radar" } }) }))));
  delete process.env.RN_WORKFLOWS_V2;

  /* ---------- optin ---------- */
  console.log("\nRN_SIGNALS=optin: admins only");
  process.env.RN_SIGNALS = "optin";
  process.env.RN_ADMIN_EMAILS = "jordan.avery@example.com";
  check("optin: an admin gets it", (await get(J)).status === 200 && F.signalsFor("jordan.avery@example.com"));
  check("optin: anyone else gets a 404", (await get(FR)).status === 404 && !F.signalsFor("frankie.free@example.com"));
  check("optin: the admin's view carries the flag, the other's doesn't", (await t.buildView(J)).me?.signals === true && !("signals" in ((await t.buildView(FR)).me ?? {})));
  process.env.RN_SIGNALS = "1";
  delete process.env.RN_ADMIN_EMAILS;

  /* ---------- the list ---------- */
  console.log("\nAct now");
  const v1 = await S.actNowView(J, t0);
  const ids = v1.rows.map((r) => r.id);
  check("on: Jordan's list has Northwind (seat ended and a raise) and Cedar and Pine (a leader left)", ids.includes(pub("c_north")) && ids.includes(pub("c_cedar")), v1.rows);
  check("newest signal first", v1.rows.map((r) => r.newest).join() === [...v1.rows.map((r) => r.newest)].sort().reverse().join());
  check("left out: outside the ideal client (Halcyon), his client (Larkspur), past Target (Pinecrest), stale (Maple Harbor, 40 days)", ![pub("c_halcyon"), pub("c_lark"), pub("c_pine"), pub("c_maple")].some((x) => ids.includes(x)), ids);
  const north = v1.rows.find((r) => r.id === pub("c_north"))!;
  check("Northwind: two fresh signals as chips, newest first (by when they happened), dated in words", north.chips.length === 2 && north.chips[0].kind === "funding" && /^Raised a round (on \w+ \d+(, \d{4})?|\d+ days ago)$/.test(north.chips[0].words) && /^Sales seat ended (in \w+( \d{4})?|this month)$/.test(north.chips[1].words), north.chips);
  check("Northwind is named for Jordan (his plan shows it), with its fit band in words", north.name === "Northwind Clinics" && north.fit.band === "Strong opportunity" && /^Strong opportunity, /.test(north.why), north);
  check("counts only: no percentage, no score in the answer", !/%|score|odds|likel/i.test(JSON.stringify(v1)));
  check("the view's counts add up", v1.counts.companies === v1.rows.length && v1.counts.signals === v1.rows.reduce((x, r) => x + r.chips.length, 0));

  // Frankie is on Free: Cedar and Pine is locked for him.
  const vf = await S.actNowView(FR, t0);
  const cedarF = vf.rows.find((r) => r.id === pub("c_cedar"));
  check("Free: a locked company is on the list, described, never named", !!cedarF && cedarF.locked && !cedarF.name && /^A SaaS company · 51.200 people · Texas, US$/.test(cedarF.about), cedarF);
  const resF = await (await get(FR)).text();
  check("Free: the API names no locked company anywhere", !["Cedar and Pine", "Halcyon", "Larkspur", "Pinecrest", "Maple Harbor"].some((x) => named(resF, x)), resF.slice(0, 400));
  check("Pro: the same company is named for Jordan (the plan shows it)", v1.rows.find((r) => r.id === pub("c_cedar"))?.name === "Cedar and Pine");
  check("Free: what Pinecrest is to Jordan doesn't touch Frankie (his own pipeline)", vf.rows.some((r) => r.id === pub("c_pine")) && vf.rows.some((r) => r.id === pub("c_lark")));

  /* ---------- My signals ---------- */
  console.log("\nMy signals");
  const r1 = await (await postR(J, { op: "prefs", prefs: { preset: "leader" } })).json();
  check("a preset saves through the API: New leader keeps only leaders", r1.view?.prefs.preset === "leader" && r1.view.rows.every((r: { chips: { kind: string }[] }) => r.chips.every((c) => c.kind === "arrival" || c.kind === "departure")), r1.view?.rows);
  check("with New leader Northwind (seat, raise) leaves the list", !r1.view.rows.some((r: { id: string }) => r.id === pub("c_north")));
  const r2 = await (await postR(J, { op: "prefs", prefs: { preset: "all", min: 2 } })).json();
  check("at least 2 signals: only Northwind", r2.view.rows.length === 1 && r2.view.rows[0].id === pub("c_north"), r2.view.rows.map((r: { id: string }) => r.id));
  const r3 = await (await postR(J, { op: "prefs", prefs: { min: 1, fit: "any" } })).json();
  check("Any fit: Halcyon joins; his client Larkspur still doesn't", r3.view.rows.some((r: { id: string }) => r.id === pub("c_halcyon")) && !r3.view.rows.some((r: { id: string }) => r.id === pub("c_lark")));
  const r4 = await (await postR(J, { op: "prefs", prefs: { fit: "good", kinds: { departure: { days: 60 } } } })).json();
  check("a longer freshness brings Maple Harbor back (40 days old)", r4.view.rows.some((r: { id: string }) => r.id === pub("c_maple")));
  const r5 = await (await postR(J, { op: "prefs", prefs: { exclude: { pipeline: false } } })).json();
  check("the pipeline rule off: Pinecrest (at Meeting) is on the list", r5.view.rows.some((r: { id: string }) => r.id === pub("c_pine")));
  await postR(J, { op: "prefs", prefs: { exclude: { pipeline: true }, kinds: { departure: { days: 30 } } } });
  const r6 = await (await postR(J, { op: "prefs", prefs: { wayIn: true } })).json();
  check("only where I have a way in: Jordan has none on file, so nothing", r6.view.rows.length === 0, r6.view.rows);
  await postR(J, { op: "prefs", prefs: { wayIn: false } });
  await t.perform(J, { type: "ui3Hide", ui3Hide: { id: pub("c_cedar"), on: true } } as never).catch(() => null);
  await T.mutate((d) => void ((d.profiles.mem_jordan ??= {}).ui3Hidden = [pub("c_cedar")]));
  check("a company I hid is left out", !(await S.actNowView(J, t0)).rows.some((r) => r.id === pub("c_cedar")));
  await T.mutate((d) => void (d.profiles.mem_jordan.ui3Hidden = []));
  check("a bad request is refused in words", (await postR(J, { op: "nope" })).status === 400 && (await postR(J, { op: "hide", id: pub("c_cedar"), r: "maybe" })).status === 400);
  const saved = (await t.loadState()).actnow?.members?.mem_jordan?.prefs;
  check("prefs saved in State, cleaned", !!saved && saved.fit === "good" && saved.min === 1 && saved.kinds.departure.days === 30 && Object.keys(saved).sort().join() === "exclude,fit,kinds,min,preset,wayIn,weekly", saved);

  /* ---------- Not now, Not a fit, drafts ---------- */
  console.log("\nA row's actions");
  const nn = await (await postR(J, { op: "hide", id: pub("c_cedar"), r: "notnow" })).json();
  check("Not now: off the list", !nn.view.rows.some((r: { id: string }) => r.id === pub("c_cedar")) && nn.view.counts.notFit === 1 && nn.message === "Removed from your list. You can bring it back in My signals.");
  const hid = (await t.loadState()).actnow!.members.mem_jordan.hide![("c_cedar")];
  check("Not now is kept for good", hid.r === "notnow" && hid.gone === true && !hid.until && !hid.keys, hid);
  const nf = await (await postR(J, { op: "hide", id: pub("c_north"), r: "nofit" })).json();
  check("Not a fit: off the list until brought back", !nf.view.rows.some((r: { id: string }) => r.id === pub("c_north")) && nf.view.counts.notFit === 2);
  const bk = await (await postR(J, { op: "back" })).json();
  check("Bring them back: both return", bk.view.rows.some((r: { id: string }) => r.id === pub("c_north")) && bk.view.rows.some((r: { id: string }) => r.id === pub("c_cedar")) && bk.view.counts.notFit === 0);
  const drR = await postR(J, { op: "draft", id: pub("c_north") });
  const dr = await drR.json();
  // The outreach engine (lib/outreachStory.ts): never refuses (owner, Dec 15, 2026). This member has no case or seat that
  // fits yet, so the note comes from a plainer rung of the ladder: a draft for the member, naming the company, nothing sent.
  check("Draft a note: a draft for the member, naming the company, nothing sent", drR.status === 200 && typeof dr.subject === "string" && !!dr.body && /Northwind/.test(`${dr.subject} ${dr.body}`) && outbox.length === 0, dr);
  const drF = await postR(FR, { op: "draft", id: pub("c_cedar") });
  check("Draft a note at a locked company: open it first (a note names it)", drF.status === 400 && /Open the company first/.test((await drF.json()).error));
  check("a draft is never kept", !JSON.stringify(await t.loadState()).includes(String(dr.subject)));

  /* ---------- the workflow trigger ---------- */
  console.log("\nA company enters my Act now list");
  check("the trigger is in v1 (company steps fit it) and v2", WT.TRIGGERS.actnow.scopes.join() === "radar" && ["open", "dm", "email", "way", "pipe", "draft", "tell", "remind"].every((k) => WT.STEPS[k as keyof typeof WT.STEPS].fits.includes("actnow")) && "trig.actnow" in G.NODES);
  check("the preset workflow reads as one sentence", WT.sayFlow(WT.RECIPES.find((r) => r.key === "actnow-way-pipe-draft")!) === "When a company enters my Act now list, add it to my targets, find my way in, draft a note and tell me.", WT.sayFlow(WT.RECIPES.find((r) => r.key === "actnow-way-pipe-draft")!));
  check("Simple mode says it plainly and compiles it to trig.actnow", SI.triggerLine({ ...SI.SIMPLE_DEFAULT, trigger: "actnow", scope: { kind: "radar" } }) === "A company enters my Act now list" && SI.compileSimple({ ...SI.SIMPLE_DEFAULT, trigger: "actnow", scope: { kind: "radar" } }).nodes[0].type === "trig.actnow");
  // Frankie (Free): one workflow of free steps, Tell me. The weekly summary on too.
  const fs = (await t.perform(FR, { type: "workflow.save", trigger: "actnow", scope: { kind: "radar" }, steps: [{ key: "tell" }] } as never)) as { workflows?: { flows: unknown[] } };
  check("on: Free saves an Act now workflow of free steps", (fs.workflows?.flows.length ?? 0) === 1);
  await postR(FR, { op: "prefs", prefs: { weekly: true } });
  const k1 = await S.signalsTick(t0, undefined, true);
  check("the first look notes the list and sets off nothing", k1.looked === 1 && k1.entered === 0 && k1.runs === 0, k1);
  // A new signal: a Sales leader leaves Quillstone Labs (locked for Frankie).
  await T.mutate((d) => void d.leaderDepartures!.push({ companyId: "c_quill", fn: "Sales", kind: "full-time", level: "VP", at: iso(t0 - DAY), seenAt: iso(t0 - DAY - 60 * DAY) }));
  const k2 = await S.signalsTick(t0 + 60_000, undefined, true);
  await settle();
  check("a company entering sets off the workflow once", k2.entered === 1 && k2.runs === 1, k2);
  const bell = ((await t.loadState()).inbox?.mem_free ?? []).filter((x) => x.kind === "workflow");
  check("the bell line describes the locked company, never names it", bell.length === 1 && /^A SaaS company/.test(bell[0].line) && /entered your Act now list/.test(bell[0].line) && !NAMES.some((x) => named(JSON.stringify(bell), x)), bell);
  const mails = outbox.filter((x) => /resend/.test(x.url));
  check("the workflow's email names no locked company", mails.length === 1 && !NAMES.some((x) => named(JSON.stringify(mails), x)), mails.map((m) => m.body.subject));
  const k3 = await S.signalsTick(t0 + 120_000, undefined, true);
  check("nothing new: it doesn't fire again", k3.entered === 0 && k3.runs === 0, k3);
  // It leaves (Not now), comes back with no new signal: no second run.
  await postR(FR, { op: "hide", id: pub("c_quill"), r: "notnow" });
  await S.signalsTick(t0 + 180_000, undefined, true);
  check("it left the list", !(await t.loadState()).actnow!.members.mem_free.inList!["c_quill"] && !!(await t.loadState()).actnow!.members.mem_free.gone!["c_quill"]);
  await postR(FR, { op: "back", id: pub("c_quill") });
  const k4 = await S.signalsTick(t0 + 240_000, undefined, true);
  check("back on the list with no new signal: no second run", k4.entered === 0 && k4.runs === 0 && !!(await t.loadState()).actnow!.members.mem_free.inList!["c_quill"], k4);
  // Hidden again: a new signal there changes nothing. Brought back, that signal is a new entry.
  await postR(FR, { op: "hide", id: pub("c_quill"), r: "notnow" });
  await S.signalsTick(t0 + 300_000, undefined, true);
  await T.mutate((d) => void d.leaderDepartures!.push({ companyId: "c_quill", fn: "Sales", kind: "full-time", level: "Director", at: iso(t0 - 60_000), seenAt: iso(t0 - 60_000 - 60 * DAY) }));
  const held = await S.signalsTick(t0 + 330_000, undefined, true);
  check("Not now holds through a new signal", held.entered === 0 && held.runs === 0, held);
  await postR(FR, { op: "back", id: pub("c_quill") });
  const k5 = await S.signalsTick(t0 + 360_000, undefined, true);
  await settle();
  check("brought back with a new signal, it fires again", k5.entered === 1 && k5.runs === 1, k5);
  check("the tick keeps its hour", (await S.signalsTick(t0 + 400_000)).looked === 0);

  /* ---------- the weekly summary ---------- */
  console.log("\nEvery Monday");
  // The next Monday, as it opens: never over a week after the entries above, also when today is a Monday just past midnight.
  let monday = Date.parse(`${day(t0 + DAY)}T00:00:00Z`);
  while (new Date(monday).getUTCDay() !== 1) monday += DAY;
  const before5 = outbox.length;
  const wk = await S.signalsTick(monday, undefined, true);
  await settle();
  const wbell = ((await t.loadState()).inbox?.mem_free ?? []).filter((x) => x.id.startsWith("actnow-week:"));
  check("Monday: the summary goes to the bell, once", wk.weekly === 1 && wbell.length === 1 && /entered your Act now list this week/.test(wbell[0].line), { wk, wbell });
  const wmail = outbox.slice(before5).filter((x) => /resend/.test(x.url));
  check("Monday: and by email, with locked companies described, never named", wmail.length === 1 && !NAMES.filter((x) => x !== "Northwind").some((x) => named(JSON.stringify(wmail), x)), wmail.map((m) => m.body.subject));
  const wk2 = await S.signalsTick(monday + 3_600_000 * 2, undefined, true);
  check("Monday: never twice the same week", wk2.weekly === 0);
  const lines = S.weeklyLines([{ id: "x", about: "A SaaS company · 51-200 people", locked: true, fit: { band: "Good opportunity", n: 2, of: 3 }, chips: [], way: null, why: "Good opportunity, sales leader left yesterday", newest: today }]);
  check("the summary's words", lines.head === "1 company entered your Act now list this week" && lines.lines[0] === "A SaaS company · 51-200 people: Good opportunity, sales leader left yesterday");

  /* ---------- plan gating ---------- */
  console.log("\nPlans");
  // Jordan's Pro ends: the same company goes back to described, never named.
  await T.mutate((d) => void (d.billing!.members.mem_jordan = { tier: "free", trialEnds: iso(t0 - 20 * DAY) } as never));
  const vj = await S.actNowView(J, t0);
  const cj = vj.rows.find((r) => r.id === pub("c_cedar"));
  check("off Pro: a company he hasn't opened is described, never named", !!cj && !cj.name && cj.locked && !named(JSON.stringify(vj), "Cedar and Pine"), cj);
  check("off Pro: a company he opened stays named", vj.rows.find((r) => r.id === pub("c_north"))?.name === "Northwind Clinics");

  /* ---------- purge ---------- */
  console.log("\nClosure and the export");
  const ex = await t.exportState();
  check("the export carries nobody's Act now", !("actnow" in ex));
  await T.mutate((d) => void S.forgetSignals(d, "mem_free"));
  check("purge removes a member's My signals and marks", !(await t.loadState()).actnow?.members?.mem_free);

  console.log(`\n${passes} passed, ${failures} failed`);
}

main()
  .catch((e) => {
    failures++;
    console.error("FAIL the run threw:", e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(failures ? 1 : 0);
  });
