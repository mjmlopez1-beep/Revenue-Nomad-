"use client";

/**
 * Opportunity evidence on screen (lib/opportunity.ts, F2):
 *
 *   OppStrip    the compact row on a company card: five small marks, "Strong on 4 of 5" and the weaker parts. It is a
 *               link to the company's evidence.
 *   SkipCard    "Merlin says skip": one headline with the reason, one line, and Watch instead.
 */
import type { ReactNode } from "react";
import { OPP_ASKS, OPP_HOW, SKIP_TAB, SKIP_WATCH, type OppLevel, type Opportunity, type OppSkip } from "@/lib/opportunity";
import { HowThis } from "../HowThis";
import { Ic } from "./icons";
import "./opp.css";

/** A part's mark: a check for Strong, a half circle for Some, an empty circle for None. Never a number. */
export function OppMark({ level, label }: { level: OppLevel; label?: string }) {
  return (
    <span className={`opp-mark ${level.toLowerCase()}`} role="img" aria-label={label ? `${label}: ${level}` : level}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        {level === "Strong" ? (
          <>
            <circle cx="8" cy="8" r="8" fill="currentColor" />
            <path d="M4.4 8.3l2.3 2.3 4.9-5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </>
        ) : level === "Some" ? (
          <>
            <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M8 1a7 7 0 0 0 0 14z" fill="currentColor" />
          </>
        ) : (
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
        )}
      </svg>
    </span>
  );
}

/** The five marks and the count, for a card or a row. Words only where there is room for them (`sm` leaves the weaker parts out). */
export function OppStrip({ opp, sm, onOpen, href }: { opp: Opportunity; sm?: boolean; onOpen?: () => void; href?: string }) {
  const body: ReactNode = (
    <>
      <span className="opp-marks">
        {opp.parts.map((p) => (
          <OppMark key={p.key} level={p.level} label={p.label} />
        ))}
        <b>{opp.summary}</b>
      </span>
      {!sm && opp.weaker ? <span className="opp-weak">{opp.weaker}</span> : null}
    </>
  );
  if (!onOpen) return <span className={`opp-strip${sm ? " sm" : ""}`} data-opp-strip={opp.strong}>{body}</span>;
  return (
    <a
      className={`opp-strip${sm ? " sm" : ""}`}
      href={href ?? "#evidence"}
      data-opp-strip={opp.strong}
      aria-label={`See the evidence. ${opp.summary}.${opp.weaker ? ` ${opp.weaker}.` : ""}`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen();
      }}
    >
      {body}
    </a>
  );
}

export function SkipCard({ skip, watching, busy, onWatch, onOpen }: { skip: OppSkip; watching: boolean; busy?: boolean; onWatch: () => void; onOpen?: () => void }) {
  return (
    <section className="m-panel m-tabbed opp-skip" data-opp-skip={skip.why}>
      <p className="m-eyebrow tab">{SKIP_TAB}</p>
      <h2 className="m-h3">{skip.head}</h2>
      <p className="m-sub">{skip.line}</p>
      <div className="nm-acts">
        {watching ? (
          <span className="m-btn m-btn-done" data-opp-watching>
            <Ic n="check" />
            Watching
          </span>
        ) : (
          <button type="button" className="m-btn m-btn-secondary" data-opp-watch disabled={busy} aria-busy={busy || undefined} onClick={onWatch}>
            <Ic n="bell" />
            {SKIP_WATCH}
          </button>
        )}
        {onOpen ? (
          <button type="button" className="m-btn m-btn-ghost" onClick={onOpen}>
            See the evidence
          </button>
        ) : null}
      </div>
    </section>
  );
}
