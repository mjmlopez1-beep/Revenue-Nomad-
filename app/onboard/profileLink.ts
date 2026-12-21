/**
 * The profile link on set-up's start screen (AutoSetup.tsx "Use your LinkedIn profile", "Use your Revenue Nomad profile"):
 * what is wrong with what was pasted, said in one line under the box. Pure, so scripts/test-onbfix.mts checks it.
 */

/** Said under the profile link when what was pasted isn't a web address at all. */
export const LINK_SHAPE = "That doesn't look like a link. Paste the address from your browser.";
/** A web address in shape (a host with a dot, an optional path), with or without https://. Empty is fine: the link is optional. */
export const linkShaped = (t: string) => !t.trim() || /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(t.trim());
/** Said when a link was pasted but it is another website's (stress test, Dec 21, 2026: it advanced to an empty form). */
export const LINK_NOT_LINKEDIN = "That is not a LinkedIn profile link.";
export const LINK_NOT_RN = "That is not a Revenue Nomad profile link.";
/** What is wrong with the profile link for this way in, or null: not a link at all, or a link to another site. */
export function linkSay(way: "linkedin" | "rn" | null, t: string): string | null {
  const v = t.trim();
  if (!v) return null;
  if (!linkShaped(v)) return LINK_SHAPE;
  const host = v.toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:]/)[0].replace(/^(www|[a-z]{2})\./, "");
  if (way === "linkedin" && !(host === "linkedin.com" && /\/(in|pub)\/[^/?#\s]+/i.test(v))) return LINK_NOT_LINKEDIN;
  if (way === "rn" && host !== "revenuenomad.com" && !host.endsWith(".revenuenomad.com")) return LINK_NOT_RN;
  return null;
}
