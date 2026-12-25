/**
 * Any company's branding on a proposal, from its website (RN_P3_BRAND, lib/proposals/brand): how a site is read, judged, kept
 * and paid for. scripts/test-brand2-look.mts checks what a proposal then does with it.
 *
 *   npx tsx scripts/test-brand2.mts
 *
 * In process, on made-up companies whose pages and logos are drawn in ./brand-sites.mts. Nothing leaves the machine: a page is
 * handed to the reader, or served on loopback, and the paid look's provider is a stand-in here.
 *
 *  1. Contrast: every word reads on its ground at 4.5 to 1 or better, over 24,000 looks, the worst colors in every pairing.
 *  2. What a member picks: a color stays itself when words read on it, the logo is always where it can be seen, any hex they type.
 *     A logo they give says the color when the website could not, and in many colors it is what they choose from.
 *  3. The free fonts: the files, their licenses, their sizes, and only the ones a page uses.
 *  4. Made-up companies: each gets its own look, or the question it should.
 *  5. Traps real sites set: other firms' logos, houses and menus, kit colors, hovers, a guard's script, a logo that won't open.
 *  6. The second look: asked for only when it is needed, merged, and never believed over the three rules.
 *  7. A logo file is data: scripts, outside links and bombs are gone, and what is uploaded is drawn again.
 *  8. The network: public addresses only, robots.txt, one read for many askers, what is kept and for how long.
 *  9. Money: one paid look in 90 days, claimed on disk before it is asked for, the spend brake, a provider that fails.
 * 10. The words Merlin says about it.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MADE, MARKS, css, home, html, ioOf, logo, page, serve, sheet, site, svg, symbol, type Made, type Site } from "./brand-sites.mts";
import { dice } from "./dice.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-brand2-"));
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members: [], companies: [], engagements: [], contacts: [] }));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_ID_SECRET: "test-id-secret-b2", RN_SCAN_TEST: "1", RN_BILLING: "0", RN_DIGEST: "0" });
for (const k of ["RN_BRAND_LOOKUP", "FIRECRAWL_API_KEY", "RN_ABOUT_TEST_PORT", "RN_SPEND_BUDGET_USD", "RN_SPEND_BASE_USD", "RN_FIRECRAWL_USD_PER_CREDIT", "RN_REQUIRE_SEED"]) delete process.env[k];

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `\n      got ${(typeof detail === "string" ? detail : JSON.stringify(detail) ?? "undefined").slice(0, 700)}`}`);
};
const part = (t: string) => console.log(`\n${t}`);

/** Everything that would leave the machine: refused, and counted for the last check. */
const out: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  out.push(String(input instanceof Request ? input.url : input).slice(0, 80));
  throw new Error("The checks do not use the network.");
}) as typeof fetch;

const { WHITE, apart, chroma, colorName, con, lum, typedHex } = await import("@/lib/proposals/brand/color");
const { TEXT_PAIRS, SHOWS_AT, dress, inUse, logoSize, nameFromDomain, older, pageBrand, reads, shows, theme, themeVars, withLogo, PLAIN_LOOK } = await import("@/lib/proposals/brand/look");
const { FACE, FONT_FILES, faceOf, fontFaces, fontName } = await import("@/lib/proposals/brand/fonts");
const { FONT_KEYS, LOGO_FILE_MAX, LOGO_TOO_BIG } = await import("@/lib/proposals/brand/types");
type BrandRead = import("@/lib/proposals/brand/types").BrandRead;
type BrandLogo = import("@/lib/proposals/brand/types").BrandLogo;
type BrandPicks = import("@/lib/proposals/brand/types").BrandPicks;
const { readSite } = await import("@/lib/proposals/brand/read");
const { cleanSvg } = await import("@/lib/proposals/brand/svg");
const { canDraw, drawAny, logoPng, measure } = await import("@/lib/proposals/brand/picture");
const { drawing, drawingPid, DRAW_MS } = await import("@/lib/proposals/brand/drawing");
const { uploadedLogo, LOGO_UNDRAWN, LOGO_UNREAD } = await import("@/lib/proposals/brand/upload");
const { sameCompany } = await import("@/lib/proposals/brand/judge");
const { itsSite } = await import("@/lib/proposals/brand/page");
const { namesIt, sameClient } = await import("@/lib/proposals/brand/whose");
const sharp = (await import("sharp")).default;

/** The same numbers every run. */
const rnd = dice(20261225);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const anyHex = () => `#${Math.floor(rnd() * 0x1000000).toString(16).padStart(6, "0")}`;
const near = (a: string | undefined, b: string, d = 4) => !!a && apart(a, b) <= d;

/* ===================================================================================== */
part("1. Contrast");
{
  const HARD = ["#ffffff", "#000000", "#e8ff2a", "#ffff00", "#fbdce6", "#6b3f1d", "#ff0000", "#00ff00", "#0000ff", "#00ffff", "#ff00ff", "#808080", "#767676", "#777777", "#fffffe", "#010101", "#7f7f00", "#ff8000", "#c0c0c0"];
  const seen = new Set<string>();
  let looks = 0;
  let bad = 0;
  let worst = 99;
  const first: string[] = [];
  const hold = (t: ReturnType<typeof theme>, why: string) => {
    looks++;
    for (const [a, b] of TEXT_PAIRS) {
      const n = con(String(t[a]), b === "white" ? WHITE : String(t[b]));
      if (n < worst) worst = n;
      if (!(n >= 4.5)) bad++, first.length < 4 && first.push(`${a} on ${b}: ${n.toFixed(2)} (${why})`);
    }
    if (!reads(t)) seen.add(why);
    for (const [k, v] of Object.entries(t)) if (/^#|NaN|undefined/.test(String(v)) && !/^#[0-9a-f]{6}$/.test(String(v))) bad++, first.push(`${k} is ${v}`);
  };
  const faces = Object.values(FACE);
  for (const main of HARD) for (const second of HARD) hold(theme({ ...dress({ main, second }), radius: 8 }, faces[0], "inter"), `${main} with ${second}`);
  for (const main of HARD) for (const second of HARD) hold(theme({ ...dress({ main, second, picked: { main: true, second: true } }), radius: 8 }, faces[0], "inter"), `picked ${main} with ${second}`);
  check(`the hardest colors, each beside each (white, black, neon yellow, pale pink, brown, two the same): ${HARD.length * HARD.length * 2} looks, every word at 4.5 to 1 or better`, bad === 0, first);
  // Whole looks as a page gets them: any read, any picks, any logo.
  const read = (): BrandRead => {
    const [a, b] = [rnd() < 0.2 ? pick(HARD) : anyHex(), rnd() < 0.2 ? pick(HARD) : anyHex()];
    const logos = Array.from({ length: Math.floor(rnd() * 3) }, (_, i): BrandLogo => ({ id: `l${i + 1}`, src: "data:image/png;base64,AA==", w: 20 + rnd() * 700, h: 20 + rnd() * 200, onLight: rnd() < 0.5, onDark: rnd() < 0.5, mark: rnd() < 0.3, from: "site", colors: Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => [rnd() < 0.3 ? pick(HARD) : anyHex(), rnd()] as [string, number]), ...(rnd() < 0.15 ? { box: anyHex() } : {}) }));
    return { v: 1, domain: "larkfield.example", name: "Larkfield", source: "site", logo: logos[0] ?? null, logos: logos.slice(1), colors: [{ hex: a, from: "logo" }, { hex: b, from: "button" }], main: a, second: b, look: { ...PLAIN_LOOK, ...dress({ main: a, second: b, darks: rnd() < 0.5 ? [anyHex()] : [] }), head: pick(FONT_KEYS), body: pick(FONT_KEYS), radius: rnd() * 120, darks: rnd() < 0.4 ? [anyHex(), pick(HARD)] : [], ink: rnd() < 0.4 ? anyHex() : undefined }, sure: { logo: true, color: true }, trust: { logo: 1, color: 1, second: 1, letters: 1, corners: 1 }, at: iso(0) };
  };
  const picks = (): BrandPicks => ({ ...(rnd() < 0.5 ? { main: rnd() < 0.3 ? pick(HARD) : anyHex() } : {}), ...(rnd() < 0.4 ? { second: rnd() < 0.3 ? pick(HARD) : anyHex() } : {}), ...(rnd() < 0.2 ? { logo: pick(["none", "l1", "l2", "up", "l9"]) } : {}), ...(rnd() < 0.3 ? { letters: pick(["modern", "classic", "bold"] as const) } : {}), ...(rnd() < 0.3 ? { corners: pick(["square", "soft", "round"] as const) } : {}) });
  let lostLogo = 0;
  let fonts = 0;
  const N = 24_000;
  for (let i = 0; i < N; i++) {
    const r = read();
    const p = picks();
    const page = pageBrand(r, p);
    hold(page.theme, `look ${i}`);
    const all = [r.logo, ...r.logos].filter((l): l is BrandLogo => !!l);
    const used = page.logo ? (p.logo && p.logo !== "none" ? all.find((l) => l.id === p.logo) ?? r.logo : r.logo) : null;
    // Where it stands it shows at least as well as on the other ground.
    if (used && page.logo) {
      const [on, off] = page.strip ? [WHITE, page.theme.cover] : [page.theme.cover, WHITE];
      if (shows(used, on) < SHOWS_AT && shows(used, on) < shows(used, off)) lostLogo++;
    }
    if (page.fonts.length < 1 || page.fonts.length > 2 || page.fonts.some((f) => !FONT_FILES[f])) fonts++;
  }
  check(`${N.toLocaleString("en-US")} random looks (any read, picks and logo): every word at 4.5 to 1 or better, the lowest ${worst.toFixed(2)}`, bad === 0 && seen.size === 0, first);
  check("  the logo always stands where more of it shows, on the cover or on a white strip", lostLogo === 0, lostLogo);
  check("  one or two fonts a page, all of them ours", fonts === 0, fonts);
  const two = dress({ main: "#2456c7", second: "#2456c7" });
  check("  two equal colors still give a button that is not the ground", two.deep !== two.accent && con(two.deep, theme({ ...two, radius: 8 }, FACE.plain, "inter").acc) >= 4.5, two);
  const o = older(pageBrand(read()));
  check("  the older six colors read too (code that has not moved yet)", con(o.onCover, o.cover) >= 4.5 && con(o.onAccent, o.accent) >= 4.5 && con(o.accent, WHITE) >= 4.5 && con(o.ink, o.paper) >= 4.5, o);
  check("  a theme as custom properties, one each", Object.keys(themeVars(theme({ deep: "#0f2438", accent: "#f2a52e", radius: 8 }, FACE.plain, "inter"))).every((k) => /^--k-[a-z0-9]+$/.test(k)));
}

