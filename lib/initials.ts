/**
 * The initials of a name, for a monogram: the first letter of the first two words, "?" when
 * there is none. The one helper every page and every path uses, so the same person never shows
 * as two different pairs of letters (FUNC-4). Words in brackets and words with no letter or
 * digit ("&", "-") are skipped.
 */
export const initials = (s: string): string =>
  (s ?? "")
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => (w.match(/[\p{L}\p{N}]/u) ?? [""])[0].toUpperCase())
    .join("") || "?";
