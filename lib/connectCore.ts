/**
 * Connect (owner 2026-12-13, in place of Invite to collaborate): the rules and the words, shared by the server
 * (lib/grow.ts, lib/fractionals.ts, lib/table.ts), the screens (app/post/ConnectInvite.tsx) and the checks
 * (scripts/test-connect.mts). No imports, so every side can read it.
 *
 *   Connect             every fractional card or row for someone not on Merlin, in every look. Never for someone outside
 *                       the US, in California, who used Remove my name or tapped "Don't invite me again": no button and
 *                       no "Not on Merlin" label there.
 *   Tap, then send      the member taps Connect, reads a short preview with their own note, and taps Send. Merlin emails it
 *                       from them ("<Member> would like to refer you fractional business on Merlin") and never shows the
 *                       address. Without an address, the member adds one (used only for this invite, kept as the
 *                       member's own) or sends it themselves.
 *   Connection pending  after a send, with the date, for that member.
 *   Send again          once every CONNECT_GAP_HOURS, at most CONNECT_MAX sends per member per person, never after
 *                       "Don't invite me again". The limit is said at the moment it applies.
 *   Connected           they joined through the link: connected on Merlin, on every card, for that member.
 */

export const CONNECT_GAP_HOURS = 24;
export const CONNECT_GAP_MS = CONNECT_GAP_HOURS * 60 * 60 * 1000;
/** Sends one member can make to one person, in total. */
export const CONNECT_MAX = 3;

export const CONNECT_WORDS = {
  button: "Connect",
  pending: "Connection pending",
  again: "Send again",
  connected: "Connected",
  send: "Send",
  join: "Find your way in",
} as const;

/** What a member's Connect for one person reads now. */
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
  if (stage === "capped") return `You've sent ${CONNECT_MAX}. Merlin won't send more.`;
  if (stage === "pending") return "You can send again tomorrow.";
  return null;
}

/** The email's subject: who it's from, in their own name. */
export const connectSubject = (memberName: string) => `${flat(memberName).slice(0, 80) || "A fractional"} would like to refer you fractional business on Merlin`;

/** The note, as the member's own words (the owner's copy, unchanged): "I saw we both work fractional in Marketing. ..." */
export function connectDraft(first: string, fn: string | null, me: string | null): string {
  const f = fn && fn !== "Other" ? ` in ${fn}` : "";
  return [
    `Hi ${first},`,
    `I saw we both work fractional${f}. I'm on Merlin, where fractionals share which companies hire and what they pay. Want to compare notes there?`,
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
