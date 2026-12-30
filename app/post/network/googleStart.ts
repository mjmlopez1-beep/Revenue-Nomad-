"use client";

/**
 * The one way to Google's page. Every Connect Google and Reconnect Google calls startGoogle(), which opens the one small
 * pop-up that says what Merlin reads (GoogleAsk.tsx, drawn once by the app's shell). Its button, and nothing else, goes to Google.
 */
export interface GoogleStart {
  /** "onboard": Google comes back to set-up. "session": to the guided first session (lib/session.ts). */
  from?: "onboard" | "session" | "";
  /** They closed the pop-up and stayed: a switch that was turning on goes back to off. */
  onClose?: () => void;
}
const START = "/api/integrations/google/start";
/** `said`: the pop-up showed the line about their pods. Without it nothing from the connection shows in a pod until they agree. */
export const googleUrl = (from = "", said = false) => {
  const q = [from && `from=${from}`, said && "pods=1"].filter(Boolean).join("&");
  return `${START}${q ? `?${q}` : ""}`;
};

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
