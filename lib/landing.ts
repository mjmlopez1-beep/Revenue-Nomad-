/**
 * The first screen after an email's button keeps the email's promise (RN_LANDING, off by default):
 *
 *   an invite      the homepage's own hero with the inviter over it, and the email's own button; set-up ends on Home as for
 *                  everyone, with a quiet link to the inviter's card
 *   a claim email  the claim page asks "Is this your seat?" and says the email's fact, counted again now; a new member then goes
 *                  straight into the set-up everyone gets, the seat in it already (Me.claimed), and a member to their seat
 *   a lead         behind RN_LANDING_LEAD as well (off by default): the join page says who sent it, over the homepage's hero; set-up's last
 *                  screen's button is the lead. Without it, a lead's pages, join and set-up are as they were
 *
 * What a link shows is never more than its email said: the inviter's name and title, and counts. Off, every page is as it was.
 */
export const landingOn = (env: Record<string, string | undefined> = process.env): boolean => /^(1|on|true)$/i.test(env.RN_LANDING ?? "");
/** The lead path's part (owner, Dec 22, 2026: the yes to invites and claims doesn't cover it). Needs RN_LANDING too. */
export const leadLandingOn = (env: Record<string, string | undefined> = process.env): boolean => landingOn(env) && /^(1|on|true)$/i.test(env.RN_LANDING_LEAD ?? "");
