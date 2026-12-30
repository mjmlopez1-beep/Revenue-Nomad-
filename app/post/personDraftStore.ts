"use client";

/**
 * The member's drafted notes to people (lib/personDrafts.ts), read once a visit and shared by
 * every page that drafts to a person: Warm Paths, the company page and the person card open the
 * same note for the same person, so a change made in one shows in the other. Changes are kept
 * on the server (the personDraft action) a moment after the member stops typing, and at once
 * when the note closes. Nothing here sends a note anywhere.
 */
import { useEffect, useState } from "react";
import type { PersonDraft } from "@/lib/personDrafts";
import { post } from "../ui/shared";

type Snap = { drafts: Record<string, PersonDraft>; ready: boolean };
let snap: Snap = { drafts: {}, ready: false };
let loading: Promise<void> | null = null;
const subs = new Set<(s: Snap) => void>();
const tell = () => subs.forEach((f) => f(snap));

export function loadPersonDrafts(force = false): Promise<void> {
  if (loading && !force) return loading;
  const run = fetch("/api/table?drafts=1", { cache: "no-store", headers: { accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j: { drafts?: Record<string, PersonDraft> }) => {
      // A change kept here while the read was on its way wins over what the read says.
      snap = { drafts: { ...(j.drafts ?? {}), ...pendingNow() }, ready: true };
    })
    .catch(() => {
      snap = { ...snap, ready: true };
    })
    .finally(() => {
      loading = null;
      tell();
    });
  loading = run;
  return run;
}

/** The kept draft for this key, or null; `ready` once the member's drafts were read. */
export function usePersonDraft(key: string | null): { draft: PersonDraft | null; ready: boolean } {
  const [s, setS] = useState(snap);
  useEffect(() => {
    subs.add(setS);
    setS(snap);
    if (!snap.ready && !loading) void loadPersonDrafts();
    return () => {
      subs.delete(setS);
    };
  }, []);
  return { draft: key ? s.drafts[key] ?? null : null, ready: s.ready || !key };
}

/* ---------- keeping a change ---------- */

/** `n`: how many times it didn't go through. The last text wins, so a save that runs twice leaves the same note: this one is sent again by itself. */
const pending = new Map<string, { subject: string; body: string; t: ReturnType<typeof setTimeout> | null; n?: number }>();
/** The waits before it goes again: about two minutes in all, then with the next change (or when the page is left). */
const AGAIN_MS = [2000, 5000, 10_000, 20_000, 40_000, 60_000];
const pendingNow = (): Record<string, PersonDraft> => Object.fromEntries([...pending].map(([k, v]) => [k, { subject: v.subject, body: v.body, at: new Date().toISOString() }]));

async function send(key: string) {
  const p = pending.get(key);
  if (!p) return;
  pending.delete(key);
  if (p.t) clearTimeout(p.t);
  const r = await post<{ personDraft?: PersonDraft | null }>({ action: { type: "personDraft", op: "save", key, subject: p.subject, body: p.body } });
  if (r.error) {
    // A newer text is waiting already: that one goes. Merlin's own refusal would come again, so only a lost answer or a busy server is tried again.
    const n = p.n ?? 0;
    if (pending.has(key) || !/try again|a moment/i.test(r.error)) return;
    pending.set(key, { ...p, n: n + 1, t: n < AGAIN_MS.length ? setTimeout(() => void send(key), AGAIN_MS[n] * (0.75 + Math.random() / 2)) : null });
    return;
  }
  // Changed again while this one was on its way: the newer text is what the page shows.
  if (pending.has(key)) return;
  const d = r.personDraft ?? null;
  const next = { ...snap.drafts };
  if (d) next[key] = d;
  else delete next[key];
  snap = { ...snap, drafts: next };
  tell();
}

/** The member changed the note: shown at once on every page, kept on the server a moment later. */
export function keepPersonDraft(key: string, subject: string, body: string, wait = 700) {
  const was = pending.get(key);
  if (was?.t) clearTimeout(was.t);
  pending.set(key, { subject, body, t: setTimeout(() => void send(key), wait) });
  snap = { ...snap, drafts: { ...snap.drafts, [key]: { subject, body, at: new Date().toISOString() } } };
  tell();
}

/** Keep any change still waiting for this key now (the note is closing). */
export function flushPersonDraft(key: string) {
  if (pending.has(key)) void send(key);
}

/** Back to Merlin's draft: the member's version goes. */
export async function clearPersonDraft(key: string) {
  const was = pending.get(key);
  if (was?.t) clearTimeout(was.t);
  pending.delete(key);
  const next = { ...snap.drafts };
  delete next[key];
  snap = { ...snap, drafts: next };
  tell();
  await post({ action: { type: "personDraft", op: "clear", key } });
}
