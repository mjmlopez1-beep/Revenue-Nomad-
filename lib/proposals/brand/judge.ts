/**
 * From what a website gave to a company's look, and how sure it is. Pure. Three rules, found on real sites:
 *
 *  1. The logo links to the company's own home page or carries its name. Never a lone icon, a customer's or a partner's logo.
 *  2. The main color is in that logo or in the tab icon, or covers a part of the first screen (SHARE_AT). Never the color of
 *     the words, and never one a website builder comes with, unless the logo has it too.
 *  3. When the address opens another company, or no logo passes, or no color does, Merlin asks. A heading as small as the text
 *     says nothing of the letters.
 *
 * A wrong brand on a proposal is worse than a question, so anything under SURE_AT comes with one, and the page wears a clean
 * neutral look (PLAIN_LOOK) wherever nothing can be trusted.
 */
import { registrable } from "../../about/fetch";
import { apart, chroma, colorName, con, hslOf, lum, strong, WHITE } from "./color";
import { FACE, faceOf, lettersOf, type FaceKey } from "./fonts";
import { cornersOf, dress, nameFromDomain, PLAIN_LOOK } from "./look";
import { carries, isStock, plain, type Lead, type Letter, type PageRead, type Ui } from "./page";
import { grounds, type Drawn } from "./picture";
import type { BrandAsk, BrandChoice, BrandColor, BrandLogo, BrandLook, BrandRead, FontKey } from "./types";

/** Sure enough not to ask. */
export const SURE_AT = 0.7;
/** The part of the first screen a color covers before it counts as the company's own. */
export const SHARE_AT = 0.003;
/** Two colors this near are one to most people. */
const SAME = 16;
/** The most logos and colors an editor is offered. */
const LOGOS_SHOWN = 4;
const COLORS_SHOWN = 8;

/** A picture found, drawn and measured. */
export type FoundLogo = Omit<Lead, "src" | "svg"> & Drawn & { text?: boolean };
export interface Facts {
  /** The website asked for, and the one that opened (registrable), when one did. */
  domain: string;
  opened: string | null;
  page: PageRead | null;
  logos: FoundLogo[];
  /** The likeliest logo of the page could not be opened. */
  lost?: boolean;
  /** The tab icon's colors, with the part of it each covers. */
  icon: [string, number][];
  /** The part of the first screen a color covers. Null when no picture of it was taken. */
  share: ((hex: string) => number) | null;
  /** Colors that cover much of the first screen, biggest first. */
  screen?: [string, number][];
  /** Why the page could not be read, in one of TROUBLE's words. */
  trouble?: Trouble | null;
}
export type Trouble = "no answer" | "not found" | "parked" | "blocked" | "off" | "empty";

/* ---------- the logo ---------- */

/** How sure that a picture is this company's logo, 0 to 1. `lost`: a likelier one could not be opened, so this one is second best. */
export function logoTrust(l: FoundLogo, lost = false): number {
  if (l.icon && !(l.home && l.letters)) return l.home || l.org ? 0.45 : 0.1;
  const a = l.w / Math.max(1, l.h);
  if (l.photo || a > 14 || a < 0.25) return 0.2;
  if (l.other) return 0.15;
  const t = homeTrust(l) ?? (l.named ? (l.header ? 0.88 : l.org ? 0.85 : l.logoish ? 0.8 : l.letters ? 0.6 : 0.4) : l.org ? 0.75 : l.header && l.logoish ? 0.7 : 0.3);
  // Its letters were written as text, which a drawing cannot keep: what is left may be half a logo.
  const whole = l.text && l.letters ? Math.min(t, 0.6) : t;
  return lost && !l.home && !l.org ? Math.min(whole, 0.6) : whole;
}
/** A picture that links home. Alone, that is not enough for a symbol: a house, a back arrow and a badge link home too. */
const homeTrust = (l: FoundLogo): number | null =>
  !l.home ? null : l.named || l.logoish ? 0.95 : l.header ? (l.letters ? 0.95 : 0.74) : l.letters && l.order <= 3 ? 0.75 : 0.5;
