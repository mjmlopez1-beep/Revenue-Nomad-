/**
 * What each part of a proposal is for. The heading says most of it; where it doesn't, what the part
 * holds does (legal words, prices, people with titles, before and after numbers). Pure.
 */
import { words } from "./doc";

/** The parts Merlin knows. Everything else a member writes is kept whole, as "other". */
export const PARTS = ["cover", "letter", "heard", "outcomes", "plan", "how", "scope", "out", "needs", "risks", "person", "about", "proof", "price", "terms", "agreement", "sign", "next", "other"] as const;
export type Part = (typeof PARTS)[number];

/** Checked in this order: the exact ("Out of scope", "Payment terms") before the general ("scope", "terms"). */
const NAMES: [RegExp, Part][] = [
  [/\b(table of contents|contents)\b/i, "other"],
  [/\b(cover letter|letter of (?:transmittal|introduction)|transmittal)\b/i, "letter"],
  [/\b(out[- ]of[- ]scope|exclusions?|excluded|not included|what(?:'|’)?s not|scope line|limitations? of (?:scope|services)|exceptions?)\b/i, "out"],
  [/\b(what (?:i|we) need|client (?:responsibilities|obligations|inputs?|commitments?|duties)|your responsibilities|responsibilities of (?:the )?(?:client|company|customer|city|town|school)|needed from|from you(?:r team)?|access)\b/i, "needs"],
  [/\b(assumptions?|dependencies|constraints|success factors|risks|risk (?:factors|register|mitigation|sharing)|what could (?:slow|go wrong))\b/i, "risks"],
  [/\b(intellectual property|liability|indemni\w+|insurance|warrant(?:y|ies)|confidential\w*|non[- ]?solicit\w*|terminat\w+|governing law)\b/i, "terms"],
  [/\b(signatures?|sign[- ]?off|acceptance|accept(?:ed)? (?:and|by)|authori[sz]ation|agreed (?:and|to)|execution page|in witness)\b/i, "sign"],
  [/\b(next steps?|getting started|how to (?:start|proceed)|to (?:get started|move forward)|call to action|ready to)\b/i, "next"],
  [/\b(case stud(?:y|ies)|success stor(?:y|ies)|testimonials?|references?|proof|results we|track record|clients? say|what (?:our )?clients|relevant (?:experience|work|projects?)|past (?:performance|projects?|work)|similar (?:work|projects?|engagements?)|previous (?:work|clients?)|selected work|portfolio)\b/i, "proof"],
  [/\b(payment terms|payment schedule|invoic\w+|billing)\b/i, "terms"],
  [/\b(investment|pricing|prices?|fees?|(?:monthly |ongoing )?retainer|costs?|budget|rates?|commercials?|compensation|retainer options?|packages?|what it costs|engagement options?|value and price)\b/i, "price"],
  [/^(?:the |our |your )?team$|\b(meet (?:the|your)|your (?:operator|team|lead|leader|fractional)|the team|our team|project team|team members?|key (?:personnel|contacts|staff)|personnel|bios?|biograph\w+|resumes?|résumés?|who (?:i am|we are|you)|about (?:me|the (?:author|consultant))|staffing|subcontractors?|proposed team|leadership team|qualifications? of)\b/i, "person"],
  [/\b(about(?: us| the (?:firm|company))?|firm (?:profile|overview|qualifications?)|company (?:profile|overview|background)|organi[sz]ational overview|our (?:firm|story|company|qualifications?|experience|difference)|qualifications?|experience|why (?:us|me|partner|choose|work with|fractional)|the \w+ difference|credentials|expertise|capabilities)\b/i, "about"],
  [/\b(what (?:we|i) heard|what you (?:told|said|shared)|understanding|current (?:state|situation|challenges?)|where (?:you|your|things) \w*|the (?:situation|problem|challenge|opportunity|context)|situation|background|challenges?|problem|pain points?|context|diagnosis|assessment of|findings|summary of needs|your needs|the need|why now|purpose|(?:is|are) (?:actually )?asking for|asking for)\b/i, "heard"],
  [/\b(success (?:measures|metrics|criteria)|kpis?|outcomes?|objectives?|goals?|what (?:this|the) (?:engagement|work) will|what (?:we are|we're|i am) trying|what success|expected (?:impact|results?|benefits?)|impact|benefits?|value|roi|return on|business case|the path forward|vision|targets?|what (?:will )?change)\b/i, "outcomes"],
  [/\b(road ?map|timeline|milestones?|30.?60.?90|first (?:30|60|90|\d+) (?:days|weeks)|90[- ]day|phases?|phased|work ?plan|plan of (?:work|action)|project plan|schedule|implementation|onboarding|transition plan|sprints?|week by week|month by month|weeks? \d)\b/i, "plan"],
  [/\b(how (?:i|we)(?:'ll| will)? work|working (?:together|model|rhythm)|cadence|operating (?:rhythm|model|cadence)|communication|governance|meetings?|reporting|engagement model|delivery model|service delivery|availability|time commitment|format|collaboration|location and time|time of work|place of (?:work|performance)|continuity|stakeholder engagement)\b/i, "how"],
  [/\b(scope|deliverables?|services?|workstreams?|what (?:you|you'll|you will) get|what(?:'|’)?s included|included|activities|tasks|responsibilities|areas of focus|focus areas|role (?:profile|description)?|statement of work|sow|support)\b/i, "scope"],
  [/\b(approach|methodology|method|solution|recommend\w*|strategy|our plan|process|philosophy|framework|playbook)\b/i, "how"],
  [/\b(terms?|conditions|termination|cancell?ation|confidential\w*|notice|renewal|duration|commercial terms|legal|ownership|intellectual property|insurance|indemni\w+|liability|non[- ]?solicit\w*|warrant\w*)\b/i, "terms"],
  [/\b(agreement|contract|engagement letter|msa|articles? [ivx\d]+)\b/i, "agreement"],
  [/\b(conclusion|closing|thank you|in closing)\b/i, "next"],
  [/\b(proposal|introduction|overview|executive summary|summary|at a glance|welcome)\b/i, "cover"],
  [/\b(offerings?|add[- ]?ons?|optional|director|controller|officer|head of|leader(?:ship)?|v?C[EFORMTP]O|CISO)\b/i, "scope"],
];

/** The part a heading names, or null when the words say nothing Merlin knows. */
export function partNamed(heading: string): Part | null {
  const t = heading.replace(/^\s*(?:section|part|article|appendix|exhibit|schedule)?\s*(?:\d+(?:\.\d+)*|[A-Z]|[IVX]+)\s*[.):·–—-]+\s+/i, "").replace(/[’]/g, "'").trim();
  for (const [re, p] of NAMES) if (re.test(t)) return p;
  return null;
}

const SIGNS = /\b(?:signature|signed|in witness whereof|authorized (?:by|representative)|by:\s*_{2,}|name:\s*_{2,}|date:\s*_{2,}|accepted by)\b|_{8,}/gi;
const LEGAL = /\b(shall|hereby|herein|thereof|hereunder|pursuant|indemnif\w+|governing law|notwithstanding|severab\w+|whereas|covenants?|liab(?:le|ility)|warrant(?:s|y|ies)|assigns?|terminat\w+|breach|arbitration|jurisdiction|confidential information)\b/gi;
export const MONEY = /(?:US)?[$€£]\s?\d[\d,]*(?:\.\d+)?\s?(?:k|m|mm|million)?\b/gi;
const PCT = /\b\d+(?:\.\d+)?\s?%/g;
const RESULT = /\b(?:from|was)\s+[$€£]?\d[\d,.]*\s?(?:%|k|m|x|days?|weeks?|hours?)?\s+to\s+[$€£]?\d|→|\b(?:grew|increased?|reduced?|cut|saved?|raised?|doubled|tripled|improved?)\b[^.\n]{0,60}\d/gi;
const QUOTED = /[“"][^”"\n]{25,400}[”"]\s*(?:\n|\s)*[-–—~|]?\s*[A-Z][a-z]+ [A-Z][a-z]+/g;
const TITLED = /\b[A-Z][a-z'’-]+ (?:[A-Z]\. )?[A-Z][a-zA-Z'’-]+(?:, (?:CPA|MBA|PhD|JD|CISSP|PMP|SPHR|SHRM-CP|PHR)[A-Za-z, -]*)?\s*[\n|,–—-]+\s*(?:Senior |Executive |Managing |Associate |Vice |Founding |Fractional |Chief )*(?:Partner|Manager|Director|Consultant|President|Founder|Principal|Associate|Controller|Officer|CEO|CFO|COO|CRO|CMO|CTO|CISO|Lead|Advisor)\b/g;
const count = (re: RegExp, s: string) => (s.match(re) ?? []).length;

export interface PartGuess {
  part: Part;
  /** How sure: "named" by its heading, "read" from what it holds, or neither. */
  by: "named" | "read" | "guess";
}

/** What a part is, from its heading and then what it holds. */
export function partOf(title: string, body: string): PartGuess {
  const n = Math.max(1, words(body).length);
  const legal = count(LEGAL, body);
  const named = partNamed(title);
  // A short part made of lines to sign on is where they sign, whatever it is called.
  if (named !== "sign" && n < 170 && count(SIGNS, body) >= 2) return { part: "sign", by: "read" };
  // Pages of legal words are the agreement, whatever each clause is called.
  if (legal >= 6 && legal / n > 0.018 && named !== "price" && named !== "sign") return { part: "agreement", by: named === "agreement" ? "named" : "read" };
  // "Value" over a table of fees is the price.
  if ((named === "outcomes" || named === "how" || named === "cover" || (named === "terms" && /fee|price|pricing|payment|cost/i.test(title)) || !named) && count(MONEY, body) >= 2 && /\b(?:monthly fee|per month|a month|\/ ?mo(?:nth)?|per hour|hourly|retainer|invoic\w+|total)\b/i.test(body) && n < 420) return { part: "price", by: "read" };
  if (named) return { part: named, by: "named" };
  if (count(QUOTED, body) >= 1) return { part: "proof", by: "read" };
  if (count(TITLED, body) >= 2) return { part: "person", by: "read" };
  if (count(RESULT, body) + count(PCT, body) >= 3) return { part: "proof", by: "read" };
  if (count(MONEY, body) >= 2 && n < 220) return { part: "price", by: "read" };
  return { part: "other", by: "guess" };
}
