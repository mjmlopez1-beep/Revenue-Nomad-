/**
 * The founding link in this browser: merlin.revenuenomad.com/founding (lib/billing/founding.ts). The page keeps the mark
 * (keepFounding) until the visitor joins; the join form sends it (foundingNow) and then forgets it (dropFounding). It
 * lasts FOUNDING_KEEP_DAYS. Kept in memory too, for a browser that blocks storage. Never a name or an email. The server
 * stamps the account only while the offer is on (RN_FOUNDING=1).
 */
const KEY = "tp_founding";
const FOUNDING_KEEP_DAYS = 30;
const DAY = 86_400_000;
let mem: number | null = null;

/** The visitor opened /founding: kept in this browser. */
export function keepFounding(): void {
  mem = Date.now();
  try {
    localStorage.setItem(KEY, String(mem));
  } catch {}
}

/** This browser came through /founding in the last FOUNDING_KEEP_DAYS. */
export function foundingNow(): boolean {
  let at = mem;
  if (at === null)
    try {
      const raw = localStorage.getItem(KEY);
      at = raw ? Number(raw) : null;
    } catch {
      at = null;
    }
  return typeof at === "number" && Number.isFinite(at) && Date.now() - at <= FOUNDING_KEEP_DAYS * DAY;
}

/** Joined: the mark has done its job. */
export function dropFounding(): void {
  mem = null;
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
