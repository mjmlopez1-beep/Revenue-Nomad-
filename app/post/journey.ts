/**
 * The activation journey (CLAUDE.md "Activation is designed", owner decisions 2026-12-03): the core
 * actions that make Merlin part of a member's week, in the order CLAUDE.md lists them. Connect
 * your network, invite a fractional from it, move a company you have a warm way into to your
 * pipeline, unlock its decision maker's email with a credit, draft a note, find the email, and
 * share what you know (earn a credit). Home leads with it and every page
 * carries its next step until each is done. It never hides on its own: a member who skips a step
 * sees it again.
 *
 * Changed 2026-12-19 (owner): "Connect your network should be first. This helps you understand your easiest ways into
 * target ICP accounts with signals and strengthen your signals." Then invite fractionals from that network, explore a
 * company you have a warm way into and move it to the target pipeline, unlock its decision maker's email with a Merlin
 * credit, draft a note and send it. Sharing a seat is last for now: network, invite, pipeline, unlock, draft, email, enrich.
 *
 * This is the one source of every step number on screen: "Step 1 of 7" on Warm Paths, People's
 * side panel, Settings and the banners that say a step is done all come from `stepOf` and
 * `stepDoneWord` below, so no two places can disagree.
 *
 * Each step says what it gives before what it takes, and is ticked only from what this member really
 * did (Me.started, Me.added, Me.invited, the email or phone they spent a credit on, their pipeline as
 * the page holds it). An invite they copied or sent from Home's invite sheet is kept on their own
 * profile (the journeyMark action: an invite sent by text has no other record until the invitee
 * joins; opening the sheet never ticks it). "I asked LinkedIn for my data" is Connections' own
 * linkedinRequested action (Me.linkedinRequestedAt): the file takes about a day, so the step waits,
 * the path moves on, and after a day Home asks for the file.
 * Once a step is done it says what changed, from real counts only (JourneyStep.result).
 *
 * Words from the owner's beta notes: "Pick your first target" (never "Pick a company"), "Connect
 * your network" (never "Connect Google" or "warm paths"), "Build your fractional community" (never
 * "a fractional you trust"), a seat you held (never "Add one thing you know"), and a note to "a
 * company you want as a client".
 */
import type { Me } from "@/lib/tableTypes";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FEATURE_NAME } from "@/lib/radar/types";
import { googleAddedWords, type KnownCounts } from "./network/googleAdded";

export type JourneyKey = "pipeline" | "network" | "invite" | "enrich" | "unlock" | "draft" | "email";

/** The order CLAUDE.md asks for them in. A step whose tool is off is left out; the rest keep this order. */
export const JOURNEY_ORDER: readonly JourneyKey[] = ["network", "invite", "pipeline", "unlock", "draft", "email", "enrich"];

/**
 * The line that frames the whole path, above the steps: what finishing it gets the member, before step 1 asks
 * for anything (owner beta notes 2026-12-04: "before step 1 the member doesn't know the goal").
 */
export const journeyLine = (of: number) => `${of} steps to every warm way into companies that fit you.`;
/** The line as it reads with all seven steps (tests and the copy suite). */
export const JOURNEY_LINE = journeyLine(JOURNEY_ORDER.length);

/** "I asked LinkedIn for my data": LinkedIn's email with the file takes about a day. After this, Home asks for the file. */
export const LINKEDIN_WAIT_MS = 24 * 3_600_000;

export interface JourneyStep {
  key: JourneyKey;
  n: number;
  /** What it gets the member, said first (CLAUDE.md: each step shows the payoff before it asks for the work). */
  gets: string;
  /** What to do, in plain words. */
  label: string;
  /** How, in one line. */
  why: string;
  /** The button. */
  go: string;
  done: boolean;
  /**
   * Once done, what changed because of it, from real counts only (never a number Merlin doesn't have): "Google
   * added 49 people and 7 warm paths." Without a count, what it unlocked. Null while not done.
   */
  result: string | null;
  /**
   * The network step while the member waits for LinkedIn's file: "waiting" (asked less than a day ago: the path
   * moves on to the next step) or "due" (a day or more: Home asks for the file again, with Upload).
   */
  wait?: "waiting" | "due";
}

