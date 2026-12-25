/**
 * What a company's brand is on a proposal (RN_P3_BRAND, on top of RN_PROPOSALS3).
 * Types and fixed lists only. No imports, so the client's page, the editor and the server can all use them.
 *
 * How the pieces fit:
 *   BrandRead    what a company's website gave: logo, colors, letters, corners, how sure we are, and what to ask.
 *   BrandPicks   what the member changed by hand. A pick always wins over what was read.
 *   PageBrand    the finished look: every color the page needs, the letters, the corners, the logo.
 *                `pageBrand(read, picks)` in ./look.ts makes it, and that file is pure. PageBrand is what the
 *                client's page is given and what is frozen with a send; the PDF and an email's header can wear
 *                the same one (a logo as a PNG: logoPng in ./picture.ts).
 *   Two brands   a proposal carries the client's and the member's own firm's, both made the same way. The page
 *                wears one (`page`); the other goes along (`other`) once the member has said it is theirs.
 *   BrandView    everything the editor's Look panel needs, in one answer.
 *   BrandChange  what the editor sends back: POST /api/proposals3 { op: "brand", id, rev?, ...BrandChange }.
 */

/* ---------- the fixed lists ---------- */

/** The free fonts we host (public/fonts, ./fonts.ts). A proposal loads only the one or two it uses. */
export const FONT_KEYS = ["jakarta", "inter", "figtree", "redhat", "grotesk", "fraunces", "archivo"] as const;
export type FontKey = (typeof FONT_KEYS)[number];
/** Letters, as the member picks them. Each is a family feel; the exact font comes from the company's own site when it was read. */
export const LETTERS = ["modern", "classic", "bold"] as const;
export type Letters = (typeof LETTERS)[number];
export const LETTERS_SAY: Record<Letters, string> = { modern: "Modern", classic: "Classic", bold: "Bold" };
export const CORNERS = ["square", "soft", "round"] as const;
export type Corners = (typeof CORNERS)[number];
export const CORNERS_SAY: Record<Corners, string> = { square: "Square", soft: "Soft", round: "Round" };
/** Whose look the page wears: the client's, or the member's own firm's. */
export type Whose = "client" | "yours";
/** The largest logo file a member can upload, in bytes, and what is said to a larger one. */
export const LOGO_FILE_MAX = 2 * 1024 * 1024;
export const LOGO_TOO_BIG = "That logo is over 2 MB. Save a smaller copy and try again.";

/* ---------- what a website gave ---------- */

/** Every color is "#rrggbb" in lower case. */
export interface BrandColor {
  hex: string;
  /** Where it was seen: in the logo, the tab icon, the buttons, a large part of the first screen, the site's own settings (theme color, style sheet), or typed by the member. */
  from: "logo" | "icon" | "button" | "page" | "site" | "yours";
  /** The part of the first screen it covers, 0 to 1, when that was measured. */
  share?: number;
}

export interface BrandLogo {
  /** Short and stable within one read ("l1"), or "up" for an upload. What a pick names. */
  id: string;
  /** A picture that needs nothing else: a data URL of a cleaned SVG, a PNG, a JPG or a WebP. Use it in an <img>, never inline. */
  src: string;
  /** Its own width and height, for sizing without a jump. */
  w: number;
  h: number;
  /** Can every part of it be made out on a white ground, and on the page's deep color? */
  onLight: boolean;
  onDark: boolean;
  /** A symbol with no name in it: the page writes the company's name beside it. */
  mark: boolean;
  from: "site" | "upload";
  /** Its main colors with the part of it each covers (0 to 1), so any ground can be checked. */
  colors?: [string, number][];
  /** Colors that sit inside its other colors (letters cut into a badge): lost on their own color, they still read as holes. */
  inner?: string[];
  /** It comes on a solid ground of its own (a JPG, a filled box): that color. */
  box?: string;
  /** A photo or a drawing from edge to edge: its colors are not the company's. */
  photo?: true;
}

