"use client";

/**
 * The new Pipeline's own parts (RN_PIPE2), drawn from the pictures the owner approved on Dec 24, 2026: the tabs, the color
 * label, a card and its buttons, the big answers of a question, a page with its way back, the panel a computer shows that page
 * in, and the sheet from the bottom. They stand on the app's own buttons, type sizes and colors (pipe2.css), phone first.
 *
 * Money's tab is drawn with them too, so nothing here knows a deal.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { typedCaret, typedDollars } from "@/lib/pipeToday";
import { openBackEntry } from "../../../../../ui/layer";
import { useLayer } from "../../../../ui";
import { WIc } from "../../icons";
import "./pipe2.css";

export type TabKey = "today" | "board" | "money";
const TAB_WORDS: Record<TabKey, string> = { today: "Today", board: "Board", money: "Money" };

/** Today, Board and Money (only with its own switch on), and "+ Add" at the right. */
export function Tabs({ on, set, money, onAdd, adds = "Add a deal" }: { on: TabKey; set: (k: TabKey) => void; money: boolean; onAdd: () => void; /** What "+ Add" adds, read out: Money adds a client. */ adds?: string }) {
  const tabs: TabKey[] = money ? ["today", "board", "money"] : ["today", "board"];
  return (
    <div className="pn-tabs">
      <nav aria-label="Pipeline">
        {tabs.map((k) => (
          <button key={k} type="button" data-tab={k} aria-current={on === k ? "page" : undefined} onClick={() => set(k)}>
            {TAB_WORDS[k]}
          </button>
        ))}
      </nav>
      <button type="button" className="pn-add" aria-label={adds} onClick={onAdd}>
        + Add
      </button>
    </div>
  );
}

/** hot: late, or waiting on the member (dark gold). due: today or next (green). quiet: nothing is late (gray). */
export type LabTone = "hot" | "due" | "quiet";
export const Lab = ({ tone = "due", children }: { tone?: LabTone; children: ReactNode }) => <span className={`pn-lab is-${tone}`}>{children}</span>;

export interface TapItem {
  t: string;
  go: () => void;
  /** Read out in place of the words, for a button that says less than it does ("Open"). */
  label?: string;
}
/** A card's buttons: the first is the one to tap (lime), the rest are soft. Three or more sit two to a row. */
export function Taps({ items, busy, plain }: { items: TapItem[]; busy?: boolean; /** None of them is the one to tap: all soft. */ plain?: boolean }) {
  if (!items.length) return null;
  return (
    <div className={`pn-taps${items.length > 2 ? " is-grid" : ""}`} data-n={items.length}>
      {items.map((x, i) => (
        <button key={x.t} type="button" className={`m-btn ${i === 0 && !plain ? "m-btn-primary" : "m-btn-secondary"}`} aria-label={x.label} disabled={busy} onClick={x.go}>
          {x.t}
        </button>
      ))}
    </div>
  );
}

/** One card: its logo and color label in one row, one headline that states the fact, at most one short line, then the buttons. */
export function CardBox({ lab, tone, mark, side, end, title, line, onOpen, children, taps, busy, cls, id }: { lab?: ReactNode; tone?: LabTone; mark?: ReactNode; /** At the right of the label. */ side?: ReactNode; /** Under the buttons. */ end?: ReactNode; title?: ReactNode; line?: ReactNode; /** A tap on the headline opens it too. */ onOpen?: () => void; children?: ReactNode; taps?: TapItem[]; busy?: boolean; cls?: string; id?: string }) {
  return (
    <section className={`pn-card${cls ? ` ${cls}` : ""}`} data-card={id} aria-busy={busy || undefined}>
      {(mark || lab || side) && (
        <div className="pn-card-h">
          {mark}
          {lab && <Lab tone={tone}>{lab}</Lab>}
          {side}
        </div>
      )}
      {title && (
        <h2 className={onOpen ? "is-open" : undefined} onClick={onOpen}>
          {title}
        </h2>
      )}
      {line && <p className="pn-line">{line}</p>}
      {children}
      {taps && <Taps items={taps} busy={busy} />}
      {end}
    </section>
  );
}

export interface Choice<K> {
  k: K;
  t: string;
}
/** The answers to one question, as big buttons. One is on at a time; none is until it is tapped, unless `on` says so. */
export function Choices<K extends string | number>({ items, on, set, cols = 2, label }: { items: Choice<K>[]; on: K | null; set: (k: K) => void; cols?: 2 | 3 | 4; /** What is asked, when no headline right above says it. */ label: string }) {
  return (
    <div className="pn-choices" data-cols={cols} role="group" aria-label={label}>
      {items.map((x) => (
        <button key={x.k} type="button" data-k={x.k} aria-pressed={on === x.k} onClick={() => set(x.k)}>
          {x.t}
        </button>
      ))}
    </div>
  );
}

