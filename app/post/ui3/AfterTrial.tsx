"use client";
/**
 * Home's journey card once the trial has ended into Free (Me.plan.afterTrial, lib/afterTrial.ts). It
 * takes the journey panel's place and asks for the one thing that fits what the member did in the trial:
 *
 *   aha      the Pro card: their own trial in counts and one button to choose Pro.
 *   halfway  Connect your network first, then the Pro card.
 *   gave, quiet  the earning card: their credits, "Add a fact, earn a credit", and up to 3 easy facts
 *            only they can add (missing facts on companies where they held a seat, then companies in
 *            their pipeline).
 *
 * Every number is a real count. No discount and no offer: Pro at its own price (lib/billing/rules.ts).
 */
import { useMemo } from "react";
import { PRICES } from "@/lib/billing/rules";

/** Pro only: Close is a separate step, so this card never mentions it. */
const PRO_LINE = "Find the company before it posts and get in through the person who held the seat.";
import { EARN_LEAD } from "@/lib/afterTrial";
import { COMPANY_FILL, type CoInfo, type FactRef } from "../model";
import { EditPill } from "../ui";
import { useApp } from "../shell/pages";
import { usePipeline } from "../pipelineStore";
import { openPlans } from "../Billing";
import { fieldDef } from "@/lib/tableFields";
import { Ic } from "./icons";
import type { Me } from "@/lib/tableTypes";

type After = NonNullable<NonNullable<Me["plan"]>["afterTrial"]>;

/** The trial in counts, only the ones with something in them. */
export function trialTiles(n: After["numbers"]): { n: number; t: string }[] {
  return [
    { n: n.opened, t: n.opened === 1 ? "company opened free" : "companies opened free" },
    { n: n.notes, t: n.notes === 1 ? "note sent" : "notes sent" },
    { n: n.conversations, t: n.conversations === 1 ? "conversation opened" : "conversations opened" },
  ].filter((x) => x.n > 0);
}

/** Pro at its own price, monthly first. */
export const PRO_PRICE_LINE = `Pro is $${PRICES.month} a month, or $${PRICES.year} a year.`;
export const CHOOSE_PRO = "Choose Pro";

/** Up to 3 facts only this member can add: missing on companies where they held a seat, then companies in their pipeline. */
export function easyFacts(infos: readonly CoInfo[], pipeIds: readonly string[], max = 3): { fact: FactRef; label: string; at: string }[] {
  const out: { fact: FactRef; label: string; at: string }[] = [];
  const add = (i: CoInfo, fact: FactRef) => {
    if (out.length >= max) return;
    const f = fieldDef(fact.entity, fact.field);
    out.push({ fact, label: f?.label ?? fact.field, at: i.c.name });
  };
  const seen = new Set<string>();
  // Their own seats first: a seat's facts are its holder's alone to add, then the company's own facts there.
  for (const i of infos) {
    if (i.c.hidden || !i.engs.some((e) => e.yours)) continue;
    seen.add(i.c.id);
    for (const e of i.engs) if (e.yours) for (const f of ["function", "type", "start"]) if (e.cells[f]?.s === "empty") add(i, { entity: "engagement", id: e.id, field: f });
    for (const f of COMPANY_FILL) if (i.c.cells[f]?.s === "empty") add(i, { entity: "company", id: i.c.id, field: f });
  }
  const byId = new Map(infos.map((i) => [i.c.id, i]));
  for (const id of pipeIds) {
    const i = byId.get(id);
    if (!i || i.c.hidden || seen.has(id)) continue;
    seen.add(id);
    for (const f of COMPANY_FILL) if (i.c.cells[f]?.s === "empty") add(i, { entity: "company", id: i.c.id, field: f });
  }
  return out;
}

function ProBlock({ after, primary }: { after: After; primary: boolean }) {
  const tiles = trialTiles(after.numbers);
  return (
    <div className="at-step" data-at="pro">
      <h2>{tiles.length ? "Here is what your trial gave you" : "Pro keeps every company open"}</h2>
      {tiles.length ? (
        <ul className="at-nums" aria-label="Your trial">
          {tiles.map((x) => (
            <li key={x.t}>
              <b className="m-num">{x.n.toLocaleString("en-US")}</b>
              {x.t}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="at-lead">
        {PRO_LINE} {PRO_PRICE_LINE}
      </p>
      <div className="at-acts">
        <button type="button" className={`m-btn ${primary ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => openPlans("trial")}>
          {CHOOSE_PRO}
          <Ic n="arrow" />
        </button>
      </div>
    </div>
  );
}

export function AfterTrialCard({ after }: { after: After }) {
  const c = useApp();
  const pipe = usePipeline(false).view;
  const pipeIds = useMemo(() => (pipe?.entries ?? []).filter((e) => !["lost", "notnow"].includes(e.stage)).map((e) => e.company), [pipe]);
  const facts = useMemo(() => (after.lane === "gave" || after.lane === "quiet" ? easyFacts(c.infos, pipeIds) : []), [after.lane, c.infos, pipeIds]);
  return (
    <section className="m-panel m-tabbed at-card" aria-labelledby="at-h" data-lane={after.lane}>
      <p className="m-eyebrow tab forest" id="at-h">
        Your trial ended
      </p>
      {after.lane === "aha" ? <ProBlock after={after} primary /> : null}
      {after.lane === "halfway" ? (
        <>
          <div className="at-step" data-at="network">
            <h2>Connect your network</h2>
            <p className="at-lead">See who you know at each company on your target list, and who can introduce you. Only you see it.</p>
            <div className="at-acts">
              <button type="button" className="m-btn m-btn-primary" onClick={() => c.start.runJourney("network")}>
                Connect your network
                <Ic n="arrow" />
              </button>
            </div>
          </div>
          <ProBlock after={after} primary={false} />
        </>
      ) : null}
      {after.lane === "gave" || after.lane === "quiet" ? (
        <div className="at-step" data-at="earn">
          <p className="at-credits">
            You have <b className="m-num">{c.me.credits.toLocaleString("en-US")}</b> {c.me.credits === 1 ? "credit" : "credits"}.
          </p>
          <h2>{EARN_LEAD}</h2>
          {facts.length ? (
            <ul className="at-facts">
              {facts.map((x) => (
                <li key={`${x.fact.id}.${x.fact.field}`} className="at-fact">
                  <span className="at-fact-t">
                    <b>{x.label}</b>
                    <span>{x.at}</span>
                  </span>
                  <EditPill fact={x.fact} />
                </li>
              ))}
            </ul>
          ) : (
            <>
              <p className="at-lead">Each fact Merlin doesn&apos;t have earns a credit. Start with a seat you held.</p>
              <div className="at-acts">
                <button type="button" className="m-btn m-btn-primary" onClick={() => c.start.runJourney("enrich")}>
                  Add a seat you held
                  <Ic n="arrow" />
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Home's journey slot: after the trial ended into Free, the lane's card; otherwise the journey. */
export const afterTrialOf = (me: Me): After | null => me.plan?.afterTrial ?? null;
