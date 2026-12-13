/**
 * Checks of starter emails (lib/starter): Merlin's starter set, verified work emails for decision
 * makers at companies on file and for fractionals on file, found on the server by an admin's run.
 *
 *  - the switch: RN_STARTER off or no provider key, nothing runs and nothing is sent;
 *  - the call: the documented scrape endpoint with an alexandria body, the key as a Bearer token, a
 *    name and a domain only, an idempotency key with no name in it;
 *  - who is sent: companies with a United States HQ and a website of their own, hiring now first,
 *    then the best fit to members' ideal clients, then the most viewed; up to 3 per company (the top
 *    leader, then the head of each hired function); fractionals by their seat, own firm's domain;
 *  - who is never sent, decided before any call: California, outside the United States, opted out
 *    (Remove my name), a member who keeps out of view, a name hidden on its seat, free mail domains,
 *    anyone with an email on file, anyone tried before;
 *  - what is kept: verified, on the company's own domain (or the fractional's firm's), no free mail,
 *    no role mailbox; stored as a contact fact by "starter", never over someone's email;
 *  - the cap: the run stops before a call that could pass it, and records what it spent;
 *  - the run resumes from its record after a restart, and a second run sends nobody again;
 *  - members: locked, "Added by Merlin", 1 credit to open, a confirm earns, a correction earns and
 *    replaces it; the display rules on read (Remove my name hides it, nothing to buy);
 *  - the admin's status and every log line: counts only, never a name, an email or a domain;
 *  - the copy: emails come from fellow fractionals and Merlin's starter set, no vendor name.
 *
 * Nothing leaves the machine: the provider is a fake fetch, lib/table.ts runs in this process on a
 * made-up seed in a temporary data folder. Every name, company and address here is made up.
 *
 *   npx tsx scripts/test-starter.mts
 */
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-starter-"));
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const TEST_KEY = Buffer.alloc(32, 9).toString("base64");
const holderKey = (id: string) => `p_${createHmac("sha256", Buffer.from(TEST_KEY, "base64")).update(`person:${id}`).digest("hex").slice(0, 20)}`;
const FAKE_KEY = "fc-test-not-a-real-key";
const ON = { RN_STARTER: "1", FIRECRAWL_API_KEY: FAKE_KEY };

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

/* ---------- the made-up seed ---------- */

const co = (id: string, name: string, website: string, hq: string, industry = "Software") => ({ id, fields: { name, website, hq, industry, employees: "51–200" } });
const person = (id: string, companyId: string, name: string, title: string, extra: Record<string, string> = {}) => ({ id, companyId, engagementId: null, source: "Member", fields: { name, title, relationship: "Decision maker", ...extra } });
const seat = (id: string, companyId: string, fn: string, extra: Record<string, unknown> = {}) => ({ id, companyId, fields: { source: "Seat scan", role: `Fractional ${fn} lead`, function: fn, type: "Fractional", status: "Active", start: "2025-01" }, ...extra });

interface Fr { id: string; name: string; site: string; hq: string; member?: boolean; holdName?: boolean }
const fractionals: Fr[] = [
  { id: "SNAV-AQ", name: "Avery Quinlan", site: "quinlanadvisory.test", hq: "Austin, TX" },
  { id: "SNAV-HV", name: "Harper Voss", site: "vossrevenue.test", hq: "San Jose, CA" },
  { id: "SNAV-IR", name: "Indy Roe", site: "roemarketing.test", hq: "London, United Kingdom" },
  { id: "SNAV-BO", name: "Blake Ortez", site: "ortezgrowth.test", hq: "Denver, CO", member: true },
  { id: "SNAV-KS", name: "Kit Sorel", site: "sorelgroup.test", hq: "Nashville, TN" },
  { id: "SNAV-UD", name: "Una Dowling", site: "gmail.com", hq: "Columbus, OH" },
  { id: "SNAV-FH", name: "Finn Hale", site: "halestrategy.test", hq: "Seattle, WA" },
  { id: "SNAV-GL", name: "Gray Lund", site: "lundventures.test", hq: "Portland, OR" },
  { id: "SNAV-MM", name: "Mo Mendez", site: "mendezops.test", hq: "Detroit, MI" },
  { id: "SNAV-NN", name: "Nameless Holder", site: "nameless.test", hq: "Boise, ID", holdName: true },
];

