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
 *    then fractionals with no firm website, by their public profile link (current seats first), never
 *    kept at a client's domain (a company on file where they hold or held a seat);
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

/* Fractionals with no firm website on file: found by their public profile link (group fp). */
interface Fp { id: string; name: string; slug?: string; cos: [string, string, string, string][]; extra?: Record<string, string>; second?: string; noLink?: boolean }
const LI = (slug: string) => `https://www.linkedin.com/in/${slug}`;
const fpHolders: Fp[] = [
  { id: "SNAV-RP", name: "Rowan Pell", slug: "rowan-pell-fx", cos: [["cp0", "Pine Client", "clientp0.test", "Austin, TX"]] },
  { id: "SNAV-SM", name: "Sage Moreno", slug: "sage-moreno-fx", cos: [["cp1", "Oak Client", "clientp1.test", "Denver, CO"], ["cp2", "Ash Client", "clientp2.test", "Boise, ID"]] },
  { id: "SNAV-TB", name: "Theo Brandt", slug: "theo-brandt-fx", cos: [["cp3", "Yew Client", "www.clientp3.test", "Tulsa, OK"]] },
  { id: "SNAV-TA", name: "Tess Avila", slug: "tess-avila-fx", cos: [["cp4", "Fir Client", "clientp4.test", "Omaha, NE"]] },
  { id: "SNAV-UB", name: "Uri Blum", slug: "uri-blum-fx", cos: [["cp5", "Elm Client", "clientp5.test", "Reno, NV"]] },
  { id: "SNAV-VC", name: "Vera Cho", slug: "vera-cho-fx", cos: [["cp6", "Bay Client", "clientp6.test", "Mesa, AZ"]] },
  { id: "SNAV-AN", name: "Abe Nolan", slug: "abe-nolan-fx", cos: [["cp7", "Gum Client", "clientp7.test", "Tampa, FL", "Ended"]] },
  { id: "SNAV-WH", name: "Wes Hart", slug: "wes-hart-fx", cos: [["cp8", "Sky Client", "clientp8.test", "San Jose, CA"]] },
  { id: "SNAV-IC", name: "Ian Cove", slug: "ian-cove-fx", cos: [["cp9", "Sea Client", "clientp9.test", "Miami, FL"]], extra: { location: "Oakland, California" } },
  { id: "SNAV-XI", name: "Xan Ives", cos: [["cp10", "Dew Client", "clientp10.test", "Provo, UT"]], noLink: true },
  { id: "SNAV-YR", name: "Yael Ross", slug: "yael-ross-fx", second: "yael-ross-other", cos: [["cp11", "Ivy Client", "clientp11.test", "Waco, TX"], ["cp12", "Cob Client", "clientp12.test", "Erie, PA"]] },
  { id: "SNAV-ZO", name: "Zed Ory", slug: "zed-ory-fx", cos: [["cp13", "Rye Client", "clientp13.test", "Ames, IA"]], extra: { email: "zed@oryworks.test" } },
  { id: "SNAV-LB", name: "Lia Brook", slug: "lia-brook-fx", cos: [["cp14", "Kip Client", "clientp14.test", "Toronto, Canada"]] },
  { id: "SNAV-MO", name: "Moe Optout", slug: "moe-optout-fx", cos: [["cp15", "Hop Client", "clientp15.test", "Fargo, ND"]] },
];

