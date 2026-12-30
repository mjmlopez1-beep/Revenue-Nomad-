"use client";

/**
 * Notes on their way in Messages. A note shows in its conversation the moment it is sent and stays there until Merlin
 * has it: sending, or not sent with its reason, Try again and Delete. The box never gets old words back, so what is typed
 * next is never lost.
 *
 * Every note carries its own id (`cid`). The server keeps one message per id, so sending one again (Try again, a
 * dropped answer, a reload in the middle) never sends it twice. Notes not yet with Merlin are kept in this browser under
 * the member's id: a reload or a closed tab loses none. One that never went is kept for 30 days (ui/keptText.ts).
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ConversationRec, SharedCo } from "@/lib/tableTypes";
import { errorText } from "../../ui/shared";
import { keepDated, oldEntry } from "../../ui/keptText";

export interface Note {
  cid: string;
  /** The conversation it goes in. */
  conv: string;
  text: string;
  /** A company shared (the new Messages): its card as the member sees it. `text` is empty. */
  share?: SharedCo;
  /** The message it answers (the new Messages). */
  re?: string;
  at: string;
  state: "sending" | "failed";
  /** Why it did not go, in words. */
  why?: string;
  /** Merlin could not be reached: it goes again by itself when the connection is back. */
  net?: boolean;
}
export type Landed = { conversation?: ConversationRec; unread?: number };

/** A note still marked sending when the page opens goes again by itself up to this long after it was written; older, the member decides. */
const RESUME_MS = 10 * 60_000;
/** A connection that fails, or Merlin restarting, is tried again quietly before the note says Not sent. */
export const TRIES_MS = [0, 1_000, 3_000];
const TIMEOUT_MS = 15_000;
const UNREACHED = "Check your connection.";
const keyOf = (member: string) => `rn-msg-outbox:${member}`;

export const newCid = (): string => {
  const b = new Uint8Array(15);
  crypto.getRandomValues(b);
  return `n${[...b].map((x) => (x % 36).toString(36)).join("")}${Date.now().toString(36)}`;
};

const NONE: Note[] = [];
let mem: { member: string; notes: Note[] } | null = null;
const subs = new Set<() => void>();
const landed = new Set<(r: Landed) => void>();
/** Hear a note land: its conversation as it now stands. */
export const onLanded = (f: (r: Landed) => void) => (landed.add(f), () => void landed.delete(f));

function stored(member: string): Note[] | null {
  try {
    const j = JSON.parse(window.localStorage.getItem(keyOf(member)) ?? "[]");
    return Array.isArray(j) ? j.filter((n) => n && typeof n.cid === "string" && typeof n.conv === "string" && typeof n.text === "string" && !oldEntry(n)) : [];
  } catch {
    return null;
  }
}
function read(member: string): Note[] {
  if (mem?.member !== member) mem = { member, notes: stored(member) ?? [] };
  return mem.notes;
}
/** One change to the notes, on what the browser holds now (another tab may have changed it since). */
function change(member: string, f: (n: Note[]) => Note[]) {
  const notes = f(stored(member) ?? read(member));
  mem = { member, notes };
  keepDated(keyOf(member), notes);
  subs.forEach((s) => s());
}
const patch = (member: string, cid: string, p: Partial<Note>) => change(member, (l) => l.map((n) => (n.cid === cid ? { ...n, ...p } : n)));

type Answer = { ok: true; r: Landed } | { ok: false; why: string; net: boolean };
async function post(n: Note): Promise<Answer> {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("/api/table", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, signal: stop.signal, body: JSON.stringify({ action: { type: "message.send", conversationId: n.conv, text: n.text, cid: n.cid, ...(n.share ? { share: n.share.id } : {}), ...(n.re ? { re: n.re } : {}) }, tail: 40 }) });
    const j = await res.json().catch(() => null);
    if (res.ok && j && !j.error) return { ok: true, r: j as Landed };
    // Merlin restarting answers 502 to 504, sometimes with a page instead of an answer: not a refusal.
    const down = [502, 503, 504].includes(res.status) || (res.ok && !j);
    return { ok: false, net: down, why: down ? "Merlin didn't answer." : errorText(res.status, j?.error, "Merlin didn't take it.") };
  } catch {
    return { ok: false, net: true, why: UNREACHED };
  } finally {
    clearTimeout(t);
  }
}

/** Notes of one conversation go one after another, so they land in the order they were written. */
const lines = new Map<string, Promise<void>>();
const going = new Set<string>();
function go(member: string, n: Note) {
  if (going.has(n.cid)) return;
  going.add(n.cid);
  const run = async () => {
    let a: Answer = { ok: false, why: UNREACHED, net: true };
    for (const wait of TRIES_MS) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      // Deleted while it waited its turn.
      if (!read(member).some((x) => x.cid === n.cid)) return;
      a = await post(n);
      if (a.ok || !a.net) break;
    }
    if (a.ok) {
      // The conversation with the message in it first, then the note goes: never a moment with neither.
      const r = a.r;
      landed.forEach((f) => f(r));
      change(member, (l) => l.filter((x) => x.cid !== n.cid));
    } else patch(member, n.cid, { state: "failed", why: a.why, net: a.net });
  };
  const before = lines.get(n.conv) ?? Promise.resolve();
  const mine = before
    .then(run)
    .catch(() => patch(member, n.cid, { state: "failed", why: UNREACHED, net: true }))
    .finally(() => {
      going.delete(n.cid);
      if (lines.get(n.conv) === mine) lines.delete(n.conv);
    });
  lines.set(n.conv, mine);
}

/** A note of this tab's is on its way there: its answer brings the conversation. */
export const sendingIn = (conv: string) => lines.has(conv);

export function sendNote(member: string, conv: string, text: string, share?: SharedCo, re?: string): Note {
  const n: Note = { cid: newCid(), conv, text, ...(share ? { share } : {}), ...(re ? { re } : {}), at: new Date().toISOString(), state: "sending" };
  change(member, (l) => [...l, n]);
  go(member, n);
  return n;
}
export function retryNote(member: string, cid: string) {
  const n = read(member).find((x) => x.cid === cid);
  if (!n || going.has(cid)) return;
  patch(member, cid, { state: "sending", why: undefined, net: undefined });
  go(member, n);
}
export const dropNote = (member: string, cid: string) => change(member, (l) => l.filter((n) => n.cid !== cid));

/** The page opened (or the connection is back): what was on its way goes again, what is too old waits for the member. */
export function resumeNotes(member: string, back = false, now = Date.now()) {
  for (const n of read(member)) {
    if (going.has(n.cid)) continue;
    if (n.state === "sending") {
      if (now - Date.parse(n.at) < RESUME_MS) go(member, n);
      else patch(member, n.cid, { state: "failed", why: "Merlin didn't answer." });
    } else if (back && n.net) retryNote(member, n.cid);
  }
}

const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));
/** Every note not yet with Merlin, oldest first. */
export function useOutbox(member: string): Note[] {
  useEffect(() => {
    resumeNotes(member);
    const back = () => resumeNotes(member, true);
    const other = (e: StorageEvent) => {
      if (e.key !== keyOf(member)) return;
      mem = { member, notes: stored(member) ?? [] };
      subs.forEach((s) => s());
    };
    window.addEventListener("online", back);
    window.addEventListener("storage", other);
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("storage", other);
    };
  }, [member]);
  const get = useCallback(() => (typeof window === "undefined" ? NONE : read(member)), [member]);
  return useSyncExternalStore(sub, get, () => NONE);
}
