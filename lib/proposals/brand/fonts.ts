/**
 * The letters of a proposal: which free font stands in for a company's own, and the @font-face rules for the ones a page uses.
 *
 * Most companies' heading fonts are private, so the page uses a free one with the same feel. All seven are kept on our own
 * server (public/fonts/brand, each under the SIL Open Font License: see public/fonts/brand/LICENSES.txt), Latin letters only,
 * as one variable woff2 each. A page loads only the one or two it uses. Pure: the client's page and the editor use it.
 */
import type { FontKey, Letters } from "./types";

export interface FontFile {
  /** The family name in our style sheets. Never the plain name, so a font on the visitor's own computer is not used in its place. */
  family: string;
  file: string;
  /** What the file weighs, in bytes (scripts/test-brand2.mts reads the file and checks it). */
  bytes: number;
  weight: string;
  stretch?: string;
  /** What a browser shows until the file is in. */
  spare: string;
}
export const FONT_FILES: Record<FontKey, FontFile> = {
  jakarta: { family: "Brand Jakarta", file: "/fonts/brand/plus-jakarta-sans.woff2", bytes: 27348, weight: "200 800", spare: "system-ui, sans-serif" },
  inter: { family: "Brand Inter", file: "/fonts/brand/inter.woff2", bytes: 48368, weight: "100 900", spare: "system-ui, sans-serif" },
  figtree: { family: "Brand Figtree", file: "/fonts/brand/figtree.woff2", bytes: 20156, weight: "300 900", spare: "system-ui, sans-serif" },
  redhat: { family: "Brand Red Hat", file: "/fonts/brand/red-hat-display.woff2", bytes: 30672, weight: "300 900", spare: "system-ui, sans-serif" },
  grotesk: { family: "Brand Grotesk", file: "/fonts/brand/space-grotesk.woff2", bytes: 22288, weight: "300 700", spare: "system-ui, sans-serif" },
  fraunces: { family: "Brand Fraunces", file: "/fonts/brand/fraunces.woff2", bytes: 67380, weight: "100 900", spare: "Georgia, serif" },
  archivo: { family: "Brand Archivo", file: "/fonts/brand/archivo.woff2", bytes: 90104, weight: "100 900", stretch: "62% 125%", spare: "system-ui, sans-serif" },
};
/** The font-family value for a page's style sheet. */
export const familyOf = (k: FontKey): string => `"${FONT_FILES[k].family}", ${FONT_FILES[k].spare}`;
/** The @font-face rules for the fonts a page uses. Nothing else is loaded. */
export const fontFaces = (keys: readonly FontKey[]): string =>
  [...new Set(keys)]
    .filter((k) => FONT_FILES[k])
    .map((k) => {
      const f = FONT_FILES[k];
      return `@font-face{font-family:"${f.family}";src:url(${f.file}) format("woff2");font-weight:${f.weight};${f.stretch ? `font-stretch:${f.stretch};` : ""}font-style:normal;font-display:swap}`;
    })
    .join("");

/** How a heading is set: weight, tracking multiplier, line height, size multiplier and width. */
export interface Cut {
  hw: number;
  tr: number;
  lh: number;
  scale: number;
  hs: string;
}
export interface Face extends Cut {
  font: FontKey;
}
const cut = (font: FontKey, hw: number, tr: number, more: Partial<Cut> = {}): Face => ({ font, hw, tr, lh: 1.05, scale: 1, hs: "normal", ...more });
export const FACE = {
  serif: cut("fraunces", 550, 0.6, { lh: 1.07 }),
  narrow: cut("archivo", 800, 0.3, { lh: 0.98, scale: 1.14, hs: "72%" }),
  wide: cut("archivo", 700, 0.7, { hs: "100%" }),
  mono: cut("grotesk", 600, 0.85),
  soft: cut("figtree", 700, 0.7),
  round: cut("jakarta", 700, 0.95),
  display: cut("redhat", 700, 0.8),
  plain: cut("inter", 700, 0.8),
} as const;
export type FaceKey = keyof typeof FACE;

