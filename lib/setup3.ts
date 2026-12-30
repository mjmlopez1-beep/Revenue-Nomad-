/**
 * The shorter set-up (owner, Dec 30, 2026, drawing A): what you do, your best client, your first 3 companies
 * (app/onboard/Setup3.tsx). RN_SETUP3: "1" is on for everyone, "owner" for the owner's own account and the test members the
 * owner made (Admin, Test members), since the owner finished set-up long ago. Anything else is off, and set-up is as it was.
 *
 * It asks about one member and changes nothing on its own, so it needs no `asOwner` turn (lib/ownerFirst.ts).
 */
export const setup3Env = (): "1" | "owner" | null => (process.env.RN_SETUP3 === "1" ? "1" : process.env.RN_SETUP3 === "owner" ? "owner" : null);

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
