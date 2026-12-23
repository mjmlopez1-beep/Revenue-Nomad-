"use client";

/**
 * Community in the new design (owner, Dec 23, 2026): one row of tabs over the page (ui3/ViewBar.tsx): Messages,
 * Fractionals, Referrals, Pods. Each tab is one headline and what to do about it, in Home's type and cards.
 *
 *   Messages      MessagesTab.tsx
 *   Fractionals   FractionalsView.tsx: who can open a door for the member, then everyone, and who they are connected with
 *   Referrals     ReferralsView.tsx: what is waiting for them, what they referred, and the ways to work together
 *
 * Free on every plan; nothing here spends a credit but a locked company's own open, which asks first.
 * Other members' networks stay private: "In your contacts" is built from the member's own sources only.
 */
import { useEffect, useMemo, useState } from "react";
import type { FractionalRec } from "@/lib/tableTypes";
import { useApp } from "../../../shell/pages";
import { TeamSpace } from "../../../PeerSheets";
import { takePeersWant, usePeers, useWants } from "../../../peersStore";
import { useFractionals } from "../../../Fractionals";
import { directoryRecords, markSelf, seatsLine } from "../../../fractionalsModel";
import { WorkMain } from "../parts";
import { FractionalsView } from "./FractionalsView";
import { MessagesTab } from "./MessagesTab";
import { ReferralsView } from "./ReferralsView";
import "../../../workbench/workbench.css";
import "../../../fractionals/fractionals2.css";
import "./community.css";
import "./communityPages.css";

export type CommunityTab = "fractionals" | "referrals" | "messages";

export const Ui3Community = ({ tab }: { tab: CommunityTab }) => (tab === "messages" ? <MessagesTab /> : <CommunityPages tab={tab} />);

function CommunityPages({ tab }: { tab: "fractionals" | "referrals" }) {
  const c = useApp();
  const { view: peers, failed: peersFailed } = usePeers();
  const { data, failed, load } = useFractionals([c.me.icp, c.me.function, c.me.fractionals, c.me.nameHidden, c.me.headline, c.me.city, c.me.leads]);
  const [space, setSpace] = useState<string | null>(null);
  const [connected, setConnected] = useState(0);
  // Where the page before asked to land: a team's space, or the Connected list (Warm Paths' number).
  const wants = useWants();
  useEffect(() => {
    const w = takePeersWant();
    if (w?.team) setSpace(w.team);
    if (w?.view === "connected") setConnected((n) => n + 1);
  }, [wants]);
  // The one list every count of fractionals reads (fractionalsModel.ts directoryRecords), Messages' "See all N" too.
  const records = useMemo(() => markSelf(directoryRecords(data?.records ?? [], data ? (peers ?? null) : null), { name: c.me.name, fn: c.me.function }), [data, peers, c.me.name, c.me.function]);
  const openTeam = (peers?.teams ?? []).find((t) => t.id === space) ?? null;
  return (
    <WorkMain group="Community" title={tab === "referrals" ? "Referrals" : "Fractionals"} cls={`w3-cm w3-cm-${tab} cmx`}>
      {tab === "referrals" ? (
        <ReferralsView peers={peers} failed={peersFailed} openTeam={setSpace} />
      ) : (
        <FractionalsView records={records} data={data} failed={failed} load={load} peers={peers} peersFailed={!!peersFailed} startConnected={connected} />
      )}
      {openTeam && <TeamSpace t={openTeam} onClose={() => setSpace(null)} openCompany={c.openCompany} />}
    </WorkMain>
  );
}

/** "6 seats on file · 1 now": one card a person, with every seat of theirs counted on it. */
export const seatsOnFile = (r: Pick<FractionalRec, "seats">) => seatsLine(r);
