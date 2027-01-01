"use client";

/**
 * Getting started in the new look: the rail's card ("5 of 11 done", a tick per step, "Next: Connect
 * your network"). Home's own list is the path card (ui3/Journey.tsx). One path for the whole app:
 * the activation journey (journey.ts journeyCard), with the one counter every page reads.
 */
import { journeyCount as sixLine, type StartCard as SixSteps } from "../journey";
import "./shell.css";

/** The rail's card. A click runs the next step. */
export function GettingStartedCard({ six, onClick }: { six: SixSteps; onClick: () => void }) {
  const line = sixLine(six);
  return (
    <button type="button" className="ws-start" onClick={onClick} aria-label={`Getting started, ${line}${six.next ? `. Next: ${six.next.label}` : ""}`}>
      <span className="ws-start-h">
        <strong>Getting started</strong>
        <span>{line}</span>
      </span>
      <span className="ws-ticks" aria-hidden>
        {six.steps.map((s) => (
          <span key={s.key} className={s.done ? "on" : ""} />
        ))}
      </span>
      {six.next && (
        <span className="ws-start-next">
          Next: <strong>{six.next.label}</strong>
        </span>
      )}
    </button>
  );
}
