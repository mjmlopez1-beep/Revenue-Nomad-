/**
 * What of a member's own words can go to their next client. A name is easy to blank; a fact about the
 * old client ("nine people hold the renewals") is not, and it would be wrong about the next one. So each
 * sentence is weighed on its own: names, amounts and dates become blanks, and a sentence that is about
 * the old client, or names someone Merlin can't place, comes out whole and is shown to the member, who
 * can put it back with one tap. When it is not sure, it comes out. Pure.
 */
import { inTime, words } from "./doc";
import { CASH, IN_WORDS, MONEY, MONEY_SAID, type Part } from "./kinds";
import { escName, everyday, plainRole, seated, type ClientNames, type Where } from "./names";
import type { PriceRead } from "./price";
import { isCamel, isThing } from "./vocab";

/** Why a line came out. */
export type Why = "name" | "fact" | "talk" | "quote";
export interface Gone {
  /** Which line of the part's words it stood before. */
  at: number;
  /** Its words, with names Merlin could not place written "[name]". */
  text: string;
  /** Those names, in order: for the member's own screen only, never saved. */
  names: string[];
  why: Why;
  /** It names the old client's own people: it never goes back. */
  theirs?: true;
  /** The old client's name is still in it: the member sees the line, and it never goes back. */
  told?: true;
  /** What one of the amounts buys, when nobody knows yet whether the client picks one of them. */
  pack?: true;
  /** Its mark, when it was an item of a list ("- "). */
  mark?: string;
  /** How many sentences of its line stay and stood before it. Absent: nothing of its line stays. */
  s?: number;
}
export interface Tally {
  prices: Set<string>;
  dates: Set<string>;
  contacts: Set<string>;
  notes: number;
}
export const tally = (): Tally => ({ prices: new Set(), dates: new Set(), contacts: new Set(), notes: 0 });

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan\\.?|Feb\\.?|Mar\\.?|Apr\\.?|Jun\\.?|Jul\\.?|Aug\\.?|Sept?\\.?|Oct\\.?|Nov\\.?|Dec\\.?";
const DAY = "(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\\s+)?";
const D = "\\d{1,2}(?:st|nd|rd|th)?(?!\\d)";
const Y = "(?:19|20)\\d{2}";
const ONE = `(?:${DAY}(?:${MONTHS})\\s+${D}(?!\\s?(?:%|hours|days|weeks|people))(?:,?\\s+${Y})?|${DAY}${D}\\s+(?:of\\s+)?(?:${MONTHS})(?![a-z])(?:,?\\s+${Y})?|(?:${MONTHS}),?\\s+(?:of\\s+)?${Y}|\\d{1,2}/\\d{1,2}/\\d{2,4}|${Y}-\\d{2}-\\d{2}|(?:Q[1-4]|(?:first|second|third|fourth|last)\\s+(?:quarter|half))(?:\\s+(?:of\\s+)?(?:${Y}|'\\d{2}|(?:FY|fiscal(?: year)?)\\s?'?\\d{2,4}))|(?:FY|fiscal year|school year|calendar year)\\s?'?\\d{2,4}(?:\\s?[-–/]\\s?\\d{2,4})?)`;
const RANGE = "(?:\\s*(?:[-–—]|to|through|until|and|or)\\s*)";
/** A whole date, or two with "to" between them, the first of which may be only a month ("August to September 2026"). */
const DATE = new RegExp(`\\b(?:(?:${MONTHS})${RANGE})?${ONE}(?:\\s*,\\s*\\d{1,2}(?![\\d,.%/]\\d|\\d|\\s*(?:days|hours|weeks|months|people)))*(?:\\s*(?:[-–—]|to|through|and|or)\\s*(?:${ONE}|${D}(?![\\d%/]|[.,]\\d|\\s*(?:days|hours|weeks|months|minutes|percent|people)))(?:,?\\s+${Y})?)?`, "g");
/** A month alone, where the words around it say it is one. */
const BARE = new RegExp(`\\b((?:[Bb]y|[Ii]n|[Bb]efore|[Aa]fter|[Uu]ntil|[Tt]ill|[Ss]ince|[Ff]rom|[Tt]hrough|[Dd]uring|[Ee]arly|[Mm]id|[Ll]ate|[Kk]eep|[Hh]old(?:ing)?|[Aa]ll(?: of)?|[Mm]ost of|[Bb]ook|[Ee]very|[Nn]ext|[Ll]ast|[Tt]his|(?:[Tt]he )?(?:[Ee]nd|[Ss]tart|[Mm]iddle|[Bb]eginning|[Cc]lose) of|[Ss]tarting|[Ff]or)[ -])((?:early |mid[ -]|late )?(?:${MONTHS})(?:\\s*(?:,|to|and|or|through|[-–—])\\s*(?:${MONTHS}))*)(?![\\p{L}\\d])`, "gu");
const TWO = new RegExp(`\\b(?:${MONTHS})${RANGE}(?:${MONTHS})\\b`, "g");
/** A month that can be nothing else, in the middle of a sentence or before a colon. */
const LONE = /(?<=[\p{Ll},] )(?:January|February|April|June|July|August|September|October|November|December)(?! \p{Lu}|[\p{L}\d])|^(?:January|February|March|April|May|June|July|August|September|October|November|December)(?=\s*(?::|\||–|—|-\s))/gu;
const HOLIDAY = /\b(?:Labor Day|Memorial Day|Independence Day|Veterans Day|Columbus Day|Presidents?['’]? Day|Martin Luther King(?: Jr\.?)?(?: Day)?|MLK Day|Juneteenth|Thanksgiving(?: Day)?|Christmas(?: Day| Eve)?|New Year['’]?s?(?: Day| Eve)?|Easter|Halloween|Hanukkah|Fourth of July|July Fourth)\b/g;
/** The year a law is known by, "the Harbours Act of 1964": the same for every client. */
const OF_ACT = /\bAct,?(?: of)? $/;
/** What is left of the hour behind a day: "March 9, 4:15", "March 9 at 4:15 p.m.". */
const HOUR_LEFT = /\[date\](?::\d{2}(?!\d))?(?:,?(?: at)? \d{1,2}(?::\d{2}(?=\s?[ap]\.?m\b)|:\d{2}(?!\d)|(?=\s?[ap]\.?m\b)))?(?:\s?[ap](?:m\b|\.m\.?))?/gi;
const YEAR = new RegExp(`(?<![\\d$€£,.#-])${Y}(?!\\d|[,.]\\d|%|\\s*(?:hours|days|people|rows|square))`, "g");
const QUARTER = /\bQ[1-4]\b(?!\s*(?:review|planning|plan|goals|check))/g;
/** Money in words: "nine thousand dollars". */
const SPELLED = new RegExp(`${IN_WORDS}(?:\\s*\\(\\s*\\[amount\\]\\s*\\))?`, "gi");
/** A month written small where nothing else can stand: the whole of a cell, or after a dot ("Month 1 · june"). */
const SMALL_MONTH = /(?<=^|[·|:]\s*)(?:january|february|march|april|may|june|july|august|september|october|november|december)(?=\s*(?:$|[·|:]))/g;
/** The paper's own numbers: "RFP 2026-14", "PO #4471". */
const REFERENCE = /\b(?:RFP|RFQ|RFI|SOW|PO|P\.O\.|contract|project|proposal|account|invoice|bid|reference|ref)\.?\s*(?:no\.?|number|#|id)?\s*:?\s*#?(?=[A-Z\d-]*\d)[A-Z\d]{2,}(?:[-/][A-Z\d]+)*\b(?!\s*(?:days|weeks|months|hours|%))/g;

export const BLANK = /\[(?:client|client contact|amount|date|name|contact|your tool)\]/g;
/** Where a name is something people work in: "Tidy the lists in HarborPost so they fit", "HarborPost for sending". */
const TOOL_IN = /\b(?:(?:in|into|inside|using|via|out of)\s+(?:the\s+|your\s+)?|your\s+)$/i;
/** "From", "to" and "with" stand before people and companies too: only where something is moved or joined is it a tool. */
const TOOL_BY = /\b(?:connect|link|sync|integrat|migrat|mov|import|export|push|pull|switch|port|load|copy|copi|hook|wire|map|build|built|set(?:s|ting)? ?up|runs?|running|track|automat|clean|tid(?:y|i)|enter|record|fix|configur|log)\p{L}*\b[^.;:]*\b(?:on|from|with|to|through|the)\s+$/iu;
const PEOPLE_GET = /\b(?:updates?|notes?|reports?|memos?|emails?|calls?|meetings?|readouts?|letters?|words?|summar(?:y|ies)|briefs?|pages?|lists?|copies|copy|numbers|invoices?)\b[^,;:]*\b(?:to|with|from|on|through)\s+(?:the\s+)?$/i;
/** "To Norwell and the heads of": who else gets it says what the name is. */
const PEOPLE_AFTER = /^\s*(?:,|and|&|or)\s+(?:to\s+)?(?:(?:the|your|their|its|all)\s+)?(?:\p{L}+\s+)?(?:heads?|teams?|boards?|owners?|leaders?|founders?|partners?|people|staff|others?|managers?|directors?|crew|\[client)/iu;
const toolAt = (before: string, after: string) => TOOL_AFTER.test(after) && !PEOPLE_AFTER.test(after) && (TOOL_IN.test(before) || (TOOL_BY.test(before) && !PEOPLE_GET.test(before)));
const TOOL_AFTER = /^(?:\s+(?:for \p{Ll}+ing|accounts?|boards?|sequences?|workflows?|dashboards?|reports?|lists?|records?|forms?|setup|settings|fields?|pipelines?|automations?|integrations?|licen[sc]es?|seats?|so|and|to|by|before|after|each|every|weekly|daily|monthly|or|where|with)\b|[.,;:)]|\s*$)/iu;
const TOOL_WORK = /\b(?:tid(?:y|ied|ying)|clean(?:s|ed|ing)?|sets? up|setting up|setup|build(?:s|ing)?|built|updat(?:e|es|ed|ing)|log(?:s|ged|ging)?|track(?:s|ed|ing)?|sync(?:s|ed|ing)?|connect(?:s|ed|ing)?|configur\p{L}+|migrat\p{L}+|automat\p{L}+|document(?:s|ed|ing)?|organi[sz]\p{L}+|enter(?:s|ed|ing)?|record(?:s|ed|ing)?|export(?:s|ed|ing)?|import(?:s|ed|ing)?|map(?:s|ped|ping)?|sort(?:s|ed|ing)?|label(?:s|ed|ing)?|merg(?:e|es|ed|ing)|fix(?:es|ed|ing)?|reports?|dashboards?|lists?|sequences?|workflows?|fields?|records)\b/iu;

/* ---------- what the file put in [brackets] itself ---------- */

const NOTE = /\bto confirm\b|\bwe (?:assumed?|guessed)\b|^\s*[\p{L} ]{2,24}:\s*(?:confirm|check|ask|to confirm|tbc)\b|^\s*(?:note|take|use|reuse|borrow|grab|pull|same (?:\p{L}+ )?as|like (?:the|we)|todo|to[- ]do|tbd|check|ask|confirm|paste|copy|swap|remember|fix|update|change|delete|remove|see|find|verify|make sure|double[- ]check|is this|do we|should we|not sure|draft|internal)\b|\b(?:check (?:it|this|that|with|against)|to self|my (?:sum|guess|math|estimate)|our guess|ask (?:her|him|them)|do we|are we|should (?:i|we)|\?\?+)\b|\?\s*$/iu;
/** A note that points at another paper: "from the Garden Ledgers SOW", "same as the last one", "attach the exhibit". */
const POINTS = /\b(?:from|in|see|like|as|per|with) (?:the|our|my|last|that|this)\b[^\]]*\b(?:sows?|proposals?|contracts?|agreements?|papers?|decks?|files?|docs?|documents?|templates?|versions?|emails?|threads?|folders?|drive)\b|^\s*(?:attach|put|drop|plug|link|move|keep|cut|leave|fill)\b(?!\s+(?:in\s+)?(?:the\s+)?(?:date|name|amount|price|client)\b)|\bsame (?:\p{L}+ )*as\b/iu;
function ownBlank(inner: string, clean: (s: string) => string | null): string | null {
  const s = inner.trim();
  if (!s || /^[xX✓✔ ]$/.test(s) || /^\d{1,3}$/.test(s)) return `[${inner}]`;
  const t = s.replace(/^(?:insert|enter|add|your|type|fill in|put)\s+(?:the\s+|your\s+|a\s+)?/i, "").replace(/[<>{}_]/g, "").trim();
  if (/^(?:the )?(?:client|customer|company|organi[sz]ation|prospect|account|business)(?:(?:'|’)s)?(?: ?name)?$/i.test(t)) return "[client]";
  if (/^(?:the )?(?:client |customer |company )?(?:contact|name|first name|contact name|contact person|sponsor|recipient|full name)(?: name| here)?$/i.test(t)) return "[client contact]";
  if (/^(?:the )?(?:start |end |kick ?off |signing |today(?:'|’)?s? ?|effective |due )?(?:date|month|day|mm\/dd\/yy(?:yy)?)(?: here)?$/i.test(t)) return "[date]";
  if (/^(?:the )?(?:monthly |total |hourly |dollar |fixed )?(?:amount|price|fee|rate|total|\$\s?[x#_.,\d]*|x+|#+)(?: here)?$/i.test(t)) return "[amount]";
  if (NOTE.test(s) || POINTS.test(s)) return null;
  // It names someone else: "[Same terms as Birchwell's]" was written for the maker's own eyes.
  const said = clean(s);
  if (said === null) return null;
  const kept = said.replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  return /\p{L}{2}/u.test(kept) ? `[${kept}]` : null;
}

/* ---------- what is about the client and no one else ---------- */

const ADVERB = "(?:(?:already|now|still|currently|also|never|only|just|often|usually|always|really|then|both|each|all)\\s+)*";
const OF_THEIRS = "(?:(?:'|’)s?)?(?:\\s+(?:[\\p{L}-]+\\s+)?(?:team|staff|board|owners?|founders?|people|leaders?|customers?|clients?|buyers?|business|company|group|site|brand|product|market|numbers?|books?|offices?|plant|shop|stores?|clinics?|schools?|managers?|directors?|reps?|engineers?))?";
/** Whoever stands behind the client. */
const BEHIND = /\b(?:behind|owns?|owners? of|parent of|backers? of|investors? in|board of)\s+\[client\]/i;
/** "Both labs": the client has two. Both parties, both sides and both copies are the paper's own. */
const BOTH = /\bboth\s+(?:of\s+)?(?:the\s+|your\s+|their\s+)?(?!parties|sides|copies|cases|ways|ends|halves|options|times|phases|documents|agreements|reports|calls|days|weeks|months)[\p{Ll}-]+s\b/iu;
/** Said of the client: "[client] sells", "[client]'s team has grown". Not what they are asked to do. */
const TELLS = new RegExp(`\\[client\\]${OF_THEIRS}\\s+${ADVERB}(?:has|have|had|is|are|was|were|sells?|sold|makes?|made|runs|ran|grew|grown|grows|serves?|served|built|started|began|wants?|wanted|lost|loses?|hired|uses?|used|opened|employs?|operates?|spends?|spent|won|raised|moved|plans|hopes?|believes?|expects?|relies|relied|faces?|faced|knows?|feels?|sees?|saw|found|doubled|tripled|added|adds|came|comes|went|goes|lives?|sits?|looks?|likes?|prefers?|insists?|asks?|asked|says?|said|told|does(?:n(?:'|’)t)?|did(?:n(?:'|’)t)?|cannot|can(?:'|’)t|closed|closes|earns?|earned|misses|missed|depends|needs? (?!to\\b)|keeps? (?:one|two|three|its own books|a))\\b`, "iu");
const DUTY = new RegExp(`\\[client\\]${OF_THEIRS}\\s+(?:is|are|has|have)\\s+(?:not\\s+)?(?:responsible|the (?:sole )?owner|entitled|able to|free to|welcome|bound|required|expected|to\\b|the right|access|\\d+ (?:business |working )?days|until|no obligation|sole|liable|in charge)`, "iu");
/** "See page 9 for the list": a page of the old paper. */
const OLD_PAGE = /\b(?:on|see|at|to) (?:the )?(?:page|slide|p\.) ?\d{1,3}\b/i;
/** "Once [client] has approved it": what has to happen first, for any client. */
const ONCE_THEY = /\b(?:once|after|when|if|until|unless|that) (?:the )?\[client(?: contact)?\] (?:has |have )?(?:approv\w+|agree[sd]?|signs?|signed|confirms?|confirmed|accepts?|accepted|pays?|paid|asks?|asked|requests?|requested|says? (?:yes|so))\b/i;
const PERSON_TELLS = /\[client contact\](?:(?:'|’)s?)?\s+(?:(?:already|now|still|currently|also|never|only|just)\s+)*(?:says?|said|told|asked|likes?|liked|began|started|blocked|wants?|wanted|hopes?|plans?|thinks?|thought|spends?|spent|does|did|answers|answered|needs? (?!to\b)|is|was|has|had|feels?|believes?|knows?|runs?|ran|built|took|takes|went|goes|came|could|would like|found|carries|carried|works|worked|sees?|saw|mentioned|described|promised|expects?)\b/i;
const PERSON_DUTY = /\[client contact\]\s+(?:is|has)\s+(?:my|our|the|your)\b[^.]{0,40}\b(?:contact|sponsor|lead|owner|point|say|call|decision)|\[client contact\]\s+(?:has|is) (?:access|to\b|the final)/i;
/** Something said between them. */
const TALK = /\b(?:note|letter|e-?mail|paper|page|list|sheet|summary) (?:that )?(?:I|we) (?:left|sent|gave|showed|handed|shared|wrote)\b|\bas you (?:said|told|mentioned|asked|put it|know|shared|described|noted)\b|\byou(?:(?:'|’)ve| have)? (?:told|said|mentioned|asked|shared|described|showed|sent|gave|walked) (?:me|us|that|on|in|about)\b|\bwhen we (?:spoke|talked|met|first)\b|\bwe (?:talked|spoke|met|discussed)\b(?! (?:every|each|once|weekly))|\b(?:from|after|on|in|during) (?:our|the|that|your) (?:first |last |two |recent |earlier |\p{L}+ )?(?:calls?|conversations?|visits?|chats?)\b(?![^.]*(?:\bwill\b|(?:'|’)ll\b))/iu;
const NOW = /\b(?:today|currently|right now|these days|at the moment|so far|last (?:year|quarter|month|week|spring|summer|fall|autumn|winter)|this (?:year|spring|summer|fall|autumn|winter)|(?:in|over) the (?:past|last) (?:year|quarter|month|few))\b/i;
/** "Your last two closes slipped by a week": told of the client, in the past. What a member promises is not. */
const PAST = "slipped|slid|lost|left|quit|resigned|missed|failed|fell|dropped|sank|shrank|stalled|stopped|ended|closed|opened|grew|rose|climbed|jumped|doubled|tripled|halved|hired|fired|bought|sold|raised|spent|paid|won|launched|started|began|built|moved|merged|switched|changed|came|went|ran|took|made|gave|got|had|was|were|did|told|asked|said|wanted|tried|cost|broke|churned|cancell?ed|walked|arrived|landed";
const YOURS_PAST = new RegExp(`^(?:and |but |so |because |since )?(?:(?:${"one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,3}|some|many|most|half|all|both|none"}) of )?(?:your|the last (?:two|three|four|five|few|\\d{1,2}))(?: (?!(?:what|where|when|how|who|why|that|which|than|it|we|i|you|they|as|if|before|after|until|once|calls?|sessions?|days?|weeks?|months?|invoices?|payments?|reports?|notes?|drafts?|pages?|cop(?:y|ies))\\b)[\\p{L}\\d'’-]+){1,4}? (?:${PAST})\\b(?! (?:to|for you)\\b)`, "iu");
const THEM = /\b(?:you|your|yours|they|their|the team|the company|owners?)\b|\[client/i;
const SHE = /\b(?:she|he|her|hers|his|him|herself|himself)\b/i;
/** "I bring an accountant when it helps, and you can turn her down": someone brought up in the same breath, not the client's own. */
const ANYONE = /\b(?:an?|another|any|each|every|whoever|some|the next|the new|the right) (?:[\p{L}-]+ ){0,3}?(?:colleague|person|one|leader|manager|hire|candidate|rep|head|director|friend|stand-?in|replacement|partner|successor|someone)\b[^.]*\b(?:she|he|hers?|his|him|herself|himself)\b|\b(?:someone|somebody|anyone|anybody|whoever)\b[^.]*\b(?:she|he|hers?|his|him|herself|himself)\b/iu;
const QUOTE = /[“"][^”"\n]{24,}[”"]/;
const NUM = "(?:\\d[\\d,]*(?:\\.\\d+)?|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?(?:\\s+(?:hundred|thousand|million|dozen))?";
/** A number after one of these is its place in a row, not a count: "Workstream 7 - Sales kit". */
const PLACED = /\b(?:workstreams?|phases?|steps?|parts?|weeks?|months?|days?|stages?|sprints?|tracks?|options?|exhibits?|appendix|schedules?|sections?|levels?|tiers?|pillars?|milestones?|quarters?|years?|goals?|priority|no\.?|number|grades?|rooms?|version|articles?|clauses?|pages?|slides?|modules?|items?|jobs?|tasks?)\s*$/i;
/** Where a client works: "each lab" says it has several. */
const PREMISES = /^(?:lab|store|shop|site|location|branch|plant|facility|facilities|campus|school|restaurant|hotel|warehouse|clinic|center|centre|region|territory|territories|route|showroom|studio|depot|yard|building)(?:s|es)?$/i;
const EACH = /\b(?:each|every|all|any|across|between|other) (?:of )?(?:the |your |our |their )?(?:\p{Ll}+ )?(\p{Ll}{3,})\b/giu;
/** "The two payroll systems": a count of what is already there. */
const THE_TWO = /\bthe (?:two|three|four|five|six|seven|eight|nine|ten|\d{1,3}) ((?:\p{Ll}[\p{L}'’-]*\s*){1,3})/giu;
/** What the client means to do: "the clinics you plan to buy". */
const PLANS = /\b(?:you|they|the (?:team|owners?|company|founders?|board)|\[client(?: contact)?\])(?:(?:'|’)re| are| is)? (?:about|plan(?:s|ning)?|hop(?:e|es|ing)|want(?:s|ing)?|aim(?:s|ing)?|intend(?:s|ing)?|mean(?:s|ing)?|expect(?:s|ing)?|going|looking) to (?:buy|open|add|hire|launch|sell|close|move|raise|merge|double|grow|enter|expand|build|leave|exit|acquire|go public)\b/iu;
/** What a proposal counts of its own: time, meetings, pages. Any other count is the client's ("31 desks"). */
const OWN_UNIT = /^(?:hours?|hrs?|days?|weeks?|months?|minutes?|mins?|years?|quarters?|times?|calls?|meetings?|sessions?|pages?|reports?|reviews?|rounds?|drafts?|steps?|phases?|stages?|parts?|workshops?|interviews?|visits?|emails?|updates?|slides?|points?|options?|things?|goals?|jobs?|priority|priorities|metrics?|numbers?|templates?|check-?ins?|sprints?|questions?|answers?|decisions?|ideas?|tests?|lists?|plans?|playbooks?|dashboards?|scorecards?|documents?|items?|lines?|words?|sides?|people|person|owners?|leaders?|topics?|areas?|rules?|signatures?|signals?|measures?|checks?|columns?|tabs?|charts?|colou?rs?|buckets?|themes?|habits?|versions?|scenarios?|models?|memos?|briefs?|messages?|copies|business|working|calendar|half|full|am|pm|a\.m|p\.m|percent|%|x|or|and|to|on|for|in|at|of|after|before|if)$/i;
const SMALL = /^(?:one|two|three|1|2|3)$/i;
/** How many the member picks to look at, before the number: "Read the last ten invoices", "We interview 15 customers". */
const PICKED = /\b(?:read|reviews?|interviews?|calls?|surveys?|visits?|samples?|checks?|audits?|pulls?|tests?|scores?|ranks?|watch|(?:read|review|interview|call|survey|visit|sampl|check|audit|pull|test|scor|rank|watch)ing|(?:talk|speak|sit|look|listen|go)(?:s|es|ing|ting)? (?:to|with|at|through))\b(?:[^.;:,]{0,32}\b(?:last|latest|top|biggest|largest|newest|oldest|most recent|worst|best)|(?:\s+(?:with|of|about|around|up to|at least|some|roughly))*)\s+$/i;
/** What stands after the thing that is counted: "four shops in scope". */
const LINK = /^(?:or|and|to|on|for|in|at|of|after|before|if|with|across|from|by|per|that|who|which)$/i;
const FOLK = /^(?:staff|headcount|ftes?|employees?|personnel|workers|clinicians|volunteers|contractors)$/i;
const ODDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|\d+) (?:in|out of|of every) (?:every )?(?:two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|\d+|a hundred|100)\b/i;
const PCT = /\d(?:[\d.,]*)\s?(?:%|percent\b)/i;
/** Words of trade that are plain words too. */
const PLAIN_TOO = /^(?:mine|saw|watch|stable|produce|spice|crop|stitch|dock|patient|motor|crew|board|lab|class|classroom|store|lease|scale|school|home|car|bus|corn|salt|metal|glass|animal|child|dinner|lunch|coffee|breakfast|library|kitchen|office)$/i;

/** A count of something only the client has. */
function countsTheirs(s: string): boolean {
  if (PART_OF.test(s) || FROM_TO.test(s)) return true;
  for (const m of s.matchAll(RANGE_OF)) {
    const after = words(m[1]);
    if (!PLACED.test(s.slice(0, m.index)) && !after.some((w) => OWN_UNIT.test(w)) && /\p{L}{2,}[^s]s$/u.test(after[0] ?? "")) return true;
  }
  for (const m of s.matchAll(EACH)) if ((PREMISES.test(m[1]) && !(/^hotels?$/i.test(m[1]) && /\b(?:travel|cancel|book|nights?|expenses?|flights?|trains?|I)\b/.test(s))) || (isThing(m[1]) && !/^hotels?$/i.test(m[1]) && !PLAIN_TOO.test(m[1].replace(/s$/, "")))) return true;
  for (const m of s.matchAll(THE_TWO)) {
    const after = words(m[1]).map((w) => w.replace(/['’]s?$/, ""));
    if (!after.some((w) => OWN_UNIT.test(w)) && after.some((w) => /\p{L}{2,}[^s]s$/u.test(w))) return true;
  }
  for (const m of s.matchAll(new RegExp(`(?<![\\p{L}\\d$€£#./-])(${NUM})(?:\\s+|-)((?:\\p{L}[\\p{L}'’-]*\\s*){1,3})`, "giu"))) {
    if (PLACED.test(s.slice(0, m.index)) || PICKED.test(s.slice(0, m.index))) continue;
    const all = words(m[2]).map((w) => w.replace(/['’]s?$/, "").replace(/[^\p{L}\d-]/gu, ""));
    const link = all.findIndex((w) => LINK.test(w));
    const after = link > 0 ? all.slice(0, link) : all;
    if (after.some((w) => FOLK.test(w))) return true;
    if (after.some((w, i) => i < 3 && OWN_UNIT.test(w))) continue;
    const things = after.find((w) => isThing(w) || /\p{L}{3,}s$/u.test(w));
    if (!things || /(?:ss|us|is)$/.test(things)) continue;
    if (SMALL.test(m[1]) && !isThing(things)) continue;
    return true;
  }
  return false;
}

/** What the rules make of one line: what is left of it, or why it came out. */
export type Weighed = { text: string; /** Its words as they were, when one blank stands for nearly all of them: listed as out. */ was?: string } | { gone: Omit<Gone, "at"> };
/**
 * Someone who has read the whole file says first what becomes of a line (second.ts): what is left of it, why it comes out, or null when
 * nothing of it stands there. Undefined: they can't say, and the rules decide. `as` is for a line that is weighed in its own way (a rule
 * on paying keeps its amounts).
 */
export type Look = (raw: string, kind: "title" | "head" | "row" | "line", where: Where, count: Tally, as?: Around) => Weighed | null | undefined;
export interface Around {
  names: ClientNames;
  part: Part;
  /** The words of trade said where the proposal speaks of the client. */
  trade: Set<string>;
  /** Things the parts about the client call by name ("the parent app", "Level 3"): see calledIn. */
  called?: Set<string>;
  /** What the member charges: those amounts are theirs to blank, not the client's. */
  fees: Set<number>;
  /** The price, or the amounts that could be it: an amount in their words that is one of them follows it. */
  prices?: PriceRead[];
  /** A rule on paying ("An extra day costs $640"): its amounts are the member's own and stay as they are. */
  rates?: true;
  /** A line of the price part that is no rule on paying: weighed like any other. */
  plain?: true;
  look?: Look;
}
const plainWord = (w: string) => w.toLowerCase().replace(/[^\p{L}-]/gu, "");
/** The words that name what a client makes, sells or works in. */
export function tradeIn(text: string, into: Set<string> = new Set()): Set<string> {
  for (const w of words(text)) {
    const p = plainWord(w);
    if (p.length > 2 && !PLAIN_TOO.test(p.replace(/s$/, "")) && isThing(p)) into.add(p.replace(/(?:es|s)$/, ""));
  }
  return into;
}

/** "Will we need more people?": a plain word that opens a sentence is no one's name, unless a name's work follows it. */
const opensPlain = (before: string, after: string) => /(?:^|[.!?:;|•·–—"“”(>]\s*|\s-\s)$/.test(before) && !/^(?:['’‘ʼ]s?\b|,| (?:and|&) \p{Lu}| \p{Lu}\p{Ll}| (?:is|has|will|can|owns?|runs?|keeps?|signs?|says?)\b)/u.test(after);
const swapAll = (t: string, names: string[], to: string, plain?: Set<string>, only?: (before: string, after: string) => boolean) => {
  // One word is matched as it is written, or in capitals: "LARK" is a company, "lark" is a bird.
  for (const nm of names) {
    const many = /\s/.test(nm);
    if (only) {
      t = t.replace(new RegExp(`(?<![\\p{L}\\d\\[])${escName(nm)}(['’‘ʼ]s?(?![\\p{L}]))?(?![\\p{L}\\d]|-\\p{L})`, "gu"), (m: string, s: string | undefined, at: number) => (only(t.slice(0, at), t.slice(at + nm.length)) ? `${to}${s ? "’s" : ""}` : m));
      continue;
    }
    if (plain?.has(nm)) {
      t = t.replace(new RegExp(`(?<![\\p{L}\\d\\[])${escName(nm)}(['’‘ʼ]s?(?![\\p{L}]))?(?![\\p{L}\\d]|-\\p{L})`, "gu"), (m: string, s: string | undefined, at: number) => (opensPlain(t.slice(0, at), t.slice(at + nm.length)) ? m : `${to}${s ? "’s" : ""}`));
      continue;
    }
    t = t.replace(new RegExp(`(?<![\\p{L}\\d\\[])${many ? escName(nm) : `(?:${escName(nm)}|${escName(nm.toUpperCase())})`}(['’‘ʼ]s?(?![\\p{L}]))?(?![\\p{L}\\d]|-\\p{L})`, many ? "giu" : "gu"), (_m, s?: string) => `${to}${s ? "’s" : ""}`);
  }
  return t;
};
/** "$31k" as a number. */
export const cents = (s: string) => {
  const v = parseFloat(s.replace(/[^\d.]/g, ""));
  return /\d\s?k\b/i.test(s) ? v * 1e3 : /\d\s?(?:mm?|million)\b/i.test(s) ? v * 1e6 : v;
};
const squeeze = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, "");
/** "#revops-birchwell", "birchwell/api", "@birchwell": a channel, a path or a handle. */
const HANDLE = /[#@][\p{L}\d][\p{L}\d_.-]*|(?<![\p{L}\d/])[\p{L}\d_.-]+(?:\/[\p{L}\d_.-]+)+/gu;
/** The handles in a line that hold one of these names, however it is written there. */
export const handlesWith = (line: string, names: string[]): string[] => {
  const cores = names.map(squeeze).filter((x) => x.length >= 5);
  return cores.length ? (line.match(HANDLE) ?? []).filter((h) => cores.some((c) => squeeze(h).includes(c))) : [];
};
/** Names, contacts, amounts and dates as blanks, in one piece of text. The rest stays word for word. */
export function blanked(text: string, a: Pick<Around, "names" | "part">, count: Tally, plain: { client: string; contact: string } = { client: "[client]", contact: "[client contact]" }): string {
  const { names, part } = a;
  let t = text;
  const contact = (m: string) => (count.contacts.add(m.toLowerCase()), "[contact]");
  for (const c of names.contacts) t = t.replace(new RegExp(escName(c), "gi"), contact);
  for (const h of handlesWith(t, names.companies)) t = t.replace(h, "[detail]");
  t = swapAll(t, names.companies, plain.client);
  t = swapAll(t, names.contact, plain.contact, names.plain);
  // Whoever the member sends is someone else for each client. Where the member tells of their own people, only the line that gives them the seat.
  if (names.sent?.length && part !== "proof") t = swapAll(t, names.sent, "[name]", undefined, part === "person" || part === "about" ? seated : undefined);
  // The rest of a longer name beside its blank: "[client] Harbor Tools, LLC", and the short name in brackets behind it.
  t = t.replace(/\[client\](?:\s+\p{Lu}[\p{L}&'’.-]*){1,5},?\s+(?:Inc|LLC|LLP|Ltd|Limited|Corp|Corporation|PLC|GmbH)\b\.?/gu, "[client]").replace(/\[client\]\s*\(\s*(?:the\s+)?["“”']?\[client\]["“”']?\s*\)/g, "[client]");
  t = t.replace(/(\[client\])(?:,? (?:Inc|LLC|Ltd|Co|Corp)\.?)/g, "$1").replace(/(\[client contact\])(?:\s+\1)+/g, "$1").replace(/(\[client\])(?:\s+\1)+/g, "$1");
  const own = part === "person" || part === "about";
  if (!own) t = t.replace(new RegExp(MONEY.source, "gi"), (m) => (count.prices.add(String(cents(m))), `[amount]${/\s$/.test(m) ? " " : ""}`)).replace(SPELLED, "[amount]").replace(MONEY_SAID, "[amount]");
  t = t.replace(REFERENCE, (m) => (/^(?:SOW|proposal|project|contract|account)\b/.test(m) && !/[\d]{3,}|-/.test(m) ? m : m.replace(/#?(?=[A-Z\d-]*\d)[A-Z\d]{2,}(?:[-/][A-Z\d]+)*$/, "[number]")));
  const date = (m: string) => (count.dates.add(m.toLowerCase().replace(/\s+/g, " ")), "[date]");
  if (!own) {
    t = t.replace(HOLIDAY, date).replace(DATE, date).replace(TWO, date).replace(BARE, (_m, before: string, d: string) => `${/^(?:early|mid|late)[ -]$/i.test(before) ? "" : before}${date(d)}`).replace(LONE, date).replace(SMALL_MONTH, date).replace(YEAR, (m, ...x) => (OF_ACT.test(String(x.at(-1)).slice(0, x.at(-2))) ? m : date(m))).replace(QUARTER, date);
    t = t.replace(/\[date\](?:\s*(?:,|to|through|[-–—])\s*\[date\])+/g, "[date]").replace(/(?:early|mid|late)[ -]\[date\]/gi, "[date]").replace(/\[date\]\s+\[date\]/g, "[date]").replace(HOUR_LEFT, "[date]");
  }
  return t;
}

/** A day by its number, and what may stand behind the last one of a stretch: "4 to 15 at the office", never "4 to 15 people". */
const NTH = "\\d{1,2}(?:st|nd|rd|th)?";
const TO = "\\s*(?:[-–—/&]|,|to|through|thru|until|till|and|or)\\s*(?:the\\s+)?";
const ENDS = "(?![\\d%]|[.,:/]\\d|[-–—]\\p{L})(?=\\s*(?:$|[.,;:)\\]|·]|[–—-](?!\\s*\\d)|(?:at|in|on|for|with|and|or|is|are|was|we|I|you|the|by|from|of|then|when|where|if|as|so|but|before|after)\\b))";
const LONG_MONTH = "January|February|March|April|May|June|July|August|September|October|November|December";
const ANY_MONTH = `(?:${LONG_MONTH}|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\b\\.?`;
const WEEKDAY = "(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day";
/** A blank for a date with some of the same stretch still beside it, before or behind. */
const REST_BEHIND = new RegExp(`\\[date\\](?:(?:,?\\s+|${TO})${NTH}(?:${TO}${NTH})*${ENDS}|${TO}(?:early |mid[ -]|late )?(?:${ANY_MONTH}|${WEEKDAY}\\b)(?:\\s+${NTH}${ENDS})?)`, "gu");
const REST_BEFORE = new RegExp(`(?<![\\d$€£.,#:/[-]|\\p{L})(?:${NTH}|(?:early |mid[ -]|late )?${ANY_MONTH}|${WEEKDAY})${TO}\\[date\\]|\\b${WEEKDAY},?\\s+(?:the\\s+)?\\[date\\]`, "gu");
/** "The 14th", "between the 3rd and the 9th": a day of theirs. "The 2nd of every month" is a rule, and "the 5th floor" no day. */
const THE_NTH = new RegExp(`\\b[Tt]he \\d{1,2}(?:st|nd|rd|th)(?:${TO}\\d{1,2}(?:st|nd|rd|th))*(?=\\s*(?:$|[.,;:)|·–—]|(?:at|in|on|for|with|and|or|is|are|was|we|I|you|to|by|from|then|when|where|if|as|so|but|before|after)\\b))`, "gu");
const EACH_MONTH = /\b(?:each|every|per|any|monthly|a month|the month)\b/i;
/** A line that is nothing but months, or a month over a list: "September", "Oct | Nov | Dec", "July: count the stock". */
const MONTH_CELL = new RegExp(`(^|\\| |^(?:## |- ))(?:early |mid[ -]|late )?${ANY_MONTH}(?:${TO}${ANY_MONTH})*(?=\\s*(?:$|[|:(]|[–—-]\\s))`, "giu");
/** A month that is no other word and nobody's name, wherever it stands; "March" and "May" where the words around them say so. */
const ONLY_MONTH = /\b(?:January|February|July|September|October|November|December)\b(?!['’]s \p{Lu})|(?<=\b(?:[Tt]he|[Yy]our|[Oo]ur|[Tt]heir|[Aa]|[Oo]nce|[Ww]hen|[Uu]nless|[Aa]nd|[Oo]r|[Oo]f) )(?:March|May|April|June|August)\b(?! \p{Lu})|(?<=^|[.!?:] |- )(?:March|May|April|June|August) (?=(?:is|was|closes?|opens?|ends?|starts?|begins?|brings?|goes|comes|belongs)\b)/gu;
const MORE_HOLIDAYS = /\b(?:Christmas|Boxing Day|Good Friday|Black Friday|Cyber Monday|(?:Spring |Summer |August |May )?[Bb]ank [Hh]oliday(?: weekend)?|Mother['’]?s['’]? Day|Father['’]?s['’]? Day|Valentine['’]?s(?: Day)?|Diwali|Ramadan|Eid(?: al-\p{L}+)?|Passover|Yom Kippur|Rosh Hashanah|(?:Lunar|Chinese) New Year|New Year|Canada Day|Bastille Day|St\.? Patrick['’]?s Day|Indigenous Peoples['’]? Day|Mardi Gras|Groundhog Day)\b|\b(?:(?<=\b(?:before|after|over|until|through|by|past) )the holidays|the holiday season)\b/gu;
/**
 * The last look at a line that stays, whoever read it: what still places it in the old client's calendar goes. Not in what
 * the member tells of themselves, and a rule for every month stays a rule.
 */
export function undated(line: string, part: Part, count?: Tally): string {
  if (part === "person" || part === "about" || part === "proof") return line;
  const date = (m: string) => (count?.dates.add(m.toLowerCase().replace(/\s+/g, " ")), "[date]");
  const rule = EACH_MONTH.test(line) || part === "price" || part === "terms";
  let t = line.replace(MONTH_CELL, (m, before: string) => before + date(m.slice(before.length))).replace(MORE_HOLIDAYS, date).replace(ONLY_MONTH, (m) => date(m.trim()) + (/\s$/.test(m) ? " " : ""));
  if (!rule) t = t.replace(THE_NTH, date);
  if (!t.includes("[date]")) return t;
  // Each turn takes one more piece of a stretch.
  for (let i = 0; i < 6; i++) {
    const was = t;
    t = t.replace(REST_BEHIND, "[date]").replace(REST_BEFORE, "[date]").replace(/(?:the |early |mid[ -]|late )?\[date\](?:\s*(?:[-–—/&]|,|to|through|until|till|and|or)?\s*(?:the )?\[date\])+/gi, "[date]").replace(/\b(?:early|mid|late)[ -]\[date\]/gi, "[date]").replace(HOUR_LEFT, "[date]");
    if (t === was) break;
  }
  return t;
}

/** Something they have, have bought or are about to: "the customer you have now", "the labs bought later". */
const HAVE = /\b(?:you|they) (?:already |just |now )?(?:have|own|run|use|sell|buy|make|serve|bought|opened|hired|lost|signed|won|started) (?:now|today|already|so far|last|this|since|at the moment)\b|\b(?:bought|acquired|opened|hired|added|signed) (?:later|next|soon|since|last|this)\b|\bas (?:it|they|each(?: one)?|the deal) (?:closes?|opens?|joins?|comes? (?:in|on))\b/i;
/** How someone of theirs talks or is: "Marcus's favorite saying", "a loud, sporty crew". */
const MANNER = /\[client(?: contact)?\]’s\s+(?:\p{L}+\s+){0,3}(?:sayings?|motto|words|habits?|style|temper|rules?(?= (?:is|are|was|were)\b)|rule of thumb|way of|favou?rite|questions?|test|bar|advice|view|take|worry|worries|fear)\b|\bnot only \[client contact\]|\bfits? (?:in with |in to |into |with )?(?:a|an|the|your|their|this)\b[^.]*\b(?:crew|team|group|culture|office|shop|people|staff|family|bunch|floor|room|place)\b/iu;
/** The seat on offer, said of the client: "as [client]'s Fractional Head of People". It is the same for the next one. */
const SEAT_OF = /^(?:fractional|interim|outsourced|virtual|part[- ]time|acting)\s+(?:head|vp|vice president|director|chief|manager|lead(?:er)?|controller|partner|advis[eo]r|v?c[a-z]{1,3}o\b|\p{L}+(?:\s+\p{L}+)?\s+(?:lead(?:er)?|manager|director|officer|team|partner))(?![\p{L}-])/iu;
/**
 * What any client has, so a line may name it: "[client]'s team", "[client]'s data". Anything else of theirs ("their bank
 * covenant", "their two depots") is a fact of the old one, and would be said of the next.
 */
const ANYONES = /^(?:(?:own|existing|current|internal|in-house|entire|whole|full|senior|executive|management|finance|financial|sales|marketing|people|hr|it|operations|operating|product|leadership|support|customer|success|data|brand|legal|accounting|daily|day-to-day|key|written|prior|sole|express|reasonable|chief|information|security|technology)\s+)*(?:teams?|staff|leaders?|leadership|management|board(?: of directors)?|people|employees?|personnel|managers?|directors?|officers?|executives?|founders?|owners?|side|names?|behalf|approval|consent|permission|request|expense|cost|discretion|responsibilit\w+|obligations?|duties|use|benefit|needs?|goals?|objectives?|priorities|expectations?|business|organi[sz]ation|company|operations?|offices?|premises|(?:web)?site|data|information|records?|files?|documents?|documentation|systems?|tools?|software|accounts?|books?|materials?|property|policies|procedures|process(?:es)?|brand|logo|voice|values|culture|mission|success|growth|contacts?|representatives?|designee|point of contact|sponsor|counsel|attorneys?|accountants?|auditors?|advis[eo]rs?|calendar|schedule|feedback|reviews?|signature|address|input|questions?|work|projects?|plans?|budget|pipeline|customers?|clients?|market|industry)(?![\p{L}-])/iu;
const THEIRS = /\[client\]’s\s+([^\s,.;:)][^,.;:)]*)/gu;
/** "5 [client] desks": how many of something they had. */
const COUNTED = new RegExp(`(?<![\\p{L}\\d$€£#./-])${NUM}(?:\\s+of)?(?:\\s+the)?\\s+\\[client\\](?:’s)?\\s+(?!(?:will|shall|may|must|can|should|has|have|is|are|agrees?|pays?|owns?|and|or)\\b)\\p{L}{3,}`, "iu");
const factOfTheirs = (line: string) => {
  // "4.2 [client] reviews": a clause's number counts nothing.
  const s = line.replace(/^\s*\d{1,2}(?:\.\d{1,2})*[.)]?\s+(?=\[client)/, "");
  const c = COUNTED.exec(s);
  return (!!c && !PLACED.test(s.slice(0, c.index)) && !PICKED.test(s.slice(0, c.index))) || [...s.matchAll(THEIRS)].some((m) => !ANYONES.test(m[1]) && !SEAT_OF.test(m[1]));
};
/** Demand, by the season: "two or three hires a year". */
const RANGE_OF = /\b(?:\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:-|–|or|to)\s*(?:\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|twelve)\s+((?:[\p{L}'’-]+\s*){1,3})/giu;
/** "The wait falls from 9 weeks to 3": where they stand today. */
const FROM_TO = /\b(?:drops?|falls?|goes|go|cuts?|cutting|reduc\w+|grows?|rises?|raises?|shortens?|moves?|brings?|gets?|shrinks?|down|up|improves?|speeds?|takes?)\b[^.;]{0,48}\bfrom\s+(?:about |around |over |nearly |roughly )?(?:\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b)[^.;]{0,24}\bto\s+(?:about |around |under |over |just )?(?:\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|a|an|less|fewer|none|zero|the)\b)/i;
const PART_OF = /\b(?:half|a third|two thirds|a quarter|three quarters) of (?:them|these|those|your|their|the)\b|\b(?:\d{2,}|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) of (?:them|these|those)\b/i;
/** "Marcus's HQ board": a thing of theirs with a name of its own. */
const THEIR_OWN = /\[client(?: contact)?\]’s\s+((?:\p{Lu}[\p{L}\d&-]*)(?:\s+\p{Lu}[\p{L}\d&-]*)*)/gu;
const theirOwn = (s: string) => [...s.matchAll(THEIR_OWN)].some((m) => !SEAT_OF.test(s.slice(m.index! + m[0].length - m[1].length)) && words(m[1]).some((w) => !plainRole(w)));

/* ---------- true of that one job, and of no other ---------- */

/** "Because that is where the calls get lost": the reason was theirs. */
const REASON = /\bbecause (?:that(?:(?:'|’)?s| is)|this is|it(?:'|’)s) (?:where|what|when|who|why|how|the)\b/i;
/** "You have three of these and use none of them." */
const GOT = new RegExp(`\\byou(?:(?:'|’)ve| have)(?: already)?(?: got| had)? (?:only |just |about |over |nearly )?${NUM}\\b(?!\\s+(?:${"free |spare |quiet |clear |full |good |whole "}?)?(?:hours?|days?|weeks?|months?|minutes?|questions?|options?|choices?|ways?|things?|decisions?|copies|copy|of (?:us|me))\\b)`, "iu");
/** Money raised, a company bought or sold: "a one page story for the round". */
const EVENT = /\b(?:for|before|after|during|until|till|ahead of|around|since|by) (?:the|your|this|that) (?:\p{Ll}+ )?(?:raise|round|fundraise|fundraising|merger|acquisition|takeover|buy-?out|ipo|listing|spin-?off|exit)\b/iu;
/** "If this waits until May.": what comes after it is what the old client had to fear. */
export const WAITS = /^(?:and |but )?if (?:this|it|we|you|nothing|all this|none of this) (?:waits?|slips?|sits?|slides?|drags?|stays? (?:as|like)|does(?:n(?:'|’)t| not) (?:happen|start|change|move)|do(?:n(?:'|’)t| not) (?:start|act|move|change))\b/i;
/** "Before school starts", "after harvest": the year of one trade. */
const SEASON = /\b(?:before|after|when|once|until|during|by) (?:the )?(?:(?:school|term|semester|season|harvest|planting) (?:starts?|begins?|opens?|ends?|is (?:in|over|out))|harvest|planting|calving|semester)\b/i;
/** Something of theirs that was in pieces: "The broken import from the old shop". */
const BROKEN = /\bthe (?:missing|broken|half-(?:built|finished|done|empty)|abandoned|stalled|failed|unfinished|orphaned|leaking|crashed|lapsed) (?!(?:one|ones|step|steps|page|pages|part|parts|piece|pieces|line|lines|link|links|promise|promises)\b)\p{L}+/iu;
/** "In your case": said of one reader. */
const IN_YOURS = /\bfor you,? (?:that|this|it) (?:means?|meant|is|was|would)\b|\bin your (?:case|situation|position|shoes)\b/i;
/** Commands, versions, servers and the last digits of an account. */
const MACHINE = /(?:^|\s)\.\/\w|(?:^|\s|`)(?:git|npm|npx|ssh|sudo|curl|docker|kubectl|chmod|cd) [\w./-]+|\bv\d{1,4}\.\d+\.\d+\b|\b[a-z]{2,}-(?:prod|dev|stage|staging|db|web|app|srv|server|node|api)(?:-?\d+)?\b|\b\w+(?:-\w+)*-(?:prod|staging)\b|\bending(?: in)? \d{3,}\b/;
/** "One of my two places opens up in October." */
const FREE_THEN = /\b(?:slots?|places?|spots?|seats?|openings?|room|space|one|I(?:'|’)m|I am|we(?:'|’)re|we are|I|we)\b[^.]{0,40}\b(?:free|open|opens? up|available)\b[^.]{0,20}(?:\b(?:in|from|on|after|until|by) (?:January|February|March|April|May|June|July|August|September|October|November|December|the (?:spring|summer|fall|autumn|winter|new year))\b|\[date\])/;
/** "That oven", "those crates": something they both looked at. */
const THAT_ONE = /\b(?:that|those) (\p{Ll}[\p{L}-]{2,})(?=[.,;!?)]|\s+(?:and|or|on|in|at|that|which|you)\b|$)/giu;
const NOT_ONE = /^(?:is|are|was|were|has|have|had|will|would|can|could|may|might|must|should|goes|comes|makes|means|helps?|works?|needs?|matters?|counts?|way|day|week|month|year|time|date|point|page|list|plan|call|meeting|work|job|part|step|one|ones|two|three|person|people|answer|question|number|numbers|price|fee|amount|line|lines|note|report|decision|decisions|change|changes|too|much|many|same|long|far|side|moment|case|end|start|gap|order|notice|agreement|contract|email|document|documents|file|files|hours?|days|weeks|months|rate|rule|rules|kind|sort|thing|things|again|all|also|alone|bit|first|last|next|now|then|there|well|and|or|you|we|they|it|he|she|who|what|when|where|how|why|for|to|of|in|on|at|by|with|from|but|if|so|as|not|no|stays?|gets?|takes?|does|did|do|keeps?|includes?|covers?|says?|comes|runs?|fits?|holds?|shows?|leaves?)$/i;
/** Work known by its name between the two of them: "the booking page rewrite". */
const NAMED_JOB = /\bthe (?!(?:whole|full|same|new|old|first|next|last|actual|final)\b)(?:\p{Ll}[\p{L}-]+ ){1,2}(?:redesign|rewrite|rebuild|migration|relaunch|rebrand|renovation|refit|cutover)\b/iu;
/** "This covers the glaze book.": what stays private or stays out, by its name. */
const INCLUDES = /^(?:that|this|it) (?:includes?|covers?|goes for) (?:the|your|both|all) ((?:\p{L}[\p{L}'’-]*\s*){1,3})[.!]?$/iu;
const PAIR = /\b(?:the|your|their|that|those|these|both|every|each|one|two|three|four|five|six) (\p{Ll}[\p{L}-]{2,}) (\p{Ll}[\p{L}-]{2,})(?![\p{L}-])/giu;
const LEVEL = /(?<=[\p{Ll},] )(\p{Lu}\p{Ll}{2,}) (\d{1,3})(?![\d,.%:]\d|\d)/gu;
const BLAND = /^(?:first|last|next|new|same|whole|full|right|main|big|small|best|good|great|other|only|old|few|own|real|long|short|late|early|and|for|with|who|that|you|are|is|was|has|have|had|will|can|would|could|should|does|did|not|now|then|there|from|into|over|under|out|about|than|when|where|what|how|why|all|any|more|most|less|just|also|still|even|very|much|many|each|every|week|weeks|month|months|day|days|year|years|hour|hours|time|times|morning|mornings|afternoon|end|start|middle|rest|way|ways|thing|things|one|ones|two|three|people|person|half|part|parts|side|page|pages|place)$/i;
const root = (w: string) => w.toLowerCase().replace(/(?:ies)$/, "y").replace(/(?<=[^s])s$/, "");
/** What a text calls by a name of two words, or by a word and a number: "the parent app", "Level 3". */
export function calledIn(text: string, into: Set<string> = new Set()): Set<string> {
  for (const m of text.matchAll(PAIR)) if (!BLAND.test(m[1]) && !BLAND.test(m[2]) && !(everyday(m[1]) && everyday(m[2])) && !/ly$/.test(m[1]) && !/(?:ed|ing)$/.test(m[2])) into.add(`${root(m[1])} ${root(m[2])}`);
  for (const m of text.matchAll(LEVEL)) if (!PLACED_AS.test(m[1])) into.add(`${m[1].toLowerCase()} ${m[2]}`);
  return into;
}
const PLACED_AS = /^(?:phase|step|part|week|month|day|stage|sprint|section|exhibit|appendix|schedule|option|quarter|year|page|slide|item|clause|article|figure|table|version|chapter|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)$/i;
/** Said of one job only. The rules above ask what the client has or does; these ask what could only be true that once. */
function onlyThen(s: string, called?: Set<string>): boolean {
  if (called?.size) for (const x of calledIn(s)) if (called.has(x)) return true;
  if (NAMED_JOB.test(s) || WAITS.test(s)) return true;
  const inc = INCLUDES.exec(s);
  if (inc && words(inc[1]).some((w) => !everyday(w) && !BLAND.test(w))) return true;
  return REASON.test(s) || GOT.test(s) || EVENT.test(s) || SEASON.test(s) || BROKEN.test(s) || IN_YOURS.test(s) || [...s.matchAll(THAT_ONE)].some((m) => !NOT_ONE.test(m[1]));
}

/** Words that say when a promise holds. What they open can be blanked, and never goes without a trace. */
export const CONDITION = /\b(?:unless|if|after|(?<!\b(?:for|at)\s)once(?=\s+(?!(?:a|an|per|each|every|more)\b)\p{L})|until|till|except\w*|provid(?:ed|ing)|when|whenever|before|as (?:long|soon) as|subject to|in case|without|within|during)\b/iu;
const LEFT_OPEN = /\b(?:to|for|with|by|at|from|of|via|through|between|the|your|our|their)(?=\s*(?:[,;:)]|\.(?:\s|$)|$))/giu;
/** "Reports to, with a note each Friday": where something came out behind a word that asks for it, a blank says so. */
export function whole(was: string, left: string): string {
  return left.replace(LEFT_OPEN, (m, at: number) => (was.includes(left.slice(at, at + m.length + 1).trim()) && new RegExp(`\\b${m}(?=\\s*(?:[,;:)]|\\.(?:\\s|$)|$))`, "iu").test(was) ? m : `${m} [detail]`));
}

/** One sentence, item or row: what is left of it, or why it came out. In a contract nothing comes out: a name is blanked, the clause stays. */
export function weigh(line: string, a: Around, count: Tally, where: Where): { text: string } | { gone: Omit<Gone, "at"> } | null {
  inTime();
  const holes: string[] = [];
  const legal = a.part === "terms" || a.part === "agreement" || (a.part === "price" && !a.plain);
  const own = a.part === "person" || a.part === "about";
  const bound = a.part === "agreement";
  let noted = false;
  // The maker's own [brackets] first: a blank stays one, a note to themselves goes.
  let t = line.replace(/\[([^[\]\n]{0,300})\]/g, (_m, inner: string) => {
    // Whoever read the whole file blanked these words already: a blank in the maker's own brackets is that blank.
    if (/^\s*\uFDD1.\uFDD2\s*$/u.test(inner)) return inner.trim();
    const kept = ownBlank(inner, (s) => {
      const x = blanked(s, a, count, { client: "the client", contact: "" });
      if (a.names.strange(x, { ...where, history: false, legal: false }).length) return null;
      return x.replace(/\s+(?=[,.;:])/g, "").replace(/\s{2,}/g, " ").trim();
    });
    if (kept === null) {
      noted = true;
      count.notes++;
      return " ";
    }
    holes.push(kept);
    return `\uE000${holes.length - 1}\uE001`;
  });
  if (noted) t = whole(line, t.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^[\s,.;:–—-]+$/, "").trim());
  if (a.rates) t = t.replace(new RegExp(CASH.source, "gi"), (m) => `\uE000${holes.push(m) - 1}\uE001`);
  // The member's own phone and address stay as they are.
  for (const c of a.names.ownContacts) t = t.split(c).reduce((x, y) => `${x}\uE000${holes.push(c) - 1}\uE001${y}`);
  const back = (s: string) => s.replace(/\uE000(\d+)\uE001/g, (_m, i: string) => holes[Number(i)]);
  if (!/\p{L}{2}|\uE000/u.test(t)) return noted ? null : { text: back(t) };

  const before = t;
  t = blanked(t, a, count);
  if (/\[detail\]/.test(t) && handlesWith(before, a.names.companies).length) return { gone: { text: back(t).trim(), names: [], why: "fact" } };
  const out: string[] = [];
  let why: Why | null = null;
  let theirs = false;
  let shown = t;
  const hide = (s: string, spans: { from: number; to: number; text: string }[]) => {
    let x = s;
    for (const h of [...spans].sort((p, q) => q.from - p.from)) {
      const poss = /['’‘ʼ]s?$/.exec(h.text)?.[0] ?? "";
      out.unshift(h.text.slice(0, h.text.length - poss.length));
      x = `${x.slice(0, h.from)}[name]${poss}${x.slice(h.to)}`;
    }
    return x;
  };
  // The client's other people: two of them side by side are "your team" when nothing hangs on the count.
  const people = a.names.people.filter((p) => a.names.real.has(p)).flatMap((p) => [...t.matchAll(new RegExp(`(?<![\\p{L}\\d\\[])${escName(p)}(?![\\p{L}\\d])`, "gu"))].filter((m) => !a.names.plain.has(p) || !opensPlain(t.slice(0, m.index), t.slice(m.index! + p.length))).map((m) => ({ from: m.index!, to: m.index! + m[0].length, text: m[0] })));
  if (bound) {
    const spans = [...people, ...a.names.strange(t, where)].sort((p, q) => p.from - q.from || q.to - p.to);
    const once = spans.filter((h, i) => !spans.slice(0, i).some((q) => q.to > h.from));
    for (const h of [...once].reverse()) t = `${t.slice(0, h.from)}[name]${/['’‘ʼ]s$/.exec(h.text)?.[0] ?? ""}${t.slice(h.to)}`;
    return { text: back(t.replace(/\[name\](?:\s+\[name\])+/g, "[name]")) };
  }
  const apart = people.filter((x, i) => !people.some((y, k) => k !== i && y.from <= x.from && y.to >= x.to && (y.to - y.from > x.to - x.from || k < i)));
  if (apart.length) {
    let x = t;
    for (const h of [...apart].sort((p, q) => q.from - p.from)) x = `${x.slice(0, h.from)}[client contact]${x.slice(h.to)}`;
    const merged = x.replace(/\[client contact\](?:(?:,| and|,? or| &)+ \[client contact\])+/g, "[client contact]");
    // One second person where the contact is not named is just someone of theirs: "a note each Friday to Renee".
    const fine = !/\[client contact\] (?:each|both)\b/.test(merged) && (merged.match(/\[client contact\]/g) ?? []).length === 1 && (/\[client contact\](?: (?:will|can|should|must|may|to|on|in|at|for|by|each week|every|weekly|before|after)\b|[,.;:)]|$)/.test(merged));
    if (fine) t = shown = merged;
    else {
      why = "name";
      theirs = true;
      shown = hide(t, apart);
    }
  }
  let odd = a.names.strange(shown, where);
  // Only a tool's name in the way: the step is the member's own, whatever it was done in.
  if (!why && odd.length && odd.every((h) => !/\s/.test(h.text) && !a.names.maybe.some((x) => x.includes(h.text)) && toolAt(shown.slice(0, h.from), shown.slice(h.to)) && (isCamel(h.text) || TOOL_WORK.test(shown)))) {
    for (const h of [...odd].sort((p, q) => q.from - p.from)) shown = `${shown.slice(0, h.from).replace(/\b(?:your|the)\s+$/i, "")}[your tool]${shown.slice(h.to)}`;
    t = shown;
    odd = [];
  }
  if (odd.length) {
    why = "name";
    shown = hide(shown, odd);
  }
  if (!why) {
    const s = t;
    if (theirOwn(s) || factOfTheirs(s) || (!legal && (HAVE.test(s) || MANNER.test(s)))) why = "fact";
    else if (!own && !legal && QUOTE.test(s)) why = "quote";
    else if (TALK.test(s)) why = "talk";
    else if ((TELLS.test(s) && !DUTY.test(s) && !ONCE_THEY.test(s)) || BEHIND.test(s) || (!own && !legal && PLANS.test(s))) why = "fact";
    else if (PERSON_TELLS.test(s) && !PERSON_DUTY.test(s) && !ONCE_THEY.test(s)) why = "fact";
    else if (!own && a.part !== "agreement" && SHE.test(s) && !ANYONE.test(s)) why = "fact";
    else if (!own && ((NOW.test(s) && (THEM.test(s) || /\d/.test(s))) || (!legal && YOURS_PAST.test(s)))) why = "fact";
    else if (OLD_PAGE.test(s) || MACHINE.test(s) || FREE_THEN.test(s)) why = "fact";
    else if (!own && a.part !== "price" && onlyThen(s, a.called)) why = "fact";
    else if (!own && !legal) {
      const paid = [...before.matchAll(new RegExp(MONEY.source, "gi"))].map((m) => cents(m[0]));
      if (paid.some((v) => !a.fees.has(v))) why = "fact";
      else if (PCT.test(s) || ODDS.test(s) || countsTheirs(s) || BOTH.test(s)) why = "fact";
      else if (words(s).some((w) => a.trade.has(plainWord(w).replace(/(?:es|s)$/, "")))) why = "fact";
      else if ((s.match(BLANK) ?? []).length >= 4) why = "fact";
    } else if (a.part === "terms" && (ODDS.test(s) || countsTheirs(s))) why = "fact";
  }
  if (why) return { gone: { text: back(shown).trim(), names: out, why, ...(theirs ? { theirs } : {}) } };
  return { text: back(t) };
}
