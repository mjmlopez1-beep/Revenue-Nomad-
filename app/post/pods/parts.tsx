"use client";
/** Pods' small shared parts: the screens' names, the back link, a company's letter, the path pills, tags and the flash line. */
import { useEffect, useState, type ReactNode } from "react";
import { CompanyLogo } from "../../ui/shared";

export type Screen =
  | { k: "list" }
  | { k: "start" }
  | { k: "join"; id: string; link: string }
  | { k: "share" }
  | { k: "invite"; id: string }
  | { k: "pod"; id: string; tab: Tab }
  | { k: "closest"; id: string; co: string }
  | { k: "map"; id: string }
  | { k: "plan"; id: string; co: string }
  | { k: "pitch"; id: string; co: string | null }
  | { k: "give"; id: string }
  | { k: "mate"; id: string; mate: string };
export type Tab = "targets" | "board" | "reach" | "talk";
export const TABS: { key: Tab; label: string }[] = [
  { key: "targets", label: "Pod targets" },
  { key: "board", label: "Board" },
  { key: "reach", label: "Our reach" },
  { key: "talk", label: "Talk" },
];
export const NUM_WORD = ["No one", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];

/** A short line that says what just happened (or what went wrong). */
export function useFlash() {
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);
  const node = msg ? (
    <div className={`pd-flash${msg.bad ? " bad" : ""}`} role="status">
      {msg.text}
    </div>
  ) : null;
  return { node, say: (text: string, bad = false) => text && setMsg({ text, bad }) };
}

export function Back({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="pd-back" onClick={onClick}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </button>
  );
}
/** A company's own logo (through /api/logo, like every other page), else its letters; a locked company shows its logo or a lock, never its name. */
export const Logo = ({ t, lg }: { t: { id: string; name: string; letter: string; locked: boolean }; lg?: boolean }) => (
  <span className={`pd-logo${lg ? " pd-logo-lg" : ""}${t.locked ? " locked" : ""}`} aria-hidden="true">
    <CompanyLogo name={t.locked ? "Locked company" : t.name} domain={null} seed={t.id} hidden={t.locked} letters={1} />
  </span>
);
export function Pill({ label }: { label: string }) {
  const cls = label === "Inside" ? "in" : label === "Warmest" ? "warm" : label === "1 step" ? "one" : label === "2 steps" ? "two" : "none";
  return <span className={`pd-pill pd-pill-${cls}`}>{label}</span>;
}
export function Tag({ children, tone = "green" }: { children: ReactNode; tone?: "green" | "gold" | "dark" }) {
  return <span className={`pd-tag pd-tag-${tone}`}>{children}</span>;
}

export type Go = (s: Screen) => void;
export type Run = (body: Record<string, unknown>, after?: (r: { message: string; pod?: string }) => void) => Promise<{ message: string; pod?: string } | null>;

export const Stat = ({ n, label }: { n: number; label: string }) => (
  <div className="pd-stat">
    <b>{n.toLocaleString("en-US")}</b>
    <span>{label}</span>
  </div>
);

