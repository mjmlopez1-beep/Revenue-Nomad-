import { post } from "../ui/shared";

let sent = false;
/** Companies told to the server this page load, so a record read twice is told once. */
const told = new Set<string>();

/**
 * A company record opened: Pilot metrics' usage funnel counts a member's first open (State.firstOpen,
 * lib/funnel.ts). Sent at most once a page load; the server keeps only the first one ever. A locked
 * company's record sends lockedView instead, which counts the same.
 * `keep`: on Pro nothing is unlocked, so a company they look at for the first time is kept as one they opened
 * (CompanyRec.opened), and the table is read again so "You opened" lists it.
 */
export function noteOpened(companyId: string, keep = false): void {
  if (keep ? told.has(companyId) : sent) return;
  sent = true;
  if (keep) told.add(companyId);
  void post({ action: { type: "companyOpened", companyId } }).then((r) => {
    if (r.error) return void ((sent = false), told.delete(companyId));
    if (keep) window.dispatchEvent(new Event("merlin:table-owed"));
  });
}