export interface Journey {
  steps: JourneyStep[];
  done: number;
  of: number;
  /** The first step not done (one waiting on LinkedIn's file is passed over while it waits), or null when every one is. */
  next: JourneyStep | null;
}

export type JourneyMe = Pick<Me, "started" | "added" | "invited"> &
  Partial<Pick<Me, "unlocked" | "holdersUnlocked" | "companiesUnlocked" | "contactsUnlocked" | "openAll" | "crystal" | "plan" | "linkedinRequestedAt">>;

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
  /**
   * Notes marked sent (or sent from Gmail), as the page's pipeline holds them: deals with a Sent date. Mark as sent
   * answers with the pipeline, so the draft step ticks the moment it is tapped, with no reload.
   */
  sent?: number | null;
  /** What the member's network brought in, as the page has it, for the network step's result. Counts only. */
  net?: { google?: KnownCounts | null; warm?: number | null; linkedinRows?: number | null; linkedinMatched?: number | null; csvRows?: number | null };
}

/** Pro, Close or the trial: every company opens with no credit, so credits are for email and phone. */
export const journeyPaid = (me: Pick<JourneyMe, "openAll" | "crystal" | "plan">) => !!me.openAll || me.crystal === "all" || (!!me.plan && me.plan.tier !== "free");

