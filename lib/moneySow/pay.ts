/**
 * Every sum of money in a file, and what it is: the fee, a one-time fee, the total, a part payment, extra work by the hour, the
 * old price, or not the member's pay at all (an ad budget, a sales goal, insurance, a cap). Read from the words around each one.
 * `strong` only when the file itself says it is what the client pays, with nothing left open. Pure.
 */
import { amountsIn, datesIn, monthsOf, NUMBER_WORDS, spansIn, wordsToNumber, type Amount, type Written } from "./values";
import { blockAt, cellAt, isOpen, partAt, sentenceAt, type FileText } from "./text";

export type Per = "month" | "quarter" | "year" | "week" | "day" | "hour";
export type Role = "fee" | "total" | "once" | "part" | "extra" | "old" | "not" | "loose";
export interface Price extends Amount {
  per: Per | null;
  role: Role;
  strong: boolean;
  /** "about $8,000 a month": what the hours come to, not the price. */
  about?: true;
  /** Still in [brackets]. */
  open?: true;
  /** The months it is paid for, counted from the first: [1, 3], or [4, null] for "after that". */
  months?: [number, number | null];
  /** Paid from this day on ("$9,000 a month from January 1, 2027"). */
  from?: Written;
  /** What the file calls it: "Option B", "Two days a week", "Set-up". */
  label: string;
  /** Marked as the one to take. */
  best?: true;
}

const UNIT: Record<string, Per> = { month: "month", mo: "month", mth: "month", monthly: "month", pcm: "month", "p/m": "month", quarter: "quarter", qtr: "quarter", quarterly: "quarter", year: "year", yr: "year", annum: "year", annually: "year", yearly: "year", annual: "year", week: "week", wk: "week", weekly: "week", day: "day", diem: "day", daily: "day", hour: "hour", hr: "hour", hourly: "hour" };
const TAX = "(?:,?\\s*\\(?(?:plus|\\+|excluding|excl\\.?|ex|exclusive of|before|including|incl\\.?)\\s+(?:gst|vat|hst|(?:applicable |any |sales )?tax(?:es)?)\\)?,?)?";
const AFTER = new RegExp(`^\\)?\\s*(?:\\(?(?:usd|us dollars?|u\\.s\\. dollars?|cad|aud|eur|gbp)\\)?)?\\s*(?:\\([^()]{0,14}\\d[^()]{0,10}\\)\\s*)?${TAX}\\s*(?:/\\s*|per\\s+|an?\\s+|each\\s+|every\\s+|for each\\s+|for every\\s+)(?:calendar\\s+|full\\s+|billing\\s+|working\\s+)?(month|mo|mth|quarter|qtr|year|yr|annum|week|wk|day|diem|hour|hr)s?\\b`, "i");
const ADVERB = new RegExp(`^\\)?\\s*${TAX},?\\s*(monthly|quarterly|annually|yearly|weekly|daily|hourly|pcm|p/m)\\b`, "i");
const LATE = /^[^.;|$€£]{0,90}?\b(?:(?:of\s+)?(?:each|every)\s+(?:calendar\s+)?month|per\s+(?:calendar\s+)?month|(?:paid|payable|billed|invoiced|due|charged)\s+monthly|monthly\s+in\s+(?:advance|arrears)|(?:1st|first)(?:\s+(?:business\s+)?day)?\s+of\s+(?:the|each|every)\s+month)\b/i;
const PAYS = "(?:fee|retainer|rate|price|payment|investment|amount|charge|cost|compensation|installment|instalment|billing)s?";
const BEFORE: [RegExp, Per][] = [
  [new RegExp(`\\b(?:monthly\\s+(?:[a-z'-]+\\s+){0,3}?${PAYS}|${PAYS}\\s+(?:per|each|every|a)\\s+(?:calendar\\s+)?month|(?:each|every|per)\\s+(?:calendar\\s+)?month)\\b[^$€£]{0,90}$`, "i"), "month"],
  [new RegExp(`\\b(?:hourly\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}|${PAYS}\\s+(?:per|an)\\s+hour)\\b[^$€£]{0,60}$`, "i"), "hour"],
  [new RegExp(`\\bquarterly\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}\\b[^$€£]{0,60}$`, "i"), "quarter"],
  [new RegExp(`\\b(?:annual|yearly)\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}\\b[^$€£]{0,60}$`, "i"), "year"],
  [new RegExp(`\\bweekly\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}\\b[^$€£]{0,60}$`, "i"), "week"],
  [new RegExp(`\\b(?:daily|day)\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}\\b[^$€£]{0,60}$`, "i"), "day"],
];
/** What a table's head or a heading above says about the sums under it. */
const LABEL: [RegExp, Per][] = [
  [/\b(?:monthly|per month|a month|each month|\/\s?mo(?:nth)?)\b/i, "month"],
  [/\b(?:hourly|per hour|an hour|\/\s?h(?:ou)?r)\b/i, "hour"],
  [/\b(?:quarterly|per quarter)\b/i, "quarter"],
  [/\b(?:annual|annually|yearly|per year)\b/i, "year"],
  [/\b(?:weekly|per week)\b/i, "week"],
  [/\b(?:daily|per day|day rate)\b/i, "day"],
];

