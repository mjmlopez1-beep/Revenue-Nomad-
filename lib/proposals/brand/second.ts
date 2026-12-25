/**
 * The second look at a website (Firecrawl's "branding" answer), made into the same facts our own reader gives (./page.ts), so
 * one judge weighs both (./judge.ts). Pure. A real browser opened the page there, so it knows what was really painted: the
 * button's color, the letters of the main heading, a logo a script draws. What it calls "the logo" is only one more lead:
 * on real sites it named a customer's logo, a partner's, or the tab icon as often as one time in five.
 */
import { cssColor, lengthOf } from "./css";
import { carries, callsOf, fileOf, isHome, isStock, lessName, NOT_LOGO, OTHERS, type Lead, type Letter, type PageRead, type Ui } from "./page";
import { apart, lum } from "./color";

/** The name of a wall or an error page, not of a company. */
const WALL = /^(just a moment|attention required|access (is )?denied|verify(ing)? (that )?you|are you (a )?(human|robot)|security check|checking your browser|forbidden|403|404|page not found|error\b)/i;

type Rec = Record<string, unknown>;
const obj = (x: unknown): Rec => (x && typeof x === "object" && !Array.isArray(x) ? (x as Rec) : {});
const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);

/** Its answer as a page read. `url` is the address that opened there. */
export function pageOfBranding(raw: unknown, url: string, domain: string): PageRead {
  const b = obj(raw);
  const at = new URL(url);
  const name = str(b.brandName);
  const junk = WALL.test(name ?? "") ? "bot challenge" : null;
  const short = name && !junk && name.length <= 40 && !/[|:]/.test(name) ? name : null;
  const calls = [...new Set([...callsOf(domain, [short]), ...callsOf(at.hostname, [])])];

  const images = obj(b.images);
  const less = lessName(calls);
  const leads: Lead[] = [];
  const add = (src: string | null, alt: string | null, href: string | null, kind: string | null, order: number) => {
    if (!src || leads.length >= 12 || leads.some((l) => l.src === src)) return;
    let whole: string;
    try {
      whole = /^data:image\//i.test(src) ? src : new URL(src, at).href;
    } catch {
      return;
    }
    const file = fileOf(whole);
    const words = `${alt ?? ""} ${file}`;
    const home = isHome(href ?? undefined, at);
    const says = carries(alt ?? "", calls) || carries(file, calls);
    const other = OTHERS.test(less(words)) && !(home && says);
    const named = says && !other;
    const icon = kind === "icon" || /favicon|touch-?icon/i.test(whole) || (NOT_LOGO.test(less(file.replace(/logo[-_ ]?icon|icon[-_ ]?logo/gi, ""))) && !home && !(/logo/i.test(file) && carries(file, calls)));
    // A link elsewhere is somebody else's logo, unless it carries the name.
    if (href && !home && !named) return;
    leads.push({ src: whole, home, named, org: false, header: false, logoish: /logo|brand|wordmark/i.test(words) || (kind === "logo" && (named || order === 400)), icon, other, order, ...(alt ? { words: alt.slice(0, 160) } : {}) });
  };
  const list = Array.isArray(b.logos) ? b.logos.map(obj) : [];
  list.slice(0, 24).forEach((l, i) => add(str(l.url), str(l.alt), str(l.href), str(l.type), 400 + i));
  add(str(images.logo) ?? str(b.logo), str(images.logoAlt), str(images.logoHref), null, 440);

  const c = obj(b.colors);
  const parts = obj(b.components);
  const button = obj(parts.buttonPrimary);
  const colors: Ui[] = [];
  const note = (v: unknown, as: Ui["as"]) => {
    const x = cssColor(str(v) ?? undefined);
    if (x && x.a > 0.9 && !colors.some((y) => apart(y.hex, x.hex) < 3.5)) colors.push({ hex: x.hex, as, ...(isStock(x.hex) ? { stock: true } : {}) });
  };
  note(button.background, "button");
  note(c.primary, "primary");
  note(c.accent, "accent");
  note(obj(parts.buttonSecondary).background, "secondary");
  note(c.secondary, "secondary");
  note(c.link, "link");
  const text = cssColor(str(c.textPrimary) ?? undefined);
  const ground = cssColor(str(c.background) ?? undefined);

  const type = obj(b.typography);
  const stacks = obj(type.fontStacks);
  const sizes = obj(type.fontSizes);
  const families = obj(type.fontFamilies);
  const stack = (k: string, one: string): string | null => {
    const s = stacks[k];
    const t = Array.isArray(s) ? s.filter((x): x is string => typeof x === "string").slice(0, 8).join(", ") : str(s);
    return t || str(families[one]);
  };
  const letter = (size: unknown): Letter | null => {
    const font = stack("heading", "heading");
    return font ? { font, size: lengthOf(str(size) ?? "") } : null;
  };
  const r = str(button.borderRadius) ?? str(obj(b.spacing).borderRadius);
  const px = r ? (/%/.test(r) ? (parseFloat(r) >= 25 ? 99 : 8) : lengthOf(r.split(/[\s/]+/)[0])) : null;
  const icon = str(images.favicon);
  return {
    url, name: short, says: name && !junk ? [name.slice(0, 160)] : [], calls, wordmark: false, leads, icons: icon ? [icon] : [], colors,
    text: text?.hex ?? null, ground: ground?.hex ?? null,
    head: letter(sizes.h1), sub: letter(sizes.h2), body: stack("body", "primary"),
    radius: px === null ? null : Math.max(0, Math.min(99, Math.round(px))), junk, thin: false,
  };
}

