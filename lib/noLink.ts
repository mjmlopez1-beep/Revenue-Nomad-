/**
 * An open role with no link to show (owner, Dec 28, 2026: "Yes, add those roles with no link"). It is a role like any other:
 * the same screen, labels and company. Where a link would stand, one plain line does, and nothing on Merlin promises a
 * posting to read, reply to or pay for. The address it came from stays on the server (RoleTrack.hiddenUrl in lib/table.ts):
 * it tells copies of one role apart, and says when the role closes.
 *
 * Pure: no I/O.
 */
import type { OppKind } from "./oppKind";

export const ASK_COMPANY = "Ask the company about this role";
export const ASK_RECRUITER = "Ask the recruiter about this role";
export const NO_LINK = "No link to share";
/** With nothing that confirms it for this long, it closes (lib/table.ts closeUnconfirmed). */
export const NO_LINK_DAYS = 30;

type Eng = { noLink?: true };
/**
 * Who to ask about it. A role a recruiter or staffing firm lists for a client is filed at that recruiter (lib/oppKind.ts
 * via and staffing), so the member asks them, by name wherever the member sees the name: "Ask Copperleaf Talent about this
 * role". A role at the company itself is asked of the company.
 */
export function askLine(e: { kind?: OppKind; through?: string }, c: { name?: string | null; hidden?: boolean; shownName?: string | null }): string {
  if (e.kind !== "via" && e.kind !== "staffing") return ASK_COMPANY;
  const name = (c.hidden ? c.shownName : (e.through ?? c.name))?.trim();
  return name ? `Ask ${name} about this role` : ASK_RECRUITER;
}
export const linkless = (e: Eng | null | undefined): boolean => !!e?.noLink;
/** Every one of these open roles has no link: opening their company shows no job posting. False with no role at all. */
export const allLinkless = (open: readonly Eng[]): boolean => open.length > 0 && open.every(linkless);
/** A label's reason from the listing's own words, where there is no posting to point at. */
export const listingWords = (why: string): string => why.replace(/\bposting\b/g, "listing").replace(/\bPosting\b/g, "Listing");
