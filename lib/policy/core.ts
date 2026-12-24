/**
 * The Privacy Policy's versions (owner, Dec 23, 2026). Version 1.8 covers the people who agree to it as they join
 * (lib/policy/agree.ts). Everyone who joined before stays on 1.7: nobody is asked, and nothing 1.8 allows is theirs by a
 * date. It is decided member by member (agree.ts covered), never by the calendar.
 *
 * Version 1.9 is 1.8 with one part more, the steps a member takes in Merlin (#steps on the page). That part is for everyone,
 * 14 days after Merlin's card about it was on their screen, never sooner (lib/policy/steps.ts). A yes to 1.8 or to a later version is a
 * yes to what 1.8 says.
 */
export const POLICY = {
  version: "1.9",
  /** The day this version was released: set it to the release day in the commit that ships it. Never a day still to come (scripts/test-legal.mts). */
  starts: "2026-12-23",
  before: { version: "1.7", effective: "2026-12-15" },
  /** Between the two: what people who joined in those days agreed to. Still readable, and still theirs. */
  between: { version: "1.8", effective: "2026-12-23" },
} as const;

/**
 * How long until something deleted is gone from every backup too, as the policy says it. NOT TRUE YET (Dec 23, 2026; the owner said yes to both fixes): the app's
 * volume and the database keep weekly copies 27 days, but the database also has a monthly schedule of 89 days, and one copy of the
 * volume never expires. True once both are gone; otherwise this is 90.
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