/* Fractionals with neither a firm website nor a profile link on file: found search first (group fs). */
interface Fs { id: string; name: string; cos: [string, string, string, string, string?][]; extra?: Record<string, string> }
const fsHolders: Fs[] = [
  { id: "SNAV-AM", name: "Ava Marsh", cos: [["fs0", "Reed Client", "fsco0.test", "Austin, TX", "Ended"]] },
  { id: "SNAV-BOR", name: "Ben Ortiz", cos: [["fs1", "Moss Client", "fsco1.test", "Denver, CO"]] },
  { id: "SNAV-CD", name: "Cal Dunn", cos: [["fs2", "Pond Client", "fsco2.test", "Tulsa, OK"]] },
  { id: "SNAV-DF", name: "Dee Fox", cos: [["fs3", "Vale Client", "fsco3.test", "Omaha, NE", "Ended"]] },
  { id: "SNAV-EG", name: "Eli Grant", cos: [["fs4", "Lark Client", "fsco4.test", "Reno, NV", "Ended"]] },
  { id: "SNAV-FHA", name: "Fia Hale", cos: [["fs5", "Wren Client", "fsco5.test", "Mesa, AZ"]] },
  { id: "SNAV-GI", name: "Gil Ives", cos: [["fs6", "Hill Client", "fsco6.test", "Tampa, FL"]] },
  { id: "SNAV-HJ", name: "Hana Joy", cos: [["fs7", "Glen Client", "fsco7.test", "Waco, TX", "Ended"]] },
  { id: "SNAV-IK", name: "Ira Kemp", cos: [["fs8", "Cove Client", "fsco8.test", "Fresno, CA"]] },
  { id: "SNAV-JL", name: "Jai Lowe", cos: [["fs9", "Dale Client", "fsco9.test", "Erie, PA"]] },
  { id: "SNAV-KM", name: "Kya Moss", cos: [["fs10", "Ford Client", "fsco10.test", "Ames, IA"]], extra: { email: "kya@mossco.test" } },
  { id: "SNAV-LN", name: "Lou Nye", cos: [["fs11", "Mill Client", "fsco11.test", "Provo, UT"]] },
  { id: "SNAV-MOR", name: "Max Orr", cos: [["fs12", "Knob Client", "fsco12.test", "Fargo, ND"], ["fs13", "Bayou Client", "fsco13.test", "Erie, PA", "Ended"]] },
  { id: "SNAV-NP1", name: "Ned Pike", cos: [["fs14", "Pier Client", "fsco14.test", "Akron, OH"]] },
  { id: "SNAV-NP2", name: "Ned Pike", cos: [["fs14", "Pier Client", "fsco14.test", "Akron, OH"]] },
  { id: "SNAV-OQ", name: "Oda Quay", cos: [["fs15", "Rook Client", "fsco15.test", "Boise, ID"]] },
  { id: "SNAV-PQ", name: "Pat Quill", cos: [["fs16", "Sage Client", "fsco16.test", "Macon, GA"]] },
  { id: "SNAV-RT", name: "Rex Tull", cos: [["fs17", "Dune Client", "fsco17.test", "Ogden, UT"]] },
  { id: "SNAV-SU", name: "Sol Ueda", cos: [["fs18", "Fern2 Client", "fsco18.test", "Lima, OH"]] },
  { id: "SNAV-TV", name: "Tia Vance", cos: [["fs19", "Opal Client", "fsco19.test", "Yuma, AZ"]] },
  { id: "SNAV-UW", name: "Uma Wren", cos: [["fs20", "Jade Client", "fsco20.test", "Enid, OK"]] },
  { id: "SNAV-MTT", name: "Meet The Team", cos: [["fs21", "Onyx Client", "fsco21.test", "Utica, NY"]] },
];
const fsCompanies = [...new Map(fsHolders.flatMap((h) => h.cos).map(([id, name, site, hq]) => [id, co(id, name, site, hq)])).values()];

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
    ...fpHolders.flatMap((h) => h.cos.map(([id, name, site, hq]) => co(id, name, site, hq))),
    ...fsCompanies,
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
    // Each profile-link holder's seats: the first current (unless it says Ended), a second one ended.
    ...fpHolders.flatMap((h, i) =>
      h.cos.map(([coId, , , , status], j) =>
        seat(`e_fp${i}_${j}`, coId, "Sales", {
          holderKey: holderKey(h.id),
          holderFrom: "public profile",
          fields: { source: "Seat scan", role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: status ?? (j === 0 ? "Active" : "Ended"), start: "2024-01", operator: h.name },
        }),
      ),
    ),
    ...fsHolders.flatMap((h, i) =>
      h.cos.map(([coId, , , , status], j) =>
        seat(`e_fs${i}_${j}`, coId, "Marketing", {
          holderKey: holderKey(h.id),
          holderFrom: "public profile",
          fields: { source: "Seat scan", role: "Fractional CMO", function: "Marketing", type: "Fractional", status: status ?? "Active", start: "2024-06", operator: h.name },
        }),
      ),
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
    // The profile-link holders on file at their client, by the same name, with their public profile link.
    ...fpHolders.map((h, i) => person(`p_fph${i}`, h.cos[0][0], h.name, "Advisor", { ...(h.noLink ? {} : { linkedin: LI(h.slug!) }), ...(h.extra ?? {}) })),
    ...fpHolders.filter((h) => h.second).map((h) => person(`p_fph2_${h.id}`, h.cos[1][0], h.name, "Advisor", { linkedin: LI(h.second!) })),
    ...fsHolders.filter((h) => h.extra).map((h, i) => person(`p_fsh${i}`, h.cos[0][0], h.name, "Advisor", h.extra)),
    // Avery Quinlan has a firm site: a profile link on file changes nothing, they stay on the firm-site path.
    person("p_avery_li", "cf0", "Avery Quinlan", "Advisor", { linkedin: LI("avery-quinlan-fx") }),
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

interface Sent { url: string; method: string; headers: Record<string, string>; body: { alexandria: { provider: string; capability: string; options: { name?: string; domain?: string; linkedin_url?: string } } }; query?: string; limit?: number }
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
/* The profile lookup's answers, by profile link (Anymail Finder's people/email-linkedin shape). */
const byLink = (email: string | null, status: string, valid: string | null, credits: number | null = 2, extra: Record<string, string> = {}) => ({
  success: true,
  data: { alexandria: [{ provider: "anymailfinder", capability: "people/email-linkedin", data: { input: {}, email, email_status: status, valid_email: valid, mx_domain: null, ...extra }, ...(credits === null ? {} : { creditsUsed: credits }) }] },
});
const LINK_MISS = byLink(null, "not_found", null, 0);
const LINK_ANSWERS: Record<string, unknown> = {
  [LI("rowan-pell-fx")]: byLink("rowan@pellpartners.test", "valid", "rowan@pellpartners.test"),
  [LI("sage-moreno-fx")]: byLink("sage@clientp2.test", "valid", "sage@clientp2.test"),
  [LI("theo-brandt-fx")]: byLink("theo@mail.clientp3.test", "valid", "theo@mail.clientp3.test"),
  [LI("tess-avila-fx")]: byLink("tess.avila@gmail.com", "valid", "tess.avila@gmail.com"),
  [LI("uri-blum-fx")]: byLink("info@blumworks.test", "valid", "info@blumworks.test"),
  [LI("vera-cho-fx")]: byLink("vera@chowise.test", "unknown", null),
  [LI("abe-nolan-fx")]: byLink("abe@nolanco.test", "valid", "abe@nolanco.test", null),
};
/* The web search's answers, by query (Firecrawl's v2 search shape). */
interface Hit { url: string; title: string; description?: string }
const web = (results: Hit[], credits = 2) => ({ success: true, data: { web: results.map((r) => ({ description: "", ...r })) }, creditsUsed: credits });
const SEARCH_ANSWERS: Record<string, unknown> = {};
const searches: string[] = [];
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (String(url).endsWith("/v2/search")) {
    searches.push(body.query);
    sent.push({ url: String(url), method: String(init?.method), headers: init?.headers as Record<string, string>, body: { alexandria: { provider: "search", capability: "search", options: {} } }, query: body.query, limit: body.limit } as Sent);
    return new Response(JSON.stringify(SEARCH_ANSWERS[body.query] ?? web([])), { status: 200, headers: { "content-type": "application/json" } });
  }
  sent.push({ url: String(url), method: String(init?.method), headers: init?.headers as Record<string, string>, body });
  const o = body?.alexandria?.options ?? {};
  const answer = o.linkedin_url ? (LINK_ANSWERS[o.linkedin_url] ?? LINK_MISS) : (ANSWERS[o.name] ?? MISS);
  return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const nameOfLink = (l: string) => fpHolders.find((h) => (h.slug && LI(h.slug) === l) || (h.second && LI(h.second) === l))?.name ?? l;
const sentNames = () => sent.map((s) => s.body.alexandria.options.name ?? nameOfLink(s.body.alexandria.options.linkedin_url ?? ""));

/* ---------- the parts by themselves ---------- */

const types = await import("../lib/starter/types");
const provider = await import("../lib/starter/provider");
console.log("\nAn answer that never ends");
{
  // A source that keeps sending: 64 KB at a time, up to 40 MB, and how much of it was taken.
  const piece = new Uint8Array(65_536).fill(32);
  const endless = (status = 200) => {
    const at = { sent: 0, stopped: false };
    const f = (async () => new Response(new ReadableStream({ pull: (c) => void ((at.sent += piece.length) > 40_000_000 ? c.close() : c.enqueue(piece)), cancel: () => void (at.stopped = true) }), { status })) as unknown as typeof fetch;
    return { at, f };
  };
  const o = { apiKey: "made-up", requestId: "r" };
  const [one, two, three] = [endless(), endless(), endless(402)];
  eq("a lookup's is an error that costs nothing", await provider.findWorkEmail("Riley Stone", "alderrobotics.test", { ...o, fetch: one.f }), { s: "error", code: "provider", credits: 0 });
  eq("  a web search's too", await provider.webSearch("made up", { ...o, fetch: two.f }), { s: "error", code: "provider", credits: 0 });
  eq("  and a refusal is still read by its status", await provider.findWorkEmail("Riley Stone", "alderrobotics.test", { ...o, fetch: three.f }), { s: "error", code: "key", credits: 0, spent: true });
  check("  each is let go of after about 1 MB, not read to its end", [one, two, three].every((x) => x.at.stopped && x.at.sent < 1_500_000), [one.at, two.at, three.at]);
  const big = JSON.stringify({ data: { alexandria: [{ data: { contact: { email: "riley@alderrobotics.test", note: "é".repeat(400_000) } } }] } });
  eq("  a long one under the limit is read whole", (await provider.findWorkEmail("Riley Stone", "alderrobotics.test", { ...o, fetch: (async () => new Response(big)) as unknown as typeof fetch })).s, "hit");
}

console.log("\nWhich address is kept");
eq("verified, on the company's own domain: kept", types.acceptEmail("Riley@AlderRobotics.test", "alderrobotics.test", true), { ok: true, email: "riley@alderrobotics.test" });
eq("  a subdomain of it: kept", types.acceptEmail("t@mail.alderrobotics.test", "alderrobotics.test", true).ok, true);
eq("not verified: never", types.acceptEmail("riley@alderrobotics.test", "alderrobotics.test", false), { ok: false, why: "not verified" });
eq("free mail: never", types.acceptEmail("riley@gmail.com", "alderrobotics.test", true), { ok: false, why: "free mail" });
eq("another domain: never", types.acceptEmail("riley@acme.test", "alderrobotics.test", true), { ok: false, why: "another domain" });
eq("  a domain that only ends the same: never", types.acceptEmail("riley@notalderrobotics.test", "alderrobotics.test", true), { ok: false, why: "another domain" });
eq("a role mailbox (info@, sales@, hello@): never", ["info", "sales", "hello", "careers"].map((l) => types.acceptEmail(`${l}@alderrobotics.test`, "alderrobotics.test", true).ok), [false, false, false, false]);
eq("not an address: never", types.acceptEmail("riley at acme", "alderrobotics.test", true), { ok: false, why: "not an address" });

console.log("\nWhich address is kept, by profile link");
const CLIENTS = ["clientp1.test", "clientp2.test"];
eq("verified, a business domain that is no client's: kept", types.acceptProfileEmail("Sage@SageAdvisory.test", CLIENTS, true), { ok: true, email: "sage@sageadvisory.test" });
eq("at a company on file where they held a seat (a client's address): never", types.acceptProfileEmail("sage@clientp2.test", CLIENTS, true), { ok: false, why: "a client's domain" });
eq("  a subdomain of a client's domain: never", types.acceptProfileEmail("sage@mail.clientp1.test", CLIENTS, true), { ok: false, why: "a client's domain" });
eq("  the client's root when the client's site is a subdomain: never", types.acceptProfileEmail("sage@clientp1.test", ["shop.clientp1.test"], true), { ok: false, why: "a client's domain" });
eq("  a domain that only ends the same: kept", types.acceptProfileEmail("sage@notclientp1.test", CLIENTS, true).ok, true);
eq("a verified personal address (free mail): kept, all found fractional emails go on the platform", types.acceptProfileEmail("Sage.M@gmail.com", CLIENTS, true), { ok: true, email: "sage.m@gmail.com" });
eq("  a role mailbox at free mail: never", types.acceptProfileEmail("info@gmail.com", CLIENTS, true), { ok: false, why: "role mailbox" });
eq("at their firm's domain, a fractional's verified personal address is kept too", types.acceptEmail("finn@gmail.com", "halestrategy.test", true, { freeMail: true }), { ok: true, email: "finn@gmail.com" });
eq("  still never another business domain, a role mailbox or unverified", [types.acceptEmail("finn@elsewhere.test", "halestrategy.test", true, { freeMail: true }).ok, types.acceptEmail("info@gmail.com", "halestrategy.test", true, { freeMail: true }).ok, types.acceptEmail("finn@gmail.com", "halestrategy.test", false, { freeMail: true }).ok], [false, false, false]);
eq("  and a decision maker's free mail: never", types.acceptEmail("riley@gmail.com", "alderrobotics.test", true), { ok: false, why: "free mail" });
eq("a role mailbox: never", ["info", "sales", "hello"].map((l) => types.acceptProfileEmail(`${l}@sageadvisory.test`, CLIENTS, true).ok), [false, false, false]);
eq("not verified: never", types.acceptProfileEmail("sage@sageadvisory.test", CLIENTS, false), { ok: false, why: "not verified" });
eq("not an address: never", types.acceptProfileEmail("sage at advisory", CLIENTS, true), { ok: false, why: "not an address" });
eq("the listed prices: 9 by name and domain, 2 by profile link, 2 a search", [types.priceOf("dm"), types.priceOf("fr"), types.priceOf("fp"), types.priceOf("fs"), types.SEARCH_PRICE], [9, 9, 2, 2, 2]);
check("the profile path's group words never say LinkedIn", !/linkedin/i.test(types.GROUP_WORDS.fp));

console.log("\nSearch first: reading the results");
{
  const R = (url: string, title: string, description = "") => ({ url, title, description });
  eq("the search: the full name in quotes and fractional, no function words", types.searchQuery("Ava Marsh"), '"Ava Marsh" fractional');
  eq("one profile whose title starts with the full name: picked, as /in/<slug>", types.pickProfile([R("https://linkedin.com/in/ava-marsh-fs/", "Ava Marsh - Founder, Marsh Lane Advisory | LinkedIn"), R("https://marshlane.test", "Ava Marsh")], "Ava Marsh")?.link, LI("ava-marsh-fs"));
  eq("  any case, any accents", types.pickProfile([R(LI("zoe-alba"), "ZOE ALBA | Fractional CFO")], "Zoë Alba")?.link, LI("zoe-alba"));
  eq("  a title that only starts with the same letters is someone else", types.pickProfile([R(LI("ava-marshall"), "Ava Marshall - Sales | LinkedIn")], "Ava Marsh"), null);
  eq("  two different profiles by that name: none picked, nobody is guessed", types.pickProfile([R(LI("cal-dunn-a"), "Cal Dunn - Fractional CFO"), R(LI("cal-dunn-b"), "CAL DUNN | Consultant")], "Cal Dunn"), null);
  eq("  the same profile twice is one", types.pickProfile([R(LI("cal-dunn-a"), "Cal Dunn - CFO"), R(`${LI("Cal-Dunn-A")}?trk=x`, "Cal Dunn | CFO")], "Cal Dunn")?.link, LI("cal-dunn-a"));
  eq("  a company page or a Sales Navigator link is no profile", types.pickProfile([R("https://www.linkedin.com/company/dunn", "Cal Dunn"), R("https://www.linkedin.com/sales/lead/ACw1", "Cal Dunn")], "Cal Dunn"), null);
  const firm = (t: string, d = "", clients: string[] = []) => types.firmFromProfile(t, d, "Jo Fake", clients);
  eq(
    "the firm on a profile: Founder, X / Founder of X / Owner, X / Principal at X / CEO, X / Fractional CMO at X / Fractional CRO | X / @ X",
    [
      firm("Jo Fake - Founder, Velo Works | LinkedIn"), firm("Jo Fake - Founder of Velo Works"), firm("Jo Fake - Owner, Ives & Co | LinkedIn"), firm("Jo Fake - Principal at Lake Partners"),
      firm("Jo Fake - CEO, Ridge Labs"), firm("Jo Fake – Fractional CMO at Acme Fake | LinkedIn"), firm("Jo Fake - Fractional CRO | Peak Ops Partners | LinkedIn"), firm("Jo Fake - Growth @ Kite Co"),
      firm("Jo Fake - Founder & CEO, Ridge Labs"), firm("Jo Fake - Advisor", "Owner of Lake Partners. Experience: Lake Partners"),
    ],
    ["Velo Works", "Velo Works", "Ives & Co", "Lake Partners", "Ridge Labs", "Acme Fake", "Peak Ops Partners", "Kite Co", "Ridge Labs", "Lake Partners"],
  );
  eq("  never Various, Self-employed, Freelance, Independent", [firm("Jo Fake - Principal at Various"), firm("Jo Fake - Founder, Self-employed"), firm("Jo Fake - Owner, Freelance"), firm("Jo Fake - Founder, Independent")], [null, null, null, null]);
  eq("  never a client company's name on file (any case)", firm("Jo Fake – Fractional CMO at Lark Client | LinkedIn", "", ["lark client"]), null);
  eq("  a vice president's company is no firm of theirs", firm("Jo Fake - Vice President of Sales at Big Co"), null);
  const fr = (results: ReturnType<typeof R>[], name: string, clientNames: string[] = [], clients: string[] = []) => types.firmFromResults(results, name, types.pickProfile(results, name), clientNames, clients);
  eq("the firm from any result: \"<Name>, founder of <Firm>\", and its own site among the results", fr([R("https://podcast.test/ep-12", "Episode 12", "Fia Hale, founder of Hale North, on fractional finance."), R("https://halenorth.test/", "Hale North")], "Fia Hale"), { firm: "Hale North", domain: "halenorth.test" });
  eq("  \"<Title> at <Firm>\" next to their name", fr([R("https://speakers.test/hana", "Speakers", "Hana Joy - Fractional COO at Joy Works. Speaker on operations.")], "Hana Joy"), { firm: "Joy Works", domain: null });
  eq("  \"<Title>, <Firm>\" next to their name", fr([R("https://speakers.test/hana", "Speakers", "Hana Joy, Managing Partner, Joy Works")], "Hana Joy"), { firm: "Joy Works", domain: null });
  eq("  the profile's headline firm first", fr([R(LI("hana-joy"), "Hana Joy - Founder, North Joy | LinkedIn"), R("https://speakers.test/hana", "Speakers", "Hana Joy - Fractional COO at Joy Works")], "Hana Joy").firm, "North Joy");
  eq("  \"Founded by <Name>\" on a site named in its title: that site, no second search; a news page is not", fr([R("https://news.test/a", "Business Daily", "A firm founded by Eli Grant"), R("https://www.grantgrowth.test/about", "About | Grant Growth", "Grant Growth was founded by Eli Grant in 2019.")], "Eli Grant"), { firm: null, domain: "grantgrowth.test" });
  eq("  never a client's name, a client's site, a social site", fr([R("https://www.linkedin.com/company/lark", "Lark Client", "Eli Grant - Fractional CMO at Lark Client"), R("https://fsco4.test", "Lark Client", "founded by Eli Grant")], "Eli Grant", ["Lark Client"], ["fsco4.test"]), { firm: null, domain: null });
  eq("  a firm named on a profile among two profiles is never read (nobody is guessed)", fr([R(LI("cal-dunn-a"), "Cal Dunn - Founder, Dunn Ledger"), R(LI("cal-dunn-b"), "Cal Dunn | CFO")], "Cal Dunn"), { firm: null, domain: null });
  eq("a firm's domain written in a snippet; a site named for the person", [fr([R(LI("uma-wren"), "Uma Wren - Founder, Brightpath Marketing | LinkedIn", "Brightpath Marketing (brightpathmarketing.test) helps.")], "Uma Wren").domain, fr([R("https://www.tiavance.test/", "Tia Vance | CMO")], "Tia Vance").domain], ["brightpathmarketing.test", "tiavance.test"]);
  eq("the firm's website guessed as <name>.com, never a client's", [types.guessFirmDomain("Ives & Co", []), types.guessFirmDomain("MKT Velocity", []), types.guessFirmDomain("Lark Client", ["larkclient.com"]), types.guessFirmDomain("X", [])], ["ivesco.com", "mktvelocity.com", null, null]);
  eq("a profile naming a client as where they're fractional: the lookup is skipped", [types.clientTitled("Eli Grant - Fractional CMO at Lark Client | LinkedIn", "", "Eli Grant", ["Lark Client"]), types.clientTitled("Eli Grant - Founder, Grant Growth", "", "Eli Grant", ["Lark Client"])], [true, false]);
  eq(
    "the namesake guard: a word of their function, or a firm named; else someone else",
    [types.namesakeOk({ title: "Pat Quill - Head Coach at State University", description: "" }, "Marketing", null), types.namesakeOk({ title: "Pat Quill - Fractional CMO", description: "" }, "Marketing", null), types.namesakeOk({ title: "Pat Quill - Advisor", description: "" }, "Marketing", "Quill Co"), types.namesakeOk({ title: "Pat Quill - Senator", description: "" }, "Finance", null), types.namesakeOk({ title: "Pat Quill - CFO", description: "" }, "Finance", null)],
    [false, true, true, false, true],
  );
  eq("places in snippets: Location:, City, Region, Country, California places; only results that name them", types.snippetPlaces([R(LI("rex"), "Rex Tull - Founder", "Location: Denver, Colorado · 500+"), R("https://x.test", "Other person", "Location: Paris")], "Rex Tull"), ["Denver, Colorado"]);
  eq("  London, England, United Kingdom and the Bay Area read as places", types.snippetPlaces([R(LI("sol"), "Sol Ueda", "London, England, United Kingdom · CMO"), R(LI("rex"), "Sol Ueda - Founder", "San Francisco Bay Area")], "Sol Ueda"), ["London, England, United Kingdom", "San Francisco, California"]);
  eq(
    "the firm's website from a search for its name: only a domain named for the firm",
    [types.firmDomainFrom("https://www.peakops.test/", "Peak Ops Partners", []), types.firmDomainFrom("https://velo-works.test/x", "Velo Works", []), types.firmDomainFrom("https://lake.test", "Lake Partners", []), types.firmDomainFrom("https://other.test", "Velo Works", [])],
    ["peakops.test", "velo-works.test", null, null],
  );
  eq("  never a client's domain, a social site, a directory, a link-in-bio page", [types.firmDomainFrom("https://velo.test", "Velo", ["velo.test"]), types.firmDomainFrom("https://www.linkedin.com/company/ives-co", "Linkedin", []), types.firmDomainFrom("https://www.crunchbase.com/organization/velo", "Crunchbase", []), types.firmDomainFrom("https://linktr.ee/velo", "Linktr", [])], [null, null, null, null]);
  const ph = (email: string, o: { company?: string; jobTitle?: string; firm?: string | null }, clients = ["fsco1.test"]) => types.acceptProfileHit(email, true, clients, o);
  eq("a profile lookup's address at a client company: never, whatever the title says", ph("ben@fsco1.test", { company: "Moss Client", jobTitle: "Fractional CRO" }), { ok: false, why: "a client's domain" });
  eq("  at their firm: the provider's company is the firm the search found", ph("ava@marshlane.test", { company: "Marsh Lane Advisory", jobTitle: "Head of Growth", firm: "Marsh Lane Advisory" }), { ok: true, email: "ava@marshlane.test" });
  eq("  a founder, co-founder, owner, principal, CEO or managing partner title: kept", ["Founder", "Co-Founder", "Owner", "Principal", "CEO", "Managing Partner"].map((t) => ph("x@somefirm.test", { company: "Some Firm", jobTitle: t }).ok), [true, true, true, true, true, true]);
  eq("  \"Fractional\" alone, or a plain partner: not their own firm", ["Fractional CMO", "Partner", "VP Sales"].map((t) => ph("x@somefirm.test", { company: "Some Firm", jobTitle: t }).ok), [false, false, false]);
  eq("  an employer's address with an employee's title: not their own firm", ph("dee@bigemployer.test", { company: "Big Employer", jobTitle: "VP Marketing", firm: null }), { ok: false, why: "not their own firm" });
  eq("  a verified personal address is theirs; a role mailbox or unverified, never", [ph("dee.fox@gmail.com", {}).ok, ph("info@somefirm.test", { jobTitle: "Founder" }).ok, types.acceptProfileHit("x@somefirm.test", false, [], { jobTitle: "Founder" }).ok], [true, false, false]);
}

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
eq("by profile link: a valid hit, 2 credits", await provider.findEmailByProfile(LI("ann-lee"), o(reply(200, byLink("ann@leeco.test", "valid", "ann@leeco.test")))), { s: "hit", email: "ann@leeco.test", verified: true, credits: 2 });
const lp = last as unknown as { url: string; init: RequestInit };
eq("  the body: the email-linkedin capability, the profile link only", JSON.parse(String(lp.init.body)), { alexandria: { provider: "anymailfinder", capability: "people/email-linkedin", options: { linkedin_url: LI("ann-lee") } } });
check("  the same endpoint, key and idempotency key", lp.url === "https://api.firecrawl.dev/v2/scrape" && (lp.init.headers as Record<string, string>)["x-request-id"] === "starter-abc");
eq("  no credits said: the listed price, 2", await provider.findEmailByProfile(LI("ann-lee"), o(reply(200, byLink("ann@leeco.test", "valid", "ann@leeco.test", null)))), { s: "hit", email: "ann@leeco.test", verified: true, credits: 2 });
eq("  not_found is a miss, free", await provider.findEmailByProfile(LI("ann-lee"), o(reply(200, LINK_MISS))), { s: "miss", credits: 0 });
eq("  blacklisted is a miss, free", await provider.findEmailByProfile(LI("ann-lee"), o(reply(200, byLink("ann@leeco.test", "blacklisted", null, 0)))), { s: "miss", credits: 0 });
eq("  an address that isn't valid reads as not verified", await provider.findEmailByProfile(LI("ann-lee"), o(reply(200, byLink("ann@leeco.test", "unknown", null)))), { s: "hit", email: "ann@leeco.test", verified: false, credits: 2 });
eq("  a refused key: stop (key)", await provider.findEmailByProfile(LI("ann-lee"), o(reply(401, {}))), { s: "error", code: "key", credits: 0 });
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
check("the scheduler only checks with RN_STARTER=1", /process\.env\.RN_STARTER === "1"\) await part\("starter emails", async \(\) => \(await import\("\.\/starter\/run"\)\)\.maybeStarter\(\)\)/.test(readFileSync(path.join(ROOT, "lib/jobs.ts"), "utf8")));
eq("the pilot's sizes: 100 companies, 125 fractionals (75 by firm site, 25 by profile link, 25 by search), 3,000 credits", store.parseStart({ mode: "pilot" }), { mode: "pilot", maxCredits: 3000, companies: 100, fractionals: 75, profiles: 25, searches: 25 });
eq("fractionals only: no decision makers, every fractional path, until 1,000 found by default", store.parseStart({ mode: "fractionals", maxCredits: 5000 }), { mode: "fractionals", maxCredits: 5000, companies: 0, fractionals: 20000, profiles: 20000, searches: 20000, target: 1000 });
eq("  a full run takes a number by search too", (store.parseStart({ mode: "full", maxCredits: 500, searches: 9 }) as { searches: number }).searches, 9);
eq("  a target of the admin's choosing", (store.parseStart({ mode: "fractionals", maxCredits: 5000, target: "250" }) as { target: number }).target, 250);
check("  needs a cap", "error" in store.parseStart({ mode: "fractionals" }));
eq("  the run's record carries the target", store.newRun({ mode: "fractionals", maxCredits: 10, companies: 0, fractionals: 1, profiles: 1, target: 7 }, new Date().toISOString()).target, 7);
{
  const sNow = await table.loadState();
  const ago = (months: number) => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - months); return d.toISOString().slice(0, 7); };
  const rank = (f: Record<string, string>) => store.seatRank({ id: "e_rank_test", seedFields: f } as never, sNow);
  eq("seats rank: current, then ended in the last 12 months, then older or undated", [rank({ status: "Active" }), rank({ status: "Ended", end: ago(2) }), rank({ status: "Ended", end: ago(30) }), rank({ status: "Ended" })], [2, 1, 0, 0]);
}
eq("  a full run takes a number by profile link too", (store.parseStart({ mode: "full", maxCredits: 500, profiles: 7 }) as { profiles: number }).profiles, 7);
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
await table.nameOffByName("Moe Optout", "Hop Client");
const fp = await store.fpTargets();
const fpNames = fp.map((t) => t.name);
eq("by profile link: holders with no firm website and one profile link on file", [...fpNames].sort(), ["Abe Nolan", "Rowan Pell", "Sage Moreno", "Tess Avila", "Theo Brandt", "Uri Blum", "Vera Cho"]);
check("  current seats first (a holder whose seats all ended comes last)", fpNames[fpNames.length - 1] === "Abe Nolan", fpNames);
check("  the link goes, never a domain to ask at", fp.every((t) => t.g === "fp" && t.domain === "" && /^https:\/\/www\.linkedin\.com\/in\//.test(t.link ?? "")));
eq("  the client domains go with them: every company where they hold or held a seat", fp.find((t) => t.name === "Sage Moreno")?.clients?.sort(), ["clientp1.test", "clientp2.test"]);
check("  their current seat is the one the email goes on", fp.find((t) => t.name === "Sage Moreno")?.seatId === "e_fp1_0");
check("  never: a holder with a firm site (the firm-site path has them)", !fpNames.includes("Avery Quinlan") && !fp.some((t) => fr.some((f) => f.name === t.name)));
check("  never: a seat at a California company, a person in California, a company abroad", !fpNames.includes("Wes Hart") && !fpNames.includes("Ian Cove") && !fpNames.includes("Lia Brook"));
check("  never: someone who opted out (Remove my name)", !fpNames.includes("Moe Optout"));
check("  never: no profile link, or two different links (nobody is guessed)", !fpNames.includes("Xan Ives") && !fpNames.includes("Yael Ross"));
check("  never: an email on file", !fpNames.includes("Zed Ory"));
check("  never: a member out of view, a seat with no public name, a free mail firm site with no link", !fpNames.includes("Blake Ortez") && !fpNames.includes("Nameless Holder") && !fpNames.includes("Una Dowling"));
check("the ledger key holds no name and no link (a one-way key, not the name and domain key)", fp.every((t) => /^[A-Za-z0-9_-]{24}$/.test(t.key) && !t.key.toLowerCase().includes(t.name.split(" ")[1].toLowerCase()) && t.key === store.profileKey(t.name, t.link!) && t.key !== store.personKey(t.name, "")));
eq("  the same person and link: the same key, any case of the link", store.profileKey("Rowan Pell", LI("Rowan-Pell-FX")), store.profileKey("rowan pell", LI("rowan-pell-fx")));
check("nothing was sent while choosing", sent.length === 0);
const NEVER = ["Wes Hart", "Ian Cove", "Lia Brook", "Moe Optout", "Xan Ives", "Yael Ross", "Zed Ory", "Cali Person", "Sam Ortiz", "Lena Fogg", "Klaus Berg", "Dana Hadley", "Pia Private", "Lin Kedd", "Noel Remy", "Harper Voss", "Indy Roe", "Blake Ortez", "Kit Sorel", "Una Dowling", "Nameless Holder", "Morgan Vale", "Pat Wynn"];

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
const r2 = store.newRun({ mode: "full", maxCredits: 1000, companies: 50, fractionals: 50, profiles: 50 }, new Date().toISOString());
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
const firstFp = sent.findIndex((x) => x.body.alexandria.capability === "people/email-linkedin");
const lastFr = sent.map((x) => x.body.alexandria.options.domain ?? "").reduce((a, d, i) => (/quinlanadvisory|halestrategy|lundventures|mendezops/.test(d) ? i : a), -1);
check("then fractionals by profile link, after the firm-site path", firstFp > lastFr && lastFr > 0, { firstFp, lastFr });
const fpSent = sent.filter((x) => x.body.alexandria.capability === "people/email-linkedin");
check("  by profile link: the link only, never a name or a domain", fpSent.length > 0 && fpSent.every((x) => Object.keys(x.body.alexandria.options).join() === "linkedin_url" && x.body.alexandria.provider === "anymailfinder"));
eq("  everyone eligible was sent once, current seats first", fpSent.map((x) => nameOfLink(x.body.alexandria.options.linkedin_url!)), fpNames);
const st = stateOnDisk();
eq("kept: verified, own domain (a subdomain too), no free mail, no role mailbox", {
  riley: st.values["p_riley.email"]?.value,
  taylor: st.values["p_taylor.email"]?.value,
  avery: st.values["p_avery.email"]?.value,
  quinlan: st.values[`p_starter_e_fr0.email`]?.value,
}, { riley: "riley@alderrobotics.test", taylor: "taylor.brook@mail.alderrobotics.test", avery: "avery@boltfreight.test", quinlan: "avery@quinlanadvisory.test" });
check("  stored as contact facts by the starter set", ["p_riley", "p_taylor", "p_avery", "p_starter_e_fr0"].every((id) => st.values[`${id}.email`].by === "starter"));
check("not kept: a catch-all, a free mail address, a role mailbox, another domain", !st.values["p_quinn.email"] && !st.values["p_jordan.email"] && !st.values["p_starter_e_fr6.email"] && !st.values["p_starter_e_fr7.email"]);
eq("by profile link, kept: a verified address on their seat's record (the current one), a personal one too", { rowan: st.values["p_starter_e_fp0_0.email"]?.value, abe: st.values["p_starter_e_fp6_0.email"]?.value, tess: st.values["p_starter_e_fp3_0.email"]?.value, by: st.values["p_starter_e_fp0_0.email"]?.by }, { rowan: "rowan@pellpartners.test", abe: "abe@nolanco.test", tess: "tess.avila@gmail.com", by: "starter" });
check("  not kept: a client's domain (a past seat's company, a subdomain), a role mailbox, not verified", ["e_fp1_0", "e_fp1_1", "e_fp2_0", "e_fp4_0", "e_fp5_0"].every((id) => !st.values[`p_starter_${id}.email`]));
check("  the admin's seat list says which came by profile link (seat ids only)", JSON.stringify([...(st.starterJob.profileSeats ?? [])].sort()) === JSON.stringify(["e_fp0_0", "e_fp3_0", "e_fp6_0"]));
const L = st.starterJob.people as Record<string, { s: string; g: string; c: number }>;
const ledgerCount = (g: string, s: string) => Object.values(L).filter((a) => a.g === g && a.s === s).length;
eq("the ledger: everyone tried, by outcome (decision makers)", [ledgerCount("dm", "hit"), ledgerCount("dm", "rejected"), ledgerCount("dm", "miss")], [3, 2, 2]);
eq("  and fractionals", [ledgerCount("fr", "hit"), ledgerCount("fr", "rejected"), ledgerCount("fr", "miss")], [1, 2, 1]);
eq("  and fractionals by profile link", [ledgerCount("fp", "hit"), ledgerCount("fp", "rejected"), ledgerCount("fp", "miss")], [3, 4, 0]);
const ledgerText = JSON.stringify(st.starterJob);
const SECRETS = [...seed.contacts.map((c) => c.fields.name), ...fractionals.map((f) => f.name), ...fpHolders.map((h) => h.name)]
  .flatMap((n) => [n, n.split(" ")[1]])
  .concat(["alderrobotics", "boltfreight", "quinlanadvisory", "cedarhealth", "pellpartners", "nolanco", "clientp", "linkedin", "-fx", "@"]);
// A run's own id is 8 random letters, and about one in 1,300 spells a short name ("ash", "cho"): the id is left out, and nothing else.
const leaks = (raw: string) => ((text) => SECRETS.filter((x) => text.toLowerCase().includes(x.toLowerCase())))(raw.replace(/"id":"[A-Za-z0-9_-]{8}"/g, '"id":""'));
eq("a run's id that happens to spell a name is no name", [leaks('{"id":"5fAshyUx"}'), leaks('{"id":"5fAshyUx","who":"Ash"}').length > 0], [[], true]);
eq("the ledger and the run's record hold no name, email or domain", leaks(ledgerText), []);
check("  the ledger's keys are one-way keys", Object.keys(L).every((k) => /^[A-Za-z0-9_-]{24}$/.test(k)));
const spentAll = (done2!.by.dm.credits + done2!.by.fr.credits);
eq("credits spent recorded: 9 a found address (kept or not), a miss free", spentAll, 9 * (2 + 2 + 1 + 2));
eq("  by profile link: 2 a found address (kept or not), as the call said or at the listed price", done2!.by.fp.credits, 2 * 7);
eq("  the run's counts by profile link: checked, sent, found, not kept", [done2!.by.fp.companies, done2!.by.fp.sent, done2!.by.fp.found, done2!.by.fp.rejected], [7, 7, 3, 4]);

console.log("\nNever the same person twice");
const before = sent.length;
const again = await run.startStarter({ mode: "full", maxCredits: 1000, companies: 50, fractionals: 50, profiles: 50 }, { ...opts, wait: true });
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
check("3 credits open it", c0 - c1 === 3 && (recOf(sal, "p_riley")?.cells.email as { v?: string }).v === "riley@alderrobotics.test", { c0, c1, cell: recOf(sal, "p_riley")?.cells.email });
check("  its lock reads Added by Merlin", (await import("../lib/provenance")).lockSource(riley!.cells.email as { from?: string }) === "Added by Merlin");
check("  still marked as from the starter set once open", (recOf(sal, "p_riley")?.cells.email as { from?: string }).from === "starter");
const quin = recOf(sal, "p_starter_e_fr0");
check("the fractional's record on their seat: the email locked, from the starter set", !!quin && quin.source === types.STARTER_SOURCE && quin.cells.email?.s === "locked" && (quin.cells.email as { from?: string }).from === "starter", quin);
await table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: quin!.id, field: "email" }, BASE);
check("  3 credits open it", (await credits("tok-sal-st")) === c1 - 3 && (recOf(await view("tok-sal-st"), "p_starter_e_fr0")?.cells.email as { v?: string }).v === "avery@quinlanadvisory.test");

