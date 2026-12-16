/**
 * Which website is the company's own, when our records disagree with its LinkedIn page (owner, Dec 16, 2026: a company
 * on file at "buildinglink.io" whose LinkedIn page is linkedin.com/company/buildinglink-com showed no logo, because the
 * logo is read only from the company's own site, and the .io domain is not it).
 *
 * The website on file stands unless the company's own LinkedIn page says otherwise:
 *  1. the website its LinkedIn page lists (seed field linkedinWebsite) is on another domain: that one;
 *  2. its LinkedIn slug spells a domain ("buildinglink-com") with the same name as the website on file on another
 *     ending (".io"): the slug's domain;
 *  3. the website on file did not load, or its homepage went to another domain with the same name (the website reader's
 *     last read, lib/about): that domain, when it has the same name, else the LinkedIn page's if it gave one.
 * Never a guess from the company's name alone, and never a domain the LinkedIn page does not back. The old website is
 * kept as history (`was`). Pure: no Node imports, so the app, the checks and the report all read it the same way.
 */
import { linkedinKey, siteKey } from "./tableFields";

/** Endings a LinkedIn slug spells a domain with ("acme-com"). Not "co" or "inc": "acme-co" is the name Acme Co. */
const SLUG_TLDS = new Set(["com", "io", "net", "org", "ai", "app"]);

/** The registrable part of a host, read simply: its last two labels ("www.app.acme.com" is acme.com). */
const regOf = (host: string) => host.split(".").slice(-2).join(".");
/** A domain's name without its ending ("acme.io" is acme). */
const labelOf = (host: string) => regOf(host).split(".")[0] ?? "";

/** The domain a LinkedIn company page's slug spells, or null ("buildinglink-com" is buildinglink.com). */
export function slugDomain(linkedin: string | null | undefined): string | null {
  const k = linkedinKey(linkedin);
  if (!k || !k.startsWith("linkedin.com/company/")) return null;
  const slug = k.slice("linkedin.com/company/".length);
  const m = /^([a-z0-9][a-z0-9-]*[a-z0-9])-([a-z]{2,4})$/.exec(slug);
  if (!m || !SLUG_TLDS.has(m[2])) return null;
  return `${m[1]}.${m[2]}`;
}

export interface SiteFacts {
  website?: string | null;
  linkedin?: string | null;
  /** The website the company's LinkedIn page lists. */
  linkedinWebsite?: string | null;
  /** The website reader's last try (lib/about AboutStatus): the host the homepage ended at, and whether it failed. */
  reached?: { host?: string | null; failed?: boolean } | null;
}
export type SiteFrom = "linkedin" | "slug" | "redirect";
export interface SiteVerdict {
  /** The domain to use. */
  domain: string;
  /** The website on file it replaces. */
  was: string;
  from: SiteFrom;
}

/** The company's own website when the one on file disagrees with its LinkedIn page, else null (the website on file stands). */
export function verifiedSite(f: SiteFacts): SiteVerdict | null {
  const on = siteKey(f.website);
  // No website of its own on file (none, or a page on a shared host): nothing to correct here.
  if (!on || on.includes("/")) return null;
  const listed = siteKey(f.linkedinWebsite);
  const listedOwn = listed && !listed.includes("/") ? listed : null;
  if (listedOwn && regOf(listedOwn) !== regOf(on)) return { domain: listedOwn, was: on, from: "linkedin" };
  const slug = slugDomain(f.linkedin);
  if (slug && regOf(slug) !== regOf(on) && labelOf(slug) === labelOf(on)) return { domain: slug, was: on, from: "slug" };
  const host = siteKey(f.reached?.host);
  if (host && !host.includes("/") && regOf(host) !== regOf(on) && labelOf(host) === labelOf(on)) return { domain: regOf(host), was: on, from: "redirect" };
  if (f.reached?.failed && slug && regOf(slug) !== regOf(on)) return { domain: slug, was: on, from: "slug" };
  return null;
}

/** Whether the website on file disagrees with the company's LinkedIn page (the owner's accuracy report counts these). */
export const siteDisagrees = (f: SiteFacts) => verifiedSite({ ...f, reached: null }) !== null;
