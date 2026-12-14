/**
 * Keepsakes: the trinkets on a member's shelf (lib/keepsakes/catalog.ts), drawn from the same five
 * pieces as every Fractions picture (lib.ts) in LOCAL coordinates: x = 0 the centre line, y = 0 the
 * shelf, up is negative. Each sits in KEEP_BOX. Drawn loud, on the shelf's dark pine panel: mint,
 * sand, saffron and one ember piece each. A faint one is the same drawing, toned down by its class
 * (app/post/keepsakes/shelf.css), so its shape still says what it will be.
 *
 * Words never sit inside a picture: the seal's score is laid over it by the shelf, not drawn here.
 */
import { ball, g, h, o, pill, q, s, U, type Tok } from "./lib";
import { orb, spark } from "./nomad";
import { compass } from "./props";
import { QUIET, type Way } from "./ways";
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

const lantern = () =>
  s(-0.15 * U, -6 * U, 0.3 * U, 0.8 * U, "mint") +
  h(-0.45 * U, -6.15 * U, 0.45 * U, "u", "mint") +
  h(-1.5 * U, -5.4 * U, 1.5 * U, "u", "mint") +
  s(-1.5 * U, -3.9 * U, 3 * U, 3.15 * U, "acc") +
  s(-1.05 * U, -3.45 * U, 2.1 * U, 2.25 * U, "acchi") +
  h(-0.45 * U, -2.6 * U, 0.45 * U, "u", "ember") +
  h(-0.45 * U, -2.15 * U, 0.45 * U, "d", "ember") +
  s(-1.8 * U, -0.75 * U, 3.6 * U, 0.75 * U, "mint");

const quill = () =>
  // The pot first, the feather standing in it.
  h(-1.2 * U, -2.2 * U, 1.2 * U, "u", "sand") +
  s(-1.2 * U, -1 * U, 2.4 * U, 1 * U, "sand") +
  s(-0.5 * U, -2.5 * U, U, 0.4 * U, "ember") +
  g(o(0, -4.2 * U, 2.6 * U, "bl", "mint") + o(0.35 * U, -3.4 * U, 1.6 * U, "bl", "mints") + s(0, -1.6 * U, 0.22 * U, 1.6 * U, "mintd"), `rotate(-18 0 ${-2.4 * U})`);

/** The bound book grows by tier: one book standing, then books laid under it, the last one gold. */
const book = (tier: number) => {
  const laid = tier - 1;
  const covers: Tok[] = ["mintd", "ember", "acc"];
  let out = "";
  for (let i = 0; i < laid; i++) {
    const y = -(i + 1) * 0.85 * U;
    const w = (4.6 - i * 0.4) * U;
    out += s(-w / 2, y, w, 0.85 * U, covers[i]) + s(-w / 2 + 0.25 * U, y + 0.2 * U, w - 0.25 * U, 0.45 * U, "sand");
  }
  const base = -laid * 0.85 * U;
  const cover: Tok = tier >= 4 ? "acc" : "mint";
  return (
    out +
    s(-1.4 * U, base - 4 * U, 2.6 * U, 4 * U, cover) +
    s(1.2 * U, base - 3.8 * U, 0.35 * U, 3.8 * U, "sand") +
    s(-1.4 * U, base - 4 * U, 0.3 * U, 4 * U, tier >= 4 ? "acchi" : "mintd") +
    spark(-0.05 * U, base - 2 * U, 0.55 * U, tier >= 4 ? "white" : "acc")
  );
};

const crystals = (tier: number) => {
  if (tier >= 4) return h(-1.4 * U, -1.4 * U, 1.4 * U, "u", "mint") + s(-1.7 * U, -0.4 * U, 3.4 * U, 0.4 * U, "mint") + orb(0, -3.5 * U, 2.1 * U, "acc", "acchi") + spark(0.2 * U, -3.4 * U, 0.5 * U, "white");
  if (tier === 3) return crystal(-1.5 * U, 2.4 * U, 1.1 * U, "white", "mints") + crystal(1.5 * U, 2.1 * U, 1 * U, "ember", "acchi") + crystal(0, 5 * U, 1.7 * U, "mint", "mints");
  if (tier === 2) return crystal(-1.2 * U, 2.6 * U, 1.1 * U, "white", "mints") + crystal(0.4 * U, 4.6 * U, 1.6 * U, "mint", "mints");
  return crystal(0, 4.4 * U, 1.6 * U, "mint", "mints");
};

const candle = (years: number) => {
  const hh = (1.8 + 0.45 * years) * U;
  const top = -0.5 * U - hh;
  return (
    pill(-2 * U, -0.5 * U, 4 * U, 0.5 * U, "ember") +
    s(-0.6 * U, top, 1.2 * U, hh, "sand") +
    q(-0.6 * U, top, 0.5 * U, "tl", "white") +
    s(-0.05 * U, top - 0.35 * U, 0.1 * U, 0.35 * U, "sandd") +
    h(-0.3 * U, top - 0.95 * U, 0.3 * U, "u", "acc") +
    h(-0.3 * U, top - 0.65 * U, 0.3 * U, "d", "acc")
  );
};

const COMPASS: Way = { ...QUIET, ink: "mint", ink2: "mintd", paper: "sand", hot: "ember", dark: "pine", quiet: false };
const teapot = () =>
  h(-2.7 * U, -2.6 * U, 0.6 * U, "l", "mintd") +
  s(-2.4 * U, -2.6 * U, U, 0.35 * U, "mintd") +
  h(1.3 * U, -2.8 * U, 0.7 * U, "r", "mintd") +
  ball(0, -1.75 * U, 1.75 * U, "mint") +
  s(-1.75 * U, -2 * U, 3.5 * U, 0.35 * U, "mints") +
  h(-0.75 * U, -4.05 * U, 0.75 * U, "u", "ember") +
  ball(0, -4.15 * U, 0.25 * U, "ember");

/** The seal by tier (1 Emerging to 5 Apex): an outer ring and an inner face. The face's colour sets the score's (shelf.css). */
const SEAL: Record<number, [Tok, Tok]> = { 1: ["mints", "white"], 2: ["mintd", "mintd"], 3: ["mints", "pine2"], 4: ["acchi", "acc"], 5: ["acc", "pine"] };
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
      return g(compass(COMPASS), "translate(0 -0.1) scale(0.95)");
    case "teapot":
      return teapot();
    case "seal":
      return seal(tier);
  }
}
/** The seal's face is light (the score reads in pine) or dark (the score reads in white). */
export const sealFaceLight = (tier: number) => tier === 1 || tier === 4;