// Kim has Riley's email and types it in before it shows (blind confirms, owner rule Dec 16, 2026): a match earns as usual
// and opens it. Once it shows, confirming it again is refused (an email you can see is never confirmed).
const kimId = recOf(await view("tok-kim-st"), "p_riley")!.id;
const k0 = await credits("tok-kim-st");
const conf = await table.perform("tok-kim-st", { type: "proveContact", id: kimId, field: "email", value: "Riley@AlderRobotics.test" } as never, BASE);
check("proving it blind earns, as for a fellow fractional's, and it shows", (await credits("tok-kim-st")) === k0 + 1 && (recOf(await view("tok-kim-st"), "p_riley")?.cells.email as { v?: string }).v === "riley@alderrobotics.test", { k0, after: await credits("tok-kim-st"), conf: (conf as { message?: string }).message });
const kimAgain = await table.perform("tok-kim-st", { type: "verify", entity: "contact", id: kimId, field: "email" }, BASE).then(() => null, (e: Error) => e.message);
check("  confirming it once it shows is refused, and earns nothing", !!kimAgain && (await credits("tok-kim-st")) === k0 + 1, kimAgain);
check("  nobody is credited as its author", !stateOnDisk().ledger.some((l: { member?: string }) => l.member === "starter"));

// Sal corrects Taylor's: a different address replaces it, and earns as a fact added.
const tay = recOf(await view("tok-sal-st"), "p_taylor")!;
const t0 = await credits("tok-sal-st");
await table.perform("tok-sal-st", { type: "fill", entity: "contact", id: tay.id, field: "email", value: "tbrook@alderrobotics.test" }, BASE);
const tv = stateOnDisk().values["p_taylor.email"];
check("correcting it: the member's address replaces it, and earns", tv.value === "tbrook@alderrobotics.test" && tv.by === "m_sal" && (await credits("tok-sal-st")) === t0 + 3, { tv, t0, after: await credits("tok-sal-st") });

