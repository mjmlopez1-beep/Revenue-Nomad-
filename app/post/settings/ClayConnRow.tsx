"use client";

/**
 * Settings / Connections: Clay's card (RN_CLAY, or optin for an admin; nothing renders while it is off
 * for the member), the same card and the same on/off switch as Google, Slack, Granola and the others
 * (owner beta, 2026-12-04: Clay was the only one with a Connect button). Off to on starts Clay's own
 * sign-in; on to off asks first, then Disconnect (Merlin ends its access at Clay and deletes it here;
 * what the member's Clay found stays theirs, private until they add it).
 */
import { useEffect, useState } from "react";
import { CLAY_WORDS as W } from "@/lib/clay/types";
import { useToast } from "../../ui/shared";
import { ConnToggle } from "../../ui/ConnToggle";
import { CLAY_NOTICE_WORDS, disconnectClay, loadClay, startClay, takeClayNotice, takeClayOpen, useClay } from "../clayClient";
import { BrandLogo } from "../../ui/BrandLogo";
import { ConnCard } from "./ConnCard";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function ClayConnRow() {
  const { status } = useClay();
  const toast = useToast();
  const [going, setGoing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  // Back from Clay's sign-in: say how it went, once.
  useEffect(() => {
    const n = takeClayNotice();
    if (n) {
      toast(CLAY_NOTICE_WORDS[n], n !== "connected");
      void loadClay(true);
    }
    // Back from Clay (or any link to ?p=settings&sec=conn&open=clay): the card opens, like the others.
    if (takeClayOpen() || n) setWanted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The card shows once Clay's status has loaded: open it then, and bring it into view.
  const shown = !!status?.on;
  useEffect(() => {
    if (!wanted || !shown) return;
    setWanted(false);
    setOpen(true);
    requestAnimationFrame(() => document.getElementById("conn-clay")?.scrollIntoView({ block: "nearest" }));
  }, [wanted, shown]);
  if (!status?.on) return null;
  const on = status.connected;
  const broken = !!status.broken;
  const unavailable = !on && status.ready === false;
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
  // A broken connection: the switch turns it on again (Clay's sign-in), never off.
  const flip = () => (going ? setGoing(false) : on && !broken ? setAsking(!asking) : connect());
  const pill = going && !on ? "Connecting" : on ? (broken ? "Reconnect" : "Connected") : unavailable ? "Not available now" : "Not connected";
  return (
    <section className="st-cgroup" aria-label="Emails and phones">
      <div className="st-cgroup-h">
        <h2>Emails and phones</h2>
        <span>Find what Merlin doesn&apos;t have, with your own account. What it finds stays private to you.</span>
      </div>
      <div className="st-ccards">
        <ConnCard
          id="clay"
          tile="clay"
          icon={<BrandLogo brand="clay" size={24} named />}
          name="Clay"
          gives="Find a missing email or phone with your own Clay"
          status={pill}
          tone={broken ? "warn" : on ? "on" : ""}
          since={on ? `${status.account ?? "Your Clay workspace"}${status.connectedAt ? ` · since ${day(status.connectedAt)}` : ""}` : W.uses}
          toggle={<ConnToggle name="Clay" on={on && !broken} pending={going && !on} busy={busy} disabled={unavailable} onFlip={flip} />}
          open={open}
          onOpen={() => (setOpen(!open), setAsking(false))}
        >
          {broken && (
            <div className="st-conn-ask">
              <div className="st-ask">
                <span>{W.reconnect}</span>
              </div>
            </div>
          )}
          {asking && (
            <div className="st-conn-ask">
              <div className="st-ask" role="group" aria-label="Please confirm">
                <span>Turn off Clay? Merlin ends its access at Clay and deletes it here. What your Clay found stays private to you until you add it.</span>
                <span className="st-ask-acts">
                  <button type="button" className="btn btn-sm st-btn-red" disabled={busy} aria-busy={busy} onClick={() => void disconnect()}>
                    {busy ? "Turning off" : "Turn off"}
                  </button>
                  <button type="button" className="btn btn-sm btn-pine" autoFocus onClick={() => setAsking(false)}>
                    Keep it on
                  </button>
                </span>
              </div>
            </div>
          )}
          {open && (
            <div className="st-conn-detail">
              <div className="st-detail">
                <div className="st-facts st-feedsbox">
                  <span className="st-kicker">WHAT IT SENDS</span>
                  <span className="st-fb-t">One person&apos;s full name and their company&apos;s website, when you tap Enrich with Clay.</span>
                  <span className="st-kicker">NEVER</span>
                  <span className="st-fb-t">People in California, outside the US or who opted out, or anything you didn&apos;t tap.</span>
                  <span className="st-kicker">WHAT IT FEEDS</span>
                  <span className="st-fb-t">Emails and phones, private to you until you add them. {on ? "Uses your Clay credits, never Merlin's." : ""}</span>
                </div>
              </div>
            </div>
          )}
        </ConnCard>
      </div>
    </section>
  );
}
