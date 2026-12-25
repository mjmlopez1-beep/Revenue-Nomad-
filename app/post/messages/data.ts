"use client";

/**
 * What both looks of Messages share (Messages.tsx, the old look and the records' sheets; and
 * messages/Messages2.tsx, the new look's three columns): the list from GET /api/table?messages=1
 * kept fresh, the actions (message.*), the unread count for the rail, the tab bar and the bell,
 * the conversation to open first, and how a time reads.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ConversationRec } from "@/lib/tableTypes";
import type { Me } from "@/lib/tableTypes";
import { errorText, post } from "../../ui/shared";
import { COMPANY_PRICE, COMPANY_PRICE_SAY } from "@/lib/tableFields";
import { freeCompanyNow, proOpensUsed } from "../display";
import { CAPPED_SHORT, creditsSay, priceOf } from "@/lib/priceWords";
import type { FactRef } from "../model";
import { liveUp } from "./liveUp";
import { changedSince, forget, getKept, keepFailed, keepList, keepOlder, keepOne, keepSame, onKept, oneOf, startCheck, type Kept } from "./store";

/* ---------- the unread count ---------- */

/** Sent on window when the unread count changes here (a conversation was read), so the badges follow at once. */
const UNREAD_EVENT = "tp-unread";
export const tellUnread = (n: number) => window.dispatchEvent(new CustomEvent(UNREAD_EVENT, { detail: n }));

/**
 * Conversations with something unread: the view's count, kept fresh by a light check every
 * minute while the tab is in view, and at once when Messages reads one.
 */
export function useUnread(fromView: number | undefined): number {
  const [n, setN] = useState(fromView ?? 0);
  useEffect(() => setN(fromView ?? 0), [fromView]);
  useEffect(() => {
    const on = (e: Event) => setN(Number((e as CustomEvent).detail) || 0);
    window.addEventListener(UNREAD_EVENT, on);
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/table?unread=1", { cache: "no-store" });
        const j = await r.json();
        if (r.ok && typeof j.unread === "number") setN(j.unread);
      } catch {}
    };
    const t = setInterval(tick, 60_000);
    // Back at this tab: the count is right at once.
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener(UNREAD_EVENT, on);
    };
  }, []);
  return n;
}

