/**
 * Corrections to an outline by rules alone (RN_PROPOSALS3), for when Merlin's AI is off: a handful
 * of plain requests, each answered with a change-log line. Anything else returns null, and the
 * member is told what it understands. Pure.
 */
import { cleanMoney, numbersIn, wordsToNumber, type Money, type MoneyRow } from "./money";
import { KIND_TITLE, type BlockKind, type OutlineSection } from "./types";

const low = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const FIXED: BlockKind[] = ["investment", "accept"];

export function editByRules(x: { outline: OutlineSection[]; money: Money; start: string | null }, instruction: string): { outline: OutlineSection[]; money: Money; start: string | null; changes: string[] } | null {
  const t = instruction.trim().replace(/[.!]+$/, "");
  const l = low(t);
  const out = { outline: x.outline.map((o) => ({ ...o })), money: structuredClone(x.money), start: x.start, changes: [] as string[] };
  let m: RegExpMatchArray | null;
  if ((m = l.match(/^(?:please )?(?:remove|delete|drop|take out|cut)(?: the)? (.+?)(?: section| row| block| fee)?$/))) {
    const want = m[1];
    const row = out.money.rows.find((r) => low(r.label).includes(want) || (/add ?on/.test(want) && r.optional));
    const sec = out.outline.find((o) => low(o.title).includes(want) || o.kind === want || low(KIND_TITLE[o.kind]).includes(want));
    if (sec && !FIXED.includes(sec.kind)) (out.outline = out.outline.filter((o) => o !== sec)), out.changes.push(`Section removed: ${sec.title}`);
    else if (row) (out.money.rows = out.money.rows.filter((r) => r !== row)), out.changes.push(`Pricing row removed: ${row.label}`);
    else return null;
    return out;
  }
  if ((m = l.match(/^(?:please )?add (?:an? )?(?:new )?section(?: called| named| on| for| about)? (.+)$/))) {
    const title = t.slice(t.length - m[1].length).trim().replace(/^["“]|["”]$/g, "");
    const at = Math.max(0, out.outline.findIndex((o) => o.kind === "investment"));
    out.outline.splice(at, 0, { id: `s${Math.random().toString(36).slice(2, 8)}`, kind: "custom", title: title.slice(0, 60), line: "" });
    out.changes.push(`Section created: ${title.slice(0, 60)}`);
    return out;
  }
  if ((m = l.match(/^(?:please )?add (?:an? |another )?(lighter |smaller |second |third )?option(?: called| named)?\s*(.*)$/))) {
    const had = out.money.options && out.money.options.length > 1 ? out.money.options : [{ id: "o1", name: "As outlined" }];
    if (had.length >= 3) return null;
    const name = (m[2] ? t.slice(t.length - m[2].length).trim() : "") || (m[1] ? `${m[1].trim()[0].toUpperCase()}${m[1].trim().slice(1)} option` : `Option ${had.length + 1}`);
    const id = `o${Math.random().toString(36).slice(2, 7)}`;
    // The rows so far belong to the option that was there; the new one has a fee row with no figure, for the member to set.
    const rows = out.money.rows.map((r) => (r.option || r.optional || r.credit || r.cadence === "one-time" ? r : { ...r, option: had[0].id }));
    out.money = cleanMoney({ ...out.money, options: [...had, { id, name: name.slice(0, 80) }], rows: [...rows, { id: `r${id}`, label: `${name.slice(0, 60)} fee`, amount: null, cadence: "monthly", source: "to confirm", option: id }] }, out.money);
    out.changes.push(`Option added: ${name.slice(0, 80)}, fee to confirm`);
    return out;
  }
  if (/^(?:please )?add\b/.test(l) && /(add ?on|fee|row|optional|retainer|deposit|kickoff)/.test(l)) {
    const n = numbersIn(t).find((q) => q.value >= 100);
    const addOn = /add ?on|optional/.test(l);
    const once = /\b(once|one time|one-time|flat|kickoff|deposit)\b/.test(t.toLowerCase()) && !/a month|monthly|per month/.test(l);
    const label =
      t
        .replace(/^(?:please\s+)?add\s+(?:an?\s+)?(?:optional\s+)?(?:add[- ]?on|row|fee)?\s*(?:for|called|named|:)?\s*/i, "")
        .replace(/[,;]?\s*(?:at|for|of|:)?\s*\$?\s?\d[\d,.]*\s?k?\b.*$/i, "")
        .replace(/[,;]\s*$/, "")
        .trim() || (addOn ? "Add-on" : once ? "One-time fee" : "Monthly fee");
    const row: MoneyRow = { id: `r${Math.random().toString(36).slice(2, 8)}`, label: label.slice(0, 80), amount: n ? n.value : null, cadence: once ? "one-time" : "monthly", ...(addOn ? { optional: true, defaultOn: false } : {}), ...(/\bcredit/.test(l) ? { credit: true } : {}), source: n ? "member" : "to confirm" };
    out.money = cleanMoney({ ...out.money, rows: [...out.money.rows, row] }, out.money);
    out.changes.push(`${addOn ? "Add-on added" : "Pricing row added"}: ${row.label}${n ? `, $${n.value.toLocaleString("en-US")} ${once ? "once" : "a month"}` : ", amount to confirm"}${addOn ? ", off by default" : ""}`);
    return out;
  }
  if ((m = l.match(/\b(?:term|minimum term|initial term)\b.*?\b(\d+|[a-z]+) months?\b/)) || (m = l.match(/^(\d+|[a-z]+) months?(?: term)?$/))) {
    const v = /^\d+$/.test(m[1]) ? Number(m[1]) : wordsToNumber(m[1]);
    if (!v || v > 120) return null;
    out.money = cleanMoney({ ...out.money, termMonths: v }, out.money);
    out.changes.push(`Term set: ${v} months`);
    return out;
  }
  if ((m = l.match(/\bnotice\b.*?\b(\d+) days?\b/)) || (m = l.match(/\b(\d+) days?(?: of)? notice\b/))) {
    out.money = cleanMoney({ ...out.money, noticeDays: Number(m[1]) }, out.money);
    out.changes.push(`Notice set: ${m[1]} days`);
    return out;
  }
  if ((m = t.match(/^(?:please\s+)?(?:the\s+)?start(?:s|\s+date)?(?:\s+is|\s+on|:)?\s+(.+)$/i))) {
    out.start = m[1].trim().slice(0, 60);
    out.changes.push(`Start date: ${out.start}`);
    return out;
  }
  return null;
}
