/**
 * Your pipeline: each member's own deals, one entry per company they reached out to, moved by
 * Merlin itself where it can see what happened, and by the member wherever they know better: any
 * deal can be moved to any stage by hand ("Move to...", moveEntry, recorded as via "you").
 *
 *   Target  a lead a peer passed them (lib/peers.ts, openLead), or a route in the member went
 *             with (Your way in, routeEntry): theirs to write to. It moves to Sent by itself the
 *             same way a new deal lands there (the member's note or first step goes out, a message
 *             on Merlin, or their Gmail shows an email out to the company).
 *   Sent      the member used a drafted note (Open in Gmail, Copy, Mark as sent), a message,
 *             intro or invite went out on Merlin, or their connected Gmail shows a new email out
 *             to a company in their Crystal Ball (headers only: who, to whom, when).
 *   Replied   an email in from that company after Sent (Gmail headers), or a reply on Merlin.
 *   Meeting   a calendar event with someone from that company after Sent (attendees and time
 *             only, never a title), or one booked ahead.
 *   Proposal  a proposal sent, and Won or Lost from it signed or declined (pipelineEvent: the
 *             proposal builder plugs in there).
 *   Won       also when the member adds or claims their own seat at that company after Sent: a
 *             seat that started, and came onto Merlin, on or after the Sent date, and isn't
 *             Full-time (seatWins). A past seat added later is no win.
 *   Went quiet  no reply after QUIET_AFTER_FOLLOW_UPS follow-ups, or QUIET_DAYS of silence, only
 *             where Merlin could have seen a reply (hasInbound: Gmail connected, or a conversation
 *             on Merlin). Without one the deal stays at Sent and asks the member instead: "No reply
 *             seen. Did they reply by email?" (askReply).
 *   Lost, Not now  the member's, one tap, as is every other stage through Move to.
 *
 * Each entry keeps who it went to, the channel, the date of each stage and what it was detected
 * from, the next follow-up, private notes and a log. The member can correct a detection in one tap
 * ("Not a reply"): the signal it came from is set aside, and the entry goes back a stage.
 *
 * What it reads of Google is what Your network already keeps (lib/google/compute.ts): per
 * company, the time of the latest email out and in (From, To and Date headers), and the days of
 * the last and next meeting with someone there. Never a subject, a message's text, a meeting
 * title or an attendee list. Without Gmail, Sent comes from Merlin's own actions and Replied from
 * replies on Merlin; Meeting comes from the calendar.
 *
 * What a deal is worth: the member types it, dollars a month (Add a deal, or the deal's card:
 * PipelineEntry.value), with the seat they pitch (pitch). Never a guess of Merlin's; the benchmark
 * range is a hint beside the box. A Won deal with terms counts its terms instead (dealMonthly).
 *
 * Intros: when a member asks someone for an introduction (a move's "Ask for an intro", Your
 * network, or a conversation with another member) it is recorded with the member who asked. When
 * the one asked is a member, they see it too and either side can mark it made or declined. An intro
 * that leads to Won is credited on the Won record.
 *
 * Private: State.pipeline[memberId] is that member's alone. Never in another member's view, the
 * shared table, the export or anyone else's connector. A person from the member's own Google
 * account may be named on the member's own screens (as their moves name them) and in Merlin's scheduled
 * emails to that member alone while Google is connected (owner, Dec 22, 2026; Privacy 1.8,
 * lib/inviteMonthly.ts), and nowhere else: never Slack, a webhook, a log or another member. The connector and whoWords(..., "merlin") leave those names out. Admins see counts and sums only
 * (outcomeStats), never a name, a company or a note. When the member's Google data is deleted
 * (lib/google), forgetGoogle takes out what came from it: deals only Gmail and the calendar ever
 * wrote on, and the names, titles and Gmail and calendar details on the rest.
 *
 * The morning email reads dueFollowUps and followUpWords. Pure: no I/O and relative imports only
 * (the server and the app both load it). Ids are made by the caller.
 */
import type { Begun, BegunKey, MoneyAct, StartView } from "./pipeStart";
import { firstOrFormer, isFormerName } from "./formerName";
import { dayAt, localDay } from "./localDay";
import { callDay, daysFrom, dealNext, monthLong, moreFacts, nextAt, onDay, sendsNow, waitsOnMember, type NextFacts } from "./dealNext";
import { monthOfDeal, moreOf, priceWords, shiftMore, startsApart, tidy, type DealMore, type DealSays } from "./dealMore";
import { dollarsFor } from "./priceTyped";
import { isDay as realDay, isMonth, monthOf, monthsApart, sameDay, type AfterTerm } from "./money";
import { firstReplyOn } from "./firstReplyWords";
import { waitKey } from "./home3";

/* ---------- stages and channels ---------- */

/** Free, where Gmail would move a deal by itself (lib/pipelineActions.ts gmailOnPlan): the one line, said where it applies. */
export const GMAIL_PRO_LINE = "Pro moves your pipeline from Gmail on its own.";

export const STAGES = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow", "quiet"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_WORDS: Record<Stage, string> = { reach: "Target", sent: "Sent", replied: "Replied", meeting: "Meeting", proposal: "Proposal", won: "Won", lost: "Lost", notnow: "Not now", quiet: "Went quiet" };
/** The stages a deal moves through in order, to Won. Target comes first: a peer's lead, not written to yet. */
export const LINE: readonly Stage[] = ["reach", "sent", "replied", "meeting", "proposal", "won"];
/** Still in play: these have a next step (Target's is the member's note; the others' a follow-up date). */
export const OPEN_STAGES: readonly Stage[] = ["reach", "sent", "replied", "meeting", "proposal"];
/** What the member may say themselves (one tap). */
export const MANUAL_STAGES = ["lost", "notnow"] as const;
export type ManualStage = (typeof MANUAL_STAGES)[number];
/** Every stage the member can move a deal to by hand ("Move to..."), on every plan. Went quiet is Merlin's alone. */
export const MOVE_STAGES = ["reach", "sent", "replied", "meeting", "proposal", "won", "lost", "notnow"] as const;
export type MoveStage = (typeof MOVE_STAGES)[number];
export const isMoveStage = (v: unknown): v is MoveStage => typeof v === "string" && (MOVE_STAGES as readonly string[]).includes(v);
export const isStage = (v: unknown): v is Stage => typeof v === "string" && (STAGES as readonly string[]).includes(v);
export const isOpen = (s: Stage) => OPEN_STAGES.includes(s);

