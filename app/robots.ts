import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/** Read per request, so the public address set at run time (RN_PUBLIC_URL) is used. */
export const dynamic = "force-dynamic";

/** robots.txt: the public pages are open; the app's own routes, claim, shared company, shared case study and signing links stay out of search. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/claim/", "/sign/", "/signed/", "/oauth/", "/check", "/table", "/s/", "/c/"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
