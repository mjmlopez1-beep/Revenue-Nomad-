/**
 * Every Merlin email's look: the pictures an email can carry, the frame, and its parts, in the brand
 * the app and the landing page wear (lib/mailTokens.ts). Crystal Ball's morning email
 * (lib/radar/format.ts) and every other email (sign-in, messages, invites, proposals, the plan, the
 * weekly email) are built from the same parts here, so they read as one family. Email clients don't
 * draw SVG and treat modern CSS unevenly, so:
 *
 *   - every picture is a PNG: the header strips, the heroes and the mark from the brand's garden
 *     (public/brand/skin), the signal icons from the Fractions kit (app/ui/fractions/icons.ts), made by
 *     scripts/make-email-art.mts into public/email/, served by the app, and linked by an absolute
 *     address on the site the email links to (RN_PUBLIC_URL). No photographs;
 *   - every picture has its width and height, alt text, and a solid colour painted in and behind
 *     it, so a dark mode that recolours the page never turns the art to mud;
 *   - layout is tables and inline styles; the <style> block only adds dark mode (Apple Mail,
 *     Outlook) and a phone's tighter gutters, and the email reads the same without it.
 *
 * The frame (mailShell): on the paper page, 600 wide, a compact evergreen bar with the lockup (the mark, then the
 * wordmark in live text; HEADER_ART stays for emails already sent), and joined under it the white sheet with the words
 * and one lime button with evergreen words, then the footer in small muted type on the page. Type: a 24/30 headline,
 * 16/24 words, 14/20 small print, 12/18 footer. The parts that say who and what without a picture: mailLabel (the
 * color label over a headline), mailPerson and mailPeople (initials, name, one line), mailChain (you, the person, the
 * decision maker), mailCompany (a lettered tile, its logo over it when one loads).
 *
 * Weights (palette PNGs): each hero about 9 KB, each header strip about 5 KB, each icon under 1 KB
 * at 2x, the lockup about 3 KB. `ART_VERSION` goes on every address, so a redrawn picture is
 * fetched fresh by mail apps that cache by address (Gmail's image proxy does).
 */
import { MAIL, MAIL_FACES, MAIL_TILES, escHtml, mailOrigin, oneLine } from "./mailTokens";
import { companyInitials, initials } from "./initials";

export const ART_VERSION = "3";
const DIR = "/email/crystal-ball";

/** One picture: where it is under public/, the size it shows at in the email (its file is 2x), and its alt text. */
export interface MailArt {
  path: string;
  width: number;
  height: number;
  alt: string;
  /** The colour painted behind it, also what shows when images are off. */
  bg: string;
}

export const HERO_ART = {
  morning: { path: `${DIR}/hero-morning@2x.png`, width: 600, height: 200, alt: "The garden's gold path climbing to the door", bg: MAIL.pine },
  quiet: { path: `${DIR}/hero-quiet@2x.png`, width: 600, height: 200, alt: "The garden's upper terrace and its door", bg: MAIL.pine },
} satisfies Record<string, MailArt>;
export type HeroArt = keyof typeof HERO_ART;

/** The old lockup picture (kept on the server for emails already sent; new emails set the wordmark in text). */
export const LOCKUP_ART: MailArt = { path: `${DIR}/merlin@2x.png`, width: 96, height: 28, alt: "Merlin", bg: MAIL.pine };
/** The brand's mark (public/brand/skin/mark-on-dark.svg) in bone on evergreen, beside the wordmark: a cell background, never an <img>. */
export const MARK_ART: MailArt = { path: "/email/brand/mark@2x.png", width: 24, height: 24, alt: "", bg: MAIL.pine };

/**
 * The header strip of every email but Crystal Ball's: a view of the brand's garden, one a kind of
 * email, 600 by 120. Decoration under the wordmark, so its alt text is empty.
 */
export type HeaderArt = "door" | "letter" | "proposal" | "signed" | "plan" | "week";
export const HEADER_ART_KINDS: HeaderArt[] = ["door", "letter", "proposal", "signed", "plan", "week"];
export const headerArt = (kind: HeaderArt): MailArt => ({ path: `/email/header/${kind}@2x.png`, width: 600, height: 120, alt: "", bg: MAIL.pine });

