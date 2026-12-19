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