/** One tap on a question. `pick` is what to send back as it is: { op: "brand", id, rev, ...choice.pick }. */
export interface BrandChoice {
  /** What the button says ("This one", "larkfield.example", "Dark blue"). */
  label: string;
  pick: BrandChange;
  /** A swatch to draw. */
  hex?: string;
  /** A logo to draw, and the ground it can be read on. */
  src?: string;
  ground?: "light" | "dark";
}
/** Something we are not sure about. The page already has a safe look, so a question never blocks a send. */
export interface BrandAsk {
  what: "company" | "logo" | "color";
  /** The question, in full ("Which color is Larkfield's?"). */
  say: string;
  /** Up to 4. May be empty for a logo (upload one) or a company (type their website). */
  choices: BrandChoice[];
}

export interface BrandLook {
  /** The cover and the price section. */
  deep: string;
  /** Buttons, the headline's first line and the marks. */
  accent: string;
  letters: Letters;
  corners: Corners;
  /** The fonts for headings and for everything else. Often the same one. */
  head: FontKey;
  body: FontKey;
  /** Button corners in pixels, as the site draws them (0 to 99). */
  radius: number;
  /** A second color for small marks on white, when the cover and the accent are other colors. */
  mark?: string;
  /** How the headings are cut (./fonts.ts FACE), when the font alone does not say (narrow or wide). */
  face?: string;
  /** What the site stands on (a navy, a forest, a near-black, a deeper shade of its color), for a color too light to carry words. */
  darks?: string[];
  /** The dark its words are written in. */
  ink?: string;
}

export interface BrandRead {
  v: 1;
  domain: string;
  /** The company's name as its own site gives it, or null. */
  name: string | null;
  /** What the page calls itself (its title, the names it gives) and the words of its logo: does it name the client? (./whose.ts) */
  says?: { page: string[]; logo?: string };
  /** "site": the look is theirs. "plain": nothing we trust was found, so the look is a clean neutral one. */
  source: "site" | "plain";
  /** The logo in use, or null (the page writes the company's name). */
  logo: BrandLogo | null;
  /** Other logos found that may be theirs, best first. */
  logos: BrandLogo[];
  /** Colors found, best first, for the editor's swatches. */
  colors: BrandColor[];
  /** The company's main color and its second one, when they were found. */
  main?: string;
  second?: string;
  look: BrandLook;
  /** Are we sure of each? False comes with a question in `ask`. */
  sure: { logo: boolean; color: boolean };
  /** How sure, 0 to 1. For tests and for the member's "why", never shown as a number. */
  trust: { logo: number; color: number; second: number; letters: number; corners: number };
  ask?: BrandAsk[];
  /** Why the look is plain, in a sentence for the member ("larkfield.example is not answering."). */
  why?: string;
  /** When it was read (ISO). */
  at: string;
}

/* ---------- what the member picks ---------- */

export interface BrandPicks {
  /** Any color. The page keeps every word readable on it. */
  main?: string;
  second?: string;
  /** A logo found (its id), one uploaded, or "none" (the company's name in letters). */
  logo?: string;
  /** The uploaded logo, when there is one. */
  upload?: BrandLogo;
  letters?: Letters;
  corners?: Corners;
}

/** What the editor sends. Only what changed. null puts one thing back to what was read. */
export interface BrandChange {
  whose?: Whose;
  /** The company's website, typed in any form: it is read, and the look starts again from there. */
  site?: string;
  /** A hex, with or without "#", 3 or 6 digits. */
  main?: string | null;
  second?: string | null;
  logo?: string | null;
  letters?: Letters | null;
  corners?: Corners | null;
  /** Put everything back to what was read. */
  reset?: true;
}

/* ---------- what the page is given ---------- */

/**
 * Every value the page's style sheet reads, as custom properties (themeVars in ./look.ts): theme.cover is var(--k-cover).
 * Each "on" color reads on its ground at 4.5 to 1 or better, whatever was picked (scripts/test-brand2.mts).
 */
