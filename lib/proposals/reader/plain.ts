/** Notes in plain text or Markdown into lines, so they read like any other file. */
import { BULLET, givenTitle, LINES_MOST, NoText, tidy, type Doc, type DocLine } from "./doc";

/** The words behind Markdown's marks: bold, italics, code, links and pictures. */
const unmark = (t: string) =>
  t
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\((?:https?:|mailto:|#|\/)[^)]*\)/g, "$1")
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\p{L}\d*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\p{L}\d*])/gu, "$1")
    .replace(/(?<![\p{L}\d_])_(?=\S)([^_]+?)(?<=\S)_(?![\p{L}\d_])/gu, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<\/?(?:b|i|u|em|strong|br|p|div|span)\b[^>]*>/gi, " ")
    .trim();

export function readPlain(text: string): Doc {
  const lines: DocLine[] = [];
  let title = "";
  // The notes some editors keep at the top of a file ("---", title: ..., "---").
  const src = text.replace(/\r\n?/g, "\n").replace(/^\uFEFF?---\n([\s\S]{0,2000}?)\n---\n/, (_, head: string) => {
    title = head.match(/^title:\s*["']?(.+?)["']?\s*$/im)?.[1] ?? "";
    return "";
  });
  let first = true;
  const rows = src.split("\n");
  for (let k = 0; k < rows.length && lines.length < LINES_MOST; k++) {
    const t = tidy(rows[k]);
    if (!t || /^(?:[-=_*]\s*){3,}$/.test(t)) {
      first = true;
      continue;
    }
    // A line with "====" or "----" right under it is a heading.
    const ruled = /^\s*(={3,}|-{3,})\s*$/.exec(rows[k + 1] ?? "")?.[1];
    const h = t.match(/^(#{1,6})\s+(.+?)\s*#*$/) ?? (ruled && t.length <= 90 && !/^[-*|>]/.test(t) ? ([t, ruled[0] === "=" ? "#" : "##", t] as unknown as RegExpMatchArray) : null);
    const quoted = t.replace(/^(?:>\s*)+/, "");
    const row = /^\|.*\|$/.test(quoted) ? quoted.slice(1, -1).split("|").map((c) => unmark(c.trim())).filter(Boolean) : null;
    if (row && (!row.length || row.every((c) => /^:?-+:?$/.test(c)))) continue;
    const item = !h && (BULLET.test(quoted) || /^\(?\d{1,2}[.)]\s+/.test(quoted));
    const bare = item ? quoted.replace(BULLET, "") : quoted;
    const strong = !h && !row ? bare.match(/^(\*\*|__)([^*_]+)\1(:?)(.*)$/) : null;
    const clean = h ? unmark(h[2]) : row ? row.join(" | ") : unmark(bare);
    if (clean) {
      const lead = strong && strong[4].trim() ? tidy(strong[2]) + strong[3] : "";
      lines.push({ text: clean, page: 1, size: 11, bold: !!strong && !strong[4].trim(), italic: false, first: first || !!h || item || !!row, ...(h ? { level: Math.min(6, h[1].length) } : {}), ...(item && BULLET.test(quoted) ? { item } : {}), ...(lead ? { lead } : {}) });
    }
    first = !!h;
  }
  if (!lines.some((l) => /[\p{L}\d]{2}/u.test(l.text))) throw new NoText("That file has no words in it. Pick another one.");
  return { lines, pages: 1, pagesKnown: false, edges: [], title: givenTitle(title), look: { fills: [], faces: [] } };
}
