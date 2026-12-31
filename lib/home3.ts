/**
 * The new Home (owner, Dec 30, 2026, drawing B): one company leads, what is next under it, one ask with its picture, two small
 * tiles (app/post/ui3/home3). RN_HOME3: "1" is on for everyone, "owner" for the owner's own account and the test members the
 * owner made (Admin, Test members), by the same rule as RN_SETUP3. Anything else is off, and Home is as it was.
 *
 * It asks about one member and changes nothing on its own, so it needs no `asOwner` turn (lib/ownerFirst.ts).
 */
export const home3Env = (): "1" | "owner" | null => (process.env.RN_HOME3 === "1" ? "1" : process.env.RN_HOME3 === "owner" ? "owner" : null);

export interface Home3Who {
  /** lib/table.ts isOwner. */
  owner: boolean;
  /** A test member the owner made. */
  ownersTest: boolean;
}
export const home3On = (who: Home3Who): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(home3Env());

/** Not now to a target waiting for its first note holds this many days, as it does for one of the day's companies (lib/moves.ts SNOOZE_DAYS). */
export const WAIT_DAYS = 7;
/** Its key among the rows a member put away (lib/pipeline.ts hideRow). */
export const waitKey = (entry: string) => `wait:${entry}`;
/** `gone`: on the new Home (RN_HOME4) Not now is for good. */
export const waitOff = (off: Record<string, string> | undefined, entry: string, nowMs: number, gone = false): boolean => ((at) => !!at && (gone || nowMs - Date.parse(at) < WAIT_DAYS * 86_400_000))(off?.[waitKey(entry)]);
