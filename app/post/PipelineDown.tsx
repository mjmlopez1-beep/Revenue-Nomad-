"use client";

/**
 * The member's pipeline didn't load: said on every page that reads it, with Try again (owner's experience audit, Dec 22,
 * 2026: Home dropped the late follow-ups and looked calm). The store is one (pipelineStore.ts), so this is one line for the
 * whole app; the Pipeline page says it in its own place. Nothing here while the pipeline is on screen or on its way.
 */
import { useState } from "react";
import { loadPipeline, usePipeline } from "./pipelineStore";

export function PipelineDown() {
  const { view, failed } = usePipeline(false);
  const [busy, setBusy] = useState(false);
  if (view || !failed) return null;
  return (
    <div className="u3-pipe-down" role="alert" data-pipeline-down>
      <span>Your pipeline didn&apos;t load. Your follow-ups may be missing here.</span>
      <button type="button" className="m-btn m-btn-secondary m-btn-sm" disabled={busy} aria-busy={busy} onClick={() => (setBusy(true), void loadPipeline(true).finally(() => setBusy(false)))}>
        Try again
      </button>
    </div>
  );
}
