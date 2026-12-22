"use client";

/**
 * Home's day in the page (lib/dayTypes.ts HomeDay): read from GET /api/table?home=1 and drawn as it came. A tap shows at
 * once (dayTypes.ts `after`, the server's own words on the same lists), its save goes out, and the day is read again; a
 * refusal takes the tap back and says why. The server's answer always wins: the page never ranks or counts.
 */
import { useEffect, useSyncExternalStore } from "react";
import { after, type DayTap, type HomeDay } from "@/lib/dayTypes";
import { memberTimeZone } from "@/lib/localDay";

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

/** Read the day again. Reads can overlap: only the newest one that started lands. */
export async function loadDay(): Promise<void> {
  const me = ++seq;
  try {
    const r = await fetch(`/api/table?home=1&tz=${encodeURIComponent(memberTimeZone())}${sinceAt ? `&since=${encodeURIComponent(sinceAt)}` : ""}`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as HomeDay;
    if (!Array.isArray(d.picks)) throw new Error("not a day");
    if (me < landed) return;
    landed = me;
    base = d;
    failed = false;
    readAt = Date.now();
    // A tap whose save was in before this read began is in the answer now.
    pending = pending.filter((p) => p.saved === null || p.saved > me);
  } catch {
    if (me < landed) return;
    // A day already on the page stays: what the member sees is still theirs. Only a first read that fails says so.
    failed = !base;
    pending = pending.filter((p) => p.saved === null);
  }
  tell();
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
    const back = () => document.visibilityState === "visible" && Date.now() - readAt > STALE_MS && void loadDay();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [on, since]);
  return { day, failed: f };
}
