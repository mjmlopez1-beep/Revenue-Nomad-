"use client";

/**
 * Enrich with Clay from the browser (/api/integrations/clay/*): the status and the member's own
 * results, read once per page load and shared by Integrations and every Clay button (a work email only:
 * Clay is never asked for a phone); Connect Clay (a
 * page load to Clay and back), Disconnect, and one lookup (POST find, then GET result while Clay is
 * still looking). Tokens never reach the browser; values are the member's own, shown only to them.
 *
 * A Clay button tapped while Clay isn't connected keeps what it was for (sessionStorage, 20 minutes):
 * Connect Clay on Integrations comes back to that page, and that same mark runs once, by itself.
 */
import { useEffect, useState } from "react";
import { dropTyped, keepTyped, readTyped } from "../ui/keptText";
import type { ClayField, ClayFindAnswer, ClayKind, ClayMine, ClayStatus } from "@/lib/clay/types";
import { CLAY_WORDS, clayFinds, clayKey } from "@/lib/clay/types";
import { errorText } from "../ui/shared";

const BASE = "/api/integrations/clay";
const NETWORK = "Merlin couldn't be reached. Check your connection and try again.";
export const CLAY_SETTINGS = "/?p=settings&sec=conn&open=clay";

/**
 * `finding`: the lookups still running in this tab ("p:<id>|email"), shared, so every view of that person (the
 * card closed and opened again, the company page's list, the full record) says "Finding in your Clay" until
 * Clay answers, and the value lands in all of them without a reload.
 */
type Snap = { status: ClayStatus | null; mine: ClayMine; failed: boolean; finding: Record<string, true> };
let snap: Snap = { status: null, mine: {}, failed: false, finding: {} };
const findKey = (key: string, field: ClayField) => `${key}|${field}`;
/** A lookup for this person's field is still running in this tab. */
export const clayFinding = (s: Pick<Snap, "finding">, kind: ClayKind, id: string, field: ClayField): boolean => !!s.finding[findKey(clayKey(kind, id), field)];
const pend = (key: string, field: ClayField, on: boolean) => {
  const k = findKey(key, field);
  if (!!snap.finding[k] === on) return;
  const next = { ...snap.finding };
  if (on) next[k] = true;
  else delete next[k];
  set({ finding: next });
};
let loading: Promise<void> | null = null;
const subs = new Set<(s: Snap) => void>();
const set = (next: Partial<Snap>) => {
  snap = { ...snap, ...next };
  subs.forEach((f) => f(snap));
};

export function loadClay(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = fetch(`${BASE}/status`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { status: ClayStatus; mine?: ClayMine }) => set({ status: j.status, mine: j.mine ?? {}, failed: false }))
    .catch(() => set({ failed: true }))
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** The member's Clay status and their own results, shared. Status is null while it loads. `on` false: nothing is asked for. */
export function useClay(on = true): Snap {
  const [s, setS] = useState(snap);
  useEffect(() => {
    subs.add(setS);
    if (on && !snap.status && !loading) void loadClay();
    setS(snap);
    return () => {
      subs.delete(setS);
    };
  }, [on]);
  return s;
}

/** The member's own Clay value for one record's field, when their Clay found one. */
export const clayValueOf = (mine: ClayMine, kind: ClayKind, id: string, field: ClayField): string | null => mine[clayKey(kind, id)]?.[field] ?? null;

