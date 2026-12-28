"use client";

/**
 * The box a member ticks before Merlin works on a proposal it started under an earlier yes, or one taken back (View3.ai is
 * "consent"): on the outline and beside Ask Merlin. Ticked, the next request carries the yes, and the box is gone.
 */
export function MerlinOk({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="pb-ok">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>Merlin sends this proposal and your request to Anthropic to write it. Merlin keeps the proposal, not the transcript.</span>
    </label>
  );
}
