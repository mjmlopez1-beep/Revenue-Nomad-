/**
 * Whether two names a member gave one case study's client are one company, the second put right ("Birchwel", then "Birchwell"). When it is, a
 * link already sent keeps its address. When Merlin can't tell, it is another company: the address that named the first one ends. Pure.
 */
import type { EvidenceCase } from "../evidence/types";
import { coFold } from "../rnlink/model";

type Named = Pick<EvidenceCase, "clientName" | "clientSite" | "companyId">;
const host = (x: string | undefined) => (x ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
/** Letters to add, drop, change or swap with the next one, to get from one word to the other. */
function apart(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
export function sameClient(was: Named, now: Named): boolean {
  const [a, b] = [coFold(was.clientName ?? ""), coFold(now.clientName ?? "")];
  if (!a || !b) return false;
  const [x, y] = [host(was.clientSite), host(now.clientSite)];
  if (x && y && x !== y) return false;
  if (was.companyId && now.companyId) return was.companyId === now.companyId;
  if (a === b) return true;
  // "Client 1" and "Client 2" are two companies, one digit apart.
  if (a.replace(/\D/g, "") !== b.replace(/\D/g, "")) return false;
  const long = Math.max(a.length, b.length);
  return apart(a, b) <= (long >= 12 ? 2 : long >= 6 ? 1 : 0);
}
