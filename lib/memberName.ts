/**
 * How a member's name shows to other members, in one place. Pure, relative imports only, so the
 * server (lib/table.ts and everything that names a member to someone else), the app and the tests
 * share it.
 *
 * The member's own choice (Settings, Privacy):
 *  - "Show me in the Fractionals directory" on (Profile.fractionals true): their full name.
 *  - "Hide my name on my seats" (Profile.nameHidden): their seats read NAME_HIDDEN (lib/table.ts
 *    cellOf does that, the seat rule); anywhere else they are named to someone (a conversation,
 *    a lead, a pipeline line), by first name and last initial.
 *  - anything else (not chosen yet, or out of the directory): first name and last initial
 *    ("Jordan A."). That is the default until they choose.
 * The member themself always sees their full name.
 *
 * And who is looking (owner, Dec 23, 2026: "Yes full names"): a member they are connected with, where both took part,
 * sees the full name of someone who has not chosen. Never of someone who hides their name or is out of the directory.
 * Who counts as connected here: lib/paths/links.ts seesFullName. The one helper that knows the viewer: lib/table.ts
 * memberNameFor (memberNameById by id). A seat's row keeps the member's own choice alone, whoever looks (cellOf).
 *
 * Also here: the rules for a display name a member types in Settings (displayNameProblem), and how
 * often they may change it (NAME_CHANGES_MAX in NAME_CHANGE_DAYS: an anti-impersonation guard, every
 * change is logged on the profile).
 */
import { shortName } from "./fractionalsCore";
import { NAME_HIDDEN } from "./tableFields";
import { tidyTitle } from "./titleTidy";

/** What a member chose about their name, as the profile keeps it. */
export interface NamePrefs {
  fractionals?: boolean | null;
  partnersOff?: boolean;
  nameHidden?: boolean;
}
export type NameShow = "full" | "short" | "hidden";

/** How this member's name shows to others: full only when they said so, hidden when they hide it, else first name and last initial. */
export function nameShowOf(p: NamePrefs | null | undefined): NameShow {
  if (p?.nameHidden) return "hidden";
  if (p?.fractionals === true && !p.partnersOff) return "full";
  return "short";
}

/**
 * A member's name as other members see it: in full only when they chose the directory, else first
 * name and last initial. A seat of a member who hides their name reads NAME_HIDDEN instead, by the
 * seat rule (lib/table.ts holderNameHidden), never by this.
 */
export function nameForOthers(full: string, p: NamePrefs | null | undefined): string {
  const n = String(full ?? "").replace(/\s+/g, " ").trim();
  return nameShowOf(p) === "full" ? n : shortName(n);
}

/** They keep their name back from everyone, a member they are connected with too: they hide it, or are out of the directory. */
export const keepsNameBack = (p: NamePrefs | null | undefined): boolean => !!p?.nameHidden || p?.fractionals === false || !!p?.partnersOff;

/** A member's name as `viewerId` sees it: their own in full, a member's they are connected with (`connected`) in full unless that member keeps it back, anyone else's by their choice. */
export function nameAsSeenBy(full: string, memberId: string, viewerId: string | null | undefined, p: NamePrefs | null | undefined, connected = false): string {
  if (viewerId && viewerId === memberId) return String(full ?? "").trim();
  return connected && !keepsNameBack(p) ? String(full ?? "").replace(/\s+/g, " ").trim() : nameForOthers(full, p);
}

/** "Other members see Jordan A." with one full stop, whether the name ends with one or not. Not chosen yet: what connected members see first. */
export const seeLine = (shown: string, p?: NamePrefs | null) => {
  const connected = p !== undefined && nameShowOf(p) === "short" && !keepsNameBack(p);
  return `${connected ? `${CONNECTED_SEE} Others` : "Other members"} see ${shown}${shown.endsWith(".") ? "" : "."}`;
};
export const CONNECTED_SEE = "Members you're connected with see your full name.";
/** Not chosen yet, said where the member picks. */
export const NOT_CHOSEN_SEE = `${CONNECTED_SEE} Others see your first name and last initial.`;

