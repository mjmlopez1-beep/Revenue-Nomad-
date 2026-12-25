"use client";

/**
 * The quote (RN_PROPOSALS3): the pricing block of a proposal, in the editor and on the client's page.
 *
 *   QuoteBlock  the member's editor: billing tabs, plan cards (one to three, one Recommended, ticks
 *               under each), a Price properties popover on any price, table sections edited in
 *               place (Description / Item / Quantity / Price), optional sections and optional rows,
 *               discounts, and the Total widget. Every row and section can be deleted. Each row
 *               shows where its figure came from ("from the call at 12:31", "to confirm"): that is
 *               the member's alone and is never drawn by QuoteView.
 *   QuoteView   the client's: the same block, read only, with the plan picker, Select on an
 *               optional section and a tick on an optional row.
 *
 * No sum is done here. Every figure comes from lib/proposals/p3/money.ts, the same code the server
 * uses. The term (months, notice) is the engagement's, shown and edited in the Total widget: it is
 * never a quantity, so a monthly fee is never multiplied into a headline number.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLayer } from "../../../ui/layer";
import { CADENCES, PER, QTY_NOTE, QUOTE_COLUMNS, TERMINATION, headline, money$, periodWords, rowPrice, sectionsOf, subtotalWords, totals, type Cadence, type Discount, type Money, type MoneyPick, type MoneyRow, type MoneySection, type QuoteColumn } from "@/lib/proposals/p3/money";
import "./quote.css";

const FREQ: Record<Cadence, string> = { "one-time": "One-time", monthly: "Monthly", quarterly: "Quarterly", annually: "Annually" };
const SLASH: Record<Cadence, string> = { "one-time": "", monthly: " / month", quarterly: " / quarter", annually: " / year" };
const COL: Record<QuoteColumn, string> = { item: "Item", qty: "Quantity", price: "Price" };
const span = (a: number, b: number) => (a === b ? `Month ${a}` : `Months ${a} to ${b}`);
/** The months a row bills. With no term set, a fee that starts later has no last month: "From month 4". */
const rowSpan = (r: Pick<MoneyRow, "fromMonth" | "toMonth">, term: number | null | undefined) => (!r.toMonth && !term && (r.fromMonth ?? 1) > 1 ? `From month ${r.fromMonth}` : span(r.fromMonth ?? 1, r.toMonth ?? term ?? r.fromMonth ?? 1));
const num = (s: string) => {
  const n = Number(s.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};
const rid = (p: string) => `${p}${Math.random().toString(36).slice(2, 8)}`;
const many = (m: Money) => !!m.options && m.options.length > 1;
const inPlan = (m: Money, r: MoneyRow, optionId: string | null) => !r.option || !many(m) || r.option === optionId;
/** Where a figure came from, in the member's words. */
export const sourceSay = (src: string) => (src === "to confirm" || !src ? "to confirm" : src === "member" ? "typed by you" : /^call\s+\d/.test(src) ? `from the call at ${src.slice(5)}` : src === "call" ? "from the call" : src);

interface Plan {
  id: string | null;
  name: string;
  features: string[];
  recommended: boolean;
  about?: string;
}
const plansOf = (m: Money, role: string): Plan[] => (many(m) ? m.options!.map((o) => ({ id: o.id, name: o.name, features: o.features ?? [], recommended: !!o.recommended, about: o.about })) : [{ id: null, name: m.plan?.name || role || "Engagement", features: m.plan?.features ?? [], recommended: false }]);
const tabOf = (m: Money, id: string | null, on: string[]): "recurring" | "once" => (headline(m, { optionId: id, on }).cadence === "one-time" ? "once" : "recurring");
const tabName = (m: Money, t: "recurring" | "once", plans: Plan[], on: string[]) => m.tabNames?.[t] ?? (t === "once" ? "One-time" : FREQ[headline(m, { optionId: plans.find((p) => tabOf(m, p.id, on) === "recurring")?.id ?? null, on }).cadence]);

const Tick = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
    <path d="M3 8.5l3.2 3L13 4.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Chevron = ({ up }: { up?: boolean }) => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden style={up ? { transform: "rotate(180deg)" } : undefined}>
    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Pencil = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
    <path d="M11.2 2.3l2.5 2.5L5.6 12.9l-3.1.6.6-3.1z" fill="currentColor" />
  </svg>
);
const Bin = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="q-toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden />
    </label>
  );
}

/* ---------- the Total widget ---------- */

