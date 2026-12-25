/**
 * The look of a proposal, from a company's few colors to every color the page needs. Pure: the client's page, the editor and
 * the server all use this one, so a change shows at once in the editor and is the same everywhere.
 *
 *   dress()      main color and second color, to the cover's ground, the accent and the color of small marks
 *   theme()      ground, accent, letters and corners, to every value the style sheet reads (./types.ts BrandTheme)
 *   withLogo()   a website that could not say its color, and a logo the member gave: the logo says it
 *   pageBrand()  what a website gave and what the member picked, to the finished look
 *
 * Whatever comes in, every word reads on its ground at 4.5 to 1 or better (TEXT_PAIRS). The colors are nudged the smallest
 * step that gets there, so a brand's own color stays itself whenever it can. scripts/test-brand2.mts proves it over thousands
 * of colors, white, black, neon yellow, pale pink and two equal ones among them.
 */
import { BLACK, WHITE, another, apart, chroma, colorNames, con, hslOf, lum, mix, sameHue, strong, until } from "./color";
import { FACE, FONT_FILES, faceOfFont, faceOfLetters, familyOf, lettersOf, type Face, type FaceKey } from "./fonts";
import type { BrandAsk, BrandColor, BrandLogo, BrandLook, BrandPicks, BrandRead, BrandTheme, Corners, FontKey, Letters, PageBrand } from "./types";

/** Words on their ground: what every look must hold at 4.5 to 1. Marks and hairlines are not in it. */
export const TEXT_PAIRS: [keyof BrandTheme, keyof BrandTheme | "white"][] = [
  ["on", "cover"], ["on2", "cover"], ["acc", "cover"], ["onacc", "acc"], ["on", "dk"],
  ["ondeep", "deep"], ["deep2", "deep"], ["accd", "deep"], ["onaccd", "accd"], ["ondeep", "deepb"],
  ["onaccb", "accb"], ["ink", "white"], ["ink", "tint"], ["soft", "white"], ["soft", "tint"],
];
export const WORDS_AT = 4.5;
/** Is every word readable? The test asks this of every look, and the server before it keeps one. */
export const reads = (t: BrandTheme): boolean => TEXT_PAIRS.every(([a, b]) => con(String(t[a]), b === "white" ? WHITE : String(t[b])) >= WORDS_AT);

const INK = "#0b1016";
/** Words for a ground: white where it reads, else our dark ink, else black. One of the three always reads. */
const wordsOn = (ground: string): string => (con(WHITE, ground) >= WORDS_AT ? WHITE : con(INK, ground) >= WORDS_AT ? INK : BLACK);

/**
 * A color made fit to be words, a mark or a button on `ground`: it stands out from the ground by `need`. It moves toward white
 * where white words read, else toward black, so it always sides with the words beside it. Words on it always read (wordsOn).
 */
export function fit(c: string, ground: string, need = WORDS_AT): string {
  if (con(c, ground) >= need) return c;
  const to = con(WHITE, ground) >= need ? WHITE : BLACK;
  for (let i = 1; i < 50; i++) {
    const o = mix(c, to, i / 50);
    if (con(o, ground) >= need) return o;
  }
  return con(to, ground) >= need || con(BLACK, ground) >= con(WHITE, ground) ? to : WHITE;
}
/** How far a color has to move to be read on a ground: 0 when it does already. */
const drift = (c: string, ground: string) => apart(c, fit(c, ground));

/** A quiet button on a ground: a shade of the ground that its words still read on. */
const quiet = (words: string, ground: string): string => {
  const soft = mix(ground, words, 0.13);
  return con(words, soft) >= WORDS_AT ? soft : mix(ground, words === WHITE ? BLACK : WHITE, 0.22);
};

/* ---------- colors to a ground and an accent ---------- */

