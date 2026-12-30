/**
 * A made-up world for "Home is never empty" (scripts/test-never-empty.mts): 640 companies with nothing in the news this week,
 * and one member for every function, ideal client and plan. Every company, person and token here is invented.
 *
 * Ideal clients: usual (what most members set), narrow (learned from one client: SaaS that sells to fleets, B2B, $50M+,
 * 501-1,000 people, US), odd (an industry, size and country no company here has).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FUNCTIONS } from "../lib/tableFields";
import { dice } from "./dice.mjs";

const DAY = 86_400_000;
const A = "Alder Birch Copper Dun Harbor Juniper Kestrel Lark Mill Nor Pine Quarry Rowan Sable Thorn Umber Vale Wren Yarrow Ash Briar Cinder Drift Elder Fern Glen Hollow Iron Jasper Kin Linden Maple".split(" ");
const B = "brook well vale mere line field gate wood crest ford stone marsh hurst wick combe shaw ridge haven croft lea".split(" ");
const IND = ["SaaS", "Fintech", "Health Care", "Enterprise Software", "Industrial Manufacturing", "Education"];
const SELLS = ["Fleet & Vehicle Management", "Freight & Trucking", "Health Care", "Education", "Restaurants"];
export const SIZES = ["11–50", "51–200", "201–500", "501–1,000", "1,001+"];
const REV = ["$1M–$5M", "$5M–$20M", "$20M–$50M", "$50M+"];
const HQ = ["Austin, TX", "Denver, CO", "Boston, MA", "Toronto, ON", "Chicago, IL"];
export const ICPS = {
  usual: { industries: ["SaaS", "Fintech"], employees: ["51–200", "201–500"], revenue: ["$5M–$20M", "$20M–$50M"], countries: ["United States"] },
  narrow: { industries: ["SaaS"], employees: ["501–1,000"], revenue: ["$50M+"], countries: ["United States"], sellsTo: ["Fleet & Vehicle Management"], businessModel: ["B2B"] },
  odd: { industries: ["Funeral Homes & Cemeteries"], employees: ["1–10"], revenue: ["Pre-revenue"], countries: ["Iceland"] },
};
export type IcpName = keyof typeof ICPS;
export const PLANS = ["free", "trial", "pro"] as const;
export type Plan = (typeof PLANS)[number];
export interface Who {
  id: string;
  token: string;
  fn: string;
  icp: IcpName;
  plan: Plan;
  own: string;
}
export const slug = (v: string) => v.toLowerCase().replace(/[^a-z]+/g, "");
export const WHO: Who[] = FUNCTIONS.flatMap((fn) => (Object.keys(ICPS) as IcpName[]).flatMap((icp) => PLANS.map((plan) => ({ id: `mem_ne_${slug(fn)}_${icp}_${plan}`, token: `tok-never-${slug(fn)}-${icp}-${plan}`, fn, icp, plan, own: `c_ne${(FUNCTIONS.indexOf(fn) * 9 + Object.keys(ICPS).indexOf(icp) * 3 + PLANS.indexOf(plan)) * 4}` }))));

/** `companies`: how many Merlin has. `t0`: the day it all is. Returns the seed too, to check each reason against. */
export function writeNever(dir: string, t0: number, companies = 640) {
  mkdirSync(dir, { recursive: true });
  const rnd = dice(11);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const month = (ago: number) => ((d) => (d.setUTCDate(1), d.setUTCMonth(d.getUTCMonth() - ago), d.toISOString().slice(0, 7)))(new Date(t0));
  const cos = Array.from({ length: companies }, (_, i) => {
    const name = `${A[i % A.length]}${B[Math.floor(i / A.length) % B.length]} ${["Labs", "Software", "Data", "Systems"][i % 4]}`;
    const thin = i % 11 === 10;
    return { id: `c_ne${i}`, fields: { name, website: `${slug(name)}.example`, industry: pick(IND), employees: pick(SIZES), hq: pick(HQ), ...(thin ? {} : { revenue: pick(REV), sellsTo: pick(SELLS), businessModel: pick(["B2B", "B2C"]) }) } as Record<string, string> };
  });
  const FN = FUNCTIONS.filter((f) => f !== "Other");
  const engagements: { id: string; companyId: string; verified: boolean; fields: Record<string, string> }[] = [];
  const contacts: { id: string; companyId: string; fields: Record<string, string> }[] = [];
  cos.forEach((c, i) => {
    // Held seats, none new this month: the news is quiet.
    for (let k = 0; k < i % 4; k++) ((fn, ago) => engagements.push({ id: `e_ne${i}_${k}`, companyId: c.id, verified: true, fields: { source: "Seat scan", role: `Fractional ${fn} lead`, function: fn, type: "Fractional", status: ago > 20 ? "Ended" : "Active", start: month(ago), ...(ago > 20 ? { end: month(ago - 8) } : { end: "Ongoing" }) } }))(pick(FN), 5 + Math.floor(rnd() * 30));
    if (i % 3 === 0) contacts.push({ id: `p_ne${i}`, companyId: c.id, fields: { name: `${pick(["Vera", "Marcus", "Renee", "Dana", "Theo", "Priya"])} ${pick(["Tran", "Bell", "Oduya", "Whitfield", "Grantham", "Vossel"])}`, title: "CEO", relationship: "Decision maker" } });
  });
  // Each member's own seat, at a client of theirs.
  const mine = WHO.filter((w) => Number(w.own.slice(4)) < companies);
  for (const w of mine) engagements.push({ id: `e_own_${w.id}`, companyId: w.own, verified: true, fields: { source: "Member", operator: `Vera ${w.id}`, role: `Fractional ${w.fn} lead`, function: w.fn, type: "Fractional", status: "Ended", start: month(30), end: month(18) } });
  const seed = { builtAt: new Date(t0 - 300 * DAY).toISOString(), members: WHO.map((w) => ({ id: w.id, name: `Vera ${w.id}`, email: `${w.id}@example.com`, title: `Fractional ${w.fn} lead`, token: w.token })), companies: cos, engagements, contacts };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  const iso = (ago: number) => new Date(t0 - ago * DAY).toISOString();
  const billing = Object.fromEntries(WHO.flatMap((w) => (w.plan === "free" ? [] : [[w.id, w.plan === "trial" ? { trialStartedAt: iso(2), trialEndsAt: iso(-12) } : { proUntil: iso(-20), paidSince: iso(76), subscriptionId: "sub_made_up", interval: "month" }]])));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
    ledger: [], values: {}, unlocks: {}, verifications: {}, seen: {}, billing: { members: billing },
    profiles: Object.fromEntries(WHO.map((w) => [w.id, { onboarded: true, function: w.fn, icp: ICPS[w.icp] }])),
  }));
  return seed;
}
export const neverEnv = (dir: string): Record<string, string> => ({
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_ID_SECRET: "never-id-secret-made-up", RN_INTEL_SEED_KEY: Buffer.from("made-up-never-claim-key-00000001").toString("base64"),
  RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_SCHEDULER: "0", RN_DIGEST: "0", RN_UI3: "on", RN_UI2: "on", RN_FREE_COMPANY: "off", RN_PATHS: "on",
  RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_madeup_not_a_key", STRIPE_WEBHOOK_SECRET: "whsec_madeup", STRIPE_PRICE_MONTH: "price_madeup_month", STRIPE_PRICE_YEAR: "price_madeup_year",
  STRIPE_PRICE_CLOSE_MONTH: "price_madeup_close_month", STRIPE_PRICE_CLOSE_YEAR: "price_madeup_close_year", STRIPE_PRICE_TOPUP: "price_madeup_topup",
});
