"use client";

/**
 * The one overlay system (QA audit 2026-12-10, UX-1 and UX-3). Every dialog, drawer, side panel, popover and
 * menu in the app goes through useLayer: it takes focus when it opens, keeps Tab inside while it is modal (a
 * menu closes on Tab, a side panel leaves Tab alone), closes on Escape when it is the top one, and gives focus
 * back to the control that opened it. app/post/ui.tsx re-exports all of this (Anchored and Sheet are built on
 * it there); the new design's Sheet and Drawer reach it through useDialog (app/post/ui3/work/parts.tsx).
 *
 * scripts/test-overlays.mts opens every overlay it can reach in a browser and checks each of those four things.
 */
import { useEffect, useRef, type ReactNode } from "react";
// Read first: its own popstate listener must know the entry before the one below asks.
import { placeId, sheetReturns } from "./place";

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
/** What Tab can reach inside an overlay, in order. A folded group (a closed details) offers only its title. */
const focusables = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0 && !el.closest("details:not([open]) > :not(summary)"));

/**
 * Keep Tab inside `ref` while `on` (a phone's full-screen record or conversation, which is aria-modal):
 * Tab past the last control comes back to the first, Shift+Tab before the first goes to the last, and
 * focus outside it comes back in. Escape stays with the layer's own handler.
 */
export function useFocusTrap(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      const root = ref.current;
      if (e.key !== "Tab" || !root) return;
      const els = focusables(root);
      if (!els.length) return e.preventDefault();
      const first = els[0];
      const last = els[els.length - 1];
      const at = document.activeElement as HTMLElement | null;
      if (!at || !root.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (at === first || at === root)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ref, on]);
}

/* ---------- Back closes the overlay on top ---------- */

/*
 * Every modal overlay (a sheet, a drawer, a person's card, a deal, a role) puts one entry of its own on the browser's
 * history: the same address, with `tpSheet` in its state. So the back gesture on a phone, or Back anywhere, closes the one
 * on top and the page under it stays where it was, scroll and all (owner's experience audit, Dec 22, 2026). The app counts
 * its own entries by `tpd` (TradingPost), which this entry copies, so to it nothing moved.
 *
 * Closed any other way, the overlay takes its entry back off, and the popstate that answers is swallowed here. Should the
 * app have put an entry above it meanwhile (a button that closed it and opened a page), its entry is left behind, and the
 * Back that lands on it goes one further by itself, so no Back ever does nothing.
 */
interface BackEntry {
  id: string;
  /** Its entry is on the history now. */
  pushed: boolean;
  /** The address its entry was put on. */
  at: string;
  /** The page it is on (place.ts), when that page keeps it open: set as its entry goes on. */
  page: string | null;
  /** Back took its entry: close it. */
  back: () => void;
}
const backEntries: BackEntry[] = [];
/** Entries whose overlay closed under a newer page: passed over on the way back. */
const leftBehind = new Set<string>();
let backSeq = 0;
/**
 * An entry whose drawer the page is about to draw again (place.ts): the member came back to it, or loaded the page on it. That
 * drawer takes this entry instead of a new one, so Forward still works. Nobody takes it in time: it is passed over.
 */
let waitingFor: string | null = null;
const WAIT_MS = 5000;
const awaitSheet = (id: string) => {
  waitingFor = id;
  setTimeout(() => {
    if (waitingFor !== id) return;
    waitingFor = null;
    if (stateSheet() === id && !backEntries.some((x) => x.id === id)) goBack(id);
  }, WAIT_MS);
};
const backTag = `s${Math.random().toString(36).slice(2, 8)}`;
/** The entry an overlay closed by its own button just took off: the popstate that answers is its own, not the app's. */
let ownBack: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;
const stateSheet = (): unknown => {
  try {
    return (window.history.state as { tpSheet?: unknown } | null)?.tpSheet;
  } catch {
    return undefined;
  }
};
const goBack = (id: string) => {
  if (ownBack) clearTimeout(ownBack.timer);
  ownBack = { id, timer: setTimeout(() => (ownBack = null), 1500) };
  try {
    window.history.back();
  } catch {
    ownBack = null;
  }
};
/**
 * The member went Back or Forward a moment ago: a page being drawn now is one they return to. Kept here, for the browser calls
 * the listeners of its window in the order they were added, and the app draws the page before one of the page's own is called.
 */
