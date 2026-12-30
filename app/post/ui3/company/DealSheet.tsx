"use client";

/**
 * The deal at a company, changed in one place (the company page's More menu): any stage by hand, what it is worth a month
 * and the seat pitched, and the corrections that make sense now. The same actions as Pipeline's own deal panel.
 */
import { useState } from "react";
import { MOVE_STAGES, STAGE_WORDS, type MoveStage, type PipelineRec } from "@/lib/pipeline";
import { useToast } from "../../../ui/shared";
import { Charge } from "../../Charge";
import { FixMenu } from "../../PipelineParts";
import type { CoInfo } from "../../model";
import { pipelineAct, usePipeline, valueChange } from "../../pipelineStore";
import { useApp } from "../../shell/pages";
import { Sheet } from "../../ui";

export function DealSheet({ deal, name, onClose }: { deal: PipelineRec; name: string | null; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const [value, setValue] = useState(deal.value ? String(deal.value) : "");
  const [pitch, setPitch] = useState(deal.pitch ?? "");
  const [busy, setBusy] = useState(false);
  // A client ends with their work there, never as a lost deal (the new Pipeline).
  const p2 = !!usePipeline(false).view?.pipe2;
  const run = async (a: Parameters<typeof pipelineAct>[0], close = false) => {
    if (busy) return;
    setBusy(true);
    const r = await pipelineAct(a);
    setBusy(false);
    toast(r.message, !r.ok);
    if (r.ok && close) onClose();
  };
  // The stage picked shows at once and saves behind it (pipelineStore.ts).
  const move = async (stage: MoveStage) => {
    if (deal.stage === stage) return;
    const r = await pipelineAct({ type: "pipeline.move", id: deal.id, stage, from: deal.stage });
    if (!r.overtaken) toast(r.message, !r.ok);
  };
  return (
    <Sheet title={`Your deal with ${name ?? "this company"}`} onClose={onClose} dialog className="cop-sheet">
      <div className="cop-deal u3p" data-co-deal>
        <div className="cop-deal-s" role="radiogroup" aria-label="Stage">
          {MOVE_STAGES.filter((s) => !(p2 && deal.stage === "won" && (s === "lost" || s === "notnow"))).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={deal.stage === s} data-move={s} onClick={() => void move(s as MoveStage)}>
              {STAGE_WORDS[s]}
            </button>
          ))}
        </div>
        <form
          className="cop-deal-f"
          onSubmit={(e) => {
            e.preventDefault();
            void run(valueChange(deal, value, pitch) as never, true);
          }}
        >
          <label>
            <span>Value a month, in dollars</span>
            <input className="input" inputMode="numeric" autoComplete="off" value={value} placeholder="9000" onChange={(e) => setValue(e.target.value)} />
          </label>
          <label>
            <span>Seat you are pitching</span>
            <input className="input" autoComplete="off" maxLength={60} value={pitch} placeholder="Fractional VP Sales" onChange={(e) => setPitch(e.target.value)} />
          </label>
          <span className="cop-acts">
            <button type="submit" className="btn btn-pine" disabled={busy} aria-busy={busy || undefined}>
              Save
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => (onClose(), c.openPage("rates"))}>
              See what to charge
            </button>
          </span>
        </form>
        <FixMenu rec={deal} />
      </div>
    </Sheet>
  );
}

/** What fractionals charge for the seat (Charge.tsx), where the member asked for it. */
export function ChargeSheet({ i, onClose }: { i: CoInfo; onClose: () => void }) {
  const c = useApp();
  return (
    <Sheet title="What to charge" onClose={onClose} dialog className="cop-sheet">
      <div data-co-charge>
        <Charge i={i} benchmarks={c.view.benchmarks} seats={c.shell.seats} />
      </div>
    </Sheet>
  );
}
