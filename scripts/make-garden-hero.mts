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
 *   - the gold path as one ribbon: it runs up the upper staircase, through the bottom archway and
 *     behind the cypress at the top arch, and the ragged edge on the lower staircase is smoothed.
 *
 * Needs Chromium through Playwright (resolved from node_modules or NODE_PATH) and sharp.
 */
import { createRequire } from "node:module";
import { readFileSync, statSync } from "node:fs";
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

/** A stretch of ribbon: a stroked centre line, butt ends tucked under the ribbon it joins. */
const ribbon = (d: string, w: number) => `<path d="${d}" stroke="${GOLD}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
const patch = (d: string) => `<path d="${d}" fill="${GOLD}"/>`;

// Under the line art, where something stands in front of the path.
const behind = [
  // the cypress at the top arch: the path runs on to the threshold behind it
  patch("M1204 278 L1258 268 L1262 283 L1206 295 Z"),
  // through the bottom archway: out of the arch and up onto the terrace above it, the arch in front
  ribbon("M636 862 C662 858 676 838 678 812 C679 796 676 784 670 772", 19),
];
// Laid over the line art, the way the path lies on the terraces.
const over = [
  // up the upper staircase, from the foot of the stairs to where the path comes off them
  ribbon("M948 489 C972 470 990 440 1004 412 C1016 388 1026 368 1031 340", 32),
  // the lower staircase: a smooth inner edge where the steps bit into the ribbon
  patch("M682 648 C716 654 748 668 766 684 C780 696 784 708 778 722 L805 722 L800 690 L760 660 L700 640 Z"),
];

// The two new stops on the path, rings like the source's own (gold, 17 across the outside, a 9 hole the
// hero's evergreen shows through): Fractional need signal and Introduction. Keep in step with HERO_STOPS
// in app/landing/skin/SkinLanding.tsx, which draws the labels and leader lines to them.
const STOPS: [number, number][] = [
  [553, 604],
  [1031, 350],
];
const rings = STOPS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="${GOLD}"/>`).join("");
const holes = STOPS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#000"/>`).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none"><defs><mask id="holes" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}</mask></defs><g mask="url(#holes)">${behind.join("")}${bone.join("")}${lime.join("")}${gold.join("")}${over.join("")}${rings}</g></svg>`;

// Drawn at 2x and averaged down to 1386 by 1024: clean edges, and a file about the size of the old one.
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}img{display:block}</style></head><body><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" width="${W}" height="${H}"></body></html>`);
await page.waitForFunction(() => document.images[0]?.complete);
const raw = await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H }, omitBackground: true });
await browser.close();

await sharp(raw).resize(W, H, { kernel: "linear" }).webp({ quality: 80, alphaQuality: 70, effort: 6 }).toFile(OUT);
console.log(`${OUT}  ${W}x${H}  ${(statSync(OUT).size / 1024).toFixed(1)} KB`);