const many = (n: number, one: string, more: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
/** "a, b and c". */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * The network step's result, from what the page has: real counts, or what it unlocked. What Google added reads exactly as
 * Settings, Warm Paths and My Network say it (network/googleAdded.ts), never a second count of warm paths beside it.
 */
function netResult(st: NonNullable<Me["started"]>, live: JourneyLive): string {
  const n = live.net ?? {};
  const files: string[] = [];
  if ((n.linkedinRows ?? 0) > 0) files.push(`your LinkedIn file added ${many(n.linkedinRows!, "connection", "connections")}`);
  if ((n.csvRows ?? 0) > 0) files.push(`your contacts file added ${many(n.csvRows!, "contact", "contacts")}`);
  const fileLine = files.length ? `${andList(files)[0].toUpperCase()}${andList(files).slice(1)}.` : "";
  if (n.google) return [googleAddedWords(n.google), fileLine].filter(Boolean).join(" ");
  // Google is in but its counts aren't read yet: no other count stands in for them.
  const warm = !st.google && (n.warm ?? 0) > 0 ? many(n.warm!, "warm path", "warm paths") : null;
  if (!files.length) return warm ? `${warm[0].toUpperCase()}${warm.slice(1)} into companies that fit you.` : "Merlin now shows who you know at companies that fit you, and who can introduce you.";
  const line = andList(warm ? [...files, warm] : files);
  return `${line[0].toUpperCase()}${line.slice(1)}.`;
}

/** Steps done on this device (the invite message sent from the invite sheet). `nowMs`: for the wait on LinkedIn's file. */
export function journeySteps(me: JourneyMe, local: ReadonlySet<JourneyKey> = new Set(), live: JourneyLive = {}, nowMs = Date.now()): Journey {
  const st = me.started ?? { note: false, network: false };
  const targetsOn = live.targets != null ? live.targets > 0 : !!st.pipeline;
  const paid = journeyPaid(me);
  const netDone = !!st.network || !!st.google || !!st.linkedin || !!live.network;
  // Connections' or Home's "I asked LinkedIn for my data" (Me.linkedinRequestedAt, the linkedinRequested action), while the file isn't in.
  const asked = !netDone && me.linkedinRequestedAt ? Date.parse(me.linkedinRequestedAt) : NaN;
  const wait: JourneyStep["wait"] = Number.isFinite(asked) ? (nowMs - asked < LINKEDIN_WAIT_MS ? "waiting" : "due") : undefined;
  const sent = live.sent ?? 0;
  const opened = (me.holdersUnlocked ?? 0) + (me.companiesUnlocked ?? 0);
  const all: (Omit<JourneyStep, "n"> & { on: boolean })[] = [
    {
      key: "network",
      on: !st.networkOff || !!st.filesOn,
      gets: "Your easiest warm ways into companies that fit you, with their signals",
      label: "Connect your network",
      why:
        wait === "waiting"
          ? "Waiting for LinkedIn. Upload the file when their email arrives."
          : wait === "due"
            ? "LinkedIn's email with your file should be in by now. Upload it to see who you know."
            : "Google, your LinkedIn connections or a contacts file. Only you see it.",
      go: wait ? "Upload the file" : "Connect your network",
      done: netDone,
      result: netResult(st, live),
      ...(wait ? { wait } : {}),
    },
    {
      key: "invite",
      on: true,
      gets: `${REFERRAL_BONUS} credits for you and each fractional who joins, and more warm intros`,
      label: "Build your fractional community",
      why: `Invite a fractional from your network. You both get ${REFERRAL_BONUS} credits when they add their first fact.`,
      go: "Invite a fractional",
      done: !!st.invite || (me.invited ?? 0) > 0 || local.has("invite"),
      result: (me.invited ?? 0) > 0 ? `${many(me.invited!, "fractional", "fractionals")} joined from your invites.` : `Your invite is out. You both get ${REFERRAL_BONUS} credits when they add their first fact.`,
    },
    {
      key: "pipeline",
      on: true,
      gets: "Merlin watches each company in your target pipeline for you",
      label: "Pick your first target",
      why: "Explore a company you have a warm way into and move it to your pipeline.",
      go: "Find a target",
      done: targetsOn,
      result: live.targets ? `${many(live.targets, "company", "companies")} in your pipeline. Merlin watches each one for you.` : "Your pipeline has started. Merlin watches each company in it for you.",
    },
    paid
      ? {
          key: "unlock",
          on: true,
          gets: "The decision maker's email at a company in your pipeline",
          label: "Unlock the decision maker's email with a Merlin credit",
          why: "Find who decides there. A Merlin credit opens their email.",
          go: "Find a decision maker",
          // Only an email or phone this member spent a credit on: a company opened free on the plan is not this step.
          done: (me.contactsUnlocked ?? 0) > 0,
          result: (me.contactsUnlocked ?? 0) > 0 ? `You opened ${many(me.contactsUnlocked!, "email or phone number", "emails and phone numbers")}. ${me.contactsUnlocked === 1 ? "It stays" : "They stay"} open for you.` : null,
        }
      : {
          key: "unlock",
          on: true,
          gets: "Who held each seat at a company in your pipeline",
          // Any open ticks it, the free company of the day as much as one paid for in credits: the step never says credits
          // were spent when none were (owner release gate 2026-12-04).
          label: "Open a company",
          why: "Explore one. It stays open for you.",
          go: "Open a company",
          done: (me.unlocked ?? 0) > 0 || opened > 0,
          result: opened > 0 ? `${andList([(me.companiesUnlocked ?? 0) > 0 ? many(me.companiesUnlocked!, "company", "companies") : "", (me.holdersUnlocked ?? 0) > 0 ? many(me.holdersUnlocked!, "seat holder", "seat holders") : ""].filter(Boolean))} open for you, for good.` : "It stays open for you, for good.",
        },
    {
      key: "draft",
      on: true,
      gets: "A note in your voice, ready to send",
      label: "Draft a note to someone at a company you want as a client",
      why: "To the person who would hire you, or a fractional who held a seat there. You send it yourself.",
      go: "Draft a note",
      done: !!st.drafted || !!st.note || sent > 0,
      result: sent > 0 ? `${many(sent, "note", "notes")} sent. Merlin moved ${sent === 1 ? "it" : "them"} to Sent in your pipeline and reminds you to follow up.` : "Your note is drafted. Mark it as sent once it goes, and Merlin tracks the reply.",
    },
    {
      key: "email",
      on: !!st.emailOn,
      gets: "Your note lands in their inbox",
      label: "Find the email of the person you are writing to",
      why: "Merlin finds their work email through the email tool you connect. Private to you until you add it.",
      go: "Find their email",
      done: !!st.emailFound,
      result: (st.emailsFound ?? 0) > 0 ? `${many(st.emailsFound!, "email", "emails")} found. Each is on the person's card, for you only.` : "Their email is on their card, for you only.",
    },
    {
      key: "enrich",
      on: true,
      gets: "A credit for each fact Merlin doesn't have",
      label: "Share a seat you held",
      why: "Share what you know about a past client. Members share what they know to help each other get in.",
      go: "Add a seat you held",
      // A fact they added (a seat they share is its facts). A seat merely linked to their name, with nothing added, is not done.
      done: (me.added ?? 0) > 0,
      result: (me.added ?? 0) > 0 ? `You added ${many(me.added, "fact", "facts")}, your set-up included. Each new fact earns you a credit.` : null,
    },
  ];
  const steps = all.filter((s) => s.on).map(({ on: _on, ...s }, k) => ({ ...s, n: k + 1, result: s.done ? s.result : null }));
  const done = steps.filter((s) => s.done).length;
  const open = steps.filter((s) => !s.done);
  return { steps, done, of: steps.length, next: open.find((s) => s.wait !== "waiting") ?? open[0] ?? null };
}

/**
 * The Getting started list folds into one line ("Step 7 of 7", Home only, dismissible) once all but one step is done
 * (owner, production audit 2026-12-07: 6 of 7 done is no longer a list to read).
 */
export const journeyFolded = (j: Pick<Journey, "done" | "of" | "next">) => !!j.next && j.of > 1 && j.done >= j.of - 1;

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

/* ---------- the one Getting started list (Home, the rail card, More, Settings, set-up's last screen) ---------- */

/** About how many minutes each step takes, for "about 12 minutes left". */
export const JOURNEY_MIN: Record<JourneyKey, number> = { network: 3, invite: 1, pipeline: 2, unlock: 1, draft: 3, email: 2, enrich: 5 };

/** A step as the Getting started list draws it: what it takes, what it gets, the time and the button. */
export interface StartStep {
  key: JourneyKey;
  n: number;
  label: string;
  takes: string;
  gives: string;
  time: string;
  go: string;
  pill?: string;
  pillKind?: "earn" | "free";
  done: boolean;
}
export interface StartCard {
  steps: StartStep[];
  done: number;
  of: number;
  next: StartStep | null;
  minutes: number;
}

/**
 * The journey as the Getting started list: the same steps, the same order and the same count as every "Step 2 of 6" on
 * a page (stepWords), so Home, the rail's card, More and Settings can never show another list or another total.
 */
export function journeyCard(j: Journey): StartCard {
  const steps: StartStep[] = j.steps.map((s) => ({
    key: s.key,
    n: s.n,
    label: s.label,
    takes: s.why,
    gives: s.gets,
    time: `${JOURNEY_MIN[s.key]} ${JOURNEY_MIN[s.key] === 1 ? "minute" : "minutes"}`,
    go: s.go,
    ...(s.key === "enrich" ? { pill: "Earns credits", pillKind: "earn" as const } : {}),
    done: s.done,
  }));
  const next = j.next ? steps.find((s) => s.key === j.next!.key) ?? null : null;
  return { steps, done: j.done, of: j.of, next, minutes: steps.filter((s) => !s.done).reduce((n, s) => n + JOURNEY_MIN[s.key], 0) };
}
/** "2 of 6 done": the one count, everywhere Getting started is counted. */
export const journeyCount = (j: Pick<Journey, "done" | "of">) => `${j.done} of ${j.of} done`;
/** Home's first-visit line: "4 steps left to get set up. About 10 minutes." */
export function stepsLeftLine(c: Pick<StartCard, "done" | "of" | "minutes">): string {
  const left = c.of - c.done;
  if (left <= 0) return "You are set up. Your moves for today are below.";
  return `${left} ${left === 1 ? "step" : "steps"} left to get set up. About ${Math.max(1, c.minutes)} ${c.minutes === 1 ? "minute" : "minutes"}.`;
}
/** A JourneyKey, told apart from the old six steps' keys (a button may run either). */
export const isJourneyKey = (k: string): k is JourneyKey => (JOURNEY_ORDER as readonly string[]).includes(k);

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
