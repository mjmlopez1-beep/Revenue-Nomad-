/**
 * Whether "Sent with Merlin" (lib/sentWith.ts) shows on a client's page, from the page's own link: the sender is found
 * by the link (a proposal's or a contract's signing link, or a signed copy's), and the line shows unless that member
 * turned it off while they have Close (lib/table.ts sentWithShown). A link that finds nobody shows it, as everything
 * a member sends does by default. Reads only; nothing about the client or the sender leaves this function.
 */
import { loadState, sentWithShown } from "./table";
import { readCopyToken, readSignToken } from "./proposals/store";
import { readDocCopyToken, readDocSignToken } from "./documents/store";

export async function sentWithForToken(raw: unknown): Promise<boolean> {
  try {
    const s = await loadState();
    const sendId = readSignToken(raw)?.sendId ?? readCopyToken(raw);
    const signerId = readDocSignToken(raw)?.signerId ?? null;
    const docId = readDocCopyToken(raw);
    let memberId: string | null = null;
    if (sendId) memberId = (s.proposals ?? []).find((p) => p.sends.some((x) => x.id === sendId))?.memberId ?? null;
    else if (signerId) memberId = (s.documents ?? []).find((d) => d.signers.some((x) => x.id === signerId))?.memberId ?? null;
    else if (docId) memberId = (s.documents ?? []).find((d) => d.id === docId)?.memberId ?? null;
    return memberId ? sentWithShown(s, memberId) : true;
  } catch {
    return true;
  }
}
