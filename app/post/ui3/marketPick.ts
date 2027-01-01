"use client";

/**
 * Which of Your market's sets Companies lists (owner retest, Dec 21, 2026: every "Show all" opened the same 226
 * companies). "Show all N" on a drill-down opens Companies on exactly that set: the number (?mk=target, likely, active or
 * moves) and, for Likely to need you, the reason picked (?mw=hiredFn, hiredBefore or signal), kept in the address so a
 * reload, Back or a shared link opens the same list. The shell keeps both keys while Companies is on screen
 * (TradingPost.tsx placeUrl). Nothing in the address: Companies' own lists.
 */
import { FUNNEL_KEYS, WHY_KEYS, type FunnelKey, type MarketPick, type WhyKey } from "@/lib/marketFunnel";
import { filterToUrl } from "../urlFilter";

export const MARKET_PARAM = "mk";
export const MARKET_WHY_PARAM = "mw";

/** The set an address names, or null. */
export function pickOfSearch(search: string): MarketPick | null {
  const q = new URLSearchParams(search);
  const at = q.get(MARKET_PARAM);
  if (!at || !(FUNNEL_KEYS as readonly string[]).includes(at)) return null;
  const why = q.get(MARKET_WHY_PARAM);
  return { at: at as FunnelKey, why: at === "likely" && why && (WHY_KEYS as readonly string[]).includes(why) ? (why as WhyKey) : null };
}

/** The set a "Show all" just asked for, taken once by Companies as it opens. */
let pending: MarketPick | null = null;
export const askMarketPick = (p: MarketPick) => void (pending = p);

/** What Companies opens on: a "Show all" just tapped, else the address's set (a reload, Back, a shared link). */
export function peekMarketPick(): MarketPick | null {
  if (pending) return pending;
  return typeof window === "undefined" ? null : pickOfSearch(window.location.search);
}
/** Companies took the "Show all" (it is in the address now): the next visit reads the address. */
export const donePendingPick = () => void (pending = null);

/** Write the set into the current address (no new history entry), or take it out. */
export function marketPickToUrl(p: MarketPick | null): void {
  filterToUrl(MARKET_PARAM, p?.at ?? "", "");
  filterToUrl(MARKET_WHY_PARAM, p?.at === "likely" && p.why ? p.why : "", "");
}
