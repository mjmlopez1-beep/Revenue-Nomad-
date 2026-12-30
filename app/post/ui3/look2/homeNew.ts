"use client";

/** What Who's looking has for Home (RN_LOOK_HOME, RN_HOME3), read once after Home is drawn: Home never waits for it. Undefined: not here yet. Null: nothing to show. */
import { useEffect, useState } from "react";
import { cardDeal } from "@/lib/visitors/lead";
import type { LookingHome } from "@/lib/visitors/read";
import { useApp } from "../../shell/pages";

export type HomeNews = LookingHome & { next: NonNullable<LookingHome["next"]> };
export function useHomeNews(): HomeNews | null | undefined {
  const c = useApp();
  const on = !!c.me.look2?.home || (!!c.me.look2 && !!c.me.home3) || (!!c.me.look2 && !!c.me.home4);
  const [v, setV] = useState<HomeNews | null | undefined>(undefined);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void fetch("/api/visitors/mine?home=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: LookingHome | null) => live && setV(j?.next ? (j as HomeNews) : null), () => live && setV(null));
    return () => {
      live = false;
    };
  }, [on, c.me.plan?.name]);
  return on ? v : null;
}

/** The lead whose card Home shows, the deal it moved, and how the card goes. What else Home says of that deal waits until it is gone. */
export function useLead(v: HomeNews | null | undefined): { lead: HomeNews | null; deal: string | null; gone: (id: string) => void } {
  const [gone, setGone] = useState<string | null>(null);
  const l = v?.next.lead;
  const on = !!l && l.id !== gone;
  return { lead: on ? v! : null, deal: on ? cardDeal(l) : null, gone: setGone };
}
