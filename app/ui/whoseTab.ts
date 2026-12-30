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
  if (read(NOW) === OUT) forgetTyped();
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
  if (!id) return true;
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
  const plain = window.fetch.bind(window);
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
  window.addEventListener("storage", (e) => e.key === NOW && moved() && leave(true));
  // Back to a page the browser kept as it was, or to a tab that slept through the change.
  const look = () => document.visibilityState === "visible" && moved() && leave(true);
  window.addEventListener("pageshow", look);
  window.addEventListener("focus", look);
  document.addEventListener("visibilitychange", look);
}
