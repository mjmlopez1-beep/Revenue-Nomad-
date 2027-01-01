"use client";
/**
 * The credit button (owner, Dec 23, 2026): a pale lime box with a hairline, a small lime pill holding the credits at its start, then the
 * words. People's "Add a person" and every "Unlock" for an email or phone are this one component, so the two can't drift; its look is
 * app/globals.css, "earn buttons".
 *   earn   credits the tap pays: the pill reads "+1 credit"
 *   cost   credits the tap spends: the pill reads "3 credits", never with a plus, so spending and earning never look the same
 * The pill is drawn, not read: `aria-label` says the action with its credits.
 */
import type { ButtonHTMLAttributes } from "react";
import { creditsWord } from "./ui3/personModel";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "aria-label"> & { "aria-label": string } & ({ earn: number; cost?: never } | { cost: number | null; earn?: never });

export function CreditButton({ earn, cost, className, children, ...rest }: Props) {
  return (
    <button type="button" className={`ppl-earn${className ? ` ${className}` : ""}`} data-earn={earn ? creditsWord(earn) : undefined} data-cost={cost ? creditsWord(cost) : undefined} {...rest}>
      {children}
    </button>
  );
}
