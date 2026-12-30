/**
 * Every email's pictures: the heroes, the header strips and the mark from the brand's garden
 * (public/brand/skin/garden/garden-dark.svg, mark-on-dark.svg), the signal icons from the Fractions kit
 * (app/ui/fractions/icons.ts). Email clients don't draw SVG, so each picture is rasterised to a PNG
 * in public/email/, which the app serves and the email loads by its absolute address (lib/emailArt.ts).
 *
 *   npx tsx scripts/make-email-art.mts [sheet_dir]
 *
 * Makes:
 *   hero-morning@2x.png, hero-quiet@2x.png   1200 x 400 (shown 600 x 200): views of the garden
 *   icon-<kind>@2x.png, icon-<kind>@3x.png   80 and 120 square (shown 40), in the brand's illustration tones (BRAND_HEX): the email uses 2x, Slack and the app can take 3x
 *   merlin@2x.png                            the lockup on pine for the header, from public/brand/merlin-lockup-on-dark.png
 *   ../header/<kind>@2x.png                  1200 x 240 (shown 600 x 120): the header strip of every other email, a view of the garden each
 *   ../brand/mark@2x.png                     48 x 48 (shown 24): the mark in bone on evergreen, beside the wordmark
 * and, with sheet_dir, icons-sheet.png there: every icon at 32, 40 and 80px on white, on the
 * email's page colour and on its dark-mode page.
 *
 * Needs Chromium through Playwright (resolved from node_modules or NODE_PATH) and ImageMagick's
 * `convert`, which brings each PNG down to an indexed palette (flat art loses nothing).
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { BRAND_HEX, ICON, ICON_KINDS, icon, solid, type IconKind } from "../app/ui/fractions/icons";
import { HEADER_KINDS } from "../app/ui/fractions/mail";

const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, "public/email/crystal-ball");
/** The header strip of every other email (sign-in, messages, proposals, the plan, the weekly email). */
const HDR = join(ROOT, "public/email/header");
const BRAND = join(ROOT, "public/email/brand");
/** The brand's evergreen (lib/mailTokens.ts MAIL.pine), behind every picture. */
const EVERGREEN = "#0b1d18";
const sheetDir = process.argv[2] ? resolve(process.argv[2]) : null;
mkdirSync(OUT, { recursive: true });
mkdirSync(HDR, { recursive: true });
mkdirSync(BRAND, { recursive: true });

const req = createRequire(import.meta.url);
let pw: typeof import("playwright");
try {
  pw = req("playwright");
} catch {
  pw = createRequire(join(process.env.NODE_PATH?.split(":")[0] ?? "/usr/local/lib/node_modules_global", "x"))("playwright");
}
const tmp = mkdtempSync(join(tmpdir(), "email-art-"));
const browser = await pw.chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

/** One SVG to a PNG of exactly w by h pixels, then to an indexed palette of `colors`. */
async function raster(svg: string, w: number, hh: number, file: string, colors: number) {
  await page.setViewportSize({ width: w, height: hh });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:${EVERGREEN}">${svg}</body></html>`);
  const raw = join(tmp, "raw.png");
  await page.screenshot({ path: raw, clip: { x: 0, y: 0, width: w, height: hh } });
  execFileSync("convert", [raw, "-strip", "-dither", "None", "-colors", String(colors), "-define", "png:compression-level=9", "-define", "png:exclude-chunks=all", `PNG8:${file}`]);
  return statSync(file).size;
}

const sizes: [string, number][] = [];
/**
 * A view of the garden (1386 by 1024 in its own units): the box x, y, w (h follows the picture's shape) drawn at
 * w by h pixels on evergreen. Each email kind and each hero shows its own part of the garden.
 */
