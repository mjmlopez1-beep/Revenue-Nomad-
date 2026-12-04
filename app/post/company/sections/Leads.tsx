"use client";

/**
 * Who leads each function, from the company's own website (lib/leaders): roles only, never a person.
 * Moved out of Drawer.tsx: the record drawer (phones, RN_UI2 off) and the company page (company/CompanyPage.tsx) both draw these.
 */
import type { CompanyRec } from "@/lib/tableTypes";
import { checkedWords, leadItems, leadsReadAt } from "@/lib/leaders/types";

/** A page's site, as its front page ("https://acme.com/"), else null. */
export function siteRoot(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:" ? `${x.origin}/` : null;
  } catch {
    return null;
  }
}

/**
 * Who leads each function, from the company's own website (lib/leaders): "Sales: full-time CRO
 * since Nov 2024 · Marketing: fractional CMO · from the company's website, checked Nov 18". Roles
 * only, never a person, so it shows wherever the company's basics do, a hidden company too (with
 * no link to its site there).
 */
export function LeadsLine({ c }: { c: CompanyRec }) {
  const leads = c.leads;
  if (!leads?.fns.length) return null;
  // The site itself, never the deep page it was read from (owner beta 2026-12-03: a 404 under "Why it fits"; a team or
  // leadership page moves, the site's front page doesn't).
  const url = c.hidden ? null : siteRoot(leads.fns.map((l) => l.url).find((u): u is string => !!u && /^https?:\/\//i.test(u)));
  // Only members' word on file ("Sales: full-time CRO (members say)"): no website to name as the source.
  const site = leads.fns.some((l) => l.how !== "members");
  return (
    <p className="tp-dleads">
      <span className="tp-dleads-h">Who leads each function</span>{" "}
      <span className="tp-dleads-t">{leadItems(leads).join(" · ")}</span>
      {site && <span className="tp-dleads-src">
        {" · from "}
        {url ? (
          <a className="tp-link" href={url} target="_blank" rel="noreferrer nofollow">
            the company&apos;s website
          </a>
        ) : (
          "the company's website"
        )}
        , checked {checkedWords(leadsReadAt(leads))}
      </span>}
    </p>
  );
}