/** Dark enough that white words read on it, and a color rather than a gray. */
const carries = (c: string) => con(WHITE, c) >= WORDS_AT && chroma(c) > 0.08;
/** Nearly black, with a breath of the color. */
const nearly = (c: string) => mix(c, "#0b0f14", 0.88);
/** An accent for a ground when the company has no second color: the ground's own color, pale. */
const paleOf = (c: string) => mix(c, WHITE, 0.8);

export interface Colors {
  main: string;
  second?: string | null;
  /** Other colors that passed the checks (a button's, say), to choose an accent from. */
  also?: string[];
  /** What the site itself stands on, the likeliest first: used when the main color is too light to carry words. */
  darks?: readonly string[];
  /** The dark its words are in. */
  ink?: string | null;
  /** The member picked it: the main color leads the cover whenever it can, and a picked second color is always seen. */
  picked?: { main?: boolean; second?: boolean };
}
/** The most a second color may move and still be itself. */
const SAME_ENOUGH = 26;
/** Of these dark grounds, the one a color shines on: the first where it stays as it is, else where it moves least. */
const ground = (c: string, darks: readonly string[]): string | null =>
  darks.find((d) => drift(c, d) <= 12) ?? darks.map((d) => ({ d, n: drift(c, d) })).filter((x) => x.n <= SAME_ENOUGH).sort((a, b) => a.n - b.n)[0]?.d ?? null;

export function dress(c: Colors): { deep: string; accent: string; mark?: string } {
  const P = c.main;
  const S = c.second && apart(c.second, P) > 8 ? c.second : null;
  const own = (c.darks ?? []).filter((d) => con(WHITE, d) >= 7);
  const black = () => ground(P, [...own, ...(c.ink ? [c.ink] : [])]) ?? nearly(P);
  const mark = (deep: string, accent: string) => (S && S !== deep && S !== accent ? { mark: S } : {});
  // A company with no color of its own: its black or gray carries the page, and a second color does the pointing.
  if (chroma(P) <= 0.08) {
    const deep = lum(P) < 0.05 ? P : S && carries(S) && !c.picked?.main ? S : black();
    const accent = S && S !== deep ? S : lum(P) > 0.4 ? P : paleOf(deep);
    return { deep, accent };
  }
  // The second color is a deep one (navy, forest): it makes the ground and the main color shines on it, if it can stay itself there.
  if (S && lum(S) < 0.09 && chroma(S) > 0.12 && drift(P, S) <= SAME_ENOUGH && !(c.picked?.main && carries(P))) return { deep: S, accent: P };
  if (carries(P)) {
    const from = [S, ...(c.also ?? [])].filter((x): x is string => !!x && apart(x, P) > 20 && chroma(x) > 0.25);
    const pale = S && chroma(S) > 0.04 && drift(S, P) <= SAME_ENOUGH ? S : paleOf(P);
    const accent = c.picked?.second && S ? S : from.find((x) => drift(x, P) <= SAME_ENOUGH) ?? pale;
    return { deep: P, accent, ...mark(P, accent) };
  }
  // Too light for white words. A dark color the site stands on lets it shine: lime on navy, orange on plum.
  const navy = ground(P, own.filter((d) => chroma(d) >= 0.06 && !sameHue(d, P)));
  if (navy) return { deep: navy, accent: P, ...mark(navy, P) };
  // Else a deeper shade of itself: the site's own, or one a touch deeper than the color.
  const deeper = (c.darks ?? []).filter((d) => sameHue(d, P) && carries(d)).sort((a, b) => apart(a, P) - apart(b, P))[0] ?? (con(WHITE, P) >= 3.7 ? until(P, WHITE, WORDS_AT + 0.02) : null);
  if (deeper) return { deep: deeper, accent: S && chroma(S) > 0.04 && drift(S, deeper) <= SAME_ENOUGH ? S : paleOf(P), ...mark(deeper, S ?? deeper) };
  const deep = black();
  return { deep, accent: P, ...mark(deep, P) };
}

/* ---------- a ground and an accent to the whole page ---------- */

