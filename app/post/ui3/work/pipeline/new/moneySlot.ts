/**
 * Where Money plugs into the new Pipeline: the third tab on a phone, and a page of its own behind the "Money" button on a
 * computer. `view.money` (RN_MONEY=1 on top of RN_PIPE2=1) says whether this member has it: with either one missing, nothing on
 * Pipeline names Money, and its code is never asked for.
 */
import dynamic from "next/dynamic";
import { Fragment, createContext, createElement as h, useContext, type ComponentType, type ReactNode } from "react";
import { Bone } from "../../../../bones";
import onDemand from "../../../../onDemand";
import { CodeMissed, Loading } from "../../../../states";

export interface MoneyTabProps {
  /** Today, Board, Money and "+ Add": Money draws it at the top of its first screen, and leaves it out on the pages inside. On a computer: the way back to the deals. */
  tabs: ReactNode;
  toBoard: () => void;
  /** The deal's own page. With `at`, on the step that button names: the note to write, why it ended, or when work starts. */
  openDeal: (dealId: string, at?: "followUp" | "lost" | "month" | "price") => void;
  addDeal: () => void;
  /** What to open at: a client, or a deal that was just signed or moved. */
  at?: { client?: string; signed?: string; moved?: string; /** RN_BI: the first visit. */ setup?: true; /** With it: files picked in Google Drive (RN_GDRIVE). */ files?: true };
  /** RN_BI: back to the deals, from the first visit and from "See in Money". */
  toDeals?: () => void;
}

/** The outline Money itself starts with (MoneyTab.tsx Waiting), in the same places. */
const BONES: [w: number | string, h: number][] = [[170, 18], [150, 42], ["auto", 24], ["auto", 300], ["auto", 150]];
const Wait = () => h("div", { role: "status", "aria-busy": true, "aria-label": "Loading Money", style: { display: "grid", gap: 12 } }, BONES.map(([w, height], k) => h(Bone, { key: k, w, h: height, soft: k > 1, style: { borderRadius: k > 2 ? 18 : 12 } })));

/** While Money's code is on its way, or can't be had, Today, Board and Money stay where they are: the page never falls back to the outline of the whole Pipeline. */
const Tabs = createContext<ReactNode>(null);
const MoneyWait = () => {
  const tabs = useContext(Tabs);
  return h(Fragment, null, tabs, useContext(CodeMissed) ? h(Loading, { line: "Loading Money", what: "Money" }) : h(Wait));
};
const Tab: ComponentType<MoneyTabProps> = onDemand((loading) => dynamic(() => import("../../money/MoneyTab").then((m) => m.MoneyTab), { ssr: false, loading }), { wait: MoneyWait });
export const MoneyTab: ComponentType<MoneyTabProps> | null = (p) => h(Tabs.Provider, { value: p.tabs }, h(Tab, p));
