/**
 * Beside a one-to-one conversation, and in a pod of one: which companies a person opens for the member, and who to invite first.
 * Pure (scripts/test-msg2.mts). Everything is read from the Fractionals directory the member already has: a seat at a company
 * locked to them carries no company at all, and a person who is hidden or stays out of the directory is not in it. Nothing here
 * comes from anybody's Google contacts.
 */
import type { FractionalRec } from "@/lib/tableTypes";
import { frOrder, keyOf } from "../../fractionalsModel";
import { canReach, doorsOf, type DoorCtx } from "../../ui3/work/community/doors";

export interface OpensRow {
  co: string;
  now: boolean;
  tag: "target" | "hiring";
}
/** Companies they hold or held a seat at, that the member wants or that hire now, without the ones the member worked at. */
export function opensFor(rec: FractionalRec | null, mine: FractionalRec | null, x: DoorCtx, max = 4): OpensRow[] {
  if (!rec || !canReach(rec) || (rec.memberId && x.muted?.has(rec.memberId))) return [];
  const own = new Set((mine?.seats ?? []).flatMap((s) => (s.co ? [s.co] : [])));
  const at = new Map<string, boolean>();
  for (const s of rec.seats) if (s.co && !own.has(s.co) && (x.targets.has(s.co) || x.hiring.has(s.co))) at.set(s.co, at.get(s.co) || s.now);
  return [...at]
    .map(([co, now]) => ({ co, now, tag: x.targets.has(co) ? ("target" as const) : ("hiring" as const) }))
    .sort((a, b) => Number(b.now) - Number(a.now) || Number(b.tag === "target") - Number(a.tag === "target"))
    .slice(0, max);
}
/** Companies where both hold or held a seat. */
export function bothAt(rec: FractionalRec | null, mine: FractionalRec | null, max = 4): string[] {
  if (!rec || rec.locked || rec.you) return [];
  const own = new Set((mine?.seats ?? []).flatMap((s) => (s.co ? [s.co] : [])));
  return [...new Set(rec.seats.flatMap((s) => (s.co && own.has(s.co) ? [s.co] : [])))].slice(0, max);
}

export interface Fit {
  r: FractionalRec;
  why: { is: "at"; co: string; now: boolean; tag: "target" | "hiring" } | { is: "fits" };
}
/** Who fits a pod of one: people on Merlin at the member's targets first, then at companies hiring now, then with the same kind of clients. */
export function fitsPod(records: readonly FractionalRec[], x: DoorCtx, max = 4): Fit[] {
  const can = records.filter((r) => r.onMerlin && r.memberId && canReach(r) && !x.muted?.has(r.memberId));
  const out: Fit[] = doorsOf(can, x, max).map((d) => ({ r: d.r, why: { is: "at", co: d.co, now: d.now, tag: d.kind } }));
  const had = new Set(out.map((f) => keyOf(f.r)));
  for (const r of can.filter((r) => r.fits && !had.has(keyOf(r))).sort(frOrder)) {
    if (out.length >= max) break;
    out.push({ r, why: { is: "fits" } });
  }
  return out;
}
/** "Works at Larkfield Energy, your target". Null when the company can't be named to the member. */
export const fitWords = (f: Fit, name: (co: string) => string | null): string | null => {
  if (f.why.is === "fits") return "Works with your kind of company";
  const n = name(f.why.co);
  return n ? `${f.why.now ? "Works" : "Worked"} at ${n}, ${f.why.tag === "target" ? "your target" : "hiring now"}` : null;
};
