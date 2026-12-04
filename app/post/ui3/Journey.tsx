"use client";
/**
 * The activation journey on screen (app/post/journey.ts, CLAUDE.md): Home leads with the whole path,
 * framed by one line, each step in plain words with its one-line why, a clear done or to-do mark,
 * and the same button on every step not done yet (one size, one shape, one width). The next step is
 * lit and its button is the panel's one lime primary (QUALITY-BAR: one primary per panel); the rest are
 * the secondary of the same size. Every other page carries a slim strip with the next step until each is done. There
 * is no Hide: a skipped step comes back.
 */
import { JOURNEY_LINE } from "../journey";
import { useApp } from "../shell/pages";
import { Ic } from "./icons";
import "./journey.css";

export function JourneyPanel() {
  const c = useApp();
  const j = c.start.journey;
  if (!j.next) return null;
  const pct = Math.round((j.done / Math.max(1, j.of)) * 100);
  return (
    <section className="m-panel jr" aria-labelledby="jr-h">
      <div className="jr-head">
        <div className="jr-head-t">
          <p className="m-eyebrow forest">Get started</p>
          <h2 className="jr-t" id="jr-h">
            Your path to your next client
          </h2>
          <p className="jr-line">{JOURNEY_LINE}</p>
        </div>
        <div className="jr-prog">
          <span className="jr-count">
            <b>{j.done}</b> of {j.of} done
          </span>
          <span className="jr-bar" role="progressbar" aria-valuemin={0} aria-valuemax={j.of} aria-valuenow={j.done} aria-label={`${j.done} of ${j.of} steps done`}>
            <span style={{ width: `${pct}%` }} />
          </span>
        </div>
      </div>
      <ol className="jr-steps">
        {j.steps.map((s) => {
          const now = s === j.next;
          return (
            <li key={s.key} className={`jr-step${s.done ? " done" : ""}${now ? " now" : ""}`} data-step={s.key} data-done={s.done ? "1" : "0"}>
              <span className="jr-mark" aria-hidden>
                {s.done ? <Ic n="check" /> : s.n}
              </span>
              <div className="jr-tx">
                <span className="jr-stage">
                  {s.stage}
                  {now ? <span className="jr-next">Next</span> : null}
                </span>
                <h3 className="jr-l">{s.label}</h3>
                <p className="jr-why">{s.why}</p>
              </div>
              <div className="jr-act">
                {s.done ? (
                  <span className="jr-done" aria-label={`${s.label}: done`}>
                    <Ic n="check" />
                    Done
                  </span>
                ) : (
                  <button type="button" className={`m-btn ${now ? "m-btn-primary" : "m-btn-secondary"} m-btn-sm jr-go`} onClick={() => c.start.runJourney(s.key)} aria-label={`${s.go}: ${s.label}`}>
                    {s.go}
                    <Ic n="arrow" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every page but Home: the next step, one tap away. */
export function JourneyStrip() {
  const c = useApp();
  const j = c.start.journey;
  if (!j.next) return null;
  return (
    <div className="jr-strip" role="region" aria-label="Your next step">
      <span className="jr-strip-n">
        {j.done} of {j.of}
      </span>
      <span className="jr-strip-t">
        <strong>Next step.</strong> {j.next.label}
      </span>
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => c.start.runJourney(j.next!.key)}>
        {j.next.go}
      </button>
    </div>
  );
}
