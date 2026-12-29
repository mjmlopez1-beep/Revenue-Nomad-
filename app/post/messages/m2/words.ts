/**
 * The web addresses in what somebody wrote (scripts/test-msg2.mts): http and https only, read by the browser's own URL reader,
 * never one that carries a name and password before its site. Everything else stays words, so nothing written can run.
 */
export type Bit = { text: string; href?: string };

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
export function bitsOf(text: string): Bit[] {
  const out: Bit[] = [];
  let at = 0;
  for (const m of text.matchAll(FOUND)) {
    const said = tidy(m[0]);
    const href = safeHref(said);
    if (!href) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: said, href });
    at = m.index + said.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
