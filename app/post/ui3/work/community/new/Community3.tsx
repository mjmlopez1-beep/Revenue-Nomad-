"use client";

/**
 * Fractionals, Referrals and Referral partners in the look of Dec 28, 2026 (RN_COMM3, lib/ui3.ts comm3On). The same reads,
 * lists and actions as CommunityPage.tsx; the look is Deals' own (../../pipeline/bi/bi.css), and community3.css only places it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../../../shell/pages";
import { TeamSpace } from "../../../../PeerSheets";
import { takePeersWant, usePeers, useWants } from "../../../../peersStore";
import { useFractionals } from "../../../../Fractionals";
import { directoryRecords, markSelf } from "../../../../fractionalsModel";
import { toTop } from "../../../../pods/live";
import { onCommunityHome } from "../../../communityHome";
import { WorkMain } from "../../parts";
import { FractionalsView } from "../FractionalsView";
import { FractionalsTable } from "./FractionalsTable";
import { Filters3 } from "./Filters3";
import { Partners3 } from "./Partners3";
import { Referrals3 } from "./Referrals3";
import { codeHere, takeEarly } from "./early";
import "../../../../workbench/workbench.css";
import "../../../../fractionals/fractionals2.css";
import "../community.css";
import "../communityPages.css";
// In this order, as Deals has them (pipeline/new/Pipe2.tsx): whichever page opens first, the later one wins.
import "../../pipeline/new/pipe2.css";
import "../../pipeline/bi/bi.css";
import "./community3.css";

codeHere();

const onPartners = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("p") === "referrals" && new URLSearchParams(window.location.search).get("rp") === "partners";
/** Referral partners rides in the address (?p=referrals&rp=partners, kept by TradingPost.tsx placeUrl): an entry of its own, so Back returns to Referrals. */
function usePartners(on: boolean): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(onPartners);
  useEffect(() => {
    const read = () => setOpen(onPartners());
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const go = useCallback((want: boolean) => {
    if (want === onPartners()) return setOpen(want);
    const q = new URLSearchParams(window.location.search);
    q.set("p", "referrals");
    if (want) q.set("rp", "partners");
    else q.delete("rp");
    const d = window.history.state?.tpd;
    window.history.pushState({ ...window.history.state, tpd: typeof d === "number" ? d : 1, tpSheet: undefined }, "", `${window.location.pathname}?${q}${window.location.hash}`);
    setOpen(want);
  }, []);
  useEffect(() => onCommunityHome("referrals", () => go(false)), [go]);
  return [on && open, go];
}

export function Community3({ tab }: { tab: "fractionals" | "referrals" }) {
  const c = useApp();
  const { view: peers, failed: peersFailed } = usePeers();
  const { data, failed, load } = useFractionals([c.me.icp, c.me.function, c.me.fractionals, c.me.nameHidden, c.me.headline, c.me.city, c.me.leads], takeEarly);
  const [space, setSpace] = useState<string | null>(null);
  const [connected, setConnected] = useState(0);
  const [partners, goPartners] = usePartners(tab === "referrals");
  const wants = useWants();
  useEffect(() => {
    const w = takePeersWant();
    if (w?.team) setSpace(w.team);
    if (w?.view === "connected") setConnected((n) => n + 1);
  }, [wants]);
  const records = useMemo(() => markSelf(directoryRecords(data?.records ?? [], data ? (peers ?? null) : null), { name: c.me.name, fn: c.me.function }), [data, peers, c.me.name, c.me.function]);
  const openTeam = (peers?.teams ?? []).find((t) => t.id === space) ?? null;
  const root = useRef<HTMLDivElement>(null);
  const was = useRef(partners);
  useLayoutEffect(() => {
    if (was.current === partners) return;
    was.current = partners;
    toTop(root.current, window);
  }, [partners]);
  return (
    <WorkMain group="Community" title={partners ? "Referral partners" : tab === "referrals" ? "Referrals" : "Fractionals"} cls={`w3-cm w3-cm-${tab} cx3m`}>
      <div ref={root}>
        {partners ? (
          <Partners3 records={records} ready={!!data || !!failed} reload={load} back={() => goPartners(false)} />
        ) : tab === "referrals" ? (
          <Referrals3 peers={peers} records={records} failed={peersFailed} openTeam={setSpace} openPartners={() => goPartners(true)} />
        ) : (
          <FractionalsView records={records} data={data} failed={failed} load={load} peers={peers} peersFailed={!!peersFailed} startConnected={connected} look={{ Page: FractionalsTable, Filters: Filters3 }} />
        )}
        {openTeam && <TeamSpace t={openTeam} onClose={() => setSpace(null)} openCompany={c.openCompany} />}
      </div>
    </WorkMain>
  );
}
