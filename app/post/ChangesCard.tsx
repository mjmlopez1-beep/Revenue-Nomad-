"use client";

/**
 * One small card on Home for every change to privacy settings a member hasn't closed yet (lib/policy/changes.ts holds the
 * list): "Merlin will start recording the steps you take." and their own day while that is the only one, "Your privacy settings
 * are updated." for more. See settings opens the newest one's switch; Not now and the X do the same thing.
 * Each closes it for good. The server is told once the card is really on their screen, because what a change does may wait
 * for that (lib/policy/steps.ts).
 */
import { useEffect, useRef, useState } from "react";
import { dayFor, startWords } from "@/lib/policy/steps";
import { POLICY, dayWords, policyStarted } from "@/lib/policy/core";
import { CHANGES_CARD, POLICY_CARD, STEPS_CARD } from "@/lib/policy/words";
import { IconX } from "../ui/shared";
import { openSettings } from "./settings/at";
import type { Ui } from "./ui";
import "./network/nameAsk.css";

/** The whole of it is in the window, with nothing over it, in a tab they are looking at. */
function inView(el: Element): boolean {
  if (document.visibilityState !== "visible") return false;
  const r = el.getBoundingClientRect();
  if (!r.height || r.top < 0 || r.left < 0 || r.bottom > window.innerHeight || r.right > window.innerWidth) return false;
  const on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!on && el.contains(on);
}

/** The start mark's half of it: how long it waits for the card, and the card for it (app/post/ui3/Home.tsx). */
export const CARD_WAIT_MS = 1_500;
export const START_WAIT_MS = 6_000;

export function ChangesCard({ c, hand }: { c: Pick<Ui, "me" | "act"> & { waiting?: boolean; openPage: (p: "settings") => void }; /** Home's own save is about to go: it takes "shown" with it, and says so. */ hand?: (ids: string[]) => boolean }) {
  const [gone, setGone] = useState<string[]>([]);
  const words = useRef<HTMLDivElement>(null);
  const list = (c.me.changes ?? []).filter((x) => !gone.includes(x.id));
  const ids = list.map((x) => x.id);
  const key = ids.join();
  const act = useRef(c.act);
  act.current = c.act;
  const waiting = !!c.waiting;
  const giving = useRef(hand);
  giving.current = hand;
  useEffect(() => {
    // After the whole table is in: a write while it is on its way makes the page ask for it again (app/ui/netGuard.ts).
    if (!key || waiting) return;
    const t = setInterval(() => {
      if (!words.current || !inView(words.current)) return;
      clearInterval(t);
      if (giving.current?.(key.split(","))) return;
      void act.current({ type: "settings", changesShown: key.split(",") }, { quiet: true, silentError: true });
    }, 500);
    return () => clearInterval(t);
  }, [key, waiting]);
  if (!list.length) return null;
  // The steps are new: the card says that, and their own day (counted from now until the server has kept when they saw it). The policy
  // with them is one line under it: whoever joined before 1.9 is told both on the one card.
  const first = list.find((x) => x.id === "steps") ?? list[0];
  const steps = first.id === "steps" ? c.me.steps : null;
  const policy = list.length === 1 && list[0].id === "policy";
  const head = policy ? POLICY_CARD.head : !steps ? CHANGES_CARD.head : steps.now ? STEPS_CARD.headNow : STEPS_CARD.head;
  const lines = policy ? [policyStarted() ? POLICY_CARD.lineNow : POLICY_CARD.line(dayWords(POLICY.starts))] : !steps ? list.map((x) => x.line) : [steps.now ? STEPS_CARD.lineNow : STEPS_CARD.line(startWords(steps.from ?? dayFor(Date.now()))), ...(list.some((x) => x.id === "policy") ? [POLICY_CARD.also(policyStarted() ? null : dayWords(POLICY.starts))] : [])];
  const close = () => {
    setGone([...gone, ...ids]);
    void c.act({ type: "settings", changesClosed: ids }, { quiet: true, silentError: true });
  };
  return (
    <section className="na na-close" aria-labelledby="changes-h" data-changes-card={key}>
      <div className="na-t" ref={words}>
        <span className="na-tab">{CHANGES_CARD.tab}</span>
        <h2 className="na-h" id="changes-h">
          {head}
        </h2>
        {lines.map((x) => (
          <p className="na-l" key={x}>
            {x}
          </p>
        ))}
      </div>
      <div className="na-acts">
        <button
          type="button"
          className="m-btn m-btn-secondary"
          onClick={() => {
            close();
            openSettings(c.openPage, first.sec, null, first.row);
          }}
        >
          {CHANGES_CARD.see}
        </button>
        <button type="button" className="na-b na-no" onClick={close}>
          {CHANGES_CARD.later}
        </button>
      </div>
      <button type="button" className="na-x" aria-label={CHANGES_CARD.close} onClick={close}>
        <IconX size={18} />
      </button>
    </section>
  );
}
