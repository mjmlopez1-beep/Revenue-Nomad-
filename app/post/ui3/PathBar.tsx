"use client";
/**
 * The one counter (owner, Dec 21, 2026, mockups A0 to A3, S1, D2): eleven parts, set-up's three then Day 1's eight
 * (Connect Slack and the owner's seven), with "Step 2 of 11" on a set-up screen and "5 of 11 done" on Home. Set-up and
 * Home draw this same bar from app/post/journey.ts, so the count never restarts between them.
 */
import { JOURNEY_SETUP, PATH_OF } from "../journey";
import "./pathbar.css";

export interface PathBarProps {
  /** The parts done, by their place on the path (1 to 11). */
  done: ReadonlySet<number>;
  /** The part lit as next (1 to 11), or null. */
  next: number | null;
  /** On a set-up screen: "Step 2 of 11". Else "5 of 11 done". */
  step?: number;
  /** "Your path" over the bar (set-up and A2's card); D2's card has its own tab. Null: the count and the bar alone. */
  title?: boolean | null;
  /** The path after the shorter set-up (journey.ts JOURNEY_AFTER3): this many parts, none of them set-up's. */
  of?: number;
}

export function PathBar({ done, next, step, title = true, of }: PathBarProps) {
  const s = of ? 0 : JOURNEY_SETUP.length;
  const all = of ?? PATH_OF;
  const part = (k: number) => <i key={k} className={done.has(k) ? "on" : next === k ? "nx" : undefined} />;
  const words = step ? `Step ${step} of ${all}` : `${done.size} of ${all} done`;
  return (
    <div className="pb" data-path={step ? `step:${step}/${all}` : `done:${done.size}/${all}`}>
      <p className="pb-t">
        {title === null ? null : <span>{title ? "Your path" : s ? "Set up and Day 1" : "Your next steps"}</span>}
        <span data-path-count>{words}</span>
      </p>
      <div className="pb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={all} aria-valuenow={step ?? done.size} aria-label={words}>
        {s ? <span className="pb-g s">{Array.from({ length: s }, (_, k) => part(k + 1))}</span> : null}
        <span className="pb-g d">{Array.from({ length: all - s }, (_, k) => part(k + 1 + s))}</span>
      </div>
      {title === null ? null : (
        <div className="pb-l" aria-hidden>
          {s ? <span>Set up</span> : null}
          <span>Day 1</span>
        </div>
      )}
    </div>
  );
}

/** Set-up's own steps on the first day (RN_FIRSTDAY): the stops after set-up count on a line of their own. */
export const SETUP_OWN = 4;
/** A set-up screen's bar: the parts before it done, it lit. `own`: set-up counts its own steps, one line. */
export function SetupBar({ step, own = false }: { step: number; own?: boolean }) {
  if (own)
    return (
      <div className="pb pb-own" data-path={`step:${step}/${SETUP_OWN}`}>
        <div className="pb-g" role="progressbar" aria-valuemin={1} aria-valuemax={SETUP_OWN} aria-valuenow={step} aria-label={`Step ${step} of ${SETUP_OWN}`}>
          {Array.from({ length: SETUP_OWN }, (_, k) => (
            <i key={k} className={k + 1 < step ? "on" : k + 1 === step ? "nx" : undefined} />
          ))}
        </div>
        <p className="pb-t">
          <span data-path-count>
            Step {step} of {SETUP_OWN}
          </span>
        </p>
      </div>
    );
  return <PathBar done={new Set(Array.from({ length: step - 1 }, (_, k) => k + 1))} next={step} step={step} />;
}
