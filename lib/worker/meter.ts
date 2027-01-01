/**
 * What one job run used: pages fetched and paid calls, counted where they happen (lib/about/fetch.ts getOnce, the SEC
 * fetcher, the Firecrawl provider) and given to the run they happen in. Each run counts inside its own context
 * (AsyncLocalStorage), so two runs going at once never mix their counts. Pure: no state, nothing written.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export interface RunMeter {
  /** The run this meter counts for (lib/worker/runs.ts), when it is one. */
  runId?: string;
  /** Items by tier the run took (lib/worker/tiers.ts). */
  tiers?: Record<string, number>;
  pages: number;
  paidCalls: number;
  /** The paid provider's own units (Firecrawl credits). */
  paidCredits: number;
  paidUsd: number;
}
export const emptyMeter = (): RunMeter => ({ pages: 0, paidCalls: 0, paidCredits: 0, paidUsd: 0 });

const g = globalThis as { __merlinMeter?: AsyncLocalStorage<RunMeter>; __merlinMeterTotals?: RunMeter };
const als = (g.__merlinMeter ??= new AsyncLocalStorage<RunMeter>());
/** Everything this process counted since it started, run or not. */
export const meterTotals: RunMeter = (g.__merlinMeterTotals ??= emptyMeter());

/** Run `fn` with `m` counting what it uses. */
export const withMeter = <T>(m: RunMeter, fn: () => Promise<T>): Promise<T> => als.run(m, fn);
/** The meter of the run this code is part of, or null. */
export const currentMeter = (): RunMeter | null => als.getStore() ?? null;

/** The run in hand took these items, by tier. */
export function noteTiers(counts: Record<string, number>): void {
  const m = als.getStore();
  if (m) m.tiers = { ...counts };
}

/** One page (any HTTP request a crawler makes) fetched. */
export function notePage(n = 1): void {
  meterTotals.pages += n;
  const m = als.getStore();
  if (m) m.pages += n;
}

/** One paid call, with the provider's units and their price in US dollars. */
export function notePaid(credits: number, usd: number): void {
  for (const m of [meterTotals, als.getStore()]) {
    if (!m) continue;
    m.paidCalls++;
    m.paidCredits += credits;
    m.paidUsd += usd;
  }
}
