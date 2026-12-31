"use client";

/** Where the start page and the one designed action plug into Pipeline. Their code is asked for only by a member who has them (`view.start`). */
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { DealAct } from "@/lib/pipeStart";
import type { Stage } from "@/lib/pipeline";
import { Bone } from "../../../../bones";
import onDemand from "../../../../onDemand";
import { useHost } from "../new/host";

const Wait = () => (
  <div role="status" aria-busy="true" aria-label="Loading Pipeline" style={{ display: "grid", gap: 18 }}>
    <Bone h={280} soft style={{ borderRadius: 28 }} />
    <Bone h={500} soft style={{ borderRadius: 24 }} />
  </div>
);
export const Hill = onDemand((loading) => dynamic(() => import("./Hill").then((m) => m.Hill), { ssr: false, loading }), { wait: Wait });
const Act = onDemand((loading) => dynamic(() => import("./Act").then((m) => m.DealStart), { ssr: false, loading }), { wait: null });
const More = onDemand((loading) => dynamic(() => import("./Hill").then((m) => m.Suggested), { ssr: false, loading }), { wait: null });

/** The stage each stands in. */
const AT: Record<DealAct, Stage> = { first: "reach", note: "sent", follow: "replied", call: "meeting", proposal: "proposal" };
/** Suggested companies wait in Target until the member has about three of their own. */
export const OWN_ENOUGH = 3;

/** What a stage has beside its deals. */
export function useStageStart(stage: Stage): { act: ReactNode; more: ReactNode } {
  const h = useHost();
  const s = h.view.start;
  return {
    act: s?.act && AT[s.act.key] === stage ? <Act act={s.act} /> : null,
    more: s?.fresh && stage === "reach" && h.deals.length < OWN_ENOUGH ? <More own={h.deals.length} /> : null,
  };
}
/** The same across the page: over the list, and on a phone's Today. */
export function StartWide({ more }: { more?: boolean }) {
  const h = useHost();
  const s = h.view.start;
  if (!s) return null;
  return (
    <>
      {s.act && (
        <div className="ps-wide">
          <Act act={s.act} />
        </div>
      )}
      {more && s.fresh && h.deals.length < OWN_ENOUGH && <More own={h.deals.length} />}
    </>
  );
}
