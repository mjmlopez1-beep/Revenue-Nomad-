/**
 * Merlin's public address: RN_PUBLIC_URL when it is set, else the production site. Link previews
 * (og:image, twitter:image), the canonical tags, robots.txt and sitemap.xml are built from it, so a
 * build without RN_PUBLIC_URL still points at the real site, never a hosting provider's address.
 */
export const SITE_URL = "https://merlin.revenuenomad.com";

/** The public address, without a trailing slash. */
export function siteUrl(): string {
  const raw = (process.env.RN_PUBLIC_URL ?? "").trim().replace(/\/+$/, "");
  try {
    return raw ? new URL(raw).origin : SITE_URL;
  } catch {
    return SITE_URL;
  }
}

/**
 * The public pages a search engine may list: the homepage, the legal pages, where data goes, the connector page, the beta link,
 * and rates by function (app/sitemap.ts adds each function's rate page while it reaches the public floor).
 */
export const PUBLIC_PAGES = ["/", "/privacy", "/terms", "/data", "/connector", "/beta", "/rates"] as const;
