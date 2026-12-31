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
 * This is the one source of every step number on screen: "Step 5 of 11" on Warm Paths, People's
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
import { onlyYou } from "@/lib/policy/words";
import { CONTACT_SAY } from "@/lib/priceWords";
import type { Me } from "@/lib/tableTypes";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { FEATURE_NAME } from "@/lib/radar/types";
import { googleAddedWords, type KnownCounts } from "./network/googleAdded";
import { INVITE_BONUS, INVITE_BONUS_MIN } from "@/lib/day1";
import { emailLine, STEP_ASK } from "./stepAsks";

/**
 * Day 1 (owner, 2026-12-19, approved from the Figma mockups; lib/day1.ts): connect your network, invite fractionals, explore a
 * company you have a warm way into, move it to your target pipeline, unlock the decision maker's email with a credit, draft a
 * note, and the email sent to the decision maker. "enrich" (share a seat you held) left the path: the feature and its credit
 * stay, under Getting started's extras (Journey.extras).
 */
export type JourneyKey = "start" | "work" | "check" | "slack" | "network" | "invite" | "explore" | "pipeline" | "unlock" | "draft" | "sent" | "enrich";

/**
 * One path, one counter (owner, Dec 21, 2026, mockups A0 to A3 and S1): set-up's three screens are steps 1 to 3, Connect
 * Slack is step 4 (daily picks from day one, "Think RB2B"), then the owner's seven Day 1 steps. "Step 2 of 11" in set-up and
 * "Step 6 of 11" on Home are the same counter, and it never restarts.
 */
export const JOURNEY_SETUP: readonly JourneyKey[] = ["start", "work", "check"];
/** Day 1: Connect Slack, then the owner's seven, in the order CLAUDE.md asks for them. */
export const JOURNEY_DAY1: readonly JourneyKey[] = ["slack", "network", "invite", "explore", "pipeline", "unlock", "draft", "sent"];
/** The whole path. A step whose tool is off is left out; the rest keep this order. */
export const JOURNEY_ORDER: readonly JourneyKey[] = [...JOURNEY_SETUP, ...JOURNEY_DAY1];
/** Set-up's screens on the counter: "Step 2 of 11" (set-up draws it before Me knows the rest of the path). */
export const PATH_OF = JOURNEY_ORDER.length;
export const isSetupKey = (k: JourneyKey) => JOURNEY_SETUP.includes(k);
/**
 * After the shorter set-up (Me.setup3 "done"; owner, Dec 30, 2026): the companies are picked, so the path is what is left, in
 * CLAUDE.md's order, with Slack last. A member who ended set-up with no company picks one first.
 */
export const JOURNEY_AFTER3: readonly JourneyKey[] = ["pipeline", "network", "invite", "enrich", "unlock", "draft", "sent", "slack"];
/** Steps kept beside the path, not on it: Getting started lists them under the seven. */
export const JOURNEY_EXTRAS: readonly JourneyKey[] = ["enrich"];

/**
 * The line that frames the whole path, above the steps: what finishing it gets the member, before step 1 asks
 * for anything (owner beta notes 2026-12-04: "before step 1 the member doesn't know the goal").
 */
export const journeyLine = (of: number) => `${of} steps to every warm way into companies that fit you.`;
/** Set-up put off (Not now): the path's next step reads Finish set-up (mockup A3), on the same counter. */
export const FINISH_SETUP = { label: "Finish set-up", why: "Pick your function so Merlin finds companies that fit you.", go: "Finish set-up" } as const;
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
  /** The email step while who the member knows is being read: it may be done already. */
  finding?: true;
}

export interface Journey {
  steps: JourneyStep[];
  done: number;
  of: number;
  /** The first step not done (one waiting on LinkedIn's file is passed over while it waits), or null when every one is. */
  next: JourneyStep | null;
  /** Steps beside the path (share a seat you held): listed under it, never counted in "N of 11". */
  extras?: JourneyStep[];
}

export type JourneyMe = Pick<Me, "started" | "added" | "invited"> &
  Partial<Pick<Me, "unlocked" | "holdersUnlocked" | "companiesUnlocked" | "contactsUnlocked" | "openAll" | "crystal" | "plan" | "linkedinRequestedAt" | "setupLater" | "setup3" | "draft" | "asks" | "home3" | "home4">>;

