/**
 * Made-up companies and their websites, for scripts/test-brand2.mts: whole pages with their style sheets, their logos drawn here
 * and their tab icons, one for each thing a real site does that is easy to get wrong. Every name is made up and every address
 * ends in .example. Nothing here reaches the network: ioOf() hands the files to the reader, serve() gives them out on loopback.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { BrandIo } from "@/lib/proposals/brand/read";
import type { Trouble } from "@/lib/proposals/brand/judge";

export interface File {
  body: string | Uint8Array;
  type: string;
  status?: number;
  location?: string;
  /** Answer this much later, in milliseconds. */
  late?: number;
}
export interface Site {
  domain: string;
  name: string;
  files: Record<string, File>;
}

/* ---------- drawn letters ---------- */

const O = "M0 55a25 25 0 1 0 50 0a25 25 0 1 0-50 0";
/** Letters drawn with a round pen, small ones 50 high on a line at 80: a path and a width each. */
const PEN: Record<string, [string, number]> = {
  a: [`${O}M50 30V80`, 50], b: [`M0 5V80${O}`, 50], c: ["M43 37a25 25 0 1 0 0 36", 43], d: [`${O}M50 5V80`, 50], e: ["M0 55H50a25 25 0 1 0-7 18", 50],
  f: ["M26 5a14 14 0 0 0-15 14V80M0 32H24", 26], g: [`${O}M50 30V82a22 22 0 0 1-44 4`, 50], h: ["M0 5V80M0 51a21 21 0 0 1 42 0V80", 42], i: ["M0 30V80M0 9v1", 0],
  j: ["M8 30V92a11 11 0 0 1-14 10M8 9v1", 8], k: ["M0 5V80M36 30L0 62M13 51L38 80", 38], l: ["M0 5V80", 0], m: ["M0 30V80M0 48a18 18 0 0 1 36 0V80M36 48a18 18 0 0 1 36 0V80", 72],
  n: ["M0 30V80M0 51a21 21 0 0 1 42 0V80", 42], o: [O, 50], p: [`M0 30V104${O}`, 50], r: ["M0 30V80M0 50a20 20 0 0 1 24-19", 24], s: ["M30 38a15 12 0 0 0-29 6c2 14 29 8 30 23a16 13 0 0 1-32 4", 31],
  t: ["M11 12V66a14 14 0 0 0 15 14M0 32H25", 26], u: ["M0 30V59a21 21 0 0 0 42 0V30M42 59V80", 42], v: ["M0 30L21 80L42 30", 42], w: ["M0 30L17 80L34 36L51 80L68 30", 68], y: ["M0 30L21 78M42 30L14 102", 42], " ": ["", 14],
};
/** A word in those letters: its left edge, the top of its tall letters, its size (100 is as drawn), its color and the pen. */
export function word(text: string, x: number, y: number, size: number, color: string, pen = 13): { svg: string; w: number } {
  let at = 0;
  let d = "";
  for (const ch of text) {
    const [path, w] = PEN[ch];
    if (path) d += `<path d="${path}" transform="translate(${at} 0)"/>`;
    at += w + 17;
  }
  const k = size / 100;
  return { svg: `<g transform="translate(${x + 7 * k} ${y}) scale(${k})" fill="none" stroke="${color}" stroke-width="${pen}" stroke-linecap="round" stroke-linejoin="round">${d}</g>`, w: Math.ceil((at - 3) * k) };
}
/** A symbol 40 by 40 with a word beside it. */
export function logo(mark: string, text: string, color: string, extra = ""): string {
  const t = word(text, 52, 4, 34, color);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${52 + t.w + 4} 40" ${extra}>${mark}${t.svg}</svg>`;
}
/** The symbol alone. */
export const symbol = (mark: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${mark}</svg>`;

export const MARKS = {
  sun: (sky: string, sun: string) => `<circle cx="20" cy="24" r="8" fill="${sun}"/><path d="M20 6v5M7.500 11.500l3.600 3.600M32.500 11.500l-3.600 3.600M4 36H36" stroke="${sun}" stroke-width="3.200" stroke-linecap="round" fill="none"/><path d="M4 36H36" stroke="${sky}" stroke-width="3.200" stroke-linecap="round"/>`,
  leaf: (a: string, b: string) => `<path d="M4 36C4 16 16 4 36 4C36 24 24 36 4 36Z" fill="${a}"/><path d="M10 30L26 14" stroke="${b}" stroke-width="3" stroke-linecap="round"/>`,
  smile: (a: string, b: string) => `<rect width="40" height="40" rx="12" fill="${a}"/><path d="M10 18a10 10 0 0 0 20 0" stroke="${b}" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  bars: (a: string, b: string) => `<path d="M3 34L15 6H23L11 34ZM20 34L32 6H40L28 34Z" fill="${a}"/><path d="M0 38H40" stroke="${b}" stroke-width="3"/>`,
  waves: (a: string) => `<path d="M3 14c6-8 11-8 17 0s11 8 17 0M3 27c6-8 11-8 17 0s11 8 17 0" stroke="${a}" stroke-width="4.500" stroke-linecap="round" fill="none"/>`,
  four: (a: string, b: string, c: string, d: string) => `<rect width="18" height="18" fill="${a}"/><rect x="22" width="18" height="18" fill="${b}"/><rect y="22" width="18" height="18" fill="${c}"/><rect x="22" y="22" width="18" height="18" fill="${d}"/>`,
  ring: (a: string) => `<circle cx="20" cy="20" r="15" stroke="${a}" stroke-width="6" fill="none"/>`,
};

