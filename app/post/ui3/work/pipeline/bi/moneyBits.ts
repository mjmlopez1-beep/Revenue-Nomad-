/** The two pieces of Money that Deals shows (RN_BI). Their code comes only where they are drawn: with Money off, never. */
import dynamic from "next/dynamic";
import onDemand from "../../../../onDemand";

export const ShortCell = onDemand((loading) => dynamic(() => import("../../money/bi/InDeals").then((m) => m.ShortCell), { ssr: false, loading }), { wait: null });
export const WonStand = onDemand((loading) => dynamic(() => import("../../money/bi/InDeals").then((m) => m.WonStand), { ssr: false, loading }), { wait: null });
