/**
 * The default picture for a person: the Nomad, head and shoulders, in the illustration system's
 * pieces (app/ui/fractions/shapes.ts). The same hood (two off-cuts meeting in a point), the same
 * face (a half circle on a rectangle, sand) and the same two pine arches for eyes as kit.tsx's
 * Nomad. Nothing else on the face, and no skin tone: every variant is the same hooded figure.
 *
 * Avatars are where Merlin shows its personality, so they use the brand's loud colours at full
 * strength (lime, gold, tide, evergreen) plus a small set of avatar-only pops. What varies: the
 * field behind, the cloak and one small detail in a pop colour (none, a crystal ball, a spark, the
 * staff's tip, or a rounded hood). Twelve pairings, each checked for contrast (see AV_PAIRS). A
 * person's variant comes from a stable id, so the same person always gets the same one. Below
 * SMALL_PX the picture is cropped close to the face and the detail is left out; a rounded hood
 * stays, because it is the hood.
 *
 * Pure: numbers in, path data out. app/ui/Avatar.tsx draws it; the tests read it here.
 */
import { half, offcut, quarter, spark, square } from "../app/ui/fractions/shapes";

const U = 40;

/**
 * The avatar palette, the only colours an avatar uses.
 * Brand (docs/brand.md), at full strength: lime, gold, tide, evergreen (pine), and the face's sand.
 * Avatar-only pops, taken from the brand's own illustrations (the landing page's vermilion Nomad
 * with its gold orb, the old home page's mint arch, "A familiar way in"'s violets) and a sunset
 * and toy-box set (peach, lavender, deep indigo, sky, berry, cobalt). Vermilion is the hero
 * cloak, deepened a touch from the landing page's #E8642C so the sand face holds 3:1 on it.
 */
export const AV_HEX = {
  lime: "#c9f24d",
  gold: "#f2b63a",
  tide: "#1d6a7a",
  pine: "#0b1d18",
  vermilion: "#e8521c",
  mint: "#2ee59d",
  palemint: "#dcf9ea",
  sky: "#3fb8ff",
  violet: "#6b4fd8",
  lavender: "#b9a3f5",
  peach: "#ffb36b",
  indigo: "#2a1f6b",
  berry: "#e0337f",
  cobalt: "#1f6fe0",
  sand: "#f3efe6",
  white: "#fffdf9",
} as const;
export type AvTone = keyof typeof AV_HEX;

export type AvDetail = "none" | "ball" | "spark" | "staff" | "hood";
export const AV_DETAILS: readonly AvDetail[] = ["none", "ball", "spark", "staff", "hood"];

/**
 * Field, cloak, pop and the pairing's own detail. Each keeps the cloak at 3:1 or more against its
 * field and the face at 3:1 or more against the cloak (so the hood and face read at 24 px), and the
 * pop at 3:1 or more against the field. scripts/test-avatars.mts checks all three.
 */
export const AV_PAIRS: readonly { bg: AvTone; cloak: AvTone; pop: AvTone; extra: "ball" | "spark" | "staff" }[] = [
  // The hero: the landing page's vermilion Nomad, gold orb on the staff, on evergreen.
  { bg: "pine", cloak: "vermilion", pop: "gold", extra: "staff" },
  // The old home page: vermilion inside the mint arch's pale circle; the arch's mint with a violet cloak.
  { bg: "palemint", cloak: "vermilion", pop: "violet", extra: "ball" },
  { bg: "mint", cloak: "violet", pop: "tide", extra: "spark" },
  // Lime and the toy-box colours.
  { bg: "lime", cloak: "pine", pop: "violet", extra: "spark" },
  { bg: "pine", cloak: "berry", pop: "lime", extra: "ball" },
  { bg: "pine", cloak: "cobalt", pop: "mint", extra: "spark" },
  { bg: "lime", cloak: "cobalt", pop: "berry", extra: "staff" },
  // The sunset: violet on peach, vermilion on deep indigo under lavender, indigo on sky.
  { bg: "peach", cloak: "violet", pop: "indigo", extra: "ball" },
  { bg: "indigo", cloak: "vermilion", pop: "lavender", extra: "spark" },
  { bg: "sky", cloak: "indigo", pop: "pine", extra: "staff" },
  // "A familiar way in": violet on evergreen with the gold sun; and the brand's gold and tide.
  { bg: "pine", cloak: "violet", pop: "gold", extra: "ball" },
  { bg: "gold", cloak: "tide", pop: "indigo", extra: "staff" },
];

/** Every variant: each pairing plain, with a rounded hood, and with its own detail (36 in all). */
export const AV_VARIANTS: readonly { pair: number; detail: AvDetail }[] = AV_PAIRS.flatMap((p, pair) =>
  (["none", p.extra, "hood"] as const).map((detail) => ({ pair, detail })),
);
export const AV_COUNT = AV_VARIANTS.length;