/** Two reads of one site as one. `seen` was painted by a browser, so its button, its letters and its corners come first. */
export function both(own: PageRead | null, seen: PageRead): PageRead {
  if (!own) return seen;
  const leads: Lead[] = own.leads.map((l) => ({ ...l }));
  for (const l of seen.leads) {
    const file = l.src ? fileOf(l.src) : "";
    const was = leads.find((x) => !!x.src && !!l.src && (x.src === l.src || (file.length > 3 && fileOf(x.src) === file)));
    if (was) {
      (was.home ||= l.home), (was.named ||= l.named), (was.org ||= l.org), (was.header ||= l.header), (was.logoish ||= l.logoish);
      was.words ??= l.words;
      was.other = (was.other || l.other) && !(was.home && (was.header || was.named));
    } else leads.push(l);
  }
  const colors: Ui[] = [];
  const put = (c: Ui) => {
    if (!colors.some((x) => apart(x.hex, c.hex) < 3.5)) colors.push(c);
  };
  // The painted button, then what the style sheet calls the main color, then the rest of both.
  for (const c of seen.colors) if (c.as === "button" && !(lum(c.hex) > 0.93)) put(c);
  own.colors.forEach(put);
  seen.colors.forEach(put);
  const sized = (l: Letter | null) => !!l && l.size !== null;
  return {
    ...own,
    name: own.name ?? seen.name,
    says: [...new Set([...own.says, ...seen.says])].slice(0, 8),
    calls: [...new Set([...own.calls, ...seen.calls])],
    wordmark: own.wordmark || seen.wordmark,
    leads: leads.slice(0, 18),
    icons: [...new Set([...own.icons, ...seen.icons])].slice(0, 6),
    colors: colors.slice(0, 24),
    text: seen.text ?? own.text,
    ground: seen.ground ?? own.ground,
    head: sized(seen.head) ? seen.head : own.head ?? seen.head,
    sub: sized(seen.sub) ? seen.sub : own.sub ?? seen.sub,
    body: seen.body ?? own.body,
    radius: seen.radius ?? own.radius,
    junk: seen.junk,
    thin: own.thin && seen.thin,
  };
}
