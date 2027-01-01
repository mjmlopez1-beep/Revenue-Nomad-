"use client";

/** The first visit to Pipeline with Money on (RN_BI): set-up opens once, for a member with no client in Money. Answers whether "Set up" still waits. */
import { useEffect, useRef } from "react";
import { useAim } from "../../money/bi/aimStore";

export function useFirstVisit(on: boolean, open: () => void): boolean {
  const { aim, empty } = useAim(on);
  const did = useRef(false);
  const run = useRef(open);
  run.current = open;
  useEffect(() => {
    if (!on || !aim || did.current) return;
    did.current = true;
    if (empty && !aim.setup) run.current();
  }, [on, aim, empty]);
  return on && !!aim && !aim.setup?.done && (empty || !!aim.setup);
}
