/**
 * A role's dates, in one set of words wherever a role shows (messaging audit 2026-12-06, item 7):
 *
 *   both known   "Posted Oct 22 · first seen by Merlin Dec 2"
 *   posted only  "Posted Oct 22" (or the same day Merlin first saw it)
 *   seen only    "Seen by Merlin Dec 2": the job board gave no posting day, so Merlin never says "Posted"
 *
 * "New" belongs only to a posting under NEW_ROLE_DAYS old, by its posting day, else the day Merlin first saw it.
 * Client and server safe: no state, no environment.
 */

/** A role is "New" while its posting is younger than this. */
export const NEW_ROLE_DAYS = 14;
const DAY = 86_400_000;

const dayMs = (iso: string | null | undefined) => {
  const d = (iso ?? "").slice(0, 10);
  const at = Date.parse(`${d}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(at) ? at : null;
};

/** "Oct 22" (UTC day), the year added when it isn't this year. */
export const roleDay = (iso: string, nowMs = Date.now()) => {
  const at = new Date(dayMs(iso) ?? Date.parse(iso));
  const thisYear = at.getUTCFullYear() === new Date(nowMs).getUTCFullYear();
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(thisYear ? {} : { year: "numeric" }) });
};

/** The dates line. `fmt` formats one day (defaults to roleDay). Null when neither day is known. */
export function roleDateWords(posted: string | null | undefined, seen: string | null | undefined, fmt: (iso: string) => string = (d) => roleDay(d)): string | null {
  const p = dayMs(posted) !== null ? posted! : null;
  const s = dayMs(seen) !== null ? seen! : null;
  if (p && s && p.slice(0, 10) !== s.slice(0, 10)) return `Posted ${fmt(p)} · first seen by Merlin ${fmt(s)}`;
  if (p) return `Posted ${fmt(p)}`;
  if (s) return `Seen by Merlin ${fmt(s)}`;
  return null;
}

/** "3 days ago", "today", "yesterday", "2 months ago". */
export function agoWords(iso: string | null | undefined, nowMs = Date.now()): string | null {
  const at = dayMs(iso);
  if (at === null) return null;
  const days = Math.max(0, Math.round((nowMs - at) / DAY));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 45) return `${days} days ago`;
  const months = Math.round(days / 30.44);
  return `${months} ${months === 1 ? "month" : "months"} ago`;
}

/** The relative line: "Posted 3 days ago" from the posting day, else "Seen by Merlin 3 days ago". */
export function roleAgoWords(posted: string | null | undefined, seen: string | null | undefined, nowMs = Date.now()): string | null {
  const p = agoWords(posted, nowMs);
  if (p) return `Posted ${p}`;
  const s = agoWords(seen, nowMs);
  return s ? `Seen by Merlin ${s}` : null;
}

/** The posting is new: under NEW_ROLE_DAYS old by its posting day, else the day Merlin first saw it. */
export function isNewRole(posted: string | null | undefined, seen: string | null | undefined, nowMs = Date.now()): boolean {
  const at = dayMs(posted) ?? dayMs(seen);
  return at !== null && nowMs - at < NEW_ROLE_DAYS * DAY;
}
