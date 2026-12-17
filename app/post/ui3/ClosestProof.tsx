"use client";
/**
 * Closest proof (owner, 2026-12-17): on a company page, the member's ready case study closest to this company, with
 * its result. One short card: the color tab, the result as the headline, one line on what matches, then Open the case.
 * The same rule the read's "Your angle", the outreach note and the connector use (lib/evidence/closest.ts), from the
 * proof list on the member's own record (Me.proof: ready, checked cases only; a draft or a case still marked Check this
 * is never in it).
 *
 * The match reads only the company's free facts (industry, size, revenue, how it sells), so a locked company shows it
 * too, never named. Shown on Pro, the trial and Ultra (Evidence Bank is open: plan.canClose). Free never sees it. Hidden while Evidence
 * Bank is "coming soon" (RN_SOON=evidence).
 */
import { useMemo } from "react";
import { closestCase, resultWords } from "@/lib/evidence/closest";
import { evidenceSoonNow } from "@/lib/soon";
import { useApp } from "../shell/pages";
import { HowThis } from "../HowThis";
import { shown, type CoInfo } from "../model";
import { Ic } from "./icons";
import { Chip } from "./parts";
import { coName } from "./model";

const cap = (t: string) => t.replace(/^./, (x) => x.toUpperCase());
const lowFirst = (t: string) => (/^(?:A|An)\s/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** The one supporting line: what matches, at most two things, 12 words or fewer. */
export function proofMatchLine(same: string[], client: string): string {
  const what = same.slice(0, 2).map((w, k) => (k ? w.toLowerCase() : w));
  const at = lowFirst(client.replace(/[.,;]+$/, "").split(",")[0].trim());
  const line = `${what.length ? `${what.join(" and ")}. ` : ""}At ${at}.`;
  return line.split(/\s+/).length <= 12 ? line : `At ${at}.`;
}

export function ClosestProofCard({ i }: { i: CoInfo }) {
  const c = useApp();
  const me = c.me;
  const on = (!me.plan || me.plan.canClose) && !evidenceSoonNow();
  const cells = i.c.cells;
  const pick = useMemo(
    () => (on ? closestCase(me.proof?.cases, { industry: shown(cells.industry) ?? null, size: shown(cells.employees) ?? null, revenue: shown(cells.revenue) ?? null, motion: shown(cells.motion) ?? null }) : null),
    [on, me.proof, cells.industry, cells.employees, cells.revenue, cells.motion],
  );
  if (!on) return null;
  // A locked company is never named: "this company" (its free facts are what the match reads, and they show on Free too).
  const name = i.c.hidden ? "this company" : coName(i);
  return (
    <section className="m-panel m-tabbed cv-proof" aria-labelledby="cv-proof-h" data-closest-proof={pick ? pick.label : "none"}>
      <div className="m-panel-h">
        <div>
          <p className="m-eyebrow tab forest">Closest proof</p>
          <h2 className="m-h3" id="cv-proof-h" style={{ marginTop: 8 }}>
            {pick ? cap(resultWords(pick.c)) : `No case study fits ${name} yet`}
          </h2>
          {pick ? <p className="m-sub">{proofMatchLine(pick.same, pick.c.client)}</p> : null}
        </div>
        {pick ? (
          <Chip kind={pick.label === "Same" ? "forest" : "cobalt"} sm dot>
            {pick.label}
          </Chip>
        ) : null}
      </div>
      <div className="m-panel-b">
        <button type="button" className={`m-btn m-btn-sm ${pick ? "m-btn-secondary" : "m-btn-primary"}`} data-open-evidence onClick={() => c.openPage("evidence")}>
          {pick ? "Open the case" : "Add a case study"}
          <Ic n="arrow" />
        </button>
        <HowThis>
          {pick
            ? `Merlin compares your ready case studies with ${name} on industry, size, revenue and how it sells, and shows the closest one with a result. The same case is your angle in the read and the proof in your drafted note. Only you see it.`
            : `Merlin shows your closest ready case study here, with its result, once one reads Same or Close to ${name}. Drafts and cases still marked Check this are never used.`}
        </HowThis>
      </div>
    </section>
  );
}
