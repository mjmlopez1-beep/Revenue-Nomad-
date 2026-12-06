/**
 * The company field's pure parts (CompanyField.tsx draws it; FindSeats and set-up read them too), kept apart so
 * scripts/test-onbfix.mts can check them without a browser: a locked company in words, and what a typed name
 * settles on when the member leaves the field without picking.
 */

/** One company on file for a partial name, as the server gives it (lib/table.ts companyMatches). */
export interface OnFile {
  id: string;
  name: string | null;
  website: string | null;
  industry: string | null;
  employees: string | null;
  /** Its whole name starts with what was typed ("quill" is Quill Analytics), not only a later word. */
  starts?: boolean;
  /** Its whole name is what was typed, case, accents and spacing aside. */
  exact?: boolean;
}

/**
 * What a typed name settles on when the member leaves the field without picking: the one company on file whose whole
 * name is what they typed ("Quill Analytics" is Quill Analytics on file, never a second company). A company whose name
 * only starts with it ("Northpeak" and Northpeak Labs) may be a different client, so the member is asked ("ask"),
 * never guessed for (re-audit R2). None: what they typed is a new company, taken as typed.
 */
export function settleOnFile(matches: readonly OnFile[] | null | undefined): { pick: OnFile } | { ask: true } | null {
  const list = matches ?? [];
  const exact = list.filter((m) => m.exact);
  if (exact.length === 1) return { pick: exact[0] };
  return exact.length > 1 || list.some((m) => m.starts) ? { ask: true } : null;
}
/** Said under the field when a typed name could be a company on file. */
export const PICK_ONE_SAY = "That may be a company already on Merlin. Pick yours from the list, or add it as you typed it.";
/** A locked company in words: "A software company". Never its name. */
export function lockedWords(m: Pick<OnFile, "industry">): string {
  const ind = (m.industry ?? "").replace(" (all)", "").trim();
  if (!ind) return "A company on Merlin";
  const word = ind.split(" ").map((w) => (/[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase())).join(" ");
  return `${/^[aeiou]/i.test(word) ? "An" : "A"} ${word} company`;
}
