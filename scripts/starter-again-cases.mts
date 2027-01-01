/**
 * Checks of the second pass for fractionals (lib/starter/again.ts, mode "again"), run by scripts/test-starter.mts:
 * who is tried and why not, who a profile is taken for, what is kept, the money, a restart, a provider that is down.
 * Nothing leaves the machine: the provider is a fake fetch, every name, company and address is made up.
 *
 *   npx tsx scripts/starter-again-cases.mts
 *   npx tsx scripts/starter-again-cases.mts --many 5000    the time per person and the longest pause at that many people
 */
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-starter-again-"));
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");
const ON: Record<string, string> = { RN_STARTER: "1", FIRECRAWL_API_KEY: "fc-test-not-a-real-key", RN_STARTER_RESERVE: "5000" };
const manyAt = process.argv.indexOf("--many");
const MANY = manyAt > 0 ? Number(process.argv[manyAt + 1]) : 0;
const holderKey = (id: string) => `p_${createHmac("sha256", Buffer.from(TEST_KEY, "base64")).update(`person:${id}`).digest("hex").slice(0, 20)}`;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${JSON.stringify(detail)?.slice(0, 900)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- the made-up world ---------- */

interface Job { company: string; domain?: string; title: string; now?: boolean }
interface P {
  name: string;
  /** What the profile provider holds for them: profiles of that name. */
  profiles?: { jobs: Job[]; place?: Record<string, string> | null; slug?: string; name?: string }[];
  /** Who answers with which address, by provider. */
  mail?: Record<string, { email: string; verified?: boolean; place?: string }>;
  hq?: string;
  ended?: boolean;
  /** Extra seats, at companies of their own. */
  seats?: number;
  /** On file: a profile link, an address, a firm website, a place. */
  slug?: string;
  email?: string;
  site?: string;
  at?: string;
  first?: "miss" | "rejected" | "error" | "hit" | null;
  sameCompanyAs?: string;
}
const US = { city: "Austin", region: "Texas", country: "United States" };
const cl = (i: number) => ({ name: `Clientele ${i}`, domain: `clientele${i}.test` });
const own = (firm: string, domain: string, title = "Founder"): Job => ({ company: firm, domain, title, now: true });
const frac = (i: number, now = false): Job => ({ company: cl(i).name, domain: cl(i).domain, title: "Fractional CMO", now });

const cases: P[] = [
  /* 0 */ { name: "Ada Birch", profiles: [{ jobs: [frac(0), own("Birch Growth", "birchgrowth.test")] }], mail: { blitzapi: { email: "ada@birchgrowth.test" } } },
  /* 1: two people of the name at the client */ { name: "Ben Cole", profiles: [{ slug: "ben-cole-1", jobs: [frac(1)] }, { slug: "ben-cole-2", jobs: [{ company: cl(1).name, domain: cl(1).domain, title: "Consultant" }] }], mail: { blitzapi: { email: "ben@colefirm.test" } } },
  /* 2: a regular employee */ { name: "Cara Dell", profiles: [{ jobs: [{ company: cl(2).name, domain: cl(2).domain, title: "Marketing Manager", now: true }] }], mail: { blitzapi: { email: "cara@dellfirm.test" } } },
  /* 3: California found late */ { name: "Dan Eames", profiles: [{ place: { city: "Oakland", region: "California", country: "United States" }, jobs: [frac(3), own("Eames Advisory", "eamesadvisory.test")] }], mail: { blitzapi: { email: "dan@eamesadvisory.test" } } },
  /* 4: abroad */ { name: "Eva Finch", profiles: [{ place: { city: "Leeds", region: "England", country: "United Kingdom" }, jobs: [frac(4), own("Finch Advisory", "finchadvisory.test")] }], mail: { blitzapi: { email: "eva@finchadvisory.test" } } },
  /* 5: the client's address */ { name: "Fay Gould", profiles: [{ jobs: [frac(5), own("Gould Advisory", "gouldadvisory.test")] }], mail: { blitzapi: { email: `fay@${cl(5).domain}` } } },
  /* 6: a role mailbox, then theirs */ { name: "Gus Hahn", profiles: [{ jobs: [frac(6), own("Hahn Advisory", "hahnadvisory.test")] }], mail: { blitzapi: { email: "info@hahnadvisory.test" }, trykitt: { email: "gus@hahnadvisory.test" } } },
  /* 7: not verified */ { name: "Hal Ives", profiles: [{ jobs: [frac(7), own("Ives Advisory", "ivesadvisory.test")] }], mail: { trykitt: { email: "hal@ivesadvisory.test", verified: false }, enrow: { email: "hal@ivesadvisory.test", verified: false } } },
  /* 8: only the last step finds them */ { name: "Ida Jory", profiles: [{ jobs: [frac(8), own("Jory Advisory", "joryadvisory.test")] }], mail: { findymail: { email: "ida@joryadvisory.test" } } },
  /* 9: matched, no firm of their own */ { name: "Jon Kerr", profiles: [{ jobs: [frac(9)] }], mail: { blitzapi: { email: "jon@somewhere.test" } } },
  /* 10: an employee at the client, with a firm of their own */ { name: "Kay Lorne", profiles: [{ jobs: [{ company: cl(10).name, domain: cl(10).domain, title: "Chief Marketing Officer" }, own("Lorne & Co", "lorneco.test")] }], mail: { anymailfinder: { email: "kay@lorneco.test" } } },
  /* 11: nobody */ { name: "Lee Marsh" },
  /* 12: the link on file, nobody by name */ { name: "Mia Nash", slug: "mia-nash-x", profiles: [{ slug: "mia-nash-x", jobs: [{ company: "Clientele 12 Inc", title: "Fractional CMO" }, own("Nash Works", "nashworks.test")] }], mail: { blitzapi: { email: "mia@nashworks.test" } } },
  /* 13: an email provider says California */ { name: "Ned Olsen", profiles: [{ jobs: [frac(13), own("Olsen Advisory", "olsenadvisory.test")] }], mail: { aiark: { email: "ned@olsenadvisory.test", place: "San Diego, California, United States" } } },
  /* 14: their own personal address */ { name: "Ora Pine", profiles: [{ jobs: [frac(14), own("Pine Advisory", "pineadvisory.test")] }], mail: { blitzapi: { email: "ora.pine@gmail.com" } } },
  /* 15: at another company, not theirs */ { name: "Pip Quade", profiles: [{ jobs: [frac(15), own("Quade Advisory", "quadeadvisory.test")] }], mail: { blitzapi: { email: "pip@elsewhere.test" } } },
  /* 16: their firm's website on file */ { name: "Rae Stone", site: "stonerev.test", profiles: [{ jobs: [own("Stone Rev", "stonerev.test")] }], mail: { trykitt: { email: "rae@stonerev.test" } } },
  /* 17: ended seat */ { name: "Sid Tarn", ended: true, profiles: [{ jobs: [frac(17), own("Tarn Advisory", "tarnadvisory.test")] }], mail: { blitzapi: { email: "sid@tarnadvisory.test" } } },
  /* never tried again, each for its reason */
  /* 18 */ { name: "Una Vale", hq: "San Jose, CA" },
  /* 19 */ { name: "Vic Wray", hq: "Toronto, Canada" },
  /* 20 */ { name: "Wyn Yates", slug: "wyn-yates-x", at: "Fresno, California" },
  /* 21 */ { name: "Xia Zorn", slug: "xia-zorn-x", email: "xia@zornworks.test" },
  /* 22 */ { name: "Olly Optout" },
  /* 23 */ { name: "Priv Member" },
  /* 24 */ { name: "Fresh Face", first: null },
  /* 25 */ { name: "Hit Already", first: "hit" },
  /* 26 */ { name: "Twin Holder" },
  /* 27 */ { name: "Twin Holder", sameCompanyAs: "26" },
  /* 28: a first pass that failed or was not kept is tried too */ { name: "Abe Rook", first: "error" },
  /* 29 */ { name: "Bea Sund", first: "rejected" },
];
if (MANY)
  for (let i = cases.length; i < MANY + 30; i++) {
    // About the shape expected of everyone: 60 in 100 have a profile, half of those a firm of their own.
    const n = `Pat${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))} Num${String.fromCharCode(97 + (Math.floor(i / 676) % 26))}er`;
    const firm = `firm${i}.test`;
    cases.push({ name: n, ended: i % 2 === 0, profiles: i % 10 < 6 ? [{ jobs: [frac(i), ...(i % 10 < 3 ? [own(`Firm ${i}`, firm)] : [])] }] : undefined, mail: i % 10 < 2 ? { blitzapi: { email: `${n.split(" ")[0].toLowerCase()}@${firm}` } } : undefined });
  }
const coOf = (i: number) => (cases[i].sameCompanyAs ? Number(cases[i].sameCompanyAs) : i);
const LI = (slug: string) => `https://www.linkedin.com/in/${slug}`;
const seed = {
  builtAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  members: [
    { id: "m_admin", name: "Ada Admin", email: "admin-again@example.com", title: "Founder", token: "tok-admin-again" },
    { id: "m_priv", name: "Priv Member", email: "priv-again@example.com", title: "Fractional CMO", token: "tok-priv-again" },
  ],
  companies: cases.map((p, i) => ({ id: `c${i}`, fields: { ...{ name: cl(i).name, website: cl(i).domain }, hq: p.hq ?? "Austin, TX", industry: "Software", employees: "51–200" } })),
  engagements: cases.map((p, i) => ({
    id: `e${i}`, companyId: `c${coOf(i)}`, holderKey: holderKey(`H${i}`), holderFrom: "public profile",
    fields: { source: "Seat scan", role: "Fractional CMO", function: "Marketing", type: "Fractional", status: p.ended ? "Ended" : "Active", start: "2024-01", operator: p.name },
  })),
  contacts: cases.flatMap((p, i) =>
    p.slug || p.email || p.at ? [{ id: `p${i}`, companyId: `c${i}`, engagementId: null, source: "Member", fields: { name: p.name, title: "Advisor", relationship: "Decision maker", ...(p.slug ? { linkedin: LI(p.slug) } : {}), ...(p.email ? { email: p.email } : {}), ...(p.at ? { location: p.at } : {}) } }] : [],
  ),
  ownSites: Object.fromEntries(cases.flatMap((p, i) => (p.site ? [[holderKey(`H${i}`), { site: p.site, how: "known site" }]] : []))),
};
writeFileSync(path.join(dir, "seed.json"), JSON.stringify(seed));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({ ledger: [], values: {}, unlocks: {}, profiles: { m_priv: { function: "Marketing", onboarded: true, fractionals: false } } }));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_INTEL_SEED_KEY: TEST_KEY, RN_ADMIN_EMAILS: "admin-again@example.com", RN_LOGO_LOOKUP: "off", RN_FREE_COMPANY: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0", RN_ID_SECRET: "test-id-secret-not-real", RN_PUBLIC_URL: "https://post.example.com" });
for (const k of ["RN_STARTER", "FIRECRAWL_API_KEY", "RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RESEND_API_KEY", "RN_OWNSITES", "RN_STARTER_PARALLEL"]) delete process.env[k];
globalThis.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

