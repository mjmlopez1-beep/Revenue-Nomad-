/**
 * The member's companies as the funnel reads them (lib/marketFunnel.ts): one set, the page's own (CoInfo), so Home's four
 * numbers, set-up's count and the network step's line are counted from the same records.
 */
import { coFitFacts, shown, type CoInfo } from "../model";
import { funnelOf, type Funnel, type FunnelCo } from "@/lib/marketFunnel";
import type { Me } from "@/lib/tableTypes";

export function funnelCos(infos: readonly CoInfo[], me: Pick<Me, "function" | "before">, signalIds: ReadonlySet<string>): FunnelCo[] {
  const fn = me.function && me.function !== "Other" ? me.function : null;
  const before = new Set(me.before ?? []);
  return infos.map((i) => {
    const seats = i.c.engagements ?? [];
    const fns = seats.filter((e) => !e.yours).map((e) => shown(e.cells.function));
    return {
      id: i.c.id,
      facts: coFitFacts(i.c),
      own: seats.some((e) => e.yours),
      hiredFn: !!fn && fns.includes(fn),
      hiredBefore: fns.some((f) => !!f && before.has(f)),
      signal: signalIds.has(i.c.id),
    };
  });
}

export function marketFunnel(infos: readonly CoInfo[], me: Pick<Me, "function" | "before" | "icp">, signalIds: ReadonlySet<string>, moveIds: readonly string[]): Funnel {
  return funnelOf(me.icp ?? null, funnelCos(infos, me, signalIds), moveIds);
}
