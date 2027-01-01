/**
 * Every sum of money in a file, and what it is: the fee, a one-time fee, the total, a part payment, extra work by the hour, the
 * old price, or not the member's pay at all (an ad budget, a sales goal, insurance, a cap). Read from the words around each one.
 *
 * `strong` is a short list of ways to say it, not a long list of traps: the sum is what a fee "is", what the client "pays" or the
 * writer "charges", what it "costs", or it stands alone where the file gives its price. Any other sum is only ever offered. Pure.
 */
import { amountsIn, datesIn, monthsOf, NUMBER_WORDS, spansIn, wordsToNumber, type Amount, type Written } from "./values";
import { blockAt, cellAt, isOpen, onlyIf, partAt, sentenceAt, type FileText } from "./text";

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
  /** A fee of its own beside the rest: "one-time", "set-up", "discovery". */
  own?: true;
  /** It stands first in its line or cell where the file gives its price: worth offering when nothing is sure. */
  alone?: true;
  /** Nothing else is on its line: "$12,000" under the name of a package. */
  lone?: true;
  /** The months it is paid for, counted from the first: [1, 3], or [4, null] for "after that". */
  months?: [number, number | null];
  /** Paid from this day on ("$9,000 a month from January 1, 2027"). */
  from?: Written;
  /** What the file calls it: "Option B", "Two days a week", "Set-up". */
  label: string;
  /** Marked as the one to take. */
  best?: true;
  /** Paid every two weeks, or for each board pack: neither by the month nor once. */
  times?: true;
  /** How many times in a year, for a sum paid every two weeks (26) or twice a month (24). */
  often?: 24 | 26;
}