const seed = {
  builtAt: iso(-3),
  members: [
    { id: "m_admin", name: "Ada Admin", email: "admin-st@example.com", title: "Founder", token: "tok-admin-st" },
    { id: "m_sal", name: "Sal Seller", email: "sal-st@example.com", title: "Fractional VP Sales", token: "tok-sal-st" },
    { id: "m_kim", name: "Kim Checker", email: "kim-st@example.com", title: "Fractional CMO", token: "tok-kim-st" },
    // Members who keep themselves out of view: their own choice holds, whatever the seed says.
    { id: "m_blake", name: "Blake Ortez", email: "blake-st@example.com", title: "Fractional CMO", token: "tok-blake-st" },
    { id: "m_pia", name: "Pia Private", email: "pia-st@example.com", title: "CEO", token: "tok-pia-st" },
  ],
  companies: [
    co("c1", "Alder Robotics", "https://www.alderrobotics.test/", "Austin, TX"),
    co("c2", "Bolt Freight", "boltfreight.test", "Denver, CO"),
    co("c3", "Cedar Health", "cedarhealth.test", "San Diego, CA", "Healthcare"),
    co("c4", "Dachs Werke", "dachswerke.test", "Berlin, Germany"),
    co("c5", "Elm Social", "https://www.linkedin.com/company/elm-social", "Chicago, IL"),
    co("c6", "Fern Labs", "fernlabs.test", "Chicago, IL"),
    ...fractionals.map((f, i) => co(`cf${i}`, `Clientco ${String.fromCharCode(65 + i)}`, `clientco${i}.test`, f.hq)),
  ],
  engagements: [
    // Alder: a Marketing seat, a Finance seat, and an open Sales role (hiring now).
    seat("e_c1_mkt1", "c1", "Marketing"),
    seat("e_c1_fin", "c1", "Finance"),
    { id: "e_c1_open", companyId: "c1", fields: { source: "Demand scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Open role" } },
    seat("e_c2_fin", "c2", "Finance"),
    seat("e_c3_sales", "c3", "Sales"),
    seat("e_c4_sales", "c4", "Sales"),
    seat("e_c5_sales", "c5", "Sales"),
    ...fractionals.map((f, i) =>
      seat(`e_fr${i}`, `cf${i}`, "Sales", {
        holderKey: holderKey(f.id),
        ...(f.holdName ? {} : { holderFrom: "public profile" }),
        fields: { source: "Seat scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Active", start: "2025-01", ...(f.holdName ? {} : { operator: f.name }) },
      }),
    ),
  ],
  contacts: [
    person("p_riley", "c1", "Riley Stone", "CEO"),
    person("p_morgan", "c1", "Morgan Vale", "VP of Sales"),
    person("p_taylor", "c1", "Taylor Brook", "Chief Marketing Officer"),
    person("p_quinn", "c1", "Quinn Ash", "CFO"),
    person("p_pat", "c1", "Pat Wynn", "CTO"),
    person("p_cali", "c1", "Cali Person", "Co-Founder", { location: "San Francisco, California" }),
    person("p_lena", "c1", "Lena Fogg", "VP Marketing", { location: "London, England, United Kingdom" }),
    person("p_dana", "c1", "Dana Hadley", "Head of Marketing", { email: "dana@alderrobotics.test" }),
    person("p_avery", "c2", "Avery Kline", "Founder & CEO"),
    person("p_noel", "c2", "Noel Remy", "CFO"),
    person("p_jordan", "c2", "Jordan Pike", "VP Finance"),
    person("p_sam", "c3", "Sam Ortiz", "CEO"),
    person("p_bea", "c3", "Bea Lund", "VP Sales", { location: "Boston, Massachusetts" }),
    person("p_klaus", "c4", "Klaus Berg", "CEO"),
    person("p_lin", "c5", "Lin Kedd", "CEO"),
    person("p_pia", "c6", "Pia Private", "CEO"),
    person("p_omar", "c6", "Omar Quell", "Founder"),
  ],
  ownSites: Object.fromEntries(fractionals.map((f) => [holderKey(f.id), { site: f.site, how: "known site" }])),
  // A prospect: outreach only, never on a record.
  ownSiteProspects: { [holderKey("SNAV-NELL")]: { name: "Nell Brookfield", site: "brookfieldadvisory.test", how: "known site" } },
};
const seedFile = path.join(dir, "intel-seed.json");
writeFileSync(seedFile, JSON.stringify(seed));
const unlocked = (refs: string[], who: string[]) => Object.fromEntries(refs.map((r) => [r, who]));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {
      ...unlocked(["c1.identity", "c2.identity", "cf0.identity", "p_riley.name", "p_riley.title", "p_taylor.name", "p_taylor.title", "p_avery.name", "p_avery.title", "e_fr0.operator"], ["m_sal"]),
      "p_riley.name": ["m_sal", "m_kim"],
      "p_riley.title": ["m_sal", "m_kim"],
      "c1.identity": ["m_sal", "m_kim"],
    },
    seen: { m_sal: iso(-1), m_kim: iso(-1), m_admin: iso(-1) },
    profiles: {
      m_sal: { function: "Sales", onboarded: true, icp: { industries: ["Healthcare"], employees: [], revenue: [], countries: [] } },
      m_kim: { function: "Marketing", onboarded: true },
      m_blake: { function: "Marketing", onboarded: true, fractionals: false },
      m_pia: { function: "Sales", onboarded: true, fractionals: false },
    },
    // Fern Labs is the most viewed company.
    lockedViews: [1, 2, 3].map((i) => ({ companyId: "c6", member: `m_x${i}`, at: iso(-1) })),
    // Kit's email from their own website is on file already.
    ownEmails: { [holderKey("SNAV-KS")]: { email: "kit@sorelgroup.test", page: "https://sorelgroup.test/contact", at: iso(-5), how: "name match", site: "sorelgroup.test" } },
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: seedFile,
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "admin-st@example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_STARTER", "FIRECRAWL_API_KEY", "RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RESEND_API_KEY", "RN_OWNSITES"]) delete process.env[k];
globalThis.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

/* Every log line is kept: no name, email or domain may ever be in one. */
const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const line = a.map(String).join(" ");
    // The checks' own lines and section headings are this script's words, not the app's.
    if (!/^(PASS|FAIL) /.test(line) && !line.startsWith("\n")) logged.push(line);
    if (k === "log") orig(...a);
  };
}

/* ---------- the fake provider ---------- */

