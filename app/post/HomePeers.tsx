"use client";

/**
 * Home's "From your peers", above Since your last visit (GET ?peers=home, lib/peers.ts peersHome):
 * referrals for the member ("Ana referred Acme to you: open Sales role, posted $9k/mo", and that
 * it opened free, when it did) with Take it, leads of theirs a peer took since they last looked, team-up asks, and new posts
 * in their circle's thread. Nothing at all when there is nothing.
 *
 * First, fractionals the member invited from a Team up or Refer it sheet who joined (JoinRec): "Sam joined
 * Merlin. Team up on Acme." with the button that opens the team-up or referral waiting for them, the
 * member's note in it. InviteJoins is that alert on its own, for the new design's Home.
 */
import { NotForMe } from "./NotForMe";
import { useContext, useEffect, useState } from "react";
import type { JoinRec, PeersHome } from "@/lib/peersCore";
import { IconChevron, IconX, timeAgo, useToast } from "../ui/shared";
import { UiCtx } from "./ui";
import { loadPeersHome, openPeersAt, peersAct, referralsPage } from "./peersStore";
import { Avatar } from "./PeerSheets";
import "./peers.css";

/** The joined alerts: one line each, the note, Open the team-up (or the referral), and Close. */
function JoinItems({ joins, onGone }: { joins: JoinRec[]; onGone: (id: string) => void }) {
  const ui = useContext(UiCtx);
  if (!ui) return null;
  const open = (j: JoinRec) => {
    onGone(j.id);
    void peersAct({ type: "peer.inviteSeen", id: j.id });
    openPeersAt(j.teamId ? { team: j.teamId } : j.passId ? { lead: j.passId } : {});
    ui.openPage(j.teamId || j.passId ? referralsPage(ui.me) : "peers");
  };
  const close = (j: JoinRec) => {
    onGone(j.id);
    void peersAct({ type: "peer.inviteSeen", id: j.id });
  };
  return (
    <>
      {joins.map((j) => (
        <li key={j.id} className="pe-lead pe-lead-new pe-joined" data-joined-alert>
          <Avatar name={j.who.name} small />
          <div className="pe-lead-main">
            <p className="pe-lead-line">
              <b>{j.line}</b>
            </p>
            {j.note && <p className="pe-lead-note">&ldquo;{j.note}&rdquo;</p>}
            <p className="pe-muted pe-lead-meta">{timeAgo(j.at)} · Your note is the first message to {j.who.first}.</p>
            <div className="pe-row">
              <button type="button" className="btn btn-pine" onClick={() => open(j)}>
                {j.intent === "team" ? "Open the team-up" : "Open the referral"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Close the alert about ${j.who.first}`} onClick={() => close(j)}>
                <IconX size={12} /> Close
              </button>
            </div>
          </div>
        </li>
      ))}
    </>
  );
}

/** The joined alerts on their own (the new design's Home). Nothing when there are none. */
export function InviteJoins() {
  const [joins, setJoins] = useState<JoinRec[]>([]);
  useEffect(() => {
    let live = true;
    void loadPeersHome().then((h) => live && setJoins(h?.joins ?? []));
    return () => {
      live = false;
    };
  }, []);
  if (!joins.length) return null;
  return (
    <section className="pe-joins" aria-label="Fractionals who joined from your invite">
      <ul className="pe-leads">
        <JoinItems joins={joins} onGone={(id) => setJoins((x) => x.filter((j) => j.id !== id))} />
      </ul>
    </section>
  );
}

export function FromYourPeers({ openCompany }: { openCompany: (id: string) => void }) {
  const ui = useContext(UiCtx);
  const toast = useToast();
  const [d, setD] = useState<PeersHome | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadPeersHome().then((h) => live && setD(h));
    return () => {
      live = false;
    };
  }, []);
  const any = !!d && (d.leads.length > 0 || d.teams.length > 0 || !!d.circle || !!d.joins?.length);
  // Seen once shown: a peer taking the member's lead shows here once.
  useEffect(() => {
    if (!any) return;
    const t = setTimeout(() => void peersAct({ type: "peer.seen" }), 4000);
    return () => clearTimeout(t);
  }, [any]);
  if (!d || !any || !ui) return null;
  const go = (w?: { team?: string; lead?: string }) => {
    if (w) openPeersAt(w);
    ui.openPage(referralsPage(ui.me));
  };
  const take = async (id: string, yes: boolean, why?: string) => {
    setBusy(id);
    const r = await peersAct({ type: "peer.answer", id, take: yes, ...(why ? { why } : {}) });
    setBusy(null);
    toast(r.message, !r.ok);
    if (r.ok) setD((x) => (x ? { ...x, leads: x.leads.filter((l) => l.id !== id) } : x));
  };
  return (
    <section className="hm-sec hm-peers" aria-labelledby="hm-peers-h">
      <h2 className="hm-h2" id="hm-peers-h">
        From your peers
      </h2>
      <ul className="pe-leads">
        {d.joins?.length ? <JoinItems joins={d.joins} onGone={(id) => setD((x) => (x ? { ...x, joins: (x.joins ?? []).filter((j) => j.id !== id) } : x))} /> : null}
        {d.leads.map((l) =>
          l.side === "to-you" ? (
            <li key={l.id} className="pe-lead pe-lead-new">
              <Avatar name={l.who.name} small />
              <div className="pe-lead-main">
                <p className="pe-lead-line">
                  <b>{l.line}</b>
                </p>
                {l.note && <p className="pe-lead-note">&ldquo;{l.note}&rdquo;</p>}
                <p className="pe-muted pe-lead-meta">{timeAgo(l.at)}
                  {l.opened ? " · Opened free for you, a gift from a peer" : ""}
                </p>
                <div className="pe-row">
                  <button type="button" className="btn btn-sm btn-pine" aria-busy={busy === l.id} onClick={() => void take(l.id, true)}>
                    Take it
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => openCompany(l.company)}>
                    Open the company
                  </button>
                  <NotForMe className="btn btn-sm btn-ghost" onPick={(why) => void take(l.id, false, why)} />
                </div>
              </div>
            </li>
          ) : (
            <li key={l.id} className="pe-lead">
              <Avatar name={l.who.name} small />
              <div className="pe-lead-main">
                <p className="pe-lead-line">
                  <b>
                    {l.who.first} took the company you referred{l.name ? `: ${l.name}` : ""}
                  </b>
                </p>
                <p className="pe-muted pe-lead-meta">{l.credited ? `You earned ${l.credited} credits. Thank you for thinking of them.` : "Thank you for thinking of them."}</p>
              </div>
            </li>
          ),
        )}
        {d.teams.map((t) => (
          <li key={t.id} className="pe-lead pe-lead-new">
            <Avatar name={t.with.name} small />
            <div className="pe-lead-main">
              <p className="pe-lead-line">
                <b>
                  {t.with.first} wants to team up on {t.name ?? (t.kind ? `a ${t.kind}` : "a company")}
                </b>
              </p>
              <p className="pe-muted pe-lead-meta">{t.me.fn && t.with.fn ? `A ${t.with.fn} and ${t.me.fn} pitch, together.` : "Two fractionals, one pitch."}</p>
              <div className="pe-row">
                <button type="button" className="btn btn-sm btn-pine" onClick={() => go({ team: t.id })}>
                  See the team space
                </button>
              </div>
            </div>
          </li>
        ))}
        {d.circle && (
          <li className="pe-lead">
            <span className="pe-av pe-av-sm" aria-hidden>
              {d.circle.unread}
            </span>
            <div className="pe-lead-main">
              <p className="pe-lead-line">
                <b>
                  {d.circle.unread === 1 ? "A new post" : `${d.circle.unread} new posts`} in {d.circle.name}
                </b>
              </p>
              {d.circle.latest && (
                <p className="pe-muted pe-lead-meta">
                  {d.circle.latest.first}: {d.circle.latest.text}
                </p>
              )}
              <button type="button" className="hm-more" onClick={() => go()}>
                Open your circle <IconChevron dir="right" size={12} />
              </button>
            </div>
          </li>
        )}
      </ul>
    </section>
  );
}