/* ---------- the fake provider ---------- */

const PRICE: Record<string, number> = { blitzapi: 1, anymailfinder: 2, trykitt: 3, enrow: 4, aiark: 3, findymail: 9 };
type Opt = Record<string, unknown>;
interface Sent { who: string; what: string; id: string; o: Opt; person: string }
let sent: Sent[] = [];
/** Idempotency keys already answered: a repeat is not billed. */
const billed = new Set<string>();
let bank = 75_000;
let spentThere = 0;
let balanceDown = false;
const providerDown = new Set<string>();
let balanceReads = 0;
let wait = 0;
let now = 0;
let most = 0;
let onCall: ((n: number) => void) | null = null;
const byName = new Map<string, P>(cases.map((p) => [p.name, p]));
const slugOf = (p: P, i: number) => p.profiles?.[i].slug ?? `${p.name.toLowerCase().replace(/ /g, "-")}-${i}`;
const byLink = new Map<string, { p: P; i: number }>(cases.flatMap((p) => (p.profiles ?? []).map((_, i) => [LI(slugOf(p, i)), { p, i }] as const)));
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
const record = (p: P, i: number) => {
  const x = p.profiles![i];
  const all = x.jobs.map((j) => ({ title: j.title, company: { name: j.company, domain: j.domain ?? null }, is_current: !!j.now, start_at: "2022-01-01", end_at: j.now ? null : "2024-01-01" }));
  return { full_name: x.name ?? p.name, location: x.place === undefined ? US : x.place, social_profiles: { professional_network: { url: LI(slugOf(p, i)) } }, employment: { current: all.find((j) => j.is_current) ?? null, all } };
};
const fakeFetch = (async (url: string, init: RequestInit) => {
  if (url.includes("credit-usage")) {
    balanceReads++;
    return balanceDown ? json({ success: false, error: "no" }, 500) : json({ success: true, data: { remainingCredits: bank - spentThere, planCredits: 100_000 } });
  }
  const { alexandria: a } = JSON.parse(String(init.body)) as { alexandria: { provider: string; capability: string; options: Opt } };
  const o = a.options;
  const id = (init.headers as Record<string, string>)["x-request-id"];
  const link = (o.linkedin_url ?? o.person_linkedin_url ?? o.url) as string | undefined;
  const asked = (o.person_names as { value: string }[] | undefined)?.[0].value ?? (o.fullName as string) ?? (o.fullname as string) ?? (o.name as string);
  const p = asked ? byName.get(asked) : byLink.get(link!)?.p;
  sent.push({ who: a.provider, what: a.capability, id, o, person: p?.name ?? asked ?? "" });
  onCall?.(sent.length);
  now++;
  most = Math.max(most, now);
  if (wait) await new Promise((r) => setTimeout(r, wait));
  now--;
  if (providerDown.has(a.provider)) return json({ success: true, data: { alexandria: [{ error: { code: "PROVIDER_UNAVAILABLE", message: "down" } }] } });
  const hit = (data: unknown, credits: number) => {
    if (!billed.has(id)) spentThere += credits;
    billed.add(id);
    return json({ success: true, data: { alexandria: [{ data, creditsUsed: credits }] } });
  };
  const none = (data: unknown) => hit(data, 0);
  if (a.capability === "people/search") {
    const key = Object.keys(o).find((k) => /_company_/.test(k))!;
    const v = (o[key] as { value: string }[])[0].value;
    const found = (p?.profiles ?? []).map((x, i) => ({ x, i })).filter(({ x }) => x.jobs.some((j) => !!j.now === key.startsWith("current") && (key.endsWith("domains") ? j.domain : j.company) === v));
    const list = found.slice(0, o.limit as number).map(({ i }) => record(p!, i));
    return hit({ people: list, metadata: { total: found.length } }, list.length);
  }
  if (a.capability === "people/match") return p ? hit({ people: [record(p, 0)], metadata: { total: 1 } }, 1) : none({ people: [], metadata: { total: 0 } });
  if (a.capability === "people/enrich") {
    if (!p) return none({ result: { found: false, person: null } });
    const r = p.profiles![0];
    return hit({ result: { found: true, person: { full_name: p.name, location: { city: "Austin", state_code: "TX", country_code: "US" }, experiences: r.jobs.map((j) => ({ company_name: j.company, company_domain: j.domain, job_title: j.title, job_is_current: !!j.now })) } } }, 1);
  }
  const m = p?.mail?.[a.provider];
  const ok = m?.verified !== false;
  const price = m ? PRICE[a.provider] : 0;
  if (a.provider === "blitzapi") return hit({ result: { found: !!m, email: m?.email ?? null } }, price);
  if (a.provider === "anymailfinder") return hit({ result: { email_status: m ? (ok ? "valid" : "risky") : "not_found", valid_email: m && ok ? m.email : null } }, price);
  if (a.provider === "trykitt") return hit({ result: { email: m?.email ?? "no-results-found", validity: m ? (ok ? "valid" : "risky") : "invalid", validSMTP: ok, validIdentity: true } }, price);
  if (a.provider === "enrow") return hit({ result: { email: m?.email ?? null, qualification: m && ok ? "valid" : "invalid" } }, price);
  if (a.provider === "aiark") return m ? hit({ data: { email: { output: [{ address: m.email, found: true, status: ok ? "VALID" : "INVALID", domainType: "SMTP", generic: false }] }, location: m.place ? { default: m.place } : null } }, price) : none({ data: { email: { output: [] } } });
  return m ? hit({ contact: { email: m.email, name: p!.name } }, price) : none({ contact: null });
}) as unknown as typeof fetch;

