"use client";

/**
 * One system with Revenue Nomad (owner, 2026-12-22, mockup I; RN_RN_ONE, lib/rnlink): set-up's fastest path.
 *
 *   RnHello   "Welcome, Sam. Your Revenue Nomad profile is here.": one button, Use my profile, and a quiet Set up by hand.
 *             Nothing is saved before the tap; what the tap does is behind How this works.
 *   RnAsk     only when Merlin can't tell what they do from the profile: every function, one tap.
 *   RnReady   "Your Merlin is ready.": what was really added, a row each, then Show me companies (Home) or Change something
 *             (Settings, Your profile). A row shows only for what went in. The badge is Revenue Nomad's own seal, with its score.
 *
 * AutoSetup.tsx holds the steps between them (its useMine).
 */
import type { ReactNode, RefObject } from "react";
import { HowThis } from "@/app/post/HowThis";
import { Ic } from "@/app/post/ui3/icons";
import { RnBadge } from "@/app/post/rnlink/RnBadge";
import { initials } from "@/lib/initials";
import { FUNCTIONS } from "@/lib/tableFields";
import type { Icp } from "@/lib/tableTypes";
import { RN_ONE, badgeHow, badgeWords, clientsWords, helloLine, helloWords, resultsWords, type RnOne } from "@/lib/rnlink/model";
import type { RnBadgeOf } from "@/lib/rnlink/badge";
import "./rnOne.css";

type Head = RefObject<HTMLHeadingElement | null>;

export function RnHello({ first, name, one, trial, busy, err, headRef, onUse, onHand }: { first: string; name: string; one: RnOne; trial: string | null; busy: string | null; err: string | null; headRef: Head; onUse: () => void; onHand: () => void }) {
  return (
    <main className="as-step rno" data-rn-one="hello">
      <div className="rno-mid">
        <span className="rno-av" aria-hidden>
          {initials(name)}
        </span>
        <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
          {helloWords(first)}
        </h1>
        <p className="m-lede">{helloLine(one)}</p>
      </div>
      <div className="rno-foot">
        {err ? (
          <p className="as-warn" role="alert">
            {err}
          </p>
        ) : null}
        <button type="button" className="m-btn m-btn-primary as-wide" onClick={onUse} disabled={!!busy} aria-busy={!!busy}>
          {busy ?? RN_ONE.use}
        </button>
        <button type="button" className="m-btn m-btn-ghost as-wide" onClick={onHand} disabled={!!busy}>
          {RN_ONE.hand}
        </button>
        <HowThis>
          {RN_ONE.how}
          {one.badge ? ` ${badgeHow(one.badge)}` : ""}
          {trial ? ` ${trial}` : ""}
        </HowThis>
      </div>
    </main>
  );
}

export function RnAsk({ busy, err, headRef, onPick, onBack }: { busy: string | null; err: string | null; headRef: Head; onPick: (fn: string) => void; onBack: () => void }) {
  return (
    <main className="as-step rno" data-rn-one="ask">
      <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
        {RN_ONE.ask}
      </h1>
      <div className="as-fn-grid" role="group" aria-label={RN_ONE.ask}>
        {FUNCTIONS.map((f) => (
          <button key={f} type="button" className="as-fn" onClick={() => onPick(f)} disabled={!!busy}>
            {f}
          </button>
        ))}
      </div>
      {err ? (
        <p className="as-warn" role="alert">
          {err}
        </p>
      ) : null}
      {busy ? (
        <p className="m-small" role="status">
          {busy}
        </p>
      ) : null}
      <button type="button" className="as-manual" onClick={onBack} disabled={!!busy}>
        Back
      </button>
    </main>
  );
}

/** What Use my profile really added. */
export interface RnAdded {
  clients: number;
  icp: Icp | null;
  rate: string | null;
  badge: RnBadgeOf | null;
  results: number;
  /** Their function, when the tap (or their answer) set it. */
  fn: string | null;
  /** Their one line went on their card. */
  line: boolean;
  /** Seats Merlin couldn't add, in plain words. */
  notes: string[];
}

/** "SaaS, 51 to 200 people, $5M to $20M": the first value of each part, and how many more. */
export function icpWords(icp: Icp | null): string | null {
  if (!icp) return null;
  const to = (v: string) => v.replace(/\u2013/g, " to ");
  const parts = [icp.industries, icp.employees.map((v) => `${to(v)} people`), icp.revenue.map(to), icp.motion ?? [], icp.countries];
  const lead = parts.map((p) => p[0]).filter(Boolean);
  const more = [...parts, icp.sellsTo ?? [], icp.customerSize ?? [], icp.businessModel ?? [], icp.dealSize ?? [], icp.salesCycle ?? []].reduce((n, p) => n + p.length, 0) - lead.length;
  return lead.length ? `${lead.join(", ")}${more > 0 ? `, and ${more} more` : ""}` : null;
}

export function RnReady({ added, busy, headRef, onGo, onChange, more = null }: { added: RnAdded; busy: boolean; headRef: Head; onGo: () => void; onChange: () => void; /** The card of who invited them (Me.arrive.more): a quiet second link, never the main button. */ more?: { label: string; go: () => void } | null }) {
  const ideal = icpWords(added.icp);
  const rows: { k: string; ic: ReactNode; t: ReactNode; s: string }[] = [
    ...(added.clients ? [{ k: "clients", ic: added.clients, t: clientsWords(added.clients), s: RN_ONE.clients }] : []),
    ...(ideal ? [{ k: "ideal", ic: <Ic n="target" />, t: RN_ONE.ideal, s: ideal }] : []),
    ...(added.fn ? [{ k: "fn", ic: <Ic n="brief" />, t: added.fn, s: RN_ONE.fn }] : []),
    ...(added.rate ? [{ k: "rate", ic: "$", t: added.rate, s: RN_ONE.rate }] : []),
    ...(added.badge ? [{ k: "badge", ic: <RnBadge badge={added.badge.level} score={added.badge.score} px={40} />, t: badgeWords(added.badge), s: RN_ONE.badgeSub }] : []),
    ...(added.line ? [{ k: "line", ic: <Ic n="user" />, t: "One line about you", s: RN_ONE.badgeSub }] : []),
    ...(added.results ? [{ k: "results", ic: <Ic n="pencil" />, t: resultsWords(added.results), s: RN_ONE.results }] : []),
  ];
  return (
    <main className="as-step rno" data-rn-one="ready">
      <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
        {RN_ONE.ready}
      </h1>
      {rows.length ? (
        <ul className="rno-rows" aria-label="Added from your Revenue Nomad profile">
          {rows.map((r) => (
            <li key={r.k} data-rn-added={r.k}>
              <span className={`rno-ic rno-${r.k}`} aria-hidden={r.k !== "badge"}>
                {r.ic}
              </span>
              <span className="rno-t">
                <strong>{r.t}</strong>
                <span>{r.s}</span>
              </span>
              <span className="rno-ok" aria-hidden>
                <Ic n="check" />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {added.notes.map((n) => (
        <p key={n} className="m-small rno-note">
          {`Not added: ${n}`}
        </p>
      ))}
      <button type="button" className="m-btn m-btn-secondary rno-change" onClick={onChange} disabled={busy}>
        {RN_ONE.change}
      </button>
      <div className="rno-foot">
        <button type="button" className="m-btn m-btn-primary as-wide" onClick={() => onGo()} disabled={busy}>
          {RN_ONE.go}
        </button>
        {more ? (
          <button type="button" className="as-link as-slack-email" onClick={() => more.go()} disabled={busy} data-arrive>
            {more.label}
          </button>
        ) : null}
      </div>
    </main>
  );
}
