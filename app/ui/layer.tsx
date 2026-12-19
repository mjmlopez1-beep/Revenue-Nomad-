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
    return () => {
      cancelAnimationFrame(raf);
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
