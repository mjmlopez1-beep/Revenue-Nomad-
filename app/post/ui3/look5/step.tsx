"use client";

/**
 * The member's real next step at a company, on a card (RN_LOOK5): ask someone they know there, write to who decides, find a
 * contact, or open it. The company's record decides (lib/company/record.ts); this only says it on a button. Never a note to
 * nobody: with no one on file the button looks for someone.
 */
import { useState, type ReactNode } from "react";
import type { CompanyRecord } from "@/lib/company/record";
import type { DayWay } from "@/lib/dayTypes";
import { linkedInPeopleSearch } from "@/lib/moves";
import type { SourceMark } from "@/lib/sourceMarks";
import { firstOf } from "@/lib/partners";
import { useApp } from "../../shell/pages";
import type { CoInfo } from "../../model";
import { NextStepSheet } from "../NextStep";
import { dealStep, dealWord, pastTarget, useDeal } from "../dealState";
import { useRecord, useRecordFailed } from "../recordStore";

export interface Step5 {
  k: "deal" | "ask" | "write" | "find" | "open" | "wait";
  label: string;
  /** find: where to look. */
  href?: string;
  /** Under the facts: "You know Dana", "Iris Calmade decides". */
  who?: { name: string; say: string; marks?: readonly SourceMark[] } | null;
}
const named = (w: DayWay) => w.nodes.filter((n) => n.role !== "you" && !/^(?:You|Who decides|They|Someone)\b/.test(n.label));
/** Who a way in goes through, in a few words. */
export function whoOf(w: DayWay): Step5["who"] {
  const at = named(w);
  if (w.kind === "know" && at.length) return ((p) => ({ name: p.label, say: `You know ${firstOf(p.label)}`, marks: p.marks }))(at[at.length - 1]);
  if (w.kind === "write" && at.length) return /decides there\.$/.test(w.head) ? { name: at[at.length - 1].label, say: `${at[at.length - 1].label} decides` } : null;
  if ((w.kind === "intro" || w.kind === "held") && at.length) return ((p) => ({ name: p.label, say: /^You know /.test(w.head) || p.marks?.includes("google") ? `You know ${firstOf(p.label)}` : `Ask ${firstOf(p.label)}`, marks: p.marks }))(at[0]);
  return null;
}
/** The step from the record. */
export function stepOf(rec: CompanyRecord, name: string, fn: string | null): Step5 {
  const w = rec.wayIn;
  const who = whoOf(w);
  if (w.kind === "find") return { k: "find", label: "Find a contact", href: w.href ?? linkedInPeopleSearch(name, fn), who: null };
  if (w.kind === "locked") return { k: "open", label: "Open the company", who: null };
  // Who decides is on file but not by name: the company's page is where they show.
  if (!w.route && !named(w).length) return { k: "open", label: w.button || "See who decides", who: null };
  if (w.kind === "intro" || w.kind === "held") return { k: "ask", label: /^Ask \S+$/.test(w.button) ? `${w.button} for an intro` : w.button, who };
  return { k: "write", label: w.button, who };
}

/** The step of one company the member can see, and the sheet it opens. */
export function useStep5(i: CoInfo): { step: Step5; go: () => void; sheet: ReactNode; rec: CompanyRecord | null } {
  const c = useApp();
  const id = i.c.hidden ? null : i.c.id;
  const rec = useRecord(id);
  const failed = useRecordFailed(i.c.id);
  const deal = useDeal(i.c.id);
  const [open, setOpen] = useState(false);
  const name = i.c.name ?? "";
  const step: Step5 = i.c.hidden || (failed && !rec) ? { k: "open", label: "Open the company", who: null } : pastTarget(deal) ? { k: "deal", label: dealStep(deal) ?? dealWord(deal), who: rec ? whoOf(rec.wayIn) : null } : !rec ? { k: "wait", label: "" } : stepOf(rec, name, c.me.function ?? null);
  return { step, rec, go: () => (step.k === "open" ? c.openCompany(i.c.id) : setOpen(true)), sheet: open ? <NextStepSheet id={i.c.id} rec={rec} onClose={() => setOpen(false)} /> : null };
}

/** The step as a button: a link when it looks for someone on LinkedIn. */
export function StepButton({ step, go, className }: { step: Step5; go: () => void; className: string }) {
  if (step.k === "find")
    return (
      <a className={className} href={step.href} target="_blank" rel="noreferrer" data-step="find">
        {step.label}
      </a>
    );
  return (
    <button type="button" className={className} onClick={go} disabled={step.k === "wait"} aria-busy={step.k === "wait" || undefined} data-step={step.k}>
      {step.k === "wait" ? <span className="sr-only">Loading</span> : step.label}
    </button>
  );
}
