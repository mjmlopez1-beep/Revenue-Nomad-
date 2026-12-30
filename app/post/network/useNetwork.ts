"use client";

/**
 * The member's own network (GET /api/integrations/google), read once per page load and shared by
 * every part that shows it: the Your network page, the record's "Your way in", Crystal Ball's chip,
 * the Google card on Integrations and onboarding's prompt. With RN_GOOGLE off the answer is
 * { on: false } and none of them render anything.
 */
import { useEffect, useState } from "react";
import type { NetCompanyView, NetworkAnswer, NetworkView } from "@/lib/google/types";
import { errorText } from "../../ui/shared";
import { networkChanged } from "./usePaths";

type Snap = { answer: NetworkAnswer | null; failed: boolean };
let snap: Snap = { answer: null, failed: false };
let loading: Promise<void> | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let polls = 0;
const subs = new Set<(s: Snap) => void>();
const emit = () => subs.forEach((f) => f(snap));

/** What decides who the member knows, in one line: Google's last read and their own app's last save. */
const stateOf = (a: NetworkAnswer | null) => (a?.on ? JSON.stringify([a.companies.length, a.warm.length, a.claude?.at ?? null]) : null);
function set(answer: NetworkAnswer | null, failed = false, told = false) {
  const before = snap.answer;
  snap = { answer, failed };
  emit();
  // Google finished reading, or their own app saved who they know, while the page is open: every page follows at once.
  if (!told && before?.on && answer?.on && !answer.syncing && (before.syncing || stateOf(before) !== stateOf(answer))) networkChanged();
  // While it reads the calendar, look again every few seconds (at most 2 minutes).
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  if (answer?.on && answer.syncing && polls < 40) {
    polls++;
    pollTimer = setTimeout(() => void load(true), 3000);
  } else polls = 0;
}

export function load(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = fetch("/api/integrations/google", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { view: NetworkAnswer }) => set(j.view))
    .catch(() => set(snap.answer, true))
    .finally(() => {
      loading = null;
    });
  return loading;
}

export type NetOp = "sync" | "disconnect" | "drop-gmail" | "forget-claude" | "seen-found" | "not-a-seat" | "mark";
/** A button: the answer replaces the view. Returns the message or the error. `more`: what the op needs besides its name (not-a-seat's company). */
export async function netAct(op: NetOp, more: Record<string, string> = {}): Promise<{ message?: string; error?: string }> {
  try {
    const r = await fetch("/api/integrations/google", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...more, op }) });
    const j = (await r.json().catch(() => ({}))) as { view?: NetworkAnswer; message?: string; error?: string };
    // Disconnected, or a person or company set right: who they know changed with it.
    const told = r.ok && op !== "sync" && op !== "seen-found";
    if (j.view) set(j.view, false, told);
    if (told) networkChanged();
    return r.ok ? { message: j.message } : { error: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

/** The network, or null while loading, signed out, or with the feature off (`off` says which). */
export function useNetwork(): { view: NetworkView | null; off: boolean; failed: boolean } {
  const [s, setS] = useState<Snap>(snap);
  useEffect(() => {
    subs.add(setS);
    // An answer that landed between the draw and here told nobody: a connected Google would read "Not connected" until a reload.
    setS(snap);
    if (!snap.answer && !loading) void load();
    return () => {
      subs.delete(setS);
    };
  }, []);
  const a = s.answer;
  return { view: a && a.on ? a : null, off: !!a && !a.on, failed: s.failed };
}

/** One company of the member's network, by its public id. */
export function useNetCompany(id: string | null | undefined): NetCompanyView | null {
  const { view } = useNetwork();
  return (id && view?.companies.find((c) => c.id === id)) || null;
}

/** ?google=connected|gmail|denied|blocked|scopes|failed from the callback: read when this file loads, shown once. */
export type GoogleNotice = "connected" | "gmail" | "denied" | "blocked" | "scopes" | "failed";
/** A notice that means nothing came in from Google: the LinkedIn file and a CSV are offered in its place. */
export const noticeRefused = (n: GoogleNotice | null) => n === "blocked" || n === "denied" || n === "failed";
let notice: GoogleNotice | null = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("google");
  return v === "connected" || v === "gmail" || v === "denied" || v === "blocked" || v === "scopes" || v === "failed" ? v : null;
})();
export function takeNotice(): GoogleNotice | null {
  const n = notice;
  notice = null;
  if (n)
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("google");
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch {}
  return n;
}
/** Google turned the account away (Outcome "blocked"), and what works instead. */
export const GOOGLE_BLOCKED = "Google didn't let your account connect. Bring in who you know with your LinkedIn connections file or a contacts CSV instead.";
/**
 * Said beside Connect Google in Settings while Google may turn accounts away. That Google is checking Merlin is said only while it
 * is (RN_GOOGLE_CHECKING). Nothing once Merlin is published: anyone may connect, and the pop-up says what to click.
 */
