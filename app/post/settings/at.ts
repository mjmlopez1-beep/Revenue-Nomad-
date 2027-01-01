/**
 * Where Settings opens (settings/SettingsPage.tsx): a section, and a Connections row to open. Small
 * and loaded with the shell (shell/pages.tsx imports it), so it reads the address the member
 * arrived on before the app rewrites it: an old ?p=integrations&slack=connected, Google's return
 * ?p=network&google=connected, or ?p=settings&sec=conn&open=google. In the app, openSettings sets
 * where to go and opens the page (a page already on screen moves there).
 */
import { settingsSecOf, type SettingsSection } from "../place";
// Granola's way back (?granola=connected) is read here too, with the shell, before the address is rewritten.
import "../granolaNotice";
// Clay's way back (?clay=connected) too (clayClient reads it when it loads).
import "../clayClient";

export type ConnKey = "google" | "linkedin" | "lix" | "csv" | "slack" | "hook" | "granola" | "claude" | "chatgpt";
export const CONN_KEYS: readonly ConnKey[] = ["google", "linkedin", "lix", "csv", "slack", "hook", "granola", "claude", "chatgpt"];
/** `confirm`: a shared channel was picked and waits for the member's yes (nothing posted yet). */
export type SlackNotice = "connected" | "confirm" | "denied" | "failed";

export interface SettingsAt {
  sec: SettingsSection | null;
  open: ConnKey | null;
  /** A switch to go to in the section, by its id. */
  at?: string;
}

/** Where an address lands: its section and the Connections row it opens (open=, or the source an old address came back from). */
export function atOf(search: string): SettingsAt {
  const q = new URLSearchParams(search);
  // An older address's open=agent (one row for every agent) opens Claude's card.
  const want = q.get("open") === "agent" ? "claude" : q.get("open");
  const open: ConnKey | null =
    want && (CONN_KEYS as readonly string[]).includes(want)
      ? (want as ConnKey)
      : // Google turned them away: the LinkedIn file opens, the way in that works without Google.
        q.get("p") === "network" && q.get("google") === "blocked"
        ? "linkedin"
        : q.get("p") === "network" && q.has("google")
          ? "google"
          : q.get("p") === "integrations" && q.has("slack") ? "slack" : null;
  const sec = settingsSecOf(search);
  return { sec: open && !sec ? "conn" : sec, open };
}

const read = (): { at: SettingsAt | null; slack: SlackNotice | null } => {
  if (typeof window === "undefined") return { at: null, slack: null };
  const q = new URLSearchParams(window.location.search);
  const at = atOf(window.location.search);
  const v = q.get("slack");
  return { at: at.sec || at.open ? at : null, slack: v === "connected" || v === "confirm" || v === "denied" || v === "failed" ? v : null };
};
const first = read();
let pending: SettingsAt | null = first.at;
let slackNotice: SlackNotice | null = first.slack;
const subs = new Set<() => void>();

/** Where to open: the address the member arrived on, or the last openSettings. Read while the page is first drawn, which can happen twice (its parts still loading), so it stays until takeSettingsAt. */
export const settingsAt = (): SettingsAt | null => pending;
/** The same, once: the page is on the screen. */
export function takeSettingsAt(): SettingsAt | null {
  const p = pending;
  pending = null;
  return p;
}
/** The "Add to Slack" answer the member came back with, once. */
export function takeSlackNotice(): SlackNotice | null {
  const n = slackNotice;
  slackNotice = null;
  return n;
}
export function onSettingsAt(f: () => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

/** Open Settings at a section (and a Connections row, or a switch `at` its id). `open` is the shell's openPage. */
export function openSettings(openPage: (p: "settings") => void, sec: SettingsSection, row?: ConnKey | null, at?: string) {
  pending = { sec, open: row ?? null, ...(at ? { at } : {}) };
  subs.forEach((f) => f());
  openPage("settings");
}
