/** The address the page opened with, kept before the app tidies it: Google's trip comes back with a word after the # (store.ts). */
let at: { hash: string; search: string } | null = typeof window === "undefined" ? null : { hash: window.location.hash, search: window.location.search };
/** Read once. */
export const takeOpened = () => {
  const x = at;
  at = null;
  return x;
};
