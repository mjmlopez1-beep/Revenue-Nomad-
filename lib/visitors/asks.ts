/**
 * What Home asks for, one at a time (RN_LOOK_HOME; CLAUDE.md "Every ask on Home shows its result"): each has its own Not now, kept on the
 * member's profile. Not now ends it on Home for good, and the next one has its turn the day after, on the member's own calendar. Pure.
 */
import { localDay } from "../localDay";
import { LOOK_LATER_DAYS } from "./env";

/** The visitor cards that ask for something. */
export const OFFERS = ["proof", "rest", "site", "silent"] as const;
/** The path's steps (app/post/journey.ts). Set-up's three screens are one ask, Finish set-up. */
export const STEP_ASKS = ["setup", "slack", "network", "invite", "explore", "pipeline", "unlock", "draft", "sent", "enrich"] as const;
export type Offer = (typeof OFFERS)[number] | (typeof STEP_ASKS)[number] | "drive" | /** The new Home's card that says the trial ended (RN_HOME4). */ "trial";
export const isOffer = (x: unknown): x is Offer => x === "drive" || x === "trial" || (OFFERS as readonly unknown[]).includes(x) || (STEP_ASKS as readonly unknown[]).includes(x);

export type Away = Record<string, string>;
/** What they put away, and when. The first card (HomeLook.tsx) promised to come back after LOOK_LATER_DAYS: its Not now holds for those. `final`: the new Home (RN_HOME4) never offers the website again. */
export const awayOf = (p: { lookLater?: string; lookOffers?: Away } | undefined, nowMs: number, final = false): Away => ({
  ...(p?.lookLater && (final || nowMs - Date.parse(p.lookLater) < LOOK_LATER_DAYS * 86_400_000) ? { site: p.lookLater } : {}),
  ...p?.lookOffers,
});
/** Something was put away today: nothing else is asked for until tomorrow. */
export const askedToday = (away: Away, nowMs: number, zone = "UTC"): boolean => Object.values(away).some((at) => localDay(Date.parse(at), zone) >= localDay(nowMs, zone));
export const mayOffer = (id: Offer, away: Away, nowMs: number, zone = "UTC"): boolean => !away[id] && !askedToday(away, nowMs, zone);
/** On Me: what is off Home for good, and whether today is quiet. */
export interface Asks {
  off: string[];
  quiet: boolean;
}
export const asksOf = (away: Away, nowMs: number, zone = "UTC"): Asks => ({ off: Object.keys(away), quiet: askedToday(away, nowMs, zone) });
