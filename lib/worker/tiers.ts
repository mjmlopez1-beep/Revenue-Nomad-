/**
 * How often each company is read again, by how much it matters to members now (owner, Dec 18, 2026). Pure.
 *
 *   Tier 1, daily          companies a member follows, has in their pipeline or on a pod's board
 *   Tier 2, every 3-7 days strong ideal-client matches for active members (on their Crystal Ball in the last
 *                          14 days, or fitting their ideal client as Crystal Ball reads it), a member active in 30 days
 *   Tier 3, every 14 days  known fractional buyers: a fractional seat on file
 *   Tier 4, every 30-60    an open role, or something a member did there (a fact, a seat, an unlock)
 *   Tier 5, every 90 days  every other company
 *
 * A company's tier is the best any member gives it, worked out once for everybody (lib/table.ts companyTiers), and
 * it is read once for everybody: one read of a company serves every member. Each field keeps its own clock
 * (FIELD_DAYS): leadership pages follow the tiers as set; an About text changes slowly, so it is read at most once a
 * week even in tier 1. A read that failed or found nothing is tried again on the same clock, never sooner than
 * RETRY_FLOOR_DAYS and never later than the field's old retry (30 days).
 *
 * Behind RN_TIERS=1: off, both jobs keep their old fixed clocks (leaders 75 days found, 30 days otherwise; About 90
 * days, 30 days for a retry) and their old order.
 */

export type Tier = 1 | 2 | 3 | 4 | 5;
export const TIERS: readonly Tier[] = [1, 2, 3, 4, 5];

export const TIER_WORDS: Record<Tier, string> = {
  1: "Followed, in a pipeline or on a pod board",
  2: "Strong ideal-client match for an active member",
  3: "Known fractional buyer",
  4: "Open role or member activity",
  5: "Everything else",
};

export type TierField = "leaders" | "about";

/** Days between reads of each field, by tier. */
export const FIELD_DAYS: Record<TierField, Record<Tier, number>> = {
  leaders: { 1: 1, 2: 5, 3: 14, 4: 45, 5: 90 },
  about: { 1: 7, 2: 7, 3: 14, 4: 45, 5: 90 },
};
export const RETRY_FLOOR_DAYS = 3;
export const RETRY_CEIL_DAYS = 30;

/** A member counts as active when seen in this many days. */
export const ACTIVE_DAYS = 30;
/** Crystal Ball days that make a company a tier 2 match. */
export const CRYSTAL_DAYS = 14;

export const tiersOn = (env: Record<string, string | undefined> = process.env) => /^(1|on|true|yes)$/i.test(env.RN_TIERS ?? "");

/** Days until a field is read again: `found` when the last read got it, else a retry. */
export function refreshDays(field: TierField, tier: Tier, found: boolean): number {
  const d = FIELD_DAYS[field][tier];
  return found ? d : Math.min(RETRY_CEIL_DAYS, Math.max(RETRY_FLOOR_DAYS, d));
}

/** Pick the order: tier first (1 before 5), then the order the items came in. Stable. */
export function byTier<T>(items: readonly T[], tierOf: (x: T) => Tier): T[] {
  return items.map((x, i) => ({ x, i, t: tierOf(x) })).sort((a, b) => a.t - b.t || a.i - b.i).map((y) => y.x);
}

/** How many of `items` fall in each tier. */
export function tierCounts<T>(items: readonly T[], tierOf: (x: T) => Tier): Record<Tier, number> {
  const out: Record<Tier, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const x of items) out[tierOf(x)]++;
  return out;
}
