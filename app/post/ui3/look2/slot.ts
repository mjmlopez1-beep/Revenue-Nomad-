/**
 * Home's one place for a card, between Today and Your targets (RN_LOOK_HOME). In this order:
 *
 *   1. a company that looked today or yesterday, or a website that went quiet: news of the day;
 *   2. what to ask for: whether emails may name people they know (asked once, as Google connects), the path's next step, then Google Drive,
 *      the Proof page or the website (none on a day the member said Not now);
 *   3. what else there is to say: a company that looked before, or visits from nobody Merlin could name.
 *
 * Pure: scripts/test-look-home.mts.
 */
import type { HomeCardData } from "@/lib/visitors/home";
import type { JourneyStep } from "../../journey";

export type Slot = { is: "news" | "offer"; card: HomeCardData } | { is: "names" } | { is: "step"; step: JourneyStep } | { is: "drive" } | null;
export interface SlotIn {
  news: HomeCardData | null;
  offer: HomeCardData | null;
  /** The name question waits for its answer (network/NameAsk.tsx). */
  names?: boolean;
  step: JourneyStep | null;
  /** Analyze Google Drive may be asked for (RN_GDRIVE). */
  drive?: boolean;
  /** Yesterday, as the visits are dated. */
  since: string;
}
export const isToday = (c: HomeCardData | null, since: string): boolean => !!c && (c.is === "silent" || (c.is === "company" && (c.row.latest ?? "") >= since));
export function slotOf({ news, offer, names, step, drive, since }: SlotIn): Slot {
  if (news && isToday(news, since)) return { is: "news", card: news };
  if (names) return { is: "names" };
  if (step) return { is: "step", step };
  if (drive) return { is: "drive" };
  if (offer) return { is: "offer", card: offer };
  return news ? { is: "news", card: news } : null;
}
