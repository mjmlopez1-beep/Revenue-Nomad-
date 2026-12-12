/**
 * The brand's type and rules for the public pages (brand.css), imported by their page files and the 404, never by a
 * file the checks import. The fonts only download where brand.css uses them, so with the brand off nothing loads.
 */
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource/young-serif/400.css";
import "./brand.css";
// The signing pages' own old-palette literals in the brand's, under data-skin (scripts/make-skin-legacy.mts).
import "../post/ui3/skin-legacy.css";
