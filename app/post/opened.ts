import { post } from "../ui/shared";

let sent = false;

/**
 * A company record opened: Pilot metrics' usage funnel counts a member's first open (State.firstOpen,
 * lib/funnel.ts). Sent at most once a page load; the server keeps only the first one ever. A locked
 * company's record sends lockedView instead, which counts the same.
 */
export function noteOpened(companyId: string): void {
  if (sent) return;
  sent = true;
  void post({ action: { type: "companyOpened", companyId } }).then((r) => {
    if (r.error) sent = false;
  });
}
