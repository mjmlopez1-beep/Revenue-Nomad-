/**
 * What the member charged, read from their own proposal: a fee each month, one amount for the job, a rate by the hour,
 * day, week or quarter, a first month or an audit before the rest, a share of what the work brings in, or two or three
 * packages the client picks from.
 *
 * A wrong price shown as if it were sure is the worst thing here. So one clear amount gives the price. Amounts that
 * explain each other (a month times the months is the total, the parts and their sum) are one price. When more than one
 * amount could still be it, every one of them comes back and the member picks. The client's own money, a cap, a sum with
 * tax, an old price crossed out, expenses, extra work and one line of a sum are never offered. Pure.
 */
import { numbersIn, wordsToNumber } from "../p3/money";
import { SHARE_OF, choiceWords } from "../p3/priceSay";
import { inTime, words } from "./doc";
import { partNamed, type Part } from "./kinds";

export interface PriceRead {
  /** What they pay each month. */
  monthly?: number;
  /** One amount for the whole job. With another amount, what the first term adds up to. */
  total?: number;
  /** What an hour, a day, a week, a quarter or a year costs, when that is how the work is sold. */
  hourly?: number;
  daily?: number;
  weekly?: number;
  quarterly?: number;
  yearly?: number;
  /** The hourly rate behind a monthly fee. */
  rate?: number;
  /** The hours a month the fee buys. */
  hours?: number;
  /** The days in all behind a day rate. */
  days?: number;
  /** How many months the first term runs. */
  months?: number;
  /** Beside `then`, where `months` is how long the first amount holds: the first term, when the paper says one. */
  term?: number;
  /** A first month, a first few, or an audit, at a price of their own. `once`: paid once, on top of the months. */
  first?: { amount: number; months: number; once?: true };
  /** What a month costs once the first term is over. */
  then?: number;
  /** A part of what the work brings in, or of the company itself ("company"). */
  share?: { pct: number; of: string };
  /** The first term starts again on its own ("quarter", "month"). */
  renews?: "month" | "quarter" | "year";
  /** The money it is in, when that is not dollars. */
  sign?: Sign;
}
/** Moneys that are not the page's own. A dollar of Canada, Australia or New Zealand is one of them: C$8,400 is no $8,400. */
export const SIGNS = ["£", "€", "CHF ", "C$", "A$", "NZ$"] as const;
export type Sign = (typeof SIGNS)[number];
/** One amount that could be the price, or one package the client picks from (then it has a name). */
export interface PriceChoice {
  price: PriceRead;
  /** The words on the button: "$8,500 a month", "$51,000 in total". */
  say: string;
  /** The sentence of the file it stands in, for the member's own screen. Never kept. */
  line: string;
  /** A package the client picks from. */
  name?: string;
  /** What the paper calls this amount, when nobody can say whether the client picks one or pays them all. */
  called?: string;
  /** The writer recommends this one. */
  pick?: true;
  /** What the writer says of the package, and what is in it, word for word (template.ts). */
  about?: string;
  has?: string[];
}
/** `price` and no `prices`: one clear price. `prices` with names: packages, and `price` is the recommended one. `prices` without: the member picks. */
export interface Priced {
  price: PriceRead | null;
  prices: PriceChoice[];
  /** The part the price stands in, by its number. */
  at?: number;
}
export interface PricePart {
  title: string;
  part: Part;
  body: string;
  label?: string;
}

/* ---------- amounts of money in a line ---------- */

