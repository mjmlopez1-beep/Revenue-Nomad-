import { post } from "../ui/shared";
import type { View } from "@/lib/tableTypes";

let sent = false;
/** Companies a member on Pro looked at this page load: shown under "You opened" at once, and each told to the server once. */
const looked = new Set<string>();
/** Of those, the ones not saved yet. */
let waiting: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/** Looks go to the server together: this long after the first one, or when the page is put away. */
const TOGETHER_MS = 20_000;

/**
 * A company record opened: Pilot metrics' usage funnel counts a member's first open (State.firstOpen,
 * lib/funnel.ts). Sent at most once a page load; the server keeps only the first one ever. A locked
 * company's record sends lockedView instead, which counts the same.
 * `keep`: on Pro nothing is unlocked, so a company they look at for the first time is kept as one they opened
 * (CompanyRec.opened). The table on screen says so at once (Root, "merlin:looked-at"), and it is never read again for it.
 */
export function noteOpened(companyId: string, keep = false): void {
  if (!keep) {
    if (sent) return;
    sent = true;
    void post({ action: { type: "companyOpened", companyId } }).then((r) => void (r.error && (sent = false)));
    return;
  }
  if (looked.has(companyId)) return;
  looked.add(companyId);
  waiting.push(companyId);
  window.dispatchEvent(new Event("merlin:looked-at"));
  timer ??= setTimeout(() => saveLooks(), TOGETHER_MS);
}

/** The looks not saved yet, in one save. */
export function saveLooks(leaving = false): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const ids = waiting.slice(0, 100);
  if (!ids.length) return;
  waiting = waiting.slice(ids.length);
  sent = true;
  void post({ action: { type: "companyOpened", companyId: ids[0], more: ids.slice(1) } }, leaving).then((r) => {
    // Not saved: with the next ones.
    if (r.error && ids.every((id) => looked.has(id))) waiting = [...ids, ...waiting];
  });
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && saveLooks(true));
  window.addEventListener("pagehide", () => saveLooks(true));
}

/** The table with this page load's looks in it, saved or not. The same table when there is nothing to add. */
export function withLooks(v: View): View {
  const add = (c: View["companies"][number]) => !c.opened && !c.hidden && looked.has(c.id);
  return looked.size && v.companies.some(add) ? { ...v, companies: v.companies.map((c) => (add(c) ? { ...c, opened: true as const } : c)) } : v;
}
/** Sign-out, or another member: nobody else's looks. */
export function forgetLooks(): void {
  saveLooks(true);
  looked.clear();
  waiting = [];
  sent = false;
}
