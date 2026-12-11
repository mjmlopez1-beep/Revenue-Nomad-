/**
 * The older stylesheets' own colours under the brand (RN_SKIN, docs/brand.md).
 *
 *   npx tsx scripts/make-skin-legacy.mts          writes app/post/ui3/skin-legacy.css
 *   npx tsx scripts/make-skin-legacy.mts --check  exits 1 when the file is out of date (scripts/test-skin.mts)
 *
 * Many older rules write a colour of the old palette as a literal (#0b6b45 for "added", #ff5a1f for "hiring now",
 * the grey-green lines and inks) instead of a token, so remapping the tokens under html[data-skin="merlin"] never
 * reaches them. This reads every app stylesheet outside the skin layer and, for each declaration with one of those
 * literals, writes the same declaration with the brand's colour under html[data-skin="merlin"]. With the brand off
 * nothing here matches. Dark-theme rules are left out (the brand's product is light). The landing page, the
 * Fractions pictures and the member's own document (page3's .pe-canvas) keep their own rules.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createRequire } from "node:module";

const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, "app/post/ui3/skin-legacy.css");
const require = createRequire(join(ROOT, "package.json"));
const postcss = require("postcss");

/** Old literal -> the brand's colour (Figma BG13; the contrast pairs of BG15 hold: inks stay 4.5:1 on paper and white). */
export const LEGACY_MAP: Record<string, string> = {
  "#073f2f": "#0b1d18", // pine -> evergreen
  "#0e5640": "#183329", // pine hover -> canopy
  "#103e32": "#0b1d18", // forest
  "#155240": "#183329", // forest ink
  "#2f7a5f": "#3f6b5a", // forest 3 -> sage ink
  "#0b6b45": "#3f6b5a", // volt ink ("added", "done") -> sage ink, 5.3:1 on paper
  "#14a069": "#0b1d18", // the old focus green
  "#e8fbf2": "#e7ede8", // volt soft -> evergreen wash
  "#d9fbea": "#e7ede8",
  "#e8f3ee": "#e7ede8", // mint wash
  "#b9d9ca": "#b9c7bf", // mint line -> brand mint
  "#ff5a1f": "#f2b63a", // ember -> gold: hiring now is discovery (coral retired, brand refresh 2026-12-11)
  "#b23a0a": "#b3261e", // ember ink (errors) -> danger
  "#fff4ef": "#fcebe9", // ember wash -> danger wash
  "#0a1a13": "#0b1d18", // old ink
  "#15211b": "#0b1d18",
  "#28322d": "#26352f", // body ink
  "#5b6661": "#5b6a64", // muted
  "#68716c": "#5b6a64", // faint
  "#e2e6e3": "#dde2df", // line
  "#cdd4d0": "#86938d", // line strong
  "#f3f5f4": "#ecefed", // surface 2 -> the quiet fill
  "#f1f3f2": "#ecefed",
  "#eef1ef": "#ecefed",
  "#f6f8f7": "#f5f7f6", // row hover
  "#fafaf7": "#fbf9f4", // page -> paper
  "#f7f3ec": "#fbf9f4", // the old design's ground
  // brand pass 2026-12-11: the greys and tints the sweep still found
  "#808a85": "#86938d", // the grey outline of inputs and checks -> the brand's faint line, 3.5:1 on paper
  "#f7f8f7": "#f5f7f6", // a grey panel -> the table header grey
  "#fbfcfb": "#ffffff",
  "#fcfcfb": "#ffffff",
  "#f1f8f4": "#e7ede8", // a chosen row -> evergreen wash
  "#f7fbf9": "#e7ede8",
  "#e3e7e5": "#dde2df", // a step dot not reached -> the line
  "#c9d1cc": "#86938d", // a switch's off track -> pip off (Figma pip/off-light)
  "#e8eee9": "#ecefed", // an app's lettered tile -> the quiet fill
  "#9fb5ad": "#93ab9f", // a chart's middle band -> sage
  "#ffe7a8": "#fdf3dc", // a butter pill -> gold wash
  "#2a2218": "#0b1d18", // the old warm-brown initials -> evergreen
  "#6b4a0a": "#7a540c", // gold ink
  "#b8a888": "#86938d", // a stage's line -> line strong (Figma line/strong-on-light)
  "#2c8a8a": "#4e7f3f", // teal -> leaf (docs/brand.md supporting tokens)
  // purples and blues: neither is in the palette or the illustration tones (BG13, BG16)
  "#7856b5": "#4b5a33", // the old amethyst as a fill (a workflow group, a stage number) -> sand ink, paper words 7.6:1
  "#5b3f94": "#183329", // the deep panel's violet gradient -> hedge to evergreen
  "#3b2768": "#0b1d18",
  "#f5f0fd": "#ecefed",
  "#6b4da8": "#2c5346", // a card's scene in violets -> the night tones
  "#7c5db8": "#356255",
  "#4a3384": "#213f35",
  "#2b1d4f": "#0b1d18",
  "#efe6fb": "#ecefed",
  "#b59be6": "#93ab9f",
  "#7ea3ee": "#b9c7bf",
  "#f3e8f5": "#ecefed", // lilac tile -> the quiet fill
  "#efe4f7": "#ecefed",
  "#e3e8f7": "#e7ede8", // blue tiles -> evergreen wash
  "#ddf0f7": "#e7ede8",
  "#e8effc": "#e9efeb",
  "#e3ecfb": "#e9efeb",
  "#e8eefb": "#e9efeb",
  "#1f53b3": "#3a5449", // blue words -> stone ink
  "#23408e": "#3a5449",
  "#1f4fbf": "#1d6a7a", // a blue text link -> Tide (links on light are Tide)
  "#3d6cc7": "#5e7a6e", // a blue group -> stone
  "#c58a2e": "#c98a1e", // an old amber -> door light gold
  "#9c6a1c": "#8c7f35",
  "#5c6a63": "#5b6a64", // a grey group -> moss
  "#b76143": "#3f6b5a", // a rust group (not hiring now) -> sage ink
  "#a5543a": "#3f6b5a",
};