type Err = { error: string; code?: string };
async function ask<T>(path: string, init?: RequestInit): Promise<T | Err> {
  try {
    const r = await fetch(`${BASE}/${path}`, { cache: "no-store", ...init });
    const j = (await r.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (r.ok) return j as T;
    return { error: errorText(r.status, j.error, "That didn't go through. Try again."), code: j.code };
  } catch {
    return { error: NETWORK, code: "network" };
  }
}
const isErr = (x: unknown): x is Err => !!x && typeof (x as Err).error === "string";

/** Remember a found value at once, so every mark on the page shows it. */
function keep(a: ClayFindAnswer) {
  const r = { ...(snap.mine[a.key] ?? { at: new Date().toISOString() }) };
  if (a.state === "found" && a.value) r[a.field] = a.value;
  if (a.state === "none") r.none = { ...(r.none ?? {}), [a.field]: new Date().toISOString() };
  set({ mine: { ...snap.mine, [a.key]: r } });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * One lookup with the member's Clay: the tap, then, while Clay is still looking, the result every 2
 * seconds for up to a minute. Past that it answers "finding" ("Still finding in your Clay. We'll fill
 * it in when Clay answers.") and keeps asking quietly every 10 seconds for up to 10 minutes: the value
 * shows on every mark for it as soon as Clay answers. Errors come back as { state: "error", message }.
 */
export async function findWithClay(kind: ClayKind, id: string, field: ClayField): Promise<ClayFindAnswer> {
  const key = clayKey(kind, id);
  // Email only: a phone is never asked of Clay (lib/clay/types.ts CLAY_FIELDS).
  if (!clayFinds(field)) return { state: "error", field, key, message: CLAY_WORDS.emailOnly, code: "email_only" };
  pend(key, field, true);
  try {
    return await lookup(kind, id, key, field);
  } finally {
    if (!waitingOn.has(findKey(key, field))) pend(key, field, false);
  }
}
/** Lookups answered "finding" and still asked about quietly in the background. */
const waitingOn = new Set<string>();
async function lookup(kind: ClayKind, id: string, key: string, field: ClayField): Promise<ClayFindAnswer> {
  let a = await ask<ClayFindAnswer>("find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id, field }) });
  const until = Date.now() + 60_000;
  while (!isErr(a) && a.state === "finding" && Date.now() < until) {
    await sleep(2_000);
    a = await ask<ClayFindAnswer>(`result?${new URLSearchParams({ key, field })}`);
  }
  if (isErr(a)) return { state: "error", field, key, message: a.error, ...(a.code ? { code: a.code } : {}) };
  if (a.state === "finding") {
    const fk = findKey(key, field);
    waitingOn.add(fk);
    void (async () => {
      try {
        const end = Date.now() + 10 * 60_000;
        while (Date.now() < end) {
          await sleep(10_000);
          const b = await ask<ClayFindAnswer>(`result?${new URLSearchParams({ key, field })}`);
          if (isErr(b) || b.state !== "finding") {
            if (!isErr(b)) keep(b);
            return;
          }
        }
      } finally {
        waitingOn.delete(fk);
        pend(key, field, false);
      }
    })();
    return { state: "finding", field, key, message: CLAY_WORDS.stillFinding };
  }
  keep(a);
  if (a.state === "reconnect") void loadClay(true);
  return a;
}

export async function disconnectClay(): Promise<{ message: string } | Err> {
  const r = await ask<{ status: ClayStatus; message: string }>("disconnect", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  if (!isErr(r)) set({ status: r.status });
  return r;
}

/* ---------- Connect Clay, and the tap that waits for it ---------- */

const PENDING = "rn_clay_pending";
type Pending = { kind: ClayKind; id: string; field: ClayField; back: string; at: number };

/** A mark tapped before Clay was connected: what it was for, and the page to come back to. */
export function rememberTap(kind: ClayKind, id: string, field: ClayField): void {
  try {
    const back = `${window.location.pathname}${window.location.search}`;
    keepTyped("session", PENDING, JSON.stringify({ kind, id, field, back, at: Date.now() } satisfies Pending));
  } catch {}
}
function pending(): Pending | null {
  try {
    const p = JSON.parse(readTyped("session", PENDING) ?? "null") as Pending | null;
    return p && Date.now() - p.at < 20 * 60_000 ? p : null;
  } catch {
    return null;
  }
}
/** Connect Clay: off to Clay's consent page, and back to the page of a waiting tap (else Integrations). */
export function startClay(): void {
  const p = pending();
  const back = p?.back ?? CLAY_SETTINGS;
  window.location.assign(`${BASE}/start?back=${encodeURIComponent(back)}`);
}

/** ?clay=connected|denied|failed|unavailable from Clay's way back, read when this file loads (once). */
export type ClayNotice = "connected" | "denied" | "failed" | "unavailable";
const NOTICE = /^(connected|denied|failed|unavailable)$/;
/**
 * The callback also sets a short cookie (rn_clay_back, 2 minutes) with the same outcome: the app may
 * rewrite its address before this file loads (a record opens with its own address), and the cookie
 * outlives that. Read once, then cleared.
 */
function backCookie(): ClayNotice | null {
  try {
    const m = /(?:^|;\s*)rn_clay_back=([a-z]+)/.exec(document.cookie);
    return m && NOTICE.test(m[1]) ? (m[1] as ClayNotice) : null;
  } catch {
    return null;
  }
}
function clearBackCookie() {
  try {
    document.cookie = "rn_clay_back=; path=/; max-age=0; samesite=lax";
  } catch {}
}
let notice: ClayNotice | null = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("clay") ?? "";
  return NOTICE.test(v) ? (v as ClayNotice) : backCookie();
})();
/**
 * The address asked for Clay's card (open=clay: Clay's way back lands on CLAY_SETTINGS), read when this file
 * loads, before the app rewrites its address. Clay's card opens once for it, like the other connections' cards.
 */
let openAsked = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("open") === "clay";
export function takeClayOpen(): boolean {
  const o = openAsked;
  openAsked = false;
  return o;
}
export function takeClayNotice(): ClayNotice | null {
  const n = notice ?? backCookie();
  notice = null;
  clearBackCookie();
  if (n)
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("clay")) {
        u.searchParams.delete("clay");
        window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      }
    } catch {}
  return n;
}
let connectedNow: boolean | null = notice === "connected" ? true : null;
const backConnected = () => (connectedNow ??= typeof window !== "undefined" && backCookie() === "connected");
/**
 * Back from connecting Clay: the mark that was tapped before runs once, by itself. True for exactly
 * one mark (the one the tap was for), and only on the way back from a connect that worked.
 */
export function takeWaitingTap(kind: ClayKind, id: string, field: ClayField): boolean {
  if (!backConnected()) return false;
  const p = pending();
  if (!p || p.kind !== kind || p.id !== id || p.field !== field) return false;
  connectedNow = false;
  clearBackCookie();
  try {
    dropTyped("session", PENDING);
  } catch {}
  return true;
}
/** Back from connecting Clay with a tap waiting: the record opens where its people are, so that mark can run. */
export const clayTapWaiting = (): boolean => backConnected() && !!pending();
export const CLAY_NOTICE_WORDS: Record<ClayNotice, string> = {
  connected: CLAY_WORDS.connected,
  denied: CLAY_WORDS.denied,
  failed: CLAY_WORDS.failed,
  unavailable: CLAY_WORDS.unavailable,
};

/** Tests and stories: set the shared status by hand. */
export const _claySnap = { set };
