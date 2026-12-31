/**
 * What a public homepage was made with (RN_LOOK_SITE), from the page's own code: a guess the member confirms. Whether Merlin's code is on
 * it. The page is data: read, never run, never followed, and nothing of it is kept but the builder's name. Pure.
 */
import { BUILDERS } from "./siteSteps";

/** A more telling sign comes first: a website made with a builder may well run on a host of its own. */
const MADE: readonly [string, RegExp][] = [
  ["webflow", /data-wf-site=|content="Webflow"/i],
  ["framer", /framerusercontent\.com|content="Framer/i],
  ["squarespace", /static1\.squarespace\.com|squarespace-cdn\.com/i],
  ["wix", /static\.wixstatic\.com|static\.parastorage\.com|content="Wix\.com/i],
  ["hubspot", /hubspotusercontent|content="HubSpot"/i],
  ["ghost", /<meta name="generator" content="Ghost/i],
  ["duda", /irp\.cdn-website\.com|dudamobile/i],
  ["drupal", /content="Drupal|data-drupal-/i],
  ["godaddy", /img1\.wsimg\.com|content="Starfield Technologies/i],
  ["wordpress", /\/wp-content\/|\/wp-includes\/|content="WordPress/i],
  ["lovable", /lovable\.app|lovableproject\.com|gptengineer/i],
  ["replit", /replit\.app|replit\.com\/public/i],
  ["base44", /base44\.(com|app)/i],
  ["bolt", /bolt\.host|bolt\.new/i],
  ["emergent", /emergent(agent)?\.(sh|com)/i],
  ["v0", /content="v0\.(app|dev)"/i],
  ["code", /\/_next\/static\/|\/_astro\/|\/_nuxt\/|src="\/assets\/index-[\w-]+\.js"/i],
];
/** The words a visitor reads can name any builder: only the page's own tags say what made it. */
export const madeWith = (html: string): string | null => {
  const code = (html.match(/<(?:!doctype|html|head|link|script|meta|img|div|body)\b[^>]*>/gi) ?? []).join("\n");
  return MADE.find(([, r]) => r.test(code))?.[0] ?? null;
};
/** The website's own key is in the page's code. */
export const hasLine = (html: string, key: string): boolean => html.includes(key);
/** What a member may say it is built with: one of the builders Merlin has words for, or "else". Null: not one of them. */
export const builderKey = (raw: unknown): string | null => (raw === "else" ? "else" : (BUILDERS.find((b) => b.key === raw)?.key ?? null));
