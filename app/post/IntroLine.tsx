"use client";

/**
 * One line under a conversation's header in Messages, about an intro at the seat's company: the
 * member who started it can log that they asked for one ("Asked Dana for an intro? Log it"), and
 * then either side marks it made or declined. A made intro puts the company in the asker's pipeline,
 * and a win from it is credited to the intro. Nothing shows in a conversation about no company.
 */
import { useState } from "react";
import type { ConversationRec } from "@/lib/tableTypes";
import { HIDDEN_COMPANY } from "@/lib/tableFields";
import { useToast } from "../ui/shared";
import { pipelineAct, usePipeline } from "./pipelineStore";
import type { IntroRec } from "@/lib/pipeline";
import type { MenuItem } from "./ui3/parts";
import "./pipeline.css";

/** "Made, and it led to a win": where a logged intro stands. */
export const introSays = (i: IntroRec, first: string): string => (i.status === "made" ? `Made${i.won ? ", and it led to a win" : ""}` : i.status === "declined" ? "Declined" : i.side === "asked" ? `You asked ${first}` : `${first} asked you`);

/**
 * The same in the new look, for the conversation's More menu: what can be logged now. Where a logged intro stands is said
 * in the panel about them (introSays).
 */
export function useIntro(c: ConversationRec): MenuItem[] {
  const toast = useToast();
  const { view } = usePipeline();
  const [busy, setBusy] = useState(false);
  if (c.kind === "partners" || c.pod || c.podAsk || !c.about.companyId || !view) return [];
  const intro = view.intros.find((i) => i.conversation === c.id);
  const co = c.about.company && c.about.company !== HIDDEN_COMPANY ? c.about.company : "the company";
  const run = async (act: Parameters<typeof pipelineAct>[0]) => {
    setBusy(true);
    const r = await pipelineAct(act);
    setBusy(false);
    toast(r.message, !r.ok);
  };
  if (!intro) {
    if (!c.started) return [];
    return [{ icon: "route", label: "Log an intro ask", sub: `A win at ${co} is credited to ${c.with.first}.`, disabled: busy, onClick: () => void run({ type: "pipeline.intro", conversationId: c.id }) }];
  }
  const asked = intro.side === "asked";
  if (intro.status !== "asked") return [];
  const mark = (status: "made" | "declined") => () => void run({ type: "pipeline.introMark", id: intro.id, status });
  return [
      { icon: "check", label: asked ? `${c.with.first} made the intro` : "I made the intro", disabled: busy, onClick: mark("made") },
      { icon: "x", label: asked ? `${c.with.first} said no` : "I can't make the intro", disabled: busy, onClick: mark("declined") },
  ];
}

export function IntroLine({ c }: { c: ConversationRec }) {
  const toast = useToast();
  const { view } = usePipeline();
  const [busy, setBusy] = useState(false);
  if (c.kind === "partners" || !c.about.companyId || !view) return null;
  const intro = view.intros.find((i) => i.conversation === c.id);
  const co = c.about.company && c.about.company !== HIDDEN_COMPANY ? c.about.company : "the company";
  const run = async (act: Parameters<typeof pipelineAct>[0]) => {
    if (busy) return;
    setBusy(true);
    const r = await pipelineAct(act);
    setBusy(false);
    toast(r.message, !r.ok);
  };
  if (!intro) {
    if (!c.started) return null;
    return (
      <p className="pl-intro-line">
        <button type="button" className="mv-link" disabled={busy} onClick={() => void run({ type: "pipeline.intro", conversationId: c.id })}>
          Asked {c.with.first} for an intro at {co}? Log it
        </button>
      </p>
    );
  }
  const asked = intro.side === "asked";
  return (
    <p className="pl-intro-line">
      <span>
        {asked ? `You asked ${c.with.first} for an intro at ${co}.` : `${c.with.first} asked you for an intro at ${co}.`}{" "}
        {intro.status === "made" ? "Made." : intro.status === "declined" ? "Declined." : ""}
        {intro.won ? " It led to a win." : ""}
      </span>
      {intro.status === "asked" && (
        <span className="pl-intro-acts">
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run({ type: "pipeline.introMark", id: intro.id, status: "made" })}>
            {asked ? "Made" : "I made it"}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void run({ type: "pipeline.introMark", id: intro.id, status: "declined" })}>
            {asked ? "Declined" : "Can't help"}
          </button>
        </span>
      )}
    </p>
  );
}