const rowanRec = recOf(await view("tok-sal-st"), "p_starter_e_fp0_0");
check("by profile link: the fractional's record on their seat, the email locked, from the starter set", !!rowanRec && rowanRec.source === types.STARTER_SOURCE && rowanRec.cells.email?.s === "locked" && (rowanRec.cells.email as { from?: string }).from === "starter", rowanRec);
check("  no address and no profile link in a member's view before they open it", !JSON.stringify(await view("tok-sal-st")).includes("rowan@pellpartners.test"));

console.log("\nThe display rules, on read");
const avery = recOf(await view("tok-sal-st"), "p_avery")!;
check("Avery Kline's email: locked before", avery.cells.email?.s === "locked");
await table.nameOffByName("Avery Kline", "Bolt Freight");
const a2 = recOf(await view("tok-sal-st"), "p_avery");
check("Remove my name: the email no longer shows, nothing to buy", !a2 || a2.cells.email?.s === "empty", a2?.cells.email);
const ca0 = await credits("tok-sal-st");
if (a2) await refused(() => table.perform("tok-sal-st", { type: "unlock", entity: "contact", id: a2.id, field: "email" }, BASE));
check("  no credit moves", (await credits("tok-sal-st")) === ca0);
check("  the email the starter set had for them is deleted, and they are on nobody's record", !JSON.stringify(stateOnDisk()).includes("avery@boltfreight.test") && !a2);
await table.nameOffByName("Avery Quinlan", "Clientco A");
check("Remove my name for a fractional: their starter record goes", !recOf(await view("tok-sal-st"), "p_starter_e_fr0"));
check("  the email on it is deleted, and Sal has the 3 credits back", !JSON.stringify(stateOnDisk()).includes("avery@quinlanadvisory.test") && (await credits("tok-sal-st")) === ca0 + 3, { ca0, after: await credits("tok-sal-st") });
check("no member's view carries an email from the starter set they didn't open", !JSON.stringify(await view("tok-kim-st")).includes("avery@boltfreight.test"));