/** The icons (app/ui/fractions/icons.ts IconKind), each a 48-unit tile, shown at 40 (2x file); the 3x file is for Slack and the app. */
export type IconArt = "hired" | "role" | "ended" | "rehire" | "tenure" | "arrival" | "departure" | "gap" | "funding" | "team" | "growing" | "new" | "still";
/** Each icon's field colour (app/ui/fractions/icons.ts BRAND_HEX): behind the image, and the tile that shows when images are off. */
const ICON_BG: Record<IconArt, string> = {
  hired: "#B9C7BF",
  role: "#B9C7BF",
  ended: "#B9C7BF",
  rehire: "#B9C7BF",
  tenure: "#B9C7BF",
  arrival: "#F3EFE6",
  departure: "#F3EFE6",
  gap: "#F3EFE6",
  funding: MAIL.pine,
  team: MAIL.pine,
  growing: MAIL.pine,
  new: "#F3EFE6",
  still: MAIL.pine,
};
/** An icon is decoration beside its label (the label says what it means), so its alt text is empty. */
export const iconArt = (kind: IconArt, size = 40, scale: 2 | 3 = 2): MailArt => ({ path: `${DIR}/icon-${kind}@${scale}x.png`, width: size, height: size, alt: "", bg: ICON_BG[kind] });

/** A picture's absolute address on `origin`, or "" without one (the email then leaves the picture out). */
export const artUrl = (origin: string, a: Pick<MailArt, "path">) => (origin ? `${origin}${a.path}?v=${ART_VERSION}` : "");

/**
 * An <img> for email: absolute src, width and height, alt text set in the email's face and in a
 * colour that reads on `bg` with images off, display block, no border. `fluid`: scales down with
 * its column (the hero), else fixed. "" when there is no site to load it from.
 */
export function mailImg(origin: string, a: MailArt, o: { fluid?: boolean; altColor?: string; altSize?: number; cls?: string; style?: string } = {}): string {
  const src = artUrl(origin, a);
  if (!src) return "";
  const size = o.fluid ? `width:100%;max-width:${a.width}px;height:auto` : `width:${a.width}px;height:${a.height}px`;
  return `<img src="${escHtml(src)}" width="${a.width}" height="${a.height}" alt="${escHtml(a.alt)}"${o.cls ? ` class="${o.cls}"` : ""} style="display:block;${size};border:0;outline:none;text-decoration:none;background-color:${a.bg};font-family:${MAIL.font};font-size:${o.altSize ?? 14}px;line-height:20px;font-weight:700;color:${o.altColor ?? "#FFFFFF"};${o.style ?? ""}">`;
}

/**
 * The wordmark, in text only: "merlin" in the serif and in bone, lower case as the app's sidebar sets it
 * (.m-brand). No picture at all (owner 2026-12-08: with images blocked the header was a big empty dark
 * block), so it reads the same with images on, off, loading or blocked. `origin` is kept for the callers
 * that pass it; nothing is loaded from it.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function mailWordmark(_origin = ""): string {
  return `<span style="font-family:${MAIL.serif};font-size:26px;line-height:28px;font-weight:400;letter-spacing:-0.01em;text-transform:lowercase;color:${MAIL.bone};text-decoration:none">merlin</span>`;
}

/**
 * The lockup: the brand's mark (public/brand/skin/mark-on-dark.svg, as the app's sidebar has it) beside the wordmark.
 * The mark is a 24 pixel cell background, never an <img>: with images blocked it is a small piece of the same
 * evergreen bar, and Outlook on Windows, which draws no cell backgrounds, is given the name alone.
 */
