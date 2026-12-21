/**
 * Home's first move, the rules (HomeMoves.tsx draws it): which of today's moves Home leads with, and the one
 * action it offers when no company fits yet. Pure, so the checks run it (scripts/test-phase3a.mts).
 */
import type { Me } from "@/lib/tableTypes";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { draftNote, noteFacts, type NoteFacts } from "@/lib/moveNote";
import type { Fix } from "@/lib/outreachStory";
import { TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { planKind, proOpensUsed } from "../display";

/**
 * The trial at its daily cap, in the one sentence every page says it in (team a100gate's shared cap words; kept local
 * here, word for word, so Home's first move never waits on it).
 */
export const trialCapLine = (of: number = TRIAL_OPENS_DAILY) => `Today's ${of} free opens are used. More open tomorrow.`;
/** The trial's opens for today are all used: a locked company does not open until tomorrow. */
export const trialCapped = (me: Partial<Pick<Me, "plan" | "openAll" | "proOpens">>) => planKind(me) === "trial" && proOpensUsed(me);

/** A move's company as Home holds it, when it does: a seat of the member's own there makes it their client. */
type WithRec = { i?: { c: { engagements?: readonly { yours?: boolean }[] } } };

/**
 * What Home may say about a move's note (audit a2, b2): "drafted" only when the drafter (lib/moveNote.ts draftNote, the
 * same one the note's sheet uses) returns a body for that company and person. When it returns a gate instead (a locked
 * company), the gate's one fix. Nothing to draft from: neither.
 */
export function noteState(f: NoteFacts | null, me: Pick<Me, "voice">): { drafted: boolean; fix: Fix | null } {
  if (!f) return { drafted: false, fix: null };
  const d = draftNote(f, me.voice ?? null);
  if (d.gate) return { drafted: false, fix: d.gate.fixes[0] ?? null };
  return { drafted: !!d.body.trim(), fix: null };
}

/**
 * The move Home leads with: the best one Merlin can draft a note for, else the best one (today's moves are best first).
 * Never the member's own client, a company where they hold or held a seat (features audit F14). At the trial's daily
 * cap, a move that needs no open leads; with none, the first move still shows and says the cap (trialCapLine).
 */
export function leadMove<T extends { m: Move; w: { row: RadarRow } } & WithRec>(list: readonly T[], me: Me): T | null {
  const theirs = list.filter((x) => !(x.i?.c.engagements ?? []).some((e) => e.yours));
  // A note that can go leads (QA audit FUNC-1: the best move opened a note with no email on file): one whose person has an
  // address on file, or that needs none (a message on Merlin, a reply to a posting). Then any note Merlin can draft, then the best.
  const drafted = (x: T) => {
    const f = noteFacts(x.m, x.w.row, me);
    return noteState(f, me).drafted ? f : null;
  };
  const best = (xs: readonly T[]) => xs.find((x) => noteReach(drafted(x), x.m) === "ready") ?? xs.find((x) => !!drafted(x)) ?? xs[0] ?? null;
  if (trialCapped(me)) return best(theirs.filter((x) => !x.m.hidden)) ?? best(theirs);
  return best(theirs);
}

/**
 * Can this drafted note go to someone as it stands? "ready": the person's address is on file for the member, or the note
 * needs none (a message on Merlin, a reply to an open role's posting). "locked": their email is on Merlin, 1 credit to
 * see. "none": no email on file. Null: nothing is drafted. `own`: an address the member's own files have for them
 * (app/post/recipient.ts), where the page looked it up.
 */
export type NoteReach = "ready" | "locked" | "none";
export function noteReach(f: NoteFacts | null, m: Pick<Move, "do" | "way">, own?: string | null): NoteReach | null {
  if (!f) return null;
  if (!f.to || f.to.email || own) return "ready";
  if (m.do === "holderMessage") return "ready";
  return m.way.kind === "buyer" && m.way.email === "locked" ? "locked" : "none";
}
/**
 * The main button of a note that has nowhere to go yet: the honest next step, and why. It opens the note's sheet, so it
 * names what that sheet leads with (recipient.ts useEmailWays, read by both):
 *   locked                    "See Dana's email" (1 credit)
 *   none, the sheet can look  "Find Dana's email" (the email finder, or the member's connected Clay)
 *   none, it can't            "Find Dana on LinkedIn" (or "Open Dana's LinkedIn" with their profile), the sheet's lead;
 *                             with no name to search, "Copy your note". Never "Find email" over a sheet that can't.
 * `finds` left out reads as true (callers that only know the reach).
 */
export function findEmailWords(first: string, reach: "locked" | "none", o: { finds?: boolean; linkedin?: "open" | "find" | null } = {}): { label: string; why: string } {
  const who = first.trim() || "them";
  const whose = who === "them" ? "their" : `${who}'s`;
  if (reach === "locked") return { label: `See ${whose} email`, why: `${who === "them" ? "Their" : `${who}'s`} email is on Merlin, 1 credit to see.` };
  const why = `No email yet for ${who}. Your note is drafted.`;
  if (o.finds !== false) return { label: `Find ${whose} email`, why };
  if (o.linkedin === "open" && who !== "them") return { label: `Open ${whose} LinkedIn`, why };
  if (o.linkedin && who !== "them") return { label: `Find ${who} on LinkedIn`, why };
  return { label: "Copy your note", why };
}

/**
 * Home's first-move button for a drafted note with no address yet, from what the note's sheet offers (recipient.ts
 * useEmailWays): the reach as the sheet sees it (a record's locked email reads "locked" for someone they know too) and the
 * words. Null when the note can go as it stands.
 */
export function noEmailButton(first: string, reach: NoteReach | null, w: { locked: boolean; finds: boolean }, linkedin: "open" | "find" | null): { reach: "locked" | "none"; label: string; why: string } | null {
  const r = reach === "none" && w.locked ? "locked" : reach;
  if (r !== "locked" && r !== "none") return null;
  return { reach: r, ...findEmailWords(first, r, { finds: w.finds, linkedin }) };
}

/** The one action that creates value when no company fits yet: the first Getting started step not done of these three. */
export function emptyAction(steps: readonly { key: string; done: boolean }[]): { key: "seat" | "icp" | "alert"; label: string; line: string } {
  const done = (k: string) => !!steps.find((x) => x.key === k)?.done;
  if (!done("seat")) return { key: "seat", label: "Add a seat you held", line: "Each seat you add is a way in, and earns credits." };
  if (!done("icp")) return { key: "icp", label: "Set your ideal client", line: "Say who you sell to and Merlin looks again with it." };
  return { key: "alert", label: "Save a list with an alert", line: "Merlin tells you the day a company on it starts hiring." };
}


/**
 * A locked move in Today's list (Free's moves 2 and 3), described and never named, in one short line (CLAUDE.md short
 * cards): its size and region (the title already says its industry), why now (which names the function), and how many
 * warm paths the member has there. Each part only when it is on file.
 */
export function lockedMoveLine(m: Pick<Move, "facts" | "why">, warmPaths: number): string {
  const paths = warmPaths > 0 ? `${warmPaths} warm ${warmPaths === 1 ? "path" : "paths"}` : null;
  // moveFacts: industry · size · region. The title names the industry, so the line starts at the size.
  const facts = m.facts.split(" · ").slice(1).join(" · ");
  return [facts, m.why.replace(/\.$/, ""), paths].filter((x): x is string => !!x && !!x.trim()).join(" · ");
}

/** How many warm paths the member has into one company (Warm Paths' row): every person on a route there, at least 1 when the way in is warm. */
export function warmPathsAt(v: { rows?: readonly WarmPathRow[] } | null | undefined, id: string): number {
  const r = (v?.rows ?? []).find((x) => x.id === id);
  if (!r || !r.via || r.src === "direct") return 0;
  return Math.max(1, r.people?.length ?? 0);
}
type WarmPathRow = { id: string; via: string | null; src: string | null; people?: readonly unknown[] };

/* ---------- Home's Late card (QA retest, Dec 17, 2026) ---------- */

const LATE_NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const lateNum = (n: number) => LATE_NUM[n] ?? n.toLocaleString("en-US");

/** "Three follow-ups are late." The count is Pipeline's late count (app/post/pipeline/model.ts lateDeals). */
export function lateHeadline(n: number): string {
  return n === 1 ? "One follow-up is late." : `${lateNum(n).replace(/^./, (x) => x.toUpperCase())} follow-ups are late.`;
}

/** The footer button, 2 to 4 words: "Review all three", or one deal's "Review in Pipeline". */
export function lateReviewLabel(n: number): string {
  return n === 1 ? "Review in Pipeline" : `Review all ${lateNum(n)}`;
}

/** "14 days late", the number the deal's card on Pipeline reads (nextOf). */
export const lateDays = (n: number) => `${n} ${n === 1 ? "day" : "days"} late`;

/** The rows the card names (the first `max`, most days late first) and how many more read "and N more". */
export function lateRows<T>(late: readonly T[], max: number): { shown: T[]; more: number } {
  const shown = late.slice(0, max);
  return { shown, more: late.length - shown.length };
}