interface Sent { url: string; method: string; headers: Record<string, string>; body: { alexandria: { provider: string; capability: string; options: { name: string; domain: string } } } }
const sent: Sent[] = [];
const contact = (email: string, extra: Record<string, unknown> = {}) => ({ success: true, data: { alexandria: [{ provider: "findymail", capability: "people/email-find", data: { contact: { name: "x", email, domain: email.split("@")[1], ...extra } }, creditsUsed: 9 }] } });
const MISS = { success: true, data: { alexandria: [{ provider: "findymail", capability: "people/email-find", data: { contact: null }, creditsUsed: 0 }] } };
const ANSWERS: Record<string, unknown> = {
  "Riley Stone": contact("riley@alderrobotics.test"),
  "Taylor Brook": contact("taylor.brook@mail.alderrobotics.test"),
  "Quinn Ash": contact("quinn@alderrobotics.test", { status: "catch_all" }),
  "Avery Kline": contact("avery@boltfreight.test"),
  "Jordan Pike": contact("jordan.pike@gmail.com"),
  "Bea Lund": { success: true, data: { alexandria: [{ error: { code: "NOT_FOUND", message: "No email" } }] } },
  "Avery Quinlan": contact("avery@quinlanadvisory.test"),
  "Finn Hale": contact("info@halestrategy.test"),
  "Gray Lund": contact("gray@elsewhere.test"),
};
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  sent.push({ url: String(url), method: String(init?.method), headers: init?.headers as Record<string, string>, body });
  const name = body?.alexandria?.options?.name;
  return new Response(JSON.stringify(ANSWERS[name] ?? MISS), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const sentNames = () => sent.map((s) => s.body.alexandria.options.name);

/* ---------- the parts by themselves ---------- */

const types = await import("../lib/starter/types");
const provider = await import("../lib/starter/provider");
console.log("\nWhich address is kept");
eq("verified, on the company's own domain: kept", types.acceptEmail("Riley@AlderRobotics.test", "alderrobotics.test", true), { ok: true, email: "riley@alderrobotics.test" });
eq("  a subdomain of it: kept", types.acceptEmail("t@mail.alderrobotics.test", "alderrobotics.test", true).ok, true);
eq("not verified: never", types.acceptEmail("riley@alderrobotics.test", "alderrobotics.test", false), { ok: false, why: "not verified" });
eq("free mail: never", types.acceptEmail("riley@gmail.com", "alderrobotics.test", true), { ok: false, why: "free mail" });
eq("another domain: never", types.acceptEmail("riley@acme.test", "alderrobotics.test", true), { ok: false, why: "another domain" });
eq("  a domain that only ends the same: never", types.acceptEmail("riley@notalderrobotics.test", "alderrobotics.test", true), { ok: false, why: "another domain" });
eq("a role mailbox (info@, sales@, hello@): never", ["info", "sales", "hello", "careers"].map((l) => types.acceptEmail(`${l}@alderrobotics.test`, "alderrobotics.test", true).ok), [false, false, false, false]);
eq("not an address: never", types.acceptEmail("riley at acme", "alderrobotics.test", true), { ok: false, why: "not an address" });

console.log("\nWho is asked for at a company");
const ppl = (titles: string[]) => titles.map((title, i) => ({ id: i, title }));
eq("the top leader first, then the head of each hired function, 3 at most", types.pickDecisionMakers(ppl(["VP Sales", "CFO", "Founder & CEO", "CMO"]), ["Marketing", "Sales", "Finance"]).map((p) => p.title), ["Founder & CEO", "CMO", "VP Sales"]);
eq("a head of a function the company doesn't hire for is never asked for", types.pickDecisionMakers(ppl(["CEO", "CTO"]), ["Sales"]).map((p) => p.title), ["CEO"]);
check("titles: VP of Sales, Chief Revenue Officer, Head of Marketing read as the head", types.isHeadOf("Sales", "VP of Sales") && types.isHeadOf("Sales", "Chief Revenue Officer") && types.isHeadOf("Marketing", "Head of Marketing") && !types.isHeadOf("Sales", "Sales Manager"));

console.log("\nThe call to the provider");
let last: { url: string; init: RequestInit } | null = null;
const reply = (status: number, body: unknown) =>
  (async (url: string | URL, init?: RequestInit) => {
    last = { url: String(url), init: init! };
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
const o = (f: typeof fetch) => ({ apiKey: FAKE_KEY, fetch: f, requestId: "starter-abc" });
eq("a verified hit", await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(200, contact("ann@lee.test")))), { s: "hit", email: "ann@lee.test", verified: true, credits: 9 });
const lx = last as unknown as { url: string; init: RequestInit };
check("POST to the documented scrape endpoint, the key as a Bearer token, the idempotency key in x-request-id", lx.url === "https://api.firecrawl.dev/v2/scrape" && lx.init.method === "POST" && (lx.init.headers as Record<string, string>).Authorization === `Bearer ${FAKE_KEY}` && (lx.init.headers as Record<string, string>)["x-request-id"] === "starter-abc", lx);
eq("  the body: the email-find capability, a name and a domain only", JSON.parse(String(lx.init.body)), { alexandria: { provider: "findymail", capability: "people/email-find", options: { name: "Ann Lee", domain: "lee.test" } } });
eq("a catch-all address reads as not verified", (await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(200, contact("ann@lee.test", { status: "catch_all" }))))) as unknown, { s: "hit", email: "ann@lee.test", verified: false, credits: 9 });
eq("a miss costs nothing", await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(200, MISS))), { s: "miss", credits: 0 });
eq("NOT_FOUND is a miss", await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(200, ANSWERS["Bea Lund"]))), { s: "miss", credits: 0 });
eq("the data terms not accepted: stop (terms)", await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(200, { success: true, data: { alexandria: [{ error: { code: "THIRD_PARTY_DATA_TERMS_REQUIRED" } }] } }))), { s: "error", code: "terms", credits: 0 });
eq("a refused key: stop (key)", await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(401, { error: "Unauthorized" }))), { s: "error", code: "key", credits: 0 });
eq("too many: rate", await provider.findWorkEmail("Ann Lee", "lee.test", o(reply(429, {}))), { s: "error", code: "rate", credits: 0 });
eq("no network: an error, never a throw", await provider.findWorkEmail("Ann Lee", "lee.test", o((async () => { throw new Error("down"); }) as typeof fetch)), { s: "error", code: "network", credits: 0 });

/* ---------- the table ---------- */

const table = await import("../lib/table");
const store = await import("../lib/starter/store");
const run = await import("../lib/starter/run");
const T = table.tableInternals;
const BASE = "https://post.example.com";
const stateOnDisk = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
const view = (tok: string) => table.buildView(tok, { fresh: true });
type V = Awaited<ReturnType<typeof view>>;
const credits = async (tok: string) => (await view(tok)).me!.credits;
const recOf = (v: V, rawId: string) => {
  const id = T.pubId(rawId);
  for (const c of v.companies) {
    const p = (c.people ?? []).find((x) => x.id === id) ?? c.engagements.flatMap((e) => e.people).find((x) => x.id === id);
    if (p) return p;
  }
  return null;
};
const refused = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};
const runLog: string[] = [];
const opts = { env: ON, fetch: fakeFetch, rateWaits: [], log: (l: string) => runLog.push(l) };
const flush = async () => {
  await T.mutate(() => {});
};