export function mailLockup(origin = ""): string {
  const src = artUrl(origin, MARK_ART);
  if (!src) return mailWordmark(origin);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><!--[if !mso]><!--><td class="cb-mark" width="${MARK_ART.width}" height="${MARK_ART.height}" style="width:${MARK_ART.width}px;height:${MARK_ART.height}px;font-size:0;line-height:0;background:url('${escHtml(src)}') center / 24px 24px no-repeat">&nbsp;</td><td width="10" style="width:10px;font-size:0;line-height:0">&nbsp;</td><!--<![endif]--><td valign="middle" style="line-height:28px">${mailWordmark(origin)}</td></tr></table>`;
}

/**
 * A banner (a header strip or a hero) as the background of a cell of its own height, not an <img>:
 * until it loads, or with images off, the cell is its solid colour, never a broken-image box with a
 * border. Decorative, so there is nothing to read. "" when there is no site to load it from.
 */
export function mailBanner(origin: string, a: MailArt, radius = ""): string {
  const src = artUrl(origin, a);
  if (!src) return "";
  const url = escHtml(src);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td height="${a.height}" bgcolor="${a.bg}" background="${url}" style="height:${a.height}px;background-color:${a.bg};background-image:url('${url}');background-repeat:no-repeat;background-position:center bottom;background-size:cover;line-height:0;font-size:0;mso-line-height-rule:exactly;${radius ? `border-radius:${radius};` : ""}">&nbsp;</td></tr></table>`;
}

/** The site an email's pictures load from: the email's own link, else RN_PUBLIC_URL. */
export const artOrigin = (link?: string) => mailOrigin(link, typeof process !== "undefined" ? process.env.RN_PUBLIC_URL : undefined);

/**
 * Dark mode, for the mail apps that honour prefers-color-scheme (Apple Mail, Outlook on Mac and
 * phones) and Outlook.com's own (data-ogsc, data-ogsb). The evergreen header and the pictures keep
 * their colours: they are pictures on solid fields. Crystal Ball's markup is classed `cb-*` piece by
 * piece; the sheet of every other email (`cb-sheet`) turns dark evergreen as a whole, its words
 * bone, its links lime, its button still lime with evergreen words.
 */
const DARK = {
  page: "#08140F",
  card: "#10261F",
  quiet: "#0D1F19",
  callout: "#183329",
  line: "#26453A",
  ink: "#F3EFE6",
  body: "#D4DDD7",
  muted: "#93AB9F",
  label: "#C9F24D",
};
const dark = (p: string) => `
${p}.cb-page{background-color:${DARK.page}!important}
${p}.cb-card{background-color:${DARK.card}!important;border-color:${DARK.line}!important}
${p}.cb-quiet{background-color:${DARK.quiet}!important;border-color:${DARK.line}!important}
${p}.cb-line{border-color:${DARK.line}!important}
${p}.cb-ink{color:${DARK.ink}!important}
${p}.cb-body{color:${DARK.body}!important}
${p}.cb-muted,${p}.cb-muted a{color:${DARK.muted}!important}
${p}.cb-label{color:${DARK.label}!important}
${p}.cb-chip-med{background-color:#26453A!important;color:${DARK.ink}!important}
${p}.cb-btn{background-color:${MAIL.volt}!important}
${p}.cb-btn a{color:${MAIL.pine}!important}
${p}.cb-cta{background-color:${MAIL.volt}!important}
${p}.cb-cta a{color:${MAIL.pine}!important}
${p}.cb-sheet{background-color:${DARK.card}!important;border-color:${DARK.line}!important}
${p}.cb-sheet td,${p}.cb-sheet p,${p}.cb-sheet span,${p}.cb-sheet div{color:${DARK.body}!important;border-color:${DARK.line}!important}
${p}.cb-sheet table{border-color:${DARK.line}!important}
${p}.cb-sheet a{color:${DARK.label}!important}
${p}.cb-sheet .cb-ink,${p}.cb-sheet .cb-ink a{color:${DARK.ink}!important}
${p}.cb-sheet .cb-muted,${p}.cb-sheet .cb-muted a{color:${DARK.muted}!important}
${p}.cb-sheet .cb-callout{background-color:${DARK.callout}!important;color:${DARK.ink}!important}
${p}.cb-sheet .cb-ember{color:#F6DC9F!important}
${p}.cb-sheet .cb-tag{background-color:${DARK.line}!important;color:${DARK.ink}!important}
${p}.cb-sheet .cb-av{color:${MAIL.pine}!important}
${p}.cb-sheet .cb-you{background-color:${MAIL.volt}!important;color:${MAIL.pine}!important}
${p}.cb-sheet .cb-tile{color:#FFFFFF!important}
${p}.cb-sheet .cb-link{border-color:#F6DC9F!important}
${p}.cb-sheet .cb-cta{background-color:${MAIL.volt}!important;border-color:${MAIL.volt}!important}
${p}.cb-sheet .cb-cta a{color:${MAIL.pine}!important}
${p}.cb-sheet .cb-outline{border-color:${DARK.label}!important}
${p}.cb-sheet .cb-outline a{color:${DARK.label}!important}`;

