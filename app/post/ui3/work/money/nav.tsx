"use client";

/**
 * Where a member is inside Money, and what every screen of it shares: the page as it is now, how a tap is saved, and the way to
 * the next screen and back. MoneyTab.tsx keeps it; the screens read it with useMo().
 */
import { createContext, useContext } from "react";
import type { MoneyAnswer, MoneyOp, MoneyPage, MoveView, TermField } from "@/lib/moneyTypes";

export type Route =
  /** Money itself, or the three ways in while nothing is on file. */
  | { k: "home" }
  | { k: "start" }
  /** "Add your existing clients." */
  | { k: "add" }
  /** "How does Coppervale Health pay you?", one client after another. `ids`: Suggestion.id, in order. */
  | { k: "pay"; ids: string[]; n: number }
  | { k: "sow"; id?: string }
  | { k: "ask" }
  | { k: "year"; by?: "month" | "client"; month?: string }
  /** One client, on the list or gone. `changed`: with "Something changed" open. */
  | { k: "client"; id: string; changed?: boolean }
  /** One agreement, changed (`term`) or added (null). `at`: the line tapped, where the form opens. */
  | { k: "terms"; id: string; term: string | null; at?: TermField }
  | { k: "renewal"; id: string; months?: number; retainer?: boolean }
  | { k: "goal" }
  /** RN_BI: what they need a month, and how long winning a client takes. */
  | { k: "aim" }
  /** RN_BI: what was earned this year, and what is missing of it. */
  | { k: "earned" }
  /** RN_BI: the first visit, a step at a time. `files`: straight to the clients found in files (RN_GDRIVE). */
  | { k: "setup"; files?: true }
  /** RN_MONEY_BUILD: "Let Claude or ChatGPT start your list." `setup`: opened from the first visit's table, which it goes back to. */
  | { k: "build"; setup?: true }
  /** RN_MONEY_BUILD: "Fill in with Claude", from Earned. */
  | { k: "fill"; app: "claude" | "chatgpt"; year: number }
  /** RN_MONEY_BUILD: the table of clients by itself, with the drafts to check in it. */
  | { k: "drafts" }
  | { k: "won"; deal: string }
  /** What was agreed on a won deal, changed, or what is still missing of it. */
  | { k: "agreed"; deal: string; missing?: boolean }
  | { k: "moved"; deal: string }
  /** Several deals whose month passed together, one card each: "Go one by one". */
  | { k: "each"; ids: string[] }
  /** The cards that didn't fit on Money. */
  | { k: "moves" }
  /** The clients of one card, one line each: "24 clients can opt out in January." `id`: the card's. */
  | { k: "outs"; id: string };

export interface Mo {
  page: MoneyPage;
  /** The box is as wide as a computer's page: two columns, a table, the schedule. */
  wide: boolean;
  tabs: React.ReactNode;
  /** The look of Dec 28, 2026 (RN_BI). */
  bi: boolean;
  /** The tabs have "+ Add" beside them, which adds a client here. */
  adds: boolean;
  go: (r: Route) => void;
  /** One screen back. */
  back: () => void;
  /** Where Back goes, as its words: "Money", "12 months", "Larkfield Energy". */
  backTo: string;
  /** In place of the screen that is open: Back skips it. */
  swap: (r: Route) => void;
  home: () => void;
  /** One tap, with its toast. */
  act: (op: MoneyOp, o?: { quiet?: boolean; /** Quiet, but for what it adds to the months ahead. */ adds?: boolean; /** The screen says a refusal itself. */ own?: boolean }) => Promise<MoneyAnswer>;
  /** What a move's button does. */
  press: (m: Pick<MoveView, "id" | "client" | "deal" | "deals"> & { face?: MoveView["face"] }, b: MoveView["buttons"][number]) => void;
  toBoard: () => void;
  openDeal: (deal: string, at?: "followUp" | "lost" | "month" | "price") => void;
  addDeal: () => void;
  /** The deals: the other half of Pipeline. */
  toDeals: () => void;
  /** Companies that fit, for "Find a client". */
  findClient: () => void;
}

/** Where Money was when a company's page was opened from it, for the way back: its screens, and how far down it was. */
export const left: { stack: Route[]; at: readonly [number, number] | null } = { stack: [], at: null };

const Ctx = createContext<Mo | null>(null);
export const MoProvider = Ctx.Provider;
export function useMo(): Mo {
  const c = useContext(Ctx);
  if (!c) throw new Error("Money's screens are drawn inside MoneyTab");
  return c;
}