/** Stylesheets that are the skin layer, or keep their own colours. */
const SKIP = [
  "app/post/ui3/skin.css",
  "app/post/ui3/skin-legacy.css",
  "app/legal/brand.css",
  "app/landing/",
  "app/ui/fractions/",
  "app/post/proposals3/quote/", // the member's own quote, in their document's colours
  "app/globals.css", // its tokens are remapped by hand under html[data-skin="merlin"]
];
const KEEP_OWN = /\.pe-canvas|\[data-own-doc\]|\[data-third-party\]/;
const DARK = /prefers-color-scheme:\s*dark/;

function cssFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) cssFiles(p, out);
    else if (p.endsWith(".css")) out.push(p);
  }
  return out;
}

const hexRe = new RegExp(Object.keys(LEGACY_MAP).join("|"), "gi");

/** A colour property's family: a later rule of the same family can undo an earlier one, shorthand or not. */
const family = (prop: string): string | null => {
  if (prop.startsWith("--")) return prop;
  if (prop === "color") return "color";
  if (prop === "background" || prop === "background-color" || prop === "background-image") return "background";
  if (prop.startsWith("border") && !prop.includes("radius") && !prop.includes("spacing") && !prop.includes("collapse")) return "border";
  if (prop.startsWith("outline")) return "outline";
  if (["fill", "stroke", "box-shadow", "caret-color", "accent-color", "text-decoration-color", "column-rule-color"].includes(prop)) return prop;
  return null;
};
/** The classes of a selector's last compound, which name the element the rule styles. */
const lastClasses = (sel: string): string[] => {
  const last = sel.replace(/\([^()]*\)/g, "").split(/[\s>+~]+/).filter(Boolean).pop() ?? "";
  const cls = (last.split(/::?[a-z-]+/)[0].match(/\.[\w-]+/g) ?? []).map((c) => c.slice(1));
  // no class on the element itself (.row > [role="cell"]): the whole selector names it
  return cls.length ? cls : [`sel:${sel.replace(/\s+/g, " ")}`];
};

type Entry = { file: string; media: string[]; sels: string[]; decls: { prop: string; value: string; important: boolean; mapped: boolean }[] };

