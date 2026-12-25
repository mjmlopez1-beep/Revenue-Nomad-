"use client";

/**
 * Share a case study (Pro, lib/caseShare): the Share button on a ready case in Evidence Bank opens
 * this sheet. The member makes one link per prospect (who it's for, and if they like, their company
 * and email), copies it or opens their own email with it, and sees each link's opens ("Opened twice,
 * 4 min total, last Tuesday"). The client is named on the page unless the member turns on "Hide the
 * client's name". A link can be turned off at any time. Merlin never sends anything.
 *
 * Off Pro the sheet says what sharing is and the way to get it (never a dead control).
 */
import { useCallback, useEffect, useState } from "react";
import { useToast } from "../../../../../ui/shared";
import { openPlans } from "../../../../Billing";
import { HowThis } from "../../../../HowThis";
import type { Study } from "../../../../evidence/types";
import { forwardLine, opensLine, reachedLine, type LinkView } from "@/lib/caseShare/types";
import { Drawer, Failed, Gate, More, Skel, St, Switch } from "../../parts";
import { WIc } from "../../icons";
import * as api from "./api";
import { BuyerSheet } from "./BuyerSheet";
import "./share.css";

const tz = () => -new Date().getTimezoneOffset();

export function ShareButton({ study, onOpen }: { study: Study; onOpen: (s: Study) => void }) {
  return (
    <button type="button" className="w-link cs3-share" data-share-case={study.id} onClick={() => onOpen(study)}>
      <WIc n="link" /> Share
    </button>
  );
}

/** `kit`: the new page and a link for each buyer (RN_PULSE_CASE, ./BuyerSheet.tsx). */
export function ShareSheet({ kit, ...p }: { study: Study; onClose: () => void; kit?: boolean }) {
  return kit ? <BuyerSheet {...p} /> : <LinkSheet {...p} />;
}

