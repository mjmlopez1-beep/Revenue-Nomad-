"use client";

/**
 * "Call booked already" on Home's "Your first reply" (app/post/ui3/FirstReply.tsx) while the new Pipeline is on: the day of the
 * call first, asked as Pipeline's own page asks it (Ask.tsx MeetPage). One tap then saves that the call is booked and when it
 * is, and one Undo takes back both. Closed without an answer, nothing is saved and Home's card is as it was.
 */
import { useState } from "react";
import { callDays } from "@/lib/pipeToday";
import { cleanAhead, type PipelineRec } from "@/lib/pipeline";
import { localDay } from "@/lib/localDay";
import { Days, dayOn } from "./Ask";
import { firstOf, nameOf } from "./host";
import { Big, Bottom, Say } from "./kit";

export interface PlanMeet {
  day: string;
  time: string | null;
}
export function PlanCall({ r, busy, onClose, onSave }: { r: PipelineRec; busy: boolean; onClose: () => void; /** null: "Skip for now", the call is booked and its day is not known. */ onSave: (meet: PlanMeet | null) => void }) {
  const [today] = useState(() => localDay());
  const days = callDays(today);
  const [on, setOn] = useState<string | null>(null);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const at = dayOn(days, on, day);
  const pick = (set: () => void) => (set(), setSaid(null));
  const save = () => {
    // A day typed by hand can be one that is over: said here, before anything is sent.
    const ok = at ? cleanAhead(at, today) : null;
    if (typeof ok !== "string") return setSaid(ok?.error ?? "Pick the day of the call.");
    onSave({ day: ok, time: time || null });
  };
  return (
    <div className="pn">
      <Bottom title={`When is the call with ${firstOf(r) ?? nameOf(r)}?`} onClose={onClose}>
        <Days label="The day of the call" choices={days} on={on} set={(k) => pick(() => setOn(k))} day={day} setDay={(d) => pick(() => setDay(d))} from={today} today={today} />
        <label className="pn-lb">
          <span>What time? You can leave this empty.</span>
          <input className="pn-in" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <Say>{said}</Say>
        <Big busy={busy} onClick={save}>
          Set the call
        </Big>
        <Big soft busy={busy} onClick={() => onSave(null)}>
          Skip for now
        </Big>
      </Bottom>
    </div>
  );
}
