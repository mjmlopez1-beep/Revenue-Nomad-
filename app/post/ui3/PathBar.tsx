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
  /** "Your path" over the bar (set-up and A2's card); D2's card has its own tab. */
  title?: boolean;
}

export function PathBar({ done, next, step, title = true }: PathBarProps) {
  const s = JOURNEY_SETUP.length;
  const part = (k: number) => <i key={k} className={done.has(k) ? "on" : next === k ? "nx" : undefined} />;
  const words = step ? `Step ${step} of ${PATH_OF}` : `${done.size} of ${PATH_OF} done`;
  return (
    <div className="pb" data-path={step ? `step:${step}/${PATH_OF}` : `done:${done.size}/${PATH_OF}`}>
      <p className="pb-t">
        <span>{title ? "Your path" : "Set up and Day 1"}</span>
        <span data-path-count>{words}</span>
      </p>
      <div className="pb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={PATH_OF} aria-valuenow={step ?? done.size} aria-label={words}>
        <span className="pb-g s">{Array.from({ length: s }, (_, k) => part(k + 1))}</span>
        <span className="pb-g d">{Array.from({ length: PATH_OF - s }, (_, k) => part(k + 1 + s))}</span>
      </div>
      <div className="pb-l" aria-hidden>
        <span>Set up</span>
        <span>Day 1</span>
      </div>
    </div>
  );
}

/** A set-up screen's bar: the parts before it done, it lit. */
export function SetupBar({ step }: { step: number }) {
  return <PathBar done={new Set(Array.from({ length: step - 1 }, (_, k) => k + 1))} next={step} step={step} />;
}
