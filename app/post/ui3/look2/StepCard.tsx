"use client";

/**
 * The path's next step on Home (RN_LOOK_HOME; words: stepAsks.ts, pictures: stepPics.tsx): what to do and its buttons on the left, what the
 * member gets on the right, and the quiet count of the 11 steps under it.
 */
import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { ServiceIcon, type Service } from "../../../ui/ServiceIcon";
import type { Offer } from "@/lib/visitors/asks";
import type { JourneyStep } from "../../journey";
import { startGoogle, useGoogleSaid } from "../../network/Network";
import { useNetwork } from "../../network/useNetwork";
import onDemand from "../../onDemand";
import { useApp } from "../../shell/pages";
import { askOf, emailLine, STEP_ASK, type PathKey } from "../../stepAsks";
import { openMarket } from "../Market";
import { STEP_PIC } from "./stepPics";
import "./homeCard.css";
import "./stepCard.css";

const ImportPicker = onDemand((loading) => dynamic(() => import("../ImportPicker").then((m) => m.ImportPicker), { ssr: false, loading }));

const Go = ({ children, icon, second = false, onClick }: { children: ReactNode; icon?: Service; second?: boolean; onClick: () => void }) => (
  <button type="button" className={`m-btn ${second ? "m-btn-secondary" : "m-btn-primary"}`} onClick={onClick} data-step-go>
    {icon ? <ServiceIcon service={icon} size={20} /> : null}
    {children}
  </button>
);

/** Connect Google goes straight to Google when it can (as the picker does), else the picker opens at that source. */
export function NetworkGo({ due, quiet = false, file = "Add LinkedIn file" }: { due: boolean; /** The page's lime button is another (the new Home). */ quiet?: boolean; file?: string }) {
  const { me } = useApp();
  const net = useNetwork();
  const said = useGoogleSaid();
  const [pick, setPick] = useState<"google" | "linkedin" | null>(null);
  const files = !!me.started?.filesOn;
  const google = !me.started?.networkOff;
  const first = due || !google ? "linkedin" : "google";
  const goGoogle = () => (net.view?.configured && !said && (!net.view.google || net.view.google.status === "reconnect") ? startGoogle() : setPick("google"));
  const li = files ? <Go key="li" icon="linkedin" second={quiet || first !== "linkedin"} onClick={() => setPick("linkedin")}>{file}</Go> : null;
  const goo = google ? <Go key="g" icon="google" second={quiet || first !== "google"} onClick={goGoogle}>Connect Google</Go> : null;
  return (
    <>
      {first === "google" ? [goo, li] : [li, goo]}
      {pick ? <ImportPicker start={pick} onClose={() => setPick(null)} backLabel="Back to Home" /> : null}
    </>
  );
}

export function StepCard({ step, notNow, all = false, onAll }: { step: JourneyStep; notNow: (id: Offer) => void; /** See all steps is open under the card. */ all?: boolean; onAll: () => void }) {
  const c = useApp();
  const k = step.key as PathKey;
  const a = STEP_ASK[k];
  const j = c.start.journey;
  const run = () => (k === "explore" ? c.openPage("warm") : k === "pipeline" ? openMarket(c, { at: "target", why: null }) : c.start.runJourney(k));
  const Pic = STEP_PIC[k];
  return (
    <section className="hc sc" aria-labelledby="hc-h" data-home-card="step" data-home-step={k}>
      <div className="hc-l">
        <span className={`hc-tab ${a.tone ?? ""}`}>{a.tab}</span>
        <h2 id="hc-h">{a.head}</h2>
        <p>{k === "unlock" ? emailLine(c.me.plan?.freeEmails) : a.line}</p>
        <div className="hc-go">
          {k === "network" ? <NetworkGo due={step.wait === "due"} /> : <Go icon={k === "slack" ? "slack" : undefined} onClick={run}>{a.go}</Go>}
          <button type="button" className={k === "network" ? "dl-link" : "m-btn m-btn-secondary"} onClick={() => notNow(askOf(k))} data-home-notnow>
            Not now
          </button>
        </div>
        <div className="sc-n">
          <span data-journey-count={`${j.done}/${j.of}`}>
            <b>
              {j.done} of {j.of}
            </b>{" "}
            done
          </span>
          <button type="button" className="dl-link" aria-expanded={all} aria-controls="hc-steps" onClick={onAll} data-step-all>
            {all ? "Hide the steps" : "See all steps"}
          </button>
        </div>
      </div>
      <div className="hc-p" aria-hidden>
        <Pic />
      </div>
    </section>
  );
}