/** What the page knows beyond Me, read live so a step ticks the moment the member does it. */
export interface JourneyLive {
  /**
   * Companies on the target list as the page holds it (the pipeline store, including a company on
   * its way there from an Add to target list just tapped), or null before it is read. Read before
   * Me.started.pipeline, which is only as fresh as the last full view.
   */
  targets?: number | null;
  /** The set-up screen they left on this device (onboard/kept.ts), read with RN_LOOK_HOME on. */
  setupAt?: string | null;
  /**
   * Read with RN_LOOK_HOME on: the member has an email for someone at the company they write to next (recipientModel.ts mailAt), so there is
   * none to get. One anywhere else doesn't count. Null: who they know is on its way.
   */
  mail?: boolean | null;
  /** No decision maker's email on file at any company they can see: there is none to get, so the step is left out. */
  noMail?: boolean;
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
  const warm = !st.google && (n.warm ?? 0) > 0 ? many(n.warm!, "way in", "ways in") : null;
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
  // The note's order on Home (RN_LOOK_HOME; owner, Dec 29, 2026): the email, the note, the send. One they have, or a note already out, needs no unlock.
  // The new Home: an email they opened stays done, whichever company comes next.
  const bought = (!me.asks || !!me.home4) && (me.contactsUnlocked ?? 0) > 0;
  const hasMail = !!me.asks && (!!live.mail || (!!me.home4 && !!st.mail) || !!st.sent || sent > 0);
  // Set-up is done once "Looks right" saved it; Not now (Me.setupLater) leaves it open. A draft on the server means the
  // member picked a way in and answered something before Not now (step 1 done, mockup A3: "1 of 3 done").
  const setupDone = !me.setupLater;
  /** Set-up is behind them: the new Home (RN_HOME3) asks for the same things in the same order, whichever set-up they had. */
  const after3 = me.setup3 === "done" || (!!me.home3 && setupDone);
  const all: (Omit<JourneyStep, "n"> & { on: boolean })[] = [
    { key: "start", on: true, gets: "A way in that fits how you work", label: "Pick how to start", why: FINISH_SETUP.why, go: FINISH_SETUP.go, done: setupDone || !!me.draft, result: "You picked how to start." },
    { key: "work", on: true, gets: "The companies that fit you", label: "Tell Merlin about your work", why: FINISH_SETUP.why, go: FINISH_SETUP.go, done: setupDone || (!!me.asks && (live.setupAt === "check" || live.setupAt === "review")), result: "Merlin knows your work." },
    { key: "check", on: true, gets: "Your ideal client, saved", label: "Check what Merlin found", why: FINISH_SETUP.why, go: FINISH_SETUP.go, done: setupDone, result: "Your set-up is saved." },
    {
      key: "slack",
      on: true,
      gets: "Know when a company may need you",
      label: "Get company alerts in Slack",
      why: "You can get them by email instead. Only you see them.",
      go: "Connect",
      // Slack connected (a direct message, or a channel they confirmed), or "Get alerts by email" (journeyMark slackEmail).
      done: !!st.slack,
      result: st.slack === "email" ? "Company alerts come by email." : "Company alerts post to your Slack.",
    },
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
            : `Google, your LinkedIn connections or a contacts file. ${onlyYou("it")}`,
      go: wait ? "Upload the file" : "Connect your network",
      done: netDone,
      result: netResult(st, live),
      ...(wait ? { wait } : {}),
    },
    {
      key: "invite",
      on: true,
      gets: `${INVITE_BONUS} credits when you invite ${INVITE_BONUS_MIN} or more`,
      label: "Invite fractionals from your network",
      why: "Find new ways into companies together.",
      go: "Invite fractionals",
      done: !!st.invite || (me.invited ?? 0) > 0 || local.has("invite"),
      result: (me.invited ?? 0) > 0 ? `${many(me.invited!, "fractional", "fractionals")} joined from your invites.` : "Your invites are out.",
    },
    {
      key: "explore",
      on: true,
      gets: "A company that fits, with your warm way in",
      label: "Explore a company you have a warm way into",
      why: "See its signal, your warm way in and who decides.",
      go: "See warm ways in",
      done: !!st.explored,
      result: "You explored your first warm way in.",
    },
    {
      key: "pipeline",
      on: true,
      gets: "Merlin tracks it from here",
      label: "Add it to your pipeline",
      why: "Target is the first stage.",
      go: "Add to pipeline",
      // The new Home: a deal that was lost doesn't undo the step.
      done: targetsOn || (!!me.home4 && !!st.pipeline),
      result: live.targets ? `${many(live.targets, "company", "companies")} in your pipeline.` : "Your pipeline has started.",
    },
    {
      key: "unlock",
      // The new Home counts the same steps from the first day on: with no email to get, the step waits and is never the next one.
      on: !live.noMail || bought || hasMail || !!me.home4,
      gets: "The decision maker's email",
      label: "Unlock the decision maker's email",
      why: paid ? `${CONTACT_SAY} open it.` : `${CONTACT_SAY} open it, once the company is open.`,
      // The one label for seeing an email (button audit #40): See, never Unlock (ui3 glossary).
      go: "See the email",
      // Only an email or phone this member spent a credit on, on every plan: a company opened free is not this step.
      done: bought || hasMail,
      result: bought ? `You opened ${many(me.contactsUnlocked!, "email or phone number", "emails and phone numbers")}.` : hasMail ? "You have an email to write to." : null,
      ...(me.asks && !hasMail && live.mail === null ? { finding: true as const } : {}),
    },
    {
      key: "draft",
      on: true,
      gets: "A note naming your warm way in",
      label: "Write to the decision maker",
      why: "You check it before it goes.",
      go: "Write a note",
      done: !!st.drafted || !!st.note || sent > 0,
      result: "Your note is drafted.",
    },
    {
      key: "sent",
      on: true,
      gets: "A decision maker reached on Day 1",
      label: "Email sent to the decision maker",
      why: "Send it from Gmail, or tell Merlin you sent it.",
      go: "Send the note",
      // A deal at Sent: a note sent from Gmail, or "I sent it" (pipeline.sent).
      done: !!st.sent || sent > 0,
      result: sent > 0 ? `${many(sent, "note", "notes")} sent. Merlin moved ${sent === 1 ? "it" : "them"} to Reached out.` : "Your note is out.",
    },
    {
      key: "enrich",
      on: true,
      gets: "A credit for each fact Merlin doesn't have",
      label: "Share a seat you held",
      why: "Share what you know about a past client.",
      go: "Add a seat you held",
      // A fact they added (a seat they share is its facts). A seat merely linked to their name, with nothing added, is not done.
      // After the shorter set-up, a fact added since: the seats it saved are not one.
      done: me.setup3 === "done" ? !!st.shared : (me.added ?? 0) > 0,
      result: (me.added ?? 0) > 0 ? `You added ${many(me.added, "fact", "facts")}, your set-up included. Each new fact earns you a credit.` : null,
    },
  ];
  // RN_LOOK_HOME: the words of Home's cards, on See all steps too.
  if (me.asks)
    for (const s of all) {
      if (s.key === "enrich" && !after3) continue;
      const a = STEP_ASK[s.key];
      s.label = a.head;
      if (!s.wait) s.why = s.key === "unlock" ? emailLine(me.plan?.freeEmails) : a.line;
      if (s.key !== "network") s.go = a.go;
    }
  // They picked email: the finished step says email, never Slack.
  if (st.slack === "email") for (const s of all) if (s.key === "slack") s.label = "Get company alerts by email";
  if (after3) {
    const steps = JOURNEY_AFTER3.flatMap((k) => all.filter((s) => s.key === k && s.on && !(k === "pipeline" && targetsOn))).map(({ on: _on, ...s }, k) => ({ ...s, n: k + 1, result: s.done ? s.result : null }));
    const open = steps.filter((s) => !s.done);
    return { steps, done: steps.length - open.length, of: steps.length, next: open.find((s) => s.wait !== "waiting") ?? open[0] ?? null, extras: [] };
  }
  const onPath = all.filter((s) => s.on && !JOURNEY_EXTRAS.includes(s.key));
  const steps = onPath.map(({ on: _on, ...s }, k) => ({ ...s, n: k + 1, result: s.done ? s.result : null }));
  const extras = all.filter((s) => s.on && JOURNEY_EXTRAS.includes(s.key)).map(({ on: _on, ...s }) => ({ ...s, n: 0, result: s.done ? s.result : null }));
  const done = steps.filter((s) => s.done).length;
  const left = steps.filter((s) => !s.done);
  const can = left.filter((s) => s.key !== "unlock" || !live.noMail);
  const open = can.length ? can : left;
  // A target is in the pipeline: the next step is that company (write to them), whatever is still open before it. Slack, the
  // network and invites wait beside it (owner's experience audit, Dec 21, 2026).
  const about = targetsOn && setupDone ? ((me.asks ? ["unlock", "draft", "sent"] : ["draft", "sent", "unlock"]) as JourneyKey[]).flatMap((k) => open.filter((s) => s.key === k))[0] : undefined;
  return { steps, done, of: steps.length, next: about ?? open.find((s) => s.wait !== "waiting") ?? open[0] ?? null, extras };
}