const STYLE = `<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){${dark("")}
}
${dark("[data-ogsc] ")}
${dark("[data-ogsb] ")}
@media (max-width:480px){
.cb-gut{padding-left:16px!important;padding-right:16px!important}
.cb-outer{padding:0!important}
.cb-h1{font-size:24px!important;line-height:30px!important}
.cb-pad{padding:14px!important}
.cb-sheet-pad{padding:20px 16px 24px!important}
.cb-sheet{border-radius:0!important;border-left:0!important;border-right:0!important}
.cb-bar{border-radius:0!important}
.cb-wide{display:none!important}
.cb-btnw{width:100%!important}
.cb-cta a,.cb-outline a{display:block!important;text-align:center!important}
}
</style>`;

/**
 * The frame for an email with pictures: 600 wide on the page colour, down to 320, its `top` (the
 * hero rows, on evergreen) and `body` (rows) inside one table, then the footer lines. `top` and `body`
 * are <tr> rows; each footer line is HTML.
 */
export function artShell(o: { title: string; preheader: string; top: string; body: string; footer: string[]; footerTop?: number }): string {
  const small = `font-family:${MAIL.font};font-size:12px;line-height:18px;color:${MAIL.muted}`;
  const footer = o.footer
    .filter(Boolean)
    .map((line) => `<p class="cb-muted" style="margin:0 0 4px;${small}">${line}</p>`)
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escHtml(o.title)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings xmlns:o="urn:schemas-microsoft-com:office:office"><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
${STYLE}
</head>
<body class="cb-page" style="margin:0;padding:0;background-color:${MAIL.page}">
<div style="display:none;mso-hide:all;max-height:0;overflow:hidden;opacity:0;color:${MAIL.page};font-size:1px;line-height:1px">${escHtml(o.preheader)}${"&#8199;&#65279;&#847; ".repeat(40)}</div>
<table role="presentation" class="cb-page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${MAIL.page}" style="background-color:${MAIL.page}">
<tr><td align="center" class="cb-outer" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate">
${o.top}
${o.body}
<tr><td class="cb-gut" style="padding:${o.footerTop ?? 8}px 24px 32px">
${footer}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`.replace(/\n{2,}/g, "\n");
}

/* ---------- the parts every email is made of ---------- */

const F = MAIL.font;
/** Evergreen as a colour and as a one-colour background image: Gmail's apps recolour the first in dark mode, not the second. */
export const PINE_BG = `background-color:${MAIL.pine};background-image:linear-gradient(${MAIL.pine},${MAIL.pine})`;

/**
 * The header: one compact evergreen bar with the lockup, and an optional line on the right (a date). The words are
 * text on a solid colour, so with images blocked the bar reads the same (owner 2026-12-08: the garden strip was a big
 * empty dark block then). The garden pictures stay on the server for emails already sent. `art` is kept for the
 * callers that pass it.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function mailHeader(origin: string, _art?: HeaderArt, right = ""): string {
  return `<tr><td bgcolor="${MAIL.pine}" class="cb-gut cb-bar" style="padding:16px 28px;${PINE_BG};border-radius:14px 14px 0 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="line-height:28px">${mailLockup(origin)}</td>
${right ? `<td valign="middle" align="right" style="font-family:${F};font-size:13px;line-height:18px;color:${MAIL.onPine}">${right}</td>` : ""}
</tr></table>
</td></tr>`;
}

/**
 * The frame every email but Crystal Ball's uses: the evergreen bar, the white sheet joined under it with `body`
 * (HTML), then the footer lines on the page. `preheader` is the line mail apps show next to the subject. `link`: a
 * link in the email, whose site serves the mark (RN_PUBLIC_URL when it has none). `right`: a line at the bar's right,
 * like the date (HTML).
 */
export function mailShell(o: { title: string; preheader: string; body: string; footer: string[]; link?: string; art?: HeaderArt; right?: string }): string {
  const origin = artOrigin(o.link);
  const sheet = `<tr><td>
<table role="presentation" class="cb-sheet" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border:1px solid ${MAIL.line};border-top:0;border-radius:0 0 14px 14px;border-collapse:separate">
<tr><td class="cb-sheet-pad" style="padding:32px 28px">
${o.body}
</td></tr>
</table>
</td></tr>`;
  return artShell({ title: o.title, preheader: o.preheader, top: mailHeader(origin, o.art ?? "door", o.right ?? ""), body: sheet, footer: o.footer, footerTop: 20 });
}

/** A paragraph of body copy, 16/24. `body` is HTML: escape anything that came from data. */
export const mailP = (body: string, style = "") => `<p class="cb-body" style="margin:0 0 16px;font-family:${F};font-size:16px;line-height:24px;color:${MAIL.body};${style}">${body}</p>`;
/** The headline: 24/30, heavy and tight, the way the app sets its titles. */
export const mailH = (body: string, style = "") =>
  `<h1 class="cb-ink" style="margin:0 0 12px;font-family:${F};font-size:24px;line-height:30px;font-weight:800;letter-spacing:-0.02em;color:${MAIL.ink};${style}">${body}</h1>`;
/** Small print in the sheet, 14/20 muted: how a link works, how long it lasts. */
export const mailSmall = (body: string, style = "") => `<p class="cb-muted" style="margin:0 0 4px;font-family:${F};font-size:14px;line-height:20px;color:${MAIL.muted};${style}">${body}</p>`;
/** A link shown as data (the address under a button), in the text face. */
export const mailLinkLine = (url: string, style = "margin:0 0 16px") =>
  `<p style="${style};font-family:${MAIL.font};font-size:13px;line-height:20px;word-break:break-all"><a href="${escHtml(url)}" style="color:${MAIL.pine};text-decoration:underline">${escHtml(url)}</a></p>`;

export type ButtonTone = "pine" | "volt" | "outline";
/**
 * The email's one button: the brand's primary, lime with evergreen words (`pine` and `volt` both
 * draw it, as the app's one primary does; the names stay for the emails that pass them). `outline`
 * for a second, quieter one: evergreen edge and words. Both stand 48 high with a border-radius; Outlook on Windows,
 * which drops a link's padding, takes it from the cell (mso-padding-alt).
 */
export function mailButton(href: string, label: string, style = "margin:8px 0 0", tone: ButtonTone = "pine"): string {
  // "margin:0 auto" centres it, in Outlook too. Full width on a phone.
  const mid = /\bauto\b/.test(style) ? ` align="center"` : "";
  if (tone === "outline")
    return `<table role="presentation"${mid} class="cb-btnw" cellpadding="0" cellspacing="0" border="0" style="${style}"><tr>
<td class="cb-outline" style="border:2px solid ${MAIL.pine};border-radius:10px;mso-padding-alt:12px 22px"><a href="${escHtml(href)}" style="display:inline-block;padding:12px 22px;font-family:${F};font-size:16px;line-height:20px;font-weight:700;color:${MAIL.pine};text-decoration:none;border-radius:10px">${escHtml(label)}</a></td>
</tr></table>`;
  const bg = MAIL.volt;
  const ink = MAIL.pine;
  return `<table role="presentation"${mid} class="cb-btnw" cellpadding="0" cellspacing="0" border="0" style="${style}"><tr>
<td bgcolor="${bg}" class="cb-cta" style="border-radius:10px;background-color:${bg};mso-padding-alt:14px 24px"><a href="${escHtml(href)}" style="display:inline-block;padding:14px 24px;font-family:${F};font-size:16px;line-height:20px;font-weight:700;color:${ink};text-decoration:none;border-radius:10px">${escHtml(label)}</a></td>
</tr></table>`;
}

/** A note on a tint, no edge: the evergreen wash for good news and earning, bone for everything else, `page` for words someone else wrote. */
export function mailCallout(body: string, tone: "mint" | "sand" | "page" = "mint", style = "margin:0 0 16px"): string {
  const bg = tone === "mint" ? MAIL.voltSoft : tone === "sand" ? MAIL.sand : MAIL.page;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}"><tr>
<td class="cb-callout" bgcolor="${bg}" style="padding:14px 16px;border-radius:10px;background-color:${bg};font-family:${F};font-size:15px;line-height:24px;color:${MAIL.ink}">${body}</td>
</tr></table>`;
}
/** What someone wrote (a message): their words on the page colour, with the gold rule at the left. */
export function mailQuote(body: string, style = "margin:0 0 24px"): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}"><tr>
<td class="cb-callout cb-quote" bgcolor="${MAIL.page}" style="padding:12px 16px;border-left:3px solid ${MAIL.ember};background-color:${MAIL.page};font-family:${F};font-size:15px;line-height:24px;color:${MAIL.ink}">${body}</td>
</tr></table>`;
}
export type LabelTone = "sage" | "gold" | "pine";
const TONE: Record<LabelTone, { bg: string; ink: string }> = {
  sage: { bg: MAIL.voltSoft, ink: MAIL.voltInk },
  gold: { bg: "#FCF0DA", ink: MAIL.emberInk },
  pine: { bg: MAIL.pine, ink: MAIL.bone },
};
/** The color label over a headline, 2 to 4 words of plain text: what the email is about. Gold is for something with a time on it. */
export function mailLabel(text: string, tone: LabelTone = "sage", style = "margin:0 0 14px"): string {
  const t = TONE[tone];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${style}"><tr><td class="cb-tag" bgcolor="${t.bg}" style="padding:4px 10px;border-radius:6px;background-color:${t.bg};font-family:${F};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${t.ink}">${escHtml(oneLine(text))}</td></tr></table>`;
}

