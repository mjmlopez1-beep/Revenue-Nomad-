"use client";

/**
 * Settings / Connections: Clay's row (RN_CLAY, or optin for an admin; nothing renders while it is off
 * for the member), in the same list and style as Google, Slack, Granola and the others: Clay's logo,
 * one line on what it does, its status, Connect (Clay's own sign-in) or Disconnect (Merlin ends its
 * access at Clay and deletes it here; what the member's Clay found stays theirs, private).
 */
import { useEffect, useState } from "react";
import { CLAY_WORDS as W } from "@/lib/clay/types";
import { useToast } from "../../ui/shared";
import { CLAY_NOTICE_WORDS, disconnectClay, loadClay, startClay, takeClayNotice, useClay } from "../clayClient";
import { ClayIcon } from "../clay/Clay";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function ClayConnRow() {
  const { status } = useClay();
  const toast = useToast();
  const [going, setGoing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // Back from Clay's sign-in: say how it went, once.
  useEffect(() => {
    const n = takeClayNotice();
    if (n) {
      toast(CLAY_NOTICE_WORDS[n], n !== "connected");
      void loadClay(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!status?.on) return null;
  const on = status.connected;
  const broken = !!status.broken;
  const connect = () => {
    setGoing(true);
    startClay();
  };
  const disconnect = async () => {
    setBusy(true);
    const r = await disconnectClay();
    setBusy(false);
    setAsking(false);
    toast("error" in r ? r.error : r.message, "error" in r);
  };
  const pill = going && !on ? "Connecting" : on ? (broken ? "Reconnect" : "Connected") : status.ready === false ? "Not available now" : "Not connected";
  return (
    <div className="st-conn-group" role="rowgroup">
      <div className="st-conn-row" role="row" data-conn="clay" id="clay">
        <span role="cell" className="st-conn-name">
          <span className="st-tile st-tile-clay" aria-hidden>
            <ClayIcon size={20} />
          </span>
          <span className="st-two">
            <strong>Clay</strong>
            <span>Find a missing email or phone with your own Clay</span>
          </span>
        </span>
        <span role="cell" className="st-two">
          <span className={`st-pill${on && !broken ? " on" : ""}${broken ? " warn" : ""}`}>{pill}</span>
          <span className="st-faint">{on ? `${status.account ?? "Your Clay workspace"}${status.connectedAt ? ` · since ${day(status.connectedAt)}` : ""}` : W.uses}</span>
        </span>
        <span role="cell" className="st-reads">
          <span>Sends one person's full name and their company's website, when you tap Enrich with Clay</span>
          <span className="st-never">
            <strong>Never:</strong> people in California, outside the US or who opted out, or anything you didn't tap
          </span>
        </span>
        <span role="cell" className="st-feeds">
          <span className="st-feed">Emails and phones, private to you</span>
        </span>
        <span role="cell" className="st-last">
          {on ? "Uses your Clay credits, never Merlin's" : "None yet"}
        </span>
        <span role="cell" className="st-conn-acts">
          {on && !broken ? (
            !asking && (
              <button type="button" className="btn btn-sm btn-ghost st-remove" aria-label="Disconnect Clay" disabled={busy} onClick={() => setAsking(true)}>
                Disconnect
              </button>
            )
          ) : (
            <button type="button" className="btn btn-sm" aria-label={broken ? "Reconnect Clay" : "Connect Clay"} aria-busy={going} disabled={going || (!broken && status.ready === false)} onClick={connect}>
              {going ? "Opening Clay" : broken ? "Reconnect" : "Connect"}
            </button>
          )}
        </span>
      </div>
      {broken && (
        <div className="st-conn-ask" role="row">
          <div role="cell" className="st-ask">
            <span>{W.reconnect}</span>
          </div>
        </div>
      )}
      {asking && (
        <div className="st-conn-ask" role="row">
          <div role="cell" className="st-ask" aria-label="Please confirm">
            <span>Disconnect Clay? Merlin ends its access at Clay and deletes it here. What your Clay found stays yours, private.</span>
            <span className="st-ask-acts">
              <button type="button" className="btn btn-sm st-btn-red" disabled={busy} aria-busy={busy} onClick={() => void disconnect()}>
                {busy ? "Disconnecting" : "Disconnect"}
              </button>
              <button type="button" className="btn btn-sm btn-pine" autoFocus onClick={() => setAsking(false)}>
                Keep it
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
