/**
 * The kind of help a sign points to (owner, Dec 31, 2026): project, interim and advisory work count as much as a fractional seat.
 * A value with its reason, never words: it is shown nowhere yet, and never names a project or a price. A guess is no fact. Null: unclear.
 * One rule for RN_NEED (lib/radar/match.ts) and for the companies Merlin finds itself. Pure.
 */
import type { FnKnow } from "./leaders/types";
import type { RawSignal } from "./radar/signals";

export type HelpKind = "fractional" | "interim" | "project" | "advisory";
/** joined: two companies came together · systems: a systems move · new-leader: a leader started · first-team: a first team being hired · left-open: a leader left, nobody in the seat · raised-no-leader: money in, nobody in the seat. */
export type HelpWhy = "joined" | "systems" | "new-leader" | "first-team" | "left-open" | "raised-no-leader";
export interface Help {
  kinds: readonly HelpKind[];
  why: HelpWhy;
}
/** A change makes work for this many days. */
export const WORK_DAYS = 90;
const DAY = 86_400_000;
/** The functions that two companies coming together makes work in. */
const JOIN_FNS: ReadonlySet<string> = new Set(["RevOps", "Finance", "Operations", "Sales", "Marketing", "People"]);

type Sig = Pick<RawSignal, "kind" | "fn" | "at" | "happened" | "w" | "build" | "team" | "arrived" | "ongoing">;
/** The day of the change (YYYY-MM-DD). */
export const changeDay = (sig: Pick<RawSignal, "at" | "happened">): string => (sig.happened ?? sig.at).slice(0, 10);

/** A dated change that makes work in this function whoever leads it, or null. An open or filled seat never is one. */
export function workChange(sig: Sig, fn: string, nowMs = Date.now()): HelpWhy | null {
  const ms = Date.parse(changeDay(sig));
  if (sig.ongoing || !Number.isFinite(ms) || nowMs - ms > WORK_DAYS * DAY) return null;
  const its = !!sig.w?.per[fn];
  switch (sig.kind) {
    case "investor-add-on":
      return JOIN_FNS.has(fn) ? "joined" : null;
    case "migration":
      return its ? "systems" : null;
    case "arrival":
      return "new-leader";
    case "leader-change":
      return its ? "new-leader" : null;
    case "sales-build":
      return fn === "Sales" && sig.build?.from === 0 && sig.build.first !== false ? "first-team" : null;
    case "team-build":
      return sig.fn === fn && sig.team?.from === 0 ? "first-team" : null;
    case "first-seats":
      return sig.fn === fn && its ? "first-team" : null;
    default:
      return null;
  }
}

/** `taken`: a full-time leader is in place, or a fractional holds the seat, so the help is beside them, never the seat itself. */
export function helpOf(sig: Sig, fn: string, know: FnKnow, taken: boolean, nowMs = Date.now()): Help | null {
  const why = workChange(sig, fn, nowMs);
  if (why === "joined" || why === "systems") return { kinds: ["project"], why };
  if (why) return taken ? { kinds: ["project", "advisory"], why } : null;
  if (taken || know.s !== "none") return null;
  if (sig.kind === "departure" && sig.fn === fn) return { kinds: ["interim"], why: "left-open" };
  if (sig.kind === "funding") return { kinds: ["fractional"], why: "raised-no-leader" };
  return null;
}

/** The member's own choice of kinds of work: with none given, or no kind known, nothing is left out. */
export const wantsHelp = (help: Help | null, wants: readonly HelpKind[] | null | undefined): boolean => !help || !wants?.length || help.kinds.some((k) => wants.includes(k));
