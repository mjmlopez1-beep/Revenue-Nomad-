/**
 * Where Money plugs into the new Pipeline: the third tab on a phone, and a page of its own behind the "Money" button on a
 * computer. `view.money` (RN_MONEY=1 on top of RN_PIPE2=1) says whether this member has it: with either one missing, nothing on
 * Pipeline names Money, and its code is never asked for.
 */
import dynamic from "next/dynamic";
import type { ComponentType, ReactNode } from "react";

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

export const MoneyTab: ComponentType<MoneyTabProps> | null = dynamic(() => import("../../money/MoneyTab").then((m) => m.MoneyTab));
