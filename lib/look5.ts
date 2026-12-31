/**
 * Crystal Ball, a company's page and Warm Paths as the owner approved them (Dec 31, 2026): the best one large, the rest on cards.
 * RN_LOOK5: "1" is on for everyone, "owner" for the owner's own account and the test members the owner made (Admin, Test
 * members). Anything else is off, and the three pages are as they were.
 *
 * It asks about one member and changes nothing on its own, so it needs no `asOwner` turn (lib/ownerFirst.ts).
 */
export const look5Env = (): "1" | "owner" | null => (process.env.RN_LOOK5 === "1" ? "1" : process.env.RN_LOOK5 === "owner" ? "owner" : null);
/** `owner`: lib/table.ts isOwner. `ownersTest`: a test member the owner made. */
export const look5On = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(look5Env());