const UNIT: Record<string, Per> = { month: "month", mo: "month", mth: "month", monthly: "month", pcm: "month", "p/m": "month", quarter: "quarter", qtr: "quarter", quarterly: "quarter", year: "year", yr: "year", annum: "year", annually: "year", yearly: "year", annual: "year", week: "week", wk: "week", weekly: "week", day: "day", diem: "day", daily: "day", hour: "hour", hr: "hour", hourly: "hour" };
const TAX = "(?:,?\\s*\\(?(?:plus|\\+|excluding|excl\\.?|ex|exclusive of|before|including|incl\\.?)\\s+(?:gst|vat|hst|(?:applicable |any |sales )?tax(?:es)?)\\)?,?)?";
const AFTER = new RegExp(`^\\)?\\s*(?:\\(?(?:usd|us dollars?|u\\.s\\. dollars?|cad|aud|eur|gbp)\\)?)?\\s*(?:\\([^()]{0,14}\\d[^()]{0,10}\\)\\s*)?${TAX}\\s*(?:/\\s*|per\\s+|an?\\s+|each\\s+|every\\s+|for each\\s+|for every\\s+)(?:calendar\\s+|full\\s+|billing\\s+|working\\s+)?(month|mo|mth|quarter|qtr|year|yr|annum|week|wk|day|diem|hour|hr)s?\\b`, "i");
const ADVERB = new RegExp(`^\\)?\\s*${TAX},?\\s*(monthly|quarterly|annually|yearly|weekly|daily|hourly|pcm|p/m)\\b`, "i");
const LATE = /^[^.;|$€£]{0,90}?\b(?:(?:of\s+)?(?:each|every)\s+(?:calendar\s+)?month|per\s+(?:calendar\s+)?month|(?:paid|payable|billed|invoiced|due|charged)\s+monthly|monthly\s+in\s+(?:advance|arrears)|(?:1st|first)(?:\s+(?:business\s+)?day)?\s+of\s+(?:the|each|every)\s+month)\b/i;
const PAYS = "(?:fee|retainer|rate|price|payment|investment|amount|charge|cost|compensation|installment|instalment|billing)s?";
const BEFORE: [RegExp, Per][] = [
  // "Monthly: $8,000", "Yearly: $96,000".
  [/^\W*(?:monthly|(?:per|each|every|a) month)\s*[:|=]\s*$/i, "month"],
  [/^\W*(?:hourly|per hour)\s*[:|=]\s*$/i, "hour"],
  [/^\W*(?:yearly|annually|annual|(?:per|each) year)\s*[:|=]\s*$/i, "year"],
  // "Monthly advisory: $3,500": by the month, but "Monthly payroll: $88,000" is not the pay, so nothing more than that.
  [/^\W*monthly(?:\s+[a-z][\w-]*){1,3}(?:,[^:$€£|]{0,40})?\s*[:|=]\s*$/i, "month"],
  [new RegExp(`\\b(?:billed|charged|invoiced|payable|paid|due)\\s+monthly\\s*(?:,|at|for|:)?\\s*$`, "i"), "month"],
  [new RegExp(`(?<!\\b(?:semi|bi)[- ]?)\\b(?:monthly\\s+(?:[a-z'-]+\\s+){0,3}?${PAYS}|${PAYS}\\s+(?:per|each|every|a)\\s+(?:calendar\\s+)?month|(?:each|every|per)\\s+(?:calendar\\s+)?month)\\b[^$€£]{0,90}$`, "i"), "month"],
  [new RegExp(`\\b(?:hourly\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}|${PAYS}\\s+(?:per|an)\\s+hour)\\b[^$€£]{0,60}$`, "i"), "hour"],
  [new RegExp(`\\bquarterly\\s+(?:[a-z'-]+\\s+){0,2}?${PAYS}\\b[^$€£]{0,60}$`, "i"), "quarter"],
  [new RegExp(`\\b(?:annual|yearly)\\s+(?:[a-z'-]+\\s+){0,2}?(?:${PAYS}|contract|agreement|value|total|budget)\\b[^$€£]{0,60}$`, "i"), "year"],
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

/* ---------- the ways a file says a sum is what the client pays ---------- */

const KINDS = "(?:(?:fixed|flat|billing|billable|set|total|monthly|quarterly|annual|yearly|hourly|weekly|daily|day|single|one-?\\s?time|one-?\\s?off|simple|all[- ]in|all[- ]inclusive|recurring|ongoing|professional|consulting|advisory|management|engagement|project|services?|base|blended|discounted|standard|fractional|retainer|combined|overall|whole|full|entire|agreed|new|contract|package|set-?up|onboarding|discovery|audit|assessment|introductory|intro|starter|launch|trial|pilot|initial|ramp-?up|reduced|special|preferred|cfo|cmo|coo|cto|cro|cpo|chro|ciso|cio)[\\s,]+)*";
const WORTH = "(?:fees?|retainers?|rates?|prices?|pricing|investment|costs?|compensation|charges?|total|amount)";
const OPENS = "(?:^|[.;:,(|]\\s*|\\b(?:the|my|our|your|this|a|an|and|client's|consultant's)\\s+)";
const JUST = "(?:(?:an?|the|just|only|simply|now)\\s+)*";
const SUM = `${JUST}${KINDS}(?:${WORTH}\\s+(?:of|at)\\s+)?(?:US|USD)?\\s*\\(?\\s*$`;
const AUX = "(?:(?:will|shall|would|may|agrees? to|must|is to|also|then|therefore|hereby|usually|only)\\s+)*";
const US = "(?:consultant|contractor|provider|service provider|advis[eo]r|freelancer|vendor|I|we)";
/** "[The monthly fee for the Services] is $8,500", "Rate: $210", "a retainer of $8,500", "Retainer, $8,500 a month". */
const IS_FEE = new RegExp(`${OPENS}${KINDS}${WORTH}\\b(?:\\s*\\([^)$]{1,60}\\))?(?:\\s+(?:for|of|to|in|per|under|on|from|after|during)\\b[^.;:$€£|]{1,70}?)?\\s*(?:[:=,|-]|\\b(?:is|are|will be|shall be|be|of|at|starts? at|comes? to|totals?|equals?|remains?|stays?|increases? to)\\b)\\s*(?:(?:also|then|therefore)\\s+)?(?:(?:set|fixed|billed|charged|invoiced|paid|payable|agreed|capped)\\s+(?:at\\s+)?)?${SUM}`, "i");
/** "The Client shall pay the Consultant $8,500", "you pay me $5,000". */
const PAID_BY = new RegExp(`\\b(?:client|company|customer|you|organization|employer|[\\p{Lu}][\\p{L}&'-]+)\\s+${AUX}(?:pays?|compensates?|be (?:billed|charged|invoiced))\\s+(?:(?:the\\s+)?(?:${US}|me|us|[\\p{Lu}][\\p{L}.&' ]{1,40}?)\\s+)?(?:for [^.;$€£|]{1,60}?\\s+)?(?:,?\\s*(?:each|every|per)\\s+month,?\\s+)?${SUM}`, "iu");
/** "I charge $8,500", "the Consultant bills $210", "the Consultant is paid $6,000", "I will receive $5,000". */
const CHARGED = new RegExp(`\\b${US}\\s+${AUX}(?:(?:charges?|bills?|invoices?)\\s+(?:you\\s+|(?:the\\s+)?client\\s+)?|(?:is|are|be|am)\\s+(?:paid|compensated)\\s+|(?:receives?|earns?|gets?)\\s+)(?:for [^.;$€£|]{1,60}?\\s+)?${SUM}`, "i");
/** "It costs $30,000", "which comes to $40,000". */
const COSTS = new RegExp(`\\b(?:it|this|that|which|(?:the|this) (?:whole\\s+|entire\\s+|full\\s+)?(?:thing|work|project|engagement|sprint|program(?:me)?|cover|package|job|retainer|plan|audit))\\s+(?:all\\s+)?(?:will\\s+)?(?:costs?|comes? to|adds? up to|works? out (?:to|at)|is priced at)\\s+(?:you\\s+)?${SUM}`, "i");
/** "billed at $210 an hour", "eight hours a month at $300 an hour", "I propose charging a flat $2,400 a month". */
const AT_RATE = new RegExp(`\\b(?:(?:billed|charged|invoiced|payable|paid|hours?(?: (?:a|per|each) (?:month|week))?|services?|retainer|engagement|consulting|advisory|fractional [^.;$€£|]{2,50}?|work|fundraising|support)\\s+(?:monthly\\s+|hourly\\s+)?(?:at|for)|(?:charging|paying|proposing|offering|quoting|agree[sd]? (?:to|on)))\\s+${SUM}`, "i");
/** "The Consultant leads sales two days a week for $6,000 a month". */
const DOES = new RegExp(`\\b${US}\\s+${AUX}(?:be|leads?|runs?|acts?|serves?|works?|advises?|provides?|handles?|manages?|covers?|does|do|helps?|supports?|performs?|delivers?|oversees?|owns?|fills?)\\b[^.;:$€£|]{3,160}?\\s(?:for|at)\\s+${SUM}`, "i");
/** "This renewal runs from January 1 to December 31 at $6,500 a month". */
const RUNS_AT = new RegExp(`\\b(?:term|engagement|agreement|contract|retainer|sow|statement of work|renewal|extension)\\s+(?:runs?|continues?|starts?|begins?|goes on|carries on|renews?|stays?|remains?)\\b[^.;:$€£|]{3,120}?\\s(?:for|at)\\s+${SUM}`, "i");
/** "Months 1 to 3: $6,000 a month. After that $8,000 a month". */
const IN_MONTHS = new RegExp(`(?:^|[.;(|,]\\s*)(?:for\\s+)?(?:(?:the\\s+)?first\\s+(?:${NUMBER_WORDS}|\\d{1,2})\\s+months?|months?\\s+(?:${NUMBER_WORDS}|\\d{1,2})(?:\\s*(?:-|to|through|and|&)\\s*(?:${NUMBER_WORDS}|\\d{1,2}))?(?:\\s+(?:on|onwards?|and (?:after|on)))?|(?:and\\s+)?(?:after (?:that|month (?:${NUMBER_WORDS}|\\d{1,2}))|then|thereafter))\\s*(?:[:,|-]|\\b(?:is|are|at))?\\s*${SUM}`, "i");
/** "$8,500 monthly retainer", "$2,500 set-up fee". */
const THEN_FEE = new RegExp(`^\\)?\\s*(?:(?:per|a|an|each)\\s+(?:month|hour)\\s+|/\\s?mo(?:nth)?\\s+)?${KINDS}(?:fee|retainer|rate)\\b`, "i");
/** "Price $30,000", at the start of its line. "Plus a one-time $4,000". */
const NAMED = new RegExp(`^\\W*(?:(?:the|my|our|your)\\s+)?(?:${KINDS}(?:${WORTH}|pay)|what (?:it|this|you) (?:costs?|pays?))[\\s:|-]*${SUM}`, "i");
const MONTH_WORD = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
/** A cell that says its sum is by the month. */
const MONTH_IN = /(?:\/|\bper|\ban?|\beach)\s*mo(?:nth)?\b|\bmonthly\b/i;
/** A sentence that opens with the sum and goes on "a month from January 4", "a month for six months". */
const FROM_THEN = new RegExp(`^\\s*(?:(?:per|an?|each|every|/)\\s*(?:month|mo|hour|hr)\\b|monthly\\b|hourly\\b)\\s*,?\\s*(?:${MONTH_WORD}\\.?\\s+\\d|with\\s+(?:an?\\s+)?(?:\\d|minimum)|(?:starting|beginning|commencing|from|as of)\\s+(?:on\\s+)?(?:\\w+day,?\\s+)?(?:(?:the\\s+)?\\d|${MONTH_WORD}\\b)|for\\s+(?:${NUMBER_WORDS}|\\d{1,2})\\s+months?\\b|plus\\s+(?:an?\\s+)?(?:\\d|commission|bonus|share|success))`, "i");
/** "$12,000 fixed", "$4,000 one time". */
const SAID_ONCE = /^\s*,?\s*\(?(?:fixed|flat|one-?\s?time|one-?\s?off|lump sum)\b(?!\s+(?:monthly|hourly|rate))/i;
/** "One-time set-up: $2,500", "Onboarding | $4,000". */
const SET_UP = /^\W*(?:(?:one-?\s?time|one-?\s?off|initial)\s+)*(?:set-?up|onboarding|kick-?off)(?:\s+(?:work|phase|sprint|week|month))?(?:\s*\(?(?:one-?\s?time|one-?\s?off|once)\)?)?\s*[:|=-]?\s*$/i;
const PLUS_ONE = /\b(?:plus|and|with|also)\s+an?\s+(?:one-?\s?time|one-?\s?off|single|set-?up)\s+(?:[a-z-]+\s+){0,3}?(?:of\s+)?$/i;
/** "$600 per seat per month", "$1,500 a month for each manager": how many there are decides what is paid. */
const FOR_EACH = /^\s*(?:\/|per|an?|each|for (?:each|every))\s*(?!(?:month|mo|week|wk|hour|hr|day|year|yr|quarter|qtr|annum|calendar|full|half|working|business)\b)[a-z][a-z-]*\s*,?\s*(?:\/|per|an?|each|every)\s*(?:month|mo|week|wk|hour|hr|day|quarter|year)\b|^\s*(?:\/|per|an?|each|every)\s*(?:month|mo|week|wk|hour|hr|day|quarter|year)\s*,?\s*(?:\/|per|for (?:each|every)|each)\s+(?!(?:the|this|our|section|exhibit|sow|schedule|clause|invoice|month|week|hour|day|quarter|year)\b)[a-z]/i;
/** "It costs $900 to add one", "it costs $250 for each extra day": what an errand costs. */
const ERRAND = /^\s*(?:to|per|each|extra|more|for (?:each|every|any|an?))\b/i;
const voice = (pre: string, post: string): boolean => [IS_FEE, PAID_BY, CHARGED, AT_RATE, PLUS_ONE].some((re) => re.test(pre)) || (COSTS.test(pre) && !ERRAND.test(post)) || ((DOES.test(pre) || RUNS_AT.test(pre) || IN_MONTHS.test(pre)) && (AFTER.test(post) || ADVERB.test(post))) || THEN_FEE.test(post);
/** Said with an if, beside someone else's price, or of another time: never the pay itself. */
const DOUBT = /\b(?:if (?:you|we|i|the client)(?:'d| would| want| wish| need| like| decide| stop| end| leave)|unless(?!\s+(?:either|one|any)\s+(?:party|side|of us)\s+(?:opts?|ends?|cancels?|terminates?|gives?|stops?)\b)(?!\s+(?:both|the (?:parties|two)|we|all|otherwise)\b[^.;]{0,24}\b(?:agree|approv|sign))|(?<!unless )otherwise|instead|alternatively|used to|last year|year one|previously|would have|could have|might|full[- ]time|hiring|new hire|salary|temp(?:orary)? agency|agency quoted|quoted you|competitors?|market rate|usual(?:ly)?|normal(?:ly)?|typical(?:ly)?|on average|compared? (?:to|with)|versus|my guess|guess|estimat\w*|roughly|approx\w*|weeks? (?:we|i|you) (?:did|worked|do)|months? (?:we|i|you) (?:did|worked|do))\b/i;

/** "New monthly fee: $11,000 (2026 fee: $9,500)", in a term that starts in 2027: the price of a year gone by. */
const OLD_YEAR = (pre: string, text: string): boolean => {
  const y = pre.match(/\(\s*(?:the\s+)?(20\d\d)\s+(?:monthly\s+)?(?:fee|price|rate|retainer)\s*(?:was|:|=)?\s*$/i)?.[1];
  return !!y && new RegExp(`\\b(?:new|starts?|starting|begins?|beginning|term|from|effective)\\b[^.\\n]{0,60}\\b${Number(y) + 1}\\b`, "i").test(text);
};
/** "My standard rate is $10,000 a month. For you it is $8,500". "Standard rate after that: $6,000" is what comes next. */
export const LISTED = /^(?![^]*\b(?:after|then|thereafter|once|from month|following)\b)[^]*\b(?:standard|regular|list|rack|going|published|everyday) (?:(?:monthly|hourly|daily|day) )?(?:rates?|prices?|fees?)\b/i;
/** "Fee: $4,000 bi-weekly", "$2,500 per board pack": neither by the month nor once, so no button says so. */
const ODD_TIMES = /^\s*,?\s*(?:paid\s+|payable\s+|billed\s+|due\s+)?(?:on an? )?(?:bi-?weekly|semi-?monthly|bi-?monthly|twice|every (?:two|other|second|\d)|fortnight|in\s+(?:\w+|\d{1,2})\s+(?:equal\s+)?(?:monthly\s+)?(?:payments|installments|instalments|invoices)|(?:(?:per|each|an?)\s+|\/\s*)(?!(?:(?:calendar|full|billing|working)\s+)?(?:month|mo|mth|quarter|qtr|year|week|day|diem|hour|hr|yr|wk|annum)\b)[a-z])/i;
/** "$4,250 every two weeks", "on a bi-weekly basis", "each fortnight". */
const TWO_WEEKS = /\b(?:bi-?\s?weekly|fortnight(?:ly)?|(?:every|each)\s+(?:two|2|other|second)\s+weeks?|(?:every|per|a|each)\s+(?:two|2)[- ]weeks?(?:\s+period)?|(?:every|each) (?:other|second) (?:mon|tues|wednes|thurs|fri)day|alternate (?:weeks|(?:mon|tues|wednes|thurs|fri)days))\b/i;
/** "Amount per period", under "Pay period | Every two weeks". */
const PERIOD = /\b(?:per|each|every) (?:pay(?:ment)? )?period\b/i;
const TWICE = /\b(?:semi-?\s?monthly|twice (?:a|per|each) month|two times a month|on the (?:1st|first) and (?:the )?(?:15th|fifteenth))\b/i;
/** A row of a table about something else: "Full-time hire | $300,000". */
const NOT_THEIRS = /\b(?:full[- ]time|salary|agency|last year|year one|competitors?|usual(?:ly)?|estimat\w*|normal(?:ly)?)\b/i;

const FEE = /\b(?:retainers?|fees?|compensation|rates?|investment|pric(?:e|es|ing)|pays?|payments?|payable|paid|invoiced?|invoices|bill(?:ed|s|ing)?|charge[sd]?|costs?|engagement|professional services|consulting services)\b/gi;
/** "$2,000 a month, or shares worth $30,000 a year": which of them it will be is not settled. */
const OR_ELSE = /^[^.;$€£]{0,30}?[,;]?\s+or\s+(?:in\s+)?(?:an?\s+|the\s+|some\s+|equal\s+)?(?:shares?|equity|stock|options|commission|percentage|\d{1,2}(?:\.\d+)?\s?(?:%|percent))/i;
/** "10 hour block: $1,800": hours sold as one thing. */
const BLOCK = new RegExp(`^\\W*(?:(?:one|a|the)\\s+)?(?:\\d{1,3}|${NUMBER_WORDS})[- ]?(?:hours?|hrs?)\\s+(?:[a-z]+\\s+)?(?:block|package|bundle|pack)(?:\\s+of\\s+[a-z ]{2,30})?\\s*[:|=-]?\\s*$`, "i");
/** Money that is not the member's pay, whatever else the sentence says. */
const NEVER = /\b(?:late (?:payment )?(?:fees?|charges?)|success fees?|referral fees?|finder'?s fees?|cancell?ation fees?|termination fees?|legal fees|attorneys'? fees|auditor'?s'? fees|filing fees|platform fees?|software fees?|agency fees?|media (?:spend|budget|buy)|ad(?:vertising)? (?:spend|budget)|insurance|liabilit\w+|per claim|per occurrence|in (?:the )?aggregate|capped|cap of|not (?:to )?exceed|limited to|penalt(?:y|ies)|interest|commissions?|bonus(?:es)?|signing bonus|equity|stock|line of credit|credit line|loan|debt|salar(?:y|ies))\b/i;
/** "Hiring one of our people costs $9,900": what hiring someone away costs, never the price of the work. */
const HIRED_AWAY = /\b(?:if|should|in the event|where|when|upon|for)\b[^.;]{0,90}?\b(?:hir(?:es?|ing)|employ(?:s|ing)?|engag(?:es?|ing)|recruit(?:s|ing)?|solicit(?:s|ing)?|retain(?:s|ing)?)\b[^.;]{0,60}?\b(?:(?:employees?|contractors?|staff|personnel|members?|people|persons?|anyone|consultants?|team)\b[^.;]{0,30}?\b(?:of|from|introduced|provided|supplied|placed)\b|(?:the |our |a |any |your )?(?:fractional|consultants?|contractors?|provider|advis[eo]rs?|candidates?)\b[^.;]{0,40}?\b(?:directly|full[- ]time|as an? (?:\w+ )?employee|permanent(?:ly)?|in[- ]house|away))\b|\b(?:conversion|buy-?\s?out|placement|hire-?away|non-?solicit\w*|recruit(?:ing|ment)) fees?\b/i;
/** "Not to exceed 20 hours a month" is a cap on the hours, not on the money. */
const UP_TO_HOURS = new RegExp(`\\b(?:not (?:to )?exceed(?:ing)?|capped at|cap of|limited to)\\s+(?:an?\\s+)?(?:(?:maximum|total) of\\s+)?(?:\\d{1,3}|${NUMBER_WORDS})(?:\\s*\\(\\d+\\))?\\s+(?:billable\\s+|total\\s+)?(?:hours?|hrs?)\\b`, "gi");
/** "Month 3 & beyond" is when, and "(estimated 40 hours)" how much work: neither says the sum is extra or a guess. */
const plain = (s: string): string => s.replace(new RegExp(`\\b(months?\\s+(?:\\d{1,2}|${NUMBER_WORDS})\\s*)(?:and|&|\\+)\\s*(?:beyond|later)\\b`, "gi"), "$1 on").replace(UP_TO_HOURS, " ").replace(/\((?:an? )?(?:estimated|approx(?:imately|\.)?|about|roughly|around)\s+[\w-]+\s+(?:hours|hrs)\b[^)]*\)/gi, " ");
/** What somebody pays the client: their own sales. "We will pay you" is the client writing to the member. */
const PAYS_YOU = /(?<!\b(?:we|company|client|customer)(?:'ll|'d)?\s+(?:will |shall |would |can |agree to |to |are happy to )?)\bpa(?:ys?|id|ying) you\b/i;
const OTHER = /\b(?:ads?|advertis\w+|meta|google|linkedin|spen(?:d|t|ding)|revenue|sales|orders?|arr|mrr|pipeline|bookings?|raised|funding|saved?|savings|expenses?|travel|mileage|hotels?|airfare|reimburs\w+|goals?|targets?|grew|grow|customers?|leads?|users?|seats?|licen[cs]es?|software|tools?|subscriptions?|hosting|refund(?:s|ed)?|deposits?|threshold|(?:under|over)(?=\s+(?:about\s+)?[$€£])|budgets?|agency|staff|taxes|payroll|grants?|profits?|margins?|losses|lost|quotes|deals?|demos?|overtime|rent|shelves|stock|inventory|worth|bills?)\b/gi;
const EXTRA = /\b(?:additional|extra|outside|beyond|overages?|overtime|exceed\w*|in excess|out[- ]of[- ]scope|over and above|(?:above|over) (?:the |those |these |this )?(?:\d+|retainer|allotted|included|monthly)|past (?:that|this|those)|change (?:orders?|requests?)|ad[- ]hoc|(?:any )?other work|any (?:further |additional )?work|further work|more hours|after[- ]hours|rush|add-?ons?|optional|billed sep[ae]rately|you can add|stay on|after the (?:program(?:me)?|project|engagement|sprint|cover) ends|(?:as|if|when|where) (?:\w+ )?(?:is |are )?(?:needed|requested|required)|(?:up)?on request|t&m|time and materials?)\b/i;
/** A row of its own for what is paid only when it comes up: "Travel, per day | $600". */
const NOW_AND_THEN = /^\W*(?:travel|mileage|on-?site|weekends?|evenings?|emergency|expedited|expenses?|per diem for travel)\b/i;
const TOTAL = /\b(?:totals?|altogether|in all|overall|contract value|sum of|(?:all|both)(?: of them)?(?: (?:two|three|four|five|six))? (?:together|combined))\b/i;
const ONCE = /\b(?:one-?\s?time|one-?\s?off|lump[- ]sum|flat|fixed|project (?:fee|price|cost)|set-?up|up-?front|once(?!\s+(?:a|an|per|each|every|the|it|you|we|i|they|that|this|signed|both|approved)\b)|onboarding|kick-?off|discovery|assessment|audit|diagnostic)\b/i;
/** Said to be a fee of its own, not only a fixed one. */
const OWN = /\b(?:one-?\s?time|one-?\s?off|lump[- ]sum|set-?up|up-?front|onboarding|kick-?off|discovery|assessment|audit|diagnostic)\b/i;
const PART = /\b(?:installments?|instalments?|milestones?|(?:first|second|third|fourth|last|final|remaining|initial) (?:part|payment|half|third|invoice)|half|balance|deposit|to start|on (?:signing|signature|day \w+|delivery|completion|acceptance)|when (?:you|we) (?:sign|start)|(?:two|three|four|five|six|equal|\d) (?:equal )?(?:parts|payments))\b/i;
/** "$24,000, half now and half at the end": the whole of it, paid in parts. */
const SPLIT = /\bhalf\b[^.;]{0,50}\bhalf\b|\b50\s?%[^.;]{0,50}\b50\s?%|\b(?:in|over)\s+(?:two|three|four|five|six|\d)\s+(?:equal\s+)?(?:parts|payments|installments|instalments|milestones)\b|\b(?:a|one)[- ]third\b[^.;]{0,60}\b(?:a|one)[- ]third\b|\bthirds\b/i;
const BEST = /\b(?:recommend(?:ed|s)?|most popular|most people pick|best (?:fit|value)|our pick|i'?d (?:pick|choose|suggest)|my (?:honest )?(?:pick|suggestion)|suggested)\b/i;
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
  m = s.match(new RegExp(`\\b(?:from|starting|beginning|as of)\\s+month\\s+(${N})\\b|\\bmonths?\\s+(${N})\\s*(?:\\+|on\\b|onwards?\\b|forwards?\\b|(?:and|&)\\s*(?:after|on|beyond|later)\\b)`, "i"));
  if (m) return [num(m[1] ?? m[2]), null];
  m = s.match(new RegExp(`\\bmonth\\s+(${N})\\b`, "i"));
  if (m) return [num(m[1]), num(m[1])];
  // "Year 1 | $8,000 a month", "Year 2 | $8,800 a month".
  m = s.match(new RegExp(`^\\W*(?:contract\\s+)?year\\s+(${N})\\b`, "i"));
  if (m && num(m[1]) > 0) return [num(m[1]) * 12 - 11, num(m[1]) * 12];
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
/** A short line that names what is under it: "Investment", "Monthly retainer", "Total". */
const PRICE_NAME = new RegExp(`^(?:\\W|\\d)*(?:the |my |our |your )?${KINDS}(?:${WORTH}|payment|pay)\\b`, "i");

/** The head of a column of sums by the month: its total is by the month too. */
const MONTHS_COLUMN = /^\W*(?:(?:fee|price|cost|total|rate|charge|amount)s?\s+)?(?:monthly|(?:per|a|each) month)(?:\s+(?:fee|price|cost|total|rate|charge|amount)s?)?\W*$/i;
/** The sums in the rows of one table that come to a price said elsewhere, or null. */
function tableOf(f: FileText, sums: Price[], whole: Price): Price[] | null {
  const run: Price[] = [];
  let last = -2;
  for (const p of sums) {
    const b = blockAt(f, p.at);
    if (!b?.cells) continue;
    const k = f.blocks.indexOf(b);
    if (k > last + 1) run.length = 0;
    last = k;
    run.push(p);
    if (run.length > 1 && run.reduce((n, x) => n + x.cents, 0) === whole.cents) return [...run];
  }
  return null;
}
/** "2+ | the 5th | $2,700". */
const FIRST_OF = /\b(?:1st|first)(?: (?:business )?day)? of (?:the|each|every) month\b/i;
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
    let top = "";
    const c = b.cells?.findIndex((x) => a.at >= x.at && a.end <= x.end) ?? -1;
    if (b.cells && c >= 0) {
      ({ at: from, end: to } = cellAt(f, a.at) ?? b.cells[c]);
      // The row's own name, and the head of the column.
      if (c > 0 && !amountsIn(cellOf(b, 0)).length) label = cellOf(b, 0);
      for (let j = k - 1; j >= 0 && j >= k - 12 && f.blocks[j].cells?.length === b.cells.length; j--) {
        const h = cellOf(f.blocks[j], c);
        if (!amountsIn(h).length && short(h)) head = `${h} ${head}`;
        if (b.cells.length > 2) top = h;
      }
      // "Total | 40 | $5,450", with an empty cell left out: the last column all the same.
      if (!top && c === b.cells.length - 1) for (let j = k - 1; j >= k - 12 && (f.blocks[j]?.cells?.length ?? 0) > 2; j--) top = cellOf(f.blocks[j], f.blocks[j].cells!.length - 1);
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
        for (const m of gap.matchAll(/[;,|]\s|\s(?:and|then|plus|but|or)\s|(?<!\b(?:comes?|adds? up|works? out|amounts?|equal|up|brings? (?:it|that)))\sto\s/gi)) at = m.index + (/^\s(?:to|or)\s$/i.test(m[0]) ? 0 : m[0].length);
        // "$8,800 a month instead of $8,000 a month", "the fee of $9,000 is replaced with a monthly fee of $6,000".
        const swap = at < 0 ? gap.match(/\s(?:instead of|in place of|rather than|up from|down from)\s|\breplaced\s+(?:with|by)\s/i) : null;
        if (swap) at = swap.index! + (/^\s/.test(swap[0]) ? 0 : swap[0].length);
        return at < 0 ? y : x + at;
      };
      if (before && before.at >= s.at && before.end <= a.at) from = cut(before.end, a.at);
      if (next && next.at < s.end) to = Math.max(a.end, cut(a.end, next.at));
      // "Fee. $7,000 per month": the bold words it opens with, or the short line above.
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
    // "Total | $60,000". Of two sums in one cell only the last is the total.
    const sole = !all[i + 1] || all[i + 1].at >= to;
    // "$6,000" alone, with "per month" under it. The next line of a list has a price of its own.
    if (/[\p{L}\d]/u.test(pre) || /[\p{L}\d]/u.test(post) || amountsIn(below).length) below = "";
    // "Total monthly fee: $6,500" is what a month costs.
    const each = /\btotal\s+monthly\s+(?:fee|retainer|cost|price|rate|payment|charge|amount)\s*(?:is|of|will be|shall be|:|=)?\s*$|\bmonthly\s+total\s*(?:is|of|:|=)?\s*$/i.test(pre) || /^\W*(?:total\s+monthly\s+(?:fee|retainer|cost|price|rate|payment|charge|amount)|monthly\s+total)\W*$/i.test(label);
    const total = each ? false : TOTAL.test(pre.slice(-60)) || /^\)?\s*,?\s*(?:in total|total|altogether|all in|overall)\b/i.test(post) || (TOTAL.test(label) && !/monthly/i.test(label) && !MONTHS_COLUMN.test(top) && sole) || (COSTS.test(pre) && !ERRAND.test(post) && !AFTER.test(post) && !ADVERB.test(post) && !LATE.test(post));
    const unit = (post.match(AFTER) ?? post.match(ADVERB) ?? post.match(/^\s*for\s+(?:the|a|one)\s+(?:full\s+|whole\s+)?(year)\b/i))?.[1] ?? (below.match(AFTER) ?? below.match(ADVERB))?.[1];
    let per: Per | null = unit ? UNIT[unit.toLowerCase()] : each ? "month" : null;
    // "Diagnose | January 2027 | $8,000" over "Fix | February to June 2027 | $6,000 a month": the first is paid once.
    const besides = !!b.cells && c >= 0 && !per && !total && !/[\p{L}\d]/u.test(pre + post) && !new RegExp(`^\\W*(?:from\\s+)?(?:${MONTH_WORD}|months?)\\b`, "i").test(cellOf(b, 0)) && ![PART, TOTAL, EXTRA, NEVER].some((re) => re.test(label)) && !has(OTHER, label) && f.blocks.slice(Math.max(0, k - 6), k + 7).some((x) => x !== b && x.cells?.length === b.cells!.length && amountsIn(cellOf(x, c)).length === 1 && MONTH_IN.test(cellOf(x, c)));
    // "Months" over "1-3", in a column of its own.
    const spanOf = (): [number, number | null] | null => {
      if (!b.cells) return null;
      for (let j = 0; j < b.cells.length; j++) {
        const t = cellOf(b, j).match(/^\W*(\d{1,2})\s*(?:(?:-|to|through)\s*(\d{1,2})|(\+|onwards?|and on))\W*$/i);
        if (!t) continue;
        for (let n = k - 1; n >= Math.max(0, k - 12) && f.blocks[n].cells?.length === b.cells.length; n--) if (/^\W*months?\W*$/i.test(cellOf(f.blocks[n], j))) return [Number(t[1]), t[2] ? Number(t[2]) : null];
      }
      return null;
    };
    // "Assess | 1-2 | Audit of the team | $14,000", under "Fee per month": a price for each of some months, whatever the work is called.
    const span = b.cells ? monthsSaid(label) ?? spanOf() : null;
    const monthly = !!span && span[1] !== span[0] && /\bper month\b|\bmonthly\b|\ba month\b|\/\s?mo(?:nth)?\b/i.test(head) && !ONCE.test(zone) && !ONCE.test(head);
    const once = !per && !monthly && (besides || ONCE.test(zone) || ONCE.test(says));
    if (!per && !total) per = BEFORE.find(([re]) => re.test(pre))?.[1] ?? null;
    if (!per && !total && !once) per = LABEL.find(([re]) => re.test(head) || re.test(label))?.[1] ?? (MONTHS_COLUMN.test(top) || LATE.test(post) || (!!b.cells && FIRST_OF.test(label)) ? "month" : null);

    const part = partAt(f, a.at);
    // "$6,000 to $8,000 a month": the first has the words of the second, and which it is, is asked.
    const pairs = (x?: Amount, y?: Amount) => !!x && !!y && y.at < s.end && x.at >= s.at && /^\s*(?:to|or|-|–)\s*$/i.test(f.text.slice(x.end, y.at));
    const among = !b.cells && (pairs(a, all[i + 1]) || pairs(all[i - 1], a));
    if (!per && !total && !once && pairs(a, all[i + 1])) per = UNIT[(f.text.slice(all[i + 1].end, s.end).match(AFTER)?.[1] ?? "").toLowerCase()] ?? null;
    // "from $8,500 to $9,500 per month": the second sum has the words of the first.
    const rose = !!all[i - 1] && /\bfrom\s*$/i.test(f.text.slice(Math.max(s.at, all[i - 1].at - 8), all[i - 1].at)) && /^[^$€£.;]{0,40}\bto\s*(?:US)?$/i.test(f.text.slice(all[i - 1].end, a.at));
    // "The monthly fee goes from $6,500 to $7,150": the words before the first are about both.
    if (rose && !per && !total && !once) per = BEFORE.find(([re]) => re.test(f.text.slice(s.at, all[i - 1].at)))?.[1] ?? null;
    // "The monthly fee is $9,250 in place of $8,000": both are paid as often.
    if (!per && !total && !once && !!all[i - 1] && all[i - 1].at >= s.at && /^\s*(?:instead of|in place of|rather than|up from|down from)\s*$/i.test(pre)) per = out[out.length - 1]?.per ?? null;
    const fee = Math.min(near(zone, at, end, FEE), has(FEE, says) ? 25 : Infinity, rose && has(FEE, whole) ? 25 : Infinity);
    const other = Math.min(near(zone, at, end, OTHER), short(label) && has(OTHER, label) && !b.cells ? 10 : Infinity);
    // "~~$8,000~~ $7,200 a month": struck through.
    const old = OLD_YEAR(f.text.slice(Math.max(b.at, a.at - 40), a.at), f.text) || (/~~\s*$/.test(pre) && /^[^~]{0,20}~~/.test(post)) || /\b(?:was|previously|formerly|up from|down from|instead of)\s*:?\s*$/i.test(f.text.slice(Math.max(from, a.at - 24), a.at)) || /\(\s*(?:was|previously|formerly|up from|down from|instead of)\s*:?\s*$/i.test(f.text.slice(Math.max(s.at, a.at - 24), a.at)) || /\b(?:previous(?:ly)?|prior|former(?:ly)?|old|original(?:ly)?|existing|instead of|in place of|replac(?:es|ing)(?: the)?)\b[^$.;]{0,60}$/i.test(pre) || /\b(?:was|were|had been|up from|down from|rather than)\s*$/i.test(pre) || (!!all[i + 1] && /^[^$€£.;]{0,30}\b(?:is|are|will be|shall be) (?:hereby )?replaced (?:with|by)\b/i.test(post)) || (/\bfrom\s*$/i.test(pre) && !!all[i + 1] && /^[^$€£.;]{0,40}\bto\s*(?:US)?$/i.test(f.text.slice(a.end, all[i + 1].at)));
    // Its own words up to it, and those of the whole sentence when it is the first sum there: "For this work I charge ... ($6,000)".
    const twin = !!all[i - 1] && all[i - 1].cents === a.cents && a.at - all[i - 1].end < 4 && a.at - all[i - 1].end >= 0;
    const lead = b.cells ? pre : f.text.slice(s.at, twin ? all[i - 1].at : a.at);
    const spoken = voice(pre, post) || (a.at - b.at === pre.length && (NAMED.test(pre) || SET_UP.test(pre) || (!per && BLOCK.test(pre)))) || (!!b.cells && /^\W*$/.test(pre) && SET_UP.test(label)) || (!per && SAID_ONCE.test(post) && !has(OTHER, whole)) || (a.at - b.at === pre.length && BEFORE.slice(0, 3).some(([re]) => re.test(pre))) || (a.at - s.at < 3 && FROM_THEN.test(post) && !has(OTHER, whole) && !NEVER.test(whole)) || ((from === s.at || twin) && voice(lead, post)) || (rose && has(FEE, whole)) || each || (!b.cells && !!per && a.at - b.at === pre.length && pre.length < 90 && /[:-]\s*$/.test(pre) && !/[.;$€£]/.test(pre) && /\bmonths?\s+\d/i.test(pre) && !!monthsSaid(pre));
    const priced = part?.part === "price";
    // The line or two above an item in a list of prices: "Extra workshops. Optional."
    const over = priced && !b.cells ? f.blocks.slice(Math.max(0, k - 2), k).filter((x) => !x.cells && x.page === b.page).map((x) => f.text.slice(x.at, x.end)).filter((t) => t.length < 160).join(" ") : "";
    // "My fee is $6,000 a month, capped at 25 hours, plus a commission": what comes after its own clause is something else.
    const stop = post.search(/[,;(]|\s(?:plus|and|with|but)\s/i);
    const clause = plain(spoken && stop >= 0 ? zone.slice(0, end + stop) : zone);
    let role: Role = "loose";
    if (HIRED_AWAY.test(whole) || FOR_EACH.test(post) || NEVER.test(clause) || NEVER.test(says) || PAYS_YOU.test(zone) || (part && NOWHERE.has(part.part) && !/\b(?:my|our|the) (?:monthly |hourly |fixed )?(?:fee|retainer|rate) (?:is|of|will be)\b/i.test(whole)) || a.cents >= 1.5e8) role = "not";
    else if (!spoken && other < fee && other < 60) role = "not";
    else if (old) role = "old";
    else if (EXTRA.test(clause) || EXTRA.test(plain(label)) || NOW_AND_THEN.test(label) || (EXTRA.test(plain(whole).replace(/\bnot (?:to )?exceed(?:ing)?\b/gi, "")) && (per === "hour" || (!!per && all[i + 1]?.at !== undefined && all[i + 1].at > s.end && all[i - 1]?.end !== undefined && all[i - 1].end < s.at))) || /\boptional\b/i.test(over)) role = "extra";
    else if (total && per !== "month" && per !== "hour") role = "total";
    else if (per) role = "fee";
    else if (once || (!b.cells && BLOCK.test(pre))) role = "once";
    else if (fee < Infinity || priced) role = (SPLIT.test(post) || (spoken && !b.cells && SPLIT.test(f.text.slice(a.end, a.end + 40).split(/[.;]\s/)[0]))) && !PART.test(pre) ? "once" : PART.test(zone) ? "part" : "loose";
    const sums = role === "fee" || role === "total" || role === "once";
    const open = isOpen(f, a.at, a.end);
    // "$12,000 a month during the move, then $4,500 a month": something else is paid before it.
    const said = monthsSaid(zone) ?? monthsSaid(label) ?? (b.cells || !/^\W*months?\s+\S/i.test(head) ? null : monthsSaid(head)) ?? spanOf() ?? (!b.cells && /\b(?:then|later|next)\b[^.;:$€£]{0,40}$/i.test(f.text.slice(s.at, a.at)) ? ([0, null] as [number, null]) : null);
    const day = datesIn(zone).find((d) => /\b(?:from|starting|beginning|effective|as of|on|after)\s+(?:the\s+)?(?:\w+day,?\s+)?$/i.test(zone.slice(0, d.at)));
    const grows = /\b(?:increase[sd]?|rise[sn]?|becomes?|changes?|goes? up|new|will be|steps? up|moves? to)\b/i.test(whole);
    // First in its line or its cell, where the file gives its price, or under a line that says so.
    const first = b.cells ? /^\W*$/.test(pre) || PRICE_NAME.test(pre) : a.at - b.at < 3 || (a.at - s.at < 3 && !!label) || (a.at - b.at === pre.length && NAMED.test(pre));
    // How often a sum is paid stands right after it ("$4,250 every two weeks") or names it ("Bi-weekly fee: $4,250").
    // "$5,000, paid on the 1st and 15th of each month" is two sums a month, whatever "each month" says.
    const beat = role === "not" || role === "old" || role === "extra" || (per && !(per === "month" && TWICE.test(post.slice(0, 60).split(/[.;]\s/)[0]) && !/^\W*(?:(?:a|per|each|every)\s+month|monthly|mo\b)/i.test(post))) ? null : [post.slice(0, 60).split(/[.;]\s/)[0], pre.slice(-60), label].map((x) => (PERIOD.test(x) ? `${x} ${f.text.match(/\bpay(?:ment|roll)? (?:period|frequency|schedule|cycle)s?\s*[:|][^\n]{0,60}/i)?.[0] ?? ""}` : x)).map((x) => (TWO_WEEKS.test(x) ? 26 : TWICE.test(x) ? 24 : null)).find(Boolean) ?? null;
    const alone = (first || (pairs(all[i - 1], a) && !!out[out.length - 1]?.alone)) && !ODD_TIMES.test(post) && (pairs(all[i - 1], a) || priced || PRICE_NAME.test(head) || PRICE_NAME.test(label) || (!b.cells && NAMED.test(pre)));
    out.push({
      ...a,
      per,
      role,
      // Nobody is paid "$5 a month": a sum that small is something else.
      strong: sums && !a.odd && !a.bare && a.cents >= (per === "hour" ? 1_000 : 10_000) && !open && !onlyIf(f, a.at) && !OR_ELSE.test(f.text.slice(a.end, s.end)) && (!among || rose) && !(b.cells ? DOUBT.test(plain(zone)) || NOT_THEIRS.test(label) : DOUBT.test(plain(whole).replace(/\((?:was|previously|formerly)\b[^)]*\)/gi, " ")) || LISTED.test(whole)) && (spoken || (alone && (!!per || once || total))),
      label: [label, head].map((x) => x.trim()).find(Boolean) ?? "",
      ...(per && /\b(?:estimated?|approx(?:imately)?|roughly|around|averag\w+|works out)\b[^$]{0,30}$/i.test(pre) ? { about: true as const } : {}),
      ...(open ? { open: true as const } : {}),
      ...(role === "once" && (besides || OWN.test(zone) || OWN.test(says)) ? { own: true as const } : {}),
      ...(alone ? { alone: true as const } : {}),
      ...(beat ? { often: beat as 24 | 26, per: null } : {}),
      ...(!per && (beat || ODD_TIMES.test(post) || /\b(?:every|each)\s+(?:other|two|three|four|six|\d+)\s+(?:weeks?|months?)\s*\($/i.test(pre)) ? { times: true as const } : {}),
      ...(!b.cells && b.end - b.at - (a.end - a.at) < 12 ? { lone: true as const } : {}),
      ...(said ? { months: said } : {}),
      ...(day && grows ? { from: day } : {}),
      ...(BEST.test(whole) || BEST.test(says) || BEST.test(over) ? { best: true as const } : {}),
    });
  });
  // "$6,000 a month for the first three months and $8,500 a month after that": the second goes on from the first.
  out.forEach((p, i) => {
    const was = out[i - 1];
    if (!was?.strong || p.strong || p.bare || p.role !== "fee" || was.role !== "fee" || p.per !== was.per || p.open || p.odd) return;
    const s = sentenceAt(f, p.at);
    if (was.at >= s.at && !blockAt(f, p.at)?.cells && !DOUBT.test(f.text.slice(s.at, s.end)) && !onlyIf(f, p.at)) p.strong = true;
  });
  // "1 to 3 | ... | $13,500 a month" over "4 to 9 | ... | $5,500 a month": one table's rows, month after month, so what holds for one holds for the other.
  out.forEach((p, i) => {
    for (const q of [out[i - 1], out[i + 1]]) {
      if (!q?.strong || p.strong || p.role !== "fee" || q.role !== "fee" || p.per !== "month" || q.per !== "month" || !p.months || !q.months || p.open || p.odd || p.bare || onlyIf(f, p.at)) continue;
      const [a, b] = [p, q].map((x) => f.blocks.findIndex((y) => x.at >= y.at && x.at < y.end));
      if (Math.abs(a - b) !== 1 || !f.blocks[a].cells || f.blocks[a].cells!.length !== f.blocks[b].cells?.length || DOUBT.test(f.text.slice(f.blocks[a].at, f.blocks[a].end))) continue;
      const [first, next] = a < b ? [p, q] : [q, p];
      if (first.months![1] && next.months![0] === first.months![1] + 1) p.strong = true;
    }
  });
  // "Months 1-3: $90/hr = $2,700 a month": both are for those months, and the month's sum is what they pay.
  out.forEach((p, i) => {
    const q = out[i - 1];
    if (!q?.months || q.cents >= p.cents || !/^[^.;:\n$]{0,16}=\s*$/.test(f.text.slice(q.end, p.at))) return;
    p.months ??= q.months;
    if (q.per === "hour" && p.per === "month" && q.role === "fee" && p.role === "fee" && q.strong) (p.strong = true), (q.strong = false);
  });
  // "Month 1: $3,100" over "From month 2: $2,700 per month": what the first month costs.
  for (const p of out.filter((x) => !x.per && x.months?.[0] === 1 && x.months[1] === 1 && !x.open && !x.odd && !x.bare && (x.role === "loose" || x.role === "once") && x.cents >= 10_000)) {
    if (!out.some((q) => q.at > p.at && q.per === "month" && (q.role === "fee" || q.role === "extra") && q.months?.[0] === 2)) continue;
    const s = sentenceAt(f, p.at);
    const pre = f.text.slice(blockAt(f, p.at)!.at, p.at);
    if (/\b(?:one-?\s?time|one-?\s?off|set-?up)\b/i.test(f.text.slice(s.at, s.end))) continue;
    delete p.own;
    (p.per = "month"), (p.role = "fee"), (p.strong = /^\W*month\s+\S+[^$€£.;]{0,90}[:-]\s*$/i.test(pre) && !DOUBT.test(plain(f.text.slice(s.at, s.end))) && !onlyIf(f, p.at));
  }
  // "The price is $27,500. You pay $9,500 when we begin, $9,000 at week five and $9,000 at the end": the parts say what the whole is.
  for (const whole of out.filter((p) => p.role === "loose" && !p.per && !p.open && !p.odd && !p.bare)) {
    const others = out.filter((p) => p !== whole && !p.per && p.cents < whole.cents && ["loose", "part", "once"].includes(p.role));
    if (others.length > 1 && others.reduce((n, p) => n + p.cents, 0) === whole.cents) (whole.role = "total"), (whole.strong = true);
  }
  // The parts of a price that add up to it: "$60,000 in three parts of $20,000".
  for (const whole of out.filter((p) => (p.role === "once" || p.role === "total") && !p.per)) {
    const others = out.filter((p) => p !== whole && !p.per && p.cents < whole.cents && ["loose", "part", "once", "total"].includes(p.role));
    const sum = others.reduce((n, p) => n + p.cents, 0);
    // A table of payments: "Signed | $15,000", "Halfway | $10,000", "Done | $10,000".
    const table = tableOf(f, others, whole);
    const parts = table ?? (others.length > 1 && sum === whole.cents) ? table ?? others : others.filter((p) => { const s = sentenceAt(f, p.at); return PART.test(f.text.slice(s.at, s.end)) && whole.cents % p.cents === 0; });
    for (const p of parts) (p.role = "part"), (p.strong = false);
  }
  // "HR lead | $4,500", "Recruiting | $950", "Total | $5,450", each month.
  for (const whole of out.filter((p) => p.role === "fee" && p.per === "month" && TOTAL.test(p.label)))
    for (const p of tableOf(f, out.filter((x) => x !== whole && x.per === "month" && x.role === "fee"), whole) ?? []) (p.role = "part"), (p.strong = false);
  // "Finance leadership $6,000 per month", "Board reporting $2,500 per month", "Total monthly fee $8,500", each on its line.
  for (const whole of out.filter((p) => p.role === "fee" && p.per === "month" && p.strong && /\btotal monthly\b|\bmonthly total\b/i.test(f.text.slice(blockAt(f, p.at)?.at ?? p.at, p.at)))) {
    const parts = out.filter((p) => p !== whole && p.role === "fee" && p.per === "month" && p.at < whole.at);
    if (parts.length > 1 && parts.reduce((n, p) => n + p.cents, 0) === whole.cents) for (const p of parts) (p.role = "part"), (p.strong = false);
  }
  // "$1,400 a day. I expect 30 days, so $42,000": the rate and the days come to it.
  for (const t of out.filter((p) => !p.per && !p.open && !p.odd && ["loose", "total", "not"].includes(p.role))) {
    const s = sentenceAt(f, t.at);
    const near = f.text.slice(s.at, t.at);
    for (const r of out.filter((p) => p.strong && (p.per === "day" || p.per === "week"))) {
      const n = near.match(new RegExp(`(?<![\\d.,$])(${N})\\s+(?:${r.per}s)\\b`, "i"));
      if (n && num(n[1]) > 1 && num(n[1]) * r.cents === t.cents) (t.role = "total"), (t.strong = true);
    }
  }
  // "Eight hours a month at $300 an hour, so $2,400 a month".
  for (const m of out.filter((p) => p.role === "fee" && p.per === "month" && !p.open && !p.odd && !p.strong)) {
    const s = sentenceAt(f, m.at);
    const h = out.find((p) => p.per === "hour" && p.strong && p.at >= s.at && p.at < s.end);
    const hours = f.text.slice(s.at, s.end).match(new RegExp(`(?<![\\d.,$])(${N})\\s+hours\\b`, "i"));
    if (h && hours && h.cents * num(hours[1]) === m.cents) m.strong = true;
  }
  // "$96,000 a year, in twelve monthly payments of $8,000".
  for (const m of out.filter((p) => p.role === "fee" && p.per === "month" && !p.open && !p.odd && !p.about && !p.strong)) if (out.some((y) => y.strong && y.per === "year" && y.cents === m.cents * 12)) m.strong = true;
  // "$15,000 a month. 5 months. $75,000 in total": the sums say it themselves.
  const long = new Set([...spansIn(f.text).map(monthsOf), ...[...f.text.matchAll(new RegExp(`(?<![\\d.,$])(${N})\\s+(?:equal\\s+)?monthly\\s+(?:payments|installments|instalments)\\b`, "gi"))].map((m) => num(m[1]))].filter((n): n is number => !!n && n > 1));
  for (const t of out.filter((p) => p.role === "total" && !p.open && !p.odd))
    for (const m of out.filter((p) => p.role === "fee" && p.per === "month" && !p.open && !p.odd && !p.about)) if (long.has(t.cents / m.cents)) t.strong = m.strong = true;
  kept.set(f, out);
  return out;
}

/** "Interviews | $900 | Upfront", "Handbook | $1,700 | June 4": rows that each say when they are paid, with no line for the whole. Their sum is worked out here, so it is only ever offered. */
export function rowsPaid(f: FileText): Price | null {
  const rows = pricesIn(f).flatMap((p) => {
    const b = blockAt(f, p.at);
    if (!b?.cells || p.per || p.open || p.odd || !["loose", "once", "part"].includes(p.role)) return [];
    const says = b.cells.map((c) => f.text.slice(c.at, c.end)).some((t) => /^\W*(?:up-?\s?front|on signing|at (?:the )?(?:start|kick-?off)|kick-?off|on (?:completion|delivery))\W*$/i.test(t) || (t.trim().length < 24 && datesIn(t).length === 1 && !amountsIn(t).length));
    return says ? [{ p, k: f.blocks.indexOf(b), n: b.cells.length }] : [];
  });
  if (rows.length < 2 || new Set(rows.map((r) => r.k)).size !== rows.length || rows.some((r, i) => i > 0 && (r.k !== rows[i - 1].k + 1 || r.n !== rows[i - 1].n || r.p.cur !== rows[0].p.cur))) return null;
  const [a, z] = [rows[0].p, rows[rows.length - 1].p];
  return { ...a, cents: rows.reduce((n, r) => n + r.p.cents, 0), end: z.end, role: "total", strong: false, label: "" };
}

/* ---------- a raise, in percent ---------- */

const RISE = /\b(?:increas\w*|rises?|raised?|go(?:es)? up|adjusts?|adjusted|escalat\w*|uplift\w*|steps? up)\b[^.;\n%]{0,60}?(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s?(?:%|percent\b)|(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s?(?:%|percent)\s+(?:annual\s+|yearly\s+|price\s+|fee\s+)*(?:increase|raise|rise|uplift|escalat\w*|adjustment)\b/gi;
/** "The fee goes up by 5% on January 1, 2028", "rises by 3% each year". What may go up, or by up to so much, is not settled. */
export function raiseIn(f: FileText): { percent: number; on?: Written; yearly?: true; at: number; end: number } | null {
  const got = [...f.text.matchAll(RISE)].flatMap((m) => {
    const b = blockAt(f, m.index);
    const s = sentenceAt(f, m.index);
    const t = f.text.slice(s.at, s.end);
    // "The retainer is $6,000 a month. It goes up by 5%", and "Annual increase: 3%".
    const of = /^\W*(?:it|this|that|which)\b/i.test(t) ? f.text.slice(Math.max(b?.at ?? 0, s.at - 160), s.end) : t.length < 50 && /\b(?:annual|yearly)\b/i.test(t) ? `${t} fee` : t;
    if (!b || b.order || NOWHERE.has(partAt(f, m.index)?.part ?? "") || !/\b(?:fees?|retainers?|rates?|prices?|pricing)\b/i.test(of) || /\b(?:up to|not (?:to )?exceed|(?:no|not) more than|max\w*|may|can|could|might|cap(?:ped)?|if|revenue|sales|leads|conver\w*|win rate|close rate|open rate|late|interest|overdue|unpaid)\b/i.test(t.replace(/\bMay\b/g, ""))) return [];
    const on = datesIn(t).find((d) => d.y !== undefined && !d.odd && /\b(?:on|from|starting|beginning|effective|as of|in)\s+(?:the\s+)?(?:\w+day,?\s+)?$/i.test(t.slice(0, d.at)));
    const yearly = /\b(?:each|every|per|a|after (?:the first|one|a|1)) (?:contract |calendar )?(?:year|anniversary|renewal)\b|\bannual(?:ly)?\b|\byearly\b|\b(?:on|at|upon) (?:the |any |its )?(?:first |one[- ]year )?(?:anniversary|renewal)\b|\bafter (?:the first )?(?:twelve|12)(?: \(12\))? months\b/i.test(t);
    return on || yearly ? [{ percent: Number(m[1] ?? m[2]), ...(on ? { on } : { yearly: true as const }), at: m.index, end: m.index + m[0].length }] : [];
  });
  return got.length && got.every((r) => r.percent === got[0].percent && r.percent > 0) ? got[0] : null;
}

/* ---------- a share of revenue ---------- */

const PCT = /(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)\s?(?:%|percent\b)/gi;
/** What a share is a share of. */
const OF = /^\s*(?:\)\s*)?(?:success fee|commission|fee|bonus|share)?\s*(?:of|on|from)\s+(?:the\s+|all\s+|any\s+|net\s+|gross\s+|total\s+|first[- ]year\s+|collected\s+|new\s+|closed\s+)*(?:revenues?|sales|receipts|collections?|bookings?|arr|mrr|contract value|deals?|amounts?|fees? (?:collected|received)|new (?:business|accounts?)|closed[- ]won|profits?)\b/i;
/** And that it is the member's: added to the fee, or paid to them. Right before the number. */
const EARNED = new RegExp(`\\b(?:plus|and|in addition,?|on top,?)\\s*$|\\b(?:success fee|commission|bonus|revenue share|share|fee)s?\\s*(?:of|:|is|equal to|at)?\\s*$|\\b(?:pays?|paid|receives?|earns?|gets?|takes?|owes?|charges?)\\s+(?:(?:the\\s+)?(?:${US}|me|us|you|[\\p{Lu}][\\p{L}.&' ]{1,40}?)\\s+)?(?:an?\\s+)?(?:(?:additional|further|extra)\\s+)?$`, "iu");
export interface Share {
  pct: number;
  at: number;
  end: number;
  /** From the number on: "10% of new revenue collected". */
  words: string;
  open?: true;
}
/** "10% of the revenue collected from deals the consultant closes": a share on top of the fee. Never counted, only shown. */
export function sharesIn(f: FileText): Share[] {
  const out: Share[] = [];
  for (const m of f.text.matchAll(PCT)) {
    const b = blockAt(f, m.index);
    if (!b || b.order || Number(m[1]) > 50) continue;
    const part = partAt(f, m.index)?.part;
    if (part && NOWHERE.has(part) && part !== "out") continue;
    const s = sentenceAt(f, m.index);
    const whole = f.text.slice(s.at, s.end);
    const end = m.index + m[0].length;
    if (!OF.test(f.text.slice(end, s.end)) || !EARNED.test(f.text.slice(s.at, m.index))) continue;
    if (/\b(?:goal|target|grow|increase|improve|late|interest|penalt|budget|wants?)\w*\b/i.test(whole)) continue;
    out.push({ pct: Number(m[1]), at: m.index, end: s.end, words: f.raw.slice(m.index, s.end).trim(), ...(isOpen(f, m.index, end) ? { open: true as const } : {}) });
  }
  return out;
}
/** "A bonus when the launch goes well": something on top, with no share of anything said. Only ever asked about. */
export function bonusIn(f: FileText): { at: number; end: number; words: string } | null {
  for (const m of f.text.matchAll(/\b(?:(?:success|performance)(?:[- ]based)?\s+(?:bonus(?:es)?|fees?)|split\s+between\s+(?:the\s+)?(?:(?:contractor|consultant)\s+and\s+(?:the\s+)?(?:company|client|customer)|(?:company|client|customer)\s+and\s+(?:the\s+)?(?:contractor|consultant))|bonus\s+structure|(?:receives?|earns?|(?:is|be|are)\s+(?:paid|eligible\s+for|entitled\s+to)|plus|pays?(?:\s+(?:me|us|the\s+(?:consultant|contractor)))?)\s+(?:an?\s+)?(?:[a-z-]+\s+)?(?:commissions?|bonus(?:es)?|success\s+fee))\b/gi)) {
    const b = blockAt(f, m.index);
    if (!b || b.order || NOWHERE.has(partAt(f, m.index)?.part ?? "")) continue;
    const s = sentenceAt(f, m.index);
    const whole = f.text.slice(s.at, s.end);
    // "Design the bonus structure for the sales team" is the work.
    if (/\b(?:no|not|without)\b[^.;]{0,30}$/i.test(f.text.slice(s.at, m.index)) || /\b(?:design\w*|build\w*|review\w*|audit\w*|plan\w*|creat\w*|develop\w*|rework\w*|reps?|sales team|employees?|sellers?|staff)\b/i.test(whole)) continue;
    const from = m.index + (m[0].match(/^(?:(?:receives?|earns?|is|be|are|paid|eligible|entitled|plus|pays?|me|us|the|consultant|contractor|for|to|an?)\s+)+/i)?.[0].length ?? 0);
    return { at: m.index, end: m.index + m[0].length, words: f.raw.slice(/^split/i.test(m[0]) ? s.at : from, s.end).trim() };
  }
  return null;
}