interface Coin {
  v: number;
  sign?: Sign;
  at: number;
  end: number;
}
const NUM = "(?:\\d{1,3}(?:[,.'’\\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2}(?!\\d))?|\\d+(?:[.,]\\d{1,2}(?!\\d))?)";
const SCALE = "(?:\\s?(k|mm?|bn|thousand|million|billion|grand)\\b)?";
const CODE = "USD|EUR|GBP|CAD|AUD|NZD|CHF";
const EACH_UNIT = "(?:mo|mth|month|week|wk|day|hour|hr|quarter|qtr|year|annum)\\b";
/** Dollars this reader has no name for ("S$8,400", "$8,400 SGD"): not guessed at, so the member is asked. */
const STRANGE = "HKD|SGD|TWD|MXN|BRL|JMD|TTD|BBD|BSD|BZD|FJD";
const OTHER_DOLLARS = "Canadian|Australian|New Zealand|US|U\\.S\\.|American";
const SIGNED = new RegExp(`((?:\\b(?:US|CA|AU|NZ|C|A)|\\b(?:${CODE})\\s?)?(?<!\\b(?:HK|SG?|R|MX|NT|TT|J|BZ|FJ|(?:${STRANGE})\\s?))[$€£])\\s?(${NUM})${SCALE}(?!\\s?\\(?(?:${STRANGE})\\b)`, "gi");
/** "$8,400 CAD", "$8,400 (CAD) a month", "$8,400 Canadian": which dollar it is stands behind the amount. */
const WHICH = new RegExp(`^\\s?\\(?(${CODE}|${OTHER_DOLLARS})\\b`, "i");
const CODED = new RegExp(`\\b(${CODE})\\s?(${NUM})${SCALE}`, "gi");
const NAMED = new RegExp(`(?<![\\d.,$€£])(${NUM})${SCALE}\\s?(${CODE}|(?:(?:${OTHER_DOLLARS})\\s)?dollars?|pounds?(?! of)|euros?|bucks|[€£](?!\\s?\\d))`, "gi");
/** "9.5k a month", "185 an hour": no sign, but what it buys stands right after it. Money with a sign or a code this reader doesn't know ("INR 85,000") is not guessed at. */
const NO_SIGN = "(?<![\\d.,'’%-]|\\p{Sc}\\s?|\\b(?:[A-Z]{3}|R|Rs|kr)\\.?\\s?)";
/** In small letters or capitals. The codes before an amount are told by their capitals, so the whole pattern can't ignore them. */
const anyCase = (s: string) => s.replace(/(?<!\\)[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
const PLAIN = new RegExp(`${NO_SIGN}(\\d{1,3}(?:\\.\\d)?)\\s?([kK])${anyCase("(?=\\s*(?:\\/|per|an?|each|every|for|flat|in total|all in|\\||$))")}|${NO_SIGN}(\\d{1,3},\\d{3}|[1-9]\\d{2,4})${anyCase(`(?=\\s*(?:\\/\\s?|per |an? |each |every )(?:calendar )?${EACH_UNIT})`)}`, "gu");
const DIGIT = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
const SPELLED = new RegExp(`\\b(?:half a|a|${DIGIT})(?:[\\s-]+(?:${DIGIT}|hundred|thousand|grand|million|half|quarter|a|and))*\\b`, "gi");
const signOf = (s: string): Coin["sign"] => (/£|gbp|pound/i.test(s) ? "£" : /€|eur/i.test(s) ? "€" : /chf/i.test(s) ? "CHF " : /^nz|new zealand/i.test(s) ? "NZ$" : /^c(?:a|\$)/i.test(s) ? "C$" : /^a(?:\$|u)/i.test(s) ? "A$" : undefined);
/** The dollar a paper says its prices are in, once for all of them: "All prices are in Canadian dollars", "Price (CAD)". */
export function dollarOf(text: string): Sign | undefined {
  if (/\bUS\$|\bUSD\b|\bUS dollars\b/i.test(text)) return undefined;
  const code = "CAD|AUD|NZD|(?:Canadian|Australian|New Zealand) (?:dollars?|funds)";
  const all = [...text.matchAll(new RegExp(`\\b(?:in|are|is|as|all)\\s+(${code})\\b|\\((?:all |in )*(${code})\\)|\\b(${code})\\s+(?:unless|throughout|only)\\b`, "gi"))].map((m) => signOf(m[1] ?? m[2] ?? m[3]));
  return new Set(all).size === 1 ? all[0] : undefined;
}
function valueOf(num: string, scale = ""): number {
  const dec = num.match(/[.,](\d{1,2})$/) ?? (scale ? num.match(/\.(\d+)$/) : null);
  const v = Number((dec ? num.slice(0, dec.index) : num).replace(/\D/g, "")) + (dec ? Number(`0.${dec[1]}`) : 0);
  return v * (/^(?:k|thousand|grand)$/i.test(scale) ? 1e3 : /^(?:mm?|million)$/i.test(scale) ? 1e6 : /^(?:bn|billion)$/i.test(scale) ? 1e9 : 1);
}
/** Every amount of money in a line, in digits or in words, in order. */
export function coinsIn(text: string): Coin[] {
  inTime();
  const out: Coin[] = [];
  const add = (at: number, raw: string, v: number, sign?: Coin["sign"]) => {
    if (!(v > 0) || out.some((c) => at < c.end && at + raw.length > c.at)) return;
    out.push({ v: Math.round(v * 100) / 100, at, end: at + raw.length, ...(sign ? { sign } : {}) });
  };
  for (const m of text.matchAll(SIGNED)) add(m.index, m[0], valueOf(m[2], m[3]), signOf(m[1]) ?? (/^\$/.test(m[1]) ? signOf(WHICH.exec(text.slice(m.index + m[0].length))?.[1] ?? "") : undefined));
  for (const m of text.matchAll(CODED)) add(m.index, m[0], valueOf(m[2], m[3]), signOf(m[1]));
  for (const m of text.matchAll(NAMED)) add(m.index, m[0], valueOf(m[1], m[2]), signOf(m[3]));
  for (const m of text.matchAll(PLAIN)) add(m.index, m[0], m[1] ? valueOf(m[1], "k") : valueOf(m[3]));
  for (const m of text.matchAll(SPELLED)) {
    const said = m[0].replace(/(?:[\s-]+(?:a|and))+$/i, "");
    if (!/hundred|thousand|grand|million/i.test(said)) continue;
    const rest = text.slice(m.index + said.length);
    const buys = rest.match(new RegExp(`^\\s*(?:((?:(?:${OTHER_DOLLARS})\\s)?dollars?|pounds?(?! of)|euros?|bucks)\\b|(?:a|an|per|each|every)\\s+(?:calendar )?${EACH_UNIT}|flat\\b|all in\\b)`, "i"));
    if (!buys && !/\bgrand$/i.test(said)) continue;
    const v = wordsToNumber(said);
    if (v && v >= 100) add(m.index, said + (buys?.[1] ? rest.slice(0, rest.indexOf(buys[1]) + buys[1].length) : ""), v, signOf(buys?.[1] ?? ""));
  }
  out.sort((a, b) => a.at - b.at);
  // "$8,000 to 10,000" and "$8-10k": both ends are money, and the thousands belong to both.
  for (const c of [...out]) {
    const m = text.slice(c.end).match(new RegExp(`^\\s*(?:to|–|—|-)\\s*(${NUM})${SCALE}`, "i"));
    if (!m || out.some((x) => x.at >= c.end && x.at < c.end + m[0].length)) continue;
    const top = valueOf(m[1], m[2]);
    if (m[2] && c.v < 1000 && top >= 1000) c.v *= 1000;
    if (top > c.v && top <= c.v * 4) out.push({ v: top, at: c.end + m[0].length - m[0].trimStart().length + 1, end: c.end + m[0].length, ...(c.sign ? { sign: c.sign } : {}) });
  }
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- what each amount buys, and whose money it is ---------- */

type Unit = "month" | "hour" | "day" | "week" | "quarter" | "year" | "once" | "each";
const PER = "(?:(?:for )?(?:each|every)|per|an?|\\/)\\s*";
const NOT_LATER = "(?!\\s+(?:later|after(?! (?:the first|that|this))|before|from now|ago|early|at a time))";
const AFTER: [Unit, RegExp][] = [
  ["each", new RegExp(`^(?:${PER}(?:seat|user|person|head|visit|session|unit|hire|role|location|site|store|clinic|cent(?:er|re)|workshop|lead|deal|meeting|campaign|report|page|video|trip|mile|call|event|class|module|licen[sc]e|half[- ]day)\\b|(?:each|apiece)\\b(?!\\s+(?:month|quarter|week|year|day)))`, "i")],
  ["month", new RegExp(`^(?:${PER}(?:calendar )?(?:mo|mth|months?)\\b${NOT_LATER}|monthly\\b|pcm\\b|p\\/?m\\b|(?:on|by) the [\\w ]{2,20} of (?:each|every|the) month\\b)`, "i")],
  ["hour", new RegExp(`^(?:${PER}(?:hr|hour)s?\\b|hourly\\b|ph\\b)`, "i")],
  ["day", new RegExp(`^(?:${PER}(?:working |full |business )?day\\b${NOT_LATER}|daily\\b|per diem\\b)`, "i")],
  ["week", new RegExp(`^(?:${PER}(?:wk|week)\\b${NOT_LATER}|weekly\\b)`, "i")],
  ["quarter", new RegExp(`^(?:${PER}(?:quarter|qtr)\\b(?!\\s+of\\b)${NOT_LATER}|quarterly\\b)`, "i")],
  ["year", new RegExp(`^(?:${PER}(?:year|yr|annum)\\b${NOT_LATER}|annually\\b|yearly\\b|p\\.?a\\.?(?=\\W|$))`, "i")],
];
/** What a label, a column or the words just before an amount say it buys: "Monthly fee", "Per week", "The day rate is". */
const NAMES_UNIT: [Unit, RegExp][] = (
  [
    ["hour", "hourly|(?:by|per) the hour|billed hourly", "hour"],
    ["day", "day rate|daily", "day"],
    ["week", "weekly", "week"],
    ["month", "monthly|hours (?:a|per|each|every) month(?:,|:| for)\\s*$|\\bmonths? \\d+(?:\\s*(?:-|–|—|to|and|through)\\s*\\d+)?(?:\\s*(?:at|is|are|:|,))?\\s*$", "month"],
    ["quarter", "quarterly", "quarter"],
    ["year", "annual|annually|yearly", "(?:year|annum)"],
  ] as const
).map(([u, named, one]) => [u, new RegExp(`\\b(?:${named})(?!\\p{L})|\\b(?:fees?|rates?|price|costs?|retainer|pay|charge|amount|investment) (?:per|an?|each|every|for (?:each|every)) ${one}\\b|(?:^|[|:,(]|\\bper|\\beach|\\bevery)\\s*(?:(?:per|an?|each|every) )?${one}\\s*(?:is|:|,|\\)|\\||you pay|(?:i|we) charge)?\\s*$`, "iu")]);
/** Said of the whole job, whatever stands before it: "$33,600 in total". */
const ALL_OF_IT = /^\s*(?:in (?:total|all)|altogether|all[- ]in\b|over the\b|for (?:the (?:whole|full|entire)|all)\b|total\b|one[- ]time|once\b)/i;
/** Between an amount and what it buys: "$9,500 USD flat, per month", "£795 (plus VAT) a day". */
const FILL = /^(?:[\s,:|(–—-]|(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|flat|fixed|net|only|\+?\s?(?:plus|ex|excl\.?|excluding)?\s?VAT)\b|\((?:plus|excl?|before|not)[^)]{0,24}\))*/i;

const FEE = /\b(?:fees?|retainer|(?:i|we)(?:'|’)?(?:d|ll)? charge|charged?|(?:my|our|day|daily|hourly|weekly|monthly|quarterly) rate|rate|you(?:'|’)?(?:d|ll)? pay|investment|pric(?:e|es|ed|ing)|costs?(?! you)|flat|fixed|billed?|invoice[sd]?|quoted?|it(?:'|’)s|it is|(?:comes|works out) (?:to|at)|that(?:'|’)s|that is|total|in all)\b/gi;
/** The client's own money, someone else's, or a rule about money. */
const THEIRS = /\b(?:revenue|arr|mrr|sales|sells?|selling|sold|worth|pipeline|promised|raised|funding|payroll|salar(?:y|ies)|wages|spend(?:s|ing)?|spent|budget|costs? you|costing|lost|losing|loses|losses|profit|margin|market rate|median|full[- ]time|would cost|competitors?|deals?|deal size|ticket|patients?|(?:customers?|clinics?|clients) pays?|(?:last|other|another|previous) (?:client|company|customer) (?:pays|paid)|renewals? (?:a|per) month|saved?|saving|debt|loan|overdraft|facility|credit line|turn(?:s|ed)? over|turnover|insurance|coverage|liability|indemnity|penalt(?:y|ies)|late fee|orders|(?:their|your|the) (?:\w+ )?bills?|paying|owed?|owing|receivables?|inventory|spoilage|overtime|rent|agenc(?:y|ies)|recruiters?|hiring|buy-?out|grants?|gift aid|fund(?:ed|s)|refinanc\w+|every quote)\b/gi;
const COSTS = "expenses?|travel|mileage|hotels?|flights?|(?:train )?fares?|meals?|parking|software|licen[sc]es?|subscriptions?|tools?|ads?|ad(?:vertising)? (?:spend|budget)|media (?:spend|budget)|printing|photograph\\w*|materials|postage|filing fees?|third[- ]part(?:y|ies)|freelancers?|contractors?";
const EXPENSE = new RegExp(`\\b(?:${COSTS})\\b`, "gi");
const EXPENSE_ROW = new RegExp(`^(?:- )?(?:(?:the|my|any|all|other|reasonable|approved)\\s+){0,2}(?:${COSTS})\\b`, "i");
const FOR_THAT = new RegExp(`^\\s*(?:(?:per|an?|each|every) \\w+ )?(?:for|of|in|on|toward|to|worth of)\\s+(?:(?!(?:which|the (?:work|job|project))\\b)[\\p{L}'’-]+\\s+){0,3}?(?:(?:${COSTS})\\b|(?:new )?(?:revenue|sales|orders|pipeline|payroll|wages|overtime|debt|losses|savings|spend|meta|google|every)\\b)`, "iu");
const OWN_FEE = /\b(?:(?:my|our|the|day|daily|hourly|weekly|monthly|quarterly) (?:\w+ )?(?:fees?|rate|price|charge)|retainer|(?:i|we)(?:'|’)?(?:d|ll)? charge|you(?:'|’)?(?:d|ll)? pay (?:me|us))\b/i;
const CAP = /(?:\bup to|\bno more than|\bnot (?:to )?exceed(?:ing)?|\b(?:won(?:'|’)t|will not|never|don(?:'|’)t|not)\b[^.]{0,24}\b(?:past|over|above|beyond|more than|exceed)|\bcap(?:ped)?(?: (?:is|of|at))?|\bat most|\bmax(?:imum)?(?: (?:is|of))?|\bceiling (?:is|of)|\blimit(?:ed)?(?: (?:is|of|to))?|\b(?:under|below|less than|over|above|more than|exceed(?:s|ing)?|goes past))\s*(?:about |around |a total of |roughly )?$/i;
const CAP_AFTER = /^\s*(?:max(?:imum)?|cap|at most|or less|or more|tops)\b/i;
const EXTRA = /\b(?:extra|additional|beyond|outside|over and above|overage|add[- ]?ons?|optional|if you (?:want|need) more|more hours|change requests?|out of scope|unplanned|weekend|rush|overrun)\b/i;
const WAS = /\b(?:normally|usually|usual|normal|regular(?:ly)?|standard (?:rate|price|fee)|list price|full price|instead of|down from|rather than|other clients pay|used to|(?:last|other|another|previous) (?:client|company|customer)s?)\b|\bwas\s*$/i;
const PAYMENT = /\b(?:deposit|down payment|(?:half|third|quarter|%|part|rest)[^.]{0,24} up ?front|on (?:signing|signature|completion|delivery|approval)|at (?:signing|kick-?off|the (?:start|end|midpoint|readout))|to start|(?:when|once|as soon as|after) (?:we|you|it|they|the [a-z]+(?: [a-z]+)?) (?:starts?|begins?|signs?|ends?|finish(?:es)?|closes?|is (?:done|over|hired))|a (?:month|week|quarter) (?:after|later)|(?:right )?(?:now|today|up ?front)(?=\W|$)|instal?ments?|balance|remaining|remainder|milestone|payable on|payment \d|due (?:on|at|when|upon)|(?:first|second|third|fourth|final|last) (?:payment|half|third|part|invoice|instal?ment)|on day \d+)\b/i;
/** Hiring them away, a full time person, insurance, a fine: never what they charge, whatever stands beside it. */
const NEVER = /\b(?:leaving|ending|stopping|early exit|if you (?:leave|stop|end|cancel|quit))\b|\bhir(?:e|es|ed|ing) (?:your|our|my|me|us|them|him|her|the|one|an?|any)\b|\b(?:an?|your|one) full[- ]time\b|\bfull[- ]time (?:hire|salary|person|employee|equivalent|cost)|\b(?:insurance|liability|indemnity|penalt(?:y|ies)|late (?:fee|payment)|cancell?ation|terminat\w+ fee|buy-?out|would cost)\b/i;
const OFF = /\b(?:discount|credit(?:ed)?|less|savings?|you save|off)\b[^$€£]{0,24}$|[-–−]\s*$/i;
const EXAMPLE = /(?:^|[.!?:]\s+)(?:- )?(?:say|suppose|imagine|picture|for example|for instance|e\.?g\.?|let(?:'|’)s say|example|(?:for|on|with) (?:an?|every|each) (?=[$€£]))/i;
const FIRST = /\b(?:first|month (?:one|1)\b|opening|set-?up|onboarding|start(?:er|ing)?|initial|audit|assessment|diagnostic|discovery|review|health check|phase (?:1|one)|stage (?:1|one)|kick-?off)\b/i;
/** Work of its own before the months begin. */
const LOOKS_FIRST = /\b(?:audit|assessment|diagnostic|discovery|health check|set-?up|onboarding|kick-?off|paid review)\b/i;
const THEN = /\b(?:months? (?:[2-9]|1\d)\s*(?:-|–|—|to|through|and)|after(?: that)?|then|thereafter|from (?:month|day)|later|ongoing|stay on|continu\w+|phase (?:2|two)|stage (?:2|two)|months? \d+ (?:on|onward))\b/i;
const WHOLE = /\b(?:total|in all|altogether|all of it|fixed (?:fee|price)|flat (?:fee|price)|project (?:fee|price|cost)|one[- ]time|whole (?:job|project|thing)|all in|for (?:the|all) (?:\w+ )?(?:job|project|work|weeks|months|days)|full (?:year|term|\d+|\w+ (?:days|weeks|months))|price|fee|investment|costs?|over the)\b/i;

interface Amount extends Coin {
  unit: Unit;
  /** How sure it is that this is what they charge. */
  w: number;
  line: string;
  /** Which part, and which row of it. */
  k: number;
  row: number;
  /** What it is called where it stands: the first cell, or the heading over it. */
  label: string;
  above: string;
  /** The heading or the short line right over it. */
  under: string;
  /** Said under a condition, as an old price, as one payment of a few, or as one end of a range: never the price without asking. */
  soft?: "if" | "was" | "payment" | "range";
  hours?: number;
  months?: number;
  /** Tax on the fee, or money off it: it only explains another amount. */
  adds?: 1 | -1;
}
interface Row {
  text: string;
  part: Part;
  k: number;
  row: number;
  above: string;
  under: string;
  heads?: string[];
  /** The line answers "What if ...?". */
  iffy?: boolean;
}
/** Is one of these said, with no word about a fee after it? */
const lastWord = (s: string, re: RegExp): boolean => {
  const at = [...s.matchAll(re)].at(-1)?.index ?? -1;
  return at >= 0 && at > ([...s.matchAll(FEE)].at(-1)?.index ?? -1);
};

/** The amounts of one row that could be what the member charges. Everyone else's money is left out here. */
function readRow(r: Row, base: number): Amount[] {
  const coins = coinsIn(r.text);
  // More amounts in one line than a year has weeks: a sheet of numbers, not a price.
  if (!coins.length || coins.length > 52) return [];
  inTime();
  const cells = r.text.split(" | ");
  // A worked example, three plain amounts in a row. Under the names of packages, or with "a month" after each, it is what they charge.
  const each = (c: Coin) => AFTER.some(([, re]) => re.test(r.text.slice(c.end).replace(FILL, "")));
  if (cells.length > 2 && coins[0].at < 3 && coins.length > 2 && !coins.every(each) && !(r.heads?.length === cells.length && r.heads.every((h) => TIER.test(plainName(h)) || /^(?:option|package|plan|tier|level)\b/i.test(h)))) return [];
  // "Expenses are two nights a week. My guess is $550 a week.": the whole line is about them.
  const costs = EXPENSE_ROW.test(r.text);
  const eg = r.text.search(EXAMPLE);
  const out: Amount[] = [];
  /** What the coin says it buys right after it, and where that ends. */
  const right = coins.map((c, i) => {
    const rest = r.text.slice(c.end, coins[i + 1]?.at ?? r.text.length);
    const from = rest.length - rest.replace(FILL, "").length;
    for (const [u, re] of AFTER) {
      const m = rest.slice(from).match(re);
      if (m) return { unit: u, end: c.end + from + m[0].length };
    }
    return ALL_OF_IT.test(rest) ? { unit: "once" as Unit, end: c.end } : null;
  });
  let unitBefore: Unit | null = null;
  /** The sentence that spoke of someone else's money. */
  let others = -1;
  coins.forEach((c, i) => {
    if (eg >= 0 && c.at > eg) return;
    const cell = r.text.slice(0, c.at).split(" | ").length - 1;
    const label = cells.length > 1 && cell > 0 && !coinsIn(cells[0]).length ? cells[0] : "";
    const col = r.heads?.[cell] ?? "";
    const stop = Math.max(i ? coins[i - 1].end : 0, ...[". ", "; ", "? ", "! ", "| "].map((s) => { const x = r.text.lastIndexOf(s, c.at - 1); return x < 0 ? 0 : x + s.length; }));
    const starts = Math.max(0, ...[". ", "; ", "? ", "! "].map((s) => { const x = r.text.lastIndexOf(s, c.at - 1); return x < 0 ? 0 : x + s.length; }));
    const sentence = r.text.slice(starts, c.at);
    if (costs && !OWN_FEE.test(sentence)) return;
    const before = r.text.slice(Math.max(stop, i ? (right[i - 1]?.end ?? 0) : 0), c.at);
    const rest = r.text.slice(c.end, coins[i + 1]?.at ?? r.text.length);
    const after = rest.split(/[.;:!?](?:\s|$)|[|()]|, | plus /)[0];
    const named = `${label} ${col}`;
    // What it buys: said right after it, in its column or its row, or by the one before it ("or $13,500 for three days").
    let unit: Unit | null = right[i]?.unit ?? null;
    if (!unit && /\bhalf[- ]day\b[^$€£]{0,12}$/i.test(before)) unit = "each";
    const joined = i + 1 < coins.length && /^\s*(?:to|and|or|–|—|-)\s*$/.test(rest);
    if (!unit && joined) unit = right[i + 1]?.unit ?? null;
    if (!unit) unit = NAMES_UNIT.find(([, re]) => re.test(named) || re.test(before))?.[0] ?? null;
    if (!unit && !WHOLE.test(after) && !label && words(r.above).length <= 8) unit = NAMES_UNIT.find(([, re]) => re.test(r.above))?.[0] ?? null;
    const wasOld = i > 0 && WAS.test(r.text.slice(coins[i - 2]?.end ?? 0, coins[i - 1].at));
    if (!unit && unitBefore && (/\b(?:or|then)\b/i.test(before) || wasOld) && before.length < 60 && !WHOLE.test(after)) unit = unitBefore;
    // "They paid $15,000 a month. I'd do yours for $11,000.": a month, or in all? Nobody says.
    const open = !unit && !!unitBefore && !WHOLE.test(`${label} ${before} ${after}`) && !LOOKS_FIRST.test(`${before} ${after}`) && !/[:|]\s*$/.test(before);
    if (!unit && /\bretainer\b[^$€£.]{0,40}$/i.test(`${named} ${before}`) && !/\bfor (?:the|all)\b/i.test(after)) unit = "month";
    unit ??= "once";
    if (unit !== "once" && unit !== "each") unitBefore = unit;
    // Never what they charge: the client's money, a cap, an expense, tax, extra work, a change from one number to another.
    const taxed = /\b(?:vat|gst|hst|sales tax|tax)\b/i;
    const net = /(?:\+|\b(?:plus|before|excluding|excl?\.?|ex|without|net of|no))\s*(?:\d+% )?(?:vat|gst|hst|sales tax|tax)\b/i;
    const isTax = taxed.test(label || before) && !net.test(`${label} ${before}`) && !/\bincl?\w*\.?\b|\bwith\b/i.test(label || before);
    const dash = i > 0 && /^\s*[-–—]\s*$/.test(r.text.slice(coins[i - 1].end, c.at));
    if (isTax || (!dash && OFF.test(before)) || (label && OFF.test(label))) return void out.push({ ...c, unit: "once", w: 0, line: r.text, k: r.k, row: r.row, label, above: r.above, under: r.under, adds: isTax ? 1 : -1 });
    if (NEVER.test(`${label} ${sentence} ${after}`)) return;
    if (/\b(?:incl(?:uding|usive of|\.)?|inc\.?|with)\s*(?:\d+% )?(?:vat|gst|hst|sales tax|tax)\b/i.test(`${named} ${before} ${rest.slice(0, 40)}`)) return;
    const fee = /\b(?:fee|fees|retainer|rate|price|charge|investment)\b/i.test(`${label} ${before}`);
    if ((CAP.test(before) || CAP_AFTER.test(after)) && !fee) return;
    if (lastWord(`${label} ${before}`, THEIRS) || lastWord(before, EXPENSE) || (label && lastWord(label, EXPENSE)) || FOR_THAT.test(after)) return void (others = starts);
    // "Their bill was $31,000 a month and it's $9,000 now."
    if (others === starts && !OWN_FEE.test(before)) return;
    const extra = EXTRA.exec(`${named} ${sentence} ${after}`)?.[0] ?? "";
    // "Stage 2, from month 5 (optional)" is the next price of the same work, not an extra.
    if (extra && !(/^optional$/i.test(extra) && THEN.test(r.text)) && !/\bno extra|nothing extra|no (?:additional|added)\b/i.test(r.text)) return;
    const next = coins[i + 1];
    if (!fee && /\bfrom\s*(?:about |around )?$/i.test(before) && next && /\bto\s*(?:about |around |just |over )?$/i.test(r.text.slice(c.end, next.at)) && !/[.;]/.test(r.text.slice(c.end, next.at))) return;
    const last = coins[i - 1];
    if (!fee && last && /\bto\s*(?:about |around |just |over )?$/i.test(before) && /\bfrom\s*(?:about |around )?$/i.test(r.text.slice(0, last.at))) return;
    if (c.v >= 2_000_000 || c.v < (unit === "hour" ? 20 : unit === "each" ? 20 : unit === "day" ? 80 : unit === "once" ? 300 : 150)) return;
    const between = (s: string, start: string) => /^\s*(?:(?:per|an?) \w+ )?(?:to|–|—|-)\s*$/.test(s) || (/^\s*and\s*$/.test(s) && /\bbetween\s*$/i.test(start));
    const range = (!!next && between(rest, before)) || (!!last && between(r.text.slice(last.end, c.at), r.text.slice(0, last.at)));
    const soft: Amount["soft"] = CAP.test(before) ? "if" : range ? "range" : WAS.test(before) || (WAS.test(after) && !/\binstead\b/i.test(after)) ? "was" : unit === "once" && PAYMENT.test(`${label} ${before} ${after}`) ? "payment" : open ? "if" : r.iffy || /^\s*(?:- )?(?:only )?(?:if|should you|unless|were you to)\b/i.test(sentence) ? "if" : undefined;
    let w = base;
    if (/\b(?:fees?|price|retainer|rate|total|investment|costs?|amount|how much)\b/i.test(named)) w += 3;
    if (FEE.test(before)) w += 1.5;
    FEE.lastIndex = 0;
    w += unit === "each" ? -4 : unit === "once" ? (WHOLE.test(`${before} ${after}`) ? 1.5 : 0) : 2;
    const mo = r.text.slice(c.at).match(new RegExp(`\\b(?:for|over|x|×)\\s+(?:the\\s+)?(?:first\\s+)?(${N})\\s+months?\\b`, "i"));
    const hr = r.text.slice(c.at).match(/^[^.]{0,40}?\bfor (?:up to |about |around )?(\d{1,3}) hours\b/i) ?? rest.match(/^\s*(?:(?:a|per|each|every) month,?\s*)?(?:for |at )?(?:about |around |up to )?(\d{1,3}) hours\b/i);
    out.push({ ...c, unit, w, line: r.text, k: r.k, row: r.row, label: label || (before.match(/^(.{2,40}?)\s*[:–—(]\s*$/)?.[1] ?? ""), above: `${r.above} ${col}`, under: r.under, ...(soft ? { soft } : {}), ...(mo ? { months: count(mo[1]) } : {}), ...(hr ? { hours: parseInt(hr[1], 10) } : {}) });
  });
  return out;
}

/* ---------- how long the first term runs ---------- */

const N = "(?:\\d{1,3}|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:-(?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)";
const count = (s: string): number => (/^\d/.test(s) ? parseInt(s, 10) : (wordsToNumber(s) ?? 0));
const TERM: [RegExp, number][] = [
  // "Stage 1, Months 1-4".
  [new RegExp(`\\b(?:months?|mos?\\.?) (?:1|one)\\s*(?:-|–|—|to|through)\\s*(${N})()\\b`, "i"), 7],
  // A row or a label: "First term | 5 months", "Term: six months".
  [new RegExp(`\\b(?:first (?:term|stretch|block|stage|run)|initial (?:term|period)|term|length|duration|engagement|minimum)\\b\\s*(?:\\||:|of|is|runs?(?: for)?|lasts?)?\\s*(?:is |for |of |at least )?(?:an? (?:initial |minimum )?)?(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|week|day|quarter|year)s?\\b`, "i"), 9],
  [new RegExp(`\\b(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|week|day|quarter|year)s?\\b[- ]*(?:first |initial |minimum )?(?:term|minimum|engagement|agreement|commitment|contract|block|retainer|to start)\\b`, "i"), 8],
  [new RegExp(`\\b(?:in |by )?blocks? of (${N}) (month|week|quarter)s?\\b`, "i"), 8],
  [new RegExp(`\\b(?:starts?|begins?|agree|commit|sign(?:ed|ing)?|runs?|works?|fixed|continues?) (?:with |to |for |up for |at )?(?:an? |the )?(?:first |initial )?(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|week|quarter|year)s?\\b`, "i"), 6],
  [new RegExp(`\\bfor (?:an? |the )?(?:first |initial |full )?(?:term of )?(${N})[\\s-]*(?:\\(\\d+\\)\\s*)?(month|quarter|year)s?\\b`, "i"), 5],
  [new RegExp(`\\bover (?:the )?(${N}) (month|week|quarter)s?\\b`, "i"), 5],
  [new RegExp(`\\bfor (?:the (?:full |first |whole )|all )(${N}) (day|week)s\\b`, "i"), 8],
  // "Six months, from March 16", or a cell that says only "6 months".
  [new RegExp(`(?:^|\\| )(${N}) (month|quarter|year)s?(?=\\s*(?:[,.:]|\\||$|from\\b|starting\\b))`, "i"), 5],
  [new RegExp(`\\b(${N})[- ](month|quarter|year)s?\\b`, "i"), 1],
];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\\.?";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY = "(?:(?:st|nd|rd|th)?,?\\s*)";
const DATES = new RegExp(`\\b(?:(\\d{1,2})${DAY}(?:of )?)?${MONTH}(?:\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?)?(?:,?\\s+(20\\d\\d))?\\s*(?:to|through|until|till|and|–|—|-)\\s*(?:the )?(?:(\\d{1,2})${DAY}(?:of )?)?${MONTH}(?:\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?)?(?:,?\\s+(20\\d\\d))?\\b`, "i");
/** "February 1 to October 28", "November 2027 to January 2028": how many months that is. */
function between(text: string): number | null {
  const m = text.match(DATES);
  if (!m) return null;
  const [a, b] = [MONTHS.indexOf(m[2].toLowerCase()), MONTHS.indexOf(m[6].toLowerCase())];
  const [d1, d2] = [Number(m[1] ?? m[3] ?? 1), Number(m[5] ?? m[7] ?? 30)];
  const years = m[4] && m[8] ? Number(m[8]) - Number(m[4]) : b < a || (b === a && d2 < d1) ? 1 : 0;
  const n = Math.round(((years * 12 + b - a) * 30.4 + d2 - d1 + 1) / 30.4);
  return n >= 1 && n <= 36 ? n : null;
}
/** Months that are not the term: someone else's past, a promise that goes on, stock that vests, a warning. */
const NOT_TERM_BEFORE = /\b(?:past|last|previous|within|in under|notice|warranty|after(?:wards)?|grew|since|earlier|later|cliff|vest\w*|secre\w*|confiden\w*|surviv\w*)\b|\b(?:every|each|in)\s*$/i;
const NOT_TERM_AFTER = /^[\s,.;:|)]*(?:ago|old|notice|later|earlier|after(?:wards)?|warranty|cliff|vest\w*|in a row|if (?:they|you|we|he|she))\b/i;
/** How long the first term runs, in months. Only from words about the term: never "a 10-month plan", "the past year" or "in eight months". */
function termOf(rows: Row[], skip?: RegExp): number | undefined {
  let best: { n: number; w: number } | null = null;
  const take = (n: number, w: number) => n >= 1 && n <= 36 && w >= 5 && (!best || w > best.w) && (best = { n, w });
  for (const r of rows) {
    if (r.part === "agreement" && words(r.text).length > 60) continue;
    if (/\b(?:vest\w*|cliff|stock options)\b/i.test(`${r.above} ${r.text}`)) continue;
    const near = (r.part === "price" ? 3 : r.part === "terms" ? 2.5 : r.part === "agreement" ? 1 : 0) + (r.part === "proof" || r.part === "person" || r.part === "about" || r.part === "heard" ? -9 : 0);
    for (const [re, w] of TERM) {
      if (re === skip) continue;
      const m = r.text.match(re);
      if (!m) continue;
      if (w < 8 && (NOT_TERM_BEFORE.test(r.text.slice(Math.max(0, m.index! - 24), m.index!)) || NOT_TERM_AFTER.test(r.text.slice(m.index! + m[0].length)))) continue;
      if (/\b(?:plan|roadmap|forecast|budget|calendar|contract with|report|view|runway|warranty)\b/i.test(r.text.slice(m.index! + m[0].length, m.index! + m[0].length + 16)) && w < 8) continue;
      const unit = (m[2] || "month").toLowerCase();
      const k = count(m[1]);
      if (unit === "day" && w < 8 && k !== 90) continue;
      take(unit === "month" ? k : unit === "quarter" ? k * 3 : unit === "year" ? k * 12 : unit === "week" ? Math.round(k / 4.345) : Math.round(k / 30.4), w + near + (/\b(?:term|length)\b/i.test(r.above) ? 2 : 0));
    }
    // From one date to another: where the price, the terms, the plan or the first page says so.
    if (["price", "terms", "plan", "cover", "scope", "how"].includes(r.part) && !/\b(?:leave|holiday|away|fiscal|financial year|last year)\b/i.test(r.text)) {
      const n = between(r.text);
      if (n && n > 1) take(n, 4.6 + near * 0.6);
    }
  }
  return (best as { n: number } | null)?.n;
}

/* ---------- a share of what the work brings in ---------- */

const OF = "revenue|sales|renewals?|collections?|collected|fees collected|new business|growth|profit|savings?|deals?|bookings?|gross margin|funds raised|money raised|placements?|billings?|receipts?|income|cash collected|what (?:we|i) bring in";
/** What a share is of, in the few words Merlin says it with. */
const shareWord = (s: string): string => {
  const x = s.toLowerCase();
  return SHARE_OF.find((w) => w === x || w === `${x}s`) ?? (/raised/.test(x) ? "funds raised" : "revenue");
};
/** "7% of the renewals", "0.5% of the company": the share, and what it is of, without whose it is. */
function shareOf(rows: Row[]): PriceRead["share"] | undefined {
  let stake: PriceRead["share"] | undefined;
  for (const r of rows) {
    if (!["price", "terms", "agreement", "cover"].includes(r.part)) continue;
    const m = r.text.match(new RegExp(`\\b(\\d{1,2}(?:\\.\\d+)?)\\s?(?:%|percent)\\s+(?:share\\s+)?(?:of|on)\\s+(?:[\\p{L}'’-]+\\s+){0,4}?(${OF})\\b`, "iu"));
    if (m && Number(m[1]) > 0 && Number(m[1]) <= 50 && !/\b(?:late|unpaid|overdue|interest|deposit|up front|upfront|at signing|on signing|balance)\b/i.test(r.text)) return { pct: Number(m[1]), of: shareWord(m[2]) };
    const e = r.text.match(/\b(\d{1,2}(?:\.\d+)?)\s?(?:%|percent)\s+(?:of (?:the|your) (?:company|business)|(?:in )?(?:equity|stock|ownership|shares))\b/i);
    if (e && Number(e[1]) > 0 && Number(e[1]) <= 25) stake ??= { pct: Number(e[1]), of: "company" };
  }
  return stake;
}

/* ---------- packages the client picks from ---------- */

/** The same, said in a line of its own: "pick the card" is work, not a choice. */
const CHOICE_SAID = /\b(?:pick|choose) (?:one|your|the (?:one|size|plan|option|package|level|pace|version)|a (?:plan|package|size|level))\b|\b(?:options|packages|tiers)\b(?! (?:at|to|on|and|we|you|for|that))|\b(?:either one|your choice|whichever|which one|(?:two|three) ways to)\b/i;
const CHOICE = /\b(?:pick|choose|options|packages|tiers|(?:pricing |price |our |the |a |which )plans?(?= |$|[.:|])|levels|sizes?|pace|ways? (?:to|we can) (?:work|start|do)|either|whichever|which one|two ways|three ways)\b/i;
const BADGE = /^(?:\W*(?:most people (?:pick|choose|take)(?: this)?|most popular|popular|(?:our|my) (?:honest )?(?:top )?(?:pick|choice|recommendation)(?: for you)?|(?:highly )?recommended|best (?:value|seller|fit|for you)|start here|this(?: one)?)\W*)$/i;
/** Steps of one job, or lines of one bill: never packages. */
const NOT_NAME = /^(?:(?:phase|stage|step|month|week|quarter|q\d|part|milestone|year|days?|sprint) ?(?:\d|one|two|three|four|[ivx]+\b)|(?:sub)?totals?\b|audit|set-?up|deposit|travel|expenses|vat|tax|cash|options\b|vesting|hourly|extra|discount|fees?$|price|rate|retainer|balance|first|second|third|final|then|after|billing|terms?)\b/i;
/** Names people give to sizes of one offer. All of a list are such names: it is a choice, said or not. */
const TIER = /^(?:the )?(?:good|better|best|basic|standard|premium|starter|growth|scale|light|lite|full|small|medium|large|bronze|silver|gold|platinum|essentials?|core|plus|pro|advanced|complete|foundation|accelerate|launch|build|enterprise)(?: (?:plan|package|tier|option))?$/i;
const PICKED = /\b(?:(?:my|our) (?:honest |own )?(?:pick|choice|recommendation|suggestion|advice)|(?:i|we)(?:'|’)?d? (?:would )?(?:pick|choose|go with|start with|suggest|recommend|take)|recommended|most (?:people|clients) (?:pick|choose|take)|best (?:value|fit)|most popular)\b/i;
const plainName = (s: string) => s.replace(/^(?:## |- )/, "").replace(/\((?:most popular|recommended|our pick|my pick)\)/gi, "").replace(/^[\s\W]+|[\s:–—|(-]+$/gu, "").replace(/\s+/g, " ").trim();

/** Where an amount stands. */
const spot = (c: { k: number; row: number; at: number }) => `${c.k}:${c.row}:${c.at}`;
interface Pack {
  name: string;
  a: Amount;
  pick: boolean;
}
/** Two to four named offers side by side, each with one price billed the same way. `sure`: the paper says that the client picks one. */
function packsOf(p: PricePart, k: number, all: Amount[], billed: Set<string>): { packs: Pack[]; sure: boolean } {
  const none = { packs: [], sure: false };
  const lines = p.body.split("\n");
  const here = all.filter((a) => a.k === k && a.unit !== "each" && a.soft !== "payment" && a.soft !== "was" && !billed.has(spot(a)));
  if (here.length < 2) return none;
  const heads = [p.label ?? "", p.title, ...lines.filter((l) => l.startsWith("## "))].join(" | ");
  const chosen = CHOICE.test(heads) || lines.some((l) => PICKED.test(l) || CHOICE_SAID.test(l) || (l.includes(" | ") && !coinsIn(l).length && (CHOICE.test(l) || /^(?:plan|package|option|tier|level|size)s?\s*\|/i.test(l))));
  const found: Pack[] = [];
  let side = false;
  const add = (name: string, a: Amount | undefined, pick: boolean) => {
    const n = plainName(name);
    if (a && n && words(n).length <= 8 && !NOT_NAME.test(n) && !coinsIn(n).length && !found.some((f) => f.a.row === a.row && f.a.at === a.at)) found.push({ name: n, a, pick });
  };
  // Under a heading of its own: "The Push", then "$31,000". A badge over or under the name marks the one they recommend.
  /** A heading, or a line that says only the name of a size over its amount. */
  const headed = (i: number) => lines[i]?.startsWith("## ") || (TIER.test(plainName(lines[i] ?? "")) && coinsIn(lines[i + 1] ?? "").length > 0);
  for (let i = 0; i < lines.length; i++) {
    if (!headed(i)) continue;
    let j = i;
    const run: string[] = [];
    while (j < lines.length && headed(j) && !coinsIn(lines[j]).length) run.push(lines[j++].replace(/^## /, ""));
    const names = run.filter((t) => !BADGE.test(t) && !(CHOICE.test(t) && words(t).length > 2) && !/^(?:a|per|each) (?:month|week|day|year)\b/i.test(t));
    // "First month", "Every month after": two steps of one price.
    if (names.length && !run.some((t) => NOT_NAME.test(t) || /\b(?:every|each) (?:month|week)\b/i.test(t))) {
      let end = j;
      while (end < lines.length && !(headed(end) && !coinsIn(lines[end]).length && !/^## (?:a|per|each) (?:month|week|day|year)\b/i.test(lines[end]))) end++;
      add(names.at(-1)!, here.find((a) => a.row >= j && a.row < end), run.some((t) => BADGE.test(t)));
    }
    i = Math.max(i, j - 1);
  }
  if (found.length < 2) {
    found.length = 0;
    // One row each: "Growth | $7,000 a month", "Option B: $7,000 a month".
    for (const a of here) {
      const line = lines[a.row] ?? "";
      const cells = line.split(" | ");
      const lead = cells.length > 1 ? cells[0] : (line.replace(/^(?:## |- )/, "").slice(0, Math.max(0, a.at)).match(/^([^:–—(.,$€£]{2,48}?)\s*(?:[:–—(.,]|\bat\b|\bis\b|$)/)?.[1] ?? "");
      if (lead && !here.some((b) => b !== a && b.row === a.row && b.unit === a.unit) && /^[\p{Lu}\d]/u.test(plainName(lead))) add(lead, a, /recommended|most popular|my pick|our pick/i.test(line));
    }
    const top = lines.findIndex((l, i) => l.split(" | ").length >= 3 && here.some((a) => a.row > i && lines[a.row].split(" | ").length >= 3) && !coinsIn(l).length);
    // One column each: the names on top, the prices in one row under them.
    const priced = top < 0 ? -1 : lines.findIndex((l, i) => i > top && here.filter((a) => a.row === i).length >= 2);
    if (found.length < 2 && priced > top && top >= 0) {
      found.length = 0;
      const names = lines[top].split(" | ");
      const cells = lines[priced].split(" | ");
      for (const a of here.filter((x) => x.row === priced)) add(names[lines[priced].slice(0, a.at).split(" | ").length - 1 + names.length - cells.length] ?? "", a, false);
      // What each one holds stands in the rows under it: a table to compare them by.
      side = lines.some((l, i) => i > top && i !== priced && l.split(" | ").length === cells.length && !coinsIn(l).length);
    }
  }
  const units = new Set(found.map((f) => f.a.unit));
  const names = new Set(found.map((f) => f.name.toLowerCase()));
  if (found.length < 2 || found.length > 4 || units.size > 1 || names.size < found.length) return none;
  const sure = chosen || side || found.every((f) => /^(?:option|package|plan|tier|level)\b/i.test(f.name) || TIER.test(f.name));
  if (!found.some((f) => f.pick))
    for (const l of lines) {
      const said = PICKED.test(l) ? found.filter((f) => new RegExp(`(?<![\\p{L}\\d])${f.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "iu").test(l)) : [];
      if (said.length === 1) said[0].pick = true;
    }
  if (found.filter((f) => f.pick).length > 1) found.forEach((f) => (f.pick = false));
  return { packs: found, sure };
}

/* ---------- the price ---------- */

/** One amount, wherever it was said. */
interface Group {
  v: number;
  unit: Unit;
  w: number;
  all: Amount[];
  soft: boolean;
}
const about = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.002);
/** One amount is so many times another. */
const times = (r: number, n: number) => n > 0 && Math.abs(r - n) <= n * 0.004;
const FIELD: Record<Exclude<Unit, "each">, "monthly" | "hourly" | "daily" | "weekly" | "quarterly" | "yearly" | "total"> = { month: "monthly", hour: "hourly", day: "daily", week: "weekly", quarter: "quarterly", year: "yearly", once: "total" };
const saidOf = (g: Group): string => g.all.map((a) => `${a.label} ${a.line.slice(0, a.at)} ${a.above}`).join(" ");
/** The words right by an amount: its label, the heading over it, and what stands before it in its own sentence. */
const nearOf = (g: Group): string => g.all.map((a) => `${a.under} ${a.label} ${a.line.slice(Math.max(0, a.at - 60, a.line.lastIndexOf(". ", a.at) + 1), a.at)}`).join(" ");

/** The rows of a file with what stands over each, so an amount alone on its line knows what it is for. */
function rowsOf(parts: PricePart[]): Row[] {
  const rows: Row[] = [];
  parts.forEach((p, k) => {
    let above = `${p.label ?? ""} ${p.title}`;
    rows.push({ text: p.title, part: p.part, above: p.label ?? "", under: "", k, row: -1 });
    const lines = p.body.split("\n");
    const bare = (l: string | undefined) => (l ?? "").replace(/^(?:## |- )/, "");
    let head: string[] = [];
    let named = false;
    let asked = false;
    let under = "";
    lines.forEach((raw, i) => {
      let text = bare(raw);
      const next = bare(lines[i + 1]);
      // "$18,500" alone on its line, over "a month, three days a week".
      const alone = coinsIn(text);
      if (alone.length === 1 && alone[0].at < 2 && alone[0].end >= text.trim().length && (/^(?:per|an?|each|every|\/)\s*(?:month|mo\b|hour|day|week|quarter|year)/i.test(next) || /^(?:for (?:the|all)|over|in total|one time|flat)\b/i.test(next))) text = `${text} ${next}`;
      const cells = text.split(" | ");
      const money = coinsIn(text).length > 0;
      // A table's top row names what each column holds.
      if (cells.length > 1 && !money && lines[i + 1]?.includes(" | ")) head = cells;
      if (cells.length < 2) head = [];
      rows.push({ text, part: p.part, above, under, k, row: i, ...(money && head.length === cells.length ? { heads: head } : {}), ...(asked ? { iffy: true } : {}) });
      const heads = raw.startsWith("## ") || (words(text).length <= 5 && !money);
      asked = /^(?:and )?what if\b.*\?$/i.test(text) || (asked && !heads && !/\?$/.test(text) && raw.startsWith("  "));
      // "My pick for you" over "Two days a week" over the amount: both speak of it.
      if (heads) (above = named ? `${above} ${text}` : `${p.title} ${text}`), (under = named ? `${under} ${text}` : text);
      named = heads;
    });
  });
  return rows;
}

const WEIGH: Partial<Record<Part, number>> = { price: 6, terms: 3.5, cover: 1.5, plan: 1, scope: 1, agreement: 1.5, next: 1, sign: 1.5, how: 1, letter: 1, other: 1.5 };
/** An amount this sure could be the price all by itself. */
const COULD = 5;

/** Lines and their sum, read as they stand (one of them may be for tools or travel): every line, by the sum it belongs to. */
/** How far from a sum its amounts may stand: more lines than any fee table has. */
const NEAR = 60;
function sumsOf(rows: Row[]): { sums: Map<string, string[]>; aside: Set<string> } {
  const coins = rows.filter((r) => r.row >= 0).flatMap((r) => coinsIn(r.text).map((c) => ({ ...c, k: r.k, row: r.row, text: r.text })));
  const out = new Map<string, string[]>();
  /** "2 | $3,500 | $7,000": the price of one stands beside what the row costs. */
  const aside = new Set<string>();
  for (const [n, t] of coins.entries()) {
    inTime();
    const named = /\b(?:(?:sub)?total|sum|in all|altogether|all of it|all (?:two|three|four|five)|both|full|whole|you pay|fixed)\b/i.test(t.text);
    const same = coins.slice(Math.max(0, n - NEAR), n + NEAR + 1).filter((c) => c.k === t.k && c !== t && c.v < t.v);
    for (const list of [same.filter((c) => c.row < t.row || (c.row === t.row && c.at < t.at)).reverse(), same.filter((c) => c.row > t.row || (c.row === t.row && c.at > t.at))]) {
      let sum = 0;
      for (const [i, c] of list.entries()) {
        sum += c.v;
        if (sum > t.v + 1) break;
        // Two amounts that happen to add up to a third (three packages do) are no bill, unless it says so.
        if (i > 0 && about(sum, t.v) && (named || i > 1 || c.row === t.row)) out.set(spot(t), list.slice(0, i + 1).map(spot));
      }
    }
    if (out.has(spot(t)) || !named) continue;
    // Rows of a table that say one, how many and how much: the last amount of each row adds up.
    const lasts = [...new Set(same.filter((c) => c.row < t.row && c.text.includes(" | ")).map((c) => c.row))].map((row) => same.filter((c) => c.row === row).at(-1)!);
    if (lasts.length > 0 && about(lasts.reduce((n, c) => n + c.v, 0), t.v)) {
      out.set(spot(t), lasts.map(spot));
      for (const c of same) if (lasts.some((x) => x.row === c.row && x !== c)) aside.add(spot(c));
    }
  }
  return { sums: out, aside };
}

/** What the member charged. One clear price, the packages they offer, or every amount that could be it. */
export function pricesOf(parts: PricePart[]): Priced {
  const rows = rowsOf(parts);
  const says = (t: string | undefined) => !!t && words(t).length <= 4 && partNamed(t) === "price";
  const isPrice = parts.map((p) => p.part === "price" || says(p.title) || says(p.label));
  const raw = rows.flatMap((r) => readRow(r, isPrice[r.k] && r.part !== "proof" ? 6 : (WEIGH[r.part] ?? -4)));
  // A sum with tax on it: what they charge is the sum before.
  // Money off: what they charge is what is left.
  const wrong = new Set(raw.filter((t) => t.adds).flatMap((t) => raw.filter((big) => big.k === t.k && !big.adds && raw.some((a) => a.k === t.k && !a.adds && a !== big && about(a.v + t.v, big.v)))));
  const { sums, aside } = sumsOf(rows);
  const all = raw.filter((a) => !a.adds && !wrong.has(a) && !aside.has(spot(a)));
  const months = termOf(rows);
  const share = shareOf(rows);
  const most = [...all].sort((a, b) => b.w - a.w)[0];
  const sign = most?.sign ?? all.find((a) => a.sign && a.v === most.v)?.sign ?? (most ? dollarOf(parts.map((p) => `${p.title}\n${p.body}`).join("\n")) : undefined);
  const roll = rows.filter((r) => r.part === "price" || r.part === "terms" || (r.part === "agreement" && /\b(?:term|agreement|engagement|retainer)\b/i.test(r.text))).flatMap((r) => r.text.split(/(?<=[.;])\s+/)).filter((x) => !/\b(?:secre\w*|confiden\w*|surviv\w*|warrant\w*|insurance|licen[sc]e\w*|non[- ]?(?:compete|solicit\w*)|hires?|said in|after the last day)\b/i.test(x)).join("\n");
  // Only where the deal is spoken of: a secret that "goes on for two years" renews nothing.
  const again = roll.match(/\b(?:renews?|rolls? (?:on|over)|continues?|extends?|goes on)\b[^.\n]{0,40}\b(month|quarter|year)/i)?.[1]?.toLowerCase() as PriceRead["renews"];
  const rest = (p: PriceRead): PriceRead => ({
    ...p,
    ...(months && !p.months ? { months } : {}),
    ...(share ? { share } : {}),
    ...(again && (p.monthly || p.quarterly || p.weekly || share) ? { renews: again } : {}),
    ...(sign ? { sign } : {}),
  });
  /** The sentence an amount stands in, so the member sees which one it is. An amount alone on its line: the heading over it. */
  const around = (a: Amount) => {
    const said = a.line.slice(Math.max(0, a.line.lastIndexOf(". ", a.at) + 1), a.line.indexOf(". ", a.end) + 1 || a.line.length + 1).trim();
    return said.replace(/[^\p{L}]/gu, "").length < 3 && a.under ? a.under : said;
  };
  const choice = (price: PriceRead, a: Amount | undefined): PriceChoice => ({ price, say: choiceWords(price), line: a ? around(a) : "" });

  const billed = new Set([...sums.values()].flat());
  /** Amounts under names of their own, when the paper doesn't say that the client picks one. */
  let maybe: Pack[] | null = null;
  // Two or three packages stay two or three packages.
  for (const [k, p] of parts.entries()) {
    if (!isPrice[k] && !(p.part === "scope" || p.part === "other" || p.part === "plan")) continue;
    const { packs, sure } = packsOf(p, k, all, billed);
    if (packs.length && !sure) maybe ??= packs;
    if (!packs.length || !sure) continue;
    const prices = packs.map((x) => ({ ...choice(rest({ [FIELD[x.a.unit as Exclude<Unit, "each">]]: x.a.v }), x.a), name: x.name, ...(x.pick ? { pick: true as const } : {}) }));
    return { price: prices.find((x) => x.pick)?.price ?? null, prices, at: k };
  }

  // The same amount said twice is one amount. Said once with what it buys and once without, it is the same too.
  const groups: Group[] = [];
  for (const a of [...all].filter((x) => x.unit !== "each").sort((x, y) => Number(x.unit === "once") - Number(y.unit === "once"))) {
    const g = groups.find((x) => x.v === a.v && (x.unit === a.unit || a.unit === "once"));
    if (g) g.all.push(a), (g.w = Math.max(g.w, a.w) + 0.5), (g.soft &&= !!a.soft);
    else groups.push({ v: a.v, unit: a.unit, w: a.w, all: [a], soft: !!a.soft });
  }
  const numbers = (r: Row) => numbersIn(r.text).filter((n) => !n.money && !n.pct && n.value > 1 && n.value <= 400).map((n) => n.value);
  /** The plain numbers each part says: "40 days", "eight weeks". */
  const spoken = parts.map((_, k) => new Set(rows.filter((r) => r.k === k).flatMap(numbers)));
  const saysIt = (n: number, ...gs: Group[]) => gs.some((g) => g.all.some((a) => spoken[a.k].has(n)));
  const hoursSaid = rows.filter((r) => ["price", "terms", "cover", "how", "other"].includes(r.part)).map((r) => r.text.match(new RegExp(`\\b(${N}) hours (?:a|per|each|every) month\\b`, "i"))?.[1]).find(Boolean);
  const hours = hoursSaid ? count(hoursSaid) : undefined;

  // Amounts that explain each other are one price.
  const of = new Map<Group, Group>(groups.map((g) => [g, g]));
  const root = (g: Group): Group => (of.get(g) === g ? g : root(of.get(g)!));
  const proved = new Set<Group>();
  const link = (a: Group, b: Group, sure = true) => (of.set(root(a), root(b)), sure && (proved.add(a), proved.add(b)));
  let once: { first: Group; month: Group; apart: boolean } | null = null;
  const one = groups.filter((g) => g.unit === "once");
  const per = groups.filter((g) => g.unit !== "once");
  for (const a of per) {
    inTime();
    for (const t of one) {
      const r = t.v / a.v;
      if (r < 1.5 || r > 400 || Math.abs(r * 2 - Math.round(r * 2)) > 0.01) continue;
      const n = Math.round(r * 2) / 2;
      const term = months && (a.unit === "month" ? n === months : a.unit === "quarter" ? n * 3 === months : a.unit === "week" ? Math.abs(n - months * 4.345) < 1 : a.unit === "year" ? n * 12 === months : false);
      const beside = a.all.some((x) => t.all.some((y) => y.k === x.k));
      if (term || (beside && (saysIt(n, t) || (n <= 60 && Number.isInteger(n) && /\b(?:total|in all|full (?:year|term)|altogether)\b/i.test(nearOf(t)))))) link(t, a);
    }
    for (const b of per) {
      const r = b.v / a.v;
      const pair = `${a.unit} ${b.unit}`;
      const whole = times(r, Math.round(r)) && saysIt(Math.round(r), a, b);
      if (a !== b && ((pair === "month quarter" && times(r, 3)) || (pair === "month year" && times(r, 12)) || (pair === "quarter year" && times(r, 4)) || (pair === "hour month" && (times(r, hours ?? 0) || whole)) || (/^(?:day month|day week|hour week|hour day)$/.test(pair) && r <= 60 && whole))) link(b, a);
    }
  }
  // An audit or a first month at its own price, then so much a month: with a sum that proves it, or with words that say so.
  const monthly = groups.filter((g) => g.unit === "month").sort((a, b) => b.w - a.w);
  for (const m of monthly) {
    inTime();
    for (const f of groups.filter((g) => g !== m && (g.unit === "once" || g.unit === "month") && g.v !== m.v)) {
      const t = one.find((x) => x !== f && x.v > f.v && x.v > m.v && [months, (months ?? 0) - 1, ...x.all.flatMap((a) => [...spoken[a.k]])].some((n) => n && n > 0 && n <= 36 && about(f.v + m.v * n, x.v)));
      const n = t && (about(f.v + m.v * (months ?? 0), t.v) ? 0 : 1);
      if (t && (FIRST.test(saidOf(f)) || f.all.some((x) => m.all.some((y) => y.k === x.k)))) link(f, m), link(t, m), (once ??= { first: f, month: m, apart: n === 0 });
      else if (!once && f.unit === "once" && f.w >= 3 && !f.soft && (LOOKS_FIRST.test(nearOf(f)) || f.all.some((a) => LOOKS_FIRST.test(a.line.slice(a.end, a.end + 48).split(/[.;|]/)[0]))) && f.all.some((x) => m.all.some((y) => y.k === x.k))) link(f, m, false), (once = { first: f, month: m, apart: true });
    }
  }
  // Lines and their sum, and payments of one price.
  const lineOf = new Set<Group>();
  for (const t of groups) for (const x of t.all.flatMap((a) => sums.get(spot(a)) ?? [])) for (const g of groups) if (g !== t && (g.unit === "once" || g.unit === t.unit) && g.all.some((a) => spot(a) === x)) link(g, t), lineOf.add(g);
  for (const p of one.filter((g) => g.all.some((a) => a.soft === "payment") || g.all.length > 1)) for (const t of one) if (t !== p && [2, 3, 4, 5, 6].some((n) => about(p.v * n, t.v)) && (t.w >= 3 || root(t) !== t)) link(p, t);
  // Two prices a month: the first few months, and the months after them.
  const [top, ...others] = monthly.filter((g) => !g.soft);
  const steps = (g: Group) => g.all.some((a) => THEN.test(a.line.slice(Math.max(0, a.at - 70), a.at)) || THEN.test(a.label) || THEN.test(a.above));
  const begins = (g: Group) => g.all.some((a) => FIRST.test(a.above) || FIRST.test(a.label) || FIRST.test(a.line.slice(Math.max(0, a.at - 40), a.at)) || /\bmonths? (?:1|one)\b/i.test(a.line.slice(0, a.at)));
  let then: { early: Group; late: Group } | null = null;
  for (const g of others) if (!then && root(g) !== root(top) && g.w >= COULD - 2 && (steps(g) || steps(top)) && !(steps(g) && steps(top) && !begins(g) && !begins(top))) then = steps(g) && !(steps(top) && begins(g)) ? { early: top, late: g } : { early: g, late: top };
  if (then) link(then.early, then.late, false);
  // "First month | $7,700", "Every month after | $3,500": neither says "a month" after it.
  if (!monthly.length && one.length >= 2) {
    const f = one.find((g) => /\b(?:first month|month (?:1|one))\b/i.test(nearOf(g)));
    const m = one.find((g) => g !== f && /\b(?:(?:every|each) month (?:after|from)|months? (?:2|two)|after that|thereafter)\b/i.test(nearOf(g)));
    if (f && m) (m.unit = "month"), (f.unit = "month"), link(f, m, false), (then = { early: f, late: m });
  }
  // "First month" over "$7,700", beside "$3,500 each month": only the second says a month, and the first is one.
  if (!then && !once && top && !others.length) {
    const f = one.find((g) => !g.soft && g.w >= COULD - 2 && /\b(?:first month|month (?:1|one))\b/i.test(nearOf(g)) && g.all.some((x) => top.all.some((y) => y.k === x.k)));
    if (f) (f.unit = "month"), link(f, top, false), (then = { early: f, late: top });
  }

  // "Month 1: $7,700. Month 2 onward: $3,500. Billed at $175 an hour": the rate behind a price that is whole without it.
  const main = then ? [then.early, then.late] : once ? [once.month] : [];
  for (const h of main.length ? per.filter((g) => g.unit === "hour" && !g.soft && root(g) !== root(main[0])) : [])
    if (main.every((g) => times(g.v / h.v, Math.round((g.v / h.v) * 2) / 2)) && h.all.every((a) => main[0].all.some((x) => x.k === a.k)) && !/\b(?:or|either|instead|option|alternative\w*)\b/i.test(nearOf(h))) link(h, main[0], false);

  const comps = [...new Set(groups.map(root))].map((r) => {
    const gs = groups.filter((g) => root(g) === r);
    const live = gs.filter((g) => !g.soft);
    return { gs, w: Math.max(...(live.length ? live : gs).map((g) => g.w)) + (gs.some((g) => proved.has(g)) ? 1.5 : 0), soft: !live.length, at: Math.min(...gs.flatMap((g) => g.all.map((a) => a.k * 1000 + a.row))) };
  });
  const build = (gs: Group[]): PriceRead => {
    const best = (u: Unit) => gs.filter((g) => g.unit === u).sort((a, b) => b.w - a.w)[0];
    const out: PriceRead = {};
    const m = then && gs.includes(then.late) ? then.late : once && gs.includes(once.month) ? once.month : best("month");
    if (m) {
      out.monthly = m.v;
      const h = m.all.find((a) => a.hours)?.hours ?? hours;
      if (h) out.hours = h;
      if (once && gs.includes(once.first) && once.month === m) out.first = { amount: once.first.v, months: 1, ...(once.apart ? { once: true as const } : {}) };
      if (then && gs.includes(then.late)) {
        const n = then.early.all.map((a) => a.line.match(new RegExp(`\\b(?:months?|mos?\\.?) (?:1|one)\\s*(?:-|–|—|to|through)\\s*(${N})\\b`, "i"))?.[1] ?? a.line.match(new RegExp(`\\bfirst (${N}) months\\b`, "i"))?.[1]).find(Boolean);
        const early = n ? count(n) : /\bfirst month\b|\bmonth (?:1|one)\b/i.test(nearOf(then.early)) ? 1 : 0;
        if (early === 1) out.first = { amount: then.early.v, months: 1 };
        else {
          out.monthly = then.early.v;
          out.then = then.late.v;
          const term = termOf(rows, TERM[0][0]);
          if (term) out.term = term;
        }
      }
    } else {
      for (const u of ["quarter", "week", "day", "hour", "year"] as const) if (best(u) && !out.quarterly && !out.weekly && !out.daily && !out.hourly) out[FIELD[u]] = best(u).v;
      if (out.hourly && hours) out.hours = hours;
    }
    if (m && best("hour")) out.rate = best("hour").v;
    if (m && best("quarter") && !about(best("quarter").v, m.v * 3)) out.quarterly = best("quarter").v;
    const totals = gs.filter((g) => g.unit === "once" && g !== once?.first && !lineOf.has(g));
    // Parts of a price and their sum: the sum is the price.
    const t = totals.filter((g) => proved.has(g)).sort((a, b) => b.v - a.v)[0] ?? totals.sort((a, b) => b.w - a.w)[0];
    if (t && !(m && !proved.has(t))) out.total = t.v;
    // "Four quarters, $78,000 for the year": the sum says how long it runs.
    const [step, len] = out.monthly ? [out.monthly, 1] : out.quarterly ? [out.quarterly, 3] : [0, 0];
    const runs = step && out.total && !out.first && !out.then ? out.total / step : 0;
    if (runs >= 1 && Number.isInteger(runs) && runs * len <= 36) out.months = runs * len;
    if (out.daily && out.total && times(out.total / out.daily, Math.round(out.total / out.daily))) out.days = Math.round(out.total / out.daily);
    return out;
  };
  const strong = (gs: Group[]) => gs.flatMap((g) => g.all).sort((a, b) => b.w - a.w)[0];
  // One payment of a few: what they add up to is asked, never one of them shown as the whole.
  const parted = comps.filter((c) => c.gs.every((g) => g.unit === "once" && g.all.every((a) => a.soft === "payment")));
  const real = comps.filter((c) => !parted.includes(c) || (parted.length === 1 && c.gs[0].all.length === 1));
  const able = real.filter((c) => c.w >= COULD && !c.soft).sort((a, b) => b.w - a.w);
  // "A pilot at $7,500, and if we both like it $6,000 a month": one time first, a month after. Which one is the price?
  const later = able.length === 1 && able[0].gs.every((g) => g.unit === "once") ? real.filter((c) => c.soft && c.w >= COULD && c.gs.some((g) => g.unit === "month")) : [];
  if (able.length === 1 && !later.length) return { price: rest(build(able[0].gs)), prices: [], at: strong(able[0].gs)?.k };
  const could = (able.length ? [...able, ...later] : real.filter((c) => c.w >= 1).sort((a, b) => b.w - a.w)).slice(0, 4).sort((a, b) => a.at - b.at);
  if (could.length) {
    const names = could.map((c) => (maybe as Pack[] | null)?.find((x) => c.gs.some((g) => g.all.includes(x.a)))?.name);
    const all1 = names.length > 1 && names.every(Boolean);
    return { price: null, prices: could.map((c, i) => ({ ...choice(rest(build(c.gs)), strong(c.gs)), ...(all1 ? { called: names[i]! } : {}) })), at: strong(could[0].gs)?.k };
  }
  // Lines with no sum, or only a share: what they add up to is asked, never taken.
  return share ? { price: rest({}), prices: [] } : { price: null, prices: [] };
}

/** "Months 1 to 3: $9,000. From month 4: $4,000" said as two steps of one price: the first months, then what holds from there on. */
export function inSteps(p: PriceRead): PriceRead {
  const { then, term, ...rest } = p;
  if (!then) return rest;
  if (!rest.first && rest.monthly && rest.months && rest.monthly !== then) return { ...rest, first: { amount: rest.monthly, months: rest.months }, monthly: then, months: term };
  return { ...rest, ...(rest.first || !rest.monthly ? { monthly: then } : {}) };
}
/** Every amount in a price. */
/** The parts of a price an amount in the member's own words can be. "sum": the first term added up. */
export type PriceField = "monthly" | "total" | "hourly" | "daily" | "weekly" | "quarterly" | "yearly" | "rate" | "first" | "then" | "sum";
/** An amount of the member's own in their words. With `is` it is the price itself, and follows the price they confirm. */
export interface OwnAmount {
  say: string;
  is?: PriceField;
}
const ONES = ["monthly", "total", "hourly", "daily", "weekly", "quarterly", "yearly", "rate", "then"] as const;
/** What one part of a price comes to, or null when it has none. */
export function amountIn(p: PriceRead | null | undefined, f: PriceField): number | null {
  if (!p) return null;
  if (f === "first") return p.first?.amount ?? null;
  if (f !== "sum") return p[f] ?? null;
  if (!p.monthly || !p.months) return p.total ?? null;
  if (!p.first) return p.monthly * p.months;
  return p.first.once ? p.first.amount + p.monthly * p.months : p.first.amount * p.first.months + p.monthly * Math.max(0, p.months - p.first.months);
}
/** Which part of a price this amount is. */
export const fieldOf = (p: PriceRead | null | undefined, v: number): PriceField | null => (p && v ? (ONES.find((f) => p[f] === v) ?? (p.first?.amount === v ? "first" : amountIn(p, "sum") === v ? "sum" : null)) : null);
export const amountsOf = (p: PriceRead): number[] => [p.monthly, p.total, p.hourly, p.daily, p.weekly, p.quarterly, p.yearly, p.rate, p.first?.amount, p.then].filter((x): x is number => !!x);
