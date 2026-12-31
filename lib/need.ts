/**
 * Every company a member could help, whether or not it ever hired a fractional (owner, Dec 31, 2026). RN_NEED: "1" is on for
 * everyone, "owner" for the owner's own account and the test members the owner made (Admin, Test members), by the same rule as
 * RN_HOME3. Anything else is off, and the lists are as they were.
 *
 * On, four rules change:
 *   Opportunities and find_clients   a company with a dated sign of need in the member's function counts too (lib/needSigns.ts)
 *   Your proof (lib/evidence/match)  "Same" needs two facts that match, one of them the work itself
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
 * The sign that makes a Crystal Ball row an opportunity by itself: dated, and of the member's function. The strongest one, as the
 * row has them in order. An open role is none here: it counts by the lists' own test, which drops one that expired.
 * A seat that has gone on for a year is none either: it is a fact about a fractional who is there (owner, Dec 31, 2026).
 * One that is no opening by itself (`aside`) is none either: a seat that is taken, or a Low guess from another function.
 * `reads`: whether Merlin still reads a posting's sign there today.
 */
export const needSign = (row: Pick<RadarRow, "sigs">, reads: (kind: RadarKind) => boolean): RadarSigView | null =>
  (row.sigs ?? []).find((g) => !!g.at && !g.ongoing && !g.aside && g.kind !== "role" && g.kind !== "tenure" && !ANY_FUNCTION.has(g.kind) && (!FROM_POSTINGS.has(g.kind) || reads(g.kind))) ?? null;
