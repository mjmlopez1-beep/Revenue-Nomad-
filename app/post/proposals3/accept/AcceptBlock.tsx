"use client";

/**
 * The Accept block in the member's editor (RN_PROPOSALS3): the Accept button as the client will see
 * it, with a figure for each person on the agreement, and its settings. E-signature is always on:
 * the client fills in the form, confirms a code sent to their email, and signs with their typed
 * name. One person signs for the client; others can be named beside them. The member's standing
 * terms are an agreement the signer ticks. Nothing here sends anything.
 */
import { useEffect, useRef, useState } from "react";
import { useLayer } from "../../../ui/layer";
import type { P3AcceptCfg } from "@/lib/proposals/p3/types";
import { AcceptButton } from "../../../sign/Client3";
import "../quote/quote.css";
import "./accept.css";

export interface AcceptPatch {
  accept?: P3AcceptCfg;
  signer?: { name: string; email: string; title?: string };
}
const MAX_OTHERS = 4;

export function AcceptBlock({ signer, cfg, hasTerms, locked, onPatch }: { signer: { name: string; email: string; title?: string } | null; cfg?: P3AcceptCfg; hasTerms: boolean; locked: boolean; onPatch: (p: AcceptPatch) => void }) {
  const [open, setOpen] = useState(false);
  const [c, setC] = useState<P3AcceptCfg>(cfg ?? { others: [], agreeTerms: true });
  useEffect(() => setC(cfg ?? { others: [], agreeTerms: true }), [cfg]);
  // On the one overlay system: focus goes in, Escape closes it and goes no further, focus goes back to the pencil.
  const popRef = useRef<HTMLDivElement>(null);
  useLayer(popRef, { on: open && !locked, onEscape: () => setOpen(false), tab: "free" });
  const save = (next: P3AcceptCfg) => (setC(next), onPatch({ accept: { others: next.others.filter((o) => o.name.trim() || o.email.trim()), agreeTerms: next.agreeTerms } }));
  const other = (i: number, p: Partial<{ name: string; email: string }>) => save({ ...c, others: c.others.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const people = [signer?.name ?? "", ...c.others.map((o) => o.name || o.email)];
  return (
    <div className="q ab" onClick={(e) => e.stopPropagation()}>
      <div className="ab-btn">
        <AcceptButton people={people} disabled />
        {locked ? null : (
          <button type="button" className="q-round ab-pencil" aria-label="Accept and e-signature settings" aria-expanded={open} onClick={() => setOpen(!open)}>
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
              <path d="M11.2 2.3l2.5 2.5L5.6 12.9l-3.1.6.6-3.1z" fill="currentColor" />
            </svg>
          </button>
        )}
        {open && !locked ? (
          <div ref={popRef} className="q-menu q-menu-wide ab-pop" role="dialog" aria-label="E-signatures">
            <b className="ab-h">E-signatures</b>
            <p className="q-hint">The client signs when they accept.</p>
            <label className="q-toggle">
              <span>E-signature</span>
              <input type="checkbox" role="switch" checked disabled readOnly />
              <i aria-hidden />
            </label>
            <p className="q-hint">Always on in Merlin: a code to their email, their typed name, and a sealed copy for both of you.</p>
            <hr />
            <b className="ab-h">Signer</b>
            <div className="q-field">
              <label htmlFor="ab-n">Name</label>
              <input id="ab-n" key={`n${signer?.name}`} defaultValue={signer?.name ?? ""} placeholder="Who signs for the client" onBlur={(e) => e.target.value.trim() !== (signer?.name ?? "") && onPatch({ signer: { name: e.target.value.trim(), email: signer?.email ?? "", ...(signer?.title ? { title: signer.title } : {}) } })} />
            </div>
            <div className="q-field">
              <label htmlFor="ab-e">Email (the code goes here)</label>
              <input id="ab-e" type="email" key={`e${signer?.email}`} defaultValue={signer?.email ?? ""} placeholder="name@company.com" onBlur={(e) => e.target.value.trim().toLowerCase() !== (signer?.email ?? "") && onPatch({ signer: { name: signer?.name ?? "", email: e.target.value.trim(), ...(signer?.title ? { title: signer.title } : {}) } })} />
            </div>
            <hr />
            <div className="ab-count">
              <b className="ab-h">People on the agreement</b>
              <span>
                <button type="button" aria-label="Remove a person" disabled={!c.others.length} onClick={() => save({ ...c, others: c.others.slice(0, -1) })}>
                  −
                </button>
                <output aria-live="polite">{1 + c.others.length}</output>
                <button type="button" aria-label="Add a person" disabled={c.others.length >= MAX_OTHERS} onClick={() => setC({ ...c, others: [...c.others, { name: "", email: "" }] })}>
                  +
                </button>
              </span>
            </div>
            {c.others.map((o, i) => (
              <div key={i} className="ab-other">
                <input aria-label={`Person ${i + 2}: name`} defaultValue={o.name} placeholder="Name" onBlur={(e) => e.target.value.trim() !== o.name && other(i, { name: e.target.value.trim() })} />
                <input aria-label={`Person ${i + 2}: email`} type="email" defaultValue={o.email} placeholder="Email (yours to keep)" onBlur={(e) => e.target.value.trim() !== o.email && other(i, { email: e.target.value.trim() })} />
                <button type="button" aria-label={`Remove ${o.name || `person ${i + 2}`}`} onClick={() => save({ ...c, others: c.others.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </div>
            ))}
            <p className="q-hint">One person signs for the client. Others are named on the agreement and shown beside the button; they are not asked to sign, and their emails never go to the client.</p>
            <hr />
            <b className="ab-h">Agreement</b>
            <label className="q-toggle">
              <span>Signer ticks your terms</span>
              <input type="checkbox" role="switch" checked={c.agreeTerms && hasTerms} disabled={!hasTerms} onChange={(e) => save({ ...c, agreeTerms: e.target.checked })} />
              <i aria-hidden />
            </label>
            <p className="q-hint">{hasTerms ? "Before signing they tick: I have read and agree to the terms in this proposal. That is your Terms block." : "Add a Terms block with your standing terms and this turns on."}</p>
          </div>
        ) : null}
      </div>
      <p className="ab-who">
        {signer?.name ? (
          <>
            <b>{signer.name}</b> signs{signer.email ? ` (${signer.email})` : ". Email to confirm"}
            {c.others.some((o) => o.name) ? `. Also named: ${c.others.filter((o) => o.name).map((o) => o.name).join(", ")}` : ""}.
          </>
        ) : (
          <span className="warn">Who signs: to confirm.</span>
        )}
      </p>
      <p className="q-note">The client taps Accept, fills in the form, confirms a code sent to their email and signs with their typed name. Every fee is shown again before they sign.</p>
    </div>
  );
}
