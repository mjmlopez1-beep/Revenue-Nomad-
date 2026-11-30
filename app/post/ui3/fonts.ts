/**
 * The new design's fonts, bundled with the app (no Google Fonts link): Fraunces for display (every
 * axis: weight, optical size and SOFT, and its italic), Geist for text, Geist Mono for small labels.
 * Imported only by the new design's own modules (shell/Ui3Shell), so the current look loads none of them.
 */
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/fraunces/full-italic.css";
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import "./ui3.css";
// The "A familiar way in" brand (RN_SKIN): Plus Jakarta Sans and Young Serif, and its tokens. Its rules match only
// under data-skin="merlin" on the new design's root, and a font loads only when a rule uses it, so with the switch off nothing changes.
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource/young-serif/400.css";
import "./skin.css";
