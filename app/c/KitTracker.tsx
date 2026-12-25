"use client";

/**
 * What the new case study page (./CaseDoc.tsx, RN_PULSE_CASE) tells its sender: first-party only, to Merlin's own POST /api/c.
 *
 *   an open      once the page was in front of someone for 2 seconds. A link preview, a mail scanner or a browser a program
 *                drives never gets there, and never counts.
 *   each second  goes to the one part ([data-sec]) that fills most of the screen, while the page is in front and the reader
 *                did something in the last minute. A page left open in a tab stops counting.
 *   a tap        on Talk to <member>.
 *
 * Sent one after another, so the first answer's cookie is there for the next: a reader is never counted twice.
 */
import { useEffect, useState } from "react";

const URL = "/api/c";
const OPEN_MS = 2_000;
const FLUSH_MS = 15_000;
const IDLE_MS = 60_000;
const TALK = "cd-talk";

/** The part that shows most of itself on the screen now, or "" with none. */
function partNow(): string {
  let best = "";
  let most = 40;
  document.querySelectorAll<HTMLElement>(".cd [data-sec]").forEach((el) => {
    const r = el.getBoundingClientRect();
    let h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    // The numbers sit inside the top: seen, they are what is read.
    if (el.classList.contains("cd-nums") && h > r.height * 0.6) h += 400;
    if (h > most) [best, most] = [el.dataset.sec ?? "", h];
  });
  return best;
}

export function KitTracker({ token }: { token: string }) {
  useEffect(() => {
    if (navigator.webdriver) return;
    let seen = 0;
    let opened = false;
    let ms = 0;
    let parts: Record<string, number> = {};
    let acted = Date.now();
    let last = Date.now();
    const reached = new Set<string>();
    let queue: Record<string, unknown>[] = [];
    let line: Promise<unknown> = Promise.resolve();
    const take = () => {
      const evs = queue;
      queue = [];
      if (opened && ms >= 1000) {
        evs.push({ t: "sec", ms: Math.min(ms, 60_000) });
        for (const [id, n] of Object.entries(parts)) evs.push({ t: "part", id, ms: Math.min(n, 60_000) });
        ms = 0;
        parts = {};
      }
      return evs;
    };
    const send = (closing = false): Promise<boolean> => {
      const events = take();
      if (!events.length) return Promise.resolve(false);
      const body = JSON.stringify({ token, events });
      if (closing && typeof navigator.sendBeacon === "function" && navigator.sendBeacon(URL, new Blob([body], { type: "text/plain" }))) return Promise.resolve(true);
      const go = line.then(() => fetch(URL, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).then((r) => r.ok, () => false));
      line = go;
      return go;
    };
    const open = () => {
      if (opened) return;
      opened = true;
      queue.unshift({ t: "open" });
    };
    const step = () => {
      const now = Date.now();
      // A sleeping laptop or a throttled tab gives one step of a second, never the hours between.
      const d = Math.min(now - last, 1_500);
      last = now;
      if (document.visibilityState !== "visible" || now - acted > IDLE_MS) return;
      seen += d;
      ms += d;
      const id = partNow();
      if (id) {
        parts[id] = (parts[id] ?? 0) + d;
        if (!reached.has(id)) {
          reached.add(id);
          queue.push({ t: "reach", id });
        }
      }
      if (!opened && seen >= OPEN_MS) {
        open();
        void send();
      }
    };
    const act = () => void (acted = Date.now());
    const hide = () => {
      if (document.visibilityState === "hidden" && opened) void send(true);
    };
    const leave = () => opened && void send(true);
    const talk = (e: Event) => {
      act();
      open();
      queue.push({ t: "talk" });
      void send().then((ok) => (e as CustomEvent<(ok: boolean) => void>).detail(ok));
    };
    const acts = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart", "wheel"] as const;
    for (const a of acts) window.addEventListener(a, act, { passive: true });
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", leave);
    window.addEventListener(TALK, talk);
    const iv = window.setInterval(step, 1000);
    const fl = window.setInterval(() => opened && void send(), FLUSH_MS);
    return () => {
      window.clearInterval(iv);
      window.clearInterval(fl);
      for (const a of acts) window.removeEventListener(a, act);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener(TALK, talk);
    };
  }, [token]);
  return null;
}

/** The page's one button: a tap tells the sender this reader wants to talk. Nobody's address is asked, and nothing is emailed. */
export function TalkButton({ first }: { first: string }) {
  const [at, setAt] = useState<"" | "busy" | "done" | "failed">("");
  const tap = () => {
    if (at === "busy" || at === "done") return;
    setAt("busy");
    // No answer in 8 seconds: the button says so and can be tapped again.
    window.setTimeout(() => setAt((x) => (x === "busy" ? "failed" : x)), 8_000);
    window.dispatchEvent(new CustomEvent(TALK, { detail: (ok: boolean) => setAt(ok ? "done" : "failed") }));
  };
  return (
    <button type="button" className={`cd-talk${at === "done" ? " done" : ""}`} onClick={tap} aria-live="polite" data-talk={at}>
      {at === "done" ? `${first} will see that you want to talk` : at === "failed" ? "Tap to try again" : `Talk to ${first}`}
    </button>
  );
}