export const radiusOf = (c: Corners): number => (c === "square" ? 2 : c === "soft" ? 10 : 99);
export const cornersOf = (px: number): Corners => (px <= 3 ? "square" : px <= 16 ? "soft" : "round");

export function theme(b: { deep: string; accent: string; mark?: string; radius: number }, head: Face, body: FontKey): BrandTheme {
  const { deep, accent } = b;
  const on = wordsOn(deep);
  const on2 = until(mix(on, deep, 0.28), deep, 4.6);
  const acc = fit(accent, deep);
  // On white, a pale accent looks switched off: the ground's color takes over.
  const onWhite = (chroma(accent) < 0.45 && lum(accent) > 0.5) || lum(accent) > 0.78 ? deep : accent;
  // A red a touch too light for white words goes a shade deeper: black words on it look like a warning.
  const accb = con(WHITE, onWhite) >= 3.6 ? until(onWhite, WHITE, WORDS_AT) : fit(onWhite, WHITE, 1.5);
  const tint = mix(WHITE, deep, 0.055);
  const ink = mix(until(deep, WHITE, 12), INK, 0.45);
  const r = Math.max(2, Math.min(99, Math.round(b.radius)));
  return {
    cover: deep, on, on2, cl: mix(on, deep, 0.8), off: mix(on, deep, 0.76), dk: quiet(on, deep), acc, onacc: wordsOn(acc),
    deep, ondeep: on, deep2: on2, deepl: mix(on, deep, 0.8), deepb: quiet(on, deep), accd: acc, onaccd: wordsOn(acc), accb, onaccb: wordsOn(accb),
    ink, soft: until(mix(ink, WHITE, 0.32), tint, 4.6), tint, line: mix(WHITE, deep, 0.15), off2: mix(WHITE, deep, 0.24), accw: fit(b.mark ?? accent, WHITE, 2.2),
    head: familyOf(head.font), body: familyOf(body), hw: head.hw, tr: head.tr, lh: head.lh, scale: head.scale, hs: head.hs,
    r: `${r}px`, rc: `${Math.max(4, Math.min(24, Math.round(r * 1.3)))}px`,
  };
}

/** A theme as custom properties for a style sheet: theme.cover is var(--k-cover). */
export const themeVars = (t: BrandTheme, prefix = "--k-"): Record<string, string | number> => Object.fromEntries(Object.entries(t).map(([k, v]) => [`${prefix}${k}`, v]));

/** The clean look a page has until a company's own is known. */
export const PLAIN_LOOK: BrandLook = { deep: "#1b2733", accent: "#c6d5e2", letters: "modern", corners: "soft", head: "jakarta", body: "jakarta", radius: 10 };

/* ---------- the logo ---------- */