let poppedAt = 0;
const RETURN_MS = 1500;
export const justCameBack = () => Date.now() - poppedAt < RETURN_MS;
if (typeof window !== "undefined") {
  // Capture: before the app's own popstate listeners (TradingPost, the Add form's guard) on the same window.
  window.addEventListener(
    "popstate",
    (e) => {
      const at = stateSheet();
      if (ownBack && at !== ownBack.id) {
        clearTimeout(ownBack.timer);
        ownBack = null;
        e.stopImmediatePropagation();
        return;
      }
      poppedAt = Date.now();
      const i = backEntries.findIndex((x) => x.id === at);
      // Another page (Forward, or a jump further back), not the one under it: a drawer its page keeps goes and comes back with that page.
      for (const x of backEntries.slice(i + 1))
        if (x.pushed && x.page && x.page !== placeId()) {
          x.pushed = false;
          leftBehind.add(x.id);
        }
      const above = backEntries.slice(i + 1).filter((x) => x.pushed);
      if (!above.length) {
        // An overlay that closed as its button opened a page: the page under it is drawn by the app, and this entry is passed.
        if (typeof at === "string" && sheetReturns() && !backEntries.some((x) => x.id === at)) {
          leftBehind.delete(at);
          return awaitSheet(at);
        }
        if (typeof at === "string" && leftBehind.has(at)) {
          leftBehind.delete(at);
          setTimeout(() => stateSheet() === at && goBack(at), 0);
        }
        return;
      }
      e.stopImmediatePropagation();
      for (const x of above.reverse()) x.back();
    },
    true,
  );
}
// Loaded again on a drawer's entry (a reload, a phone waking a tab): the owner is not known yet, so whether it opens is asked when one does.
if (typeof window !== "undefined") {
  const at = stateSheet();
  if (typeof at === "string") waitingFor = at;
}
/** The overlays with an entry on the history, bottom first: a mark that is not among them is of one that just closed. */
export const backEntryIds = () => backEntries.filter((x) => x.pushed).map((x) => x.id);

/**
 * An overlay opened: Back runs `onBack` instead of leaving the page. Returns what to run when it closes. `onBack` may answer
 * what to undo should the overlay still be open a moment later (it asks first): its entry then goes back on.
 */
export function openBackEntry(onBack: () => void | (() => void)): () => void {
  if (typeof window === "undefined") return () => {};
  const entry: BackEntry = { id: `${backTag}.${++backSeq}`, pushed: false, at: "", page: null, back: () => {} };
  let alive = true;
  const push = () => {
    entry.page = sheetReturns() ? placeId() : null;
    const here = stateSheet();
    if (waitingFor && here === waitingFor) {
      entry.id = waitingFor;
      entry.pushed = true;
      entry.at = window.location.href;
      waitingFor = null;
      return;
    }
    try {
      window.history.pushState({ ...((window.history.state as object | null) ?? {}), tpSheet: entry.id }, "", window.location.href);
      entry.pushed = true;
      entry.at = window.location.href;
    } catch {}
  };
  entry.back = () => {
    entry.pushed = false;
    const stayed = onBack();
    setTimeout(() => {
      if (!alive) return;
      stayed?.();
      push();
    }, 80);
  };
  backEntries.push(entry);
  // After the app's own history work for the same change (an overlay that opens with a page), so this entry is on top.
  const t = setTimeout(() => alive && push(), 0);
  return () => {
    alive = false;
    clearTimeout(t);
    const k = backEntries.indexOf(entry);
    if (k >= 0) backEntries.splice(k, 1);
    if (!entry.pushed) return;
    // Closed by its own button: take its entry off, once the app has done its own history work for the same change.
    setTimeout(() => {
      if (stateSheet() === entry.id && window.location.href === entry.at) return goBack(entry.id);
      leftBehind.add(entry.id);
      // A page that carries the state along to its new address (Pods) carries this mark too: that entry is the page's, so Back never undoes it.
      if (stateSheet() !== entry.id) return;
      try {
        const { tpSheet: _, ...own } = window.history.state as Record<string, unknown>;
        window.history.replaceState(own, "", window.location.href);
      } catch {}
    }, 0);
  };
}

/** Open overlays, newest last. Only the newest answers Escape and Tab. */
const layers: number[] = [];
let layerSeq = 0;

/** A field with its own list open (a company field's suggestions): Escape is the list's first. */
const OWN_ESCAPE = '[role="combobox"][aria-expanded="true"], [aria-autocomplete][aria-expanded="true"], [data-own-escape]';
const typingIn = (el: Element | null) => !!el && el.matches("input, textarea, select, [contenteditable='true'], [contenteditable='']");

export interface LayerOpts {
  onEscape: () => void;
  /**
   * What Tab does. "trap" (the default): a modal dialog, drawer or sheet keeps Tab inside. "close": a menu closes on Tab.
   * "free": a panel beside the page (Find's Saved searches, a table's side panel) takes focus and Escape and leaves Tab alone.
   */
  tab?: "trap" | "close" | "free";
  first?: (root: HTMLElement) => HTMLElement | null;
  restore?: () => HTMLElement | null;
  /** For an overlay whose component stays mounted while it is closed (a row's menu): the layer is up only while this is true. */
  on?: boolean;
  /** For one component that shows different overlays in turn (a quote's menus): a new value is a new overlay. */
  id?: string | number | null;
  /** false: a panel the page shows open from the start (a table's Tools) leaves focus where it is. Escape still closes it. */
  take?: boolean;
  /** false: Back is not this overlay's (the app counts it in its own history, or it has an entry already). A modal one ("trap") takes Back by default. */
  back?: boolean;
}

