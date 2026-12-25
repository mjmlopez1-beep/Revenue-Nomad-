/**
 * The work a member says they have done, out of an uploaded proposal: one story for each client, titled
 * by the client's name or what the file calls the work, with the words that client said of it. A form, a
 * list of references to call, a figure alone, or the results of someone put forward for the job is no
 * story. Word for word: nothing is added. Pure.
 */
import { words } from "./doc";
import type { Part } from "./kinds";
import { isTitled, TITLE } from "./names";

export interface Story {
  title: string;
  body: string;
  /** What that client said, with who said it. */
  quote?: string;
  said?: string;
  /** Whose work it was, when the title names them. */
  client?: string;
}
const QUOTE = /^[“"]([^”"]{12,600})[”"]?\.?\s*(?:[-–—~|]\s*)?(.{0,140})$/;
const isQuote = (t: string) => /^[“"]/.test(t) && words(t).length >= 4;
/** "5x", "$6.4M", "3 hires": a figure set large, not the name of anyone's work. */
const FIGURE = /^[$€£]?\s?\d[\d,.]*\s?(?:%|x|k|m|\+|percent)?(?:\s+\S+){0,2}$/i;
/** "Lucinda Harrow, partner, Fenn & Harrow": who said the words above. */
const SAYER = (t: string) => words(t).length <= 14 && !/[.!?]$/.test(t.replace(/\b(?:Inc|Co|Ltd|Corp|Jr|Sr)\.$/, "")) && (TITLE.test(t) || /,/.test(t) || /^[-–—~]/.test(t)) && /^[-–—~\s]*(?:Dr\. |Managing |Senior |Former )?\p{Lu}/u.test(t);
const FORM = /\b(?:policy number|certificate|insured|insurer|holder|coverage|liability limit|naic|w-?9|taxpayer|ein\b|duns|references? available|contact person|phone|telephone|email)\b/i;
const DID = /\b(?:went|grew|rose|fell|dropped|cut|moved|improved|increased|reduced|saved|raised|doubled|tripled|brought|closed|hired|built|rebuilt|helped|won|launched|led|ran|prepared|made|killed|took|takes|stopped|put|gave|turned|opened|designed|set up|worked|trained|created|delivered|replaced|now)\b/i;
const tidyTitle = (s: string) => s.replace(/^[-–—~•\s]+|[\s.:,;–—-]+$/g, "").slice(0, 120).trim();
const nameOf = (s: string) => tidyTitle(s.replace(/\s*[(:].*$/, "").replace(/,.*$/, "")).toLowerCase();

interface Row {
  text: string;
  head: boolean;
  item: boolean;
}
/** Every story in the parts that prove the work. `parts` come in order, each as it was read. */
export function storiesOf(parts: { title: string; part: Part; body: string; label?: string; forThem?: boolean }[]): Story[] {
  const out: Story[] = [];
  for (const p of parts) {
    if (p.part !== "proof" || p.forThem) continue;
    const rows: Row[] = p.body.split("\n").filter((l) => l.trim()).map((l) => ({ text: l.replace(/^(?:## |- )/, "").trim(), head: l.startsWith("## "), item: l.startsWith("- ") }));
    // A form, or people to ring: rows of details with no sentence of work in them.
    const forms = rows.filter((r) => FORM.test(r.text)).length;
    if (forms >= 2 && forms >= rows.length * 0.2) continue;
    if (/\breferences?\b/i.test(p.title) && !rows.some((r) => words(r.text).length >= 25)) continue;
    const from = out.length;
    let name = p.label && !/^(?:results?|proof|clients?|case stud(?:y|ies)|past work|work|before)$/i.test(p.label) && isTitled(p.label) ? p.label : "";
    let fresh = !!name;
    let cur: Story | null = null;
    const quotes: { quote: string; said: string; after: Story | null }[] = [];
    rows.forEach((r, i) => {
      const t = r.text;
      if (isQuote(t)) {
        const m = t.match(QUOTE);
        const q = (m?.[1] ?? t.replace(/^[“"]|[”"]$/g, "")).trim();
        let said = tidyTitle(m?.[2] ?? "");
        const next = rows[i + 1];
        if (!said && next && SAYER(next.text)) {
          said = tidyTitle(next.text);
          next.text = "";
        }
        quotes.push({ quote: q, said, after: cur });
        return;
      }
      if (!t) return;
      const n = words(t).length;
      if (r.head || (n <= 9 && !/[.!?]$/.test(t) && isTitled(t))) {
        if (FIGURE.test(t) || (FIGURE.test(t.replace(/,.*$/, "")) && !/^\d+x\s/i.test(t))) return;
        // "5x Alderbrook Labs, warehouse software": the figure set beside the name is not part of it.
        name = t.replace(/^\d[\d.,]*\s?(?:x|%|\+)\s+(?=\p{Lu})/iu, "");
        fresh = true;
        cur = null;
        return;
      }
      if (n < 9 || !DID.test(t)) {
        if (cur && n >= 3) cur.body += `\n${t}`;
        // "Marcus ran a pool company": words of what they do, under its name.
        else if (fresh && n >= 6) out.push((cur = { title: tidyTitle(name), body: t })), (fresh = false);
        return;
      }
      // "Alderbrook Labs, warehouse software. Demos went from ..." opens with whose work it was.
      const lead = t.match(/^((?:\p{Lu}|\d)[^.!?:]{2,80}?)(?:\s+[–—-]\s+|:\s+|\.\s+)(?=\S)/u);
      const own = lead && words(lead[1]).length <= 9 && /^\p{Lu}/u.test(lead[1]) && (isTitled(lead[1].replace(/\s*[(,].*$/, "")) || /[(,]/.test(lead[1])) && !DID.test(lead[1]);
      if (own) {
        out.push((cur = { title: tidyTitle(lead![1]), body: t.slice(lead![0].length).trim() }));
        fresh = false;
      } else if (fresh) {
        out.push((cur = { title: tidyTitle(name), body: t }));
        fresh = false;
      } else if (cur) cur.body += `\n${t}`;
      else {
        // No name over it: the client it opens with, or what the part is called.
        const who = t.match(/^((?:\p{Lu}[\p{L}'’&.-]*|&|and|of|the)(?:\s+(?:\p{Lu}[\p{L}'’&.-]*|&|and|of|the))*)\s+(?=\p{Ll})/u)?.[1];
        out.push((cur = { title: tidyTitle(who && words(who).length >= 2 ? who : p.title || "Client story"), body: t }));
      }
    });
    // A quote goes with the client it names, else with the story it follows.
    for (const q of quotes) {
      const mine = out.slice(from);
      const to = mine.find((s) => nameOf(s.title).length > 3 && q.said.toLowerCase().includes(nameOf(s.title))) ?? q.after ?? (mine.length === 1 ? mine[0] : null);
      if (to && !to.quote) {
        to.quote = q.quote;
        if (q.said) to.said = q.said;
      } else if (!mine.length && /\b(?:testimonials?|clients? say|said|kind words|reviews?|what (?:they|people|clients) say)\b/i.test(p.title) && words(q.quote).length >= 8) out.push({ title: q.said || "Client quote", body: `“${q.quote}”`, quote: q.quote, ...(q.said ? { said: q.said } : {}) });
    }
  }
  return out.filter((s) => s.title && words(s.body).length >= 6).map((s) => ({ ...s, body: s.body.slice(0, 2_000) })).slice(0, 12);
}
