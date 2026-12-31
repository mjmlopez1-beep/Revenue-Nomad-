/**
 * The Evidence Bank page that says who read a member's case studies and who to send them to, and its bell, Home and Slack lines
 * (owner, Dec 31, 2026). RN_EVBANK: "1" is on for everyone, "owner" for the owner's own account and the test members the owner made
 * (Admin, Test members). Anything else is off, and every page and alert is as it was. It is drawn on the two-page case studies, so it
 * needs RN_CASES too (lib/table.ts evbankFor).
 */
export const evbankEnv = (): "1" | "owner" | null => (process.env.RN_EVBANK === "1" ? "1" : process.env.RN_EVBANK === "owner" ? "owner" : null);
/**
 * Its lines in the member's own Slack about a private link. A switch of its own: Merlin's Privacy page does not say yet that someone
 * opening a private link is told in Slack. The sentence is approved first, then this goes on.
 */
export const evSlackOn = (): boolean => process.env.RN_EVBANK_SLACK === "1";
/** `owner`: lib/table.ts isOwner. `ownersTest`: a test member the owner made. */
export const evbankOn = (who: { owner: boolean; ownersTest: boolean }): boolean => ((v) => v === "1" || (v === "owner" && (who.owner || who.ownersTest)))(evbankEnv());