/** Two or three words side by side in one box, one of them on: "A month | Once". */
export function Seg<K extends string>({ items, on, set, label }: { items: Choice<K>[]; on: K; set: (k: K) => void; label: string }) {
  return (
    <div className="pn-seg" role="group" aria-label={label}>
      {items.map((x) => (
        <button key={x.k} type="button" data-k={x.k} aria-pressed={on === x.k} onClick={() => set(x.k)}>
          {x.t}
        </button>
      ))}
    </div>
  );
}

/** Dollars, with their commas as they are typed ("9000" reads "9,000") and the caret where it was. "9k" and "9.5k" stay as typed. */
export function DollarsIn({ value, set, label, placeholder = "9,000" }: { value: string; set: (v: string) => void; label: string; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const place = () => {
    const at = caret.current;
    caret.current = null;
    if (at !== null && document.activeElement === ref.current) ref.current?.setSelectionRange(at, at);
  };
  useLayoutEffect(place);
  return (
    <div className="pn-money">
      <span aria-hidden="true">$</span>
      <input
        ref={ref}
        className="pn-in"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        maxLength={24}
        value={value}
        onChange={(e) => {
          const raw = e.target.value;
          const next = typedDollars(raw);
          caret.current = typedCaret(next, raw, e.target.selectionStart ?? raw.length);
          // Only a comma was typed or taken: nothing is drawn again, and the caret still has its place.
          if (next === value) queueMicrotask(place);
          set(next);
        }}
      />
    </div>
  );
}

/** The full-width button at the end of a question. Lime unless `soft`. */
export function Big({ soft, danger, busy, children, onClick, type = "button" }: { soft?: boolean; danger?: boolean; busy?: boolean; children: ReactNode; onClick?: (e: MouseEvent<HTMLButtonElement>) => void; type?: "button" | "submit" }) {
  return (
    <button type={type} className={`m-btn pn-big ${soft || danger ? "m-btn-secondary" : "m-btn-primary"}${danger ? " is-danger" : ""}`} disabled={busy} aria-busy={busy || undefined} onClick={onClick}>
      {children}
    </button>
  );
}

/** What is missing or went wrong, said where the member is looking and read out. */
export const Say = ({ children }: { children?: ReactNode }) => (
  <p className="pn-say" role="alert">
    {children}
  </p>
);

/** A row to tick: a target to clear, or one the member wrote to. The whole row is the tap. */
export function TickRow({ mark, name, line, on, onTap }: { mark?: ReactNode; name: string; line: string; on: boolean; onTap: () => void }) {
  return (
    <li>
      <button type="button" className="pn-tick" role="checkbox" aria-checked={on} onClick={onTap}>
        {mark}
        <span className="pn-row-t">
          <b>{name}</b>
          <small>{line}</small>
        </span>
        <span className="pn-box" aria-hidden="true">
          {on && <WIc n="check" />}
        </span>
      </button>
    </li>
  );
}

/**
 * A page inside Pipeline: "‹ Kestrel Bio" goes back one step, then the question. Its headline takes focus when it opens, so a
 * reader hears where they are and Tab goes on from the top.
 */
export function Page({ back, onBack, title, children, head }: { back: string | null; onBack: () => void; title?: ReactNode; /** In place of a plain headline (a deal's own head, whose h1 has data-page-h). */ head?: ReactNode; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = ref.current?.querySelector<HTMLElement>("[data-page-h]");
    h?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="pn-page" ref={ref}>
      {back !== null && (
        <button type="button" className="pn-back" onClick={onBack}>
          <span aria-hidden="true">‹</span> {back}
        </button>
      )}
      {head ?? (
        <h1 className="pn-h1" data-page-h tabIndex={-1}>
          {title}
        </h1>
      )}
      {children}
    </div>
  );
}

/** The headline of the page that is open, or of the tab under it. */
export const headline = () => document.querySelector<HTMLElement>("[data-page-h]") ?? document.querySelector<HTMLElement>("[data-tab-h]");

/** How often, and for how long, an overlay waits for the browser's history to settle (whenSettled). */
const SETTLE_MS = 30;
const SETTLE_MAX_MS = 1200;
/**
 * Once a sheet or page that just closed has left the browser's history. Opening the next one sooner fights with it: the step
 * back that closes the first would close the second (app/ui/layer.tsx openBackEntry). Returns what stops the wait.
 */
export function whenSettled(run: () => void): () => void {
  const from = Date.now();
  const look = () => {
    const mark = (window.history.state as { tpSheet?: string } | null)?.tpSheet;
    if (!mark || Date.now() - from > SETTLE_MAX_MS) run();
    else t = setTimeout(look, SETTLE_MS);
  };
  let t = setTimeout(look, SETTLE_MS * 2);
  return () => clearTimeout(t);
}
/**
 * Back (a phone's own gesture too) goes one step back inside Pipeline for as long as a page or a sheet is open in it. One entry
 * on the browser's history serves them all: opening the next one never fights with closing this one.
 */
export function BackKeeper({ onBack }: { onBack: () => void }) {
  const go = useRef(onBack);
  go.current = onBack;
  useEffect(() => {
    let off: (() => void) | null = null;
    const stop = whenSettled(() => (off = openBackEntry(() => go.current())));
    return () => {
      stop();
      off?.();
    };
  }, []);
  return null;
}

/** On a computer a page opens in this panel at the right, over the board. Escape goes one step back, a tap outside closes it all. `at`: which page is in it; the next one starts at its top. */
export function SidePage({ label, at, onStep, onClose, restore, children }: { label: string; at: string; onStep: () => void; onClose: () => void; restore?: () => HTMLElement | null; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    // Never its answer: a new Chrome's scrollTo answers a promise, which an effect would run as its clean-up.
    ref.current?.scrollTo?.({ top: 0 });
  }, [at]);
  // Back is the BackKeeper's, as on a phone.
  useLayer(ref, { onEscape: () => step.current(), tab: "trap", back: false, first: (root) => root.querySelector<HTMLElement>("[data-page-h]") ?? root, restore });
  return (
    <>
      {/* Pressing here moves no focus: it goes back to the deal the panel was opened from, and never to the page itself. */}
      <div className="w-drawer-scrim" onMouseDown={(e) => e.preventDefault()} onClick={onClose} />
      <div ref={ref} tabIndex={-1} className="w-drawer pn-side" role="dialog" aria-modal="true" aria-label={label}>
        <button type="button" className="pn-x" aria-label="Close" onClick={onClose}>
          <WIc n="x" />
        </button>
        {children}
      </div>
    </>
  );
}

