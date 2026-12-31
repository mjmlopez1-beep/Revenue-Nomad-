/**
 * Whether two names a member gave one case study's client are one company, the second put right ("Birchwel", then "Birchwell"). When it is, a
 * link already sent keeps its address. The same website or company record settles it. Without one, it takes the same name written another way
 * ("Acme, Inc."), or one letter added, missing or swapped after the same first letter. A changed letter is two companies (Acme Health and Acme
 * Wealth), and so is any difference in a name under 5 letters (Ion and Iron). When Merlin can't tell, it is another company: the address that
 * named the first one ends. Pure.
 */
import type { EvidenceCase } from "../evidence/types";
import { coFold } from "../rnlink/model";
import { isSharedHost } from "../tableFields";

type Named = Pick<EvidenceCase, "clientName" | "clientSite" | "companyId">;
const host = (x: string | undefined) => ((h) => (h && !isSharedHost(h) ? h : ""))((x ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]);
/** One letter added, missing, or swapped with its neighbor. */
function typo(a: string, b: string): boolean {
  const [x, y] = a.length <= b.length ? [a, b] : [b, a];
  if (a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return false;
  if (x.length < 5 || x[0] !== y[0] || y.length - x.length > 1) return false;
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  if (y.length > x.length) return x.slice(i) === y.slice(i + 1);
  return x[i] === y[i + 1] && x[i + 1] === y[i] && x.slice(i + 2) === y.slice(i + 2);
}
/** Yes or no when a website, a record or the name itself settles it. Null: only the member knows ("Is this the same company?", ../caseShare/store.ts askSame). */
export function sameSure(was: Named, now: Named): boolean | null {
  const [a, b] = [coFold(was.clientName ?? ""), coFold(now.clientName ?? "")];
  if (!a || !b) return null;
  if (was.companyId && now.companyId) return was.companyId === now.companyId;
  const [x, y] = [host(was.clientSite), host(now.clientSite)];
  if (x && y) return x === y;
  return a === b || typo(a, b) || null;
}
export const sameClient = (was: Named, now: Named): boolean => sameSure(was, now) === true;
