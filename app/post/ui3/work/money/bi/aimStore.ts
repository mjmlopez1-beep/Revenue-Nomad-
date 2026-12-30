"use client";

/** How long winning a client takes the member, their reminder, and how far set-up got (GET and POST /api/money/aim, RN_BI). Read once, shown at once, theirs alone. */
import { useEffect, useSyncExternalStore } from "react";
import type { Aim } from "@/lib/moneyAim";
import { Lane, NOT_SAVED } from "../../../../../ui/instant";
import { errorText } from "../../../../../ui/shared";

interface Held {
  aim: Aim | null;
  /** No client in Money yet, as the server has it. */
  empty: boolean;
  failed: boolean;
}
let held: Held = { aim: null, empty: false, failed: false };
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
/** A tap shows at once and saves behind it (app/ui/instant.ts): `held` is the server's, `shown` is it with those taps on it. */
const aimLane = new Lane<Aim>("aim", "Your aim");
let shown = held;
const tell = () => ((shown = held.aim ? { ...held, aim: aimLane.over(held.aim) } : held), subs.forEach((f) => f()));
const put = (h: Partial<Held>) => ((held = { ...held, ...h }), tell());
aimLane.subscribe(tell);
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

function load(): Promise<void> {
  return (loading ??= (async () => {
    try {
      const { r, j } = await aimLane.read(async () => {
        const r = await fetch("/api/money/aim", { cache: "no-store" });
        return { r, j: (await r.json().catch(() => null)) as { aim?: Aim; empty?: boolean } | null };
      });
      put(r.ok && j?.aim ? { aim: j.aim, empty: !!j.empty, failed: false } : { failed: true });
    } catch {
      put({ failed: true });
    } finally {
      loading = null;
    }
  })());
}
/** Set-up has not been on screen yet, for a member with no client in Money (Setup.tsx says so as it opens). */
export const setupUnseen = (): boolean => !!shown.aim && shown.empty && !shown.aim.setup;
/** `on` false: nothing is asked for (the switch is off). */
export function useAim(on = true): Held {
  const h = useSyncExternalStore(sub, () => shown, () => shown);
  useEffect(() => {
    if (on && !held.aim) void load();
  }, [on]);
  return h;
}
/** One change, shown at once. The answer is the sentence that says why not, or null. */
export async function saveAim(set: { win?: Aim["win"]; remind?: string | null; setup?: Aim["setup"] }): Promise<string | null> {
  const show = (was: Aim | null): Aim => {
    const next: Aim = { ...was, ...set, remind: set.remind === undefined ? was?.remind : (set.remind ?? undefined) };
    if (was?.setup?.done && next.setup) next.setup = { ...next.setup, done: true };
    // Another day, or none: the one before it rang, not this one.
    if (set.remind !== undefined) delete next.rang;
    return next;
  };
  // Not read yet: there is something to lay the tap on.
  if (!held.aim) put({ aim: {} as Aim });
  const r = await aimLane.tap({
    key: Object.keys(set).sort().join(),
    show,
    save: async (leaving) => {
      const r = await fetch("/api/money/aim", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, body: JSON.stringify(set), ...(leaving ? { keepalive: true } : {}) });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; aim?: Aim; say?: string; error?: string } | null;
      const aim = r.ok && j?.ok ? j.aim : undefined;
      return aim ? { ok: true, message: "", land: () => put({ aim }) } : { ok: false, message: j?.say ?? errorText(r.status, j?.error, NOT_SAVED) };
    },
  });
  return r.ok || r.overtaken ? null : r.message;
}
