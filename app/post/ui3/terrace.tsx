/**
 * "03 · Terraces in daylight" (the owner's pick, Figma v5NPYAWOQeTeZezEfsCfSm, page 1:4): the brand's
 * decoration in the product (RN_SKIN), drawn as flat planes in inline SVG. No outlines, no gradients,
 * no pictures, no motion.
 *
 *   TerraceArches  the arches cut into the lower edge of the quiet band a page header stands on
 *                  (Figma "Decor/Terrace arches"): each a shaded reveal (line) and its face (paper),
 *                  the last one lit in gold-light when the page has something Merlin found.
 *   TerraceDoor    an empty state: three flat terraces climbing to a door that is not open yet
 *                  (Figma "Decor/Terraces, door not yet open"). Never lit.
 *   TerraceSteps   Pipeline's empty state: small steps (Figma "Decor/Terrace steps").
 *
 * Colours are the brand's cool neutrals (the brand refresh, 2026-12-11, docs/brand.md): the quiet band #ecefed,
 * the line #dde2df, paper #fbf9f4 and illustration/gold-light #f8d584. Every piece is aria-hidden: it says nothing the page's
 * words don't. Where it shows, and the band itself, is app/post/ui3/skin.css (html:not([data-art])).
 */
export const T_BAND = "#ecefed";
export const T_LINE = "#dde2df";
export const T_PAPER = "#fbf9f4";
export const T_GOLD_LIGHT = "#f8d584";

/** An arch: a box with a half-round top, its foot on y = h. */
const arch = (x: number, y: number, w: number, h: number) => {
  const r = w / 2;
  return `M${x} ${h}V${y + r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${h}Z`;
};

/** The arches' geometry (Figma, desktop): 64 by 96, every 86; the face 58 wide, 6 in and 3.6 down. */
export const ARCH = { w: 64, h: 96, step: 86, inX: 6, inY: 3.6, tail: 40 } as const;
/** The arches' box for n arches: the last arch plus the 40 the lit door's ground line runs on. */
export const archesWidth = (n: number) => (n - 1) * ARCH.step + ARCH.w + ARCH.tail;

/** The arches cut into the band's lower edge. `lit`: the last door is gold-light (the page has a finding). */
export function TerraceArches({ lit = false, arches = 4 }: { lit?: boolean; arches?: number }) {
  const n = Math.max(1, Math.min(6, Math.round(arches)));
  const W = archesWidth(n);
  const { w, h, step, inX, inY } = ARCH;
  return (
    <svg className="m-terrace-arches" viewBox={`0 0 ${W} ${h}`} width={W} height={h} preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false" data-lit={lit ? "1" : undefined} data-n={n}>
      {Array.from({ length: n }, (_, k) => {
        const x = k * step;
        const on = lit && k === n - 1;
        return (
          <g key={k} className={`m-terrace-arch${on ? " lit" : ""}`}>
            <path d={arch(x, 0, w, h)} fill={T_LINE} />
            <path d={arch(x + inX, inY, w - inX, h)} fill={on ? T_GOLD_LIGHT : T_PAPER} />
          </g>
        );
      })}
      {lit && <path d={`M${(n - 1) * step + inX} ${h - 0.5}H${(n - 1) * step + inX + 90}`} stroke={T_LINE} strokeWidth="1" />}
    </svg>
  );
}

/** The band behind a page header: a quiet cool plane, its arches at the lower right (skin.css places both). */
export function TerraceBand({ lit = false, arches = 4 }: { lit?: boolean; arches?: number }) {
  return (
    <span className="m-terrace" aria-hidden="true" data-lit={lit ? "1" : "0"}>
      <TerraceArches lit={lit} arches={arches} />
    </span>
  );
}

/** Pipeline's empty state: three small steps up to the right. 96 by 64. */
export function TerraceSteps() {
  return (
    <svg className="m-terrace-steps" viewBox="0 0 96 64" width="96" height="64" aria-hidden="true" focusable="false">
      {[0, 1, 2].map((k) => {
        const x = 32 * k;
        const y = [44, 24, 0][k];
        return (
          <g key={k}>
            <rect x={x} y={y} width={96 - x} height={64 - y} fill={T_LINE} />
            <rect x={x} y={y} width={96 - x} height={3} fill={T_PAPER} />
          </g>
        );
      })}
    </svg>
  );
}
