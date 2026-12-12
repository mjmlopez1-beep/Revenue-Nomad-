"use client";

/**
 * Warm Paths before anything is brought in (data audit 2026-12-12: a new member saw only "Merlin doesn't know who you know
 * yet" and could not picture the payoff). Two things, payoff before the work:
 *
 *   1. One example warm path, drawn the way a real one is, and marked Example on the card and in its words. Every name on
 *      it is made up and drawn as initials: never a real person, never a company on Merlin.
 *   2. The fastest real way in first: Connect Google, whose first read starts the moment it is connected (lib/google
 *      connect: syncMember in the background), so warm paths show in minutes. Shown only while Google is on for Merlin and
 *      not connected yet; otherwise the page's own Connect your network leads.
 */
import { Ic } from "./icons";

/** The made-up path, in one place so the card and the checks read the same words. */
export const SAMPLE_PATH = {
  tag: "Example",
  title: "What a warm path looks like",
  steps: [
    { initials: "You", name: "You", how: "" },
    { initials: "AR", name: "Alex Rivera", how: "worked with you for 2 years" },
    { initials: "ML", name: "Morgan Lee", how: "VP of Sales at Example Co." },
  ],
  ask: "Alex knows Morgan. Ask Alex for a short intro and you arrive as someone trusted.",
  note: "A made-up example. Your own warm paths show here once Merlin knows who you know.",
} as const;

export const GOOGLE_FASTEST = {
  head: "Fastest: connect Google",
  line: "Merlin reads your contacts and calendar and shows your warm paths in minutes.",
  button: "Connect Google",
} as const;

export function SampleWarmPath() {
  return (
    <section className="m-panel wp-sample" aria-labelledby="wp-sample-h" data-sample-path>
      <div className="m-panel-b">
        <div className="wp-sample-top">
          <span className="wp-sample-tag" data-example>
            {SAMPLE_PATH.tag}
          </span>
          <h2 className="m-h3" id="wp-sample-h">
            {SAMPLE_PATH.title}
          </h2>
        </div>
        <ol className="wp-sample-steps" aria-label={`${SAMPLE_PATH.tag}: ${SAMPLE_PATH.steps.map((x) => x.name).join(", then ")}`}>
          {SAMPLE_PATH.steps.map((x, k) => (
            <li key={x.name} className={k === 0 ? "you" : k === SAMPLE_PATH.steps.length - 1 ? "top" : "mid"}>
              <span className="wp-sample-av" aria-hidden="true">
                {x.initials}
              </span>
              <span className="wp-sample-t">
                <b>{x.name}</b>
                {x.how ? <small>{x.how}</small> : null}
              </span>
            </li>
          ))}
        </ol>
        <p className="wp-sample-ask">{SAMPLE_PATH.ask}</p>
        <p className="m-sub wp-sample-note">{SAMPLE_PATH.note}</p>
      </div>
    </section>
  );
}

/** The fastest real way in, first: Connect Google (only when `go` is given: Google is on for Merlin and not connected). */
export function GoogleFastest({ go }: { go: () => void }) {
  return (
    <section className="m-panel wp-fast" aria-labelledby="wp-fast-h" data-google-fastest>
      <div className="m-panel-b">
        <h2 className="m-h3" id="wp-fast-h">
          {GOOGLE_FASTEST.head}
        </h2>
        <p className="m-sub">{GOOGLE_FASTEST.line}</p>
        <button type="button" className="m-btn m-btn-primary" onClick={go} data-google-go>
          <Ic n="plus" />
          {GOOGLE_FASTEST.button}
        </button>
      </div>
    </section>
  );
}
