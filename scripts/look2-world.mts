/**
 * The made-up world of the new Who's looking page (RN_LOOK2), over the Warm paths one (scripts/warm2-world.mts): the same viewers, with
 * plans, Revenue Nomad profiles, websites, private case study links, and companies that looked at them. Every person and company is made up.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { everyone, joinedWith18 } from "./policyOn.mts";
import * as X from "./warm2-world.mts";

/** Fifty more companies, so a long list and Add all have something to work on. */
export const MANY = Array.from({ length: 50 }, (_, i) => ({ id: `c_z${i}`, name: `Zebrano ${String.fromCharCode(65 + (i % 26))}${i} Works`, site: `zebrano${i}.example` }));
/** Whose name must never reach anyone on Free: no word of theirs is a word of anything else here. */
export const SECRET = { id: X.CO.locked, name: "Secretqa Vault", site: "lo.example" };
const DAY = 86_400_000;
const ago = X.ago;
const iso = (d: number) => new Date(Date.now() + d * DAY).toISOString();
export const PLANS = {
  RN_BILLING: "1", STRIPE_SECRET_KEY: "made-up", STRIPE_WEBHOOK_SECRET: "made-up", STRIPE_PRICE_MONTH: "made-up", STRIPE_PRICE_YEAR: "made-up",
};
export const PRO = { proUntil: iso(200), paidSince: iso(-20), interval: "month", tier: "pro" };
const link = (slug: string) => ({ at: ago(3), found: true, imported: { at: ago(3), seats: 0, facts: 0 }, kept: { url: `https://www.revenuenomad.com/operators/${slug}` } });
/** One private link: opened on these days (ago), by so many readers in turn, its first one first. */
export const share = (id: string, to: { name: string; company?: string; email?: string }, opened: number[], readers = 1, caseId = "ev_1") => ({
  id, token: `${id}${"x".repeat(32)}`.slice(0, 32), caseId, to, hideClient: false, on: true, createdAt: ago(30), secs: 40, reached: [],
  opens: opened.map((d, i) => ({ at: ago(d), r: i % readers })),
  readers: Array.from({ length: readers }, (_, i) => ({ k: `r${i}`, first: ago(9), last: ago(0), beat: ago(0) })),
});
const study = { id: "ev_1", status: "ready", clientNamed: true, clientName: "Dunmere Freight", clientLabel: "A logistics company", title: "Dunmere pricing", role: "Fractional VP Sales", fn: "Sales", start: "2025-01", end: "2025-12", hours: "10", size: "201\u2013500", revenue: "$20M\u2013$50M", motion: "Sales-led", industry: "SaaS", soldTo: "Freight brokers", problems: [], workType: [], outcomes: [], workedWith: [], answers: { problem: "Four people sold four different ways and nobody had a forecast.", did: "Set one sales process, a weekly forecast and a deal review.", numbers: "" }, took: "6 months", text: "Set one sales process.", textBy: "template", createdAt: ago(60), updatedAt: ago(40) };
export function writeLook(dir: string) {
  const seed = structuredClone(X.seed) as typeof X.seed;
  // An address at .example is a test account, and Merlin looks for no visitors of those.
  for (const m of seed.members) m.email = `${m.id.slice(4)}@merlin-people-made-up.co`;
  for (const c of MANY) seed.companies.push({ id: c.id, fields: { name: c.name, website: c.site, industry: "SaaS", employees: "51\u2013200", hq: "Austin, TX" } });
  const s = structuredClone(X.state) as typeof X.state & Record<string, unknown>;
  Object.assign(s, {
    flags: { siteHeard: true },
    rnlink: { mem_jo: link("jordan-avery-made"), mem_free: link("fay-view-made"), mem_au: link("avery-audit-made"), mem_li: link("lin-view-made") },
    billing: { members: { mem_jo: PRO, mem_au: PRO, mem_li: PRO, mem_go: PRO, mem_none: PRO, mem_free: { trialStartedAt: ago(40), trialEndsAt: ago(26) } }, events: [], payments: [], ended: [] },
    evidence: { mem_jo: [study], mem_free: [study], mem_dana: [study] },
    caseShare: {
      mem_jo: [
        share("sl_renee", { name: "Renee Colemade", company: "Juniper Grid", email: "renee@ju.example" }, [1, 4]),
        share("sl_tom", { name: "Tom Harbormade", company: "Harborqa Mills" }, [2, 1], 2),
        share("sl_ada", { name: "Ada Alonemade", email: "ada.alonemade@gmail.com" }, [3]),
        share("sl_shut", { name: "Nobody Opened" }, []),
      ],
      mem_free: [share("sl_faye", { name: "Vince Vaultmade", company: SECRET.name, email: `vince@${SECRET.site}` }, [1])],
      mem_dana: [share("sl_other", { name: "Otherperson Hiddenmade", company: "Juniper Grid" }, [1])],
    },
  });
  joinedWith18(s, everyone(seed, s));
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(s));
}
/** What the switches are, over the Warm paths world's. */
export const LOOK_ENV = { ...X.ENV, ...PLANS, RN_JOBS: "0", RN_UI2: "on", RN_UI3: "on", RN_WARM2: "1", RN_VISITORS: "1", RN_VISITORS_SITES: "1", RN_VISITORS_POLICY: "draft", RN_LOOK2: "1", RN_STARTER_CREDITS: "25" };
