/**
 * A locked company's record as it leaves the server with RN_LOOK5: its raises say the month and nothing else, as Crystal Ball's
 * signals do (./blur.ts). The record is shared by members and kept packed by its object (lib/viewBytes.ts), so it is never
 * changed: a copy goes out, the same one each time.
 */
import type { CompanyRec } from "../tableTypes";

const kept = new WeakMap<CompanyRec, CompanyRec>();
export function veilRec(c: CompanyRec): CompanyRec {
  if (!c.hidden || !c.funding?.raises.length) return c;
  const had = kept.get(c);
  if (had) return had;
  const out: CompanyRec = { ...c, funding: { ...c.funding, raises: c.funding.raises.map((r) => ({ on: r.on.slice(0, 7), amount: "money", round: null, source: r.source })) } };
  kept.set(c, out);
  return out;
}
export const veilView = <V extends { companies: CompanyRec[] }>(v: V): V => (v.companies.some((c) => veilRec(c) !== c) ? { ...v, companies: v.companies.map(veilRec) } : v);
