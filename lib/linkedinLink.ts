/**
 * Where "Message on LinkedIn" really goes: the person's own profile when their link is one, else a people search for
 * them by name. Never LinkedIn's home page, which is where an empty or broken profile link lands. Pure.
 *
 * LinkedIn documents no link that opens a message window to someone, or fills one in (looked up Dec 23, 2026: its
 * documented link is the share page, and its messaging is for approved partners). So the note is copied, the profile
 * opens, and the member taps Message there and pastes it.
 */

export interface LinkedInGo {
  href: string;
  kind: "profile" | "search";
}

/** LinkedIn's internal member ids, as Sales Navigator links carry them: they open no public profile. */
const SALES_ID = /^ac[wo]aa[a-z0-9_-]{10,}$/i;
/** A profile's own name in its link: letters of any alphabet, digits, dashes. */
const SLUG = /^[\p{L}\p{M}\p{N}_-]{3,100}$/u;

/** The profile's name from a link or a bare slug, or null when it isn't one ("/pub/" links, "/in/" alone, a company page). */
export function profileSlugOf(v: string | null | undefined): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  let s: string;
  const m = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/in\/+([^/?#\s]+)/i.exec(raw);
  if (m) s = m[1];
  else if (/[/:?#\s]|linkedin\.com/i.test(raw)) return null;
  else s = raw;
  // "jos%C3%A9-ruiz", and one encoded twice.
  for (let i = 0; i < 2 && s.includes("%"); i++) {
    try {
      s = decodeURIComponent(s);
    } catch {
      return null;
    }
  }
  s = s.normalize("NFC").replace(/^[/\s]+|[/\s]+$/g, "");
  return SLUG.test(s) && !SALES_ID.test(s) && !/^[-_]+$/.test(s) ? s : null;
}

/** The people search for someone, by name and the company when it is known. */
export const linkedinSearch = (name: string, company?: string | null): string =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([name, company].map((x) => String(x ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" "))}`;

/** Their profile when the link is one, else the search. */
export function linkedinGo(o: { link?: string | null; name: string; company?: string | null }): LinkedInGo {
  const slug = profileSlugOf(o.link);
  return slug ? { href: `https://www.linkedin.com/in/${encodeURIComponent(slug)}/`, kind: "profile" } : { href: linkedinSearch(o.name, o.company), kind: "search" };
}