export interface TotalEdit {
  onTerm: (termMonths: number | null, noticeDays: number | null) => void;
  onDiscount: (d: Discount | null) => void;
}
/** Every fee before accepting: each period, quarterly and yearly fees, one-time fees, credits, discounts, the term, what is due at signing, and the total scheduled fees. */
export function TotalWidget({ m, pick, compact, edit }: { m: Money; pick: MoneyPick; compact?: boolean; edit?: TotalEdit }) {
  const t = totals(m, pick);
  const whole = !t.after.length && t.periods.length === 1 && t.periods[0].from === 1 && (!t.termMonths || t.periods[0].to === t.termMonths);
  const said = periodWords(m, t, pick);
  const [disc, setDisc] = useState(false);
  return (
    <dl className={`q-total${compact ? " q-total-s" : ""}`}>
      {t.periods.map((p, i) => (
        <div key={p.from}>
          <dt>{whole ? "Recurring" : said[i]}</dt>
          <dd>{money$(p.amount)} / month</dd>
        </div>
      ))}
      {t.after.map((p) => (
        <div key={`after${p.from}`}>
          <dt>From month {p.from}</dt>
          <dd>{money$(p.amount)} / month</dd>
        </div>
      ))}
      {t.every.map((e) => (
        <div key={e.cadence}>
          <dt>{FREQ[e.cadence]}</dt>
          <dd>
            {money$(e.amount)}
            {SLASH[e.cadence]}
          </dd>
        </div>
      ))}
      {t.once.map((o, i) => (
        <div key={`${o.label}${i}`}>
          <dt>{o.label}</dt>
          <dd>{money$(o.amount)} one-time</dd>
        </div>
      ))}
      {t.credits.map((o, i) => (
        <div key={`${o.label}${i}`}>
          <dt>{o.label}</dt>
          <dd>
            {money$(o.amount)} <small>paid at signing, credited against your first invoices. Not charged twice.</small>
          </dd>
        </div>
      ))}
      {t.discounts.map((d, i) => (
        <div key={`${d.label}${i}`}>
          <dt>{d.label}</dt>
          <dd>{money$(d.amount)} off, once</dd>
        </div>
      ))}
      {m.discount?.kind === "percent" ? (
        <div>
          <dt>Discount</dt>
          <dd>{m.discount.value}% off every fee, included above</dd>
        </div>
      ) : null}
      {edit ? (
        <div className="q-term">
          <dt>Engagement term</dt>
          <dd>
            <input aria-label="Term in months" inputMode="numeric" key={`t${m.termMonths}`} defaultValue={m.termMonths ?? ""} placeholder="?" onBlur={(e) => num(e.target.value) !== m.termMonths && edit.onTerm(num(e.target.value), m.noticeDays)} /> months, notice{" "}
            <input aria-label="Notice in days" inputMode="numeric" key={`n${m.noticeDays}`} defaultValue={m.noticeDays ?? ""} placeholder="?" onBlur={(e) => num(e.target.value) !== m.noticeDays && edit.onTerm(m.termMonths, num(e.target.value))} /> days
          </dd>
        </div>
      ) : t.termMonths ? (
        <div>
          <dt>Engagement term</dt>
          <dd>
            {t.termMonths} {t.termMonths === 1 ? "month" : "months"}
            {m.noticeDays ? `, then ${m.noticeDays} days' notice` : ""}
          </dd>
        </div>
      ) : null}
      <div className="q-due">
        <dt>Due at signing</dt>
        <dd>{money$(t.dueAtSigning)}</dd>
      </div>
      {t.termTotal !== null ? (
        <div className="q-sum">
          <dt>Total scheduled fees for the term</dt>
          <dd>
            {money$(t.termTotal)} <small>{TERMINATION}</small>
          </dd>
        </div>
      ) : edit ? (
        <div className="q-sum">
          <dt>Total scheduled fees for the term</dt>
          <dd>
            <small>Set the term above. Merlin never guesses it.</small>
          </dd>
        </div>
      ) : null}
      {edit ? (
        <div className="q-foot">
          {disc || m.discount ? <DiscountField d={m.discount} label="Discount on the total" onChange={(d) => (edit.onDiscount(d), setDisc(!!d))} /> : <button type="button" className="q-link" onClick={() => setDisc(true)}>+ Discount on the total</button>}
        </div>
      ) : null}
    </dl>
  );
}

function DiscountField({ d, label, onChange, once }: { d?: Discount; label: string; onChange: (d: Discount | null) => void; once?: boolean }) {
  const [kind, setKind] = useState<Discount["kind"]>(d?.kind ?? "percent");
  return (
    <div className="q-field q-disc">
      <label>{label}</label>
      <span>
        <select aria-label={`${label}: kind`} value={kind} onChange={(e) => (setKind(e.target.value as Discount["kind"]), d && onChange({ kind: e.target.value as Discount["kind"], value: d.value }))}>
          <option value="percent">% off</option>
          <option value="amount">{once === false ? "$ off each billing" : "$ off, once"}</option>
        </select>
        <input aria-label={`${label}: value`} inputMode="numeric" key={`${d?.value}`} defaultValue={d?.value ?? ""} placeholder="None" onBlur={(e) => (num(e.target.value) ?? 0) !== (d?.value ?? 0) && onChange(num(e.target.value) ? { kind, value: num(e.target.value)! } : null)} />
      </span>
    </div>
  );
}

