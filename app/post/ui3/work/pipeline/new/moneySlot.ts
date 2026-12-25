/**
 * Where Money plugs into the new Pipeline: the third tab on a phone, and a page of its own behind the "Money" button on a
 * computer. `view.money` (RN_MONEY=1 on top of RN_PIPE2=1) says whether this member has it: with either one missing, nothing on
 * Pipeline names Money, and its code is never asked for.
 */
import dynamic from "next/dynamic";
import { Fragment, Suspense, createElement as h, type ComponentType, type ReactNode } from "react";
import { Bone } from "../../../../bones";

export interface MoneyTabProps {
  /** Today, Board, Money and "+ Add": Money draws it at the top of its first screen, and leaves it out on the pages inside. On a computer: the way back to the deals. */
  tabs: ReactNode;
  toBoard: () => void;
  /** The deal's own page. With `at`, on the step that button names: the note to write, why it ended, or when work starts. */
  openDeal: (dealId: string, at?: "followUp" | "lost" | "month") => void;
  addDeal: () => void;
  /** What to open at: a client, or a deal that was just signed or moved. */
  at?: { client?: string; signed?: string; moved?: string };
}

const Tab = dynamic(() => import("../../money/MoneyTab").then((m) => m.MoneyTab));
/** The outline Money itself starts with (MoneyTab.tsx Waiting), in the same places. */
const BONES: [w: number | string, h: number][] = [[170, 18], [150, 42], ["auto", 24], ["auto", 300], ["auto", 150]];
const Wait = () => h("div", { role: "status", "aria-busy": true, "aria-label": "Loading Money", style: { display: "grid", gap: 12 } }, BONES.map(([w, height], k) => h(Bone, { key: k, w, h: height, soft: k > 1, style: { borderRadius: k > 2 ? 18 : 12 } })));

/** While Money's code is on its way, Today, Board and Money stay where they are: the page never falls back to the outline of the whole Pipeline. */
export const MoneyTab: ComponentType<MoneyTabProps> | null = (p) => h(Suspense, { fallback: h(Fragment, null, p.tabs, h(Wait)) }, h(Tab, p));