export const CHANNELS = ["email", "linkedin", "merlin", "intro"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_WORDS: Record<Channel, string> = { email: "Email", linkedin: "LinkedIn", merlin: "Message on Merlin", intro: "Intro" };
/** "by email", "on LinkedIn", "on Merlin", "through an intro". */
export const CHANNEL_HOW: Record<Channel, string> = { email: "by email", linkedin: "on LinkedIn", merlin: "on Merlin", intro: "through an intro" };
export const isChannel = (v: unknown): v is Channel => typeof v === "string" && (CHANNELS as readonly string[]).includes(v);

/**
 * What a stage was detected from. note: the member used a drafted note. message: a message, intro
 * or invite went out on Merlin, or a reply came in there. gmail, calendar: the member's connected
 * Google account (headers and attendees only). proposal: the proposal builder. auto: silence aged
 * it out. you: the member said so.
 */
export type Via = "note" | "message" | "gmail" | "calendar" | "proposal" | "seat" | "auto" | "you" | "peer" | "page";
export const VIA_WORDS: Record<Via, string> = {
  peer: "Referred to you by a peer",
  page: "From your page",
  note: "From your note",
  message: "From Merlin messages",
  gmail: "Detected from your Gmail",
  calendar: "From your calendar",
  proposal: "From your proposal",
  seat: "From your seats",
  auto: "No reply since",
  you: "You marked it",
};

/**
 * Where an entry started. A move, a Crystal Ball company and an intro count as through Merlin by
 * default (the Won prompt's "Did this come through Merlin?" starts checked); the member says.
 */
export type Source = "move" | "crystal" | "intro" | "network" | "record" | "gmail" | "message" | "proposal" | "peer";
/** peer: a lead a peer passed (lib/peers.ts), or a company the member teamed up on. */
export const MERLIN_SOURCES: readonly Source[] = ["move", "crystal", "intro", "peer"];

/** Business days to a follow-up, the snooze, and when silence ages an entry out. */
export const FOLLOW_UP_BUSINESS_DAYS = 3;
/** A note sent from Warm paths (RN_WARM2): a week, the same weekday. Everywhere else, FOLLOW_UP_BUSINESS_DAYS. */
export const WARM_FOLLOW_UP_BUSINESS_DAYS = 5;
export const SNOOZE_FOLLOW_UP_DAYS = 3;
export const QUIET_AFTER_FOLLOW_UPS = 2;
export const QUIET_DAYS = 30;
/** A new email out to a Crystal Ball company opens an entry when the first email with them is this recent. */
export const GMAIL_NEW_DAYS = 14;
/** The same note used twice inside this long is one send (Copy, then Open in Gmail). */
const SAME_SEND_MS = 30 * 60_000;
/** An email out this long after the last send counts as a follow-up. */
const FOLLOW_GAP_MS = 12 * 3_600_000;
/** What one member's pipeline keeps at most. */
export const PIPELINE_LIMITS = { entries: 500, notes: 50, noteChars: 1000, log: 100, intros: 300, calls: 100, remindChars: 200, personChars: 80 } as const;
/** People one deal holds. The next one is refused in words (peopleFull), never dropped. */
export const DEAL_PEOPLE_MAX = 20;
/** How far ahead a deal's own dates may be: a start month, a reminder, a call, a day to check back. */
const YEARS_AHEAD = 3;
/** The longest a proposal can say it runs, in months. Longer is ongoing. */
export const DEAL_MONTHS_MAX = 60;
/** A deal that went quiet keeps its company out of today's moves this long. Lost and Not now keep it out for good. */
export const CLOSED_QUIET_DAYS = 30;
/** Stages the member closed by hand: Merlin never suggests a move at that company again (audit d1). */
export const NEVER_AGAIN_STAGES: readonly Stage[] = ["lost", "notnow"];

/* ---------- what is stored (State.pipeline[memberId]) ---------- */

/**
 * Who it went to. `role` is a title ("CEO"), `name` the name the member saw when they wrote (their
 * own network, a seat holder they can see, a member). `google`: the person came from the member's
 * Google account, so their name is on the member's own screens and in Merlin's scheduled emails to them, nowhere else. `seatId` (internal) when a
 * seat on file is who it went to, `memberId` when a member is.
 */
export interface PipelineTo {
  role?: string | null;
  name?: string | null;
  google?: boolean;
  seatId?: string;
  memberId?: string;
  /** The member says this person decides (RN_PIPE2, People on the deal's page). */
  decides?: true;
  /** The member changed their name, their title or whether they decide (RN_PIPE2): that is the member's own work, whoever put the person in first (merlinActed). */
  typed?: true;
  /** When the member made them the one the deal is with (RN_PIPE2): a note that went out before then went to someone else (wroteToAt). `wrote`: the last one that did go to them, from an earlier time as the main person. */
  since?: string;
  wrote?: string;
}

export interface PipelineNote {
  /** On the member's own notes since RN_PIPE2, so one can be changed or deleted. An older one goes by its time (noteKey). */
  id?: string;
  at: string;
  text: string;
  /** A follow-up the member said went out themselves: to the company, or to whoever they asked for an introduction ("nudge"). */
  by?: "you" | "nudge";
}

/* What the new Pipeline keeps on a deal (RN_PIPE2, owner-approved Dec 24, 2026). Every field is the member's own word, none of it is on a deal until they type it there. */

/** Why a deal ended, one tap. "cleared": an old target the member cleared from the list. */
export const LOST_WHY = ["price", "timing", "hired", "other", "silent", "fit"] as const;
export type LostWhy = (typeof LOST_WHY)[number] | "cleared";
export const LOST_WORDS: Record<LostWhy, string> = { price: "Price", timing: "Bad timing", hired: "Hired full time", other: "Chose someone else", silent: "Went silent", fit: "Not a fit", cleared: "Cleared from targets" };
/** How a call went, one tap. "done": they said they had it, and nothing more. */
export const CALL_HOW = ["yes", "proposal", "again", "time", "nofit", "nocall"] as const;
export type CallHow = (typeof CALL_HOW)[number] | "done";
export const CALL_WORDS: Record<CallHow, string> = { yes: "They said yes", proposal: "Wants a proposal", again: "Call again", time: "Needs time", nofit: "Not a fit", nocall: "No call", done: "Call done" };

/** "Remind me Monday". With words it is its own card on that day; without, the deal's next step comes back that day. */
export interface DealRemind {
  day: string;
  text?: string;
  /** When it was set: anything new on the deal after that shows at once. */
  at: string;
}
/** A call the member put in by hand. The calendar gives a day and no time, so this is where "at 2 PM" comes from. */
export interface DealMeet {
  day: string;
  /** HH:MM, their own clock. */
  time?: string;
  at: string;
}
/** Someone else on the deal: `to` is the main person. `google`: put in from the member's Google account, so it goes with that data and is never named outside their own screens. */
export interface DealPerson {
  id: string;
  name: string;
  role?: string;
  decides?: true;
  google?: true;
  /** As on the main person (PipelineTo): changed by hand, and when the last note went to them while the deal was with them. */
  typed?: true;
  wrote?: string;
}
export interface DealCall {
  id: string;
  /** When it was logged. */
  at: string;
  /** The day the call was on, by the member's own calendar: yesterday's call logged today keeps yesterday (lib/dealNext.ts callDay). */
  day?: string;
  how: CallHow;
  text?: string;
}

/** A Won deal's terms, as the member gave them (optional, for Add it as your seat). `rate` is dollars an hour or a month. */
export interface WonTerms {
  pricing: "hourly" | "monthly";
  /** Whole dollars, but an hourly one keeps its cents (187.5) with RN_PIPE2 on. Terms saved before that stay as they are. */
  rate: number;
  hours: number | null;
  /** YYYY-MM. */
  start: string | null;
  /** Expected length in months. */
  months: number | null;
  /** RN_PIPE2. What happens after those months, as the proposal said it. */
  then?: AfterTerm;
  /** "Did this come through Merlin?" */
  merlin: boolean;
  at: string;
  /**
   * From an accepted proposal with scheduled fees (lib/proposals/p3): each stretch of the term with
   * its monthly fee (a step-down is a second stretch), the one-time fees, and the total scheduled
   * fees for the term. `rate` stays the first month's fee. Absent on terms typed by hand and on
   * earlier entries, which keep the one monthly figure.
   */
  schedule?: { from: number; to: number; amount: number }[];
  once?: number;
  total?: number;
  /** RN_PIPE2. A project paid once: `rate` is all of it, in the month work starts. Never a month's pay in a word, a total or the seat it becomes. */
  project?: true;
}
/** "Total for the term: $102,000 (months 1 to 3 $18,500, months 4 to 6 $14,000, $4,500 once)", or null when the terms carry no schedule. */
export function termTotalWords(w: Pick<WonTerms, "schedule" | "once" | "total"> | undefined | null): string | null {
  if (!w || typeof w.total !== "number") return null;
  const parts = [...(w.schedule ?? []).map((p) => `${p.from === p.to ? `month ${p.from}` : `months ${p.from} to ${p.to}`} $${p.amount.toLocaleString("en-US")}`), ...(w.once ? [`$${w.once.toLocaleString("en-US")} once`] : [])];
  return `Total for the term: $${Math.round(w.total).toLocaleString("en-US")}${parts.length > 1 ? ` (${parts.join(", ")})` : ""}`;
}

/**
 * A deal's value as the member typed it: dollars a month. Only ever what they typed (Add a deal, or
 * the deal's card); the benchmark range is a hint beside the box, never filled in for them. A Won
 * deal with terms counts its terms' month (monthlyValue) in place of this.
 */
export interface DealValue {
  amount: number;
  per: "month";
}
/** The most a month a deal may be said to be worth (as the Won terms' monthly cap). */
export const DEAL_VALUE_MAX = 500_000;
/** The seat pitched, at most this long. */
export const PITCH_MAX = 60;

/** The signals already used (or set aside by a correction): only newer ones move the entry again. ISO times, or days for meetings. */
export interface SeenSignals {
  out?: string;
  in?: string;
  met?: string;
  next?: string;
  msg?: string;
  /** The member's own seats at the company when Merlin first looked (a new one after that is a win). */
  seats?: string[];
  /** RN_PIPE2: the day the member last said "Not now" to it. Said on the day of a call, the call no longer brings it back that day. */
  put?: string;
}

export interface PipelineEntry {
  id: string;
  /** Internal company id. */
  companyId: string;
  stage: Stage;
  channel: Channel;
  to: PipelineTo;
  source: Source;
  /** Stage -> when it was reached (ISO), and what it was detected from. */
  dates: Partial<Record<Stage, string>>;
  via: Partial<Record<Stage, Via>>;
  /** YYYY-MM-DD of the next follow-up (open stages only), or null. */
  due: string | null;
  /** Follow-ups sent. */
  follow: number;
  /** When the last note or follow-up went out (ISO). */
  lastOut: string;
  seen: SeenSignals;
  /** The member's conversation on Merlin this went out in (replies there count). */
  conversationId?: string;
  notes: PipelineNote[];
  log: PipelineNote[];
  won?: WonTerms;
  /** A message from the member's public page made or moved it (lib/proof/leads.ts), and `named`: put its sender's name on it. Nothing about the sender. */
  page?: { named?: true };
  /** The member's seat it became (internal id): the seat is confirmed by this win. */
  seatId?: string;
  /** "Change company" put the right company on Merlin (internal id): the member's to open, and to name again (lib/dealCompany.ts). */
  made?: string;
  /** The company the deal's own proposal or contract was written for, when the deal has moved to another one since: the paper stays as it is. */
  papersAt?: string;
  /** The intro (IntroRecord.id) this deal came through. */
  introId?: string;
  /** A lead a peer passed (lib/peers.ts LeadPass): its id and the member who passed it. A win here is counted for them too. */
  lead?: { passId: string; by: string };
  /** The member went with a route in (lib/paths/plan.ts, Your way in): when. The plan itself is State.routes. */
  route?: { at: string };
  /** RN_PIPE2. What the proposal says beside its price, its start and its length ("More terms"). */
  more?: DealMore;
  /** What the member says the deal is worth a month, as they typed it (Add a deal, or the deal's card). Never a guess of Merlin's. */
  value?: DealValue;
  /** The seat the member is pitching there, in their words ("Fractional VP Sales"). */
  pitch?: string;
  /**
   * The member's last "Mark as sent" (pipeline.sent with `mark`), for its Undo (pipeline.unsent): when, and the
   * deal as it was just before (JSON), or null when the tap created it. Kept for MARK_UNDO_MS, never shown.
   */
  markUndo?: {
    /** When the tap was. It is long ago on purpose in a copy of only what changed, and `tap` has the time (tapAt). */
    at: string;
    tap?: string;
    prev: string | null;
    /** `prev` holds only what the tap changed, and this the same after it, so Undo leaves alone what happened since (undoTap). */
    post?: string;
    /** The tap moved the deal by hand, with the new Pipeline off: only the page that moved it offers its Undo. */
    move?: true;
    /** The tap was "Mark as sent": only its Undo stops what the member's workflows began because the note went. */
    mark?: true;
    /** "Change company": the wrong company, and a won deal's client in Money, as they were (lib/dealCompany.ts). */
    company?: import("./dealCompany").Moved;
    /** The intro ask the tap recorded: it goes with the undo. */
    introId?: string;
    /** An answer given on Home's "Your first reply" (planTap): the intro ask as it was (JSON), and the question it put away. */
    intro?: string;
    /** What came of that ask as the tap left it (JSON): anything newer stays. */
    introTo?: string;
    off?: string;
    /** The note it answered for ("Yes, I sent it"), without who it was to: the deal and its intro ask have that. Undo asks again. */
    opened?: Omit<OpenedNote, "companyId" | "to">;
  };
  /**
   * Home's Late card, "Hide this" (pipeline.hideLate): the next move the member hid, as lateSig had it. Hidden while
   * the deal's next move is still that one (same stage, same due day); a new move shows again.
   */
  lateOff?: string;
  /** RN_PIPE2. What a proposal comes to: `value` a month, or `once` for the whole project (never both), from `start` (YYYY-MM) for `months` (absent: ongoing). */
  once?: number;
  start?: string;
  months?: number;
  /** What happens after those months. Absent: not asked yet. */
  then?: AfterTerm;
  /** Times the start month had passed unsigned when the member last set it (lib/money.ts dealMonths counts on from here). */
  moved?: number;
  /** The start month the member said is still right, asked a week before it. */
  onTrack?: string;
  /** The day they said yes. Not signed: still a forecast. */
  saidYes?: string;
  /** Closed: why, and when to check back. Only `never` keeps the company away for good. */
  lostWhy?: LostWhy;
  backOn?: string;
  never?: true;
  /** The closing those three were said about (its date): a later one starts with none of them (tidyDeal). */
  shut?: string;
  remind?: DealRemind;
  meet?: DealMeet;
  people?: DealPerson[];
  calls?: DealCall[];
  /** "Already did it" on an introducer's answer: the answer it was said about (IntroRec.repliedAt). A newer one is news again. */
  did?: string;
  createdAt: string;
  updatedAt: string;
}
const whoseTurn = () => (globalThis as { __merlinOwnerFirst?: { getStore(): { test: boolean } | undefined } }).__merlinOwnerFirst?.getStore();
/** "1" is on for everyone. "owner" is on only while the owner's own request runs, or their test member's (lib/ownerFirst.ts), so off anywhere else. */
export const switched = (v: string | undefined): boolean => v === "1" || (v === "owner" && !!whoseTurn());
/** The same for what reads something real: "owner" is the owner alone, and no test member. */
export const ownersAlone = (v: string | undefined): boolean => v === "1" || (v === "owner" && whoseTurn()?.test === false);
/** The new Pipeline (RN_PIPE2=1, or =owner; server-read): the app learns it from the view. Off, nothing below reads or writes its fields. */
export const pipe2On = (): boolean => switched(process.env.RN_PIPE2);
/** Money, the new Pipeline's third tab (RN_MONEY=1 on top of RN_PIPE2=1). The app learns it from the view too. */
export const moneyOn = (): boolean => pipe2On() && switched(process.env.RN_MONEY);
/** Money for a member's own record, in work done for everyone at once (lib/companyMerge.ts): with "owner", the one who keeps Money already. */
export const moneyKept = (hasBook: boolean): boolean => moneyOn() || (hasBook && [process.env.RN_PIPE2, process.env.RN_MONEY].every((v) => v === "1" || v === "owner"));
/** The look approved on Dec 28, 2026 for Deals and Money (RN_BI=1 on top of RN_PIPE2=1). Off, both are as they were. */
export const biOn = (): boolean => pipe2On() && switched(process.env.RN_BI);
/** "Build it with Claude or ChatGPT" on Money's first step (RN_MONEY_BUILD=1 on top of Money and its look; lib/moneyBuild.ts). Off, no page, answer or tool says a word about it. */
export const moneyBuildOn = (): boolean => moneyOn() && biOn() && ownersAlone(process.env.RN_MONEY_BUILD);
/** How long "Mark as sent" can be undone. */
export const MARK_UNDO_MS = 10 * 60_000;
/**
 * A tap keeps only what it changed for Undo, and an older release puts a kept copy back as if it were the whole deal. So the
 * copies carry a time long past, which that release reads as too late, and their own time in `tap`. Every reader of a copy's time asks undoAtOf.
 */
export const tapAt = (nowMs: number): { at: string; tap: string } => ({ at: iso(0), tap: iso(nowMs) });
export const undoAtOf = (u: NonNullable<PipelineEntry["markUndo"]>): string => u.tap ?? u.at;

export type IntroStatus = "asked" | "made" | "declined";
/**
 * An intro the member asked for. `introducer.memberId`: a member (they see it and can mark it too);
 * otherwise someone from the member's own network, kept here only. `companyId`: the company they
 * asked to be introduced to, when there is one (an ask to an investor may name none).
 */
export interface IntroRecord {
  id: string;
  companyId: string | null;
  introducer: { memberId?: string; name?: string | null; role?: string | null; google?: boolean };
  status: IntroStatus;
  askedAt: string;
  madeAt?: string;
  declinedAt?: string;
  /** Who marked it last: the member who asked, or the introducer. */
  markedBy?: "asker" | "introducer";
  conversationId?: string;
  /** The pipeline entry it opened or joined. */
  entryId?: string;
  /** When the introducer wrote back on Merlin after the ask (who and when, never what they said). */
  repliedAt?: string;
}

export interface PipelineLog {
  entries: PipelineEntry[];
  intros: IntroRecord[];
  /**
   * Home's Follow up, "Hide" on a row that is not a deal's own next move (pipeline.hideRow): the row's key (a proposal that
   * was opened, an intro ask, a case study read, lib/dayTypes.ts) -> when it was hidden (ISO). A new event has a new key.
   */
  off?: Record<string, string>;
  /** "Your first reply" (lib/firstReply.ts): the notes the member opened in Gmail or copied there, until they say whether each went out. One a company. */
  opened?: OpenedNote[];
  /** RN_PIPE_START: the start pages and first actions behind the member, and when. One way (lib/pipeStart.ts). */
  begun?: Begun;
}
/** A note opened from "Your first reply": who it is to and how it goes out, so Home can ask "Did you send it?" on any device. Never its words. */
export interface OpenedNote {
  at: string;
  /** Internal company id. */
  companyId: string;
  to: PipelineTo;
  channel?: Channel;
  /** It asks for an introduction; `route`: the way in it asks along (lib/paths). */
  intro?: boolean;
  route?: string;
  /** A follow-up on this deal, not a first note. */
  follow?: string;
  /** "Not yet": when. Not asked again until the note is opened again. */
  no?: string;
}
/** An opened note is asked about for this long. */
export const OPENED_KEEP_DAYS = 14;
/** Keep the note just opened; an earlier one to the same company goes. Old ones are forgotten. */
export function noteOpened(log: PipelineLog, o: Omit<OpenedNote, "at" | "no">, nowMs: number): void {
  const kept = (log.opened ?? []).filter((x) => x.companyId !== o.companyId && nowMs - Date.parse(x.at) < OPENED_KEEP_DAYS * 86_400_000);
  log.opened = [...kept, { at: new Date(nowMs).toISOString(), ...o }];
}
/** A note went out there: what was opened is answered, and nothing of it is kept. Returns it for Undo, without who it was to. */
export function dropOpened(log: PipelineLog, companyId: string): Omit<OpenedNote, "companyId" | "to"> | undefined {
  const had = log.opened?.find((o) => o.companyId === companyId);
  if (!had) return undefined;
  log.opened = log.opened!.filter((o) => o !== had);
  const { companyId: _c, to: _t, ...note } = had; // eslint-disable-line @typescript-eslint/no-unused-vars
  return note;
}
/** Whether a kept note can still be asked about: young enough, and a follow-up's deal is still open. */
export const openedLives = (log: PipelineLog, o: OpenedNote, nowMs: number): boolean =>
  nowMs - Date.parse(o.at) < OPENED_KEEP_DAYS * 86_400_000 && (!o.follow || log.entries.some((e) => e.id === o.follow && isOpen(e.stage)));
/** Hidden rows are forgotten after this long: the event behind each is long past by then. */
export const ROW_OFF_KEEP_DAYS = 120;
/** Hide a Follow up row by its key, or bring it back. Old ones are forgotten. */
export function hideRow(log: PipelineLog, key: string, undo: boolean, nowMs: number): void {
  const off = (log.off ??= {});
  // "Not now" on a target of the new Home (lib/home3.ts waitKey) holds as long as the target does.
  const mine = new Set(log.entries.map((e) => waitKey(e.id)));
  for (const [k, at] of Object.entries(off)) if (!mine.has(k) && !(nowMs - Date.parse(at) < ROW_OFF_KEEP_DAYS * 86_400_000)) delete off[k];
  if (undo) delete off[key];
  else off[key] = new Date(nowMs).toISOString();
}

/**
 * Today's picks the member added to their targets (Home's "Add to pipeline", source "crystal"): public or internal ids are
 * the caller's. Each keeps its place among the day's picks until the member's own day ends in `tz` (the day "Added today"
 * reads, lib/dayTypes.ts addedWords), so the member sees where it went and can undo it, and the next morning brings new
 * ones. A company added from anywhere else is no pick of the day.
 */
export function pickedToday(log: PipelineLog | undefined, nowMs: number, tz: string): PipelineEntry[] {
  const day = localDay(nowMs, tz);
  return (log?.entries ?? []).filter((e) => e.source === "crystal" && e.via.reach === "you" && localDay(Date.parse(e.createdAt), tz) === day && (isOpen(e.stage) || e.stage === "won"));
}

export const emptyPipeline = (): PipelineLog => ({ entries: [], intros: [] });

/* ---------- days ---------- */

const DAY = 86_400_000;
export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
/** The UTC day `n` business days (Monday to Friday) after the day of `fromMs`. */
export function addBusinessDays(fromMs: number, n: number): string {
  let t = dayMs(dayOf(fromMs));
  let left = Math.max(0, Math.floor(n));
  while (left > 0) {
    t += DAY;
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return dayOf(t);
}
export const addDays = (day: string, n: number) => dayOf(dayMs(day) + n * DAY);
/** Whole days from one day to another (UTC). */
export const daysBetween = (fromIso: string, toMs: number) => Math.max(0, Math.round((dayMs(dayOf(toMs)) - dayMs(String(fromIso).slice(0, 10))) / DAY));
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) && Number.isFinite(dayMs(v));

/* ---------- changing an entry (in place) ---------- */

const flat = (v: unknown, max = 120) => String(v ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Text the member typed, kept as typed (line breaks too), within the limit. */
export function cleanNote(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, PIPELINE_LIMITS.noteChars);
}
export function cleanTo(raw: unknown): PipelineTo {
  const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const to: PipelineTo = {};
  const role = flat(x.role, 80);
  const name = flat(x.name, 80);
  if (role) to.role = role;
  if (name) to.name = name;
  if (x.google === true) to.google = true;
  return to;
}

const iso = (ms: number) => new Date(ms).toISOString();
function logLine(e: PipelineEntry, text: string, nowMs: number, by?: PipelineNote["by"]) {
  e.log.push({ at: iso(nowMs), text, ...(by ? { by } : {}) });
  if (e.log.length > PIPELINE_LIMITS.log) e.log.splice(0, e.log.length - PIPELINE_LIMITS.log);
  e.updatedAt = iso(nowMs);
}

/** The next follow-up after a change at `atMs`: FOLLOW_UP_BUSINESS_DAYS business days on, while the deal is open. Target has none: nothing went out yet. */
const nextDue = (stage: Stage, atMs: number) => (isOpen(stage) && stage !== "reach" ? addBusinessDays(atMs, FOLLOW_UP_BUSINESS_DAYS) : null);

/** When a closed deal closed. */
const closedAt = (e: PipelineEntry) => e.dates[e.stage] ?? e.updatedAt;
/** Past the limit the oldest closed deals make room, never one with a day to check back still ahead: the member was promised that day. */
function makeRoom(log: PipelineLog, nowMs: number) {
  const over = log.entries.length - PIPELINE_LIMITS.entries;
  if (over <= 0) return;
  const closed = log.entries.filter((e) => !isOpen(e.stage) && e.stage !== "won" && !(e.backOn && e.backOn >= dayOf(nowMs))).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  for (const c of closed.slice(0, over)) log.entries.splice(log.entries.indexOf(c), 1);
}
/**
 * The deal to carry on with when the member comes back to a company: the one closed last there, when it has a day to check
 * back (RN_PIPE2). None while another deal there is open or won.
 */
export function backEntry(log: PipelineLog | undefined, companyId: string): PipelineEntry | null {
  const all = (log?.entries ?? []).filter((e) => e.companyId === companyId);
  if (!all.length || all.some((e) => isOpen(e.stage) || e.stage === "won")) return null;
  const last = all.reduce((a, b) => (closedAt(b) > closedAt(a) ? b : a));
  return pipe2On() && last.backOn && NEVER_AGAIN_STAGES.includes(last.stage) ? last : null;
}

/** The open entry at a company, or the latest one. */
export function entryAt(log: PipelineLog | undefined, companyId: string): PipelineEntry | null {
  const all = (log?.entries ?? []).filter((e) => e.companyId === companyId);
  return all.find((e) => isOpen(e.stage)) ?? [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
}

/**
 * Something went out to a company: a new entry at Sent with a follow-up in 3 business days. A
 * company with an open entry keeps it: a note sent again counts as a follow-up (the same note used
 * twice in half an hour is one send). An entry that went quiet comes back to Sent.
 */
export function openEntry(
  log: PipelineLog,
  o: { id: string; companyId: string; channel: Channel; to?: PipelineTo; source: Source; via: Via; nowMs: number; atMs?: number; introId?: string; conversationId?: string; lead?: { passId: string; by: string } },
): { entry: PipelineEntry; created: boolean } {
  const atMs = o.atMs ?? o.nowMs;
  const at = iso(atMs);
  dropOpened(log, o.companyId);
  const had = log.entries.find((e) => e.companyId === o.companyId && (isOpen(e.stage) || e.stage === "quiet"));
  // Written to again before or on the day to check back: the same deal carries on at Sent, with its people, notes and price. What came in before this note is no reply to it.
  const back = had ? null : backEntry(log, o.companyId);
  if (back) {
    moveEntry(back, "sent", o.nowMs);
    Object.assign(back, { channel: o.channel, lastOut: at, follow: 0, due: nextDue("sent", atMs) });
    back.dates.sent = at;
    back.via.sent = o.via;
    back.log[back.log.length - 1].text = `Sent ${CHANNEL_HOW[o.channel]}`;
    if (o.to?.name || o.to?.role) back.to = o.to;
    if (o.introId) back.introId = o.introId;
    if (o.conversationId) back.conversationId = o.conversationId;
    if (o.lead && !back.lead) back.lead = o.lead;
    return { entry: back, created: false };
  }
  if (had) {
    // A message on Merlin opened it a moment ago, and it was a move's note: it came from the move.
    if (MERLIN_SOURCES.includes(o.source) && !MERLIN_SOURCES.includes(had.source)) had.source = o.source;
    if (o.introId && !had.introId) had.introId = o.introId;
    if (o.lead && !had.lead) had.lead = o.lead;
    if (o.conversationId && !had.conversationId) had.conversationId = o.conversationId;
    if (o.to?.memberId && !had.to.memberId) had.to = { ...had.to, ...o.to };
    // A deal waiting at Target (a peer's lead, or a route the member went with, routeEntry): the member's
    // note or first step went out, so it moves to Sent, as a new deal would land there. Its first send, not a follow-up.
    if (had.stage === "reach") {
      had.channel = o.channel;
      if (o.to && (o.to.role || o.to.name || o.to.seatId)) had.to = { ...o.to, ...(had.to.memberId && !o.to.memberId ? { memberId: had.to.memberId } : {}) };
      moveTo(had, "sent", o.via, atMs, o.nowMs);
      had.lastOut = at;
      return { entry: had, created: false };
    }
    // Sent as an intro ask, with nobody at the company written to yet: this is the first note there, and who the deal is with now.
    if (had.stage === "sent" && had.introId && !had.to.name && !had.to.role && !had.to.memberId && (o.to?.name || o.to?.role)) {
      had.to = o.to;
      had.channel = o.channel;
      had.lastOut = iso(Math.max(atMs, Date.parse(had.lastOut) + 1));
      had.due = nextDue("sent", atMs);
      logLine(had, `Sent ${CHANNEL_HOW[o.channel]}`, o.nowMs);
      return { entry: had, created: false };
    }
    if (sameNote(had, atMs)) return { entry: had, created: false };
    if (had.stage === "quiet") {
      moveTo(had, "sent", o.via, atMs, o.nowMs);
      if (firstReplyOn()) had.dates.sent = at;
      had.lastOut = at;
      return { entry: had, created: false };
    }
    followedUp(had, o.via, atMs, o.nowMs, o.via === "note" ? "you" : undefined);
    return { entry: had, created: false };
  }
  const entry: PipelineEntry = {
    id: o.id,
    companyId: o.companyId,
    stage: "sent",
    channel: o.channel,
    to: o.to ?? {},
    source: o.source,
    dates: { sent: at },
    via: { sent: o.via },
    due: nextDue("sent", atMs),
    follow: 0,
    lastOut: at,
    seen: {},
    notes: [],
    log: [],
    ...(o.introId ? { introId: o.introId } : {}),
    ...(o.conversationId ? { conversationId: o.conversationId } : {}),
    ...(o.lead ? { lead: o.lead } : {}),
    createdAt: iso(o.nowMs),
    updatedAt: iso(o.nowMs),
  };
  logLine(entry, `Sent ${CHANNEL_HOW[o.channel]}`, o.nowMs);
  log.entries.push(entry);
  makeRoom(log, o.nowMs);
  return { entry, created: true };
}

/**
 * A lead a peer passed (lib/peers.ts): a new entry at Target, with no follow-up due (nothing
 * went out yet). A company with an open entry keeps it as it is; the caller notes the lead on it.
 */
export function openLead(log: PipelineLog, o: { id: string; companyId: string; nowMs: number; lead: { passId: string; by: string }; conversationId?: string }): { entry: PipelineEntry; created: boolean } {
  const had = log.entries.find((e) => e.companyId === o.companyId && (isOpen(e.stage) || e.stage === "quiet"));
  if (had) {
    had.lead ??= o.lead;
    return { entry: had, created: false };
  }
  const at = iso(o.nowMs);
  const entry: PipelineEntry = {
    id: o.id,
    companyId: o.companyId,
    stage: "reach",
    channel: "intro",
    to: {},
    source: "peer",
    dates: { reach: at },
    via: { reach: "peer" },
    due: null,
    follow: 0,
    lastOut: at,
    seen: {},
    notes: [],
    log: [],
    lead: o.lead,
    ...(o.conversationId ? { conversationId: o.conversationId } : {}),
    createdAt: at,
    updatedAt: at,
  };
  logLine(entry, "Target: a peer referred this to you", o.nowMs);
  log.entries.push(entry);
  makeRoom(log, o.nowMs);
  return { entry, created: true };
}

/**
 * Someone at the company sent the form on one of the member's public pages (lib/proof/leads.ts): its open deal goes to Replied and is
 * due today, or a new one starts there. Never back: a deal further on stays where it is. One the member closed is left closed beside
 * the new one, and a company that is a client already gets no deal. `moved`: the stage changed. `from`: what it was.
 */
export function pageLead(log: PipelineLog, o: { id: string; companyId: string; name: string; role?: string | null; nowMs: number }): { entry: PipelineEntry | null; created: boolean; moved: boolean; from: Stage | null } {
  const at = iso(o.nowMs);
  const all = log.entries.filter((e) => e.companyId === o.companyId);
  const had = all.find((e) => isOpen(e.stage)) ?? all.find((e) => e.stage === "quiet");
  const to: PipelineTo = { name: o.name, ...(o.role ? { role: o.role } : {}) };
  if (had) {
    const from = had.stage;
    const moved = from === "reach" || from === "sent" || from === "quiet";
    if (moved) moveTo(had, "replied", "page", o.nowMs, o.nowMs);
    if (!had.to.name && !had.to.memberId) had.to = { ...had.to, ...to };
    if (moved) had.due = dayOf(o.nowMs);
    logLine(had, `${o.name} wrote to you from your page`, o.nowMs);
    return { entry: had, created: false, moved, from };
  }
  if (all.some((e) => e.stage === "won")) return { entry: null, created: false, moved: false, from: null };
  const entry: PipelineEntry = {
    id: o.id, companyId: o.companyId, stage: "replied", channel: "email", to, source: "message", dates: { replied: at }, via: { replied: "page" },
    due: dayOf(o.nowMs), follow: 0, lastOut: at, seen: {}, notes: [], log: [], createdAt: at, updatedAt: at,
  };
  logLine(entry, `${o.name} wrote to you from your page`, o.nowMs);
  log.entries.push(entry);
  makeRoom(log, o.nowMs);
  return { entry, created: true, moved: true, from: null };
}

/**
 * Once (State.flags.reachStage): peers' leads stored before Target existed, opened at Sent
 * though nothing went out from the member yet, move to Target. Such an entry came from a lead
 * (lead set, source peer), is still at Sent as it was opened (via message, no follow-up, nothing out
 * or seen since). Every other deal is left as it is. Returns how many moved.
 */
export function migrateLeadsToReach(log: PipelineLog | undefined): number {
  let n = 0;
  for (const e of log?.entries ?? []) {
    if (!e.lead || e.source !== "peer" || e.stage !== "sent" || e.via.sent !== "message" || e.follow > 0) continue;
    if (e.lastOut !== e.dates.sent || e.seen.out || e.seen.in || e.seen.msg || e.seen.met || e.seen.next) continue;
    if (Object.keys(e.dates).some((k) => k !== "sent")) continue;
    e.stage = "reach";
    e.dates = { reach: e.dates.sent ?? e.createdAt };
    e.via = { reach: "peer" };
    e.due = null;
    e.log.push({ at: e.updatedAt, text: "Target: a peer referred this to you" });
    n++;
  }
  return n;
}

/**
 * Go with a route (Your way in, lib/paths/plan.ts): the company's open deal takes the route, or a
 * new deal waits at Target (nothing sent yet, no follow-up due), as a peer's lead does, until
 * the member's first step goes out: openEntry (their note or message) or their Gmail (detectEntry)
 * then moves it to Sent by the same rules. Nothing is sent here.
 */
export function routeEntry(log: PipelineLog, o: { id: string; companyId: string; channel: Channel; source: Source; nowMs: number }): { entry: PipelineEntry; created: boolean } {
  const had = log.entries.find((e) => e.companyId === o.companyId && (isOpen(e.stage) || e.stage === "quiet"));
  if (had) {
    if (!had.route) logLine(had, "Chose a route in", o.nowMs);
    had.route = { at: iso(o.nowMs) };
    had.updatedAt = iso(o.nowMs);
    return { entry: had, created: false };
  }
  const at = iso(o.nowMs);
  const entry: PipelineEntry = {
    id: o.id,
    companyId: o.companyId,
    stage: "reach",
    channel: o.channel,
    to: {},
    source: o.source,
    dates: { reach: at },
    via: { reach: "you" },
    due: null,
    follow: 0,
    lastOut: at,
    seen: {},
    notes: [],
    log: [],
    route: { at },
    createdAt: at,
    updatedAt: at,
  };
  logLine(entry, "Target: you chose a route in", o.nowMs);
  log.entries.push(entry);
  makeRoom(log, o.nowMs);
  return { entry, created: true };
}

/** The most companies one "Add to pipeline" takes (the workbench's selection, a page of rows). */
export const PIPELINE_ADD_MAX = 100;

/**
 * Add a company from a list (the workbench's "Add to pipeline", source "record"): a new deal waits
 * at Target, with nothing sent and no follow-up due, until the member's first note or email
 * moves it to Sent by the usual rules (openEntry, detectEntry). A company with an open deal keeps
 * it as it is (`created` false), so adding twice never makes a second deal or moves one back.
 */
export function addEntry(log: PipelineLog, o: { id: string; companyId: string; nowMs: number; source?: Source; /** RN_PIPE2: added by hand where the deal went quiet, that deal comes back (`woke`), so an add never does nothing. */ wake?: boolean }): { entry: PipelineEntry; created: boolean; woke?: true } {
  const had = log.entries.find((e) => e.companyId === o.companyId && (isOpen(e.stage) || e.stage === "quiet"));
  if (had && had.stage === "quiet" && o.wake && reopenEntry(had, o.nowMs)) return { entry: had, created: false, woke: true };
  if (had) return { entry: had, created: false };
  // A company with a day to check back, put in again by hand before it: the same deal, at Target.
  const back = backEntry(log, o.companyId);
  if (back) {
    moveEntry(back, "reach", o.nowMs);
    back.dates.reach = iso(o.nowMs);
    return { entry: back, created: false, woke: true };
  }
  const at = iso(o.nowMs);
  const entry: PipelineEntry = {
    id: o.id,
    companyId: o.companyId,
    stage: "reach",
    channel: "email",
    to: {},
    source: o.source ?? "record",
    dates: { reach: at },
    via: { reach: "you" },
    due: null,
    follow: 0,
    lastOut: at,
    seen: {},
    notes: [],
    log: [],
    createdAt: at,
    updatedAt: at,
  };
  logLine(entry, o.source === "crystal" ? "Target: you added it from your Crystal Ball" : "Target: you added it from a list", o.nowMs);
  log.entries.push(entry);
  makeRoom(log, o.nowMs);
  return { entry, created: true };
}

/**
 * What belongs to the stage a deal just left goes with it (RN_PIPE2's own fields: none is on a deal before that). A reminder
 * with words stays while the deal is open or won. Price, start month, people and calls stay, so a deal that comes back has them.
 */
function settle(e: PipelineEntry, nowMs: number) {
  const s = e.stage;
  if (s !== "meeting" && s !== "proposal") delete e.meet;
  if (e.remind && (!e.remind.text || (!isOpen(s) && s !== "won"))) delete e.remind;
  if (s !== "lost" && s !== "notnow") delete e.lostWhy, delete e.backOn, delete e.never, delete e.shut;
  if (s !== "proposal") delete e.saidYes, delete e.moved, delete e.onTrack;
  // Back at Proposal with a month from the last time round: a month already over is asked for again, never counted as moved.
  else if (e.start && e.start < monthOf(firstToday(nowMs))) {
    delete e.start;
    if (e.more) putMore(e, { ...e.more, from: undefined, to: undefined, later: undefined });
  }
}
/** Put these terms on a deal, or take them off when nothing is left of them. */
function putMore(e: PipelineEntry, m: DealMore | null | undefined): void {
  const more = tidy(m);
  if (more) e.more = more;
  else delete e.more;
}
/** The price is another one, by the month or once: what the old one was for goes, and what only the other way to pay has. */
const newPrice = (m: DealMore, once: boolean): DealMore => ({ ...m, by: undefined, price: undefined, many: undefined, later: undefined, ...(once ? { notice: undefined } : { pays: undefined, span: undefined }) });
/** A deal's terms as lib/dealMore.ts reads them. */
export const saysNow = (e: Pick<PipelineEntry, "value" | "once" | "start" | "months" | "then" | "more">): DealSays => ({ value: e.value?.amount ?? null, once: e.once ?? null, start: e.start ?? null, months: e.months ?? null, then: e.then ?? null, more: e.more ?? null });
/**
 * What another release left behind on a deal it moved without knowing these fields (RN_PIPE2): an answer is about the stage, or
 * the closing, it was given at, and never comes back as a fact at a later one. Two prices: the month's is the newer. Returns
 * whether anything went.
 */
export function tidyDeal(e: PipelineEntry): boolean {
  const had = Object.keys(e).length;
  if (e.value && e.once) delete e.once;
  const s = e.stage;
  const asked = s === "lost" || s === "notnow";
  if ((e.lostWhy || e.backOn || e.never || e.shut) && (!asked || (e.shut && e.shut !== e.dates[s]))) delete e.lostWhy, delete e.backOn, delete e.never, delete e.shut;
  // A day apart is the same day somewhere: the yes is the member's own day, the stage's date is not.
  if (e.saidYes && (s !== "proposal" || (e.dates.proposal && daysFrom(e.dates.proposal, e.saidYes) < -1))) delete e.saidYes;
  if (e.meet && s !== "meeting" && s !== "proposal") delete e.meet;
  return Object.keys(e).length !== had;
}
/** The earliest day it is anywhere at `nowMs`: nothing dated on or after it can be in any member's past. */
const firstToday = (nowMs: number) => dayOf(nowMs - 12 * 3_600_000);

/** The three ways a deal closes. */
const SHUT: readonly Stage[] = ["lost", "notnow", "quiet"];
/** Open again, or closed another way: the closing before is over, and its day is never read as this one's. */
function forgetShut(e: PipelineEntry) {
  for (const st of SHUT) {
    delete e.dates[st];
    delete e.via[st];
  }
}
const LOG_WORDS: Record<Stage, string> = {
  reach: "Target",
  sent: "Back to Sent",
  replied: "They replied",
  meeting: "Meeting",
  proposal: "Proposal sent",
  won: "Won",
  lost: "Marked lost",
  notnow: "Marked not now",
  quiet: "Went quiet",
};
/** Move an entry to a stage, with what it was detected from. The next follow-up is set from when it happened. */
function moveTo(e: PipelineEntry, stage: Stage, via: Via, atMs: number, nowMs: number) {
  const back = LINE.indexOf(stage) >= 0 && LINE.indexOf(e.stage) > LINE.indexOf(stage);
  forgetShut(e);
  e.stage = stage;
  // Back at the start: the follow-ups of the last time round don't count towards going quiet again.
  if (stage === "sent" || stage === "reach") e.follow = 0;
  if (!e.dates[stage] || back) e.dates[stage] = iso(atMs);
  e.via[stage] = via;
  e.due = nextDue(stage, Math.max(atMs, nowMs - 365 * DAY));
  if (stage !== "won") delete e.won;
  settle(e, nowMs);
  logLine(e, `${LOG_WORDS[stage]}${via === "you" || via === "auto" ? "" : ` (${VIA_WORDS[via].replace(/^(From|Detected from) /, "").replace(/^your /, "your ")})`}`, nowMs);
}

/** A follow-up went out: counted, logged, and the next one is due 3 business days on. */
export function followedUp(e: PipelineEntry, via: Via, atMs: number, nowMs: number, by?: PipelineNote["by"]) {
  e.follow++;
  e.lastOut = iso(atMs);
  if (e.remind && !e.remind.text) delete e.remind;
  // At Target the only thing to follow up is an intro ask: the next nudge is as far on as any other.
  e.due = e.stage === "reach" ? addBusinessDays(atMs, FOLLOW_UP_BUSINESS_DAYS) : nextDue(e.stage, atMs);
  waitForRemind(e);
  logLine(e, `Followed up${via === "gmail" ? " (your Gmail)" : ""}`, nowMs, firstReplyOn() ? by : undefined);
}

/** A day the member picked themselves, later than the follow-up Merlin would set, is the day (RN_PIPE2): the board never calls late what Today puts away until then. */
function waitForRemind(e: PipelineEntry) {
  if (pipe2On() && e.remind?.text && e.due && e.remind.day > e.due && !e.meet) e.due = e.remind.day;
}

/** Snooze the follow-up: `days` calendar days on from the later of today and its due day. */
export function snoozeFollowUp(e: PipelineEntry, days: number, nowMs: number, own?: string | null) {
  const today = own ?? dayOf(nowMs);
  const from = e.due && e.due > today ? e.due : today;
  e.due = addDays(from, Math.max(1, Math.min(60, Math.floor(days))));
  if (own && pipe2On()) e.seen.put = own;
  logLine(e, `Follow-up moved to ${shortDay(e.due)}`, nowMs);
}

export function addNote(e: PipelineEntry, text: string, nowMs: number, id?: string): boolean {
  const t = cleanNote(text);
  if (!t) return false;
  e.notes.push({ ...(id ? { id } : {}), at: iso(nowMs), text: t });
  if (e.notes.length > PIPELINE_LIMITS.notes) e.notes.splice(0, e.notes.length - PIPELINE_LIMITS.notes);
  e.updatedAt = iso(nowMs);
  return true;
}

/** Lost or Not now: the member's one tap. */
export function closeEntry(e: PipelineEntry, stage: ManualStage, nowMs: number) {
  if (e.stage === stage) return;
  moveTo(e, stage, "you", nowMs, nowMs);
}

/**
 * The member moves a deal to a stage by hand ("Move to..."), on every plan: they know what Merlin
 * can't see (a reply by email without Gmail, a call, a signature on paper). Recorded as via "you".
 * Back along the line, the stages past it are taken off (they didn't happen, the member says); a
 * close (Went quiet, Lost, Not now) goes when the deal opens again or closes another way. A Won
 * left keeps no terms and confirms no seat. At Target or Sent, silence counts from now.
 * Returns whether it changed.
 */
export function moveEntry(e: PipelineEntry, stage: MoveStage, nowMs: number): boolean {
  if (e.stage === stage || !isMoveStage(stage)) return false;
  const at = LINE.indexOf(stage);
  for (const st of STAGES) {
    if (st === stage) continue;
    const i = LINE.indexOf(st);
    if ((at >= 0 && (i > at || i < 0)) || (at < 0 && i < 0)) {
      delete e.dates[st];
      delete e.via[st];
    }
  }
  if (stage !== "won") unwin(e);
  moveTo(e, stage, "you", nowMs, nowMs);
  if (stage === "reach" || stage === "sent") e.lastOut = iso(nowMs);
  e.log[e.log.length - 1].text = `You moved it to ${STAGE_WORDS[stage]}`;
  return true;
}

/** A Won taken back: its terms go, and the seat it confirmed is no longer this win's (kept as seen, so it never wins it again by itself). */
function unwin(e: PipelineEntry) {
  delete e.won;
  if (e.seatId) {
    if (!(e.seen.seats ??= []).includes(e.seatId)) e.seen.seats.push(e.seatId);
    delete e.seatId;
  }
}

/** The stage an entry was at before its current one: the furthest on the way to Won that it reached, short of `below`. */
function stageBefore(e: PipelineEntry, below: Stage | null): Stage {
  const cap = below ? LINE.indexOf(below) : LINE.length;
  for (let i = (cap < 0 ? LINE.length : cap) - 1; i >= 0; i--) if (e.dates[LINE[i]] && LINE[i] !== "won") return LINE[i];
  return "sent";
}

/** Undo the member's Lost, Not now, a Went quiet or a Won: back to where it was. */
export function reopenEntry(e: PipelineEntry, nowMs: number): boolean {
  if (isOpen(e.stage)) return false;
  const was = e.stage;
  const back = stageBefore(e, was === "won" ? "won" : null);
  delete e.dates[was];
  delete e.via[was];
  if (was === "won") unwin(e);
  forgetShut(e);
  e.stage = back;
  e.due = nextDue(back, nowMs);
  // Silence counts from now, and so do the follow-ups: it never goes quiet again on its first day back.
  e.lastOut = iso(nowMs);
  if (back === "sent" || back === "reach") e.follow = 0;
  settle(e, nowMs);
  logLine(e, `Back to ${STAGE_WORDS[back]}`, nowMs);
  return true;
}

/**
 * A detection was wrong ("Not a reply", "Not a meeting", "Not a win"): the signal behind it is set
 * aside (only a newer one counts; a seat that won it never wins it again by itself), and the entry
 * goes back to the stage before. Only a detected stage, never Sent, and never a Won the member set.
 */
export function correctEntry(e: PipelineEntry, sig: CompanySignals | undefined, nowMs: number): boolean {
  if (e.stage === "won") {
    if (!e.via.won || e.via.won === "you") return false;
    delete e.dates.won;
    delete e.via.won;
    unwin(e);
    e.stage = stageBefore(e, "won");
    e.due = nextDue(e.stage, nowMs);
    e.lastOut = iso(nowMs);
    settle(e, nowMs);
    logLine(e, "You said that wasn't a win", nowMs);
    return true;
  }
  if (e.stage !== "replied" && e.stage !== "meeting") return false;
  const was = e.stage;
  if (was === "replied") {
    if (sig?.inAt) e.seen.in = maxIso(e.seen.in, sig.inAt);
    if (sig?.msgAt) e.seen.msg = maxIso(e.seen.msg, sig.msgAt);
  } else {
    if (sig?.metDay) e.seen.met = maxIso(e.seen.met, sig.metDay);
    if (sig?.nextDay) e.seen.next = maxIso(e.seen.next, sig.nextDay);
  }
  delete e.dates[was];
  delete e.via[was];
  e.stage = stageBefore(e, was);
  e.due = nextDue(e.stage, nowMs);
  settle(e, nowMs);
  logLine(e, was === "replied" ? "You said that wasn't a reply" : "You said that wasn't a meeting about this", nowMs);
  return true;
}
const maxIso = (a: string | undefined, b: string) => (!a || b > a ? b : a);

/** What came of asking someone for an introduction: these moments are no note to the company. */
const INTRO_LINES = ["Asked for an intro", "The intro was made", "The intro didn't happen"];
/** When the member wrote, oldest first: to the company, or (`asker`) to whoever they asked for an introduction there, nudges included. */
function sends(log: PipelineEntry["log"], asker: boolean): string[] {
  const moments = new Set(log.filter((l) => INTRO_LINES.includes(l.text)).map((l) => l.at));
  const out: string[] = [];
  let open = false;
  for (const l of log) {
    const nudge = l.by ? l.by === "nudge" : open && l.text === "Followed up";
    if (INTRO_LINES.includes(l.text)) {
      open = l.text === INTRO_LINES[0];
      if (open && asker) out.push(l.at);
    } else if (nudge ? asker : !asker && !moments.has(l.at) && /^(Sent |Followed up|Back to Sent \()/.test(l.text)) out.push(l.at);
  }
  return out;
}
/**
 * When the last note to the company really went out, or null: nothing has yet. `lastOut` is when a deal's silence began, which is
 * also the moment it was reopened, moved by hand, or somebody was asked for an introduction there. A deal the member only ever
 * moved to Sent went out that day, as they say. `asker`: the last word to whoever was asked for the introduction instead.
 */
export function noteOut(e: Pick<PipelineEntry, "lastOut" | "log"> & { dates?: PipelineEntry["dates"] }, asker = false): string | null {
  // A send Gmail saw has a time of its own, on no line of the log.
  if (!asker && !e.log.some((l) => l.at === e.lastOut)) return e.lastOut;
  return sends(e.log, asker).at(-1) ?? (e.log.some((l) => l.text === INTRO_LINES[0]) ? null : (e.dates?.sent ?? null));
}
export const lastSend = (e: Parameters<typeof noteOut>[0], asker = false): string => noteOut(e, asker) ?? e.dates?.sent ?? e.lastOut;
/** The same note said twice within half an hour is one. Measured from the last note itself, never from a deal reopened or an introduction since. */
export const sameNote = (e: PipelineEntry, atMs: number, asker = false): boolean => atMs - Date.parse((firstReplyOn() ? noteOut(e, asker) : e.lastOut) ?? "") < SAME_SEND_MS;

/**
 * One answer on Home's "Your first reply" (lib/firstReply.ts):
 *   replied  they replied           wait      not yet: the question goes until a newer note
 *   talk     they want to talk      notnow, no   they don't: the deal closes and the plan moves on
 *   made, declined   the introduction asked for
 *   booked   the call is booked     notReply  what Merlin saw was no reply
 *   later    the follow-up waits a few days more
 */
export const PLAN_DOS = ["replied", "wait", "talk", "notnow", "no", "made", "declined", "booked", "notReply", "later"] as const;
export type PlanDo = (typeof PLAN_DOS)[number];
/** Where a deal stood when its card was drawn. An answer to anything else is refused: the deal has moved on. */
export const planSeen = (e: Pick<PipelineEntry, "stage">, i?: Pick<IntroRecord, "status"> | null): string => `${e.stage}|${i?.status ?? ""}`;
/** The same for "Did you send the note?": every deal at the company, and the follow-ups that went out on it. */
export const noteSeen = (es: readonly (Pick<PipelineEntry, "stage" | "follow"> & { intro?: Pick<IntroRecord, "status"> | null })[]): string => es.map((e) => `${planSeen(e, e.intro)}|${e.follow}`).sort().join(",");
/**
 * Give the answer, and keep the deal, its intro ask and the question as they were for Undo ("pipeline.unsent").
 * `key`: the question's own (wait, talk). `seen`: planSeen when the card was drawn. `today`: the new Pipeline is on (RN_PIPE2),
 * and this is the member's own day: Undo then keeps only what the answer changed, and a deal it closes gets its day to check
 * back. False when the deal has moved on since, or the answer doesn't fit it: nothing changes.
 */
export function planTap(log: PipelineLog, e: PipelineEntry, o: { do: PlanDo; seen: string; key?: string; /** The follow-up day the card had: "later" said twice puts it off once. */ due?: string | null; sig?: CompanySignals }, nowMs: number, today: string | null = null): boolean {
  const intro = e.introId ? log.intros.find((i) => i.id === e.introId) : undefined;
  if (planSeen(e, intro) !== o.seen) return false;
  const asks = o.do === "wait" || o.do === "talk";
  if (asks && !o.key) return false;
  // Said already, by a second tap or on another screen: one answer, with the first tap's Undo.
  if (asks && log.off?.[o.key!]) return true;
  if (o.do === "later" && (o.due === undefined ? putOff(e, nowMs) : e.due !== o.due)) return isOpen(e.stage);
  const was = beforeTap(e);
  const askWas = intro && JSON.stringify(intro);
  let done = true;
  if (asks) hideRow(log, o.key!, false, nowMs);
  else if (o.do === "replied" || o.do === "booked") done = moveEntry(e, o.do === "booked" ? "meeting" : "replied", nowMs);
  else if (o.do === "notnow" || o.do === "no") closeEntry(e, o.do === "no" ? "lost" : "notnow", nowMs);
  else if (o.do === "notReply") done = correctEntry(e, o.sig, nowMs);
  else if (o.do === "later") {
    if ((done = isOpen(e.stage))) snoozeFollowUp(e, SNOOZE_FOLLOW_UP_DAYS, nowMs, today);
  } else if (!intro) done = false;
  else {
    markIntro(intro, o.do === "made" ? "made" : "declined", "asker", nowMs);
    introAnswered(e, intro.status, nowMs, today ?? undefined);
  }
  if (!done) return false;
  if (today) checkBack(e, today);
  keepUndo(e, was, nowMs, { ...(intro && askWas !== JSON.stringify(intro) ? { intro: askWas, introTo: JSON.stringify(outcome(intro)) } : {}), ...(asks ? { off: o.key } : {}) });
  return true;
}
/** Put off minutes ago and still as that tap left it (a page that doesn't say the day its card had). */
function putOff(e: PipelineEntry, nowMs: number): boolean {
  const u = e.markUndo;
  if (!u?.prev || !u.post || nowMs - Date.parse(undoAtOf(u)) > MARK_UNDO_MS) return false;
  const [was, left] = [JSON.parse(u.prev), JSON.parse(u.post)] as [Partial<PipelineEntry>, Partial<PipelineEntry>];
  return "due" in left && left.due === e.due && was.due !== e.due && Object.keys({ ...was, ...left }).every((k) => k === "due" || k === "log" || k === "seen");
}
/* ---------- Undo ---------- */

type Bag = Record<string, unknown>;
/** Lists on a deal are undone row by row, so what was typed since stays. */
const LISTS = ["notes", "log", "people", "calls"] as const;
type Row = { id?: string; at?: string; text?: string };
const rowKey = (r: Row) => r.id ?? `${r.at}|${r.text}`;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const copyOf = (e: PipelineEntry): Bag => {
  const { markUndo: _drop, ...rest } = e;
  return JSON.parse(JSON.stringify(rest)) as Bag;
};
/** The deal just before a tap, for keepUndo. */
export const beforeTap = (e: PipelineEntry): string => JSON.stringify(copyOf(e));
/** Keep, for a few minutes, only what a tap changed: `prev` as it was, `post` as the tap left it (of a list, only the rows it touched). */
export function keepUndo(e: PipelineEntry, was: string, nowMs: number, beside: Pick<NonNullable<PipelineEntry["markUndo"]>, "mark" | "company" | "introId" | "intro" | "introTo" | "off" | "opened"> = {}): void {
  const before = JSON.parse(was) as Bag;
  const after = copyOf(e);
  const prev: Bag = {};
  const post: Bag = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === "updatedAt" || same(before[k], after[k])) continue;
    if ((LISTS as readonly string[]).includes(k)) {
      const [a, b] = [(before[k] ?? []) as Row[], (after[k] ?? []) as Row[]];
      prev[k] = a.flatMap((r, i) => (b.some((x) => same(x, r)) ? [] : [[i, r]]));
      post[k] = b.filter((r) => !a.some((x) => same(x, r)));
      continue;
    }
    if (k in before) prev[k] = before[k];
    if (k in after) post[k] = after[k];
  }
  // The same note marked sent twice changes nothing the second time: the first tap's Undo stays.
  const { mark: _mark, ...also } = beside;
  if (Object.keys(prev).length || Object.keys(post).length || Object.keys(also).length) e.markUndo = { ...tapAt(nowMs), prev: JSON.stringify(prev), post: JSON.stringify(post), ...beside };
}
/**
 * Take the last tap back: each thing it changed goes back as it was, unless something changed it again since (another tab, a
 * reply that came in), which stays. A deal that has moved on to another stage since is left alone: false.
 */
export function undoTap(e: PipelineEntry, nowMs: number): boolean {
  const u = e.markUndo;
  if (!u?.post || u.prev === null) return false;
  const prev = JSON.parse(u.prev) as Bag;
  const post = JSON.parse(u.post) as Bag;
  if ("stage" in post && post.stage !== e.stage) return false;
  const now = e as unknown as Bag;
  for (const k of new Set([...Object.keys(prev), ...Object.keys(post)])) {
    if ((LISTS as readonly string[]).includes(k)) {
      const was = (prev[k] ?? []) as [number, Row][];
      const left = (post[k] ?? []) as Row[];
      const rows: Row[] = [];
      for (const r of (now[k] ?? []) as Row[]) {
        const mine = left.some((x) => same(x, r));
        const old = was.find(([, x]) => rowKey(x) === rowKey(r));
        // The tap's own row goes; one it changed goes back as it was, unless it was changed again since.
        if (mine && !old) continue;
        rows.push(mine && old ? old[1] : r);
      }
      for (const [i, r] of was) if (!rows.some((x) => rowKey(x) === rowKey(r))) rows.splice(Math.min(i, rows.length), 0, r);
      if (rows.length || k === "notes" || k === "log") now[k] = rows;
      else delete now[k];
    } else if (same(now[k], post[k])) {
      if (k in prev) now[k] = prev[k];
      else delete now[k];
    }
  }
  // Terms typed on a win that is taken back go with it: only a won deal has any.
  if (e.stage !== "won") delete e.won;
  delete e.markUndo;
  e.updatedAt = iso(nowMs);
  return true;
}
/** The tap made this deal: Undo takes it out, while it still stands as the tap left it. */
export function madeUndo(e: PipelineEntry, nowMs: number): void {
  e.markUndo = { ...tapAt(nowMs), prev: null, post: JSON.stringify({ stage: e.stage, follow: e.follow, introId: e.introId ?? null }) };
}
/** What came of an ask, apart from what else is known of it (an answer, its conversation). */
const outcome = (i: Partial<IntroRecord>) => ({ status: i.status, markedBy: i.markedBy, madeAt: i.madeAt, declinedAt: i.declinedAt });
/** What a tap did beside its deal goes back with it. An ask that was answered since stays as it is, and so does a note opened since. */
export function undoBeside(log: PipelineLog, e: PipelineEntry, u: NonNullable<PipelineEntry["markUndo"]>): void {
  // "Yes, I sent it" taken back: the question is there again, with who it was to as the deal or its ask has them.
  if (u.opened && !log.opened?.some((o) => o.companyId === e.companyId)) {
    const asked = u.opened.intro || (!e.to.name && !e.to.role) ? log.intros.find((i) => i.id === (u.introId ?? e.introId))?.introducer : null;
    const to = asked ?? e.to;
    log.opened = [...(log.opened ?? []), { ...u.opened, companyId: e.companyId, to: { ...(to.name ? { name: to.name } : {}), ...(to.role ? { role: to.role } : {}), ...(to.google ? { google: true } : {}), ...(to.memberId ? { memberId: to.memberId } : {}) } }];
  }
  if (u.introId) log.intros = log.intros.filter((i) => i.id !== u.introId);
  if (u.off && log.off) delete log.off[u.off];
  if (!u.intro) return;
  const was = JSON.parse(u.intro) as IntroRecord;
  const now = log.intros.find((i) => i.id === was.id);
  if (!now || (u.introTo && !same(outcome(now), JSON.parse(u.introTo)))) return;
  for (const k of ["status", "markedBy", "madeAt", "declinedAt"] as const) if (was[k] === undefined) delete now[k]; else (now as unknown as Bag)[k] = was[k];
}
/**
 * Take a tap back (MARK_UNDO_MS): only what that tap changed, so whatever happened since stays. "gone": the tap made the deal, and
 * it is out. "moved": the deal went on to something else since, and nothing changed. Null when it is too late.
 */
export function undoMark(log: PipelineLog, e: PipelineEntry, nowMs: number): PipelineEntry | "gone" | "moved" | null {
  const u = e.markUndo;
  if (!u || nowMs - Date.parse(undoAtOf(u)) > MARK_UNDO_MS) return null;
  // The ask this tap recorded was answered, or came to something: it stays, and the deal with it.
  const asked = u.introId ? log.intros.find((i) => i.id === u.introId) : null;
  if (asked && (asked.status !== "asked" || asked.repliedAt)) return "moved";
  const k = log.entries.indexOf(e);
  if (u.prev === null) {
    const left = u.post ? (JSON.parse(u.post) as { stage: Stage; follow: number; introId: string | null }) : null;
    if (left && (left.stage !== e.stage || left.follow !== e.follow || left.introId !== (e.introId ?? null) || typedOn(e))) return "moved";
    undoBeside(log, e, u);
    log.entries.splice(k, 1);
    for (const i of log.intros) if (i.entryId === e.id) delete i.entryId;
    return "gone";
  }
  // A copy an older release made is the whole deal.
  if (!u.post) {
    undoBeside(log, e, u);
    return (log.entries[k] = JSON.parse(u.prev) as PipelineEntry);
  }
  if (!undoTap(e, nowMs)) return "moved";
  undoBeside(log, e, u);
  return e;
}

/** Won terms, given after a win was detected (the Add it as your seat prompt). */
export function setWonTerms(e: PipelineEntry, terms: Omit<WonTerms, "at">, nowMs: number) {
  e.won = { ...terms, at: iso(nowMs) };
  logLine(e, `Terms: ${rateWords(e.won)}`, nowMs);
}

/**
 * With RN_PIPE2 off. With it on, a typed price is read as Money reads it (lib/priceTyped.ts dollarsFor).
 * Dollars as a member types them: "9000", "$9,000", "9 000", "9k", "9.5k" ($9,500). One whole number and nothing else: "9,5k",
 * "9.000" or "9000, 6" can be read two ways, so each is not a number, and is asked about. 0 for nothing.
 */
export const dollarsIn = (raw: unknown): number => {
  if (typeof raw === "number") return raw;
  const t = String(raw ?? "").trim();
  if (!t) return 0;
  const m = /^\+?\s*(?:\$\s*)?(\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\s\d{3})+)?(?:\.(\d*))?,?\s*(k)?\s*\$?$/i.exec(t);
  if (!m || !(m[1] || m[2]) || (m[2] ?? "").length > (m[3] ? 3 : 2)) return NaN;
  return Number(`${(m[1] ?? "0").replace(/[,\s]/g, "")}.${m[2] || "0"}`) * (m[3] ? 1000 : 1);
};

