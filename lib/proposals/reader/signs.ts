/**
 * What the words of a part say it is for, when its title says nothing ("Three stretches", "The knot"). Each
 * sentence is asked who does what and when: "You've hired nine people since spring" is what the client said, "I led
 * two sales teams" is about the member, "If the books are late, we start later" is a risk. The kind most of its
 * sentences point to is the kind of the part. English only, like the rest of the reader. Pure.
 */
import { words } from "./doc";
import type { Part } from "./kinds";

const N = "(?:\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|sixteen|twenty|thirty|sixty|ninety)";
const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december)";
const DAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";
/** What someone hired for the work does: "Own the forecast", "Runs the weekly meeting", "I'd coach the two leads". */
const DUTY = "(?:run|own|manage|take|write|lead|build|review|coach|set|keep|prepare|hire|train|read|design|create|deliver|oversee|provide|support|attend|draft|plan|fix|rebuild|clean|clear|sort|map|audit|test|launch|negotiate|close|chase|hold|join|report|forecast|model|agree|decide|document|teach|mentor|interview|recruit|measure|track|watch|check|update|publish|present|handle|cover|help|work|make|get|find|visit|look|develop|implement|maintain|monitor|assist|advise|conduct|facilitate|coordinate|assess|analy[sz]e|evaluate|identify|establish|define|optimi[sz]e|align|guide|direct|serve|act|perform|ensure|improve|refresh|sit|speak|sign off|go through|turn|put|show|give|bring|replace|move|standardi[sz]e|consolidate|reconcile|post|answer|sell|rank|score|price|pick|name|call|ring|meet|send)";
const re = (s: string, f = "i") => new RegExp(s, f);
/** Said straight out as not theirs to do. */
const NOT = re("^(?:no|not|never|nor)\\b|\\b(?:i|we|it|that|they|this)(?:'(?:ll|m|re|d|s)| will| shall| do| does| would| am| are| is)? ?(?:not|never|don't|won't|can't|shan't|isn't|aren't|doesn't|wouldn't)\\b|\\b(?:somebody|someone) else\\b|\\bstays? (?:with|where)\\b|\\bhopeless at\\b|\\bseparate(?:ly)? (?:conversation|fee|job|project|quote|agreement|priced|billed)\\b|\\bnot (?:included|covered|part of|in)\\b|\\bexclud\\w+\\b|\\bout(?:side)? (?:of )?(?:the )?scope\\b|\\bfall outside\\b|\\bdoes(?:n't| not) (?:include|cover)\\b|\\bso i shall not\\b|\\bdepartment\\.?$");
/** Something the client hands over: a login, an hour, a yes. */
const GIVE = re(`\\b(?:log-?ins?|access|admin(?:istrator)?|credentials|passwords?|badge|invite|permissions?|read-?only|view-?only|blessing|introductions?|exports?|sandbox|nda|sponsor|point of contact|decision[- ]maker|timely|yes or (?:a )?no|full disclosure)\\b|\\b(?:an?|half an|${N}) (?:full )?(?:hours?|mornings?|afternoons?|days?|minutes)\\b.{0,40}\\b(?:with|of|from|for) (?:you|your|both|the|\\p{Lu})|\\b(?:somebody|someone|one person|a person|a contact)(?: in [^,.]{3,20})? who\\b|\\b(?:a|the|an honest|your) (?:list|copy|copies) of\\b|\\b(?:the|your) last ${N} (?:years?|months?|quarters?|board)\\b|\\bfor the last ${N}\\b|\\b(?:told|tell (?:them|your|the))\\b.*\\b(?:before|about|speak for)\\b|\\b(?:client|customer|you)(?: will| shall|'ll| must| should)? (?:provide|share|give|make available|designate|assign|respond|approve|name|sign up|grant)\\b`, "iu");
/** How things will stand, with a number or a day to hold them to. */
const STATE = re(`\\b(?:under|below|over|above|at least|no more than|less than|fewer than|within|up from|down from|down to|up to|instead of|back to) (?:the |a |an )?(?:[$€£]?\\d|${N}\\b|zero|where|half)|\\bfrom [$€£]?\\d\\S*(?: a \\w+)? to\\b|^[$€£]?\\d[\\d.,]*[%kx]? to [$€£]?\\d|\\bby (?:the )?(?:end of|start of|middle of|close of|spring|summer|fall|autumn|winter|christmas|day \\d|working day|\\d+(?:st|nd|rd|th)\\b|${MONTH}|q[1-4]|this time|next (?:year|summer|spring))|\\bi(?:'d| would) (?:want|like) (?!to\\b)|\\b(?:nobody|no one|no) (?:gets?|lost|missed|surprises?|late|more|contract|deal|order)\\b|\\b(?:able to|can) (?:\\w+ ){0,2}(?:open|see|run|ship|draw|say|take|answer|forecast|close|tell)\\b|\\bwithout (?:you|me|the founder|drama|a fight)\\b|\\bon time\\b|\\bin (?:the|their) (?:chair|seat)\\b|\\bwhat good looks like\\b|\\b(?:increase|improve|reduce|grow|cut|raise|lower)\\b.{0,60}\\b(?:by|to) [$€£]?\\d`);
const WAS = /\b(?:went|grew|rose|fell|dropped|cut|moved|came|did|was|were|had|took|got|used to|ended|left|lost|started|asked|brought|signed)\b/i;
/** "Weeks 1 to 3", "The first week is for reading", "February: the handover", "After that". */
const WHEN = re(`^(?:in |by |from |during |over |before |after )?(?:the )?(?:(?:first|second|third|fourth|fifth|last|final|next|opening) (?:${N} )?(?:weeks?|months?|days?|quarters?|phases?|steps?|stages?|sprints?)|(?:weeks?|months?|days?|quarters?|phases?|steps?|stages?|sprints?|q) ?(?:\\d|${N}\\b|i{1,3}\\b|\\()|${MONTH}(?:$|:| to | and |,| \\d|\\.)|q[1-4]\\b)|^(?:then we|after that|before (?:i|we) (?:start|arrive|begin)|to begin with|once that is done)\\b`);
/** The habits of a week. */
const HABIT = re(`\\b(?:slack|texts?|e-?mails?|phone|telephone|ring|call me|loom|zoom|voice notes?|messages?|stand-?ups?|office hours|check-?ins?)\\b|\\b(?:answer|reply|respond)\\b|\\bsame day\\b|\\b(?:on|every|each) ${DAY}s?\\b|^${DAY}\\b|\\bday (?:one|two) is\\b|\\bstanding (?:call|meeting)\\b|\\bon site\\b|\\bon the floor\\b|\\b(?:hours?|days?) (?:a|per|each) week\\b|\\bwrit(?:e|ten) (?:things |it |everything )?down\\b|\\bbad news\\b|\\burgent\\b|\\b(?:weekly|monthly|biweekly|daily) (?:call|meeting|check|note|update|report)s?\\b|\\bonce a (?:week|month)\\b`);
/** What may happen, and what then. */
const MAY = re("^if (?!you(?:'re| are| want| like| say|'d| agree)\\b|this (?:is|looks|sounds)\\b|it (?:sounds|looks|feels)\\b)|\\b(?:could|may|might) (?:not )?(?:be|change|take|slip|leave|quit|go|run|need|come|cost|stretch|push|pull|lose|find|turn|delay)\\b|\\b(?:quits?|walks|leaves|falls? ill|slips|drags|stalls|breaks|burns out)\\b|\\bneeds longer\\b|\\bcan(?:'t|not) promise\\b|\\bhinted\\b|\\bin either direction\\b|\\bwould take\\b|\\brisks?\\b|\\bassum(?:e|es|ed|ing|ptions?)\\b|\\bdepends? on\\b|\\bsooner\\b.*\\bstop\\b");
/** What the member has done in their life. */
const LIFE = re(`\\bi (?:was|ran|started|spent|trained|led|built|founded|opened|taught|worked|grew up|left|sold|joined|moved|bought|wanted|learned)\\b|\\bi(?:'ve| have) (?:been|run|done|sat|written|worked|led|spent|held|seen|had|turned|closed)\\b|^(?:ran|spent|built|led|started|trained|founded)\\b|\\bsince (?:19|20)\\d\\d\\b|\\b(?:${N}|\\w+teen|\\d+\\+?) years\\b|\\b(?:clients?|companies|seats?) at a time\\b|\\bi(?:'m| am) an? \\w+|\\bi live in\\b|\\bon my own\\b|\\b(?:cpa|mba|chartered|certified)\\b|\\b(?:he|she|they|[A-Z]\\w+) (?:has|have|brings|holds) (?:over |more than )?(?:${N}|led|spent|worked|served|run|been|a )\\b`);
const FIRM = re("\\bwe(?:'re| are) an?\\b|\\bfounded (?:in|by)\\b|\\bour (?:firm|clients|practice|company|mission|professionals|staff|team of|offices?|history|experience|values?)\\b|\\bwe (?:only )?(?:partner|serve|started|speciali[sz]e|have (?:served|worked|helped))\\b|\\bis an? (?:\\w+[ -]){0,4}(?:firm|company|agency|practice|consultancy|organi[sz]ation|provider)\\b|\\b(?:employees|offices|clients) (?:in|across|nationwide|include)\\b|\\bthe firm(?:'s)?\\b");
/** What both sides hold to. */
const RULE = re("\\b(?:(?:days?|weeks?|months?)(?:'|s')? (?:written )?notice|notice (?:in writing|period)|in writing|invoic\\w+|due (?:in|within|on|upon)|net \\d+|payable|is yours|are yours|yours (?:to keep|once|the day)|still mine|stay(?:s)? mine|belongs? to|property of|owns?(?= (?:it|the|what|all|any|whatever))|ownership|confidential\\w*|ndas?|insurance|expenses|either (?:of us|side|party)|both (?:parties|sides)|terminat\\w+|(?:can|may) (?:end|stop|cancel) (?:this|it|the)|cancel\\w*|month to month|two companies that compete|competitors?|stays? (?:between|in the|with me|inside)|late (?:fee|payment)|liab\\w+|governed by|(?:state|texas|california|new york|england and wales) ?law|laws? of|this is (?:an agreement )?between|contractor|statutory|tax status|warrant\\w+)\\b");
/** What the reader of it does to begin, and what happens then. */
const GO = re(`^(?:please )?(?:reply|say|tell (?:me|us|\\p{Lu}\\p{L}+)|sign|text|call|email|send|meet|pick|choose|mark|confirm|book|let (?:me|us) know|give me)\\b|\\b(?:i|we)(?:'ll| will|'d)(?: then)? (?:send|draft|hold|set up|call|e-?mail|bring|get)\\b|\\b(?:first (?:day|monday|half day|call)|kick-?off|we start|(?:could|can) start|starts? on|hold(?:ing)? (?:the dates|\\w+ for you)|good (?:until|through|till)|this offer|sign(?:s|ed)? (?:it|below|here|and)|say so|start date|questions[,?]|i send|you sign|we (?:confirm|sign|meet))\\b`, "iu");
/** How the client's own house stands today. */
const YOURS = re("^(?:and |but |so |right now |today |now )?(?:you(?:'ve| have| had| are|'re| want| need| said| told| asked| lost| call| built| hired| sell| raised)|your [\\p{L}' -]{2,30} (?:is|are|was|were|has|have|had|went|fell|dropped|sits?|lives?|takes?|do|does|don't)|the (?:[\\p{L}'-]+ ){1,3}(?:is|are|was|were|has|have|had|fell|lives?|sits?|takes?|run|runs))\\b|\\b(?:nobody|no one|nobody's)\\b|\\bi (?:saw|found|heard|looked|noticed|went (?:looking|through)|walked)\\b|\\b(?:what i saw|this is what (?:i|stuck)|what stuck)\\b|\\bright now\\b|\\btoday\\b|\\b(?:late|stuck|lost|losing|slipped|flat|behind|quiet|by hand|in (?:his|her|their|one) head)\\b|\\bcosts? you\\b|\\byou(?:'re| are) (?:paying|losing|running)\\b", "iu");
const HI = /^(?:hi|hello|hey|dear|good morning)\b.{0,40}$|\bthank(?:s| you)(?: both| again)? for\b|\bas promised\b|\bi (?:said i would|promised)\b|\bgood to (?:talk|meet|see)\b|^(?:sincerely|warmly|best|regards|kind regards|yours|respectfully|cheers)\b.{0,24}$/i;
const FRONT = /\bprepared (?:for|by)\b|\bsubmitted (?:to|by)\b|^(?:to|from|date|for|re|reference|copy|owner|stage|sent)\s*(?::|\|)|\bdraft \d|\b(?:good|valid) (?:until|through)\b/i;
/** A part's own things: "A short report", "Three job ads, written and posted". */
const THING = re(`^(?:an?|one|two|three|four|five|\\d+|the|new|your|monthly|weekly|quarterly) (?:[\\p{L}\\d'-]+ ){0,4}(?:plans?|reports?|scorecards?|forecasts?|dashboards?|playbooks?|guides?|reviews?|sessions?|templates?|calendars?|pages?|budgets?|decks?|calls?|memos?|audits?|roadmaps?|campaigns?|models?|meetings?|interviews?|opinions?|docs?|documents?|lists?|handbook|website|emails?|programs?|process(?:es)?|systems?|workshops?|training|ideas?|brief)\\b`, "iu");
const DOES = re(`^(?:i(?:'ll|'d| will| would)? |we(?:'ll|'d| will| would)? |(?:[\\p{L}.&' -]{2,40}? )?(?:will|shall) (?:also )?|to )?${DUTY}(?:s|es|ing)?\\b`, "iu");

