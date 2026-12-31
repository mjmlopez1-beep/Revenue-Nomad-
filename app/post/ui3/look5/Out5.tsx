"use client";

/** Taking a company out of Crystal Ball with a reason, and bringing one back (lib/radar/out.ts), on the new pages (RN_LOOK5). */
import { useState } from "react";
import { useToast } from "../../../ui/shared";
import { OUT_WORDS, type OutReason } from "@/lib/radar/out";
import { useApp } from "../../shell/pages";
import { LeaderReport } from "../../LeaderReport";
import type { CoInfo } from "../../model";
import { useUi } from "../../ui";

export type OutAct = (id: string, op: "out" | "back" | "anyway", reason?: OutReason, name?: string) => Promise<boolean>;
/** Out, back or shown anyway: said once, with Undo, and the list read again. */
export function useOut(): OutAct {
  const c = useApp();
  const ui = useUi();
  const toast = useToast();
  const act: OutAct = async (id, op, reason, name) => {
    const r = await ui.act({ type: "radarOut", companyId: id, op, ...(reason ? { reason } : {}) }, { quiet: true, silentError: true });
    if (!r.ok) return toast(r.message || "That didn't save. Try again.", true), false;
    if (op === "out") toast(`${name ?? "This company"} left your Crystal Ball.`, false, { action: { label: "Undo", onClick: () => void act(id, "back") } });
    else toast(r.message || "Saved.");
    c.shell.radar.reload();
    return true;
  };
  return act;
}

/** "Not for me", then why. */
export function NotForMe({ i, name, fn, onDone }: { i: CoInfo; name: string | null; fn: string | null; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const out = useOut();
  const say = async (r: OutReason) => (await out(i.c.id, "out", r, name ?? undefined)) && onDone();
  if (!asking)
    return (
      <button type="button" className="l5-ln" onClick={() => setAsking(true)} data-not-for-me>
        Not for me
      </button>
    );
  return (
    <section data-why-not>
      <h3>Why not {name ?? "this company"}?</h3>
      <div className="l5-ch">
        {(["size", "kind", "known", "notnow"] as const).map((k) => (
          <button key={k} type="button" onClick={() => void say(k)} data-out={k}>
            {OUT_WORDS[k].t}
          </button>
        ))}
      </div>
      {!i.c.hidden && fn ? <LeaderReport companyId={i.c.id} fn={fn} leads={i.c.leads} from="radar" onDone={() => void say("fulltime")} /> : null}
    </section>
  );
}
