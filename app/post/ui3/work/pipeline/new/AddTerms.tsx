"use client";

/**
 * What a deal added at Proposal needs before it counts in Money: the price, the month work starts, how long it runs and what
 * comes after, asked with the parts and the rules of "What did you propose?" (Terms.tsx).
 */
import { cleanTerms, type AddedTerms } from "@/lib/pipeline";
import type { AfterTerm } from "@/lib/money";
import { LENGTH_SAY, Length, ONGOING, monthsOf, monthsText } from "../../Length";
import { Choices } from "./kit";
import { AFTERS, Money, Months } from "./Terms";

export interface TermsDraft {
  amount: string;
  once: boolean;
  start: string | null;
  long: string;
  then: AfterTerm | null;
}
export const noTerms: TermsDraft = { amount: "", once: false, start: null, long: "", then: null };

/** What to send, or the one thing that is missing. */
export function termsOf(d: TermsDraft, today: string): { terms: AddedTerms } | { say: string } {
  const months = monthsOf(d.long);
  const say = !d.amount.trim()
    ? "Type the price first."
    : !d.start
      ? "Pick the month work starts."
      : !d.long
        ? "Pick how long it runs."
        : months === null
          ? LENGTH_SAY
          : !d.once && d.long !== ONGOING && !d.then
            ? `Pick what happens after ${monthsText(months || 1)}.`
            : null;
  if (say) return { say };
  const terms: AddedTerms = { amount: d.amount, per: d.once ? "once" : "month", start: d.start!, ...(d.once ? { more: { pays: "1", span: d.long } } : { months: months || null, then: months ? d.then : null }) };
  const read = cleanTerms(terms, today);
  return "error" in read ? { say: read.error } : { terms };
}

export function AddTerms({ v, put, today }: { v: TermsDraft; put: (p: Partial<TermsDraft>) => void; today: string }) {
  const months = monthsOf(v.long);
  return (
    <div className="pn pn-add">
      <h3 className="pn-q">What is your price?</h3>
      <Money label="Your price" amount={v.amount} set={(amount) => put({ amount })} once={v.once} setOnce={(once) => put({ once, ...(once && (!v.long || v.long === ONGOING) ? { long: "1" } : {}) })} />
      <h3 className="pn-q">When does work start?</h3>
      <Months on={v.start} set={(start) => put({ start })} today={today} />
      <h3 className="pn-q">For how long?</h3>
      <Length look="sheet" label="How long it runs." value={v.long} set={(long) => put({ long })} {...(v.once ? { quick: [1, 3, 6, 12] } : { ongoing: "Ongoing" })} />
      {!v.once && !!months && (
        <>
          <h3 className="pn-q">What happens after {monthsText(months)}?</h3>
          <Choices label={`After ${monthsText(months)}`} cols={3} items={AFTERS} on={v.then} set={(then) => put({ then })} />
        </>
      )}
    </div>
  );
}
