/**
 * The first screen after an email's button keeps the email's promise (RN_LANDING, off by default):
 *
 *   an invite      the join page opens on the inviter and the email's own headline; after set-up, the inviter's card
 *   a claim email  the claim page shows the fact the email led with, counted again now; after claiming, where it leads
 *   a lead         after set-up, the lead's company
 *
 * What a link shows is never more than its email said: the inviter's name and title, and counts. Off, every page is as it was.
 */
export const landingOn = (env: Record<string, string | undefined> = process.env): boolean => /^(1|on|true)$/i.test(env.RN_LANDING ?? "");
