"use client";

/**
 * The company record on the company page (lib/company/record.ts), from the one store every page reads (recordStore.ts), and
 * read again when the member's record of the company changes. Between a tap and the server's answer the stage is the
 * pipeline's own and the rest is worked out by the same functions, so the page never shows two stages.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { askOf, nextStepOf, statusOf, type CompanyRecord } from "@/lib/company/record";
import { localDay } from "@/lib/localDay";
import type { PipelineRec, PipelineView } from "@/lib/pipeline";
import { dealOf } from "../dealState";
import { askAgain, useRecord, useRecordFailed } from "../recordStore";

/** The record with the pipeline as the page has it now: the server's own while they agree. */
export function liveRecord(r: CompanyRecord, pipe: PipelineView | null, adding: boolean, today: string): CompanyRecord {
  if (!pipe) return r;
  const deal = dealOf(pipe.entries, r.id);
  const key = deal?.stage ?? (adding ? "reach" : "none");
  const ask = deal ? askOf(pipe.intros, r.id, deal.id) : null;
  // An intro ask leaves the stage at Target: asked, or undone, since the record was read.
  const sameAsk = !(deal?.stage === "reach" || deal?.stage === "sent") || (ask?.id ?? null) === (r.status.ask?.id ?? null);
  if (sameAsk && key === r.status.key && (!deal || (r.status.at ?? "") === (deal.dates[deal.stage] ?? deal.updatedAt))) return r;
  const d = deal ?? (adding ? ({ stage: "reach", dates: {}, updatedAt: "", due: null, follow: 0, to: {} } as unknown as PipelineRec) : null);
  const status = statusOf(d, ask, today);
  return { ...r, status, nextStep: nextStepOf({ name: r.name, status, way: r.wayIn, deal, today }) };
}

export function useCompanyRecord(id: string, sig: string): { record: CompanyRecord | null; failed: boolean; reload: () => void } {
  const record = useRecord(id);
  const failed = useRecordFailed(id);
  const was = useRef(sig);
  useEffect(() => {
    if (was.current === sig) return;
    was.current = sig;
    askAgain(id);
  }, [id, sig]);
  const reload = useCallback(() => askAgain(id), [id]);
  return { record, failed: failed && !record, reload };
}

/** The member's own day, held for the visit. */
export const useToday = () => useMemo(() => localDay(), []);