/** The same name always gets the same colour. */
const pickOf = <X,>(list: readonly X[], name: string): X => {
  let h = 0;
  for (const c of oneLine(name).toLowerCase()) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return list[h % list.length];
};
/** A solid square or circle holding a letter or two, all in the table: nothing to load. */
const badge = (text: string, o: { size: number; bg: string; ink: string; round: boolean; cls: string; inner?: string }) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr><td align="center" valign="middle" class="${o.cls}" width="${o.size}" height="${o.size}" bgcolor="${o.bg}" style="width:${o.size}px;height:${o.size}px;border-radius:${o.round ? o.size / 2 : 10}px;background-color:${o.bg};font-family:${F};font-size:${Math.round(o.size / 3)}px;line-height:${o.inner ? `${o.size}px` : "18px"};font-weight:800;color:${o.ink}">${o.inner ?? escHtml(text)}</td></tr></table>`;
/** A person: their initials on their own soft colour. `you`: the reader. No picture, so blocked images change nothing. */
export const mailAvatar = (name: string, size = 44, you = false) =>
  you ? badge("You", { size, bg: MAIL.pine, ink: MAIL.bone, round: true, cls: "cb-you" }) : badge(initials(oneLine(name)), { size, bg: pickOf(MAIL_FACES, name), ink: MAIL.pine, round: true, cls: "cb-av" });
/**
 * A company: its letters on its own deep colour. `logo`: the address of its logo as the product serves it (GET
 * /api/logo/<public id>?mail=1, lib/logo.ts); its alt text is the letters, so they show until it loads, when images are
 * blocked, and when the company has none. Only ever for a company the email already names.
 */
export function mailTile(name: string, o: { logo?: string | null; size?: number } = {}): string {
  const size = o.size ?? 44;
  const bg = pickOf(MAIL_TILES, name);
  const letters = companyInitials(oneLine(name));
  const src = /^https:\/\//i.test(o.logo ?? "") ? oneLine(o.logo) : "";
  const inner = src
    ? `<img src="${escHtml(src)}" width="${size}" height="${size}" alt="${escHtml(letters)}" style="display:block;width:${size}px;height:${size}px;border:0;border-radius:10px;font-family:${F};font-size:${Math.round(size / 3)}px;line-height:${size}px;font-weight:800;color:#FFFFFF;text-align:center">`
    : undefined;
  return badge(letters, { size, bg, ink: "#FFFFFF", round: false, cls: "cb-tile", inner });
}

export interface MailPerson {
  name: string;
  /** One line under the name: a title, a function, why they show. Plain text. */
  line?: string | null;
}
const row = (face: string, title: string, line: string | null | undefined, last: boolean) => {
  const edge = last ? "" : `border-bottom:1px solid ${MAIL.line};`;
  return `<tr><td width="44" valign="middle" style="width:44px;padding:12px 0;${edge}">${face}</td><td valign="middle" style="padding:12px 0 12px 14px;${edge}font-family:${F}"><span class="cb-ink" style="font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${escHtml(oneLine(title))}</span>${line ? `<br><span class="cb-muted" style="font-size:14px;line-height:20px;color:${MAIL.muted}">${escHtml(oneLine(line))}</span>` : ""}</td></tr>`;
};
const rows = (r: string, style: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}">${r}</table>`;
/** People, one row each with a line between them: initials, name, one line. */
export const mailPeople = (list: MailPerson[], style = "margin:0 0 16px") => (list.length ? rows(list.map((p, i) => row(mailAvatar(p.name), p.name, p.line, i === list.length - 1)).join("\n"), style) : "");
/** One person: who the email is from or about. */
export const mailPerson = (p: MailPerson, style = "margin:0 0 12px") => mailPeople([p], style);
/** One company: its tile, its name, one line. Only one the reader may see named. `title`: what leads in place of its name (a seat there). */
export const mailCompany = (c: { name: string; title?: string | null; line?: string | null; logo?: string | null }, style = "margin:0 0 12px") => rows(row(mailTile(c.name, { logo: c.logo }), c.title || c.name, c.line, true), style);

