/**
 * Whether a case study has real words in it (production audit 2026-12-07: a case of "dgfsg in cfgds"
 * read Ready and was offered in proposals). Pure: no I/O, safe on the client too.
 *
 *   readsAsWords(t)   at least MIN_CHARS characters and MIN_WORDS words, most of them words a person
 *                     writes (a vowel in each, no run of five consonants, no key held down), never
 *                     keyboard mash ("asdf", "qwerty", "dgfsg in cfgds")
 *   caseHasContent(c) the problem and what the member did both read as words
 *   caseReady(c)      stored as ready and has content: the status every screen, match and proposal uses.
 *                     A stored "ready" without content shows as a draft; nothing stored is rewritten.
 */

import { blankOf } from "../cases/blank";

export const MIN_CHARS = 20;
export const MIN_WORDS = 4;
/** The share of words that must read as words. */
const REAL_SHARE = 0.7;

/** Rows of a keyboard, for mash like "asdfgh" or "qwerty". */
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const SHORT_OK = new Set(["a", "i", "an", "at", "by", "in", "is", "it", "of", "on", "or", "to", "up", "we", "my", "no", "so", "do", "go", "us", "as", "be", "he", "me"]);

function keyboardRun(w: string): boolean {
  if (w.length < 4) return false;
  for (const row of ROWS) {
    for (let i = 0; i + 4 <= w.length; i++) if (row.includes(w.slice(i, i + 4))) return true;
  }
  return false;
}

/** One word reads as a word a person writes. Numbers and money ("$40k", "2024", "30%") count. */
export function realWord(raw: string): boolean {
  const w = raw.toLowerCase().replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, "");
  if (!w) return false;
  if (/^[$€£]?\d[\d.,]*(?:[kmb%x]|mm)?%?$/.test(w)) return true;
  if (!/\p{L}/u.test(w)) return false;
  // Letters outside a to z (another language): taken as written.
  if (/[^a-z0-9'’&.\-/%$]/.test(w)) return true;
  const letters = w.replace(/[^a-z]/g, "");
  if (!letters) return true;
  if (letters.length <= 2) return SHORT_OK.has(letters) || /\d/.test(w) || /^[A-Z]{2}$/.test(raw.replace(/[^A-Za-z]/g, ""));
  if (!/[aeiouy]/.test(letters)) return /^[A-Z]{2,6}s?$/.test(raw.replace(/[^A-Za-z]/g, "")); // an acronym: CRM, SDRs
  if (/[^aeiouy]{5,}/.test(letters)) return false;
  if (/(.)\1\1/.test(letters)) return false;
  if (keyboardRun(letters)) return false;
  return true;
}

/** Text that reads as words: long enough, enough words, and most of them real. */
export function readsAsWords(raw: unknown, minChars = MIN_CHARS, minWords = MIN_WORDS): boolean {
  const t = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (t.length < minChars) return false;
  const words = t.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length < minWords) return false;
  const real = words.filter(realWord).length;
  return real / words.length >= REAL_SHARE;
}

type CaseLike = Parameters<typeof blankOf>[0] & { status: string; answers: { problem: string; did: string }; text?: string | null; textBy?: string | null; page?: { wrong?: string[]; did?: string[] } };

/**
 * The problem and what the member did both read as words, or the member wrote the case in their own
 * words, or picked them in the interview (RN_CASES, `page`) (a template's or Merlin's text is built from the answers, so it never counts on its own).
 */
export const caseHasContent = (c: CaseLike) =>
  ((!!c.page?.wrong?.length || readsAsWords(c.answers.problem)) && (!!c.page?.did?.length || readsAsWords(c.answers.did))) || (c.textBy === "member" && readsAsWords(c.text));

/** Ready as every screen, match and proposal reads it: stored as ready, with real words in it and no blank left on its page ("[add your own part]"). */
export const caseReady = (c: CaseLike) => c.status === "ready" && caseHasContent(c) && !blankOf(c);

/** The status to show: "ready" only when caseReady. */
export const shownStatus = (c: CaseLike): "ready" | "draft" => (caseReady(c) ? "ready" : "draft");

/** Said when a member asks for Ready on a case without real words in it. */
export const NEEDS_WORDS = "Write the problem and what you did in full sentences.";