/* ===================================================================================== */
part("2. What a member picks");
{
  const base: BrandRead = { v: 1, domain: "larkfield.example", name: "Larkfield", source: "site", logo: null, logos: [], colors: [{ hex: "#0f2438", from: "logo" }, { hex: "#f2a52e", from: "logo" }], main: "#0f2438", second: "#f2a52e", look: { ...PLAIN_LOOK, deep: "#0f2438", accent: "#f2a52e", head: "jakarta", body: "inter" }, sure: { logo: true, color: true }, trust: { logo: 1, color: 1, second: 1, letters: 1, corners: 1 }, at: iso(0) };
  let kept = 0;
  let asked = 0;
  for (let i = 0; i < 1500; i++) {
    const c = anyHex();
    if (con(WHITE, c) < 4.5 || chroma(c) <= 0.1) continue;
    asked++;
    if (pageBrand(base, { main: c }).theme.cover === c) kept++;
  }
  check(`a main color words read on is the cover, exactly as picked (${asked} colors)`, kept === asked, { kept, asked });
  check("a picked color too light for words leads as the accent, on a ground it shines on", (() => {
    const t = pageBrand(base, { main: "#e8ff2a" }).theme;
    return near(t.acc, "#e8ff2a") && lum(t.cover) < 0.1;
  })(), pageBrand(base, { main: "#e8ff2a" }).theme);
  check("a picked second color is the accent", near(pageBrand(base, { second: "#ffd400" }).theme.acc, "#ffd400"));
  check("letters and corners change alone", (() => {
    const p = pageBrand(base, { letters: "classic", corners: "round" });
    return p.theme.head.includes("Fraunces") && p.theme.r === "99px" && p.theme.cover === "#0f2438" && p.fonts.join() === "fraunces,inter";
  })());
  check('"Modern" keeps the site\'s own plain letters', pageBrand(base, { letters: "modern" }).theme.head.includes("Jakarta"));
  check("what is in use is what was picked, else what was read", JSON.stringify(inUse(base, { main: "#123456" })) === JSON.stringify({ main: "#123456", second: "#f2a52e", letters: "modern", corners: "soft" }), inUse(base, { main: "#123456" }));
  const HEX: [string, string | null][] = [["#1f2a44", "#1f2a44"], ["1F2A44", "#1f2a44"], [" #0AF ", "#00aaff"], ["0af", "#00aaff"], ["#12345", null], ["purple", null], ["", null], ["#1f2a44ff", null], ["12345g", null]];
  check("a color typed with or without #, 3 or 6 letters and numbers, any capitals", HEX.every(([a, b]) => typedHex(a) === b), HEX.map(([a]) => typedHex(a)));
  const NAMES: [string, string][] = [["#0f2438", "Dark blue"], ["#f2a52e", "Orange"], ["#e8ff2a", "Yellow"], ["#ffffff", "White"], ["#000000", "Black"], ["#fbdce6", "Pale pink"], ["#6b3f1d", "Brown"], ["#0d7a72", "Teal"], ["#2f6f3e", "Green"], ["#808080", "Gray"]];
  check("a swatch is called what people call it", NAMES.every(([h, n]) => colorName(h) === n), NAMES.map(([h]) => colorName(h)));
  const stands = (colors: [string, number][], deep: string, darks: string[] = [], inner: string[] = []) => pageBrand({ ...base, logo: { id: "l1", src: "data:image/png;base64,AA==", w: 200, h: 40, onLight: true, onDark: true, mark: false, from: "site", colors, inner }, main: deep, look: { ...base.look, deep, accent: "#f2a52e", darks } });
  const where = (p: ReturnType<typeof stands>) => `${p.theme.cover} ${p.strip ? "strip" : "cover"}`;
  const GROUNDS: [string, string, string][] = [
    ["dim green letters on a nearly black cover go on the white strip", where(stands([["#316b3b", 0.86], ["#f8ab25", 0.14]], "#231f20")), "#231f20 strip"],
    ["bright ones stay on it", where(stands([["#7cc98a", 0.86], ["#f8ab25", 0.14]], "#231f20")), "#231f20 cover"],
    ["a badge with white cut into it keeps the company's navy, on the strip", where(stands([["#0958a3", 0.42], ["#ffffff", 0.29], ["#f06224", 0.29]], "#002d55", ["#0a131c"], ["#ffffff"])), "#002d55 strip"],
    ["teal letters and golden digits with a white line round them keep the company's teal, on the strip", where(stands([["#14606a", 0.26], ["#ffffff", 0.23], ["#d2ac3c", 0.3], ["#b6d795", 0.07], ["#5fa548", 0.06]], "#125f69", ["#0a1f3d"], ["#ffffff", "#d2ac3c"])), "#125f69 strip"],
    ["white letters beside a red mark, on a red cover: the site's black takes the cover, for white would lose them", where(stands([["#ffffff", 0.82], ["#bb0026", 0.18]], "#bb0026", ["#122124"])), "#122124 cover"],
  ];
  check(`where a logo stands: ${GROUNDS.map((g) => g[0]).join("; ")}`, GROUNDS.every(([, got, want]) => got === want), GROUNDS);
  const long = { ...base, name: "Larkfield Heating and Cooling Services of the Valley" };
  check("a long name is written short when the address starts the same; the member's own words win", pageBrand(long).name === "Larkfield" && pageBrand(long, {}, "Larkfield Energy").name === "Larkfield Energy" && pageBrand({ ...base, name: null }).name === "Larkfield" && nameFromDomain("www.larkfield-energy.example") === "Larkfield energy", [pageBrand(long).name, nameFromDomain("www.larkfield-energy.example")]);
  const sizes = [[400, 40], [40, 40], [900, 60], [30, 90], [1, 1]].map(([w, h]) => logoSize(w, h));
  check("any logo takes about the same room: at most 190 by 36", sizes.every((s) => s.w <= 190 && s.h <= 36 && s.w >= 1 && s.h >= 10), sizes);

  // A website that was shut to Merlin, and the logo the member gave.
  const shut: BrandRead = {
    v: 1, domain: "coppervale.example", name: null, source: "plain", logo: null, logos: [], colors: [], look: PLAIN_LOOK, sure: { logo: false, color: false }, trust: { logo: 0, color: 0, second: 0, letters: 0, corners: 0 },
    ask: [{ what: "logo", say: "Do you have a logo for Coppervale?", choices: [] }, { what: "color", say: "Which color belongs to Coppervale?", choices: [] }], why: "coppervale.example does not let Merlin read it.", at: iso(0),
  };
  const art = (colors: [string, number][], more: Partial<BrandLogo> = {}): BrandLogo => ({ id: "up", src: "data:image/png;base64,AA==", w: 200, h: 40, onLight: true, onDark: false, mark: false, from: "upload", colors, ...more });
  const gave = (colors: [string, number][], more?: Partial<BrandLogo>): BrandPicks => ({ logo: "up", upload: art(colors, more) });
  const told = (p: BrandPicks, r = shut) => {
    const q = withLogo(r, p).ask?.find((x) => x.what === "color");
    const t = pageBrand(r, p).theme;
    return q ? `asks ${q.choices.map((c) => c.label).join(", ")}${t.cover === PLAIN_LOOK.deep ? "" : " on another cover"}` : `${t.cover} ${t.acc}`;
  };
  const GIVEN: [string, string, string][] = [
    ["a green one: a green page", told(gave([["#0a7a4a", 1]])).split(" ")[0], "#0a7a4a"],
    ["navy and orange: orange on navy", told(gave([["#0f2438", 0.6], ["#f2a52e", 0.4]])), "#0f2438 #f2a52e"],
    ["navy alone: a navy page", told(gave([["#0f2438", 1]])).split(" ")[0], "#0f2438"],
    ["navy with a red dot: still navy", told(gave([["#0f2438", 0.97], ["#b01020", 0.03]])).split(" ")[0], "#0f2438"],
    ["yellow and black: yellow on black", told(gave([["#111111", 0.7], ["#ffe600", 0.3]])), "#111111 #ffe600"],
    ["white letters on their own red: red", told(gave([["#c22b2b", 0.5], ["#ffffff", 0.5]], { box: "#c22b2b" })).split(" ")[0], "#c22b2b"],
    ["black alone: asked", told(gave([["#111111", 1]])), "asks Black"],
    ["a slate gray is a gray: asked", told(gave([["#334155", 1]])), "asks Blue"],
    ["black with a red dot: asked, both to tap", told(gave([["#111111", 0.97], ["#d92027", 0.03]])), "asks Red, Black"],
    ["white alone: asked as before", told(gave([["#ffffff", 1]])), "asks "],
    ["four colors: asked, with those four", told(gave([["#d92027", 0.25], ["#1f7a4d", 0.25], ["#2456c7", 0.25], ["#f2c500", 0.25]])), "asks Red, Green, Blue, Yellow"],
    ["a photo: asked", told(gave([["#2456c7", 0.6], ["#c9b28a", 0.4]], { photo: true })).split(" ")[0], "asks"],
    ['"Use the name" after it: the color stays', told({ ...gave([["#0a7a4a", 1]]), logo: "none" }).split(" ")[0], "#0a7a4a"],
    ["undone: as the website left it", told({ upload: art([["#0a7a4a", 1]]) }), "asks "],
    ["one picked from those found says it the same way", told({ logo: "l2" }, { ...shut, logos: [art([["#111111", 1]], { id: "l1", from: "site" }), art([["#0a7a4a", 1]], { id: "l2", from: "site" })] }).split(" ")[0], "#0a7a4a"],
    ["a color picked by hand wins", pageBrand(shut, { ...gave([["#0a7a4a", 1]]), main: "#5533aa" }).theme.cover, "#5533aa"],
  ];
  check(`a logo the member gave when the website could not say its color: ${GIVEN.map((g) => g[0]).join("; ")}`, GIVEN.every(([, got, want]) => got === want), GIVEN.filter(([, got, want]) => got !== want));
  const both = withLogo(shut, gave([["#0a7a4a", 1]]));
  check("  then there is no reason left to give, and what is in use is the logo's color", !both.why && both.sure.color && both.source === "site" && inUse(shut, gave([["#0a7a4a", 1]])).main === "#0a7a4a" && !!withLogo({ ...shut, ask: [{ what: "company", say: "What is the website of Coppervale?", choices: [] }] }, gave([["#0a7a4a", 1]])).why, both);
  const stays = withLogo(base, gave([["#0a7a4a", 1]]));
  check("  a website that was sure of its colors keeps them, with the logo's beside them to pick", pageBrand(base, gave([["#0a7a4a", 1]])).theme.cover === "#0f2438" && stays.main === "#0f2438" && stays.colors.map((c) => c.hex).join() === "#0f2438,#f2a52e,#0a7a4a", stays.colors);
  let dim = 0;
  let twice = 0;
  for (let i = 0; i < 4000; i++) {
    const n = 1 + Math.floor(rnd() * 5);
    const p = gave(Array.from({ length: n }, (): [string, number] => [rnd() < 0.15 ? pick(["#ffffff", "#000000", "#e8ff2a", "#fbdce6"]) : anyHex(), Math.round((0.02 + rnd()) * 100) / 100]), rnd() < 0.2 ? { box: anyHex() } : {});
    const x = pageBrand(shut, p);
    if (!reads(x.theme)) dim++;
    if (JSON.stringify(pageBrand(withLogo(shut, p), p)) !== JSON.stringify(x)) twice++;
  }
  check("  4,000 random logos: every word reads, and asking twice changes nothing", !dim && !twice, { dim, twice });
}

