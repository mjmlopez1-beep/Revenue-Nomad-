/**
 * The activation journey (CLAUDE.md "Activation is designed", owner decisions 2026-12-03): the core
 * actions that make Merlin part of a member's week, in the order CLAUDE.md lists them. Pick
 * targets, connect your network, invite a fractional, share what you know (earn a credit), spend a
 * credit on something you want, draft a note, find the email. Home leads with it and every page
 * carries its next step until each is done. It never hides on its own: a member who skips a step
 * sees it again.
 *
 * This is the one source of every step number on screen: "Step 2 of 7" on Warm Paths, People's
 * side panel, Settings and the banners that say a step is done all come from `stepOf` and
 * `stepDoneWord` below, so no two places can disagree.
 *
 * Each step says what it gives before what it takes, and is ticked only from what the member really
 * did (Me.started, Me.added, Me.unlocked, Me.invited, their pipeline as the page holds it, the seats
 * they held). Nothing new is stored, except that sending the invite message from Merlin's invite
 * sheet (share, email or copy) counts for the invite step on this device: an invite shared by text
 * has no record until the invitee joins. Opening the sheet alone never ticks it.
 *
 * Words from the owner's beta notes: "Pick your first target" (never "Pick a company"), "Connect
 * your network" (never "Connect Google" or "warm paths"), "Build your fractional community" (never
 * "a fractional you trust"), a seat you held (never "Add one thing you know"), and a note to "a
 * company you want as a client".
 */
import type { Me } from "@/lib/tableTypes";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FEATURE_NAME } from "@/lib/radar/types";

export type JourneyKey = "pipeline" | "network" | "invite" | "enrich" | "unlock" | "draft" | "email";

/** The order CLAUDE.md asks for them in. A step whose tool is off is left out; the rest keep this order. */
export const JOURNEY_ORDER: readonly JourneyKey[] = ["pipeline", "network", "invite", "enrich", "unlock", "draft", "email"];

/** The line that frames the whole path, above the steps. */
export const JOURNEY_LINE = "Pick the companies you want, get in through people you know, and reach out to win the client.";

export interface JourneyStep {
  key: JourneyKey;
  n: number;
  /** What to do, in plain words. */
  label: string;
  /** What it gives, in one line. */
  why: string;
  /** The button. */
  go: string;
  done: boolean;
}

export interface Journey {
  steps: JourneyStep[];
  done: number;
  of: number;
  /** The first step not done, or null when every one is. */
  next: JourneyStep | null;
}

export type JourneyMe = Pick<Me, "started" | "added" | "invited"> &
  Partial<Pick<Me, "unlocked" | "holdersUnlocked" | "companiesUnlocked" | "openAll" | "crystal" | "plan">>;

/** What the page knows beyond Me, read live so a step ticks the moment the member does it. */
export interface JourneyLive {
  /**
   * Companies on the target list as the page holds it (the pipeline store, including a company on
   * its way there from an Add to target list just tapped), or null before it is read. Read before
   * Me.started.pipeline, which is only as fresh as the last full view.
   */
  targets?: number | null;
  /** Seats the member held (EngagementRec.yours). Not a tick on its own: only a fact they added is. */
  seatsHeld?: number;
  /**
   * Their network as the page holds it (the LinkedIn file or a contacts file in, Google connected), so a
   * file brought in from Home's picker ticks the step at once, before Me is read again.
   */
  network?: boolean;
}

/** Pro, Close or the trial: every company opens with no credit, so credits are for email and phone. */
export const journeyPaid = (me: Pick<JourneyMe, "openAll" | "crystal" | "plan">) => !!me.openAll || me.crystal === "all" || (!!me.plan && me.plan.tier !== "free");

