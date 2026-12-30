/**
 * The new Home (owner, Dec 30, 2026): what is ready for the member, large; companies that fit them; their steps up the mountain;
 * the companies they have a way into (app/post/ui3/home4). RN_HOME4: "1" is on for everyone, "owner" for the owner's own account
 * and the test members the owner made (Admin, Test members). Anything else is off, and Home is as it was.
 *
 * It asks about one member and changes nothing on its own, so it needs no `asOwner` turn (lib/ownerFirst.ts).
 */
export const home4Env = (): "1" | "owner" | null => (process.env.RN_HOME4 === "1" ? "1" : process.env.RN_HOME4 === "owner" ? "owner" : null);
/** `owner`: lib/table.ts isOwner. `ownersTest`: a test member the owner made. */
export const home4On = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(home4Env());
