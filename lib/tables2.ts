/**
 * People and Seats in the look of the Companies page: a table first, or cards, one row a person or a seat and one next step each
 * (owner, Dec 31, 2026). RN_TABLES2: "1" is on for everyone, "owner" for the owner's own account and the test members the owner
 * made (Admin, Test members), by the same rule as RN_NEED. Anything else is off, and both pages are as they were.
 */
export const tables2Env = (): "1" | "owner" | null => (process.env.RN_TABLES2 === "1" ? "1" : process.env.RN_TABLES2 === "owner" ? "owner" : null);
export const tables2On = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(tables2Env());
