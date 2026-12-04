/**
 * The "Merlin, A Familiar Way In" brand (the reskin, owner go-ahead 2026-11-30) behind one switch, RN_SKIN:
 *
 *   RN_SKIN=1       on for everyone: the new landing page for visitors, and the new tokens and fonts
 *                   on the new design's pages (app/post/ui3, data-skin="merlin" on its root).
 *   RN_SKIN=optin   on for admins only (RN_ADMIN_EMAILS) in the app. Visitors keep today's landing
 *                   page; the new one can be previewed at /?skin=1 (middleware.ts keeps that choice in
 *                   a cookie, /?skin=0 drops it). Nothing else changes for anyone.
 *   unset           today's look, unchanged: nothing below is sent.
 *
 * Pure: no Node imports, so the server, the middleware, the routes and the tests read the same rule.
 */
export type SkinMode = "off" | "optin" | "on";
export function skinMode(): SkinMode {
  const v = (typeof process !== "undefined" ? process.env.RN_SKIN ?? "" : "").trim().toLowerCase();
  return /^(1|on|true|yes)$/.test(v) ? "on" : v === "optin" ? "optin" : "off";
}
const adminEmail = (email: string | null | undefined) => {
  const admins = (typeof process !== "undefined" ? process.env.RN_ADMIN_EMAILS ?? "" : "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
};
/** Is the new brand on for this member (by their email: an admin, under optin). */
export const skinFor = (email: string | null | undefined, mode: SkinMode = skinMode()): boolean => mode === "on" || (mode === "optin" && adminEmail(email));
/** The cookie that tells the page, before any answer arrives, to draw the new landing page (set by middleware.ts). Says nothing about anyone. */
export const SKIN_COOKIE = "rn_skin";
/** The attribute value on the new design's root that selects the brand's tokens (app/post/ui3/skin.css). */
export const SKIN_ATTR = "merlin";
/**
 * The public pages' brand (app/legal/brand.css): app/layout.tsx runs this in <head> before the first paint. It marks <html>
 * with data-brand="merlin" when the SKIN_COOKIE that middleware.ts sends with the same answer says the brand is on for this
 * browser (everyone under RN_SKIN=1, a preview under optin, never when off). Static pages (the 404, Remove my name) read it too.
 */
export const BRAND_ATTR = "data-brand";
export const BRAND_SCRIPT = `try{if(/(?:^|;\\s*)${SKIN_COOKIE}=1(?:;|$)/.test(document.cookie))document.documentElement.setAttribute("${BRAND_ATTR}","${SKIN_ATTR}")}catch(e){}`;
