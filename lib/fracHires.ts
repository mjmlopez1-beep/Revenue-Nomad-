/**
 * A confirmed fractional hire (owner, Dec 31, 2026): a seat on the company's record, as this viewer has it, whose kind says
 * Fractional and that really started. Not one: an open role, a posting nobody is named in, a service a firm named, a full-time
 * seat, a seat with no kind, one that waits to be confirmed, one with nothing to say it started, and any seat at a firm that
 * places fractionals. Interim, Advisory and Project are kinds of their own, never a fractional hire.
 *
 * Stricter than Friendly (lib/table.ts friendliness), which scores the company and counts all of those kinds and a seat with
 * none: the two numbers can differ. Pure.
 */
import type { CompanyRec, EngagementRec } from "./tableTypes";
import { isFirm, isHire, shown } from "@/app/post/model";
import { startMs, monthsAgo } from "./hired";

export const HIRE_KINDS = ["Fractional", "Interim", "Advisory", "Project"] as const;
export type HireKind = (typeof HIRE_KINDS)[number];

export interface HiresOf {
  n: number;
  /** Most first, then by name. */
  fns: string[];
  /** The month the last one started (YYYY-MM; a year alone stays one), null when no start is on file. */
  last: string | null;
}
const NONE: HiresOf = { n: 0, fns: [], last: null };

/** The kind of a seat that really started, else null. */
export function hireKind(e: EngagementRec, nowMs = Date.now()): HireKind | null {
  if (!isHire(e) || e.unconfirmed || e.pending) return null;
  const kind = HIRE_KINDS.find((k) => k === shown(e.cells.type));
  if (!kind) return null;
  const start = shown(e.cells.start);
  const at = startMs(start);
  // A year alone reads as its December, so this year's has started.
  if (Number.isFinite(at)) return at <= nowMs || start?.trim() === String(new Date(nowMs).getUTCFullYear()) ? kind : null;
  const status = shown(e.cells.status);
  return status === "Active" || status === "Ended" ? kind : null;
}

/** The company's hires, each kind apart. `Fractional` is the confirmed fractional hire. */
export function hiresOf(c: CompanyRec, nowMs = Date.now()): Record<HireKind, HiresOf> {
  const out = Object.fromEntries(HIRE_KINDS.map((k) => [k, NONE])) as Record<HireKind, HiresOf>;
  if (isFirm(c)) return out;
  for (const kind of HIRE_KINDS) {
    const seats = c.engagements.filter((e) => hireKind(e, nowMs) === kind);
    if (!seats.length) continue;
    const by = new Map<string, number>();
    for (const e of seats) ((f) => f && by.set(f, (by.get(f) ?? 0) + 1))(shown(e.cells.function));
    const starts = seats.flatMap((e) => shown(e.cells.start)?.trim() ?? []).filter((x) => Number.isFinite(startMs(x)));
    out[kind] = { n: seats.length, fns: [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f]) => f), last: starts.sort((a, b) => startMs(b) - startMs(a))[0] ?? null };
  }
  return out;
}

const read = new WeakMap<CompanyRec, { hour: number; h: HiresOf }>();
/** The confirmed fractional hires alone, worked out once an hour a record (a seat that starts next month is none yet). */
export function fracHires(c: CompanyRec, nowMs = Date.now()): HiresOf {
  const hour = Math.floor(nowMs / 3_600_000);
  const was = read.get(c);
  if (was?.hour === hour) return was.h;
  const h = c.engagements.length ? hiresOf(c, nowMs).Fractional : NONE;
  read.set(c, { hour, h });
  return h;
}

/** The filter: a hire of one of `kinds` (a fractional one when none is said), in one of `fns` (any), started in the last `months` (any time), all of the same seat. */
export function hiredLike(c: CompanyRec, ask: { kinds?: readonly HireKind[]; fns?: readonly string[]; months?: number } = {}, nowMs = Date.now()): boolean {
  if (isFirm(c)) return false;
  const kinds = ask.kinds?.length ? ask.kinds : (["Fractional"] as const);
  return c.engagements.some((e) => {
    const k = hireKind(e, nowMs);
    if (!k || !kinds.includes(k as never) || (ask.fns?.length && !ask.fns.includes(shown(e.cells.function) ?? ""))) return false;
    return !ask.months || ((x) => Number.isFinite(x) && monthsAgo(new Date(x).toISOString().slice(0, 7), nowMs) <= ask.months!)(startMs(shown(e.cells.start)));
  });
}
