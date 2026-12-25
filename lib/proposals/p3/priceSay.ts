/** What a member charges, in one line. Pure and small: the screens use it too. */
import type { PriceRead } from "../reader/price";
import type { TplSells } from "./types";

const cash = (n: number, sign = "$") => `${sign}${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** The amounts a price can be said in, the one the work is billed by first. */
export const BILLED = ["monthly", "quarterly", "weekly", "daily", "hourly", "yearly", "total"] as const;
export type Billed = (typeof BILLED)[number];
/** How a price is billed: each month, by the day, one amount for the job. Null when it has no amount of its own. */
export const billedBy = (p: PriceRead | null | undefined): Billed | null => (p ? (BILLED.find((u) => !!p[u]) ?? null) : null);
/** What a price makes of it, when their own words did not say: so much a month is a retainer, an hour or a day is advice, one amount a project. */
export function kindFor(p: PriceRead | null, was: TplSells): TplSells {
  const by = billedBy(p);
  if (!p || !by || was === "cover" || was === "sprint" || was === "audit") return was;
  return by === "total" ? "project" : by === "hourly" || (by === "daily" && !p.total) ? "advisory" : "retainer";
}
export const BILLED_SAY: Record<Billed, string> = { monthly: "a month", quarterly: "a quarter", weekly: "a week", daily: "a day", hourly: "an hour", yearly: "a year", total: "in total" };
export const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;
/** What a share of the work can be of. "company" is a share of the company itself. */
export const SHARE_OF: readonly string[] = ["revenue", "sales", "renewals", "collections", "profit", "savings", "deals", "bookings", "growth", "new business", "gross margin", "funds raised", "placements", "billings", "income", "company"];
/** "8% of revenue", "0.5% of the company". Empty when there is none. */
export const shareWords = (p: PriceRead): string => (p.share ? `${p.share.pct}% of ${p.share.of === "company" ? "the company" : p.share.of}` : "");

/** What they charge, in one line: "$12,000 a month for 6 months". Empty when the file gives no price. */
export function priceWords(p: PriceRead | null | undefined): string {
  if (!p) return "";
  const usd = (n: number) => cash(n, p.sign);
  const term = p.months ? ` for ${months(p.months)}` : "";
  const say = p.first
    ? `${usd(p.first.amount)} ${p.first.months > 1 ? `a month for ${months(p.first.months)}` : "first"}${p.then ?? p.monthly ? `, then ${usd((p.then ?? p.monthly)!)} a month${p.first.months > 1 ? "" : term}` : ""}`
    : p.monthly
      ? `${usd(p.monthly)} a month${term}${p.then ? `, then ${usd(p.then)} a month` : ""}`
      : p.quarterly
        ? `${usd(p.quarterly)} a quarter${term}`
        : p.weekly
          ? `${usd(p.weekly)} a week${term}`
          : p.daily
            ? `${usd(p.daily)} a day${p.days ? ` for ${p.days} days` : term}`
            : p.hourly
              ? `${usd(p.hourly)} an hour${p.hours ? `, ${p.hours} hours a month` : ""}`
              : p.yearly
                ? `${usd(p.yearly)} a year`
                : p.total
                  ? `${usd(p.total)}${p.months ? ` over ${months(p.months)}` : " for the project"}`
                  : "";
  const share = shareWords(p);
  return `${say}${share ? `${say ? ", plus " : ""}${share}` : ""}`;
}

/** The words on a button when more than one amount could be the price: "$8,500 a month", "$51,000 in total". */
export function choiceWords(p: PriceRead): string {
  const usd = (n: number) => cash(n, p.sign);
  if (p.first || !p.total || p.monthly || p.quarterly || p.weekly || p.daily || p.hourly || p.yearly) return priceWords({ ...p, months: undefined, days: undefined, share: undefined }) || shareWords(p);
  return `${usd(p.total)} in total`;
}

/** What they charge, packages too: "3 packages, from $18,500 in total". */
export function offerWords(t: { price?: PriceRead | null; packs?: { price: PriceRead }[] }): string {
  const packs = t.packs ?? [];
  if (packs.length < 2) return priceWords(t.price);
  const by = billedBy(packs[0].price);
  const least = by && packs.every((x) => x.price[by]) ? [...packs].sort((a, b) => a.price[by]! - b.price[by]!)[0] : null;
  return `${packs.length} packages${least ? `, from ${choiceWords(least.price)}` : ""}`;
}

/** The money a template is priced in, when it is not dollars. */
export const signIn = (t: { price?: PriceRead | null; packs?: { price: PriceRead }[] }): string | undefined => [t.price, ...(t.packs ?? []).map((k) => k.price)].find((p) => p?.sign)?.sign;