const again = await import("../lib/starter/again");
const prof = await import("../lib/starter/profile");
const store = await import("../lib/starter/store");
const run = await import("../lib/starter/run");
const types = await import("../lib/starter/types");
const table = await import("../lib/table");
const { loadState } = await import("../lib/table");
const T = table.tableInternals;
type Job0 = NonNullable<Awaited<ReturnType<typeof loadState>>["starterJob"]>;

const logged: string[] = [];
const opts = { env: ON as Record<string, string | undefined>, fetch: fakeFetch, rateWaits: [0], log: (l: string) => void logged.push(l) };
const id = (i: number) => holderKey(`H${i}`);
const ledger = async () => (await loadState()).starterJob as Job0;
const emailOf = async (i: number) => (await loadState()).values[`${types.starterPersonId(`e${i}`)}.email`]?.value ?? null;
const linkOf = async (i: number) => (await loadState()).values[`${types.starterPersonId(`e${i}`)}.linkedin`]?.value ?? null;
const entry = async (i: number) => (await ledger()).again?.[store.againKey(cases[i].name, id(i))];
/** The first pass's ledger as it stands before a second pass: everyone tried once, nobody kept. */
async function reset() {
  sent = [];
  bank = 75_000;
  spentThere = 0;
  balanceDown = false;
  providerDown.clear();
  onCall = null;
  await T.mutate((s) => {
    const people: Job0["people"] = {};
    cases.forEach((p, i) => {
      if (p.first === null) return;
      const key = p.site ? store.personKey(p.name, p.site) : p.slug ? store.profileKey(p.name, LI(p.slug)) : store.searchKey(p.name, id(i));
      people[key] = { s: p.first ?? "miss", at: "2026-12-15T00:00:00.000Z", g: p.site ? "fr" : p.slug ? "fp" : "fs", c: 0 };
    });
    s.starterJob = { people, current: null, last: null } as Job0;
    for (const k of Object.keys(s.values)) if (/^p_starter/.test(k)) delete s.values[k];
    s.starterSeats = [];
    delete s.spend;
  });
}
const go = async (p: { maxCredits?: number; trial?: boolean } = {}, more: Partial<typeof opts> & { balanceEveryMs?: number } = {}) => {
  const r = await run.startStarter({ mode: "again", maxCredits: p.maxCredits ?? 0, companies: 0, fractionals: 0, ...(p.trial ? { trial: true } : {}) }, { ...opts, ...more, wait: true });
  if (!r.ok) return r;
  return { ok: true as const, run: await r.done! };
};

