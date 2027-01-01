/**
 * Three words for reaching a fractional, one meaning each (owner, Dec 23, 2026). scripts/test-connect.mts checks them.
 *
 *   Connect   asks someone on Merlin to connect (lib/connectAsk.ts, app/post/InviteOne.tsx MemberConnect). No message, no email.
 *   Message   opens a chat with someone on Merlin (app/post/Messages.tsx ConnectButton).
 *   Invite    emails someone who is not on Merlin yet (app/post/ConnectInvite.tsx, app/post/InviteOne.tsx).
 *
 * Inviting (owner 2026-12-13, in place of Invite to collaborate): the rules and the words, shared by the server
 * (lib/grow.ts, lib/fractionals.ts, lib/table.ts), the screens (app/post/ConnectInvite.tsx) and the checks
 * (scripts/test-connect.mts). No imports, so every side can read it.
 *
 *   Invite              every fractional card or row for someone not on Merlin, in every look. Never for someone outside
 *                       the US, in California, who used Remove my name or tapped "Don't invite me again": no button and
 *                       no "Not on Merlin" label there.
 *   One tap             the member taps Invite and Merlin sends their default note at once (owner, Dec 18), from them
 *                       ("<Member> would like to refer you business"), never showing the address.
 *                       The tap is the member's tap: nothing goes without it. Without an address, a sheet asks the
 *                       member to add one (used only for this invite, kept as the member's own) or to send it themselves.
 *   Invite sent         after a send, for that member, with the date as its tooltip.
 *   Send again          once every CONNECT_GAP_HOURS, at most CONNECT_MAX sends per member per person, never after
 *                       "Don't invite me again". The limit is said at the moment it applies.
 *   Connected           they joined through the link: connected on Merlin, on every card, for that member.
 */

export const CONNECT_GAP_HOURS = 24;
export const CONNECT_GAP_MS = CONNECT_GAP_HOURS * 60 * 60 * 1000;
/** Sends one member can make to one person, in total. */
export const CONNECT_MAX = 3;

export const CONNECT_WORDS = {
  button: "Invite",
  pending: "Invite sent",
  /** The same, where a phone's directory row has room for one word beside the name. */
  sent: "Sent",
  /** The same on a small card with another button beside it (Referral partners): one label over the buttons. */
  invited: "Invited",
  again: "Send again",
  connected: "Connected",
  send: "Send",
  join: "Find your way in",
} as const;

/** The server's refusal when it has no address for them (lib/grow.ts grow.invite): the card's one tap opens the sheet that asks for one. */
export const connectAskWords = (first: string) => `Add ${first}'s email and Merlin sends it for you.`;
export const connectAsks = (msg: string | null | undefined) => !!msg && /^Add .+'s email and Merlin sends it for you\.$/.test(msg.trim());

/** What a member's Invite for one person reads now. */
export type ConnectStage = "new" | "pending" | "again" | "capped" | "connected";

/** `at`: this member's last send to them, `n`: their sends in total, `connected`: they joined through a link. */
export function connectStage(o: { at?: string | null; n?: number | null; connected?: boolean | null }, nowMs: number): ConnectStage {
  if (o.connected) return "connected";
  const n = o.n ?? (o.at ? 1 : 0);
  if (!o.at || n <= 0) return "new";
  if (n >= CONNECT_MAX) return "capped";
  return nowMs - Date.parse(o.at) >= CONNECT_GAP_MS ? "again" : "pending";
}

/** Why another send can't go now, said at the moment it applies, or null. */
export function connectLimit(stage: ConnectStage): string | null {
  if (stage === "capped") return `You've sent ${CONNECT_MAX}, and that's the limit for one person.`;
  if (stage === "pending") return "You can send again tomorrow.";
  return null;
}

/** The email's subject: who it's from, in their own name. */
export const connectSubject = (memberName: string) => `${flat(memberName).slice(0, 80) || "A fractional"} would like to refer you business`;

