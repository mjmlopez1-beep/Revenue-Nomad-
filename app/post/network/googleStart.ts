"use client";

import { markOf, mine } from "../../ui/keptText";

/**
 * The one way to Google's page. Every Connect Google and Reconnect Google calls startGoogle(), which opens the one small
 * pop-up that says what Merlin reads (GoogleAsk.tsx, drawn once by the app's shell). Its button, and nothing else, goes to Google.
 */
export interface GoogleStart {
  /** "onboard": Google comes back to set-up. "session": to the guided first session (lib/session.ts). */
  from?: "onboard" | "session" | "";
  /** They came back from Google with nothing: the pop-up says so, and offers the LinkedIn file. */
  back?: boolean;
  /** They closed the pop-up and stayed: a switch that was turning on goes back to off. */
  onClose?: () => void;
}
const START = "/api/integrations/google/start";
/** `said`: the pop-up showed the line about their pods. Without it nothing from the connection shows in a pod until they agree. */
export const googleUrl = (from = "", said = false) => {
  const q = [from && `from=${from}`, said && "pods=1"].filter(Boolean).join("&");
  return `${START}${q ? `?${q}` : ""}`;
};

/**
 * Google can stop a member on a page of its own that never comes back to Merlin (no place left for them, or its warning page).
 * So the pop-up's button leaves a note here. The callback's answer takes it away (useNetwork.ts). Still here on the next page: they came
 * back by themselves, and the pop-up says what works instead.
 */
const WENT = "rn-google-went";
const WENT_MS = 30 * 60_000;
export const wentToGoogle = (): void => {
  try {
    sessionStorage.setItem(WENT, String(Date.now()));
  } catch {}
};
export function cameBack(): boolean {
  try {
    const at = Number(sessionStorage.getItem(WENT));
    sessionStorage.removeItem(WENT);
    return at > 0 && Date.now() - at < WENT_MS;
  } catch {
    return false;
  }
}

/**
 * Their "no" to the pop-up's line about their pods stays in this tab, beside the note above: through Google's page and back, a reload, closing
 * the pop-up and opening it from another button. It carries the member's mark (keptText.ts), so the next person here never gets it.
 * Only a no is kept. On is what the pop-up starts with, unless the server knows a no (lib/google/types.ts podNo).
 */
const PODS_NO = "rn-google-pods-no";
export function keepPodsNo(no: boolean): void {
  try {
    if (no) sessionStorage.setItem(PODS_NO, markOf());
    else sessionStorage.removeItem(PODS_NO);
  } catch {}
}
export function saidPodsNo(): boolean {
  try {
    return mine(sessionStorage.getItem(PODS_NO));
  } catch {
    return false;
  }
}

let ask: GoogleStart | null = null;
const subs = new Set<(a: GoogleStart | null) => void>();
const tell = () => subs.forEach((f) => f(ask));
export function startGoogle(o: GoogleStart = {}): void {
  ask = o;
  tell();
}
export function closeGoogle(): void {
  const was = ask;
  ask = null;
  tell();
  was?.onClose?.();
}
/** The pop-up's place in the shell listens here. It hears one asked for before its code came. */
export function onGoogleAsk(f: (a: GoogleStart | null) => void): () => void {
  subs.add(f);
  f(ask);
  return () => void subs.delete(f);
}
