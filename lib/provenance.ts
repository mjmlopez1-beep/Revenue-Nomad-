/**
 * Where a hidden fact came from and how old it is, said on its lock, and when Merlin last checked a
 * company, said on its record. Pure: the app and the checks (scripts/test-grow.mts) read the same words.
 *
 * A lock says the kind of source and the month of the fact ("From a fellow fractional, Mar 2026"),
 * never who added it. A seat's rate says only the year: few rates sit at one company, so a month
 * could point at who shared it (lib/table.ts cellOf writes `mon` that way).
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
import { daysSince } from "./localDay";


/** The kind of source a locked fact has (Cell.from), as its lock says it. No `from`: a member added it. */
const SOURCE: Record<string, string> = {
  member: "From a fellow fractional",
  posting: "From the job posting",
  records: "From Merlin's own research",
  research: "From Merlin's own research",
  website: "From the company website",
  ownsite: "From their own website",
  pattern: "Likely, not verified",
  starter: "Added by Merlin",
};

/** "2026-03" -> "Mar 2026", "2026" -> "2026", anything else null. */
export function monthWords(mon: string | null | undefined): string | null {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(String(mon ?? ""));
  if (!m) return null;
  const mo = m[2] ? Number(m[2]) : 0;
  return mo >= 1 && mo <= 12 ? `${MONTHS[mo - 1]} ${m[1]}` : m[1];
}

/**
 * A lock's second line: "From a fellow fractional, Mar 2026", "From the job posting, Nov 2026",
 * "From Merlin's own research". A member's fact with no date on file says "Date not on file".
 */
export function lockSource(cell: { from?: string; mon?: string }): string {
  const src = SOURCE[cell.from ?? "member"] ?? SOURCE.member;
  const when = monthWords(cell.mon);
  if (when) return `${src}, ${when}`;
  return cell.from ? src : `${src}. Date not on file`;
}

/** How many days ago Merlin checked: past this the record says the month instead. */
export const CHECKED_DAYS = 90;

/** "Checked today", "Checked yesterday", "Checked 12 days ago", or past CHECKED_DAYS "Not checked since Aug 2026". Null with no date. */
export function checkedWords(iso: string | null | undefined, now = Date.now()): string | null {
  const t = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(t)) return null;
  const d = daysSince(String(iso), now) ?? 0;
  if (d === 0) return "Checked today";
  if (d === 1) return "Checked yesterday";
  if (d <= CHECKED_DAYS) return `Checked ${d} days ago`;
  const at = new Date(t);
  return `Not checked since ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
}
