/**
 * Which view of Crystal Ball is on screen: its signals, or Lookalikes (moved here from Find and Companies, owner
 * 2026-12-15). Kept outside the page, so any button in the app ("Like my past clients", Ask Merlin's "lookalikes")
 * opens Crystal Ball on Lookalikes, and the page follows it while it is open.
 */
/** "looking": Who's looking (Looking.tsx), only for a member whose Me.visitors is set (RN_VISITORS). */
export type CrystalView = "signals" | "lookalikes" | "looking";

let view: CrystalView = "signals";
const subs = new Set<() => void>();

export const crystalView = (): CrystalView => view;
export function setCrystalView(v: CrystalView) {
  if (view === v) return;
  view = v;
  subs.forEach((f) => f());
}
export function onCrystalView(f: () => void): () => void {
  subs.add(f);
  return () => void subs.delete(f);
}

/** What Who's looking shows (look2/model.ts lookCode), or "" at its start: kept here so Back and a company page come back to it, and in the address so a reload does. */
let look = "";
const lookSubs = new Set<() => void>();
export const lookView = (): string => look;
export function setLookView(v: string) {
  if (look === v) return;
  look = v;
  lookSubs.forEach((f) => f());
}
export function onLookView(f: () => void): () => void {
  lookSubs.add(f);
  return () => void lookSubs.delete(f);
}

/** Home's "Set it up" and "Check my website" open the page on its places; read once. */
let lookSetup = false;
export const askLookSetup = () => void (lookSetup = true);
export function takeLookSetup(): boolean {
  const on = lookSetup;
  lookSetup = false;
  return on;
}

/** The company Lookalikes opens on, set by a company page's "Find companies like it" and read once. */
let likeSeed: string | null = null;
export const setLikeSeed = (id: string) => void (likeSeed = id);
export function takeLikeSeed(): string | null {
  const id = likeSeed;
  likeSeed = null;
  return id;
}
