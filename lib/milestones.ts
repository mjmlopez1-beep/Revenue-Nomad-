/**
 * The member's firsts: their first note sent, first reply and first win, read from their own
 * pipeline (each entry's stage dates). Home marks each with a small one-time moment (app/post/ui3/
 * Home.tsx Firsts). Only a real event counts, and only while it is new: a first that happened more
 * than MILESTONE_FRESH_DAYS ago passes without a moment (a member who won long before this shipped
 * isn't congratulated today). Seen once, recorded on their profile (Profile.milestones), never again.
 *
 * Pure: no I/O and relative imports only.
 */
export type MilestoneKind = "sent" | "replied" | "won";
/** From the first step to the last: seeing one marks the ones before it seen too. */
export const MILESTONE_ORDER: readonly MilestoneKind[] = ["sent", "replied", "won"];
/** A first older than this many days gets no moment. */
export const MILESTONE_FRESH_DAYS = 14;

export interface Milestone {
  kind: MilestoneKind;
  /** Internal company id of the entry where it happened first (the caller turns it into a public id). */
  companyId: string;
  /** When (ISO). */
  at: string;
}

/** The stages that reach each first: a reply counts when the deal reached Replied or anything past it, and so on. */
const REACHES: Record<MilestoneKind, readonly string[]> = {
  sent: ["sent"],
  replied: ["replied", "meeting", "proposal"],
  won: ["won"],
};

/**
 * The moment to show now, or null: of the firsts the member reached and hasn't seen, the furthest
 * along (a first win outranks a first note), when it happened in the last MILESTONE_FRESH_DAYS days.
 */
export function milestoneDue(entries: readonly { companyId: string; dates: Partial<Record<string, string>> }[] | undefined, seen: Partial<Record<MilestoneKind, string>> | undefined, nowMs: number = Date.now()): Milestone | null {
  if (!entries?.length) return null;
  for (const kind of [...MILESTONE_ORDER].reverse()) {
    if (seen?.[kind]) continue;
    let first: Milestone | null = null;
    for (const e of entries)
      for (const st of REACHES[kind]) {
        const at = e.dates?.[st];
        if (at && Number.isFinite(Date.parse(at)) && (!first || at < first.at)) first = { kind, companyId: e.companyId, at };
      }
    if (!first) continue;
    const age = nowMs - Date.parse(first.at);
    if (age >= 0 && age <= MILESTONE_FRESH_DAYS * 86_400_000) return first;
  }
  return null;
}

/** What the profile keeps once `kind` was seen: it and every first before it, at `nowIso`. */
export function milestonesSeen(prev: Partial<Record<MilestoneKind, string>> | undefined, kind: MilestoneKind, nowIso: string): Partial<Record<MilestoneKind, string>> {
  const out = { ...(prev ?? {}) };
  for (const k of MILESTONE_ORDER.slice(0, MILESTONE_ORDER.indexOf(kind) + 1)) out[k] ??= nowIso;
  return out;
}

export const isMilestoneKind = (v: unknown): v is MilestoneKind => typeof v === "string" && (MILESTONE_ORDER as readonly string[]).includes(v);
