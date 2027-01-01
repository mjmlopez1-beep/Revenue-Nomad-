"use client";

/**
 * Funding: the company's raises from SEC Form D filings (lib/funding, CompanyRec.funding), newest
 * first, "Raised $4.75M · Mar 2025 · SEC filing" with the kind of security when the filing says,
 * and "Last raise 13 months ago". A public-source company fact, free like industry and size: a
 * locked company shows the band and the month (the exact amount would find the filing, and the
 * name). The record drawer (Drawer.tsx), the company page (company/CompanyPage.tsx) and the new
 * design's company view (ui3/Company.tsx) draw it. What the company's own page says it raised (CompanyRec.saysRaised,
 * RN_SITE_FACTS=1) is one more line, under its own source.
 */
import type { CompanyRec } from "@/lib/tableTypes";
import { fundingLine, lastRaiseWords } from "@/lib/funding/types";

/** The raises as lines, and the "Last raise" words (from the filings alone), or null when none is on file. */
export function fundingOf(c: CompanyRec, nowMs = Date.now()): { lines: string[]; last: string | null } | null {
  const f = c.funding?.raises.length ? c.funding : null;
  if (!f && !c.saysRaised) return null;
  return { lines: [...(f ? f.raises.map(fundingLine) : []), ...(c.saysRaised ? [c.saysRaised.line] : [])], last: f ? lastRaiseWords(f, nowMs) : null };
}

export function FundingSection({ c, title = "Funding" }: { c: CompanyRec; title?: string }) {
  const f = fundingOf(c);
  if (!f) return null;
  return (
    <section className="tp-dsec" aria-label={title}>
      <h3 className="tp-dsec-h">
        {title}
        {f.last ? <span className="tp-dfund-last num">{f.last}</span> : null}
      </h3>
      <ul className="tp-dfund">
        {f.lines.map((l, k) => (
          <li key={k}>{l}</li>
        ))}
      </ul>
      {f.last ? <p className="tp-dsec-note">From the company&apos;s Form D filings with the SEC: what it reported selling in each private raise. Form D doesn&apos;t name the round or the investors.</p> : null}
    </section>
  );
}
