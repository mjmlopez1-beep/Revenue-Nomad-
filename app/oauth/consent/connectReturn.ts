/**
 * Back to connecting after joining. A person who isn't a member yet starts connecting Merlin from Claude
 * or ChatGPT, lands on the consent page signed out, and picks Start your free trial: the consent page keeps
 * its request id here (this browser only, nothing else) and sends them to join. Once they are signed in and
 * set up (the trial starts when set-up's profile is in, lib/table.ts startTrialIn), the app (app/Root.tsx)
 * takes it back and opens the consent page again, where they pick Allow. It changes no check: the consent
 * page still asks, and the request still runs out after 30 minutes on the server.
 */
const KEY = "rn_connect";
/** The server's request lasts 30 minutes (lib/mcp/oauth.ts); past that there is nothing to return to. */
const FRESH_MS = 30 * 60_000;
const ID = /^[A-Za-z0-9_-]{8,200}$/;

export function keepConnect(r: string): void {
  if (!ID.test(r)) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ r, at: Date.now() }));
  } catch {}
}

/** The request to go back to, at most once: cleared as it is read. Null when none, stale or unreadable. */
export function takeConnect(nowMs = Date.now()): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    window.localStorage.removeItem(KEY);
    const v = JSON.parse(raw) as { r?: unknown; at?: unknown };
    return typeof v.r === "string" && ID.test(v.r) && typeof v.at === "number" && nowMs - v.at >= 0 && nowMs - v.at < FRESH_MS ? v.r : null;
  } catch {
    return null;
  }
}

export const consentPath = (r: string) => `/oauth/consent?r=${encodeURIComponent(r)}`;
