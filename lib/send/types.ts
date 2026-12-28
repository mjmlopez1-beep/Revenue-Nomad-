/**
 * Approve, then send (owner decision 2026-11-24): Merlin drafts in the member's voice, the member
 * taps Approve and send on each message, and it goes from their own Gmail. Follow-ups queue the same
 * way. Nothing ever goes out without the member's own tap in the Merlin app, signed in. An agent
 * (the connector, lib/mcp) can put a note in front of the member to approve, never approve or send.
 *
 * What is kept, State.outbox[memberId] (lib/send/index.ts):
 *   grant   the extra Google permission to send (gmail.send), sealed like the other Google tokens.
 *           Asked for only the first time the member taps Approve and send (incremental: the grant
 *           Merlin already has stays as it is). Merlin still never reads a message's text.
 *   items   each note the member approved (or an agent queued for them): who it goes to, when, the
 *           company, person and pipeline deal it is about, and once sent the Gmail message and
 *           thread ids. The text is kept only while the note waits (the 30 seconds to undo, or a
 *           follow-up's scheduled time, or your word on whether it went). Once sent, cancelled or failed, the body is deleted; the
 *           subject stays only so a follow-up can go in the same thread, and goes with the record.
 *   sent    when each note went (a rolling day's cap counts these). Counts only.
 *
 * Pure: no Node imports, so the app and the server both read it.
 */

/** The switch. Off: no button, no route, no tool, and every page reads as before. */
export const SEND_ENV = "RN_SEND";
/** The extra Google permission, asked only when needed. */
export const SCOPE_SEND = "https://www.googleapis.com/auth/gmail.send";
/** The time to take a note back after Approve and send. */
export const UNDO_MS = 30_000;
/** Notes a member can send in any rolling 24 hours. */
export const DAILY_CAP = 50;
/** Sent records kept this long (the thread a follow-up joins), then deleted. */
export const KEEP_SENT_DAYS = 90;
/** Records a member's outbox keeps at most (oldest closed ones go first). */
export const OUTBOX_MAX = 300;
export const SUBJECT_MAX = 160;
export const BODY_MAX = 5000;
/** How long the Google consent page may take before the waiting note gives up (the member taps again). */
export const GRANT_WAIT_MS = 30 * 60_000;

/**
 * Where an item stands.
 *   draft     queued by an agent (or kept by the member): waiting for the member's Approve tap
 *   grant     approved, waiting on Google's permission to send (the consent page)
 *   queued    approved, going out when the undo window ends
 *   scheduled approved follow-up, going out at its time if nobody replied
 *   sending   being handed to Gmail now
 *   sent      in the member's Gmail Sent folder
 *   cancelled undone or cancelled by the member
 *   replied   a scheduled follow-up Merlin held back because the person replied
 *   held      Merlin could not send it (the daily cap, no way to check for a reply, the permission
 *             gone): the member sends it again or drops it
 *   unsure    handed to Gmail, and no answer came back (Merlin stopped in the middle, or Gmail went quiet): it may have
 *             gone. Merlin never sends it again by itself. The member looks in their Sent folder and says which.
 *   failed    Gmail refused it
 */
export type SendStatus = "draft" | "grant" | "queued" | "scheduled" | "sending" | "sent" | "cancelled" | "replied" | "held" | "unsure" | "failed";
export const OPEN_STATUSES: readonly SendStatus[] = ["draft", "grant", "queued", "scheduled", "sending", "held", "unsure"];

/** What a sent note does in Merlin, as the same note used by hand would (lib/pipeline.ts rules). */
export type SendEffect =
  | { type: "move"; id: string; op: "sent"; channel?: "email" | "intro"; to?: { name?: string | null; role?: string | null; google?: boolean }; intro?: boolean }
  | { type: "pipeline.sent"; companyId: string; channel?: "email" | "intro"; to?: { name?: string | null; role?: string | null; google?: boolean }; from?: "network" | "record"; intro?: boolean; /** Sent from Warm paths: follow up in a week. */ week?: boolean }
  | { type: "pipeline.followed"; id: string };

