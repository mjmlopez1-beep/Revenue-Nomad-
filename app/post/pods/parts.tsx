"use client";
/** Pods' small shared parts: the screens' names, the back link, a company's letter, the path pills, tags and the flash line. */
import { useEffect, useState, type ReactNode } from "react";
import { cameFromMerlin, goBack } from "../../ui/place";
import { CompanyLogo } from "../../ui/shared";
import { count } from "@/lib/pods/core";
import type { PodPageView } from "./api";

export type Screen =
  /** The Pods item: no pod named yet. It opens the right one (live.ts landing): none, the list; one, that pod; several, the latest. */
  | { k: "home" }
  | { k: "list" }
  | { k: "start" }
  | { k: "join"; id: string; link: string }
  | { k: "share" }
  | { k: "invite"; id: string }
  | { k: "pod"; id: string; tab: Section; only?: "adds"; view?: "reach" }
  | { k: "settings"; id: string }
  | { k: "closest"; id: string; co: string }
  | { k: "map"; id: string }
  | { k: "plan"; id: string; co: string }
  | { k: "pitch"; id: string; co: string | null }
  | { k: "give"; id: string }
  | { k: "mate"; id: string; mate: string };
/** A pod's four sections, in the rail (desktop) and the pod sheet (phone). Members is a tab only in the look of Dec 28, 2026 (RN_COMM3); elsewhere it opens Overview. */
export type Section = "overview" | "companies" | "board" | "talk" | "members";
/** @deprecated the sections' old name. */
export type Tab = Section;
export const SECTIONS: { key: Section; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "companies", label: "Companies" },
  { key: "board", label: "Board" },
  { key: "talk", label: "Messages" },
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

/** To where the member came from: the map opened from Companies returns to Companies. `onClick` and its name are for a screen opened by a link. */
export function Back({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  const [came] = useState(cameFromMerlin);
  return (
    <button type="button" className="pd-back" onClick={() => goBack(onClick)}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {came ? "Back" : children}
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
export function Tag({ children, tone = "green" }: { children: ReactNode; tone?: "green" | "gold" | "dark" | "lime" }) {
  return <span className={`pd-tag pd-tag-${tone}`}>{children}</span>;
}

/** `replace`: the screen left is done with (a pod started, a pitch sent), so Back never returns to its form. */
export type Go = (s: Screen, how?: "push" | "replace") => void;
export type Run = (body: Record<string, unknown>, after?: (r: { message: string; pod?: string }) => void) => Promise<{ message: string; pod?: string } | null>;

/** A read that failed: it says so, and asks again on a tap. Never shown as "nothing found". */
export function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="pd-failed" role="alert">
      <b>{text}</b>
      <button type="button" className="pd-btn primary sm" onClick={onRetry}>Try again</button>
    </div>
  );
}

export const Stat = ({ n, label }: { n: number; label: string }) => (
  <div className="pd-stat">
    <b>{n.toLocaleString("en-US")}</b>
    <span>{label}</span>
  </div>
);


/** "Your pod adds 65 companies": the pod's reach minus the member's own, from every target with a path. It opens that list. Nothing shows at 0. */
export function PodAdds({ pod, go }: { pod: PodPageView; go: Go }) {
  if (pod.map.adds <= 0) return null;
  return (
    <button type="button" className="pd-adds" onClick={() => go({ k: "pod", id: pod.id, tab: "companies", only: "adds" })}>
      <b>{`Your pod adds ${count(pod.map.adds, "company", "companies")}`}</b>
      <span>See them</span>
    </button>
  );
}

