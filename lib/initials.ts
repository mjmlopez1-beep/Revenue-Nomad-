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

/**
 * A company's initials for its lettered tile, when it has no logo: the first letters of its first two words, and for a
 * one-word name the capitals inside it ("BuildingLink" is BL, "HubSpot" HS), else its first letter. A person's stay
 * `initials` (FUNC-4).
 */
export const companyInitials = (s: string): string => {
  const words = (s ?? "")
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length === 1) {
    const caps = words[0].match(/(?<=\p{Ll})\p{Lu}/gu);
    if (caps?.length) return `${(words[0].match(/[\p{L}\p{N}]/u) ?? [""])[0].toUpperCase()}${caps[0]}`;
  }
  return initials(s);
};