/* ---------- plan cards ---------- */

function Features({ list, onChange }: { list: string[]; onChange?: (l: string[]) => void }) {
  if (!list.length && !onChange) return null;
  return (
    <ul className={`q-feats${onChange ? " q-feats-edit" : ""}`}>
      {list.map((f, i) => (
        <li key={`${f}${i}`}>
          <Tick />
          {onChange ? <input aria-label="Feature" size={Math.min(60, Math.max(22, f.length + 1))} defaultValue={f} onBlur={(e) => e.target.value.trim() !== f && onChange(list.map((x, j) => (j === i ? e.target.value.trim() : x)).filter(Boolean))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /> : <span>{f}</span>}
        </li>
      ))}
      {onChange && list.length < 8 ? (
        <li className="q-feat-add">
          <Tick />
          <input aria-label="Add a feature" size={22} placeholder="Add what is included" onBlur={(e) => e.target.value.trim() && (onChange([...list, e.target.value.trim()]), (e.target.value = ""))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </li>
      ) : null}
    </ul>
  );
}

/* ---------- the client's quote ---------- */

/** The quote as the client reads it. `schedule` puts the full fee schedule directly under the plan cards. */
export function QuoteView({ m, role, pick, onPick, locked }: { m: Money; role: string; pick: MoneyPick; onPick?: (p: MoneyPick) => void; locked?: boolean }) {
  const plans = plansOf(m, role);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const flip = (id: string) => onPick?.({ ...pick, on: pick.on.includes(id) ? pick.on.filter((x) => x !== id) : [...pick.on, id] });
  const tabs = (["recurring", "once"] as const).filter((t) => plans.some((p) => tabOf(m, p.id, pick.on) === t));
  const tab = tabOf(m, pick.optionId, pick.on);
  const hide = new Set(m.hide ?? []);
  const secs = sectionsOf(m)
    .map((s) => ({ ...s, rows: s.rows.filter((r) => typeof r.amount === "number" && r.amount > 0 && inPlan(m, r, pick.optionId)) }))
    // A plain Fees table that only repeats the plan card's one price is left out: the schedule under the card says it.
    .filter((s) => s.rows.length && (s.optional || s.rows.some((r) => r.optional) || s.rows.length > 1 || s.rows.some((r) => r.qty || r.discount) || !!s.discount));
  return (
    <div className="q">
      <div className="q-tabs" role="tablist" aria-label="Billing">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} disabled={locked || tabs.length < 2} onClick={() => onPick?.({ ...pick, optionId: plans.find((p) => tabOf(m, p.id, pick.on) === t)?.id ?? null })}>
            {tabName(m, t, plans, pick.on)}
          </button>
        ))}
      </div>
      <div className={`q-plans q-plans-${plans.filter((p) => tabOf(m, p.id, pick.on) === tab).length}`} role={plans.length > 1 ? "radiogroup" : undefined} aria-label="Plans">
        {plans
          .filter((p) => tabOf(m, p.id, pick.on) === tab)
          .map((p) => {
            const h = headline(m, { optionId: p.id, on: pick.on });
            const on = plans.length > 1 && pick.optionId === p.id;
            const card = (
              <>
                {p.recommended ? <span className="q-rec">Recommended</span> : null}
                <span className="q-plan-name">{p.name}</span>
                <span className="q-price">{money$(h.amount)}</span>
                <span className="q-per">{h.per}</span>
                {m.termMonths ? <span className="q-plan-term">{m.termMonths} month term</span> : null}
              </>
            );
            return (
              <div key={p.id ?? "one"} className="q-plan-col" {...(plans.length > 1 && p.id ? { "data-option": p.id, "data-option-title": p.name.slice(0, 60) } : {})}>
                {plans.length > 1 ? (
                  <button type="button" role="radio" aria-checked={on} disabled={locked} className={`q-plan${on ? " on" : ""}`} onClick={() => onPick?.({ ...pick, optionId: p.id })}>
                    {card}
                    <span className="q-chosen">{on ? "Selected" : "Select"}</span>
                  </button>
                ) : (
                  <div className="q-plan">{card}</div>
                )}
                {p.about ? <p className="q-about">{p.about}</p> : null}
                <Features list={p.features} />
              </div>
            );
          })}
      </div>
      <TotalWidget m={m} pick={pick} />
      {secs.map((s) => {
        const picked = !s.optional || pick.on.includes(s.id);
        const shut = open[s.id] === false;
        return (
          <section key={s.id} className={`q-sec${s.optional ? " q-opt" : ""}${picked && s.optional ? " on" : ""}`}>
            <header>
              <h3>{s.title}</h3>
              <button type="button" className="q-round" aria-label={shut ? `Show ${s.title}` : `Hide ${s.title}`} aria-expanded={!shut} onClick={() => setOpen({ ...open, [s.id]: shut })}>
                <Chevron up={!shut} />
              </button>
              {s.optional ? (
                <button type="button" className={`q-select${picked ? " on" : ""}`} aria-pressed={picked} disabled={locked} onClick={() => flip(s.id)}>
                  {picked ? (
                    <>
                      <Tick /> Selected
                    </>
                  ) : (
                    "Select"
                  )}
                </button>
              ) : null}
              <div className="q-sub">
                <span>{s.optional ? "Optional" : "Subtotal"}</span>
                <b>{subtotalWords(m, s.rows.filter((r) => !r.optional || pick.on.includes(r.id))) || money$(0)}</b>
              </div>
            </header>
            {shut ? null : (
              <div className="q-table" role="table">
                <div className="q-tr q-th" role="row">
                  <span role="columnheader">Description</span>
                  {QUOTE_COLUMNS.filter((c) => !hide.has(c)).map((c) => (
                    <span key={c} role="columnheader" className={`q-c-${c}`}>
                      {COL[c]}
                    </span>
                  ))}
                </div>
                {s.rows.map((r) => (
                  <div key={r.id} className="q-tr" role="row">
                    <span role="cell" className="q-desc">
                      {r.optional ? <input type="checkbox" aria-label={`Add ${r.label}`} checked={pick.on.includes(r.id)} disabled={locked} onChange={() => flip(r.id)} /> : null}
                      <span>
                        {r.label}
                        {r.fromMonth || r.toMonth ? <small>{rowSpan(r, m.termMonths)}</small> : null}
                        {r.credit ? <small>Paid at signing, credited against your first invoices</small> : null}
                        {r.discount ? <small>{r.discount.kind === "percent" ? `${r.discount.value}% off` : `${money$(r.discount.value)} off`}</small> : null}
                      </span>
                    </span>
                    {hide.has("item") ? null : <span role="cell" className="q-c-item">{money$(r.amount!)}</span>}
                    {hide.has("qty") ? null : <span role="cell" className="q-c-qty">{r.cadence === "one-time" ? r.qty ?? 1 : ""}</span>}
                    {hide.has("price") ? null : (
                      <span role="cell" className="q-c-price">
                        {money$(rowPrice(m, r))}
                        {SLASH[r.cadence]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* ---------- the member's editor ---------- */

function PricePop({ row, term, was, onDone, onClose }: { /** What their paper charges, in pounds, euros or francs. */ was?: string; row: MoneyRow; term: number | null; onDone: (p: Partial<MoneyRow>, termMonths?: number) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(row.amount ? String(row.amount) : "");
  const [qty, setQty] = useState(String(row.qty ?? 1));
  const [cad, setCad] = useState<Cadence>(row.cadence);
  const [from, setFrom] = useState(row.fromMonth ? String(row.fromMonth) : "");
  const [to, setTo] = useState(row.toMonth ? String(row.toMonth) : "");
  const [credit, setCredit] = useState(!!row.credit);
  const [disc, setDisc] = useState<Discount | null>(row.discount ?? null);
  const rec = cad !== "one-time";
  const q = num(qty) ?? 1;
  const done = (termMonths?: number) =>
    onDone({ amount: num(amount), cadence: cad, qty: rec || credit || q < 2 ? undefined : q, fromMonth: rec ? num(from) ?? undefined : undefined, toMonth: rec ? num(to) ?? undefined : undefined, credit: !rec && credit ? true : undefined, discount: disc ?? undefined }, termMonths);
  return (
    <div className="q-pop" role="dialog" aria-label="Price properties" onClick={(e) => e.stopPropagation()}>
      <b className="q-pop-h">Price properties</b>
      <div className="q-field">
        <label htmlFor="q-item">{was ? `Your price in dollars, it was ${was}` : "Item price"}</label>
        <input id="q-item" inputMode="numeric" autoFocus value={amount} placeholder="To confirm" onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div className="q-field">
        <label htmlFor="q-qty">Quantity</label>
        <input id="q-qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        {rec && q > 1 ? (
          <p className="q-warn" role="alert">
            {QTY_NOTE} This stays {num(amount) ? money$(num(amount)!) : "the fee"} {PER[cad]}.
            {term !== q ? (
              <button type="button" className="q-link" onClick={() => done(q)}>
                Make the term {q} months instead
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
      <hr />
      <b className="q-pop-h">Price options</b>
      <div className="q-field">
        <label htmlFor="q-freq">Billing frequency</label>
        <select id="q-freq" value={cad} onChange={(e) => setCad(e.target.value as Cadence)}>
          {CADENCES.map((c) => (
            <option key={c} value={c}>
              {FREQ[c]}
            </option>
          ))}
        </select>
      </div>
      {rec ? (
        <div className="q-field q-two">
          <label>Months it applies to (blank: the whole term)</label>
          <span>
            <input aria-label="From month" inputMode="numeric" placeholder="From" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input aria-label="To month" inputMode="numeric" placeholder="To" value={to} onChange={(e) => setTo(e.target.value)} />
          </span>
        </div>
      ) : (
        <label className="q-check">
          <input type="checkbox" checked={credit} onChange={(e) => setCredit(e.target.checked)} /> A deposit: paid at signing and credited, never charged twice
        </label>
      )}
      <DiscountField d={disc ?? undefined} label="Discount" once={false} onChange={setDisc} />
      <div className="q-pop-b">
        <button type="button" className="q-btn" onClick={() => done()}>
          Done
        </button>
        <button type="button" className="q-link" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function QuoteBlock({ money, role, locked, pick, asks, onPick, onSave }: { /** Rows that wait for an amount in dollars, with what the member's paper says in its own money. */ asks?: Record<string, string>; money: Money; role: string; locked: boolean; pick: MoneyPick; onPick: (p: MoneyPick) => void; onSave: (m: Money) => void }) {
  const [m, setM] = useState(money);
  useEffect(() => setM(money), [money]);
  const [pop, setPop] = useState<{ kind: "price" | "row" | "sec" | "plan" | "add" | "tab"; id: string } | null>(null);
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [tabPick, setTabPick] = useState<"recurring" | "once" | null>(null);
  // The open menu or popover, on the one overlay system: focus goes in, Escape closes it and goes no further, focus goes back to its button.
  const quoteRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLElement | null>(null);
  const popKey = pop ? `${pop.kind}:${pop.id}` : null;
  useLayoutEffect(() => {
    popRef.current = popKey ? (quoteRef.current?.querySelector<HTMLElement>(".q-pop, .q-menu") ?? null) : null;
  }, [popKey]);
  useLayer(popRef, { on: !!pop, id: popKey, onEscape: () => setPop(null), tab: "free" });
  if (locked) return <QuoteView m={m} role={role} pick={pick} onPick={onPick} />;

  /** The quote with its sections written down, so a row can be moved, a section renamed or deleted. */
  const mat = (x: Money): Money => (x.sections?.length ? x : { ...x, sections: sectionsOf(x).map((s) => ({ id: s.id, title: s.title })), rows: x.rows.map((r) => ({ ...r, section: r.optional ? "addons" : "fees" })) });
  const save = (next: Money) => (setM(next), onSave(next));
  const upRow = (id: string, p: Partial<MoneyRow>, more: Partial<Money> = {}) => save({ ...m, ...more, rows: m.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const upSec = (id: string, p: Partial<MoneySection>) => {
    const x = mat(m);
    save({ ...x, sections: x.sections!.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  };
  const upPlan = (id: string | null, p: { name?: string; features?: string[]; recommended?: boolean }) => (id ? save({ ...m, options: m.options!.map((o) => (o.id === id ? { ...o, ...p } : p.recommended ? { ...o, recommended: false } : o)) }) : save({ ...m, plan: { ...m.plan, ...(p.name !== undefined ? { name: p.name } : {}), ...(p.features ? { features: p.features } : {}) } }));
  const plans = plansOf(m, role);
  const tabs = (["recurring", "once"] as const).filter((t) => plans.some((p) => tabOf(m, p.id, pick.on) === t));
  const tab = tabPick && tabs.includes(tabPick) ? tabPick : tabOf(m, pick.optionId, pick.on);
  const secs = sectionsOf(m);
  const hide = new Set(m.hide ?? []);
  const mainRow = (id: string | null) => {
    const mine = m.rows.filter((r) => !r.optional && !r.credit && (many(m) ? r.option === id : true));
    return mine.find((r) => r.cadence !== "one-time") ?? mine[0] ?? null;
  };
  const addPlan = (cadence: Cadence) => {
    const x = mat(m);
    const first = x.sections![0].id;
    const nid = rid("p");
    const row = (option: string): MoneyRow => ({ id: rid("r"), label: "New plan", amount: null, cadence, source: "to confirm", option, section: first });
    if (many(x)) return save({ ...x, options: [...x.options!, { id: nid, name: "New plan" }], rows: [...x.rows, row(nid)] }), onPick({ ...pick, optionId: nid });
    const one = rid("p");
    const main = mainRow(null);
    save({ ...x, plan: undefined, options: [{ id: one, name: plans[0].name, ...(plans[0].features.length ? { features: plans[0].features } : {}) }, { id: nid, name: "New plan" }], rows: [...x.rows.map((r) => (r.id === main?.id ? { ...r, option: one } : r)), row(nid)] });
    onPick({ ...pick, optionId: nid });
  };
  const dropPlan = (id: string) => {
    const left = m.options!.filter((o) => o.id !== id);
    save({ ...m, options: left, rows: m.rows.filter((r) => r.option !== id), ...(left.length === 1 ? { plan: { name: left[0].name, ...(left[0].features ? { features: left[0].features } : {}) } } : {}) });
    onPick({ ...pick, optionId: left.length > 1 ? left[0].id : null });
  };
  const addRow = (sec: string) => {
    const x = mat(m);
    const s = x.sections?.find((q) => q.id === sec);
    const r: MoneyRow = { id: rid("r"), label: "New item", amount: null, cadence: "monthly", source: "to confirm", section: sec, ...(sec === "addons" && !s?.optional ? { optional: true, defaultOn: false } : {}) };
    save({ ...x, rows: [...x.rows, r] });
    setPop({ kind: "price", id: r.id });
  };
  const addSec = () => {
    const x = mat(m);
    save({ ...x, sections: [...x.sections!, { id: rid("s"), title: "New section" }] });
  };
  const dropSec = (id: string) => {
    const x = mat(m);
    save({ ...x, sections: x.sections!.filter((s) => s.id !== id), rows: x.rows.filter((r) => r.section !== id) });
    setPop(null);
  };
  const is = (kind: NonNullable<typeof pop>["kind"], id: string) => pop?.kind === kind && pop.id === id;
  const price = (r: MoneyRow) => (
    <PricePop
      row={r}
      term={m.termMonths}
      onClose={() => setPop(null)}
      onDone={(p, termMonths) => {
        const next = { ...r, ...p, source: p.amount !== r.amount ? (p.amount ? "member" : "to confirm") : r.source };
        const x = mat(m);
        save({ ...x, ...(termMonths ? { termMonths } : {}), rows: x.rows.map((q) => (q.id === r.id ? { ...next, section: q.section } : q)) });
        setPop(null);
      }}
    />
  );

  return (
    <div ref={quoteRef} className="q q-edit" onClick={() => pop && setPop(null)}>
      <div className="q-tabs" role="tablist" aria-label="Billing">
        {tabs.map((t) =>
          is("tab", t) ? (
            <input key={t} className="q-tab-in" aria-label="Tab name" autoFocus defaultValue={tabName(m, t, plans, pick.on)} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={(e) => (save({ ...m, tabNames: { ...m.tabNames, [t]: e.target.value.trim() } }), setPop(null))} />
          ) : (
            <span key={t} role="tab" aria-selected={tab === t} className={`q-tab${tab === t ? " on" : ""}`}>
              <button type="button" onClick={() => (setTabPick(t), tabOf(m, pick.optionId, pick.on) !== t && onPick({ ...pick, optionId: plans.find((p) => tabOf(m, p.id, pick.on) === t)?.id ?? null }))}>
                {tabName(m, t, plans, pick.on)}
              </button>
              <button type="button" className="q-round q-sm" aria-label={`Rename ${tabName(m, t, plans, pick.on)}`} onClick={(e) => (e.stopPropagation(), setPop({ kind: "tab", id: t }))}>
                <Pencil />
              </button>
            </span>
          ),
        )}
        {plans.length < 3 ? (
          <span className="q-anchor">
            <button type="button" className="q-round" aria-label="Add a plan" aria-expanded={is("add", "plan")} onClick={(e) => (e.stopPropagation(), setPop(is("add", "plan") ? null : { kind: "add", id: "plan" }))}>
              +
            </button>
            {is("add", "plan") ? (
              <div className="q-menu" role="menu" onClick={(e) => e.stopPropagation()}>
                <button type="button" role="menuitem" onClick={() => (addPlan("monthly"), setPop(null))}>Add a monthly plan</button>
                <button type="button" role="menuitem" onClick={() => (addPlan("one-time"), setPop(null))}>Add a one-time plan</button>
              </div>
            ) : null}
          </span>
        ) : null}
      </div>

      <div className={`q-plans q-plans-${plans.filter((p) => tabOf(m, p.id, pick.on) === tab).length}`}>
        {plans
          .filter((p) => tabOf(m, p.id, pick.on) === tab)
          .map((p) => {
            const h = headline(m, { optionId: p.id, on: pick.on });
            const r = mainRow(p.id);
            const key = p.id ?? "one";
            return (
              <div key={key} className="q-plan-col">
                <div className={`q-plan${many(m) && pick.optionId === p.id ? " on" : ""}`} onClick={() => many(m) && pick.optionId !== p.id && onPick({ ...pick, optionId: p.id })}>
                  {p.recommended ? <span className="q-rec">Recommended</span> : null}
                  <input className="q-plan-name" aria-label="Plan name" key={p.name} defaultValue={p.name} onClick={(e) => e.stopPropagation()} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.name && upPlan(p.id, { name: e.target.value.trim() })} />
                  <button type="button" className="q-price-b" aria-label={`Price of ${p.name}: ${r?.amount ? money$(h.amount) : "to confirm"}. Open price properties`} onClick={(e) => (e.stopPropagation(), r ? setPop({ kind: "price", id: `plan:${key}` }) : addRow(mat(m).sections![0].id))}>
                    <span className="q-price">{r?.amount || h.amount ? money$(h.amount) : "To confirm"}</span>
                    <span className="q-per">{h.per}</span>
                  </button>
                  <span className="q-plan-term">{m.termMonths ? `${m.termMonths} month term` : "Term to confirm"}</span>
                  {many(m) ? (
                    <span className="q-plan-tools" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="q-link" aria-pressed={p.recommended} onClick={() => upPlan(p.id, { recommended: !p.recommended })}>
                        {p.recommended ? "Recommended ✓" : "Mark recommended"}
                      </button>
                      <button type="button" className="q-round q-sm" aria-label={`Delete ${p.name}`} onClick={() => dropPlan(p.id!)}>
                        <Bin />
                      </button>
                    </span>
                  ) : null}
                  {r && is("price", `plan:${key}`) ? price(r) : null}
                </div>
                {r ? <p className={`q-src${r.source === "to confirm" || !r.amount ? " warn" : ""}`}>{r.amount || !asks?.[r.id] ? sourceSay(r.amount ? r.source : "to confirm") : `in dollars, it was ${asks[r.id]}`}</p> : null}
                <Features list={p.features} onChange={(features) => upPlan(p.id, { features })} />
              </div>
            );
          })}
      </div>

      {secs.map((s) => {
        const rows = s.rows.filter((r) => inPlan(m, r, pick.optionId));
        const picked = !s.optional || pick.on.includes(s.id);
        return (
          <section key={s.id} className={`q-sec${s.optional ? " q-opt" : ""}${picked && s.optional ? " on" : ""}`}>
            <header>
              <input className="q-sec-title" aria-label="Section title" key={s.title} defaultValue={s.title} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.title && upSec(s.id, { title: e.target.value.trim() })} />
              <button type="button" className="q-round" aria-label={shut[s.id] ? `Show ${s.title}` : `Hide ${s.title}`} aria-expanded={!shut[s.id]} onClick={() => setShut({ ...shut, [s.id]: !shut[s.id] })}>
                <Chevron up={!shut[s.id]} />
              </button>
              {s.optional ? (
                <button type="button" className={`q-select${picked ? " on" : ""}`} aria-pressed={picked} title="What the client taps. Try it: the total follows." onClick={() => onPick({ ...pick, on: picked ? pick.on.filter((x) => x !== s.id) : [...pick.on, s.id] })}>
                  {picked ? (
                    <>
                      <Tick /> Selected
                    </>
                  ) : (
                    "Select"
                  )}
                </button>
              ) : null}
              <div className="q-sub">
                <span>{s.optional ? "Optional" : "Subtotal"}</span>
                <b>{subtotalWords(m, rows.filter((r) => !r.optional || pick.on.includes(r.id))) || money$(0)}</b>
              </div>
              <span className="q-anchor q-sec-edit">
                <button type="button" className="q-round" aria-label={`${s.title} settings`} aria-expanded={is("sec", s.id)} onClick={(e) => (e.stopPropagation(), setPop(is("sec", s.id) ? null : { kind: "sec", id: s.id }))}>
                  <Pencil />
                </button>
                {is("sec", s.id) ? (
                  <div className="q-menu q-menu-wide" role="dialog" aria-label={`${s.title} settings`} onClick={(e) => e.stopPropagation()}>
                    <b className="q-pop-h">Selection</b>
                    <Toggle label="Optional section" on={!!s.optional} onChange={(v) => upSec(s.id, v ? { optional: true, defaultOn: false } : { optional: undefined, defaultOn: undefined })} />
                    {s.optional ? <Toggle label="Selected by default" on={!!s.defaultOn} onChange={(v) => upSec(s.id, { defaultOn: v })} /> : null}
                    <p className="q-hint">{s.optional ? (s.defaultOn ? "The client sees it selected and can turn it off." : "Off until the client selects it. It is in no total until then.") : "Always part of the fees."}</p>
                    <hr />
                    <DiscountField d={s.discount} label="Section discount" onChange={(d) => upSec(s.id, { discount: d ?? undefined })} />
                    <hr />
                    <b className="q-pop-h">Columns</b>
                    {QUOTE_COLUMNS.map((c) => (
                      <Toggle key={c} label={`Show ${COL[c]}`} on={!hide.has(c)} onChange={(v) => save({ ...m, hide: QUOTE_COLUMNS.filter((x) => (x === c ? !v : hide.has(x))) })} />
                    ))}
                    <hr />
                    <button type="button" className="q-danger" onClick={() => dropSec(s.id)}>
                      <Bin /> Delete section{rows.length ? ` and its ${rows.length} ${rows.length === 1 ? "row" : "rows"}` : ""}
                    </button>
                  </div>
                ) : null}
              </span>
            </header>
            {shut[s.id] ? null : (
              <div className="q-table" role="table">
                <div className="q-tr q-th" role="row">
                  <span role="columnheader">Description</span>
                  {QUOTE_COLUMNS.filter((c) => !hide.has(c)).map((c) => (
                    <span key={c} role="columnheader" className={`q-c-${c}`}>
                      {COL[c]}
                    </span>
                  ))}
                  <span className="q-c-more" />
                </div>
                {rows.map((r) => (
                  <div key={r.id} className={`q-tr${r.amount ? "" : " q-tbc"}`} role="row">
                    <span role="cell" className="q-desc">
                      {r.optional ? <input type="checkbox" aria-label={`Preview ${r.label} selected`} checked={pick.on.includes(r.id)} onChange={() => onPick({ ...pick, on: pick.on.includes(r.id) ? pick.on.filter((x) => x !== r.id) : [...pick.on, r.id] })} /> : null}
                      <span>
                        <input aria-label="Description" key={r.label} defaultValue={r.label} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== r.label && upRow(r.id, { label: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                        <small className={`q-src${r.source === "to confirm" || !r.amount ? " warn" : ""}`}>
                          {r.amount || !asks?.[r.id] ? sourceSay(r.amount ? r.source : "to confirm") : `in dollars, it was ${asks[r.id]}`}
                          {r.fromMonth || r.toMonth ? ` · ${rowSpan(r, m.termMonths).toLowerCase()}` : ""}
                          {r.credit ? " · deposit, credited" : ""}
                          {r.discount ? ` · ${r.discount.kind === "percent" ? `${r.discount.value}%` : money$(r.discount.value)} off` : ""}
                          {many(m) ? (r.option ? ` · only in ${m.options!.find((o) => o.id === r.option)?.name ?? "this plan"}` : " · in every plan") : ""}
                        </small>
                      </span>
                    </span>
                    {hide.has("item") ? null : (
                      <span role="cell" className="q-c-item">
                        <button type="button" className="q-cell" onClick={(e) => (e.stopPropagation(), setPop({ kind: "price", id: r.id }))}>
                          {r.amount ? money$(r.amount) : "To confirm"}
                        </button>
                      </span>
                    )}
                    {hide.has("qty") ? null : <span role="cell" className="q-c-qty">{r.cadence === "one-time" && !r.credit ? r.qty ?? 1 : ""}</span>}
                    {hide.has("price") ? null : (
                      <span role="cell" className="q-c-price">
                        <button type="button" className="q-cell" aria-label={`Price of ${r.label}. Open price properties`} onClick={(e) => (e.stopPropagation(), setPop({ kind: "price", id: r.id }))}>
                          {r.amount ? `${money$(rowPrice(m, r))}${SLASH[r.cadence]}` : "To confirm"}
                        </button>
                      </span>
                    )}
                    <span className="q-c-more q-anchor">
                      <button type="button" className="q-round q-sm" aria-label={`${r.label} options`} aria-expanded={is("row", r.id)} onClick={(e) => (e.stopPropagation(), setPop(is("row", r.id) ? null : { kind: "row", id: r.id }))}>
                        <Pencil />
                      </button>
                      {is("row", r.id) ? (
                        <div className="q-menu q-menu-wide" role="menu" onClick={(e) => e.stopPropagation()}>
                          <button type="button" role="menuitem" onClick={() => setPop({ kind: "price", id: r.id })}>Properties and discount</button>
                          <Toggle label="Optional line item" on={!!r.optional} onChange={(v) => upRow(r.id, v ? { optional: true, defaultOn: false } : { optional: undefined, defaultOn: undefined })} />
                          {r.optional ? <Toggle label="Selected by default" on={!!r.defaultOn} onChange={(v) => upRow(r.id, { defaultOn: v })} /> : null}
                          {many(m) ? <Toggle label="In every plan" on={!r.option} onChange={(v) => upRow(r.id, { option: v ? undefined : pick.optionId ?? m.options![0].id })} /> : null}
                          <hr />
                          <button type="button" role="menuitem" className="q-danger" onClick={() => (save({ ...m, rows: m.rows.filter((x) => x.id !== r.id) }), setPop(null))}>
                            <Bin /> Delete row
                          </button>
                        </div>
                      ) : null}
                      {is("price", r.id) ? price(r) : null}
                    </span>
                  </div>
                ))}
                <button type="button" className="q-add" onClick={() => addRow(s.id)}>
                  + Add a row
                </button>
              </div>
            )}
          </section>
        );
      })}
      <button type="button" className="q-add q-add-sec" onClick={addSec}>
        + Add a section
      </button>
      <TotalWidget m={m} pick={pick} edit={{ onTerm: (termMonths, noticeDays) => save({ ...m, termMonths, noticeDays }), onDiscount: (d) => save({ ...m, discount: d ?? undefined }) }} />
      <p className="q-note">Added up by Merlin from your numbers. The term is the contract's, so a monthly fee is never multiplied into one number. Where each figure came from is yours alone: the client never sees it.</p>
    </div>
  );
}
