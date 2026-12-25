/**
 * Nothing invented (RN_PROPOSALS3). After Merlin writes, and after every "Ask Merlin", the server
 * reads the words back: a figure (money, a percentage, any number of 100 or more) that is not in
 * the call, the member's Evidence Bank, their terms, their own typing or the money rows is replaced
 * with "[to confirm]" and flagged; a quoted sentence nobody said is taken out. Then the ready check:
 * what must be settled before the page can be shared. Pure.
 */
import { money$, numbersIn, moneyProblems, totals, type Money } from "./money";
import { blanksOf, openBlanks } from "./blanks";
import { blankWords, otherMoney } from "./tpl";
import type { P3, P3Block, P3Flag } from "./types";

export const TO_CONFIRM = "[to confirm]";
export const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** The figures the money rows themselves give: each amount, period, total, the term and the notice. */
export function moneyFigures(m: Money): number[] {
  const out = new Set<number>();
  for (const r of m.rows) if (r.amount) out.add(r.amount), r.fromMonth && out.add(r.fromMonth), r.toMonth && out.add(r.toMonth);
  const picks = [{ optionId: m.options?.[0]?.id ?? null, on: [] as string[] }, ...(m.options ?? []).map((o) => ({ optionId: o.id, on: m.rows.filter((r) => r.optional).map((r) => r.id) }))];
  for (const p of picks) {
    const t = totals(m, p);
    for (const x of [t.dueAtSigning, t.termTotal, t.onceTotal, t.creditTotal, t.firstMonth, ...t.periods.map((q) => q.amount), ...t.after.map((q) => q.amount)]) if (x) out.add(x);
  }
  if (m.termMonths) out.add(m.termMonths);
  if (m.noticeDays) out.add(m.noticeDays);
  return [...out];
}
const YEAR = (v: number) => Number.isInteger(v) && v >= 1990 && v <= 2100;
/** Figures a plan always has: its days. */
const PLAN = [30, 60, 90];

export interface Checked {
  text: string;
  /** Figures replaced. */
  figures: string[];
  /** Quotes taken out. */
  quotes: string[];
}
/** One text checked against what it may say. `lines` are normalised source texts a quote must be found in. */
export function checkText(text: string, allowed: Set<number>, lines: string[]): Checked {
  const quotes: string[] = [];
  let out = text.replace(/[“"]([^”"\n]{16,})[”"]/g, (all, q: string) => {
    const n = norm(q);
    if (n.split(" ").length < 4 || lines.some((l) => l.includes(n))) return all;
    quotes.push(q);
    return "";
  });
  const figures: string[] = [];
  const hits = numbersIn(out).filter((x) => (x.money || x.pct || x.value >= 100) && !YEAR(x.value) && !allowed.has(x.value) && !(PLAN.includes(x.value) && !x.money && !x.pct));
  for (const x of hits.reverse()) {
    const end = x.pct && out[x.end - 1] !== "%" && /^\s?%/.test(out.slice(x.end)) ? x.end + out.slice(x.end).indexOf("%") + 1 : x.end;
    figures.push(out.slice(x.index, end).trim());
    out = `${out.slice(0, x.index)}${TO_CONFIRM}${out.slice(end)}`;
  }
  return { text: out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim(), figures: figures.reverse(), quotes };
}

/** Every block of a page checked; code-written blocks are skipped. Returns the blocks, the flags and what was removed. */
export function checkBlocks(blocks: P3Block[], src: { figures: number[]; lines: string[] }, m: Money, extraLines: string[] = []): { blocks: P3Block[]; flags: P3Flag[]; removed: string[] } {
  const allowed = new Set([...src.figures, ...moneyFigures(m)]);
  const lines = [...src.lines, ...extraLines];
  const flags: P3Flag[] = [];
  const removed: string[] = [];
  const out = blocks.map((b) => {
    if (b.kind === "investment" || b.kind === "proof" || b.kind === "accept") return b;
    const h = checkText(b.heading, allowed, lines);
    const t = checkText(b.body, allowed, lines);
    const quotes = (b.quotes ?? []).filter((q) => {
      const ok = lines.some((l) => l.includes(norm(q.text)));
      if (!ok) removed.push(`A quote nobody said, from ${b.title}: "${q.text.slice(0, 80)}"`);
      return ok;
    });
    for (const f of [...h.figures, ...t.figures]) flags.push({ id: `f${flags.length + 1}`, block: b.id, text: `${b.title}: ${f} isn't in your call or your cases` });
    for (const q of [...h.quotes, ...t.quotes]) removed.push(`A quote nobody said, from ${b.title}: "${q.slice(0, 80)}"`);
    return { ...b, heading: h.text, body: t.text, ...(b.quotes ? { quotes } : {}) };
  });
  return { blocks: out, flags, removed };
}

/* ---------- the ready check ---------- */

