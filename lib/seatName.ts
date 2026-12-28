/**
 * Who a seat may name to this member, in one place: the network (lib/google), "Is this your contact?" (lib/paths/same.ts)
 * and the ways in (lib/paths/ways.ts). Never read a holder's name from the record for a member's page any other way.
 *
 *   A holder who hides their name    nobody. Their seat's cell still has a value then, "A fractional (name hidden)",
 *                                    so a check that the cell shows something is not enough.
 *   A name from public profiles      only at a company in the United States and outside California.
 *   Locked, or taken off             nobody.
 *   Anyone else                      the name as the seat shows it to this member, the way that person chose.
 */
import { tableInternals as T, type Member, type State } from "./table";

type Graph = ReturnType<typeof T.graph>;
type Idx = ReturnType<typeof T.memberIndex>;

/**
 * California is judged by the person (lib/california.ts): the importers never name a person whose own location is California.
 * Until the names already on file have been checked again against that rule (add-seat-names.mjs, add-past-seats.mjs --names),
 * a company based in California also keeps its public names hidden here, so nothing that was hidden starts to show.
 */
export function publicNameOk(g: Graph, s: State, companyId: string): boolean {
  const geo = T.namesGeo(g.companies.get(companyId), s);
  return geo.country === "United States" && geo.region !== "California";
}

export function seatNameFor(g: Graph, s: State, m: Member, seatId: string, idx: Idx): string | null {
  const e = g.engagements.get(seatId);
  if (!e) return null;
  const op = T.cellOf(s, m, e, "engagement", "operator", idx);
  if (op.s !== "value" || T.holderNameHidden(s, e, m.id, idx)) return null;
  if (T.valueOf(e, s, "operator")?.pub && !publicNameOk(g, s, e.companyId)) return null;
  return op.v.trim() || null;
}