/** The names designers know, by the feel they have. The first line that matches wins. */
const NAMES: [RegExp, FaceKey][] = [
  [/open ?sans|noto ?sans|source ?sans|pt ?sans|merriweather ?sans|fira ?sans|ibm ?plex ?sans|dm ?sans|sans[- ]?serif$/i, "plain"],
  [/\bschmal\b|\bslim\b|headline ?gothic|druk|knockout|bebas|oswald|league ?gothic|fjalla|pathway|antonio|teko|big ?shoulders|saira ?(extra)?cond|condensed|compressed|narrow|impact|\banton\b|trade ?gothic|din ?(next|pro|2014|condensed)|barlow ?cond|roboto ?cond|alternate ?gothic|franklin ?gothic ?(cond|comp)/i, "narrow"],
  [/\bspan\b|besley|clarendon|\bneuton\b|\bportrait\b|\bnantes\b|\bcalluna\b|\bcharter\b|\bcaecilia\b|\bepica\b|\bvollkorn\b|\bcinzel\b|\bmarcellus\b|\bprata\b|\bgilda\b|\bforum\b|boogy|means|ivory|tiempos|canela|recoleta|cooper|caslon|garamond|times|georgia|playfair|\blora\b|merriweather|freight ?(text|display|big)|gt ?super|\bnoe\b|domaine|lyon|publico|cormorant|libre ?baskerville|baskerville|bodoni|didot|crimson|\bspectral\b|dm ?serif|source ?serif|noto ?serif|pt ?serif|roboto ?serif|roboto ?slab|\bzilla\b|bitter|arvo|rokkitt|josefin ?slab|sentinel|mercury|chronicle|cambria|palatino|minion|\bserif\b|slab|fraunces|newsreader|instrument ?serif|young ?serif|abhaya|gelasio|cardo|alegreya(?! ?sans)|\brecife\b|\bheldane\b|\bteodor\b|\bogg\b|saol|reckless|\bquincy\b|adelle(?! ?sans)|museo ?slab/i, "serif"],
  [/\bfactoria\b|sharp ?grotesk|monument|obviously|agrandir|extended|expanded|\bwide\b|archivo|degular|roc ?grotesk|\bsyne\b|unbounded|krona|michroma|eurostile/i, "wide"],
  [/\bpitch\b|space ?grotesk|\bmono\b|\bcode\b|courier|gt ?america|aeonik|diatype|jetbrains|chakra|\bsora\b|suisse|sohne|söhne|neue ?montreal|\boxanium\b/i, "mono"],
  [/sofia|effra|circular|avenir|nunito|rubik|\bcera\b|proxima|brandon|quicksand|figtree|\bmatter\b|manrope|varela|\bkarla\b|mulish|\bmuli\b|cabin|comfortaa|\blato\b|hind|\bassistant\b|\bcatamaran\b|museo ?sans|\bfs ?\w+\b|basier|greycliff|objektiv|campton|\baxiforma\b|\bmont\b|\btt ?\w+/i, "soft"],
  [/red ?hat|raleway|\bjost\b|futura|century ?gothic|\bspartan\b|didact/i, "display"],
  [/poppins|jakarta|sweet ?sans|montserrat|gilroy|gotham|outfit|urbanist|lexend|\bepilogue\b|\bkumbh\b|\bprompt\b|\bkanit\b|\bonest\b|be ?vietnam|\bbiennale\b|\bhk ?grotesk\b|\bvisby\b|\bred ?ring\b|\bgeologica\b|\bsatoshi\b|clash|general ?sans|\bcabinet\b|\bexo\b/i, "round"],
];
/** Names a browser falls back to: they say nothing about the company's own letters. */
const SPARE = /^(system-ui|ui-(sans-serif|serif|monospace|rounded)|-apple-system|blinkmacsystemfont|segoe ui.*|sans-serif|serif|monospace|cursive|fantasy|inherit|initial|unset|revert|emoji|math|apple color emoji|noto color emoji|.*icons?|fontawesome.*|font awesome.*|eicons|dashicons|slick|swiper.*)$/i;
/** The first real name in a font-family value: "Sofia-Pro, Arial, sans-serif" is "Sofia Pro". Null when it only names what every computer has. */
export function fontName(value: string | null | undefined): string | null {
  for (const raw of String(value ?? "").split(",")) {
    const n = raw
      .trim()
      .replace(/^["']+|["']+$/g, "")
      // A build tool's names: "__Inter_a1b2c3", "__inter_Fallback_a1b2c3", "fontIvoryLl", "Inter Variable".
      .replace(/^_+/, "")
      .replace(/(_fallback)?_[0-9a-f]{6}$/i, "")
      .replace(/[-_ ](fallback|variable|vf|var|webfont|regular|bold|medium|light|black|semibold|heading|body)$/i, "")
      .replace(/^font(?=[A-Z])/, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[-_]+/g, " ")
      .trim();
    if (n && !SPARE.test(n) && !SPARE.test(raw.trim().replace(/["']/g, ""))) return n.slice(0, 60);
  }
  return null;
}
/** Is the whole list a serif one, even when we do not know the name ("Marselis, Georgia, serif")? */
const saysSerif = (value: string) => /(^|,)\s*["']?(ui-)?serif["']?\s*$/i.test(value) || /georgia|times/i.test(value);
/** The free stand-in for a site's font, and whether its name was one we know. */
export function faceOf(value: string | null | undefined): { face: FaceKey; known: boolean } {
  const n = fontName(value);
  if (n) for (const [re, k] of NAMES) if (re.test(n)) return { face: k, known: true };
  if (saysSerif(String(value ?? ""))) return { face: "serif", known: !!n };
  return { face: "plain", known: /^(inter|arial|helvetica|helvetica neue|roboto|public sans|work sans|geist.*|verdana|tahoma)$/i.test(n ?? "") };
}
export const lettersOf = (k: FontKey): Letters => (k === "fraunces" ? "classic" : k === "archivo" ? "bold" : "modern");
/** The face when a member picks the feel by hand. "Modern" keeps the site's own plain letters when it has them. */
export const faceOfLetters = (l: Letters, site: FontKey): FaceKey => (l === "classic" ? "serif" : l === "bold" ? "narrow" : ((Object.keys(FACE) as FaceKey[]).find((k) => FACE[k].font === site && site !== "fraunces" && site !== "archivo") ?? "round"));
/** The face a font key stands for, when only the key was kept. */
export const faceOfFont = (k: FontKey, narrow = false): FaceKey => (k === "archivo" ? (narrow ? "narrow" : "wide") : (Object.keys(FACE) as FaceKey[]).find((f) => FACE[f].font === k) ?? "plain");
