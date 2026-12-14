/**
 * Keepsakes: the trinkets on a member's shelf (lib/keepsakes/catalog.ts), drawn from the same five
 * pieces as every Fractions picture (lib.ts) in LOCAL coordinates: x = 0 the centre line, y = 0 the
 * shelf, up is negative. Each sits in KEEP_BOX. Drawn loud, on the shelf's dark pine panel: mint,
 * sand, saffron and one ember piece each. A faint one is the same drawing, toned down by its class
 * (app/post/keepsakes/shelf.css), so its shape still says what it will be.
 *
 * Words never sit inside a picture: the seal's score is laid over it by the shelf, not drawn here.
 */
import { ball, h, pill, q, s, U, type Tok } from "./lib";
import { orb, spark } from "./nomad";
import type { ArtKind } from "@/lib/keepsakes/catalog";

/** The box every keepsake is drawn in: 6U wide, 6.5U tall, the shelf at y = 0. */
export const KEEP_BOX = { x: -3 * U, y: -6.25 * U, w: 6 * U, h: 6.5 * U };
/** Where the seal's hexagon is centred, as a share of the box's height from the top (the shelf lays the score there). */
export const SEAL_CENTER_Y = (-2.6 * U - KEEP_BOX.y) / KEEP_BOX.h;

const n = (v: number) => String(Math.round(v * 100) / 100);
const path = (pts: [number, number][], cls: Tok) => `<path class="fxc-${cls}" d="M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z"/>`;
/** A standing crystal: a tall rhombus with its lit left half. */
const crystal = (x: number, hh: number, w: number, cls: Tok, hi: Tok) =>
  path([[x, -hh], [x + w / 2, -hh / 2], [x, 0], [x - w / 2, -hh / 2]], cls) + path([[x, -hh], [x, 0], [x - w / 2, -hh / 2]], hi);
/** A pointy-top hexagon, centre (cx, cy), radius r. */
const hex = (cx: number, cy: number, r: number, cls: Tok) =>
  path(
    [0, 1, 2, 3, 4, 5].map((i): [number, number] => {
      const a = ((60 * i - 90) * Math.PI) / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }),
    cls,
  );

// The shelf's own colours (app/post/keepsakes/shelf.css .fxc-k-*): the brand's lime, mint, gold, bone and paper, at full
// strength on the dark panel. Lime is the one bright accent of each trinket.
const LIME = "k-lime", MINT = "k-mint", MINTD = "k-mintd", GOLD = "k-gold", GOLDHI = "k-goldhi", BONE = "k-bone", PAPER = "k-paper", AMBER = "k-amber", INK = "k-ink";

const lantern = () =>
  s(-0.12 * U, -6.1 * U, 0.24 * U, 0.6 * U, MINTD) +
  h(-0.5 * U, -6.25 * U, 0.5 * U, "u", MINTD) +
  h(-1.4 * U, -5.6 * U, 1.4 * U, "u", MINT) +
  s(-1.5 * U, -4.25 * U, 3 * U, 3.5 * U, GOLD) +
  s(-1.05 * U, -3.8 * U, 2.1 * U, 2.6 * U, GOLDHI) +
  path([[0, -3.3 * U], [0.55 * U, -2.3 * U], [0, -1.6 * U], [-0.55 * U, -2.3 * U]], AMBER) +
  s(-1.8 * U, -0.75 * U, 3.6 * U, 0.75 * U, MINT) +
  s(-1.5 * U, -4.25 * U, 3 * U, 0.3 * U, MINTD);

/** The feather: two curves meeting at the nib, its shaft down the middle, standing in an ink pot. */
const quill = () =>
  `<path class="fxc-${LIME}" d="M${n(0.1 * U)} ${n(-1.9 * U)}Q${n(2.6 * U)} ${n(-3.6 * U)} ${n(1.6 * U)} ${n(-6.1 * U)}Q${n(-0.6 * U)} ${n(-4.6 * U)} ${n(0.1 * U)} ${n(-1.9 * U)}Z"/>` +
  `<path class="fxc-${MINT}" d="M${n(0.1 * U)} ${n(-1.9 * U)}Q${n(0.2 * U)} ${n(-4.2 * U)} ${n(1.6 * U)} ${n(-6.1 * U)}Q${n(-0.6 * U)} ${n(-4.6 * U)} ${n(0.1 * U)} ${n(-1.9 * U)}Z"/>` +
  h(-1.2 * U, -1.9 * U, 1.2 * U, "u", MINTD) +
  s(-1.2 * U, -0.75 * U, 2.4 * U, 0.75 * U, MINTD) +
  s(-0.55 * U, -2.15 * U, 1.1 * U, 0.4 * U, GOLD);

