/**
 * The "Merlin, A Familiar Way In" brand (docs/brand.md). It is the only look: there is no switch.
 *
 * Pure: no Node imports, so the server, the middleware, the routes and the tests read the same names.
 */
/** The attribute value on <html> and on the design's root that the brand's rules hang on (app/post/ui3/skin.css, app/globals.css). */
export const SKIN_ATTR = "merlin";
/** The public pages' brand attribute on <html> (app/legal/brand.css). */
export const BRAND_ATTR = "data-brand";
/** The cookie the brand's old switch set (RN_SKIN, retired): middleware.ts takes it off a browser that still has it. */
export const OLD_SKIN_COOKIE = "rn_skin";