console.log("\nThe admin's status and the logs: counts only");
const status = await store.starterStatus({ enabled: true, keySet: true, running: false });
const statusText = JSON.stringify(status);
eq("the status holds no name, email or domain", leaks(statusText), []);
check("  and no company ids from the run's record", status.last!.companiesDone.length === 0 && status.last!.fractionalsDone.length === 0);
eq("  counts by group: tried, sent, found, credits", [status.ledger.dm.hit, status.ledger.fr.hit, status.last!.by.dm.sent], [3, 1, 0]);
check("  emails on file now from the starter set (a member's correction replaced one, Remove my name took off a decision maker's and a fractional's)", status.onFile.dm === 1 && status.onFile.fr === 0 && status.onFile.fp === 3, status.onFile);
eq("  and by profile link: the ledger by outcome", status.ledger.fp, { hit: 3, miss: 0, rejected: 4, error: 0 });
eq("  fractional emails on file in total, toward 1,000: the starter set's and their own websites'", status.fractionalEmails, { starter: 3, ownSites: 1, total: 4, goal: 1000 });
const words = types.runWords(done2!);
check("the status line: companies tried, people sent, emails found, hit rate, credits spent, by group", /Decision makers: \d+ companies tried, \d+ people sent, \d+ emails found, \d+% hit rate, \d+ credits spent/.test(words) && /Fractionals: /.test(words) && /Fractionals by profile link: 7 fractionals checked, 7 people sent, 3 emails found, 43% hit rate, 14 credits spent/.test(words) && leaks(words).length === 0, words);
check("  a run recorded before the profile path still reads", /Fractionals by profile link: 0 fractionals checked/.test(types.runWords({ ...done2!, by: { dm: done2!.by.dm, fr: done2!.by.fr } as typeof done2.by })));
check("the admin card: Fractionals only with a target, and fractional emails on file in total", /mode: "fractionals"/.test(readFileSync(path.join(ROOT, "app/post/AdminStarter.tsx"), "utf8")) && /data-starter-fractional-total/.test(readFileSync(path.join(ROOT, "app/post/AdminStarter.tsx"), "utf8")));
check("the admin card lists every group's counts, the profile path too", /STARTER_GROUPS\.map/.test(readFileSync(path.join(ROOT, "app/post/AdminStarter.tsx"), "utf8")) && /data-starter-profiles/.test(readFileSync(path.join(ROOT, "app/post/AdminStarter.tsx"), "utf8")));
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
check("  3 credits open the email", ri1 - (await credits("tok-sal-st")) === 3 && (recOf(await view("tok-sal-st"), rory.id)?.cells.email as { v?: string }).v === "rory@boltfreight.test", { ri0, ri1 });
await table.nameOffByName("Rory Vance", "Bolt Freight");
check("Remove my name: the person Merlin added is off the record", !recOf(await view("tok-sal-st"), rory.id) && !JSON.stringify(await view("tok-kim-st")).includes("rory@boltfreight.test"));
const imp3 = await IM.importResults({ decisionMakers: [dmRow("c2", "Rory Vance", "rory@boltfreight.test")] });
check("  and a later import never brings them back", imp3.added.decisionMakers === 0 && imp3.skipped["opted out"] === 1 && !recOf(await view("tok-sal-st"), rory.id));
const routeI = readFileSync(path.join(ROOT, "app/api/admin/starter/route.ts"), "utf8");
check("the import is the admin route's: after the admin check, the same origin check and rate limit", routeI.indexOf('get("op") === "import"') > routeI.indexOf("limited(") && routeI.indexOf("limited(") > routeI.indexOf("await admin(req)") && routeI.indexOf("await admin(req)", routeI.indexOf("export const POST")) > routeI.indexOf("origin !== publicOrigin(req)"));
check("the admin card has the import control, counts only", /data-starter-import/.test(read("app/post/AdminStarter.tsx")) && /Import a results file/.test(read("app/post/AdminStarter.tsx")));