/**
 * The one overlay system. Focus for one overlay: take it on open (an `autoFocus` inside wins, then
 * `first`, then the first control), keep Tab inside (or close on Tab, for a menu), close on Escape
 * when this is the top overlay, and give focus back on close to whatever had it before (or to
 * `restore()` when that control is gone, e.g. an add button that became the value it added).
 *
 * Every dialog, drawer, side panel, popover and menu in the app is on it (Anchored and Sheet here,
 * the new design's Sheet and Drawer through useDialog, and each page's own). Its root carries
 * `data-layer` while it is up, which is how scripts/test-overlays.mts tells an overlay on the
 * system from one built by hand.
 */
export function useLayer(ref: React.RefObject<HTMLElement | null>, opts: LayerOpts) {
  const on = opts.on !== false;
  // What had focus before it opened, read while it renders (an autoFocus inside takes focus before any effect runs).
  const prevRef = useRef<HTMLElement | null | undefined>(undefined);
  if (on && prevRef.current === undefined) prevRef.current = typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null);
  if (!on) prevRef.current = undefined;
  const o = useRef(opts);
  o.current = opts;
  useEffect(() => {
    if (!on) return;
    const prev = prevRef.current ?? null;
    const id = ++layerSeq;
    layers.push(id);
    const mode = o.current.tab ?? "trap";
    const marked = ref.current;
    marked?.setAttribute("data-layer", mode);
    let tries = 0;
    let raf = 0;
    const take = () => {
      const root = ref.current;
      // A panel drawn a frame late (its portal, its data): look again for a few frames.
      if (!root) return void (tries++ < 20 && (raf = requestAnimationFrame(take)));
      if (!root.hasAttribute("data-layer")) root.setAttribute("data-layer", mode);
      if (root.contains(document.activeElement)) return;
      const el = o.current.first?.(root) ?? focusables(root)[0] ?? root;
      if (el === root && !root.hasAttribute("tabindex")) root.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      // Not there yet (a menu drawn hidden until it is placed, a field still disabled): again on the next frames.
      if (!root.contains(document.activeElement) && tries++ < 20) raf = requestAnimationFrame(take);
    };
    if (o.current.take !== false) raf = requestAnimationFrame(take);
    const onKey = (e: KeyboardEvent) => {
      if (layers[layers.length - 1] !== id) return;
      const root = ref.current;
      const at = e.target instanceof Element ? e.target : null;
      if (e.key === "Escape") {
        // A list open under a field closes first, and a field outside a side panel keeps its own Escape.
        if (at?.closest(OWN_ESCAPE)) return;
        if (mode === "free" && root && at && !root.contains(at) && typingIn(at)) return;
        e.preventDefault();
        e.stopPropagation();
        o.current.onEscape();
      } else if (e.key === "Tab" && root) {
        if (mode === "free") return;
        if (mode === "close") {
          e.preventDefault();
          e.stopPropagation();
          o.current.onEscape();
          return;
        }
        const els = focusables(root);
        if (!els.length) return e.preventDefault();
        const first = els[0];
        const last = els[els.length - 1];
        const at = document.activeElement as HTMLElement | null;
        if (!at || !root.contains(at)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (at === first || at === root)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && at === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    // The one on top answers Back as it answers Escape.
    const leave = (o.current.back ?? mode === "trap") ? openBackEntry(() => o.current.onEscape()) : null;
    return () => {
      cancelAnimationFrame(raf);
      leave?.();
      window.removeEventListener("keydown", onKey, true);
      marked?.removeAttribute("data-layer");
      const at = layers.indexOf(id);
      if (at >= 0) layers.splice(at, 1);
      // Give focus back once the overlay has left the page, unless something else took it.
      const back = (tries: number) => {
        const a = document.activeElement;
        if (a && a !== document.body && a.isConnected && a.getClientRects().length > 0 && !(marked && marked.contains(a))) return;
        const target = prev && prev.isConnected && prev !== document.body ? prev : o.current.restore?.();
        if (target) target.focus({ preventScroll: true });
        else if (tries > 0) setTimeout(() => back(tries - 1), 150);
      };
      // A saved value can arrive with the background refresh, so `restore` gets a second and a half.
      setTimeout(() => back(10), 0);
    };
    // Mounted once per overlay (or once each time `on` turns true, or `id` changes).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, opts.id]);
}

/**
 * A panel beside the page (a table's Tools, a role's details, Verify): an <aside> on the one overlay system.
 * It takes focus when it opens, Escape closes it and focus goes back to the button that opened it. It is not
 * modal: Tab moves on into the page, which stays usable beside it.
 */
export function SidePanel({ onClose, className, label, children, take }: { onClose: () => void; className?: string; label: string; children: ReactNode; take?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "free", take });
  return (
    <aside ref={ref} tabIndex={-1} className={className} aria-label={label}>
      {children}
    </aside>
  );
}

/** Is an overlay on the one system open right now? (A page's own Escape, e.g. "leave this record", waits for it.) */
export const layerOpen = () => layers.length > 0;

/** Up, Down, Home and End move between a menu's items. */
export function menuKeys(e: React.KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')].filter((el) => !(el as HTMLButtonElement).disabled);
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement as HTMLElement);
  const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
  items[next].focus();
}
