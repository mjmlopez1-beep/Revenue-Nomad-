/**
 * Opening Evidence Bank from elsewhere (Your seats' "Finish its case study"): at a seat's case,
 * which the page finds or starts as a draft (api.ts draftFromSeat). Small on purpose: the pages that
 * link here don't load Evidence Bank to do it.
 */
import { dropTyped, keepTyped, readTyped } from "../../ui/keptText";

let want: string | null = null;
const OPEN_EVENT = "rn-open-evidence";

/** Open Evidence Bank at this seat's case (Evidence Bank already open hears it through onOpenEvidence). */
export function openEvidence(ui: { page: string; openPage: (p: "evidence") => void }, seatId?: string | null) {
  want = seatId ?? null;
  if (ui.page === "evidence") {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT));
    return;
  }
  ui.openPage("evidence");
}

/** The seat openEvidence asked for, once. */
export function takeEvidenceSeat(): string | null {
  const v = want;
  want = null;
  return v;
}

/** Evidence Bank, already open: hear a seat asked for. */
export function onOpenEvidence(open: (seatId: string | null) => void): () => void {
  const on = () => open(takeEvidenceSeat());
  window.addEventListener(OPEN_EVENT, on);
  return () => window.removeEventListener(OPEN_EVENT, on);
}

/**
 * Sent here from a proposal ("Add one", or "Save this as a case study" once won): the add form's start, and
 * where to go back to. Read once per page load and kept for that load (the page can mount more than once);
 * the app's address keeps only its own keys, so the start travels in this tab's session storage.
 */
export interface EvidenceHandoff { client: string; problem: string; scope: string; role: string; back: string | null; opened: boolean }
let handoff: EvidenceHandoff | null | undefined;
export function evidenceHandoff(): EvidenceHandoff | null {
  if (handoff !== undefined || typeof window === "undefined") return handoff ?? null;
  const u = new URLSearchParams(window.location.search);
  try {
    const kept = readTyped("session", "rn_ev_handoff");
    if (kept) {
      dropTyped("session", "rn_ev_handoff");
      for (const [k, val] of Object.entries(JSON.parse(kept) as Record<string, string>)) u.set(k, String(val));
      u.set("add", "1"), u.set("back", "proposals");
    }
  } catch {}
  if (u.get("add") !== "1") return (handoff = null);
  const cut = (k: string, n: number) => (u.get(k) ?? "").slice(0, n);
  return (handoff = { client: cut("client", 120), problem: cut("problem", 400), scope: cut("scope", 400), role: cut("role", 60), back: u.get("back") === "proposals" && /^pr_[\w-]{6,40}$/.test(u.get("from") ?? "") ? `/?p=proposals&pr=${u.get("from")}` : null, opened: false });
}

/**
 * A case saved in the add form a proposal opened: back to that proposal, which offers the case in Proof.
 * The case's id and title ride in this tab's session storage (the app's address keeps only its own keys).
 */
export function backToProposal(back: string, saved: { id: string; title: string }): void {
  try {
    keepTyped("session", "rn_p3_newcase", JSON.stringify({ pr: new URLSearchParams(back.split("?")[1]).get("pr"), id: saved.id, title: saved.title }));
  } catch {}
  window.location.href = back;
}