/** The bound book grows by tier: one book standing, then books laid under it, the last one gold. */
const book = (tier: number) => {
  const laid = tier - 1;
  const covers = [MINTD, AMBER, LIME];
  let out = "";
  for (let i = 0; i < laid; i++) {
    const y = -(i + 1) * 0.8 * U;
    const w = (4.4 - i * 0.4) * U;
    out += s(-w / 2, y, w, 0.8 * U, covers[i]) + s(-w / 2 + 0.25 * U, y + 0.2 * U, w - 0.25 * U, 0.4 * U, PAPER);
  }
  const base = -laid * 0.8 * U;
  const gold = tier >= 4;
  return (
    out +
    s(-1.3 * U, base - 4 * U, 2.6 * U, 4 * U, gold ? GOLD : MINT) +
    s(1.3 * U, base - 3.8 * U, 0.35 * U, 3.8 * U, PAPER) +
    s(-1.3 * U, base - 4 * U, 0.35 * U, 4 * U, gold ? AMBER : MINTD) +
    q(0.6 * U, base - 4 * U, 0.7 * U, "tr", gold ? GOLDHI : LIME) +
    spark(0.15 * U, base - 2 * U, 0.6 * U, gold ? PAPER : LIME)
  );
};

const crystals = (tier: number) => {
  if (tier >= 4) return h(-1.3 * U, -1.3 * U, 1.3 * U, "u", MINTD) + s(-1.6 * U, -0.4 * U, 3.2 * U, 0.4 * U, MINTD) + orb(0, -3.5 * U, 2.1 * U, GOLD, GOLDHI) + path([[0.1 * U, -4.4 * U], [0.6 * U, -3.5 * U], [0.1 * U, -2.6 * U], [-0.4 * U, -3.5 * U]], PAPER);
  if (tier === 3) return crystal(-1.5 * U, 2.4 * U, 1.1 * U, MINT, PAPER) + crystal(1.5 * U, 2.1 * U, 1 * U, GOLD, GOLDHI) + crystal(0, 5 * U, 1.7 * U, LIME, PAPER);
  if (tier === 2) return crystal(-1.2 * U, 2.6 * U, 1.1 * U, MINT, PAPER) + crystal(0.4 * U, 4.6 * U, 1.6 * U, LIME, PAPER);
  return crystal(0, 4.4 * U, 1.6 * U, LIME, PAPER);
};

const candle = (years: number) => {
  const hh = (1.8 + 0.45 * years) * U;
  const top = -0.5 * U - hh;
  return (
    pill(-2 * U, -0.5 * U, 4 * U, 0.5 * U, MINTD) +
    h(1.6 * U, -0.75 * U, 0.4 * U, "r", MINTD) +
    s(-0.6 * U, top, 1.2 * U, hh, PAPER) +
    s(-0.6 * U, top, 0.35 * U, 0.9 * U, BONE) +
    s(-0.05 * U, top - 0.35 * U, 0.1 * U, 0.35 * U, INK) +
    path([[0, top - 1.35 * U], [0.35 * U, top - 0.7 * U], [0, top - 0.35 * U], [-0.35 * U, top - 0.7 * U]], GOLD)
  );
};

/** The compass: a ring, its face, a needle with a lime north. */
const compassArt = () =>
  ball(0, -5.6 * U, 0.35 * U, MINTD) +
  ball(0, -2.75 * U, 2.6 * U, MINTD) +
  ball(0, -2.75 * U, 2.1 * U, PAPER) +
  path([[0, -4.6 * U], [0.5 * U, -2.75 * U], [-0.5 * U, -2.75 * U]], LIME) +
  path([[0, -0.9 * U], [0.5 * U, -2.75 * U], [-0.5 * U, -2.75 * U]], INK) +
  ball(0, -2.75 * U, 0.25 * U, GOLD);

const teapot = () =>
  path([[-1.4 * U, -2 * U], [-2.8 * U, -3.3 * U], [-2.5 * U, -3.5 * U], [-1.2 * U, -2.6 * U]], MINTD) +
  h(1.3 * U, -2.9 * U, 0.75 * U, "r", MINTD) +
  ball(0, -1.8 * U, 1.8 * U, MINT) +
  s(-1.8 * U, -2.15 * U, 3.6 * U, 0.4 * U, LIME) +
  h(-0.8 * U, -4.2 * U, 0.8 * U, "u", GOLD) +
  ball(0, -4.3 * U, 0.28 * U, GOLD);

/** The seal by tier (1 Emerging to 5 Apex): an outer ring and an inner face. The face's colour sets the score's (sealFaceLight). */
const SEAL: Record<number, [Tok, Tok]> = { 1: [MINT, PAPER], 2: [MINT, MINTD], 3: [LIME, "k-pine"], 4: [GOLDHI, GOLD], 5: [GOLD, INK] };
const seal = (tier: number) => {
  const [ring, face] = SEAL[tier] ?? SEAL[1];
  return hex(0, -2.6 * U, 2.45 * U, ring) + hex(0, -2.6 * U, 2.05 * U, face);
};

/** The markup of one keepsake. */
export function keepsakeArt(art: ArtKind, tier: number): string {
  switch (art) {
    case "lantern":
      return lantern();
    case "quill":
      return quill();
    case "book":
      return book(tier);
    case "crystal":
      return crystals(tier);
    case "candle":
      return candle(tier);
    case "compass":
      return compassArt();
    case "teapot":
      return teapot();
    case "seal":
      return seal(tier);
  }
}
/** The seal's face is light (the score reads in pine) or dark (the score reads in white). */
export const sealFaceLight = (tier: number) => tier === 1 || tier === 4;