/* ---------- pages ---------- */

export const svg = (body: string): File => ({ body, type: "image/svg+xml" });
export const css = (body: string): File => ({ body, type: "text/css" });
export const html = (body: string, more: Partial<File> = {}): File => ({ body, type: "text/html; charset=utf-8", ...more });
const TEXT = "We work with people who want the job done once and done well. Tell us what you need, and one person looks after it from the first call to the last day. Most teams see a clear plan within a week and the first result within a month.";

interface PageIn {
  title: string;
  head?: string;
  /** What stands in the header where the logo goes. */
  logo: string;
  h1?: string;
  cta?: string;
  more?: string;
  body?: string;
}
export const page = (o: PageIn): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${o.title}</title><link rel="stylesheet" href="/site.css">${o.head ?? ""}</head>
<body${o.body ?? ""}><header class="site-header">${o.logo}<nav><a href="/services">Services</a><a href="/work">Our work</a><a href="/about">About</a><a href="/news">News</a><a href="/jobs">Jobs</a><a href="/contact">Contact</a><a class="btn" href="/contact">${o.cta ?? "Get a quote"}</a></nav></header>
<main><section class="hero"><h1>${o.h1 ?? "Work that holds up"}</h1><p>${TEXT}</p><a class="btn" href="/contact">${o.cta ?? "Get a quote"}</a></section>${o.more ?? ""}<section><h2>How we work</h2><p>${TEXT}</p></section></main>
<footer><p>${TEXT}</p></footer></body></html>`;
export const sheet = (o: { text?: string; ground?: string; head?: string; body?: string; size?: string; btn?: string; on?: string; radius?: string; more?: string }): string => `
body{margin:0;font-family:${o.body ?? '"Inter", sans-serif'};color:${o.text ?? "#1c2430"};background:${o.ground ?? "#ffffff"};font-size:17px}
h1,h2{font-family:${o.head ?? o.body ?? '"Inter", sans-serif'}}h1{font-size:${o.size ?? "56px"}}h2{font-size:32px}
.btn{display:inline-block;padding:12px 22px;background:${o.btn ?? "#1c2430"};color:${o.on ?? "#ffffff"};border-radius:${o.radius ?? "8px"}}${o.more ?? ""}`;
export const site = (domain: string, name: string, files: Record<string, File>): Site => ({ domain, name, files });
export const home = (inside: string, more = "") => `<a href="/" class="logo"${more}>${inside}</a>`;

/** A row of customers, each in a logo of its own, as a home page has it. */
const CUSTOMERS = `<section class="customers"><h2>Teams we work with</h2><div class="logo-row">${["Birchwell Software", "Kestrel Bio", "Dunmere Freight"].map((n) => `<a href="/"><img src="/customers/${n.split(" ")[0].toLowerCase()}.svg" alt="${n}"></a>`).join("")}</div></section>`;
const customers = { "/customers/birchwell.svg": svg(logo(MARKS.ring("#d81e5b"), "birchwell", "#d81e5b")), "/customers/kestrel.svg": svg(logo(MARKS.ring("#7a1fa2"), "kestrel", "#7a1fa2")), "/customers/dunmere.svg": svg(logo(MARKS.ring("#b3261e"), "dunmere", "#b3261e")) };

const NAVY = "#0f2438";
const SUN = "#f2a52e";
export const MADE = {
  /** Plain and good: the logo file in the link home, its colors named in the style sheet. Customers' logos link home too. */
  larkfield: site("larkfield.example", "Larkfield Energy", {
    "/": html(page({ title: "Larkfield Energy | Solar for homes and shops", head: '<link rel="icon" type="image/svg+xml" href="/icon.svg"><meta property="og:site_name" content="Larkfield Energy">', logo: home('<img src="/larkfield-logo.svg" alt="Larkfield Energy">'), h1: "Sun on your roof by spring", more: CUSTOMERS })),
    "/site.css": css(`:root{--brand-primary:${NAVY};--accent:${SUN}}${sheet({ text: "#17212b", btn: "var(--accent)", on: NAVY, head: '"Poppins", sans-serif', radius: "12px", more: ".site-header{background:#fff}.hero{background:var(--brand-primary);color:#fff}" })}`),
    "/larkfield-logo.svg": svg(logo(MARKS.sun(NAVY, SUN), "larkfield", NAVY)),
    "/icon.svg": svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${NAVY}"/><circle cx="20" cy="20" r="10" fill="${SUN}"/></svg>`),
    ...customers,
  }),
  /** The logo drawn right in the page, in the page's own classes; letters with feet; round buttons. */
  norwood: site("norwood-dental.example", "Norwood Dental", {
    "/": html(page({ title: "Norwood Dental", logo: home(logo('<g class="lg-a"><rect width="40" height="40" rx="12"/></g><path class="lg-b" d="M10 18a10 10 0 0 0 20 0"/>', "norwood", "currentColor", 'class="logo-art" role="img" aria-label="Norwood Dental"')), h1: "A dentist you look forward to", cta: "Book a visit" })),
    "/site.css": css(`${sheet({ text: "#29343a", btn: "#0d7a72", head: '"Playfair Display", Georgia, serif', radius: "999px" })}.logo-art{color:#0d4f4b;width:210px}.lg-a rect{fill:#0d7a72}.lg-b{stroke:#ffffff;stroke-width:4;stroke-linecap:round;fill:none}`),
  }),
  /** Neon yellow, which no word reads on in white. */
  birchwell: site("birchwell.example", "Birchwell Software", {
    "/": html(page({ title: "Birchwell Software", logo: home('<img src="/brand/logo.svg" alt="Birchwell">'), cta: "Start free" })),
    "/site.css": css(sheet({ btn: "#e8ff2a", on: "#101214", head: '"Archivo Narrow", "Oswald", sans-serif', radius: "0" })),
    "/brand/logo.svg": svg(logo('<rect width="40" height="40" fill="#e8ff2a"/><path d="M12 8V32M12 22a8 8 0 1 0 16 0a8 8 0 1 0-16 0" stroke="#101214" stroke-width="4" fill="none"/>', "birchwell", "#101214")),
  }),
  /** Pale pink and plum: the plum is the color its words are in too, and the logo has it. */
  coppervale: site("coppervale.example", "Coppervale Health", {
    "/": html(page({ title: "Coppervale Health", logo: home('<img src="/logo.svg" alt="Coppervale Health logo">'), cta: "Book a call" })),
    "/site.css": css(sheet({ text: "#4a1d3f", btn: "#fbdce6", on: "#4a1d3f", head: '"DM Sans", sans-serif', radius: "24px" })),
    "/logo.svg": svg(logo(MARKS.leaf("#8e2f6f", "#fbdce6"), "coppervale", "#4a1d3f")),
  }),
  /** Brown and orange. */
  dunmere: site("dunmere.example", "Dunmere Freight", {
    "/": html(page({ title: "Dunmere Freight", logo: home('<img src="/assets/dunmere.svg" alt="">') })),
    "/site.css": css(sheet({ btn: "#6b3f1d", head: '"Work Sans", sans-serif', radius: "4px" })),
    "/assets/dunmere.svg": svg(logo(MARKS.bars("#6b3f1d", "#e07b1f"), "dunmere", "#6b3f1d")),
  }),
  /** Its header's logo is white, for a dark bar: on a light ground nothing of it shows. */
  harborline: site("harborline.example", "Harborline Data", {
    "/": html(page({ title: "Harborline Data", logo: home('<img src="/harborline-white.svg" alt="Harborline">'), cta: "Request a demo" })),
    "/site.css": css(sheet({ btn: "#1767d2", radius: "6px", more: ".site-header{background:#0a1a33;color:#fff}" })),
    "/harborline-white.svg": svg(logo(MARKS.waves("#ffffff"), "harborline", "#ffffff")),
  }),
  /** No picture anywhere: its name in plain letters in the link home. */
  juniper: site("juniperfield.example", "Juniper Field", {
    "/": html(page({ title: "Juniper Field", logo: home("Juniper Field"), cta: "Visit us" })),
    "/site.css": css(sheet({ btn: "#2f6f3e", head: '"Lora", serif' })),
  }),
  /** Four colors in the logo and black buttons: no one of them is the company's color. */
  kestrel: site("kestrelbio.example", "Kestrel Bio", {
    "/": html(page({ title: "Kestrel Bio", logo: home('<img src="/logo.svg" alt="Kestrel Bio">') })),
    "/site.css": css(sheet({ btn: "#111111" })),
    "/logo.svg": svg(logo(MARKS.four("#e23b2e", "#1f8f4d", "#2456c7", "#f3b11c"), "kestrel", "#111111")),
  }),
  /** All black, in white letters, with a white logo and no color at all. */
  millbrook: site("millbrook.example", "Millbrook AI", {
    "/": html(page({ title: "Millbrook AI", logo: home('<img src="/millbrook.svg" alt="Millbrook AI">') })),
    "/site.css": css(sheet({ text: "#ffffff", ground: "#000000", btn: "#ffffff", on: "#000000", head: '"Space Grotesk", sans-serif' })),
    "/millbrook.svg": svg(logo(MARKS.ring("#ffffff"), "millbrook", "#ffffff")),
  }),
  /** All white: black words, no logo, no color, a button nobody painted. */
  white: site("pinecrest.example", "Pinecrest Labs", {
    "/": html(page({ title: "Pinecrest Labs", logo: '<a href="/services" class="menu">Menu</a>' })),
    "/site.css": css(sheet({ btn: "#ffffff", on: "#000000", text: "#000000" })),
  }),
  /** One photo and nothing else that says who they are. */
  photo: site("alderbrook.example", "Alderbrook Labs", {
    "/": html(page({ title: "Alderbrook Labs", logo: '<div class="top"><img src="/team.jpg" alt="Our team at work"></div>' })),
    "/site.css": css(sheet({ btn: "#ffffff", on: "#222222" })),
  }),
  /** Only a cookie notice. */
  cookies: site("cookies.example", "Dunmere Freight", { "/": html('<!doctype html><title>Dunmere Freight</title><body><h2>We value your privacy</h2><p>This site uses cookies. Some cookies are needed. Accept all cookies, or set your preferences.</p><button style="background:#ff3366">Accept all</button></body>') }),
  parked: site("parked.example", "Pinecrest Labs", { "/": html('<!doctype html><title>parked.example</title><body><h1>parked.example</h1><p>This domain is for sale. Buy this domain today. The domain parked.example is parked free of charge.</p><a href="/" class="logo"><img src="/seller.svg" alt="logo"></a></body>'), "/seller.svg": svg(logo(MARKS.ring("#00aa55"), "names", "#00aa55")) }),
  /** The address opens another company, which carries its own brand. */
  moved: site("harborline-old.example", "Harborline Data", { "/": { body: "", type: "text/html", status: 301, location: "http://birchwell.example/" } }),
  gone: site("gone.example", "Kestrel Bio", { "/": html("<!doctype html><title>404 Not Found</title><h1>Not Found</h1>", { status: 404 }) }),
  /** A guard in front of the door. */
  guarded: site("guarded.example", "Birchwell Software", { "/": html('<!doctype html><title>Just a moment...</title><body><h1>Checking your browser before accessing guarded.example</h1><p>Enable JavaScript and cookies to continue</p><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></body>', { status: 403 }) }),
  /** robots.txt asks every reader to stay out. */
  shut: site("shut.example", "Coppervale Health", { "/robots.txt": { body: "User-agent: *\nDisallow: /\n", type: "text/plain" }, "/": html(page({ title: "Coppervale Health", logo: home('<img src="/logo.svg" alt="Coppervale Health">') })), "/site.css": css(sheet({})), "/logo.svg": svg(logo(MARKS.leaf("#8e2f6f", "#fbdce6"), "coppervale", "#4a1d3f")) }),
  /** The link home holds a house, and the menu button a drawing: neither is a logo. */
  icons: site("icons.example", "Juniper Field", {
    "/": html(page({ title: "Welcome", logo: `<a href="/" class="nav-home" aria-label="Home">${symbol('<path d="M4 20L20 6L36 20V36H4Z" fill="#cc2222"/>').replace("<svg", '<svg class="icon icon-home"')}</a><a href="#menu" class="logo">${symbol('<path d="M4 10H36M4 20H36M4 30H36" stroke="#cc2222" stroke-width="4"/>')}</a>` })),
    "/site.css": css(sheet({ btn: "#224488" })),
  }),
} satisfies Record<string, Site>;
export type Made = keyof typeof MADE;

