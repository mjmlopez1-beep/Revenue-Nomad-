/**
 * What a job posting that Merlin reads anyway says about the seat and the company behind it (RN_SITE_FACTS=1): the pay as
 * a range with its unit, the hours, where the work can be done, the title it reports to, and the company's place, size,
 * year, kind and website. Read by rules, from the board's own labels first ("Compensation", "$70 - $85 / hr"), then from
 * the posting's own words, with the company as the subject.
 *
 * Wrong is worse than missing: two different hours or two different pays give none, a job's city is never the company's
 * headquarters, and a posting for somebody else ("Our client is seeking", a text about another company) says nothing about
 * the company it is listed under. Titles only: never a name, an email or a phone. Pure, no network.
 */
import { typesOf, ownObjects, readPage, type Line } from "./html";
import { toAProgram } from "./orders";
import { ownWords } from "./others";
import { factsIn, oneRaise, oneSize, oneYear, bandOf, rangeOf, type Size } from "./page";
import { headquarters, namePattern, NOT_SUBJECT, onePlace, sentencesOf, supposes } from "./place";
import type { PostingFacts } from "./types";

export interface PostingAbout {
  /** The listing's company, as the scan stored it. */
  company: string;
  /** The job's title, as the scan stored it. */
  title: string;
  url: string;
  now: string;
}

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
/** Letters and digits only, so "Growth & Partnerships Lead" and "Growth and Partnerships Lead" are one. */
const bare = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/* ---------- which lines are the posting ---------- */

/** Where a board's page stops being this posting and starts on others, or on how the board works. */
const PAST = /^(?:how to get in touch|related jobs?|similar jobs?|similar roles|other (?:open )?(?:jobs|roles|positions)|more (?:open )?(?:jobs|roles)(?: .*)?|more .{2,40} jobs|more|recommended jobs?|you (?:may|might) also like|job overview|job location|people also viewed|jobs? (?:you|by|in) .{2,30}|bookmarks? .{0,10}share|share this job|latest jobs?|featured jobs?)$/i;
/** The part on how to apply: nothing in it is about the company, but some boards put their own facts after it. */
const APPLY = /^(?:how to apply|to apply|application(?: process| instructions)?|next steps|apply now)\s*:?$/i;

interface Body {
  lines: Line[];
  /** The page has a line with the job's own title: it is this posting, not a list of jobs or a page that moved on. */
  found: boolean;
}
/** Words a title can gain or lose when a poster edits it ("Sales & Events Manager", "Sales Manager"). */
const wordsOf = (s: string) => new Set(bare(s).split(" ").filter((w) => w && !/^(?:and|of|the|a|for|fractional|interim|part|time|contract|remote|new)$/.test(w)));
function bodyOf(lines: Line[], title: string): Body {
  const t = bare(title);
  let at = t ? lines.findIndex((l) => l.text.length < 200 && (l.heading || lines.length < 400) && (bare(l.text) === t || ` ${bare(l.text)} `.startsWith(` ${t} `))) : -1;
  if (at < 0 && t) {
    // The title was edited since: the one heading that has nothing but words of the old one, and most of them.
    const old = wordsOf(title);
    const near = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.heading && l.text.length < 120 && wordsOf(l.text).size >= 2 && [...wordsOf(l.text)].every((w) => old.has(w)) && wordsOf(l.text).size >= old.size * 0.6);
    if (near.length === 1) at = near[0].i;
  }
  if (at < 0) return { lines: [], found: false };
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => l.text.length < 60 && PAST.test(l.text.replace(/\s*:$/, "")));
  return { lines: end < 0 ? rest : rest.slice(0, end), found: true };
}

/* ---------- labels ---------- */