console.log("\nThe switch");
const offStart = await run.startStarter({ mode: "pilot", maxCredits: 3000, companies: 100, fractionals: 100 }, { ...opts, env: {} });
check("RN_STARTER off: a run can't start, and says so", !offStart.ok && /RN_STARTER=1/.test((offStart as { error: string }).error), offStart);
const noKey = await run.startStarter({ mode: "pilot", maxCredits: 3000, companies: 100, fractionals: 100 }, { ...opts, env: { RN_STARTER: "1" } });
check("no provider key: a run can't start, and says which variable to set", !noKey.ok && /FIRECRAWL_API_KEY/.test((noKey as { error: string }).error), noKey);
check("  nothing was sent, nothing is in the state", sent.length === 0 && !stateOnDisk().starterJob);
check("the scheduler only checks with RN_STARTER=1", /process\.env\.RN_STARTER === "1"\) await import\("\.\/starter\/run"\)/.test(readFileSync(path.join(ROOT, "lib/jobs.ts"), "utf8")));
eq("the pilot's sizes: 100 companies, 100 fractionals, 3,000 credits", store.parseStart({ mode: "pilot" }), { mode: "pilot", maxCredits: 3000, companies: 100, fractionals: 100 });
check("a full run needs a cap", "error" in store.parseStart({ mode: "full" }) && !("error" in store.parseStart({ mode: "full", maxCredits: 500 })));

console.log("\nWho is sent, decided before any call");
{
  const [sd, s] = await Promise.all([table.loadSeed(), table.loadState()]);

  const order = store.companyOrder(sd, s, T.graph(sd, s)).map((c) => c.id);
  check("companies: United States HQ and an own website only (no Berlin, no profile link for a website)", !order.includes("c4") && !order.includes("c5"), order);
  check("  hiring now first, then the best fit to members' ideal clients, then the most viewed", order.indexOf("c1") === 0 && order.indexOf("c3") === 1 && order.indexOf("c6") === 2 && order.indexOf("c6") < order.indexOf("c2"), order);
}
const dm = await store.dmTargets();
const dmNames = dm.flatMap((c) => c.people.map((p) => p.name));
eq("at Alder: the CEO, then the heads of the hired functions, 3 at most (the head of Sales waits)", dm.find((c) => c.companyId === "c1")?.people.map((p) => p.name), ["Riley Stone", "Quinn Ash", "Taylor Brook"]);
check("  the company's own domain, from its website", dm.find((c) => c.companyId === "c1")!.people.every((p) => p.domain === "alderrobotics.test"));
check("never: California (a Bay Area co-founder; a CEO at a California company with no place of their own)", !dmNames.includes("Cali Person") && !dmNames.includes("Sam Ortiz"));
check("  a person in Boston at a California company is asked for (the person's own place decides)", dmNames.includes("Bea Lund"));
check("never: outside the United States (a London VP, a Berlin company)", !dmNames.includes("Lena Fogg") && !dmNames.includes("Klaus Berg"));
check("never: anyone with an email on file", !dmNames.includes("Dana Hadley"));
check("never: a member who keeps out of view", !dmNames.includes("Pia Private") && dmNames.includes("Omar Quell"));
check("never: a company without a website of its own", !dmNames.includes("Lin Kedd"));
check("Bolt Freight's CFO before the run: in", dmNames.includes("Noel Remy"));
await table.nameOffByName("Noel Remy", "Bolt Freight");
check("Remove my name at Bolt Freight, before the run: marked", (stateOnDisk().leadersRemoved?.c2 ?? []).length === 1);
const dm2 = (await store.dmTargets()).flatMap((c) => c.people.map((p) => p.name));
check("  never: someone who opted out (Remove my name), and the next head comes in", !dm2.includes("Noel Remy") && dm2.includes("Jordan Pike"), dm2);
const fr = await store.frTargets();
const frNames = fr.map((t) => t.name);
check("fractionals: by their seat, at their own firm's domain", fr.find((t) => t.name === "Avery Quinlan")?.domain === "quinlanadvisory.test" && fr.find((t) => t.name === "Avery Quinlan")?.seatId === "e_fr0");
check("  never: a seat at a California company, or abroad", !frNames.includes("Harper Voss") && !frNames.includes("Indy Roe"));
check("  never: a member who keeps out of view", !frNames.includes("Blake Ortez"));
check("  never: an email on file from their own website", !frNames.includes("Kit Sorel"));
check("  never: a free mail domain for a firm's site", !frNames.includes("Una Dowling"));
check("  never: a seat with no public name", !frNames.includes("Nameless Holder"));
check("nothing was sent while choosing", sent.length === 0);
const NEVER = ["Cali Person", "Sam Ortiz", "Lena Fogg", "Klaus Berg", "Dana Hadley", "Pia Private", "Lin Kedd", "Noel Remy", "Harper Voss", "Indy Roe", "Blake Ortez", "Kit Sorel", "Una Dowling", "Nameless Holder", "Morgan Vale", "Pat Wynn"];

console.log("\nThe cap");
const capped = await run.startStarter({ mode: "full", maxCredits: 10, companies: 100, fractionals: 100 }, { ...opts, wait: true });
const capRun = capped.ok ? await capped.done! : null;
check("a 10-credit cap: one call (a lookup can cost 9), then it stops at the cap", !!capRun && sent.length === 1 && capRun.stopped === "cap", { sent: sent.length, stopped: capRun?.stopped });
check("  credits spent recorded, never past the cap", !!capRun && capRun.by.dm.credits + capRun.by.fr.credits === 9 && capRun.by.dm.credits <= 10);
eq("  the first sent is the first company's top leader", sentNames(), ["Riley Stone"]);
const sh0 = sent[0];
check("  the request carries no name in its idempotency key", sh0.headers["x-request-id"].startsWith("starter-") && !/riley|stone/i.test(sh0.headers["x-request-id"]), sh0.headers);
check("  the run's record says how it ended, the slot is free", stateOnDisk().starterJob.last?.stopped === "cap" && stateOnDisk().starterJob.current === null);

