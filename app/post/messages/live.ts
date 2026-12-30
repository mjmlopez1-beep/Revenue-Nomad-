"use client";

/**
 * Messages as they land: one open line to Merlin (app/api/table/live) while the tab is in view and RN_CHAT_LIVE is on.
 * An event says only which conversation changed; the page then reads it. A line that ends (a deploy, a lost connection)
 * is opened again after a wait of its own, and what was missed is caught up. The slow check (data.ts) goes on behind it.
 */
import { useEffect } from "react";
import { getKept, oneOf } from "./store";
import { loadConversations, loadThread, reactingIn, tellUnread } from "./data";
import { setLiveUp } from "./liveUp";
import { sendingIn } from "./outbox";

/** A deploy ends every page's line in the same second: they come back one by one over this long. Longer when it fails again. */
const SPREAD = 20_000;
const MOST_SPREAD = 60_000;
/** A tab out of view this long gives its line back. */
const AWAY_MS = 60_000;
/** Before the nth try again: any moment within the spread. The slow check brings messages meanwhile. */
export const waitFor = (tries: number, r = Math.random()) => Math.round(500 + r * Math.min(MOST_SPREAD, SPREAD * 2 ** tries));

const catchUp = async () => {
  if (getKept().loaded) return loadConversations();
  const r = await fetch("/api/table?unread=1", { cache: "no-store" }).catch(() => null);
  const j = r?.ok ? await r.json().catch(() => null) : null;
  if (typeof j?.unread === "number") tellUnread(j.unread);
};

/** What an event asks of the page. This tab's own send or read is here already. */
export function onEvent(e: { id?: unknown; kind?: unknown; back?: unknown }) {
  if (typeof e.id !== "string") return;
  if (e.kind === "read" && oneOf(e.id)?.unread === 0) return;
  if (e.kind === "sent" && sendingIn(e.id)) return;
  // A reaction: as far back as it is, when that much was read here.
  if (typeof e.back === "number") {
    if (!reactingIn(e.id) && e.back <= Math.max(40, oneOf(e.id)?.messages.length ?? 0)) void loadThread(e.id, Math.min(200, Math.max(40, e.back)), true);
    return;
  }
  void loadThread(e.id, 40, true);
}

export function useChatLive(on: boolean) {
  useEffect(() => {
    if (!on || typeof EventSource === "undefined") return;
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let away: ReturnType<typeof setTimeout> | undefined;
    let again: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const end = () => {
      es?.close();
      es = null;
      setLiveUp(false);
      clearTimeout(timer);
      clearTimeout(again);
      timer = undefined;
    };
    const start = () => {
      if (es || timer || document.visibilityState !== "visible") return;
      es = new EventSource("/api/table/live");
      es.addEventListener("ready", () => {
        setLiveUp(true);
        tries = 0;
        void catchUp();
        // Merlin may answer a list a few seconds old (lib/readShare.ts): once more, so nothing that landed between is missed.
        again = setTimeout(() => void catchUp(), 6_000);
      });
      es.onmessage = (m) => {
        try {
          onEvent(JSON.parse(m.data));
        } catch {}
      };
      es.onerror = () => {
        end();
        timer = setTimeout(() => {
          timer = undefined;
          start();
        }, waitFor(tries++));
      };
    };
    const seen = () => {
      clearTimeout(away);
      if (document.visibilityState === "visible") start();
      else away = setTimeout(end, AWAY_MS);
    };
    const back = () => {
      end();
      tries = 0;
      start();
    };
    start();
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("online", back);
    return () => {
      end();
      clearTimeout(away);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("online", back);
    };
  }, [on]);
}
