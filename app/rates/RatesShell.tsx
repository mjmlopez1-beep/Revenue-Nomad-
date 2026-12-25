/**
 * The public rate pages' frame (app/rates): the claim and data pages' top bar and card, the brand's
 * look where it is on (app/legal/brand.css), server drawn so the numbers are in the first HTML.
 * Not a route. Its styles are imported by each page.tsx.
 */
import type { ReactNode } from "react";
import { Brand } from "../ui/shared";
import type { PublicBench } from "@/lib/tableTypes";
import { floorLine, rateLines } from "@/lib/publicRates";

/** The owner's line under every figure. */
export const RATES_LINE = "Real rates, shared.";
/** Every button that starts joining says this (app/landing/skin/SkinLanding.tsx JOIN_CTA). */
const JOIN = "Find your way in";

/** `tidy`: the foot's links wrap without a line that starts on a dot (a referred lead's page, RN_LANDING_LEAD). */
export function RatesShell({ children, tidy = false }: { children: ReactNode; tidy?: boolean }) {
  return (
    <div className="cl">
      <header className="cl-top">
        <a className="cl-brand" href="/" aria-label="Merlin, by Revenue Nomad">
          <Brand dark size={36} />
        </a>
      </header>
      <main className="cl-main df-main">
        <article className="cl-card df-card">{children}</article>
        {tidy ? (
          <p className="cl-foot cl-foot-tidy">
            <a href="/rates">Rates by function</a> <span className="cl-dot">· </span>
            <a href="/data">Where your data goes</a> <span className="cl-dot">· </span>
            <a href="/privacy">Privacy</a> <span className="cl-dot">· </span>
            <a href="/terms">Terms</a>
          </p>
        ) : (
          <p className="cl-foot">
            <a href="/rates">Rates by function</a>{"\u00a0· "}<a href="/data">Where your data goes</a>{"\u00a0· "}<a href="/privacy">Privacy</a>{"\u00a0· "}<a href="/terms">Terms</a>
          </p>
        )}
      </main>
    </div>
  );
}

/** One function's figure: the lines from the server's numbers, then the owner's line. */
export function RateFigure({ b }: { b: PublicBench }) {
  const [first, ...rest] = rateLines(b);
  return (
    <section className="df-sec rt-fig" data-rate={b.function}>
      <p className="rt-big num">{first}</p>
      {rest.map((l) => (
        <p key={l} className="cl-p num">
          {l}
        </p>
      ))}
      <p className="rt-line">{RATES_LINE}</p>
    </section>
  );
}

/** How rates get here, and the join button. */
export function JoinBlock({ min }: { min: number }) {
  return (
    <section className="df-sec">
      <p className="cl-p">Rates come from fractionals on Merlin, one at a time. {floorLine(min)}</p>
      <a className="btn btn-pine btn-lg cl-wide" href="/#join">
        {JOIN}
      </a>
    </section>
  );
}
