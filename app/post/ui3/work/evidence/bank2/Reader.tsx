"use client";

/** One reader of a case study, and what a tap on their button does (RN_EVBANK, lib/evbank/readers.ts). */
import { useState } from "react";
import { wantHead } from "@/lib/evbank/words";
import type { Reader, Want } from "@/lib/evbank/readers";
import { replyHref } from "@/lib/visitors/lead";
import { trySave } from "../../../../../ui/tryAgain";
import { useToast } from "../../../../../ui/shared";
import { openPlans } from "../../../../Billing";
import { pipelineAct } from "../../../../pipelineStore";
import { openReader } from "../../../../evidence/openReader";
import { useApp } from "../../../../shell/pages";
import { setCrystalView } from "../../../crystalView";
import { setDealFocus } from "../../../dealFocus";
import * as share from "../share/api";
import * as api from "./api";
import { CoPic, LinkMark, PipeMark, Who } from "./art";

/** What a reader's button does, the same on the page and on Home. */
export function useDoes(after: () => void) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const deal = (id: string) => (setDealFocus(id), c.openPage("pipeline"));
  const read = async (r: Reader) => {
    const go = r.btn?.go;
    if (go === "deal" && r.deal) return deal(r.deal.id);
    if (go === "contact" && r.co?.id) return c.openCompany(r.co.id);
    if (go === "plans") return openPlans("looking");
    if (go === "visit") return setCrystalView("looking"), c.openPage("radar");
    if (go === "copy" && r.linkId) {
      const l = await api.link(r.linkId);
      if (share.failed(l)) return toast(l.error, true);
      const ok = await share.copyWords(l.url);
      return toast(ok ? "The link is copied" : "Open the page to copy its address", !ok);
    }
    if (r.linkId) openReader(c, { id: r.linkId, follow: true, ...(go === "another" ? { another: true } : {}) });
  };
  /** A tap on Talk with no form behind it is answered with the note to them. */
  const answered = async (w: Want) => {
    if (w.lead) await trySave(toast, () => c.act({ type: "settings", leadDone: w.lead! }, { quiet: true, silentError: true }));
    else if (w.linkId) await share.changeLink(w.linkId, { done: true });
    setTimeout(after, 400);
  };
  const reply = (w: Want) => {
    if (!w.lead && w.linkId) openReader(c, { id: w.linkId, follow: true });
    void answered(w);
  };
  const add = async (w: Want) => {
    if (!w.co?.id || busy) return;
    setBusy(w.key);
    const r = await pipelineAct({ type: "pipeline.add", companyIds: [w.co.id] });
    setBusy(null);
    toast(r.ok ? `${w.co.name || "This company"} is in your Pipeline` : r.message, !r.ok);
    if (r.ok) after();
  };
  return { read, reply, add, deal, busy };
}
export type Does = ReturnType<typeof useDoes>;
/** Their form has an address, so the reply opens in the member's own email. */
export const mailOf = (w: Want, me: string): string | null => (w.lead && w.email ? replyHref({ email: w.email, name: w.name }, me) : null);

export function Reply({ w, does, cls }: { w: Want; does: Does; cls: string }) {
  const me = useApp().me.name;
  const href = mailOf(w, me);
  const t = w.other ? `Write to ${w.first}` : `Reply to ${w.first}`;
  return href ? (
    <a className={cls} href={href} onClick={() => does.reply(w)} data-reply>
      {t}
    </a>
  ) : (
    <button type="button" className={cls} onClick={() => does.reply(w)} data-reply>
      {t}
    </button>
  );
}
/** "Open the deal" when there is one, else "Add to Pipeline" where Merlin has the company. */
export function DealBtn({ w, does, cls }: { w: Want; does: Does; cls: string }) {
  if (w.deal)
    return (
      <button type="button" className={cls} onClick={() => does.deal(w.deal!.id)} data-deal>
        Open the deal
      </button>
    );
  return w.co?.id && !w.co.locked ? (
    <button type="button" className={cls} disabled={does.busy === w.key} onClick={() => void does.add(w)} data-add>
      Add to Pipeline
    </button>
  ) : null;
}

const TONES = ["peach", "lilac", "sky", "gold"] as const;
export function ReaderCard({ r, n, does }: { r: Reader; n: number; does: Does }) {
  return (
    <li className={`evb-rd ${TONES[n % 4]}`} data-reader={r.kind}>
      <div className="evb-top">
        {r.kind === "many" ? <LinkMark s={52} /> : r.name ? <Who name={r.name} co={r.co} /> : <CoPic co={r.co} />}
        {r.deal ? (
          <span className="evb-pi">
            <PipeMark /> In your Pipeline
          </span>
        ) : r.from === "page" ? (
          <span className="evb-pi">On your public page</span>
        ) : null}
      </div>
      <h3>{r.head}</h3>
      {r.line ? <p>{r.line}</p> : null}
      {r.btn ? (
        <button type="button" className="evb-b" onClick={() => void does.read(r)} data-reader-go={r.btn.go}>
          {r.btn.t}
        </button>
      ) : null}
    </li>
  );
}
/** Someone else who asked to talk, among the readers. */
export function WantCard({ w, does }: { w: Want; does: Does }) {
  return (
    <li className="evb-rd lime" data-reader="talk">
      <div className="evb-top">
        <Who name={w.other ? null : w.name} co={w.co} />
        {w.deal ? (
          <span className="evb-pi">
            <PipeMark /> In your Pipeline
          </span>
        ) : null}
      </div>
      <h3>{wantHead(w)}</h3>
      {w.note ? <p className="evb-cut">“{w.note}”</p> : w.role ? <p>{w.role}</p> : null}
      <Reply w={w} does={does} cls="evb-b" />
    </li>
  );
}
