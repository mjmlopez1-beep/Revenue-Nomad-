/**
 * What each part of a proposal is for. Nobody names their parts the same way ("Fees", "The number",
 * "What it costs"), so no single sign decides: the heading, a small label above it, what the part says
 * and where it stands are each worth something, and the part that gathers the most wins. Pure.
 */
import { words } from "./doc";
import { signsOf } from "./signs";
import { casesIn } from "./stories";
import { isWord } from "./vocab";

/** The parts Merlin knows. Everything else a member writes is kept whole, as "other". */
export const PARTS = ["cover", "letter", "heard", "outcomes", "plan", "how", "scope", "out", "needs", "risks", "person", "about", "proof", "price", "terms", "agreement", "sign", "next", "other"] as const;
export type Part = (typeof PARTS)[number];

const N = "(?:\\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|twelve)";
const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december)";
/** What a heading's words are worth, for the part they point to. The most telling words are worth the most. */
const HEADS: [RegExp, Part, number][] = [
  // The front.
  [/\bwhat(?:'s| is| was| lies)? behind\b|\bbehind (?:this|the) (?:plan|proposal|work|project)\b|\bthe (?:reasons?|case|story|thinking) (?:for|behind)\b/, "heard", 14],
  [/\b(cover letter|letter of (?:transmittal|introduction|interest)|transmittal)\b|^(?:dear|hi|hello) [a-z]+,?$/, "letter", 10],
  [/\b(executive summary|the short version|in (?:short|brief)|summary of (?:the )?proposal)\b|^(?:proposal|introduction|overview|summary|welcome)$/, "cover", 8],
  [/\b(proposal|introduction|overview|summary|at a glance|welcome)\b/, "cover", 4],
  // What the client said.
  [/\b(what (?:i|we)(?:'ve)? (?:heard|understand|learned|saw|noticed|know)|what you(?:'ve)? (?:told|said|shared|asked))\b/, "heard", 10],
  [/\b(?:costs?|costing) you\b|\bis costing\b|\bcosts? of (?:waiting|doing nothing|inaction)\b/, "heard", 10],
  [/\b(understanding|current (?:state|situation|challenges?)|the (?:situation|problem|challenge|opportunity|context|issue|need)|pain points?|diagnosis|why now|your needs|(?:is|are) (?:actually )?asking for|where (?:things|it|the [a-z]+|your [a-z]+) (?:stands?|gets? stuck|breaks?|is|are)(?: today| now)?|where you(?:'re| are)(?: today| now)?)\b|^(?:right now|today|the now)$/, "heard", 8],
  [/\b(situation|background|challenges?|problems?|context|findings|needs assessment)\b/, "heard", 6],
  // What they think of the client.
  [/^(?:our |my |the |your )?(?:thesis|point of view|pov|take|read|hypothesis|diagnosis|big idea|bet)$|\bwhat (?:we|i) (?:think|believe)\b/, "heard", 12],
  [/^why (?:now|this|these|you|start|act|today|change)\b|^why (?:we|you) (?:should|need|must)\b|\bthe (?:reason|case) for\b|\bwhat (?:brought|brings) (?:us|you|me)\b|\bhow (?:things|it|the [a-z]+) (?:stands?|looks?|is going)\b|\bwhat (?:we|i) (?:found|see)\b|\bwhere (?:[a-z'&]+ ){1,4}(?:is|are|stands?) (?:today|now|right now)\b|\byour (?:[a-z]+ ){1,2}(?:today|now|right now|so far)\b|^today$/, "heard", 10],
  // What will be different.
  [/\bhow (?:we|you|i)(?:'ll| will|'d| would)? (?:know|measure|tell|judge|keep score)\b/, "outcomes", 10],
  [/\bwhat (?!working)(?:[a-z']+ ){1,4}looks? like\b/, "outcomes", 9],
  [/\bwhere (?:we|you|i|things) (?:should|want to|will|could|can|need to) be\b|\bwhere we(?:'re| are) (?:going|headed|aiming)\b|\bwhat we(?:'re| are) (?:aiming|going) (?:for|after)\b|\bnumbers? to (?:move|hit|beat)\b/, "outcomes", 10],
  [/\b(goals?|objectives?|outcomes?|success (?:measures?|metrics?|criteria)|measures of success|targets?|kpis?|expected (?:impact|results?|benefits?)|what (?:will )?changes?|the path forward|return on investment|roi|business case)\b/, "outcomes", 8],
  [new RegExp(`^by (?:the )?(?:end|middle|start|close) of\\b|^by (?:${MONTH}|q[1-4])\\b`), "outcomes", 7],
  [/\b(impact|benefits?|value|vision|results)\b/, "outcomes", 4],
  // The plan.
  [/^(?:phase|stage|step|sprint|month|week|milestone)s? ?(?:\d|one\b|two\b|three\b|four\b|i{1,3}\b)/, "plan", 12],
  [/\b(time ?line|road ?map|milestones?|work ?plan|project plan|phases?|phased|month by month|week by week|transition plan)\b/, "plan", 8],
  [new RegExp(`\\bfirst ${N}(?:,? ${N})* (?:days|weeks|months)\\b|\\b${N}[- ](?:day|week|month)s?\\b.*\\b(?:steps?|jobs?|phases?|plan|sprints?|stages?|reset)\\b|\\b30.{1,3}60.{1,3}90\\b`), "plan", 9],
  [/\b(how (?:we|i)(?:'ll| will|'d| would) get there|how (?:the|this) (?:work|project|engagement) (?:unfolds|rolls out|will go|goes|runs)|fix first|(?:the|our|my|your) plan|plan of (?:work|action))\b|^plan$/, "plan", 8],
  [/\b(schedule|implementation|sprints?|onboarding|sequence|stages)\b/, "plan", 5],
  // The way of working.
  [/\b(how (?:i|we)(?:'ll| will|'d)? work|work(?:ing)? together|working (?:arrangements?|model|rhythm|style|agreement)|the rhythm|cadence|operating (?:rhythm|model)|week to week|day to day|ways? of working|communication|governance|engagement model|delivery model|availability|time commitment)\b/, "how", 8],
  [/\b(approach|methodology|methods?|process|philosophy|framework|playbook|strategy|recommend\w*|solution|meetings?|reporting|collaboration|format|rhythm)\b/, "how", 5],
  // What is done, and what is not.
  [/\b(out[- ]of[- ]scope|outside (?:of )?(?:the )?scope|not in (?:scope|this|the)\b|exclusions?|excluded|(?:not|isn't|aren't) (?:included|covered)|what(?:'s| is) not|what (?:i|we)(?:'ll)? (?:won't|don't|will not|do not|can't)|you (?:don't|won't|do not) get|not (?:my|our) job|stays? with|where the lines? (?:are|is)|boundaries|limitations? of (?:scope|services))\b/, "out", 12],
  [/\b(scope|what(?:'s| is) included|what(?:'s| is) in the box|what you(?:'ll)?(?: will)? get|what (?:i|we)(?:'ll|'d| will| would| can)? (?:do|deliver|handle|provide|bring|own|cover|take (?:on|over|off|care))|take off your plate|take on|deliverables?|services|workstreams?|areas of (?:focus|responsibility)|focus areas|statement of work)\b|^(?:my|our) (?:job|role|part|side)$/, "scope", 8],
  [/\b(responsibilities|activities|tasks|support|role|offerings?|included|service)\b/, "scope", 5],
  // What the client does.
  [/\b(what (?:i|we)(?:'ll|'d| will| would)? (?:need|ask|require|expect)|(?:need|needed|required|expect|ask) (?:from|of) (?:you|your|the client)|ask of you|client (?:responsibilities|obligations|inputs?|commitments?|duties)|responsibilities of (?:the )?(?:client|customer|company)|your (?:responsibilities|commitments?|obligations|homework))\b|^your (?:job|part|side|role)$/, "needs", 11],
  [/\b(needs|access|from you(?:r team)?)\b/, "needs", 4],
  [/\b(assumptions?|dependencies|constraints|risks?|what could (?:slow|go wrong|get in)|what (?:might|may) (?:slow|go wrong)|success factors)\b/, "risks", 9],
  [/\bwhat (?:it|this)(?: work| plan)? (?:takes|needs|asks) (?:from|of) you\b/, "needs", 12],
  [/\bwhat the (?:[a-z-]+ ){1,3}(?:will not|won't|does not|doesn't|is not|isn't|leaves)\b/, "out", 12],
  [/\bwhat the (?:[a-z-]+ ){1,3}(?:does|do|takes on|will do|owns|covers|handles|brings|delivers|looks after)\b/, "scope", 10],
  // Who does it.
  [/\bthe right (?:person|leader|fit|hire|candidate|match)\b|\bwho (?:we|i)(?:'d| would|'ll| will)? (?:look|search|find|bring|send|propose|recommend|suggest|put|have in mind)\b|\b(?:your|the|our|proposed|recommended) (?:candidates?|placement|match)\b|\bcandidate (?:profile|bio|summary)\b/, "person", 11],
  [/\b(about (?:me|the (?:author|consultant))|meet (?:the|your|me)|the team|our team|your (?:cfo|cmo|cro|coo|cto|ciso|chro|cpo|team|lead|leader|operator|fractional)|key (?:personnel|staff|people|contacts)|team members?|project team|proposed team|personnel|bios?|biograph\w+|resum[eé]s?|résumés?|qualifications? of|staffing)\b|^who\b|^(?:hi|hello)?[,.!]? ?i(?:'m| am) [a-z]+\.?$|^team$/, "person", 10],
  [/\b(about us|about (?:the|our) (?:firm|company)|firm (?:profile|overview|qualifications?|background)|company (?:profile|overview|background)|organi[sz]ational overview|our (?:firm|story|company|difference)|why (?:us|me|partner|choose|work with|hire)|the [a-z]+ difference|who we are)\b/, "about", 11],
  [/^about\b/, "about", 8],
  [/\b(qualifications?|credentials|expertise|capabilities|experience|differentiators?)\b/, "about", 5],
  // Work already done.
  [/\b(case stud(?:y|ies)|success stor(?:y|ies)|testimonials?|references?|proof|track record|(?:past|previous|recent|prior|selected|relevant|similar|other) (?:work|results?|clients?|projects?|performance|experience|engagements?)|results from|portfolio|clients? (?:say|said|stories)|what (?:our |my )?clients|proud of|(?:did|done|do|does) this (?:for|before)|worked before|(?:one|a|an) [a-z]+(?: [a-z]+)? like (?:yours|you)|has worked)\b/, "proof", 11],
  // Money, and the rules around it.
  [/\b(investment|pricing|prices?|professional fees|fees?|(?:monthly |ongoing )?retainer|what (?:it|this) (?:costs?|takes)|budget|rates?|the (?:number|numbers|money)|costs?|compensation|packages?|engagement options?|commercials)\b|^money$/, "price", 9],
  [/\bwhat you(?:'ll| will|'d| would)? pay\b|\bhow you(?:'ll| will)? pay\b/, "price", 10],
  [/\b(payment|invoic\w+|billing)\b/, "terms", 5],
  [/\b(payment|invoic\w+|billing)\b/, "price", 4],
  [/\b(terms?|conditions|fine print|small print|boring (?:bits?|stuff|parts?)|housekeeping|ground rules|fair play|keep (?:it|this) fair|(?:the )?rules|legal(?:s| bits| stuff)?|cancell?ation|terminat\w+|confidential\w*|notice|renewal|duration|changes|ownership|intellectual property|insurance|warrant\w+|liability|indemni\w+|non[- ]?solicit\w*)\b/, "terms", 9],
  [/\b(?:services?|consulting|advisory|contractor|engagement|master|client|professional|consultancy) (?:services? )?(?:agreement|contract)$|\b(?:terms and conditions of|general terms)\b/, "agreement", 12],
  [/\b(agreement|contract|engagement letter|msa|articles? [ivx\d]+|definitions)\b/, "agreement", 7],
  // The end.
  [/\b(signatures?|sign[- ]?off|acceptance|accept(?:ed)? (?:and|by)|authori[sz]ation|agreed (?:and|to|for|by)|execution page|in witness|say yes|sign here)\b/, "sign", 9],
  [/\b(next steps?|getting started|get(?:ting)? (?:started|going)|how to (?:start|begin|proceed)|to (?:begin|get started|move forward|get going)|what happens next|call to action|kick ?off|where to start|let's (?:go|get|start|begin|talk))\b|^(?:are you )?ready\b|^if (?:this|it|that)\b.*\b(?:right|good|fits?|works?)\b|^(?:next|conclusion|closing|thank you|in closing)$/, "next", 10],
  [/\b(conclusion|closing|thank you)\b/, "next", 6],
  [/\b(add[- ]?ons?|optional|director|controller|officer|head of|leader(?:ship)?|v?c[eformtp]o|ciso)\b/, "scope", 3],
];

const IW = "(?:i|we)(?:'(?:ll|d|ve|re|m)| will| would| shall| should| can| could| have| am| are)?";
const U = "you(?:'(?:ll|d|ve|re)| will| would| can| could| have| are)?(?: be| have)?";
const NO = "(?:not|never|no longer|don't|won't|isn't|aren't|doesn't|can't|shan't|wouldn't|shouldn't)";
const LONG = `(?:\\d{1,3}|${N}|eleven|twelve|sixteen|thirty|sixty|ninety|few|whole|first|next|last|rest of the)`;
const re = (s: string) => new RegExp(s);
/** The same, for a title that talks: "What I pick up first", "How a season runs", "What could trip us". */
const TALKS: [RegExp, Part, number][] = [
  // Whose turn it is to do nothing, or something.
  [re(`\\bwhat(?:'s| is| (?!if )(?:[a-z'-]+ ){1,4})${NO}\\b(?! (?:working|right|going|moving|clear))|^(?:things |the things )?${IW} ${NO}\\b`), "out", 14],
  [/^not (?:in|on|my|our|part|for|here|included)\b|\boff the table\b|\bleav(?:e|ing) (?:[a-z]+ )?(?:alone|out|be|to (?:others|you|them|someone|somebody))\b|\bleft (?:out|alone)\b|\bsay(?:ing)? no to\b|\bthe no list\b|\bwhere (?:i|we|this|it|the (?:job|work)) (?:stops?|ends?)\b|\bnot (?:my|our) (?:job|department|call)\b/, "out", 12],
  [re(`\\b(?<!why |when |that |if )${IW} need\\b(?!ed)`), "needs", 13],
  [/\byour (?:homework|side of|end of|half|part)\b|\bhelps? me help\b|\bon your (?:end|side)\b|\bbefore (?:we|i|the work) (?:start|starts|begin|begins|arrive|come|kick off)\b|\bbefore day one\b|\bhave ready\b|\bwhat you(?:'ll| will|'d)? (?:bring|give me|give us|do)\b|\b(?:counting|count|relying|rely) on you\b|\bneed your\b|\bhand me\b/, "needs", 11],
  [/\bgo(?:es)? (?:wrong|sideways|south|bad)\b|\b(?:come|comes|coming) (?:unstuck|undone|apart|off the rails)\b|\bworr(?:y|ies|ied)\b|\bwhat (?:could|might|may|would|can) (?:[a-z]+ ){0,3}(?:sink|break|stall|derail|kill|stop|slow|spoil|hurt|trip|fail|bite|block|delay|get in)\b|\bwhere (?:this|(?:it|things|the [a-z]+)(?= (?:could|might|may|can|would|gets? (?:hard|tricky))\b)) (?:could |might |may |can |would )?(?:breaks?|gets? (?:hard|tricky|stuck)|fails?|slips?)\b|\bhard(?:est)? (?:parts?|bits?)\b|\bwhat if\b|\bif (?:things|it all|this all) (?:go|goes|slips?|fails?)\b/, "risks", 12],
  // What they did elsewhere.
  [/\b(?:did|done|doing|do|seen|been|worked|fixed|run|ran|held|helped|covered|built|sat|happened)\b.*\b(?:before|already|elsewhere|others?|for)\b(?! you\b)|\b(?:i|we)(?:'ve| have) (?:covered|helped|held|fixed|run|built|worked|been|sat|served|led|done)\b|\blike yours\b|\b(?:others|people|companies|clients|teams|shops|firms) like you\b|\bbefore (?:this one|you|yours|these)\b|\breceipts\b|\bwar stories\b|\bmy word\b|\bbeen there\b|\blast time\b|\bto (?:call|ask|ring) about\b|\bask about (?:me|us)\b|\byou can (?:call|ask|ring)\b|\b(?:other|old|past|earlier) (?:companies|clients|seats|jobs|teams|shops|places)\b|\bwent well\b|\bexamples\b/, "proof", 12],
  // How the time runs, and what a week is like.
  [re(`\\bhow (?:it|this|that|(?:the|your|our|my|these) (?:[a-z\\d-]+ ){0,3}[a-z]+)(?:'d|'ll| would| will| might)? (?:go|goes|runs?|unfolds?|plays? out|rolls? out)\\b|\\bwhat happens (?:when|first|in (?:month|week))\\b|\\bwhen (?:things|what) (?:happens?|gets? done)\\b|\\b(?:running|in) order\\b|\\b(?:what|which) order\\b|\\bfirst things first\\b|\\bstep by step\\b|\\b(?:day|week|month) by (?:day|week|month)\\b|\\bthe (?:route|sequence|path)\\b|\\bget there\\b`), "plan", 11],
  [re(`\\bthe (?:first|next|last) (?:${LONG} )?(?:days?|weeks?|months?|quarters?|year)\\b|^(?:${LONG} ){1,2}(?:days?|weeks?|months?|quarters?)\\b(?! (?:to|from|now))`), "plan", 9],
  [/\b(?:a|an|my|your|our|each|every|any|normal|typical|usual) (?:[a-z]+ )?(?:day|week|month|monday|tuesday|wednesday|thursday|friday)\b(?! from now| by)|\bhow (?:i|we)(?:'d| would|'ll| will)? (?:like to work|work|show up|run things|talk|keep|stay)\b|\breach (?:me|us)\b|\bhear from (?:me|us)\b|\bin touch\b|\bworking with (?:me|us)\b|\bexpect from (?:me|us)\b/, "how", 12],
  // What will be true.
  [/\b(?:year|months?|weeks?|quarters?) from (?:now|today|here)\b|\b(?:should|will|has to|must|ought to) be (?:true|different|better|fixed|done|in place|possible)\b|\bwhat(?:'s| is| will be)? (?:different|better)\b|\bfinish line\b|\baim(?:ing)? (?:at|for)\b|\bwhat (?:we're|i'm|you're|we are|i am) after\b|\b(?:i|we)(?:'d| would)? (?:want|like|love) (?:us|you|it|this|things|your|the) \b|\bthere to (?:protect|fix|change|win|move|prove)\b|\bbe able to\b|\bat the end\b|\b(?:winning|done|good|great|better|success|finished) (?:[a-z]+ ){0,2}looks?\b/, "outcomes", 13],
  [/\bwhat (?:will )?changes?\b(?! (?:to|in) )|^the (?:goal|aim|point|prize|target)\b|\bif this works\b|\bwhere (?:we|you|this|it|things)(?:'ll|'d| will| would)? (?:lands?|ends? up|gets? (?:you|us)|takes? (?:you|us))\b/, "outcomes", 10],
  // What is going on there.
  [/\bgoing on\b|\bwhere it hurts\b|\bmess\b|\bwhat (?:i|we)(?: think (?:i|we))? (?:saw|found|see|noticed|heard|learned|make of)\b|\bwhat(?:'s| is) (?:really |actually )?(?:broken|wrong|stuck|hurting|happening|not working|in the way)\b|\bwhat keeps\b|\bhow (?:you|we) got here\b|\bas (?:i|we) see it\b|\bas far as\b|\bwhy (?:you|we)(?:'re| are)? (?:called|calling|reading|talking|here|asked|rang)\b|\bstory so far\b|\bup against\b|\bthe thing (?:about|with)\b|\byour world\b|\bwhat (?:hurts|isn't working|is not working)\b/, "heard", 12],
  // What is on the table.
  [re(`\\bwhat (?:${U} )(?:buy(?:ing)?|get(?:ting)?|have|receive|paying for|walk away with)\\b|\\bwhat(?:'s| is| gets) (?:done|covered)\\b|\\bin the box\\b|\\bon (?:my|our) (?:desk|list|plate)\\b|\\bon the hook for\\b|\\bwhat ${IW}(?: be)? (?:do|doing|own|handle|run|take|cover|look after|fix|build)\\b|^(?:the|my|our|your) (?:job|work|to-do list|remit|brief)\\b`), "scope", 10],
  [/\bwhat (?:your|the|a|an|our) (?:[a-z-]+ ){1,4}(?:does|do|is|are|covers|means)\b/, "scope", 11],
  // Who, for how much, on what rules.
  [/^who(?:'s|'d| is| would| am| are| you'd| you'll)?\b|\ba bit about\b|^my story\b|^why me\b|\bwhere (?:i|we) come from\b|\b(?:the )?(?:people|person|three|two|one) (?:i|we|you)(?:'d| would|'ll| will)? (?:put|get|meet|work|send|bring|have|be)\b|\bpeople (?:on|behind) (?:your|this|the)\b|\b(?:i'm|i am|my name is) \p{L}+$|^meet \p{L}+$/u, "person", 11],
  [/\bthe (?:damage|bill|ask)\b|\b(?:i|we) charge\b|\b(?:dollars|cash|equity)\b|\bhow much\b|^(?:my |the |our )?(?:day )?(?:rates?|fees?|costs?|prices?)$|^pick (?:one|a|your)\b|\bways to (?:do|buy|pay)\b|\bwhat (?:this|it) (?:runs|comes to)\b/, "price", 10],
  [/\b(?:boring|dull|dry) (?:bits?|parts?|stuff|page)\b|\b(?:small|fine) print\b|\bpaperwork\b|\b(?:house|ground|the) rules\b|\bpart ways\b|\bhow (?:we|it|this) ends?\b|\b(?:both|all) agree\b|\bif (?:it|this) (?:doesn't|does not) work(?: out)?\b/, "terms", 11],
  // The last word.
  [/^so\b.{0,14}$|\bwhat (?:now|next)\b|\bwhat (?:happens|to do) (?:now|next)\b|\bsay (?:the word|yes|go|when)\b|^if (?:you|this|it|that|we|all)(?:'re| are| is| feels?| looks?| sounds?| want| like| would like)?\b.{0,40}\b(?:in|ready|right|good|content|happy|keen|ahead|fits?|agree|game|sense|interested|this)$|\bready (?:when|to|if)\b|^ready\b|\byour move\b|\bover to you\b|\b(?:get going|go ahead)\b|\bsounds? (?:good|right)\b|^let'?s\b|\bfrom here$|\bwant to start\b|^shall we\b|^(?:yes|no)\b/, "next", 12],
  [/^(?:agreed|signed|accepted|deal)$|\bdotted line\b|\bshake on\b/, "sign", 11],
  [/\btl ?dr\b|\bnutshell\b|\bin (?:one|a) (?:breath|line|page|paragraph|minute)\b|\bon one page\b|\bthe gist\b|\bbottom line\b|\bthe (?:short|quick|one[- ]minute|\d+[- ]second) (?:version|answer|story)\b|\bif you only\b/, "cover", 12],
  [/^(?:hi|hello|hey|dear|morning|good morning) (?!.*\bi(?:'m| am)\b)[\p{L}.' -]{2,30}$|^\p{L}+, (?:hi|hello|hey)$|^first, thank\b|\bgood to (?:meet|talk|see|speak)\b|^a (?:quick )?note\b|\bbefore you read\b/u, "letter", 13],
];

const heading = (s: string) =>
  s
    .replace(/^\s*(?:section|part|article|appendix|exhibit|schedule)?\s*(?:\d+(?:\.\d+)*|[A-Z]|[IVX]+)\s*[.):·–—-]+\s+/i, "")
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[^\p{L}\d\s'&%$,.!?/-]/gu, " ")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/[\s,.:!?-]+$/, "")
    .trim();

type Scores = Partial<Record<Part, number>>;
/** What a heading's words point to. Only the strongest sign of each part counts. */
function headScores(title: string): Scores {
  const t = heading(title);
  const out: Scores = {};
  if (t) for (const [re, p, n] of [...HEADS, ...TALKS]) if (n > (out[p] ?? 0) && re.test(t)) out[p] = n;
  // "Dana," over a page is how a letter opens.
  if (/^\s*\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?,\s*$/u.test(title)) out.letter = 13;
  // "Why Larkfield Energy" is the case for the firm it names.
  const why = title.match(/^\s*why\s+(?:choose |partner with |work with |hire )?(\p{Lu}[\p{L}&'’-]*)/iu);
  if (why && /^\p{Lu}/u.test(why[1]) && !isWord(why[1]) && !/\b(?:now|today|needs?|should)\b/.test(t)) (out.about = 11), delete out.heard;
  // "Larkfield Responsibilities" and "Responsibilities of Larkfield" are the client's, "Consultant responsibilities" the member's.
  if (/\bresponsibilities\b/.test(t) && !out.needs) {
    if (/\b(?:consultant|contractor|provider|advisor|our|my|vendor|firm|fractional|leader|officer|c[a-z]o)\b/.test(t)) out.scope = 9;
    else if (words(title).some((w) => /^\p{Lu}/u.test(w) && !isWord(w))) out.needs = 9;
  }
  return out;
}
const best = (s: Scores): [Part, number] | null => (Object.entries(s) as [Part, number][]).sort((a, b) => b[1] - a[1])[0] ?? null;

/** The part a heading names, or null when the words say nothing Merlin knows. */
export function partNamed(title: string): Part | null {
  if (/\bcontents\b/i.test(title)) return "other";
  const b = best(headScores(title));
  return b && b[1] >= 4 ? b[0] : null;
}

/** Lines to sign on: a rule to write over, or "Name:", "Date:" at the start of a line or a cell. */
const SIGNS = /(?:^|\| ?)(?:## )?(?:signature|signed|by|name|title|date|print(?:ed)? name|accepted by|agreed(?: and accepted)?(?: by| for)?)\s*:?\s*(?=_{2,}|\||$)|(?:^|\| ?)(?:signature|by|name|title|date)\s*:\s*(?=\S)|_{8,}|\bin witness whereof\b/gim;
const LEGAL = /\b(shall|hereby|herein|thereof|hereunder|pursuant|indemnif\w+|governing law|notwithstanding|severab\w+|whereas|covenants?|liab(?:le|ility)|warrant(?:s|y|ies)|assigns?|terminat\w+|breach|arbitration|jurisdiction|confidential information)\b/gi;
/** With the letters and the code that say which money it is: "C$8,400", "CAD 8,400", "$8,400 AUD". */
export const MONEY = /(?:(?:\b(?:US|CA|AU|NZ|HK|SG|C|A|S|R)|\b(?:USD|CAD|AUD|NZD|HKD|SGD)\s?)?[$€£]|\b(?:CAD|AUD|NZD)\s?(?=\d))\s?\d+(?:,\d{2,3})*(?:\.\d+)?\s?(?:k|m|mm|million|billion)?\b(?:\s?(?:(?:CAD|AUD|NZD|HKD|SGD|USD)\b|\((?:CAD|AUD|NZD|HKD|SGD|USD)\)))?/gi;
const COUNT_WORD = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)";
/** An amount in words: "nine thousand dollars". */
export const IN_WORDS = `\\b${COUNT_WORD}[\\s-]+(?:(?:${COUNT_WORD}|and)[\\s-]+){0,8}(?:(?:US|Canadian|Australian|New Zealand)\\s)?(?:dollars|euros|pounds)\\b`;
/** An amount as a contract says it, in words and then in figures: "four thousand dollars ($4,000.00)". Both are one amount. */
export const CASH = new RegExp(`${IN_WORDS}\\s*\\(\\s*(?:${MONEY.source})\\s*\\)|${MONEY.source}`, "gi");
const SAID_NUMBER = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)";
/** Money in words with what it buys: "six and a half thousand a month". */
export const MONEY_SAID = new RegExp(`\\b(?:half a|a|${SAID_NUMBER})[\\s-]+(?:(?:${SAID_NUMBER}|half|quarter|a|and)[\\s-]+){0,5}(?:hundred|thousand|grand)(?:[\\s-]+(?:${SAID_NUMBER}|hundred|and))*(?=\\s+(?:a|per|each|every)\\s+(?:month|week|day|hour|quarter|year)\\b)`, "gi");
/** Money with what it buys: a month, an hour, the whole job. */
const FEE = /[$€£]\s?\d[\d,.]*\s?k?(?:\s*(?:\||USD))?\s*(?:per|a|an|\/|each)?\s*\/?\s*(?:mo\b|month|hour|hr\b|week|day\b|quarter|year|project)|\bhours for [$€£]\s?\d|\b(?:monthly fee|monthly retainer|per month|per hour|hourly rate|day rate|fixed (?:fee|price)|retainer of|total (?:fee|price|investment|cost)|(?:fee|price|retainer|investment) (?:is|of)|in total)\b/gi;
const SAID = /\b(?:when we (?:spoke|talked|met)|you (?:said|told|mentioned|asked|shared|described)|our (?:calls?|conversations?|meetings?|visit)|we (?:talked|spoke|met)\b|from our call|first call|based on (?:our|my|a review)|i (?:spent|saw|read)|this is what (?:i|we|they)|what they show)\b/gi;
const TROUBLE = /\b(?:late|stuck|lost|losing|slipped|flat|dropped|nobody|no one|behind|missed|quiet|costs? you|wait(?:s|ing|ed)?|slow(?:er)?|never|not enough|too (?:few|many|much|long)|without|doesn(?:'|’)t|don(?:'|’)t|isn(?:'|’)t|can(?:'|’)t|haven(?:'|’)t|has no|have no|left|leave|leaving|problem|trouble|struggl\w+|expired|open findings?)\b/gi;
const TARGET = /\b(?:up from|down from|from [$€£]?\d[\d.,%kKmM]*[^.\n]{0,20} to [$€£]?\d|(?:under|above|below|over|within|at least|less than|more than) [$€£]?\d|by the (?:end|middle|start) of|by (?:january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|next)|in hand|will have|every \w+ (?:visible|on time))\b/gi;
const RESULT = /\b(?:went|grew|rose|fell|dropped|cut|moved|improved|increased|reduced|saved|raised|doubled|tripled|brought|closed|hired|built|rebuilt|helped|won|launched)\b[^.\n]{0,80}(?:\d|half|double|triple)/gi;
const QUOTED = /[“"][^”"\n]{20,400}[”"]/g;
const STEP = /^(?:## )?(?:- )?(?:▼\s*)?(?:phase|month|week|day|step|sprint|quarter|stage|first|by day|days)s?\s*(?:\d|one|two|three|i\b|\()/gim;
const MONTH_LINE = new RegExp(`^(?:## )?(?:- )?${MONTH}(?:$| to | and |[:.,]| \\d)`, "gim");
const RHYTHM = /\b(?:(?:mon|tues|wednes|thurs|fri)days?|every (?:week|month|morning|day|other|\w+day)|weekly|daily|biweekly|once a (?:week|month)|stand-?up|office hours|slack|(?:days|hours) (?:a|per|each) (?:week|month)|on site|remote(?:ly)?|check-?ins?|call me)\b/gi;
const NEED = /\b(?:access|log ?ins?|credentials|(?:an?|one|two|\d+) (?:hour|morning|day|minutes?)s? (?:a|each|per|every) (?:week|month|day)|minutes (?:a|with|each)|point of contact|day to day contact|sponsor|authority|(?:a )?yes or no|decisions? (?:on|within)|repl(?:y|ies) (?:to|within)|introductions? to|permission|last (?:year|six|three|two)|copies? of|exec(?:utive)? sponsor|available)\b/gi;
const BIO = /\bI(?:'|’)?m (?:an? |[\p{Lu}])|\bI (?:am an?|ran|was|spent|led|built|started|founded|opened|taught|worked|have (?:led|run|worked|spent))\b|\bI(?:'|’)ve (?:been|done|led|run|worked|spent)\b|\b(?:\d+|\p{L}+) years\b|\b(?:former|previously|before that|career|degree|MBA|CPA|certified)\b|\b(?:has|have) (?:led|spent|worked|served|trained|turned)\b/giu;
const FIRMS = /\bwe are an?\b|\bfounded (?:in|by)\b|\bsince (?:19|20)\d\d\b|\bour (?:firm|clients|practice|company|mission|professionals)\b|\bwe (?:only )?(?:work|partner|serve|started|specialize|focus)\b|\bis an? (?:\p{L}+ ){0,3}(?:firm|company|agency|practice|consultancy)\b/giu;
const RULES = /\b(?:(?:days|weeks)(?:'|’)? (?:written )?notice|\d+ days|invoic\w+|due (?:in|within|on|upon)|net \d+|owns?\b|belongs? to|yours to keep|property of|confidential\w*|NDA|insurance|expenses|travel|mileage|either (?:of us|side|party)|both parties|terminate|end (?:this|it|the engagement)|cancel|month to month|competitors?|stays? (?:between|in|inside|with me)|late (?:fee|payment)|liab\w+|responsible for)\b/gi;
const GO = /\b(?:reply|sign(?:ed|ing)?\b|counter-?sign|kick ?off|start(?:s|ing)? (?:on|with|date)|first day|call me|send (?:it|the other|me|questions|you)|say(?:s)? (?:yes|go)|let(?:'|’)s go|agreement|see you|pick a (?:day|date|time|morning)|begins? on|questions)\b/gi;
const NOT = /\b(?:not (?:part|included|covered|in)|does not include|do(?:es)? not|outside|exclud\w+|don(?:'|’)t|won(?:'|’)t|will not|separately|stays? with|except|unless|only if)\b/gi;
const DO = /^(?:- )?(?:\d+(?:\.\d+)*[.)]?\s+)?(?:lead|run|build|own|manage|hire|train|coach|set|design|create|write|review|prepare|develop|deliver|oversee|provide|support|attend|introduce|redesign|send|draft|monthly|weekly|quarterly|implement|maintain|monitor|product|new|one|two|a|an|the|help(?:ing)?|coaching|hiring|training|profit|google|reporting?|plan|search|office|five)\b/gim;
const count = (re: RegExp, s: string) => (s.match(re) ?? []).length;

/** The kinds the words of a part are counted for, beside its title. */
const BY_WORDS: readonly Part[] = ["heard", "outcomes", "plan", "how", "needs", "person", "about", "terms", "next", "out", "scope"];

export interface PartGuess {
  part: Part;
  /** How sure: "named" by its heading, "read" from what it holds, or neither. */
  by: "named" | "read" | "guess";
}
export interface PartPlace {
  /** The small words set above the heading ("THE SITUATION"). */
  label?: string;
  /** Which part this is, of how many. */
  at?: number;
  of?: number;
}

/** What a part is, from its heading, its label, what it holds and where it stands. */
export function partOf(title: string, body: string, place: PartPlace = {}): PartGuess {
  const n = Math.max(1, words(body).length);
  const legal = count(LEGAL, body);
  const head = headScores(title);
  // "Schedule 1: Statement of Work" says what paper it is, not what this part of it is for.
  const label = place.label && !/\b(?:statement of work|scope of work|sow|proposal|agreement|contract)\b/i.test(place.label) ? headScores(place.label) : {};
  const named = best(head);
  if (/^(?:table of )?contents$/i.test(heading(title))) return { part: "other", by: "named" };
  const signs = count(SIGNS, body);
  // A short part made of lines to sign on is where they sign, whatever it is called.
  if (n < 170 && signs >= 2 && !(head.next && n > 40 && signs < 4)) return { part: "sign", by: named?.[0] === "sign" ? "named" : "read" };
  // Pages of legal words are the agreement, whatever each clause is called.
  if (legal >= 6 && legal / n > 0.018 && n > 160 && !(named && named[1] >= 9 && /^(?:price|sign|terms)$/.test(named[0]) && n < 420)) return { part: "agreement", by: named?.[0] === "agreement" ? "named" : "read" };
  const s: Record<Part, number> = Object.fromEntries(PARTS.map((p) => [p, 0])) as Record<Part, number>;
  for (const [p, v] of Object.entries(head) as [Part, number][]) s[p] += v;
  // What stands above it only helps when its own words say little. But over a headline that is a sentence ("One book the
  // team can trust."), a small label that names the part says what it is.
  const told = best(label);
  const sentence = words(title).length >= 4 && (/[.!?]$/.test(title.trim()) || /^\p{Ll}/u.test(title.trim()));
  const leads = !!told && told[1] >= 8 && sentence;
  if (leads) for (const [p, v] of Object.entries(head) as [Part, number][]) s[p] -= v * 0.7;
  for (const [p, v] of Object.entries(label) as [Part, number][]) s[p] += v * (leads ? 1 : named && named[1] >= 7 ? 0.12 : 0.8);
  const titled = { ...s };
  /** How thick a sign lies in the text: hits for each 100 words, held to a most. */
  const per = (re: RegExp, most: number, weight: number) => Math.min(most, (count(re, body) / Math.max(40, n)) * 100 * weight);
  const lines = Math.max(1, body.split("\n").length);
  const inWords = count(MONEY_SAID, body);
  const fees = count(FEE, body) + inWords;
  const money = count(MONEY, body) + inWords;
  s.price += Math.min(7, fees * 2.4) * (n < 260 ? 1 : 0.6) + (money >= 2 && n < 160 ? 2 : 0) - (money ? 0 : 6);
  s.heard += per(SAID, 5, 1.6) + per(TROUBLE, 4, 0.7);
  s.outcomes += per(TARGET, 5, 0.9) - (count(RESULT, body) >= 2 && count(QUOTED, body) ? 3 : 0);
  const quotes = count(QUOTED, body);
  s.proof += per(RESULT, 5, 1.1) + (quotes ? 1.5 : 0);
  s.plan += Math.min(7, (count(STEP, body) + count(MONTH_LINE, body)) * 2.2);
  s.how += per(RHYTHM, 4.5, 0.9);
  s.needs += per(NEED, 4, 1);
  s.person += per(BIO, 6, 1.6) - (count(BIO, body) ? 0 : 2);
  s.about += per(FIRMS, 6, 2);
  s.terms += per(RULES, 7, 1.1);
  s.next += per(GO, 5, 1.1);
  s.out += per(NOT, 3.5, 0.8);
  s.scope += Math.min(3.5, (count(DO, body) / lines) * 4);
  // Who does what and when, sentence by sentence, says more than how thick the words lie.
  for (const p of BY_WORDS) s[p] = titled[p] + (s[p] - titled[p]) * 0.6;
  for (const [p, v] of Object.entries(signsOf(body)) as [Part, number][]) s[p] += v * 0.9;
  // Two clients by name with what happened there, or one with the words they said of it, is past work whatever it is called.
  const cases = casesIn(body);
  if (cases) s.proof += (cases >= 2 ? 7 : quotes ? 5 : 1) * (named && named[0] !== "proof" && named[1] >= 8 ? 0.4 : 1);
  // A client's name set small above what happened there ("Pinecrest Labs" over "9 days to 2").
  if (place.label && !best(label) && words(place.label).length <= 5 && words(place.label).some((w) => /^\p{Lu}/u.test(w) && !isWord(w)) && (/\d|half|double|zero/i.test(title) || count(RESULT, body) || quotes)) s.proof += 7;
  // Where it stands: a proposal opens with the client and ends with what to do next.
  if (place.of && place.at !== undefined && place.of > 3) {
    const at = place.at / (place.of - 1);
    if (at < 0.4) s.heard += 1.2;
    if (at < 0.55) s.outcomes += 0.8;
    if (at > 0.8) s.next += 1.2;
    if (at > 0.45) (s.terms += 0.6), (s.price += 0.6), (s.proof += 0.4);
    if (place.at <= 1) s.cover += 1.5;
  }
  if (/^(?:## )?(?:dear|hi|hello)\b[^\n]{0,60},?$/im.test(body.slice(0, 400)) || /^(?:sincerely|warmly|best|regards|kind regards|yours|respectfully|cheers)\b[^\n]{0,20}$/im.test(body)) s.letter += n > 40 ? 9 : 0;
  // "Background" over the years they have worked is their own, not the client's.
  if (/^(?:my |our )?background$/.test(heading(title)) && count(BIO, body)) s.person += 7;
  s.other = 3.2;
  s.agreement -= 1;
  const [part, v] = (Object.entries(s) as [Part, number][]).sort((a, b) => b[1] - a[1])[0];
  if (part === "other" || v < 3.2) return { part: "other", by: "guess" };
  return { part, by: (head[part] ?? 0) >= 4 || (label[part] ?? 0) >= 6 ? "named" : "read" };
}
