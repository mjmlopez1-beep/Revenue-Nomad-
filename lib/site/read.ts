/**
 * What a public homepage says: the builder it was made with, the words of its menu, and whether Merlin's link and line are on it.
 * Everything in a page is data: read, never run, never followed. Pure.
 */
import { typedAs } from "./hand";

const MADE: readonly [string, RegExp][] = [
  ["webflow", /data-wf-site=|content="Webflow"/i],
  ["framer", /framerusercontent\.com|content="Framer/i],
  ["squarespace", /static1\.squarespace\.com|squarespace-cdn\.com/i],
  ["shopify", /cdn\.shopify\.com|Shopify\.theme/],
  ["wix", /static\.wixstatic\.com|content="Wix\.com/i],
  ["hubspot", /hubspotusercontent|content="HubSpot"/i],
  ["ghost", /<meta name="generator" content="Ghost/i],
  ["duda", /irp\.cdn-website\.com|dudamobile/i],
  ["drupal", /content="Drupal|data-drupal-/i],
  ["godaddy", /img1\.wsimg\.com|content="Starfield Technologies/i],
  ["wordpress", /\/wp-content\/|\/wp-includes\//i],
  ["lovable", /lovable\.app|lovableproject\.com|gptengineer/i],
  ["replit", /replit\.app|replit\.com\/public/i],
  ["base44", /base44\.(com|app)/i],
  ["bolt", /bolt\.host|bolt\.new/i],
  ["emergent", /emergent(agent)?\.(sh|com)/i],
];
/** The builder a page was made with, or null. A guess the member confirms. */
export const madeWith = (html: string): string | null => {
  // The words a visitor reads can name any builder: only the page's own code says what made it.
  const code = (html.match(/<(?:!doctype|html|head|link|script|meta|img|div|body)\b[^>]*>/gi) ?? []).join("\n");
  return MADE.find(([, r]) => r.test(code))?.[0] ?? typedAs(/<meta[^>]+name="generator"[^>]+content="([^"]{1,40})"/i.exec(html)?.[1] ?? "")?.key ?? null;
};

const bare = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, "");
const text = (x: string) => x.replace(/<svg\b[\s\S]*?<\/svg>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
const menus = (h: string) => [...h.matchAll(/<(header|nav)\b[\s\S]*?<\/\1\s*>/gi), ...h.matchAll(/<div\b[^>]*role="(?:banner|navigation)"[\s\S]{0,30000}/gi)].map((m) => m[0]);
function links(h: string, base: string): { t: string; u: URL }[] {
  return [...h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)].flatMap((m) => {
    const raw = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[1]);
    try {
      return raw ? [{ t: text(m[2]), u: new URL((raw[1] ?? raw[2]).replace(/&amp;/g, "&"), base) }] : [];
    } catch {
      return [];
    }
  });
}
const plain = (h: string) => h.toLowerCase().replace(/^www\./, "");
/** The main menu's links, for the member to check (lib/proof/menu.ts): its words and where each one leads. */
export function menuLinks(html: string, base: string): { t: string; u: string }[] {
  const home = new URL(base);
  for (const b of menus(bare(html))) {
    const seen = new Set<string>();
    const out = links(b, base).filter((l) => {
      const k = l.t.toLowerCase();
      if (!l.t || l.t.length > 24 || !/^https?:$/.test(l.u.protocol) || (plain(l.u.host) === plain(home.host) && l.u.pathname === "/" && !l.u.hash) || /^(home|skip|menu|close|search|cart|case stud)/i.test(k) || seen.has(k)) return false;
      return !!seen.add(k);
    });
    if (out.length >= 2) return out.slice(0, 8).map((l) => ({ t: l.t, u: l.u.href }));
  }
  return [];
}
/** The words of the main menu, at most 4, for a picture of it. */
export function menuWords(html: string, base: string): string[] {
  const host = plain(new URL(base).hostname);
  for (const b of menus(bare(html))) {
    const out = [...new Set(links(b, base).filter((l) => l.t && l.t.length <= 18 && plain(l.u.hostname) === host && !(l.u.pathname === "/" && !l.u.hash) && !/^(home|skip|log ?in|sign|cart|search|menu|close|case stud)/i.test(l.t)).map((l) => l.t))];
    if (out.length >= 2) return out.slice(0, 4);
  }
  return [];
}
/** The page's own scripts, from its own website, at most 3: where a page that builds its menu after it opens has its words. */
export const ownScripts = (html: string, base: string): string[] =>
  [...html.matchAll(/<script\b[^>]*\bsrc="([^"]{1,500})"/gi)].flatMap((m) => {
    try {
      const u = new URL(m[1].replace(/&amp;/g, "&"), base);
      return u.host === new URL(base).host ? [u.href] : [];
    } catch {
      return [];
    }
  }).slice(0, 3);
export type Found = "yes" | "no" | "blind";
const sameAt = (a: URL, b: URL) => plain(a.host) === plain(b.host) && a.pathname.replace(/\/$/, "") === b.pathname.replace(/\/$/, "");
/**
 * Whether the menu has the link. "blind": the page builds its menu after it opens, or Merlin read only a part of it, so nobody can say
 * from here. A link outside the menu is not in the menu.
 */
export function linkIn(html: string, base: string, url: string, cut = false): Found {
  const h = bare(html);
  const at = new URL(url);
  const m = menus(h);
  const all = (m.length ? m : [h]).flatMap((b) => links(b, base));
  if (all.some((l) => sameAt(l.u, at))) return "yes";
  return cut || all.length < 2 ? "blind" : "no";
}
