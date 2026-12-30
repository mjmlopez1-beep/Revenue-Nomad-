/**
 * The path's 11 steps as Home asks for them, one at a time, each with its picture (RN_LOOK_HOME; look2/StepCard.tsx): the words the owner
 * approved, on Home's card and on See all steps. Which one is next is `nextAsk`. Pure.
 */
import { CONTACT_SAY } from "@/lib/priceWords";
import { FREE_EMAILS } from "@/lib/firstReplyWords";
import type { Asks, Offer } from "@/lib/visitors/asks";
import type { Journey, JourneyKey, JourneyStep } from "./journey";

export type PathKey = Exclude<JourneyKey, "enrich">;
export interface StepAsk {
  tab: string;
  tone?: "gold" | "dark";
  head: string;
  line: string;
  go: string;
}
export const STEP_ASK: Record<JourneyKey, StepAsk> = {
  start: { tab: "Set-up", head: "Find companies that fit you", line: "Start from what you already have.", go: "Finish set-up" },
  work: { tab: "Set-up", head: "Tell Merlin about your work", line: "Your past clients show who fits next.", go: "Finish set-up" },
  check: { tab: "Set-up", head: "Check your ideal client", line: "Merlin picks companies from this.", go: "Finish set-up" },
  slack: { tab: "Crystal Ball", tone: "gold", head: "Know when a company may need you", line: "Merlin posts it in your Slack.", go: "Connect Slack" },
  network: { tab: "Warm Paths", head: "Connect your network", line: "See who can get you into the companies you want.", go: "Connect Google" },
  invite: { tab: "Your Fractional Network", head: "Invite a fractional you know", line: "Their clients become your warm ways in.", go: "Invite fractionals" },
  explore: { tab: "Warm Paths", head: "See your best way into a company", line: "Know who to ask.", go: "See warm ways in" },
  pipeline: { tab: "Pipeline", tone: "dark", head: "Add your first target", line: "Merlin tracks it from Target to Won.", go: "Add a target" },
  unlock: { tab: "Who decides", tone: "gold", head: "Get the decision maker's email", line: `The email costs ${CONTACT_SAY}.`, go: "See the email" },
  draft: { tab: "Your targets", tone: "dark", head: "Write to the decision maker", line: "Merlin drafts the note. You check it.", go: "Write a note" },
  sent: { tab: "Your targets", tone: "dark", head: "Send your first note", line: "Merlin moves the company to Sent.", go: "Send the note" },
  // On the path of a member who finished the shorter set-up alone (journey.ts); its picture is the new Home's.
  enrich: { tab: "Credits", tone: "gold", head: "Share one fact", line: "Each fact Merlin doesn't have earns you a credit.", go: "Add a fact" },
};
/** What the email costs this member now: the trial's free ones open at companies Merlin picks (lib/firstReplyWords.ts). */
export const emailLine = (free: number | undefined): string =>
  !free ? STEP_ASK.unlock.line : free >= FREE_EMAILS ? `Your first ${FREE_EMAILS} are free at companies Merlin picks.` : `${free} free ${free === 1 ? "email" : "emails"} left at companies Merlin picks.`;

/** The ask a step belongs to: set-up's three screens share one Finish set-up, and one Not now. */
export const askOf = (k: JourneyKey): Offer => (k === "start" || k === "work" || k === "check" ? "setup" : k);
/** The step Home asks for: the path's own next one, else the first open one the member can do now. Null: nothing to ask, or not today. */
export function nextAsk(j: Pick<Journey, "steps" | "next">, asks: Asks, /** The new Home has a card for "Share one fact" too. */ fact = false): JourneyStep | null {
  // A step that is not on this member's path holds nothing back (Add your first target, once set-up added it).
  const isDone = (k: PathKey) => j.steps.find((s) => s.key === k)?.done ?? true;
  const can = (s: JourneyStep) => {
    const k = s.key as PathKey;
    if (s.done || s.wait === "waiting" || (s.key === "enrich" && !fact) || asks.off.includes(askOf(k))) return false;
    // The email, the note and the send are about a company in their pipeline, each after the one before: nobody writes to someone without an email.
    return k === "unlock" ? isDone("pipeline") : k === "draft" ? isDone("pipeline") && isDone("unlock") : k === "sent" ? isDone("pipeline") && isDone("unlock") && isDone("draft") : true;
  };
  if (asks.quiet) return null;
  const own = j.next && j.steps.find((s) => s.key === j.next!.key);
  return own && can(own) ? own : j.steps.find(can) ?? null;
}
