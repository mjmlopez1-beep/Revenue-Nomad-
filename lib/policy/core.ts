/**
 * The Privacy Policy's versions (owner, Dec 23, 2026). Version 1.8 covers the people who agree to it as they join
 * (lib/policy/agree.ts). Everyone who joined before stays on 1.7: nobody is asked, nobody is emailed, and nothing of theirs
 * changes by a date. What 1.8 allows is decided member by member (agree.ts covered), never by the calendar.
 */
export const POLICY = {
  version: "1.8",
  /** The day this version was released: set it to the release day in the commit that ships it. Never a day still to come (scripts/test-legal.mts). */
  starts: "2026-12-23",
  before: { version: "1.7", effective: "2026-12-15" },
} as const;

/** "December 23", and with its year for a page. */
export const dayWords = (day: string, year = false) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}) });
