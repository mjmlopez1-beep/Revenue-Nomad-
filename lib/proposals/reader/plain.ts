/** Notes in plain text or Markdown into lines, so they read like any other file. */
import { BULLET, givenTitle, inPieces, LINES_MOST, NoText, TEXT_MOST, tidy, words, type Doc, type DocLine } from "./doc";
import { partNamed } from "./kinds";

/**
 * The words behind Markdown's marks: bold, italics, code, links and pictures. How far a mark reaches is bounded, so that a line of marks
 * that never close is read as fast as any other.
 */
const unmark = (t: string) =>
  !/[*_~`<[]/.test(t)
    ? t.trim()
    : t
        // Struck through: no longer said.
        .replace(/~~(?=\S)[^~]{1,1200}?(?<=\S)~~|<(s|del|strike)\b[^<>]{0,200}>.{0,1200}?<\/\1>/gi, "")
        .replace(/!\[[^\][]{0,300}\](?:\([^()]{0,1500}\)|\[[^\][]{0,120}\])/g, "")
        .replace(/\[([^\][]{1,600})\]\((?:https?:|mailto:|#|\/)[^()]{0,1500}\)/g, "$1")
        .replace(/(\*\*|__)(?=\S)(.{1,1200}?)(?<=\S)\1/g, "$2")
        .replace(/(?<![\p{L}\d*])\*(?=\S)([^*]{1,1200}?)(?<=\S)\*(?![\p{L}\d*])/gu, "$1")
        .replace(/(?<![\p{L}\d_])_(?=\S)([^_]{1,1200}?)(?<=\S)_(?![\p{L}\d_])/gu, "$1")
        .replace(/`([^`]{1,1200})`/g, "$1")
        .replace(/<\/?(?:b|i|u|em|strong|br|p|div|span)\b[^<>]{0,300}>/gi, " ")
        .trim();
/** A picture written into the file as letters, as some editors save Markdown: "[image1]: <data:image/png;base64,...>". */
const PICTURE = /^[ \t]*\[[^\]\n[]{1,80}\]:[ \t]*<?data:[^\n]*$|!\[[^\]\n[]{0,300}\]\(data:[^)\n]*\)/gm;

/** The lines a mail starts with: "From: ...", "Sent: ...", "Subject: ...". */
const MAIL = /^\**(?:from|sent|to|cc|bcc|date|subject|reply-to|attachments?|importance)\**\s*:/i;
/** What a mail program writes over the mail it answers. */
const EARLIER = /^(?:>\s*)*(?:on .{6,120}\bwrote:|-{2,}\s*(?:original|forwarded) message\s*-*|begin forwarded message:?)$/i;
/**
 * A mail with the ones before it pasted underneath: only the one that says the most is the proposal. The
 * earlier ones are mostly the client's own words. Their first lines (who wrote to whom) are kept aside.
 */
function oneMail(rows: string[]): { rows: string[]; aside: string[] } {
  const starts: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    let n = 0;
    while (i + n < rows.length && MAIL.test(tidy(rows[i + n]).replace(/^(?:>\s*)+/, ""))) n++;
    const top = rows.slice(i, i + n).join("\n").replace(/^(?:>\s*)+/gm, "");
    if (n >= 3 && /^\**from\**\s*:/im.test(top) && /^\**(?:to|sent|date|subject)\**\s*:/im.test(top)) starts.push(i), (i += n - 1);
    else if (EARLIER.test(tidy(rows[i]))) starts.push(i);
  }
  if (!starts.length || (starts.length === 1 && starts[0] < 4)) return { rows, aside: [] };
  const cuts = [...new Set([0, ...starts])];
  const mails = cuts.map((at, k) => rows.slice(at, cuts[k + 1] ?? rows.length)).filter((m) => m.some((r) => r.trim()));
  const size = (m: string[]) => words(m.filter((r) => !MAIL.test(tidy(r))).join(" ")).length;
  // "FYI" over a mail passed on: the one passed on is the proposal.
  const most = mails.reduce((a, b) => (size(b) > size(a) * 3 ? b : a));
  return { rows: most, aside: mails.filter((m) => m !== most).flatMap((m) => m.slice(0, 8).filter((r) => MAIL.test(tidy(r)))).map((r) => tidy(r)) };
}