console.log("\nThe cap, by profile link");
{
  const fpOnly = { mode: "full" as const, companies: 0, fractionals: 0, profiles: 10 };
  const n0 = sent.length;
  // Let the holders not kept be asked again, as if new: the cap is what's checked here.
  await T.mutate((s) => {
    for (const [k, a] of Object.entries(s.starterJob!.people)) if (a.g === "fp" && a.s !== "hit") delete s.starterJob!.people[k];
  });
  check("  (holders to ask again)", (await store.fpTargets()).length === 4);
  const r1 = await run.startStarter({ ...fpOnly, maxCredits: 1 }, { ...opts, wait: true });
  const c1 = r1.ok ? await r1.done! : null;
  check("a 1-credit cap: no lookup by profile link (it can cost 2)", sent.length === n0 && c1?.stopped === "cap", { sent: sent.length - n0, stopped: c1?.stopped });
  const r3 = await run.startStarter({ ...fpOnly, maxCredits: 3 }, { ...opts, wait: true });
  const c3 = r3.ok ? await r3.done! : null;
  check("a 3-credit cap: one lookup by profile link at its listed price (2), then it stops (at 9 a call none would go)", sent.length === n0 + 1 && c3?.stopped === "cap" && c3.by.fp.credits === 2 && c3.by.fp.sent === 1, { sent: sent.length - n0, stopped: c3?.stopped, by: c3?.by.fp });
}

console.log("\nFractionals only, until N found");
{
  // Let everyone not kept be asked again, as if new, and give two of them an address this time.
  await T.mutate((s) => {
    for (const [k, a] of Object.entries(s.starterJob!.people)) if ((a.g === "fp" || a.g === "fr") && a.s !== "hit") delete s.starterJob!.people[k];
  });
  LINK_ANSWERS[LI("uri-blum-fx")] = byLink("uri.blum@gmail.com", "valid", "uri.blum@gmail.com");
  ANSWERS["Gray Lund"] = contact("gray.lund@gmail.com");
  const n0 = sent.length;
  const rf = await run.startStarter({ mode: "fractionals", maxCredits: 1000, companies: 0, fractionals: 20000, profiles: 20000, target: 2 }, { ...opts, wait: true });
  const cf = rf.ok ? await rf.done! : null;
  const these = sent.slice(n0);
  const caps = these.map((x) => x.body.alexandria.capability);
  check("by profile link first (the cheapest), then the firm-site path", caps[0] === "people/email-linkedin" && caps.lastIndexOf("people/email-linkedin") < caps.indexOf("people/email-find") && caps.includes("people/email-find"), caps);
  check("  no decision makers", cf?.by.dm.sent === 0 && !these.some((x) => /alderrobotics|boltfreight|cedarhealth|fernlabs/.test(x.body.alexandria.options.domain ?? "")));
  check("  it stops once N are found", cf?.stopped === "target" && cf.by.fp.found + cf.by.fr.found === 2, cf && { stopped: cf.stopped, fp: cf.by.fp, fr: cf.by.fr });
  const sf = stateOnDisk();
  eq("  personal addresses go on the platform for fractionals, on both paths", [sf.values["p_starter_e_fp4_0.email"]?.value, sf.values["p_starter_e_fr7.email"]?.value], ["uri.blum@gmail.com", "gray.lund@gmail.com"]);
  check("  the status line says how far it got", /Fractionals only \(2 of 2 found\)/.test(types.runWords(cf!)) && /Reached the target/.test(types.runWords(cf!)), types.runWords(cf!));
  const uriRec = recOf(await view("tok-kim-st"), "p_starter_e_fp4_0");
  check("  members see it locked, 3 credits to open, like any email", !!uriRec && uriRec.cells.email?.s === "locked" && (uriRec.cells.email as { from?: string }).from === "starter", uriRec?.cells.email);
  const st2 = await store.starterStatus({ enabled: true, keySet: true, running: false });
  check("  the total on file goes up by the two found, counts only", st2.fractionalEmails.starter === st2.onFile.fr + st2.onFile.fp && st2.fractionalEmails.starter >= status.fractionalEmails.starter + 2 && st2.fractionalEmails.total === st2.fractionalEmails.starter + st2.fractionalEmails.ownSites && leaks(JSON.stringify(st2)).length === 0, st2.fractionalEmails);
  const rf2 = await run.startStarter({ mode: "fractionals", maxCredits: 3, companies: 0, fractionals: 20000, profiles: 20000, target: 1000 }, { ...opts, wait: true });
  const cf2 = rf2.ok ? await rf2.done! : null;
  check("  or the credit cap, whichever comes first", cf2?.stopped === "cap" || cf2?.stopped === "done", cf2?.stopped);
}

