"use client";

/**
 * A case study just built from wins (RN_PULSE_WINS), as a buyer sees it. When something a buyer needs is missing, one question
 * asks for that one thing, and its answer finishes the case study. Change it opens the form.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useToast } from "../../../../../ui/shared";
import * as evidence from "../../../../evidence/api";
import { statusOf } from "../../../../evidence/evidenceModel";
import type { Study } from "../../../../evidence/types";
import { possessive, type CasePage } from "@/lib/caseShare/types";
import { readsAsWords } from "@/lib/evidence/quality";
import { CaseDoc } from "@/app/c/CaseDoc";
import { Drawer, Failed, Skel } from "../../parts";
import { pageOf } from "../share/api";
import "../share/buyer.css";
import "./wins.css";

type Missing = "problem" | "did";
const ASK: Record<Missing, { q: string; ex: string }> = {
  problem: { q: "What was wrong before you started?", ex: "The founder ran every sale alone and deals went quiet" },
  did: { q: "What did you do there?", ex: "I hired two reps and wrote the first sales playbook" },
};
const missing = (x: Study): Missing | null => (!readsAsWords(x.answers.problem) ? "problem" : !readsAsWords(x.answers.did) ? "did" : null);

export function CasePageSheet({ study, onCase, onChange, onShare, onClose }: { study: Study; onCase: (x: Study) => void; onChange: () => void; onShare: () => void; onClose: () => void }) {
  const toast = useToast();
  const [page, setPage] = useState<CasePage | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const client = study.client.name || study.client.label;
  const need = missing(study);
  const ready = statusOf(study).tone === "ready";
  useEffect(() => {
    let live = true;
    void pageOf(study.id, false).then((r) => {
      if (!live) return;
      if ("error" in r) return setFailed(r.error);
      setFailed(null);
      setPage(r);
    });
    return () => {
      live = false;
    };
  }, [study, again]);

  const save = async (answers?: Partial<Study["answers"]>) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    const whole = { ...study.answers, ...answers };
    const done = readsAsWords(whole.problem) && readsAsWords(whole.did);
    const r = await evidence.save({ id: study.id, ...(answers ? { answers } : {}), ...(done ? { status: "ready" as const } : {}) });
    setBusy(false);
    if (evidence.failed(r)) return setErr(r.error);
    setText("");
    onCase(r);
    if (done) toast("The case study is ready", false, { only: true });
  };
  const answer = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!need) return;
    if (!readsAsWords(t)) return setErr("Write one full sentence.");
    void save({ [need]: [study.answers[need].trim(), t].filter(Boolean).join("\n") });
  };
  const change = (
    <button type="button" className="m-btn m-btn-secondary by-wide" disabled={busy} onClick={onChange}>
      Change it
    </button>
  );
  return (
    <Drawer
      wide
      label={`${possessive(client)} case study`}
      onClose={onClose}
      head={
        <>
          <h2 className="m-h3">{possessive(client)} case study</h2>
          <p className="m-small cs3-sub">The page a buyer sees</p>
        </>
      }
    >
      {need ? (
        <form className="m-panel m-tabbed by-card wn-need" onSubmit={answer} data-case-need={need}>
          <p className="m-eyebrow tab am">To finish</p>
          <h3 className="m-h3" id="wn-need">
            {ASK[need].q}
          </h3>
          <textarea key={need} className="w-in wn-area" rows={3} value={text} maxLength={600} placeholder={ASK[need].ex} aria-labelledby="wn-need" onChange={(e) => (setText(e.target.value), setErr(null))} />
          {err ? (
            <p className="jri-err" role="alert">
              {err}
            </p>
          ) : null}
          <div className="wn-acts">
            <button type="submit" className="m-btn m-btn-primary by-wide" disabled={busy}>
              {busy ? "Saving" : "Add it"}
            </button>
            {change}
          </div>
        </form>
      ) : (
        <>
          {err ? (
            <p className="jri-err" role="alert">
              {err}
            </p>
          ) : null}
          <div className="wn-acts wn-built" data-case-done>
            <button type="button" className="m-btn m-btn-primary by-wide" disabled={busy} onClick={ready ? onShare : () => void save()}>
              {ready ? "Share the page" : busy ? "Saving" : "Mark it ready"}
            </button>
            {change}
          </div>
        </>
      )}
      {failed ? <Failed what="The page" error={failed} retry={() => setAgain((n) => n + 1)} /> : null}
      {!page && !failed ? <Skel rows={4} line="Loading the page" /> : null}
      {page?.case && page.from ? (
        <div className="by-page" data-page-preview>
          <CaseDoc c={page.case} f={page.from} talk={<span className="cd-talk">Talk to {page.from.first}</span>} />
        </div>
      ) : null}
    </Drawer>
  );
}
