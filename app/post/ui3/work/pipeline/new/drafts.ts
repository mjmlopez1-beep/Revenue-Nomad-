"use client";

/**
 * What the member is typing in the new Pipeline, kept until it is saved. A question closed by a tap beside it, by Back or by
 * another page opens again with the words that were in it. Kept on this page only, for half an hour, never stored.
 */
import { useRef, useState } from "react";

const DRAFT_MS = 30 * 60_000;
type Fields = Record<string, unknown>;
interface Draft {
  /** The fields the member changed, and what the server had for each when they first did. */
  v: Fields;
  was: Fields;
  at: number;
  /** The opened form's own id: the same form sent twice is one note, call or person. */
  tap: string;
}
/** By deal and question ("<deal>:call"). */
const drafts = new Map<string, Draft>();
const newTap = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
function draftOf(key: string): Draft | null {
  const d = drafts.get(key);
  if (!d) return null;
  if (Date.now() - d.at <= DRAFT_MS) return d;
  drafts.delete(key);
  return null;
}
/** Something typed about this deal waits to be saved. */
export const hasDraft = (deal: string): boolean => [...drafts.keys()].some((k) => k.startsWith(`${deal}:`) && !!draftOf(k));
/** The member took the deal off: what they were typing about it goes too. */
export const dropDrafts = (deal: string): void => [...drafts.keys()].forEach((k) => void (k.startsWith(`${deal}:`) && drafts.delete(k)));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/**
 * What a question holds: what the deal has (`start`), with the member's own changes over it. `base`: the same fields as the
 * server keeps them, where it says them another way. That is what goes with a save as "this is what I saw".
 */
export function useDraft<T extends object>(key: string, start: T, base: Fields = start as Fields) {
  const [, count] = useState(0);
  const draw = () => count((n) => n + 1);
  const mine = useRef("");
  mine.current ||= newTap();
  const now = useRef(base);
  now.current = base;
  const flying = useRef<Draft | null>(null);
  const d = flying.current ?? draftOf(key);
  return {
    v: { ...start, ...d?.v } as T,
    /** What the server had for each field the member changed. */
    was: (d?.was ?? {}) as Fields,
    tap: d?.tap ?? mine.current,
    /** One field, or several from one tap. A field put back as it was is not a change. */
    put(patch: Partial<T>) {
      const old = draftOf(key);
      const n: Draft = { v: { ...old?.v }, was: { ...old?.was }, at: Date.now(), tap: old?.tap ?? mine.current };
      for (const [k, x] of Object.entries(patch)) {
        if (same(x, (start as Fields)[k])) {
          delete n.v[k];
          delete n.was[k];
        } else {
          if (!(k in n.v)) n.was[k] = base[k];
          n.v[k] = x;
        }
      }
      if (Object.keys(n.v).length) drafts.set(key, n);
      else drafts.delete(key);
      draw();
    },
    /** On its way to the server: the same question opened meanwhile is empty, with an id of its own. */
    take() {
      flying.current = draftOf(key);
      drafts.delete(key);
    },
    /** Saved: nothing is left to keep. */
    done() {
      flying.current = null;
      mine.current = newTap();
    },
    /** It didn't go through: the words are there again. `seen`: the deal was changed elsewhere, and the member has now been told. */
    giveBack(seen = false) {
      const f = flying.current;
      flying.current = null;
      if (f && !drafts.has(key)) drafts.set(key, { ...f, at: Date.now(), was: seen ? Object.fromEntries(Object.keys(f.v).map((k) => [k, now.current[k]])) : f.was });
      draw();
    },
  };
}
