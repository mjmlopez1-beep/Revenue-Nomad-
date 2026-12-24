/**
 * What the member charged, read from their own proposal: a fee each month, one amount for the job, an
 * hourly rate, a first month or a first term that differs from the rest, a share of what the work brings
 * in. Only what the file says: an amount that could be the client's own money, a comparison, a late fee
 * or the price of extra work is never taken for the fee. Pure.
 */
import { words } from "./doc";
import type { Part } from "./kinds";

export interface PriceRead {
  /** What they pay each month. */
  monthly?: number;
  /** One amount for the whole job. With `monthly`, what the first term adds up to. */
  total?: number;
  /** What an hour costs, when that is how the work is sold. */
  hourly?: number;
  /** The hourly rate behind a monthly fee. */
  rate?: number;
  /** The hours a month the fee buys. */
  hours?: number;
  /** How many months the first term runs. */
  months?: number;
  /** A first month, or first few, at a price of their own. */
  first?: { amount: number; months: number };
  /** What a month costs once the first term is over. */
  then?: number;
  /** A part of what the work brings in. */
  share?: { pct: number; of: string };
  /** The first term starts again on its own ("quarter", "month"). */
  renews?: "month" | "quarter" | "year";
}

const SPELLED: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, eighteen: 18, "twenty-four": 24 };
const N = "(?:\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|eighteen|twenty-four)";
const count = (s: string): number => SPELLED[s.toLowerCase()] ?? parseInt(s, 10);
const M = "(?:US|USD\\s?)?[$€£]\\s?\\d[\\d,]*(?:\\.\\d{1,2})?(?:\\s?(?:k|mm?|million|billion)\\b)?";
const value = (s: string): number => {
  const v = parseFloat(s.replace(/[^\d.]/g, "").replace(/\.$/, ""));
  return /billion/i.test(s) ? v * 1e9 : /\d\s?(?:mm?|million)\b/i.test(s) ? v * 1e6 : /\d\s?k\b/i.test(s) ? v * 1e3 : v;
};

/** The client's own money, someone else's, or a rule about money: never what the member charges. */
const NOT_FEE = /\b(?:revenue|arr|mrr|sales|sells?|selling|sold|worth|pipeline|promised|raised|funding|payroll|salar(?:y|ies)|wages|spend(?:s|ing)?|spent|budget|costs? you|costing|lost|losing|losses|profit|margin|market rate|middle|median|full[- ]time|would cost|competitors?|deals?|deal size|ticket|patients?|customers? pays?|clinics? pays?|seats?|per seat|renewals? (?:a|per) month|saved|saving|debt|loan|invoice[sd]? (?:late|unpaid)|cash|insurance|coverage|liability|penalt(?:y|ies)|late fee|limit(?:ed)?|cap(?:ped)?|up to|not (?:to )?exceed|no more than|deposit|expenses|travel|mileage|software|licen[sc]es?|tools?)\b/i;
/** An amount that prices something other than the work itself. */
const EXTRA = /\b(?:extra|additional|beyond|outside|over and above|overage|add[- ]?ons?|optional|if you (?:want|need) more|more hours|on top|change requests?|out of scope|unplanned|weekend|rush)\b/i;
const PER_MONTH = /^\s*(?:USD\s*)?(?:\||,|:|–|—|-)?\s*(?:flat\s+)?(?:per|a|an|each|every|\/)?\s*(?:mo\b|mth\b|months?\b|monthly\b)/i;
const PER_HOUR = /^\s*(?:USD\s*)?(?:\||,)?\s*(?:per|an|a|each|\/)?\s*(?:hr\b|hours?\b|hourly\b)/i;
const PER_OTHER = /^\s*(?:USD\s*)?(?:per|a|an|each|\/)\s*(?:day|week|quarter|year|seat|user|person|head|visit|session|unit|hire|role|location|site|store|clinic|center|project|workshop|lead|deal|meeting)\b/i;
const IS_MONTHLY = /\b(?:monthly (?:fee|retainer|rate|price|investment|cost|amount)|retainer|fee (?:per|each|a) month|per month|each month|every month|a month|month(?:ly)? after)\b/i;
const IS_HOURLY = /\b(?:hourly(?: rate)?|per hour|an hour|rate per hour)\b/i;
const IS_TOTAL = /\b(?:total|in all|altogether|fixed (?:fee|price)|flat (?:fee|price)|project (?:fee|price|cost)|one[- ]time|whole (?:job|project|thing)|all in|for the (?:job|project|work)|price|fee|investment|cost)\b/i;

