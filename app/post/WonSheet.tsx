"use client";

/**
 * After Merlin sees a deal won (a signed proposal, or the member's own seat added there): the
 * terms, if the member wants to give them (rate hourly or monthly, hours a week, start month,
 * expected length, and "Did this come through Merlin?", checked for a deal that began with a move,
 * a Crystal Ball company or an intro), then "Add it as your seat": the usual add-seat form, filled
 * in from the terms, which earns credits by its own rules. The seat it becomes is confirmed by the
 * win. All of it is optional and the member's alone; the admin sees sums and counts only.
 */
import { formerLine } from "@/lib/formerName";
import { localDay } from "@/lib/localDay";
import { useState } from "react";
import type { PipelineRec } from "@/lib/pipeline";
import { CHANGED, dollarsIn, monthWords, monthlyValue, rateText, wonSeatFields } from "@/lib/pipeline";
import { useToast } from "../ui/shared";
import { Sheet, useUi } from "./ui";
import { dollarsFor } from "@/lib/priceTyped";
import { dealNow, loadPipeline, pipelineAct, usePipeline } from "./pipelineStore";
import { ClientPicks } from "./ClientPicks";
import "./pipeline.css";

export function WonSheet({ rec, onClose, shuts }: { rec: PipelineRec; onClose: () => void; /** The new Pipeline: once the terms are saved, the sheet has done its work. */ shuts?: boolean }) {
  const ui = useUi();
  const toast = useToast();
  const w = rec.won;
  // One price for the whole project: only a page that knows it (the new Pipeline), or terms that say so already.
  const hasOnce = !!shuts || !!w?.project || !!rec.once;
  const [pricing, setPricing] = useState<"monthly" | "hourly" | "once">(w ? (w.project ? "once" : w.pricing) : rec.once ? "once" : "monthly");
  const once = pricing === "once";
  // The terms this sheet knows of: its own once they are saved, and the ones it was told of when a save was refused.
  const [seen, setSeen] = useState(w?.at ?? null);
  // What the deal has (its monthly value, and on the new Pipeline when work starts and for how long) is there to start from: never a placeholder.
  const [rate, setRate] = useState(w ? rateText(w.rate) : rec.once || rec.value ? String(rec.once ?? rec.value) : "");
  const [hours, setHours] = useState(w?.hours ? String(w.hours) : "");
  const [start, setStart] = useState(w?.start ?? rec.start ?? localDay().slice(0, 7));
  const [months, setMonths] = useState(String((w ? w.months : rec.months) ?? ""));
  const [merlin, setMerlin] = useState(w ? w.merlin : rec.merlinDefault);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(!!w);
  // As the server reads it: "9.5k" is $9,500 here too.
  const num = dollarsIn;
  // With the new Pipeline on, a price is read as Money reads it.
  const shared = !!usePipeline(false).view?.pipe2 || !!shuts;
  const pay = shared ? dollarsFor(rate, once ? "once" : pricing === "hourly" ? "hour" : "month") : num(rate);
  const value = rate && !once ? monthlyValue({ pricing, rate: pay || 0, hours: hours ? num(hours) : null }) : 0;
  const save = async () => {
    if (busy) return false;
    setBusy(true);
    setErr(null);
    const r = await pipelineAct({ type: "pipeline.won", id: rec.id, pricing, rate, hours: once ? null : hours || null, start: start || null, months: once ? null : months || null, merlin, seen });
    const moved = !r.ok && r.message === CHANGED;
    if (moved) await loadPipeline(true);
    if (r.ok || moved) setSeen(dealNow(rec.id)?.won?.at ?? null);
    setBusy(false);
    if (!r.ok) return setErr(r.message), false;
    setSaved(true);
    toast(r.message);
    return true;
  };
  const addSeat = async () => {
    if (rate && !(await save())) return;
    const fields = wonSeatFields({ pricing: once ? "monthly" : pricing, rate: pay || 0, hours: hours && !once ? num(hours) : null, start: start || null, ...(once ? { project: true as const } : {}) }, ui.me.function ?? null, Date.now());
    if (!rate) (delete fields.rate, delete fields.pricing);
    onClose();
    ui.openAdd({ companyId: rec.company, mine: true, seat: fields, won: rec.id });
  };
  return (
    <Sheet
      title={`You won ${rec.name ?? "it"}`}
      onClose={onClose}
      dialog
      className="pl-won-sheet"
      footer={
        <div className="pl-won-foot">
          {!rec.seat && (
            <button type="button" className="btn btn-volt" disabled={busy} onClick={() => void addSeat()}>
              Add it as your seat
            </button>
          )}
          <button type="button" className={`btn${rec.seat ? " btn-volt" : ""}`} disabled={busy || !rate} aria-busy={busy} onClick={() => void save().then((ok) => ok && (rec.seat || shuts) && onClose())}>
            {saved ? "Save the terms" : "Save the terms only"}
          </button>
        </div>
      }
    >
      <div className="pl-won">
        <p className="pl-won-lead">{rec.how ? `${rec.how}.` : "Merlin saw it won."} Only you see the terms. They count in Merlin's totals without your name.</p>
        <fieldset className="pl-won-row">
          <legend className="mn-k">Rate</legend>
          <div className="pl-seg" role="radiogroup" aria-label="Rate">
            {(hasOnce ? (["monthly", "hourly", "once"] as const) : (["monthly", "hourly"] as const)).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={pricing === p} className={`chip${pricing === p ? " chip-on" : ""}`} onClick={() => setPricing(p)}>
                {p === "monthly" ? "Monthly" : p === "hourly" ? "Hourly" : "Once"}
              </button>
            ))}
          </div>
          <label className="pl-won-f">
            <span>{once ? "Dollars for the project" : pricing === "monthly" ? "Dollars a month" : "Dollars an hour"}</span>
            <input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
        </fieldset>
        <div className="pl-won-grid">
          {!once && (
            <label className="pl-won-f">
              <span>Hours a week</span>
              <input className="input" inputMode="numeric" value={hours} placeholder="15" onChange={(e) => setHours(e.target.value)} />
            </label>
          )}
          <label className="pl-won-f">
            <span>Start month</span>
            <input className="input" type="month" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          {!once && (
            <label className="pl-won-f">
              <span>Expected length, months</span>
              <input className="input" inputMode="numeric" value={months} placeholder="6" onChange={(e) => setMonths(e.target.value)} />
            </label>
          )}
        </div>
        <label className="pl-won-check">
          <input type="checkbox" checked={merlin} onChange={(e) => setMerlin(e.target.checked)} />
          <span>Did this come through Merlin?</span>
        </label>
        {rec.intro && <p className="pl-won-intro">Through {rec.intro.by}&apos;s intro.</p>}
        {rec.lead && <p className="pl-won-intro">{formerLine(`Referred to you by ${rec.lead.by}.`)} They get credit for the win too.</p>}
        {rec.team && <p className="pl-won-intro">Won with {rec.team.with}, your teammate here.</p>}
        {value > 0 && <p className="pl-won-v num">About {monthWords(value)}{months ? `, ${monthWords(value * num(months)).replace(" a month", "")} in all` : ""}.</p>}
        {err && (
          <p className="mn-warn" role="alert">
            {err}
          </p>
        )}
        <ClientPicks companyId={rec.company} name={rec.name ?? null} />
        {rec.seat && <p className="pl-won-seat">Your seat here is confirmed by this win.</p>}
      </div>
    </Sheet>
  );
}