export interface ChainNode {
  /** What shows under the circle. */
  name: string;
  line?: string | null;
  /** The reader. */
  you?: boolean;
  /** Not one named person: a mark ("\u2605") in place of initials. */
  mark?: string;
  /** A company the reader may see named: its lettered tile. */
  company?: boolean;
}
/**
 * How a warm path runs, left to right: You, the person who can open the door, the decision maker. Two or three nodes
 * on the bone tint with a gold line between them. It says nothing on its own: every email that has it says the same in
 * words. Tables only, so it holds in Outlook and with images blocked. `caption`: one line under it, in the same card
 * (why these two would connect), so the eye goes headline, picture, button.
 */
export function mailChain(nodes: ChainNode[], style = "margin:0 0 16px", caption?: string | null): string {
  const list = nodes.slice(0, 3);
  if (list.length < 2) return "";
  const w = list.length === 3 ? 28 : 40;
  const join = list.length === 3 ? 8 : 20;
  const face = (n: ChainNode) => (n.mark ? badge(n.mark, { size: 40, bg: MAIL.ember, ink: MAIL.pine, round: true, cls: "cb-av" }) : n.company ? mailTile(n.name, { size: 40 }) : mailAvatar(n.name, 40, n.you));
  const line = `<td width="${join}%" valign="middle" style="width:${join}%"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="cb-link" style="border-top:2px solid ${MAIL.ember};font-size:0;line-height:0">&nbsp;</td></tr></table></td>`;
  const top = list.map((n) => `<td width="${w}%" align="center" valign="middle" style="width:${w}%">${face(n)}</td>`).join(line);
  const under = list
    .map((n) => `<td align="center" valign="top" style="padding-top:6px;font-family:${F}"><span class="cb-ink" style="font-size:13px;line-height:18px;font-weight:700;color:${MAIL.ink}">${escHtml(oneLine(n.name))}</span>${n.line ? `<br><span class="cb-muted" style="font-size:12px;line-height:16px;color:${MAIL.muted}">${escHtml(oneLine(n.line))}</span>` : ""}</td>`)
    .join(`<td style="font-size:0;line-height:0">&nbsp;</td>`);
  const cap = caption ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:10px 0 0"><tr><td align="center" class="cb-ink cb-line" style="padding:10px 8px 0;border-top:1px solid ${MAIL.line};font-family:${F};font-size:14px;line-height:20px;font-weight:600;color:${MAIL.ink}">${escHtml(oneLine(caption))}</td></tr></table>` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${style}"><tr><td class="cb-callout" bgcolor="${MAIL.page}" style="padding:12px 8px;border-radius:12px;background-color:${MAIL.page}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${top}</tr><tr>${under}</tr></table>${cap}</td></tr></table>`;
}
/** One person, large and centred: who the email is from or about. The face, their name, one line. */
export const mailFace = (p: MailPerson & { size?: number }) => bigFace(mailAvatar(p.name, p.size ?? 72), p.name, p.line);
/** One company, large and centred: its tile, then `title` (a seat there) or its name, and one line. Only one the reader may see named. */
export const mailPlace = (c: { name: string; title?: string | null; line?: string | null; logo?: string | null }) => bigFace(mailTile(c.name, { size: 72, logo: c.logo }), c.title || c.name, c.line);
const bigFace = (face: string, title: string, line?: string | null) =>
  `${face}<p class="cb-ink" style="margin:10px 0 0;text-align:center;font-family:${F};font-size:16px;line-height:22px;font-weight:700;color:${MAIL.ink}">${escHtml(oneLine(title))}</p>${line ? `<p class="cb-muted" style="margin:0;text-align:center;font-family:${F};font-size:14px;line-height:20px;color:${MAIL.muted}">${escHtml(oneLine(line))}</p>` : ""}`;

