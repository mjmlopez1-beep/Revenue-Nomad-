"use client";

/**
 * The Share panel, under the Share button. The status (Draft, Live, Accepted, Declined) with
 * Merlin's finer state beneath it; a "Set live" confirmation; once live, the link as text with Copy;
 * how long the link works; who can accept (the signer's email-code check is standard). Nothing is
 * sent from here except "Send from your Gmail", on the member's tap, and only when that is switched on.
 * Sharing stays blocked until the ready check is clear, and the reasons are listed.
 */
import { useRef, useState } from "react";
import { useLayer } from "../../../ui/layer";
import type { View3 } from "@/lib/proposals/p3/server";
import { day } from "../api";
import { Ic } from "../icons";

const DAYS: [number, string][] = [[14, "14 days"], [30, "30 days"], [60, "60 days"], [90, "90 days"], [0, "No end date"]];
const until = (days: number) => (days ? day(new Date(Date.now() + days * 86_400_000).toISOString()) : null);

export interface ShareProps {
  v: View3;
  busy: boolean;
  onClose: () => void;
  onLive: () => Promise<boolean>;
  onMark: (state: "draft" | "accepted" | "declined") => void;
  onDays: (n: number) => void;
  onFix: (at: string) => void;
  onCopy: () => void;
  onGmail: () => void;
  onTitle: (t: string) => void;
}

