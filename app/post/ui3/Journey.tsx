"use client";
/**
 * The activation journey on screen (app/post/journey.ts, CLAUDE.md): Home leads with the whole path,
 * the next step said first with what it gives, and every other page carries a slim strip with the next
 * step until each is done. There is no Hide: a skipped step comes back.
 */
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
        <p className="m-eyebrow forest">
          Get the most from Merlin · {j.done} of {j.of} done
        </p>
        <span className="jr-bar" role="progressbar" aria-valuemin={0} aria-valuemax={j.of} aria-valuenow={j.done} aria-label={`${j.done} of ${j.of} steps done`}>
          <span style={{ width: `${pct}%` }} />
        </span>
      </div>
      <div className="jr-now">
        <div>
          <h2 className="jr-t" id="jr-h">
            {j.next.label}
          </h2>
          <p className="jr-why">{j.next.why}</p>
        </div>
        <button type="button" className="m-btn m-btn-primary" onClick={() => c.start.runJourney(j.next!.key)}>
          {j.next.go}
          <Ic n="arrow" />
        </button>
      </div>
      <ol className="jr-steps">
        {j.steps.map((s) => (
          <li key={s.key} className={s.done ? "done" : s === j.next ? "now" : ""}>
            <button type="button" onClick={() => c.start.runJourney(s.key)} aria-label={`${s.label}${s.done ? ", done" : ""}`}>
              <span className="jr-n" aria-hidden>
                {s.done ? <Ic n="check" /> : s.n}
              </span>
              <span className="jr-l">{s.label}</span>
            </button>
          </li>
        ))}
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
