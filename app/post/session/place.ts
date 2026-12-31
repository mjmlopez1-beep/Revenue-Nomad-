"use client";

/** Where the guided first session is (the address), in its own small file: the app reads it on every page. */
import { useSyncExternalStore } from "react";
import { SESSION_PARAM, screenOf, type SessionScreen, type Stop } from "@/lib/session";

const EVENT = "rn:session";
const read = () => (typeof window === "undefined" ? null : screenOf(new URLSearchParams(window.location.search).get(SESSION_PARAM)));
const sub = (f: () => void) => {
  // Capture: the app listens for Back too and tidies the address, so this reads it first.
  window.addEventListener("popstate", f, true);
  window.addEventListener(EVENT, f);
  return () => {
    window.removeEventListener("popstate", f, true);
    window.removeEventListener(EVENT, f);
  };
};
/** The screen the address names, or null: the app. */
export const useSessionScreen = (): SessionScreen | null => useSyncExternalStore(sub, read, () => null);
/** `depth`: how the app counts its entries (TradingPost entryDepth): 1 for a page or a company, so one Back is back here. */
const go = (url: string, replace: boolean, depth = 0) => {
  window.history[replace ? "replaceState" : "pushState"]({ tpd: depth }, "", url);
  window.dispatchEvent(new Event(EVENT));
  window.scrollTo(0, 0);
};
export const openSession = (s: SessionScreen, replace = false) => go(`/?${SESSION_PARAM}=${s}`, replace);
/** Out of it, to a place in the app ("/" is Home). */
export const leaveSession = (to = "/") => go(to, false, to === "/" ? 0 : 1);
/** What a stop opens. The note is used on Home, where it is. */
export const openStop = (k: Stop | null) => (k === "note" || k === "company" ? leaveSession() : openSession(k ?? "all"));
/** Google's or Slack's answer in the address, once. */
export function takeAnswer(key: "google" | "slack"): string | null {
  const u = new URL(window.location.href);
  const v = u.searchParams.get(key);
  if (v === null) return null;
  u.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  return /^[a-z]{1,12}$/.test(v) ? v : null;
}
/** Where closing the open note goes back to (Session.tsx, "Write" beside someone they know). Taken once. */
export const noteBack: { at: { id: string; screen: SessionScreen } | null } = { at: null };
export function backFromNote(id: string): boolean {
  const x = noteBack.at;
  noteBack.at = null;
  if (!x || x.id !== id) return false;
  openSession(x.screen, true);
  return true;
}
