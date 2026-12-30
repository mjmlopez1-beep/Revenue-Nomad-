import { readTyped } from "../ui/keptText";

/** Where set-up keeps what the member gave so far on this device (AutoSetup.tsx), and the screen they left it on, for Home's card. */
export const KEPT_KEY = "tp_auto";
export function keptPhase(id: string): string | null {
  try {
    const s = JSON.parse(readTyped("local", KEPT_KEY) || readTyped("session", KEPT_KEY) || "null");
    return s && s.id === id && typeof s.phase === "string" ? s.phase : null;
  } catch {
    return null;
  }
}
/** Free's company was opened and its screen is still up: a tab closed there comes back to it, though the company is in the pipeline. */
const PAID_KEY = "tp_auto_paid";
export function keepPaid(id: string | null) {
  try {
    if (id) localStorage.setItem(PAID_KEY, id);
    else localStorage.removeItem(PAID_KEY);
  } catch {}
}
/** Set-up's last screen was still up in this browser: their companies are not picked yet, or what they opened is still to be seen. */
export function keptLast(me: { id: string; setup3?: string; started?: { pipeline?: boolean } }): boolean {
  if (me.setup3 !== "done" || keptPhase(me.id) !== "three") return false;
  try {
    return !me.started?.pipeline || localStorage.getItem(PAID_KEY) === me.id;
  } catch {
    return false;
  }
}
