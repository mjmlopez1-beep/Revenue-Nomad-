/**
 * A company's brand read from its website, step by step (server only). What reaches the network comes in as BrandIo
 * (./site.ts gives the real one), so a test and the app run the very same steps.
 *
 *   1. Our own read of the public home page: its markup, its style sheets, its logos and its tab icon.
 *   2. Not sure of the logo or the color after that: a second look (./second.ts), which is paid for and so is asked for only
 *      when it is needed, may go out, and was not paid for lately.
 *   3. ./judge.ts says what is the company's own, how sure that is, and what to ask.
 *
 * A page is read in small pieces, with everyone else on the server let in between them, and may cost only so much (./fuel.ts):
 * past that it is one Merlin cannot read, which is an answer like any other, and is kept like one.
 */
import { registrable } from "../../about/fetch";
import { heavyPage } from "../../about/heavy";
import { importsOf, sheetOf, Sheets, Styles } from "./css";
import { meter, piece, TooMuch, type Meter } from "./fuel";
import { judge, type Facts, type FoundLogo, type Trouble } from "./judge";
import { find, parse, walk } from "./markup";
import { openPage, reading, SHEETS_MOST, type Lead, type PageRead } from "./page";
import { DRAWING_MS, DRAWING_STEPS, drawAny, drawSvg, flatsOf, iconColors, screenPixels, shareOf, type Drawn, type Pixels } from "./picture";
import { both, pageOfBranding } from "./second";
import { cleanSvg } from "./svg";
import type { BrandRead } from "./types";

export interface Second {
  /** The provider's "branding" answer, as it came. */
  branding: unknown;
  /** The address that opened there, and the page after its scripts ran. */
  url: string;
  html: string | null;
  /** A picture of the first screen. */
  shot: Uint8Array | null;
}
export interface BrandIo {
  home(domain: string): Promise<{ url: string; html: string } | { trouble: Trouble }>;
  css(url: string): Promise<string | null>;
  image(url: string): Promise<{ bytes: Uint8Array; type: string | null } | null>;
  /** The paid look. Null when it may not go out now, or did not answer. */
  second?(domain: string): Promise<Second | null>;
}
export interface SiteRead {
  read: BrandRead;
  /** The paid look was used. */
  paid: boolean;
  /** Why our own read of the page failed, when it did. */
  trouble: Trouble | null;
}

/** The most pictures drawn to find one logo. */
const PICTURES_MOST = 8;
/** All style sheets together, in letters: past this the rest says little and costs time. */
const CSS_MOST = 2_500_000;
/** What one page may cost: about four times the heaviest of 69 real ones, and a clock for what no count sees. */
export const PAGE_STEPS = 30_000_000;
const PAGE_MS = 6_000;
/** How long a page is read before others on the server get their turn. */
const TURN_MS = 12;

/* ---------- pictures ---------- */

/** A picture written in the page as data. */
export function dataPicture(src: string): { bytes: Uint8Array; type: string | null } | null {
  const m = /^data:(image\/[a-z0-9.+-]+)?((?:;[^,;]*)*),([\s\S]*)$/i.exec(src);
  if (!m) return null;
  const type = (m[1] ?? "").toLowerCase() || null;
  try {
    if (/;base64/i.test(m[2])) return { bytes: Buffer.from(m[3].replace(/\s+/g, ""), "base64"), type };
    let t = m[3];
    try {
      t = decodeURIComponent(t);
    } catch {
      /* written as it is, percent signs and all */
    }
    return { bytes: Buffer.from(t, "utf8"), type };
  } catch {
    return null;
  }
}
type Picture = Drawn & { text?: boolean };
/** One drawing of a file that holds many ("/icons.svg#logo"). */
async function fromSprite(file: string, id: string): Promise<Picture | null> {
  const s = piece(meter(DRAWING_STEPS, DRAWING_MS), () => {
    const root = parse(file);
    const at = new Map<string, ReturnType<typeof find>>();
    const css: string[] = [];
    for (const e of walk(root)) {
      if (e.at.id && !at.has(e.at.id)) at.set(e.at.id, e);
      if (e.tag === "style") css.push(e.kids.filter((k): k is string => typeof k === "string").join(""));
    }
    const el = at.get(id);
    if (!el || !/^(symbol|svg)$/.test(el.tag)) return null;
    return cleanSvg(el, { styles: new Styles(sheetOf(css)), outside: (x) => at.get(x) ?? null });
  });
  return s ? drawSvg(s) : null;
}
/** The file a picture service draws from ("/_next/image?url=%2Flogo.svg&w=384"), for a site that keeps readers out of the service. */
function original(src: string): string | null {
  const inner = /[?&](?:url|src|image)=([^&]+)/i.exec(src)?.[1];
  if (!inner) return null;
  try {
    const to = new URL(decodeURIComponent(inner), src);
    return /^https?:$/.test(to.protocol) ? to.href : null;
  } catch {
    return null;
  }
}
async function drawLead(l: Lead, io: BrandIo): Promise<Picture | null> {
  if (l.svg) return drawSvg(l.svg);
  if (!l.src) return null;
  if (/^data:/i.test(l.src)) {
    const d = dataPicture(l.src);
    return d ? drawAny(d.bytes, d.type) : null;
  }
  const [file, id] = l.src.split("#");
  const plain = original(file);
  const f = (await io.image(file)) ?? (plain ? await io.image(plain) : null);
  if (!f) return null;
  if (id && f.type === "image/svg+xml") {
    const one = await fromSprite(Buffer.from(f.bytes).toString("utf8"), id);
    if (one) return one;
  }
  return drawAny(f.bytes, f.type);
}
/** Which leads to draw first: the reasons a picture is a logo, before it is seen. */
const promise = (l: Lead) => (l.home ? 8 : 0) + (l.named ? 5 : 0) + (l.org ? 4 : 0) + (l.header ? 2 : 0) + (l.logoish ? 2 : 0) - (l.icon ? 7 : 0) - (l.other ? 9 : 0) - l.order / 1000;

