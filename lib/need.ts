/**
 * Every company a member could help, whether or not it ever hired a fractional (owner, Dec 31, 2026). RN_NEED: "1" is on for
 * everyone, "owner" for the owner's own account and the test members the owner made (Admin, Test members), by the same rule as
 * RN_HOME3. Anything else is off, and the lists are as they were.
 *
 * On, four rules change:
 *   Opportunities and find_clients   a company with a dated sign of need in the member's function counts too (lib/needSigns.ts)
 *   Your proof (lib/evidence/match)  "Same" needs the work itself, at the same kind of buyer
 *   A taken seat (lib/radar/match.ts)   a leader in place lowers the chance of the seat, not of project or advisory work
 * And one fact is ready for a filter: a confirmed fractional hire (lib/fracHires.ts).
 */
import { INVESTOR_KINDS, type RadarKind, type RadarRow, type RadarSigView } from "./radar/types";

export const needEnv = (): "1" | "owner" | null => (process.env.RN_NEED === "1" ? "1" : process.env.RN_NEED === "owner" ? "owner" : null);
export const needOn = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(needEnv());

/** Signs that are for every function (a raise, new owners, someone the member knows started there): alone they say nothing of this member's work, so they stay in Crystal Ball. */
export const ANY_FUNCTION: ReadonlySet<RadarKind> = new Set<RadarKind>(["funding", ...INVESTOR_KINDS, "connection-moved", "people-move"]);
/** Signs read from job postings: they count only while Merlin still reads them there. */
export const FROM_POSTINGS: ReadonlySet<RadarKind> = new Set<RadarKind>(["leader-seat", "first-seats", "first-managers", "gtm-ai", "migration", "stale-seat", "partner-program", "trust", "sales-build", "team-build", "rapid-hiring", "seat-need"]);

/**
 * What is only true of a company, in Crystal Ball's own words (lib/radar/wave1.ts): its age, how long an investor has owned it, what its
 * website says it does. Nothing happened, so no day goes with it. The line decides: one kept with an earlier day has nothing else to say it by.
 */
const STATES = /^(?:is \d+ years old with (?:no sales leader listed|the next generation|a VP Sales in place)|has been PE-owned since \d{4}, about the age of an exit\.|is starting a partner program\.|works under .+ rules, in its own words|names .+ on its website|loads \d+ marketing tools|runs ad tracking)/i;
export const noDay = (g: Pick<RadarSigView, "line">): boolean => STATES.test(g.line) && !/\([A-Z][a-z]{2} \d/.test(g.line);
/**
 * The sign that makes a Crystal Ball row an opportunity by itself: dated, and of the member's function. The strongest one, as the
 * row has them in order, and one that happened before one that is only true (`state`). An open role is none here: it counts by the lists' own test, which drops one that expired.
 * A seat that has gone on for a year is none either: it is a fact about a fractional who is there (owner, Dec 31, 2026).
 * One that is no opening by itself (`aside`) is none either: a seat that is taken, or a Low guess from another function.
 * `reads`: whether Merlin still reads a posting's sign there today.
 */
export const needSign = (row: Pick<RadarRow, "sigs">, reads: (kind: RadarKind) => boolean): RadarSigView | null => {
  const all = (row.sigs ?? []).filter((g) => !!g.at && !g.ongoing && !g.aside && g.kind !== "role" && g.kind !== "tenure" && !ANY_FUNCTION.has(g.kind) && (!FROM_POSTINGS.has(g.kind) || reads(g.kind)));
  const dated = all.find((g) => !noDay(g));
  if (dated || !all.length) return dated ?? null;
  const { at: _none, ...g } = all[0]; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { ...g, state: true };
};
