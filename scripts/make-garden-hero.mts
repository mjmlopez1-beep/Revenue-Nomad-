/**
 * The homepage hero's garden (public/brand/skin/garden.webp), made from the brand's garden vector
 * (public/brand/skin/garden/garden-dark.svg) so it can be remade.
 *
 *   npx tsx scripts/make-garden-hero.mts [out.webp]
 *
 * The picture carries no words, leader lines or dots: SkinLanding.tsx draws the five callouts
 * (You, Fractional need signal, Mutual contact, Introduction, Contract signed) over it as real text,
 * so they stay crisp and readable on a phone. Here:
 *   - the line art in bone and the accents in lime, both opaque, on a transparent ground (the hero's
 *     evergreen shows through);
 *   - the gold path as one ribbon that sits right in the scene: it goes through the bottom archway
 *     under its arch and comes out from behind it, climbs both staircases as a runner laid on the
 *     steps (the treads drawn across it in darker gold), and ends behind the cypress and the right
 *     jamb of the top arch.
 *
 * Needs Chromium through Playwright (resolved from node_modules or NODE_PATH) and sharp.
 */
import { createRequire } from "node:module";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const SRC = join(ROOT, "public/brand/skin/garden/garden-dark.svg");
const OUT = resolve(process.argv[2] ?? join(ROOT, "public/brand/skin/garden.webp"));
const W = 1386;
const H = 1024;
const BONE = "#F3EFE6";
const LIME = "#C9F24D";
const GOLD = "#F2B63A";

const req = createRequire(import.meta.url);
const load = (m: string) => {
  try {
    return req(m);
  } catch {
    return createRequire(join(process.env.NODE_PATH?.split(":")[0] ?? "/usr/local/lib/node_modules_global", "x"))(m);
  }
};
const pw: typeof import("playwright") = load("playwright");
const sharp: typeof import("sharp") = load("sharp");

