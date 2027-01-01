/**
 * What a search engine or an answer engine is told about Merlin in the homepage's own HTML (schema.org, app/page.tsx): what it
 * is, who runs it and what it costs. Prices come from the plan's own constants, so they can't drift from the plan cards.
 */
import { PRICES } from "./billing/rules";
import { siteUrl } from "./site";

export const SEARCH_LINE = "Merlin shows fractional operators which companies hire fractionals, what they've paid and which fractional roles are open now. Members share what they know to earn credits.";
const REVENUE_NOMAD = "https://www.revenuenomad.com";

export function searchData(): string {
  const url = siteUrl();
  const org = `${REVENUE_NOMAD}/#merlin-maker`;
  const offer = (name: string, price: number, per?: string) => ({
    "@type": "Offer",
    name,
    price: String(price),
    priceCurrency: "USD",
    ...(per ? { priceSpecification: { "@type": "UnitPriceSpecification", price: String(price), priceCurrency: "USD", unitText: per } } : {}),
  });
  const graph = [
    { "@type": "Organization", "@id": org, name: "Revenue Nomad", url: REVENUE_NOMAD, brand: { "@type": "Brand", name: "Merlin" } },
    { "@type": "WebSite", "@id": `${url}/#site`, name: "Merlin by Revenue Nomad", alternateName: ["Merlin", "Revenue Nomad Merlin"], url: `${url}/`, publisher: { "@id": org }, inLanguage: "en-US" },
    {
      "@type": "SoftwareApplication",
      "@id": `${url}/#app`,
      name: "Merlin by Revenue Nomad",
      url: `${url}/`,
      description: SEARCH_LINE,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      image: `${url}/brand/merlin-og-banner.png`,
      publisher: { "@id": org },
      audience: { "@type": "Audience", audienceType: "Fractional executives and operators" },
      offers: [offer("Free", 0), offer("Pro", PRICES.month, "month")],
    },
  ];
  // "<" never ends the script tag early.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

/** The codes that prove the site is ours to Google Search Console and Bing Webmaster Tools. Public by nature: they print in the page. */
export function ownerTags(env: Record<string, string | undefined> = process.env): { google?: string; other?: Record<string, string> } | undefined {
  const clean = (v: string | undefined) => (/^[A-Za-z0-9_-]{8,120}$/.test((v ?? "").trim()) ? v!.trim() : undefined);
  const google = clean(env.RN_GOOGLE_SITE_CODE);
  const bing = clean(env.RN_BING_SITE_CODE);
  return google || bing ? { ...(google ? { google } : {}), ...(bing ? { other: { "msvalidate.01": bing } } : {}) } : undefined;
}
