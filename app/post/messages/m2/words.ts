/**
 * The web addresses in what somebody wrote (scripts/test-msg2.mts): http and https only, read by the browser's own URL reader,
 * never one that carries a name and password before its site. Everything else stays words, so nothing written can run.
 */
export type Bit = {
  text: string;
  href?: string;
  /** The site the browser will really open, when the words could make it look like another: letters from another alphabet, a disguised dot or number, or a name so long that its end is out of sight. */
  site?: string;
};

const FOUND = /\bhttps?:\/\/[^\s<>"'`{}|\\^]+/gi;
/** Marks that end the sentence, not the address. A closing bracket stays when the address opened one. */
function tidy(raw: string): string {
  let s = raw;
  for (;;) {
    const last = s.at(-1)!;
    if (/[.,!?;:*_~…]/.test(last) || (last === ")" && s.split(")").length > s.split("(").length) || (last === "]" && s.split("]").length > s.split("[").length)) s = s.slice(0, -1);
    else return s;
  }
}
/** The address to open, or null. */
export function safeHref(raw: string): string | null {
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
const SITE_SEEN = 40;
export function realSite(said: string, href: string): string | undefined {
  const real = new URL(href).hostname;
  const typed = said.replace(/^https?:\/\//i, "").split(/[/?#]/)[0]!.replace(/:\d*$/, "").toLowerCase();
  // The end of a name says whose site it is, so a long one is cut at its start.
  if (real.length > SITE_SEEN) return `…${real.slice(-SITE_SEEN)}`;
  return real !== typed ? real : undefined;
}
/** The words with those that name someone (lib/talk2.ts) set apart. */
export function namesIn(text: string, men: readonly string[]): { text: string; at?: true }[] {
  if (!men.length) return [{ text }];
  const any = [...men].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text
    .split(new RegExp(`((?<![\\p{L}\\p{N}_.@-])(?:${any.join("|")})(?![\\p{L}\\p{N}_@-]))`, "u"))
    .map((t, i) => (i % 2 ? { text: t, at: true as const } : { text: t }))
    .filter((b) => b.text);
}
export function bitsOf(text: string): Bit[] {
  const out: Bit[] = [];
  let at = 0;
  for (const m of text.matchAll(FOUND)) {
    const said = tidy(m[0]);
    const href = safeHref(said);
    if (!href) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    const site = realSite(said, href);
    out.push({ text: said, href, ...(site ? { site } : {}) });
    at = m.index + said.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
