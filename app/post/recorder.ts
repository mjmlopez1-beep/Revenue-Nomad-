"use client";

/**
 * The page's side of "Let Merlin record what I do" (Privacy 1.9): started by the app and by set-up only (never a signing or a
 * public page), only while the server says it is recording for this member (Me.steps.rec), and stopped the moment it is not.
 *
 * What it can say is lib/steps/spec.ts, nothing else: which page, that a search found something, that a form was left. It reads
 * no text, no name, no value and no pointer, and it never waits: steps go together every 10 seconds, or as the tab is left
 * (sendBeacon). The visit's id is random, lives in this tab's memory, and is new after 30 quiet minutes.
 */
import { stepHook } from "@/app/ui/stepHook";
import { PLACES, STEP_BATCH_MAX, VISIT_QUIET_MS } from "@/lib/steps/spec";

type Data = Record<string, string | boolean>;
interface Waiting {
  name: string;
  place: string;
  data: Data;
  at: number;
}
const SEND_MS = 10_000;

let on = false;
let place = "";
let visit = "";
let lastAt = 0;
let waiting: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let stop: (() => void) | null = null;

const phone = () => window.matchMedia("(max-width: 760px)").matches;
function newVisit(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => (x % 36).toString(36)).join("");
}
/** How they came, from the address and the page before: a fixed word, never the address itself. */
function via(): string {
  const q = new URLSearchParams(window.location.search);
  if (q.has("sig")) return "crystal_email";
  if (q.has("ref") || q.has("i")) return "invite";
  const r = document.referrer;
  if (!r) return "straight";
  try {
    const u = new URL(r);
    return u.origin === window.location.origin ? "straight" : /(^|\.)slack\.com$/.test(u.hostname) ? "slack" : "other";
  } catch {
    return "other";
  }
}
function put(name: string, data: Data, at = place): void {
  const now = Date.now();
  if (!visit || now - lastAt > VISIT_QUIET_MS) {
    send();
    const first = !visit;
    visit = newVisit();
    waiting.push({ name: "session_start", place: "", data: { via: first ? via() : "straight" }, at: now });
  }
  lastAt = now;
  waiting.push({ name, place: at, data, at: now });
  if (waiting.length >= STEP_BATCH_MAX) send();
  else timer ??= setTimeout(send, SEND_MS);
}
function send(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  while (on && waiting.length) {
    const now = Date.now();
    const steps = waiting.splice(0, STEP_BATCH_MAX).map((w) => ({ name: w.name, place: w.place, data: w.data, ago: now - w.at }));
    navigator.sendBeacon?.("/api/steps", new Blob([JSON.stringify({ visit, app: phone() ? "phone" : "computer", steps })], { type: "text/plain" }));
  }
}

/** A step, from the few places that know one. Nothing while recording is off. */
export function step(name: string, data: Data): void {
  if (on) put(name, data);
}
/** The page on screen changed. "empty" is read a moment later, once it is drawn. */
export function stepPlace(p: string): void {
  const next = (PLACES as readonly string[]).includes(p) ? p : "other";
  if (next === place) return;
  leaveForm();
  place = next;
  if (!on) return;
  const here = next;
  setTimeout(() => on && place === here && put("page", { empty: !!document.querySelector(".empty, [data-empty]") }, here), 1_500);
}

/* ---------- what the page itself tells, without its words ---------- */
/** The form being typed in: its kind and that it was typed in, never what. */
let form: { el: Element; kind: string } | null = null;
function leaveForm(): void {
  if (form && on) put("form_left", { form: form.kind });
  form = null;
}
function watch(): () => void {
  const presses: { el: Element; at: number }[] = [];
  const onInput = (e: Event) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement)) return;
    // Searches and filters are no forms; a switch saves as it is tapped.
    if (t instanceof HTMLInputElement && ["search", "checkbox", "radio", "range", "hidden"].includes(t.type)) return;
    if (t.getAttribute("role") === "combobox") return;
    const el = t.closest("form, [role=dialog]");
    if (el) form = { el, kind: t instanceof HTMLSelectElement ? "list" : t instanceof HTMLInputElement && t.type === "file" ? "file" : "text" };
  };
  const onSubmit = (e: Event) => {
    if (form && (e.target as Node | null)?.contains?.(form.el)) form = null;
  };
  const onClick = (e: MouseEvent) => {
    const el = (e.target as Element | null)?.closest?.("button, a, [role=tab], [role=switch]");
    if (!el) return;
    // A tap on a form's own main button sends it.
    if (form?.el.contains(el) && (el as HTMLButtonElement).type === "submit") form = null;
    const now = Date.now();
    while (presses.length && now - presses[0].at > 2_000) presses.shift();
    presses.push({ el, at: now });
    if (presses.filter((p) => p.el === el).length === 3) {
      const role = el.getAttribute("role");
      put("press_twice", { button: role === "tab" ? "tab" : role === "switch" ? "switch" : el.tagName === "A" ? "link" : "button" });
    }
  };
  /** A dialog closed with something typed in it. */
  const look = setInterval(() => form && !form.el.isConnected && leaveForm(), 2_000);
  const onHide = () => {
    if (document.visibilityState === "hidden") send();
  };
  const onCrash = () => put("error_shown", { code: "crash" });
  const onOffline = () => put("error_shown", { code: "offline" });
  let slow: PerformanceObserver | null = null;
  try {
    slow = new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.duration < 2_000 || !/\/api\/(?!steps)/.test(e.name) || !e.name.startsWith(window.location.origin)) continue;
        put("slow", { band: e.duration > 5_000 ? "over5" : "2to5" });
      }
    });
    slow.observe({ type: "resource", buffered: false });
  } catch {
    /* an old browser: no slow steps */
  }
  document.addEventListener("input", onInput, true);
  document.addEventListener("submit", onSubmit, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", send);
  window.addEventListener("error", onCrash);
  window.addEventListener("offline", onOffline);
  return () => {
    clearInterval(look);
    slow?.disconnect();
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("submit", onSubmit, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", onHide);
    window.removeEventListener("pagehide", send);
    window.removeEventListener("error", onCrash);
    window.removeEventListener("offline", onOffline);
  };
}

function halt(): void {
  on = false;
  stepHook.step = null;
  stop?.();
  stop = null;
  waiting = [];
  form = null;
  if (timer) clearTimeout(timer);
  timer = null;
}
/** Set-up gives way to the app, or the app closes: what waits goes, and the visit goes on. */
export function leaveRecording(): void {
  send();
  halt();
}
/** On and off, as the server says for this member. Off: what waits is dropped, never sent. */
export function setRecording(yes: boolean): void {
  if (yes === on) return;
  if (yes) {
    on = true;
    stepHook.step = step;
    stop = watch();
    if (place) {
      const p = place;
      place = "";
      stepPlace(p);
    }
    return;
  }
  halt();
  visit = "";
}
