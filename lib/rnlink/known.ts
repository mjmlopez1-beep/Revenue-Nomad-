/**
 * The one answer to "which Revenue Nomad profile is this member's?" (RN_LOOK_CONNECT). Who's looking, Settings and Evidence Bank all ask
 * here, so none of them asks the member for a profile Merlin already has. Pure, so lib/table.ts can ask.
 *
 *   email  Revenue Nomad has a profile for their sign-in email, or for another email they proved is theirs (./otherEmail.ts). That proves
 *          it: once linked, visitors' names, the badge and the score are theirs to see.
 *   told   the link they gave Merlin: pasted in set-up (Profile.rnTold), or typed in Settings (Profile.rnOperator). It says which profile,
 *          never that it is theirs: anyone can copy a public link.
 */
import { look2On } from "../visitors/env";
import type { RnLinkRec } from "./model";

export const connectOn = (env: Record<string, string | undefined> = process.env): boolean => env.RN_LOOK_CONNECT === "1" && look2On(env);

type Has = { rnlink?: Record<string, RnLinkRec>; profiles: Record<string, { rnTold?: { url: string; at: string; on?: string }; rnOperator?: string } | undefined> };
export interface KnownProfile {
  url: string;
  by: "email" | "told";
}
export function knownProfile(s: Has, memberId: string): KnownProfile | null {
  const r = s.rnlink?.[memberId];
  const proven = r?.found || r?.imported ? (r.kept?.url ?? r.data?.profileUrl) : null;
  if (proven) return { url: proven, by: "email" };
  const p = s.profiles[memberId];
  const told = p?.rnTold?.url ?? (p?.rnOperator ? `https://www.revenuenomad.com/operators/${p.rnOperator}` : null);
  return told ? { url: told, by: "told" } : null;
}
/** The last part of a profile's address, to tell whether two are the same one. */
export const profileEnd = (url: string | null | undefined): string | null => /\/operators?\/([^/?#]+)/i.exec(url ?? "")?.[1]?.toLowerCase() ?? null;