console.log("\nA run, resumed after a restart");
const r2 = store.newRun({ mode: "full", maxCredits: 1000, companies: 50, fractionals: 50 }, new Date().toISOString());
check("a run's record claims the slot (as if the server stopped right after)", await store.claimRun(r2));
check("  a second claim while it is open: refused", !(await store.claimRun(store.newRun({ mode: "pilot", maxCredits: 3000, companies: 100, fractionals: 100 }, new Date().toISOString()))));
check("  with RN_STARTER off the due check carries on with nothing", (await run.maybeStarter({ ...opts, env: {} })) === false && sent.length === 1);
check("the due check carries on from the record", (await run.maybeStarter(opts)) === true);
const done2 = await run.starterFlight();
await flush();
check("  it finishes", done2?.stopped === "done" && stateOnDisk().starterJob.current === null && stateOnDisk().starterJob.last?.id === r2.id, done2);
const names2 = sentNames();
check("nobody who must never be sent was sent", !NEVER.some((n) => names2.includes(n)), names2);
eq("each person sent once (Riley not again)", names2.length, new Set(names2).size);
check("  3 at most at any one company, earlier runs counted (the head of Sales at Alder waits)", (["alderrobotics.test", "boltfreight.test", "cedarhealth.test", "fernlabs.test"] as const).every((d) => sent.filter((s) => s.body.alexandria.options.domain === d).length <= 3));
eq("decision makers first, then fractionals", names2.slice(0, 7), ["Riley Stone", "Quinn Ash", "Taylor Brook", "Bea Lund", "Omar Quell", "Avery Kline", "Jordan Pike"]);
check("fractionals sent: the ones the rules let through", ["Avery Quinlan", "Finn Hale", "Gray Lund", "Mo Mendez"].every((n) => names2.includes(n)));
const st = stateOnDisk();
eq("kept: verified, own domain (a subdomain too), no free mail, no role mailbox", {
  riley: st.values["p_riley.email"]?.value,
  taylor: st.values["p_taylor.email"]?.value,
  avery: st.values["p_avery.email"]?.value,
  quinlan: st.values[`p_starter_e_fr0.email`]?.value,
}, { riley: "riley@alderrobotics.test", taylor: "taylor.brook@mail.alderrobotics.test", avery: "avery@boltfreight.test", quinlan: "avery@quinlanadvisory.test" });
check("  stored as contact facts by the starter set", ["p_riley", "p_taylor", "p_avery", "p_starter_e_fr0"].every((id) => st.values[`${id}.email`].by === "starter"));
check("not kept: a catch-all, a free mail address, a role mailbox, another domain", !st.values["p_quinn.email"] && !st.values["p_jordan.email"] && !st.values["p_starter_e_fr6.email"] && !st.values["p_starter_e_fr7.email"]);
const L = st.starterJob.people as Record<string, { s: string; g: string; c: number }>;
const ledgerCount = (g: string, s: string) => Object.values(L).filter((a) => a.g === g && a.s === s).length;
eq("the ledger: everyone tried, by outcome (decision makers)", [ledgerCount("dm", "hit"), ledgerCount("dm", "rejected"), ledgerCount("dm", "miss")], [3, 2, 2]);
eq("  and fractionals", [ledgerCount("fr", "hit"), ledgerCount("fr", "rejected"), ledgerCount("fr", "miss")], [1, 2, 1]);
const ledgerText = JSON.stringify(st.starterJob);
const SECRETS = [...seed.contacts.map((c) => c.fields.name), ...fractionals.map((f) => f.name)].flatMap((n) => [n, n.split(" ")[1]]).concat(["alderrobotics", "boltfreight", "quinlanadvisory", "cedarhealth", "@"]);
const leaks = (text: string) => SECRETS.filter((x) => text.toLowerCase().includes(x.toLowerCase()));
eq("the ledger and the run's record hold no name, email or domain", leaks(ledgerText), []);
check("  the ledger's keys are one-way keys", Object.keys(L).every((k) => /^[A-Za-z0-9_-]{24}$/.test(k)));
const spentAll = (done2!.by.dm.credits + done2!.by.fr.credits);
eq("credits spent recorded: 9 a found address (kept or not), a miss free", spentAll, 9 * (2 + 2 + 1 + 2));

console.log("\nNever the same person twice");
const before = sent.length;
const again = await run.startStarter({ mode: "full", maxCredits: 1000, companies: 50, fractionals: 50 }, { ...opts, wait: true });
const againRun = again.ok ? await again.done! : null;
check("a second run sends nobody again", sent.length === before && againRun?.stopped === "done", { sent: sent.length - before, stopped: againRun?.stopped });

console.log("\nWhat members see");
let sal = await view("tok-sal-st");
const riley = recOf(sal, "p_riley");
check("the email is locked, from Merlin's starter set, with no month", riley?.cells.email?.s === "locked" && (riley.cells.email as { from?: string }).from === "starter" && !(riley.cells.email as { mon?: string }).mon, riley?.cells.email);
check("  no address in the member's view before they open it", !JSON.stringify(sal).includes("riley@alderrobotics.test"));
const c0 = await credits("tok-sal-st");
await table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: riley!.id, field: "email" }, BASE);
sal = await view("tok-sal-st");
const c1 = await credits("tok-sal-st");
check("1 credit opens it", c0 - c1 === 1 && (recOf(sal, "p_riley")?.cells.email as { v?: string }).v === "riley@alderrobotics.test", { c0, c1, cell: recOf(sal, "p_riley")?.cells.email });
check("  its lock reads Added by Merlin", (await import("../lib/provenance")).lockSource(riley!.cells.email as { from?: string }) === "Added by Merlin");
check("  still marked as from the starter set once open", (recOf(sal, "p_riley")?.cells.email as { from?: string }).from === "starter");
const quin = recOf(sal, "p_starter_e_fr0");
check("the fractional's record on their seat: the email locked, from the starter set", !!quin && quin.source === types.STARTER_SOURCE && quin.cells.email?.s === "locked" && (quin.cells.email as { from?: string }).from === "starter", quin);
await table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: quin!.id, field: "email" }, BASE);
check("  1 credit opens it", (await credits("tok-sal-st")) === c1 - 1 && (recOf(await view("tok-sal-st"), "p_starter_e_fr0")?.cells.email as { v?: string }).v === "avery@quinlanadvisory.test");