/**
 * What Merlin already knows of how the member knows one person, counts and dates only (never a word of any message):
 * from the member's own LinkedIn connections, their mail and calendar headers, Merlin's own links and conversations.
 */
export interface TieSignals {
  /** Connected on Merlin (mutual, invited or a lead passed). */
  connected?: boolean;
  /** In the member's own LinkedIn connections (a real connection, not a pending invitation), and the year they connected. */
  linkedin?: boolean;
  since?: string | null;
  /** Mail and calendar headers: emails between them (a count), whether each side wrote, and meetings both were on. */
  emails?: number;
  both?: boolean;
  meetings?: number;
  /** They have written to each other on Merlin. */
  talked?: boolean;
}

/**
 * The true thing about how they know each other, in the member's own words, strongest first: connected on Merlin,
 * connected on LinkedIn, then emails, then meetings, then a conversation here. One short sentence naming at most two
 * facts. Null when nothing says they know each other: the note then says the shared function instead, never a made-up tie.
 */
export function connectTie(t: TieSignals | null | undefined): string | null {
  if (!t) return null;
  const mail = (t.emails ?? 0) > 0 ? (t.both ? "traded emails" : "been in touch by email") : null;
  const meet = (t.meetings ?? 0) > 0 ? "been in meetings together" : null;
  const year = t.since && /^\d{4}/.test(t.since) ? t.since.slice(0, 4) : null;
  if (t.connected) return mail ? `We're connected on Merlin and have ${mail}.` : "We're already connected on Merlin.";
  if (t.linkedin) {
    const more = mail ?? meet;
    return more ? `We're connected on LinkedIn and have ${more}.` : year ? `We've been connected on LinkedIn since ${year}.` : "We're connected on LinkedIn.";
  }
  if (mail) return meet ? `We've ${mail} and ${meet}.` : `We've ${mail} before.`;
  if (meet) return `We've ${meet} before.`;
  if (t.talked) return "We've talked on Merlin before.";
  return null;
}

/**
 * The note, as the member's own words (owner copy, Dec 13): "I saw we both work fractional in Marketing. ..."
 * With a `tie` (connectTie) the true thing leads instead ("We're connected on LinkedIn and have traded emails."), so
 * someone the member knows well never gets the line written for a stranger.
 */
export function connectDraft(first: string, fn: string | null, me: string | null, tie?: string | null): string {
  const f = fn && fn !== "Other" ? ` in ${fn}` : "";
  return [
    `Hi ${first},`,
    `${tie ? flat(tie) : `I saw we both work fractional${f}.`} I'm on Merlin, where fractionals refer work to each other and collaborate. Want to connect there?`,
    ...(me ? [me] : []),
  ].join("\n\n");
}

/**
 * Why they'd connect, in the email and the preview, strongest first: they held seats at the same company (named only
 * where the member may see it), they work in the same function, or they serve the same industry. Null with none.
 */
export function connectWhy(o: { memberFirst: string; sameCos: string[]; sameCoLocked?: boolean; sameFn: string | null; sameInd: string[] }): string | null {
  const m = flat(o.memberFirst) || "They";
  if (o.sameCos.length) return `You and ${m} both held fractional seats at ${listOf(o.sameCos.slice(0, 2))}.`;
  if (o.sameCoLocked) return `You and ${m} held fractional seats at the same company.`;
  if (o.sameFn) return `You and ${m} both work fractional in ${o.sameFn}.`;
  if (o.sameInd.length) return `You and ${m} both serve ${listOf(o.sameInd.slice(0, 2))} companies.`;
  return null;
}

/** Where Merlin found the address it sends to (never the address itself). */
export type ConnectFrom = "held" | "contacts" | "typed";
export const CONNECT_FROM_WORDS: Record<ConnectFrom, string> = {
  held: "Merlin has an email for them",
  contacts: "From your own contacts",
  typed: "The email you added",
};

const flat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const listOf = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
