import type { Metadata, Viewport } from "next";
// Self-hosted type: one family for everything, mono only for domains and links.
import "@fontsource-variable/schibsted-grotesk/wght.css";
import "@fontsource-variable/red-hat-mono/wght.css";
// The brand's faces (RN_SKIN): declared here so every page can use them; a face downloads only where a rule uses it.
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import "./globals.css";
// Sortable table headers (app/ui/sortable.tsx), here so the component stays free of a CSS import (the in-process tests load it).
import "./ui/sortable.css";
import { siteUrl } from "@/lib/site";
import { BRAND_SCRIPT } from "@/lib/skin";
import { PUBLIC_TITLE } from "./landing/title";

/** The public page's one title, shared with the landing page (app/landing/title.ts). */
const TITLE = PUBLIC_TITLE;
const DESCRIPTION =
  "Merlin is a data exchange for fractional operators. Share what you know about fractional work to earn credits, and see which companies hire fractionals, what they've paid and which roles are open now. From Revenue Nomad.";

/** Link previews need absolute image URLs: the public address (RN_PUBLIC_URL), else the production site (lib/site.ts), never the host's own address. */
function base(): URL | undefined {
  try {
    return new URL(siteUrl());
  } catch {
    return undefined;
  }
}

/** Read per request where the page is dynamic, so the public address set at run time is used. */
export const generateMetadata = (): Metadata => ({
  metadataBase: base(),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Merlin",
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: "Merlin by Revenue Nomad",
    type: "website",
    images: [{ url: "/brand/merlin-og-banner.png", width: 1200, height: 630, alt: "Merlin by Revenue Nomad" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/brand/merlin-og-banner.png"] },
});

/**
 * viewport-fit=cover lets the safe-area padding in the CSS take effect (a phone on its side keeps
 * content clear of the notch). The browser's own bar takes the pine of the top bar.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#073F2F",
};

/**
 * The brand (RN_SKIN, lib/skin.ts) on every page before the first paint: middleware.ts sets the rn_skin cookie while it is
 * on, and this marks the page so globals.css (html[data-skin]) draws it in the brand's type, colours and buttons. Off: no
 * cookie, no mark, nothing changes. The attribute is added before React starts, so <html> takes no hydration warning.
 */
const SKIN_MARK = `try{if(/(?:^|;\\s*)rn_skin=1(?:;|$)/.test(document.cookie))document.documentElement.setAttribute("data-skin","merlin")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-brand: the public pages' brand (app/legal/brand.css), set before the first paint from the cookie middleware.ts
    // sends with this very answer while RN_SKIN is on for this browser. Static pages read it too; nothing else does.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BRAND_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SKIN_MARK }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
