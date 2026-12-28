"use client";

/** What Fractionals and Referrals share: the side panel, the way in (You, a fractional, a company), the quiet shapes and the credit rules. */
import type { ReactNode, Ref } from "react";
import { INVITE_EARN_RULE } from "@/lib/tableFields";
import { PASS_CREDIT, PASS_DAILY } from "@/lib/peersCore";
import type { Pic } from "@/lib/avatar";
import { HowThis } from "../../../HowThis";
import type { CoInfo } from "../../../model";
import { useApp } from "../../../shell/pages";
import { CoLink } from "../../../CoLink";
import { Av, CoMark, useDialog } from "../parts";

/** Today's card panels (a fractional's card, Your card) in a panel from the right. */
export function Side({ onClose, label, foot, children }: { onClose: () => void; label: string; /** A button that stays in view under the panel. */ foot?: ReactNode; children: ReactNode }) {
  // On the one overlay system: focus goes in, Tab stays inside, Esc closes the panel (the page stays), focus goes back.
  const ref = useDialog(onClose);
  return (
    <>
      <div className="w-drawer-scrim" onClick={onClose} />
      <div ref={ref} className="w-drawer wide cm3-side w3-host" role="dialog" aria-modal="true" aria-label={label}>
        {children}
        {foot ? <div className="cm3-foot">{foot}</div> : null}
      </div>
    </>
  );
}

/** You, the fractional, the company: the way in, as Home draws it. A locked company shows its lock and its own words. */
export function Chain({ who, title, company, i, id }: { who: { name: string; first: string; id?: string | null; pic?: Pic | null }; title?: string; company: string; i: CoInfo | null; id: string }) {
  const { me } = useApp();
  return (
    <ol className="cmx-chain" aria-label={`You, ${who.first}, ${company}`}>
      <li>
        <Av name={me.name} s={44} pic={me.picture} />
        <b>You</b>
      </li>
      <li>
        <Av name={who.name} s={44} id={who.id} pic={who.pic} />
        <b>{who.first}</b>
        {title && <small>{title}</small>}
      </li>
      <li>
        <CoLink id={id} className="cmx-chain-co" label={`Open ${company}`}>
          <CoMark i={i} name={company} s={44} />
          <b>{company}</b>
        </CoLink>
      </li>
    </ol>
  );
}

/** The place of the three cards while they are worked out: the list can stand under it already. As tall as cards whose fact takes two lines. */
export function DoorsWait({ at }: { at?: Ref<HTMLDivElement> }) {
  return (
    <div className="cmx-doors" aria-hidden data-doors-wait ref={at}>
      {[0, 1, 2].map((n) => (
        <div key={n} className="cmx-card">
          <span className="cmx-bone" style={{ width: 88, height: 26 }} />
          <span className="cmx-bone cmx-bone-line" style={{ height: 47 }} />
          <span className="cmx-bone" style={{ height: 118 }} />
          <span className="cmx-bone" style={{ height: 44 }} />
        </div>
      ))}
    </div>
  );
}

/** Quiet shapes in the place of what is on its way: the same heights as what takes their place. */
export function CpWait({ line, cards, rows = 4 }: { line: string; cards?: "doors" | "referral"; rows?: number }) {
  return (
    <div className="cmx-wait" aria-busy="true">
      <span className="w-sr" role="status">
        {line}
      </span>
      {cards === "doors" && <DoorsWait />}
      {cards === "referral" && <div className="cmx-card" style={{ height: 256 }} aria-hidden />}
      <ul className="cmx-list" aria-hidden>
        {Array.from({ length: rows }, (_, n) => (
          <li key={n}>
            <span className="cmx-bone" style={{ width: 44, height: 44, borderRadius: 99 }} />
            <span className="cmx-who">
              <span className="cmx-bone" style={{ width: 160, height: 18 }} />
              <span className="cmx-bone" style={{ width: 220, height: 14, marginTop: 6 }} />
            </span>
            <span />
            <span className="cmx-bone" style={{ width: 124, height: 44 }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Every credit rule of Community in one place, closed until asked for, from the same constants the server uses. */
export const HowCredits = () => (
  <HowThis label="How credits work">
    <ul>
      <li>Seeing fellow fractionals and messaging them never costs a credit.</li>
      <li>Invite a fractional. {INVITE_EARN_RULE}</li>
      <li>
        Refer a company that isn&apos;t your fit to a fractional. You earn {PASS_CREDIT} credits when they take it. Up to {PASS_DAILY} referrals a day.
      </li>
    </ul>
  </HowThis>
);