type Label = "hours" | "pay" | "stage" | "industry" | "where" | "reports" | "department" | "size" | "hq" | "website" | "founded";
const LABELS: [Label, RegExp][] = [
  ["hours", /^(?:weekly commitment|weekly hours|work(?:ing)? hours|hours(?: (?:per|a) week)?|expected hours|time commitment|commitment)$/i],
  ["pay", /^(?:compensation(?: range)?|pay(?: (?:range|rate))?|(?:hourly |monthly )?rate(?: range)?|salary(?: range)?|monthly retainer|retainer)$/i],
  ["stage", /^(?:company stage|stage|funding stage|company type|ownership|organi[sz]ation type)$/i],
  ["industry", /^(?:industry|company industry|sector)$/i],
  ["where", /^(?:location|work location|location type|workplace(?: type)?)$/i],
  ["reports", /^(?:reports? (?:in)?to|reporting (?:in)?to|reporting line|you(?:'|’)?ll report to|you will report to)$/i],
  ["department", /^(?:department|business unit)$/i],
  ["size", /^(?:company size|number of employees|employees|headcount|team size)$/i],
  ["hq", /^(?:headquarters|company headquarters|hq|head office|headquartered in)$/i],
  ["website", /^(?:website|company website|web ?site)$/i],
  ["founded", /^(?:founded|year founded|founded in)$/i],
];
const labelOf = (s: string): Label | null => {
  const t = s.replace(/\s*[:：]\s*$/, "").trim();
  return t.length > 34 ? null : LABELS.find(([, re]) => re.test(t))?.[0] ?? null;
};
/** Every value the posting gives under each label, in order. */
function labelled(lines: Line[]): Map<Label, string[]> {
  const out = new Map<Label, string[]>();
  const put = (k: Label, v: string) => {
    const t = flat(v);
    if (t && t.length <= 300) out.set(k, [...(out.get(k) ?? []), t]);
  };
  lines.forEach((l, i) => {
    const inline = /^([^:：]{2,34})[:：]\s*(\S.*)$/.exec(l.text);
    if (inline) {
      const k = labelOf(inline[1]);
      if (k) put(k, inline[2]);
      return;
    }
    const k = l.heading || /[:：]\s*$/.test(l.text) || l.text.length < 26 ? labelOf(l.text) : null;
    const next = lines[i + 1];
    // A bare word ("Employees") is a label only when it is written as one: a heading, or with its colon.
    if (k && next && !next.heading && !labelOf(next.text) && (l.heading || /[:：]\s*$/.test(l.text))) put(k, next.text);
  });
  return out;
}

/* ---------- pay ---------- */

// "A $120 rate" is no Australian dollar, and "HK$900", "R$ 300" is no dollar at all: the letters in front belong to the sign.
const CUR = String.raw`(?<![\p{L}\d])(?:(?:US|USD|CA|CAD|C|AU|AUD|A|NZ|NZD)\$|(?:USD|CAD|AUD|NZD|US)\s\$)|(?<![\p{L}$])(?<!\b(?:HK|R|S|MX|NT|SG|HKD|SGD|MXN|BRL|TWD)\s)\$|€|£`;
/** A money named by its letters beside the number: "$120 CAD per hour", "$120 per hour (AUD)". Every other one than these is not read. */
const CODES = "USD|CAD|AUD|NZD|HKD|SGD|MXN|BRL|TWD|JMD|TTD|BZD|FJD|BSD|BBD|EUR|GBP|INR|PHP|ZAR|CHF|SEK|NOK|DKK";
const CODE_SIGN: Record<string, string> = { USD: "$", CAD: "C$", AUD: "A$", NZD: "NZ$", EUR: "€", GBP: "£" };
const CODE_IN = new RegExp(`\\b(${CODES})\\b|\\b(canadian|australian|new zealand|hong kong|singapore|jamaican)\\s+dollars?\\b`, "gi");
const LAND_CODE: Record<string, string> = { canadian: "CAD", australian: "AUD", "new zealand": "NZD", "hong kong": "HKD", singapore: "SGD", jamaican: "JMD" };
/** The sign with the money's own name taken in: null when the words name one Merlin does not read, or two. */
function signOf(sign: string, near: string, whole: string): string | null {
  const codes = (t: string) => new Set([...t.matchAll(CODE_IN)].map((m) => (m[1] ? m[1].toUpperCase() : LAND_CODE[m[2].toLowerCase()])));
  if (sign !== "$") {
    const c = codes(near);
    return [...c].every((x) => CODE_SIGN[x] === sign) ? sign : null;
  }
  const here = codes(near);
  // "All amounts are in CAD", anywhere in the posting.
  const c = here.size ? here : codes(whole);
  if (!c.size) return "$";
  return c.size === 1 ? CODE_SIGN[[...c][0]] ?? null : c.has("USD") && !here.size ? "$" : null;
}
const AMT = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,2})?`;
const SUMS = String.raw`(${CUR})\s?(${AMT})\s?(k)?(?![\p{L}\d])(?:\s*(?:${CODES}))?(?:\s*(?:[-–—]|to|and)\s*(?:${CUR})?\s?(${AMT})\s?(k)?(?![\p{L}\d]))?\s*(\+)?`;
const UNIT = String.raw`(hour|hr|month|mo|week|wk|day|year|yr|annum)`;
const PAY = new RegExp(`${SUMS}\\s*\\(?(?:${CODES})?\\)?\\s*(?:\\/\\s*|per\\s+|an?\\s+|p\\.?)${UNIT}s?\\b`, "giu");
/** "The hourly rate range for this role is $90 – $110": the unit stands before the money. */
const PAY_BEFORE = new RegExp(`\\b(hourly|monthly|weekly|daily|annual|yearly)\\s+(?:base\\s+)?(?:pay|rate|salary|retainer|fee|compensation)(?:\\s+range)?(?:\\s+(?:for|of)\\s+(?:this|the)\\s+(?:role|position|job|engagement|contract))?\\s*(?:is|will be|:|of|ranges? from|between|starts? at)?\\s*${SUMS}(?!\\s*(?:\\/|per\\b|an?\\s+(?:hour|month)))`, "giu");
/** Money that is not this job's pay: what clients pay or save, a budget to run, a sum to raise. */
const NOT_PAY_BEFORE = /\b(?:clients?|customers?|patients?|users?|members|bill(?:s|ed|ing)?|charges?|charged|saves?|saving|worth|value|valued|manag(?:e|ed|ing)|budgets?|spend(?:s|ing)?|spent|revenue|sales|arr|mrr|donat\w*|bonus(?:es)?|commissions?|stipend|allowance|fund(?:ed|raising)?)\b[^.;:$€£]{0,40}$/i;
const NOT_PAY_AFTER = /^\s*(?:\+\s*)?(?:in|of|on)?\s*(?:[\p{L}-]+\s+){0,3}(?:spend|budgets?|revenue|mrr|arr|sales|media|donations|savings|stipend|allowance|bonus|commission|subscription|plan)\b/iu;
/** What others are paid: the market, or the people who already work there. */
const OTHERS_PAY = /\b(?:(?:market|industry|going|average)\s+(?:rate|pay|salary)s?|our\s+(?:[\p{L}-]+\s+){1,3}?(?:earn|make|are\s+paid|get\s+paid))\b[^.;:$€£]{0,40}$/iu;
/** Money for the whole job, of which this role is a part: "$150,000 a year, full-time equivalent, pro-rated". */
const WHOLE_JOB = /\b(?:full[\s-]?time equivalent|fte|pro[\s-]?rat(?:a|ed)|annuali[sz]ed|(?:on a|if) full[\s-]?time)\b/i;
/** "$100/hr - $150/hr": the unit said twice is one range. */
const TWICE = new RegExp(`((?:${CUR})\\s?(?:${AMT})\\s?k?)\\s*(?:\\/\\s*|per\\s+|an?\\s+)${UNIT}s?\\s*((?:[-–—]|to)\\s*(?:${CUR})\\s?(?:${AMT})\\s?k?\\s*(?:\\/\\s*|per\\s+|an?\\s+)\\2s?\\b)`, "giu");
const UNIT_OF: Record<string, "hr" | "day" | "wk" | "mo" | "yr"> = { hour: "hr", hr: "hr", hourly: "hr", day: "day", daily: "day", week: "wk", wk: "wk", weekly: "wk", month: "mo", mo: "mo", monthly: "mo", year: "yr", yr: "yr", annum: "yr", annual: "yr", yearly: "yr" };
/** What a person can be paid by the hour, day, week, month and year: outside it, the money is something else. */
const SANE: Record<string, [number, number]> = { hr: [10, 1_500], day: [80, 15_000], wk: [100, 50_000], mo: [200, 150_000], yr: [5_000, 2_000_000] };

export interface Pay {
  lo: number;
  hi: number;
  unit: "hr" | "day" | "wk" | "mo" | "yr";
  sign: string;
  /** One number that is only an end: "up to $150 an hour", "from $100 an hour", "$100+ an hour". */
  end?: "most" | "least";
}
const MOST = /\b(?:up\s+to|as\s+much\s+as|max(?:imum)?(?:\s+of)?|no\s+more\s+than)\s*$/i;
const LEAST = /\b(?:from|start(?:s|ing)?\s+(?:at|from)|at\s+least|min(?:imum)?(?:\s+of)?)\s*$/i;
function payOf(sign: string, a: string, ka: string | undefined, b: string | undefined, kb: string | undefined, unit: string): Pay | null {
  const n = (x: string, k: string | undefined) => Number(x.replace(/,/g, "")) * (k ? 1_000 : 1);
  const u = UNIT_OF[unit.toLowerCase()];
  let lo = n(a, ka ?? (b && kb && Number(a.replace(/,/g, "")) < 1_000 ? kb : undefined));
  let hi = b ? n(b, kb) : lo;
  if (hi < lo) [lo, hi] = [hi, lo];
  const [least, most] = SANE[u];
  if (!(lo >= least && hi <= most) || hi > lo * 5) return null;
  return { lo, hi, unit: u, sign: sign.replace(/\s+/g, "").toUpperCase().replace(/^US(?:D)?\$$/, "$").replace(/^(AU|CA|NZ)D?\$$/, "$1$$").replace(/^AU\$$/, "A$").replace(/^CA\$$/, "C$") };
}
/** All that may stand before the money or the hours in a line that is the posting's own field: "Contract, remote, 10 hours a week, $140/hr". */
const FIELD_WORDS = new Set(
  ("a an the of is are will be to and or for at from up about around approximately approx roughly between estimated expected flexible minimum maximum min max starting start starts plus with on per x " +
    "contract contractor part full time parttime fulltime freelance consultant consulting independent temporary permanent ongoing long short term fractional interim remote hybrid onsite site in person " +
    "role position job engagement commitment workload work working time hours hour hrs hr h week weekly wk month monthly mo day daily days year yearly annual annually pay paid rate rates range base " +
    "compensation comp salary retainer fee usd us cad aud nzd gbp eur equity w c corp us based month months monday friday mondays fridays through this our your").split(" "),
);
/** The role as the one spoken of: "This role", "The position", "Our fractional CFO engagement". Never the one before it, or one like it. */
const THIS_ROLE = String.raw`(?:this|the|our)\s+(?!(?:[\p{L}-]+\s+){0,2}?(?:previous|prior|last|former|similar|other|next|average|typical|market)\b)(?:[\p{L}-]+\s+){0,3}?(?:role|position|job|engagement|contract|opportunity|commitment|assignment|workload)`;
const SMALL = String.raw`(?:(?:a|an|the|you|up|to|from|of|at|for|in|is|be|about|around|approximately|roughly|between|only|just|least|most|on|average|total|competitive|flat|fixed|starting|hourly|monthly|weekly|daily|base|expected|estimated|rate|rates|pay|retainer|fee|salary|range|hours|time|commitment|minimum|maximum|initially|typically|usually|generally|ideally)\s*[,:]?\s*)*`;
const TIED: RegExp[] = [
  // "You will work", "you'd be paid", "You can expect to earn".
  new RegExp(String.raw`\b(?:you|the\s+(?:successful\s+|ideal\s+|right\s+)?candidate)(?:\s+(?:will|can|would|should|may)|['’](?:ll|d|re))?\s+(?:(?:be|expect|to|also|initially|typically|usually|generally|probably|likely|get|commit(?:\s+to)?|start(?:\s+(?:with|at))?)\s+){0,4}(?:work|working|paid|earn|make|receive|commit(?:ting)?(?:\s+to)?|spend|expect|start(?:\s+(?:with|at))?|available|put\s+in)\s*${SMALL}$`, "iu"),
  // "We pay", "We offer a retainer of", "We expect about", "We need a CFO for" is below.
  new RegExp(String.raw`(?:^|[,;.]\s*|\band\s+)we(?:\s+(?:will|can|would|are|have)|['’](?:ll|re|ve))?\s+(?:pay|paying|offer|offering|expect|expecting|estimate|anticipate|need|budgeted|envision|foresee|see\s+this\s+as)\s*${SMALL}$`, "iu"),
  // "Join our team for", "Our team expects".
  new RegExp(String.raw`(?:\bjoin\s+(?:us|our\s+team)|\bour\s+team\s+(?:expects|needs(?:\s+you)?|asks))\s*${SMALL}$`, "iu"),
  // "Expect 8 hours", "Plan on", "Approximately".
  new RegExp(String.raw`^(?:please\s+)?(?:expect(?:\s+to\s+(?:work|earn|spend))?|plan\s+(?:on|for)|requires?|requiring|must\s+be\s+available|available|ability\s+to\s+(?:work|commit(?:\s+to)?)|able\s+to\s+(?:work|commit(?:\s+to)?))\s*${SMALL}$`, "iu"),
  // "This role pays", "The engagement will start at".
  new RegExp(String.raw`(?:^|[,;(]\s*|\b(?:while|as|and|that|so)\s+)${THIS_ROLE}(?:\s*,[^,]{2,60},)?(?:\s+(?:is|are|was|will|would|can|may|pays?|offers?|requires?|needs?|starts?|begins?|runs?|be|being|estimated|expected|anticipated|designed|budgeted|paid|to|compensated|remote|part[- ]time|fractional|contract|and|a|an|require|start|pay|involve|involves|calls?|averages?|average|total|takes?|take|has|have|with|comes?|come|ongoing|flexible|hybrid|full[- ]time|roughly|not|exceed))*\s*[,:–—-]?\s*${SMALL}$`, "iu"),
  // "The hourly rate is", "Compensation:", "Our budget for this role is", "Weekly hours:".
  new RegExp(String.raw`^\W*(?:(?:the|our|your)\s+)?(?:(?:expected|base|hourly|monthly|weekly|annual|target|starting|estimated|total|cash|proposed|time|anticipated|initial)\s+)*(?:rates?|range|pay|compensation|comp|salary|retainer|budget|hours|commitment|workload|availability|schedule)(?:\s+range)?(?:\s+(?:for|of|in)\s+(?:${THIS_ROLE}|this|the\s+role))?\s*(?:is|are|will\s+be|would\s+be|ranges?|starts?|begins?|can\s+be)?\s*[:–—-]?\s*${SMALL}$`, "iu"),
];
const WANTED = /\b(?:hiring|looking\s+(?:for|to\s+(?:hire|add|bring\s+on|engage))|seeking|in\s+search\s+of|searching\s+for|(?:we|company|client|team)\s+(?:needs?|wants?)|seeks)\s+(?:to\s+(?:hire|add|engage)\s+)?(.{3,200})$/iu;
const WANTED_ONE = /\b(?:fractional|interim|leader|executive|operator|someone|professional|expert|consultant|head|chief)\b/i;
/** The person hired and nobody they in turn run: "a CFO to manage a bookkeeper working 20 hours". */
const AND_OTHERS = /\b(?:who|whose|manag\w+|supervis\w+|oversee\w*|alongside|with\s+(?:a|an|our|two|three|several)\s+\p{L}+|support\w*\s+(?:by|from)|replac\w+|separate|another|also|(?:and|or)\s+(?:an?|our|two|three|several))\b/iu;
/** What ties the money or the hours to the one wanted: "a CFO at", "a leader for", "a CFO, 10 hours", never "someone to take us from". */
const TIES = new RegExp(String.raw`(?:\b(?:at|for|paying|offering|with)|[,:(–—-]|\b(?:leader|executive|consultant|head|chief|professional|expert|c[a-z]{1,2}o|vp))\s*${SMALL}$`, "iu");
/** Behind the money, what it is for: only the role itself and its time may stand there, never "in rent", "for your phone", "toward training". */
const SPENT_ON = /^\W{0,3}(?:in\s+(?!(?:cash|salary|fees?|base|total|compensation|pay|usd|retainer|us|exchange|addition)\b)|on\s+(?!(?:a|an|average|top|1099|w-?2|contract|target)\b)|to(?:wards?)?\s+(?:an?|our|the|its|their|your|\p{L}+ing)\b|for\s+(?!(?:about\s+|around\s+|approximately\s+|roughly\s+|up\s+to\s+|at\s+least\s+)?\d|(?:this|the|an?|our|these)\s+(?:[\p{L}/-]+\s+){0,3}?(?:role|position|job|engagement|contract|opportunity|right|first|initial|work|months?|cfo|cmo|coo|cro|cto|person|candidate|scope)\b|(?:all\s+)?hours\b|part[\s-]time|full[\s-]time|fractional|roughly|approximately))/iu;
/**
 * Whether the money or the hours at a place in a sentence are this role's, by what stands before them. Only the ways a
 * posting says it count: a field of its own, "you will work", "we pay", "this role pays", "the hourly rate is", "we are
 * hiring a CFO at". Whatever else a sentence says, a price, a client's hours, a colleague's pay, is nobody's here.
 */
function ofThisRole(sentence: string, at: number, title: string): boolean {
  const own = wordsOf(title);
  const before = sentence.slice(0, at).trimEnd();
  if (before.length > 300) return false;
  // What another sum or another number of hours says before this one is part of the same field.
  const plain = before.replace(/[$€£]?\s?\d[\d,.]*\s?k?\+?/g, " ");
  const ws = bare(plain).split(" ").filter(Boolean);
  if (ws.length <= 14 && !/^(?:an?|our|one)\s+(?:\p{L}+\s+)?(?:contractor|consultant)\b/iu.test(before) && ws.every((w) => FIELD_WORDS.has(w) || own.has(w))) return true;
  const last = before.replace(/^.*[;•|]\s*/s, "");
  if (TIED.some((re) => re.test(last))) return true;
  // "The CFO will be paid".
  const subject = /^(?:the|our|your|this)\s+((?:[\p{L}/-]+\s+){1,5}?)(?:is|will|would|can|works?|pays?)\b(?:\s+(?:be|expected|to|paid|work|commit|available|pay))*\s*(.*)$/iu.exec(last);
  if (subject && [...wordsOf(subject[1])].some((w) => own.has(w)) && [...wordsOf(subject[1])].every((w) => own.has(w) || FIELD_WORDS.has(w)) && new RegExp(`^${SMALL}$`, "iu").test(subject[2])) return true;
  const want = WANTED.exec(last);
  return !!want && !AND_OTHERS.test(want[1]) && TIES.test(last) && (WANTED_ONE.test(want[1]) || [...wordsOf(want[1])].some((w) => own.has(w)));
}

/** Every pay a text gives. `title`: the job's title, when the text is the posting's own words and not a board's field: then only what the words tie to this role counts. */
export function paysIn(raw: string, title?: string, whole = raw): Pay[] {
  const text = raw.replace(TWICE, "$1 $3");
  const out: Pay[] = [];
  const add = (m: RegExpMatchArray, sign: string, p: Pay | null, plus?: string) => {
    const from = m.index!, to = from + m[0].length;
    if (!p || (p.unit === "yr" && WHOLE_JOB.test(text.slice(Math.max(0, from - 70), to + 70))) || NOT_PAY_BEFORE.test(text.slice(Math.max(0, from - 70), from).replace(/\bbudgets?\s+(?:for|of)\s+(?:this|the)\s+(?:role|position|engagement)\b/gi, "")) || OTHERS_PAY.test(text.slice(Math.max(0, from - 90), from)) || NOT_PAY_AFTER.test(text.slice(to, to + 60))) return;
    if (title !== undefined) {
      const [s, here] = sentenceAt(text, from);
      if (!ofThisRole(s, here, title) || SPENT_ON.test(text.slice(to, to + 60))) return;
    }
    const real = signOf(sign, text.slice(Math.max(0, from - 6), to + 14), whole);
    if (!real) return;
    const before = text.slice(Math.max(0, from - 30), from) + text.slice(from, to).split(/(?:(?:US|USD|CA|CAD|C|AU|AUD|A|NZ|NZD)\s?)?[$€£]/)[0];
    const end = p.hi > p.lo ? undefined : MOST.test(before) ? "most" : plus || LEAST.test(before) ? "least" : undefined;
    out.push({ ...p, sign: real, ...(end ? { end } : {}) });
  };
  for (const m of text.matchAll(PAY)) {
    const p = payOf(m[1], m[2], m[3], m[4], m[5], m[7]);
    add(m, p?.sign ?? "", p, m[6]);
  }
  for (const m of text.matchAll(PAY_BEFORE)) {
    const p = payOf(m[2], m[3], m[4], m[5], m[6], m[1]);
    add(m, p?.sign ?? "", p, m[7]);
  }
  return out;
}
const sum = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const payText = (p: Pay): string => `${p.end === "most" ? "Up to " : p.end === "least" ? "From " : ""}${p.sign}${sum(p.lo)}${p.hi > p.lo ? `–${p.sign}${sum(p.hi)}` : ""}/${p.unit}`;
/** One pay: the board's own field, when the words do not say another; else the one the words give. Two different ones are none. */
function onePay(board: Pay[], words: Pay[]): Pay | null {
  const same = (a: Pay, b: Pay) => a.unit === b.unit && a.sign === b.sign && a.lo === b.lo && a.hi === b.hi && a.end === b.end;
  const meets = (a: Pay, b: Pay) => a.unit !== b.unit || (a.lo <= b.hi && b.lo <= a.hi);
  const first = board[0] ?? words[0];
  if (!first) return null;
  if (board.length) return board.every((p) => same(p, first)) && words.every((p) => meets(p, first)) ? first : null;
  return words.every((p) => same(p, first)) ? first : null;
}

/* ---------- hours ---------- */

/** The sentence a place in a text stands in, and where in it. */
function sentenceAt(text: string, at: number): [string, number] {
  const from = text.lastIndexOf("\n", at) + 1;
  const end = text.indexOf("\n", at);
  const line = text.slice(from, end < 0 ? undefined : end);
  let start = 0;
  for (const s of sentencesOf(line)) {
    const k = line.indexOf(s, start);
    if (k < 0 || k > at - from) break;
    start = k;
    if (at - from < k + s.length) return [s, at - from - k];
  }
  return [line.slice(start), at - from - start];
}
const N_HOURS = String.raw`(\d{1,3})(?:\s*(?:[-–—]|to)\s*(\d{1,3}))?\s*(\+)?\s*(?:hrs?|hours?)`;
const HOURS_WEEK = new RegExp(`\\b${N_HOURS}\\.?\\s*(?:of work\\s*)?(?:\\/|per|a|each|every)\\s*(?:week|wk)\\b|\\b${N_HOURS}\\s+weekly\\b`, "gi");
const HOURS_MONTH = new RegExp(`\\b${N_HOURS}\\s*(?:\\/|per|a|each|every)\\s*(?:month|mo)\\b`, "i");
const HOURS_ALONE = new RegExp(`^\\s*(?:~|about|approximately|around|roughly|approx\\.?|up to)?\\s*${N_HOURS}\\b\\.?\\s*(?:\\/|per|a)?\\s*(?:week|wk)?`, "i");
/** Hours a week that are not this role's: what the product saves, when a clinic is open, what the others work, the hours to share with another time zone. */
const NOT_HOURS_BEFORE =
  /\b(?:sav(?:e|es|ed|ing)|free(?:s|d|ing)?\s+up|reclaim\w*|reduc\w+|cut(?:s|ting)?|los(?:e|es|ing)|wast\w+|overlap\w*|open|operat(?:es?|ing|ional)|(?:our|the)\s+(?:[\p{L}-]+\s+){0,2}(?:clients|customers|users|employees|team|staff|crew|people)\s+(?:works?|spends?|gets?|gains?))\b[^.;:]{0,60}$/iu;
const NOT_HOURS_AFTER = /^\s*(?:(?:(?:of|in)\s+)?(?:saved|savings|overlap|back)\b|of\s+(?!(?:work|your|time|support|commitment|availability|fractional|remote|flexible|consulting|focused|dedicated|effort|engagement)\b))/i;
const NOT_FIXED = /\b(?:tbd|to be (?:determined|decided|agreed|discussed|confirmed)|negotiable)\b/i;
interface Week {
  lo: number;
  hi: number;
}
type Hours = Week | "open" | null;
const week = (a: string, b: string | undefined, plus: string | undefined): Hours => {
  const lo = Number(a), hi = b ? Number(b) : lo;
  if (plus) return "open"; // "20+ hours" gives a floor, not a week
  return lo >= 1 && hi >= lo && hi <= 60 ? { lo, hi } : null;
};
function hoursIn(board: string[], words: string, title: string): Hours {
  const seen: Hours[] = [];
  for (const v of board) {
    if (NOT_FIXED.test(v)) seen.push("open");
    else if (HOURS_MONTH.test(v)) seen.push("open"); // hours a month: no weekly number, and it says another week than one the text may give
    else {
      const m = HOURS_ALONE.exec(v);
      if (m) seen.push(week(m[1], m[2], m[3]));
    }
  }
  for (const m of words.matchAll(HOURS_WEEK)) if (ofThisRole(...sentenceAt(words, m.index), title) && !NOT_HOURS_BEFORE.test(words.slice(Math.max(0, m.index - 100), m.index)) && !NOT_HOURS_AFTER.test(words.slice(m.index + m[0].length, m.index + m[0].length + 30))) seen.push(week(m[1] ?? m[4], m[2] ?? m[5], m[3] ?? m[6]));
  const said = seen.filter((x): x is Week | "open" => !!x);
  if (!said.length) return null;
  if (said.includes("open")) return "open";
  const ws = said as Week[];
  // "12 - 18 hrs" on the board and "about 16 hours a week" in the text agree: the range says it all.
  const widest = ws.reduce((a, b) => (b.hi - b.lo > a.hi - a.lo ? b : a));
  return ws.every((x) => x.lo >= widest.lo && x.hi <= widest.hi) ? widest : "open";
}

/* ---------- who it reports to: a title, never a name ---------- */

const FIELD = String.raw`(?:sales|marketing|revenue|growth|finance|operations|product|engineering|technology|people|talent|human resources|hr|customer success|customer experience|partnerships|business development|communications|brand|digital|strategy|commercial|legal|programs?|development|advancement|creative|content|demand generation|e-?commerce|clinical|medical|design|data|security|administration|philanthropy|community)`;
const FIELDS = String.raw`${FIELD}(?:\s*(?:,|&|and|\/)\s*(?:and\s+)?${FIELD}){0,2}`;
const ONE_TITLE = String.raw`(?:chief\s+(?:[a-z]+\s+){1,2}officer|c[a-z]{1,2}o|ceo|(?:co-?)?founders?|owner|president|(?:managing|general|founding|senior)\s+partner|general\s+manager|general\s+counsel|(?:managing|executive|national|regional|creative|program|finance|marketing|sales|operations|commercial|group)\s+director|(?:svp|evp|vp|(?:senior\s+|executive\s+)?vice\s+president)(?:\s*,?\s*(?:of\s+)?${FIELDS})?|(?:global\s+)?head\s+of\s+${FIELDS}|(?:senior\s+)?director\s+of\s+${FIELDS}|board\s+of\s+directors|controller)`;
const TITLES = String.raw`${ONE_TITLE}(?:\s*(?:\/|&|and|,)\s*${ONE_TITLE}){0,2}`;
const TITLE_FIRST = new RegExp(`^(?:the\\s+|our\\s+|a\\s+|an\\s+)?(${TITLES})(?![\\p{L}\\p{N}])`, "iu");
const REPORTS = new RegExp(String.raw`\b(?:you(?:['’]d|['’]ll|\s+will|\s+would)?\s+report|(?:the\s+(?:role|position|successful candidate|(?:fractional\s+)?[\p{L}]{2,20})|this\s+(?:role|position)|role|position)\s+(?:will\s+)?reports?|reporting)\s+(?:directly\s+)?(?:in)?to\s+([^.;:!?]{2,120})`, "giu");
/** "The controller reports to the CFO" says nothing of this role: a job named there has to be this one. */
function reportsHere(said: string, title: string): boolean {
  const who = /^the\s+(.{2,40}?)\s+(?:will\s+)?reports?\b/iu.exec(said)?.[1];
  if (!who || /\b(?:role|position|successful candidate)$/i.test(who)) return true;
  const own = wordsOf(title);
  return [...wordsOf(who)].some((w) => own.has(w));
}
/** "Jane Doe, our CEO": the title behind a name, with the name left out. */
const AFTER_NAME = new RegExp(`^(?:\\p{Lu}[\\p{L}'’.-]+\\s+){1,4}?\\p{Lu}[\\p{L}'’.-]+\\s*(?:,|\\()\\s*(?:the\\s+|our\\s+)?(${TITLES})(?![\\p{L}\\p{N}])`, "u");
const AFTER_NAME_I = new RegExp(`(?:,|\\()\\s*(?:the\\s+|our\\s+)?(${TITLES})(?![\\p{L}\\p{N}])`, "iu");
const caps = (t: string) =>
  flat(t)
    .split(/(\s+|\/)/)
    .map((w) => (/^(?:ceo|coo|cfo|cto|cmo|cro|cpo|cio|cco|cso|chro|cdo|clo|vp|svp|evp|hr)$/i.test(w) ? w.toUpperCase() : /^(?:of|and|the)$/i.test(w) ? w.toLowerCase() : /^\p{Ll}/u.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
    .join("");
/** The title a stretch of text opens with: "Finance Director, side by side with the founder" gives "Finance Director". */
function titleFirst(raw: string): string | null {
  const t = flat(raw).replace(/^(?:either|both)\s+/i, "");
  const m = TITLE_FIRST.exec(t);
  if (m) return caps(m[1]).slice(0, 60);
  if (!AFTER_NAME.test(t) && !/^\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]+){0,3}\s*(?:,|\()/u.test(t)) return null;
  const n = AFTER_NAME_I.exec(t);
  return n && n.index < 60 ? caps(n[1]).slice(0, 60) : null;
}

/* ---------- the kind of company ---------- */

const STAGES: [string, RegExp][] = [
  ["Non-profit", /^(?:non-?\s?profit|not[- ]for[- ]profit|charity|501\s?\(?c\)?\s?\(?3\)?)(?: organi[sz]ation)?$/i],
  ["Bootstrapped", /^(?:bootstrapped|self[- ]funded)$/i],
  ["PE-backed", /^(?:pe|private equity)(?:[- ](?:backed|owned))?$/i],
  ["Public", /^(?:public(?:ly[- ](?:traded|listed))?(?: company)?|ipo)$/i],
  ["Family-owned", /^family[- ]owned(?: business)?$/i],
  ["VC-backed", /^(?:(?:early|growth|late|mid)[- ]stage vc|vc|(?:vc|venture)[- ]backed|venture capital|(?:pre-?)?seed|series [a-h])(?: (?:stage|funded|startup))?$/i],
];
/** Between the company and the kind it is, only plain words: "is a national nonprofit", never "is a software company for nonprofits". */
const PLAIN = String.raw`(?:(?!for\b|to\b|with\b|that\b|which\b|who\b|of\b|in\b|serving\b|helping\b|and\b|by\b)[\p{L}\d'’-]+,?\s+){0,5}?`;
const KINDS: [string, string][] = [
  ["Non-profit", String.raw`(?:non-?\s?profit|not[- ]for[- ]profit|charity|charitable\s+organi[sz]ation|501\s?\(c\)\s?\(3\))`],
  ["Bootstrapped", String.raw`(?:bootstrapped|self[- ]funded)`],
  ["PE-backed", String.raw`(?:pe|private\s+equity)[- ](?:backed|owned)`],
  ["Public", String.raw`publicly[- ](?:traded|listed)`],
  ["Family-owned", String.raw`family[- ]owned`],
  ["VC-backed", String.raw`(?:vc|venture)[- ]backed`],
];
function kindOf(sentences: string[], subj: string): string | null {
  const found = new Set<string>();
  for (const s of sentences)
    for (const [kind, words] of supposes(s) ? [] : KINDS) if (new RegExp(`(?<![\\p{L}\\p{N}])${subj}(?:\\s+(?:is|are|remains?)|['’]re)\\s+(?:(?:now|proudly|currently|still)\\s+)?(?:an?\\s+|the\\s+)?${PLAIN}${words}(?![\\p{L}\\p{N}])(?!\\s+(?:clients|customers|companies|organi[sz]ations\\s+(?:to|with|that|who)|sector|leaders|partners))`, "iu").test(s)) found.add(kind);
  return found.size === 1 ? [...found][0] : null;
}

/* ---------- whose posting it is ---------- */

const CLIENT = /\bour\s+client\b,?\s+(?:(?:[^.;:!?]{0,120}?,\s+)?(?:is|are)\s+(?:currently\s+|now\s+|actively\s+)?(?:seeking|looking|hiring|searching|recruiting|in need)|seeks|needs|requires|wants)\b|\b(?:on\s+behalf\s+of|hiring\s+for|recruiting\s+for|search(?:ing)?\s+for|for)\s+(?:a|an|our|one\s+of\s+our)\s+(?:[\p{L}-]+\s+){0,2}clients?\b(?=[^.;]{0,120}\b(?:seek|look|hir|recruit|search|need)|\s*[,.]|\s+in\b)/iu;
/** The same without the word: "We are hiring on behalf of a fast-growing fintech", "One of our portfolio companies is looking for a CFO". */
const FOR_ANOTHER =
  /\b(?:hiring|recruiting|searching|looking|posting)\s+(?:for\s+)?(?:this\s+(?:role|position|job)\s+)?on\s+behalf\s+of\s+(?:an?|our|one\s+of\s+our)\s|\b(?:one\s+of\s+our|our|an?)\s+(?:[\p{L}-]+\s+){0,2}(?:portfolio|partner|client|member)\s+(?:compan(?:y|ies)|firms?|brands?|organi[sz]ations?)\b[^.;:!?]{0,60}?\b(?:(?:is|are)\s+(?:currently\s+|now\s+|actively\s+)?(?:seeking|looking|hiring|searching|recruiting|in\s+need)|seeks|needs)\b|\b(?:role|position|opportunity|engagement|job)\s+(?:is\s+)?(?:with|for|at)\s+(?:one\s+of\s+our|an?)\s+(?:[\p{L}-]+\s+){0,2}(?:portfolio|partner|client)\s+compan(?:y|ies)\b/iu;
const ABOUT_HEAD = /^A(?:bout|BOUT)\s+(?:the\s+|The\s+|THE\s+)?(\p{Lu}[^.:!?]{1,60}?)(?:\s*\([^)]{0,80}\))?\s*:?$/u;
const NOT_A_NAME = /^(?:role|position|job|team|opportunity|company|organi[sz]ation|business|client|you|us|work|engagement|project|contract|candidate|this|our|your|fractional jobs)\b/i;
const TOKEN = /[\p{L}\p{N}]{3,}/gu;
const COMMON = new Set(["the", "and", "group", "inc", "llc", "ltd", "company", "corp", "labs", "media", "partners", "solutions", "services", "holdings", "health", "digital", "studio", "studios", "global", "consulting", "capital", "technologies", "technology", "systems", "agency", "network", "foundation"]);
const tokens = (s: string) => (s.toLowerCase().match(TOKEN) ?? []).filter((w) => !COMMON.has(w));
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?:\+?\d[\s().-]*){9,}/;

/** "client": posted for a client of the poster. "other": the text is about another company, and the listed one is never named in it. */
function whose(lines: Line[], company: string, text: string): "client" | "other" | null {
  if (CLIENT.test(text) || FOR_ANOTHER.test(text)) return "client";
  const own = tokens(company);
  if (!own.length) return null;
  // The board's own line with the company's name is not the posting's text.
  const plainText = lines.filter((l) => bare(l.text) !== bare(company)).map((l) => l.text).join("\n").replace(MAIL, " ");
  // The listed name, or any telling word of it written as a name, stands in the text: it may well be theirs.
  if (` ${bare(plainText)} `.includes(` ${bare(company)} `) || (plainText.match(/\p{Lu}[\p{L}\p{N}]{2,}/gu) ?? []).some((w) => own.includes(w.toLowerCase()))) return null;
  for (const l of lines.slice(0, 40)) {
    const m = l.text.length < 90 ? ABOUT_HEAD.exec(l.text) : null;
    const name = m && !NOT_A_NAME.test(m[1]) ? flat(m[1]) : null;
    if (!name || !tokens(name).length || tokens(name).some((w) => own.includes(w))) continue;
    // Its name is written out at least twice more, as the one doing something: "Birchwell is building…".
    const np = namePattern(name);
    if (np && new RegExp(`(?<![\\p{L}\\p{N}])${np}(?![\\p{L}\\p{N}])\\s+(?:is|are|was|has|helps?|builds?|makes?|offers?|provides?)\\b`, "iu").test(text)) return "other";
  }
  return null;
}

/* ---------- the website ---------- */

const NOT_A_SITE = /(?:^|\.)(?:linkedin|facebook|instagram|twitter|x|youtube|tiktok|indeed|glassdoor|greenhouse|lever|workable|ashbyhq|bamboohr|smartrecruiters|breezy|jobvite|workday|google|forms|calendly|notion|typeform|airtable|bit|tinyurl|linktr|fractionaljobs|findfractionaljobs|ziprecruiter|wellfound|angel|crunchbase|wikipedia|apple|medium|substack|github)\.[a-z.]{2,6}$/i;
const HOST = /^(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]{1,63}\.){1,3}[a-z]{2,12})(?:\/[^\s]*)?$/i;
const hostIn = (raw: string, board: string): string | null => {
  const h = HOST.exec(raw.trim().replace(/[),.;]+$/, ""))?.[1].toLowerCase() ?? "";
  return h && !NOT_A_SITE.test(h) && h !== board && !h.endsWith(`.${board}`) && !board.endsWith(`.${h}`) ? h : null;
};
/** The company's own site: the board's own "Website" link, its JobPosting data, or an address in brackets right behind the company's name. */
function siteOf(html: string, lines: Line[], labels: string[], jobs: Record<string, unknown>[], company: string, board: string): string | null {
  const found = new Set<string>();
  const add = (h: string | null) => h && found.add(h);
  for (const v of labels) add(hostIn(v, board));
  for (const j of jobs) {
    const o = (Array.isArray(j.hiringOrganization) ? j.hiringOrganization[0] : j.hiringOrganization) as Record<string, unknown> | undefined;
    if (o && typeof o === "object") for (const v of [o.sameAs, o.url]) if (typeof v === "string") add(hostIn(v, board));
  }
  // A link that says "Website" and nothing else, in the posting's own head.
  let from = 0;
  for (let n = 0; n < 4; n++) {
    const at = html.indexOf("Website</a>", from);
    if (at < 0) break;
    from = at + 11;
    const open = html.lastIndexOf("<a", at);
    const tag = open >= 0 && at - open < 600 ? html.slice(open, html.indexOf(">", open) + 1) : "";
    const href = /\bhref\s*=\s*["']([^"']{4,300})["']/i.exec(tag)?.[1];
    if (href) add(hostIn(href, board));
  }
  const np = namePattern(company);
  if (np)
    for (const l of lines.slice(0, 60)) {
      const m = new RegExp(`(?<![\\p{L}\\p{N}])${np}(?:\\s+\\p{Lu}[\\p{L}'’-]+){0,2}\\s*\\(\\s*((?:https?:\\/\\/)?(?:www\\.)?[a-z0-9.-]{4,80})\\/?\\s*\\)`, "iu").exec(l.text);
      if (m) add(hostIn(m[1], board));
    }
  return found.size === 1 ? [...found][0] : null;
}