/** FNV-1a, 32 bits: the same id, the same number, on the server and in the browser. */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The variant for a stable id (a member id, a person's id, else a name). */
export const avatarIndex = (seed: string): number => hash(String(seed ?? "")) % AV_COUNT;
/** A chosen variant number, kept in range (an old or tampered number reads as the first). */
export const avIndexOk = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < AV_COUNT;

/** Below this many pixels the picture is cropped to the face and the detail is left out. */
export const SMALL_PX = 40;

export interface AvPiece {
  fill: string;
  d?: string;
  circle?: { cx: number; cy: number; r: number };
}
export interface AvDrawing {
  viewBox: string;
  pieces: AvPiece[];
  bg: string;
  cloak: string;
  pop: string;
  detail: AvDetail;
}

const eye = (x: number) => half(x, -180, 10, "u") + square(x, -170, 20, 10);

/**
 * The drawing for variant `n` at `px` pixels. Local coordinates are kit.tsx's: x 0 the centre
 * line, y 0 the ground, up negative. The bust is the square (-4U, -8.75U) to (4U, -0.75U); the
 * close crop for small sizes is (-2.75U, -8.25U) to (2.75U, -2.75U), with the hood's point in it.
 */
export function avatarDrawing(n: number, px = 64): AvDrawing {
  const v = AV_VARIANTS[avIndexOk(n) ? n : 0];
  const { bg, cloak, pop } = AV_PAIRS[v.pair];
  const small = px < SMALL_PX;
  const hex = (t: AvTone) => AV_HEX[t];
  const box = small ? { x: -2.75 * U, y: -8.25 * U, w: 5.5 * U } : { x: -4 * U, y: -8.75 * U, w: 8 * U };
  const pieces: AvPiece[] = [{ fill: hex(bg), d: square(box.x - 2, box.y - 2, box.w + 4, box.w + 4) }];
  const detail = small && v.detail !== "hood" ? "none" : v.detail;
  // Details sit inside the circle a round frame leaves. The staff stands behind the shoulder, in the cloak's tone, its tip in the pop at the top right.
  if (detail === "staff") {
    pieces.push({ fill: hex(cloak), d: square(2.4 * U, -7.2 * U, 0.4 * U, 6.5 * U) });
    pieces.push({ fill: hex(pop), d: half(2.2 * U, -7.6 * U, 0.4 * U, "u") });
  }
  // The cloak: the hood (pointed, or rounded for the hood variant), the body, and the shoulders (the hem's off-cuts, raised).
  const hood = detail === "hood" ? half(-2 * U, -8 * U, 2 * U, "u") : offcut(-2 * U, -8 * U, 2 * U, "br") + offcut(0, -8 * U, 2 * U, "bl");
  const shoulders = offcut(-4 * U, -2.75 * U, 2 * U, "br") + offcut(2 * U, -2.75 * U, 2 * U, "bl") + square(-4 * U, -0.75 * U, 8 * U, U);
  pieces.push({ fill: hex(cloak), d: hood + square(-2 * U, -6 * U, 4 * U, 6 * U) + shoulders });
  // The face and the eyes, exactly as kit.tsx draws them.
  pieces.push({ fill: hex("sand"), d: half(-1.5 * U, -5.5 * U, 1.5 * U, "u") + square(-1.5 * U, -4 * U, 3 * U, U) });
  pieces.push({ fill: hex("pine"), d: eye(-40) + eye(20) });
  if (detail === "ball") {
    pieces.push({ fill: hex(pop), circle: { cx: 2.3 * U, cy: -6.9 * U, r: 0.65 * U } });
    pieces.push({ fill: hex("white"), d: quarter(2.3 * U - 0.39 * U, -6.9 * U - 0.39 * U, 0.39 * U, "br") });
  }
  if (detail === "spark") pieces.push({ fill: hex(pop), d: spark(-2.4 * U, -6.95 * U, 0.45 * U) });
  return { viewBox: `${box.x} ${box.y} ${box.w} ${box.w}`, pieces, bg: hex(bg), cloak: hex(cloak), pop: hex(pop), detail };
}

/** The drawing as standalone SVG markup (the tests, and anywhere a string is wanted). */
export function avatarSvg(n: number, px = 64): string {
  const d = avatarDrawing(n, px);
  const body = d.pieces
    .map((p) => (p.circle ? `<circle cx="${p.circle.cx}" cy="${p.circle.cy}" r="${p.circle.r}" fill="${p.fill}" stroke="${p.fill}" stroke-width="0.7"/>` : `<path d="${p.d}" fill="${p.fill}" stroke="${p.fill}" stroke-width="0.7" stroke-linejoin="round"/>`))
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${d.viewBox}" width="${px}" height="${px}">${body}</svg>`;
}

/* ---------- a person's picture, as the page gets it ---------- */

/**
 * What an avatar shows. `n`: the Nomad variant (always there, the fallback while an image loads
 * or when it fails). `src`: a headshot the member uploaded (/api/picture/...) or their company's
 * logo (/api/logo/..., `logo` set), only where their name shows to the viewer.
 */
export interface Pic {
  n: number;
  src?: string;
  logo?: true;
}
