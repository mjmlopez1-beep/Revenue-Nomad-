"use client";

/** What Home's one card is now (slot.ts), and Not now. Kept apart from the cards themselves (HomeSlot.tsx), which load only when one shows. */
import { useSyncExternalStore } from "react";
import { useToast } from "../../../ui/shared";
import type { Asks, Offer } from "@/lib/visitors/asks";
import { useDrive } from "../../gdrive/store";
import { useApp } from "../../shell/pages";
import { nextAsk } from "../../stepAsks";
import type { HomeNews } from "./homeNew";
import { slotOf, type Slot } from "./slot";

/** What was put away on this page: it holds before the member's view is read again. */
let put: ReadonlySet<Offer> = new Set();
const subs = new Set<() => void>();
const setPut = (id: Offer, on: boolean) => {
  put = new Set(on ? [...put, id] : [...put].filter((x) => x !== id));
  subs.forEach((f) => f());
};
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));
const none: ReadonlySet<Offer> = new Set();

/** What the member put away, with this page's own Not now. Null while RN_LOOK_HOME is off. */
export function useAsks(): Asks | null {
  const { me } = useApp();
  const mine = useSyncExternalStore(sub, () => put, () => none);
  return me.asks ? { off: [...me.asks.off, ...mine], quiet: me.asks.quiet || mine.size > 0 } : null;
}
export function useNotNow(): (id: Offer) => void {
  const c = useApp();
  const toast = useToast();
  return (id) => {
    const say = (on: boolean) => (setPut(id, on), c.act({ type: "settings", lookOffer: { id, on } }, { quiet: true }));
    void say(true).then((r) => (r.ok ? toast("That card is off Home.", false, { action: { label: "Undo", onClick: () => void say(false) } }) : setPut(id, false)));
  };
}

/** `news`: undefined while it is on its way, so a card never swaps for another as Home opens. `only`: another guide holds Home, news alone may show. */
export function useSlot(news: HomeNews | null | undefined, { only = false }: { only?: boolean } = {}): Slot {
  const c = useApp();
  const asks = useAsks();
  const { view } = useDrive(!!c.me.gdrive && !!asks && !only);
  if (!asks || news === undefined) return null;
  const step = only || c.me.plan?.afterTrial ? null : nextAsk(c.start.journey, asks);
  // Whether they have the email already is still being read: no card yet, so none swaps for another.
  if (step?.finding) return null;
  // One asked for and put away on this page: the server's next offer waits for tomorrow too.
  return slotOf({ news: put.has("silent") && news?.next.card?.is === "silent" ? null : news?.next.card ?? null, offer: only || asks.quiet ? null : news?.next.offer ?? null, step, drive: !!view?.ask && view.ready && !asks.quiet && !asks.off.includes("drive"), since: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) });
}
