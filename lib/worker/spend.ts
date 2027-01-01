/**
 * Spend brakes for paid calls (owner, Dec 18, 2026). Pure: the month's spend comes in, the brake comes out.
 *
 * The month's budget is for all of Merlin's infrastructure (RN_SPEND_BUDGET_USD, $75 by default). The fixed part of
 * it (hosting, RN_SPEND_BASE_USD, $0 by default) counts as spent from the first of the month; paid calls (Firecrawl is
 * the one paid source today, priced at RN_FIRECRAWL_USD_PER_CREDIT a credit) add to it as they happen.
 *
 *   under 70%   nothing held back
 *   70%         flagged: said in the log once a day and on Data operations
 *   85%         low-priority paid work is skipped (tiers 4 and 5, backfills)
 *   95%         discretionary paid work is skipped too (tiers 2 and 3, admin runs such as starter emails)
 *   100%        every paid enrichment stops, tier 1 too
 *
 * Free work (reading a company's own website, SEC filings) is never braked: it costs no money per call.
 */

export type SpendPriority = "core" | "discretionary" | "low";
export type BrakeLevel = "ok" | "flag" | "low" | "discretionary" | "stop";

export const BRAKE_AT: Record<Exclude<BrakeLevel, "ok">, number> = { flag: 0.7, low: 0.85, discretionary: 0.95, stop: 1 };

type Env = Record<string, string | undefined>;
const money = (v: string | undefined, dflt: number) => {
  const n = Number(v);
  return v !== undefined && v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : dflt;
};

export interface SpendConfig {
  budgetUsd: number;
  baseUsd: number;
  usdPerCredit: number;
}
export const spendConfig = (env: Env = process.env): SpendConfig => ({
  budgetUsd: money(env.RN_SPEND_BUDGET_USD, 75),
  baseUsd: money(env.RN_SPEND_BASE_USD, 0),
  usdPerCredit: money(env.RN_FIRECRAWL_USD_PER_CREDIT, 0.001),
});

/** The price of `credits` Firecrawl credits in US dollars. */
export const usdOfCredits = (credits: number, env: Env = process.env) => Math.max(0, credits) * spendConfig(env).usdPerCredit;

/** The UTC month a time falls in ("2026-12"). */
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);

/** The brake for a month that has spent `paidUsd` on paid calls. */
export function brakeOf(paidUsd: number, cfg: SpendConfig): { level: BrakeLevel; usedUsd: number; share: number } {
  const usedUsd = cfg.baseUsd + Math.max(0, paidUsd);
  const share = cfg.budgetUsd > 0 ? usedUsd / cfg.budgetUsd : usedUsd > 0 ? Infinity : 0;
  const level: BrakeLevel = share >= BRAKE_AT.stop ? "stop" : share >= BRAKE_AT.discretionary ? "discretionary" : share >= BRAKE_AT.low ? "low" : share >= BRAKE_AT.flag ? "flag" : "ok";
  return { level, usedUsd, share };
}

/** Whether paid work of this priority may go on under this brake. */
export function paidAllowed(priority: SpendPriority, level: BrakeLevel): boolean {
  if (level === "stop") return false;
  if (level === "discretionary") return priority === "core";
  if (level === "low") return priority !== "low";
  return true;
}

/** The priority of paid work for a company in this tier (lib/worker/tiers.ts). */
export const priorityOfTier = (tier: number): SpendPriority => (tier <= 1 ? "core" : tier <= 3 ? "discretionary" : "low");