/** Every word a log line may never hold. */
const names = cases.slice(0, 30).map((p) => p.name);
const leaks = (x: string) => [...names, "clientele", "advisory.test", "@", "linkedin.com"].filter((w) => x.toLowerCase().includes(w.toLowerCase()));
await table.nameOffByName("Olly Optout", cl(22).name);

if (MANY) {
  /* ---------- the time at many people ---------- */
  await reset();
  const { monitorEventLoopDelay } = await import("node:perf_hooks");
  bank = 10_000_000;
  process.env.RN_SPEND_BUDGET_USD = "100000";
  const h = monitorEventLoopDelay({ resolution: 5 });
  let t0 = performance.now();
  await again.againPreview(opts);
  console.log(`preview: ${Math.round(performance.now() - t0)} ms, ${cases.length} people on file`);
  // One ordinary save, for comparison: what any change in Merlin costs at this size.
  h.enable();
  await T.mutate((s) => void (s.starterSeats = ["e1"]));
  await new Promise((r) => setTimeout(r, 1500));
  console.log(`longest pause of one ordinary save: ${Math.round(h.max / 1e6)} ms`);
  h.reset();
  t0 = performance.now();
  const r = await go({ maxCredits: 1_000_000 });
  const ms = performance.now() - t0;
  h.disable();
  if (r.ok) console.log(`${r.run.again!.tried} people in ${Math.round(ms / 1000)} s (${(ms / r.run.again!.tried).toFixed(1)} ms each, provider time 0); longest pause ${Math.round(h.max / 1e6)} ms, 99 in 100 under ${Math.round(h.percentile(99) / 1e6)} ms; calls ${sent.length}; ${types.runWords(r.run)}`);
  else console.log(r);
  rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}