/**
 * The Getting started list folds into one line ("10 of 11 done", Home only, dismissible) once all but one step is done
 * (owner, production audit 2026-12-07: 6 of 7 done is no longer a list to read).
 */
export const journeyFolded = (j: Pick<Journey, "done" | "of" | "next">) => !!j.next && j.of > 1 && j.done >= j.of - 1;

/** Opening a note marks the draft step: when it is next, and after the shorter set-up whatever is next (its path asks for the network first). */
export const draftOpen = (j: Pick<Journey, "steps" | "next">): boolean => (j.steps.some((s) => isSetupKey(s.key)) ? j.next?.key === "draft" : j.steps.some((s) => s.key === "draft" && !s.done));

/** A step's place on the path, or null when it is left out for this member. */
export function stepOf(j: Pick<Journey, "steps" | "of">, k: JourneyKey): { n: number; of: number } | null {
  const s = j.steps.find((x) => x.key === k);
  return s ? { n: s.n, of: j.of } : null;
}
/** "Step 2 of 11", or "" when the step is left out. */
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
export const JOURNEY_MIN: Record<JourneyKey, number> = { start: 1, work: 1, check: 1, slack: 1, network: 3, invite: 1, explore: 1, pipeline: 1, unlock: 1, draft: 2, sent: 1, enrich: 5 };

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
  /** Beside the path (share a seat you held), never counted. */
  extras: StartStep[];
}