const FEE = /\b(?:retainers?|fees?|compensation|rates?|investment|pric(?:e|es|ing)|pays?|payments?|payable|paid|invoiced?|invoices|bill(?:ed|s|ing)?|charge[sd]?|costs?|engagement|professional services|consulting services)\b/gi;
/** Money that is not the member's pay, whatever else the sentence says. */
const NEVER = /\b(?:late (?:payment )?(?:fees?|charges?)|success fees?|referral fees?|finder'?s fees?|cancell?ation fees?|termination fees?|legal fees|attorneys'? fees|auditor'?s'? fees|filing fees|platform fees?|software fees?|agency fees?|media (?:spend|budget|buy)|ad(?:vertising)? (?:spend|budget)|insurance|liabilit\w+|per claim|per occurrence|in (?:the )?aggregate|capped|cap of|not (?:to )?exceed|limited to|penalt(?:y|ies)|interest|commissions?|bonus(?:es)?|signing bonus|equity|stock|line of credit|credit line|loan|debt|salar(?:y|ies))\b/i;
const OTHER = /\b(?:ads?|advertis\w+|meta|google|linkedin|spen(?:d|t|ding)|revenue|sales|orders?|arr|mrr|pipeline|bookings?|raised|funding|saved?|savings|expenses?|travel|mileage|hotels?|airfare|reimburs\w+|goals?|targets?|grew|grow|customers?|leads?|users?|seats?|licen[cs]es?|software|tools?|subscriptions?|hosting|refund(?:s|ed)?|deposits?|threshold|under|over|budgets?|agency|staff|taxes|payroll|grants?|profits?|margins?|losses|lost|quotes|deals?|demos?)\b/gi;
const EXTRA = /\b(?:additional|extra|outside|beyond|overages?|overtime|exceed\w*|in excess|out[- ]of[- ]scope|over and above|(?:above|over) (?:the |those |these |this )?(?:\d+|retainer|allotted|included|monthly)|change orders?|ad[- ]hoc|(?:any )?other work|any (?:further |additional )?work|further work|more hours|after[- ]hours|rush|add-?ons?|optional|(?:as|if|when|where) (?:\w+ )?(?:is |are )?(?:needed|requested|required)|(?:up)?on request|t&m|time and materials?)\b/i;
const TOTAL = /\b(?:totals?|altogether|in all|overall|contract value|sum of)\b/i;
const ONCE = /\b(?:one[- ]?time|one[- ]?off|lump[- ]sum|flat|fixed|project (?:fee|price|cost)|set-?up|up-?front|once|onboarding|kick-?off|discovery|assessment|audit|diagnostic)\b/i;
const PART = /\b(?:installments?|instalments?|milestones?|(?:first|second|third|fourth|last|final|remaining|initial) (?:part|payment|half|third|invoice)|half|balance|deposit|to start|on (?:signing|signature|day \w+|delivery|completion|acceptance)|(?:two|three|four|five|six|equal|\d) (?:equal )?(?:parts|payments))\b/i;
const BEST = /\b(?:recommend(?:ed|s)?|most popular|best (?:fit|value)|our pick|i'?d (?:pick|choose|suggest)|my (?:pick|suggestion)|suggested)\b/i;
/** Parts of a file that never hold the member's own pay. */
const NOWHERE = new Set(["proof", "person", "about", "heard", "outcomes", "needs", "risks", "out"]);

const N = `(?:\\d{1,2}|${NUMBER_WORDS})`;
const num = (s: string) => (/^\d/.test(s) ? Number(s) : wordsToNumber(s) ?? 0);
/** The months a sum is paid for, from the words beside it. */
export function monthsSaid(s: string): [number, number | null] | null {
  let m = s.match(new RegExp(`\\bmonths?\\s+(${N})\\s*(?:-|to|through|thru|and|&)\\s*(${N})\\b`, "i"));
  if (m) return [num(m[1]), num(m[2])];
  m = s.match(new RegExp(`\\b(?:after|following)\\s+(?:the\\s+)?(?:(?:first|initial)\\s+)?(${N})\\s+months?\\b`, "i")) ?? s.match(new RegExp(`\\bafter\\s+month\\s+(${N})\\b`, "i"));
  if (m) return [num(m[1]) + 1, null];
  m = s.match(new RegExp(`\\b(?:first|initial)\\s+(${N})\\s+months?\\b`, "i"));
  if (m) return [1, num(m[1])];
  if (/\bfirst\s+month\b/i.test(s)) return [1, 1];
  m = s.match(new RegExp(`\\b(?:from|starting|beginning|as of)\\s+month\\s+(${N})\\b|\\bmonth\\s+(${N})\\s*(?:\\+|on\\b|onwards?\\b|and (?:after|on)\\b)`, "i"));
  if (m) return [num(m[1] ?? m[2]), null];
  m = s.match(new RegExp(`\\bmonth\\s+(${N})\\b`, "i"));
  if (m) return [num(m[1]), num(m[1])];
  if (/\b(?:thereafter|after that|afterwards?|from then on|subsequent(?:ly)?|(?:for )?(?:the )?(?:remaining|remainder|rest)|following months|every month after|each month after)\b/i.test(s)) return [0, null];
  return null;
}

const near = (s: string, at: number, end: number, re: RegExp): number => {
  let best = Infinity;
  for (const m of s.matchAll(re)) best = Math.min(best, m.index >= end ? m.index - end : m.index + m[0].length <= at ? at - (m.index + m[0].length) : 0);
  return best;
};
const has = (re: RegExp, s: string) => s.search(re) >= 0;
const short = (s: string) => s.trim().split(/\s+/).length <= 8 && !/[$€£]|\d{3}/.test(s);

const kept = new WeakMap<FileText, Price[]>();
/** Every sum in the file, in order, with what it is. */
export function pricesIn(f: FileText): Price[] {
  const was = kept.get(f);
  if (was) return was;
  const all = amountsIn(f.text).filter((a) => !blockAt(f, a.at)?.order);
  const out: Price[] = [];
  all.forEach((a, i) => {
    const b = blockAt(f, a.at)!;
    const k = f.blocks.indexOf(b);
    const cellOf = (blk: typeof b, n: number) => (blk?.cells?.[n] ? f.text.slice(blk.cells[n].at, blk.cells[n].end) : "");
    let from: number;
    let to: number;
    let label = "";
    let head = "";
    let below = "";
    const c = b.cells?.findIndex((x) => a.at >= x.at && a.end <= x.end) ?? -1;
    if (b.cells && c >= 0) {
      ({ at: from, end: to } = cellAt(f, a.at) ?? b.cells[c]);
      // The row's own name, and the head of the column.
      if (c > 0 && !amountsIn(cellOf(b, 0)).length) label = cellOf(b, 0);
      for (let j = k - 1; j >= 0 && j >= k - 12 && f.blocks[j].cells?.length === b.cells.length; j--) {
        const h = cellOf(f.blocks[j], c);
        if (!amountsIn(h).length && short(h)) head = `${h} ${head}`;
      }
      if (f.blocks[k + 1]?.cells?.length === b.cells.length) below = cellOf(f.blocks[k + 1], c);
      // The rest of the row says when: "Month 1", "Months 2 to 12".
      label = [label, ...b.cells.map((_, j) => cellOf(b, j)).filter((t, j) => j !== c && j > 0 && !amountsIn(t).length)].filter(Boolean).join(" ");
    } else {
      const s = sentenceAt(f, a.at);
      from = s.at;
      to = s.end;
      // A sentence's words are shared out between its sums: each has those up to the last comma or "and" before the next.
      const before = all[i - 1];
      const next = all[i + 1];
      const cut = (x: number, y: number) => {
        const gap = f.text.slice(x, y);
        let at = -1;
        for (const m of gap.matchAll(/[;,|]\s|\s(?:and|then|plus|but|or|to)\s/gi)) at = m.index + (/^\s(?:to|or)\s$/i.test(m[0]) ? 0 : m[0].length);
        return at < 0 ? y : x + at;
      };
      if (before && before.at >= s.at && before.end <= a.at) from = cut(before.end, a.at);
      if (next && next.at < s.end) to = Math.max(a.end, cut(a.end, next.at));
      // "Fee. $7,250 per month": the bold words it opens with, or the short line above.
      const lead = s.at - b.at < 160 ? f.text.slice(b.at, s.at).trim() : "";
      if (/[.!?;]["')]?$/.test(lead) && short(lead)) label = lead;
      const up = f.blocks[k - 1];
      if (s.at - b.at < 2 && up && !up.cells && !up.edge) {
        const t = f.text.slice(up.at, up.end);
        if (short(t)) head = t;
      }
      const down = f.blocks[k + 1];
      if (down && !down.cells && b.end - a.end < 2) below = f.text.slice(down.at, Math.min(down.end, down.at + 60));
    }
    const zone = f.text.slice(from, to);
    const at = a.at - from;
    const end = a.end - from;
    const pre = zone.slice(0, at);
    const post = zone.slice(end);
    const s = sentenceAt(f, a.at);
    const whole = f.text.slice(s.at, s.end);
    const says = `${label} ${head}`;
    const total = TOTAL.test(pre.slice(-60)) || /^\)?\s*,?\s*(?:in total|total|altogether|all in|overall)\b/i.test(post) || (TOTAL.test(label) && !/monthly/i.test(label));
    const unit = (post.match(AFTER) ?? post.match(ADVERB))?.[1] ?? (below.match(AFTER) ?? below.match(ADVERB))?.[1];
    let per: Per | null = unit ? UNIT[unit.toLowerCase()] : null;
    const once = !per && (ONCE.test(zone) || ONCE.test(says));
    if (!per && !total) per = BEFORE.find(([re]) => re.test(pre))?.[1] ?? null;
    if (!per && !total && !once) per = LABEL.find(([re]) => re.test(head) || re.test(label))?.[1] ?? (LATE.test(post) ? "month" : null);

    const part = partAt(f, a.at);
    // "from $8,500 to $9,500 per month": the second sum has the words of the first.
    const rose = !!all[i - 1] && /\bfrom\s*$/i.test(f.text.slice(Math.max(s.at, all[i - 1].at - 8), all[i - 1].at)) && /^[^$€£.;]{0,40}\bto\s*(?:US)?$/i.test(f.text.slice(all[i - 1].end, a.at));
    const fee = Math.min(near(zone, at, end, FEE), has(FEE, says) ? 25 : Infinity, rose && has(FEE, whole) ? 25 : Infinity);
    const other = Math.min(near(zone, at, end, OTHER), short(label) && has(OTHER, label) && !b.cells ? 10 : Infinity);
    const old = /\b(?:previous(?:ly)?|prior|former(?:ly)?|old|original(?:ly)?|existing|instead of|in place of|replac(?:es|ing)(?: the)?)\b[^$.;]{0,60}$/i.test(pre) || /\b(?:was|were|had been)\s*$/i.test(pre) || (/\bfrom\s*$/i.test(pre) && !!all[i + 1] && /^[^$€£.;]{0,40}\bto\s*(?:US)?$/i.test(f.text.slice(a.end, all[i + 1].at)));
    let role: Role = "loose";
    if (NEVER.test(zone) || NEVER.test(says) || (part && NOWHERE.has(part.part) && !/\b(?:my|our|the) (?:monthly |hourly |fixed )?(?:fee|retainer|rate) (?:is|of|will be)\b/i.test(whole)) || a.cents >= 1.5e8) role = "not";
    else if (other < fee && other < 60) role = "not";
    else if (old) role = "old";
    else if (EXTRA.test(zone) || (EXTRA.test(whole) && per === "hour")) role = "extra";
    else if (total && per !== "month" && per !== "hour") role = "total";
    else if (per) role = "fee";
    else if (once) role = "once";
    else if (fee < Infinity || part?.part === "price") role = PART.test(zone) ? "part" : "loose";
    const sums = role === "fee" || role === "total" || role === "once";
    const open = isOpen(f, a.at, a.end);
    const said = monthsSaid(zone) ?? monthsSaid(label);
    const day = datesIn(zone).find((d) => /\b(?:from|starting|beginning|effective|as of|on|after)\s+(?:the\s+)?(?:\w+day,?\s+)?$/i.test(zone.slice(0, d.at)));
    const grows = /\b(?:increase[sd]?|rise[sn]?|becomes?|changes?|goes? up|new|will be|steps? up|moves? to)\b/i.test(whole);
    out.push({
      ...a,
      per,
      role,
      strong: sums && !a.odd && !open && (fee < Infinity || (part?.part === "price" && part.named) || once || (per === "hour" && role === "fee" && /\b(?:at|for)\s*(?:a rate of\s*)?$/i.test(pre))),
      label: [label, head].map((x) => x.trim()).find(Boolean) ?? "",
      ...(per && /\b(?:estimated?|approx(?:imately)?|roughly|around|averag\w+|works out)\b[^$]{0,30}$/i.test(pre) ? { about: true as const } : {}),
      ...(open ? { open: true as const } : {}),
      ...(said ? { months: said } : {}),
      ...(day && grows ? { from: day } : {}),
      ...(BEST.test(whole) || BEST.test(says) ? { best: true as const } : {}),
    });
  });
  // The parts of a price that add up to it: "$54,000 in three parts of $18,000".
  for (const whole of out.filter((p) => (p.role === "once" || p.role === "total") && !p.per)) {
    const others = out.filter((p) => p !== whole && !p.per && p.cents < whole.cents && ["loose", "part", "once"].includes(p.role));
    const sum = others.reduce((n, p) => n + p.cents, 0);
    const parts = others.length > 1 && sum === whole.cents ? others : others.filter((p) => { const s = sentenceAt(f, p.at); return PART.test(f.text.slice(s.at, s.end)) && whole.cents % p.cents === 0; });
    for (const p of parts) (p.role = "part"), (p.strong = false);
  }
  // "$18,500 a month. 4 months. $74,000 in total": the sums say it themselves.
  const long = new Set(spansIn(f.text).map(monthsOf).filter((n): n is number => !!n && n > 1));
  for (const t of out.filter((p) => p.role === "total" && !p.open && !p.odd))
    for (const m of out.filter((p) => p.role === "fee" && p.per === "month" && !p.open && !p.odd && !p.about)) if (long.has(t.cents / m.cents)) t.strong = m.strong = true;
  kept.set(f, out);
  return out;
}

/* ---------- a share of revenue ---------- */

const PCT = /(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s?(?:%|percent\b)/gi;
/** What a share is a share of, and that it is paid to the member. */
const OF = /^\s*(?:\)\s*)?(?:success fee|commission|fee|bonus|share)?\s*(?:of|on|from)\s+(?:the\s+|all\s+|any\s+|net\s+|gross\s+|total\s+|first[- ]year\s+|collected\s+|new\s+|closed\s+)*(?:revenues?|sales|receipts|collections?|bookings?|arr|mrr|contract value|deals?|amounts?|fees? (?:collected|received)|new (?:business|accounts?)|closed[- ]won|profits?)\b/i;
export interface Share {
  pct: number;
  at: number;
  end: number;
  words: string;
  open?: true;
}
/** "10% of the revenue collected from deals the consultant closes": a share on top of the fee. Never counted, only shown. */
export function sharesIn(f: FileText): Share[] {
  const out: Share[] = [];
  for (const m of f.text.matchAll(PCT)) {
    const b = blockAt(f, m.index);
    if (!b || b.order) continue;
    const part = partAt(f, m.index)?.part;
    if (part && NOWHERE.has(part) && part !== "out") continue;
    const s = sentenceAt(f, m.index);
    const whole = f.text.slice(s.at, s.end);
    const end = m.index + m[0].length;
    if (!OF.test(f.text.slice(end, s.end))) continue;
    if (!/\b(?:success fees?|commissions?|revenue shar\w+|share of|bonus|plus|in addition|also (?:pay|receive|earn)s?|(?:pay|paid|receive|earn|entitled|owe)\w*)\b/i.test(whole)) continue;
    if (/\b(?:goal|target|grow|increase|improve|late|interest|penalt|budget)\w*\b/i.test(whole)) continue;
    out.push({ pct: Number(m[1]), at: s.at, end: s.end, words: whole.trim(), ...(isOpen(f, m.index, end) ? { open: true as const } : {}) });
  }
  return out;
}
