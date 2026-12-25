/**
 * A template that holds the member's own words (RN_P3_TEMPLATES): what the reader found turned into blocks, the changes
 * they tap before saving, and a saved one turned into the start of a page. Pure: the server saves (fromFile.ts), the
 * screens only show.
 *
 * The blanks: [client] is filled with the next client's name by itself, [client contact] when their contact is on file.
 * Every other one ([date], [amount], [name], [contact], [number], [your tool], [place], [detail]) waits for the member, and a page with one
 * left can't be shared (check.ts).
 */
import { CALLED, PART_MOST, sentences, type TemplateRead } from "../reader/template";
import { escName } from "../reader/names";
import type { Part } from "../reader/kinds";
import type { PriceRead } from "../reader/price";
import { SHARE_OF, billedBy, choiceWords, months, priceWords } from "./priceSay";
import { SELLS_NAME, type BlockKind, type BlockLayout, type P3Library, type PendingPart, type SavedTemplate, type TplFrom, type TplPack, type TplSells } from "./types";

/** All a template's words together. A long contract fits; a book does not. */
export const TPL_CHARS_MOST = 80_000;
export const TPL_TEMPLATES_MOST = 20;
/** The page holds three side by side. */
export const TPL_PACKS_MOST = 3;
/** One upload waits this long for "Looks right". */
export const TPL_PENDING_DAYS = 7;

const KIND: Record<Part, BlockKind> = { cover: "cover", letter: "summary", heard: "heard", outcomes: "outcomes", plan: "plan", how: "how", scope: "custom", out: "custom", needs: "custom", risks: "custom", next: "custom", other: "custom", person: "operator", about: "operator", proof: "proof", price: "investment", terms: "terms", agreement: "terms", sign: "accept" };
/** Blocks the page holds once. A second one keeps its words under its own title. */
const ONCE: readonly BlockKind[] = ["cover", "summary", "heard", "outcomes", "plan", "how", "operator", "proof", "investment", "terms", "accept"];
/** The small label over a part whose kind the page has no name for, when it says something their own title doesn't. */
const LABEL: Partial<Record<Part, [string, string]>> = { scope: ["What you get", "The work"], out: ["Not included", "Limits"], needs: ["What I need", "From you"], risks: ["Risks", "What could go wrong"], next: ["Next steps", "After this"] };
export const labelFor = (part: Part, title: string): string => {
  const [a, b] = LABEL[part] ?? ["", ""];
  return same(a, title) ? b : a;
};
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const same = (a: string, b: string) => plain(a) === plain(b);

/** What the reader found, as parts that wait for "Looks right": scrubbed words, and the lines one tap can put back. */
export function pendingParts(t: Pick<TemplateRead, "parts">): (PendingPart & { long?: true })[] {
  const out = t.parts.map((p, i): PendingPart & { long?: true } => {
    const kind = p.part === "cover" && i > 0 ? "summary" : KIND[p.part];
    const lines = p.gone.filter((g) => g.why === "name" && !g.theirs && g.names.length > 0 && g.names.length === (g.text.match(/\[name\]/g) ?? []).length);
    return {
      title: p.title.replace(/\s+/g, " ").trim().slice(0, 120) || CALLED[p.part],
      called: CALLED[p.part],
      label: p.label || labelFor(p.part, p.title),
      kind,
      from: p.from,
      body: p.body,
      ...(p.spare ? { spare: p.spare } : {}),
      ...(p.rates?.length ? { rates: p.rates } : {}),
      ...(lines.length ? { lines: lines.map((g) => ({ text: g.text, at: g.at, ...(g.s !== undefined ? { s: g.s } : {}), ...(g.mark ? { mark: g.mark } : {}), n: g.names.length })) } : {}),
      ...(p.long ? { long: true as const } : {}),
    };
  });
  // Too much for one template: the longest part goes first, and the member is told.
  for (let all = out.reduce((n, p) => n + p.body.length + (p.spare?.length ?? 0), 0); all > TPL_CHARS_MOST; ) {
    const spare = out.filter((p) => p.spare).sort((a, b) => b.spare!.length - a.spare!.length)[0];
    if (spare) {
      all -= spare.spare!.length;
      delete spare.spare;
      continue;
    }
    const big = [...out].sort((a, b) => b.body.length - a.body.length)[0];
    all -= big.body.length;
    Object.assign(big, { body: "", from: big.kind === "investment" ? big.from : "new", long: true });
    delete big.lines;
    delete big.rates;
  }
  return out;
}

