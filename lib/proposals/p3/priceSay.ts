/** What a member charges, in one line. Pure and small: the screens use it too. */
import type { PriceRead } from "../reader/price";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;
/** What they charge, in one line: "$12,000 a month for 6 months". Empty when the file gives no price. */
export function priceWords(p: PriceRead | null | undefined): string {
  if (!p) return "";
  const term = p.months ? ` for ${months(p.months)}` : "";
  const say = p.first
    ? `${usd(p.first.amount)} ${p.first.months > 1 ? `a month for ${months(p.first.months)}` : "first"}${p.then ?? p.monthly ? `, then ${usd((p.then ?? p.monthly)!)} a month${p.first.months > 1 ? "" : term}` : ""}`
    : p.monthly
      ? `${usd(p.monthly)} a month${term}`
      : p.hourly
        ? `${usd(p.hourly)} an hour${p.hours ? `, ${p.hours} hours a month` : ""}`
        : p.total
          ? `${usd(p.total)}${p.months ? ` over ${months(p.months)}` : " for the project"}`
          : "";
  const share = p.share ? `${say ? ", plus " : ""}${p.share.pct}% of revenue` : "";
  return `${say}${share}`;
}
