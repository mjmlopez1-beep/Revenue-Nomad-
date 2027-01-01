"use client";

/**
 * What every screen of the new Pipeline shares (Pipe2.tsx holds it): the member's deals and their own day, the pages open over
 * the tabs, the sheet on top of them, and one way each to run an action and to do what a button names. A screen says which
 * (lib/pipeToday.ts TapGo, DidGo); only the holder knows how.
 */
import { firstOrFormer } from "@/lib/formerName";
import { createContext, useContext } from "react";
import type { Action } from "../../../../../ui/shared";
import type { Ctx, DidGo, TapGo } from "@/lib/pipeToday";
import type { LostWhy, PipelineDealAction, PipelineRec, PipelineView } from "@/lib/pipeline";
import type { useApp } from "../../../../shell/pages";
import { CoTile } from "../../CoTile";
import { coTitle } from "../../../model";
import { regionOf, shown } from "../../../../model";
import { withCommas } from "@/lib/withCommas";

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
  /** What a proposal comes to. `list`: one of several to finish, so the next comes after it. */
  | { k: "terms"; id: string; list?: true }
  | { k: "signed"; id: string }
  | { k: "month"; id: string }
  | { k: "value"; id: string }
  | { k: "seat"; id: string }
  /** A note, or the words kept with a call. Neither: a new note. */
  | { k: "note"; id: string; note: string | null; call?: string }
  | { k: "stage"; id: string }
  /** Asked after "They said yes" on a call. */
  | { k: "yes"; id: string }
  | { k: "more"; id: string }
  | { k: "company"; id: string }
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
  act: (a: P2Act, o?: { key?: string; quiet?: boolean; undone?: () => void }) => Promise<{ ok: boolean; message: string }>;
  /** Move it to Proposal, then ask what was proposed. The deal is there already, whatever becomes of the question. */
  propose: (r: PipelineRec, quiet?: boolean) => Promise<{ ok: boolean; message: string }>;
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

/** A company as the member may read it, in a sentence. */
export const nameOf = (r: Pick<PipelineRec, "name">) => r.name ?? "this company";
/** A company the member has not opened, by what is free to know: "A SaaS company", and "51-200 people, Colorado". */
export function lockedOf(c: Pick<ReturnType<typeof useApp>, "byId">, company: string): { title: string; facts: string } | null {
  const i = c.byId.get(company);
  if (!i) return null;
  const size = shown(i.c.cells.employees);
  const at = shown(i.c.cells.hq) ?? regionOf(i.c);
  return { title: coTitle(i), facts: [size ? `${withCommas(size).replace(/\u2013/g, "-")} people` : null, at].filter(Boolean).join(", ") };
}
/** A company by itself: its name, or what is free to know of it. */
export const titleIn = (x: Ctx, r: Pick<PipelineRec, "name" | "company">): string => r.name ?? x.locked?.(r.company)?.title ?? "A locked company";
export function useTitle(): (r: Pick<PipelineRec, "name" | "company">) => string {
  const { x } = useHost();
  return (r) => titleIn(x, r);
}
/** What else is free to know about a locked company. Null for an open one. */
export const factsLine = (h: Host, r: Pick<PipelineRec, "name" | "company">): string | null => (r.name === null && h.x.locked?.(r.company)?.facts) || null;
/** The longest name a card's headline keeps on one line, on the narrowest card there is. */
const NAME_FITS = 16;
/** A card's headline with the company's name kept together: "Is the Larkfield Energy" over "deal still real?". */
export const whole = (title: string, r?: Pick<PipelineRec, "name"> | null): string => (r?.name && r.name.length <= NAME_FITS ? title.split(r.name).join(r.name.replace(/\s+/g, "\u00a0")) : title);
/** The seat they pitch by default: the title on their own profile. Null with none there. */
export const mySeat = (h: Host): string | null => (h.c.me.title && h.c.me.title !== "Member" ? h.c.me.title : null);
/** Who a deal is with, by first name: "Priya". */
/** Their first name; nobody when someone else there wrote back (RN_FIRST_REPLY). */
export const firstOf = (r: PipelineRec) => (r.other ? null : firstOrFormer(r.to.name) || null);

export function Mark({ r, s = 42 }: { r: PipelineRec; s?: number }) {
  const { c } = useHost();
  return <CoTile i={c.byId.get(r.company) ?? null} name={r.name ?? "Locked company"} s={s} />;
}
