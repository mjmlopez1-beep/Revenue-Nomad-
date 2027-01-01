"use client";

/**
 * Where a company stands in the member's pipeline, as every page prints it: "In your pipeline" only at Target, an intro ask
 * by who was asked, else the deal's own stage. The pages that offer a first note read `pastTarget` first: once something
 * went out, or the company is won, no page offers one again (owner's experience audit, Dec 22, 2026).
 */
import { useMemo } from "react";
import { STAGE_WORDS, isOpen, type PipelineRec, type Stage } from "@/lib/pipeline";
import { dealNext, factsOf } from "@/lib/dealNext";
import type { ClientMark } from "@/lib/tableTypes";
import { localDay } from "@/lib/localDay";
import { firstOf } from "@/lib/partners";
import type { CompanyRecord } from "@/lib/company/record";
import { usePipeline } from "../pipelineStore";
import { IN_PIPELINE } from "./coActs";

/** Their client now, as Me.clients marks it: a seat, a win or a client on Money. No page offers to add one to the targets. */
export const clientOf = (me: { clients?: readonly ClientMark[] | null } | null | undefined, company: string | null | undefined): ClientMark | null => me?.clients?.find((x) => x.id === company && x.current) ?? null;
/** What a row says where "Add to pipeline" was, for a client of theirs. */
export const YOUR_CLIENT = "Your client";

/** The deal at a company that counts for it now: the open one, else the latest. */
export function dealOf(entries: readonly PipelineRec[] | null | undefined, company: string): PipelineRec | null {
  const all = (entries ?? []).filter((e) => e.company === company);
  return all.find((e) => isOpen(e.stage)) ?? [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}
/** Something went out to this company already, or it is won or closed: no page offers a first note there again. */
export const pastTarget = (d: Pick<PipelineRec, "stage"> | null | undefined): boolean => !!d && d.stage !== "reach";
/** An intro ask waiting on the person asked, at Sent (or at Target, one kept there before Dec 22, 2026: never moved by itself). */
export const askedOf = (d: Pick<PipelineRec, "stage" | "intro"> | null | undefined) => (d && (d.stage === "reach" || d.stage === "sent") && d.intro?.status === "asked" ? d.intro : null);
/** What a page prints where "Add to pipeline" was: "In your pipeline" only at Target, else the deal's own stage. */
export const stageLabel = (s: Stage | null | undefined): string => (!s || s === "reach" ? IN_PIPELINE : STAGE_WORDS[s]);
export function dealWord(d: Pick<PipelineRec, "stage" | "intro"> | null | undefined): string {
  const a = askedOf(d);
  return a ? `Asked ${firstOf(a.by)}` : stageLabel(d?.stage);
}
/** The one next step's button from the deal alone (lib/dealNext.ts, as the company's record says it too). Null at Target: the company's way in names it. */
export const dealStep = (d: PipelineRec | null): string | null => (d ? dealNext(factsOf(d, { today: localDay() })).button : null);
/** The proposal or contract the member signs next: the client signed, and the page it is signed on is open. */
export const paperToSign = (d: PipelineRec | null) => (d?.paper && dealNext(factsOf(d, { today: localDay() })).key === "sign" ? d.paper : null);
/** The step is on the deal itself (a call ahead, or one to log), so it opens the deal on Pipeline and never a drafted note. */
export const stepOnDeal = (d: PipelineRec): boolean => ["call", "log"].includes(dealNext(factsOf(d, { today: localDay() })).key);

/** The next step's button. A company not in the pipeline yet says its way in ("Ask Priya"): adding it has its own button. */
export const stepWords = (r: CompanyRecord | null | undefined, deal: PipelineRec | null = null): string | null => dealStep(deal) ?? (r ? (r.status.key === "none" ? r.wayIn.button : r.nextStep.label) || null : null);

/** The member's deal at a company, from the pipeline the page already has. */
export function useDeal(company: string | null | undefined): PipelineRec | null {
  const v = usePipeline(false).view;
  return useMemo(() => (company ? dealOf(v?.entries, company) : null), [v, company]);
}

/**
 * A deal's step as a list prints it: the one next step every page names. The member's own signature, and a deal that is won
 * or closed, keep the pipeline's own words (app/post/pipeline/model.ts nextOf), passed in as `own`.
 */
export const stepTitle = (r: PipelineRec, record: CompanyRecord | null | undefined, own: string): string =>
  !isOpen(r.stage) || r.name === null || r.paper?.tone === "you" ? own : stepWords(record, r) ?? (r.stage === "reach" ? "Write a note" : own);
