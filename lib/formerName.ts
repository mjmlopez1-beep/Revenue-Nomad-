/**
 * Someone no longer on Merlin, in place of a name (lib/table.ts memberNameById). Pure, no imports, so the server and
 * the app share it. The words are kept whole wherever a first name is cut from a name ("A former member", never "A"),
 * and read "a former member" inside a sentence.
 */
export const FORMER_NAME = "A former member";
export const isFormerName = (name: string | null | undefined): boolean => String(name ?? "").trim().toLowerCase() === FORMER_NAME.toLowerCase();

/** The first name to call someone by, `none` when there is no name. Someone who left keeps the whole words. */
export function firstOrFormer(name: string | null | undefined, none = ""): string {
  const n = String(name ?? "").trim();
  return isFormerName(n) ? FORMER_NAME : n.split(/\s+/)[0] || none;
}

/** A finished line: the words in lower case unless they open it, or open a sentence or a quote in it. */
export const formerLine = (line: string): string =>
  line.includes(FORMER_NAME) ? line.replace(/A former member/g, (w, at: number) => (at === 0 || /(?:[.!?:]\s+|\n\s*|[“"(]|\s·\s)$/.test(line.slice(0, at)) ? w : "a former member")) : line;

/** Lines Merlin wrote and kept with a first name in them: who invited you, and who referred a deal to you. */
const REFERRED = /^\S+(?= referred this to you$)/;
const KEPT = [/^\S+(?= invited you to connect as referral partners\.)/, REFERRED];
/** A deal's kept line about the fractional who referred it. */
export const isReferredLine = (line: string): boolean => REFERRED.test(line);
/** Such a line once the person it names has left Merlin. What members typed is never touched. */
export const keptWithoutName = (line: string): string => KEPT.reduce((t, re) => t.replace(re, FORMER_NAME), line);
