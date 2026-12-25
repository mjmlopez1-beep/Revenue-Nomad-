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
import { localDay } from "./localDay";
import { firstReplyOn } from "./firstReplyWords";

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
export type Via = "note" | "message" | "gmail" | "calendar" | "proposal" | "seat" | "auto" | "you" | "peer";
export const VIA_WORDS: Record<Via, string> = {
  peer: "Referred to you by a peer",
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
export const PIPELINE_LIMITS = { entries: 500, notes: 50, noteChars: 1000, log: 100, intros: 300 } as const;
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
}

export interface PipelineNote {
  at: string;
  text: string;
  /** A follow-up the member said went out themselves: to the company, or to whoever they asked for an introduction ("nudge"). */
  by?: "you" | "nudge";
}

/** A Won deal's terms, as the member gave them (optional, for Add it as your seat). `rate` is dollars an hour or a month. */
export interface WonTerms {
  pricing: "hourly" | "monthly";
  rate: number;
  hours: number | null;
  /** YYYY-MM. */
  start: string | null;
  /** Expected length in months. */
  months: number | null;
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
  /** The member's seat it became (internal id): the seat is confirmed by this win. */
  seatId?: string;
  /** The intro (IntroRecord.id) this deal came through. */
  introId?: string;
  /** A lead a peer passed (lib/peers.ts LeadPass): its id and the member who passed it. A win here is counted for them too. */
  lead?: { passId: string; by: string };
  /** The member went with a route in (lib/paths/plan.ts, Your way in): when. The plan itself is State.routes. */
  route?: { at: string };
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
  createdAt: string;
  updatedAt: string;
}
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
  for (const [k, at] of Object.entries(off)) if (!(nowMs - Date.parse(at) < ROW_OFF_KEEP_DAYS * 86_400_000)) delete off[k];
  if (undo) delete off[key];
  else off[key] = new Date(nowMs).toISOString();
}

/**
 * Today's picks the member added to their targets (Home's "Add to targets", source "crystal"): public or internal ids are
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
  // The oldest closed entries make room past the limit.
  if (log.entries.length > PIPELINE_LIMITS.entries) {
    const closed = log.entries.filter((e) => !isOpen(e.stage) && e.stage !== "won").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const c of closed.slice(0, log.entries.length - PIPELINE_LIMITS.entries)) log.entries.splice(log.entries.indexOf(c), 1);
  }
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
  if (log.entries.length > PIPELINE_LIMITS.entries) {
    const closed = log.entries.filter((e) => !isOpen(e.stage) && e.stage !== "won").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const c of closed.slice(0, log.entries.length - PIPELINE_LIMITS.entries)) log.entries.splice(log.entries.indexOf(c), 1);
  }
  return { entry, created: true };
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
  if (log.entries.length > PIPELINE_LIMITS.entries) {
    const closed = log.entries.filter((e) => !isOpen(e.stage) && e.stage !== "won").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const c of closed.slice(0, log.entries.length - PIPELINE_LIMITS.entries)) log.entries.splice(log.entries.indexOf(c), 1);
  }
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
export function addEntry(log: PipelineLog, o: { id: string; companyId: string; nowMs: number; source?: Source }): { entry: PipelineEntry; created: boolean } {
  const had = log.entries.find((e) => e.companyId === o.companyId && (isOpen(e.stage) || e.stage === "quiet"));
  if (had) return { entry: had, created: false };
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
  if (log.entries.length > PIPELINE_LIMITS.entries) {
    const closed = log.entries.filter((e) => !isOpen(e.stage) && e.stage !== "won").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const c of closed.slice(0, log.entries.length - PIPELINE_LIMITS.entries)) log.entries.splice(log.entries.indexOf(c), 1);
  }
  return { entry, created: true };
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
  e.stage = stage;
  if (!e.dates[stage] || back) e.dates[stage] = iso(atMs);
  e.via[stage] = via;
  e.due = nextDue(stage, Math.max(atMs, nowMs - 365 * DAY));
  if (stage !== "won") delete e.won;
  logLine(e, `${LOG_WORDS[stage]}${via === "you" || via === "auto" ? "" : ` (${VIA_WORDS[via].replace(/^(From|Detected from) /, "").replace(/^your /, "your ")})`}`, nowMs);
}

/** A follow-up went out: counted, logged, and the next one is due 3 business days on. */
export function followedUp(e: PipelineEntry, via: Via, atMs: number, nowMs: number, by?: PipelineNote["by"]) {
  e.follow++;
  e.lastOut = iso(atMs);
  // At Target the only thing to follow up is an intro ask: the next nudge is as far on as any other.
  e.due = e.stage === "reach" ? addBusinessDays(atMs, FOLLOW_UP_BUSINESS_DAYS) : nextDue(e.stage, atMs);
  logLine(e, `Followed up${via === "gmail" ? " (your Gmail)" : ""}`, nowMs, firstReplyOn() ? by : undefined);
}

