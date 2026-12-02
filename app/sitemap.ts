import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, siteUrl } from "@/lib/site";

/** Read per request, so the public address set at run time (RN_PUBLIC_URL) is used. */
export const dynamic = "force-dynamic";

/** sitemap.xml: the homepage, Privacy, Terms, Where your data goes and the beta link. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return PUBLIC_PAGES.map((p) => ({ url: p === "/" ? `${base}/` : `${base}${p}`, changeFrequency: p === "/" ? "weekly" : "monthly", priority: p === "/" ? 1 : 0.5 }));
}
