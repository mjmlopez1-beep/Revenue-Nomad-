/**
 * Which fractionals can open a door for the member (owner, Dec 23, 2026): the cards on top of Fractionals. Pure, so the
 * checks read it (scripts/test-commpages.mts).
 *
 * A card is a fractional who holds or held a seat at one of the member's targets, or at a company hiring now that fits
 * them. The ones there now come first, then the ones who were; a target before a company hiring now; on a tie, someone the
 * member is connected with, then the directory's own order. One card a person, one card a company, at most DOORS_MAX.
 *
 * A seat counts as "now" only when Merlin knows it is going (FractionalRec.seats now): a seat with no dates reads as past.
 * A seat at a company locked to the member carries no company id at all (lib/fractionals.ts wireSteps, owner decision
 * 2026-12-10), so it is never matched to a target here, and never named.
 */
import type { FractionalRec } from "@/lib/tableTypes";
import { frOrder, keyOf } from "../../../fractionalsModel";

export const DOORS_MAX = 3;
export interface Door<R extends FractionalRec = FractionalRec> {
  r: R;
  /** The company's public id. */
  co: string;
  kind: "target" | "hiring";
  now: boolean;
}
export interface DoorCtx {
  /** The companies the member is going after: open deals in the pipeline, and the ones they saved. */
  targets: ReadonlySet<string>;
  /** Companies hiring now for the member's expertise that fit their ideal client (lib/countRules.ts hiringNowTest). */
  hiring: ReadonlySet<string>;
  /** Members (public ids) the member muted: never put forward. */
  muted?: ReadonlySet<string>;
}
/** Someone the member can write to or invite: named, and with Message or Connect on their row. */
export const canReach = (r: FractionalRec) => !r.you && !r.locked && !!r.name && (!!r.memberId || !!r.invite);

export function doorsOf<R extends FractionalRec>(records: readonly R[], x: DoorCtx, max = DOORS_MAX): Door<R>[] {
  const all: Door<R>[] = [];
  for (const r of records) {
    if (!canReach(r) || (r.memberId && x.muted?.has(r.memberId))) continue;
    // Each company once a person: a seat there now wins over one that ended.
    const at = new Map<string, boolean>();
    for (const s of r.seats) if (s.co && (x.targets.has(s.co) || x.hiring.has(s.co))) at.set(s.co, at.get(s.co) || s.now);
    for (const [co, now] of at) all.push({ r, co, now, kind: x.targets.has(co) ? "target" : "hiring" });
  }
  all.sort(
    (a, b) =>
      Number(b.now) - Number(a.now) ||
      Number(b.kind === "target") - Number(a.kind === "target") ||
      Number(!!b.r.connected) - Number(!!a.r.connected) ||
      frOrder(a.r, b.r) ||
      a.co.localeCompare(b.co),
  );
  const out: Door<R>[] = [];
  const people = new Set<string>();
  const cos = new Set<string>();
  for (const d of all) {
    if (out.length >= max) break;
    if (people.has(keyOf(d.r)) || cos.has(d.co)) continue;
    people.add(keyOf(d.r));
    cos.add(d.co);
    out.push(d);
  }
  return out;
}

/** "3 fractionals can open doors for you." Counts the cards shown. */
export const doorsHead = (n: number): string => (n === 1 ? "1 fractional can open a door for you." : `${n} fractionals can open doors for you.`);
/** The same as one sentence under the page's name (RN_COMM3): the table's first group. */
export const doorsWant = (n: number): string => (n === 1 ? "1 fractional can open a door at a company you want." : `${n} fractionals can open doors at companies you want.`);
/** "Dana is at Halcyon Freight now." / "Maya worked at Brightline Health." A company the member can't name reads "a locked company". */
export const doorLine = (first: string, company: string | null, now: boolean): string => `${first} ${now ? "is" : "worked"} at ${company ?? "a locked company"}${now ? " now" : ""}.`;
/** "is at Halcyon Freight" / "worked at Halcyon Freight", on a row. */
export const seatWords = (company: string, now: boolean): string => `${now ? "is" : "worked"} at ${company}`;
/** "Fractional CFO" under a name in the way in reads "CFO". */
export const shortTitle = (title: string): string => title.replace(/^Fractional\s+/i, "");

/** Can anyone here get a card at all? Decided from the list alone, before the member's companies are in: when not, no place is held for one. */
export const mayHaveDoors = (records: readonly FractionalRec[]): boolean => records.some((r) => canReach(r) && r.seats.some((s) => !!s.co));

/** The list once the cards are in: people already on screen (`drawn`, in order) stay where they stand; the rest follow, without the ones on a card. */
export function rowsKept<R extends FractionalRec>(all: readonly R[], drawn: readonly string[], onCard: ReadonlySet<string>): R[] {
  const by = new Map(all.map((r) => [r.id, r]));
  const had = new Set(drawn);
  return [...drawn.flatMap((id) => by.get(id) ?? []), ...all.filter((r) => !had.has(r.id) && !onCard.has(r.id))];
}

/**
 * RN_COMM3's list, each person once: someone on a card (`onCard`) whose row (among the first `seen`) has been let go (`gone`)
 * gives their place to the next person not yet shown, so every other row stays where it stands. With nobody left to take the place,
 * their row stays. Under the first `seen` rows nobody on a card is listed.
 */
export function eachOnce<R extends { id: string }>(rows: readonly R[], seen: number, onCard: ReadonlySet<string>, gone: ReadonlySet<string>): R[] {
  const next = rows.slice(seen).filter((r) => !onCard.has(r.id));
  const first = rows.slice(0, seen).map((r) => (onCard.has(r.id) && gone.has(r.id) ? next.shift() ?? r : r));
  return [...first, ...next];
}
