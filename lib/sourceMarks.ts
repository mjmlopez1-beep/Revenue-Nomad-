/**
 * Where one of the member's own contacts came from, as the logos beside "in your contacts" (owner, Dec 31, 2026: "When you say in
 * your contacts add the logo of the source"). Drawn by app/post/ui3/SourceLogo.tsx. Only for the member's own contacts: where
 * Merlin or another member got a person is never said.
 *
 * Someone typed by hand or read from a file with no brand has no logo, and neither has a source that is no longer connected.
 */
import type { NetSource } from "./google/types";
import type { PathSource } from "./paths/types";

export const SOURCE_MARKS = ["google", "linkedin", "claude", "chatgpt"] as const;
export type SourceMark = (typeof SOURCE_MARKS)[number];
export const MARK_NAMES: Record<SourceMark, string> = { google: "Google", linkedin: "LinkedIn", claude: "Claude", chatgpt: "ChatGPT" };

export interface ContactSources {
  src?: readonly PathSource[] | null;
  /** Which part of Google, or the member's own app: someone the app alone saved is under "google" in `src`, and Google never had them. */
  gsrc?: readonly NetSource[] | null;
  /** The app that saved them, when it is known which. Not known: no logo of either. */
  app?: "claude" | "chatgpt" | null;
  /** The sources that are not connected any more. */
  off?: readonly SourceMark[] | null;
}
export function sourceMarks(x: ContactSources): SourceMark[] {
  const src = x.src ?? [];
  const g = x.gsrc ?? [];
  const saved = g.includes("claude");
  const out: SourceMark[] = [];
  if (src.includes("google") && (!g.length || g.some((k) => k !== "claude"))) out.push("google");
  if (src.includes("linkedin")) out.push("linkedin");
  if (saved && x.app) out.push(x.app);
  return out.filter((k) => !x.off?.includes(k));
}
/** "From Google and LinkedIn", for a screen reader. */
export const marksSay = (marks: readonly SourceMark[]): string => {
  const n = marks.map((k) => MARK_NAMES[k]);
  return n.length ? `From ${n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}` : n[0]}` : "";
};