console.log("\nSecond pass: who can be tried");
await reset();
const t0 = await store.againTargets();
eq("people it can try: missed, not kept or failed the first time, no email on file", t0.targets.map((t) => t.name).sort(), [...cases.slice(0, 18), cases[28], cases[29]].map((p) => p.name).sort());
eq("people it can't, by reason, counts only", Object.fromEntries(Object.entries(t0.cant).sort()), { "email on file": 1, "in California": 2, "not in the first pass yet": 1, "out of view": 1, "outside the United States": 1, "same name at the same company": 2, "second try done": 1 });
check("in a seat now first, ended after", t0.targets.at(-1)?.name === "Sid Tarn", t0.targets.at(-1)?.name);
const v0 = await again.againPreview(opts);
check("the preview spends nothing: one read of the balance, no lookup", sent.length === 0 && v0.can === 20 && v0.left === 75_000 && v0.reserve === 5000);
check("  the budget left is the brake's room: 95% of $75 at $0.001 a credit", v0.budgetLeft === 71_250, v0.budgetLeft);
eq("  the most it can spend: people by the most one can cost, within the balance and the budget", v0.most, Math.min(20 * again.PERSON_MAX, 70_000, 71_250));
eq("the reserve is 5,000 unless set", [again.reserveOf({}), again.reserveOf({ RN_STARTER_RESERVE: "800" })], [5000, 800]);

