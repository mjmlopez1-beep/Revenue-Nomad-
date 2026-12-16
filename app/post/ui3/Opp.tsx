"use client";

/**
 * Opportunity evidence on screen (lib/opportunity.ts, F2):
 *
 *   OppStrip    the compact row on a company card: five small marks, "Strong on 4 of 5" and the weaker parts. It is a
 *               link to the company's evidence.
 *   SkipCard    "Merlin says skip": one headline with the reason, one line, and Watch instead.
 *   Evidence    the company page's evidence: one row per part (mark, what it asks, one reason), the three kinds of fact
 *               (Confirmed with its source, Likely, Not known yet with its one step) and the next step.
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
      aria-label={`See the evidence. ${opp.summary}${opp.weaker ? `, ${opp.weaker}` : ""}`}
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
            <Ic n="arrow" />
          </button>
        ) : null}
      </div>
    </section>
  );
}

const FACTS: { k: "confirmed" | "likely" | "unknown"; tab: string; cls: string; none: string }[] = [
  { k: "confirmed", tab: "Confirmed", cls: "forest", none: "Nothing is confirmed yet." },
  { k: "likely", tab: "Likely", cls: "gold", none: "Nothing to add yet." },
  { k: "unknown", tab: "Not known yet", cls: "", none: "Nothing open." },
];

export function Evidence({ opp, who, watching, onWatch, onNext, locked }: { opp: Opportunity; /** The company as a sentence opens with it: its name, or "This company". */ who: string; watching: boolean; onWatch: () => void; /** The next step's button; null where the page offers none (a locked company). */ onNext: (() => void) | null; locked?: boolean }) {
  return (
    <div className="opp-ev" id="evidence" data-opp-evidence={opp.strong}>
      {opp.skip ? <SkipCard skip={opp.skip} watching={watching} onWatch={onWatch} /> : null}
      <section className="m-panel m-tabbed opp-parts" aria-labelledby="opp-h">
        <p className="m-eyebrow tab forest">The evidence</p>
        <h2 className="m-h3" id="opp-h">
          {who} is strong on {opp.strong} of {opp.parts.length}.
        </h2>
        <ul className="opp-rows">
          {opp.parts.map((p) => (
            <li key={p.key} data-opp-part={p.key} data-opp-level={p.level}>
              <OppMark level={p.level} />
              <div>
                <b>{p.label}</b>
                <small>{OPP_ASKS[p.key]}</small>
                <span>{p.reason}</span>
              </div>
            </li>
          ))}
        </ul>
        <HowThis>{OPP_HOW}</HowThis>
      </section>
      <div className="opp-facts">
        {FACTS.map((f) => (
          <section key={f.k} className="m-panel m-tabbed opp-fact" data-opp-facts={f.k}>
            <p className={`m-eyebrow tab ${f.cls}`}>{f.tab}</p>
            <ul>
              {opp[f.k].length ? (
                opp[f.k].map((x) => (
                  <li key={x.text}>
                    <span>{x.text}</span>
                    {x.source ? <small>{x.source}</small> : null}
                    {x.step ? <small className="opp-step">{x.step}</small> : null}
                  </li>
                ))
              ) : (
                <li className="none">{f.none}</li>
              )}
            </ul>
          </section>
        ))}
      </div>
      {!opp.skip && !locked ? (
        <section className="m-panel m-tabbed opp-next" data-opp-next={opp.next.kind}>
          <p className="m-eyebrow tab">Your next step</p>
          <h2 className="m-h3">{opp.next.head}</h2>
          {opp.next.line ? <p className="m-sub">{opp.next.line}</p> : null}
          {onNext ? (
            <div className="nm-acts">
              <button type="button" className="m-btn m-btn-primary" data-opp-go onClick={onNext}>
                {opp.next.label}
                <Ic n="arrow" />
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