/**
 * The journey as the Getting started list: the same steps, the same order and the same count as every "Step 2 of 6" on
 * a page (stepWords), so Home, the rail's card, More and Settings can never show another list or another total.
 */
export function journeyCard(j: Journey): StartCard {
  const card = (s: JourneyStep): StartStep => ({
    key: s.key,
    n: s.n,
    label: s.label,
    takes: s.why,
    gives: s.gets,
    time: `${JOURNEY_MIN[s.key]} ${JOURNEY_MIN[s.key] === 1 ? "minute" : "minutes"}`,
    go: s.go,
    ...(s.key === "enrich" ? { pill: "Earns credits", pillKind: "earn" as const } : s.key === "invite" ? { pill: `Earns ${INVITE_BONUS} credits`, pillKind: "earn" as const } : {}),
    done: s.done,
  });
  const steps = j.steps.map(card);
  const next = j.next ? steps.find((s) => s.key === j.next!.key) ?? null : null;
  return { steps, done: j.done, of: j.of, next, minutes: steps.filter((s) => !s.done).reduce((n, s) => n + JOURNEY_MIN[s.key], 0), extras: (j.extras ?? []).map(card) };
}
/**
 * The step to offer right after a member finishes `justDone`: the journey's first step still open, never the one they
 * just finished (the live journey can trail a click by a render). Null once the path is done, so a page offers nothing
 * rather than an older next step of its own.
 */
export function nextAfter(c: Pick<StartCard, "steps">, justDone: JourneyKey): StartStep | null {
  return c.steps.find((s) => !s.done && s.key !== justDone) ?? null;
}
/** "2 of 6 done": the one count, everywhere Getting started is counted. */
export const journeyCount = (j: Pick<Journey, "done" | "of">) => `${j.done} of ${j.of} done`;
/** Home's first-visit line: "4 steps left to get set up. About 10 minutes." */
export function stepsLeftLine(c: Pick<StartCard, "done" | "of" | "minutes">): string {
  const left = c.of - c.done;
  if (left <= 0) return "Here are your moves for today.";
  return `${left} ${left === 1 ? "step" : "steps"} left to get set up. It takes about ${Math.max(1, c.minutes)} ${c.minutes === 1 ? "minute" : "minutes"}.`;
}
/** A JourneyKey, told apart from the old six steps' keys (a button may run either). */
export const isJourneyKey = (k: string): k is JourneyKey => (JOURNEY_ORDER as readonly string[]).includes(k) || (JOURNEY_EXTRAS as readonly string[]).includes(k);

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