console.log("\nSearch first (fs)");
{
  const R = (url: string, title: string, description = "") => ({ url, title, description });
  const q = (n: string) => `"${n}" fractional`;
  Object.assign(SEARCH_ANSWERS, {
    [q("Ava Marsh")]: web([R(`${LI("ava-marsh-fs")}/`, "Ava Marsh - Founder, Marsh Lane Advisory | LinkedIn", "Experience: Marsh Lane Advisory"), R(LI("ava-marshall"), "Ava Marshall - Sales | LinkedIn")]),
    [q("Ben Ortiz")]: web([R(LI("ben-ortiz-fs"), "Ben Ortiz - Fractional CRO | Peak Ops Partners | LinkedIn")]),
    ['"Peak Ops Partners"']: web([R("https://www.peakops.test/", "Peak Ops")]),
    [q("Cal Dunn")]: web([R(LI("cal-dunn-a"), "Cal Dunn - Fractional CFO at Dunn Ledger | LinkedIn"), R(LI("cal-dunn-b"), "CAL DUNN | Consultant | LinkedIn")]),
    [q("Dee Fox")]: web([R(LI("dee-fox-fs"), "Dee Fox - Marketing Principal at Various | LinkedIn", "Self-employed")]),
    [q("Eli Grant")]: web([R(LI("eli-grant-fs"), "Eli Grant - Fractional CMO at Lark Client | LinkedIn"), R("https://news.test/story", "Business Daily", "A firm founded by Eli Grant"), R("https://www.grantgrowth.test/about", "About | Grant Growth", "Grant Growth was founded by Eli Grant in 2019.")]),
    [q("Fia Hale")]: web([R("https://podcast.test/ep-12", "Episode 12 | The Ops Show", "Fia Hale, founder of Hale North, on fractional finance."), R("https://halenorth.test/", "Hale North", "Fractional finance for growing companies.")]),
    [q("Gil Ives")]: web([R(LI("gil-ives-fs"), "Gil Ives - Owner, Ives & Co | LinkedIn")]),
    ['"Ives & Co"']: web([R("https://www.linkedin.com/company/ives-co", "Ives & Co | LinkedIn")]),
    [q("Hana Joy")]: web([R("https://speakers.test/hana-joy", "Speakers", "Hana Joy - Fractional COO at Joy Works. Speaker on operations.")]),
    ['"Joy Works"']: web([R("https://joyworks.test/", "Joy Works")]),
    [q("Pat Quill")]: web([R(LI("pat-quill-fs"), "Pat Quill - Head Coach at State University | LinkedIn", "Coaching record and teams")]),
    [q("Rex Tull")]: web([R(LI("rex-tull-fs"), "Rex Tull - Founder, Tull Media | LinkedIn", "Location: San Francisco Bay Area · 500+ connections"), R("https://tullmedia.test/", "Tull Media")]),
    [q("Sol Ueda")]: web([R(LI("sol-ueda-fs"), "Sol Ueda - Fractional CMO | LinkedIn", "London, England, United Kingdom · Fractional CMO")]),
    [q("Tia Vance")]: web([R("https://www.tiavance.test/", "Tia Vance | Fractional CMO", "Tia Vance helps B2B teams grow.")]),
    [q("Uma Wren")]: web([R(LI("uma-wren-fs"), "Uma Wren - Founder, Brightpath Marketing | LinkedIn", "Brightpath Marketing (brightpathmarketing.test) helps SaaS teams grow.")]),
  });
  Object.assign(LINK_ANSWERS, {
    [LI("ava-marsh-fs")]: byLink("ava@marshlane.test", "valid", "ava@marshlane.test", 2, { person_company_name: "Marsh Lane Advisory", person_job_title: "Head of Growth" }),
    [LI("ben-ortiz-fs")]: byLink("ben@fsco1.test", "valid", "ben@fsco1.test", 2, { person_company_name: "Moss Client", person_job_title: "Fractional CRO" }),
    [LI("dee-fox-fs")]: byLink("dee@bigemployer.test", "valid", "dee@bigemployer.test", 2, { person_company_name: "Big Employer", person_job_title: "VP Marketing" }),
    [LI("gil-ives-fs")]: byLink("gil@fsco6.test", "valid", "gil@fsco6.test", 2, { person_company_name: "Hill Client", person_job_title: "Owner" }),
  });
  Object.assign(ANSWERS, {
    "Ben Ortiz": contact("ben@peakops.test"), "Eli Grant": contact("eli@grantgrowth.test"), "Fia Hale": contact("fia@halenorth.test"), "Hana Joy": contact("info@joyworks.test"),
    "Gil Ives": contact("gil@ivesco.com"), "Tia Vance": contact("tia@tiavance.test"), "Uma Wren": contact("uma@brightpathmarketing.test"), "Rex Tull": contact("rex@tullmedia.test"),
  });
  const FS_SECRETS = [...fsHolders.map((h) => h.name), "fsco", "marshlane", "peakops", "grantgrowth", "halenorth", "joyworks", "nyeworks", "ivesco", "tiavance", "brightpath", "tullmedia", "linkedin", "-fs", "@"];
  const fsLeaks = (text: string) => FS_SECRETS.filter((x) => text.toLowerCase().includes(x.toLowerCase()));
  const resetFs = () =>
    T.mutate((st) => {
      for (const [k, a] of Object.entries(st.starterJob!.people)) if (a.g === "fs" && a.s !== "hit") delete st.starterJob!.people[k];
      for (const k of Object.keys(st.values)) if (/^p_starter_e_fs\d+_\d+\.linkedin$/.test(k) && !st.values[k.replace(/\.linkedin$/, ".email")]) delete st.values[k];
    });
  const fsOnly = (maxCredits: number) => run.startStarter({ mode: "full", maxCredits, companies: 0, fractionals: 0, profiles: 0, searches: 50 }, { ...opts, wait: true });
  await table.nameOffByName("Jai Lowe", "Dale Client");
  await resetFs();

  console.log("\nImport: fractional rows named at a company (a manual run's)");
  const fsRow = (extra: Record<string, unknown>) => ({ provider: "manual", verified: true, ...extra });
  const n0i = sent.length;
  const impN = await IM.importResults({
    fractionals: [
      // The shape a manual run writes, every field, with its own extra "n" (ignored).
      { n: 7, companyId: "", companyDomain: "www.fsco11.test", name: "Lou Nye", email: "Lou@NyeWorks.test", firmDomain: "nyeworks.test", linkedin: "linkedin.com/in/lou-nye-fs", provider: "manual", verified: true },
      { n: 8, companyId: T.pubId("fs15"), companyDomain: null, name: "Oda Quay", email: "oda.quay@gmail.com", firmDomain: null, linkedin: null, provider: "manual", verified: true },
      fsRow({ companyId: "fs12", name: "Max Orr", email: "max@fsco13.test" }),
      fsRow({ companyId: "fs12", name: "Max Orr", email: "max@fsco12.test", firmDomain: "fsco12.test" }),
      fsRow({ companyId: "fs14", name: "Ned Pike", email: "ned@pikeco.test", firmDomain: "pikeco.test" }),
      fsRow({ companyId: "fs11", name: "Nobody Here", email: "nobody@here.test", firmDomain: "here.test" }),
      fsRow({ companyDomain: "nowhere.test", name: "Lou Nye", email: "lou@nyeworks.test", firmDomain: "nyeworks.test" }),
      fsRow({ companyId: "fs8", name: "Ira Kemp", email: "ira@kempco.test", firmDomain: "kempco.test" }),
      fsRow({ companyId: "fs0", name: "Ava Marsh", email: "info@marshlane.test", firmDomain: "marshlane.test" }),
      fsRow({ companyId: "fs0", name: "Ava Marsh", email: "ava@marshlane.test", firmDomain: "marshlane.test", verified: false }),
      fsRow({ companyId: "fs0", name: "Ava Marsh", email: "ava@otherbiz.test" }),
      fsRow({ companyId: "fs10", name: "Kya Moss", email: "kya@mossco.test", firmDomain: "mossco.test" }),
      fsRow({ companyDomain: "fsco11.test", name: "lou nye", email: "lou@nyeworks.test", firmDomain: "nyeworks.test" }),
    ],
  });
  eq("added: 2 (a firm address, a personal one), counts only", impN.added, { decisionMakers: 0, fractionals: 2, newPeople: 0, byName: 2 });
  eq("  the same person again is a duplicate", impN.duplicates, 1);
  eq(
    "skipped, by reason",
    Object.fromEntries(Object.entries(impN.skipped).sort(([a], [b]) => a.localeCompare(b))),
    Object.fromEntries(
      Object.entries({ "a client company's address": 2, "more than one seat holder by that name": 1, "seat holder not found": 1, "company not on file": 1, California: 1, "role mailbox": 1, "not verified": 1, "another domain": 1, "email on file": 1 }).sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
  check("  nothing was sent, nothing in the answer names anyone", sent.length === n0i && fsLeaks(JSON.stringify(impN)).length === 0);
  const sti2 = stateOnDisk();
  eq("the email on their seat's starter record, the profile link beside it as the search path puts it", [sti2.values["p_starter_e_fs11_0.email"]?.value, sti2.values["p_starter_e_fs11_0.linkedin"]?.value, sti2.values["p_starter_e_fs15_0.email"]?.value, sti2.values["p_starter_e_fs11_0.email"]?.by], ["lou@nyeworks.test", LI("lou-nye-fs"), "oda.quay@gmail.com", "starter"]);
  check("  the ledger has the search path's one-way key for them", sti2.starterJob.people[store.searchKey("Lou Nye", holderKey("SNAV-LN"))]?.g === "fs" && sti2.starterJob.people[store.searchKey("Oda Quay", holderKey("SNAV-OQ"))]?.s === "hit");
  check("  never a client's address on file", !sti2.values["p_starter_e_fs12_0.email"] && !sti2.values["p_starter_e_fs13_1.email"]);
  const loRec = recOf(await view("tok-kim-st"), "p_starter_e_fs11_0");
  check("  members see it locked, 3 credits to open, like any email", !!loRec && loRec.cells.email?.s === "locked" && (loRec.cells.email as { from?: string }).from === "starter", loRec?.cells.email);

  console.log("\nWho is found search first");
  const fsT = await store.fsTargets();
  eq("holders with no firm website and no single profile link on file, every rule", [...fsT.map((t) => t.name)].sort(), ["Ava Marsh", "Ben Ortiz", "Cal Dunn", "Dee Fox", "Eli Grant", "Fia Hale", "Gil Ives", "Hana Joy", "Max Orr", "Ned Pike", "Ned Pike", "Pat Quill", "Rex Tull", "Sol Ueda", "Tia Vance", "Uma Wren", "Una Dowling", "Xan Ives", "Yael Ross"]);
  check("  never a seat name that is a page heading or a group", !fsT.some((t) => t.name === "Meet The Team") && types.junkName("Austin Sales Club") && types.junkName("Growth Group") && !types.junkName("Theo Brandt"));
  check("  a current seat says so (the firm path goes first), with the seat's function", fsT.find((t) => t.name === "Ben Ortiz")?.current === true && fsT.find((t) => t.name === "Hana Joy")?.current === false && fsT.find((t) => t.name === "Ben Ortiz")?.fn === "Marketing");
  check("  a fractional whose firm site on file is free mail is no firm-site holder: searched", fsT.some((t) => t.name === "Una Dowling"));
  check("  never: a California company, opted out, an email on file (a record by their name, or imported)", !fsT.some((t) => ["Ira Kemp", "Jai Lowe", "Kya Moss", "Lou Nye", "Oda Quay"].includes(t.name)));
  check("  never anyone the firm-site or profile-link path covers", !fsT.some((t) => fr.some((f) => f.name === t.name) || fp.some((f) => f.name === t.name)));
  eq("  current seats first (ended seats come last)", fsT.slice(-4).map((t) => t.name).sort(), ["Ava Marsh", "Dee Fox", "Eli Grant", "Hana Joy"]);
  eq("  their client companies go with them: domains and names, past seats too", [fsT.find((t) => t.name === "Max Orr")?.clients?.sort(), fsT.find((t) => t.name === "Max Orr")?.clientNames?.sort()], [["fsco12.test", "fsco13.test"], ["Bayou Client", "Knob Client"]]);
  check("  one-way ledger keys, no name in them", fsT.every((t) => /^[A-Za-z0-9_-]{24}$/.test(t.key) && t.g === "fs" && t.domain === ""));

  console.log("\nA run, search first");
  const n0 = sent.length;
  const s0 = searches.length;
  const rs = await fsOnly(1000);
  const cs = rs.ok ? await rs.done! : null;
  const these = sent.slice(n0);
  const fsc = cs!.by.fs;
  eq("counts: checked, sent, found, not kept, credits", [fsc.companies, fsc.sent, fsc.found, fsc.rejected, fsc.errors, fsc.credits], [19, 19, 7, 2, 0, 111]);
  eq(
    "  profiles, firms and firm websites found; profile hits kept and not; firm-domain hits; guessed; skipped by place",
    [fsc.profiles, fsc.firms, fsc.domains, fsc.profileOwn, fsc.profileClient, fsc.firmHits, fsc.guessed, fsc.placeSkipped],
    [6, 6, 7, 1, 1, 6, 1, 2],
  );
  eq("calls: 19 searches by name, 3 by firm name, 2 profile lookups, 7 finder lookups at a firm's domain", [searches.slice(s0).filter((x) => x.endsWith(" fractional")).length, searches.slice(s0).filter((x) => !x.endsWith(" fractional")).length, these.filter((x) => x.body.alexandria.capability === "people/email-linkedin").length, these.filter((x) => x.body.alexandria.capability === "people/email-find").length], [19, 3, 2, 7]);
  check("  every search asks for 5 results, by the same key, an idempotency key with no name", these.filter((x) => x.query).every((x) => x.limit === 5 && x.headers.Authorization === `Bearer ${FAKE_KEY}` && /^starter-[A-Za-z0-9_-]{24}-[sf]$/.test(x.headers["x-request-id"])));
  eq(
    "  the finder only at a firm's domain (from a result, a founded-by page, a personal-name site, a domain in a snippet, a search, a <name>.com guess), never a client's",
    these.filter((x) => x.body.alexandria.capability === "people/email-find").map((x) => x.body.alexandria.options.domain).sort(),
    ["brightpathmarketing.test", "grantgrowth.test", "halenorth.test", "ivesco.com", "joyworks.test", "peakops.test", "tiavance.test"],
  );
  check("  no second search when a result shows the firm's own site", !searches.slice(s0).includes('"Hale North"') && !searches.slice(s0).includes('"Brightpath Marketing"') && !searches.slice(s0).some((x) => /grant growth/i.test(x)));
  eq("the profile lookup only for an ended seat, never a current one or a profile naming a client", these.filter((x) => x.body.alexandria.capability === "people/email-linkedin").map((x) => x.body.alexandria.options.linkedin_url).sort(), [LI("ava-marsh-fs"), LI("dee-fox-fs")]);
  check("a snippet placing them in California or abroad: skipped before any paid lookup", !these.some((x) => /tullmedia/.test(x.body.alexandria.options.domain ?? "") || /rex-tull|sol-ueda/.test(x.body.alexandria.options.linkedin_url ?? "")) && !searches.slice(s0).includes('"Tull Media"'));
  const sf = stateOnDisk();
  eq(
    "kept: the profile lookup at their own firm, the finder at the firm's domain (one named by a founded-by page, one by a founder-of line)",
    ["fs0_0", "fs1_0", "fs4_0", "fs5_0", "fs6_0", "fs19_0", "fs20_0"].map((id) => sf.values[`p_starter_e_${id}.email`]?.value),
    ["ava@marshlane.test", "ben@peakops.test", "eli@grantgrowth.test", "fia@halenorth.test", "gil@ivesco.com", "tia@tiavance.test", "uma@brightpathmarketing.test"],
  );
  check("  not kept: a profile hit at an employer (Dee), a role mailbox at the firm (Hana), anyone skipped by place", !sf.values["p_starter_e_fs3_0.email"] && !sf.values["p_starter_e_fs7_0.email"] && !sf.values["p_starter_e_fs17_0.email"] && !sf.values["p_starter_e_fs18_0.email"]);
  eq(
    "  the profile link found goes on their starter record; never a namesake's, never for someone skipped by place",
    [sf.values["p_starter_e_fs0_0.linkedin"]?.value, sf.values["p_starter_e_fs3_0.linkedin"]?.value, sf.values["p_starter_e_fs2_0.linkedin"], sf.values["p_starter_e_fs16_0.linkedin"], sf.values["p_starter_e_fs17_0.linkedin"]],
    [LI("ava-marsh-fs"), LI("dee-fox-fs"), undefined, undefined, undefined],
  );
  const fsLedger = Object.values(sf.starterJob.people as Record<string, { g: string; s: string; c: number }>).filter((a) => a.g === "fs");
  eq("the ledger: one entry a person, by outcome, with every step's credits", [fsLedger.filter((a) => a.s === "hit").length, fsLedger.filter((a) => a.s === "rejected").length, fsLedger.filter((a) => a.s === "miss").length, fsLedger.reduce((a, x) => a + x.c, 0)], [9, 2, 10, 111]);
  eq("  the ledger and the run's record hold no name, link, email or domain", fsLeaks(JSON.stringify(sf.starterJob)), []);
  check("  a person whose profile link the search found: the profile path never pays for them again", !(await store.fpTargets()).some((t) => t.name === "Dee Fox"));
  const w = types.runWords(cs!);
  check(
    "the status line: counts only",
    /Fractionals by search: 19 fractionals checked, 19 people sent, 7 emails found, 37% hit rate, 111 credits spent, 6 profiles found, 6 firms found, 7 firm websites found, 1 profile hits at their own firm, 1 profile hits not kept \(an employer or client\), 6 firm-domain hits, 1 firm websites guessed, 2 skipped by place\./.test(w) && fsLeaks(w).length === 0,
    w,
  );
  const stS = await store.starterStatus({ enabled: true, keySet: true, running: false });
  eq("the admin's counts: on file by search (7 found, 2 imported), the ledger by outcome", [stS.onFile.fs, stS.ledger.fs], [9, { hit: 9, miss: 10, rejected: 2, error: 0 }]);
  check("  no name in the status", fsLeaks(JSON.stringify(stS)).length === 0);
  const n1 = sent.length;
  const again2 = await fsOnly(1000);
  check("a second run sends nobody again", sent.length === n1 && (again2.ok ? (await again2.done!).stopped : null) === "done");

  console.log("\nThe cap, search first");
  await resetFs();
  const left = await store.fsTargets();
  eq("  (left to ask: the ones not found)", left.length, 12);
  const n2 = sent.length;
  const c1r = await fsOnly(1);
  const c1 = c1r.ok ? await c1r.done! : null;
  check("a 1-credit cap: no search (one costs 2)", sent.length === n2 && c1?.stopped === "cap" && c1.by.fs.sent === 0);
  const c3r = await fsOnly(3);
  const c3 = c3r.ok ? await c3r.done! : null;
  check("a 3-credit cap: one search, its 2 credits counted, then it stops before a step that could pass the cap", sent.length === n2 + 1 && c3?.stopped === "cap" && c3.by.fs.credits === 2 && c3.by.fs.sent === 1, c3?.by.fs);
  check("  the person is in the ledger with the 2 the search spent", Object.values(stateOnDisk().starterJob.people as Record<string, { g: string; s: string; c: number }>).filter((a) => a.g === "fs" && a.s !== "hit").map((a) => a.c).join() === "2");

  console.log("\nA run, search first, resumed");
  await resetFs();
  const before3 = await store.fsTargets();
  const rr = store.newRun({ mode: "full", maxCredits: 1000, companies: 0, fractionals: 0, profiles: 0, searches: 50 }, new Date().toISOString());
  rr.searchesDone = [before3[0].key];
  rr.by.fs.companies = 1;
  check("a run's record claims the slot, one person considered (as if the server stopped right after)", await store.claimRun(rr));
  const s3 = searches.length;
  check("the due check carries on from the record", (await run.maybeStarter(opts)) === true);
  const done3 = await run.starterFlight();
  await flush();
  const byName3 = searches.slice(s3).filter((x) => x.endsWith(" fractional"));
  check("  it finishes, the rest asked once each, the one considered before never", done3?.stopped === "done" && byName3.length === before3.length - 1 && done3.by.fs.companies === before3.length && (before3[0].name === "Ned Pike" || !byName3.includes(q(before3[0].name))), { n: byName3.length, of: before3.length, stopped: done3?.stopped });

  console.log("\nFractionals only: profile link, firm site, then search first");
  await T.mutate((st) => {
    for (const [k, a] of Object.entries(st.starterJob!.people)) if ((a.g === "fp" || a.g === "fr") && a.s !== "hit") delete st.starterJob!.people[k];
    // One firm-site holder to ask again: the import put an address on file for them.
    delete st.values["p_starter_e_fr6.email"];
  });
  await resetFs();
  SEARCH_ANSWERS[q("Yael Ross")] = web([R("https://rossworks.test/", "Ross Works", "Ross Works was founded by Yael Ross.")]);
  ANSWERS["Yael Ross"] = contact("yael@rossworks.test");
  const n4 = sent.length;
  const ro = await run.startStarter({ mode: "fractionals", maxCredits: 10000, companies: 0, fractionals: 20000, profiles: 20000, searches: 20000, target: 1 }, { ...opts, wait: true });
  const co4 = ro.ok ? await ro.done! : null;
  const s4 = sent.slice(n4);
  const firstSearch = s4.findIndex((x) => !!x.query);
  const frIdx = s4.map((x, i) => (x.body.alexandria.capability === "people/email-find" && /halestrategy|lundventures|quinlanadvisory|mendezops/.test(x.body.alexandria.options.domain ?? "") ? i : -1)).filter((i) => i >= 0);
  const fpIdx = s4.map((x, i) => (i < firstSearch && x.body.alexandria.capability === "people/email-linkedin" ? i : -1)).filter((i) => i >= 0);
  check("by profile link first, then the firm-site path, then search first", fpIdx.length > 0 && frIdx.length > 0 && Math.max(...fpIdx) < Math.min(...frIdx) && Math.max(...frIdx) < firstSearch, { fpIdx, frIdx, firstSearch });
  check("  an email found search first counts toward the target, and the run stops there", co4?.stopped === "target" && co4.by.fs.found === 1 && co4.by.fp.found + co4.by.fr.found === 0 && /Fractionals only \(1 of 1 found\)/.test(types.runWords(co4)), co4 && { fs: co4.by.fs, stopped: co4.stopped });
  check("  the ended seats' holders (last) were never searched", !searches.slice(searches.length - s4.filter((x) => x.query).length).some((x) => [q("Hana Joy"), q("Dee Fox")].includes(x)));
  eq("  the credits spent are every path's, searches included", co4!.by.fp.credits + co4!.by.fr.credits + co4!.by.fs.credits, Number(/\(([\d,]+) of 10,000 credits\)/.exec(types.runWords(co4!))?.[1].replace(/,/g, "")));
  check("the admin card has the search path's number", /data-starter-searches/.test(read("app/post/AdminStarter.tsx")) && /searches: Number\(searches\)/.test(read("app/post/AdminStarter.tsx")));
  eq("no log line names anyone", fsLeaks(logged.join("\n") + runLog.join("\n")), []);
}

// The second pass (mode "again") has its own made-up world, in its own process.
{
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [...process.execArgv, path.join(ROOT, "scripts/starter-again-cases.mts")], { encoding: "utf8", cwd: ROOT, timeout: 300_000, env: { PATH: process.env.PATH, HOME: process.env.HOME } as unknown as NodeJS.ProcessEnv });
  process.stdout.write(r.stdout);
  if (r.status !== 0) process.stdout.write(r.stderr);
  check("the second pass's checks all pass (scripts/starter-again-cases.mts)", r.status === 0);
}

console.log("\nThe copy");
const fields = await import("../lib/tableFields");
check("OPEN_LINE: emails come from fellow fractionals and Merlin's starter set", /from fellow fractionals and Merlin's starter set/.test(fields.OPEN_LINE), fields.OPEN_LINE);
check("the plans: 3 credits each, from fellow fractionals and Merlin's starter set", /from fellow fractionals and Merlin's starter set/.test(read("lib/billing/compare.ts")) && !/from fellow fractionals"/.test(read("lib/billing/compare.ts")));
check("the connector's instructions and tools say so", /Merlin's starter set/.test(read("lib/mcp/server.ts")) && /Merlin's starter set/.test(read("lib/mcp/tools.ts")));
check("the credit rules and the FAQ say so", /Merlin's starter set/.test(read("app/post/Credits.tsx")) && /Merlin's starter set/.test(read("app/landing/faq.ts")));
check("the record says where it came from: Added by Merlin", types.STARTER_SAY === "Added by Merlin" && /starter: "Added by Merlin"/.test(read("lib/provenance.ts")));
const MEMBER_FILES = ["lib/tableFields.ts", "lib/billing/compare.ts", "lib/mcp/server.ts", "lib/mcp/tools.ts", "app/post/Credits.tsx", "app/post/credits/CreditsUsage.tsx", "app/post/journey.ts", "app/landing/faq.ts", "lib/provenance.ts", "app/post/company/sections/Facts.tsx", "app/post/company/sections/People.tsx", "lib/workflows/graph.ts", "lib/workflows/types.ts"];
const vendorIn = MEMBER_FILES.filter((f) => /firecrawl|findymail|apollo/i.test(read(f)));
eq("no vendor name in member-facing files", vendorIn, []);
const starterWords = [fields.OPEN_LINE, types.STARTER_SAY, types.STARTER_SOURCE, types.EMAIL_SOURCES].join(" ");
check("no em dash, no 'we'", !/—/.test(starterWords) && !/\bwe\b/i.test(starterWords));
check("no em dash in the starter files", !["lib/starter/types.ts", "lib/starter/store.ts", "lib/starter/run.ts", "lib/starter/provider.ts", "lib/starter/again.ts", "lib/starter/profile.ts", "app/post/AdminStarter.tsx", "app/api/admin/starter/route.ts"].some((f) => read(f).includes("—")));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
