/**
 * What a document's prices say, for everything that reads the signed record instead of the live page: the sealed PDF,
 * the signed copy, the earlier signing page. The stored options and add-ons know two billings, a month and once
 * (lib/proposals/types.ts), so on a version 3 document the words come from its frozen fees, which know all four
 * and the month each starts. Every other document reads as it always did. Pure.
 */
import { priced } from "../pricing";
import type { Choice, ChoiceRec, FrozenDoc, PriceAddOn, PriceOption } from "../types";
import { PER, cleanPick, fromWords, leadFee, leadWords, money$, rowPrice, scheduleLines, subtotalWords, totals, type Money, type MoneyPick } from "./money";

type Priced<T extends PriceOption | PriceAddOn> = Pick<T, "id" | "price" | "billing">;
export interface PriceWords {
  /** An option's price: "$15,000 a quarter". */
  option: (o: Priced<PriceOption>) => string;
  /** An add-on's: "$3,000 a quarter from month 4". */
  addOn: (a: Priced<PriceAddOn>) => string;
  /** The total line for a choice and what else is billed beside it; null when the stored figures already say it. */
  total: (r: ChoiceRec) => { line: string; sub: string } | null;
  /** The choice with its own words put right: its summary and its whole schedule. */
  said: (r: ChoiceRec) => ChoiceRec;
}

export function priceWords(d: Pick<FrozenDoc, "p3">): PriceWords {
  if (!d.p3) return { option: (o) => priced(o.price, o.billing), addOn: (a) => priced(a.price, a.billing), total: () => null, said: (r) => r };
  const m: Money = { ...d.p3.money, rows: d.p3.money.rows.map((r) => ({ ...r, source: "" })) };
  const pickOf = (c: Choice): MoneyPick => cleanPick(m, { optionId: c.optionId, on: c.addOnIds });
  const chosen = (r: ChoiceRec) => pickOf({ optionId: r.optionId, addOnIds: r.addOns.map((a) => a.id) });
  return {
    option: (o) => leadWords(m, pickOf({ optionId: o.id, addOnIds: [] })),
    addOn: (a) => {
      const row = m.rows.find((r) => r.id === a.id);
      if (row) return `${money$(rowPrice(m, row))} ${PER[row.cadence]}${row.cadence === "one-time" ? "" : fromWords(row.fromMonth ?? 1)}`;
      return subtotalWords(m, m.rows.filter((r) => r.section === a.id && !r.optional)) || priced(a.price, a.billing);
    },
    total: (r) => {
      const pick = chosen(r);
      const t = totals(m, pick);
      const f = leadFee(m, pick);
      const beside = [
        ...(f.cadence !== "monthly" && t.periods[0] ? [`${money$(t.periods[0].amount)} ${PER.monthly}${fromWords(t.periods[0].from)}`] : []),
        ...t.every.filter((e) => e.cadence !== f.cadence || e.from !== f.from).map((e) => `${money$(e.amount)} ${PER[e.cadence]}${fromWords(e.from)}`),
        ...(f.cadence !== "one-time" && t.onceTotal ? [`${money$(t.onceTotal)} ${PER["one-time"]}`] : []),
      ];
      const names = r.addOns.map((a) => a.name).join(", ");
      return { line: leadWords(m, pick), sub: beside.length ? `Plus ${beside.length > 1 ? `${beside.slice(0, -1).join(", ")} and ${beside[beside.length - 1]}` : beside[0]}.` : `${r.option}${names ? ` with ${names}` : ""}.` };
    },
    said: (r) => ({ ...r, total: scheduleLines(m, chosen(r)).join(". "), summary: `${r.option}${r.addOns.length ? ` with ${r.addOns.map((a) => a.name).join(", ")}` : ""}` }),
  };
}
