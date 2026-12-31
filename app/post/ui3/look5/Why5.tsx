"use client";

/** Why a company is here (RN_LOOK5), in the middle of the screen: what Merlin sees, the member's own proof, how it fits, who leads there, its next step, and Not for me. */
import { useMemo } from "react";
import { leaderOfRec } from "@/lib/read/leaderStatus";
import { proofFitLine } from "@/lib/evidence/closest";
import { proofLine } from "@/lib/look5/proof";
import { sigIsNew, type RadarSigView } from "@/lib/radar/types";
import { kindLabel, sigParts, sigShown, sigWhen, sourcesLine } from "../../crystal/crystalModel";
import { noPostingHere } from "../../model";
import { KindChip, Strength, type CRow } from "../Crystal";
import { Ic } from "../icons";
import { coLine, coTitle, fit7 } from "../model";
import { useCard, type Pass } from "./Crystal5";
import { NotForMe } from "./Out5";
import { Side5 } from "./parts";

type Fit = ReturnType<typeof fit7>;
const fitSay = (f: Fit) => (f.client ? f.client.words : !f.asked ? "Set your ideal client" : !f.of ? "Nothing on file to match yet" : !f.n ? "Outside your ideal client" : f.n < f.asked ? "Matches part of your ideal client" : "Matches your ideal client");

export function WhySide({ r, p, onClose }: { r: CRow; p: Pass; onClose: () => void }) {
  const { row, i } = r;
  const { c, fn, today } = p;
  const x = useCard(r, p);
  const lead = useMemo(() => leaderOfRec(i.c, fn), [i.c, fn]);
  const boss = fn ? i.leads.find((l) => l.fn === fn && l.kind === "full-time") : null;
  const read = i.c.leads?.teamAt;
  const sigs: RadarSigView[] = row.sigs?.length ? row.sigs : row.lines.map((line, k) => ({ kind: row.kinds[k] ?? row.kinds[0], line }));
  const fit = fit7(i, c.me);
  // The very case the server matched, said as one sentence; its own line when that case is not on the page.
  const own = row.proof ? (c.me.proof?.cases ?? []).find((y) => proofFitLine({ c: y, label: row.proof!.label }) === row.proof!.line) : null;
  return (
    <Side5
      title={row.name ?? coTitle(i)}
      className="wide"
      onClose={onClose}
      foot={
        <>
          {x.button("l5-go")}
          {x.rest}
        </>
      }
    >
      <div className="l5-tags">
        <span className="l5-sub">{coLine(i)}</span>
        <Strength row={row} today={today} />
        <KindChip group={r.group} />
      </div>
      <section>
        <h3>What Merlin sees</h3>
        <ul className="sigs">
          {sigs.map((g, k) => {
            const { what, more } = sigParts(sigShown(g, fn, lead));
            return (
              <li key={k} className={sigIsNew(g, today) ? "new" : ""}>
                <i />
                <span>
                  <b>{what}</b>
                  {more && <small className="sig-more">{more}</small>}
                  <small>{[kindLabel(g.kind, fn, lead), sigWhen(g, today) || null].filter(Boolean).join(" · ")}</small>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h3>Why it matters</h3>
        <p>{sigs.map((g) => g.whyNow).find(Boolean) ?? row.notes?.[0] ?? "Signals like these usually come before a fractional role is posted."}</p>
        {row.proof ? <p data-proof-fit={row.proof.label}>{own ? proofLine(own) : `${row.proof.line}.`}</p> : null}
      </section>
      <section className="l5-fit" data-why-fit>
        <h3>{fitSay(fit)}</h3>
        <ul className="fitlist">
          {fit.traits.map((t) => (
            <li key={t.key} className={t.on ? "on" : t.unknown ? "none" : ""}>
              <Ic n={t.on ? "check" : t.unknown ? "plus" : "x"} />
              {t.label}
              {t.unknown ? " · Not on file" : ""}
            </li>
          ))}
        </ul>
        <h3>Buying signals</h3>
        <ul className="fitlist">
          {fit.signals.map((t) => (
            <li key={t.key} className={t.on ? "on" : ""}>
              <Ic n={t.on ? "check" : "x"} />
              {t.label}
            </li>
          ))}
        </ul>
      </section>
      {fn && (boss || read) ? (
        <section data-why-leads>
          <h3>Who leads {fn} there</h3>
          <p>{boss ? `${boss.how === "members" ? "Members say" : "Their team page shows"} a full-time ${boss.role ?? `${fn} leader`}.` : `Their team page names no full-time ${fn} leader.`}</p>
        </section>
      ) : null}
      <div className="l5-foot2">
        <details>
          <summary>
            How Merlin found this
            <Ic n="down" />
          </summary>
          <p>{sourcesLine(sigs, noPostingHere(i))} Merlin never guesses when they hire, and shows no odds.</p>
        </details>
        <NotForMe i={i} name={x.name} fn={fn} onDone={onClose} />
      </div>
    </Side5>
  );
}
