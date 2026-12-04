/**
 * The member's own calendar day (trust audit, 2026-12-04): "due today" and "1 day late" are read on
 * the day the member is living, never the server's UTC day. On Thu Dec 3 at 8pm in New York it is
 * already Fri Dec 4 in UTC; a pipeline summary on UTC said "due today" while each card, on the same
 * deals, said "1 day late". Every place that compares a due day to today takes today from here.
 *
 *   localDay(nowMs, tz)  "YYYY-MM-DD" in that time zone (the browser's own when tz is left out)
 *   memberTimeZone()     the browser's time zone, or UTC when it can't say
 */

/** The browser's IANA time zone ("America/New_York"), or "UTC" when it can't say. */
export function memberTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** The calendar day at `nowMs` in `tz` (default: the member's own), as "YYYY-MM-DD". An unknown zone reads as UTC. */
export function localDay(nowMs: number = Date.now(), tz: string = memberTimeZone()): string {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
