/**
 * How long a contract runs, when it starts and ends, what happens after, how the client can leave and with what notice, and
 * whether it is signed. Each comes from the words around it, with its place in the file. `strong` only when the file says it of
 * the work itself ("this SOW starts on", "the term is", "a month for nine months"); a stock plan's months, a busy season's dates,
 * last year's client, "net 30", a breach clause and a valid-until date are none of these. Pure.
 */
import { datesIn, dayOf, daysOf, monthsOf, NUMBER_WORDS, spansIn, wordsToNumber, type Day, type Span, type Written } from "./values";
import { blockAt, cellAt, isOpen, lineAt, onlyIf, partAt, sentenceAt, type Block, type FileText } from "./text";

interface Spot {
  at: number;
  end: number;
  strong: boolean;
  /** Still in [brackets]. */
  open?: true;
}
export interface Length extends Spot {
  span: Span;
  /** Said to be the first or initial term. */
  first?: true;
  /** Sure only as the months a price is for ("$9,000 a month for ten months"): as good as that price. */
  paid?: true;
}
export interface FoundDay extends Spot {
  day: string;
  /** Only the month is written: its first day, or its last. */
  month?: true;
  /** The year is not written, or the day could be read two ways ("4/5/2026"). */
  unsure?: true;
  /** Another way to read it. */
  or?: string;
  /** "Effective date" rather than "start". */
  effective?: true;
  /** Sure only as the days a price is for ("$4,000 a month, from March through October 2027"): as good as that price. */
  paid?: true;
  /** The day the one being covered for is back. */
  back?: true;
  /** From when a price is paid ("$4,000 a month from February 1"): the first day only if nothing is paid before it. */
  priced?: true;
}
export type After = "monthly" | "renews" | "ends";
export interface FoundAfter extends Spot {
  then: After;
  /** Months of each renewal, when said. */
  months?: number;
  /** "by mutual agreement": nothing goes on by itself. */
  agree?: true;
  /** "After that it carries on": there is a time before it. */
  next?: true;
  /** Only "no minimum": of months, or of hours. */
  least?: true;
}
export interface FoundNotice extends Spot {
  days: number;
  span: Span;
  /** `out`: to leave. `renewal`: to stop it renewing. */
  is: "out" | "renewal";
  /** At any time, for any reason: during the first term too. */
  anytime?: true;
  /** "Either party may terminate this Agreement", said of the agreement itself. */
  plain?: true;
  /** Only after this much of it. */
  after?: Span;
  /** "After that each side may leave", and the file doesn't say plainly after what. */
  later?: true;
}

const SIDE = new Set(["proof", "person", "about", "heard", "outcomes", "needs", "risks", "out"]);
const inPart = (f: FileText, at: number) => partAt(f, at)?.part ?? null;
export const aside = (f: FileText, at: number) => SIDE.has(inPart(f, at) ?? "");
const spot = (f: FileText, at: number, end: number, strong: boolean): Spot => {
  const open = isOpen(f, at, end);
  return { at, end, strong: strong && !open, ...(open ? { open: true as const } : {}) };
};
const cellText = (f: FileText, b: Block, n: number) => (b.cells?.[n] ? f.text.slice(b.cells[n].at, b.cells[n].end) : "");
/** What names a value: the row's first cell and the column's head, "Term:" or "Term." before it, or the short line above. */
export function named(f: FileText, at: number): string {
  const b = blockAt(f, at);
  if (!b) return "";
  const k = f.blocks.indexOf(b);
  const c = b.cells?.findIndex((x) => at >= x.at && at < x.end) ?? -1;
  if (b.cells && c >= 0) {
    let head = "";
    for (let j = k - 1; j >= 0 && j >= k - 10 && f.blocks[j].cells?.length === b.cells.length; j--) head = cellText(f, f.blocks[j], c);
    return `${c > 0 ? cellText(f, b, 0) : ""} ${head}`.trim();
  }
  // "Start date: January 4, 2027. End date: January 3, 2028": each has its own.
  const own = f.text.slice(sentenceAt(f, at).at, at).match(/(?:^|[;,]\s*)([^.:;|,]{2,40}):\s*$/);
  if (own) return own[1].trim();
  // "When: from February 15, 2027. For how long: six months".
  const said = f.text.slice(sentenceAt(f, at).at, at).match(/^\s*([^.:;|,$]{2,40}):\s/);
  if (said) return said[1].trim();
  const lead = f.text.slice(b.at, at).match(/^\s*(?:\d+(?:\.\d+)*\.?\s+|\(?[a-z]\)\s+)?([^.:|]{2,48})[.:]\s/i);
  if (lead) return lead[1].trim();
  const up = f.blocks[k - 1];
  const above = up && !up.cells && !up.edge ? f.text.slice(up.at, up.end) : "";
  return above.split(/\s+/).length <= 5 && !/\d{2}/.test(above) ? above.replace(/[.:]$/, "").trim() : "";
}

/* ---------- how long ---------- */

