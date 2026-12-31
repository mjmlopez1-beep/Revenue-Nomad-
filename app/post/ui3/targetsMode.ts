/**
 * Which face of Companies is on screen: the overview (its three questions and Opportunities) or the full table.
 * The page itself keeps it (ui/place.ts "companies.face"), so a reload and Back find the same one. What is here is only an
 * ask from outside the page: opening a saved list (the shell's openView: from Home, Alerts, the pipeline's lists) or an Ask
 * Merlin answer asks for the table, the sidebar for the overview. The page takes it when it opens, or at once while it is open.
 */
export type TargetsMode = "list" | "table";

let asked: TargetsMode | null = null;
const subs = new Set<() => void>();

export const askedMode = (): TargetsMode | null => asked;
export function setTargetsMode(m: TargetsMode | null) {
  if (asked === m) return;
  asked = m;
  subs.forEach((f) => f());
}
export function onTargetsMode(f: () => void): () => void {
  subs.add(f);
  return () => void subs.delete(f);
}

/** A view saved on the new Companies page (RN_NEED) asks for its list there: what `co=` in its place says. The page takes it once. */
let view: string | null = null;
export const askCoView = (x: string) => void ((view = x), subs.forEach((f) => f()));
export const askedCoView = (): string | null => view;
export function takeCoView(): string | null {
  const was = view;
  view = null;
  return was;
}

/** "Find a client" (Money) asks for the companies that fit the member's ideal client, best first. The page takes it once, as it opens. */
let fits = false;
export const askFits = () => void (fits = true);
export function takeFits(): boolean {
  const was = fits;
  fits = false;
  return was;
}