const colored = (l: Drawn) => l.colors.some(([c, s]) => s >= 0.015 && strong(c));
/**
 * Which of several good ones to show. The one in the link home first: a page also names its divisions, its birthdays and its
 * app. Then a colored one over a dark one over a white one, and one with the name in it over a symbol.
 */
const worth = (l: FoundLogo, lost: boolean) => {
  const t = logoTrust(l, lost);
  return t * 100 + (l.home && t >= SURE_AT ? 22 : 0) + (l.letters ? 8 : 0) + (colored(l) ? 6 : 0) + (grounds(l).onLight ? 4 : 0) + (l.box && lum(l.box) < 0.9 ? -4 : 0) + (l.header ? 3 : 0) + (l.h >= 40 ? 1 : 0) - Math.min(3, l.order / 400);
};
/** Do two drawings look the same (one logo saved twice)? */
const twins = (a: Drawn, b: Drawn) => a.src === b.src || (Math.abs(a.w / a.h - b.w / b.h) < 0.06 * (a.w / a.h) && a.letters === b.letters && a.colors.length > 0 && b.colors.length > 0 && apart(a.colors[0][0], b.colors[0][0]) < 6 && Math.abs(a.colors[0][1] - b.colors[0][1]) < 0.08);

/** The same drawing in other colors: the shape of the whole is near the same. */
const alike = (a: Drawn, b: Drawn) => a.letters === b.letters && Math.abs(a.w / a.h - b.w / b.h) < 0.1 * (a.w / a.h);

/* ---------- the colors ---------- */

/** What tab icons come with when nobody made one: WordPress, Webflow, React, Vue, Vite, Angular. */
const STOCK_ICON = new Set(["#21759b", "#00749c", "#00769d", "#4353ff", "#146ef5", "#61dafb", "#42b883", "#35495e", "#646cff", "#dd0031", "#c3002f"]);
const ROLE: Record<Ui["as"], number> = { primary: 14, button: 20, accent: 10, theme: 8, part: 8, link: 5, secondary: 5, head: 5 };

