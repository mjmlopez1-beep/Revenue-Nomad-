/** Signed pay by month, said the same on every page. Pure, and small enough for the browser. */
import { dollars } from "../moneyWords";

export interface SignedPay {
  total: string;
  /** Twelve, this month first. */
  months: { short: string; name: string; cents: number }[];
  /** "March": the first month that is lower than the one before it. */
  drop: string | null;
}
/** Null: nothing is signed. */
export function signedOf(months: SignedPay["months"]): SignedPay | null {
  const total = months.reduce((n, m) => n + m.cents, 0);
  if (!total) return null;
  const at = months.findIndex((m, i) => i > 0 && m.cents < months[i - 1].cents);
  return { total: dollars(total), months, drop: at > 0 ? months[at].name : null };
}
/** The same without the clients taken off: `off`, by draft. */
export function signedWithout(s: SignedPay | null, found: readonly { id: string; months?: number[] }[], off: readonly string[]): SignedPay | null {
  if (!s || !off.length) return s;
  const left = found.filter((f) => f.months && !off.includes(f.id));
  return signedOf(s.months.map((m, i) => ({ ...m, cents: left.reduce((n, f) => n + (f.months![i] ?? 0), 0) })));
}
