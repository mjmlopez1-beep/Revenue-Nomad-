"use client";
/**
 * "Share with pod", on a deal in the member's own pipeline: one tap puts that company on the pod's board at the deal's
 * stage, with the member as its owner (lib/pods op shareDeal). Nothing is shared without the tap. In one pod it goes
 * there; in several, the member picks which. A company already on that board is not added twice.
 */
import { useState } from "react";
import { act, getList } from "./api";
import "./sharepod.css";

export function SharePodButton({ company, className, say }: { company: string; className?: string; say: (text: string, bad?: boolean) => void }) {
  const [pods, setPods] = useState<{ id: string; name: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const share = async (pod: string) => {
    setBusy(true);
    try {
      say((await act({ op: "shareDeal", pod, company })).message);
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
      setPods(null);
    }
  };
  const tap = async () => {
    if (pods) return setPods(null);
    setBusy(true);
    try {
      const l = await getList();
      if (!l.pods.length) say("You're not in a pod yet. Start one in Pods.", true);
      else if (l.pods.length === 1) return await share(l.pods[0].id);
      else setPods(l.pods.map((p) => ({ id: p.id, name: p.name })));
    } catch {
      say("Merlin couldn't load your pods. Try again.", true);
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className={className} disabled={busy} aria-expanded={pods ? true : undefined} onClick={() => void tap()}>
        Share with pod
      </button>
      {pods ? (
        <div className="sp-pick" role="group" aria-label="Which pod to share with">
          <b>Pick the pod</b>
          {pods.map((p) => (
            <button key={p.id} type="button" disabled={busy} onClick={() => void share(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