const HELLO = /^(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|cheers|thanks|thank you|many thanks|best|warmly|regards|kind regards|best wishes|all the best|sincerely|yours|talk soon|speak soon|p\.?s\.?)\b/i;
/**
 * Titles in notes with no marks: a few words alone on their line, no stop after them, over the text they
 * name. Only when several lines look so and some of them name parts of a proposal.
 */
function titleRows(rows: string[]): Set<number> {
  const none = new Set<number>();
  const t = rows.map((r) => tidy(r));
  if (t.filter((r, i) => /^#{1,6}\s+\S/.test(r) || /^(?:\*\*|__)[^*_]+(?:\*\*|__):?$/.test(r) || (r && /^(?:={3,}|-{3,})$/.test(t[i + 1] ?? ""))).length >= 3) return none;
  const item = (r: string) => BULLET.test(r) || /^\(?\d{1,2}[.)]\s+/.test(r);
  const out = new Set<number>();
  t.forEach((r, i) => {
    if (!r || t[i - 1] || item(r) || r.length > 72 || words(r).length > 10 || /[.,;…"”’)]$/.test(r) || /[|@]|https?:/.test(r) || !/\p{L}{2}/u.test(r) || HELLO.test(r) || MAIL.test(r)) return;
    let k = i + 1;
    const alone = !t[k];
    while (k < t.length && !t[k]) k++;
    const next = t[k] ?? "";
    // What stands under a title is a list or a line of text, not another few words ("Cheers" over a name, an address).
    if (item(next) || next.length >= (alone ? 45 : 60) || (next.length >= 20 && /[.!?]$/.test(next))) out.add(i);
  });
  const named = new Set([...out].map((i) => partNamed(t[i])).filter(Boolean));
  const blocks = t.filter((r, i) => r && !t[i - 1]).length;
  return out.size >= 3 && named.size >= 2 && out.size <= blocks * 0.6 ? out : none;
}

export function readPlain(text: string): Doc {
  const lines: DocLine[] = [];
  let title = "";
  // The notes some editors keep at the top of a file ("---", title: ..., "---").
  const src = text.replace(/\r\n?/g, "\n").replace(/^\uFEFF?---\n([\s\S]{0,2000}?)\n---\n/, (_, head: string) => {
    title = head.match(/^title:\s*["']?(.+?)["']?\s*$/im)?.[1] ?? "";
    return "";
  });
  let first = true;
  const { rows, aside } = oneMail(src.replace(PICTURE, "").slice(0, TEXT_MOST).split("\n").flatMap(inPieces));
  const titles = titleRows(rows);
  for (let k = 0; k < rows.length && lines.length < LINES_MOST; k++) {
    const t = tidy(rows[k]);
    if (!t || /^(?:[-=_*]\s*){3,}$/.test(t)) {
      first = true;
      continue;
    }
    // A line with "====" or "----" right under it is a heading.
    const ruled = /^\s*(={3,}|-{3,})\s*$/.exec(rows[k + 1] ?? "")?.[1];
    const h = t.match(/^(#{1,6})\s+(.+?)\s*#*$/) ?? ((ruled && t.length <= 90 && !/^[-*|>]/.test(t)) || titles.has(k) ? ([t, ruled?.[0] === "=" ? "#" : "##", t] as unknown as RegExpMatchArray) : null);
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
  const edges = aside.map((t): DocLine => ({ text: t, page: 1, size: 11, bold: false, italic: false, first: true }));
  return { lines, pages: 1, pagesKnown: false, edges, title: givenTitle(title), look: { fills: [], faces: [] } };
}