/** Their rules on paying with their own amounts in them: "Extra days are [amount]" is "Extra days are $640". */
export function withRates(body: string, rates: string[] | undefined): string {
  let n = 0;
  return rates?.length ? body.replace(/\[amount\]/g, () => rates[n++] ?? "[amount]") : body;
}

/** A name's place in someone's words, whatever case it is written in. */
const naming = (name: string) => new RegExp(`(?<![\\p{L}\\d])${escName(name)}(?![\\p{L}\\d])`, "iu");
const markOf = (l: string) => l.match(/^(?:## |- )/)?.[0] ?? "";
/** Words without anything that names this person or company: the sentence goes, the rest of the line stays. */
export function without(body: string, name: string): string {
  const hit = naming(name);
  return body
    .split("\n")
    .flatMap((l) => {
      if (!hit.test(l)) return [l];
      const mark = markOf(l);
      const left = l.includes(" | ") || mark === "## " ? "" : sentences(l.slice(mark.length)).filter((s) => !hit.test(s)).join(" ").trim();
      return left ? [mark + left] : [];
    })
    .join("\n");
}
/** A line that came out goes back where it stood, with its names in place of the blanks. */
function put(body: string, g: { text: string; at: number; s?: number; mark?: string }, names: string[]): string {
  const lines = body ? body.split("\n") : [];
  let n = 0;
  const text = g.text.replace(/\[name\]/g, () => names[n++] ?? "[name]");
  const at = Math.min(g.at, lines.length);
  if (g.s !== undefined && lines[at] !== undefined && !lines[at].includes(" | ") && markOf(lines[at]) !== "## ") {
    const mark = markOf(lines[at]);
    const said = sentences(lines[at].slice(mark.length));
    said.splice(Math.min(g.s, said.length), 0, text);
    lines[at] = mark + said.join(" ");
  } else lines.splice(at, 0, `${g.mark ?? ""}${text}`);
  return lines.join("\n");
}

/** What the member tapped on the check screen. Rows by their number, never by their words. */
export interface TplChanges {
  /** What it sells, when Merlin read it wrong. */
  sells?: TplSells;
  /** A part kept in their words, or written new each time. */
  from?: Record<number, "yours" | "new">;
  /** Parts left out of the template. */
  off?: number[];
  /** Lines put back: the part, the line, and the names for its blanks. */
  back?: { p: number; l: number; names: string[] }[];
  /** Names taken out of the words that stay. */
  drop?: string[];
  price?: PriceRead | null;
  /** The packages as they left them. Fewer than two: none, and `price` stands alone. */
  packs?: TplPack[];
}
/** A row of figures: "90+ bookkeepers | 11 carriers served". */
const FIGURE = /^\W*\d[\d,.]*\s?(?:\+|%|x|k|m)?\s+\p{L}/iu;
/** The parts as the member left them. `refuse` says no to a name that is the old client's. */
export function changed(parts: PendingPart[], c: TplChanges, refuse: (name: string) => boolean): PendingPart[] {
  const drop = (c.drop ?? []).filter((x) => x.trim().length >= 2);
  return parts.flatMap((p0, i) => {
    if (c.off?.includes(i)) return [];
    const p = structuredClone(p0);
    p.body = withRates(p.body, p.rates);
    delete p.rates;
    // Every line of a part may have come out for one name. Said to be theirs, it is their part again.
    const backs = (c.back ?? []).filter((b) => b.p === i && p.lines?.[b.l] && b.names.length === p.lines[b.l].n && !b.names.some((x) => refuse(x) || drop.some((d) => same(d, x))));
    if (backs.length && p.from === "new" && p.kind !== "investment") (p.from = "yours"), (p.body = p.spare ?? "");
    // From the last line up, so an earlier one still stands where it did.
    for (const b of backs.sort((x, y) => p.lines![y.l].at - p.lines![x.l].at || y.l - x.l)) p.body = put(p.body, p.lines![b.l], b.names);
    const want = c.from?.[i];
    if (want === "new" && p.from === "yours") (p.from = "new"), (p.body = "");
    if (want === "yours" && p.from === "new" && p.spare) (p.from = "yours"), (p.body = p.spare);
    delete p.spare;
    delete p.lines;
    for (const d of drop) {
      p.body = without(p.body, d);
      if (naming(d).test(p.title)) p.title = p.called;
    }
    if (p.from === "yours" && !/[\p{L}\d]/u.test(p.body)) p.from = "new";
    return [p];
  });
}

/** The parts as a template's blocks: one of each kind the page holds once, and the rest under their own titles. */
export function blocksOf(parts: PendingPart[]): SavedTemplate["blocks"] {
  const seen = new Set<BlockKind>();
  const out: SavedTemplate["blocks"] = [];
  for (const p of parts) {
    let kind = p.kind;
    if (seen.has(kind) && ONCE.includes(kind)) {
      const first = out.find((b) => b.kind === kind)!;
      // Their rules on paying may stand in two places. The page signs once, and shows its stories once.
      if (kind === "investment" && p.body && !first.body?.includes(p.body)) first.body = [first.body, p.body].filter(Boolean).join("\n");
      if (["investment", "accept", "proof", "cover"].includes(kind) || !p.body) continue;
      kind = "custom";
    }
    seen.add(kind);
    const layout = kind !== "custom" && p.from === "yours" ? layoutFor(kind, p.body) : undefined;
    out.push({ kind, title: p.title, from: p.from, ...(p.body ? { body: p.body } : {}), ...(layout ? { layout } : {}), ...(kind === "custom" ? { label: p.kind === "custom" ? p.label : labelFor("other", p.title) } : {}) });
  }
  return out;
}
/** How a kept part is drawn: steps that open only when it is a plain list of steps. */
function layoutFor(kind: BlockKind, body: string): BlockLayout | undefined {
  if (kind !== "plan" && kind !== "how" && kind !== "operator") return undefined;
  const lines = body.split("\n").filter((l) => l.trim());
  const listed = lines.length >= 2 && lines.length <= 12 && lines.every((l) => /^- .{2,90}?(?:: | - )/.test(l));
  if (kind === "operator") return lines.some((l) => l.startsWith("## ") || l.includes(" | ")) ? "text" : "bio";
  return listed ? (kind === "plan" ? "timeline" : "features") : "text";
}

/** What came out, counted: "1 client, 3 people, 4 prices, 6 dates". */
export function takenWords(t: TemplateRead["taken"]): string {
  const n = (k: number, one: string, many: string) => (k ? [`${k} ${k === 1 ? one : many}`] : []);
  return [...n(t.companies.length, "client", "companies"), ...n(t.people.length, "person", "people"), ...n(t.prices, "price", "prices"), ...n(t.dates, "date", "dates"), ...n(t.contacts, "address", "addresses"), ...n(t.notes, "note", "notes")].join(", ");
}
const amount = (v: unknown, most: number): number | undefined => {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 && n <= most ? Math.round(n * 100) / 100 : undefined;
};
/** A price as it is kept: only amounts a proposal can have. */
export function cleanPrice(raw: unknown): PriceRead | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const f = (r.first && typeof r.first === "object" ? r.first : {}) as Record<string, unknown>;
  const sh = (r.share && typeof r.share === "object" ? r.share : {}) as Record<string, unknown>;
  const out: PriceRead = {};
  for (const k of ["monthly", "total", "hourly", "daily", "weekly", "quarterly", "yearly", "rate", "then"] as const) if (amount(r[k], 10_000_000)) out[k] = amount(r[k], 10_000_000);
  if (amount(r.hours, 744)) out.hours = amount(r.hours, 744);
  if (amount(r.days, 999)) out.days = Math.round(amount(r.days, 999)!);
  if (amount(r.months, 120)) out.months = Math.round(amount(r.months, 120)!);
  if (amount(f.amount, 10_000_000)) out.first = { amount: amount(f.amount, 10_000_000)!, months: Math.round(amount(f.months, 120) ?? 1), ...(f.once === true ? { once: true as const } : {}) };
  if (amount(sh.pct, 100)) out.share = { pct: amount(sh.pct, 100)!, of: SHARE_OF.find((w) => w === sh.of) ?? "revenue" };
  if (r.sign === "£" || r.sign === "€" || r.sign === "CHF ") out.sign = r.sign;
  if (r.renews === "month" || r.renews === "quarter" || r.renews === "year") out.renews = r.renews;
  if (out.then) {
    // "Months 1 to 3: $9,000 a month. From month 4: $4,000": two steps of one price.
    if (!out.first && out.monthly && out.months && out.monthly !== out.then) {
      out.first = { amount: out.monthly, months: out.months };
      out.monthly = out.then;
      delete out.months;
    } else if (out.first || !out.monthly) out.monthly = out.then;
    delete out.then;
  }
  return billedBy(out) || out.first || out.share ? out : null;
}
/** Packages as they are kept: two or three, each with a name and an amount of its own, at most one recommended. */
export function cleanPacks(raw: unknown): TplPack[] {
  const out = (Array.isArray(raw) ? raw : []).slice(0, TPL_PACKS_MOST).flatMap((x): TplPack[] => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const name = String(r.name ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    const price = cleanPrice(r.price);
    const said = (v: unknown, most: number) => String(v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, most);
    const about = said(r.about, 200);
    const has = (Array.isArray(r.has) ? r.has : []).slice(0, 8).map((x) => said(x, 90)).filter(Boolean);
    return name && price && billedBy(price) ? [{ name, price, ...(r.pick === true ? { pick: true as const } : {}), ...(about ? { about } : {}), ...(has.length ? { has } : {}) }] : [];
  });
  out.forEach((p, i) => i !== out.findIndex((q) => q.pick) && delete p.pick);
  return out.length > 1 ? out : [];
}
type FeeRow = { label: string; amount: number | null; cadence: "one-time" | "monthly" | "quarterly" | "annually"; fromMonth?: number; toMonth?: number };
/** One price as the page's fee rows. The page adds up months, quarters and years, in dollars: anything else waits as an amount to fill in, with their price beside it. */
function feeRows(p: PriceRead, label: string, sells?: TplSells): FeeRow[] {
  const say = (x: PriceRead): FeeRow[] => [{ label: `${label}, ${choiceWords(x)}`, amount: null, cadence: "one-time" }];
  if (p.sign) return say(p);
  const monthly = p.monthly ?? p.then ?? (p.hourly && p.hours && !p.total ? p.hourly * p.hours : undefined);
  const rows: FeeRow[] = [];
  // Only what the paper calls a fee of its own is paid on top of the first month. "Month 1: $7,700, then $3,500" is month 1.
  const apart = !!p.first?.once;
  if (p.first && apart) rows.push({ label: sells === "audit" ? "Audit" : "Set-up", amount: p.first.amount, cadence: "one-time" });
  else if (p.first) rows.push({ label: monthly && p.first.months === 1 ? "First month" : `First ${months(p.first.months)}`, amount: p.first.amount, cadence: "monthly", toMonth: p.first.months });
  if (monthly) rows.push({ label, amount: monthly, cadence: "monthly", ...(p.first && !apart ? { fromMonth: p.first.months + 1 } : {}) });
  else if (p.quarterly) rows.push({ label, amount: p.quarterly, cadence: "quarterly" });
  else if (p.total && !p.first) rows.push({ label: p.daily && p.days ? `${label}, ${p.days} days` : label, amount: p.total, cadence: "one-time" });
  else if (p.yearly) rows.push({ label, amount: p.yearly, cadence: "annually" });
  else if (billedBy(p)) rows.push(...say({ hourly: p.hourly, daily: p.daily, weekly: p.weekly }));
  return rows;
}
/** The fee rows a page starts with: what they usually charge for this, theirs to change. Packages stay packages: the client picks one. */
export function rowsFor(t: Pick<SavedTemplate, "price" | "packs" | "role" | "sells">): { rows: Record<string, unknown>[]; termMonths: number | null; options?: Record<string, unknown>[] } {
  const label = t.role || (t.sells ? SELLS_NAME[t.sells] : "") || "Monthly fee";
  const theirs = (rows: FeeRow[]) => rows.map((r) => ({ ...r, source: "member" }));
  if (t.packs && t.packs.length > 1) {
    const terms = new Set(t.packs.map((k) => k.price.months ?? null));
    return {
      rows: t.packs.flatMap((k, i) => theirs(feeRows(k.price, k.name, t.sells)).map((r) => ({ ...r, option: `o${i + 1}` }))),
      termMonths: terms.size === 1 ? [...terms][0] : null,
      options: t.packs.map((k, i) => ({ id: `o${i + 1}`, name: k.name, ...(k.pick ? { recommended: true } : {}), ...(k.about ? { about: k.about } : {}), ...(k.has?.length ? { features: k.has } : {}) })),
    };
  }
  return t.price ? { rows: theirs(feeRows(t.price, label, t.sells)), termMonths: t.price.months ?? null } : { rows: [], termMonths: null };
}

/** What a page can't be shared with. [client] and [client contact] are here for when no name was on file. */
export const TPL_BLANK = /\[(?:client contact|client|contact|date|amount|name|number|your tool|place|detail)\]/g;
export const blanksIn = (text: string): string[] => text.match(TPL_BLANK) ?? [];
const FILL: Record<string, string> = { "[client]": "their name", "[client contact]": "who you work with", "[contact]": "a contact", "[date]": "a date", "[amount]": "an amount", "[name]": "a name", "[number]": "a number", "[your tool]": "your tool", "[place]": "a place", "[detail]": "a detail" };
/** What is still open in a block, for the ready list: "add a date", "add a date and 2 more". */
export function blankWords(text: string): string | null {
  const all = blanksIn(text);
  return all.length ? `add ${FILL[all[0]]}${all.length > 1 ? ` and ${all.length - 1} more` : ""}` : null;
}
/** A line made of cells reads as a list on the page: "Read the bills | 1 to 2 weeks | Do first" is "Read the bills: 1 to 2 weeks, Do first". */
export function pageText(body: string): string {
  const lines = body.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(" | ") || lines[i].startsWith("## ")) {
      out.push(lines[i]);
      continue;
    }
    const rows: string[][] = [];
    for (; i < lines.length && lines[i].includes(" | ") && !lines[i].startsWith("## "); i++) rows.push(lines[i].replace(/^- /, "").split(" | ").map((c) => c.trim()));
    i--;
    const short = (c: string) => c.split(/\s+/).length <= 4 && !/\d/.test(c) && !/[.!?]$/.test(c);
    const head = rows.length >= 3 && rows[0].every(short) && rows.slice(1).some((r) => !r.every(short)) ? rows.shift()! : null;
    for (const r of rows) {
      // Three figures side by side weigh the same.
      if (r.length > 1 && r.every((c) => FIGURE.test(c))) {
        out.push(...r.map((c) => `- ${c}`));
        continue;
      }
      // "01 | Read the bills": the number belongs to the name after it.
      const cells = /^\W*\d{1,2}\W*$/.test(r[0]) && r.length > 2 ? r.slice(1) : r;
      const heads = head ? head.slice(head.length - cells.length) : [];
      const rest = cells.slice(1).map((c, k) => (heads[k + 1] && cells.length > 2 && c ? `${heads[k + 1]}: ${c}` : c)).filter(Boolean);
      out.push(`- ${cells[0] ? `**${cells[0]}**` : ""}${cells[0] && rest.length ? ": " : ""}${rest.join(". ")}`);
    }
  }
  // The page shows a line that follows another as the same paragraph: words that stood apart stay apart.
  return out.reduce((x, l, k) => (k && !/^(?:- |## )/.test(l) && !/^(?:- |## )/.test(out[k - 1]) ? `${x}\n\n${l}` : k ? `${x}\n${l}` : l), "");
}
/** A part's words for this client. */
export const filled = (body: string, client: string, contact: string): string => {
  const x = client ? body.replace(/\[client\]/g, () => client) : body;
  return contact ? x.replace(/\[client contact\]/g, () => contact) : x;
};

/** The library as the app gets it. Off: what it always held. On: what each template sells and keeps, without the words. */
export function slimLibrary(l: P3Library, on: boolean): P3Library {
  return {
    blocks: l.blocks,
    templates: l.templates.map((t) => ({
      id: t.id,
      name: t.name,
      blocks: t.blocks.map((b) => ({ kind: b.kind, title: b.title, ...(b.layout ? { layout: b.layout } : {}), ...(b.style ? { style: b.style } : {}), ...(on && b.from ? { from: b.from } : {}) })),
      at: t.at,
      ...(on && t.sells ? { sells: t.sells } : {}),
      ...(on && t.price ? { price: t.price } : {}),
      ...(on && t.packs ? { packs: t.packs } : {}),
      ...(on && t.role ? { role: t.role } : {}),
      ...(on && t.source ? { source: t.source } : {}),
    })),
  };
}
export { CALLED, PART_MOST, priceWords };
export type { Part, PriceRead, TplFrom };
