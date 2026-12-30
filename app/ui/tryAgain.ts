/**
 * A save the member didn't wait for (a mark, a note kept, an Undo) that did not go through: said, with a button that does it again. Nothing here
 * runs by itself, and only what is the same done twice comes here: nothing that costs a credit or sends anything.
 *
 * Merlin's own refusal keeps its words. A lost answer never reads "That didn't save": Merlin may have saved it.
 */
type Said = { ok?: boolean; error?: string; message?: string } | void | null | undefined;
type Toaster = (text: string, err?: boolean, opts?: { action?: { label: string; onClick: () => void } }) => void;
export const UNKNOWN_SAID = "Merlin isn't sure that went through.";
export const UNSAVED_SAID = "That didn't save.";

export async function trySave(toast: Toaster, run: () => Promise<Said>, /** What was lost, when the page has moved on from it. */ what?: string): Promise<boolean> {
  const r = await run().catch(() => ({ error: "" }) as Said);
  const bad = !!r && (r.ok === false || !!r.error);
  if (!bad) return true;
  const why = (r?.error || r?.message || "").trim();
  // Merlin answered no: another try would hear the same.
  const refused = !!why && !/try again\.$/i.test(why);
  if (refused) toast(why, true);
  else toast(what ?? (/didn't (save|go through)\. Try again\.$/.test(why) ? UNSAVED_SAID : UNKNOWN_SAID), true, { action: { label: "Try again", onClick: () => void trySave(toast, run, what) } });
  return false;
}