console.log("\nSecond pass: each rule");
wait = 2;
const a1 = await go();
wait = 0;
if (!a1.ok) throw new Error(a1.error);
const c1 = a1.run.again!;
check("it finishes, everyone tried once", a1.run.stopped === "done" && c1.tried === 20, a1.run);
eq("one profile with a fractional role at the client and a firm of their own: the address is kept", await emailOf(0), "ada@birchgrowth.test");
check("  their public profile link too", (await linkOf(0)) === LI("ada-birch-0"));
check("two people of the name at the client: nobody", (await emailOf(1)) === null && (await linkOf(1)) === null && !sent.some((x) => x.what !== "people/search" && x.person === "Ben Cole") && c1.several === 1);
check("a regular employee at the client: nobody", (await emailOf(2)) === null && (await linkOf(2)) === null && !sent.some((x) => x.what !== "people/search" && x.person === "Cara Dell") && c1.weak === 1);
check("California on the profile: stopped there, nothing stored, marked for good", (await emailOf(3)) === null && (await linkOf(3)) === null && !sent.some((x) => x.what !== "people/search" && x.person === "Dan Eames") && (await entry(3))?.p === 1);
check("abroad on the profile: the same", (await emailOf(4)) === null && (await linkOf(4)) === null && !sent.some((x) => x.what !== "people/search" && x.person === "Eva Finch") && (await entry(4))?.p === 1);
check("a client's address is never kept", (await emailOf(5)) === null && (await entry(5))?.s === "rejected");
eq("a role mailbox is never kept, the next source is asked", await emailOf(6), "gus@hahnadvisory.test");
check("an address nobody verified is never kept", (await emailOf(7)) === null && (await entry(7))?.s === "rejected");
eq("the dearest step is asked last, and only when the others found nothing", [await emailOf(8), sent.filter((x) => x.person === "Ida Jory" && x.what !== "people/search").map((x) => x.who).join()], ["ida@joryadvisory.test", "blitzapi,anymailfinder,trykitt,enrow,aiark,findymail"]);
check("matched with no firm of their own: no address looked for", (await emailOf(9)) === null && !sent.some((x) => x.person === "Jon Kerr" && x.what !== "people/search") && c1.noFirm === 1);
eq("an employee at the client who has a firm of their own is theirs", await emailOf(10), "kay@lorneco.test");
check("nobody by that name: free, a miss", (await entry(11))?.s === "miss" && (await entry(11))?.c === 0);
eq("the profile link on file is read when the name finds nobody (a client by name, Inc dropped)", await emailOf(12), "mia@nashworks.test");
check("an email source says California: stopped, nothing stored, marked for good", (await emailOf(13)) === null && (await linkOf(13)) === null && (await entry(13))?.p === 1 && c1.place === 3);
eq("their own personal address is kept, as the first pass does", await emailOf(14), "ora.pine@gmail.com");
check("an address at a company that is not theirs is not kept", (await emailOf(15)) === null);
eq("their firm's website on file is where they are looked for first", [sent.find((x) => x.person === "Rae Stone")?.o.current_company_domains, await emailOf(16)], [[{ value: "stonerev.test", exact_match: true }], "rae@stonerev.test"]);
check("  findymail is not asked the same firm again", !sent.some((x) => x.who === "findymail" && x.o.domain === "stonerev.test"));
const never = cases.slice(18, 28).map((p) => p.name);
check("nobody who must not be sent was sent", !sent.some((x) => never.includes(x.person) || never.some((n) => JSON.stringify(x.o).includes(n))));
check("the people asked for at once: never more than 5", most <= 5 && most > 1, most);
check("each call has its own key, with no name in it", new Set(sent.map((x) => x.id)).size === sent.length && sent.every((x) => /^starter2-[A-Za-z0-9_-]{24}-[a-z]+-[A-Za-z0-9_-]{10}$/.test(x.id)));
eq("the counts are what was spent", [c1.credits, Object.values(c1.steps).reduce((n, x) => n + x!.credits, 0), Object.values((await ledger()).again!).reduce((n, x) => n + x.c, 0)], [spentThere, spentThere, spentThere]);
eq("credits left: the balance less what was spent", c1.left, 75_000 - spentThere);
eq("the month's spend has it", Math.round((Object.values((await loadState()).spend!.months)[0].runs[Object.keys(Object.values((await loadState()).spend!.months)[0].runs)[0]] ?? 0) * 1000), spentThere);
check("matched and found add up", c1.found === 8 && c1.matched === c1.found + c1.noFirm + c1.rejected && c1.tried === c1.matched + c1.noMatch + c1.weak + c1.several + c1.place, c1);
eq("no log line names anyone", leaks(logged.join("\n")), []);
check("the status holds counts only", leaks(JSON.stringify((await store.starterStatus()))).filter((x) => x !== "@").length === 0);
check("members see it as Merlin's starter set, like every other", (await loadState()).values[`${types.starterPersonId("e0")}.email`].by === "starter" && (await loadState()).starterSeats!.includes("e0"));

console.log("\nSecond pass: never twice");
const n1 = sent.length;
const a2 = await go();
check("started again: nobody is left, nothing sent", !a2.ok && /Nobody is left/.test((a2 as { error: string }).error) && sent.length === n1, a2);
await T.mutate((s) => void (s.starterJob!.people = {}));
const back = [...(await store.fsTargets(1000)), ...(await store.fpTargets(1000)), ...(await store.frTargets(1000))].map((t) => t.name);
check("someone barred by place is never looked up again, by the first pass's paths either", back.length > 0 && !["Dan Eames", "Eva Finch", "Ned Olsen"].some((n) => back.includes(n)), back);

