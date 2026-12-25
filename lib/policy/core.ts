/**
 * The Privacy Policy's versions (owner, Dec 23, 2026). Version 1.9 covers the people who agree to it as they join
 * (lib/policy/agree.ts). Everyone who joined before stays on 1.7: nobody is asked, and nothing 1.9 allows is theirs by a
 * date. It is decided member by member (agree.ts covered), never by the calendar.
 *
 * One part of 1.9 is for everyone: the steps a member takes in Merlin (#steps on the page), 14 days after Merlin's card about
 * it was on their screen, never sooner (lib/policy/steps.ts).
 *
 * There was a version 1.8, with names in pods and in a member's own emails and without the steps part. It was never released, so nobody
 * agreed to it, and no page names it. In the code "1.8" marks what those words allow: a yes to 1.9 is a yes to that.
 */
export const POLICY = {
  version: "1.9",
  /** The day this version was released: set it to the release day in the commit that ships it. Never a day still to come (scripts/test-legal.mts). */
  starts: "2026-12-24",
  before: { version: "1.7", effective: "2026-12-15" },
} as const;

/**
 * How long until something deleted is gone from every backup too, as the policy says it. True of the daily and weekly copies
 * of the app's volume and the database, the longest kept 27 days (checked Dec 24, 2026). A longer schedule or a copy with no end date makes this untrue.
 */
export const BACKUPS_GONE_DAYS = 30;

/** Version `v` is `least` or a later one. "1.10" comes after "1.9". */
export function atLeast(v: string | undefined, least: string): boolean {
  if (!/^\d+\.\d+$/.test(v ?? "")) return false;
  const [a, b] = [v!, least].map((x) => x.split(".").map(Number));
  return a[0] !== b[0] ? a[0] > b[0] : a[1] >= b[1];
}

/** "December 23", and with its year for a page. */
export const dayWords = (day: string, year = false) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}) });