/** A part's sentences, without list marks, boxes to tick and numbers in front. */
export function saidIn(body: string): { t: string; line: number; item: boolean; head: boolean; row: boolean }[] {
  return body.split("\n").flatMap((l, line) => {
    const item = l.startsWith("- "), head = l.startsWith("## "), row = l.includes(" | ");
    const t = l.replace(/^(?:- |## )/, "").replace(/^(?:\[[ x]?\]|[▼•▪◦☐✓]|\(?(?:\d{1,3}|[a-hivx]{1,3})[.)](?=\s))\s*/i, "").replace(/[’‘ʼ]/g, "'").trim();
    if (!t) return [];
    return (head || row ? [t] : t.split(/(?<=[.!?]["”)]?)\s+(?=["“(]?[\p{Lu}\d$£€])/u)).map((x) => ({ t: x.replace(/^\(?(?:\d{1,3}|[a-h])[.)]\s+/i, ""), line, item, head, row })).filter((x) => /\p{L}/u.test(x.t));
  });
}

/** How strongly the words point to each kind: 0 to about 9. */
export function signsOf(body: string): Partial<Record<Part, number>> {
  const all = saidIn(body).slice(0, 200);
  const said = all.filter((x) => !(x.head && words(x.t).length <= 2 && !WHEN.test(x.t)));
  // An item of a list is one thing said, however many sentences it takes. In running text each sentence is one.
  const unit = (x: (typeof said)[number]) => (x.item || x.row ? `${x.line}` : `${x.line} ${x.t}`);
  const n = new Set(said.map(unit)).size;
  if (!n) return {};
  /** The share of them that say it, from two on: one line proves little in a long part. */
  const share = (test: (x: (typeof said)[number]) => boolean, rows = false) => {
    const hits = new Set(said.filter((x) => (rows || !x.row) && test(x)).map(unit)).size;
    return hits < 2 && n > 3 ? (hits / n) * 0.5 : hits / Math.max(n, 2);
  };
  const s: Partial<Record<Part, number>> = {};
  const up = (p: Part, v: number, most: number) => (s[p] = Math.min(most, v));
  up("out", share((x) => NOT.test(x.t)) * 15, 9);
  up("needs", share((x) => GIVE.test(x.t) && !GO.test(x.t)) * 12, 9);
  up("outcomes", share((x) => STATE.test(x.t) && !WAS.test(x.t) && !/^(?:i|we)\b/i.test(x.t)) * 12, 8);
  up("plan", Math.min(1, new Set(said.filter((x) => WHEN.test(x.t)).map((x) => x.t.slice(0, 12).toLowerCase())).size / 3) * (3 + share((x) => WHEN.test(x.t), true) * 14), 9);
  up("how", share((x) => HABIT.test(x.t) && !GO.test(x.t)) * 11, 7.5);
  up("risks", share((x) => MAY.test(x.t)) * 11, 8);
  up("person", share((x) => LIFE.test(x.t)) * 12, 9);
  up("about", share((x) => FIRM.test(x.t)) * 12, 9);
  up("terms", share((x) => RULE.test(x.t)) * 11, 9);
  up("next", share((x) => GO.test(x.t)) * 10, 8);
  up("heard", share((x) => YOURS.test(x.t)) * 9, 8);
  up("scope", share((x) => DOES.test(x.t) || (x.item && THING.test(x.t))) * 8, 7);
  up("letter", (all.slice(0, 2).some((x) => HI.test(x.t)) ? 3 : 0) + (/^(?:## )?(?:hi|hello|hey|dear)\b[^\n]{0,40}$/im.test(body.slice(0, 200)) ? 4 : 0), 7);
  up("cover", all.filter((x) => FRONT.test(x.t)).length * 2.5, 7);
  return s;
}
