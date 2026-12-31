/**
 * Whether two names a member gave one case study's client are one company, the second put right ("Birchwel", then "Birchwell"). When it is, a
 * link already sent keeps its address. Names that only look alike are two companies (Notion and Motion, Acme Health and Acme Wealth): it takes the
 * same website or the same company record, or the same name written another way ("Acme, Inc."). When Merlin can't tell, it is another company:
 * the address that named the first one ends. Pure.
 */
import type { EvidenceCase } from "../evidence/types";
import { coFold } from "../rnlink/model";
import { isSharedHost } from "../tableFields";

type Named = Pick<EvidenceCase, "clientName" | "clientSite" | "companyId">;
const host = (x: string | undefined) => ((h) => (h && !isSharedHost(h) ? h : ""))((x ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
/** Yes or no when a website, a record or the name itself settles it. Null: only the member knows ("Is this the same company?", ../caseShare/store.ts askSame). */
export function sameSure(was: Named, now: Named): boolean | null {
  const [a, b] = [coFold(was.clientName ?? ""), coFold(now.clientName ?? "")];
  if (!a || !b) return null;
  if (was.companyId && now.companyId) return was.companyId === now.companyId;
  const [x, y] = [host(was.clientSite), host(now.clientSite)];
  if (x && y) return x === y;
  return a === b || null;
}
export const sameClient = (was: Named, now: Named): boolean => sameSure(was, now) === true;
