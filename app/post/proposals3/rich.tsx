/**
 * A block's words. They are kept as plain text with a few marks: a line starting "- " is a bullet,
 * "## " a subhead, **bold**, *italic*, [words](https://link). Rich shows them; in the editor they are
 * typed in place (htmlOf fills the editable area, textOf reads it back when the caret leaves).
 */
import type { ReactNode } from "react";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const INLINE = /\[([^\]\n]+)\]\((https?:[^)\s]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
const inlineHtml = (t: string) => esc(t).replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
export function inline(t: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of t.matchAll(INLINE)) {
    if (m.index! > at) out.push(t.slice(at, m.index));
    out.push(m[1] ? <a key={m.index} href={m[2]} target="_blank" rel="noopener noreferrer">{m[1]}</a> : m[3] ? <b key={m.index}>{m[3]}</b> : <i key={m.index}>{m[4]}</i>);
    at = m.index! + m[0].length;
  }
  if (at < t.length) out.push(t.slice(at));
  return out;
}
type Part = { t: "p"; lines: string[] } | { t: "ul"; items: string[] } | { t: "h"; text: string };
function parts(text: string): Part[] {
  const out: Part[] = [];
  for (const raw of text.split("\n")) {
    const l = raw.trimEnd();
    const last = out[out.length - 1];
    if (!l.trim()) out.push({ t: "p", lines: [] });
    else if (/^\s*[-•]\s+/.test(l)) last?.t === "ul" ? last.items.push(l.replace(/^\s*[-•]\s+/, "")) : out.push({ t: "ul", items: [l.replace(/^\s*[-•]\s+/, "")] });
    else if (/^#{2,3}\s+/.test(l)) out.push({ t: "h", text: l.replace(/^#{2,3}\s+/, "") });
    else last?.t === "p" ? last.lines.push(l) : out.push({ t: "p", lines: [l] });
  }
  return out.filter((p) => p.t !== "p" || p.lines.length);
}
export function Rich({ text }: { text: string }) {
  return (
    <>
      {parts(text).map((p, i) =>
        p.t === "ul" ? <ul key={i}>{p.items.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul> : p.t === "h" ? <h3 key={i}>{inline(p.text)}</h3> : <p key={i}>{p.lines.flatMap((l, j) => (j ? [<br key={`b${j}`} />, ...inline(l)] : inline(l)))}</p>,
      )}
    </>
  );
}
export const htmlOf = (text: string) => parts(text).map((p) => (p.t === "ul" ? `<ul>${p.items.map((x) => `<li>${inlineHtml(x)}</li>`).join("")}</ul>` : p.t === "h" ? `<h3>${inlineHtml(p.text)}</h3>` : `<p>${p.lines.map(inlineHtml).join("<br>")}</p>`)).join("");
function walk(n: Node): string {
  if (n.nodeType === 3) return (n.textContent ?? "").replace(/ /g, " ");
  if (!(n instanceof HTMLElement)) return "";
  const kids = () => [...n.childNodes].map(walk).join("");
  const wrap = (m: string) => {
    const k = kids();
    return k.trim() ? k.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_a, a, b, c) => `${a}${m}${b}${m}${c}`) : k;
  };
  switch (n.tagName) {
    case "BR": return "\n";
    case "B": case "STRONG": return n.style.fontWeight === "normal" ? kids() : wrap("**");
    case "I": case "EM": return wrap("*");
    case "A": { const h = n.getAttribute("href") ?? ""; const k = kids().trim(); return /^https?:\/\//.test(h) && k ? `[${k}](${h})` : k; }
    case "UL": case "OL": return `\n${[...n.children].map((li) => `- ${walk(li).replace(/^- /, "").trim()}`).join("\n")}\n\n`;
    case "LI": return [...n.childNodes].map(walk).join("").trim();
    case "H1": case "H2": case "H3": case "H4": { const k = kids().replace(/\*\*/g, "").trim(); return k ? `\n\n## ${k}\n\n` : "\n"; }
    case "P": return `${kids()}\n\n`;
    case "DIV": return `${kids().replace(/\n$/, "")}\n`;
    default: return kids();
  }
}
/** The editable area's words, as kept. */
export const textOf = (el: HTMLElement) => walk(el).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export interface Item { title: string; text: string }
/** A block's bullets as titled items ("- Weeks 1 to 4: listen and map"), with any words before them as the lead. */
export function itemsOf(body: string): { lead: string; items: Item[] } {
  const lead: string[] = [];
  const items: Item[] = [];
  for (const l of body.split("\n")) {
    const m = /^\s*[-•]\s+(.*)$/.exec(l);
    if (!m) (items.length ? items[items.length - 1].text ? (items[items.length - 1].text += l.trim() ? ` ${l.trim()}` : "") : (items[items.length - 1].text = l.trim()) : lead.push(l));
    else {
      const t = m[1].replace(/^\*\*([^*]+)\*\*:?\s*/, "$1: ");
      const cut = t.search(/: | - /);
      items.push(cut > 0 && cut <= 90 ? { title: t.slice(0, cut).trim(), text: t.slice(cut + (t[cut] === ":" ? 2 : 3)).trim() } : { title: t.trim(), text: "" });
    }
  }
  return { lead: lead.join("\n").trim(), items };
}
export const bodyOf = (lead: string, items: Item[]) => [lead.trim(), items.filter((i) => i.title.trim() || i.text.trim()).map((i) => `- ${i.title.trim()}${i.text.trim() ? `: ${i.text.trim()}` : ""}`).join("\n")].filter(Boolean).join("\n\n");