const src = readFileSync(SRC, "utf8");
const paths = src.match(/<path [^>]*\/>/g) ?? [];
const fillOf = (p: string) => /fill="(#[0-9A-Fa-f]{6})"/.exec(p)?.[1].toUpperCase();
const recolor = (p: string, fill: string) => p.replace(/ fill="#[0-9A-Fa-f]{6}"( fill-opacity="[^"]*")?/, ` fill="${fill}"`);
const bone = paths.filter((p) => fillOf(p) === "#F3EFE6").map((p) => recolor(p, BONE));
const lime = paths.filter((p) => fillOf(p) === "#93AB9F").map((p) => recolor(p, LIME));
const gold = paths.filter((p) => fillOf(p) === "#F2B63A");
if (bone.length !== 2 || lime.length !== 2 || gold.length !== 1) throw new Error(`unexpected garden source: ${bone.length} bone, ${lime.length} lime, ${gold.length} gold`);

const f = (n: number) => Math.round(n * 10) / 10;
const pts = (p: [number, number][]) => p.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L");
const poly = (p: [number, number][]) => `M${pts(p)}Z`;
const fillPath = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
/** A stroked line in the line art's own weight. */
const line = (p: [number, number][], color = BONE, w = 2.6) => `<path d="M${pts(p)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;

// ---- The bottom archway. From the You ring the path curves into the middle of the opening and runs straight
// back through it, narrowing with distance, until the arch's top hides it; behind the arch it bends right and
// comes out past the arch's outer ring. It is drawn under the line art and clipped to the opening and the
// ground in front of it, so the jambs and the arch are always in front.
const ARCH_OPENING = "M500 918 L500 832 C500 790 536 762 579 762 C620 762 643 792 643 832 L643 918 Z";
// Out from behind the arch's outer ring, on the ground between the foot of the flight and the arcade's top
// edge, to the foot of the lower stairs. Drawn under the line art and clipped to the right of the ring.
const ARCH_OUTSIDE = "M621.7 744 L630 748 L638 752 L644.5 756 L650.4 760 L655 764 L659.6 768 L663.5 772 L666.7 776 L669.7 780 L672 784 L674 788 L676 792 L676 800 L800 800 L800 700 L621.7 700 Z";
const groundRibbon = `<path d="M590 770 C625 768 690 754 772 738" stroke="${GOLD}" stroke-width="25" stroke-linecap="round" fill="none" clip-path="url(#archOutside)"/>`;
const emergeCut: [number, number][] = [[618, 742], [705, 722], [705, 798], [618, 798]];
// The path goes behind the top arch's right jamb: nothing of it shows past the jamb's line.
const jambCut: [number, number][] = [[1265, 255], [1290, 255], [1290, 305], [1265, 305]];
type Pt = [number, number];
const bez = (a: Pt, b: Pt, c: Pt, d: Pt, t: number): Pt => {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]) as Pt;
};
/** A ribbon along cubic segments; ws gives its width at each segment's ends, eased linearly between. */
const ribbon = (segs: [Pt, Pt, Pt, Pt][], ws: number[]) => {
  const c: Pt[] = [];
  const cw: number[] = [];
  segs.forEach((s, i) => {
    for (let k = i ? 1 : 0; k <= 24; k++) {
      c.push(bez(...s, k / 24));
      cw.push(ws[i] + (ws[i + 1] - ws[i]) * (k / 24));
    }
  });
  const left: Pt[] = [];
  const right: Pt[] = [];
  c.forEach((p, i) => {
    const a = c[Math.max(0, i - 1)];
    const b = c[Math.min(c.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const n = Math.hypot(dx, dy);
    const h = cw[i] / 2;
    left.push([p[0] + (dy / n) * h, p[1] - (dx / n) * h]);
    right.push([p[0] - (dy / n) * h, p[1] + (dx / n) * h]);
  });
  return poly([...left, ...right.reverse()]);
};
const TUNNEL = ribbon(
  [
    [[452, 1040], [480, 1010], [500, 990], [519, 980]],
    [[519, 980], [546, 966], [570, 942], [572, 905]],
    [[572, 905], [574, 860], [577, 805], [580, 760]],
  ],
  [52, 34, 26, 13],
);
const archInside = `<path d="${TUNNEL}" fill="${GOLD}" clip-path="url(#tunnel)"/>`;

// ---- The cypress at the top arch stands in front of the path: filled with the ground so the gold behind it
// is hidden, its outline drawn over.
const CYPRESS = "M1235.6 220 L1238.9 224 L1240.2 227 L1241.4 230 L1242.5 233 L1243.1 236 L1243.9 239 L1244.4 242 L1245.1 245 L1245.6 248 L1246.2 251 L1246.8 254 L1247.1 257 L1247.6 260 L1247.9 263 L1248.1 266 L1248.2 269 L1248.5 272 L1248.6 275 L1248.9 278 L1248.9 281 L1249.2 284 L1249.4 287 L1249.4 293 L1249.2 299 L1248.9 305 L1248.5 311 L1248 317 L1247.5 322 L1222.5 322 L1223.1 317 L1222.9 311 L1222.4 305 L1222.1 299 L1221.9 293 L1222 287 L1222.5 281 L1222.6 275 L1222.9 269 L1223.4 263 L1224.2 257 L1225 251 L1226.2 245 L1227.5 239 L1229 233 L1231 227 L1232.2 224 Z";
const GROUND = "#0B1D18";

// ---- The upper staircase: a gold runner up the left of the flight, its edges parallel to the stair's sides
// (the line through the steps' outer corners, 0.817 across for every 1 down), the treads drawn across it in
// darker gold. It meets the path's ground at the foot and the landing at the top.
const upSide = (y: number) => 938 - 0.8167 * (y - 471);
const UP_IN = 12;
const UP_W = 46;
const upRunner: [number, number][] = [
  [upSide(341) + UP_IN, 341],
  [upSide(347) + UP_IN + UP_W, 347],
  [upSide(497) + UP_IN + UP_W, 497],
  [upSide(497) + UP_IN, 497],
];
// At the top the runner narrows and turns right into the path on the landing, toward the top arch.
const UP_LANDING = `M${upSide(341) + UP_IN} 341 C1066 329 1088 296 1116 290 L1116 309.5 C1105 312 1100 335 ${upSide(347) + UP_IN + UP_W} 347 Z`;
// The source's top piece trailed down beside the stair's top steps; up to the landing's end it is cut away.
const upCut: [number, number][] = [
  [990, 280],
  [1116, 280],
  [1116, 400],
  [990, 400],
];

// ---- The lower staircase. The source's path ran round the right end of this flight with the steps bitten
// out of it; now it comes out from behind the arch, crosses the ground in front of the flight, climbs a
// runner up the flight and comes off at the top onto the left terrace, where the source's path carries on.
// The flight as drawn: each tread starts at its riser on the left and rises 0.145 to the right; the starts
// step 1.18 across for every 1 down. Its right side was under the source's gold; it is drawn here.
const LO_TREADS: [number, number][] = [
  [649, 660],
  [661, 671],
  [677, 683],
  [692, 695],
  [705, 707],
  [719, 720],
];
const LO_FOOT: [number, number] = [717, 731.5];
const LO_SLOPE = -0.145;
const LO_W = 95;
const loStart = (y: number) => 661 + 1.18 * (y - 671);
const LO_IN = 17; // clear of each step's riser on the left
const LO_RW = 40;
const loEdge = (y: number, off: number): [number, number] => [loStart(y) + off, y];
const loRunner: [number, number][] = [loEdge(636, LO_IN), loEdge(636, LO_IN + LO_RW), loEdge(727, LO_IN + LO_RW), loEdge(733, LO_IN)];
// Everything of the source's gold right of the arch, from its shoulder to the top of the flight, is cut away;
// what is left is the piece coming out from behind the arch and the stretch on the left terrace.
const loCut: [number, number][] = [
  [702, 850],
  [702, 676],
  loEdge(676, LO_IN + LO_RW),
  loEdge(596, LO_IN + LO_RW),
  [900, 596],
  [900, 850],
];
// From the right of the You ring up through the bottom arch, the source's path snaked left and back again;
// all of it is cut and redrawn as the one ribbon above (TUNNEL).
const archCut: [number, number][] = [
  [478, 770],
  [660, 770],
  [660, 1024],
  [400, 1024],
  [400, 940],
  [478, 940],
];
const loLines: string[] = [];
const loTread = ([x, y]: [number, number]) => (at: number) => y + LO_SLOPE * (at - x);
[...LO_TREADS, LO_FOOT].forEach((t, i, all) => {
  const y = loTread(t);
  const x1 = t[0] + LO_W;
  loLines.push(line([[t[0] + 20, y(t[0] + 20)], [x1, y(x1)]]));
  const next = all[i + 1];
  if (next) loLines.push(line([[x1, y(x1)], [x1, loTread(next)(x1)]]));
});
// Behind the flight's right side: the arcade's foot runs on to it, and its jambs come down to the foot or the flight.
loLines.push(line([[802, 669.8], [772, 673.4]]), line([[791.5, 660], [791.5, 671.2]]), line([[772.5, 650], [772.5, 669]]), line([[735.6, 635], [735.6, 647.5]]));

const SVG_DEBUG = process.env.GARDEN_SVG;

const restored = [...loLines, ...(process.env.GARDEN_EXTRA ? [process.env.GARDEN_EXTRA] : [])];

const newGold = [
  // from behind the arch's shoulder to the foot of the lower stairs
  // on the ground between the foot of the flight and the arcade's top edge
  fillPath(poly(loRunner), GOLD),
  fillPath(poly(upRunner), GOLD),
  fillPath(UP_LANDING, GOLD),
];
const DARK_GOLD = "#B57D1C";
const dark = (p: string) => p.replace(/ fill="#[0-9A-Fa-f]{6}"/, ` fill="${DARK_GOLD}"`).replace(/ stroke="#[0-9A-Fa-f]{6}"/, ` stroke="${DARK_GOLD}"`);

// The two new stops on the path, rings like the source's own (gold, 17 across the outside, a 9 hole the
// hero's evergreen shows through): Fractional need signal and Introduction. Keep in step with GARDEN_STOPS
// in app/landing/skin/SkinLanding.tsx, which draws the labels and leader lines to them.
const STOPS: [number, number][] = [
  [553, 604],
  [1080, 326],
];
const rings = STOPS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="${GOLD}"/>`).join("");
const holes = STOPS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#000"/>`).join("");

