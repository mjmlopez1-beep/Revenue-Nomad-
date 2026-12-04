/**
 * The new design's pictures in the "A familiar way in" brand (RN_SKIN), used selectively (owner,
 * 2026-12-01). Every piece is a crop of the brand's garden illustration (Figma component
 * Illustration/Garden, exported as vectors to public/brand/skin/garden/), drawn at one scale so the
 * line weight is the same everywhere:
 *
 *   - desktop header art: at the top right of a page's header, bleeding off its top and right edges.
 *     Crystal Ball: a painted classical colonnade with its gold path (the owner's reference, 2026-12-01;
 *     public/brand/skin/art, WebP at 1x and 2x). Network and Fractionals: the garden's terraces with
 *     figures linked to you. Every other page has no header art. Phones: none.
 *   - Home's Warm Paths card: a painted archway and its gold path, bleeding off the card's edge.
 *   - Network's empty state: the tree on the lower terrace.
 *   - Warm Paths' empty state draws the garden large itself (Warm.tsx), with live labels.
 *
 * Gold is the path and what Merlin found; lime is only the "you" dot. Text in a picture is never
 * baked in: where words belong (Warm Paths) they are live text over it.
 *
 * Art (illustrations.tsx) and WArt (work/art.tsx) draw these in place of the Fractions scenes while
 * SkinArtCtx is on (TradingPost: the new design with Me.skin). Off, they draw exactly what they did.
 */
import * as React from "react";

/*
 * The switch travels by context. Server components (the 404 page) have no context: there the brand
 * is never on, and these read as off.
 */
type Ctx = React.Context<boolean>;
const R = React as unknown as { createContext?: (v: boolean) => Ctx; useContext?: (c: Ctx) => boolean };
/** The owner picked the art system (2026-12-01): on wherever SkinArtCtx is on. */
export const SKIN_NEW_ART = true;
const ctx: Ctx | null = R.createContext ? R.createContext(false) : null;
/** On while the brand is on for this member in the new design (TradingPost provides it, in the browser). */
export const SkinArtCtx = ctx as Ctx;
export const useSkinArt = (): boolean => {
  const use = R.useContext;
  return ctx !== null && use !== undefined ? use(ctx) : false;
};

/** The shipped garden, on paper and on evergreen (public/brand/skin/garden). 1386 by 1024 units. */
export const GARDEN = { paper: "/brand/skin/garden/garden-paper.svg", dark: "/brand/skin/garden/garden-dark.svg", w: 1386, h: 1024 } as const;
/** The header box: this many units of the garden at 1:1, the same for every page. */
export const HEADER_BOX = { w: 380, h: 220 } as const;

const AV = (n: string, cx: number, cy: number, r = 19) =>
  `<circle cx="${cx}" cy="${cy}" r="${r + 3}" fill="#FBF9F4" stroke="#0B1D18" stroke-opacity=".55" stroke-width="1.6"/><image href="/brand/skin/people/${n}.svg" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}"/>`;
const link = (x0: number, y0: number, x1: number, y1: number) => `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="#0B1D18" stroke-opacity=".45" stroke-width="1.6" stroke-dasharray="3 6"/>`;
const you = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="8" fill="#C9F24D" stroke="#0B1D18" stroke-width="2"/>`;

/** A header piece: the crop at (x, y) of the paper garden in the header box, and what is drawn over it in garden units. */
const header = (cls: string, x: number, y: number, over: string) =>
  `<span class="u3-gart u3-gart-${cls}" style="background-position:-${x}px -${y}px"><svg viewBox="${x} ${y} ${HEADER_BOX.w} ${HEADER_BOX.h}" width="${HEADER_BOX.w}" height="${HEADER_BOX.h}" aria-hidden="true" focusable="false" fill="none">${over}</svg></span>`;

const people = () => header("people", 330, 560, [link(470, 752, 425, 640), link(470, 752, 590, 612), link(470, 752, 690, 700), AV("tess", 425, 640), AV("lee", 590, 612), AV("jamie", 690, 700), you(470, 752)].join(""));

/** Pieces by the names the Fractions scenes had. Names not here draw nothing with the brand on. */
const PIECES: Record<string, () => string> = {
  titleBall: () => `<span class="u3-hart u3-hart-crystal" role="presentation"></span>`,
  titleCamp: people,
  community: people,
  signpost: () => `<span class="u3-hart u3-hart-home" role="presentation"></span>`,
  bridgeCamps: () => `<span class="u3-gart u3-gart-tree" role="presentation"></span>`,
};

/** The brand's piece for this name: its markup, or "" where the brand draws nothing there. */
export function skinArt(name: string): string {
  const f = PIECES[name];
  return f ? f() : "";
}
/**
 * The owner chose "03 · Terraces in daylight" in Figma (2026-12-01): by default the brand draws it
 * (terrace.tsx: the bone band with arches behind Home, Crystal Ball, Warm Paths and Pipeline, and
 * their empty states; skin.css, html:not([data-art])), and the older pieces below stay hidden.
 * In this browser only: ?art=none draws no decoration at all (html[data-art="none"]), and the
 * treatments compared before stay for review: ?art=a (the painted scenes), b to e, p1 to p3.
 * The choice is kept under rn_art3, so a choice made before the terraces (rn_art) is not carried over.
 */
export const ART_VARIANTS = ["none", "a", "b", "c", "d", "e", "p1", "p2", "p3"] as const;
export const ART_KEY = "rn_art3";
export function ArtVariantFlag(): null {
  const eff = (React as unknown as { useEffect?: (f: () => void, d: unknown[]) => void }).useEffect;
  eff?.(() => {
    // The brand on the whole page, sheets and toasts drawn outside the app's root included (globals.css, html[data-skin]).
    // app/layout.tsx sets it before the first paint from the cookie; this covers a member who has the brand without it (optin).
    document.documentElement.dataset.skin = "merlin";
    const ok = (x: string | null): x is string => !!x && (ART_VARIANTS as readonly string[]).includes(x);
    const q = new URLSearchParams(window.location.search).get("art");
    let v: string | null = ok(q) ? q : null;
    try {
      if (v) window.localStorage.setItem(ART_KEY, v);
      else v = window.localStorage.getItem(ART_KEY);
    } catch {
      /* no storage: the address alone, else the default */
    }
    if (ok(v)) document.documentElement.dataset.art = v;
    else delete document.documentElement.dataset.art;
  }, []);
  return null;
}
/** The names that have a piece (scripts/test-skin.mts). */
export const SKIN_ART_NAMES = Object.keys(PIECES);
