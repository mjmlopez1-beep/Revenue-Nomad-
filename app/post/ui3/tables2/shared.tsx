"use client";

/** What a row of People or Seats opens: the note to a person, a note to a seat's fractional, and who refers what. Loaded with either page. */
import { useMemo } from "react";
import type { Row } from "../../model";
import { useSeatKnown } from "../CompanyPeople";
import type { SeatLine } from "../coIntel";
import { holderDraft } from "../personNote";
import { DraftSheet, PersonDraftSheet, type PersonRef } from "../PersonCard";
import { NextStepSheet } from "../NextStep";
import { useRecord } from "../recordStore";
import type { CoInfo } from "../../model";
import { useApp } from "../../shell/pages";
import { dealOf, pastTarget } from "../dealState";
import { usePipeline } from "../../pipelineStore";
import type { PersonRec } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";

/** A company's own next step, the one every page names. */
export function StepSheet({ id, onClose }: { id: string; onClose: () => void }) {
  return <NextStepSheet id={id} rec={useRecord(id)} onClose={onClose} />;
}
/** A note to this person. Something went out to the company already: its deal's next step, never a first note again. */
export function WriteTo({ r, onClose, onNone }: { r: PersonRef; onClose: () => void; onNone: () => void }) {
  const pipe = usePipeline(false).view;
  if (r.companyId && pastTarget(dealOf(pipe?.entries, r.companyId))) return <StepSheet id={r.companyId} onClose={onClose} />;
  return <PersonDraftSheet r={r} onClose={onClose} onNone={onNone} />;
}
/** A note to the fractional in a seat there. */
export function AskHolder({ i, s, onClose }: { i: CoInfo; s: SeatLine; onClose: () => void }) {
  const c = useApp();
  const known = useSeatKnown(i, s);
  const draft = useMemo(() => holderDraft(i, s, "merlin", known), [i, s, known]);
  return <DraftSheet draft={draft} to={{ name: s.name!, role: s.what }} hideWarmth onClose={onClose} onAgent={() => (onClose(), c.openPage("agent"))} />;
}
export const refTo = (i: CoInfo, p: PersonRec | null | undefined, k: KnownPersonView | null): PersonRef => ({ companyId: i.c.id, recordId: p?.id ?? k?.record ?? null, knownKey: k?.key ?? null, ...(k && !p ? { label: k.name, named: true } : {}) });

/** The companies of these rows, each once. */
export const companiesOf = (rows: readonly Row[]): CoInfo[] => {
  const seen = new Set<string>();
  return rows.map((r) => r.i).filter((i) => !seen.has(i.c.id) && (seen.add(i.c.id), true));
};