console.log("\nSecond pass: the money");
await reset();
balanceDown = true;
const b0 = await go();
check("the balance can't be read and no cap is typed: it does not start", !b0.ok && /can't be read/.test((b0 as { error: string }).error) && sent.length === 0, b0);
const b1 = await go({ maxCredits: 12 });
check("  with a cap typed it goes on, and never past the cap", b1.ok && b1.run.stopped === "cap" && b1.run.again!.credits <= 12 && spentThere <= 12 && b1.run.again!.left === null, b1);
await reset();
onCall = (n) => void (n === 8 && (balanceDown = true));
const b2 = await go({}, { balanceEveryMs: 0 });
check("the balance can't be read any more while it runs: it stops, and says so", b2.ok && b2.run.stopped === "balance" && b2.run.again!.tried < 20 && /can't be read/.test(types.runWords(b2.run)), b2);
await reset();
bank = 5000;
check("at the reserve: it does not start", !(await go()).ok && sent.length === 0);
bank = 5030;
const b3 = await go();
check("the balance running out: it stops above the reserve, for that reason", b3.ok && ["credits", "cap"].includes(b3.run.stopped!) && bank - spentThere >= 5000 && b3.run.again!.tried < 20, b3);
await reset();
bank = 6000;
onCall = (n) => void (n === 10 && (bank = 5010 + spentThere));
const b4 = await go({}, { balanceEveryMs: 0 });
check("other work using the same credits meanwhile: seen, and it stops at the reserve", b4.ok && b4.run.stopped === "credits" && bank - spentThere >= 5000 && /down to the reserve/.test(types.runWords(b4.run)), b4);
await reset();
{
  const month = new Date().toISOString().slice(0, 7);
  await T.mutate((s) => void ((s as { spend?: unknown }).spend = { months: { [month]: { runs: { "test-before": 71.23 } } } }));
  const v = await again.againPreview(opts);
  const b5 = await go();
  check("the month's limit: the card shows what it leaves, and the run says it was the limit, not the balance", v.budgetLeft > 0 && v.budgetLeft <= 20 && v.most === v.budgetLeft && b5.ok && b5.run.stopped === "budget" && spentThere <= 20 && /spending limit, not by the credits left/.test(types.runWords(b5.run)), { v, b5 });
}
await reset();
const b6 = await run.startStarter({ mode: "again", maxCredits: 0, companies: 0, fractionals: 0 }, { ...opts, env: { ...ON, RN_STARTER: "" }, wait: true });
check("the switch off: nothing starts", !b6.ok && sent.length === 0);

console.log("\nSecond pass: a restart");
await reset();
wait = 2;
let cut = 0;
const dying = (async (u: string, i: RequestInit) => {
  if (!u.includes("credit-usage") && ++cut > 30) throw Object.assign(new Error("gone"), { die: true });
  return fakeFetch(u, i);
}) as unknown as typeof fetch;
// The process dies: what it had is the record and the ledger as last saved.
const r0 = await go({ maxCredits: 1000 }, { fetch: dying });
wait = 0;
const before = sent.length;
const triedThen = r0.ok ? r0.run.again!.tried : 0;
await T.mutate((s) => {
  const j = s.starterJob!;
  const keep = Object.entries(j.again ?? {}).filter(([, x]) => x.s !== "error").slice(0, 4);
  j.again = Object.fromEntries(keep);
  j.current = { ...structuredClone(j.last!), endedAt: null, stopped: null, again: { ...j.last!.again!, tried: 4 } } as typeof j.current;
  j.last = null;
});
const kept4 = Object.keys((await ledger()).again!);
const spent4 = spentThere;
check("  the first go got somewhere before it died", triedThen > 0 && before >= 30);
check("the record says a run is going: the due check carries on", (await run.maybeStarter(opts)) === true);
const r1 = await run.starterFlight();
const after = sent.slice(before);
const names4 = t0.targets.filter((t) => kept4.includes(t.key)).map((t) => t.name);
check("  it finishes, the people done before are not asked again", r1?.stopped === "done" && r1.again!.tried === 20 && !after.some((x) => names4.includes(x.person)), r1);
const again2 = after.filter((x) => sent.slice(0, before).some((y) => y.id === x.id));
check("  a question repeated after it has the same key, so it is billed once", again2.length > 0 && spentThere >= spent4 && new Set(sent.map((x) => x.id)).size === billed.size + sent.filter((x, i) => !billed.has(x.id) && sent.findIndex((y) => y.id === x.id) === i).length);
check("one run at a time", (await ledger()).current === null);

console.log("\nSecond pass: a provider that is down");
await reset();
billed.clear();
providerDown.add("blitzapi");
const p1 = await go();
const pc = p1.ok ? p1.run.again! : null;
check("the others go on, the counts say so, and it is left out after 5 failures in a row", !!pc && p1.ok && p1.run.stopped === "done" && pc.down.join() === "blitzapi" && pc.errors.blitzapi >= 5 && pc.errors.blitzapi < 10 && pc.found >= 4 && /blitzapi \d+ \(skipped/.test(types.runWords(p1.run)), pc);
check("  people it could have answered for are marked failed, to try later", (await entry(0))?.s === "error" && (await entry(0))!.e!.includes("blitzapi"));
providerDown.clear();
const n5 = sent.length;
const p2 = await go();
check("a later run tries only those, and finds them", p2.ok && p2.run.again!.tried === pc!.failed && (await emailOf(0)) === "ada@birchgrowth.test" && sent.length > n5, p2);
const same = sent.slice(n5).filter((x) => x.what === "people/search").every((x) => sent.slice(0, n5).some((y) => y.id === x.id));
check("  what was answered before is asked with the same key (not billed again), the failed step with a new one", same && sent.slice(n5).some((x) => x.who === "blitzapi" && /-2$/.test(x.id)));
await reset();
providerDown.add("fullenrich");
const p3 = await go();
check("nobody can be found by name: people with a link on file go on, the rest wait untried", p3.ok && p3.run.stopped === "error" && (await emailOf(12)) === "mia@nashworks.test" && Object.keys((await ledger()).again!).length < 12, p3);
await reset();
const p4 = await go({}, { fetch: (async (u: string, i: RequestInit) => (u.includes("credit-usage") ? fakeFetch(u, i) : json({ error: "x" }, 401))) as unknown as typeof fetch });
check("a refused key stops it at once", p4.ok && p4.run.stopped === "key" && Object.keys((await ledger()).again ?? {}).length === 0, p4);
await reset();
const p5 = await go({}, { fetch: (async (u: string, i: RequestInit) => (u.includes("credit-usage") ? fakeFetch(u, i) : json({ error: "x" }, 402))) as unknown as typeof fetch });
check("  credits used up at the provider: it says credits", p5.ok && p5.run.stopped === "credits");

console.log("\nSecond pass: the trial, then the rest");
await reset();
const s1 = await store.againTargets({ limit: 5, spread: true });
check("a trial is a fair sample: picked evenly through the order", s1.targets.length === 5 && new Set(s1.targets.map((t) => t.key)).size === 5 && s1.targets[1].name === t0.targets[4].name);
const tr = await go({ trial: true });
check("the trial tries 100 at most and its cost per email is kept", tr.ok && tr.run.again!.trial && tr.run.again!.limit === 100 && types.costPerEmail(tr.run.again!)! > 0 && !!(await ledger()).trial, tr);
const step = (asked: number, kept: number) => ({ asked, answered: kept, kept, credits: 0 });
eq("a step the trial shows finds almost nothing is left out: asked 20 times, under 2 in 100 kept", types.weakSteps({ steps: { domain: step(100, 0), enrow: step(30, 0), aiark: step(19, 0), findymail: step(60, 1), trykitt: step(40, 1) } } as never), ["enrow", "findymail"]);
await reset();
await T.mutate((s) => void (s.starterJob!.trial = { ...(tr.ok ? structuredClone(tr.run) : ({} as never)), again: { ...(tr.ok ? tr.run.again! : ({} as never)), steps: { enrow: step(30, 0), findymail: step(60, 0) } } }));
const fr = await go();
check("  the full run never asks it", fr.ok && fr.run.again!.skipped.join() === "enrow,findymail" && !sent.some((x) => x.who === "enrow" || x.who === "findymail"));
eq("parseStart: the trial and everyone, an optional cap", [store.parseStart({ mode: "again", trial: true }), store.parseStart({ mode: "again", maxCredits: 900 }), "error" in store.parseStart({ mode: "again", maxCredits: "x" })], [{ mode: "again", maxCredits: 0, companies: 0, fractionals: 0, profiles: 0, trial: true }, { mode: "again", maxCredits: 900, companies: 0, fractionals: 0, profiles: 0 }, true]);

console.log("\nReading a profile");
const K = { name: "Ann Lee", clients: ["acme.test"], clientNames: ["Acme"] };
const pf = (jobs: Job[], name = "Ann Lee") => ({ name, link: null, place: null, jobs: jobs.map((j) => ({ company: j.company, domain: j.domain ?? null, title: j.title, current: !!j.now })) });
eq("a coded member id is never a link", [prof.publicLink("https://www.linkedin.com/in/ACwAAB1234567890abcdefgh"), prof.publicLink("https://www.linkedin.com/sales/lead/ACwAAB12,NAME"), !!prof.publicLink("https://www.linkedin.com/in/acorn-lee")], [null, null, true]);
eq("places", ["Oakland, California, United States", "Oakland, CA", "Toronto, Ontario, Canada", "Leeds, England, United Kingdom", "Accra, Greater Accra, Ghana", "Austin, Texas, United States", "Boise, ID", "", null].map((x) => prof.barred(x)), [true, true, true, true, true, false, false, false, false]);
check("a country code CA is Canada, never California", prof.placeText({ city: "Calgary", country_code: "CA" }) === "Calgary, Canada");
eq("a name: a middle name is fine, another last name is not", [prof.sameFullName("Ann Lee", "Ann B. Lee"), prof.sameFullName("Ann Lee", "Ann Leeds"), prof.sameFullName("Ann Lee", "Anna Lee")], [true, false, false]);
eq("Product Owner and Principal Engineer run nothing", prof.ownFirms(pf([{ company: "Big Co", domain: "bigco.test", title: "Product Owner", now: true }, { company: "Huge Co", domain: "hugeco.test", title: "Principal Engineer", now: true }]), K), []);
eq("a past founder's firm is not where they are", prof.ownFirms(pf([{ company: "Old Co", domain: "oldco.test", title: "Founder" }]), K), []);
eq("a fractional CEO's company is a client", [prof.ownFirms(pf([{ company: "Other Co", domain: "other.test", title: "Fractional CEO", now: true }]), K), prof.clientSites(pf([{ company: "Other Co", domain: "other.test", title: "Fractional CEO", now: true }]), K)], [[], ["acme.test", "other.test"]]);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