/** Steps done on this device (the invite message sent from the invite sheet). */
export function journeySteps(me: JourneyMe, local: ReadonlySet<JourneyKey> = new Set(), live: JourneyLive = {}): Journey {
  const st = me.started ?? { note: false, network: false };
  const targetsOn = live.targets != null ? live.targets > 0 : !!st.pipeline;
  const paid = journeyPaid(me);
  const all: (Omit<JourneyStep, "n"> & { on: boolean })[] = [
    {
      key: "pipeline",
      on: true,
      label: "Pick your first target",
      why: `${FEATURE_NAME} shows the companies likely to hire you now. Add one to your target list, the first stage of your pipeline.`,
      go: "Find a target",
      done: targetsOn,
    },
    {
      key: "network",
      on: !st.networkOff || !!st.filesOn,
      label: "Connect your network",
      why: "See who you know at each target and who can introduce you. Google, your LinkedIn connections or a contacts file. Only you see it.",
      go: "Connect your network",
      done: !!st.network || !!st.google || !!st.linkedin || !!live.network,
    },
    {
      key: "invite",
      on: true,
      label: "Build your fractional community",
      why: `Every fractional who joins brings more warm intros, and you both get ${REFERRAL_BONUS} credits when they add their first fact.`,
      go: "Invite a fractional",
      done: !!st.invite || (me.invited ?? 0) > 0 || local.has("invite"),
    },
    {
      key: "enrich",
      on: true,
      label: "Share a seat you held",
      why: "Each fact Merlin doesn't have earns you a credit. Members share what they know about past clients to help each other get in.",
      go: "Add a seat you held",
      // A fact they added (a seat they share is its facts). A seat merely linked to their name, with nothing added, is not done.
      done: (me.added ?? 0) > 0,
    },
    paid
      ? {
          key: "unlock",
          on: true,
          label: "Use a credit to get a decision maker's email",
          why: "Companies open without credits on your plan. A credit opens an email or phone number a fellow fractional added.",
          go: "Find a decision maker",
          done: (me.unlocked ?? 0) > 0,
        }
      : {
          key: "unlock",
          on: true,
          // Any open ticks it, the free company of the day as much as one paid for in credits: the step never says credits
          // were spent when none were (owner release gate 2026-12-04).
          label: "Open a company",
          why: "Its name, its website and who held each seat show, and it stays open for you.",
          go: "Open a company",
          done: (me.unlocked ?? 0) > 0 || (me.holdersUnlocked ?? 0) + (me.companiesUnlocked ?? 0) > 0,
        },
    {
      key: "draft",
      on: true,
      label: "Draft a note to someone at a company you want as a client",
      why: "Merlin drafts it in your voice, to the person who would hire you or a fractional who held a seat there. You send it yourself.",
      go: "Draft a note",
      done: !!st.drafted || !!st.note,
    },
    {
      key: "email",
      on: !!st.emailOn,
      label: "Find the email of the person you are writing to",
      why: "Your note lands in their inbox. Merlin finds their work email through the email tool you connect.",
      go: "Find their email",
      done: !!st.emailFound,
    },
  ];
  const steps = all.filter((s) => s.on).map(({ on: _on, ...s }, k) => ({ ...s, n: k + 1 }));
  const done = steps.filter((s) => s.done).length;
  return { steps, done, of: steps.length, next: steps.find((s) => !s.done) ?? null };
}

/** A step's place on the path, or null when it is left out for this member. */
export function stepOf(j: Pick<Journey, "steps" | "of">, k: JourneyKey): { n: number; of: number } | null {
  const s = j.steps.find((x) => x.key === k);
  return s ? { n: s.n, of: j.of } : null;
}
/** "Step 2 of 7", or "" when the step is left out. */
export function stepWords(j: Pick<Journey, "steps" | "of">, k: JourneyKey): string {
  const s = stepOf(j, k);
  return s ? `Step ${s.n} of ${s.of}` : "";
}
/** "Step 2 done. " for a banner, or "" when the step is left out or not really done (a banner never claims a step it didn't finish). */
export function stepDoneWord(j: Pick<Journey, "steps" | "of">, k: JourneyKey): string {
  const s = j.steps.find((x) => x.key === k);
  return s?.done ? `Step ${s.n} done. ` : "";
}

const KEY = (id: string) => `tp_journey_${id}`;
/** Steps ticked on this device. Never throws: storage can be off. */
export function journeyLocal(memberId: string): Set<JourneyKey> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY(memberId)) || "[]") as JourneyKey[]);
  } catch {
    return new Set();
  }
}
export function tickJourney(memberId: string, k: JourneyKey): void {
  try {
    const s = journeyLocal(memberId);
    s.add(k);
    localStorage.setItem(KEY(memberId), JSON.stringify([...s]));
  } catch {}
}
