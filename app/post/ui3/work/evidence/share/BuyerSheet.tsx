"use client";

/**
 * A link for each buyer (RN_PULSE_CASE, lib/caseShare): who it is for makes that buyer's own link, and each link says when it
 * was opened and which parts were read. One field, so nobody's address is asked. The member copies the link and sends it
 * themselves: Merlin never does. Turning a link off works at once.
 */
import { useCallback, useEffect, useState } from "react";
import { useToast } from "../../../../../ui/shared";
import { useApp } from "../../../../shell/pages";
import { openPlans } from "../../../../Billing";
import { HowThis } from "../../../../HowThis";
import type { Study } from "../../../../evidence/types";
import { addressWords, buyerHead, buyerLine, firstOf, partBars, possessive, shortTime, whoFor, type CasePage, type LinkView } from "@/lib/caseShare/types";
import { CaseDoc } from "@/app/c/CaseDoc";
import { Drawer, Failed, Gate, More, Skel, Switch } from "../../parts";
import { WIc } from "../../icons";
import * as api from "./api";
import "./share.css";
import "./buyer.css";

const tz = () => -new Date().getTimezoneOffset();

export function BuyerSheet({ study, onClose }: { study: Study; onClose: () => void }) {
  const c = useApp();
  const toast = useToast();
  const [links, setLinks] = useState<LinkView[] | null>(null);
  const [gate, setGate] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [who, setWho] = useState("");
  const [named, setNamed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<CasePage | null>(null);
  const client = study.client.name || study.client.label;
  const me = firstOf(c.me.name);
  const reviewer = study.rn?.review?.by ? firstOf(study.rn.review.by) : null;

  const load = useCallback(async () => {
    const r = await api.listLinks(study.id);
    if (api.failed(r)) return setErr(r.error);
    setErr(null);
    setGate(!r.canUse);
    setLinks(r.links);
  }, [study.id]);
  useEffect(() => void load(), [load]);

  const put = (l: LinkView) => setLinks((xs) => ((xs ?? []).some((y) => y.id === l.id) ? (xs ?? []).map((y) => (y.id === l.id ? l : y)) : [l, ...(xs ?? [])]));
  const buyer = whoFor(who);
  const make = async () => {
    if (busy || !buyer.name) return;
    setBusy(true);
    const r = await api.createLink({ caseId: study.id, name: buyer.name, company: buyer.company, hideClient: !named });
    setBusy(false);
    if (api.failed(r)) return r.status === 403 ? setGate(true) : toast(r.error, true);
    put(r);
    setWho("");
    toast((await api.copyWords(r.url)) ? `${possessive(firstOf(r.to.name))} link is copied` : `${possessive(firstOf(r.to.name))} link is ready to copy`);
  };
  const copy = async (l: LinkView) => {
    const ok = await api.copyWords(l.url);
    toast(ok ? `${possessive(firstOf(l.to.name))} link is copied` : "Copy didn't work, so open the page and copy its address", !ok);
  };
  const change = async (l: LinkView, x: { on?: boolean; hideClient?: boolean }, said: string) => {
    const r = await api.changeLink(l.id, x);
    if (api.failed(r)) return toast(r.error, true);
    put(r);
    // The address with the client's name in it has ended.
    toast(r.resend && r.url !== l.url ? `${firstOf(r.to.name)} needs the new link` : said);
  };
  const remove = async (l: LinkView) => {
    const r = await api.removeLink(l.id);
    if (api.failed(r)) return toast(r.error, true);
    setLinks((xs) => (xs ?? []).filter((y) => y.id !== l.id));
    toast(`${possessive(firstOf(l.to.name))} link is removed`);
  };
  const preview = async () => {
    const r = await api.pageOf(study.id, !named);
    if (api.failed(r)) return toast(r.error, true);
    setPage(r);
  };

  const label = "Share this case study";
  if (page?.case && page.from)
    return (
      <Drawer
        label="The page a buyer sees"
        onClose={() => setPage(null)}
        wide
        head={
          <button type="button" className="w-link" onClick={() => setPage(null)}>
            Back to links
          </button>
        }
      >
        <div className="by-page" data-page-preview>
          <CaseDoc c={page.case} f={page.from} talk={<span className="cd-talk">Talk to {page.from.first}</span>} />
        </div>
      </Drawer>
    );

  const head = (
    <>
      <h2 className="m-h3">A link for each buyer</h2>
      <p className="m-small cs3-sub">{study.title || client}</p>
    </>
  );
  if (gate)
    return (
      <Drawer head={head} onClose={onClose} label={label}>
        <div data-share-gate>
          <Gate title="Sharing is on Pro" onPlans={() => openPlans("billing")} cta="See Pro">
            Each buyer gets their own link, and you see when they read it.
          </Gate>
        </div>
      </Drawer>
    );

  const words = addressWords(named ? study.client.name : "", buyer.name);
  const host = typeof window === "undefined" ? "" : window.location.host;
  return (
    <Drawer head={head} onClose={onClose} label={label} wide>
      {err ? <Failed what="Your links" error={err} retry={() => void load()} /> : null}
      <form
        className="m-panel m-tabbed by-card"
        data-share-new
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <p className="m-eyebrow tab forest">New link</p>
        <h3 className="m-h3" id="by-who">
          Who is it for?
        </h3>
        <input className="w-in" value={who} maxLength={140} placeholder="Dana at Larkfield Energy" aria-labelledby="by-who" autoComplete="off" onChange={(e) => setWho(e.target.value)} data-autofocus />
        {buyer.name ? (
          <p className="m-small by-url" data-url>
            {host}/c/{words ? `${words}-` : ""}…
          </p>
        ) : null}
        <div className="by-named">
          <span>Name {client} on the page</span>
          <Switch on={named} set={setNamed} label={`Name ${client} on the page`} />
        </div>
        <button type="submit" className="m-btn m-btn-primary by-wide" disabled={busy || !buyer.name}>
          <WIc n="copy" /> {busy ? "Making the link" : buyer.name ? `Copy ${possessive(firstOf(buyer.name))} link` : "Copy the link"}
        </button>
        <button type="button" className="m-btn m-btn-secondary by-wide" onClick={() => void preview()}>
          <WIc n="eye" /> See the page
        </button>
        <HowThis>Every buyer gets their own link, so you see who opened it and what they read. The page says that you can see it, and you send the link yourself.</HowThis>
      </form>

      {!links && !err ? <Skel rows={2} line="Loading your links" /> : null}
      {(links ?? []).map((l) => {
        const bars = partBars(l.parts, me, reviewer);
        const first = firstOf(l.to.name);
        const under = buyerLine(l);
        return (
          <section key={l.id} className="m-panel m-tabbed by-card" data-link={l.id} aria-label={`${possessive(first)} link`}>
            <p className={`m-eyebrow tab ${!l.on ? "grey" : l.askedAt ? "am" : "forest"}`}>{!l.on ? "Off" : l.opens || l.askedAt ? "Opened" : "Not opened"}</p>
            <h3 className="m-h3" data-opens>
              {buyerHead(l, Date.now(), tz())}
            </h3>
            {under ? <p className="m-small by-sub">{under}</p> : null}
            {bars.length ? (
              <ul className="by-bars">
                {bars.map((b) => (
                  <li key={b.name}>
                    <span>
                      {b.name}
                      <em>{shortTime(b.secs)}</em>
                    </span>
                    <i style={{ width: `${Math.round(b.share * 100)}%` }} aria-hidden="true" />
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="by-acts">
              {l.on && l.opens && !l.resend ? (
                <a className="m-btn m-btn-primary" href={api.emailHref(l, study.title || client)}>
                  <WIc n="mail" /> Write to {first}
                </a>
              ) : l.on ? (
                <button type="button" className="m-btn m-btn-primary" onClick={() => void copy(l)}>
                  <WIc n="copy" /> Copy the link
                </button>
              ) : (
                <button type="button" className="m-btn m-btn-secondary" onClick={() => void change(l, { on: true }, `${possessive(first)} link is on`)}>
                  Turn it on
                </button>
              )}
              <More
                label={`More for ${possessive(first)} link`}
                items={() =>
                  l.on
                    ? [
                        ...(l.opens && !l.resend ? [{ t: "Copy the link", icon: "copy" as const, go: () => void copy(l) }] : []),
                        { t: "Open the page", icon: "eye", go: () => void window.open(l.url, "_blank", "noopener,noreferrer") },
                        { t: l.hideClient ? "Name the client" : "Hide the client's name", icon: "eye", go: () => void change(l, { hideClient: !l.hideClient }, l.hideClient ? "The page names the client" : "The page hides the client's name") },
                        "-",
                        { t: "Turn off the link", icon: "stop", danger: true, go: () => void change(l, { on: false }, `${possessive(first)} link is off`) },
                      ]
                    : [{ t: "Remove the link", icon: "trash", danger: true, go: () => void remove(l) }]
                }
              />
            </div>
          </section>
        );
      })}
    </Drawer>
  );
}
