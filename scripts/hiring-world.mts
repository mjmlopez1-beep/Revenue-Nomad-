/**
 * The made-up world for Hiring now's checks and bench (scripts/perf-world.mts), with a quarter of its open roles first
 * seen two days ago so New this week has rows. Every company, member and role is made up.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { makeWorld } from "./perf-world.mts";

export function makeHiringWorld(opts: { companies?: number } = {}) {
  const W = makeWorld({ companies: opts.companies });
  const env0 = W.env("http://127.0.0.1:1");
  const seed = JSON.parse(readFileSync(env0.RN_INTEL_SEED, "utf8"));
  const file = path.join(env0.RN_DATA_DIR, "intel.json");
  const state = JSON.parse(readFileSync(file, "utf8"));
  const recent = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const roles: Record<string, unknown> = {};
  seed.engagements
    .filter((e: { fields: Record<string, string> }) => e.fields.source === "Demand scan" && (e.fields.status ?? "Open role") === "Open role")
    .forEach((e: { id: string; companyId: string; fields: Record<string, string> }, n: number) => {
      if (n % 4 === 0) roles[`seed:${e.id}`] = { engagementId: e.id, companyId: e.companyId, firstSeen: recent, lastSeen: recent, closedAt: null, url: e.fields.posting ?? "", source: "seed" };
    });
  state.scan = { lastRunAt: null, sources: [], roles };
  // The Free members (every third who signs in) had their trial already, so a visit never starts one.
  const DAY = 86_400_000;
  W.ACTIVE.forEach((m, i) => {
    if (i % 3 === 0) state.billing.members[m.id] = { trialStartedAt: new Date(Date.now() - 30 * DAY).toISOString(), trialEndsAt: new Date(Date.now() - 16 * DAY).toISOString() };
  });
  writeFileSync(file, JSON.stringify(state));
  return W;
}
