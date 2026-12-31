/**
 * The kind of help a sign points to (owner, Dec 31, 2026): project, interim and advisory work count as much as a fractional seat.
 * A value with its reason, never words: it is shown nowhere yet, and never names a project or a price. A guess is no fact. Null: unclear.
 * One rule for RN_NEED (lib/radar/match.ts) and for the companies Merlin finds itself. Pure.
 */
import type { FnKnow } from "./leaders/types";
import { NEWS_DAYS, type NewsKind } from "./news/types";
import type { RawSignal } from "./radar/signals";

export type HelpKind = "fractional" | "interim" | "project" | "advisory" | "assessment" | "coaching" | "hands-on";
/** joined: two companies came together · systems: a systems move · new-leader: a leader started · first-team: a first team being hired · left-open: a leader left, nobody in the seat · raised-no-leader: money in, nobody in the seat · market, site, launch, ending, cut: what the company's own news page says, with its second sign (lib/news). */
export type HelpWhy = "joined" | "systems" | "new-leader" | "first-team" | "left-open" | "raised-no-leader" | Exclude<NewsKind, "joined">;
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

/** A first team being hired: a posting that says it is the function's first, or roles where Merlin had seen none. Which function's team, or null. */
export const firstTeamOf = (sig: Pick<RawSignal, "kind" | "fn" | "build" | "team">): string | null =>
  sig.kind === "first-seats" ? sig.fn : sig.kind === "team-build" ? (sig.team?.from === 0 ? sig.fn : null) : sig.kind === "sales-build" && sig.build?.from === 0 && sig.build.first !== false ? "Sales" : null;
/** Over this many people, "its first hire" is hard to believe: it counts only when the company's team page lists nobody leading that function. */
export const FIRST_TEAM_PEOPLE = 200;
/** `employees`: the size on file ("201–500"). `know`: who leads the function of that first team there. */
export const firstTeamDoubted = (sig: Parameters<typeof firstTeamOf>[0], employees: string | null | undefined, know: FnKnow): boolean =>
  !!firstTeamOf(sig) && know.s !== "none" && Number((employees ?? "").replace(/,/g, "").match(/\d+/)?.[0] ?? 0) > FIRST_TEAM_PEOPLE;

/** A dated change that makes work in this function whoever leads it, or null. An open or filled seat never is one. */
export function workChange(sig: Sig, fn: string, nowMs = Date.now()): HelpWhy | null {
  const ms = Date.parse(changeDay(sig));
  const news = sig.kind === "news" ? sig.w?.news : undefined;
  // An event on a news page is dated and holds for its own days, standing or new.
  if (news) return news.help[fn] && nowMs - ms <= NEWS_DAYS[news.k] * DAY ? news.k : null;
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
    case "team-build":
    case "first-seats":
      return firstTeamOf(sig) === fn ? "first-team" : null;
    default:
      return null;
  }
}

const kindsIn = (x: string) => (x ? x.split(" ") : []) as HelpKind[];
/** `taken`: a full-time leader is in place, or a fractional holds the seat, so the help is beside them, never the seat itself. */
export function helpOf(sig: Sig, fn: string, know: FnKnow, taken: boolean, nowMs = Date.now()): Help | null {
  const why = workChange(sig, fn, nowMs);
  const news = sig.kind === "news" && why ? sig.w?.news?.help[fn] : undefined;
  // Nobody has read who leads it: no value.
  if (news && why) return taken || know.s === "full-time" ? { kinds: kindsIn(news.led), why } : know.s === "none" ? { kinds: kindsIn(news.open), why } : null;
  if (why === "joined" || why === "systems") return { kinds: ["project"], why };
  if (why) return taken ? { kinds: ["project", "advisory"], why } : null;
  if (taken || know.s !== "none") return null;
  if (sig.kind === "departure" && sig.fn === fn) return { kinds: ["interim"], why: "left-open" };
  if (sig.kind === "funding") return { kinds: ["fractional"], why: "raised-no-leader" };
  return null;
}

/** The member's own choice of kinds of work: with none given, or no kind known, nothing is left out. */
export const wantsHelp = (help: Help | null, wants: readonly HelpKind[] | null | undefined): boolean => !help || !wants?.length || help.kinds.some((k) => wants.includes(k));