interface Amount {
  v: number;
  how: "month" | "hour" | "first" | "all" | "then" | "?";
  /** How sure it is that this is the fee. */
  w: number;
  extra: boolean;
  line: string;
  at: number;
  months?: number;
  hours?: number;
}
const FIRST = new RegExp(`\\b(?:first|month (?:one|1)\\b|opening|setup|set-up|onboarding|start(?:er|ing)?|initial)\\b`, "i");
const THEN = /\b(?:after(?: that)?|then|thereafter|from (?:month|day)|later|ongoing|stay on|continu\w+|phase (?:2|two)|months? \d+ (?:on|onward))\b/i;

/** Every amount in a line, with what it buys. */
function amounts(line: string, above: string, weight: number): Amount[] {
  const out: Amount[] = [];
  const cells = line.split(" | ");
  const labelled = cells.length > 1 ? cells[0] : "";
  for (const m of line.matchAll(new RegExp(M, "gi"))) {
    const v = value(m[0]);
    if (!(v >= 20) || v >= 2_000_000) continue;
    const from = m.index!;
    const after = line.slice(from + m[0].length, from + m[0].length + 60);
    const sentence = line.slice(Math.max(line.lastIndexOf(". ", from), line.lastIndexOf("; ", from), 0), (line.indexOf(". ", from) + 1 || line.length + 1) - 1);
    const before = line.slice(Math.max(0, from - 60), from);
    // "$4,200 to $6,800": a range is what a market pays, not what one member charges.
    const range = /^\s*(?:to|–|—|-)\s*[$€£]?\d/.test(after) || /[$€£]\s?\d[\d,.]*k?\s*(?:to|–|—|-)\s*$/.test(before);
    const heading = `${above} ${labelled}`;
    let how: Amount["how"] = PER_MONTH.test(after) ? "month" : PER_HOUR.test(after) ? "hour" : PER_OTHER.test(after) ? "?" : "all";
    if (how === "all" && /^\s*(?:\||$)/.test(after) && !/[$€£]/.test(before)) {
      if (IS_HOURLY.test(heading)) how = "hour";
      else if (IS_MONTHLY.test(heading)) how = "month";
    }
    if (how === "all" && /\b(?:monthly (?:fee|retainer|rate|amount)|fee (?:per|each|a) month|retainer)\b[^$€£.]{0,40}$/i.test(before)) how = "month";
    if (how === "all" && /\b(?:hourly rate|rate per hour)\b[^$€£.]{0,30}$/i.test(before)) how = "hour";
    let w = weight;
    if (NOT_FEE.test(sentence.replace(/\bbudget of\b/i, "")) && !/\b(?:fee|fees|retainer|i charge|we charge|my rate|our rate|you pay|investment)\b/i.test(sentence)) w -= 5;
    if (range) w -= 3;
    if (how === "?") w -= 4;
    if (labelled && /\b(?:fee|fees|price|retainer|rate|total|investment|cost)\b/i.test(labelled)) w += 3;
    if (/\b(?:fee|fees|retainer|i charge|we charge|flat|investment|price)\b/i.test(before)) w += 1.5;
    if (how === "month" || how === "hour") w += 2;
    if (/\b(?:my pick|recommended|most popular|best (?:fit|value)|i(?:'|’)d (?:pick|start)|we recommend)\b/i.test(`${above} ${line}`)) w += 2.5;
    const mo = line.slice(from).match(new RegExp(`\\b(?:for|over|x|×)\\s+(?:the\\s+)?(?:first\\s+)?(${N})\\s+months?\\b`, "i"));
    const hr = line.slice(from).match(/^[^.]{0,40}?\bfor (?:up to |about |around )?(\d{1,3}) hours\b/i) ?? after.match(/^\s*(?:for |at )?(?:about |around |up to )?(\d{1,3}) hours\b/i);
    // "Stage 2, from month 5 (optional)" is the next price of the same work, not an extra.
    const more = EXTRA.exec(sentence)?.[0] ?? "";
    out.push({ v, how, w, extra: !!more && !(/^optional$/i.test(more) && THEN.test(sentence)) && !/\bno extra|nothing extra|no (?:additional|added)\b/i.test(sentence), line, at: from, ...(mo ? { months: count(mo[1]) } : {}), ...(hr ? { hours: parseInt(hr[1], 10) } : {}) });
  }
  return out;
}

const TERM: [RegExp, number][] = [
  // "Stage 1, Months 1-4".
  [new RegExp(`\\b(?:months?|mos?\\.?) (?:1|one)\\s*(?:-|–|—|to|through)\\s*(${N})()\\b`, "i"), 7],
  // A row or a label: "First term | 5 months", "Term: six months".
  [new RegExp(`\\b(?:first (?:term|stretch|block|stage|run)|initial (?:term|period)|term|length|duration|engagement|minimum)\\b\\s*(?:\\||:|of|is|runs?(?: for)?|lasts?)?\\s*(?:is |for |of |at least )?(?:an? (?:initial |minimum )?)?(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|week|day|quarter|year)s?\\b`, "i"), 9],
  [new RegExp(`\\b(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|week|day|quarter|year)s?\\b[- ]*(?:first |initial |minimum )?(?:term|minimum|engagement|agreement|commitment|contract|block|retainer|to start)\\b`, "i"), 8],
  [new RegExp(`\\b(?:in |by )?blocks? of (${N}) (month|week|quarter)s?\\b`, "i"), 8],
  [new RegExp(`\\b(?:starts?|begins?|agree|commit|sign(?:ed|ing)?|runs?|works?|fixed|continues?) (?:with |to |for |up for |at )?(?:an? |the )?(?:first |initial )?(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|week|quarter|year)s?\\b`, "i"), 6],
  [new RegExp(`\\bfor (?:an? |the )?(?:first |initial |full )?(?:term of )?(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|quarter|year)s?\\b`, "i"), 5],
  [new RegExp(`\\bfor the (?:full |first |whole )(${N}) (day|week)s\\b`, "i"), 8],
  // "Six months, from March 16", or a cell that says only "6 months".
  [new RegExp(`(?:^|\\| )(${N}) (month|quarter|year)s?(?=\\s*(?:[,.:]|\\||$|from\\b|starting\\b))`, "i"), 5],
  [new RegExp(`\\b(${N})[- ](month|quarter|year)s?\\b`, "i"), 1],
];
/** How long the first term runs, in months. Only from words about the term: never "a 10-month plan", "the past year" or "in eight months". */
function termOf(rows: { text: string; part: Part; above: string }[]): number | undefined {
  let best: { n: number; w: number } | null = null;
  for (const r of rows) {
    if (r.part === "agreement" && words(r.text).length > 60) continue;
    for (const [re, w] of TERM) {
      const m = r.text.match(re);
      if (!m) continue;
      const around = r.text.slice(Math.max(0, m.index! - 24), m.index! + m[0].length + 24);
      if (/\b(?:past|last|previous|ago|within|in under|notice|warranty|after(?:wards)?|every|each|old|grew|since|earlier|later)\b/i.test(around) && w < 8) continue;
      if (/\b(?:plan|roadmap|forecast|budget|calendar|contract with|report|view|runway|warranty)\b/i.test(r.text.slice(m.index! + m[0].length, m.index! + m[0].length + 16)) && w < 8) continue;
      const unit = (m[2] || "month").toLowerCase();
      const k = count(m[1]);
      const n = unit === "month" ? k : unit === "quarter" ? k * 3 : unit === "year" ? k * 12 : unit === "week" ? Math.round(k / 4.345) : Math.round(k / 30.4);
      if (!(n >= 1 && n <= 36)) continue;
      const near = (r.part === "price" ? 3 : r.part === "terms" ? 2.5 : r.part === "agreement" ? 1 : 0) + (r.part === "proof" || r.part === "person" || r.part === "about" || r.part === "heard" ? -9 : 0);
      if (unit === "day" && w < 8 && k !== 90) continue;
      const s = w + near + (/\b(?:term|length)\b/i.test(r.above) ? 2 : 0);
      if (s >= 5 && (!best || s > best.w)) best = { n, w: s };
    }
  }
  return best?.n;
}

const OF = "revenue|sales|renewals?|collections?|collected|fees collected|new business|growth|profit|savings?|deals?|bookings?|gross margin|funds raised|placements?|billings?|receipts?|income|cash collected|what (?:we|i) bring in";
/** "7% of the renewals": the share, and what it is of, without whose it is. */
function shareOf(rows: { text: string; part: Part }[]): PriceRead["share"] | undefined {
  for (const r of rows) {
    if (!["price", "terms", "agreement", "cover"].includes(r.part)) continue;
    const m = r.text.match(new RegExp(`\\b(\\d{1,2}(?:\\.\\d+)?)\\s?(?:%|percent)\\s+(?:share\\s+)?(?:of|on)\\s+(?:[\\p{L}'’-]+\\s+){0,4}?(${OF})\\b`, "iu"));
    if (m && Number(m[1]) > 0 && Number(m[1]) <= 50 && !/\b(?:late|unpaid|overdue|interest|deposit|up front|upfront|at signing|on signing|balance)\b/i.test(r.text)) return { pct: Number(m[1]), of: m[2].toLowerCase() };
  }
  return undefined;
}

/** What the member charged, or null when the file does not say. `rows` are its lines in order, each with its part. */
export function priceOf(parts: { title: string; part: Part; body: string; label?: string }[]): PriceRead | null {
  const rows: { text: string; part: Part; above: string; k: number }[] = [];
  parts.forEach((p, k) => {
    let above = `${p.label ?? ""} ${p.title}`;
    rows.push({ text: p.title, part: p.part, above: p.label ?? "", k });
    const lines = p.body.split("\n");
    let head: string[] = [];
    let named = false;
    lines.forEach((raw, i) => {
      let text = raw.replace(/^(?:## |- )/, "");
      // "$18,500" alone on its line, over "a month, three days a week".
      const next = lines[i + 1]?.replace(/^(?:## |- )/, "") ?? "";
      if (new RegExp(`^${M}$`, "i").test(text.trim()) && /^(?:per|a|an|each|every|\/)?\s*(?:month|hour|day|week)/i.test(next)) text = `${text} ${next}`;
      const cells = text.split(" | ");
      // A table's top row names what each column holds.
      if (cells.length > 1 && !/[$€£]\s?\d/.test(text) && lines[i + 1]?.includes(" | ")) head = cells;
      if (cells.length > 1 && head.length === cells.length && /[$€£]\s?\d/.test(text)) {
        rows.push({ text, part: p.part, above: `${above} ${head[cells.findIndex((c) => /[$€£]\s?\d/.test(c))] ?? ""}`, k });
        return;
      }
      if (cells.length < 2) head = [];
      rows.push({ text, part: p.part, above, k });
      const heads = raw.startsWith("## ") || (words(text).length <= 5 && !/[$€£]/.test(text));
      // "My pick for you" over "Two days a week" over the amount: both speak of it.
      if (heads) above = named ? `${above} ${text}` : `${p.title} ${text}`;
      named = heads;
    });
  });
  const weigh: Partial<Record<Part, number>> = { price: 6, terms: 3.5, cover: 1.5, plan: 1, scope: 1, agreement: 1.5, next: 1, sign: 1.5, how: 1, letter: 1, other: 1.5 };
  const all: (Amount & { above: string })[] = [];
  for (const r of rows) for (const a of amounts(r.text, r.above, weigh[r.part] ?? -4)) all.push({ ...a, above: r.above });
  const live = all.filter((a) => a.w >= 3 && !a.extra);
  const share = shareOf(rows);
  const months = termOf(rows);
  const top = (xs: typeof live) => xs.reduce<(typeof live)[number] | null>((b, a) => (!b || a.w > b.w + 0.01 ? a : b), null);

  const monthly = live.filter((a) => a.how === "month");
  const month = top(monthly);
  const out: PriceRead = {};
  if (month) {
    out.monthly = month.v;
    if (month.hours) out.hours = month.hours;
    // Two monthly fees: one for the first term, and one for after it.
    const later = monthly.find((a) => a !== month && a.v !== month.v && a.w >= month.w - 4 && (THEN.test(a.line.slice(0, a.at)) || THEN.test(a.above)));
    const sooner = monthly.find((a) => a !== month && a.v !== month.v && a.w >= month.w - 4 && THEN.test(month.line.slice(0, month.at)) && !THEN.test(a.line.slice(0, a.at)));
    if (later) out.then = later.v;
    else if (sooner) (out.monthly = sooner.v), (out.then = month.v);
  }
  // "First month $7,700", then so much every month after.
  const start = live.find((a) => a.how !== "hour" && (FIRST.test(a.above) || FIRST.test(a.line.slice(Math.max(0, a.at - 40), a.at))) && /\bmonth\b/i.test(`${a.above} ${a.line}`) && a.v !== out.monthly);
  const after = live.find((a) => a !== start && a.how !== "hour" && /\b(?:every|each) month (?:after|from)|\bmonths? (?:2|two)\b|\bafter that\b|\bthereafter\b/i.test(`${a.above} ${a.line}`));
  if (start && after && start.v !== after.v && !out.then) {
    out.first = { amount: start.v, months: 1 };
    out.monthly = after.v;
  }
  const hour = top(live.filter((a) => a.how === "hour"));
  const totals = live.filter((a) => a.how === "all" && a.v >= 500 && a.v !== out.monthly && a.v !== out.then && a.v !== out.first?.amount);
  if (out.monthly && months && out.first) {
    const sum = out.first.amount * out.first.months + out.monthly * (months - out.first.months);
    if (totals.some((a) => Math.abs(a.v - sum) < 1)) out.total = sum;
  }
  if (out.monthly) {
    if (hour) out.rate = hour.v;
    // The first term added up: only when the sum is right.
    const sum = months ? totals.find((a) => Math.abs(a.v - out.monthly! * months) < 1) : undefined;
    if (sum) out.total = sum.v;
  } else {
    const total = top(totals.filter((a) => IS_TOTAL.test(`${a.above} ${a.line}`)));
    if (hour && (!total || hour.w > total.w + 2)) out.hourly = hour.v;
    else if (total) {
      // Parts of a price and their sum: the sum is the price.
      const same = totals.filter((a) => a.w >= total.w - 3);
      const most = same.find((a) => /\b(?:total|in all|altogether)\b/i.test(a.line)) ?? same.find((a) => same.length > 2 && Math.abs(same.filter((b) => b !== a).reduce((n, b) => n + b.v, 0) - a.v) < 1) ?? total;
      out.total = most.v;
      if (hour) out.rate = hour.v;
    } else if (hour) out.hourly = hour.v;
  }
  if (months) out.months = months;
  if (!out.hours) {
    const h = rows.filter((r) => ["price", "terms", "cover", "how"].includes(r.part)).map((r) => r.text.match(/\b(\d{1,3}) hours (?:a|per|each|every) month\b/i)?.[1]).find(Boolean);
    if (h && out.monthly) out.hours = parseInt(h, 10);
  }
  if (share) out.share = share;
  // Only where the deal is spoken of: a secret that "goes on for two years" renews nothing.
  const roll = rows.filter((r) => r.part === "price" || r.part === "terms" || (r.part === "agreement" && /\b(?:term|agreement|engagement|retainer)\b/i.test(r.text))).flatMap((r) => r.text.split(/(?<=[.;])\s+/)).filter((x) => !/\b(?:secre\w*|confiden\w*|surviv\w*|warrant\w*|insurance|licen[sc]e\w*|non[- ]?(?:compete|solicit\w*)|hires?|said in|after the last day)\b/i.test(x)).join("\n");
  const again = roll.match(/\b(?:renews?|rolls? (?:on|over)|continues?|extends?|goes on)\b[^.\n]{0,40}\b(month|quarter|year)/i)?.[1];
  if (again && (out.monthly || out.share)) out.renews = again.toLowerCase() as PriceRead["renews"];
  return out.monthly || out.total || out.hourly || out.share ? out : null;
}