// Kim opens Riley's email and confirms it: a confirmation earns as usual.
const kimId = recOf(await view("tok-kim-st"), "p_riley")!.id;
await table.perform("tok-kim-st", { type: "unlock", entity: "contact", id: kimId, field: "email" }, BASE);
const k0 = await credits("tok-kim-st");
const conf = await table.perform("tok-kim-st", { type: "verify", entity: "contact", id: kimId, field: "email" }, BASE);
check("confirming it earns, as for a fellow fractional's", (await credits("tok-kim-st")) === k0 + 1, { k0, after: await credits("tok-kim-st"), conf: (conf as { message?: string }).message });
check("  nobody is credited as its author", !stateOnDisk().ledger.some((l: { member?: string }) => l.member === "starter"));

// Sal corrects Taylor's: a different address replaces it, and earns as a fact added.
const tay = recOf(await view("tok-sal-st"), "p_taylor")!;
const t0 = await credits("tok-sal-st");
await table.perform("tok-sal-st", { type: "fill", entity: "contact", id: tay.id, field: "email", value: "tbrook@alderrobotics.test" }, BASE);
const tv = stateOnDisk().values["p_taylor.email"];
check("correcting it: the member's address replaces it, and earns", tv.value === "tbrook@alderrobotics.test" && tv.by === "m_sal" && (await credits("tok-sal-st")) === t0 + 1, { tv, t0, after: await credits("tok-sal-st") });

console.log("\nThe display rules, on read");
const avery = recOf(await view("tok-sal-st"), "p_avery")!;
check("Avery Kline's email: locked before", avery.cells.email?.s === "locked");
await table.nameOffByName("Avery Kline", "Bolt Freight");
const a2 = recOf(await view("tok-sal-st"), "p_avery");
check("Remove my name: the email no longer shows, nothing to buy", !a2 || a2.cells.email?.s === "empty", a2?.cells.email);
const ca0 = await credits("tok-sal-st");
if (a2) await refused(() => table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: a2.id, field: "email" }, BASE));
check("  no credit moves", (await credits("tok-sal-st")) === ca0);
await table.nameOffByName("Avery Quinlan", "Clientco A");
check("Remove my name for a fractional: their starter record goes", !recOf(await view("tok-sal-st"), "p_starter_e_fr0"));
check("no member's view carries an email from the starter set they didn't open", !JSON.stringify(await view("tok-kim-st")).includes("avery@boltfreight.test"));

console.log("\nThe admin's status and the logs: counts only");
const status = await store.starterStatus({ enabled: true, keySet: true, running: false });
const statusText = JSON.stringify(status);
eq("the status holds no name, email or domain", leaks(statusText), []);
check("  and no company ids from the run's record", status.last!.companiesDone.length === 0 && status.last!.fractionalsDone.length === 0);
eq("  counts by group: tried, sent, found, credits", [status.ledger.dm.hit, status.ledger.fr.hit, status.last!.by.dm.sent], [3, 1, 0]);
check("  emails on file now from the starter set (a member's correction replaced one)", status.onFile.dm === 2 && status.onFile.fr === 1, status.onFile);
const words = types.runWords(done2!);
check("the status line: companies tried, people sent, emails found, hit rate, credits spent, by group", /Decision makers: \d+ companies tried, \d+ people sent, \d+ emails found, \d+% hit rate, \d+ credits spent/.test(words) && /Fractionals: /.test(words) && leaks(words).length === 0, words);
check("the run's log line is counts only", runLog.length >= 2 && runLog.every((l) => l.startsWith("starter emails: ") && leaks(l).length === 0), runLog);
eq("no log line names anyone, an email or a domain", leaks(logged.join("\n") + runLog.join("\n")), []);

