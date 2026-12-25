"use client";

/**
 * What every screen of the new Pipeline shares (Pipe2.tsx holds it): the member's deals and their own day, the pages open over
 * the tabs, the sheet on top of them, and one way each to run an action and to do what a button names. A screen says which
 * (lib/pipeToday.ts TapGo, DidGo); only the holder knows how.
 */
import { createContext, useContext } from "react";
import type { Action } from "../../../../../ui/shared";
import type { Ctx, DidGo, TapGo } from "@/lib/pipeToday";
import type { LostWhy, PipelineDealAction, PipelineRec, PipelineView } from "@/lib/pipeline";
import type { useApp } from "../../../../shell/pages";
import { CoMark } from "../../parts";

/** A page over the tabs: one deal, or one question about it. */
export type Pg =
  | { k: "deal"; id: string }
  | { k: "lose"; id: string; why?: LostWhy }
  /** Not now, or another day to check back on a closed one. */
  | { k: "hold"; id: string }
  | { k: "remind"; id: string }
  | { k: "call"; id: string }
  /** When the call is. `next`: asked right after a call, for the one that follows. */
  | { k: "meet"; id: string; next?: true }
  | { k: "person"; id: string; who?: string }
  /** Which targets to write to first. `ids`: the ones they picked, whose notes come next. */
  | { k: "pick"; ids?: string[] }
  | { k: "intros" };
/** The sheet from the bottom: a short question over the page it is about. */
export type Sh =
  /** What a proposal comes to. `move`: the deal goes to Proposal with the answer, or without one. `list`: one of several to finish, so the next comes after it. */
  | { k: "terms"; id: string; move?: true; list?: true }
  | { k: "signed"; id: string }
  | { k: "month"; id: string }
  | { k: "value"; id: string }
  | { k: "seat"; id: string }
  | { k: "note"; id: string; note: string | null }
  | { k: "stage"; id: string }
  /** Asked after "They said yes" on a call. */
  | { k: "yes"; id: string }
  | { k: "more"; id: string }
  | { k: "remove"; id: string }
  | { k: "clear" }
  | { k: "wrote" }
  | { k: "uncounted" };

export type P2Act = Action | PipelineDealAction;
export interface Host {
  c: ReturnType<typeof useApp>;
  view: PipelineView;
  deals: readonly PipelineRec[];
  x: Ctx;
  phone: boolean;
  /** Money's tab is on for this member (moneySlot.ts). */
  money: boolean;
  /** This card, or the page or sheet ("page"), is being saved now: its buttons wait. */
  busy: (key: string) => boolean;
  deal: (id: string) => PipelineRec | undefined;
  go: (p: Pg) => void;
  /** The next question in place of this one. */
  swap: (p: Pg) => void;
  step: () => void;
  shut: () => void;
  sheet: (s: Sh | null) => void;
  /** Run it, say what happened, with Undo. `quiet`: the page says a refusal itself. */
  act: (a: P2Act, o?: { key?: string; quiet?: boolean }) => Promise<{ ok: boolean; message: string }>;
  tap: (go: TapGo, r: PipelineRec | null, o?: { recs?: readonly PipelineRec[]; key?: string }) => void;
  did: (go: DidGo, r: PipelineRec | null, o?: { recs?: readonly PipelineRec[]; key?: string }) => void;
  /** Email: the first note at Target or on a closed deal, else the follow-up. */
  write: (r: PipelineRec) => void;
  won: (id: string) => void;
  pass: (company: string) => void;
  add: () => void;
  list: () => void;
  /** The member's way in at a company, as a sentence: "Dana can introduce you." Null until its record is read. */
  head: (company: string) => string | null;
}
export const HostCtx = createContext<Host | null>(null);
export function useHost(): Host {
  const h = useContext(HostCtx);
  if (!h) throw new Error("useHost outside the new Pipeline");
  return h;
}

/** A company as the member may read it, in a sentence and by itself. */
export const nameOf = (r: Pick<PipelineRec, "name">) => r.name ?? "this company";
export const titleOf = (r: Pick<PipelineRec, "name">) => r.name ?? "Locked company";
/** The longest name a card's headline keeps on one line, on the narrowest card there is. */
const NAME_FITS = 16;
/** A card's headline with the company's name kept together: "Is the Larkfield Energy" over "deal still real?". */
export const whole = (title: string, r?: Pick<PipelineRec, "name"> | null): string => (r?.name && r.name.length <= NAME_FITS ? title.split(r.name).join(r.name.replace(/\s+/g, "\u00a0")) : title);
/** Who a deal is with, by first name: "Priya". Null when someone else there wrote back (PipelineRec.other): the company is named, never the one written to. */
export const firstOf = (r: PipelineRec) => (r.other ? null : r.to.name?.trim().split(/\s+/)[0] ?? null);

export function Mark({ r, s = 42 }: { r: PipelineRec; s?: number }) {
  const { c } = useHost();
  return <CoMark i={c.byId.get(r.company) ?? null} name={titleOf(r)} s={s} />;
}
