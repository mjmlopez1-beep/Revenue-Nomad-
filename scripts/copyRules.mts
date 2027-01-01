/**
 * The house copy rules as patterns, shared by the source scan (scripts/test-copy.mts) and the rendered-page
 * check (scripts/test-bar.mts), so both hold the same line.
 */

/** An em dash. */
export const EM_DASH = /—/;
/** "AI" as a word. Names that contain it (a function, an industry) are taken out first with AI_NAMES. */
export const AI_WORD = /\bAI\b/;
export const AI_NAMES = /\bAI GTM\b|Deep Tech \/ AI|AI go-to-market|AI program/g;
/** Machine words a member never reads, outside the surfaces where they connect their own tool. */
export const MODEL_WORDS = /\b(?:LLM|GPT|tokens)\b/;
/** The tool names allowed only where a member connects or uses their own. */
export const TOOL_WORDS = /\b(?:Claude|Clay)\b/;
/** Tired words. */
export const TIRED = /\bleverag(e|es|ing)\b|\bseamless(ly)?\b|unlock the power|\belevate[sd]?\b|\bsupercharg|\bgame[- ]changer|\bdelve\b|\bcutting[- ]edge\b|\bharness the\b/i;
/** Merlin's own system lines never say "we" or "us" ("We couldn't reach Merlin", "We'll email you", "Tell us"). */
export const WE = /\bWe couldn['’]t\b|\bWe['’]ll\b|\bTell us\b|\bAsk us\b|\bwrite to us\b|\bon our side\b|\bWe (?:have|found|already|check|never|didn(?:['’]|&apos;)t)\b/;
/** The owner's words for the prompt to bring in who you know (Google, LinkedIn, Claude or ChatGPT): "Connect your network", everywhere. */
export const NOT_NETWORK_WORDS = /Connect your contacts/i;
/** "we" anywhere in rendered words (the page check, where quotes and members' own words are taken out first). */
export const WE_ANY = /\b(?:[Ww]e|[Ww]e['’](?:ll|re|ve|d)|us|[Oo]ur|[Oo]urs)\b/;
/**
 * Two short sentences where one plain one says it (owner, Dec 25, 2026): "Your case study is done. You asked no one."
 * reads "A new case study is ready". Each pattern is one habit, kept narrow so help text and an error with its way out pass.
 */
export const TWO_BEAT: [name: string, pattern: RegExp][] = [
  ["a filler word, then the news", /^(?:Done|Got it|Thanks|Thank you|Noted|All set|Sent|Good|Well earned|One moment|One more step)\. (?=[A-Z$])/],
  ["one word, then a second sentence", /^(?:Saved|Undone|Voided|Disconnected|Removed|Kept|Logged|Verified|Declined|Updated|Connected|Approved|Following|Reported|Published|Live|Claimed|Set aside|Taken off|Left as it was|Not now)\. (?=[A-Z$])/],
  ["Merlin does this, you do that", /\bMerlin (?:drafts|finds|writes|watches|works|asks), you \w+/i],
  ["a sign-off or a slogan", /You asked no one|Nothing slips|Let them work|One tap and it stops|always in control|the moment to come back|Well earned|You can help each other|remembers it on every read|writes itself|Thank you for thinking of them|Yours can be the first|Your day starts here/i],
];
