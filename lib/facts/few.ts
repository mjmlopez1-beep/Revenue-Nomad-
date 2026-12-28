/**
 * What a reader works out per company name (its patterns), kept for the few companies being read just now. Twenty compiled
 * patterns for one name take about 0.4 MB, so a night's 500 sites kept whole would fill the worker's memory.
 */
export const NAMES_KEPT = 50;

/** A small store by key: past `most` the one asked for longest ago goes. */
export function fewKept<T>(most = NAMES_KEPT): { of: (key: string, make: () => T) => T; size: () => number } {
  const kept = new Map<string, T>();
  return {
    of(key, make) {
      const v = kept.has(key) ? kept.get(key)! : make();
      kept.delete(key);
      kept.set(key, v);
      if (kept.size > most) kept.delete(kept.keys().next().value!);
      return v;
    },
    size: () => kept.size,
  };
}