/** The words for each choice, said where the member picks (Settings, Privacy). */
export function nameShowWords(p: NamePrefs | null | undefined): string {
  const show = nameShowOf(p);
  if (show === "full") return "Other members see your full name.";
  if (show === "hidden") return `Your seats read "${NAME_HIDDEN}". Anywhere else, other members see your first name and last initial.`;
  return keepsNameBack(p) ? "Other members see your first name and last initial." : NOT_CHOSEN_SEE;
}

/* ---------- the display name a member types ---------- */

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 60;
/** At most this many changes of a display name in NAME_CHANGE_DAYS. */
export const NAME_CHANGES_MAX = 3;
export const NAME_CHANGE_DAYS = 30;
/** Said once the member used them. */
export const NAME_CHANGES_USED = `You can change your name ${NAME_CHANGES_MAX} times in ${NAME_CHANGE_DAYS} days. Try again later, or write to support.`;

/** A display name as it is kept: one space between words, no spaces at the ends. */
export const tidyDisplayName = (raw: unknown) => String(raw ?? "").normalize("NFC").replace(/\s+/g, " ").trim();

/**
 * Why a display name can't be used, in words for the member, or null when it can: letters, spaces,
 * hyphens and apostrophes, 2 to 60 characters, a first and a last name, never an email or a link.
 */
export function displayNameProblem(raw: unknown): string | null {
  const v = tidyDisplayName(raw);
  if (!v) return "Type your name.";
  if (/@/.test(v)) return "Leave out email addresses. Use the name you go by.";
  if (/https?:|www\.|\.(com|net|org|io|co|ai|me)\b|\//i.test(v)) return "Leave out links. Use the name you go by.";
  if ([...v].length < DISPLAY_NAME_MIN) return `Use at least ${DISPLAY_NAME_MIN} characters.`;
  if ([...v].length > DISPLAY_NAME_MAX) return `Keep it to ${DISPLAY_NAME_MAX} characters.`;
  // Letters in any script, with their marks, and spaces, hyphens, apostrophes and periods ("Ana-María", "J. R. Ortiz", "Олег Петров", "王小明").
  if (!/^[\p{L}\p{M}' ’.-]+$/u.test(v)) return "Use letters, spaces, hyphens, apostrophes and periods only.";
  if (!/^\p{L}/u.test(v)) return "Start with a letter.";
  // A name in a script written without spaces (Chinese, Japanese, Korean, Thai) is whole as one word.
  const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u.test(v);
  const words = v.split(" ").filter((w) => /\p{L}/u.test(w));
  if (words.length < 2 && !unspaced) return "Use your first and last name, like Jordan Avery.";
  return null;
}

/** One change of a display name, as the profile logs it. */
export interface NameChange {
  from: string;
  to: string;
  at: string;
}

/** Changes in the last NAME_CHANGE_DAYS, from the log. */
export const recentNameChanges = (log: readonly NameChange[] | null | undefined, nowMs: number) =>
  (log ?? []).filter((c) => nowMs - Date.parse(c.at) < NAME_CHANGE_DAYS * 86_400_000).length;

/** A headline short enough to stand as a title after a name ("Fractional CRO"), not a sentence about them. */
const TITLE_LIKE_MAX = 60;
/**
 * The member's own title, as they gave it on their profile: their title, else a short headline.
 * Never the title on their member record, which can come from a seat they hold at a client
 * (production audit 2026-12-07: "Prepared by Matt Lopez, VP Sales", the seat's title at a client).
 * Empty when they gave none: show the name alone.
 */
export function ownTitle(prof: { title?: string | null; headline?: string | null } | null | undefined): string {
  const t = tidyTitle(prof?.title);
  if (t && t !== "Member") return t;
  const h = String(prof?.headline ?? "").replace(/\s+/g, " ").trim();
  if (h && h.length <= TITLE_LIKE_MAX && !/[.!?]$/.test(h)) return h;
  return "";
}
