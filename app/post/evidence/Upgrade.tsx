"use client";

/**
 * Evidence Bank on Free and Pro: the upgrade screen (BUILD_PLAN part 8, Close only). The payoff
 * first (saved client results make every proposal stronger), what the page does in four points,
 * then the plan and See the Close plan. The rail already shows the Close pill; nothing here
 * reads or shows a case.
 */
import { IconCheck, IconLock } from "../../ui/shared";
import { openPlans } from "../Billing";
import { UPGRADE } from "./evidenceModel";
import { planShow } from "@/lib/soon";

export function EvidenceUpgrade({ tier }: { tier: "free" | "pro" | "close" }) {
  // While Close is hidden (lib/soon.ts planShow) Evidence Bank is on Pro: the screen names the plan a member can buy.
  const hidden = planShow().closeHidden;
  const plan = (s: string) => (hidden ? s.replace(/\bClose\b/g, "Pro") : s);
  return (
    <div className="ev-upg" data-plan={tier} data-evidence-gate>
      <div className="ev-upg-card">
        <span className="ev-upg-pill">
          <IconLock size={12} /> {hidden ? "Pro" : "Close"}
        </span>
        {/* The payoff first, then what it does, then the plan (release review 2026-12-11). */}
        <h1 className="ev-upg-title">{UPGRADE.payoff}</h1>
        <p className="ev-upg-lead">{UPGRADE.lead}</p>
        <ul className="ev-upg-points">
          {UPGRADE.points.map((x) => (
            <li key={x.h}>
              <span className="ev-upg-tick" aria-hidden>
                <IconCheck size={14} />
              </span>
              <span>
                <strong>{x.h}</strong>
                <span>{x.p}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="ev-upg-foot">
          <button type="button" className="btn btn-pine" onClick={() => openPlans("proposals")}>
            {plan(UPGRADE.cta)}
          </button>
          <span className="ev-upg-note">
            {`${plan(UPGRADE.title)}. You are on ${hidden || tier !== "pro" ? "Free" : "Pro"}. Building a case never costs credits.`}
          </span>
        </div>
      </div>
    </div>
  );
}