/** Where the note came from, for the record and the words. */
export type SendKind = "move" | "network" | "record" | "followup" | "workflow" | "agent" | "intro" | "other";

/** What the app sends with Approve and send. */
export interface ApproveInput {
  /** The draft's own key (the sheet's), so a second tap on the same draft is the same send. */
  key: string;
  to: string;
  toName?: string | null;
  subject: string;
  body: string;
  kind: SendKind;
  /** The company's public id, when the note is about one. */
  company?: string | null;
  /** The pipeline deal's id, for a follow-up. */
  pipelineId?: string | null;
  effect?: SendEffect | null;
  /** A follow-up for later: ISO time. Without it the note goes when the undo window ends. */
  at?: string | null;
  /** Approving a note an agent queued: its id. */
  id?: string | null;
  /** A member who joined before Privacy 1.8 tapped beside WORDS.ask: their yes to sending, kept once Google's page says yes too. */
  yes?: boolean;
}

/** One item as the member's app sees it. */
export interface SendItemView {
  id: string;
  key: string;
  status: SendStatus;
  to: string;
  toName: string | null;
  /** While it waits: the text, for the member to read again. Gone once it is sent. */
  subject: string | null;
  body: string | null;
  kind: SendKind;
  company: string | null;
  companyName: string | null;
  pipelineId: string | null;
  createdAt: string;
  /** When it goes (queued, scheduled). */
  sendAt: string | null;
  sentAt: string | null;
  /** In the same Gmail thread as an earlier note from Merlin. */
  threaded: boolean;
  /** An agent queued it (the connector): the member approves it here. */
  byAgent: boolean;
  /** Why it was held, failed or not sent, in plain words. */
  note: string | null;
  /** Set for later, and Merlin can't see whether they replied: on its day the member is asked, it never goes by itself. */
  asks?: true;
  /** Gmail was busy and Merlin tries again in a minute (sendDue): the person's row and pipeline card say "Sending… retrying" (audit b7). */
  retrying?: true;
}

export interface SendView {
  on: true;
  /** The member gave Google's permission to send. */
  granted: boolean;
  /** They joined before Privacy 1.8 and have not said yes to sending: the first tap asks, with WORDS.ask beside the button (lib/send sendFor). */
  ask?: true;
  /** The Google address it sends from, when known. */
  from: string | null;
  /** Sent in the last 24 hours, and the cap. */
  today: number;
  cap: number;
  /** Merlin may read Gmail headers: a follow-up in the thread of a note it sent can wait for a reply (canWait). */
  replyCheck: boolean;
  items: SendItemView[];
  /** Per company public id: the address and subject of the latest note Merlin sent there, for a follow-up in the same thread. */
  threads: Record<string, { to: string; toName: string | null; subject: string }>;
}

/* ---------- words ---------- */

