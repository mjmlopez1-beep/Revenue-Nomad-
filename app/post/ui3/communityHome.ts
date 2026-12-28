/** A tap on the line of the menu the member is already in (Shell.tsx CommunityLines): the page goes back to where the line opens. `detail` is its key. */
export const COMMUNITY_HOME = "rn:community-home";
export const onCommunityHome = (key: string, f: () => void): (() => void) => {
  const on = (e: Event) => (e as CustomEvent<string>).detail === key && f();
  window.addEventListener(COMMUNITY_HOME, on);
  return () => window.removeEventListener(COMMUNITY_HOME, on);
};