const FILES_WORK = "Your LinkedIn connections file or a contacts CSV works without it.";
export const GOOGLE_PENDING = `Google is still checking Merlin, so it may turn your account away for now. ${FILES_WORK}`;
export const GOOGLE_LIMITED = `Google may turn your account away for now. ${FILES_WORK}`;
export const googlePending = (v: Pick<NetworkView, "verified" | "checking" | "warns">): string | null => (v.verified ? null : v.checking ? GOOGLE_PENDING : v.warns ? null : GOOGLE_LIMITED);

export const NOTICE_WORDS: Record<GoogleNotice, string> = {
  connected: "Merlin is finding who you know. It takes a minute or two.",
  gmail: "Merlin is reading who you email with. It never reads what you wrote.",
  denied: "You cancelled in Google, so nothing was connected. Connect whenever you like.",
  blocked: GOOGLE_BLOCKED,
  scopes: "Nothing was connected. Merlin needs Calendar or Contacts ticked on Google's page to find who you know.",
  failed: "Merlin couldn't connect Google, so nothing was saved. Try again in a moment.",
};

/** "9 days ago", "2 months ago", "today", from a YYYY-MM-DD. */
export function daysAgo(d: string | null | undefined, nowMs = Date.now()): string {
  if (!d) return "";
  const days = Math.round((nowMs - Date.parse(`${d}T12:00:00Z`)) / 86_400_000);
  if (days < 0) return days === -1 ? "tomorrow" : `in ${-days} days`;
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 45) return `${days} days ago`;
  const months = Math.round(days / 30.44);
  if (months < 18) return `${months} months ago`;
  return `${Math.round(months / 12)} years ago`;
}
export const monthYear = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, 15)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
};
export const firstName = (n: string | null) => (n ? n.trim().split(/\s+/)[0] : null);

/** "3 meetings · 23 emails" */
export function countsLine(x: { meetings: number; emails: number; upcoming?: number }): string {
  const parts: string[] = [];
  if (x.meetings) parts.push(`${x.meetings} ${x.meetings === 1 ? "meeting" : "meetings"}`);
  if (x.emails) parts.push(`${x.emails} ${x.emails === 1 ? "email" : "emails"}`);
  if (x.upcoming) parts.push(`${x.upcoming} coming up`);
  return parts.join(" · ");
}

/**
 * "Read again now" (audit b6): never "Done." before the read has run. The button says "Reading…" at once, then the real
 * result once the read ends (the view stops syncing): read, or the error Google gave, which the card also shows.
 */
export const READ_WORDS = {
  reading: "Reading…",
  done: "Your network is up to date.",
  failed: "Google didn't answer. Try again in a few minutes.",
} as const;
/** The stored google.error on the card, in words: the last read did not finish. */
export const GOOGLE_ERROR_LINE = "The last read from Google didn't finish. Read again now to retry.";
export function useReadAgain(view: NetworkView | null, say: (text: string, err?: boolean) => void): { start: () => Promise<void>; reading: boolean } {
  const [watching, setWatching] = useState(false);
  const syncing = !!view?.syncing;
  const error = view?.google?.error ?? null;
  useEffect(() => {
    if (!watching || syncing) return;
    setWatching(false);
    say(error ? READ_WORDS.failed : READ_WORDS.done, !!error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watching, syncing, error]);
  const start = async () => {
    setWatching(false);
    const r = await netAct("sync");
    if (r.error) return say(r.error, true);
    say(READ_WORDS.reading);
    setWatching(true);
  };
  return { start, reading: watching };
}