/** The part of a logo that can be made out on a ground, 0 to 1. `onBlack`: what a blue or a green must reach on a nearly black one. */
export function shows(l: Pick<BrandLogo, "colors" | "box" | "inner" | "onLight" | "onDark">, ground: string, onBlack = 3): number {
  // A picture on white belongs on white. One on its own color sits on that color, or as a badge on white.
  if (l.box) return lum(l.box) > 0.9 ? (lum(ground) > 0.9 ? 1 : 0) : apart(l.box, ground) < 4 || lum(ground) > 0.9 ? 1 : 0.9;
  if (!l.colors?.length) return (lum(ground) > 0.35 ? l.onLight : l.onDark) ? 1 : 0;
  const all = l.colors.reduce((n, [, s]) => n + s, 0) || 1;
  // Dark on a strong color (black on red, navy on orange) can be told apart but was never meant: it asks for more than light does.
  // A gray on a dark ground fades before a color does, and on a nearly black one a blue or a green does too.
  const need = (c: string) => (lum(c) < lum(ground) && lum(ground) < 0.6 ? 5.5 : chroma(c) < 0.1 && lum(ground) < 0.2 ? 3.2 : lum(ground) < 0.04 ? onBlack : 2.3);
  const seen = l.colors.filter(([c]) => con(c, ground) >= need(c));
  // Letters cut into a badge read as holes when the badge itself shows.
  const held = seen.some(([, s]) => s >= 0.2) ? l.colors.filter((x) => !seen.includes(x) && l.inner?.includes(x[0])) : [];
  return [...seen, ...held].reduce((n, [, s]) => n + s, 0) / all;
}
/** On this ground, does the whole logo show? A sliver (a highlight, an edge) may be lost. */
export const SHOWS_AT = 0.95;
/** The part of a logo that is white on its own: letters, gone on a white header. A white line round other letters is not. */
const whitePart = (l: Pick<BrandLogo, "colors" | "box" | "inner">): number => {
  const all = (l.colors ?? []).reduce((n, [, s]) => n + s, 0) || 1;
  return l.box ? 0 : (l.colors ?? []).reduce((n, [c, s]) => n + (con(c, WHITE) < 1.35 && !l.inner?.includes(c) ? s : 0), 0) / all;
};
/** The size a logo is drawn at: every logo takes about the same room, whatever its shape. */
export function logoSize(w: number, h: number): { w: number; h: number } {
  const a = Math.max(0.2, w / Math.max(1, h));
  let hh = Math.max(20, Math.min(36, Math.sqrt(3000 / a)));
  if (hh * a > 190) hh = 190 / a;
  return { w: Math.max(1, Math.round(hh * a)), h: Math.max(1, Math.round(hh)) };
}

/* ---------- what Merlin asks, in words ---------- */

/** A question's words, for a company by the name people know it by. */
export const askWords = (what: BrandAsk["what"], who: string, choices: number): string =>
  what === "color" ? `Which color belongs to ${who}?` : what === "company" ? `What is the website of ${who}?` : choices ? `Which logo belongs to ${who}?` : `Do you have a logo for ${who}?`;
/** The question about the color, with up to 4 to tap. */
export function colorAsk(who: string, colors: readonly string[]): BrandAsk {
  const top = colors.slice(0, 4);
  const labels = colorNames(top);
  return { what: "color", say: askWords("color", who, top.length), choices: top.map((hex, i) => ({ label: labels[i], hex, pick: { main: hex } })) };
}

/* ---------- a logo the member gave ---------- */

/** A logo in three colors or more (a rainbow, a set of squares): no one of them is the company's color. */
export const MANY = 3;
/** The logo the member said is the company's: one uploaded, or one picked from those found. "Use the name" leaves an uploaded one theirs. */
const given = (read: BrandRead, p: BrandPicks): BrandLogo | null =>
  (p.logo === "up" || p.logo === "none" ? p.upload : p.logo ? [read.logo, ...read.logos].find((l) => l?.id === p.logo) : null) ?? null;
/** A color people would name in a logo: a strong one, or a navy or a forest that is much of it. A slate gray is a gray. */
const named = ([c, s]: [string, number]) => strong(c) || (s >= 0.1 && chroma(c) >= 0.1 && hslOf(c)[1] >= 0.35);
/** `list`, and what `more` adds to it. */
const beside = (list: BrandColor[], more: BrandColor[]): BrandColor[] => more.reduce((a, c) => (a.some((x) => apart(x.hex, c.hex) < 8) ? a : [...a, c]), list);
/**
 * A website that was shut, gone or silent about its color: the logo the member gave says it, by the rule a found one is held to.
 * In one color or two, the page wears them and there is nothing more to ask. In many, in black and white, or with only a dot of
 * color, they are the ones to choose from. What a website was sure of stays, with the logo's colors beside it in the swatches.
 */
