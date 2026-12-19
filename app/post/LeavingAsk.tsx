"use client";

/**
 * Why are you leaving? (lib/leaving.ts): one optional question, five big answers, where a member
 * cancels a paid plan (Billing.tsx, after the cancel went through) or closes their account
 * (Settings.tsx CloseAccount, sent with the close). Leaving never waits on it.
 */
import { LEAVING_QUESTION, LEAVING_REASONS, LEAVING_WORDS, type LeavingReason } from "@/lib/leaving";

export function LeavingAsk({ picked, onPick, line, said, busy = false }: { picked: LeavingReason | null; onPick: (r: LeavingReason) => void; line: string; said?: string | null; busy?: boolean }) {
  return (
    <div className="lv" role="group" aria-labelledby="lv-q" data-leaving-ask>
      <p className="lv-q" id="lv-q">
        {LEAVING_QUESTION}
      </p>
      <p className="lv-line">{line}</p>
      <div className="lv-opts">
        {LEAVING_REASONS.map((r) => (
          <button key={r} type="button" className="lv-opt" aria-pressed={picked === r} disabled={busy} onClick={() => onPick(r)} data-reason={r}>
            {LEAVING_WORDS[r]}
          </button>
        ))}
      </div>
      {said ? (
        <p className="lv-said" role="status">
          {said}
        </p>
      ) : null}
    </div>
  );
}
