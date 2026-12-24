/** The new admin's fixed words (app/post/admin3). No server code here: lib/admin3.ts gives the keys. */
import type { DoneKey, SignKind, SignSpan, Stage } from "@/lib/admin3";
import type { AttentionKind } from "@/lib/adminPortal";

export const STAGES = ["New", "Set up", "Saved a first company", "Habit", "Paying"] as const;
export const DONE_WORDS: Record<DoneKey, string> = {
  setup: "Finished set-up",
  open: "Opened a first company",
  save: "Saved a first company",
  warm: "Opened a warm path",
  google: "Connected Google",
  linkedin: "Uploaded LinkedIn",
  invite: "Invited a fractional",
  fact: "Added a fact",
  credits: "Spent credits",
  email: "Found a contact's email",
  note: "Sent a note",
  reply: "Got a reply",
  meeting: "Booked a meeting",
  proposal: "Sent a proposal",
  won: "Won a client",
};
/** What the owner does next for this person, by fixed rules. */
export function nextFor(kind: AttentionKind | "new" | null, stage: Stage, first: string): string {
  if (kind === "trialEnding") return `Write to ${first} before the trial ends.`;
  if (kind === "wall") return `Ask ${first} what they wanted to unlock.`;
  if (kind === "openedQuiet") return `Ask ${first} what got in the way.`;
  if (kind === "proQuiet") return `Ask ${first} what would bring them back.`;
  if (kind === "nothingOpened") return `Offer ${first} ten minutes together.`;
  if (kind === "new") return `Say hello to ${first}.`;
  return stage === 4 ? `Ask ${first} for a quote.` : `Nothing for ${first} today.`;
}
/** A beta link by its tag, as a person would say it: "LinkedIn beta link". */
const TAGS: Record<string, string> = { linkedin: "LinkedIn", youtube: "YouTube", tiktok: "TikTok", x: "X", podcast: "Podcast", newsletter: "Newsletter", email: "Email", slack: "Slack", webinar: "Webinar" };
export const betaWords = (tag?: string | null): string => {
  const t = (tag ?? "").trim();
  return t ? `${Object.prototype.hasOwnProperty.call(TAGS, t.toLowerCase()) ? TAGS[t.toLowerCase()] : t.charAt(0).toUpperCase() + t.slice(1)} beta link` : "Beta link";
};
/** How someone signed up (lib/admin3.ts signKindOf). */
export const SIGN_WORDS: Record<SignKind, string> = { standard: "Standard trial", founding: "Founding member", beta: "Beta link", none: "Not recorded" };
export const SPAN_WORDS: Record<SignSpan, string> = { week: "This week", month: "This month", all: "In all" };