console.log("\nAdmins only");
const route = readFileSync(path.join(ROOT, "app/api/admin/starter/route.ts"), "utf8");
check("the admin route: admins only, never while seeing Merlin as a member, a same-origin check, a rate limit", /isAdmin\(me\)/.test(route) && /rn_as_member/.test(route) && /origin !== publicOrigin\(req\)/.test(route) && /limited\(/.test(route));
check("  counts only in its answers (the status)", !/values\[|\.email\b/.test(route));
const tableRoute = readFileSync(path.join(ROOT, "app/api/table/route.ts"), "utf8");
check("the state export (the only export) is for admins", /searchParams\.get\("export"\)\) \{\s*if \(!isAdmin\(await memberForToken\(token\)\)\) return err\(/.test(tableRoute));
const adminPage = readFileSync(path.join(ROOT, "app/post/Admin.tsx"), "utf8");
check("the admin page has the starter emails card", /<StarterEmails\b/.test(adminPage));

console.log("\nImport a results file");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const IM = await import("../lib/starter/import");
check("a file over 5 MB is refused", !IM.parseResults(" ".repeat(IM.IMPORT_MAX_CHARS + 1)).ok);
check("a file that isn't JSON, or has no lists, is refused", !IM.parseResults("nope").ok && !IM.parseResults("{}").ok && IM.parseResults('{"decisionMakers":[]}').ok);
check("a LinkedIn profile link is kept as /in/<slug>; a Sales Navigator link never", IM.profileLink("linkedin.com/in/rory-vance-test/?x=1") === "https://www.linkedin.com/in/rory-vance-test" && IM.profileLink("https://www.linkedin.com/sales/lead/ACwAAB12,NAME_SEARCH") === null && IM.profileLink("ACwAAB12xyz") === null);
const dmRow = (companyId: string, name: string, email: string, extra: Record<string, unknown> = {}) => ({ companyId, name, title: "VP Sales", linkedin: null, email, provider: "x", verified: true, ...extra });
const frRow = (key: string, name: string, email: string, extra: Record<string, unknown> = {}) => ({ key, name, email, provider: "x", verified: true, ...extra });
const results = {
  decisionMakers: [
    dmRow("c2", "Rory Vance", "rory@boltfreight.test", { linkedin: "https://www.linkedin.com/in/rory-vance-test" }),
    dmRow(T.pubId("c1"), "Nia Cole", "nia@alderrobotics.test", { title: "Head of Sales", linkedin: "https://www.linkedin.com/sales/lead/ACwAAB12,NAME_SEARCH" }),
    dmRow("c1", "Quinn Ash", "quinn.ash@alderrobotics.test", { title: "CFO" }),
    dmRow("c2", "Rory Vance", "rory@boltfreight.test"),
    dmRow("c3", "Cal Newman", "cal@cedarhealth.test"),
    dmRow("c4", "Hans Vogel", "hans@dachswerke.test"),
    dmRow("c5", "Lin Kedd", "lin@elmsocial.test"),
    dmRow("c_nope", "Ghost Writer", "ghost@nowhere.test"),
    dmRow("c2", "Noel Remy", "noel@boltfreight.test"),
    dmRow("c6", "Pia Private", "pia@fernlabs.test"),
    dmRow("c1", "Lena Fogg", "lena@alderrobotics.test"),
    dmRow("c1", "Dana Hadley", "dana.h@alderrobotics.test"),
    dmRow("c6", "Omar Quell", "omar.quell@gmail.com"),
    dmRow("c6", "Ola Ring", "info@fernlabs.test"),
    dmRow("c6", "Ivo Hart", "ivo@otherco.test"),
    dmRow("c6", "Uma Vale", "uma@fernlabs.test", { verified: false }),
    { name: "Just Aname" },
  ],
  fractionals: [
    frRow(holderKey("SNAV-MM"), "Mo Mendez", "mo@mendezops.test"),
    frRow(holderKey("SNAV-FH"), "Finn Hale", "finn@halestrategy.test"),
    frRow(holderKey("SNAV-HV"), "Harper Voss", "harper@vossrevenue.test"),
    frRow(holderKey("SNAV-BO"), "Blake Ortez", "blake@ortezgrowth.test"),
    frRow(holderKey("SNAV-KS"), "Kit Sorel", "kit.s@sorelgroup.test"),
    frRow(holderKey("SNAV-NELL"), "Nell Brookfield", "nell@brookfieldadvisory.test"),
    frRow("p_00000000000000000000", "Nobody Known", "nobody@known.test"),
    frRow(holderKey("SNAV-GL"), "Fred Lund", "fred@lundventures.test"),
    frRow(holderKey("SNAV-NN"), "Nameless Holder", "nn@nameless.test"),
  ],
  ledger: { abcdefghijklmnopqrstuvwx: { s: "miss", g: "dm" }, "bad key": { s: "miss", g: "dm" } },
};
const sentBeforeImport = sent.length;
const imp1 = await IM.importResults(results);
eq("added: 3 decision maker emails (2 new people, 1 on a person on file) and 2 fractional emails", imp1.added, { decisionMakers: 3, fractionals: 2, newPeople: 2 });
eq("  a row repeated in the file is a duplicate", imp1.duplicates, 1);
eq("skipped, by reason", Object.fromEntries(Object.entries(imp1.skipped).sort(([a], [b]) => a.localeCompare(b))), Object.fromEntries(Object.entries({
  "not a usable row": 1,
  California: 2,
  "company not in the United States": 1,
  "no website of its own": 1,
  "company not on file": 1,
  "opted out": 1,
  "keeps out of view": 2,
  "outside the United States": 1,
  "email on file": 2,
  "free mail": 1,
  "role mailbox": 1,
  "another domain": 1,
  "not verified": 1,
  "can't be shown": 2,
  "no seat for that key": 1,
  "name doesn't match the seat": 1,
}).sort(([a], [b]) => a.localeCompare(b))));
eq("  the outside run's ledger is kept (well-formed keys only)", imp1.ledgerAdded, 1);
check("nothing was sent to the provider", sent.length === sentBeforeImport);
eq("the answer is counts only: no name, email or domain", leaks(JSON.stringify(imp1)), []);
const sti = stateOnDisk();
const rory = sti.contacts.find((c: { id: string; by: string }) => c.by === "starter" && sti.values[`${c.id}.name`]?.value === "Rory Vance");
check("a new decision maker: a person at the company, by the starter set, with name, title, LinkedIn and the email", !!rory && rory.companyId === "c2" && sti.values[`${rory.id}.title`].value === "VP Sales" && sti.values[`${rory.id}.linkedin`].value === "https://www.linkedin.com/in/rory-vance-test" && sti.values[`${rory.id}.email`].value === "rory@boltfreight.test" && sti.values[`${rory.id}.email`].by === "starter", rory);
check("  the person's id holds no name", !!rory && !/rory|vance/i.test(rory.id));
const nia = sti.contacts.find((c: { id: string; by: string }) => sti.values[`${c.id}.name`]?.value === "Nia Cole");
check("  a company named by its public id works; a Sales Navigator link is never stored", !!nia && nia.companyId === "c1" && !sti.values[`${nia.id}.linkedin`] && !/linkedin\.com\/sales|ACwAAB12/.test(readFileSync(path.join(dir, "intel.json"), "utf8")));
check("a person on file with no email gets the email, no second person", sti.values["p_quinn.email"]?.value === "quinn.ash@alderrobotics.test" && sti.values["p_quinn.email"].by === "starter" && !sti.contacts.some((c: { id: string }) => sti.values[`${c.id}.name`]?.value === "Quinn Ash"));
check("never overwritten: Dana's email on file stays", !sti.values["p_dana.email"]);
check("a fractional's email on their seat record, by the starter set", sti.values["p_starter_e_fr8.email"]?.value === "mo@mendezops.test" && sti.values["p_starter_e_fr6.email"]?.value === "finn@halestrategy.test" && sti.starterSeats.includes("e_fr8"));
check("  never for a prospect, California, a member out of view, or an email on file", !sti.values["p_starter_e_fr1.email"] && !sti.values["p_starter_e_fr3.email"] && !sti.values["p_starter_e_fr4.email"] && !JSON.stringify(sti).includes("nell@brookfieldadvisory.test"));
const imp2 = await IM.importResults(results);
check("importing the same file twice adds nothing", imp2.added.decisionMakers === 0 && imp2.added.fractionals === 0 && imp2.added.newPeople === 0 && imp2.ledgerAdded === 0, imp2);
eq("  the rows added before count as duplicates", imp2.duplicates, imp1.duplicates + 5);
check("  and no person twice", stateOnDisk().contacts.filter((c: { id: string }) => stateOnDisk().values[`${c.id}.name`]?.value === "Rory Vance").length === 1);
const salI = await view("tok-sal-st");
const roryRec = recOf(salI, rory.id);
check("members see the new person, Added by Merlin, with the email locked from the starter set", !!roryRec && roryRec.source === types.STARTER_PERSON_SOURCE && roryRec.cells.email?.s === "locked" && (roryRec.cells.email as { from?: string }).from === "starter", roryRec);
check("  the person's own facts from the starter set say so too, with no month", !!roryRec && (roryRec.cells.name?.s !== "locked" || ((roryRec.cells.name as { from?: string; mon?: string }).from === "starter" && !(roryRec.cells.name as { mon?: string }).mon)), roryRec?.cells.name);
const ri0 = await credits("tok-sal-st");
if (roryRec?.cells.name?.s === "locked") await table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: roryRec.id, field: "name" }, BASE);
const ri1 = await credits("tok-sal-st");
await table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: roryRec!.id, field: "email" }, BASE);
check("  1 credit opens the email", ri1 - (await credits("tok-sal-st")) === 1 && (recOf(await view("tok-sal-st"), rory.id)?.cells.email as { v?: string }).v === "rory@boltfreight.test", { ri0, ri1 });
await table.nameOffByName("Rory Vance", "Bolt Freight");
check("Remove my name: the person Merlin added is off the record", !recOf(await view("tok-sal-st"), rory.id) && !JSON.stringify(await view("tok-kim-st")).includes("rory@boltfreight.test"));
const imp3 = await IM.importResults({ decisionMakers: [dmRow("c2", "Rory Vance", "rory@boltfreight.test")] });
check("  and a later import never brings them back", imp3.added.decisionMakers === 0 && imp3.skipped["opted out"] === 1 && !recOf(await view("tok-sal-st"), rory.id));
const routeI = readFileSync(path.join(ROOT, "app/api/admin/starter/route.ts"), "utf8");
check("the import is the admin route's: after the admin check, the same origin check and rate limit", routeI.indexOf('get("op") === "import"') > routeI.indexOf("limited(") && routeI.indexOf("limited(") > routeI.indexOf("await admin(req)") && routeI.indexOf("await admin(req)", routeI.indexOf("export const POST")) > routeI.indexOf("origin !== publicOrigin(req)"));
check("the admin card has the import control, counts only", /data-starter-import/.test(read("app/post/AdminStarter.tsx")) && /Import a results file/.test(read("app/post/AdminStarter.tsx")));

