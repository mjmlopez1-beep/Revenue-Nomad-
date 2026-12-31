"use client";

/**
 * What the pages of RN_LOOK5 are drawn with (lib/look5.ts; the owner approved the drawings on Dec 31, 2026): the large card with
 * its dated facts, a company's card in its signal's color, the strip, and the switch between cards and the table.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import { store } from "../../hooks";
import type { TuneGroup } from "@/lib/radar/tune";
import type { DatedFact } from "@/lib/look5/why";
import { useDialog } from "../work/parts";
import { Ic } from "../icons";
import "./look5.css";

/** Each kind of signal and its one color, on the chips and the cards. */
export const L5_TONE: Record<TuneGroup, string> = { role: "peach", lead: "sky", gap: "rose", grow: "mint", seat: "gold", adj: "lime", rep: "sand" };

const spark = (x: number, y: number, r: number) => `M${x} ${y - r}q${r * 0.14} ${r * 0.86} ${r} ${r}q${-r * 0.86} ${r * 0.14} ${-r} ${r}q${-r * 0.14} ${-r * 0.86} ${-r} ${-r}q${r * 0.86} ${-r * 0.14} ${r} ${-r}Z`;
/** The teal picture behind what the large card shows. */
export function Art5({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`l5-art ${className}`}>
      <svg className="l5-rings" viewBox="0 0 540 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="540" height="300" fill="#1d6a7a" />
        <circle cx="312" cy="160" r="256" fill="#226f7f" />
        <circle cx="312" cy="160" r="176" fill="#2b7d8b" />
        <circle cx="312" cy="160" r="102" fill="#3b8d9a" />
      </svg>
      {([["a", "#f2b63a", 12], ["b", "#f8d27c", 9], ["c", "#c9f24d", 9], ["d", "#f2b63a", 12]] as const).map(([k, f, r]) => (
        <svg key={k} className={`l5-sp ${k}`} width={r * 2} height={r * 2} viewBox={`0 0 ${r * 2} ${r * 2}`} aria-hidden="true">
          <path d={spark(r, r, r)} fill={f} />
        </svg>
      ))}
      {children}
    </div>
  );
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The dated facts, oldest first: a calendar's leaf each. A month alone has its year under it, never a day. */
export function Dates({ facts }: { facts: readonly DatedFact[] }) {
  return (
    <ul className="l5-dt" data-facts={facts.length}>
      {facts.map((f) => {
        const day = f.on.length >= 10;
        const m = MON[Number(f.on.slice(5, 7)) - 1];
        return (
          <li key={f.on + f.say}>
            <time className="l5-cal" dateTime={f.on} data-month-only={day ? undefined : ""}>
              <i>{day ? m : f.on.slice(0, 4)}</i>
              <b className={day ? undefined : "mo"}>{day ? Number(f.on.slice(8, 10)) : m}</b>
            </time>
            <span>{f.say}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** One line with its one button. */
export function Strip({ children, button, onClick, k, tone = "sand" }: { children: ReactNode; button?: string; onClick?: () => void; k?: string; tone?: string }) {
  return (
    <div className={`l5-bar ${tone}`} data-strip={k}>
      <b>{children}</b>
      {button && (
        <button type="button" onClick={onClick}>
          {button}
        </button>
      )}
    </div>
  );
}

export type Face5 = "cards" | "table";
/** Cards or the table, as the member left it on this page. `page`: whose choice it is ("cb"). */
export function useFace5(page: string, me: string): [Face5, (x: Face5) => void] {
  const k = `${page}_face_${me}`;
  const [face, set] = useState<Face5>(() => (store.get(k) === "table" ? "table" : "cards"));
  return [face, (x) => (set(x), store.set(k, x))];
}
export function FaceSwitch({ face, set }: { face: Face5; set: (x: Face5) => void }) {
  return (
    <div className="l5-face" role="group" aria-label="View" data-face={face}>
      <button type="button" className={face === "cards" ? "on" : ""} aria-pressed={face === "cards"} onClick={() => set("cards")}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <rect x="4" y="4" width="7" height="7" rx="2" />
          <rect x="13" y="4" width="7" height="7" rx="2" />
          <rect x="4" y="13" width="7" height="7" rx="2" />
          <rect x="13" y="13" width="7" height="7" rx="2" />
        </svg>
        <span>Cards</span>
      </button>
      <button type="button" className={face === "table" ? "on" : ""} aria-pressed={face === "table"} onClick={() => set("table")}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
        <span>Table</span>
      </button>
    </div>
  );
}

/** A panel from the right; the whole screen on a phone. */
export function Side5({ title, onClose, children, foot, className = "" }: { title: string; className?: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div className="l5-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`l5-side u3 ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="l5-x" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </header>
        <div className="l5-side-b">{children}</div>
        {foot && <div className="l5-side-f">{foot}</div>}
      </div>
    </div>
  );
}

/** A colored card: `tone` one of the page's colors. */
export function Card5({ tone, children, className = "", ...x }: { tone: string; children: ReactNode; className?: string; id?: string; style?: CSSProperties } & Record<`data-${string}`, string | undefined>) {
  return (
    <article className={`l5-cx ${tone} ${className}`} {...x}>
      {children}
    </article>
  );
}
