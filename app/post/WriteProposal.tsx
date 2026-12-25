"use client";

/**
 * "Write a proposal" on a company record: opens Proposals (Proposals.tsx) with this company
 * picked, to choose a template. Small on purpose: the record's own sections are other builders'.
 *
 * It also keeps what Proposals reads once when it opens, since the page's own code arrives after
 * the table has rewritten the address: the company picked here, and ?pr= (a proposal to open, from
 * the connector's edit link).
 */
import { IconPencil } from "../ui/shared";
import type { CoInfo } from "./model";
import { useUi } from "./ui";
import "./proposals.css";
import { proposalsSoonNow } from "@/lib/soon";

const START = typeof window !== "undefined" ? window.location.search : "";
let startUsed = false;
let want: string | null = null;

/**
 * The proposal the address opened with (?p=proposals&pr=ID), until the page has opened it
 * (startDone): the page can mount twice while the table loads.
 */
export function startProposal(): string | null {
  const q = new URLSearchParams(startUsed ? "" : START);
  return q.get("p") === "proposals" ? q.get("pr") : null;
}
export const startDone = () => {
  startUsed = true;
  want = null;
};
/**
 * The company "Write a proposal" was pressed on, until the page has opened on it (startDone). Read, never taken:
 * React can start drawing the page, drop that try and draw it again, and a company taken by the first is lost.
 */
export const peekWantCompany = () => want;
/** The member is on another page now: a company they asked for and walked away from never opens later. */
export const dropWantCompany = () => {
  want = null;
};

/**
 * Evidence Bank's "Use in a new proposal": the cases picked there (two at most, Proof's most) go
 * into the next proposal started, as its Proof. Read by the start (peekWantCases) and let go once
 * the proposal is made or the start is closed (dropWantCases).
 */
let wantCases: string[] | null = null;
export const peekWantCases = () => wantCases;
export const dropWantCases = () => {
  wantCases = null;
};
/** Open Proposals on a new proposal whose Proof starts with these Evidence Bank cases (for this company, when one was matched). */
export function proposalWithCases(ui: { openPage: (p: "proposals") => void }, caseIds: string[], companyId?: string | null) {
  wantCases = [...new Set(caseIds)].slice(0, 2);
  want = companyId ?? null;
  ui.openPage("proposals");
}

/** Open Proposals with a proposal started for this company (its public id), as "Write a proposal" does. */
export function proposalFor(ui: { openPage: (p: "proposals") => void }, companyId: string) {
  want = companyId;
  ui.openPage("proposals");
}

export function WriteProposal({ i }: { i: CoInfo }) {
  const ui = useUi();
  // Proposals "Coming soon" (lib/soon.ts): nothing here leads into the builder.
  if (proposalsSoonNow()) return null;
  return (
    <div className="tp-dsec pp-write">
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          want = i.c.id;
          ui.openPage("proposals");
        }}
      >
        <IconPencil /> Write a proposal
      </button>
      <span className="pp-write-s">From templates that won, sent for signature from Merlin.</span>
    </div>
  );
}