const defs = `<defs>
<mask id="holes" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}<circle cx="519" cy="979.5" r="10.5" fill="#000"/></mask>
<mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${fillPath(poly(loCut), "#000")}${fillPath(poly(archCut), "#000")}${fillPath(poly(emergeCut), "#000")}${fillPath(poly(jambCut), "#000")}${fillPath(poly(upCut), "#000")}</mask>
<clipPath id="tunnel"><path d="${ARCH_OPENING}"/><rect x="400" y="915" width="270" height="109"/></clipPath><clipPath id="archOutside"><path d="${ARCH_OUTSIDE}"/></clipPath>
<clipPath id="runners"><path d="${poly(loRunner)} ${poly(upRunner)}"/></clipPath>
<clipPath id="cypress"><rect x="1212" y="212" width="50" height="114"/></clipPath>
</defs>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">${defs}<g mask="url(#holes)">
${archInside}${groundRibbon}
${fillPath("M1204 278 L1258 268 L1267 266.6 L1267 282.4 L1206 295 Z", GOLD)}
${bone.join("")}${restored.join("")}${lime.join("")}
<g mask="url(#cut)">${gold.join("")}</g>
${newGold.join("")}
<g clip-path="url(#runners)">${[...bone, ...restored].map(dark).join("")}</g>
${fillPath(CYPRESS, GROUND)}<g clip-path="url(#cypress)">${lime.join("")}</g>
${rings}</g></svg>`;
if (SVG_DEBUG) writeFileSync(SVG_DEBUG, svg);

// Drawn at 2x and averaged down to 1386 by 1024: clean edges, and a file about the size of the old one.
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}img{display:block}</style></head><body><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" width="${W}" height="${H}"></body></html>`);
await page.waitForFunction(() => document.images[0]?.complete);
const raw = await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H }, omitBackground: true });
await browser.close();

await sharp(raw).resize(W, H, { kernel: "linear" }).webp({ quality: 80, alphaQuality: 70, effort: 6 }).toFile(OUT);
console.log(`${OUT}  ${W}x${H}  ${(statSync(OUT).size / 1024).toFixed(1)} KB`);
