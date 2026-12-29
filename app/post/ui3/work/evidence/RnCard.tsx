"use client";

/**
 * Case studies from the member's own Revenue Nomad profile (RN_PULSE_CASE, lib/evidence/fromRn.ts). Never read: one card with
 * one button. Read in the last week: what is ready (a client's review and a result) with the page to see, and what is drafted.
 * Later: one quiet link to look again for new reviews. Nothing is read without the tap.
 */
import { useState } from "react";
import { useToast } from "../../../../ui/shared";
import * as api from "../../../evidence/api";
import { HowThis } from "../../../HowThis";
import { statusOf } from "../../../evidence/evidenceModel";
import type { Study } from "../../../evidence/types";
import { possessive } from "@/lib/caseShare/types";
import { WIc } from "../icons";
import "./share/buyer.css";

const WEEK_MS = 7 * 86_400_000;
const many = (n: number, more = "") => `${n} ${more}case ${n === 1 ? "study" : "studies"}`;
const nameOf = (x: Study) => x.client.name || x.client.label;

export function RnCard({ cases, rn, reload, onEdit, onShare }: { cases: Study[]; rn: { can: boolean; readAt: string | null }; reload: () => Promise<unknown>; onEdit: (x: Study) => void; onShare: (x: Study) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const read = async () => {
    if (busy) return;
    setBusy(true);
    const r = await api.readRn();
    if (api.failed(r)) toast(r.error, true);
    else {
      await reload();
      if (r.line) toast(r.line);
    }
    setBusy(false);
  };
  if (!rn.readAt)
    return rn.can ? (
      <section className="m-panel m-tabbed by-card" data-rn-read>
        <p className="m-eyebrow tab forest">Your Revenue Nomad profile</p>
        <h2 className="m-h3">Turn your client reviews into case studies</h2>
        <button type="button" className="m-btn m-btn-primary by-wide" disabled={busy} onClick={() => void read()}>
          {busy ? "Reading your profile" : "Read my profile"}
        </button>
        <HowThis>Merlin reads your public Revenue Nomad profile page once. The case studies stay private to you until you share one.</HowThis>
      </section>
    ) : null;
  const mine = cases.filter((x) => x.rn && Date.now() - Date.parse(x.rn.readAt) < WEEK_MS);
  const ready = mine.filter((x) => statusOf(x).tone === "ready");
  const drafts = mine.filter((x) => statusOf(x).tone !== "ready");
  const again = rn.can ? (
    <button type="button" className="w-link rn-again" disabled={busy} onClick={() => void read()} data-rn-again>
      {busy ? "Reading your profile" : "Check for new reviews"}
    </button>
  ) : null;
  if (!mine.length) return again;
  const row = (x: Study, go: (y: Study) => void) => {
    const by = x.rn?.review ? `Reviewed by ${[x.rn.review.by, x.rn.review.title].filter(Boolean).join(", ")}` : "";
    const under = [x.rn?.result, by].filter(Boolean).join(" · ");
    return (
      <li key={x.id}>
        <button type="button" onClick={() => go(x)} data-rn-case={x.id}>
          <span>
            <b>{nameOf(x)}</b>
            {under ? <small>{under}</small> : null}
          </span>
          <WIc n="arrow" />
        </button>
      </li>
    );
  };
  return (
    <>
      <div className={`rn-two${ready.length && drafts.length ? " both" : ""}`} data-rn-made>
        {ready.length ? (
          <section className="m-panel m-tabbed by-card">
            <p className="m-eyebrow tab forest">From your Revenue Nomad profile</p>
            <h2 className="m-h3">{ready.length === 1 ? "A new case study is ready" : `${many(ready.length, "new ")} are ready`}</h2>
            <ul className="rn-rows">{ready.map((x) => row(x, onShare))}</ul>
            <button type="button" className="m-btn m-btn-primary by-wide" onClick={() => onShare(ready[0])}>
              {nameOf(ready[0]).length <= 20 ? `Share ${possessive(nameOf(ready[0]))} page` : "Share the page"}
            </button>
          </section>
        ) : null}
        {drafts.length ? (
          <section className="m-panel m-tabbed by-card">
            <p className="m-eyebrow tab grey">{drafts.every((x) => !x.rn?.had) ? "No review yet" : "To finish"}</p>
            <h2 className="m-h3">{ready.length ? `${many(drafts.length, "more ")} ${drafts.length === 1 ? "is" : "are"} drafted` : `${many(drafts.length)} ${drafts.length === 1 ? "is" : "are"} drafted`}</h2>
            <ul className="rn-rows">{drafts.map((x) => row(x, onEdit))}</ul>
          </section>
        ) : null}
      </div>
      {again}
    </>
  );
}
