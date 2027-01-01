"use client";

/** The cards inside a conversation: a referral with Take it or Not for me, and a pod-mate's ask for an intro. */
import { formerLine } from "@/lib/formerName";
import { useState } from "react";
import type { ConversationRec } from "@/lib/tableTypes";
import { PASS_CREDIT, type LeadRec } from "@/lib/peersCore";
import { useToast } from "../../ui/shared";
import { NotForMe } from "../NotForMe";
import { peersAct } from "../peersStore";
import { useApp } from "../shell/pages";

/** An intro ask from a pod-mate (lib/pods): Make the intro or Not now, by the member's own tap. Free on every plan. */
export function PodAskCard({ c, put }: { c: ConversationRec; put: (c: ConversationRec) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ask = c.podAsk!;
  const answer = async (to: "made" | "no") => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/pods", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "answer", conv: c.id, answer: to }) });
      const j = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!r.ok || j.error) return setErr(j.error ?? "Your answer didn't go through. Try again.");
      put({ ...c, podAsk: { ...ask, status: to }, ...(to === "no" ? { status: "closed" as const } : {}) });
      if (j.message) toast(j.message);
    } catch {
      setErr("Merlin couldn't be reached. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ms2-card">
      <span className="ms2-tab gold">Intro ask</span>
      <b className="ms2-card-h">{ask.line}</b>
      {ask.status === "open" && !ask.mine ? (
        <div className="ms2-card-a">
          <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={() => void answer("made")}>
            Make the intro
          </button>
          <button type="button" className="m-btn m-btn-secondary" disabled={busy} onClick={() => void answer("no")}>
            Not now
          </button>
        </div>
      ) : (
        <span className="ms2-small">{ask.status === "made" ? "The intro is made." : ask.status === "no" ? "The ask is closed." : formerLine(`Waiting on ${c.with.first}.`)}</span>
      )}
      {err && (
        <span className="ms2-err" role="alert">
          {err}
        </span>
      )}
    </div>
  );
}

/** A referral in this conversation: for the member to take or leave, or one they sent and where it stands. */
export function LeadCard({ l, first }: { l: LeadRec; first: string }) {
  const app = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const answer = async (take: boolean, why?: string) => {
    setBusy(true);
    const r = await peersAct({ type: "peer.answer", id: l.id, take, ...(why ? { why } : {}) });
    setBusy(false);
    toast(r.message, !r.ok);
  };
  const inn = l.side === "to-you";
  const name = l.name ?? (l.kind ? `A locked ${l.kind}` : "A locked company");
  const mid = l.name ?? name.replace(/^A /, "a ");
  const waits = l.status === "new";
  const head = inn
    ? waits
      ? `${name} is yours if you want it.`
      : l.status === "taken"
        ? `${name} is in your pipeline.`
        : `You said no to ${mid}.`
    : waits
      ? `${first} hasn't answered on ${mid} yet.`
      : l.status === "taken"
        ? `${first} took ${mid}.`
        : `${first} said no to ${mid}.`;
  const line = waits ? l.note || l.line : l.status === "declined" && !inn && l.why ? `${l.why}.` : "";
  return (
    <div className="ms2-card">
      <span className="ms2-tab gold">{inn ? "Referral for you" : formerLine(`Referred to ${first}`)}</span>
      <b className="ms2-card-h">{head}</b>
      {line && <span className="ms2-small">{line}</span>}
      {!inn && l.status === "taken" && !!l.credited && <span className="ms2-earn">+{PASS_CREDIT} credits</span>}
      {inn && waits ? (
        <div className="ms2-card-a">
          <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={() => void answer(true)}>
            Take it
          </button>
          <NotForMe className="m-btn m-btn-secondary" disabled={busy} onPick={(why) => void answer(false, why)} />
        </div>
      ) : (
        l.name && (
          <div className="ms2-card-a">
            <button type="button" className="m-btn m-btn-secondary" onClick={() => app.openCompany(l.company)}>
              Open {l.name}
            </button>
          </div>
        )
      )}
    </div>
  );
}