export interface BrandTheme {
  /** The cover, its words, its quiet words, a hairline, an unlit mark and a quiet button on it. */
  cover: string;
  on: string;
  on2: string;
  cl: string;
  off: string;
  dk: string;
  /** The accent on the cover (marks, the headline's first line, a button) and the words on that button. */
  acc: string;
  onacc: string;
  /** The deep section (the price), its words, quiet words, hairline and quiet button. */
  deep: string;
  ondeep: string;
  deep2: string;
  deepl: string;
  deepb: string;
  /** The button on the deep section, and its words. */
  accd: string;
  onaccd: string;
  /** The button on white, and its words. */
  accb: string;
  onaccb: string;
  /** Words on white and on the tint, quiet words there, the tint, a hairline, an unlit mark, and the accent as a mark on white. */
  ink: string;
  soft: string;
  tint: string;
  line: string;
  off2: string;
  accw: string;
  /** font-family values, ready to use ('"Fraunces", Georgia, serif'). */
  head: string;
  body: string;
  /** Heading weight, tracking multiplier, line height, size multiplier and font-stretch. */
  hw: number;
  tr: number;
  lh: number;
  scale: number;
  hs: string;
  /** Button corners and card corners ("8px"). */
  r: string;
  rc: string;
}

export interface PageBrand {
  /** The name to write when there is no logo, and the logo's alt text. Never empty. */
  name: string;
  theme: BrandTheme;
  /** The logo and the size to draw it at, in pixels (a computer; a phone uses 0.87 of it). Null: write the name. */
  logo: { src: string; w: number; h: number; mark: boolean } | null;
  /** The logo cannot be read on the cover, so the header is a white strip. */
  strip: boolean;
  /** The fonts to load, one or two. fontFaces(fonts) in ./fonts.ts gives the @font-face rules. */
  fonts: FontKey[];
}

/* ---------- what the editor gets ---------- */

export interface BrandView {
  whose: Whose;
  /** One tile each under "Whose look?". `ready` is false until there is a website to read, or a logo. */
  client: { name: string; site: string | null; ready: boolean; logo: string | null; deep: string; strip: boolean };
  yours: { name: string; site: string | null; ready: boolean; logo: string | null; deep: string; strip: boolean };
  /** The look in use now, and its mark: sharing sends the mark back, so a look nobody has seen is never sent. */
  page: PageBrand;
  mark: string;
  /** The swatches to offer: what was found, best first, then the member's own colors. */
  colors: BrandColor[];
  /** What is in use, for marking the right tile. */
  main: string;
  second: string;
  letters: Letters;
  corners: Corners;
  /** The logos to offer, the one in use first. */
  logos: BrandLogo[];
  logo: string | null;
  /** What the member changed by hand, so "Put it back" shows only when it does something. */
  changed: ("main" | "second" | "logo" | "letters" | "corners")[];
  ask: BrandAsk[];
  /** Why the look is plain, when it is. */
  why?: string;
  /** The website being read right now. What it gives shows by itself: ask for the proposal again in a few seconds. */
  reading?: string;
  /** The other brand's website is being read: its tile is worth asking for again. */
  soon?: true;
}

/**
 * The member's own firm's look: their website and what they changed by hand. It is kept in their library (State.p3lib), private
 * to them, and every proposal of theirs that wears "Yours" uses it, so it is set right once.
 */
export interface OwnBrand {
  /** "" when they have no website: an uploaded logo and picked colors are enough. */
  site: string;
  picks: BrandPicks;
  at: string;
}
/** What a proposal keeps (StoredProposal.p3.look). The reads themselves are kept by website, once for everyone; only the picks are the member's. */
export interface KeptLook {
  whose: Whose;
  /** What the member changed on the client's look, on this proposal. Their own firm's changes are in OwnBrand. */
  picks: BrandPicks;
  /** The finished look as last made, so opening a proposal never waits on a website. */
  page: PageBrand;
  /**
   * Where the client's website comes from: the member typed it, or it stands on the client's record. Its page must still name the
   * client, or Merlin asks. `sure`: the member answered "Yes, it is".
   */
  said?: { site: string; name: string; sure?: true };
  /** Whose the picks are: the client's name when they were made. Another client's logo and colors are not this one's. */
  for?: string;
  /** This proposal had a look from before the switch (P3.brand): it stays there as it was. */
  had?: true;
  /**
   * The other of the two brands, finished the same way: the member's own firm's when the page wears the client's, and the
   * client's when it wears theirs. Absent until it is known: a firm's look Merlin only guessed at never goes to a client.
   */
  other?: PageBrand;
}
