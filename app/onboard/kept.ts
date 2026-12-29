/** Where set-up keeps what the member gave so far on this device (AutoSetup.tsx), and the screen they left it on, for Home's card. */
export const KEPT_KEY = "tp_auto";
export function keptPhase(id: string): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEPT_KEY) || sessionStorage.getItem(KEPT_KEY) || "null");
    return s && s.id === id && typeof s.phase === "string" ? s.phase : null;
  } catch {
    return null;
  }
}