export const WORDS = {
  approve: "Approve and send",
  sentFrom: "Sent from your Gmail",
  undo: "Undo",
  promise: "Merlin sends only what you approve, from your own Gmail.",
  promiseMore: "Nothing goes out until you tap Approve and send, and you have 30 seconds to undo it. Merlin never reads your email.",
  /** The promise while Gmail is not connected yet (features audit F33/17): never "from your own Gmail" before it is. */
  promiseConnect: "Your Gmail is not connected yet. Approve and send asks Google once, then sends only what you approve. Or copy the note and send it yourself.",
  /** The same place, for a member who joined before Privacy 1.8 and has not said yes: what the first tap turns on. */
  ask: "Merlin sends this from your Gmail when you approve it. Google asks you once.",
  /** On a page of theirs that shows a note without the sheet: the tap opens the sheet, which asks. */
  askSmall: "Nothing goes until you approve it.",
  /** An approval of theirs that never came from beside that line. */
  askFirst: "Open the note in Messages and tap Approve and send there.",
  queued: (first: string) => `Sending to ${first} from your Gmail in 30 seconds.`,
  /** Said after the line above: a second note took the place of one still waiting, under another subject. */
  replaced: "This replaces the note you just approved.",
  undone: "Merlin didn't send it.",
  cap: `You've sent ${DAILY_CAP} notes from Merlin in the last 24 hours. That's the daily limit, so this one waits. Send it tomorrow, or from your own mail now.`,
  grant: "Google asks you once to let Merlin send from your Gmail. You'll come back here and it sends.",
  noAddress: "Add their email address to send it.",
  badAddress: "That email address doesn't look right. Check it and try again.",
  locked: "That address belongs to someone you haven't opened on Merlin. Open their email first, or send from your own mail.",
  hidden: "Merlin can't send to that person. Send from your own mail if you know them.",
  replied: (first: string) => `${first} replied, so Merlin didn't send your follow-up.`,
  /** A follow-up set for later that Merlin can't send by itself: in Messages and the inbox on its day. */
  ready: (first: string) => `Your follow-up to ${first} is ready to send.`,
  readySub: "Approve it in Messages.",
  replyAsk: (first: string) => `Has ${first} replied? If not, tap Approve and send.`,
  unsure: (first: string) => `Did your note to ${first} go out?`,
  /** Under it: where to look. */
  unsureLook: "Look in your Gmail Sent folder, then tell Merlin.",
  unsureYes: "Yes, it went",
  unsureNo: "No, it didn't",
  wentYes: "Marked as sent.",
  wentNo: "Your note is ready to send again.",
  agentOnly: "Merlin sends only after you approve it here. An agent can queue a note for you, never send one.",
  expired: "This note waited too long for your tap, so it expired. Nothing was sent.",
  /** Gmail was busy: on the person's row, the pipeline card and a toast, until it sends or fails (audit b7). */
  retrying: "Sending… retrying",
  /** The page stopped watching a note still going out: never a silent close. */
  stillGoing: "Your note is still sending. You can check it in Messages.",
} as const;

export const firstOf = (name: string | null | undefined, email?: string | null) => {
  const n = String(name ?? "").trim().split(/\s+/)[0];
  if (n) return n;
  const local = String(email ?? "").split("@")[0];
  return local || "them";
};

export const bareSubject = (v: string | null | undefined) => String(v ?? "").replace(/^\s*((re|fwd?)\s*:\s*)+/i, "").trim().toLowerCase();
/** Whether a follow-up can wait for a reply: Merlin may read the headers, and it goes in the thread of the last note Merlin sent there. */
export function canWait(v: SendView | null | undefined, company: string | null | undefined, to: string, subject: string): boolean {
  const th = company ? v?.threads[company] : null;
  return !!v?.replyCheck && !!th && th.to === to.trim().toLowerCase() && bareSubject(th.subject) === bareSubject(subject);
}

/** A plain address check: one @, a dot in the domain, no spaces, no brackets. */
export function cleanAddress(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase();
  if (e.length < 6 || e.length > 254) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(e)) return null;
  if (e.includes("..")) return null;
  return e;
}

/**
 * The next working morning at 9 in the member's own time, `days` working days from `fromMs`
 * (Saturday and Sunday skipped). For "Send Tuesday 9am if no reply".
 */
export function workMorning(fromMs: number, days: number): Date {
  const d = new Date(fromMs);
  d.setHours(9, 0, 0, 0);
  let left = Math.max(1, days);
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const w = d.getDay();
    if (w !== 0 && w !== 6) left--;
  }
  return d;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Tuesday 9am", in the member's own time. */
export function whenWords(at: Date | string): string {
  const d = typeof at === "string" ? new Date(at) : at;
  const h = d.getHours();
  const m = d.getMinutes();
  const hh = h % 12 || 12;
  return `${DAYS[d.getDay()]} ${hh}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}