export function SharePanel({ v, busy, onClose, onLive, onMark, onDays, onFix, onCopy, onGmail, onTitle }: ShareProps) {
  const [view, setView] = useState<"main" | "expiry" | "access">("main");
  const [drop, setDrop] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const x = v.p3;
  const live = v.state === "live";
  const accepted = !!x.accepted;
  const declined = v.state === "declined";
  const group = accepted ? "Accepted" : live ? "Live" : declined ? "Declined" : v.state === "expired" ? "Expired" : "Draft";
  const hard = v.ready.filter((r) => !r.soft);
  const br = v.preview.brand;
  const s = v.proposal.signer;
  const expiry = live && v.expiresAt ? `Link works until ${day(v.expiresAt)}` : live ? "Link never expires" : v.linkDays ? `Link works for ${v.linkDays} days once live` : "Link will never expire";
  const setLive = () => (setDrop(false), setConfirm(true));
  // On the one overlay system: Escape steps back one thing at a time (the status menu, the question, then the panel).
  const rootRef = useRef<HTMLDivElement>(null);
  useLayer(rootRef, { back: false, id: confirm ? "confirm" : "panel", tab: confirm ? "trap" : "free", onEscape: () => (confirm ? setConfirm(false) : drop ? setDrop(false) : onClose()), first: (root) => root.querySelector<HTMLElement>(confirm ? ".ps-btn.solid" : "button, input") });

  if (confirm)
    return (
      <div ref={rootRef} className="ps-modal" role="alertdialog" aria-modal="true" aria-labelledby="ps-live-h">
        <div className="ps-sheet">
          <div className="ps-art" aria-hidden><i style={{ background: br.cover }} /><b /><span><Ic n="link" s={22} /></span></div>
          <h2 id="ps-live-h">Set page to live?</h2>
          <p>When a page is live, anyone you give the link to can open it, and Merlin starts counting their views. Merlin sends it to no one.</p>
          <ul>
            <li><Ic n="lock" s={15} /> The page is fixed while live. Take it back to draft to change it.</li>
            <li><Ic n="link" s={15} /> The share link will work{v.linkDays ? ` for ${v.linkDays} days` : ", with no end date"}.</li>
            <li><Ic n="eye" s={15} /> Their views are counted. Yours and your previews never are.</li>
            <li><Ic n="mail" s={15} /> {s?.name || "The signer"} confirms {s?.email || "their email"} with a code before accepting.</li>
          </ul>
          <div className="ps-two">
            <button type="button" className="ps-btn" onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" className="ps-btn solid" autoFocus disabled={busy} onClick={async () => { await onLive(); setConfirm(false); }}>Confirm</button>
          </div>
        </div>
      </div>
    );

  return (
    <div ref={rootRef} className="ps-panel" role="dialog" aria-label="Share">
      {view === "main" ? (
        <>
          <label className="ps-title"><input defaultValue={v.proposal.title} disabled={live || accepted} aria-label="Page title" onBlur={(e) => e.target.value.trim() && e.target.value !== v.proposal.title && onTitle(e.target.value)} /><Ic n="pencil" s={14} /></label>
          <div className="ps-thumb" style={{ background: br.cover, color: br.onCover }} aria-hidden>
            <span>{v.proposal.title}</span>
            <i>For {v.proposal.company.name || "your client"}</i>
          </div>
          <div className="ps-status">
            <span className={`ps-dot ${group.toLowerCase()}`} />
            <div><b>{group}</b>{v.stateSay !== group ? <span>{v.stateSay}</span> : null}</div>
            {accepted ? null : (
              <div className="ps-split">
                {live ? <button type="button" className="ps-btn" disabled={busy} onClick={() => onMark("declined")}>Decline</button> : <button type="button" className="ps-btn solid" disabled={busy || !v.canShare} title={v.canShare ? undefined : "Clear the ready check first"} onClick={setLive}>Set live</button>}
                <button type="button" className={`ps-btn ps-caret${live ? "" : " solid"}`} aria-label="More statuses" aria-expanded={drop} onClick={() => setDrop(!drop)}>▾</button>
                {drop ? (
                  <div className="ps-drop" role="menu">
                    <button type="button" role="menuitem" disabled={group === "Draft"} onClick={() => (setDrop(false), onMark("draft"))}>Set to Draft</button>
                    <button type="button" role="menuitem" disabled={live || !v.canShare || declined} onClick={setLive}>Set to Live</button>
                    <button type="button" role="menuitem" disabled={x.stage !== "page"} onClick={() => (setDrop(false), onMark("accepted"))}>Set to Accepted</button>
                    <button type="button" role="menuitem" disabled={declined} onClick={() => (setDrop(false), onMark("declined"))}>Set to Declined</button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
          {!live && !accepted && hard.length ? (
            <div className="ps-blocked" role="status">
              <b>{hard.length === 1 ? "1 thing to settle before it can go live" : `${hard.length} things to settle before it can go live`}</b>
              {hard.map((r) => <button key={r.id} type="button" onClick={() => onFix(r.at)}>{r.label} <Ic n="chev" s={13} /></button>)}
            </div>
          ) : null}
          <button type="button" className="ps-row" onClick={() => setView("expiry")}><span className="ps-ico"><Ic n="clock" /></span><span><b>Link expiry</b><em>{expiry}</em></span><Ic n="chev" s={15} /></button>
          <button type="button" className="ps-row" onClick={() => setView("access")}><span className="ps-ico"><Ic n="lock" /></span><span><b>Access settings</b><em>Signer confirms by email code</em></span><Ic n="chev" s={15} /></button>
          {live && v.link ? (
            <>
              <p className="ps-linklabel">The client's link. Merlin has not sent it to anyone.</p>
              <p className="ps-link" aria-label="The client's link">{v.link}</p>
              <button type="button" className="ps-btn solid ps-copy" onClick={onCopy}><Ic n="link" /> Copy link</button>
              {v.gmail && <button type="button" className="ps-btn ps-copy" onClick={onGmail}><Ic n="mail" /> Send from your Gmail</button>}
              <p className="ps-views">{v.views} {v.views === 1 ? "view" : "views"}. Your own visits and previews are not counted.</p>
            </>
          ) : (
            <button type="button" className="ps-btn solid ps-copy" disabled><Ic n="link" /> {accepted ? "The link is closed: it was accepted" : "Copy link (set it live first)"}</button>
          )}
          <button type="button" className="ps-done" onClick={onClose}>Done</button>
        </>
      ) : view === "expiry" ? (
        <>
          <div className="ps-head"><button type="button" aria-label="Back" onClick={() => setView("main")}><Ic n="back" /></button><b>Link expiry</b></div>
          <p className="ps-sub">How long the client's link works after you set the page live.</p>
          <div className="ps-radios" role="radiogroup" aria-label="Link expiry">
            {DAYS.map(([n, name]) => (
              <label key={n}><input type="radio" name="ps-days" checked={v.linkDays === n} disabled={live || accepted || busy} onChange={() => onDays(n)} /><span>{name}</span><em>{n ? `until ${until(n)}, if set live today` : "it works until you take it back"}</em></label>
            ))}
          </div>
          {live ? <p className="ps-sub">It is live{v.expiresAt ? `, open until ${day(v.expiresAt)}` : ""}. Take it back to draft to change this.</p> : null}
        </>
      ) : (
        <>
          <div className="ps-head"><button type="button" aria-label="Back" onClick={() => setView("main")}><Ic n="back" /></button><b>Access settings</b></div>
          <p className="ps-sub">Anyone with the link can read the page. Only the signer can accept it.</p>
          <h4><Ic n="mail" s={15} /> Identification</h4>
          <p className="ps-who">{s?.name ? <><b>{s.name}</b>{s.title ? `, ${s.title}` : ""}<br />{s.email || "Email to confirm"}</> : "The signer is still to confirm."} <button type="button" className="pb-link" onClick={() => onFix("signer")}>Change</button></p>
          <h4><Ic n="lock" s={15} /> Security</h4>
          <label className="ps-check"><input type="checkbox" checked readOnly disabled /><span><b>Email code for the signer</b><em>On as standard. Before accepting, the signer enters a code Merlin sends to their email.</em></span></label>
        </>
      )}
    </div>
  );
}
