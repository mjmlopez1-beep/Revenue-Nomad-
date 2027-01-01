"use client";

/**
 * The fees in short (read only), who signs and the client's site. The fees are edited in one place,
 * the pricing block (app/post/proposals3/quote), so plans, sections, discounts and quantity are never bypassed.
 */
import { useEffect, useRef, useState } from "react";
import type { View3, Patch3 } from "@/lib/proposals/p3/server";
import { moneyProblems, scheduleLines, type Money } from "@/lib/proposals/p3/money";

/** The fees as the client will read them, one line each, per option when there are several. Read only: the fees are edited in the pricing block itself. */
export function FeeSummary({ money }: { money: Money }) {
  const many = !!money.options && money.options.length > 1;
  return (
    <ul className="p3-sum" aria-label="What the client will see">
      {many
        ? money.options!.flatMap((o) => [<li key={o.id} className="big">{o.name}</li>, ...scheduleLines(money, { optionId: o.id, on: [] }).map((l) => <li key={o.id + l}>{l}</li>)])
        : scheduleLines(money).map((l) => <li key={l} className={/^(Due at signing|Total scheduled)/.test(l) ? "big" : ""}>{l}</li>)}
      {moneyProblems(money).map((l) => <li key={l} className="warn">{l}</li>)}
    </ul>
  );
}

/** Said when the signer's panel closes with what was typed still unsaved (it saves by itself as focus leaves it). */
export const SIGNER_UNSAVED = "Save the signer before you go.";
export function SignerForm({ v, locked, onSave }: { v: View3; locked: boolean; onSave: (p: Patch3) => void }) {
  const s = v.proposal.signer;
  const [name, setName] = useState(s?.name ?? "");
  const [email, setEmail] = useState(s?.email ?? "");
  const [title, setTitle] = useState(s?.title ?? "");
  const [start, setStart] = useState(v.p3.start ?? "");
  const [days, setDays] = useState(v.p3.daysAWeek ?? "");
  /** What was last saved, so leaving the panel saves only a change, once. */
  const saved = useRef(JSON.stringify([s?.name ?? "", s?.email ?? "", s?.title ?? "", v.p3.start ?? "", v.p3.daysAWeek ?? ""]));
  const now = JSON.stringify([name, email, title, start, days]);
  const dirty = !locked && now !== saved.current;
  const save = () => {
    if (!dirty) return;
    saved.current = now;
    onSave({ signer: { name, email, title }, start, daysAWeek: days });
  };
  // The panel closed some other way (Escape, another panel) with a change typed: saved as it goes.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => () => saveRef.current(), []);
  // Leaving the page with the signer unsaved: the browser asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = SIGNER_UNSAVED;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return (
    <div
      className="p3-form"
      onBlur={(e) => {
        // Focus left the signer's fields (another part of the page, the panel's close): what was typed is saved.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) save();
      }}
    >
      <label>Signer's name <input className="p3-input" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} /></label>
      <label>Signer's email <input className="p3-input" type="email" value={email} disabled={locked} onChange={(e) => setEmail(e.target.value)} placeholder="to confirm" /></label>
      <label>Their title <input className="p3-input" value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Start date <input className="p3-input" value={start} disabled={locked} onChange={(e) => setStart(e.target.value)} placeholder="to confirm" /></label>
      <label>Time <input className="p3-input" value={days} disabled={locked} onChange={(e) => setDays(e.target.value)} placeholder="2.5 days a week" /></label>
      {locked ? null : (
        <>
          {dirty ? <p className="p3-note" role="status">Saves when you leave these fields.</p> : null}
          <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={save} disabled={!dirty}>Save</button>
        </>
      )}
    </div>
  );
}
export function SiteForm({ site, onSave }: { site: string; onSave: (s: string) => void }) {
  const [s, setS] = useState(site);
  return (
    <div className="p3-site"><input className="p3-input" value={s} onChange={(e) => setS(e.target.value)} placeholder="their-site.com" aria-label="The client's website" /><button type="button" className="p3-mini" disabled={!s.trim()} onClick={() => onSave(s)}>Read their look</button></div>
  );
}