export interface ReadyItem {
  id: string;
  /** The chip's words ("Start date"). */
  label: string;
  /** Soft items never block sharing. */
  soft?: boolean;
  /** Where to fix it: a block's id, or one of the page's own fields. */
  at: "signer" | "start" | "term" | "money" | "proof" | string;
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const UNSETTLED = /\[to confirm\]|\bto confirm\b|\bTBD\b|\bTBC\b/i;

/** The template's price in someone's words, when the page doesn't charge that anymore: "$9,000". Null when the two agree. */
function oldPrice(words: string, fees: number[], m: Money): string | null {
  const now = new Set(moneyFigures(m));
  const hit = numbersIn(words).find((n) => n.money && fees.includes(n.value) && !now.has(n.value));
  return hit ? words.slice(hit.index, hit.end).trim() : null;
}
/** What must be settled before sharing (Present is allowed with open items). `evidence`: the member has ready cases. */
export function readyCheck(p3: P3, signer: { name: string; email: string } | null, evidence: { ready: number }): ReadyItem[] {
  const out: ReadyItem[] = [];
  if (!signer?.name.trim()) out.push({ id: "signer-name", label: "Who signs", at: "signer" });
  if (!signer?.email.trim() || !EMAIL.test(signer.email.trim())) out.push({ id: "signer-email", label: "Signer email", at: "signer" });
  if (!p3.start?.trim()) out.push({ id: "start", label: "Start date", at: "start" });
  // Their paper charges in pounds, euros or francs and the page writes dollars: each amount is asked for, with what the paper says.
  const asks = p3.tpl?.asks;
  for (const r of p3.money.rows) {
    const was = asks?.rows[r.id];
    if (!was) continue;
    if (!r.amount) out.push({ id: `dollars-${r.id}`, label: `${r.label}: your price in dollars, it was ${was}`, at: "money" });
    // The same figure in another money is another price, so it is never taken as theirs without a tap.
    else if (numbersIn(was)[0]?.value === r.amount) out.push({ id: `same-${r.id}`, label: `Keep ${money$(r.amount)}, the same figure as your ${was}`, at: `same:${r.id}` });
  }
  const asked = new Set(p3.money.rows.filter((r) => !r.amount && asks?.rows[r.id]).map((r) => `${r.label || "A fee"}: amount to confirm`));
  for (const m of moneyProblems(p3.money).filter((x) => !asked.has(x))) out.push({ id: `money-${out.length}`, label: m, at: m === "Minimum term" ? "term" : "money" });
  if (p3.stage === "page") {
    // Blanks that stood for the same words are one question, and one answer fills them all.
    if (p3.tpl?.spots) for (const q of openBlanks(blanksOf(p3, ""))) {
      const b = p3.blocks.find((x) => x.id === q.lines[0].block);
      out.push({ id: `blank-${q.group}`, label: `${b?.heading || b?.title || "Page"}: ${blankWords(q.blank) ?? "fill the blank"}${q.places > 1 ? `, in ${q.places} places` : ""}`, at: `blank:${q.group}` });
    }
    for (const b of p3.blocks) {
      if (b.kind === "investment" || b.kind === "proof" || b.kind === "accept") continue;
      const words = `${b.heading}\n${b.body}`;
      if (!/[A-Za-z0-9]/.test(b.body) && b.kind !== "cover") out.push({ id: `empty-${b.id}`, label: `${b.title}: write it`, at: b.id });
      else if (b.kind === "cover" && !/[A-Za-z0-9]/.test(b.heading)) out.push({ id: `empty-${b.id}`, label: "Cover: write the headline", at: b.id });
      else if (UNSETTLED.test(words)) out.push({ id: `confirm-${b.id}`, label: `${b.title}: a figure to confirm`, at: b.id });
      else if (asks?.words.some((a) => words.includes(a))) out.push({ id: `money-${b.id}`, label: `${b.heading || b.title}: say ${asks.words.find((a) => words.includes(a))} in dollars`, at: b.id });
      // Their own words say the price once more ("What we charge: $9,000 a month"), and the page's price is another one now.
      else if (p3.tpl?.fees && oldPrice(words, p3.tpl.fees, p3.money)) out.push({ id: `price-${b.id}`, label: `${b.heading || b.title}: still says ${oldPrice(words, p3.tpl.fees, p3.money)}`, at: b.id });
      // A page from a template waits until each of its blanks is answered.
      else if (p3.tpl && !p3.tpl.spots && blankWords(words)) out.push({ id: `blank-${b.id}`, label: `${b.heading || b.title}: ${blankWords(words)}`, at: b.id });
      // Pounds in a story can be right. Beside a price in dollars the member is told, and nothing waits for it.
      const other = asks && Object.keys(asks.rows).length && !asks.words.some((a) => words.includes(a)) ? otherMoney(words)[0] : undefined;
      if (other) out.push({ id: `other-${b.id}`, label: `${b.heading || b.title}: says ${other}, and your price is in dollars`, soft: true, at: b.id });
    }
  } else out.push({ id: "build", label: "Build the page", at: "build" });
  if (!p3.proof.length && !p3.proofOff) out.push({ id: "proof", label: "No case study yet. Add one", soft: true, at: "proof" });
  void evidence;
  return out;
}
export const blocking = (xs: ReadyItem[]) => xs.filter((x) => !x.soft);
