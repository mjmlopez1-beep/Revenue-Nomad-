/**
 * The credit ledger as lines that are only ever added (RN_LEDGER_APPEND=1, off by default; lib/db/README.md "The ledger").
 *
 * What used to change or take away a line (Undo, a fact taken back, a waiting credit paid, two records merged) adds one that
 * names it (`of`) instead:
 *   reason "amend", gone   the line is taken away; the amendment carries its credits back, so the plain sum of every line's
 *                          `delta` is always the balance
 *   reason "amend", set    these fields of the line read so from now on (null: without it); 0 credits
 *   any other reason       this line stands in the place of the one it names (a waiting credit, 0 until now, paid)
 * `ledgerOf(s)` reads the lines as they stand with all of that applied: the very list the old way left, so every balance, count,
 * limit and line of a member's credit history is the same. Everything that reads lines asks it; s.ledger itself is for adding.
 *
 * The one exception is an account deleted for good: its lines go, amendments included.
 * Lines from before stay exactly as they are. Off, and never on for this state: lines change in place, as they always did. Once
 * a state holds an amendment it goes on adding, whatever the flag says: one way for one ledger. RN_LEDGER_APPEND=fold is the
 * way back, needed before an older release runs on the state (docs/RESTORE-RUNBOOK.md): foldLedger, once at the start.
 */
import { peek } from "./cow";
import type { LedgerEntry } from "./table";

/** Which line: its place when it was named, and what it says, should the place have moved (an account deleted since). `k`: which of several that said the very same then. */
export interface LineOf {
  i: number;
  at: string;
  reason: string;
  ref: string;
  k?: number;
}
type Fields = { [K in "ref" | "why" | "undone" | "back"]?: LedgerEntry[K] | null };
/** What is read of a line here. Callers keep their own fuller type of it. */
interface Line {
  memberId: string;
  reason: string;
  at: string;
  ref?: string;
  delta?: number;
}
interface Holder {
  ledger: LedgerEntry[];
}
export const appendOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_LEDGER_APPEND === "1";

interface Fold {
  n: number;
  /** By raw place: the line as it stands, or null (gone, replaced, or an amendment). */
  slots: (LedgerEntry | null)[] | null;
  view: readonly LedgerEntry[] | null;
}
const folds = new WeakMap<object, Fold>();
/** What a line reads as after an amendment, once: the same object whichever copy of the list is read, as an untouched line is. */
const amended = new WeakMap<LedgerEntry, WeakMap<LedgerEntry, LedgerEntry>>();
const same = (a: LedgerEntry, memberId: string, o: LineOf) => a.memberId === memberId && a.at === o.at && a.reason === o.reason && a.ref === o.ref;
function find(raw: readonly LedgerEntry[], memberId: string, o: LineOf, before: number): number {
  // The only one of its kind when it was named: where it was is enough. Of several, the place alone could be its twin's.
  if (o.k === undefined && o.i < before && same(raw[o.i], memberId, o)) return o.i;
  let k = 0;
  for (let i = 0; i < before; i++) if (same(raw[i], memberId, o) && k++ === (o.k ?? 0)) return i;
  return -1;
}
function foldOf(raw: readonly LedgerEntry[]): Fold {
  let f = folds.get(raw);
  if (!f || f.n > raw.length) folds.set(raw, (f = { n: 0, slots: null, view: null }));
  if (f.n === raw.length) return f;
  f.view = null;
  for (let i = f.n; i < raw.length; i++) {
    // A line the change under way has looked at is a draft of it here, and itself once saved (lib/cow.ts): one object either way.
    const l = f.slots ? peek(raw[i]) : raw[i];
    if (!l.of) {
      f.slots?.push(l);
      continue;
    }
    const slots = (f.slots ??= raw.slice(0, i).map(peek));
    const t = find(raw, l.memberId, l.of, i);
    const was = t < 0 ? null : slots[t];
    if (l.reason !== "amend") {
      if (t >= 0) slots[t] = null;
      slots.push(l);
      continue;
    }
    if (was && l.gone) slots[t] = null;
    else if (was && l.set) {
      const by = amended.get(was) ?? new WeakMap<LedgerEntry, LedgerEntry>();
      amended.set(was, by);
      let as = by.get(l);
      if (!as) {
        const now = { ...was } as Record<string, unknown>;
        for (const [k, v] of Object.entries(l.set)) if (v === null) delete now[k];
        else now[k] = v;
        by.set(l, (as = now as unknown as LedgerEntry));
      }
      slots[t] = as;
    }
    slots.push(null);
  }
  f.n = raw.length;
  return f;
}
/** The lines as they stand, oldest first. Read only. */
export function ledgerOf<L extends Line>(s: { ledger?: L[] }): readonly L[] {
  const raw = peek(s.ledger) as unknown as LedgerEntry[] | undefined;
  if (!raw?.length) return (raw ?? []) as unknown as L[];
  const f = foldOf(raw);
  return (f.slots ? (f.view ??= f.slots.filter((l): l is LedgerEntry => l !== null)) : raw) as unknown as L[];
}
/** This state's lines are only added to. */
const adding = (s: Holder): boolean => appendOn() || foldOf(peek(s.ledger)).slots !== null;

