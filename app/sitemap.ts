import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, siteUrl } from "@/lib/site";
import { publicRates } from "@/lib/table";
import { ratePath } from "@/lib/publicRates";

/** Read per request, so the public address set at run time (RN_PUBLIC_URL) is used. */
export const dynamic = "force-dynamic";

/** sitemap.xml: the homepage, Privacy, Terms, Where your data goes, the beta link, rates by function, and each function's rate page that reaches the public floor. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const pages: MetadataRoute.Sitemap = PUBLIC_PAGES.map((p) => ({ url: p === "/" ? `${base}/` : `${base}${p}`, changeFrequency: p === "/" ? "weekly" : "monthly", priority: p === "/" ? 1 : 0.5 }));
  try {
    for (const b of await publicRates()) pages.push({ url: `${base}${ratePath(b.function)}`, changeFrequency: "weekly", priority: 0.6 });
  } catch (e) {
    console.error("sitemap: rates could not be read", e);
  }
  return pages;
}