/* ---------- giving them out ---------- */

/** A site's files, handed to the reader with no network. */
export function ioOf(s: Site, o: { all?: Site[]; second?: BrandIo["second"]; count?: { n: number } } = {}): BrandIo {
  const sites = new Map([s, ...Object.values(MADE), ...(o.all ?? [])].reverse().map((x) => [x.domain, x]));
  const get = (url: string): { f: File; url: string } | null => {
    for (let u = new URL(url), hop = 0; hop < 4; hop++) {
      if (o.count) o.count.n++;
      const f = sites.get(u.hostname)?.files[u.pathname];
      if (!f) return null;
      if (!f.location) return { f, url: u.href };
      u = new URL(f.location, u);
    }
    return null;
  };
  return {
    async home(domain) {
      const g = get(`http://${domain}/`);
      if (!g) return { trouble: "no answer" as Trouble };
      if (g.f.status === 403) return { trouble: "blocked" as Trouble };
      if ((g.f.status ?? 200) >= 400) return { trouble: "not found" as Trouble };
      return { url: g.url, html: String(g.f.body) };
    },
    async css(url) {
      const g = get(url);
      return g && /css/.test(g.f.type) ? String(g.f.body) : null;
    },
    async image(url) {
      const g = get(url);
      return g && /image/.test(g.f.type) ? { bytes: typeof g.f.body === "string" ? Buffer.from(g.f.body) : g.f.body, type: g.f.type } : null;
    },
    ...(o.second ? { second: o.second } : {}),
  };
}

