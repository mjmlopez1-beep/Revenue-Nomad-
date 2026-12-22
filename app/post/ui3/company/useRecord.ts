"use client";

/**
 * The company record on the page (lib/company/record.ts): read from GET /api/company, and read again when the member's
 * pipeline or their record of the company changes. Between a tap and the server's answer the stage is the pipeline's own
 * and the rest is worked out by the same functions, so the page never shows two stages.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { askOf, nextStepOf, statusOf, type CompanyRecord } from "@/lib/company/record";
import { localDay, memberTimeZone } from "@/lib/localDay";
import type { PipelineRec, PipelineView } from "@/lib/pipeline";

/** The deal at a company that counts for it now: the open one, else the latest (lib/company/records.ts dealAt). */
export const dealOf = (pipe: Pick<PipelineView, "entries"> | null, id: string): PipelineRec | null => {
  const all = (pipe?.entries ?? []).filter((e) => e.company === id);
  return all.find((e) => !["won", "lost", "notnow", "quiet"].includes(e.stage)) ?? all.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
};

/** The record with the pipeline as the page has it now: the server's own while they agree. */
export function liveRecord(r: CompanyRecord, pipe: PipelineView | null, adding: boolean, today: string): CompanyRecord {
  if (!pipe) return r;
  const deal = dealOf(pipe, r.id);
  const key = deal?.stage ?? (adding ? "reach" : "none");
  if (key === r.status.key && (!deal || (r.status.at ?? "") === (deal.dates[deal.stage] ?? deal.updatedAt))) return r;
  const d = deal ?? (adding ? ({ stage: "reach", dates: {}, updatedAt: "", due: null, follow: 0, to: {} } as unknown as PipelineRec) : null);
  const ask = deal ? askOf(pipe.intros, r.id, deal.id) : null;
  const status = statusOf(d, ask, today);
  return { ...r, status, nextStep: nextStepOf({ name: r.name, status, way: r.wayIn, deal, today }) };
}

let kept: { id: string; r: CompanyRecord } | null = null;
export function useCompanyRecord(id: string, sig: string): { record: CompanyRecord | null; failed: boolean; reload: () => void } {
  const [s, setS] = useState<{ id: string; r: CompanyRecord | null; failed: boolean }>(() => ({ id, r: kept?.id === id ? kept.r : null, failed: false }));
  const ask = useRef(0);
  const load = useCallback(async () => {
    const n = ++ask.current;
    try {
      const r = await fetch(`/api/company?id=${encodeURIComponent(id)}&tz=${encodeURIComponent(memberTimeZone())}`, { cache: "no-store" });
      const j = r.ok ? ((await r.json()) as { record: CompanyRecord | null }) : null;
      if (n !== ask.current) return;
      if (!j?.record) return setS((x) => ({ id, r: x.id === id ? x.r : null, failed: true }));
      kept = { id, r: j.record };
      setS({ id, r: j.record, failed: false });
    } catch {
      if (n === ask.current) setS((x) => ({ id, r: x.id === id ? x.r : null, failed: true }));
    }
  }, [id]);
  useEffect(() => void load(), [load, sig]);
  return { record: s.id === id ? s.r : null, failed: s.id === id && s.failed && !s.r, reload: () => (setS((x) => ({ ...x, failed: false })), void load()) };
}

/** The member's own day, held for the visit. */
export const useToday = () => useMemo(() => localDay(), []);
