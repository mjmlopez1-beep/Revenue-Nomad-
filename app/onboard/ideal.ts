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

/** A pasted answer over what is saved: a question it did not answer keeps the answer the member gave before. */
export function pastedOver(saved: IdealValue, { found, ...said }: PastedIcp): IdealValue {
  const out = { ...saved, ...Object.fromEntries(found.map((k) => [k, said[k]])) } as IdealValue;
  return { ...out, before: out.fn ? withoutOwn(out.before, out.fn) : out.before };
}

type Before = { before?: string[] | null };
type KeptAnswers = { ideal?: Before; picks?: Before; beforeSaid?: { ideal: boolean; picks: boolean } };
/**
 * Set-up as it is kept on this device. A `before` nobody answered is kept as [], or left off, the way every release reads it, and
 * `beforeSaid` says which [] is a "Not sure".
 */
export const keepAnswers = <T extends KeptAnswers>(k: T): T => ({
  ...k,
  ...(k.ideal ? { ideal: { ...k.ideal, before: k.ideal.before ?? [] } } : {}),
  ...(k.picks ? { picks: { ...k.picks, before: k.picks.before ?? undefined } } : {}),
  beforeSaid: { ideal: !!k.ideal?.before, picks: !!k.picks?.before },
});
/** The same, read back. A [] with no word on it, from an earlier release, was not answered: nobody can tell it from a "Not sure". */
export const readAnswers = <T extends KeptAnswers>(k: T): T => ({
  ...k,
  ...(k.ideal ? { ideal: { ...k.ideal, before: k.ideal.before?.length || k.beforeSaid?.ideal ? (k.ideal.before ?? null) : null } } : {}),
  ...(k.picks ? { picks: { ...k.picks, before: k.picks.before?.length || k.beforeSaid?.picks ? (k.picks.before ?? undefined) : undefined } } : {}),
});

/** Who comes before, less the function they sell. It was their only pick: not answered, never "Not sure" for them. */
export const withoutOwn = (before: string[] | null, fn: string): string[] | null => (before?.includes(fn) ? (before.length > 1 ? before.filter((x) => x !== fn) : null) : before);
