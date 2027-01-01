"use client";

import { forgetPlaces } from "./place";

/**
 * One page load belongs to one member (owner, Dec 22, 2026). Everything the app keeps in the page's memory (the pipeline,
 * notes, drafts, messages, counts, kept lists) is the member's it was read for, so when the member changes in this browser
 * (signed out and someone else signed in, here or in another tab) the page is loaded again and all of it goes at once.
 * Nothing has to remember to clear itself.
 *
 *   claimTab(id)   the view that arrived is this member's. The first one makes the page theirs. Another member's, or
 *                  signed out: the page leaves, and false says "draw nothing".
 *   every /api call says whose page it comes from (x-rn-tab). The server refuses one that is not the signed-in
 *                  member's (lib/apiGuard.ts, 409), so a tab left open never shows, or changes, someone else's Merlin.
 *   storage        what the last member left in this browser that does not name its member goes before the next one's first screen.
 *                  A tab's own storage says whose it is as well (keptText.ts tabIsFor): one that was put away while members changed
 *                  elsewhere opens on the new member's name with the old one's words still in it.
 */
import { mayLose } from "./instant";
import { DAYS, NOW, OURS, countOut, forgetTyped, tabIsFor } from "./keptText";

export const TAB_HEADER = "x-rn-tab";
/** The server's answer to a page that is another member's: load again. */
export const SWITCHED_HEADER = "x-rn-switched";
/** NOW: who is signed in here ("" when nobody is, OUT after a tap on Sign out). Every open tab hears it change. */
const OUT = "-";
/**
 * A sign-out on its way from a page that was shut meanwhile (OUT, when, and who): nobody hears whether Merlin got it. Every open tab,
 * and one opened now, hides what it shows and asks Merlin (`hold`). Nobody signed in: it leaves as for any sign-out. Merlin's last word
 * after GOING_MS a clear yes, this member is signed in: the sign-out never arrived, and the tab is on screen again as it was, with its
 * place and what was typed in it. Any other answer, or none: it may have arrived, so nothing is shown and the page loads again.
 */
const GOING_MS = 10_000;
const ASK_MS = 250;
/** How long it may still be on its way for this member: 0 when its time is up, null when none was sent. */
const going = (id: string | null): number | null => {
  const [, at, who] = /^-(\d+):(.*)$/.exec(read(NOW) ?? "") ?? [];
  if (!at || (who && id && who !== id)) return null;
  const left = Number(at) + GOING_MS - Date.now();
  return left > 0 && left <= GOING_MS ? left : 0;
};
const plain: typeof fetch = typeof window === "undefined" ? fetch : window.fetch.bind(window);
/** Whether `id` is still signed in here once the time is up. Only Merlin's own yes counts, and only its last answer. */
async function stillHere(id: string): Promise<boolean> {
  for (;;) {
    const was = read(NOW);
    const ask = new AbortController();
    const end = setTimeout(() => ask.abort(), Math.max(going(id) ?? 0, 1000));
    const r = await plain("/api/table?unread=1", { cache: "no-store", signal: ask.signal, headers: { [TAB_HEADER]: id } }).catch(() => null);
    clearTimeout(end);
    if (r && (r.status === 401 || r.headers.get(SWITCHED_HEADER) === "1")) {
      if (read(NOW) === was) write(NOW, OUT);
      return false;
    }
    const left = going(id);
    // Another tab has the answer already.
    if (left === null) return read(NOW) === id;
    if (!left) return !!r?.ok;
    await new Promise((ok) => setTimeout(ok, ASK_MS));
  }
}
let holding = false;
/** `drawn`: this member's page is on screen. Else nothing is yet, and the same address opens again. */
async function hold(id: string, drawn: boolean): Promise<void> {
  if (holding || leaving) return;
  holding = true;
  document.documentElement.style.visibility = "hidden";
  const here = await stillHere(id);
  holding = false;
  if (!here) return leave(true);
  if (leaving) return;
  write(NOW, id);
  if (!drawn) return window.location.reload();
  document.documentElement.style.visibility = "";
}
/** Nobody is signed in, or somebody just signed in on this page: a sign-out still marked as on its way is over, and holds nobody who signs in now. */
export const sinceThen = (): void => void (going(null) !== null && write(NOW, OUT));
/** The last member whose things are in this browser's storage. */
const LAST = "tp_who";

/** In a tab's own storage: the setting that may not have saved before it left, and whose. */
const LOST = "tp_lost";

let owner: string | null = null;
let leaving = false;

const read = (k: string): string | null => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string): boolean => {
  try {
    window.localStorage.setItem(k, v);
    return window.localStorage.getItem(k) === v;
  } catch {
    return false;
  }
};

/** Kept when the member changes: about the browser or how the visitor came, never about a member. */
const DEVICE = new Set([...OURS, LAST, "tp_look", "tp_member", "tp_ref", "tp_sent", "tp_beta", "rn_art3", "rn_connect", DAYS]);
/** Kept too: the key names its member (or a paper only its owner can open), so nobody else's page ever reads it. */
const OWNED = ["rn-msg-drafts:", "rn-msg-outbox:", "rn-proposal-unsaved:", "tp_counts_", "tp_journey_", "tp_confirm_skip_", "tp_day1_done_", "tp_check_done_"];
export const keptOnSwitch = (key: string): boolean => DEVICE.has(key) || OWNED.some((p) => key.startsWith(p));

