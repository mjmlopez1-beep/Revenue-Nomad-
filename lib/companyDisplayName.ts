/**
 * A company's name as Merlin shows it (owner audit 2026-12-03, fix 17). Names scraped from a site's
 * title carry its tagline ("WorkCompass - Easy to use Performance Management software"), and a few
 * start in lowercase by a slip ("lucen Software"). Shown, they read as low-quality data.
 *
 *   displayCompanyName   the brand alone: a " - tagline", " | tagline", " – tagline", " · tagline" or
 *                        ": tagline" tail dropped when the part before it reads as a brand (one to five
 *                        words, not "Home" or "Welcome") and the tail reads as a tagline (two words or
 *                        more); the first letter capitalised when the name starts in lowercase and is not
 *                        a brand written that way (eBay, iCIMS, monday.com).
 *
 *   tidyCompanyName      a name read off a page with a link's own words on it (live audit, Dec 2026: "acme.com/ (opens in
 *                        new tab)" was a company's name): the note for a screen reader dropped, and a web address
 *                        ("https://www.acme.com/") as the name in it ("Acme"). A name with neither comes back as it was:
 *                        "monday.com" and "TEST - delete me" stay whole. Never on a name a member typed: only
 *                        withoutLinkNote is, since an address they type is how their company is found (lib/table.ts add).
 *
 * Display only: what is stored is never rewritten here (lib/table.ts graph() shows the clean name and
 * keeps the stored one as it was). A name that doesn't fit the rules comes back as it was.
 */

/** Brands written in lowercase on purpose (compared in lowercase). CamelCase ones (eBay, iCIMS) and domains keep their case by rule. */
const LOWER_BRANDS = new Set(["monday.com", "hims & hers", "hims", "dbt labs", "npm", "bitly", "tinybuild", "e.l.f. beauty", "adidas"]);

/** The part before a separator that is a page's words, not a brand ("Home | Acme"). */
const NOT_BRAND = /^(home|homepage|home page|welcome|official site|official website|index|main|untitled)$/i;

/** " - ", " | ", " – ", " — ", " · " with spaces around, or ": " after a word. Never a hyphen inside a name (Coca-Cola). */
const SEP = /\s+[-|–—·]\s+|\s*\|\s*|:\s+/;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

function brandHead(name: string): string {
  const m = SEP.exec(name);
  if (!m || m.index === 0) return name;
  const head = name.slice(0, m.index).trim();
  const tail = name.slice(m.index + m[0].length).trim();
  if (!head || !tail) return name;
  const hw = words(head);
  // The head reads as a brand: a letter in it, one to five words, not a page's words.
  if (!/\p{L}/u.test(head) || hw.length > 5 || head.length > 48 || NOT_BRAND.test(head)) return name;
  // The tail reads as a tagline: two words or more ("Acme - Robotics" stays as it is).
  if (words(tail).length < 2) return name;
  return head;
}

function capitalised(name: string): string {
  const first = name.charAt(0);
  if (!/\p{Ll}/u.test(first)) return name;
  if (LOWER_BRANDS.has(name.toLowerCase())) return name;
  // eBay, iCIMS, iRobot: written that way on purpose.
  if (/^\p{Ll}\p{Lu}/u.test(name)) return name;
  // monday.com, deel.io: a brand that is its domain.
  if (/^[a-z0-9-]+\.[a-z]{2,}\b/.test(name)) return name;
  return first.toUpperCase() + name.slice(1);
}

/** What a link says for a screen reader, copied along with its text. */
export const LINK_NOTE = /\s*[([]?\s*\b(?:external link[,;:]?\s*)?(?:opens?|opening)\s+(?:in|an?)\s+(?:an?\s+)?(?:new|external|another)\s+(?:browser\s+)?(?:tab|window|site)\b\.?\s*[)\]]?/gi;
/** A whole web address: a scheme, "www." or a path says it is one, never a brand that is its domain ("monday.com"). */
const ADDRESS = /^(?:https?:\/\/(?:www\.)?|www\.)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?:[/?#]\S*)?$/i;

/** A name without the note a link carries for a screen reader, which nobody types: it came along with a paste. */
export const withoutLinkNote = (name: string): string => name.replace(LINK_NOTE, " ").replace(/\s+/g, " ").trim() || name.trim();

/** A name without a link's own words on it (see the header). */
export function tidyCompanyName(raw: string | null | undefined): string {
  const was = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!was) return raw ?? "";
  const name = was.replace(LINK_NOTE, " ").replace(/\s+/g, " ").trim();
  // Nothing but the note: it is all there is, so it stays.
  if (!name) return was;
  const m = ADDRESS.exec(name);
  if (!m || name.toLowerCase() === m[1].toLowerCase()) return name;
  const parts = m[1].toLowerCase().split(".");
  // The name in the address: the part before its ending ("shop.acme.co.uk" is acme).
  const tail = parts.length > 2 && /^(?:co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]) ? 3 : 2;
  const label = parts[Math.max(0, parts.length - tail)];
  return label
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** The brand name to show for a stored company name (see the header). */
export function displayCompanyName(raw: string | null | undefined): string {
  const name = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!name) return raw ?? "";
  return capitalised(brandHead(tidyCompanyName(name)));
}