console.log("\nThe copy");
const fields = await import("../lib/tableFields");
check("OPEN_LINE: emails come from fellow fractionals and Merlin's starter set", /from fellow fractionals and Merlin's starter set/.test(fields.OPEN_LINE), fields.OPEN_LINE);
check("the plans: 1 credit each, from fellow fractionals and Merlin's starter set", /from fellow fractionals and Merlin's starter set/.test(read("lib/billing/compare.ts")) && !/from fellow fractionals"/.test(read("lib/billing/compare.ts")));
check("the connector's instructions and tools say so", /Merlin's starter set/.test(read("lib/mcp/server.ts")) && /Merlin's starter set/.test(read("lib/mcp/tools.ts")));
check("the credit rules and the FAQ say so", /Merlin's starter set/.test(read("app/post/Credits.tsx")) && /Merlin's starter set/.test(read("app/landing/faq.ts")));
check("the record says where it came from: Added by Merlin", types.STARTER_SAY === "Added by Merlin" && /starter: "Added by Merlin"/.test(read("lib/provenance.ts")));
const MEMBER_FILES = ["lib/tableFields.ts", "lib/billing/compare.ts", "lib/mcp/server.ts", "lib/mcp/tools.ts", "app/post/Credits.tsx", "app/post/credits/CreditsUsage.tsx", "app/post/journey.ts", "app/landing/faq.ts", "lib/provenance.ts", "app/post/company/sections/Facts.tsx", "app/post/company/sections/People.tsx", "lib/workflows/graph.ts", "lib/workflows/types.ts"];
const vendorIn = MEMBER_FILES.filter((f) => /firecrawl|findymail|apollo/i.test(read(f)));
eq("no vendor name in member-facing files", vendorIn, []);
const starterWords = [fields.OPEN_LINE, types.STARTER_SAY, types.STARTER_SOURCE, types.EMAIL_SOURCES].join(" ");
check("no em dash, no 'we'", !/—/.test(starterWords) && !/\bwe\b/i.test(starterWords));
check("no em dash in the starter files", !["lib/starter/types.ts", "lib/starter/store.ts", "lib/starter/run.ts", "lib/starter/provider.ts", "app/post/AdminStarter.tsx", "app/api/admin/starter/route.ts"].some((f) => read(f).includes("—")));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
