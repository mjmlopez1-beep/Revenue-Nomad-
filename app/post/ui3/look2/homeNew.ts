"use client";

/** What Who's looking has for Home (RN_LOOK_HOME), read once after Home is drawn: Home never waits for it. Undefined: not here yet. Null: nothing to show. */
import { useEffect, useState } from "react";
import type { LookingHome } from "@/lib/visitors/read";
import { useApp } from "../../shell/pages";

export type HomeNews = LookingHome & { next: NonNullable<LookingHome["next"]> };
export function useHomeNews(): HomeNews | null | undefined {
  const c = useApp();
  const on = !!c.me.look2?.home;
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
