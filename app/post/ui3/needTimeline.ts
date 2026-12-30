/**
 * The company page's Need over time, as pure data (scripts/test-leader-honest.mts checks it with no browser): who leads
 * the member's function, drawn honestly, and where each marker sits.
 *
 *   Leader no longer listed   an event: a leader read on their team page, missing from a later read of the same page
 *                             (Crystal Ball's departure, both reads on file). A dot on the later read's day.
 *   No leader listed          a state: their team page, as Merlin last read it, lists nobody in the function. A square on
 *                             that read's day, never a dot. Left out when that read is the departure's own read: one
 *                             observation is one marker.
 *
 * Crystal Ball's gap signal is never drawn as an event of its own: a gap is a state (the square above).
 * Markers close together are spread apart (spreadX) so no two sit on each other.
 */
import { dayWords, type LeaderStatus } from "@/lib/read/leaderStatus";
import { dayAt } from "@/lib/localDay";

export interface TlEvent {
  /** YYYY-MM-DD. */
  at: string;
  /** What happened, short: "Ops leader no longer listed". */
  t: string;
  /** Where it comes from, for the tooltip. */
  s: string;
  hot: boolean;
  /** A state seen on a read (drawn as a square), not an event (a dot). */
  state?: true;
}

const SHORT: Record<string, string> = { Operations: "Ops", Technology: "Tech" };
/** The function as a marker names it: "Ops", "Sales", "RevOps". */
const fnShort = (fn: string | null | undefined) => (fn && fn !== "Other" && fn !== "Executive" ? SHORT[fn] ?? fn : null);
/** Inside a sentence: "ops", "sales", but "RevOps" and "AI GTM" keep their capitals. */
const fnMid = (w: string) => (w.split(" ").every((x) => /^[A-Z][a-z]+$/.test(x)) ? w.toLowerCase() : w);
const MAX_LABEL = 30;

/** "Ops leader no longer listed" (a long function reads "Leader no longer listed"). */
export function goneLabel(fn: string | null | undefined): string {
  const w = fnShort(fn);
  const t = w ? `${w} leader no longer listed` : "Leader no longer listed";
  return t.length > MAX_LABEL ? "Leader no longer listed" : t;
}
/** "No ops leader listed" (a long function reads "No leader listed"). */
export function noneLabel(fn: string | null | undefined): string {
  const w = fnShort(fn);
  const t = w ? `No ${fnMid(w)} leader listed` : "No leader listed";
  return t.length > MAX_LABEL ? "No leader listed" : t;
}

/**
 * The leadership markers: each departure Crystal Ball has (an event), and the state their team page showed when Merlin
 * last read it (when it lists nobody), unless that read is a departure's own read. Never one observation twice.
 */
export function leaderMarkers(
  sigs: readonly { kind: string; line: string; at?: string | null }[],
  lead: LeaderStatus | null,
  fn: string | null,
  now: number,
): Omit<TlEvent, "hot">[] {
  const out: Omit<TlEvent, "hot">[] = [];
  const days = new Set<string>();
  for (const g of sigs) {
    if (g.kind !== "departure" || !g.at) continue;
    const at = dayAt(g.at);
    if (days.has(at)) continue;
    days.add(at);
    out.push({ at, t: goneLabel(fn), s: `${g.line.split(" · ")[0]} · from their team page, read ${dayWords(at, now)}` });
  }
  const p = lead?.state === "none" ? lead.page : undefined;
  if (p && !p.miss) {
    const at = dayAt(p.at);
    if (!days.has(at)) out.push({ at, t: noneLabel(fn), s: `${lead!.line} · from their team page`, state: true });
  }
  return out;
}

/**
 * Positions along the line, in order, spread so neighbours are at least `gap` apart and all stay within [lo, hi]. Each
 * keeps its place where it has room; a crowd is pushed right, then back left from the end.
 */
export function spreadX(xs: readonly number[], lo: number, hi: number, gap: number): number[] {
  const out = xs.map((x) => Math.min(hi, Math.max(lo, x)));
  for (let k = 1; k < out.length; k++) if (out[k] - out[k - 1] < gap) out[k] = out[k - 1] + gap;
  if (out.length && out[out.length - 1] > hi) {
    out[out.length - 1] = hi;
    for (let k = out.length - 2; k >= 0; k--) if (out[k + 1] - out[k] < gap) out[k] = out[k + 1] - gap;
  }
  return out.map((x) => Math.max(lo, x));
}