function LinkSheet({ study, onClose }: { study: Study; onClose: () => void }) {
  const toast = useToast();
  const [links, setLinks] = useState<LinkView[] | null>(null);
  const [gate, setGate] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [hide, setHide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const title = study.title || study.client.name || study.client.label;
  const clientName = study.client.name || "";

  const load = useCallback(async () => {
    const r = await api.listLinks(study.id);
    if (api.failed(r)) return setErr(r.error);
    setErr(null);
    if (!r.canUse) return setGate(r.plan ?? "Sharing a case study is on Pro.");
    setGate(null);
    setLinks(r.links);
  }, [study.id]);
  useEffect(() => void load(), [load]);

  const put = (l: LinkView) => setLinks((xs) => [l, ...(xs ?? []).filter((y) => y.id !== l.id)]);
  const make = async () => {
    if (busy) return;
    if (!name.trim()) return toast("Add who it's for.", true);
    setBusy(true);
    const r = await api.createLink({ caseId: study.id, name, company, email, hideClient: hide });
    setBusy(false);
    if (api.failed(r)) return r.status === 403 ? setGate(r.error) : toast(r.error, true);
    put(r);
    setMade(r.id);
    setName("");
    setCompany("");
    setEmail("");
    setHide(false);
    if (await api.copyWords(r.url)) toast(`${r.to.name}'s link is copied.`);
  };
  const copy = async (l: LinkView) => toast((await api.copyWords(l.url)) ? `${l.to.name}'s link is copied.` : "Copy didn't work. Select the link and copy it.", false);
  const change = async (l: LinkView, x: { on?: boolean; hideClient?: boolean }, said: string) => {
    const r = await api.changeLink(l.id, x);
    if (api.failed(r)) return toast(r.error, true);
    put(r);
    toast(r.resend && r.url !== l.url ? `${r.to.name} needs the new link.` : said);
  };
  const remove = async (l: LinkView) => {
    const r = await api.removeLink(l.id);
    if (api.failed(r)) return toast(r.error, true);
    setLinks((xs) => (xs ?? []).filter((y) => y.id !== l.id));
    toast(`${l.to.name}'s link is removed.`);
  };

  const head = (
    <>
      <h2 className="m-h3">Share this case study</h2>
      <p className="m-small cs3-sub">{title}</p>
    </>
  );

  if (gate)
    return (
      <Drawer head={head} onClose={onClose} label="Share this case study">
        <div data-share-gate>
          <Gate title="Sharing is on Pro" onPlans={() => openPlans("billing")} cta="See Pro">
            Send each prospect their own link and see when they read it.
          </Gate>
        </div>
      </Drawer>
    );

  return (
    <Drawer head={head} onClose={onClose} label="Share this case study" wide>
      {err ? <Failed what="Your links" error={err} retry={() => void load()} /> : null}
      <form
        className="cs3-new m-tabbed"
        data-share-new
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <p className="m-eyebrow tab forest">New link</p>
        <label className="w-field">
          <span>Who is it for?</span>
          <input className="w-in" value={name} maxLength={80} placeholder="Their name, like Dana Park" autoComplete="off" required onChange={(e) => setName(e.target.value)} data-autofocus />
        </label>
        <div className="cs3-two">
          <label className="w-field">
            <span>Their company (optional)</span>
            <input className="w-in" value={company} maxLength={120} placeholder="Acme or acme.com" autoComplete="off" onChange={(e) => setCompany(e.target.value)} />
          </label>
          <label className="w-field">
            <span>Their email (optional)</span>
            <input className="w-in" type="email" value={email} maxLength={160} placeholder="dana@acme.com" autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
          </label>
        </div>
        <div className="cs3-hide">
          <div>
            <b>Hide the client&apos;s name</b>
            <small>{hide ? `The page says "${study.client.label}".` : clientName ? `The page names ${clientName}.` : `The page says "${study.client.label}".`}</small>
          </div>
          <Switch on={hide} set={setHide} label="Hide the client's name" />
        </div>
        <button type="submit" className="m-btn m-btn-primary cs3-make" disabled={busy}>
          <WIc n="link" /> {busy ? "Making the link" : "Make their link"}
        </button>
        <HowThis>Each prospect gets their own link, so you see who opened it, for how long and how far they read. The page tells them you see when it is opened. Merlin never sends it: copy it, or email it yourself.</HowThis>
      </form>

      <div className="cs3-list" data-share-links>
        <h3 className="m-h3">{links && links.length ? `${links.length === 1 ? "1 link" : `${links.length} links`}` : "Links"}</h3>
        {!links ? (
          <Skel rows={2} line="Loading your links" />
        ) : !links.length ? (
          <p className="m-small">No link yet. Make one for each prospect.</p>
        ) : (
          <ul>
            {links.map((l) => {
              const reach = reachedLine(l.reached);
              const fwd = forwardLine(l.newReaders);
              return (
                <li key={l.id} className={`cs3-link${made === l.id ? " made" : ""}${l.on ? "" : " off"}`} data-link={l.id}>
                  <div className="cs3-link-h">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <b className="cs3-name">{l.to.name}</b>
                      {l.to.company ? <small className="cs3-co">{l.to.company}</small> : null}
                    </div>
                    <St tone={!l.on ? "" : l.opens ? "forest" : "gold"}>{!l.on ? "Off" : l.opens ? "Opened" : "Not opened"}</St>
                  </div>
                  <p className="cs3-opens" data-opens>
                    {l.on ? opensLine(l, Date.now(), tz()) : "Turned off. The page says it's no longer shared."}
                  </p>
                  {l.on && (reach || fwd) ? <p className="cs3-more">{[reach, fwd].filter(Boolean).join(" · ")}</p> : null}
                  {l.hideClient ? <p className="cs3-more">Client name hidden</p> : null}
                  <div className="cs3-acts">
                    {l.on ? (
                      <>
                        <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={() => void copy(l)}>
                          <WIc n="copy" /> Copy link
                        </button>
                        <a className="m-btn m-btn-sm m-btn-secondary" href={api.emailHref(l, title)}>
                          <WIc n="mail" /> Email it
                        </a>
                        <a className="m-btn m-btn-sm m-btn-ghost" href={l.url} target="_blank" rel="noopener noreferrer">
                          <WIc n="eye" /> Preview
                        </a>
                      </>
                    ) : (
                      <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => void change(l, { on: true }, `${l.to.name}'s link is on again.`)}>
                        Turn it on
                      </button>
                    )}
                    <More
                      label={`More for ${l.to.name}'s link`}
                      items={() =>
                        l.on
                          ? [
                              { t: l.hideClient ? "Name the client" : "Hide the client's name", icon: "eye", go: () => void change(l, { hideClient: !l.hideClient }, l.hideClient ? "The page names the client." : "The page hides the client's name.") },
                              "-",
                              { t: "Turn off the link", icon: "stop", danger: true, go: () => void change(l, { on: false }, `${l.to.name}'s link is off.`) },
                            ]
                          : [{ t: "Remove the link", icon: "trash", danger: true, go: () => void remove(l) }]
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Drawer>
  );
}