const GARDEN = readFileSync(join(ROOT, "public/brand/skin/garden/garden-dark.svg"), "utf8").replace(/^<svg /, '<svg style="position:absolute;left:0;top:0" ');
const garden = (x: number, y: number, vw: number, w: number, hh: number) => {
  const k = w / vw;
  return `<div style="position:relative;width:${w}px;height:${hh}px;overflow:hidden"><div style="position:absolute;left:${-x * k}px;top:${-y * k}px;width:${1386 * k}px;height:${1024 * k}px;transform-origin:0 0">${GARDEN.replace(/width="1386" height="1024"/, `width="${1386 * k}" height="${1024 * k}"`)}</div></div>`;
};
const HERO_VIEW: Record<"morning" | "quiet", [number, number]> = { morning: [186, 560], quiet: [186, 120] };
for (const kind of Object.keys(HERO_VIEW) as ("morning" | "quiet")[]) {
  const f = join(OUT, `hero-${kind}@2x.png`);
  const [x, y] = HERO_VIEW[kind];
  sizes.push([f, await raster(garden(x, y, 1200, 1200, 400), 1200, 400, f, 64)]);
}
/** Each email kind's view: the gate for signing in, the terraces for a letter, the stair for a proposal, the top door once signed. */
const HEADER_VIEW: Record<(typeof HEADER_KINDS)[number], [number, number]> = { door: [300, 730], letter: [386, 520], proposal: [386, 380], signed: [386, 80], plan: [386, 250], week: [300, 600] };
for (const kind of HEADER_KINDS) {
  const f = join(HDR, `${kind}@2x.png`);
  const [x, y] = HEADER_VIEW[kind];
  sizes.push([f, await raster(garden(x, y, 1000, 1200, 240), 1200, 240, f, 64)]);
}
// The mark, bone on evergreen: 2x of 24 by 24.
{
  const f = join(BRAND, "mark@2x.png");
  const mark = readFileSync(join(ROOT, "public/brand/skin/mark-on-dark.svg"), "utf8").replace(/width="64" height="64"/, 'width="48" height="48"');
  sizes.push([f, await raster(mark, 48, 48, f, 32)]);
}
for (const kind of ICON_KINDS) {
  for (const [scale, px] of [[2, 80], [3, 120]] as const) {
    const f = join(OUT, `icon-${kind}@${scale}x.png`);
    sizes.push([f, await raster(solid(icon(kind), ICON, ICON, { w: px, h: px }, 0.35, BRAND_HEX), px, px, f, 32)]);
  }
}
// The lockup, white on pine: 2x of 96 by 28. Painted onto pine so it never shows a transparent edge.
const lock = join(OUT, "merlin@2x.png");
execFileSync("convert", [join(ROOT, "public/brand/merlin-lockup-on-dark.png"), "-background", "#073f2f", "-alpha", "remove", "-alpha", "off", "-filter", "Lanczos", "-resize", "192x56!", "-strip", "-dither", "None", "-colors", "32", "-define", "png:compression-level=9", `PNG8:${lock}`]);
sizes.push([lock, statSync(lock).size]);

if (sheetDir) {
  mkdirSync(sheetDir, { recursive: true });
  const LABEL: Record<IconKind, string> = {
    hired: "Hired a fractional", role: "Open role", ended: "Fractional seat ended", rehire: "Hired fractionals before", tenure: "Seat at 12 months", arrival: "New leader",
    departure: "Leader no longer listed", gap: "No leader on their team page", funding: "Raised money", team: "Team hiring", growing: "Growing", new: "New since yesterday", still: "Still a good time",
  };
  const src = (k: IconKind, s: 2 | 3) => `data:image/png;base64,${readFileSync(join(OUT, `icon-${k}@${s}x.png`)).toString("base64")}`;
  const cell = (k: IconKind, bg: string, ink: string) =>
    `<div style="display:flex;align-items:center;gap:14px;padding:10px 14px;background:${bg}"><img src="${src(k, 2)}" width="32" height="32"><img src="${src(k, 2)}" width="40" height="40"><img src="${src(k, 3)}" width="80" height="80"><span style="font:600 14px/18px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${ink}">${LABEL[k]}<br><span style="font-weight:400;color:#5b6661;font-size:12px">${k}</span></span></div>`;
  const col = (bg: string, ink: string, title: string) => `<div style="flex:1"><div style="font:700 13px/16px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#5b6661;padding:0 14px 8px">${title}</div>${ICON_KINDS.map((k) => cell(k, bg, ink)).join("")}</div>`;
  const html = `<!doctype html><html><body style="margin:0;padding:28px;background:#fafaf7;width:1180px">
<div style="font:800 28px/34px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#073f2f;letter-spacing:-.02em;margin:0 0 4px">Crystal Ball signal icons</div>
<div style="font:14px/20px -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#28322d;margin:0 0 20px">Fractions, 48-unit tiles. Each shown at 32, 40 (the email) and 80px. Seats on mint, leaders on sand, the company on pine; the two group marks last.</div>
<div style="display:flex;gap:16px">${col("#ffffff", "#0a1a13", "On white (the card)")}${col("#fafaf7", "#0a1a13", "On the page")}${col("#0f1f19", "#e8efe9", "Dark mode")}</div></body></html>`;
  await page.setViewportSize({ width: 1236, height: 800 });
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: join(sheetDir, "icons-sheet.png"), fullPage: true });
}
await browser.close();
let total = 0;
for (const [f, n] of sizes) {
  total += n;
  console.log(`${(n / 1024).toFixed(1).padStart(6)} KB  ${f.slice(ROOT.length + 1)}`);
}
console.log(`${(total / 1024).toFixed(1).padStart(6)} KB  in all`);
