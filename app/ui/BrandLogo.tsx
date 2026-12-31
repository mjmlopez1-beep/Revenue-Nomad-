/**
 * <BrandLogo brand="google" size={20} />: a tool's real logo, wherever Merlin names it (CLAUDE.md "Name a tool, show its
 * real logo"). Each file is that company's own favicon or mark, from its own site (public/brands, its README lists every
 * source). Static files only: never a third-party icon service, never a broken image.
 *
 * Accessible: `alt` is the brand's name, or "" (decorative) when the name is written beside it (`named`). Logos that would
 * vanish on a dark page sit on a light tile there (brandLogo.css). A tool's logo never stands for Merlin itself.
 */
import "./brandLogo.css";

export const BRANDS = {
  google: { name: "Google", file: "google.png" },
  gmail: { name: "Gmail", file: "gmail.png" },
  "google-calendar": { name: "Google Calendar", file: "google-calendar.png" },
  "google-drive": { name: "Google Drive", file: "google-drive.svg" },
  linkedin: { name: "LinkedIn", file: "linkedin.svg" },
  claude: { name: "Claude", file: "claude.png" },
  chatgpt: { name: "ChatGPT", file: "chatgpt.png" },
  slack: { name: "Slack", file: "slack.png" },
  granola: { name: "Granola", file: "granola.png" },
  fathom: { name: "Fathom", file: "fathom.png" },
  stripe: { name: "Stripe", file: "stripe.png" },
  "revenue-nomad": { name: "Revenue Nomad", file: "revenue-nomad.png" },
  clay: { name: "Clay", file: "clay.png" },
  webflow: { name: "Webflow", file: "webflow.svg" },
  wordpress: { name: "WordPress", file: "wordpress.svg" },
  wix: { name: "Wix", file: "wix.svg" },
  squarespace: { name: "Squarespace", file: "squarespace.svg" },
  shopify: { name: "Shopify", file: "shopify.svg" },
  hubspot: { name: "HubSpot", file: "hubspot.svg" },
  framer: { name: "Framer", file: "framer.svg" },
  godaddy: { name: "GoDaddy", file: "godaddy.svg" },
  ghost: { name: "Ghost", file: "ghost.svg" },
  drupal: { name: "Drupal", file: "drupal.svg" },
  lovable: { name: "Lovable", file: "lovable.svg" },
  replit: { name: "Replit", file: "replit.svg" },
  v0: { name: "v0", file: "v0.svg" },
} as const;
export type Brand = keyof typeof BRANDS;
export const BRAND_KEYS = Object.keys(BRANDS) as Brand[];
export const isBrand = (b: string): b is Brand => b in BRANDS;
/** The file's address under the public site (emails use it with the site's base in front). */
export const brandSrc = (b: Brand) => `/brands/${BRANDS[b].file}`;

export function BrandLogo({ brand, size = 18, named = false, className }: { brand: Brand; size?: number; /** The brand's name is written beside it: decorative. */ named?: boolean; className?: string }) {
  const b = BRANDS[brand];
  return (
    <span className={`brand-logo brand-${brand}${className ? ` ${className}` : ""}`} style={{ width: size, height: size }} data-brand={brand}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={brandSrc(brand)} alt={named ? "" : b.name} width={size} height={size} decoding="async" draggable={false} />
    </span>
  );
}