export function withLogo(read: BrandRead, picks: BrandPicks): BrandRead {
  const l = given(read, picks);
  if (!l?.colors?.length) return read;
  // Like shades are one color. A gray or a black counts when it is much of the logo, and white is its ground.
  const own: [string, number][] = [];
  for (const [c, s] of l.colors) {
    if (strong(c) ? s < 0.015 : s < 0.1 || con(c, WHITE) <= 1.3) continue;
    const near = own.find(([x]) => apart(x, c) < 16);
    if (near) near[1] += s;
    else own.push([c, s]);
  }
  // The most of the logo leads. A navy behind a bright color of half its size or more goes after it.
  const rank = (x: [string, number]) => (named(x) ? 1 : 0) + x[1] - (!strong(x[0]) && own.some(([c, s]) => strong(c) && s >= x[1] / 2) ? 1 : 0);
  own.sort((a, b) => rank(b) - rank(a));
  const theirs = own.map(([hex]): BrandColor => ({ hex, from: "logo" }));
  if (read.sure.color) return { ...read, colors: beside(read.colors, theirs) };
  const { main: _main, second: _second, why, ask = [], ...rest } = read;
  const others = ask.filter((q) => q.what !== "color");
  const [main, much] = own.find(named) ?? ["", 0];
  if (much < 0.06 || l.photo || own.filter(([c, s]) => strong(c) && s >= 0.06).length >= MANY) {
    const was = ask.flatMap((q) => (q.what === "color" ? q.choices : [])).flatMap((c) => (c.hex ? [{ hex: c.hex, from: "site" as const }] : []));
    const colors = beside(theirs, read.colors);
    return { ...read, colors, ask: [colorAsk(read.name || nameFromDomain(read.domain) || "the client", beside(beside(theirs, was), colors).map((c) => c.hex)), ...others] };
  }
  const second = own.find((x) => x[1] >= 0.05 && named(x) && another(x[0], main))?.[0];
  const darks = own.map(([c]) => c).filter((c) => con(WHITE, c) >= 8);
  return {
    ...rest, source: "site", main, ...(second ? { second } : {}), colors: beside(theirs, read.colors),
    look: { ...read.look, ...dress({ main, second, darks }), ...(darks.length ? { darks } : {}) },
    sure: { ...read.sure, color: true }, trust: { ...read.trust, color: 0.8 },
    ...(others.length ? { ask: others } : {}), ...(why && others.some((q) => q.what === "company") ? { why } : {}),
  };
}

/* ---------- the finished look ---------- */

const uniq = <T,>(a: T[]) => [...new Set(a)];
/** The body's font for a heading font: the plain ones do both, the others are for headings only. */
export const bodyFor = (head: FontKey): FontKey => (head === "fraunces" || head === "archivo" || head === "grotesk" ? "inter" : head);
/** A name for a company whose site gave none: its address, with a capital. */
export const nameFromDomain = (d: string): string => {
  const s = d.replace(/^www\./, "").split(".")[0].replace(/[-_]+/g, " ");
  return s ? s[0].toUpperCase() + s.slice(1) : "";
};

