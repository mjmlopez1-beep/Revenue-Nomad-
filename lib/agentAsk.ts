/**
 * One-tap "Ask Claude" and "Ask ChatGPT" links for emails and Slack: each opens a new chat with a
 * question about one item already filled in (the member reads it, then sends it themselves).
 *
 *   Claude:  https://claude.ai/new?q=<question>   (a new chat with the question filled in)
 *   ChatGPT: https://chatgpt.com/?q=<question>    (the same)
 *
 * Only for members with agent access (the trial, Pro and Close: not Free, lib/billing gated). The question
 * holds only words the member already sees in that same message: a company's name only when it is open to
 * them (a locked company is never named; its question uses the company's free facts instead), never a
 * person's name or address, never a number that isn't in the message. Short: capped at ASK_MAX characters.
 */
import { gated, type PlanRecord } from "./plan";

export const CLAUDE_ASK = "https://claude.ai/new?q=";
export const CHATGPT_ASK = "https://chatgpt.com/?q=";
export const ASK_MAX = 300;

/** Whether the member's emails and Slack messages carry the links: agent access (not Free while billing is live). */
export function agentAsk(rec: PlanRecord | null | undefined, nowMs = Date.now()): boolean {
  return !gated(rec ?? undefined, nowMs);
}

const clean = (q: string) =>
  q
    .replace(/\s*\u2013\s*/g, " to ")
    .replace(/\s*\u2014\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, ASK_MAX);

export interface AskLinks {
  claude: string;
  chatgpt: string;
}

export function askLinks(question: string): AskLinks {
  const q = encodeURIComponent(clean(question));
  return { claude: `${CLAUDE_ASK}${q}`, chatgpt: `${CHATGPT_ASK}${q}` };
}

/**
 * The question about one item. `company`: the name only when the member can see it, else null (then
 * `about`, the company's free facts as the member sees them, says which one, and Merlin finds it by the
 * same facts). `what`: the item as the message words it ("an open Sales role", "a new fractional hire").
 */
export function askAbout(x: { company: string | null; about?: string | null; what: string }): string {
  const who = x.company ? x.company : x.about ? `the locked company (${x.about})` : "this company";
  return clean(`Using Merlin: ${who} has ${x.what}. Should I go after it, and what is my best way in? Prep me and draft a first note.`);
}

/** A question about an open role as the weekly email lists it: its title and free facts, never the company. */
export function askRole(x: { title: string; meta?: string | null }): string {
  return clean(`Using Merlin: an open fractional role, ${x.title}${x.meta ? ` (${x.meta})` : ""}. Is it a fit for me, and what is my best way in? Prep me and draft a first note.`);
}

/** A question about a line the member already reads in an alert (it is shown to them as is). */
export function askAboutLine(line: string): string {
  return clean(`Using Merlin, about this alert: "${line}". Should I act on it, and what is my best way in? Prep me and draft a first note.`);
}
