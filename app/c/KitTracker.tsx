"use client";

/**
 * What the new case study page (./CaseDoc.tsx, RN_PULSE_CASE) tells its sender: first-party only, to Merlin's own POST /api/c.
 *
 *   an open      once the page was in front of someone for 2 seconds. A link preview, a mail scanner or a browser a program
 *                drives never gets there, and never counts.
 *   each second  goes to the part ([data-sec]) being read (partsNow), while the page is in front and the reader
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

/**
 * The part being read now: the one under a line that starts a third of the way down the screen and moves toward its foot as
 * the page is scrolled, so the first and the last part are both reached. A page that fits the screen whole gives each second
 * to its parts by their height, as nothing says which one is read. The foot (the button and who told it) is never a part.
 */
function partsNow(): [string, number][] {
  const els = [...document.querySelectorAll<HTMLElement>(".cd [data-sec], .pp-doc [data-sec]")].map((el) => ({ id: el.dataset.sec ?? "", r: el.getBoundingClientRect() })).filter((x) => x.id && x.id !== "end" && x.r.height > 0);
  const room = document.documentElement.scrollHeight - window.innerHeight;
  if (room < 40) {
    const sum = els.reduce((n, x) => n + x.r.height, 0) || 1;
    return els.map((x) => [x.id, x.r.height / sum]);
  }
  const at = window.innerHeight * (0.33 + 0.5 * Math.min(1, Math.max(0, window.scrollY / room)));
  const gap = (x: { r: DOMRect }) => Math.max(x.r.top - at, at - x.r.bottom, 0);
  // The later of two at the same distance: the numbers sit inside the top.
  const best = els.reduce<(typeof els)[number] | null>((b, x) => (!b || gap(x) <= gap(b) ? x : b), null);
  return best ? [[best.id, 1]] : [];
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
      for (const [id, share] of partsNow()) {
        parts[id] = (parts[id] ?? 0) + d * share;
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

/** The same on the two-page case study (RN_CASES): it opens the sender's booking link, or an email to them, and tells them this reader wants to talk. */
export function TalkLink({ first, href }: { first: string; href: string }) {
  const web = /^https:/.test(href);
  return (
    <a href={href} {...(web ? { target: "_blank", rel: "noopener noreferrer" } : {})} data-talk="" onClick={() => window.dispatchEvent(new CustomEvent(TALK, { detail: () => undefined }))}>
      Talk to {first}
    </a>
  );
}
