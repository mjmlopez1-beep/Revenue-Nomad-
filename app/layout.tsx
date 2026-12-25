import type { Metadata, Viewport } from "next";
// Self-hosted type: one family for everything, domains and links included.
import "@fontsource-variable/schibsted-grotesk/wght.css";
// The brand's face (docs/brand.md): declared here so every page can use it.
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "./globals.css";
// Sortable table headers (app/ui/sortable.tsx), here so the component stays free of a CSS import (the in-process tests load it).
import "./ui/sortable.css";
import { StyleLoad } from "./StyleLoad";
import { DemoSwitch } from "./DemoSwitch";
import { siteUrl } from "@/lib/site";
import { SKIN_ATTR } from "@/lib/skin";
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
 * content clear of the notch). The browser's own bar takes the evergreen of the sidebar.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B1D18",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The brand on every page (docs/brand.md): data-skin is what globals.css and the app's stylesheets hang the brand's
    // type, colours and buttons on; data-brand the same for the public pages (app/legal/brand.css).
    <html lang="en" data-skin={SKIN_ATTR} data-brand={SKIN_ATTR} suppressHydrationWarning>
      <body>
        <StyleLoad />
        {children}
        <DemoSwitch />
      </body>
    </html>
  );
}
