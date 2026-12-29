"use client";
/**
 * A message from one of the member's public pages, on its deal and on its company's page: who wrote, what they said and read, and
 * the move it made in Pipeline, with Undo. Draws nothing for every other deal and company.
 */
import { useEffect, useSyncExternalStore } from "react";
import { useToast } from "../../../../../ui/shared";
import { replyHref } from "@/lib/visitors/lead";
import { loadPipeline } from "../../../../pipelineStore";
import { useApp } from "../../../../shell/pages";
import { setDealFocus } from "../../../dealFocus";
import * as api from "./api";
import { Reads } from "./Leads";
import "./proof.css";

/* One list for every place on the page, read once and after each change. */
let all: api.LeadView[] | null = null;
let asked = 0;
const hear = new Set<() => void>();
const put = (x: api.LeadView[]) => ((all = x), hear.forEach((f) => f()));
async function load() {
  if (Date.now() - asked < 20_000) return;
  asked = Date.now();
  const r = await api.leads();
  if (!api.failed(r)) put(r.leads);
}
const none: api.LeadView[] = [];

const pick = (list: api.LeadView[], deal?: string, company?: string) => list.find((x) => (deal ? x.deal?.id === deal : !!company && x.company?.id === company && !x.done)) ?? null;
/** Someone here waits for an answer: the lead's card has the button for it, so the page leaves its own out. */
export function useNewLead(deal?: string, company?: string): boolean {
  const on = !!useApp().me.pageLeads;
  const list = useSyncExternalStore((f) => (hear.add(f), () => void hear.delete(f)), () => all ?? none, () => none);
  const l = on ? pick(list, deal, company) : null;
  return !!l && !l.done;
}

export function LeadOn({ deal, company }: { deal?: string; /** Its public id. */ company?: string }) {
  const c = useApp();
  const toast = useToast();
  const on = !!c.me.pageLeads;
  const list = useSyncExternalStore((f) => (hear.add(f), () => void hear.delete(f)), () => all ?? none, () => none);
  useEffect(() => void (on && load()), [on, deal, company]);
  const l = on ? pick(list, deal, company) : null;
  if (!l) return null;
  // Answered, and the deal at Replied: the page's own button writes to them from here on.
  const said = !!l.done && l.deal?.stage === "Replied";
  const run = async (work: () => ReturnType<typeof api.leads>, say?: string) => {
    const r = await work();
    if (api.failed(r)) return toast(r.error, true);
    put(r.leads);
    if (say) toast(say, false, { only: true });
  };
  const undo = async () => {
    await run(() => api.leadUndo(l.id), l.deal!.was ? `${l.company!.name} is back at ${l.deal!.was}` : `${l.company!.name} is off your pipeline`);
    void loadPipeline(true);
  };
  return (
    <>
      {deal && l.deal?.moved ? (
        <div className="prf-was" data-lead-moved>
          <span>{l.deal.was ? `Moved to Replied by ${l.first}’s message` : `Added by ${l.first}’s message`}</span>
          <button type="button" className="prf-link" onClick={() => void undo()} data-lead-undo>
            Undo
          </button>
        </div>
      ) : null}
      <section className="prf-card prf-on" data-lead-on={l.name}>
        <span className="prf-tag">{l.done ? "Lead" : "New lead"}</span>
        <h2>{l.name} wants to talk to you.</h2>
        <p>{[l.title, l.email].filter(Boolean).join(" · ")}</p>
        {l.company?.locked ? <p data-lead-locked>Company record locked</p> : null}
        {l.note ? <blockquote>“{l.note}”</blockquote> : null}
        <div className="cst-acts">
          {said ? null : <a className={`m-btn ${l.done ? "m-btn-secondary" : "m-btn-primary"}`} href={replyHref(l, c.me.name)} onClick={() => void run(() => api.leadDone(l.id))} data-reply>
            Reply to {l.first}
          </a>}
          {deal ? (
            l.done ? null : (
              <button type="button" className="m-btn m-btn-secondary" onClick={() => void run(() => api.leadDone(l.id), "Marked answered")}>
                Done
              </button>
            )
          ) : l.deal ? (
            <button type="button" className="m-btn m-btn-secondary" onClick={() => (void api.leadDone(l.id), setDealFocus(l.deal!.id), c.openPage("pipeline"))}>
              Open the deal
            </button>
          ) : null}
        </div>
        {l.reads.length ? (
          <>
            <h3>{`What ${l.first} read`}</h3>
            <Reads list={l.reads} />
          </>
        ) : null}
      </section>
    </>
  );
}