const TERM_NAME = /^(?:\W|\d|the |initial |first |contract |agreement |engagement |sow |project |minimum |estimated )*(?:term|length|duration|period|commitment|timeframe|time frame|timing)\b/i;
const THING = "(?:term|engagement|agreement|contract|retainer|commitment|project|period|sow|statement of work|partnership)";
/** What a file calls the work it is for. "The spring sale", "the school year" and "the new price list" are not it. */
const WORK = `(?:${THING}|renewal|extension|services?|work|sprint|cover|program(?:me)?|assignment|(?:either|each|both|this|the)(?: \\w+)? (?:one|options?|packages?|plans?))`;
/** That work named right before the words "from", "starts" or "until". */
const ITS = new RegExp(`\\b${WORK}\\b(?:[^.;,]|,(?=\\d)){0,40}$`, "i");
/** "Start date: on signature, expected January 11": likely, not settled. */
const LIKELY = /\b(?:expect(?:ed|ing)?|likely|probably|hopefully|ideally|preferably|tentative(?:ly)?|projected|estimated|aim(?:ing)?|hoping|open|flexible|on (?:signature|signing)|once|if)\b/i;
/** Taking the member on, anywhere in the sentence: "as your fractional CRO, starting December 1". */
const ENGAGED = new RegExp(`\\b(?:${THING}|services|assignment|fractional|interim|act(?:s|ing)? as|serv(?:e|es|ing) as|engag(?:e|es|ed|ing)|retain(?:s|ed|ing)?|hir(?:e|es|ing))\\b`, "i");
/** "I start", "We'd both begin". "I'll be away until" is not the work. */
const SELF = /\b(?:I|we)(?:'d|'ll|'m|'re|\s+(?:will|would|can|could|shall|am|are))?(?:\s+(?:\w+ly|both|then|all|also))?\s*$/i;
/** Told as something that already happened: another client, last year. */
const PAST = /\b(?:was|were|lasted|ran|covered|stayed|spent|worked|took|had|did|went|came|grew|led|built|helped|used to|cut|fell|dropped|closed|won|lost|turned|became|wrote|made)\b/i;
const NOT_LONG = /\b(?:vest(?:s|ed|ing)?|cliff|equity|shares|stock|runway|payback|loan|lease|pregnan\w*|(?:parental|maternity|paternity|medical|family|sick|annual) leave|on leave|confiden\w*|non-?solicit\w*|non-?compete|non-?disclosure|surviv\w*|warrant\w*|insur\w*|statute|experience|lapse|carry over|roll(?:s|ed)? over|notice|breach|cure|indemni\w*|records|audit rights|exclusiv\w*|refund\w*|guarantee\w*)\b/i;
const PRICED = /\b(?:fees?|price|pricing|retainer|investment|cost|rate|engagement|terms?)\b/i;
/** "$30,000 over the five months". */
const SUM_OVER = /[$€£]\s?\d[\d,.]*\s+(?:\w+\s+)?over\s+(?:the\s+|a\s+)?$/i;
/** "Six to nine months", "30 to 60 days' notice": the second of the two is not the answer. */
const AMONG = new RegExp(`(?<![\\p{L}\\d])(?:\\d{1,3}|${NUMBER_WORDS})\\s*(?:to|or|-|–)\\s*$`, "iu");
/** What a stretch of time beside these words is about: a plan, a forecast. Not how long the client stays. */
const LONG_PLAN = /^[\s-]*(?:[\w-]+\s+){0,2}?(?:plan|road ?map|forecast|budget|model|projections?|outlook|calendar|view|history|pipeline|cash[- ]flow|window|look-?back|horizon|goals?|targets?|strategy)\b/i;
/** Said right after a day or a length, it is not settled: "or until a CFO is hired", "whichever is later". That it may be ended is another matter. */
const NOT_SETTLED = /^\s*,?\s*\(?\s*(?:or\s+(?!(?:until\s+|upon\s+|on\s+)?(?:it\s+is\s+)?(?:earlier\s+|sooner\s+)?(?:terminat|cancel|ended\b))(?:until|till|when|whenever|upon|on|as|less|more|longer|so|earlier|sooner|later|after|before|the)\b|whichever|if (?:that|it|this|earlier|sooner|later)\b|depending|tb[cda]\b|tentative|provisional|to be (?:confirmed|agreed)|estimated|approximate|subject to|pending)/i;
/** "Phase 3, Run. From April 5, month to month": said of one part of the work, in a file that has several. */
const ONE_PART = /^(?:\W|\d)*(?:phase|stage|step|part|option|package|tier|track|workstream)\s*(?:[1-9]|one|two|three|four|five|[a-e])\b/i;
const partsNamed = new WeakMap<FileText, number>();
function ofOnePart(f: FileText, at: number): boolean {
  let n = partsNamed.get(f);
  if (n === undefined) partsNamed.set(f, (n = new Set(f.blocks.map((b) => f.text.slice(b.at, Math.min(b.end, b.at + 40)).match(ONE_PART)?.[0].toLowerCase()).filter(Boolean)).size));
  if (n < 2) return false;
  const b = blockAt(f, at);
  if (!b) return false;
  if (ONE_PART.test(f.text.slice(b.at, Math.min(b.end, b.at + 40)))) return true;
  const up = f.blocks[f.blocks.indexOf(b) - 1];
  return !!up && !up.cells && !b.cells && up.end - up.at < 80 && ONE_PART.test(f.text.slice(up.at, up.end));
}
/** How long the contract runs. A renewal's length, a notice and "the first three months" are something else. */
export function lengthsIn(f: FileText): Length[] {
  const out: Length[] = [];
  for (const s of spansIn(f.text)) {
    // "$8,500 a month", "twice a month": a rate, not a length.
    if (daysOf(s) < 21 || (s.unit === "year" && s.n > 5) || (/^an?\b/i.test(s.words) && s.unit !== "year")) continue;
    const b = blockAt(f, s.at);
    if (!b || b.order) continue;
    const sen = sentenceAt(f, s.at);
    const cell = cellAt(f, s.at);
    const from = cell?.at ?? sen.at;
    const to = cell?.end ?? sen.end;
    const pre = f.text.slice(from, s.at);
    const post = f.text.slice(s.end, to);
    const name = named(f, s.at);
    const label = TERM_NAME.test(name) || /^\s*(?:for )?how long\s*:\s*$/i.test(f.text.slice(sen.at, s.at));
    if (/^(?:'s?|s')?\s*(?:of\s+)?(?:prior |advance |written |advanced )*(?:notice|notification)\b/i.test(post)) continue;
    if (/\b(?:notice of(?: at least| not less than| no less than)?|within|every|each|per|last|past|preceding|previous|prior|next|under|over|than|by|in|about every|of experience|up to)\s+(?:the\s+|a\s+)?$/i.test(pre) && !label && !SUM_OVER.test(pre)) continue;
    // "Monthly, with a 20 day opt out": how long ahead, too.
    if (/^[\s-]*(?:opt[- ]?outs?|out clause|exit|cancell?ation|termination)\b/i.test(post)) continue;
    // "Notice at least thirty days before the end of the period": how long ahead.
    if (/^\s*(?:before|prior to|in advance|ahead of|beforehand)\b/i.test(post)) continue;
    // "Good for 30 days": the offer, not the work.
    if (/\b(?:valid|good|open|stands?|holds?|held|firm)\s+for\s+(?:the next\s+)?$/i.test(pre) && /^\s*(?:$|[.,;)]|from|after)/i.test(post) && !label) continue;
    // "For the first three months the fee is": a part of the term, not the term.
    if (/\b(?:the|after|during|in|within|for the)\s+(?:first|initial|last|final|next|preceding|previous|remaining)\s+$/i.test(pre) && !/^\s+(?:\w+\s+)?(?:term|period)\b/i.test(post)) continue;
    if (/\b(?:after|following|before)\s+(?:a\s+|the\s+)?(?:further\s+)?$/i.test(pre)) continue;
    // "After the trial the term is six months": not from the first day.
    const later = /\b(?:after|following|once)\s+(?:the\s+|that\s+|this\s+|an?\s+|your\s+|our\s+)?(?:[\w-]+\s+){0,2}?(?:trial|pilot|test|sprint|audit|assessment|discovery|phase|probation|first|initial|onboarding|set-?up)\b[^.;]*$/i.test(pre);
    const zone = `${pre.slice(-90)} ${post.slice(0, 90)}`;
    if ((LONG_PLAN.test(post) && !label) || NOT_LONG.test(name) || (!label && (NOT_LONG.test(zone) || (!name && NOT_LONG.test(partAt(f, s.at)?.title ?? ""))))) continue;
    // "for two years after the SOW is over": duties that outlast it.
    if (/^\s*(?:after\b|afterwards?\b|thereafter\b|following\b|from the (?:end|date of termination))/i.test(post)) continue;
    // "renews for successive twelve month terms", "extend by three months".
    if (/\b(?:renew\w*|exten\w+|successive|additional|further|subsequent)\b[^.;]{0,60}$/i.test(pre) || /^\s*(?:\w+\s+)?(?:extension|renewal|renewals)\b/i.test(post) || /\brenewal\b/i.test(name)) continue;
    if (aside(f, s.at) && !label) continue;
    const part = inPart(f, s.at);
    const told = PAST.test(pre);
    // "Let's run it for five months. After that it goes on month to month": the months before are the term.
    const then = !told && /\bfor\s+(?:an?\s+)?(?:first\s+|initial\s+)?$/i.test(pre) && /^\s*[.;]?\s*$/.test(post) && /^\s*(?:after (?:that|which|this)|afterwards?|thereafter|then|from (?:then|there) on)\b[^.;]{0,90}\b(?:month[- ]to[- ]month|by the month|monthly|renew\w*|rolls?)\b/i.test(f.text.slice(sen.end, sen.end + 160));
    // "A ten week pricing sprint for Norwood Dental", at the top of the file. In its middle a sprint can be one of many.
    const cover = f.blocks.indexOf(b) < 8 && !b.cells && /^\W*(?:an?|the|my|our|your)?\s*$/i.test(pre) && /^[\s-]*(?:(?!(?:into|of|before|after|on|in|with|for|at|by|from|to|through|over|the|and|or|ago|since|until|while)\b)[\w-]+\s+){0,3}?(?:sprint|program(?:me)?|project|engagement|assignment|reset|build)\b/i.test(post);
    const said =
      label ||
      then ||
      cover ||
      (!told &&
        // "The initial term is three months", "this SOW runs for six months".
        (new RegExp(`\\b${THING}\\b[^.;]{0,60}\\b(?:is|of|for|be|runs?|lasts?|continues?|spans?|covers?)\\b[^.;]{0,30}$`, "i").test(pre) ||
          new RegExp(`\\b(?:${WORK}|it|this)\\b[^.;]{0,60}\\b(?:runs?|lasts?|continues?)\\s+(?:for\\s+)?(?:an?\\s+(?:initial\\s+)?)?$`, "i").test(pre) ||
          // "We start February 1, 2027 and run for six months".
          /\b(?:start|begin|commence|kick off)s?\b[^.;]{0,50}\b(?:and|then)\s+(?:(?:will\s+)?(?:run|go|goes|continue|last|work)s?\s+(?:(?:on|together)\s+)?)?for\s+(?:an?\s+)?$/i.test(pre) ||
          // "A six month retainer". "Five months into the project" is not one, nor is "a six month retainer that turned into two years".
          (!PAST.test(post) && new RegExp(`^[\\s-]*(?:(?!(?:into|of|before|after|on|in|with|for|at|by|from|to|through|over|the|and|or|ago|since|until|while)\\b)[\\w-]+\\s+){0,3}?${THING}\\b`, "i").test(post)) ||
          // "Six months from March 1, 2027", "Four months, May 3 to August 31".
          (/^\s*[,:(]?\s*(?:from|starting|beginning|commencing|running)\b/i.test(post) && datesIn(post.slice(0, 60)).length > 0) ||
          (/^\s*[,:(]\s*/.test(post) && datesIn(post.slice(0, 70)).length > 1)));
    // "$9,000 per month for ten months", and "5 months" alone on a line where the price is.
    const paid = !said && !told && ((/[$€£]\s?\d[\d,.]*[^.;$€£]{0,60}\bfor\s+(?:all\s+|the\s+)?(?:full\s+|first\s+)?$/i.test(pre) && !/^\s*(?:of|before|after)\b/i.test(post)) || ((part === "price" || part === "terms") && !PAST.test(post) && /^\W*(?:for\s+)?$/i.test(pre) && /^\s*(?:$|[.,]|to start|minimum|then\b)/i.test(post) && (!name || TERM_NAME.test(name) || PRICED.test(name))));
    out.push({ ...spot(f, s.at, s.end, (said || paid) && !later && !s.odd && !AMONG.test(pre) && !NOT_SETTLED.test(post) && !onlyIf(f, s.at) && !ofOnePart(f, s.at)), span: s, ...(paid ? { paid: true as const } : {}), ...(/\b(?:initial|first|minimum)\s+(?:term|period)?/i.test(`${pre.slice(-30)} ${post.slice(0, 30)} ${name}`) ? { first: true as const } : {}) });
  }
  // Going into month 5 makes the term month to month: the four months before are the term.
  for (const m of f.text.matchAll(new RegExp(`\\b(?:move|go|continue|carry on)\\s+(?:in)?to\\s+month\\s+(${NUMBER_WORDS}|\\d{1,2}),?\\s+the\\s+term\\s+(?:will\\s+)?becomes?\\s+month[- ]to[- ]month\\b`, "gi"))) {
    const n = (/^\d/.test(m[1]) ? Number(m[1]) : wordsToNumber(m[1]) ?? 0) - 1;
    if (n > 0) out.push({ ...spot(f, m.index, m.index + m[0].length, true), span: { n, unit: "month", at: m.index, end: m.index + m[0].length, words: m[0] } as Span, first: true as const });
  }
  return out;
}

/* ---------- days ---------- */

const NOT_START = /\b(?:valid|expires?|sent|sends?|return(?:ed)?|call|report(?:s|ing)?|covering|deliver(?:ed|y|able)?s?|due|last updated|since|founded|joined|born|proposal is|invoice date|offer|questions|reply|respond)\b/i;
const START = /\b(?:start(?:s|ed|ing)?|beg[ia]n(?:s|ning)?|commenc(?:e|es|ed|ing|ement)|effective|kick(?:s|ing)?[- ]?off|first day)\b((?:[\s:|,(-]|\b(?:on|in|by|as|of|from|the|week|date|day|is|will|be|shall|work|services?|engagement|sow|agreement|term|my|your|our|here|onsite|remote|both|parties|and|in person|office|studio|shop|site|floor|with|you|team|w\/c|soon|early|or|about|around|target|tentatively|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b)*)$/i;
/** What can start on a day of its own: a payment, a new price, somebody else's year. */
const NOT_WORK = /\b(?:payable|payments?|pays?|paid|invoic\w+|billing|billed|interest|bonds?|insurance|coverage|fiscal|school year|season|warranty|license|lease|(?:fee|rate|price|retainer) (?:will |shall )?(?:increase|change|rise|step|go)\w*)\b/i;
/** Where the work first happens, said another way ("I will see you on Monday, March 8"): offered, never stated. */
const SOFT_START = /\b(?:see you|walk in(?:to)?|be (?:at|in|on)|arrive|join you|come in|meet you|onsite|on site)\b[^.;]{0,50}\b(?:on|from)\s+(?:\w+day,?\s+)?$/i;
const START_NAME = /^(?:\W|\d|the |target |proposed |planned |estimated |anticipated |project |engagement |contract |agreement |sow |service )*(?:start(?:s|ing)?(?: date| day)?|first (?:day|month)(?: of work)?|effective date|commencement(?: date)?|commences?|begin(?:s|ning)?(?: date)?|kick-?off(?: date)?|date of commencement|effective(?: from| as of)?\W*$)(?:\b|$)/i;
const END_NAME = /^(?:\W|\d|the |new |revised |target |proposed |planned |estimated |anticipated |project |engagement |contract |agreement |sow |service |term )*(?:end(?:s|ing)?(?: date| day)?|last (?:day|month)|final (?:day|month)|expir\w+(?: date)?|completion(?: date)?|end of (?:the )?term|through)\b/i;
/** "From: February 1, 2027", "To | July 31, 2027", "Dates: February 8 to April 30": the label, and the day right after it. A plan's own "When" is not one. */
function tagged(f: FileText, at: number): string {
  const b = blockAt(f, at);
  if (!b) return "";
  const c = b.cells?.findIndex((x) => at >= x.at && at < x.end) ?? -1;
  const right = /^\W*(?:(?:from|on)\s+)?(?:the\s+)?(?:(?:end|close|last day)\s+of\s+)?(?:\w+day,?\s+)?$/i;
  if (b.cells) return c === 1 && b.cells.length === 2 && right.test(f.text.slice(b.cells[1].at, at)) ? cellText(f, b, 0).trim().toLowerCase() : "";
  const m = f.text.slice(sentenceAt(f, at).at, at).match(/^\s*([^.:;|,$]{2,24}):([^:]*)$/);
  return m && right.test(m[2]) ? m[1].trim().toLowerCase() : "";
}
/** "Ends January 31, 2028", at the start of its sentence. */
const ENDS_ON = /(?:^|[.;]\s+)\W*(?:(?:and|it|this)\s+)?(?:ends?|ending|finish(?:es)?|expires?|terminates?|concludes?)(?:\s+on)?\s+(?:\w+day,?\s+)?$/i;
/** The last day, said of the writer or the work: "My last day is June 30". */
const LAST_DAY = /\b(?:my|our|the|its)\s+(?:last|final)\s+day(?:\s+(?:of (?:work|the (?:term|engagement|project))|with you|on site))?\s+(?:is|will be)\s+(?:\w+day,?\s+)?$|(?:^|[.;]\s+)\W*(?:last|final)\s+day(?:\s+of work)?\s*[:,]?\s+(?:\w+day,?\s+)?$/i;
/** The one before this: "the current term ends December 31", "the agreement that ends on January 31 is extended". Its days are never stated. */
const BEFORE_THIS = new RegExp(`\\b(?:current|existing|present|previous|prior|last|original|old|earlier|expiring|(?:first|initial) (?:sow|agreement|contract))\\s+(?:(?!to\\b|and\\b)[\\w-]+\\s+){0,2}?${THING}\\b(?![^.;]{0,60}\\b(?:extended|renewed)\\b[^.;]{0,60}$)|\\b${THING}\\s+(?:that|which)\\s+(?:ends?|ended|expires?|expired|runs?|ran|starts?|started|began)\\b(?![^.;]{0,60}\\b(?:extended|renewed)\\b)|\\b(?:replac(?:es|ing)|supersed(?:es|ing)|takes? over from)\\b[^.;]{0,60}$`, "i");
/** "Is extended by six months, to July 31, 2027". */
const EXTENDED = new RegExp(`\\b(?:${WORK}|date)\\b[^.;]{0,90}\\b(?:extend(?:s|ed)?|renew(?:s|ed)?|continue[sd]?)\\b[^.;]{0,60}\\b(?:to|through|until)\\s+(?:\\w+day,?\\s+)?$`, "i");
/** "The term is one year commencing on the Effective Date". */
const FROM_EFFECTIVE = /\b(?:commenc\w*|begin\w*|starts?|starting|from|as of|effective|runs?)\b[^.;\n()]{0,30}\bthe\s+["']?(?:effective|start|commencement) date\b/i;
/** "The end date moves from January 31 to July 31": the second of the two is the day now. */
const MOVED = /\b(?:(end(?:ing)?|last|final|expir\w+|completion)|start(?:ing)?|first)\s+(?:date|day)\b[^.;]{0,30}\b(?:moves?|moved|shifts?|changes?|changed|pushed|put back|goes)\b[^.;]{0,50}$/i;
/** Leave cover: "Dana goes on leave January 11 and comes back June 1". Likely the last day, never stated. */
const BACK = /\b(?:comes? back|(?:is|be|due|isn't due|not due) back|returns?(?: to work)?)\s+(?:on\s+|until\s+|by\s+)?(?:\w+day,?\s+)?$/i;
/** "Dana goes on leave January 11": when the cover likely starts, offered. */
const LEAVES = /\b(?:goes|going|go|is|will be|be|heads?|starts?) (?:out )?on (?:\w+ )?leave\s+(?:on\s+|from\s+|starting\s+)?(?:\w+day,?\s+)?$/i;
/** A heading that a first day belongs under. */
const WHEN = /\b(?:when|dates?|timeline|timing|schedule|next|steps?|start\w*|terms?|engagement|agreement|sow|retainer|price|fees?|how long)\b/i;
/** After "Starting January 4", what shows it is the work that starts: its length, its pay, the contract. */
const OF_WORK = /^\s*(?:$|[.;)])|^[\s,(]*(?:[^.;]{0,60}\b(?:term|engagement|agreement|contract|retainer|sow|statement of work|services?|fees?|(?:\d+|\w+) (?:months?|weeks?)|for (?:\d+|\w+) (?:months?|weeks?)))\b/i;

const TAKES_ON = "(?:act|serve|work|join|start|be (?:your|our|the)|provide|perform|take on|step in|lead|support|help|become)";
/** "Beginning January 11, 2027, I will act as Norwood Dental's fractional CFO". */
const THEN_I = new RegExp(`^\\s*,?\\s*(?:I|we|you|(?:the\\s+)?(?:[Cc]onsultant|[Cc]ontractor|[Aa]dvis[eo]r))\\s*(?:'ll|\\s+will|\\s+shall)\\s+${TAKES_ON}\\b`);
/** "I'll join Kestrel Bio as your part-time head of people from February 1, 2027". */
const I_FROM = new RegExp(`(?:^|[.;]\\s+)\\W*(?:I|You|you|(?:The\\s+)?(?:Consultant|Contractor|Advis[eo]r))\\s*(?:'ll|\\s+will|\\s+shall)\\s+${TAKES_ON}\\b(?![^.;]*\\b(?:each|every|report|deliver|if|when|once|after|until|review|hire)\\b)[^.;,]{0,110}\\b(?:from|beginning|starting|as of|on)\\s+(?:\\w+day,?\\s+)?$`);
/** The day the file itself is dated, for the years it leaves out: the first whole date near its start or its edges, or the month on its cover. */
export function datedOn(f: FileText): string | null {
  const days: { day: string; at: number }[] = [];
  const months: string[] = [];
  for (const d of datesIn(f.text)) {
    if (d.y === undefined || d.odd) continue;
    const b = blockAt(f, d.at);
    if (!b || b.order) continue;
    const pre = f.text.slice(Math.max(b.at, d.at - 60), d.at);
    if (/\b(?:valid|until|expires?|by|due|through|start\w*|begin\w*|effective|commenc\w*|from|to)\b[^.]{0,30}$/i.test(pre) || START_NAME.test(named(f, d.at)) || END_NAME.test(named(f, d.at))) continue;
    if (d.at > 1800 && !b.edge && !/\b(?:date[ds]?|as of)\b[^.]{0,12}$/i.test(pre)) continue;
    const day = dayOf(d);
    if (!day) continue;
    // "October 2026" on the cover, alone on its line, is a date too, when there is no better one.
    if (d.d !== undefined) days.push({ day: day.day, at: d.at });
    else if (d.at < 1200 && lineAt(f, d.at).length < 60) months.push(day.day);
  }
  return days[0]?.day ?? months[0] ?? null;
}

/** Which way round this file writes "4/5/2026": settled by a date that can only be read one way, or by its American places. */
export function order(f: FileText): "month" | "day" | null {
  // A signing page says it itself: "MM / DD / YYYY".
  const says = f.text.match(/\b(MM|DD) ?\/ ?(?:MM|DD) ?\/ ?YYYY\b/);
  if (says) return says[1] === "MM" ? "month" : "day";
  for (const m of f.text.matchAll(/(?<![\d./-])(\d{1,2}) ?[/.-] ?(\d{1,2}) ?[/.-] ?(?:\d{4}|\d{2})(?![\d/-]|\.\d)/g)) {
    if (Number(m[2]) > 12 && Number(m[1]) <= 12) return "month";
    if (Number(m[1]) > 12 && Number(m[2]) <= 12) return "day";
  }
  if (/\d\s?(?:AM|PM)\s[ECMP][SD]?T\b|\bUS\$|\b(?:LLC|Inc)\b/.test(f.text) && !/£|€|\b(?:Ltd|Limited|GmbH|Pty|VAT)\b/.test(f.text)) return "month";
  return /\b(?:state of|laws? of (?:the )?(?:state|commonwealth)|california|delaware|new york|texas|florida|colorado|illinois|massachusetts|washington)\b|\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/i.test(f.text) && !/\b(?:england|united kingdom|australia|ireland|canada|ontario|germany|france)\b/i.test(f.text) ? "month" : null;
}

const flip = (day: string) => `${day.slice(0, 4)}-${day.slice(8, 10)}-${day.slice(5, 7)}`;
/** "When the round closes, or June 30": one of two days. */
const ONE_OF = /\bor\s+(?:(?:on|until|by|from)\s+)?(?:\w+day,?\s+)?$/i;
/** "As soon as you sign, no later than January 15", "January 15 at the latest": the first day is that one or an earlier one. */
const BY_THEN = /\b(?:(?:no|not) later than|latest|before|by|as early as|as soon as|up to)\s*:?\s+(?:\w+day,?\s+)?(?:the\s+)?$/i;
function found(f: FileText, d: Written, strong: boolean, o: { dated: string | null; today: string; end?: boolean; order: "month" | "day" | null }): FoundDay | null {
  const at = dayOf(d, { dated: o.dated, end: o.end, around: o.today, guess: true });
  const or = NOT_SETTLED.test(f.text.slice(d.end, d.end + 40));
  if (!at) return null;
  // A day of the week with no date anywhere in the file to go by: this year's is a guess, so it is offered.
  const guess: Day["year"] | null = at.year === "said" ? null : o.dated ? null : at.year;
  const day = d.odd && o.order === "day" ? flip(at.day) : at.day;
  const two = d.odd && !o.order;
  // The week of a day is not that day, and one of two days is neither.
  const most = ONE_OF.test(f.text.slice(Math.max(0, d.at - 30), d.at)) || /(?<!\b(?:each|every|per|a)\s)\bw(?:eek\s+(?:of|commencing|beginning|starting)|\/c)\s+(?:the\s+)?(?:\w+day,?\s+)?$/i.test(f.text.slice(Math.max(0, d.at - 40), d.at)) || (!o.end && (BY_THEN.test(f.text.slice(Math.max(0, d.at - 40), d.at)) || /^\s*,?\s*\(?(?:at (?:the )?)?latest\b/i.test(f.text.slice(d.end, d.end + 20))));
  return { ...spot(f, d.at, d.end, strong && !or && !guess && !two && !most && !onlyIf(f, d.at)), day, ...(or && o.end ? { back: true as const } : {}), ...(d.d === undefined ? { month: true as const } : {}), ...(guess || two ? { unsure: true as const } : {}), ...(two ? { or: flip(at.day) } : {}) };
}

/** A row of a table that also says what is paid each month: its dates are when it is paid. */
const rowPays = (f: FileText, b: Block): boolean => /[$€£]\s?\d[\d,.]*[^|]{0,30}(?:\/\s?|\bper |\ba |\beach )(?:mo(?:nth)?|week|hour|quarter)\b/i.test(f.text.slice(b.at, b.end));

/** "$4,000 a month, from". */
const PRICE_FROM = /[$€£]\s?\d[\d,.]*\s*(?:\/\s?|per |an? |each )(?:month|mo|week|hour|quarter)\b[^.;$€£]{0,30}$/i;

/** A first stretch of work before the rest of it. */
const TRIAL = /\b(?:trial|pilot|probation\w*|test (?:month|period|phase|run|project)|paid test|phase (?:1|one)|step (?:1|one)|part (?:1|one))\b/i;
export interface Days {
  starts: FoundDay[];
  ends: FoundDay[];
  /** First days of something else in the file, a trial or a stretch of dates nothing explains: work may well begin then. */
  before: FoundDay[];
  dated: string | null;
}
const MONTH_NAMES = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const monthAt = (s: string) => "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(s.slice(0, 3).toLowerCase()) / 3;
const monthBefore = (m: string, y: number) => (monthAt(m) === 0 ? `${y - 1}-12-01` : `${y}-${String(monthAt(m)).padStart(2, "0")}-01`);
/** The first and last days a file gives its work, and the day it is dated. `today` only places a date with no year. */
export function daysIn(f: FileText, today: string): Days {
  // With no date of its own, "May 2027 to January 2028" still says which May the first day is in.
  const span = f.text.match(new RegExp(`(?<![\\p{L}\\d])(${MONTH_NAMES})(?:\\s+(\\d{4}))?\\s*(?:to|through|-)\\s*(${MONTH_NAMES})\\s+(\\d{4})`, "iu"));
  const dated = datedOn(f) ?? (span ? monthBefore(span[1], Number(span[2] ?? (monthAt(span[3]) >= monthAt(span[1]) ? span[4] : Number(span[4]) - 1))) : null);
  const o = { dated, today, order: order(f) };
  const starts: FoundDay[] = [];
  const ends: FoundDay[] = [];
  const before: FoundDay[] = [];
  const all = datesIn(f.text).filter((d) => !blockAt(f, d.at)?.order);
  const range = new Set<Written>();
  all.forEach((d, i) => {
    const b = blockAt(f, d.at)!;
    const sen = sentenceAt(f, d.at);
    const cell = cellAt(f, d.at);
    const from = cell?.at ?? sen.at;
    const to = cell?.end ?? sen.end;
    const pre = f.text.slice(from, d.at);
    const post = f.text.slice(d.end, to);
    const name = named(f, d.at);
    const part = inPart(f, d.at);
    // 'Entered into as of January 6, 2027 (the "Effective Date")', in a file whose term runs from that day.
    if (/^\s*,?\s*\(\s*(?:the\s+|an?\s+)?["']*(?:effective|start|commencement) date\b/i.test(post)) {
      const s = found(f, d, FROM_EFFECTIVE.test(f.text), o);
      if (s) starts.push({ ...s, effective: true });
      return;
    }
    const moved = pre.match(MOVED);
    if (moved) {
      const x = /\bto\s+(?:\w+day,?\s+)?$/i.test(pre) ? found(f, d, true, { ...o, end: !!moved[1] }) : null;
      if (x) (moved[1] ? ends : starts).push(x);
      return;
    }
    const next = all[i + 1];
    const gap = next && next.at < to ? f.text.slice(d.end, next.at) : null;
    const pair = gap !== null && /^\s*(?:,\s*)?(?:to|through|thru|until|till|and ends? on|and ending(?: on)?|-)\s*(?:and including\s+)?(?:the\s+)?$/i.test(gap);
    // "The first billing cycle ends on March 31": that month's last day, never the agreement's.
    if (/\b(?:cycle|billing (?:period|month)|pay period|invoice period|(?:first|1st) month)\b[^.;]{0,24}\b(?:end(?:s|ing)?|run(?:s|ning)?|through|until|closes?)\b[^.;]{0,12}$/i.test(pre)) return;
    const off = /\b(?:valid|proposal is|offer|quote|hold)\b/i.test(pre.slice(-60)) || /\b(?:report|audit|covering|survey|fiscal|vacation|holiday|closed|leave|away|out of (?:the )?office)\b/i.test(pre.slice(-40));
    // "The term is May 1 to October 31". "The spring sale runs from March 1 to March 20" is somebody else's.
    const long = spansIn(pre).some((x) => daysOf(x) >= 21);
    const paid = PRICE_FROM.test(pre) && !PAST.test(pre);
    const tag = tagged(f, d.at);
    const dates = /^(?:key |project |engagement |work )?dates$/.test(tag);
    const termly = TERM_NAME.test(name) || dates || paid || (!PAST.test(pre) && !NOT_WORK.test(pre) && (ITS.test(pre) || (long && pre.length < 80) || (!!cell && /^\W*$/.test(pre) && rowPays(f, b))));
    // Months alone on a cover ("Leave cover, May to September 2027") are about when: the first and last day are asked.
    const rough = d.d === undefined || next?.d === undefined;
    const sure = termly && (!rough || paid || dates || TERM_NAME.test(name) || part === "price" || part === "terms" || long || (!!cell && rowPays(f, b)));
    // "from May 1 to October 31", "May 2027 to January 2028".
    // "$8,000 a month. February 1, 2027 to January 31, 2028.": nothing else in its sentence, so it is offered.
    const bare = !!next && /^\W*$/.test(pre) && /^\W*$/.test(f.text.slice(next.end, to));
    if (pair && !off && !aside(f, d.at) && (termly || bare || part === "price" || part === "terms")) {
      const lone = d.y === undefined && next.y !== undefined ? { ...d, y: next.m >= d.m ? next.y : next.y - 1 } : d;
      const a = found(f, lone, sure, o);
      const z = found(f, next, sure, { ...o, end: true, dated: a?.day ?? dated });
      if (a && z && a.day < z.day) {
        const by = paid ? { paid: true as const } : {};
        starts.push({ ...a, ...by });
        // The year of the first is a guess, so the last's is too.
        ends.push({ ...z, ...by, ...(a.unsure && lone.y === undefined ? { strong: false, unsure: true as const } : {}) });
        range.add(d);
        range.add(next);
        return;
      }
    }
    if (range.has(d)) return;
    // "Trial: January 11 to February 26", with the retainer from March 1: which is the first day?
    if (((pair && !aside(f, d.at)) || TRIAL.test(`${name} ${pre}`)) && !off && !PAST.test(pre) && !NOT_WORK.test(pre) && d.d !== undefined) {
      const s = found(f, pair && d.y === undefined && next!.y !== undefined ? { ...d, y: next!.m >= d.m ? next!.y : next!.y - 1 } : d, false, o);
      if (s) before.push(s);
    }
    const prior = BEFORE_THIS.test(pre);
    if (!prior && EXTENDED.test(pre) && !off && !aside(f, d.at)) {
      const z = found(f, d, true, { ...o, end: true });
      if (z) ends.push(z);
      return;
    }
    const either = /\b(?:earlier|sooner|later|first|last)\s+of\s*:?\s*(?:\(?\w\)\s*)?$/i.test(pre);
    const endish = either ? /\b(?:until|ends?|expires?|terminates?|concludes?|continues?)\b/i.test(pre) : /\b(?:through|until|till|thru|ends?(?: on)?|ending(?: on)?|expires?(?: on)?|terminates?(?: on)?|concludes?(?: on)?|complet(?:e|ed|ion)(?: by| on)?)\s+(?:and including\s+)?(?:\w+day,?\s+)?$/i.test(pre);
    if (BACK.test(pre) && !/\b(?:vacation|holiday)\b/i.test(pre.slice(-60)) && inPart(f, d.at) !== "proof") {
      const z = found(f, d, false, { ...o, end: true });
      if (z) ends.push({ ...z, back: true });
      return;
    }
    const lastly = LAST_DAY.test(pre);
    if ((END_NAME.test(name) || /^(?:to|until|till)$/.test(tag) || endish || lastly) && !off && !aside(f, d.at)) {
      const z = found(f, d, !either && !LIKELY.test(pre.slice(-60)) && (END_NAME.test(name) || /^(?:to|until|till)$/.test(tag) || lastly || ENDS_ON.test(pre) || (new RegExp(`\\b${WORK}\\b`, "i").test(pre) && !PAST.test(pre) && !NOT_WORK.test(pre))), { ...o, end: true });
      // "$4,500 a month through June 2027": the last day of that price.
      if (z && !prior) ends.push({ ...z, ...(either ? { back: true as const } : {}), ...(paid ? { paid: true as const } : {}) });
      return;
    }
    if (I_FROM.test(pre) && !off && !aside(f, d.at) && !PAST.test(pre) && !NOT_WORK.test(pre) && !LIKELY.test(pre.slice(-60))) {
      const s = found(f, d, true, o);
      if (s && !prior) starts.push(s);
      return;
    }
    const m = pre.match(START);
    const label = (START_NAME.test(name) || /^(?:when|from)$/.test(tag)) && (!!cell || pre.trim().length < 60);
    // "First day January 4, 2027. Last day April 30": the label is the first date's.
    if ((m || (label && !/\b(?:last|final|ends?|ending|until|through)\b[^.;]{0,20}$/i.test(pre))) && !off && !NOT_START.test(pre.slice(-50)) && !(aside(f, d.at) && !label)) {
      // "Interest is payable each quarter, commencing August 1": what starts is not the work. Nor is "Starting January 4, your reps log every call".
      const ahead = m ? pre.slice(0, m.index) : "";
      // "As soon as January 11", "around March 1": likely, not settled.
      const about = /\b(?:soon|early|about|around|target|tentatively)\b/i.test(m?.[1] ?? "") || LIKELY.test(pre.slice(-60));
      const work = /^[\W\d]*$/.test(ahead) ? (!name || WHEN.test(name)) && (OF_WORK.test(post) || THEN_I.test(post) || ITS.test(m?.[1] ?? "")) : SELF.test(ahead) || (/first day/i.test(m?.[0] ?? "") && /^\W*(?:my|our|the)\s+$/i.test(ahead)) || ITS.test(ahead) || (/,\s*$|\b(?:is|be)\s*$/i.test(ahead) || !/^start/i.test(m?.[0] ?? "") ? ENGAGED.test(ahead) : false) || spansIn(ahead).some((x) => daysOf(x) >= 21) || /\b(?:days?|hours?)\s+(?:an?|per|each|every)\s+(?:week|month)\s*,?\s*$/i.test(ahead);
      // "The week of March 8" is not a day yet.
      const s = found(f, d, (label && !about) || (work && !about && !/\bw(?:eek|\/c)\b/i.test(m?.[1] ?? "") && !NOT_WORK.test(pre) && !PAST.test(ahead)), o);
      // "$5,000 a month from July 2027", after another price: that price's first day.
      const second = paid && (f.text.slice(sen.at, d.at).match(/[$€£]\s?\d/g) ?? []).length > 1;
      if (s && !prior) starts.push({ ...s, ...(second ? { paid: true as const } : {}), ...(/effective/i.test(m?.[0] ?? name) && !/start|begin|commenc|first day/i.test(m?.[0] ?? name) ? { effective: true as const } : {}) });
      return;
    }
    if (LEAVES.test(pre) && inPart(f, d.at) !== "proof") {
      const s = found(f, d, false, o);
      if (s) starts.push(s);
      return;
    }
    if (SOFT_START.test(pre) && ["next", "sign", "other", "plan"].includes(part ?? "") && !off) {
      const s = found(f, d, false, o);
      if (s) starts.push(s);
      return;
    }
    // "Weeks 1 and 2, March 8 to 19": the first of them, offered.
    if (d.d !== undefined && !off && /^\W*(?:weeks?|months?|phase|step)\s+(?:1|one)\b[^.;]{0,20}$/i.test(f.text.slice(b.at, d.at))) {
      const s = found(f, d, false, o);
      if (s) starts.push(s);
      return;
    }
    // "Six months from March 1, 2027".
    if (/(?:\b(?:months?|weeks?|days?|year|quarter|hour)|\/\s?(?:mo|mth|wk|hr|yr|qtr))(?:\s+for\s+(?:up\s+to\s+)?\d{1,3}\s+hours?)?\s*,?\s+from\s+(?:\w+day,?\s+)?$/i.test(pre) && !aside(f, d.at)) {
      const s = found(f, d, !PAST.test(pre) && !NOT_LONG.test(`${name} ${pre}`), o);
      if (s) starts.push({ ...s, ...(PRICE_FROM.test(pre) ? { priced: true as const } : {}) });
      return;
    }
    // "Vera will be Coppervale's fractional CMO from February 1, 2027": likely, so it is offered.
    if (/\bfrom\s+(?:\w+day,?\s+)?$/i.test(pre) && (ENGAGED.test(pre) || /\b(?:covers?|works?|helps?|joins?|runs?)\b/i.test(pre)) && !PAST.test(pre) && !NOT_WORK.test(pre) && !off && !aside(f, d.at)) {
      const s = found(f, d, false, o);
      if (s) starts.push(s);
    }
  });
  // "May to October 2027": one year for both months.
  for (const m of f.text.matchAll(new RegExp(`(?<![\\p{L}\\d])(${MONTH_NAMES})\\s*(?:to|through|-)\\s*(?=(?:${MONTH_NAMES})\\s+\\d{4})`, "giu"))) {
    const last = datesIn(f.text.slice(m.index + m[0].length, m.index + m[0].length + 20))[0];
    if (!last?.y || blockAt(f, m.index)?.order || aside(f, m.index)) continue;
    const sen = sentenceAt(f, m.index);
    const name = named(f, m.index);
    const before = f.text.slice(sen.at, m.index);
    const row = blockAt(f, m.index)!;
    const part = inPart(f, m.index);
    const label = TERM_NAME.test(name) || (!!row.cells && rowPays(f, row));
    const paid = PRICE_FROM.test(before) && !PAST.test(before);
    const long = before.length < 80 && spansIn(before).some((x) => daysOf(x) >= 21);
    if (!label && !paid && !long && !ITS.test(before)) continue;
    const by = paid ? { paid: true as const } : {};
    const sure = label || paid || ((part === "price" || part === "terms" || long) && !PAST.test(before) && !NOT_WORK.test(before));
    const first = datesIn(`${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${last.y}`)[0];
    const a = found(f, { ...first, y: last.m >= first.m ? last.y : last.y - 1, at: m.index, end: m.index + m[1].length }, sure, o);
    const z = found(f, { ...last, at: m.index + m[0].length, end: m.index + m[0].length + last.end }, sure, { ...o, end: true });
    if (a && z) starts.push({ ...a, ...by }), ends.push({ ...z, ...by });
  }
  // Only the month is given, and one day of it is named where the work begins ("I walk into your office on Monday, March 8").
  for (const s of starts.filter((x) => x.month && x.strong)) {
    const days = all
      .filter((d) => d.d !== undefined && ["next", "sign", "plan", "other"].includes(inPart(f, d.at) ?? "") && !NOT_START.test(f.text.slice(Math.max(sentenceAt(f, d.at).at, d.at - 50), d.at)))
      .map((d) => found(f, d, true, { ...o, dated: s.day }))
      .filter((d): d is FoundDay => !!d && d.day.slice(0, 7) === s.day.slice(0, 7));
    if (new Set(days.map((d) => d.day)).size === 1) {
      Object.assign(s, days[0]);
      delete s.month;
    }
  }
  return { starts, ends, before, dated };
}

/* ---------- what happens after ---------- */

/** "Continues quarter-to-quarter": it renews by three months. */
const BY_TERM = /\b(quarter|year)[- ]?(?:to|by)[- ]?(?:quarter|year)\b(?!\s+(?:growth|change|comparison|increase|over|results?|goals?|targets?|performance|numbers?))/i;
const AFTERS: [RegExp, After, true?][] = [
  [/\b(?:will|shall|does|do|may)\s+not\s+(?:automatically\s+)?(?:be\s+)?(?:auto(?:matically)?[- ]?)?renew(?:ed)?\b|\bno\s+(?:automatic|auto)[- ]?renewal\b|\bnot\s+(?:auto(?:matically)?[- ]?)renew\w*|(?<=(?:^|\n|\|\s*)(?:(?:auto-?)?renew(?:s|als?)?|extensions?)\s*[:|]\s*)(?:none\b|no\b(?!\s+\w)|not automatic)/gi, "ends"],
  [/\b(?:renew\w*|exten(?:d\w*|sions?)|continue\w*)\b[^.;]{0,80}\b(?:mutual(?:ly)?(?:\s+\w+)?\s+(?:agree\w*|consent)|written agreement|by agreement|agreement (?:of|between|by) both|if both|both (?:parties|sides|of us) (?:agree|sign)|new (?:sow|statement of work|agreement)|agreed (?:in writing|by both))\b|\bunless\s+(?:both|the|we|all)\s+(?:parties|sides|of us|both)\s+(?:\w+\s+)?(?:sign|agree|extend|renew)\w*\b|\b(?:mutual(?:ly)?(?:\s+\w+)?\s+(?:agree\w*|consent)|by agreement|if both (?:parties |sides |of us )?agree)\b[^.;]{0,60}\b(?:renew\w*|exten\w+)/gi, "ends", true],
  [/\b(?:option|right|opportunity)\s+to\s+(?:renew|extend)\b/gi, "ends", true],
  // "If we both want to carry on, we will write a new letter".
  [/\bif\s+(?:we|both of us|the parties|both parties|both sides)\b[^.;\n]{0,50}\b(?:carry on|continue|go on|keep going|extend|renew|work together)\b[^.;\n]{0,60}\b(?:new|another|fresh|separate)\s+(?:letter|agreement|sow|statement of work|contract|proposal)\b/gi, "ends", true],
  // "At the end | The engagement ends", "When the six months are over the Agreement ends."
  [/(?<!\b(?:when|if|until|after|before|once|as soon as|by the time|unless)\s+(?:the|this|your|our|my)\s+)(?<=\b(?:the|this)\s+)(?:engagement|agreement|sow|statement of work|contract)\s+ends(?=\s*(?:[.;|\n]|$))/gi, "ends"],
  [new RegExp(`(?:\\b(?:renew\\w*|extend\\w*|continu\\w*|convert\\w*|roll\\w*|go(?:es)?|mov\\w*|then|thereafter|after(?:wards)?|on an?|basis)\\b[^.;\\n]{0,60}?|(?<=(?:^|\\n|\\|\\s*)[^\\n:|]{0,24}[:|]\\s*))${BY_TERM.source}`, "gi"), "renews"],
  // "Automatically renews on a month-to-month basis" goes on by the month.
  [/\b(?:renew\w*|extend\w*|continu\w*|convert\w*|roll\w*|revert\w*|becom\w*|mov\w*|go(?:es)?|switch\w*)\b[^.;]{0,60}?\bmonth[- ]?to[- ]?month\b/gi, "monthly"],
  [/\bauto(?:matic(?:ally)?)?[- ]?renew\w*|\brenew\w*\s+automatic(?:ally)?|\bautomatically\s+(?:be\s+)?(?:renew\w*|extend\w*|continue\w*)|\brenew(?:s|ed|ing)?\s+(?:for|every|each|yearly|annually|quarterly)\b|(?<=(?:^|\n|\|\s*)(?:(?:auto-?)?renew(?:s|als?)?|extensions?)\s*[:|]\s*)(?:automatic\w*|auto\b|yes\b|yearly|annual(?:ly)?|quarterly|(?:each|every) year)|\bsuccessive\s+(?:[\w()-]+\s+){0,4}?(?:terms?|periods?)\b/gi, "renews"],
  [/\bmonth[- ]?to[- ]?month\b|\b(?:continues?|goes|runs|carr(?:y|ies) on|renews|is)\s+(?:on\s+)?month by month\b|\bmonthly\s+(?:basis\s+)?(?:thereafter|after(?:wards)?)\b|\b(?:continues?|rolls?(?:\s+over)?|goes|moves?)\s+(?:on\s+)?(?:to\s+)?(?:a\s+)?(?:rolling\s+)?month(?:ly|-to-month)\s*(?:basis)?\b|\brolling\s+monthly\b|(?<=\b(?:months?|year)\s*,?\s*(?:and\s+)?)then\s+(?:by the month|month(?:ly|\s+by\s+month))\b(?!\s*(?:[:$€£]|(?:\w+\s+)?(?:fees?|pay\w*|retainer|rate|at|of)\b))/gi, "monthly"],
  [/\b(?:ends?|expires?|terminates?|concludes?)\s+(?:automatically\s+)?(?:at|on|upon)\s+(?:the\s+)?(?:end|expiration|completion|conclusion|delivery)\b|\bends?\s+on\s+(?:its\s+)?(?:end|last)\s+(?:date|day)\b|\b(?:and|it|which|sow|agreement|engagement|contract)\s+(?:then|will then)\s+ends?\b|\bthen\s+(?:it\s+)?ends\b|\b(?:it|sow|agreement|engagement|contract|term)\s+(?:will\s+)?ends?\s+(?:on|at|after)\s+(?:that|this)\s+(?:date|day|time|point)\b/gi, "ends"],
  [/\b(?:continues?|remains?|stays?|goes on|carries on|keeps going|runs)\s+(?:in\s+(?:full\s+)?(?:force|effect)\s+)?(?:thereafter\s+|after (?:that|this)\s+)?(?:and\s+(?:effect|ongoing)\s+)?until\s+(?:it\s+is\s+)?(?:terminated|ended|cancell?ed|either|one of|you|we)\b|\bfor as long as it\b|\bongoing\s+(?:basis|until|(?:agreement|engagement|contract|retainer|term)\b)|\bopen[- ]ended\b|\bno\s+(?:fixed\s+term|minimum(?:\s+(?:term|commitment))?|long[- ]term (?:contract|commitment))\b|(?<=(?:^|\n)\s*(?:contract |engagement |agreement )?(?:term|length|duration|end date)\s*[:|]\s*)(?:ongoing|open|rolling|until (?:further notice|cancell?ed|terminated|ended|stopped))\b/gi, "monthly"],
];
/** What a row or a column of a table is called when it says what happens after. "Dana needs more time off" is an if. */
const AFTER_NAME = /^(?:\W|\d)*$|\b(?:term|length|after|afterwards|renew\w*|then|ends?|ending|commit\w*|contract|agreement|engagement|retainer|duration|minimum|notice|how long|exten\w+|period|billing|terms?)\b/i;
/** Only if somebody wants it. "If neither side gives notice" and "if the term ends" are the rule itself. */
const IF_WANTED = /\b(?:(?:if|when|should|in case)\s+(?:you|they|he|she|we|the client|the company|[\p{Lu}]\p{Ll}+)(?:'d)?\s+(?:\w+\s+)?(?:wants?|wish\w*|needs?|likes?|decides?|chooses?|prefers?|asks?|stays?)|\bif\s+(?:it|this|that|all|things|the (?:trial|pilot|work|fit))\s+(?:all\s+)?(?:works?|goes|fits?|feels?|is|are)\b|wants? to|would like|could also|can also|(?:can|may|could|might)\s+(?:also\s+)?(?:move|go|switch|continue|carry on|stay|keep|roll|convert|extend|renew)|option(?:al|ally)?)\b/iu;
/** There is a time before it: "after that", "then", "carries on". */
const NEXT = /\b(?:after(?!\s+(?:signing|the date))|afterwards?|thereafter|then|once|following|from (?:there|then)|at the end|when (?:the|it|that)|if the (?:initial |first )?term|carr(?:y|ies) on(?!\s+until)|rolls?|converts?|becomes?|moves?|reverts?|(?:go(?:es)?|keeps?) (?:on|going)(?!\s+until)|(?:initial|first|minimum) (?:term|period|commitment))\b/i;
/** What the file says happens when its time is up. */
export function aftersIn(f: FileText): FoundAfter[] {
  const out: FoundAfter[] = [];
  const taken: [number, number][] = [];
  for (const [re, then, agree] of AFTERS) {
    for (const m of f.text.matchAll(re)) {
      const at = m.index;
      const end = at + m[0].length;
      const b = blockAt(f, at);
      if (!b || b.order || (aside(f, at) && inPart(f, at) !== "about") || taken.some(([x, y]) => at < y && end > x)) continue;
      const sen = sentenceAt(f, at);
      const s = f.text.slice(sen.at, sen.end);
      // Insurance that renews, a licence that is extended, a client's own customers renewing.
      if (/\b(?:insurance|polic(?:y|ies)|licen[cs]es?|subscriptions?|customers?|districts?|accounts?|domain|software|certificates?|lease)\b/i.test(s) && !/\b(?:agreement|sow|statement of work|engagement|term|contract|retainer|month[- ]to[- ]month)\b/i.test(s)) continue;
      // "Maintain the ledger on an ongoing basis" is work, not how long it goes on.
      if (/^ongoing\s+basis/i.test(m[0]) && !/\b(?:agreement|sow|statement of work|engagement|term|contract|retainer)\b/i.test(s)) continue;
      if (then === "ends" && !agree && !/\b(?:agreement|sow|statement of work|engagement|term|contract|retainer|project|renew\w*)\b/i.test(f.text.slice(b.at, sen.end))) continue;
      taken.push([at, end]);
      const cell = cellAt(f, at);
      // A heading ("The work, month by month"), a row about what might happen, and what is only there to be asked for: offered.
      const plainly = (!cell || AFTER_NAME.test(named(f, at))) && (!IF_WANTED.test(s) || (!!agree && /\b(?:mutual\w*|both|agreement (?:of|between|by) (?:the|both))\b/i.test(m[0]))) && (cell !== null || !/^(?:\W|\d)*(?:the|our|your|my)?\s*(?:plan|timeline|schedule|calendar)\b/i.test(s));
      // Under "If plans change", on a page whose table came apart: what is done then is not what happens after.
      const maybe = f.ifs.some((x) => at >= x.at && at < x.end);
      // "The work starts January 4 and goes on month to month": from the first day.
      const next = then === "monthly" && NEXT.test(s.replace(/\b(starts?|begins?)\b([^.;]{0,60}?)\band\s+(?:goes|carries|runs|continues)\s+(?:on\s+)?(?=month)/i, "$1$2, "));
      const long = then === "renews" ? spansIn(s).filter((x) => monthsOf(x) && !/^(?:'s?|s')?\s*(?:prior |advance |written )*notice/i.test(s.slice(x.end)) && /\b(?:renew\w*|successive|additional|further|for|each)\b[^.;]{0,50}$/i.test(s.slice(0, x.at))).map((x) => monthsOf(x)!) : [];
      // "Renews each year": twelve months at a time.
      const often = then === "renews" ? s.match(/\brenew\w*\b[^.;]{0,30}?\b(?:(?:each|every)\s+(year|quarter)|(annual|year|quarter)ly)\b/i) : null;
      const by = then === "renews" ? m[0].match(BY_TERM) : null;
      const months = by ? (/quarter/i.test(by[1]) ? 3 : 12) : often && !long.length ? (/quarter/i.test(often[1] ?? often[2]) ? 3 : 12) : long.length && !/\b(?:like|same|equal|identical) (?:periods?|terms?|length)\b/i.test(s) ? long[long.length - 1] : undefined;
      out.push({ ...spot(f, at, end, plainly && !maybe && !ofOnePart(f, at)), then, ...(months ? { months } : {}), ...(agree ? { agree: true as const } : {}), ...(/^no\s+minimum$/i.test(m[0]) ? { least: true as const } : {}), ...(next ? { next: true as const } : {}) });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** "This Agreement will expire on January 3, 2028", the last day itself: it ends then. The end of a first part of it, or one that goes on after, is something else. */
export function endsOn(f: FileText, until: string): Spot | null {
  for (const d of datesIn(f.text)) {
    if (dayOf(d, { end: true, dated: until })?.day !== until || isOpen(f, d.at, d.end) || aside(f, d.at) || f.ifs.some((x) => d.at >= x.at && d.at < x.end) || ofOnePart(f, d.at)) continue;
    const b = blockAt(f, d.at);
    const sen = sentenceAt(f, d.at);
    if (!b || b.order || b.cells) continue;
    const pre = f.text.slice(sen.at, d.at);
    const post = f.text.slice(d.end, sen.end);
    if (!/\b(?:agreement|sow|statement of work|engagement|contract|term|retainer|it)\b[^.;]*\b(?:ends?|expires?|terminates?|concludes?)\s+(?:automatically\s+)?on\s+(?:\w+day,?\s+)?$/i.test(pre)) continue;
    if (/\b(?:initial|first|minimum|phase|trial|pilot|current|if|when|once|audit|invoices?|payments?|notice|earlier of|later of)\b/i.test(pre) || /\b(?:renew\w*|continu\w*|month|thereafter|then|after|automatically|except|but|however|or)\b/i.test(post)) continue;
    return { at: d.at, end: d.end, strong: true };
  }
  return null;
}

/* ---------- notice ---------- */

const EXIT = /\b(?:terminat\w*|ends?|ended|ending|cancel\w*|stops?|stopped|leave|leaving|exit|opt[- ]?out|withdraw|discontinu\w*|walk away|part ways|wind down|call it (?:off|quits)|pull out|step away)\b/i;
/** "You can pause any month with ten days' notice": a way out for a while. Offered, not stated. */
const PAUSE = /\bpaus(?:e|es|ed|ing)\b/i;
const RENEWAL = /\b(?:renew\w*|expir\w*|then[- ]current|end of (?:the|each|any|its) (?:initial |current |renewal |then-current )?(?:term|period))\b/i;
/** Notice about something else: a breach to cure, a new price, a missed meeting, insurance, a claim. */
const NOT_OUT = /\b(?:breach\w*|default\w*|cure[ds]?|fails?|failure|insolven\w*|bankrupt\w*|non-?payment|past due|late|overdue|unpaid|rates? (?:may|can|will)|(?:increase|raise|adjust|change)\w*\s+(?:the |my |our |its )?(?:rates?|fees?|prices?|pricing)|price (?:change|increase)s?|reschedul\w*|meetings?|sessions?|workshops?|calls?(?!\s+it\s+(?:off|quits))|visits?|vacation|holidays?|time off|insurance|polic(?:y|ies)|audits?|inspect\w*|claims?|indemnif\w*|subpoena|compelled|legal process|incident|assign\w*|schedule,? which|day-to-day|swap|staff changes?)\b/i;
const ANYTIME = /\b(?:at any (?:time|point)|any ?time|for any reason|for any or no reason|for (?:its |their )?convenience|without cause|with or without cause|whenever (?:you|they|either|we)|no lock-?in|any (?:month|week|day)\b)\b/i;
const N = `(?:\\d{1,3}|${NUMBER_WORDS})`;
/** "Terminate this Agreement before the end of the Term", "end it sooner", "early termination": out while the term still runs. Not "by notice given before the end of the term", which stops a renewal. */
const SOONER =
  /\b(?:terminat(?:e|es|ed|ing|ion)|end(?:s|ed|ing)?|cancel\w*|stop(?:s|ped|ping)?|leav(?:e|es|ing)|exit(?:s|ed|ing)?|withdraw\w*)\b(?:\s+(?:from|of|this|the|its|our|their|your|it|sow|agreement|statement of work|contract|engagement|services?|work|arrangement|retainer|be|by|either|party|client|company|customer|working|together)){0,8},?\s+(?:early|earlier|sooner|(?:before|prior to)\s+(?:(?:then|that|it (?:ends|expires)|the (?:term|agreement|engagement|contract) (?:ends|expires|is over))|(?:the|its)\s+(?:(?:scheduled|natural|stated|normal)\s+)?(?:end|expiration|expiry|completion)(?:\s+date)?(?:\s+of\s+(?:the|this|its)\s+(?:(?:initial|current|then-current|stated|full)\s+)?(?:term|agreement|sow|engagement|contract|statement of work|period))?))\b|\bearly (?:termination|cancell?ation|exit)\b(?!\s+(?:fees?|charges?|penalt))/i;
/** Who is let go, and that they are: "either party may terminate", "this Agreement may be ended by the Client". */
const WHO_OUT = "(?:either|each|any|both)\\s+(?:part(?:y|ies)|sides?|one|of (?:us|the parties|them))|the parties|(?:the\\s+)?(?:client|company|customer)(?:\\s+(?:or|and)\\s+(?:the\\s+)?(?:consultant|contractor|provider|advis[eo]r))?|(?:the\\s+)?(?:consultant|contractor|provider|advis[eo]r)\\s+(?:or|and)\\s+(?:the\\s+)?(?:client|company|customer)|you|one of us";
const LET_OUT = new RegExp(`\\b(?:${WHO_OUT})\\s+(?:may|can|(?:shall |will )?(?:have|has)\\s+the\\s+(?:right|option|ability)\\s+to|(?:is|are|shall be|will be)\\s+(?:free|able|entitled|permitted|allowed)\\s+to|reserves?\\s+the\\s+right\\s+to|wants?\\s+to|wish(?:es)?\\s+to)\\s+(?:also\\s+|each\\s+)?(?:terminate|end|cancel|stop|leave|exit|withdraw|walk)\\b|\\b(?:${WHO_OUT})\\s+(?:must|shall|will|needs? to|has to|is to)\\s+(?:give|provide)\\b[^.;]{0,80}\\bto\\s+(?:terminate|end|cancel|leave|exit)\\b|\\b(?:early\\s+)?(?:termination|cancell?ation)\\s+(?:of\\s+(?:this|the)\\s+\\w+\\s+)?by\\s+(?:${WHO_OUT})\\s+(?:requires?|takes|needs)\\b|\\b(?:may|can|shall|will)\\s+be\\s+(?:terminated|ended|cancell?ed|stopped)\\b[^.;]{0,40}\\bby\\s+(?:${WHO_OUT})\\b`, "i");
/** Beside a plain "either party may terminate", the words that would still put it off or keep it for one case. */
const HOLDS_BACK = /\b(?:only|mark|milestones?|anniversar(?:y|ies)|subject to|excluding|phases?|half|halfway|midpoint|quarters?|renewals?|extensions?|options?|trial|pilot|initial|first|minimum|firm|locked|gates?|checkpoints?|reviews?|window|not|no|never|cannot|neither)\b/i;
/** ", or immediately if the other breaches", ", except for a breach": beside the plain way out, and no part of it. */
const FOR_CAUSE = /,?\s+(?:and|or|but)\s+(?:(?:either|the other|a|any|the)\s+(?:party\s+)?)?(?:may\s+|can\s+)?(?:(?:terminate|end|cancel)\s+(?:it\s+|this\s+\w+\s+)?)?(?:immediately|at once|forthwith|with immediate effect|for (?:material\s+)?(?:cause|breach))\b|,?\s+(?:except|unless|other than|save)\s+(?:that\s+)?(?:for|in|where|when|if|upon)?\b[^.;]{0,40}\b(?:breach|for cause|default|non-?payment)\b/i;
/** What is owed or done then: ", provided that Client pays for work done". */
const THEN_OWED = /,?\s+(?:provided,?(?:\s+however,?)?\s+that|in which (?:case|event)|whereupon|and (?:upon|on) (?:such )?(?:termination|ending)|and\s+(?:the\s+)?(?:\S+\s+){1,3}(?:shall|will|agrees? to|must)\s+(?:\w+\s+)?(?:pay|be paid|be responsible|remain|reimburse|compensate|deliver|return|cooperate|complete|invoice|owe|hand))\b/i;
const CAPS_TIME = new RegExp(`\\b(?:before|after|until|first|initial|minimum|during|earlier|unless|only|no|not|${MONTH_NAMES}|${N}[\\s-]+(?:days?|weeks?|months?))\\b`, "i");
/** The sentence as far as it speaks of the way out itself. */
function wayOnly(text: string, notice: string): string {
  let s = text;
  for (const re of [FOR_CAUSE, THEN_OWED]) {
    const m = s.match(re);
    if (!m || m.index === undefined || s.indexOf(notice) < 0 || s.indexOf(notice) + notice.length > m.index || !EXIT.test(s.slice(0, m.index))) continue;
    const rest = NO_CONDITION.reduce((x, r) => x.replace(r, " "), s.slice(m.index + m[0].length)).replace(/\b(?:before|prior to|up to|through)\s+(?:the\s+)?(?:effective\s+)?(?:date\s+of\s+)?(?:such\s+)?(?:termination|date|end)(?:\s+date)?\b/gi, " ");
    // "Provided that no notice is given before March 1" puts it off after all.
    if (re === THEN_OWED && CAPS_TIME.test(rest)) continue;
    s = s.slice(0, m.index);
  }
  return s;
}
const num = (s: string) => (/^\d/.test(s) ? Number(s) : wordsToNumber(s) ?? 0);

/** "after the first three months", "after month three", "once the first 90 days are over". */
function afterSaid(f: FileText, s: string): Span | null {
  const unit = (n: number, u: string): Span => ({ n, unit: u.toLowerCase().replace(/s$/, "") as Span["unit"], at: 0, end: 0, words: "" });
  let m = s.match(new RegExp(`\\b(?:after|following|once|beyond|past)\\s+(?:the\\s+|an?\\s+)?(?:first|initial|minimum)\\s+(${N})(?:\\s*\\(\\s*${N}\\s*\\))?[\\s-]+(days?|weeks?|months?|years?)\\b`, "i"));
  if (m) return unit(num(m[1]), m[2]);
  m = s.match(new RegExp(`\\bafter\\s+(?:month|day|week)\\s+(${N})\\b`, "i"));
  if (m) return unit(num(m[1]), s.match(/\bafter\s+(month|day|week)\b/i)![1]);
  // "After 30 days' notice" is the notice, not a time that is firm first.
  m = s.match(new RegExp(`\\bafter\\s+(${N})(?:\\s*\\(\\s*${N}\\s*\\))?\\s+(days?|weeks?|months?)\\b(?!['’]?s?['’]?\\s+(?:of\\s+)?(?:(?:prior|advance|written|clear)\\s+)*notice)`, "i"));
  if (m) return unit(num(m[1]), m[2]);
  if (/\bafter\s+(?:the\s+)?first\s+(month|year|quarter)\b/i.test(s)) return /quarter/i.test(s) ? unit(3, "month") : unit(1, s.match(/\bfirst\s+(month|year)\b/i)![1]);
  // "After Set-up", where the file says Set-up is month 1.
  m = s.match(/\b[Aa]fter\s+(?:the\s+)?([A-Z][\p{L}-]+)\b/u);
  if (m) {
    const hit = f.text.match(new RegExp(`\\b${m[1]}\\b[^\\n]{0,40}\\bmonths?\\s+(${N})(?:\\s*(?:-|to|through|and)\\s*(${N}))?\\b`, "i"));
    if (hit) return unit(num(hit[2] ?? hit[1]), "month");
  }
  return null;
}

/** "The first 60 days are fixed." and "Two months fixed, then": what "after that" is after. */
function firmFirst(s: string): Span | null {
  const m = s.match(new RegExp(`\\b(?:(?:the\\s+)?(?:first|initial)\\s+)?(${N})(?:\\s*\\(\\s*${N}\\s*\\))?[\\s-]+(days?|weeks?|months?)\\b[^.;]{0,30}\\b(?:firm|fixed|set|locked(?: in)?|committed|guaranteed|non-?cancell?able|minimum)\\b|\\b(?:firm|fixed|set|locked(?: in)?|committed|guaranteed)\\s+(?:for|over|during)\\s+(?:the\\s+)?(?:first\\s+|initial\\s+)?(${N})(?:\\s*\\(\\s*${N}\\s*\\))?[\\s-]+(days?|weeks?|months?)\\b|\\b(?:minimum|firm|fixed|initial)\\s+(?:commitment |term |period )?(?:of |is )?(${N})(?:\\s*\\(\\s*${N}\\s*\\))?[\\s-]+(days?|weeks?|months?)\\b`, "i"));
  if (!m) return null;
  return { n: num(m[1] ?? m[3] ?? m[5]), unit: (m[2] ?? m[4] ?? m[6]).toLowerCase().replace(/s$/, "") as Span["unit"], at: 0, end: 0, words: "" };
}
/** Words that put off the way out ("not before March 31", "once the sprint is over"), and those that keep it for one case ("if a CFO is hired"). */
const PUT_OFF = /\b(?:after|following|once|beyond|past|until|till|before|prior to|earlier|earliest|sooner|later|starting|beginning|from|as of|(?:end|close) of|month (?:\d|two|three|four|five|six)|second|third|fourth|last)\b/i;
const ONE_CASE = /\b(?:if|provided|except|during|within|only|when|where|while|unless)\b/i;
/** The ways of saying a notice that put no condition on it. */
const NO_CONDITION: RegExp[] = [
  /^\W*(?:\d+(?:\.\d+)*[.)]?\s+)?(?:except|other than)\s+(?:for|in (?:the )?case of)\s+(?:a\s+)?(?:terminations?\s+)?(?:for\s+)?(?:cause|(?:material\s+)?breach)\s*,/gi,
  // What is owed then: "and the Client will pay for work done up to the last day".
  /,?\s+(?:and|in which case|in which event)\s+(?:the\s+)?(?:client|company|customer|you|consultant|contractor|I|we)\s+(?:will|shall|must|agrees? to|is to|only\s+)?\s*(?:owes?|pays?|be paid|compensates?|invoices?|bills?|hands?|returns?|delivers?)\b[^.;]*/gi,
  /\b(?:until|unless|except when)\s+(?:either|one|you|the client|we|it is)\b[^.;,]{0,40}\b(?:gives?|provides?|opts?(?:\s+out)?|ends?|stops?|cancel\w*|terminat\w*|serves?|sends?)\b/gi,
  /\b(?:until|unless)\s+(?:it is\s+|sooner\s+|earlier\s+)?(?:cancell?ed|terminated|ended|stopped)\b(?:\s+(?:earlier|sooner))?/gi,
  /\b(?:if|when|should)\s+(?:either|one|any|you|the client|the company|we|anyone|a)\b[^.;,]{0,40}\b(?:wants?|wish(?:es)?|decides?|chooses?|needs?|would like|elects?|desires?)\b[^.;,]{0,40}/gi,
  // "If things change, either of us may stop": said to be kind, not a case.
  /\b(?:if|when|should)\s+(?:things|your (?:needs|plans|priorities)|our plans|plans|priorities|needs|anything|something|this|it)\s+(?:changes?|(?:is not|isn't|is no longer|stops|are not|aren't)\s+(?:working|right|a (?:good )?fit)(?:\s+out)?)\b(?:\s+for\s+(?:either|you|us|anyone|both)(?:\s+of us)?)?/gi,
  /\b(?:from|on|by|to)\s+(?:either|both|each|any|one|the other|you|me|us|the client|client|norm)\b/gi,
  new RegExp(`\\b(?:only\\s+)?(?:with|upon|on|by|after|following|from)\\s+(?:(?:${N}|giving|receiving|receipt|provision|providing|date|days?|weeks?|months?|prior|written|advance|email|clear|calendar|business|at|least|not|less|fewer|than|or|more|a|an|the|of|in|and|other|party|side|s)\\b[\\s'’(),]*){0,14}notice\\b`, "gi"),
  /\b(?:after|following|from)\s+(?:the\s+)?(?:written\s+)?(?:notice|receipt|the date (?:of|on))\b/gi,
  /\b(?:before|prior to|in advance of|ahead of)\s+(?:the\s+|its\s+|their\s+|your\s+|any\s+)?(?:(?:intended|desired|proposed|planned|effective|requested|chosen)\s+)?(?:date|day|end date|termination|cancell?ation|last day|leaving|stopping|ending|exit)\b/gi,
  // At the end of a month is a few days more, and the pay is by the month anyway. Of a quarter or a year it is not.
  /\b(?:before|prior to|at|by|on|from)\s+(?:the\s+)?(?:end|close|last day) of (?:a|any|the|each|every|that)\s+(?:given\s+|calendar\s+|billing\s+|following\s+)?month\b(?!\s+(?:\d|one|two|three|four|five|six))/gi,
  /\b(?:at any time\s+)?during\s+(?:the|this|its)\s+(?:term|agreement|engagement|sow|contract)\b/gi,
  /\bmonth[- ](?:to|by|on|for)[- ]month\b/gi,
];
/** The words a plain way out is made of. With any other word beside them ("at the six month mark"), whether they can leave early is asked. */
const PLAIN_OUT = new Set(
  (
    "a an the this that it its is are be will shall may can could must need needs needed require required enough suffices all takes does do so too also just simply " +
    "either each both any one party parties side sides of us you we i me my your our their his her them who whom whoever " +
    "client company customer consultant contractor provider advisor adviser freelancer " +
    "sow agreement contract engagement retainer statement work arrangement services service relationship project program programme assignment deal letter " +
    "end ends ended ending terminate terminates terminated terminating termination cancel cancels canceled cancelled cancellation canceling cancelling cancelation stop stops stopped stopping " +
    "leave leaves leaving exit walk away opt out opting withdraw step call calls called off quit quits part way ways how early " +
    "at anytime time point for reason or and without with cause convenience by from giving gives give given provide provides providing send sends sending tell tells say says saying let know word " +
    "upon on least prior advance ahead written writing in email e-mail mail notice notices notification warning heads-up " +
    "other another others day days week weeks month months calendar business working clear full to period w s " +
    "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen twenty twenty-one twenty-eight thirty forty forty-five fifty sixty seventy-five ninety"
  ).split(" "),
);
/** What a contract adds around a plain "either party may terminate" and that changes nothing in it. */
const LEGAL_OUT = new Set(
  (
    "right rights option ability entitled permitted allowed free able have has had shall hereby hereof hereto herein hereunder thereof such said same foregoing notwithstanding above anything contrary sole discretion own absolute elect elects election choose chooses desire desires wish wishes want wants intent intention decision pursuant accordance section clause paragraph article exhibit schedule set forth out provided stated described " +
    "deliver delivers delivering delivered delivery serve serving served receive receives receiving received receipt certified registered electronic courier address addresses attention " +
    "effective effect date take becomes become occur occurs actual which respective applicable whichever penalty liability obligation further additional whole part entire all day-of also each likewise do needed cause reasons fault doing regard hereinafter case time but being been was were no not less fewer than more later " +
    "one's early sooner earlier end run runs running term still going into"
  ).split(" "),
);
const oddLegal = (rest: string): boolean =>
  (rest.replace(/\([^)]*\)/g, " ").replace(/\b(?:one|two|any|some|part|portion|all) or more\b/gi, " deliverables ").match(/\p{L}[\p{L}'-]*/gu) ?? []).some((w, i, list) => {
    const low = w.toLowerCase().replace(/'s?$/, "");
    if (PLAIN_OUT.has(low) || LEGAL_OUT.has(low)) return false;
    // "Notice to Norwood Dental": a name, after a word that points at somebody.
    let k = i;
    while (k > 0 && /^\p{Lu}/u.test(list[k - 1]) && !PLAIN_OUT.has(list[k - 1].toLowerCase())) k--;
    return !(/^\p{Lu}/u.test(w) && /^(?:to|by|from|or|and|other)$/i.test(list[k - 1] ?? ""));
  });
const oddWord = (rest: string): boolean =>
  (rest.replace(/\([^)]*\)/g, " ").replace(/\b(?:not|no) (?:less|fewer) than\b|\b(?:or )?no reason\b/gi, " ").match(/\p{L}[\p{L}'-]*/gu) ?? []).some((w, i, list) => {
    // A name: "Norwood Dental can stop with 30 days' notice". Not "terminate the Portal License".
    if (/^\p{Lu}/u.test(w) && list.slice(Math.max(0, i - 4), i).some((x) => /^(?:the|this|its)$/i.test(x)) && list.slice(0, i).some((x) => EXIT.test(x)) && !PLAIN_OUT.has(w.toLowerCase())) return true;
    if (/^\p{Lu}/u.test(w) && (i > 0 || /^\p{Lu}/u.test(list[1] ?? "") || /^(?:can|may|will|shall|must|could)$/.test(list[1] ?? ""))) return false;
    return !PLAIN_OUT.has(w.toLowerCase().replace(/'s?$/, ""));
  });
/** Whether the way out has a condition that no rule here places on the calendar. Then "can they leave early" is asked, and for one case the notice too. */
function conditioned(whole: string, notice: string): "later" | "case" | null {
  // "Forty-five days before the last day of work": the day they pick, not the term's.
  whole = whole.replace(/\bbefore\s+(?:the|its|their|your)\s+(?:last|final) (?:day|date)(?:\s+of\s+(?:work|services?))?(?=\s*[.;,]|\s*$)/i, "ahead");
  const s = whole.split(/,?\s+(?:and|but|or)\s+(?=(?:if|when|after|once|in|during|should|where)\b)/i).find((x) => x.includes(notice)) ?? whole;
  // "Before the end of the Term" is when they may go: while it still runs.
  const rest = NO_CONDITION.reduce((x, re) => x.replace(re, " "), s.replace(SOONER, " end "));
  if (ONE_CASE.test(rest)) return "case";
  if (PUT_OFF.test(rest)) return "later";
  // "Either party may terminate": any other words around it count only when they hold it back.
  if (!oddWord(rest)) return null;
  const more = rest.replace(/\b(?:not|no) (?:less|fewer|later) than\b|\b(?:or )?(?:for )?no reason\b|\bnotwithstanding\b[^,;]*,?|\b(?:without|no)\s+(?:any\s+)?(?:penalty|liability|further obligation|obligation)\b/gi, " ");
  return LET_OUT.test(s) && !HOLDS_BACK.test(more) && !oddLegal(more) ? null : "later";
}
/** "Three months minimum", "neither side can end this in the first 90 days": said anywhere, it holds for every way out in the file. */
const LOCK = new RegExp(`\\b(?:neither|nobody|no one|cannot|can't|can not|may not|will not|won't|shall not)\\b[^.;\\n]{0,60}\\b(?:end|stop|cancel|terminate|leave|exit|withdraw)\\w*\\b[^.;\\n]{0,60}\\b(?:first|initial|minimum|before|until|during|within|earlier)\\b|(?<!\\bno\\s)\\b${N}[\\s-]+(?:day|week|month|quarter)s?[\\s-]+(?:minimum|min\\b|lock-?in|commitment)|(?<!\\bno\\s)\\bminimum\\s+(?:(?:of|is|engagement|commitment|term|length|period|stay|contract|:)[\\s:]*){0,3}${N}[\\s-]+(?:day|week|month|quarter)s?\\b|\\bnon-?cancell?able\\b|\\bbefore\\s+(?:then|the end|(?:${MONTH_NAMES})\\b|\\d)[^.;\\n]{0,40}\\b(?:neither|nobody|no one)\\s+(?:of us|side|party|one|can|may|will)\\b`, "i");

/** Every notice that lets the client out, or stops a renewal. */
export function noticesIn(f: FileText): FoundNotice[] {
  const out: FoundNotice[] = [];
  for (const s of spansIn(f.text)) {
    const b = blockAt(f, s.at);
    if (!b || b.order || aside(f, s.at)) continue;
    const sen = sentenceAt(f, s.at);
    let text = f.text.slice(sen.at, sen.end);
    const pre = f.text.slice(sen.at, s.at);
    const post = f.text.slice(s.end, sen.end);
    const name = named(f, s.at);
    const isNotice =
      /^(?:'s?|s')?\s*(?:of\s+)?(?:(?:prior|advance|advanced|written|email|e-mail|clear|or more|calendar|business|in|and)[\s,]+)*(?:notice|notification|warning|heads[- ]?up)\b/i.test(post) ||
      // "By writing to the other thirty days ahead".
      (/^\s*(?:ahead|in advance|beforehand)\b/i.test(post) && EXIT.test(pre) && /\b(?:writ(?:ing|ten)|tell(?:ing|s)?|let(?:ting|s)?|say(?:ing|s)?|warn(?:ing|s)?|e-?mail(?:ing|s)?|notify(?:ing)?|word)\b[^.;]{0,60}$/i.test(pre)) ||
      /\b(?:notice|notification)\s+(?:period\s+)?(?:\w+\s+){0,3}?(?:of|is|:|at least|(?:not|no) (?:less|fewer|later) than)\s+(?:at least\s+|(?:not|no) (?:less|fewer) than\s+)?$/i.test(pre) ||
      // "Must tell the other in writing at least forty-five days before the last day of work".
      (/\b(?:tell|inform|let|write to|writes? to|warn|say so|email)\b[^.;]{0,80}$/i.test(pre) && /^\s*(?:\([^)]*\)\s*)?(?:before|ahead of|prior to)\s+(?:(?:the|its|their|your|any|that)\s+)?(?:last|final|end|leaving|stopping|ending|termination|exit|date|day)\b/i.test(post) && EXIT.test(f.text.slice(b.at, s.at))) ||
      (/\b(?:notice|notif(?:y|ies|ication))\b[^.;]{0,120}\b(?:at least|(?:not|no) (?:less|fewer|later) than)\s+$/i.test(pre) && /^\s*(?:\([^)]*\)\s*)?(?:prior|before|in advance|ahead)\b/i.test(post)) ||
      (/^(?:\W|\d|written |cancell?ation |termination )*notice(?: period| required| to (?:end|leave|terminate|cancel|stop|exit|opt out))?\b/i.test(name) && /^[\s.,]*$|^,?\s*(?:at any time|on|from|by|for|either|each|both|in|before|prior)\b(?:(?!\b(?:payment|invoice)\b)[^.;]){0,50}[.;]?\s*$/i.test(b.cells ? post.replace(/\|[^]*/, "") : post) && !spansIn(pre).length);
    // "Early exit | Either side, 60 days in writing": likely the notice, and only offered.
    const byName = !isNotice && /^\W*(?:(?:early|to|for)\s+)?(?:exit|out|cancel\w*|terminat\w*|leaving|leave|opt[- ]?(?:out|ing out)|ending|stopping|stop)(?:\s+(?:it|early|this|the \w+))*\W*$/i.test(b.cells ? cellText(f, b, 0) : pre.match(/^\s*([^.:;|,$]{2,40}):/)?.[1] ?? "") && /[:|]\s*(?:(?:either|both|each|any)\s+(?:side|party|of us)s?,?\s*)?(?:with\s+|on\s+|by\s+)?(?:at least\s+)?(?:\w+\s*\()?$/i.test(pre) && !/^\W*(?:of|after|from|into|before)\b/i.test(post);
    if (!isNotice && !byName) continue;
    // "within 30 days of written notice" is time to mend a breach, not a way out.
    if (/\bwithin\s+(?:the\s+)?$/i.test(pre) || /^\s*(?:after|of|following)\s+(?:receiv|receipt|written notice|the notice|such notice)/i.test(post)) continue;
    // The clause the notice is in: a sentence can hold a breach and a plain exit.
    const parts = text.split(/;\s|\s\((?:[a-z]|i+|\d)\)\s/i);
    if (parts.length > 1) text = parts.find((p) => p.includes(f.text.slice(s.at, s.end))) ?? text;
    text = wayOnly(text, f.text.slice(s.at, s.end));
    // The same, "with 30 days' notice": the notice of the months after, not of one case.
    text = text.replace(/^\W*if (?:we|you|the (?:work|engagement|agreement)) (?:moves?|goes?|continues?) (?:in)?to month \w+,?\s+/i, "");
    const anytime = ANYTIME.test(text) || SOONER.test(text);
    if (NOT_OUT.test(text) && !anytime) continue;
    // "If Dana comes back early, ten days' notice is enough": one case, beside the notice for all the rest.
    const back = /\b(?:if|when|should|in case)\b[^.;]{0,40}\b(?:comes? back|(?:is|are) back|returns?|back early)\b[^.;]{0,30}$/i.test(text.slice(0, Math.max(0, text.indexOf(f.text.slice(s.at, s.end)))));
    const labelled = /notice/i.test(name) && (!!b.cells || (s.at - b.at < 40 && b.end - s.end < 3) || /\b(?:either|both|each) (?:side|party|way|of us|sides|parties)\b/i.test(text));
    // "Then month-to-month on 30 days' notice from each side" is a way out too.
    const exits = EXIT.test(text) || PAUSE.test(text) || labelled || EXIT.test(name) || /\b(?:until|unless)\s+(?:either|one|you|the client|we)\b[^.;]{0,30}\b(?:gives?|provides?)\b|\bnotice\s+(?:by|from|on)\s+(?:either|both|each|any)\b|\bmonth[- ]to[- ]month\b[^.;]{0,40}(?:\b(?:with|on|and)\b|,)/i.test(text);
    // "Renews month to month unless cancelled with 30 days' notice": the notice of the months that follow.
    const rolls = /\bmonth[- ]?to[- ]?month\b/i.test(text);
    const renewal = RENEWAL.test(text) && /\b(?:not (?:to )?renew\w*|non-?renew\w*|unless|before|prior to|intent\w*|opt|does not wish|decline)\b/i.test(text) && !anytime;
    if (!exits && !renewal) continue;
    // Only the member may end it: that is no way out for the client.
    const mine = /\b(?:[Cc]onsultant|[Cc]ontractor|[Pp]rovider|[Aa]dvis[eo]r|I|[Ff]reelancer)\s+(?:may|can|must|will|shall)\s+(?:also\s+)?(?:terminate|end|cancel|stop|give|provide)/.test(text) && !/\b(?:either|both|each|client|company|customer|you|we)\b/i.test(text.replace(/\b(?:to|give|notify|notice to)\s+(?:the\s+)?(?:client|company|customer|you)\b/gi, ""));
    if (mine) continue;
    const days = daysOf(s);
    if (days > 365) continue;
    // "After that it goes on month to month. Either party may end it with 30 days' notice": of those months, or of all of them.
    const before = sen.at > b.at ? f.text.slice(sentenceAt(f, sen.at - 2).at, sen.at) : "";
    // "After that each side may leave": after what the sentence before says.
    const that = /\b(?:after (?:that|which|this|those|these|it)|afterwards?|thereafter|then)\b/i.test(text.slice(0, Math.max(0, text.indexOf(f.text.slice(s.at, s.end)))));
    // "Out at the end of month 3 or 6": only on those days. When is asked.
    const then = /\b(?:at|by|on) the (?:end|close|last day) of (?:month \w+|quarter|week|year|(?:each|any|every|a) (?:quarter|year|term|period)|the (?:first|second|third|quarter|year|\w+ term|term))\b|\bon (?:each|any|every|the) anniversary\b/i.test(text);
    // "This SOW ends after month 8. Either party may terminate it earlier": when it is over, not when they may leave.
    const ways = text.replace(/\b(?:ends|expires|concludes|finishes|terminates|is over|is complete)\s+(?:automatically\s+)?after\b[^.;]*/gi, " ");
    const said = /\b(?:after|following|once|beyond|past)\b/i.test(ways) ? afterSaid(f, ways) : null;
    const after = said ?? (that ? firmFirst(f.text.slice(Math.max(b.at, sen.at - 200), s.at)) : null);
    const is = (renewal && !rolls && !(/\bterminat\w*\b/i.test(text) && anytime)) || (labelled && /\b(?:non-?)?renew\w*\b/i.test(name)) ? ("renewal" as const) : ("out" as const);
    const held = after || is === "renewal" ? null : conditioned(text, f.text.slice(s.at, s.end)) ?? (LOCK.test(f.text) || ofOnePart(f, s.at) ? "later" : null);
    out.push({ ...spot(f, s.at, s.end, !s.odd && !AMONG.test(pre) && !back && held !== "case" && !(PAUSE.test(text) && !EXIT.test(text)) && !byName), days, span: s, is, ...(anytime ? { anytime: true as const } : {}), ...(LET_OUT.test(text) && !/\bmonth[- ]?to[- ]?month\b/i.test(text + before) ? { plain: true as const } : {}), ...(after ? { after } : that || then || (renewal && rolls) || held ? { later: true as const } : {}) });
  }
  return out;
}
/** Said in so many words: no notice at all. */
const NO_NOTICE = /\b(?:no|without(?: any)?) (?:prior |advance |written )*notice\b/i;
/** The time a way out takes, said anywhere: "at least 45 days before the last day", "thirty days ahead". A heading about letters to an address is not it. */
const NOTICE_SAID = new RegExp(`\\b(?:notice|notif(?:y|ies|ication)|warning|heads-up)\\b|\\b${N}(?:\\s*\\(\\s*${N}\\s*\\))?[\\s-]+(?:calendar |business |working )?(?:days?|weeks?|months?)\\b[^.;\\n]{0,20}\\b(?:before|ahead|in advance|beforehand|in writing)\\b`, "gi");
/** "You may leave whenever you want": out at any time, with no notice asked for. "Any time, and no reason is needed" says nothing about the notice when the file speaks of one. */
const FOR_A_TIME = /\b(?:first|initial|during|within|before|until|if|unless|after|once|following|beyond|only|pilot|trial)\b/i;
export function freeExit(f: FileText): Spot | null {
  let got: Spot | null = null;
  for (const m of f.text.matchAll(/\b(?:stop|end|cancel|leave|terminate)\b[^.;\n]{0,40}\b(?:whenever|any ?time|at any time)\b|\bno (?:notice|lock-?in)\b(?:[^.\n]{0,20}\b(?:needed|required|period))?/gi)) {
    const b = blockAt(f, m.index);
    if (!b || b.order || aside(f, m.index)) continue;
    const sen = sentenceAt(f, m.index);
    const said = f.text.slice(sen.at, sen.end);
    const elsewhere = [...f.text.matchAll(NOTICE_SAID)].some((x) => (x.index < sen.at || x.index >= sen.end) && !NO_NOTICE.test(f.text.slice(sentenceAt(f, x.index).at, sentenceAt(f, x.index).end)) && !/^\W*(?:the )?(?:contractor|consultant|advis[eo]r|provider|I)\s+(?:may|can|must|will|shall)\b/i.test(f.text.slice(sentenceAt(f, x.index).at, x.index)));
    // "Notice to cancel: 60 days, at any time": a time of its own is said, so it is not a way out with none.
    // Nor "You can cancel at any time. We ask for 30 days."
    const nearby = f.text.slice(Math.max(b.at, sen.at - 160), Math.min(sen.end + 160, f.text.length)).replace(/\b(?:contractor|consultant|advis[eo]r|provider|I)\s+(?:may|can|must|will|shall)\b[^.;\n]*/gi, " ").replace(/\b(?:invoice\w*|pa(?:y|id|yments?)|bill\w*|net)\b[^.;\n]*/gi, " ");
    const timed = !NO_NOTICE.test(said) && (new RegExp(`\\b(?:${N})(?:\\s*\\(\\s*${N}\\s*\\))?[\\s-]+(?:calendar |business |working |full )?(?:days?|weeks?)\\b`, "i").test(nearby) || /\bnotice\b/i.test(said.replace(/\b(?:by|on|upon|with|giving)\s+(?:written\s+)?notice\W*$/i, "")));
    const plain = !timed && !FOR_A_TIME.test(said) && (NO_NOTICE.test(said) || (!elsewhere && !/\b(?:reasons?|cause)\b/i.test(said)));
    if (!got) got = spot(f, m.index, m.index + m[0].length, plain);
    else if (!plain) got.strong = false;
  }
  return got;
}

/* ---------- hours ---------- */

const DEAL = "(?:(?:this|the|its|a|any)\\s+)?(?:(?:initial|full|whole|entire|fixed|(?:then-)?current)\\s+)?(?:sow|agreement|statement of work|contract|engagement|retainer|arrangement|term|commitment)";
const EACH = "(?:(?:either|any|each|neither|no)\\s+(?:party|side|one|of us|of the parties)|neither\\s+(?:the\\s+)?(?:client|company|customer|consultant|contractor)\\s+nor\\s+(?:the\\s+)?(?:client|company|customer|consultant|contractor)|nobody|no one|both (?:parties|sides)|the parties|we|you|(?:the\\s+)?(?:client|company|customer))";
/** All of the locked time, in words: "before the end of the term", "until it is over", "during the initial term". A date was turned into "<day>". */
const ALL_OF_IT = `(?:early|earlier|sooner|(?:before|until|till|prior to)\\s+(?:<day>|then|that(?: day| date)?|(?:it|this|the (?:term|agreement|engagement|contract|sow)) (?:ends|expires|is over|is up|is complete)|(?:the|its|that)\\s+(?:end(?: date| day)?|last day|expiry|expiration(?: date)?|completion)(?:\\s+of\\s+${DEAL})?)|(?:during|for|throughout)\\s+${DEAL})`;
/** What every contract keeps: a breach, or both of them saying so. */
const BUT = "(?:except|unless|other than|save)\\s+(?:for\\s+|by\\s+|in (?:the )?case of\\s+)?(?:cause|(?:a\\s+|an\\s+)?(?:uncured\\s+)?(?:material\\s+)?breach(?: of (?:this|the) (?:agreement|sow|contract))?(?: by (?:the|either|any) (?:other )?(?:party|side|client|company|consultant|contractor))?(?: of (?:this|the) (?:agreement|sow|contract))?|(?:both|the) (?:parties|sides|of us)(?: both)? agree(?: to it)?(?: in writing)?|(?:mutual|written)(?: written)? (?:agreement|consent))";
const EVEN_SO = `(?:\\s+${BUT})?`;
const NEVER = [
  // "Neither party may end this SOW before March 31, 2027." "This agreement cannot be cancelled early."
  `(?:${DEAL}|${EACH}|it)\\s+(?:(?:may|can|shall|will|must)(?:\\s*not)?|can't|won't|(?:is|are)\\s+(?:not\\s+)?(?:able|allowed|permitted)\\s+to|(?:has|have)\\s+(?:no|the)\\s+right\\s+to)\\s+(?:be\\s+)?(?:terminat|end|cancel|stop|leav|exit|withdraw)\\p{L}*(?:\\s+(?:from\\s+)?(?:${DEAL}|it|this))?(?:\\s+by ${EACH})?(?:\\s+(?:for (?:any reason|(?:its |their )?convenience)|without cause))?(?:\\s+${ALL_OF_IT}){0,2}${EVEN_SO}`,
  // "This SOW is non-cancellable." "The term is six months and is non-cancellable."
  `(?:(?:${DEAL}|it|this)\\s+(?:is|shall be|will be|runs|lasts)\\s+(?:for\\s+)?(?:and\\s+)?(?:(?:it\\s+)?(?:is|shall be|will be)\\s+)?)?(?:an?\\s+)?(?:(?:firm|fixed|binding)\\s+(?:and\\s+)?)?non-?\\s?cancell?able(?:\\s+${DEAL})?(?:\\s+${ALL_OF_IT})?${EVEN_SO}`,
  // "There is no early exit." "No right to terminate early."
  `(?:there (?:is|will be)\\s+|there's\\s+)?no (?:early (?:exit|termination|cancell?ation|way out)|right (?:to|of) (?:terminat|end|cancel|leav|exit)\\p{L}*(?:\\s+${DEAL})?(?:\\s+${ALL_OF_IT})?)(?:\\s+(?:is\\s+)?(?:allowed|permitted|possible))?`,
].map((x) => new RegExp(`^(?:${BUT}\\s+)?(?:${x})$`, "iu"));
const NOT_SO = /\b(?:not|cannot|neither|nobody|no|non-?\s?cancell?able)\b|n't\b/i;
const NEVER_NEAR = /\bnon-?\s?cancell?able\b|\bno (?:right (?:to|of)|early) \w+|\b(?:neither|nobody|no one|no party|cannot|can't|can not|may not|will not|won't|shall not|must not)\b[^.;\n]{0,60}\b(?:end|stop|cancel|terminate|leave|exit|withdraw)\w*\b/gi;
/** The longest sentence that says only this. */
const NEVER_LETTERS = 300;
/**
 * "Neither of us can end this before March 31", "This SOW is non-cancellable": nobody leaves while they are locked in. Only a
 * sentence that says it of the agreement itself, for all of the locked time, and nothing else beside it. "Not in the first 90
 * days", "no early termination fee", "not without notice" say something else, so whether they can leave is asked.
 */
export function noExit(f: FileText, x: { until: string | null; months: number | null; client: string | null }): Spot | null {
  let was = -1;
  for (const m of f.text.matchAll(NEVER_NEAR)) {
    const sen = sentenceAt(f, m.index);
    if (sen.at === was || sen.end - sen.at > NEVER_LETTERS) continue;
    was = sen.at;
    if (aside(f, m.index) || isOpen(f, sen.at, sen.end)) continue;
    let s = f.text.slice(sen.at, sen.end);
    if (x.client) s = s.split(x.client).join("the client");
    // A day in it has to be the last one, and a length in it the whole term.
    const days = datesIn(s);
    if (days.some((d) => !x.until || dayOf(d, { end: true, dated: x.until })?.day !== x.until)) continue;
    for (const d of days.reverse()) s = `${s.slice(0, d.at)}<day>${s.slice(d.end)}`;
    const lengths = spansIn(s);
    if (lengths.some((l) => monthsOf(l) === null || monthsOf(l) !== x.months)) continue;
    for (const l of lengths.reverse()) s = `${s.slice(0, l.at).replace(/\b(?:for|of)\s*$/i, "")} ${s.slice(l.end)}`;
    // What the line is called: "7. Term.", "Early termination |", "Cancellation:".
    s = s.replace(/^\W*(?:\d+(?:\.\d+)*[.)]?\s+)?(?:(?:[\p{L}&]+ ){0,4}[\p{L}&]+\s*[:|]\s*)?/u, "").replace(/[\s,()|]+/g, " ").replace(/\s*[.;]*\s*$/, "").trim();
    // "The commitment is for the full term; neither party may end it early": one of the two says all of it.
    const parts = /\b(?:however|unless|except|but|after|provided|if)\b/i.test(s) ? [] : s.split(/\s*;\s*|\s+and\s+(?=(?:neither|nobody|no one|no party|may not|cannot|can not|is non)\b)/i);
    if ([s, ...(parts.length === 2 ? parts : [])].some((p) => NOT_SO.test(p) && NEVER.some((re) => re.test(p)))) return { at: sen.at, end: sen.end, strong: true };
  }
  return null;
}

export interface Hours extends Spot {
  n: number;
  is: "usual" | "least" | "most";
}
/** Hours a month, for hourly pay. Hours a week are left out: what they come to in a month is asked. */
export function hoursIn(f: FileText): Hours[] {
  const out: Hours[] = [];
  const re = new RegExp(`(?<![\\d.,$])(${N})(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?\\s*(?:-|to)?\\s*(\\d{1,3})?\\s+(?:billable\\s+|working\\s+)?hours?\\b\\s*(?:/|per|an?|each|every|in (?:an?|any|each))\\s*(?:calendar\\s+)?(month|week)\\b`, "gi");
  for (const m of f.text.matchAll(re)) {
    const b = blockAt(f, m.index);
    if (!b || b.order || aside(f, m.index) || /week/i.test(m[3]) || m[2]) continue;
    const pre = f.text.slice(sentenceAt(f, m.index).at, m.index);
    if (/(?<!\b(?:no|not|never)\s)\b(?:beyond|over|above|exceed\w*|more than|additional|save|spend|spent|lost)\s+(?:the\s+)?$/i.test(pre) && !/\bnot (?:to )?exceed(?:ing)?\s*$/i.test(pre)) continue;
    // "Overtime: up to 3 hours a month" is on top.
    if (/\b(?:overtime|overages?)\b/i.test(`${pre} ${named(f, m.index)}`)) continue;
    const is = /\b(?:minimum(?: of)?|at least|no (?:less|fewer) than|guaranteed?)\s*$/i.test(pre) || /^\s*(?:minimum|guaranteed)\b/i.test(f.text.slice(m.index + m[0].length)) ? "least" : /\b(?:up to|maximum(?: of)?|not (?:to )?exceed(?:ing)?|capped at|(?:no|not|never) more than|at most)\s*$/i.test(pre) ? "most" : "usual";
    // "Up to 60 hours a month" is the most, not a usual month: offered.
    out.push({ ...spot(f, m.index, m.index + m[0].length, is !== "most"), n: num(m[1]), is });
  }
  // "A 20-hour monthly minimum", and "Minimum hours per month | 20", "Expected hours: 25 a month".
  for (const m of f.text.matchAll(/(?<![\d.,$])(\d{1,3})[- ]hours?\s+(?:monthly\s+(minimum|cap|maximum)|(minimum|cap|maximum)\s+(?:a|per|each|every)\s+month)\b/gi)) {
    if (blockAt(f, m.index)?.order || aside(f, m.index)) continue;
    const is = /minimum/i.test(m[2] ?? m[3]) ? "least" : "most";
    out.push({ ...spot(f, m.index, m.index + m[0].length, is === "least"), n: Number(m[1]), is });
  }
  for (const b of f.blocks) {
    if (b.order || aside(f, b.at)) continue;
    const m = f.text.slice(b.at, Math.min(b.end, b.at + 120)).match(/^\W*(?:(min(?:imum)?|guaranteed|max(?:imum)?|expected|estimated|typical|usual|average)\s+)?(?:billable\s+|working\s+)?(?:hours\s*(?:\/|per|an?|each|every|in an?)\s*month|monthly\s+hours|hours\s+monthly|hours(?=\s*[:|][^:|]{0,20}\bmonth))\s*[:|]\s*(up to\s+|at least\s+|about\s+|around\s+)?(\d{1,3})\b(?!\s*(?:-|to|or)\s*\d)(?!\s*(?:a|per|each)\s+week)/i);
    if (!m || out.some((h) => h.at >= b.at && h.at < b.end)) continue;
    const at = b.at + m[0].length - m[3].length;
    const is = /^(?:min|guar)/i.test(m[1] ?? "") || /least/i.test(m[2] ?? "") ? "least" : /^max/i.test(m[1] ?? "") || /up to/i.test(m[2] ?? "") ? "most" : "usual";
    out.push({ ...spot(f, at, at + m[3].length, is !== "most"), n: Number(m[3]), is });
  }
  return out;
}
/** "Only the hours worked are billed": nothing is promised. */
export function noMinimum(f: FileText): Spot | null {
  const m = f.text.match(/\b(?:only (?:pay|billed|charged|invoiced?|bill)\b[^.\n]{0,30}\bhours? (?:actually )?(?:worked|used)|(?:hours|time) actually worked|no minimum(?! (?:term|length|period|contract|commitment|engagement|stay))(?: (?:hours?|number of hours))?|pay (?:only )?for (?:the )?hours (?:you use|worked))\b/i);
  if (!m || m.index === undefined || blockAt(f, m.index)?.order) return null;
  return spot(f, m.index, m.index + m[0].length, true);
}

/* ---------- signed ---------- */

export interface Signing extends Spot {
  /** The day the last side signed. */
  day: string;
  /** Signature dates filled in, and left blank. */
  filled: number;
  blank: number;
}
/** Whether both sides dated their signature. A typed date beside a signature line counts; a drawn one can't be read. */
export function signingIn(f: FileText, today: string): Signing | { filled: 0; blank: number } | null {
  let blank = 0;
  const days: { day: string; at: number; end: number }[] = [];
  const signs = /\b(?:signature|signed|sign(?:ed)? by|(?<!\w+ )by\s*:|docusigned|name\s*:|title\s*:|accepted (?:for|by)|agreed (?:for|by)|authori[sz]ed)|\/s\//i;
  f.blocks.forEach((b, k) => {
    if (b.order || b.edge) return;
    const t = f.text.slice(b.at, b.end);
    // "Signed by both parties on October 14, 2026": both sides, in one sentence. "Once signed by both parties" is still to come.
    for (const m of t.matchAll(/(?<!\b(?:be|been|being|once|when|if|until|unless|after|before|not|and|or)\s+(?:fully\s+|duly\s+)?)\b(?:signed|executed)\s+by\s+(?:both|all)\s+(?:the\s+|of\s+us\s*)?(?:parties|sides)?\s*(?:on|as of)\s+/gi)) {
      const d = datesIn(t.slice(m.index + m[0].length, m.index + m[0].length + 40))[0];
      const day = d && d.at === 0 && !d.odd ? dayOf(d, { around: today }) : null;
      if (day?.year === "said") for (let i = 0; i < 2; i++) days.push({ day: day.day, at: b.at + m.index, end: b.at + m.index + m[0].length + d!.end });
    }
    if (days.length > 1 && /\b(?:signed|executed)\s+by\s+(?:both|all)\b/i.test(t)) return;
    if (!/\bdated?\b|\bsigned\b/i.test(t)) return;
    const about = f.blocks.slice(Math.max(0, k - 9), k + 3).filter((x) => Math.abs(x.page - b.page) <= 1).map((x) => f.text.slice(x.at, x.end)).join("\n");
    if (!signs.test(about) || !/_{3,}|\/s\/|docusign|signature|signed|(?<!\w+ )\bby\s*:/i.test(about)) return;
    for (const m of t.matchAll(/\b(?:date(?:d| signed)?|signed(?: on)?)\s*:?\s*([^|\n]{0,70})/gi)) {
      const d = datesIn(m[1])[0];
      // "Date: June 1, 2026", or "Signed: Marcus Bell for Norwood Dental, June 1, 2026". "If signed by June 1" is an offer.
      const names = d && /^signed\s*:/i.test(m[0]) && /^[\p{L}\s.,'&()/-]*$/u.test(m[1].slice(0, d.at));
      if (d && (d.at < 14 || names) && !d.odd && !/\b(?:by|before|until|till|than|if|within)\s*$/i.test(m[1].slice(0, d.at))) {
        const day = dayOf(d, { around: today });
        if (day && day.year === "said") days.push({ day: day.day, at: b.at + m.index, end: b.at + m.index + m[0].length });
      } else if (/^date(?: signed)?\s*:/i.test(m[0]) && (/^[\s_.]*$/.test(m[1]) || /_{3,}/.test(m[1]))) blank++;
    }
  });
  if (!days.length) return blank ? { filled: 0, blank } : null;
  const late = days.reduce((a, b) => (b.day > a.day ? b : a));
  return { ...spot(f, late.at, late.end, days.length >= 2 && blank === 0), day: late.day, filled: days.length, blank };
}

/**
 * The page a signing service adds at the end: "Sent for signature to Marcus Bell", "Viewed by", "Signed by Marcus Bell", each with its
 * day, and "The document has been completed". The day the last side signed. Null: there is no such page, or somebody still has to sign.
 */
export function signedPage(f: FileText, today: string, own: { people: string[] }): (Spot & { day: string }) | null {
  const from = f.text.length * 0.35;
  const lines = f.blocks.filter((b) => b.at >= from && !b.edge && !b.order).map((b) => ({ at: b.at, end: b.end, t: f.text.slice(b.at, b.end) }));
  const by = lines.flatMap((l, i) => { const m = l.t.match(/\b(?:[Ee]-?[Ss]igned|[Ss]igned|SIGNED) by ((?:\p{Lu}[\p{L}.'-]*\s?){2,4})/u); return m && l.t.length < 160 && !/\b(?:must|shall|to be|when|once|if|not)\b/i.test(l.t) ? [{ ...l, i, who: m[1].trim() }] : []; });
  if (!by.length) return null;
  const at = by.map((l) => l.i);
  const top = Math.max(0, Math.min(...at, ...lines.flatMap((l, i) => (/\bsent for signature\b/i.test(l.t) ? [i] : []))) - 2);
  const page = lines.slice(top);
  const all = page.map((l) => l.t).join("\n");
  const done = /\b(?:document|agreement|envelope) (?:has been |is |was )?(?:completed|fully (?:signed|executed))\b/i.test(all);
  const trail = done || /\bsent for signature\b|\bviewed by\b/i.test(all);
  const sent = [...all.matchAll(/\b[Ss]ent for signature to ((?:\p{Lu}[\p{L}.'-]*\s?){2,4})/gu)].map((m) => m[1].trim().toLowerCase());
  const low = by.map((l) => l.who.toLowerCase());
  const waits = /\b(?:not (?:yet )?signed|awaiting|declined|expired|voided|pending)\b/i.test(all) || (!done && sent.some((s) => !low.some((w) => w.startsWith(s) || s.startsWith(w))));
  // "03 / 01 / 2027" is how a signing service writes March 1, unless this file puts the day first.
  const us = order(f) !== "day";
  // With the whole trail there, the last day on it. Else the day on the line that says who signed, or right beside it.
  const near = trail && done ? page : by.flatMap((l) => [lines[l.i - 1], l, lines[l.i + 1]].filter(Boolean));
  const days = near.flatMap((l) => datesIn(l.t).filter((d) => d.d !== undefined && d.y !== undefined).map((d) => ({ d, at: l.at + d.at, end: l.at + d.end, day: dayOf(d)?.day ?? "" }))).filter((x) => x.day && x.day <= today);
  if (!days.length) return null;
  const last = days.reduce((a, b) => (b.day > a.day ? b : a));
  // Only the member's own name on it: the client has not signed yet.
  const theirs = by.some((l) => !own.people.some((p) => p.toLowerCase().includes(l.who.toLowerCase()) || l.who.toLowerCase().includes(p.toLowerCase())));
  return { ...spot(f, last.at, last.end, !waits && theirs && (!last.d.odd || us)), day: last.day };
}

/** Right before a date that is not the day of a signature. */
const NOT_SIGNING = /\b(?:by|before|until|till|through|from|to|valid|expires?|starts?|starting|begins?|beginning|effective|ends?|ending|commenc\w*|due|of|as of|in|since|dated|(?:start|end|effective|commencement|expiration|expiry|completion|agreement|contract|sow|invoice|due|issue|renewal|kick-?off|first|last)\s+(?:date|day)|term|dates?\s+of\s+service)\s*[:|]?\s*(?:on\s+)?(?:the\s+)?$/i;
const SIGNS = /\/s\/|\b(?:signature|signatures|signed|agreed|accepted|executed|docusign(?:ed)?|e-?signed|countersigned|authori[sz]ed (?:by|signatory|representative))\b|(?<!\p{L} )\bby\s*:/iu;
const UNSIGNED = /_{3,}|\.{8,}|\b(?:unsigned|not (?:yet )?signed|awaiting|pending|for signature|to be signed|sign here)\b|\[\s*(?:date|signature|sign|name)\b/i;
const A_PERSON = /(?<![\p{L}'])\p{Lu}\p{Ll}+(?:\s+\p{Lu}\.)?\s+\p{Lu}[\p{L}'-]+/gu;
/** Words with two capitals that are nobody. */
const NOT_NAMES = /^(?:Date|Name|Title|Chief|Vice|Managing|General|Head|Signed|Agreed|Accepted|Client|Consultant|Contractor|Company|Statement|Services|Master|Authorized|Signature|Board|Fractional|Interim|Director|President|Partner|Principal|Owner|Founder)\b/;
/**
 * The two signatures at the end of a file, however they are laid out: "Marcus Bell, COO, December 14, 2026" over "Vera Tran,
 * December 15, 2026", a row of names over a row of dates, DocuSign's lines. Each date belongs to the name right before it. Said
 * for certain only where the file calls it signing, both sides are there and no line is left empty. A date the other side put
 * under a letter the member only typed their name under counts too.
 */
export function signaturesIn(f: FileText, today: string, own: { people: string[]; firms: string[] }, client: string | null): (Spot & { day: string }) | null {
  const low = (x: string) => x.toLowerCase();
  const lastOf = (hay: string, list: string[]) => Math.max(-1, ...list.filter((x) => x.trim().length > 2).map((x) => low(hay).lastIndexOf(low(x.trim()))));
  const blocks = f.blocks.filter((b) => b.at >= f.text.length * 0.35 && !b.edge && !b.order);
  if (!blocks.length) return null;
  const at0 = blocks[0].at;
  const us = order(f) === "month";
  const got: { day: string; at: number; end: number; who: "mine" | "theirs"; from: number }[] = [];
  let was = at0;
  for (const d of datesIn(f.text.slice(at0))) {
    const [at, end] = [at0 + d.at, at0 + d.end];
    const b = blockAt(f, at);
    if (!b || b.edge || d.y === undefined || d.d === undefined) continue;
    const from = Math.max(was, at - 260);
    const sen = sentenceAt(f, at);
    const pre = f.text.slice(from, at);
    const line = f.text.slice(Math.max(sen.at, from), at);
    const day = d.odd && !us ? null : dayOf(d, { around: today });
    // Two dates in one row, under a row with two signatures.
    if (b.cells && b.cells.length >= 3 && /^\W*dated?(?: signed)?\W*$/i.test(cellText(f, b, 0))) {
      const k = f.blocks.indexOf(b);
      const up = f.blocks.slice(Math.max(0, k - 5), k).filter((x) => x.cells?.length === b.cells!.length);
      const signed = up.some((x) => /^\W*(?:signature|signed|by)\b/i.test(cellText(f, x, 0)) && x.cells!.slice(1).every((c) => /\p{L}{2}/u.test(f.text.slice(c.at, c.end))));
      const col = b.cells.findIndex((c) => at >= c.at && at < c.end);
      if (signed && day && day.day <= today && col > 0) got.push({ day: day.day, at, end, who: up.some((x) => lastOf(cellText(f, x, col), [...own.people, ...own.firms]) >= 0 || /\b(?:consultant|contractor|advis[eo]r|provider|fractional)\b/i.test(cellText(f, x, col))) ? "mine" : "theirs", from: up[0].at });
      continue;
    }
    // Nothing of a sentence that isn't about signing: "This takes effect on February 1 and goes on until May".
    if ((!b.cells && !SIGNS.test(line) && f.text.slice(end, sen.end).split(/[|\n]/)[0].split(/\s+/).filter((w) => /\p{L}{3}/u.test(w)).length > 1) || (f.text.slice(sen.at, sen.end).split(/\s+/).length > 16 && !b.cells && !SIGNS.test(line)) || /\b(?:prepared|submitted|presented|proposed|dear|valid|invoice|amends?|replaces?)\b/i.test(line)) {
      was = end;
      continue;
    }
    if (NOT_SIGNING.test(line) || !day || day.day > today) continue;
    const mine = Math.max(lastOf(pre, [...own.people, ...own.firms]), ...[...pre.matchAll(/\b(?:consultant|contractor|advis[eo]r|provider)\b/gi)].map((m) => m.index));
    const people = [...pre.matchAll(A_PERSON)].filter((m) => !NOT_NAMES.test(m[0]) && !own.people.some((x) => low(x).includes(low(m[0])) || low(m[0]).includes(low(x))));
    const theirs = Math.max(client ? lastOf(pre, [client]) : -1, ...people.map((m) => m.index), ...[...pre.matchAll(/\b(?:client|customer|company)\b/gi)].map((m) => m.index));
    if (mine < 0 && theirs < 0) continue;
    got.push({ day: day.day, at, end, who: mine > theirs ? "mine" : "theirs", from });
    was = end;
  }
  const theirs = got.filter((x) => x.who === "theirs");
  if (!theirs.length) return null;
  const mine = got.some((x) => x.who === "mine");
  const start = Math.min(...got.map((x) => x.from));
  const zone = f.text.slice(start);
  const cue = SIGNS.test(mine ? f.text.slice(Math.max(at0, start - 200)) : f.text.slice(theirs[0].from, theirs[0].end));
  const last = got.reduce((a, b) => (b.day > a.day ? b : a));
  return { ...spot(f, last.at, last.end, (mine || lastOf(zone, own.people) >= 0) && cue && !UNSIGNED.test(zone)), day: last.day };
}

/* ---------- billing ---------- */

/** The day of the month invoices go out: "billed on the 15th". */
export function billingIn(f: FileText): (Spot & { n: number }) | null {
  const re = /\b(?:bill(?:ed|s|ing)?|invoiced?|invoices|charge[ds]?|due|payable)\b[^.;\n]{0,60}\b(?:on|by) the (?:(\d{1,2})(?:st|nd|rd|th)|(first)(?: (?:business )?day)?|(fifteenth))\b/gi;
  for (const m of f.text.matchAll(re)) {
    if (blockAt(f, m.index)?.order || aside(f, m.index)) continue;
    return { ...spot(f, m.index, m.index + m[0].length, true), n: m[1] ? Number(m[1]) : m[2] ? 1 : 15 };
  }
  return null;
}
