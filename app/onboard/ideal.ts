/**
 * The answers "Answer the questions myself" and the pasted answer's check hold (AskApp.tsx), the pure parts, so
 * scripts/test-onboard-audit.mts reads them without a browser. A question nobody answered stays not answered.
 */
import { FUNCTIONS } from "@/lib/tableFields";
import { statedIcp } from "@/app/post/model";
import type { Me } from "@/lib/tableTypes";
import type { PastedIcp } from "@/lib/icpPaste";

/** The ideal client as these screens hold it: every field, nothing saved. */
export type IdealValue = Omit<PastedIcp, "found" | "before"> & { /** Null: not answered. []: Not sure. */ before: string[] | null };
export const EMPTY_IDEAL: IdealValue = { fn: null, title: null, industries: [], employees: [], countries: [], businessModel: [], motion: [], customerSize: [], dealSize: [], salesCycle: [], before: null };

/** The questions as they open: what the member already told Merlin (Settings, a claimed seat), and nothing else. */
export function idealFrom(me: Pick<Me, "function" | "icp" | "ideal" | "before">, seatFn: string | null): IdealValue {
  const icp = statedIcp(me);
  const had = Object.fromEntries((["industries", "employees", "countries", "businessModel", "motion", "customerSize", "dealSize", "salesCycle"] as const).map((k) => [k, [...(icp?.[k] ?? [])]]));
  const fn = seatFn ?? (me.function && FUNCTIONS.includes(me.function) ? me.function : null);
  return { ...EMPTY_IDEAL, ...had, fn, before: me.before && fn ? withoutOwn(me.before, fn) : (me.before ?? null) };
}

/** Who comes before, less the function they sell. It was their only pick: not answered, never "Not sure" for them. */
export const withoutOwn = (before: string[] | null, fn: string): string[] | null => (before?.includes(fn) ? (before.length > 1 ? before.filter((x) => x !== fn) : null) : before);
