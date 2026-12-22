/**
 * The first screen after an email's button keeps the email's promise (RN_LANDING, off by default):
 *
 *   an invite      the join page opens on the inviter, with the email's own headline and button; after set-up, the
 *                  inviter's card, then Home
 *   a claim email  the claim page asks "Is this your seat?" and says the email's fact, counted again now; a new member then goes
 *                  straight into the set-up everyone gets, the seat in it already (Me.claimed), and a member to their seat
 *   a lead         the join page says who sent it, as the email did; after set-up, the lead's company
 *
 * What a link shows is never more than its email said: the inviter's name and title, and counts. Off, every page is as it was.
 */
export const landingOn = (env: Record<string, string | undefined> = process.env): boolean => /^(1|on|true)$/i.test(env.RN_LANDING ?? "");