/* ---------- the steps ---------- */

/** Everyone else's turn. */
const turn = () => new Promise<void>((done) => setImmediate(done));
/** One page at a time is held open: reading is one thread's work, so two at once are no faster and twice the room. */
let line: Promise<unknown> = Promise.resolve();
const alone = <T>(run: () => Promise<T>): Promise<T> => {
  const mine = line.then(run, run);
  line = mine.catch(() => null);
  return mine;
};

const TROUBLE: Record<string, Trouble> = { "parked domain": "parked", "bot challenge": "blocked", "access denied": "blocked", "login wall": "blocked", "cookie wall": "blocked", "not found": "not found", "account suspended": "not found", "placeholder page": "empty", "server default page": "empty", maintenance: "away" };
/** A page that is a wall or an error holds somebody else's logo. A cookie notice or an empty page is still the company's own. */
const NOT_THEIRS = /parked|challenge|denied|login|not found|suspended|server default/;

export interface ReadOpts {
  /** Take the second look even when the first was sure (the member asked to read the site again). */
  always?: boolean;
  /** Told of our own read's verdict as soon as it is known, while the second look goes on. */
  first?: (r: BrandRead) => void;
}
export async function readSite(domain: string, io: BrandIo, at: string, o: ReadOpts = {}): Promise<SiteRead> {
  const drawn = new Map<string, Promise<Picture | null>>();
  const picture = (l: Lead) => {
    const k = l.src ?? l.svg!.svg;
    let p = drawn.get(k);
    if (!p) drawn.set(k, (p = drawLead(l, io).catch(() => null)));
    return p;
  };
  const icons = new Map<string, Promise<[string, number][]>>();
  const iconAt = (u: string) => {
    let p = icons.get(u);
    if (!p) {
      const got = /^data:/i.test(u) ? Promise.resolve(dataPicture(u)) : io.image(u);
      icons.set(u, (p = got.then((f) => (f ? iconColors(f.bytes, f.type) : [])).catch(() => [])));
    }
    return p;
  };

  /** Everything found, as the judge wants it. */
  async function facts(page: PageRead | null, opened: string | null, trouble: Trouble | null, shot: Pixels | null): Promise<Facts> {
    const leads = [...(page?.leads ?? [])].sort((a, b) => promise(b) - promise(a)).slice(0, PICTURES_MOST);
    const [pics, tab] = await Promise.all([Promise.all(leads.map(picture)), iconFrom(page)]);
    const logos = leads.flatMap((l, i): FoundLogo[] => {
      const d = pics[i];
      if (!d) return [];
      const { src: _s, svg: _v, ...why } = l;
      return [{ ...why, ...d }];
    });
    // The best reason on the page led to a file that would not open: what did open is second best.
    const top = leads.findIndex((l) => l.home && !l.icon && !l.other && (l.named || l.logoish || l.header));
    const lost = top >= 0 && !pics[top] && !leads.some((l, i) => pics[i] && l.home && !l.icon && !l.other && (l.named || l.logoish));
    return { domain, opened, page, logos, ...(lost ? { lost } : {}), icon: tab, share: shot ? (hex) => shareOf(shot, hex) : null, ...(shot ? { screen: flatsOf(shot) } : {}), trouble };
  }
  async function iconFrom(page: PageRead | null): Promise<[string, number][]> {
    if (!page) return [];
    const root = new URL("/favicon.ico", page.url).href;
    // The first two it names, then the address every browser asks for.
    for (const u of [...new Set([...page.icons.slice(0, 2), root])]) {
      const c = await iconAt(u);
      if (c.length) return c;
    }
    return [];
  }
  type Css = { text: string; base?: string };
  const sheetsOf = async (open: ReturnType<typeof openPage>, m: Meter): Promise<Css[]> => {
    const file = async (href: string): Promise<Css[]> => {
      const text = await io.css(href).catch(() => null);
      return text ? [{ text, base: href }] : [];
    };
    let more = SHEETS_MOST;
    // A sheet may start by naming others, which come before it. One step down: a sheet of sheets of sheets is nobody's.
    const withNamed = async (own: Css[], base: string): Promise<Css[]> => {
      const named = own.length ? piece(m, () => own.flatMap((s) => importsOf(s.text, base))).slice(0, more) : [];
      more -= named.length;
      return [...(await Promise.all(named.map(file))).flat(), ...own];
    };
    const all = await Promise.all(open.sheets.map(async (s) => ("text" in s ? withNamed([{ text: s.text }], open.from.href) : withNamed(await file(s.href), s.href))));
    let left = CSS_MOST;
    return all.flat().filter((s) => s.text.length <= left && ((left -= s.text.length), true));
  };

  /** A page, or null when reading it costs more than one page may. */
  const pageFrom = async (html: string, url: string): Promise<PageRead | null> => {
    const m = meter(PAGE_STEPS, PAGE_MS);
    try {
      const open = piece(m, () => openPage(html, url));
      const css = await sheetsOf(open, m);
      return await alone(async () => {
        const sheets = new Sheets();
        for (const s of css) {
          await turn();
          piece(m, () => sheets.add(s.text, s.base));
        }
        await turn();
        const steps = piece(m, () => reading(open, sheets.done(), domain, html));
        for (;;) {
          const s = piece(m, () => {
            const till = performance.now() + TURN_MS;
            for (;;) {
              const one = steps.next();
              if (one.done || performance.now() > till) return one;
            }
          });
          if (s.done) return s.value;
          await turn();
        }
      });
    } catch (e) {
      if (e instanceof TooMuch) return null;
      throw e;
    }
  };

  const home = await io.home(domain).catch(() => ({ trouble: "no answer" as Trouble }));
  let page: PageRead | null = null;
  let opened: string | null = null;
  let trouble: Trouble | null = null;
  if ("trouble" in home) trouble = home.trouble;
  else {
    opened = registrable(new URL(home.url).hostname);
    page = await pageFrom(home.html, home.url);
    trouble = !page ? "heavy" : page.junk ? TROUBLE[page.junk] ?? "blocked" : page.thin ? "empty" : null;
    if (page?.junk && NOT_THEIRS.test(page.junk)) page = null;
  }
  const first = judge(await facts(page, opened, trouble, null), at);
  const sure = first.sure.logo && first.sure.color;
  // A site that is gone, parked, down for maintenance or somebody else's now: a second look would only find the same.
  const hopeless = trouble === "off" || trouble === "not found" || trouble === "parked" || trouble === "away" || !!first.ask?.some((a) => a.what === "company" && a.choices.length);
  if ((sure && !o.always) || hopeless || !io.second) return { read: first, paid: false, trouble };
  o.first?.(first);

  const more = await io.second(domain).catch(() => null);
  if (!more) return { read: first, paid: false, trouble };
  let there: URL;
  try {
    there = new URL(more.url);
  } catch {
    return { read: first, paid: true, trouble };
  }
  let seen: PageRead = pageOfBranding(more.branding, there.href, domain);
  if (more.html && !heavyPage(more.html)) {
    const p = await pageFrom(more.html, there.href);
    // A wall is told by the page that came, not by what was said of its brand.
    if (p) seen = { ...both(p, seen), junk: p.junk ?? seen.junk };
  }
  const wall = !!seen.junk && NOT_THEIRS.test(seen.junk);
  const merged = wall ? page : page && opened === registrable(there.hostname) ? both(page, seen) : seen;
  const shot = more.shot && !wall ? await screenPixels(more.shot) : null;
  const f = await facts(merged, wall ? opened : registrable(there.hostname), wall ? trouble ?? "blocked" : null, shot);
  return { read: judge(f, at), paid: true, trouble };
}
