"use client";

/** Where Evidence Bank's results plug into the app (RN_EVBANK). Their code is asked for only by a member who has them (`me.evbank`). */
import dynamic from "next/dynamic";
import { useState } from "react";
import { useApp } from "../../../../shell/pages";
import { Bone } from "../../../../bones";
import onDemand from "../../../../onDemand";

const Wait = () => (
  <div role="status" aria-busy="true" aria-label="Loading Evidence Bank" style={{ display: "grid", gap: 20 }}>
    <Bone h={268} soft style={{ borderRadius: 28 }} />
    <Bone h={262} soft style={{ borderRadius: 24 }} />
  </div>
);
export const BankHome = onDemand((loading) => dynamic(() => import("./BankHome").then((m) => m.BankHome), { ssr: false, loading }), { wait: Wait });
export const None = onDemand((loading) => dynamic(() => import("./None").then((m) => m.None), { ssr: false, loading }), { wait: Wait });
export const SharePanel = onDemand((loading) => dynamic(() => import("./SharePanel").then((m) => m.SharePanel), { ssr: false, loading }));
export const EvHomeCards = onDemand((loading) => dynamic(() => import("./HomeCard").then((m) => m.EvHomeCards), { ssr: false, loading }), { wait: null });

export const noTop = () => {};
/** Home's bar about a first ("Larkfield Energy sent your first reply") waits while a card at the top is about the same company, and until those cards are in. */
export function useEvTop(): { wait: boolean; onTop: (cos: string[]) => void } {
  const { me } = useApp();
  const [cos, setCos] = useState<string[] | null>(null);
  return { wait: !!me.evbank && (!cos || (!!me.milestone && cos.includes(me.milestone.company))), onTop: setCos };
}
