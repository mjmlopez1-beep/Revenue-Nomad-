/**
 * The activation journey (CLAUDE.md, owner decision 2026-12-03): the actions that make Merlin part of a
 * member's week, in the order we ask for them. Home leads with it and every page carries its next step
 * until each is done. It never hides on its own: a member who skips a step sees it again.
 *
 * Each step says what it gives before what it takes, and is ticked from what the member has done
 * (Me.started, Me.added, Me.unlocked, Me.invited). Nothing new is stored, except that opening the
 * invite message from here counts for the invite step on this device (an invite shared by text has
 * no record until the invitee joins).
 */
import type { Me } from "@/lib/tableTypes";
import { REFERRAL_BONUS } from "@/lib/tableFields";

export type JourneyKey = "pipeline" | "google" | "linkedin" | "invite" | "enrich" | "unlock" | "draft" | "email";

export interface JourneyStep {
  key: JourneyKey;
  n: number;
  /** What to do, as a plain instruction. */
  label: string;
  /** What it gives the member. Said first. */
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

export type JourneyMe = Pick<Me, "started" | "added" | "unlocked" | "invited" | "holdersUnlocked" | "companiesUnlocked">;

/** Steps done on this device (the invite message opened from the journey). */
export function journeySteps(me: JourneyMe, local: ReadonlySet<JourneyKey> = new Set()): Journey {
  const st = me.started ?? { note: false, network: false };
  const all: (Omit<JourneyStep, "n"> & { on: boolean })[] = [
    {
      key: "pipeline",
      on: true,
      label: "Add a company that fits to your target list",
      why: "Target is the first stage of your pipeline. From there Merlin follows each company from your first note to a signed client.",
      go: "Pick a company",
      done: !!st.pipeline,
    },
    {
      key: "google",
      on: !st.networkOff,
      label: "Connect Google to find your warm paths",
      why: "Merlin reads who you email and meet with, never what you wrote, and shows who can introduce you at each company.",
      go: "Connect Google",
      done: !!st.google,
    },
    {
      key: "linkedin",
      on: !!st.filesOn,
      label: "Upload your LinkedIn connections",
      why: "Every person you know at a company you want becomes a way in. It takes two minutes.",
      go: "Upload connections",
      done: !!st.linkedin,
    },
    {
      key: "invite",
      on: true,
      label: "Invite a fractional you trust",
      why: `You both get ${REFERRAL_BONUS} credits when they add their first fact. Every fractional who joins makes what you see better.`,
      go: "Invite someone",
      done: !!st.invite || (me.invited ?? 0) > 0 || local.has("invite"),
    },
    {
      key: "enrich",
      on: true,
      label: "Add one thing you know about a company",
      why: "Each fact Merlin doesn't have earns you 1 credit. That is the exchange. You share what you know and see what other members know.",
      go: "Add a fact",
      done: (me.added ?? 0) > 0,
    },
    {
      key: "unlock",
      on: true,
      label: "Open something you want to know",
      why: "Open a company's name or who held a seat there. What you earn pays for what other members found.",
      go: "Open a company",
      done: (me.unlocked ?? 0) > 0 || (me.holdersUnlocked ?? 0) + (me.companiesUnlocked ?? 0) > 0,
    },
    {
      key: "draft",
      on: true,
      label: "Draft a note to someone at a company you want",
      why: "Merlin writes the first draft for you. Reach a fractional already working there, or the person who hires.",
      go: "Draft a note",
      done: !!st.drafted || !!st.note,
    },
    {
      key: "email",
      on: !!st.emailOn,
      label: "Find their email and send your note",
      why: "Merlin finds a work email through the tool you connect, so your note lands in their inbox.",
      go: "Find an email",
      done: !!st.emailFound,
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