/* ---------- a posting ---------- */

const SAYS_WHAT = String.raw`(?:is|are)\s+(?:an?|the|on\s+a\s+mission|pioneering|building|making|changing|transforming|creating|developing|redefining|reinventing|bringing|helping)\b|(?:helps?|provides?|offers?|builds?|makes?|develops?|designs?|delivers?|runs?|operates?|creates?|connects?)\s+`;
/** Words that make a sentence about the job, a person or a boast, not about what the company does. */
const NOT_WHAT = /\b(?:looking for|seeking|hiring|you(?:'|’)?ll|you will|your|the ideal|candidate|this role|apply|equal opportunity|founded by|led by|our ceo|award)\b/i;

function where(value: string): string | null {
  const m = /^(remote|hybrid|on-?\s?site|in[- ]person|in[- ]office)\b(?:\s+(?:remote|work))?(?:\s*(?:\(([^)]{2,60})\)|(?:in|from|,|[-–—])\s+(.{2,80})))?\s*\.?$/i.exec(value);
  if (!m) return null;
  const mode = /^remote/i.test(m[1]) ? "Remote" : /^hybrid/i.test(m[1]) ? "Hybrid" : "On site";
  const limit = flat(m[2] ?? "");
  if (limit && /^[\p{L}\s.,&'’/-]+$/u.test(limit)) return `${mode}, ${limit}`;
  const at = m[3] ? onePlace(m[3]) : null;
  return at ? `${mode}, ${at.text}` : m[2] || m[3] ? null : mode;
}

export function postingFacts(html: string, { company, title, url, now }: PostingAbout): PostingFacts | null {
  const page = readPage(html);
  const jobs = ownObjects(page.ld).filter((o) => typesOf(o).includes("JobPosting"));
  const shown = ownWords(page).lines.filter((l) => l.zone !== "hidden" && l.zone !== "nav" && l.zone !== "footer");
  let body = bodyOf(shown, title);
  // A page that hides the posting behind its own script still says it in its data.
  const job = jobs.find((j) => bare(String(j.title ?? "")) === bare(title)) ?? (jobs.length === 1 && !body.found && bare(String(jobs[0].title ?? "")).startsWith(bare(title)) ? jobs[0] : undefined);
  if (!body.found && job && typeof job.description === "string") body = { lines: ownWords(readPage(`<div>${job.description}</div>`)).lines.filter((l) => l.zone !== "hidden"), found: true };
  if (!body.found) return null;
  const lines = body.lines;
  const labels = labelled(lines);
  const get = (k: Label) => labels.get(k) ?? [];
  // The posting's own words: without the part on how to apply, and without mail addresses.
  const apply = lines.findIndex((l) => l.text.length < 40 && APPLY.test(l.text));
  const own = apply < 0 ? lines : lines.slice(0, apply);
  const text = own.map((l) => l.text).join("\n");
  const words = lines.map((l) => l.text).join("\n");
  const out: PostingFacts = {};

  const salary = job?.baseSalary as { currency?: unknown; value?: { minValue?: unknown; maxValue?: unknown; value?: unknown; unitText?: unknown } } | undefined;
  const data: Pay[] = [];
  if (salary && typeof salary === "object" && salary.value && typeof salary.value === "object") {
    const v = salary.value, cur = { USD: "$", EUR: "€", GBP: "£", AUD: "A$", CAD: "C$" }[String(salary.currency ?? "").toUpperCase()];
    const lo = Number(v.minValue ?? v.value), hi = Number(v.maxValue ?? v.value ?? v.minValue);
    const p = cur && lo > 0 && hi > 0 && UNIT_OF[String(v.unitText ?? "").toLowerCase()] ? payOf(cur, String(lo), undefined, String(hi), undefined, String(v.unitText)) : null;
    if (p) data.push(p);
  }
  const pay = onePay([...get("pay").flatMap((v) => paysIn(v, undefined, words)), ...data], paysIn(words, title));
  if (pay) out.rate = payText(pay);
  const hours = hoursIn(get("hours"), text, title);
  if (hours === "open") out.hoursOpen = true;
  else if (hours) out.hours = hours.hi > hours.lo ? `${hours.lo}–${hours.hi}` : String(hours.lo);
  const limits = [...new Set(get("where").map(where).filter((x): x is string => !!x))];
  if (limits.length) out.where = limits.find((x) => x.includes(",")) ?? limits[0];

  const board = (() => {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const other = whose(lines, company, text);
  if (other) return { ...out, notTheirs: other };

  // From here on the words are the company's own, about itself.
  const said = [...new Set([...get("reports").map(titleFirst), ...[...text.matchAll(REPORTS)].filter((m) => reportsHere(m[0], title)).map((m) => titleFirst(m[1]))].filter((x): x is string => !!x))];
  if (said.length) out.reportsTo = said[0];
  const dept = get("department")[0];
  if (dept && dept.length <= 40 && /^[\p{L}\s&/,-]+$/u.test(dept)) out.department = dept;
  const names = [company];
  const read = factsIn({ title: "", meta: {}, ld: [], lines: own }, { names, site: "", kind: "posting", now });
  const hq = headquarters([{ ...read.places, footer: [], contact: [], data: [] }]) ?? null;
  const called = get("hq").map((v) => onePlace(v)).filter((x) => !!x);
  if (called.length === 1) out.place = { ...called[0]!, how: "called" };
  else if (hq && !called.length) out.place = { ...hq.place, how: hq.how };
  const size = oneSize([...read.sizes, ...get("size").flatMap((v) => sizeLabel(v))]);
  if (size && bandOf(size)) out.size = { n: size.n, ...(size.to ? { to: size.to } : {}), ...(size.plus ? { plus: true as const } : {}) };
  const year = oneYear([...read.founded, ...get("founded").flatMap((v) => (/^(?:1[6-9]|20)\d\d$/.test(v) && Number(v) <= Number(now.slice(0, 4)) ? [{ year: Number(v), sure: true }] : []))]);
  if (year) out.founded = year;
  const raise = oneRaise(read.raises);
  if (raise) out.raise = raise;

  const np = namePattern(company);
  const sentences = own.filter((l) => l.text.length > 20).flatMap((l) => sentencesOf(l.text));
  const stage = get("stage").map((v) => STAGES.find(([, re]) => re.test(v))?.[0]).find((x) => !!x);
  const kind = kindOf(sentences, np ? `(?:we|${NOT_SUBJECT}${np}(?:\\s+\\p{Lu}[\\p{L}'’-]+){0,2})` : "(?:we)");
  if (stage && kind && stage !== kind) {
    // The board says one thing and the company another: neither.
  } else if (stage ?? kind) out.ownership = stage ?? kind!;
  const industry = get("industry")[0];
  if (industry && industry.length <= 60 && !/^(?:other|n\/?a|unknown|various)$/i.test(industry)) out.industry = industry;
  if (np) {
    const what = new RegExp(`^${np}(?:\\s+\\p{Lu}[\\p{L}'’-]+){0,2}\\s+(?:${SAYS_WHAT})`, "iu");
    const s = sentences.find((x) => x.length >= 40 && x.length <= 320 && what.test(x) && !NOT_WHAT.test(x) && !/@/.test(x) && !PHONE.test(x));
    if (s) out.about = s;
  }
  const site = siteOf(html, lines, get("website"), jobs, company, board);
  if (site) out.website = site;
  return out;
}

/** "51-200 employees", "300+", "11 to 50". */
function sizeLabel(v: string): Size[] {
  const t = v.replace(/,(?=\d{3})/g, "").replace(/\b(?:employees|people|staff|team members)\b/gi, "").trim();
  const range = /^(\d{1,6})\s*(?:[-–—]|to)\s*(\d{1,6})$/.exec(t);
  if (range) return [rangeOf(Number(range[1]), Number(range[2]))].filter((z): z is Size => !!z);
  const one = /^(\d{1,6})\s*(\+)?$/.exec(t);
  return one ? [{ n: Number(one[1]), ...(one[2] ? { plus: true as const } : {}) }] : [];
}