export function build(): string {
  const files = cssFiles(join(ROOT, "app"))
    .map((f) => relative(ROOT, f))
    .filter((f) => !SKIP.some((s) => f === s || f.startsWith(s)))
    .sort();
  // First pass: every light-theme rule, its selectors and its colour declarations.
  const entries: Entry[] = [];
  for (const file of files) {
    const root = postcss.parse(readFileSync(join(ROOT, file), "utf8"));
    root.walkRules((rule: any) => {
      // the media chain this rule sits in; dark-theme and keyframes rules are left out
      const media: string[] = [];
      for (let p = rule.parent; p && p.type !== "root"; p = p.parent) {
        if (p.type === "atrule") {
          if (/keyframes/i.test(p.name) || DARK.test(p.params)) return;
          if (p.name === "media" || p.name === "supports") media.unshift(`@${p.name} ${p.params}`);
          else return;
        }
      }
      const sels = (rule.selectors as string[]).map((x) => x.trim()).filter(
        (x) => !/^(:root|html|body\b)/.test(x) && !/data-theme="dark"|data-skin="merlin"|:not\(\[data-skin/.test(x) && !KEEP_OWN.test(x),
      );
      if (!sels.length) return;
      const decls: Entry["decls"] = [];
      rule.each((d: any) => {
        if (d.type !== "decl" || !family(d.prop)) return;
        hexRe.lastIndex = 0;
        decls.push({ prop: d.prop, value: d.value, important: !!d.important, mapped: hexRe.test(d.value) });
      });
      if (decls.length) entries.push({ file, media, sels, decls });
    });
  }
  // The (class, family) pairs an old literal is written for.
  const hot = new Set<string>();
  for (const e of entries) for (const d of e.decls) if (d.mapped) for (const x of e.sels) for (const c of lastClasses(x)) hot.add(`${c}|${family(d.prop)}`);
  // Second pass: each old literal in the brand's colour, and every other declaration of the same family on the same
  // element's classes restated beside it, in the same order, so the stylesheets' own later overrides (a phone layout,
  // an "on" state) still win as before: all of them move up by the same html[data-skin] prefix.
  const chunks: string[] = [];
  let count = 0;
  let cur = "";
  let lines: string[] = [];
  const flush = () => { if (lines.length) chunks.push(`/* ${cur} */\n${lines.join("\n")}`); lines = []; };
  for (const e of entries) {
    if (e.file !== cur) { flush(); cur = e.file; }
    const keep = e.decls.filter((d) => d.mapped || e.sels.some((x) => lastClasses(x).some((c) => hot.has(`${c}|${family(d.prop)}`))));
    if (!keep.length) continue;
    count += keep.filter((d) => d.mapped).length;
    const decls = keep.map((d) => `${d.prop}: ${d.mapped ? d.value.replace(hexRe, (m: string) => LEGACY_MAP[m.toLowerCase()]) : d.value}${d.important ? " !important" : ""};`);
    const sel = e.sels.map((x) => `html[data-skin="merlin"] ${x}`).join(",\n");
    let block = `${sel} { ${decls.join(" ")} }`;
    for (const m of [...e.media].reverse()) block = `${m} { ${block} }`;
    lines.push(block);
  }
  flush();
  // Icons drawn with the colour as an SVG attribute (stroke="#0B6B45"): the attribute loses to any rule.
  const attrs = Object.entries(LEGACY_MAP)
    .flatMap(([from, to]) => ["stroke", "fill"].map((a) => `html[data-skin="merlin"] :is(svg, path, circle, rect, line, polyline, polygon, ellipse, g)[${a}="${from}" i] { ${a}: ${to}; }`))
    .join("\n");
  return `/* Generated by scripts/make-skin-legacy.mts: do not edit by hand, run the script. ${count} old colours restated.
 * The older stylesheets' literal colours of the old palette, in the brand's, under html[data-skin="merlin"]
 * (RN_SKIN, docs/brand.md). Beside each, the same element's other declarations of that colour property are
 * restated as they are, so their order still decides. With the brand off nothing here matches. */
${chunks.join("\n\n")}

/* SVG icons that carry an old colour as an attribute (app TSX) */
${attrs}
`;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("make-skin-legacy.mts")) {
  const css = build();
  if (process.argv.includes("--check")) {
    const now = (() => { try { return readFileSync(OUT, "utf8"); } catch { return ""; } })();
    if (now !== css) { console.error("app/post/ui3/skin-legacy.css is out of date: run npx tsx scripts/make-skin-legacy.mts"); process.exit(1); }
    console.log("skin-legacy.css is current");
  } else {
    writeFileSync(OUT, css);
    console.log(`wrote ${relative(ROOT, OUT)} (${css.length} bytes)`);
  }
}
