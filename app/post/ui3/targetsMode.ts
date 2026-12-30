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
