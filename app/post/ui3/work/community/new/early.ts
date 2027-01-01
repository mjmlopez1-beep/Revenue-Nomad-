/**
 * The people on Fractionals, asked for while the page's own code is still on its way (WorkPage.tsx), so the first rows wait for
 * neither one after the other. Only the first time the page opens, one request in all, and an answer that waited is asked for anew.
 */
const FRESH_MS = 10_000;
let here = false;
let early: { r: Promise<Response>; at: number } | null = null;

export function askEarly() {
  if (here || early) return;
  early = { r: fetch("/api/table?fractionals=1", { cache: "no-store" }), at: Date.now() };
  early.r.catch(() => {});
}
/** The page's code is here: from now on it asks by itself. */
export const codeHere = () => void (here = true);
export function takeEarly(): Promise<Response> | null {
  const e = early;
  early = null;
  return e && Date.now() - e.at < FRESH_MS ? e.r : null;
}