/**
 * The sheet from the bottom of a phone (in the middle on a computer): one question over the page it is about. Keep one mounted
 * while its questions change, so closing one never closes the next.
 */
export function Bottom({ lab, title, onClose, back = true, children }: { lab?: ReactNode; title: string; onClose: () => void; /** false: the page's own BackKeeper answers Back for this sheet too. */ back?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  // Closed by its own answer, the button it came from may be gone: focus goes to the headline of what is under it.
  useLayer(ref, { onEscape: () => close.current(), tab: "trap", back, first: (root) => root.querySelector<HTMLElement>("[data-autofocus]") ?? root.querySelector<HTMLElement>("h1"), restore: headline });
  // The next question in the same sheet: its headline takes focus as the first one's did, and it starts at its top.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    const root = ref.current;
    root?.scrollTo?.({ top: 0 });
    (root?.querySelector<HTMLElement>("[data-autofocus]") ?? root?.querySelector<HTMLElement>("h1"))?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className="m-scrim pn-scrim" onMouseDown={(e) => e.target === e.currentTarget && (e.preventDefault(), onClose())}>
      <div ref={ref} className="pn-bottom" role="dialog" aria-modal="true" aria-labelledby={id}>
        <button type="button" className="pn-x" aria-label="Close" onClick={onClose}>
          <WIc n="x" />
        </button>
        {lab && <Lab>{lab}</Lab>}
        <h1 className="pn-h1" id={id} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}

const TAPPED = "button, a[href], input, select, textarea";
/**
 * A button that shows the rest goes away with its own tap. Focus goes on to the first thing it brought, or stays by where it
 * was: never back to the top of the page.
 */
export function focusNew(from: Element) {
  const box = from.closest("section, .pn-bottom, .pn-page, .pn") ?? document.body;
  const had = [...box.querySelectorAll<HTMLElement>(TAPPED)];
  const near = had[had.indexOf(from as HTMLElement) - 1];
  setTimeout(() => {
    if (from.isConnected) return;
    const old = new Set(had);
    ([...box.querySelectorAll<HTMLElement>(TAPPED)].find((el) => !old.has(el)) ?? near)?.focus({ preventScroll: true });
  }, 0);
}
/** "See 4 more": the first `n` rows, then every one of them. */
export function useMore<T>(list: readonly T[], n: number, reset?: unknown): { shown: readonly T[]; left: number; more: (e: { currentTarget: Element }) => void } {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [reset]);
  // One more is a row, never a button that says "See 1 more".
  const cut = !all && list.length > n + 1;
  return { shown: cut ? list.slice(0, n) : list, left: cut ? list.length - n : 0, more: (e) => (focusNew(e.currentTarget), setAll(true)) };
}
