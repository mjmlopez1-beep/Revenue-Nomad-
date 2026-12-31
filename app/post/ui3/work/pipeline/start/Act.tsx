"use client";

/**
 * The one thing the member has not done yet, as a designed card in its own place (RN_PIPE_START, lib/pipeStart.ts): the note to their
 * first target, the first follow-up, getting ready for a call, checking in on a proposal, and Money's own. It goes once that is done
 * or put away, and never comes back.
 */
import type { ReactNode } from "react";
import { callOf, dayNear, timeWords } from "@/lib/dealNext";
import { firstOrFormer } from "@/lib/formerName";
import type { BegunKey, DealAct, StartView } from "@/lib/pipeStart";
import { useToast } from "../../../../../ui/shared";
import { useDay } from "../../../homeDayStore";
import { WIc } from "../../icons";
import { nameOf, useHost } from "../new/host";
import { PIC_OF, Pic } from "./art";
import { pass } from "./begin";
import "./start.css";

export function StartAct({ k, h, button, onGo, pic, children }: { k: BegunKey; h: string | null; button: string; onGo: () => void; pic?: ReactNode; children?: ReactNode }) {
  const toast = useToast();
  const away = async () => {
    const r = await pass(k);
    if (!r.ok) toast(r.message || "That didn't save. Try again.", true);
  };
  return (
    <section className={`ps-act ${k}`} data-start-act={k} aria-busy={h === null || undefined}>
      <button type="button" className="ps-x" aria-label={h ? `Not now: ${h}` : "Not now"} title="Not now" onClick={() => void away()} data-start-away>
        <WIc n="x" />
      </button>
      <span className="ps-act-p">{pic ?? <Pic k={PIC_OF[k as DealAct]} s={86} />}</span>
      {h === null ? (
        <span className="ps-act-w" aria-hidden="true">
          <i />
          <i />
        </span>
      ) : (
        <h2>{h}</h2>
      )}
      {children}
      <button type="button" className="ps-act-b" onClick={onGo} disabled={h === null} data-start-go>
        {button}
      </button>
    </section>
  );
}

const first = (n: string | null) => (n ? firstOrFormer(n, n) : null);

export function DealStart({ act }: { act: NonNullable<StartView["act"]> }) {
  const h = useHost();
  const { day, failed } = useDay(act.key === "note");
  if (act.key === "first") return <StartAct k="first" h="Which company do you want to work with?" button="Add a deal" onGo={h.add} />;
  const r = act.id ? h.deal(act.id) : undefined;
  if (!r) return null;
  const co = nameOf(r);
  const who = first(r.to.name);
  const { today } = h.x;
  switch (act.key) {
    case "note": {
      // Named only when the note is written: until the day has this deal, whether there is one is not known.
      const known = failed || day?.targets.some((t) => t.entry === r.id);
      const note = day?.note?.entry === r.id ? day.note : null;
      return <StartAct k="note" h={!known ? null : note ? `Your note to ${first(note.to)} is ready.` : `Write your first note to ${co}.`} button={note || !known ? "Read the note" : "Write a note"} onGo={() => h.tap("first", r)} />;
    }
    case "follow":
      return <StartAct k="follow" h={`Follow up with ${who ?? co} today.`} button="Write a note" onGo={() => h.write(r)} />;
    case "call": {
      const c = callOf(r, today, h.x.min);
      const when = c ? `${dayNear(c.day, today)}${c.time ? ` at ${timeWords(c.time)}` : ""}` : null;
      return (
        <StartAct
          k="call"
          h={`Your call with ${who ?? co} is ${when ?? "coming up"}.`}
          button="Get ready"
          onGo={() => {
            void pass("call");
            h.tap("open", r);
          }}
        />
      );
    }
    case "proposal":
      return <StartAct k="proposal" h={`Check in on your proposal to ${co}.`} button="Write a note" onGo={() => h.write(r)} />;
  }
}
