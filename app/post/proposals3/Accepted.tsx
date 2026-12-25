"use client";

/**
 * An accepted proposal: what moved (the contract, countersigned here, the pipeline, the
 * deposit and the start, by hand), the contract built from it, and its audit trail. The accepted
 * version is fixed. "Save this as a case study" opens the Evidence Bank's add form with a start
 * from what was accepted (results left blank) and comes back here after the save.
 */
import { useState } from "react";
import { useToast } from "../../ui/shared";
import type { View3 } from "@/lib/proposals/p3/server";
import { pipelineValue } from "@/lib/proposals/p3/money";
import { barWords } from "../../sign/Client3";
import { Countersign } from "../MySignature";
import { api, open3, toEvidence, when, type Res } from "./api";
import { Ic } from "./icons";

/** The Evidence Bank's add form, with a start from the accepted proposal (results left blank), returning here once saved. */
const toCase = (v: View3) => {
  const d = v.p3.caseDraft;
  toEvidence(v.proposal.id, { client: d?.client ?? v.proposal.company.name, problem: (d?.problem ?? "").slice(0, 400), scope: (d?.scope ?? "").slice(0, 400), role: v.p3.role });
};

export function Accepted({ v, setV, onBack, onGone }: { v: View3; setV: (v: View3) => void; onBack: () => void; onGone: (next?: View3) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const x = v.p3;
  const id = v.proposal.id;
  if (!x.accepted || !x.contract) return null;
  const take = (r: Res<View3>, ok?: string) => {
    setBusy(null);
    if (r.error) return setErr(r.error), false;
    setErr(null), setV(r);
    if (ok) toast(ok);
    return true;
  };
  const mark = async (state: string, ok?: string) => take(await api({ op: "mark", id, state }), ok);
  const caseStudy = async () => {
    const r = await api({ op: "mark", id, state: "case_later" });
    if (take(r)) toCase(r);
  };
  const stepAt = (k: string) => v.steps.find((s) => s.key === k)!;
  return (
    <div className="p3-one">
      <header className="p3-top">
        <button type="button" className="p3-back" aria-label="Back to Proposals" onClick={onBack}><Ic n="back" s={18} /></button>
        <div className="p3-title">
          <h1>
            {v.proposal.company.name || v.proposal.title}
            <i className={`m-chip ${x.by === "merlin" ? "am" : "gold"}`}>{x.by === "merlin" ? "Drafted by Merlin" : "Manual outline"}</i>
            <i className="m-chip forest">{v.stateSay}</i>
          </h1>
          <p>
            {x.role} · for {v.proposal.signer?.name || "a signer to confirm"}
            {x.amends ? ` · amends the proposal accepted ${x.amends.acceptedAt.slice(0, 10)}` : ""}
          </p>
        </div>
        <div className="p3-actions">
          <button type="button" className="m-btn m-btn-sm m-btn-ghost" disabled={!!busy} onClick={async () => { const r = await api<View3>({ op: "duplicate", id }); if (r.error) return setErr(r.error); toast("Duplicated. This is the copy."); onGone(r); }}>Duplicate</button>
          <button type="button" className="m-btn m-btn-sm m-btn-ghost" disabled={!!busy} onClick={async () => take(await api({ op: "archive", id, on: !v.archived }), v.archived ? "Back in your list." : "Archived.")}>{v.archived ? "Take out of the archive" : "Archive"}</button>
        </div>
      </header>
        <div className="p3-acc">
          <section className="p3-card m-tabbed">
            <p className="m-eyebrow tab forest">Accepted</p>
            <h2>{v.proposal.company.name} said yes.</h2>
            <p>The option they picked and your terms became the contract. This version is fixed: a later change is an amendment.</p>
            <ol className="p3-line">
              <li className="done"><b>Proposal accepted</b><span>{x.accepted.by}, {when(x.accepted.at)}{x.accepted.how === "by hand" ? ", marked by hand" : ""}. {x.accepted.lines.filter((l) => !/^Initial term/.test(l)).join(". ")}.</span></li>
              <li className={stepAt("countersign").done ? "done" : "now"}>
                <b>{stepAt("countersign").label}</b>
                <span>{x.contract.title}, built from the accepted option and your terms.</span>
                {!stepAt("countersign").done && v.proposal.status === "client_signed" ? <Countersign p={v.proposal} line="You both get the sealed PDF once you do." onDone={async () => take(await open3(id), "Countersigned. You both get the signed PDF.")} /> : null}
              </li>
              <li className="done"><b>Pipeline: {v.proposal.company.name} moved to Won</b><span>{barWords(x.accepted.money, x.accepted.pick).big}{pipelineValue(x.accepted.money, x.accepted.pick).monthly ? ", with the schedule above as its value" : ""}.</span></li>
              <li className={stepAt("deposit").done ? "done" : ""}>
                <b>Deposit paid</b>
                <span>{stepAt("deposit").done ? `Marked paid ${when(stepAt("deposit").at!)}.` : "You mark this when the money arrives. Merlin doesn't take payments."}</span>
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => void mark(stepAt("deposit").done ? "deposit_unpaid" : "deposit_paid")}>{stepAt("deposit").done ? "Mark not paid" : "Mark deposit paid"}</button>
              </li>
              <li className={stepAt("started").done ? "done" : ""}>
                <b>Engagement started</b>
                <span>{stepAt("started").done ? `Marked started ${when(stepAt("started").at!)}.` : x.start ? `Planned for ${x.start}.` : ""}</span>
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => void mark(stepAt("started").done ? "not_started" : "started")}>{stepAt("started").done ? "Mark not started" : "Mark started"}</button>
              </li>
            </ol>
            <div className="p3-after">
              <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={!!busy} onClick={async () => { setBusy("Starting an amendment"); const r = await api({ op: "amend", id }); if (!r.error) (setBusy(null), setV(r), toast("Amendment started. The accepted version is unchanged.")); else take(r); }}>Make an amendment</button>
              {x.marks.caseLater ? <span className="p3-note">A start for your case study: {x.caseDraft?.client}. {x.caseDraft?.problem ? `Problem: ${x.caseDraft.problem.slice(0, 140)}. ` : ""}{x.caseDraft?.term}. Results are yours to fill in. Nothing is in your bank until you add it. <button type="button" className="p3-mini" onClick={() => toCase(v)}>Open the Evidence Bank form, filled in</button></span> : <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => void caseStudy()}>Save this as a case study</button>}
            </div>
            {err ? <p className="p3-err" role="alert">{err}</p> : null}
          </section>
          <section className="p3-card m-tabbed p3-contract">
            <p className="m-eyebrow tab">The contract, from the proposal · in Contracts</p>
            <h2>{x.contract.title}</h2>
            <ol>
              {x.contract.clauses.map((c) => (
                <li key={c.title}><b>{c.title}.</b> {c.text}</li>
              ))}
            </ol>
            <h3>Audit trail</h3>
            <ul className="p3-audit">{x.audit.map((a, i) => <li key={i}><time>{when(a.at)}</time> {a.note}</li>)}</ul>
          </section>
        </div>
    </div>
  );
}
