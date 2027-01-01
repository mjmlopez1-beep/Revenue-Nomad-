"use client";

/**
 * What both looks of Messages share (Messages.tsx, the old look and the records' sheets; and
 * messages/Messages2.tsx, the new look's three columns): the list from GET /api/table?messages=1
 * kept fresh, the actions (message.*), the unread count for the rail, the tab bar and the bell,
 * the conversation to open first, and how a time reads.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ConversationRec, FoundMessage, MessageRec } from "@/lib/tableTypes";
import { REACTIONS } from "@/lib/talk2";
import type { Me } from "@/lib/tableTypes";
import { Lane } from "../../ui/instant";
import { errorText, post } from "../../ui/shared";
import { COMPANY_PRICE, COMPANY_PRICE_SAY } from "@/lib/tableFields";
import { freeCompanyNow, proOpensUsed } from "../display";
import { CAPPED_SHORT, creditsSay, priceOf } from "@/lib/priceWords";
import type { FactRef } from "../model";
import { liveUp } from "./liveUp";
import { changedSince, forget, getKept, keepFailed, keepList, keepNote, keepOlder, keepOne, keepReplies, keepSame, onKept, oneOf, startCheck, type Kept } from "./store";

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
export type ActAnswer = { message?: string; conversation?: ConversationRec; unread?: number; error?: string; rx?: MessageRec["rx"]; said?: FoundMessage[] };
export const send = (action: Act) => post<ActAnswer>({ action, tail: 40 });

/** Conversations are kept in store.ts, so a record can say "Open conversation" instead of offering a second opener. */
const KNOWN_FRESH = 30_000;
export const rememberOne = keepOne;
/** The page asks for the last few messages of each conversation, and more of the newest ones; the rest come as they are opened. */
const FEW = "tail=3&warm=6";
let tag: string | null = null;
let loading: Promise<void> | null = null;
/** Read the list again. Asked for while it is on its way, it is the same answer. */
export function loadConversations(): Promise<void> {
  loading ??= (async () => {
    const from = startCheck();
    try {
      const r = await fetch(`/api/table?messages=1&${FEW}${tag && getKept().loaded ? `&tag=${tag}` : ""}`, { cache: "no-store" });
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
export const loadOlder = (id: string, n = 60): Promise<void> =>
  once(`${id}<`, async () => {
    const before = oneOf(id)?.messages[0]?.id;
    if (!before || !oneOf(id)?.earlier) return;
    const a = await readPart(id, `&n=${n}&before=${encodeURIComponent(before)}`);
    if (a) keepOlder(id, a.conversation, before);
  });
/* ---------- the new Messages: replies, reactions, and what was said ---------- */

/** A message and everything that answers it. "gone": it isn't there anymore. */
export const loadReplies = async (id: string, root: string): Promise<"ok" | "gone" | "failed"> => {
  const r = await fetch(`/api/table?thread=${encodeURIComponent(id)}&re=${encodeURIComponent(root)}`, { cache: "no-store" }).catch(() => null);
  if (r?.status === 404) return "gone";
  const j = r?.ok ? ((await r.json().catch(() => null)) as { messages: MessageRec[] } | null) : null;
  if (!j) return "failed";
  keepReplies(id, root, j.messages);
  return "ok";
};
const reacting = new Map<string, number>();
/** A reaction of this tab's is on its way: its own answer says how it went. */
export const reactingIn = (id: string) => !!reacting.get(id);
const rxLane = new Lane<null>("reactions", "A reaction");
/** Each message tapped, as the server last had it. */
const rxKept = new Map<string, { id: string; rx: MessageRec["rx"] }>();
/** A reaction on or off: on the screen at once, and as it was if Merlin didn't take it. The words to show when it didn't. */
export async function react(id: string, m: MessageRec, e: string, on: boolean): Promise<string | null> {
  const now = new Map((m.rx ?? []).map((r) => [r.e, r]));
  const r = now.get(e);
  if (!!r?.mine === on) return null;
  const who = (r?.who ?? []).filter((w) => w !== "You");
  if (on) now.set(e, { e, n: (r?.n ?? 0) + 1, mine: true, who: [...who, "You"] });
  else if (r!.n > 1) now.set(e, { e, n: r!.n - 1, who });
  else now.delete(e);
  const next = (REACTIONS as readonly string[]).flatMap((x) => now.get(x) ?? []);
  keepNote(id, m.id, { rx: next.length ? next : undefined });
  const k = `${m.id}:${e}`;
  if (!rxKept.has(m.id)) rxKept.set(m.id, { id, rx: m.rx });
  reacting.set(id, (reacting.get(id) ?? 0) + 1);
  // Taps in a row are sent one after the other, so the last one is what stays (app/ui/instant.ts).
  const t = await rxLane.tap({ key: k, show: (x) => x, save: async () => {
    const a = await send({ type: "message.react", conversationId: id, messageId: m.id, e, on });
    if (!a.error) rxKept.set(m.id, { id, rx: a.rx?.length ? a.rx : undefined });
    return { ok: !a.error, message: a.error ?? "" };
  } });
  reacting.set(id, (reacting.get(id) ?? 1) - 1);
  // All answered: every message tapped is as the server has it.
  if (!rxLane.waiting) {
    for (const [msg, x] of rxKept) keepNote(x.id, msg, { rx: x.rx });
    rxKept.clear();
  }
  return t.ok || t.overtaken ? null : t.message;
}
/** What was said with these words in it. Null when it couldn't be read. */
export const findSaid = async (q: string): Promise<FoundMessage[] | null> => {
  const a = await send({ type: "message.find", q });
  return a.error ? null : a.said ?? [];
};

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
export interface Spot {
  id: string;
  re?: string;
}
let spotNext: Spot | null = null;
/** The message to open at, from a line in the bell. */
export const readSpot = (): Spot | null => spotNext;
/** The page has opened there. Not while it is being drawn: a drawing may be thrown away and done again, and the second would find nothing. */
export const tookOpen = () => {
  openNext = null;
  spotNext = null;
};
export const OPEN_EVENT = "tp-open-conversation";
/** Open Messages at one conversation, and at one message in it. */
export function openConversation(openPage: (p: "messages") => void, id: string, at?: Spot) {
  openNext = id;
  spotNext = at ?? null;
  // Messages may be the page on the screen already.
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  openPage("messages");
}

const NOTHING: Kept = { list: null, loaded: false, failed: null, at: 0 };
const CHECK_MS = 15_000;
/** While new messages come by themselves (live.ts), the check is only a safety net. */
const CHECK_LIVE_MS = 90_000;
/** The conversations, there at once when they were read before, and checked behind them. */
export function useConversations() {
  const k = useSyncExternalStore(onKept, getKept, () => NOTHING);
  useEffect(() => {
    void loadConversations();
    // New replies show up while the page is open, and at once when the member comes back to it.
    const check = () => document.visibilityState === "visible" && void loadConversations();
    const t = setInterval(() => (!liveUp() || Date.now() - getKept().at >= CHECK_LIVE_MS) && check(), CHECK_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, []);
  return { list: k.loaded ? k.list : null, failed: k.failed, load: () => loadConversations(), put: keepOne };
}

/** The conversation id in the address bar (?m=), from a message email's link, or the one just asked for (tookOpen once it is open). */
export function readM(): string | null {
  if (openNext) return openNext;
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