/** The clean look, with a name in letters. */
export const nameOnly = (name: string): PageBrand => pageBrand({ v: 1, domain: "", name: null, source: "plain", logo: null, logos: [], colors: [], look: PLAIN_LOOK, sure: { logo: false, color: false }, trust: { logo: 0, color: 0, second: 0, letters: 0, corners: 0 }, at: "" }, {}, name);
/** A name short enough to stand beside a mark: "Larkfield" of "Larkfield Heating and Cooling Services". */
const NAME_ROOM = 26;
const short = (name: string, domain: string): string => {
  if (name.length <= NAME_ROOM) return name;
  const first = name.split(/\s+/)[0].replace(/[^\p{L}\p{N}&'-]/gu, "");
  return first.length >= 4 && domain.replace(/[^a-z0-9]/g, "").includes(first.toLowerCase().replace(/[^a-z0-9]/g, "")) ? first : name;
};

export function pageBrand(from: BrandRead, picks: BrandPicks = {}, name?: string): PageBrand {
  const read = withLogo(from, picks);
  const L = read.look;
  let deep = L.deep;
  let accent = L.accent;
  let mark = L.mark;
  if (picks.main || picks.second) {
    const main = picks.main ?? read.main ?? (strong(L.accent) ? L.accent : L.deep);
    const second = picks.second ?? (read.second && apart(read.second, main) > 8 ? read.second : null);
    const d = dress({ main, second, also: read.colors.map((c) => c.hex).filter((h) => strong(h)), darks: L.darks ?? (lum(L.deep) < 0.03 ? [L.deep] : []), ink: L.ink, picked: { main: !!picks.main, second: !!picks.second } });
    (deep = d.deep), (accent = d.accent), (mark = d.mark);
  }
  const faceKey: FaceKey = picks.letters ? faceOfLetters(picks.letters, L.head) : L.face && L.face in FACE ? (L.face as FaceKey) : faceOfFont(L.head);
  const head = FACE[faceKey];
  const body = picks.letters ? (lettersOf(L.body) === "modern" && L.body !== "grotesk" && picks.letters === "modern" ? L.body : bodyFor(head.font)) : L.body;
  const all = [read.logo, ...read.logos].filter((x): x is BrandLogo => !!x);
  const use = picks.logo === "none" ? null : picks.logo === "up" ? picks.upload ?? null : picks.logo ? all.find((x) => x.id === picks.logo) ?? read.logo : read.logo;
  // White letters beside a mark in the cover's own color: lost on the cover and on white. The logo was made for a black ground,
  // so the cover takes one and the color does the pointing. A color picked by hand stays.
  if (use && !picks.main && shows(use, deep) < SHOWS_AT && shows(use, WHITE) < SHOWS_AT && whitePart(use) >= 0.15) {
    const black = [...(L.darks ?? []), ...(L.ink ? [L.ink] : []), nearly(deep)].find((d) => con(WHITE, d) >= 10 && shows(use, d, 2.3) >= SHOWS_AT);
    if (black) {
      const own = [deep, picks.second ?? read.second, accent].filter((c): c is string => !!c && strong(c)).sort((a, b) => drift(a, black) - drift(b, black))[0];
      (mark = own && own !== deep && strong(deep) ? deep : undefined), (accent = own ?? accent), (deep = black);
    }
  }
  const t = theme({ deep, accent, mark, radius: picks.corners ? radiusOf(picks.corners) : L.radius }, head, body in FONT_FILES ? body : "inter");
  return {
    // A client nobody has named yet, and no website: the header still says what this is.
    name: name || short(read.name || nameFromDomain(read.domain), read.domain) || "Proposal",
    theme: t,
    logo: use ? { src: use.src, ...logoSize(use.w, use.h), mark: use.mark } : null,
    // The header turns white when the logo is lost on the cover. A logo that is lost on white too stays where more of it shows.
    strip: !!use && shows(use, t.cover) < SHOWS_AT && shows(use, WHITE) > shows(use, t.cover),
    fonts: uniq([head.font, body]),
  };
}
/** The finished look in the six fields a page had before (lib/proposals/p3/types.ts Brand), for code that still reads those. The accent is dark enough for words on white there. */
export function older(p: PageBrand): { cover: string; onCover: string; accent: string; onAccent: string; ink: string; paper: string } {
  const accent = fit(p.theme.accb, WHITE);
  return { cover: p.theme.cover, onCover: p.theme.on, accent, onAccent: wordsOn(accent), ink: p.theme.ink, paper: WHITE };
}
/** What is in use, as the editor marks it. */
export const inUse = (from: BrandRead, picks: BrandPicks): { main: string; second: string; letters: Letters; corners: Corners } => {
  const read = withLogo(from, picks);
  const main = picks.main ?? read.main ?? read.look.deep;
  return { main, second: picks.second ?? read.second ?? read.look.accent, letters: picks.letters ?? read.look.letters, corners: picks.corners ?? read.look.corners };
};
