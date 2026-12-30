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
