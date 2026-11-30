"use client";

/**
 * The fee rows, who signs and the client's site: the forms as they were, moved here unchanged.
 * The pricing block itself is being rebuilt elsewhere (app/post/proposals3/quote); nothing here is restyled.
 */
import { useEffect, useState } from "react";
import type { View3, Patch3 } from "@/lib/proposals/p3/server";
import { moneyProblems, scheduleLines, type Money, type MoneyRow } from "@/lib/proposals/p3/money";

const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function MoneyEditor({ money, locked, onSave }: { money: Money; locked: boolean; onSave: (m: Money) => void }) {
  const [m, setM] = useState(money);
  useEffect(() => setM(money), [money]);
  const dirty = JSON.stringify(m) !== JSON.stringify(money);
  const set = (i: number, patch: Partial<MoneyRow>) => setM({ ...m, rows: m.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const num = (v: string) => (v.replace(/[^\d]/g, "") ? Number(v.replace(/[^\d]/g, "")) : null);
  return (
    <div className="p3-money">
      <div className="p3-rows">
        {m.rows.map((r, i) => (
          <div key={r.id} className={`p3-row${r.amount ? "" : " open"}`}>
            <input className="p3-input" value={r.label} disabled={locked} aria-label="Fee name" onChange={(e) => set(i, { label: e.target.value })} />
            <input className="p3-input p3-amt" value={r.amount ? $(r.amount) : ""} disabled={locked} inputMode="numeric" aria-label={`${r.label} amount`} placeholder="to confirm" onChange={(e) => set(i, { amount: num(e.target.value) })} />
            <select className="p3-input" value={r.credit ? "credit" : r.cadence} disabled={locked} aria-label="How it is billed" onChange={(e) => set(i, e.target.value === "credit" ? { cadence: "one-time", credit: true } : { cadence: e.target.value as MoneyRow["cadence"], credit: undefined })}>
              <option value="monthly">a month</option>
              <option value="one-time">once</option>
              <option value="credit">deposit, credited</option>
            </select>
            {m.options && m.options.length > 1 ? (
              <select className="p3-input" value={r.option ?? ""} disabled={locked} aria-label="Which option it belongs to" onChange={(e) => set(i, { option: e.target.value || undefined })}>
                <option value="">every option</option>
                {m.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            ) : null}
            {r.cadence === "monthly" ? (
              <span className="p3-span">
                months <input className="p3-input" value={r.fromMonth ?? ""} disabled={locked} placeholder="1" inputMode="numeric" aria-label="From month" onChange={(e) => set(i, { fromMonth: num(e.target.value) ?? undefined })} /> to <input className="p3-input" value={r.toMonth ?? ""} disabled={locked} placeholder="end" inputMode="numeric" aria-label="To month" onChange={(e) => set(i, { toMonth: num(e.target.value) ?? undefined })} />
              </span>
            ) : <span className="p3-span" />}
            <label className="p3-opt"><input type="checkbox" checked={!!r.optional} disabled={locked} onChange={(e) => set(i, { optional: e.target.checked || undefined, defaultOn: false })} /> add-on</label>
            <i className={`m-chip ${r.source === "to confirm" || !r.amount ? "gold" : r.source === "member" ? "" : "forest"}`}>{!r.amount ? "to confirm" : r.source === "member" ? "you typed" : r.source}</i>
            {locked ? null : <button type="button" className="p3-x" aria-label={`Remove ${r.label}`} onClick={() => setM({ ...m, rows: m.rows.filter((_, j) => j !== i) })}>×</button>}
          </div>
        ))}
      </div>
      {locked ? null : <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => setM({ ...m, rows: [...m.rows, { id: `n${Date.now().toString(36)}`, label: "New fee", amount: null, cadence: "monthly", source: "to confirm" }] })}>Add a fee row</button>}
      <div className="p3-terms">
        <label>Initial term, months <input className="p3-input" value={m.termMonths ?? ""} disabled={locked} inputMode="numeric" placeholder="to confirm" onChange={(e) => setM({ ...m, termMonths: num(e.target.value) })} /></label>
        <label>Notice, days <input className="p3-input" value={m.noticeDays ?? ""} disabled={locked} inputMode="numeric" onChange={(e) => setM({ ...m, noticeDays: num(e.target.value) })} /></label>
      </div>
      <ul className="p3-sum" aria-label="What the client will see">
        {m.options && m.options.length > 1
          ? m.options.flatMap((o) => [<li key={o.id} className="big">{o.name}</li>, ...scheduleLines(m, { optionId: o.id, on: [] }).map((l) => <li key={o.id + l}>{l}</li>)])
          : scheduleLines(m).map((l) => <li key={l} className={/^(Due at signing|Total scheduled)/.test(l) ? "big" : ""}>{l}</li>)}
        {moneyProblems(m).map((l) => <li key={l} className="warn">{l}</li>)}
      </ul>
      <p className="p3-note">Merlin never does these sums with AI. The rows are added up by code, and the client sees every line before accepting.</p>
      {dirty && !locked ? <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={() => onSave(m)}>Save the fees</button> : null}
    </div>
  );
}

export function SignerForm({ v, locked, onSave }: { v: View3; locked: boolean; onSave: (p: Patch3) => void }) {
  const s = v.proposal.signer;
  const [name, setName] = useState(s?.name ?? "");
  const [email, setEmail] = useState(s?.email ?? "");
  const [title, setTitle] = useState(s?.title ?? "");
  const [start, setStart] = useState(v.p3.start ?? "");
  const [days, setDays] = useState(v.p3.daysAWeek ?? "");
  return (
    <div className="p3-form">
      <label>Signer's name <input className="p3-input" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} /></label>
      <label>Signer's email <input className="p3-input" type="email" value={email} disabled={locked} onChange={(e) => setEmail(e.target.value)} placeholder="to confirm" /></label>
      <label>Their title <input className="p3-input" value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Start date <input className="p3-input" value={start} disabled={locked} onChange={(e) => setStart(e.target.value)} placeholder="to confirm" /></label>
      <label>Time <input className="p3-input" value={days} disabled={locked} onChange={(e) => setDays(e.target.value)} placeholder="2.5 days a week" /></label>
      {locked ? null : <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => onSave({ signer: { name, email, title }, start, daysAWeek: days })}>Save</button>}
    </div>
  );
}
export function SiteForm({ site, onSave }: { site: string; onSave: (s: string) => void }) {
  const [s, setS] = useState(site);
  return (
    <div className="p3-site"><input className="p3-input" value={s} onChange={(e) => setS(e.target.value)} placeholder="their-site.com" aria-label="The client's website" /><button type="button" className="p3-mini" disabled={!s.trim()} onClick={() => onSave(s)}>Read their look</button></div>
  );
}
