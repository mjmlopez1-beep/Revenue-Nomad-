"use client";

/**
 * Home's day in the page (lib/dayTypes.ts HomeDay): read from GET /api/table?home=1 and drawn as it came. A tap shows at
 * once (dayTypes.ts `after`, the server's own words on the same lists), its save goes out, and the day is read again; a
 * refusal takes the tap back and says why. The server's answer always wins: the page never ranks or counts. When the
 * member's own day turns over on screen, it is read again by itself.
 */
import { useEffect, useSyncExternalStore } from "react";
import { after, type DayTap, type HomeDay } from "@/lib/dayTypes";
import { localDay, memberTimeZone } from "@/lib/localDay";
import type { ReplyPlan } from "@/lib/firstReply";
import { calmFetch } from "../../ui/shared";
import { onPathsChanged } from "../network/usePaths";

interface Pending {
  id: number;
  tap: DayTap;
  /** Its save is in: the next read that started after it has it. */
  saved: number | null;
}
let base: HomeDay | null = null;
let pending: Pending[] = [];
let shown: HomeDay | null = null;
let failed = false;
/** The newest read failed: asked again on the page's own clock while Home is on screen, whether or not an older day is up. */
let missed = false;
/** Reads on their way. */
let going = 0;
let readAt = 0;
let seq = 0;
let landed = 0;
let taps = 0;
/** The member's last visit before this one, when the page knows it: after two weeks the day says what changed. */
let sinceAt: string | null = null;
const subs = new Set<() => void>();
const tell = () => {
  shown = base && pending.length ? pending.reduce((d, p) => after(d, p.tap), base) : base;
  subs.forEach((f) => f());
};
/** A day this old is read again when Home shows. */
const STALE_MS = 60_000;
/** How often the page looks at its own clock while Home is on screen. It asks the server only for a new day, or after a read that failed. */
const CLOCK_MS = 20_000;
/** Reads asked for one new day: a server a little behind the member's clock still answers with the old one. */
const TURNS_MAX = 6;
let turn = { day: "", n: 0, at: 0 };
/**
 * The member's day turned over under a page left open: read it again. Once; if the answer is still the old day (or the read
 * failed), again after 1, 2, 4... minutes, a few times and no more. `shownDay`: the day on the page.
 */
export function dayTurned(shownDay: string | null, today: string, nowMs: number): boolean {
  if (!shownDay || shownDay === today) return false;
  if (turn.day !== today) turn = { day: today, n: 0, at: 0 };
  if (turn.n >= TURNS_MAX || (turn.n && nowMs - turn.at < STALE_MS * 2 ** (turn.n - 1))) return false;
  turn = { day: today, n: turn.n + 1, at: nowMs };
  return true;
}

/** Read the day again, waiting out a busy server (calmFetch). Reads can overlap: only the newest one that started lands. False: the page has the day from before. */
export async function loadDay(): Promise<boolean> {
  const me = ++seq;
  going++;
  try {
    const r = await calmFetch(`/api/table?home=1&tz=${encodeURIComponent(memberTimeZone())}${sinceAt ? `&since=${encodeURIComponent(sinceAt)}` : ""}`, { cache: "no-store" }, undefined, true);
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as HomeDay;
    if (!Array.isArray(d.picks)) throw new Error("not a day");
    if (me < landed) return true;
    landed = me;
    base = d;
    failed = missed = false;
    readAt = Date.now();
    // A tap whose save was in before this read began is in the answer now.
    pending = pending.filter((p) => p.saved === null || p.saved > me);
    tell();
    return true;
  } catch {
    if (me < landed) return true;
    // A day already on the page stays: what the member sees is still theirs. Only a first read that fails says so.
    failed = !base;
    missed = true;
    pending = pending.filter((p) => p.saved === null);
    tell();
    return false;
  } finally {
    going--;
  }
}

/** Show a tap at once, run its save, then read the day again. False: refused, and the page is as it was. */
export async function tapDay(tap: DayTap, save: () => Promise<boolean>): Promise<boolean> {
  const p: Pending = { id: ++taps, tap, saved: null };
  pending = [...pending, p];
  tell();
  const ok = await save().catch(() => false);
  if (!ok) {
    pending = pending.filter((x) => x.id !== p.id);
    tell();
    return false;
  }
  p.saved = seq + 1;
  void loadDay();
  return true;
}
/** Something already saved elsewhere on the page (a note sent from its sheet): shown at once, then read. */
export function sawDay(tap: DayTap): void {
  pending = [...pending, { id: ++taps, tap, saved: seq + 1 }];
  tell();
}

// Who the member knows changed (a file added, Google read): a way in on Home shows at once, never "No warm path yet" from before.
onPathsChanged(() => dayChanged());
/** What the day says of a company changed elsewhere (an unlock taken back): read at once while Home is on screen, else when it shows next. */
export function dayChanged(): void {
  readAt = 0;
  if (base && subs.size) void loadDay();
}

const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
const snapDay = () => shown;
const snapFail = () => failed;

/** The day as it stands. `on`: read it now, or again once it is a minute old (Home is on screen). */
export function useDay(on: boolean, since: string | null = null): { day: HomeDay | null; failed: boolean } {
  const day = useSyncExternalStore(sub, snapDay, () => null);
  const f = useSyncExternalStore(sub, snapFail, () => false);
  useEffect(() => {
    if (!on) return;
    if (since) sinceAt = since;
    if (!base || Date.now() - readAt > STALE_MS) void loadDay();
    const turned = () => dayTurned(base?.day ?? null, localDay(), Date.now());
    const back = () => document.visibilityState === "visible" && (Date.now() - readAt > STALE_MS || turned()) && void loadDay();
    // Left open overnight and never hidden: a clock, not one timer set for midnight, since a sleeping computer stops timers.
    const clock = setInterval(() => document.visibilityState === "visible" && (turned() || (missed && !going)) && void loadDay(), CLOCK_MS);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(clock);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on, since]);
  return { day, failed: f };
}

/**
 * Opening a company in the trial's last days can end the plan at that moment (the trial grows a week): what the member tapped stays
 * on the page until the note it opens is closed.
 */
let held: ReplyPlan | null = null;
export const holdPlan = (p: ReplyPlan | null): void => void (held !== p && ((held = p), subs.forEach((f) => f())));
export const useHeldPlan = (): ReplyPlan | null => useSyncExternalStore(sub, () => held, () => null);

/** The day on the page now, for a tap that just read it again. */
export const dayNow = (): HomeDay | null => shown;

/** The email of this person opens free: Your first reply's day says so, and the server checks it again when it is opened. */
export const freeEmailNow = (id: string | null): boolean => !!id && freePeople().includes(id);
export const useFreeEmail = (id: string | null): boolean => useSyncExternalStore(sub, () => freeEmailNow(id), () => false);
const NOBODY: readonly string[] = [];
const freePeople = () => shown?.reply?.free.people ?? NOBODY;
let asking = false;
/** Everyone whose email opens free now: a company's "Open all" leaves theirs out. For a member it is for, the day is read where Home was not open yet. */
export function useFreePeople(plan: { freeEmails?: number } | null | undefined): readonly string[] {
  const on = plan?.freeEmails !== undefined;
  useEffect(() => {
    if (!on || base || asking) return;
    asking = true;
    void loadDay().finally(() => (asking = false));
  }, [on]);
  return useSyncExternalStore(sub, freePeople, () => NOBODY);
}
