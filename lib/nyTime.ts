/**
 * New York's clock, for the admin's pages: a day, a week and "yesterday" are New York's, whoever looks and wherever the server runs.
 * No imports, and no date printed on the way: the counts ask it once for every row they read.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Summer time in a year: from the second Sunday of March, 2 AM, to the first Sunday of November, 2 AM. */
const summers = new Map<number, [number, number]>();
function summer(year: number): [number, number] {
  let x = summers.get(year);
  if (!x) {
    const sunday = (month: number, nth: number) => { const first = new Date(Date.UTC(year, month, 1)).getUTCDay(); return Date.UTC(year, month, 1 + ((7 - first) % 7) + 7 * (nth - 1)); };
    summers.set(year, (x = [sunday(2, 2) + 7 * HOUR, sunday(10, 1) + 6 * HOUR]));
  }
  return x;
}
/** A moment as New York's clock reads it, held as if it were UTC: its day and week are then plain arithmetic. NaN stays NaN. */
export function nyWall(t: number): number {
  if (!Number.isFinite(t)) return NaN;
  const [a, b] = summer(new Date(t).getUTCFullYear());
  return t - (t >= a && t < b ? 4 : 5) * HOUR;
}
/** A moment's day, "Dec 23". A bare date ("2026-12-21") is that date. */
export const day = (iso: string): string => new Date(iso.length === 10 ? iso : nyWall(Date.parse(iso))).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const when = (iso: string | null, now: number): string => {
  if (!iso) return "Not yet";
  const d = Math.floor(nyWall(now) / DAY) - Math.floor(nyWall(Date.parse(iso)) / DAY);
  return d <= 0 ? "Today" : d === 1 ? "Yesterday" : day(iso);
};
