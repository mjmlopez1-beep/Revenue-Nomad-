"use client";

/**
 * Deal desk: the Activity panel in the editor (the drawer the "Signer, dates and look" panel uses).
 * What the client did on the shared page, as facts in words: opens and readers (the signer, or
 * "Someone new", never named or guessed), last opened, time on each section (the most read first),
 * pricing visits, the plan cards looked at and picked, add-ons ticked and unticked, the accept form
 * opened but not finished, the signed PDF downloaded. No scores, no odds. The member's own visits,
 * previews and Present are never in it. Everything here is the server's (POST /api/proposals3 activity).
 */
import { useCallback, useEffect, useState } from "react";
import type { DeskView } from "@/lib/close/desk";
import { api } from "../api";
import { Ic } from "../icons";

type Act = DeskView & { shared: boolean; disclosure: string };

export function ActivityPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const [a, setA] = useState<Act | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<Act>({ op: "activity", id });
    if (r.error) return setErr(r.error);
    setErr(null), setA(r);
  }, [id]);
  useEffect(() => void load(), [load]);
  return (
    <aside className="pe-details pe-activity" aria-label="Activity">
      <div className="pe-details-head">
        <b>Activity</b>
        <span className="pe-act-head-r">
          <button type="button" className="pe-icon" aria-label="Refresh" title="Refresh" onClick={() => void load()}><Ic n="clock" s={17} /></button>
          <button type="button" className="pe-icon" aria-label="Close" onClick={onClose}><Ic n="x" s={18} /></button>
        </span>
      </div>
      <div className="pe-details-in">
        {err ? <p className="p3-err" role="alert">{err}</p> : !a ? <div className="p3-wait" aria-busy="true" /> : !a.shared ? (
          <section className="p3-card m-tabbed"><p className="m-eyebrow tab">Not shared yet</p><p className="p3-note">Once it is live and the client opens the link, what they read shows here. Your own visits and previews never count.</p></section>
        ) : !a.opened ? (
          <section className="p3-card m-tabbed"><p className="m-eyebrow tab">Not opened yet</p><p className="p3-note">The client hasn't opened the link. Your own visits and previews never count.</p></section>
        ) : (
          <>
            <section className="p3-card m-tabbed pe-act-sum">
              <p className="m-eyebrow tab">{a.last}</p>
              <p className="pe-act-big">Opened {a.opens === 1 ? "once" : a.opens === 2 ? "twice" : `${a.opens} times`}{a.readers.length > 1 ? ` by ${a.readers.length} people` : ""}</p>
              {a.line ? <p className="pe-act-line"><Ic n="pulse" s={15} /> {a.line}</p> : null}
              <ul className="pe-act-list">
                {a.readers.map((r, i) => (
                  <li key={i}><span><b>{r.who}</b>{r.isNew ? <i className="pe-act-tag">New reader</i> : null}</span><em>{r.visits === 1 ? "1 visit" : `${r.visits} visits`}, {r.time}{r.device ? `, ${r.device}` : ""}. Last {r.last}.</em></li>
                ))}
              </ul>
            </section>
            {a.sections.length ? (
              <section className="p3-card m-tabbed">
                <p className="m-eyebrow tab">Time on each section</p>
                <ul className="pe-act-rows">{a.sections.map((x, i) => <li key={i}><span>{x.label}{x.pricing ? <i className="pe-act-tag">Pricing</i> : null}</span><b className="pe-act-t">{x.time}</b></li>)}</ul>
              </section>
            ) : null}
            {a.pricing || a.plans.length || a.addons.length ? (
              <section className="p3-card m-tabbed">
                <p className="m-eyebrow tab">Pricing</p>
                {a.pricing ? <p className="pe-act-strong">{a.pricing}</p> : null}
                {a.plans.length ? <ul className="pe-act-rows">{a.plans.map((x, i) => <li key={i}><span>{x.label}</span><b>{x.words}</b></li>)}</ul> : null}
                {a.addons.length ? <><p className="pe-act-sub">Add-ons</p><ul className="pe-act-rows">{a.addons.map((x, i) => <li key={i}><span>{x.label}</span><b>{x.words}</b></li>)}</ul></> : null}
              </section>
            ) : null}
            {a.form || a.downloads ? (
              <section className="p3-card m-tabbed">
                <p className="m-eyebrow tab">Accepting</p>
                {a.form ? <p className="pe-act-strong">{a.form}</p> : null}
                {a.downloads ? <p className="p3-note">{a.downloads}</p> : null}
              </section>
            ) : null}
          </>
        )}
        {a ? <p className="p3-note pe-act-foot">Only you see this. Their page tells them, near its foot: &ldquo;{a.disclosure}&rdquo; Your own visits, previews and Present never count.</p> : null}
      </div>
    </aside>
  );
}