/** A size like 51–200 never breaks across lines, on a page (plain text, joined by U+2060). */
export const unbroken = (v: string) => v.replace(/(\d)–(\d)/g, "$1\u2060–\u2060$2");
/** The same in an email, on escaped text: some mail apps draw U+2060 as a box, so a span holds it. */
const unbrokenHtml = (v: string) => v.replace(/\d[\d,]*–\d[\d,]*/g, '<span style="white-space:nowrap">$&</span>');

/**
 * An email about people, the whole sheet (owner, Dec 22, 2026: an easy read that draws the eye to one button): `top`
 * (mailFace, mailPlace, mailChain), one headline, at most one line of 12 words, what a member wrote, the button, and at
 * most one small line under it. Centred, full-width button on a phone. All but `top` is plain text. 35 words at most,
 * a member's own words aside (scripts/test-mail-look.mts).
 */
export function mailAsk(o: { top: string; head: string; line?: string | null; quote?: string | null; href: string; button: string; under?: string | null; /** A size like 51–200 stays on one line. */ whole?: boolean }): string {
  const say = (v: string) => (o.whole ? unbrokenHtml(escHtml(v)) : escHtml(v));
  return [
    o.top,
    mailH(say(o.head), `margin-top:20px;margin-bottom:${o.line ? 8 : 20}px;font-size:26px;line-height:32px;text-align:center;`),
    o.line ? mailP(say(o.line), "margin-bottom:20px;text-align:center;") : "",
    o.quote ? mailQuote(escHtml(o.quote).replace(/\n/g, "<br>"), "margin:0 0 20px") : "",
    mailButton(o.href, o.button, "margin:0 auto"),
    o.under ? mailSmall(escHtml(o.under), "margin:16px 0 0;text-align:center;") : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A code to type (6 digits): large, spaced, figures lined up. */
export const mailCode = (code: string, style = "margin:0 0 24px") =>
  `<p class="cb-ink" style="${style};font-family:${F};font-size:32px;line-height:40px;font-weight:800;letter-spacing:0.16em;font-variant-numeric:tabular-nums;color:${MAIL.ink}">${escHtml(code)}</p>`;
/** A short list, each line after an evergreen bullet. Lines are plain text. */
export function mailList(lines: string[], style = "margin:0 0 20px"): string {
  if (!lines.length) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${style}">${lines
    .map((l) => `<tr><td valign="top" class="cb-ink" style="padding:2px 10px 2px 0;font-family:${F};font-size:16px;line-height:24px;font-weight:700;color:${MAIL.pine}">&#8226;</td><td class="cb-body" style="padding:2px 0;font-family:${F};font-size:16px;line-height:24px;color:${MAIL.body}">${escHtml(l)}</td></tr>`)
    .join("")}</table>`;
}
/** A link in the footer (Notifications, Unsubscribe): muted and underlined. */
export const mailFootLink = (href: string, label: string) => `<a href="${escHtml(href)}" style="color:${MAIL.muted};text-decoration:underline">${escHtml(label)}</a>`;
