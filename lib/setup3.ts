/**
 * The shorter set-up (owner, Dec 30, 2026, drawing A): what you do, your best client, your first 3 companies
 * (app/onboard/Setup3.tsx). RN_SETUP3: "1" is on for everyone, "owner" for the owner's own account and the test members the
 * owner made (Admin, Test members), since the owner finished set-up long ago. Anything else is off, and set-up is as it was.
 *
 * It asks about one member and changes nothing on its own, so it needs no `asOwner` turn (lib/ownerFirst.ts).
 */
export const setup3Env = (): "1" | "owner" | null => (process.env.RN_SETUP3 === "1" ? "1" : process.env.RN_SETUP3 === "owner" ? "owner" : null);

/** Said when the companies on the last screen are no longer today's, so nothing is opened from it. */
export const SETUP_AGAIN = "Merlin has new companies for you. Try again.";

export interface Setup3Who {
  /** lib/table.ts isOwner. */
  owner: boolean;
  /** A test member the owner made. */
  ownersTest: boolean;
}
export const setup3On = (who: Setup3Who): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(setup3Env());

/** On Me: "new", the new set-up is theirs to do. "done", they finished by it. Undefined: off, or they finished the one before. */
export const setup3Of = (on: boolean, p: { onboarded?: boolean; setupLater?: string; setup3?: string }): "new" | "done" | undefined =>
  !on ? undefined : p.setup3 && p.onboarded && !p.setupLater ? "done" : !p.onboarded || p.setupLater ? "new" : undefined;

interface Line {
  memberId: string;
  delta: number;
  reason: string;
  ref: string;
  at: string;
}
/** The member's first unlock of this kind since they finished the shorter set-up, never one given back. */
function setupLine(lines: readonly Line[], memberId: string, since: string | undefined, field: "identity" | "email"): { id: string; spent: number } | null {
  if (!since) return null;
  const end = `.${field}`;
  const mine = lines.filter((l) => l.memberId === memberId && l.at >= since && l.ref.endsWith(end));
  const l = mine.find((x) => x.reason === "unlock" && !mine.some((r) => r.reason === "refund" && r.ref === x.ref && r.at >= x.at));
  return l ? { id: l.ref.slice(0, -end.length), spent: Math.max(0, -l.delta) } : null;
}
/** The company "Unlock company" opened. `spent` 0 is today's free one. A second tap, a retry or a reload finds this line, so one set-up is charged once. */
export function setupOpened(lines: readonly Line[], memberId: string, since: string | undefined): { companyId: string; spent: number } | null {
  const l = setupLine(lines, memberId, since, "identity");
  return l ? { companyId: l.id, spent: l.spent } : null;
}
/** The email "Unlock email" opened, the same way. */
export function setupEmailed(lines: readonly Line[], memberId: string, since: string | undefined): { contactId: string; spent: number } | null {
  const l = setupLine(lines, memberId, since, "email");
  return l ? { contactId: l.id, spent: l.spent } : null;
}