export interface Served {
  port: number;
  /** Every address asked for, in order. */
  asked: string[];
  close: () => Promise<void>;
}
/** The same sites on loopback, by the name asked for. `port` 0 takes a free one. */
export function serve(sites: Site[] = Object.values(MADE), port = 0): Promise<Served> {
  const asked: string[] = [];
  const srv = http.createServer((req, res) => {
    const host = String(req.headers.host ?? "").replace(/:\d+$/, "").replace(/^www\./, "");
    const at = String(req.url ?? "/").split("?")[0];
    asked.push(`${host}${at}`);
    const f = sites.find((s) => s.domain === host)?.files[at];
    const send = () => {
      if (!f) return res.writeHead(404, { "content-type": "text/plain" }).end("not here");
      const to = f.location?.replace(/^http:\/\/([^/:]+)\//, `http://$1:${(srv.address() as AddressInfo).port}/`);
      res.writeHead(f.status ?? 200, { "content-type": f.type, ...(to ? { location: to } : {}) }).end(f.body);
    };
    if (f?.late) setTimeout(send, f.late);
    else send();
  });
  return new Promise((done) => srv.listen(port, "127.0.0.1", () => done({ port: (srv.address() as AddressInfo).port, asked, close: () => new Promise((ok) => (srv.closeAllConnections(), srv.close(() => ok()))) })));
}
