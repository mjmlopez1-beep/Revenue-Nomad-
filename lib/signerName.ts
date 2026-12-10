/**
 * A signer's typed name, on the signing pages and on the server alike (proposals and contracts).
 *
 * Any real name is taken: letters of every script with their combining marks, digits, spaces, a comma,
 * a dot, an apostrophe (straight or curly) and a hyphen. One word is a name ("Madonna", "毛泽东").
 * It is NFC-normalised, control characters and the invisible ones that reorder or hide text (bidi
 * embeddings, overrides and isolates, zero-width marks, the BOM) are taken out, and runs of spaces
 * become one. At least SIGNER_NAME_LETTERS letters, at most SIGNER_NAME_MAX characters.
 *
 * When a name is refused, signerNameProblem says why, in words the page shows next to the field
 * (CLAUDE.md: never refuse a reasonable entry; no control silently stops working).
 * Pure: no imports, so the client pages and the stores read the one rule.
 */
export const SIGNER_NAME_MAX = 100;
export const SIGNER_NAME_LETTERS = 2;

const CTRL = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g;
const NOT_ALLOWED = /[^\p{L}\p{M}\p{Nd} ,.'’-]/gu;

/** The name as it is kept: NFC, the invisible characters out, single spaces, trimmed. Not cut: too long is said, never trimmed in silence. */
export function tidySignerName(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\t\r\n  -   　]/g, " ")
    .replace(CTRL, "")
    .normalize("NFC")
    .replace(/ +/g, " ")
    .trim();
}

/** Why this name can't be a signature, in words for the signer; null when it can. `who`: "your" on the signing page, "their" when naming someone else. */
export function signerNameProblem(raw: unknown, who: "your" | "their" = "your"): string | null {
  const name = tidySignerName(raw);
  if (!name) return `Type ${who} name.`;
  const chars = [...name];
  if (chars.length > SIGNER_NAME_MAX) return `Keep the name to ${SIGNER_NAME_MAX} characters. This one has ${chars.length}.`;
  const bad = [...new Set(name.match(NOT_ALLOWED) ?? [])].slice(0, 5);
  if (bad.length) return `A name can have letters, digits, spaces, commas, dots, apostrophes and hyphens. Take out ${bad.join(" ")} and it will work.`;
  if ((name.match(/\p{L}/gu) ?? []).length < SIGNER_NAME_LETTERS) return `Type at least ${SIGNER_NAME_LETTERS} letters of ${who} name.`;
  return null;
}

export const signerNameOk = (raw: unknown): boolean => signerNameProblem(raw) === null;