export function when(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

/* ---------- data ---------- */

export type Act = { type: string; [k: string]: unknown };
export type ActAnswer = { message?: string; conversation?: ConversationRec; unread?: number; error?: string };
export const send = (action: Act) => post<ActAnswer>({ action, tail: 40 });

/** Conversations are kept in store.ts, so a record can say "Open conversation" instead of offering a second opener. */
const KNOWN_FRESH = 30_000;
export const rememberOne = keepOne;
/** The page asks for the last few messages of each conversation, and more of the newest ones; the rest come as they are opened. */
const FEW = "tail=3&warm=6";
let tag: string | null = null;
let loading: Promise<void> | null = null;
/** Read the list again. Asked for while it is on its way, it is the same answer. `whole`: every message (the old look). */
export function loadConversations(whole = false): Promise<void> {
  loading ??= (async () => {
    const from = startCheck();
    try {
      const r = await fetch(`/api/table?messages=1${whole ? "" : `&${FEW}${tag && getKept().loaded ? `&tag=${tag}` : ""}`}`, { cache: "no-store" });
      const j = await r.json();
      if (r.status === 401) return forget(errorText(401, j?.error, "You're signed out. Sign in again to see your messages."));
      if (!r.ok) return keepFailed(errorText(r.status, j?.error, "Messages didn't load. Try again."));
      if (typeof j.unread === "number") tellUnread(j.unread);
      if (j.same) return keepSame();
      const k = keepList(j.conversations ?? [], from);
      tag = k.whole ? j.tag ?? null : null;
      for (const id of k.holes) void loadThread(id, 200);
    } catch {
      keepFailed("Merlin couldn't be reached. Check your connection and try again.");
    } finally {
      loading = null;
    }
  })();
  return loading;
}

const reading = new Map<string, Promise<void>>();
const readPart = async (id: string, q: string) => {
  const r = await fetch(`/api/table?thread=${encodeURIComponent(id)}${q}`, { cache: "no-store" });
  return r.ok ? ((await r.json()) as { conversation: ConversationRec; unread: number }) : null;
};
const once = (key: string, go: () => Promise<void>) => {
  const on = reading.get(key);
  if (on) return on;
  const p = go().catch(() => {}).finally(() => reading.delete(key));
  reading.set(key, p);
  return p;
};
/** Changed again while it was being read: read once more. */
const stale = new Set<string>();
/** A conversation's last messages, fresh. `changed`: Merlin just said it changed, so an answer already on its way may be too old. */
export const loadThread = (id: string, n = 40, changed = false): Promise<void> => {
  if (changed && reading.has(id)) stale.add(id);
  return once(id, async () => {
    for (let i = 0; i < 5; i++) {
      const from = startCheck();
      const a = await readPart(id, `&n=${n}`);
      if (!a) return;
      // The member wrote here while it was on its way: ask again, never put the older one back.
      if (changedSince(id, from)) continue;
      keepOne(a.conversation);
      tellUnread(a.unread);
      if (!stale.delete(id)) return;
    }
  });
};
/** The messages before the first one read so far. */
export const loadOlder = (id: string): Promise<void> =>
  once(`${id}<`, async () => {
    const before = oneOf(id)?.messages[0]?.id;
    if (!before || !oneOf(id)?.earlier) return;
    const a = await readPart(id, `&n=60&before=${encodeURIComponent(before)}`);
    if (a) keepOlder(id, a.conversation, before);
  });
/** Opened, or about to be: the last screens of it, when only a few of its messages are here. */
export const warmThread = (id: string) => {
  const c = oneOf(id);
  if (c?.earlier && c.messages.length < 20) void loadThread(id);
};

/** The conversation about this seat, if the viewer has one (null while unknown or when there is none). */
export function useConversationAbout(engagementId: string): ConversationRec | null {
  const pick = () => getKept().list?.find((c) => c.about.engagementId === engagementId) ?? null;
  const [c, setC] = useState<ConversationRec | null>(pick);
  useEffect(() => {
    const on = () => setC(pick());
    on();
    if (!getKept().loaded || Date.now() - getKept().at > KNOWN_FRESH) void loadConversations();
    return onKept(on);
  }, [engagementId]); // eslint-disable-line react-hooks/exhaustive-deps
  return c;
}

/**
 * Write to a seat holder who is a member, from outside the compose sheet (a move's drafted note,
 * MoveNote.tsx): the same action as "Message Ana" (message.start), so it goes into the conversation
 * about that seat when there is one already. The conversation is remembered for "Open conversation".
 */
export async function startSeatMessage(engagementId: string, text: string): Promise<ActAnswer> {
  const r = await send({ type: "message.start", engagementId, text });
  if (!r.error && r.conversation) rememberOne(r.conversation);
  return r;
}

/** A conversation the Messages page should open first (from "Open conversation" on a record). */
let openNext: string | null = null;
/** Open Messages at one conversation. */
export function openConversation(openPage: (p: "messages") => void, id: string) {
  openNext = id;
  openPage("messages");
}

const NOTHING: Kept = { list: null, loaded: false, failed: null, at: 0 };
const CHECK_MS = 15_000;
/** While new messages come by themselves (live.ts), the check is only a safety net. */
const CHECK_LIVE_MS = 90_000;
/** The conversations, there at once when they were read before, and checked behind them. */
export function useConversations(whole = false) {
  const k = useSyncExternalStore(onKept, getKept, () => NOTHING);
  useEffect(() => {
    void loadConversations(whole);
    // New replies show up while the page is open, and at once when the member comes back to it.
    const check = () => document.visibilityState === "visible" && void loadConversations(whole);
    const t = setInterval(() => (!liveUp() || Date.now() - getKept().at >= CHECK_LIVE_MS) && check(), CHECK_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [whole]);
  return { list: k.loaded ? k.list : null, failed: k.failed, load: () => loadConversations(whole), put: keepOne };
}

/** The conversation id in the address bar (?m=), from a message email's link. Read once, when the page opens. */
export function readM(): string | null {
  if (openNext) {
    const id = openNext;
    openNext = null;
    return id;
  }
  try {
    return new URLSearchParams(window.location.search).get("m");
  } catch {
    return null;
  }
}

/** The server's refusal when who held a seat is still locked for the member (lib/messages.ts message.start). */
export const SEAT_LOCKED_FIRST = /^Unlock who held this seat first/;
/** "Unlock and send"'s price: a company free on a free open, else its price; any other fact its own price (priceOf). */
/** The same in credits: what the one question before Unlock and send asks for. */
export const unlockSendCost = (me: Me, t: FactRef): number => (t.field === "identity" ? (freeCompanyNow(me) ? 0 : COMPANY_PRICE) : priceOf(t.field));
export function unlockSendPrice(me: Me, t: FactRef): string {
  if (t.field === "identity") return proOpensUsed(me) ? CAPPED_SHORT.toLowerCase() : freeCompanyNow(me) ? "free" : COMPANY_PRICE_SAY;
  return creditsSay(priceOf(t.field));
}

