"use client";

/**
 * Invite the fractionals you know (Flow 1b, lib/grow.ts knownInvite). It opens by itself once after the
 * member connects Google or brings in their LinkedIn file (GET ?grow=offer), and any time from My Network
 * and Home's map tile ("Invite more fractionals").
 *
 * Only people in the member's own contacts who look like fractionals, and not members, not invited in the
 * last 90 days, not opted out, each with an address. Nothing is ticked: the button says "Invite all N",
 * or "Invite K" once boxes are ticked. Merlin sends up to 50 a day from here; the rest wait ("More
 * tomorrow"). Then "N invites sent" and See your map.
 */
import { useCallback, useEffect, useId, useState } from "react";
import type { KnownInvite } from "@/lib/grow";
import { COLD_STOP, INVITE_CONSENT, inviteButton, roomWords, sentWords } from "@/lib/growCore";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { GROW_CHECK_EVENT, INVITE_KNOWN_EVENT, loadGrowOffer, loadKnownInvite, offerSeen, sendInvites } from "../growStore";
import { takeOpenedGrow, useApp } from "../shell/pages";
import { WARM_OPENS } from "@/lib/paths/types";
import { Ic } from "./icons";
import { Av } from "./parts";
import { useDialog } from "./work/parts";
import "./grow.css";

export function InviteKnownHost() {
  const [open, setOpen] = useState<null | "asked" | "offer">(null);
  const check = useCallback(() => {
    void loadGrowOffer().then((r) => {
      if ("error" in r || !r.offer) return;
      setOpen((o) => o ?? "offer");
      // Once only for these contacts: seen as it opens.
      void offerSeen();
    });
  }, []);
  useEffect(() => {
    if (takeOpenedGrow("invite") === "known") setOpen("asked");
    else check();
    const ask = () => setOpen("asked");
    window.addEventListener(INVITE_KNOWN_EVENT, ask);
    window.addEventListener(GROW_CHECK_EVENT, check);
    return () => {
      window.removeEventListener(INVITE_KNOWN_EVENT, ask);
      window.removeEventListener(GROW_CHECK_EVENT, check);
    };
  }, [check]);
  return open ? <InviteKnown onClose={() => setOpen(null)} /> : null;
}

export function InviteKnown({ onClose, preload }: { onClose: () => void; preload?: KnownInvite }) {
  const c = useApp();
  const ref = useDialog(onClose);
  const hid = useId();
  const [data, setData] = useState<KnownInvite | null>(preload ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sent: number; waiting: number } | null>(null);
  useEffect(() => {
    if (preload) return;
    let live = true;
    void loadKnownInvite().then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setData(r);
    });
    return () => {
      live = false;
    };
  }, [preload]);
  const people = data?.people ?? [];
  const want = picked.size || people.length;
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const send = async () => {
    setBusy(true);
    setErr(null);
    const r = await sendInvites(picked.size ? [...picked] : "all");
    setBusy(false);
    if (r.error) return setErr(r.error);
    setDone({ sent: r.sent ?? 0, waiting: r.waiting ?? 0 });
    c.refresh?.();
  };
  const toMap = () => {
    onClose();
    c.openPage("network");
  };
  const room = data ? roomWords(data.room, want) : null;
  const sw = done ? sentWords(done.sent, done.waiting) : null;
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby={hid} data-invite-known>
        <div className="gw-sheet-h">
          <h2 className="m-h3" id={hid}>
            {sw ? sw.head : "Invite the fractionals you know"}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>

        {sw ? (
          <div className="gw-done" data-invites-sent>
            <span className="gw-done-mark" aria-hidden>
              <Ic n="check" />
            </span>
            <p className="gw-big">
              When they join, every company they held a seat at shows on your map as a warm path.{!c.me.openAll && !c.me.proOpens ? " Each one opens for you, free." : ""}
            </p>
            {sw.more && <p className="gw-note">{sw.more}</p>}
            <p className="gw-note">Each invite is open for 7 days, with one reminder. You both get {REFERRAL_BONUS} credits when they add their first fact.</p>
            <button type="button" className="m-btn m-btn-primary gw-wide" onClick={toMap} data-see-map>
              See your map
            </button>
          </div>
        ) : err && !data ? (
          <p className="jri-err" role="alert">
            {err}
          </p>
        ) : !data ? (
          <p className="gw-note" role="status">
            Looking through your contacts…
          </p>
        ) : !people.length ? (
          <div className="gw-empty" data-invite-none>
            <p className="gw-big">No one to invite right now.</p>
            <p className="gw-note">
              Merlin offers contacts whose title says Fractional or Interim, and people who hold a seat on Merlin, who aren&apos;t members yet and weren&apos;t invited in the last 90 days.
            </p>
            <button type="button" className="m-btn m-btn-secondary gw-wide" onClick={toMap}>
              See your map
            </button>
          </div>
        ) : (
          <>
            <p className="gw-big">
              {people.length === 1 ? "1 person in your contacts works as a fractional" : `${people.length.toLocaleString("en-US")} people in your contacts work as fractionals`} and {people.length === 1 ? "isn't" : "aren't"} on Merlin yet. {COLD_STOP} When they join, the companies they held seats at become warm paths for you.
            </p>
            {!c.me.openAll && !c.me.proOpens && (
              <p className="gw-note" data-warm-opens>
                {WARM_OPENS.invite}
              </p>
            )}
            <p className="jri-reward gw-reward">
              <Ic n="spark" />
              <span>
                You both get <b>{REFERRAL_BONUS} credits</b> when one joins and adds a first fact.
              </span>
            </p>
            <ul className="gw-people" aria-label="Fractionals you know">
              {people.map((p) => (
                <li key={p.id}>
                  <label className={`gw-person${picked.has(p.id) ? " on" : ""}`}>
                    <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                    <Av name={p.name} s={40} />
                    <span className="gw-person-t">
                      <b>{p.name}</b>
                      <span>{p.title || p.line}</span>
                      {p.title && <small>{p.line}</small>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="gw-foot">
              {room && (
                <p className="gw-room" role="status" data-more-tomorrow>
                  {room}
                </p>
              )}
              {err && (
                <p className="jri-err" role="alert">
                  {err}
                </p>
              )}
              <p className="gw-consent" data-consent>
                {INVITE_CONSENT}
              </p>
              <div className="gw-acts">
                <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy || !data.canSend} onClick={() => void send()} data-invite-many>
                  {busy ? "Sending…" : inviteButton(people.length, picked.size)}
                </button>
                <button type="button" className="m-btn m-btn-ghost gw-wide" onClick={onClose} data-skip>
                  Skip for now
                </button>
              </div>
              {!data.canSend && <p className="gw-note">Merlin can&apos;t send email right now. Try again later.</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