/** RN_LEDGER_APPEND=fold: the lines as they stand become the list itself, with no amendment left. Returns how many lines went (0: nothing to do). */
export const foldOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_LEDGER_APPEND === "fold";
export function foldLedger(s: Holder): number {
  const raw = peek(s.ledger);
  if (!foldOf(raw).slots) return 0;
  const lines = ledgerOf(s).map(({ of: _of, ...l }) => l);
  s.ledger = lines;
  return raw.length - lines.length;
}

/** Where a line of ledgerOf(s) is in the raw list. */
function placeOf(s: Holder, line: LedgerEntry): number {
  const raw = peek(s.ledger);
  const i = (foldOf(raw).slots ?? raw).indexOf(line);
  if (i < 0) throw new Error("ledger: the line is not in the ledger as it stands");
  return i;
}
function nameOf(raw: readonly LedgerEntry[], i: number): LineOf {
  const l = raw[i];
  const o: LineOf = { i, at: l.at, reason: l.reason, ref: l.ref };
  let k = 0;
  let n = 0;
  for (let j = 0; j < raw.length; j++) if (same(raw[j], l.memberId, o)) {
    if (j < i) k++;
    n++;
  }
  return n > 1 ? { ...o, k } : o;
}
/** Change fields of a line that stands (one ledgerOf gave). */
export function amendLine<L extends Line>(state: { ledger: L[] }, of: L, set: Fields, now: string): void {
  const s = state as unknown as Holder;
  const line = of as unknown as LedgerEntry;
  const i = placeOf(s, line);
  if (adding(s)) return void s.ledger.push({ memberId: line.memberId, delta: 0, reason: "amend", ref: line.ref, at: now, of: nameOf(peek(s.ledger), i), set });
  const l = s.ledger[i] as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(set)) if (v === null) delete l[k];
  else l[k] = v;
}
/** Take lines that stand away, as if they had never been. */
export function dropLines(s: Holder, lines: readonly LedgerEntry[], now: string): void {
  const at = lines.map((l) => placeOf(s, l));
  if (adding(s)) lines.forEach((l, j) => s.ledger.push({ memberId: l.memberId, delta: -l.delta || 0, reason: "amend", ref: l.ref, at: now, of: nameOf(peek(s.ledger), at[j]), gone: true }));
  else for (const i of at.sort((a, b) => b - a)) s.ledger.splice(i, 1);
}
/** Pay a line that stands at 0: it goes, and the same line stands at the end with its credits, dated now. */
export function payLine(s: Holder, line: LedgerEntry, delta: number, now: string): void {
  const i = placeOf(s, line);
  const { why: _why, of: _of, ...row } = line;
  if (adding(s)) return void s.ledger.push({ ...row, delta, at: now, of: nameOf(peek(s.ledger), i) });
  s.ledger.splice(i, 1);
  s.ledger.push({ ...row, delta, at: now });
}

/**
 * Whether `b` is `a` with lines added and nothing else, an account deleted for good aside: all of its lines go, or none.
 * Compared by identity: a committed line never changes in place (lib/cow.ts).
 */
export function onlyAdded(a: readonly LedgerEntry[], b: readonly LedgerEntry[]): boolean {
  let j = 0;
  const gone = new Set<string>();
  const kept = new Set<string>();
  for (const l of a) {
    if (b[j] === l) j++, kept.add(l.memberId);
    else gone.add(l.memberId);
  }
  for (const id of gone) if (kept.has(id)) return false;
  return true;
}
