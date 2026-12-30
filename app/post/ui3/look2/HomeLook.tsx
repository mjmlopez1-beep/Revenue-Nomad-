"use client";

/**
 * Home's card for Who's looking (RN_LOOK2): not set up yet, one small card with Not now (away for 30 days); companies in the last 7 days,
 * the two that looked last and the one next step; none, nothing at all. Read on its own after Home is drawn, so Home never waits for it.
 */
import { useEffect, useMemo, useState } from "react";
import { useToast } from "../../../ui/shared";
import type { LookingHome } from "@/lib/visitors/read";
import { dayWord, kindTitle, seeNames } from "@/lib/visitors/words";
import { openPlans } from "../../Billing";
import { usePipeline } from "../../pipelineStore";
import { useApp } from "../../shell/pages";
import { setCrystalView } from "../crystalView";
import { dealOf, stepWords } from "../dealState";
import { FromVisit } from "../LookNote";
import { Logo, nameOf } from "../Looking";
import { useNextStep } from "../NextStep";
import { mainOpens } from "./Look2";
import { readWords } from "./model";
import "../looking.css";
import "./look2.css";

export function HomeLook() {
  const c = useApp();
  const toast = useToast();
  const [v, setV] = useState<LookingHome | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch("/api/visitors/mine?home=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: LookingHome | null) => live && setV(j), () => {});
    return () => {
      live = false;
    };
  }, [c.me.plan?.name]);
  const first = v?.rows[0] ?? null;
  const ids = useMemo(() => (first?.id && !first.shut && !first.locked ? [first.id] : []), [first]);
  const step = useNextStep(ids);
  const pipe = usePipeline(false).view;
  if (!v || gone) return null;
  const see = () => (setCrystalView("looking"), c.openPage("radar"));
  if (!v.ready && !v.n) {
    if (c.me.look2?.later) return null;
    const later = (on: boolean) => c.act({ type: "settings", lookLater: on }, { quiet: true });
    return (
      <section className="lk-detail l2-home" aria-labelledby="l2-home-h" data-home-look="new">
        <span className="lk-tab">Who&apos;s looking</span>
        <h2 id="l2-home-h">{v.rn ? "See which companies look at you." : "See which companies look at your website."}</h2>
        <div className="l2-home-go">
          <button type="button" className="m-btn m-btn-primary" onClick={see}>
            Set it up
          </button>
          <button
            type="button"
            className="lk-text"
            onClick={() => (setGone(true), void later(true).then((r) => (r.ok ? toast("Merlin will offer it again in 30 days.", false, { action: { label: "Undo", onClick: () => (setGone(false), void later(false)) } }) : setGone(false))))}
          >
            Not now
          </button>
        </div>
      </section>
    );
  }
  if (!v.n) return null;
  const free = v.plan?.name === "free";
  const rec = first?.id ? step.records.get(first.id) ?? null : null;
  const deal = first?.id ? dealOf(pipe?.entries, first.id) : null;
  const named = first && !first.locked && first.id && !first.shut ? first : null;
  const unnamed = v.rows.filter((r) => r.locked).length;
  return (
    <>
      <section className="lk-detail l2-home" aria-labelledby="l2-home-h" data-home-look="companies">
        <span className="lk-tab">Who&apos;s looking</span>
        <h2 id="l2-home-h">{v.n === 1 ? "1 company" : `${v.n} companies`} looked at you this week.</h2>
        <ul>
          {v.rows.map((r) => {
            const i = r.id ? c.byId.get(r.id) ?? null : null;
            return (
              <li key={r.key}>
                <Logo r={r} i={i} s={42} />
                <span>
                  <b>{r.locked ? kindTitle(r.about) : nameOf(r, i)}</b>
                  <small>{readWords(r)}</small>
                </span>
                <time dateTime={r.latest}>{dayWord(r.latest!, v.today)}</time>
              </li>
            );
          })}
        </ul>
        {free && unnamed ? (
          <button type="button" className="m-btn m-btn-primary" onClick={() => openPlans("looking")}>
            {seeNames(v.n)}
          </button>
        ) : named ? (
          <button type="button" className="m-btn m-btn-primary" onClick={() => (mainOpens(rec, deal) ? c.openCompany(named.id!) : step.go(named.id!))}>
            {mainOpens(rec, deal) ? `Open ${named.name}` : `${stepWords(rec, deal) ?? "Write a note"}${rec && named.name ? ` at ${named.name}` : ""}`}
          </button>
        ) : null}
        <button type="button" className={`m-btn ${(free && unnamed) || named ? "m-btn-secondary" : "m-btn-primary"}`} onClick={see}>
          {v.n === 1 ? "See the page" : `See all ${v.n}`}
        </button>
      </section>
      <FromVisit.Provider value>{step.sheet}</FromVisit.Provider>
    </>
  );
}
