/**
 * Which face of Companies is on screen: the overview (its three questions and Opportunities) or the full table.
 * Kept here, outside the page, so opening a saved list (the shell's openView: from Home, Alerts, the pipeline's
 * lists) or an Ask Merlin answer lands on the list itself in the table, never on the overview with no trace of it.
 * The page reads it when it mounts and follows it while it is open. Lookalikes is Crystal Ball's (ui3/crystalView.ts).
 */
export type TargetsMode = "list" | "table";

let mode: TargetsMode = "list";
const subs = new Set<() => void>();

export const targetsMode = (): TargetsMode => mode;
export function setTargetsMode(m: TargetsMode) {
  if (mode === m) return;
  mode = m;
  subs.forEach((f) => f());
}
export function onTargetsMode(f: () => void): () => void {
  subs.add(f);
  return () => void subs.delete(f);
}
