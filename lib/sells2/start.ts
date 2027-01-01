/**
 * When the second reader may start, and what the privacy policy says of it. Pure but for the policy's own version.
 *
 * Privacy 1.11 is the first version that says companies' own pages go to Anthropic. Nothing is sent, by a run or by the
 * test, before 1.11 has started for everyone who joined earlier. The pages themselves (/privacy and /data) are 1.11's to
 * write (lib/policy): the words below are the one copy of what this reader needs said.
 */
import { POLICY, atLeast, dayWords } from "../policy/core";

const SAID_FROM = "1.11";
/** Read through here, so a check can stand on another day. */
export const policyNow = { get: (): { version: string; starts: string } => POLICY };
/** Why the reader can't start yet, or null when it can. */
export function notYet(nowMs = Date.now()): string | null {
  const p = policyNow.get();
  if (!atLeast(p.version, SAID_FROM)) return `Nothing can start before Privacy ${SAID_FROM}, which has no day yet.`;
  return new Date(nowMs).toISOString().slice(0, 10) >= p.starts ? null : `Nothing can start before ${dayWords(p.starts)}, when Privacy ${p.version} starts for everyone.`;
}

/** For Privacy 1.11 and /data, to be said while sells2Any() (lib/sells2/config.ts). */
export const SELLS2_SAYS = {
  /** In the list of outside companies, under Anthropic. */
  gets: "The words of companies' own public web pages, with the page's address, to read what a company does and who it sells to. Merlin first takes out the names, emails and phone numbers it finds on them. Nothing about you or any member goes with it.",
  /** Under "Changes to this policy". */
  change: "Company websites. Merlin sends the words of companies' own public pages to Anthropic's API to read what each company does and who it sells to. Nothing about a member goes with them.",
  /** Beside "We never use any data to train AI models", where the policy says when Merlin calls a model. */
  also: "Merlin also sends Anthropic's API the words of companies' own public web pages, to read what they do and who they sell to. Nothing about a member goes with them.",
  /** On /data, under "When an AI model is used". */
  data: "Merlin also uses an AI model to read what a company does and who it sells to. The words of the company's own public pages (its homepage, and its pricing and industries or customers pages) go to Anthropic's API with the pages' addresses. Merlin first takes out the names, emails and phone numbers it finds on them. Nothing about a member goes with them. Merlin keeps an answer only when the sentence it came from is on the page.",
} as const;
