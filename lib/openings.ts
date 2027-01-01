/**
 * Whether a posting that is still listed says a company is hiring now (fact check, Dec 2026: an "Other careers in APAC" link
 * from three years ago and a standing "General Application" read as open roles, and gave "Hiring now").
 *
 *   evergreenTitle(t)   the listing is an inbox, not a job: "General Application", "Other careers in India", "Future
 *                       opportunities", "Don't see your role?"
 *   postingOld(day)     listed for more than OPEN_DAYS (the board's own day, else the day Merlin first saw it), and not
 *                       seen on the company's own board lately. A job still up on their board is open however long it has
 *                       been there (re-check, Dec 24, 2026: 6 real jobs at 4 of 50 companies were 295 to 939 days old).
 *
 * An old posting stays in a company's list of roles with its day, and an inbox stays on file. Neither counts: no "Hiring now",
 * no headline, no rank, no signal, no line in a note. Pure, no imports.
 */

/** A posting older than this says nothing about today, unless their board still lists it. */
export const OPEN_DAYS = 180;
/** Seen on their board within this many days: still listed. */
export const SEEN_DAYS = 30;
const DAY = 86_400_000;

const EVERGREEN =
  /\b(?:general|open|speculative|spontaneous|unsolicited|evergreen|standing)\s+(?:(?:job|employment|career|talent)\s+)?(?:applications?|submissions?|candidac(?:y|ies)|interest)\b|^\s*(?:other|more|all)\s+(?:careers?|jobs?|roles?|opportunities|openings|positions)\b|\b(?:future|upcoming)\s+(?:career\s+|job\s+)?(?:opportunit(?:y|ies)|openings?|roles?|positions?|consideration)\b|\b(?:don'?t|do not|didn'?t|can'?t|cannot)\s+(?:see|find)\b|\bexpress(?:ion of|\s+your)?\s+interest\b|\b(?:join|be part of)\s+(?:our|the)\s+talent\s+(?:community|network|pool|pipeline)\b|^\s*(?:our\s+)?talent\s+(?:community|network|pool|pipeline)\s*$|\b(?:submit|send|drop)\s+(?:us\s+)?your\s+(?:resume|r[eé]sum[eé]|cv)\b|\bno\s+(?:open|current)\s+(?:jobs|roles|positions|openings)\b/i;
export const evergreenTitle = (title: string | null | undefined): boolean => EVERGREEN.test(String(title ?? "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim());

/**
 * The posting's day is more than OPEN_DAYS ago, and Merlin has not seen it listed in the last SEEN_DAYS (`seen`: when their
 * board last listed it). A day not on file says nothing.
 */
export function postingOld(day: string | null | undefined, nowMs: number, seen?: string | null): boolean {
  const at = Date.parse(String(day ?? ""));
  if (!Number.isFinite(at) || nowMs - at <= OPEN_DAYS * DAY) return false;
  const last = Date.parse(String(seen ?? ""));
  return !(Number.isFinite(last) && nowMs - last <= SEEN_DAYS * DAY);
}
