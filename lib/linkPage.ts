/**
 * The small pages an email's link opens without sign-in (unsubscribe, turn an alert off, don't email me
 * again): Merlin's frame, one card, one thing to do. Server-drawn HTML with no script, so it works in any
 * mail app's browser, at phone width first.
 *
 * A link opened by GET never changes anything: mail scanners and link previews open every link in an
 * email. GET draws confirmPage (one big button, a form that POSTs back to the same address with
 * do=confirm); only a POST acts.
 */
import { readdirSync } from "fs";
import path from "path";

/**
 * The app's own typeface for these pages. The build gives the font file a hashed name, so it is
 * looked up once. Without it (no build output next to the server) the page falls back to the
 * system face, the same one the email uses.
 */
let fontFace: string | null = null;
export function appFont(): string {
  if (fontFace !== null) return fontFace;
  fontFace = "";
  try {
    const file = readdirSync(path.join(process.cwd(), ".next", "static", "media")).find((f) => /^schibsted-grotesk-latin-wght-normal\.[\w-]+\.woff2$/.test(f));
    if (file)
      fontFace = `@font-face{font-family:"Schibsted Grotesk Variable";font-style:normal;font-display:swap;font-weight:400 900;src:url(/_next/static/media/${file}) format("woff2-variations")}`;
  } catch {
    /* system fonts */
  }
  return fontFace;
}

/** The font asked for before the style names it, and with no word of this page: its address is the reader's own link, and some versions of Chrome repeat it for a font named in a page's own style. */
const fontFirst = () => ((src) => (src ? `<link rel="preload" href="${src}" as="font" type="font/woff2" crossorigin referrerpolicy="no-referrer">` : ""))(/url\(([^)]+)\)/.exec(appFont())?.[1]);

export const LINK_PAGE_CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#FAFAF7;color:#28322D;font-family:"Schibsted Grotesk Variable",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:16px;line-height:24px;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
.top{display:flex;align-items:center;height:56px;padding:0 24px;background:#073F2F}
.brand{display:inline-flex;align-items:center;gap:12px;min-height:44px;border-radius:8px;color:#fff;text-decoration:none}
.brand img{display:block;height:28px;width:auto}
.brand span{padding:2px 0 0 12px;border-left:1px solid rgba(255,255,255,.24);font-size:13.5px;line-height:20px;font-weight:500;color:rgba(255,255,255,.78);white-space:nowrap}
main{max-width:480px;margin:64px auto 0;padding:0 16px 32px}
.card{padding:32px;background:#fff;border:1px solid #E2E6E3;border-radius:10px}
.done{display:flex;align-items:center;justify-content:center;width:40px;height:40px;margin:0 0 16px;border-radius:50%;background:#2EE59D;color:#073F2F}
h1{margin:0 0 8px;color:#0A1A13;font-size:28px;line-height:34px;font-weight:800;letter-spacing:-.025em;text-wrap:balance;overflow-wrap:anywhere}
p{margin:0}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin-top:24px;padding:0 16px;border:0;border-radius:8px;background:#073F2F;color:#fff;font:inherit;font-size:15px;font-weight:700;text-decoration:none;cursor:pointer;transition:background-color .15s ease}
.btn:hover{background:#0E5640}
.btn:active{background:#052E22}
.btn-ghost{background:#fff;color:#073F2F;box-shadow:inset 0 0 0 1.5px #C9D2CD}
.btn-ghost:hover{background:#F2F5F3}
.btn-ghost:active{background:#E8EDEA}
.acts{display:flex;flex-wrap:wrap;gap:12px;margin-top:24px}
.acts form{margin:0}
.acts .btn{margin-top:0}
.confirm{margin:24px 0 0}
.btn-big{width:100%;min-height:56px;margin-top:0;padding:0 20px;border-radius:10px;font-size:18px;line-height:24px}
.sub{margin:8px 0 0;color:#5B6661;font-size:15px;line-height:22px}
.keep{margin:16px 0 0;color:#5B6661;font-size:15px;line-height:22px;text-align:center}
.foot a{color:#073F2F;font-weight:600}
a:focus-visible,button:focus-visible{outline:2px solid #2EE59D;outline-offset:2px}
.foot{margin:16px 0 0;color:#5B6661;font-size:13px;line-height:20px}
@media (max-width:480px){.top{padding:0 16px}main{margin-top:24px}.card{padding:24px}h1{font-size:26px;line-height:32px}.btn{width:100%;min-height:48px;font-size:16px}.btn-big{min-height:56px;font-size:18px}.acts{flex-direction:column}.acts form{width:100%}}
@media (max-width:359px){.brand span{display:none}}
@media (prefers-reduced-motion:reduce){.btn{transition:none}}
`.replace(/\n/g, "");

export const LINK_PAGE_CHECK =
  '<div class="done" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg></div>';

export const escHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const LINK_PAGE_FOOT = "Merlin is a data exchange for fractional operators, from Revenue Nomad.";

/** The frame: Merlin's bar, one card (`card` is HTML), a line under it (`foot` is HTML). */
export const linkPageHtml = (title: string, card: string, foot: string = LINK_PAGE_FOOT) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Merlin</title>${fontFirst()}<style>${appFont()}${LINK_PAGE_CSS}</style></head>
<body>
<header class="top"><a class="brand" href="/" aria-label="Merlin by Revenue Nomad, home"><img src="/brand/merlin-lockup-on-dark.png" alt="Merlin by Revenue Nomad" width="122" height="36"></a></header>
<main>
<div class="card">
${card}
</div>
<p class="foot">${foot}</p>
</main>
</body></html>`;

/**
 * The page a plain GET of an email's link draws: the question, one big button, and what happens if it
 * isn't pressed. The button POSTs to `action` (the link's own address, signature and all) with do=confirm.
 * Nothing has changed when this page shows.
 */
export const confirmPageHtml = (x: { title: string; body: string; button: string; action: string; keep: string; foot?: string }) =>
  linkPageHtml(
    x.title,
    `<h1>${x.title}</h1>
<p>${x.body}</p>
<form class="confirm" method="post" action="${escHtml(x.action)}"><input type="hidden" name="do" value="confirm"><button type="submit" class="btn btn-big" data-confirm>${x.button}</button></form>
<p class="keep">${x.keep}</p>`,
    x.foot,
  );
