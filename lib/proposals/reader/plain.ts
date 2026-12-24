/** Notes in plain text or Markdown into lines, so they read like any other file. */
import { BULLET, tidy, type Doc, type DocLine } from "./doc";
import { NoText } from "./pdf";

export function readPlain(text: string): Doc {
  const lines: DocLine[] = [];
  let first = true;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const t = tidy(raw);
    if (!t || /^[-=_*]{3,}$/.test(t)) {
      first = true;
      continue;
    }
    const h = t.match(/^(#{1,4})\s+(.+)$/);
    const strong = t.match(/^\*\*([^*]+)\*\*:?$/);
    const row = /^\|.*\|$/.test(t) ? t.slice(1, -1).split("|").map((c) => c.trim()).filter(Boolean) : null;
    if (row && row.every((c) => /^:?-+:?$/.test(c))) continue;
    const item = BULLET.test(t) && !h;
    const clean = (h ? h[2] : strong ? strong[1] : row ? row.join(" | ") : item ? t.replace(BULLET, "") : t).replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1").trim();
    if (clean) lines.push({ text: clean, page: 1, size: 11, bold: !!strong, italic: false, first: first || !!h || item, ...(h ? { level: h[1].length } : {}), ...(item ? { item } : {}) });
    first = !!h;
  }
  if (!lines.length) throw new NoText();
  return { lines, pages: 1, title: "", look: { fills: [], faces: [] } };
}