/** Everything the last member left that does not name them goes: a new key is cleared unless it is listed above. */
function clearLast(): void {
  forgetPlaces();
  try {
    for (const k of Object.keys(window.localStorage)) if (!keptOnSwitch(k)) window.localStorage.removeItem(k);
  } catch {}
  try {
    window.sessionStorage.clear();
  } catch {}
}

/** Off the screen at once, then loaded again. `home`: at the front page, since the address was the last member's place. */
function leave(home: boolean): void {
  if (leaving) return;
  leaving = true;
  // A switch still on its way here, and nobody could ask this tab to finish first (clearTheWay): it says so when it is looked at again.
  const lost = home ? mayLose() : null;
  document.documentElement.style.visibility = "hidden";
  if (home) forgetPlaces();
  // Before the page goes: a screen that keeps its unsaved words on the way out keeps none after Sign out.
  if (read(NOW)?.startsWith(OUT)) forgetTyped();
  // Somebody else is signed in now, or this one signed out: nothing of the tab's own waits for the next. A sign-in that ran out keeps its words.
  if (home && read(NOW) && read(NOW) !== owner)
    try {
      window.sessionStorage.clear();
    } catch {}
  if (lost)
    try {
      window.sessionStorage.setItem(LOST, JSON.stringify({ who: owner, line: lost }));
    } catch {}
  if (home) window.location.replace("/");
  else window.location.reload();
}

/** The line about that, once: for the member it happened to, or the front page nobody is signed in on. Never for somebody else. */
export function takeLost(id: string | null): string | null {
  try {
    const x = JSON.parse(window.sessionStorage.getItem(LOST) ?? "null") as { who: string; line: string } | null;
    window.sessionStorage.removeItem(LOST);
    return x && (!id || id === x.who) ? x.line : null;
  } catch {
    return null;
  }
}

export function claimTab(id: string | null): boolean {
  if (typeof window === "undefined") return true;
  if (leaving) return false;
  if (owner) {
    if (owner === id) return true;
    if (!id && read(NOW) !== OUT) write(NOW, "");
    leave(true);
    return false;
  }
  if (!id) return sinceThen(), true;
  // Opened while a sign-out is on its way: nothing is drawn until Merlin has it.
  if (going(id)) return void hold(id, false), false;
  const last = read(LAST);
  // Before this was kept: another member's counts in the storage say somebody else was here.
  const stranger = last ? last !== id : strangers(id);
  if (stranger) clearLast();
  const kept = write(LAST, id);
  const held = tabIsFor(id);
  if (held !== null) forgetPlaces();
  write(NOW, id);
  // Something may have been read from the storage already (the last visit's day, a kept tab): start clean, once.
  if ((stranger && kept) || held !== null) {
    // Another member's tab, opened again by the browser: the address was their place too.
    leave(!!held && opened() !== "navigate");
    return false;
  }
  owner = id;
  return true;
}
/** How this page load began: "navigate" by a link or an address, else by a reload, Back, or the browser bringing a tab back. */
const opened = (): string => {
  try {
    return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type ?? "navigate";
  } catch {
    return "navigate";
  }
};
const strangers = (id: string): boolean => {
  try {
    return Object.keys(window.localStorage).some((k) => k.startsWith("tp_counts_") && k !== `tp_counts_${id}`);
  } catch {
    return false;
  }
};

/** A tap on Sign out: what they typed and had not saved goes from this browser (keptText.ts), in every open tab. */
export function saySignedOut(): void {
  countOut();
  write(NOW, OUT);
  forgetTyped();
}
/** The page is shut or left with the sign-out only just sent. What they typed goes now; the other tabs wait for Merlin's word (hold). */
export function sayLeaving(): void {
  const now = read(NOW);
  countOut();
  write(NOW, `${OUT}${Date.now()}:${owner ?? (now?.startsWith(OUT) ? "" : now) ?? ""}`);
  forgetTyped();
}
/** Sends the sign-out. The page shut before its answer: the other tabs are told all the same. */
export async function sending<T>(send: () => Promise<T>): Promise<T> {
  window.addEventListener("pagehide", sayLeaving);
  try {
    return await send();
  } finally {
    window.removeEventListener("pagehide", sayLeaving);
  }
}
/** Signed out: this page and every other open tab go to the front page, with nothing kept in memory. */
export function leaveSignedOut(): void {
  saySignedOut();
  leave(true);
}

/** Someone else is signed in here now, or nobody is. Null: the storage can't say. */
const moved = () => {
  const now = read(NOW);
  return !!owner && now !== null && now !== owner;
};

if (typeof window !== "undefined") {
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
    if (!owner || !url || !(url.startsWith("/api/") || url.startsWith(`${window.location.origin}/api/`))) return plain(input, init);
    const headers = new Headers(init?.headers);
    headers.set(TAB_HEADER, owner);
    const r = await plain(input, { ...init, headers });
    if (r.status !== 409 || r.headers.get(SWITCHED_HEADER) !== "1") return r;
    leave(true);
    // The page is going: nothing waits for this answer, and no error shows on the way out.
    return new Promise<Response>(() => {});
  };
  const change = () => (owner && going(owner) !== null ? void hold(owner, true) : leave(true));
  window.addEventListener("storage", (e) => e.key === NOW && moved() && change());
  // Back to a page the browser kept as it was, or to a tab that slept through the change.
  const look = () => document.visibilityState === "visible" && moved() && change();
  window.addEventListener("pageshow", look);
  window.addEventListener("focus", look);
  document.addEventListener("visibilitychange", look);
}
