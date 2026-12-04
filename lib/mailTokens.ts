/**
 * What every Merlin email is made of, with nothing else in it: the colours and faces (MAIL), the
 * escaping, and the site an email's links and pictures come from. lib/email.ts (the sender) and
 * lib/emailArt.ts (the frame and its parts) both read it, so neither needs the other to load first.
 *
 * The brand is the app's and the landing page's ("A familiar way in": app/post/ui3/skin.css,
 * app/landing/skin, app/legal/brand.css): an evergreen header with the mark and the wordmark, a
 * paper page, ink words, one lime button with evergreen words, gold for what is live or found.
 * Mail clients don't load web fonts, so email is set in the reader's system face (the wordmark in
 * Georgia, Young Serif's own fallback), with the brand's colours, spacing and weights.
 *
 * The keys keep their old names so every email that reads them moved with the brand: `pine` is the
 * evergreen, `volt` the lime, `ember` the gold.
 */
export const MAIL = {
  /** Evergreen: the header, links and dark fills. */
  pine: "#0B1D18",
  /** Lime: the one button, with evergreen words. */
  volt: "#C9F24D",
  /** The evergreen wash: good news and earning, behind ink. */
  voltSoft: "#E7EDE8",
  /** Sage as text on white (labels, the "+1"). */
  voltInk: "#3F6B5A",
  /** Gold: what is live or what Merlin found (a dot, a rule, a fill). */
  ember: "#F2B63A",
  /** Gold as text on white. */
  emberInk: "#7A540C",
  /** Bone: the quiet tint (a note, a monogram). */
  sand: "#F3EFE6",
  ink: "#0B1D18",
  body: "#3C4B43",
  muted: "#55655C",
  line: "#DFD9CA",
  page: "#FBF9F4",
  /** Bone on evergreen: the wordmark and words in the header. */
  bone: "#F3EFE6",
  /** On evergreen: secondary words (the date, the greeting). */
  onPine: "#B9C7BF",
  font: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  /** The wordmark's face: Young Serif on the web, Georgia (its fallback there) in mail. */
  serif: "Georgia,'Times New Roman',Times,serif",
  /** Links shown as data. */
  mono: "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace",
} as const;

export const escHtml = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** One line of text: no control characters, no line breaks. */
export const oneLine = (s: unknown) => String(s ?? "").replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
/** The optional footer line (a postal address, usually). */
export const footerNote = () => oneLine(typeof process !== "undefined" ? process.env.RN_EMAIL_FOOTER : "").slice(0, 300);

/** The site an email's links go to (http or https origin), or "" when there is none. */
export function mailOrigin(...links: (string | undefined)[]): string {
  for (const l of links) {
    try {
      const u = new URL(oneLine(l));
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {
      /* not a link */
    }
  }
  return "";
}
