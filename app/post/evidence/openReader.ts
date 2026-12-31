/**
 * Evidence Bank opened at one private link's reader: from the bell, Home, or Slack (?p=evidence&ev=<link>&do=follow, RN_EVBANK). Small on
 * purpose, like open.ts: the places that lead there don't load the page to do it. `follow`: the note to them, already open.
 */
export interface OpenReader {
  id: string;
  follow: boolean;
  /** Another case study in the note, picked first. */
  another?: boolean;
}
let want: OpenReader | null = null;
let read = false;
const EVENT = "rn-open-reader";

export function openReader(ui: { page?: string; openPage: (p: never) => void }, x: OpenReader): void {
  want = x;
  if (ui.page === "evidence") window.dispatchEvent(new CustomEvent(EVENT));
  else ui.openPage("evidence" as never);
}
/** Who was asked for, once. `opened`: the address the app opened with. */
export function takeReader(opened: string): OpenReader | null {
  if (want) return ((x) => ((want = null), x))(want);
  if (read) return null;
  read = true;
  const q = new URLSearchParams(opened);
  const id = q.get("p") === "evidence" ? q.get("ev") : null;
  return id ? { id, follow: q.get("do") === "follow" } : null;
}
export function onOpenReader(open: () => void): () => void {
  window.addEventListener(EVENT, open);
  return () => window.removeEventListener(EVENT, open);
}