/** A Won entry's terms from what the member sent, or a problem in words. */
export function cleanWon(raw: unknown, nowMs: number): { terms?: Omit<WonTerms, "at">; error?: string } {
  const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const project = x.pricing === "once";
  const pricing = x.pricing === "hourly" ? "hourly" : x.pricing === "monthly" || project ? "monthly" : null;
  if (!pricing) return { error: "Pick hourly or monthly." };
  const rate = pipe2On() && typeof x.rate === "string" ? dollarsFor(x.rate, project ? "once" : pricing === "hourly" ? "hour" : "month") : dollarsIn(x.rate);
  if (!Number.isFinite(rate) || Math.round(rate) <= 0) return { error: project ? "Type what the project pays in dollars, like 15000." : pricing === "hourly" ? "Add the rate an hour, like 175." : "Add the rate a month, like 9000." };
  if (pricing === "hourly" ? rate > 5000 : rate > 500_000) return { error: "That rate looks too high. Check it and try again." };
  const hoursRaw = x.hours === undefined || x.hours === null || x.hours === "" ? null : Number(x.hours);
  if (hoursRaw !== null && (!Number.isFinite(hoursRaw) || hoursRaw <= 0 || hoursRaw > 80)) return { error: "Hours a week is a number from 1 to 80." };
  if (pricing === "hourly" && hoursRaw === null) return { error: "Add the hours a week, so the month's value adds up." };
  const start = x.start === undefined || x.start === null || x.start === "" ? null : String(x.start);
  if (start !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return { error: "Pick the start month." };
  if (start !== null && (Number(start.slice(0, 4)) < 2000 || start > dayOf(nowMs + 3 * 366 * DAY).slice(0, 7))) return { error: "Pick a start month within the next three years." };
  // Paid once: it has no hours and no length, whatever was typed before "Once" was picked.
  if (project) return { terms: { pricing, rate: Math.round(rate), hours: null, start, months: 1, merlin: x.merlin === true, project: true } };
  const monthsRaw = x.months === undefined || x.months === null || x.months === "" ? null : Number(x.months);
  if (monthsRaw !== null && (!Number.isFinite(monthsRaw) || monthsRaw <= 0 || monthsRaw > 60)) return { error: "Expected length is a number of months, from 1 to 60." };
  return { terms: { pricing, rate: pricing === "hourly" && pipe2On() ? Math.round(rate * 100) / 100 : Math.round(rate), hours: hoursRaw === null ? null : Math.round(hoursRaw * 10) / 10, start, months: monthsRaw === null ? null : Math.round(monthsRaw), merlin: x.merlin === true } };
}

/**
 * A won engagement still going at `nowMs` (owner, Dec 15, 2026): its start month plus its months, from the Won terms.
 * No length typed: ongoing. No start: the month the terms were entered. No terms: still counted as going (nothing says
 * it ended). Money totals count only these, never an ended engagement.
 */
export function wonActive(w: Pick<WonTerms, "start" | "months" | "then" | "at"> | undefined | null, nowMs: number): boolean {
  if (!w || !w.months || w.months <= 0 || w.then === "monthly" || w.then === "renews") return true;
  const m = /^(\d{4})-(\d{2})/.exec(w.start ?? w.at ?? "");
  if (!m) return true;
  const startIdx = Number(m[1]) * 12 + Number(m[2]) - 1;
  const now = new Date(nowMs);
  return now.getUTCFullYear() * 12 + now.getUTCMonth() < startIdx + w.months;
}

/** A month's worth of a Won deal: the monthly rate, or the hourly rate times the hours a week, 52 weeks over 12 months. A project paid once pays no month. */
export function monthlyValue(w: Pick<WonTerms, "pricing" | "rate" | "hours" | "project"> | undefined | null): number {
  if (!w || w.project) return 0;
  if (w.pricing === "monthly") return Math.round(w.rate);
  return Math.round((w.rate * (w.hours ?? 0) * 52) / 12);
}
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** A rate as it is typed: "175", and "187.50" when it has cents. */
export const rateText = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2));
/** "$175/hr, 15 hrs a week", "$187.50/hr", "$9,000/mo", or "$15,000 once". */
export const rateWords = (w: Pick<WonTerms, "pricing" | "rate" | "hours" | "project">) =>
  w.project ? `${money(w.rate)} once` : w.pricing === "hourly" ? `${Number.isInteger(w.rate) ? money(w.rate) : `$${w.rate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}/hr${w.hours ? `, ${w.hours} hrs a week` : ""}` : `${money(w.rate)}/mo`;
/** "$9,750 a month". */
export const monthWords = (n: number) => `${money(n)} a month`;
/** What a win pays, as a person says it: "$12,000 a month" (an hourly one worked out to a month), or "$15,000 once". */
export const payWords = (w: Pick<WonTerms, "pricing" | "rate" | "hours" | "project">) => (w.project ? `${money(w.rate)} once` : monthWords(monthlyValue(w)));

/** Through Merlin by default: the Won prompt's checkbox starts this way. */
export const merlinByDefault = (e: Pick<PipelineEntry, "source" | "introId" | "lead">) => MERLIN_SOURCES.includes(e.source) || !!e.introId || !!e.lead;

/**
 * "Add it as your seat": the add-seat form's answers from a Won entry, in the form's own words
 * (lib/tableFields.ts engagement fields). A start month still to come is left for the member: the
 * form takes months that have begun.
 */
export function wonSeatFields(w: Pick<WonTerms, "pricing" | "rate" | "hours" | "start" | "project">, fn: string | null, nowMs: number): Record<string, string> {
  const out: Record<string, string> = { type: "Fractional", status: "Active", end: "Ongoing" };
  if (fn && fn !== "Other") out.function = fn;
  if (w.start && w.start <= dayOf(nowMs).slice(0, 7)) out.start = w.start;
  if (w.project) {
    // One price for the project: never a monthly retainer that goes on, and a rate on a seat is by the month or the hour.
    delete out.end;
    out.pricing = "Project fee";
    return out;
  }
  out.pricing = w.pricing === "hourly" ? "Hourly" : "Monthly retainer";
  out.rate = w.pricing === "hourly" ? `$${rateText(w.rate)}/hr` : w.rate >= 1000 && w.rate % 100 === 0 ? `$${w.rate / 1000}k/mo` : `$${w.rate}/mo`;
  if (w.hours) out.hours = String(w.hours);
  return out;
}

/* ---------- what a deal is worth, and the seat pitched ---------- */

/**
 * A deal's value from what the member sent: dollars a month ("9000", "$9,000", "9k", "9.5k"), or null to
 * take it off ("" or null). A problem in words otherwise. Never a guess: only what they typed.
 */
export function cleanValue(raw: unknown, once = false): { value?: DealValue | null; error?: string } {
  if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) return { value: null };
  const x = raw && typeof raw === "object" ? (raw as Record<string, unknown>).amount : raw;
  // "a month" behind a month's price says nothing new. Behind a price paid once it does, so that one is asked about.
  const n = pipe2On() && typeof x === "string" ? dollarsFor(x, once ? "once" : "month") : dollarsIn(typeof x === "string" && !once ? x.trim().replace(/\s*(?:(?:an?|per)\s*month|\/\s*mo(?:nth)?)\.?$/i, "") : x);
  if (!Number.isFinite(n) || Math.round(n) <= 0) return { error: "Type what it is worth a month in dollars, like 9000." };
  if (n > DEAL_VALUE_MAX) return { error: "That looks too high for a month. Check it and try again." };
  return { value: { amount: Math.round(n), per: "month" } };
}

/** The seat pitched as the member typed it, on one line and within PITCH_MAX, or null for none. */
export function cleanPitch(raw: unknown): string | null {
  const t = flat(raw, PITCH_MAX);
  return t.length >= 2 ? t : null;
}

/**
 * Set what a deal is worth and the seat pitched (either may be left as it is: undefined). A null
 * takes it off. Logged in the deal's own words. Returns whether anything changed.
 */
export function setDeal(e: PipelineEntry, o: { value?: DealValue | null; pitch?: string | null }, nowMs: number): boolean {
  let changed = false;
  if (o.value !== undefined) {
    const was = e.value?.amount ?? null;
    const now = o.value?.amount ?? null;
    if (was !== now) {
      if (e.more) putMore(e, newPrice(e.more, false));
      if (o.value) (e.value = o.value), delete e.once;
      else delete e.value;
      logLine(e, now === null ? "Price removed" : `Value: ${monthWords(now)}`, nowMs);
      changed = true;
    }
  }
  if (o.pitch !== undefined && (o.pitch ?? null) !== (e.pitch ?? null)) {
    if (o.pitch) e.pitch = o.pitch;
    else delete e.pitch;
    logLine(e, o.pitch ? `Role: ${o.pitch}` : "Role removed", nowMs);
    changed = true;
  }
  return changed;
}

/**
 * What a deal is worth a month, as the totals count it: a Won deal's terms when it has them, else
 * the value the member typed, else 0 (no value yet). Never more than one figure per deal.
 */
export function dealMonthly(e: Pick<PipelineEntry, "stage" | "won" | "value">): number {
  if (e.stage === "won" && e.won) return monthlyValue(e.won);
  return e.value?.amount ?? 0;
}

/**
 * Add a deal by hand (Add a deal): the company waits at Target, as one added from a list does
 * (addEntry), then moves to the stage the member picked (moveEntry, as "You marked it"), with the
 * value and the seat pitched they typed. A company with an open deal keeps it as it is (`created`
 * false) and takes the value or the seat typed now only where it has none (`saved`).
 */
export function addDeal(
  log: PipelineLog,
  o: { id: string; companyId: string; nowMs: number; stage?: MoveStage; value?: DealValue | null; pitch?: string | null; /** RN_PIPE2: addEntry `wake`. */ wake?: boolean },
): { entry: PipelineEntry; created: boolean; woke?: true; saved?: boolean } {
  const r = addEntry(log, { id: o.id, companyId: o.companyId, nowMs: o.nowMs, source: "record", wake: o.wake });
  if (!r.created && !r.woke) return { ...r, saved: setDeal(r.entry, { value: r.entry.value ? undefined : (o.value ?? undefined), pitch: r.entry.pitch ? undefined : (o.pitch ?? undefined) }, o.nowMs) };
  if (r.created) r.entry.log[r.entry.log.length - 1].text = "Target: you added the deal";
  if (r.woke) setDeal(r.entry, { ...(o.value ? { value: o.value } : {}), ...(o.pitch ? { pitch: o.pitch } : {}) }, o.nowMs);
  // A price it was added with is in its history, as one typed later is (setDeal). The old Pipeline keeps the history it had.
  if (pipe2On() && r.created && o.value) logLine(r.entry, `Value: ${monthWords(o.value.amount)}`, o.nowMs);
  if (o.value) r.entry.value = o.value;
  if (o.pitch) r.entry.pitch = o.pitch;
  if (o.stage && o.stage !== "reach" && isMoveStage(o.stage)) moveEntry(r.entry, o.stage, o.nowMs);
  return r;
}

/**
 * The seats a member in this function might pitch, for Add a deal's choices (the member can type
 * any other). Plain titles, the way clients write them.
 */
export function pitchesFor(fn: string | null | undefined): string[] {
  switch (fn) {
    case "Sales":
      return ["Fractional VP Sales", "Fractional CRO", "Sales advisor"];
    case "Marketing":
      return ["Fractional CMO", "Fractional VP Marketing", "Marketing advisor"];
    case "RevOps":
      return ["Fractional head of RevOps", "Fractional VP RevOps", "RevOps advisor"];
    case "Customer Success":
      return ["Fractional VP Customer Success", "Fractional head of CS", "Customer Success advisor"];
    case "Finance":
      return ["Fractional CFO", "Fractional controller", "Finance advisor"];
    case "Technology":
      return ["Fractional CTO", "Fractional VP Engineering", "Technology advisor"];
    case "Operations":
      return ["Fractional COO", "Fractional head of Operations", "Operations advisor"];
    case "People":
      return ["Fractional CPO (People)", "Fractional head of People", "People advisor"];
    case "Product":
      return ["Fractional CPO", "Fractional head of Product", "Product advisor"];
    default:
      return fn && fn !== "Other" && fn !== "Executive" ? [`Fractional ${fn} lead`, `${fn} advisor`] : ["Fractional executive", "Advisor"];
  }
}

/* ---------- what the member does on the new Pipeline (RN_PIPE2) ---------- */

/** What an action could not do, in the words the member reads. */
export type DealSay = { error: string };
const isSay = (v: unknown): v is DealSay => !!v && typeof v === "object" && "error" in v;

/**
 * The member's own day, as their screen had it: taken when it is a day it can be somewhere right now (a clock that is years
 * off, or a page left open since last week, is not), else `own`, the day in the last zone Merlin saw them in.
 */
export const cleanToday = (raw: unknown, own: string, nowMs: number): string => (realDay(raw) && raw >= firstToday(nowMs) && raw <= dayOf(nowMs + 14 * 3_600_000) ? raw : own);
/** A day the member picked, still to come: from `from` on (today), and inside three years. */
export function cleanAhead(raw: unknown, from: string): string | DealSay {
  const day = String(raw ?? "");
  if (!realDay(day)) return { error: "Pick a day." };
  if (day < from) return { error: "Pick a day from today on." };
  if (day > addDays(from, YEARS_AHEAD * 366)) return { error: "Pick a day in the next three years." };
  return day;
}
/** The month work starts, from this month on. */
export function cleanStart(raw: unknown, today: string): string | DealSay {
  const m = String(raw ?? "");
  if (!isMonth(m)) return { error: "Pick a start date." };
  if (m < monthOf(today)) return { error: "That month is over. Pick this month or a later one." };
  if (monthsApart(monthOf(today), m) > YEARS_AHEAD * 12) return { error: "Pick a start month in the next three years." };
  return m;
}
/** "14:30", or null for no time. */
export function cleanTime(raw: unknown): string | null | DealSay {
  if (raw === undefined || raw === null || raw === "") return null;
  const t = String(raw);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : { error: "Pick a time, like 2:30 PM." };
}
/** One line the member typed for a reminder, or null. */
export const cleanRemind = (raw: unknown): string | null => flat(raw, PIPELINE_LIMITS.remindChars) || null;

/** More terms as a form sends them: prices as they were typed. */
export type MoreSent = Omit<DealMore, "price" | "many" | "later" | "notice" | "pays" | "span"> & { price?: string | number; many?: string | number; later?: { price: string | number; from: string }; notice?: string | number; pays?: string | number; span?: string | number };
export interface DealTerms {
  /** A month's pay, or the whole project's: one of them, or null for no price yet. */
  value?: DealValue | null;
  once?: number | null;
  start?: string;
  /** null: ongoing. */
  months?: number | null;
  /** What happens after those months. Null: not said. */
  then?: AfterTerm | null;
  /** "More terms", all of them. Null: none. */
  more?: DealMore | null;
}
/**
 * A price in the words people type, as the number cleanValue reads: "about 9k", "9.500", "9k p.m.", and "108k a year" as 9000 a
 * month. Money reads with the same code (lib/priceTyped.ts). What it can't read is NaN, so it is asked about and never dropped.
 */
export const typedPrice = (raw: unknown, once = false): unknown => (typeof raw === "string" && raw.trim() ? dollarsFor(raw, once ? "once" : "month") : raw);
/** The three things a proposal is asked (a part left out stays as it is), or the first one that can't be read. */
export function cleanTerms(raw: { amount?: unknown; per?: unknown; start?: unknown; months?: unknown; then?: unknown; more?: unknown }, today: string, on: Pick<PipelineEntry, "once" | "start" | "months" | "then"> = {}): DealTerms | DealSay {
  const out: DealTerms = {};
  if (raw.amount !== undefined) {
    const once = raw.per === "once";
    if (!once && raw.per !== undefined && raw.per !== "month") return { error: "Pick a month or once." };
    const v = cleanValue(typedPrice(raw.amount, once), once);
    if (v.error) return { error: once ? (/too high/.test(v.error) ? "That looks too high. Check it and try again." : "Type what the project pays in dollars, like 15000.") : v.error };
    if (once && v.value) (out.once = v.value.amount), (out.value = null);
    else (out.value = v.value ?? null), (out.once = null);
  }
  if (raw.start !== undefined) {
    const m = cleanStart(raw.start, today);
    if (isSay(m)) return m;
    out.start = m;
  }
  if (raw.months !== undefined) {
    const n = raw.months === null || raw.months === "" ? null : Number(raw.months);
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= DEAL_MONTHS_MAX)) return { error: `Pick a contract length from 1 to ${DEAL_MONTHS_MAX} months, or Ongoing.` };
    out.months = n;
  }
  if (raw.then !== undefined) {
    const k = raw.then === "" ? null : raw.then;
    if (k !== null && k !== "monthly" && k !== "renews" && k !== "ends") return { error: "Pick what happens after that: month to month, it renews, or it ends." };
    out.then = k;
  }
  if (raw.more !== undefined) {
    const sent = (raw.more ?? {}) as { by?: unknown };
    const by = !!sent.by && sent.by !== "month" && raw.per !== "once";
    const now = {
      once: !by && (out.value !== undefined || out.once !== undefined ? !!out.once : !!on.once),
      start: out.start ?? on.start ?? null,
      months: out.months !== undefined ? out.months : (on.months ?? null),
      then: out.then !== undefined ? out.then : on.then,
    };
    const r = moreOf(raw.more, now);
    if ("error" in r) return r;
    out.more = r.more;
    if (r.start && r.start !== now.start) {
      const m = cleanStart(r.start, today);
      if (isSay(m)) return m;
      out.start = m;
    }
    if (r.months !== now.months) out.months = r.months;
    if (r.more?.by) {
      const month = monthOfDeal({ more: r.more });
      (out.value = month ? { amount: month, per: "month" } : null), (out.once = null);
    }
  }
  return out;
}
/**
 * The month a proposal's work counts from and how often it has moved, as of `today`: a month that passed with nothing signed
 * is this month instead, one move for each month passed (lib/money.ts dealMonths counts the same way).
 */
export function startNow(e: Pick<PipelineEntry, "start" | "moved">, today: string): { start: string; moved: number; passed: number } | null {
  if (!e.start) return null;
  const passed = Math.max(0, monthsApart(e.start, monthOf(today)));
  return { start: passed ? monthOf(today) : e.start, moved: (e.moved ?? 0) + passed, passed };
}
/** The member dealt with a month that passed: from here it counts from this month, with the moves so far kept. */
export function seeSlip(e: PipelineEntry, today: string): boolean {
  const now = e.stage === "proposal" ? startNow(e, today) : null;
  if (!now?.passed) return false;
  if (e.more) putMore(e, shiftMore(e.more, now.passed));
  e.start = now.start;
  e.moved = now.moved;
  return true;
}
/**
 * A proposal whose month passed for the second time, or more, with no answer yet: not counted in Money until "Still real", another
 * month or a yes (owner's rule, Dec 24, 2026). After the first time it moves to this month and still counts.
 */
export const inDoubt = (e: Pick<PipelineEntry, "stage" | "start" | "moved">, today: string): boolean => {
  const now = e.stage === "proposal" ? startNow(e, today) : null;
  return !!now?.passed && now.moved >= 2;
};
/** A note or a call since the month passed deals with it, the first time. One in doubt still waits for its answer. */
export const sawSlip = (e: PipelineEntry, today: string): boolean => !inDoubt(e, today) && seeSlip(e, today);
/** Put a price, a start month or a length on a deal. Returns whether anything changed. */
export function setTerms(e: PipelineEntry, t: DealTerms, nowMs: number, today: string): boolean {
  const all = () => JSON.stringify([e.value?.amount, e.once, e.start, e.months, e.then, e.more]);
  const was = all();
  const had = { price: priceWords(saysNow(e)), start: e.start, more: e.more };
  if (t.value !== undefined || t.once !== undefined) {
    if (t.value) (e.value = t.value), delete e.once;
    else if (t.once) (e.once = t.once), delete e.value;
    else delete e.value, delete e.once;
    const price = priceWords({ ...saysNow(e), more: t.more ?? null });
    if (price !== had.price) logLine(e, price ? `${e.value && !t.more?.by ? "Value" : "Price"}: ${price}` : "Price removed", nowMs);
  }
  if (t.months !== undefined) {
    if (t.months) e.months = t.months;
    else delete e.months;
  }
  if (t.then) e.then = t.then;
  else if (t.then === null) delete e.then;
  // A price paid once has no length: one picked before, or beside it, goes. With no length there is nothing after it.
  if (e.once) delete e.months;
  if (!e.months) delete e.then;
  if (t.start) {
    // A month that passed is dealt with: the next check-in is three business days on, never late for the old one.
    if (seeSlip(e, today) && e.due && e.due <= today) e.due = nextDue(e.stage, nowMs);
    if (e.start !== t.start) logLine(e, `Work starts in ${monthLong(t.start)}`, nowMs);
    e.start = t.start;
    delete e.onTrack;
  }
  // Terms that were sent are all of them. Left out, each stays for as long as what it is about does, and exact days move with the month.
  if (t.more !== undefined) putMore(e, t.more);
  else if (had.more) {
    const m = t.value !== undefined || t.once !== undefined ? newPrice(had.more, !!e.once) : had.more;
    putMore(e, shiftMore(t.months === undefined ? m : { ...m, to: undefined }, startsApart(had.start, e.start)));
  }
  const changed = was !== all();
  if (changed) e.updatedAt = iso(nowMs);
  return changed;
}

/** What comes after those months, as a line of its own. */
export const THEN_SAY: Record<AfterTerm, string> = { monthly: "Month to month after", renews: "Renews after", ends: "Ends after" };
/** What a proposal comes to, in words: "$12,000 a month from February, for 6 months". Null with no price yet. */
export function termsWords(e: Pick<PipelineEntry, "value" | "once" | "start" | "months" | "then" | "more">, today: string): string | null {
  const price = priceWords(saysNow(e));
  if (!price) return null;
  return `${price}${e.start ? ` from ${monthLong(e.start, today)}` : ""}${!e.once && e.months ? ` for ${e.months === 1 ? "1 month" : `${e.months} months`}` : ""}`;
}

/** Move a deal forward because of something the member said (a call, a booked call), never back, and say it as their own move. */
function forward(e: PipelineEntry, stage: "sent" | "meeting" | "proposal", nowMs: number): boolean {
  if (e.stage !== "quiet" && LINE.indexOf(e.stage) >= LINE.indexOf(stage)) return false;
  delete e.dates.quiet;
  delete e.via.quiet;
  moveTo(e, stage, "you", nowMs, nowMs);
  e.log[e.log.length - 1].text = `You moved it to ${STAGE_WORDS[stage]}`;
  return true;
}

/**
 * "Remind me Monday": on an open deal or a won one. Its next follow-up waits until that day too, unless a call comes first
 * (`call`: the day of the next one). At Target nothing is due, so only the reminder is. The log never says the words: the
 * connector reads it. `day` null takes the reminder off.
 */
export function setRemind(e: PipelineEntry, o: { day: string | null; text?: string | null; call?: string | null }, nowMs: number): boolean {
  if (o.day === null) {
    if (!e.remind) return false;
    // The follow-up that waited for that day is due when any other would be.
    if (e.due === e.remind.day) e.due = e.meet?.day ?? nextDue(e.stage, nowMs);
    delete e.remind;
    logLine(e, "Reminder removed", nowMs);
    return true;
  }
  e.remind = { day: o.day, ...(o.text ? { text: o.text } : {}), at: iso(nowMs) };
  if (isOpen(e.stage) && e.stage !== "reach" && !(o.call && o.call <= o.day)) e.due = o.day;
  logLine(e, `Reminder set for ${shortDay(o.day)}`, nowMs);
  return true;
}
/** A call on a day, and a time when they know it: the deal is at Meeting from then on, and that day is the one that matters. Null takes it off. */
export function setMeet(e: PipelineEntry, o: { day: string; time?: string | null } | null, nowMs: number): boolean {
  if (!o) {
    if (!e.meet) return false;
    delete e.meet;
    e.due = nextDue(e.stage, nowMs);
    logLine(e, "Call removed", nowMs);
    return true;
  }
  forward(e, "meeting", nowMs);
  if (e.remind && !e.remind.text) delete e.remind;
  e.meet = { day: o.day, ...(o.time ? { time: o.time } : {}), at: iso(nowMs) };
  e.due = o.day;
  logLine(e, `Call set for ${shortDay(o.day)}`, nowMs);
  return true;
}
/** Days until a client who needs time is asked again. */
export const NEEDS_TIME_DAYS = 14;
/**
 * How a call went. They said yes: at Proposal, said yes and not signed. Wants a proposal: at Meeting, and it waits on the
 * member from today. Another call: three business days to set it up. Needs time: two weeks. No call: tomorrow. "Not a fit"
 * is saved here; the member closes the deal on the page that follows. A won deal keeps the call and nothing moves.
 * `day`: the day the call was on (callOf), today when nobody knows better. Business days count from the member's own today. The
 * same `id` again (its first answer was lost on the way) takes the first one's place, so one call is never kept twice.
 */
export function logCall(e: PipelineEntry, c: { id: string; how: CallHow; text?: string | null; day?: string }, nowMs: number, today: string): DealCall {
  const call: DealCall = { id: c.id, at: iso(nowMs), day: c.day ?? today, how: c.how, ...(c.text ? { text: c.text } : {}) };
  e.calls = [...(e.calls ?? []).filter((x) => x.id !== c.id), call];
  if (e.calls.length > PIPELINE_LIMITS.calls) e.calls.splice(0, e.calls.length - PIPELINE_LIMITS.calls);
  if (e.meet && e.meet.day <= today) delete e.meet;
  if (isOpen(e.stage) || e.stage === "quiet") {
    if (c.how === "yes") {
      forward(e, "proposal", nowMs);
      e.saidYes = today;
    } else if (c.how !== "nocall") forward(e, "meeting", nowMs);
    else if (e.stage === "quiet") forward(e, "sent", nowMs);
    (c.how === "yes" ? seeSlip : sawSlip)(e, today);
    if (e.remind && !e.remind.text) delete e.remind;
    const from = dayMs(today);
    e.due = e.stage === "reach" ? null : e.meet ? e.meet.day : c.how === "proposal" ? today : c.how === "time" ? addDays(today, NEEDS_TIME_DAYS) : c.how === "nocall" ? addBusinessDays(from, 1) : nextDue(e.stage, from);
    // They asked for a proposal, or said yes: that waits on the member now, whatever day they had picked before.
    if (c.how !== "proposal" && c.how !== "yes") waitForRemind(e);
  }
  logLine(e, `Call logged: ${CALL_WORDS[c.how]}`, nowMs);
  return call;
}

/** Someone on a deal, as its page lists them: the main person first (`to`, by name or by title), then the rest. */
export interface DealFace {
  id: string;
  /** Null: a title alone ("the CEO"). */
  name: string | null;
  role: string | null;
  decides: boolean;
  google: boolean;
}
/** The main person's id on the page: `to` has none of its own. */
export const MAIN_PERSON = "main";
/**
 * One person under two spellings: every word of the shorter name is in the longer one ("Gwen Mailmark", "Gwen M. Mailmark").
 * One shared word is not enough: "Zelda Voss" is not "Zelda Calmark".
 */
const kin = (a: string, b: string | null | undefined): boolean => {
  const [x, y] = [a, b].map((n) => lower(n).split(/[^\p{L}]+/u).filter((w) => w.length > 1)).sort((p, q) => p.length - q.length);
  return x.length > 0 && x.every((w) => y.includes(w));
};
/** When the last note went to the one the deal is with now. Null: none did, the member made them that after it had gone to someone else. */
export const wroteToAt = (e: Pick<PipelineEntry, "to" | "dates" | "lastOut">): string | null => (e.to.since && e.to.since > e.lastOut ? e.to.wrote ?? null : e.lastOut || e.dates.sent || null);
/** Nothing was ever sent to the one the deal is with now (RN_PIPE2): the next note is their first one. */
export const newHere = (e: Pick<PipelineEntry, "to" | "dates" | "lastOut">): boolean => pipe2On() && !!e.to.name && !!e.to.since && wroteToAt(e) === null;
/** Someone on the deal becomes the one it is with, and back: what is known about them goes along, and when the last note went to each. */
const asMain = (e: PipelineEntry, p: DealPerson, nowMs: number): PipelineTo => ({
  name: p.name,
  ...(p.role ? { role: p.role } : {}),
  ...(p.decides ? { decides: true } : {}),
  ...(p.google ? { google: true } : {}),
  ...(p.typed ? { typed: true } : {}),
  ...(e.dates.sent && e.stage !== "reach" ? { since: iso(nowMs), ...(p.wrote ? { wrote: p.wrote } : {}) } : {}),
});
const asPerson = (e: PipelineEntry, id: string, name: string): DealPerson => {
  const t = e.to;
  const wrote = e.dates.sent && e.stage !== "reach" ? wroteToAt(e) : null;
  return { id, name, ...(t.role ? { role: t.role } : {}), ...(t.decides ? { decides: true } : {}), ...(t.google ? { google: true } : {}), ...(t.typed ? { typed: true } : {}), ...(wrote ? { wrote } : {}) };
};
/**
 * Add someone, or change who is there (`id`: "main" or theirs). The first person on a deal is who it is with, but never while
 * it waits on an intro: nobody at the company was written to yet, and that is what the deal has to say (askIntro).
 */
export function setPerson(e: PipelineEntry, o: { id: string; fresh: boolean; name: string; role: string | null; decides: boolean }, nowMs: number): DealSay | null {
  const more = e.people ?? [];
  const main = !!e.to.name || !!e.to.role;
  // Added twice (a double tap, another tab): the one already here takes the title and the mark.
  if (o.fresh && e.to.name && lower(e.to.name) === lower(o.name)) return setPerson(e, { ...o, id: MAIN_PERSON, fresh: false, role: o.role ?? e.to.role ?? null, decides: o.decides || !!e.to.decides }, nowMs);
  const twin = o.fresh ? more.find((p) => lower(p.name) === lower(o.name)) : undefined;
  if (twin) return setPerson(e, { ...o, id: twin.id, fresh: false, role: o.role ?? twin.role ?? null, decides: o.decides || !!twin.decides }, nowMs);
  if (o.fresh ? !main && !(e.introId && (e.stage === "sent" || e.stage === "reach")) : o.id === MAIN_PERSON) {
    const was = e.to;
    const same = lower(o.name) === lower(was.name) || kin(o.name, was.name);
    const differs = o.name !== was.name || o.role !== (was.role ?? null) || o.decides !== !!was.decides;
    // Another name is another person: what Merlin knew about the first (a seat on file, a member, their Google account) is not theirs, and the note that went out was not to them.
    e.to = same ? { ...was, name: o.name } : { name: o.name, ...(was.name && e.dates.sent && e.stage !== "reach" ? { since: iso(nowMs) } : {}) };
    if (o.role) e.to.role = o.role;
    else delete e.to.role;
    if (o.decides) e.to.decides = true;
    else delete e.to.decides;
    if (differs) e.to.typed = true;
  } else if (o.fresh) {
    if (more.length + (main ? 1 : 0) >= DEAL_PEOPLE_MAX) return { error: `${DEAL_PEOPLE_MAX} people is the most one deal holds. Remove one first.` };
    e.people = [...more, { id: o.id, name: o.name, ...(o.role ? { role: o.role } : {}), ...(o.decides ? { decides: true as const } : {}) }];
  } else {
    const p = more.find((x) => x.id === o.id);
    if (!p) return { error: "That person isn't on this deal anymore." };
    if (o.name !== p.name || o.role !== (p.role ?? null) || o.decides !== !!p.decides) p.typed = true;
    if (lower(o.name) !== lower(p.name) && !kin(o.name, p.name)) delete p.google, delete p.wrote;
    p.name = o.name;
    if (o.role) p.role = o.role;
    else delete p.role;
    if (o.decides) p.decides = true;
    else delete p.decides;
  }
  e.updatedAt = iso(nowMs);
  return null;
}
/** Take someone off. When the main person goes, the next one is who the deal is with. */
export function dropPerson(e: PipelineEntry, id: string, nowMs: number): boolean {
  if (id === MAIN_PERSON) {
    if (!e.to.name && !e.to.role) return false;
    const [next, ...rest] = e.people ?? [];
    e.to = next ? asMain(e, next, nowMs) : {};
    if (rest.length) e.people = rest;
    else delete e.people;
  } else {
    const left = (e.people ?? []).filter((p) => p.id !== id);
    if (left.length === (e.people ?? []).length) return false;
    if (left.length) e.people = left;
    else delete e.people;
  }
  e.updatedAt = iso(nowMs);
  return true;
}
/** Who the deal is with, by hand: that person changes places with the main one. */
export function mainPerson(e: PipelineEntry, id: string, nowMs: number): boolean {
  const p = e.people?.find((x) => x.id === id);
  if (!p) return false;
  const was = e.to.name ? asPerson(e, id, e.to.name) : null;
  e.to = asMain(e, p, nowMs);
  const rest = e.people!.filter((x) => x.id !== id);
  e.people = was ? [was, ...rest] : rest;
  if (!e.people.length) delete e.people;
  e.updatedAt = iso(nowMs);
  return true;
}

/** A person on a deal as the member typed them, or what is missing. */
export function cleanPerson(raw: { name?: unknown; role?: unknown; decides?: unknown }): { name: string; role: string | null; decides: boolean } | DealSay {
  const name = flat(raw.name, PIPELINE_LIMITS.personChars);
  if (!name) return { error: "Type their name." };
  return { name, role: flat(raw.role, PIPELINE_LIMITS.personChars) || null, decides: raw.decides === true };
}

/** A note's name on the page: its id, or the moment it was written for one from before notes had ids. */
export const noteKey = (n: Pick<PipelineNote, "id" | "at">): string => n.id ?? `at:${n.at}`;
/** Change a note, or delete it (`text` null). False: it is not there anymore. */
export function setNote(e: PipelineEntry, key: string, text: string | null, nowMs: number): boolean {
  const n = e.notes.find((x) => noteKey(x) === key);
  if (!n) return false;
  if (text === null) e.notes = e.notes.filter((x) => x !== n);
  else n.text = text;
  e.updatedAt = iso(nowMs);
  return true;
}

/** Change what was written down about a call, or clear it (`text` null): the call itself stays. False: it is not there anymore. */
export function setCall(e: PipelineEntry, id: string, text: string | null, nowMs: number): boolean {
  const c = e.calls?.find((x) => x.id === id);
  if (!c) return false;
  if (text) c.text = text;
  else delete c.text;
  e.updatedAt = iso(nowMs);
  return true;
}

/** Months until Merlin asks about a closed deal again, when the member said nothing: the choice the page starts on. */
export const CHECK_BACK_MONTHS = 3;
/** A deal closed anywhere but on its own page (a menu on another page, the connector, a proposal the client declined): it gets the page's own start, so only "Never" is for good. */
export function checkBack(e: PipelineEntry, today: string) {
  if ((e.stage === "lost" || e.stage === "notnow") && !e.never && !e.backOn && e.lostWhy !== "cleared") (e.backOn = sameDay(today, CHECK_BACK_MONTHS)), stamp(e);
}
/** Why a deal closed and when to check back are said about this closing (tidyDeal). */
function stamp(e: PipelineEntry) {
  const at = e.dates[e.stage];
  if (at) e.shut = at;
}
/** Another deal still open at the same company: a closed one there can't open too. */
export const otherOpen = (log: PipelineLog, e: PipelineEntry): PipelineEntry | null => log.entries.find((x) => x !== e && x.id !== e.id && x.companyId === e.companyId && isOpen(x.stage)) ?? null;
/** The member's own words or people are on this deal: it is never dropped by an Undo of the tap that made it. */
export const typedOn = (e: PipelineEntry): boolean => !!(e.notes.length || e.calls?.length || e.people?.length || e.remind || e.meet || e.value || e.once || e.pitch);

/**
 * "They signed": Won, with the terms the deal already had and the month work really starts (`start` null: moved there by hand,
 * with no month said). Its pay stays for the win's own sheet when no price was typed. A project paid once stays one: all of it in
 * that month, and never a month's pay.
 */
export function signDeal(e: PipelineEntry, start: string | null, nowMs: number) {
  const once = !e.value && !!e.once;
  const price = e.value?.amount ?? e.once ?? null;
  const months = once ? (e.more?.span ?? 1) : e.months ?? null;
  if (start && e.more) putMore(e, shiftMore(e.more, startsApart(e.start, start)));
  moveEntry(e, "won", nowMs);
  if (start) e.start = start;
  if (price) setWonTerms(e, { pricing: "monthly", rate: price, hours: null, start: e.start ?? null, months, merlin: merlinByDefault(e), ...(once ? { project: true as const } : {}), ...(months && !once && e.then ? { then: e.then } : {}) }, nowMs);
}

/** Close a deal, or change what was said when it closed: Lost with a reason or Not now, and when to check back. */
export function loseEntry(e: PipelineEntry, o: { stage?: ManualStage; why?: LostWhy | null; backOn?: string | null; never?: boolean }, nowMs: number) {
  if (e.stage !== "lost" && e.stage !== "notnow") closeEntry(e, o.stage ?? "lost", nowMs);
  else if (o.stage && o.stage !== e.stage) closeEntry(e, o.stage, nowMs);
  if (o.why) e.lostWhy = o.why;
  else if (o.why === null) delete e.lostWhy;
  if (o.never) (e.never = true), delete e.backOn;
  else if (o.backOn) (e.backOn = o.backOn), delete e.never;
  stamp(e);
  e.updatedAt = iso(nowMs);
}
/** An old target cleared from the list: Not now, kept in Closed, and its company may be suggested again after CLOSED_QUIET_DAYS. */
export function clearTarget(e: PipelineEntry, nowMs: number): boolean {
  if (e.stage !== "reach") return false;
  closeEntry(e, "notnow", nowMs);
  e.lostWhy = "cleared";
  stamp(e);
  e.log[e.log.length - 1].text = "Cleared from your targets";
  return true;
}
/** The member wrote to a target already, somewhere Merlin can't see. */
export function wroteTo(e: PipelineEntry, nowMs: number): boolean {
  if (e.stage !== "reach") return false;
  moveTo(e, "sent", "you", nowMs, nowMs);
  e.lastOut = iso(nowMs);
  e.log[e.log.length - 1].text = "You wrote to them";
  return true;
}

/**
 * "Still real", or "Keep in March": the start month passed, the member has seen that the deal moved, and it stays in play. Its
 * next follow-up is days away again. False: its month hasn't passed.
 */
export function keepReal(e: PipelineEntry, today: string, nowMs: number): boolean {
  if (e.stage !== "proposal" || !seeSlip(e, today)) return false;
  if (e.due && e.due <= today) e.due = nextDue(e.stage, nowMs);
  logLine(e, "You said it is still real", nowMs);
  return true;
}

/** What "Already did it" was tapped on: the deal's stage, its day and when the member last wrote. The same tap twice, or from a tab that is behind, changes nothing more. */
export const didSig = (e: Pick<PipelineEntry, "stage" | "due" | "lastOut" | "remind" | "did" | "calls">): string => [e.stage, e.due ?? "", e.lastOut, e.remind?.at ?? "", e.did ?? "", e.calls?.length ?? 0].join("|");
export type DidWhat = "remind" | "back" | "log" | "track" | "step";
/**
 * "Already did it" on a card of Today: the reminder is done, the member checked back (the deal is at Sent again), the call was
 * had, the month is still right, or the step itself went out (a follow-up like any other). Returns what happened, in words
 * (when it comes up next is said once Merlin has looked at the deal again, lib/pipelineActions.ts), or null: that card is not
 * this deal's anymore.
 */
export function didIt(e: PipelineEntry, what: DidWhat, o: { id: string; today: string; /** log: the day the call was on. */ day?: string; /** step: the introducer's answer it was tapped on. */ event?: string | null }, nowMs: number): string | null {
  if (what === "remind") {
    if (!e.remind) return null;
    // Come, or picked for later and the follow-up waited for it: the next one is when any other would be.
    if (isOpen(e.stage) && e.due && (e.due <= o.today || e.due === e.remind.day)) e.due = e.meet && e.meet.day > o.today ? e.meet.day : nextDue(e.stage, nowMs);
    delete e.remind;
    logLine(e, "Reminder done", nowMs);
    return "Done.";
  }
  if (what === "back") {
    if ((e.stage !== "lost" && e.stage !== "notnow") || !e.backOn) return null;
    moveEntry(e, "sent", nowMs);
    e.dates.sent = iso(nowMs);
    e.follow = 0;
    e.log[e.log.length - 1].text = "You checked back";
    return "Back to Sent.";
  }
  if (!isOpen(e.stage)) return null;
  if (what === "log") {
    logCall(e, { id: o.id, how: "done", ...(o.day ? { day: o.day } : {}) }, nowMs, o.today);
    return "Done.";
  }
  if (what === "track") {
    if (e.stage !== "proposal" || !e.start) return null;
    e.onTrack = e.start;
    e.updatedAt = iso(nowMs);
    return "Done.";
  }
  if (o.event) e.did = o.event;
  if (e.stage === "reach" && !e.introId) return wroteTo(e, nowMs) ? "Moved to Sent." : null;
  sawSlip(e, o.today);
  followedUp(e, "note", nowMs, nowMs);
  return "Done.";
}

/* ---------- Undo, for what the new Pipeline does ---------- */

/** Do something to a deal and keep what it changed for Undo. */
export function undoable<T>(e: PipelineEntry, nowMs: number, run: () => T): T {
  const before = beforeTap(e);
  const out = run();
  keepUndo(e, before, nowMs);
  return out;
}
/** An Undo whose minutes are over is forgotten: it holds a copy of the deal, names included. Returns how many were. */
export function forgetUndo(log: PipelineLog, nowMs: number): number {
  let n = 0;
  for (const e of log.entries)
    if (e.markUndo && !(nowMs - Date.parse(undoAtOf(e.markUndo)) <= MARK_UNDO_MS)) {
      delete e.markUndo;
      n++;
    }
  return n;
}

/** What a deal added at Proposal comes with (new/AddTerms.tsx): the first questions of "pipeline.terms". */
export type AddedTerms = Pick<Extract<PipelineDealAction, { type: "pipeline.terms" }>, "amount" | "per" | "start" | "months" | "then" | "more">;

/** The actions Add a deal and a deal's card send (lib/pipelineActions.ts takes them with the rest of "pipeline.*"). */
export type PipelineDealAction =
  /** Add a deal by hand at a company the member can see (its public id): its stage, value and the seat pitched. */
  | { type: "pipeline.deal"; companyId: string; stage?: MoveStage; value?: number | string | null; pitch?: string | null; /** RN_PIPE2, at Proposal: what was proposed, saved with the deal. A deal they have already keeps its own. */ terms?: AddedTerms }
  /** Change what a deal is worth a month, or the seat pitched (null takes it off; left out keeps it). */
  | { type: "pipeline.value"; id: string; value?: number | string | null; pitch?: string | null; /** What the form showed (null: nothing): a change over another one is refused (CHANGED). */ was?: { value?: number | null; pitch?: string | null } }
  /** Undo the member's last tap on a deal (a few minutes): it goes back as it was, or out when the tap created it. RN_PIPE2: `ids`, every deal one tap changed, and `at`, which tap (PipelineRec.undoAt). */
  | { type: "pipeline.unsent"; id?: string; ids?: string[]; at?: string }
  /** Home's Follow up: hide a row that is not a deal's own next move, by its key (lib/dayTypes.ts), or bring it back. */
  | { type: "pipeline.hideRow"; key: string; undo?: boolean }
  /** RN_PIPE_START: something on a start page was tapped, or its designed action was done or put away. It has no Undo. `want`: what was tapped on Money's. */
  | { type: "pipeline.begun"; key: BegunKey; want?: MoneyAct }
  /** Home's "Your first reply": one answer about a deal, as its card was drawn (planTap). Taken back with "pipeline.unsent". */
  | { type: "pipeline.plan"; id: string; do: PlanDo; seen: string; key?: string; due?: string | null }
  /** A note from "Your first reply" was opened in Gmail or copied (noteOpened); `no`: "Not yet", or its Undo. */
  | { type: "pipeline.opened"; companyId: string; to?: PipelineTo; channel?: Channel; intro?: boolean; route?: string; follow?: string; no?: boolean; seen?: string }
  /*
   * RN_PIPE2, the new Pipeline. Days and months are the member's own, as their screen had them (`today` too).
   * `was`, `from`: what the page showed of the one thing a tap replaces. It is refused (CHANGED) when that has changed since, on
   * another device or in another tab, and only then: a new note, call or reminder never is. `tap`: the opened form's own id, so
   * the same form sent twice (its first answer was lost) is one note, call or person.
   */
  /** What a proposal comes to: how much and per what, the month work starts, how long (null: ongoing). `stage`: move it to Proposal with them, or without any (Skip). Change month is this with a month alone. */
  | { type: "pipeline.terms"; id: string; amount?: number | string | null; per?: "month" | "once"; start?: string; months?: number | null; then?: AfterTerm | null; /** "More terms", all of them. With `by` its own `price` is what was typed, and `amount` stays out. */ more?: MoreSent | null; stage?: "proposal"; today?: string; was?: { price?: [value: number | null, once: number | null]; start?: string | null; months?: number | null; then?: AfterTerm | null; more?: DealMore | null } }
  /** "They signed": Won, with the month work really starts. */
  | { type: "pipeline.signed"; id: string; start: string; today?: string }
  | { type: "pipeline.call"; id: string; how: CallHow; text?: string; today?: string; tap?: string }
  /** The words kept with a call: changed, or cleared (null). The call stays. */
  | { type: "pipeline.callSet"; id: string; call: string; text: string | null; was?: string }
  | { type: "pipeline.remind"; id: string; day: string | null; text?: string | null; today?: string }
  | { type: "pipeline.meet"; id: string; day: string | null; time?: string | null; today?: string }
  /** Add someone (no `person`), change them, make them the main one, or take them off. */
  | { type: "pipeline.person"; id: string; person?: string; name?: string; role?: string | null; decides?: boolean; main?: boolean; remove?: boolean; tap?: string; /** The name the page showed for them. */ was?: string | null }
  | { type: "pipeline.noteSet"; id: string; note: string; text: string | null; was?: string }
  /** Close it, or change why and when to check back on one that is closed. */
  | { type: "pipeline.lose"; id: string; stage?: ManualStage; why?: LostWhy | null; backOn?: string | null; never?: boolean; today?: string; from?: Stage }
  /** Old targets off the list. Targets they wrote to already. Proposals whose start month passed, still in play. */
  | { type: "pipeline.clear"; ids: string[] }
  | { type: "pipeline.wrote"; ids: string[]; today?: string }
  | { type: "pipeline.keep"; ids: string[]; today?: string }
  /** "Change company": the name, and the website or the company picked with it (its public id). Everything else about the deal stays. */
  | { type: "pipeline.company"; id: string; name: string; site?: string; company?: string }
  /** "Already did it" on a card of Today. `sig`: the deal as that card had it. */
  | { type: "pipeline.did"; id: string; what: DidWhat; sig: string; event?: string; today?: string };
/** One more note than a deal holds (PIPELINE_LIMITS.notes): said, never the oldest one dropped without a word. */
export const NOTES_FULL = `${PIPELINE_LIMITS.notes} notes is the most one deal holds. Delete one first.`;
/** A tap on something that changed since the page showed it: said once, and nothing is saved. The page draws the deal as it is now, and what was typed stays. */
export const CHANGED = "Nothing was saved because this deal changed on another device.";
/** The ones only the new Pipeline has: refused while it is off. */
export const PIPE2_ACTIONS: readonly string[] = ["pipeline.terms", "pipeline.signed", "pipeline.call", "pipeline.remind", "pipeline.meet", "pipeline.person", "pipeline.noteSet", "pipeline.callSet", "pipeline.lose", "pipeline.clear", "pipeline.wrote", "pipeline.keep", "pipeline.did", "pipeline.company"];

/** "$71,500 a month in play" for Home's funnel and the board's line, or null with no value typed on an open deal. */
export function openValueWords(v: Pick<PipelineView, "openMonthly">): string | null {
  return v.openMonthly > 0 ? `${monthWords(v.openMonthly)} in play` : null;
}

/* ---------- what Merlin sees, and moving entries by it ---------- */

/**
 * What Merlin can see about one company for one member, from what Your network keeps and from
 * Merlin's own messages. Times are ISO; meeting days YYYY-MM-DD. Never a subject, text or title.
 */
export interface CompanySignals {
  /** The latest email out to someone there, and in from someone there (Gmail headers). */
  outAt?: string;
  inAt?: string;
  /** The first email out to them in the window, and the first touch with them either way (day). */
  outFirstAt?: string;
  firstDay?: string;
  /** The last past meeting and the next booked one with someone there (calendar attendees). */
  metDay?: string;
  nextDay?: string;
  /** The latest message from the other side in this entry's conversation on Merlin. */
  msgAt?: string;
  /** A person Merlin saw an email go to (for an entry Gmail opened). From the member's Google account. */
  person?: { name?: string; title?: string };
  /** The member's own seats there (internal ids): one that is new since Merlin first looked may be the win (seatWins). */
  seats?: string[];
  /** What Merlin knows of each of those seats, by id: a new one wins the deal only by these (seatWins). */
  seatFacts?: Record<string, SeatFacts>;
}

/** A seat's start month (YYYY-MM), when it came onto Merlin (ISO), and its type ("Full-time", "Fractional", ...). */
export interface SeatFacts {
  start?: string | null;
  addedAt?: string | null;
  type?: string | null;
}

/**
 * A new seat of the member's at the company wins the deal only when it can be this deal's seat: it
 * started on or after the deal's Sent date (its month, when Merlin knows it), it came onto Merlin
 * on or after that date, and it isn't Full-time. A past seat added later for credits, or one in
 * the table from before, is no win. Without facts (a seat the member linked to the win
 * themselves, "pipeline.seat") it is.
 */
export function seatWins(e: Pick<PipelineEntry, "dates" | "createdAt">, f: SeatFacts | undefined): boolean {
  if (!f) return true;
  const sent = e.dates.sent ?? e.createdAt;
  if (String(f.type ?? "").trim().toLowerCase() === "full-time") return false;
  if (!f.addedAt || f.addedAt < sent) return false;
  // A start month, or a year alone ("2019"), before the deal's: a seat that was already going.
  const start = String(f.start ?? "");
  const k = /^\d{4}-\d{2}/.test(start) ? 7 : /^\d{4}$/.test(start) ? 4 : 0;
  if (k && start.slice(0, k) < sent.slice(0, k)) return false;
  return true;
}

/**
 * Whether Merlin could see a reply on this deal: the member's Gmail (headers), or a conversation
 * on Merlin it went out in. Without one, silence proves nothing: the deal never goes quiet by
 * itself, and asks the member instead (askReply).
 */
export const hasInbound = (e: Pick<PipelineEntry, "conversationId" | "channel">, gmail: boolean) => gmail || !!e.conversationId || e.channel === "merlin";

/**
 * "No reply seen. Did they reply by email?": a deal at Sent where Merlin can't see a reply, once
 * its follow-up is due or it would have gone quiet. The card offers Replied and Meeting. `today`: the member's own day.
 */
export function askReply(e: Pick<PipelineEntry, "stage" | "due" | "follow" | "lastOut" | "conversationId" | "channel">, gmail: boolean, nowMs: number, today = dayOf(nowMs)): boolean {
  if (e.stage !== "sent" || hasInbound(e, gmail)) return false;
  return (!!e.due && e.due <= today) || quietBy(e, nowMs, today);
}
/** The question, in words: by email, or on LinkedIn. */
export const askWords = (channel: Channel) => `No reply seen. Did they reply ${channel === "linkedin" ? "on LinkedIn" : "by email"}?`;

/**
 * Move one entry by what Merlin sees, forward only: an email out after the last send is a
 * follow-up; an email in, or a reply on Merlin, after Sent is Replied; a meeting after Sent (or one
 * booked ahead) is Meeting. Proposal, Won, Lost and Not now are never changed here. With nothing new
 * for QUIET_DAYS, or past the last follow-up, an entry at Sent goes quiet. Returns whether it changed.
 */
export function detectEntry(e: PipelineEntry, sig: CompanySignals | undefined, nowMs: number, o: { gmail?: boolean; /** The member's own day: a call at 4:30 PM in Los Angeles is today's there, whatever day it is in UTC by then. Left out: the UTC day. */ today?: string; /** RN_PIPE2: a booked meeting's day is the deal's next day, and it moves when the meeting does. */ meets?: boolean; /** An intro ask is open there: when it went, that the one asked answered, and whether they are the person Merlin sees email with at the company. */ asked?: { at: string; answered: boolean; there: boolean } } = {}): boolean {
  let changed = false;
  const today = o.today ?? dayOf(nowMs);
  const sentAt = e.dates.sent ?? e.createdAt;
  const after = (t: string | undefined, seen: string | undefined, floor: string) => !!t && t > floor && (!seen || t > seen);
  /** An email out within a day of the ask is the ask itself, to someone who works there. */
  const theAsk = (t: string | undefined) => !!t && !!o.asked && Math.abs(Date.parse(t) - Date.parse(o.asked.at)) < DAY;
  if (sig && e.stage === "reach") {
    // A peer's lead: an email out to the company after it was passed is the member reaching out. Sent, as a new deal lands.
    // The member's own ask for an intro, to someone who works there, is an email out to the company too: it is the ask, not a first note.
    if (theAsk(sig.outAt) && after(sig.outAt, e.seen.out, e.createdAt)) {
      e.seen.out = sig.outAt;
      changed = true;
    } else if (sig.outAt && after(sig.outAt, e.seen.out, e.createdAt)) {
      e.seen.out = sig.outAt;
      moveTo(e, "sent", "gmail", Date.parse(sig.outAt), nowMs);
      e.lastOut = sig.outAt;
      changed = true;
    }
  }
  if (sig && e.stage !== "reach") {
    // An email out, well after the last send: a follow-up (or, after it went quiet, a new try).
    if (e.stage === "sent" && theAsk(sig.outAt) && after(sig.outAt, e.seen.out, e.createdAt)) {
      e.seen.out = sig.outAt;
      changed = true;
    } else if ((e.stage === "sent" || e.stage === "quiet") && sig.outAt && Date.parse(sig.outAt) - Date.parse(e.lastOut) > FOLLOW_GAP_MS && after(sig.outAt, e.seen.out, e.lastOut)) {
      e.seen.out = sig.outAt;
      if (e.stage === "quiet") {
        moveTo(e, "sent", "gmail", Date.parse(sig.outAt), nowMs);
        if (firstReplyOn()) e.dates.sent = sig.outAt;
        e.lastOut = sig.outAt;
      } else followedUp(e, "gmail", Date.parse(sig.outAt), nowMs);
      changed = true;
    }
    const canReply = e.stage === "sent" || e.stage === "quiet";
    // The one asked for the intro works there and wrote back: that is their answer (detectAll), never the company's reply.
    if (canReply && !o.asked?.there && after(sig.inAt, e.seen.in, sentAt)) {
      e.seen.in = sig.inAt;
      moveTo(e, "replied", "gmail", Date.parse(sig.inAt!), nowMs);
      changed = true;
    } else if (canReply && after(sig.msgAt, e.seen.msg, sentAt)) {
      e.seen.msg = sig.msgAt;
      moveTo(e, "replied", "message", Date.parse(sig.msgAt!), nowMs);
      changed = true;
    }
    const sentDay = sentAt.slice(0, 10);
    const canMeet = e.stage === "sent" || e.stage === "replied" || e.stage === "quiet";
    if (canMeet) {
      const met = sig.metDay && sig.metDay > sentDay && (!e.seen.met || sig.metDay > e.seen.met) ? sig.metDay : null;
      const next = !met && sig.nextDay && sig.nextDay >= today && (!e.seen.next || sig.nextDay > e.seen.next) ? sig.nextDay : null;
      if (met || next) {
        if (met) e.seen.met = met;
        if (next) e.seen.next = next;
        // A meeting booked ahead counts from when Merlin saw it.
        moveTo(e, "meeting", "calendar", met ? Date.parse(`${met}T12:00:00Z`) : nowMs, nowMs);
        if (o.meets && next) e.due = next;
        changed = true;
      }
    } else if (o.meets && !e.meet && (e.stage === "meeting" || e.stage === "proposal") && sig.nextDay && sig.nextDay >= today && sig.nextDay !== e.seen.next) {
      e.seen.next = sig.nextDay;
      e.due = sig.nextDay;
      changed = true;
    }
  }
  // A call ahead is the day that counts: a note sent before it, or a follow-up put off past it, never takes the deal off the list on the day of the call.
  // "Not now" on that very day is heard: the member has seen it.
  const booked = sig?.nextDay && !e.calls?.some((c) => callDay(c) >= sig.nextDay!) ? sig.nextDay : undefined;
  const ahead = o.meets && (e.stage === "meeting" || e.stage === "proposal") ? e.meet?.day ?? booked : undefined;
  if (ahead && ahead >= today && e.due && e.due > ahead && !(ahead === today && e.seen.put === today)) {
    e.due = ahead;
    changed = true;
  }
  // Their own seat there, new since Merlin first looked: they won it.
  if (sig?.seats) {
    if (!e.seen.seats) {
      // The first look: the seats there now were there before the deal (kept, so a later one reads as new).
      e.seen.seats = [...sig.seats].slice(0, 20);
      changed = true;
    } else {
      // Each new one is looked at once (kept as seen); the first that can be this deal's seat wins it.
      for (const fresh of sig.seats.filter((x) => !e.seen.seats!.includes(x))) {
        e.seen.seats = [...e.seen.seats, fresh].slice(-20);
        changed = true;
        if ((isOpen(e.stage) || e.stage === "quiet") && seatWins(e, sig.seatFacts?.[fresh])) {
          e.seatId = fresh;
          moveTo(e, "won", "seat", nowMs, nowMs);
        }
      }
    }
  }
  // Went quiet only where a reply could have been seen: without one an email deal stays at Sent and asks (askReply).
  // Never while the one asked for an intro has answered: the next move is the member's.
  // Nor while a reminder is set (RN_PIPE2): the member said when to come back to it.
  if (e.stage === "sent" && hasInbound(e, o.gmail ?? true) && !o.asked?.answered && !(pipe2On() && e.remind)) {
    const quietDays = (nowMs - Date.parse(e.lastOut)) / DAY;
    const pastLast = e.follow >= QUIET_AFTER_FOLLOW_UPS && !!e.due && e.due <= today;
    if (pastLast || quietDays >= QUIET_DAYS) {
      moveTo(e, "quiet", "auto", nowMs, nowMs);
      changed = true;
    }
  }
  return changed;
}

export interface DetectInput {
  /** Company (internal id) -> what Merlin sees there for this member. */
  signals: Map<string, CompanySignals>;
  /** Conversation id -> the latest message from the other side (ISO), for replies on Merlin. */
  replies?: Map<string, string>;
  /** "member id|company id" -> the latest message from that member in a conversation about that company (ISO): an introducer writing back. */
  peers?: Map<string, string>;
  /** Companies a new email out may open an entry at (the member's Crystal Ball). Internal ids. */
  newAt?: Set<string>;
  /** Makes an id for an entry Gmail opens. */
  newId?: () => string;
  /** The member's Gmail is connected, so a reply by email would be seen (hasInbound). Unset: as if it were. */
  gmail?: boolean;
  /** RN_PIPE2: detectEntry `meets`. */
  meets?: boolean;
  /** The member's own day (detectEntry `today`). */
  today?: string;
}

/** An open ask, as detectEntry reads it. `there`: the person Merlin sees email with at the company is the one who was asked. */
const askedAt = (i: IntroRecord | null, sig: CompanySignals | undefined) =>
  i ? { at: i.askedAt, answered: !!i.repliedAt, there: !!i.introducer.name && !!sig?.person?.name && i.introducer.name.trim().toLowerCase() === sig.person.name.trim().toLowerCase() } : undefined;

/**
 * Move every entry of one member's pipeline by what Merlin sees, and open an entry at a Crystal
 * Ball company their Gmail shows a new email out to (the first email with them, in the last
 * GMAIL_NEW_DAYS). Returns how many entries changed or opened.
 */
export function detectAll(log: PipelineLog, x: DetectInput, nowMs: number): number {
  let n = 0;
  for (const e of log.entries) {
    const base = x.signals.get(e.companyId);
    // The conversation an intro was asked in: what comes back there is the introducer's answer, never the company's reply.
    const asks = e.conversationId ? log.intros.some((i) => i.conversationId === e.conversationId && i.entryId === e.id) : false;
    const msgAt = e.conversationId && !asks ? x.replies?.get(e.conversationId) : undefined;
    const sig = msgAt ? { ...(base ?? {}), msgAt } : base;
    if (x.meets && tidyDeal(e)) n++;
    if (detectEntry(e, sig, nowMs, { gmail: x.gmail, meets: x.meets, today: x.today, asked: askedAt(openAsk(log, e), base) })) n++;
  }
  // Someone the member asked for an intro wrote back on Merlin: the ask says so, and the deal's next move is due now.
  for (const i of log.intros) {
    if (i.status !== "asked") continue;
    const own = i.companyId ? x.signals.get(i.companyId) : undefined;
    const at = [askedAt(i, own)?.there ? own?.inAt : undefined, i.conversationId ? x.replies?.get(i.conversationId) : undefined, i.introducer.memberId && i.companyId ? x.peers?.get(`${i.introducer.memberId}|${i.companyId}`) : undefined].filter((v): v is string => !!v && v > i.askedAt).sort().pop();
    if (!at || (i.repliedAt && at <= i.repliedAt)) continue;
    const first = !i.repliedAt;
    i.repliedAt = at;
    const e = log.entries.find((y) => y.id === i.entryId && y.introId === i.id);
    if (e && (e.stage === "reach" || e.stage === "sent")) e.due = x.today ?? dayOf(nowMs);
    if (e && first) logLine(e, "The person you asked for an intro wrote back", nowMs);
    n++;
  }
  if (x.newAt && x.newId) {
    for (const id of x.newAt) {
      const sig = x.signals.get(id);
      if (!sig?.outAt || !sig.outFirstAt || !sig.firstDay) continue;
      if (log.entries.some((e) => e.companyId === id)) continue;
      // A new conversation: the first touch with them was this email out, lately.
      if (sig.outFirstAt.slice(0, 10) !== sig.firstDay || nowMs - Date.parse(sig.outFirstAt) > GMAIL_NEW_DAYS * DAY) continue;
      const to: PipelineTo = sig.person?.name || sig.person?.title ? { ...(sig.person.name ? { name: sig.person.name } : {}), ...(sig.person.title ? { role: sig.person.title } : {}), google: true } : {};
      const { entry } = openEntry(log, { id: x.newId(), companyId: id, channel: "email", to, source: "gmail", via: "gmail", nowMs, atMs: Date.parse(sig.outFirstAt) });
      entry.seen.out = sig.outAt;
      detectEntry(entry, sig, nowMs, { gmail: x.gmail, meets: x.meets, today: x.today });
      n++;
    }
  }
  return n;
}

/**
 * The proposal builder's hook: a proposal went out ("proposal_sent"), was signed ("signed") or
 * declined ("declined") at a company. Moves the member's entry there (Proposal, Won, Lost), and
 * opens one at Proposal when there is none. A deal already Won keeps it and stays Won (a renewal).
 * Returns the entry.
 */
export type ProposalKind = "proposal_sent" | "signed" | "declined";
export function pipelineEvent(
  state: { pipeline?: Record<string, PipelineLog> },
  memberId: string,
  companyId: string,
  kind: ProposalKind,
  at: string | number,
  newId: () => string,
  nowMs: number = Date.now(),
): PipelineEntry {
  const all = (state.pipeline ??= {});
  const log = (all[memberId] ??= emptyPipeline());
  const atMs = typeof at === "number" ? at : Date.parse(at);
  const when = Number.isFinite(atMs) ? Math.min(atMs, nowMs) : nowMs;
  let e = entryAt(log, companyId);
  // A deal already Won keeps a new proposal there (a renewal): it is attached to that deal, which stays Won. Never a second deal.
  if (e && e.stage === "won") return kind === "signed" ? paperSays(e, "won", nowMs) : e;
  if (!e || (!isOpen(e.stage) && e.stage !== "quiet" && kind === "proposal_sent")) {
    e = openEntry(log, { id: newId(), companyId, channel: "email", source: "proposal", via: "proposal", nowMs, atMs: when }).entry;
  }
  const stage: Stage = kind === "proposal_sent" ? "proposal" : kind === "signed" ? "won" : "lost";
  if (e.stage !== stage) moveTo(e, stage, "proposal", when, nowMs);
  return paperSays(e, stage, nowMs);
}
/**
 * The paper itself says where a deal stands (sent, signed, declined), so no tap from before it is taken back: a deal moved to
 * Won by hand and then signed stays Won. A move made minutes ago is known from the paper now, so Money's own Undo leaves it too.
 */
function paperSays(e: PipelineEntry, stage: Stage, nowMs: number): PipelineEntry {
  const u = e.markUndo;
  if (!u) return e;
  if (u.post && nowMs - Date.parse(undoAtOf(u)) <= MARK_UNDO_MS && (JSON.parse(u.post) as { stage?: Stage }).stage === stage) e.via[stage] = "proposal";
  delete e.markUndo;
  return e;
}

/* ---------- intros ---------- */

export function addIntro(
  log: PipelineLog,
  o: { id: string; companyId: string | null; introducer: IntroRecord["introducer"]; nowMs: number; conversationId?: string },
): { intro: IntroRecord; created: boolean } {
  const same = (i: IntroRecord) =>
    i.status === "asked" &&
    i.companyId === o.companyId &&
    (o.conversationId ? i.conversationId === o.conversationId : o.introducer.memberId ? i.introducer.memberId === o.introducer.memberId : !i.introducer.memberId && (i.introducer.name ?? "") === (o.introducer.name ?? ""));
  const had = log.intros.find(same);
  if (had && o.introducer.google) had.introducer.google = true;
  if (had) return { intro: had, created: false };
  const intro: IntroRecord = { id: o.id, companyId: o.companyId, introducer: o.introducer, status: "asked", askedAt: iso(o.nowMs), ...(o.conversationId ? { conversationId: o.conversationId } : {}) };
  log.intros.push(intro);
  if (log.intros.length > PIPELINE_LIMITS.intros) log.intros.splice(0, log.intros.length - PIPELINE_LIMITS.intros);
  return { intro, created: true };
}

/**
 * An intro ask that went out (the member said so, or the message went on Merlin): the deal moves on to Sent (owner,
 * Dec 22, 2026: "they've requested the intro now, I'm going to move it to a different stage"), and says who it waits on:
 * who was asked, when, and a day to nudge them. Nobody at the company was written to, so the deal names no one there
 * yet. A deal past Sent keeps its stage and its own date. Copying or opening the note never comes here.
 */
export function askIntro(
  log: PipelineLog,
  o: { introId: string; entryId: string; companyId: string; introducer: IntroRecord["introducer"]; source?: Source; nowMs: number; conversationId?: string },
): { intro: IntroRecord; entry: PipelineEntry; created: boolean; again: boolean } {
  dropOpened(log, o.companyId);
  const { intro, created: fresh } = addIntro(log, { id: o.introId, companyId: o.companyId, introducer: o.introducer, nowMs: o.nowMs, conversationId: o.conversationId });
  const { entry, created } = addEntry(log, { id: o.entryId, companyId: o.companyId, nowMs: o.nowMs, source: o.source ?? "intro", wake: pipe2On() });
  if (o.source && MERLIN_SOURCES.includes(o.source) && !MERLIN_SOURCES.includes(entry.source)) entry.source = o.source;
  intro.entryId = entry.id;
  // The message on Merlin that asked for the intro opened the deal at Sent (lib/messages.ts), and an answer to it moved it
  // to Replied: that was the fellow fractional's answer, not the company's, so the deal is at Sent, with nobody there written to.
  if (o.conversationId && entry.conversationId === o.conversationId && (entry.stage === "sent" || entry.stage === "replied") && entry.via[entry.stage] === "message" && entry.via.sent === "message") {
    delete entry.dates.replied;
    delete entry.via.replied;
    entry.stage = "sent";
    entry.to = {};
    settle(entry, o.nowMs);
  }
  if (entry.stage === "reach") {
    entry.to = {};
    moveTo(entry, "sent", o.introducer.memberId && o.conversationId ? "message" : "note", o.nowMs, o.nowMs);
  }
  if (entry.stage === "sent" || !entry.introId) entry.introId = intro.id;
  // Asked again (the same ask): the day to nudge them is not pushed out.
  if (entry.stage === "sent" && (fresh || !entry.due)) {
    if (!entry.to.name && !entry.to.role) entry.channel = o.introducer.memberId ? "merlin" : "intro";
    entry.due = addBusinessDays(o.nowMs, FOLLOW_UP_BUSINESS_DAYS);
    entry.lastOut = iso(o.nowMs);
  }
  // Never who: the log goes to the connector too, and the person asked is named on the member's own screens alone.
  if (fresh) logLine(entry, "Asked for an intro", o.nowMs);
  return { intro, entry, created, again: !fresh };
}

/** The note just logged went from Warm paths: its follow-up is due in a week. A day set by anything earlier stays. */
export function weekOn(e: PipelineEntry, nowMs: number): void {
  if (e.stage === "sent" && e.due === addBusinessDays(nowMs, FOLLOW_UP_BUSINESS_DAYS) && nowMs - Date.parse(e.lastOut) < SAME_SEND_MS) e.due = addBusinessDays(nowMs, WARM_FOLLOW_UP_BUSINESS_DAYS);
}

/**
 * The intro ask a deal waits on: its own, still asked, at Sent. At Target too: an ask kept there before Dec 22, 2026 says
 * "Asked Dana" where it is, and is never moved by itself; the member's next action on it moves it.
 */
export const openAsk = (log: PipelineLog | undefined, e: Pick<PipelineEntry, "stage" | "introId">): IntroRecord | null =>
  (e.stage === "sent" || e.stage === "reach") && e.introId ? log?.intros.find((i) => i.id === e.introId && i.status === "asked") ?? null : null;

/**
 * What the introducer's answer does to the deal that waits on them. Yes: it stays at Sent (or goes there, an ask kept at
 * Target), due today: "Dana said yes". No: nothing ever reached the company, so it goes back to Target for another way in.
 */
export function introAnswered(e: PipelineEntry, status: IntroStatus, nowMs: number, /** RN_PIPE2: the day it is for the member who asked. */ today: string = dayOf(nowMs)): void {
  if (e.stage !== "sent" && e.stage !== "reach") return;
  const nobody = !e.to.name && !e.to.role;
  if (status === "made") {
    if (e.stage === "reach") moveTo(e, "sent", "note", nowMs, nowMs);
    if (nobody) e.channel = "intro";
    e.due = today;
    e.lastOut = iso(nowMs);
    logLine(e, "The intro was made", nowMs);
  } else if (status === "declined") {
    if (e.stage === "sent" && nobody) {
      delete e.dates.sent;
      delete e.via.sent;
      e.stage = "reach";
      e.dates.reach ??= iso(nowMs);
      e.via.reach ??= "you";
      settle(e, nowMs);
    }
    if (e.stage === "reach") e.due = null;
    logLine(e, "The intro didn't happen", nowMs);
  }
  e.updatedAt = iso(nowMs);
}
/** The intro was made and the member hasn't written since: "Dana said yes" is the deal's next move. */
export const saidYes = (e: Pick<PipelineEntry, "stage" | "lastOut">, i: Pick<IntroRecord, "status" | "madeAt"> | null | undefined): boolean => e.stage === "sent" && i?.status === "made" && !!i.madeAt && e.lastOut <= i.madeAt;

export function markIntro(i: IntroRecord, status: IntroStatus, by: "asker" | "introducer", nowMs: number) {
  i.status = status;
  i.markedBy = by;
  if (status === "made") (i.madeAt = iso(nowMs)), delete i.declinedAt;
  else if (status === "declined") (i.declinedAt = iso(nowMs)), delete i.madeAt;
  else delete i.madeAt, delete i.declinedAt;
}

/* ---------- deleting what came from Google ---------- */

/**
 * What to take out of a pipeline when the member's Google data is deleted (lib/google:
 * Disconnect and delete everything, Drop Gmail, or access removed at Google for GONE_KEEP_DAYS).
 * gmail, calendar: which reads go. google: every person marked as from the member's Google account
 * goes too (Calendar, Contacts and Gmail all at once). names, emails: the people Your network kept
 * from those reads, lowercase, so a name on an entry is found even without the mark. also: of those,
 * the ones the member has from somewhere else too (alsoKey), who stay.
 */
export interface GoogleForget {
  gmail: boolean;
  calendar: boolean;
  google: boolean;
  names: Set<string>;
  emails: Set<string>;
  also?: Set<string>;
  /** Of those, the ones only the rest of their Google still has (Drop Gmail): Google's mark stays on them. */
  still?: Set<string>;
  /** Nothing is deleted: an email is made without their Google (lib/cadence/own.ts). A deal whose first email only Gmail saw (merlinActed) is not in it. */
  email?: true;
}
/** Someone on a deal or an intro ask at a company (internal id, or none). */
export const alsoKey = (companyId: string | null | undefined, name: string) => `${companyId ?? ""}|${lower(name)}`;

/** What Gmail, the calendar and silence write on a deal, and the lines they leave in its log (detectEntry). */
const READ_PARTS = new Set(["id", "companyId", "stage", "channel", "to", "source", "dates", "via", "due", "follow", "lastOut", "seen", "notes", "log", "markUndo", "createdAt", "updatedAt"]);
const READ_LINE = /^(Sent by email|Went quiet)$| \(your (Gmail|calendar)\)$/;
/**
 * Nobody ever touched this deal: Gmail opened it, and only Gmail, the calendar and silence wrote on it since. Anything else is
 * the member's own doing or a peer's, and keeps it: a price, a seat, a note, a lead, any part a deal gets later, a line of its
 * log that is not one of theirs, a change with no line, an answer about it put away (PipelineLog.off).
 */
export function onlyRead(e: PipelineEntry, off: PipelineLog["off"] = {}): boolean {
  return (
    e.source === "gmail" &&
    Object.values(e.via).every((v) => v === "gmail" || v === "calendar" || v === "auto") &&
    Object.entries(e).every(([k, v]) => v === undefined || READ_PARTS.has(k)) &&
    Object.entries(e.to).every(([k, v]) => !v || k === "name" || k === "role" || k === "google") &&
    (!!e.to.google || (!e.to.name && !e.to.role)) &&
    !e.notes.length &&
    e.log.every((l) => READ_LINE.test(l.text)) &&
    e.updatedAt <= (e.log.at(-1)?.at ?? e.createdAt) &&
    !Object.keys(off).some((k) => k.includes(e.id))
  );
}

/**
 * What Merlin itself saw of this deal: a drafted note used, a message or intro on Merlin, a proposal, their own seat, a
 * follow-up they marked, their own note, or Won terms. Without any of these, a deal whose first email Gmail saw is known from
 * Google alone, which an email made without their Google leaves out.
 */
export function merlinActed(e: PipelineEntry): boolean {
  return (
    Object.values(e.via).some((v) => v === "note" || v === "message" || v === "proposal" || v === "seat") ||
    !!e.conversationId ||
    !!e.introId ||
    !!e.seatId ||
    !!e.won ||
    e.notes.length > 0 ||
    // Their own words on the new Pipeline (RN_PIPE2), as a note is: a call, a reminder, a call they set, a person they typed or changed.
    !!(e.to.typed || e.calls?.length || e.remind || e.meet || e.people?.some((p) => !p.google || p.typed)) ||
    // pipeline.followed logs a bare "Followed up"; one Gmail saw says "(your Gmail)".
    e.log.some((l) => l.text === "Followed up")
  );
}

const lower = (v: string | null | undefined) => String(v ?? "").trim().toLowerCase();
/** Whether a text holds a name (or an address), on its own and not inside a longer word. */
function namesIt(text: string, name: string): boolean {
  if (name.length < 2) return false;
  const letter = /[\p{L}\p{N}]/u;
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) if (!letter.test(text[i - 1] ?? " ") && !letter.test(text[i + name.length] ?? " ")) return true;
  return false;
}

/**
 * Take what came from Google out of one member's pipeline, in place: an entry Gmail opened that
 * nobody touched since (onlyRead) goes; every other entry stays with its stages, dates, follow-ups,
 * value, notes and what Merlin itself saw, without the person's name and title from Google (someone
 * the member has from elsewhere too stays, `also`), without "Detected from your Gmail" or "From your
 * calendar" on a stage, without the copy kept for Undo, and without the email and meeting times it
 * kept to tell a newer signal from one already used. Intros asked of someone from Google keep their
 * status, without that person's name and title. Returns the counts.
 */
export function forgetGoogle(log: PipelineLog, o: GoogleForget): { removed: number; cleared: number } {
  const known = (name: string | null | undefined) => !!name && (o.names.has(lower(name)) || o.emails.has(lower(name)));
  /**
   * Words the member typed about a call or a reminder go too when they name someone from those reads (a full name or an address:
   * a first name alone, "Will" or "May", is a word like any other), or someone just taken off this deal, by first name too.
   * Never for someone the member has from elsewhere too (`also`).
   */
  const names = [...[...o.names].filter((n) => n.includes(" ")), ...o.emails];
  const about = (at: string, text: string | undefined, off: readonly string[]) => !!text && ((low) => names.some((n) => !o.also?.has(alsoKey(at, n)) && namesIt(low, n)) || off.some((n) => namesIt(low, lower(n)) || namesIt(text, firstOf(n))))(text.toLowerCase());
  type Who = { name?: string | null; role?: string | null; google?: boolean; memberId?: string; seatId?: string; decides?: boolean; typed?: true; since?: string; wrote?: string | null };
  /** Takes someone from Google off, in place: true when anything went. Who the member has from elsewhere too keeps the name, without Google's mark and the title that came with it. */
  const takeOff = (at: string | null, p: Who, gmailOpened = false): boolean => {
    if (!((o.google && p.google) || gmailOpened || (!p.memberId && !p.seatId && known(p.name)))) return false;
    const stays = !!p.name && !!o.also?.has(alsoKey(at, p.name));
    if ((stays && !p.google) || (!p.name && !p.role && !p.google)) return false;
    if (!stays) {
      delete p.name;
      delete p.decides;
      delete p.typed;
      delete p.since;
      delete p.wrote;
    }
    delete p.role;
    if (stays && o.still?.has(alsoKey(at, p.name!))) p.google = true;
    else delete p.google;
    return true;
  };
  let removed = 0;
  let cleared = 0;
  const gone = new Set<string>();
  log.entries = log.entries.filter((e) => {
    const opened = o.gmail && (e.source === "gmail" || e.via.sent === "gmail");
    if (o.email ? opened && !merlinActed(e) : o.gmail && onlyRead(e, log.off)) {
      gone.add(e.id);
      removed++;
      return false;
    }
    const before = JSON.stringify(e);
    // The deal and its intro as they were before the last tap, kept for its Undo: that goes whole, and the tap stands.
    delete e.markUndo;
    /** The people taken off this deal. */
    const off: string[] = [];
    const main = e.to.name;
    if (takeOff(e.companyId, e.to, opened && (!!o.email || !!e.to.google)) && main && !e.to.name) off.push(main);
    if (e.people) {
      const left = e.people.filter((p) => ((name) => !takeOff(e.companyId, p) || !!p.name || (off.push(name), false))(p.name));
      if (left.length) e.people = left;
      else delete e.people;
    }
    for (const c of e.calls ?? []) if (about(e.companyId, c.text, off)) delete c.text;
    if (e.remind && about(e.companyId, e.remind.text, off)) e.remind = { day: e.remind.day, at: e.remind.at };
    for (const st of Object.keys(e.via) as Stage[]) if ((o.gmail && e.via[st] === "gmail") || (o.calendar && e.via[st] === "calendar")) delete e.via[st];
    if (o.gmail) {
      delete e.seen.out;
      delete e.seen.in;
      if (e.source === "gmail") e.source = "record";
    }
    if (o.calendar) {
      // The day of a meeting only the calendar knew goes with it. One the member set themselves stays.
      const own = !!e.due && (e.meet?.day === e.due || e.remind?.day === e.due || e.log.some((l) => l.text === `Follow-up moved to ${shortDay(e.due!)}`));
      if (e.due && e.due === e.seen.next && !own) e.due = nextDue(e.stage, Date.now());
      delete e.seen.met;
      delete e.seen.next;
    }
    for (const l of e.log) {
      if (o.gmail) l.text = l.text.replace(/ \(your Gmail\)/g, "");
      if (o.calendar) l.text = l.text.replace(/ \(your calendar\)/g, "");
    }
    if (JSON.stringify(e) !== before) cleared++;
    return true;
  });
  if (log.opened) log.opened = log.opened.map((x) => ((to) => (takeOff(x.companyId, to) ? (cleared++, { ...x, to }) : x))({ ...x.to }));
  for (const i of log.intros) {
    if (i.entryId && gone.has(i.entryId)) delete i.entryId;
    if (!i.introducer.memberId && takeOff(i.companyId, i.introducer)) cleared++;
  }
  return { removed, cleared };
}

/* ---------- reading ---------- */

/**
 * Companies that stay out of today's moves because they live in the pipeline: every open or Won
 * entry, every one the member marked Lost or Not now (whatever its age: they said no), and one that
 * went quiet for CLOSED_QUIET_DAYS after it did. Internal ids.
 *
 * With what the new Pipeline asks when a deal closes (RN_PIPE2), the deal closed last at a company says it: a day to check
 * back keeps it out until that day and no longer, "Never" keeps it out for good, and a target cleared from the list stays out
 * CLOSED_QUIET_DAYS. `today`: the member's own day.
 */
export function pipelineHidden(log: PipelineLog | undefined, nowMs: number, today: string = dayOf(nowMs)): Set<string> {
  const out = new Set<string>();
  const last = new Map<string, PipelineEntry>();
  for (const e of log?.entries ?? []) {
    if (isOpen(e.stage) || e.stage === "won") out.add(e.companyId);
    else if (!last.has(e.companyId) || closedAt(e) > closedAt(last.get(e.companyId)!)) last.set(e.companyId, e);
  }
  const lately = (e: PipelineEntry) => nowMs - Date.parse(closedAt(e)) < CLOSED_QUIET_DAYS * DAY;
  for (const e of log?.entries ?? []) {
    if (isOpen(e.stage) || e.stage === "won") continue;
    const by = last.get(e.companyId)!;
    if (pipe2On() && by.backOn) {
      if (today < by.backOn) out.add(e.companyId);
    } else if (pipe2On() && by.lostWhy === "cleared") {
      if (lately(by)) out.add(e.companyId);
    } else if (NEVER_AGAIN_STAGES.includes(e.stage) || lately(e)) out.add(e.companyId);
  }
  return out;
}

/**
 * The entry reached this stage: it actually happened (the stage has its date), or the entry is at
 * it now. Being past it is not enough: a deal that went Sent, Proposal, Won had no reply and no
 * meeting, and isn't counted as Replied or Meeting.
 */
export function reached(e: Pick<PipelineEntry, "stage" | "dates">, stage: Stage): boolean {
  return !!e.dates[stage] || e.stage === stage;
}

export interface FollowUpItem {
  entryId: string;
  /** Internal company id. */
  companyId: string;
  stage: Stage;
  channel: Channel;
  to: PipelineTo;
  /** ISO: when the note went out, and when the stage it is at began. */
  sentAt: string;
  stageAt: string;
  due: string;
  /** Days since the last note went out, and since the stage began. */
  days: number;
  stageDays: number;
  follow: number;
  /** An intro ask waiting on the person asked: when they were asked, and when they wrote back on Merlin. */
  ask?: { at: string; repliedAt?: string; /** The member has written back to them since. */ back?: boolean };
  /** At Replied, whether they wrote last: false once the member has written back (lib/dealNext.ts waitsOnMember). */
  waits?: boolean;
  /** RN_PIPE2: a call, a yes, a start month that passed (lib/dealNext.ts moreFacts). */
  more?: Partial<NextFacts>;
  /** RN_PIPE2: the day the member asked to be reminded has come, with their words or none. */
  remind?: { text: string | null };
  /** RN_PIPE2: a closed deal, and its day to check back has come. */
  back?: true;
  /** Someone else there answered (PipelineRec.other): nobody is named. */
  other?: true;
}
/** A closed deal whose day to check back has come, on the member's own day (RN_PIPE2): one line on Today, Home, the company's page and in the follow-ups. Never while another deal there is open or won. */
export function backDue(log: Pick<PipelineLog, "entries">, e: PipelineEntry, today: string): boolean {
  return (e.stage === "lost" || e.stage === "notnow") && !e.never && !!e.backOn && e.backOn <= today && !log.entries.some((x) => x.id !== e.id && x.companyId === e.companyId && (isOpen(x.stage) || x.stage === "won"));
}

/**
 * The follow-ups due for a member at `nowMs`: open entries whose follow-up day is today or past on the member's own
 * calendar (their last known time zone), the most overdue first. What the pipeline's answer and the morning email list.
 * `see`: what Merlin sees (as for detectAll), so the list is as of now even before the stored
 * entries are moved; without it the stored stages are read as they are. `other`: whether someone else
 * at the company answered (lib/paths/wrote.ts otherWrote). Nothing is written.
 */
export function dueFollowUps(state: { pipeline?: Record<string, PipelineLog>; zones?: Record<string, string> }, memberId: string, nowMs: number = Date.now(), see?: Omit<DetectInput, "newAt" | "newId">, /** RN_PIPE2: the member's own day, and the days of the last and next meeting at a company, for a call or a start month that passed. `all`: reminders on a target or a client and closed deals to check back on too, which have no follow-up of their own. */ own?: { today: string; min?: number | null; days: (companyId: string) => { booked?: string; met?: string }; all?: boolean }, /** Someone else there answered (lib/paths/wrote.ts otherWrote): nobody is named. */ other?: (e: PipelineEntry) => boolean): FollowUpItem[] {
  const stored = state.pipeline?.[memberId];
  if (!stored) return [];
  const log: PipelineLog = see ? (JSON.parse(JSON.stringify(stored)) as PipelineLog) : stored;
  if (see) detectAll(log, see, nowMs);
  const today = own?.today ?? localDay(nowMs, state.zones?.[memberId] ?? "UTC");
  const reminds = (e: PipelineEntry) => !!own && !!e.remind && e.remind.day <= own.today;
  const back = (e: PipelineEntry) => !!own?.all && backDue(log, e, own.today);
  return log.entries
    .filter((e) => (isOpen(e.stage) && !!e.due && e.due <= today && !(e.stage === "sent" && quietBy(e, nowMs, today) && !openAsk(log, e)?.repliedAt) && !lateHidden(e)) || (own?.all && !e.due && (e.stage === "reach" || e.stage === "won") && reminds(e)) || back(e))
    .map((e) => {
      const sentAt = e.lastOut ?? e.dates.sent ?? e.createdAt;
      const stageAt = e.dates[e.stage] ?? sentAt;
      // Waiting on an intro: who to nudge is the person asked, not whoever the deal is for.
      const ask = openAsk(log, e);
      const to: PipelineTo = ask ? { ...(ask.introducer.name ? { name: ask.introducer.name } : {}), ...(ask.introducer.role ? { role: ask.introducer.role } : {}), ...(ask.introducer.google ? { google: true } : {}), ...(ask.introducer.memberId ? { memberId: ask.introducer.memberId } : {}) } : e.to;
      return { entryId: e.id, companyId: e.companyId, stage: e.stage, channel: e.channel, to, ...(ask ? { ask: { at: ask.askedAt, ...(ask.repliedAt ? { repliedAt: ask.repliedAt } : {}) } } : other?.(e) ? { other: true as const } : {}), sentAt, stageAt, due: e.due ?? (reminds(e) ? e.remind!.day : e.backOn!), days: daysBetween(sentAt, nowMs), stageDays: metDays(e, today) ?? daysBetween(stageAt, nowMs), follow: e.follow, ...(e.stage === "replied" ? { waits: waitsOnMember(e, e.lastOut) } : {}), ...(own ? { more: { ...moreFacts({ ...e, ...own.days(e.companyId) }, own.today, own.min), ...(newHere(e) ? { fresh: true } : {}) } } : {}), ...(reminds(e) ? { remind: { text: e.remind!.text ?? null } } : {}), ...(back(e) ? { back: true as const } : {}) };
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.sentAt.localeCompare(b.sentAt));
}
/** Days since they last met, when a call logged there says so later than the day the deal came to Meeting (RN_PIPE2). Null: the stage's own day is the one. */
function metDays(e: PipelineEntry, today: string): number | null {
  if (e.stage !== "meeting") return null;
  const day = (e.calls ?? []).filter((c) => c.how !== "nocall").map(callDay).sort().pop();
  return day && day <= today && day > (e.dates.meeting ?? "").slice(0, 10) ? daysFrom(day, today) : null;
}
/** An entry at Sent that would go quiet now (read without changing it). Never one with a reminder set (RN_PIPE2). */
const quietBy = (e: Pick<PipelineEntry, "follow" | "due" | "lastOut"> & Partial<Pick<PipelineEntry, "remind">>, nowMs: number, today: string) => !(pipe2On() && e.remind) && ((e.follow >= QUIET_AFTER_FOLLOW_UPS && !!e.due && e.due <= today) || (nowMs - Date.parse(e.lastOut)) / DAY >= QUIET_DAYS);

const firstOf = (name: string) => firstOrFormer(name, name);
/** "the CEO" from "CEO". */
const theRole = (role: string) => (/^(the|a|an)\s/i.test(role) ? role : `the ${role}`);
/**
 * Who it went to, in words. `names`: "all" (the member's own screens), or "merlin" (a name from
 * Merlin's own records, never one from the member's Google account: the connector, and anything
 * that leaves the app, but Merlin's scheduled emails to the member alone).
 */
export function whoWords(to: PipelineTo, channel: Channel, names: "all" | "merlin" = "all"): string {
  // Someone from the member's Google account: no name or title in the connector, Slack, webhooks or logs.
  if (names === "merlin" && to.google) return "the person you know there";
  const nameOk = !!to.name && (names === "all" || !to.google);
  // Someone who left Merlin has no name: the words read inside a sentence.
  if (nameOk) return isFormerName(to.name) ? "a former member" : firstOf(to.name!);
  if (to.role) return theRole(to.role);
  if (channel === "intro") return "your intro";
  return to.google ? "the person you know there" : "them";
}

const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
/** The days of the last and next meeting there, as moreFacts reads them. */
export const meetDays = (sig: Pick<CompanySignals, "nextDay" | "metDay"> | undefined): { booked?: string; met?: string } => ({ ...(sig?.nextDay ? { booked: sig.nextDay } : {}), ...(sig?.metDay ? { met: sig.metDay } : {}) });

/**
 * A follow-up in words: "Follow up with the CEO at Larkfield Robotics" and "Sent 3 days ago by
 * email." `company`: its name as the member may see it, else null ("a company in your pipeline").
 */
export function followUpWords(f: Pick<FollowUpItem, "stage" | "channel" | "to" | "days" | "stageDays" | "follow" | "ask" | "waits" | "more" | "remind" | "back" | "other"> & { /** The deal's own proposal or contract, when the reader has it. */ paper?: NextFacts["paper"] }, company: string | null, names: "all" | "merlin" = "all"): { title: string; line: string } {
  // The member's own words come first, and stay on their own screens and in their own emails.
  if (f.remind && (f.remind.text || f.stage === "reach" || f.stage === "won")) return { title: `Your reminder about ${company ?? "a company in your pipeline"}`, line: names === "all" && f.remind.text ? `${f.remind.text}${/[.!?]$/.test(f.remind.text) ? "" : "."}` : "You asked to be reminded." };
  if (f.back) return { title: `Check back with ${company ?? "a company in your pipeline"}`, line: "The day to check back is here." };
  const who = f.other ? "them" : whoWords(f.to, f.channel, names);
  const followed = f.follow ? ` You followed up ${f.follow === 1 ? "once" : `${f.follow} times`}.` : "";
  // Outside the member's own screens only a fellow member is named.
  const asked = who === "them" || who === "your intro" || (names === "merlin" && !f.to.memberId) ? "the person you asked" : who;
  // The deal's one next step, as every page says it (lib/dealNext.ts). Nobody known by name or role: "Follow up at nTop", never "Follow up with them at nTop".
  const facts: NextFacts = { ...f.more, stage: f.stage, who: who === "them" ? null : who, waits: f.waits !== false, paper: f.paper ?? null, sends: sendsNow(), intro: f.ask ? { by: asked, state: !f.ask.repliedAt ? "asked" : f.ask.back ? "back" : "answered" } : null };
  const title = nextAt(facts, company ?? "a company in your pipeline");
  switch (dealNext(facts).key) {
    case "answer":
      return { title, line: `You asked for an intro ${ago(f.days)}.` };
    case "nudge":
      return { title, line: `You asked ${ago(f.days)}.${followed}` };
    case "sign":
      return { title, line: "They signed it already." };
    case "call":
      return { title, line: "Your call is on this day." };
    case "log":
      return { title, line: `The call was ${f.more?.call?.when ?? "lately"}.` };
    case "signed":
      return { title, line: "They said yes but nothing is signed yet." };
    case "moved":
      return { title, line: (f.more?.slipped?.times ?? 0) >= 2 ? `The start month has moved ${f.more!.slipped!.times} times.` : "The month work was to start has passed." };
    case "again":
      return { title, line: f.more?.how === "nocall" ? "The last call didn't happen." : "You said you would talk again." };
    default:
      return { title, line: f.stage === "replied" ? `They replied ${ago(f.stageDays)}.` : f.stage === "meeting" ? `You met ${ago(f.stageDays)}.` : f.stage === "proposal" ? `Sent ${ago(f.stageDays)}.${followed}` : `Sent ${ago(f.days)} ${CHANNEL_HOW[f.channel]}.${followed}` };
  }
}

/**
 * The next step on an entry, in a few words ("Follow up Nov 24", "Book a meeting", "Add it as your seat"), or null when there
 * is none: the one step every page says (lib/dealNext.ts), with its day and nobody named (the connector reads it too).
 */
export function nextStep(e: Pick<PipelineEntry, "stage" | "due" | "seatId"> & Partial<Pick<PipelineEntry, "route">>, nowMs: number, ask?: (Pick<IntroRecord, "repliedAt"> & { back?: boolean }) | null, paper: NextFacts["paper"] = null, /** RN_PIPE2 (lib/dealNext.ts moreFacts). */ more: Partial<NextFacts> = {}, /** The member's own day. */ today = dayOf(nowMs)): string | null {
  const n = dealNext({ ...more, stage: e.stage, route: !!e.route, seat: !!e.seatId, waits: true, paper, sends: sendsNow(), intro: ask ? { by: "them", state: !ask.repliedAt ? "asked" : ask.back ? "back" : "answered" } : null });
  const when = !e.due ? "" : e.due < today ? ", overdue" : e.due === today ? " today" : ` ${shortDay(e.due)}`;
  if (n.key === "nudge") return e.due && e.due > today ? `${n.plain}${when}` : n.plain;
  if (n.key === "follow") return when ? `${n.plain}${when}` : e.stage === "sent" ? "Wait to hear back" : n.plain;
  if (n.key === "check") return when ? `${n.plain}${when}` : "Hear back";
  return n.plain;
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Nov 24" from "2026-11-24". */
export function shortDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  return m ? `${SHORT[Number(m[2]) - 1]} ${Number(m[3])}` : day;
}
/** "Detected from your Gmail on Nov 21", "From your calendar on Nov 21", "You marked it on Nov 21". */
export function viaLine(via: Via | undefined, at: string | undefined, /** The member's own time zone (lib/table.ts zoneOf). */ tz = "UTC"): string | null {
  if (!via || !at) return null;
  return `${VIA_WORDS[via]} ${via === "auto" ? "" : "on "}${shortDay(dayAt(at, tz))}`.replace(/\s+/g, " ").trim();
}

/* ---------- the admin's numbers ---------- */

export interface OutcomeStats {
  /** Members with at least one entry. */
  members: number;
  entries: number;
  byStage: Record<Stage, number>;
  /** Entries that reached each stage (reached: the stage happened, not only a later one). */
  reached: Record<"sent" | "replied" | "meeting" | "proposal" | "won", number>;
  /** Shares from 0 to 1, or null with nothing to divide by. */
  conversion: { sentToReplied: number | null; repliedToMeeting: number | null; meetingToWon: number | null; sentToWon: number | null };
  won: number;
  wonThroughMerlin: number;
  /** Won from a signed proposal (the proposal builder moved it to Won: its via is "proposal"). */
  wonFromProposal: number;
  /** The month's value of every Won deal with terms, and of those through Merlin (dollars), each with how many members it is made of. */
  monthlyValue: number;
  monthlyValueThroughMerlin: number;
  monthlyMembers: number;
  monthlyMembersThroughMerlin: number;
  /** Won deals that became a seat. */
  wonSeats: number;
  followUpsDue: number;
  /** Stages reached, by what Merlin detected them from. */
  detected: Record<Exclude<Via, "page">, number> & { page?: number };
  intros: { asked: number; made: number; declined: number; won: number };
  /** Peers (lib/peers.ts): leads passed between members, taken into the peer's pipeline, and won there; teams and circles. Counts only. */
  leads: { passed: number; taken: number; won: number };
  teams: { formed: number; active: number };
  circles: { n: number; members: number; posts: number };
}

const share = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);

/**
 * Every member's pipeline in counts and sums only, for the admin: entries by stage, how many went
 * Sent to Replied to Meeting to Won, Won through Merlin, the month's value of Won, and what the
 * stages were detected from. Never a name, a company, a note or anything that says whose.
 */
export function outcomeStats(state: { pipeline?: Record<string, PipelineLog>; peers?: PeersCounted }, nowMs: number = Date.now()): OutcomeStats {
  const byStage = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  // page is there only once a public page brought someone: with those off, the answer is as it was.
  const detected: OutcomeStats["detected"] = { note: 0, message: 0, gmail: 0, calendar: 0, proposal: 0, seat: 0, auto: 0, you: 0, peer: 0 };
  const reachedN = { sent: 0, replied: 0, meeting: 0, proposal: 0, won: 0 };
  // Each share counts the entries that reached both of its stages, so a deal that skipped one never counts as converted through it.
  const both = { sentReplied: 0, repliedMeeting: 0, meetingWon: 0, sentWon: 0 };
  let members = 0;
  let entries = 0;
  let wonThroughMerlin = 0;
  let wonFromProposal = 0;
  let monthly = 0;
  let monthlyMerlin = 0;
  let monthlyMembers = 0;
  let monthlyMembersMerlin = 0;
  let wonSeats = 0;
  let due = 0;
  const intros = { asked: 0, made: 0, declined: 0, won: 0 };
  let leadsWon = 0;
  const today = dayOf(nowMs);
  for (const log of Object.values(state.pipeline ?? {})) {
    if (!log) continue;
    if (log.entries?.length) members++;
    const [before, beforeMerlin] = [monthly, monthlyMerlin];
    const wonIntro = new Set<string>();
    for (const e of log.entries ?? []) {
      entries++;
      byStage[e.stage]++;
      const r = Object.fromEntries(LINE.map((s) => [s, reached(e, s)])) as Record<(typeof LINE)[number], boolean>;
      for (const s of ["sent", "replied", "meeting", "proposal", "won"] as const) if (r[s]) reachedN[s]++;
      if (r.sent && r.replied) both.sentReplied++;
      if (r.replied && r.meeting) both.repliedMeeting++;
      if (r.meeting && r.won) both.meetingWon++;
      if (r.sent && r.won) both.sentWon++;
      for (const v of Object.values(e.via ?? {})) if (v) detected[v] = (detected[v] ?? 0) + 1;
      if (isOpen(e.stage) && e.due && e.due <= today) due++;
      if (e.stage === "won") {
        const v = monthlyValue(e.won);
        monthly += v;
        if (e.won ? e.won.merlin : merlinByDefault(e)) wonThroughMerlin++, (monthlyMerlin += v);
        if (e.seatId) wonSeats++;
        if (e.via?.won === "proposal") wonFromProposal++;
        if (e.introId) wonIntro.add(e.introId);
      }
    }
    if (monthly > before) monthlyMembers++;
    if (monthlyMerlin > beforeMerlin) monthlyMembersMerlin++;
    for (const i of log.intros ?? []) {
      intros[i.status]++;
      if (wonIntro.has(i.id)) intros.won++;
    }
    for (const e of log.entries ?? []) if (e.stage === "won" && e.lead) leadsWon++;
  }
  const passes = state.peers?.passes ?? [];
  const teams = state.peers?.teams ?? [];
  const circles = state.peers?.circles ?? [];
  return {
    members,
    entries,
    byStage,
    reached: reachedN,
    conversion: {
      sentToReplied: share(both.sentReplied, reachedN.sent),
      repliedToMeeting: share(both.repliedMeeting, reachedN.replied),
      meetingToWon: share(both.meetingWon, reachedN.meeting),
      sentToWon: share(both.sentWon, reachedN.sent),
    },
    won: byStage.won,
    wonThroughMerlin,
    wonFromProposal,
    monthlyValue: monthly,
    monthlyValueThroughMerlin: monthlyMerlin,
    monthlyMembers,
    monthlyMembersThroughMerlin: monthlyMembersMerlin,
    wonSeats,
    followUpsDue: due,
    detected,
    intros,
    leads: { passed: passes.length, taken: passes.filter((p) => p.status === "taken").length, won: leadsWon },
    teams: { formed: teams.filter((t) => t.status === "active" || t.status === "ended").length, active: teams.filter((t) => t.status === "active").length },
    circles: { n: circles.filter((c) => c.members.length).length, members: circles.reduce((n, c) => n + c.members.length, 0), posts: circles.reduce((n, c) => n + c.posts.length, 0) },
  };
}

/** What outcomeStats reads of State.peers (lib/peersCore.ts PeersState): statuses and sizes, never a name, a company or a word written. */
export interface PeersCounted {
  passes?: { status: string }[];
  teams?: { status: string }[];
  circles?: { members: unknown[]; posts: unknown[] }[];
}

/* ---------- what the app and the connector are sent ---------- */

/** One entry as its member sees it (GET ?pipeline=1). Public ids only. */
/** The deal's next move as one string: its stage and due day. A late reminder hidden on it stays hidden until this changes. */
export const lateSig = (e: Pick<PipelineEntry, "stage" | "due">) => `${e.stage}|${e.due ?? ""}`;
/** The member hid this deal's late reminder, and its next move is still the one they hid. */
export const lateHidden = (e: Pick<PipelineEntry, "stage" | "due" | "lateOff">) => !!e.lateOff && e.lateOff === lateSig(e);
/**
 * "Done" on a late next move that isn't a reply question (Home's Late card): the move it names, done. Book a meeting
 * moves it to Meeting, a proposal or contract to send moves it to Proposal, and a follow-up or a check-in counts as
 * followed up (a new due day). Returns the words said, or null when the deal has no move to do.
 */
export function doneMove(e: PipelineEntry, nowMs: number): string | null {
  if (!isOpen(e.stage)) return null;
  if (e.stage === "replied") return moveEntry(e, "meeting", nowMs) ? "Moved to Meeting." : null;
  if (e.stage === "meeting") return moveEntry(e, "proposal", nowMs) ? "Moved to Proposal." : null;
  if (e.stage === "sent" || e.stage === "proposal" || (e.stage === "reach" && !!e.due)) {
    followedUp(e, "note", nowMs, nowMs);
    return `Merlin nudges you again on ${shortDay(e.due ?? dayOf(nowMs))}.`;
  }
  return null;
}
export interface PipelineRec {
  id: string;
  /** The company's public id. */
  company: string;
  /** Its name as the member sees it, or null while it is locked for them. */
  name: string | null;
  stage: Stage;
  channel: Channel;
  to: { label: string; name: string | null; role: string | null; google: boolean; /** Nothing was ever sent to them (newHere). */ fresh?: true };
  source: Source;
  /** The Won prompt's "Did this come through Merlin?" starts checked. */
  merlinDefault: boolean;
  dates: Partial<Record<Stage, string>>;
  via: Partial<Record<Stage, Via>>;
  /** "Detected from your Gmail on Nov 21": how the current stage was seen. */
  how: string | null;
  due: string | null;
  follow: number;
  /** At Replied: they wrote last, and the member has not written back since (lib/dealNext.ts waitsOnMember). */
  waits?: boolean;
  next: string | null;
  /** One-tap corrections that make sense now. */
  fix: ("notReply" | "notMeeting" | "notWon" | "lost" | "notnow" | "reopen" | "remove")[];
  /** No reply seen and none could be (no Gmail, not on Merlin): the card asks "Did they reply by email?" with Replied and Meeting (askReply). */
  ask?: boolean;
  /** RN_PIPE2: that question is a "They replied" beside the step, so the step itself is said plainly (lib/dealNext.ts). */
  askTap?: true;
  /** The member hid this deal's late reminder on Home (lateHidden): it stays off the Late card until the next move changes. */
  lateOff?: true;
  /** The reply came from someone else there, or Merlin can't say from whom (lib/paths/wrote.ts otherWrote): no page puts it down to the one written to. */
  other?: true;
  notes: PipelineNote[];
  log: PipelineNote[];
  won?: WonTerms & { monthly: number };
  /** The member's seat it became (public id). */
  seat?: string;
  /** The intro it came through: who made it, and its status. */
  intro?: { id: string; by: string; status: IntroStatus; /** The introducer is a fellow member (named outside the member's own screens too). */ member?: boolean; /** When they were asked, when they wrote back on Merlin, and the conversation. */ askedAt?: string; repliedAt?: string; /** The member wrote back to them since. */ back?: true; conversation?: string; /** They made it, and the member hasn't written since. */ yes?: true };
  /** A company a peer referred: who referred it ("Referred to you by Ana"). */
  lead?: { id: string; by: string };
  /** A team at this company (lib/peers.ts): "Teamed with Ana". */
  team?: { id: string; with: string };
  /** The member went with a route in here (Your way in): the card draws the route line (app/post/network/Ways.tsx RouteLine). */
  route?: boolean;
  /** What the member typed it is worth a month (dollars), or null: no value yet. */
  value: number | null;
  /** The seat they pitch there, in their words, or null. */
  pitch: string | null;
  /** What it counts in the totals a month: a Won deal's terms, else the value typed, else 0 (dealMonthly). */
  monthly: number;
  /** A Won engagement whose term is over (wonActive): left out of every money total. */
  ended?: boolean;
  /** The member's own proposal or contract at this company, the one most in play (lib/pipelineActions.ts papersFor). */
  paper?: PaperRec;
  /* The new Pipeline (RN_PIPE2): only while it is on, and only what the deal has. The stored deal's own names (PipelineEntry). */
  once?: number;
  start?: string;
  months?: number;
  /** What happens after those months. Absent: not asked yet. */
  then?: AfterTerm;
  more?: DealMore;
  moved?: number;
  onTrack?: string;
  saidYes?: string;
  lostWhy?: LostWhy;
  backOn?: string;
  never?: true;
  remind?: DealRemind;
  meet?: DealMeet;
  /** The next meeting there on the member's calendar, and the last one (days). */
  booked?: string;
  met?: string;
  people?: DealPerson[];
  /** `to` decides. */
  decides?: true;
  calls?: DealCall[];
  did?: string;
  /** The tap Undo would take back (undoAtOf). */
  undoAt?: string;
  /** When the member last wrote (ISO), and the deal as an "Already did it" on it is checked against (didSig). */
  lastOut?: string;
  sig?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * The member's proposal or contract at a deal's company, as their own pipeline shows it: where it
 * stands in a few words and what happened to it, newest first. From their own proposals and
 * documents only; the client's name is the one the member typed as the signer.
 */
export interface PaperRec {
  kind: "proposal" | "contract";
  id: string;
  title: string;
  /** "Draft", "Sent", "Opened 3 times", "Signed by Dana. You sign next", "Signed by both", "Declined", "Link ended". */
  state: string;
  /** live: out with the client; you: waiting on the member; done: signed; closed: declined, void or ended; draft. */
  tone: "draft" | "live" | "you" | "done" | "closed";
  /** What happened, newest first (at most 8). */
  log: PipelineNote[];
  /** The events themselves, for Home's next moves (lib/dealMoves.ts): when it went to the client, when they last opened it and how often, and when the client's signature came (ISO). Null or 0 when it didn't happen. */
  sentAt?: string | null;
  openedAt?: string | null;
  opens?: number;
  signedAt?: string | null;
}

/** One intro as a member sees it: one they asked for ("asked"), or one another member asked of them ("of-you"). */
export interface IntroRec {
  id: string;
  side: "asked" | "of-you";
  /** The company's public id and name as this member sees it (null: none named, or locked). */
  company: string | null;
  name: string | null;
  /** Who introduces (side asked), or who asked (side of-you). */
  who: string;
  /** The introducer is a member, so either side can mark it. */
  member: boolean;
  status: IntroStatus;
  askedAt: string;
  madeAt?: string;
  /** The introducer marked it made themselves (side asked only). */
  byThem?: true;
  declinedAt?: string;
  conversation?: string;
  /** The day Merlin reminds the member to nudge them, while the ask waits at Target (side asked). */
  nudge?: string;
  /** When the introducer wrote back on Merlin, and whether the member has written back to them since. */
  repliedAt?: string;
  back?: true;
  /** The deal it led to was won. */
  won?: boolean;
  /** The asker's pipeline entry (side asked only). */
  entry?: string;
}

export interface FollowUpRec {
  id: string;
  company: string;
  name: string | null;
  stage: Stage;
  channel: Channel;
  who: string;
  title: string;
  line: string;
  sentAt: string;
  due: string;
  days: number;
  follow: number;
}

export interface PipelineView {
  entries: PipelineRec[];
  due: FollowUpRec[];
  intros: IntroRec[];
  counts: Record<Stage, number>;
  /** The month's value of Won deals with terms still going (dollars): an ended engagement counts nothing (wonActive). */
  wonMonthly: number;
  /** The month's value of open deals with a value typed (dollars), and how many open deals have one. */
  openMonthly: number;
  valued: number;
  /**
   * What Merlin can see by itself for this member: their calendar, their Gmail, and whether Gmail is offered to them.
   * `gmailPro`: Free with Gmail connected or offered: Gmail moves deals on Pro and the trial only (GMAIL_PRO_LINE).
   */
  sees: { calendar: boolean; gmail: boolean; gmailOffered: boolean; google: boolean; gmailPro?: true };
  /** The member's own day, for "overdue" and "today". */
  today: string;
  /** The new Pipeline is on (RN_PIPE2): the page draws its Today, Board and deal pages. */
  pipe2?: true;
  /** Its Money tab is on too (moneyOn). */
  money?: true;
  /** Both in the look of Dec 28, 2026 (biOn). */
  bi?: true;
  /** RN_PIPE_START: what the member has not begun yet (lib/pipeStart.ts). Left out while it is off for them. */
  start?: StartView;
}

export const emptyPipelineView = (nowMs = Date.now()): PipelineView => ({
  entries: [],
  due: [],
  intros: [],
  counts: Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>,
  wonMonthly: 0,
  openMonthly: 0,
  valued: 0,
  sees: { calendar: false, gmail: false, gmailOffered: false, google: false },
  today: dayOf(nowMs),
});
