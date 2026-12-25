/**
 * The open pod, for the navigation around the page: PodsPage publishes it while the member is inside a pod, and the
 * shell's sidebar (ui3/Frame.tsx) draws the pod rail from it. Nothing is published on the list, Start, Join or What you
 * share, and the page clears it when it closes, so leaving the pod gives the full sidebar back.
 */
import { useSyncExternalStore } from "react";
import type { PodPageView, PodsListView } from "./api";
import type { Go, Run, Screen } from "./parts";

export interface PodNavState {
  pod: PodPageView;
  screen: Screen;
  /** Every pod of the member's and their invites, for the switcher (null while it loads). */
  list: PodsListView | null;
  go: Go;
  run: Run;
}

let state: PodNavState | null = null;
const subs = new Set<() => void>();
export const podNav = {
  get: (): PodNavState | null => state,
  set(next: PodNavState | null) {
    if (next === state) return;
    state = next;
    for (const f of subs) f();
  },
  sub(f: () => void) {
    subs.add(f);
    return () => void subs.delete(f);
  },
};
export const usePodNav = () => useSyncExternalStore(podNav.sub, podNav.get, () => null);