interface Cand extends BrandColor {
  score: number;
  /** Rule 2: it is the company's own. */
  own: boolean;
  /** The site uses it for something: a button, its style sheet's main color. */
  used: boolean;
  /** Its button's or its style sheet's main color, and not one every kit comes with. */
  lead: boolean;
  /** The part of the logo and of the tab icon it is. */
  inLogo: number;
  inIcon: number;
}
/** How far two colors are as a brand sees it: shades of one hue are nearer than the eye says. */
const far = (a: string, b: string): number => {
  const d = apart(a, b);
  const turn = Math.abs(hslOf(a)[0] - hslOf(b)[0]);
  return chroma(a) > 0.15 && chroma(b) > 0.15 && Math.min(turn, 360 - turn) <= 12 ? d * 0.62 : d;
};
/** A logo in three colors or more (a rainbow, a set of squares): no one of them is the company's color. */
const MANY = 3;
function weigh(f: Facts, logo: FoundLogo | null): { cands: Cand[]; many: boolean } {
  const page = f.page;
  // A muted color (a sage, a plum, a dull gold) counts when it is much of the logo and the site uses it too.
  const muted = (c: string, s: number) => chroma(c) >= 0.08 && s >= 0.25 && !!page?.colors.some((x) => x.as !== "part" && apart(x.hex, c) < 10);
  const logoColors = (logo?.colors ?? []).filter(([c, s]) => (strong(c) && s >= 0.015) || muted(c, s));
  const iconColors = f.icon.filter(([c, s]) => strong(c) && s >= 0.05);
  // The site writes one color in several shades (its buttons, its links, its logo's file): they are one color here.
  const families: { hexes: string[]; as: Set<Ui["as"]>; from: BrandColor["from"]; first: number }[] = [];
  const add = (hex: string, from: BrandColor["from"], as?: Ui["as"]) => {
    const near = families.map((x) => ({ x, d: Math.min(...x.hexes.map((h) => far(h, hex))) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < SAME) {
      if (!near.x.hexes.includes(hex) && near.x.hexes.length < 8) near.x.hexes.push(hex);
      if (as) near.x.as.add(as);
    } else families.push({ hexes: [hex], as: new Set(as ? [as] : []), from, first: families.length });
  };
  for (const c of page?.colors ?? []) if (strong(c.hex) || logoColors.some(([x]) => !strong(x) && apart(x, c.hex) < 10)) add(c.hex, c.as === "button" ? "button" : c.as === "part" ? "page" : "site", c.as);
  for (const [c] of logoColors) add(c, "logo");
  for (const [c] of iconColors) add(c, "icon");
  for (const [c, s] of f.screen ?? []) if (strong(c) && s >= SHARE_AT) add(c, "page");
  const kinds = (list: [string, number][]) => list.reduce((n: string[], [c, s]) => (s >= 0.06 && !n.some((x) => apart(x, c) < 25) ? [...n, c] : n), []).length;
  const many = kinds(logoColors) >= MANY || (!logoColors.length && kinds(iconColors) >= MANY);
  const words = page?.text ?? null;
  const cands = families
    .map(({ hexes, as, from }): Cand => {
      const partOf = (list: [string, number][]) => list.reduce((n, [c, s]) => n + (hexes.some((h) => far(c, h) < SAME) ? s : 0), 0);
      const inLogo = partOf(logoColors);
      const inIcon = partOf(iconColors);
      const shares = f.share ? hexes.map((h) => f.share!(h)) : null;
      // The shade painted most is the one to use; without a picture, the first the site names.
      const top = shares ? shares.indexOf(Math.max(...shares)) : 0;
      const share = shares?.[top];
      const hex = shares && share! >= SHARE_AT ? hexes[top] : hexes[0];
      const theirs = inLogo > 0 || inIcon > 0;
      const stock = hexes.every(isStock) || isStock(hex) || (inIcon > 0 && !inLogo && STOCK_ICON.has(hex));
      const isWords = !!words && apart(words, hex) < 4 && !theirs;
      const seen = share !== undefined && share >= SHARE_AT;
      const own = !isWords && ((theirs && !(stock && !inLogo && !as.size)) || (seen && !stock));
      const role = Math.max(0, ...[...as].map((x) => ROLE[x])) + Math.min(6, 2 * Math.max(0, as.size - 1));
      // A pale color in a tab icon is as often its ground as its color.
      const pale = !inLogo && lum(hex) > 0.42 && !as.has("button") && !as.has("primary");
      const mark = (inLogo ? 40 + 20 * Math.min(1, inLogo) : 0) + (inIcon ? (26 + 14 * Math.min(1, inIcon)) * (pale ? 0.3 : 1) : 0);
      // A dull gold beside a navy of the same logo: the navy is the color people name.
      const dull = inLogo > 0 && !strong(hex) && logoColors.some(([c, s]) => strong(c) && s >= inLogo * 0.5);
      const score = (dull ? -25 : 0) + mark * (many ? 0.25 : 1) + role + (seen ? 4 + Math.min(14, share! * 120) + Math.min(8, share! * 40) : 0) - (stock && !theirs ? 30 : 0) - (isWords ? 40 : 0);
      const used = [...as].some((x) => x !== "head" && x !== "part");
      const lead = !stock && !isWords && (as.has("button") || as.has("primary"));
      return { hex, from: inLogo ? "logo" : inIcon ? "icon" : from, ...(share !== undefined ? { share: Math.round(share * 10_000) / 10_000 } : {}), score, own, used, lead, inLogo, inIcon };
    })
    // What passes rule 2 comes first, however loud the rest is.
    .sort((a, b) => Number(b.own) - Number(a.own) || b.score - a.score);
  return { cands, many };
}
/** Is it another color to the eye? A darker red beside a red is not: it has to be another hue, or far lighter or darker. */
const another = (a: string, b: string) => {
  const d = apart(a, b);
  const turn = Math.abs(hslOf(a)[0] - hslOf(b)[0]);
  return d > 48 || (d > 20 && (chroma(a) <= 0.12 || chroma(b) <= 0.12 || Math.min(turn, 360 - turn) > 24));
};
/** How sure that a color is the company's main one. */
function colorTrust(c: Cand | undefined, many: boolean, rest: Cand[] = []): number {
  if (!c || !c.own) return 0.3;
  // Not in the logo, and the site's buttons are another color: one of the two is the company's, unless this one paints the screen.
  const rival = !c.inLogo && !c.lead ? rest.find((x) => x !== c && x.lead && (x.share ?? 1) >= SHARE_AT) : undefined;
  if (rival && !((c.share ?? 0) >= 0.03 && c.share! >= 4 * (rival.share ?? 1))) return 0.55;
  // One of many in the logo: the page has to use it, or it is a guess.
  if (many) return c.used && (c.share ?? 0) >= SHARE_AT ? 0.75 : c.used && c.inLogo ? 0.7 : 0.5;
  if (c.inLogo) return c.used ? 0.95 : c.inLogo >= 0.15 ? 0.88 : c.inIcon ? 0.85 : 0.72;
  if (c.inIcon) return c.used ? 0.88 : c.inIcon >= 0.5 ? 0.76 : 0.6;
  return c.used ? 0.72 : (c.share ?? 0) >= 0.05 ? 0.74 : 0.5;
}

/** The site's own dark grounds, the likeliest first: a navy, a forest or a slate before a plain near-black. */
function darksOf(p: PageRead | null, logo: FoundLogo | null): string[] {
  const list: string[] = (logo?.colors ?? []).filter(([, s]) => s >= 0.1).map(([c]) => c);
  const as = (...k: Ui["as"][]) => (p?.colors ?? []).filter((c) => !c.stock && k.includes(c.as)).map((c) => c.hex);
  list.push(...as("button", "primary"), ...(p?.text ? [p.text] : []), ...as("head", "link", "part", "theme", "secondary"));
  const dark = list.filter((c, i) => con(WHITE, c) >= 8 && !list.slice(0, i).some((x) => apart(x, c) < 5));
  return [...dark.filter((c) => chroma(c) >= 0.06), ...dark.filter((c) => chroma(c) < 0.06)].slice(0, 6);
}

/* ---------- letters and corners ---------- */

/** Rule 3: a main heading as small as a label is not where a site shows its letters. */
const LABEL_PX = 20;
function lettersFor(p: PageRead | null): { face: FaceKey; body: FontKey; trust: number } {
  const big = (l: Letter | null) => (l && (l.size === null || l.size > LABEL_PX) ? l : null);
  const use = big(p?.head ?? null) ?? big(p?.sub ?? null) ?? p?.head ?? p?.sub ?? null;
  const own = faceOf(use?.font ?? p?.body);
  const text = faceOf(p?.body);
  const font = FACE[text.face].font;
  const body: FontKey = font === "fraunces" || font === "archivo" || font === "grotesk" ? "inter" : font;
  if (!use && !p?.body) return { face: "round", body: "jakarta", trust: 0.3 };
  return { face: own.face, body, trust: own.known ? (big(p?.head ?? null) ? 0.92 : 0.8) : 0.5 };
}

/* ---------- the verdict ---------- */

const say = (name: string) => ({
  color: `Which color belongs to ${name}?`,
  logo: `Which logo belongs to ${name}?`,
  noLogo: `Do you have a logo for ${name}?`,
});
/** Labels a person can tell apart, for colors that would be called the same. */
function named(list: string[]): string[] {
  const out: string[] = [];
  for (const [i, hex] of list.entries()) {
    const n = colorName(hex);
    const twin = out.findIndex((x) => x === n);
    const low = n[0].toLowerCase() + n.slice(1);
    const other = twin < 0 ? n : `${lum(hex) > lum(list[twin]) ? "Lighter" : "Darker"} ${low}`;
    out[i] = out.includes(other) ? `Other ${low}` : other;
  }
  return out;
}

export function judge(f: Facts, at: string): BrandRead {
  const p = f.page;
  const name = p?.name ?? null;
  const who = name ?? nameFromDomain(f.domain);
  const words = say(who);
  const plainRead = (why: string, ask: BrandAsk[]): BrandRead => ({
    v: 1, domain: f.domain, name, source: "plain", logo: null, logos: [], colors: [], look: PLAIN_LOOK,
    sure: { logo: false, color: false }, trust: { logo: 0, color: 0, second: 0, letters: 0, corners: 0 }, ask, why, at,
  });
  const site = { what: "company" as const, say: `What is the website of ${who}?`, choices: [] };

  if (f.trouble === "off") return plainRead("Merlin is not reading websites right now.", []);
  if (f.trouble === "no answer") return plainRead(`${f.domain} is not answering.`, [site]);
  if (f.trouble === "not found") return plainRead(`${f.domain} does not open.`, [site]);
  if (f.trouble === "parked") return plainRead(`${f.domain} is a parked address, not a company's website.`, [site]);
  // Rule 3: the address opens another company.
  const moved = f.opened && f.opened !== registrable(f.domain) && !sameCompany(registrable(f.domain), f.opened, p);
  if (moved) {
    return plainRead(`${f.domain} opens ${f.opened}.`, [{ what: "company", say: `Is ${f.opened} the company's website now?`, choices: [{ label: `Use ${f.opened}`, pick: { site: f.opened! } }] }]);
  }

  /* logo */
  const lost = !!f.lost;
  const ranked = f.logos.map((l) => ({ l, t: logoTrust(l, lost) })).sort((a, b) => worth(b.l, lost) - worth(a.l, lost));
  const kept: typeof ranked = [];
  for (const x of ranked) if (x.t >= 0.4 && !kept.some((y) => twins(x.l, y.l))) kept.push(x);
  const best = kept[0]?.t >= SURE_AT ? kept[0] : null;
  const wordmark = !best && !!p?.wordmark && !kept.length;
  const toLogo = (l: FoundLogo, i: number): BrandLogo => ({ id: `l${i + 1}`, src: l.src, w: l.w, h: l.h, ...grounds(l), mark: !l.letters, from: "site", colors: l.colors.slice(0, 6), ...(l.inner ? { inner: l.inner } : {}), ...(l.box ? { box: l.box } : {}) });
  const shown = kept.slice(0, LOGOS_SHOWN).map((x, i) => toLogo(x.l, i));
  const logo = best ? shown[0] : null;
  const logos = best ? shown.slice(1) : shown;
  const trustLogo = best?.t ?? (wordmark ? 0.8 : kept[0]?.t ?? 0);

  /* colors */
  // A header's logo is often the white one. Its colors are in the other copy of the same drawing.
  const dressed = best && !colored(best.l) ? kept.find((x) => x !== best && x.t >= SURE_AT && colored(x.l) && !x.l.box && alike(x.l, best.l))?.l : null;
  const { cands, many } = weigh(f, dressed ?? best?.l ?? null);
  let main: string | null = null;
  let trustColor = colorTrust(cands[0], many, cands);
  if (cands[0]?.own) main = cands[0].hex;
  // A company in black and white: its logo, its buttons and its first screen hold no color at all.
  const gray = !cands.some((c) => c.own || (c.used && (c.share ?? 0) >= SHARE_AT / 3)) && !!best && !colored(best.l) && !f.icon.some(([c, s]) => strong(c) && s >= 0.05);
  if (gray) {
    const dark = (p?.colors ?? []).filter((c) => !strong(c.hex) && lum(c.hex) < 0.05)[0]?.hex ?? best!.l.colors.find(([c]) => lum(c) < 0.05)?.[0] ?? null;
    const button = (p?.colors ?? []).some((c) => c.as === "button" && !strong(c.hex) && lum(c.hex) < 0.05);
    if (dark) {
      main = dark;
      trustColor = f.share ? (button ? 0.85 : 0.72) : button && !cands.length ? 0.7 : 0.5;
    }
  }
  const second = cands.find((c) => c.own && main && another(c.hex, main) && (c.used || c.inLogo >= 0.05 || c.inIcon >= 0.05 || (c.share ?? 0) >= 0.02)) ?? null;
  const colors: BrandColor[] = [];
  if (gray && main) colors.push({ hex: main, from: "logo" });
  for (const c of [...cands.filter((x) => x.own), ...cands.filter((x) => !x.own && x.score > 0)]) if (colors.length < COLORS_SHOWN && !colors.some((x) => apart(x.hex, c.hex) < 8)) colors.push({ hex: c.hex, from: c.from, ...(c.share !== undefined ? { share: c.share } : {}) });

  const sure = { logo: trustLogo >= SURE_AT, color: !!main && trustColor >= SURE_AT };
  const letters = lettersFor(p);
  const radius = p?.radius ?? null;
  const shape = { letters: lettersOf(FACE[letters.face].font), head: FACE[letters.face].font, body: letters.body, face: letters.face as string, corners: cornersOf(radius ?? PLAIN_LOOK.radius), radius: radius ?? PLAIN_LOOK.radius };
  const darks = darksOf(p, dressed ?? best?.l ?? null);
  // Not sure of the color: the page waits in the neutral one, with their letters and corners.
  const look: BrandLook = sure.color ? { ...dress({ main: main!, second: second?.hex, also: cands.filter((c) => c.own).slice(1, 6).map((c) => c.hex), darks }), ...shape, ...(darks.length ? { darks } : {}) } : { ...PLAIN_LOOK, ...shape };

  const ask: BrandAsk[] = [];
  if (!sure.logo) {
    const choices: BrandChoice[] = shown.map((l, i) => ({ label: shown.length > 1 ? `Logo ${i + 1}` : "Use this logo", pick: { logo: l.id }, src: l.src, ground: l.onLight || !l.onDark ? "light" : "dark" }));
    ask.push({ what: "logo", say: choices.length ? words.logo : words.noLogo, choices });
  }
  if (!sure.color) {
    const offer = colors.map((c) => c.hex);
    // Nothing colorful at all: the shade of their words or their ground, so there is always one to tap.
    for (const c of [best?.l.colors[0]?.[0], p?.text, p?.ground]) if (offer.length < 2 && c && con(c, WHITE) > 1.3 && !offer.some((x) => apart(x, c) < 8)) offer.push(c);
    const top = offer.slice(0, 4);
    const labels = named(top);
    ask.push({ what: "color", say: words.color, choices: top.map((hex, i) => ({ label: labels[i], hex, pick: { main: hex } })) });
  }
  const nothing = !sure.color && !sure.logo;
  const why = f.trouble === "blocked" ? `${f.domain} does not let Merlin read it.` : f.trouble === "empty" || nothing ? `${f.domain} shows too little of the brand to be sure.` : null;
  return {
    v: 1, domain: f.domain, name, source: sure.color || logo ? "site" : "plain", logo, logos, colors, ...(main ? { main } : {}), ...(second ? { second: second.hex } : {}),
    look, sure, trust: { logo: round(trustLogo), color: round(trustColor), second: second ? (second.inLogo || second.inIcon ? 0.9 : 0.6) : 0, letters: letters.trust, corners: radius === null ? 0.3 : 0.85 },
    ...(ask.length ? { ask } : {}), ...(why ? { why } : {}), at,
  };
}
const round = (n: number) => Math.round(n * 100) / 100;

/** An address that opens another is still the same company when their names agree ("getlarkfield.example" opens "larkfield.example"). */
export function sameCompany(asked: string, opened: string, p: PageRead | null): boolean {
  const [a, b] = [asked, opened].map((d) => plain(d.split(".")[0]));
  if (a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b))) return true;
  return !!p?.name && carries(p.name, [a]);
}
