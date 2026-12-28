"use client";

/**
 * The box a member ticks before Merlin works on a proposal, saying what goes to Anthropic: at the start (`start`), and on a proposal
 * begun under an earlier yes, or one taken back: on the outline and beside Ask Merlin. Ticked, the next request carries the name of
 * these words (lib/policy/yeses.ts ASKED), and the box is gone.
 */
export function MerlinOk({ on, set, start }: { on: boolean; set: (on: boolean) => void; start?: boolean }) {
  return (
    <label className="pb-ok">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>
        {start
          ? "Merlin sends what you give it here to Anthropic to write the outline, then the page with the case studies you pick. Merlin keeps the outline, not the transcript."
          : "Merlin sends this proposal and your request to Anthropic to write it, with the call you pasted and the case studies on it. Merlin keeps the proposal, not the transcript."}
      </span>
    </label>
  );
}
