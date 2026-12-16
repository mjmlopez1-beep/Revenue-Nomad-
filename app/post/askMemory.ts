/**
 * What the Companies search bar last understood (CompaniesAsk.tsx), so the table's chips under it can
 * say which words it didn't use ("Didn't use: doing") while the filters are still the ones it set.
 * In memory only, for this page load.
 */
let last: { key: string; unknown: string[] } | null = null;

/** Remember the words a search didn't use, with the filters it set (encodeFilters of them, without the ideal client). */
export const rememberAsk = (key: string, unknown: string[]) => void (last = { key, unknown: [...unknown] });

/** The words the last search didn't use, while the filters on screen are still the ones it set. */
export const unusedWords = (key: string): string[] => (last && last.key === key ? last.unknown : []);
