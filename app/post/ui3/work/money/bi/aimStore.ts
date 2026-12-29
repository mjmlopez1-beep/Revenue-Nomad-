"use client";

/** How long winning a client takes the member, their reminder, and how far set-up got (GET and POST /api/money/aim, RN_BI). Read once, shown at once, theirs alone. */
import { useEffect, useSyncExternalStore } from "react";
import type { Aim } from "@/lib/moneyAim";
import { errorText } from "../../../../../ui/shared";

interface Held {
  aim: Aim | null;
  /** No client in Money yet, as the server has it. */
  empty: boolean;
  failed: boolean;
}
let held: Held = { aim: null, empty: false, failed: false };
let loading: Promise<void> | null = null;
let turn = 0;
const subs = new Set<() => void>();
const put = (h: Partial<Held>) => ((held = { ...held, ...h }), subs.forEach((f) => f()));
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

function load(): Promise<void> {
  const asked = turn;
  return (loading ??= (async () => {
    try {
      const r = await fetch("/api/money/aim", { cache: "no-store" });
      const j = (await r.json().catch(() => null)) as { aim?: Aim; empty?: boolean } | null;
      if (asked === turn) put(r.ok && j?.aim ? { aim: j.aim, empty: !!j.empty, failed: false } : { failed: true });
    } catch {
      put({ failed: true });
    } finally {
      loading = null;
    }
  })());
}
/** Set-up has not been on screen yet, for a member with no client in Money (Setup.tsx says so as it opens). */
export const setupUnseen = (): boolean => !!held.aim && held.empty && !held.aim.setup;
/** `on` false: nothing is asked for (the switch is off). */
export function useAim(on = true): Held {
  const h = useSyncExternalStore(sub, () => held, () => held);
  useEffect(() => {
    if (on && !held.aim) void load();
  }, [on]);
  return h;
}
/** One change, shown at once. The answer is the sentence that says why not, or null. */
export async function saveAim(set: { win?: Aim["win"]; remind?: string | null; setup?: Aim["setup"] }): Promise<string | null> {
  const was = held.aim;
  const mine = ++turn;
  const next: Aim = { ...was, ...set, remind: set.remind === undefined ? was?.remind : (set.remind ?? undefined) };
  if (was?.setup?.done && next.setup) next.setup = { ...next.setup, done: true };
  // Another day, or none: the one before it rang, not this one.
  if (set.remind !== undefined) delete next.rang;
  put({ aim: next });
  let say = "That didn't go through. Try again.";
  try {
    const r = await fetch("/api/money/aim", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, body: JSON.stringify(set) });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; aim?: Aim; say?: string; error?: string } | null;
    if (r.ok && j?.ok && j.aim) {
      if (mine === turn) put({ aim: j.aim });
      return null;
    }
    say = j?.say ?? errorText(r.status, j?.error, say);
  } catch {}
  if (mine === turn) put({ aim: was });
  return say;
}
