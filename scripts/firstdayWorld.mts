/**
 * The made-up world of scripts/homeLoopWorld.mts, with its members back at the start of set-up: no profile, no pipeline, no plan
 * they ever had, no contacts. For the checks and the pictures of the first day (RN_FIRSTDAY, lib/firstday.ts).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ID, writeWorld, type Who } from "./homeLoopWorld.mts";

export const FRESH: Who[] = ["NEW", "LONG", "CAL", "FREE", "TRIAL", "CALM", "DAY1", "AWAY"];
/** FREE had a trial once, so none waits for them. CALM has 2 credits left. TRIAL and AWAY are in a trial and on Pro already. */
export function writeFirstday(dir: string, edit?: (s: any, seed: any) => void): void {
  writeWorld(dir);
  const file = path.join(dir, "intel.json");
  const seedFile = path.join(dir, "intel-seed.json");
  const s = JSON.parse(readFileSync(file, "utf8"));
  const seed = JSON.parse(readFileSync(seedFile, "utf8"));
  for (const k of FRESH) {
    for (const part of ["profiles", "pipeline", "paths", "network"]) delete s[part]?.[ID[k]];
    if (!["FREE", "TRIAL", "AWAY"].includes(k)) delete s.billing.members[ID[k]];
  }
  s.ledger.push({ memberId: ID.CALM, delta: -23, reason: "adjust", ref: "made-up", at: new Date(Date.now() - 9 * 86_400_000).toISOString() });
  edit?.(s, seed);
  writeFileSync(file, JSON.stringify(s));
  writeFileSync(seedFile, JSON.stringify(seed));
}

/** The names of the pictures, all made up. Each stands for one of the world's own, so the rules under them are the same. */
const NAMES: [string, string][] = [
  ["Northwind Labs", "Birchwell Software"], ["northwindlabs.example", "birchwellsoftware.example"], ["Brightline Health", "Coppervale Health"], ["Cobalt Robotics", "Kestrel Bio"], ["Fernhill Data", "Dunmere Freight"], ["Mapleton Cloud", "Larkfield Energy"],
  ["Halcyon Freight", "Alderbrook Labs"], ["Ashgrove Works", "Norwood Dental"], ["Tidewater Apps", "Millbrook AI"], ["Ana Reyesmade", "Renee Oduya"], ["Sana Khoury", "Dana Oduya"],
  ["Tom Marshmade", "Dana Whitfield"], ["Ivo Brandmade", "Marcus Bell"], ["Avery Loopmade", "Vera Tran"], ["Robin Loopmade", "Vera Tran"], ["Jordan Loopmade", "Vera Tran"], ["Sky Loopmade", "Vera Tran"],
];
/**
 * The browser's world (scripts/test-first-day-walk.mts): each company its own industry, place and someone who decides at two of them,
 * and enough people with a rate in Sales for a figure. `quiet`: no open role and no news anywhere.
 */
export function writePictures(dir: string, quiet = false): void {
  writeFirstday(dir, (s, seed) => {
    // Theirs to see again: the other world has them put away.
    delete s.moves?.[ID.CALM];
    const place: Record<string, [string, string, string]> = { c_lpnorthwind: ["SaaS", "51-200", "Denver, CO"], c_lpbrightline: ["SaaS", "51-200", "Austin, TX"], c_lpcobaltrob: ["SaaS", "11-50", "Columbus, OH"], c_lpfernhill: ["SaaS", "51-200", "Atlanta, GA"], c_lpmapleton: ["SaaS", "51-200", "Provo, UT"] };
    for (const c of seed.companies) if (place[c.id]) [c.fields.industry, c.fields.employees, c.fields.hq] = place[c.id];
    const rates = [4000, 5000, 5000, 6000, 6500, 7000, 7000, 8000, 9000, 9000, 10000, 12000];
    rates.forEach((r, k) =>
      seed.engagements.push({ id: `e_fdrate${k}`, companyId: ["c_lptidewater", "c_lpashgrove", "c_lpporthaven", "c_lpoakhaven"][k % 4], verified: true, fields: { source: "Published engagement", operator: `Rate Holdermade${"abcdefghijkl"[k]}`, role: "Fractional VP Sales", function: "Sales", type: "Fractional", status: "Ended", start: "2024-01", end: "2024-12", rate: `$${r.toLocaleString("en-US")}`, ratePer: "Monthly" } }),
    );
    if (!quiet) return;
    seed.engagements = seed.engagements.filter((e: any) => e.fields.status !== "Open role");
    s.scan.roles = {};
  });
  for (const f of ["intel.json", "intel-seed.json"].map((x) => path.join(dir, x))) writeFileSync(f, NAMES.reduce((t, [a, b]) => t.replaceAll(a, b), readFileSync(f, "utf8")));
}
