/**
 * The activation journey (CLAUDE.md, owner decisions 2026-12-03, reworked after the owner's beta
 * test): one path from signing up to a signed client, in the order a fractional walks it. Say who
 * you want as a client, find the companies likely to hire you, find your way in through people you know, reach out, and give back
 * to the community that makes the intros. Home leads with it and every page carries its next step
 * until each is done. It never hides on its own: a member who skips a step sees it again.
 *
 * Each step is named in plain words with a one-line why, and is ticked only from what the member
 * really did (Me.started, Me.added, Me.invited, their pipeline as the page holds it, the seats they
 * held). Nothing new is stored, except that sending the invite message from Merlin's invite sheet
 * (share, email or copy) counts for the invite step on this device: an invite shared by text has no
 * record until the invitee joins. Opening the sheet alone never ticks it.
 *
 * Owner's beta notes it answers: "Pick a company" made no sense (now "Pick your first target", and a
 * target added anywhere ticks it at once, see `targets`); "warm paths" meant nothing (now "warm
 * intros"); "Invite a fractional you trust" (now "Build your fractional community"); "Add one thing
 * you know about a company" said neither why nor which company (now a seat you held, later in the
 * path); "Open something you want to know" said nothing (dropped: a target opens with picking it on
 * Trial and Pro, and credits are spent on the email step); "a company you want" (now "a company you
 * want as a client", and the email step names whose email).
 */
import type { Me } from "@/lib/tableTypes";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FEATURE_NAME } from "@/lib/radar/types";
import { icpIsBlank } from "@/lib/idealClient";

export type JourneyKey = "icp" | "pipeline" | "network" | "draft" | "email" | "enrich" | "invite";

/** Where a step sits on the path, said above its title. */
export type JourneyStage = "Define" | "Find" | "Get in" | "Reach out" | "Give back";

/** The line that frames the whole path, above the steps. */
export const JOURNEY_LINE = "Say who you want as a client. Find the companies likely to hire you. Get in through people you know. Reach out, and win the client.";

export interface JourneyStep {
  key: JourneyKey;
  n: number;
  stage: JourneyStage;
  /** What to do, in plain words. */
  label: string;
  /** Why, in one line. */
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

export type JourneyMe = Pick<Me, "started" | "added" | "invited"> & Partial<Pick<Me, "icp">> & Partial<Pick<Me, "unlocked" | "holdersUnlocked" | "companiesUnlocked">>;

/** What the page knows beyond Me, read live so a step ticks the moment the member does it. */
export interface JourneyLive {
  /**
   * Companies on the target list as the page holds it (the pipeline store, including a company on
   * its way there from an Add to target list just tapped), or null before it is read. Read before
   * Me.started.pipeline, which is only as fresh as the last full view.
   */
  targets?: number | null;
  /** Seats the member held (EngagementRec.yours): a seat added is something they shared. */
  seatsHeld?: number;
}

/** Steps done on this device (the invite message sent from the invite sheet). */
export function journeySteps(me: JourneyMe, local: ReadonlySet<JourneyKey> = new Set(), live: JourneyLive = {}): Journey {
  const st = me.started ?? { note: false, network: false };
  const targetsOn = live.targets != null ? live.targets > 0 : !!st.pipeline;
  const all: (Omit<JourneyStep, "n"> & { on: boolean })[] = [
    {
      key: "icp",
      stage: "Define",
      on: true,
      label: "Say who your ideal client is",
      why: `The industries and company sizes you want as clients. ${FEATURE_NAME} looks for companies that fit.`,
      go: "Set your ideal client",
      done: !icpIsBlank(me.icp),
    },
    {
      key: "pipeline",
      stage: "Find",
      on: true,
      label: "Pick your first target",
      why: `Add a company likely to hire you to your target list. ${FEATURE_NAME} shows the companies with signs they need a fractional now.`,
      go: "Find a target",
      done: targetsOn,
    },
    {
      key: "network",
      stage: "Get in",
      on: !st.networkOff || !!st.filesOn,
      label: "Connect your network",
      why: "Google, your LinkedIn connections or a contacts file. Merlin shows who you know at each target and who can introduce you. Only you see it.",
      go: "Connect your network",
      done: !!st.network || !!st.google || !!st.linkedin,
    },
    {
      key: "draft",
      stage: "Reach out",
      on: true,
      label: "Draft a note to someone at a company you want as a client",
      why: "Merlin drafts it in your voice, to the person who would hire you or a fractional who held a seat there. You send it yourself.",
      go: "Draft a note",
      done: !!st.drafted || !!st.note,
    },
    {
      key: "email",
      stage: "Reach out",
      on: !!st.emailOn,
      label: "Find the email of the person you are writing to",
      why: "Merlin finds their work email through the email tool you connect, so your note lands in their inbox.",
      go: "Find their email",
      done: !!st.emailFound,
    },
    {
      key: "enrich",
      stage: "Give back",
      on: true,
      label: "Share a seat you held",
      why: "Members share what they know about past clients to help each other get in. Each fact Merlin doesn't have earns you a credit.",
      go: "Add a seat you held",
      done: (me.added ?? 0) > 0 || (live.seatsHeld ?? 0) > 0,
    },
    {
      key: "invite",
      stage: "Give back",
      on: true,
      label: "Build your fractional community",
      why: `Invite a fractional you know. Every member brings more warm intros, and you both get ${REFERRAL_BONUS} credits when they add their first fact.`,
      go: "Invite a fractional",
      done: !!st.invite || (me.invited ?? 0) > 0 || local.has("invite"),
    },
  ];
  const steps = all.filter((s) => s.on).map(({ on: _on, ...s }, k) => ({ ...s, n: k + 1 }));
  const done = steps.filter((s) => s.done).length;
  return { steps, done, of: steps.length, next: steps.find((s) => !s.done) ?? null };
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