/** Snooze the follow-up: `days` calendar days on from the later of today and its due day. */
export function snoozeFollowUp(e: PipelineEntry, days: number, nowMs: number) {
  const today = dayOf(nowMs);
  const from = e.due && e.due > today ? e.due : today;
  e.due = addDays(from, Math.max(1, Math.min(60, Math.floor(days))));
  logLine(e, `Follow-up moved to ${shortDay(e.due)}`, nowMs);
}

export function addNote(e: PipelineEntry, text: string, nowMs: number): boolean {
  const t = cleanNote(text);
  if (!t) return false;
  e.notes.push({ at: iso(nowMs), text: t });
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
  e.stage = back;
  e.due = nextDue(back, nowMs);
  // Silence counts from now.
  e.lastOut = iso(nowMs);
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
 * `key`: the question's own (wait, talk). `seen`: planSeen when the card was drawn. False when the deal has moved on
 * since, or the answer doesn't fit it: nothing changes.
 */
export function planTap(log: PipelineLog, e: PipelineEntry, o: { do: PlanDo; seen: string; key?: string; /** The follow-up day the card had: "later" said twice puts it off once. */ due?: string | null; sig?: CompanySignals }, nowMs: number): boolean {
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
    if ((done = isOpen(e.stage))) snoozeFollowUp(e, SNOOZE_FOLLOW_UP_DAYS, nowMs);
  } else if (!intro) done = false;
  else {
    markIntro(intro, o.do === "made" ? "made" : "declined", "asker", nowMs);
    introAnswered(e, intro.status, nowMs);
  }
  if (!done) return false;
  keepUndo(e, was, nowMs, { ...(intro && askWas !== JSON.stringify(intro) ? { intro: askWas, introTo: JSON.stringify(outcome(intro)) } : {}), ...(asks ? { off: o.key } : {}) });
  return true;
}
/** Put off minutes ago and still as that tap left it (a page that doesn't say the day its card had). */
function putOff(e: PipelineEntry, nowMs: number): boolean {
  const u = e.markUndo;
  if (!u?.prev || !u.post || nowMs - Date.parse(undoAtOf(u)) > MARK_UNDO_MS) return false;
  const [was, left] = [JSON.parse(u.prev), JSON.parse(u.post)] as [Partial<PipelineEntry>, Partial<PipelineEntry>];
  return "due" in left && left.due === e.due && was.due !== e.due && Object.keys({ ...was, ...left }).every((k) => k === "due" || k === "log");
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
export function keepUndo(e: PipelineEntry, was: string, nowMs: number, beside: Pick<NonNullable<PipelineEntry["markUndo"]>, "introId" | "intro" | "introTo" | "off" | "opened"> = {}): void {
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
  if (Object.keys(prev).length || Object.keys(post).length || Object.keys(beside).length) e.markUndo = { ...tapAt(nowMs), prev: JSON.stringify(prev), post: JSON.stringify(post), ...beside };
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
/** The member wrote on a deal since their tap made it: it is never taken out from under them. */
const typedOn = (e: PipelineEntry): boolean => !!(e.notes.length || e.value || e.pitch);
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

/** A Won entry's terms from what the member sent, or a problem in words. */
export function cleanWon(raw: unknown, nowMs: number): { terms?: Omit<WonTerms, "at">; error?: string } {
  const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pricing = x.pricing === "hourly" ? "hourly" : x.pricing === "monthly" ? "monthly" : null;
  if (!pricing) return { error: "Pick hourly or monthly." };
  const rate = Number(String(x.rate ?? "").replace(/[$,\s]/g, "").replace(/k$/i, "000"));
  if (!Number.isFinite(rate) || rate <= 0) return { error: pricing === "hourly" ? "Add the rate an hour, like 175." : "Add the rate a month, like 9000." };
  if (pricing === "hourly" ? rate > 5000 : rate > 500_000) return { error: "That rate looks too high. Check it and try again." };
  const hoursRaw = x.hours === undefined || x.hours === null || x.hours === "" ? null : Number(x.hours);
  if (hoursRaw !== null && (!Number.isFinite(hoursRaw) || hoursRaw <= 0 || hoursRaw > 80)) return { error: "Hours a week is a number from 1 to 80." };
  if (pricing === "hourly" && hoursRaw === null) return { error: "Add the hours a week, so the month's value adds up." };
  const start = x.start === undefined || x.start === null || x.start === "" ? null : String(x.start);
  if (start !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return { error: "Pick the start month." };
  if (start !== null && (Number(start.slice(0, 4)) < 2000 || start > dayOf(nowMs + 3 * 366 * DAY).slice(0, 7))) return { error: "Pick a start month within the next three years." };
  const monthsRaw = x.months === undefined || x.months === null || x.months === "" ? null : Number(x.months);
  if (monthsRaw !== null && (!Number.isFinite(monthsRaw) || monthsRaw <= 0 || monthsRaw > 60)) return { error: "Expected length is a number of months, from 1 to 60." };
  return { terms: { pricing, rate: Math.round(rate), hours: hoursRaw === null ? null : Math.round(hoursRaw * 10) / 10, start, months: monthsRaw === null ? null : Math.round(monthsRaw), merlin: x.merlin === true } };
}

/** A month's worth of a Won deal: the monthly rate, or the hourly rate times the hours a week, 52 weeks over 12 months. */
/**
 * A won engagement still going at `nowMs` (owner, Dec 15, 2026): its start month plus its months, from the Won terms.
 * No length typed: ongoing. No start: the month the terms were entered. No terms: still counted as going (nothing says
 * it ended). Money totals count only these, never an ended engagement.
 */
export function wonActive(w: Pick<WonTerms, "start" | "months" | "at"> | undefined | null, nowMs: number): boolean {
  if (!w || !w.months || w.months <= 0) return true;
  const m = /^(\d{4})-(\d{2})/.exec(w.start ?? w.at ?? "");
  if (!m) return true;
  const startIdx = Number(m[1]) * 12 + Number(m[2]) - 1;
  const now = new Date(nowMs);
  return now.getUTCFullYear() * 12 + now.getUTCMonth() < startIdx + w.months;
}

export function monthlyValue(w: Pick<WonTerms, "pricing" | "rate" | "hours"> | undefined | null): number {
  if (!w) return 0;
  if (w.pricing === "monthly") return Math.round(w.rate);
  return Math.round((w.rate * (w.hours ?? 0) * 52) / 12);
}
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** "$175/hr, 15 hrs a week" or "$9,000/mo". */
export const rateWords = (w: Pick<WonTerms, "pricing" | "rate" | "hours">) =>
  w.pricing === "hourly" ? `${money(w.rate)}/hr${w.hours ? `, ${w.hours} hrs a week` : ""}` : `${money(w.rate)}/mo`;
/** "$9,750 a month". */
export const monthWords = (n: number) => `${money(n)} a month`;

/** Through Merlin by default: the Won prompt's checkbox starts this way. */
export const merlinByDefault = (e: Pick<PipelineEntry, "source" | "introId" | "lead">) => MERLIN_SOURCES.includes(e.source) || !!e.introId || !!e.lead;

/**
 * "Add it as your seat": the add-seat form's answers from a Won entry, in the form's own words
 * (lib/tableFields.ts engagement fields). A start month still to come is left for the member: the
 * form takes months that have begun.
 */
export function wonSeatFields(w: Pick<WonTerms, "pricing" | "rate" | "hours" | "start">, fn: string | null, nowMs: number): Record<string, string> {
  const out: Record<string, string> = { type: "Fractional", status: "Active", end: "Ongoing" };
  if (fn && fn !== "Other") out.function = fn;
  if (w.start && w.start <= dayOf(nowMs).slice(0, 7)) out.start = w.start;
  out.pricing = w.pricing === "hourly" ? "Hourly" : "Monthly retainer";
  out.rate = w.pricing === "hourly" ? `$${w.rate}/hr` : w.rate >= 1000 && w.rate % 100 === 0 ? `$${w.rate / 1000}k/mo` : `$${w.rate}/mo`;
  if (w.hours) out.hours = String(w.hours);
  return out;
}

/* ---------- what a deal is worth, and the seat pitched ---------- */

/**
 * A deal's value from what the member sent: dollars a month ("9000", "$9,000", "9k"), or null to
 * take it off ("" or null). A problem in words otherwise. Never a guess: only what they typed.
 */
export function cleanValue(raw: unknown): { value?: DealValue | null; error?: string } {
  if (raw === null || raw === undefined || (typeof raw === "string" && !raw.trim())) return { value: null };
  const x = raw && typeof raw === "object" ? (raw as Record<string, unknown>).amount : raw;
  const n = Number(String(x ?? "").replace(/[$,\s]/g, "").replace(/a\s*month$|\/mo(nth)?$|per\s*month$/i, "").replace(/k$/i, "000"));
  if (!Number.isFinite(n) || n <= 0) return { error: "Type what it is worth a month in dollars, like 9000." };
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
      if (o.value) e.value = o.value;
      else delete e.value;
      logLine(e, now === null ? "Value taken off" : `Value: ${monthWords(now)}`, nowMs);
      changed = true;
    }
  }
  if (o.pitch !== undefined && (o.pitch ?? null) !== (e.pitch ?? null)) {
    if (o.pitch) e.pitch = o.pitch;
    else delete e.pitch;
    logLine(e, o.pitch ? `Seat pitched: ${o.pitch}` : "Seat pitched taken off", nowMs);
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
  o: { id: string; companyId: string; nowMs: number; stage?: MoveStage; value?: DealValue | null; pitch?: string | null },
): { entry: PipelineEntry; created: boolean; saved?: boolean } {
  const r = addEntry(log, { id: o.id, companyId: o.companyId, nowMs: o.nowMs, source: "record" });
  if (!r.created) return { ...r, saved: setDeal(r.entry, { value: r.entry.value ? undefined : (o.value ?? undefined), pitch: r.entry.pitch ? undefined : (o.pitch ?? undefined) }, o.nowMs) };
  r.entry.log[r.entry.log.length - 1].text = "Target: you added the deal";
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

/** The actions Add a deal and a deal's card send (lib/pipelineActions.ts takes them with the rest of "pipeline.*"). */
export type PipelineDealAction =
  /** Add a deal by hand at a company the member can see (its public id): its stage, value and the seat pitched. */
  | { type: "pipeline.deal"; companyId: string; stage?: MoveStage; value?: number | string | null; pitch?: string | null }
  /** Change what a deal is worth a month, or the seat pitched (null takes it off; left out keeps it). */
  | { type: "pipeline.value"; id: string; value?: number | string | null; pitch?: string | null }
  /** Undo the member's "Mark as sent" (a few minutes): the deal goes back as it was, or out when the tap created it. `at`: the tap this Undo is for (PipelineRec.undoAt). */
  | { type: "pipeline.unsent"; id: string; at?: string }
  /** Home's Follow up: hide a row that is not a deal's own next move, by its key (lib/dayTypes.ts), or bring it back. */
  | { type: "pipeline.hideRow"; key: string; undo?: boolean }
  /** Home's "Your first reply": one answer about a deal, as its card was drawn (planTap). Taken back with "pipeline.unsent". */
  | { type: "pipeline.plan"; id: string; do: PlanDo; seen: string; key?: string; due?: string | null }
  /** A note from "Your first reply" was opened in Gmail or copied (noteOpened); `no`: "Not yet", or its Undo. */
  | { type: "pipeline.opened"; companyId: string; to?: PipelineTo; channel?: Channel; intro?: boolean; route?: string; follow?: string; no?: boolean; seen?: string };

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
 * its follow-up is due or it would have gone quiet. The card offers Replied and Meeting.
 */
export function askReply(e: Pick<PipelineEntry, "stage" | "due" | "follow" | "lastOut" | "conversationId" | "channel">, gmail: boolean, nowMs: number): boolean {
  if (e.stage !== "sent" || hasInbound(e, gmail)) return false;
  return (!!e.due && e.due <= dayOf(nowMs)) || quietBy(e, nowMs);
}
/** The question, in words: by email, or on LinkedIn. */
export const askWords = (channel: Channel) => `No reply seen. Did they reply ${channel === "linkedin" ? "on LinkedIn" : "by email"}?`;

/**
 * Move one entry by what Merlin sees, forward only: an email out after the last send is a
 * follow-up; an email in, or a reply on Merlin, after Sent is Replied; a meeting after Sent (or one
 * booked ahead) is Meeting. Proposal, Won, Lost and Not now are never changed here. With nothing new
 * for QUIET_DAYS, or past the last follow-up, an entry at Sent goes quiet. Returns whether it changed.
 */
export function detectEntry(e: PipelineEntry, sig: CompanySignals | undefined, nowMs: number, o: { gmail?: boolean; /** An intro ask is open there: when it went, that the one asked answered, and whether they are the person Merlin sees email with at the company. */ asked?: { at: string; answered: boolean; there: boolean } } = {}): boolean {
  let changed = false;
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
      const next = !met && sig.nextDay && sig.nextDay >= dayOf(nowMs) && (!e.seen.next || sig.nextDay > e.seen.next) ? sig.nextDay : null;
      if (met || next) {
        if (met) e.seen.met = met;
        if (next) e.seen.next = next;
        // A meeting booked ahead counts from when Merlin saw it.
        moveTo(e, "meeting", "calendar", met ? Date.parse(`${met}T12:00:00Z`) : nowMs, nowMs);
        changed = true;
      }
    }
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
  if (e.stage === "sent" && hasInbound(e, o.gmail ?? true) && !o.asked?.answered) {
    const quietDays = (nowMs - Date.parse(e.lastOut)) / DAY;
    const pastLast = e.follow >= QUIET_AFTER_FOLLOW_UPS && !!e.due && e.due <= dayOf(nowMs);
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
    if (detectEntry(e, sig, nowMs, { gmail: x.gmail, asked: askedAt(openAsk(log, e), base) })) n++;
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
    if (e && (e.stage === "reach" || e.stage === "sent")) e.due = dayOf(nowMs);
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
      detectEntry(entry, sig, nowMs, { gmail: x.gmail });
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
  if (e && e.stage === "won") return e;
  if (!e || (!isOpen(e.stage) && e.stage !== "quiet" && kind === "proposal_sent")) {
    e = openEntry(log, { id: newId(), companyId, channel: "email", source: "proposal", via: "proposal", nowMs, atMs: when }).entry;
  }
  const stage: Stage = kind === "proposal_sent" ? "proposal" : kind === "signed" ? "won" : "lost";
  if (e.stage !== stage) moveTo(e, stage, "proposal", when, nowMs);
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
  const { entry, created } = addEntry(log, { id: o.entryId, companyId: o.companyId, nowMs: o.nowMs, source: o.source ?? "intro" });
  if (o.source && MERLIN_SOURCES.includes(o.source) && !MERLIN_SOURCES.includes(entry.source)) entry.source = o.source;
  intro.entryId = entry.id;
  // The message on Merlin that asked for the intro opened the deal at Sent (lib/messages.ts), and an answer to it moved it
  // to Replied: that was the fellow fractional's answer, not the company's, so the deal is at Sent, with nobody there written to.
  if (o.conversationId && entry.conversationId === o.conversationId && (entry.stage === "sent" || entry.stage === "replied") && entry.via[entry.stage] === "message" && entry.via.sent === "message") {
    delete entry.dates.replied;
    delete entry.via.replied;
    entry.stage = "sent";
    entry.to = {};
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
export function introAnswered(e: PipelineEntry, status: IntroStatus, nowMs: number): void {
  if (e.stage !== "sent" && e.stage !== "reach") return;
  const nobody = !e.to.name && !e.to.role;
  if (status === "made") {
    if (e.stage === "reach") moveTo(e, "sent", "note", nowMs, nowMs);
    if (nobody) e.channel = "intro";
    e.due = dayOf(nowMs);
    e.lastOut = iso(nowMs);
    logLine(e, "The intro was made", nowMs);
  } else if (status === "declined") {
    if (e.stage === "sent" && nobody) {
      delete e.dates.sent;
      delete e.via.sent;
      e.stage = "reach";
      e.dates.reach ??= iso(nowMs);
      e.via.reach ??= "you";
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
    // pipeline.followed logs a bare "Followed up"; one Gmail saw says "(your Gmail)".
    e.log.some((l) => l.text === "Followed up")
  );
}

const lower = (v: string | null | undefined) => String(v ?? "").trim().toLowerCase();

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
  type Who = { name?: string | null; role?: string | null; google?: boolean; memberId?: string; seatId?: string };
  /** Takes someone from Google off, in place: true when anything went. Who the member has from elsewhere too keeps the name, without Google's mark and the title that came with it. */
  const takeOff = (at: string | null, p: Who, gmailOpened = false): boolean => {
    const known = !!p.name && (o.names.has(lower(p.name)) || o.emails.has(lower(p.name)));
    if (!((o.google && p.google) || gmailOpened || (!p.memberId && !p.seatId && known))) return false;
    const stays = !!p.name && !!o.also?.has(alsoKey(at, p.name));
    if ((stays && !p.google) || (!p.name && !p.role && !p.google)) return false;
    if (!stays) delete p.name;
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
    takeOff(e.companyId, e.to, opened && (!!o.email || !!e.to.google));
    for (const st of Object.keys(e.via) as Stage[]) if ((o.gmail && e.via[st] === "gmail") || (o.calendar && e.via[st] === "calendar")) delete e.via[st];
    if (o.gmail) {
      delete e.seen.out;
      delete e.seen.in;
      if (e.source === "gmail") e.source = "record";
    }
    if (o.calendar) {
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
 */
export function pipelineHidden(log: PipelineLog | undefined, nowMs: number): Set<string> {
  const out = new Set<string>();
  for (const e of log?.entries ?? []) {
    if (isOpen(e.stage) || e.stage === "won" || NEVER_AGAIN_STAGES.includes(e.stage)) out.add(e.companyId);
    else if (nowMs - Date.parse(e.dates[e.stage] ?? e.updatedAt) < CLOSED_QUIET_DAYS * DAY) out.add(e.companyId);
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
  ask?: { at: string; repliedAt?: string };
  /** Someone else there answered (PipelineRec.other): nobody is named. */
  other?: true;
}

/**
 * The follow-ups due for a member at `nowMs`: open entries whose follow-up day is today or past,
 * the most overdue first. What Home shows above the moves and what the morning email can list.
 * `see`: what Merlin sees (as for detectAll), so the list is as of now even before the stored
 * entries are moved; without it the stored stages are read as they are. `other`: whether someone else
 * at the company answered (lib/paths/wrote.ts otherWrote). Nothing is written.
 */
export function dueFollowUps(state: { pipeline?: Record<string, PipelineLog> }, memberId: string, nowMs: number = Date.now(), see?: Omit<DetectInput, "newAt" | "newId">, other?: (e: PipelineEntry) => boolean): FollowUpItem[] {
  const stored = state.pipeline?.[memberId];
  if (!stored) return [];
  const log: PipelineLog = see ? (JSON.parse(JSON.stringify(stored)) as PipelineLog) : stored;
  if (see) detectAll(log, see, nowMs);
  const today = dayOf(nowMs);
  return log.entries
    .filter((e) => isOpen(e.stage) && !!e.due && e.due <= today && !(e.stage === "sent" && quietBy(e, nowMs) && !openAsk(log, e)?.repliedAt) && !lateHidden(e))
    .map((e) => {
      const sentAt = e.lastOut ?? e.dates.sent ?? e.createdAt;
      const stageAt = e.dates[e.stage] ?? sentAt;
      // Waiting on an intro: who to nudge is the person asked, not whoever the deal is for.
      const ask = openAsk(log, e);
      const to: PipelineTo = ask ? { ...(ask.introducer.name ? { name: ask.introducer.name } : {}), ...(ask.introducer.role ? { role: ask.introducer.role } : {}), ...(ask.introducer.google ? { google: true } : {}), ...(ask.introducer.memberId ? { memberId: ask.introducer.memberId } : {}) } : e.to;
      return { entryId: e.id, companyId: e.companyId, stage: e.stage, channel: e.channel, to, ...(ask ? { ask: { at: ask.askedAt, ...(ask.repliedAt ? { repliedAt: ask.repliedAt } : {}) } } : other?.(e) ? { other: true as const } : {}), sentAt, stageAt, due: e.due!, days: daysBetween(sentAt, nowMs), stageDays: daysBetween(stageAt, nowMs), follow: e.follow };
    })
    .sort((a, b) => a.due.localeCompare(b.due) || a.sentAt.localeCompare(b.sentAt));
}
/** An entry at Sent that would go quiet now (read without changing it). */
const quietBy = (e: Pick<PipelineEntry, "follow" | "due" | "lastOut">, nowMs: number) => (e.follow >= QUIET_AFTER_FOLLOW_UPS && !!e.due && e.due <= dayOf(nowMs)) || (nowMs - Date.parse(e.lastOut)) / DAY >= QUIET_DAYS;

const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;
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
  if (nameOk) return firstOf(to.name!);
  if (to.role) return theRole(to.role);
  if (channel === "intro") return "your intro";
  return to.google ? "the person you know there" : "them";
}

const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`);
/**
 * A follow-up in words: "Follow up with the CEO at Larkfield Robotics" and "Sent 3 days ago by
 * email." `company`: its name as the member may see it, else null ("a company in your pipeline").
 */
export function followUpWords(f: Pick<FollowUpItem, "stage" | "channel" | "to" | "days" | "stageDays" | "follow" | "ask" | "other">, company: string | null, names: "all" | "merlin" = "all"): { title: string; line: string } {
  const who = f.other ? "them" : whoWords(f.to, f.channel, names);
  const at = company ?? "a company in your pipeline";
  // Nobody known by name or role: "Follow up at nTop", never "Follow up with them at nTop".
  const withWho = who === "them" ? "" : ` with ${who}`;
  const followed = f.follow ? ` You followed up ${f.follow === 1 ? "once" : `${f.follow} times`}.` : "";
  if (f.ask) {
    // Outside the member's own screens only a fellow member is named.
    const asked = who === "them" || who === "your intro" || (names === "merlin" && !f.to.memberId) ? "the person you asked" : who;
    return f.ask.repliedAt ? { title: `Read what ${asked} wrote about ${at}`, line: `You asked for an intro ${ago(f.days)}. They wrote back.` } : { title: `Nudge ${asked} about your intro at ${at}`, line: `You asked ${ago(f.days)}.${followed}` };
  }
  switch (f.stage) {
    case "replied":
      return { title: `Book a meeting${withWho} at ${at}`, line: `They replied ${ago(f.stageDays)}.` };
    case "meeting":
      return { title: `Send ${at} a proposal`, line: `You met ${ago(f.stageDays)}.` };
    case "proposal":
      return { title: `Check in on your proposal to ${at}`, line: `Sent ${ago(f.stageDays)}.${followed}` };
    default:
      return { title: `Follow up${withWho} at ${at}`, line: `Sent ${ago(f.days)} ${CHANNEL_HOW[f.channel]}.${followed}` };
  }
}

/** The next step on an entry, in a few words ("Follow up Nov 24", "Book a meeting", "Add it as your seat"), or null when there is none. */
export function nextStep(e: Pick<PipelineEntry, "stage" | "due" | "seatId"> & Partial<Pick<PipelineEntry, "route">>, nowMs: number, ask?: Pick<IntroRecord, "repliedAt"> | null): string | null {
  // An intro asked for and not made yet (the words name nobody: the connector reads them too).
  if (ask && (e.stage === "sent" || e.stage === "reach")) return ask.repliedAt ? "Read what your introducer wrote" : e.due && e.due > dayOf(nowMs) ? `Nudge your introducer ${shortDay(e.due)}` : "Nudge your introducer";
  // A route chosen and not acted on yet (it waits at Target): its first step (the words name nobody, so the connector can read them too).
  if (e.route && e.stage === "reach") return "Take the first step of your route";
  const today = dayOf(nowMs);
  const when = e.due ? (e.due < today ? "overdue" : e.due === today ? "today" : shortDay(e.due)) : null;
  switch (e.stage) {
    case "reach":
      return "Write your note";
    case "sent":
      return when ? (when === "overdue" ? "Follow up, overdue" : `Follow up ${when}`) : "Wait to hear back";
    case "replied":
      return "Book a meeting";
    case "meeting":
      return "Send a proposal";
    case "proposal":
      return when ? (when === "overdue" ? "Check in, overdue" : `Check in ${when}`) : "Hear back";
    case "won":
      return e.seatId ? null : "Add it as your seat";
    default:
      return null;
  }
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Nov 24" from "2026-11-24". */
export function shortDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  return m ? `${SHORT[Number(m[2]) - 1]} ${Number(m[3])}` : day;
}
/** "Detected from your Gmail on Nov 21", "From your calendar on Nov 21", "You marked it on Nov 21". */
export function viaLine(via: Via | undefined, at: string | undefined): string | null {
  if (!via || !at) return null;
  return `${VIA_WORDS[via]} ${via === "auto" ? "" : "on "}${shortDay(at)}`.replace(/\s+/g, " ").trim();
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
  /** The month's value of every Won deal with terms, and of those through Merlin (dollars). */
  monthlyValue: number;
  monthlyValueThroughMerlin: number;
  /** Won deals that became a seat. */
  wonSeats: number;
  followUpsDue: number;
  /** Stages reached, by what Merlin detected them from. */
  detected: Record<Via, number>;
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
  const detected: Record<Via, number> = { note: 0, message: 0, gmail: 0, calendar: 0, proposal: 0, seat: 0, auto: 0, you: 0, peer: 0 };
  const reachedN = { sent: 0, replied: 0, meeting: 0, proposal: 0, won: 0 };
  // Each share counts the entries that reached both of its stages, so a deal that skipped one never counts as converted through it.
  const both = { sentReplied: 0, repliedMeeting: 0, meetingWon: 0, sentWon: 0 };
  let members = 0;
  let entries = 0;
  let wonThroughMerlin = 0;
  let wonFromProposal = 0;
  let monthly = 0;
  let monthlyMerlin = 0;
  let wonSeats = 0;
  let due = 0;
  const intros = { asked: 0, made: 0, declined: 0, won: 0 };
  let leadsWon = 0;
  const today = dayOf(nowMs);
  for (const log of Object.values(state.pipeline ?? {})) {
    if (!log) continue;
    if (log.entries?.length) members++;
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
      for (const v of Object.values(e.via ?? {})) if (v) detected[v]++;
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
    return `Done. Merlin nudges you again on ${shortDay(e.due ?? dayOf(nowMs))}.`;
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
  to: { label: string; name: string | null; role: string | null; google: boolean };
  source: Source;
  /** The Won prompt's "Did this come through Merlin?" starts checked. */
  merlinDefault: boolean;
  dates: Partial<Record<Stage, string>>;
  via: Partial<Record<Stage, Via>>;
  /** "Detected from your Gmail on Nov 21": how the current stage was seen. */
  how: string | null;
  due: string | null;
  follow: number;
  next: string | null;
  /** One-tap corrections that make sense now. */
  fix: ("notReply" | "notMeeting" | "notWon" | "lost" | "notnow" | "reopen" | "remove")[];
  /** No reply seen and none could be (no Gmail, not on Merlin): the card asks "Did they reply by email?" with Replied and Meeting (askReply). */
  ask?: boolean;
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
  intro?: { id: string; by: string; status: IntroStatus; /** The introducer is a fellow member (named outside the member's own screens too). */ member?: boolean; /** When they were asked, when they wrote back on Merlin, and the conversation. */ askedAt?: string; repliedAt?: string; conversation?: string; /** They made it, and the member hasn't written since. */ yes?: true };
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
  createdAt: string;
  updatedAt: string;
  /** The tap Undo would take back (undoAtOf). */
  undoAt?: string;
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
  /** When the introducer wrote back on Merlin. */
  repliedAt?: string;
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
  /** The server's UTC day, for "overdue" and "today". */
  today: string;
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
