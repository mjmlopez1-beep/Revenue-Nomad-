"use client";

/** Money's start page and its one designed action (RN_PIPE_START): asked for only by a member who has them. */
import dynamic from "next/dynamic";
import onDemand from "../../../../onDemand";

const Wait = () => (
  <div role="status" aria-busy="true" aria-label="Loading Money" style={{ display: "grid", gap: 14 }}>
    <span className="mo-bone" style={{ height: 560, borderRadius: 28 }} />
    <span className="mo-bone" style={{ height: 140, borderRadius: 22 }} />
  </div>
);
export const MoneyBegin = onDemand((loading) => dynamic(() => import("./Begin").then((m) => m.MoneyBegin), { ssr: false, loading }), { wait: Wait });
export const MoneyStart = onDemand((loading) => dynamic(() => import("./Begin").then((m) => m.MoneyStart), { ssr: false, loading }), { wait: null });