/* ===================================================================================== */
part("3. The free fonts");
{
  const at = path.join(ROOT, "public/fonts/brand");
  const files = readdirSync(at).filter((f) => f.endsWith(".woff2")).sort();
  const listed = Object.values(FONT_FILES).map((f) => path.basename(f.file)).sort();
  check(`${files.length} files, each in the list and each in its place`, files.join() === listed.join(), { files, listed });
  check("each weighs what the list says, and is a real woff2", Object.values(FONT_FILES).every((f) => statSync(path.join(ROOT, "public", f.file)).size === f.bytes && readFileSync(path.join(ROOT, "public", f.file)).subarray(0, 4).toString("latin1") === "wOF2"), Object.values(FONT_FILES).map((f) => [f.file, statSync(path.join(ROOT, "public", f.file)).size, f.bytes]));
  const most = Math.max(...FONT_KEYS.flatMap((a) => FONT_KEYS.map((b) => (a === b ? FONT_FILES[a].bytes : FONT_FILES[a].bytes + FONT_FILES[b].bytes))));
  check(`the heaviest pair is ${Math.round(most / 1024)} KB`, most < 170_000, most);
  const lic = readFileSync(path.join(at, "LICENSES.txt"), "utf8");
  check("the license names every font, its makers and the SIL Open Font License", ["Plus Jakarta Sans", "Inter", "Figtree", "Red Hat Display", "Space Grotesk", "Fraunces", "Archivo"].every((n) => lic.includes(n)) && /SIL OPEN FONT LICENSE/i.test(lic) && /Version 1\.1/i.test(lic));
  const rule = fontFaces(["fraunces", "inter", "inter"]);
  check("a page's rules name only the fonts it uses, once each", (rule.match(/@font-face/g) ?? []).length === 2 && rule.includes("fraunces.woff2") && rule.includes("inter.woff2") && !rule.includes("archivo") && /font-display:swap/.test(rule));
  const sheets = ["app/globals.css", "app/sign/look.css", "app/sign/page3.css", "app/post/proposals3/p3-editor.css", "app/post/proposals3/editor/look-panel.css"].map((f) => readFileSync(path.join(ROOT, f), "utf8")).join("\n");
  check("no style sheet of ours loads them for everyone", !/fonts\/brand\//.test(sheets) && !/Brand (Jakarta|Inter|Figtree|Red Hat|Grotesk|Fraunces|Archivo)/.test(sheets));
  const FEEL: [string, string][] = [['"Playfair Display", Georgia, serif', "serif"], ['"Sofia-Pro", Arial, sans-serif', "soft"], ['"Poppins", sans-serif', "round"], ["__Oswald_a1b2c3, __Oswald_Fallback_a1b2c3", "narrow"], ['"Space Grotesk"', "mono"], ["Marselis, Georgia, serif", "serif"], ['"Open Sans", sans-serif', "plain"], ["Futura PT, sans-serif", "display"], ["Archivo", "wide"], ["system-ui, -apple-system", "plain"]];
  check("a private font gets the free one that feels the same", FEEL.every(([v, k]) => faceOf(v).face === k), FEEL.map(([v]) => [v, faceOf(v).face]));
  check("a list that names only what every computer has says nothing of the company", fontName("system-ui, -apple-system, 'Segoe UI', sans-serif") === null && !faceOf("system-ui").known);
}

/* ===================================================================================== */
part("4. Made-up companies");
check("pictures can be drawn here (sharp)", await canDraw());
const reading = async (s: Site, o: Parameters<typeof ioOf>[1] = {}) => (await readSite(s.domain, ioOf(s, o), iso(0))).read;
const say = (r: BrandRead) => (r.ask ?? []).map((q) => `${q.say} [${q.choices.map((c) => c.label).join(", ")}]`);
{
  const got = Object.fromEntries(await Promise.all((Object.keys(MADE) as Made[]).map(async (k) => [k, await reading(MADE[k])]))) as Record<Made, BrandRead>;
  const dressed = (k: Made) => pageBrand(got[k]);
  const ok = (k: Made, what: string, yes: boolean) => check(what, yes, { sure: got[k].sure, main: got[k].main, second: got[k].second, look: got[k].look, logo: got[k].logo && { w: got[k].logo!.w, h: got[k].logo!.h, colors: got[k].logo!.colors }, ask: say(got[k]), why: got[k].why, name: got[k].name });
  const sure = (k: Made) => got[k].sure.logo && got[k].sure.color && !got[k].ask;
  ok("larkfield", "Larkfield: its own logo and name, navy cover, orange button, round plain letters, soft corners, no question", sure("larkfield") && got.larkfield.name === "Larkfield Energy" && near(got.larkfield.main, "#0f2438") && near(got.larkfield.second, "#f2a52e") && dressed("larkfield").theme.cover === "#0f2438" && near(dressed("larkfield").theme.acc, "#f2a52e") && got.larkfield.look.head === "jakarta" && got.larkfield.look.corners === "soft" && !!got.larkfield.logo && !got.larkfield.logo.mark);
  ok("larkfield", "  the navy logo is lost on the navy cover, so it stands on a white strip", dressed("larkfield").strip);
  const theirs = ["#d81e5b", "#7a1fa2", "#b3261e"];
  ok("larkfield", "  its customers' logos, which link home too, are never used or offered", ![got.larkfield.logo, ...got.larkfield.logos].some((l) => l?.colors?.some(([c]) => theirs.some((x) => near(c, x, 10)))) && !got.larkfield.colors.some((c) => theirs.some((x) => near(c.hex, x, 10))));
  ok("norwood", "Norwood Dental: a logo drawn in the page with the page's own classes; letters with feet; round corners", sure("norwood") && near(got.norwood.main, "#0d7a72") && got.norwood.look.head === "fraunces" && got.norwood.look.letters === "classic" && got.norwood.look.corners === "round" && got.norwood.logo!.src.startsWith("data:image/svg+xml;base64,"));
  ok("birchwell", "Birchwell: neon yellow stays neon, on a dark ground; narrow letters; square corners", sure("birchwell") && near(dressed("birchwell").theme.acc, "#e8ff2a") && lum(dressed("birchwell").theme.cover) < 0.05 && got.birchwell.look.letters === "bold" && dressed("birchwell").theme.r === "2px");
  ok("coppervale", "Coppervale: plum, though its words are plum too, because the logo has it", sure("coppervale") && near(got.coppervale.main, "#4a1d3f") && got.coppervale.look.corners === "round");
  ok("dunmere", "Dunmere: brown, not the orange line under its mark", sure("dunmere") && near(got.dunmere.main, "#6b3f1d"));
  ok("harborline", "Harborline: the white logo is theirs; which blue is asked, with both to tap", got.harborline.sure.logo && !got.harborline.sure.color && say(got.harborline).join() === "Which color belongs to Harborline Data? [Dark blue, Blue]" && !dressed("harborline").strip);
  ok("juniper", "Juniper Field: no picture, so its name in letters is the logo; the color is asked", got.juniper.sure.logo && !got.juniper.logo && !got.juniper.sure.color && got.juniper.ask!.length === 1 && got.juniper.ask![0].choices[0].hex === "#2f6f3e" && got.juniper.look.head === "fraunces");
  ok("kestrel", "Kestrel Bio: four colors in the logo, none on its buttons, so the color is asked", got.kestrel.sure.logo && !got.kestrel.sure.color && say(got.kestrel).join() === "Which color belongs to Kestrel Bio? [Red, Green, Blue, Yellow]");
  ok("millbrook", "Millbrook: all black with a white logo: a black page they can confirm", got.millbrook.sure.logo && dressed("millbrook").strip === false && got.millbrook.ask?.[0].what === "color");
  ok("white", "all white, no logo, no color: the clean look, both questions, and why", got.white.source === "plain" && got.white.ask?.map((q) => q.what).join() === "logo,color" && got.white.why === "pinecrest.example shows too little of the brand to be sure.");
  ok("photo", "a photo and nothing else: never used as the logo", got.photo.source === "plain" && !got.photo.logo && !got.photo.logos.length && got.photo.ask?.[0].say === "Do you have a logo for Alderbrook Labs?");
  ok("cookies", "a cookie notice: the clean look, the question, and why", !got.cookies.sure.logo && !got.cookies.sure.color && got.cookies.why === "cookies.example does not let Merlin read it.");
  ok("parked", "a parked address: the seller's logo is not used; Merlin asks for the website", got.parked.source === "plain" && !got.parked.logos.length && !got.parked.colors.length && got.parked.ask?.[0].what === "company" && got.parked.why === "parked.example is a parked address, not a company's website.");
  ok("moved", "an address that opens another company: neither its brand nor its name is used; Merlin asks", got.moved.source === "plain" && !got.moved.logo && !got.moved.name && !/birchwell/i.test(pageBrand(got.moved, {}).name) && got.moved.ask?.[0].say === "Is birchwell.example the company's website now?" && got.moved.ask[0].choices[0].pick.site === "birchwell.example" && got.moved.why === "harborline-old.example opens birchwell.example.");
  ok("gone", "a page that is not there: the clean look and the website question", got.gone.source === "plain" && got.gone.ask?.[0].what === "company" && got.gone.why === "gone.example does not open.");
  ok("guarded", "a guard at the door: the clean look, a way to upload a logo and pick a color, and why", got.guarded.source === "plain" && got.guarded.ask?.map((q) => q.what).join() === "logo,color" && got.guarded.why === "guarded.example does not let Merlin read it.");
  ok("icons", "a house that links home and a menu button called a logo are not a logo: Merlin asks", !got.icons.sure.logo && !got.icons.logo && got.icons.ask?.[0].what === "logo");
  const all = (Object.keys(MADE) as Made[]).map((k) => dressed(k));
  check("every one of these pages reads, whatever was found", all.every((p) => reads(p.theme)) && all.every((p) => !!p.name));
  check("a question always leaves a safe look: neutral colors until it is answered", (Object.keys(MADE) as Made[]).filter((k) => !got[k].sure.color).every((k) => got[k].look.deep === PLAIN_LOOK.deep && got[k].look.accent === PLAIN_LOOK.accent));
  check("a question has at most 4 choices, and each says what it is", (Object.keys(MADE) as Made[]).every((k) => (got[k].ask ?? []).every((q) => q.choices.length <= 4 && new Set(q.choices.map((c) => c.label)).size === q.choices.length)));
}

/* ===================================================================================== */
part("5. Traps real sites set");
{
  const NAVY = "#12305c";
  const RED = "#c22b2b";
  const own = (more: Partial<Parameters<typeof page>[0]> = {}) => page({ title: "Alderbrook Labs", logo: home('<img src="/logo.svg" alt="Alderbrook Labs">'), ...more });
  const mine = { "/logo.svg": svg(logo(MARKS.waves(RED), "alderbrook", NAVY)), "/site.css": css(sheet({ btn: RED })) };
  const make = (files: Record<string, import("./brand-sites.mts").File>) => site("trap.example", "Alderbrook Labs", files);
  const at = (h: string, more: Record<string, import("./brand-sites.mts").File> = {}) => reading({ ...make({ "/": html(h), ...mine, ...more }), domain: "alderbrook.example" });
  const line = (r: BrandRead) => ({ sure: r.sure, trust: r.trust, main: r.main, logo: r.logo && { w: r.logo.w, h: r.logo.h, mark: r.logo.mark, colors: r.logo.colors }, more: r.logos.length, ask: say(r), why: r.why, name: r.name });
  const t = async (what: string, r: BrandRead | Promise<BrandRead>, ok: (r: BrandRead) => boolean) => {
    const x = await r;
    check(what, ok(x), line(x));
  };
  const theirs = (r: BrandRead) => near(r.logo?.colors?.[0]?.[0], NAVY, 6) || near(r.logo?.colors?.[1]?.[0], NAVY, 6);
  await t("the page these traps are set on reads right without them", at(own()), (r) => theirs(r) && r.sure.color && near(r.main, RED));
  await t("a guard's script on an ordinary page is no wall", at(own({ more: '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script><p><a href="/a">Plans</a> <a href="/b">Prices</a> <a href="/c">People</a></p>' })), (r) => theirs(r) && r.sure.color && !r.why);
  await t("nor on one that is mostly indentation, the script inside a video's own page", at(own({ more: '<div class="video"><html><head><script src="https://player.example/cdn-cgi/challenge-platform/scripts/precursor/main.js"></script></head><body><button>Play</button></body></html></div><p><a href="/a">Plans</a> <a href="/b">Prices</a> <a href="/c">People</a></p>' }).replace('<header class="site-header">', (m) => `${"\n".padEnd(3500)}${m}`)), (r) => theirs(r) && r.sure.color && !r.why);
  await t('a "sticky-" bar is not a cookie bar ("cky-")', at(own().replace('class="site-header"', 'class="site-header sticky-top sticky-nav"')), (r) => theirs(r) && r.sure.color);
  await t("a kit's blue button and a black logo: the blue is nobody's choice, so Merlin asks", at(own(), { "/site.css": css(`${sheet({ btn: "#0d6efd" })}:root{--bs-primary:#0d6efd;--wp--preset--color--vivid-red:#cf2e2e}`), "/logo.svg": svg(logo(MARKS.ring("#111111"), "alderbrook", "#111111")) }), (r) => r.sure.logo && !r.sure.color && r.ask?.[0].what === "color");
  await t("a kit's blue beside the logo's own blue: the logo's is the one used", at(own(), { "/site.css": css(sheet({ btn: "#2563eb" })), "/logo.svg": svg(logo(MARKS.waves("#2a5bd7"), "alderbrook", "#111111")) }), (r) => r.main === "#2a5bd7");
  await t("a button's hover shade, used once, is not the main color", at(own({ more: `<section><a class="btn" href="/x">Get started</a> <a class="btn" href="/y">Book a call</a> <a class="btn-dark" href="/z">Learn more</a></section>` }), { "/site.css": css(`${sheet({ btn: "#d23a3a" })}.btn:hover{background:#7d1010}.btn-dark{display:inline-block;background:#a81f1f;color:#fff}`), "/logo.svg": svg(logo(MARKS.waves("#111111"), "alderbrook", "#111111")), "/favicon.ico": svg(symbol('<rect width="40" height="40" fill="#d23a3a"/>')) }), (r) => r.main === "#d23a3a");
  await t("a customer's logo that links home, on a page with no picture of its own: not used, not offered", at(page({ title: "Alderbrook Labs", logo: home("Alderbrook Labs"), more: `<section class="trusted-by"><h2>Trusted by</h2><div><div><a href="/"><img src="/one.svg" alt="Harborline"></a></div><div><a href="/"><img src="/two.svg" alt="Millbrook"></a></div></div></section>` }), { "/one.svg": svg(logo(MARKS.ring("#0a8a4a"), "harborline", "#0a8a4a")), "/two.svg": svg(logo(MARKS.ring("#8a0a4a"), "millbrook", "#8a0a4a")) }), (r) => !r.logo && !r.logos.length && r.sure.logo);
  await t("  the same row with nothing that says whose it is: three that link home are nobody's", at(page({ title: "Alderbrook Labs", logo: home("Alderbrook Labs"), more: `<section><div>${["one", "two", "six"].map((n) => `<a href="/"><img class="logo" src="/${n}.svg" alt=""></a>`).join("")}</div></section>` }), Object.fromEntries(["one", "two", "six"].map((n, i) => [`/${n}.svg`, svg(logo(MARKS.ring(["#0a8a4a", "#8a0a4a", "#4a0a8a"][i]), "harborline", "#111111"))]))), (r) => !r.logo && !r.logos.length);
  await t("a partner's badge in the link home of the page's foot is not the logo", at(page({ title: "Alderbrook Labs", logo: home("Alderbrook Labs"), more: '<div class="badges"><a href="/"><img src="/partner-badge.svg" alt="Certified partner"></a></div>' }), { "/partner-badge.svg": svg(logo(MARKS.ring("#0a8a4a"), "partner", "#0a8a4a")) }), (r) => !r.logo && !r.logos.length);
  await t("a logo whose file will not open: what did open is second best, so Merlin asks", at(own({ more: '<section><img src="/alderbrook-van.svg" alt="Alderbrook Labs van"></section>' }).replace("/logo.svg", "/missing.svg"), { "/alderbrook-van.svg": svg(logo(MARKS.smile("#e0a100", "#111111"), "van", "#111111")) }), (r) => !r.sure.logo && r.ask?.[0].what === "logo");
  await t("a menu button in the header with no way home is not a logo", at(page({ title: "Alderbrook Labs", logo: `<a href="#menu" class="brand-toggle">${symbol('<path d="M4 10H36M4 20H36M4 30H36" stroke="#cc2222" stroke-width="4"/>')}</a>` })), (r) => !r.sure.logo && !r.logo);
  await t("its logo in the menu and again in the header is offered once", at(own({ more: '<section class="mobile-menu"><a href="/"><img src="/logo.svg" alt="Alderbrook Labs"></a><a href="/"><img src="/logo-copy.svg" alt="Alderbrook Labs"></a></section>' }), { "/logo-copy.svg": mine["/logo.svg"] }), (r) => theirs(r) && r.logos.length === 0);
  await t("a tagline written as text in the drawing is lost when it is drawn, so Merlin asks", at(own({ logo: home(logo(MARKS.waves(RED), "alderbrook", NAVY, 'aria-label="Alderbrook Labs"').replace("</svg>", '<text x="0" y="60" font-size="12">Labs that listen</text></svg>')) })), (r) => !r.sure.logo && r.logos.length === 1 && r.ask?.[0].what === "logo");
  await t("the logo a site names for search engines is found, broken data beside it and all", at(page({ title: "Alderbrook Labs", head: '<script type="application/ld+json">{"@type":"Organization","name":"Alderbrook Labs","logo":{"@type":"ImageObject","url":"/told.svg"}}</script><script type="application/ld+json">{"@type":"Organ</script>', logo: '<a href="/services">Menu</a>' }), { "/told.svg": mine["/logo.svg"] }), (r) => theirs(r) && r.sure.logo);
  await t("a picture service that keeps readers out: the file behind it is used", at(own({ logo: home('<img src="/_next/image?url=%2Flogo.svg&amp;w=384&amp;q=75" alt="Alderbrook Labs">') })), (r) => theirs(r) && r.sure.logo && r.sure.color);
  await t("a logo painted as a background is found", at(page({ title: "Alderbrook Labs", logo: '<a href="/" class="site-logo">Alderbrook Labs</a>' }), { "/site.css": css(`${sheet({ btn: RED })}.site-logo{background-image:url(/logo.svg);width:200px;height:40px;text-indent:-999px}`) }), (r) => theirs(r) && r.sure.logo);
  const painted = { "/assets/css/brand.css": css('.site-logo{display:block;width:200px;height:40px}.site-logo:after{content:"";display:block;height:100%;background-image:url(../img/logo.svg);background-size:contain}'), "/assets/img/logo.svg": mine["/logo.svg"] };
  await t("nor is one lost that is painted after the link's words, by a sheet in another folder", at(page({ title: "Alderbrook Labs", head: '<link rel="stylesheet" href="/assets/css/brand.css">', logo: '<a href="/" class="site-logo" aria-label="Alderbrook Labs"></a>' }), { "/logo.svg": { body: "", type: "text/plain" }, ...painted }), (r) => theirs(r) && r.sure.logo);
  await t("nor one painted on an empty part inside the link", at(page({ title: "Alderbrook Labs", logo: '<a href="/" aria-label="Alderbrook Labs"><span class="art"></span></a>' }), { "/site.css": css(`${sheet({ btn: RED })}.art{display:block;background:url("logo.svg") no-repeat;width:200px;height:40px}`) }), (r) => theirs(r) && r.sure.logo);
  await t("a sheet that starts by naming another is read with it, its own words the last ones", at(own(), { "/site.css": css(`@charset "utf-8";/* a kit */@import url("kit/base.css") screen;@import "paper.css" print;.btn{background:${RED}}`), "/kit/base.css": css(sheet({ btn: "#1f7a3f", radius: "24px", head: '"Playfair Display", serif' })), "/paper.css": css(".btn{border-radius:0}") }), (r) => near(r.main, RED) && r.look.corners === "round" && r.look.letters === "classic");
  await t("a block that is called a button and holds a paragraph is a part of the page, not a button", at(own({ more: `<section><div class="cta-card"><p>${"Tell us what you need and we will call you back the same day. ".repeat(3)}</p></div></section>` }), { "/site.css": css(`${sheet({ btn: RED, radius: "8px" })}.cta-card{background:#ffdc99;border-radius:0}`) }), (r) => near(r.main, RED) && r.look.corners === "soft" && r.colors.some((c) => near(c.hex, "#ffdc99")));
  await t("a picture loaded late shows its real address, not the blank one in its place", at(own({ logo: home('<img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=" data-src="/logo.svg" alt="Alderbrook Labs">') })), (r) => theirs(r));
  await t('a one-page site\'s logo linked to "#" is still its logo', at(own({ logo: '<a href="#" class="logo"><img src="/logo.svg" alt="Alderbrook Labs"></a>' })), (r) => theirs(r) && r.sure.logo);
  await t("a white logo in the header with a colored copy lower down: the colored one tells the color", at(own({ logo: home('<img src="/logo-white.svg" alt="Alderbrook Labs">'), more: '<section><img src="/logo.svg" alt="Alderbrook Labs"></section>' }), { "/logo-white.svg": svg(logo(MARKS.waves("#ffffff"), "alderbrook", "#ffffff")) }), (r) => r.sure.logo && near(r.main, RED));
  await t("a heading as small as a label says little of the letters", at(own(), { "/site.css": css(sheet({ btn: RED, head: '"Playfair Display", serif', size: "16px" }).replace("h2{font-size:32px}", 'h2{font-size:40px;font-family:"Oswald"}')) }), (r) => r.look.letters === "bold");
  await t("a page that is one word is not read as a brand", at("<!doctype html><title>Alderbrook Labs</title><body>Soon</body>"), (r) => r.source === "plain" && r.ask!.length === 2);
  await t("a broken page is read as far as it goes", at(own().replace("</header>", "<div<<a href='").slice(0, 900)), (r) => reads(pageBrand(r).theme));
  await t("the style sheet's names for a color count when it is used", at(own(), { "/site.css": css(`:root{--color-primary: 194 43 43; --unused-brand: #00ff00}${sheet({ btn: "rgb(var(--color-primary))" })}`), "/logo.svg": svg(logo(MARKS.waves("#111111"), "alderbrook", "#111111")), "/favicon.ico": svg(symbol(`<rect width="40" height="40" fill="${RED}"/>`)) }), (r) => near(r.main, RED));
  const carrier = (file: string, alt = "Dunmere Carriers") => reading(site("dunmerecarriers.example", "Dunmere Carriers", { "/": html(page({ title: "Dunmere Carriers | Freight", logo: `<div class="top"><img src="/images/${file}" alt="${alt}"></div>` })), [`/images/${file}`]: svg(logo(MARKS.bars("#0a6b45", "#0a6b45"), "dunmere", "#0a6b45")), "/site.css": css(sheet({ btn: "#0a6b45" })) }));
  await t("a word in the company's own name never counts against its logo (a carrier's is not \"a carrier we work with\")", carrier("dunmere-carriers-logo-user-bar.svg"), (r) => !!r.logo && near(r.main, "#0a6b45"));
  await t("  and still counts against somebody else's", carrier("insurance-carrier-logo.svg", "A carrier we work with"), (r) => !r.logo && !r.logos.length);
  const p = (name: string | null) => ({ name }) as Parameters<typeof sameCompany>[2];
  const own1: [string, string, string | null][] = [["Larkfield Energy", "larkfield.example", null], ["Larkfield Energy", "getlarkfield.example", null], ["Larkfield Energy", "le.example", null], ["Larkfield Energy, Inc.", "larkfieldenergy.co.uk", null], ["Coppervale Health", "cv-group.example", "Coppervale"], ["CVH", "cv-group.example", "Coppervale Valley Health"], ["Dunmere & Sons Freight", "dunmereandsons.example", null], ["The Juniper Field School", "juniperfield.example", null], ["Kestrel Bio", "kestrel-bio.example", null], ["Millbrook AI", "millbrook.squarespace.com", null]];
  const not1: [string, string, string | null][] = [["Larkfield Energy", "birchwell.example", "Birchwell Software"], ["Larkfield Energy", "energydata.example", "Energy Data"], ["Norwood Dental", "pinecrest.example", "Pinecrest Dental Group"], ["Harborline Data", "calendly.com", "Calendly"], ["Coppervale Health", "zoom.us", "Zoom"], ["Pinecrest Schools", "norwoodschools.example", "Norwood Schools"], ["Dunmere Air Conditioning", "birchwell.example", "Birchwell Air Conditioning and Plumbing"], ["Larkfield Energy", "linkedin.com", null]];
  const mixed = [...own1.filter((x) => !itsSite(...x)), ...not1.filter((x) => itsSite(...x))];
  check("a website is a company's when its address or the name on it agrees, whatever trade they share", !mixed.length, mixed);
  const coded = await reading(site("fairviewsmiles.example", "Norwood Dental", { "/": html(page({ title: "Norwood Dental | Dentist in Fairview", head: '<meta name="application-name" content="xqzt"><meta name="apple-mobile-web-app-title" content="Site Builder Pro">', logo: home("Norwood Dental") })) }));
  check("a site maker's own code is not the company's name", coded.name === "Norwood Dental", coded.name);
  check("another address of the same company is the same company, and one that ended is not", sameCompany("getlarkfield.example", "larkfield.example", null) && sameCompany("larkfield-energy.example", "larkfield.example", null) && !sameCompany("harborline.example", "birchwell.example", p("Birchwell Software")) && !sameCompany("harborline.example", "birchwell.example", p("Harborline is now Birchwell")) && sameCompany("harborline.example", "hbl.example", p("Harborline Data")));
  // Golden digits with a white line round them, for a picture behind: on white the line is not missed. White letters are.
  const PETROL = "#125e66";
  const medal = '<circle cx="20" cy="20" r="19" fill="#ffffff"/><circle cx="20" cy="20" r="15" fill="#d5b341"/><circle cx="20" cy="20" r="7" fill="#ffffff"/>';
  const jubilee = site("coppervale.example", "Coppervale Health", { "/": html(page({ title: "Coppervale Health", logo: home('<img src="/logo.svg" alt="Coppervale Health">') })), "/site.css": css(sheet({ btn: PETROL })), "/logo.svg": svg(logo(medal, "coppervale", PETROL)) });
  const years = await reading(jubilee);
  const on = pageBrand(years);
  const red = await drawAny(Buffer.from(logo(MARKS.leaf("#bb0026", "#ffffff"), "pinecrest", "#ffffff")), "image/svg+xml");
  check("a white line round golden digits only goes with them: the cover keeps the company's color and the logo stands on white; white letters still count", !!years.logo?.inner?.includes(WHITE) && near(on.theme.cover, PETROL) && on.strip && !!red && !red.inner?.includes(WHITE), { inner: years.logo?.inner, colors: years.logo?.colors, cover: on.theme.cover, strip: on.strip, red: red?.inner });
}

/* ===================================================================================== */
part("5b. The largest pages");
{
  const top = '<!doctype html><html><head><title>Larkfield Energy</title><link rel="stylesheet" href="/site.css"></head><body>';
  const text = "<p>We work with people who want the job done once and done well. Tell us what you need.</p>";
  const most = (one: string, n: number) => one.repeat(Math.floor(n / one.length));
  const large: Record<string, [string, string?]> = {
    "a sheet whose colors are named after each other": [`${top}${text}</body>`, `:root{--primary:var(--a,1);--a:${"var(--a,1)".repeat(38)}var(--z)}`],
    "one with 20,000 of them": [`${top}${text}</body>`, `:root{--primary:var(--a0);${Array.from({ length: 20_000 }, (_, i) => `--a${i}:var(--a${i + 1}) var(--a${i + 1})`).join(";")}}`],
    "many links under many rules": [`${top}${text}${most("<a href=/>x</a>", 1_000_000)}</body>`, most("*{color:red}", 1_000_000)],
    "a block with a long class list and many pictures": [`${top}<div class="${most("abcdefg ", 700_000)}">${most("<img src=a.png>", 700_000)}</div></body>`],
    "links deep inside blocks": [`${top}${"<div class=x>".repeat(239)}${most("<a href=/ class=y>x</a>", 1_400_000)}</body>`],
    "one drawing used ten thousand times": [`${top}<svg style="display:none"><symbol id="big" viewBox="0 0 9 9">${'<path d="M0 0h1"/>'.repeat(5800)}</symbol></svg>${'<a href="/"><svg viewBox="0 0 9 9"><use href="#big"/></svg></a>'.repeat(10_000)}</body>`],
    "a name a million letters long": [`${top}<script type="application/ld+json">${JSON.stringify({ "@type": "Organization", name: `Larkfield${most(", ", 1_300_000)}x` })}</script></body>`],
  };
  const slow: string[] = [];
  for (const [what, [body, style]] of Object.entries(large)) {
    const c0 = process.cpuUsage();
    let last = performance.now();
    let stop = 0;
    const beat = setInterval(() => ((stop = Math.max(stop, performance.now() - last)), (last = performance.now())), 5);
    await readSite("larkfield.example", { home: async () => ({ url: "https://larkfield.example/", html: body }), css: async () => style ?? "", image: async () => null } as Parameters<typeof readSite>[1], iso(0));
    clearInterval(beat);
    const c = process.cpuUsage(c0);
    const ms = (c.user + c.system) / 1000;
    if (ms > 3_000 || stop > 3_500) slow.push(`${what}: ${Math.round(ms)} ms of work, longest stop ${Math.round(stop)} ms`);
  }
  check(`${Object.keys(large).length} pages as large as a page may be: each answered within 3 seconds of work`, !slow.length, slow);
  const c1 = process.cpuUsage();
  await uploadedLogo(new Uint8Array(Buffer.from(`<svg viewBox="0 0 9 9" fill="var(--p)"><style>svg{--p:var(--a,1);--a:${"var(--a,1)".repeat(38)}var(--z)}</style><path d="M0 0h9v9z" fill="var(--p)"/></svg>`)));
  const c2 = process.cpuUsage(c1);
  check("  and an uploaded drawing whose colors are named after each other", (c2.user + c2.system) / 1000 < 3_000, c2);
}

/* ===================================================================================== */
part("6. The second look");
{
  const screen = async (ground: string, button: string, share: number) => {
    const w = Math.round(1280 * Math.sqrt(share * 2));
    const h = Math.round((800 * Math.sqrt(share * 2)) / 2);
    return new Uint8Array(await sharp({ create: { width: 1280, height: 800, channels: 3, background: ground } }).composite([{ input: { create: { width: Math.max(1, w), height: Math.max(1, h), channels: 3, background: button } }, left: 40, top: 300 }]).png().toBuffer());
  };
  const calls = { n: 0 };
  const second = (branding: unknown, url: string, more: { html?: string; shot?: Uint8Array } = {}) => async () => (calls.n++, { branding, url, html: more.html ?? null, shot: more.shot ?? null });
  const run = async (s: Site, sec: ReturnType<typeof second>, always = false) => readSite(s.domain, ioOf(s, { second: sec }), iso(0), { always });
  calls.n = 0;
  await run(MADE.larkfield, second({}, "http://larkfield.example/"));
  check("not asked for when our own read is sure", calls.n === 0);
  for (const k of ["parked", "gone", "moved"] as const) await run(MADE[k], second({}, `http://${MADE[k].domain}/`));
  check("nor for a site that is parked, gone, or somebody else's now", calls.n === 0);
  const blue = await run(MADE.harborline, second({ brandName: "Harborline", colors: { primary: "#1767d2" }, components: { buttonPrimary: { background: "#1767d2", borderRadius: "6px" } } }, "http://harborline.example/", { shot: await screen("#0a1a33", "#1767d2", 0.02) }));
  check("Harborline's blue is seen painted on the first screen: sure of it now, with no question", calls.n === 1 && blue.paid && blue.read.sure.color && blue.read.main === "#1767d2" && !blue.read.ask, { main: blue.read.main, sure: blue.read.sure, ask: say(blue.read), colors: blue.read.colors });
  const TEAL = "#005670";
  const slate = site("alderbrook.example", "Alderbrook Labs", { "/": html(page({ title: "Alderbrook Labs", logo: home('<img src="/logo.svg" alt="Alderbrook Labs">') })), "/site.css": css(sheet({ text: "#333f48", btn: TEAL })), "/logo.svg": svg(logo(MARKS.waves("#333f48"), "alderbrook", "#333f48")) });
  const alone = await reading(slate);
  const both = await run(slate, second({ brandName: "Alderbrook Labs" }, "http://alderbrook.example/", { shot: await screen("#ffffff", TEAL, 0.01) }));
  check("a slate gray logo says no color: alone Merlin asks and offers the button's teal, and the first screen settles it", alone.sure.logo && !alone.sure.color && !!alone.ask?.[0].choices.some((c) => near(c.hex, TEAL)) && both.read.sure.color && near(both.read.main, TEAL), { alone: say(alone), main: both.read.main, sure: both.read.sure });
  const names = { brandName: "Kestrel Bio", images: { logo: "http://kestrelbio.example/customers/dunmere.svg", logoAlt: "Dunmere Freight", logoHref: "/customers" }, colors: { primary: "#b3261e" } };
  const wrong = await run({ ...MADE.white, files: { ...MADE.white.files, "/customers/dunmere.svg": MADE.larkfield.files["/customers/dunmere.svg"] } }, second({ ...names, brandName: "Pinecrest Labs", images: { ...names.images, logo: "http://pinecrest.example/customers/dunmere.svg" } }, "http://pinecrest.example/"));
  check("what it calls the logo is only a lead: a customer's is not taken, and Merlin still asks", !wrong.read.logo && !wrong.read.sure.logo && !wrong.read.sure.color, { logo: !!wrong.read.logo, sure: wrong.read.sure, ask: say(wrong.read) });
  const wall = await run(MADE.guarded, second({ brandName: "Just a moment" }, "http://guarded.example/", { html: String(MADE.guarded.files["/"].body) }));
  check("a guard that stops it too: the clean look and the question, never the guard's own look", wall.read.source === "plain" && wall.read.ask?.length === 2 && wall.read.why === "guarded.example does not let Merlin read it.", { ask: say(wall.read), why: wall.read.why });
  const through = await run({ ...MADE.guarded, files: { ...MADE.guarded.files, ...Object.fromEntries(Object.entries(MADE.birchwell.files).filter(([k]) => k !== "/")) } }, second({ brandName: "Birchwell Software" }, "http://guarded.example/", { html: String(MADE.birchwell.files["/"].body), shot: await screen("#ffffff", "#e8ff2a", 0.03) }));
  check("the page behind the guard gives the whole brand", through.read.sure.color && !!through.read.logo && near(through.read.main, "#e8ff2a"), { sure: through.read.sure, main: through.read.main, ask: say(through.read) });
  const off = await run(MADE.harborline, second({}, "http://birchwell.example/", { html: String(MADE.birchwell.files["/"].body) }));
  check("when it lands on another company, that brand is not used", off.read.source === "plain" && !off.read.logo && off.read.ask?.[0].what === "company", { ask: say(off.read), why: off.read.why });
  let [stop, last] = [0, performance.now()];
  const beat = setInterval(() => ((stop = Math.max(stop, performance.now() - last)), (last = performance.now())), 5);
  const heavy = await run(MADE.harborline, second({ brandName: "Harborline", colors: { primary: "#1767d2" } }, "http://harborline.example/", { html: "<!--".repeat(225_000), shot: await screen("#0a1a33", "#1767d2", 0.02) }));
  clearInterval(beat);
  check("a page of its that is too much to read is left out, and the rest of its answer is used", heavy.read.sure.color && heavy.read.main === "#1767d2" && stop < 1_000, { main: heavy.read.main, stop: Math.round(stop) });
  const none = await readSite("harborline.example", ioOf(MADE.harborline, { second: async () => null }), iso(0));
  const threw = await readSite("harborline.example", ioOf(MADE.harborline, { second: async () => { throw new Error("no"); } }), iso(0));
  check("refused or broken, our own read stands", !none.paid && !threw.paid && none.read.ask?.[0].what === "color" && threw.read.ask?.[0].what === "color");
  let early: BrandRead | null = null;
  await readSite("harborline.example", ioOf(MADE.harborline, { second: second({}, "http://harborline.example/") }), iso(0), { first: (r) => void (early = r) });
  check("our own verdict is told before the second look goes on", early !== null && (early as BrandRead).sure.logo);
  const junk = [null, 7, "x", [], { logos: "no", colors: 4, images: { logo: 3 }, typography: { fontStacks: { heading: [1, 2] } } }, { logos: [{ url: "javascript:alert(1)" }, { url: "::::" }] }];
  check("an answer of any shape is read without a fall", (await Promise.all(junk.map((b) => run(MADE.harborline, second(b, "http://harborline.example/"))))).every((r) => reads(pageBrand(r.read).theme)));
}

/* ===================================================================================== */
part("7. A logo file is data");
{
  const EVIL = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 40" onload="alert(1)">
<script>fetch("https://tracker.example/x")</script><style>@import url(https://tracker.example/x.css);.a{fill:#123456;background:url(https://tracker.example/y)}</style>
<a xlink:href="javascript:alert(2)"><rect class="a" width="40" height="40" onclick="alert(3)"/></a>
<image href="https://tracker.example/pixel.png" width="10" height="10"/><use href="https://tracker.example/s.svg#x"/>
<foreignObject width="100" height="40"><body xmlns="http://www.w3.org/1999/xhtml"><iframe src="https://tracker.example"></iframe></body></foreignObject>
<animate attributeName="href" to="javascript:alert(4)"/><set attributeName="onload" to="alert(5)"/>
<circle cx="80" cy="20" r="15" style="fill:url(https://tracker.example/z#g);stroke:#abcdef;stroke-width:3"/><path d="M100 0H140V40H100Z" fill="&#x23;ff8800" filter="url(#f)"/>
<text x="0" y="10">&b;</text></svg>`;
  const clean = cleanSvg(EVIL)!;
  const body = clean.svg.replace(/xmlns(:xlink)?="http:\/\/www\.w3\.org\/[^"]+"/g, "");
  check("scripts, events, links, styles, frames, text, animation and every address outside the file are gone", !/script|onload|onclick|javascript|https?:|tracker|@import|<style|foreignObject|iframe|<text|<animate|<set|<image|<use|ENTITY|filter/i.test(body), body);
  check("  the shapes and what its style says of them stay", /fill="#123456"/.test(body) && /stroke="#abcdef"/.test(body) && /<path/.test(body) && clean.text === true, body);
  const deep = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${"<g>".repeat(5000)}<rect width="10" height="10"/>${"</g>".repeat(5000)}</svg>`;
  const many = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${'<rect width="1" height="1"/>'.repeat(9000)}</svg>`;
  const loop = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><defs><g id="a"><use xlink:href="#b"/><use xlink:href="#b"/></g><g id="b"><use xlink:href="#a"/><use xlink:href="#a"/></g></defs><use xlink:href="#a"/></svg>';
  const t0 = performance.now();
  const bombs = await Promise.all([deep, many, loop, "<svg>".repeat(200_000), `<svg viewBox="0 0 1 1"><path d="${"M0 0h1".repeat(400_000)}"/></svg>`].map((x) => drawAny(Buffer.from(x), "image/svg+xml")));
  const ms = performance.now() - t0;
  check("a drawing nested, repeated, looped or swollen on purpose is refused or drawn, in under 8 seconds together", ms < 8_000, { ms: Math.round(ms), drawn: bombs.map((b) => !!b) });

  const art = logo(MARKS.waves("#c22b2b"), "alderbrook", "#12305c");
  const png = new Uint8Array(await sharp(Buffer.from(art), { density: 300 }).png().toBuffer());
  const jpg = new Uint8Array(await sharp(Buffer.from(art), { density: 300 }).flatten({ background: "#ffffff" }).jpeg().toBuffer());
  const webp = new Uint8Array(await sharp(Buffer.from(art), { density: 300 }).webp({ lossless: true }).toBuffer());
  for (const [name, bytes, onLight, onDark] of [["a PNG", png, true, false], ["a JPG on white", jpg, true, false], ["a WebP", webp, true, false], ["an SVG", new Uint8Array(Buffer.from(art)), true, false]] as const) {
    const l = await uploadedLogo(bytes);
    check(`${name} is taken as the logo: its colors, its edges, where it can be read`, !("problem" in l) && l.id === "up" && l.from === "upload" && /^data:image\/(png|svg\+xml);base64,/.test(l.src) && l.onLight === onLight && l.onDark === onDark && !l.mark && Math.abs(l.w / l.h - 7.5) < 0.4 && l.colors!.some(([c]) => near(c, "#12305c", 12)) && l.colors!.some(([c]) => near(c, "#c22b2b", 12)), "problem" in l ? l : { ...l, src: l.src.slice(0, 40) });
  }
  // What one upload may leave behind, whatever it is made of.
  const noise = Buffer.alloc(1600 * 500 * 4);
  const grain = dice(7);
  for (let i = 0; i < noise.length; i++) noise[i] = i % 4 === 3 ? 255 : Math.floor(grain() * 256);
  const loud = await sharp(noise, { raw: { width: 1600, height: 500, channels: 4 } }).png().toBuffer();
  const dots = Array.from({ length: 6000 }, (_, i) => `<circle cx="${(i * 37) % 800}.${i % 97}" cy="${(i * 53) % 240}" r="${1 + (i % 9)}" fill="#${((i * 2654435) & 0xffffff).toString(16).padStart(6, "0")}"/>`).join("");
  const kept = await Promise.all([loud, await sharp(loud).flatten().jpeg({ quality: 90 }).toBuffer(), Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 240">${dots}</svg>`), Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 500"><rect width="300" height="500" fill="#224488"/><image width="1600" height="500" href="data:image/png;base64,${loud.toString("base64").slice(0, 1_500_000)}"/></svg>`)].filter((b) => b.length <= LOGO_FILE_MAX).map((b) => uploadedLogo(new Uint8Array(b))));
  const sizes = kept.map((l) => ("problem" in l ? 0 : l.src.length));
  check(`  ${sizes.length} of the heaviest kept in at most 125 KB each`, sizes.length >= 3 && sizes.some((n) => n > 0) && sizes.every((n) => n < 125_000), sizes);
  const evil = await uploadedLogo(new Uint8Array(Buffer.from(EVIL)));
  check("an uploaded SVG is cleaned like any other", !("problem" in evil) && !/script|https:|onload/i.test(Buffer.from(evil.src.split(",")[1], "base64").toString()), "problem" in evil ? evil : "");
  const meta = new Uint8Array(await sharp(Buffer.from(art)).png().withExif({ IFD0: { Artist: "Dana Whitfield", Copyright: "private note" } }).toBuffer());
  const stripped = await uploadedLogo(meta);
  check("what a picture carries besides its pixels (who made it, where) is gone", !("problem" in stripped) && Buffer.from(meta).includes("Dana Whitfield") && !Buffer.from(stripped.src.split(",")[1], "base64").includes("Dana"));
  const big = new Uint8Array(LOGO_FILE_MAX + 1);
  big.set(png);
  const said = async (b: Uint8Array) => {
    const l = await uploadedLogo(b);
    return "problem" in l ? l.problem : null;
  };
  check("one byte over 2 MB is refused in words, and 2 MB is read", (await said(big)) === LOGO_TOO_BIG && (await said(big.subarray(0, LOGO_FILE_MAX))) !== LOGO_TOO_BIG && LOGO_FILE_MAX === 2 * 1024 * 1024);
  const bomb = new Uint8Array(await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#ffffff" } }).png({ compressionLevel: 9 }).toBuffer());
  const no = [Buffer.from("hello"), Buffer.from("<html><script>1</script></html>"), Buffer.alloc(0), png.subarray(0, 60), bomb, Buffer.from("%PDF-1.4\n%")].map((b) => new Uint8Array(b));
  check(`a text, a web page, nothing, half a picture, a picture of 81 million pixels (${Math.round(bomb.length / 1024)} KB) and a PDF: refused, with what to do`, (await Promise.all(no.map(said))).every((x) => x === LOGO_UNREAD), await Promise.all(no.map(said)));
  check("  the refusal names what to send", /PNG or SVG/.test(LOGO_UNREAD));
  // The PDF and an email cannot draw an SVG.
  const read = await reading(MADE.larkfield);
  const brand = pageBrand(read);
  const p2 = await logoPng(brand.logo);
  const m = p2 && (await sharp(Buffer.from(p2.png)).metadata());
  check("a finished look's logo as a PNG for the PDF and an email, sharp at twice its size", !!p2 && p2.w === brand.logo!.w && m!.format === "png" && Math.abs(m!.width! - brand.logo!.w * 2) <= 2, { w: m?.width, h: m?.height, logo: brand.logo && { w: brand.logo.w, h: brand.logo.h } });
  const same = p2 && measure(await sharp(Buffer.from(p2.png)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }).then((r) => ({ px: r.data, w: r.info.width, h: r.info.height })));
  check("  and it is the same logo", !!same && near(same.colors[0][0], "#0f2438", 8));
  check("  no logo, or an address in place of a picture: nothing", (await logoPng(null)) === null && (await logoPng({ src: "https://tracker.example/x.png", w: 10, h: 10 })) === null);
}

/* ===================================================================================== */
part("7a. A drawing is made in a process of its own");
{
  const roll = dice(11);
  const line = (n: number) => `M${Array.from({ length: n }, () => `${(roll() * 900).toFixed(1)} ${(roll() * 300).toFixed(1)}`).join("L")}z`;
  const svgOf = (body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 900 300" width="900" height="300">${body}</svg>`);
  const up = async (b: Buffer) => {
    const l = await uploadedLogo(new Uint8Array(b));
    return "problem" in l ? l.problem : "drawn";
  };
  const plain = svgOf('<path d="M0 0h400v120h-400z" fill="#224488"/><path d="M500 0h300v200h-300z" fill="#c22b2b"/>');
  const before = drawingPid();
  const tangled = { "one line of 60,000 points": svgOf(`<path d="${line(60_000)}"/>`), "one of 2,600": svgOf(`<path d="${line(2_600)}"/>`), "a polygon": svgOf(`<polygon points="${line(4_000).replace(/[MLz]/g, " ")}"/>`), "one line copied 40 times": svgOf(`<defs><path id="a" d="${line(1_000)}"/></defs>${'<use xlink:href="#a"/>'.repeat(40)}`), "80 lines of 500": svgOf(Array.from({ length: 80 }, () => `<path d="${line(500)}"/>`).join("")) };
  const t0 = performance.now();
  const says = await Promise.all(Object.values(tangled).map(up));
  check(`${says.length} drawings with too much in them are refused before they are drawn, with what to do`, says.every((x) => x === LOGO_UNDRAWN) && /as a PNG/.test(LOGO_UNDRAWN) && drawingPid() === before && performance.now() - t0 < 3_000, says);
  // As much as a real logo may hold: many short shapes, and one long line that hardly crosses itself.
  const curl = `M450 150${Array.from({ length: 1_900 }, (_, i) => `L${(450 + i * 0.07 * Math.cos(i / 40)).toFixed(1)} ${(150 + i * 0.07 * Math.sin(i / 40)).toFixed(1)}`).join("")}`;
  const rich = svgOf(`<path d="${curl}" fill="#224488"/>${Array.from({ length: 300 }, (_, i) => `<path fill="#c22b2b" d="M${(i % 30) * 30} ${Math.floor(i / 30) * 30}h20v9h-9v9h-11z"/>`).join("")}`);
  check("a real logo is drawn, and so is one as rich as the richest found", (await up(plain)) === "drawn" && (await up(rich)) === "drawn");
  // Past every count, and never done: the process goes, the server does not notice, and the next one is drawn.
  const first = drawingPid();
  const c0 = process.cpuUsage();
  const t1 = performance.now();
  const [never, file, next] = await Promise.all([drawing({ svg: tangled["one line of 60,000 points"], as: "pixels" }), sharp(Buffer.from(plain)).png().toBuffer(), drawing({ svg: plain, w: 450, h: 150, as: "pixels" })]);
  const c1 = process.cpuUsage(c0);
  check("a drawing that is never done is stopped, and the next one is drawn", never === null && file.length > 0 && next?.w === 450 && next.data.length === 450 * 150 * 4 && !!first && drawingPid() !== first && performance.now() - t1 < DRAW_MS + 15_000, { never: !!never, next: next && [next.w, next.h], first, now: drawingPid() });
  check("  and the server itself hardly works at it", (c1.user + c1.system) / 1000 < 2_000, c1);
  check("something that is no drawing gives nothing", (await drawing({ svg: Buffer.from("hello"), as: "png" })) === null && (await up(plain)) === "drawn");
  // The way a drawing program saves it: names of its own in the DOCTYPE, and a note to itself where words could stand.
  const saved = Buffer.from(`<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [\n<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">\n]>\n${plain.toString().replace(/(<svg[^>]*>)([^]*)<\/svg>/, '$1<switch><foreignObject requiredExtensions="&ns_ai;" width="1" height="1"><i:note>x</i:note></foreignObject><g>$2</g></switch></svg>')}`);
  const own = await drawAny(saved, null);
  check("a logo as a drawing program saves it is kept as a drawing, whole", !!own && own.text === false && /^data:image\/svg/.test(own.src) && own.colors.length === 2, own && { ...own, src: own.src.slice(0, 30) });
  // Told by its bytes, whatever name it comes under.
  const data = `data:image/png;base64,${tangled["one line of 60,000 points"].toString("base64")}`;
  const t2 = performance.now();
  const under = [await drawAny(tangled["one line of 60,000 points"], "image/png"), await drawAny(Buffer.concat([Buffer.from("<!DOCTYPE svg [<!ENTITY a '1'>]>"), tangled["one line of 60,000 points"]]), "image/png"), await logoPng({ src: data, w: 90, h: 30 })];
  check("a drawing called a PNG is still a drawing", under.every((x) => x === null) && (await drawAny(plain, "image/png"))?.colors[0]?.[0] === "#c22b2b" && performance.now() - t2 < 3_000, under.map((x) => !!x));
}

/* ===================================================================================== */
part("7b. Whose website it is");
{
  const at = "larkfield.example";
  const read = async (title: string, logoWords: string, more = "") => reading(site(at, "Larkfield Energy", { "/": html(page({ title, logo: home(logoWords ? `<img class="logo" src="/logo.svg" alt="${logoWords}">` : ""), more: `<h1>${title}</h1>${more}` })), "/site.css": css(sheet({ btn: "#224488" })), "/logo.svg": svg(logo(MARKS.waves("#224488"), "sign", "#224488")) }));
  const ok: string[] = [];
  for (const [t, l] of [["Larkfield Energy | Home", "Larkfield Energy"], ["Heat pumps in Fairview", "Larkfield Energy logo"], ["Larkfield Energy, Inc.", ""], ["LARKFIELD ENERGY", "logo"]]) if (!namesIt("Larkfield Energy", await read(t, l))) ok.push(`${t} / ${l}`);
  check("a page whose title or logo holds the client's whole name is theirs", !ok.length, ok);
  const no: string[] = [];
  const SALE = ["The domain name larkfield.example is for sale!", "larkfield.example is for sale", "Larkfield Energy might be available for purchase", "Get this domain", "larkfield.example was recently registered at Registry", "larkfield.example isn't connected to a website yet", "Website Expired", "This shop is currently unavailable", "Premium domain larkfield.example", "This site is currently private"];
  for (const [t, l] of [...SALE.map((t) => [t, "Registry"]), ["Larkfield | Dunmere Group", "Dunmere Group"], ["Larkfield Energy | Dunmere Group", "Dunmere Group"], ["Birchwell Bingo", "Birchwell Bingo"], ["Larkfield Foods", "Larkfield Foods"], ["Larkfield", "Larkfield"], ["Juniper Field", "Juniper Field"], ["Larkfield Energy is now part of Dunmere", "Dunmere"]]) {
    const r = await read(t, l);
    if (r.source === "site" && namesIt("Larkfield Energy", r)) no.push(`${t} / ${l}`);
  }
  check("a registrar, a name for sale, a buyer, a new owner, or one shared word is not", !no.length, no);
  const same: [string, string, boolean][] = [["Larkfield Energy", "Larkfield Energy, Inc.", true], ["Larkfeild Energy", "Larkfield Energy", true], ["Larkfield Energy", "Larkfield Foods", false], ["Kanto", "Canta", false], ["Pinecrest Labs", "Millbrook AI", false], ["Larkfield Energy", "Parkfield Energy", false], ["Northfield", "Southfield", false], ["Summit Health", "Summit Wealth", false], ["Unit4", "Unit5", false], ["Trail Health", "Trial Health", false], ["Listen Labs", "Silent Labs", false], ["Dorset Health", "Stored Health", false], ["Dunmere Freight", "Freight Dunmere", false], ["Larkfield", "Larkfield Energy", false]];
  check("a client's name put right is the same client, another name is not", same.every(([a, b, y]) => sameClient(a, b) === y), same.filter(([a, b, y]) => sameClient(a, b) !== y));
  check("its own page at a host's address, while its site is down, is still its own", sameCompany(at, "pages.dev", { name: "Larkfield" } as never) && !sameCompany(at, "facebook.com", { name: "Larkfield" } as never));
  const buyer = site("dunmeregroup.example", "Dunmere Group", { "/": html(page({ title: "Larkfield | Dunmere Group", logo: home('<img src="/logo.svg" alt="Dunmere Group">') })), "/logo.svg": svg(logo(MARKS.bars("#6b3f1d"), "dunmere", "#6b3f1d")) });
  const pg = (name: string) => ({ name }) as Parameters<typeof sameCompany>[2];
  check("an address that opens its buyer's page about it is the buyer's", !sameCompany(at, buyer.domain, pg("Larkfield by Dunmere Group")) && !sameCompany("millpond.example", buyer.domain, pg("Millpond | Dunmere Group")));
}

/* ===================================================================================== */
part("8. The network, and what is kept");
const { brandOf, brandTest, claimOf, forgetBrands, readingNow, sweepSites, storedBrand, SURE_MS, PAID_MS, UNSURE_MS, SHUT_MS, SOFT_MS } = await import("@/lib/proposals/brand/site");
const { createHash } = await import("node:crypto");
const fileFor = (d: string) => path.join(brandTest.dir!, `${createHash("sha256").update(d).digest("hex").slice(0, 32)}.json`);
const onDisk = (d: string) => {
  try {
    return JSON.parse(readFileSync(fileFor(d), "utf8")) as { domain: string; at: number; until: number; paid: boolean; read: BrandRead | null; billed?: { at: number; id: string; ok: boolean } };
  } catch {
    return null;
  }
};
const said: string[] = [];
const hear = (r: BrandRead) => (said.push(...(r.why ? [r.why] : []), ...(r.ask ?? []).flatMap((q) => [q.say, ...q.choices.map((c) => c.label)])), r);
{
  brandTest.dir = path.join(dir, "brands");
  const late = (s: Site, domain: string, ms: number): Site => ({ ...s, domain, files: { ...s.files, "/": { ...s.files["/"], late: ms } } });
  const extra = [late(MADE.dunmere, "slow.example", 900), ...Array.from({ length: 50 }, (_, i) => late(MADE.white, `many${i}.example`, 20)), site("inside.example", "Kestrel Bio", { "/": html(page({ title: "Kestrel Bio", head: '<link rel="stylesheet" href="http://169.254.169.254/latest/meta-data/x.css">', logo: home('<img src="http://10.0.0.5/logo.svg" alt="Kestrel Bio">') })) }), site("tricked.example", "Kestrel Bio", { "/": { body: "", type: "text/html", status: 302, location: "http://10.0.0.5/" } })];
  const GREEN = "#1f7a4d";
  const shutPage = (inside: string) => html(`<!doctype html><title>Juniper Field</title><link rel="stylesheet" href="/site.css"><body>${inside}<h1>Scheduled maintenance</h1><p>Our site is temporarily offline. We will be back soon. Call us on 555 0100.</p></body>`);
  const field = { "/site.css": css(sheet({ btn: GREEN })), "/logo.svg": svg(logo(MARKS.leaf(GREEN, "#ffffff"), "juniper", GREEN)) };
  const closing = site("closing.example", "Juniper Field", { ...field, "/": html(page({ title: "Juniper Field", logo: home('<img src="/logo.svg" alt="Juniper Field">') })) });
  extra.push(closing, site("juniper.example", "Juniper Field", { ...field, "/": shutPage('<img src="/logo.svg" alt="Juniper Field logo">') }));
  const srv = await serve([...Object.values(MADE), ...extra]);
  const count = (host: string, at = "/") => srv.asked.filter((x) => x === `${host}${at}`).length;
  const hosts: string[] = [];
  brandTest.opts = { resolve: async (h) => (hosts.push(h), h.endsWith(".example") && !/^(www\.)?(nowhere|inner)\.example$/.test(h) ? ["127.0.0.1"] : h === "inner.example" ? ["10.0.0.5"] : []), allow: { loopback: true, port: srv.port } };

  const a = hear(await brandOf("larkfield.example", { nowMs: NOW }));
  check("a website is read once: robots.txt first, the home page, its style sheet, its logo and its icon", a.sure.logo && a.sure.color && srv.asked[0] === "larkfield.example/robots.txt" && count("larkfield.example") === 1 && count("larkfield.example", "/site.css") === 1 && count("larkfield.example", "/larkfield-logo.svg") === 1 && count("larkfield.example", "/icon.svg") === 1, srv.asked);
  let n = srv.asked.length;
  await brandOf("WWW.Larkfield.Example.", { nowMs: NOW + DAY });
  check("  asked for again the next day, in any capitals: nothing is fetched", srv.asked.length === n, srv.asked.slice(n));
  forgetBrands();
  const disk = await brandOf("larkfield.example", { nowMs: NOW + DAY });
  check("  nor after a restart: it is on disk, and the same", srv.asked.length === n && JSON.stringify(disk) === JSON.stringify(a));
  const kept = onDisk("larkfield.example")!;
  check("  what is kept is the website's own, by website: no member, no proposal", Object.keys(kept).sort().join() === "at,domain,paid,read,rules,until" && kept.until - kept.at === SURE_MS && SURE_MS === 30 * DAY, Object.keys(kept));
  await brandOf("larkfield.example", { nowMs: NOW + 31 * DAY });
  check("  a month later it is read again", count("larkfield.example") === 2);
  await brandOf("larkfield.example", { nowMs: NOW + 31 * DAY + 5_000, again: true });
  const twice = count("larkfield.example");
  await brandOf("larkfield.example", { nowMs: NOW + 31 * DAY + 90_000, again: true });
  check('  "Read again" reads again, and two taps in a minute read once', twice === 2 && count("larkfield.example") === 3, [twice, count("larkfield.example")]);

  const both = await Promise.all([brandOf("norwood-dental.example"), brandOf("norwood-dental.example"), brandOf("www.norwood-dental.example")]);
  check("three members asking at once share one read", count("norwood-dental.example") === 1 && both.every((r) => r === both[0]));

  n = srv.asked.length;
  const shut = hear(await brandOf("shut.example", { nowMs: NOW }));
  check("a site whose robots.txt says no is not read: only robots.txt was asked for", srv.asked.slice(n).every((x) => x.endsWith("/robots.txt")) && !shut.sure.logo && shut.source === "plain" && shut.why === "shut.example does not let Merlin read it." && onDisk("shut.example")!.until - NOW === SHUT_MS && SHUT_MS === 7 * DAY, { asked: srv.asked.slice(n), why: shut.why });
  for (const [d, why] of [["gone.example", "gone.example does not open."], ["parked.example", "parked.example is a parked address, not a company's website."], ["harborline-old.example", "harborline-old.example opens birchwell.example."], ["guarded.example", "guarded.example does not let Merlin read it."]] as const) {
    const r = hear(await brandOf(d, { nowMs: NOW }));
    check(`  ${d}: ${why}`, r.source === "plain" && r.why === why && !r.logo && (r.ask?.length ?? 0) > 0, { why: r.why, ask: say(r) });
  }
  check("  a site gone or parked is asked again in a week, one Merlin is unsure of tomorrow", onDisk("gone.example")!.until - NOW === SHUT_MS && onDisk("parked.example")!.until - NOW === SHUT_MS && onDisk("guarded.example")!.until - NOW === UNSURE_MS && UNSURE_MS === DAY);

  const t1 = performance.now();
  const lost = hear(await brandOf("nowhere.example", { nowMs: NOW }));
  check("a name that leads nowhere: the clean look, the website question, and nothing written down", lost.source === "plain" && lost.ask?.[0].what === "company" && !onDisk("nowhere.example") && SOFT_MS === 600_000, { why: lost.why, ms: performance.now() - t1 });
  const seen0 = hosts.length;
  await brandOf("nowhere.example", { nowMs: NOW + 60_000 });
  const quiet = hosts.length === seen0;
  await brandOf("nowhere.example", { nowMs: NOW + SOFT_MS + 1 });
  check("  it is tried again after 10 minutes, not at every glance", quiet && hosts.length > seen0);
  const inner = hear(await brandOf("inner.example", { nowMs: NOW }));
  check("a name that leads to a private address is never opened", inner.source === "plain" && !srv.asked.some((x) => x.startsWith("inner.")), inner.why);
  const tricked = await brandOf("tricked.example", { nowMs: NOW });
  check("nor a page that sends us to one", tricked.source === "plain" && !tricked.sure.logo);
  const inside = await brandOf("inside.example", { nowMs: NOW });
  check("nor a logo or a style sheet kept at one: Merlin asks instead", !inside.sure.logo && !inside.logo && !inside.sure.color, { sure: inside.sure });

  const t2 = performance.now();
  const soon = hear(await brandOf("slow.example", { nowMs: NOW, waitMs: 80 }));
  const waited = performance.now() - t2;
  check("a slow site does not hold the member: the best so far, and what is going on", waited < 700 && soon.source === "plain" && soon.why === "Merlin is still reading slow.example." && !soon.ask && readingNow("slow.example"), { waited: Math.round(waited), why: soon.why, ask: soon.ask, source: soon.source, reading: readingNow("slow.example") });
  const then = await brandOf("slow.example", { nowMs: NOW });
  check("  the read goes on by itself, and what it finds is kept", then.sure.logo && then.sure.color && !readingNow("slow.example") && !!(await storedBrand("slow.example")) && count("slow.example") === 1);

  const crowd = await Promise.all(Array.from({ length: 50 }, (_, i) => brandOf(`many${i}.example`, { nowMs: NOW })));
  const read50 = Array.from({ length: 50 }, (_, i) => count(`many${i}.example`)).reduce((x, y) => x + y, 0);
  check("fifty sites at once: three at a time, forty may wait, the rest are told and read later", read50 === 43 && crowd.filter((r) => /still reading/.test(r.why ?? "")).length === 7, { read50, told: crowd.filter((r) => /still reading/.test(r.why ?? "")).length });

  /* Down for maintenance, with a page that says so. */
  const resting = await brandOf("juniper.example", { nowMs: NOW });
  check("a page that says it is down for maintenance: their logo on it is used, and the site is read again tomorrow", resting.sure.logo && resting.sure.color && !resting.why && onDisk("juniper.example")!.until - NOW === UNSURE_MS, { sure: resting.sure, why: resting.why, main: resting.main });
  await brandOf("closing.example", { nowMs: NOW });
  closing.files["/"] = shutPage("");
  const kept31 = await brandOf("closing.example", { nowMs: NOW + 31 * DAY });
  check("  one that shows no logo that day keeps the look it had, and is read again tomorrow", kept31.sure.logo && kept31.main === GREEN && count("closing.example") === 2 && onDisk("closing.example")!.until === NOW + 32 * DAY, { main: kept31.main, asked: count("closing.example") });
  forgetBrands();
  rmSync(fileFor("closing.example"));
  const down = hear(await brandOf("closing.example", { nowMs: NOW }));
  check("  one never read before: the clean look, the questions, and why", down.source === "plain" && down.why === "closing.example is down for maintenance." && down.ask?.[0].what === "logo" && onDisk("closing.example")!.until - NOW === UNSURE_MS, { why: down.why, ask: say(down) });

  await srv.close();
  const away = await brandOf("larkfield.example", { nowMs: NOW + 90 * DAY });
  check("a site that does not answer keeps the look it had", away.sure.logo && away.sure.color && away.main === a.main);
  forgetBrands();
  check("  also after a restart", (await storedBrand("larkfield.example"))?.main === a.main);

  process.env.RN_BRAND_LOOKUP = "off";
  const h0 = hosts.length;
  const offOld = await brandOf("larkfield.example", { nowMs: NOW + 200 * DAY });
  const offNew = hear(await brandOf("brand-new.example", { nowMs: NOW }));
  check("reading switched off: nothing goes out, what is kept still serves, and a new one gets the clean look with no question", hosts.length === h0 && offOld.main === a.main && offNew.source === "plain" && !offNew.ask?.length && offNew.why === "Merlin is not reading websites right now.", { why: offNew.why });
  delete process.env.RN_BRAND_LOOKUP;
}

/* ===================================================================================== */
part("9. Money");
{
  const { loadState } = await import("@/lib/table");
  const { dataOps } = await import("@/lib/worker/runs");
  brandTest.dir = path.join(dir, "brands-paid");
  forgetBrands();
  const srv = await serve();
  brandTest.opts = { resolve: async (h) => (h.endsWith(".example") ? ["127.0.0.1"] : []), allow: { loopback: true, port: srv.port } };
  brandTest.key = "fc-test-key";
  const shot = `data:image/png;base64,${(await sharp({ create: { width: 1280, height: 800, channels: 3, background: "#0a1a33" } }).composite([{ input: { create: { width: 240, height: 90, channels: 3, background: "#1767d2" } }, left: 40, top: 300 }]).png().toBuffer()).toString("base64")}`;
  const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown>; claimed: boolean }[] = [];
  let answer: () => Response = () => new Response("{}");
  brandTest.scrape = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url: String(url), headers: init.headers as Record<string, string>, body, claimed: !!onDisk(new URL(body.url).hostname)?.billed?.ok });
    return answer();
  }) as unknown as typeof fetch;
  const good = (d: string) => () => Response.json({ success: true, data: { branding: { brandName: "Harborline", colors: { primary: "#1767d2" }, components: { buttonPrimary: { background: "#1767d2", borderRadius: "6px" } } }, rawHtml: String(MADE.harborline.files["/"].body), screenshot: shot, metadata: { creditsUsed: 1, statusCode: 200, url: `http://${d}:${srv.port}/` } } });
  answer = good("harborline.example");

  await brandOf("larkfield.example", { nowMs: NOW });
  check("a site our own read is sure of costs nothing", calls.length === 0);
  const two = await Promise.all([brandOf("harborline.example", { nowMs: NOW }), brandOf("harborline.example", { nowMs: NOW })]);
  check("one we are not sure of gets one paid look, however many ask, and the answer is sure", calls.length === 1 && two[0].sure.color && two[0].main === "#1767d2" && !two[0].ask, { calls: calls.length, main: two[0].main, sure: two[0].sure });
  check("  the claim was on disk before the request went out", calls[0]?.claimed === true);
  const sent = JSON.stringify(calls[0]);
  check("  the request holds the website's address and what is wanted: no member, no proposal, no client's name", Object.keys(calls[0].body).sort().join() === "formats,onlyMainContent,proxy,timeout,url" && calls[0].body.url === "https://harborline.example/" && calls[0].body.proxy === "basic" && Object.keys(calls[0].headers).sort().join() === "Authorization,Content-Type,x-request-id" && !/vera|tran|proposal/i.test(sent), calls[0].body);
  const kept = onDisk("harborline.example")!;
  check("  kept 90 days", kept.paid && kept.until - NOW === PAID_MS && PAID_MS === 90 * DAY);
  await brandOf("harborline.example", { nowMs: NOW + 89 * DAY, again: true });
  check('  "Read again" on day 89 reads the site for free, pays nothing, and keeps what the paid look found', calls.length === 1 && (await storedBrand("harborline.example"))!.main === "#1767d2" && (await storedBrand("harborline.example"))!.sure.color);
  forgetBrands();
  await brandOf("harborline.example", { nowMs: NOW + 89.5 * DAY, again: true });
  check("  nor after a restart", calls.length === 1);
  await brandOf("harborline.example", { nowMs: NOW + 91 * DAY, again: true });
  check("  past 90 days it may be paid for again", calls.length === 2);
  const ops = await dataOps();
  check("each paid look is on Data operations, with its credit in the month's spend", ops.runs.filter((r) => r.job === "brand").length === 2 && ops.runs.some((r) => r.job === "brand" && r.done === 1) && ops.spend.share > 0, { runs: ops.runs.map((r) => [r.job, r.done, r.failed]), spend: ops.spend });

  const c0 = calls.length;
  await brandOf("shut.example", { nowMs: NOW });
  check("a site whose robots.txt says no is not looked at through the provider either", calls.length === c0);
  answer = () => new Response(JSON.stringify({ success: false, error: "no credits" }), { status: 402 });
  await brandOf("kestrelbio.example", { nowMs: NOW });
  const id1 = calls.at(-1)!.headers["x-request-id"];
  const b1 = onDisk("kestrelbio.example")!.billed;
  await brandOf("kestrelbio.example", { nowMs: NOW + 3_600_000, again: true });
  const hour = calls.length;
  await brandOf("kestrelbio.example", { nowMs: NOW + 1.1 * DAY, again: true });
  check("a provider that did no work is not counted as paid: tried once more after a day, as the same request", hour === c0 + 1 && b1?.ok === false && calls.length === c0 + 2 && calls.at(-1)!.headers["x-request-id"] === id1, { hour: hour - c0, n: calls.length - c0, b1 });
  answer = () => {
    throw new TypeError("fetch failed");
  };
  const c1 = calls.length;
  const torn = await brandOf("juniperfield.example", { nowMs: NOW });
  await brandOf("juniperfield.example", { nowMs: NOW + 30 * DAY, again: true });
  check("an answer that never came may have been paid for: not asked for again in 90 days, and our own read stands", calls.length === c1 + 1 && onDisk("juniperfield.example")!.billed?.ok === true && torn.ask?.[0].what === "color");
  answer = () => new Response(`{"success":true,"__proto__":{"stolen":1},"data":{"__proto__":{"stolen":1},"constructor":{"prototype":{"stolen":1}},"branding":{"__proto__":{"stolen":1}},"metadata":{"creditsUsed":1}}}`);
  await brandOf("millbrook.example", { nowMs: NOW });
  check("an answer with keys that are not its own changes nothing here", (({}) as Record<string, unknown>).stolen === undefined);

  const c2 = calls.length;
  process.env.RN_SPEND_BASE_USD = "75";
  const braked = await brandOf("pinecrest.example", { nowMs: NOW });
  check("the month's spend is used up: nothing is paid, and Merlin asks", calls.length === c2 && braked.ask?.length === 2 && !onDisk("pinecrest.example")!.billed);
  delete process.env.RN_SPEND_BASE_USD;
  brandTest.key = "";
  await brandOf("alderbrook.example", { nowMs: NOW });
  check("no key: nothing is asked for", calls.length === c2);
  brandTest.key = "fc-test-key";
  const file = path.join(dir, "not-a-folder");
  writeFileSync(file, "x");
  brandTest.dir = path.join(file, "brands");
  const nowhere = await brandOf("harborline.example", { nowMs: NOW + 400 * DAY, again: true });
  check("a claim that cannot be written down is not paid for", calls.length === c2 && !!nowhere);
  const was = { at: NOW, id: "brand-x", ok: true };
  check("the claim itself: none in 90 days, a new one after; a refused one again after a day", claimOf("a.example", undefined, NOW)!.ok && claimOf("a.example", was, NOW + PAID_MS - 1) === null && claimOf("a.example", was, NOW + PAID_MS)!.id !== "brand-x" && claimOf("a.example", { ...was, ok: false }, NOW + DAY - 1) === null && claimOf("a.example", { ...was, ok: false }, NOW + DAY)!.id === "brand-x");
  check("nothing of a website is in the members' database", !/larkfield|harborline|data:image/i.test(JSON.stringify(await loadState())));
  await srv.close();
  brandTest.dir = path.join(dir, "brands");
  const kept1 = readdirSync(brandTest.dir).length;
  check("a website nobody asked about in half a year is forgotten, and not before", kept1 > 0 && (await sweepSites(Date.now() + 170 * DAY)) === 0 && (await sweepSites(Date.now() + 181 * DAY)) === kept1 && !readdirSync(brandTest.dir).length, kept1);
}

/* ===================================================================================== */
part("10. The words");
{
  const all = [...new Set([...said, LOGO_TOO_BIG, LOGO_UNREAD, LOGO_UNDRAWN])];
  check(`${all.length} sentences and buttons: a plain period or question, no long dash, nothing about how it is made`, all.length > 12 && all.every((x) => !/[\u2013\u2014]/.test(x) && !/\b(AI|LLM|model|token|scrap|crawl|pars(e|er|ing)|API|JSON|fetch|bot|robots|HTTP|error|null|undefined)\b/i.test(x)), all);
  check("none opens with a bare It or This", all.every((x) => !/^(it|this|that('s)? (is|was))\b/i.test(x) || /^That (file|logo)\b/.test(x)), all.filter((x) => /^(it|this|that)\b/i.test(x)));
  const long = all.flatMap((x) => x.split(/(?<=[.?]) (?=[A-Z])/)).filter((x) => x.split(/\s+/).length > (/[.?]$/.test(x) && !/^Use /.test(x) ? 14 : 4));
  check("a sentence is 14 words or fewer, a button 4 or fewer", !long.length, long);
}

check("nothing left the machine", !out.length, out.slice(0, 5));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
