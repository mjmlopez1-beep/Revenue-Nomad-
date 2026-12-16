/**
 * The owner's data accuracy report (lib/table.ts accuracyReport, app/api/admin/accuracy): admins
 * only (a member 403, signed out 401, an admin seeing it as a member 403), counts only (no company
 * name, website or About anywhere in the answer), each count on a made-up seed and state, and 40
 * random company ids, ids only. In process; nothing leaves the machine.
 *
 *   npx tsx scripts/test-accuracy.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-accuracy-"));
const BASE = "https://post.example.com";
const now = new Date().toISOString();
const co = (id: string, name: string, f: Record<string, string> = {}) => ({ id, fields: { name, ...f } });
const companies = [
  // Labeled IT Services by a generic label, and its About (in the state) reads as software.
  co("c_tower", "Towerline", { website: "towerline.example", industry: "IT Services and IT Consulting" }),
  // A real MSP: stays IT Services.
  co("c_msp", "Bluepeak IT", { website: "bluepeak.example", industry: "IT Services and IT Consulting", about: "Bluepeak IT is a managed services provider offering IT support and help desk for small firms." }),
  // A website, no About.
  co("c_bare", "Bare Co", { website: "bare.example", industry: "SaaS" }),
  // A member set the industry; the About says property management software.
  co("c_member", "Member Pick", { website: "memberpick.example" }),
  // A website that is a login page, with a marketing site found.
  co("c_login", "Login Co", { website: "app.loginco.example", industry: "SaaS" }),
  ...Array.from({ length: 50 }, (_, k) => co(`c_n${k}`, `Filler ${k}`, { industry: "SaaS" })),
];
const members = [
  { id: "m_admin", name: "Ada Admin", email: "admin-acc@example.com", title: "Admin", token: "tok-admin" },
  { id: "m_sal", name: "Sal Sales", email: "sal-acc@example.com", title: "Fractional VP Sales", token: "tok-sal" },
];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: now, members, companies, engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    members: [],
    profiles: { m_admin: { onboarded: true }, m_sal: { onboarded: true } },
    values: {
      "c_tower.about": { value: "Towerline is the leading software platform for condos, HOAs and property managers.", by: "website", at: now, status: "live" },
      "c_member.about": { value: "Member Pick is online residential property management software.", by: "website", at: now, status: "live" },
      "c_member.industry": { value: "Property Management", by: "m_sal", at: now, status: "live" },
      "c_tower.sellsTo": { value: "Property Management", by: "website", at: now, status: "live" },
      "c_login.about": { value: "Login Co makes scheduling software for clinics and their front desks.", by: "website", at: now, status: "live" },
    },
    about: {
      companies: {
        c_tower: { s: "filled", at: now },
        c_login: { s: "filled", at: now, login: true, site: { domain: "loginco.example", url: "https://loginco.example/", from: "tld", of: "app.loginco.example" } },
        c_bare: { s: "skipped", at: now, why: "website is a login page", login: true },
      },
      lastRun: null,
    },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ADMIN_EMAILS: "admin-acc@example.com", RN_PUBLIC_URL: BASE, RN_LOGO_LOOKUP: "off", RN_STARTER_CREDITS: "25" });
for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RN_ABOUT_TEST_PORT", "RESEND_API_KEY"]) delete process.env[k];

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 600)}`);
};

const t = await import("../lib/table");
const { NextRequest } = await import("next/server");
const route = await import("../app/api/admin/accuracy/route");
const get = async (o: { token?: string; asMember?: boolean } = {}) => {
  const r = await route.GET(
    new NextRequest(`${BASE}/api/admin/accuracy`, {
      headers: { "x-forwarded-for": "203.0.113.9", cookie: [o.token ? `rn_table=${o.token}` : "", o.asMember ? "rn_as_member=1" : ""].filter(Boolean).join("; ") },
    }),
  );
  return { status: r.status, j: (await r.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

console.log("\nWho may read it");
check("signed out: 401 and only an error", ((r) => r.status === 401 && Object.keys(r.j).join() === "error")(await get()));
check("a member: 403", (await get({ token: "tok-sal" })).status === 403);
check("an admin seeing it as a member: 403", (await get({ token: "tok-admin", asMember: true })).status === 403);
const ok = await get({ token: "tok-admin" });
check("an admin: 200 with the report", ok.status === 200 && !!ok.j.report, ok);
const rep = ok.j.report;

console.log("\nThe counts");
check("every company counted", rep.companies === companies.length, rep.companies);
// Towerline's generic label is read again through its own words as everything reads it now (lib/table.ts correctedFields): SaaS.
check("labeled IT Services with an About that reads as software: 0 now (Towerline reads as SaaS; the MSP is not software)", rep.itServicesReadsAsSoftware === 0, rep.itServicesReadsAsSoftware);
check("industry the company's own words would change: ours 0 (already read again), a member's 1 (never changed)", rep.industryWouldChange === 0 && rep.industryWouldChangeMemberSet === 1, [rep.industryWouldChange, rep.industryWouldChangeMemberSet]);
check("a generic tech industry: 2 as on file (Towerline, the MSP), 1 now (the MSP)", rep.genericIndustry?.before === 2 && rep.genericIndustry?.after === 1, rep.genericIndustry);
check("a website and no About", rep.websiteNoAbout === 1, rep.websiteNoAbout);
check("websites that are login pages, and those with a marketing site found", rep.loginPages === 2 && rep.loginPagesWithSite === 1, [rep.loginPages, rep.loginPagesWithSite]);
check("no Sells to", rep.noSellsTo === companies.length - 1, rep.noSellsTo);
check("About coverage over companies with a website", rep.about.withWebsite === 5 && rep.about.withAbout === 4 && rep.about.coverage === 80, rep.about);
check("days left at the daily limit", rep.about.perDay === 500 && rep.about.daysLeft === Math.ceil(rep.about.due / 500) && rep.about.due >= 1, rep.about);

console.log("\nCounts only");
const text = JSON.stringify(ok.j);
const leaks = companies.flatMap((c) => [c.fields.name, c.fields.website, (c.fields as Record<string, string>).about].filter(Boolean) as string[]).filter((w) => text.includes(w));
check("no company name, website or About anywhere in the answer", leaks.length === 0, leaks);
check("no internal company id either", !companies.some((c) => text.includes(`"${c.id}"`)), text.slice(0, 300));
check("a sample of 40 company ids, each once", Array.isArray(rep.sample) && rep.sample.length === 40 && new Set(rep.sample).size === 40 && rep.sample.every((x: unknown) => typeof x === "string" && /^c_[\w-]{12}$/.test(x as string)), rep.sample?.slice(0, 3));
check("the sample is random", JSON.stringify((await t.accuracyReport(Date.now(), 40, () => 0.99)).sample) !== JSON.stringify((await t.accuracyReport(Date.now(), 40, () => 0)).sample));
check("the sample is ids only: strings, nothing else", rep.sample.every((x: unknown) => typeof x === "string"));
const src = readFileSync(path.join(ROOT, "app/api/admin/accuracy/route.ts"), "utf8");
check("no em dash in the route", !src.includes("—"));

rmSync(dir, { recursive: true, force: true });
console.log(`\n${failed ? "FAILED" : "ok"}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
